import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export interface AttendanceEditEntry {
  id: string;
  userId: string;
  sessionId: string;
  examName: string;
  examDate: string;
  sessionTime: string;
  roomNo: string;
  bench: string;
  studentName: string;
  rollNo: string;
  section: string;
  subject: string;
  initialStatus: 'Present' | 'Absent';
  finalStatus: 'Present' | 'Absent';
  reason: string;
  requestedBy: string;
  requestedByEmail?: string;
  editedAt: string;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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

function mapRowToEntry(row: any): AttendanceEditEntry {
  return {
    id: row.id,
    userId: row.user_id || row.userId || '',
    sessionId: row.session_id || row.sessionId || '',
    examName: row.exam_name || row.examName || '',
    examDate: row.exam_date || row.examDate || '',
    sessionTime: row.session_time || row.sessionTime || '',
    roomNo: String(row.room_no || row.roomNo || ''),
    bench: row.bench || '—',
    studentName: row.student_name || row.studentName || '',
    rollNo: row.roll_no || row.rollNo || '',
    section: row.section || '',
    subject: row.subject || '',
    initialStatus: row.initial_status || row.initialStatus || 'Absent',
    finalStatus: row.final_status || row.finalStatus || 'Present',
    reason: row.reason || '',
    requestedBy: row.requested_by || row.requestedBy || '',
    requestedByEmail: row.requested_by_email || row.requestedByEmail || undefined,
    editedAt: row.edited_at || row.editedAt || new Date().toISOString(),
  };
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const userId = (searchParams.get('userId') || '').trim();
    const sessionId = (searchParams.get('sessionId') || '').trim();

    if (!userId || !UUID_REGEX.test(userId)) {
      return NextResponse.json({ success: true, edits: [] });
    }

    const db = getServerDb();

    // 1. Primary table: public.attendance_edits
    let query = db
      .from('attendance_edits')
      .select('*')
      .eq('user_id', userId)
      .order('edited_at', { ascending: true });
    if (sessionId) query = query.eq('session_id', sessionId);

    const { data, error } = await query;
    if (!error && Array.isArray(data)) {
      return NextResponse.json({
        success: true,
        edits: data.map(mapRowToEntry),
      });
    }

    // 2. Fallback store inside saved_allotments if table migration not yet applied
    const { data: fallbackDoc } = await db
      .from('saved_allotments')
      .select('assignments')
      .eq('id', `dutyflow_attendance_edits_${userId}`)
      .maybeSingle();

    const list: AttendanceEditEntry[] = Array.isArray(fallbackDoc?.assignments?.edits)
      ? fallbackDoc.assignments.edits.map(mapRowToEntry)
      : [];

    const filtered = sessionId ? list.filter((e) => e.sessionId === sessionId) : list;
    return NextResponse.json({ success: true, edits: filtered });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, edits: [], error: err?.message || 'Failed to load attendance edits.' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const now = new Date().toISOString();
    const userId = String(body.userId || '').trim();
    const reason = String(body.reason || '').trim();

    if (!reason) {
      return NextResponse.json({ success: false, error: 'Enter reason' }, { status: 400 });
    }

    const entry: AttendanceEditEntry = {
      id: body.id || `att-edit-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      userId,
      sessionId: String(body.sessionId || ''),
      examName: String(body.examName || ''),
      examDate: String(body.examDate || ''),
      sessionTime: String(body.sessionTime || ''),
      roomNo: String(body.roomNo || '').trim(),
      bench: String(body.bench || '—'),
      studentName: String(body.studentName || ''),
      rollNo: String(body.rollNo || '').trim().toUpperCase(),
      section: String(body.section || ''),
      subject: String(body.subject || ''),
      initialStatus: body.initialStatus === 'Present' ? 'Present' : 'Absent',
      finalStatus: body.finalStatus === 'Present' ? 'Present' : 'Absent',
      reason,
      requestedBy: String(body.requestedBy || 'Allocated Invigilator'),
      requestedByEmail: body.requestedByEmail ? String(body.requestedByEmail).trim() : undefined,
      editedAt: now,
    };

    const db = getServerDb();
    let persisted = false;

    if (userId && UUID_REGEX.test(userId)) {
      // 1. Insert into immutable public.attendance_edits table
      const { error: insertErr } = await db.from('attendance_edits').insert({
        id: entry.id,
        user_id: userId,
        session_id: entry.sessionId,
        exam_name: entry.examName,
        exam_date: entry.examDate,
        session_time: entry.sessionTime,
        room_no: entry.roomNo,
        bench: entry.bench,
        student_name: entry.studentName,
        roll_no: entry.rollNo,
        section: entry.section,
        subject: entry.subject,
        initial_status: entry.initialStatus,
        final_status: entry.finalStatus,
        reason: entry.reason,
        requested_by: entry.requestedBy,
        requested_by_email: entry.requestedByEmail || null,
        edited_at: entry.editedAt,
      });

      if (!insertErr) {
        persisted = true;
      } else {
        // 2. Fallback persistence in saved_allotments if table migration not yet applied
        const docId = `dutyflow_attendance_edits_${userId}`;
        const { data: existing } = await db
          .from('saved_allotments')
          .select('assignments')
          .eq('id', docId)
          .maybeSingle();

        const currentEdits = Array.isArray(existing?.assignments?.edits)
          ? existing.assignments.edits
          : [];

        const { error: upsertErr } = await db.from('saved_allotments').upsert({
          id: docId,
          user_id: userId,
          name: 'Attendance Edits Audit Log',
          status: 'Published',
          invigilators: [],
          examinations: [],
          assignments: {
            _record_type: 'AttendanceEdits',
            edits: [...currentEdits, entry],
            updatedAt: now,
          },
          created_at: now,
          updated_at: now,
        });
        persisted = !upsertErr;
      }
    }

    // 3. Automated confirmation email to allocated invigilator via SendGrid
    let emailSent = false;
    let emailNote = '';
    const apiKey = (process.env.SENDGRID_API_KEY || '').trim().replace(/^["']|["']$/g, '');
    const fromEmail = (process.env.SENDGRID_FROM_EMAIL || '').trim().replace(/^["']|["']$/g, '');

    if (entry.requestedByEmail && apiKey && fromEmail) {
      const subject = `Attendance Update Confirmation – Room ${entry.roomNo}`;
      const textBody = [
        `Dear ${entry.requestedBy},`,
        '',
        `As per your request, the attendance status of ${entry.studentName} (${entry.rollNo}) in Examination Room ${entry.roomNo} has been updated from ${entry.initialStatus} to ${entry.finalStatus} by the Central Room / Admin.`,
        `Reason Recorded: ${entry.reason}`,
        '',
        'If you did not request this change, please report it to the Central Examination Room immediately.',
        '',
        'Regards,',
        'Central Examination Room – DutyFlow',
      ].join('\n');

      try {
        const sgRes = await fetch('https://api.sendgrid.com/v3/mail/send', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            personalizations: [{ to: [{ email: entry.requestedByEmail, name: entry.requestedBy }] }],
            from: { email: fromEmail, name: 'Central Examination Room – DutyFlow' },
            subject,
            content: [{ type: 'text/plain', value: textBody }],
          }),
        });
        if (sgRes.ok) {
          emailSent = true;
          emailNote = `Confirmation email sent to ${entry.requestedByEmail}.`;
        } else {
          emailNote = `Email dispatch returned HTTP ${sgRes.status}.`;
        }
      } catch (mailErr: any) {
        emailNote = mailErr?.message || 'Email dispatch failed.';
      }
    } else if (!entry.requestedByEmail) {
      emailNote = 'No email address found for this invigilator; audit entry saved.';
    } else {
      emailNote = 'SendGrid not configured; audit entry saved.';
    }

    return NextResponse.json({
      success: true,
      persisted,
      edit: entry,
      emailSent,
      emailNote,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to record attendance edit.' },
      { status: 500 }
    );
  }
}
