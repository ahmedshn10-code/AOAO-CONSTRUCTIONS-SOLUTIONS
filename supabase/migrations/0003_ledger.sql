-- AOAO ERP · 0003 · contacts, projects, bank accounts and the general ledger.
-- Journals can only be written through post_journal(): it checks the role, the lock date,
-- that every account, project and contact belongs to the same company, and that debits equal credits.

create table public.contacts (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  kind text not null check (kind in ('customer','vendor')),
  vendor_type text check (vendor_type in ('subcontractor','supplier')),
  name text not null check (length(trim(name)) > 0),
  trn text check (trn is null or trn ~ '^[0-9]{15}$'),
  phone text,
  email text,
  payment_terms integer not null default 30,
  created_at timestamptz not null default now()
);
create index on public.contacts(company_id, kind);

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  code text not null,
  name text not null,
  client_id uuid references public.contacts(id),
  contract_value numeric(18,2) not null default 0,
  budget numeric(18,2) not null default 0,
  progress numeric(5,2) not null default 0 check (progress between 0 and 100),
  status text not null default 'active' check (status in ('active','hold','done')),
  created_at timestamptz not null default now(),
  unique (company_id, code)
);

create table public.bank_accounts (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  name text not null,
  bank_name text,
  iban text,
  account_id uuid not null references public.accounts(id),
  created_at timestamptz not null default now()
);

create table public.journal_entries (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  number text not null,
  entry_date date not null,
  memo text,
  source_type text not null default 'manual',   -- manual, opening, ipc, bill, receipt, payment ...
  source_id uuid,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  unique (company_id, number)
);
create index on public.journal_entries(company_id, entry_date);
create unique index journal_one_per_source on public.journal_entries(company_id, source_type, source_id) where source_id is not null;

