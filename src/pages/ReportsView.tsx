import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  BarChart3,
  CheckCircle2,
  ChevronRight,
  Copy,
  Download,
  Eye,
  FileDown,
  FileSpreadsheet,
  Layers,
  Printer,
  Search,
  TrendingUp,
  Users,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { RoleKpiReportSection } from '../components/RoleKpiReportSection';
import {
  extractReportCity,
  formatIndonesianDate,
  formatIndonesianWeekdayDate,
  formatOptionalNbm,
  formatSignerNbm,
  ReportKopHeader,
} from '../components/ReportKopHeader';
import { resolveExtracurricularIndicators } from '../constants/indicators';
import { DEFAULT_SCHOOL_IDENTITY } from '../constants/school';
import { exportService, getSchoolHeaderSummary } from '../services/exportService';
import { generateRekapPdf, generateStudentRaporPdf } from '../services/pdfReportService';
import {
  AcademicPeriod,
  ActiveTab,
  CurriculumType,
  EnrollmentAssessment,
  Extracurricular,
  GradePredicate,
  KokurikulerSubTab,
  ReportsSubTab,
  SchoolClass,
  SchoolSetting,
  Student,
  Subject,
  TeacherAssignment,
  UserProfile,
} from '../types/domain';
import { formatIndicatorScoresSummary, getPredicateLabel } from '../utils/grading';
import { normalizeClassKey } from '../utils/kokurikuler';
import {
  getAccessibleExtracurriculars,
  getNormalizedAssignedClass,
  isSchoolCoordinator,
} from '../utils/rbac';

interface ReportsViewProps {
  user: UserProfile;
  schoolSetting: SchoolSetting | null;
  periods: AcademicPeriod[];
  activePeriod: AcademicPeriod;
  extracurriculars: Extracurricular[];
  enrollments: EnrollmentAssessment[];
  subjects: Subject[];
  teacherAssignments: TeacherAssignment[];
  students?: Student[];
  classes?: SchoolClass[];
  staffUsers?: UserProfile[];
  activeSubTab?: ReportsSubTab;
  onSubTabChange?: (next: ReportsSubTab) => void;
  onNavigate?: (tab: ActiveTab, kokurikulerSubTab?: KokurikulerSubTab) => void;
  isDark?: boolean;
  onNotify: (msg: string) => void;
}

type PrintLayoutMode = 'rekap' | 'individual';
type TableDisplayMode = 'students' | 'enrollments';
type VerificationFilter = 'Semua' | 'Terverifikasi' | 'Draft' | 'Belum Diisi';

interface StudentRecapRow {
  studentId: string;
  studentName: string;
  studentNis: string;
  studentNisn: string;
  studentClass: string;
  items: EnrollmentAssessment[];
  avgAttendancePct: number | null;
  totalPresent: number;
  totalMeetings: number;
  highestPredicate: GradePredicate;
  primarySummary: string;
  reportStatus: 'Semua Terverifikasi' | 'Sebagian Terverifikasi' | 'Draft' | 'Belum Diisi';
}

const PREDICATE_RANK: Record<GradePredicate, number> = {
  A: 4,
  B: 3,
  C: 2,
  D: 1,
  '-': 0,
};

function getRowVerificationCategory(
  row: EnrollmentAssessment
): 'Terverifikasi' | 'Draft' | 'Belum Diisi' {
  if (row.status === 'Final') return 'Terverifikasi';
  if (row.finalScore > 0 || row.predicate !== '-' || row.description.trim() !== '') {
    return 'Draft';
  }
  return 'Belum Diisi';
}

function getPredicateBadgeStyle(predicate: GradePredicate): string {
  if (predicate === 'A') {
    return 'bg-[#D9E8E2] text-[#114C5A] border-[#9CB8AE] dark:bg-[#114C5A] dark:text-[#F1F6F4] dark:border-[#3A6173]';
  }
  if (predicate === 'B') {
    return 'bg-[#FFC801]/25 text-[#172B36] border-[#E0AD00] dark:bg-[#FFC801]/20 dark:text-[#FFC801] dark:border-[#FFC801]/40';
  }
  if (predicate === 'C') {
    return 'bg-[#FF9932]/25 text-[#172B36] border-[#E07F1F] dark:bg-[#FF9932]/20 dark:text-[#FF9932] dark:border-[#FF9932]/40';
  }
  if (predicate === 'D') {
    return 'bg-red-100/85 text-[#B91C1C] border-red-300 dark:bg-red-500/20 dark:text-red-300 dark:border-red-500/35';
  }
  return 'bg-[#F1F6F4] text-[#3C5D68] border-[#C2D5CE] dark:bg-[#1F3845] dark:text-[#96B5AF] dark:border-[#3A6173]';
}

