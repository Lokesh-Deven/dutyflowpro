import { StudentExaminationDetail } from './student-portal-types';

export interface ISTNow {
  dateISO: string; // "YYYY-MM-DD" in Asia/Kolkata
  minutesOfDay: number; // 0..1439 in Asia/Kolkata
}

/**
 * Returns the current date (YYYY-MM-DD) and minutes since midnight in IST (Asia/Kolkata, UTC+05:30),
 * immune to server/browser local timezone (e.g. UTC on Vercel).
 */
export function getCurrentIST(now: Date = new Date()): ISTNow {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(now);

  const get = (type: string) => parts.find((p) => p.type === type)?.value || '00';
  const year = get('year');
  const month = get('month');
  const day = get('day');
  let hour = parseInt(get('hour'), 10);
  if (hour === 24) hour = 0;
  const minute = parseInt(get('minute'), 10);

  return {
    dateISO: `${year}-${month}-${day}`,
    minutesOfDay: hour * 60 + minute,
  };
}

/**
 * Parses a date string into timezone-naive YYYY-MM-DD without shifting days.
 */
export function normalizeExamDateISO(val?: string | null): string | null {
  if (!val) return null;
  const s = String(val).trim();
  if (!s) return null;

  const iso = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (iso) {
    return `${iso[1]}-${iso[2].padStart(2, '0')}-${iso[3].padStart(2, '0')}`;
  }

  const dmy = s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
  if (dmy) {
    return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  }

  return null;
}

/**
 * Parses a single clock time (e.g. "02:30 PM", "2:30 p.m.", "14:30") into minutes since midnight.
 */
export function parseClockTimeToMinutes(raw?: string | null): number | null {
  if (!raw) return null;
  const cleaned = String(raw)
    .trim()
    .toUpperCase()
    .replace(/\./g, '')
    .replace(/\s+/g, ' ');
  const m = cleaned.match(/(\d{1,2}):(\d{2})\s*(AM|PM)?/);
  if (!m) return null;

  let h = parseInt(m[1], 10);
  const min = parseInt(m[2], 10);
  const meridiem = m[3];

  if (isNaN(h) || isNaN(min) || min < 0 || min > 59) return null;

  if (meridiem === 'PM' && h < 12) h += 12;
  if (meridiem === 'AM' && h === 12) h = 0;

  if (h < 0 || h > 23) return null;
  return h * 60 + min;
}

export function extractStartTimeMinutes(
  exam: Pick<StudentExaminationDetail, 'startTime' | 'timeSlot'>
): number {
  const fromStart = parseClockTimeToMinutes(exam.startTime);
  if (fromStart !== null) return fromStart;
  if (exam.timeSlot) {
    const parts = exam.timeSlot.split(/[–—-]|\bto\b/i);
    const fromSlot = parseClockTimeToMinutes(parts[0]);
    if (fromSlot !== null) return fromSlot;
  }
  return 0;
}

export function extractEndTimeMinutes(
  exam: Pick<StudentExaminationDetail, 'endTime' | 'timeSlot'>
): number | null {
  const fromEnd = parseClockTimeToMinutes(exam.endTime);
  if (fromEnd !== null) return fromEnd;
  if (exam.timeSlot) {
    const parts = exam.timeSlot.split(/[–—-]|\bto\b/i);
    if (parts.length >= 2) {
      const fromSlot = parseClockTimeToMinutes(parts[parts.length - 1]);
      if (fromSlot !== null) return fromSlot;
    }
  }
  return null;
}

/**
 * Returns true ONLY if the examination is upcoming or currently in progress in IST.
 * - Past date (< today IST) => false
 * - Today IST and current IST time > end time => false
 * - Future date (> today IST) or today still before end time => true
 */
export function isExaminationUpcomingIST(
  exam: Pick<StudentExaminationDetail, 'date' | 'formattedDate' | 'endTime' | 'timeSlot'>,
  nowIST: ISTNow = getCurrentIST()
): boolean {
  const examISO = normalizeExamDateISO(exam.date) || normalizeExamDateISO(exam.formattedDate);
  if (!examISO) return true; // Keep TBA dates visible

  if (examISO < nowIST.dateISO) return false;
  if (examISO > nowIST.dateISO) return true;

  // Same-day check in IST
  const endMins = extractEndTimeMinutes(exam);
  if (endMins !== null && nowIST.minutesOfDay >= endMins) {
    return false;
  }
  return true;
}

/**
 * Filters examinations to upcoming/live only (IST) and sorts chronologically
 * so the soonest upcoming paper always appears first.
 */
export function filterAndSortUpcomingExams(
  exams: StudentExaminationDetail[],
  nowIST: ISTNow = getCurrentIST()
): StudentExaminationDetail[] {
  return (exams || [])
    .filter((exam) => isExaminationUpcomingIST(exam, nowIST))
    .map((exam) => {
      const examISO = normalizeExamDateISO(exam.date) || normalizeExamDateISO(exam.formattedDate);
      return {
        ...exam,
        isToday: Boolean(examISO && examISO === nowIST.dateISO),
        isUpcoming: true,
        isPast: false,
      };
    })
    .sort((a, b) => {
      const aISO = normalizeExamDateISO(a.date) || normalizeExamDateISO(a.formattedDate) || '9999-12-31';
      const bISO = normalizeExamDateISO(b.date) || normalizeExamDateISO(b.formattedDate) || '9999-12-31';
      if (aISO !== bISO) return aISO.localeCompare(bISO);
      return extractStartTimeMinutes(a) - extractStartTimeMinutes(b);
    });
}
