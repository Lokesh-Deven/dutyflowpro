import { format } from 'date-fns';

/**
 * The single universal date format used across DutyFlow: DD.MM.YYYY (e.g., 02.09.2026)
 */
export const APP_DATE_FORMAT = 'dd.MM.yyyy';
export const APP_DATE_TIME_FORMAT = 'dd.MM.yyyy • h:mm a';

/**
 * Format any date object, string, or timestamp into standard DD.MM.YYYY
 */
export function formatAppDate(
  date: Date | string | number | null | undefined,
  fallback: string = ''
): string {
  if (!date) return fallback;
  const d = typeof date === 'string' || typeof date === 'number' ? new Date(date) : date;
  if (isNaN(d.getTime())) return fallback;
  return format(d, APP_DATE_FORMAT);
}

const MONTH_ABBR_MAP: Record<string, string> = {
  jan: '01', january: '01',
  feb: '02', february: '02',
  mar: '03', march: '03',
  apr: '04', april: '04',
  may: '05',
  jun: '06', june: '06',
  jul: '07', july: '07',
  aug: '08', august: '08',
  sep: '09', sept: '09', september: '09',
  oct: '10', october: '10',
  nov: '11', november: '11',
  dec: '12', december: '12',
};

/**
 * Timezone-naive Date of Birth parser returning canonical 'YYYY-MM-DD'.
 * Supports:
 * - Numeric Excel serial dates (pure UTC calendar math, zero local timezone shift)
 * - ISO strings ('2010-03-21', '2010/03/21', '2010.03.21')
 * - Named month strings ('21-Mar-2010', '21 Mar 2010', '21-March-2010')
 * - Numeric DMY strings ('21-03-2010', '21/03/2010', '21.03.2010')
 * - Date instances (using local calendar fields, never .toISOString())
 */
export function normalizeDobToISO(
  val: Date | string | number | null | undefined
): string | undefined {
  if (val === null || val === undefined) return undefined;

  if (val instanceof Date) {
    if (isNaN(val.getTime())) return undefined;
    const dd = String(val.getDate()).padStart(2, '0');
    const mm = String(val.getMonth() + 1).padStart(2, '0');
    const yyyy = val.getFullYear();
    return `${yyyy}-${mm}-${dd}`;
  }

  if (typeof val === 'number' && Number.isFinite(val)) {
    // Excel serial date (days since 1899-12-30 in UTC; handles 1900 leap-year offset cleanly)
    if (val > 1000 && val < 100000) {
      const wholeDays = Math.floor(val);
      const utcMs = (wholeDays - 25569) * 86400 * 1000;
      const d = new Date(utcMs);
      if (!isNaN(d.getTime())) {
        const dd = String(d.getUTCDate()).padStart(2, '0');
        const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
        const yyyy = d.getUTCFullYear();
        return `${yyyy}-${mm}-${dd}`;
      }
    }
    return undefined;
  }

  const raw = String(val).trim();
  if (!raw || raw.toUpperCase() === 'NA' || raw === '—' || raw === '-') {
    return undefined;
  }

  // Numeric string Excel serial
  if (/^\d{4,6}(\.\d+)?$/.test(raw)) {
    const serial = Number(raw);
    if (serial > 1000 && serial < 100000) {
      const wholeDays = Math.floor(serial);
      const utcMs = (wholeDays - 25569) * 86400 * 1000;
      const d = new Date(utcMs);
      if (!isNaN(d.getTime())) {
        const dd = String(d.getUTCDate()).padStart(2, '0');
        const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
        const yyyy = d.getUTCFullYear();
        return `${yyyy}-${mm}-${dd}`;
      }
    }
  }

  // YYYY-MM-DD or YYYY/MM/DD or YYYY.MM.DD (with optional timestamp)
  const isoMatch = raw.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T\s].*)?$/);
  if (isoMatch) {
    const yyyy = isoMatch[1];
    const mm = isoMatch[2].padStart(2, '0');
    const dd = isoMatch[3].padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }

  // DD-MMM-YYYY or DD MMM YYYY or DD/MMM/YYYY (e.g., 21-Mar-2010, 27-Dec-2009)
  const namedMonthMatch = raw.match(/^(\d{1,2})[\s\-/.]+([a-zA-Z]{3,9})[\s\-/.]+(\d{2,4})$/);
  if (namedMonthMatch) {
    const dd = namedMonthMatch[1].padStart(2, '0');
    const mm = MONTH_ABBR_MAP[namedMonthMatch[2].toLowerCase()];
    let yyyy = namedMonthMatch[3];
    if (yyyy.length === 2) {
      const yNum = Number.parseInt(yyyy, 10);
      yyyy = yNum <= 50 ? `20${yyyy}` : `19${yyyy}`;
    }
    if (mm) {
      return `${yyyy}-${mm}-${dd}`;
    }
  }

  // DD-MM-YYYY or DD/MM/YYYY or DD.MM.YYYY (or 2-digit year)
  const dmyMatch = raw.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/);
  if (dmyMatch) {
    const p1 = Number.parseInt(dmyMatch[1], 10);
    const p2 = Number.parseInt(dmyMatch[2], 10);
    let yyyy = dmyMatch[3];
    if (yyyy.length === 2) {
      const yNum = Number.parseInt(yyyy, 10);
      yyyy = yNum <= 50 ? `20${yyyy}` : `19${yyyy}`;
    }
    if (p2 > 12 && p1 <= 12) {
      return `${yyyy}-${String(p1).padStart(2, '0')}-${String(p2).padStart(2, '0')}`;
    }
    return `${yyyy}-${String(p2).padStart(2, '0')}-${String(p1).padStart(2, '0')}`;
  }

  return undefined;
}

