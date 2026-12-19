'use server';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { supabaseServer } from '@/lib/supabase/server';

const back = (path: string, err?: string) => redirect(err ? `${path}${path.includes('?') ? '&' : '?'}e=${encodeURIComponent(err)}` : path);
const str = (f: FormData, k: string) => String(f.get(k) ?? '').trim();
const num = (f: FormData, k: string) => Number(f.get(k) || 0);
const okId = (s: string) => /^[0-9a-f-]{36}$/i.test(s);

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
  const h = await headers();
  const origin = h.get('origin') ?? `https://${h.get('host')}`;
  const { data, error } = await sb.auth.signUp({
    email: str(f, 'email'),
    password: String(f.get('password')),
    options: { data: { full_name: str(f, 'full_name') }, emailRedirectTo: `${origin}/auth/callback` },
  });
  if (error) back('/login?mode=up', error.message);
  if (!data.session) redirect('/login?sent=1');
  redirect('/');
}

export async function requestReset(f: FormData) {
  const sb = await supabaseServer();
  const h = await headers();
  const origin = h.get('origin') ?? `https://${h.get('host')}`;
  const { error } = await sb.auth.resetPasswordForEmail(str(f, 'email'), { redirectTo: `${origin}/auth/callback?next=/reset` });
  if (error) back('/login?mode=reset', error.message);
  redirect('/login?sent=2');
}

