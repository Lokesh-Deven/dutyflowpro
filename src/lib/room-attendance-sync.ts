import { SeatingAllocationRecord, RoomSeatingPlan } from './student-seating-types';
import { SavedAllotment, SessionRoomAllocation, InvigilatorRoomDuty } from './types';
import {
  parseAppDate,
  formatAppDate,
  formatAppDateWithDay,
  formatTimingRange12Hour,
} from './date-utils';

export interface AttendanceExamGroup {
  examName: string;
  sessions: AttendanceSessionItem[];
}

export interface AttendanceSessionItem {
  id: string;
  examName: string;
  examId?: string;
  date: string;
  formattedDate: string;
  formattedDateWithDay: string;
  startTime: string;
  endTime: string;
  formattedTimings: string;
  sessionPeriod: 'Morning' | 'Afternoon' | 'Evening' | 'General';
  subjects: string[];
  totalRooms: number;
  totalStudents: number;
  sortTimestamp: number;
  allocation: SeatingAllocationRecord;
  roomAllocation: SessionRoomAllocation | null;
}

export interface AttendanceRoomRow {
  roomId: string;
  roomNo: string;
  totalBenches: number;
  studentCount: number;
  capacity: number;
  subject: string;
  subjectBreakdown: { name: string; count: number }[];
  invigilator: string;
  invigilatorId?: string;
  invigilatorDesignation?: string;
  isInvigilatorAssigned: boolean;
}

/**
 * Parses a 12-hour or 24-hour time string into minutes from midnight (0-1439).
 */
export function parseTimeToMinutes(timeStr?: string): number {
  if (!timeStr) return 0;
  const match = timeStr.trim().match(/(\d{1,2})[:.](\d{2})(?:\s*([AaPp][Mm]))?/);
  if (!match) return 0;
  let hours = parseInt(match[1], 10);
  const minutes = parseInt(match[2], 10);
  const ampm = match[3]?.toUpperCase();

  if (ampm === 'PM' && hours < 12) hours += 12;
  if (ampm === 'AM' && hours === 12) hours = 0;

  return hours * 60 + minutes;
}

/**
 * Derives session period (Morning / Afternoon / Evening) from start time.
 */
export function deriveSessionPeriod(
  startTime?: string
): 'Morning' | 'Afternoon' | 'Evening' | 'General' {
  if (!startTime) return 'General';
  const mins = parseTimeToMinutes(startTime);
  if (mins === 0 && !startTime.includes('12')) return 'General';
  if (mins < 12 * 60) return 'Morning';
  if (mins < 17 * 60) return 'Afternoon';
  return 'Evening';
}

/**
 * Normalizes a room number for cross-module matching (e.g., "Room 101" -> "101").
 */
export function normalizeRoomNo(roomNo?: string | number | null): string {
  if (roomNo === undefined || roomNo === null) return '';
  return String(roomNo)
    .trim()
    .replace(/^room\s*[-:.]?\s*/i, '')
    .trim()
    .toLowerCase();
}

/**
 * Normalizes a date string/Date strictly to pure IST YYYY-MM-DD (zero UTC shift).
 */
