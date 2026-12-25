import jsPDF from 'jspdf';
import 'jspdf-autotable';
import { QuestionPaperDistributionResult } from './question-paper-distribution-service';
import { getPdfPalette, DEFAULT_PALETTE_ID, PaletteId } from './pdf-palette';
import { SignatoryInfo } from './types';
import { formatAppDateWithDay, formatTimingRange12Hour } from './date-utils';

export interface GenerateQPDistributionPdfOptions {
  data: QuestionPaperDistributionResult;
  signatory?: SignatoryInfo;
  paletteId?: PaletteId;
}

export async function generateQuestionPaperDistributionPdf({
  data,
  signatory,
  paletteId = DEFAULT_PALETTE_ID,
}: GenerateQPDistributionPdfOptions): Promise<void> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  renderQuestionPaperDistributionOnDoc(doc, { data, signatory, paletteId });
  if (typeof (doc as any).putTotalPages === 'function') {
    (doc as any).putTotalPages('{total_pages_count_string}');
  }
  const safeFilename = `${data.examinationName.replace(/[^a-z0-9]/gi, '_')}_Question_Paper_Distribution.pdf`;
  doc.save(safeFilename);
}

/**
 * Compiles multiple sessions into a single unified PDF, inserting a fresh page break
 * before each subsequent session while preserving the exact single-session layout.
 */
export async function generateAllQuestionPaperDistributionsPdf({
  sessions,
  examinationName,
  signatory,
  paletteId = DEFAULT_PALETTE_ID,
}: {
  sessions: QuestionPaperDistributionResult[];
  examinationName?: string;
  signatory?: SignatoryInfo;
  paletteId?: PaletteId;
}): Promise<void> {
  const validSessions = (sessions || []).filter((s) => s && s.rooms && s.rooms.length > 0);
  if (validSessions.length === 0) {
    throw new Error('No allocated sessions found to export.');
  }

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  validSessions.forEach((sessionData, idx) => {
    if (idx > 0) doc.addPage();
    renderQuestionPaperDistributionOnDoc(doc, {
      data: sessionData,
      signatory,
      paletteId,
    });
  });

  if (typeof (doc as any).putTotalPages === 'function') {
    (doc as any).putTotalPages('{total_pages_count_string}');
  }

  const baseName = (examinationName || validSessions[0]?.examinationName || 'Examination').replace(/[^a-z0-9]/gi, '_');
  doc.save(`${baseName}_All_Sessions_Question_Paper_Distribution.pdf`);
}

