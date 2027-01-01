import { NextResponse } from 'next/server';
import { clearKioskSessionCookie } from '@/lib/admin-attendance-kiosk-auth';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function POST() {
  const res = NextResponse.json(
    { success: true },
    {
      headers: {
        'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0',
        'CDN-Cache-Control': 'no-store',
        'Vercel-CDN-Cache-Control': 'no-store',
        'Pragma': 'no-cache',
        'Expires': '0',
      },
    }
  );
  clearKioskSessionCookie(res);
  return res;
}
