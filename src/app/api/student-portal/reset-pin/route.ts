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

const MONTH_MAP: Record<string, string> = {
  jan: '01', january: '01',
  feb: '02', february: '02',
  mar: '03', march: '03',
  apr: '04', april: '04',
  may: '05',
  jun: '06', june: '06',
  jul: '07', july: '07',
  aug: '08', august: '08',
  sep: '09', sept: '09', september: '09',
  oct: '10', october: '10',
  nov: '11', november: '11',
  dec: '12', december: '12',
};

/**
 * Timezone-safe DOB normalizer strictly returning plain calendar date 'YYYY-MM-DD'
 * using string/regex parsing — never wrapping in `new Date(...)` to avoid UTC shifts.
 */
function normalizeDobPlain(raw?: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  const s = String(raw).trim();
  if (!s) return null;

  // YYYY-MM-DD (optionally with trailing T... timestamp — take date portion literally)
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T\s].*)?$/);
  if (m) {
    const yyyy = m[1];
    const mm = m[2].padStart(2, '0');
    const dd = m[3].padStart(2, '0');
    if (Number(mm) >= 1 && Number(mm) <= 12 && Number(dd) >= 1 && Number(dd) <= 31) {
      return `${yyyy}-${mm}-${dd}`;
    }
  }

  // DD-MM-YYYY / DD.MM.YYYY / DD/MM/YYYY
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (m) {
    const dd = m[1].padStart(2, '0');
    const mm = m[2].padStart(2, '0');
    const yyyy = m[3];
    if (Number(mm) >= 1 && Number(mm) <= 12 && Number(dd) >= 1 && Number(dd) <= 31) {
      return `${yyyy}-${mm}-${dd}`;
    }
  }

  // DD-MMM-YYYY / DD MMM YYYY
  m = s.match(/^(\d{1,2})[-/\s]+([A-Za-z]+)[-/\s,]+(\d{4})$/);
  if (m) {
    const dd = m[1].padStart(2, '0');
    const mm = MONTH_MAP[m[2].toLowerCase()];
    const yyyy = m[3];
    if (mm && Number(dd) >= 1 && Number(dd) <= 31) {
      return `${yyyy}-${mm}-${dd}`;
    }
  }

  return null;
}

function normalizeRegKey(val?: unknown): string {
  return String(val ?? '').trim().replace(/\s+/g, '').toUpperCase();
}

function getStudentReg(student: any): string {
  return normalizeRegKey(
    student?.registerNumber ||
      student?.register_number ||
      student?.regNo ||
      student?.reg_no ||
      student?.rollNo ||
      student?.rollNumber ||
      student?.roll_number ||
      student?.admissionNo ||
      student?.admission_no ||
      ''
  );
}

function getStudentDobRaw(student: any): unknown {
  return student?.dob ?? student?.dateOfBirth ?? student?.date_of_birth ?? student?.DOB ?? null;
}

async function resolveInstitution(db: ReturnType<typeof getServerDb>, codeVariants: string[]) {
  for (const cv of codeVariants) {
    try {
      const { data: rpcInst, error: rpcErr } = await db.rpc('resolve_institution_by_code', {
        p_code: cv,
      });
      if (!rpcErr && rpcInst?.valid && rpcInst?.institution_id) {
        return {
          institutionId: String(rpcInst.institution_id),
          institutionCode: String(rpcInst.institution_code || cv),
          institutionName: String(rpcInst.institution_name || 'Institution'),
        };
      }
    } catch (_) {}
  }

  for (const cv of codeVariants) {
    const { data: regData } = await db
      .from('institution_code_registry')
      .select('institution_id, institution_code, institution_name')
      .eq('institution_code', cv)
      .maybeSingle();
    if (regData?.institution_id) {
      return {
        institutionId: String(regData.institution_id),
        institutionCode: String(regData.institution_code || cv),
        institutionName: String(regData.institution_name || 'Institution'),
      };
    }
  }

  for (const cv of codeVariants) {
    const { data: profData } = await db
      .from('profiles')
      .select('id, institution_code, institution_name')
      .eq('institution_code', cv)
      .maybeSingle();
    if (profData?.id) {
      return {
        institutionId: String(profData.id),
        institutionCode: String(profData.institution_code || cv),
        institutionName: String(profData.institution_name || 'Institution'),
      };
    }
  }

  return null;
}

