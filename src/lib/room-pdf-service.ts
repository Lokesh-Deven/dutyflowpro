import jsPDF from 'jspdf';
import 'jspdf-autotable';
import { format } from 'date-fns';
import { Examination, SessionRoomAllocation, SignatoryInfo, SavedAllotment } from './types';
import { getPdfPalette, DEFAULT_PALETTE_ID, PaletteId } from './pdf-palette';
import { formatAppDateWithDay, formatTimingRange12Hour } from './date-utils';

export interface GenerateMasterRoomPdfOptions {
  examinations: Examination[];
  allotment: SavedAllotment;
  institutionName?: string;
  signatory?: SignatoryInfo;
  paletteId?: PaletteId;
}

interface GenerateRoomPdfOptions {
  examination: Examination;
  allocation: SessionRoomAllocation;
  institutionName?: string;
  examName?: string;
  signatory?: SignatoryInfo;
  paletteId?: PaletteId;
}

/**
 * 1. Generate Room Allocation PDF
 * Enhanced Royal Indigo & Warm Gold print-friendly format matching Room_Allocation_V1_Enhanced_Color.pdf.
 */
export async function generateRoomAllocationPdf({
  examination,
  allocation,
  institutionName = 'Institution Name',
  examName = 'Examination',
  signatory,
}: GenerateRoomPdfOptions): Promise<void> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  const pageWidth = doc.internal.pageSize.getWidth(); // 210 mm
  const pageHeight = doc.internal.pageSize.getHeight(); // 297 mm
  const leftMargin = 10;
  const rightMargin = 10;
  const topMargin = 9.5;
  const contentWidth = pageWidth - leftMargin - rightMargin; // 190 mm

  // Royal Indigo + Warm Gold Palette
  const INDIGO_DEEP: [number, number, number] = [39, 35, 99];     // #272363
  const INDIGO_DARK: [number, number, number] = [49, 46, 129];    // #312e81
  const INDIGO_ACCENT: [number, number, number] = [55, 48, 163];  // #3730a3
  const TEXT_DARK: [number, number, number] = [30, 27, 75];       // #1e1b4b
  const TEXT_MUTED: [number, number, number] = [75, 85, 99];      // #4b5563
  const GOLD_BAR: [number, number, number] = [245, 158, 11];      // #f59e0b
  const GOLD_TEXT: [number, number, number] = [254, 243, 199];    // #fef3c7
  const GOLD_RULE: [number, number, number] = [253, 230, 138];    // #fde68a
  const BORDER_LIGHT: [number, number, number] = [199, 210, 254]; // #c7d2fe
  const TH_FILL: [number, number, number] = [232, 236, 250];      // #e8ecfa
  const TH_DIVIDER: [number, number, number] = [165, 180, 252];   // #a5b4fc
  const ROW_ALT: [number, number, number] = [250, 251, 255];      // #fafbff

  // Helper: Draw centered bold Serif section heading flanked by thin #c7d2fe lines
  const drawSectionHeading = (title: string, y: number) => {
    doc.setFont('times', 'bold');
    doc.setFontSize(11.2);
    doc.setTextColor(...INDIGO_DEEP);
    const textW = doc.getTextWidth(title) + 8;
    const lineY = y - 1.1;
    doc.setDrawColor(...BORDER_LIGHT);
    doc.setLineWidth(0.28);
    doc.line(leftMargin, lineY, pageWidth / 2 - textW / 2, lineY);
    doc.line(pageWidth / 2 + textW / 2, lineY, pageWidth - rightMargin, lineY);
    doc.text(title, pageWidth / 2, y, { align: 'center', charSpace: 0.25 });
  };

  // ================= 1. ROYAL INDIGO HEADER BANNER WITH GOLD ACCENT =================
  const bannerY = topMargin;
  const bannerHeight = 25.5;
  const goldH = 1.13; // ~3.2pt

  // Rounded top corners (2.5mm) + square bottom edge
  doc.setFillColor(...INDIGO_DARK);
  doc.roundedRect(leftMargin, bannerY, contentWidth, bannerHeight, 2.5, 2.5, 'F');
  doc.rect(leftMargin, bannerY + bannerHeight - 4, contentWidth, 4, 'F');

  // Subtle layered sheen band approximating linear-gradient(135deg, #272363, #3730a3, #312e81)
  doc.setFillColor(...INDIGO_ACCENT);
  doc.rect(leftMargin + contentWidth * 0.25, bannerY, contentWidth * 0.5, bannerHeight - goldH, 'F');
  doc.setFillColor(...INDIGO_DARK);
  doc.roundedRect(leftMargin, bannerY, contentWidth, bannerHeight, 2.5, 2.5, 'F');
  doc.rect(leftMargin, bannerY + bannerHeight - 4, contentWidth, 4, 'F');

  // Warm gold bottom border (3.2pt solid #f59e0b)
  doc.setFillColor(...GOLD_BAR);
  doc.rect(leftMargin, bannerY + bannerHeight - goldH, contentWidth, goldH, 'F');

  // Line 1: College Name (Bold Serif, 16pt, #ffffff)
  doc.setFont('times', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(255, 255, 255);
  doc.text(institutionName.toUpperCase(), pageWidth / 2, bannerY + 8.0, {
    align: 'center',
    charSpace: 0.28,
  });

  // Line 2: Exam / Session Subtitle (Serif, 10.6pt, #e0e7ff)
  doc.setFont('times', 'normal');
  doc.setFontSize(10.6);
  doc.setTextColor(224, 231, 255);
  doc.text(examName, pageWidth / 2, bannerY + 13.6, { align: 'center' });

  // Line 3: EXAMINATION DUTY ROOM ALLOCATION framed by gold hairline rules
  const bannerTitle = 'EXAMINATION DUTY ROOM ALLOCATION';
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(...GOLD_TEXT);
  const btW = doc.getTextWidth(bannerTitle) + 13; // ~6.5mm padding left & right
  const ruleTopY = bannerY + 16.0;
  const ruleBotY = bannerY + 21.6;
  doc.setDrawColor(...GOLD_RULE);
  doc.setLineWidth(0.26); // 0.75pt
  doc.line(pageWidth / 2 - btW / 2, ruleTopY, pageWidth / 2 + btW / 2, ruleTopY);
  doc.line(pageWidth / 2 - btW / 2, ruleBotY, pageWidth / 2 + btW / 2, ruleBotY);
  doc.text(bannerTitle, pageWidth / 2, ruleTopY + 4.1, { align: 'center', charSpace: 0.35 });

  // ================= 2. TINTED METADATA STRIP =================
  const metaY = bannerY + bannerHeight + 3.8;
  const metaHeight = 16.5;
  const metaPadX = 3.8;
  const metaLeft = leftMargin + metaPadX + 1.2;
  const metaRight = pageWidth - rightMargin - metaPadX;

  doc.setFillColor(245, 247, 255); // #f5f7ff
  doc.setDrawColor(...BORDER_LIGHT);
  doc.setLineWidth(0.30); // 0.85pt
  doc.roundedRect(leftMargin, metaY, contentWidth, metaHeight, 1.5, 1.5, 'FD');

  // 3.5pt solid #3730a3 left accent bar
  doc.setFillColor(...INDIGO_ACCENT);
  doc.rect(leftMargin, metaY, 1.23, metaHeight, 'F');

  // Horizontal divider separating Row 1 and Row 2 (0.6pt solid #dbeafe)
  doc.setDrawColor(219, 234, 254);
  doc.setLineWidth(0.21);
  doc.line(leftMargin + 1.5, metaY + metaHeight / 2, pageWidth - rightMargin - 1.5, metaY + metaHeight / 2);

  const formattedDate = formatAppDateWithDay(examination.date, 'Examination Date');
  const formattedTimings = formatTimingRange12Hour(examination.startTime, examination.endTime);
  const allocSummary = `${allocation.invigilatorDuties.length} Rooms  |  ${allocation.relieverDuties.length} Relievers`;

  // Row 1: Date (left) | Timings (right)
  const r1Y = metaY + 5.7;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...INDIGO_DARK);
  doc.text('Date: ', metaLeft, r1Y);
  const dateLW = doc.getTextWidth('Date: ');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.6);
  doc.setTextColor(...TEXT_DARK);
  doc.text(formattedDate, metaLeft + dateLW, r1Y);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.6);
  const timVW = doc.getTextWidth(formattedTimings);
  doc.setTextColor(...TEXT_DARK);
  doc.text(formattedTimings, metaRight, r1Y, { align: 'right' });
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...INDIGO_DARK);
  doc.text('Timings: ', metaRight - timVW, r1Y, { align: 'right' });

  // Row 2: Subject (left) | Allocation (right)
  const r2Y = metaY + 13.5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...INDIGO_DARK);
  doc.text('Subject: ', metaLeft, r2Y);
  const subjLW = doc.getTextWidth('Subject: ');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.6);
  doc.setTextColor(...TEXT_DARK);
  doc.text(examination.subject || '', metaLeft + subjLW, r2Y);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.6);
  const allocVW = doc.getTextWidth(allocSummary);
  doc.setTextColor(...TEXT_DARK);
  doc.text(allocSummary, metaRight, r2Y, { align: 'right' });
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...INDIGO_DARK);
  doc.text('Allocation: ', metaRight - allocVW, r2Y, { align: 'right' });

  // Exact column widths for vertical Signature alignment across both tables
  const invW0 = contentWidth * 0.065; // Sl No
  const invW1 = contentWidth * 0.205; // Room No
  const invW2 = contentWidth * 0.275; // Invigilator Name
  const invW3 = contentWidth * 0.255; // Designation
  const invW4 = contentWidth * 0.200; // Signature

  const relW0 = contentWidth * 0.065; // Sl No
  const relW1 = contentWidth * 0.185; // Reliever Name
  const relW2 = contentWidth * 0.255; // Designation
  const relW3 = contentWidth * 0.295; // Assigned Room Nos
  const relW4 = contentWidth * 0.200; // Signature

  // Shared print-friendly outer border & header rule hook
  const drawTableOuterAndHeaderRules = (startY: number, endY: number, headerH: number) => {
    doc.setDrawColor(...INDIGO_DARK);
    doc.setLineWidth(0.49); // 1.4pt bottom border under header
    doc.line(leftMargin, startY + headerH, leftMargin + contentWidth, startY + headerH);
    doc.setLineWidth(0.35); // 1pt outer table border
    doc.rect(leftMargin, startY, contentWidth, endY - startY, 'S');
  };

  // ================= 3. INVIGILATORS' DUTY TABLE =================
  let currentY = metaY + metaHeight + 7.2;
  drawSectionHeading("INVIGILATORS' DUTY", currentY);
  currentY += 2.6;

  const invigilatorRows = allocation.invigilatorDuties.map((duty, idx) => [
    (idx + 1).toString(),
    duty.room,
    duty.invigilatorName,
    duty.designation || '',
    '', // Signature write-in cell
  ]);

  const invStartY = currentY;
  const invPadY = allocation.invigilatorDuties.length > 14 ? 1.8 : 2.3;

  (doc as any).autoTable({
    startY: currentY,
    head: [['Sl No', 'Room No', 'Invigilator Name', 'Designation', 'Signature']],
    body: invigilatorRows,
    theme: 'grid',
    headStyles: {
      fillColor: TH_FILL,
      textColor: TEXT_DARK,
      fontSize: 10,
      fontStyle: 'bold',
      halign: 'center',
      valign: 'middle',
      lineColor: TH_DIVIDER,
      lineWidth: 0.26, // 0.75pt
      cellPadding: { top: 2.3, right: 1.5, bottom: 2.3, left: 1.5 },
    },
    bodyStyles: {
      fillColor: [255, 255, 255],
      fontSize: 10.6,
      textColor: TEXT_DARK,
      valign: 'middle',
      lineColor: [148, 163, 184], // #94a3b8
      lineWidth: 0.26,
      cellPadding: { top: invPadY, right: 2.0, bottom: invPadY, left: 2.0 },
    },
    alternateRowStyles: {
      fillColor: ROW_ALT,
    },
    columnStyles: {
      0: { cellWidth: invW0, halign: 'center' },
      1: { cellWidth: invW1, halign: 'center', fontStyle: 'bold', fontSize: 11, textColor: INDIGO_DEEP },
      2: { cellWidth: invW2, halign: 'left', fontStyle: 'bold' },
      3: { cellWidth: invW3, halign: 'left' },
      4: { cellWidth: invW4, halign: 'center' },
    },
    margin: { left: leftMargin, right: rightMargin },
    tableWidth: contentWidth,
    didParseCell: (hookData: any) => {
      if (hookData.section === 'body') {
        hookData.cell.styles.lineColor = [148, 163, 184];
      }
    },
  });

  const invFinalY = (doc as any).lastAutoTable.finalY;
  if ((doc as any).lastAutoTable.startPageNumber === (doc as any).lastAutoTable.pageNumber) {
    drawTableOuterAndHeaderRules(invStartY, invFinalY, 8.8);
  }

  currentY = invFinalY + 7.5;

  // Check if Relievers' Duty table fits cleanly on current page
  if (currentY + 42 > pageHeight - 18) {
    doc.addPage();
    currentY = 16;
  }

  // ================= 4. RELIEVERS' DUTY TABLE =================
  drawSectionHeading("RELIEVERS' DUTY", currentY);
  currentY += 2.6;

  const relieverRows = allocation.relieverDuties.map((duty, idx) => [
    (idx + 1).toString(),
    duty.relieverName,
    duty.designation || '',
    duty.rooms.join(', '),
    '', // Signature write-in cell
  ]);

  const relStartY = currentY;
  const relPadY = allocation.relieverDuties.length > 5 ? 1.8 : 2.3;

  (doc as any).autoTable({
    startY: currentY,
    head: [['Sl No', 'Reliever Name', 'Designation', 'Assigned Room Nos', 'Signature']],
    body: relieverRows,
    theme: 'grid',
    headStyles: {
      fillColor: TH_FILL,
      textColor: TEXT_DARK,
      fontSize: 10,
      fontStyle: 'bold',
      halign: 'center',
      valign: 'middle',
      lineColor: TH_DIVIDER,
      lineWidth: 0.26,
      cellPadding: { top: 2.3, right: 1.5, bottom: 2.3, left: 1.5 },
    },
    bodyStyles: {
      fillColor: [255, 255, 255],
      fontSize: 10.6,
      textColor: TEXT_DARK,
      valign: 'middle',
      lineColor: [148, 163, 184],
      lineWidth: 0.26,
      cellPadding: { top: relPadY, right: 2.0, bottom: relPadY, left: 2.0 },
    },
    alternateRowStyles: {
      fillColor: ROW_ALT,
    },
    columnStyles: {
      0: { cellWidth: relW0, halign: 'center' },
      1: { cellWidth: relW1, halign: 'left', fontStyle: 'bold', textColor: INDIGO_DEEP },
      2: { cellWidth: relW2, halign: 'left' },
      3: { cellWidth: relW3, halign: 'left', fontSize: 10.2 },
      4: { cellWidth: relW4, halign: 'center' },
    },
    margin: { left: leftMargin, right: rightMargin },
    tableWidth: contentWidth,
  });

  const relFinalY = (doc as any).lastAutoTable.finalY;
  if ((doc as any).lastAutoTable.startPageNumber === (doc as any).lastAutoTable.pageNumber) {
    drawTableOuterAndHeaderRules(relStartY, relFinalY, 8.8);
  }

  currentY = relFinalY + 12;

  // ================= 5. PRINCIPAL SIGNATURE BLOCK =================
  if (currentY + 18 > pageHeight - 9.5) {
    doc.addPage();
    currentY = 22;
  }

  const sigName = signatory?.name || 'Chief Superintendent';
  const sigDesig = signatory?.designation || 'Principal';
  const sigBlockW = 54;
  const sigRightX = pageWidth - rightMargin;
  const sigCenterX = sigRightX - sigBlockW / 2;

  doc.setDrawColor(...INDIGO_DEEP);
  doc.setLineWidth(0.35); // 1pt
  doc.line(sigRightX - sigBlockW, currentY, sigRightX, currentY);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.8);
  doc.setTextColor(...TEXT_DARK);
  doc.text(sigName, sigCenterX, currentY + 4.8, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.8);
  doc.setTextColor(...TEXT_MUTED);
  doc.text(sigDesig, sigCenterX, currentY + 9.0, { align: 'center' });

  const safeSubject = examination.subject.replace(/[^a-zA-Z0-9_-]/g, '_');
  doc.save(`Room_Allocation_${safeSubject}.pdf`);
}

