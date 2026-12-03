import jsPDF from 'jspdf';
import 'jspdf-autotable';
import { StudentMasterProfile } from './student-master-types';
import { ExaminationTimetable } from './examination-timetable-types';
import { formatDateToDDMMYYYY } from './examination-timetable-service';
import { parseAppDate, formatTimingRange12Hour, parseTimeToMinutes } from './date-utils';
import { getPdfPalette, DEFAULT_PALETTE_ID, PaletteId } from './pdf-palette';
import { SignatoryInfo } from './types';
import { SeatingAllocationRecord } from './student-seating-types';
import { cleanSubjectTitle } from './student-seating-utils';

export interface HallTicketScheduleItem {
  date: string;
  day: string;
  subjectCode?: string;
  subjectName: string;
  timing: string;
}

export interface GenerateHallTicketOptions {
  institutionName: string;
  examName: string;
  students: StudentMasterProfile[];
  timetable?: ExaminationTimetable | null;
  allocations?: SeatingAllocationRecord[];
  signatory?: SignatoryInfo;
  paletteId?: PaletteId;
  instructions?: string[];
}

const DEFAULT_INSTRUCTIONS = [
  'Candidates must bring this Hall Ticket and College ID Card to every examination session.',
  'Candidates should occupy their allotted seats at least 15 minutes prior to the commencement of the exam.',
  'No candidate will be allowed into the examination hall 30 minutes after the scheduled start time.',
  'Electronic gadgets including mobile phones, smartwatches, and programmable calculators are strictly prohibited.',
  'Candidates must enter their Register Number and Answer Booklet Serial Number correctly on the attendance sheet.',
];

/**
 * Normalizes a class/course name (e.g. "I PUC", "1 PUC", "1st PUC" -> "1puc"; "II PUC", "2 PUC" -> "2puc").
 */
function normalizeClassToken(val?: string): string {
  if (!val) return '';
  let s = val.trim().toLowerCase().replace(/\s+/g, '');
  s = s.replace(/^ii(?=puc)/, '2').replace(/^i(?=puc)/, '1');
  s = s.replace(/^2nd/, '2').replace(/^1st/, '1');
  return s;
}

/**
 * Checks whether a timetable slot's course matches the student's className.
 */
function doesSlotMatchStudentClass(slotCourse: string | undefined, studentClassName: string): boolean {
  const cleanStudent = normalizeClassToken(studentClassName);
  const cleanSlot = normalizeClassToken(slotCourse);
  if (!cleanStudent || !cleanSlot) return true;
  if (cleanSlot === 'all' || cleanSlot === 'both') return true;
  // Handle combined slots like "1&2puc", "1&2", "i&iipuc"
  if (cleanSlot.includes('&') || cleanSlot.includes(',')) {
    const has1 = cleanSlot.includes('1') || cleanSlot.includes('ipuc');
    const has2 = cleanSlot.includes('2') || cleanSlot.includes('iipuc');
    if (cleanStudent.includes('1') && has1) return true;
    if (cleanStudent.includes('2') && has2) return true;
  }
  return cleanSlot === cleanStudent || cleanSlot.includes(cleanStudent) || cleanStudent.includes(cleanSlot);
}

const SECOND_LANGUAGE_KEYWORDS = [
  'kannada',
  'hindi',
  'sanskrit',
  'french',
  'urdu',
  'tamil',
  'telugu',
  'malayalam',
  'language ii',
  'second language',
];

function isBasicMathSubject(lowerName: string): boolean {
  return (
    lowerName.includes('basic math') ||
    lowerName === 'bm' ||
    lowerName === 'b.math' ||
    lowerName === 'b.maths'
  );
}

function isScienceMathSubject(lowerName: string): boolean {
  return (
    !isBasicMathSubject(lowerName) &&
    (lowerName.includes('mathematics') || lowerName === 'maths' || lowerName === 'math')
  );
}

/**
 * Derives eligible core subject keywords from a student's combination & stream.
 * Differentiates M -> Mathematics (Science) vs M -> Basic Mathematics (Commerce).
 */
