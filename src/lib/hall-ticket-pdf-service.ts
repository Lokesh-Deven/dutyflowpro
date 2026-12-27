import jsPDF from 'jspdf';
import 'jspdf-autotable';
import JSZip from 'jszip';
import { StudentMasterProfile } from './student-master-types';
import { ExaminationTimetable } from './examination-timetable-types';
import { formatDateToDDMMYYYY } from './examination-timetable-service';
import { parseAppDate, formatTimingRange12Hour, parseTimeToMinutes, formatDobToDDMMYYYY } from './date-utils';
import { getPdfPalette, DEFAULT_PALETTE_ID, PaletteId } from './pdf-palette';
import { SignatoryInfo } from './types';
import { SeatingAllocationRecord } from './student-seating-types';
import { cleanSubjectTitle } from './student-seating-utils';
import {
  resolveSyncedStudentRoomAllocationParts,
  fetchHallTicketRoomSyncFromCloud,
} from './hall-ticket-room-sync-service';
import { resolvePdfImageSource } from './student-master-service';

export interface HallTicketScheduleItem {
  date: string;
  day: string;
  subjectCode?: string;
  subjectName: string;
  timing: string;
}

export interface GenerateHallTicketOptions {
  institutionId?: string;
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
 * ONLY when that Exam + Date + Session has been explicitly synced from Student Seating -> Automation
 * (e.g. { roomNo: "106", seatLabel: "L1-Center" }). Returns null for unsynced sessions.
 */
export function resolveStudentExamRoomAllocationParts(
  registerNumber: string,
  scheduleItem: HallTicketScheduleItem,
  _allocations: SeatingAllocationRecord[] = [],
  examName?: string,
  institutionId?: string
): { roomNo: string; seatLabel: string } | null {
  return resolveSyncedStudentRoomAllocationParts(
    registerNumber,
    scheduleItem,
    examName,
    institutionId
  );
}

/**
 * Resolves a student's formatted two-line room/bench/seat allocation string for PDF cells
 * (Row 1: room number, Row 2: "<Bench>-<Position>", or "—" if unassigned/unsynced).
 */
export function resolveStudentExamRoomAllocation(
  registerNumber: string,
  scheduleItem: HallTicketScheduleItem,
  allocations: SeatingAllocationRecord[] = [],
  examName?: string,
  institutionId?: string
): string {
  const parts = resolveStudentExamRoomAllocationParts(
    registerNumber,
    scheduleItem,
    allocations,
    examName,
    institutionId
  );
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
  const seenFallbackKeys = new Set<string>();

  // Check if the timetable already defines an explicit Basic Mathematics subject for this class.
  // When it does, Science "Mathematics" in another slot (e.g. alongside Accountancy) must NOT be
  // rewritten into "Basic Mathematics" for Commerce (MEBA/MSBA) students.
  const hasExplicitBasicMathForClass = timetable.rows.some((row) => {
    const slots =
      row.slots && row.slots.length > 0
        ? row.slots
        : [{ id: `slot-${row.id}`, course: row.course, subjects: row.subjects || [], timings: row.timings || {} }];
    return slots.some(
      (slot) =>
        doesSlotMatchStudentClass(slot.course, student.className) &&
        (slot.subjects || []).some((subj) => isBasicMathSubject((subj || '').trim().toLowerCase()))
    );
  });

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
        // ONLY when the timetable does not already have an explicit Basic Mathematics entry for this class.
        if (
          !hasExplicitBasicMathForClass &&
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

        const normDate = (item.date || '').trim();
        const normTiming = (item.timing || '').trim().toUpperCase();
        const normSubjKey = (item.subjectCode || cleanSubj.toLowerCase()).trim().toUpperCase();
        const dedupeKey = `${normDate}|${normTiming}|${normSubjKey}`;

        if (!seenFallbackKeys.has(dedupeKey)) {
          seenFallbackKeys.add(dedupeKey);
          allClassItems.push(item);
        }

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
  institutionId,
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

    // Pill Badge: ADMISSION TICKET
    doc.setFillColor(27, 54, 93);
    doc.roundedRect(pageWidth / 2 - 24, currentY - 2.6, 48, 4.4, 2.2, 2.2, 'F');
    doc.setFontSize(6.8);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(255, 255, 255);
    doc.text('ADMISSION TICKET', pageWidth / 2, currentY + 0.5, { align: 'center' });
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

    // 3. Two-Column Body Split filling remaining half-A4 height down to bodyBottomY
    const bodyTopY = metaCardY + metaCardHeight + 2.5;
    const leftPanelWidth = 145; // ~76.3% of 190mm
    const panelGap = 2.5;
    const rightPanelX = leftMargin + leftPanelWidth + panelGap; // 157.5mm
    const rightPanelWidth = contentWidth - leftPanelWidth - panelGap; // 42.5mm

    // --- LEFT PANEL: Examination Schedule + Important Instructions to Candidate ---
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
      resolveStudentExamRoomAllocation(student.registerNumber, item, allocations, examName, institutionId),
      '', // Invigilator Sign
    ]);