function toNormalizedDateKey(raw?: Date | string | null): string {
  const ist = toISTDateISO(raw);
  if (ist) return ist;
  const parsed = parseAppDate(raw);
  if (!parsed || isNaN(parsed.getTime())) return '';
  const y = parsed.getFullYear();
  const m = String(parsed.getMonth() + 1).padStart(2, '0');
  const d = String(parsed.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getAllocationSortTimestamp(alloc: SeatingAllocationRecord): number {
  const dateObj =
    parseAppDate(alloc.examination?.date) ||
    (alloc.createdAt ? new Date(alloc.createdAt) : null);
  if (!dateObj || isNaN(dateObj.getTime())) {
    return Number.MAX_SAFE_INTEGER;
  }
  const ts = new Date(
    dateObj.getFullYear(),
    dateObj.getMonth(),
    dateObj.getDate(),
    0,
    0,
    0,
    0
  );
  ts.setMinutes(parseTimeToMinutes(alloc.examination?.startTime));
  return ts.getTime();
}

/**
 * Finds the matching SessionRoomAllocation (invigilator duties per room) for a SeatingAllocationRecord
 * by checking activeAllotment first, then all savedAllotments.
 */
export function findMatchingSessionRoomAllocation(
  alloc: SeatingAllocationRecord,
  activeAllotment: SavedAllotment | null,
  savedAllotments: SavedAllotment[]
): SessionRoomAllocation | null {
  const candidates: SavedAllotment[] = [];
  if (activeAllotment) candidates.push(activeAllotment);
  for (const sa of savedAllotments || []) {
    if (!activeAllotment || sa.id !== activeAllotment.id) {
      candidates.push(sa);
    }
  }

  const targetExamId = alloc.examination?.examId?.trim();
  const targetExamName = (alloc.examination?.examName || '').trim().toLowerCase();
  const targetDateKey = toNormalizedDateKey(alloc.examination?.date);
  const targetStartMins = parseTimeToMinutes(alloc.examination?.startTime);

  // 1. Exact examId match in roomAllocations
  if (targetExamId) {
    for (const allot of candidates) {
      const match = allot.roomAllocations?.[targetExamId];
      if (match && match.invigilatorDuties && match.invigilatorDuties.length > 0) {
        return match;
      }
    }
  }

  // 2. Match by examName + date + startTime
  if (targetDateKey) {
    for (const allot of candidates) {
      if (!allot.roomAllocations || !Array.isArray(allot.examinations)) continue;
      for (const exam of allot.examinations) {
        const examDateKey = toNormalizedDateKey(exam.date);
        const examStartMins = parseTimeToMinutes(exam.startTime);
        const examName = (exam.examName || '').trim().toLowerCase();
        const sessionAlloc = allot.roomAllocations[exam.id];

        if (
          sessionAlloc &&
          sessionAlloc.invigilatorDuties?.length > 0 &&
          examDateKey === targetDateKey &&
          examStartMins === targetStartMins &&
          (!targetExamName || !examName || examName === targetExamName)
        ) {
          return sessionAlloc;
        }
      }
    }

    // 3. Fallback: match by date + startTime regardless of examName
    for (const allot of candidates) {
      if (!allot.roomAllocations || !Array.isArray(allot.examinations)) continue;
      for (const exam of allot.examinations) {
        const examDateKey = toNormalizedDateKey(exam.date);
        const examStartMins = parseTimeToMinutes(exam.startTime);
        const sessionAlloc = allot.roomAllocations[exam.id];

        if (
          sessionAlloc &&
          sessionAlloc.invigilatorDuties?.length > 0 &&
          examDateKey === targetDateKey &&
          examStartMins === targetStartMins
        ) {
          return sessionAlloc;
        }
      }
    }
  }

  return null;
}

/**
 * Extracts unique subject names and student counts from a SeatingAllocationRecord's roomPlans or subjectStats.
 */
function extractSessionSubjects(alloc: SeatingAllocationRecord): string[] {
  const set = new Set<string>();
  for (const stat of alloc.subjectStats || []) {
    if (stat.subjectName?.trim()) set.add(stat.subjectName.trim());
  }
  if (set.size === 0) {
    for (const room of alloc.roomPlans || []) {
      for (const bench of room.benches || []) {
        for (const seat of bench.seats || []) {
          if (seat.student && seat.subjectName?.trim()) {
            set.add(seat.subjectName.trim());
          }
        }
      }
    }
  }
  return Array.from(set);
}

/**
 * Groups all SeatingAllocationRecords by Examination Name and sorts sessions chronologically
 * by date, start time, and end time.
 */
/**
 * Pure IST (Asia/Kolkata) YYYY-MM-DD helper with zero UTC off-by-one drift.
 */
function toISTDateISO(val?: string | Date | null): string {
  if (!val) return '';
  if (typeof val === 'string') {
    const s = val.trim();
    const pureYMD = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (pureYMD) return `${pureYMD[1]}-${pureYMD[2]}-${pureYMD[3]}`;
    const pureDMY = s.match(/^(\d{2})[./-](\d{2})[./-](\d{4})$/);
    if (pureDMY) return `${pureDMY[3]}-${pureDMY[2]}-${pureDMY[1]}`;
    const localMidnight = s.match(/^(\d{4})-(\d{2})-(\d{2})[T ]00:00(?::00(?:\.0+)?)?$/);
    if (localMidnight) return `${localMidnight[1]}-${localMidnight[2]}-${localMidnight[3]}`;
  }
  const d = new Date(val);
  if (isNaN(d.getTime())) return '';
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(d);
    const y = parts.find((p) => p.type === 'year')?.value;
    const m = parts.find((p) => p.type === 'month')?.value;
    const day = parts.find((p) => p.type === 'day')?.value;
    if (y && m && day) return `${y}-${m}-${day}`;
  } catch (_) {}
  return '';
}

/**
 * Picks the most relevant active / today / upcoming session from an exam group's sessions
 * using pure IST YYYY-MM-DD comparisons.
 */
export function pickDefaultActiveSession(
  sessions: AttendanceSessionItem[]
): AttendanceSessionItem | null {
  if (!Array.isArray(sessions) || sessions.length === 0) return null;
  const todayISO = toISTDateISO(new Date());
  if (!todayISO) return sessions[0];

  const todayMatch = sessions.find((s) => toISTDateISO(s.date) === todayISO);
  if (todayMatch) return todayMatch;

  const upcomingMatch = sessions.find((s) => {
    const iso = toISTDateISO(s.date);
    return iso && iso > todayISO;
  });
  if (upcomingMatch) return upcomingMatch;

  return sessions[0];
}

export function buildAttendanceExamGroups(
  allocations: SeatingAllocationRecord[],
  activeAllotment: SavedAllotment | null,
  savedAllotments: SavedAllotment[]
): AttendanceExamGroup[] {
  const groupsMap = new Map<string, AttendanceExamGroup>();

  for (const alloc of allocations || []) {
    const examName =
      alloc.examination?.examName?.trim() ||
      alloc.name?.replace(/\s*-\s*Seating Plan$/i, '').trim() ||
      'Examination';

    const rawDate = alloc.examination?.date || '';
    const parsedDate = parseAppDate(rawDate);
    const formattedDate = parsedDate ? formatAppDate(parsedDate) : rawDate || 'Date TBA';
    const formattedDateWithDay = parsedDate
      ? formatAppDateWithDay(parsedDate)
      : rawDate || 'Date TBA';

    const startTime = alloc.examination?.startTime || '';
    const endTime = alloc.examination?.endTime || '';
    const formattedTimings =
      formatTimingRange12Hour(startTime, endTime, '–') || 'Timings TBA';
    const sessionPeriod = deriveSessionPeriod(startTime);
    const subjects = extractSessionSubjects(alloc);
    const totalRooms = alloc.roomPlans?.length || 0;
    const totalStudents =
      alloc.summary?.allocatedStudents ??
      (alloc.roomPlans || []).reduce((acc, r) => acc + (r.allocatedCount || 0), 0);

    const roomAllocation = findMatchingSessionRoomAllocation(
      alloc,
      activeAllotment,
      savedAllotments
    );

    const sessionItem: AttendanceSessionItem = {
      id: alloc.id,
      examName,
      examId: alloc.examination?.examId,
      date: rawDate,
      formattedDate,
      formattedDateWithDay,
      startTime,
      endTime,
      formattedTimings,
      sessionPeriod,
      subjects,
      totalRooms,
      totalStudents,
      sortTimestamp: getAllocationSortTimestamp(alloc),
      allocation: alloc,
      roomAllocation,
    };

    const existing = groupsMap.get(examName);
    if (existing) {
      existing.sessions.push(sessionItem);
    } else {
      groupsMap.set(examName, {
        examName,
        sessions: [sessionItem],
      });
    }
  }

  const groups = Array.from(groupsMap.values());

  // Sort sessions within each exam chronologically by date, start time, end time
  for (const group of groups) {
    group.sessions.sort((a, b) => {
      if (a.sortTimestamp !== b.sortTimestamp) {
        return a.sortTimestamp - b.sortTimestamp;
      }
      const endA = parseTimeToMinutes(a.endTime);
      const endB = parseTimeToMinutes(b.endTime);
      if (endA !== endB) return endA - endB;
      return (a.allocation.name || '').localeCompare(b.allocation.name || '');
    });
  }

  // Sort exam groups by earliest session timestamp
  groups.sort((a, b) => {
    const todayISO = toISTDateISO(new Date());
    const getGroupSortMeta = (g: AttendanceExamGroup) => {
      const dates = g.sessions
        .map((s) => toISTDateISO(s.date))
        .filter(Boolean)
        .sort();
      const minDate = dates[0] || '';
      const maxDate = dates[dates.length - 1] || '';

      // 0 = In-Progress / Spans Today, 1 = Upcoming, 2 = Completed / Past
      if (minDate && maxDate && minDate <= todayISO && maxDate >= todayISO) {
        return { priority: 0, minDate, maxDate };
      }
      if (minDate && minDate > todayISO) {
        return { priority: 1, minDate, maxDate };
      }
      return { priority: 2, minDate, maxDate };
    };

    const mA = getGroupSortMeta(a);
    const mB = getGroupSortMeta(b);
    if (mA.priority !== mB.priority) return mA.priority - mB.priority;
    if (mA.priority <= 1) {
      // Active / Upcoming: earliest first
      if (mA.minDate !== mB.minDate) return mA.minDate.localeCompare(mB.minDate);
    } else {
      // Completed / Past: newest first
      if (mA.maxDate !== mB.maxDate) return mB.maxDate.localeCompare(mA.maxDate);
    }
    return a.examName.localeCompare(b.examName);
  });

  return groups;
}

/**
 * Builds room-wise rows for a selected session, combining Seating Allocation room plans
 * with Invigilator Room Allocations for that exact session.
 */
export function buildSessionRoomRows(
  session: AttendanceSessionItem | null
): AttendanceRoomRow[] {
  if (!session) return [];

  const plans: RoomSeatingPlan[] = session.allocation.roomPlans || [];
  const duties: InvigilatorRoomDuty[] = session.roomAllocation?.invigilatorDuties || [];

  // Index duties by exact room string and normalized room string
  const dutyByExactRoom = new Map<string, InvigilatorRoomDuty[]>();
  const dutyByNormRoom = new Map<string, InvigilatorRoomDuty[]>();

  for (const duty of duties) {
    const exact = String(duty.room).trim();
    const norm = normalizeRoomNo(duty.room);
    if (exact) {
      dutyByExactRoom.set(exact, [...(dutyByExactRoom.get(exact) || []), duty]);
    }
    if (norm) {
      dutyByNormRoom.set(norm, [...(dutyByNormRoom.get(norm) || []), duty]);
    }
  }

  return plans.map((plan) => {
    const roomNo = String(plan.roomNo).trim();
    const normRoom = normalizeRoomNo(roomNo);
    const matchedDuties =
      dutyByExactRoom.get(roomNo) || dutyByNormRoom.get(normRoom) || [];

    // Compute per-subject student counts in this room
    const subjCountMap = new Map<string, number>();
    let seatedCount = 0;
    for (const bench of plan.benches || []) {
      for (const seat of bench.seats || []) {
        if (seat.student) {
          seatedCount++;
          const subj = seat.subjectName?.trim();
          if (subj) {
            subjCountMap.set(subj, (subjCountMap.get(subj) || 0) + 1);
          }
        }
      }
    }

    const subjectBreakdown = Array.from(subjCountMap.entries()).map(([name, count]) => ({
      name,
      count,
    }));
    const subjectStr =
      subjectBreakdown.map((s) => s.name).join(', ') || 'Prescribed Subjects';

    const invigilatorNames = matchedDuties
      .map((d) => d.invigilatorName)
      .filter(Boolean)
      .join(', ');

    return {
      roomId: plan.roomId || roomNo,
      roomNo,
      totalBenches: plan.totalBenches,
      studentCount: plan.allocatedCount ?? seatedCount,
      capacity: plan.capacity,
      subject: subjectStr,
      subjectBreakdown,
      invigilator: invigilatorNames || 'Unassigned',
      invigilatorId: matchedDuties[0]?.invigilatorId,
      invigilatorDesignation: matchedDuties[0]?.designation,
      isInvigilatorAssigned: matchedDuties.length > 0,
    };
  });
}
