import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import {
  attachKioskSessionCookie,
  AdminAttendanceKioskSession,
  KIOSK_SESSION_MAX_AGE_SECONDS,
} from '@/lib/admin-attendance-kiosk-auth';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const NO_CACHE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0',
  'CDN-Cache-Control': 'no-store',
  'Vercel-CDN-Cache-Control': 'no-store',
  'Pragma': 'no-cache',
  'Expires': '0',
};

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');

    if (!email || !password) {
      return NextResponse.json(
        { success: false, error: 'Please enter both Admin Email and Password.' },
        { status: 400, headers: NO_CACHE_HEADERS }
      );
    }

    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!url || !anonKey) {
      return NextResponse.json(
        { success: false, error: 'Server authentication is not configured.' },
        { status: 500, headers: NO_CACHE_HEADERS }
      );
    }

    // Use a throwaway non-persisting client so NO full-admin session is stored in browser cookies/localStorage
    const authClient = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: authData, error: authError } = await authClient.auth.signInWithPassword({
      email,
      password,
    });

    if (authError || !authData?.user?.id) {
      return NextResponse.json(
        { success: false, error: 'Invalid Admin Email or Password.' },
        { status: 401, headers: NO_CACHE_HEADERS }
      );
    }

    const userId = authData.user.id;
    const db = serviceKey
      ? createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })
      : authClient;

    // Fetch institution details strictly for this authenticated admin
    let institutionName = 'DutyFlow Institution';
    let institutionCode = '';
    try {
      const { data: prof } = await db
        .from('profiles')
        .select('institution_name, institution_code')
        .eq('id', userId)
        .maybeSingle();
      if (prof?.institution_name) institutionName = String(prof.institution_name);
      if (prof?.institution_code) institutionCode = String(prof.institution_code);
    } catch (_) {}

    // Sign out the throwaway auth session token immediately on server side (kiosk uses its own HttpOnly cookie)
    try {
      await authClient.auth.signOut({ scope: 'local' });
    } catch (_) {}

    const nowSec = Math.floor(Date.now() / 1000);
    const kioskSession: AdminAttendanceKioskSession = {
      institutionId: userId,
      institutionName,
      institutionCode,
      adminEmail: email,
      role: 'admin_attendance_kiosk',
      iat: nowSec,
      exp: nowSec + KIOSK_SESSION_MAX_AGE_SECONDS,
    };

    const res = NextResponse.json(
      {
        success: true,
        session: {
          institutionId: kioskSession.institutionId,
          institutionName: kioskSession.institutionName,
          institutionCode: kioskSession.institutionCode,
          adminEmail: kioskSession.adminEmail,
          role: kioskSession.role,
        },
      },
      { headers: NO_CACHE_HEADERS }
    );

    attachKioskSessionCookie(res, kioskSession);
    return res;
  } catch (err: any) {
    console.error('Error in admin-attendance login:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Unable to sign in.' },
      { status: 500, headers: NO_CACHE_HEADERS }
    );
  }
}
