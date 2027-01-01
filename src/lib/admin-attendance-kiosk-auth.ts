import { createHmac, timingSafeEqual } from 'crypto';
import { NextRequest, NextResponse } from 'next/server';

export const KIOSK_COOKIE_NAME = 'df_att_kiosk_session';
export const KIOSK_SESSION_MAX_AGE_SECONDS = 60 * 60 * 14; // 14 hours

export interface AdminAttendanceKioskSession {
  institutionId: string;
  institutionName: string;
  institutionCode: string;
  adminEmail: string;
  role: 'admin_attendance_kiosk';
  iat: number;
  exp: number;
}

function getSigningSecret(): string {
  const configured =
    process.env.ADMIN_ATTENDANCE_KIOSK_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    'dutyflow-kiosk-dev-secret';
  return `df-kiosk-v1:${configured}`;
}

export function signKioskSessionToken(payload: AdminAttendanceKioskSession): string {
  const data = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = createHmac('sha256', getSigningSecret())
    .update(data)
    .digest('base64url');
  return `${data}.${sig}`;
}

export function verifyKioskSessionToken(
  token?: string | null
): AdminAttendanceKioskSession | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;

  const [data, sig] = parts;
  if (!data || !sig) return null;

  try {
    const expectedSig = createHmac('sha256', getSigningSecret())
      .update(data)
      .digest('base64url');
    const a = Buffer.from(sig, 'utf8');
    const b = Buffer.from(expectedSig, 'utf8');
    if (a.length !== b.length || !timingSafeEqual(a, b)) return null;

    const decoded = JSON.parse(
      Buffer.from(data, 'base64url').toString('utf8')
    ) as AdminAttendanceKioskSession;

    if (
      !decoded ||
      decoded.role !== 'admin_attendance_kiosk' ||
      !decoded.institutionId ||
      typeof decoded.exp !== 'number' ||
      decoded.exp < Math.floor(Date.now() / 1000)
    ) {
      return null;
    }

    return decoded;
  } catch {
    return null;
  }
}

export function getKioskSessionFromRequest(
  req: NextRequest
): AdminAttendanceKioskSession | null {
  const raw = req.cookies.get(KIOSK_COOKIE_NAME)?.value;
  return verifyKioskSessionToken(raw);
}

export function attachKioskSessionCookie(
  res: NextResponse,
  session: AdminAttendanceKioskSession
): void {
  const token = signKioskSessionToken(session);
  res.cookies.set(KIOSK_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: KIOSK_SESSION_MAX_AGE_SECONDS,
  });
}

export function clearKioskSessionCookie(res: NextResponse): void {
  res.cookies.set(KIOSK_COOKIE_NAME, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 0,
  });
}
