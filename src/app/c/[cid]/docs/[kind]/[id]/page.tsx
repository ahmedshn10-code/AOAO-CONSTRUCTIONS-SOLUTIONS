import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ctx } from '@/lib/company';
import { money } from '@/lib/i18n';
import { KIND_LABEL, convertTargets, hasRetention, inLedger, isIpc, isKind, kindLabel, payable, sideOf, type Kind } from '@/lib/docs';
import { convertDoc, deleteDoc, postDoc, setDocStage, submitDoc, unpostDoc } from '@/app/actions';

type DLine = { sort: number; description: string | null; qty: number; rate: number; vat_rate: number; amount: number; vat: number; accounts: { code: string; name: string; name_ar: string | null } | null; cost_codes: { code: string } | null };

export default async function ViewDoc({ params, searchParams }: { params: Promise<{ cid: string; kind: string; id: string }>; searchParams: Promise<{ e?: string }> }) {
  const { cid, kind, id } = await params;
  if (!isKind(kind) || !/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { e } = await searchParams;
  const { sb, T, lang, canPost, company, user } = await ctx(cid);
  const { data: d } = await sb.from('docs')
    .select('*, contacts(name, trn, phone, email), projects(code, name, contract_value), bank_accounts(name), doc_lines(sort, description, qty, rate, vat_rate, amount, vat, accounts(code, name, name_ar), cost_codes(code))')
    .eq('id', id).eq('company_id', cid).maybeSingle();
  if (!d || d.kind !== kind) notFound();
  const [{ data: allocs }, { data: notes }, { data: je }, { data: due }, { data: applied }, { data: source }, { data: made }] = await Promise.all([
    sb.from('allocations').select('amount, payments(id, number, pay_date, kind)').eq('doc_id', id),
    sb.from('docs').select('id, kind, number, doc_date, total, status').eq('applies_to', id),
    sb.from('journal_entries').select('number, journal_lines(debit, credit, accounts(code, name, name_ar))').eq('company_id', cid).eq('source_type', 'doc').eq('source_id', id).maybeSingle(),
    payable(kind) && d.status === 'posted' ? sb.rpc('doc_due', { p_doc: id }) : Promise.resolve({ data: null }),
    d.applies_to ? sb.from('docs').select('id, kind, number').eq('id', d.applies_to).maybeSingle() : Promise.resolve({ data: null }),
    d.source_id ? sb.from('docs').select('id, kind, number').eq('id', d.source_id).maybeSingle() : Promise.resolve({ data: null }),
    sb.from('docs').select('id, kind, number, status').eq('source_id', id).order('created_at'),
  ]);
  const ledger = inLedger(kind);
  const madeKinds = new Set((made ?? []).map((m) => m.kind));
  const targets = convertTargets(kind).filter((t) => !madeKinds.has(t));
  const postLabel = kind === 'ipc' ? T('certify') : ledger ? T('post') : T('issue');
  const unpostLabel = kind === 'ipc' ? T('uncertify') : ledger ? T('unpost') : T('unissue');
  const postedLabel = kind === 'ipc' ? T('certifiedSt') : ledger ? T('posted') : T('issued');
  const lines = ((d.doc_lines ?? []) as unknown as DLine[]).sort((a, b) => a.sort - b.sort);
  const ct = d.contacts as { name: string; trn: string | null; phone: string | null; email: string | null } | null;
  const pj = d.projects as { code: string; name: string; contract_value: number } | null;
  const lab = KIND_LABEL[kind];
  const mine = d.created_by === user.id;
  const nm = (x: { name: string; name_ar: string | null }) => (lang === 'ar' ? x.name_ar || x.name : x.name);
  const statusTag = d.status === 'posted' ? <><span className="tag g">{postedLabel}</span>{kind === 'quotation' && d.stage ? <span className={`tag${d.stage === 'accepted' ? ' g' : d.stage === 'rejected' ? ' o' : ' y'}`}>{T(`st_${d.stage}` as 'st_sent')}</span> : null}</> : d.status === 'submitted' ? <span className="tag y">{T('submitted')}</span> : <span className="tag">{T('draft')}</span>;
  const base = `/c/${cid}/docs/${kind}`;
  return (
    <>
      <div className="head noprint">
        <div><Link href={base} className="note">← {kindLabel(kind, lang, true)}</Link><h1>{d.number} {statusTag}</h1></div>
        <div className="tools">
          {d.status !== 'posted' && (canPost || mine) && <Link className="btn" href={`${base}/${id}/edit`}>{T('edit')}</Link>}
          {d.status === 'draft' && !canPost && mine && <form action={submitDoc.bind(null, cid, kind, id)}><button className="btn y" type="submit">{T('submitForApproval')}</button></form>}
          {d.status !== 'posted' && canPost && <form action={postDoc.bind(null, cid, kind, id)}><button className="btn y" type="submit">{postLabel}</button></form>}
          {d.status === 'posted' && canPost && <form action={unpostDoc.bind(null, cid, kind, id)}><button className="btn" type="submit">{unpostLabel}</button></form>}
          {d.status === 'posted' && canPost && d.stage !== 'rejected' && targets.map((t: Kind) => (
            <form key={t} action={convertDoc.bind(null, cid, kind, id, t as 'invoice' | 'proforma')}><button className="btn y" type="submit">{T(`convertTo_${t}` as 'convertTo_invoice')}</button></form>
          ))}
          {kind === 'quotation' && d.status === 'posted' && canPost && (['sent', 'accepted', 'rejected'] as const).filter((s) => s !== d.stage).map((s) => (
            <form key={s} action={setDocStage.bind(null, cid, id, s)}><button className="btn sm" type="submit">{T(s === 'sent' ? 'markSent' : s === 'accepted' ? 'markAccepted' : 'markRejected')}</button></form>
          ))}
          {d.status === 'posted' && payable(kind) && canPost && Number(due ?? 0) > 0 && <Link className="btn y" href={`/c/${cid}/payments/${sideOf(kind) === 'sales' ? 'receipt' : 'payment'}/new?contact=${d.contact_id}&doc=${id}`}>{sideOf(kind) === 'sales' ? T('recordReceipt') : T('recordPayment')}</Link>}
          <Link className="btn" href={`/print/${cid}/${id}`} target="_blank">{T('print')}</Link>
          {d.status !== 'posted' && (canPost || mine) && <form action={deleteDoc.bind(null, cid, kind, id)}><button className="btn del" type="submit">{T('del')}</button></form>}
        </div>
      </div>
      {e && <p className="err noprint" role="alert">{e}</p>}
      {!ledger && <p className="note noprint">{kind === 'ipc' ? T('ipcCertNote') : T('noLedgerNote')}</p>}
      {(source || (made ?? []).length > 0) && (
        <p className="note noprint">
          {source && <>{T('madeFrom')}: <Link href={`/c/${cid}/docs/${source.kind}/${source.id}`}><b>{source.number}</b></Link> </>}
          {(made ?? []).length > 0 && <>{T('convertedTo')}: {(made ?? []).map((m) => <Link key={m.id} href={`/c/${cid}/docs/${m.kind}/${m.id}`} style={{ marginInlineEnd: 8 }}><b>{m.number}</b> <span className="tag">{kindLabel(m.kind as Kind, lang)}</span></Link>)}</>}
        </p>
      )}

      <article className="paper">
        <header className="ph">
          <div>
            <div className="pco">{company.name}</div>
            {company.name_ar && <div className="pco" dir="rtl">{company.name_ar}</div>}
            <div className="note">{[company.address, company.phone, company.email].filter(Boolean).join(' · ')}</div>
            {company.trn && <div className="note">TRN {company.trn}</div>}
          </div>
          <div className="pt">
            <div className="ptitle">{lab.printEn}</div>
            <div className="ptitle" dir="rtl">{lab.printAr}</div>
            <div className="n">{d.number}{isIpc(kind) && d.ipc_no ? ` · #${d.ipc_no}` : ''}</div>
          </div>
        </header>

        <div className="pmeta">
          {ct && <div><span>{sideOf(kind) === 'sales' ? T('billTo') : T('vendor')}</span><b>{ct.name}</b>{ct.trn && <small>TRN {ct.trn}</small>}</div>}
          {pj && <div><span>{T('project')}</span><b>{pj.code} {pj.name}</b></div>}
          <div><span>{T('date')}</span><b className="n" style={{ textAlign: 'start' }}>{d.doc_date}</b></div>
          {d.due_date && <div><span>{kind === 'quotation' ? T('validUntil') : T('dueDate')}</span><b className="n" style={{ textAlign: 'start' }}>{d.due_date}</b></div>}
          {d.reference && <div><span>{T('reference')}</span><b>{d.reference}</b></div>}
          {d.bank_accounts && <div><span>{T('paidFrom')}</span><b>{(d.bank_accounts as { name: string }).name}</b></div>}
          {applied && <div><span>{T('appliesTo')}</span><b><Link href={`/c/${cid}/docs/${applied.kind}/${applied.id}`}>{applied.number}</Link></b></div>}
        </div>

        {isIpc(kind) && (
          <div className="pmeta">
            <div><span>{T('contract')}</span><b className="n">{money(pj?.contract_value)}</b></div>
            <div><span>{T('cumToDate')}</span><b className="n">{money(d.cum_to_date)}</b></div>
            <div><span>{T('prevCertified')}</span><b className="n">{money(d.prev_certified)}</b></div>
            {Number(pj?.contract_value) > 0 && d.cum_to_date != null && <div><span>{T('progress')}</span><b className="n">{((Number(d.cum_to_date) / Number(pj!.contract_value)) * 100).toFixed(1)}%</b></div>}
          </div>
        )}

        <div className="tw"><table>
          <thead><tr><th>#</th><th>{T('description')}</th><th className="noprint">{T('account')}</th><th className="n">{T('qty')}</th><th className="n">{T('rate')}</th><th className="n">{T('vatPct')}</th><th className="n">{T('vat')}</th><th className="n">{T('amount')}</th></tr></thead>
          <tbody>{lines.map((l, i) => (
            <tr key={i}><td>{i + 1}</td><td>{l.description}{l.cost_codes ? <span className="tag">{l.cost_codes.code}</span> : null}</td>
              <td className="noprint note">{l.accounts ? `${l.accounts.code} ${nm(l.accounts)}` : ''}</td>
              <td className="n">{Number(l.qty)}</td><td className="n">{money(l.rate)}</td><td className="n">{Number(l.vat_rate)}%</td><td className="n">{money(l.vat)}</td><td className="n">{money(l.amount)}</td></tr>
          ))}</tbody>
        </table></div>

        <div className="tot">
          <div><span>{T('subtotal')}</span><b className="n">{money(d.subtotal)}</b></div>
          {hasRetention(kind) && Number(d.retention) > 0 && <div><span>{T('retention')} ({Number(d.ret_pct)}%)</span><b className="n">−{money(d.retention)}</b></div>}
          {hasRetention(kind) && Number(d.retention) > 0 && <div><span>{T('taxable')}</span><b className="n">{money(Number(d.subtotal) - Number(d.retention))}</b></div>}
          <div><span>{T('vat')}</span><b className="n">{money(d.vat)}</b></div>
          {!(hasRetention(kind) && Number(d.retention) > 0) && <div><span>{T('total')}</span><b className="n">{money(d.total)}</b></div>}
          <div className="big"><span>{kind === 'expense' ? T('paid') : T('netDue')}</span><b className="n">AED {money(d.net)}</b></div>
          {due != null && <div><span>{T('due')}</span><b className={`n${Number(due) > 0 ? ' neg' : ' pos'}`}>{money(due)}</b></div>}
        </div>

        {d.notes && <p className="pnotes">{d.notes}</p>}
        {sideOf(kind) === 'sales' && company.bank_details && <p className="pnotes"><b>{T('bankDetails')}</b><br />{company.bank_details}</p>}
        {sideOf(kind) === 'sales' && company.invoice_terms && <p className="pnotes note">{company.invoice_terms}</p>}
      </article>

      {(allocs?.length || notes?.length) ? (
        <section className="noprint"><h2>{T('payments')}</h2>
          <div className="tw"><table><tbody>
            {(allocs ?? []).map((a, i) => { const p = a.payments as unknown as { id: string; number: string; pay_date: string; kind: string }; return <tr key={i}><td><Link href={`/c/${cid}/payments/${p.kind}`}><b>{p.number}</b></Link></td><td className="n" style={{ textAlign: 'start' }}>{p.pay_date}</td><td className="n">{money(a.amount)}</td></tr>; })}
            {(notes ?? []).map((n) => <tr key={n.id}><td><Link href={`/c/${cid}/docs/${n.kind}/${n.id}`}><b>{n.number}</b></Link> <span className="tag">{kindLabel(n.kind, lang)}</span></td><td className="n" style={{ textAlign: 'start' }}>{n.doc_date}</td><td className="n">{money(n.total)}</td></tr>)}
          </tbody></table></div>
        </section>
      ) : null}

      {je && (
        <details className="card noprint"><summary>{T('journal')} {je.number}</summary>
          <div className="tw"><table>
            <thead><tr><th>{T('account')}</th><th className="n">{T('debit')}</th><th className="n">{T('credit')}</th></tr></thead>
            <tbody>{((je.journal_lines ?? []) as unknown as { debit: number; credit: number; accounts: { code: string; name: string; name_ar: string | null } }[]).map((l, i) => (
              <tr key={i}><td>{l.accounts.code} {nm(l.accounts)}</td><td className="n">{Number(l.debit) ? money(l.debit) : ''}</td><td className="n">{Number(l.credit) ? money(l.credit) : ''}</td></tr>
            ))}</tbody>
          </table></div>
        </details>
      )}
    </>
  );
}
