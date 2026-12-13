import { ctx } from '@/lib/company';
import { addContact } from '@/app/actions';

export default async function Contacts({ params, searchParams }: { params: Promise<{ cid: string }>; searchParams: Promise<{ e?: string }> }) {
  const { cid } = await params;
  const { e } = await searchParams;
  const { sb, T, canPost } = await ctx(cid);
  const { data } = await sb.from('contacts').select('*').eq('company_id', cid).order('name');
  return (
    <>
      <div className="head"><h1>{T('contacts')}</h1></div>
      {e && <p className="err" role="alert">{e}</p>}
      {canPost && (
        <details className="card"><summary>+ {T('add')}</summary>
          <form className="cols" action={addContact.bind(null, cid)}>
            <div className="fld"><label htmlFor="kind">{T('kind')}</label><select id="kind" name="kind"><option value="customer">{T('customer')}</option><option value="subcontractor">{T('subcontractor')}</option><option value="supplier">{T('supplier')}</option></select></div>
            <div className="fld"><label htmlFor="name">{T('name')} *</label><input id="name" name="name" required /></div>
            <div className="fld"><label htmlFor="name_ar">{T('nameAr')}</label><input id="name_ar" name="name_ar" dir="rtl" /></div>
            <div className="fld"><label htmlFor="address">{T('address')}</label><input id="address" name="address" /></div>
            <div className="fld"><label htmlFor="trn">{T('trn')}</label><input id="trn" name="trn" inputMode="numeric" pattern="[0-9]{15}" /></div>
            <div className="fld"><label htmlFor="phone">{T('phone')}</label><input id="phone" name="phone" /></div>
            <div className="fld"><label htmlFor="email">{T('email')}</label><input id="email" name="email" type="email" /></div>
            <div className="fld"><label htmlFor="terms">{T('terms')}</label><input id="terms" name="terms" type="number" defaultValue={30} /></div>
            <button className="btn y" type="submit">{T('save')}</button>
          </form>
        </details>
      )}
      {data?.length ? (
        <div className="tw"><table>
          <thead><tr><th>{T('name')}</th><th>{T('kind')}</th><th>{T('trn')}</th><th>{T('phone')}</th><th>{T('email')}</th></tr></thead>
          <tbody>{data.map((c) => <tr key={c.id}><td><b>{c.name}</b>{c.name_ar && <div className="note" dir="rtl">{c.name_ar}</div>}{c.address && <div className="note">{c.address}</div>}</td><td><span className="tag">{T((c.vendor_type ?? c.kind) as 'customer')}</span></td><td>{c.trn}</td><td>{c.phone}</td><td>{c.email}</td></tr>)}</tbody>
        </table></div>
      ) : <div className="empty"><p>{T('none')}</p></div>}
    </>
  );
}
