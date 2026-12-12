import Link from 'next/link';
import { ctx, isDate, today, yearStart } from '@/lib/company';
import { money } from '@/lib/i18n';

type B = { account_id: string; code: string; name: string; name_ar: string | null; type: string; period_debit: number; period_credit: number };

export default async function PL({ params, searchParams }: { params: Promise<{ cid: string }>; searchParams: Promise<{ from?: string; to?: string; project?: string }> }) {
  const { cid } = await params;
  const sp = await searchParams;
  const from = isDate(sp.from) ? sp.from! : yearStart();
  const to = isDate(sp.to) ? sp.to! : today();
  const project = /^[0-9a-f-]{36}$/i.test(sp.project ?? '') ? sp.project! : null;
  const { sb, T, lang } = await ctx(cid);
  const [{ data }, { data: projects }] = await Promise.all([
    sb.rpc('account_balances', { p_company: cid, p_from: from, p_to: to, p_project: project }),
    sb.from('projects').select('id, code, name').eq('company_id', cid).order('code'),
  ]);
  const rows = ((data ?? []) as B[]).map((r) => ({ ...r, mv: Number(r.period_credit) - Number(r.period_debit) }));
  const nm = (r: B) => (lang === 'ar' ? r.name_ar || r.name : r.name);
  const income = rows.filter((r) => r.type === 'income' && r.mv !== 0);
  const direct = rows.filter((r) => r.type === 'expense' && r.code.startsWith('5') && r.mv !== 0);
  const other = rows.filter((r) => r.type === 'expense' && !r.code.startsWith('5') && r.mv !== 0);
  const sum = (xs: typeof rows) => xs.reduce((s, r) => s + r.mv, 0);
  const rev = sum(income), dc = -sum(direct), oc = -sum(other);
  const gp = rev - dc, np = gp - oc;
  const pct = (v: number) => (rev ? ` (${((v / rev) * 100).toFixed(1)}%)` : '');
  const link = (r: B) => `/c/${cid}/reports/ledger?account=${r.account_id}&from=${from}&to=${to}`;
  const Section = ({ title, xs, sign }: { title: string; xs: typeof rows; sign: number }) => (
    <>
      <tr className="sec"><td colSpan={2}>{title}</td></tr>
      {xs.map((r) => <tr key={r.account_id}><td><Link href={link(r)}>{r.code} {nm(r)}</Link></td><td className="n">{money(r.mv * sign)}</td></tr>)}
    </>
  );
  return (
    <>
      <div className="head"><h1>{T('pl')}</h1></div>
      <form className="tools" method="get">
        <div className="fld"><label htmlFor="from">{T('from')}</label><input id="from" name="from" type="date" defaultValue={from} /></div>
        <div className="fld"><label htmlFor="to">{T('to')}</label><input id="to" name="to" type="date" defaultValue={to} /></div>
        <div className="fld"><label htmlFor="project">{T('project')}</label><select id="project" name="project" defaultValue={project ?? ''}><option value="">{T('allProjects')}</option>{(projects ?? []).map((p) => <option key={p.id} value={p.id}>{p.code} {p.name}</option>)}</select></div>
        <button className="btn" type="submit" style={{ alignSelf: 'end' }}>{T('show')}</button>
      </form>
      <div className="kpis">
        <div className="kpi"><span>{T('revenue')}</span><b>AED {money(rev)}</b></div>
        <div className="kpi"><span>{T('grossProfit')}</span><b className={gp < 0 ? 'neg' : ''}>AED {money(gp)}</b></div>
        <div className="kpi hl"><span>{T('netProfit')}</span><b>AED {money(np)}</b></div>
      </div>
      <div className="tw"><table className="rep">
        <tbody>
          <Section title={T('income')} xs={income} sign={1} />
          <tr className="sub"><td>{T('totalIncome')}</td><td className="n">{money(rev)}</td></tr>
          <Section title={T('directCosts')} xs={direct} sign={-1} />
          <tr className="sub"><td>{T('totalDirectCosts')}</td><td className="n">{money(dc)}</td></tr>
          <tr className="sub hl"><td>{T('grossProfit')}{pct(gp)}</td><td className={`n${gp < 0 ? ' neg' : ''}`}>{money(gp)}</td></tr>
          <Section title={T('overheads')} xs={other} sign={-1} />
          <tr className="sub"><td>{T('totalOverheads')}</td><td className="n">{money(oc)}</td></tr>
        </tbody>
        <tfoot><tr><td>{T('netProfit')}{pct(np)}</td><td className={`n${np < 0 ? ' neg' : ''}`}>{money(np)}</td></tr></tfoot>
      </table></div>
    </>
  );
}
