import { NextResponse, type NextRequest } from 'next/server';
import type { EmailOtpType } from '@supabase/supabase-js';
import { supabaseServer } from '@/lib/supabase/server';

/**
 * Email links land here (sign-up confirmation, password reset): swap the code or token for a
 * session, then go to `next` (a path inside this site) or home.
 */
export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const code = sp.get('code');
  const tokenHash = sp.get('token_hash');
  const type = sp.get('type') as EmailOtpType | null;
  const nextParam = sp.get('next') ?? '/';
  const next = nextParam.startsWith('/') && !nextParam.startsWith('//') ? nextParam : '/';
  const sb = await supabaseServer();
  let error: string | undefined;
  if (code) error = (await sb.auth.exchangeCodeForSession(code)).error?.message;
  else if (tokenHash && type) error = (await sb.auth.verifyOtp({ token_hash: tokenHash, type })).error?.message;
  if (error) return NextResponse.redirect(new URL(`/login?e=${encodeURIComponent(error)}`, request.url));
  return NextResponse.redirect(new URL(type === 'recovery' && next === '/' ? '/reset' : next, request.url));
}
