import { NextRequest, NextResponse } from 'next/server';
import sgMail from '@sendgrid/mail';
import { supabase } from '@/lib/supabase';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export interface HallTicketEmailItem {
  to: string;
  studentName: string;
  registerNumber: string;
  pdfBase64: string;
  fileName?: string;
}

export interface SendHallTicketsPayload {
  items: HallTicketEmailItem[];
  examName?: string;
  collegeName?: string;
}

export async function POST(request: NextRequest) {
  try {
    const authHeader = request.headers.get('authorization');
    const token = authHeader?.replace(/^Bearer\s+/i, '');

    if (token) {
      const { data: { user }, error: authError } = await supabase.auth.getUser(token);
      if (user && !authError) {
        const { data: profile } = await supabase
          .from('profiles')
          .select('approval_status, institution_code')
          .eq('id', user.id)
          .maybeSingle();

        const status = profile?.approval_status || (profile?.institution_code ? 'approved' : 'pending');
        if (status !== 'approved') {
          return NextResponse.json(
            {
              success: false,
              total: 0,
              sent: 0,
              failed: 0,
              results: [],
              error: 'Your institution registration is awaiting Super Admin approval. Email dispatch is restricted until approved.',
            },
            { status: 403 }
          );
        }
      }
    }

    const body = (await request.json()) as SendHallTicketsPayload;
    if (!body || !Array.isArray(body.items) || body.items.length === 0) {
      return NextResponse.json(
        { success: false, total: 0, sent: 0, failed: 0, results: [], error: 'No recipient items provided.' },
        { status: 400 }
      );
    }

    const apiKey = (process.env.SENDGRID_API_KEY || '').trim().replace(/^["']|["']$/g, '');
    if (!apiKey) {
      return NextResponse.json(
        {
          success: false,
          total: body.items.length,
          sent: 0,
          failed: body.items.length,
          results: [],
          error: 'SendGrid API Key (SENDGRID_API_KEY) is not configured in the server environment variables.',
        },
        { status: 400 }
      );
    }

    const fromEmail = (process.env.SENDGRID_FROM_EMAIL || '').trim().replace(/^["']|["']$/g, '');
    if (!fromEmail) {
      return NextResponse.json(
        {
          success: false,
          total: body.items.length,
          sent: 0,
          failed: body.items.length,
          results: [],
          error: 'SendGrid Sender Email (SENDGRID_FROM_EMAIL) is not configured in the server environment variables.',
        },
        { status: 400 }
      );
    }

    sgMail.setApiKey(apiKey);
    const examTitle = body.examName?.trim() || 'Examination';
    const institutionTitle = body.collegeName?.trim() || 'DutyFlow Examination Cell';

    const results: Array<{
      to: string;
      studentName: string;
      registerNumber: string;
      success: boolean;
      error?: string;
    }> = [];

    let sent = 0;
    let failed = 0;

    for (const item of body.items) {
      const to = (item.to || '').trim();
      if (!to || !to.includes('@')) {
        failed++;
        results.push({
          to,
          studentName: item.studentName,
          registerNumber: item.registerNumber,
          success: false,
          error: 'Missing or invalid email address',
        });
        continue;
      }

      try {
        const cleanFileName = item.fileName || `${item.registerNumber || 'HallTicket'}.pdf`;
        await sgMail.send({
          to,
          from: {
            email: fromEmail,
            name: institutionTitle,
          },
          subject: `Examination Hall Ticket - ${examTitle} (${item.registerNumber})`,
          text: `Dear ${item.studentName},\n\nPlease find attached your official Examination Hall Ticket (${item.registerNumber}) for ${examTitle} issued by ${institutionTitle}.\n\nPlease carry a printed copy along with your College ID Card to the examination hall.\n\nRegards,\n${institutionTitle}`,
          html: `<div style="font-family:system-ui,-apple-system,sans-serif;max-width:560px;margin:0 auto;padding:24px;border:1px solid #e2e8f0;border-radius:12px;">
            <h2 style="margin:0 0 12px;color:#1e293b;font-size:18px;">Official Examination Hall Ticket</h2>
            <p style="margin:0 0 12px;color:#334155;font-size:14px;">Dear <strong>${item.studentName}</strong> (${item.registerNumber}),</p>
            <p style="margin:0 0 16px;color:#334155;font-size:14px;">Please find attached your Examination Hall Ticket for <strong>${examTitle}</strong> issued by <strong>${institutionTitle}</strong>.</p>
            <p style="margin:0;color:#64748b;font-size:12px;">Carry a printed copy of this Hall Ticket along with your College ID Card to the examination hall.</p>
          </div>`,
          attachments: [
            {
              content: item.pdfBase64,
              filename: cleanFileName,
              type: 'application/pdf',
              disposition: 'attachment',
            },
          ],
        });
        sent++;
        results.push({
          to,
          studentName: item.studentName,
          registerNumber: item.registerNumber,
          success: true,
        });
      } catch (err: any) {
        failed++;
        results.push({
          to,
          studentName: item.studentName,
          registerNumber: item.registerNumber,
          success: false,
          error: err?.response?.body?.errors?.[0]?.message || err?.message || 'Failed to send email',
        });
      }
    }

    return NextResponse.json(
      {
        success: sent > 0 || failed === 0,
        total: body.items.length,
        sent,
        failed,
        results,
      },
      { status: sent > 0 || failed === 0 ? 200 : 500 }
    );
  } catch (error: any) {
    console.error('Error in send-hall-tickets API:', error);
    return NextResponse.json(
      {
        success: false,
        total: 0,
        sent: 0,
        failed: 0,
        results: [],
        error: error?.message || 'An unexpected error occurred while dispatching hall ticket emails.',
      },
      { status: 500 }
    );
  }
}
