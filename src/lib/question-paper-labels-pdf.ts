import jsPDF from 'jspdf';
import {
  QuestionPaperDistributionResult,
  RoomDistributionSummary,
} from './question-paper-distribution-service';
import { formatAppDate, formatTimingRange12Hour } from './date-utils';

function formatCountPadded(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

/**
 * Draws a single-line string, stepping font size down only when needed so it fits maxWidth without clipping.
 */
function drawFittedBoldText(
  doc: jsPDF,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  idealSize: number,
  minSize: number,
  options?: { align?: 'left' | 'center' | 'right' }
): void {
  let size = idealSize;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(size);
  while (size > minSize && doc.getTextWidth(text) > maxWidth) {
    size -= 0.4;
    doc.setFontSize(size);
  }
  doc.text(text, x, y, options);
}

/**
 * Generates a print-ready A4 Portrait PDF containing Room Labels for question paper bags.
 * Exact layout: 2 columns × 5 rows = 10 rounded white/black-bordered labels per page
 * with large, bold, high-contrast typography for instant readability during distribution.
 */
export async function generateQuestionPaperLabelsPdf(
  data: QuestionPaperDistributionResult
): Promise<void> {
  const rooms: RoomDistributionSummary[] = data.rooms || [];
  if (rooms.length === 0) {
    throw new Error('No allocated rooms found to generate labels.');
  }

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  renderSessionLabelsOnDoc(doc, data);

  const dateStr = data.date ? formatAppDate(data.date) : 'Session';
  const safeDate = (dateStr || 'Session').replace(/[^a-zA-Z0-9._-]/g, '_');
  doc.save(`DutyFlow_QP_Room_Labels_${safeDate}.pdf`);
}

/**
 * Compiles room labels for ALL sessions into one unified A4 Portrait PDF,
 * starting every new session on a fresh page so printed label sheets never mix when cutting.
 */
export async function generateAllQuestionPaperLabelsPdf(
  sessions: QuestionPaperDistributionResult[],
  examinationName?: string
): Promise<void> {
  const validSessions = (sessions || []).filter((s) => s && s.rooms && s.rooms.length > 0);
  if (validSessions.length === 0) {
    throw new Error('No allocated rooms found across sessions to generate labels.');
  }

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  validSessions.forEach((sessionData, idx) => {
    if (idx > 0) doc.addPage();
    renderSessionLabelsOnDoc(doc, sessionData);
  });

  const baseName = (examinationName || validSessions[0]?.examinationName || 'Examination').replace(/[^a-z0-9]/gi, '_');
  doc.save(`${baseName}_All_Sessions_QP_Room_Labels.pdf`);
}

function renderSessionLabelsOnDoc(
  doc: jsPDF,
  data: QuestionPaperDistributionResult
): void {
  const pageWidth = doc.internal.pageSize.getWidth(); // 210 mm
  const pageHeight = doc.internal.pageSize.getHeight(); // 297 mm

  // Tightened margins & gaps to maximize usable space inside each of the 10 labels
  const marginX = 5;
  const marginY = 5;
  const colGap = 4;
  const rowGap = 3;
  const cols = 2;
  const rows = 5;
  const labelsPerPage = cols * rows; // 10

  const cardWidth = (pageWidth - marginX * 2 - colGap) / cols; // 98 mm
  const cardHeight = (pageHeight - marginY * 2 - rowGap * (rows - 1)) / rows; // 55 mm

  const dateStr = data.date ? formatAppDate(data.date) : 'Date TBA';
  const timingStr = data.startTime
    ? formatTimingRange12Hour(data.startTime, data.endTime, '–')
    : '';
  const metaLine = timingStr ? `${dateStr}  •  ${timingStr}` : dateStr;

  const rooms: RoomDistributionSummary[] = data.rooms || [];
  if (rooms.length === 0) {
    throw new Error('No allocated rooms found to generate labels.');
  }

  const drawCutGuides = () => {
    doc.setDrawColor(190, 196, 204);
    doc.setLineWidth(0.2);
    doc.setLineDashPattern([2, 2], 0);
    // Vertical center cut guide
    const centerX = marginX + cardWidth + colGap / 2;
    doc.line(centerX, 2, centerX, pageHeight - 2);
    // Horizontal cut guides between rows
    for (let r = 1; r < rows; r++) {
      const y = marginY + r * cardHeight + (r - 0.5) * rowGap;
      doc.line(2, y, pageWidth - 2, y);
    }
    doc.setLineDashPattern([], 0);
  };

  rooms.forEach((room, index) => {
    const pageIndex = index % labelsPerPage;
    if (index > 0 && pageIndex === 0) {
      doc.addPage();
    }
    if (pageIndex === 0) {
      drawCutGuides();
    }

    const col = pageIndex % cols;
    const row = Math.floor(pageIndex / cols);

    const x = marginX + col * (cardWidth + colGap);
    const y = marginY + row * (cardHeight + rowGap);
    const padX = 3.2;
    const innerW = cardWidth - padX * 2; // 91.6 mm

    // 1. White ink-efficient rounded card with crisp solid black border
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(0, 0, 0);
    doc.setLineWidth(0.6);
    doc.roundedRect(x, y, cardWidth, cardHeight, 2.5, 2.5, 'FD');

    // 2. Massive Extra-Bold Room Title (e.g., "Room 110")
    doc.setTextColor(0, 0, 0);
    drawFittedBoldText(doc, `Room ${room.cleanRoomNo}`, x + cardWidth / 2, y + 10.2, innerW, 28, 18, {
      align: 'center',
    });

    // 3. Bold Enlarged Metadata Line (DD.MM.YYYY • Session Timing)
    doc.setTextColor(30, 41, 59);
    drawFittedBoldText(doc, metaLine, x + cardWidth / 2, y + 15.0, innerW, 10.5, 7.2, {
      align: 'center',
    });

    // Crisp horizontal divider under header
    doc.setDrawColor(0, 0, 0);
    doc.setLineWidth(0.35);
    doc.line(x + padX, y + 16.5, x + cardWidth - padX, y + 16.5);

    // 4. Subject(s) & Section(s) — Large Bold
    const subjectsList =
      room.subjects && room.subjects.length > 0
        ? room.subjects.join(' / ')
        : Array.from(new Set(room.items.map((it) => it.subjectName))).join(' / ') || '—';

    const uniqueSections = Array.from(
      new Set(room.items.map((it) => (it.section || '').trim()).filter(Boolean))
    );
    const sectionsList = uniqueSections.join(', ') || '—';

    doc.setTextColor(0, 0, 0);
    drawFittedBoldText(doc, `Subject: ${subjectsList}`, x + padX, y + 21.3, innerW, 11.5, 7.2);
    drawFittedBoldText(doc, `Section(s): ${sectionsList}`, x + padX, y + 26.0, innerW, 11.5, 7.2);

    // Subtle divider before roll ranges
    doc.setDrawColor(120, 128, 140);
    doc.setLineWidth(0.25);
    doc.line(x + padX, y + 27.6, x + cardWidth - padX, y + 27.6);

    // 5. Section-wise Roll Number Ranges & Counts (auto-scaled to prevent overflow)
    const footerTopY = y + cardHeight - 9.2; // 45.8 mm from top of card
    const rangeAreaTopY = y + 32.0;
    const availableHeight = footerTopY - (y + 28.2);
    const itemCount = room.items.length;

    let rowFontSize = 12.5;
    let rowStep = 5.4;
    if (itemCount >= 6) {
      rowFontSize = 7.4;
      rowStep = Math.max(2.9, availableHeight / itemCount);
    } else if (itemCount === 5) {
      rowFontSize = 8.4;
      rowStep = Math.max(3.4, availableHeight / itemCount);
    } else if (itemCount === 4) {
      rowFontSize = 9.5;
      rowStep = Math.max(4.0, availableHeight / itemCount);
    } else if (itemCount === 3) {
      rowFontSize = 11.5;
      rowStep = Math.min(5.2, availableHeight / itemCount);
    }

    doc.setTextColor(0, 0, 0);
    room.items.forEach((item, i) => {
      const lineY = rangeAreaTopY + i * rowStep;
      if (lineY > footerTopY - 0.8) return;
      const sec = (item.section || '—').trim();
      const from = (item.regNoFrom || '—').trim();
      const to = (item.regNoTo || from).trim();
      const count = formatCountPadded(item.studentCount || item.questionPapersRequired || 0);
      const rangeStr = from === to ? `${sec}: ${from} = ${count}` : `${sec}: ${from} to ${to} = ${count}`;
      drawFittedBoldText(doc, rangeStr, x + padX, lineY, innerW, rowFontSize, 6.5);
    });

    // 6. Extra-Bold Footer Total Line
    doc.setDrawColor(0, 0, 0);
    doc.setLineWidth(0.4);
    doc.line(x + padX, footerTopY, x + cardWidth - padX, footerTopY);

    doc.setTextColor(0, 0, 0);
    const totalCount = room.totalQuestionPapers ?? room.totalStudents ?? 0;
    drawFittedBoldText(
      doc,
      `Total = ${formatCountPadded(totalCount)}`,
      x + cardWidth / 2,
      y + cardHeight - 2.6,
      innerW,
      16,
      11,
      { align: 'center' }
    );
  });
}
