import jsPDF from 'jspdf';
import 'jspdf-autotable';
import JSZip from 'jszip';
import { SeatingAllocationRecord, RoomSeatingPlan } from './student-seating-types';
import { getPdfPalette, DEFAULT_PALETTE_ID, PaletteId } from './pdf-palette';
import { SignatoryInfo } from './types';
import { formatAppDateWithDay, formatTimingRange12Hour } from './date-utils';
import { getSubjectColor } from './student-seating-colors';

export interface GenerateRoomSeatingPdfOptions {
  allocation: SeatingAllocationRecord;
  roomPlan?: RoomSeatingPlan; // If provided, generates single room. If omitted, generates all rooms.
  institutionName?: string;
  signatory?: SignatoryInfo;
  paletteId?: PaletteId;
}

export interface GenerateStudentIndexPdfOptions {
  allocation: SeatingAllocationRecord;
  institutionName?: string;
  signatory?: SignatoryInfo;
  paletteId?: PaletteId;
}

/**
 * Builds a clean, filesystem-safe PDF filename for a room seating plan:
 * "<RoomNo>,<Sec1>,<Sec2>....pdf" (e.g. "106,1A,1E.pdf", "108,1A,1B,1E,1G.pdf"),
 * or "<RoomNo>.pdf" when no sections are allocated.
 */
