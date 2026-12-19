import { getLang, t } from '@/lib/i18n';
import { createCompany } from '../actions';
import LangButton from '../LangButton';

export default async function Onboarding({ searchParams }: { searchParams: Promise<{ e?: string }> }) {
  const sp = await searchParams;
  const lang = await getLang();
  const T = t(lang);
  return (
    <div className="auth">
      <section className="board">
        <div className="logo"><i>A</i><span>AHSO<small>Construction ERP</small></span></div>
        <div><h1>{T('newCompany')}</h1><p>{T('newCompanyP')}</p></div>
        <div className="tape" />
      </section>
      <section className="pane">
        <div className="head"><h1>{T('newCompany')}</h1><LangButton lang={lang} /></div>
        {sp.e && <p className="err" role="alert">{sp.e}</p>}
        <form className="form" action={createCompany}>
          <div className="fld"><label htmlFor="name">{T('coName')} *</label><input id="name" name="name" required /></div>
          <div className="fld"><label htmlFor="name_ar">{T('coNameAr')}</label><input id="name_ar" name="name_ar" dir="rtl" /></div>
          <div className="fld"><label htmlFor="trn">{T('trn')}</label><input id="trn" name="trn" inputMode="numeric" pattern="[0-9]{15}" /></div>
          <button className="btn y" type="submit">{T('create')}</button>
        </form>
      </section>
    </div>
  );
}
