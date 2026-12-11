import {
  AcademicPeriod,
  ActiveTab,
  EnrollmentAssessment,
  Extracurricular,
  KokurikulerAssessment,
  KokurikulerProject,
  KokurikulerSubTab,
  SchoolClass,
  Student,
  UserProfile,
  UserRole,
} from '../types/domain';
import { normalizeClassKey } from './kokurikuler';
import {
  getAccessibleExtracurriculars,
  getNormalizedAssignedClass,
  getRoleDisplayLabel,
  isAdminRole,
} from './rbac';

export type KpiDomain = 'ekskul' | 'kokurikuler';

export type KpiStatus = 'Tercapai' | 'Mendekati Target' | 'Perlu Perhatian' | 'Belum Ada Data';

export type KpiCategory =
  | 'Tata Kelola'
  | 'Ekstrakurikuler'
  | 'Kokurikuler'
  | 'Kehadiran'
  | 'Capaian Belajar';

export interface RoleKpiIndicator {
  id: string;
  code: string;
  title: string;
  category: KpiCategory;
  actualValue: number;
  targetValue: number;
  unit: '%' | 'siswa' | 'unit' | 'fase' | 'kegiatan';
  actualLabel: string;
  targetLabel: string;
  attainmentPct: number;
  gapLabel: string;
  status: KpiStatus;
  recommendation: string;
  actionTab?: ActiveTab;
  actionSubTab?: KokurikulerSubTab;
  actionLabel?: string;
}

export interface RoleKpiBreakdownRow {
  id: string;
  label: string;
  subLabel: string;
  metricA: string;
  metricB: string;
  metricC: string;
  attainmentPct: number;
  status: KpiStatus;
  note: string;
}

export interface RoleKpiReport {
  domain: KpiDomain;
  domainLabel: string;
  role: UserRole;
  roleLabel: string;
  reportTitle: string;
  scopeDescription: string;
  periodName: string;
  periodYear: string;
  periodSemester: 'Ganjil' | 'Genap';
  overallAttainmentPct: number;
  achievedCount: number;
  nearTargetCount: number;
  attentionCount: number;
  noDataCount: number;
  primarySummaryLabel: string;
  primarySummaryValue: string;
  indicators: RoleKpiIndicator[];
  breakdownTitle: string;
  breakdownSubtitle: string;
  breakdownColumns: [string, string, string, string, string, string];
  breakdownRows: RoleKpiBreakdownRow[];
}

export interface BuildRoleKpiInput {
  domain: KpiDomain;
  user: UserProfile;
  targetRole?: UserRole;
  period: AcademicPeriod;
  students: Student[];
  extracurriculars: Extracurricular[];
  enrollments: EnrollmentAssessment[];
  kokurikulerProjects: KokurikulerProject[];
  kokurikulerAssessments: KokurikulerAssessment[];
  classes: SchoolClass[];
  staffUsers: UserProfile[];
  scopedClassOverride?: string;
  scopedStudentId?: string;
}

function clampPct(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value)));
}

function resolvePctStatus(
  actualPct: number,
  targetPct: number,
  hasData: boolean
): { status: KpiStatus; attainmentPct: number; gapLabel: string } {
  if (!hasData) {
    return {
      status: 'Belum Ada Data',
      attainmentPct: 0,
      gapLabel: 'Menunggu data periode ini',
    };
  }
  const attainmentPct = clampPct(targetPct > 0 ? (actualPct / targetPct) * 100 : 100);
  const diff = Math.round(targetPct - actualPct);
  if (actualPct >= targetPct) {
    return {
      status: 'Tercapai',
      attainmentPct: 100,
      gapLabel:
        actualPct > targetPct ? `Melampaui +${Math.round(actualPct - targetPct)}%` : 'Sesuai target',
    };
  }
  if (actualPct >= targetPct * 0.75) {
    return {
      status: 'Mendekati Target',
      attainmentPct,
      gapLabel: `Kurang ${diff}% menuju target`,
    };
  }
  return {
    status: 'Perlu Perhatian',
    attainmentPct,
    gapLabel: `Selisih ${diff}% di bawah target`,
  };
}

function resolveCountStatus(
  actualCount: number,
  targetCount: number,
  unitLabel: string,
  hasData = true
): { status: KpiStatus; attainmentPct: number; gapLabel: string } {
  if (!hasData) {
    return {
      status: 'Belum Ada Data',
      attainmentPct: 0,
      gapLabel: 'Belum ada data aktif',
    };
  }
  const attainmentPct = clampPct(targetCount > 0 ? (actualCount / targetCount) * 100 : 100);
  if (actualCount >= targetCount) {
    return {
      status: 'Tercapai',
      attainmentPct: 100,
      gapLabel: 'Target terpenuhi',
    };
  }
  if (actualCount >= Math.max(1, Math.ceil(targetCount * 0.66))) {
    return {
      status: 'Mendekati Target',
      attainmentPct,
      gapLabel: `Kurang ${targetCount - actualCount} ${unitLabel}`,
    };
  }
  return {
    status: 'Perlu Perhatian',
    attainmentPct,
    gapLabel: `Kurang ${targetCount - actualCount} ${unitLabel}`,
  };
}

function isFacilitatorOfProject(user: UserProfile, project: KokurikulerProject): boolean {
  return (
    project.facilitatorUid === user.uid ||
    project.createdByUid === user.uid ||
    (Boolean(project.facilitatorEmail) &&
      project.facilitatorEmail.toLowerCase() === user.email.toLowerCase())
  );
}

function calcAttendanceStats(rows: EnrollmentAssessment[]): {
  pct: number;
  present: number;
  meetings: number;
} {
  let present = 0;
  let meetings = 0;
  for (const row of rows) {
    if (row.totalMeetings > 0) {
      present += row.attendanceCount;
      meetings += row.totalMeetings;
    }
  }
  return {
    pct: meetings > 0 ? Math.min(100, Math.round((present / meetings) * 100)) : 0,
    present,
    meetings,
  };
}

function finalizeReportObject(params: {
  domain: KpiDomain;
  role: UserRole;
  reportTitle: string;
  scopeDescription: string;
  period: AcademicPeriod;
  primarySummaryLabel: string;
  primarySummaryValue: string;
  indicators: RoleKpiIndicator[];
  breakdownTitle: string;
  breakdownSubtitle: string;
  breakdownColumns: [string, string, string, string, string, string];
  breakdownRows: RoleKpiBreakdownRow[];
}): RoleKpiReport {
  const { indicators } = params;
  const achievedCount = indicators.filter((i) => i.status === 'Tercapai').length;
  const nearTargetCount = indicators.filter((i) => i.status === 'Mendekati Target').length;
  const attentionCount = indicators.filter((i) => i.status === 'Perlu Perhatian').length;
  const noDataCount = indicators.filter((i) => i.status === 'Belum Ada Data').length;

  const activeIndicators = indicators.filter((i) => i.status !== 'Belum Ada Data');
  const overallAttainmentPct =
    activeIndicators.length > 0
      ? Math.round(
          activeIndicators.reduce((sum, item) => sum + item.attainmentPct, 0) /
            activeIndicators.length
        )
      : 0;

  return {
    domain: params.domain,
    domainLabel: params.domain === 'ekskul' ? 'Management Ekstrakurikuler' : 'Management Kokurikuler',
    role: params.role,
    roleLabel: getRoleDisplayLabel(params.role),
    reportTitle: params.reportTitle,
    scopeDescription: params.scopeDescription,
    periodName: params.period.name,
    periodYear: params.period.year,
    periodSemester: params.period.semester,
    overallAttainmentPct,
    achievedCount,
    nearTargetCount,
    attentionCount,
    noDataCount,
    primarySummaryLabel: params.primarySummaryLabel,
    primarySummaryValue: params.primarySummaryValue,
    indicators,
    breakdownTitle: params.breakdownTitle,
    breakdownSubtitle: params.breakdownSubtitle,
    breakdownColumns: params.breakdownColumns,
    breakdownRows: params.breakdownRows,
  };
}

/* ============================================================================
 * 1. LAPORAN KPI EKSTRAKURIKULER (PER ROLE)
 * ========================================================================== */

