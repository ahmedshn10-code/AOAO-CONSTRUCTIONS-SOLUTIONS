import Link from 'next/link';
import { ctx } from '@/lib/company';
import { kindLabel } from '@/lib/docs';
import { signOut } from '@/app/actions';
import LangButton from '@/app/LangButton';
import Nav from './Nav';

export default async function CompanyLayout({ children, params }: { children: React.ReactNode; params: Promise<{ cid: string }> }) {
  const { cid } = await params;
  const { sb, lang, T, company, role, user } = await ctx(cid);
  const { data: mine } = await sb.from('company_members').select('company_id, companies(name, name_ar)').eq('user_id', user.id);
  const nm = (c: { name: string; name_ar: string | null }) => (lang === 'ar' ? c.name_ar || c.name : c.name);
  const k = (x: Parameters<typeof kindLabel>[0]) => kindLabel(x, lang, true);
  return (
    <div className="app">
      <header className="bar">
        <div className="bar1">
          <Link className="logo" href={`/c/${cid}`}><i>A</i><span>AHSO<small>Construction ERP</small></span></Link>
          <div className="cochip">
            {company.logo_data && <img className="colog" src={company.logo_data} alt="" />}
            <div className="co">{nm(company)}<small>{company.trn ? `TRN ${company.trn}` : company.base_currency} · {T(role)}</small></div>
          </div>
          <div className="grow" />
          {mine && mine.length > 1 && (
            <details className="sw">
              <summary className="btn">{T('switchCo')}</summary>
              <div className="swl">{mine.map((m) => {
                const c = m.companies as unknown as { name: string; name_ar: string | null } | null;
                return <Link key={m.company_id} href={`/c/${m.company_id}`}>{c ? nm(c) : m.company_id}</Link>;
              })}<Link href="/onboarding">{T('addCompany')}</Link></div>
            </details>
          )}
          {(!mine || mine.length <= 1) && <Link className="btn" href="/onboarding">{T('addCompany')}</Link>}
          <LangButton lang={lang} />
          <form action={signOut}><button className="btn sm out" type="submit">{T('signOut')}</button></form>
        </div>
        <nav className="bar2" aria-label="Main">
          <Nav cid={cid} groups={[
          { icon: 'home', items: [['', T('dashboard')]] },
          { icon: 'sales', title: T('gSales'), items: [['docs/quotation', k('quotation')], ['docs/proforma', k('proforma')], ['docs/ipc', k('ipc')], ['docs/invoice', k('invoice')], ['docs/credit_note', k('credit_note')], ['payments/receipt', T('receipts')]] },
          { icon: 'buy', title: T('gPurchases'), items: [['docs/sc_ipc', k('sc_ipc')], ['docs/bill', k('bill')], ['docs/debit_note', k('debit_note')], ['docs/expense', k('expense')], ['expenses', T('companyExpenses')], ['payments/payment', T('payments')]] },
          { icon: 'bank', title: T('gBooks'), items: [['banks', T('banks')], ['cheques', T('cheques')], ['journals', T('journals')]] },
          { icon: 'chart', title: T('gReports'), items: [['reports/pl', T('pl')], ['reports/bs', T('bs')], ['reports/projects', T('projectReport')], ['reports/aging', T('aging')], ['reports/statement', T('statement')], ['reports/ledger', T('ledger')], ['reports/vat', T('vatReturn')], ['reports/trial-balance', T('trialBalance')]] },
          { icon: 'gear', title: T('gSetup'), items: [['projects', T('projects')], ['contacts', T('contacts')], ['accounts', T('accounts')], ['settings', T('settings')]] },
        ]} />
        </nav>
      </header>
      <div className="main">
        <main className="view">{children}</main>
      </div>
    </div>
  );
}