function getCombinationSubjectKeywords(combination?: string, stream?: string): string[] {
  const comb = (combination || '').trim().toUpperCase();
  const strm = (stream || '').trim().toLowerCase();
  if (!comb) return [];

  const keywords: string[] = [];
  const isScience = strm.includes('science') || comb.startsWith('PCM') || comb.startsWith('PCB');
  const isCommerce =
    strm.includes('commerce') ||
    comb.includes('EBA') ||
    comb.includes('CEB') ||
    comb.includes('SEB') ||
    comb.includes('MSBA') ||
    comb.includes('MEBA') ||
    comb.includes('BASM') ||
    comb.includes('BAMS') ||
    comb.includes('MBEA');
  const isArts = strm.includes('arts') || comb.startsWith('HE') || comb.startsWith('HP');

  if (comb.includes('PCMB')) {
    keywords.push('physics', 'chemistry', 'mathematics', 'biology');
  } else if (comb.includes('PCMC')) {
    keywords.push('physics', 'chemistry', 'mathematics', 'computer');
  } else if (comb.includes('PCME')) {
    keywords.push('physics', 'chemistry', 'mathematics', 'electronics');
  } else if (comb.includes('PCMS')) {
    keywords.push('physics', 'chemistry', 'mathematics', 'statistics');
  } else if (comb.includes('CEBA')) {
    keywords.push('computer', 'economics', 'business', 'accountancy');
  } else if (comb.includes('SEBA')) {
    keywords.push('statistics', 'economics', 'business', 'accountancy');
  } else if (comb.includes('EBAC') || comb.includes('EBACS')) {
    keywords.push('economics', 'business', 'accountancy', 'computer');
  } else if (comb.includes('BASM') || comb.includes('MSBA') || comb.includes('BAMS')) {
    keywords.push('business', 'accountancy', 'statistics', 'basic math');
  } else if (comb.includes('MEBA') || comb.includes('MBEA')) {
    keywords.push('basic math', 'economics', 'business', 'accountancy');
  } else if (comb.includes('HEBA')) {
    keywords.push('history', 'economics', 'business', 'accountancy');
  } else if (comb.includes('HEPS')) {
    keywords.push('history', 'economics', 'political', 'sociology');
  } else if (comb.includes('HEGP')) {
    keywords.push('history', 'economics', 'geography', 'political');
  } else {
    // Letter-by-letter fallback for custom combinations
    if (comb.includes('P')) keywords.push(isArts ? 'political' : 'physics');
    if (comb.includes('C')) keywords.push(isScience ? 'chemistry' : 'computer');
    if (comb.includes('M')) keywords.push(isCommerce && !isScience ? 'basic math' : 'mathematics');
    if (comb.includes('B')) keywords.push(isScience ? 'biology' : isCommerce ? 'business' : 'biology');
    if (comb.includes('E')) keywords.push('economics');
    if (comb.includes('A')) keywords.push('accountancy');
    if (comb.includes('S')) keywords.push('statistics');
    if (comb.includes('H')) keywords.push('history');
  }

  return Array.from(new Set(keywords));
}

function isCommerceContext(stream?: string, combination?: string): boolean {
  const strm = (stream || '').trim().toLowerCase();
  const comb = (combination || '').trim().toUpperCase();
  return (
    strm.includes('commerce') ||
    comb.includes('EBA') ||
    comb.includes('CEB') ||
    comb.includes('SEB') ||
    comb.includes('MSBA') ||
    comb.includes('MEBA') ||
    comb.includes('BASM') ||
    comb.includes('BAMS') ||
    comb.includes('MBEA')
  );
}

function isScienceContext(stream?: string, combination?: string): boolean {
  const strm = (stream || '').trim().toLowerCase();
  const comb = (combination || '').trim().toUpperCase();
  return strm.includes('science') || comb.startsWith('PCM') || comb.startsWith('PCB');
}

function getSubjectCode(subjectName: string, stream?: string, combination?: string): string {
  const s = subjectName.trim().toLowerCase();
  const isCommerce = isCommerceContext(stream, combination);
  const isScience = isScienceContext(stream, combination);

  // Languages (check Optional Kannada before Kannada)
  if (s.includes('optional kannada')) return '16';
  if (s.includes('kannada')) return '01';
  if (s.includes('english')) return '02';
  if (s.includes('hindi')) return '03';
  if (s.includes('tamil')) return '04';
  if (s.includes('telugu')) return '05';
  if (s.includes('malayalam')) return '06';
  if (s.includes('marathi')) return '07';
  if (s.includes('urdu')) return '08';
  if (s.includes('sanskrit')) return '09';
  if (s.includes('arabic')) return '11';
  if (s.includes('french')) return '12';

  // Stream-aware Mathematics vs Basic Mathematics
  if (isBasicMathSubject(s)) return '75';
  if (isScienceMathSubject(s)) {
    return isCommerce && !isScience ? '75' : '35';
  }

  // Humanities & Commerce Core Subjects
  if (s.includes('history')) return '21';
  if (s.includes('economics')) return '22';
  if (s.includes('logic')) return '23';
  if (s.includes('geography')) return '24';
  if (s.includes('hindustani music')) return '26';
  if (s.includes('business')) return '27';
  if (s.includes('sociology')) return '28';
  if (s.includes('political')) return '29';
  if (s.includes('accountancy')) return '30';
  if (s.includes('statistics')) return '31';
  if (s.includes('psychology')) return '32';
  if (s.includes('education')) return '52';

  // Science & Vocational / Technical Subjects
  if (s.includes('physics')) return '33';
  if (s.includes('chemistry')) return '34';
  if (s.includes('biology')) return '36';
  if (s.includes('geology')) return '37';
  if (s.includes('electronics')) return '40';
  if (s.includes('computer')) return '41';
  if (s.includes('information technology')) return '61';
  if (s.includes('retail')) return '62';
  if (s.includes('automobile')) return '63';
  if (s.includes('health care') || s.includes('healthcare')) return '64';
  if (s.includes('beauty') && s.includes('wellness')) return '65';
  if (s.includes('home science')) return '67';

  return subjectName.replace(/[^a-zA-Z0-9]/g, '').substring(0, 3).toUpperCase() || 'SUB';
}

