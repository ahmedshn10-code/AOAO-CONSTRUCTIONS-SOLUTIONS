import { redirect } from 'next/navigation';
import { ctx, today } from '@/lib/company';
import { DEFAULT_ACCOUNT, hasRetention, isIpc, isNote, kindLabel, sideOf, type Kind } from '@/lib/docs';
import type { DocIn } from '@/app/actions';
import DocForm from './DocForm';

const LABELS = ['customer', 'vendor', 'project', 'date', 'dueDate', 'paidFrom', 'appliesTo', 'reference', 'vendorRef', 'retentionPct', 'contract', 'prevCertified',
  'cumToDate', 'thisPeriod', 'progress', 'ipcHint', 'description', 'account', 'costCode', 'qty', 'rate', 'vatPct', 'amount', 'del', 'addLine', 'addAdvanceRecovery',
  'advanceRecovery', 'workThisPeriod', 'subtotal', 'vat', 'total', 'retention', 'taxable', 'netDue', 'paid', 'notes', 'saveDraft', 'saveAndPost', 'saveAndCertify', 'saveAndIssue', 'validUntil', 'noLedgerNote',
  'save', 'cancel', 'quickAdd', 'newCustomer', 'newVendor', 'newProject', 'newAccount', 'newCashAcc', 'codeAuto', 'vendorKind', 'subcontractor', 'supplier', 'name', 'nameAr', 'trn', 'phone', 'email', 'terms', 'code', 'under', 'type', 'petty', 'bankAccount', 'custodian', 'bankName'] as const;

/** Server part of the new and edit pages: loads every list the form needs. */
export default async function DocFormPage({ cid, kind, initial, accCode }: { cid: string; kind: Kind; initial?: DocIn & { number?: string; status?: string }; accCode?: string }) {
  const { sb, T, lang, canPost, canDraft, company } = await ctx(cid);
  const side = sideOf(kind);
  if (!(side === 'sales' ? canPost : canDraft)) redirect(`/c/${cid}/docs/${kind}?e=${encodeURIComponent(T('readOnly'))}`);
  const [{ data: contacts }, { data: projects }, { data: accs }, { data: grps }, { data: ccs }, { data: cash }, { data: hist }, { data: targets }] = await Promise.all([
    sb.from('contacts').select('id, name, payment_terms').eq('company_id', cid).eq('kind', side === 'sales' ? 'customer' : 'vendor').order('name'),
    sb.from('projects').select('id, code, name, contract_value, client_id').eq('company_id', cid).neq('status', 'done').order('code'),
    sb.from('accounts').select('id, code, name, name_ar, system_key, type').eq('company_id', cid).eq('is_active', true).eq('is_group', false).order('code'),
    sb.from('accounts').select('id, code, name, name_ar, type').eq('company_id', cid).eq('is_active', true).eq('is_group', true).order('code'),
    sb.from('cost_codes').select('id, code, name, name_ar').eq('company_id', cid).order('code'),
    sb.from('bank_accounts').select('id, name, kind').eq('company_id', cid).order('kind').order('name'),
    isIpc(kind) ? sb.from('docs').select('id, project_id, contact_id, subtotal').eq('company_id', cid).eq('kind', kind).eq('status', 'posted') : Promise.resolve({ data: [] }),
    isNote(kind) ? sb.from('docs').select('id, number, contact_id, total').eq('company_id', cid).eq('status', 'posted').in('kind', kind === 'credit_note' ? ['invoice'] : ['bill', 'sc_ipc']).order('doc_date', { ascending: false }).limit(300) : Promise.resolve({ data: [] }),
  ]);
  const nm = (x: { name: string; name_ar?: string | null }) => (lang === 'ar' ? x.name_ar || x.name : x.name);
  const all = accs ?? [];
  const def = (accCode && all.find((a) => a.code === accCode)?.id) || (all.find((a) => a.system_key === DEFAULT_ACCOUNT[kind])?.id ?? '');
  const adv = all.find((a) => a.system_key === (side === 'sales' ? 'adv_client' : 'adv_vendor'))?.id ?? '';
  // sales lines usually hit income; purchase lines hit expenses or assets. Control accounts stay out except advances.
  const control = new Set(['ar', 'ap', 'vat_in', 'vat_out', 'ret_recv', 'ret_pay', 'bank', 'petty', 'opening']);
  const accounts = all.filter((a) => !control.has(a.system_key ?? '')).map((a) => ({ id: a.id, label: `${a.code} ${nm(a)}` }));
  const L = Object.fromEntries(LABELS.map((k) => [k, T(k)]));
  const keepPast = initial?.id ? (hist ?? []).filter((h) => h.id !== initial.id) : hist ?? [];
  return (
    <DocForm cid={cid} kind={kind} title={kindLabel(kind, lang)} side={side} ipc={isIpc(kind)} retention={hasRetention(kind)} note={isNote(kind)} expense={kind === 'expense'}
      L={L} today={today()} vatRate={Number(company.vat_rate)} defaultAccount={def} advanceAccount={adv} canPost={canPost}
      contacts={(contacts ?? []).map((c) => ({ id: c.id, label: c.name, terms: c.payment_terms }))}
      projects={(projects ?? []).map((x) => ({ id: x.id, label: `${x.code} ${x.name}`, contract: Number(x.contract_value), client_id: x.client_id }))}
      accounts={accounts}
      groups={(grps ?? []).filter((g) => (side === 'sales' ? ['income'] : ['expense', 'asset']).includes(g.type)).map((g) => ({ id: g.id, label: `${g.code} ${nm(g)}` }))}
      costCodes={(ccs ?? []).map((c) => ({ id: c.id, label: `${c.code} ${nm(c)}` }))}
      cash={(cash ?? []).map((c) => ({ id: c.id, label: `${c.name}${c.kind === 'petty' ? ` (${T('petty')})` : ''}` }))}
      noteTargets={((targets ?? []) as { id: string; number: string; contact_id: string; total: number }[]).map((x) => ({ id: x.id, label: x.number, contact_id: x.contact_id }))}
      ipcHistory={(keepPast as { project_id: string; contact_id: string | null; subtotal: number }[]).map((x) => ({ project_id: x.project_id, contact_id: x.contact_id, subtotal: Number(x.subtotal) }))}
      initial={initial} />
  );
}
