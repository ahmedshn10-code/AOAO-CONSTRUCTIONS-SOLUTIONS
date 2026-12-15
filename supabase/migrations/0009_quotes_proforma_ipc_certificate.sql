-- 0009 · Quotations, proforma invoices, and IPCs as certificates
-- * New document types: quotation (QT) and proforma (PI). They never touch the ledger or VAT.
--   A quotation has a stage: sent, accepted, rejected.
-- * A client IPC is now a payment certificate only: certifying it posts nothing.
--   "Convert to tax invoice" makes an invoice (INV) from it, and the invoice carries the
--   journal entry, the VAT and the amount the client owes.
-- * Conversions: IPC -> tax invoice, quotation -> proforma, quotation -> tax invoice.
--   docs.source_id points from the new document to the one it was made from.
-- * Receipts can only be allocated to tax invoices, vendor bills and subcontractor IPCs.
-- Existing posted IPCs keep their journal entries until they are unposted.

alter table public.docs drop constraint if exists docs_kind_check;
alter table public.docs add constraint docs_kind_check
  check (kind in ('invoice','ipc','credit_note','bill','sc_ipc','debit_note','expense','quotation','proforma'));
alter table public.docs add column if not exists source_id uuid references public.docs(id);
alter table public.docs add column if not exists stage text check (stage in ('sent','accepted','rejected'));
create index if not exists docs_source_id_idx on public.docs(source_id);

-- Documents that make a journal entry when posted.
create or replace function public.in_ledger(k text) returns boolean language sql immutable as $$
  select k in ('invoice','credit_note','bill','sc_ipc','debit_note','expense');
$$;

create or replace function public.doc_side(k text) returns text language sql immutable as $$
  select case when k in ('invoice','ipc','credit_note','quotation','proforma') then 'sales' else 'purchase' end;
$$;

-- Only ledger documents can be owed. Recreated so it also carries the new columns.
drop view if exists public.doc_list;
create view public.doc_list with (security_invoker = true) as
  select d.*, c.name as contact_name, p.code as project_code, p.name as project_name,
         case when d.status = 'posted' and d.kind in ('invoice','bill','sc_ipc') then public.doc_due(d.id) else 0 end as due
  from docs d
  left join contacts c on c.id = d.contact_id
  left join projects p on p.id = d.project_id;
grant select on public.doc_list to authenticated;

-- Receipts and payments only go against documents that are owed.
create or replace function public.allocation_doc_kind() returns trigger
language plpgsql set search_path = public as $$
begin
  if not exists (select 1 from docs where id = new.doc_id and kind in ('invoice','bill','sc_ipc')) then
    raise exception 'Receipts and payments can only be allocated to tax invoices, vendor bills and subcontractor IPCs';
  end if;
  return new;
end $$;
drop trigger if exists allocations_doc_kind on public.allocations;
create trigger allocations_doc_kind before insert or update on public.allocations for each row execute function public.allocation_doc_kind();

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
                      when 'sc_ipc' then 'SC' when 'debit_note' then 'DN' when 'expense' then 'EXP'
                      when 'quotation' then 'QT' when 'proforma' then 'PI' end;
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
        and kind = any(case when k = 'credit_note' then array['invoice'] else array['bill','sc_ipc'] end)) then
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

  -- An IPC, a quotation or a proforma is not a ledger document: posting it only certifies or issues it.
  if not public.in_ledger(d.kind) then
    update docs set status = 'posted', posted_by = auth.uid(), posted_at = now(),
      stage = case when d.kind = 'quotation' then coalesce(d.stage, 'sent') else d.stage end
    where id = d.id;
    return null;
  end if;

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
  if exists (select 1 from docs where source_id = d.id) then raise exception 'Delete the document made from it first'; end if;
  if exists (select 1 from allocations where doc_id = d.id) then raise exception 'Remove the receipts or payments allocated to it first'; end if;
  if exists (select 1 from docs where applies_to = d.id and status = 'posted') then raise exception 'Unpost the credit or debit notes against it first'; end if;
  delete from journal_entries where company_id = d.company_id and source_type = 'doc' and source_id = d.id;
  update docs set status = 'draft', posted_by = null, posted_at = null where id = d.id;