export const ReportsView: React.FC<ReportsViewProps> = ({
  user,
  schoolSetting,
  periods,
  activePeriod,
  extracurriculars,
  enrollments,
  subjects,
  teacherAssignments,
  students = [],
  classes = [],
  staffUsers = [],
  activeSubTab,
  onSubTabChange,
  onNavigate,
  isDark = false,
  onNotify,
}) => {
  const [internalSubTab, setInternalSubTab] = useState<ReportsSubTab>('recap');
  const currentSubTab = activeSubTab ?? internalSubTab;
  const setSubTab = (next: ReportsSubTab) => {
    if (onSubTabChange) onSubTabChange(next);
    else setInternalSubTab(next);
  };

  const [selectedPeriodId, setSelectedPeriodId] = useState(activePeriod.id);
  const [search, setSearch] = useState('');
  const [ekskulFilter, setEkskulFilter] = useState('Semua');
  const [classFilter, setClassFilter] = useState('Semua');
  const [subjectFilter, setSubjectFilter] = useState('Semua');
  const [predicateFilter, setPredicateFilter] = useState<'Semua' | GradePredicate>('Semua');
  const [statusFilter, setStatusFilter] = useState<VerificationFilter>('Semua');
  const [curriculumFormat, setCurriculumFormat] = useState<CurriculumType>('Kurikulum Merdeka');
  const [tableMode, setTableMode] = useState<TableDisplayMode>('students');

  const [previewOpen, setPreviewOpen] = useState(false);
  const [printMode, setPrintMode] = useState<PrintLayoutMode>('rekap');
  const [detailStudentId, setDetailStudentId] = useState<string | null>(null);

  const schoolHeader = getSchoolHeaderSummary(schoolSetting);
  const todayFormatted = formatIndonesianWeekdayDate(new Date());
  const reportCity = extractReportCity(schoolHeader.address);
  const reportDateFormatted = formatIndonesianDate(new Date());
  const hasSchoolWideFilterAccess =
    isSchoolCoordinator(user.role) || user.role === 'national_curriculum_manager';

  const assignedClassScope = getNormalizedAssignedClass(user);
  const assignedClassKey = assignedClassScope ? normalizeClassKey(assignedClassScope) : '';

  const scopedExtracurriculars = useMemo(() => {
    if (user.role === 'pembina') {
      return getAccessibleExtracurriculars(user, extracurriculars);
    }
    return extracurriculars;
  }, [user, extracurriculars]);

  const coachedEkskulIds = useMemo(() => {
    if (user.role !== 'pembina') return null;
    return new Set(scopedExtracurriculars.map((ek) => ek.id));
  }, [user.role, scopedExtracurriculars]);

  const isAllExtracurricularsRekap =
    ekskulFilter === 'Semua' && user.role !== 'pembina' && !assignedClassKey;

  const curriculumManagerStaff = useMemo(
    () => staffUsers.find((u) => u.role === 'national_curriculum_manager') || null,
    [staffUsers]
  );

  const resolvedCoordinatorName =
    user.role === 'extracurricular_division'
      ? user.displayName ||
        schoolHeader.coordinatorName ||
        DEFAULT_SCHOOL_IDENTITY.defaultCoordinatorName
      : schoolHeader.coordinatorName ||
        user.displayName ||
        DEFAULT_SCHOOL_IDENTITY.defaultCoordinatorName;

  const resolvedCoordinatorNip =
    user.role === 'extracurricular_division'
      ? user.nip || schoolHeader.coordinatorNbm
      : schoolHeader.coordinatorNbm || user.nip;

  const resolvedSupervisorName =
    user.role === 'national_curriculum_manager'
      ? user.displayName ||
        schoolHeader.curriculumManagerName ||
        DEFAULT_SCHOOL_IDENTITY.defaultCurriculumManagerName
      : schoolHeader.curriculumManagerName ||
        curriculumManagerStaff?.displayName ||
        DEFAULT_SCHOOL_IDENTITY.defaultCurriculumManagerName;

  const resolvedSupervisorNip =
    user.role === 'national_curriculum_manager'
      ? user.nip || schoolHeader.curriculumManagerNbm
      : schoolHeader.curriculumManagerNbm || curriculumManagerStaff?.nip;

  const studentReportManagerName =
    schoolHeader.curriculumManagerName ||
    (user.role === 'national_curriculum_manager' ? user.displayName : '') ||
    curriculumManagerStaff?.displayName ||
    'Okasoviana, S.Pd.';

  const studentReportManagerNbm = formatOptionalNbm(
    schoolHeader.curriculumManagerName
      ? schoolHeader.curriculumManagerNbm
      : user.role === 'national_curriculum_manager' && user.displayName
      ? user.nip || schoolHeader.curriculumManagerNbm
      : curriculumManagerStaff?.displayName
      ? curriculumManagerStaff.nip || schoolHeader.curriculumManagerNbm
      : 'NBM. 1310 4421'
  );

  const ekskulMetaMap = useMemo(() => {
    const map = new Map<string, { indicators: string[]; pembinaName: string; category: string }>();
    for (const ek of extracurriculars) {
      map.set(ek.id, {
        indicators: resolveExtracurricularIndicators(ek.name, ek.indicators),
        pembinaName: ek.pembinaName || '-',
        category: ek.category || '-',
      });
    }
    return map;
  }, [extracurriculars]);

  const getRowIndicatorSummary = (row: EnrollmentAssessment): string => {
    const hasPositiveScore =
      row.indicatorScores &&
      Object.values(row.indicatorScores).some((val) => Number(val) > 0);
    if (!hasPositiveScore) return '';
    const indicators =
      ekskulMetaMap.get(row.ekskulId)?.indicators ??
      resolveExtracurricularIndicators(row.ekskulName);
    return formatIndicatorScoresSummary(indicators, row.indicatorScores);
  };

  const availablePeriods = useMemo(() => {
    if (periods.length === 0) return [activePeriod];
    return periods.some((p) => p.id === activePeriod.id) ? periods : [activePeriod, ...periods];
  }, [periods, activePeriod]);

  const currentPeriod = useMemo(
    () => availablePeriods.find((p) => p.id === selectedPeriodId) || activePeriod,
    [availablePeriods, selectedPeriodId, activePeriod]
  );

  const periodRows = useMemo(
    () =>
      enrollments.filter((e) => {
        if (e.periodId !== currentPeriod.id) return false;
        if (coachedEkskulIds && !coachedEkskulIds.has(e.ekskulId)) return false;
        if (assignedClassKey && normalizeClassKey(e.studentClass) !== assignedClassKey) {
          return false;
        }
        return true;
      }),
    [enrollments, currentPeriod.id, coachedEkskulIds, assignedClassKey]
  );

  const scopedAssignments = useMemo(() => {
    if (hasSchoolWideFilterAccess) return teacherAssignments;
    return teacherAssignments.filter(
      (a) =>
        a.teacherUid === user.uid ||
        (a.teacherEmail && a.teacherEmail.toLowerCase() === user.email.toLowerCase())
    );
  }, [teacherAssignments, user, hasSchoolWideFilterAccess]);

  const filterableSubjects = useMemo(() => {
    const names = new Set(scopedAssignments.map((a) => a.subjectName));
    if (hasSchoolWideFilterAccess) {
      subjects.forEach((s) => names.add(s.name));
    }
    return Array.from(names).sort((a, b) => a.localeCompare(b, 'id'));
  }, [scopedAssignments, subjects, hasSchoolWideFilterAccess]);

  const classList = useMemo(() => {
    const set = new Set(periodRows.map((r) => r.studentClass).filter(Boolean));
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'id', { numeric: true }));
  }, [periodRows]);

  const classesForSelectedSubject = useMemo(() => {
    if (subjectFilter === 'Semua') return null;
    return new Set(
      scopedAssignments
        .filter((a) => a.subjectName === subjectFilter)
        .map((a) => a.className)
    );
  }, [scopedAssignments, subjectFilter]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return periodRows.filter((row) => {
      const matchSearch =
        !q ||
        row.studentName.toLowerCase().includes(q) ||
        row.studentNis.toLowerCase().includes(q) ||
        row.ekskulName.toLowerCase().includes(q) ||
        row.studentClass.toLowerCase().includes(q);
      const matchEk = ekskulFilter === 'Semua' || row.ekskulId === ekskulFilter;
      const matchClass = classFilter === 'Semua' || row.studentClass === classFilter;
      const matchSubject =
        !classesForSelectedSubject || classesForSelectedSubject.has(row.studentClass);
      const matchPredicate =
        predicateFilter === 'Semua' || row.predicate === predicateFilter;
      const matchStatus =
        statusFilter === 'Semua' || getRowVerificationCategory(row) === statusFilter;
      return (
        matchSearch &&
        matchEk &&
        matchClass &&
        matchSubject &&
        matchPredicate &&
        matchStatus
      );
    });
  }, [
    periodRows,
    search,
    ekskulFilter,
    classFilter,
    classesForSelectedSubject,
    predicateFilter,
    statusFilter,
  ]);

  // Student-aggregated rows for Tabel Rekap Capaian Siswa
  const studentRecapRows = useMemo<StudentRecapRow[]>(() => {
    const studentById = new Map<string, Student>();
    const studentByNis = new Map<string, Student>();
    for (const st of students) {
      studentById.set(st.id, st);
      if (st.nis) studentByNis.set(st.nis.trim(), st);
    }

    const map = new Map<string, EnrollmentAssessment[]>();
    for (const row of filtered) {
      const existing = map.get(row.studentId);
      if (existing) {
        existing.push(row);
      } else {
        map.set(row.studentId, [row]);
      }
    }

    const result: StudentRecapRow[] = [];
    for (const [studentId, items] of map.entries()) {
      const first = items[0];
      const matchedStudent =
        studentById.get(studentId) || studentByNis.get((first.studentNis || '').trim());
      const sortedItems = [...items].sort((a, b) => {
        const diff = PREDICATE_RANK[b.predicate] - PREDICATE_RANK[a.predicate];
        if (diff !== 0) return diff;
        return a.ekskulName.localeCompare(b.ekskulName, 'id');
      });

      let totalPresent = 0;
      let totalMeetings = 0;
      let finalCount = 0;
      let draftCount = 0;
      let highest: GradePredicate = '-';

      for (const it of sortedItems) {
        if (it.totalMeetings > 0) {
          totalPresent += it.attendanceCount;
          totalMeetings += it.totalMeetings;
        }
        const cat = getRowVerificationCategory(it);
        if (cat === 'Terverifikasi') finalCount += 1;
        else if (cat === 'Draft') draftCount += 1;

        if (PREDICATE_RANK[it.predicate] > PREDICATE_RANK[highest]) {
          highest = it.predicate;
        }
      }

      const avgAttendancePct =
        totalMeetings > 0 ? Math.min(100, Math.round((totalPresent / totalMeetings) * 100)) : null;

      const reportStatus: StudentRecapRow['reportStatus'] =
        finalCount === sortedItems.length
          ? 'Semua Terverifikasi'
          : finalCount > 0
          ? 'Sebagian Terverifikasi'
          : draftCount > 0
          ? 'Draft'
          : 'Belum Diisi';

      const primaryWithDesc =
        sortedItems.find((it) => it.description.trim() !== '') || sortedItems[0];

      result.push({
        studentId,
        studentName: first.studentName,
        studentNis: first.studentNis,
        studentNisn: matchedStudent?.nisn?.trim() || '-',
        studentClass: first.studentClass,
        items: sortedItems,
        avgAttendancePct,
        totalPresent,
        totalMeetings,
        highestPredicate: highest,
        primarySummary: primaryWithDesc?.description?.trim() || '-',
        reportStatus,
      });
    }

    return result.sort((a, b) => a.studentName.localeCompare(b.studentName, 'id'));
  }, [filtered, students]);

  // 4 Summary KPI Metrics
  const summaryMetrics = useMemo(() => {
    let totalPresent = 0;
    let totalMeetings = 0;
    let assessedCount = 0;
    let predicateACount = 0;
    let verifiedCount = 0;

    for (const row of filtered) {
      if (row.totalMeetings > 0) {
        totalPresent += row.attendanceCount;
        totalMeetings += row.totalMeetings;
      }
      if (row.predicate !== '-') {
        assessedCount += 1;
        if (row.predicate === 'A') predicateACount += 1;
      }
      if (row.status === 'Final') verifiedCount += 1;
    }

    const avgAttendancePct =
      totalMeetings > 0 ? Math.round((totalPresent / totalMeetings) * 100) : 0;
    const veryGoodPct =
      assessedCount > 0 ? Math.round((predicateACount / assessedCount) * 100) : 0;
    const verifiedPct =
      filtered.length > 0 ? Math.round((verifiedCount / filtered.length) * 100) : 0;

    const multiClubStudents = studentRecapRows.filter((s) => s.items.length > 1).length;
    const multiClubPct =
      studentRecapRows.length > 0
        ? Math.round((multiClubStudents / studentRecapRows.length) * 100)
        : 0;

    return {
      avgAttendancePct,
      totalPresent,
      totalMeetings,
      predicateACount,
      assessedCount,
      veryGoodPct,
      multiClubStudents,
      totalUniqueStudents: studentRecapRows.length,
      multiClubPct,
      verifiedCount,
      totalRows: filtered.length,
      verifiedPct,
    };
  }, [filtered, studentRecapRows]);

  // Chart 1: Predicate Distribution
  const predicateChartData = useMemo(() => {
    const counts: Record<GradePredicate, number> = { A: 0, B: 0, C: 0, D: 0, '-': 0 };
    for (const row of filtered) {
      counts[row.predicate] = (counts[row.predicate] || 0) + 1;
    }
    return [
      { name: 'Sangat Berkembang (A)', key: 'A', jumlah: counts.A, color: isDark ? '#FFC801' : '#114C5A' },
      { name: 'Berkembang (B)', key: 'B', jumlah: counts.B, color: isDark ? '#4EA8B5' : '#2A7B88' },
      { name: 'Cukup Berkembang (C)', key: 'C', jumlah: counts.C, color: '#FF9932' },
      { name: 'Mulai Berkembang (D)', key: 'D', jumlah: counts.D, color: '#DC2626' },
      { name: 'Belum Dinilai', key: '-', jumlah: counts['-'], color: isDark ? '#587B85' : '#9CB8AE' },
    ];
  }, [filtered, isDark]);

  // Chart 2: Ekskul Participation & Verification
  const ekskulParticipationData = useMemo(() => {
    const map = new Map<
      string,
      { name: string; total: number; terverifikasi: number; draf: number }
    >();
    for (const row of filtered) {
      const existing = map.get(row.ekskulName) || {
        name: row.ekskulName.length > 15 ? `${row.ekskulName.slice(0, 14)}…` : row.ekskulName,
        total: 0,
        terverifikasi: 0,
        draf: 0,
      };
      existing.total += 1;
      if (row.status === 'Final') existing.terverifikasi += 1;
      else existing.draf += 1;
      map.set(row.ekskulName, existing);
    }
    return Array.from(map.values())
      .sort((a, b) => b.total - a.total)
      .slice(0, 8);
  }, [filtered]);

  const activeDetailStudent = useMemo(
    () => studentRecapRows.find((s) => s.studentId === detailStudentId) || null,
    [studentRecapRows, detailStudentId]
  );

  useEffect(() => {
    if (!detailStudentId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDetailStudentId(null);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [detailStudentId]);

  const groupedStudentsForPreview = studentRecapRows;

  const handleExportXlsx = () => {
    const safeDate = new Date().toISOString().slice(0, 10);
    exportService.exportAsXlsx(
      filtered,
      `rekap_ekskul_${currentPeriod.year}_${safeDate}.xlsx`,
      extracurriculars
    );
    onNotify('Berkas Excel (.xlsx) rekap nilai ekstrakurikuler berhasil diunduh.');
  };

  const handleExportCsv = () => {
    const safeDate = new Date().toISOString().slice(0, 10);
    exportService.exportAsCsv(
      filtered,
      `rekap_ekskul_${currentPeriod.year}_${safeDate}.csv`,
      extracurriculars
    );
    onNotify('Berkas CSV rekap nilai ekstrakurikuler berhasil diunduh.');
  };

  const handleCopySheets = async () => {
    await exportService.copyAsGoogleSheetsTsv(filtered, extracurriculars);
    onNotify('Tabel disalin ke clipboard. Tempel langsung (Ctrl+V) di Google Sheets.');
  };

  const handleDownloadPdf = async (
    mode: PrintLayoutMode = printMode,
    targetRows: EnrollmentAssessment[] = filtered
  ) => {
    if (targetRows.length === 0) return;
    if (mode === 'individual') {
      await generateStudentRaporPdf({
        rows: targetRows,
        schoolSetting,
        period: currentPeriod,
        curriculumFormat,
        signerName: user.displayName,
        signerNip: user.nip,
        supervisorName: resolvedSupervisorName,
        supervisorNip: resolvedSupervisorNip,
        students,
        extracurriculars,
      });
      onNotify('Dokumen Rapor Siswa (.pdf) berhasil dibuat dan diunduh.');
    } else {
      await generateRekapPdf({
        rows: targetRows,
        schoolSetting,
        period: currentPeriod,
        curriculumFormat,
        signerName: user.displayName,
        signerNip: user.nip,
        isAllExtracurriculars: isAllExtracurricularsRekap,
        coordinatorName: resolvedCoordinatorName,
        coordinatorNip: resolvedCoordinatorNip,
        supervisorName: resolvedSupervisorName,
        supervisorNip: resolvedSupervisorNip,
        extracurriculars,
      });
      onNotify('Dokumen Rekap Nilai (.pdf) berhasil dibuat dan diunduh.');
    }
  };

  const handleDownloadSingleStudentPdf = async (studentId: string, studentName: string) => {
    const studentRows = filtered.filter((r) => r.studentId === studentId);
    if (studentRows.length === 0) return;
    await generateStudentRaporPdf({
      rows: studentRows,
      schoolSetting,
      period: currentPeriod,
      curriculumFormat,
      signerName: user.displayName,
      signerNip: user.nip,
      supervisorName: resolvedSupervisorName,
      supervisorNip: resolvedSupervisorNip,
      students,
      extracurriculars,
    });
    onNotify(`Rapor PDF untuk ${studentName} berhasil diunduh.`);
  };

  const handleBrowserPrint = () => {
    window.print();
  };

  const hasActiveFilters =
    search.trim() !== '' ||
    ekskulFilter !== 'Semua' ||
    classFilter !== 'Semua' ||
    subjectFilter !== 'Semua' ||
    predicateFilter !== 'Semua' ||
    statusFilter !== 'Semua';

  const resetAllFilters = () => {
    setSearch('');
    setEkskulFilter('Semua');
    if (!assignedClassScope) setClassFilter('Semua');
    setSubjectFilter('Semua');
    setPredicateFilter('Semua');
    setStatusFilter('Semua');
  };

  // Theme-adaptive Recharts colors
  const chartGridColor = isDark ? '#284756' : '#C2D5CE';
  const chartAxisColor = isDark ? '#96B5AF' : '#3C5D68';
  const chartTooltipBg = isDark ? '#172B36' : '#FFFFFF';
  const chartTooltipBorder = isDark ? '#3A6173' : '#9CB8AE';
  const chartTooltipText = isDark ? '#F1F6F4' : '#172B36';

  return (
    <div className="space-y-4">
      {/* Top Mode Switcher: Rekap Capaian Siswa vs Laporan KPI Ekstrakurikuler */}
      <div className="no-print sneat-card rounded-[12px] p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="inline-flex rounded-lg bg-[#D9E8E2]/70 dark:bg-[#0F1F28] border border-[#C2D5CE] dark:border-[#284756] p-1 gap-1 self-start">
          <button
            type="button"
            onClick={() => setSubTab('recap')}
            className={`px-3 py-1.5 rounded-md text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              currentSubTab === 'recap'
                ? 'bg-white dark:bg-[#114C5A] text-[#114C5A] dark:text-[#FFC801] shadow-xs border border-[#9CB8AE]/70 dark:border-[#3A6173]'
                : 'text-[#3C5D68] dark:text-[#96B5AF] hover:text-[#172B36] dark:hover:text-[#F1F6F4]'
            }`}
          >
            Rekap Capaian Siswa
          </button>
          <button
            type="button"
            onClick={() => setSubTab('kpi')}
            className={`px-3 py-1.5 rounded-md text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              currentSubTab === 'kpi'
                ? 'bg-white dark:bg-[#114C5A] text-[#114C5A] dark:text-[#FFC801] shadow-xs border border-[#9CB8AE]/70 dark:border-[#3A6173]'
                : 'text-[#3C5D68] dark:text-[#96B5AF] hover:text-[#172B36] dark:hover:text-[#F1F6F4]'
            }`}
          >
            Laporan KPI Ekstrakurikuler
          </button>
        </div>
        <p className="text-xs text-[#3C5D68] dark:text-[#96B5AF]">
          {currentSubTab === 'kpi'
            ? 'Evaluasi pencapaian target kinerja (KPI) bidang ekstrakurikuler sesuai hak akses role.'
            : 'Rekapitulasi nilai ekstrakurikuler, ekspor Excel/CSV, dan cetak rapor siswa.'}
        </p>
      </div>

      {currentSubTab === 'kpi' ? (
        <RoleKpiReportSection
          domain="ekskul"
          user={user}
          schoolSetting={schoolSetting}
          periods={periods}
          activePeriod={activePeriod}
          students={students}
          extracurriculars={extracurriculars}
          enrollments={enrollments}
          classes={classes}
          staffUsers={staffUsers}
          isDark={isDark}
          onNavigate={onNavigate}
          onNotify={onNotify}
        />
      ) : (
        <>
          {(user.role === 'pembina' ||
            assignedClassScope ||
            user.role === 'national_curriculum_manager') && (
            <div className="no-print sneat-card rounded-[12px] px-4 py-2.5 text-xs text-[#3C5D68] dark:text-[#D9E8E2]">
              {user.role === 'pembina'
                ? `Cakupan Pembina: Menampilkan rekap & rapor khusus unit ekstrakurikuler yang Anda bina (${scopedExtracurriculars.length} unit).`
                : assignedClassScope
                ? `Cakupan Wali Kelas: Menampilkan rekap capaian ekstrakurikuler khusus siswa Kelas ${assignedClassScope}.`
                : 'Mode Supervisor Kurikulum: Anda memiliki akses penuh meninjau, mengunduh PDF/Excel, dan mencetak seluruh laporan sekolah.'}
            </div>
          )}

      {/* Main view print fallback header */}
      {!previewOpen && (
        <div className="hidden print-only font-serif text-[#0F172A]">
          <ReportKopHeader schoolHeader={schoolHeader} />
          <div className="text-center text-[15px] leading-snug mb-4">
            <p>Rekapitulasi Nilai Ekstrakurikuler ({curriculumFormat})</p>
            <p>
              Tahun Ajaran {currentPeriod.year} &ndash; Semester {currentPeriod.semester}
            </p>
          </div>
        </div>
      )}

      {/* 1. Header & Filter Multi-Kriteria */}
      <div className="no-print sneat-card rounded-[12px] p-3.5 sm:p-4 space-y-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2.5 border-b border-[#C2D5CE] dark:border-[#284756]">
          <nav
            aria-label="Breadcrumb"
            className="flex flex-wrap items-center gap-1 text-xs text-[#3C5D68] dark:text-[#96B5AF]"
          >
            <span>Management Ekstrakurikuler</span>
            <ChevronRight className="w-3.5 h-3.5 shrink-0 text-[#6F9289] dark:text-[#96B5AF]" />
            <span className="font-semibold text-[#114C5A] dark:text-[#FFC801]">
              Rekap Capaian Siswa
            </span>
          </nav>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="px-2.5 py-0.5 rounded-md bg-[#F1F6F4] dark:bg-[#1F3845] border border-[#C2D5CE] dark:border-[#284756] font-semibold text-[#1D3542] dark:text-[#D9E8E2] tabular-nums">
              {studentRecapRows.length} siswa · {filtered.length} keikutsertaan
            </span>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetAllFilters}
                className="font-semibold text-[#114C5A] dark:text-[#FFC801] hover:underline cursor-pointer"
              >
                Reset Filter
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7 gap-2.5">
          <select
            aria-label="Pilih periode akademik"
            value={currentPeriod.id}
            onChange={(e) => setSelectedPeriodId(e.target.value)}
            className="px-2.5 py-1.5 text-sm rounded-lg sneat-input"
          >
            {availablePeriods.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>

          <div className="relative xl:col-span-2">
            <Search className="w-4 h-4 text-[#3C5D68] dark:text-[#96B5AF] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama siswa, NIS, atau ekskul..."
              className="w-full pl-8 pr-7 py-1.5 text-sm rounded-lg sneat-input"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label="Bersihkan pencarian"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-[#3C5D68] dark:text-[#96B5AF] hover:text-[#172B36] dark:hover:text-[#F1F6F4] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <select
            aria-label="Filter kelas"
            value={classFilter}
            onChange={(e) => setClassFilter(e.target.value)}
            disabled={Boolean(assignedClassScope)}
            className="px-2.5 py-1.5 text-sm rounded-lg sneat-input disabled:opacity-60"
          >
            <option value="Semua">
              {assignedClassScope ? `Kelas Binaan: ${assignedClassScope}` : 'Semua Kelas'}
            </option>
            {classList.map((cls) => (
              <option key={cls} value={cls}>
                Kelas {cls}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter ekstrakurikuler"
            value={ekskulFilter}
            onChange={(e) => setEkskulFilter(e.target.value)}
            className="px-2.5 py-1.5 text-sm rounded-lg sneat-input"
          >
            <option value="Semua">
              {user.role === 'pembina' ? 'Semua Ekskul Binaan' : 'Semua Ekstrakurikuler'}
            </option>
            {scopedExtracurriculars.map((ek) => (
              <option key={ek.id} value={ek.id}>
                {ek.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter predikat capaian"
            value={predicateFilter}
            onChange={(e) => setPredicateFilter(e.target.value as 'Semua' | GradePredicate)}
            className="px-2.5 py-1.5 text-sm rounded-lg sneat-input"
          >
            <option value="Semua">Semua Predikat</option>
            <option value="A">Sangat Berkembang (A)</option>
            <option value="B">Berkembang (B)</option>
            <option value="C">Cukup Berkembang (C)</option>
            <option value="D">Mulai Berkembang (D)</option>
            <option value="-">Belum Dinilai (-)</option>
          </select>

          <select
            aria-label="Filter status verifikasi"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as VerificationFilter)}
            className="px-2.5 py-1.5 text-sm rounded-lg sneat-input"
          >
            <option value="Semua">Semua Status</option>
            <option value="Terverifikasi">Terverifikasi (Final)</option>
            <option value="Draft">Draft</option>
            <option value="Belum Diisi">Belum Diisi</option>
          </select>
        </div>

        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 pt-2.5 border-t border-[#C2D5CE] dark:border-[#284756]">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg bg-[#D9E8E2]/70 dark:bg-[#0F1F28] border border-[#C2D5CE] dark:border-[#284756] p-1 gap-1">
              {(['Kurikulum Merdeka', 'Kurikulum 2013'] as const).map((fmt) => (
                <button
                  key={fmt}
                  type="button"
                  onClick={() => setCurriculumFormat(fmt)}
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    curriculumFormat === fmt
                      ? 'bg-white dark:bg-[#114C5A] text-[#114C5A] dark:text-[#FFC801] shadow-xs border border-[#9CB8AE]/70 dark:border-[#3A6173]'
                      : 'text-[#3C5D68] dark:text-[#96B5AF]'
                  }`}
                >
                  Format {fmt}
                </button>
              ))}
            </div>

            {filterableSubjects.length > 0 && (
              <select
                aria-label="Filter mapel diampu"
                value={subjectFilter}
                onChange={(e) => setSubjectFilter(e.target.value)}
                className="px-2.5 py-1 text-xs font-medium rounded-lg sneat-input"
              >
                <option value="Semua">Semua Mapel Diampu</option>
                {filterableSubjects.map((sub) => (
                  <option key={sub} value={sub}>
                    Mapel: {sub}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={filtered.length === 0}
              onClick={handleCopySheets}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#9CB8AE] dark:border-[#3A6173] bg-white dark:bg-[#1F3845] hover:bg-[#D9E8E2]/60 dark:hover:bg-[#254352] disabled:opacity-50 text-xs font-semibold text-[#1D3542] dark:text-[#D9E8E2] whitespace-nowrap cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Salin Sheets</span>
            </button>
            <button
              type="button"
              disabled={filtered.length === 0}
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#9CB8AE] dark:border-[#3A6173] bg-white dark:bg-[#1F3845] hover:bg-[#D9E8E2]/60 dark:hover:bg-[#254352] disabled:opacity-50 text-xs font-semibold text-[#1D3542] dark:text-[#D9E8E2] whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>
            <button
              type="button"
              disabled={filtered.length === 0}
              onClick={handleExportXlsx}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#9CB8AE] dark:border-[#3A6173] bg-[#D9E8E2] dark:bg-[#114C5A] hover:bg-[#C6DDD4] dark:hover:bg-[#165E6F] disabled:opacity-50 text-xs font-semibold text-[#114C5A] dark:text-[#F1F6F4] whitespace-nowrap cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Export Excel (.xlsx)</span>
            </button>
            <button
              type="button"
              disabled={filtered.length === 0}
              onClick={() => handleDownloadPdf('rekap')}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#FF9932]/60 bg-[#FF9932]/20 hover:bg-[#FF9932]/30 dark:bg-[#FF9932]/20 dark:text-[#FF9932] disabled:opacity-50 text-xs font-semibold text-[#172B36] whitespace-nowrap cursor-pointer"
            >
              <FileDown className="w-3.5 h-3.5" />
              <span>Unduh PDF</span>
            </button>
            <button
              type="button"
              disabled={filtered.length === 0}
              onClick={() => setPreviewOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#114C5A] hover:bg-[#0D3C47] dark:bg-[#FFC801] dark:hover:bg-[#E5B400] disabled:opacity-50 text-[#F1F6F4] dark:text-[#172B36] text-xs sm:text-sm font-semibold shadow-xs whitespace-nowrap cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Buka Cetak Rapor Ekskul</span>
            </button>
          </div>
        </div>
      </div>

      {/* 2. Kartu Ringkasan Capaian (4 KPI) */}
      <div className="no-print grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        <div className="sneat-card rounded-[12px] p-3.5 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-[#3C5D68] dark:text-[#96B5AF]">
              Rata-rata Kehadiran
            </p>
            <p className="font-display font-bold text-xl text-[#172B36] dark:text-[#F1F6F4] mt-1 tabular-nums">
              {summaryMetrics.avgAttendancePct}%
            </p>
            <p className="text-xs font-medium text-[#3C5D68] dark:text-[#96B5AF] mt-1 tabular-nums">
              {summaryMetrics.totalMeetings > 0
                ? `${summaryMetrics.totalPresent}/${summaryMetrics.totalMeetings} sesi hadir`
                : 'Belum ada data pertemuan'}
            </p>
          </div>
          <div className="w-9 h-9 rounded-[10px] bg-[#D9E8E2] dark:bg-[#114C5A] border border-[#9CB8AE] dark:border-[#3A6173] text-[#114C5A] dark:text-[#FFC801] flex items-center justify-center shrink-0">
            <TrendingUp className="w-4 h-4" />
          </div>
        </div>

        <div className="sneat-card rounded-[12px] p-3.5 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-[#3C5D68] dark:text-[#96B5AF]">
              Dominasi Predikat Sangat Berkembang
            </p>
            <p className="font-display font-bold text-xl text-[#172B36] dark:text-[#F1F6F4] mt-1 tabular-nums">
              {summaryMetrics.veryGoodPct}%
            </p>
            <p className="text-xs font-semibold text-[#114C5A] dark:text-[#FFC801] mt-1 tabular-nums">
              {summaryMetrics.predicateACount} dari {summaryMetrics.assessedCount} nilai (A)
            </p>
          </div>
          <div className="w-9 h-9 rounded-[10px] bg-[#FFC801]/25 dark:bg-[#FFC801]/20 border border-[#E0AD00] dark:border-[#FFC801]/40 text-[#172B36] dark:text-[#FFC801] flex items-center justify-center shrink-0">
            <Award className="w-4 h-4" />
          </div>
        </div>

        <div className="sneat-card rounded-[12px] p-3.5 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-[#3C5D68] dark:text-[#96B5AF]">
              Siswa Ikut &gt; 1 Ekskul
            </p>
            <p className="font-display font-bold text-xl text-[#172B36] dark:text-[#F1F6F4] mt-1 tabular-nums">
              {summaryMetrics.multiClubStudents}
            </p>
            <p className="text-xs font-medium text-[#3C5D68] dark:text-[#96B5AF] mt-1 tabular-nums">
              {summaryMetrics.multiClubPct}% dari {summaryMetrics.totalUniqueStudents} siswa
            </p>
          </div>
          <div className="w-9 h-9 rounded-[10px] bg-[#FF9932]/20 border border-[#FF9932]/50 text-[#172B36] dark:text-[#FF9932] flex items-center justify-center shrink-0">
            <Layers className="w-4 h-4" />
          </div>
        </div>

        <div className="sneat-card rounded-[12px] p-3.5 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-[#3C5D68] dark:text-[#96B5AF]">
              Rekap Terverifikasi
            </p>
            <p className="font-display font-bold text-xl text-[#172B36] dark:text-[#F1F6F4] mt-1 tabular-nums">
              {summaryMetrics.verifiedCount}/{summaryMetrics.totalRows}
            </p>
            <p className="text-xs font-semibold text-[#114C5A] dark:text-[#FFC801] mt-1 tabular-nums">
              {summaryMetrics.verifiedPct}% siap cetak rapor
            </p>
          </div>
          <div className="w-9 h-9 rounded-[10px] bg-[#D9E8E2] dark:bg-[#114C5A] border border-[#9CB8AE] dark:border-[#3A6173] text-[#114C5A] dark:text-[#FFC801] flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-4 h-4" />
          </div>
        </div>
      </div>

      {/* 3. Visualisasi Pendukung (Theme-Adaptive) */}
      {filtered.length > 0 && (
        <div className="no-print grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-stretch">
          <div className="lg:col-span-5 sneat-card rounded-[12px] p-4 flex flex-col justify-between">
            <div>
              <div className="flex items-center gap-2 mb-0.5">
                <Award className="w-4 h-4 text-[#114C5A] dark:text-[#FFC801]" />
                <h2 className="font-display font-semibold text-base text-[#172B36] dark:text-[#F1F6F4]">
                  Distribusi Predikat Capaian
                </h2>
              </div>
              <p className="text-xs text-[#3C5D68] dark:text-[#96B5AF] mb-3">
                Sebaran predikat hasil penilaian ekstrakurikuler pada filter aktif.
              </p>
            </div>
            <div className="w-full h-[210px] min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={predicateChartData}
                  margin={{ top: 8, right: 8, left: -18, bottom: 4 }}
                >
                  <CartesianGrid stroke={chartGridColor} strokeDasharray="3 3" vertical={false} />
                  <XAxis
                    dataKey="key"
                    tick={{ fill: chartAxisColor, fontSize: 12 }}
                    axisLine={{ stroke: chartGridColor }}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fill: chartAxisColor, fontSize: 12 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: chartTooltipBg,
                      borderColor: chartTooltipBorder,
                      borderRadius: '10px',
                      color: chartTooltipText,
                      fontSize: '12px',
                    }}
                    formatter={(val: unknown) => [`${val} keikutsertaan`, 'Jumlah']}
                    labelFormatter={(label) => {
                      const found = predicateChartData.find((p) => p.key === label);
                      return found ? found.name : String(label);
                    }}
                  />
                  <Bar dataKey="jumlah" radius={[6, 6, 0, 0]} maxBarSize={42}>
                    {predicateChartData.map((entry) => (
                      <Cell key={entry.key} fill={entry.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="lg:col-span-7 sneat-card rounded-[12px] p-4 flex flex-col justify-between">
            <div>
              <div className="flex items-center gap-2 mb-0.5">
                <BarChart3 className="w-4 h-4 text-[#114C5A] dark:text-[#FFC801]" />
                <h2 className="font-display font-semibold text-base text-[#172B36] dark:text-[#F1F6F4]">
                  Rekap Keikutsertaan per Ekstrakurikuler
                </h2>
              </div>
              <p className="text-xs text-[#3C5D68] dark:text-[#96B5AF] mb-3">
                Perbandingan jumlah peserta terdaftar dan nilai terverifikasi per unit ekskul.
              </p>
            </div>
            <div className="w-full h-[210px] min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={ekskulParticipationData}
                  margin={{ top: 8, right: 8, left: -18, bottom: 4 }}
                >
                  <CartesianGrid stroke={chartGridColor} strokeDasharray="3 3" vertical={false} />
                  <XAxis
                    dataKey="name"
                    tick={{ fill: chartAxisColor, fontSize: 11 }}
                    axisLine={{ stroke: chartGridColor }}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fill: chartAxisColor, fontSize: 12 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: chartTooltipBg,
                      borderColor: chartTooltipBorder,
                      borderRadius: '10px',
                      color: chartTooltipText,
                      fontSize: '12px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px', color: chartAxisColor }} />
                  <Bar
                    dataKey="total"
                    name="Total Peserta"
                    fill={isDark ? '#FFC801' : '#114C5A'}
                    radius={[5, 5, 0, 0]}
                    maxBarSize={26}
                  />
                  <Bar
                    dataKey="terverifikasi"
                    name="Terverifikasi"
                    fill={isDark ? '#4EA8B5' : '#FF9932'}
                    radius={[5, 5, 0, 0]}
                    maxBarSize={26}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}

      {/* 4. Tabel Rekap Capaian Siswa */}
      {filtered.length === 0 ? (
        <div className="sneat-card rounded-[12px] p-8 text-center">
          <h2 className="font-display font-semibold text-base text-[#172B36] dark:text-[#F1F6F4] mb-1">
            Belum Ada Data Rekap Capaian Siswa
          </h2>
          <p className="text-sm text-[#3C5D68] dark:text-[#96B5AF]">
            Rekapitulasi capaian ekstrakurikuler akan muncul sesuai kombinasi filter yang dipilih.
          </p>
        </div>
      ) : (
        <div className={`sneat-card rounded-[12px] overflow-hidden ${previewOpen ? 'no-print' : ''}`}>
          {/* Table Header Bar with View Toggle */}
          <div className="no-print px-4 py-3 border-b border-[#C2D5CE] dark:border-[#284756] bg-[#D9E8E2]/45 dark:bg-[#1F3845] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-[#114C5A] dark:text-[#FFC801]" />
              <h2 className="font-display font-semibold text-base text-[#172B36] dark:text-[#F1F6F4]">
                {tableMode === 'students'
                  ? `Daftar Rekap Capaian Siswa (${studentRecapRows.length})`
                  : `Rincian Nilai per Keanggotaan (${filtered.length})`}
              </h2>
            </div>

            <div className="inline-flex rounded-lg bg-[#D9E8E2]/80 dark:bg-[#0F1F28] border border-[#C2D5CE] dark:border-[#284756] p-1 gap-1 self-start sm:self-auto">
              <button
                type="button"
                onClick={() => setTableMode('students')}
                className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  tableMode === 'students'
                    ? 'bg-white dark:bg-[#114C5A] text-[#114C5A] dark:text-[#FFC801] shadow-xs'
                    : 'text-[#3C5D68] dark:text-[#96B5AF]'
                }`}
              >
                Rekap per Siswa
              </button>
              <button
                type="button"
                onClick={() => setTableMode('enrollments')}
                className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  tableMode === 'enrollments'
                    ? 'bg-white dark:bg-[#114C5A] text-[#114C5A] dark:text-[#FFC801] shadow-xs'
                    : 'text-[#3C5D68] dark:text-[#96B5AF]'
                }`}
              >
                Rincian per Ekskul
              </button>
            </div>
          </div>

          {tableMode === 'students' ? (
            <>
              {/* Desktop Student-Centric Table */}
              <div className="hidden md:block print-table overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="sneat-table-head text-xs font-semibold">
                      <th className="py-2 px-3 min-w-[175px]">Nama Siswa &amp; NIS</th>
                      <th className="py-2 px-2.5 min-w-[78px]">Kelas</th>
                      <th className="py-2 px-3 min-w-[215px]">Ekstrakurikuler yang Diikuti</th>
                      <th className="py-2 px-2.5 text-center min-w-[100px]">Kehadiran</th>
                      <th className="py-2 px-2.5 min-w-[125px]">Predikat Utama</th>
                      <th className="py-2 px-3 min-w-[220px]">Ringkasan Deskripsi Capaian</th>
                      <th className="py-2 px-2.5 text-center min-w-[130px]">Status Laporan</th>
                      <th className="py-2 px-3 text-right no-print min-w-[170px]">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#C2D5CE] dark:divide-[#284756] text-sm leading-snug">
                    {studentRecapRows.map((st, idx) => {
                      const statusStyle =
                        st.reportStatus === 'Semua Terverifikasi'
                          ? 'bg-[#D9E8E2] text-[#114C5A] border-[#9CB8AE] dark:bg-[#114C5A] dark:text-[#F1F6F4] dark:border-[#3A6173]'
                          : st.reportStatus === 'Sebagian Terverifikasi'
                          ? 'bg-[#FFC801]/25 text-[#172B36] border-[#E0AD00] dark:bg-[#FFC801]/20 dark:text-[#FFC801] dark:border-[#FFC801]/40'
                          : st.reportStatus === 'Draft'
                          ? 'bg-[#FF9932]/25 text-[#172B36] border-[#E07F1F] dark:bg-[#FF9932]/20 dark:text-[#FF9932] dark:border-[#FF9932]/40'
                          : 'bg-[#F1F6F4] text-[#3C5D68] border-[#C2D5CE] dark:bg-[#1F3845] dark:text-[#96B5AF] dark:border-[#3A6173]';

                      return (
                        <tr
                          key={st.studentId}
                          className={`align-top transition-colors ${
                            idx % 2 === 1
                              ? 'bg-[#F1F6F4]/70 dark:bg-[#14252E] hover:bg-[#D9E8E2]/55 dark:hover:bg-[#1F3845]'
                              : 'hover:bg-[#D9E8E2]/55 dark:hover:bg-[#1F3845]'
                          }`}
                        >
                          <td className="py-2 px-3">
                            <p className="font-semibold text-[#172B36] dark:text-[#F1F6F4]">
                              {st.studentName}
                            </p>
                            <p className="text-xs tabular-nums text-[#3C5D68] dark:text-[#96B5AF] mt-0.5">
                              NIS {st.studentNis}
                            </p>
                          </td>

                          <td className="py-2 px-2.5 font-semibold text-[#1D3542] dark:text-[#D9E8E2] whitespace-nowrap">
                            {st.studentClass}
                          </td>

                          <td className="py-2 px-3">
                            <div className="flex flex-wrap gap-1.5">
                              {st.items.map((it) => (
                                <span
                                  key={`${it.ekskulId}_${it.id}`}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#F1F6F4] dark:bg-[#1F3845] border border-[#C2D5CE] dark:border-[#3A6173] text-xs font-medium text-[#172B36] dark:text-[#D9E8E2]"
                                >
                                  <span>{it.ekskulName}</span>
                                  {it.predicate !== '-' && (
                                    <span className="font-bold text-[#114C5A] dark:text-[#FFC801]">
                                      · {it.predicate}
                                    </span>
                                  )}
                                </span>
                              ))}
                            </div>
                          </td>

                          <td className="py-2 px-2.5 text-center tabular-nums">
                            {st.avgAttendancePct !== null ? (
                              <div>
                                <p className="font-bold text-[#172B36] dark:text-[#F1F6F4]">
                                  {st.avgAttendancePct}%
                                </p>
                                <p className="text-xs text-[#3C5D68] dark:text-[#96B5AF]">
                                  {st.totalPresent}/{st.totalMeetings}
                                </p>
                              </div>
                            ) : (
                              <span className="text-xs text-[#3C5D68] dark:text-[#96B5AF]">-</span>
                            )}
                          </td>

                          <td className="py-2 px-2.5 whitespace-nowrap">
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-md border text-xs font-semibold ${getPredicateBadgeStyle(
                                st.highestPredicate
                              )}`}
                            >
                              {st.highestPredicate === '-'
                                ? 'Belum Dinilai'
                                : `${st.highestPredicate} (${getPredicateLabel(
                                    st.highestPredicate
                                  )})`}
                            </span>
                          </td>

                          <td className="py-2 px-3 text-xs sm:text-sm text-[#1D3542] dark:text-[#D9E8E2] max-w-xs leading-snug">
                            <p className="line-clamp-2">{st.primarySummary}</p>
                          </td>

                          <td className="py-2 px-2.5 text-center whitespace-nowrap">
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-md border text-xs font-semibold ${statusStyle}`}
                            >
                              {st.reportStatus}
                            </span>
                          </td>

                          <td className="py-2 px-3 text-right no-print">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => setDetailStudentId(st.studentId)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#9CB8AE] dark:border-[#3A6173] bg-white dark:bg-[#1F3845] hover:bg-[#D9E8E2]/60 dark:hover:bg-[#254352] text-xs font-semibold text-[#172B36] dark:text-[#F1F6F4] whitespace-nowrap cursor-pointer"
                              >
                                <Eye className="w-3.5 h-3.5 text-[#114C5A] dark:text-[#FFC801]" />
                                <span>Detail Capaian</span>
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  handleDownloadSingleStudentPdf(st.studentId, st.studentName)
                                }
                                title="Unduh Rapor PDF Siswa"
                                className="inline-flex items-center p-1.5 rounded-lg border border-[#9CB8AE] dark:border-[#3A6173] bg-white dark:bg-[#1F3845] hover:bg-[#D9E8E2]/60 dark:hover:bg-[#114C5A] text-[#114C5A] dark:text-[#FFC801] cursor-pointer"
                              >
                                <FileDown className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile Student Cards */}
              <div className="md:hidden no-print divide-y divide-[#C2D5CE] dark:divide-[#284756]">
                {studentRecapRows.map((st) => (
                  <div key={st.studentId} className="p-3.5 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-semibold text-sm text-[#172B36] dark:text-[#F1F6F4]">
                          {st.studentName}
                        </p>
                        <p className="text-xs text-[#3C5D68] dark:text-[#96B5AF] tabular-nums">
                          NIS {st.studentNis} · Kelas {st.studentClass} · Kehadiran{' '}
                          {st.avgAttendancePct !== null ? `${st.avgAttendancePct}%` : '-'}
                        </p>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-md border text-xs font-semibold shrink-0 ${getPredicateBadgeStyle(
                          st.highestPredicate
                        )}`}
                      >
                        {st.highestPredicate === '-'
                          ? 'Belum Dinilai'
                          : `${st.highestPredicate} (${getPredicateLabel(st.highestPredicate)})`}
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {st.items.map((it) => (
                        <span
                          key={`${it.ekskulId}_${it.id}`}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#F1F6F4] dark:bg-[#1F3845] border border-[#C2D5CE] dark:border-[#3A6173] text-xs font-medium text-[#172B36] dark:text-[#D9E8E2]"
                        >
                          <span>{it.ekskulName}</span>
                          {it.predicate !== '-' && (
                            <span className="font-bold text-[#114C5A] dark:text-[#FFC801]">
                              · {it.predicate}
                            </span>
                          )}
                        </span>
                      ))}
                    </div>

                    {st.primarySummary !== '-' && (
                      <p className="text-xs text-[#1D3542] dark:text-[#D9E8E2] line-clamp-2 leading-snug">
                        {st.primarySummary}
                      </p>
                    )}

                    <div className="flex items-center justify-between gap-2 pt-1">
                      <span className="text-xs font-semibold text-[#3C5D68] dark:text-[#96B5AF]">
                        {st.reportStatus}
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setDetailStudentId(st.studentId)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#9CB8AE] dark:border-[#3A6173] bg-[#F1F6F4] dark:bg-[#1F3845] text-xs font-semibold text-[#172B36] dark:text-[#F1F6F4] cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5 text-[#114C5A] dark:text-[#FFC801]" />
                          <span>Detail Capaian</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            handleDownloadSingleStudentPdf(st.studentId, st.studentName)
                          }
                          className="inline-flex items-center gap-1 text-xs font-semibold text-[#114C5A] dark:text-[#FFC801] cursor-pointer"
                        >
                          <FileDown className="w-3.5 h-3.5" />
                          <span>PDF</span>
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <>
              {/* Flat Per-Enrollment Detailed View */}
              <div className="hidden md:block print-table overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="sneat-table-head text-xs font-semibold">
                      <th className="py-2 px-3">Siswa</th>
                      <th className="py-2 px-2.5">Kelas</th>
                      <th className="py-2 px-3">Ekstrakurikuler</th>
                      {curriculumFormat === 'Kurikulum 2013' && (
                        <th className="py-2 px-2.5 text-right">Nilai Angka</th>
                      )}
                      <th className="py-2 px-2.5">Predikat</th>
                      <th className="py-2 px-3">Keterangan / Deskripsi Capaian</th>
                      <th className="py-2 px-3 text-right no-print">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#C2D5CE] dark:divide-[#284756] text-sm leading-snug">
                    {filtered.map((row, idx) => {
                      const indSummary = getRowIndicatorSummary(row);
                      const statusLabel = getRowVerificationCategory(row);
                      return (
                        <tr
                          key={`${row.ekskulId}_${row.id}`}
                          className={`align-top transition-colors ${
                            idx % 2 === 1
                              ? 'bg-[#F1F6F4]/70 dark:bg-[#14252E] hover:bg-[#D9E8E2]/55 dark:hover:bg-[#1F3845]'
                              : 'hover:bg-[#D9E8E2]/55 dark:hover:bg-[#1F3845]'
                          }`}
                        >
                          <td className="py-2 px-3">
                            <p className="font-semibold text-[#172B36] dark:text-[#F1F6F4]">
                              {row.studentName}
                            </p>
                            <p className="text-xs tabular-nums text-[#3C5D68] dark:text-[#96B5AF]">
                              NIS {row.studentNis}
                            </p>
                          </td>
                          <td className="py-2 px-2.5 font-medium text-[#1D3542] dark:text-[#D9E8E2] whitespace-nowrap">
                            {row.studentClass}
                          </td>
                          <td className="py-2 px-3">
                            <p className="font-semibold text-[#172B36] dark:text-[#F1F6F4]">
                              {row.ekskulName}
                            </p>
                            {indSummary && (
                              <p className="text-xs text-[#1D3542] dark:text-[#D9E8E2] mt-0.5 leading-snug max-w-xs tabular-nums">
                                {indSummary}
                              </p>
                            )}
                            <p className="text-xs text-[#3C5D68] dark:text-[#96B5AF] tabular-nums mt-0.5">
                              H {row.attendanceCount}/{row.totalMeetings} · S {row.sickCount ?? 0}{' '}
                              · I {row.permissionCount ?? 0} · A {row.alphaCount ?? 0} ·{' '}
                              <span
                                className={
                                  statusLabel === 'Terverifikasi'
                                    ? 'text-[#114C5A] dark:text-[#FFC801] font-semibold'
                                    : statusLabel === 'Draft'
                                    ? 'text-[#9A4A00] dark:text-[#FF9932] font-semibold'
                                    : 'text-[#B91C1C] dark:text-red-400 font-semibold'
                                }
                              >
                                {statusLabel}
                              </span>
                            </p>
                          </td>
                          {curriculumFormat === 'Kurikulum 2013' && (
                            <td className="py-2 px-2.5 text-right tabular-nums font-bold text-[#172B36] dark:text-[#F1F6F4]">
                              {row.finalScore > 0 ? row.finalScore.toFixed(1) : '-'}
                            </td>
                          )}
                          <td className="py-2 px-2.5 whitespace-nowrap">
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-md border text-xs font-semibold ${getPredicateBadgeStyle(
                                row.predicate
                              )}`}
                            >
                              {curriculumFormat === 'Kurikulum Merdeka'
                                ? getPredicateLabel(row.predicate)
                                : `${row.predicate} (${getPredicateLabel(row.predicate)})`}
                            </span>
                          </td>
                          <td className="py-2 px-3 text-sm text-[#1D3542] dark:text-[#D9E8E2] max-w-md leading-snug">
                            {row.description || '-'}
                          </td>
                          <td className="py-2 px-3 text-right no-print">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => setDetailStudentId(row.studentId)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[#9CB8AE] dark:border-[#3A6173] bg-white dark:bg-[#1F3845] text-xs font-semibold text-[#172B36] dark:text-[#F1F6F4] hover:bg-[#D9E8E2]/60 dark:hover:bg-[#254352] cursor-pointer"
                              >
                                <Eye className="w-3.5 h-3.5 text-[#114C5A] dark:text-[#FFC801]" />
                                <span>Detail</span>
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  handleDownloadSingleStudentPdf(row.studentId, row.studentName)
                                }
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[#9CB8AE] dark:border-[#3A6173] text-xs font-semibold text-[#114C5A] dark:text-[#FFC801] hover:bg-[#D9E8E2]/60 dark:hover:bg-[#114C5A] whitespace-nowrap cursor-pointer"
                              >
                                <FileDown className="w-3.5 h-3.5" />
                                <span>PDF</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="md:hidden no-print divide-y divide-[#C2D5CE] dark:divide-[#284756]">
                {filtered.map((row) => {
                  const indSummary = getRowIndicatorSummary(row);
                  const statusLabel = getRowVerificationCategory(row);
                  return (
                    <div key={`${row.ekskulId}_${row.id}`} className="p-3.5 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-semibold text-sm text-[#172B36] dark:text-[#F1F6F4]">
                            {row.studentName}
                          </p>
                          <p className="text-xs text-[#3C5D68] dark:text-[#96B5AF] tabular-nums">
                            NIS {row.studentNis} · {row.studentClass} · {row.ekskulName}
                          </p>
                          {indSummary && (
                            <p className="text-xs text-[#1D3542] dark:text-[#D9E8E2] mt-0.5 leading-snug tabular-nums">
                              Indikator: {indSummary}
                            </p>
                          )}
                          <p className="text-xs text-[#3C5D68] dark:text-[#96B5AF] tabular-nums mt-0.5">
                            H {row.attendanceCount}/{row.totalMeetings} · S {row.sickCount ?? 0} · I{' '}
                            {row.permissionCount ?? 0} · A {row.alphaCount ?? 0}
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          {curriculumFormat === 'Kurikulum 2013' && (
                            <p className="tabular-nums font-bold text-base text-[#172B36] dark:text-[#F1F6F4]">
                              {row.finalScore > 0 ? row.finalScore.toFixed(1) : '-'}
                            </p>
                          )}
                          <p className="text-xs font-semibold text-[#114C5A] dark:text-[#FFC801]">
                            {getPredicateLabel(row.predicate)} · {statusLabel}
                          </p>
                        </div>
                      </div>
                      {row.description && (
                        <p className="text-xs text-[#1D3542] dark:text-[#D9E8E2] leading-snug">
                          {row.description}
                        </p>
                      )}
                      <div className="pt-1 flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => setDetailStudentId(row.studentId)}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-[#172B36] dark:text-[#F1F6F4] cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5 text-[#114C5A] dark:text-[#FFC801]" />
                          <span>Detail Capaian</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            handleDownloadSingleStudentPdf(row.studentId, row.studentName)
                          }
                          className="inline-flex items-center gap-1 text-xs font-semibold text-[#114C5A] dark:text-[#FFC801] cursor-pointer"
                        >
                          <FileDown className="w-3.5 h-3.5" />
                          <span>Unduh Rapor PDF</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}

      {/* Slide-Over Detail Capaian Drawer */}
      {activeDetailStudent && (
        <div
          className="no-print fixed inset-0 z-50 flex justify-end bg-[#0F1F28]/70 backdrop-blur-[1px]"
          onClick={() => setDetailStudentId(null)}
        >
          <aside
            role="dialog"
            aria-modal="true"
            aria-label={`Detail capaian ${activeDetailStudent.studentName}`}
            className="w-full max-w-xl h-full bg-white dark:bg-[#172B36] border-l border-[#C2D5CE] dark:border-[#284756] shadow-2xl flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Drawer Header */}
            <div className="px-5 py-4 border-b border-[#C2D5CE] dark:border-[#284756] flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-[#114C5A] dark:text-[#FFC801]">
                  Rincian Capaian Siswa
                </p>
                <h2 className="font-display font-bold text-lg text-[#172B36] dark:text-[#F1F6F4] mt-0.5">
                  {activeDetailStudent.studentName}
                </h2>
                <p className="text-xs text-[#3C5D68] dark:text-[#96B5AF] tabular-nums mt-0.5">
                  NIS {activeDetailStudent.studentNis} · Kelas {activeDetailStudent.studentClass} ·{' '}
                  {currentPeriod.name}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetailStudentId(null)}
                aria-label="Tutup detail capaian"
                className="p-1.5 rounded-lg text-[#3C5D68] dark:text-[#96B5AF] hover:bg-[#D9E8E2]/60 dark:hover:bg-[#1F3845] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Summary Strip */}
            <div className="px-5 py-3 border-b border-[#C2D5CE] dark:border-[#284756] bg-[#F1F6F4] dark:bg-[#1F3845] grid grid-cols-3 gap-2.5 text-center">
              <div className="rounded-lg bg-white dark:bg-[#172B36] border border-[#C2D5CE] dark:border-[#284756] p-2">
                <p className="text-[11px] font-semibold text-[#3C5D68] dark:text-[#96B5AF]">
                  Ekstrakurikuler
                </p>
                <p className="font-display font-bold text-base text-[#172B36] dark:text-[#F1F6F4] tabular-nums">
                  {activeDetailStudent.items.length} unit
                </p>
              </div>
              <div className="rounded-lg bg-white dark:bg-[#172B36] border border-[#C2D5CE] dark:border-[#284756] p-2">
                <p className="text-[11px] font-semibold text-[#3C5D68] dark:text-[#96B5AF]">
                  Rata Kehadiran
                </p>
                <p className="font-display font-bold text-base text-[#172B36] dark:text-[#F1F6F4] tabular-nums">
                  {activeDetailStudent.avgAttendancePct !== null
                    ? `${activeDetailStudent.avgAttendancePct}%`
                    : '-'}
                </p>
              </div>
              <div className="rounded-lg bg-white dark:bg-[#172B36] border border-[#C2D5CE] dark:border-[#284756] p-2">
                <p className="text-[11px] font-semibold text-[#3C5D68] dark:text-[#96B5AF]">
                  Predikat Utama
                </p>
                <p className="font-display font-bold text-base text-[#114C5A] dark:text-[#FFC801] tabular-nums">
                  {activeDetailStudent.highestPredicate === '-'
                    ? '-'
                    : `${activeDetailStudent.highestPredicate} (${getPredicateLabel(
                        activeDetailStudent.highestPredicate
                      )})`}
                </p>
              </div>
            </div>

            {/* Per-Ekskul Detailed Breakdown */}
            <div className="flex-1 overflow-y-auto p-5 space-y-3.5">
              {activeDetailStudent.items.map((item) => {
                const meta = ekskulMetaMap.get(item.ekskulId);
                const indicators = meta?.indicators ?? resolveExtracurricularIndicators(item.ekskulName);
                const statusLabel = getRowVerificationCategory(item);
                const attPct =
                  item.totalMeetings > 0
                    ? Math.min(100, Math.round((item.attendanceCount / item.totalMeetings) * 100))
                    : null;

                return (
                  <div
                    key={`${item.ekskulId}_${item.id}`}
                    className="rounded-[12px] border border-[#C2D5CE] dark:border-[#284756] bg-[#F1F6F4]/70 dark:bg-[#1F3845] p-4 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-[#C2D5CE] dark:border-[#284756]">
                      <div>
                        <h3 className="font-display font-semibold text-base text-[#172B36] dark:text-[#F1F6F4]">
                          {item.ekskulName}
                        </h3>
                        <p className="text-xs text-[#3C5D68] dark:text-[#96B5AF]">
                          Pembina: {meta?.pembinaName || '-'} · Kategori: {meta?.category || '-'}
                        </p>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-md border text-xs font-semibold shrink-0 ${getPredicateBadgeStyle(
                          item.predicate
                        )}`}
                      >
                        {item.finalScore > 0
                          ? `${item.finalScore.toFixed(1)} · ${item.predicate}`
                          : item.predicate === '-'
                          ? 'Belum Dinilai'
                          : `${item.predicate} (${getPredicateLabel(item.predicate)})`}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <div className="rounded-lg bg-white dark:bg-[#172B36] border border-[#C2D5CE] dark:border-[#284756] px-3 py-2">
                        <span className="text-[#3C5D68] dark:text-[#96B5AF] block">
                          Status Verifikasi
                        </span>
                        <span className="font-semibold text-[#172B36] dark:text-[#F1F6F4]">
                          {statusLabel}
                        </span>
                      </div>
                      <div className="rounded-lg bg-white dark:bg-[#172B36] border border-[#C2D5CE] dark:border-[#284756] px-3 py-2 tabular-nums">
                        <span className="text-[#3C5D68] dark:text-[#96B5AF] block">
                          Kehadiran ({attPct !== null ? `${attPct}%` : '-'})
                        </span>
                        <span className="font-semibold text-[#172B36] dark:text-[#F1F6F4]">
                          H {item.attendanceCount}/{item.totalMeetings} · S {item.sickCount ?? 0} ·
                          I {item.permissionCount ?? 0} · A {item.alphaCount ?? 0}
                        </span>
                      </div>
                    </div>

                    {item.indicatorScores &&
                      Object.values(item.indicatorScores).some((v) => Number(v) > 0) && (
                        <div className="rounded-lg bg-white dark:bg-[#172B36] border border-[#C2D5CE] dark:border-[#284756] p-3 space-y-1.5">
                          <p className="text-xs font-semibold text-[#3C5D68] dark:text-[#96B5AF]">
                            Rincian Skor Indikator
                          </p>
                          <div className="space-y-1">
                            {indicators.map((ind) => {
                              const val = item.indicatorScores?.[ind] ?? 0;
                              return (
                                <div
                                  key={ind}
                                  className="flex items-center justify-between gap-2 text-xs"
                                >
                                  <span className="text-[#1D3542] dark:text-[#D9E8E2]">{ind}</span>
                                  <span className="font-mono font-bold text-[#172B36] dark:text-[#F1F6F4] tabular-nums">
                                    {val}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}

                    <div className="rounded-lg bg-white dark:bg-[#172B36] border border-[#C2D5CE] dark:border-[#284756] p-3">
                      <p className="text-xs font-semibold text-[#3C5D68] dark:text-[#96B5AF] mb-1">
                        Catatan Pembina / Deskripsi Capaian
                      </p>
                      <p className="text-sm text-[#172B36] dark:text-[#D9E8E2] leading-relaxed">
                        {item.description?.trim() || 'Belum ada catatan pembina.'}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Drawer Footer */}
            <div className="px-5 py-3.5 border-t border-[#C2D5CE] dark:border-[#284756] flex items-center justify-between gap-2.5 bg-[#F1F6F4] dark:bg-[#1F3845]">
              <button
                type="button"
                onClick={() => setDetailStudentId(null)}
                className="px-3.5 py-1.5 rounded-lg border border-[#9CB8AE] dark:border-[#3A6173] bg-white dark:bg-[#172B36] text-sm font-medium text-[#1D3542] dark:text-[#D9E8E2] cursor-pointer"
              >
                Tutup
              </button>
              <button
                type="button"
                onClick={() =>
                  handleDownloadSingleStudentPdf(
                    activeDetailStudent.studentId,
                    activeDetailStudent.studentName
                  )
                }
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-[#114C5A] hover:bg-[#0D3C47] dark:bg-[#FFC801] dark:hover:bg-[#E5B400] text-[#F1F6F4] dark:text-[#172B36] text-sm font-semibold cursor-pointer"
              >
                <FileDown className="w-4 h-4" />
                <span>Unduh PDF Rapor Siswa</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Print Signature Footer (outside modal) */}
      {!previewOpen && (
        <div className="hidden print-only pt-8 font-serif text-[13px] text-[#0F172A] break-inside-avoid">
          {isAllExtracurricularsRekap ? (
            <div className="grid grid-cols-3 gap-6 text-center">
              <div>
                <p>Mengetahui,</p>
                <p className="mb-14">Principal</p>
                <p className="underline underline-offset-2">{schoolHeader.principalName}</p>
                <p>{schoolHeader.principalNbm}</p>
              </div>
              <div>
                <p>Supervisor,</p>
                <p className="mb-14">National Curriculum Manager</p>
                <p className="underline underline-offset-2">{resolvedSupervisorName}</p>
                {formatOptionalNbm(resolvedSupervisorNip) && (
                  <p>{formatOptionalNbm(resolvedSupervisorNip)}</p>
                )}
              </div>
              <div>
                <p>Dicetak {todayFormatted}</p>
                <p className="mb-14">Extracurricular Division</p>
                <p className="underline underline-offset-2">{resolvedCoordinatorName}</p>
                <p>{formatSignerNbm(resolvedCoordinatorNip)}</p>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-8 text-center">
              <div>
                <p>Mengetahui,</p>
                <p className="mb-14">Principal</p>
                <p className="underline underline-offset-2">{schoolHeader.principalName}</p>
                <p>{schoolHeader.principalNbm}</p>
              </div>
              <div>
                <p>Dicetak {todayFormatted}</p>
                <p className="mb-14">Koordinator / Pembina Ekstrakurikuler</p>
                <p className="underline underline-offset-2">
                  {user.displayName || DEFAULT_SCHOOL_IDENTITY.defaultCoordinatorName}
                </p>
                <p>{formatSignerNbm(user.nip)}</p>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Interactive Print Preview & PDF Export Modal */}
      {previewOpen && (
        <div className="print-modal-root fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-[#0F1F28]/70 backdrop-blur-[1px]">
          <div className="print-sheet sneat-card w-full max-w-6xl rounded-[12px] overflow-hidden max-h-[92vh] flex flex-col bg-white dark:bg-[#172B36]">
            {/* Modal Control Bar */}
            <div className="no-print px-4 py-3 border-b border-[#C2D5CE] dark:border-[#284756] flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="font-display font-semibold text-base text-[#172B36] dark:text-[#F1F6F4]">
                  Pratinjau Cetak Rapor &amp; Ekspor PDF
                </h2>
                <div className="inline-flex rounded-lg bg-[#D9E8E2]/70 dark:bg-[#0F1F28] border border-[#C2D5CE] dark:border-[#284756] p-1 gap-1">
                  <button
                    type="button"
                    onClick={() => setPrintMode('rekap')}
                    className={`px-2.5 py-1 rounded-md text-xs font-semibold whitespace-nowrap cursor-pointer ${
                      printMode === 'rekap'
                        ? 'bg-white dark:bg-[#114C5A] text-[#114C5A] dark:text-[#FFC801] shadow-xs'
                        : 'text-[#3C5D68] dark:text-[#96B5AF]'
                    }`}
                  >
                    Rekap Sekolah (Tabel)
                  </button>
                  <button
                    type="button"
                    onClick={() => setPrintMode('individual')}
                    className={`px-2.5 py-1 rounded-md text-xs font-semibold whitespace-nowrap cursor-pointer ${
                      printMode === 'individual'
                        ? 'bg-white dark:bg-[#114C5A] text-[#114C5A] dark:text-[#FFC801] shadow-xs'
                        : 'text-[#3C5D68] dark:text-[#96B5AF]'
                    }`}
                  >
                    Rapor per Siswa ({groupedStudentsForPreview.length})
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleDownloadPdf(printMode)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#114C5A] hover:bg-[#0D3C47] dark:bg-[#FFC801] dark:hover:bg-[#E5B400] text-[#F1F6F4] dark:text-[#172B36] text-xs sm:text-sm font-semibold whitespace-nowrap cursor-pointer"
                >
                  <FileDown className="w-3.5 h-3.5" />
                  <span>
                    {printMode === 'individual' ? 'Unduh PDF Rapor Siswa' : 'Unduh PDF Rekap'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={handleBrowserPrint}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#9CB8AE] dark:border-[#3A6173] text-xs sm:text-sm font-semibold text-[#172B36] dark:text-[#F1F6F4] hover:bg-[#D9E8E2]/60 dark:hover:bg-[#1F3845] whitespace-nowrap cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Cetak Langsung</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewOpen(false)}
                  aria-label="Tutup pratinjau cetak"
                  className="p-1.5 rounded-lg text-[#3C5D68] dark:text-[#96B5AF] hover:bg-[#D9E8E2]/60 dark:hover:bg-[#1F3845] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Paper Preview Canvas */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-[#D9E8E2]/60 dark:bg-[#0F1F28] print:bg-white print:p-0">
              {printMode === 'rekap' ? (
                <div className="bg-white text-[#0F172A] p-6 sm:p-8 rounded-lg border border-[#D4DBE5] shadow-sm max-w-5xl mx-auto font-serif print:border-none print:shadow-none print:p-0 print:max-w-none">
                  <ReportKopHeader schoolHeader={schoolHeader} />

                  <div className="text-center text-[15px] leading-snug mb-4">
                    <p>Rekapitulasi Nilai Ekstrakurikuler ({curriculumFormat})</p>
                    <p>
                      Tahun Ajaran {currentPeriod.year} &ndash; Semester {currentPeriod.semester}
                    </p>
                  </div>

                  <div className="overflow-x-auto print:overflow-visible">
                    <table className="w-full border-collapse text-[12px] border border-[#CBD5E1] font-serif">
                      <thead>
                        <tr className="bg-[#1E3A8A] text-white font-bold text-center">
                          <th className="border border-[#CBD5E1] py-2 px-2 text-center align-middle w-10">
                            No
                          </th>
                          <th className="border border-[#CBD5E1] py-2 px-2 text-center align-middle w-20">
                            NIS
                          </th>
                          <th className="border border-[#CBD5E1] py-2 px-2.5 text-center align-middle">
                            Nama Siswa
                          </th>
                          <th className="border border-[#CBD5E1] py-2 px-2 text-center align-middle w-20">
                            Kelas
                          </th>
                          <th className="border border-[#CBD5E1] py-2 px-2.5 text-center align-middle">
                            Ekstrakurikuler
                          </th>
                          <th className="border border-[#CBD5E1] py-2 px-2.5 text-center align-middle">
                            Presensi (H/S/I/A)
                          </th>
                          {curriculumFormat === 'Kurikulum 2013' && (
                            <th className="border border-[#CBD5E1] py-2 px-2 text-center align-middle w-14">
                              Nilai
                            </th>
                          )}
                          <th className="border border-[#CBD5E1] py-2 px-2.5 text-center align-middle">
                            Predikat
                          </th>
                          <th className="border border-[#CBD5E1] py-2 px-2.5 text-center align-middle">
                            Deskripsi Capaian
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {filtered.map((row, idx) => {
                          const indSummary = getRowIndicatorSummary(row);
                          return (
                            <tr
                              key={`${row.ekskulId}_${row.id}`}
                              className={`align-middle ${
                                idx % 2 === 1 ? 'bg-[#F8FAFC]' : 'bg-white'
                              }`}
                            >
                              <td className="border border-[#CBD5E1] py-2 px-2 text-center align-middle">
                                {idx + 1}
                              </td>
                              <td className="border border-[#CBD5E1] py-2 px-2 text-center align-middle">
                                {row.studentNis}
                              </td>
                              <td className="border border-[#CBD5E1] py-2 px-2.5 text-left align-middle">
                                {row.studentName}
                              </td>
                              <td className="border border-[#CBD5E1] py-2 px-2 text-center align-middle whitespace-nowrap">
                                {row.studentClass}
                              </td>
                              <td className="border border-[#CBD5E1] py-2 px-2.5 text-left align-middle">
                                <span>{row.ekskulName}</span>
                                {indSummary && (
                                  <span className="block text-[11px] text-[#334155] mt-0.5 leading-snug">
                                    ({indSummary})
                                  </span>
                                )}
                              </td>
                              <td className="border border-[#CBD5E1] py-2 px-2.5 text-left align-middle whitespace-nowrap">
                                H {row.attendanceCount}/{row.totalMeetings} | S {row.sickCount ?? 0} | I{' '}
                                {row.permissionCount ?? 0} | A {row.alphaCount ?? 0}
                              </td>
                              {curriculumFormat === 'Kurikulum 2013' && (
                                <td className="border border-[#CBD5E1] py-2 px-2 text-center align-middle">
                                  {row.finalScore > 0 ? row.finalScore.toFixed(1) : '-'}
                                </td>
                              )}
                              <td className="border border-[#CBD5E1] py-2 px-2.5 text-left align-middle whitespace-nowrap">
                                {curriculumFormat === 'Kurikulum Merdeka'
                                  ? getPredicateLabel(row.predicate)
                                  : `${row.predicate} (${getPredicateLabel(row.predicate)})`}
                              </td>
                              <td className="border border-[#CBD5E1] py-2 px-2.5 text-left align-middle leading-snug">
                                {row.description || '-'}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {isAllExtracurricularsRekap ? (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 pt-8 text-[13px] text-[#0F172A] text-center break-inside-avoid">
                      <div>
                        <p>Mengetahui,</p>
                        <p className="mb-14">Principal</p>
                        <p className="underline underline-offset-2">{schoolHeader.principalName}</p>
                        <p>{schoolHeader.principalNbm}</p>
                      </div>
                      <div>
                        <p>Supervisor,</p>
                        <p className="mb-14">National Curriculum Manager</p>
                        <p className="underline underline-offset-2">{resolvedSupervisorName}</p>
                        {formatOptionalNbm(resolvedSupervisorNip) && (
                          <p>{formatOptionalNbm(resolvedSupervisorNip)}</p>
                        )}
                      </div>
                      <div>
                        <p>Dicetak {todayFormatted}</p>
                        <p className="mb-14">Extracurricular Division</p>
                        <p className="underline underline-offset-2">{resolvedCoordinatorName}</p>
                        <p>{formatSignerNbm(resolvedCoordinatorNip)}</p>
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-8 pt-8 text-[13px] text-[#0F172A] text-center break-inside-avoid">
                      <div>
                        <p>Mengetahui,</p>
                        <p className="mb-14">Principal</p>
                        <p className="underline underline-offset-2">{schoolHeader.principalName}</p>
                        <p>{schoolHeader.principalNbm}</p>
                      </div>
                      <div>
                        <p>Dicetak {todayFormatted}</p>
                        <p className="mb-14">Koordinator / Pembina Ekstrakurikuler</p>
                        <p className="underline underline-offset-2">
                          {user.displayName || DEFAULT_SCHOOL_IDENTITY.defaultCoordinatorName}
                        </p>
                        <p>{formatSignerNbm(user.nip)}</p>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-5 max-w-[794px] mx-auto">
                  {groupedStudentsForPreview.map((st, pageIndex) => (
                    <div
                      key={st.studentId}
                      className={`bg-white text-black px-8 sm:px-11 py-8 sm:py-10 border-[1.5px] border-black shadow-sm font-serif print:shadow-none print:max-w-none print:px-9 print:py-8 ${
                        pageIndex > 0 ? 'print:break-before-page' : ''
                      }`}
                    >
                      {/* Centered Header Block */}
                      <div className="text-center text-black leading-snug">
                        <p className="font-bold uppercase text-[13px] sm:text-[14px] tracking-[0.02em]">
                          MUHAMMADIYAH BILINGUAL FULLDAY SCHOOL
                        </p>
                        <p className="font-bold uppercase text-[13px] sm:text-[14px] tracking-[0.02em] mt-0.5">
                          AL ADZKIYA PRIMARY SCHOOL
                        </p>
                        <p className="font-bold uppercase text-[16px] sm:text-[18px] tracking-[0.02em] mt-0.5">
                          STUDENT ACADEMIC REPORT
                        </p>

                        <img
                          src="/assets/aistudio/LOGO_ALADZKIYA_E-RAPOR_aadb6d05.png"
                          alt="Logo SD MBF Al Adzkiya"
                          className="w-24 h-24 sm:w-28 sm:h-28 mx-auto my-3.5 object-contain"
                        />

                        <p className="uppercase text-[13px] sm:text-[14px] tracking-[0.02em]">
                          NATIONAL CURRICULUM PROGRAM
                        </p>
                        <p className="font-bold uppercase text-[16px] sm:text-[18px] tracking-[0.02em] mt-0.5">
                          SPECIALIZATION EXTRACURRICULAR
                        </p>
                      </div>

                      {/* Centered Student Name */}
                      <div className="text-center mt-8 mb-6">
                        <p className="text-[13px] text-black">Nama :</p>
                        <p className="mt-1 text-[17px] sm:text-[19px] font-bold uppercase tracking-[0.02em] text-[#2B5B84]">
                          {st.studentName}
                        </p>
                      </div>

                      {/* 2-Column Student Identity Row */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-1 text-[12.5px] text-black mb-3.5">
                        <div className="space-y-1">
                          <div className="flex">
                            <span className="w-44 shrink-0">Student ID Number</span>
                            <span>: {st.studentNis || '-'}</span>
                          </div>
                          <div className="flex">
                            <span className="w-44 shrink-0">National Student ID Number</span>
                            <span>: {st.studentNisn || '-'}</span>
                          </div>
                        </div>
                        <div className="space-y-1">
                          <div className="flex">
                            <span className="w-32 shrink-0">Grade/ Semester</span>
                            <span>
                              : {st.studentClass || '-'}/ {currentPeriod.semester}
                            </span>
                          </div>
                          <div className="flex">
                            <span className="w-32 shrink-0">Academic year</span>
                            <span>: {currentPeriod.year}</span>
                          </div>
                        </div>
                      </div>

                      {/* 3-Column Assessment Table */}
                      <table className="w-full border-collapse border border-black text-[12.5px] text-black font-serif">
                        <thead>
                          <tr className="bg-white text-black font-bold text-center">
                            <th className="border border-black py-2 px-2.5 text-center align-middle w-[25%] uppercase">
                              EKSTRAKURIKULER
                            </th>
                            <th className="border border-black py-2 px-2.5 text-center align-middle w-[20%] uppercase">
                              PREDIKAT
                            </th>
                            <th className="border border-black py-2 px-2.5 text-center align-middle w-[55%] uppercase">
                              KETERANGAN
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {st.items.map((item) => {
                            const predicateText =
                              item.predicate === '-'
                                ? 'Belum Dinilai'
                                : getPredicateLabel(item.predicate);
                            return (
                              <tr key={`${item.ekskulId}_${item.id}`} className="bg-white align-top">
                                <td className="border border-black p-2.5 pb-12 text-left align-top">
                                  {item.ekskulName}
                                </td>
                                <td className="border border-black p-2.5 pb-12 text-left align-top whitespace-nowrap">
                                  {predicateText}
                                </td>
                                <td className="border border-black p-2.5 pb-12 text-left align-top leading-snug">
                                  {item.description || '-'}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>

                      {/* 2-Column Signature Block */}
                      <div className="grid grid-cols-2 gap-8 mt-9 text-[12.5px] text-black text-center break-inside-avoid">
                        <div>
                          <p className="invisible" aria-hidden="true">
                            {reportCity}, {reportDateFormatted}
                          </p>
                          <p className="mb-16">Principal</p>
                          <p className="font-bold underline underline-offset-2">
                            {schoolHeader.principalName}
                          </p>
                          <p>{schoolHeader.principalNbm}</p>
                        </div>
                        <div>
                          <p>
                            {reportCity}, {reportDateFormatted}
                          </p>
                          <p className="mb-16">National Curriculum Manager</p>
                          <p className="font-bold underline underline-offset-2">
                            {studentReportManagerName}
                          </p>
                          {studentReportManagerNbm && <p>{studentReportManagerNbm}</p>}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
        </>
      )}
    </div>
  );
};
