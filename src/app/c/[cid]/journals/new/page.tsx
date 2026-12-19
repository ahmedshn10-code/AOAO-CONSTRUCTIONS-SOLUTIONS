import { redirect } from 'next/navigation';
import { ctx, today } from '@/lib/company';
import JournalForm from './JournalForm';

export default async function NewJournal({ params, searchParams }: { params: Promise<{ cid: string }>; searchParams: Promise<{ type?: string }> }) {
  const { cid } = await params;
  const { type } = await searchParams;
  const { sb, T, lang, canPost } = await ctx(cid);
  if (!canPost) redirect(`/c/${cid}/journals?e=${encodeURIComponent(T('readOnly'))}`);
  const [{ data: accs }, { data: grps }, { data: projects }, { data: contacts }] = await Promise.all([
    sb.from('accounts').select('id, code, name, name_ar').eq('company_id', cid).eq('is_active', true).eq('is_group', false).order('code'),
    sb.from('accounts').select('id, code, name, name_ar').eq('company_id', cid).eq('is_active', true).eq('is_group', true).order('code'),
    sb.from('projects').select('id, code, name').eq('company_id', cid).order('code'),
    sb.from('contacts').select('id, name').eq('company_id', cid).order('name'),
  ]);
  const labels = Object.fromEntries((['newJournal', 'date', 'memo', 'type', 'manual', 'opening', 'account', 'debit', 'credit', 'project', 'contact', 'total', 'difference', 'balanced', 'addLine', 'post', 'del', 'save', 'cancel', 'quickAdd', 'newAccount', 'under', 'name', 'nameAr', 'code', 'codeAuto'] as const).map((k) => [k, T(k)]));
  return (
    <JournalForm cid={cid} today={today()} initialType={type === 'opening' ? 'opening' : 'manual'} labels={labels}
      accounts={(accs ?? []).map((a) => ({ id: a.id, label: `${a.code} ${lang === 'ar' ? a.name_ar || a.name : a.name}` }))}
      groups={(grps ?? []).map((g) => ({ id: g.id, label: `${g.code} ${lang === 'ar' ? g.name_ar || g.name : g.name}` }))}
      projects={(projects ?? []).map((p) => ({ id: p.id, label: `${p.code} ${p.name}` }))}
      contacts={(contacts ?? []).map((c) => ({ id: c.id, label: c.name }))} />
  );
}