function buildEkskulAdminReport(
  ctx: BuildRoleKpiInput,
  reportRole: UserRole = 'admin'
): RoleKpiReport {
  const { period, students, extracurriculars, enrollments, staffUsers } = ctx;
  const activeStudents = students.filter((s) => s.status === 'Aktif');
  const studentBase = activeStudents.length > 0 ? activeStudents : students;
  const periodEnrollments = enrollments.filter((e) => e.periodId === period.id);
  const activeClubs = extracurriculars.filter((ek) => ek.isActive);

  // 1. Partisipasi Siswa Aktif di Ekstrakurikuler (>= 85%)
  const enrolledIds = new Set(periodEnrollments.map((e) => e.studentId));
  const coveredCount = studentBase.filter((s) => enrolledIds.has(s.id)).length;
  const partPct = studentBase.length > 0 ? Math.round((coveredCount / studentBase.length) * 100) : 0;
  const partEval = resolvePctStatus(partPct, 85, studentBase.length > 0);

  // 2. Finalisasi Rapor Ekskul Sekolah (100%)
  const finalCount = periodEnrollments.filter((e) => e.status === 'Final').length;
  const finalPct =
    periodEnrollments.length > 0 ? Math.round((finalCount / periodEnrollments.length) * 100) : 0;
  const finalEval = resolvePctStatus(finalPct, 100, periodEnrollments.length > 0);

  // 3. Pemetaan Pembina Unit Ekskul Aktif (100%)
  const mappedClubs = activeClubs.filter((ek) => Boolean(ek.pembinaName?.trim())).length;
  const mapPct = activeClubs.length > 0 ? Math.round((mappedClubs / activeClubs.length) * 100) : 0;
  const mapEval = resolvePctStatus(mapPct, 100, activeClubs.length > 0);

  // 4. Otorisasi Staf Pengelola Ekskul (RBAC) (100%)
  const nonStudentStaff = staffUsers.filter((u) => u.role !== 'siswa');
  const approvedStaff = nonStudentStaff.filter(
    (u) => isAdminRole(u.role) || u.isApprovedStaff
  ).length;
  const staffPct =
    nonStudentStaff.length > 0 ? Math.round((approvedStaff / nonStudentStaff.length) * 100) : 0;
  const staffEval = resolvePctStatus(staffPct, 100, nonStudentStaff.length > 0);

  // 5. Rata-rata Kehadiran Latihan Ekskul (>= 80%)
  const att = calcAttendanceStats(periodEnrollments);
  const attEval = resolvePctStatus(att.pct, 80, att.meetings > 0);

  const indicators: RoleKpiIndicator[] = [
    {
      id: 'eks_adm_part',
      code: 'KPI-EKS-01',
      title: 'Partisipasi Siswa Aktif di Ekstrakurikuler',
      category: 'Tata Kelola',
      actualValue: partPct,
      targetValue: 85,
      unit: '%',
      actualLabel: `${partPct}% (${coveredCount}/${studentBase.length} siswa)`,
      targetLabel: '≥ 85%',
      ...partEval,
      recommendation:
        partPct < 85 && studentBase.length > 0
          ? `${studentBase.length - coveredCount} siswa aktif belum terdaftar di unit ekstrakurikuler.`
          : 'Partisipasi siswa sekolah dalam ekstrakurikuler sudah memenuhi target.',
      actionTab: 'students',
      actionLabel: 'Kelola Siswa',
    },
    {
      id: 'eks_adm_final',
      code: 'KPI-EKS-02',
      title: 'Ketuntasan Finalisasi Rapor Ekstrakurikuler',
      category: 'Ekstrakurikuler',
      actualValue: finalPct,
      targetValue: 100,
      unit: '%',
      actualLabel: `${finalPct}% (${finalCount}/${periodEnrollments.length})`,
      targetLabel: '100% Final',
      ...finalEval,
      recommendation:
        finalCount < periodEnrollments.length
          ? `${periodEnrollments.length - finalCount} anggota ekskul masih berstatus Draft.`
          : 'Seluruh nilai ekstrakurikuler sekolah periode ini sudah difinalisasi.',
      actionTab: 'grading',
      actionLabel: 'Input Nilai Ekskul',
    },
    {
      id: 'eks_adm_mapping',
      code: 'KPI-EKS-03',
      title: 'Pemetaan Pembina Unit Ekskul Aktif',
      category: 'Tata Kelola',
      actualValue: mapPct,
      targetValue: 100,
      unit: '%',
      actualLabel: `${mapPct}% (${mappedClubs}/${activeClubs.length} unit)`,
      targetLabel: '100% Terpetakan',
      ...mapEval,
      recommendation:
        mappedClubs < activeClubs.length
          ? `${activeClubs.length - mappedClubs} unit ekskul aktif belum memiliki pembina.`
          : 'Seluruh unit ekstrakurikuler aktif memiliki pembina penanggung jawab.',
      actionTab: 'extracurriculars',
      actionLabel: 'Daftar Ekskul',
    },
    {
      id: 'eks_adm_rbac',
      code: 'KPI-EKS-04',
      title: 'Otorisasi Akun Staf & Pembina (RBAC)',
      category: 'Tata Kelola',
      actualValue: staffPct,
      targetValue: 100,
      unit: '%',
      actualLabel:
        nonStudentStaff.length > 0
          ? `${staffPct}% (${approvedStaff}/${nonStudentStaff.length} akun)`
          : 'Data akun khusus Admin',
      targetLabel: '100% Disetujui',
      ...staffEval,
      recommendation:
        approvedStaff < nonStudentStaff.length
          ? `${nonStudentStaff.length - approvedStaff} akun staf masih menunggu persetujuan akses.`
          : 'Seluruh akun staf dan pembina sudah aktif.',
      actionTab: 'settings',
      actionLabel: 'Hak Akses',
    },
    {
      id: 'eks_adm_att',
      code: 'KPI-EKS-05',
      title: 'Rata-rata Kehadiran Latihan Ekskul Sekolah',
      category: 'Kehadiran',
      actualValue: att.pct,
      targetValue: 80,
      unit: '%',
      actualLabel:
        att.meetings > 0 ? `${att.pct}% (${att.present}/${att.meetings} sesi)` : 'Belum ada sesi',
      targetLabel: '≥ 80%',
      ...attEval,
      recommendation:
        att.pct < 80 && att.meetings > 0
          ? 'Monitor unit ekskul dengan kehadiran di bawah 80% bersama koordinator.'
          : 'Tingkat kehadiran latihan ekstrakurikuler sekolah terjaga baik.',
      actionTab: 'attendance',
      actionLabel: 'Presensi Latihan',
    },
  ];

  const breakdownRows: RoleKpiBreakdownRow[] = activeClubs.map((ek) => {
    const rows = periodEnrollments.filter((e) => e.ekskulId === ek.id);
    const fin = rows.filter((r) => r.status === 'Final').length;
    const rate = rows.length > 0 ? Math.round((fin / rows.length) * 100) : 0;
    const ekAtt = calcAttendanceStats(rows);
    const evalRes = resolvePctStatus(rate, 100, rows.length > 0);
    return {
      id: ek.id,
      label: ek.name,
      subLabel: `${ek.category} · Pembina: ${ek.pembinaName || 'Belum ditetapkan'}`,
      metricA: `${rows.length} peserta`,
      metricB: `${fin}/${rows.length} Final (${rate}%)`,
      metricC: ekAtt.meetings > 0 ? `Hadir ${ekAtt.pct}%` : 'Belum presensi',
      attainmentPct: evalRes.attainmentPct,
      status: evalRes.status,
      note:
        rows.length === 0
          ? 'Belum ada anggota terdaftar'
          : fin < rows.length
          ? `${rows.length - fin} siswa masih Draft`
          : 'Siap cetak rapor ekskul',
    };
  });

  return finalizeReportObject({
    domain: 'ekskul',
    role: reportRole,
    reportTitle: 'Laporan KPI Tata Kelola Ekstrakurikuler Sekolah',
    scopeDescription:
      'Mengukur cakupan partisipasi siswa, finalisasi e-Rapor ekskul, kesiapan pembina, otorisasi RBAC, dan kehadiran latihan.',
    period,
    primarySummaryLabel: 'Kesiapan Ekskul Sekolah',
    primarySummaryValue: `${finalPct}% Final · ${partPct}% Partisipasi`,
    indicators,
    breakdownTitle: 'Evaluasi KPI per Unit Ekstrakurikuler',
    breakdownSubtitle: 'Status keanggotaan, kehadiran latihan, dan finalisasi nilai tiap unit.',
    breakdownColumns: ['Unit Ekskul', 'Pembina', 'Peserta', 'Finalisasi', 'Kehadiran', 'Status KPI'],
    breakdownRows,
  });
}

function buildEkskulCoordinatorReport(ctx: BuildRoleKpiInput): RoleKpiReport {
  const { period, extracurriculars, enrollments } = ctx;
  const periodEnrollments = enrollments.filter((e) => e.periodId === period.id);
  const activeClubs = extracurriculars.filter((ek) => ek.isActive);

  const finalCount = periodEnrollments.filter((e) => e.status === 'Final').length;
  const finalPct =
    periodEnrollments.length > 0 ? Math.round((finalCount / periodEnrollments.length) * 100) : 0;
  const finalEval = resolvePctStatus(finalPct, 100, periodEnrollments.length > 0);

  const att = calcAttendanceStats(periodEnrollments);
  const attEval = resolvePctStatus(att.pct, 80, att.meetings > 0);

  const withDesc = periodEnrollments.filter((e) => e.description.trim() !== '').length;
  const descPct =
    periodEnrollments.length > 0 ? Math.round((withDesc / periodEnrollments.length) * 100) : 0;
  const descEval = resolvePctStatus(descPct, 100, periodEnrollments.length > 0);

  const graded = periodEnrollments.filter((e) => e.predicate !== '-');
  const abCount = graded.filter((e) => e.predicate === 'A' || e.predicate === 'B').length;
  const abPct = graded.length > 0 ? Math.round((abCount / graded.length) * 100) : 0;
  const abEval = resolvePctStatus(abPct, 85, graded.length > 0);

  const runningClubs = activeClubs.filter((ek) =>
    periodEnrollments.some((e) => e.ekskulId === ek.id)
  ).length;
  const runningPct =
    activeClubs.length > 0 ? Math.round((runningClubs / activeClubs.length) * 100) : 0;
  const runningEval = resolvePctStatus(runningPct, 100, activeClubs.length > 0);

  const indicators: RoleKpiIndicator[] = [
    {
      id: 'eks_krd_final',
      code: 'KPI-EKS-01',
      title: 'Finalisasi Nilai Seluruh Unit Ekstrakurikuler',
      category: 'Ekstrakurikuler',
      actualValue: finalPct,
      targetValue: 100,
      unit: '%',
      actualLabel: `${finalPct}% (${finalCount}/${periodEnrollments.length})`,
      targetLabel: '100% Final',
      ...finalEval,
      recommendation:
        finalCount < periodEnrollments.length
          ? `Tindak lanjuti ${periodEnrollments.length - finalCount} penilaian yang masih Draft dengan pembina.`
          : 'Seluruh unit ekstrakurikuler telah memfinalisasi nilai.',
      actionTab: 'grading',
      actionLabel: 'Buka Input Nilai',
    },
    {
      id: 'eks_krd_att',
      code: 'KPI-EKS-02',
      title: 'Rata-rata Kehadiran Latihan Ekstrakurikuler',
      category: 'Kehadiran',
      actualValue: att.pct,
      targetValue: 80,
      unit: '%',
      actualLabel:
        att.meetings > 0 ? `${att.pct}% (${att.present}/${att.meetings} sesi)` : 'Belum ada sesi',
      targetLabel: '≥ 80%',
      ...attEval,
      recommendation:
        att.pct < 80 && att.meetings > 0
          ? 'Evaluasi jadwal atau pembinaan kedisiplinan pada unit dengan absensi tinggi.'
          : 'Kehadiran peserta pada kegiatan latihan terjaga di atas 80%.',
      actionTab: 'attendance',
      actionLabel: 'Cek Presensi',
    },
    {
      id: 'eks_krd_desc',
      code: 'KPI-EKS-03',
      title: 'Kelengkapan Deskripsi Capaian Rapor Ekskul',
      category: 'Ekstrakurikuler',
      actualValue: descPct,
      targetValue: 100,
      unit: '%',
      actualLabel: `${descPct}% (${withDesc}/${periodEnrollments.length})`,
      targetLabel: '100% Terisi',
      ...descEval,
      recommendation:
        withDesc < periodEnrollments.length
          ? `${periodEnrollments.length - withDesc} siswa belum memiliki deskripsi capaian pembina.`
          : 'Semua catatan deskripsi rapor ekstrakurikuler sudah lengkap.',
      actionTab: 'grading',
      actionLabel: 'Lengkapi Deskripsi',
    },
    {
      id: 'eks_krd_ab',
      code: 'KPI-EKS-04',
      title: 'Capaian Predikat Berkembang & Sangat Berkembang (A/B)',
      category: 'Capaian Belajar',
      actualValue: abPct,
      targetValue: 85,
      unit: '%',
      actualLabel: graded.length > 0 ? `${abPct}% (${abCount}/${graded.length})` : 'Belum dinilai',
      targetLabel: '≥ 85%',
      ...abEval,
      recommendation:
        abPct < 85 && graded.length > 0
          ? 'Dampingi siswa berpredikat C/D agar target kompetensi ekstrakurikuler tercapai.'
          : 'Mayoritas peserta ekskul mencapai predikat A atau B.',
    },
    {
      id: 'eks_krd_active',
      code: 'KPI-EKS-05',
      title: 'Keterlaksanaan Unit Ekskul Memiliki Peserta Aktif',
      category: 'Ekstrakurikuler',
      actualValue: runningPct,
      targetValue: 100,
      unit: '%',
      actualLabel: `${runningPct}% (${runningClubs}/${activeClubs.length} unit)`,
      targetLabel: '100% Berjalan',
      ...runningEval,
      recommendation:
        runningClubs < activeClubs.length
          ? `${activeClubs.length - runningClubs} unit aktif belum memiliki anggota terdaftar semester ini.`
          : 'Seluruh unit ekstrakurikuler aktif berjalan dengan peserta terdaftar.',
      actionTab: 'extracurriculars',
      actionLabel: 'Daftar Ekskul',
    },
  ];

  const breakdownRows: RoleKpiBreakdownRow[] = activeClubs
    .map((ek) => {
      const rows = periodEnrollments.filter((e) => e.ekskulId === ek.id);
      const fin = rows.filter((r) => r.status === 'Final').length;
      const rate = rows.length > 0 ? Math.round((fin / rows.length) * 100) : 0;
      const ekAtt = calcAttendanceStats(rows);
      const ekGraded = rows.filter((r) => r.predicate !== '-');
      const ekAB = ekGraded.filter((r) => r.predicate === 'A' || r.predicate === 'B').length;
      const evalRes = resolvePctStatus(rate, 100, rows.length > 0);
      return {
        id: ek.id,
        label: ek.name,
        subLabel: `${ek.category} · Pembina: ${ek.pembinaName || '-'}`,
        metricA: `${rows.length} anggota`,
        metricB: `${fin}/${rows.length} Final (${rate}%)`,
        metricC: `${ekAtt.meetings > 0 ? `${ekAtt.pct}% hadir` : '0 sesi'} · ${ekAB}/${ekGraded.length} A/B`,
        attainmentPct: evalRes.attainmentPct,
        status: evalRes.status,
        note:
          rows.length === 0
            ? 'Belum ada anggota'
            : fin < rows.length
            ? `Sisa ${rows.length - fin} Draft`
            : 'Target unit ekskul tuntas',
      };
    })
    .sort((a, b) => a.attainmentPct - b.attainmentPct || a.label.localeCompare(b.label, 'id'));

  return finalizeReportObject({
    domain: 'ekskul',
    role: 'extracurricular_division',
    reportTitle: 'Laporan KPI Operasional Koordinator Ekstrakurikuler',
    scopeDescription:
      'Memantau finalisasi penilaian, kehadiran latihan, kelengkapan deskripsi, dan predikat A/B khusus seluruh unit ekstrakurikuler.',
    period,
    primarySummaryLabel: 'Kehadiran & Finalisasi Ekskul',
    primarySummaryValue: `${att.pct}% Hadir · ${finalPct}% Final`,
    indicators,
    breakdownTitle: 'Rincian KPI per Unit Ekstrakurikuler',
    breakdownSubtitle: 'Diurutkan dari unit yang paling membutuhkan tindak lanjut finalisasi.',
    breakdownColumns: ['Unit Ekskul', 'Pembina', 'Anggota', 'Finalisasi', 'Hadir & Mutu A/B', 'Status KPI'],
    breakdownRows,
  });
}