/**
 * Timezone-safe Date of Birth formatter returning DD.MM.YYYY (e.g., 21.03.2010).
 * Splits canonical YYYY-MM-DD directly without ever wrapping in new Date(dob).
 */
export function formatDobToDDMMYYYY(
  val: Date | string | number | null | undefined,
  fallback: string = ''
): string {
  const iso = normalizeDobToISO(val);
  if (iso) {
    const [yyyy, mm, dd] = iso.split('-');
    if (yyyy && mm && dd) {
      return `${dd}.${mm}.${yyyy}`;
    }
  }
  if (val === null || val === undefined) return fallback;
  const raw = String(val).trim();
  if (!raw || raw.toUpperCase() === 'NA' || raw === '—' || raw === '-') {
    return fallback;
  }
  return raw;
}

/**
 * Format date with day of week: DD.MM.YYYY (EEEE) e.g., 02.09.2026 (Wednesday)
 */
export function formatAppDateWithDay(
  date: Date | string | number | null | undefined,
  fallback: string = ''
): string {
  if (!date) return fallback;
  const d = typeof date === 'string' || typeof date === 'number' ? new Date(date) : date;
  if (isNaN(d.getTime())) return fallback;
  return `${format(d, APP_DATE_FORMAT)} (${format(d, 'EEEE')})`;
}

/**
 * Format date and time: DD.MM.YYYY • h:mm a e.g., 02.09.2026 • 10:30 AM
 */
export function formatAppDateTime(
  date: Date | string | number | null | undefined,
  fallback: string = ''
): string {
  if (!date) return fallback;
  const d = typeof date === 'string' || typeof date === 'number' ? new Date(date) : date;
  if (isNaN(d.getTime())) return fallback;
  return format(d, APP_DATE_TIME_FORMAT);
}

/**
 * Robust date parser that strictly prioritizes and accepts DD.MM.YYYY.
 * Also handles Excel serial dates, JS Date instances, and other common formats.
 */
export function parseAppDate(raw: any): Date | null {
  if (raw === undefined || raw === null || raw === '') return null;

  if (raw instanceof Date && !isNaN(raw.getTime())) {
    return raw;
  }

  // Handle Excel numeric serial dates (e.g. 45537)
  if (typeof raw === 'number') {
    if (isNaN(raw) || raw <= 0) return null;
    const utc = new Date(Date.UTC(0, 0, raw - 1));
    return new Date(utc.getUTCFullYear(), utc.getUTCMonth(), utc.getUTCDate());
  }

  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return null;

    // Strict priority: Match DD.MM.YYYY (or with / or - as delimiters)
    const dmy = trimmed.match(/^(\d{1,2})[\.\/\-](\d{1,2})[\.\/\-](\d{2,4})$/);
    if (dmy) {
      const day = parseInt(dmy[1], 10);
      const month = parseInt(dmy[2], 10) - 1; // 0-indexed
      let year = parseInt(dmy[3], 10);
      if (year < 100) year += 2000;

      if (month >= 0 && month < 12 && day >= 1 && day <= 31) {
        const dt = new Date(year, month, day);
        if (!isNaN(dt.getTime()) && dt.getDate() === day && dt.getMonth() === month) {
          return dt;
        }
      }
    }

    // Match ISO format YYYY-MM-DD
    const ymd = trimmed.match(/^(\d{4})[\.\/\-](\d{1,2})[\.\/\-](\d{1,2})/);
    if (ymd) {
      const year = parseInt(ymd[1], 10);
      const month = parseInt(ymd[2], 10) - 1;
      const day = parseInt(ymd[3], 10);
      const dt = new Date(year, month, day);
      if (!isNaN(dt.getTime())) {
        return dt;
      }
    }

    // Fallback standard Date parse
    const standard = new Date(trimmed);
    if (!isNaN(standard.getTime())) {
      return standard;
    }
  }

  return null;
}