end $$;

create or replace function public.delete_doc(p_doc uuid) returns void
language plpgsql security definer set search_path = public as $$
declare d docs%rowtype;
begin
  select * into d from docs where id = p_doc;
  if d.id is null or not public.is_member(d.company_id) then raise exception 'Document not found'; end if;
  if d.status = 'posted' then raise exception 'Unpost the document before deleting it'; end if;
  if not public.can_post(d.company_id) and d.created_by is distinct from auth.uid() then raise exception 'You can only delete your own drafts'; end if;
  if exists (select 1 from docs where source_id = d.id) then raise exception 'Delete the document made from it first'; end if;
  if exists (select 1 from docs where applies_to = d.id) then raise exception 'Delete the notes that point to it first'; end if;
  delete from docs where id = d.id;
end $$;

-- Make a new draft from a certified IPC or an issued quotation. Returns the new document's id.
create or replace function public.convert_doc(p_doc uuid, p_to text) returns uuid
language plpgsql security definer set search_path = public as $$
declare d docs%rowtype; nid uuid; ls jsonb; terms integer;
begin
  select * into d from docs where id = p_doc;
  if d.id is null or not public.is_member(d.company_id) then raise exception 'Document not found'; end if;
  if not public.can_post(d.company_id) then raise exception 'Only an owner or accountant can convert documents'; end if;
  if not ((d.kind = 'ipc' and p_to = 'invoice') or (d.kind = 'quotation' and p_to in ('proforma','invoice'))) then
    raise exception 'This document cannot be converted to that type'; end if;
  if d.status <> 'posted' then
    raise exception '%', case when d.kind = 'ipc' then 'Certify the IPC before turning it into a tax invoice' else 'Issue the quotation before converting it' end; end if;
  if d.kind = 'quotation' and d.stage = 'rejected' then raise exception 'The quotation was rejected'; end if;
  if exists (select 1 from docs where source_id = d.id and kind = p_to) then raise exception 'Already converted: open the document made from it'; end if;

  select coalesce(jsonb_agg(jsonb_build_object('description', description, 'account_id', account_id, 'cost_code_id', cost_code_id,
                                               'qty', qty, 'rate', rate, 'vat_rate', vat_rate) order by sort), '[]'::jsonb)
    into ls from doc_lines where doc_id = d.id;
  select payment_terms into terms from contacts where id = d.contact_id;

  nid := public.save_doc(d.company_id, jsonb_build_object(
    'kind', p_to, 'contact_id', d.contact_id, 'project_id', d.project_id,
    'doc_date', current_date, 'due_date', current_date + coalesce(terms, 30),
    'reference', d.number || coalesce(' · ' || d.reference, ''), 'notes', d.notes,
    'ret_pct', case when d.kind = 'ipc' then d.ret_pct else 0 end, 'lines', ls));
  update docs set source_id = d.id where id = nid;
  if d.kind = 'quotation' then update docs set stage = 'accepted' where id = d.id; end if;
  return nid;
end $$;

-- Mark an issued quotation as sent, accepted or rejected.
create or replace function public.set_doc_stage(p_doc uuid, p_stage text) returns void
language plpgsql security definer set search_path = public as $$
declare d docs%rowtype;
begin
  select * into d from docs where id = p_doc;
  if d.id is null or not public.is_member(d.company_id) then raise exception 'Document not found'; end if;
  if not public.can_post(d.company_id) then raise exception 'Only an owner or accountant can change this'; end if;
  if d.kind <> 'quotation' then raise exception 'Only quotations have a stage'; end if;
  if d.status <> 'posted' then raise exception 'Issue the quotation first'; end if;
  if p_stage not in ('sent','accepted','rejected') then raise exception 'Unknown stage'; end if;
  if p_stage <> 'accepted' and exists (select 1 from docs where source_id = d.id) then raise exception 'Delete the document made from it first'; end if;
  update docs set stage = p_stage where id = d.id;
end $$;