function buildEkskulSupervisorReport(ctx: BuildRoleKpiInput): RoleKpiReport {
  const { period, students, enrollments, classes } = ctx;
  const periodEnrollments = enrollments.filter((e) => e.periodId === period.id);
  const activeStudents = students.filter((s) => s.status === 'Aktif');
  const studentBase = activeStudents.length > 0 ? activeStudents : students;

  const finalEk = periodEnrollments.filter((e) => e.status === 'Final').length;
  const finalPct =
    periodEnrollments.length > 0 ? Math.round((finalEk / periodEnrollments.length) * 100) : 0;
  const verEval = resolvePctStatus(finalPct, 100, periodEnrollments.length > 0);

  const graded = periodEnrollments.filter((e) => e.predicate !== '-');
  const abCount = graded.filter((e) => e.predicate === 'A' || e.predicate === 'B').length;
  const abPct = graded.length > 0 ? Math.round((abCount / graded.length) * 100) : 0;
  const abEval = resolvePctStatus(abPct, 85, graded.length > 0);

  const withDesc = periodEnrollments.filter((e) => e.description.trim() !== '').length;
  const descPct =
    periodEnrollments.length > 0 ? Math.round((withDesc / periodEnrollments.length) * 100) : 0;
  const descEval = resolvePctStatus(descPct, 100, periodEnrollments.length > 0);

  const joinedIds = new Set(periodEnrollments.map((e) => e.studentId));
  const joinedCount = studentBase.filter((s) => joinedIds.has(s.id)).length;
  const partPct = studentBase.length > 0 ? Math.round((joinedCount / studentBase.length) * 100) : 0;
  const partEval = resolvePctStatus(partPct, 85, studentBase.length > 0);

  const indicators: RoleKpiIndicator[] = [
    {
      id: 'eks_spv_ver',
      code: 'KPI-EKS-01',
      title: 'Kepatuhan Verifikasi Rapor Ekstrakurikuler',
      category: 'Capaian Belajar',
      actualValue: finalPct,
      targetValue: 100,
      unit: '%',
      actualLabel: `${finalPct}% (${finalEk}/${periodEnrollments.length})`,
      targetLabel: '100% Terverifikasi',
      ...verEval,
      recommendation:
        finalEk < periodEnrollments.length
          ? `${periodEnrollments.length - finalEk} penilaian ekskul masih Draft dan belum sah dicetak.`
          : 'Standar verifikasi rapor ekstrakurikuler terpenuhi 100%.',
      actionTab: 'reports',
      actionLabel: 'Rekap Ekskul',
    },
    {
      id: 'eks_spv_ab',
      code: 'KPI-EKS-02',
      title: 'Mutu Capaian Ekstrakurikuler (Predikat A/B)',
      category: 'Capaian Belajar',
      actualValue: abPct,
      targetValue: 85,
      unit: '%',
      actualLabel: graded.length > 0 ? `${abPct}% (${abCount}/${graded.length})` : 'Belum dinilai',
      targetLabel: '≥ 85%',
      ...abEval,
      recommendation:
        abPct < 85 && graded.length > 0
          ? 'Tinjau pembinaan pada kelas atau unit ekskul yang memiliki proporsi nilai C/D tinggi.'
          : 'Mutu capaian ekstrakurikuler melampaui standar minimal sekolah.',
    },
    {
      id: 'eks_spv_desc',
      code: 'KPI-EKS-03',
      title: 'Kelengkapan Narasi Deskripsi Rapor Ekskul',
      category: 'Ekstrakurikuler',
      actualValue: descPct,
      targetValue: 100,
      unit: '%',
      actualLabel: `${descPct}% (${withDesc}/${periodEnrollments.length})`,
      targetLabel: '100% Lengkap',
      ...descEval,
      recommendation:
        withDesc < periodEnrollments.length
          ? `${periodEnrollments.length - withDesc} entri ekskul belum memiliki deskripsi capaian.`
          : 'Seluruh narasi rapor ekstrakurikuler telah lengkap dan informatif.',
    },
    {
      id: 'eks_spv_part',
      code: 'KPI-EKS-04',
      title: 'Pemerataan Partisipasi Ekskul Peserta Didik',
      category: 'Tata Kelola',
      actualValue: partPct,
      targetValue: 85,
      unit: '%',
      actualLabel: `${partPct}% (${joinedCount}/${studentBase.length} siswa)`,
      targetLabel: '≥ 85%',
      ...partEval,
      recommendation:
        partPct < 85 && studentBase.length > 0
          ? `${studentBase.length - joinedCount} siswa aktif belum tercakup dalam kegiatan ekstrakurikuler.`
          : 'Pemerataan keterlibatan siswa pada ekstrakurikuler sudah memenuhi target.',
    },
  ];

  const classSet = new Set<string>();
  classes.forEach((c) => classSet.add(c.name));
  studentBase.forEach((s) => classSet.add(s.className));
  periodEnrollments.forEach((e) => classSet.add(e.studentClass));

  const breakdownRows: RoleKpiBreakdownRow[] = Array.from(classSet)
    .filter(Boolean)
    .sort((a, b) => a.localeCompare(b, 'id', { numeric: true }))
    .map((cls) => {
      const key = normalizeClassKey(cls);
      const clsStudents = studentBase.filter((s) => normalizeClassKey(s.className) === key);
      const clsEk = periodEnrollments.filter((e) => normalizeClassKey(e.studentClass) === key);
      const fin = clsEk.filter((e) => e.status === 'Final').length;
      const rate = clsEk.length > 0 ? Math.round((fin / clsEk.length) * 100) : 0;
      const clsAB = clsEk.filter((e) => e.predicate === 'A' || e.predicate === 'B').length;
      const clsJoined = clsStudents.filter((s) => clsEk.some((e) => e.studentId === s.id)).length;
      const evalRes = resolvePctStatus(rate, 100, clsEk.length > 0);
      return {
        id: cls,
        label: `Kelas ${cls}`,
        subLabel: `${clsStudents.length} siswa aktif`,
        metricA: `${clsJoined}/${clsStudents.length} ikut ekskul`,
        metricB: clsEk.length > 0 ? `${fin}/${clsEk.length} Final (${rate}%)` : '0 data ekskul',
        metricC: `${clsAB}/${clsEk.length} Predikat A/B`,
        attainmentPct: evalRes.attainmentPct,
        status: evalRes.status,
        note:
          clsEk.length === 0
            ? 'Belum ada kepesertaan ekskul'
            : fin < clsEk.length
            ? `${clsEk.length - fin} penilaian ekskul belum Final`
            : 'Mutu ekskul kelas terverifikasi',
      };
    });

  return finalizeReportObject({
    domain: 'ekskul',
    role: 'national_curriculum_manager',
    reportTitle: 'Laporan KPI Penjaminan Mutu Ekstrakurikuler',
    scopeDescription:
      'Audit mutu capaian, verifikasi e-Rapor, kelengkapan narasi, dan pemerataan partisipasi ekstrakurikuler tiap kelas (Read-Only).',
    period,
    primarySummaryLabel: 'Mutu Ekskul Sekolah',
    primarySummaryValue: `${abPct}% Predikat A/B · ${finalPct}% Final`,
    indicators,
    breakdownTitle: 'Evaluasi Mutu Ekstrakurikuler per Kelas / Rombel',
    breakdownSubtitle: 'Pemantauan cakupan, verifikasi nilai, dan predikat A/B per kelas.',
    breakdownColumns: ['Rombel / Kelas', 'Siswa Aktif', 'Partisipasi Ekskul', 'Verifikasi Nilai', 'Predikat A/B', 'Status Mutu'],
    breakdownRows,
  });
}

function buildEkskulPembinaReport(ctx: BuildRoleKpiInput): RoleKpiReport {
  const { user, period, extracurriculars, enrollments } = ctx;
  const coachedEkskuls =
    isAdminRole(user.role)
      ? extracurriculars.filter((ek) => ek.isActive)
      : getAccessibleExtracurriculars(user, extracurriculars);
  const coachedIds = new Set(coachedEkskuls.map((ek) => ek.id));
  const myEnrollments = enrollments.filter(
    (e) => e.periodId === period.id && coachedIds.has(e.ekskulId)
  );

  const finalEk = myEnrollments.filter((e) => e.status === 'Final').length;
  const finalPct =
    myEnrollments.length > 0 ? Math.round((finalEk / myEnrollments.length) * 100) : 0;
  const finalEval = resolvePctStatus(finalPct, 100, myEnrollments.length > 0);

  const att = calcAttendanceStats(myEnrollments);
  const attEval = resolvePctStatus(att.pct, 80, att.meetings > 0);

  const completeDesc = myEnrollments.filter(
    (e) => e.predicate !== '-' && e.description.trim() !== ''
  ).length;
  const completePct =
    myEnrollments.length > 0 ? Math.round((completeDesc / myEnrollments.length) * 100) : 0;
  const completeEval = resolvePctStatus(completePct, 100, myEnrollments.length > 0);

  const graded = myEnrollments.filter((e) => e.predicate !== '-');
  const abCount = graded.filter((e) => e.predicate === 'A' || e.predicate === 'B').length;
  const abPct = graded.length > 0 ? Math.round((abCount / graded.length) * 100) : 0;
  const abEval = resolvePctStatus(abPct, 85, graded.length > 0);

  const indicators: RoleKpiIndicator[] = [
    {
      id: 'eks_pmb_final',
      code: 'KPI-EKS-01',
      title: 'Ketuntasan Finalisasi Nilai Ekskul Binaan',
      category: 'Ekstrakurikuler',
      actualValue: finalPct,
      targetValue: 100,
      unit: '%',
      actualLabel: `${finalPct}% (${finalEk}/${myEnrollments.length} anggota)`,
      targetLabel: '100% Final',
      ...finalEval,
      recommendation:
        finalEk < myEnrollments.length
          ? `Finalisasi ${myEnrollments.length - finalEk} anggota ekskul binaan yang masih Draft.`
          : 'Seluruh nilai anggota ekskul binaan Anda sudah difinalisasi.',
      actionTab: 'grading',
      actionLabel: 'Input Nilai Ekskul',
    },
    {
      id: 'eks_pmb_att',
      code: 'KPI-EKS-02',
      title: 'Rata-rata Kehadiran Latihan Anggota Binaan',
      category: 'Kehadiran',
      actualValue: att.pct,
      targetValue: 80,
      unit: '%',
      actualLabel:
        att.meetings > 0 ? `${att.pct}% (${att.present}/${att.meetings} sesi)` : 'Belum ada sesi',
      targetLabel: '≥ 80%',
      ...attEval,
      recommendation:
        att.meetings === 0
          ? 'Catat pertemuan latihan melalui menu Presensi Latihan.'
          : att.pct < 80
          ? 'Tindak lanjuti anggota binaan yang sering absen latihan.'
          : 'Kehadiran anggota pada jadwal latihan sangat baik.',
      actionTab: 'attendance',
      actionLabel: 'Input Presensi',
    },
    {
      id: 'eks_pmb_desc',
      code: 'KPI-EKS-03',
      title: 'Kelengkapan Predikat & Catatan Pembina',
      category: 'Ekstrakurikuler',
      actualValue: completePct,
      targetValue: 100,
      unit: '%',
      actualLabel: `${completePct}% (${completeDesc}/${myEnrollments.length})`,
      targetLabel: '100% Lengkap',
      ...completeEval,
      recommendation:
        completeDesc < myEnrollments.length
          ? `${myEnrollments.length - completeDesc} anggota belum memiliki predikat atau deskripsi.`
          : 'Seluruh narasi capaian anggota binaan telah lengkap.',
      actionTab: 'grading',
      actionLabel: 'Lengkapi Catatan',
    },
    {
      id: 'eks_pmb_ab',
      code: 'KPI-EKS-04',
      title: 'Capaian Kompetensi Anggota (Predikat A/B)',
      category: 'Capaian Belajar',
      actualValue: abPct,
      targetValue: 85,
      unit: '%',
      actualLabel: graded.length > 0 ? `${abPct}% (${abCount}/${graded.length})` : 'Belum dinilai',
      targetLabel: '≥ 85%',
      ...abEval,
      recommendation:
        abPct < 85 && graded.length > 0
          ? 'Berikan pendampingan latihan bagi anggota dengan predikat C/D.'
          : 'Capaian kompetensi anggota binaan melampaui target minimal.',
    },
  ];

  const breakdownRows: RoleKpiBreakdownRow[] = coachedEkskuls.map((ek) => {
    const rows = myEnrollments.filter((e) => e.ekskulId === ek.id);
    const fin = rows.filter((r) => r.status === 'Final').length;
    const rate = rows.length > 0 ? Math.round((fin / rows.length) * 100) : 0;
    const ekAtt = calcAttendanceStats(rows);
    const ekGraded = rows.filter((r) => r.predicate !== '-');
    const ekAB = ekGraded.filter((r) => r.predicate === 'A' || r.predicate === 'B').length;
    const evalRes = resolvePctStatus(rate, 100, rows.length > 0);
    return {
      id: ek.id,
      label: ek.name,
      subLabel: `${ek.category} · ${ek.schedule}`,
      metricA: `${rows.length} anggota`,
      metricB: `${fin}/${rows.length} Final (${rate}%)`,
      metricC: `${ekAtt.meetings > 0 ? `${ekAtt.pct}% hadir` : '0 sesi'} · ${ekAB}/${ekGraded.length} A/B`,
      attainmentPct: evalRes.attainmentPct,
      status: evalRes.status,
      note:
        rows.length === 0
          ? 'Belum ada anggota'
          : fin < rows.length
          ? `${rows.length - fin} anggota perlu difinalisasi`
          : 'Unit ekskul tuntas',
    };
  });

  return finalizeReportObject({
    domain: 'ekskul',
    role: 'pembina',
    reportTitle: 'Laporan KPI Pembina Ekstrakurikuler',
    scopeDescription:
      isAdminRole(user.role)
        ? `Simulasi KPI Pembina pada ${coachedEkskuls.length} unit ekstrakurikuler aktif.`
        : `Tercakup khusus pada ${coachedEkskuls.length} unit ekstrakurikuler yang Anda bina.`,
    period,
    primarySummaryLabel: 'Progress Ekskul Binaan',
    primarySummaryValue: `${finalPct}% Final · ${att.pct}% Hadir`,
    indicators,
    breakdownTitle: 'Rincian KPI per Unit Ekstrakurikuler Binaan',
    breakdownSubtitle: 'Keterisian nilai, presensi latihan, dan predikat per unit binaan.',
    breakdownColumns: ['Unit Ekskul', 'Jadwal Latihan', 'Anggota', 'Finalisasi', 'Hadir & Kompetensi', 'Status KPI'],
    breakdownRows,
  });
}

