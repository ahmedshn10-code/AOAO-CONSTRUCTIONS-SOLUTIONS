-- 0008 · Retention first, then VAT
-- VAT on IPCs, invoices, bills and subcontractor IPCs is now worked out on the amount
-- after retention is taken off. Example: work 210,000 · retention 10% = 21,000 ·
-- taxable 189,000 · VAT 5% = 9,450 · net due 198,450.
-- The VAT on the retained amount is charged later, on the retention release invoice.
-- Posting is unchanged and still balances: Cr revenue 210,000 + Cr VAT 9,450 =
-- Dr retention 21,000 + Dr receivable 198,450.
-- Posted documents keep their old figures. A draft picks up the new VAT the next time it is saved.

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
    amt := round(q * r, 2);
    -- VAT is charged on the amount after retention: the retained part is taxed when it is released
    v := round((amt - case when amt > 0 then round(amt * rp / 100, 2) else 0 end) * vr / 100, 2);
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
    values (did, p_company, i, nullif(trim(ln->>'description'),''), (ln->>'account_id')::uuid, nullif(ln->>'cost_code_id','')::uuid, q, r, vr, amt,
            round((amt - case when amt > 0 then round(amt * rp / 100, 2) else 0 end) * vr / 100, 2));
  end loop;

  update docs set subtotal = sub, vat = vt, total = sub + vt, retention = ret, net = sub + vt - ret where id = did;
  return did;
end $$;

