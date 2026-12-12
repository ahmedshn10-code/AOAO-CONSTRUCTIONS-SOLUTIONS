import Link from 'next/link';
import { ctx, today } from '@/lib/company';
import { money } from '@/lib/i18n';
import { addBank, postTransfer } from '@/app/actions';

export default async function Banks({ params, searchParams }: { params: Promise<{ cid: string }>; searchParams: Promise<{ e?: string; ok?: string }> }) {
  const { cid } = await params;
  const sp = await searchParams;
  const { sb, T, canPost } = await ctx(cid);
  const [{ data }, { data: tb }] = await Promise.all([
    sb.from('bank_accounts').select('*, accounts(code)').eq('company_id', cid).order('kind').order('created_at'),
    sb.rpc('trial_balance', { p_company: cid, p_to: today() }),
  ]);
  const bal = new Map(((tb ?? []) as { account_id: string; debit: number; credit: number }[]).map((r) => [r.account_id, Number(r.debit) - Number(r.credit)]));
  const rows = data ?? [];
  const total = (k: string) => rows.filter((b) => b.kind === k).reduce((s, b) => s + (bal.get(b.account_id) ?? 0), 0);
  return (
    <>
      <div className="head"><h1>{T('banks')}</h1></div>
      {sp.e && <p className="err" role="alert">{sp.e}</p>}
      {sp.ok && <p className="ok" role="status">{T('saved')}</p>}
      <div className="kpis">
        <div className="kpi hl"><span>{T('bankTotal')}</span><b>AED {money(total('bank'))}</b></div>
        <div className="kpi"><span>{T('pettyTotal')}</span><b>AED {money(total('petty'))}</b></div>
      </div>
      {canPost && (
        <details className="card" open={!rows.length}><summary>+ {T('addBankOrPetty')}</summary>
          <form className="cols" action={addBank.bind(null, cid)}>
            <div className="fld"><label htmlFor="kind">{T('type')}</label><select id="kind" name="kind"><option value="bank">{T('bankAccount')}</option><option value="petty">{T('petty')}</option></select></div>
            <div className="fld"><label htmlFor="name">{T('name')} *</label><input id="name" name="name" required placeholder="Emirates NBD current / Site A petty cash" /></div>
            <div className="fld"><label htmlFor="bank">{T('bankName')}</label><input id="bank" name="bank" /></div>
            <div className="fld"><label htmlFor="iban">{T('iban')}</label><input id="iban" name="iban" /></div>
            <div className="fld"><label htmlFor="custodian">{T('custodian')}</label><input id="custodian" name="custodian" /></div>
            <button className="btn y" type="submit">{T('save')}</button>
          </form>
        </details>
      )}
      {canPost && rows.length > 1 && (
        <details className="card"><summary>{T('transferMoney')}</summary>
          <form className="cols" action={postTransfer.bind(null, cid)}>
            <div className="fld"><label htmlFor="from">{T('from')}</label><select id="from" name="from" required>{rows.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></div>
            <div className="fld"><label htmlFor="to">{T('to')}</label><select id="to" name="to" required defaultValue={rows.find((b) => b.kind === 'petty')?.id}>{rows.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></div>
            <div className="fld"><label htmlFor="amount">{T('amount')}</label><input id="amount" name="amount" type="number" step="0.01" min="0.01" required inputMode="decimal" /></div>
            <div className="fld"><label htmlFor="date">{T('date')}</label><input id="date" name="date" type="date" defaultValue={today()} required /></div>
            <div className="fld"><label htmlFor="memo">{T('memo')}</label><input id="memo" name="memo" placeholder={T('pettyTopUp')} /></div>
            <button className="btn y" type="submit">{T('post')}</button>
          </form>
        </details>
      )}
      {rows.length ? (
        <div className="tw"><table>
          <thead><tr><th>{T('name')}</th><th>{T('type')}</th><th>{T('bankName')} / {T('custodian')}</th><th>{T('iban')}</th><th>{T('ledgerAcc')}</th><th className="n">{T('balance')}</th></tr></thead>
          <tbody>{rows.map((b) => {
            const v = bal.get(b.account_id) ?? 0;
            return (
              <tr key={b.id}><td><b>{b.name}</b></td><td><span className={`tag${b.kind === 'petty' ? ' y' : ''}`}>{b.kind === 'petty' ? T('petty') : T('bankAccount')}</span></td>
                <td>{b.kind === 'petty' ? b.custodian : b.bank_name}</td><td>{b.iban}</td>
                <td><Link href={`/c/${cid}/reports/ledger?account=${b.account_id}`}>{(b.accounts as { code: string } | null)?.code}</Link></td>
                <td className={`n${v < 0 ? ' neg' : ''}`}><b>{money(v)}</b></td></tr>
            );
          })}</tbody>
        </table></div>
      ) : <div className="empty"><p>{T('none')}</p></div>}
      <p className="note">{T('pettyHint')}</p>
    </>
  );
}
