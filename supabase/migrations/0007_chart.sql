-- AOAO ERP · 0007 · a full chart of accounts for a UAE contractor, arranged as a tree, and group headers.
-- Group accounts (is_group) only total their children: nothing can be posted to them.

alter table public.accounts add column if not exists is_group boolean not null default false;

create or replace function public.journal_line_not_group() returns trigger
language plpgsql as $$
begin
  if exists (select 1 from public.accounts where id = new.account_id and is_group) then
    raise exception 'You cannot post to a group account: choose one of the accounts under it';
  end if;
  return new;
end $$;
drop trigger if exists journal_line_not_group on public.journal_lines;
create trigger journal_line_not_group before insert or update of account_id on public.journal_lines
  for each row execute function public.journal_line_not_group();

-- Adds every account below that a company does not have yet (matched by code), then files each account under
-- its group. Existing accounts keep their names and balances; accounts a user created keep their parent.
create or replace function public.extend_chart(cid uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into accounts (company_id, code, name, name_ar, type, is_group)
  select cid, g.code, g.name, g.name_ar, g.type, true
  from (values
    ('1','Assets','الأصول','asset'),
    ('11','Current assets','الأصول المتداولة','asset'),
    ('15','Fixed assets','الأصول الثابتة','asset'),
    ('2','Liabilities','الخصوم','liability'),
    ('21','Current liabilities','الخصوم المتداولة','liability'),
    ('22','Long-term liabilities','الخصوم طويلة الأجل','liability'),
    ('3','Equity','حقوق الملكية','equity'),
    ('4','Income','الإيرادات','income'),
    ('5','Cost of contracts','تكاليف المشاريع المباشرة','expense'),
    ('6','General and administrative expenses','المصروفات العمومية والإدارية','expense'),
    ('61','Staff costs','تكاليف الموظفين','expense'),
    ('62','Office and premises','المكتب والمقر','expense'),
    ('63','Vehicles','السيارات','expense'),
    ('64','Government, legal and insurance','الرسوم الحكومية والقانونية والتأمين','expense'),
    ('65','Other expenses','مصروفات أخرى','expense')
  ) as g(code, name, name_ar, type)
  on conflict (company_id, code) do update set is_group = true;

  insert into accounts (company_id, code, name, name_ar, type)
  select cid, a.code, a.name, a.name_ar, a.type
  from (values
    ('1020','Cash on hand','الخزينة','asset'),
    ('1050','Cheques under collection (PDC received)','شيكات برسم التحصيل','asset'),
    ('1160','Unbilled work in progress','أعمال منفذة غير مفوترة','asset'),
    ('1210','Staff advances','سلف الموظفين','asset'),
    ('1220','Prepaid expenses','مصروفات مدفوعة مقدماً','asset'),
    ('1230','Deposits and guarantee margins','تأمينات وهوامش ضمانات بنكية','asset'),
    ('1400','Materials in store','مخزون المواد','asset'),
    ('1500','Machinery and equipment','الآلات والمعدات','asset'),
    ('1510','Vehicles','السيارات','asset'),
    ('1520','Furniture and office equipment','الأثاث والأجهزة المكتبية','asset'),
    ('1530','Computers and software','أجهزة الكمبيوتر والبرامج','asset'),
    ('1590','Accumulated depreciation','مجمع الإهلاك','asset'),
    ('2310','Accrued expenses','مصروفات مستحقة','liability'),
    ('2400','Salaries payable','رواتب مستحقة','liability'),
    ('2410','End of service provision','مخصص مكافأة نهاية الخدمة','liability'),
    ('2420','Leave and air ticket provision','مخصص الإجازات وتذاكر السفر','liability'),
    ('2450','Cheques issued not yet due (PDC issued)','شيكات صادرة مؤجلة','liability'),
    ('2500','Corporate tax payable','ضريبة الشركات المستحقة','liability'),
    ('2600','Bank loans','قروض بنكية','liability'),
    ('3200','Owner current account','جاري الشريك','equity'),
    ('4100','Variation order revenue','إيرادات أوامر التغيير','income'),
    ('4910','Equipment rental income','إيرادات تأجير معدات','income'),
    ('5500','Equipment hire','إيجار معدات','expense'),
    ('5600','Transport and delivery','نقل وتوصيل','expense'),
    ('5700','Site staff salaries','رواتب موظفي المواقع','expense'),
    ('5800','Permits and authority fees','رسوم تصاريح وجهات حكومية','expense'),
    ('5900','Site equipment depreciation','إهلاك معدات المواقع','expense'),
    ('6010','Office staff salaries','رواتب الموظفين الإداريين','expense'),
    ('6020','Allowances and overtime','بدلات وأوفر تايم','expense'),
    ('6030','End of service benefits','مكافأة نهاية الخدمة','expense'),
    ('6040','Visas, labour cards and Emirates ID','التأشيرات وبطاقات العمل والهوية','expense'),
    ('6050','Medical insurance','التأمين الصحي','expense'),
    ('6060','Staff accommodation','سكن الموظفين والعمال','expense'),
    ('6070','Air tickets and leave','تذاكر السفر والإجازات','expense'),
    ('6110','Office rent','إيجار المكتب','expense'),
    ('6120','Electricity and water (DEWA)','الكهرباء والمياه','expense'),
    ('6130','Telephone and internet','الاتصالات والإنترنت','expense'),
    ('6140','Stationery and office supplies','أدوات مكتبية','expense'),
    ('6145','IT, software and subscriptions','برامج واشتراكات','expense'),
    ('6170','Vehicle fuel','وقود السيارات','expense'),
    ('6180','Vehicle maintenance, Salik and parking','صيانة السيارات وسالك والمواقف','expense'),
    ('6150','Trade licence and government fees','الرخصة التجارية والرسوم الحكومية','expense'),
    ('6160','Audit, legal and professional fees','أتعاب التدقيق والاستشارات القانونية','expense'),
    ('6190','Insurance (CAR, workmen''s compensation)','التأمين (أخطار المقاول وإصابات العمل)','expense'),
    ('6200','Marketing and tenders','التسويق والمناقصات','expense'),
    ('6210','Repairs and maintenance','الصيانة والإصلاحات','expense'),
    ('6220','Depreciation','الإهلاك','expense'),
    ('6230','Fines and penalties','الغرامات والمخالفات','expense'),
    ('6240','Hospitality','الضيافة','expense'),
    ('6900','Corporate tax','ضريبة الشركات','expense')
  ) as a(code, name, name_ar, type)
  on conflict (company_id, code) do nothing;

  -- file every account under its group, leaving alone accounts that already sit under a non-group parent (bank accounts)
  update accounts a set parent_id = g.id
  from (values
    ('11','1000'),('11','1010'),('11','1020'),('11','1050'),('11','1100'),('11','1150'),('11','1160'),('11','1200'),('11','1210'),
    ('11','1220'),('11','1230'),('11','1300'),('11','1400'),
    ('15','1500'),('15','1510'),('15','1520'),('15','1530'),('15','1590'),
    ('1','11'),('1','15'),
    ('21','2000'),('21','2050'),('21','2100'),('21','2200'),('21','2300'),('21','2310'),('21','2400'),('21','2420'),('21','2450'),('21','2500'),
    ('22','2410'),('22','2600'),
    ('2','21'),('2','22'),
    ('3','3000'),('3','3100'),('3','3200'),('3','3900'),
    ('4','4000'),('4','4100'),('4','4900'),('4','4910'),
    ('5','5000'),('5','5100'),('5','5200'),('5','5300'),('5','5400'),('5','5500'),('5','5600'),('5','5700'),('5','5800'),('5','5900'),
    ('61','6010'),('61','6020'),('61','6030'),('61','6040'),('61','6050'),('61','6060'),('61','6070'),
    ('62','6110'),('62','6120'),('62','6130'),('62','6140'),('62','6145'),('62','6210'),
    ('63','6170'),('63','6180'),
    ('64','6150'),('64','6160'),('64','6190'),('64','6230'),('64','6900'),
    ('65','6000'),('65','6100'),('65','6200'),('65','6220'),('65','6240'),
    ('6','61'),('6','62'),('6','63'),('6','64'),('6','65')
  ) as m(parent_code, child_code)
  join accounts g on g.company_id = cid and g.code = m.parent_code
  where a.company_id = cid and a.code = m.child_code
    and (a.parent_id is null or exists (select 1 from accounts p where p.id = a.parent_id and p.is_group));

  update accounts set name = 'Other admin expenses', name_ar = 'مصروفات إدارية أخرى'
  where company_id = cid and code = '6000' and name = 'Admin expenses';

  insert into cost_codes (company_id, code, name, name_ar, account_id)
  select cid, c.code, c.name, c.name_ar, a.id
  from (values ('HIRE','Equipment hire','إيجار معدات','5500'),('TRN','Transport','نقل','5600'),('STAFF','Site staff','موظفو الموقع','5700'),('PERMIT','Permits and fees','تصاريح ورسوم','5800'))
       as c(code, name, name_ar, acode)
  join accounts a on a.company_id = cid and a.code = c.acode
  on conflict (company_id, code) do nothing;
end $$;
revoke execute on function public.extend_chart(uuid) from public, anon, authenticated;

-- New companies get the full chart: wrap the original seed.
alter function public.seed_company(uuid) rename to seed_company_base;
create or replace function public.seed_company(cid uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.seed_company_base(cid);
  perform public.extend_chart(cid);
end $$;
revoke execute on function public.seed_company(uuid) from public, anon, authenticated;
revoke execute on function public.seed_company_base(uuid) from public, anon, authenticated;

-- Existing companies get the new accounts now.
do $$ declare c record; begin
  for c in select id from public.companies loop perform public.extend_chart(c.id); end loop;
end $$;

-- Accounts are added and edited through this function so codes, types and parents stay consistent.
create or replace function public.save_account(p_company uuid, p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare aid uuid := nullif(p->>'id','')::uuid; par accounts%rowtype; cur accounts%rowtype;
  code text := trim(coalesce(p->>'code','')); nm text := trim(coalesce(p->>'name',''));
begin
  if not public.can_post(p_company) then raise exception 'Only an owner or accountant can change the chart of accounts'; end if;
  if nm = '' then raise exception 'Name is required'; end if;
  if aid is not null then
    select * into cur from accounts where id = aid and company_id = p_company;
    if cur.id is null then raise exception 'Account not found'; end if;
    update accounts set name = nm, name_ar = nullif(trim(p->>'name_ar'),''), is_active = coalesce((p->>'is_active')::boolean, is_active)
    where id = aid;
    if cur.system_key is not null and not coalesce((p->>'is_active')::boolean, true) then
      raise exception 'System accounts cannot be switched off';
    end if;
    return aid;
  end if;
  select * into par from accounts where id = nullif(p->>'parent_id','')::uuid and company_id = p_company;
  if par.id is null then raise exception 'Choose the group the account goes under'; end if;
  if not par.is_group then raise exception 'Accounts go under a group'; end if;
  if code = '' then raise exception 'Code is required'; end if;
  insert into accounts (company_id, code, name, name_ar, type, parent_id, is_group)
  values (p_company, code, nm, nullif(trim(p->>'name_ar'),''), par.type, par.id, coalesce((p->>'is_group')::boolean, false))
  returning id into aid;
  return aid;
end $$;
