import { ctx, addDays, isDate, today, yearStart } from '@/lib/company';
import { money } from '@/lib/i18n';

type L = { debit: number; credit: number; memo: string | null; journal_entries: { number: string; entry_date: string; memo: string | null; source_type: string }; contacts: { name: string } | null; projects: { code: string } | null };

export default async function Ledger({ params, searchParams }: { params: Promise<{ cid: string }>; searchParams: Promise<{ account?: string; from?: string; to?: string }> }) {
  const { cid } = await params;
  const sp = await searchParams;
  const from = isDate(sp.from) ? sp.from! : yearStart();
  const to = isDate(sp.to) ? sp.to! : today();
  const { sb, T, lang } = await ctx(cid);
  const { data: accs } = await sb.from('accounts').select('id, code, name, name_ar, type').eq('company_id', cid).eq('is_group', false).order('code');
  const acc = (accs ?? []).find((a) => a.id === sp.account);
  const nm = (a: { name: string; name_ar: string | null }) => (lang === 'ar' ? a.name_ar || a.name : a.name);
  let opening = 0; let lines: L[] = [];
  if (acc) {
    const [{ data: ob }, { data }] = await Promise.all([
      sb.rpc('account_balances', { p_company: cid, p_from: from, p_to: addDays(from, -1) }),
      sb.from('journal_lines').select('debit, credit, memo, journal_entries!inner(number, entry_date, memo, source_type), contacts(name), projects(code)')
        .eq('company_id', cid).eq('account_id', acc.id).gte('journal_entries.entry_date', from).lte('journal_entries.entry_date', to).limit(3000),
    ]);
    opening = Number(((ob ?? []) as { account_id: string; closing: number }[]).find((r) => r.account_id === acc.id)?.closing ?? 0);
    lines = ((data ?? []) as unknown as L[]).sort((a, b) => a.journal_entries.entry_date.localeCompare(b.journal_entries.entry_date) || a.journal_entries.number.localeCompare(b.journal_entries.number));
  }
  let run = opening;
  const D = lines.reduce((s, l) => s + Number(l.debit), 0), C = lines.reduce((s, l) => s + Number(l.credit), 0);
  return (
    <>
      <div className="head"><h1>{T('ledger')}</h1></div>
      <form className="tools" method="get">
        <div className="fld" style={{ minWidth: 260 }}><label htmlFor="account">{T('account')}</label><select id="account" name="account" defaultValue={acc?.id ?? ''} required><option value="">—</option>{(accs ?? []).map((a) => <option key={a.id} value={a.id}>{a.code} {nm(a)}</option>)}</select></div>
        <div className="fld"><label htmlFor="from">{T('from')}</label><input id="from" name="from" type="date" defaultValue={from} /></div>
        <div className="fld"><label htmlFor="to">{T('to')}</label><input id="to" name="to" type="date" defaultValue={to} /></div>
        <button className="btn" type="submit" style={{ alignSelf: 'end' }}>{T('show')}</button>
      </form>
      {acc ? (
        <div className="tw"><table>
          <thead><tr><th>{T('date')}</th><th>{T('number')}</th><th>{T('memo')}</th><th>{T('contact')}</th><th>{T('project')}</th><th className="n">{T('debit')}</th><th className="n">{T('credit')}</th><th className="n">{T('balance')}</th></tr></thead>
          <tbody>
            <tr><td colSpan={7}><b>{T('openingBalance')}</b></td><td className="n"><b>{money(opening)}</b></td></tr>
            {lines.map((l, i) => { run += Number(l.debit) - Number(l.credit); return (
              <tr key={i}><td className="n" style={{ textAlign: 'start' }}>{l.journal_entries.entry_date}</td><td>{l.journal_entries.number}</td><td>{l.memo ?? l.journal_entries.memo}</td><td>{l.contacts?.name}</td><td>{l.projects?.code}</td>
                <td className="n">{Number(l.debit) ? money(l.debit) : ''}</td><td className="n">{Number(l.credit) ? money(l.credit) : ''}</td><td className={`n${run < 0 ? ' neg' : ''}`}>{money(run)}</td></tr>
            ); })}
          </tbody>
          <tfoot><tr><td colSpan={5}>{T('closingBalance')}</td><td className="n">{money(D)}</td><td className="n">{money(C)}</td><td className="n">{money(opening + D - C)}</td></tr></tfoot>
        </table></div>
      ) : <div className="empty"><p>{T('pickAccount')}</p></div>}
    </>
  );
}
