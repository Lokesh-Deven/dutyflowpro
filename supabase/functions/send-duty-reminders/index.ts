import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

interface DutyReminderConfig {
  enabled: boolean;
  schedule: 'evening_before' | '2_hours_before' | 'both';
}

function getISTParts(date = new Date()) {
  const istStr = date.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' });
  const ist = new Date(istStr);
  const yyyy = ist.getFullYear();
  const mm = String(ist.getMonth() + 1).padStart(2, '0');
  const dd = String(ist.getDate()).padStart(2, '0');
  return {
    istDate: `${yyyy}-${mm}-${dd}`,
    hour: ist.getHours(),
    minute: ist.getMinutes(),
    totalMinutes: ist.getHours() * 60 + ist.getMinutes(),
    istObj: ist,
  };
}

function parseStartMinutes(timeStr?: string): number | null {
  if (!timeStr) return null;
  const m = timeStr.trim().match(/(\d{1,2})[:.](\d{2})(?:\s*([AaPp][Mm]))?/);
  if (!m) return null;
  let h = parseInt(m[1], 10);
  const min = parseInt(m[2], 10);
  const ap = m[3]?.toUpperCase();
  if (ap === 'PM' && h < 12) h += 12;
  if (ap === 'AM' && h === 12) h = 0;
  return h * 60 + min;
}

