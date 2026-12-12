import { notFound, redirect } from 'next/navigation';
import { ctx } from '@/lib/company';
import { isKind } from '@/lib/docs';
import DocFormPage from '../../../load';

export default async function EditDoc({ params }: { params: Promise<{ cid: string; kind: string; id: string }> }) {
  const { cid, kind, id } = await params;
  if (!isKind(kind) || !/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { sb, T } = await ctx(cid);
  const { data: d } = await sb.from('docs').select('*, doc_lines(*)').eq('id', id).eq('company_id', cid).maybeSingle();
  if (!d || d.kind !== kind) notFound();
  if (d.status === 'posted') redirect(`/c/${cid}/docs/${kind}/${id}?e=${encodeURIComponent(T('unpostFirst'))}`);
  const lines = ((d.doc_lines ?? []) as { sort: number; description: string | null; account_id: string; cost_code_id: string | null; qty: number; rate: number; vat_rate: number }[])
    .sort((a, b) => a.sort - b.sort)
    .map((l) => ({ description: l.description ?? '', account_id: l.account_id, cost_code_id: l.cost_code_id ?? '', qty: Number(l.qty), rate: Number(l.rate), vat_rate: Number(l.vat_rate) }));
  return (
    <DocFormPage cid={cid} kind={kind} initial={{
      id: d.id, number: d.number, status: d.status, kind, contact_id: d.contact_id ?? '', project_id: d.project_id ?? '', doc_date: d.doc_date, due_date: d.due_date ?? '',
      reference: d.reference ?? '', notes: d.notes ?? '', ret_pct: Number(d.ret_pct), paid_from: d.paid_from ?? '', applies_to: d.applies_to ?? '',
      cum_to_date: d.cum_to_date == null ? '' : String(d.cum_to_date), lines,
    }} />
  );
}
