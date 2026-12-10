import { notFound } from 'next/navigation';
import { supabaseServer } from './supabase/server';
import { getLang, t } from './i18n';

export type Role = 'owner' | 'accountant' | 'engineer' | 'viewer';

/** Loads the company the URL points at. RLS returns nothing for companies the user is not a member of. */
export async function ctx(cid: string) {
  const sb = await supabaseServer();
  const lang = await getLang();
  const { data: { user } } = await sb.auth.getUser();
  const [{ data: company }, { data: me }] = await Promise.all([
    sb.from('companies').select('*').eq('id', cid).maybeSingle(),
    sb.from('company_members').select('role').eq('company_id', cid).eq('user_id', user?.id ?? '').maybeSingle(),
  ]);
  if (!company || !me) notFound();
  const role = me.role as Role;
  return { sb, lang, T: t(lang), company, role, canPost: role === 'owner' || role === 'accountant', user };
}

export const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