export function getRoomPdfFileName(plan: RoomSeatingPlan): string {
  const sanitizePart = (val: string) => val.trim().replace(/[\\/:*?"<>|]/g, '');
  const cleanRoomNo = sanitizePart(String(plan.roomNo || 'Room')) || 'Room';

  const sectionSet = new Set<string>();
  for (const bench of plan.benches || []) {
    for (const seat of bench.seats || []) {
      const rawRoll = seat?.student?.rollNo?.trim().toUpperCase();
      if (!rawRoll) continue;
      const match = rawRoll.match(/^(\d*[A-Z]+)/);
      if (match && match[1]) {
        const cleanSec = sanitizePart(match[1]);
        if (cleanSec) sectionSet.add(cleanSec);
      }
    }
  }

  if (sectionSet.size === 0) {
    return `${cleanRoomNo}.pdf`;
  }

  const sortedSections = Array.from(sectionSet).sort((a, b) =>
    a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' })
  );
  return `${cleanRoomNo},${sortedSections.join(',')}.pdf`;
}

/**
 * 1. Generate Room-Wise Seating Plan PDF (internal jsPDF builder)
 */
async function buildRoomSeatingPlanDoc({
  allocation,
  roomPlan,
  institutionName = 'Institution Name',
  signatory,
  paletteId = DEFAULT_PALETTE_ID,
}: GenerateRoomSeatingPdfOptions): Promise<jsPDF> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const palette = getPdfPalette(paletteId);

  const roomsToPrint = roomPlan ? [roomPlan] : allocation.roomPlans;
  const pageWidth = doc.internal.pageSize.getWidth(); // 210 mm
  const pageHeight = doc.internal.pageSize.getHeight(); // 297 mm
  const leftMargin = 12;
  const rightMargin = 12;
  const contentWidth = pageWidth - leftMargin - rightMargin; // 186 mm

  roomsToPrint.forEach((plan, pageIndex) => {
    if (pageIndex > 0) {
      doc.addPage();
    }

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
    doc.text(institutionName.toUpperCase(), pageWidth / 2, textY, { align: 'center' });

    textY += 5;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(230, 235, 245);
    doc.text(
      `${allocation.examination.examName || 'Examination'} • STUDENT SEATING PLAN`,
      pageWidth / 2,
      textY,
      { align: 'center' }
    );

    textY += 5;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(255, 255, 255);
    doc.text(`EXAMINATION ROOM NO. ${plan.roomNo}`, pageWidth / 2, textY, { align: 'center' });

    // Metadata Card (Left: Date, Subject, Timings | Right: Total Capacity, Allocated, Vacant)
    const metaY = bannerY + bannerHeight + 3.2;
    const metaHeight = 17.5;
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(leftMargin, metaY, contentWidth, metaHeight, 1.5, 1.5, 'FD');

    const formattedDate = formatAppDateWithDay(allocation.examination.date, allocation.examination.date || '—');
    const allExamSubjectNames = allocation.subjectStats.map((s) => s.subjectName);

    // Find unique subjects seated in this room with students, or fallback
    let roomSubjectNames = Array.from(
      new Set(
        plan.benches
          .flatMap((b) => b.seats.filter((s) => Boolean(s.student && s.subjectName)).map((s) => s.subjectName))
          .filter((name): name is string => Boolean(name && name.trim()))
      )
    );
    if (roomSubjectNames.length === 0) {
      roomSubjectNames = Array.from(
        new Set(
          plan.benches
            .flatMap((b) => b.seats.map((s) => s.subjectName))
            .filter((name): name is string => Boolean(name && name.trim()))
        )
      );
    }
    const rawSubjects = roomSubjectNames.length > 0
      ? roomSubjectNames.join(', ')
      : (allocation.subjectStats.map((s) => s.subjectName).join(', ') || 'All Subjects');
    const truncSubjects = rawSubjects.length > 50 ? rawSubjects.substring(0, 47) + '...' : rawSubjects;

    const timingsStr = formatTimingRange12Hour(allocation.examination.startTime, allocation.examination.endTime, '–') || '—';

    const row1Y = metaY + 4.8;
    const row2Y = metaY + 9.5;
    const row3Y = metaY + 14.2;

    const leftValX = leftMargin + 20;
    const rightLabelX = leftMargin + 118;
    const rightValX = rightLabelX + 25;

    // Left Side: Date, Subject, Timings
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(51, 65, 85);
    doc.text("Date:", leftMargin + 4, row1Y);
    doc.setFont('helvetica', 'normal');
    doc.text(formattedDate, leftValX, row1Y);

    doc.setFont('helvetica', 'bold');
    doc.text("Subjects:", leftMargin + 4, row2Y);

    if (roomSubjectNames.length > 0 && roomSubjectNames.length <= 4) {
      let curX = leftValX;
      roomSubjectNames.forEach((sName) => {
        const sc = getSubjectColor(sName, allExamSubjectNames);
        const truncS = sName.length > 20 ? sName.substring(0, 19) + '.' : sName;
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.5);
        const tw = doc.getTextWidth(truncS);
        const pw = tw + 4;
        const ph = 3.6;
        const py = row2Y - 2.6;

        if (curX + pw < rightLabelX - 2) {
          doc.setFillColor(sc.pdfBg[0], sc.pdfBg[1], sc.pdfBg[2]);
          doc.setDrawColor(sc.pdfBorder[0], sc.pdfBorder[1], sc.pdfBorder[2]);
          doc.roundedRect(curX, py, pw, ph, 0.6, 0.6, 'FD');

          doc.setTextColor(sc.pdfText[0], sc.pdfText[1], sc.pdfText[2]);
          doc.text(truncS, curX + pw / 2, py + ph / 2 + 0.8, { align: 'center' });

          curX += pw + 2;
        }
      });
    } else {
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(51, 65, 85);
      doc.text(truncSubjects, leftValX, row2Y);
    }

    doc.setFont('helvetica', 'bold');
    doc.text("Timings:", leftMargin + 4, row3Y);
    doc.setFont('helvetica', 'normal');
    doc.text(timingsStr, leftValX, row3Y);

    // Right Side: Total Capacity, Allocated, Vacant
    doc.setFont('helvetica', 'bold');
    doc.text("Total Capacity:", rightLabelX, row1Y);
    doc.setFont('helvetica', 'normal');
    doc.text(`${plan.capacity} Students`, rightValX, row1Y);

    doc.setFont('helvetica', 'bold');
    doc.text("Allocated:", rightLabelX, row2Y);
    doc.setFont('helvetica', 'normal');
    doc.text(`${plan.allocatedCount} Students`, rightValX, row2Y);

    doc.setFont('helvetica', 'bold');
    doc.text("Vacant:", rightLabelX, row3Y);
    doc.setFont('helvetica', 'normal');
    doc.text(`${plan.vacantCount} Seats`, rightValX, row3Y);

    // ----------------------------------------------------------------
    // Representational Classroom Blackboard Graphic (Front of Room)
    // ----------------------------------------------------------------
    const boardY = metaY + metaHeight + 2.8;
    const boardHeight = 16.5;

    // Wooden Outer Frame
    doc.setFillColor(66, 37, 19); // #422513
    doc.roundedRect(leftMargin, boardY, contentWidth, boardHeight, 1.6, 1.6, 'F');

    // Chalkboard Surface (Classic dark chalkboard green)
    const surfInset = 1.1;
    const surfX = leftMargin + surfInset;
    const surfY = boardY + surfInset;
    const surfW = contentWidth - surfInset * 2;
    const surfH = boardHeight - 2.8;
    doc.setFillColor(20, 45, 35); // #142d23
    doc.roundedRect(surfX, surfY, surfW, surfH, 1, 1, 'F');

    // Inner subtle chalk border
    doc.setDrawColor(42, 78, 62);
    doc.setLineWidth(0.25);
    doc.roundedRect(surfX + 0.8, surfY + 0.8, surfW - 1.6, surfH - 1.6, 0.6, 0.6, 'D');

    // Bottom Wooden Chalk Tray / Ledge
    const trayY = boardY + boardHeight - 1.6;
    doc.setFillColor(49, 27, 13);
    doc.rect(leftMargin + 8, trayY, contentWidth - 16, 1.2, 'F');

    // Felt Chalk Duster on Tray
    doc.setFillColor(146, 64, 14);
    doc.rect(leftMargin + contentWidth - 36, trayY - 0.4, 6.5, 1.2, 'F');

    // White & Yellow Chalk Sticks on Tray
    doc.setFillColor(255, 255, 255);
    doc.rect(leftMargin + contentWidth - 27, trayY - 0.2, 3.5, 0.8, 'F');
    doc.setFillColor(253, 224, 71);
    doc.rect(leftMargin + contentWidth - 22, trayY - 0.2, 3.2, 0.8, 'F');

    // Chalkboard Title (Center Top)
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(255, 255, 255);
    doc.text("Chalkboard • Front of Room (Teacher's Stage)", pageWidth / 2, surfY + 3.8, { align: 'center' });

    const leftBenches = plan.benches.filter((b) => b.side === 'LEFT');
    const middleBenches = plan.benches.filter((b) => b.side === 'MIDDLE');
    const rightBenches = plan.benches.filter((b) => b.side === 'RIGHT');
    const hasMiddleColumn = middleBenches.length > 0;

    const gridTop = boardY + boardHeight + 3;

    // Helper to render a bench row
    const renderBench = (bench: typeof leftBenches[0], x: number, y: number, w: number, h: number) => {
      // Bench outline
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(203, 213, 225);
      doc.roundedRect(x, y, w, h - 1.2, 1, 1, 'FD');

      // Bench number badge on left
      const badgeWidth = 9.5;
      doc.setFillColor(241, 245, 249);
      doc.rect(x, y, badgeWidth, h - 1.2, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.8);
      doc.setTextColor(71, 85, 105);
      const benchPrefix = bench.side === 'LEFT' ? 'L' : bench.side === 'MIDDLE' ? 'M' : 'R';
      const benchLabel = `${benchPrefix}${bench.benchNumber}`;
      doc.text(
        benchLabel,
        x + badgeWidth / 2,
        y + (h - 1.2) / 2 + 1,
        { align: 'center' }
      );

      // Seats inside bench
      const seatsAreaWidth = w - badgeWidth;
      const seatSlotWidth = seatsAreaWidth / Math.max(1, bench.seats.length);

      bench.seats.forEach((seat, idx) => {
        const sx = x + badgeWidth + idx * seatSlotWidth;
        const sy = y;

        if (idx > 0) {
          doc.setDrawColor(226, 232, 240);
          doc.line(sx, sy, sx, sy + h - 1.2);
        }

        const midX = sx + seatSlotWidth / 2;
        const isVacant = !seat.student;

        if (seat.isDisabled) {
          doc.setFillColor(241, 245, 249);
          doc.rect(sx, sy, seatSlotWidth, h - 1.2, 'F');
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(5.5);
          doc.setTextColor(148, 163, 184);
          doc.text("DISABLED", midX, sy + (h - 1.2) / 2 + 1, { align: 'center' });
        } else if (isVacant) {
          doc.setFont('helvetica', 'italic');
          doc.setFontSize(6.5);
          doc.setTextColor(148, 163, 184);
          doc.text("VACANT", midX, sy + (h - 1.2) / 2 + 1, { align: 'center' });
        } else {
          const isCompact = h < 13.5;
          // Position tag (Side A / Center / Side B)
          const posLabel = seat.position === 'SIDE_A' ? 'A' : seat.position === 'SIDE_B' ? 'B' : 'C';
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(isCompact ? 5 : 5.5);
          doc.setTextColor(100, 116, 139);
          doc.text(posLabel, sx + 2, sy + (isCompact ? 2.8 : 3.2));

          // Roll Number (Prominent)
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(isCompact ? 7.5 : 8);
          doc.setTextColor(15, 23, 42);
          doc.text(seat.student!.rollNo, midX, sy + (isCompact ? 4.8 : 5.8), { align: 'center' });

          // Student Name
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(isCompact ? 6 : 6.5);
          doc.setTextColor(51, 65, 85);
          const rawName = seat.student!.name;
          const truncName = rawName.length > 14 ? rawName.substring(0, 13) + '..' : rawName;
          doc.text(truncName, midX, sy + (isCompact ? 7.8 : 9.3), { align: 'center' });

          // Highlighted Subject Name with light background color pill
          if (seat.subjectName && h >= 10.5) {
            const subjColor = getSubjectColor(seat.subjectName, allExamSubjectNames);
            const truncSub = seat.subjectName.length > 17 ? seat.subjectName.substring(0, 16) + '.' : seat.subjectName;

            doc.setFont('helvetica', 'bold');
            doc.setFontSize(isCompact ? 4.6 : 5.2);
            const textWidth = doc.getTextWidth(truncSub);
            const pillW = Math.min(seatSlotWidth - 2.5, textWidth + 3.2);
            const pillH = isCompact ? 2.9 : 3.4;
            const pillX = midX - pillW / 2;
            const pillY = sy + (isCompact ? 9.5 : 11.2);

            // Draw light background rounded rect
            doc.setFillColor(subjColor.pdfBg[0], subjColor.pdfBg[1], subjColor.pdfBg[2]);
            doc.setDrawColor(subjColor.pdfBorder[0], subjColor.pdfBorder[1], subjColor.pdfBorder[2]);
            doc.roundedRect(pillX, pillY, pillW, pillH, 0.6, 0.6, 'FD');

            // Draw subject name text
            doc.setTextColor(subjColor.pdfText[0], subjColor.pdfText[1], subjColor.pdfText[2]);
            doc.text(truncSub, midX, pillY + pillH / 2 + (isCompact ? 0.75 : 0.85), { align: 'center' });
          }
        }
      });
    };

    if (hasMiddleColumn) {
      // 3-Column Layout: Left | Middle | Right
      const colGap = 3;
      const colWidth = (contentWidth - 2 * colGap) / 3;
      const leftColX = leftMargin;
      const middleColX = leftMargin + colWidth + colGap;
      const rightColX = leftMargin + 2 * (colWidth + colGap);
      const leftCenterX = leftColX + colWidth / 2;
      const middleCenterX = middleColX + colWidth / 2;
      const rightCenterX = rightColX + colWidth / 2;

      // Blackboard Subheaders
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7);
      doc.setTextColor(187, 247, 208);
      doc.text("Left Side Benches", leftCenterX, surfY + 7.6, { align: 'center' });
      doc.setTextColor(254, 240, 138);
      doc.text("Middle Benches", middleCenterX, surfY + 7.6, { align: 'center' });
      doc.setTextColor(187, 247, 208);
      doc.text("Right Side Benches", rightCenterX, surfY + 7.6, { align: 'center' });

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.5);
      doc.setTextColor(255, 255, 255);
      doc.text(`(${plan.leftBenches} Benches)`, leftCenterX, surfY + 11.4, { align: 'center' });
      doc.text(`(${middleBenches.length} Benches)`, middleCenterX, surfY + 11.4, { align: 'center' });
      doc.text(`(${plan.rightBenches} Benches)`, rightCenterX, surfY + 11.4, { align: 'center' });

      // Column Headers
      doc.setFillColor(palette.rgb.primary[0], palette.rgb.primary[1], palette.rgb.primary[2]);
      doc.rect(leftColX, gridTop, colWidth, 6, 'F');
      doc.rect(middleColX, gridTop, colWidth, 6, 'F');
      doc.rect(rightColX, gridTop, colWidth, 6, 'F');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(255, 255, 255);
      doc.text(`LEFT SIDE BENCHES (${plan.leftBenches})`, leftColX + colWidth / 2, gridTop + 4.2, { align: 'center' });
      doc.text(`MIDDLE BENCHES (${middleBenches.length})`, middleColX + colWidth / 2, gridTop + 4.2, { align: 'center' });
      doc.text(`RIGHT SIDE BENCHES (${plan.rightBenches})`, rightColX + colWidth / 2, gridTop + 4.2, { align: 'center' });

      const maxBenches = Math.max(plan.leftBenches, middleBenches.length, plan.rightBenches, 1);
      const availableHeight = pageHeight - gridTop - 24;
      const rowHeight = Math.min(16.5, Math.max(8.5, (availableHeight - 8) / maxBenches));

      let curY = gridTop + 8;
      leftBenches.forEach((bench) => {
        renderBench(bench, leftColX, curY, colWidth, rowHeight);
        curY += rowHeight;
      });

      curY = gridTop + 8;
      middleBenches.forEach((bench) => {
        renderBench(bench, middleColX, curY, colWidth, rowHeight);
        curY += rowHeight;
      });

      curY = gridTop + 8;
      rightBenches.forEach((bench) => {
        renderBench(bench, rightColX, curY, colWidth, rowHeight);
        curY += rowHeight;
      });
    } else {
      // 2-Column Layout: Left | Right
      const colWidth = (contentWidth - 6) / 2; // ~90 mm per column
      const leftColX = leftMargin;
      const rightColX = leftMargin + colWidth + 6;
      const leftCenterX = leftColX + colWidth / 2;
      const rightCenterX = rightColX + colWidth / 2;
      const centerPageX = pageWidth / 2;

      // Subheaders
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(187, 247, 208); // Mint chalk
      doc.text("Left Side Benches", leftCenterX, surfY + 7.6, { align: 'center' });

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(187, 247, 208); // Mint chalk
      doc.text("Right Side Benches", rightCenterX, surfY + 7.6, { align: 'center' });

      // Bench counts
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7);
      doc.setTextColor(255, 255, 255); // Crisp white chalk
      doc.text(`(${plan.leftBenches} Benches)`, leftCenterX, surfY + 11.4, { align: 'center' });

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7);
      doc.setTextColor(255, 255, 255); // Crisp white chalk
      doc.text(`(${plan.rightBenches} Benches)`, rightCenterX, surfY + 11.4, { align: 'center' });

      // Center Guidance Note
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6);
      doc.setTextColor(226, 232, 240); // Soft white chalk
      doc.text("Facing the board, benches on your left and right match below", centerPageX, surfY + 9.5, { align: 'center' });

      // Column Headers
      doc.setFillColor(palette.rgb.primary[0], palette.rgb.primary[1], palette.rgb.primary[2]);
      doc.rect(leftColX, gridTop, colWidth, 6, 'F');
      doc.rect(rightColX, gridTop, colWidth, 6, 'F');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(255, 255, 255);
      doc.text(`LEFT SIDE BENCHES (${plan.leftBenches})`, leftColX + colWidth / 2, gridTop + 4.2, { align: 'center' });
      doc.text(`RIGHT SIDE BENCHES (${plan.rightBenches})`, rightColX + colWidth / 2, gridTop + 4.2, { align: 'center' });

      const maxBenches = Math.max(plan.leftBenches, plan.rightBenches, 1);
      const availableHeight = pageHeight - gridTop - 24;
      const rowHeight = Math.min(16.5, Math.max(8.5, (availableHeight - 8) / maxBenches));

      // Draw Left Benches
      let currentY = gridTop + 8;
      leftBenches.forEach((bench) => {
        renderBench(bench, leftColX, currentY, colWidth, rowHeight);
        currentY += rowHeight;
      });

      // Draw Right Benches
      currentY = gridTop + 8;
      rightBenches.forEach((bench) => {
        renderBench(bench, rightColX, currentY, colWidth, rowHeight);
        currentY += rowHeight;
      });
    }

    // Bottom Signatory
    const sigY = pageHeight - 16;
    const sigName = signatory?.name || 'Chief Superintendent';
    const sigDesig = signatory?.designation || 'Examination Committee / Principal';

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(51, 65, 85);
    doc.text(sigName, pageWidth - rightMargin - 4, sigY, { align: 'right' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.text(sigDesig, pageWidth - rightMargin - 4, sigY + 4, { align: 'right' });

    // Footer note
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(148, 163, 184);
    doc.text(
      `Student Seating Plan • Room ${plan.roomNo} • Page ${pageIndex + 1} of ${roomsToPrint.length}`,
      leftMargin,
      pageHeight - 6
    );
  });

  return doc;
}