function buildEkskulWaliKelasReport(ctx: BuildRoleKpiInput): RoleKpiReport {
  const { user, period, students, enrollments, scopedClassOverride } = ctx;
  const rawAssigned = scopedClassOverride?.trim() || getNormalizedAssignedClass(user);
  const classKey = rawAssigned ? normalizeClassKey(rawAssigned) : '';
  const activeStudents = students.filter((s) => s.status === 'Aktif');
  const scopedStudents = (activeStudents.length > 0 ? activeStudents : students).filter(
    (s) => !classKey || normalizeClassKey(s.className) === classKey
  );
  const periodEnrollments = enrollments.filter(
    (e) =>
      e.periodId === period.id &&
      (!classKey || normalizeClassKey(e.studentClass) === classKey)
  );

  const joinedIds = new Set(periodEnrollments.map((e) => e.studentId));
  const joinedCount = scopedStudents.filter((s) => joinedIds.has(s.id)).length;
  const partPct =
    scopedStudents.length > 0 ? Math.round((joinedCount / scopedStudents.length) * 100) : 0;
  const partEval = resolvePctStatus(partPct, 90, scopedStudents.length > 0);

  const att = calcAttendanceStats(periodEnrollments);
  const attEval = resolvePctStatus(att.pct, 85, att.meetings > 0);

  const finalEk = periodEnrollments.filter((e) => e.status === 'Final').length;
  const finalPct =
    periodEnrollments.length > 0 ? Math.round((finalEk / periodEnrollments.length) * 100) : 0;
  const finalEval = resolvePctStatus(finalPct, 100, periodEnrollments.length > 0);

  const graded = periodEnrollments.filter((e) => e.predicate !== '-');
  const abCount = graded.filter((e) => e.predicate === 'A' || e.predicate === 'B').length;
  const abPct = graded.length > 0 ? Math.round((abCount / graded.length) * 100) : 0;
  const abEval = resolvePctStatus(abPct, 85, graded.length > 0);

  const scopeLabel = rawAssigned ? `Kelas ${rawAssigned}` : 'Seluruh Kelas';

  const indicators: RoleKpiIndicator[] = [
    {
      id: 'eks_wlk_part',
      code: 'KPI-EKS-01',
      title: `Partisipasi Ekskul Siswa (${scopeLabel})`,
      category: 'Ekstrakurikuler',
      actualValue: partPct,
      targetValue: 90,
      unit: '%',
      actualLabel: `${partPct}% (${joinedCount}/${scopedStudents.length} siswa)`,
      targetLabel: '≥ 90%',
      ...partEval,
      recommendation:
        joinedCount < scopedStudents.length
          ? `${scopedStudents.length - joinedCount} siswa kelas belum mengikuti unit ekstrakurikuler.`
          : 'Partisipasi siswa kelas dalam ekstrakurikuler sangat baik.',
      actionTab: 'students',
      actionLabel: 'Lihat Siswa Kelas',
    },
    {
      id: 'eks_wlk_att',
      code: 'KPI-EKS-02',
      title: 'Kedisiplinan Kehadiran Ekskul Siswa Kelas',
      category: 'Kehadiran',
      actualValue: att.pct,
      targetValue: 85,
      unit: '%',
      actualLabel:
        att.meetings > 0 ? `${att.pct}% (${att.present}/${att.meetings} sesi)` : 'Belum ada sesi',
      targetLabel: '≥ 85%',
      ...attEval,
      recommendation:
        att.pct < 85 && att.meetings > 0
          ? 'Koordinasikan ketidakhadiran siswa kelas dengan orang tua dan pembina ekskul.'
          : 'Rata-rata kehadiran siswa kelas pada latihan ekskul memenuhi target.',
    },
    {
      id: 'eks_wlk_final',
      code: 'KPI-EKS-03',
      title: 'Kesiapan Verifikasi Nilai Ekskul Siswa Kelas',
      category: 'Ekstrakurikuler',
      actualValue: finalPct,
      targetValue: 100,
      unit: '%',
      actualLabel: `${finalPct}% (${finalEk}/${periodEnrollments.length})`,
      targetLabel: '100% Final',
      ...finalEval,
      recommendation:
        finalEk < periodEnrollments.length
          ? `${periodEnrollments.length - finalEk} nilai ekskul siswa kelas masih menunggu finalisasi pembina.`
          : 'Seluruh nilai ekskul siswa kelas siap dicetak di rapor.',
      actionTab: 'reports',
      actionLabel: 'Rekap Ekskul',
    },
    {
      id: 'eks_wlk_ab',
      code: 'KPI-EKS-04',
      title: 'Capaian Predikat Ekskul A/B Siswa Kelas',
      category: 'Capaian Belajar',
      actualValue: abPct,
      targetValue: 85,
      unit: '%',
      actualLabel: graded.length > 0 ? `${abPct}% (${abCount}/${graded.length})` : 'Belum dinilai',
      targetLabel: '≥ 85%',
      ...abEval,
      recommendation:
        abPct < 85 && graded.length > 0
          ? 'Motivasi siswa dengan predikat C/D agar lebih aktif pada kegiatan ekskul.'
          : 'Mayoritas siswa kelas memperoleh predikat Berkembang/Sangat Berkembang.',
    },
  ];

  const breakdownRows: RoleKpiBreakdownRow[] = scopedStudents
    .map((st) => {
      const stEk = periodEnrollments.filter((e) => e.studentId === st.id);
      const stAtt = calcAttendanceStats(stEk);
      const fin = stEk.filter((e) => e.status === 'Final').length;
      const hasEk = stEk.length > 0;
      const pct = !hasEk ? 0 : Math.round((fin / stEk.length) * 100);
      const status: KpiStatus = !hasEk
        ? 'Perlu Perhatian'
        : fin === stEk.length
        ? 'Tercapai'
        : fin > 0
        ? 'Mendekati Target'
        : 'Perlu Perhatian';
      return {
        id: st.id,
        label: st.fullName,
        subLabel: `NIS ${st.nis} · Kelas ${st.className}`,
        metricA: stEk.map((e) => `${e.ekskulName} (${e.predicate})`).join(', ') || 'Belum ikut ekskul',
        metricB: stAtt.meetings > 0 ? `Hadir ${stAtt.pct}%` : '-',
        metricC: hasEk ? `${fin}/${stEk.length} Final` : '0 ekskul',
        attainmentPct: pct,
        status,
        note: !hasEk
          ? 'Belum terdaftar di ekskul'
          : fin === stEk.length
          ? 'Rapor ekskul siap'
          : `${stEk.length - fin} ekskul masih Draft`,
      };
    })
    .sort((a, b) => a.attainmentPct - b.attainmentPct || a.label.localeCompare(b.label, 'id'));

  return finalizeReportObject({
    domain: 'ekskul',
    role: 'wali_kelas',
    reportTitle: `Laporan KPI Ekstrakurikuler Wali Kelas (${scopeLabel})`,
    scopeDescription: rawAssigned
      ? `Pemantauan kepesertaan, presensi, dan kesiapan rapor ekstrakurikuler khusus siswa Kelas ${rawAssigned}.`
      : 'Pemantauan ekstrakurikuler siswa lintas kelas (atur Kelas Binaan di Hak Akses untuk filter satu rombel).',
    period,
    primarySummaryLabel: 'Ekskul Kelas Binaan',
    primarySummaryValue: `${partPct}% Ikut · ${finalPct}% Final`,
    indicators,
    breakdownTitle: `Pemantauan KPI Ekskul per Siswa (${scopeLabel})`,
    breakdownSubtitle: 'Siswa tanpa ekskul atau masih berstatus Draft ditampilkan lebih dulu.',
    breakdownColumns: ['Siswa & NIS', 'Kelas', 'Ekskul Diikuti', 'Kehadiran', 'Verifikasi', 'Status KPI'],
    breakdownRows,
  });
}

