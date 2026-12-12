import Link from 'next/link';
import { ctx, isDate, today, yearStart } from '@/lib/company';
import { money } from '@/lib/i18n';
import PrintButton from '@/app/PrintButton';

const CONTROL = ['ar', 'ap', 'ret_recv', 'ret_pay', 'adv_client', 'adv_vendor'];
type L = { debit: number; credit: number; journal_entries: { number: string; entry_date: string; memo: string | null }; accounts: { system_key: string | null } };

export default async function Statement({ params, searchParams }: { params: Promise<{ cid: string }>; searchParams: Promise<{ contact?: string; from?: string; to?: string }> }) {
  const { cid } = await params;
  const sp = await searchParams;
  const from = isDate(sp.from) ? sp.from! : yearStart();
  const to = isDate(sp.to) ? sp.to! : today();
  const { sb, T, company } = await ctx(cid);
  const { data: contacts } = await sb.from('contacts').select('id, name, kind, trn').eq('company_id', cid).order('kind').order('name');
  const ct = (contacts ?? []).find((c) => c.id === sp.contact);
  let lines: L[] = []; let open: { id: string; kind: string; number: string; doc_date: string; due_date: string | null; net: number; due: number }[] = [];
  if (ct) {
    const [{ data }, { data: docs }] = await Promise.all([
      sb.from('journal_lines').select('debit, credit, journal_entries!inner(number, entry_date, memo), accounts!inner(system_key)')
        .eq('company_id', cid).eq('contact_id', ct.id).in('accounts.system_key', CONTROL).lte('journal_entries.entry_date', to).limit(5000),
      sb.from('doc_list').select('id, kind, number, doc_date, due_date, net, due').eq('company_id', cid).eq('contact_id', ct.id).eq('status', 'posted').gt('due', 0).order('doc_date'),
    ]);
    lines = ((data ?? []) as unknown as L[]).sort((a, b) => a.journal_entries.entry_date.localeCompare(b.journal_entries.entry_date) || a.journal_entries.number.localeCompare(b.journal_entries.number));
    open = (docs ?? []) as typeof open;
  }
  // Customers: positive = they owe us. Vendors: positive = we owe them.
  const sign = ct?.kind === 'vendor' ? -1 : 1;
  const before = lines.filter((l) => l.journal_entries.entry_date < from);
  const inRange = lines.filter((l) => l.journal_entries.entry_date >= from);
  const opening = before.reduce((s, l) => s + (Number(l.debit) - Number(l.credit)) * sign, 0);
  let run = opening;
  const retention = lines.filter((l) => l.accounts.system_key === 'ret_recv' || l.accounts.system_key === 'ret_pay').reduce((s, l) => s + (Number(l.debit) - Number(l.credit)) * sign, 0);
  const advances = lines.filter((l) => l.accounts.system_key === 'adv_client' || l.accounts.system_key === 'adv_vendor').reduce((s, l) => s + (Number(l.debit) - Number(l.credit)) * sign, 0);
  return (
    <>
      <div className="head noprint"><h1>{T('statement')}</h1>{ct && <PrintButton label={T('print')} />}</div>
      <form className="tools noprint" method="get">
        <div className="fld" style={{ minWidth: 260 }}><label htmlFor="contact">{T('contact')}</label><select id="contact" name="contact" defaultValue={ct?.id ?? ''} required><option value="">—</option>{(contacts ?? []).map((c) => <option key={c.id} value={c.id}>{c.name} · {T(c.kind as 'customer')}</option>)}</select></div>
        <div className="fld"><label htmlFor="from">{T('from')}</label><input id="from" name="from" type="date" defaultValue={from} /></div>
        <div className="fld"><label htmlFor="to">{T('to')}</label><input id="to" name="to" type="date" defaultValue={to} /></div>
        <button className="btn" type="submit" style={{ alignSelf: 'end' }}>{T('show')}</button>
      </form>
      {ct ? (
        <article className="paper">
          <header className="ph">
            <div><div className="pco">{company.name}</div>{company.trn && <div className="note">TRN {company.trn}</div>}</div>
            <div className="pt"><div className="ptitle">{T('statement')}</div><div className="note">{from} → {to}</div></div>
          </header>
          <div className="pmeta"><div><span>{T(ct.kind as 'customer')}</span><b>{ct.name}</b>{ct.trn && <small>TRN {ct.trn}</small>}</div></div>
          <div className="tw"><table>
            <thead><tr><th>{T('date')}</th><th>{T('number')}</th><th>{T('memo')}</th><th className="n">{T('debit')}</th><th className="n">{T('credit')}</th><th className="n">{T('balance')}</th></tr></thead>
            <tbody>
              <tr><td colSpan={5}><b>{T('openingBalance')}</b></td><td className="n"><b>{money(opening)}</b></td></tr>
              {inRange.map((l, i) => { run += (Number(l.debit) - Number(l.credit)) * sign; return (
                <tr key={i}><td className="n" style={{ textAlign: 'start' }}>{l.journal_entries.entry_date}</td><td>{l.journal_entries.number}</td><td>{l.journal_entries.memo}</td>
                  <td className="n">{Number(l.debit) ? money(l.debit) : ''}</td><td className="n">{Number(l.credit) ? money(l.credit) : ''}</td><td className="n">{money(run)}</td></tr>
              ); })}
            </tbody>
            <tfoot><tr><td colSpan={5}>{T('closingBalance')}</td><td className="n">{money(run)}</td></tr></tfoot>
          </table></div>
          <div className="tot">
            {Math.abs(retention) > 0.004 && <div><span>{T('retentionHeld')}</span><b className="n">{money(retention)}</b></div>}
            {Math.abs(advances) > 0.004 && <div><span>{T('advanceBalance')}</span><b className="n">{money(advances)}</b></div>}
          </div>
          {open.length > 0 && (
            <>
              <h2>{T('openDocs')}</h2>
              <div className="tw"><table>
                <thead><tr><th>{T('number')}</th><th>{T('date')}</th><th>{T('dueDate')}</th><th className="n">{T('netDue')}</th><th className="n">{T('due')}</th></tr></thead>
                <tbody>{open.map((d) => <tr key={d.id}><td><Link href={`/c/${cid}/docs/${d.kind}/${d.id}`}>{d.number}</Link></td><td className="n" style={{ textAlign: 'start' }}>{d.doc_date}</td><td className="n" style={{ textAlign: 'start' }}>{d.due_date}</td><td className="n">{money(d.net)}</td><td className="n">{money(d.due)}</td></tr>)}</tbody>
              </table></div>
            </>
          )}
        </article>
      ) : <div className="empty"><p>{T('pickContact')}</p></div>}
    </>
  );
}
