import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Award,
  BarChart3,
  BookOpenCheck,
  CheckCircle2,
  ClipboardCheck,
  Compass,
  Database,
  FileCheck2,
  Layers,
  PieChart as PieChartIcon,
  PlusCircle,
  Users,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { SchoolLogo } from '../components/SchoolLogo';
import { getSchoolHeaderSummary } from '../services/exportService';
import {
  AcademicPeriod,
  ActiveTab,
  EnrollmentAssessment,
  Extracurricular,
  KokurikulerAssessment,
  KokurikulerProject,
  KokurikulerScale,
  KokurikulerSubTab,
  SchoolSetting,
  Student,
  TeacherAssignment,
  UserProfile,
} from '../types/domain';
import { getPredicateLabel } from '../utils/grading';
import { getKokurikulerScaleLabel } from '../utils/kokurikuler';
import { canAccessTab, canWriteEkskulGrading } from '../utils/rbac';

interface DashboardViewProps {
  user: UserProfile;
  schoolSetting: SchoolSetting | null;
  activePeriod: AcademicPeriod;
  extracurriculars: Extracurricular[];
  students: Student[];
  enrollments: EnrollmentAssessment[];
  teacherAssignments: TeacherAssignment[];
  kokurikulerProjects?: KokurikulerProject[];
  kokurikulerAssessments?: KokurikulerAssessment[];
  isDark?: boolean;
  onNavigate: (tab: ActiveTab, kokurikulerSubTab?: KokurikulerSubTab) => void;
  onSeedSampleData: () => Promise<void>;
}

type ManagementFilter = 'all' | 'ekskul' | 'kokurikuler';
type RecapStatusFilter = 'Semua' | 'Terverifikasi' | 'Menunggu Review' | 'Draft';
type EkskulTableMode = 'recent' | 'clubs';
type EkskulChartMode = 'participation' | 'average';
type KokurikulerTableMode = 'recent' | 'projects';
type KokurikulerChartMode = 'projects' | 'phases';

interface DistributionSegment {
  key: string;
  label: string;
  count: number;
  color: string;
  pct: number;
}

function resolveEnrollmentReviewStatus(
  item: EnrollmentAssessment
): 'Terverifikasi' | 'Menunggu Review' | 'Draft' {
  if (item.status === 'Final') return 'Terverifikasi';
  if (item.finalScore > 0 || item.predicate !== '-') return 'Menunggu Review';
  return 'Draft';
}

function resolveKokurikulerReviewStatus(
  item: KokurikulerAssessment
): 'Terverifikasi' | 'Menunggu Review' | 'Draft' {
  if (item.status === 'Final') return 'Terverifikasi';
  if (item.overallPredicate !== '-') return 'Menunggu Review';
  return 'Draft';
}

function getReviewStatusTone(status: 'Terverifikasi' | 'Menunggu Review' | 'Draft'): string {
  if (status === 'Terverifikasi') {
    return 'bg-[#28C76F]/15 text-[#1A8A4B] dark:bg-[#28C76F]/20 dark:text-[#4CE08D]';
  }
  if (status === 'Menunggu Review') {
    return 'bg-[#FF9F43]/18 text-[#B85D00] dark:bg-[#FF9F43]/22 dark:text-[#FFB66B]';
  }
  return 'bg-[#7367F0]/14 text-[#5E52D6] dark:bg-[#7367F0]/24 dark:text-[#A9A1F7]';
}