function buildEkskulStudentReport(ctx: BuildRoleKpiInput): RoleKpiReport {
  const { user, period, students, enrollments, scopedStudentId } = ctx;
  const targetStudentId = scopedStudentId || user.studentId || students[0]?.id || '';
  const targetStudent = students.find((s) => s.id === targetStudentId) || null;

  const myEk = enrollments.filter(
    (e) => e.periodId === period.id && (!targetStudentId || e.studentId === targetStudentId)
  );
  const clubEval = resolveCountStatus(myEk.length, 1, 'ekskul', true);
  const att = calcAttendanceStats(myEk);
  const attEval = resolvePctStatus(att.pct, 80, att.meetings > 0);

  const graded = myEk.filter((e) => e.predicate !== '-');
  const abCount = graded.filter((e) => e.predicate === 'A' || e.predicate === 'B').length;
  const abPct = graded.length > 0 ? Math.round((abCount / graded.length) * 100) : 0;
  const abEval = resolvePctStatus(abPct, 100, graded.length > 0);

  const finalCount = myEk.filter((e) => e.status === 'Final').length;
  const finalPct = myEk.length > 0 ? Math.round((finalCount / myEk.length) * 100) : 0;
  const finalEval = resolvePctStatus(finalPct, 100, myEk.length > 0);

  const indicators: RoleKpiIndicator[] = [
    {
      id: 'eks_sis_club',
      code: 'KPI-EKS-01',
      title: 'Keaktifan Mengikuti Ekstrakurikuler',
      category: 'Ekstrakurikuler',
      actualValue: myEk.length,
      targetValue: 1,
      unit: 'unit',
      actualLabel: `${myEk.length} unit ekskul`,
      targetLabel: '≥ 1 unit ekskul',
      ...clubEval,
      recommendation:
        myEk.length === 0
          ? 'Hubungi pembina atau koordinator untuk mendaftar ekstrakurikuler pilihan.'
          : 'Aktif mengembangkan minat dan bakat melalui kegiatan ekstrakurikuler.',
    },
    {
      id: 'eks_sis_att',
      code: 'KPI-EKS-02',
      title: 'Kedisiplinan Kehadiran Latihan',
      category: 'Kehadiran',
      actualValue: att.pct,
      targetValue: 80,
      unit: '%',
      actualLabel:
        att.meetings > 0 ? `${att.pct}% (${att.present}/${att.meetings} sesi)` : 'Belum ada sesi',
      targetLabel: '≥ 80%',
      ...attEval,
      recommendation:
        att.pct < 80 && att.meetings > 0
          ? 'Tingkatkan kehadiran latihan rutin agar memenuhi syarat minimal capaian.'
          : 'Kehadiran latihan ekstrakurikuler sudah memenuhi standar.',
    },
    {
      id: 'eks_sis_ab',
      code: 'KPI-EKS-03',
      title: 'Capaian Predikat Berkembang / Sangat Berkembang (A/B)',
      category: 'Capaian Belajar',
      actualValue: abPct,
      targetValue: 100,
      unit: '%',
      actualLabel: graded.length > 0 ? `${abPct}% (${abCount}/${graded.length})` : 'Belum dinilai',
      targetLabel: '100% Predikat A/B',
      ...abEval,
      recommendation:
        abPct < 100 && graded.length > 0
          ? 'Perhatikan catatan pembina untuk meningkatkan indikator praktik.'
          : 'Semua unit ekstrakurikuler meraih predikat Berkembang/Sangat Berkembang.',
    },
    {
      id: 'eks_sis_final',
      code: 'KPI-EKS-04',
      title: 'Kesiapan Rapor Ekskul Terverifikasi',
      category: 'Tata Kelola',
      actualValue: finalPct,
      targetValue: 100,
      unit: '%',
      actualLabel: `${finalPct}% (${finalCount}/${myEk.length})`,
      targetLabel: '100% Final',
      ...finalEval,
      recommendation:
        finalCount < myEk.length
          ? `${myEk.length - finalCount} nilai ekskul masih menunggu verifikasi Final pembina.`
          : 'Seluruh laporan ekstrakurikuler Anda sudah siap diunduh PDF.',
    },
  ];

  const breakdownRows: RoleKpiBreakdownRow[] = myEk.map((e) => {
    const itemAtt =
      e.totalMeetings > 0 ? Math.min(100, Math.round((e.attendanceCount / e.totalMeetings) * 100)) : 0;
    const isOk = (e.predicate === 'A' || e.predicate === 'B') && (e.totalMeetings === 0 || itemAtt >= 80);
    return {
      id: e.id,
      label: e.ekskulName,
      subLabel: `Status: ${e.status}`,
      metricA: e.totalMeetings > 0 ? `Hadir ${itemAtt}% (${e.attendanceCount}/${e.totalMeetings})` : 'Belum presensi',
      metricB: `Predikat ${e.predicate}`,
      metricC: e.finalScore > 0 ? `Nilai ${e.finalScore.toFixed(1)}` : 'Penilaian Predikat',
      attainmentPct: e.predicate === '-' ? 0 : isOk ? 100 : 75,
      status:
        e.predicate === '-'
          ? 'Belum Ada Data'
          : isOk
          ? 'Tercapai'
          : 'Mendekati Target',
      note: e.description?.trim() || 'Menunggu catatan capaian pembina',
    };
  });

  const studentLabel = targetStudent
    ? `${targetStudent.fullName} (NIS ${targetStudent.nis} · Kelas ${targetStudent.className})`
    : user.displayName;

  return finalizeReportObject({
    domain: 'ekskul',
    role: 'siswa',
    reportTitle: 'Laporan KPI Ekstrakurikuler Peserta Didik',
    scopeDescription: `Capaian keaktifan, kehadiran latihan, dan predikat ekstrakurikuler untuk ${studentLabel}.`,
    period,
    primarySummaryLabel: 'Pencapaian Ekskul',
    primarySummaryValue: `${att.pct}% Hadir · ${myEk.length} Ekskul`,
    indicators,
    breakdownTitle: 'Rincian KPI per Ekstrakurikuler Diikuti',
    breakdownSubtitle: 'Rekap target kehadiran dan predikat tiap unit ekstrakurikuler siswa.',
    breakdownColumns: ['Ekstrakurikuler', 'Status', 'Kehadiran', 'Predikat', 'Nilai Akhir', 'Status KPI'],
    breakdownRows,
  });
}

/* ============================================================================
 * 2. LAPORAN KPI KOKURIKULER (PER ROLE)
 * ========================================================================== */

function buildKokurikulerAdminReport(
  ctx: BuildRoleKpiInput,
  reportRole: UserRole = 'admin'
): RoleKpiReport {
  const { period, students, kokurikulerProjects, kokurikulerAssessments } = ctx;
  const activeStudents = students.filter((s) => s.status === 'Aktif');
  const studentBase = activeStudents.length > 0 ? activeStudents : students;
  const periodProjects = kokurikulerProjects.filter((p) => p.periodId === period.id && p.isActive);
  const periodAssessments = kokurikulerAssessments.filter((a) => a.periodId === period.id);

  // 1. Cakupan Siswa dalam Projek Kokurikuler (>= 90%)
  const coveredIds = new Set(periodAssessments.map((a) => a.studentId));
  const coveredCount = studentBase.filter((s) => coveredIds.has(s.id)).length;
  const covPct = studentBase.length > 0 ? Math.round((coveredCount / studentBase.length) * 100) : 0;
  const covEval = resolvePctStatus(covPct, 90, studentBase.length > 0);

  // 2. Finalisasi Penilaian Kokurikuler Sekolah (100%)
  const finalCount = periodAssessments.filter((a) => a.status === 'Final').length;
  const finalPct =
    periodAssessments.length > 0 ? Math.round((finalCount / periodAssessments.length) * 100) : 0;
  const finalEval = resolvePctStatus(finalPct, 100, periodAssessments.length > 0);

  // 3. Pemetaan Fasilitator Kegiatan Aktif (100%)
  const mappedProj = periodProjects.filter((p) => Boolean(p.facilitatorName?.trim())).length;
  const mapPct = periodProjects.length > 0 ? Math.round((mappedProj / periodProjects.length) * 100) : 0;
  const mapEval = resolvePctStatus(mapPct, 100, periodProjects.length > 0);

  // 4. Cakupan Fase Kokurikuler (3 Fase: A, B, C)
  const coveredPhases = new Set(periodProjects.map((p) => p.phase));
  const phaseEval = resolveCountStatus(coveredPhases.size, 3, 'fase', periodProjects.length > 0);

  const indicators: RoleKpiIndicator[] = [
    {
      id: 'kok_adm_cov',
      code: 'KPI-KOK-01',
      title: 'Cakupan Siswa dalam Penilaian Kokurikuler',
      category: 'Kokurikuler',
      actualValue: covPct,
      targetValue: 90,
      unit: '%',
      actualLabel: `${covPct}% (${coveredCount}/${studentBase.length} siswa)`,
      targetLabel: '≥ 90%',
      ...covEval,
      recommendation:
        covPct < 90 && studentBase.length > 0
          ? `${studentBase.length - coveredCount} siswa aktif belum terdaftar pada projek kokurikuler.`
          : 'Cakupan peserta didik dalam program kokurikuler sudah memenuhi standar.',
      actionTab: 'academic',
      actionSubTab: 'grading',
      actionLabel: 'Daftarkan Peserta',
    },
    {
      id: 'kok_adm_final',
      code: 'KPI-KOK-02',
      title: 'Ketuntasan Finalisasi Rapor Kokurikuler (e-Rapor)',
      category: 'Kokurikuler',
      actualValue: finalPct,
      targetValue: 100,
      unit: '%',
      actualLabel: `${finalPct}% (${finalCount}/${periodAssessments.length})`,
      targetLabel: '100% Final',
      ...finalEval,
      recommendation:
        finalCount < periodAssessments.length
          ? `${periodAssessments.length - finalCount} penilaian kokurikuler masih Draft.`
          : 'Seluruh penilaian projek kokurikuler sekolah sudah Final.',
      actionTab: 'academic',
      actionSubTab: 'grading',
      actionLabel: 'Buka Penilaian Kokurikuler',
    },
    {
      id: 'kok_adm_map',
      code: 'KPI-KOK-03',
      title: 'Pemetaan Fasilitator Kegiatan Kokurikuler Aktif',
      category: 'Tata Kelola',
      actualValue: mapPct,
      targetValue: 100,
      unit: '%',
      actualLabel: `${mapPct}% (${mappedProj}/${periodProjects.length} kegiatan)`,
      targetLabel: '100% Terpetakan',
      ...mapEval,
      recommendation:
        mappedProj < periodProjects.length
          ? `${periodProjects.length - mappedProj} kegiatan belum memiliki fasilitator.`
          : 'Seluruh projek kokurikuler aktif memiliki fasilitator penanggung jawab.',
      actionTab: 'academic',
      actionSubTab: 'projects',
      actionLabel: 'Kelola Kegiatan',
    },
    {
      id: 'kok_adm_phase',
      code: 'KPI-KOK-04',
      title: 'Cakupan Fase Pelaksanaan (Fase A, B, dan C)',
      category: 'Kokurikuler',
      actualValue: coveredPhases.size,
      targetValue: 3,
      unit: 'fase',
      actualLabel:
        coveredPhases.size > 0
          ? `${coveredPhases.size}/3 fase (${Array.from(coveredPhases).sort().join(', ')})`
          : '0/3 fase',
      targetLabel: '3 Fase (A, B, C)',
      ...phaseEval,
      recommendation:
        coveredPhases.size < 3
          ? 'Pastikan setiap jenjang fase (A, B, dan C) memiliki projek kokurikuler aktif.'
          : 'Seluruh fase SD telah terakomodasi dalam kegiatan kokurikuler.',
      actionTab: 'academic',
      actionSubTab: 'projects',
      actionLabel: 'Lihat Projek',
    },
  ];

  const breakdownRows: RoleKpiBreakdownRow[] = periodProjects.map((proj) => {
    const rows = periodAssessments.filter((a) => a.projectId === proj.id);
    const fin = rows.filter((a) => a.status === 'Final').length;
    const rate = rows.length > 0 ? Math.round((fin / rows.length) * 100) : 0;
    const bsh = rows.filter((a) => a.overallPredicate === 'BSH' || a.overallPredicate === 'SB').length;
    const evalRes = resolvePctStatus(rate, 100, rows.length > 0);
    return {
      id: proj.id,
      label: proj.title,
      subLabel: `${proj.phase} · Fasilitator: ${proj.facilitatorName || '-'}`,
      metricA: `${rows.length} siswa`,
      metricB: `${fin}/${rows.length} Final (${rate}%)`,
      metricC: `${bsh}/${rows.length} BSH/SB · ${proj.theme}`,
      attainmentPct: evalRes.attainmentPct,
      status: evalRes.status,
      note:
        rows.length === 0
          ? 'Belum ada peserta dinilai'
          : fin < rows.length
          ? `${rows.length - fin} penilaian masih Draft`
          : 'Projek terverifikasi Final',
    };
  });

  return finalizeReportObject({
    domain: 'kokurikuler',
    role: reportRole,
    reportTitle: 'Laporan KPI Tata Kelola Kokurikuler Sekolah',
    scopeDescription:
      'Mengukur cakupan siswa lintas fase (A–C), kesiapan fasilitator, dan ketuntasan finalisasi e-Rapor Kokurikuler.',
    period,
    primarySummaryLabel: 'Kesiapan Kokurikuler Sekolah',
    primarySummaryValue: `${finalPct}% Final · ${coveredPhases.size}/3 Fase`,
    indicators,
    breakdownTitle: 'Evaluasi KPI per Kegiatan / Projek Kokurikuler',
    breakdownSubtitle: 'Ketercapaian finalisasi dan sebaran BSH/SB untuk tiap kegiatan kokurikuler.',
    breakdownColumns: ['Kegiatan Kokurikuler', 'Fase & Fasilitator', 'Peserta', 'Finalisasi', 'Capaian BSH/SB & Tema', 'Status KPI'],
    breakdownRows,
  });
}

