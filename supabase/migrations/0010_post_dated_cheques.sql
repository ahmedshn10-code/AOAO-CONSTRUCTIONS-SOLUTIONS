-- 0010 · Post-dated cheques (PDC)
-- A receipt or payment by cheque dated after the voucher date is a post-dated cheque:
--   receipt:  Dr 1050 Cheques under collection   Cr customer (or client advance)
--   payment:  Dr vendor (or vendor advance)       Cr 2450 Cheques issued not yet due
-- Later, on the cheque register:
--   deposit   receipts only, status change, no journal
--   clear     receipt: Dr bank Cr 1050   ·   payment: Dr 2450 Cr bank        (journal 'cheque_clear')
--   bounce    before clearing: receipt Dr customer Cr 1050 · payment Dr 2450 Cr vendor
--             after clearing:  receipt Dr customer Cr bank · payment Dr bank Cr vendor (journal 'cheque_bounce')
--             the voucher's allocations are removed, so the invoices or bills are owed again.
-- Cheques dated on or before the voucher date post straight to the bank, as before.

alter table public.payments add column if not exists cheque_bank text;
alter table public.payments add column if not exists cheque_status text
  check (cheque_status in ('pending','deposited','cleared','bounced'));
alter table public.payments add column if not exists cheque_status_date date;
create index if not exists payments_pdc_idx on public.payments(company_id, cheque_status, cheque_date) where cheque_status is not null;

-- The two PDC accounts become system accounts so posting can find them.
create or replace function public.mark_pdc_accounts(cid uuid) returns void
language plpgsql security definer set search_path = public as $$
declare g uuid;
begin
  if not exists (select 1 from accounts where company_id = cid and system_key = 'pdc_in') then
    update accounts set system_key = 'pdc_in', is_active = true where company_id = cid and code = '1050' and system_key is null and not is_group;
    if not found then
      select id into g from accounts where company_id = cid and code = '11' and is_group;
      insert into accounts (company_id, code, name, name_ar, type, parent_id, system_key)
      values (cid, case when exists (select 1 from accounts where company_id = cid and code = '1050') then '1051' else '1050' end,
              'Cheques under collection (PDC received)', 'شيكات برسم التحصيل', 'asset', g, 'pdc_in');
    end if;
  end if;
  if not exists (select 1 from accounts where company_id = cid and system_key = 'pdc_out') then
    update accounts set system_key = 'pdc_out', is_active = true where company_id = cid and code = '2450' and system_key is null and not is_group;
    if not found then
      select id into g from accounts where company_id = cid and code = '21' and is_group;
      insert into accounts (company_id, code, name, name_ar, type, parent_id, system_key)
      values (cid, case when exists (select 1 from accounts where company_id = cid and code = '2450') then '2451' else '2450' end,
              'Cheques issued not yet due (PDC issued)', 'شيكات صادرة مؤجلة', 'liability', g, 'pdc_out');
    end if;
  end if;
end $$;
revoke execute on function public.mark_pdc_accounts(uuid) from public, anon, authenticated;