function buildDonutArcs(segments: DistributionSegment[], totalCount: number) {
  if (totalCount === 0) return [];
  const radius = 54;
  const circumference = 2 * Math.PI * radius;
  let offsetAcc = 0;
  return segments
    .filter((seg) => seg.count > 0)
    .map((seg) => {
      const arcLen = (seg.count / totalCount) * circumference;
      const dashOffset = -offsetAcc;
      offsetAcc += arcLen;
      return {
        ...seg,
        radius,
        circumference,
        arcLen,
        dashOffset,
      };
    });
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  user,
  schoolSetting,
  activePeriod,
  extracurriculars,
  students,
  enrollments,
  teacherAssignments,
  kokurikulerProjects = [],
  kokurikulerAssessments = [],
  isDark = false,
  onNavigate,
  onSeedSampleData,
}) => {
  const [seeding, setSeeding] = useState(false);
  const [managementFilter, setManagementFilter] = useState<ManagementFilter>('all');

  // Management Ekstrakurikuler view controls
  const [ekskulChartMode, setEkskulChartMode] = useState<EkskulChartMode>('participation');
  const [ekskulTableMode, setEkskulTableMode] = useState<EkskulTableMode>('recent');
  const [ekskulStatusFilter, setEkskulStatusFilter] = useState<RecapStatusFilter>('Semua');

  // Management Kokurikuler view controls
  const [kokurikulerChartMode, setKokurikulerChartMode] =
    useState<KokurikulerChartMode>('projects');
  const [kokurikulerTableMode, setKokurikulerTableMode] =
    useState<KokurikulerTableMode>('recent');
  const [kokurikulerStatusFilter, setKokurikulerStatusFilter] =
    useState<RecapStatusFilter>('Semua');

  const canWriteEkskulGrades = canWriteEkskulGrading(user);
  const canWriteKokurikulerGrades = canAccessTab(user.role, 'academic', 'grading');

  // --- Shared School Context ---
  const activeStudentsCount = useMemo(
    () => students.filter((s) => s.status === 'Aktif').length || students.length,
    [students]
  );

  const myTeachingAssignments = useMemo(() => {
    return teacherAssignments.filter(
      (a) =>
        a.teacherUid === user.uid ||
        (a.teacherEmail && a.teacherEmail.toLowerCase() === user.email.toLowerCase())
    );
  }, [teacherAssignments, user.uid, user.email]);

  const myCoachedClubs = useMemo(() => {
    return extracurriculars.filter(
      (ek) =>
        ek.pembinaUid === user.uid ||
        ek.createdByUid === user.uid ||
        (ek.pembinaEmail && ek.pembinaEmail.toLowerCase() === user.email.toLowerCase())
    );
  }, [extracurriculars, user.uid, user.email]);

  const myUniqueClasses = useMemo(() => {
    return Array.from(new Set(myTeachingAssignments.map((a) => a.className))).sort((a, b) =>
      a.localeCompare(b, 'id')
    );
  }, [myTeachingAssignments]);

  // --- Management Ekstrakurikuler Data ---
  const periodEnrollments = useMemo(
    () => enrollments.filter((e) => e.periodId === activePeriod.id),
    [enrollments, activePeriod.id]
  );

  const ekskulPendingCount = useMemo(
    () => periodEnrollments.filter((e) => e.status !== 'Final').length,
    [periodEnrollments]
  );

  const ekskulFinalizedCount = useMemo(
    () => periodEnrollments.filter((e) => e.status === 'Final').length,
    [periodEnrollments]
  );

  const ekskulProgressPct = useMemo(() => {
    if (periodEnrollments.length === 0) return 0;
    return Math.round((ekskulFinalizedCount / periodEnrollments.length) * 100);
  }, [periodEnrollments.length, ekskulFinalizedCount]);

  const activeClubsCount = useMemo(
    () => extracurriculars.filter((e) => e.isActive).length,
    [extracurriculars]
  );

  const ekskulUniqueStudentsCount = useMemo(
    () => new Set(periodEnrollments.map((e) => e.studentId)).size,
    [periodEnrollments]
  );

  const clubMap = useMemo(() => {
    const map = new Map<string, Extracurricular>();
    for (const ek of extracurriculars) {
      map.set(ek.id, ek);
    }
    return map;
  }, [extracurriculars]);

  const clubBreakdown = useMemo(() => {
    return extracurriculars.map((ek) => {
      const members = periodEnrollments.filter((e) => e.ekskulId === ek.id);
      const finalized = members.filter((m) => m.status === 'Final').length;
      const rated = members.filter((m) => m.finalScore > 0);
      const avgScore =
        rated.length > 0
          ? Math.round((rated.reduce((s, m) => s + m.finalScore, 0) / rated.length) * 10) / 10
          : 0;
      const shortName = ek.name.length > 14 ? `${ek.name.slice(0, 13)}…` : ek.name;
      return {
        ekskul: ek,
        shortName,
        memberCount: members.length,
        finalized,
        avgScore,
      };
    });
  }, [extracurriculars, periodEnrollments]);

  const ekskulPredicateSegments = useMemo<DistributionSegment[]>(() => {
    const counts: Record<'A' | 'B' | 'C' | 'D' | '-', number> = {
      A: 0,
      B: 0,
      C: 0,
      D: 0,
      '-': 0,
    };
    for (const item of periodEnrollments) {
      counts[item.predicate] = (counts[item.predicate] || 0) + 1;
    }
    const total = Math.max(1, periodEnrollments.length);
    const defs: Array<{ key: 'A' | 'B' | 'C' | 'D' | '-'; label: string; color: string }> = [
      { key: 'A', label: 'Sangat Berkembang (A)', color: '#7367F0' },
      { key: 'B', label: 'Berkembang (B)', color: '#00BAD1' },
      { key: 'C', label: 'Cukup Berkembang (C)', color: '#FF9F43' },
      { key: 'D', label: 'Mulai Berkembang (D)', color: '#FF4C51' },
      { key: '-', label: 'Belum Dinilai', color: isDark ? '#535A7D' : '#D8D6DE' },
    ];
    return defs.map((def) => ({
      ...def,
      count: counts[def.key],
      pct: Math.round((counts[def.key] / total) * 100),
    }));
  }, [periodEnrollments, isDark]);

  const ekskulDonutArcs = useMemo(
    () => buildDonutArcs(ekskulPredicateSegments, periodEnrollments.length),
    [ekskulPredicateSegments, periodEnrollments.length]
  );

  const recentEkskulRows = useMemo(() => {
    const sorted = [...periodEnrollments].sort((a, b) => {
      const rank = (item: EnrollmentAssessment) => {
        const status = resolveEnrollmentReviewStatus(item);
        if (status === 'Menunggu Review') return 0;
        if (status === 'Terverifikasi') return 1;
        return 2;
      };
      const diff = rank(a) - rank(b);
      if (diff !== 0) return diff;
      return a.studentName.localeCompare(b.studentName, 'id');
    });

    return sorted
      .filter((row) => {
        if (ekskulStatusFilter === 'Semua') return true;
        return resolveEnrollmentReviewStatus(row) === ekskulStatusFilter;
      })
      .slice(0, 8);
  }, [periodEnrollments, ekskulStatusFilter]);

  // --- Management Kokurikuler Data ---
  const periodKokurikulerProjects = useMemo(() => {
    const inPeriod = kokurikulerProjects.filter((p) => p.periodId === activePeriod.id);
    return inPeriod.length > 0 ? inPeriod : kokurikulerProjects;
  }, [kokurikulerProjects, activePeriod.id]);

  const activeKokurikulerProjectsCount = useMemo(
    () => periodKokurikulerProjects.filter((p) => p.isActive).length,
    [periodKokurikulerProjects]
  );

  const periodKokurikulerAssessments = useMemo(
    () => kokurikulerAssessments.filter((a) => a.periodId === activePeriod.id),
    [kokurikulerAssessments, activePeriod.id]
  );

  const kokurikulerPendingCount = useMemo(
    () => periodKokurikulerAssessments.filter((a) => a.status !== 'Final').length,
    [periodKokurikulerAssessments]
  );

  const kokurikulerFinalizedCount = useMemo(
    () => periodKokurikulerAssessments.filter((a) => a.status === 'Final').length,
    [periodKokurikulerAssessments]
  );

  const kokurikulerProgressPct = useMemo(() => {
    if (periodKokurikulerAssessments.length === 0) return 0;
    return Math.round((kokurikulerFinalizedCount / periodKokurikulerAssessments.length) * 100);
  }, [periodKokurikulerAssessments.length, kokurikulerFinalizedCount]);

  const kokurikulerUniqueStudentsCount = useMemo(
    () => new Set(periodKokurikulerAssessments.map((a) => a.studentId)).size,
    [periodKokurikulerAssessments]
  );

  const projectMap = useMemo(() => {
    const map = new Map<string, KokurikulerProject>();
    for (const proj of kokurikulerProjects) {
      map.set(proj.id, proj);
    }
    return map;
  }, [kokurikulerProjects]);

  const projectBreakdown = useMemo(() => {
    return periodKokurikulerProjects.map((proj) => {
      const members = periodKokurikulerAssessments.filter((a) => a.projectId === proj.id);
      const finalized = members.filter((m) => m.status === 'Final').length;
      const sbCount = members.filter((m) => m.overallPredicate === 'SB').length;
      const bshCount = members.filter((m) => m.overallPredicate === 'BSH').length;
      const shortName = proj.title.length > 15 ? `${proj.title.slice(0, 14)}…` : proj.title;
      return {
        project: proj,
        shortName,
        participantCount: members.length,
        finalized,
        sbCount,
        bshCount,
      };
    });
  }, [periodKokurikulerProjects, periodKokurikulerAssessments]);

  const phaseBreakdown = useMemo(() => {
    const phases = ['Fase A', 'Fase B', 'Fase C'] as const;
    return phases.map((phase) => {
      const projectsInPhase = periodKokurikulerProjects.filter((p) => p.phase === phase);
      const members = periodKokurikulerAssessments.filter((a) => a.phase === phase);
      const finalized = members.filter((m) => m.status === 'Final').length;
      return {
        shortName: phase,
        projectCount: projectsInPhase.length,
        participantCount: members.length,
        finalized,
      };
    });
  }, [periodKokurikulerProjects, periodKokurikulerAssessments]);

  const kokurikulerChartData = useMemo(
    () =>
      (kokurikulerChartMode === 'projects' ? projectBreakdown : phaseBreakdown).map((row) => ({
        shortName: row.shortName,
        participantCount: row.participantCount,
        finalized: row.finalized,
      })),
    [kokurikulerChartMode, projectBreakdown, phaseBreakdown]
  );

  const kokurikulerScaleSegments = useMemo<DistributionSegment[]>(() => {
    const counts: Record<KokurikulerScale, number> = {
      SB: 0,
      BSH: 0,
      MB: 0,
      BB: 0,
      '-': 0,
    };
    for (const item of periodKokurikulerAssessments) {
      counts[item.overallPredicate] = (counts[item.overallPredicate] || 0) + 1;
    }
    const total = Math.max(1, periodKokurikulerAssessments.length);
    const defs: Array<{ key: KokurikulerScale; label: string; color: string }> = [
      { key: 'SB', label: 'Sangat Berkembang (SB)', color: '#7367F0' },
      { key: 'BSH', label: 'Berkembang Sesuai Harapan (BSH)', color: '#28C76F' },
      { key: 'MB', label: 'Mulai Berkembang (MB)', color: '#FF9F43' },
      { key: 'BB', label: 'Belum Berkembang (BB)', color: '#FF4C51' },
      { key: '-', label: 'Belum Dinilai', color: isDark ? '#535A7D' : '#D8D6DE' },
    ];
    return defs.map((def) => ({
      ...def,
      count: counts[def.key],
      pct: Math.round((counts[def.key] / total) * 100),
    }));
  }, [periodKokurikulerAssessments, isDark]);

  const kokurikulerDonutArcs = useMemo(
    () => buildDonutArcs(kokurikulerScaleSegments, periodKokurikulerAssessments.length),
    [kokurikulerScaleSegments, periodKokurikulerAssessments.length]
  );

  const recentKokurikulerRows = useMemo(() => {
    const sorted = [...periodKokurikulerAssessments].sort((a, b) => {
      const rank = (item: KokurikulerAssessment) => {
        const status = resolveKokurikulerReviewStatus(item);
        if (status === 'Menunggu Review') return 0;
        if (status === 'Terverifikasi') return 1;
        return 2;
      };
      const diff = rank(a) - rank(b);
      if (diff !== 0) return diff;
      return a.studentName.localeCompare(b.studentName, 'id');
    });

    return sorted
      .filter((row) => {
        if (kokurikulerStatusFilter === 'Semua') return true;
        return resolveKokurikulerReviewStatus(row) === kokurikulerStatusFilter;
      })
      .slice(0, 8);
  }, [periodKokurikulerAssessments, kokurikulerStatusFilter]);

  const handleSeed = async () => {
    setSeeding(true);
    try {
      await onSeedSampleData();
    } finally {
      setSeeding(false);
    }
  };

  const showSeedBanner =
    (user.role === 'super_admin' || user.role === 'admin') &&
    !schoolSetting?.seeded &&
    extracurriculars.length === 0 &&
    students.length === 0;

  const schoolHeader = getSchoolHeaderSummary(schoolSetting);

  // Theme-adaptive Recharts tokens (Vuexy Light / Dark)
  const chartGridColor = isDark ? '#434968' : '#E6E6EC';
  const chartAxisColor = isDark ? '#9699B5' : '#6D6B77';
  const chartTooltipBg = isDark ? '#2F3349' : '#FFFFFF';
  const chartTooltipBorder = isDark ? '#535A7D' : '#D8D6DE';
  const chartTooltipText = isDark ? '#E1DEF5' : '#2F2B3D';

  const showEkskulSection = managementFilter === 'all' || managementFilter === 'ekskul';
  const showKokurikulerSection = managementFilter === 'all' || managementFilter === 'kokurikuler';

  const totalPendingAll = ekskulPendingCount + kokurikulerPendingCount;
  const totalVerifiedAll = ekskulFinalizedCount + kokurikulerFinalizedCount;
  const totalProgramsActive = activeClubsCount + activeKokurikulerProjectsCount;

  return (
    <div className="space-y-6">
      {/* =================================================================== */}
      {/* VUEXY TOP ROW: WELCOME & PROGRESS OVERVIEW (8-COL) + SUMMARY (4-COL) */}
      {/* =================================================================== */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Left Card: Welcome + Dual Progress + Quick Actions + Filter */}
        <div className="lg:col-span-8 vuexy-card rounded-[12px] p-5 flex flex-col justify-between">
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-[#7367F0] dark:text-[#9E95F5]">
                  {schoolHeader.schoolName} · {activePeriod.name}
                </p>
                <h1 className="font-display font-bold text-xl text-[#2F2B3D] dark:text-[#E1DEF5] mt-1 leading-tight">
                  Selamat datang kembali, {user.displayName}
                </h1>
                <p className="text-sm text-[#6D6B77] dark:text-[#9699B5] mt-1 max-w-2xl leading-snug">
                  Pantau progres penilaian Ekstrakurikuler dan Kokurikuler pada semester aktif
                  secara real-time.
                </p>
              </div>
            </div>

            {/* Dual Management Progress Tracks (Flat soft tracks, single elevation) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="rounded-[10px] bg-[#F8F7FA] dark:bg-[#25293C] px-4 py-3 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#2F2B3D] dark:text-[#E1DEF5]">
                    Management Ekstrakurikuler
                  </span>
                  <span className="font-semibold text-[#7367F0] dark:text-[#9E95F5] tabular-nums">
                    {ekskulFinalizedCount}/{periodEnrollments.length} ({ekskulProgressPct}%)
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-[#E6E6EC] dark:bg-[#373B53] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#7367F0] transition-all duration-300"
                    style={{ width: `${ekskulProgressPct}%` }}
                  />
                </div>
              </div>

              <div className="rounded-[10px] bg-[#F8F7FA] dark:bg-[#25293C] px-4 py-3 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#2F2B3D] dark:text-[#E1DEF5]">
                    Management Kokurikuler
                  </span>
                  <span className="font-semibold text-[#B85D00] dark:text-[#FFB66B] tabular-nums">
                    {kokurikulerFinalizedCount}/{periodKokurikulerAssessments.length} (
                    {kokurikulerProgressPct}%)
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-[#E6E6EC] dark:bg-[#373B53] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#FF9F43] transition-all duration-300"
                    style={{ width: `${kokurikulerProgressPct}%` }}
                  />
                </div>
              </div>
            </div>

            {/* Quick Action CTAs */}
            <div className="flex flex-wrap items-center gap-2.5 pt-0.5">
              {canWriteEkskulGrades && (
                <button
                  type="button"
                  onClick={() => onNavigate('grading')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#7367F0] hover:bg-[#685DD8] text-white text-xs sm:text-sm font-semibold shadow-xs transition-colors whitespace-nowrap cursor-pointer"
                >
                  <PlusCircle className="w-4 h-4" />
                  <span>Input Nilai Ekskul</span>
                </button>
              )}
              {canWriteKokurikulerGrades && (
                <button
                  type="button"
                  onClick={() => onNavigate('academic', 'grading')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#FF9F43]/18 hover:bg-[#FF9F43]/28 text-[#B85D00] dark:bg-[#FF9F43]/22 dark:hover:bg-[#FF9F43]/32 dark:text-[#FFB66B] text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer"
                >
                  <BookOpenCheck className="w-4 h-4" />
                  <span>Input Nilai Kokurikuler</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => onNavigate('reports')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#D8D6DE] dark:border-[#434968] bg-white dark:bg-[#373B53]/50 hover:bg-[#F3F2F7] dark:hover:bg-[#373B53] text-[#2F2B3D] dark:text-[#E1DEF5] text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer"
              >
                <span>Rekap Ekskul</span>
                <ArrowRight className="w-3.5 h-3.5 text-[#7367F0] dark:text-[#9E95F5]" />
              </button>
            </div>
          </div>

          {/* Classification Switch Bar */}
          <div className="mt-5 pt-4 border-t border-[#E6E6EC] dark:border-[#434968] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#6D6B77] dark:text-[#9699B5]">
              <Layers className="w-4 h-4 text-[#7367F0] dark:text-[#9E95F5]" />
              <span>Klasifikasi Tampilan Dashboard</span>
            </div>
            <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#F3F2F7] dark:bg-[#25293C] self-start sm:self-auto">
              {(
                [
                  { id: 'all', label: 'Semua Manajemen' },
                  { id: 'ekskul', label: 'Management Ekstrakurikuler' },
                  { id: 'kokurikuler', label: 'Management Kokurikuler' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setManagementFilter(opt.id)}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    managementFilter === opt.id
                      ? 'bg-[#7367F0] text-white shadow-xs'
                      : 'text-[#6D6B77] dark:text-[#9699B5] hover:text-[#2F2B3D] dark:hover:text-[#E1DEF5]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Right Card: Vuexy Semester Summary */}
        <div className="lg:col-span-4 vuexy-card rounded-[12px] p-5 flex flex-col justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <SchoolLogo size="md" />
            <div className="min-w-0">
              <p className="text-xs font-medium text-[#6D6B77] dark:text-[#9699B5]">
                Status Semester Aktif
              </p>
              <p className="font-display text-base font-bold text-[#2F2B3D] dark:text-[#E1DEF5] truncate tabular-nums">
                {activePeriod.year} · {activePeriod.semester}
              </p>
              <span
                className={`inline-flex items-center mt-1 px-2 py-0.5 rounded-md text-[11px] font-semibold tabular-nums ${
                  totalPendingAll > 0
                    ? 'bg-[#FF9F43]/16 text-[#B85D00] dark:bg-[#FF9F43]/22 dark:text-[#FFB66B]'
                    : 'bg-[#28C76F]/15 text-[#1A8A4B] dark:bg-[#28C76F]/20 dark:text-[#4CE08D]'
                }`}
              >
                {totalPendingAll > 0
                  ? `${totalPendingAll} Menunggu Finalisasi`
                  : 'Semua Terverifikasi'}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-[10px] bg-[#F8F7FA] dark:bg-[#25293C] px-3 py-2.5">
              <p className="text-[11px] font-medium text-[#6D6B77] dark:text-[#9699B5]">
                Peserta Aktif
              </p>
              <p className="font-display text-lg font-bold text-[#2F2B3D] dark:text-[#E1DEF5] mt-0.5 tabular-nums">
                {activeStudentsCount}
              </p>
            </div>
            <div className="rounded-[10px] bg-[#F8F7FA] dark:bg-[#25293C] px-3 py-2.5">
              <p className="text-[11px] font-medium text-[#6D6B77] dark:text-[#9699B5]">
                {myCoachedClubs.length > 0
                  ? 'Ekskul Binaan'
                  : myUniqueClasses.length > 0
                  ? 'Kelas Diampu'
                  : 'Program Aktif'}
              </p>
              <p className="font-display text-lg font-bold text-[#7367F0] dark:text-[#9E95F5] mt-0.5 tabular-nums">
                {myCoachedClubs.length > 0
                  ? myCoachedClubs.length
                  : myUniqueClasses.length > 0
                  ? myUniqueClasses.length
                  : totalProgramsActive}
              </p>
            </div>
            <div className="rounded-[10px] bg-[#F8F7FA] dark:bg-[#25293C] px-3 py-2.5">
              <p className="text-[11px] font-medium text-[#6D6B77] dark:text-[#9699B5]">
                Terverifikasi
              </p>
              <p className="font-display text-lg font-bold text-[#1A8A4B] dark:text-[#4CE08D] mt-0.5 tabular-nums">
                {totalVerifiedAll}
              </p>
            </div>
            <div className="rounded-[10px] bg-[#F8F7FA] dark:bg-[#25293C] px-3 py-2.5">
              <p className="text-[11px] font-medium text-[#6D6B77] dark:text-[#9699B5]">
                Menunggu Review
              </p>
              <p className="font-display text-lg font-bold text-[#B85D00] dark:text-[#FFB66B] mt-0.5 tabular-nums">
                {totalPendingAll}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Admin First-Time Seed Banner */}
      {showSeedBanner && (
        <div className="vuexy-card rounded-[12px] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5">
          <div>
            <h2 className="font-display font-semibold text-base text-[#2F2B3D] dark:text-[#E1DEF5]">
              Inisialisasi Data Awal Sekolah
            </h2>
            <p className="text-sm text-[#6D6B77] dark:text-[#9699B5] mt-0.5">
              Basis data masih kosong. Muat contoh data sekolah lengkap untuk langsung mencoba
              penilaian Ekstrakurikuler dan Kokurikuler.
            </p>
          </div>
          <button
            type="button"
            onClick={handleSeed}
            disabled={seeding}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-[#7367F0] hover:bg-[#685DD8] text-white disabled:opacity-60 text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer"
          >
            <Database className="w-4 h-4" />
            <span>{seeding ? 'Memuat Data...' : 'Muat Data Contoh Sekolah'}</span>
          </button>
        </div>
      )}

      {/* =================================================================== */}
      {/* BAGIAN 1: MANAGEMENT EKSTRAKURIKULER                                */}
      {/* =================================================================== */}
      {showEkskulSection && (
        <section aria-labelledby="section-ekskul-heading" className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 px-0.5">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-[10px] bg-[#7367F0]/12 dark:bg-[#7367F0]/22 text-[#7367F0] dark:text-[#9E95F5] flex items-center justify-center shrink-0">
                <Award className="w-4 h-4" />
              </div>
              <div>
                <h2
                  id="section-ekskul-heading"
                  className="font-display font-semibold text-base text-[#2F2B3D] dark:text-[#E1DEF5] leading-tight"
                >
                  Management Ekstrakurikuler
                </h2>
                <p className="text-xs text-[#6D6B77] dark:text-[#9699B5]">
                  Unit kegiatan pilihan, keaktifan presensi, dan capaian predikat ({activeClubsCount}{' '}
                  unit aktif · {periodEnrollments.length} keanggotaan).
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onNavigate('extracurriculars')}
                className="px-3 py-1.5 rounded-lg border border-[#D8D6DE] dark:border-[#434968] bg-white dark:bg-[#2F3349] hover:bg-[#F3F2F7] dark:hover:bg-[#373B53] text-xs font-semibold text-[#2F2B3D] dark:text-[#E1DEF5] transition-colors cursor-pointer whitespace-nowrap"
              >
                Daftar Ekskul
              </button>
              {canWriteEkskulGrades && (
                <button
                  type="button"
                  onClick={() => onNavigate('grading')}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#7367F0]/12 hover:bg-[#7367F0]/20 dark:bg-[#7367F0]/22 dark:hover:bg-[#7367F0]/32 text-xs font-semibold text-[#7367F0] dark:text-[#9E95F5] transition-colors cursor-pointer whitespace-nowrap"
                >
                  <span>Input Nilai Ekskul</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={() => onNavigate('reports')}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#7367F0] hover:bg-[#685DD8] text-xs font-semibold text-white transition-colors cursor-pointer whitespace-nowrap"
              >
                <span>Rekap & Rapor</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {ekskulPendingCount > 0 && canWriteEkskulGrades && (
            <div className="vuexy-card rounded-[12px] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-[#FF9F43]/45 dark:border-[#FF9F43]/40">
              <div className="flex items-start sm:items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-[#FF9F43]/16 text-[#B85D00] dark:bg-[#FF9F43]/22 dark:text-[#FFB66B] flex items-center justify-center shrink-0">
                  <AlertCircle className="w-4 h-4" />
                </div>
                <p className="text-xs sm:text-sm font-medium text-[#2F2B3D] dark:text-[#CFCBE4]">
                  <span className="font-semibold tabular-nums">
                    {ekskulPendingCount} penilaian ekstrakurikuler
                  </span>{' '}
                  masih berstatus draf atau menunggu review pembina.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('grading')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#FF9F43]/18 hover:bg-[#FF9F43]/28 text-[#B85D00] dark:bg-[#FF9F43]/22 dark:text-[#FFB66B] text-xs font-semibold whitespace-nowrap self-start sm:self-center cursor-pointer"
              >
                <span>Selesaikan Sekarang</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Ekskul 4 Vuexy KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <div className="vuexy-card rounded-[12px] p-4 flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-medium text-[#6D6B77] dark:text-[#9699B5]">
                  Total Ekskul Aktif
                </p>
                <p className="font-display font-bold text-2xl text-[#2F2B3D] dark:text-[#E1DEF5] mt-1 tabular-nums">
                  {activeClubsCount}
                </p>
                <p className="text-xs font-medium text-[#7367F0] dark:text-[#9E95F5] mt-1.5 tabular-nums">
                  {extracurriculars.length} unit terdaftar
                </p>
              </div>
              <div className="w-10 h-10 rounded-[10px] bg-[#7367F0]/12 dark:bg-[#7367F0]/22 text-[#7367F0] dark:text-[#9E95F5] flex items-center justify-center shrink-0">
                <Award className="w-5 h-5" />
              </div>
            </div>

            <div className="vuexy-card rounded-[12px] p-4 flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-medium text-[#6D6B77] dark:text-[#9699B5]">
                  Peserta Ekskul
                </p>
                <p className="font-display font-bold text-2xl text-[#2F2B3D] dark:text-[#E1DEF5] mt-1 tabular-nums">
                  {ekskulUniqueStudentsCount}
                </p>
                <p className="text-xs font-medium text-[#00899B] dark:text-[#33D0E4] mt-1.5 tabular-nums">
                  {periodEnrollments.length} keanggotaan ekskul
                </p>
              </div>
              <div className="w-10 h-10 rounded-[10px] bg-[#00BAD1]/12 dark:bg-[#00BAD1]/20 text-[#00899B] dark:text-[#33D0E4] flex items-center justify-center shrink-0">
                <Users className="w-5 h-5" />
              </div>
            </div>

            <div className="vuexy-card rounded-[12px] p-4 flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-medium text-[#6D6B77] dark:text-[#9699B5]">
                  Progres Penilaian Ekskul
                </p>
                <p className="font-display font-bold text-2xl text-[#2F2B3D] dark:text-[#E1DEF5] mt-1 tabular-nums">
                  {ekskulProgressPct}%
                </p>
                <p className="text-xs font-medium text-[#1A8A4B] dark:text-[#4CE08D] mt-1.5 tabular-nums">
                  {ekskulFinalizedCount} dari {periodEnrollments.length} terverifikasi
                </p>
              </div>
              <div className="w-10 h-10 rounded-[10px] bg-[#28C76F]/14 dark:bg-[#28C76F]/20 text-[#1A8A4B] dark:text-[#4CE08D] flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-5 h-5" />
              </div>
            </div>

            <div className="vuexy-card rounded-[12px] p-4 flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-medium text-[#6D6B77] dark:text-[#9699B5]">
                  Rapor Ekskul Siap Cetak
                </p>
                <p className="font-display font-bold text-2xl text-[#2F2B3D] dark:text-[#E1DEF5] mt-1 tabular-nums">
                  {ekskulFinalizedCount}
                </p>
                <p className="text-xs font-medium text-[#B85D00] dark:text-[#FFB66B] mt-1.5 tabular-nums">
                  {ekskulPendingCount} menunggu review/draf
                </p>
              </div>
              <div className="w-10 h-10 rounded-[10px] bg-[#FF9F43]/15 dark:bg-[#FF9F43]/22 text-[#B85D00] dark:text-[#FFB66B] flex items-center justify-center shrink-0">
                <FileCheck2 className="w-5 h-5" />
              </div>
            </div>
          </div>

          {/* Ekskul Charts Row */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
            <div className="lg:col-span-7 vuexy-card rounded-[12px] p-5 min-w-0 flex flex-col justify-between">
              <div>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 mb-1">
                  <div className="flex items-center gap-2">
                    <BarChart3 className="w-4 h-4 text-[#7367F0] dark:text-[#9E95F5]" />
                    <h3 className="font-display font-semibold text-base text-[#2F2B3D] dark:text-[#E1DEF5]">
                      Keaktifan & Penyelesaian Nilai Ekskul
                    </h3>
                  </div>

                  <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#F3F2F7] dark:bg-[#25293C] self-start sm:self-auto">
                    <button
                      type="button"
                      onClick={() => setEkskulChartMode('participation')}
                      className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                        ekskulChartMode === 'participation'
                          ? 'bg-[#7367F0] text-white shadow-xs'
                          : 'text-[#6D6B77] dark:text-[#9699B5] hover:text-[#2F2B3D] dark:hover:text-[#E1DEF5]'
                      }`}
                    >
                      Peserta & Finalisasi
                    </button>
                    <button
                      type="button"
                      onClick={() => setEkskulChartMode('average')}
                      className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                        ekskulChartMode === 'average'
                          ? 'bg-[#7367F0] text-white shadow-xs'
                          : 'text-[#6D6B77] dark:text-[#9699B5] hover:text-[#2F2B3D] dark:hover:text-[#E1DEF5]'
                      }`}
                    >
                      Rata-Rata Nilai
                    </button>
                  </div>
                </div>
                <p className="text-xs text-[#6D6B77] dark:text-[#9699B5] mb-4">
                  {ekskulChartMode === 'participation'
                    ? 'Perbandingan jumlah peserta terdaftar dan nilai yang sudah terverifikasi tiap unit ekskul.'
                    : 'Capaian skor rata-rata peserta pada masing-masing unit ekstrakurikuler.'}
                </p>

                {clubBreakdown.length === 0 ? (
                  <div className="h-[245px] flex flex-col items-center justify-center text-center">
                    <p className="text-sm text-[#6D6B77] dark:text-[#9699B5] mb-3">
                      Belum ada unit ekstrakurikuler untuk ditampilkan pada grafik.
                    </p>
                    <button
                      type="button"
                      onClick={() => onNavigate('extracurriculars')}
                      className="px-4 py-2 rounded-lg bg-[#7367F0] hover:bg-[#685DD8] text-white text-xs font-semibold cursor-pointer"
                    >
                      Tambah Ekstrakurikuler
                    </button>
                  </div>
                ) : (
                  <div className="w-full h-[250px] min-w-0">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={clubBreakdown}
                        margin={{ top: 8, right: 10, left: -16, bottom: 4 }}
                        barGap={6}
                      >
                        <CartesianGrid
                          strokeDasharray="3 3"
                          vertical={false}
                          stroke={chartGridColor}
                        />
                        <XAxis
                          dataKey="shortName"
                          tick={{ fontSize: 12, fill: chartAxisColor }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <YAxis
                          allowDecimals={false}
                          tick={{ fontSize: 12, fill: chartAxisColor }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <Tooltip
                          cursor={{
                            fill: isDark
                              ? 'rgba(115, 103, 240, 0.14)'
                              : 'rgba(115, 103, 240, 0.08)',
                          }}
                          contentStyle={{
                            backgroundColor: chartTooltipBg,
                            borderColor: chartTooltipBorder,
                            borderRadius: '10px',
                            fontSize: '12px',
                            color: chartTooltipText,
                            boxShadow: '0 6px 18px rgba(47, 43, 61, 0.14)',
                          }}
                        />
                        <Legend
                          wrapperStyle={{
                            fontSize: '12px',
                            paddingTop: '8px',
                            color: chartAxisColor,
                          }}
                          iconType="circle"
                          iconSize={8}
                        />
                        {ekskulChartMode === 'participation' ? (
                          <>
                            <Bar
                              dataKey="memberCount"
                              name="Total Peserta"
                              fill="#7367F0"
                              radius={[6, 6, 0, 0]}
                              maxBarSize={26}
                            />
                            <Bar
                              dataKey="finalized"
                              name="Terverifikasi"
                              fill="#28C76F"
                              radius={[6, 6, 0, 0]}
                              maxBarSize={26}
                            />
                          </>
                        ) : (
                          <Bar
                            dataKey="avgScore"
                            name="Rata-Rata Nilai"
                            fill="#7367F0"
                            radius={[6, 6, 0, 0]}
                            maxBarSize={32}
                          />
                        )}
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>
            </div>

            {/* Ekskul Predicate Donut */}
            <div className="lg:col-span-5 vuexy-card rounded-[12px] p-5 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <div className="flex items-center gap-2">
                    <PieChartIcon className="w-4 h-4 text-[#7367F0] dark:text-[#9E95F5]" />
                    <h3 className="font-display font-semibold text-base text-[#2F2B3D] dark:text-[#E1DEF5]">
                      Distribusi Predikat Ekskul
                    </h3>
                  </div>
                  <span className="text-xs font-medium text-[#6D6B77] dark:text-[#9699B5] tabular-nums">
                    {periodEnrollments.length} peserta
                  </span>
                </div>
                <p className="text-xs text-[#6D6B77] dark:text-[#9699B5] mb-4">
                  Sebaran predikat nilai akhir ekstrakurikuler (A–D) semester aktif.
                </p>

                <div className="flex flex-col sm:flex-row lg:flex-col xl:flex-row items-center gap-4">
                  <div className="relative w-[134px] h-[134px] shrink-0">
                    <svg viewBox="0 0 140 140" className="w-full h-full -rotate-90">
                      <circle
                        cx="70"
                        cy="70"
                        r="54"
                        fill="none"
                        stroke={isDark ? '#373B53' : '#EFEFF4'}
                        strokeWidth="16"
                      />
                      {ekskulDonutArcs.map((seg) => (
                        <circle
                          key={seg.key}
                          cx="70"
                          cy="70"
                          r={seg.radius}
                          fill="none"
                          stroke={seg.color}
                          strokeWidth="16"
                          strokeDasharray={`${seg.arcLen} ${seg.circumference}`}
                          strokeDashoffset={seg.dashOffset}
                          strokeLinecap="butt"
                        />
                      ))}
                    </svg>
                    <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                      <span className="font-display font-bold text-xl text-[#2F2B3D] dark:text-[#E1DEF5] tabular-nums leading-none">
                        {periodEnrollments.length}
                      </span>
                      <span className="text-xs font-medium text-[#6D6B77] dark:text-[#9699B5] mt-1">
                        Penilaian
                      </span>
                    </div>
                  </div>

                  <div className="flex-1 w-full space-y-2.5">
                    {ekskulPredicateSegments.map((seg) => (
                      <div key={seg.key} className="flex items-center justify-between text-xs gap-2">
                        <span className="inline-flex items-center gap-2 font-medium text-[#444050] dark:text-[#CFCBE4] min-w-0">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: seg.color }}
                          />
                          <span className="truncate">{seg.label}</span>
                        </span>
                        <span className="tabular-nums font-semibold text-[#2F2B3D] dark:text-[#E1DEF5] shrink-0">
                          {seg.count}{' '}
                          <span className="font-normal text-[#6D6B77] dark:text-[#9699B5]">
                            ({seg.pct}%)
                          </span>
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="mt-4 pt-3.5 border-t border-[#E6E6EC] dark:border-[#434968] flex items-center justify-between gap-2">
                <span className="text-xs text-[#6D6B77] dark:text-[#9699B5]">
                  Skala predikat: A, B, C, D
                </span>
                <button
                  type="button"
                  onClick={() => onNavigate(canWriteEkskulGrades ? 'grading' : 'reports')}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#7367F0] hover:text-[#685DD8] dark:text-[#9E95F5] cursor-pointer"
                >
                  <span>{canWriteEkskulGrades ? 'Input & Finalisasi Nilai' : 'Lihat Rapor'}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>

          {/* Ekskul Recap Table */}
          <div className="vuexy-card rounded-[12px] overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-[#E6E6EC] dark:border-[#434968] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <h3 className="font-display font-semibold text-base text-[#2F2B3D] dark:text-[#E1DEF5]">
                  {ekskulTableMode === 'recent'
                    ? 'Rekap Penilaian Ekstrakurikuler Terbaru'
                    : 'Progres Penilaian per Unit Ekstrakurikuler'}
                </h3>
                <p className="text-xs text-[#6D6B77] dark:text-[#9699B5] mt-0.5">
                  {ekskulTableMode === 'recent'
                    ? 'Status penilaian siswa ekskul berdasarkan pembina, nilai akhir, predikat, dan verifikasi.'
                    : 'Rekap jumlah anggota, skor rata-rata, dan finalisasi tiap unit ekstrakurikuler.'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {ekskulTableMode === 'recent' && (
                  <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#F3F2F7] dark:bg-[#25293C]">
                    {(['Semua', 'Terverifikasi', 'Menunggu Review', 'Draft'] as const).map(
                      (status) => (
                        <button
                          key={status}
                          type="button"
                          onClick={() => setEkskulStatusFilter(status)}
                          className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                            ekskulStatusFilter === status
                              ? 'bg-white dark:bg-[#2F3349] text-[#7367F0] dark:text-[#9E95F5] shadow-xs'
                              : 'text-[#6D6B77] dark:text-[#9699B5] hover:text-[#2F2B3D] dark:hover:text-[#E1DEF5]'
                          }`}
                        >
                          {status}
                        </button>
                      )
                    )}
                  </div>
                )}

                <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#F3F2F7] dark:bg-[#25293C]">
                  <button
                    type="button"
                    onClick={() => setEkskulTableMode('recent')}
                    className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      ekskulTableMode === 'recent'
                        ? 'bg-[#7367F0] text-white shadow-xs'
                        : 'text-[#6D6B77] dark:text-[#9699B5] hover:text-[#2F2B3D] dark:hover:text-[#E1DEF5]'
                    }`}
                  >
                    Aktivitas Siswa
                  </button>
                  <button
                    type="button"
                    onClick={() => setEkskulTableMode('clubs')}
                    className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      ekskulTableMode === 'clubs'
                        ? 'bg-[#7367F0] text-white shadow-xs'
                        : 'text-[#6D6B77] dark:text-[#9699B5] hover:text-[#2F2B3D] dark:hover:text-[#E1DEF5]'
                    }`}
                  >
                    Per Ekskul
                  </button>
                </div>
              </div>
            </div>

            {ekskulTableMode === 'recent' ? (
              recentEkskulRows.length === 0 ? (
                <div className="py-10 px-4 text-center">
                  <p className="text-sm text-[#6D6B77] dark:text-[#9699B5] mb-3">
                    {periodEnrollments.length === 0
                      ? 'Belum ada data penilaian ekstrakurikuler pada semester aktif.'
                      : `Tidak ada data penilaian ekskul dengan status "${ekskulStatusFilter}".`}
                  </p>
                  {canWriteEkskulGrades && (
                    <button
                      type="button"
                      onClick={() => onNavigate('grading')}
                      className="px-4 py-2 rounded-lg bg-[#7367F0] hover:bg-[#685DD8] text-white text-xs font-semibold cursor-pointer"
                    >
                      Buka Input Nilai Ekskul
                    </button>
                  )}
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-[#F8F7FA] dark:bg-[#25293C] border-b border-[#E6E6EC] dark:border-[#434968] text-[11px] font-semibold uppercase tracking-wider text-[#6D6B77] dark:text-[#9699B5]">
                        <th className="py-2.5 px-4">Nama Siswa</th>
                        <th className="py-2.5 px-3">Kelas</th>
                        <th className="py-2.5 px-3">Ekstrakurikuler</th>
                        <th className="py-2.5 px-3">Pembina</th>
                        <th className="py-2.5 px-3 text-right">Predikat / Nilai</th>
                        <th className="py-2.5 px-4 text-right">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E6E6EC] dark:divide-[#434968] text-sm leading-snug">
                      {recentEkskulRows.map((row) => {
                        const club = clubMap.get(row.ekskulId);
                        const reviewStatus = resolveEnrollmentReviewStatus(row);
                        return (
                          <tr
                            key={`${row.ekskulId}_${row.id}`}
                            className="hover:bg-[#F8F7FA] dark:hover:bg-[#373B53]/65 transition-colors"
                          >
                            <td className="py-2.5 px-4">
                              <p className="font-semibold text-[#2F2B3D] dark:text-[#E1DEF5]">
                                {row.studentName}
                              </p>
                              <p className="text-xs text-[#6D6B77] dark:text-[#9699B5] tabular-nums">
                                NIS {row.studentNis}
                              </p>
                            </td>
                            <td className="py-2.5 px-3 text-[#444050] dark:text-[#CFCBE4] whitespace-nowrap">
                              {row.studentClass || '-'}
                            </td>
                            <td className="py-2.5 px-3 font-medium text-[#2F2B3D] dark:text-[#E1DEF5]">
                              {row.ekskulName}
                            </td>
                            <td className="py-2.5 px-3 text-[#6D6B77] dark:text-[#9699B5]">
                              {club?.pembinaName || '-'}
                            </td>
                            <td className="py-2.5 px-3 text-right tabular-nums whitespace-nowrap">
                              <span className="font-bold text-[#2F2B3D] dark:text-[#E1DEF5]">
                                {row.finalScore > 0 ? `${row.finalScore.toFixed(1)}` : '-'}
                              </span>{' '}
                              <span className="text-xs text-[#6D6B77] dark:text-[#9699B5]">
                                (
                                {row.predicate !== '-'
                                  ? `${row.predicate} · ${getPredicateLabel(row.predicate)}`
                                  : 'Belum dinilai'}
                                )
                              </span>
                            </td>
                            <td className="py-2.5 px-4 text-right whitespace-nowrap">
                              <span
                                className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-semibold ${getReviewStatusTone(
                                  reviewStatus
                                )}`}
                              >
                                {reviewStatus}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )
            ) : clubBreakdown.length === 0 ? (
              <div className="py-8 px-4 text-center">
                <p className="text-sm text-[#6D6B77] dark:text-[#9699B5] mb-3">
                  Belum ada unit ekstrakurikuler yang terdaftar.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('extracurriculars')}
                  className="px-4 py-2 rounded-lg bg-[#7367F0] hover:bg-[#685DD8] text-white text-xs font-semibold cursor-pointer"
                >
                  Tambah Ekstrakurikuler
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[#F8F7FA] dark:bg-[#25293C] border-b border-[#E6E6EC] dark:border-[#434968] text-[11px] font-semibold uppercase tracking-wider text-[#6D6B77] dark:text-[#9699B5]">
                      <th className="py-2.5 px-4">Ekstrakurikuler</th>
                      <th className="py-2.5 px-3">Pembina</th>
                      <th className="py-2.5 px-3 text-right">Anggota</th>
                      <th className="py-2.5 px-3 text-right">Rata-Rata</th>
                      <th className="py-2.5 px-4 text-right">Finalisasi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E6E6EC] dark:divide-[#434968] text-sm leading-snug">
                    {clubBreakdown.map((item) => (
                      <tr
                        key={item.ekskul.id}
                        className="hover:bg-[#F8F7FA] dark:hover:bg-[#373B53]/65 transition-colors"
                      >
                        <td className="py-2.5 px-4">
                          <p className="font-semibold text-[#2F2B3D] dark:text-[#E1DEF5]">
                            {item.ekskul.name}
                          </p>
                          <p className="text-xs text-[#6D6B77] dark:text-[#9699B5]">
                            {item.ekskul.category} · {item.ekskul.schedule}
                          </p>
                        </td>
                        <td className="py-2.5 px-3 text-[#444050] dark:text-[#CFCBE4]">
                          {item.ekskul.pembinaName}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums text-[#2F2B3D] dark:text-[#E1DEF5]">
                          {item.memberCount}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums font-semibold text-[#2F2B3D] dark:text-[#E1DEF5]">
                          {item.avgScore > 0 ? item.avgScore.toFixed(1) : '-'}
                        </td>
                        <td className="py-2.5 px-4 text-right tabular-nums">
                          <span
                            className={
                              item.memberCount > 0 && item.finalized === item.memberCount
                                ? 'text-[#1A8A4B] dark:text-[#4CE08D] font-semibold'
                                : item.memberCount > 0 && item.finalized < item.memberCount
                                ? 'text-[#B85D00] dark:text-[#FFB66B] font-semibold'
                                : 'text-[#6D6B77] dark:text-[#9699B5]'
                            }
                          >
                            {item.finalized}/{item.memberCount}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      )}

      {/* =================================================================== */}
      {/* BAGIAN 2: MANAGEMENT KOKURIKULER                                    */}
      {/* =================================================================== */}
      {showKokurikulerSection && (
        <section aria-labelledby="section-kokurikuler-heading" className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 px-0.5 pt-1">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-[10px] bg-[#FF9F43]/16 dark:bg-[#FF9F43]/22 text-[#B85D00] dark:text-[#FFB66B] flex items-center justify-center shrink-0">
                <BookOpenCheck className="w-4 h-4" />
              </div>
              <div>
                <h2
                  id="section-kokurikuler-heading"
                  className="font-display font-semibold text-base text-[#2F2B3D] dark:text-[#E1DEF5] leading-tight"
                >
                  Management Kokurikuler
                </h2>
                <p className="text-xs text-[#6D6B77] dark:text-[#9699B5]">
                  Kegiatan kokurikuler berbasis fase e-Rapor, dimensi profil lulusan, dan capaian
                  SB/BSH/MB/BB ({activeKokurikulerProjectsCount} kegiatan aktif ·{' '}
                  {periodKokurikulerAssessments.length} penilaian).
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onNavigate('academic', 'projects')}
                className="px-3 py-1.5 rounded-lg border border-[#D8D6DE] dark:border-[#434968] bg-white dark:bg-[#2F3349] hover:bg-[#F3F2F7] dark:hover:bg-[#373B53] text-xs font-semibold text-[#2F2B3D] dark:text-[#E1DEF5] transition-colors cursor-pointer whitespace-nowrap"
              >
                Kegiatan & Target
              </button>
              {canWriteKokurikulerGrades && (
                <button
                  type="button"
                  onClick={() => onNavigate('academic', 'grading')}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#FF9F43]/16 hover:bg-[#FF9F43]/26 dark:bg-[#FF9F43]/22 dark:hover:bg-[#FF9F43]/32 text-xs font-semibold text-[#B85D00] dark:text-[#FFB66B] transition-colors cursor-pointer whitespace-nowrap"
                >
                  <span>Input Nilai Kokurikuler</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={() => onNavigate('academic', 'reports')}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#7367F0] hover:bg-[#685DD8] text-xs font-semibold text-white transition-colors cursor-pointer whitespace-nowrap"
              >
                <span>Rekap & Rapor</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {kokurikulerPendingCount > 0 && canWriteKokurikulerGrades && (
            <div className="vuexy-card rounded-[12px] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-[#FF9F43]/45 dark:border-[#FF9F43]/40">
              <div className="flex items-start sm:items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-[#FF9F43]/16 text-[#B85D00] dark:bg-[#FF9F43]/22 dark:text-[#FFB66B] flex items-center justify-center shrink-0">
                  <AlertCircle className="w-4 h-4" />
                </div>
                <p className="text-xs sm:text-sm font-medium text-[#2F2B3D] dark:text-[#CFCBE4]">
                  <span className="font-semibold tabular-nums">
                    {kokurikulerPendingCount} penilaian kokurikuler
                  </span>{' '}
                  menunggu penyelesaian capaian dimensi atau finalisasi rapor kokurikuler.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('academic', 'grading')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#FF9F43]/18 hover:bg-[#FF9F43]/28 text-[#B85D00] dark:bg-[#FF9F43]/22 dark:text-[#FFB66B] text-xs font-semibold whitespace-nowrap self-start sm:self-center cursor-pointer"
              >
                <span>Lengkapi Capaian</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Kokurikuler 4 Vuexy KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <div className="vuexy-card rounded-[12px] p-4 flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-medium text-[#6D6B77] dark:text-[#9699B5]">
                  Kegiatan Kokurikuler Aktif
                </p>
                <p className="font-display font-bold text-2xl text-[#2F2B3D] dark:text-[#E1DEF5] mt-1 tabular-nums">
                  {activeKokurikulerProjectsCount}
                </p>
                <p className="text-xs font-medium text-[#B85D00] dark:text-[#FFB66B] mt-1.5 tabular-nums">
                  {periodKokurikulerProjects.length} kegiatan terdaftar
                </p>
              </div>
              <div className="w-10 h-10 rounded-[10px] bg-[#FF9F43]/16 dark:bg-[#FF9F43]/22 text-[#B85D00] dark:text-[#FFB66B] flex items-center justify-center shrink-0">
                <Compass className="w-5 h-5" />
              </div>
            </div>

            <div className="vuexy-card rounded-[12px] p-4 flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-medium text-[#6D6B77] dark:text-[#9699B5]">
                  Peserta Kokurikuler
                </p>
                <p className="font-display font-bold text-2xl text-[#2F2B3D] dark:text-[#E1DEF5] mt-1 tabular-nums">
                  {kokurikulerUniqueStudentsCount}
                </p>
                <p className="text-xs font-medium text-[#00899B] dark:text-[#33D0E4] mt-1.5 tabular-nums">
                  {periodKokurikulerAssessments.length} penilaian kegiatan
                </p>
              </div>
              <div className="w-10 h-10 rounded-[10px] bg-[#00BAD1]/12 dark:bg-[#00BAD1]/20 text-[#00899B] dark:text-[#33D0E4] flex items-center justify-center shrink-0">
                <Users className="w-5 h-5" />
              </div>
            </div>

            <div className="vuexy-card rounded-[12px] p-4 flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-medium text-[#6D6B77] dark:text-[#9699B5]">
                  Progres Penilaian Kokurikuler
                </p>
                <p className="font-display font-bold text-2xl text-[#2F2B3D] dark:text-[#E1DEF5] mt-1 tabular-nums">
                  {kokurikulerProgressPct}%
                </p>
                <p className="text-xs font-medium text-[#1A8A4B] dark:text-[#4CE08D] mt-1.5 tabular-nums">
                  {kokurikulerFinalizedCount} dari {periodKokurikulerAssessments.length}{' '}
                  terverifikasi
                </p>
              </div>
              <div className="w-10 h-10 rounded-[10px] bg-[#28C76F]/14 dark:bg-[#28C76F]/20 text-[#1A8A4B] dark:text-[#4CE08D] flex items-center justify-center shrink-0">
                <ClipboardCheck className="w-5 h-5" />
              </div>
            </div>

            <div className="vuexy-card rounded-[12px] p-4 flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-medium text-[#6D6B77] dark:text-[#9699B5]">
                  Rapor Kokurikuler Siap Cetak
                </p>
                <p className="font-display font-bold text-2xl text-[#2F2B3D] dark:text-[#E1DEF5] mt-1 tabular-nums">
                  {kokurikulerFinalizedCount}
                </p>
                <p className="text-xs font-medium text-[#7367F0] dark:text-[#9E95F5] mt-1.5 tabular-nums">
                  {kokurikulerPendingCount} menunggu review/draf
                </p>
              </div>
              <div className="w-10 h-10 rounded-[10px] bg-[#7367F0]/12 dark:bg-[#7367F0]/22 text-[#7367F0] dark:text-[#9E95F5] flex items-center justify-center shrink-0">
                <FileCheck2 className="w-5 h-5" />
              </div>
            </div>
          </div>

          {/* Kokurikuler Charts Row */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
            <div className="lg:col-span-7 vuexy-card rounded-[12px] p-5 min-w-0 flex flex-col justify-between">
              <div>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 mb-1">
                  <div className="flex items-center gap-2">
                    <BarChart3 className="w-4 h-4 text-[#B85D00] dark:text-[#FFB66B]" />
                    <h3 className="font-display font-semibold text-base text-[#2F2B3D] dark:text-[#E1DEF5]">
                      Progres Penilaian Kokurikuler
                    </h3>
                  </div>

                  <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#F3F2F7] dark:bg-[#25293C] self-start sm:self-auto">
                    <button
                      type="button"
                      onClick={() => setKokurikulerChartMode('projects')}
                      className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                        kokurikulerChartMode === 'projects'
                          ? 'bg-[#7367F0] text-white shadow-xs'
                          : 'text-[#6D6B77] dark:text-[#9699B5] hover:text-[#2F2B3D] dark:hover:text-[#E1DEF5]'
                      }`}
                    >
                      Per Kegiatan
                    </button>
                    <button
                      type="button"
                      onClick={() => setKokurikulerChartMode('phases')}
                      className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                        kokurikulerChartMode === 'phases'
                          ? 'bg-[#7367F0] text-white shadow-xs'
                          : 'text-[#6D6B77] dark:text-[#9699B5] hover:text-[#2F2B3D] dark:hover:text-[#E1DEF5]'
                      }`}
                    >
                      Per Fase (A–C)
                    </button>
                  </div>
                </div>
                <p className="text-xs text-[#6D6B77] dark:text-[#9699B5] mb-4">
                  {kokurikulerChartMode === 'projects'
                    ? 'Perbandingan peserta terdaftar dan penilaian terverifikasi pada tiap kegiatan kokurikuler.'
                    : 'Sebaran jumlah peserta dan finalisasi penilaian kokurikuler pada Fase A, Fase B, dan Fase C.'}
                </p>

                {periodKokurikulerProjects.length === 0 ? (
                  <div className="h-[245px] flex flex-col items-center justify-center text-center">
                    <p className="text-sm text-[#6D6B77] dark:text-[#9699B5] mb-3">
                      Belum ada kegiatan kokurikuler untuk ditampilkan pada grafik.
                    </p>
                    <button
                      type="button"
                      onClick={() => onNavigate('academic', 'projects')}
                      className="px-4 py-2 rounded-lg bg-[#7367F0] hover:bg-[#685DD8] text-white text-xs font-semibold cursor-pointer"
                    >
                      Kelola Kegiatan Kokurikuler
                    </button>
                  </div>
                ) : (
                  <div className="w-full h-[250px] min-w-0">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={kokurikulerChartData}
                        margin={{ top: 8, right: 10, left: -16, bottom: 4 }}
                        barGap={6}
                      >
                        <CartesianGrid
                          strokeDasharray="3 3"
                          vertical={false}
                          stroke={chartGridColor}
                        />
                        <XAxis
                          dataKey="shortName"
                          tick={{ fontSize: 12, fill: chartAxisColor }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <YAxis
                          allowDecimals={false}
                          tick={{ fontSize: 12, fill: chartAxisColor }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <Tooltip
                          cursor={{
                            fill: isDark
                              ? 'rgba(255, 159, 67, 0.14)'
                              : 'rgba(255, 159, 67, 0.1)',
                          }}
                          contentStyle={{
                            backgroundColor: chartTooltipBg,
                            borderColor: chartTooltipBorder,
                            borderRadius: '10px',
                            fontSize: '12px',
                            color: chartTooltipText,
                            boxShadow: '0 6px 18px rgba(47, 43, 61, 0.14)',
                          }}
                        />
                        <Legend
                          wrapperStyle={{
                            fontSize: '12px',
                            paddingTop: '8px',
                            color: chartAxisColor,
                          }}
                          iconType="circle"
                          iconSize={8}
                        />
                        <Bar
                          dataKey="participantCount"
                          name="Total Peserta"
                          fill="#FF9F43"
                          radius={[6, 6, 0, 0]}
                          maxBarSize={28}
                        />
                        <Bar
                          dataKey="finalized"
                          name="Terverifikasi"
                          fill="#7367F0"
                          radius={[6, 6, 0, 0]}
                          maxBarSize={28}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>
            </div>

            {/* Kokurikuler Scale Donut */}
            <div className="lg:col-span-5 vuexy-card rounded-[12px] p-5 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <div className="flex items-center gap-2">
                    <PieChartIcon className="w-4 h-4 text-[#B85D00] dark:text-[#FFB66B]" />
                    <h3 className="font-display font-semibold text-base text-[#2F2B3D] dark:text-[#E1DEF5]">
                      Distribusi Capaian Kokurikuler
                    </h3>
                  </div>
                  <span className="text-xs font-medium text-[#6D6B77] dark:text-[#9699B5] tabular-nums">
                    {periodKokurikulerAssessments.length} penilaian
                  </span>
                </div>
                <p className="text-xs text-[#6D6B77] dark:text-[#9699B5] mb-4">
                  Sebaran capaian dimensi e-Rapor (SB, BSH, MB, BB) pada semester aktif.
                </p>

                <div className="flex flex-col sm:flex-row lg:flex-col xl:flex-row items-center gap-4">
                  <div className="relative w-[134px] h-[134px] shrink-0">
                    <svg viewBox="0 0 140 140" className="w-full h-full -rotate-90">
                      <circle
                        cx="70"
                        cy="70"
                        r="54"
                        fill="none"
                        stroke={isDark ? '#373B53' : '#EFEFF4'}
                        strokeWidth="16"
                      />
                      {kokurikulerDonutArcs.map((seg) => (
                        <circle
                          key={seg.key}
                          cx="70"
                          cy="70"
                          r={seg.radius}
                          fill="none"
                          stroke={seg.color}
                          strokeWidth="16"
                          strokeDasharray={`${seg.arcLen} ${seg.circumference}`}
                          strokeDashoffset={seg.dashOffset}
                          strokeLinecap="butt"
                        />
                      ))}
                    </svg>
                    <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                      <span className="font-display font-bold text-xl text-[#2F2B3D] dark:text-[#E1DEF5] tabular-nums leading-none">
                        {periodKokurikulerAssessments.length}
                      </span>
                      <span className="text-xs font-medium text-[#6D6B77] dark:text-[#9699B5] mt-1">
                        Capaian
                      </span>
                    </div>
                  </div>

                  <div className="flex-1 w-full space-y-2.5">
                    {kokurikulerScaleSegments.map((seg) => (
                      <div key={seg.key} className="flex items-center justify-between text-xs gap-2">
                        <span className="inline-flex items-center gap-2 font-medium text-[#444050] dark:text-[#CFCBE4] min-w-0">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: seg.color }}
                          />
                          <span className="truncate">{seg.label}</span>
                        </span>
                        <span className="tabular-nums font-semibold text-[#2F2B3D] dark:text-[#E1DEF5] shrink-0">
                          {seg.count}{' '}
                          <span className="font-normal text-[#6D6B77] dark:text-[#9699B5]">
                            ({seg.pct}%)
                          </span>
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="mt-4 pt-3.5 border-t border-[#E6E6EC] dark:border-[#434968] flex items-center justify-between gap-2">
                <span className="text-xs text-[#6D6B77] dark:text-[#9699B5]">
                  Skala e-Rapor: SB, BSH, MB, BB
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onNavigate('academic', canWriteKokurikulerGrades ? 'grading' : 'reports')
                  }
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#7367F0] hover:text-[#685DD8] dark:text-[#9E95F5] cursor-pointer"
                >
                  <span>
                    {canWriteKokurikulerGrades
                      ? 'Input & Finalisasi Capaian'
                      : 'Lihat Rekap & Rapor'}
                  </span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>

          {/* Kokurikuler Recap Table */}
          <div className="vuexy-card rounded-[12px] overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-[#E6E6EC] dark:border-[#434968] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <h3 className="font-display font-semibold text-base text-[#2F2B3D] dark:text-[#E1DEF5]">
                  {kokurikulerTableMode === 'recent'
                    ? 'Rekap Penilaian Kokurikuler Terbaru'
                    : 'Progres Penilaian per Kegiatan Kokurikuler'}
                </h3>
                <p className="text-xs text-[#6D6B77] dark:text-[#9699B5] mt-0.5">
                  {kokurikulerTableMode === 'recent'
                    ? 'Ringkasan capaian kokurikuler siswa berdasarkan kegiatan, fase, fasilitator, dan status verifikasi.'
                    : 'Rekap jumlah peserta, capaian SB/BSH, dan progres finalisasi tiap kegiatan kokurikuler.'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {kokurikulerTableMode === 'recent' && (
                  <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#F3F2F7] dark:bg-[#25293C]">
                    {(['Semua', 'Terverifikasi', 'Menunggu Review', 'Draft'] as const).map(
                      (status) => (
                        <button
                          key={status}
                          type="button"
                          onClick={() => setKokurikulerStatusFilter(status)}
                          className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                            kokurikulerStatusFilter === status
                              ? 'bg-white dark:bg-[#2F3349] text-[#7367F0] dark:text-[#9E95F5] shadow-xs'
                              : 'text-[#6D6B77] dark:text-[#9699B5] hover:text-[#2F2B3D] dark:hover:text-[#E1DEF5]'
                          }`}
                        >
                          {status}
                        </button>
                      )
                    )}
                  </div>
                )}

                <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#F3F2F7] dark:bg-[#25293C]">
                  <button
                    type="button"
                    onClick={() => setKokurikulerTableMode('recent')}
                    className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      kokurikulerTableMode === 'recent'
                        ? 'bg-[#7367F0] text-white shadow-xs'
                        : 'text-[#6D6B77] dark:text-[#9699B5] hover:text-[#2F2B3D] dark:hover:text-[#E1DEF5]'
                    }`}
                  >
                    Aktivitas Siswa
                  </button>
                  <button
                    type="button"
                    onClick={() => setKokurikulerTableMode('projects')}
                    className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      kokurikulerTableMode === 'projects'
                        ? 'bg-[#7367F0] text-white shadow-xs'
                        : 'text-[#6D6B77] dark:text-[#9699B5] hover:text-[#2F2B3D] dark:hover:text-[#E1DEF5]'
                    }`}
                  >
                    Per Kegiatan
                  </button>
                </div>
              </div>
            </div>

            {kokurikulerTableMode === 'recent' ? (
              recentKokurikulerRows.length === 0 ? (
                <div className="py-10 px-4 text-center">
                  <p className="text-sm text-[#6D6B77] dark:text-[#9699B5] mb-3">
                    {periodKokurikulerAssessments.length === 0
                      ? 'Belum ada data penilaian kokurikuler pada semester aktif.'
                      : `Tidak ada data penilaian kokurikuler dengan status "${kokurikulerStatusFilter}".`}
                  </p>
                  <button
                    type="button"
                    onClick={() =>
                      onNavigate('academic', canWriteKokurikulerGrades ? 'grading' : 'projects')
                    }
                    className="px-4 py-2 rounded-lg bg-[#7367F0] hover:bg-[#685DD8] text-white text-xs font-semibold cursor-pointer"
                  >
                    {canWriteKokurikulerGrades
                      ? 'Buka Input Nilai Kokurikuler'
                      : 'Lihat Daftar Kegiatan'}
                  </button>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-[#F8F7FA] dark:bg-[#25293C] border-b border-[#E6E6EC] dark:border-[#434968] text-[11px] font-semibold uppercase tracking-wider text-[#6D6B77] dark:text-[#9699B5]">
                        <th className="py-2.5 px-4">Nama Siswa</th>
                        <th className="py-2.5 px-3">Kelas</th>
                        <th className="py-2.5 px-3">Kegiatan Kokurikuler</th>
                        <th className="py-2.5 px-3">Fase</th>
                        <th className="py-2.5 px-3">Fasilitator</th>
                        <th className="py-2.5 px-3 text-right">Capaian Akhir</th>
                        <th className="py-2.5 px-4 text-right">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E6E6EC] dark:divide-[#434968] text-sm leading-snug">
                      {recentKokurikulerRows.map((row) => {
                        const project = projectMap.get(row.projectId);
                        const reviewStatus = resolveKokurikulerReviewStatus(row);
                        return (
                          <tr
                            key={`${row.projectId}_${row.id}`}
                            className="hover:bg-[#F8F7FA] dark:hover:bg-[#373B53]/65 transition-colors"
                          >
                            <td className="py-2.5 px-4">
                              <p className="font-semibold text-[#2F2B3D] dark:text-[#E1DEF5]">
                                {row.studentName}
                              </p>
                              <p className="text-xs text-[#6D6B77] dark:text-[#9699B5] tabular-nums">
                                NIS {row.studentNis}
                              </p>
                            </td>
                            <td className="py-2.5 px-3 text-[#444050] dark:text-[#CFCBE4] whitespace-nowrap">
                              {row.studentClass || '-'}
                            </td>
                            <td className="py-2.5 px-3 font-medium text-[#2F2B3D] dark:text-[#E1DEF5]">
                              {row.projectTitle}
                            </td>
                            <td className="py-2.5 px-3 text-[#6D6B77] dark:text-[#9699B5] whitespace-nowrap">
                              {row.phase || project?.phase || '-'}
                            </td>
                            <td className="py-2.5 px-3 text-[#6D6B77] dark:text-[#9699B5]">
                              {project?.facilitatorName || '-'}
                            </td>
                            <td className="py-2.5 px-3 text-right whitespace-nowrap">
                              <span className="font-bold text-[#2F2B3D] dark:text-[#E1DEF5]">
                                {row.overallPredicate !== '-' ? row.overallPredicate : '-'}
                              </span>{' '}
                              <span className="text-xs text-[#6D6B77] dark:text-[#9699B5]">
                                ({getKokurikulerScaleLabel(row.overallPredicate)})
                              </span>
                            </td>
                            <td className="py-2.5 px-4 text-right whitespace-nowrap">
                              <span
                                className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-semibold ${getReviewStatusTone(
                                  reviewStatus
                                )}`}
                              >
                                {reviewStatus}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )
            ) : projectBreakdown.length === 0 ? (
              <div className="py-8 px-4 text-center">
                <p className="text-sm text-[#6D6B77] dark:text-[#9699B5] mb-3">
                  Belum ada kegiatan kokurikuler yang terdaftar.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('academic', 'projects')}
                  className="px-4 py-2 rounded-lg bg-[#7367F0] hover:bg-[#685DD8] text-white text-xs font-semibold cursor-pointer"
                >
                  Tambah Kegiatan Kokurikuler
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[#F8F7FA] dark:bg-[#25293C] border-b border-[#E6E6EC] dark:border-[#434968] text-[11px] font-semibold uppercase tracking-wider text-[#6D6B77] dark:text-[#9699B5]">
                      <th className="py-2.5 px-4">Kegiatan Kokurikuler</th>
                      <th className="py-2.5 px-3">Fase</th>
                      <th className="py-2.5 px-3">Fasilitator</th>
                      <th className="py-2.5 px-3 text-right">Peserta</th>
                      <th className="py-2.5 px-3 text-right">SB / BSH</th>
                      <th className="py-2.5 px-4 text-right">Finalisasi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E6E6EC] dark:divide-[#434968] text-sm leading-snug">
                    {projectBreakdown.map((item) => (
                      <tr
                        key={item.project.id}
                        className="hover:bg-[#F8F7FA] dark:hover:bg-[#373B53]/65 transition-colors"
                      >
                        <td className="py-2.5 px-4">
                          <p className="font-semibold text-[#2F2B3D] dark:text-[#E1DEF5]">
                            {item.project.title}
                          </p>
                          <p className="text-xs text-[#6D6B77] dark:text-[#9699B5]">
                            {item.project.theme}
                          </p>
                        </td>
                        <td className="py-2.5 px-3 text-[#444050] dark:text-[#CFCBE4] whitespace-nowrap">
                          {item.project.phase}
                        </td>
                        <td className="py-2.5 px-3 text-[#6D6B77] dark:text-[#9699B5]">
                          {item.project.facilitatorName}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums text-[#2F2B3D] dark:text-[#E1DEF5]">
                          {item.participantCount}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums text-[#2F2B3D] dark:text-[#E1DEF5]">
                          {item.sbCount} SB · {item.bshCount} BSH
                        </td>
                        <td className="py-2.5 px-4 text-right tabular-nums">
                          <span
                            className={
                              item.participantCount > 0 && item.finalized === item.participantCount
                                ? 'text-[#1A8A4B] dark:text-[#4CE08D] font-semibold'
                                : item.participantCount > 0 && item.finalized < item.participantCount
                                ? 'text-[#B85D00] dark:text-[#FFB66B] font-semibold'
                                : 'text-[#6D6B77] dark:text-[#9699B5]'
                            }
                          >
                            {item.finalized}/{item.participantCount}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
};
