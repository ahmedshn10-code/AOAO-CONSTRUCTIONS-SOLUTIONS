import { ctx, today } from '@/lib/company';
import { money } from '@/lib/i18n';
import { addAccount } from '@/app/actions';

export default async function Accounts({ params, searchParams }: { params: Promise<{ cid: string }>; searchParams: Promise<{ e?: string }> }) {
  const { cid } = await params;
  const { e } = await searchParams;
  const { sb, T, lang, canPost } = await ctx(cid);
  const [{ data: accs }, { data: tb }] = await Promise.all([
    sb.from('accounts').select('id, code, name, name_ar, type, system_key, parent_id').eq('company_id', cid).order('code'),
    sb.rpc('trial_balance', { p_company: cid, p_to: today() }),
  ]);
  const bal = new Map(((tb ?? []) as { account_id: string; debit: number; credit: number }[]).map((r) => [r.account_id, Number(r.debit) - Number(r.credit)]));
  const nat = (type: string, v: number) => (type === 'asset' || type === 'expense' ? v : -v);
  return (
    <>
      <div className="head"><h1>{T('accounts')}</h1></div>
      {e && <p className="err" role="alert">{e}</p>}
      {canPost && (
        <details className="card"><summary>+ {T('add')}</summary>
          <form className="cols" action={addAccount.bind(null, cid)}>
            <div className="fld"><label htmlFor="code">{T('code')} *</label><input id="code" name="code" required /></div>
            <div className="fld"><label htmlFor="name">{T('name')} *</label><input id="name" name="name" required /></div>
            <div className="fld"><label htmlFor="name_ar">{T('nameAr')}</label><input id="name_ar" name="name_ar" dir="rtl" /></div>
            <div className="fld"><label htmlFor="type">{T('type')}</label><select id="type" name="type">{(['asset', 'liability', 'equity', 'income', 'expense'] as const).map((x) => <option key={x} value={x}>{T(x)}</option>)}</select></div>
            <button className="btn y" type="submit">{T('save')}</button>
          </form>
        </details>
      )}
      <div className="tw"><table>
        <thead><tr><th>{T('code')}</th><th>{T('name')}</th><th>{T('type')}</th><th /><th className="n">{T('balance')}</th></tr></thead>
        <tbody>{(accs ?? []).map((a) => (
          <tr key={a.id}><td className="n" style={{ textAlign: 'start' }}>{a.code}</td><td>{a.parent_id ? '↳ ' : ''}<b>{lang === 'ar' ? a.name_ar || a.name : a.name}</b></td><td>{T(a.type as 'asset')}</td><td>{a.system_key && <span className="tag">{T('system')}</span>}</td><td className="n">{money(nat(a.type, bal.get(a.id) ?? 0))}</td></tr>
        ))}</tbody>
      </table></div>
    </>
  );
}
