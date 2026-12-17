import jsPDF from 'jspdf';
import 'jspdf-autotable';
import { ExaminationTimetable } from './examination-timetable-types';
import { SignatoryInfo } from './types';
import { formatDateToDDMMYYYY, normalizeTimetableRows } from './examination-timetable-service';
import { PaletteId } from './pdf-palette';

export interface GenerateTimetablePdfOptions {
  timetable: ExaminationTimetable;
  signatory?: SignatoryInfo;
  paletteId?: PaletteId;
}

export function buildExaminationTimetablePdfDoc({
  timetable,
  signatory,
}: GenerateTimetablePdfOptions): jsPDF {
  // A4 Landscape: 297mm width x 210mm height
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = 297;
  const pageHeight = 210;

  // Balanced Landscape Margins
  const leftMargin = 18;
  const rightMargin = 18;
  const topMargin = 16;
  const bottomMargin = 24;
  const contentWidth = pageWidth - leftMargin - rightMargin; // 261 mm

  // Exact Color Tokens matching the Timetable Preview Sheet
  const COLOR_NAVY_PRIMARY: [number, number, number] = [30, 42, 94];     // #1E2A5E (Institution Name & Table Super-Header)
  const COLOR_NAVY_CLASSES: [number, number, number] = [24, 35, 77];     // #18234D (Class 1, Class 2 Header)
  const COLOR_NAVY_TIMINGS: [number, number, number] = [36, 51, 112];    // #243370 (Start Time, End Time Header)
  const COLOR_SLATE_700: [number, number, number] = [51, 65, 85];        // #334155 (Exam Name & Cell Text)
  const COLOR_SLATE_900: [number, number, number] = [15, 23, 42];        // #0F172A (Date & Subject Bold Text)
  const COLOR_SLATE_500: [number, number, number] = [100, 116, 139];     // #64748B (Sl. No. Text)
  const COLOR_SLATE_400: [number, number, number] = [148, 163, 184];     // #94A3B8 (Header Grid Borders)
  const COLOR_SLATE_300: [number, number, number] = [203, 213, 225];     // #CBD5E1 (Cell Grid Borders)
  const COLOR_SLATE_100: [number, number, number] = [241, 245, 249];     // #F1F5F9 (TIMETABLE Badge Fill)
  const COLOR_WHITE: [number, number, number] = [255, 255, 255];
  const COLOR_HEADER_DIVIDER: [number, number, number] = [30, 41, 59];   // #1E293B

  // Two-color alternating palette per exam date: Pure White & Very Light Blue (#F4F8FD)
  const DAY_GROUP_FILLS: [number, number, number][] = [
    [255, 255, 255], // Pure White (#FFFFFF)
    [244, 248, 253], // Very Light Blue (#F4F8FD)
  ];

  // 1. Institution Name (Prominent & Uppercase)
  let currentY = topMargin + 3;
  const institution = (timetable.institutionName || 'NAME OF THE INSTITUTION').toUpperCase();

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(COLOR_NAVY_PRIMARY[0], COLOR_NAVY_PRIMARY[1], COLOR_NAVY_PRIMARY[2]);
  doc.text(institution, pageWidth / 2, currentY, { align: 'center' });

  // 2. Examination Name
  currentY += 6.5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.setTextColor(COLOR_SLATE_700[0], COLOR_SLATE_700[1], COLOR_SLATE_700[2]);
  doc.text(timetable.examinationName || 'NAME OF THE EXAMINATION', pageWidth / 2, currentY, { align: 'center' });

  // 3. Permanent Title: TIMETABLE Badge
  currentY += 6.5;
  const titleText = 'TIMETABLE';
  const badgeWidth = 38;
  const badgeHeight = 6.0;

  doc.setFillColor(COLOR_SLATE_100[0], COLOR_SLATE_100[1], COLOR_SLATE_100[2]);
  doc.setDrawColor(COLOR_SLATE_300[0], COLOR_SLATE_300[1], COLOR_SLATE_300[2]);
  doc.setLineWidth(0.3);
  doc.roundedRect((pageWidth - badgeWidth) / 2, currentY - 4.2, badgeWidth, badgeHeight, 1.2, 1.2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(COLOR_NAVY_PRIMARY[0], COLOR_NAVY_PRIMARY[1], COLOR_NAVY_PRIMARY[2]);
  doc.text(titleText, pageWidth / 2, currentY, { align: 'center' });

  // 4. Solid Header Divider Line
  currentY += 5.0;
  doc.setDrawColor(COLOR_HEADER_DIVIDER[0], COLOR_HEADER_DIVIDER[1], COLOR_HEADER_DIVIDER[2]);
  doc.setLineWidth(0.55);
  doc.line(leftMargin, currentY, pageWidth - rightMargin, currentY);

  currentY += 4.5;

  // 5. Build Dynamic Autotable Headers and Rows
  const classes = timetable.classes && timetable.classes.length > 0
    ? timetable.classes
    : [{ id: 'class-1', name: 'Class 1' }];

  const headRow0: any[] = [
    {
      content: 'Sl.',
      rowSpan: 2,
      styles: {
        halign: 'center',
        valign: 'middle',
        fillColor: COLOR_NAVY_PRIMARY,
        textColor: COLOR_WHITE,
        fontStyle: 'bold',
        lineColor: COLOR_SLATE_400,
        lineWidth: 0.25,
      },
    },
    {
      content: 'Date',
      rowSpan: 2,
      styles: {
        halign: 'center',
        valign: 'middle',
        fillColor: COLOR_NAVY_PRIMARY,
        textColor: COLOR_WHITE,
        fontStyle: 'bold',
        lineColor: COLOR_SLATE_400,
        lineWidth: 0.25,
      },
    },
    {
      content: 'Day',
      rowSpan: 2,
      styles: {
        halign: 'center',
        valign: 'middle',
        fillColor: COLOR_NAVY_PRIMARY,
        textColor: COLOR_WHITE,
        fontStyle: 'bold',
        lineColor: COLOR_SLATE_400,
        lineWidth: 0.25,
      },
    },
    {
      content: 'Class',
      rowSpan: 2,
      styles: {
        halign: 'center',
        valign: 'middle',
        fillColor: COLOR_NAVY_PRIMARY,
        textColor: COLOR_WHITE,
        fontStyle: 'bold',
        lineColor: COLOR_SLATE_400,
        lineWidth: 0.25,
      },
    },
  ];

  classes.forEach((c) => {
    headRow0.push({
      content: c.name,
      colSpan: 2,
      styles: {
        halign: 'center',
        valign: 'middle',
        fillColor: COLOR_NAVY_CLASSES,
        textColor: COLOR_WHITE,
        fontStyle: 'bold',
        lineColor: COLOR_SLATE_400,
        lineWidth: 0.25,
      },
    });
  });

  headRow0.push({
    content: 'Subject',
    rowSpan: 2,
    styles: {
      halign: 'left',
      valign: 'middle',
      fillColor: COLOR_NAVY_PRIMARY,
      textColor: COLOR_WHITE,
      fontStyle: 'bold',
      lineColor: COLOR_SLATE_400,
      lineWidth: 0.25,
    },
  });

  const headRow1: any[] = [];
  classes.forEach(() => {
    headRow1.push({
      content: 'Start',
      styles: {
        halign: 'center',
        valign: 'middle',
        fillColor: COLOR_NAVY_TIMINGS,
        textColor: [241, 245, 249],
        fontStyle: 'bold',
        lineColor: COLOR_SLATE_400,
        lineWidth: 0.25,
      },
    });
    headRow1.push({
      content: 'End',
      styles: {
        halign: 'center',
        valign: 'middle',
        fillColor: COLOR_NAVY_TIMINGS,
        textColor: [241, 245, 249],
        fontStyle: 'bold',
        lineColor: COLOR_SLATE_400,
        lineWidth: 0.25,
      },
    });
  });

  // Normalize rows to group multiple schedule slots under their unique Date & Day
  const normalizedRows = normalizeTimetableRows(timetable.rows || []);

  const bodyData: any[] = [];
  const rowDateIndexMap: number[] = [];

  normalizedRows.forEach((row, dateIndex) => {
    const slots = row.slots && row.slots.length > 0
      ? row.slots
      : [{ id: `${row.id}-s1`, course: row.course, subjects: row.subjects || [], timings: row.timings || {} }];
    const slotCount = slots.length;
    const displayDate = row.displayDate || formatDateToDDMMYYYY(row.date) || '—';
    const day = row.day || '—';

    const slot0 = slots[0];
    const course0Str = slot0.course ? slot0.course : '—';
    const subjects0Str = (slot0.subjects && slot0.subjects.length > 0)
      ? slot0.subjects.join(' / ')
      : '—';

    const firstRowCells: any[] = [
      {
        content: String(dateIndex + 1),
        rowSpan: slotCount,
        styles: { halign: 'center', valign: 'middle' },
      },
      {
        content: displayDate,
        rowSpan: slotCount,
        styles: { halign: 'center', valign: 'middle', fontStyle: 'bold' },
      },
      {
        content: day,
        rowSpan: slotCount,
        styles: { halign: 'center', valign: 'middle' },
      },
      course0Str,
    ];

    const hasExam0 = Boolean(slot0.subjects && slot0.subjects.length > 0);
    classes.forEach((c) => {
      const timing = slot0.timings ? slot0.timings[c.id] : undefined;
      const startVal = (!hasExam0 || !timing?.startTime || timing.startTime === '-' || timing.startTime === '—') ? '-' : timing.startTime;
      const endVal = (!hasExam0 || !timing?.endTime || timing.endTime === '-' || timing.endTime === '—') ? '-' : timing.endTime;
      firstRowCells.push(startVal);
      firstRowCells.push(endVal);
    });

    firstRowCells.push(subjects0Str);
    bodyData.push(firstRowCells);
    rowDateIndexMap.push(dateIndex);

    for (let sIdx = 1; sIdx < slotCount; sIdx++) {
      const slot = slots[sIdx];
      const courseStr = slot.course ? slot.course : '—';
      const subjectsStr = (slot.subjects && slot.subjects.length > 0)
        ? slot.subjects.join(' / ')
        : '—';

      const subRowCells: any[] = [courseStr];
      const hasExam = Boolean(slot.subjects && slot.subjects.length > 0);
      classes.forEach((c) => {
        const timing = slot.timings ? slot.timings[c.id] : undefined;
        const startVal = (!hasExam || !timing?.startTime || timing.startTime === '-' || timing.startTime === '—') ? '-' : timing.startTime;
        const endVal = (!hasExam || !timing?.endTime || timing.endTime === '-' || timing.endTime === '—') ? '-' : timing.endTime;
        subRowCells.push(startVal);
        subRowCells.push(endVal);
      });
      subRowCells.push(subjectsStr);
      bodyData.push(subRowCells);
      rowDateIndexMap.push(dateIndex);
    }
  });

  const totalSlotRows = Math.max(1, bodyData.length);
  const dynamicFontSize = totalSlotRows > 14 ? 9.5 : totalSlotRows > 9 ? 10 : 10.5;
  const dynamicCellPadding = totalSlotRows > 14 ? 1.9 : totalSlotRows > 9 ? 2.3 : 2.7;
  const estimatedRowHeight = totalSlotRows > 14 ? 7.2 : 8.5;

  // Well-proportioned A4 Landscape column widths (sum = 261 mm)
  const slNoWidth = 12;
  const dateWidth = 26;
  const dayWidth = 26;
  const courseWidth = 24;
  const classTimingPairWidth = Math.min(52, Math.max(40, (contentWidth - slNoWidth - dateWidth - dayWidth - courseWidth - 52) / Math.max(1, classes.length)));
  const totalClassesWidth = classTimingPairWidth * classes.length;
  const subjectWidth = Math.max(52, contentWidth - slNoWidth - dateWidth - dayWidth - courseWidth - totalClassesWidth);

  const columnStyles: Record<number, any> = {
    0: { cellWidth: slNoWidth, halign: 'center' },
    1: { cellWidth: dateWidth, halign: 'center' },
    2: { cellWidth: dayWidth, halign: 'center' },
    3: { cellWidth: courseWidth, halign: 'center' },
  };

  let colIdx = 4;
  classes.forEach(() => {
    columnStyles[colIdx] = { cellWidth: classTimingPairWidth / 2, halign: 'center' };
    columnStyles[colIdx + 1] = { cellWidth: classTimingPairWidth / 2, halign: 'center' };
    colIdx += 2;
  });

  columnStyles[colIdx] = { cellWidth: subjectWidth, halign: 'left' };

  const subjectColIndex = 4 + classes.length * 2;

  (doc as any).autoTable({
    startY: currentY,
    margin: { left: leftMargin, right: rightMargin, top: topMargin, bottom: bottomMargin },
    head: [headRow0, headRow1],
    body: bodyData,
    theme: 'grid',
    showHead: 'everyPage',
    rowPageBreak: 'avoid',
    columnStyles,
    headStyles: {
      font: 'helvetica',
      fontSize: 9.0,
      cellPadding: 2.2,
    },
    styles: {
      font: 'helvetica',
      fontSize: dynamicFontSize,
      cellPadding: dynamicCellPadding,
      minCellHeight: estimatedRowHeight,
      lineColor: COLOR_SLATE_300,
      lineWidth: 0.3,
      textColor: COLOR_SLATE_700,
      valign: 'middle',
    },
    didParseCell: (data: any) => {
      if (data.section === 'body') {
        const dIdx = rowDateIndexMap[data.row.index] ?? 0;
        const fill = DAY_GROUP_FILLS[dIdx % DAY_GROUP_FILLS.length];
        data.cell.styles.fillColor = fill;
        data.cell.styles.lineColor = COLOR_SLATE_300;
        data.cell.styles.lineWidth = 0.3;

        if (data.column.index === 0) {
          data.cell.styles.textColor = COLOR_SLATE_500;
          data.cell.styles.fontStyle = 'bold';
          data.cell.styles.halign = 'center';
        } else if (data.column.index === 1) {
          data.cell.styles.textColor = COLOR_SLATE_900;
          data.cell.styles.fontStyle = 'bold';
          data.cell.styles.halign = 'center';
        } else if (data.column.index === 2) {
          data.cell.styles.textColor = COLOR_SLATE_700;
          data.cell.styles.halign = 'center';
        } else if (data.column.index === 3) {
          data.cell.styles.textColor = COLOR_SLATE_900;
          data.cell.styles.fontStyle = 'bold';
          data.cell.styles.halign = 'center';
        } else if (data.column.index === subjectColIndex) {
          data.cell.styles.textColor = COLOR_SLATE_900;
          data.cell.styles.fontStyle = 'bold';
          data.cell.styles.halign = 'left';
        } else {
          data.cell.styles.textColor = COLOR_SLATE_700;
          data.cell.styles.halign = 'center';
        }
      }
    },
    didDrawCell: (data: any) => {
      // Draw a slightly stronger horizontal separator between distinct exam dates
      if (data.section === 'body') {
        const curDateIdx = rowDateIndexMap[data.row.index];
        const nextDateIdx = rowDateIndexMap[data.row.index + 1];
        if (nextDateIdx !== undefined && nextDateIdx !== curDateIdx) {
          doc.setDrawColor(148, 163, 184);
          doc.setLineWidth(0.5);
          const yBottom = data.cell.y + data.cell.height;
          doc.line(data.cell.x, yBottom, data.cell.x + data.cell.width, yBottom);
        }
      }
    },
    tableWidth: contentWidth,
  });

  currentY = ((doc as any).lastAutoTable?.finalY ?? currentY + 40);

  // 6. Authorised Signatory Section
  const signatoryX = pageWidth - rightMargin;
  let signatoryStartY = Math.max(currentY + 10, pageHeight - 28);
  if (signatoryStartY + 12 > pageHeight - 8) {
    doc.addPage();
    signatoryStartY = topMargin + 10;
  }

  // Right side Signatory Name / Title
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(COLOR_SLATE_900[0], COLOR_SLATE_900[1], COLOR_SLATE_900[2]);

  if (signatory?.name && signatory.name.trim().length > 0) {
    doc.text(signatory.name.trim(), signatoryX, signatoryStartY, { align: 'right' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(COLOR_SLATE_700[0], COLOR_SLATE_700[1], COLOR_SLATE_700[2]);
    doc.text(
      signatory.designation ? signatory.designation.trim() : 'Authorised Signatory',
      signatoryX,
      signatoryStartY + 4.8,
      { align: 'right' }
    );
  } else {
    doc.text('Authorised Signatory', signatoryX, signatoryStartY, { align: 'right' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(COLOR_SLATE_700[0], COLOR_SLATE_700[1], COLOR_SLATE_700[2]);
    doc.text(
      signatory?.designation ? `[${signatory.designation.trim()}]` : '[Principal / Controller of Examinations]',
      signatoryX,
      signatoryStartY + 4.8,
      { align: 'right' }
    );
  }

  // Return completed jsPDF instance
  return doc;
}

export async function generateExaminationTimetablePdf(options: GenerateTimetablePdfOptions): Promise<void> {
  const doc = buildExaminationTimetablePdfDoc(options);
  const safeFilename = `${(options.timetable.examinationName || 'Examination').replace(/[^a-zA-Z0-9_-]/g, '_')}_Timetable.pdf`;
  doc.save(safeFilename);
}

export function generateExaminationTimetablePdfBlob(options: GenerateTimetablePdfOptions): Blob {
  const doc = buildExaminationTimetablePdfDoc(options);
  return doc.output('blob');
}

export function generateExaminationTimetablePdfDataUrl(options: GenerateTimetablePdfOptions): string {
  const doc = buildExaminationTimetablePdfDoc(options);
  return doc.output('datauristring');
}
