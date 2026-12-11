import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  extractReportCity,
  formatIndonesianDate,
  formatIndonesianWeekdayDate,
  formatOptionalNbm,
  formatSignerNbm,
  getSchoolSealPngDataUrl,
} from '../components/ReportKopHeader';
import { resolveExtracurricularIndicators } from '../constants/indicators';
import { DEFAULT_SCHOOL_IDENTITY } from '../constants/school';
import {
  AcademicPeriod,
  CurriculumType,
  EnrollmentAssessment,
  Extracurricular,
  KokurikulerAssessment,
  KokurikulerProject,
  ReportPaperSize,
  SchoolSetting,
  SignatureImageAssetConfig,
  SignatureStampSetting,
  Student,
} from '../types/domain';
import { formatIndicatorScoresSummary, getPredicateLabel } from '../utils/grading';
import {
  getKokurikulerScaleLabel,
  parseKokurikulerDimension,
  resolveKokurikulerActivities,
} from '../utils/kokurikuler';
import type { RoleKpiReport } from '../utils/roleKpi';
import {
  computeSignatureBoxMm,
  ProcessedSignatureAsset,
  processSignatureStampAsset,
} from '../utils/signatureImage';
import { getSchoolHeaderSummary } from './exportService';

interface PdfSignatureBundle {
  setting: SignatureStampSetting;
  principal: ProcessedSignatureAsset | null;
  curriculumManager: ProcessedSignatureAsset | null;
  stamp: ProcessedSignatureAsset | null;
}

function resolvePdfPaperFormat(
  paperSize?: ReportPaperSize,
  setting?: SignatureStampSetting | null
): 'a4' | [number, number] {
  const active = paperSize ?? setting?.paperSize ?? 'A4';
  return active === 'F4' ? [215, 330] : 'a4';
}

async function resolvePdfSignatureBundle(
  setting?: SignatureStampSetting | null
): Promise<PdfSignatureBundle | null> {
  if (!setting || setting.mode !== 'digital') return null;
  const [principal, curriculumManager, stamp] = await Promise.all([
    processSignatureStampAsset(setting.principalSignature),
    processSignatureStampAsset(setting.curriculumManagerSignature),
    processSignatureStampAsset(setting.schoolStamp),
  ]);
  return {
    setting,
    principal,
    curriculumManager,
    stamp,
  };
}

function addProcessedAssetToPdf(
  doc: jsPDF,
  config: SignatureImageAssetConfig,
  asset: ProcessedSignatureAsset | null,
  kind: 'signature' | 'stamp',
  slotCenterX: number,
  slotCenterY: number
): void {
  if (!asset) return;
  const box = computeSignatureBoxMm(config, asset.aspectRatio, kind);
  const x = slotCenterX + box.offsetXMm - box.widthMm / 2;
  const y = slotCenterY + box.offsetYMm - box.heightMm / 2;
  doc.addImage(asset.pdfDataUrl, 'PNG', x, y, box.widthMm, box.heightMm, undefined, 'FAST');
}

function drawPdfSignatureSlot(
  doc: jsPDF,
  bundle: PdfSignatureBundle | null,
  slot: 'principal' | 'curriculumManager',
  slotCenterX: number,
  slotCenterY: number,
  includeStampOnPrincipal = true
): void {
  if (!bundle) return;
  if (slot === 'principal') {
    addProcessedAssetToPdf(
      doc,
      bundle.setting.principalSignature,
      bundle.principal,
      'signature',
      slotCenterX,
      slotCenterY
    );
    if (includeStampOnPrincipal) {
      addProcessedAssetToPdf(
        doc,
        bundle.setting.schoolStamp,
        bundle.stamp,
        'stamp',
        slotCenterX,
        slotCenterY
      );
    }
    return;
  }

  addProcessedAssetToPdf(
    doc,
    bundle.setting.curriculumManagerSignature,
    bundle.curriculumManager,
    'signature',
    slotCenterX,
    slotCenterY
  );
}

type JsPdfWithTable = jsPDF & {
  lastAutoTable?: {
    finalY: number;
  };
};

function formatAttendanceBreakdown(row: EnrollmentAssessment): string {
  return `H ${row.attendanceCount}/${row.totalMeetings} | S ${row.sickCount ?? 0} | I ${row.permissionCount ?? 0} | A ${row.alphaCount ?? 0}`;
}

function hasPositiveIndicatorScores(scores?: Record<string, number>): boolean {
  if (!scores) return false;
  return Object.values(scores).some((val) => Number(val) > 0);
}

function drawPdfSchoolLogoFallback(doc: jsPDF, cx: number, cy: number, r: number): void {
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.75);
  doc.circle(cx, cy, r, 'FD');

  doc.setFillColor(21, 128, 61);
  doc.circle(cx, cy, r * 0.62, 'F');

  doc.setDrawColor(253, 224, 71);
  doc.setLineWidth(0.45);
  for (let i = 0; i < 12; i += 1) {
    const angle = (i * Math.PI) / 6;
    const x1 = cx + Math.cos(angle) * (r * 0.42);
    const y1 = cy + Math.sin(angle) * (r * 0.42);
    const x2 = cx + Math.cos(angle) * (r * 0.58);
    const y2 = cy + Math.sin(angle) * (r * 0.58);
    doc.line(x1, y1, x2, y2);
  }

  doc.setFillColor(220, 38, 38);
  doc.circle(cx, cy - r * 0.24, r * 0.12, 'F');

  doc.setFillColor(255, 255, 255);
  doc.rect(cx - r * 0.28, cy - r * 0.08, r * 0.56, r * 0.24, 'F');
  doc.setDrawColor(30, 58, 138);
  doc.setLineWidth(0.35);
  doc.line(cx, cy - r * 0.08, cx, cy + r * 0.16);

  doc.setFillColor(29, 78, 216);
  doc.roundedRect(cx - r * 0.36, cy + r * 0.22, r * 0.72, r * 0.24, 0.8, 0.8, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(5);
  doc.setTextColor(255, 255, 255);
  doc.text('MBF', cx, cy + r * 0.38, { align: 'center' });
}

function drawCenteredTextWithUnderline(
  doc: jsPDF,
  text: string,
  centerX: number,
  y: number,
  lineWidth = 0.25
): void {
  doc.text(text, centerX, y, { align: 'center' });
  const width = doc.getTextWidth(text);
  doc.setLineWidth(lineWidth);
  doc.line(centerX - width / 2, y + 0.8, centerX + width / 2, y + 0.8);
}

