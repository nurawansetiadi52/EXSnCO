import * as XLSX from 'xlsx';
import { resolveExtracurricularIndicators } from '../constants/indicators';
import { DEFAULT_SCHOOL_IDENTITY } from '../constants/school';
import {
  EnrollmentAssessment,
  Extracurricular,
  KokurikulerAssessment,
  KokurikulerProject,
  SchoolSetting,
  Student,
  StudentGender,
  StudentStatus,
} from '../types/domain';
import { formatIndicatorScoresSummary, getPredicateLabel } from '../utils/grading';
import {
  getKokurikulerScaleLabel,
  parseKokurikulerDimension,
  resolveKokurikulerActivities,
} from '../utils/kokurikuler';
import type { RoleKpiReport } from '../utils/roleKpi';

export type StudentImportRow = Omit<
  Student,
  'id' | 'createdByUid' | 'createdAt' | 'updatedAt'
>;

export interface SheetSyncRow {
  NIS: string;
  NamaSiswa: string;
  Kelas: string;
  Ekstrakurikuler: string;
  Periode: string;
  Kehadiran: string;
  Sakit: number;
  Izin: number;
  Alpha: number;
  NilaiKehadiran: number;
  RincianIndikator: string;
  NilaiAkhir: number;
  Predikat: string;
  Keterangan: string;
  StatusNilai: string;
  DeskripsiCapaian: string;
}

export interface GoogleSheetsSyncAdapter {
  prepareSheetPayload(
    rows: EnrollmentAssessment[],
    extracurriculars?: Extracurricular[]
  ): SheetSyncRow[];
  exportAsCsv(
    rows: EnrollmentAssessment[],
    filename: string,
    extracurriculars?: Extracurricular[]
  ): void;
  exportAsXlsx(
    rows: EnrollmentAssessment[],
    filename: string,
    extracurriculars?: Extracurricular[]
  ): void;
  copyAsGoogleSheetsTsv(
    rows: EnrollmentAssessment[],
    extracurriculars?: Extracurricular[]
  ): Promise<boolean>;
}