/**
 * Resolves a student's room number and bench/position label for a given schedule item
 * (e.g. { roomNo: "106", seatLabel: "L1-Center" }).
 */
export function resolveStudentExamRoomAllocationParts(
  registerNumber: string,
  scheduleItem: HallTicketScheduleItem,
  allocations: SeatingAllocationRecord[] = []
): { roomNo: string; seatLabel: string } | null {
  const targetRoll = (registerNumber || '').trim().toLowerCase();
  if (!targetRoll || !Array.isArray(allocations) || allocations.length === 0) {
    return null;
  }

  const parsedSchedDate = parseAppDate(scheduleItem.date);
  const schedDateKey =
    parsedSchedDate && !isNaN(parsedSchedDate.getTime())
      ? `${parsedSchedDate.getFullYear()}-${String(parsedSchedDate.getMonth() + 1).padStart(2, '0')}-${String(parsedSchedDate.getDate()).padStart(2, '0')}`
      : '';
  const schedSubjClean = cleanSubjectTitle(scheduleItem.subjectName || '');

  // Prioritize published allocations first, then most recently updated
  const sortedAllocs = [...allocations].sort((a, b) => {
    const pubA = a.isPublished || a.status === 'Published' ? 1 : 0;
    const pubB = b.isPublished || b.status === 'Published' ? 1 : 0;
    if (pubA !== pubB) return pubB - pubA;
    return (b.updatedAt || b.createdAt || '').localeCompare(a.updatedAt || a.createdAt || '');
  });

  for (const alloc of sortedAllocs) {
    const parsedAllocDate = parseAppDate(alloc.examination?.date);
    const allocDateKey =
      parsedAllocDate && !isNaN(parsedAllocDate.getTime())
        ? `${parsedAllocDate.getFullYear()}-${String(parsedAllocDate.getMonth() + 1).padStart(2, '0')}-${String(parsedAllocDate.getDate()).padStart(2, '0')}`
        : '';

    const dateMatches = Boolean(schedDateKey && allocDateKey && schedDateKey === allocDateKey);
    if (schedDateKey && allocDateKey && !dateMatches) {
      continue;
    }

    for (const roomPlan of alloc.roomPlans || []) {
      for (const bench of roomPlan.benches || []) {
        for (const seat of bench.seats || []) {
          if (!seat.student) continue;
          const seatRoll = (seat.student.rollNo || '').trim().toLowerCase();
          if (seatRoll !== targetRoll) continue;

          const seatSubjClean = cleanSubjectTitle(seat.subjectName || '');
          const subjMatches =
            !schedSubjClean ||
            !seatSubjClean ||
            seatSubjClean === schedSubjClean ||
            seatSubjClean.includes(schedSubjClean) ||
            schedSubjClean.includes(seatSubjClean);

          if (!dateMatches && !subjMatches) continue;
          if (dateMatches && schedSubjClean && seatSubjClean && !subjMatches) continue;

          const sidePrefix = bench.side === 'LEFT' ? 'L' : bench.side === 'MIDDLE' ? 'M' : 'R';
          const benchLabel = `${sidePrefix}${bench.benchNumber}`;
          const posLabel =
            seat.position === 'SIDE_A'
              ? 'Side A'
              : seat.position === 'SIDE_B'
                ? 'Side B'
                : 'Center';

          return {
            roomNo: String(roomPlan.roomNo).trim(),
            seatLabel: `${benchLabel}-${posLabel}`,
          };
        }
      }
    }
  }

  return null;
}

/**
 * Resolves a student's formatted two-line room/bench/seat allocation string for PDF cells
 * (Row 1: room number, Row 2: "<Bench>-<Position>", or "—" if unassigned).
 */
