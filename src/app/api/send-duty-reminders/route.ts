import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import {
  DutyReminderConfig,
  DutyReminderEmailItem,
  DutyReminderLogEntry,
  DutyReminderSchedule,
  sendDutyReminderEmails,
} from '@/lib/sendgrid';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function getServerSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (url && serviceKey) {
    return createClient(url, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return supabase;
}

async function readReminderState(
  db: ReturnType<typeof getServerSupabase>,
  institutionId: string
): Promise<{ config: DutyReminderConfig; logs: Record<string, DutyReminderLogEntry> }> {
  const defaultState = {
    config: { enabled: false, schedule: 'evening_before' as DutyReminderSchedule },
    logs: {} as Record<string, DutyReminderLogEntry>,
  };
  if (!institutionId || !UUID_REGEX.test(institutionId)) return defaultState;

  try {
    const { data } = await db
      .from('saved_allotments')
      .select('assignments')
      .eq('id', `dutyflow_duty_reminders_${institutionId}`)
      .maybeSingle();

    if (data?.assignments) {
      return {
        config: data.assignments.config || defaultState.config,
        logs: data.assignments.logs || {},
      };
    }
  } catch (_) {}

  return defaultState;
}

async function writeReminderState(
  db: ReturnType<typeof getServerSupabase>,
  institutionId: string,
  config: DutyReminderConfig,
  logs: Record<string, DutyReminderLogEntry>
): Promise<{ error?: string }> {
  if (!institutionId || !UUID_REGEX.test(institutionId)) {
    return { error: 'Valid institutionId is required.' };
  }
  const now = new Date().toISOString();
  try {
    const { error } = await db.from('saved_allotments').upsert({
      id: `dutyflow_duty_reminders_${institutionId}`,
      user_id: institutionId,
      name: 'Duty Email Reminders Sync',
      status: 'Published',
      invigilators: [],
      examinations: [],
      assignments: {
        _record_type: 'DutyReminderSync',
        config,
        logs,
        updatedAt: now,
      },
      created_at: now,
      updated_at: now,
    });
    if (error) return { error: error.message };
    return {};
  } catch (err: any) {
    return { error: err?.message || 'Failed to persist reminder state.' };
  }
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const institutionId = (searchParams.get('institutionId') || '').trim();
  if (!institutionId) {
    return NextResponse.json({ success: false, error: 'institutionId is required' }, { status: 400 });
  }

  const db = getServerSupabase();
  const state = await readReminderState(db, institutionId);
  return NextResponse.json({
    success: true,
    config: state.config,
    logs: state.logs,
  });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const action = (body.action || '').trim();
    const institutionId = (body.institutionId || '').trim();
    const collegeName = (body.collegeName || '').trim();
    const db = getServerSupabase();

    if (action === 'save-config') {
      const state = await readReminderState(db, institutionId);
      const nextConfig: DutyReminderConfig = {
        enabled: Boolean(body.config?.enabled),
        schedule: body.config?.schedule || 'evening_before',
      };
      const res = await writeReminderState(db, institutionId, nextConfig, state.logs);
      if (res.error) {
        return NextResponse.json({ success: false, error: res.error }, { status: 500 });
      }
      return NextResponse.json({ success: true, config: nextConfig, logs: state.logs });
    }

    if (action === 'send-test') {
      const testEmail = (body.testEmail || '').trim();
      if (!testEmail || !testEmail.includes('@')) {
        return NextResponse.json(
          { success: false, error: 'Please provide a valid test recipient email address.' },
          { status: 400 }
        );
      }

      const sampleItem: DutyReminderEmailItem = body.sampleItem || {
        dutyKey: 'test-preview',
        to: testEmail,
        invigilatorName: 'Prof. Sample Invigilator',
        designation: 'Assistant Professor',
        role: 'Invigilator',
        examName: body.examName || 'Examination',
        dateDDMMYYYY: body.dateDDMMYYYY || '10.12.2026',
        day: body.day || 'Thursday',
        subject: body.subject || 'Physics (33)',
        sessionTimings: body.sessionTimings || '09:30 AM – 12:30 PM',
        roomNo: '106',
      };
      sampleItem.to = testEmail;

      const summary = await sendDutyReminderEmails({
        items: [sampleItem],
        collegeName,
      });

      return NextResponse.json(summary, { status: summary.sent > 0 ? 200 : 500 });
    }

    if (action === 'send-now') {
      const items: DutyReminderEmailItem[] = Array.isArray(body.items) ? body.items : [];
      const signatures: Record<string, string> = body.signatures || {};

      if (items.length === 0) {
        return NextResponse.json(
          { success: false, error: 'No assigned invigilators or relievers found for this session.' },
          { status: 400 }
        );
      }

      const state = await readReminderState(db, institutionId);
      const nextLogs = { ...state.logs };

      // Filter out duties already sent with identical room/date/timing signature
      const pendingItems: DutyReminderEmailItem[] = [];
      let skippedAlreadySent = 0;

      for (const item of items) {
        const existing = nextLogs[item.dutyKey];
        const sig = signatures[item.dutyKey] || `${item.roomNo}|${item.dateDDMMYYYY}|${item.sessionTimings}`;
        if (existing?.reminder_sent_at && existing?.signature === sig) {
          skippedAlreadySent++;
          continue;
        }
        pendingItems.push(item);
      }

      if (pendingItems.length === 0) {
        return NextResponse.json({
          success: true,
          total: items.length,
          sent: 0,
          failed: 0,
          missingEmail: 0,
          skippedAlreadySent,
          logs: nextLogs,
          message: 'All assigned invigilators and relievers for this session have already been reminded.',
        });
      }

      const summary = await sendDutyReminderEmails({
        items: pendingItems,
        collegeName,
      });

      const nowIso = new Date().toISOString();
      for (const r of summary.results) {
        const item = pendingItems.find((i) => i.dutyKey === r.dutyKey);
        const sig = signatures[r.dutyKey] || `${item?.roomNo || ''}|${item?.dateDDMMYYYY || ''}|${item?.sessionTimings || ''}`;

        nextLogs[r.dutyKey] = {
          dutyKey: r.dutyKey,
          signature: sig,
          reminder_sent_at: r.success ? nowIso : null,
          reminder_status: r.success ? 'Sent' : r.missingEmail ? 'Missing Email' : 'Failed',
          reminder_error: r.success ? null : r.error || 'Delivery failed',
          recipientEmail: r.to,
          invigilatorName: r.invigilatorName,
          role: r.role,
          roomNo: item?.roomNo,
        };
      }

      if (institutionId && UUID_REGEX.test(institutionId)) {
        await writeReminderState(db, institutionId, state.config, nextLogs);
      }

      return NextResponse.json({
        success: summary.sent > 0 || summary.failed === 0,
        total: items.length,
        sent: summary.sent,
        failed: summary.failed,
        missingEmail: summary.missingEmail,
        skippedAlreadySent,
        logs: nextLogs,
        error: summary.error,
      });
    }

    return NextResponse.json({ success: false, error: 'Unsupported action.' }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'Internal server error' },
      { status: 500 }
    );
  }
}
