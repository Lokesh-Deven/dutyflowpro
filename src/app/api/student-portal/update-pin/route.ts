import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { createHash, randomBytes } from 'crypto';
import { supabase } from '@/lib/supabase';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const NO_CACHE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0',
  'Pragma': 'no-cache',
  'Expires': '0',
};

const DEFAULT_STUDENT_PIN = '1234';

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

async function resolveInstitutionId(
  db: ReturnType<typeof getServerDb>,
  rawInstId: string,
  rawCode: string
): Promise<string> {
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (uuidRegex.test(rawInstId)) return rawInstId;

  const variants = buildCodeVariants(rawCode);
  for (const cv of variants) {
    try {
      const { data: rpcInst, error: rpcErr } = await db.rpc('resolve_institution_by_code', { p_code: cv });
      if (!rpcErr && rpcInst?.valid && rpcInst?.institution_id) {
        return String(rpcInst.institution_id);
      }
    } catch (_) {}
  }

  for (const cv of variants) {
    const { data: regData } = await db
      .from('institution_code_registry')
      .select('institution_id')
      .eq('institution_code', cv)
      .maybeSingle();
    if (regData?.institution_id) return String(regData.institution_id);
  }

  for (const cv of variants) {
    const { data: profData } = await db
      .from('profiles')
      .select('id')
      .eq('institution_code', cv)
      .maybeSingle();
    if (profData?.id) return String(profData.id);
  }

  return '';
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const rawCode = String(body.institutionCode || '001').trim();
    const rawInstId = String(body.institutionId || '').trim();
    const cleanRegNo = String(body.registerNumber || '').trim().toUpperCase();
    const currentPin = String(body.currentPin || '').trim();
    const newPin = String(body.newPin || '').trim();
    const confirmPin = body.confirmPin !== undefined ? String(body.confirmPin).trim() : newPin;

    if (!cleanRegNo) {
      return NextResponse.json(
        { success: false, error: 'Missing student Register Number.' },
        { status: 400, headers: NO_CACHE_HEADERS }
      );
    }
    if (!currentPin) {
      return NextResponse.json(
        { success: false, error: 'Please enter your current PIN.' },
        { status: 400, headers: NO_CACHE_HEADERS }
      );
    }
    if (newPin.length < 4) {
      return NextResponse.json(
        { success: false, error: 'New PIN must be at least 4 characters long.' },
        { status: 400, headers: NO_CACHE_HEADERS }
      );
    }
    if (newPin !== confirmPin) {
      return NextResponse.json(
        { success: false, error: 'New PIN and Confirm PIN do not match.' },
        { status: 400, headers: NO_CACHE_HEADERS }
      );
    }

    const db = getServerDb();
    const institutionId = await resolveInstitutionId(db, rawInstId, rawCode);
    if (!institutionId) {
      return NextResponse.json(
        { success: false, error: 'Could not resolve your Institution ID in Supabase.' },
        { status: 404, headers: NO_CACHE_HEADERS }
      );
    }

    const docId = `dutyflow_student_pins_${institutionId}`;
    const { data: pinDoc, error: readErr } = await db
      .from('saved_allotments')
      .select('assignments')
      .eq('id', docId)
      .maybeSingle();

    if (readErr) {
      return NextResponse.json(
        { success: false, error: `Failed to read existing PIN from Supabase: ${readErr.message}` },
        { status: 500, headers: NO_CACHE_HEADERS }
      );
    }

    const currentPins =
      pinDoc?.assignments?.pins && typeof pinDoc.assignments.pins === 'object'
        ? pinDoc.assignments.pins
        : {};

    const storedRecord = currentPins[cleanRegNo];

    // 1. Verify current PIN strictly against fresh Supabase state
    let isCurrentValid = false;
    if (storedRecord?.pinHash && storedRecord?.salt) {
      const candidateHash = sha256Pin(currentPin, String(storedRecord.salt));
      isCurrentValid = candidateHash === String(storedRecord.pinHash);
    } else {
      const regLower = cleanRegNo.toLowerCase();
      const pinLower = currentPin.toLowerCase();
      const lastFour = cleanRegNo.length >= 4 ? cleanRegNo.slice(-4) : cleanRegNo;
      isCurrentValid =
        currentPin === DEFAULT_STUDENT_PIN || pinLower === regLower || currentPin === lastFour;
    }

    if (!isCurrentValid) {
      return NextResponse.json(
        { success: false, error: 'Current PIN is incorrect.' },
        { status: 401, headers: NO_CACHE_HEADERS }
      );
    }

    // 2. Hash new PIN with fresh cryptographic salt
    const salt = randomBytes(16).toString('hex');
    const pinHash = sha256Pin(newPin, salt);
    const now = new Date().toISOString();

    const updatedPinRecord = {
      registerNumber: cleanRegNo,
      institutionId,
      pinHash,
      salt,
      isCustomPin: true,
      updatedAt: now,
    };

    const updatedPins = {
      ...currentPins,
      [cleanRegNo]: updatedPinRecord,
    };

    // 3. Persist to Supabase (direct upsert with service role, or scoped SECURITY DEFINER RPC fallback)
    const { data: savedRows, error: upsertErr } = await db
      .from('saved_allotments')
      .upsert(
        {
          id: docId,
          user_id: institutionId,
          name: 'Student Portal PINs',
          status: 'Published',
          invigilators: [],
          examinations: [],
          assignments: {
            _record_type: 'StudentPins',
            pins: updatedPins,
            updatedAt: now,
          },
          created_at: now,
          updated_at: now,
        },
        { onConflict: 'id' }
      )
      .select('id');

    if (upsertErr || !savedRows || savedRows.length === 0) {
      // Fallback: call narrowly-scoped SECURITY DEFINER RPC save_student_portal_pin
      const { data: rpcRes, error: rpcErr } = await db.rpc('save_student_portal_pin', {
        p_institution_id: institutionId,
        p_register_no: cleanRegNo,
        p_pin_hash: pinHash,
        p_salt: salt,
      });

      if (rpcErr || !rpcRes?.success) {
        const finalErr =
          rpcErr?.message ||
          rpcRes?.error ||
          upsertErr?.message ||
          'PIN update was blocked by database RLS. Run supabase/migrations/20261227_save_student_pin_rpc.sql or configure SUPABASE_SERVICE_ROLE_KEY.';
        console.error('Supabase update-pin error:', finalErr);
        return NextResponse.json(
          {
            success: false,
            error: `Could not save new PIN to Supabase: ${finalErr}`,
          },
          { status: 500, headers: NO_CACHE_HEADERS }
        );
      }
    }

    return NextResponse.json(
      {
        success: true,
        message: 'New PIN updated',
        pinRecord: {
          registerNumber: cleanRegNo,
          institutionId,
          isCustomPin: true,
          updatedAt: now,
        },
      },
      { headers: NO_CACHE_HEADERS }
    );
  } catch (err: any) {
    console.error('Error in student-portal update-pin API:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Internal server error while updating PIN.' },
      { status: 500, headers: NO_CACHE_HEADERS }
    );
  }
}