function buildKokurikulerCoordinatorReport(ctx: BuildRoleKpiInput): RoleKpiReport {
  const { period, kokurikulerProjects, kokurikulerAssessments } = ctx;
  const periodProjects = kokurikulerProjects.filter((p) => p.periodId === period.id && p.isActive);
  const periodAssessments = kokurikulerAssessments.filter((a) => a.periodId === period.id);

  const finalCount = periodAssessments.filter((a) => a.status === 'Final').length;
  const finalPct =
    periodAssessments.length > 0 ? Math.round((finalCount / periodAssessments.length) * 100) : 0;
  const finalEval = resolvePctStatus(finalPct, 100, periodAssessments.length > 0);

  const completeNotes = periodAssessments.filter(
    (a) => a.overallPredicate !== '-' && a.processNote.trim() !== ''
  ).length;
  const notePct =
    periodAssessments.length > 0 ? Math.round((completeNotes / periodAssessments.length) * 100) : 0;
  const noteEval = resolvePctStatus(notePct, 100, periodAssessments.length > 0);

  const graded = periodAssessments.filter((a) => a.overallPredicate !== '-');
  const bshSb = graded.filter(
    (a) => a.overallPredicate === 'BSH' || a.overallPredicate === 'SB'
  ).length;
  const bshPct = graded.length > 0 ? Math.round((bshSb / graded.length) * 100) : 0;
  const bshEval = resolvePctStatus(bshPct, 80, graded.length > 0);

  const activeWithAssessments = periodProjects.filter((p) =>
    periodAssessments.some((a) => a.projectId === p.id)
  ).length;
  const runPct =
    periodProjects.length > 0 ? Math.round((activeWithAssessments / periodProjects.length) * 100) : 0;
  const runEval = resolvePctStatus(runPct, 100, periodProjects.length > 0);

  const indicators: RoleKpiIndicator[] = [
    {
      id: 'kok_krd_final',
      code: 'KPI-KOK-01',
      title: 'Ketuntasan Finalisasi Seluruh Projek Kokurikuler',
      category: 'Kokurikuler',
      actualValue: finalPct,
      targetValue: 100,
      unit: '%',
      actualLabel: `${finalPct}% (${finalCount}/${periodAssessments.length})`,
      targetLabel: '100% Final',
      ...finalEval,
      recommendation:
        finalCount < periodAssessments.length
          ? `Koordinasikan ${periodAssessments.length - finalCount} penilaian yang masih Draft dengan fasilitator.`
          : 'Seluruh kegiatan kokurikuler sudah difinalisasi.',
      actionTab: 'academic',
      actionSubTab: 'grading',
      actionLabel: 'Input Nilai Kokurikuler',
    },
    {
      id: 'kok_krd_notes',
      code: 'KPI-KOK-02',
      title: 'Kelengkapan Skor Dimensi & Catatan Proses',
      category: 'Kokurikuler',
      actualValue: notePct,
      targetValue: 100,
      unit: '%',
      actualLabel: `${notePct}% (${completeNotes}/${periodAssessments.length})`,
      targetLabel: '100% Lengkap',
      ...noteEval,
      recommendation:
        completeNotes < periodAssessments.length
          ? `${periodAssessments.length - completeNotes} siswa belum memiliki catatan proses lengkap.`
          : 'Seluruh penilaian memiliki skor dimensi dan catatan proses.',
      actionTab: 'academic',
      actionSubTab: 'grading',
      actionLabel: 'Lengkapi Catatan',
    },
    {
      id: 'kok_krd_bsh',
      code: 'KPI-KOK-03',
      title: 'Capaian Dimensi Profil Lulusan (BSH & SB)',
      category: 'Capaian Belajar',
      actualValue: bshPct,
      targetValue: 80,
      unit: '%',
      actualLabel: graded.length > 0 ? `${bshPct}% (${bshSb}/${graded.length})` : 'Belum dinilai',
      targetLabel: '≥ 80%',
      ...bshEval,
      recommendation:
        bshPct < 80 && graded.length > 0
          ? 'Berikan pendampingan pada siswa kategori BB/MB selama proses projek.'
          : 'Capaian dimensi Profil Pelajar siswa sudah melampaui target 80%.',
    },
    {
      id: 'kok_krd_run',
      code: 'KPI-KOK-04',
      title: 'Keterlaksanaan Kegiatan Kokurikuler Aktif',
      category: 'Kokurikuler',
      actualValue: runPct,
      targetValue: 100,
      unit: '%',
      actualLabel: `${runPct}% (${activeWithAssessments}/${periodProjects.length} kegiatan)`,
      targetLabel: '100% Berjalan',
      ...runEval,
      recommendation:
        activeWithAssessments < periodProjects.length
          ? `${periodProjects.length - activeWithAssessments} kegiatan aktif belum memiliki data penilaian.`
          : 'Seluruh projek kokurikuler aktif berjalan dengan peserta terdata.',
      actionTab: 'academic',
      actionSubTab: 'projects',
      actionLabel: 'Daftar Kegiatan',
    },
  ];

  const breakdownRows: RoleKpiBreakdownRow[] = periodProjects
    .map((proj) => {
      const rows = periodAssessments.filter((a) => a.projectId === proj.id);
      const fin = rows.filter((a) => a.status === 'Final').length;
      const rate = rows.length > 0 ? Math.round((fin / rows.length) * 100) : 0;
      const bsh = rows.filter((a) => a.overallPredicate === 'BSH' || a.overallPredicate === 'SB').length;
      const evalRes = resolvePctStatus(rate, 100, rows.length > 0);
      return {
        id: proj.id,
        label: proj.title,
        subLabel: `${proj.phase} · Fasilitator: ${proj.facilitatorName || '-'}`,
        metricA: `${rows.length} siswa`,
        metricB: `${fin}/${rows.length} Final (${rate}%)`,
        metricC: `${bsh}/${rows.length} BSH/SB · ${proj.dimensions.length} dimensi`,
        attainmentPct: evalRes.attainmentPct,
        status: evalRes.status,
        note:
          rows.length === 0
            ? 'Belum ada peserta dinilai'
            : fin < rows.length
            ? `Sisa ${rows.length - fin} Draft`
            : 'Target kegiatan kokurikuler tuntas',
      };
    })
    .sort((a, b) => a.attainmentPct - b.attainmentPct || a.label.localeCompare(b.label, 'id'));

  return finalizeReportObject({
    domain: 'kokurikuler',
    role: 'extracurricular_division',
    reportTitle: 'Laporan KPI Operasional Kokurikuler (Koordinator)',
    scopeDescription:
      'Memantau finalisasi penilaian projek kokurikuler, kelengkapan catatan proses, dan ketercapaian dimensi BSH/SB.',
    period,
    primarySummaryLabel: 'Operasional Kokurikuler',
    primarySummaryValue: `${finalPct}% Final · ${bshPct}% BSH/SB`,
    indicators,
    breakdownTitle: 'Rincian KPI per Kegiatan Kokurikuler',
    breakdownSubtitle: 'Diurutkan dari kegiatan yang paling membutuhkan tindak lanjut finalisasi.',
    breakdownColumns: ['Kegiatan Kokurikuler', 'Fase & Fasilitator', 'Peserta', 'Finalisasi', 'Mutu BSH/SB', 'Status KPI'],
    breakdownRows,
  });
}

function buildKokurikulerSupervisorReport(ctx: BuildRoleKpiInput): RoleKpiReport {
  const { period, students, kokurikulerProjects, kokurikulerAssessments, classes } = ctx;
  const activeStudents = students.filter((s) => s.status === 'Aktif');
  const studentBase = activeStudents.length > 0 ? activeStudents : students;
  const periodProjects = kokurikulerProjects.filter((p) => p.periodId === period.id && p.isActive);
  const periodAssessments = kokurikulerAssessments.filter((a) => a.periodId === period.id);

  const finalKok = periodAssessments.filter((a) => a.status === 'Final').length;
  const finalPct =
    periodAssessments.length > 0 ? Math.round((finalKok / periodAssessments.length) * 100) : 0;
  const verEval = resolvePctStatus(finalPct, 100, periodAssessments.length > 0);

  const graded = periodAssessments.filter((a) => a.overallPredicate !== '-');
  const bshSb = graded.filter(
    (a) => a.overallPredicate === 'BSH' || a.overallPredicate === 'SB'
  ).length;
  const bshPct = graded.length > 0 ? Math.round((bshSb / graded.length) * 100) : 0;
  const bshEval = resolvePctStatus(bshPct, 80, graded.length > 0);

  const coveredPhases = new Set(periodProjects.map((p) => p.phase));
  const phaseEval = resolveCountStatus(coveredPhases.size, 3, 'fase', periodProjects.length > 0);

  const withNotes = periodAssessments.filter((a) => a.processNote.trim() !== '').length;
  const notePct =
    periodAssessments.length > 0 ? Math.round((withNotes / periodAssessments.length) * 100) : 0;
  const noteEval = resolvePctStatus(notePct, 100, periodAssessments.length > 0);

  const indicators: RoleKpiIndicator[] = [
    {
      id: 'kok_spv_ver',
      code: 'KPI-KOK-01',
      title: 'Kepatuhan Verifikasi e-Rapor Kokurikuler',
      category: 'Kokurikuler',
      actualValue: finalPct,
      targetValue: 100,
      unit: '%',
      actualLabel: `${finalPct}% (${finalKok}/${periodAssessments.length})`,
      targetLabel: '100% Terverifikasi',
      ...verEval,
      recommendation:
        finalKok < periodAssessments.length
          ? `${periodAssessments.length - finalKok} penilaian kokurikuler belum berstatus Final.`
          : 'Seluruh rapor projek kokurikuler lolos verifikasi.',
      actionTab: 'academic',
      actionSubTab: 'reports',
      actionLabel: 'Rekap Kokurikuler',
    },
    {
      id: 'kok_spv_bsh',
      code: 'KPI-KOK-02',
      title: 'Mutu Capaian Dimensi Profil Lulusan (BSH & SB)',
      category: 'Capaian Belajar',
      actualValue: bshPct,
      targetValue: 80,
      unit: '%',
      actualLabel: graded.length > 0 ? `${bshPct}% (${bshSb}/${graded.length})` : 'Belum dinilai',
      targetLabel: '≥ 80%',
      ...bshEval,
      recommendation:
        bshPct < 80 && graded.length > 0
          ? 'Evaluasi strategi fasilitasi projek pada rombel dengan capaian BB/MB tinggi.'
          : 'Capaian dimensi Profil Pelajar siswa memenuhi standar mutu.',
    },
    {
      id: 'kok_spv_phase',
      code: 'KPI-KOK-03',
      title: 'Cakupan Fase Pelaksanaan Kokurikuler (Fase A–C)',
      category: 'Kokurikuler',
      actualValue: coveredPhases.size,
      targetValue: 3,
      unit: 'fase',
      actualLabel:
        coveredPhases.size > 0
          ? `${coveredPhases.size}/3 fase (${Array.from(coveredPhases).sort().join(', ')})`
          : '0/3 fase',
      targetLabel: '3 Fase (A, B, C)',
      ...phaseEval,
      recommendation:
        coveredPhases.size < 3
          ? 'Pastikan Fase A, B, dan C masing-masing memiliki projek aktif.'
          : 'Seluruh fase pembelajaran tercakup dalam program kokurikuler.',
      actionTab: 'academic',
      actionSubTab: 'projects',
      actionLabel: 'Lihat Kegiatan',
    },
    {
      id: 'kok_spv_notes',
      code: 'KPI-KOK-04',
      title: 'Kelengkapan Catatan Proses e-Rapor Kokurikuler',
      category: 'Kokurikuler',
      actualValue: notePct,
      targetValue: 100,
      unit: '%',
      actualLabel: `${notePct}% (${withNotes}/${periodAssessments.length})`,
      targetLabel: '100% Lengkap',
      ...noteEval,
      recommendation:
        withNotes < periodAssessments.length
          ? `${periodAssessments.length - withNotes} penilaian belum memiliki catatan proses deskriptif.`
          : 'Seluruh penilaian kokurikuler dilengkapi catatan proses yang baik.',
    },
  ];

  const classSet = new Set<string>();
  classes.forEach((c) => classSet.add(c.name));
  studentBase.forEach((s) => classSet.add(s.className));
  periodAssessments.forEach((a) => classSet.add(a.studentClass));

  const breakdownRows: RoleKpiBreakdownRow[] = Array.from(classSet)
    .filter(Boolean)
    .sort((a, b) => a.localeCompare(b, 'id', { numeric: true }))
    .map((cls) => {
      const key = normalizeClassKey(cls);
      const clsStudents = studentBase.filter((s) => normalizeClassKey(s.className) === key);
      const clsKok = periodAssessments.filter((a) => normalizeClassKey(a.studentClass) === key);
      const fin = clsKok.filter((a) => a.status === 'Final').length;
      const rate = clsKok.length > 0 ? Math.round((fin / clsKok.length) * 100) : 0;
      const bsh = clsKok.filter(
        (a) => a.overallPredicate === 'BSH' || a.overallPredicate === 'SB'
      ).length;
      const joined = clsStudents.filter((s) => clsKok.some((a) => a.studentId === s.id)).length;
      const evalRes = resolvePctStatus(rate, 100, clsKok.length > 0);
      return {
        id: cls,
        label: `Kelas ${cls}`,
        subLabel: `${clsStudents.length} siswa aktif`,
        metricA: `${joined}/${clsStudents.length} dinilai`,
        metricB: clsKok.length > 0 ? `${fin}/${clsKok.length} Final (${rate}%)` : '0 kokurikuler',
        metricC: `${bsh}/${clsKok.length} BSH/SB`,
        attainmentPct: evalRes.attainmentPct,
        status: evalRes.status,
        note:
          clsKok.length === 0
            ? 'Belum ada penilaian kokurikuler'
            : fin < clsKok.length
            ? `${clsKok.length - fin} penilaian belum Final`
            : 'Mutu kokurikuler kelas terverifikasi',
      };
    });

  return finalizeReportObject({
    domain: 'kokurikuler',
    role: 'national_curriculum_manager',
    reportTitle: 'Laporan KPI Penjaminan Mutu Kokurikuler',
    scopeDescription:
      'Audit standar verifikasi e-Rapor Kokurikuler, capaian dimensi BSH/SB, cakupan fase A–C, dan mutu per kelas (Read-Only).',
    period,
    primarySummaryLabel: 'Mutu Kokurikuler Sekolah',
    primarySummaryValue: `${bshPct}% BSH/SB · ${finalPct}% Final`,
    indicators,
    breakdownTitle: 'Evaluasi Mutu Kokurikuler per Kelas / Rombel',
    breakdownSubtitle: 'Pemantauan cakupan peserta, verifikasi Final, dan capaian BSH/SB tiap kelas.',
    breakdownColumns: ['Rombel / Kelas', 'Siswa Aktif', 'Peserta Projek', 'Verifikasi Final', 'Capaian BSH/SB', 'Status Mutu'],
    breakdownRows,
  });
}

