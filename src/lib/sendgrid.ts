import sgMail from '@sendgrid/mail';

export interface DutyEmailItem {
  to: string;
  invigilatorName: string;
  gender?: 'M' | 'F' | 'Male' | 'Female' | string;
  pdfBase64: string;
  fileName?: string;
}

export interface SendEmailPayload {
  items: DutyEmailItem[];
  examName?: string;
  collegeName?: string;
}

export interface SendEmailResultItem {
  to: string;
  invigilatorName: string;
  success: boolean;
  error?: string;
}

export interface SendEmailSummary {
  success: boolean;
  total: number;
  sent: number;
  failed: number;
  results: SendEmailResultItem[];
  error?: string;
}

/**
 * Normalizes a gender string into 'M' | 'F' | null.
 */
function normalizeGender(gender?: string | null): 'M' | 'F' | null {
  const g = (gender || '').trim().toUpperCase();
  if (g === 'M' || g === 'MALE') return 'M';
  if (g === 'F' || g === 'FEMALE') return 'F';
  return null;
}

/**
 * Format invigilator name with smart Mr. / Ms. salutation based on gender:
 * - Male ('M'): "Mr. [Name]"
 * - Female ('F'): "Ms. [Name]"
 * - Title Exception Rule: Names starting with Dr., Dr, Doctor, Prof., Prof, or Professor
 *   (case-insensitive) are returned as-is without prepending Mr. or Ms.
 * - Unspecified gender: falls back cleanly to "[Name]".
 */
export function formatSalutationName(rawName: string, gender?: string | null): string {
  const trimmed = (rawName || '').trim();
  if (!trimmed) return 'Invigilator';

  // Preserve academic titles (Dr., Dr, Doctor, Prof., Prof, Professor) as-is
  const academicTitleRegex = /^(?:(?:dr|prof)\.|(?:dr|doctor|prof|professor)(?:\s+|$))/i;
  if (academicTitleRegex.test(trimmed)) {
    return trimmed;
  }

  const normGender = normalizeGender(gender);
  if (!normGender) {
    return trimmed;
  }

  // Strip any existing Mr./Ms./Mrs. prefix so we never double-prefix
  const withoutHonorific = trimmed.replace(/^(?:mrs|mr|ms)(?:\.|\s+)\s*/i, '').trim() || trimmed;
  return normGender === 'M' ? `Mr. ${withoutHonorific}` : `Ms. ${withoutHonorific}`;
}

/**
 * Generate plain text email body:
 * "Greetings Mr. [Name], ..." / "Greetings Ms. [Name], ..." / "Greetings Dr. [Name], ..." / "Greetings [Name], ..."
 */
export function generatePlainTextEmail(invigilatorName: string, gender?: string | null): string {
  const salutationName = formatSalutationName(invigilatorName, gender);
  return `Greetings ${salutationName},\n\nYour examination duties have been assigned. Please find the attached duty summary for your reference.\n\nRegards,\nDutyFlow`;
}

/**
 * Generate clean, polished, dark-mode-safe HTML email for Examination Duty Allotment.
 */
