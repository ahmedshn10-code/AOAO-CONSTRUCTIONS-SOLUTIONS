import Link from 'next/link';
import { ctx, today } from '@/lib/company';
import { money } from '@/lib/i18n';

type A = { id: string; code: string; name: string; name_ar: string | null; parent_id: string | null; is_group: boolean };
type L = { debit: number; credit: number; account_id: string; project_id: string | null; journal_entries: { entry_date: string } };

const MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_AR = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];

/** Company expenses by account and month: overheads (group 6) and direct project costs (group 5). */
export default async function Expenses({ params, searchParams }: { params: Promise<{ cid: string }>; searchParams: Promise<{ year?: string; scope?: string }> }) {
  const { cid } = await params;
  const sp = await searchParams;
  const td = today();
  const year = /^\d{4}$/.test(sp.year ?? '') ? Number(sp.year) : Number(td.slice(0, 4));
  const scope = sp.scope === 'direct' ? 'direct' : 'overhead';
  const { sb, T, lang, canDraft } = await ctx(cid);
  const root = scope === 'direct' ? '5' : '6';
  const [{ data: accs }, { data }] = await Promise.all([
    sb.from('accounts').select('id, code, name, name_ar, parent_id, is_group').eq('company_id', cid).eq('type', 'expense').order('code'),
    sb.from('journal_lines').select('debit, credit, account_id, project_id, journal_entries!inner(entry_date)')
      .eq('company_id', cid).gte('journal_entries.entry_date', `${year}-01-01`).lte('journal_entries.entry_date', `${year}-12-31`).limit(50000),
  ]);
  const all = (accs ?? []) as A[];
  const kids = new Map<string | null, A[]>();
  for (const a of all) kids.set(a.parent_id, [...(kids.get(a.parent_id) ?? []), a]);
  for (const v of kids.values()) v.sort((x, y) => x.code.localeCompare(y.code, undefined, { numeric: true }));
  // which accounts fall under the chosen root group (expense accounts with no group count as overheads)
  const top = all.find((a) => a.code === root && a.is_group);
  const inScope = new Set<string>();
  const mark = (id: string) => { inScope.add(id); for (const c of kids.get(id) ?? []) mark(c.id); };
  if (top) mark(top.id);
  if (scope === 'overhead') for (const a of all) if (!a.parent_id && !a.is_group && !a.code.startsWith('5')) inScope.add(a.id);

  const own = new Map<string, number[]>();
  for (const l of (data ?? []) as unknown as L[]) {
    if (!inScope.has(l.account_id)) continue;
    const m = Number(l.journal_entries.entry_date.slice(5, 7)) - 1;
    const row = own.get(l.account_id) ?? Array(12).fill(0);
    row[m] += Number(l.debit) - Number(l.credit);
    own.set(l.account_id, row);
  }
  const sumRow = (a: A): number[] => {
    const r = [...(own.get(a.id) ?? Array(12).fill(0))];
    for (const c of kids.get(a.id) ?? []) sumRow(c).forEach((v, i) => (r[i] += v));
    return r;
  };
  const tot = (r: number[]) => r.reduce((s, v) => s + v, 0);
  const nm = (a: A) => (lang === 'ar' ? a.name_ar || a.name : a.name);
  const rows: { a: A; depth: number; r: number[] }[] = [];
  const walk = (list: A[], depth: number) => { for (const a of list) { const r = sumRow(a); if (a.is_group || tot(r) !== 0) { rows.push({ a, depth, r }); walk(kids.get(a.id) ?? [], depth + 1); } } };
  if (top) walk(kids.get(top.id) ?? [], 0);
  if (scope === 'overhead') walk(all.filter((a) => !a.parent_id && !a.is_group && !a.code.startsWith('5')), 0);
  const leaves = rows.filter((x) => !x.a.is_group);
  const grand = Array(12).fill(0).map((_, i) => leaves.reduce((s, x) => s + (own.get(x.a.id)?.[i] ?? 0), 0));
  const ytd = tot(grand);
  const curMonth = year === Number(td.slice(0, 4)) ? Number(td.slice(5, 7)) - 1 : 11;
  const monthsSoFar = curMonth + 1;
  const biggest = [...leaves].sort((x, y) => tot(y.r) - tot(x.r))[0];
  const M = lang === 'ar' ? MONTHS_AR : MONTHS_EN;
  const base = `/c/${cid}/expenses`;

  return (
    <>
      <div className="head"><h1>{T('companyExpenses')}</h1>
        {canDraft && <div className="tools">
          <Link className="btn y" href={`/c/${cid}/docs/expense/new?acc=6000`}>+ {T('newCompanyExpense')}</Link>
          <Link className="btn" href={`/c/${cid}/docs/bill/new?acc=6110`}>+ {T('newExpenseBill')}</Link>
        </div>}
      </div>
      <form className="tools" method="get">
        <Link className={`btn sm${scope === 'overhead' ? ' y' : ''}`} href={`${base}?year=${year}`}>{T('overheads')}</Link>
        <Link className={`btn sm${scope === 'direct' ? ' y' : ''}`} href={`${base}?year=${year}&scope=direct`}>{T('directCosts')}</Link>
        <div className="fld" style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <label htmlFor="year">{T('year')}</label>
          <select id="year" name="year" defaultValue={String(year)} className="inp" style={{ minHeight: 34, width: 'auto' }}>{[0, 1, 2, 3].map((d) => <option key={d}>{Number(td.slice(0, 4)) - d}</option>)}</select>
          {scope === 'direct' && <input type="hidden" name="scope" value="direct" />}
          <button className="btn sm" type="submit">{T('show')}</button>
        </div>
      </form>
      <div className="kpis">
        <div className="kpi hl"><span>{T('thisMonthLabel')} · {M[curMonth]}</span><b>AED {money(grand[curMonth])}</b></div>
        <div className="kpi"><span>{T('yearToDate')}</span><b>AED {money(ytd)}</b></div>
        <div className="kpi"><span>{T('monthlyAverage')}</span><b>AED {money(ytd / monthsSoFar)}</b></div>
        {biggest && <div className="kpi"><span>{T('biggestItem')}</span><b>{nm(biggest.a)}</b><small>AED {money(tot(biggest.r))}</small></div>}
      </div>
      {leaves.length ? (
        <div className="tw"><table className="coa xm">
          <thead><tr><th>{T('account')}</th>{M.map((m) => <th key={m} className="n">{m}</th>)}<th className="n">{T('total')}</th><th className="n">%</th></tr></thead>
          <tbody>{rows.map(({ a, depth, r }) => (
            <tr key={a.id} className={a.is_group ? 'grp' : ''}>
              <td style={{ paddingInlineStart: 12 + depth * 18 }}>{a.is_group ? <b>{nm(a)}</b> : <Link href={`/c/${cid}/reports/ledger?account=${a.id}&from=${year}-01-01&to=${year}-12-31`}>{a.code} {nm(a)}</Link>}</td>
              {r.map((v, i) => <td key={i} className="n">{v ? money(v) : ''}</td>)}
              <td className="n"><b>{money(tot(r))}</b></td>
              <td className="n note">{ytd ? ((tot(r) / ytd) * 100).toFixed(0) + '%' : ''}</td>
            </tr>
          ))}</tbody>
          <tfoot><tr><td>{T('total')}</td>{grand.map((v, i) => <td key={i} className="n">{money(v)}</td>)}<td className="n">{money(ytd)}</td><td /></tr></tfoot>
        </table></div>
      ) : <div className="empty"><p>{T('noExpensesYet')}</p></div>}
      <p className="note">{T('expensesHint')}</p>
    </>
  );
}
