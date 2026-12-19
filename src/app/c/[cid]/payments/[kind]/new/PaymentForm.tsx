'use client';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { savePayment, quickContact, quickProject, quickCash, type QuickOpt } from '@/app/actions';
import QuickAdd from '../../../QuickAdd';

type Opt = { id: string; label: string };
type OpenDoc = { id: string; number: string; contact_id: string; doc_date: string; due_date: string | null; net: number; due: number; project_id: string | null };
const fmt = (v: number) => v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const r2 = (v: number) => Math.round(v * 100) / 100;

export default function PaymentForm(p: {
  cid: string; kind: 'receipt' | 'payment'; L: Record<string, string>; today: string; contacts: Opt[]; cash: Opt[]; projects: Opt[]; open: OpenDoc[];
  contact?: string; doc?: string;
}) {
  const { L } = p;
  const router = useRouter();
  const startDoc = p.open.find((d) => d.id === p.doc);
  const [h, setH] = useState({ contact_id: p.contact ?? '', bank_account_id: p.cash[0]?.id ?? '', project_id: startDoc?.project_id ?? '', pay_date: p.today, method: 'transfer', cheque_no: '', cheque_date: '', cheque_bank: '', reference: '', memo: '', purpose: 'settle' });
  const [amount, setAmount] = useState(startDoc ? String(startDoc.due) : '');
  const [alloc, setAlloc] = useState<Record<string, string>>(startDoc ? { [startDoc.id]: String(startDoc.due) } : {});
  const [err, setErr] = useState('');
  const [pending, start] = useTransition();
  const [contacts, setContacts] = useState<Opt[]>(p.contacts);
  const [projects, setProjects] = useState<Opt[]>(p.projects);
  const [cash, setCash] = useState<Opt[]>(p.cash);
  const qa = { saveLabel: L.save, cancelLabel: L.cancel, addLabel: L.quickAdd };
  const docs = p.open.filter((d) => d.contact_id === h.contact_id);
  const used = r2(docs.reduce((s, d) => s + (Number(alloc[d.id]) || 0), 0));
  const amt = Number(amount) || 0;
  const set = (k: keyof typeof h, v: string) => setH((o) => ({ ...o, [k]: v }));
  const isPdc = h.method === 'cheque' && !!h.cheque_date && h.cheque_date > h.pay_date;

  const autoAllocate = (total: number) => {
    let left = total; const a: Record<string, string> = {};
    for (const d of [...docs].sort((x, y) => (x.due_date ?? x.doc_date).localeCompare(y.due_date ?? y.doc_date))) {
      if (left <= 0) break; const take = r2(Math.min(left, d.due)); a[d.id] = String(take); left = r2(left - take);
    }
    setAlloc(a);
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault(); setErr('');
    start(async () => {
      const res = await savePayment(p.cid, {
        kind: p.kind, ...h, amount: amt,
        allocations: h.purpose === 'settle' ? docs.map((d) => ({ doc_id: d.id, amount: Number(alloc[d.id]) || 0 })).filter((a) => a.amount > 0) : [],
      });
      if (res.error) setErr(res.error); else router.push(`/c/${p.cid}/payments/${p.kind}`);
    });
  };

  return (
    <form className="form" onSubmit={submit}>
      <div className="head"><h1>{p.kind === 'receipt' ? L.newReceipt : L.newPayment}</h1></div>
      <div className="cols">
        <div className="fld"><label htmlFor="ct">{p.kind === 'receipt' ? L.customer : L.vendor} *</label>
          <div className="qsel"><select id="ct" required value={h.contact_id} onChange={(e) => { set('contact_id', e.target.value); setAlloc({}); }}><option value="">—</option>{contacts.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select>
            <QuickAdd {...qa} title={p.kind === 'receipt' ? L.newCustomer : L.newVendor} save={(d) => quickContact(p.cid, p.kind === 'receipt' ? { ...d, kind: 'customer' } : d)}
              onAdded={(o: QuickOpt) => { setContacts((c) => [...c, o].sort((a, b) => a.label.localeCompare(b.label))); set('contact_id', o.id); setAlloc({}); }} fields={[
                ...(p.kind === 'receipt' ? [] : [{ name: 'kind', label: L.vendorKind, type: 'select' as const, options: [{ value: 'subcontractor', label: L.subcontractor }, { value: 'supplier', label: L.supplier }] }]),
                { name: 'name', label: L.name, required: true }, { name: 'trn', label: L.trn, dir: 'ltr' }, { name: 'phone', label: L.phone, dir: 'ltr' },
              ]} /></div></div>
        <div className="fld"><label htmlFor="pur">{L.purpose}</label>
          <select id="pur" value={h.purpose} onChange={(e) => set('purpose', e.target.value)}><option value="settle">{L.settle}</option><option value="advance">{L.advance}</option></select></div>
        <div className="fld"><label htmlFor="date">{L.date} *</label><input id="date" type="date" required value={h.pay_date} onChange={(e) => set('pay_date', e.target.value)} /></div>
        <div className="fld"><label htmlFor="bank">{L.bankOrCash} *</label><div className="qsel"><select id="bank" required value={h.bank_account_id} onChange={(e) => set('bank_account_id', e.target.value)}><option value="">—</option>{cash.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select>
          <QuickAdd {...qa} title={L.newCashAcc} save={(d) => quickCash(p.cid, d)} onAdded={(o) => { setCash((c) => [...c, o]); set('bank_account_id', o.id); }} fields={[
            { name: 'kind', label: L.type, type: 'select', options: [{ value: 'bank', label: L.bankAccount }, { value: 'petty', label: L.petty }] },
            { name: 'name', label: L.name, required: true }, { name: 'bank', label: L.bankName }, { name: 'iban', label: L.iban, dir: 'ltr' }, { name: 'custodian', label: L.custodian },
          ]} /></div></div>
        <div className="fld"><label htmlFor="amt">{L.amount} *</label><input id="amt" type="number" step="0.01" min="0.01" inputMode="decimal" required value={amount} onChange={(e) => { setAmount(e.target.value); if (h.purpose === 'settle') autoAllocate(Number(e.target.value) || 0); }} /></div>
        <div className="fld"><label htmlFor="m">{L.method}</label><select id="m" value={h.method} onChange={(e) => set('method', e.target.value)}>{['transfer', 'cheque', 'cash', 'card'].map((m) => <option key={m} value={m}>{L[m === 'cash' ? 'cashPay' : m]}</option>)}</select></div>
        {h.method === 'cheque' && <>
          <div className="fld"><label htmlFor="cn">{L.chequeNo}{isPdc ? ' *' : ''}</label><input id="cn" required={isPdc} value={h.cheque_no} onChange={(e) => set('cheque_no', e.target.value)} /></div>
          <div className="fld"><label htmlFor="cd">{L.chequeDate}</label><input id="cd" type="date" value={h.cheque_date} onChange={(e) => set('cheque_date', e.target.value)} /></div>
          {p.kind === 'receipt' && <div className="fld"><label htmlFor="cb">{L.chequeBank}</label><input id="cb" value={h.cheque_bank} onChange={(e) => set('cheque_bank', e.target.value)} /></div>}
        </>}
        <div className="fld"><label htmlFor="pj">{L.project}</label><div className="qsel"><select id="pj" value={h.project_id} onChange={(e) => set('project_id', e.target.value)}><option value="">—</option>{projects.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select>
          <QuickAdd {...qa} title={L.newProject} save={(d) => quickProject(p.cid, { ...d, client_id: p.kind === 'receipt' ? h.contact_id : '' })} onAdded={(o) => { setProjects((x) => [...x, o]); set('project_id', o.id); }} fields={[
            { name: 'code', label: L.code, required: true, dir: 'ltr' }, { name: 'name', label: L.name, required: true }, { name: 'contract', label: L.contract, type: 'number' },
          ]} /></div></div>
        <div className="fld"><label htmlFor="ref">{L.reference}</label><input id="ref" value={h.reference} onChange={(e) => set('reference', e.target.value)} /></div>
      </div>

      {isPdc && <p className="note pdc">{L.pdcHint}</p>}
      {h.purpose === 'settle' && h.contact_id && (
        docs.length ? (
          <div className="tw"><table>
            <thead><tr><th>{L.number}</th><th>{L.date}</th><th>{L.dueDate}</th><th className="n">{L.due}</th><th className="n">{L.allocate}</th></tr></thead>
            <tbody>{docs.map((d) => (
              <tr key={d.id}><td><b>{d.number}</b></td><td className="n" style={{ textAlign: 'start' }}>{d.doc_date}</td><td className="n" style={{ textAlign: 'start' }}>{d.due_date}</td><td className="n">{fmt(d.due)}</td>
                <td className="n"><input className="inp" style={{ maxWidth: 150, minHeight: 36 }} aria-label={`${L.allocate} ${d.number}`} type="number" step="0.01" min="0" max={d.due} inputMode="decimal" value={alloc[d.id] ?? ''} onChange={(e) => setAlloc((a) => ({ ...a, [d.id]: e.target.value }))} /></td></tr>
            ))}</tbody>
            <tfoot><tr><td colSpan={3}>{L.allocated}</td><td /><td className={`n${used > amt + 0.004 ? ' neg' : ''}`}>{fmt(used)}</td></tr></tfoot>
          </table></div>
        ) : <p className="note">{L.noOpenDocs}</p>
      )}
      {h.purpose === 'settle' && amt - used > 0.004 && h.contact_id && <p className="note">{L.onAccount}: {fmt(amt - used)}</p>}
      {h.purpose === 'advance' && <p className="note">{p.kind === 'receipt' ? L.advanceReceiptHint : L.advancePaymentHint}</p>}
      <div className="fld"><label htmlFor="memo">{L.memo}</label><input id="memo" value={h.memo} onChange={(e) => set('memo', e.target.value)} /></div>
      {err && <p className="err" role="alert">{err}</p>}
      <div className="tools"><button className="btn y" type="submit" disabled={pending || amt <= 0 || used > amt + 0.004}>{pending ? '…' : L.saveAndPost}</button></div>
    </form>
  );
}