    // Scale row height & cell padding adaptively so 6–9+ rows fit cleanly above Instructions without overlap
    const tableStartY = bodyTopY + 1.5;
    const maxTableH = Math.max(30, targetInstBoxY - 2.0 - tableStartY);
    const rowCount = Math.max(1, schedule.length);
    const headH2Up = rowCount >= 7 ? 5.5 : 6.5;
    const idealRowH = (maxTableH - headH2Up) / rowCount;
    const dynamicMinCellH = Math.min(10.5, Math.max(4.2, idealRowH));
    const dynamicPadY = dynamicMinCellH >= 8.5 ? 2.1 : dynamicMinCellH >= 6.8 ? 1.5 : dynamicMinCellH >= 5.2 ? 1.0 : 0.6;
    const bodyFontSize2Up = rowCount >= 8 ? 5.4 : 6.1;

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
        cellPadding: { top: 1.5, right: 1.0, bottom: 1.5, left: 1.0 },
      },
      bodyStyles: {
        fillColor: [255, 255, 255],
        fontSize: bodyFontSize2Up,
        textColor: [0, 0, 0],
        valign: 'middle',
        cellPadding: { top: dynamicPadY, right: 1.0, bottom: dynamicPadY, left: 1.0 },
        minCellHeight: dynamicMinCellH,
      },
      columnStyles: {
        0: { halign: 'center', cellWidth: 5.5 },
        1: { halign: 'center', fontStyle: 'bold', cellWidth: 16.5 },
        2: { halign: 'left', cellWidth: 17, cellPadding: { top: dynamicPadY, right: 0.8, bottom: dynamicPadY, left: 1.2 } },
        3: { fontStyle: 'bold', fontSize: 5.7, cellWidth: 38, cellPadding: { top: dynamicPadY, right: 0.8, bottom: dynamicPadY, left: 1.2 } },
        4: { halign: 'left', fontSize: 5.6, cellWidth: 27, cellPadding: { top: dynamicPadY, right: 0.8, bottom: dynamicPadY, left: 1.2 } },
        5: { halign: 'center', fontStyle: 'bold', fontSize: 5.7, cellWidth: 20.5 },
        6: { halign: 'center', cellWidth: 20.5 },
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
    const resolvedPhoto = await resolvePdfImageSource(student.photoUrl);
    if (resolvedPhoto) {
      try {
        doc.addImage(resolvedPhoto.dataUrl, resolvedPhoto.format, photoX + 0.5, photoY + 0.5, photoWidth - 1, photoHeight - 1);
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
  if (options.institutionId) {
    await fetchHallTicketRoomSyncFromCloud(options.institutionId);
  }
  const doc = await generateHallTicketsPdf(options);
  const cleanExamName = options.examName.replace(/[^a-zA-Z0-9_-]/g, '_');
  const filename = options.students.length === 1
    ? `Hall_Ticket_${options.students[0].registerNumber}_${cleanExamName}.pdf`
    : `Batch_Hall_Tickets_${options.students.length}_Students_${cleanExamName}.pdf`;

  doc.save(filename);
}

/**
 * Generates a Full-Page Individual Hall Ticket PDF (1 complete A4 page = 1 student)
 * modeled on the Classic Academic layout (maroon & gold border, structured candidate grid,
 * full-width Schedule of Examinations with Room No. & widened Invig. Sign, compact instructions 1-4,
 * and left/right footer signatures).
 */
export async function generateFullPageIndividualHallTicketPdf(
  options: Omit<GenerateHallTicketOptions, 'students'>,
  student: StudentMasterProfile
): Promise<jsPDF> {
  if (options.institutionId) {
    await fetchHallTicketRoomSyncFromCloud(options.institutionId);
  }
  const {
    institutionName,
    examName,
    timetable,
    allocations = [],
    signatory,
    instructions = DEFAULT_INSTRUCTIONS,
  } = options;

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth(); // 210mm
  const pageHeight = doc.internal.pageSize.getHeight(); // 297mm

  const DARK_BLUE: [number, number, number] = [27, 54, 93];       // #1B365D — used exclusively for Title Badge & Table Header
  const WHITE: [number, number, number] = [255, 255, 255];
  const THIN_BORDER: [number, number, number] = [148, 163, 184];  // crisp thin gray border for ink-friendly print
  const DARK_TEXT: [number, number, number] = [20, 24, 31];
  const MUTED_TEXT: [number, number, number] = [75, 85, 99];

  const outerX = 10;
  const outerY = 8;
  const outerW = pageWidth - outerX * 2; // 190mm
  const outerH = pageHeight - outerY * 2; // 281mm

  // Thin print-friendly double outer border
  doc.setDrawColor(...THIN_BORDER);
  doc.setLineWidth(0.5);
  doc.rect(outerX, outerY, outerW, outerH);
  doc.setLineWidth(0.2);
  doc.rect(outerX + 1.5, outerY + 1.5, outerW - 3.0, outerH - 3.0);

  const innerX = outerX + 6;
  const innerW = outerW - 12; // 176mm
  const centerX = pageWidth / 2;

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

  // Helper to draw the thin print-friendly double outer border on any page
  const drawOuterFrame = () => {
    doc.setDrawColor(...THIN_BORDER);
    doc.setLineWidth(0.5);
    doc.rect(outerX, outerY, outerW, outerH);
    doc.setLineWidth(0.2);
    doc.rect(outerX + 1.5, outerY + 1.5, outerW - 3.0, outerH - 3.0);
  };

  // Pre-fetch schedule so spacing adapts cleanly for 6+ scheduled papers
  const schedule = getStudentTimetableSchedule(student, timetable);
  const rowCount = Math.max(1, schedule.length);
  const isDenseSchedule = rowCount >= 6;

  // 1. Header Banner — compact vertical spacing so ticket strictly fits 1 A4 page
  let curY = outerY + (isDenseSchedule ? 7.5 : 9.0);
  doc.setFont('times', 'bold');
  doc.setFontSize(13.0);
  doc.setTextColor(...DARK_TEXT);
  const instUpper = (institutionName || 'INSTITUTION OF EDUCATION').toUpperCase();
  doc.text(fitTextToWidth(instUpper, innerW), centerX, curY, { align: 'center' });

  curY += isDenseSchedule ? 4.4 : 5.0;
  doc.setFont('times', 'bold');
  doc.setFontSize(9.4);
  doc.setTextColor(...DARK_TEXT);
  doc.text(fitTextToWidth((examName || 'EXAMINATION').toUpperCase(), innerW), centerX, curY, {
    align: 'center',
  });

  curY += isDenseSchedule ? 2.1 : 2.6;
  const pillW = 48;
  const pillH = 5.2;
  doc.setFillColor(...DARK_BLUE);
  doc.roundedRect(centerX - pillW / 2, curY, pillW, pillH, 1.2, 1.2, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.8);
  doc.setTextColor(255, 255, 255);
  doc.text('ADMISSION TICKET', centerX, curY + 3.6, { align: 'center' });

  curY += pillH + (isDenseSchedule ? 2.2 : 3.0);
  doc.setDrawColor(...THIN_BORDER);
  doc.setLineWidth(0.35);
  doc.line(innerX, curY, innerX + innerW, curY);

  // 2. Candidate Profile Grid & Photo Box (clean white, thin border)
  const profileY = curY + (isDenseSchedule ? 2.3 : 3.0);
  const profileH = isDenseSchedule ? 43.5 : 49.0;
  doc.setFillColor(...WHITE);
  doc.setDrawColor(...THIN_BORDER);
  doc.setLineWidth(0.35);
  doc.roundedRect(innerX, profileY, innerW, profileH, 1.5, 1.5, 'FD');

  const photoW = isDenseSchedule ? 30 : 34;
  const photoH = isDenseSchedule ? 36.5 : 41;
  const photoX = innerX + innerW - photoW - 4.5;
  const photoY = profileY + (profileH - photoH) / 2;

  // Photo box with crisp thin solid border matching candidate details card
  doc.setFillColor(...WHITE);
  doc.setDrawColor(...THIN_BORDER);
  doc.setLineWidth(0.25);
  (doc as any).setLineDashPattern([], 0);
  doc.roundedRect(photoX, photoY, photoW, photoH, 1.2, 1.2, 'FD');

  let photoRendered = false;
  const resolvedPhoto = await resolvePdfImageSource(student.photoUrl);
  if (resolvedPhoto) {
    try {
      doc.addImage(resolvedPhoto.dataUrl, resolvedPhoto.format, photoX + 0.6, photoY + 0.6, photoW - 1.2, photoH - 1.2);
      photoRendered = true;
    } catch (_) {
      photoRendered = false;
    }
  }

  if (!photoRendered) {
    const pCx = photoX + photoW / 2;
    const pCy = photoY + photoH / 2;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(...MUTED_TEXT);
    doc.text('AFFIX RECENT', pCx, pCy - 4.5, { align: 'center' });
    doc.text('PASSPORT', pCx, pCy - 0.5, { align: 'center' });
    doc.text('PHOTO', pCx, pCy + 3.5, { align: 'center' });
    doc.text('& ATTEST', pCx, pCy + 7.5, { align: 'center' });
  }

  // Metadata rows inside left side of profile card (4 balanced rows, thin solid dividers)
  const gridX = innerX + 5;
  const gridW = photoX - gridX - 5; // ~126.5mm
  const col2X = gridX + 64;
  const rowStep = isDenseSchedule ? 9.5 : 10.7;

  const drawField = (label: string, value: string, x: number, y: number, maxW: number) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(...MUTED_TEXT);
    doc.text(label.toUpperCase(), x, y);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.8);
    doc.setTextColor(...DARK_TEXT);
    doc.text(fitTextToWidth(value || 'NA', maxW), x, y + 4.2);
  };

  const drawDashedDivider = (y: number) => {
    doc.setDrawColor(...THIN_BORDER);
    doc.setLineWidth(0.25);
    (doc as any).setLineDashPattern([], 0);
    doc.line(gridX, y, gridX + gridW, y);
  };

  let fy = profileY + (isDenseSchedule ? 5.6 : 6.6);
  drawField('CANDIDATE NAME', (student.name || 'NA').toUpperCase(), gridX, fy, gridW);
  drawDashedDivider(fy + (isDenseSchedule ? 5.4 : 6.0));

  fy += rowStep;
  drawField('REGISTER NO', student.registerNumber || 'NA', gridX, fy, 59);
  drawField('SATS ID', student.satsNumber || 'NA', col2X, fy, gridW - 64);
  drawDashedDivider(fy + (isDenseSchedule ? 5.4 : 6.0));

  fy += rowStep;
  drawField("FATHER'S NAME", (student.fatherName || 'NA').toUpperCase(), gridX, fy, 59);
  drawField('CLASS / STREAM', `${student.className || 'NA'} • ${student.stream || 'NA'}`, col2X, fy, gridW - 64);
  drawDashedDivider(fy + (isDenseSchedule ? 5.4 : 6.0));

  fy += rowStep;
  drawField('COMBINATION', formatShortCombination(student.combination || 'NA'), gridX, fy, 59);
  drawField('GENDER', student.gender || 'NA', col2X, fy, gridW - 64);

  // 3. Examination Schedule Table — strict sequential vertical flow strictly locked to 1 A4 page
  const tableStartY = profileY + profileH + (isDenseSchedule ? 2.8 : 4.0);

  // Compact Instructions measurement so everything (Table + Instructions + Signatures) fits on Page 1
  const instItems = instructions.slice(0, 4);
  const instFontSize = isDenseSchedule ? 7.3 : 7.8;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(instFontSize);
  const wrappedInst: string[][] = instItems.map((inst, idx) =>
    doc.splitTextToSize(`${idx + 1}. ${inst}`, innerW - 9)
  );
  const instLineH = isDenseSchedule ? 3.1 : 3.5;
  const instBodyH = wrappedInst.reduce((acc, lines) => acc + lines.length * instLineH + 0.7, 0);
  const instBoxH = Math.max(20, (isDenseSchedule ? 7.8 : 9.2) + instBodyH + 1.6);
  const instGap = isDenseSchedule ? 2.6 : 4.0;
  const sigReservedH = 15.5; // signature line + 2 caption lines + bottom frame clearance

  const maxAllowedTableBottomY = outerY + outerH - sigReservedH - instBoxH - instGap;
  const availableTableH = Math.max(48, maxAllowedTableBottomY - tableStartY);
  const headH = isDenseSchedule ? 7.8 : 9.0;
  // Tighter row height & padding for 6+ papers (and extra tight for 8+ papers) so 100% of rows fit on Page 1
  const targetRowH = Math.min(11.0, Math.max(5.8, (availableTableH - headH) / rowCount));
  const cellPadY = Math.min(2.0, Math.max(0.7, (targetRowH - 5.2) / 2));
  const bodyFontSize = rowCount >= 9 ? 7.2 : rowCount >= 8 ? 7.6 : isDenseSchedule ? 8.0 : 8.6;

  const tableBody = schedule.map((item, idx) => [
    idx + 1,
    item.date || 'NA',
    item.day || 'NA',
    formatSubjectNameWithCode(item.subjectName, item.subjectCode),
    item.timing,
    resolveStudentExamRoomAllocation(student.registerNumber, item, allocations, examName, options.institutionId),
    '',
  ]);

  // Column widths summing to innerW = 178mm
  (doc as any).autoTable({
    startY: tableStartY,
    head: [['#', 'DATE', 'DAY', 'SUBJECT NAME\nAND CODE', 'EXAMINATION\nTIMING', 'ROOM NO.', 'INVIG.\nSIGN']],
    body: tableBody,
    theme: 'grid',
    tableWidth: innerW,
    pageBreak: 'avoid',
    rowPageBreak: 'avoid',
    headStyles: {
      fillColor: DARK_BLUE,
      textColor: [255, 255, 255],
      fontSize: 7.7,
      fontStyle: 'bold',
      halign: 'center',
      valign: 'middle',
      cellPadding: { top: isDenseSchedule ? 1.4 : 1.9, right: 1.2, bottom: isDenseSchedule ? 1.4 : 1.9, left: 1.2 },
    },
    bodyStyles: {
      fillColor: [255, 255, 255],
      fontSize: bodyFontSize,
      textColor: DARK_TEXT,
      valign: 'middle',
      cellPadding: { top: cellPadY, right: 1.4, bottom: cellPadY, left: 1.4 },
      minCellHeight: targetRowH,
    },
    alternateRowStyles: {
      fillColor: WHITE,
    },
    columnStyles: {
      0: { halign: 'center', fontStyle: 'bold', cellWidth: 6.5 },
      1: { halign: 'center', fontStyle: 'bold', fontSize: Math.max(7.0, bodyFontSize - 0.3), cellWidth: 19.5 },
      2: { halign: 'left', fontSize: Math.max(7.0, bodyFontSize - 0.4), cellWidth: 21.5, cellPadding: { top: cellPadY, right: 0.8, bottom: cellPadY, left: 1.4 } },
      3: { fontStyle: 'bold', fontSize: Math.max(7.0, bodyFontSize - 0.5), cellWidth: 46, cellPadding: { top: cellPadY, right: 1.0, bottom: cellPadY, left: 1.4 } },
      4: { halign: 'left', fontSize: Math.max(6.9, bodyFontSize - 0.6), cellWidth: 35, cellPadding: { top: cellPadY, right: 0.8, bottom: cellPadY, left: 1.4 } },
      5: { halign: 'center', fontStyle: 'bold', fontSize: Math.max(7.0, bodyFontSize - 0.5), cellWidth: 23.5 },
      6: { halign: 'center', cellWidth: 26 },
    },
    styles: {
      lineColor: THIN_BORDER,
      lineWidth: 0.25,
    },
    margin: { left: innerX, right: pageWidth - (innerX + innerW), top: outerY + 4, bottom: outerY + 4 },
  });

  // 4. Important Instructions to Candidate Box — STRICTLY below finalTableY on Page 1 (NEVER overlaps, NEVER spills to Page 2)
  const finalTableY = (doc as any).lastAutoTable.finalY || tableStartY + 72;
  const remainingBelowTable = outerY + outerH - finalTableY;
  const actualInstGap = Math.min(instGap, Math.max(1.8, remainingBelowTable - instBoxH - sigReservedH));
  const actualInstY = finalTableY + actualInstGap;
  const maxInstHeightOnPage = Math.max(18, outerY + outerH - sigReservedH - actualInstY);
  const actualInstH = Math.min(instBoxH, maxInstHeightOnPage);

  doc.setFillColor(...WHITE);
  doc.setDrawColor(...THIN_BORDER);
  doc.setLineWidth(0.25);
  doc.roundedRect(innerX, actualInstY, innerW, actualInstH, 1.2, 1.2, 'FD');

  doc.setFont('times', 'bold');
  doc.setFontSize(isDenseSchedule ? 7.9 : 8.4);
  doc.setTextColor(...DARK_TEXT);
  doc.text('IMPORTANT INSTRUCTIONS TO CANDIDATE:', innerX + 4.0, actualInstY + (isDenseSchedule ? 4.8 : 5.6));

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(instFontSize);
  doc.setTextColor(...DARK_TEXT);
  let iy = actualInstY + (isDenseSchedule ? 8.4 : 9.8);
  const effectiveInstLineStep = Math.min(
    instLineH,
    Math.max(2.6, (actualInstH - 9.2) / Math.max(1, wrappedInst.reduce((a, l) => a + l.length, 0)))
  );
  for (const lines of wrappedInst) {
    if (iy + lines.length * effectiveInstLineStep > actualInstY + actualInstH - 0.8) break;
    doc.text(lines, innerX + 4.0, iy);
    iy += lines.length * effectiveInstLineStep + 0.6;
  }

  // 5. Footer Signatures — anchored neatly at the bottom of Page 1, strictly below Instructions box
  const footerSigY = Math.min(
    outerY + outerH - 10.5,
    Math.max(outerY + outerH - 12.0, actualInstY + actualInstH + 5.5)
  );
  const sigLineW = 48;
  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.4);
  doc.line(innerX + 2, footerSigY, innerX + 2 + sigLineW, footerSigY);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(0, 0, 0);
  doc.text("Candidate's Signature", innerX + 2 + sigLineW / 2, footerSigY + 4.5, { align: 'center' });

  const prinSigX = innerX + innerW - 2 - sigLineW;
  const principalDesignation = signatory?.designation?.trim() || 'Principal';
  const principalName = signatory?.name?.trim() || 'Prof.Prashanth R';
  doc.line(prinSigX, footerSigY, prinSigX + sigLineW, footerSigY);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(0, 0, 0);
  doc.text(fitTextToWidth(principalDesignation, sigLineW), prinSigX + sigLineW / 2, footerSigY + 4.2, {
    align: 'center',
  });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(55, 55, 55);
  doc.text(fitTextToWidth(principalName, sigLineW), prinSigX + sigLineW / 2, footerSigY + 8.0, {
    align: 'center',
  });

  return doc;
}