/**
 * 1. Generate & Download Room-Wise Seating Plan PDF
 * Physical graphical diagram of Left & Right benches for printing outside examination rooms.
 */
export async function generateRoomSeatingPlanPdf(
  options: GenerateRoomSeatingPdfOptions
): Promise<void> {
  const doc = await buildRoomSeatingPlanDoc(options);
  if (options.roomPlan) {
    doc.save(getRoomPdfFileName(options.roomPlan));
  } else {
    const cleanName = options.allocation.name.replace(/[^a-zA-Z0-9_-]/g, '_');
    doc.save(`All_Rooms_Seating_Plan_${cleanName}.pdf`);
  }
}

/**
 * 1b. Group & Merge Rooms by Section into Section-Named PDFs ("2A.pdf", "2B.pdf", ...)
 * and Bundle into a Single .ZIP Archive.
 * If a room is shared by multiple sections (e.g. 2A and 2F in Room 106), its seating plan
 * page is included in EVERY matching section's PDF so each section PDF is 100% complete.
 */
export async function downloadRoomSeatingPlansZip(
  options: Omit<GenerateRoomSeatingPdfOptions, 'roomPlan'> & {
    onProgress?: (done: number, total: number) => void;
  }
): Promise<{ total: number; fileName: string }> {
  const { allocation, onProgress, ...rest } = options;
  const plans = allocation.roomPlans || [];
  const natSort = (a: string, b: string) =>
    a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });

  // Build Section -> Set of roomPlans containing >= 1 student from that section
  const sectionRoomsMap = new Map<string, RoomSeatingPlan[]>();
  const sectionSeenRoomIds = new Map<string, Set<string>>();

  for (const plan of plans) {
    const sectionsInRoom = new Set<string>();
    for (const bench of plan.benches || []) {
      for (const seat of bench.seats || []) {
        const rawSec = seat?.student?.section?.trim();
        if (rawSec) sectionsInRoom.add(rawSec);
      }
    }

    const roomKey = String(plan.roomId || plan.roomNo || '').trim().toLowerCase();
    for (const sec of sectionsInRoom) {
      if (!sectionRoomsMap.has(sec)) {
        sectionRoomsMap.set(sec, []);
        sectionSeenRoomIds.set(sec, new Set());
      }
      const seen = sectionSeenRoomIds.get(sec)!;
      if (!seen.has(roomKey)) {
        seen.add(roomKey);
        sectionRoomsMap.get(sec)!.push(plan);
      }
    }
  }

  // Sort sections naturally (1A, 1B, 2A, 2B, 2D, 2E, 2F...)
  const sectionEntries = Array.from(sectionRoomsMap.entries()).sort(([a], [b]) =>
    natSort(a, b)
  );

  // Fallback to per-room PDFs only if no section labels exist on students
  const zip = new JSZip();
  const usedNames = new Set<string>();

  if (sectionEntries.length === 0) {
    for (let i = 0; i < plans.length; i++) {
      const plan = plans[i];
      const doc = await buildRoomSeatingPlanDoc({
        ...rest,
        allocation,
        roomPlan: plan,
      });
      const arrayBuffer = doc.output('arraybuffer');
      let fileName = getRoomPdfFileName(plan);
      if (usedNames.has(fileName.toLowerCase())) {
        const base = fileName.replace(/\.pdf$/i, '');
        let idx = 2;
        while (usedNames.has(`${base}_${idx}.pdf`.toLowerCase())) idx++;
        fileName = `${base}_${idx}.pdf`;
      }
      usedNames.add(fileName.toLowerCase());
      zip.file(fileName, arrayBuffer);
      if (onProgress) onProgress(i + 1, plans.length);
      if ((i + 1) % 5 === 0) await new Promise((resolve) => setTimeout(resolve, 0));
    }
  } else {
    for (let i = 0; i < sectionEntries.length; i++) {
      const [sectionName, sectionRooms] = sectionEntries[i];

      // Sort collected rooms for this section in natural ascending room-number order
      const sortedRooms = [...sectionRooms].sort((a, b) =>
        natSort(String(a.roomNo || ''), String(b.roomNo || ''))
      );

      // Merge all room seating plan pages for this section using the exact existing room PDF design
      const doc = await buildRoomSeatingPlanDoc({
        ...rest,
        allocation: {
          ...allocation,
          roomPlans: sortedRooms,
        },
      });
      const arrayBuffer = doc.output('arraybuffer');

      const safeSection = sectionName.replace(/[/\\:*?"<>|]/g, '_').trim() || `Section_${i + 1}`;
      let fileName = `${safeSection}.pdf`;
      if (usedNames.has(fileName.toLowerCase())) {
        const base = fileName.replace(/\.pdf$/i, '');
        let idx = 2;
        while (usedNames.has(`${base}_${idx}.pdf`.toLowerCase())) idx++;
        fileName = `${base}_${idx}.pdf`;
      }
      usedNames.add(fileName.toLowerCase());
      zip.file(fileName, arrayBuffer);

      if (onProgress) {
        onProgress(i + 1, sectionEntries.length);
      }

      if ((i + 1) % 3 === 0) {
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
    }
  }

  const blob = await zip.generateAsync({
    type: 'blob',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });

  const cleanAllocName = (allocation.name || 'Allocation').replace(/[^a-zA-Z0-9_-]/g, '_');
  const zipFileName = `Room_Seating_Plans_${cleanAllocName}.zip`;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = zipFileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);

  return { total: sectionEntries.length || plans.length, fileName: zipFileName };
}

/**
 * 2. Generate Student Seating Index PDF
 * Detailed alphabetical/roll-call tabular index of all student seat allocations.
 */
export async function generateStudentSeatingIndexPdf({
  allocation,
  institutionName = 'Institution Name',
  signatory,
  paletteId = DEFAULT_PALETTE_ID,
}: GenerateStudentIndexPdfOptions): Promise<void> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const palette = getPdfPalette(paletteId);

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const leftMargin = 12;
  const rightMargin = 12;
  const contentWidth = pageWidth - leftMargin - rightMargin;

  // Flatten all student seat assignments
  interface FlatAssignment {
    rollNo: string;
    studentName: string;
    section: string;
    subjectName: string;
    roomNo: string;
    benchNumber: string;
    position: string;
  }

  const flatList: FlatAssignment[] = [];

  allocation.roomPlans.forEach((plan) => {
    plan.benches.forEach((bench) => {
      bench.seats.forEach((seat) => {
        if (seat.student) {
          const posLabel =
            seat.position === 'SIDE_A'
              ? 'Side A'
              : seat.position === 'SIDE_B'
                ? 'Side B'
                : 'Center';
          flatList.push({
            rollNo: seat.student.rollNo,
            studentName: seat.student.name,
            section: seat.student.section,
            subjectName: seat.subjectName || '—',
            roomNo: plan.roomNo,
            benchNumber: `${bench.side === 'LEFT' ? 'L' : bench.side === 'MIDDLE' ? 'M' : 'R'}${bench.benchNumber}`,
            position: posLabel,
          });
        }
      });
    });
  });

  // Sort naturally by Roll No
  flatList.sort((a, b) => a.rollNo.localeCompare(b.rollNo, undefined, { numeric: true, sensitivity: 'base' }));

  // Header Banner
  const bannerY = 10;
  const bannerHeight = 20;
  const stripeHeight = 1.4;

  doc.setFillColor(palette.rgb.primary[0], palette.rgb.primary[1], palette.rgb.primary[2]);
  doc.rect(leftMargin, bannerY, contentWidth, bannerHeight, 'F');

  doc.setFillColor(palette.rgb.stripe[0], palette.rgb.stripe[1], palette.rgb.stripe[2]);
  doc.rect(leftMargin, bannerY + bannerHeight - stripeHeight, contentWidth, stripeHeight, 'F');

  let textY = bannerY + 6.5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(255, 255, 255);
  doc.text(institutionName.toUpperCase(), pageWidth / 2, textY, { align: 'center' });

  textY += 5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(230, 235, 245);
  doc.text(
    `${allocation.examination.examName || 'Examination'} • STUDENT SEATING INDEX (${flatList.length} Students)`,
    pageWidth / 2,
    textY,
    { align: 'center' }
  );

  textY += 4.5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(255, 255, 255);
  const formattedIndexTime = formatTimingRange12Hour(allocation.examination.startTime, allocation.examination.endTime, '–');
  doc.text(
    `Date: ${allocation.examination.date || '—'}${formattedIndexTime ? `  |  Time: ${formattedIndexTime}` : ''}`,
    pageWidth / 2,
    textY,
    { align: 'center' }
  );

  // Table Data
  const rows = flatList.map((item, idx) => [
    (idx + 1).toString(),
    item.rollNo,
    item.studentName,
    item.section,
    item.subjectName,
    item.roomNo,
    item.benchNumber,
    item.position,
  ]);

  (doc as any).autoTable({
    startY: bannerY + bannerHeight + 4,
    head: [['Sl No', 'Roll No', 'Student Name', 'Sec', 'Subject', 'Room', 'Bench', 'Position']],
    body: rows,
    theme: 'grid',
    headStyles: {
      fillColor: [palette.rgb.primary[0], palette.rgb.primary[1], palette.rgb.primary[2]],
      textColor: [255, 255, 255],
      fontSize: 8,
      fontStyle: 'bold',
      halign: 'center',
      valign: 'middle',
    },
    bodyStyles: {
      fontSize: 8,
      textColor: [30, 41, 59],
      valign: 'middle',
      minCellHeight: 6.5,
    },
    columnStyles: {
      0: { cellWidth: 12, halign: 'center' },
      1: { cellWidth: 24, halign: 'center', fontStyle: 'bold' },
      2: { cellWidth: 46, halign: 'left' },
      3: { cellWidth: 14, halign: 'center' },
      4: { cellWidth: 36, halign: 'left' },
      5: { cellWidth: 18, halign: 'center', fontStyle: 'bold' },
      6: { cellWidth: 18, halign: 'center' },
      7: { cellWidth: 18, halign: 'center' },
    },
    margin: { left: leftMargin, right: rightMargin },
  });

  // Footer / Page Numbers
  const totalPages = (doc.internal as any).getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text(
      `Student Seating Index • Page ${i} of ${totalPages}`,
      leftMargin,
      pageHeight - 6
    );
  }

  const safeName = allocation.name.replace(/[^a-zA-Z0-9_-]/g, '_');
  doc.save(`Student_Seating_Index_${safeName}.pdf`);
}
