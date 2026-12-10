import { getLang, t } from '@/lib/i18n';
import { signIn, signUp } from '../actions';
import LangButton from '../LangButton';

export default async function Login({ searchParams }: { searchParams: Promise<{ mode?: string; e?: string; sent?: string }> }) {
  const sp = await searchParams;
  const lang = await getLang();
  const T = t(lang);
  const up = sp.mode === 'up';
  return (
    <div className="auth">
      <section className="board">
        <div className="logo"><i />{T('appName')}</div>
        <div>
          <h1>{T('tagline')}</h1>
          <p>{lang === 'ar' ? 'المستخلصات، مقاولي الباطن، العُهد، الضريبة والتقارير، في مكان واحد وبالعربي والإنجليزي.' : 'IPCs, subcontractors, petty cash, VAT and reports in one place, in Arabic and English.'}</p>
        </div>
        <div className="tape" />
      </section>
      <section className="pane">
        <div className="head"><h1>{up ? T('signUp') : T('signIn')}</h1><LangButton lang={lang} /></div>
        {sp.e && <p className="err" role="alert">{sp.e}</p>}
        {sp.sent && <p className="ok" role="status">{T('checkEmail')}</p>}
        <form className="form" action={up ? signUp : signIn}>
          {up && <div className="fld"><label htmlFor="full_name">{T('fullName')}</label><input id="full_name" name="full_name" required autoComplete="name" /></div>}
          <div className="fld"><label htmlFor="email">{T('email')}</label><input id="email" name="email" type="email" required autoComplete="email" /></div>
          <div className="fld"><label htmlFor="password">{T('password')}</label><input id="password" name="password" type="password" required minLength={8} autoComplete={up ? 'new-password' : 'current-password'} /></div>
          <button className="btn y" type="submit">{up ? T('signUp') : T('signIn')}</button>
        </form>
        <p className="note">{up ? T('haveAcc') : T('noAcc')} <a href={up ? '/login' : '/login?mode=up'}>{up ? T('signIn') : T('signUp')}</a></p>
      </section>
    </div>
  );
}
