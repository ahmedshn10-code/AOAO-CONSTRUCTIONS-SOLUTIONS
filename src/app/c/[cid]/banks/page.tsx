import { ctx, today } from '@/lib/company';
import { money } from '@/lib/i18n';
import { addBank } from '@/app/actions';

export default async function Banks({ params, searchParams }: { params: Promise<{ cid: string }>; searchParams: Promise<{ e?: string }> }) {
  const { cid } = await params;
  const { e } = await searchParams;
  const { sb, T, canPost } = await ctx(cid);
  const [{ data }, { data: tb }] = await Promise.all([
    sb.from('bank_accounts').select('*, accounts(code)').eq('company_id', cid).order('created_at'),
    sb.rpc('trial_balance', { p_company: cid, p_to: today() }),
  ]);
  const bal = new Map(((tb ?? []) as { account_id: string; debit: number; credit: number }[]).map((r) => [r.account_id, Number(r.debit) - Number(r.credit)]));
  return (
    <>
      <div className="head"><h1>{T('banks')}</h1></div>
      {e && <p className="err" role="alert">{e}</p>}
      {canPost && (
        <details className="card" open={!data?.length}><summary>+ {T('add')}</summary>
          <form className="cols" action={addBank.bind(null, cid)}>
            <div className="fld"><label htmlFor="name">{T('name')} *</label><input id="name" name="name" required placeholder="Emirates NBD current" /></div>
            <div className="fld"><label htmlFor="bank">{T('bankName')}</label><input id="bank" name="bank" /></div>
            <div className="fld"><label htmlFor="iban">{T('iban')}</label><input id="iban" name="iban" /></div>
            <button className="btn y" type="submit">{T('save')}</button>
          </form>
        </details>
      )}
      {data?.length ? (
        <div className="tw"><table>
          <thead><tr><th>{T('name')}</th><th>{T('bankName')}</th><th>{T('iban')}</th><th>{T('ledgerAcc')}</th><th className="n">{T('balance')}</th></tr></thead>
          <tbody>{data.map((b) => <tr key={b.id}><td><b>{b.name}</b></td><td>{b.bank_name}</td><td>{b.iban}</td><td>{(b.accounts as { code: string } | null)?.code}</td><td className="n"><b>{money(bal.get(b.account_id) ?? 0)}</b></td></tr>)}</tbody>
        </table></div>
      ) : <div className="empty"><p>{T('none')}</p></div>}
    </>
  );
}