function buildKokurikulerPembinaReport(ctx: BuildRoleKpiInput): RoleKpiReport {
  const { user, period, kokurikulerProjects, kokurikulerAssessments } = ctx;
  const coachedProjects =
    isAdminRole(user.role)
      ? kokurikulerProjects.filter((p) => p.periodId === period.id && p.isActive)
      : kokurikulerProjects.filter(
          (p) => p.periodId === period.id && isFacilitatorOfProject(user, p)
        );
  const projIds = new Set(coachedProjects.map((p) => p.id));
  const myAssessments = kokurikulerAssessments.filter(
    (a) => a.periodId === period.id && projIds.has(a.projectId)
  );

  const finalCount = myAssessments.filter((a) => a.status === 'Final').length;
  const finalPct =
    myAssessments.length > 0 ? Math.round((finalCount / myAssessments.length) * 100) : 0;
  const finalEval = resolvePctStatus(finalPct, 100, myAssessments.length > 0);

  const completeNotes = myAssessments.filter(
    (a) => a.overallPredicate !== '-' && a.processNote.trim() !== ''
  ).length;
  const notePct =
    myAssessments.length > 0 ? Math.round((completeNotes / myAssessments.length) * 100) : 0;
  const noteEval = resolvePctStatus(notePct, 100, myAssessments.length > 0);

  const graded = myAssessments.filter((a) => a.overallPredicate !== '-');
  const bshSb = graded.filter(
    (a) => a.overallPredicate === 'BSH' || a.overallPredicate === 'SB'
  ).length;
  const bshPct = graded.length > 0 ? Math.round((bshSb / graded.length) * 100) : 0;
  const bshEval = resolvePctStatus(bshPct, 80, graded.length > 0);

  const indicators: RoleKpiIndicator[] = [
    {
      id: 'kok_pmb_final',
      code: 'KPI-KOK-01',
      title: 'Ketuntasan Finalisasi Projek Kokurikuler Diampu',
      category: 'Kokurikuler',
      actualValue: finalPct,
      targetValue: 100,
      unit: '%',
      actualLabel:
        coachedProjects.length > 0
          ? `${finalPct}% (${finalCount}/${myAssessments.length})`
          : 'Tidak ada projek diampu',
      targetLabel: '100% Final',
      ...finalEval,
      recommendation:
        coachedProjects.length === 0
          ? 'Belum ada projek kokurikuler yang ditetapkan kepada akun Anda.'
          : finalCount < myAssessments.length
          ? `Segera finalisasi ${myAssessments.length - finalCount} peserta yang masih Draft.`
          : 'Seluruh penilaian projek kokurikuler yang Anda ampu sudah Final.',
      actionTab: 'academic',
      actionSubTab: 'grading',
      actionLabel: 'Input Nilai Kokurikuler',
    },
    {
      id: 'kok_pmb_notes',
      code: 'KPI-KOK-02',
      title: 'Kelengkapan Skor Dimensi & Catatan Proses',
      category: 'Kokurikuler',
      actualValue: notePct,
      targetValue: 100,
      unit: '%',
      actualLabel: `${notePct}% (${completeNotes}/${myAssessments.length})`,
      targetLabel: '100% Lengkap',
      ...noteEval,
      recommendation:
        completeNotes < myAssessments.length
          ? `${myAssessments.length - completeNotes} siswa belum memiliki catatan proses.`
          : 'Seluruh peserta projek binaan memiliki catatan proses.',
      actionTab: 'academic',
      actionSubTab: 'grading',
      actionLabel: 'Lengkapi Catatan',
    },
    {
      id: 'kok_pmb_bsh',
      code: 'KPI-KOK-03',
      title: 'Capaian Dimensi BSH & SB Peserta Projek Binaan',
      category: 'Capaian Belajar',
      actualValue: bshPct,
      targetValue: 80,
      unit: '%',
      actualLabel: graded.length > 0 ? `${bshPct}% (${bshSb}/${graded.length})` : 'Belum dinilai',
      targetLabel: '≥ 80%',
      ...bshEval,
      recommendation:
        bshPct < 80 && graded.length > 0
          ? 'Dampingi siswa kategori BB/MB dalam pendalaman karakter projek.'
          : 'Capaian kompetensi dimensi peserta projek melampaui target.',
    },
  ];

  const breakdownRows: RoleKpiBreakdownRow[] = coachedProjects.map((proj) => {
    const rows = myAssessments.filter((a) => a.projectId === proj.id);
    const fin = rows.filter((a) => a.status === 'Final').length;
    const rate = rows.length > 0 ? Math.round((fin / rows.length) * 100) : 0;
    const bsh = rows.filter((a) => a.overallPredicate === 'BSH' || a.overallPredicate === 'SB').length;
    const evalRes = resolvePctStatus(rate, 100, rows.length > 0);
    return {
      id: proj.id,
      label: proj.title,
      subLabel: `${proj.phase} · ${proj.theme}`,
      metricA: `${rows.length} siswa`,
      metricB: `${fin}/${rows.length} Final (${rate}%)`,
      metricC: `${bsh}/${rows.length} BSH/SB`,
      attainmentPct: evalRes.attainmentPct,
      status: evalRes.status,
      note:
        rows.length === 0
          ? 'Belum ada penilaian'
          : fin < rows.length
          ? `${rows.length - fin} siswa masih Draft`
          : 'Projek kokurikuler tuntas',
    };
  });

  return finalizeReportObject({
    domain: 'kokurikuler',
    role: 'pembina',
    reportTitle: 'Laporan KPI Fasilitator Kokurikuler (Pembina)',
    scopeDescription:
      isAdminRole(user.role)
        ? `Simulasi KPI Fasilitator pada ${coachedProjects.length} projek kokurikuler aktif.`
        : `Tercakup khusus pada ${coachedProjects.length} projek kokurikuler yang Anda fasilitasi.`,
    period,
    primarySummaryLabel: 'Progress Projek Diampu',
    primarySummaryValue: `${finalPct}% Final · ${bshPct}% BSH/SB`,
    indicators,
    breakdownTitle: 'Rincian KPI per Projek Kokurikuler Diampu',
    breakdownSubtitle: 'Keterisian penilaian dimensi, finalisasi, dan capaian BSH/SB.',
    breakdownColumns: ['Projek Kokurikuler', 'Fase & Tema', 'Peserta', 'Finalisasi', 'Capaian BSH/SB', 'Status KPI'],
    breakdownRows,
  });
}

