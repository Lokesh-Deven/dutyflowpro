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
    const sessionId = String(body?.sessionId || '').trim();
    const roomNo = String(body?.roomNo || '').trim();
    const date = String(body?.date || '').trim();
    const newInvigilatorId = String(body?.newInvigilatorId || '').trim();
    const newInvigilatorName = String(body?.newInvigilatorName || '').trim();

    if (!sessionId || !roomNo || !newInvigilatorName) {
      return NextResponse.json(
        { success: false, error: 'Missing room, session, or replacement invigilator details.' },
        { status: 400, headers: NO_CACHE_HEADERS }
      );
    }

    const db = getServerDb();
    const instId = session.institutionId;
    const rowId = `dutyflow_attendance_${instId}`;
    const now = new Date().toISOString();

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
    const currentReplaced =
      existing?.assignments?.replacedInvigilators &&
      typeof existing.assignments.replacedInvigilators === 'object'
        ? existing.assignments.replacedInvigilators
        : {};
    const currentSubmissions: any[] = Array.isArray(
      existing?.assignments?.attendanceSubmissions
    )
      ? existing.assignments.attendanceSubmissions
      : [];

    const replaceKey = `${sessionId}__${roomNo}`;
    const nextReplaced = {
      ...currentReplaced,
      [replaceKey]: {
        id: newInvigilatorId || newInvigilatorName,
        name: newInvigilatorName,
        replacedAt: now,
      },
    };

    // Sync existing submission's invigilator name/id if attendance already exists for this room/session
    const targetRoomLower = roomNo.toLowerCase();
    const nextSubmissions = currentSubmissions.map((s) => {
      const matchesRoom = String(s?.roomNo || '').trim().toLowerCase() === targetRoomLower;
      const matchesSession =
        (s?.examinationId && String(s.examinationId).trim() === sessionId) ||
        (date && s?.date && String(s.date).trim() === date);
      if (matchesRoom && matchesSession) {
        return {
          ...s,
          invigilatorId: newInvigilatorId || newInvigilatorName,
          invigilatorName: newInvigilatorName,
        };
      }
      return s;
    });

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
            replacedInvigilators: nextReplaced,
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
          error: error?.message || 'Failed to save replacement invigilator.',
        },
        { status: 500, headers: NO_CACHE_HEADERS }
      );
    }

    return NextResponse.json(
      {
        success: true,
        replaceKey,
        replacedInvigilators: nextReplaced,
        attendanceSubmissions: nextSubmissions,
      },
      { headers: NO_CACHE_HEADERS }
    );
  } catch (err: any) {
    console.error('Error in replace-invigilator API:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to replace invigilator.' },
      { status: 500, headers: NO_CACHE_HEADERS }
    );
  }
}