create or replace function public.seed_company(cid uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.seed_company_base(cid);
  perform public.extend_chart(cid);
  perform public.mark_pdc_accounts(cid);
end $$;
revoke execute on function public.seed_company(uuid) from public, anon, authenticated;

do $$ declare c record; begin
  for c in select id from public.companies loop perform public.mark_pdc_accounts(c.id); end loop;
end $$;

-- Same as 0005, plus: a cheque dated after the voucher date goes through the PDC account.
create or replace function public.save_payment(p_company uuid, p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare k text := p->>'kind'; pur text := coalesce(nullif(p->>'purpose',''), 'settle');
  ct uuid := nullif(p->>'contact_id','')::uuid; ba uuid := nullif(p->>'bank_account_id','')::uuid; pj uuid := nullif(p->>'project_id','')::uuid;
  amt numeric := round(coalesce(nullif(p->>'amount','')::numeric, 0), 2);
  mth text := coalesce(nullif(p->>'method',''), 'transfer'); cdate date := nullif(p->>'cheque_date','')::date; pdate date;
  is_pdc boolean; ckind text; bacc uuid; cash uuid; ctl uuid; pid uuid; a jsonb; dd docs%rowtype; aamt numeric; atot numeric := 0; memo text; cname text;
begin
  if k not in ('receipt','payment') then raise exception 'Unknown payment type'; end if;
  if pur not in ('settle','advance') then raise exception 'Unknown purpose'; end if;
  if not public.can_post(p_company) then raise exception 'Only an owner or accountant can record receipts and payments'; end if;
  if nullif(p->>'pay_date','') is null then raise exception 'Date is required'; end if;
  pdate := (p->>'pay_date')::date;
  if amt <= 0 then raise exception 'Amount must be more than zero'; end if;
  select kind, name into ckind, cname from contacts where id = ct and company_id = p_company;
  if ckind is null then raise exception 'Choose a customer or vendor'; end if;
  if (k = 'receipt' and ckind <> 'customer') or (k = 'payment' and ckind <> 'vendor') then raise exception 'Receipts come from customers and payments go to vendors'; end if;
  select account_id into bacc from bank_accounts where id = ba and company_id = p_company;
  if bacc is null then raise exception 'Choose a bank or petty cash account'; end if;
  if pj is not null and not exists (select 1 from projects where id = pj and company_id = p_company) then raise exception 'Project does not belong to this company'; end if;
  is_pdc := mth = 'cheque' and cdate is not null and cdate > pdate;
  if is_pdc and nullif(trim(p->>'cheque_no'),'') is null then raise exception 'Enter the cheque number for a post-dated cheque'; end if;
  select id into ctl from accounts where company_id = p_company and system_key =
    case when k = 'receipt' and pur = 'advance' then 'adv_client' when k = 'receipt' then 'ar' when pur = 'advance' then 'adv_vendor' else 'ap' end;
  if is_pdc then
    select id into cash from accounts where company_id = p_company and system_key = case when k = 'receipt' then 'pdc_in' else 'pdc_out' end;
    if cash is null then raise exception 'The post-dated cheque account is missing from the chart of accounts'; end if;
  else
    cash := bacc;
  end if;

  insert into payments (company_id, kind, number, purpose, contact_id, bank_account_id, project_id, pay_date, amount, method, cheque_no, cheque_date,
                        cheque_bank, cheque_status, cheque_status_date, reference, memo, created_by)
  values (p_company, k, next_number(p_company, case when k = 'receipt' then 'RV' else 'PV' end), pur, ct, ba, pj, pdate, amt,
          mth, case when mth = 'cheque' then nullif(trim(p->>'cheque_no'),'') end, case when mth = 'cheque' then cdate end,
          case when mth = 'cheque' then nullif(trim(p->>'cheque_bank'),'') end,
          case when is_pdc then 'pending' end, case when is_pdc then pdate end,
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

  memo := (select number from payments where id = pid) || ' · ' || cname
          || case when is_pdc then ' · PDC #' || trim(p->>'cheque_no') || ' ' || cdate::text else '' end
          || coalesce(' · ' || nullif(trim(p->>'reference'),''), '');
  perform public.post_journal(p_company, pdate, memo,
    case when k = 'receipt' then
      jsonb_build_array(public.jline(cash, 'D', amt, pj, null, null, memo), public.jline(ctl, 'C', amt, pj, ct, null, memo))
    else
      jsonb_build_array(public.jline(ctl, 'D', amt, pj, ct, null, memo), public.jline(cash, 'C', amt, pj, null, null, memo))
    end, 'payment', pid);
  return pid;
end $$;

-- Move a post-dated cheque along: p_action is deposit, clear or bounce.
create or replace function public.cheque_action(p_id uuid, p_action text, p_date date default null) returns void
language plpgsql security definer set search_path = public as $$
declare py payments%rowtype; d date := coalesce(p_date, current_date); bacc uuid; pdc uuid; ctl uuid; memo text; cname text;
begin
  select * into py from payments where id = p_id;
  if py.id is null or py.cheque_status is null then raise exception 'Post-dated cheque not found'; end if;
  if not public.can_post(py.company_id) then raise exception 'Only an owner or accountant can update cheques'; end if;
  if d < py.pay_date then raise exception 'The date cannot be before the voucher date (%)', py.pay_date; end if;
  select account_id into bacc from bank_accounts where id = py.bank_account_id;
  select id into pdc from accounts where company_id = py.company_id and system_key = case when py.kind = 'receipt' then 'pdc_in' else 'pdc_out' end;
  select id into ctl from accounts where company_id = py.company_id and system_key =
    case when py.kind = 'receipt' and py.purpose = 'advance' then 'adv_client' when py.kind = 'receipt' then 'ar'
         when py.purpose = 'advance' then 'adv_vendor' else 'ap' end;
  select name into cname from contacts where id = py.contact_id;
  memo := py.number || ' · ' || cname || ' · ' || 'PDC #' || coalesce(py.cheque_no, '') || ' ' || coalesce(py.cheque_date::text, '');

  if p_action = 'deposit' then
    if py.kind <> 'receipt' then raise exception 'Only received cheques are deposited'; end if;
    if py.cheque_status <> 'pending' then raise exception 'Only a cheque in hand can be deposited'; end if;
    update payments set cheque_status = 'deposited', cheque_status_date = d where id = p_id;

  elsif p_action = 'clear' then
    if py.cheque_status not in ('pending','deposited') then raise exception 'This cheque is already %', py.cheque_status; end if;
    perform public.post_journal(py.company_id, d, 'Cleared · ' || memo,
      case when py.kind = 'receipt' then
        jsonb_build_array(public.jline(bacc, 'D', py.amount, py.project_id, null, null, memo), public.jline(pdc, 'C', py.amount, py.project_id, null, null, memo))
      else
        jsonb_build_array(public.jline(pdc, 'D', py.amount, py.project_id, null, null, memo), public.jline(bacc, 'C', py.amount, py.project_id, null, null, memo))
      end, 'cheque_clear', p_id);
    update payments set cheque_status = 'cleared', cheque_status_date = d where id = p_id;

  elsif p_action = 'bounce' then
    if py.cheque_status = 'bounced' then raise exception 'This cheque is already bounced'; end if;
    perform public.post_journal(py.company_id, d, 'Bounced · ' || memo,
      case when py.kind = 'receipt' then
        jsonb_build_array(public.jline(ctl, 'D', py.amount, py.project_id, py.contact_id, null, memo),
                          public.jline(case when py.cheque_status = 'cleared' then bacc else pdc end, 'C', py.amount, py.project_id, null, null, memo))
      else
        jsonb_build_array(public.jline(case when py.cheque_status = 'cleared' then bacc else pdc end, 'D', py.amount, py.project_id, null, null, memo),
                          public.jline(ctl, 'C', py.amount, py.project_id, py.contact_id, null, memo))
      end, 'cheque_bounce', p_id);
    delete from allocations where payment_id = p_id;
    update payments set cheque_status = 'bounced', cheque_status_date = d where id = p_id;

  else
    raise exception 'Unknown cheque action';
  end if;
end $$;

-- Deleting a voucher also removes its cheque journals.
create or replace function public.delete_payment(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare cid uuid;
begin
  select company_id into cid from payments where id = p_id;
  if cid is null then raise exception 'Not found'; end if;
  if not public.can_post(cid) then raise exception 'Only an owner or accountant can delete receipts and payments'; end if;
  delete from journal_entries where company_id = cid and source_type in ('payment','cheque_clear','cheque_bounce') and source_id = p_id;
  delete from payments where id = p_id;
end $$;

-- Cheque journals are changed through the cheque register, not deleted by hand.
create or replace function public.delete_journal(p_entry_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare cid uuid; st text;
begin
  select company_id, source_type into cid, st from journal_entries where id = p_entry_id;
  if cid is null then raise exception 'Journal not found'; end if;
  if not public.can_post(cid) then raise exception 'Only an owner or accountant can delete journals'; end if;
  if st in ('doc','payment','cheque_clear','cheque_bounce') then raise exception 'This journal belongs to a document, payment or cheque: change that instead'; end if;
  delete from journal_entries where id = p_entry_id;
end $$;
