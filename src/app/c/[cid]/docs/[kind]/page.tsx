import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ctx, today } from '@/lib/company';
import { money } from '@/lib/i18n';
import { isKind, kindLabel, payable, sideOf } from '@/lib/docs';

type Row = { id: string; number: string; doc_date: string; due_date: string | null; status: string; contact_name: string | null; project_code: string | null; total: number; net: number; due: number; ipc_no: number | null; reference: string | null; stage: string | null };

export default async function DocList({ params, searchParams }: { params: Promise<{ cid: string; kind: string }>; searchParams: Promise<{ e?: string; status?: string; q?: string }> }) {
  const { cid, kind } = await params;
  if (!isKind(kind)) notFound();
  const sp = await searchParams;
  const { sb, T, lang, canPost, canDraft } = await ctx(cid);
  let query = sb.from('doc_list').select('id, number, doc_date, due_date, status, contact_name, project_code, total, net, due, ipc_no, reference, stage')
    .eq('company_id', cid).eq('kind', kind).order('doc_date', { ascending: false }).order('number', { ascending: false }).limit(300);
  if (sp.status === 'draft' || sp.status === 'submitted' || sp.status === 'posted') query = query.eq('status', sp.status);
  if (sp.status === 'open') query = query.eq('status', 'posted').gt('due', 0);
  const { data } = await query;
  let rows = (data ?? []) as Row[];
  const q = (sp.q ?? '').trim().toLowerCase();
  if (q) rows = rows.filter((r) => [r.number, r.contact_name, r.project_code, r.reference].some((v) => v?.toLowerCase().includes(q)));
  const canNew = sideOf(kind) === 'sales' ? canPost : canDraft;
  const td = today();
  const owed = rows.reduce((s, r) => s + Number(r.due), 0);
  const filters: [string, string][] = [['', T('all')], ['draft', T('draft')], ['submitted', T('submitted')], ['posted', T(kind === 'ipc' ? 'certifiedSt' : kind === 'quotation' || kind === 'proforma' ? 'issued' : 'posted')], ...(payable(kind) ? [['open', T('unpaid')] as [string, string]] : [])];
  return (
    <>
      <div className="head"><h1>{kindLabel(kind, lang, true)}</h1>
        {canNew && <div className="tools"><Link className="btn y" href={`/c/${cid}/docs/${kind}/new`}>+ {kindLabel(kind, lang)}</Link></div>}</div>
      {sp.e && <p className="err" role="alert">{sp.e}</p>}
      <form className="tools" method="get">
        {filters.map(([v, l]) => <Link key={v} className={`btn sm${(sp.status ?? '') === v ? ' y' : ''}`} href={`/c/${cid}/docs/${kind}${v ? `?status=${v}` : ''}`}>{l}</Link>)}
        <input className="inp" style={{ maxWidth: 260, minHeight: 34 }} name="q" defaultValue={sp.q} placeholder={T('search')} aria-label={T('search')} />
        {sp.status && <input type="hidden" name="status" value={sp.status} />}
      </form>
      {payable(kind) && owed > 0 && <p className="note">{T('outstanding')}: <b className="n">AED {money(owed)}</b></p>}
      {rows.length ? (
        <div className="tw"><table>
          <thead><tr><th>{T('number')}</th><th>{T('date')}</th><th>{sideOf(kind) === 'sales' ? T('customer') : T('vendor')}</th><th>{T('project')}</th><th className="n">{T('total')}</th>{payable(kind) && <th className="n">{T('due')}</th>}<th>{T('status')}</th></tr></thead>
          <tbody>{rows.map((r) => {
            const late = payable(kind) && r.status === 'posted' && Number(r.due) > 0 && r.due_date && r.due_date < td;
            return (
              <tr key={r.id}>
                <td><Link href={`/c/${cid}/docs/${kind}/${r.id}`}><b>{r.number}</b></Link>{r.ipc_no ? <span className="note"> #{r.ipc_no}</span> : null}</td>
                <td className="n" style={{ textAlign: 'start' }}>{r.doc_date}</td>
                <td>{r.contact_name}</td><td>{r.project_code}</td>
                <td className="n">{money(r.total)}</td>
                {payable(kind) && <td className={`n${late ? ' neg' : ''}`}>{r.status === 'posted' ? money(r.due) : ''}</td>}
                <td><StatusTag s={r.status} due={Number(r.due)} pay={payable(kind)} T={T} kind={kind} stage={r.stage} /></td>
              </tr>
            );
          })}</tbody>
        </table></div>
      ) : <div className="empty"><p>{T('none')}</p></div>}
    </>
  );
}

function StatusTag({ s, due, pay, T, kind, stage }: { s: string; due: number; pay: boolean; T: (k: 'draft' | 'submitted' | 'posted' | 'paid' | 'unpaid' | 'certifiedSt' | 'issued' | 'st_sent' | 'st_accepted' | 'st_rejected') => string; kind: string; stage: string | null }) {
  if (s === 'draft') return <span className="tag">{T('draft')}</span>;
  if (s === 'submitted') return <span className="tag y">{T('submitted')}</span>;
  if (pay && due <= 0) return <span className="tag g">{T('paid')}</span>;
  if (pay) return <span className="tag o">{T('unpaid')}</span>;
  if (kind === 'quotation' && stage) return <span className={`tag${stage === 'accepted' ? ' g' : stage === 'rejected' ? ' o' : ' y'}`}>{T(`st_${stage}` as 'st_sent')}</span>;
  return <span className="tag g">{T(kind === 'ipc' ? 'certifiedSt' : kind === 'proforma' ? 'issued' : 'posted')}</span>;
}
