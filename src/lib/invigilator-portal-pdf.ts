import jsPDF from 'jspdf';
import 'jspdf-autotable';
import { SavedAllotment } from './types';
import { InvigilatorDuty, InvigilatorSession } from './invigilator-portal-types';
import { getInvigilatorInitial } from './utils';
import { toISTDateString } from './invigilator-portal-service';

function formatDDMMYYYY(dateVal?: string | Date): string {
  const iso = toISTDateString(dateVal);
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) return `${m[3]}.${m[2]}.${m[1]}`;
  return typeof dateVal === 'string' ? dateVal : 'TBA';
}

function formatDayName(dateVal?: string | Date): string {
  const iso = toISTDateString(dateVal);
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return '';
  try {
    const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
    return dt.toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });
  } catch {
    return '';
  }
}

/**
 * Generates the Active Examination Master Allotment PDF (A4 Landscape).
 * Saved filename: "Master Allotment.pdf"
 */
export function generateMasterAllotmentPdfBlob(
  allotment: SavedAllotment,
  institutionName: string
): Blob {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 10;

  // Royal Indigo Banner
  doc.setFillColor(39, 35, 99);
  doc.roundedRect(margin, margin, pageWidth - margin * 2, 22, 2.5, 2.5, 'F');
  doc.setFillColor(245, 158, 11);
  doc.rect(margin, margin + 20.8, pageWidth - margin * 2, 1.2, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(255, 255, 255);
  doc.text(institutionName || 'DutyFlow Institution', pageWidth / 2, margin + 8, { align: 'center' });

  doc.setFontSize(10);
  doc.setTextColor(224, 231, 255);
  doc.text(
    `${allotment.name || 'Examination'}  •  MASTER ALLOTMENT`,
    pageWidth / 2,
    margin + 15.5,
    { align: 'center' }
  );

  const exams = [...(allotment.examinations || [])].sort((a, b) =>
    toISTDateString(a.date).localeCompare(toISTDateString(b.date))
  );
  const invigilators = allotment.invigilators || [];
  const assignments = allotment.assignments || {};

  // Build dynamic matrix columns
  const headRow = [
    '#',
    'Invigilator Name',
    ...exams.map((ex) => `${formatDDMMYYYY(ex.date)}\n${(ex.subject || 'Exam').slice(0, 14)}`),
    'Total',
  ];

  const bodyRows = invigilators.map((inv, idx) => {
    const assignedIds = Array.isArray(assignments[inv.id]) ? assignments[inv.id] : [];
    const assignedSet = new Set(assignedIds);

    const marks = exams.map((ex) => {
      if (assignedSet.has(ex.id)) {
        // Also display room number if assigned in roomAllocations
        const sess = allotment.roomAllocations?.[ex.id];
        const roomDuty = sess?.invigilatorDuties?.find(
          (d) =>
            (d.invigilatorId && inv.id && d.invigilatorId === inv.id) ||
            (d.invigilatorName && inv.name && d.invigilatorName.trim().toLowerCase() === inv.name.trim().toLowerCase())
        );
        if (roomDuty) {
          return String((roomDuty as any).roomNo ?? roomDuty.room ?? '✓');
        }
        const relDuty = sess?.relieverDuties?.find(
          (r) =>
            ((r as any).relieverId && inv.id && (r as any).relieverId === inv.id) ||
            ((r as any).relieverName && inv.name && String((r as any).relieverName).trim().toLowerCase() === inv.name.trim().toLowerCase())
        );
        if (relDuty) return 'REL';
        return '✓';
      }
      return '—';
    });

    return [idx + 1, inv.name || 'Invigilator', ...marks, assignedSet.size];
  });

  (doc as any).autoTable({
    head: [headRow],
    body: bodyRows,
    startY: margin + 26,
    margin: { left: margin, right: margin, bottom: 12 },
    theme: 'grid',
    styles: {
      fontSize: exams.length > 10 ? 6.5 : 7.5,
      cellPadding: 2,
      valign: 'middle',
      halign: 'center',
      textColor: [15, 23, 42],
      lineColor: [203, 213, 225],
      lineWidth: 0.2,
    },
    headStyles: {
      fillColor: [232, 236, 250],
      textColor: [39, 35, 99],
      fontStyle: 'bold',
      fontSize: exams.length > 10 ? 6 : 7,
      halign: 'center',
      valign: 'middle',
    },
    columnStyles: {
      0: { cellWidth: 8, halign: 'center', fontStyle: 'bold' },
      1: { cellWidth: 42, halign: 'left', fontStyle: 'bold' },
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    didDrawPage: (data: any) => {
      doc.setFontSize(7);
      doc.setTextColor(100, 116, 139);
      doc.text(
        `DutyFlow • Master Allotment • Page ${data.pageNumber}`,
        pageWidth / 2,
        doc.internal.pageSize.getHeight() - 5,
        { align: 'center' }
      );
    },
  });

  return doc.output('blob');
}

/**
 * Generates the logged-in Invigilator's Individual Duty Summary PDF (A4 Portrait).
 * Replicates the official Duty Allocation PDF layout (header banner, profile card,
 * monogram & ALLOTTED DUTIES rules, schedule table with circular badges & timing pills,
 * IMPORTANT INSTRUCTIONS 2-column card, Authorised Signatory, and footer bar).
 * Strictly filters to UPCOMING / ACTIVE examinations only (pure IST YYYY-MM-DD).
 * Saved filename: "Invigilator's Duty Summary.pdf"
 */
export function generateIndividualDutySummaryPdfBlob(params: {
  institutionName: string;
  examName: string;
  session: InvigilatorSession;
  duties: InvigilatorDuty[];
  instructions?: Array<{ id?: string; text: string; enabled?: boolean }>;
  signatory?: { name?: string; designation?: string } | null;
}): Blob {
  const { institutionName, examName, session, duties, instructions, signatory } = params;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const cardX = 12;
  const cardW = pageWidth - cardX * 2;

  // Filter strictly to UPCOMING / ACTIVE examinations (pure IST YYYY-MM-DD, no UTC drift)
  const todayISO = toISTDateString(new Date());
  const upcomingDuties = [...duties]
    .filter((d) => {
      const iso = toISTDateString(d.date);
      if (!iso) return true;
      return iso >= todayISO;
    })
    .sort((a, b) => {
      const dA = toISTDateString(a.date);
      const dB = toISTDateString(b.date);
      if (dA !== dB) return dA.localeCompare(dB);
      return (a.startTime || '').localeCompare(b.startTime || '');
    });

  // 1. Royal Indigo Header Banner with Warm Gold Accent
  const headerY = 12;
  const headerH = 42;
  doc.setFillColor(39, 35, 99);
  doc.roundedRect(cardX, headerY, cardW, headerH, 3.5, 3.5, 'F');
  doc.setFillColor(245, 158, 11);
  doc.rect(cardX, headerY + headerH - 1.8, cardW, 1.8, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(255, 255, 255);
  doc.text(institutionName || 'DutyFlow Institution', pageWidth / 2, headerY + 11.5, { align: 'center' });

  // Exam Pill Badge
  const examText = examName || 'Examination Duty Summary';
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  const examPillW = Math.min(cardW - 20, Math.max(60, doc.getTextWidth(examText) + 14));
  const examPillX = (pageWidth - examPillW) / 2;
  const examBadgeY = headerY + 17;
  doc.setFillColor(55, 48, 163);
  doc.setDrawColor(165, 180, 252);
  doc.setLineWidth(0.35);
  doc.roundedRect(examPillX, examBadgeY, examPillW, 6, 2, 2, 'FD');
  doc.setTextColor(224, 231, 255);
  doc.text(examText, pageWidth / 2, examBadgeY + 4.2, { align: 'center' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(255, 255, 255);
  doc.text("INVIGILATOR'S DUTY SUMMARY", pageWidth / 2, headerY + 33.5, { align: 'center' });

  // 2. Faculty Profile Card
  const profCardY = headerY + headerH + 6;
  const profCardH = 27;

  doc.setFillColor(248, 250, 255);
  doc.setDrawColor(199, 210, 254);
  doc.setLineWidth(0.4);
  doc.roundedRect(cardX, profCardY, cardW, profCardH, 4, 4, 'FD');

  // Left Accent Bar
  doc.setFillColor(79, 70, 229);
  doc.roundedRect(cardX, profCardY, 4, profCardH, 1.8, 1.8, 'F');

  // Circular Avatar Badge (diameter 17mm, monogram 25pt strictly centered at avatarY + 0.4)
  const avatarX = cardX + 17;
  const avatarY = profCardY + profCardH / 2;
  doc.setFillColor(55, 48, 163);
  doc.circle(avatarX, avatarY, 8.5, 'F');

  const initial = getInvigilatorInitial(session.name);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(25);
  doc.setTextColor(255, 255, 255);
  doc.text(initial, avatarX, avatarY + 0.4, { align: 'center', baseline: 'middle' });

  // Invigilator Name, Designation, Contact
  const infoX = cardX + 31;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(15, 23, 42);
  doc.text(session.name || 'Invigilator', infoX, profCardY + 8);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(55, 48, 163);
  doc.text(session.designation || 'Faculty Invigilator', infoX, profCardY + 14.5);

  const phoneVal = session.mobile ? `Phone: ${session.mobile}` : 'Phone: —';
  const emailVal = session.email ? `Email: ${session.email}` : 'Email: —';
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(`${phoneVal}    •    ${emailVal}`, infoX, profCardY + 21.5);

  // Right Stat Box: "ALLOTTED DUTIES" (exact rule sizing & centering)
  const statW = 42;
  const statH = 20;
  const statX = cardX + cardW - statW - 4;
  const statY = profCardY + (profCardH - statH) / 2;

  doc.setFillColor(238, 242, 255);
  doc.setDrawColor(165, 180, 252);
  doc.setLineWidth(0.4);
  doc.roundedRect(statX, statY, statW, statH, 3, 3, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.5);
  doc.setTextColor(55, 48, 163);
  doc.text('ALLOTTED DUTIES', statX + statW / 2, statY + 4.6, { align: 'center' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(25);
  doc.setTextColor(30, 27, 75);
  doc.text(String(upcomingDuties.length), statX + statW / 2, statY + 10.0, {
    align: 'center',
    baseline: 'middle',
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6);
  doc.setTextColor(100, 116, 139);
  doc.text('Sessions Assigned', statX + statW / 2, statY + 16.8, { align: 'center' });

  // 3. Allotment Schedule Table (matching official PDF with circular # badge & timing pill)
  const schedY = profCardY + profCardH + 6;
  const bannerH = 7.5;
  doc.setFillColor(55, 48, 163);
  doc.roundedRect(cardX, schedY, cardW, bannerH, 2.5, 2.5, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(255, 255, 255);
  doc.text('ALLOTMENT SCHEDULE', cardX + cardW / 2, schedY + bannerH / 2, {
    align: 'center',
    baseline: 'middle',
  });

  const tableBody = upcomingDuties.map((d, idx) => [
    idx + 1,
    formatDDMMYYYY(d.date),
    d.dayOfWeek || formatDayName(d.date),
    d.subjectName || 'Subject',
    d.sessionTime || `${d.startTime} – ${d.endTime}`,
  ]);

  const hasRows = tableBody.length > 0;
  (doc as any).autoTable({
    head: [['#', 'Date', 'Day', 'Subject / Paper', 'Timings']],
    body: hasRows ? tableBody : [['—', '—', '—', 'No upcoming duties allotted', '—']],
    startY: schedY + bannerH + 2,
    margin: { left: cardX, right: cardX },
    theme: 'plain',
    headStyles: {
      fillColor: [55, 48, 163],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      halign: 'center',
      valign: 'middle',
      fontSize: 9.5,
      cellPadding: 3.8,
    },
    columnStyles: {
      0: { halign: 'center', cellWidth: 14 },
      1: { halign: 'center', cellWidth: 32, fontSize: 9.5, textColor: [30, 41, 59] },
      2: { halign: 'center', cellWidth: 32, fontSize: 9.5, textColor: [71, 85, 105] },
      3: { halign: 'left', cellWidth: 62, fontStyle: 'bold', fontSize: 9.5, textColor: [15, 23, 42] },
      4: { halign: 'center', cellWidth: 46 },
    },
    alternateRowStyles: {
      fillColor: [248, 250, 255],
    },
    styles: {
      fontSize: 9.5,
      cellPadding: 3.8,
      valign: 'middle',
      lineColor: [199, 210, 254],
      lineWidth: 0.3,
    },
    didParseCell: (data: any) => {
      if (hasRows && data.section === 'body' && (data.column.index === 0 || data.column.index === 4)) {
        data.cell.text = [];
      }
    },
    didDrawCell: (data: any) => {
      if (!hasRows || data.section !== 'body') return;
      if (data.column.index === 0) {
        const { x, y, width, height } = data.cell;
        const cx = x + width / 2;
        const cy = y + height / 2;
        doc.setFillColor(55, 48, 163);
        doc.circle(cx, cy, 3.8, 'F');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.5);
        doc.setTextColor(255, 255, 255);
        doc.text(String(data.row.index + 1), cx, cy, { align: 'center', baseline: 'middle' });
      }
      if (data.column.index === 4) {
        const { x, y, width, height } = data.cell;
        const pillW = 42;
        const pillH = 6.8;
        const px = x + (width - pillW) / 2;
        const py = y + (height - pillH) / 2;
        doc.setFillColor(238, 242, 255);
        doc.setDrawColor(165, 180, 252);
        doc.setLineWidth(0.25);
        doc.roundedRect(px, py, pillW, pillH, 2.5, 2.5, 'FD');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8);
        doc.setTextColor(39, 35, 99);
        doc.text(String(data.cell.raw), px + pillW / 2, py + pillH / 2, {
          align: 'center',
          baseline: 'middle',
        });
      }
    },
  });

  // 4. IMPORTANT INSTRUCTIONS (2-Column Card matching official PDF)
  const finalTableY = (doc as any).lastAutoTable?.finalY || 135;
  const enabledInstructions = (instructions || []).filter(
    (i) => i && i.text && i.enabled !== false
  );

  if (enabledInstructions.length > 0) {
    const instY = finalTableY + 6;
    const instBannerH = 7;
    doc.setFillColor(79, 70, 229);
    doc.roundedRect(cardX, instY, cardW, instBannerH, 2.5, 2.5, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(255, 255, 255);
    doc.text('IMPORTANT INSTRUCTIONS', cardX + cardW / 2, instY + instBannerH / 2, {
      align: 'center',
      baseline: 'middle',
    });

    const instBoxY = instY + instBannerH + 2;
    const half = Math.ceil(enabledInstructions.length / 2);
    const leftList = enabledInstructions.slice(0, half);
    const rightList = enabledInstructions.slice(half);
    const hasTwoColumns = rightList.length > 0;
    const maxRows = Math.max(leftList.length, rightList.length, 1);
    const rowStepH = 9.8;
    const instBoxH = maxRows * rowStepH + 3;

    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.4);
    doc.roundedRect(cardX, instBoxY, cardW, instBoxH, 3, 3, 'FD');

    const midColX = cardX + cardW / 2;
    if (hasTwoColumns) {
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.35);
      doc.line(midColX, instBoxY + 2.5, midColX, instBoxY + instBoxH - 2.5);
    }

    const colTextW = hasTwoColumns ? cardW / 2 - 15 : cardW - 18;

    leftList.forEach((item, idx) => {
      const itemCenterY = instBoxY + 1.5 + idx * rowStepH + rowStepH / 2;
      doc.setFillColor(55, 48, 163);
      doc.circle(cardX + 6, itemCenterY, 2.6, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7);
      doc.setTextColor(255, 255, 255);
      doc.text(String(idx + 1), cardX + 6, itemCenterY, { align: 'center', baseline: 'middle' });
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.2);
      doc.setTextColor(30, 41, 59);
      doc.text(doc.splitTextToSize(item.text, colTextW), cardX + 11.5, itemCenterY - 1, {
        lineHeightFactor: 1.2,
      });
    });

    rightList.forEach((item, idx) => {
      const itemCenterY = instBoxY + 1.5 + idx * rowStepH + rowStepH / 2;
      doc.setFillColor(55, 48, 163);
      doc.circle(midColX + 6, itemCenterY, 2.6, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7);
      doc.setTextColor(255, 255, 255);
      doc.text(String(leftList.length + idx + 1), midColX + 6, itemCenterY, {
        align: 'center',
        baseline: 'middle',
      });
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.2);
      doc.setTextColor(30, 41, 59);
      doc.text(doc.splitTextToSize(item.text, colTextW), midColX + 11.5, itemCenterY - 1, {
        lineHeightFactor: 1.2,
      });
    });
  }

  // 5. Authorised Signatory & Footer Bar
  const footerH = 8;
  const footerY = pageHeight - footerH - 8;
  const sigRightX = cardX + cardW - 2;
  const signatoryY = footerY - 13;

  const signatoryName = signatory?.name?.trim() || '';
  const signatoryDesignation = signatory?.designation?.trim() || '';

  if (signatoryName) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    const nameW = doc.getTextWidth(signatoryName);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(71, 85, 105);
    doc.text('Issued by ', sigRightX - nameW, signatoryY + 4, { align: 'right' });

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.setTextColor(15, 23, 42);
    doc.text(signatoryName, sigRightX, signatoryY + 4, { align: 'right' });
  } else {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.setTextColor(15, 23, 42);
    doc.text('Authorised Signatory', sigRightX, signatoryY + 4, { align: 'right' });
  }

  const line2Text = [signatoryDesignation, institutionName].filter(Boolean).join(', ');
  if (line2Text) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(71, 85, 105);
    doc.text(line2Text, sigRightX, signatoryY + 9.5, { align: 'right' });
  }

  doc.setFillColor(39, 35, 99);
  doc.roundedRect(cardX, footerY, cardW, footerH, 2, 2, 'F');
  doc.setFillColor(245, 158, 11);
  doc.rect(cardX, footerY, cardW, 0.9, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(255, 255, 255);
  doc.text('DutyFlow • Your Smart Exam Partner', cardX + 4, footerY + 5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  doc.setTextColor(224, 231, 255);
  doc.text(
    'Digitally Generated Document - Signature Not Required',
    cardX + cardW - 4,
    footerY + 5,
    { align: 'right' }
  );

  return doc.output('blob');
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
