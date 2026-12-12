import Link from 'next/link';
import { ctx, isDate, today } from '@/lib/company';
import { money } from '@/lib/i18n';

type B = { account_id: string; code: string; name: string; name_ar: string | null; type: string; closing: number };

export default async function BalanceSheet({ params, searchParams }: { params: Promise<{ cid: string }>; searchParams: Promise<{ to?: string }> }) {
  const { cid } = await params;
  const sp = await searchParams;
  const to = isDate(sp.to) ? sp.to! : today();
  const { sb, T, lang } = await ctx(cid);
  const { data } = await sb.rpc('account_balances', { p_company: cid, p_from: to, p_to: to });
  const rows = ((data ?? []) as B[]).map((r) => ({ ...r, v: Number(r.closing) }));
  const nm = (r: B) => (lang === 'ar' ? r.name_ar || r.name : r.name);
  const pick = (t: string, sign: number) => rows.filter((r) => r.type === t && Math.abs(r.v) > 0.004).map((r) => ({ ...r, s: r.v * sign }));
  const assets = pick('asset', 1), liab = pick('liability', -1), eq = pick('equity', -1);
  // No year-end closing entries yet: profit to date is every income and expense balance.
  const profit = -rows.filter((r) => r.type === 'income' || r.type === 'expense').reduce((s, r) => s + r.v, 0);
  const sum = (xs: { s: number }[]) => xs.reduce((s, r) => s + r.s, 0);
  const A = sum(assets), Lb = sum(liab), E = sum(eq) + profit;
  const ok = Math.abs(A - Lb - E) < 0.01;
  const link = (r: B) => `/c/${cid}/reports/ledger?account=${r.account_id}&to=${to}`;
  const Rows = ({ xs }: { xs: (B & { s: number })[] }) => <>{xs.map((r) => <tr key={r.account_id}><td><Link href={link(r)}>{r.code} {nm(r)}</Link></td><td className={`n${r.s < 0 ? ' neg' : ''}`}>{money(r.s)}</td></tr>)}</>;
  return (
    <>
      <div className="head"><h1>{T('bs')}</h1>
        <form className="tools" method="get"><div className="fld"><label htmlFor="to">{T('asOf')}</label><input id="to" name="to" type="date" defaultValue={to} /></div><button className="btn" type="submit" style={{ alignSelf: 'end' }}>{T('show')}</button></form></div>
      <div className="grid2">
        <div className="tw"><table className="rep">
          <tbody><tr className="sec"><td colSpan={2}>{T('asset')}</td></tr><Rows xs={assets} /></tbody>
          <tfoot><tr><td>{T('totalAssets')}</td><td className="n">{money(A)}</td></tr></tfoot>
        </table></div>
        <div className="tw"><table className="rep">
          <tbody>
            <tr className="sec"><td colSpan={2}>{T('liability')}</td></tr><Rows xs={liab} />
            <tr className="sub"><td>{T('totalLiabilities')}</td><td className="n">{money(Lb)}</td></tr>
            <tr className="sec"><td colSpan={2}>{T('equity')}</td></tr><Rows xs={eq} />
            <tr><td>{T('profitToDate')}</td><td className={`n${profit < 0 ? ' neg' : ''}`}>{money(profit)}</td></tr>
            <tr className="sub"><td>{T('totalEquity')}</td><td className="n">{money(E)}</td></tr>
          </tbody>
          <tfoot><tr><td>{T('totalLiabEquity')} {ok && A > 0 && <span className="tag g">{T('balanced')}</span>}</td><td className="n">{money(Lb + E)}</td></tr></tfoot>
        </table></div>
      </div>
    </>
  );
}