export function resolveStudentExamRoomAllocation(
  registerNumber: string,
  scheduleItem: HallTicketScheduleItem,
  allocations: SeatingAllocationRecord[] = []
): string {
  const parts = resolveStudentExamRoomAllocationParts(registerNumber, scheduleItem, allocations);
  if (!parts) return '—';
  return `${parts.roomNo}\n${parts.seatLabel}`;
}

export function formatSubjectNameWithCode(subjectName: string, subjectCode?: string): string {
  const cleanName = (subjectName || '').trim();
  if (!cleanName) return 'NA';
  if (!subjectCode) return cleanName;
  if (/\(\s*[a-zA-Z0-9]+\s*\)$/.test(cleanName)) return cleanName;
  return `${cleanName} (${subjectCode})`;
}

/**
 * Returns only the short abbreviation for a student's subject combination
 * (e.g., "MSBA (Basic Maths, Statistics...)" -> "MSBA").
 */
export function formatShortCombination(combination?: string): string {
  if (!combination) return '—';
  const stripped = combination.replace(/\s*\([^)]*\)/g, '').trim();
  return stripped || combination.trim();
}

/**
 * Extracts student schedule rows from an Examination Timetable matching the student's class and combination.
 */
export function getStudentTimetableSchedule(
  student: StudentMasterProfile,
  timetable?: ExaminationTimetable | null
): HallTicketScheduleItem[] {
  if (!timetable || !timetable.rows || timetable.rows.length === 0) {
    // Fallback schedule based on student's combination when no timetable exists
    const comb = (student.combination || 'PCMB').toUpperCase();
    const lang2 = student.language?.trim() || 'Language II';
    const subjects: string[] = ['English', lang2];

    if (comb.includes('PCMB')) subjects.push('Physics', 'Chemistry', 'Mathematics', 'Biology');
    else if (comb.includes('PCMC')) subjects.push('Physics', 'Chemistry', 'Mathematics', 'Computer Science');
    else if (comb.includes('CEBA')) subjects.push('Computer Science', 'Economics', 'Business Studies', 'Accountancy');
    else if (comb.includes('SEBA')) subjects.push('Statistics', 'Economics', 'Business Studies', 'Accountancy');
    else if (comb.includes('MSBA') || comb.includes('BASM') || comb.includes('BAMS')) {
      subjects.push('Basic Mathematics', 'Statistics', 'Business Studies', 'Accountancy');
    } else if (comb.includes('MEBA') || comb.includes('MBEA')) {
      subjects.push('Basic Mathematics', 'Economics', 'Business Studies', 'Accountancy');
    } else if (comb.includes('HEBA')) subjects.push('History', 'Economics', 'Business Studies', 'Accountancy');
    else subjects.push('Subject 1', 'Subject 2', 'Subject 3', 'Subject 4');

    return subjects.map((subj, idx) => ({
      date: `Day ${idx + 1}`,
      day: 'Session',
      subjectCode: getSubjectCode(subj, student.stream, student.combination),
      subjectName: subj,
      timing: '09:30 AM – 12:30 PM',
    }));
  }

  const combKeywords = getCombinationSubjectKeywords(student.combination, student.stream);
  const normStudentClass = normalizeClassToken(student.className);

  // Find matching class column ID in timetable.classes for class-specific timing lookup
  const matchingClassCol = (timetable.classes || []).find((c) => {
    const normCol = normalizeClassToken(c.name);
    return normCol && normStudentClass && (normCol === normStudentClass || normCol.includes(normStudentClass) || normStudentClass.includes(normCol));
  });

  type RawItem = HallTicketScheduleItem & { _sortTs: number };
  const rawItems: RawItem[] = [];
  const allClassItems: RawItem[] = [];
  const seenKeys = new Set<string>();

  timetable.rows.forEach((row) => {
    const slots =
      row.slots && row.slots.length > 0
        ? row.slots
        : [{ id: `slot-${row.id}`, course: row.course, subjects: row.subjects || [], timings: row.timings || {} }];

    const formattedDate = formatDateToDDMMYYYY(row.date || row.displayDate || '');
    const parsedDate = parseAppDate(row.date || row.displayDate);
    const dayTs =
      parsedDate && !isNaN(parsedDate.getTime())
        ? new Date(parsedDate.getFullYear(), parsedDate.getMonth(), parsedDate.getDate()).getTime()
        : Number.MAX_SAFE_INTEGER;

    slots.forEach((slot) => {
      if (!doesSlotMatchStudentClass(slot.course, student.className)) {
        return;
      }

      const subjects = slot.subjects || [];
      if (subjects.length === 0) return;

      const timingMap = slot.timings || row.timings || {};
      const classTiming =
        (matchingClassCol && timingMap[matchingClassCol.id]) ||
        Object.values(timingMap)[0];
      const timingStr = classTiming
        ? formatTimingRange12Hour(classTiming.startTime, classTiming.endTime, '–') ||
          `${classTiming.startTime} – ${classTiming.endTime}`
        : '09:30 AM – 12:30 PM';

      const startMins = parseTimeToMinutes(classTiming?.startTime);
      const sortTs = dayTs === Number.MAX_SAFE_INTEGER ? Number.MAX_SAFE_INTEGER : dayTs + startMins * 60 * 1000;

      subjects.forEach((subj) => {
        let cleanSubj = (subj || '').trim();
        if (!cleanSubj) return;

        // Ensure stream-aware display name for M (Commerce -> Basic Mathematics)
        if (
          isScienceMathSubject(cleanSubj.toLowerCase()) &&
          isCommerceContext(student.stream, student.combination) &&
          !isScienceContext(student.stream, student.combination)
        ) {
          cleanSubj = 'Basic Mathematics';
        }

        const item: RawItem = {
          date: formattedDate || row.displayDate || row.date,
          day: row.day || '',
          subjectCode: getSubjectCode(cleanSubj, student.stream, student.combination),
          subjectName: cleanSubj,
          timing: timingStr,
          _sortTs: sortTs,
        };

        allClassItems.push(item);

        const lowerSubj = cleanSubj.toLowerCase();
        const isEnglish = lowerSubj.includes('english') || lowerSubj.includes('language i') || lowerSubj.includes('first language');
        const isSecondLang = SECOND_LANGUAGE_KEYWORDS.some((lang) => lowerSubj.includes(lang));
        const studentLang = (student.language || '').trim().toLowerCase();

        // Filter 2nd languages to the student's selected language if specified
        const matchesLanguage =
          isEnglish ||
          (isSecondLang &&
            (!studentLang || lowerSubj.includes(studentLang) || studentLang.includes(lowerSubj)));

        const matchesCombination =
          !isSecondLang &&
          (combKeywords.length === 0 ||
            combKeywords.some((kw) => {
              if (kw === 'basic math') return isBasicMathSubject(lowerSubj);
              if (kw === 'mathematics') return isScienceMathSubject(lowerSubj);
              return lowerSubj.includes(kw);
            }));

        if (matchesLanguage || matchesCombination) {
          const dedupeKey = `${item.date}|${lowerSubj}|${item.timing}`;
          if (!seenKeys.has(dedupeKey)) {
            seenKeys.add(dedupeKey);
            rawItems.push(item);
          }
        }
      });
    });
  });

  // If combination filtering yielded nothing (e.g. custom subject names), fall back to all items for the student's class
  const finalItems = rawItems.length > 0 ? rawItems : allClassItems;
  finalItems.sort((a, b) => a._sortTs - b._sortTs);

  return finalItems.map(({ _sortTs, ...rest }) => rest);
}