create table public.journal_lines (
  id uuid primary key default gen_random_uuid(),
  entry_id uuid not null references public.journal_entries(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete cascade,
  account_id uuid not null references public.accounts(id),
  debit numeric(18,2) not null default 0 check (debit >= 0),
  credit numeric(18,2) not null default 0 check (credit >= 0),
  project_id uuid references public.projects(id),
  contact_id uuid references public.contacts(id),
  cost_code_id uuid references public.cost_codes(id),
  memo text,
  check (debit = 0 or credit = 0),
  check (debit + credit > 0)
);
create index on public.journal_lines(company_id, account_id);
create index on public.journal_lines(entry_id);
create index on public.journal_lines(project_id);

alter table public.contacts enable row level security;
alter table public.projects enable row level security;
alter table public.bank_accounts enable row level security;
alter table public.journal_entries enable row level security;
alter table public.journal_lines enable row level security;

create policy contacts_select on public.contacts for select using (public.is_member(company_id));
create policy contacts_write on public.contacts for all using (public.can_post(company_id)) with check (public.can_post(company_id));
create policy projects_select on public.projects for select using (public.is_member(company_id));
create policy projects_write on public.projects for all using (public.can_post(company_id)) with check (public.can_post(company_id));
create policy banks_select on public.bank_accounts for select using (public.is_member(company_id));
create policy banks_update on public.bank_accounts for update using (public.can_post(company_id)) with check (public.can_post(company_id));
create policy je_select on public.journal_entries for select using (public.is_member(company_id));
create policy jl_select on public.journal_lines for select using (public.is_member(company_id));
-- no write policies on journals: only post_journal() / delete_journal() write them.

-- Defence in depth: every journal must balance when the transaction commits.
create or replace function public.check_entry_balanced() returns trigger
language plpgsql as $$
declare eid uuid := coalesce(new.entry_id, old.entry_id); d numeric; c numeric; n integer;
begin
  if not exists (select 1 from journal_entries where id = eid) then return null; end if;
  select coalesce(sum(debit),0), coalesce(sum(credit),0), count(*) into d, c, n from journal_lines where entry_id = eid;
  if n < 2 or d <> c then
    raise exception 'Journal % is not balanced (debit %, credit %)', eid, d, c;
  end if;
  return null;
end $$;
create constraint trigger journal_balanced after insert or update or delete on public.journal_lines
  deferrable initially deferred for each row execute function public.check_entry_balanced();

-- Nothing on or before the lock date may change.
create or replace function public.check_lock_date() returns trigger
language plpgsql as $$
declare ld date;
begin
  select lock_date into ld from companies where id = coalesce(new.company_id, old.company_id);
  if ld is not null and ((tg_op <> 'INSERT' and old.entry_date <= ld) or (tg_op <> 'DELETE' and new.entry_date <= ld)) then
    raise exception 'The period up to % is locked', ld;
  end if;
  return coalesce(new, old);
end $$;
create trigger journal_lock before insert or update or delete on public.journal_entries
  for each row execute function public.check_lock_date();

-- Write (or rewrite) a journal. p_lines: [{"account_id","debit","credit","project_id","contact_id","cost_code_id","memo"}]
create or replace function public.post_journal(
  p_company uuid, p_date date, p_memo text, p_lines jsonb,
  p_source_type text default 'manual', p_source_id uuid default null, p_entry_id uuid default null
) returns uuid
language plpgsql security definer set search_path = public as $$
declare eid uuid; ln jsonb; d numeric := 0; c numeric := 0; n integer := 0; dv numeric; cv numeric;
begin
  if not public.can_post(p_company) then raise exception 'Only an owner or accountant can post journals'; end if;
  if p_date is null then raise exception 'Date is required'; end if;
  if jsonb_typeof(p_lines) <> 'array' then raise exception 'Lines must be a list'; end if;

  for ln in select * from jsonb_array_elements(p_lines) loop
    dv := round(coalesce(nullif(ln->>'debit','')::numeric, 0), 2);
    cv := round(coalesce(nullif(ln->>'credit','')::numeric, 0), 2);
    if dv < 0 or cv < 0 or (dv > 0 and cv > 0) then raise exception 'Each line is either a debit or a credit'; end if;
    if dv = 0 and cv = 0 then continue; end if;
    if not exists (select 1 from accounts where id = (ln->>'account_id')::uuid and company_id = p_company and is_active) then
      raise exception 'Account does not belong to this company'; end if;
    if nullif(ln->>'project_id','') is not null and not exists (select 1 from projects where id = (ln->>'project_id')::uuid and company_id = p_company) then
      raise exception 'Project does not belong to this company'; end if;
    if nullif(ln->>'contact_id','') is not null and not exists (select 1 from contacts where id = (ln->>'contact_id')::uuid and company_id = p_company) then
      raise exception 'Contact does not belong to this company'; end if;
    if nullif(ln->>'cost_code_id','') is not null and not exists (select 1 from cost_codes where id = (ln->>'cost_code_id')::uuid and company_id = p_company) then
      raise exception 'Cost code does not belong to this company'; end if;
    d := d + dv; c := c + cv; n := n + 1;
  end loop;
  if n < 2 then raise exception 'A journal needs at least two lines'; end if;
  if d <> c then raise exception 'Debits (%) and credits (%) must be equal', d, c; end if;

  if p_entry_id is not null then
    update journal_entries set entry_date = p_date, memo = p_memo
      where id = p_entry_id and company_id = p_company returning id into eid;
    if eid is null then raise exception 'Journal not found'; end if;
    delete from journal_lines where entry_id = eid;
  elsif p_source_id is not null and exists (select 1 from journal_entries where company_id = p_company and source_type = p_source_type and source_id = p_source_id) then
    update journal_entries set entry_date = p_date, memo = p_memo
      where company_id = p_company and source_type = p_source_type and source_id = p_source_id returning id into eid;
    delete from journal_lines where entry_id = eid;
  else
    insert into journal_entries (company_id, number, entry_date, memo, source_type, source_id, created_by)
    values (p_company, next_number(p_company, 'JV'), p_date, p_memo, p_source_type, p_source_id, auth.uid())
    returning id into eid;
  end if;

  insert into journal_lines (entry_id, company_id, account_id, debit, credit, project_id, contact_id, cost_code_id, memo)
  select eid, p_company, (l->>'account_id')::uuid,
         round(coalesce(nullif(l->>'debit','')::numeric,0),2), round(coalesce(nullif(l->>'credit','')::numeric,0),2),
         nullif(l->>'project_id','')::uuid, nullif(l->>'contact_id','')::uuid, nullif(l->>'cost_code_id','')::uuid, nullif(l->>'memo','')
  from jsonb_array_elements(p_lines) l
  where round(coalesce(nullif(l->>'debit','')::numeric,0),2) + round(coalesce(nullif(l->>'credit','')::numeric,0),2) > 0;
  return eid;
end $$;

create or replace function public.delete_journal(p_entry_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare cid uuid;
begin
  select company_id into cid from journal_entries where id = p_entry_id;
  if cid is null then raise exception 'Journal not found'; end if;
  if not public.can_post(cid) then raise exception 'Only an owner or accountant can delete journals'; end if;
  delete from journal_entries where id = p_entry_id;
end $$;

-- A bank account gets its own ledger account under 1000.
create or replace function public.create_bank_account(p_company uuid, p_name text, p_bank text default null, p_iban text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare aid uuid; bid uuid; parent uuid; n integer;
begin
  if not public.can_post(p_company) then raise exception 'Only an owner or accountant can add bank accounts'; end if;
  select id into parent from accounts where company_id = p_company and system_key = 'bank';
  select count(*) + 1 into n from bank_accounts where company_id = p_company;
  insert into accounts (company_id, code, name, type, parent_id) values (p_company, '1000-' || lpad(n::text, 2, '0'), trim(p_name), 'asset', parent)
  returning id into aid;
  insert into bank_accounts (company_id, name, bank_name, iban, account_id) values (p_company, trim(p_name), p_bank, p_iban, aid)
  returning id into bid;
  return bid;
end $$;

-- Trial balance as of a date. Runs with the caller's rights, so RLS applies.
create or replace function public.trial_balance(p_company uuid, p_to date)
returns table (account_id uuid, code text, name text, name_ar text, type text, debit numeric, credit numeric)
language sql stable as $$
  select a.id, a.code, a.name, a.name_ar, a.type,
         greatest(sum(l.debit - l.credit), 0), greatest(sum(l.credit - l.debit), 0)
  from journal_lines l
  join journal_entries e on e.id = l.entry_id
  join accounts a on a.id = l.account_id
  where l.company_id = p_company and e.entry_date <= p_to
  group by a.id, a.code, a.name, a.name_ar, a.type
  having sum(l.debit - l.credit) <> 0
  order by a.code;
$$;
