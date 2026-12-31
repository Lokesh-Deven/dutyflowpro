import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import {
  buildSessionSyncKey,
  doSessionTimingsMatch,
  formatDateISO,
  normalizeRollKey,
  SyncedHallTicketSessionRecord,
} from '@/lib/hall-ticket-room-sync-service';
import { supabase } from '@/lib/supabase';
import { normalizeStudentPhotoUrl, withCacheBuster } from '@/lib/student-master-service';
import { filterAndSortUpcomingExams } from '@/lib/student-exam-filter';
import { StudentExaminationDetail } from '@/lib/student-portal-types';
import { StudentRecord, StudentSubject, SeatingAllocationRecord } from '@/lib/student-seating-types';
import {
  savePublishedAllocationServer,
  unpublishAllocationServer,
  deleteAllocationServer,
  getPublishedDataServer,
  saveInvigilatorDataServer,
} from '@/lib/server-published-store';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const NO_CACHE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0',
  'CDN-Cache-Control': 'no-store',
  'Vercel-CDN-Cache-Control': 'no-store',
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

function formatExamDate(dateStr: string): { formatted: string; day: string } {
  if (!dateStr) return { formatted: 'Date TBA', day: '' };
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return { formatted: dateStr, day: '' };
    const day = d.toLocaleDateString('en-US', { weekday: 'long' });
    const formatted = d.toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
    return { formatted, day };
  } catch (_) {
    return { formatted: dateStr, day: '' };
  }
}

function formatPosition(pos: string | undefined): 'Left' | 'Center' | 'Right' | 'Side A' | 'Side B' | 'Unassigned' {
  if (!pos) return 'Unassigned';
  const p = pos.toUpperCase();
  if (p === 'SIDE_A' || p === 'SIDE A' || p === 'LEFT' || p === 'L') return 'Side A';
  if (p === 'SIDE_B' || p === 'SIDE B' || p === 'RIGHT' || p === 'R') return 'Side B';
  if (p === 'CENTER' || p === 'C' || p === 'MIDDLE' || p === 'M') return 'Center';
  return 'Unassigned';
}

function normalizeStudentRoll(val: string | null | undefined): string {
  if (!val) return '';
  return String(val).trim().replace(/\s+/g, '').toLowerCase();
}

function matchStudentRoll(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b) return false;
  const normA = normalizeStudentRoll(a);
  const normB = normalizeStudentRoll(b);
  if (normA === normB) return true;
  const cleanA = normA.replace(/[-_.]/g, '');
  const cleanB = normB.replace(/[-_.]/g, '');
  return cleanA === cleanB;
}

function getStudentRecordRoll(student: any): string {
  if (!student) return '';
  return String(
    student.rollNo ||
    student.rollNumber ||
    student.roll_number ||
    student.registerNumber ||
    student.register_number ||
    student.regNo ||
    student.reg_no ||
    student.admissionNo ||
    student.admission_no ||
    student.id ||
    ''
  ).trim();
}

/**
 * Builds StudentExaminationDetail array for a given student from raw seating allocations.
 * STRICT VISIBILITY RULE: Only allocations marked as Published (isPublished: true) are shown to students.
 */
