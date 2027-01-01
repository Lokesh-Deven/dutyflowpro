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
      .select('id, name, status, invigilators, examinations, assignments, created_at')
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
    let attendanceSubmissions: any[] = [];

    for (const row of rows || []) {
      const rowId = String(row.id || '');
      const recType = String(row.assignments?._record_type || '');

      if (rowId === `dutyflow_attendance_${instId}` || recType === 'RoomAttendanceSync') {
        if (Array.isArray(row.assignments?.attendanceSubmissions)) {
          attendanceSubmissions = row.assignments.attendanceSubmissions;
        }
        continue;
      }

      if (recType === 'SeatingAllocation' || row.assignments?.seatingAllocation) {
        const alloc = row.assignments?.seatingAllocation;
        if (alloc && alloc.id) {
          allocations.push(alloc);
        }
        continue;
      }

      if (
        rowId !== `dutyflow_workspace_${instId}` &&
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
        savedAllotments.push({
          id: row.id,
          name: row.name,
          status: row.status || 'Draft',
          invigilators: row.invigilators || [],
          examinations: row.examinations || [],
          assignments: row.assignments || {},
          createdAt: row.created_at,
          roomAllocations:
            row.assignments?._room_allocations ||
            row.assignments?.roomAllocations ||
            undefined,
        });
      }
    }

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
        savedAllotments,
        attendanceSubmissions,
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
