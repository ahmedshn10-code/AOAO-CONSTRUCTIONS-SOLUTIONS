import { redirect } from 'next/navigation';
import { supabaseServer } from '@/lib/supabase/server';

export default async function Home() {
  const sb = await supabaseServer();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) redirect('/login');
  // Join any company that invited this email.
  await sb.rpc('accept_invitations');
  const { data } = await sb.from('company_members').select('company_id').eq('user_id', user.id).order('created_at').limit(1);
  redirect(data?.length ? `/c/${data[0].company_id}` : '/onboarding');
}