function extractStudentExaminations(
  allocations: SeatingAllocationRecord[],
  targetRoll: string,
  matchedStudent?: StudentRecord,
  matchedSubject?: StudentSubject
): StudentExaminationDetail[] {
  const cleanRoll = targetRoll.trim();
  const results: StudentExaminationDetail[] = [];
  const seenKeys = new Set<string>();
  const todayStr = new Date().toISOString().slice(0, 10);

  for (const alloc of allocations) {
    const isPub = alloc.isPublished === true || alloc.status === 'Published';
    if (!alloc || !isPub || !Array.isArray(alloc.roomPlans)) continue;

    const examName = alloc.examination?.examName || alloc.name || 'Examination';
    const examDate = alloc.examination?.date || '';
    const startTime = alloc.examination?.startTime || '';
    const endTime = alloc.examination?.endTime || '';
    const timeSlot = startTime && endTime ? `${startTime} – ${endTime}` : startTime || 'Session TBA';
    const { formatted: formattedDate, day: dayOfWeek } = formatExamDate(examDate);

    for (const roomPlan of alloc.roomPlans) {
      if (!roomPlan || !Array.isArray(roomPlan.benches)) continue;

      for (const bench of roomPlan.benches) {
        const seats = bench.seats || (bench as any).positions || [];
        if (!Array.isArray(seats)) continue;

        for (const seat of seats) {
          if (!seat || !seat.student) continue;

          const sStudent = seat.student;
          const sRoll = getStudentRecordRoll(sStudent);
          if (matchStudentRoll(sRoll, cleanRoll)) {
            const subjectName = seat.subjectName || (matchedSubject ? matchedSubject.name : 'General Subject');
            const dedupeKey = `${alloc.id}-${roomPlan.roomId || roomPlan.roomNo}-${bench.benchNumber}-${seat.position}`.toLowerCase();

            if (!seenKeys.has(dedupeKey)) {
              seenKeys.add(dedupeKey);
              const isToday = examDate === todayStr;
              const isUpcoming = examDate >= todayStr;
              const isPast = examDate < todayStr && !isToday;
              const benchLabel = `${bench.side === 'LEFT' ? 'L' : bench.side === 'MIDDLE' ? 'M' : 'R'}${bench.benchNumber}`;

              results.push({
                id: `exam-${alloc.id}-${roomPlan.roomId || roomPlan.roomNo}-${bench.benchNumber}-${seat.position}`,
                examId: alloc.id,
                examName,
                date: examDate,
                formattedDate,
                dayOfWeek,
                startTime,
                endTime,
                timeSlot,
                subjectId: sStudent.subjectId || seat.subjectId || matchedSubject?.id || '',
                subjectName,
                subjectCode: sStudent.section || matchedSubject?.code || '',
                courseStream: sStudent.section ? `Section ${sStudent.section}` : 'Standard Stream',
                section: sStudent.section || matchedStudent?.section || 'A',
                studentName: sStudent.name || matchedStudent?.name || 'Student',
                registerNumber: sStudent.rollNo || targetRoll,
                roomNo: String(roomPlan.roomNo),
                roomId: roomPlan.roomId,
                benchNumber: benchLabel,
                benchSide: bench.side,
                position: formatPosition(seat.position),
                positionSlot: seat.position,
                rowLabel: undefined,
                isToday,
                isUpcoming,
                isPast,
                status: 'Confirmed',
              });
            }
          }
        }
      }
    }
  }

  // Sort: Today first, then Confirmed, then Upcoming by date
  results.sort((a, b) => {
    if (a.isToday && !b.isToday) return -1;
    if (!a.isToday && b.isToday) return 1;
    if (a.status === 'Confirmed' && b.status !== 'Confirmed') return -1;
    if (a.status !== 'Confirmed' && b.status === 'Confirmed') return 1;
    if (a.isUpcoming && !b.isUpcoming) return -1;
    if (!a.isUpcoming && b.isUpcoming) return 1;
    if (a.date && b.date) return a.date.localeCompare(b.date);
    return 0;
  });

  return results;
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const rawCode = (searchParams.get('institutionCode') || '').trim();
    const institutionCode = rawCode && rawCode.length <= 3 ? rawCode.padStart(3, '0') : rawCode;
    const rawInstId = (searchParams.get('institutionId') || '').trim();
    const institutionIdParam =
      rawInstId === 'guest-session' || rawInstId === 'guest' ? '' : rawInstId;
    const registerNumber = (searchParams.get('registerNumber') || '').trim().toUpperCase();
    const isDashboardMode = (searchParams.get('mode') || '').trim().toLowerCase() === 'dashboard';

    if (!institutionCode && !institutionIdParam) {
      return NextResponse.json(
        { success: false, error: 'Institution code or id is required.' },
        { status: 400, headers: NO_CACHE_HEADERS }
      );
    }

    let institutionId: string = institutionIdParam;
    let resolvedCode: string = institutionCode;
    let institutionName: string = 'Institution';
    let calendarSchedules: any[] = [];
    let publishedTimetables: any[] = [];
    let workspace: any = null;
    let allocations: SeatingAllocationRecord[] = [];
    let hallTicketRoomSync: Record<string, SyncedHallTicketSessionRecord> = {};

    const db = getServerDb(req);
    const isUUIDParam = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(institutionIdParam);

    // Build parallel initial queries so there is NO sequential waterfall
    const rpcPromise = db
      .rpc('get_student_portal_sync_data', {
        p_institution_code: institutionCode || '',
        p_institution_id: institutionIdParam || null,
      })
      .then(
        (r) => r,
        () => ({ data: null, error: true })
      );

    // Minimal column projection on saved_allotments (avoids fetching unused large columns)
    const allotmentsPromise = isUUIDParam
      ? db
          .from('saved_allotments')
          .select('id, status, name, assignments')
          .eq('user_id', institutionIdParam)
          .order('created_at', { ascending: false })
          .then(
            (r) => r,
            () => ({ data: null, error: true })
          )
      : Promise.resolve({ data: null, error: null });

    const profilePromise = isUUIDParam
      ? db
          .from('profiles')
          .select('institution_name, institution_code')
          .eq('id', institutionIdParam)
          .maybeSingle()
          .then(
            (r) => r,
            () => ({ data: null, error: true })
          )
      : Promise.resolve({ data: null, error: null });

    // Defer published_timetables query in dashboard mode (loaded on demand on Timetable/Hall Ticket tabs)
    const timetablesPromise =
      !isDashboardMode && (institutionIdParam || resolvedCode)
        ? (() => {
            let q = db
              .from('published_timetables')
              .select('id, institution_id, institution_code, institution_name, examination_name, timetable_data, published_at, updated_at')
              .order('published_at', { ascending: false });
            const orParts: string[] = [];
            if (institutionIdParam) orParts.push(`institution_id.eq.${institutionIdParam}`);
            for (const cv of buildCodeVariants(resolvedCode)) {
              orParts.push(`institution_code.eq.${cv}`);
            }
            if (orParts.length === 1) {
              if (institutionIdParam) q = q.eq('institution_id', institutionIdParam);
              else q = q.eq('institution_code', buildCodeVariants(resolvedCode)[0]);
            } else if (orParts.length > 1) {
              q = q.or(orParts.join(','));
            }
            return q.then(
              (r) => r,
              () => ({ data: null, error: true })
            );
          })()
        : Promise.resolve({ data: null, error: null });

    const [rpcResult, allotmentsResult, profileResult, timetablesResult] = await Promise.all([
      rpcPromise,
      allotmentsPromise,
      profilePromise,
      timetablesPromise,
    ]);

    const rpcData = !rpcResult?.error ? (rpcResult as any)?.data : null;
    if (rpcData && rpcData.success) {
      institutionId = rpcData.institutionId;
      resolvedCode = rpcData.institutionCode;
      institutionName = rpcData.institutionName;
      calendarSchedules = isDashboardMode ? [] : rpcData.calendar || [];
      workspace = rpcData.workspace;
      allocations = rpcData.allocations || [];
    }

    // Apply profile resolution if still generic
    const initialProfRow = (profileResult as any)?.data;
    if (initialProfRow?.institution_name && (!institutionName || institutionName === 'Institution' || institutionName === 'Guest Profile')) {
      institutionName = initialProfRow.institution_name;
    }
    if (initialProfRow?.institution_code && !resolvedCode) {
      resolvedCode = initialProfRow.institution_code;
    }

    // Apply shared server published store (fast synchronous memory/file read)
    const serverPublished = getPublishedDataServer(resolvedCode, institutionId);
    if (serverPublished) {
      if (serverPublished.institutionName && institutionName === 'Institution') {
        institutionName = serverPublished.institutionName;
      }
      if (serverPublished.institutionId && !institutionId) {
        institutionId = serverPublished.institutionId;
      }
      if (serverPublished.workspace && !workspace) {
        workspace = serverPublished.workspace;
      }
      for (const sAlloc of serverPublished.allocations) {
        if (sAlloc && sAlloc.id && !allocations.some((a) => a.id === sAlloc.id)) {
          allocations.push(sAlloc);
        }
      }
    }

    // Batched institution resolution fallback only if still unresolved (no sequential loops)
    if (!institutionId && resolvedCode) {
      const codeVariants = buildCodeVariants(resolvedCode);
      const [regLookup, profLookup] = await Promise.all([
        db
          .from('institution_code_registry')
          .select('institution_id, institution_code, institution_name')
          .in('institution_code', codeVariants)
          .limit(1)
          .then((r) => r, () => ({ data: null })),
        db
          .from('profiles')
          .select('id, institution_code, institution_name')
          .in('institution_code', codeVariants)
          .limit(1)
          .then((r) => r, () => ({ data: null })),
      ]);

      const regData = Array.isArray(regLookup?.data) ? regLookup.data[0] : null;
      const profData = Array.isArray(profLookup?.data) ? profLookup.data[0] : null;
      if (regData?.institution_id) {
        institutionId = regData.institution_id;
        resolvedCode = regData.institution_code || resolvedCode;
        institutionName = regData.institution_name || institutionName;
      } else if (profData?.id) {
        institutionId = profData.id;
        resolvedCode = profData.institution_code || resolvedCode;
        institutionName = profData.institution_name || institutionName;
      }
    }

    // Merge saved_allotments rows (fetch now only if institutionId wasn't a UUID in the initial parallel batch)
    let allotmentsData: any[] | null = Array.isArray((allotmentsResult as any)?.data)
      ? (allotmentsResult as any).data
      : null;

    if (!allotmentsData && institutionId && !isUUIDParam) {
      const isUUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(institutionId);
      if (isUUID) {
        const { data } = await db
          .from('saved_allotments')
          .select('id, status, name, assignments')
          .eq('user_id', institutionId)
          .order('created_at', { ascending: false });
        if (Array.isArray(data)) allotmentsData = data;
      }
    }

    if (allotmentsData && Array.isArray(allotmentsData)) {
      for (const row of allotmentsData) {
        if (row.id === `dutyflow_workspace_${institutionId}` && row.assignments?.workspace) {
          workspace = {
            ...(workspace || {}),
            ...row.assignments.workspace,
          };
        } else if (
          row.id === `dutyflow_hallticket_room_sync_${institutionId}` ||
          row.assignments?._record_type === 'HallTicketRoomSync'
        ) {
          if (row.assignments?.sessions && typeof row.assignments.sessions === 'object') {
            hallTicketRoomSync = row.assignments.sessions;
          }
        } else if (
          row.assignments?._record_type === 'SeatingAllocation' ||
          row.assignments?.seatingAllocation ||
          (row.id && String(row.id).startsWith('alloc-'))
        ) {
          const alloc = row.assignments?.seatingAllocation || row;
          if (alloc && alloc.id) {
            if (row.status === 'Published' || alloc.status === 'Published' || alloc.isPublished) {
              alloc.status = 'Published';
              alloc.isPublished = true;
            }
            if (alloc.isPublished && !allocations.some((a) => a.id === alloc.id)) {
              allocations.push(alloc);
            }
          }
        }
      }
    }

    // Apply published timetables (only fetched when !isDashboardMode)
    const ptData = (timetablesResult as any)?.data;
    if (!isDashboardMode && Array.isArray(ptData)) {
      publishedTimetables = ptData.map((row: any) => ({
        id: row.id,
        institutionId: row.institution_id,
        institutionCode: row.institution_code,
        institutionName: row.institution_name,
        examinationName: row.examination_name,
        timetable: row.timetable_data,
        isActive: row.timetable_data?.isActive !== false,
        publishedAt: row.published_at,
        updatedAt: row.updated_at,
      }));
    }

    // Step 3: Student-specific resolution
    let matchedStudent: StudentRecord | undefined = undefined;
    let matchedSubject: StudentSubject | undefined = undefined;
    let matchedMasterProfile: any = null;
    let studentExaminations: StudentExaminationDetail[] = [];

    if (registerNumber) {
      // Look in workspace student rosters
      if (workspace?.studentsBySubject && typeof workspace.studentsBySubject === 'object') {
        for (const [subjKey, list] of Object.entries(workspace.studentsBySubject)) {
          if (!Array.isArray(list)) continue;
          const found = list.find((s: any) => matchStudentRoll(getStudentRecordRoll(s), registerNumber));
          if (found) {
            matchedStudent = found;
            const subId = found.subjectId || subjKey;
            if (Array.isArray(workspace?.subjects)) {
              matchedSubject = workspace.subjects.find((s: any) => s.id === subId || s.name === subId);
            }
            break;
          }
        }
      }

      // Look in workspace studentMasterProfiles (from Student Directory)
      if (Array.isArray(workspace?.studentMasterProfiles)) {
        const foundMaster = workspace.studentMasterProfiles.find((p: any) =>
          matchStudentRoll(p?.registerNumber || p?.rollNo || p?.id, registerNumber)
        );
        if (foundMaster) {
          matchedMasterProfile = foundMaster;
          if (!matchedStudent) {
            matchedStudent = {
              id: foundMaster.id || foundMaster.registerNumber,
              rollNo: foundMaster.registerNumber,
              name: foundMaster.name || 'Student',
              section: foundMaster.className || 'A',
              subjectId: foundMaster.combination || foundMaster.stream || 'master',
              createdAt: foundMaster.createdAt || new Date().toISOString(),
            };
            matchedSubject = {
              id: foundMaster.combination || 'master',
              name: `${foundMaster.stream || 'PU'} • ${foundMaster.combination || 'General'}`.trim(),
              code: foundMaster.combination || '',
              expectedStudents: 60,
              uploadedStudentsCount: 60,
              createdAt: new Date().toISOString(),
            };
          }
        }
      }

      // Look in seating allocations for student seat
      for (const alloc of allocations) {
        if (!alloc || !Array.isArray(alloc.roomPlans)) continue;
        for (const room of alloc.roomPlans) {
          for (const bench of room.benches || []) {
            const seats = bench.seats || (bench as any).positions || [];
            if (!Array.isArray(seats)) continue;

            for (const seat of seats) {
              const sRoll = getStudentRecordRoll(seat?.student);
              if (sRoll && matchStudentRoll(sRoll, registerNumber)) {
                if (!matchedStudent) {
                  matchedStudent = seat.student;
                }
                if (!matchedSubject && (seat.student?.subjectId || seat.subjectName)) {
                  matchedSubject = {
                    id: seat.student?.subjectId || 'subj',
                    name: seat.subjectName || 'Examination Subject',
                    code: seat.student?.section || '',
                    expectedStudents: 60,
                    uploadedStudentsCount: 60,
                    createdAt: new Date().toISOString(),
                  };
                }
                break;
              }
            }
            if (matchedStudent && matchedSubject) break;
          }
          if (matchedStudent && matchedSubject) break;
        }
        if (matchedStudent && matchedSubject) break;
      }

      // Extract all examination seating records from Published allocations,
      // matching & enriching with Automation-synced room data using normalized YYYY-MM-DD + roll_no + session timing.
      const rawExaminations = extractStudentExaminations(
        allocations,
        registerNumber,
        matchedStudent,
        matchedSubject
      );
      const syncedList = Object.values(hallTicketRoomSync);
      const normRoll = normalizeRollKey(registerNumber);

      studentExaminations = rawExaminations.map((ex) => {
        const exISO = formatDateISO(ex.date);
        const matchedSync = syncedList.find((s) => {
          if (ex.examId && s.allocationId && ex.examId === s.allocationId) {
            return true;
          }
          const syncISO = formatDateISO(s.dateISO || s.dateDDMMYYYY);
          if (exISO && syncISO && syncISO !== exISO) return false;
          return doSessionTimingsMatch(ex.timeSlot, s.sessionLabel);
        });

        const syncedSeat = matchedSync?.studentSeats?.[normRoll];
        if (syncedSeat && syncedSeat.roomNo) {
          return {
            ...ex,
            roomNo: syncedSeat.roomNo,
            benchNumber: syncedSeat.benchNumber || ex.benchNumber,
            benchSide: syncedSeat.benchSide || ex.benchSide,
            position: (syncedSeat.position || ex.position) as any,
            status: 'Confirmed',
          };
        }

        // Preserve real Room No. & Bench / Seat from any already-Published Seating Allocation
        if (ex.roomNo && ex.roomNo !== '—') {
          return {
            ...ex,
            status: 'Confirmed',
          };
        }

        return ex;
      });

      // Filter to strictly upcoming/live examinations in IST and sort chronologically
      // (historical records remain untouched in Supabase for Results, Calendar & Admin History)
      studentExaminations = filterAndSortUpcomingExams(studentExaminations);
    }

    const activeTimetableRecord =
      publishedTimetables.find((t: any) => t?.timetable?.isActive !== false) ||
      publishedTimetables[0] ||
      null;

    // Helper to extract a storage object path inside `dutyflow-files` from a URL or relative path
    const extractStoragePath = (raw?: string | null): string | null => {
      if (!raw || typeof raw !== 'string') return null;
      const trimmed = raw.trim();
      if (!trimmed || trimmed === '__IDB_SAVED__' || trimmed.startsWith('data:image/')) return null;
      const pubMatch = trimmed.match(/\/storage\/v1\/object\/(?:public|sign|authenticated)\/dutyflow-files\/([^?]+)/i);
      if (pubMatch?.[1]) return decodeURIComponent(pubMatch[1]);
      if (!trimmed.includes('://') && !trimmed.startsWith('/storage/') && /\.(jpe?g|png|webp|gif)$/i.test(trimmed)) {
        return trimmed.replace(/^\/+/, '').replace(/^dutyflow-files\//, '');
      }
      return null;
    };

    let mergedPhotoUrl: string | null = null;
    const rawPhotoCandidate =
      matchedMasterProfile?.photoUrl ||
      matchedMasterProfile?.photo_url ||
      matchedMasterProfile?.passportPhotoUrl ||
      matchedMasterProfile?.photoPath ||
      matchedMasterProfile?.photo_path ||
      null;
    const profilePhotoUpdatedAt =
      matchedMasterProfile?.photoUpdatedAt ||
      matchedMasterProfile?.photo_updated_at ||
      matchedMasterProfile?.updatedAt ||
      null;

    if (rawPhotoCandidate) {
      const storagePath = extractStoragePath(rawPhotoCandidate);
      const db = getServerDb();
      if (storagePath) {
        try {
          const { data: signedData } = await db.storage
            .from('dutyflow-files')
            .createSignedUrl(storagePath, 60 * 60 * 24 * 7);
          if (signedData?.signedUrl) {
            mergedPhotoUrl = withCacheBuster(signedData.signedUrl, profilePhotoUpdatedAt || Date.now());
          }
        } catch (_) {}

        if (!mergedPhotoUrl) {
          const { data: pubData } = db.storage.from('dutyflow-files').getPublicUrl(storagePath);
          if (pubData?.publicUrl) {
            mergedPhotoUrl = withCacheBuster(pubData.publicUrl, profilePhotoUpdatedAt || Date.now());
          }
        }
      }

      if (!mergedPhotoUrl) {
        const normalizedProfilePhoto = normalizeStudentPhotoUrl(rawPhotoCandidate);
        if (normalizedProfilePhoto) {
          mergedPhotoUrl = withCacheBuster(normalizedProfilePhoto, profilePhotoUpdatedAt || undefined);
        }
      }
    }

    const mergedMasterProfile = matchedMasterProfile
      ? {
          ...matchedMasterProfile,
          photoUrl: mergedPhotoUrl || matchedMasterProfile.photoUrl || null,
          photoUpdatedAt: profilePhotoUpdatedAt,
        }
      : null;

    const publishedHallTicket =
      mergedMasterProfile?.isHallTicketPublished === true
        ? {
            profile: mergedMasterProfile,
            examName:
              mergedMasterProfile.hallTicketExamName ||
              activeTimetableRecord?.examinationName ||
              'Examination',
            publishedAt: mergedMasterProfile.hallTicketPublishedAt || null,
            timetable: isDashboardMode ? null : activeTimetableRecord?.timetable || null,
            signatory: (workspace as any)?.signatory || null,
            allocations: isDashboardMode ? [] : allocations,
            hasFullData: !isDashboardMode,
          }
        : null;

    return NextResponse.json(
      {
        success: true,
        institutionId,
        institutionCode: resolvedCode,
        institutionName,
        student: matchedStudent || null,
        subject: matchedSubject || null,
        masterProfile: mergedMasterProfile
          ? {
              registerNumber: mergedMasterProfile.registerNumber,
              name: mergedMasterProfile.name,
              className: mergedMasterProfile.className,
              stream: mergedMasterProfile.stream,
              combination: mergedMasterProfile.combination,
              language: mergedMasterProfile.language,
              photoUrl: mergedPhotoUrl,
              photoUpdatedAt: profilePhotoUpdatedAt,
            }
          : null,
        examinations: studentExaminations,
        calendarSchedules: isDashboardMode ? [] : calendarSchedules,
        publishedTimetables: isDashboardMode ? [] : publishedTimetables,
        publishedHallTicket,
        hallTicketRoomSync: isDashboardMode ? {} : hallTicketRoomSync,
        seatingRooms: (() => {
          const roomMap = new Map<string, { roomNo: string; leftBenches: number; middleBenches: number; rightBenches: number; totalBenches: number }>();
          const normRoomKey = (val: any) => String(val || '').trim().replace(/^room\s+/i, '').toLowerCase();

          const wsRooms = [
            ...(Array.isArray(workspace?.seatingRooms) ? workspace.seatingRooms : []),
            ...(Array.isArray(workspace?.rooms) ? workspace.rooms : []),
          ];
          for (const r of wsRooms) {
            if (!r || !r.roomNo) continue;
            const key = normRoomKey(r.roomNo);
            const leftBenches = Math.max(0, Number(r.leftBenches ?? r.left_benches ?? 0));
            const middleBenches = Math.max(0, Number(r.middleBenches ?? r.middle_benches ?? 0));
            const rightBenches = Math.max(0, Number(r.rightBenches ?? r.right_benches ?? 0));
            roomMap.set(key, {
              roomNo: String(r.roomNo).trim(),
              leftBenches,
              middleBenches,
              rightBenches,
              totalBenches: Number(r.totalBenches ?? (leftBenches + middleBenches + rightBenches)),
            });
          }

          // Merge any roomPlans from allocations if not already present in workspace.seatingRooms
          for (const alloc of allocations) {
            for (const rp of alloc?.roomPlans || []) {
              if (!rp || !rp.roomNo) continue;
              const key = normRoomKey(rp.roomNo);
              if (roomMap.has(key)) continue;
              let leftBenches = Math.max(0, Number(rp.leftBenches ?? 0));
              let middleBenches = Math.max(0, Number(rp.middleBenches ?? 0));
              let rightBenches = Math.max(0, Number(rp.rightBenches ?? 0));
              for (const b of rp.benches || []) {
                const bn = Number(b.benchNumber) || 0;
                if (b.side === 'LEFT') leftBenches = Math.max(leftBenches, bn);
                else if (b.side === 'MIDDLE') middleBenches = Math.max(middleBenches, bn);
                else if (b.side === 'RIGHT') rightBenches = Math.max(rightBenches, bn);
              }
              roomMap.set(key, {
                roomNo: String(rp.roomNo).trim(),
                leftBenches,
                middleBenches,
                rightBenches,
                totalBenches: leftBenches + middleBenches + rightBenches,
              });
            }
          }

          return Array.from(roomMap.values());
        })(),
        totalAllocations: allocations.length,
        hasWorkspace: Boolean(workspace),
        timestamp: new Date().toISOString(),
      },
      { headers: NO_CACHE_HEADERS }
    );
  } catch (err: any) {
    console.error('Error in student-portal sync API:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Internal server error' },
      { status: 500, headers: NO_CACHE_HEADERS }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const action = (body.action || '').trim();
    const institutionCode = (body.institutionCode || '').trim() || '001';
    const institutionId = (body.institutionId || '').trim();
    const registerNumber = (body.registerNumber || '').trim();
    const institutionName = (body.institutionName || '').trim();

    // 1. Backend Publish Action
    if (action === 'publish' && body.allocation) {
      const alloc: SeatingAllocationRecord = body.allocation;
      const targetInstId = institutionId || body.userId;

      // Save directly to shared server store accessible by mobile, tablet, and computer
      const publishedAlloc = savePublishedAllocationServer({
        allocation: alloc,
        institutionCode,
        institutionId: targetInstId,
        institutionName,
        workspace: body.workspace,
      });

      // Also sync invigilator data if provided during publish
      if (body.invigilatorDirectory || body.savedAllotments) {
        saveInvigilatorDataServer({
          institutionCode,
          institutionId: targetInstId,
          institutionName,
          invigilatorDirectory: body.invigilatorDirectory || [],
          savedAllotments: body.savedAllotments || [],
        });
      }

      // Best-effort database sync (without invalid columns or crashing)
      if (targetInstId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(targetInstId)) {
        try {
          const now = new Date().toISOString();
          const payload: any = {
            id: alloc.id,
            user_id: targetInstId,
            name: alloc.name,
            status: 'Published',
            invigilators: [],
            examinations: [alloc.examination],
            assignments: {
              _record_type: 'SeatingAllocation',
              seatingAllocation: publishedAlloc,
            },
            created_at: alloc.createdAt || now,
            updated_at: now,
          };
          await supabase.from('saved_allotments').upsert(payload);
        } catch (_) {}
      }

      return NextResponse.json(
        { success: true, published: true, allocation: publishedAlloc },
        { headers: NO_CACHE_HEADERS }
      );
    }

    // 2. Batch Sync All Published Allocations Action
    if (action === 'sync-all' && Array.isArray(body.allocations)) {
      const targetInstId = institutionId || body.userId;
      for (const item of body.allocations) {
        if (item && item.id && (item.isPublished || item.status === 'Published')) {
          savePublishedAllocationServer({
            allocation: item,
            institutionCode,
            institutionId: targetInstId,
            institutionName,
            workspace: body.workspace,
          });
        }
      }
      return NextResponse.json(
        { success: true, synced: true, count: body.allocations.length },
        { headers: NO_CACHE_HEADERS }
      );
    }

    // 3. Backend Unpublish Action
    if (action === 'unpublish' && body.allocationId) {
      const allocId = body.allocationId;
      const targetInstId = institutionId || body.userId;

      unpublishAllocationServer({
        allocationId: allocId,
        institutionCode,
        institutionId: targetInstId,
      });

      if (targetInstId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(targetInstId)) {
        try {
          const { data: existing } = await supabase
            .from('saved_allotments')
            .select('*')
            .eq('id', allocId)
            .maybeSingle();

          if (existing) {
            const currentAlloc = existing.assignments?.seatingAllocation || {};
            const updatedPayload = {
              ...existing,
              status: 'Draft',
              assignments: {
                ...existing.assignments,
                seatingAllocation: {
                  ...currentAlloc,
                  isPublished: false,
                  status: 'Draft',
                  publishedAt: undefined,
                },
              },
              updated_at: new Date().toISOString(),
            };
            await supabase.from('saved_allotments').upsert(updatedPayload);
          }
        } catch (_) {}
      }

      return NextResponse.json({ success: true, published: false }, { headers: NO_CACHE_HEADERS });
    }

    // 4. Backend Delete Action
    if (action === 'delete' && body.allocationId) {
      const allocId = body.allocationId;
      const targetInstId = institutionId || body.userId;

      deleteAllocationServer({
        allocationId: allocId,
        institutionCode,
        institutionId: targetInstId,
      });

      if (targetInstId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(targetInstId)) {
        try {
          await supabase.from('saved_allotments').delete().eq('id', allocId);
        } catch (_) {}
      }

      return NextResponse.json({ success: true, deleted: true }, { headers: NO_CACHE_HEADERS });
    }

    // 5. Controlled Hall Ticket Room No. Sync (Student Seating -> Sync Rooms)
    if (action === 'sync-hallticket-rooms' && body.sessions && typeof body.sessions === 'object') {
      const targetInstId = institutionId || body.userId;
      let mergedSessions: Record<string, any> = { ...body.sessions };

      if (targetInstId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(targetInstId)) {
        const writeDb = getServerDb(req);
        const docId = `dutyflow_hallticket_room_sync_${targetInstId}`;

        // Preserve all existing synced sessions so partial updates never wipe prior sessions
        try {
          const { data: existingRow } = await writeDb
            .from('saved_allotments')
            .select('assignments')
            .eq('id', docId)
            .maybeSingle();
          const existingSessions = existingRow?.assignments?.sessions;
          if (existingSessions && typeof existingSessions === 'object') {
            mergedSessions = {
              ...existingSessions,
              ...body.sessions,
            };
          }
        } catch (_) {}

        const now = new Date().toISOString();
        const { data: savedRows, error } = await writeDb
          .from('saved_allotments')
          .upsert(
            {
              id: docId,
              user_id: targetInstId,
              name: 'Hall Ticket Room Sync',
              status: 'Published',
              invigilators: [],
              examinations: [],
              assignments: {
                _record_type: 'HallTicketRoomSync',
                sessions: mergedSessions,
                updatedAt: now,
              },
              created_at: now,
              updated_at: now,
            },
            { onConflict: 'id' }
          )
          .select('id');

        if (error) {
          return NextResponse.json(
            { success: false, error: error.message },
            { status: 500, headers: NO_CACHE_HEADERS }
          );
        }
        if (!savedRows || savedRows.length === 0) {
          return NextResponse.json(
            { success: false, error: 'Supabase blocked the Hall Ticket room sync write (0 rows updated).' },
            { status: 500, headers: NO_CACHE_HEADERS }
          );
        }
      }

      return NextResponse.json(
        { success: true, synced: true, count: Object.keys(mergedSessions).length, sessions: mergedSessions },
        { headers: NO_CACHE_HEADERS }
      );
    }

    // 6. Secure Student PIN Persistence in Supabase Postgres
    if (action === 'save-student-pin' && body.pinRecord && body.registerNumber) {
      const targetInstId = institutionId || body.userId;
      const cleanRoll = String(body.registerNumber).trim().toUpperCase();
      if (targetInstId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(targetInstId)) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
        const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
        const db = url && serviceKey
          ? createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })
          : supabase;

        const docId = `dutyflow_student_pins_${targetInstId}`;
        const { data: existing } = await db
          .from('saved_allotments')
          .select('assignments')
          .eq('id', docId)
          .maybeSingle();

        const currentPins = (existing?.assignments?.pins && typeof existing.assignments.pins === 'object')
          ? existing.assignments.pins
          : {};
        const now = new Date().toISOString();
        const updatedPins = {
          ...currentPins,
          [cleanRoll]: {
            ...body.pinRecord,
            registerNumber: cleanRoll,
            institutionId: targetInstId,
            updatedAt: now,
          },
        };

        const { error } = await db.from('saved_allotments').upsert({
          id: docId,
          user_id: targetInstId,
          name: 'Student Portal PINs',
          status: 'Published',
          invigilators: [],
          examinations: [],
          assignments: {
            _record_type: 'StudentPins',
            pins: updatedPins,
            updatedAt: now,
          },
          created_at: now,
          updated_at: now,
        });

        if (error) {
          return NextResponse.json(
            { success: false, error: error.message },
            { status: 500, headers: NO_CACHE_HEADERS }
          );
        }
      }
      return NextResponse.json({ success: true, saved: true }, { headers: NO_CACHE_HEADERS });
    }

    // 7. Sync Workspace / Student Master Profiles
    if (action === 'sync-workspace' && body.workspace) {
      const existingServer = getPublishedDataServer(institutionCode, institutionId);
      const mergedWorkspace = {
        ...(existingServer.workspace || {}),
        ...body.workspace,
      };
      saveInvigilatorDataServer({
        institutionCode,
        institutionId,
        institutionName,
      });
      // Also preserve workspace on server store by re-saving any existing allocation or workspace
      if (existingServer.allocations.length > 0) {
        savePublishedAllocationServer({
          allocation: existingServer.allocations[0],
          institutionCode,
          institutionId,
          institutionName,
          workspace: mergedWorkspace,
        });
      }
      return NextResponse.json({ success: true, synced: true }, { headers: NO_CACHE_HEADERS });
    }

    const getUrl = new URL(req.url);
    if (institutionCode) getUrl.searchParams.set('institutionCode', institutionCode);
    if (institutionId) getUrl.searchParams.set('institutionId', institutionId);
    if (registerNumber) getUrl.searchParams.set('registerNumber', registerNumber);

    return GET(new NextRequest(getUrl.toString(), { headers: req.headers }));
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'Invalid request body' },
      { status: 400, headers: NO_CACHE_HEADERS }
    );
  }
}

