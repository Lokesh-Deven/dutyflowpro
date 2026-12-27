import { NextRequest, NextResponse } from 'next/server';
import { sendDutySummaryEmails, SendEmailPayload } from '@/lib/sendgrid';
import { supabase } from '@/lib/supabase';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function POST(request: NextRequest) {
  try {
    // 1. Backend Security Check: Verify Institution Approval Status
    const authHeader = request.headers.get('authorization');
    const token = authHeader?.replace(/^Bearer\s+/i, '');

    let directoryFromDb: any[] = [];
    if (token) {
      const { data: { user }, error: authError } = await supabase.auth.getUser(token);
      if (user && !authError) {
        const { data: profile } = await supabase
          .from('profiles')
          .select('approval_status, institution_code, invigilator_directory')
          .eq('id', user.id)
          .maybeSingle();

        if (Array.isArray(profile?.invigilator_directory)) {
          directoryFromDb = profile.invigilator_directory;
        }

        const status = profile?.approval_status || (profile?.institution_code ? 'approved' : 'pending');
        if (status !== 'approved') {
          return NextResponse.json(
            {
              success: false,
              total: 0,
              sent: 0,
              failed: 0,
              results: [],
              error: 'Your institution registration is awaiting Super Admin approval. Duty summary email dispatch is restricted until approved.',
            },
            { status: 403 }
          );
        }
      }
    }

    const body = await request.json() as SendEmailPayload;

    if (!body || !Array.isArray(body.items) || body.items.length === 0) {
      return NextResponse.json(
        {
          success: false,
          total: 0,
          sent: 0,
          failed: 0,
          results: [],
          error: 'No recipient items provided to send.',
        },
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

    // Server-side gender enrichment from Supabase Invigilator Directory (fallback when missing on item)
    if (directoryFromDb.length > 0 && Array.isArray(body.items)) {
      const norm = (v?: string) => (v || '').trim().toLowerCase().replace(/\s+/g, ' ');
      body.items = body.items.map((item) => {
        if (item.gender === 'M' || item.gender === 'F') return item;
        const emailKey = norm(item.to);
        const nameKey = norm(item.invigilatorName);
        const match =
          directoryFromDb.find((d) => nameKey && norm(d?.name) === nameKey) ||
          directoryFromDb.find((d) => emailKey && !emailKey.includes('username@') && norm(d?.email) === emailKey);
        if (match?.gender === 'M' || match?.gender === 'F') {
          return { ...item, gender: match.gender };
        }
        return item;
      });
    }

    const summary = await sendDutySummaryEmails(body);

    return NextResponse.json(summary, {
      status: summary.sent > 0 || summary.failed === 0 ? 200 : 500,
    });
  } catch (error: any) {
    console.error('Error in send-duty-summary API:', error);
    return NextResponse.json(
      {
        success: false,
        total: 0,
        sent: 0,
        failed: 0,
        results: [],
        error: error?.message || 'An unexpected error occurred while processing emails.',
      },
      { status: 500 }
    );
  }
}