function findStudentInWorkspace(workspace: any, targetReg: string): any | null {
  if (!workspace || !targetReg) return null;

  // Prefer master profiles list where DOB is stored
  const masterLists: any[][] = [];
  if (Array.isArray(workspace.studentMasterProfiles)) masterLists.push(workspace.studentMasterProfiles);
  if (Array.isArray(workspace.masterStudents)) masterLists.push(workspace.masterStudents);
  if (Array.isArray(workspace.students)) masterLists.push(workspace.students);

  for (const list of masterLists) {
    const match = list.find((s) => getStudentReg(s) === targetReg);
    if (match) return match;
  }

  // Fallback: scan studentsBySubject map
  if (workspace.studentsBySubject && typeof workspace.studentsBySubject === 'object') {
    for (const list of Object.values(workspace.studentsBySubject)) {
      if (!Array.isArray(list)) continue;
      const match = list.find((s: any) => getStudentReg(s) === targetReg);
      if (match) return match;
    }
  }

  return null;
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const action: 'verify' | 'reset' = body.action === 'reset' ? 'reset' : 'verify';
    const rawCode = String(body.institutionCode || '').trim();
    const codeVariants = buildCodeVariants(rawCode);
    const paddedCode = codeVariants.find((v) => v.length === 3) || rawCode.padStart(3, '0');
    const cleanRegNo = normalizeRegKey(body.registerNumber);
    const submittedDob = normalizeDobPlain(body.dob);

    if (!rawCode) {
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
    if (!submittedDob) {
      return NextResponse.json(
        { success: false, error: 'Please enter a valid Date of Birth.' },
        { status: 400, headers: NO_CACHE_HEADERS }
      );
    }

    const db = getServerDb();

    // 1. Resolve Institution
    const inst = await resolveInstitution(db, codeVariants);
    if (!inst) {
      return NextResponse.json(
        {
          success: false,
          error: `Institution Code "${paddedCode}" was not found. Please verify your 3-digit college code.`,
        },
        { status: 404, headers: NO_CACHE_HEADERS }
      );
    }

    // 2. Fetch Institution Workspace (server-side only — DOB never sent to browser)
    const { data: wsRow, error: wsErr } = await db
      .from('saved_allotments')
      .select('assignments')
      .eq('id', `dutyflow_workspace_${inst.institutionId}`)
      .maybeSingle();

    if (wsErr) {
      console.error('Error fetching workspace during PIN reset:', wsErr.message);
      return NextResponse.json(
        { success: false, error: 'Unable to verify student records right now. Please try again.' },
        { status: 500, headers: NO_CACHE_HEADERS }
      );
    }

    const student = findStudentInWorkspace(wsRow?.assignments?.workspace, cleanRegNo);
    if (!student) {
      return NextResponse.json(
        {
          success: false,
          error: `Student with Register Number "${cleanRegNo}" was not found in Institution ${inst.institutionCode}.`,
        },
        { status: 404, headers: NO_CACHE_HEADERS }
      );
    }

    // 3. Timezone-safe DOB comparison
    const storedDobIso = normalizeDobPlain(getStudentDobRaw(student));
    if (!storedDobIso) {
      return NextResponse.json(
        {
          success: false,
          error: 'Your Date of Birth is not on record. Please contact the Examination Office to reset your PIN.',
        },
        { status: 422, headers: NO_CACHE_HEADERS }
      );
    }

    if (storedDobIso !== submittedDob) {
      return NextResponse.json(
        {
          success: false,
          error: 'The Date of Birth entered does not match our records. Please check and try again.',
        },
        { status: 401, headers: NO_CACHE_HEADERS }
      );
    }

    const studentName = String(student.name || student.studentName || cleanRegNo).trim();

    if (action === 'verify') {
      return NextResponse.json(
        {
          success: true,
          verified: true,
          studentName,
        },
        { headers: NO_CACHE_HEADERS }
      );
    }

    // 4. action === 'reset' — Validate and persist new 4-digit PIN
    const newPin = String(body.newPin || '').trim();
    const confirmPin = String(body.confirmPin || '').trim();

    if (!/^\d{4}$/.test(newPin)) {
      return NextResponse.json(
        { success: false, error: 'Your new PIN must be exactly 4 numeric digits.' },
        { status: 400, headers: NO_CACHE_HEADERS }
      );
    }
    if (newPin !== confirmPin) {
      return NextResponse.json(
        { success: false, error: 'New PIN and Confirm PIN do not match.' },
        { status: 400, headers: NO_CACHE_HEADERS }
      );
    }

    const docId = `dutyflow_student_pins_${inst.institutionId}`;
    const { data: existingPinsRow } = await db
      .from('saved_allotments')
      .select('assignments')
      .eq('id', docId)
      .maybeSingle();

    const currentPins =
      existingPinsRow?.assignments?.pins && typeof existingPinsRow.assignments.pins === 'object'
        ? existingPinsRow.assignments.pins
        : {};

    const salt = randomBytes(16).toString('hex');
    const pinHash = sha256Pin(newPin, salt);
    const now = new Date().toISOString();

    const updatedPins = {
      ...currentPins,
      [cleanRegNo]: {
        pinHash,
        salt,
        registerNumber: cleanRegNo,
        institutionId: inst.institutionId,
        updatedAt: now,
      },
    };

    const { data: savedRows, error: upsertErr } = await db
      .from('saved_allotments')
      .upsert(
        {
          id: docId,
          user_id: inst.institutionId,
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
      const { data: rpcRes, error: rpcErr } = await db.rpc('save_student_portal_pin', {
        p_institution_id: inst.institutionId,
        p_register_no: cleanRegNo,
        p_pin_hash: pinHash,
        p_salt: salt,
      });

      if (rpcErr || !rpcRes?.success) {
        const finalErr =
          rpcErr?.message ||
          rpcRes?.error ||
          upsertErr?.message ||
          'Failed to save your new PIN. Please run supabase/migrations/20261227_save_student_pin_rpc.sql or configure SUPABASE_SERVICE_ROLE_KEY.';
        console.error('Error saving reset student PIN:', finalErr);
        return NextResponse.json(
          { success: false, error: finalErr },
          { status: 500, headers: NO_CACHE_HEADERS }
        );
      }
    }

    return NextResponse.json(
      {
        success: true,
        studentName,
        message: 'Your PIN has been reset successfully. You can now sign in with your new 4-digit PIN.',
      },
      { headers: NO_CACHE_HEADERS }
    );
  } catch (err: any) {
    console.error('Error in student-portal reset-pin API:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Internal server error during PIN reset.' },
      { status: 500, headers: NO_CACHE_HEADERS }
    );
  }
}