function formatDDMMYYYY(isoOrRaw: string): string {
  const m = (isoOrRaw || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[3]}.${m[2]}.${m[1]}`;
  return isoOrRaw;
}

function formatSalutationName(rawName: string, gender?: string | null): string {
  const trimmed = (rawName || '').trim();
  if (!trimmed) return 'Invigilator';
  const academicTitleRegex = /^(?:(?:dr|prof)\.|(?:dr|doctor|prof|professor)(?:\s+|$))/i;
  if (academicTitleRegex.test(trimmed)) return trimmed;
  const g = (gender || '').trim().toUpperCase();
  const norm = g === 'M' || g === 'MALE' ? 'M' : g === 'F' || g === 'FEMALE' ? 'F' : null;
  if (!norm) return trimmed;
  const withoutHonorific = trimmed.replace(/^(?:mrs|mr|ms)(?:\.|\s+)\s*/i, '').trim() || trimmed;
  return norm === 'M' ? `Mr. ${withoutHonorific}` : `Ms. ${withoutHonorific}`;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
    const sendgridKey = Deno.env.get('SENDGRID_API_KEY') || '';
    const fromEmail = Deno.env.get('SENDGRID_FROM_EMAIL') || '';
    const fromName = Deno.env.get('SENDGRID_FROM_NAME') || 'DutyFlow';

    if (!supabaseUrl || !serviceKey || !sendgridKey || !fromEmail) {
      return new Response(
        JSON.stringify({ success: false, error: 'Missing required environment variables.' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const db = createClient(supabaseUrl, serviceKey);
    const { istDate, hour, totalMinutes, istObj } = getISTParts();

    const tomorrowObj = new Date(istObj);
    tomorrowObj.setDate(tomorrowObj.getDate() + 1);
    const tomorrowISO = `${tomorrowObj.getFullYear()}-${String(tomorrowObj.getMonth() + 1).padStart(2, '0')}-${String(tomorrowObj.getDate()).padStart(2, '0')}`;

    const { data: rows } = await db
      .from('saved_allotments')
      .select('*')
      .order('updated_at', { ascending: false });

    if (!rows || rows.length === 0) {
      return new Response(JSON.stringify({ success: true, dispatched: 0 }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Group rows by user_id (institution)
    const byInst = new Map<string, any[]>();
    for (const r of rows) {
      if (!r.user_id) continue;
      if (!byInst.has(r.user_id)) byInst.set(r.user_id, []);
      byInst.get(r.user_id)!.push(r);
    }

    let totalSent = 0;

    for (const [instId, instRows] of byInst.entries()) {
      const settingsRow = instRows.find(
        (r) => r.id === `dutyflow_duty_reminders_${instId}` || r.assignments?._record_type === 'DutyReminderSync'
      );
      const config: DutyReminderConfig = settingsRow?.assignments?.config || {
        enabled: false,
        schedule: 'evening_before',
      };
      if (!config.enabled) continue;

      const sentLogs: Record<string, any> = settingsRow?.assignments?.logs || {};
      const { data: prof } = await db
        .from('profiles')
        .select('institution_name, invigilator_directory')
        .eq('id', instId)
        .maybeSingle();

      const instName = prof?.institution_name || 'DutyFlow Examination Cell';
      const directory = Array.isArray(prof?.invigilator_directory) ? prof.invigilator_directory : [];
      const allotments = instRows.filter(
        (r) => !String(r.id).startsWith('dutyflow_') && r.assignments?._record_type !== 'SeatingAllocation'
      );

      let updatedAny = false;

      for (const allot of allotments) {
        const roomAllocs = allot.assignments?.roomAllocations || allot.room_allocations;
        if (!roomAllocs) continue;
        const exams = Array.isArray(allot.examinations) ? allot.examinations : [];
        const allotInvs = Array.isArray(allot.invigilators) ? allot.invigilators : [];

        for (const [examId, sessionAlloc] of Object.entries<any>(roomAllocs)) {
          const exam = exams.find((e: any) => e.id === examId);
          if (!exam?.date) continue;
          const examDateISO = String(exam.date).slice(0, 10);

          const isEveningBeforeWindow =
            (config.schedule === 'evening_before' || config.schedule === 'both') &&
            examDateISO === tomorrowISO &&
            hour >= 18;

          const startMins = parseStartMinutes(exam.startTime);
          const isTwoHoursBeforeWindow =
            (config.schedule === '2_hours_before' || config.schedule === 'both') &&
            examDateISO === istDate &&
            startMins !== null &&
            startMins - totalMinutes <= 120 &&
            startMins - totalMinutes >= -15;

          if (!isEveningBeforeWindow && !isTwoHoursBeforeWindow) continue;

          const roles: Array<{ id: string; name: string; roomNo: string; role: 'Invigilator' | 'Reliever' }> = [];
          for (const d of sessionAlloc?.invigilatorDuties || []) {
            if (d.invigilatorId) {
              roles.push({ id: d.invigilatorId, name: d.invigilatorName || 'Invigilator', roomNo: String(d.room || ''), role: 'Invigilator' });
            }
          }
          for (const r of sessionAlloc?.relieverDuties || []) {
            if (r.relieverId) {
              roles.push({ id: r.relieverId, name: r.relieverName || 'Reliever', roomNo: Array.isArray(r.rooms) ? r.rooms.join(', ') : '', role: 'Reliever' });
            }
          }

          for (const person of roles) {
            const dutyKey = `${allot.id}__${examId}__${person.roomNo}__${person.id}__${person.role}`;
            const existingLog = sentLogs[dutyKey];
            const signature = `${person.roomNo}|${examDateISO}|${exam.startTime}|${exam.endTime}`;

            // Reset if room, date, or timing changed since last send
            if (existingLog?.reminder_sent_at && existingLog?.signature === signature) {
              continue;
            }

            const dirMatch = [...allotInvs, ...directory].find((i: any) => i.id === person.id);
            const email = (dirMatch?.email || '').trim();
            if (!email || !email.includes('@')) {
              sentLogs[dutyKey] = {
                dutyKey,
                signature,
                reminder_sent_at: null,
                reminder_status: 'Missing Email',
                reminder_error: `Missing email for ${person.name}`,
              };
              updatedAny = true;
              continue;
            }

            const salutation = formatSalutationName(person.name, dirMatch?.gender);
            const dateDDMMYYYY = formatDDMMYYYY(examDateISO);
            const timings = `${exam.startTime || ''} - ${exam.endTime || ''}`.trim();
            const res = await fetch('https://api.sendgrid.com/v3/mail/send', {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${sendgridKey}`,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({
                personalizations: [{ to: [{ email }] }],
                from: { email: fromEmail, name: fromName },
                subject: 'Examination Room Allocation',
                content: [
                  {
                    type: 'text/plain',
                    value: `Greetings ${salutation},\n\nThis is a reminder of your examination duty. Kindly review your allocated examination room details below.\n\n• Allocated Room Number: ${person.roomNo}\n• Session Timings: ${timings}\n• Date and Day: ${dateDDMMYYYY}\n• Subject: ${exam.subject || 'As per Timetable'}\n\nRegards,\n${instName} • DutyFlow`,
                  },
                ],
              }),
            });

            if (res.ok) {
              sentLogs[dutyKey] = {
                dutyKey,
                signature,
                reminder_sent_at: new Date().toISOString(),
                reminder_status: 'Sent',
                reminder_error: null,
              };
              totalSent++;
            } else {
              const errText = await res.text();
              sentLogs[dutyKey] = {
                dutyKey,
                signature,
                reminder_sent_at: null,
                reminder_status: 'Failed',
                reminder_error: errText.slice(0, 300),
              };
            }
            updatedAny = true;
          }
        }
      }

      if (updatedAny) {
        const now = new Date().toISOString();
        await db.from('saved_allotments').upsert({
          id: `dutyflow_duty_reminders_${instId}`,
          user_id: instId,
          name: 'Duty Email Reminders Sync',
          status: 'Published',
          invigilators: [],
          examinations: [],
          assignments: {
            _record_type: 'DutyReminderSync',
            config,
            logs: sentLogs,
            updatedAt: now,
          },
          created_at: now,
          updated_at: now,
        });
      }
    }

    return new Response(JSON.stringify({ success: true, dispatched: totalSent, istDate }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err: any) {
    return new Response(
      JSON.stringify({ success: false, error: err?.message || 'Edge function error' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