export function generateHtmlEmail(
  invigilatorName: string,
  _examName?: string,
  collegeName?: string,
  gender?: string | null
): string {
  const institutionTitle = collegeName?.trim() || 'DutyFlow Examination Cell';
  const salutationName = formatSalutationName(invigilatorName, gender);

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="color-scheme" content="light dark">
  <meta name="supported-color-schemes" content="light dark">
  <title>Examination Duty Allotment</title>
  <style>
    :root {
      color-scheme: light dark;
      supported-color-schemes: light dark;
    }
    body {
      margin: 0;
      padding: 0;
      background-color: #eef2f9;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
      color: #1e293b;
      -webkit-font-smoothing: antialiased;
    }
    /* Gmail iOS/Android Dark Mode white-text lock */
    u + .body .gmail-blend-screen { background: #000000; mix-blend-mode: screen; }
    u + .body .gmail-blend-diff { background: #000000; mix-blend-mode: difference; }
    @media (prefers-color-scheme: dark) {
      .df-outer { background-color: #0b1120 !important; }
      .df-card { background-color: #151f33 !important; border-color: #2d3e5e !important; }
      .df-header { background-color: #1e3a8a !important; background-image: linear-gradient(135deg, #1e3a8a 0%, #2563eb 100%) !important; }
      .df-title { color: #ffffff !important; -webkit-text-fill-color: #ffffff !important; }
      .df-greeting { color: #2dd4bf !important; }
      .df-greeting-name { color: #5eead4 !important; }
      .df-msg-card { background-color: rgba(16,185,129,0.13) !important; border-color: rgba(52,211,153,0.32) !important; border-left-color: #10b981 !important; }
      .df-body-text { color: #f1f5f9 !important; }
      .df-footer-strip { background-color: #101829 !important; border-top-color: #263654 !important; }
      .df-regards { color: #cbd5e1 !important; }
      .df-sign { color: #818cf8 !important; }
    }
  </style>
</head>
<body class="body df-outer" style="margin:0; padding:0; background-color:#eef2f9; font-family:-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color:#1e293b;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="df-outer" style="background-color:#eef2f9; width:100%; padding:28px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="df-card" style="max-width:560px; width:100%; background-color:#ffffff; border:1px solid #cbd5e1; border-radius:16px; overflow:hidden; box-shadow:0 8px 24px rgba(15,23,42,0.10);">
          <!-- Deep Navy/Blue Gradient Header Banner with Gmail Dark-Mode White-Text Lock -->
          <tr>
            <td class="df-header" align="center" style="background-color:#1e3a8a; background-image:linear-gradient(135deg, #1e3a8a 0%, #2563eb 100%); padding:26px 24px; text-align:center;">
              <div class="gmail-blend-screen">
                <div class="gmail-blend-diff">
                  <div class="df-title" style="font-size:19.5px; font-weight:800; color:#ffffff; -webkit-text-fill-color:#ffffff; line-height:1.35; letter-spacing:0.015em; margin:0; text-align:center; text-shadow:0 1px 2px rgba(0,0,0,0.28);">${institutionTitle}</div>
                </div>
              </div>
            </td>
          </tr>

          <!-- 4px Vibrant Amber/Gold Accent Stripe -->
          <tr>
            <td style="height:4px; font-size:0; line-height:0; background-color:#f59e0b; background-image:linear-gradient(90deg, #f59e0b 0%, #fbbf24 50%, #10b981 100%);">&nbsp;</td>
          </tr>

          <!-- Clean Message Body with Multi-Color Accents -->
          <tr>
            <td style="padding:26px 24px 24px 24px;">
              <p class="df-greeting" style="margin:0 0 16px 0; font-size:16.5px; font-weight:700; color:#0d9488; line-height:1.45;">
                Greetings <strong class="df-greeting-name" style="font-weight:800; color:#0f766e;">${salutationName}</strong>,
              </p>

              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td class="df-msg-card" style="background-color:#ecfdf5; border:1px solid #a7f3d0; border-left:4px solid #10b981; border-radius:10px; padding:16px 18px;">
                    <p class="df-body-text" style="margin:0; font-size:14.5px; color:#1e293b; line-height:1.65; font-weight:500;">
                      Your examination duties have been assigned. Please find the attached duty summary for your reference.
                    </p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Clean Sign-Off Footer Strip -->
          <tr>
            <td class="df-footer-strip" style="background-color:#f1f5f9; border-top:1px solid #e2e8f0; padding:16px 24px;">
              <div class="df-regards" style="font-size:13.5px; color:#475569; line-height:1.4;">Regards,</div>
              <div class="df-sign" style="font-size:15.5px; font-weight:800; color:#4f46e5; line-height:1.35; margin-top:2px; letter-spacing:0.01em;">DutyFlow</div>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

/**
 * Sends one or more emails with base64 PDF attachments through SendGrid.
 */
export async function sendDutySummaryEmails(payload: SendEmailPayload): Promise<SendEmailSummary> {
  const apiKey = (process.env.SENDGRID_API_KEY || '').trim().replace(/^["']|["']$/g, '');
  const fromEmail = (process.env.SENDGRID_FROM_EMAIL || '').trim().replace(/^["']|["']$/g, '');
  const fromName = (process.env.SENDGRID_FROM_NAME || 'DutyFlow').trim().replace(/^["']|["']$/g, '');

  if (!apiKey) {
    return {
      success: false,
      total: payload.items.length,
      sent: 0,
      failed: payload.items.length,
      results: [],
      error: 'SendGrid API Key (SENDGRID_API_KEY) is not configured in your server environment variables.',
    };
  }

  if (!fromEmail) {
    return {
      success: false,
      total: payload.items.length,
      sent: 0,
      failed: payload.items.length,
      results: [],
      error: 'SendGrid Sender Email (SENDGRID_FROM_EMAIL) is not configured in your server environment variables.',
    };
  }

  sgMail.setApiKey(apiKey);

  const results: SendEmailResultItem[] = [];
  let sentCount = 0;
  let failedCount = 0;

  for (const item of payload.items) {
    const toEmail = item.to?.trim();
    if (!toEmail || !toEmail.includes('@')) {
      results.push({
        to: item.to || 'Unknown',
        invigilatorName: item.invigilatorName,
        success: false,
        error: 'Invalid or missing email address.',
      });
      failedCount++;
      continue;
    }

    const cleanName = item.invigilatorName.replace(/[^a-zA-Z0-9_\-]/g, '_');
    const safeFileName = item.fileName || `${cleanName}.pdf`;

    // Ensure raw clean base64 attachment content without data uri prefix or whitespace
    const cleanBase64 = (item.pdfBase64 || '').replace(/^data:[^;]+;base64,/, '').replace(/\s+/g, '');
    if (!cleanBase64) {
      results.push({
        to: toEmail,
        invigilatorName: item.invigilatorName,
        success: false,
        error: 'PDF attachment data is missing or corrupted.',
      });
      failedCount++;
      continue;
    }

    const mailData: sgMail.MailDataRequired = {
      to: toEmail,
      from: {
        email: fromEmail,
        name: fromName,
      },
      subject: 'Examination Duty Allotment',
      text: generatePlainTextEmail(item.invigilatorName, item.gender),
      html: generateHtmlEmail(item.invigilatorName, payload.examName, payload.collegeName, item.gender),
      attachments: [
        {
          content: cleanBase64,
          filename: safeFileName,
          type: 'application/pdf',
          disposition: 'attachment',
        },
      ],
    };

    try {
      await sgMail.send(mailData);
      results.push({
        to: toEmail,
        invigilatorName: item.invigilatorName,
        success: true,
      });
      sentCount++;
    } catch (err: any) {
      let errMsg = err?.response?.body?.errors?.[0]?.message || err?.message || 'Failed to send email via SendGrid.';
      if (err?.code === 'ENOTFOUND' || (typeof errMsg === 'string' && errMsg.includes('getaddrinfo ENOTFOUND'))) {
        errMsg = 'Unable to reach SendGrid servers (DNS / network resolution failed). Please ensure your server has active internet access.';
      } else if (err?.code === 'ETIMEDOUT' || (typeof errMsg === 'string' && errMsg.includes('ETIMEDOUT'))) {
        errMsg = 'Connection to SendGrid servers timed out. Please check your internet connection.';
      }
      console.error(`SendGrid error for ${toEmail}:`, errMsg);
      results.push({
        to: toEmail,
        invigilatorName: item.invigilatorName,
        success: false,
        error: errMsg,
      });
      failedCount++;
    }
  }

  const firstFailure = results.find(r => !r.success);

  return {
    success: failedCount === 0,
    total: payload.items.length,
    sent: sentCount,
    failed: failedCount,
    results,
    error: firstFailure?.error || (failedCount > 0 && sentCount === 0 ? 'Failed to deliver emails. Check SendGrid credentials or recipient addresses.' : undefined),
  };
}

export type DutyReminderSchedule = 'evening_before' | '2_hours_before' | 'both';

export interface DutyReminderConfig {
  enabled: boolean;
  schedule: DutyReminderSchedule;
}

export interface DutyReminderLogEntry {
  dutyKey: string;
  signature: string;
  reminder_sent_at: string | null;
  reminder_status: 'Sent' | 'Failed' | 'Missing Email' | null;
  reminder_error: string | null;
  recipientEmail?: string;
  invigilatorName?: string;
  role?: 'Invigilator' | 'Reliever';
  roomNo?: string;
}

export interface DutyReminderEmailItem {
  dutyKey: string;
  to: string;
  invigilatorName: string;
  gender?: 'M' | 'F' | 'Male' | 'Female' | string;
  designation?: string;
  role: 'Invigilator' | 'Reliever';
  examName: string;
  dateDDMMYYYY: string;
  day: string;
  subject: string;
  sessionTimings: string;
  roomNo: string;
  reportingInstructions?: string;
}

export interface SendDutyReminderPayload {
  items: DutyReminderEmailItem[];
  collegeName?: string;
}

export interface DutyReminderResultItem {
  dutyKey: string;
  to: string;
  invigilatorName: string;
  role: 'Invigilator' | 'Reliever';
  success: boolean;
  missingEmail?: boolean;
  error?: string;
}

export interface SendDutyReminderSummary {
  success: boolean;
  total: number;
  sent: number;
  failed: number;
  missingEmail: number;
  results: DutyReminderResultItem[];
  error?: string;
}

export function generateDutyReminderPlainText(item: DutyReminderEmailItem, collegeName?: string): string {
  const salutation = formatSalutationName(item.invigilatorName, item.gender);
  const inst = collegeName?.trim() || 'DutyFlow Examination Cell';
  const instructions =
    item.reportingInstructions?.trim() ||
    'Please report to the Examination Cell / Control Room at least 30 minutes before the session commencement.';

  return [
    `Greetings ${salutation},`,
    '',
    `Examination Room Allocation — ${inst}`,
    '',
    `• Assigned Room Number: ${item.roomNo || 'TBA'}`,
    `• Session Timings: ${item.sessionTimings}`,
    `• Date and Day: ${item.dateDDMMYYYY}${item.day ? ` (${item.day})` : ''}`,
    `• Subject: ${item.subject || 'As per Timetable'}`,
    '',
    `Reporting Instructions: ${instructions}`,
    '',
    'Regards,',
    `${inst} • DutyFlow`,
  ].join('\n');
}

export function generateDutyReminderHtml(item: DutyReminderEmailItem, collegeName?: string): string {
  const inst = collegeName?.trim() || 'DutyFlow Examination Cell';
  const salutation = formatSalutationName(item.invigilatorName, item.gender);
  const roleBadgeLabel = `${(item.role || 'Invigilator').toUpperCase()} DUTY`;
  const instructions =
    item.reportingInstructions?.trim() ||
    'Please report to the Examination Cell / Control Room at least 30 minutes before the session commencement.';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="color-scheme" content="light dark">
  <meta name="supported-color-schemes" content="light dark">
  <title>Examination Room Allocation</title>
  <style>
    :root {
      color-scheme: light dark;
      supported-color-schemes: light dark;
    }
    body {
      margin: 0;
      padding: 0;
      background-color: #eef2ff;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
      color: #1e293b;
      -webkit-font-smoothing: antialiased;
    }
    @media (prefers-color-scheme: dark) {
      .df-outer { background-color: #0c1018 !important; }
      .df-card { background-color: #151c2c !important; border-color: #2a3650 !important; }
      .df-header { background-color: #1b2540 !important; border-bottom-color: #314066 !important; }
      .df-title { color: #f8fafc !important; }
      .df-subtitle { color: #7dd3fc !important; }
      .df-brand { color: #38bdf8 !important; }
      .df-body-text { color: #e2e8f0 !important; }
      .df-badge-indigo { background-color: rgba(99,102,241,0.22) !important; border-color: rgba(129,140,248,0.5) !important; color: #c7d2fe !important; }
      .df-hero-emerald { background-color: rgba(16,185,129,0.20) !important; border-color: rgba(52,211,153,0.6) !important; }
      .df-hero-emerald-label { color: #6ee7b7 !important; }
      .df-hero-emerald-val { color: #34d399 !important; }
      .df-hero-sky { background-color: rgba(14,165,233,0.20) !important; border-color: rgba(56,189,248,0.6) !important; }
      .df-hero-sky-label { color: #7dd3fc !important; }
      .df-hero-sky-val { color: #38bdf8 !important; }
      .df-box-amber { background-color: rgba(245,158,11,0.16) !important; border-color: rgba(251,191,36,0.45) !important; }
      .df-box-amber-label { color: #fbbf24 !important; }
      .df-box-amber-val { color: #fef08a !important; }
      .df-box-violet { background-color: rgba(168,85,247,0.18) !important; border-color: rgba(192,132,252,0.48) !important; }
      .df-box-violet-label { color: #d8b4fe !important; }
      .df-box-violet-val { color: #f3e8ff !important; }
      .df-box-instructions { background-color: #1e293b !important; border-color: #334155 !important; border-left-color: #2dd4bf !important; color: #e2e8f0 !important; }
      .df-box-instructions-label { color: #5eead4 !important; }
      .df-details { background-color: #1c2538 !important; border-color: #2f3c57 !important; }
      .df-detail-label { color: #94a3b8 !important; }
      .df-detail-val { color: #f1f5f9 !important; }
      .df-detail-border { border-bottom-color: #2a3650 !important; }
      .df-divider { border-top-color: #263149 !important; }
      .df-sign { color: #818cf8 !important; }
      .df-footer { background-color: #101522 !important; border-top-color: #263149 !important; color: #94a3b8 !important; }
    }
  </style>
</head>
<body class="df-outer" style="margin:0; padding:0; background-color:#eef2ff; font-family:-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color:#1e293b;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="df-outer" style="background-color:#eef2ff; width:100%; padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="df-card" style="max-width:580px; width:100%; background-color:#ffffff; border:1px solid #c7d2fe; border-radius:18px; overflow:hidden; box-shadow:0 8px 24px rgba(30,27,75,0.08);">
          <!-- 7px Vibrant Gradient Top Ribbon -->
          <tr>
            <td style="height:7px; font-size:0; line-height:0; background-color:#4f46e5; background-image:linear-gradient(90deg, #6366f1 0%, #06b6d4 50%, #10b981 100%);">&nbsp;</td>
          </tr>

          <!-- Soft-Tinted Header Block (Dark-Mode Safe) -->
          <tr>
            <td class="df-header" align="center" style="background-color:#eef2ff; border-bottom:1px solid #c7d2fe; padding:22px 24px; text-align:center;">
              <div class="df-title" style="font-size:19px; font-weight:800; color:#1e1b4b; line-height:1.3; margin:0 0 6px 0; text-align:center;">${inst}</div>
              <div class="df-subtitle" style="font-size:13px; font-weight:600; color:#4338ca; line-height:1.4; margin:0; text-align:center;">Examination Room Allocation</div>
            </td>
          </tr>

          <!-- Main Body -->
          <tr>
            <td style="padding:24px 24px 22px 24px;">
              <p class="df-body-text" style="margin:0 0 8px 0; font-size:15px; color:#1e293b; line-height:1.5;">
                Greetings <strong>${salutation}</strong>,
              </p>
              <p class="df-body-text" style="margin:0 0 18px 0; font-size:14px; color:#334155; line-height:1.55;">
                This is a reminder for your scheduled examination duty. Please review your assignment details below:
              </p>

              <!-- UNIFORM 2x2 FIXED-LAYOUT DETAIL GRID (Equal Size, Padding, Label & Value Typography) -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%; table-layout:fixed; border-collapse:separate; border-spacing:0; margin-bottom:12px;">
                <tr>
                  <td width="48.5%" height="78" valign="middle" align="center" class="df-hero-emerald" style="width:48.5%; height:78px; background-color:#d1fae5; border:1.5px solid #34d399; border-radius:12px; padding:14px 12px; text-align:center; vertical-align:middle; box-sizing:border-box;">
                    <div class="df-hero-emerald-label" style="font-size:10px; font-weight:800; text-transform:uppercase; letter-spacing:0.06em; color:#047857; line-height:1.25; margin:0 0 6px 0;">ASSIGNED ROOM NUMBER</div>
                    <div class="df-hero-emerald-val" style="font-size:14px; font-weight:800; color:#065f46; line-height:1.35; margin:0;">${item.roomNo || 'TBA'}</div>
                  </td>
                  <td width="3%" style="width:3%; font-size:0; line-height:0;">&nbsp;</td>
                  <td width="48.5%" height="78" valign="middle" align="center" class="df-hero-sky" style="width:48.5%; height:78px; background-color:#e0f2fe; border:1.5px solid #38bdf8; border-radius:12px; padding:14px 12px; text-align:center; vertical-align:middle; box-sizing:border-box;">
                    <div class="df-hero-sky-label" style="font-size:10px; font-weight:800; text-transform:uppercase; letter-spacing:0.06em; color:#0369a1; line-height:1.25; margin:0 0 6px 0;">SESSION TIMINGS</div>
                    <div class="df-hero-sky-val" style="font-size:14px; font-weight:800; color:#0c4a6e; line-height:1.35; margin:0;">${item.sessionTimings}</div>
                  </td>
                </tr>
              </table>

              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%; table-layout:fixed; border-collapse:separate; border-spacing:0; margin-bottom:14px;">
                <tr>
                  <td width="48.5%" height="78" valign="middle" align="center" class="df-box-amber" style="width:48.5%; height:78px; background-color:#fef3c7; border:1.5px solid #fcd34d; border-radius:12px; padding:14px 12px; text-align:center; vertical-align:middle; box-sizing:border-box;">
                    <div class="df-box-amber-label" style="font-size:10px; font-weight:800; text-transform:uppercase; letter-spacing:0.06em; color:#b45309; line-height:1.25; margin:0 0 6px 0;">DATE AND DAY</div>
                    <div class="df-box-amber-val" style="font-size:14px; font-weight:800; color:#78350f; line-height:1.35; margin:0;">${item.dateDDMMYYYY}${item.day ? ` &bull; ${item.day}` : ''}</div>
                  </td>
                  <td width="3%" style="width:3%; font-size:0; line-height:0;">&nbsp;</td>
                  <td width="48.5%" height="78" valign="middle" align="center" class="df-box-violet" style="width:48.5%; height:78px; background-color:#f3e8ff; border:1.5px solid #d8b4fe; border-radius:12px; padding:14px 12px; text-align:center; vertical-align:middle; box-sizing:border-box;">
                    <div class="df-box-violet-label" style="font-size:10px; font-weight:800; text-transform:uppercase; letter-spacing:0.06em; color:#7e22ce; line-height:1.25; margin:0 0 6px 0;">SUBJECT</div>
                    <div class="df-box-violet-val" style="font-size:14px; font-weight:800; color:#581c87; line-height:1.35; margin:0;">${item.subject || 'As per Timetable'}</div>
                  </td>
                </tr>
              </table>

              <!-- Reporting Instructions -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-bottom:20px;">
                <tr>
                  <td class="df-box-instructions" style="background-color:#f1f5f9; border:1px solid #cbd5e1; border-left:3.5px solid #0f766e; border-radius:10px; padding:11px 14px; font-size:12.5px; color:#0f172a; line-height:1.5;">
                    <strong class="df-box-instructions-label" style="color:#0f766e;">Reporting Instructions:</strong> ${instructions}
                  </td>
                </tr>
              </table>

              <!-- Sign-Off -->
              <div class="df-divider" style="border-top:1px solid #e2e8f0; padding-top:14px;">
                <div class="df-body-text" style="font-size:13.5px; color:#475569;">Regards,</div>
                <div class="df-sign" style="font-size:15px; font-weight:800; color:#4f46e5; margin-top:2px;">DutyFlow</div>
              </div>
            </td>
          </tr>

          <!-- Footer Bar -->
          <tr>
            <td class="df-footer" align="center" style="background-color:#f8fafc; border-top:1px solid #e2e8f0; padding:14px 20px; font-size:11.5px; color:#64748b; line-height:1.4;">
              Automated dispatch from DutyFlow &bull; Please do not reply directly to this notification
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

/**
 * Send personalized duty reminder emails via SendGrid, skipping missing emails cleanly without interrupting the batch.
 */
export async function sendDutyReminderEmails(
  payload: SendDutyReminderPayload
): Promise<SendDutyReminderSummary> {
  const apiKey = (process.env.SENDGRID_API_KEY || '').trim().replace(/^["']|["']$/g, '');
  const fromEmail = (process.env.SENDGRID_FROM_EMAIL || '').trim().replace(/^["']|["']$/g, '');
  const fromName = (process.env.SENDGRID_FROM_NAME || 'DutyFlow').trim().replace(/^["']|["']$/g, '');

  if (!apiKey) {
    return {
      success: false,
      total: payload.items.length,
      sent: 0,
      failed: payload.items.length,
      missingEmail: 0,
      results: [],
      error: 'SendGrid API Key (SENDGRID_API_KEY) is not configured in your server environment variables.',
    };
  }

  if (!fromEmail) {
    return {
      success: false,
      total: payload.items.length,
      sent: 0,
      failed: payload.items.length,
      missingEmail: 0,
      results: [],
      error: 'SendGrid Sender Email (SENDGRID_FROM_EMAIL) is not configured in your server environment variables.',
    };
  }

  sgMail.setApiKey(apiKey);

  const results: DutyReminderResultItem[] = [];
  let sentCount = 0;
  let failedCount = 0;
  let missingCount = 0;

  for (const item of payload.items) {
    const toEmail = (item.to || '').trim();
    if (!toEmail || !toEmail.includes('@')) {
      results.push({
        dutyKey: item.dutyKey,
        to: '',
        invigilatorName: item.invigilatorName,
        role: item.role,
        success: false,
        missingEmail: true,
        error: `Missing or invalid email address for ${item.invigilatorName}.`,
      });
      missingCount++;
      failedCount++;
      continue;
    }

    const subjectLine = 'Examination Room Allocation';

    try {
      await sgMail.send({
        to: toEmail,
        from: { email: fromEmail, name: fromName },
        subject: subjectLine,
        text: generateDutyReminderPlainText(item, payload.collegeName),
        html: generateDutyReminderHtml(item, payload.collegeName),
      });
      results.push({
        dutyKey: item.dutyKey,
        to: toEmail,
        invigilatorName: item.invigilatorName,
        role: item.role,
        success: true,
      });
      sentCount++;
    } catch (err: any) {
      let errMsg = err?.response?.body?.errors?.[0]?.message || err?.message || 'Failed to send email via SendGrid.';
      if (err?.code === 'ENOTFOUND' || (typeof errMsg === 'string' && errMsg.includes('getaddrinfo ENOTFOUND'))) {
        errMsg = 'Unable to reach SendGrid servers (DNS / network resolution failed). Please ensure your server has active internet access.';
      } else if (err?.code === 'ETIMEDOUT' || (typeof errMsg === 'string' && errMsg.includes('ETIMEDOUT'))) {
        errMsg = 'Connection to SendGrid servers timed out. Please check your internet connection.';
      }
      results.push({
        dutyKey: item.dutyKey,
        to: toEmail,
        invigilatorName: item.invigilatorName,
        role: item.role,
        success: false,
        error: errMsg,
      });
      failedCount++;
    }
  }

  return {
    success: sentCount > 0 || failedCount === 0,
    total: payload.items.length,
    sent: sentCount,
    failed: failedCount,
    missingEmail: missingCount,
    results,
    error: sentCount === 0 && failedCount > 0 ? results.find((r) => !r.success)?.error : undefined,
  };
}
