import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { createHash, randomBytes } from 'crypto';
import { supabase } from '@/lib/supabase';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const NO_CACHE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0',
  'CDN-Cache-Control': 'no-store',
  'Vercel-CDN-Cache-Control': 'no-store',
  'Pragma': 'no-cache',
  'Expires': '0',
};

function getServerDb() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (url && serviceKey) {
    return createClient(url, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return supabase;
}

function getResetRedirectUrl(req: NextRequest): string {
  const envUrl = (process.env.NEXT_PUBLIC_SITE_URL || '').trim().replace(/\/+$/, '');
  if (envUrl && !envUrl.toLowerCase().includes('.vercel.app')) {
    return `${envUrl}/invigilator/reset-password`;
  }
  try {
    const reqUrl = new URL(req.url);
    if (reqUrl.hostname === 'localhost' || reqUrl.hostname === '127.0.0.1') {
      return `${reqUrl.origin}/invigilator/reset-password`;
    }
  } catch (_) {}
  return 'https://dutyflow.in/invigilator/reset-password';
}

function sha256Pin(pin: string, salt: string): string {
  return createHash('sha256').update(`${salt}:${pin.trim()}`).digest('hex');
}

function buildCodeVariants(rawCode: string): string[] {
  const clean = rawCode.trim().replace(/\D/g, '');
  if (!clean) return rawCode.trim() ? [rawCode.trim()] : [];
  const variants = new Set<string>([clean, clean.padStart(3, '0')]);
  const num = parseInt(clean, 10);
  if (!isNaN(num)) variants.add(String(num));
  return Array.from(variants);
}

async function findInvigilatorByEmail(
  db: ReturnType<typeof getServerDb>,
  email: string,
  institutionCode?: string
): Promise<{
  found: boolean;
  institutionId?: string;
  invigilatorId?: string;
  name?: string;
}> {
  const targetEmail = email.trim().toLowerCase();
  const codeVariants = institutionCode ? buildCodeVariants(institutionCode) : [];

  try {
    let query = db
      .from('profiles')
      .select('id, institution_code, invigilator_directory');

    if (codeVariants.length > 0) {
      query = query.in('institution_code', codeVariants);
    }

    const { data: profiles } = await query;
    if (Array.isArray(profiles)) {
      for (const prof of profiles) {
        const dir = Array.isArray(prof.invigilator_directory)
          ? prof.invigilator_directory
          : [];
        const match = dir.find(
          (inv: any) =>
            String(inv?.email || '').trim().toLowerCase() === targetEmail
        );
        if (match) {
          return {
            found: true,
            institutionId: String(prof.id),
            invigilatorId: String(match.id || ''),
            name: String(match.name || 'Invigilator'),
          };
        }
      }
    }
  } catch (_) {}

  // Fallback: check saved_allotments invigilators arrays
  try {
    const { data: allotments } = await db
      .from('saved_allotments')
      .select('user_id, invigilators')
      .limit(200);
    if (Array.isArray(allotments)) {
      for (const allot of allotments) {
        const list = Array.isArray(allot.invigilators) ? allot.invigilators : [];
        const match = list.find(
          (inv: any) =>
            String(inv?.email || '').trim().toLowerCase() === targetEmail
        );
        if (match) {
          return {
            found: true,
            institutionId: String(allot.user_id || ''),
            invigilatorId: String(match.id || ''),
            name: String(match.name || 'Invigilator'),
          };
        }
      }
    }
  } catch (_) {}

  return { found: false };
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const action = String(body.action || 'request-reset').trim();
    const db = getServerDb();

    if (action === 'request-reset') {
      const cleanEmail = String(body.email || '').trim().toLowerCase();
      const institutionCode = String(body.institutionCode || '').trim();

      if (!cleanEmail || !cleanEmail.includes('@')) {
        return NextResponse.json(
          { success: false, error: 'Please enter a valid registered email address.' },
          { status: 400, headers: NO_CACHE_HEADERS }
        );
      }

      const match = await findInvigilatorByEmail(db, cleanEmail, institutionCode);
      if (!match.found) {
        return NextResponse.json(
          {
            success: false,
            error:
              'No registered invigilator found with this email address. Please verify your email or Institution Code.',
          },
          { status: 404, headers: NO_CACHE_HEADERS }
        );
      }

      const redirectTo = getResetRedirectUrl(req);
      const { error } = await db.auth.resetPasswordForEmail(cleanEmail, {
        redirectTo,
      });

      if (error) {
        return NextResponse.json(
          {
            success: false,
            error:
              error.message ||
              'Could not send password reset email. Please try again later.',
          },
          { status: 500, headers: NO_CACHE_HEADERS }
        );
      }

      return NextResponse.json(
        {
          success: true,
          message:
            'Password reset link sent to your registered email. Please check your inbox.',
        },
        { headers: NO_CACHE_HEADERS }
      );
    }

    if (action === 'sync-pin') {
      const cleanEmail = String(body.email || '').trim().toLowerCase();
      const newPin = String(body.newPin || '').trim();

      if (!cleanEmail || !newPin || newPin.length < 4) {
        return NextResponse.json(
          { success: false, error: 'Email and a PIN/password of at least 4 characters are required.' },
          { status: 400, headers: NO_CACHE_HEADERS }
        );
      }

      const match = await findInvigilatorByEmail(db, cleanEmail);
      if (match.found && match.institutionId && match.invigilatorId) {
        const docId = `dutyflow_invigilator_pins_${match.institutionId}`;
        const { data: existing } = await db
          .from('saved_allotments')
          .select('assignments')
          .eq('id', docId)
          .maybeSingle();

        const pinsMap =
          existing?.assignments?.pins && typeof existing.assignments.pins === 'object'
            ? { ...existing.assignments.pins }
            : {};

        const salt = randomBytes(8).toString('hex');
        const pinHash = sha256Pin(newPin, salt);
        const now = new Date().toISOString();

        pinsMap[match.invigilatorId] = {
          invigilatorId: match.invigilatorId,
          identifier: cleanEmail,
          pinHash,
          salt,
          updatedAt: now,
        };

        await db.from('saved_allotments').upsert(
          {
            id: docId,
            user_id: match.institutionId,
            name: 'Invigilator Portal PINs',
            status: 'Published',
            invigilators: [],
            examinations: [],
            assignments: {
              _record_type: 'InvigilatorPins',
              pins: pinsMap,
              updatedAt: now,
            },
            created_at: now,
            updated_at: now,
          },
          { onConflict: 'id' }
        );
      }

      return NextResponse.json(
        { success: true, message: 'Invigilator PIN/password updated successfully.' },
        { headers: NO_CACHE_HEADERS }
      );
    }

    return NextResponse.json(
      { success: false, error: 'Unsupported action.' },
      { status: 400, headers: NO_CACHE_HEADERS }
    );
  } catch (err: any) {
    console.error('Error in invigilator reset-pin API:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Internal server error.' },
      { status: 500, headers: NO_CACHE_HEADERS }
    );
  }
}
