'use server';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { supabaseServer } from '@/lib/supabase/server';

const back = (path: string, err?: string) => redirect(err ? `${path}${path.includes('?') ? '&' : '?'}e=${encodeURIComponent(err)}` : path);
const str = (f: FormData, k: string) => String(f.get(k) ?? '').trim();
const num = (f: FormData, k: string) => Number(f.get(k) || 0);

export async function setLang(lang: string) {
  (await cookies()).set('lang', lang === 'en' ? 'en' : 'ar', { path: '/', maxAge: 60 * 60 * 24 * 365 });
  revalidatePath('/', 'layout');
}

export async function signIn(f: FormData) {
  const sb = await supabaseServer();
  const { error } = await sb.auth.signInWithPassword({ email: str(f, 'email'), password: String(f.get('password')) });
  if (error) back('/login', error.message);
  redirect('/');
}

export async function signUp(f: FormData) {
  const sb = await supabaseServer();
  const { data, error } = await sb.auth.signUp({
    email: str(f, 'email'),
    password: String(f.get('password')),
    options: { data: { full_name: str(f, 'full_name') } },
  });
  if (error) back('/login?mode=up', error.message);
  if (!data.session) redirect('/login?sent=1');
  redirect('/');
}

export async function signOut() {
  const sb = await supabaseServer();
  await sb.auth.signOut();
  redirect('/login');
}

export async function createCompany(f: FormData) {
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc('create_company', { p_name: str(f, 'name'), p_name_ar: str(f, 'name_ar'), p_trn: str(f, 'trn') || null });
  if (error) back('/onboarding', error.message);
  redirect(`/c/${data}`);
}

export async function addAccount(cid: string, f: FormData) {
  const sb = await supabaseServer();
  const { error } = await sb.from('accounts').insert({ company_id: cid, code: str(f, 'code'), name: str(f, 'name'), name_ar: str(f, 'name_ar') || null, type: str(f, 'type') });
  if (error) back(`/c/${cid}/accounts`, error.message);
  revalidatePath(`/c/${cid}/accounts`);
  back(`/c/${cid}/accounts`);
}

export async function addContact(cid: string, f: FormData) {
  const sb = await supabaseServer();
  const kind = str(f, 'kind');
  const { error } = await sb.from('contacts').insert({
    company_id: cid,
    kind: kind === 'customer' ? 'customer' : 'vendor',
    vendor_type: kind === 'customer' ? null : kind,
    name: str(f, 'name'),
    trn: str(f, 'trn') || null,
    phone: str(f, 'phone') || null,
    email: str(f, 'email') || null,
    payment_terms: num(f, 'terms') || 30,
  });
  if (error) back(`/c/${cid}/contacts`, error.message);
  revalidatePath(`/c/${cid}/contacts`);
  back(`/c/${cid}/contacts`);
}

export async function addProject(cid: string, f: FormData) {
  const sb = await supabaseServer();
  const { error } = await sb.from('projects').insert({
    company_id: cid,
    code: str(f, 'code'),
    name: str(f, 'name'),
    client_id: str(f, 'client_id') || null,
    contract_value: num(f, 'contract'),
    budget: num(f, 'budget'),
    progress: num(f, 'progress'),
    status: str(f, 'status') || 'active',
  });
  if (error) back(`/c/${cid}/projects`, error.message);
  revalidatePath(`/c/${cid}/projects`);
  back(`/c/${cid}/projects`);
}

export async function addBank(cid: string, f: FormData) {
  const sb = await supabaseServer();
  const { error } = await sb.rpc('create_bank_account', { p_company: cid, p_name: str(f, 'name'), p_bank: str(f, 'bank') || null, p_iban: str(f, 'iban') || null });
  if (error) back(`/c/${cid}/banks`, error.message);
  revalidatePath(`/c/${cid}/banks`);
  back(`/c/${cid}/banks`);
}

export type JLine = { account_id: string; debit: number; credit: number; project_id?: string; contact_id?: string; memo?: string };

/** Called from the journal form. Returns an error message instead of throwing so the form keeps the user's lines. */
export async function postJournal(cid: string, input: { date: string; memo: string; type: string; lines: JLine[] }): Promise<{ error?: string; id?: string }> {
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc('post_journal', {
    p_company: cid,
    p_date: input.date,
    p_memo: input.memo,
    p_lines: input.lines,
    p_source_type: input.type === 'opening' ? 'opening' : 'manual',
  });
  if (error) return { error: error.message };
  revalidatePath(`/c/${cid}`, 'layout');
  return { id: data as string };
}

export async function deleteJournal(cid: string, id: string) {
  const sb = await supabaseServer();
  const { error } = await sb.rpc('delete_journal', { p_entry_id: id });
  if (error) back(`/c/${cid}/journals`, error.message);
  revalidatePath(`/c/${cid}`, 'layout');
  back(`/c/${cid}/journals`);
}
