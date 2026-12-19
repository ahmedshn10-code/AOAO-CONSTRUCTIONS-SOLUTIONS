import { notFound, redirect } from 'next/navigation';
import { ctx, today } from '@/lib/company';
import PaymentForm from './PaymentForm';

const LABELS = ['newReceipt', 'newPayment', 'customer', 'vendor', 'purpose', 'settle', 'advance', 'date', 'bankOrCash', 'amount', 'method', 'transfer', 'cheque', 'cashPay', 'card',
  'chequeNo', 'chequeDate', 'chequeBank', 'pdcHint', 'project', 'reference', 'number', 'dueDate', 'due', 'allocate', 'allocated', 'noOpenDocs', 'onAccount', 'advanceReceiptHint', 'advancePaymentHint', 'memo', 'saveAndPost',
  'save', 'cancel', 'quickAdd', 'newCustomer', 'newVendor', 'newProject', 'newCashAcc', 'vendorKind', 'subcontractor', 'supplier', 'name', 'trn', 'phone', 'code', 'contract', 'type', 'petty', 'bankAccount', 'bankName', 'iban', 'custodian'] as const;

export default async function NewPayment({ params, searchParams }: { params: Promise<{ cid: string; kind: string }>; searchParams: Promise<{ contact?: string; doc?: string }> }) {
  const { cid, kind } = await params;
  if (kind !== 'receipt' && kind !== 'payment') notFound();
  const sp = await searchParams;
  const { sb, T, canPost } = await ctx(cid);
  if (!canPost) redirect(`/c/${cid}/payments/${kind}?e=${encodeURIComponent(T('readOnly'))}`);
  const [{ data: contacts }, { data: cash }, { data: projects }, { data: open }] = await Promise.all([
    sb.from('contacts').select('id, name').eq('company_id', cid).eq('kind', kind === 'receipt' ? 'customer' : 'vendor').order('name'),
    sb.from('bank_accounts').select('id, name, kind').eq('company_id', cid).order('kind').order('name'),
    sb.from('projects').select('id, code, name').eq('company_id', cid).order('code'),
    sb.from('doc_list').select('id, number, contact_id, doc_date, due_date, net, due, project_id').eq('company_id', cid).eq('status', 'posted')
      .in('kind', kind === 'receipt' ? ['invoice'] : ['bill', 'sc_ipc']).gt('due', 0).order('doc_date'),
  ]);
  return (
    <PaymentForm cid={cid} kind={kind} today={today()} contact={sp.contact} doc={sp.doc}
      L={Object.fromEntries(LABELS.map((k) => [k, T(k)]))}
      contacts={(contacts ?? []).map((c) => ({ id: c.id, label: c.name }))}
      cash={(cash ?? []).map((c) => ({ id: c.id, label: `${c.name}${c.kind === 'petty' ? ` (${T('petty')})` : ''}` }))}
      projects={(projects ?? []).map((x) => ({ id: x.id, label: `${x.code} ${x.name}` }))}
      open={((open ?? []) as { id: string; number: string; contact_id: string; doc_date: string; due_date: string | null; net: number; due: number; project_id: string | null }[]).map((d) => ({ ...d, net: Number(d.net), due: Number(d.due) }))} />
  );
}