function renderQuestionPaperDistributionOnDoc(
  doc: jsPDF,
  {
    data,
    signatory,
    paletteId = DEFAULT_PALETTE_ID,
  }: GenerateQPDistributionPdfOptions
): void {
  const palette = getPdfPalette(paletteId);

  const pageWidth = doc.internal.pageSize.getWidth(); // 210 mm
  const leftMargin = 12;
  const rightMargin = 12;
  const contentWidth = pageWidth - leftMargin - rightMargin; // 186 mm

  // Top Header Banner
  const bannerY = 10;
  const bannerHeight = 22;
  const stripeHeight = 1.4;

  doc.setFillColor(palette.rgb.primary[0], palette.rgb.primary[1], palette.rgb.primary[2]);
  doc.rect(leftMargin, bannerY, contentWidth, bannerHeight, 'F');

  doc.setFillColor(palette.rgb.stripe[0], palette.rgb.stripe[1], palette.rgb.stripe[2]);
  doc.rect(leftMargin, bannerY + bannerHeight - stripeHeight, contentWidth, stripeHeight, 'F');

  let textY = bannerY + 6.5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(255, 255, 255);
  doc.text((data.institutionName || 'INSTITUTION').toUpperCase(), pageWidth / 2, textY, { align: 'center' });

  textY += 5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(230, 235, 245);
  doc.text(
    `${data.examinationName || 'Examination'} • QUESTION PAPER DISTRIBUTION LIST`,
    pageWidth / 2,
    textY,
    { align: 'center' }
  );

  textY += 5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(255, 255, 255);
  const formattedDate = formatAppDateWithDay(data.date, data.date || '—');
  const formattedTime = formatTimingRange12Hour(data.startTime, data.endTime, '–');
  doc.text(
    `Date: ${formattedDate}${formattedTime ? `  |  Timings: ${formattedTime}` : ''}`,
    pageWidth / 2,
    textY,
    { align: 'center' }
  );

  // Distribution Summary Card
  const summaryY = bannerY + bannerHeight + 3.5;
  const summaryHeight = 19;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(leftMargin, summaryY, contentWidth, summaryHeight, 1.5, 1.5, 'FD');

  // Summary Metrics: Total Rooms | Total Students | Total Question Papers
  const colWidth = contentWidth / 3;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(100, 116, 139);

  doc.text('TOTAL EXAMINATION ROOMS', leftMargin + colWidth * 0.5, summaryY + 4.5, { align: 'center' });
  doc.text('TOTAL STUDENTS ALLOCATED', leftMargin + colWidth * 1.5, summaryY + 4.5, { align: 'center' });
  doc.text('TOTAL QUESTION PAPERS REQUIRED', leftMargin + colWidth * 2.5, summaryY + 4.5, { align: 'center' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(palette.rgb.primary[0], palette.rgb.primary[1], palette.rgb.primary[2]);
  doc.text(String(data.totalRooms), leftMargin + colWidth * 0.5, summaryY + 10.5, { align: 'center' });
  doc.text(String(data.totalStudents), leftMargin + colWidth * 1.5, summaryY + 10.5, { align: 'center' });

  doc.setTextColor(16, 185, 129); // Emerald
  doc.text(String(data.totalQuestionPapers), leftMargin + colWidth * 2.5, summaryY + 10.5, { align: 'center' });

  // Subject-wise Breakdown line in the summary
  const subjectBreakdownText = data.subjectRequirements
    .map((s) => `${s.subjectName}: ${s.totalQuestionPapers} papers`)
    .join('  •  ');
  const truncSubjects = subjectBreakdownText.length > 110 ? subjectBreakdownText.substring(0, 107) + '...' : subjectBreakdownText;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Subject Breakdown: ${truncSubjects}`,
    pageWidth / 2,
    summaryY + 16,
    { align: 'center' }
  );

  // Build Table Rows & track exact last row index of each room (for thick room-separator lines)
  const tableRows: any[] = [];
  const roomEndRowIndices = new Set<number>();

  data.rooms.forEach((room, roomIdx) => {
    const isMultiSubject = room.items.length > 1;

    room.items.forEach((item, index) => {
      const isFirstOfSubject =
        index === 0 || room.items[index - 1].subjectName !== item.subjectName;

      let subjectSpan = 1;
      if (isFirstOfSubject) {
        for (let i = index + 1; i < room.items.length; i++) {
          if (room.items[i].subjectName === item.subjectName) {
            subjectSpan++;
          } else {
            break;
          }
        }
      }

      const rowData: any[] = [];

      // Vertically merge ONLY the Room column cell across all rows of this room
      if (index === 0) {
        rowData.push({
          content: room.roomNo,
          rowSpan: room.items.length,
          styles: { halign: 'center', valign: 'middle', fontStyle: 'bold' },
        });
      }

      rowData.push(
        item.subjectName,
        item.section,
        item.regNoFrom,
        item.regNoTo,
        item.studentCount.toString(),
        item.questionPapersRequired.toString()
      );

      // Render total subject papers ONLY ONCE per subject within this room (row-spanned across its sections)
      if (isFirstOfSubject) {
        rowData.push({
          content: (item.roomSubjectTotalPapers ?? item.questionPapersRequired).toString(),
          rowSpan: subjectSpan,
          styles: { halign: 'center', valign: 'middle', fontStyle: 'bold' },
        });
      }

      tableRows.push(rowData);
    });

    // If multiple subjects/sections in this room, add a concise merged subtotal row
    if (isMultiSubject) {
      tableRows.push([
        {
          content: `${room.roomNo} Total: ${room.totalQuestionPapers} Question Papers`,
          colSpan: 8,
          styles: {
            fontStyle: 'bold',
            halign: 'right',
            valign: 'middle',
            fillColor: [241, 245, 249],
            textColor: [palette.rgb.primary[0], palette.rgb.primary[1], palette.rgb.primary[2]],
            fontSize: 11.0,
            cellPadding: { top: 2.0, right: 3.5, bottom: 2.0, left: 3.5 },
          },
        },
      ]);
    }

    // Mark the boundary strictly between different rooms (thick line after each room except the final room before Grand Total)
    if (roomIdx < data.rooms.length - 1) {
      roomEndRowIndices.add(tableRows.length - 1);
    }
  });

  // Grand Total Row
  tableRows.push([
    {
      content: `GRAND TOTAL: ${data.totalRooms} Rooms  |  ${data.totalStudents} Students  |  ${data.totalQuestionPapers} Question Papers Required`,
      colSpan: 8,
      styles: {
        fontStyle: 'bold',
        halign: 'center',
        fillColor: [palette.rgb.primary[0], palette.rgb.primary[1], palette.rgb.primary[2]],
        textColor: [255, 255, 255],
        fontSize: 12,
      },
    },
  ]);

  (doc as any).autoTable({
    startY: summaryY + summaryHeight + 3.5,
    showHead: 'everyPage',
    head: [
      [
        'Room',
        'Subject(s)',
        'Section',
        'Reg No. From',
        'Reg No. To',
        'Students',
        'Question Papers Required',
        'Total Subject Papers (Room)',
      ],
    ],
    body: tableRows,
    theme: 'grid',
    headStyles: {
      fillColor: [palette.rgb.primary[0], palette.rgb.primary[1], palette.rgb.primary[2]],
      textColor: [255, 255, 255],
      fontSize: 9.0,
      fontStyle: 'bold',
      halign: 'center',
      valign: 'middle',
      overflow: 'linebreak',
      cellPadding: { top: 2.2, right: 1.0, bottom: 2.2, left: 1.0 },
    },
    bodyStyles: {
      fontSize: 11.0,
      textColor: [30, 41, 59],
      valign: 'middle',
      overflow: 'linebreak',
      minCellHeight: 7.5,
      lineColor: [203, 213, 225],
      lineWidth: 0.18,
      cellPadding: { top: 2.0, right: 1.3, bottom: 2.0, left: 1.3 },
    },
    tableWidth: contentWidth,
    columnStyles: {
      0: { cellWidth: 20, halign: 'center', fontStyle: 'bold' },
      1: { cellWidth: 36, halign: 'left', fontStyle: 'bold' },
      2: { cellWidth: 16, halign: 'center' },
      3: { cellWidth: 24, halign: 'center' },
      4: { cellWidth: 24, halign: 'center' },
      5: { cellWidth: 18, halign: 'center', fontStyle: 'bold' },
      6: { cellWidth: 24, halign: 'center', fontStyle: 'bold' },
      7: { cellWidth: 24, halign: 'center', fontStyle: 'bold' },
    },
    margin: { left: leftMargin, right: rightMargin, bottom: 25 },
    didDrawCell: (dataHook: any) => {
      // Draw a thick solid black horizontal line strictly between different rooms
      if (dataHook.section === 'body' && roomEndRowIndices.has(dataHook.row.index)) {
        const cell = dataHook.cell;
        const bottomY = cell.y + cell.height;
        doc.setDrawColor(0, 0, 0);
        doc.setLineWidth(0.7); // ~2–2.5px solid black
        doc.line(cell.x, bottomY, cell.x + cell.width, bottomY);
      }
    },
    didDrawPage: (dataHook: any) => {
      // Footer page numbering
      const totalPagesExp = '{total_pages_count_string}';
      const str = `Page ${dataHook.pageNumber} of ${totalPagesExp}`;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(148, 163, 184);
      doc.text(
        `Generated by DutyFlow • Question Paper Distribution List • ${str}`,
        pageWidth / 2,
        doc.internal.pageSize.getHeight() - 8,
        { align: 'center' }
      );
    },
  });

  // Calculate position for signatory on final page
  const finalY = (doc as any).lastAutoTable.finalY + 12;
  const pageHeight = doc.internal.pageSize.getHeight();

  if (finalY + 22 > pageHeight) {
    doc.addPage();
  }

  const signY = (finalY + 22 > pageHeight) ? 35 : finalY;

  // Signatures: Center Superintendent & Chief Superintendent
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(51, 65, 85);

  // Left Signatory (Room Distribution Officer / Examination Clerk)
  doc.text('Examination In-Charge / Clerk', leftMargin + 8, signY);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.text('Signature & Verification Stamp', leftMargin + 8, signY + 4.5);

  // Right Signatory (Chief Superintendent / Principal)
  const rightSignX = pageWidth - rightMargin - 45;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text(signatory?.name || 'Chief Superintendent', rightSignX, signY);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.text(signatory?.designation || 'Controller of Examinations', rightSignX, signY + 4.5);
}
