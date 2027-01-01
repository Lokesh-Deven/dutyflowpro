import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

function getPublicSiteOrigin(): string {
  const envUrl = (process.env.NEXT_PUBLIC_SITE_URL || '').trim().replace(/\/+$/, '');
  if (envUrl && !envUrl.toLowerCase().includes('.vercel.app')) {
    return envUrl;
  }
  return 'https://dutyflow.in';
}

export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const code = url.searchParams.get('code');
  const nextParam = url.searchParams.get('next') || '/reset-password';
  const safeNext = nextParam.startsWith('/') ? nextParam : '/reset-password';

  const errorParam = url.searchParams.get('error');
  const errorCode = url.searchParams.get('error_code');
  const errorDescription = url.searchParams.get('error_description');

  const origin =
    url.hostname === 'localhost' || url.hostname === '127.0.0.1'
      ? url.origin
      : getPublicSiteOrigin();

  if (errorParam || errorCode) {
    const dest = new URL(safeNext, origin);
    if (errorParam) dest.searchParams.set('error', errorParam);
    if (errorCode) dest.searchParams.set('error_code', errorCode);
    if (errorDescription) dest.searchParams.set('error_description', errorDescription);
    return NextResponse.redirect(dest);
  }

  if (code) {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (supabaseUrl && supabaseAnonKey) {
      try {
        const client = createClient(supabaseUrl, supabaseAnonKey, {
          auth: { persistSession: false, autoRefreshToken: false },
        });
        const { error } = await client.auth.exchangeCodeForSession(code);
        if (error) {
          const dest = new URL(safeNext, origin);
          dest.searchParams.set('error', 'access_denied');
          dest.searchParams.set('error_code', 'otp_expired');
          dest.searchParams.set('error_description', error.message);
          return NextResponse.redirect(dest);
        }
      } catch (err: any) {
        const dest = new URL(safeNext, origin);
        dest.searchParams.set('error', 'access_denied');
        dest.searchParams.set('error_code', 'otp_expired');
        dest.searchParams.set('error_description', err?.message || 'Link expired');
        return NextResponse.redirect(dest);
      }
    }
  }

  return NextResponse.redirect(new URL(safeNext, origin));
}