/**
 * Downloads a single student's Full-Page Individual Hall Ticket PDF named by Roll Number (e.g. 1A06.pdf).
 */
export async function downloadIndividualFullPageHallTicketPdf(
  options: Omit<GenerateHallTicketOptions, 'students'>,
  student: StudentMasterProfile
): Promise<void> {
  const doc = await generateFullPageIndividualHallTicketPdf(options, student);
  const cleanRoll = (student.registerNumber || student.id || 'HallTicket')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_');
  doc.save(`${cleanRoll}.pdf`);
}

/**
 * Generates a single student's Full-Page Individual Hall Ticket PDF as a base64 string (for email attachment).
 */
export async function generateSingleStudentHallTicketBase64(
  options: Omit<GenerateHallTicketOptions, 'students'>,
  student: StudentMasterProfile
): Promise<string> {
  const doc = await generateFullPageIndividualHallTicketPdf(options, student);
  const dataUri = doc.output('datauristring');
  const commaIdx = dataUri.indexOf(',');
  return commaIdx >= 0 ? dataUri.slice(commaIdx + 1) : dataUri;
}

/**
 * Generates individual Full-Page Hall Ticket PDFs (1 page = 1 student) in chunks
 * named by roll number (e.g. 1A06.pdf, 1A01.pdf, 1G21.pdf), bundles them into a .zip archive,
 * and triggers browser download.
 */