/**
 * 2. Generate Master Room Allocations PDF
 * One single consolidated PDF containing all room allocations across all examination sessions.
 */
export async function generateMasterRoomAllocationsPdf({
  examinations,
  allotment,
  institutionName = 'Institution Name',
  signatory,
  paletteId = DEFAULT_PALETTE_ID,
}: GenerateMasterRoomPdfOptions): Promise<void> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const palette = getPdfPalette(paletteId);

  const pageWidth = doc.internal.pageSize.getWidth(); // 210 mm
  const pageHeight = doc.internal.pageSize.getHeight(); // 297 mm
  const leftMargin = 14;
  const rightMargin = 14;
  const contentWidth = pageWidth - leftMargin - rightMargin; // 182 mm

  const sortedExams = [...examinations].sort((a, b) => {
    const dateA = new Date(a.date).getTime();
    const dateB = new Date(b.date).getTime();
    if (dateA !== dateB) return dateA - dateB;
    return a.startTime.localeCompare(b.startTime);
  });

  const roomAllocations = allotment.roomAllocations || {};

  sortedExams.forEach((exam, sessionIdx) => {
    if (sessionIdx > 0) {
      doc.addPage();
    }

    const allocation = roomAllocations[exam.id];
    const examTitle = exam.examName || allotment.name || 'Examination';

    // Header Banner
    const bannerY = 12;
    const bannerHeight = 25;
    const stripeHeight = 1.4;

    doc.setFillColor(palette.rgb.primary[0], palette.rgb.primary[1], palette.rgb.primary[2]);
    doc.rect(leftMargin, bannerY, contentWidth, bannerHeight, 'F');

    doc.setFillColor(palette.rgb.stripe[0], palette.rgb.stripe[1], palette.rgb.stripe[2]);
    doc.rect(leftMargin, bannerY + bannerHeight - stripeHeight, contentWidth, stripeHeight, 'F');

    let textY = bannerY + 7;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.setTextColor(255, 255, 255);
    doc.text(institutionName.toUpperCase(), pageWidth / 2, textY, { align: 'center' });

    textY += 5.5;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(230, 235, 245);
    doc.text(examTitle, pageWidth / 2, textY, { align: 'center' });

    textY += 6;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(255, 255, 255);
    doc.text("MASTER ROOM ALLOCATION", pageWidth / 2, textY, { align: 'center' });

    // Metadata Box
    const metaY = bannerY + bannerHeight + 4;
    const metaHeight = 16;
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(leftMargin, metaY, contentWidth, metaHeight, 1.5, 1.5, 'FD');

    const formattedDate = formatAppDateWithDay(exam.date, 'Examination Date');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(51, 65, 85);

    doc.text("Date:", leftMargin + 4, metaY + 6);
    doc.setFont('helvetica', 'normal');
    doc.text(formattedDate, leftMargin + 14, metaY + 6);

    doc.setFont('helvetica', 'bold');
    doc.text("Timings:", leftMargin + 100, metaY + 6);
    doc.setFont('helvetica', 'normal');
    doc.text(formatTimingRange12Hour(exam.startTime, exam.endTime), leftMargin + 115, metaY + 6);

    doc.setFont('helvetica', 'bold');
    doc.text("Subject:", leftMargin + 4, metaY + 12);
    doc.setFont('helvetica', 'normal');
    doc.text(exam.subject, leftMargin + 18, metaY + 12);

    doc.setFont('helvetica', 'bold');
    doc.text("Status:", leftMargin + 100, metaY + 12);
    doc.setFont('helvetica', 'normal');
    const statusText = allocation?.status === 'Locked'
      ? 'Locked'
      : allocation?.status === 'Generated'
      ? 'Generated'
      : 'Pending Allocation';
    doc.text(statusText, leftMargin + 113, metaY + 12);

    let currentY = metaY + metaHeight + 6;

    if (!allocation || allocation.status === 'Pending' || allocation.invigilatorDuties.length === 0) {
      // Pending notice
      doc.setFillColor(254, 242, 242);
      doc.setDrawColor(254, 202, 202);
      doc.roundedRect(leftMargin, currentY, contentWidth, 24, 2, 2, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(185, 28, 28);
      doc.text("Room Allocation Pending for this Session", leftMargin + 8, currentY + 10);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(127, 29, 29);
      doc.text(`Required Invigilators: ${exam.rooms || 0}  |  Required Relievers: ${exam.relievers || 0}`, leftMargin + 8, currentY + 16);
      currentY += 32;
    } else {
      // 1. Invigilators Table
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10.5);
      doc.setTextColor(30, 41, 59);
      doc.text(`INVIGILATORS' DUTY (${allocation.invigilatorDuties.length} Rooms)`, pageWidth / 2, currentY, { align: 'center' });

      currentY += 2.5;

      const invigilatorRows = allocation.invigilatorDuties.map((duty, idx) => [
        (idx + 1).toString(),
        duty.room,
        duty.invigilatorName,
        duty.designation || '',
        '',
      ]);

      (doc as any).autoTable({
        startY: currentY,
        head: [['Sl No', 'Room No', 'Invigilator Name', 'Designation', 'Signature']],
        body: invigilatorRows,
        theme: 'grid',
        headStyles: {
          fillColor: [palette.rgb.primary[0], palette.rgb.primary[1], palette.rgb.primary[2]],
          textColor: [255, 255, 255],
          fontSize: 8.5,
          fontStyle: 'bold',
          halign: 'center',
          valign: 'middle',
        },
        bodyStyles: {
          fontSize: 8.5,
          textColor: [30, 41, 59],
          valign: 'middle',
          minCellHeight: 8.5,
        },
        columnStyles: {
          0: { cellWidth: 16, halign: 'center' },
          1: { cellWidth: 26, halign: 'center', fontStyle: 'bold' },
          2: { cellWidth: 62, halign: 'left' },
          3: { cellWidth: 42, halign: 'left' },
          4: { cellWidth: 36, halign: 'center' },
        },
        margin: { left: leftMargin, right: rightMargin },
      });

      currentY = (doc as any).lastAutoTable.finalY + 8;

      if (currentY + 45 > pageHeight) {
        doc.addPage();
        currentY = 16;
      }

      // 2. Relievers Table
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10.5);
      doc.setTextColor(30, 41, 59);
      doc.text(`RELIEVERS' DUTY (${allocation.relieverDuties.length} Relievers)`, pageWidth / 2, currentY, { align: 'center' });

      currentY += 2.5;

      const relieverRows = allocation.relieverDuties.map((duty, idx) => [
        (idx + 1).toString(),
        duty.relieverName,
        duty.designation || '',
        duty.rooms.join(', '),
        '',
      ]);

      (doc as any).autoTable({
        startY: currentY,
        head: [['Sl No', 'Reliever Name', 'Designation', 'Assigned Room Nos', 'Signature']],
        body: relieverRows,
        theme: 'grid',
        headStyles: {
          fillColor: [79, 70, 229],
          textColor: [255, 255, 255],
          fontSize: 8.5,
          fontStyle: 'bold',
          halign: 'center',
          valign: 'middle',
        },
        bodyStyles: {
          fontSize: 8.5,
          textColor: [30, 41, 59],
          valign: 'middle',
          minCellHeight: 8.5,
        },
        columnStyles: {
          0: { cellWidth: 16, halign: 'center' },
          1: { cellWidth: 50, halign: 'left', fontStyle: 'bold' },
          2: { cellWidth: 40, halign: 'left' },
          3: { cellWidth: 46, halign: 'left' },
          4: { cellWidth: 30, halign: 'center' },
        },
        margin: { left: leftMargin, right: rightMargin },
      });

      currentY = (doc as any).lastAutoTable.finalY + 12;
    }

    // Signatory
    if (currentY + 22 > pageHeight) {
      doc.addPage();
      currentY = 20;
    }

    const sigName = signatory?.name || 'Chief Superintendent';
    const sigDesig = signatory?.designation || 'Principal / Examination In-Charge';

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(51, 65, 85);
    doc.text(sigName, pageWidth - rightMargin - 4, currentY + 10, { align: 'right' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.text(sigDesig, pageWidth - rightMargin - 4, currentY + 14, { align: 'right' });
  });

  // Page Numbers
  const totalPages = (doc.internal as any).getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text(
      `${allotment.name ? `${allotment.name} • ` : ''}Page ${i} of ${totalPages}`,
      leftMargin,
      pageHeight - 6
    );
  }

  const safeName = allotment.name.replace(/[^a-zA-Z0-9_-]/g, '_');
  doc.save(`Master_Room_Allocations_${safeName}.pdf`);
}

