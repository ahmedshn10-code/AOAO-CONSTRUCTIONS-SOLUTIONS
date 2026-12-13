import Link from 'next/link';
import { ctx, today } from '@/lib/company';
import { money } from '@/lib/i18n';
import { saveAccount } from '@/app/actions';

type A = { id: string; code: string; name: string; name_ar: string | null; type: string; system_key: string | null; parent_id: string | null; is_group: boolean; is_active: boolean };
const TYPES = ['asset', 'liability', 'equity', 'income', 'expense'] as const;

/** The chart of accounts as a tree: groups total the accounts under them. */
export default async function Accounts({ params, searchParams }: { params: Promise<{ cid: string }>; searchParams: Promise<{ e?: string; type?: string; q?: string }> }) {
  const { cid } = await params;
  const sp = await searchParams;
  const { sb, T, lang, canPost } = await ctx(cid);
  const [{ data: accs }, { data: tb }] = await Promise.all([
    sb.from('accounts').select('id, code, name, name_ar, type, system_key, parent_id, is_group, is_active').eq('company_id', cid).order('code'),
    sb.rpc('trial_balance', { p_company: cid, p_to: today() }),
  ]);
  const all = (accs ?? []) as A[];
  const own = new Map(((tb ?? []) as { account_id: string; debit: number; credit: number }[]).map((r) => [r.account_id, Number(r.debit) - Number(r.credit)]));
  const kids = new Map<string | null, A[]>();
  for (const a of all) { const k = a.parent_id; kids.set(k, [...(kids.get(k) ?? []), a]); }
  for (const list of kids.values()) list.sort((x, y) => x.code.localeCompare(y.code, undefined, { numeric: true }));
  const total = (a: A): number => (own.get(a.id) ?? 0) + (kids.get(a.id) ?? []).reduce((s, c) => s + total(c), 0);
  const nat = (type: string, v: number) => (type === 'asset' || type === 'expense' ? v : -v);
  const nm = (a: A) => (lang === 'ar' ? a.name_ar || a.name : a.name);
  const nextCode = (g: A) => {
    const nums = (kids.get(g.id) ?? []).map((c) => Number(c.code)).filter((n) => Number.isFinite(n) && n >= 100);
    return nums.length ? String(Math.max(...nums) + 10) : '';
  };
  const type = TYPES.includes(sp.type as (typeof TYPES)[number]) ? sp.type : '';
  const q = (sp.q ?? '').trim().toLowerCase();
  const match = (a: A): boolean => !q || [a.code, a.name, a.name_ar].some((v) => v?.toLowerCase().includes(q)) || (kids.get(a.id) ?? []).some(match);

  const rows: { a: A; depth: number }[] = [];
  const walk = (list: A[], depth: number) => { for (const a of list) { if (match(a)) { rows.push({ a, depth }); walk(kids.get(a.id) ?? [], depth + 1); } } };
  walk((kids.get(null) ?? []).filter((a) => !type || a.type === type).sort((x, y) => TYPES.indexOf(x.type as 'asset') - TYPES.indexOf(y.type as 'asset') || x.code.localeCompare(y.code, undefined, { numeric: true })), 0);

  return (
    <>
      <div className="head"><h1>{T('accounts')}</h1></div>
      {sp.e && <p className="err" role="alert">{sp.e}</p>}
      <form className="tools" method="get">
        <Link className={`btn sm${!type ? ' y' : ''}`} href={`/c/${cid}/accounts`}>{T('all')}</Link>
        {TYPES.map((t) => <Link key={t} className={`btn sm${type === t ? ' y' : ''}`} href={`/c/${cid}/accounts?type=${t}`}>{T(t)}</Link>)}
        <input className="inp" style={{ maxWidth: 240, minHeight: 34 }} name="q" defaultValue={sp.q} placeholder={T('search')} aria-label={T('search')} />
        {type && <input type="hidden" name="type" value={type} />}
      </form>
      <div className="tw"><table className="coa">
        <thead><tr><th>{T('code')}</th><th>{T('name')}</th><th className="n">{T('balance')}</th>{canPost && <th />}</tr></thead>
        <tbody>{rows.map(({ a, depth }) => {
          const v = nat(a.type, total(a));
          return (
            <tr key={a.id} className={`${a.is_group ? 'grp' : ''}${a.is_active ? '' : ' off'}`}>
              <td className="n" style={{ textAlign: 'start' }}>{a.code}</td>
              <td style={{ paddingInlineStart: 12 + depth * 22 }}>
                {a.is_group ? <b>{nm(a)}</b> : <Link href={`/c/${cid}/reports/ledger?account=${a.id}`}>{nm(a)}</Link>}
                {a.system_key && <span className="tag">{T('system')}</span>}
                {!a.is_active && <span className="tag">{T('inactive')}</span>}
                {lang === 'ar' && a.name_ar && <span className="note"> · {a.name}</span>}
              </td>
              <td className={`n${v < 0 ? ' neg' : ''}`}>{a.is_group ? <b>{money(v)}</b> : v ? money(v) : ''}</td>
              {canPost && (
                <td className="acts">
                  {a.is_group && (
                    <details className="sw"><summary className="btn sm">+ {T('addHere')}</summary>
                      <form className="swl form" action={saveAccount.bind(null, cid)} style={{ padding: 12, minWidth: 280 }}>
                        <input type="hidden" name="parent_id" value={a.id} />
                        <p className="note">{T('under')}: <b>{a.code} {nm(a)}</b></p>
                        <div className="fld"><label htmlFor={`c${a.id}`}>{T('code')} *</label><input id={`c${a.id}`} name="code" required defaultValue={nextCode(a)} /></div>
                        <div className="fld"><label htmlFor={`n${a.id}`}>{T('name')} *</label><input id={`n${a.id}`} name="name" required /></div>
                        <div className="fld"><label htmlFor={`a${a.id}`}>{T('nameAr')}</label><input id={`a${a.id}`} name="name_ar" dir="rtl" /></div>
                        <label className="chk"><input type="checkbox" name="is_group" /> {T('isGroup')}</label>
                        <button className="btn y" type="submit">{T('save')}</button>
                      </form>
                    </details>
                  )}
                  <details className="sw"><summary className="btn sm">{T('edit')}</summary>
                    <form className="swl form" action={saveAccount.bind(null, cid)} style={{ padding: 12, minWidth: 280 }}>
                      <input type="hidden" name="id" value={a.id} />
                      <div className="fld"><label htmlFor={`en${a.id}`}>{T('name')}</label><input id={`en${a.id}`} name="name" required defaultValue={a.name} /></div>
                      <div className="fld"><label htmlFor={`ea${a.id}`}>{T('nameAr')}</label><input id={`ea${a.id}`} name="name_ar" dir="rtl" defaultValue={a.name_ar ?? ''} /></div>
                      {!a.system_key && !a.is_group && <label className="chk"><input type="checkbox" name="is_active" defaultChecked={a.is_active} /> {T('activeAcc')}</label>}
                      {(a.system_key || a.is_group) && <input type="hidden" name="is_active" value="on" />}
                      <button className="btn y" type="submit">{T('save')}</button>
                    </form>
                  </details>
                </td>
              )}
            </tr>
          );
        })}</tbody>
      </table></div>
      <p className="note">{T('coaHint')}</p>
    </>
  );
}
