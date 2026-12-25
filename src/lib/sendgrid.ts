import sgMail from '@sendgrid/mail';

export interface DutyEmailItem {
  to: string;
  invigilatorName: string;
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
 * Format invigilator name directly for salutations without Mr./Ms. prefixes.
 */
export function formatSalutationName(rawName: string): string {
  const trimmed = (rawName || '').trim();
  if (!trimmed) return 'Invigilator';
  // Strip any leading Mr./Ms. title so the name is addressed directly
  const cleanName = trimmed.replace(/^(mr\.?|ms\.?)\s+/i, '');
  return cleanName.trim() || trimmed || 'Invigilator';
}

/**
 * Generate plain text email body matching exact specification:
 * "Warm greetings, [Invigilator Name], Your examination duties have been assigned. Please find the attached Duty Summary for your reference. Regards DutyFlow - Examination Duty Management Platform"
 */
export function generatePlainTextEmail(invigilatorName: string): string {
  const salutationName = formatSalutationName(invigilatorName);
  return `Warm greetings, ${salutationName},\n\nYour examination duties have been assigned. Please find the attached Duty Summary for your reference.\n\nRegards,\nDutyFlow`;
}

/**
 * Generate rich responsive HTML email body — Version 1: Luminous Accent (Vibrant Edition)
 * Dark-mode-safe for Gmail iOS/Android, Apple Mail, and Outlook.
 */
export function generateHtmlEmail(invigilatorName: string, examName?: string, collegeName?: string): string {
  const institutionTitle = collegeName?.trim() || 'DutyFlow Examination Cell';
  const examinationSubtitle = examName?.trim() || 'Examination Duty Roster';
  const salutationName = formatSalutationName(invigilatorName);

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
      .df-muted { color: #94a3b8 !important; }
      .df-badge-emerald { background-color: rgba(16,185,129,0.16) !important; border-color: rgba(52,211,153,0.45) !important; color: #34d399 !important; }
      .df-box-emerald { background-color: rgba(16,185,129,0.16) !important; border-color: rgba(52,211,153,0.45) !important; }
      .df-box-emerald-label { color: #6ee7b7 !important; }
      .df-box-emerald-val { color: #34d399 !important; }
      .df-box-sky { background-color: rgba(14,165,233,0.16) !important; border-color: rgba(56,189,248,0.45) !important; }
      .df-box-sky-label { color: #7dd3fc !important; }
      .df-box-sky-val { color: #e0f2fe !important; }
      .df-box-indigo { background-color: rgba(99,102,241,0.16) !important; border-left-color: #818cf8 !important; }
      .df-box-indigo-title { color: #f1f5f9 !important; }
      .df-box-indigo-sub { color: #cbd5e1 !important; }
      .df-box-amber { background-color: rgba(245,158,11,0.14) !important; border-color: rgba(251,191,36,0.42) !important; color: #fbbf24 !important; }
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
            <td class="df-header" style="background-color:#eef2ff; border-bottom:1px solid #c7d2fe; padding:22px 24px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td align="left" valign="middle" style="padding-bottom:12px;">
                    <span class="df-badge-emerald" style="display:inline-block; background-color:#ecfdf5; border:1px solid #6ee7b7; color:#047857; font-size:10.5px; font-weight:800; letter-spacing:0.06em; text-transform:uppercase; padding:4px 10px; border-radius:999px;">&#10003; DUTY ALLOTMENT</span>
                  </td>
                  <td align="right" valign="middle" style="padding-bottom:12px;">
                    <span class="df-brand" style="font-size:13px; font-weight:800; color:#0369a1; letter-spacing:0.02em;">DutyFlow</span>
                  </td>
                </tr>
              </table>
              <div class="df-title" style="font-size:19px; font-weight:800; color:#1e1b4b; line-height:1.25; margin:0 0 4px 0;">${institutionTitle}</div>
              <div class="df-subtitle" style="font-size:12.5px; font-weight:600; color:#4338ca; line-height:1.4; margin:0;">${examinationSubtitle}</div>
            </td>
          </tr>

          <!-- Main Body Content -->
          <tr>
            <td style="padding:26px 24px 24px 24px;">
              <p class="df-body-text" style="margin:0 0 10px 0; font-size:15.5px; color:#1e293b; line-height:1.5;">
                Warm greetings, <strong>${salutationName}</strong>,
              </p>
              <p class="df-body-text" style="margin:0 0 20px 0; font-size:14.5px; color:#334155; line-height:1.6;">
                Your examination duties have been assigned. Please find the attached Duty Summary for your reference.
              </p>

              <!-- Vibrant 2-Column Summary Boxes -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-bottom:18px;">
                <tr>
                  <td width="48%" valign="top" class="df-box-emerald" style="background-color:#ecfdf5; border:1px solid #6ee7b7; border-radius:12px; padding:13px 14px;">
                    <div class="df-box-emerald-label" style="font-size:10px; font-weight:800; text-transform:uppercase; letter-spacing:0.06em; color:#047857; margin-bottom:4px;">ALLOTMENT STATUS</div>
                    <div class="df-box-emerald-val" style="font-size:15px; font-weight:800; color:#065f46; line-height:1.25;">Confirmed &#10003;</div>
                  </td>
                  <td width="4%" style="font-size:0; line-height:0;">&nbsp;</td>
                  <td width="48%" valign="top" class="df-box-sky" style="background-color:#f0f9ff; border:1px solid #7dd3fc; border-radius:12px; padding:13px 14px;">
                    <div class="df-box-sky-label" style="font-size:10px; font-weight:800; text-transform:uppercase; letter-spacing:0.06em; color:#0369a1; margin-bottom:4px;">EXAMINATION</div>
                    <div class="df-box-sky-val" style="font-size:13.5px; font-weight:800; color:#0c4a6e; line-height:1.3;">${examinationSubtitle}</div>
                  </td>
                </tr>
              </table>

              <!-- Indigo PDF Attachment Highlight Box -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-bottom:16px;">
                <tr>
                  <td class="df-box-indigo" style="background-color:#eef2ff; border-left:4px solid #6366f1; border-radius:10px; padding:13px 14px;">
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                      <tr>
                        <td width="46" valign="middle">
                          <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                            <tr>
                              <td align="center" valign="middle" width="38" height="38" style="width:38px; height:38px; border-radius:10px; background-color:#4f46e5; background-image:linear-gradient(135deg, #6366f1 0%, #06b6d4 100%); color:#ffffff; font-size:11px; font-weight:800; letter-spacing:0.04em;">PDF</td>
                            </tr>
                          </table>
                        </td>
                        <td valign="middle" style="padding-left:6px;">
                          <div class="df-box-indigo-title" style="font-size:13.5px; font-weight:800; color:#1e1b4b; line-height:1.25;">Duty Summary Attached</div>
                          <div class="df-box-indigo-sub" style="font-size:12px; color:#475569; line-height:1.35; margin-top:2px;">Open the attached PDF below to check your dates &amp; timings.</div>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>

              <!-- Warm Positive Note Strip -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-bottom:22px;">
                <tr>
                  <td class="df-box-amber" style="background-color:#fffbeb; border:1px solid #fcd34d; border-radius:10px; padding:11px 14px; font-size:12.5px; font-weight:600; color:#b45309; line-height:1.45;">
                    &#10024; Thank you for your cooperation and support in conducting smooth examinations!
                  </td>
                </tr>
              </table>

              <!-- Sign-Off -->
              <div class="df-divider" style="border-top:1px solid #e2e8f0; padding-top:16px;">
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
      text: generatePlainTextEmail(item.invigilatorName),
      html: generateHtmlEmail(item.invigilatorName, payload.examName, payload.collegeName),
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
  const salutation = formatSalutationName(item.invigilatorName);
  const inst = collegeName?.trim() || 'DutyFlow Examination Cell';
  const instructions =
    item.reportingInstructions?.trim() ||
    'Please report to the Examination Cell / Control Room at least 30 minutes before the session commencement.';

  return [
    `Warm greetings, ${salutation},`,
    '',
    `This is an automated reminder for your upcoming examination ${item.role} duty at ${inst}:`,
    '',
    `• Name: ${item.invigilatorName}${item.designation ? ` (${item.designation})` : ''}`,
    `• Role: ${item.role}`,
    `• Examination: ${item.examName}`,
    `• Date: ${item.dateDDMMYYYY}${item.day ? ` (${item.day})` : ''}`,
    `• Subject: ${item.subject || 'As per Timetable'}`,
    `• Session Timings: ${item.sessionTimings}`,
    `• Assigned Room No.: ${item.roomNo || 'TBA'}`,
    '',
    `Reporting Instructions: ${instructions}`,
    '',
    'Regards,',
    `${inst} • DutyFlow`,
  ].join('\n');
}

export function generateDutyReminderHtml(item: DutyReminderEmailItem, collegeName?: string): string {
  const inst = collegeName?.trim() || 'DutyFlow Examination Cell';
  const salutation = formatSalutationName(item.invigilatorName);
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
  <title>Examination Duty Reminder</title>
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
            <td class="df-header" style="background-color:#eef2ff; border-bottom:1px solid #c7d2fe; padding:22px 24px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td align="left" valign="middle" style="padding-bottom:12px;">
                    <span class="df-badge-indigo" style="display:inline-block; background-color:#e0e7ff; border:1px solid #a5b4fc; color:#3730a3; font-size:10.5px; font-weight:800; letter-spacing:0.06em; text-transform:uppercase; padding:4px 10px; border-radius:999px;">&#9679; ${roleBadgeLabel}</span>
                  </td>
                  <td align="right" valign="middle" style="padding-bottom:12px;">
                    <span class="df-brand" style="font-size:13px; font-weight:800; color:#0369a1; letter-spacing:0.02em;">DutyFlow</span>
                  </td>
                </tr>
              </table>
              <div class="df-title" style="font-size:18.5px; font-weight:800; color:#1e1b4b; line-height:1.25; margin:0 0 4px 0;">Examination Duty Reminder</div>
              <div class="df-subtitle" style="font-size:12.5px; font-weight:600; color:#4338ca; line-height:1.4; margin:0;">${inst}</div>
            </td>
          </tr>

          <!-- Main Body -->
          <tr>
            <td style="padding:24px 24px 22px 24px;">
              <p class="df-body-text" style="margin:0 0 8px 0; font-size:15px; color:#1e293b; line-height:1.5;">
                Warm greetings, <strong>${salutation}</strong>,
              </p>
              <p class="df-body-text" style="margin:0 0 18px 0; font-size:14px; color:#334155; line-height:1.55;">
                This is a reminder for your scheduled examination duty. Please review your assignment details below:
              </p>

              <!-- HERO ROW: 38% Room No. (Emerald) | 62% Session Timings (Sky) -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-bottom:12px;">
                <tr>
                  <td width="38%" valign="middle" align="center" class="df-hero-emerald" style="background-color:#d1fae5; border:1.5px solid #34d399; border-radius:14px; padding:14px 10px;">
                    <div class="df-hero-emerald-label" style="font-size:9.5px; font-weight:800; text-transform:uppercase; letter-spacing:0.06em; color:#047857; margin-bottom:4px;">ASSIGNED ROOM NO.</div>
                    <div class="df-hero-emerald-val" style="font-size:30px; font-weight:900; color:#065f46; line-height:1.05; letter-spacing:-0.01em;">${item.roomNo || 'TBA'}</div>
                  </td>
                  <td width="3%" style="font-size:0; line-height:0;">&nbsp;</td>
                  <td width="59%" valign="middle" align="center" class="df-hero-sky" style="background-color:#e0f2fe; border:1.5px solid #38bdf8; border-radius:14px; padding:14px 12px;">
                    <div class="df-hero-sky-label" style="font-size:9.5px; font-weight:800; text-transform:uppercase; letter-spacing:0.06em; color:#0369a1; margin-bottom:5px;">SESSION TIMINGS</div>
                    <div class="df-hero-sky-val" style="font-size:16px; font-weight:900; color:#0c4a6e; line-height:1.25;">${item.sessionTimings}</div>
                  </td>
                </tr>
              </table>

              <!-- SECONDARY ROW: 50% Date & Day (Amber) | 50% Subject (Violet) -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-bottom:14px;">
                <tr>
                  <td width="48.5%" valign="top" class="df-box-amber" style="background-color:#fef3c7; border:1px solid #fcd34d; border-radius:12px; padding:12px 13px;">
                    <div class="df-box-amber-label" style="font-size:9.5px; font-weight:800; text-transform:uppercase; letter-spacing:0.06em; color:#b45309; margin-bottom:4px;">DATE &amp; DAY</div>
                    <div class="df-box-amber-val" style="font-size:13.5px; font-weight:800; color:#78350f; line-height:1.3;">${item.dateDDMMYYYY}${item.day ? ` &bull; ${item.day}` : ''}</div>
                  </td>
                  <td width="3%" style="font-size:0; line-height:0;">&nbsp;</td>
                  <td width="48.5%" valign="top" class="df-box-violet" style="background-color:#f3e8ff; border:1px solid #d8b4fe; border-radius:12px; padding:12px 13px;">
                    <div class="df-box-violet-label" style="font-size:9.5px; font-weight:800; text-transform:uppercase; letter-spacing:0.06em; color:#7e22ce; margin-bottom:4px;">SUBJECT</div>
                    <div class="df-box-violet-val" style="font-size:13.5px; font-weight:800; color:#581c87; line-height:1.3;">${item.subject || 'As per Timetable'}</div>
                  </td>
                </tr>
              </table>

              <!-- Structured Neutral Details Card -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="df-details" style="background-color:#f8fafc; border:1px solid #e2e8f0; border-radius:12px; margin-bottom:14px;">
                <tr>
                  <td class="df-detail-border" style="padding:10px 14px; border-bottom:1px solid #e2e8f0;">
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                      <tr>
                        <td class="df-detail-label" width="34%" style="font-size:11.5px; font-weight:700; color:#64748b; text-transform:uppercase; letter-spacing:0.04em;">Invigilator</td>
                        <td class="df-detail-val" style="font-size:13px; font-weight:700; color:#0f172a;">${item.invigilatorName}${item.designation ? ` (${item.designation})` : ''}</td>
                      </tr>
                    </table>
                  </td>
                </tr>
                <tr>
                  <td style="padding:10px 14px;">
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                      <tr>
                        <td class="df-detail-label" width="34%" style="font-size:11.5px; font-weight:700; color:#64748b; text-transform:uppercase; letter-spacing:0.04em;">Examination</td>
                        <td class="df-detail-val" style="font-size:13px; font-weight:700; color:#0f172a;">${item.examName}</td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>

              <!-- Reporting Instructions -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-bottom:20px;">
                <tr>
                  <td class="df-box-amber" style="background-color:#fffbeb; border:1px solid #fcd34d; border-radius:10px; padding:10px 13px; font-size:12.5px; color:#92400e; line-height:1.45;">
                    <strong>Reporting Instructions:</strong> ${instructions}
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

    const subjectLine = `Duty Reminder: ${item.examName} — ${item.dateDDMMYYYY} (Room ${item.roomNo || 'TBA'})`;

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