/**
 * Validate whether a string is a valid DD.MM.YYYY date
 */
export function isValidAppDate(str: string): boolean {
  if (!str) return false;
  return parseAppDate(str) !== null;
}

/**
 * Converts a 24-hour or raw time string (e.g. "13:00", "14:30", "09:00", "9:30")
 * into 12-hour format with AM/PM (e.g. "01:00 PM", "02:30 PM", "09:00 AM").
 */
export function formatAppTime12Hour(timeStr: string | null | undefined): string {
  if (!timeStr) return '';
  const trimmed = timeStr.trim();
  // Match HH:MM or HH.MM with optional seconds and optional AM/PM
  const match = trimmed.match(/^(\d{1,2})[:.](\d{2})(?::\d{2})?\s*(AM|PM|am|pm)?$/i);
  if (!match) {
    return trimmed;
  }

  let h = parseInt(match[1], 10);
  const minutes = match[2];
  let period = match[3]?.toUpperCase();

  if (period) {
    if (h === 0) h = 12;
    else if (h > 12) h = h % 12 || 12;
  } else {
    period = h >= 12 ? 'PM' : 'AM';
    h = h % 12 || 12;
  }

  return `${h.toString().padStart(2, '0')}:${minutes} ${period}`;
}

/**
 * Format a start and end time range in 12-hour format (e.g. "01:00 PM to 02:30 PM")
 */
export function formatTimingRange12Hour(
  start: string | null | undefined,
  end: string | null | undefined,
  separator: string = 'to'
): string {
  const formattedStart = formatAppTime12Hour(start);
  const formattedEnd = formatAppTime12Hour(end);
  if (formattedStart && formattedEnd) {
    return `${formattedStart} ${separator} ${formattedEnd}`;
  }
  return formattedStart || formattedEnd || '';
}

/**
 * Parses a 12-hour or 24-hour time string into minutes from midnight (0-1439).
 */
export function parseTimeToMinutes(timeStr?: string | null): number {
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
 * Sorts examination/session objects strictly chronologically:
 * 1. Exam date (local calendar day, earliest first)
 * 2. Start time in 24-hour minutes (earliest first)
 * 3. End time in 24-hour minutes (earliest first)
 * 4. Subject name
 */
export function sortExaminationsChronologically<
  T extends { date: Date | string; startTime?: string; endTime?: string; subject?: string }
>(exams: T[]): T[] {
  return [...exams].sort((a, b) => {
    const parsedA = parseAppDate(a.date);
    const parsedB = parseAppDate(b.date);

    const dayA =
      parsedA && !isNaN(parsedA.getTime())
        ? new Date(parsedA.getFullYear(), parsedA.getMonth(), parsedA.getDate()).getTime()
        : Number.MAX_SAFE_INTEGER;
    const dayB =
      parsedB && !isNaN(parsedB.getTime())
        ? new Date(parsedB.getFullYear(), parsedB.getMonth(), parsedB.getDate()).getTime()
        : Number.MAX_SAFE_INTEGER;

    if (dayA !== dayB) return dayA - dayB;

    const startA = parseTimeToMinutes(a.startTime);
    const startB = parseTimeToMinutes(b.startTime);
    if (startA !== startB) return startA - startB;

    const endA = parseTimeToMinutes(a.endTime);
    const endB = parseTimeToMinutes(b.endTime);
    if (endA !== endB) return endA - endB;

    return (a.subject || '').localeCompare(b.subject || '');
  });
}
