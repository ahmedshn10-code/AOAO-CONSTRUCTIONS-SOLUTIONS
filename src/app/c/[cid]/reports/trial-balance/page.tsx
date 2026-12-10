import { ctx, today } from '@/lib/company';
import { money } from '@/lib/i18n';

export default async function TrialBalance({ params, searchParams }: { params: Promise<{ cid: string }>; searchParams: Promise<{ to?: string }> }) {
  const { cid } = await params;
  const sp = await searchParams;
  const to = /^\d{4}-\d{2}-\d{2}$/.test(sp.to ?? '') ? sp.to! : today();
  const { sb, T, lang } = await ctx(cid);
  const { data } = await sb.rpc('trial_balance', { p_company: cid, p_to: to });
  const rows = (data ?? []) as { code: string; name: string; name_ar: string | null; debit: number; credit: number }[];
  const D = rows.reduce((s, r) => s + Number(r.debit), 0), C = rows.reduce((s, r) => s + Number(r.credit), 0);
  return (
    <>
      <div className="head"><h1>{T('trialBalance')}</h1>
        <form className="tools" method="get"><div className="fld"><label htmlFor="to">{T('asOf')}</label><input id="to" name="to" type="date" defaultValue={to} /></div><button className="btn" type="submit" style={{ alignSelf: 'end' }}>{T('show')}</button></form></div>
      <div className="tw"><table>
        <thead><tr><th>{T('code')}</th><th>{T('account')}</th><th className="n">{T('debit')}</th><th className="n">{T('credit')}</th></tr></thead>
        <tbody>{rows.map((r) => <tr key={r.code}><td>{r.code}</td><td>{lang === 'ar' ? r.name_ar || r.name : r.name}</td><td className="n">{Number(r.debit) ? money(r.debit) : ''}</td><td className="n">{Number(r.credit) ? money(r.credit) : ''}</td></tr>)}</tbody>
        <tfoot><tr><td /><td>{T('total')} {Math.abs(D - C) < 0.01 && D > 0 && <span className="tag g">{T('balanced')}</span>}</td><td className="n">{money(D)}</td><td className="n">{money(C)}</td></tr></tfoot>
      </table></div>
    </>
  );
}
