-- AOAO ERP · 0002 · chart of accounts, cost codes, document numbering, and create_company().

create table public.accounts (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  code text not null,
  name text not null,
  name_ar text,
  type text not null check (type in ('asset','liability','equity','income','expense')),
  parent_id uuid references public.accounts(id),
  system_key text,                     -- set on accounts the posting rules rely on (ar, ap, vat_out ...)
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (company_id, code),
  unique (company_id, system_key)
);
create index on public.accounts(company_id, type);

create table public.cost_codes (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  code text not null,
  name text not null,
  name_ar text,
  account_id uuid references public.accounts(id),
  unique (company_id, code)
);

create table public.doc_counters (
  company_id uuid not null references public.companies(id) on delete cascade,
  doc_type text not null,
  prefix text not null,
  next_no integer not null default 1,
  primary key (company_id, doc_type)
);

alter table public.accounts enable row level security;
alter table public.cost_codes enable row level security;
alter table public.doc_counters enable row level security;

create policy accounts_select on public.accounts for select using (public.is_member(company_id));
create policy accounts_insert on public.accounts for insert with check (public.can_post(company_id) and system_key is null);
create policy accounts_update on public.accounts for update using (public.can_post(company_id)) with check (public.can_post(company_id));
create policy accounts_delete on public.accounts for delete using (public.can_post(company_id) and system_key is null);

create policy cost_codes_select on public.cost_codes for select using (public.is_member(company_id));
create policy cost_codes_write on public.cost_codes for all using (public.can_post(company_id)) with check (public.can_post(company_id));

create policy counters_select on public.doc_counters for select using (public.is_member(company_id));
create policy counters_update on public.doc_counters for update using (public.has_role(company_id, array['owner'])) with check (public.has_role(company_id, array['owner']));

-- System accounts keep their type and key: the posting rules depend on them.
create or replace function public.protect_system_account() returns trigger
language plpgsql as $$
begin
  if old.system_key is not null and (new.system_key is distinct from old.system_key or new.type <> old.type or new.company_id <> old.company_id) then
    raise exception 'System account % cannot change type or key', old.code;
  end if;
  return new;
end $$;
create trigger accounts_protect before update on public.accounts for each row execute function public.protect_system_account();

-- Next document number, e.g. IPC-0007. Locks the counter row so two users never get the same number.
create or replace function public.next_number(cid uuid, dtype text) returns text
language plpgsql security definer set search_path = public as $$
declare p text; n integer;
begin
  if not public.is_member(cid) then raise exception 'Not a member of this company'; end if;
  update doc_counters set next_no = next_no + 1 where company_id = cid and doc_type = dtype returning prefix, next_no - 1 into p, n;
  if p is null then
    insert into doc_counters (company_id, doc_type, prefix, next_no) values (cid, dtype, upper(dtype), 2)
    on conflict (company_id, doc_type) do update set next_no = doc_counters.next_no + 1
    returning prefix, next_no - 1 into p, n;
  end if;
  return p || '-' || lpad(n::text, 4, '0');
end $$;

-- Default chart of accounts for a UAE contractor.
create or replace function public.seed_company(cid uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into accounts (company_id, code, name, name_ar, type, system_key) values
   (cid,'1000','Cash at bank','النقدية بالبنوك','asset','bank'),
   (cid,'1010','Petty cash','العُهد النقدية','asset','petty'),
   (cid,'1100','Accounts receivable','العملاء','asset','ar'),
   (cid,'1150','Retention receivable','محتجزات لدى العملاء','asset','ret_recv'),
   (cid,'1200','Advances to vendors','دفعات مقدمة للموردين','asset','adv_vendor'),
   (cid,'1300','Input VAT','ضريبة المدخلات','asset','vat_in'),
   (cid,'2000','Accounts payable','الموردين','liability','ap'),
   (cid,'2050','Retention payable','محتجزات مقاولي الباطن','liability','ret_pay'),
   (cid,'2100','Advances from clients','دفعات مقدمة من العملاء','liability','adv_client'),
   (cid,'2200','Output VAT','ضريبة المخرجات','liability','vat_out'),
   (cid,'2300','Accrued site costs','مستحقات موقع (عمالة ومعدات)','liability','accrued_site'),
   (cid,'3000','Owner capital','رأس المال','equity','capital'),
   (cid,'3100','Retained earnings','أرباح مرحلة','equity','retained'),
   (cid,'3900','Opening balance offset','موازنة الأرصدة الافتتاحية','equity','opening'),
   (cid,'4000','Contract revenue','إيرادات العقود','income','revenue'),
   (cid,'4900','Other income','إيرادات أخرى','income',null),
   (cid,'5000','Subcontractor costs','تكاليف مقاولي الباطن','expense','cost_sub'),
   (cid,'5100','Materials','مواد','expense','cost_mat'),
   (cid,'5200','Labour','عمالة','expense','cost_lab'),
   (cid,'5300','Equipment','معدات','expense','cost_eqp'),
   (cid,'5400','Site expenses','مصروفات موقع','expense','cost_site'),
   (cid,'6000','Admin expenses','مصروفات إدارية','expense',null),
   (cid,'6100','Bank charges','مصروفات بنكية','expense',null);

  insert into cost_codes (company_id, code, name, name_ar, account_id)
  select cid, c.code, c.name, c.name_ar, a.id
  from (values ('SUB','Subcontract','مقاولي الباطن','cost_sub'),('MAT','Materials','مواد','cost_mat'),
               ('LAB','Labour','عمالة','cost_lab'),('EQP','Equipment','معدات','cost_eqp'),('SITE','Site overheads','مصروفات موقع','cost_site'))
       as c(code,name,name_ar,key)
  join accounts a on a.company_id = cid and a.system_key = c.key;

  insert into doc_counters (company_id, doc_type, prefix) values
   (cid,'JV','JV'),(cid,'IPC','IPC'),(cid,'BILL','BILL'),(cid,'QT','QT'),(cid,'CN','CN'),(cid,'DN','DN'),
   (cid,'VO','VO'),(cid,'SC','SC'),(cid,'RV','RV'),(cid,'PV','PV');
end $$;
revoke execute on function public.seed_company(uuid) from public, anon, authenticated;

-- The only way to create a company: the caller becomes its owner and gets the default chart.
create or replace function public.create_company(p_name text, p_name_ar text default null, p_trn text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare cid uuid;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  insert into companies (name, name_ar, trn, created_by) values (trim(p_name), nullif(trim(p_name_ar),''), nullif(trim(p_trn),''), auth.uid())
  returning id into cid;
  insert into company_members (company_id, user_id, role) values (cid, auth.uid(), 'owner');
  perform seed_company(cid);
  return cid;
end $$;