function buildKokurikulerWaliKelasReport(ctx: BuildRoleKpiInput): RoleKpiReport {
  const { user, period, students, kokurikulerAssessments, scopedClassOverride } = ctx;
  const rawAssigned = scopedClassOverride?.trim() || getNormalizedAssignedClass(user);
  const classKey = rawAssigned ? normalizeClassKey(rawAssigned) : '';
  const activeStudents = students.filter((s) => s.status === 'Aktif');
  const scopedStudents = (activeStudents.length > 0 ? activeStudents : students).filter(
    (s) => !classKey || normalizeClassKey(s.className) === classKey
  );
  const periodAssessments = kokurikulerAssessments.filter(
    (a) =>
      a.periodId === period.id &&
      (!classKey || normalizeClassKey(a.studentClass) === classKey)
  );

  const coveredIds = new Set(periodAssessments.map((a) => a.studentId));
  const coveredCount = scopedStudents.filter((s) => coveredIds.has(s.id)).length;
  const covPct =
    scopedStudents.length > 0 ? Math.round((coveredCount / scopedStudents.length) * 100) : 0;
  const covEval = resolvePctStatus(covPct, 95, scopedStudents.length > 0);

  const finalKok = periodAssessments.filter((a) => a.status === 'Final').length;
  const finalPct =
    periodAssessments.length > 0 ? Math.round((finalKok / periodAssessments.length) * 100) : 0;
  const finalEval = resolvePctStatus(finalPct, 100, periodAssessments.length > 0);

  const withNotes = periodAssessments.filter((a) => a.processNote.trim() !== '').length;
  const notePct =
    periodAssessments.length > 0 ? Math.round((withNotes / periodAssessments.length) * 100) : 0;
  const noteEval = resolvePctStatus(notePct, 100, periodAssessments.length > 0);

  const graded = periodAssessments.filter((a) => a.overallPredicate !== '-');
  const bshSb = graded.filter(
    (a) => a.overallPredicate === 'BSH' || a.overallPredicate === 'SB'
  ).length;
  const bshPct = graded.length > 0 ? Math.round((bshSb / graded.length) * 100) : 0;
  const bshEval = resolvePctStatus(bshPct, 85, graded.length > 0);

  const scopeLabel = rawAssigned ? `Kelas ${rawAssigned}` : 'Seluruh Kelas';

  const indicators: RoleKpiIndicator[] = [
    {
      id: 'kok_wlk_cov',
      code: 'KPI-KOK-01',
      title: `Cakupan Siswa Kelas dalam Projek Kokurikuler (${scopeLabel})`,
      category: 'Kokurikuler',
      actualValue: covPct,
      targetValue: 95,
      unit: '%',
      actualLabel: `${covPct}% (${coveredCount}/${scopedStudents.length} siswa)`,
      targetLabel: '≥ 95%',
      ...covEval,
      recommendation:
        coveredCount < scopedStudents.length
          ? `${scopedStudents.length - coveredCount} siswa kelas belum masuk ke penilaian projek kokurikuler.`
          : 'Seluruh siswa kelas binaan tercakup dalam penilaian kokurikuler.',
      actionTab: 'academic',
      actionSubTab: 'grading',
      actionLabel: 'Tambah Peserta Projek',
    },
    {
      id: 'kok_wlk_final',
      code: 'KPI-KOK-02',
      title: 'Ketuntasan Finalisasi Rapor Kokurikuler Kelas',
      category: 'Kokurikuler',
      actualValue: finalPct,
      targetValue: 100,
      unit: '%',
      actualLabel: `${finalPct}% (${finalKok}/${periodAssessments.length})`,
      targetLabel: '100% Final',
      ...finalEval,
      recommendation:
        finalKok < periodAssessments.length
          ? `${periodAssessments.length - finalKok} penilaian kokurikuler siswa kelas masih Draft.`
          : 'Seluruh rapor kokurikuler siswa kelas sudah difinalisasi.',
      actionTab: 'academic',
      actionSubTab: 'grading',
      actionLabel: 'Finalisasi Nilai',
    },
    {
      id: 'kok_wlk_notes',
      code: 'KPI-KOK-03',
      title: 'Kelengkapan Catatan Proses Siswa Kelas',
      category: 'Kokurikuler',
      actualValue: notePct,
      targetValue: 100,
      unit: '%',
      actualLabel: `${notePct}% (${withNotes}/${periodAssessments.length})`,
      targetLabel: '100% Lengkap',
      ...noteEval,
      recommendation:
        withNotes < periodAssessments.length
          ? `${periodAssessments.length - withNotes} siswa kelas belum memiliki catatan proses.`
          : 'Seluruh siswa kelas memiliki catatan proses e-Rapor.',
      actionTab: 'academic',
      actionSubTab: 'grading',
      actionLabel: 'Lengkapi Catatan',
    },
    {
      id: 'kok_wlk_bsh',
      code: 'KPI-KOK-04',
      title: 'Capaian Dimensi BSH & SB Siswa Kelas',
      category: 'Capaian Belajar',
      actualValue: bshPct,
      targetValue: 85,
      unit: '%',
      actualLabel: graded.length > 0 ? `${bshPct}% (${bshSb}/${graded.length})` : 'Belum dinilai',
      targetLabel: '≥ 85%',
      ...bshEval,
      recommendation:
        bshPct < 85 && graded.length > 0
          ? 'Berikan umpan balik penguatan karakter bagi siswa kategori BB/MB.'
          : 'Mayoritas siswa kelas mencapai dimensi Berkembang Sesuai Harapan / Sangat Berkembang.',
    },
  ];

  const breakdownRows: RoleKpiBreakdownRow[] = scopedStudents
    .map((st) => {
      const stKok = periodAssessments.filter((a) => a.studentId === st.id);
      const fin = stKok.filter((a) => a.status === 'Final').length;
      const hasKok = stKok.length > 0;
      const pct = !hasKok ? 0 : Math.round((fin / stKok.length) * 100);
      const status: KpiStatus = !hasKok
        ? 'Perlu Perhatian'
        : fin === stKok.length
        ? 'Tercapai'
        : fin > 0
        ? 'Mendekati Target'
        : 'Perlu Perhatian';
      return {
        id: st.id,
        label: st.fullName,
        subLabel: `NIS ${st.nis} · Kelas ${st.className}`,
        metricA: stKok.map((a) => a.projectTitle).join(', ') || 'Belum ikut projek',
        metricB: stKok.map((a) => a.overallPredicate).join(', ') || '-',
        metricC: hasKok ? `${fin}/${stKok.length} Final` : '0 projek',
        attainmentPct: pct,
        status,
        note: !hasKok
          ? 'Belum dinilai di projek kokurikuler'
          : fin === stKok.length
          ? 'Rapor kokurikuler siap'
          : `${stKok.length - fin} projek masih Draft`,
      };
    })
    .sort((a, b) => a.attainmentPct - b.attainmentPct || a.label.localeCompare(b.label, 'id'));

  return finalizeReportObject({
    domain: 'kokurikuler',
    role: 'wali_kelas',
    reportTitle: `Laporan KPI Kokurikuler Wali Kelas (${scopeLabel})`,
    scopeDescription: rawAssigned
      ? `Pemantauan keterlibatan projek, catatan proses, dan capaian dimensi BSH/SB khusus siswa Kelas ${rawAssigned}.`
      : 'Pemantauan kokurikuler siswa lintas kelas (atur Kelas Binaan di Hak Akses untuk filter satu rombel).',
    period,
    primarySummaryLabel: 'Kokurikuler Kelas Binaan',
    primarySummaryValue: `${finalPct}% Final · ${bshPct}% BSH/SB`,
    indicators,
    breakdownTitle: `Pemantauan KPI Kokurikuler per Siswa (${scopeLabel})`,
    breakdownSubtitle: 'Siswa tanpa penilaian projek atau masih Draft ditampilkan di bagian atas.',
    breakdownColumns: ['Siswa & NIS', 'Kelas', 'Projek Diikuti', 'Capaian Umum', 'Verifikasi', 'Status KPI'],
    breakdownRows,
  });
}

function buildKokurikulerStudentReport(ctx: BuildRoleKpiInput): RoleKpiReport {
  const { user, period, students, kokurikulerAssessments, scopedStudentId } = ctx;
  const targetStudentId = scopedStudentId || user.studentId || students[0]?.id || '';
  const targetStudent = students.find((s) => s.id === targetStudentId) || null;

  const myKok = kokurikulerAssessments.filter(
    (a) => a.periodId === period.id && (!targetStudentId || a.studentId === targetStudentId)
  );
  const projEval = resolveCountStatus(myKok.length, 1, 'projek', true);

  const graded = myKok.filter((a) => a.overallPredicate !== '-');
  const bshSb = graded.filter(
    (a) => a.overallPredicate === 'BSH' || a.overallPredicate === 'SB'
  ).length;
  const bshPct = graded.length > 0 ? Math.round((bshSb / graded.length) * 100) : 0;
  const bshEval = resolvePctStatus(bshPct, 100, graded.length > 0);

  const withNotes = myKok.filter((a) => a.processNote.trim() !== '').length;
  const notePct = myKok.length > 0 ? Math.round((withNotes / myKok.length) * 100) : 0;
  const noteEval = resolvePctStatus(notePct, 100, myKok.length > 0);

  const finalCount = myKok.filter((a) => a.status === 'Final').length;
  const finalPct = myKok.length > 0 ? Math.round((finalCount / myKok.length) * 100) : 0;
  const finalEval = resolvePctStatus(finalPct, 100, myKok.length > 0);

  const indicators: RoleKpiIndicator[] = [
    {
      id: 'kok_sis_proj',
      code: 'KPI-KOK-01',
      title: 'Keterlibatan dalam Projek Kokurikuler',
      category: 'Kokurikuler',
      actualValue: myKok.length,
      targetValue: 1,
      unit: 'kegiatan',
      actualLabel: `${myKok.length} projek`,
      targetLabel: '≥ 1 projek',
      ...projEval,
      recommendation:
        myKok.length === 0
          ? 'Projek kokurikuler akan muncul setelah wali kelas atau fasilitator mendaftarkan Anda.'
          : 'Aktif mengikuti kegiatan kokurikuler penguatan profil lulusan.',
    },
    {
      id: 'kok_sis_bsh',
      code: 'KPI-KOK-02',
      title: 'Capaian Dimensi Profil Lulusan (BSH / SB)',
      category: 'Capaian Belajar',
      actualValue: bshPct,
      targetValue: 100,
      unit: '%',
      actualLabel: graded.length > 0 ? `${bshPct}% (${bshSb}/${graded.length} projek)` : 'Belum dinilai',
      targetLabel: '100% BSH / SB',
      ...bshEval,
      recommendation:
        bshPct < 100 && graded.length > 0
          ? 'Pelajari catatan proses fasilitator untuk penguatan karakter pada projek berikutnya.'
          : 'Capaian dimensi profil lulusan berkembang sesuai harapan.',
    },
    {
      id: 'kok_sis_notes',
      code: 'KPI-KOK-03',
      title: 'Kelengkapan Catatan Proses & Penilaian Dimensi',
      category: 'Kokurikuler',
      actualValue: notePct,
      targetValue: 100,
      unit: '%',
      actualLabel: `${notePct}% (${withNotes}/${myKok.length})`,
      targetLabel: '100% Lengkap',
      ...noteEval,
      recommendation:
        withNotes < myKok.length
          ? `${myKok.length - withNotes} projek masih menunggu catatan proses dari fasilitator.`
          : 'Seluruh projek kokurikuler sudah memiliki catatan proses lengkap.',
    },
    {
      id: 'kok_sis_final',
      code: 'KPI-KOK-04',
      title: 'Kesiapan e-Rapor Kokurikuler Terverifikasi',
      category: 'Tata Kelola',
      actualValue: finalPct,
      targetValue: 100,
      unit: '%',
      actualLabel: `${finalPct}% (${finalCount}/${myKok.length})`,
      targetLabel: '100% Final',
      ...finalEval,
      recommendation:
        finalCount < myKok.length
          ? `${myKok.length - finalCount} penilaian kokurikuler masih dalam proses verifikasi Final.`
          : 'Seluruh rapor kokurikuler Anda sudah siap diunduh PDF.',
    },
  ];

  const breakdownRows: RoleKpiBreakdownRow[] = myKok.map((a) => {
    const isOk = a.overallPredicate === 'BSH' || a.overallPredicate === 'SB';
    return {
      id: a.id,
      label: a.projectTitle,
      subLabel: `${a.phase} · ${a.status}`,
      metricA: a.projectTheme,
      metricB: `Capaian ${a.overallPredicate}`,
      metricC: `${Object.keys(a.dimensionScores || {}).length} dimensi`,
      attainmentPct: a.overallPredicate === '-' ? 0 : isOk ? 100 : 75,
      status:
        a.overallPredicate === '-'
          ? 'Belum Ada Data'
          : isOk
          ? 'Tercapai'
          : 'Mendekati Target',
      note: a.processNote?.trim() || 'Menunggu catatan proses fasilitator',
    };
  });

  const studentLabel = targetStudent
    ? `${targetStudent.fullName} (NIS ${targetStudent.nis} · Kelas ${targetStudent.className})`
    : user.displayName;

  return finalizeReportObject({
    domain: 'kokurikuler',
    role: 'siswa',
    reportTitle: 'Laporan KPI Kokurikuler Peserta Didik',
    scopeDescription: `Capaian dimensi profil lulusan (BB/MB/BSH/SB) dan catatan proses kokurikuler untuk ${studentLabel}.`,
    period,
    primarySummaryLabel: 'Pencapaian Kokurikuler',
    primarySummaryValue: `${bshPct}% BSH/SB · ${myKok.length} Projek`,
    indicators,
    breakdownTitle: 'Rincian KPI per Projek Kokurikuler',
    breakdownSubtitle: 'Capaian umum dimensi dan status verifikasi tiap projek kokurikuler siswa.',
    breakdownColumns: ['Projek Kokurikuler', 'Fase & Status', 'Tema', 'Capaian Umum', 'Jumlah Dimensi', 'Status KPI'],
    breakdownRows,
  });
}

export function buildRoleKpiReport(input: BuildRoleKpiInput): RoleKpiReport {
  const activeRole = input.targetRole || input.user.role;
  if (input.domain === 'ekskul') {
    switch (activeRole) {
      case 'super_admin':
      case 'admin':
        return buildEkskulAdminReport(input, activeRole);
      case 'extracurricular_division':
        return buildEkskulCoordinatorReport(input);
      case 'national_curriculum_manager':
        return buildEkskulSupervisorReport(input);
      case 'pembina':
        return buildEkskulPembinaReport(input);
      case 'wali_kelas':
        return buildEkskulWaliKelasReport(input);
      case 'siswa':
        return buildEkskulStudentReport(input);
      default:
        return buildEkskulPembinaReport(input);
    }
  }

  switch (activeRole) {
    case 'super_admin':
    case 'admin':
      return buildKokurikulerAdminReport(input, activeRole);
    case 'extracurricular_division':
      return buildKokurikulerCoordinatorReport(input);
    case 'national_curriculum_manager':
      return buildKokurikulerSupervisorReport(input);
    case 'pembina':
      return buildKokurikulerPembinaReport(input);
    case 'wali_kelas':
      return buildKokurikulerWaliKelasReport(input);
    case 'siswa':
      return buildKokurikulerStudentReport(input);
    default:
      return buildKokurikulerPembinaReport(input);
  }
}