export async function downloadHallTicketsZip(
  options: GenerateHallTicketOptions & {
    onProgress?: (done: number, total: number) => void;
    onStatus?: (status: string) => void;
  }
): Promise<{ total: number; fileName: string }> {
  const { students, onProgress, onStatus, ...rest } = options;
  if (rest.institutionId) {
    await fetchHallTicketRoomSyncFromCloud(rest.institutionId);
  }
  const zip = new JSZip();
  const usedNames = new Set<string>();
  const CHUNK_SIZE = 15;

  for (let i = 0; i < students.length; i++) {
    const student = students[i];
    const doc = await generateFullPageIndividualHallTicketPdf(rest, student);
    const arrayBuffer = doc.output('arraybuffer');

    const rawRoll = (student.registerNumber || student.id || `student_${i + 1}`)
      .trim()
      .replace(/[^a-zA-Z0-9_-]/g, '_');
    let fileName = `${rawRoll}.pdf`;
    let suffix = 2;
    while (usedNames.has(fileName.toLowerCase())) {
      fileName = `${rawRoll}_${suffix++}.pdf`;
    }
    usedNames.add(fileName.toLowerCase());

    zip.file(fileName, arrayBuffer);

    if (onProgress && ((i + 1) % 5 === 0 || i + 1 === students.length)) {
      onProgress(i + 1, students.length);
    }

    // Yield to main thread between chunks so large batches (e.g. 500 students) stay responsive
    if ((i + 1) % CHUNK_SIZE === 0) {
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  }

  onStatus?.(`Building ZIP archive (${students.length} PDFs)...`);
  const blob = await zip.generateAsync({
    type: 'blob',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });

  const cleanExamName = (options.examName || 'Examination').replace(/[^a-zA-Z0-9_-]/g, '_');
  const zipFileName = `Hall_Tickets_${cleanExamName}_${students.length}_Students.zip`;

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = zipFileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);

  return { total: students.length, fileName: zipFileName };
}
