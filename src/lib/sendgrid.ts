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
 * "Greetings! [Invigilator Name], Your examination duties have been assigned. Please find the attached Duty Summary for your reference. Regards DutyFlow - Examination Duty Management Platform"
 */
export function generatePlainTextEmail(invigilatorName: string): string {
  const salutationName = formatSalutationName(invigilatorName);
  return `Greetings! ${salutationName},\n\nYour examination duties have been assigned. Please find the attached Duty Summary for your reference.\n\nRegards,\nDutyFlow`;
}

/**
 * Generate rich responsive HTML email body matching institution branding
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
  <title>Examination Duty Allotment</title>
  <style>
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
      color: #1e293b;
      line-height: 1.6;
      margin: 0;
      padding: 24px 12px;
      background-color: #f8fafc;
    }
    .email-container {
      max-width: 580px;
      margin: 0 auto;
      background: #ffffff;
      border-radius: 14px;
      border: 1px solid #e2e8f0;
      overflow: hidden;
      box-shadow: 0 4px 12px rgba(15, 23, 42, 0.06);
    }
    .header {
      background: linear-gradient(135deg, #3730a3 0%, #4f46e5 100%);
      padding: 28px 24px;
      text-align: center;
      color: #ffffff;
    }
    .header h1 {
      margin: 0 0 6px 0;
      font-size: 20px;
      font-weight: 700;
      letter-spacing: -0.015em;
    }
    .header p {
      margin: 0;
      font-size: 13.5px;
      color: #e0e7ff;
      opacity: 0.95;
    }
    .content {
      padding: 30px 24px;
      font-size: 15px;
      color: #334155;
    }
    .salutation {
      font-size: 16px;
      margin-bottom: 16px;
    }
    .body-message {
      margin: 16px 0;
      font-size: 15px;
      color: #334155;
    }
    .signoff {
      margin-top: 28px;
      padding-top: 16px;
      border-top: 1px solid #f1f5f9;
    }
    .signature {
      font-weight: 700;
      color: #4f46e5;
      font-size: 15px;
    }
    .footer {
      padding: 16px 24px;
      background: #f8fafc;
      border-top: 1px solid #f1f5f9;
      text-align: center;
      font-size: 12px;
      color: #64748b;
    }
  </style>
</head>
<body>
  <div class="email-container">
    <div class="header">
      <h1>${institutionTitle}</h1>
      <p>${examinationSubtitle}</p>
    </div>
    <div class="content">
      <div class="salutation">Greetings! <strong>${salutationName}</strong>,</div>
      <div class="body-message">
        Your examination duties have been assigned. Please find the attached Duty Summary for your reference.
      </div>
      <div class="signoff">
        <div>Regards,</div>
        <div class="signature">DutyFlow</div>
      </div>
    </div>
    <div class="footer">
      Automated dispatch from DutyFlow • Please do not reply directly to this notification
    </div>
  </div>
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
    `Greetings! ${salutation},`,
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
  const instructions =
    item.reportingInstructions?.trim() ||
    'Please report to the Examination Cell / Control Room at least 30 minutes before the session commencement.';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Examination Duty Reminder</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #1e293b; line-height: 1.6; margin: 0; padding: 24px 12px; background-color: #f8fafc; }
    .container { max-width: 580px; margin: 0 auto; background: #ffffff; border-radius: 14px; border: 1px solid #e2e8f0; overflow: hidden; box-shadow: 0 4px 12px rgba(15, 23, 42, 0.06); }
    .header { background: linear-gradient(135deg, #1e1b4b 0%, #4338ca 100%); padding: 24px; text-align: center; color: #ffffff; }
    .header h1 { margin: 0 0 4px 0; font-size: 20px; font-weight: 800; }
    .header p { margin: 0; font-size: 13px; color: #e0e7ff; }
    .body { padding: 24px; }
    .badge { display: inline-block; background: #eef2ff; color: #3730a3; border: 1px solid #c7d2fe; font-size: 11px; font-weight: 700; text-transform: uppercase; padding: 3px 10px; border-radius: 999px; margin-bottom: 12px; }
    table { width: 100%; border-collapse: collapse; margin: 16px 0; font-size: 13.5px; }
    td { padding: 10px 12px; border: 1px solid #e2e8f0; }
    td.label { width: 38%; font-weight: 700; color: #475569; background: #f8fafc; }
    td.val { font-weight: 600; color: #0f172a; }
    .room-highlight { font-size: 16px; font-weight: 800; color: #3730a3; }
    .instructions { background: #fffbeb; border: 1px solid #fde68a; border-radius: 10px; padding: 12px 14px; font-size: 13px; color: #92400e; margin-top: 16px; }
    .footer { background: #f1f5f9; padding: 14px 24px; text-align: center; font-size: 12px; color: #64748b; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1>Examination Duty Reminder</h1>
      <p>${inst}</p>
    </div>
    <div class="body">
      <div class="badge">${item.role} Duty</div>
      <p style="margin: 0 0 12px 0;">Greetings! <strong>${salutation}</strong>,</p>
      <p style="margin: 0 0 16px 0;">This is a reminder for your scheduled examination duty. Please review your assignment details below:</p>
      <table>
        <tr><td class="label">Invigilator</td><td class="val">${item.invigilatorName}${item.designation ? ` (${item.designation})` : ''}</td></tr>
        <tr><td class="label">Examination</td><td class="val">${item.examName}</td></tr>
        <tr><td class="label">Date &amp; Day</td><td class="val">${item.dateDDMMYYYY}${item.day ? ` • ${item.day}` : ''}</td></tr>
        <tr><td class="label">Subject</td><td class="val">${item.subject || 'As per Timetable'}</td></tr>
        <tr><td class="label">Session Timings</td><td class="val">${item.sessionTimings}</td></tr>
        <tr><td class="label">Assigned Room No.</td><td class="val room-highlight">${item.roomNo || 'TBA'}</td></tr>
      </table>
      <div class="instructions">
        <strong>Reporting Instructions:</strong> ${instructions}
      </div>
    </div>
    <div class="footer">
      Sent via <strong>DutyFlow</strong> • Examination Duty Management Platform
    </div>
  </div>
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