/**
 * Generates a print-ready Black & White A4 Hall Ticket (Admit Card) PDF with 2 hall tickets per A4 page
 * (top half = Candidate 1, bottom half = Candidate 2, separated by a dashed cut line),
 * matching the on-screen preview layout and filling each half-A4 sheet cleanly.
 */
export async function generateHallTicketsPdf({
  institutionName,
  examName,
  students,
  timetable,
  allocations = [],
  signatory,
  instructions = DEFAULT_INSTRUCTIONS,
}: GenerateHallTicketOptions): Promise<jsPDF> {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth(); // 210mm
  const pageHeight = doc.internal.pageSize.getHeight(); // 297mm
  const cardMarginX = 6;
  const cardWidth = pageWidth - cardMarginX * 2; // 198mm
  const cardHeight = 140.5; // Fills half A4 (4mm outer margin + 4mm gap to 148.5mm cut line)
  const leftMargin = 10;
  const rightMargin = 10;
  const contentWidth = pageWidth - leftMargin - rightMargin; // 190mm

  const fitTextToWidth = (text: string, maxWidth: number): string => {
    const clean = (text || '').trim();
    if (!clean) return 'NA';
    if (doc.getTextWidth(clean) <= maxWidth) return clean;
    let truncated = clean;
    while (truncated.length > 1 && doc.getTextWidth(`${truncated}...`) > maxWidth) {
      truncated = truncated.slice(0, -1);
    }
    return `${truncated.trimEnd()}...`;
  };

  for (let sIdx = 0; sIdx < students.length; sIdx++) {
    const slotIndex = sIdx % 2; // 0 = top half, 1 = bottom half
    if (sIdx > 0 && slotIndex === 0) {
      doc.addPage();
    }

    // Dashed cut line between top and bottom half-A4 hall tickets
    if (slotIndex === 1) {
      const cutY = pageHeight / 2; // 148.5mm
      doc.setDrawColor(120, 120, 120);
      doc.setLineWidth(0.3);
      doc.setLineDashPattern([2.5, 2], 0);
      doc.line(4, cutY, pageWidth - 4, cutY);
      doc.setLineDashPattern([], 0);
    }

    const student = students[sIdx];
    const cardTopY = slotIndex === 0 ? 4 : 152.5; // 4..144.5mm or 152.5..293mm
    const cardBottomY = cardTopY + cardHeight;
    const bodyBottomY = cardBottomY - 3.5;

    // Outer Rounded Border (pure black on pure white, matching preview card)
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(0, 0, 0);
    doc.setLineWidth(0.55);
    doc.roundedRect(cardMarginX, cardTopY, cardWidth, cardHeight, 2, 2, 'FD');

    // 1. Centered Institutional Header (strict B&W)
    let currentY = cardTopY + 5.5;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(0, 0, 0);
    doc.text(fitTextToWidth(institutionName.toUpperCase(), contentWidth), pageWidth / 2, currentY, { align: 'center' });
    currentY += 4.0;

    // Pill Badge: HALL TICKET / ADMIT CARD (pure black pill, white text)
    doc.setFillColor(0, 0, 0);
    doc.roundedRect(pageWidth / 2 - 29, currentY - 2.6, 58, 4.4, 2.2, 2.2, 'F');
    doc.setFontSize(6.8);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(255, 255, 255);
    doc.text('HALL TICKET / ADMIT CARD', pageWidth / 2, currentY + 0.5, { align: 'center' });
    currentY += 4.3;

    // Examination Subtitle
    doc.setFontSize(8);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(0, 0, 0);
    doc.text(fitTextToWidth(examName.toUpperCase(), contentWidth), pageWidth / 2, currentY, { align: 'center' });
    currentY += 2.2;

    // Crisp Black Divider Line
    doc.setDrawColor(0, 0, 0);
    doc.setLineWidth(0.35);
    doc.line(leftMargin, currentY, pageWidth - rightMargin, currentY);
    currentY += 2.0;

    // 2. 3-Column Candidate Details Box (monochrome border, white background)
    const metaCardY = currentY;
    const metaCardHeight = 19;

    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(160, 160, 160);
    doc.setLineWidth(0.3);
    doc.roundedRect(leftMargin, metaCardY, contentWidth, metaCardHeight, 1.5, 1.5, 'FD');

    const col1X = leftMargin + 3;
    const col2X = leftMargin + 66;
    const col3X = leftMargin + 130;
    const col1LabelW = 21;
    const col2LabelW = 20;
    const col3LabelW = 19;
    const col1MaxW = col2X - (col1X + col1LabelW) - 2;
    const col2MaxW = col3X - (col2X + col2LabelW) - 2;
    const col3MaxW = leftMargin + contentWidth - (col3X + col3LabelW) - 2;

    const renderMetaCell = (
      label: string,
      value: string | undefined,
      xPos: number,
      yPos: number,
      labelOffset: number,
      maxWidth: number
    ) => {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.4);
      doc.setTextColor(85, 85, 85);
      doc.text(label, xPos, yPos);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.1);
      doc.setTextColor(0, 0, 0);
      doc.text(fitTextToWidth(value?.trim() || 'NA', maxWidth), xPos + labelOffset, yPos);
    };

    let metaY = metaCardY + 4.8;
    const metaRowGap = 5.5;

    // Row 1
    renderMetaCell('Candidate Name:', (student.name || 'NA').toUpperCase(), col1X, metaY, col1LabelW, col1MaxW);
    renderMetaCell('Register No:', student.registerNumber || 'NA', col2X, metaY, col2LabelW, col2MaxW);
    renderMetaCell('SATS ID:', student.satsNumber || 'NA', col3X, metaY, col3LabelW, col3MaxW);
    metaY += metaRowGap;

    // Row 2
    renderMetaCell("Father's Name:", student.fatherName || 'NA', col1X, metaY, col1LabelW, col1MaxW);
    renderMetaCell('Class / Stream:', `${student.className || 'NA'} • ${student.stream || 'NA'}`, col2X, metaY, col2LabelW, col2MaxW);
    renderMetaCell('Gender:', student.gender || 'NA', col3X, metaY, col3LabelW, col3MaxW);
    metaY += metaRowGap;

    // Row 3
    renderMetaCell('Combination:', formatShortCombination(student.combination || 'NA'), col1X, metaY, col1LabelW, col1MaxW);
    renderMetaCell('Language:', student.language || 'NA', col2X, metaY, col2LabelW, col2MaxW);
    renderMetaCell('Date of Birth:', student.dob || 'NA', col3X, metaY, col3LabelW, col3MaxW);

    // 3. Two-Column Body Split filling remaining half-A4 height down to bodyBottomY
    const bodyTopY = metaCardY + metaCardHeight + 2.5;
    const leftPanelWidth = 145; // ~76.3% of 190mm
    const panelGap = 2.5;
    const rightPanelX = leftMargin + leftPanelWidth + panelGap; // 157.5mm
    const rightPanelWidth = contentWidth - leftPanelWidth - panelGap; // 42.5mm

    // --- LEFT PANEL: Schedule of Examinations + Important Instructions to Candidate ---
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(0, 0, 0);
    doc.text('SCHEDULE OF EXAMINATIONS', leftMargin, bodyTopY + 2.3);

    // Compute tight height for Important Instructions box first so Schedule gets all reclaimed vertical space
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(5.5);
    const wrappedInstructions: string[][] = instructions.slice(0, 5).map((inst, iIdx) =>
      doc.splitTextToSize(`${iIdx + 1}. ${inst}`, leftPanelWidth - 6)
    );
    const instLineH = 2.55;
    const instContentH = wrappedInstructions.reduce((acc, lines) => acc + lines.length * instLineH + 0.5, 0);
    const tightInstBoxHeight = Math.max(15, 6.0 + instContentH + 1.2);
    const targetInstBoxY = bodyBottomY - tightInstBoxHeight;

    const schedule = getStudentTimetableSchedule(student, timetable);
    const tableBody = schedule.map((item, idx) => [
      idx + 1,
      item.date || 'NA',
      item.day || 'NA',
      formatSubjectNameWithCode(item.subjectName, item.subjectCode),
      item.timing,
      resolveStudentExamRoomAllocation(student.registerNumber, item, allocations),
      '', // Invigilator Sign
    ]);

    // Scale row height & cell padding to fill the expanded Schedule of Examinations space cleanly
    const tableStartY = bodyTopY + 3.8;
    const maxTableH = Math.max(30, targetInstBoxY - 2.2 - tableStartY);
    const rowCount = Math.max(1, schedule.length);
    const idealRowH = (maxTableH - 6.5) / rowCount;
    const dynamicMinCellH = Math.min(10.5, Math.max(5.2, idealRowH));
    const dynamicPadY = dynamicMinCellH >= 8.5 ? 2.3 : dynamicMinCellH >= 6.8 ? 1.7 : 1.2;

    (doc as any).autoTable({
      startY: tableStartY,
      head: [['#', 'DATE', 'DAY', 'SUBJECT NAME AND CODE', 'EXAMINATION TIMING', 'ROOM NO.', 'INVIG. SIGN']],
      body: tableBody,
      theme: 'grid',
      tableWidth: leftPanelWidth,
      pageBreak: 'avoid',
      headStyles: {
        fillColor: [240, 240, 240],
        textColor: [0, 0, 0],
        fontSize: 5.8,
        fontStyle: 'bold',
        halign: 'center',
        valign: 'middle',
        cellPadding: { top: 1.7, right: 1.0, bottom: 1.7, left: 1.0 },
      },
      bodyStyles: {
        fillColor: [255, 255, 255],
        fontSize: 6.1,
        textColor: [0, 0, 0],
        valign: 'middle',
        cellPadding: { top: dynamicPadY, right: 1.0, bottom: dynamicPadY, left: 1.0 },
        minCellHeight: dynamicMinCellH,
      },
      columnStyles: {
        0: { halign: 'center', cellWidth: 6.5 },
        1: { halign: 'center', fontStyle: 'bold', cellWidth: 18 },
        2: { halign: 'center', cellWidth: 16 },
        3: { fontStyle: 'bold', cellWidth: 36.5 },
        4: { halign: 'center', cellWidth: 26.5 },
        5: { halign: 'center', fontStyle: 'bold', fontSize: 5.7, cellWidth: 25.5 },
        6: { halign: 'center', cellWidth: 16 },
      },
      styles: {
        lineColor: [160, 160, 160],
        lineWidth: 0.25,
      },
      margin: { left: leftMargin, right: pageWidth - (leftMargin + leftPanelWidth) },
    });

    const tableFinalY = (doc as any).lastAutoTable.finalY || tableStartY + 48;
    const instBoxY = Math.max(targetInstBoxY, tableFinalY + 2.0);
    const instBoxHeight = Math.max(14, bodyBottomY - instBoxY);

    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(160, 160, 160);
    doc.setLineWidth(0.3);
    doc.roundedRect(leftMargin, instBoxY, leftPanelWidth, instBoxHeight, 1.5, 1.5, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.3);
    doc.setTextColor(0, 0, 0);
    doc.text('IMPORTANT INSTRUCTIONS TO CANDIDATE:', leftMargin + 3, instBoxY + 3.8);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(5.5);
    doc.setTextColor(35, 35, 35);

    const instTopStart = instBoxY + 7.0;
    const totalInstLines = wrappedInstructions.reduce((acc, lines) => acc + lines.length, 0);
    const availableForLines = Math.max(8, instBoxHeight - 8.2);
    const lineStep = Math.min(2.7, Math.max(2.2, availableForLines / Math.max(1, totalInstLines)));

    let instY = instTopStart;
    for (const lines of wrappedInstructions) {
      if (instY + lines.length * lineStep > instBoxY + instBoxHeight - 0.8) break;
      doc.text(lines, leftMargin + 3, instY);
      instY += lines.length * lineStep + 0.45;
    }

    // --- RIGHT PANEL: Bordered Sidebar with Photo + Candidate's Sign (top) & Principal (bottom) ---
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(160, 160, 160);
    doc.setLineWidth(0.3);
    doc.roundedRect(rightPanelX, bodyTopY, rightPanelWidth, bodyBottomY - bodyTopY, 1.5, 1.5, 'FD');

    const rightCenterX = rightPanelX + rightPanelWidth / 2;
    const photoWidth = 29;
    const photoHeight = 35;
    const photoX = rightCenterX - photoWidth / 2;
    const photoY = bodyTopY + 3.5;

    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(120, 120, 120);
    doc.setLineWidth(0.35);
    doc.rect(photoX, photoY, photoWidth, photoHeight, 'FD');

    let photoRendered = false;
    if (student.photoUrl && student.photoUrl.startsWith('data:image')) {
      try {
        const format = student.photoUrl.includes('image/png') ? 'PNG' : 'JPEG';
        doc.addImage(student.photoUrl, format, photoX + 0.5, photoY + 0.5, photoWidth - 1, photoHeight - 1);
        photoRendered = true;
      } catch (imgErr) {
        photoRendered = false;
      }
    }

    if (!photoRendered) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(5.8);
      doc.setTextColor(90, 90, 90);
      doc.text('AFFIX RECENT', rightCenterX, photoY + photoHeight / 2 - 2.5, { align: 'center' });
      doc.text('PASSPORT PHOTO', rightCenterX, photoY + photoHeight / 2 + 1, { align: 'center' });
      doc.text('& ATTEST', rightCenterX, photoY + photoHeight / 2 + 4.5, { align: 'center' });
    }

    // Candidate's Signature positioned directly below the Photo Box
    const candSigY = photoY + photoHeight + 11;
    doc.setDrawColor(0, 0, 0);
    doc.setLineWidth(0.3);
    doc.line(rightPanelX + 3.5, candSigY, rightPanelX + rightPanelWidth - 3.5, candSigY);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(0, 0, 0);
    doc.text("Candidate's Signature", rightCenterX, candSigY + 3.5, { align: 'center' });

    // Principal Signature anchored at the bottom of the right-hand panel (wide vertical gap above)
    const principalName = signatory?.name?.trim() || 'Prof. Prashanth R';
    const principalDesignation = signatory?.designation?.trim() || 'Principal';
    const prinSigY = bodyBottomY - 11.5;
    doc.setDrawColor(0, 0, 0);
    doc.setLineWidth(0.3);
    doc.line(rightPanelX + 3.5, prinSigY, rightPanelX + rightPanelWidth - 3.5, prinSigY);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);
    doc.setTextColor(0, 0, 0);
    doc.text(fitTextToWidth(principalDesignation, rightPanelWidth - 4), rightCenterX, prinSigY + 3.6, { align: 'center' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.3);
    doc.setTextColor(30, 30, 30);
    doc.text(fitTextToWidth(principalName, rightPanelWidth - 4), rightCenterX, prinSigY + 7.0, { align: 'center' });
  }

  return doc;
}

/**
 * Convenience helper to download Hall Tickets for students directly to the browser.
 */
export async function downloadHallTicketsPdf(options: GenerateHallTicketOptions): Promise<void> {
  const doc = await generateHallTicketsPdf(options);
  const cleanExamName = options.examName.replace(/[^a-zA-Z0-9_-]/g, '_');
  const filename = options.students.length === 1
    ? `Hall_Ticket_${options.students[0].registerNumber}_${cleanExamName}.pdf`
    : `Batch_Hall_Tickets_${options.students.length}_Students_${cleanExamName}.pdf`;

  doc.save(filename);
}
