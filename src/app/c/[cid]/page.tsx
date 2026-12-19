import Link from 'next/link';
import { ctx, today } from '@/lib/company';
import { money } from '@/lib/i18n';
import { inLedger, kindLabel, type Kind } from '@/lib/docs';

type Doc = { id: string; kind: Kind; number: string; status: string; doc_date: string; due_date: string | null; total: number; due: number; contact_name: string | null };
type Tile = { href: string; title: string; main: string; sub?: string; warn?: string; add?: string; addLabel?: string; hl?: boolean };

/** Home page: one tile per part of the company, each with its key numbers, a link in and a quick "new" button. */
export default async function Dashboard({ params }: { params: Promise<{ cid: string }> }) {
  const { cid } = await params;
  const { sb, T, lang, canPost, canDraft } = await ctx(cid);
  const to = today();
  const month = `${to.slice(0, 7)}-01`;
  const quarter = `${to.slice(0, 4)}-${String(Math.floor((Number(to.slice(5, 7)) - 1) / 3) * 3 + 1).padStart(2, '0')}-01`;
  const [{ data: bal }, { data: docsRaw }, { data: pays }, { data: banks }, { data: projects }, { data: contacts }, { data: people }, { count: journals }, { data: pdc }, { data: vatLines }] = await Promise.all([
    sb.rpc('account_balances', { p_company: cid, p_from: `${to.slice(0, 4)}-01-01`, p_to: to }),
    sb.from('doc_list').select('id, kind, number, status, doc_date, due_date, total, due, contact_name').eq('company_id', cid).neq('status', 'draft').order('doc_date', { ascending: false }).limit(5000),
    sb.from('payments').select('kind, amount').eq('company_id', cid).gte('pay_date', month),
    sb.from('bank_accounts').select('account_id, kind').eq('company_id', cid),
    sb.from('projects').select('status, contract_value').eq('company_id', cid),
    sb.from('contacts').select('kind').eq('company_id', cid),
    sb.rpc('company_people', { p_company: cid }),
    sb.from('journal_entries').select('id', { count: 'exact', head: true }).eq('company_id', cid).in('source_type', ['manual', 'opening']),
    sb.from('payments').select('id, kind, cheque_no, cheque_date, amount, contacts(name)').eq('company_id', cid).in('cheque_status', ['pending', 'deposited']).order('cheque_date').limit(500),
    sb.from('doc_lines').select('vat, docs!inner(kind, status, doc_date)').eq('company_id', cid).eq('docs.status', 'posted').gte('docs.doc_date', quarter).lte('docs.doc_date', to).limit(20000),
  ]);

  type B = { account_id: string; type: string; system_key: string | null; period_debit: number; period_credit: number; closing: number };
  const rows = (bal ?? []) as B[];
  const closing = new Map(rows.map((r) => [r.account_id, Number(r.closing)]));
  const bankRows = (banks ?? []) as { account_id: string; kind: string }[];
  const sumBanks = (k: string) => bankRows.filter((b) => b.kind === k).reduce((s, b) => s + (closing.get(b.account_id) ?? 0), 0);
  const key = (k: string) => rows.filter((r) => r.system_key === k).reduce((s, r) => s + Number(r.closing), 0);
  const ar = key('ar'), ap = -key('ap'), retR = key('ret_recv'), retP = -key('ret_pay');
  const rev = rows.filter((r) => r.type === 'income').reduce((s, r) => s + Number(r.period_credit) - Number(r.period_debit), 0);
  const cost = rows.filter((r) => r.type === 'expense').reduce((s, r) => s + Number(r.period_debit) - Number(r.period_credit), 0);

  const docs = (docsRaw ?? []) as Doc[];
  const posted = (k: Kind) => docs.filter((d) => d.kind === k && d.status === 'posted');
  const due = (k: Kind) => posted(k).reduce((s, d) => s + Number(d.due), 0);
  const late = (k: Kind) => posted(k).filter((d) => Number(d.due) > 0 && d.due_date && d.due_date < to).reduce((s, d) => s + Number(d.due), 0);
  const thisMonth = (k: Kind) => posted(k).filter((d) => d.doc_date >= month).reduce((s, d) => s + Number(d.total), 0);
  const waiting = docs.filter((d) => d.status === 'submitted');
  const in14 = new Date(Date.parse(`${to}T00:00:00Z`) + 14 * 864e5).toISOString().slice(0, 10);
  const dueSoon = docs.filter((d) => d.status === 'posted' && (d.kind === 'bill' || d.kind === 'sc_ipc') && Number(d.due) > 0 && d.due_date && d.due_date <= in14)
    .sort((a, b) => (a.due_date ?? '').localeCompare(b.due_date ?? ''));

  const in7 = new Date(Date.parse(`${to}T00:00:00Z`) + 7 * 864e5).toISOString().slice(0, 10);
  const chqSoon = ((pdc ?? []) as unknown as { id: string; kind: string; cheque_no: string | null; cheque_date: string | null; amount: number; contacts: { name: string } | null }[])
    .filter((r) => r.cheque_date && r.cheque_date <= in7);

  const P = (pays ?? []) as { kind: string; amount: number }[];
  const received = P.filter((p) => p.kind === 'receipt').reduce((s, p) => s + Number(p.amount), 0);
  const paidOut = P.filter((p) => p.kind === 'payment').reduce((s, p) => s + Number(p.amount), 0);
  const active = ((projects ?? []) as { status: string; contract_value: number }[]).filter((p) => p.status === 'active');
  const ct = (contacts ?? []) as { kind: string }[];

  let vatOut = 0, vatIn = 0;
  for (const l of (vatLines ?? []) as unknown as { vat: number; docs: { kind: string } }[]) {
    const k = l.docs.kind; if (!inLedger(k)) continue;
    const s = k === 'credit_note' || k === 'debit_note' ? -1 : 1;
    if (k === 'invoice' || k === 'credit_note') vatOut += s * Number(l.vat); else vatIn += s * Number(l.vat);
  }

  const aed = (v: number) => `AED ${money(v)}`;
  const c = `/c/${cid}`;
  const K = (k: Kind) => kindLabel(k, lang, true);
  const lateNote = (k: Kind) => (late(k) ? `${T('overdue')} ${money(late(k))}` : undefined);
  const groups: { title: string; tiles: Tile[] }[] = [
    { title: T('gSales'), tiles: [
      { href: `${c}/docs/ipc`, title: K('ipc'), main: aed(thisMonth('ipc')), sub: `${T('thisMonthLabel')} · ${posted('ipc').length} ${T('docsCount')}`, add: canPost ? `${c}/docs/ipc/new` : undefined },
      { href: `${c}/docs/invoice`, title: K('invoice'), main: aed(due('invoice')), sub: `${T('due')} · ${posted('invoice').length} ${T('docsCount')}`, warn: lateNote('invoice'), add: canPost ? `${c}/docs/invoice/new` : undefined },
      { href: `${c}/payments/receipt`, title: T('receipts'), main: aed(received), sub: T('receivedThisMonth'), add: canPost ? `${c}/payments/receipt/new` : undefined },
      { href: `${c}/docs/credit_note`, title: K('credit_note'), main: aed(thisMonth('credit_note')), sub: T('thisMonthLabel'), add: canPost ? `${c}/docs/credit_note/new` : undefined },
    ] },
    { title: T('gPurchases'), tiles: [
      { href: `${c}/docs/sc_ipc`, title: K('sc_ipc'), main: aed(due('sc_ipc')), sub: `${T('due')} · ${posted('sc_ipc').length} ${T('docsCount')}`, warn: lateNote('sc_ipc'), add: canDraft ? `${c}/docs/sc_ipc/new` : undefined },
      { href: `${c}/docs/bill`, title: K('bill'), main: aed(due('bill')), sub: `${T('due')} · ${posted('bill').length} ${T('docsCount')}`, warn: lateNote('bill'), add: canDraft ? `${c}/docs/bill/new` : undefined },
      { href: `${c}/docs/expense`, title: K('expense'), main: aed(thisMonth('expense')), sub: T('spentThisMonth'), add: canDraft ? `${c}/docs/expense/new` : undefined },
      { href: `${c}/payments/payment`, title: T('payments'), main: aed(paidOut), sub: T('paidThisMonth'), add: canPost ? `${c}/payments/payment/new` : undefined },
    ] },
    { title: T('gMoney'), tiles: [
      { href: `${c}/banks`, title: T('bankTotal'), main: aed(sumBanks('bank')), sub: `${bankRows.filter((b) => b.kind === 'bank').length} ${T('accountsCount')}`, hl: true },
      { href: `${c}/banks`, title: T('pettyTotal'), main: aed(sumBanks('petty')), sub: `${bankRows.filter((b) => b.kind === 'petty').length} ${T('accountsCount')}` },
      { href: `${c}/reports/aging`, title: T('receivable'), main: aed(ar), sub: `${T('retentionReceivable')} ${money(retR)}` },
      { href: `${c}/reports/aging?side=payable`, title: T('payable'), main: aed(ap), sub: `${T('retentionPayable')} ${money(retP)}` },
    ] },
    { title: T('gCompany'), tiles: [
      { href: `${c}/reports/projects`, title: T('projects'), main: `${active.length} ${T('activeCount')}`, sub: `${T('contract')} ${money(active.reduce((s, p) => s + Number(p.contract_value), 0))}`, add: canPost ? `${c}/projects` : undefined, addLabel: T('add') },
      { href: `${c}/contacts`, title: T('contacts'), main: `${ct.filter((x) => x.kind === 'customer').length} · ${ct.filter((x) => x.kind === 'vendor').length}`, sub: `${T('customer')} · ${T('vendor')}`, add: canPost ? `${c}/contacts` : undefined, addLabel: T('add') },
      { href: `${c}/reports/vat`, title: T('vatReturn'), main: aed(vatOut - vatIn), sub: T('thisQuarter') },
      { href: `${c}/settings`, title: T('settings'), main: `${(people ?? []).length} ${T('usersCount')}`, sub: T('settingsSub') },
    ] },
    { title: T('gReports'), tiles: [
      { href: `${c}/reports/pl`, title: T('pl'), main: aed(rev - cost), sub: `${T('revenue')} ${money(rev)} · ${T('costs')} ${money(cost)}`, hl: true },
      { href: `${c}/reports/bs`, title: T('bs'), main: '→', sub: T('bsSub') },
      { href: `${c}/reports/statement`, title: T('statement'), main: '→', sub: T('statementSub') },
      { href: `${c}/journals`, title: T('journals'), main: `${journals ?? 0}`, sub: T('manualJournals'), add: canPost ? `${c}/journals/new` : undefined },
    ] },
  ];

  return (
    <>
      <div className="head"><h1>{T('dashboard')}</h1></div>
      {(waiting.length > 0 || dueSoon.length > 0 || chqSoon.length > 0) && (
        <div className="alerts">
          {waiting.length > 0 && canPost && (
            <div className="alert"><b>{T('waitingApproval')} ({waiting.length})</b>
              {waiting.slice(0, 5).map((w) => <Link key={w.id} href={`${c}/docs/${w.kind}/${w.id}`}>{w.number} · {w.contact_name} · {money(w.total)}</Link>)}</div>
          )}
          {chqSoon.length > 0 && (
            <div className="alert"><b><Link href={`${c}/cheques`}>{T('chequesDue')} ({chqSoon.length})</Link></b>
              {chqSoon.slice(0, 5).map((r) => <Link key={r.id} href={`${c}/cheques`} className={r.cheque_date! < to ? 'neg' : undefined}>{r.cheque_date} · {T(r.kind === 'receipt' ? 'chqReceived' : 'chqIssued')} #{r.cheque_no} · {r.contacts?.name} · {money(r.amount)}</Link>)}</div>
          )}
          {dueSoon.length > 0 && (
            <div className="alert"><b>{T('dueSoon')} ({dueSoon.length})</b>
              {dueSoon.slice(0, 5).map((d) => <Link key={d.id} href={`${c}/docs/${d.kind}/${d.id}`}>{d.due_date} · {d.number} · {d.contact_name} · {money(d.due)}</Link>)}</div>
          )}
        </div>
      )}
      {groups.map((g) => (
        <section key={g.title} className="tgroup">
          <h2>{g.title}</h2>
          <div className="tiles">
            {g.tiles.map((t) => (
              <div key={t.title + t.href} className={`tile${t.hl ? ' hl' : ''}`}>
                <Link href={t.href} className="tlink">
                  <span className="tt">{t.title}</span>
                  <b className="tm">{t.main}</b>
                  {t.sub && <small>{t.sub}</small>}
                  {t.warn && <small className="neg">{t.warn}</small>}
                </Link>
                {t.add && <Link className="tadd" href={t.add}>+ {t.addLabel ?? T('newDoc')}</Link>}
              </div>
            ))}
          </div>
        </section>
      ))}
    </>
  );
}
