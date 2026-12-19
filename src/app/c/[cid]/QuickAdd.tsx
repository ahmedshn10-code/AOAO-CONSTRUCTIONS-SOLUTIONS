'use client';
import { useEffect, useRef, useState, useTransition } from 'react';
import { createPortal } from 'react-dom';
import type { QuickOpt } from '@/app/actions';

export type QField = {
  name: string; label: string; required?: boolean; type?: 'text' | 'number' | 'email' | 'select';
  options?: { value: string; label: string }[]; defaultValue?: string; hint?: string; dir?: 'ltr' | 'rtl';
};

/**
 * A small "+" button next to a list. It opens a short form in a dialog, saves the new record
 * through a server action, and hands the new option back so the list can select it at once.
 */
export default function QuickAdd({ title, fields, save, onAdded, saveLabel, cancelLabel, addLabel }: {
  title: string; fields: QField[]; save: (d: Record<string, string>) => Promise<{ error?: string; opt?: QuickOpt }>;
  onAdded: (o: QuickOpt) => void; saveLabel: string; cancelLabel: string; addLabel: string;
}) {
  const dlg = useRef<HTMLDialogElement>(null);
  const [err, setErr] = useState('');
  const [key, setKey] = useState(0);
  const [pending, start] = useTransition();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const open = () => { setErr(''); setKey((k) => k + 1); dlg.current?.showModal(); };
  const close = () => dlg.current?.close();

  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const fd = new FormData(e.currentTarget);
    const d = Object.fromEntries([...fd.entries()].map(([k, v]) => [k, String(v)]));
    setErr('');
    start(async () => {
      const r = await save(d);
      if (r.error || !r.opt) { setErr(r.error ?? 'Error'); return; }
      onAdded(r.opt);
      close();
    });
  };

  return (
    <>
      <button type="button" className="qadd" onClick={open} aria-label={`${addLabel}: ${title}`} title={title}>+</button>
      {mounted && createPortal(<dialog ref={dlg} className="qdlg" aria-label={title} onClick={(e) => { if (e.target === dlg.current) close(); }}>
        {/* Rendered on the page body, outside the document form, so the two forms never nest. */}
        <form key={key} className="form" onSubmit={submit}>
          <div className="qhead"><h2>{title}</h2><button type="button" className="btn sm" onClick={close} aria-label={cancelLabel}>×</button></div>
          <div className="cols">
            {fields.map((f) => (
              <div className="fld" key={f.name}>
                <label htmlFor={`qa-${f.name}`}>{f.label}{f.required ? ' *' : ''}</label>
                {f.type === 'select'
                  ? <select id={`qa-${f.name}`} name={f.name} defaultValue={f.defaultValue} required={f.required}>{f.options?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
                  : <input id={`qa-${f.name}`} name={f.name} type={f.type ?? 'text'} defaultValue={f.defaultValue} required={f.required} dir={f.dir}
                      step={f.type === 'number' ? 'any' : undefined} inputMode={f.type === 'number' ? 'decimal' : undefined} autoFocus={f === fields[0]} />}
                {f.hint && <small className="note">{f.hint}</small>}
              </div>
            ))}
          </div>
          {err && <p className="err" role="alert">{err}</p>}
          <div className="tools">
            <button className="btn y" type="submit" disabled={pending}>{pending ? '…' : saveLabel}</button>
            <button className="btn" type="button" onClick={close}>{cancelLabel}</button>
          </div>
        </form>
      </dialog>, document.body)}
    </>
  );
}
