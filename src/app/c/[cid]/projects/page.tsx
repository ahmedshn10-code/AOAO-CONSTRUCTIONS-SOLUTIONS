import { ctx } from '@/lib/company';
import { money } from '@/lib/i18n';
import { addProject, updateProject } from '@/app/actions';

export default async function Projects({ params, searchParams }: { params: Promise<{ cid: string }>; searchParams: Promise<{ e?: string }> }) {
  const { cid } = await params;
  const { e } = await searchParams;
  const { sb, T, canPost } = await ctx(cid);
  const [{ data }, { data: clients }] = await Promise.all([
    sb.from('projects').select('*, contacts(name)').eq('company_id', cid).order('code'),
    sb.from('contacts').select('id, name').eq('company_id', cid).eq('kind', 'customer').order('name'),
  ]);
  return (
    <>
      <div className="head"><h1>{T('projects')}</h1></div>
      {e && <p className="err" role="alert">{e}</p>}
      {canPost && (
        <details className="card"><summary>+ {T('add')}</summary>
          <form className="cols" action={addProject.bind(null, cid)}>
            <div className="fld"><label htmlFor="code">{T('code')} *</label><input id="code" name="code" required placeholder="P-101" /></div>
            <div className="fld"><label htmlFor="name">{T('name')} *</label><input id="name" name="name" required /></div>
            <div className="fld"><label htmlFor="client_id">{T('client')}</label><select id="client_id" name="client_id"><option value="">—</option>{(clients ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
            <div className="fld"><label htmlFor="contract">{T('contract')}</label><input id="contract" name="contract" type="number" step="0.01" /></div>
            <div className="fld"><label htmlFor="budget">{T('budget')}</label><input id="budget" name="budget" type="number" step="0.01" /></div>
            <div className="fld"><label htmlFor="progress">{T('progress')}</label><input id="progress" name="progress" type="number" min={0} max={100} defaultValue={0} /></div>
            <div className="fld"><label htmlFor="status">{T('status')}</label><select id="status" name="status"><option value="active">{T('active')}</option><option value="hold">{T('hold')}</option><option value="done">{T('done')}</option></select></div>
            <button className="btn y" type="submit">{T('save')}</button>
          </form>
        </details>
      )}
      {data?.length ? (
        <div className="tw"><table>
          <thead><tr><th>{T('code')}</th><th>{T('name')}</th><th>{T('client')}</th><th className="n">{T('contract')}</th><th className="n">{T('budget')}</th><th className="n">{T('progress')}</th><th>{T('status')}</th>{canPost && <th />}</tr></thead>
          <tbody>{data.map((p) => <tr key={p.id}><td><b>{p.code}</b></td><td>{p.name}</td><td>{(p.contacts as { name: string } | null)?.name}</td><td className="n">{money(p.contract_value)}</td><td className="n">{money(p.budget)}</td><td className="n">{Number(p.progress)}%</td><td><span className={`tag${p.status === 'active' ? ' y' : p.status === 'done' ? ' g' : ''}`}>{T(p.status as 'active')}</span></td>
            {canPost && <td><details className="sw"><summary className="btn sm">{T('edit')}</summary>
              <form className="swl form" action={updateProject.bind(null, cid, p.id)} style={{ padding: 12, minWidth: 260 }}>
                <div className="fld"><label htmlFor={`c${p.id}`}>{T('contract')}</label><input id={`c${p.id}`} name="contract" type="number" step="0.01" defaultValue={Number(p.contract_value)} /></div>
                <div className="fld"><label htmlFor={`b${p.id}`}>{T('budget')}</label><input id={`b${p.id}`} name="budget" type="number" step="0.01" defaultValue={Number(p.budget)} /></div>
                <div className="fld"><label htmlFor={`p${p.id}`}>{T('progress')}</label><input id={`p${p.id}`} name="progress" type="number" min={0} max={100} defaultValue={Number(p.progress)} /></div>
                <div className="fld"><label htmlFor={`s${p.id}`}>{T('status')}</label><select id={`s${p.id}`} name="status" defaultValue={p.status}><option value="active">{T('active')}</option><option value="hold">{T('hold')}</option><option value="done">{T('done')}</option></select></div>
                <button className="btn y" type="submit">{T('save')}</button>
              </form></details></td>}
          </tr>)}</tbody>
        </table></div>
      ) : <div className="empty"><p>{T('none')}</p></div>}
    </>
  );
}
