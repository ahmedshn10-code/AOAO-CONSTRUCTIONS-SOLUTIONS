import Link from 'next/link';
import { ctx } from '@/lib/company';
import { money } from '@/lib/i18n';
import { deleteJournal } from '@/app/actions';

export default async function Journals({ params, searchParams }: { params: Promise<{ cid: string }>; searchParams: Promise<{ e?: string }> }) {
  const { cid } = await params;
  const { e } = await searchParams;
  const { sb, T, lang, canPost } = await ctx(cid);
  const { data } = await sb.from('journal_entries')
    .select('id, number, entry_date, memo, source_type, journal_lines(debit, credit, accounts(code, name, name_ar))')
    .eq('company_id', cid).order('entry_date', { ascending: false }).order('number', { ascending: false }).limit(200);
  type L = { debit: number; credit: number; accounts: { code: string; name: string; name_ar: string | null } };
  return (
    <>
      <div className="head"><h1>{T('journals')}</h1>{canPost && <div className="tools"><Link className="btn y" href={`/c/${cid}/journals/new`}>+ {T('newJournal')}</Link></div>}</div>
      {e && <p className="err" role="alert">{e}</p>}
      {data?.length ? (
        <div className="tw"><table>
          <thead><tr><th>{T('number')}</th><th>{T('date')}</th><th>{T('account')}</th><th className="n">{T('debit')}</th><th className="n">{T('credit')}</th><th /></tr></thead>
          {data.map((j) => {
            const ls = j.journal_lines as unknown as L[];
            return (
              <tbody key={j.id}>
                <tr><td><b>{j.number}</b></td><td className="n" style={{ textAlign: 'start' }}>{j.entry_date}</td><td colSpan={3}>{j.memo} <span className="tag">{T((['opening', 'doc', 'payment', 'transfer'].includes(j.source_type) ? j.source_type : 'manual') as 'manual')}</span></td>
                  <td>{canPost && !['doc', 'payment'].includes(j.source_type) && <form action={deleteJournal.bind(null, cid, j.id)}><button className="btn sm del" type="submit">{T('del')}</button></form>}</td></tr>
                {ls.map((l, i) => <tr key={i}><td /><td /><td>{l.accounts.code} {lang === 'ar' ? l.accounts.name_ar || l.accounts.name : l.accounts.name}</td><td className="n">{Number(l.debit) ? money(l.debit) : ''}</td><td className="n">{Number(l.credit) ? money(l.credit) : ''}</td><td /></tr>)}
              </tbody>
            );
          })}
        </table></div>
      ) : <div className="empty"><p>{T('none')}</p></div>}
    </>
  );
}
