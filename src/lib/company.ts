import { cache } from 'react';
import { notFound } from 'next/navigation';
import { supabaseServer } from './supabase/server';
import { getLang, t } from './i18n';

export type Role = 'owner' | 'accountant' | 'engineer' | 'viewer';

/** The signed-in user's id. The middleware has already checked the session, so the token claims are enough here. */
export const currentUserId = cache(async () => {
  const sb = await supabaseServer();
  const { data } = await sb.auth.getClaims();
  return (data?.claims?.sub as string | undefined) ?? null;
});

/**
 * Loads the company the URL points at. RLS returns nothing for companies the user is not a member of.
 * Wrapped in cache() so the layout and the page share one lookup per request.
 */
export const ctx = cache(async (cid: string) => {
  const sb = await supabaseServer();
  const lang = await getLang();
  const uid = await currentUserId();
  if (!uid || !/^[0-9a-f-]{36}$/i.test(cid)) notFound();
  const [{ data: company }, { data: me }] = await Promise.all([
    sb.from('companies').select('*').eq('id', cid).maybeSingle(),
    sb.from('company_members').select('role').eq('company_id', cid).eq('user_id', uid).maybeSingle(),
  ]);
  if (!company || !me) notFound();
  const role = me.role as Role;
  return {
    sb, lang, T: t(lang), company, role, user: { id: uid },
    canPost: role === 'owner' || role === 'accountant',
    canDraft: role === 'owner' || role === 'accountant' || role === 'engineer',
    isOwner: role === 'owner',
  };
});

export const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export const yearStart = () => `${today().slice(0, 4)}-01-01`;

export const isDate = (s?: string) => /^\d{4}-\d{2}-\d{2}$/.test(s ?? '');

export const addDays = (d: string, n: number) => {
  const x = new Date(`${d}T00:00:00Z`);
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
};