export async function setNewPassword(f: FormData) {
  const sb = await supabaseServer();
  const pw = String(f.get('password') ?? '');
  if (pw.length < 8) back('/reset', 'Password must be at least 8 characters');
  if (pw !== String(f.get('confirm') ?? '')) back('/reset', 'The two passwords do not match');
  const { error } = await sb.auth.updateUser({ password: pw });
  if (error) back('/reset', error.message);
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

export async function saveAccount(cid: string, f: FormData) {
  const sb = await supabaseServer();
  const id = str(f, 'id');
  const { error } = await sb.rpc('save_account', { p_company: cid, p: {
    id: id || null, parent_id: str(f, 'parent_id') || null, code: str(f, 'code'), name: str(f, 'name'), name_ar: str(f, 'name_ar'),
    is_group: f.get('is_group') === 'on', is_active: id ? f.get('is_active') === 'on' : true,
  } });
  revalidatePath(`/c/${cid}`, 'layout');
  back(`/c/${cid}/accounts`, error?.message);
}

export async function toggleAccount(cid: string, id: string, active: boolean) {
  const sb = await supabaseServer();
  const { error } = await sb.from('accounts').update({ is_active: active }).eq('id', id).eq('company_id', cid);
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
    name_ar: str(f, 'name_ar') || null,
    address: str(f, 'address') || null,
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

export async function updateProject(cid: string, id: string, f: FormData) {
  const sb = await supabaseServer();
  const { error } = await sb.from('projects').update({
    contract_value: num(f, 'contract'), budget: num(f, 'budget'), progress: num(f, 'progress'), status: str(f, 'status') || 'active',
  }).eq('id', id).eq('company_id', cid);
  if (error) back(`/c/${cid}/projects`, error.message);
  revalidatePath(`/c/${cid}/projects`);
  back(`/c/${cid}/projects`);
}

export async function addBank(cid: string, f: FormData) {
  const sb = await supabaseServer();
  const { error } = await sb.rpc('create_cash_account', {
    p_company: cid, p_name: str(f, 'name'), p_kind: str(f, 'kind') || 'bank',
    p_bank: str(f, 'bank') || null, p_iban: str(f, 'iban') || null, p_custodian: str(f, 'custodian') || null,
  });
  if (error) back(`/c/${cid}/banks`, error.message);
  revalidatePath(`/c/${cid}/banks`);
  back(`/c/${cid}/banks`);
}

// ---------- quick add from inside a form (returns the new option instead of redirecting) ----------

export type QuickOpt = { id: string; label: string; terms?: number; contract?: number; client_id?: string | null };
type QuickRes = { error?: string; opt?: QuickOpt };
const qs = (d: Record<string, string>, k: string) => String(d[k] ?? '').trim();

export async function quickContact(cid: string, d: Record<string, string>): Promise<QuickRes> {
  if (!okId(cid)) return { error: 'Bad company' };
  const sb = await supabaseServer();
  const kind = qs(d, 'kind');
  const name = qs(d, 'name');
  if (!name) return { error: 'Name is required' };
  const terms = Number(qs(d, 'terms')) || 30;
  const { data, error } = await sb.from('contacts').insert({
    company_id: cid, kind: kind === 'customer' ? 'customer' : 'vendor', vendor_type: kind === 'customer' ? null : kind === 'subcontractor' ? 'subcontractor' : 'supplier',
    name, trn: qs(d, 'trn') || null, phone: qs(d, 'phone') || null, email: qs(d, 'email') || null, payment_terms: terms,
  }).select('id, name, payment_terms').single();
  if (error) return { error: error.message };
  revalidatePath(`/c/${cid}`, 'layout');
  return { opt: { id: data.id, label: data.name, terms: data.payment_terms } };
}

export async function quickProject(cid: string, d: Record<string, string>): Promise<QuickRes> {
  if (!okId(cid)) return { error: 'Bad company' };
  const sb = await supabaseServer();
  const code = qs(d, 'code'), name = qs(d, 'name');
  if (!code || !name) return { error: 'Code and name are required' };
  const client = qs(d, 'client_id');
  const { data, error } = await sb.from('projects').insert({
    company_id: cid, code, name, client_id: okId(client) ? client : null, contract_value: Number(qs(d, 'contract')) || 0, status: 'active',
  }).select('id, code, name, contract_value, client_id').single();
  if (error) return { error: error.message };
  revalidatePath(`/c/${cid}`, 'layout');
  return { opt: { id: data.id, label: `${data.code} ${data.name}`, contract: Number(data.contract_value), client_id: data.client_id } };
}

export async function quickAccount(cid: string, d: Record<string, string>): Promise<QuickRes> {
  if (!okId(cid)) return { error: 'Bad company' };
  const sb = await supabaseServer();
  const parent = qs(d, 'parent_id');
  if (!okId(parent)) return { error: 'Choose the group the account goes under' };
  let code = qs(d, 'code');
  if (!code) {
    // Next free code: last numeric code under the group, plus 10.
    const { data: sib } = await sb.from('accounts').select('code').eq('company_id', cid).eq('parent_id', parent);
    const { data: par } = await sb.from('accounts').select('code').eq('id', parent).single();
    const nums = (sib ?? []).map((x) => x.code).filter((c) => /^\d+$/.test(c)).map(Number);
    const base = nums.length ? Math.max(...nums) : Number(String(par?.code ?? '9').padEnd(4, '0'));
    const { data: taken } = await sb.from('accounts').select('code').eq('company_id', cid);
    const used = new Set((taken ?? []).map((x) => x.code));
    let n = base + (nums.length ? 10 : 10);
    while (used.has(String(n))) n += 1;
    code = String(n);
  }
  const { data: id, error } = await sb.rpc('save_account', { p_company: cid, p: { parent_id: parent, code, name: qs(d, 'name'), name_ar: qs(d, 'name_ar'), is_group: false } });
  if (error) return { error: error.message };
  revalidatePath(`/c/${cid}`, 'layout');
  return { opt: { id: id as string, label: `${code} ${qs(d, 'name')}` } };
}

export async function quickCash(cid: string, d: Record<string, string>): Promise<QuickRes> {
  if (!okId(cid)) return { error: 'Bad company' };
  const sb = await supabaseServer();
  const kind = qs(d, 'kind') === 'petty' ? 'petty' : 'bank';
  const { data: id, error } = await sb.rpc('create_cash_account', {
    p_company: cid, p_name: qs(d, 'name'), p_kind: kind, p_bank: qs(d, 'bank') || null, p_iban: qs(d, 'iban') || null, p_custodian: qs(d, 'custodian') || null,
  });
  if (error) return { error: error.message };
  revalidatePath(`/c/${cid}`, 'layout');
  return { opt: { id: id as string, label: qs(d, 'name') } };
}

export async function postTransfer(cid: string, f: FormData) {
  const sb = await supabaseServer();
  const { error } = await sb.rpc('post_transfer', {
    p_company: cid, p_date: str(f, 'date'), p_from: str(f, 'from'), p_to: str(f, 'to'), p_amount: num(f, 'amount'), p_memo: str(f, 'memo') || null,
  });
  if (error) back(`/c/${cid}/banks`, error.message);
  revalidatePath(`/c/${cid}`, 'layout');
  back(`/c/${cid}/banks?ok=1`);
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

// ---------- documents ----------

export type DocLineIn = { description: string; account_id: string; cost_code_id: string; qty: number; rate: number; vat_rate: number };
export type DocIn = {
  id?: string; kind: string; contact_id: string; project_id: string; doc_date: string; due_date: string; reference: string; notes: string;
  ret_pct: number; paid_from: string; applies_to: string; cum_to_date: string; lines: DocLineIn[];
};

export async function saveDoc(cid: string, doc: DocIn, then: 'view' | 'post' = 'view'): Promise<{ error?: string; id?: string }> {
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc('save_doc', { p_company: cid, p_doc: doc });
  if (error) return { error: error.message };
  const id = data as string;
  if (then === 'post') {
    const r = await sb.rpc('post_doc', { p_doc: id });
    if (r.error) { revalidatePath(`/c/${cid}`, 'layout'); return { id, error: r.error.message }; }
  }
  revalidatePath(`/c/${cid}`, 'layout');
  return { id };
}

async function docAction(cid: string, kind: string, id: string, fn: 'post_doc' | 'unpost_doc' | 'submit_doc' | 'delete_doc') {
  if (!okId(id)) back(`/c/${cid}/docs/${kind}`);
  const sb = await supabaseServer();
  const { error } = await sb.rpc(fn, { p_doc: id });
  revalidatePath(`/c/${cid}`, 'layout');
  if (fn === 'delete_doc' && !error) back(`/c/${cid}/docs/${kind}`);
  back(`/c/${cid}/docs/${kind}/${id}`, error?.message);
}
export async function postDoc(cid: string, kind: string, id: string) { await docAction(cid, kind, id, 'post_doc'); }
export async function unpostDoc(cid: string, kind: string, id: string) { await docAction(cid, kind, id, 'unpost_doc'); }
export async function submitDoc(cid: string, kind: string, id: string) { await docAction(cid, kind, id, 'submit_doc'); }
export async function deleteDoc(cid: string, kind: string, id: string) { await docAction(cid, kind, id, 'delete_doc'); }

/** Make a new draft from a certified IPC or an issued quotation, then open it for editing. */
export async function convertDoc(cid: string, kind: string, id: string, to: 'invoice' | 'proforma') {
  if (!okId(id)) back(`/c/${cid}/docs/${kind}`);
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc('convert_doc', { p_doc: id, p_to: to });
  revalidatePath(`/c/${cid}`, 'layout');
  if (error) back(`/c/${cid}/docs/${kind}/${id}`, error.message);
  redirect(`/c/${cid}/docs/${to}/${data as string}/edit`);
}

export async function setDocStage(cid: string, id: string, stage: 'sent' | 'accepted' | 'rejected') {
  if (!okId(id)) back(`/c/${cid}/docs/quotation`);
  const sb = await supabaseServer();
  const { error } = await sb.rpc('set_doc_stage', { p_doc: id, p_stage: stage });
  revalidatePath(`/c/${cid}`, 'layout');
  back(`/c/${cid}/docs/quotation/${id}`, error?.message);
}

// ---------- receipts and payments ----------

export type PaymentIn = {
  kind: string; purpose: string; contact_id: string; bank_account_id: string; project_id: string; pay_date: string; amount: number;
  method: string; cheque_no: string; cheque_date: string; cheque_bank?: string; reference: string; memo: string; allocations: { doc_id: string; amount: number }[];
};

export async function savePayment(cid: string, p: PaymentIn): Promise<{ error?: string; id?: string }> {
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc('save_payment', { p_company: cid, p });
  if (error) return { error: error.message };
  revalidatePath(`/c/${cid}`, 'layout');
  return { id: data as string };
}

export async function deletePayment(cid: string, kind: string, id: string) {
  const sb = await supabaseServer();
  const { error } = await sb.rpc('delete_payment', { p_id: id });
  revalidatePath(`/c/${cid}`, 'layout');
  back(`/c/${cid}/payments/${kind}`, error?.message);
}

export async function chequeAction(cid: string, id: string, action: 'deposit' | 'clear' | 'bounce', back_to: string, f: FormData) {
  const sb = await supabaseServer();
  const d = str(f, 'd');
  const { error } = await sb.rpc('cheque_action', { p_id: id, p_action: action, p_date: /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : null });
  revalidatePath(`/c/${cid}`, 'layout');
  const path = back_to.startsWith(`/c/${cid}/cheques`) ? back_to : `/c/${cid}/cheques`;
  back(path, error?.message);
}

// ---------- settings and people ----------

export async function saveCompany(cid: string, f: FormData) {
  const sb = await supabaseServer();
  const { error } = await sb.from('companies').update({
    name: str(f, 'name'),
    name_ar: str(f, 'name_ar') || null,
    trn: str(f, 'trn') || null,
    address: str(f, 'address') || null,
    address_ar: str(f, 'address_ar') || null,
    phone: str(f, 'phone') || null,
    email: str(f, 'email') || null,
    vat_rate: num(f, 'vat_rate'),
    approval_limit: num(f, 'approval_limit'),
    lock_date: str(f, 'lock_date') || null,
    bank_details: str(f, 'bank_details') || null,
    invoice_terms: str(f, 'invoice_terms') || null,
  }).eq('id', cid);
  revalidatePath(`/c/${cid}`, 'layout');
  back(`/c/${cid}/settings${error ? '' : '?ok=1'}`, error?.message);
}

export async function saveTemplate(cid: string, f: FormData) {
  const sb = await supabaseServer();
  const color = str(f, 'tpl_color');
  const { error } = await sb.from('companies').update({
    logo_data: str(f, 'logo_data') || null,
    tpl_style: str(f, 'tpl_style') || 'classic',
    tpl_color: /^#[0-9a-f]{6}$/i.test(color) ? color : '#f5c400',
    tpl_lang: str(f, 'tpl_lang') || 'both',
    tpl_show_sign: f.get('tpl_show_sign') === 'on',
    tpl_footer: str(f, 'tpl_footer') || null,
  }).eq('id', cid);
  revalidatePath(`/c/${cid}`, 'layout');
  back(`/c/${cid}/settings${error ? '' : '?ok=1'}#template`, error?.message);
}

export async function invite(cid: string, f: FormData) {
  const sb = await supabaseServer();
  const { error } = await sb.from('invitations').insert({ company_id: cid, email: str(f, 'email').toLowerCase(), role: str(f, 'role') });
  revalidatePath(`/c/${cid}/settings`);
  back(`/c/${cid}/settings${error ? '' : '?ok=2'}`, error?.message);
}

export async function cancelInvite(cid: string, id: string) {
  const sb = await supabaseServer();
  const { error } = await sb.from('invitations').delete().eq('id', id).eq('company_id', cid);
  revalidatePath(`/c/${cid}/settings`);
  back(`/c/${cid}/settings`, error?.message);
}

export async function setRole(cid: string, uid: string, f: FormData) {
  const sb = await supabaseServer();
  const { error } = await sb.from('company_members').update({ role: str(f, 'role') }).eq('company_id', cid).eq('user_id', uid);
  revalidatePath(`/c/${cid}`, 'layout');
  back(`/c/${cid}/settings`, error?.message);
}

export async function removeMember(cid: string, uid: string) {
  const sb = await supabaseServer();
  const { error } = await sb.from('company_members').delete().eq('company_id', cid).eq('user_id', uid);
  revalidatePath(`/c/${cid}/settings`);
  back(`/c/${cid}/settings`, error?.message);
}
