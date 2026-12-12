-- AOAO ERP · 0005 · sales and purchase documents, receipts and payments, petty cash and transfers.
-- Every document is saved through save_doc() and posted through post_doc(); every receipt or payment
-- through save_payment(). These functions compute the amounts on the server and write the journal
-- with post_journal(), so the ledger always matches the documents.
--
-- Kinds and what posting does (negative line amounts flip to the other side, e.g. advance recovery):
--   invoice, ipc   Cr line accounts · Cr output VAT · Dr retention receivable · Dr receivable (net)
--   credit_note    the reverse of an invoice
--   bill, sc_ipc   Dr line accounts · Dr input VAT · Cr retention payable · Cr payable (net)
--   debit_note     the reverse of a bill
--   expense        Dr line accounts · Dr input VAT · Cr the bank or petty cash it was paid from

-- Cash accounts: banks and petty cash floats share one table.
alter table public.bank_accounts add column if not exists kind text not null default 'bank' check (kind in ('bank','petty'));
alter table public.bank_accounts add column if not exists custodian text;

create or replace function public.create_cash_account(p_company uuid, p_name text, p_kind text default 'bank', p_bank text default null, p_iban text default null, p_custodian text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare aid uuid; bid uuid; parent uuid; pcode text; n integer; k text := case when p_kind = 'petty' then 'petty' else 'bank' end;
begin
  if not public.can_post(p_company) then raise exception 'Only an owner or accountant can add bank or petty cash accounts'; end if;
  if length(trim(coalesce(p_name,''))) = 0 then raise exception 'Name is required'; end if;
  select id, code into parent, pcode from accounts where company_id = p_company and system_key = k;
  select count(*) + 1 into n from accounts where company_id = p_company and parent_id = parent;
  while exists (select 1 from accounts where company_id = p_company and code = pcode || '-' || lpad(n::text, 2, '0')) loop n := n + 1; end loop;
  insert into accounts (company_id, code, name, type, parent_id) values (p_company, pcode || '-' || lpad(n::text, 2, '0'), trim(p_name), 'asset', parent)
  returning id into aid;
  insert into bank_accounts (company_id, name, bank_name, iban, account_id, kind, custodian)
  values (p_company, trim(p_name), nullif(trim(p_bank),''), nullif(trim(p_iban),''), aid, k, nullif(trim(p_custodian),''))
  returning id into bid;
  return bid;
end $$;

create or replace function public.create_bank_account(p_company uuid, p_name text, p_bank text default null, p_iban text default null) returns uuid
language sql security definer set search_path = public as $$ select public.create_cash_account(p_company, p_name, 'bank', p_bank, p_iban, null); $$;

-- Move money between two cash accounts (bank to petty cash top-up, bank to bank).
create or replace function public.post_transfer(p_company uuid, p_date date, p_from uuid, p_to uuid, p_amount numeric, p_memo text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare fa uuid; ta uuid;
begin
  if not public.can_post(p_company) then raise exception 'Only an owner or accountant can post transfers'; end if;
  if p_from = p_to then raise exception 'Choose two different accounts'; end if;
  if coalesce(p_amount, 0) <= 0 then raise exception 'Amount must be more than zero'; end if;
  select account_id into fa from bank_accounts where id = p_from and company_id = p_company;
  select account_id into ta from bank_accounts where id = p_to and company_id = p_company;
  if fa is null or ta is null then raise exception 'Account does not belong to this company'; end if;
  return public.post_journal(p_company, p_date, coalesce(nullif(trim(p_memo),''), 'Transfer'),
    jsonb_build_array(jsonb_build_object('account_id', ta, 'debit', p_amount), jsonb_build_object('account_id', fa, 'credit', p_amount)), 'transfer');
end $$;

create table public.docs (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  kind text not null check (kind in ('invoice','ipc','credit_note','bill','sc_ipc','debit_note','expense')),
  number text not null,
  status text not null default 'draft' check (status in ('draft','submitted','posted')),
  contact_id uuid references public.contacts(id),
  project_id uuid references public.projects(id),
  doc_date date not null,
  due_date date,
  reference text,
  notes text,
  ret_pct numeric(5,2) not null default 0 check (ret_pct between 0 and 100),
  paid_from uuid references public.bank_accounts(id),
  applies_to uuid references public.docs(id),
  ipc_no integer,
  cum_to_date numeric(18,2),
  prev_certified numeric(18,2),
  subtotal numeric(18,2) not null default 0,
  vat numeric(18,2) not null default 0,
  total numeric(18,2) not null default 0,
  retention numeric(18,2) not null default 0,
  net numeric(18,2) not null default 0,
  created_by uuid references auth.users(id),
  posted_by uuid references auth.users(id),
  posted_at timestamptz,
  created_at timestamptz not null default now(),
  unique (company_id, number)
);
create index on public.docs(company_id, kind, doc_date);
create index on public.docs(contact_id);
create index on public.docs(project_id);

create table public.doc_lines (
  id uuid primary key default gen_random_uuid(),
  doc_id uuid not null references public.docs(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete cascade,
  sort integer not null default 0,
  description text,
  account_id uuid not null references public.accounts(id),
  cost_code_id uuid references public.cost_codes(id),
  qty numeric(18,4) not null default 1,
  rate numeric(18,4) not null default 0,
  vat_rate numeric(5,2) not null default 5 check (vat_rate between 0 and 100),
  amount numeric(18,2) not null default 0,
  vat numeric(18,2) not null default 0
);
create index on public.doc_lines(doc_id);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  kind text not null check (kind in ('receipt','payment')),
  number text not null,
  purpose text not null default 'settle' check (purpose in ('settle','advance')),
  contact_id uuid not null references public.contacts(id),
  bank_account_id uuid not null references public.bank_accounts(id),
  project_id uuid references public.projects(id),
  pay_date date not null,
  amount numeric(18,2) not null check (amount > 0),
  method text not null default 'transfer' check (method in ('transfer','cheque','cash','card')),
  cheque_no text,
  cheque_date date,
  reference text,
  memo text,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  unique (company_id, number)
);
create index on public.payments(company_id, kind, pay_date);

create table public.allocations (
  payment_id uuid not null references public.payments(id) on delete cascade,
  doc_id uuid not null references public.docs(id),
  company_id uuid not null references public.companies(id) on delete cascade,
  amount numeric(18,2) not null check (amount > 0),
  primary key (payment_id, doc_id)
);
create index on public.allocations(doc_id);

alter table public.docs enable row level security;
alter table public.doc_lines enable row level security;
alter table public.payments enable row level security;
alter table public.allocations enable row level security;
create policy docs_select on public.docs for select using (public.is_member(company_id));
create policy doc_lines_select on public.doc_lines for select using (public.is_member(company_id));
create policy payments_select on public.payments for select using (public.is_member(company_id));
create policy allocations_select on public.allocations for select using (public.is_member(company_id));
-- no write policies: documents and payments are written only through the functions below.
grant select, insert, update, delete on public.docs, public.doc_lines, public.payments, public.allocations to authenticated;

-- What is still owed on a posted document: net, less receipts or payments allocated, less posted credit or debit notes against it.
create or replace function public.doc_due(p_doc uuid) returns numeric
language sql stable set search_path = public as $$
  select d.net
       - coalesce((select sum(a.amount) from allocations a where a.doc_id = d.id), 0)
       - coalesce((select sum(n.total) from docs n where n.applies_to = d.id and n.status = 'posted'), 0)
  from docs d where d.id = p_doc;
$$;

create or replace view public.doc_list with (security_invoker = true) as
  select d.*, c.name as contact_name, p.code as project_code, p.name as project_name,
         case when d.status = 'posted' and d.kind in ('invoice','ipc','bill','sc_ipc') then public.doc_due(d.id) else 0 end as due
  from docs d
  left join contacts c on c.id = d.contact_id
  left join projects p on p.id = d.project_id;
grant select on public.doc_list to authenticated;

create or replace function public.doc_side(k text) returns text language sql immutable as $$
  select case when k in ('invoice','ipc','credit_note') then 'sales' else 'purchase' end;
$$;

-- Save a draft (new or edited). p_doc: {id?, kind, contact_id, project_id, doc_date, due_date, reference, notes,
-- ret_pct, paid_from, applies_to, cum_to_date, lines:[{description, account_id, cost_code_id, qty, rate, vat_rate}]}
create or replace function public.save_doc(p_company uuid, p_doc jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  did uuid := nullif(p_doc->>'id','')::uuid;
  k text := p_doc->>'kind';
  cur docs%rowtype;
  ct uuid := nullif(p_doc->>'contact_id','')::uuid;
  pj uuid := nullif(p_doc->>'project_id','')::uuid;
  pf uuid := nullif(p_doc->>'paid_from','')::uuid;
  ap uuid := nullif(p_doc->>'applies_to','')::uuid;
  rp numeric := coalesce(nullif(p_doc->>'ret_pct','')::numeric, 0);
  ln jsonb; amt numeric; v numeric; q numeric; r numeric; vr numeric;
  sub numeric := 0; vt numeric := 0; gross numeric := 0; ret numeric; n integer := 0; i integer := 0;
  ckind text; prev numeric;
  pref text := case k when 'invoice' then 'INV' when 'ipc' then 'IPC' when 'credit_note' then 'CN' when 'bill' then 'BILL'
                      when 'sc_ipc' then 'SC' when 'debit_note' then 'DN' when 'expense' then 'EXP' end;
begin
  if pref is null then raise exception 'Unknown document type'; end if;
  if public.doc_side(k) = 'sales' then
    if not public.can_post(p_company) then raise exception 'Only an owner or accountant can write sales documents'; end if;
  elsif not public.has_role(p_company, array['owner','accountant','engineer']) then
    raise exception 'Your role cannot write purchase documents';
  end if;
  if nullif(p_doc->>'doc_date','') is null then raise exception 'Date is required'; end if;

  if did is not null then
    select * into cur from docs where id = did and company_id = p_company;
    if cur.id is null then raise exception 'Document not found'; end if;
    if cur.status = 'posted' then raise exception 'Unpost the document before changing it'; end if;
    if cur.kind <> k then raise exception 'The document type cannot change'; end if;
    if not public.can_post(p_company) and cur.created_by is distinct from auth.uid() then raise exception 'You can only change your own drafts'; end if;
  end if;

  if k <> 'expense' and ct is null then raise exception 'Choose a customer or vendor'; end if;
  if ct is not null then
    select kind into ckind from contacts where id = ct and company_id = p_company;
    if ckind is null then raise exception 'Contact does not belong to this company'; end if;
    if public.doc_side(k) = 'sales' and ckind <> 'customer' then raise exception 'Choose a customer'; end if;
    if public.doc_side(k) = 'purchase' and ckind <> 'vendor' then raise exception 'Choose a vendor'; end if;
  end if;
  if pj is not null and not exists (select 1 from projects where id = pj and company_id = p_company) then raise exception 'Project does not belong to this company'; end if;
  if k in ('ipc','sc_ipc') and pj is null then raise exception 'An IPC needs a project'; end if;
  if k = 'expense' then
    if pf is null or not exists (select 1 from bank_accounts where id = pf and company_id = p_company) then raise exception 'Choose the bank or petty cash it was paid from'; end if;
  else pf := null; end if;
  if k in ('credit_note','debit_note') then
    if ap is not null and not exists (select 1 from docs where id = ap and company_id = p_company and status = 'posted' and contact_id = ct
        and kind = any(case when k = 'credit_note' then array['invoice','ipc'] else array['bill','sc_ipc'] end)) then
      raise exception 'The note must point to a posted document of the same customer or vendor'; end if;
  else ap := null; end if;
  if k not in ('invoice','ipc','bill','sc_ipc') then rp := 0; end if;

  if jsonb_typeof(p_doc->'lines') <> 'array' then raise exception 'Lines must be a list'; end if;
  for ln in select * from jsonb_array_elements(p_doc->'lines') loop
    if nullif(ln->>'account_id','') is null then continue; end if;
    if not exists (select 1 from accounts where id = (ln->>'account_id')::uuid and company_id = p_company and is_active) then raise exception 'Account does not belong to this company'; end if;
    if nullif(ln->>'cost_code_id','') is not null and not exists (select 1 from cost_codes where id = (ln->>'cost_code_id')::uuid and company_id = p_company) then raise exception 'Cost code does not belong to this company'; end if;
    q := coalesce(nullif(ln->>'qty','')::numeric, 1); r := coalesce(nullif(ln->>'rate','')::numeric, 0); vr := coalesce(nullif(ln->>'vat_rate','')::numeric, 0);
    if vr < 0 or vr > 100 then raise exception 'VAT rate must be between 0 and 100'; end if;
    amt := round(q * r, 2); v := round(amt * vr / 100, 2);
    if amt = 0 then continue; end if;
    sub := sub + amt; vt := vt + v; n := n + 1;
    if amt > 0 then gross := gross + amt; end if;
  end loop;
  if n = 0 then raise exception 'Add at least one line with an amount'; end if;
  if sub + vt <= 0 then raise exception 'The total must be more than zero'; end if;
  ret := round(gross * rp / 100, 2);

  if did is null then
    if k in ('ipc','sc_ipc') then
      select coalesce(max(ipc_no), 0) + 1 into i from docs
        where company_id = p_company and kind = k and project_id = pj and (k = 'ipc' or contact_id = ct);
    end if;
    insert into docs (company_id, kind, number, contact_id, project_id, doc_date, due_date, reference, notes, ret_pct, paid_from, applies_to, ipc_no, created_by)
    values (p_company, k, next_number(p_company, pref), ct, pj, (p_doc->>'doc_date')::date, nullif(p_doc->>'due_date','')::date,
            nullif(trim(p_doc->>'reference'),''), nullif(trim(p_doc->>'notes'),''), rp, pf, ap, nullif(i, 0), auth.uid())
    returning id into did;
  else
    update docs set contact_id = ct, project_id = pj, doc_date = (p_doc->>'doc_date')::date, due_date = nullif(p_doc->>'due_date','')::date,
      reference = nullif(trim(p_doc->>'reference'),''), notes = nullif(trim(p_doc->>'notes'),''), ret_pct = rp, paid_from = pf, applies_to = ap
    where id = did;
    delete from doc_lines where doc_id = did;
  end if;

  if k in ('ipc','sc_ipc') then
    select coalesce(sum(subtotal), 0) into prev from docs
      where company_id = p_company and kind = k and project_id = pj and status = 'posted' and id <> did and (k = 'ipc' or contact_id = ct);
    update docs set prev_certified = prev, cum_to_date = nullif(p_doc->>'cum_to_date','')::numeric where id = did;
  end if;

  i := 0;
  for ln in select * from jsonb_array_elements(p_doc->'lines') loop
    if nullif(ln->>'account_id','') is null then continue; end if;
    q := coalesce(nullif(ln->>'qty','')::numeric, 1); r := coalesce(nullif(ln->>'rate','')::numeric, 0); vr := coalesce(nullif(ln->>'vat_rate','')::numeric, 0);
    amt := round(q * r, 2);
    if amt = 0 then continue; end if;
    i := i + 1;
    insert into doc_lines (doc_id, company_id, sort, description, account_id, cost_code_id, qty, rate, vat_rate, amount, vat)
    values (did, p_company, i, nullif(trim(ln->>'description'),''), (ln->>'account_id')::uuid, nullif(ln->>'cost_code_id','')::uuid, q, r, vr, amt, round(amt * vr / 100, 2));
  end loop;

  update docs set subtotal = sub, vat = vt, total = sub + vt, retention = ret, net = sub + vt - ret where id = did;
  return did;
end $$;

-- One journal line; a negative amount goes to the other side. Returns null for zero.
create or replace function public.jline(p_acc uuid, p_side text, p_amt numeric, p_proj uuid, p_contact uuid, p_cc uuid, p_memo text) returns jsonb
language sql immutable as $$
  select case when coalesce(p_amt, 0) = 0 then null else jsonb_strip_nulls(jsonb_build_object(
    'account_id', p_acc,
    case when (p_side = 'D') = (p_amt > 0) then 'debit' else 'credit' end, abs(p_amt),
    'project_id', p_proj, 'contact_id', p_contact, 'cost_code_id', p_cc, 'memo', p_memo)) end;
$$;

create or replace function public.post_doc(p_doc uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare d docs%rowtype; co companies%rowtype; lines jsonb := '[]'::jsonb; l doc_lines%rowtype; x jsonb;
  side text; ctr uuid; vat_acc uuid; ret_acc uuid; memo text; jid uuid; vs text;
begin
  select * into d from docs where id = p_doc;
  if d.id is null then raise exception 'Document not found'; end if;
  if not public.can_post(d.company_id) then raise exception 'Only an owner or accountant can post documents'; end if;
  if d.status = 'posted' then raise exception 'Already posted'; end if;
  select * into co from companies where id = d.company_id;
  if d.total > co.approval_limit and not public.has_role(d.company_id, array['owner']) then
    raise exception 'Documents above % need the owner to post them', co.approval_limit; end if;

  -- side of the item lines; the counter entry goes the other way
  side := case when d.kind in ('invoice','ipc','debit_note') then 'C' else 'D' end;
  vs := case when public.doc_side(d.kind) = 'sales' then 'vat_out' else 'vat_in' end;
  select id into vat_acc from accounts where company_id = d.company_id and system_key = vs;
  if d.kind = 'expense' then
    select account_id into ctr from bank_accounts where id = d.paid_from;
  else
    select id into ctr from accounts where company_id = d.company_id and system_key = case when public.doc_side(d.kind) = 'sales' then 'ar' else 'ap' end;
  end if;
  select id into ret_acc from accounts where company_id = d.company_id and system_key = case when public.doc_side(d.kind) = 'sales' then 'ret_recv' else 'ret_pay' end;
  memo := d.number || coalesce(' · ' || (select name from contacts where id = d.contact_id), '') || coalesce(' · ' || d.reference, '');

  for l in select * from doc_lines where doc_id = d.id order by sort loop
    x := public.jline(l.account_id, side, l.amount, d.project_id, null, l.cost_code_id, coalesce(l.description, memo));
    if x is not null then lines := lines || x; end if;
  end loop;
  x := public.jline(vat_acc, side, d.vat, null, null, null, memo); if x is not null then lines := lines || x; end if;
  x := public.jline(ret_acc, case when side = 'C' then 'D' else 'C' end, d.retention, d.project_id, d.contact_id, null, memo); if x is not null then lines := lines || x; end if;
  x := public.jline(ctr, case when side = 'C' then 'D' else 'C' end, d.net, d.project_id, d.contact_id, null, memo); if x is not null then lines := lines || x; end if;

  jid := public.post_journal(d.company_id, d.doc_date, memo, lines, 'doc', d.id);
  update docs set status = 'posted', posted_by = auth.uid(), posted_at = now() where id = d.id;
  return jid;
end $$;

create or replace function public.unpost_doc(p_doc uuid) returns void
language plpgsql security definer set search_path = public as $$
declare d docs%rowtype;
begin
  select * into d from docs where id = p_doc;
  if d.id is null then raise exception 'Document not found'; end if;
  if not public.can_post(d.company_id) then raise exception 'Only an owner or accountant can unpost documents'; end if;
  if d.status <> 'posted' then raise exception 'The document is not posted'; end if;
  if exists (select 1 from allocations where doc_id = d.id) then raise exception 'Remove the receipts or payments allocated to it first'; end if;
  if exists (select 1 from docs where applies_to = d.id and status = 'posted') then raise exception 'Unpost the credit or debit notes against it first'; end if;
  delete from journal_entries where company_id = d.company_id and source_type = 'doc' and source_id = d.id;
  update docs set status = 'draft', posted_by = null, posted_at = null where id = d.id;
end $$;

create or replace function public.submit_doc(p_doc uuid) returns void
language plpgsql security definer set search_path = public as $$
declare d docs%rowtype;
begin
  select * into d from docs where id = p_doc;
  if d.id is null or not public.is_member(d.company_id) then raise exception 'Document not found'; end if;
  if d.status <> 'draft' then raise exception 'Only drafts can be sent for approval'; end if;
  if not public.can_post(d.company_id) and d.created_by is distinct from auth.uid() then raise exception 'You can only send your own drafts'; end if;
  update docs set status = 'submitted' where id = d.id;
end $$;

create or replace function public.delete_doc(p_doc uuid) returns void
language plpgsql security definer set search_path = public as $$
declare d docs%rowtype;
begin
  select * into d from docs where id = p_doc;
  if d.id is null or not public.is_member(d.company_id) then raise exception 'Document not found'; end if;
  if d.status = 'posted' then raise exception 'Unpost the document before deleting it'; end if;
  if not public.can_post(d.company_id) and d.created_by is distinct from auth.uid() then raise exception 'You can only delete your own drafts'; end if;
  if exists (select 1 from docs where applies_to = d.id) then raise exception 'Delete the notes that point to it first'; end if;
  delete from docs where id = d.id;
end $$;

-- Receipt from a customer or payment to a vendor, allocated to posted documents, posted at once.
-- p: {kind, purpose, contact_id, bank_account_id, project_id, pay_date, amount, method, cheque_no, cheque_date, reference, memo, allocations:[{doc_id, amount}]}
create or replace function public.save_payment(p_company uuid, p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare k text := p->>'kind'; pur text := coalesce(nullif(p->>'purpose',''), 'settle');
  ct uuid := nullif(p->>'contact_id','')::uuid; ba uuid := nullif(p->>'bank_account_id','')::uuid; pj uuid := nullif(p->>'project_id','')::uuid;
  amt numeric := round(coalesce(nullif(p->>'amount','')::numeric, 0), 2);
  ckind text; bacc uuid; ctl uuid; pid uuid; a jsonb; dd docs%rowtype; aamt numeric; atot numeric := 0; memo text; cname text;
begin
  if k not in ('receipt','payment') then raise exception 'Unknown payment type'; end if;
  if pur not in ('settle','advance') then raise exception 'Unknown purpose'; end if;
  if not public.can_post(p_company) then raise exception 'Only an owner or accountant can record receipts and payments'; end if;
  if nullif(p->>'pay_date','') is null then raise exception 'Date is required'; end if;
  if amt <= 0 then raise exception 'Amount must be more than zero'; end if;
  select kind, name into ckind, cname from contacts where id = ct and company_id = p_company;
  if ckind is null then raise exception 'Choose a customer or vendor'; end if;
  if (k = 'receipt' and ckind <> 'customer') or (k = 'payment' and ckind <> 'vendor') then raise exception 'Receipts come from customers and payments go to vendors'; end if;
  select account_id into bacc from bank_accounts where id = ba and company_id = p_company;
  if bacc is null then raise exception 'Choose a bank or petty cash account'; end if;
  if pj is not null and not exists (select 1 from projects where id = pj and company_id = p_company) then raise exception 'Project does not belong to this company'; end if;
  select id into ctl from accounts where company_id = p_company and system_key =
    case when k = 'receipt' and pur = 'advance' then 'adv_client' when k = 'receipt' then 'ar' when pur = 'advance' then 'adv_vendor' else 'ap' end;

  insert into payments (company_id, kind, number, purpose, contact_id, bank_account_id, project_id, pay_date, amount, method, cheque_no, cheque_date, reference, memo, created_by)
  values (p_company, k, next_number(p_company, case when k = 'receipt' then 'RV' else 'PV' end), pur, ct, ba, pj, (p->>'pay_date')::date, amt,
          coalesce(nullif(p->>'method',''), 'transfer'), nullif(trim(p->>'cheque_no'),''), nullif(p->>'cheque_date','')::date,
          nullif(trim(p->>'reference'),''), nullif(trim(p->>'memo'),''), auth.uid())
  returning id into pid;

  if pur = 'settle' and jsonb_typeof(p->'allocations') = 'array' then
    for a in select * from jsonb_array_elements(p->'allocations') loop
      aamt := round(coalesce(nullif(a->>'amount','')::numeric, 0), 2);
      if aamt <= 0 then continue; end if;
      select * into dd from docs where id = (a->>'doc_id')::uuid and company_id = p_company;
      if dd.id is null or dd.status <> 'posted' or dd.contact_id <> ct
         or dd.kind <> all(case when k = 'receipt' then array['invoice','ipc'] else array['bill','sc_ipc'] end) then
        raise exception 'You can only allocate to posted documents of the same customer or vendor'; end if;
      if aamt > public.doc_due(dd.id) then raise exception '% has only % left to pay', dd.number, public.doc_due(dd.id); end if;
      insert into allocations (payment_id, doc_id, company_id, amount) values (pid, dd.id, p_company, aamt);
      atot := atot + aamt;
    end loop;
  end if;
  if atot > amt then raise exception 'Allocations (%) are more than the amount (%)', atot, amt; end if;

  memo := (select number from payments where id = pid) || ' · ' || cname || coalesce(' · ' || nullif(trim(p->>'reference'),''), '');
  perform public.post_journal(p_company, (p->>'pay_date')::date, memo,
    case when k = 'receipt' then
      jsonb_build_array(public.jline(bacc, 'D', amt, pj, null, null, memo), public.jline(ctl, 'C', amt, pj, ct, null, memo))
    else
      jsonb_build_array(public.jline(ctl, 'D', amt, pj, ct, null, memo), public.jline(bacc, 'C', amt, pj, null, null, memo))
    end, 'payment', pid);
  return pid;
end $$;

create or replace function public.delete_payment(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare cid uuid;
begin
  select company_id into cid from payments where id = p_id;
  if cid is null then raise exception 'Not found'; end if;
  if not public.can_post(cid) then raise exception 'Only an owner or accountant can delete receipts and payments'; end if;
  delete from journal_entries where company_id = cid and source_type = 'payment' and source_id = p_id;
  delete from payments where id = p_id;
end $$;

-- Journals written by a document or a payment are changed through that document, not deleted by hand.
create or replace function public.delete_journal(p_entry_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare cid uuid; st text;
begin
  select company_id, source_type into cid, st from journal_entries where id = p_entry_id;
  if cid is null then raise exception 'Journal not found'; end if;
  if not public.can_post(cid) then raise exception 'Only an owner or accountant can delete journals'; end if;
  if st in ('doc','payment') then raise exception 'This journal belongs to a document or payment: unpost or delete that instead'; end if;
  delete from journal_entries where id = p_entry_id;
end $$;

-- Balances per account for a period: movement between the dates and the closing balance at p_to.
-- Runs with the caller's rights, so RLS applies.
create or replace function public.account_balances(p_company uuid, p_from date, p_to date, p_project uuid default null)
returns table (account_id uuid, code text, name text, name_ar text, type text, system_key text, period_debit numeric, period_credit numeric, closing numeric)
language sql stable as $$
  select a.id, a.code, a.name, a.name_ar, a.type, a.system_key,
         coalesce(sum(l.debit) filter (where e.entry_date >= p_from), 0),
         coalesce(sum(l.credit) filter (where e.entry_date >= p_from), 0),
         coalesce(sum(l.debit - l.credit), 0)
  from accounts a
  join journal_lines l on l.account_id = a.id and (p_project is null or l.project_id = p_project)
  join journal_entries e on e.id = l.entry_id and e.entry_date <= p_to
  where a.company_id = p_company
  group by a.id
  order by a.code;
$$;
