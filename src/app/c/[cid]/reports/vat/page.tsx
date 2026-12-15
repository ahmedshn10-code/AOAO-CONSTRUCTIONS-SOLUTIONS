import { inLedger } from '@/lib/docs';
import { ctx, isDate, today } from '@/lib/company';
import { money } from '@/lib/i18n';

type Ln = { amount: number; vat: number; vat_rate: number; docs: { kind: string; doc_date: string; status: string } };

const quarterStart = () => { const d = today(); const m = Math.floor((Number(d.slice(5, 7)) - 1) / 3) * 3 + 1; return `${d.slice(0, 4)}-${String(m).padStart(2, '0')}-01`; };

export default async function Vat({ params, searchParams }: { params: Promise<{ cid: string }>; searchParams: Promise<{ from?: string; to?: string }> }) {
  const { cid } = await params;
  const sp = await searchParams;
  const from = isDate(sp.from) ? sp.from! : quarterStart();
  const to = isDate(sp.to) ? sp.to! : today();
  const { sb, T, company } = await ctx(cid);
  const [{ data }, { data: bal }] = await Promise.all([
    sb.from('doc_lines').select('amount, vat, vat_rate, docs!inner(kind, doc_date, status)')
      .eq('company_id', cid).eq('docs.status', 'posted').gte('docs.doc_date', from).lte('docs.doc_date', to).limit(20000),
    sb.rpc('account_balances', { p_company: cid, p_from: from, p_to: to }),
  ]);
  const lines = (data ?? []) as unknown as Ln[];
  const sales = { std: 0, stdVat: 0, zero: 0 }, purch = { std: 0, stdVat: 0, zero: 0 };
  for (const l of lines) {
    const k = l.docs.kind;
    if (!inLedger(k)) continue; // IPC certificates, quotations and proformas carry no VAT
    const s = k === 'credit_note' || k === 'debit_note' ? -1 : 1;
    const box = k === 'invoice' || k === 'credit_note' ? sales : purch;
    if (Number(l.vat_rate) > 0) { box.std += s * Number(l.amount); box.stdVat += s * Number(l.vat); } else box.zero += s * Number(l.amount);
  }
  const net = sales.stdVat - purch.stdVat;
  type B = { system_key: string | null; period_debit: number; period_credit: number };
  const mv = (key: string) => { const r = ((bal ?? []) as B[]).find((b) => b.system_key === key); return r ? Number(r.period_credit) - Number(r.period_debit) : 0; };
  const ledgerOut = mv('vat_out'), ledgerIn = -mv('vat_in');
  const diff = Math.abs(ledgerOut - sales.stdVat) > 0.01 || Math.abs(ledgerIn - purch.stdVat) > 0.01;
  return (
    <>
      <div className="head"><h1>{T('vatReturn')}</h1></div>
      <form className="tools" method="get">
        <div className="fld"><label htmlFor="from">{T('from')}</label><input id="from" name="from" type="date" defaultValue={from} /></div>
        <div className="fld"><label htmlFor="to">{T('to')}</label><input id="to" name="to" type="date" defaultValue={to} /></div>
        <button className="btn" type="submit" style={{ alignSelf: 'end' }}>{T('show')}</button>
      </form>
      {!company.trn && <p className="err">{T('noTrn')}</p>}
      <div className="tw"><table className="rep">
        <thead><tr><th>{T('vatBox')}</th><th className="n">{T('amount')}</th><th className="n">{T('vat')}</th></tr></thead>
        <tbody>
          <tr className="sec"><td colSpan={3}>{T('vatOnSales')}</td></tr>
          <tr><td>1 · {T('stdSupplies')}</td><td className="n">{money(sales.std)}</td><td className="n">{money(sales.stdVat)}</td></tr>
          <tr><td>4 · {T('zeroSupplies')}</td><td className="n">{money(sales.zero)}</td><td className="n">—</td></tr>
          <tr className="sub"><td>8 · {T('totalSales')}</td><td className="n">{money(sales.std + sales.zero)}</td><td className="n">{money(sales.stdVat)}</td></tr>
          <tr className="sec"><td colSpan={3}>{T('vatOnPurchases')}</td></tr>
          <tr><td>9 · {T('stdExpenses')}</td><td className="n">{money(purch.std)}</td><td className="n">{money(purch.stdVat)}</td></tr>
          <tr><td>{T('zeroExpenses')}</td><td className="n">{money(purch.zero)}</td><td className="n">—</td></tr>
          <tr className="sub"><td>11 · {T('totalPurchases')}</td><td className="n">{money(purch.std + purch.zero)}</td><td className="n">{money(purch.stdVat)}</td></tr>
        </tbody>
        <tfoot><tr><td>{net >= 0 ? T('vatPayable') : T('vatRefundable')}</td><td /><td className="n">{money(Math.abs(net))}</td></tr></tfoot>
      </table></div>
      <div className="card">
        <h2>{T('vatCheck')}</h2>
        <p className="note">{T('ledgerOutVat')}: <b className="n">{money(ledgerOut)}</b> · {T('ledgerInVat')}: <b className="n">{money(ledgerIn)}</b></p>
        {diff ? <p className="err">{T('vatDiff')}</p> : <p className="ok">{T('vatMatches')}</p>}
      </div>
      <p className="note">{T('vatHint')}</p>
    </>
  );
}
