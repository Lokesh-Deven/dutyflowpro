import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import { ExaminationTimetable, PublishedTimetableRecord } from '@/lib/examination-timetable-types';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const NO_CACHE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0',
  'Pragma': 'no-cache',
  'Expires': '0',
};

function getServerDb(req?: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (url && serviceKey) {
    return createClient(url, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const authHeader = req?.headers.get('authorization');
  if (url && anonKey && authHeader && authHeader.toLowerCase().startsWith('bearer ')) {
    return createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: authHeader } },
    });
  }
  return supabase;
}

function buildCodeVariants(rawCode: string): string[] {
  const clean = rawCode.trim();
  if (!clean) return [];
  const variants = new Set<string>([clean]);
  if (/^\d+$/.test(clean)) {
    variants.add(clean.padStart(3, '0'));
    variants.add(String(parseInt(clean, 10)));
  }
  return Array.from(variants);
}

function computeDateRange(rows: any[]): string {
  if (!Array.isArray(rows) || rows.length === 0) return 'No dates scheduled';
  const validDates = rows.filter((r) => Boolean(r.date)).sort((a, b) => a.date.localeCompare(b.date));
  if (validDates.length === 0) return 'No dates scheduled';
  if (validDates.length === 1) return validDates[0].displayDate || validDates[0].date;
  const first = validDates[0].displayDate || validDates[0].date;
  const last = validDates[validDates.length - 1].displayDate || validDates[validDates.length - 1].date;
  return `${first} – ${last}`;
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const institutionId = (searchParams.get('institutionId') || '').trim();
    const institutionCode = (searchParams.get('institutionCode') || '').trim();

    if (!institutionId && !institutionCode) {
      return NextResponse.json({ success: true, timetables: [] }, { headers: NO_CACHE_HEADERS });
    }

    const db = getServerDb();
    let query = db.from('published_timetables').select('*');

    const orParts: string[] = [];
    if (institutionId) {
      orParts.push(`institution_id.eq.${institutionId}`);
    }
    for (const codeVariant of buildCodeVariants(institutionCode)) {
      orParts.push(`institution_code.eq.${codeVariant}`);
    }

    if (orParts.length === 1) {
      if (institutionId) {
        query = query.eq('institution_id', institutionId);
      } else {
        query = query.eq('institution_code', buildCodeVariants(institutionCode)[0]);
      }
    } else if (orParts.length > 1) {
      query = query.or(orParts.join(','));
    }

    query = query.order('published_at', { ascending: false });

    const { data, error } = await query;

    if (error) {
      console.warn('published_timetables query note:', error.message);
      return NextResponse.json({ success: true, timetables: [], note: error.message }, { headers: NO_CACHE_HEADERS });
    }

    const formatted: PublishedTimetableRecord[] = (data || []).map((row: any) => {
      const tt: ExaminationTimetable = row.timetable_data;
      const rows = tt?.rows || [];
      const totalDays = rows.filter((r) => {
        const slots = r.slots && r.slots.length > 0 ? r.slots : [{ subjects: r.subjects || [] }];
        return slots.some((s) => s.subjects && s.subjects.length > 0);
      }).length;
      const totalSubjects = rows.reduce((acc, r) => {
        const slots = r.slots && r.slots.length > 0 ? r.slots : [{ subjects: r.subjects || [] }];
        return acc + slots.reduce((sAcc, s) => sAcc + (s.subjects ? s.subjects.length : 0), 0);
      }, 0);
      const classesCount = tt?.classes?.length || 0;

      return {
        id: row.id,
        institutionId: row.institution_id,
        institutionCode: row.institution_code,
        institutionName: row.institution_name,
        examinationName: row.examination_name,
        timetable: tt,
        isActive: tt?.isActive !== false,
        dateRange: computeDateRange(rows),
        totalDays,
        totalSubjects,
        classesCount,
        publishedAt: row.published_at,
        updatedAt: row.updated_at,
      };
    });

    return NextResponse.json({ success: true, timetables: formatted }, { headers: NO_CACHE_HEADERS });
  } catch (err: any) {
    console.error('Error in published-timetables GET:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Server error' },
      { status: 500, headers: NO_CACHE_HEADERS }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const timetable: ExaminationTimetable = body.timetable;
    const institutionId = (body.institutionId || '').trim();
    const rawCode = (body.institutionCode || '').trim();
    const institutionCode = rawCode && /^\d+$/.test(rawCode) ? rawCode.padStart(3, '0') : rawCode;
    const institutionName = (body.institutionName || timetable?.institutionName || 'Institution').trim();

    if (!timetable || !timetable.id || !institutionId) {
      return NextResponse.json(
        { success: false, error: 'Missing timetable or institution identification' },
        { status: 400, headers: NO_CACHE_HEADERS }
      );
    }

    const now = new Date().toISOString();
    const publishedTimetable: ExaminationTimetable = {
      ...timetable,
      isPublished: true,
      isActive: timetable.isActive !== false,
      publishedAt: now,
      updatedAt: now,
    };

    const payload = {
      id: timetable.id,
      institution_id: institutionId,
      institution_code: institutionCode || null,
      institution_name: institutionName,
      examination_name: timetable.examinationName || 'Examination Timetable',
      timetable_data: publishedTimetable,
      published_at: now,
      updated_at: now,
    };

    const db = getServerDb(req);
    const { error } = await db
      .from('published_timetables')
      .upsert(payload, { onConflict: 'id' });

    if (error) {
      console.error('Supabase published_timetables upsert error:', error.message);
      return NextResponse.json(
        { success: false, error: error.message, timetable: publishedTimetable },
        { status: 500, headers: NO_CACHE_HEADERS }
      );
    }

    return NextResponse.json(
      { success: true, timetable: publishedTimetable },
      { headers: NO_CACHE_HEADERS }
    );
  } catch (err: any) {
    console.error('Error in published-timetables POST:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Server error' },
      { status: 500, headers: NO_CACHE_HEADERS }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const id = (searchParams.get('id') || '').trim();
    const institutionId = (searchParams.get('institutionId') || '').trim();

    if (!id) {
      return NextResponse.json(
        { success: false, error: 'Missing timetable id' },
        { status: 400, headers: NO_CACHE_HEADERS }
      );
    }

    const db = getServerDb(req);
    let query = db.from('published_timetables').delete().eq('id', id);
    if (institutionId) {
      query = query.eq('institution_id', institutionId);
    }

    const { error } = await query;
    if (error) {
      console.warn('Error deleting published timetable:', error.message);
    }

    return NextResponse.json({ success: true }, { headers: NO_CACHE_HEADERS });
  } catch (err: any) {
    console.error('Error in published-timetables DELETE:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Server error' },
      { status: 500, headers: NO_CACHE_HEADERS }
    );
  }
}
