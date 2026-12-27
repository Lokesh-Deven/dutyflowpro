import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { createHash } from 'crypto';
import { supabase } from '@/lib/supabase';
import { GET as syncGET } from '../sync/route';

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

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const rawCode = String(body.institutionCode || '001').trim();
    const codeVariants = buildCodeVariants(rawCode);
    const paddedCode = codeVariants.find((v) => v.length === 3) || rawCode.padStart(3, '0');
    const cleanRegNo = String(body.registerNumber || '').trim().toUpperCase();
    const cleanPin = String(body.pin || '').trim();

    if (!paddedCode) {
      return NextResponse.json(
        { success: false, error: 'Please enter your 3-digit Institution Code.' },
        { status: 400, headers: NO_CACHE_HEADERS }
      );
    }
    if (!cleanRegNo) {
      return NextResponse.json(
        { success: false, error: 'Please enter your Register Number.' },
        { status: 400, headers: NO_CACHE_HEADERS }
      );
    }
    if (!cleanPin) {
      return NextResponse.json(
        { success: false, error: 'Please enter your PIN / Password.' },
        { status: 400, headers: NO_CACHE_HEADERS }
      );
    }

    const db = getServerDb();

    // 1. Resolve real Institution UUID & Name cleanly
    // Works with SUPABASE_SERVICE_ROLE_KEY AND with anon key via SECURITY DEFINER RPCs
    let institutionId = '';
    let institutionCode = paddedCode;
    let institutionName = '';

    // 1a. Try SECURITY DEFINER RPC resolve_institution_by_code
    for (const cv of codeVariants) {
      try {
        const { data: rpcInst, error: rpcErr } = await db.rpc('resolve_institution_by_code', {
          p_code: cv,
        });
        if (!rpcErr && rpcInst?.valid && rpcInst?.institution_id) {
          institutionId = String(rpcInst.institution_id);
          institutionCode = String(rpcInst.institution_code || paddedCode);
          institutionName = String(rpcInst.institution_name || '');
          break;
        }
      } catch (_) {}
    }

    // 1b. Try SECURITY DEFINER RPC get_student_portal_sync_data
    if (!institutionId) {
      for (const cv of codeVariants) {
        try {
          const { data: syncRpc, error: syncRpcErr } = await db.rpc('get_student_portal_sync_data', {
            p_institution_code: cv,
            p_institution_id: null,
          });
          if (!syncRpcErr && syncRpc?.success && syncRpc?.institutionId) {
            institutionId = String(syncRpc.institutionId);
            institutionCode = String(syncRpc.institutionCode || paddedCode);
            institutionName = String(syncRpc.institutionName || '');
            break;
          }
        } catch (_) {}
      }
    }

    // 1c. Direct table lookup: institution_code_registry
    if (!institutionId) {
      for (const cv of codeVariants) {
        const { data: regData } = await db
          .from('institution_code_registry')
          .select('institution_id, institution_code, institution_name')
          .eq('institution_code', cv)
          .maybeSingle();

        if (regData?.institution_id) {
          institutionId = String(regData.institution_id);
          institutionCode = String(regData.institution_code || paddedCode);
          institutionName = String(regData.institution_name || '');
          break;
        }
      }
    }

    // 1d. Direct table lookup: profiles
    if (!institutionId) {
      for (const cv of codeVariants) {
        const { data: profData } = await db
          .from('profiles')
          .select('id, institution_code, institution_name')
          .eq('institution_code', cv)
          .maybeSingle();

        if (profData?.id) {
          institutionId = String(profData.id);
          institutionCode = String(profData.institution_code || paddedCode);
          institutionName = String(profData.institution_name || '');
          break;
        }
      }
    }

    // 1e. Fallback: call syncGET directly (uses server store + all fallbacks)
    if (!institutionId) {
      try {
        const fallbackUrl = new URL('/api/student-portal/sync', req.url);
        fallbackUrl.searchParams.set('institutionCode', paddedCode);
        fallbackUrl.searchParams.set('registerNumber', cleanRegNo);
        fallbackUrl.searchParams.set('_t', String(Date.now()));
        const fallbackRes = await syncGET(new NextRequest(fallbackUrl.toString(), { headers: req.headers }));
        const fallbackData = await fallbackRes.json();
        if (fallbackData?.institutionId) {
          institutionId = String(fallbackData.institutionId);
          institutionCode = String(fallbackData.institutionCode || paddedCode);
          institutionName = String(fallbackData.institutionName || '');
        }
      } catch (_) {}
    }

    // Ensure real institution name is pulled from profiles if registry had a generic placeholder
    if (institutionId && (!institutionName || institutionName === 'Institution' || institutionName === 'Guest Profile')) {
      const { data: profRow } = await db
        .from('profiles')
        .select('institution_name')
        .eq('id', institutionId)
        .maybeSingle();
      if (profRow?.institution_name) {
        institutionName = String(profRow.institution_name);
      }
    }

    if (!institutionId) {
      return NextResponse.json(
        {
          success: false,
          error: `Institution Code "${paddedCode}" was not found. Please verify the 3-digit code provided by your college.`,
        },
        { status: 404, headers: NO_CACHE_HEADERS }
      );
    }

    // 2. Call our unified server-side sync route directly to load student, photo, exams, rooms & timetables
    const syncUrl = new URL('/api/student-portal/sync', req.url);
    syncUrl.searchParams.set('institutionCode', institutionCode);
    syncUrl.searchParams.set('institutionId', institutionId);
    syncUrl.searchParams.set('registerNumber', cleanRegNo);
    syncUrl.searchParams.set('_t', String(Date.now()));

    const syncRes = await syncGET(new NextRequest(syncUrl.toString(), { headers: req.headers }));
    const syncData = await syncRes.json();

    const hasStudent = Boolean(syncData?.student || syncData?.masterProfile);
    const hasExams = Array.isArray(syncData?.examinations) && syncData.examinations.length > 0;

    if (!syncData?.success || (!hasStudent && !hasExams)) {
      return NextResponse.json(
        {
          success: false,
          error: `Student with Register Number "${cleanRegNo}" was not found in Institution ${institutionCode} (${institutionName || 'Institution'}).`,
        },
        { status: 404, headers: NO_CACHE_HEADERS }
      );
    }

    // 3. Validate student PIN against Supabase Postgres (saved_allotments -> dutyflow_student_pins_<instId>)
    let isValid = false;
    let isFirstTime = false;

    const { data: pinDoc } = await db
      .from('saved_allotments')
      .select('assignments')
      .eq('id', `dutyflow_student_pins_${institutionId}`)
      .maybeSingle();

    const storedPinRecord = pinDoc?.assignments?.pins?.[cleanRegNo];
    const hasCustomPin = Boolean(storedPinRecord?.pinHash && storedPinRecord?.salt);

    if (hasCustomPin) {
      // Custom PIN exists in Supabase — strictly accept ONLY the custom PIN (never default 1234)
      const candidateHash = sha256Pin(cleanPin, String(storedPinRecord.salt));
      isValid = candidateHash === String(storedPinRecord.pinHash);
    } else {
      const cleanRegLower = cleanRegNo.toLowerCase();
      const cleanPinLower = cleanPin.toLowerCase();
      const lastFour = cleanRegNo.length >= 4 ? cleanRegNo.slice(-4) : cleanRegNo;
      if (
        cleanPin === DEFAULT_STUDENT_PIN ||
        cleanPinLower === cleanRegLower ||
        cleanPin === lastFour
      ) {
        isValid = true;
        isFirstTime = true;
      }
    }

    if (!isValid) {
      return NextResponse.json(
        {
          success: false,
          error: hasCustomPin
            ? 'Incorrect PIN. The default PIN (1234) is no longer active because you have set a custom PIN.'
            : `Incorrect Password / PIN. For first-time login, use the default PIN ${DEFAULT_STUDENT_PIN}.`,
        },
        { status: 401, headers: NO_CACHE_HEADERS }
      );
    }

    const finalInstName =
      (syncData.institutionName && syncData.institutionName !== 'Institution'
        ? syncData.institutionName
        : institutionName) || 'Seshadripuram Independent Pre-University College';

    const resolvedName =
      syncData.masterProfile?.name ||
      syncData.student?.name ||
      syncData.examinations?.[0]?.studentName ||
      cleanRegNo;

    const session = {
      registerNumber: cleanRegNo,
      studentName: resolvedName,
      section:
        syncData.masterProfile?.className ||
        syncData.student?.section ||
        syncData.examinations?.[0]?.section ||
        'A',
      courseStream:
        syncData.masterProfile?.stream ||
        syncData.subject?.code ||
        syncData.subject?.name ||
        'Academic Course',
      combination: syncData.masterProfile?.combination || undefined,
      language: syncData.masterProfile?.language || undefined,
      photoUrl: syncData.masterProfile?.photoUrl || undefined,
      photoUpdatedAt: syncData.masterProfile?.photoUpdatedAt || undefined,
      institutionCode,
      institutionId,
      institutionName: finalInstName,
      loginAt: new Date().toISOString(),
      role: 'student' as const,
    };

    return NextResponse.json(
      {
        success: true,
        isFirstTime,
        session,
        syncData: {
          ...syncData,
          institutionName: finalInstName,
        },
      },
      { headers: NO_CACHE_HEADERS }
    );
  } catch (err: any) {
    console.error('Error in student-portal login API:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Internal server error during login.' },
      { status: 500, headers: NO_CACHE_HEADERS }
    );
  }
}
