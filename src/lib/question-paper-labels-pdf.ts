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
function drawFittedText(
  doc: jsPDF,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  idealSize: number,
  minSize: number,
  style: 'normal' | 'bold' = 'bold',
  options?: { align?: 'left' | 'center' | 'right'; charSpace?: number }
): number {
  let size = idealSize;
  doc.setFont('helvetica', style);
  doc.setFontSize(size);
  while (size > minSize && doc.getTextWidth(text) > maxWidth) {
    size -= 0.3;
    doc.setFontSize(size);
  }
  doc.text(text, x, y, options);
  return size;
}

/**
 * Generates a print-ready A4 Portrait PDF containing Room Labels for question paper bags
 * using the Print-Friendly Royal Tint (V1A) design — 2 columns × 5 rows (10 labels per page).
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

  const baseName = (examinationName || validSessions[0]?.examinationName || 'Examination').replace(
    /[^a-z0-9]/gi,
    '_'
  );
  doc.save(`${baseName}_All_Sessions_QP_Room_Labels.pdf`);
}

function renderSessionLabelsOnDoc(doc: jsPDF, data: QuestionPaperDistributionResult): void {
  const pageWidth = doc.internal.pageSize.getWidth(); // 210 mm
  const pageHeight = doc.internal.pageSize.getHeight(); // 297 mm

  // Royal Tint (V1A) Palette
  const INDIGO_TOP: [number, number, number] = [39, 35, 99];       // #272363
  const INDIGO_BORDER: [number, number, number] = [49, 46, 129];   // #312e81
  const TEXT_INDIGO: [number, number, number] = [30, 27, 75];      // #1e1b4b
  const TEXT_DARK: [number, number, number] = [15, 23, 42];        // #0f172a
  const TEXT_MUTED: [number, number, number] = [71, 85, 105];      // #475569
  const HEADER_TINT: [number, number, number] = [238, 242, 255];   // #eef2ff
  const FOOTER_TINT: [number, number, number] = [248, 250, 252];   // #f8fafc
  const GOLD_RULE: [number, number, number] = [245, 158, 11];      // #f59e0b
  const CHIP_BORDER: [number, number, number] = [199, 210, 254];   // #c7d2fe
  const PILL_BORDER: [number, number, number] = [165, 180, 252];   // #a5b4fc
  const DIVIDER_LIGHT: [number, number, number] = [226, 232, 240]; // #e2e8f0
  const CUT_GUIDE: [number, number, number] = [203, 213, 225];     // #cbd5e1

  // Exact A4 Portrait 2 × 5 grid (~5.5mm top/bottom, ~6mm left/right)
  const marginX = 6;
  const marginY = 5.5;
  const colGap = 4;
  const rowGap = 2.6;
  const cols = 2;
  const rows = 5;
  const labelsPerPage = cols * rows; // 10

  const cardWidth = (pageWidth - marginX * 2 - colGap) / cols; // 97 mm
  const cardHeight = (pageHeight - marginY * 2 - rowGap * (rows - 1)) / rows; // 55.12 mm
  const radius = 2.2;
  const padX = 3.0;
  const innerW = cardWidth - padX * 2; // 91 mm

  const dateStr = data.date ? formatAppDate(data.date) : 'Date TBA';
  const timingStr = data.startTime
    ? formatTimingRange12Hour(data.startTime, data.endTime, '–')
    : '';
  const metaLine = timingStr ? `${dateStr} • ${timingStr}` : dateStr;

  const rooms: RoomDistributionSummary[] = data.rooms || [];

  const drawCutGuides = () => {
    doc.setDrawColor(...CUT_GUIDE);
    doc.setLineWidth(0.26); // 0.75pt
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

    const topBarH = 1.06; // 3pt
    const headerH = 12.4;
    const footerH = 9.4;
    const footerY = y + cardHeight - footerH;

    // 1. White card background
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(x, y, cardWidth, cardHeight, radius, radius, 'F');

    // 2. Soft Indigo Header Tint (#eef2ff) + 3pt #272363 top accent bar
    doc.setFillColor(...HEADER_TINT);
    doc.roundedRect(x, y, cardWidth, headerH, radius, radius, 'F');
    doc.rect(x, y + headerH - 3, cardWidth, 3, 'F');

    doc.setFillColor(...INDIGO_TOP);
    doc.roundedRect(x, y, cardWidth, topBarH + 1.5, radius, radius, 'F');
    doc.setFillColor(...HEADER_TINT);
    doc.rect(x, y + topBarH, cardWidth, 2.2, 'F');

    // 1.8pt solid #f59e0b warm-gold bottom rule under header
    doc.setFillColor(...GOLD_RULE);
    doc.rect(x, y + headerH - 0.64, cardWidth, 0.64, 'F');

    // 3. Light tinted Footer Bar (#f8fafc) + 0.8pt solid #c7d2fe top border
    doc.setFillColor(...FOOTER_TINT);
    doc.roundedRect(x, footerY, cardWidth, footerH, radius, radius, 'F');
    doc.rect(x, footerY, cardWidth, 3, 'F');

    doc.setDrawColor(...CHIP_BORDER);
    doc.setLineWidth(0.28); // 0.8pt
    doc.line(x, footerY, x + cardWidth, footerY);

    // 4. Outer crisp 1.1pt solid #312e81 rounded card border
    doc.setDrawColor(...INDIGO_BORDER);
    doc.setLineWidth(0.39); // 1.1pt
    doc.roundedRect(x, y, cardWidth, cardHeight, radius, radius, 'S');

    // ================= HEADER CONTENT =================
    // Left: Big Bold Room No. (19.5pt, #1e1b4b)
    const uniqueSections = Array.from(
      new Set(room.items.map((it) => (it.section || '').trim()).filter(Boolean))
    );
    const secBadgeText = `Sec: ${uniqueSections.join(', ') || '—'}`;

    // Right: Crisp white pill badge for Sec: ...
    let pillFont = 10.5;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(pillFont);
    const maxPillW = 46;
    while (pillFont > 7.5 && doc.getTextWidth(secBadgeText) + 4.4 > maxPillW) {
      pillFont -= 0.3;
      doc.setFontSize(pillFont);
    }
    const pillW = Math.max(22, doc.getTextWidth(secBadgeText) + 4.4);
    const pillH = 5.8;
    const pillX = x + cardWidth - padX - pillW;
    const pillY = y + topBarH + (headerH - topBarH - 0.64 - pillH) / 2;

    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(...PILL_BORDER);
    doc.setLineWidth(0.26); // 0.75pt
    doc.roundedRect(pillX, pillY, pillW, pillH, 1.4, 1.4, 'FD');

    doc.setTextColor(...INDIGO_BORDER);
    doc.text(secBadgeText, pillX + pillW / 2, pillY + pillH / 2 + 1.25, { align: 'center' });

    const roomTitleMaxW = innerW - pillW - 3;
    doc.setTextColor(...TEXT_INDIGO);
    drawFittedText(
      doc,
      `Room ${room.cleanRoomNo}`,
      x + padX,
      y + 9.1,
      roomTitleMaxW,
      23.5,
      15.5,
      'bold',
      { charSpace: 0.35 }
    );

    // ================= BODY: SUBJECT LINE =================
    const subjectsList =
      room.subjects && room.subjects.length > 0
        ? room.subjects.join(' / ')
        : Array.from(new Set(room.items.map((it) => it.subjectName))).join(' / ') || '—';

    const subjectY = y + headerH + 5.0;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(...INDIGO_BORDER);
    doc.text('Subject: ', x + padX, subjectY);
    const subjLabelW = doc.getTextWidth('Subject: ');

    doc.setTextColor(...TEXT_DARK);
    drawFittedText(
      doc,
      subjectsList,
      x + padX + subjLabelW,
      subjectY,
      innerW - subjLabelW,
      11,
      8.0,
      'bold'
    );

    // Thin 0.6pt solid #e2e8f0 divider under Subject line
    const subjDividerY = subjectY + 2.2;
    doc.setDrawColor(...DIVIDER_LIGHT);
    doc.setLineWidth(0.21); // 0.6pt
    doc.line(x + padX, subjDividerY, x + cardWidth - padX, subjDividerY);

    // ================= BODY: SECTION & ROLL-RANGE ROWS =================
    const itemCount = room.items.length;
    const areaTop = subjDividerY + 1.6;
    const areaBottom = footerY - 1.4;
    const availableH = Math.max(10, areaBottom - areaTop);

    let rowFont = 11.0;
    let chipFont = 10.0;
    let chipH = 5.4;
    let rowStep = 6.9;

    if (itemCount >= 6) {
      rowFont = 8.4;
      chipFont = 7.8;
      chipH = 3.8;
      rowStep = Math.max(4.0, availableH / itemCount);
    } else if (itemCount === 5) {
      rowFont = 9.2;
      chipFont = 8.5;
      chipH = 4.3;
      rowStep = Math.max(4.7, availableH / itemCount);
    } else if (itemCount === 4) {
      rowFont = 10.0;
      chipFont = 9.2;
      chipH = 4.8;
      rowStep = Math.min(6.0, availableH / itemCount);
    } else if (itemCount === 3) {
      rowFont = 11.0;
      chipFont = 10.0;
      chipH = 5.4;
      rowStep = Math.min(7.2, availableH / itemCount);
    } else if (itemCount <= 2) {
      rowFont = 11.5;
      chipFont = 10.5;
      chipH = 5.8;
      rowStep = 7.8;
    }

    const startRowY = areaTop + 1.0;

    room.items.forEach((item, i) => {
      const topY = startRowY + i * rowStep;
      if (topY + chipH > footerY - 0.5) return;

      const sec = (item.section || '—').trim();
      const from = (item.regNoFrom || '—').trim();
      const to = (item.regNoTo || from).trim();
      const count = formatCountPadded(item.studentCount || item.questionPapersRequired || 0);
      const rangeStr = from === to ? from : `${from} to ${to}`;
      const countStr = `= ${count}`;

      const baselineY = topY + chipH / 2 + chipFont * 0.125;

      // Left: Compact Section Chip (#eef2ff fill, 0.6pt #c7d2fe border)
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(chipFont);
      const chipW = Math.max(8.2, doc.getTextWidth(sec) + 3.2);
      doc.setFillColor(...HEADER_TINT);
      doc.setDrawColor(...CHIP_BORDER);
      doc.setLineWidth(0.21); // 0.6pt
      doc.roundedRect(x + padX, topY, chipW, chipH, 1.0, 1.0, 'FD');

      doc.setTextColor(...INDIGO_BORDER);
      doc.text(sec, x + padX + chipW / 2, baselineY, { align: 'center' });

      // Right: Count (= 22, extra-bold #1e1b4b)
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(rowFont);
      doc.setTextColor(...TEXT_INDIGO);
      const countW = doc.getTextWidth(countStr);
      doc.text(countStr, x + cardWidth - padX, baselineY, { align: 'right' });

      // Middle: Roll-Number Range (bold #0f172a)
      const rangeX = x + padX + chipW + 2.6;
      const rangeMaxW = innerW - chipW - 2.6 - countW - 3.0;
      doc.setTextColor(...TEXT_DARK);
      drawFittedText(doc, rangeStr, rangeX, baselineY, rangeMaxW, rowFont, 7.2, 'bold');
    });

    // ================= FOOTER CONTENT =================
    const footerBaselineY = footerY + footerH / 2 + 1.9;

    // Right: Total = N (+40% enlarged: 16.8pt extra-bold #1e1b4b)
    const totalCount = room.totalQuestionPapers ?? room.totalStudents ?? 0;
    const totalStr = `Total = ${formatCountPadded(totalCount)}`;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(16.8);
    doc.setTextColor(...TEXT_INDIGO);
    const totalW = doc.getTextWidth(totalStr);
    doc.text(totalStr, x + cardWidth - padX, footerBaselineY, { align: 'right' });

    // Left: Date & Session Time (10pt semi-bold #475569)
    const dateMaxW = innerW - totalW - 3.5;
    doc.setTextColor(...TEXT_MUTED);
    drawFittedText(doc, metaLine, x + padX, footerBaselineY - 0.5, dateMaxW, 9.5, 6.8, 'bold');
  });
}
