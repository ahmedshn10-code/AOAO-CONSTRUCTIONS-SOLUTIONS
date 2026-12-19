'use client';
import { useState, useTransition } from 'react';
import QuickAdd from '../../QuickAdd';
import { useRouter } from 'next/navigation';
import { postJournal, quickAccount } from '@/app/actions';

type Opt = { id: string; label: string };
type Line = { account_id: string; debit: string; credit: string; project_id: string; contact_id: string };
const blank = (): Line => ({ account_id: '', debit: '', credit: '', project_id: '', contact_id: '' });
const fmt = (v: number) => v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function JournalForm(props: { cid: string; today: string; initialType: string; labels: Record<string, string>; accounts: Opt[]; groups: Opt[]; projects: Opt[]; contacts: Opt[] }) {
  const [accounts, setAccounts] = useState<Opt[]>(props.accounts);
  const L = props.labels;
  const router = useRouter();
  const [date, setDate] = useState(props.today);
  const [memo, setMemo] = useState('');
  const [type, setType] = useState(props.initialType);
  const [lines, setLines] = useState<Line[]>([blank(), blank()]);
  const [err, setErr] = useState('');
  const [pending, start] = useTransition();
  const dr = lines.reduce((s, l) => s + (Number(l.debit) || 0), 0);
  const cr = lines.reduce((s, l) => s + (Number(l.credit) || 0), 0);
  const ok = Math.abs(dr - cr) < 0.005 && dr > 0;
  const set = (i: number, k: keyof Line, v: string) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, [k]: v, ...(k === 'debit' && v ? { credit: '' } : k === 'credit' && v ? { debit: '' } : {}) } : l)));

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    start(async () => {
      const res = await postJournal(props.cid, {
        date, memo, type,
        lines: lines.filter((l) => l.account_id && (Number(l.debit) || Number(l.credit))).map((l) => ({
          account_id: l.account_id, debit: Number(l.debit) || 0, credit: Number(l.credit) || 0,
          project_id: l.project_id || undefined, contact_id: l.contact_id || undefined,
        })),
      });
      if (res.error) setErr(res.error);
      else router.push(`/c/${props.cid}/journals`);
    });
  };

  return (
    <form className="form" onSubmit={submit}>
      <div className="head"><h1>{L.newJournal}</h1></div>
      <div className="cols">
        <div className="fld"><label htmlFor="date">{L.date} *</label><input id="date" type="date" required value={date} onChange={(e) => setDate(e.target.value)} /></div>
        <div className="fld"><label htmlFor="type">{L.type}</label><select id="type" value={type} onChange={(e) => setType(e.target.value)}><option value="manual">{L.manual}</option><option value="opening">{L.opening}</option></select></div>
        <div className="fld" style={{ gridColumn: 'span 2' }}><label htmlFor="memo">{L.memo}</label><input id="memo" value={memo} onChange={(e) => setMemo(e.target.value)} /></div>
      </div>
      <div className="jl">
        <div className="jrow jhead"><span>{L.account}</span><span>{L.debit}</span><span>{L.credit}</span><span>{L.project}</span><span>{L.contact}</span><span /></div>
        {lines.map((l, i) => (
          <div className="jrow" key={i}>
            <div className="qsel ja"><select aria-label={L.account} value={l.account_id} onChange={(e) => set(i, 'account_id', e.target.value)}><option value="">—</option>{accounts.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}</select>
              <QuickAdd saveLabel={L.save} cancelLabel={L.cancel} addLabel={L.quickAdd} title={L.newAccount} save={(d) => quickAccount(props.cid, d)}
                onAdded={(o) => { setAccounts((a) => [...a, o].sort((x, y) => x.label.localeCompare(y.label))); set(i, 'account_id', o.id); }} fields={[
                  { name: 'parent_id', label: L.under, type: 'select', required: true, options: props.groups.map((g) => ({ value: g.id, label: g.label })) },
                  { name: 'name', label: L.name, required: true }, { name: 'name_ar', label: L.nameAr }, { name: 'code', label: L.code, dir: 'ltr', hint: L.codeAuto },
                ]} /></div>
            <input aria-label={L.debit} type="number" step="0.01" min="0" inputMode="decimal" value={l.debit} onChange={(e) => set(i, 'debit', e.target.value)} />
            <input aria-label={L.credit} type="number" step="0.01" min="0" inputMode="decimal" value={l.credit} onChange={(e) => set(i, 'credit', e.target.value)} />
            <select aria-label={L.project} value={l.project_id} onChange={(e) => set(i, 'project_id', e.target.value)}><option value="">—</option>{props.projects.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</select>
            <select aria-label={L.contact} value={l.contact_id} onChange={(e) => set(i, 'contact_id', e.target.value)}><option value="">—</option>{props.contacts.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select>
            <button type="button" className="btn sm del" aria-label={L.del} disabled={lines.length <= 2} onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))}>×</button>
          </div>
        ))}
        <div><button type="button" className="btn sm" onClick={() => setLines((ls) => [...ls, blank()])}>{L.addLine}</button></div>
      </div>
      <div className="jtot"><span>{L.debit} <b className="n">{fmt(dr)}</b></span><span>{L.credit} <b className="n">{fmt(cr)}</b></span><b className={ok ? 'pos' : 'neg'}>{ok ? L.balanced : `${L.difference} ${fmt(dr - cr)}`}</b></div>
      {err && <p className="err" role="alert">{err}</p>}
      <div className="tools"><button className="btn y" type="submit" disabled={!ok || pending}>{pending ? '…' : L.post}</button></div>
    </form>
  );
}
