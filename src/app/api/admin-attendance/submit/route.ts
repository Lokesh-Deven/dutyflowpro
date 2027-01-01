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

export async function POST(req: NextRequest) {
  const session = getKioskSessionFromRequest(req);
  if (!session) {
    return NextResponse.json(
      { success: false, error: 'Unauthorized kiosk session.' },
      { status: 401, headers: NO_CACHE_HEADERS }
    );
  }

  try {
    const body = await req.json().catch(() => ({}));
    const submission = body?.submission;
    if (!submission || !submission.roomNo || !Array.isArray(submission.records)) {
      return NextResponse.json(
        { success: false, error: 'Invalid attendance submission payload.' },
        { status: 400, headers: NO_CACHE_HEADERS }
      );
    }

    const db = getServerDb();
    const instId = session.institutionId;
    const rowId = `dutyflow_attendance_${instId}`;

    const { data: existing } = await db
      .from('saved_allotments')
      .select('assignments')
      .eq('id', rowId)
      .maybeSingle();

    const currentPublishMap =
      existing?.assignments?.roomPublishMap &&
      typeof existing.assignments.roomPublishMap === 'object'
        ? existing.assignments.roomPublishMap
        : {};
    const currentSubmissions: any[] = Array.isArray(
      existing?.assignments?.attendanceSubmissions
    )
      ? existing.assignments.attendanceSubmissions
      : [];

    // Replace existing submission for the same duty/room/session or prepend
    const nextSubmissions = [
      submission,
      ...currentSubmissions.filter(
        (s) =>
          s.dutyId !== submission.dutyId &&
          s.id !== submission.id &&
          !(
            String(s.roomNo).trim() === String(submission.roomNo).trim() &&
            s.examinationId === submission.examinationId &&
            s.date === submission.date
          )
      ),
    ];

    const now = new Date().toISOString();
    const { data: savedRows, error } = await db
      .from('saved_allotments')
      .upsert(
        {
          id: rowId,
          user_id: instId,
          name: 'Room Attendance & Publishing Sync',
          status: 'Published',
          invigilators: [],
          examinations: [],
          assignments: {
            _record_type: 'RoomAttendanceSync',
            roomPublishMap: currentPublishMap,
            attendanceSubmissions: nextSubmissions,
            updatedAt: now,
          },
          created_at: now,
          updated_at: now,
        },
        { onConflict: 'id' }
      )
      .select('id');

    if (error || !savedRows || savedRows.length === 0) {
      return NextResponse.json(
        {
          success: false,
          error:
            error?.message ||
            'Could not save attendance to Supabase. Please try again.',
        },
        { status: 500, headers: NO_CACHE_HEADERS }
      );
    }

    return NextResponse.json(
      { success: true, submission, attendanceSubmissions: nextSubmissions },
      { headers: NO_CACHE_HEADERS }
    );
  } catch (err: any) {
    console.error('Error in admin-attendance submit API:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to submit attendance.' },
      { status: 500, headers: NO_CACHE_HEADERS }
    );
  }
}
