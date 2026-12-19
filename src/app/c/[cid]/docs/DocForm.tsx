'use client';
import { useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { saveDoc, quickContact, quickProject, quickAccount, quickCash, type DocIn, type QuickOpt } from '@/app/actions';
import QuickAdd from '../QuickAdd';

type Opt = { id: string; label: string };
type Contact = Opt & { terms: number };
type Project = Opt & { contract: number; client_id: string | null };
type Line = { description: string; account_id: string; cost_code_id: string; qty: string; rate: string; vat_rate: string };

const fmt = (v: number) => v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const r2 = (v: number) => Math.round(v * 100) / 100;
const addDays = (d: string, n: number) => { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

export type DocFormProps = {
  cid: string; kind: string; title: string; side: 'sales' | 'purchase'; ipc: boolean; retention: boolean; note: boolean; expense: boolean;
  L: Record<string, string>; today: string; vatRate: number; defaultAccount: string; advanceAccount: string; canPost: boolean;
  contacts: Contact[]; projects: Project[]; accounts: Opt[]; costCodes: Opt[]; cash: Opt[]; groups: Opt[]; noteTargets: (Opt & { contact_id: string })[];
  ipcHistory: { project_id: string; contact_id: string | null; subtotal: number }[];
  initial?: DocIn & { number?: string };
};

export default function DocForm(p: DocFormProps) {
  const { L } = p;
  const router = useRouter();
  const init = p.initial;
  const blank = (): Line => ({ description: '', account_id: p.defaultAccount, cost_code_id: '', qty: '1', rate: '', vat_rate: String(p.vatRate) });
  const [h, setH] = useState({
    contact_id: init?.contact_id ?? '', project_id: init?.project_id ?? '', doc_date: init?.doc_date ?? p.today, due_date: init?.due_date ?? '',
    reference: init?.reference ?? '', notes: init?.notes ?? '', ret_pct: String(init?.ret_pct ?? (p.ipc ? 10 : 0)), paid_from: init?.paid_from ?? (p.cash[0]?.id ?? ''),
    applies_to: init?.applies_to ?? '', cum_to_date: init?.cum_to_date ?? '',
  });
  const [lines, setLines] = useState<Line[]>(init?.lines?.length
    ? init.lines.map((l) => ({ description: l.description ?? '', account_id: l.account_id, cost_code_id: l.cost_code_id ?? '', qty: String(l.qty), rate: String(l.rate), vat_rate: String(l.vat_rate) }))
    : [p.ipc ? { ...blank(), description: L.workThisPeriod } : blank()]);
  const [err, setErr] = useState('');
  const [pending, start] = useTransition();
  // Lists the user can add to from inside the form.
  const [contacts, setContacts] = useState<Contact[]>(p.contacts);
  const [projects, setProjects] = useState<Project[]>(p.projects);
  const [accounts, setAccounts] = useState<Opt[]>(p.accounts);
  const [cash, setCash] = useState<Opt[]>(p.cash);
  const qa = { saveLabel: L.save, cancelLabel: L.cancel, addLabel: L.quickAdd };
  const vendorDefault = p.kind === 'sc_ipc' ? 'subcontractor' : 'supplier';
  const addContact = (o: QuickOpt) => { setContacts((c) => [...c, { id: o.id, label: o.label, terms: o.terms ?? 30 }].sort((a, b) => a.label.localeCompare(b.label))); setHead('contact_id', o.id); };
  const addProject = (o: QuickOpt) => { setProjects((x) => [...x, { id: o.id, label: o.label, contract: o.contract ?? 0, client_id: o.client_id ?? null }]); setHead('project_id', o.id); };

  const prev = useMemo(() => p.ipcHistory.filter((x) => x.project_id === h.project_id && (p.kind === 'ipc' || x.contact_id === h.contact_id)).reduce((s, x) => s + Number(x.subtotal), 0), [p.ipcHistory, p.kind, h.project_id, h.contact_id]);
  const project = projects.find((x) => x.id === h.project_id);

  const setHead = (k: keyof typeof h, v: string) => setH((o) => {
    const n = { ...o, [k]: v };
    if (k === 'contact_id' && !o.due_date) { const c = contacts.find((x) => x.id === v); if (c && !p.expense) n.due_date = addDays(o.doc_date, c.terms || 30); }
    if (k === 'project_id' && p.side === 'sales' && !o.contact_id) { const pr = projects.find((x) => x.id === v); if (pr?.client_id) n.contact_id = pr.client_id; }
    return n;
  });
  const setLine = (i: number, k: keyof Line, v: string) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, [k]: v } : l)));
  const setCum = (v: string) => {
    setH((o) => ({ ...o, cum_to_date: v }));
    const period = r2((Number(v) || 0) - prev);
    setLines((ls) => ls.map((l, j) => (j === 0 ? { ...l, qty: '1', rate: String(period) } : l)));
  };

  // Retention comes off first; VAT is worked out on what is left (same rule as save_doc in the database)
  const rp = p.retention ? Number(h.ret_pct) || 0 : 0;
  const calc = lines.map((l) => { const a = r2((Number(l.qty) || 0) * (Number(l.rate) || 0)); const taxable = a - (a > 0 ? r2(a * rp / 100) : 0); return { a, v: r2(taxable * (Number(l.vat_rate) || 0) / 100) }; });
  const sub = r2(calc.reduce((s, c) => s + c.a, 0));
  const vat = r2(calc.reduce((s, c) => s + c.v, 0));
  const gross = calc.reduce((s, c) => s + (c.a > 0 ? c.a : 0), 0);
  const ret = r2(gross * rp / 100);
  const total = r2(sub + vat);
  const net = r2(total - ret);
  const targets = p.noteTargets.filter((x) => x.contact_id === h.contact_id);

  const submit = (then: 'view' | 'post') => {
    setErr('');
    start(async () => {
      const doc: DocIn = {
        id: init?.id, kind: p.kind, contact_id: h.contact_id, project_id: h.project_id, doc_date: h.doc_date, due_date: h.due_date,
        reference: h.reference, notes: h.notes, ret_pct: Number(h.ret_pct) || 0, paid_from: h.paid_from, applies_to: h.applies_to, cum_to_date: h.cum_to_date,
        lines: lines.filter((l) => l.account_id && Number(l.rate)).map((l) => ({ description: l.description, account_id: l.account_id, cost_code_id: l.cost_code_id, qty: Number(l.qty) || 0, rate: Number(l.rate) || 0, vat_rate: Number(l.vat_rate) || 0 })),
      };
      const res = await saveDoc(p.cid, doc, then);
      if (res.error && !res.id) { setErr(res.error); return; }
      router.push(`/c/${p.cid}/docs/${p.kind}/${res.id}${res.error ? `?e=${encodeURIComponent(res.error)}` : ''}`);
    });
  };

  return (
    <form className="form" onSubmit={(e) => { e.preventDefault(); submit('view'); }}>
      <div className="head"><h1>{p.title}{init?.number ? ` ${init.number}` : ''}</h1></div>
      <div className="cols">
        {!p.expense || contacts.length || p.canPost ? (
          <div className="fld"><label htmlFor="contact">{p.side === 'sales' ? L.customer : L.vendor}{p.expense ? '' : ' *'}</label>
            <div className="qsel"><select id="contact" value={h.contact_id} onChange={(e) => setHead('contact_id', e.target.value)} required={!p.expense}><option value="">—</option>{contacts.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select>
              {p.canPost && <QuickAdd {...qa} title={p.side === 'sales' ? L.newCustomer : L.newVendor} save={(d) => quickContact(p.cid, p.side === 'sales' ? { ...d, kind: 'customer' } : d)} onAdded={addContact} fields={[
                ...(p.side === 'sales' ? [] : [{ name: 'kind', label: L.vendorKind, type: 'select' as const, options: [{ value: 'subcontractor', label: L.subcontractor }, { value: 'supplier', label: L.supplier }], defaultValue: vendorDefault }]),
                { name: 'name', label: L.name, required: true }, { name: 'trn', label: L.trn, dir: 'ltr' }, { name: 'phone', label: L.phone, dir: 'ltr' }, { name: 'email', label: L.email, type: 'email', dir: 'ltr' },
                { name: 'terms', label: L.terms, type: 'number', defaultValue: '30' },
              ]} />}</div></div>
        ) : null}
        <div className="fld"><label htmlFor="project">{L.project}{p.ipc ? ' *' : ''}</label>
          <div className="qsel"><select id="project" value={h.project_id} onChange={(e) => setHead('project_id', e.target.value)} required={p.ipc}><option value="">—</option>{projects.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select>
            {p.canPost && <QuickAdd {...qa} title={L.newProject} save={(d) => quickProject(p.cid, { ...d, client_id: p.side === 'sales' ? h.contact_id : '' })} onAdded={addProject} fields={[
              { name: 'code', label: L.code, required: true, dir: 'ltr' }, { name: 'name', label: L.name, required: true }, { name: 'contract', label: L.contract, type: 'number' },
            ]} />}</div></div>
        <div className="fld"><label htmlFor="date">{L.date} *</label><input id="date" type="date" required value={h.doc_date} onChange={(e) => setHead('doc_date', e.target.value)} /></div>
        {!p.expense && !p.note && <div className="fld"><label htmlFor="due">{p.kind === 'quotation' ? L.validUntil : L.dueDate}</label><input id="due" type="date" value={h.due_date} onChange={(e) => setHead('due_date', e.target.value)} /></div>}
        {p.expense && <div className="fld"><label htmlFor="paid">{L.paidFrom} *</label><div className="qsel"><select id="paid" required value={h.paid_from} onChange={(e) => setHead('paid_from', e.target.value)}><option value="">—</option>{cash.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select>
          {p.canPost && <QuickAdd {...qa} title={L.newCashAcc} save={(d) => quickCash(p.cid, d)} onAdded={(o) => { setCash((c) => [...c, o]); setHead('paid_from', o.id); }} fields={[
            { name: 'kind', label: L.type, type: 'select', options: [{ value: 'petty', label: L.petty }, { value: 'bank', label: L.bankAccount }], defaultValue: 'petty' },
            { name: 'name', label: L.name, required: true }, { name: 'custodian', label: L.custodian }, { name: 'bank', label: L.bankName },
          ]} />}</div></div>}
        {p.note && <div className="fld"><label htmlFor="ap">{L.appliesTo}</label><select id="ap" value={h.applies_to} onChange={(e) => setHead('applies_to', e.target.value)}><option value="">—</option>{targets.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select></div>}
        <div className="fld"><label htmlFor="ref">{p.side === 'purchase' ? L.vendorRef : L.reference}</label><input id="ref" value={h.reference} onChange={(e) => setHead('reference', e.target.value)} /></div>
        {p.retention && <div className="fld"><label htmlFor="ret">{L.retentionPct}</label><input id="ret" type="number" step="0.01" min="0" max="100" inputMode="decimal" value={h.ret_pct} onChange={(e) => setHead('ret_pct', e.target.value)} /></div>}
      </div>

      {p.ipc && (
        <div className="card ipc">
          <div className="kv"><span>{L.contract}</span><b className="n">{fmt(project?.contract ?? 0)}</b></div>
          <div className="kv"><span>{L.prevCertified}</span><b className="n">{fmt(prev)}</b></div>
          <div className="fld"><label htmlFor="cum">{L.cumToDate}</label><input id="cum" type="number" step="0.01" inputMode="decimal" value={h.cum_to_date} onChange={(e) => setCum(e.target.value)} placeholder="0.00" /></div>
          <div className="kv"><span>{L.thisPeriod}</span><b className="n">{fmt(r2((Number(h.cum_to_date) || 0) - prev))}</b></div>
          {project?.contract ? <div className="kv"><span>{L.progress}</span><b className="n">{(((Number(h.cum_to_date) || 0) / project.contract) * 100).toFixed(1)}%</b></div> : null}
          <p className="note" style={{ gridColumn: '1/-1' }}>{L.ipcHint}</p>
        </div>
      )}

      <div className="dl">
        <div className={`drow dhead${p.side === 'purchase' ? ' cc' : ''}`}><span>{L.description}</span><span>{L.account}</span>{p.side === 'purchase' && <span>{L.costCode}</span>}<span>{L.qty}</span><span>{L.rate}</span><span>{L.vatPct}</span><span>{L.amount}</span><span /></div>
        {lines.map((l, i) => (
          <div className={`drow${p.side === 'purchase' ? ' cc' : ''}`} key={i}>
            <input className="dd" aria-label={L.description} value={l.description} onChange={(e) => setLine(i, 'description', e.target.value)} />
            <div className="qsel"><select aria-label={L.account} value={l.account_id} onChange={(e) => setLine(i, 'account_id', e.target.value)}><option value="">—</option>{accounts.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}</select>
              {p.canPost && p.groups.length > 0 && <QuickAdd {...qa} title={L.newAccount} save={(d) => quickAccount(p.cid, d)} onAdded={(o) => { setAccounts((a) => [...a, o].sort((x, y) => x.label.localeCompare(y.label))); setLine(i, 'account_id', o.id); }} fields={[
                { name: 'parent_id', label: L.under, type: 'select', required: true, options: p.groups.map((g) => ({ value: g.id, label: g.label })) },
                { name: 'name', label: L.name, required: true }, { name: 'name_ar', label: L.nameAr }, { name: 'code', label: L.code, dir: 'ltr', hint: L.codeAuto },
              ]} />}</div>
            {p.side === 'purchase' && <select aria-label={L.costCode} value={l.cost_code_id} onChange={(e) => setLine(i, 'cost_code_id', e.target.value)}><option value="">—</option>{p.costCodes.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select>}
            <input aria-label={L.qty} type="number" step="any" inputMode="decimal" value={l.qty} onChange={(e) => setLine(i, 'qty', e.target.value)} />
            <input aria-label={L.rate} type="number" step="any" inputMode="decimal" value={l.rate} onChange={(e) => setLine(i, 'rate', e.target.value)} />
            <select aria-label={L.vatPct} value={l.vat_rate} onChange={(e) => setLine(i, 'vat_rate', e.target.value)}>{[...new Set([String(p.vatRate), '5', '0'])].map((v) => <option key={v} value={v}>{v}%</option>)}</select>
            <span className="n amt">{fmt(calc[i].a)}</span>
            <button type="button" className="btn sm del" aria-label={L.del} disabled={lines.length <= 1} onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))}>×</button>
          </div>
        ))}
        <div className="tools">
          <button type="button" className="btn sm" onClick={() => setLines((ls) => [...ls, blank()])}>{L.addLine}</button>
          {p.ipc && <button type="button" className="btn sm" onClick={() => setLines((ls) => [...ls, { ...blank(), description: L.advanceRecovery, account_id: p.advanceAccount, rate: '' }])}>{L.addAdvanceRecovery}</button>}
        </div>
      </div>

      <div className="tot">
        <div><span>{L.subtotal}</span><b className="n">{fmt(sub)}</b></div>
        {ret > 0 && <div><span>{L.retention} ({h.ret_pct}%)</span><b className="n">−{fmt(ret)}</b></div>}
        {ret > 0 && <div><span>{L.taxable}</span><b className="n">{fmt(r2(sub - ret))}</b></div>}
        <div><span>{L.vat}</span><b className="n">{fmt(vat)}</b></div>
        {ret === 0 && <div><span>{L.total}</span><b className="n">{fmt(total)}</b></div>}
        <div className="big"><span>{p.expense ? L.paid : L.netDue}</span><b className="n">AED {fmt(net)}</b></div>
      </div>

      {(p.kind === 'quotation' || p.kind === 'proforma') && <p className="note">{L.noLedgerNote}</p>}
      <div className="fld"><label htmlFor="notes">{L.notes}</label><textarea id="notes" rows={2} value={h.notes} onChange={(e) => setHead('notes', e.target.value)} style={{ minHeight: 60, padding: 10 }} /></div>
      {err && <p className="err" role="alert">{err}</p>}
      <div className="tools">
        <button className="btn" type="submit" disabled={pending}>{pending ? '…' : L.saveDraft}</button>
        {p.canPost && <button className="btn y" type="button" disabled={pending || total <= 0} onClick={() => submit('post')}>{pending ? '…' : p.kind === 'ipc' ? L.saveAndCertify : p.kind === 'quotation' || p.kind === 'proforma' ? L.saveAndIssue : L.saveAndPost}</button>}
      </div>
    </form>
  );
}