function drawSchoolKop(
  doc: jsPDF,
  school: ReturnType<typeof getSchoolHeaderSummary>,
  marginX: number,
  sealPng: string | null
): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const isPortrait = pageWidth < 240;

  const line1 = DEFAULT_SCHOOL_IDENTITY.majelisLine1;
  const line2 = DEFAULT_SCHOOL_IDENTITY.majelisLine2;
  const line3 = DEFAULT_SCHOOL_IDENTITY.pcmLine;
  const schoolLine = school.kopSchoolName;
  const addrLine = school.kopAddress;

  const topFontSize = isPortrait ? 9.5 : 10.8;
  const schoolFontSize = isPortrait ? 13 : 14.8;
  const contactFontSize = isPortrait ? 8 : 8.8;

  // Measure widest line in text block to horizontally center the combined [Seal + Text] lockup
  doc.setFont('times', 'normal');
  doc.setFontSize(topFontSize);
  const w1 = doc.getTextWidth(line1);
  const w2 = doc.getTextWidth(line2);
  const w3 = doc.getTextWidth(line3);

  doc.setFont('times', 'bold');
  doc.setFontSize(schoolFontSize);
  const w4 = doc.getTextWidth(schoolLine);

  doc.setFont('times', 'normal');
  doc.setFontSize(contactFontSize);
  const w5 = doc.getTextWidth(addrLine);
  const prefixText = `Telepon ${school.phone}, email : `;
  const midText = ', web : ';
  const fullContactText = `${prefixText}${school.email}${midText}${school.website}`;
  const w6 = doc.getTextWidth(fullContactText);

  const textBlockWidth = Math.max(w1, w2, w3, w4, w5, w6);
  const logoSize = isPortrait ? 21 : 25;
  const gap = isPortrait ? 4 : 6;
  const totalLockupWidth = Math.min(pageWidth - marginX * 2, logoSize + gap + textBlockWidth);
  const lockupStartX = (pageWidth - totalLockupWidth) / 2;

  const logoX = lockupStartX;
  const logoY = 11.5;
  if (sealPng) {
    doc.addImage(sealPng, 'PNG', logoX, logoY, logoSize, logoSize);
  } else {
    drawPdfSchoolLogoFallback(
      doc,
      logoX + logoSize / 2,
      logoY + logoSize / 2,
      logoSize / 2
    );
  }

  const textBlockLeft = logoX + logoSize + gap;
  const textAreaWidth = totalLockupWidth - logoSize - gap;
  const textCenterX = textBlockLeft + textAreaWidth / 2;

  doc.setTextColor(15, 23, 42);
  doc.setFont('times', 'normal');
  doc.setFontSize(topFontSize);
  doc.text(line1, textCenterX, 15, { align: 'center', maxWidth: textAreaWidth });
  doc.text(line2, textCenterX, 19.3, { align: 'center', maxWidth: textAreaWidth });
  doc.text(line3, textCenterX, 23.6, { align: 'center', maxWidth: textAreaWidth });

  doc.setFont('times', 'bold');
  doc.setFontSize(schoolFontSize);
  doc.text(schoolLine, textCenterX, 28.8, { align: 'center', maxWidth: textAreaWidth });

  doc.setFont('times', 'normal');
  doc.setFontSize(contactFontSize);
  doc.setTextColor(15, 23, 42);
  doc.text(addrLine, textCenterX, 32.8, { align: 'center', maxWidth: textAreaWidth });

  // Draw contact line with blue underlined email & website
  const contactY = 36.7;
  const prefixW = doc.getTextWidth(prefixText);
  const emailW = doc.getTextWidth(school.email);
  const midW = doc.getTextWidth(midText);
  const webW = doc.getTextWidth(school.website);
  const contactTotalW = prefixW + emailW + midW + webW;

  if (contactTotalW <= textAreaWidth + 2) {
    let curX = textCenterX - contactTotalW / 2;
    doc.setTextColor(15, 23, 42);
    doc.text(prefixText, curX, contactY);
    curX += prefixW;

    doc.setTextColor(29, 78, 216);
    doc.setDrawColor(29, 78, 216);
    doc.setLineWidth(0.2);
    doc.text(school.email, curX, contactY);
    doc.line(curX, contactY + 0.6, curX + emailW, contactY + 0.6);
    curX += emailW;

    doc.setTextColor(15, 23, 42);
    doc.text(midText, curX, contactY);
    curX += midW;

    doc.setTextColor(29, 78, 216);
    doc.text(school.website, curX, contactY);
    doc.line(curX, contactY + 0.6, curX + webW, contactY + 0.6);
  } else {
    doc.setTextColor(15, 23, 42);
    doc.text(fullContactText, textCenterX, contactY, {
      align: 'center',
      maxWidth: textAreaWidth,
    });
  }

  // Double Steel-Blue Hairline Rule (#335C81 = RGB 51, 92, 129)
  const dividerY = 40.5;
  doc.setDrawColor(51, 92, 129);
  doc.setLineWidth(0.65);
  doc.line(marginX, dividerY, pageWidth - marginX, dividerY);
  doc.setLineWidth(0.25);
  doc.line(marginX, dividerY + 1.15, pageWidth - marginX, dividerY + 1.15);

  return dividerY + 8.5;
}

