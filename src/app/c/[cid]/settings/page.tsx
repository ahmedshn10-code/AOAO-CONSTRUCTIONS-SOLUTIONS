import { ctx } from '@/lib/company';
import Link from 'next/link';
import { cancelInvite, invite, removeMember, saveCompany, saveTemplate, setRole } from '@/app/actions';
import LogoInput from './LogoInput';

const ROLES = ['owner', 'accountant', 'engineer', 'viewer'] as const;

export default async function Settings({ params, searchParams }: { params: Promise<{ cid: string }>; searchParams: Promise<{ e?: string; ok?: string }> }) {
  const { cid } = await params;
  const sp = await searchParams;
  const { sb, T, company: c, isOwner, user } = await ctx(cid);
  const [{ data: people }, { data: invites }] = await Promise.all([
    sb.rpc('company_people', { p_company: cid }),
    isOwner ? sb.from('invitations').select('id, email, role, created_at').eq('company_id', cid).order('created_at') : Promise.resolve({ data: [] }),
  ]);
  const ro = !isOwner;
  type P = { user_id: string; full_name: string | null; email: string; role: string; joined: string };
  return (
    <>
      <div className="head"><h1>{T('settings')}</h1></div>
      {sp.e && <p className="err" role="alert">{sp.e}</p>}
      {sp.ok === '1' && <p className="ok" role="status">{T('saved')}</p>}
      {sp.ok === '2' && <p className="ok" role="status">{T('invited')}</p>}
      {ro && <p className="note">{T('ownerOnly')}</p>}

      <section className="card">
        <h2>{T('companyInfo')}</h2>
        <form className="form" action={saveCompany.bind(null, cid)}>
          <fieldset disabled={ro} className="cols" style={{ border: 0, padding: 0, margin: 0 }}>
            <div className="fld"><label htmlFor="name">{T('coName')} *</label><input id="name" name="name" required defaultValue={c.name} /></div>
            <div className="fld"><label htmlFor="name_ar">{T('coNameAr')}</label><input id="name_ar" name="name_ar" dir="rtl" defaultValue={c.name_ar ?? ''} /></div>
            <div className="fld"><label htmlFor="trn">{T('trn')}</label><input id="trn" name="trn" inputMode="numeric" pattern="[0-9]{15}" defaultValue={c.trn ?? ''} /></div>
            <div className="fld"><label htmlFor="phone">{T('phone')}</label><input id="phone" name="phone" defaultValue={c.phone ?? ''} /></div>
            <div className="fld"><label htmlFor="email">{T('email')}</label><input id="email" name="email" type="email" defaultValue={c.email ?? ''} /></div>
            <div className="fld"><label htmlFor="address">{T('address')}</label><input id="address" name="address" defaultValue={c.address ?? ''} /></div>
            <div className="fld"><label htmlFor="address_ar">{T('addressAr')}</label><input id="address_ar" name="address_ar" dir="rtl" defaultValue={c.address_ar ?? ''} /></div>
          </fieldset>
          <h2 style={{ marginTop: 8 }}>{T('accountingRules')}</h2>
          <fieldset disabled={ro} className="cols" style={{ border: 0, padding: 0, margin: 0 }}>
            <div className="fld"><label htmlFor="vat_rate">{T('vatRate')}</label><input id="vat_rate" name="vat_rate" type="number" step="0.01" min="0" max="100" defaultValue={Number(c.vat_rate)} /></div>
            <div className="fld"><label htmlFor="approval_limit">{T('approvalLimit')}</label><input id="approval_limit" name="approval_limit" type="number" step="0.01" min="0" defaultValue={Number(c.approval_limit)} /></div>
            <div className="fld"><label htmlFor="lock_date">{T('lockDate')}</label><input id="lock_date" name="lock_date" type="date" defaultValue={c.lock_date ?? ''} /></div>
          </fieldset>
          <p className="note">{T('approvalHint')} {T('lockHint')}</p>
          <h2 style={{ marginTop: 8 }}>{T('onDocuments')}</h2>
          <fieldset disabled={ro} className="form" style={{ border: 0, padding: 0, margin: 0 }}>
            <div className="fld"><label htmlFor="bank_details">{T('bankDetails')}</label><textarea id="bank_details" name="bank_details" rows={3} defaultValue={c.bank_details ?? ''} style={{ minHeight: 70, padding: 10 }} /></div>
            <div className="fld"><label htmlFor="invoice_terms">{T('invoiceTerms')}</label><textarea id="invoice_terms" name="invoice_terms" rows={2} defaultValue={c.invoice_terms ?? ''} style={{ minHeight: 60, padding: 10 }} /></div>
          </fieldset>
          {!ro && <div className="tools"><button className="btn y" type="submit">{T('save')}</button></div>}
        </form>
      </section>

      <section className="card" id="template">
        <div className="head"><h2>{T('invoiceTemplate')}</h2>
          <div className="tools"><Link className="btn" href={`/print/${cid}/sample`} target="_blank">{T('previewTemplate')}</Link></div></div>
        <form className="form" action={saveTemplate.bind(null, cid)}>
          <LogoInput initial={c.logo_data} disabled={ro} L={{ logo: T('logo'), remove: T('remove'), tooBig: T('logoTooBig') }} />
          <fieldset disabled={ro} className="form" style={{ border: 0, padding: 0, margin: 0 }}>
            <div className="fld"><span className="lbl">{T('tplStyle')}</span>
              <div className="styles">
                {(['classic', 'modern', 'minimal'] as const).map((st) => (
                  <label key={st} className={`sty ${st}`}>
                    <input type="radio" name="tpl_style" value={st} defaultChecked={c.tpl_style === st} />
                    <span className="mini" style={{ ['--c' as string]: c.tpl_color }}><i /><i /><i /><i /></span>
                    <b>{T(`tpl_${st}`)}</b>
                  </label>
                ))}
              </div>
            </div>
            <div className="cols">
              <div className="fld"><label htmlFor="tpl_color">{T('tplColor')}</label><input id="tpl_color" name="tpl_color" type="color" defaultValue={c.tpl_color} style={{ padding: 4, height: 46 }} /></div>
              <div className="fld"><label htmlFor="tpl_lang">{T('tplLang')}</label><select id="tpl_lang" name="tpl_lang" defaultValue={c.tpl_lang}><option value="both">{T('langBoth')}</option><option value="ar">العربية</option><option value="en">English</option></select></div>
              <label className="chk"><input type="checkbox" name="tpl_show_sign" defaultChecked={c.tpl_show_sign} /> {T('tplSign')}</label>
            </div>
            <div className="fld"><label htmlFor="tpl_footer">{T('tplFooter')}</label><textarea id="tpl_footer" name="tpl_footer" rows={2} defaultValue={c.tpl_footer ?? ''} style={{ minHeight: 56, padding: 10 }} /></div>
          </fieldset>
          <p className="note">{T('tplHint')}</p>
          {!ro && <div className="tools"><button className="btn y" type="submit">{T('save')}</button></div>}
        </form>
      </section>

      <section className="card">
        <h2>{T('team')}</h2>
        <div className="tw"><table>
          <thead><tr><th>{T('name')}</th><th>{T('email')}</th><th>{T('role')}</th><th /></tr></thead>
          <tbody>{((people ?? []) as P[]).map((p) => (
            <tr key={p.user_id}>
              <td><b>{p.full_name}</b>{p.user_id === user.id && <span className="note"> ({T('you')})</span>}</td>
              <td>{p.email}</td>
              <td>{isOwner ? (
                <form className="tools" action={setRole.bind(null, cid, p.user_id)}>
                  <select className="inp" style={{ minHeight: 34, width: 'auto' }} name="role" defaultValue={p.role} aria-label={T('role')}>{ROLES.map((r) => <option key={r} value={r}>{T(r)}</option>)}</select>
                  <button className="btn sm" type="submit">{T('save')}</button>
                </form>
              ) : <span className="tag">{T(p.role as 'owner')}</span>}</td>
              <td>{isOwner && p.user_id !== user.id && <form action={removeMember.bind(null, cid, p.user_id)}><button className="btn sm del" type="submit">{T('remove')}</button></form>}</td>
            </tr>
          ))}</tbody>
        </table></div>
        {isOwner && (
          <>
            <form className="cols" action={invite.bind(null, cid)} style={{ marginTop: 14 }}>
              <div className="fld"><label htmlFor="inv_email">{T('inviteEmail')}</label><input id="inv_email" name="email" type="email" required /></div>
              <div className="fld"><label htmlFor="inv_role">{T('role')}</label><select id="inv_role" name="role" defaultValue="accountant">{ROLES.map((r) => <option key={r} value={r}>{T(r)}</option>)}</select></div>
              <button className="btn y" type="submit">{T('invite')}</button>
            </form>
            <p className="note" style={{ marginTop: 8 }}>{T('inviteHint')}</p>
            {invites && invites.length > 0 && (
              <div className="tw" style={{ marginTop: 10 }}><table>
                <thead><tr><th>{T('pendingInvites')}</th><th>{T('role')}</th><th /></tr></thead>
                <tbody>{invites.map((i) => <tr key={i.id}><td>{i.email}</td><td><span className="tag">{T(i.role as 'owner')}</span></td><td><form action={cancelInvite.bind(null, cid, i.id)}><button className="btn sm del" type="submit">{T('cancel')}</button></form></td></tr>)}</tbody>
              </table></div>
            )}
          </>
        )}
        <div className="roles">
          <div><b>{T('owner')}</b><span>{T('roleOwner')}</span></div>
          <div><b>{T('accountant')}</b><span>{T('roleAccountant')}</span></div>
          <div><b>{T('engineer')}</b><span>{T('roleEngineer')}</span></div>
          <div><b>{T('viewer')}</b><span>{T('roleViewer')}</span></div>
        </div>
      </section>
    </>
  );
}
