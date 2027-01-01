import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { getKioskSessionFromRequest } from '@/lib/admin-attendance-kiosk-auth';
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

export async function GET(req: NextRequest) {
  const session = getKioskSessionFromRequest(req);
  if (!session) {
    return NextResponse.json(
      { success: false, error: 'Unauthorized kiosk session.' },
      { status: 401, headers: NO_CACHE_HEADERS }
    );
  }

  try {
    const db = getServerDb();
    const instId = session.institutionId;

    const { data: rows, error } = await db
      .from('saved_allotments')
      .select('*')
      .eq('user_id', instId)
      .order('created_at', { ascending: false });

    if (error) {
      return NextResponse.json(
        { success: false, error: error.message },
        { status: 500, headers: NO_CACHE_HEADERS }
      );
    }

    const allocations: any[] = [];
    const savedAllotments: any[] = [];
    let activeAllotmentId: string | null = null;
    let attendanceSubmissions: any[] = [];
    let replacedInvigilators: Record<string, { id: string; name: string; replacedAt?: string }> = {};
    const invigilatorMap = new Map<string, { id: string; name: string; designation?: string }>();

    const addInv = (id?: any, name?: any, designation?: any) => {
      const cleanName = String(name || '').trim();
      if (!cleanName) return;
      const key = cleanName.toLowerCase();
      if (!invigilatorMap.has(key)) {
        invigilatorMap.set(key, {
          id: String(id || cleanName),
          name: cleanName,
          designation: designation ? String(designation).trim() : undefined,
        });
      }
    };

    for (const row of rows || []) {
      const rowId = String(row.id || '');
      const recType = String(row.assignments?._record_type || '');

      if (rowId === `dutyflow_workspace_${instId}` || recType === 'WorkspaceSync') {
        const wsActiveId = row.assignments?.workspace?.activeAllotmentId;
        if (wsActiveId) activeAllotmentId = String(wsActiveId);
        continue;
      }

      if (rowId === `dutyflow_attendance_${instId}` || recType === 'RoomAttendanceSync') {
        if (Array.isArray(row.assignments?.attendanceSubmissions)) {
          attendanceSubmissions = row.assignments.attendanceSubmissions;
        }
        if (
          row.assignments?.replacedInvigilators &&
          typeof row.assignments.replacedInvigilators === 'object'
        ) {
          replacedInvigilators = row.assignments.replacedInvigilators;
        }
        continue;
      }

      if (Array.isArray(row.invigilators)) {
        for (const inv of row.invigilators) {
          addInv(inv?.id, inv?.name, inv?.designation);
        }
      }

      if (recType === 'SeatingAllocation' || row.assignments?.seatingAllocation) {
        const alloc = row.assignments?.seatingAllocation;
        if (alloc && alloc.id) {
          allocations.push(alloc);
        }
        continue;
      }

      if (
        !rowId.startsWith('dutyflow_workspace_') &&
        !rowId.startsWith('dutyflow_hallticket_room_sync_') &&
        !rowId.startsWith('dutyflow_student_pins_') &&
        !rowId.startsWith('dutyflow_invigilator_pins_') &&
        !rowId.startsWith('dutyflow_duty_reminders_') &&
        !rowId.startsWith('alloc-') &&
        !rowId.startsWith('tt-') &&
        recType !== 'HallTicketRoomSync' &&
        recType !== 'StudentPins' &&
        recType !== 'InvigilatorPins' &&
        recType !== 'DutyReminderSync' &&
        recType !== 'ExaminationTimetable'
      ) {
        const rawAssignments = row.assignments || {};
        const roomAllocations =
          row.room_allocations ||
          rawAssignments._room_allocations ||
          rawAssignments.roomAllocations ||
          rawAssignments.room_allocations ||
          undefined;

        savedAllotments.push({
          id: row.id,
          name: row.name,
          status: row.status || 'Draft',
          invigilators: Array.isArray(row.invigilators) ? row.invigilators : [],
          examinations: Array.isArray(row.examinations) ? row.examinations : [],
          assignments: rawAssignments,
          createdAt: row.created_at,
          roomAllocations,
        });
      }
    }

    const activeAllotment =
      (activeAllotmentId
        ? savedAllotments.find((a) => String(a.id) === activeAllotmentId)
        : null) ||
      savedAllotments.find((a) => a.roomAllocations && Object.keys(a.roomAllocations).length > 0) ||
      savedAllotments[0] ||
      null;

    // Also pull from profiles.invigilator_directory if available
    const { data: profileRow } = await db
      .from('profiles')
      .select('invigilator_directory')
      .eq('id', instId)
      .maybeSingle();

    if (Array.isArray((profileRow as any)?.invigilator_directory)) {
      for (const inv of (profileRow as any).invigilator_directory) {
        addInv(inv?.id, inv?.name, inv?.designation);
      }
    }

    const invigilatorDirectory = Array.from(invigilatorMap.values()).sort((a, b) =>
      a.name.localeCompare(b.name)
    );

    return NextResponse.json(
      {
        success: true,
        session: {
          institutionId: session.institutionId,
          institutionName: session.institutionName,
          institutionCode: session.institutionCode,
          adminEmail: session.adminEmail,
          role: session.role,
        },
        allocations,
        activeAllotment,
        savedAllotments,
        attendanceSubmissions,
        replacedInvigilators,
        invigilatorDirectory,
      },
      { headers: NO_CACHE_HEADERS }
    );
  } catch (err: any) {
    console.error('Error in admin-attendance data API:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to load attendance data.' },
      { status: 500, headers: NO_CACHE_HEADERS }
    );
  }
}