export async function generateRekapPdf(options: {
  rows: EnrollmentAssessment[];
  schoolSetting: SchoolSetting | null;
  signatureStampSetting?: SignatureStampSetting | null;
  paperSize?: ReportPaperSize;
  period: AcademicPeriod;
  curriculumFormat: CurriculumType;
  signerName?: string;
  signerNip?: string;
  isAllExtracurriculars?: boolean;
  coordinatorName?: string;
  coordinatorNip?: string;
  supervisorName?: string;
  supervisorNip?: string;
  extracurriculars?: Extracurricular[];
}): Promise<void> {
  const {
    rows,
    schoolSetting,
    signatureStampSetting = null,
    paperSize,
    period,
    curriculumFormat,
    signerName,
    signerNip,
    isAllExtracurriculars = false,
    coordinatorName,
    coordinatorNip,
    supervisorName,
    supervisorNip,
    extracurriculars = [],
  } = options;
  if (rows.length === 0) return;

  const clubMap = new Map(extracurriculars.map((ek) => [ek.id, ek]));
  const school = getSchoolHeaderSummary(schoolSetting);
  const [sealPng, sigBundle] = await Promise.all([
    getSchoolSealPngDataUrl(),
    resolvePdfSignatureBundle(signatureStampSetting),
  ]);

  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: resolvePdfPaperFormat(paperSize, signatureStampSetting),
  }) as JsPdfWithTable;
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 14;

  const titleStartY = drawSchoolKop(doc, school, marginX, sealPng);

  doc.setFont('times', 'normal');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text(`Rekapitulasi Nilai Ekstrakurikuler (${curriculumFormat})`, pageWidth / 2, titleStartY, {
    align: 'center',
  });
  doc.text(
    `Tahun Ajaran ${period.year} \u2013 Semester ${period.semester}`,
    pageWidth / 2,
    titleStartY + 5.2,
    { align: 'center' }
  );

  const tableStartY = titleStartY + 10.5;
  const isK13 = curriculumFormat === 'Kurikulum 2013';
  const head = [
    isK13
      ? [
          'No',
          'NIS',
          'Nama Siswa',
          'Kelas',
          'Ekstrakurikuler',
          'Presensi (H/S/I/A)',
          'Nilai',
          'Predikat',
          'Deskripsi Capaian',
        ]
      : [
          'No',
          'NIS',
          'Nama Siswa',
          'Kelas',
          'Ekstrakurikuler',
          'Presensi (H/S/I/A)',
          'Predikat',
          'Deskripsi Capaian',
        ],
  ];

  const body = rows.map((row, idx) => {
    const predicateText = isK13
      ? `${row.predicate} (${getPredicateLabel(row.predicate)})`
      : getPredicateLabel(row.predicate);
    const club = clubMap.get(row.ekskulId);
    const indSummary = hasPositiveIndicatorScores(row.indicatorScores)
      ? formatIndicatorScoresSummary(
          resolveExtracurricularIndicators(row.ekskulName, club?.indicators),
          row.indicatorScores
        )
      : '';
    const ekskulLabel = indSummary ? `${row.ekskulName}\n(${indSummary})` : row.ekskulName;
    const base = [
      String(idx + 1),
      row.studentNis,
      row.studentName,
      row.studentClass,
      ekskulLabel,
      formatAttendanceBreakdown(row),
    ];
    if (isK13) {
      base.push(row.finalScore > 0 ? row.finalScore.toFixed(1) : '-');
    }
    base.push(predicateText, row.description || '-');
    return base;
  });

  autoTable(doc, {
    startY: tableStartY,
    head,
    body,
    theme: 'grid',
    showHead: 'firstPage',
    styles: {
      font: 'times',
      fontSize: 9,
      cellPadding: { top: 2.8, right: 2.8, bottom: 2.8, left: 2.8 },
      textColor: [15, 23, 42],
      lineColor: [203, 213, 225],
      lineWidth: 0.2,
      valign: 'middle',
    },
    headStyles: {
      fillColor: [30, 58, 138],
      textColor: [255, 255, 255],
      font: 'times',
      fontStyle: 'bold',
      fontSize: 9,
      halign: 'center',
      valign: 'middle',
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles: isK13
      ? {
          0: { halign: 'center', cellWidth: 10 },
          1: { halign: 'center', cellWidth: 20 },
          2: { halign: 'left', cellWidth: 44 },
          3: { halign: 'center', cellWidth: 18 },
          4: { halign: 'left', cellWidth: 30 },
          5: { halign: 'left', cellWidth: 40 },
          6: { halign: 'center', cellWidth: 14 },
          7: { halign: 'left', cellWidth: 27 },
          8: { halign: 'left', cellWidth: 'auto' },
        }
      : {
          0: { halign: 'center', cellWidth: 11 },
          1: { halign: 'center', cellWidth: 21 },
          2: { halign: 'left', cellWidth: 48 },
          3: { halign: 'center', cellWidth: 19 },
          4: { halign: 'left', cellWidth: 32 },
          5: { halign: 'left', cellWidth: 42 },
          6: { halign: 'left', cellWidth: 28 },
          7: { halign: 'left', cellWidth: 'auto' },
        },
    margin: { top: 14, left: marginX, right: marginX, bottom: 14 },
  });

  let finalY = (doc.lastAutoTable?.finalY ?? 40) + 10;
  if (finalY + 38 > pageHeight - 10) {
    doc.addPage();
    finalY = 22;
  }

  const contentWidth = pageWidth - marginX * 2;
  const todayFormatted = formatIndonesianWeekdayDate(new Date());

  doc.setFont('times', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.setDrawColor(15, 23, 42);

  if (isAllExtracurriculars) {
    const leftCenterX = marginX + contentWidth * 0.166;
    const midCenterX = marginX + contentWidth * 0.5;
    const rightCenterX = marginX + contentWidth * 0.834;

    const resolvedSupervisorName =
      supervisorName?.trim() ||
      school.curriculumManagerName ||
      DEFAULT_SCHOOL_IDENTITY.defaultCurriculumManagerName;
    const resolvedSupervisorNbm = formatOptionalNbm(
      supervisorNip ?? school.curriculumManagerNbm
    );
    const resolvedCoordinatorName =
      coordinatorName?.trim() ||
      school.coordinatorName ||
      signerName?.trim() ||
      DEFAULT_SCHOOL_IDENTITY.defaultCoordinatorName;
    const resolvedCoordinatorNbm = formatSignerNbm(
      coordinatorNip ?? (school.coordinatorNbm || signerNip)
    );

    // Left signature column (Principal)
    doc.text('Mengetahui,', leftCenterX, finalY, { align: 'center' });
    doc.text('Principal', leftCenterX, finalY + 4.8, { align: 'center' });
    drawPdfSignatureSlot(doc, sigBundle, 'principal', leftCenterX, finalY + 14.2, true);
    drawCenteredTextWithUnderline(doc, school.principalName, leftCenterX, finalY + 24);
    doc.text(school.principalNbm, leftCenterX, finalY + 28.8, { align: 'center' });

    // Center signature column (National Curriculum Manager - Supervisor)
    doc.text('Supervisor,', midCenterX, finalY, { align: 'center' });
    doc.text('National Curriculum Manager', midCenterX, finalY + 4.8, { align: 'center' });
    drawPdfSignatureSlot(doc, sigBundle, 'curriculumManager', midCenterX, finalY + 14.2, false);
    drawCenteredTextWithUnderline(doc, resolvedSupervisorName, midCenterX, finalY + 24);
    if (resolvedSupervisorNbm) {
      doc.text(resolvedSupervisorNbm, midCenterX, finalY + 28.8, { align: 'center' });
    }

    // Right signature column (Extracurricular Division - Coordinator)
    doc.text(`Dicetak ${todayFormatted}`, rightCenterX, finalY, { align: 'center' });
    doc.text('Extracurricular Division', rightCenterX, finalY + 4.8, { align: 'center' });
    drawCenteredTextWithUnderline(doc, resolvedCoordinatorName, rightCenterX, finalY + 24);
    doc.text(resolvedCoordinatorNbm, rightCenterX, finalY + 28.8, { align: 'center' });
  } else {
    const leftCenterX = marginX + contentWidth * 0.25;
    const rightCenterX = marginX + contentWidth * 0.75;

    // Left signature column (Principal)
    doc.text('Mengetahui,', leftCenterX, finalY, { align: 'center' });
    doc.text('Principal', leftCenterX, finalY + 4.8, { align: 'center' });
    drawPdfSignatureSlot(doc, sigBundle, 'principal', leftCenterX, finalY + 14.2, true);
    drawCenteredTextWithUnderline(doc, school.principalName, leftCenterX, finalY + 24);
    doc.text(school.principalNbm, leftCenterX, finalY + 28.8, { align: 'center' });

    // Right signature column (Koordinator / Pembina)
    doc.text(`Dicetak ${todayFormatted}`, rightCenterX, finalY, { align: 'center' });
    doc.text('Koordinator / Pembina Ekstrakurikuler', rightCenterX, finalY + 4.8, {
      align: 'center',
    });
    drawCenteredTextWithUnderline(
      doc,
      signerName || school.coordinatorName || DEFAULT_SCHOOL_IDENTITY.defaultCoordinatorName,
      rightCenterX,
      finalY + 24
    );
    doc.text(formatSignerNbm(signerNip || school.coordinatorNbm), rightCenterX, finalY + 28.8, {
      align: 'center',
    });
  }

  const safeDate = new Date().toISOString().slice(0, 10);
  doc.save(`rekap_ekskul_${period.year}_${safeDate}.pdf`);
}

export async function generateStudentRaporPdf(options: {
  rows: EnrollmentAssessment[];
  schoolSetting: SchoolSetting | null;
  signatureStampSetting?: SignatureStampSetting | null;
  paperSize?: ReportPaperSize;
  period: AcademicPeriod;
  curriculumFormat: CurriculumType;
  signerName?: string;
  signerNip?: string;
  supervisorName?: string;
  supervisorNip?: string;
  students?: Student[];
  classLabel?: string;
  filenamePrefix?: string;
  extracurriculars?: Extracurricular[];
}): Promise<void> {
  const {
    rows,
    schoolSetting,
    signatureStampSetting = null,
    paperSize,
    period,
    supervisorName,
    supervisorNip,
    students = [],
    classLabel,
    filenamePrefix,
  } = options;
  if (rows.length === 0) return;

  const school = getSchoolHeaderSummary(schoolSetting);
  const [sealPng, sigBundle] = await Promise.all([
    getSchoolSealPngDataUrl(),
    resolvePdfSignatureBundle(signatureStampSetting),
  ]);

  const studentById = new Map<string, Student>();
  const studentByNis = new Map<string, Student>();
  for (const st of students) {
    studentById.set(st.id, st);
    if (st.nis) studentByNis.set(st.nis.trim(), st);
  }

  const grouped = new Map<
    string,
    {
      studentName: string;
      studentNis: string;
      studentNisn: string;
      studentClass: string;
      items: EnrollmentAssessment[];
    }
  >();

  for (const row of rows) {
    const existing = grouped.get(row.studentId);
    if (existing) {
      existing.items.push(row);
    } else {
      const matchedStudent =
        studentById.get(row.studentId) || studentByNis.get((row.studentNis || '').trim());
      grouped.set(row.studentId, {
        studentName: row.studentName,
        studentNis: row.studentNis,
        studentNisn: matchedStudent?.nisn?.trim() || '-',
        studentClass: row.studentClass,
        items: [row],
      });
    }
  }

  const studentsList = Array.from(grouped.values()).sort((a, b) =>
    a.studentName.localeCompare(b.studentName, 'id')
  );

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: resolvePdfPaperFormat(paperSize, signatureStampSetting),
  }) as JsPdfWithTable;
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const contentMarginX = 14.5;
  const contentWidth = pageWidth - contentMarginX * 2;
  const centerX = pageWidth / 2;

  const reportCity = extractReportCity(school.address);
  const reportDate = formatIndonesianDate(new Date());

  const cleanSupervisorArg = (supervisorName || '').trim();
  const resolvedManagerName =
    school.curriculumManagerName ||
    (cleanSupervisorArg &&
    cleanSupervisorArg !== DEFAULT_SCHOOL_IDENTITY.defaultCurriculumManagerName
      ? cleanSupervisorArg
      : '') ||
    'Okasoviana, S.Pd.';

  const rawManagerNbm =
    school.curriculumManagerName
      ? school.curriculumManagerNbm
      : cleanSupervisorArg &&
          cleanSupervisorArg !== DEFAULT_SCHOOL_IDENTITY.defaultCurriculumManagerName
        ? supervisorNip || school.curriculumManagerNbm
        : 'NBM. 1310 4421';
  const resolvedManagerNbm = formatOptionalNbm(rawManagerNbm);

  studentsList.forEach((student, studentIdx) => {
    if (studentIdx > 0) {
      doc.addPage();
    }

    // Centered Header Block
    doc.setTextColor(0, 0, 0);
    doc.setFont('times', 'bold');
    doc.setFontSize(10.5);
    doc.text('MUHAMMADIYAH BILINGUAL FULLDAY SCHOOL', centerX, 20.5, { align: 'center' });
    doc.text('AL ADZKIYA PRIMARY SCHOOL', centerX, 25.0, { align: 'center' });

    doc.setFontSize(13);
    doc.text('STUDENT ACADEMIC REPORT', centerX, 30.3, { align: 'center' });

    const logoSize = 26;
    const logoX = centerX - logoSize / 2;
    const logoY = 33.5;
    if (sealPng) {
      doc.addImage(sealPng, 'PNG', logoX, logoY, logoSize, logoSize);
    } else {
      drawPdfSchoolLogoFallback(doc, centerX, logoY + logoSize / 2, logoSize / 2);
    }

    doc.setTextColor(0, 0, 0);
    doc.setFont('times', 'normal');
    doc.setFontSize(10.5);
    doc.text('NATIONAL CURRICULUM PROGRAM', centerX, 64.5, { align: 'center' });

    doc.setFont('times', 'bold');
    doc.setFontSize(13);
    doc.text('SPECIALIZATION EXTRACURRICULAR', centerX, 70.2, { align: 'center' });

    // Centered Student Name Block
    doc.setFont('times', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(0, 0, 0);
    doc.text('Nama :', centerX, 87.5, { align: 'center' });

    doc.setFont('times', 'bold');
    doc.setFontSize(13.5);
    doc.setTextColor(43, 91, 132);
    const upperName = (student.studentName || '-').toUpperCase();
    const wrappedName = doc.splitTextToSize(upperName, contentWidth);
    doc.text(wrappedName, centerX, 93.5, { align: 'center' });

    const extraNameOffset = Math.max(0, wrappedName.length - 1) * 5.2;
    const metaY = 102.5 + extraNameOffset;

    // 2-Column Student Identity Metadata
    doc.setFont('times', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(0, 0, 0);

    const leftLabelX = contentMarginX;
    const leftValueX = contentMarginX + 48;
    doc.text('Student ID Number', leftLabelX, metaY);
    doc.text(`: ${student.studentNis || '-'}`, leftValueX, metaY);

    doc.text('National Student ID Number', leftLabelX, metaY + 4.8);
    doc.text(`: ${student.studentNisn || '-'}`, leftValueX, metaY + 4.8);

    const rightLabelX = contentMarginX + 109;
    const rightValueX = rightLabelX + 27;
    doc.text('Grade/ Semester', rightLabelX, metaY);
    doc.text(`: ${student.studentClass || '-'}/ ${period.semester}`, rightValueX, metaY);

    doc.text('Academic year', rightLabelX, metaY + 4.8);
    doc.text(`: ${period.year}`, rightValueX, metaY + 4.8);

    // 3-Column Assessment Table
    const head = [['EKSTRAKURIKULER', 'PREDIKAT', 'KETERANGAN']];
    const body = student.items.map((item) => {
      const predicateText =
        item.predicate === '-' ? 'Belum Dinilai' : getPredicateLabel(item.predicate);
      return [item.ekskulName, predicateText, item.description || '-'];
    });

    const minCellHeight =
      student.items.length <= 2 ? 31 : student.items.length === 3 ? 22 : 14;

    autoTable(doc, {
      startY: metaY + 8.5,
      head,
      body,
      theme: 'grid',
      showHead: 'firstPage',
      styles: {
        font: 'times',
        fontSize: 9.5,
        cellPadding: { top: 2.2, right: 2.4, bottom: 3.5, left: 2.2 },
        textColor: [0, 0, 0],
        fillColor: [255, 255, 255],
        lineColor: [191, 200, 212],
        lineWidth: 0.25,
        valign: 'top',
        minCellHeight,
      },
      headStyles: {
        fillColor: [221, 227, 234],
        textColor: [0, 0, 0],
        font: 'times',
        fontStyle: 'bold',
        fontSize: 9.5,
        halign: 'center',
        valign: 'middle',
        lineColor: [191, 200, 212],
        lineWidth: 0.25,
        minCellHeight: 8.5,
        cellPadding: { top: 2.2, right: 2.2, bottom: 2.2, left: 2.2 },
      },
      columnStyles: {
        0: { halign: 'left', cellWidth: 49 },
        1: { halign: 'left', cellWidth: 31 },
        2: { halign: 'left', cellWidth: contentWidth - 80 },
      },
      margin: {
        top: 16,
        left: contentMarginX,
        right: contentMarginX,
        bottom: 16,
      },
    });

    let sigY = (doc.lastAutoTable?.finalY ?? 176) + 10;
    if (sigY + 34 > pageHeight - 14) {
      doc.addPage();
      sigY = 24;
    }

    const leftSigCenterX = contentMarginX + contentWidth * 0.23;
    const rightSigCenterX = contentMarginX + contentWidth * 0.75;

    doc.setFont('times', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(0, 0, 0);
    doc.setDrawColor(0, 0, 0);

    // Left column (Principal + Optional Digital Stamp)
    doc.text('Principal', leftSigCenterX, sigY + 4.8, { align: 'center' });
    drawPdfSignatureSlot(doc, sigBundle, 'principal', leftSigCenterX, sigY + 14.5, true);
    doc.setFont('times', 'bold');
    drawCenteredTextWithUnderline(doc, school.principalName, leftSigCenterX, sigY + 25.5, 0.3);
    doc.setFont('times', 'normal');
    doc.text(school.principalNbm, leftSigCenterX, sigY + 30, { align: 'center' });

    // Right column (City, Date + National Curriculum Manager)
    doc.text(`${reportCity}, ${reportDate}`, rightSigCenterX, sigY, { align: 'center' });
    doc.text('National Curriculum Manager', rightSigCenterX, sigY + 4.8, { align: 'center' });
    drawPdfSignatureSlot(
      doc,
      sigBundle,
      'curriculumManager',
      rightSigCenterX,
      sigY + 14.5,
      false
    );
    doc.setFont('times', 'bold');
    drawCenteredTextWithUnderline(doc, resolvedManagerName, rightSigCenterX, sigY + 25.5, 0.3);
    doc.setFont('times', 'normal');
    if (resolvedManagerNbm) {
      doc.text(resolvedManagerNbm, rightSigCenterX, sigY + 30, { align: 'center' });
    }
  });

  const safeDate = new Date().toISOString().slice(0, 10);
  const cleanClassSlug = classLabel
    ? `kelas_${classLabel.trim().replace(/\s+/g, '_').replace(/[^a-zA-Z0-9_-]/g, '')}`
    : '';
  const singleStudentSlug = cleanClassSlug
    ? cleanClassSlug
    : studentsList.length === 1
      ? studentsList[0].studentNis.replace(/[^a-zA-Z0-9_-]/g, '')
      : 'semua_siswa';
  doc.save(`${filenamePrefix || 'rapor_ekskul'}_${singleStudentSlug}_${period.year}_${safeDate}.pdf`);
}

/**
 * Rapor Kokurikuler (Format e-Rapor SD Kurikulum Merdeka — Projek P5 / Profil Lulusan)
 * Menampilkan identitas siswa, projek, matriks Dimensi/Sub-Elemen (BB | MB | BSH | SB), Catatan Proses,
 * serta tanda tangan resmi Principal, National Curriculum Manager, dan Fasilitator/Wali Kelas.
 */
export async function generateKokurikulerRaporPdf(options: {
  assessments: KokurikulerAssessment[];
  projects: KokurikulerProject[];
  schoolSetting: SchoolSetting | null;
  signatureStampSetting?: SignatureStampSetting | null;
  paperSize?: ReportPaperSize;
  period: AcademicPeriod;
  signerName?: string;
  signerNip?: string;
  classLabel?: string;
  filenamePrefix?: string;
}): Promise<void> {
  const {
    assessments,
    projects,
    schoolSetting,
    signatureStampSetting = null,
    paperSize,
    period,
    signerName,
    signerNip,
    classLabel,
    filenamePrefix,
  } = options;
  if (assessments.length === 0) return;

  const projectMap = new Map(projects.map((p) => [p.id, p]));
  const school = getSchoolHeaderSummary(schoolSetting);
  const [sealPng, sigBundle] = await Promise.all([
    getSchoolSealPngDataUrl(),
    resolvePdfSignatureBundle(signatureStampSetting),
  ]);

  const grouped = new Map<
    string,
    {
      studentName: string;
      studentNis: string;
      studentClass: string;
      phase: string;
      items: KokurikulerAssessment[];
    }
  >();

  for (const row of assessments) {
    const existing = grouped.get(row.studentId);
    if (existing) {
      existing.items.push(row);
    } else {
      grouped.set(row.studentId, {
        studentName: row.studentName,
        studentNis: row.studentNis,
        studentClass: row.studentClass,
        phase: row.phase,
        items: [row],
      });
    }
  }

  const studentsList = Array.from(grouped.values()).sort((a, b) =>
    a.studentName.localeCompare(b.studentName, 'id')
  );

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: resolvePdfPaperFormat(paperSize, signatureStampSetting),
  }) as JsPdfWithTable;
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 14;
  const todayFormatted = formatIndonesianWeekdayDate(new Date());

  studentsList.forEach((student, studentIdx) => {
    if (studentIdx > 0) doc.addPage();

    let cursorY = drawSchoolKop(doc, school, marginX, sealPng);

    doc.setFont('times', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text('RAPOR PROJEK PENGUATAN PROFIL PELAJAR / KOKURIKULER', pageWidth / 2, cursorY, {
      align: 'center',
    });
    doc.setFont('times', 'normal');
    doc.setFontSize(10);
    doc.text(
      `Tahun Ajaran ${period.year} \u2013 Semester ${period.semester}`,
      pageWidth / 2,
      cursorY + 5,
      { align: 'center' }
    );

    const infoY = cursorY + 12;
    doc.setFontSize(9.5);
    doc.text('Nama Peserta Didik', marginX, infoY);
    doc.text(`: ${student.studentName}`, marginX + 35, infoY);
    doc.text('NIS', marginX, infoY + 5.2);
    doc.text(`: ${student.studentNis}`, marginX + 35, infoY + 5.2);
    doc.text('Kelas', marginX, infoY + 10.4);
    doc.text(`: ${student.studentClass}`, marginX + 35, infoY + 10.4);

    doc.text('Fase', 124, infoY);
    doc.text(`: ${student.phase}`, 148, infoY);
    doc.text('Tahun Ajaran', 124, infoY + 5.2);
    doc.text(`: ${period.year}`, 148, infoY + 5.2);
    doc.text('Semester', 124, infoY + 10.4);
    doc.text(`: ${period.semester}`, 148, infoY + 10.4);

    cursorY = infoY + 17;

    student.items.forEach((assessment, projIdx) => {
      const project = projectMap.get(assessment.projectId);
      const activities = resolveKokurikulerActivities(project);
      const dims = project?.dimensions?.length
        ? project.dimensions
        : Object.keys(assessment.dimensionScores || {});

      if (cursorY + 45 > pageHeight - 20) {
        doc.addPage();
        cursorY = 18;
      }

      doc.setFont('times', 'bold');
      doc.setFontSize(10);
      doc.setTextColor(30, 58, 138);
      doc.text(
        `Kegiatan ${projIdx + 1}: ${assessment.projectTitle}`,
        marginX,
        cursorY
      );
      doc.setFont('times', 'normal');
      doc.setFontSize(8.8);
      doc.setTextColor(71, 85, 105);
      const descText =
        activities.length > 1
          ? `Tema: ${assessment.projectTheme} · Daftar Kegiatan: ${activities
              .map(
                (act, idx) =>
                  `${idx + 1}. ${act.name}${act.finalGoal ? ` (Tujuan Akhir: ${act.finalGoal})` : ''}`
              )
              .join(' | ')}`
          : activities[0]?.finalGoal || project?.description
          ? `Tema: ${assessment.projectTheme} · Tujuan Akhir: ${activities[0]?.finalGoal || project?.description}`
          : `Tema: ${assessment.projectTheme}`;
      const wrappedDesc = doc.splitTextToSize(descText, pageWidth - marginX * 2) as string[];
      doc.text(wrappedDesc, marginX, cursorY + 4.4);
      cursorY += 4.4 + wrappedDesc.length * 3.8 + 1.5;

      const body = dims.map((raw) => {
        const parsed = parseKokurikulerDimension(raw);
        const val = assessment.dimensionScores?.[raw] || '-';
        return [
          `${parsed.dimension}\n${parsed.subElement}`,
          parsed.target,
          val === 'BB' ? 'v' : '',
          val === 'MB' ? 'v' : '',
          val === 'BSH' ? 'v' : '',
          val === 'SB' ? 'v' : '',
        ];
      });

      autoTable(doc, {
        startY: cursorY,
        head: [['Dimensi & Sub-Elemen', 'Target Capaian Fase', 'BB', 'MB', 'BSH', 'SB']],
        body,
        theme: 'grid',
        styles: {
          font: 'times',
          fontSize: 8.5,
          cellPadding: { top: 2.3, right: 2.3, bottom: 2.3, left: 2.3 },
          textColor: [15, 23, 42],
          lineColor: [203, 213, 225],
          lineWidth: 0.2,
          valign: 'middle',
        },
        headStyles: {
          fillColor: [30, 58, 138],
          textColor: [255, 255, 255],
          font: 'times',
          fontStyle: 'bold',
          fontSize: 8.5,
          halign: 'center',
        },
        columnStyles: {
          0: { halign: 'left', cellWidth: 52 },
          1: { halign: 'left', cellWidth: 'auto' },
          2: { halign: 'center', cellWidth: 11, fontStyle: 'bold' },
          3: { halign: 'center', cellWidth: 11, fontStyle: 'bold' },
          4: { halign: 'center', cellWidth: 12, fontStyle: 'bold' },
          5: { halign: 'center', cellWidth: 11, fontStyle: 'bold' },
        },
        margin: { top: 14, left: marginX, right: marginX, bottom: 16 },
      });

      cursorY = (doc.lastAutoTable?.finalY ?? cursorY + 20) + 3.5;

      const noteBody = [
        [
          assessment.processNote ||
            `Capaian umum: ${getKokurikulerScaleLabel(assessment.overallPredicate)}.`,
        ],
      ];
      autoTable(doc, {
        startY: cursorY,
        head: [['Catatan Proses']],
        body: noteBody,
        theme: 'grid',
        styles: {
          font: 'times',
          fontSize: 8.8,
          cellPadding: { top: 2.5, right: 3, bottom: 2.5, left: 3 },
          textColor: [15, 23, 42],
          lineColor: [203, 213, 225],
          lineWidth: 0.2,
        },
        headStyles: {
          fillColor: [241, 245, 249],
          textColor: [15, 23, 42],
          font: 'times',
          fontStyle: 'bold',
          fontSize: 8.8,
        },
        margin: { top: 14, left: marginX, right: marginX, bottom: 16 },
      });

      cursorY = (doc.lastAutoTable?.finalY ?? cursorY + 14) + 7;
    });

    if (cursorY + 38 > pageHeight - 12) {
      doc.addPage();
      cursorY = 20;
    }

    doc.setFont('times', 'normal');
    doc.setFontSize(8.2);
    doc.setTextColor(71, 85, 105);
    doc.text(
      'Keterangan Skala: BB = Belum Berkembang | MB = Mulai Berkembang | BSH = Berkembang Sesuai Harapan | SB = Sangat Berkembang',
      marginX,
      cursorY
    );

    const sigY = cursorY + 8;
    const contentWidth = pageWidth - marginX * 2;
    const leftCenterX = marginX + contentWidth * 0.25;
    const rightCenterX = marginX + contentWidth * 0.75;

    doc.setFont('times', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    doc.setDrawColor(15, 23, 42);

    doc.text('Mengetahui,', leftCenterX, sigY, { align: 'center' });
    doc.text('Principal', leftCenterX, sigY + 4.8, { align: 'center' });
    drawPdfSignatureSlot(doc, sigBundle, 'principal', leftCenterX, sigY + 13.8, true);
    drawCenteredTextWithUnderline(doc, school.principalName, leftCenterX, sigY + 23);
    doc.text(school.principalNbm, leftCenterX, sigY + 27.8, { align: 'center' });

    doc.text(`Dicetak ${todayFormatted}`, rightCenterX, sigY, { align: 'center' });
    doc.text('Fasilitator / Wali Kelas', rightCenterX, sigY + 4.8, { align: 'center' });
    drawCenteredTextWithUnderline(
      doc,
      signerName || school.coordinatorName || DEFAULT_SCHOOL_IDENTITY.defaultCoordinatorName,
      rightCenterX,
      sigY + 23
    );
    doc.text(
      formatSignerNbm(signerNip || school.coordinatorNbm),
      rightCenterX,
      sigY + 27.8,
      { align: 'center' }
    );
  });

  const safeDate = new Date().toISOString().slice(0, 10);
  const cleanClassSlug = classLabel
    ? `kelas_${classLabel.trim().replace(/\s+/g, '_').replace(/[^a-zA-Z0-9_-]/g, '')}`
    : '';
  const slug = cleanClassSlug
    ? cleanClassSlug
    : studentsList.length === 1
      ? studentsList[0].studentNis.replace(/[^a-zA-Z0-9_-]/g, '')
      : 'semua_siswa';
  doc.save(`${filenamePrefix || 'rapor_kokurikuler'}_${slug}_${period.year}_${safeDate}.pdf`);
}

export async function generateKokurikulerRekapPdf(options: {
  assessments: KokurikulerAssessment[];
  project: KokurikulerProject | null;
  schoolSetting: SchoolSetting | null;
  signatureStampSetting?: SignatureStampSetting | null;
  paperSize?: ReportPaperSize;
  period: AcademicPeriod;
  signerName?: string;
  signerNip?: string;
}): Promise<void> {
  const {
    assessments,
    project,
    schoolSetting,
    signatureStampSetting = null,
    paperSize,
    period,
    signerName,
    signerNip,
  } = options;
  if (assessments.length === 0) return;

  const school = getSchoolHeaderSummary(schoolSetting);
  const [sealPng, sigBundle] = await Promise.all([
    getSchoolSealPngDataUrl(),
    resolvePdfSignatureBundle(signatureStampSetting),
  ]);

  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: resolvePdfPaperFormat(paperSize, signatureStampSetting),
  }) as JsPdfWithTable;
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 14;

  const titleStartY = drawSchoolKop(doc, school, marginX, sealPng);
  doc.setFont('times', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text(
    project
      ? `Rekapitulasi Penilaian Kokurikuler: ${project.title}`
      : 'Rekapitulasi Penilaian Kokurikuler (e-Rapor Kurikulum Merdeka)',
    pageWidth / 2,
    titleStartY,
    { align: 'center' }
  );
  doc.setFont('times', 'normal');
  doc.setFontSize(10);
  doc.text(
    project
      ? `Tema: ${project.theme} · ${project.phase} · Tahun Ajaran ${period.year} – Semester ${period.semester}`
      : `Tahun Ajaran ${period.year} – Semester ${period.semester}`,
    pageWidth / 2,
    titleStartY + 5.2,
    { align: 'center' }
  );

  const body = assessments.map((row, idx) => {
    const dims = project?.dimensions?.length
      ? project.dimensions
      : Object.keys(row.dimensionScores || {});
    const summaryDims = dims
      .map((raw) => {
        const parsed = parseKokurikulerDimension(raw);
        const val = row.dimensionScores?.[raw] || '-';
        return `${parsed.subElement}: ${val}`;
      })
      .join(' · ');
    return [
      String(idx + 1),
      row.studentNis,
      row.studentName,
      row.studentClass,
      summaryDims || '-',
      row.overallPredicate === '-'
        ? 'Belum Dinilai'
        : `${row.overallPredicate} (${getKokurikulerScaleLabel(row.overallPredicate)})`,
      row.processNote || '-',
    ];
  });

  autoTable(doc, {
    startY: titleStartY + 10.5,
    head: [
      [
        'No',
        'NIS',
        'Nama Siswa',
        'Kelas',
        'Capaian Dimensi / Sub-Elemen',
        'Predikat Umum',
        'Catatan Proses',
      ],
    ],
    body,
    theme: 'grid',
    showHead: 'firstPage',
    styles: {
      font: 'times',
      fontSize: 8.5,
      cellPadding: { top: 2.5, right: 2.5, bottom: 2.5, left: 2.5 },
      textColor: [15, 23, 42],
      lineColor: [203, 213, 225],
      lineWidth: 0.2,
      valign: 'middle',
    },
    headStyles: {
      fillColor: [30, 58, 138],
      textColor: [255, 255, 255],
      font: 'times',
      fontStyle: 'bold',
      fontSize: 8.8,
      halign: 'center',
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles: {
      0: { halign: 'center', cellWidth: 10 },
      1: { halign: 'center', cellWidth: 18 },
      2: { halign: 'left', cellWidth: 44 },
      3: { halign: 'center', cellWidth: 18 },
      4: { halign: 'left', cellWidth: 66 },
      5: { halign: 'left', cellWidth: 32 },
      6: { halign: 'left', cellWidth: 'auto' },
    },
    margin: { top: 14, left: marginX, right: marginX, bottom: 14 },
  });

  let finalY = (doc.lastAutoTable?.finalY ?? 40) + 10;
  if (finalY + 38 > pageHeight - 10) {
    doc.addPage();
    finalY = 22;
  }

  const contentWidth = pageWidth - marginX * 2;
  const leftCenterX = marginX + contentWidth * 0.166;
  const midCenterX = marginX + contentWidth * 0.5;
  const rightCenterX = marginX + contentWidth * 0.834;
  const todayFormatted = formatIndonesianWeekdayDate(new Date());

  const resolvedSupervisorName =
    school.curriculumManagerName || DEFAULT_SCHOOL_IDENTITY.defaultCurriculumManagerName;
  const resolvedSupervisorNbm = formatOptionalNbm(school.curriculumManagerNbm);

  doc.setFont('times', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.setDrawColor(15, 23, 42);

  doc.text('Mengetahui,', leftCenterX, finalY, { align: 'center' });
  doc.text('Principal', leftCenterX, finalY + 4.8, { align: 'center' });
  drawPdfSignatureSlot(doc, sigBundle, 'principal', leftCenterX, finalY + 14.2, true);
  drawCenteredTextWithUnderline(doc, school.principalName, leftCenterX, finalY + 24);
  doc.text(school.principalNbm, leftCenterX, finalY + 28.8, { align: 'center' });

  doc.text('Supervisor,', midCenterX, finalY, { align: 'center' });
  doc.text('National Curriculum Manager', midCenterX, finalY + 4.8, { align: 'center' });
  drawPdfSignatureSlot(doc, sigBundle, 'curriculumManager', midCenterX, finalY + 14.2, false);
  drawCenteredTextWithUnderline(doc, resolvedSupervisorName, midCenterX, finalY + 24);
  if (resolvedSupervisorNbm) {
    doc.text(resolvedSupervisorNbm, midCenterX, finalY + 28.8, { align: 'center' });
  }

  doc.text(`Dicetak ${todayFormatted}`, rightCenterX, finalY, { align: 'center' });
  doc.text('Koordinator / Fasilitator Kokurikuler', rightCenterX, finalY + 4.8, {
    align: 'center',
  });
  drawCenteredTextWithUnderline(
    doc,
    signerName || project?.facilitatorName || school.coordinatorName || DEFAULT_SCHOOL_IDENTITY.defaultCoordinatorName,
    rightCenterX,
    finalY + 24
  );
  doc.text(formatSignerNbm(signerNip || school.coordinatorNbm), rightCenterX, finalY + 28.8, {
    align: 'center',
  });

  const safeDate = new Date().toISOString().slice(0, 10);
  doc.save(`rekap_kokurikuler_${period.year}_${safeDate}.pdf`);
}

export async function generateRoleKpiPdf(options: {
  report: RoleKpiReport;
  schoolSetting: SchoolSetting | null;
  period: AcademicPeriod;
  signerName?: string;
  signerNip?: string;
}): Promise<void> {
  const { report, schoolSetting, period, signerName, signerNip } = options;
  const school = getSchoolHeaderSummary(schoolSetting);
  const sealPng = await getSchoolSealPngDataUrl();

  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' }) as JsPdfWithTable;
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 14;

  const titleStartY = drawSchoolKop(doc, school, marginX, sealPng);

  doc.setFont('times', 'bold');
  doc.setFontSize(11.5);
  doc.setTextColor(15, 23, 42);
  doc.text(report.reportTitle.toUpperCase(), pageWidth / 2, titleStartY, { align: 'center' });

  doc.setFont('times', 'normal');
  doc.setFontSize(10);
  doc.text(
    `Bidang: ${report.domainLabel} · Role: ${report.roleLabel} · Tahun Ajaran ${period.year} – Semester ${period.semester} · Skor KPI: ${report.overallAttainmentPct}%`,
    pageWidth / 2,
    titleStartY + 5.2,
    { align: 'center' }
  );

  const kpiHead = [
    [
      'Kode',
      'Indikator Kinerja (KPI)',
      'Kategori',
      'Target',
      'Capaian Aktual',
      'Skor',
      'Status KPI',
      'Rekomendasi Tindak Lanjut',
    ],
  ];

  const kpiBody = report.indicators.map((ind) => [
    ind.code,
    ind.title,
    ind.category,
    ind.targetLabel,
    ind.actualLabel,
    `${ind.attainmentPct}%`,
    ind.status,
    ind.recommendation,
  ]);

  autoTable(doc, {
    startY: titleStartY + 10.5,
    head: kpiHead,
    body: kpiBody,
    theme: 'grid',
    showHead: 'firstPage',
    styles: {
      font: 'times',
      fontSize: 8.8,
      cellPadding: { top: 2.5, right: 2.5, bottom: 2.5, left: 2.5 },
      textColor: [15, 23, 42],
      lineColor: [203, 213, 225],
      lineWidth: 0.2,
      valign: 'middle',
    },
    headStyles: {
      fillColor: [17, 76, 90],
      textColor: [255, 255, 255],
      font: 'times',
      fontStyle: 'bold',
      fontSize: 8.8,
      halign: 'center',
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles: {
      0: { halign: 'center', cellWidth: 23 },
      1: { halign: 'left', cellWidth: 52 },
      2: { halign: 'center', cellWidth: 26 },
      3: { halign: 'center', cellWidth: 26 },
      4: { halign: 'left', cellWidth: 36 },
      5: { halign: 'center', cellWidth: 14, fontStyle: 'bold' },
      6: { halign: 'center', cellWidth: 28 },
      7: { halign: 'left', cellWidth: 'auto' },
    },
    margin: { top: 14, left: marginX, right: marginX, bottom: 14 },
  });

  let cursorY = (doc.lastAutoTable?.finalY ?? titleStartY + 40) + 8;

  if (report.breakdownRows.length > 0) {
    if (cursorY + 36 > pageHeight - 14) {
      doc.addPage();
      cursorY = 18;
    }

    doc.setFont('times', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(15, 23, 42);
    doc.text(report.breakdownTitle, marginX, cursorY);

    const [col0, col1, col2, col3, col4, col5] = report.breakdownColumns;
    autoTable(doc, {
      startY: cursorY + 3.5,
      head: [['No', col0, col1, col2, col3, col4, col5, 'Catatan']],
      body: report.breakdownRows.map((row, idx) => [
        String(idx + 1),
        row.label,
        row.subLabel,
        row.metricA,
        row.metricB,
        row.metricC,
        `${row.status} (${row.attainmentPct}%)`,
        row.note,
      ]),
      theme: 'grid',
      showHead: 'firstPage',
      styles: {
        font: 'times',
        fontSize: 8.4,
        cellPadding: { top: 2.2, right: 2.2, bottom: 2.2, left: 2.2 },
        textColor: [15, 23, 42],
        lineColor: [203, 213, 225],
        lineWidth: 0.2,
        valign: 'middle',
      },
      headStyles: {
        fillColor: [30, 58, 138],
        textColor: [255, 255, 255],
        font: 'times',
        fontStyle: 'bold',
        fontSize: 8.5,
        halign: 'center',
      },
      alternateRowStyles: {
        fillColor: [248, 250, 252],
      },
      columnStyles: {
        0: { halign: 'center', cellWidth: 10 },
        1: { halign: 'left', cellWidth: 38 },
        2: { halign: 'left', cellWidth: 42 },
        3: { halign: 'left', cellWidth: 34 },
        4: { halign: 'left', cellWidth: 34 },
        5: { halign: 'left', cellWidth: 36 },
        6: { halign: 'center', cellWidth: 32 },
        7: { halign: 'left', cellWidth: 'auto' },
      },
      margin: { top: 14, left: marginX, right: marginX, bottom: 14 },
    });

    cursorY = (doc.lastAutoTable?.finalY ?? cursorY + 30) + 10;
  }

  if (cursorY + 38 > pageHeight - 10) {
    doc.addPage();
    cursorY = 22;
  }

  const contentWidth = pageWidth - marginX * 2;
  const leftCenterX = marginX + contentWidth * 0.25;
  const rightCenterX = marginX + contentWidth * 0.75;
  const todayFormatted = formatIndonesianWeekdayDate(new Date());

  doc.setFont('times', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.setDrawColor(15, 23, 42);

  doc.text('Mengetahui,', leftCenterX, cursorY, { align: 'center' });
  doc.text('Principal', leftCenterX, cursorY + 4.8, { align: 'center' });
  drawCenteredTextWithUnderline(doc, school.principalName, leftCenterX, cursorY + 24);
  doc.text(school.principalNbm, leftCenterX, cursorY + 28.8, { align: 'center' });

  doc.text(`Dicetak ${todayFormatted}`, rightCenterX, cursorY, { align: 'center' });
  doc.text(report.roleLabel, rightCenterX, cursorY + 4.8, { align: 'center' });
  drawCenteredTextWithUnderline(
    doc,
    signerName || school.coordinatorName || DEFAULT_SCHOOL_IDENTITY.defaultCoordinatorName,
    rightCenterX,
    cursorY + 24
  );
  doc.text(formatSignerNbm(signerNip || school.coordinatorNbm), rightCenterX, cursorY + 28.8, {
    align: 'center',
  });

  const safeDate = new Date().toISOString().slice(0, 10);
  doc.save(`laporan_kpi_${report.domain}_${report.role}_${period.year}_${safeDate}.pdf`);
}

