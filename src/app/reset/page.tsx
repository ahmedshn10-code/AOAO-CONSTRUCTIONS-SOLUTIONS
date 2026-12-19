import { redirect } from 'next/navigation';
import { getLang, t } from '@/lib/i18n';
import { supabaseServer } from '@/lib/supabase/server';
import { setNewPassword } from '../actions';
import LangButton from '../LangButton';

/** Reached from the password reset email, after /auth/callback has signed the user in. */
export default async function Reset({ searchParams }: { searchParams: Promise<{ e?: string }> }) {
  const sp = await searchParams;
  const sb = await supabaseServer();
  const { data } = await sb.auth.getClaims();
  if (!data?.claims?.sub) redirect('/login?mode=reset');
  const lang = await getLang();
  const T = t(lang);
  return (
    <div className="auth">
      <section className="board">
        <div className="logo"><i>A</i><span>AHSO<small>Construction ERP</small></span></div>
        <div><h1>{T('tagline')}</h1></div>
        <div className="tape" />
      </section>
      <section className="pane">
        <div className="head"><h1>{T('resetTitle')}</h1><LangButton lang={lang} /></div>
        {sp.e && <p className="err" role="alert">{sp.e}</p>}
        <form className="form" action={setNewPassword}>
          <div className="fld"><label htmlFor="password">{T('newPassword')}</label><input id="password" name="password" type="password" required minLength={8} autoComplete="new-password" /></div>
          <div className="fld"><label htmlFor="confirm">{T('confirmPassword')}</label><input id="confirm" name="confirm" type="password" required minLength={8} autoComplete="new-password" /></div>
          <button className="btn y" type="submit">{T('save')}</button>
        </form>
      </section>
    </div>
  );
}