function escapeCsvCell(value: string | number): string {
  const str = String(value ?? '');
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export const exportService: GoogleSheetsSyncAdapter = {
  prepareSheetPayload(
    rows: EnrollmentAssessment[],
    extracurriculars: Extracurricular[] = []
  ): SheetSyncRow[] {
    const clubMap = new Map(extracurriculars.map((ek) => [ek.id, ek]));
    return rows.map((row) => {
      const club = clubMap.get(row.ekskulId);
      const indicators = resolveExtracurricularIndicators(row.ekskulName, club?.indicators);
      const indicatorSummary = formatIndicatorScoresSummary(indicators, row.indicatorScores);
      return {
        NIS: row.studentNis,
        NamaSiswa: row.studentName,
        Kelas: row.studentClass,
        Ekstrakurikuler: row.ekskulName,
        Periode: row.periodName,
        Kehadiran: `${row.attendanceCount}/${row.totalMeetings}`,
        Sakit: row.sickCount ?? 0,
        Izin: row.permissionCount ?? 0,
        Alpha: row.alphaCount ?? 0,
        NilaiKehadiran: row.scoreAttendance,
        RincianIndikator: indicatorSummary || '-',
        NilaiAkhir: row.finalScore > 0 ? row.finalScore : 0,
        Predikat: row.predicate,
        Keterangan: getPredicateLabel(row.predicate),
        StatusNilai: row.status,
        DeskripsiCapaian: row.description,
      };
    });
  },

  exportAsCsv(
    rows: EnrollmentAssessment[],
    filename: string,
    extracurriculars: Extracurricular[] = []
  ): void {
    const payload = this.prepareSheetPayload(rows, extracurriculars);
    const headers = [
      'NIS',
      'Nama Siswa',
      'Kelas',
      'Ekstrakurikuler',
      'Periode',
      'Kehadiran',
      'Sakit',
      'Izin',
      'Alpha',
      'Nilai Kehadiran (%)',
      'Rincian Indikator Penilaian',
      'Nilai Akhir',
      'Predikat',
      'Keterangan Predikat',
      'Status Nilai',
      'Deskripsi Capaian',
    ];

    const csvLines = [
      headers.map(escapeCsvCell).join(','),
      ...payload.map((item) =>
        [
          item.NIS,
          item.NamaSiswa,
          item.Kelas,
          item.Ekstrakurikuler,
          item.Periode,
          item.Kehadiran,
          item.Sakit,
          item.Izin,
          item.Alpha,
          item.NilaiKehadiran,
          item.RincianIndikator,
          item.NilaiAkhir,
          item.Predikat,
          item.Keterangan,
          item.StatusNilai,
          item.DeskripsiCapaian,
        ]
          .map(escapeCsvCell)
          .join(',')
      ),
    ];

    const bom = '\uFEFF';
    const blob = new Blob([bom + csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', filename);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  },

  exportAsXlsx(
    rows: EnrollmentAssessment[],
    filename: string,
    extracurriculars: Extracurricular[] = []
  ): void {
    const payload = this.prepareSheetPayload(rows, extracurriculars).map((item) => ({
      NIS: item.NIS,
      'Nama Siswa': item.NamaSiswa,
      Kelas: item.Kelas,
      Ekstrakurikuler: item.Ekstrakurikuler,
      Periode: item.Periode,
      'Kehadiran (Hadir/Sesi)': item.Kehadiran,
      Sakit: item.Sakit,
      Izin: item.Izin,
      Alpha: item.Alpha,
      'Nilai Kehadiran (%)': item.NilaiKehadiran,
      'Rincian Indikator Penilaian': item.RincianIndikator,
      'Nilai Akhir': item.NilaiAkhir,
      Predikat: item.Predikat,
      'Keterangan Predikat': item.Keterangan,
      'Status Nilai': item.StatusNilai,
      'Deskripsi Capaian': item.DeskripsiCapaian,
    }));

    const worksheet = XLSX.utils.json_to_sheet(payload);
    worksheet['!cols'] = [
      { wch: 14 },
      { wch: 26 },
      { wch: 12 },
      { wch: 22 },
      { wch: 22 },
      { wch: 18 },
      { wch: 8 },
      { wch: 8 },
      { wch: 8 },
      { wch: 16 },
      { wch: 44 },
      { wch: 12 },
      { wch: 10 },
      { wch: 16 },
      { wch: 12 },
      { wch: 48 },
    ];
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Rekap Ekskul');
    XLSX.writeFile(workbook, filename);
  },

  async copyAsGoogleSheetsTsv(
    rows: EnrollmentAssessment[],
    extracurriculars: Extracurricular[] = []
  ): Promise<boolean> {
    const payload = this.prepareSheetPayload(rows, extracurriculars);
    const headers = [
      'NIS',
      'Nama Siswa',
      'Kelas',
      'Ekstrakurikuler',
      'Periode',
      'Kehadiran',
      'Sakit',
      'Izin',
      'Alpha',
      'Nilai Kehadiran (%)',
      'Rincian Indikator Penilaian',
      'Nilai Akhir',
      'Predikat',
      'Keterangan',
      'Status',
      'Deskripsi Capaian',
    ];
    const cleanTsv = (v: string | number) => String(v ?? '').replace(/[\t\n\r]+/g, ' ');
    const lines = [
      headers.join('\t'),
      ...payload.map((item) =>
        [
          item.NIS,
          item.NamaSiswa,
          item.Kelas,
          item.Ekstrakurikuler,
          item.Periode,
          item.Kehadiran,
          item.Sakit,
          item.Izin,
          item.Alpha,
          item.NilaiKehadiran,
          item.RincianIndikator,
          item.NilaiAkhir,
          item.Predikat,
          item.Keterangan,
          item.StatusNilai,
          item.DeskripsiCapaian,
        ]
          .map(cleanTsv)
          .join('\t')
      ),
    ];
    await navigator.clipboard.writeText(lines.join('\n'));
    return true;
  },
};

export function getSchoolHeaderSummary(setting: SchoolSetting | null): {
  schoolName: string;
  kopSchoolName: string;
  npsn: string;
  principalName: string;
  principalNbm: string;
  coordinatorName: string;
  coordinatorNbm: string;
  curriculumManagerName: string;
  curriculumManagerNbm: string;
  address: string;
  kopAddress: string;
  phone: string;
  email: string;
  website: string;
} {
  const rawName = setting?.schoolName?.trim() || '';
  const isDefaultName =
    !rawName ||
    rawName.toLowerCase() === DEFAULT_SCHOOL_IDENTITY.schoolName.toLowerCase() ||
    rawName.toLowerCase() === DEFAULT_SCHOOL_IDENTITY.shortName.toLowerCase();

  const rawPrincipal = setting?.principalName?.trim() || '';
  const principalName =
    !rawPrincipal || rawPrincipal.toLowerCase() === 'kepala sekolah'
      ? DEFAULT_SCHOOL_IDENTITY.principalName
      : rawPrincipal;

  const rawAddress = setting?.address?.trim() || '';
  const isDefaultAddress =
    !rawAddress ||
    rawAddress.toLowerCase() === DEFAULT_SCHOOL_IDENTITY.address.toLowerCase();

  return {
    schoolName: rawName || DEFAULT_SCHOOL_IDENTITY.schoolName,
    kopSchoolName: isDefaultName ? DEFAULT_SCHOOL_IDENTITY.kopShortName : rawName.toUpperCase(),
    npsn: setting?.npsn || DEFAULT_SCHOOL_IDENTITY.npsn,
    principalName,
    principalNbm: setting?.principalNbm?.trim() || DEFAULT_SCHOOL_IDENTITY.principalNbm,
    coordinatorName: setting?.coordinatorName?.trim() || '',
    coordinatorNbm: setting?.coordinatorNbm?.trim() || '',
    curriculumManagerName: setting?.curriculumManagerName?.trim() || '',
    curriculumManagerNbm: setting?.curriculumManagerNbm?.trim() || '',
    address: rawAddress || DEFAULT_SCHOOL_IDENTITY.address,
    kopAddress: isDefaultAddress ? DEFAULT_SCHOOL_IDENTITY.kopAddress : rawAddress,
    phone: setting?.phone || DEFAULT_SCHOOL_IDENTITY.phone,
    email: setting?.email || DEFAULT_SCHOOL_IDENTITY.email,
    website: setting?.website || DEFAULT_SCHOOL_IDENTITY.website,
  };
}

export function exportKokurikulerAsXlsx(
  assessments: KokurikulerAssessment[],
  projects: KokurikulerProject[],
  filename: string
): void {
  const projectMap = new Map(projects.map((p) => [p.id, p]));
  const payload = assessments.map((item, idx) => {
    const project = projectMap.get(item.projectId);
    const activities = resolveKokurikulerActivities(project);
    const dims = project?.dimensions || Object.keys(item.dimensionScores || {});
    const dimensionDetail = dims
      .map((raw) => {
        const parsed = parseKokurikulerDimension(raw);
        const score = item.dimensionScores?.[raw] || '-';
        return `${parsed.dimension} (${parsed.subElement}): ${score}`;
      })
      .join(' | ');

    const activityNames =
      activities.length > 1
        ? activities.map((act, aIdx) => `${aIdx + 1}. ${act.name}`).join(' | ')
        : item.projectTitle;
    const finalGoals =
      activities.length > 1
        ? activities.map((act, aIdx) => `${aIdx + 1}. ${act.finalGoal || '-'}`).join(' | ')
        : activities[0]?.finalGoal || project?.description || '-';

    return {
      No: idx + 1,
      NIS: item.studentNis,
      'Nama Siswa': item.studentName,
      Kelas: item.studentClass,
      Fase: item.phase,
      Tema: item.projectTheme,
      'Nama Kegiatan Kokurikuler': activityNames,
      'Tujuan Akhir': finalGoals,
      Periode: item.periodName,
      'Rincian Capaian Dimensi': dimensionDetail || '-',
      'Capaian Umum':
        item.overallPredicate === '-'
          ? 'Belum Dinilai'
          : `${item.overallPredicate} (${getKokurikulerScaleLabel(item.overallPredicate)})`,
      Status: item.status,
      'Catatan Proses': item.processNote || '-',
    };
  });

  const worksheet = XLSX.utils.json_to_sheet(payload);
  worksheet['!cols'] = [
    { wch: 6 },
    { wch: 14 },
    { wch: 28 },
    { wch: 12 },
    { wch: 10 },
    { wch: 26 },
    { wch: 36 },
    { wch: 44 },
    { wch: 22 },
    { wch: 52 },
    { wch: 26 },
    { wch: 10 },
    { wch: 52 },
  ];
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Rapor Kokurikuler');
  XLSX.writeFile(workbook, filename);
}

function normalizeStudentGender(raw: string): StudentGender {
  const val = raw.trim().toUpperCase();
  if (val === 'P' || val.startsWith('PEREMPUAN') || val === 'W' || val === 'WANITA') {
    return 'P';
  }
  return 'L';
}

function normalizeStudentStatus(raw: string): StudentStatus {
  const val = raw.trim().toLowerCase();
  if (val.includes('non') || val.includes('tidak')) {
    return 'Nonaktif';
  }
  return 'Aktif';
}

export function exportStudentsAsCsv(students: Student[], filename: string): void {
  const headers = ['NIS', 'NISN', 'Nama Lengkap', 'Kelas', 'L/P', 'Status'];
  const csvLines = [
    headers.map(escapeCsvCell).join(','),
    ...students.map((st) =>
      [st.nis, st.nisn || '', st.fullName, st.className, st.gender, st.status]
        .map(escapeCsvCell)
        .join(',')
    ),
  ];

  const bom = '\uFEFF';
  const blob = new Blob([bom + csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportStudentsAsXlsx(students: Student[], filename: string): void {
  const payload = students.map((st) => ({
    NIS: st.nis,
    NISN: st.nisn || '',
    'Nama Lengkap': st.fullName,
    Kelas: st.className,
    'L/P': st.gender,
    Status: st.status,
  }));

  const worksheet = XLSX.utils.json_to_sheet(payload);
  worksheet['!cols'] = [
    { wch: 16 },
    { wch: 16 },
    { wch: 30 },
    { wch: 14 },
    { wch: 10 },
    { wch: 12 },
  ];
  for (let r = 1; r <= payload.length; r += 1) {
    for (const colLetter of ['A', 'B']) {
      const cell = worksheet[`${colLetter}${r + 1}`] as XLSX.CellObject | undefined;
      if (cell) {
        cell.t = 's';
        cell.z = '@';
      }
    }
  }
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Data Siswa');
  XLSX.writeFile(workbook, filename);
}

export function downloadStudentTemplateXlsx(): void {
  const sampleRows = [
    {
      NIS: '2025101',
      NISN: '0152025101',
      'Nama Lengkap': 'Nadia Kusuma Putri',
      Kelas: '4-A',
      'L/P': 'P',
      Status: 'Aktif',
    },
    {
      NIS: '2025102',
      NISN: '0152025102',
      'Nama Lengkap': 'Rizky Ramadhan',
      Kelas: '4-B',
      'L/P': 'L',
      Status: 'Aktif',
    },
  ];
  const worksheet = XLSX.utils.json_to_sheet(sampleRows);
  worksheet['!cols'] = [
    { wch: 16 },
    { wch: 16 },
    { wch: 30 },
    { wch: 14 },
    { wch: 10 },
    { wch: 12 },
  ];
  // Force text number-format (@) on NIS and NISN columns so Excel keeps leading zeros when edited
  for (let r = 1; r <= sampleRows.length; r += 1) {
    for (const colLetter of ['A', 'B']) {
      const cell = worksheet[`${colLetter}${r + 1}`] as XLSX.CellObject | undefined;
      if (cell) {
        cell.t = 's';
        cell.z = '@';
      }
    }
  }
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Template Siswa');
  XLSX.writeFile(workbook, 'template_impor_siswa.xlsx');
}

export function downloadStudentTemplateCsv(): void {
  const lines = [
    'NIS,NISN,Nama Lengkap,Kelas,L/P,Status',
    '2025101,0152025101,"Nadia Kusuma Putri",4-A,P,Aktif',
    '2025102,0152025102,"Rizky Ramadhan",4-B,L,Aktif',
  ];
  const bom = '\uFEFF';
  const blob = new Blob([bom + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', 'template_impor_siswa.csv');
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export interface SkippedImportRow {
  sheetName: string;
  rowNumber: number;
  reason: string;
  preview: string;
}

export interface ParseStudentSpreadsheetResult {
  rows: StudentImportRow[];
  skippedRows: SkippedImportRow[];
  sheetsProcessed: string[];
  totalDataRowsScanned: number;
}

function cleanDisplayText(raw: string, maxLen: number): string {
  return raw
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/[\u00A0\u2000-\u200A\u202F\u205F\u3000\t\r\n]+/g, ' ')
    .replace(/ {2,}/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function cleanStudentCode(raw: string, maxLen: number): string {
  return raw
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .trim()
    .replace(/\s+/g, '')
    .replace(/[^a-zA-Z0-9._-]/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, maxLen);
}

function readSheetCellText(cell: XLSX.CellObject | undefined): string {
  if (!cell || cell.v === undefined || cell.v === null) return '';
  if (cell.t === 'n' && typeof cell.v === 'number') {
    const formatted = (cell.w || '').trim();
    // Avoid scientific notation from General format (e.g. 1.52E+09) on long NISN/NIS numbers
    if (!formatted || /[eE][+-]?\d+/.test(formatted)) {
      if (Number.isInteger(cell.v)) {
        return cell.v.toFixed(0);
      }
    }
    return cleanDisplayText(formatted || String(cell.v), 500);
  }
  // Prefer raw string value cell.v over formatted cell.w so Excel display formats never alter names
  const rawVal =
    cell.t === 's' || typeof cell.v === 'string' ? (cell.v ?? cell.w ?? '') : (cell.w ?? cell.v ?? '');
  return cleanDisplayText(String(rawVal), 500);
}

function buildWorksheetMatrix(worksheet: XLSX.WorkSheet): string[][] {
  const ref = worksheet['!ref'];
  if (!ref) return [];
  const rawRange = XLSX.utils.decode_range(ref);
  let startR = rawRange.s.r;
  let endR = rawRange.e.r;
  let startC = rawRange.s.c;
  let endC = rawRange.e.c;

  // Guard against Excel files with formatting applied to all 1,048,576 rows
  if (endR - startR > 5000 || endC - startC > 100) {
    let actualMinR = Number.POSITIVE_INFINITY;
    let actualMaxR = -1;
    let actualMinC = Number.POSITIVE_INFINITY;
    let actualMaxC = -1;
    for (const key of Object.keys(worksheet)) {
      if (key.startsWith('!')) continue;
      const cell = worksheet[key] as XLSX.CellObject | undefined;
      if (!cell || cell.v === undefined || cell.v === null || String(cell.v).trim() === '') continue;
      const pos = XLSX.utils.decode_cell(key);
      if (pos.r < actualMinR) actualMinR = pos.r;
      if (pos.r > actualMaxR) actualMaxR = pos.r;
      if (pos.c < actualMinC) actualMinC = pos.c;
      if (pos.c > actualMaxC) actualMaxC = pos.c;
    }
    if (actualMaxR < 0 || actualMaxC < 0) return [];
    startR = actualMinR;
    endR = actualMaxR;
    startC = actualMinC;
    endC = Math.min(actualMaxC, actualMinC + 100);
  }

  const rowCount = endR - startR + 1;
  const colCount = endC - startC + 1;
  if (rowCount <= 0 || colCount <= 0) return [];

  const matrix: string[][] = Array.from({ length: rowCount }, () =>
    Array.from({ length: colCount }, () => '')
  );

  for (let r = startR; r <= endR; r += 1) {
    for (let c = startC; c <= endC; c += 1) {
      const addr = XLSX.utils.encode_cell({ r, c });
      matrix[r - startR][c - startC] = readSheetCellText(worksheet[addr]);
    }
  }

  // Expand merged cells so vertically merged Kelas / Status cells apply to every student row
  const merges = worksheet['!merges'] || [];
  for (const merge of merges) {
    const topLeftR = merge.s.r - startR;
    const topLeftC = merge.s.c - startC;
    if (topLeftR < 0 || topLeftR >= rowCount || topLeftC < 0 || topLeftC >= colCount) continue;
    const anchorValue = matrix[topLeftR][topLeftC];
    if (!anchorValue) continue;
    for (
      let r = Math.max(0, merge.s.r - startR);
      r <= Math.min(rowCount - 1, merge.e.r - startR);
      r += 1
    ) {
      for (
        let c = Math.max(0, merge.s.c - startC);
        c <= Math.min(colCount - 1, merge.e.c - startC);
        c += 1
      ) {
        if (!matrix[r][c]) {
          matrix[r][c] = anchorValue;
        }
      }
    }
  }

  return matrix;
}

function extractHtmlCellText(cellEl: Element): string {
  const parts: string[] = [];
  const blockTags = new Set(['P', 'DIV', 'BR', 'LI', 'TR', 'H1', 'H2', 'H3', 'H4']);
  const walk = (node: Node) => {
    if (node.nodeType === 3) {
      parts.push(node.textContent || '');
      return;
    }
    if (node.nodeType !== 1) return;
    const el = node as Element;
    const tag = el.tagName.toUpperCase();
    if (tag === 'BR') {
      parts.push(' ');
      return;
    }
    const isBlock = blockTags.has(tag);
    if (isBlock) parts.push(' ');
    for (const child of Array.from(el.childNodes)) {
      walk(child);
    }
    if (isBlock) parts.push(' ');
  };
  walk(cellEl);
  return cleanDisplayText(parts.join(''), 500);
}

function tryParseHtmlTableMatrices(
  buffer: ArrayBuffer
): Array<{ sheetName: string; matrix: string[][] }> | null {
  if (typeof DOMParser === 'undefined') return null;
  try {
    const headBytes = new Uint8Array(buffer.slice(0, 512));
    const headText = new TextDecoder('utf-8', { fatal: false }).decode(headBytes).trimStart().toLowerCase();
    if (
      !headText.startsWith('<html') &&
      !headText.startsWith('<!doctype') &&
      !headText.startsWith('<table') &&
      !headText.startsWith('<meta') &&
      !headText.startsWith('<head') &&
      !(headText.startsWith('<?xml') && headText.includes('<html'))
    ) {
      return null;
    }
    const fullHtml = new TextDecoder('utf-8', { fatal: false }).decode(buffer);
    if (!/<table[\s>]/i.test(fullHtml)) return null;
    const doc = new DOMParser().parseFromString(fullHtml, 'text/html');
    const tables = Array.from(doc.querySelectorAll('table'));
    if (tables.length === 0) return null;

    const results: Array<{ sheetName: string; matrix: string[][] }> = [];
    tables.forEach((table, idx) => {
      const trs = Array.from(table.querySelectorAll('tr'));
      const grid: string[][] = [];
      for (let r = 0; r < trs.length; r += 1) {
        if (!grid[r]) grid[r] = [];
        let c = 0;
        const cells = Array.from(trs[r].children).filter((el) =>
          ['TD', 'TH'].includes(el.tagName.toUpperCase())
        );
        for (const cellEl of cells) {
          while (grid[r][c] !== undefined) c += 1;
          const text = extractHtmlCellText(cellEl);
          const colSpan = Math.max(1, Number(cellEl.getAttribute('colspan') || '1') || 1);
          const rowSpan = Math.max(1, Number(cellEl.getAttribute('rowspan') || '1') || 1);
          for (let dr = 0; dr < rowSpan; dr += 1) {
            if (!grid[r + dr]) grid[r + dr] = [];
            for (let dc = 0; dc < colSpan; dc += 1) {
              grid[r + dr][c + dc] = text;
            }
          }
          c += colSpan;
        }
      }
      if (grid.some((row) => row.some((v) => v.trim()))) {
        results.push({ sheetName: `Sheet${idx + 1}`, matrix: grid });
      }
    });
    return results.length > 0 ? results : null;
  } catch {
    return null;
  }
}

interface DetectedHeader {
  rowIndex: number;
  nisIdx: number;
  nisnIdx: number;
  nameIdx: number;
  classIdx: number;
  genderIdx: number;
  statusIdx: number;
}

function normalizeHeaderCell(raw: string): string {
  return cleanDisplayText(raw, 200)
    .toLowerCase()
    .replace(/[._:/-]+/g, ' ')
    .replace(/[()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function findFirstUnclaimed(
  cells: string[],
  claimed: Set<number>,
  predicates: Array<(cell: string) => boolean>
): number {
  for (const predicate of predicates) {
    const idx = cells.findIndex((c, i) => !claimed.has(i) && Boolean(c) && predicate(c));
    if (idx >= 0) {
      claimed.add(idx);
      return idx;
    }
  }
  return -1;
}

function detectHeaderRow(matrix: string[][]): DetectedHeader | null {
  const maxScan = Math.min(30, matrix.length);
  let best: (DetectedHeader & { score: number }) | null = null;

  for (let r = 0; r < maxScan; r += 1) {
    const cells = matrix[r].map(normalizeHeaderCell);
    const distinctNonEmpty = new Set(cells.filter(Boolean));
    // Skip blank rows or horizontally merged single-text title banners
    if (distinctNonEmpty.size < 2) continue;

    const claimed = new Set<number>();

    const nisnIdx = findFirstUnclaimed(cells, claimed, [
      (c) => c === 'nisn' || c === 'no nisn' || c === 'nomor nisn',
      (c) => /\bnisn\b/.test(c),
    ]);

    const nisIdx = findFirstUnclaimed(cells, claimed, [
      (c) =>
        c === 'nis' ||
        c === 'nipd' ||
        c === 'no induk' ||
        c === 'nomor induk' ||
        c === 'no induk siswa' ||
        c === 'nomor induk siswa' ||
        c === 'nis nipd',
      (c) =>
        !c.includes('kelamin') &&
        !c.includes('gender') &&
        (/\bnis\b/.test(c) ||
          /\bnipd\b/.test(c) ||
          c.includes('no induk') ||
          c.includes('nomor induk')),
    ]);

    const nameIdx = findFirstUnclaimed(cells, claimed, [
      (c) =>
        c === 'nama lengkap' ||
        c === 'nama siswa' ||
        c === 'nama peserta didik' ||
        c === 'nama murid' ||
        c === 'nama lengkap siswa' ||
        c === 'nama' ||
        c === 'full name' ||
        c === 'student name',
      (c) =>
        c.includes('nama lengkap') ||
        c.includes('nama siswa') ||
        c.includes('nama peserta') ||
        c.includes('nama murid'),
      (c) =>
        c.startsWith('nama ') &&
        !c.includes('ayah') &&
        !c.includes('ibu') &&
        !c.includes('wali') &&
        !c.includes('orang tua') &&
        !c.includes('ortu') &&
        !c.includes('panggilan') &&
        !c.includes('kelas') &&
        !c.includes('sekolah'),
    ]);

    const classIdx = findFirstUnclaimed(cells, claimed, [
      (c) => c === 'kelas' || c === 'kls' || c === 'rombel' || c === 'tingkat' || c === 'class',
      (c) =>
        (c.includes('kelas') && !c.includes('wali')) ||
        c.includes('rombel') ||
        c.includes('rombongan'),
    ]);

    const genderIdx = findFirstUnclaimed(cells, claimed, [
      (c) =>
        c === 'l p' ||
        c === 'lp' ||
        c === 'p l' ||
        c === 'jk' ||
        c === 'j k' ||
        c === 'jenis kelamin' ||
        c === 'kelamin' ||
        c === 'gender',
      (c) => c.includes('kelamin') || c.includes('gender') || c.includes('l p'),
    ]);

    const statusIdx = findFirstUnclaimed(cells, claimed, [
      (c) => c === 'status' || c === 'status siswa' || c === 'keaktifan',
      (c) => c.includes('status'),
    ]);

    let score = 0;
    if (nameIdx >= 0) score += 3;
    if (nisIdx >= 0) score += 2;
    if (classIdx >= 0) score += 2;
    if (nisnIdx >= 0) score += 2;
    if (genderIdx >= 0) score += 1;
    if (statusIdx >= 0) score += 1;

    // Require at least Nama + one of (NIS / NISN / Kelas)
    if (nameIdx >= 0 && (nisIdx >= 0 || nisnIdx >= 0 || classIdx >= 0)) {
      if (!best || score > best.score) {
        best = {
          rowIndex: r,
          nisIdx,
          nisnIdx,
          nameIdx,
          classIdx,
          genderIdx,
          statusIdx,
          score,
        };
      }
    }
  }

  return best;
}

function inferClassFromSheetName(sheetName: string): string {
  const cleaned = cleanDisplayText(sheetName, 60);
  if (!cleaned) return '';
  const lower = cleaned.toLowerCase();
  if (
    /^sheet\d*$/i.test(lower) ||
    lower.includes('data siswa') ||
    lower.includes('template') ||
    lower.includes('siswa') ||
    lower.includes('rekap') ||
    lower.includes('petunjuk') ||
    lower.includes('master')
  ) {
    return '';
  }
  return cleaned.slice(0, 30);
}

function splitDelimitedLine(line: string, sep: '\t' | ';' | ','): string[] {
  if (sep === '\t') {
    return line.split('\t').map((c) => cleanDisplayText(c.replace(/^"|"$/g, ''), 500));
  }
  const cols: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === sep && !inQuotes) {
      cols.push(cleanDisplayText(current, 500));
      current = '';
    } else {
      current += ch;
    }
  }
  cols.push(cleanDisplayText(current, 500));
  return cols;
}

function extractPositionalFields(rawRow: string[]): {
  rawNis: string;
  rawNisn: string;
  fullName: string;
  className: string;
  genderRaw: string;
  statusRaw: string;
} {
  // Trim trailing empty cells added by worksheet matrix padding
  let lastNonEmpty = rawRow.length - 1;
  while (lastNonEmpty >= 0 && !String(rawRow[lastNonEmpty] ?? '').trim()) {
    lastNonEmpty -= 1;
  }
  let cols = rawRow.slice(0, lastNonEmpty + 1).map((c) => cleanDisplayText(String(c ?? ''), 500));

  // If 7+ columns start with a sequential row number ("1", "2", ...), drop the "No" column
  if (cols.length >= 7 && /^\d{1,4}$/.test(cols[0]) && Number(cols[0]) > 0 && Number(cols[0]) <= 2000) {
    cols = cols.slice(1);
  }

  const genderTokens = new Set(['L', 'P', 'LAKI-LAKI', 'LAKI LAKI', 'PEREMPUAN', 'W', 'WANITA']);
  const isSixCol =
    cols.length >= 6 ||
    (cols.length >= 5 && genderTokens.has((cols[4] || '').toUpperCase()));

  return {
    rawNis: cols[0] || '',
    rawNisn: isSixCol ? cols[1] || '' : '',
    fullName: isSixCol ? cols[2] || '' : cols[1] || '',
    className: isSixCol ? cols[3] || '' : cols[2] || '',
    genderRaw: (isSixCol ? cols[4] : cols[3]) || 'L',
    statusRaw: (isSixCol ? cols[5] : cols[4]) || 'Aktif',
  };
}

export function parseStudentPastedText(text: string): StudentImportRow[] {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return [];

  const sampleJoined = lines.slice(0, 5).join('\n');
  const sep: '\t' | ';' | ',' = sampleJoined.includes('\t')
    ? '\t'
    : sampleJoined.includes(';')
      ? ';'
      : ',';

  const matrix = lines.map((line) => splitDelimitedLine(line, sep));
  const header = detectHeaderRow(matrix);
  const startRow = header ? header.rowIndex + 1 : 0;
  const parsed: StudentImportRow[] = [];

  for (let r = startRow; r < matrix.length; r += 1) {
    const row = matrix[r];
    if (!row || row.length < 3) continue;

    let rawNis = '';
    let rawNisn = '';
    let fullName = '';
    let className = '';
    let genderRaw = 'L';
    let statusRaw = 'Aktif';

    if (header) {
      rawNis = header.nisIdx >= 0 ? row[header.nisIdx] || '' : '';
      rawNisn = header.nisnIdx >= 0 ? row[header.nisnIdx] || '' : '';
      fullName = header.nameIdx >= 0 ? row[header.nameIdx] || '' : '';
      className = header.classIdx >= 0 ? row[header.classIdx] || '' : '';
      genderRaw = header.genderIdx >= 0 ? row[header.genderIdx] || 'L' : 'L';
      statusRaw = header.statusIdx >= 0 ? row[header.statusIdx] || 'Aktif' : 'Aktif';
    } else {
      const firstLower = (row[0] || '').toLowerCase();
      if (firstLower === 'nis' || firstLower === 'nisn' || firstLower === 'no' || firstLower === 'nomor induk') {
        continue;
      }
      const pos = extractPositionalFields(row);
      rawNis = pos.rawNis;
      rawNisn = pos.rawNisn;
      fullName = pos.fullName;
      className = pos.className;
      genderRaw = pos.genderRaw;
      statusRaw = pos.statusRaw;
    }

    const nisn = cleanStudentCode(rawNisn, 20);
    const nis = cleanStudentCode(rawNis, 30) || nisn;
    const cleanName = cleanDisplayText(fullName, 120);
    const cleanClass = cleanDisplayText(className, 30);

    if (!nis || !cleanName || !cleanClass) continue;

    parsed.push({
      nis,
      nisn,
      fullName: cleanName,
      className: cleanClass,
      gender: normalizeStudentGender(genderRaw),
      status: normalizeStudentStatus(statusRaw),
    });
  }

  return parsed;
}

export async function parseStudentSpreadsheetFileDetailed(
  file: File
): Promise<ParseStudentSpreadsheetResult> {
  const buffer = await file.arrayBuffer();

  const htmlTables = tryParseHtmlTableMatrices(buffer);
  const sheetMatrices = htmlTables
    ? htmlTables.map(({ sheetName, matrix }) => ({
        sheetName,
        matrix,
        header: detectHeaderRow(matrix),
      }))
    : (() => {
        const workbook = XLSX.read(buffer, { type: 'array', raw: true });
        return workbook.SheetNames.map((sheetName) => {
          const ws = workbook.Sheets[sheetName];
          const matrix = ws ? buildWorksheetMatrix(ws) : [];
          const header = detectHeaderRow(matrix);
          return { sheetName, matrix, header };
        });
      })();

  const allRows: StudentImportRow[] = [];
  const skippedRows: SkippedImportRow[] = [];
  const sheetsProcessed: string[] = [];
  let totalDataRowsScanned = 0;

  const anySheetHasHeader = sheetMatrices.some((s) => s.header !== null);

  for (const { sheetName, matrix, header } of sheetMatrices) {
    if (matrix.length === 0) continue;
    // When workbook has proper header sheets, ignore helper/instruction sheets with no headers
    if (anySheetHasHeader && !header) continue;

    sheetsProcessed.push(sheetName);
    const fallbackSheetClass = inferClassFromSheetName(sheetName);
    const startRow = header ? header.rowIndex + 1 : 0;

    for (let r = startRow; r < matrix.length; r += 1) {
      const row = matrix[r];
      if (!row || row.every((cell) => !cell.trim())) continue;

      let rawNis = '';
      let rawNisn = '';
      let fullName = '';
      let className = '';
      let genderRaw = 'L';
      let statusRaw = 'Aktif';

      if (header) {
        rawNis = header.nisIdx >= 0 ? cleanDisplayText(String(row[header.nisIdx] ?? ''), 120) : '';
        rawNisn = header.nisnIdx >= 0 ? cleanDisplayText(String(row[header.nisnIdx] ?? ''), 120) : '';
        fullName = header.nameIdx >= 0 ? cleanDisplayText(String(row[header.nameIdx] ?? ''), 120) : '';
        className = header.classIdx >= 0 ? cleanDisplayText(String(row[header.classIdx] ?? ''), 30) : '';
        genderRaw = header.genderIdx >= 0 ? cleanDisplayText(String(row[header.genderIdx] ?? 'L'), 30) : 'L';
        statusRaw = header.statusIdx >= 0 ? cleanDisplayText(String(row[header.statusIdx] ?? 'Aktif'), 30) : 'Aktif';
      } else {
        const pos = extractPositionalFields(row);
        rawNis = pos.rawNis;
        rawNisn = pos.rawNisn;
        fullName = pos.fullName;
        className = pos.className;
        genderRaw = pos.genderRaw;
        statusRaw = pos.statusRaw;
      }

      const lowerNis = rawNis.toLowerCase();
      const lowerName = fullName.toLowerCase();
      // Skip repeated headers or summary rows
      if (
        lowerNis === 'nis' ||
        lowerNis === 'nipd' ||
        lowerName === 'nama lengkap' ||
        lowerName === 'nama siswa' ||
        lowerName === 'nama peserta didik' ||
        lowerName.startsWith('jumlah ') ||
        lowerName === 'total'
      ) {
        continue;
      }

      // Skip rows that only contain a row number ("No") with everything else blank
      if (!rawNis && !rawNisn && !fullName) continue;

      totalDataRowsScanned += 1;

      const cleanNisn = cleanStudentCode(rawNisn, 20);
      const cleanNis = cleanStudentCode(rawNis, 30) || cleanNisn;
      const cleanName = cleanDisplayText(fullName, 120);
      const cleanClass = cleanDisplayText(className || fallbackSheetClass, 30);

      const missingReasons: string[] = [];
      if (!cleanNis) missingReasons.push('NIS/NISN kosong');
      if (!cleanName) missingReasons.push('Nama kosong');
      if (!cleanClass) missingReasons.push('Kelas kosong');

      if (missingReasons.length > 0) {
        skippedRows.push({
          sheetName,
          rowNumber: r + 1,
          reason: missingReasons.join(', '),
          preview: [rawNis || rawNisn, fullName, className].filter(Boolean).join(' · ') || '(baris tidak lengkap)',
        });
        continue;
      }

      allRows.push({
        nis: cleanNis,
        nisn: cleanNisn,
        fullName: cleanName,
        className: cleanClass,
        gender: normalizeStudentGender(genderRaw),
        status: normalizeStudentStatus(statusRaw),
      });
    }
  }

  return {
    rows: allRows,
    skippedRows,
    sheetsProcessed,
    totalDataRowsScanned,
  };
}

export async function parseStudentSpreadsheetFile(file: File): Promise<StudentImportRow[]> {
  const result = await parseStudentSpreadsheetFileDetailed(file);
  return result.rows;
}

export function exportRoleKpiAsCsv(report: RoleKpiReport, filename: string): void {
  const indicatorHeaders = [
    'Kode KPI',
    'Indikator KPI',
    'Kategori',
    'Target',
    'Capaian Aktual',
    'Pencapaian (%)',
    'Selisih / Keterangan',
    'Status KPI',
    'Rekomendasi Tindak Lanjut',
  ];

  const lines: string[] = [
    [
      report.reportTitle,
      `Bidang: ${report.domainLabel}`,
      `Role: ${report.roleLabel}`,
      `Periode: ${report.periodName}`,
    ]
      .map(escapeCsvCell)
      .join(','),
    indicatorHeaders.map(escapeCsvCell).join(','),
    ...report.indicators.map((ind) =>
      [
        ind.code,
        ind.title,
        ind.category,
        ind.targetLabel,
        ind.actualLabel,
        `${ind.attainmentPct}%`,
        ind.gapLabel,
        ind.status,
        ind.recommendation,
      ]
        .map(escapeCsvCell)
        .join(',')
    ),
  ];

  if (report.breakdownRows.length > 0) {
    lines.push('');
    lines.push(escapeCsvCell(report.breakdownTitle));
    lines.push([...report.breakdownColumns, 'Pencapaian (%)', 'Catatan'].map(escapeCsvCell).join(','));
    for (const row of report.breakdownRows) {
      lines.push(
        [
          row.label,
          row.subLabel,
          row.metricA,
          row.metricB,
          row.metricC,
          row.status,
          `${row.attainmentPct}%`,
          row.note,
        ]
          .map(escapeCsvCell)
          .join(',')
      );
    }
  }

  const bom = '\uFEFF';
  const blob = new Blob([bom + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportRoleKpiAsXlsx(report: RoleKpiReport, filename: string): void {
  const kpiSheetData = report.indicators.map((ind, idx) => ({
    No: idx + 1,
    Bidang: report.domainLabel,
    'Kode KPI': ind.code,
    'Indikator KPI': ind.title,
    Kategori: ind.category,
    Target: ind.targetLabel,
    'Capaian Aktual': ind.actualLabel,
    'Pencapaian (%)': ind.attainmentPct,
    Keterangan: ind.gapLabel,
    Status: ind.status,
    'Rekomendasi Tindak Lanjut': ind.recommendation,
  }));

  const kpiWorksheet = XLSX.utils.json_to_sheet(kpiSheetData);
  kpiWorksheet['!cols'] = [
    { wch: 6 },
    { wch: 24 },
    { wch: 16 },
    { wch: 42 },
    { wch: 18 },
    { wch: 18 },
    { wch: 24 },
    { wch: 14 },
    { wch: 26 },
    { wch: 18 },
    { wch: 52 },
  ];

  const workbook = XLSX.utils.book_new();
  const primarySheetName =
    report.domain === 'ekskul' ? 'KPI Ekstrakurikuler' : 'KPI Kokurikuler';
  XLSX.utils.book_append_sheet(workbook, kpiWorksheet, primarySheetName);

  if (report.breakdownRows.length > 0) {
    const [col0, col1, col2, col3, col4, col5] = report.breakdownColumns;
    const breakdownData = report.breakdownRows.map((row, idx) => ({
      No: idx + 1,
      [col0]: row.label,
      [col1]: row.subLabel,
      [col2]: row.metricA,
      [col3]: row.metricB,
      [col4]: row.metricC,
      [col5]: row.status,
      'Pencapaian (%)': row.attainmentPct,
      Catatan: row.note,
    }));
    const breakdownWorksheet = XLSX.utils.json_to_sheet(breakdownData);
    breakdownWorksheet['!cols'] = [
      { wch: 6 },
      { wch: 28 },
      { wch: 30 },
      { wch: 24 },
      { wch: 24 },
      { wch: 26 },
      { wch: 18 },
      { wch: 14 },
      { wch: 38 },
    ];
    const breakdownSheetName =
      report.domain === 'ekskul' ? 'Rincian Ekskul' : 'Rincian Kokurikuler';
    XLSX.utils.book_append_sheet(workbook, breakdownWorksheet, breakdownSheetName);
  }

  XLSX.writeFile(workbook, filename);
}