/**
 * 3. Generate Reliever's Duty Slips PDF
 * Print-friendly Classic Academic (Monochrome) layout — exactly 2 slips per A4 portrait page.
 */
export async function generateRelieverDutySlipsPdf({
  examination,
  allocation,
  institutionName = 'Institution Name',
  examName = 'Examination',
}: GenerateRoomPdfOptions): Promise<void> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  const pageWidth = doc.internal.pageSize.getWidth(); // 210 mm
  const leftMargin = 12;
  const rightMargin = 12;
  const contentWidth = pageWidth - leftMargin - rightMargin; // 186 mm

  const relievers = allocation.relieverDuties;
  if (relievers.length === 0) {
    throw new Error("No relievers found in this allocation.");
  }

  // Create room to regular invigilator map
  const roomToInvigilatorMap: Record<string, string> = {};
  allocation.invigilatorDuties.forEach((d) => {
    roomToInvigilatorMap[d.room] = d.invigilatorName;
  });

  const formattedDate = formatAppDateWithDay(examination.date, 'Examination Date');
  const formattedTimings = formatTimingRange12Hour(examination.startTime, examination.endTime);

  // Fixed A4 layout: 10mm top margin, 131mm slip 1, 11mm cut guide, 131mm slip 2
  const slipHeight = 131;
  const slipPositions = [
    { startY: 10 },   // Top slip (10 -> 141mm)
    { startY: 152 },  // Bottom slip (152 -> 283mm)
  ];
  const padX = 6.5;
  const padY = 4.5;
  const innerLeft = leftMargin + padX;
  const innerRight = pageWidth - rightMargin - padX;
  const innerWidth = contentWidth - padX * 2; // 173 mm

  // Exact column widths: 9% | 23% | 28% | 20% | 20%
  const colW0 = innerWidth * 0.09;
  const colW1 = innerWidth * 0.23;
  const colW2 = innerWidth * 0.28;
  const colW3 = innerWidth * 0.20;
  const colW4 = innerWidth * 0.20;

  // Small crisp vector scissor icon for the cut guide
  const drawScissorIcon = (cx: number, cy: number) => {
    doc.setDrawColor(75, 85, 99); // #4b5563
    doc.setLineWidth(0.28);
    // Two handle rings
    doc.circle(cx - 1.3, cy - 0.85, 0.55, 'S');
    doc.circle(cx - 1.3, cy + 0.85, 0.55, 'S');
    // Crossing blades
    doc.line(cx - 0.8, cy - 0.55, cx + 1.8, cy + 0.9);
    doc.line(cx - 0.8, cy + 0.55, cx + 1.8, cy - 0.9);
  };

  relievers.forEach((reliever, idx) => {
    const slotInPage = idx % 2;
    if (idx > 0 && slotInPage === 0) {
      doc.addPage();
    }

    const { startY } = slipPositions[slotInPage];

    // Pure white slip background + crisp 1.25pt (0.44mm) solid #1f2937 square border
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(31, 41, 55); // #1f2937
    doc.setLineWidth(0.44);
    doc.rect(leftMargin, startY, contentWidth, slipHeight, 'FD');

    // ================= MONOCHROME HEADER =================
    let cursorY = startY + padY + 4.2;

    // 1. College Name: Bold Serif, 14pt, #111827, subtle letter-spacing
    doc.setFont('times', 'bold');
    doc.setFontSize(14);
    doc.setTextColor(17, 24, 39); // #111827
    doc.text(institutionName.toUpperCase(), pageWidth / 2, cursorY, {
      align: 'center',
      charSpace: 0.2,
    });
    cursorY += 4.8;

    // 2. Exam / Session Subtitle: Serif, 10pt, #374151
    doc.setFont('times', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(55, 65, 81); // #374151
    doc.text(examName, pageWidth / 2, cursorY, { align: 'center' });
    cursorY += 3.0;

    // 3. RELIEVER'S DUTY SLIP Title framed by 0.75pt (0.26mm) solid #4b5563 top/bottom rules
    const titleText = "RELIEVER'S DUTY SLIP";
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(17, 24, 39); // #111827
    const titleW = doc.getTextWidth(titleText) + 11; // ~5.5mm padding left & right
    const titleRuleTopY = cursorY;
    const titleBaselineY = titleRuleTopY + 4.0;
    const titleRuleBotY = titleRuleTopY + 5.2;

    doc.setDrawColor(75, 85, 99); // #4b5563
    doc.setLineWidth(0.26);
    doc.line(pageWidth / 2 - titleW / 2, titleRuleTopY, pageWidth / 2 + titleW / 2, titleRuleTopY);
    doc.line(pageWidth / 2 - titleW / 2, titleRuleBotY, pageWidth / 2 + titleW / 2, titleRuleBotY);
    doc.text(titleText, pageWidth / 2, titleBaselineY, { align: 'center', charSpace: 0.25 });

    // Double bottom rule (2pt visual weight) separating header from metadata
    const headerDoubleY = titleRuleBotY + 2.4;
    doc.setDrawColor(31, 41, 55); // #1f2937
    doc.setLineWidth(0.32);
    doc.line(innerLeft, headerDoubleY, innerRight, headerDoubleY);
    doc.line(innerLeft, headerDoubleY + 0.85, innerRight, headerDoubleY + 0.85);

    // ================= METADATA SECTION (2-Row Layout) =================
    const metaRow1Y = headerDoubleY + 5.4;

    // Row 1: Reliever's Name (left, bold #111827) | Designation (right-aligned)
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(75, 85, 99); // #4b5563
    doc.text("Reliever's Name: ", innerLeft, metaRow1Y);
    const rnLabelW = doc.getTextWidth("Reliever's Name: ");
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.2);
    doc.setTextColor(17, 24, 39); // #111827
    doc.text(reliever.relieverName, innerLeft + rnLabelW, metaRow1Y);

    const desigVal = reliever.designation || 'Lecturer';
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10.2);
    const desigValW = doc.getTextWidth(desigVal);
    doc.setTextColor(17, 24, 39);
    doc.text(desigVal, innerRight, metaRow1Y, { align: 'right' });
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(75, 85, 99);
    doc.text('Designation: ', innerRight - desigValW, metaRow1Y, { align: 'right' });

    // Row 2: Date (left) | Timings (centered) | Subject (right-aligned, bold #111827)
    const metaRow2Y = metaRow1Y + 5.2;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(75, 85, 99);
    doc.text('Date: ', innerLeft, metaRow2Y);
    const dateLabelW = doc.getTextWidth('Date: ');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10.2);
    doc.setTextColor(17, 24, 39);
    doc.text(formattedDate, innerLeft + dateLabelW, metaRow2Y);

    // Centered Timings
    const timLabel = 'Timings: ';
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    const timLabelW = doc.getTextWidth(timLabel);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10.2);
    const timValW = doc.getTextWidth(formattedTimings);
    const timStartX = pageWidth / 2 - (timLabelW + timValW) / 2;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(75, 85, 99);
    doc.text(timLabel, timStartX, metaRow2Y);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10.2);
    doc.setTextColor(17, 24, 39);
    doc.text(formattedTimings, timStartX + timLabelW, metaRow2Y);

    // Right-aligned Subject (bold value)
    const subjVal = examination.subject || '';
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.2);
    const subjValW = doc.getTextWidth(subjVal);
    doc.setTextColor(17, 24, 39);
    doc.text(subjVal, innerRight, metaRow2Y, { align: 'right' });
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(75, 85, 99);
    doc.text('Subject: ', innerRight - subjValW, metaRow2Y, { align: 'right' });

    // Thin divider below metadata (0.75pt solid #d1d5db)
    const metaBottomY = metaRow2Y + 2.4;
    doc.setDrawColor(209, 213, 219); // #d1d5db
    doc.setLineWidth(0.26);
    doc.line(innerLeft, metaBottomY, innerRight, metaBottomY);

    // ================= DUTY TABLE =================
    const tableStartY = metaBottomY + 3.0;
    const roomRows = reliever.rooms.map((rm, rIdx) => [
      (rIdx + 1).toString(),
      rm,
      roomToInvigilatorMap[rm] || 'Invigilator',
      '', // Blank write-in Timings
      '', // Blank write-in Invigilator's Sign
    ]);

    // Scale vertical padding slightly only if a slip has 6+ rows so the footer stays anchored inside 131mm
    const rowVertPad = reliever.rooms.length >= 6 ? 1.5 : 2.2;

    (doc as any).autoTable({
      startY: tableStartY,
      head: [['Sl No', 'Room No', 'Name of the Invigilator', 'Timings', "Invigilator's Sign"]],
      body: roomRows,
      theme: 'grid',
      headStyles: {
        fillColor: [243, 244, 246], // #f3f4f6
        textColor: [17, 24, 39],    // #111827
        fontSize: 9.8,
        fontStyle: 'bold',
        halign: 'center',
        valign: 'middle',
        lineColor: [55, 65, 81],    // #374151
        lineWidth: 0.30,            // 0.85pt
        cellPadding: { top: 2.0, right: 1.5, bottom: 2.0, left: 1.5 },
      },
      bodyStyles: {
        fillColor: [255, 255, 255],
        fontSize: 10.2,
        textColor: [17, 24, 39],    // #111827
        valign: 'middle',
        lineColor: [107, 114, 128], // #6b7280
        lineWidth: 0.26,            // 0.75pt
        cellPadding: { top: rowVertPad, right: 2.0, bottom: rowVertPad, left: 2.0 },
      },
      columnStyles: {
        0: { cellWidth: colW0, halign: 'center' },
        1: { cellWidth: colW1, halign: 'center', fontStyle: 'bold' },
        2: { cellWidth: colW2, halign: 'left' },
        3: { cellWidth: colW3, halign: 'center' },
        4: { cellWidth: colW4, halign: 'center' },
      },
      margin: { left: innerLeft, right: rightMargin + padX },
      tableWidth: innerWidth,
      pageBreak: 'avoid',
    });

    // ================= FOOTER & SIGNATURE BLOCK (Anchored Inside Bottom Border) =================
    const slipBottomContentY = startY + slipHeight - padY; // 4.5mm above bottom border
    const sigSubY = slipBottomContentY - 0.5;
    const sigLabelY = sigSubY - 4.0;
    const sigLineY = sigLabelY - 3.6;

    // Left: Verified & Relieved as noted above (italic Serif, 9.8pt, #374151)
    doc.setFont('times', 'italic');
    doc.setFontSize(9.8);
    doc.setTextColor(55, 65, 81); // #374151
    doc.text('Verified & Relieved as noted above', innerLeft, sigLabelY);

    // Right: Centered signature block (min-width 50mm)
    const sigBlockW = 54;
    const sigCenterX = innerRight - sigBlockW / 2;
    doc.setDrawColor(55, 65, 81); // #374151
    doc.setLineWidth(0.30);       // 0.85pt
    doc.line(innerRight - sigBlockW, sigLineY, innerRight, sigLineY);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(17, 24, 39); // #111827
    doc.text('Signature of the Reliever', sigCenterX, sigLabelY, { align: 'center' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(55, 65, 81); // #374151
    doc.text(`(${reliever.relieverName})`, sigCenterX, sigSubY, { align: 'center' });

    // ================= 11mm CUT GUIDE BETWEEN SLIP 1 & SLIP 2 =================
    if (slotInPage === 0 && idx + 1 < relievers.length) {
      const cutLineY = 146.5; // midpoint between 141mm and 152mm
      doc.setDrawColor(107, 114, 128); // #6b7280
      doc.setLineWidth(0.35);          // 1pt
      doc.setLineDashPattern([2, 2], 0);
      doc.line(leftMargin, cutLineY, pageWidth - rightMargin, cutLineY);
      doc.setLineDashPattern([], 0);

      // Clean white mask centered on cut line for scissor icon + text
      const cutText = 'Cut along this line';
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      const cutTextW = doc.getTextWidth(cutText);
      const maskW = cutTextW + 10;
      doc.setFillColor(255, 255, 255);
      doc.rect(pageWidth / 2 - maskW / 2, cutLineY - 2.4, maskW, 4.8, 'F');

      drawScissorIcon(pageWidth / 2 - cutTextW / 2 - 2.4, cutLineY);
      doc.setTextColor(75, 85, 99); // #4b5563
      doc.text(cutText, pageWidth / 2 + 1.8, cutLineY + 1.1, { align: 'center' });
    }
  });

  const safeSubject = examination.subject.replace(/[^a-zA-Z0-9_-]/g, '_');
  doc.save(`Reliever_Duty_Slips_${safeSubject}.pdf`);
}
