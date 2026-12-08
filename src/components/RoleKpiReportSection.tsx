import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Award,
  BarChart3,
  CheckCircle2,
  ChevronRight,
  Download,
  FileDown,
  FileSpreadsheet,
  Printer,
  Search,
  Target,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  exportRoleKpiAsCsv,
  exportRoleKpiAsXlsx,
  getSchoolHeaderSummary,
} from '../services/exportService';
import { generateRoleKpiPdf } from '../services/pdfReportService';
import {
  AcademicPeriod,
  ActiveTab,
  EnrollmentAssessment,
  Extracurricular,
  KokurikulerAssessment,
  KokurikulerProject,
  KokurikulerSubTab,
  SchoolClass,
  SchoolSetting,
  Student,
  UserProfile,
  UserRole,
} from '../types/domain';
import { canAccessTab, getRoleDisplayLabel, isAdminRole } from '../utils/rbac';
import { buildRoleKpiReport, type KpiDomain, type KpiStatus } from '../utils/roleKpi';
import {
  formatIndonesianWeekdayDate,
  formatSignerNbm,
  ReportKopHeader,
} from './ReportKopHeader';

interface RoleKpiReportSectionProps {
  domain: KpiDomain;
  user: UserProfile;
  schoolSetting: SchoolSetting | null;
  periods: AcademicPeriod[];
  activePeriod: AcademicPeriod;
  students?: Student[];
  extracurriculars?: Extracurricular[];
  enrollments?: EnrollmentAssessment[];
  kokurikulerProjects?: KokurikulerProject[];
  kokurikulerAssessments?: KokurikulerAssessment[];
  classes?: SchoolClass[];
  staffUsers?: UserProfile[];
  isDark?: boolean;
  onNavigate?: (tab: ActiveTab, kokurikulerSubTab?: KokurikulerSubTab) => void;
  onNotify: (msg: string) => void;
}

const ALL_KPI_ROLES: UserRole[] = [
  'super_admin',
  'admin',
  'extracurricular_division',
  'national_curriculum_manager',
  'pembina',
  'wali_kelas',
  'siswa',
];

function getKpiStatusBadgeClass(status: KpiStatus): string {
  switch (status) {
    case 'Tercapai':
      return 'bg-[#D9E8E2] text-[#114C5A] border-[#9CB8AE] dark:bg-[#114C5A] dark:text-[#F1F6F4] dark:border-[#3A6173]';
    case 'Mendekati Target':
      return 'bg-[#FFC801]/25 text-[#172B36] border-[#E0AD00] dark:bg-[#FFC801]/20 dark:text-[#FFC801] dark:border-[#FFC801]/40';
    case 'Perlu Perhatian':
      return 'bg-[#FF9932]/25 text-[#172B36] border-[#E07F1F] dark:bg-[#FF9932]/20 dark:text-[#FF9932] dark:border-[#FF9932]/40';
    default:
      return 'bg-[#F1F6F4] text-[#3C5D68] border-[#C2D5CE] dark:bg-[#1F3845] dark:text-[#96B5AF] dark:border-[#3A6173]';
  }
}

function getProgressBarColor(status: KpiStatus): string {
  switch (status) {
    case 'Tercapai':
      return 'bg-[#114C5A] dark:bg-[#FFC801]';
    case 'Mendekati Target':
      return 'bg-[#E0AD00] dark:bg-[#FFC801]';
    case 'Perlu Perhatian':
      return 'bg-[#FF9932]';
    default:
      return 'bg-[#9CB8AE] dark:bg-[#3A6173]';
  }
}

export const RoleKpiReportSection: React.FC<RoleKpiReportSectionProps> = ({
  domain,
  user,
  schoolSetting,
  periods,
  activePeriod,
  students = [],
  extracurriculars = [],
  enrollments = [],
  kokurikulerProjects = [],
  kokurikulerAssessments = [],
  classes = [],
  staffUsers = [],
  isDark = false,
  onNavigate,
  onNotify,
}) => {
  const [selectedPeriodId, setSelectedPeriodId] = useState(activePeriod.id);
  const [selectedRole, setSelectedRole] = useState<UserRole>(user.role);
  const [selectedClassOverride, setSelectedClassOverride] = useState<string>('');
  const [selectedStudentId, setSelectedStudentId] = useState<string>(students[0]?.id || '');
  const [breakdownSearch, setBreakdownSearch] = useState('');
  const [breakdownStatusFilter, setBreakdownStatusFilter] = useState<'Semua' | KpiStatus>('Semua');
  const [previewOpen, setPreviewOpen] = useState(false);

  const isAdmin = isAdminRole(user.role);
  const effectiveRole: UserRole = isAdmin ? selectedRole : user.role;

  const availablePeriods = useMemo(() => {
    if (periods.length === 0) return [activePeriod];
    return periods.some((p) => p.id === activePeriod.id) ? periods : [activePeriod, ...periods];
  }, [periods, activePeriod]);

  const currentPeriod = useMemo(
    () => availablePeriods.find((p) => p.id === selectedPeriodId) || activePeriod,
    [availablePeriods, selectedPeriodId, activePeriod]
  );

  const availableClasses = useMemo(() => {
    const set = new Set<string>();
    classes.forEach((c) => set.add(c.name));
    students.forEach((s) => {
      if (s.className) set.add(s.className);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'id', { numeric: true }));
  }, [classes, students]);

  const report = useMemo(
    () =>
      buildRoleKpiReport({
        domain,
        user,
        targetRole: effectiveRole,
        period: currentPeriod,
        students,
        extracurriculars,
        enrollments,
        kokurikulerProjects,
        kokurikulerAssessments,
        classes,
        staffUsers,
        scopedClassOverride:
          isAdmin && effectiveRole === 'wali_kelas' ? selectedClassOverride : undefined,
        scopedStudentId:
          isAdmin && effectiveRole === 'siswa'
            ? selectedStudentId || students[0]?.id || ''
            : undefined,
      }),
    [
      domain,
      user,
      effectiveRole,
      currentPeriod,
      students,
      extracurriculars,
      enrollments,
      kokurikulerProjects,
      kokurikulerAssessments,
      classes,
      staffUsers,
      isAdmin,
      selectedClassOverride,
      selectedStudentId,
    ]
  );

  const chartData = useMemo(
    () =>
      report.indicators.map((ind) => ({
        code: ind.code.replace(/^KPI-(EKS|KOK)-/, ''),
        fullCode: ind.code,
        name: ind.title,
        capaian: ind.attainmentPct,
        target: 100,
        status: ind.status,
      })),
    [report.indicators]
  );

  const filteredBreakdownRows = useMemo(() => {
    const q = breakdownSearch.trim().toLowerCase();
    return report.breakdownRows.filter((row) => {
      const matchSearch =
        !q ||
        row.label.toLowerCase().includes(q) ||
        row.subLabel.toLowerCase().includes(q) ||
        row.note.toLowerCase().includes(q);
      const matchStatus =
        breakdownStatusFilter === 'Semua' || row.status === breakdownStatusFilter;
      return matchSearch && matchStatus;
    });
  }, [report.breakdownRows, breakdownSearch, breakdownStatusFilter]);

  const schoolHeader = getSchoolHeaderSummary(schoolSetting);
  const todayFormatted = formatIndonesianWeekdayDate(new Date());

  const chartGridColor = isDark ? '#284756' : '#C2D5CE';
  const chartAxisColor = isDark ? '#96B5AF' : '#3C5D68';
  const chartTooltipBg = isDark ? '#172B36' : '#FFFFFF';
  const chartTooltipBorder = isDark ? '#3A6173' : '#9CB8AE';
  const chartTooltipText = isDark ? '#F1F6F4' : '#172B36';

  const handleExportCsv = () => {
    const safeDate = new Date().toISOString().slice(0, 10);
    exportRoleKpiAsCsv(
      report,
      `laporan_kpi_${report.domain}_${report.role}_${currentPeriod.year}_${safeDate}.csv`
    );
    onNotify(`Berkas CSV ${report.reportTitle} berhasil diunduh.`);
  };

  const handleExportXlsx = () => {
    const safeDate = new Date().toISOString().slice(0, 10);
    exportRoleKpiAsXlsx(
      report,
      `laporan_kpi_${report.domain}_${report.role}_${currentPeriod.year}_${safeDate}.xlsx`
    );
    onNotify(`Berkas Excel (.xlsx) ${report.reportTitle} berhasil diunduh.`);
  };

  const handleDownloadPdf = async () => {
    await generateRoleKpiPdf({
      report,
      schoolSetting,
      period: currentPeriod,
      signerName: user.displayName,
      signerNip: user.nip,
    });
    onNotify(`Dokumen PDF ${report.reportTitle} berhasil diunduh.`);
  };

  const domainBreadcrumbLabel =
    domain === 'ekskul' ? 'Laporan KPI Ekstrakurikuler' : 'Laporan KPI Kokurikuler';

  return (
    <div className="space-y-4">
      {/* Header & Filter Bar */}
      <div className="no-print sneat-card rounded-[12px] p-3.5 sm:p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2.5 border-b border-[#C2D5CE] dark:border-[#284756]">
          <nav
            aria-label="Breadcrumb"
            className="flex flex-wrap items-center gap-1 text-xs text-[#3C5D68] dark:text-[#96B5AF]"
          >
            <span>{report.domainLabel}</span>
            <ChevronRight className="w-3.5 h-3.5 shrink-0 text-[#6F9289] dark:text-[#96B5AF]" />
            <span className="font-semibold text-[#114C5A] dark:text-[#FFC801]">
              {domainBreadcrumbLabel}
            </span>
          </nav>
          <span className="text-xs font-semibold text-[#114C5A] dark:text-[#FFC801]">
            Perspektif: {report.roleLabel} · {report.domainLabel}
          </span>
        </div>

        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="font-display font-bold text-xl text-[#172B36] dark:text-[#F1F6F4]">
              {report.reportTitle}
            </h1>
            <p className="text-sm text-[#3C5D68] dark:text-[#96B5AF] mt-0.5 leading-snug max-w-3xl">
              {report.scopeDescription}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#9CB8AE] dark:border-[#3A6173] bg-white dark:bg-[#1F3845] hover:bg-[#D9E8E2]/60 dark:hover:bg-[#254352] text-xs font-semibold text-[#1D3542] dark:text-[#D9E8E2] whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>
            <button
              type="button"
              onClick={handleExportXlsx}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#9CB8AE] dark:border-[#3A6173] bg-[#D9E8E2] dark:bg-[#114C5A] hover:bg-[#C6DDD4] dark:hover:bg-[#165E6F] text-xs font-semibold text-[#114C5A] dark:text-[#F1F6F4] whitespace-nowrap cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Export Excel</span>
            </button>
            <button
              type="button"
              onClick={() => void handleDownloadPdf()}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#FF9932]/60 bg-[#FF9932]/20 hover:bg-[#FF9932]/30 dark:bg-[#FF9932]/20 dark:text-[#FF9932] text-xs font-semibold text-[#172B36] whitespace-nowrap cursor-pointer"
            >
              <FileDown className="w-3.5 h-3.5" />
              <span>Unduh PDF</span>
            </button>
            <button
              type="button"
              onClick={() => setPreviewOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#114C5A] hover:bg-[#0D3C47] dark:bg-[#FFC801] dark:hover:bg-[#E5B400] text-[#F1F6F4] dark:text-[#172B36] text-xs sm:text-sm font-semibold shadow-xs whitespace-nowrap cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Cetak Laporan KPI</span>
            </button>
          </div>
        </div>

        {/* Period & Role Perspective Filter Row */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 pt-2.5 border-t border-[#C2D5CE] dark:border-[#284756]">
          <div>
            <label className="block text-xs font-semibold text-[#3C5D68] dark:text-[#96B5AF] mb-1">
              Periode Akademik
            </label>
            <select
              aria-label="Pilih periode laporan KPI"
              value={currentPeriod.id}
              onChange={(e) => setSelectedPeriodId(e.target.value)}
              className="w-full px-2.5 py-1.5 text-sm rounded-lg sneat-input"
            >
              {availablePeriods.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          {isAdmin && (
            <div>
              <label className="block text-xs font-semibold text-[#3C5D68] dark:text-[#96B5AF] mb-1">
                Perspektif KPI Role (Admin Audit)
              </label>
              <select
                aria-label="Pilih perspektif role KPI"
                value={selectedRole}
                onChange={(e) => setSelectedRole(e.target.value as UserRole)}
                className="w-full px-2.5 py-1.5 text-sm rounded-lg sneat-input"
              >
                {ALL_KPI_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {getRoleDisplayLabel(r)}
                  </option>
                ))}
              </select>
            </div>
          )}

          {isAdmin && effectiveRole === 'wali_kelas' && (
            <div>
              <label className="block text-xs font-semibold text-[#3C5D68] dark:text-[#96B5AF] mb-1">
                Filter Kelas Binaan (Simulasi Wali Kelas)
              </label>
              <select
                aria-label="Filter kelas simulasi wali kelas"
                value={selectedClassOverride}
                onChange={(e) => setSelectedClassOverride(e.target.value)}
                className="w-full px-2.5 py-1.5 text-sm rounded-lg sneat-input"
              >
                <option value="">Semua Kelas</option>
                {availableClasses.map((cls) => (
                  <option key={cls} value={cls}>
                    Kelas {cls}
                  </option>
                ))}
              </select>
            </div>
          )}

          {isAdmin && effectiveRole === 'siswa' && students.length > 0 && (
            <div>
              <label className="block text-xs font-semibold text-[#3C5D68] dark:text-[#96B5AF] mb-1">
                Pilih Sampel Peserta Didik
              </label>
              <select
                aria-label="Pilih siswa untuk laporan KPI"
                value={selectedStudentId || students[0]?.id || ''}
                onChange={(e) => setSelectedStudentId(e.target.value)}
                className="w-full px-2.5 py-1.5 text-sm rounded-lg sneat-input"
              >
                {students.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.nis} · {st.fullName} ({st.className})
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      </div>

      {/* 4 KPI Summary Cards */}
      <div className="no-print grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        <div className="sneat-card rounded-[12px] p-3.5 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-[#3C5D68] dark:text-[#96B5AF]">
              Indeks Pencapaian KPI
            </p>
            <p className="font-display font-bold text-xl text-[#172B36] dark:text-[#F1F6F4] mt-1 tabular-nums">
              {report.overallAttainmentPct}%
            </p>
            <p className="text-xs font-medium text-[#114C5A] dark:text-[#FFC801] mt-1 tabular-nums">
              Rata-rata ketercapaian {report.indicators.length} indikator
            </p>
          </div>
          <div className="w-9 h-9 rounded-[10px] bg-[#D9E8E2] dark:bg-[#114C5A] border border-[#9CB8AE] dark:border-[#3A6173] text-[#114C5A] dark:text-[#FFC801] flex items-center justify-center shrink-0">
            <Target className="w-4 h-4" />
          </div>
        </div>

        <div className="sneat-card rounded-[12px] p-3.5 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-[#3C5D68] dark:text-[#96B5AF]">
              Target KPI Tercapai
            </p>
            <p className="font-display font-bold text-xl text-[#172B36] dark:text-[#F1F6F4] mt-1 tabular-nums">
              {report.achievedCount}/{report.indicators.length}
            </p>
            <p className="text-xs font-medium text-[#3C5D68] dark:text-[#96B5AF] mt-1 tabular-nums">
              {report.nearTargetCount} mendekati target
            </p>
          </div>
          <div className="w-9 h-9 rounded-[10px] bg-[#FFC801]/25 dark:bg-[#FFC801]/20 border border-[#E0AD00] dark:border-[#FFC801]/40 text-[#172B36] dark:text-[#FFC801] flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-4 h-4" />
          </div>
        </div>

        <div className="sneat-card rounded-[12px] p-3.5 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-[#3C5D68] dark:text-[#96B5AF]">
              Perlu Tindak Lanjut
            </p>
            <p className="font-display font-bold text-xl text-[#172B36] dark:text-[#F1F6F4] mt-1 tabular-nums">
              {report.attentionCount + report.nearTargetCount}
            </p>
            <p className="text-xs font-medium text-[#9A4A00] dark:text-[#FF9932] mt-1 tabular-nums">
              {report.attentionCount} prioritas utama · {report.noDataCount} belum ada data
            </p>
          </div>
          <div className="w-9 h-9 rounded-[10px] bg-[#FF9932]/20 border border-[#FF9932]/50 text-[#172B36] dark:text-[#FF9932] flex items-center justify-center shrink-0">
            <AlertTriangle className="w-4 h-4" />
          </div>
        </div>

        <div className="sneat-card rounded-[12px] p-3.5 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-[#3C5D68] dark:text-[#96B5AF]">
              {report.primarySummaryLabel}
            </p>
            <p className="font-display font-bold text-base text-[#172B36] dark:text-[#F1F6F4] mt-1.5 tabular-nums leading-snug">
              {report.primarySummaryValue}
            </p>
            <p className="text-xs text-[#3C5D68] dark:text-[#96B5AF] mt-1 truncate">
              {report.periodName}
            </p>
          </div>
          <div className="w-9 h-9 rounded-[10px] bg-[#D9E8E2] dark:bg-[#114C5A] border border-[#9CB8AE] dark:border-[#3A6173] text-[#114C5A] dark:text-[#FFC801] flex items-center justify-center shrink-0">
            <Award className="w-4 h-4" />
          </div>
        </div>
      </div>

      {/* KPI Attainment Chart */}
      <div className="no-print sneat-card rounded-[12px] p-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
          <div>
            <div className="flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-[#114C5A] dark:text-[#FFC801]" />
              <h2 className="font-display font-semibold text-base text-[#172B36] dark:text-[#F1F6F4]">
                Grafik Pencapaian KPI terhadap Target (%)
              </h2>
            </div>
            <p className="text-xs text-[#3C5D68] dark:text-[#96B5AF] mt-0.5">
              Perbandingan skor ketercapaian tiap indikator KPI{' '}
              {domain === 'ekskul' ? 'ekstrakurikuler' : 'kokurikuler'} pada peran{' '}
              {report.roleLabel} (garis target 100%).
            </p>
          </div>
        </div>

        <div className="w-full h-[220px] min-w-0">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} margin={{ top: 10, right: 12, left: -16, bottom: 4 }}>
              <CartesianGrid stroke={chartGridColor} strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="code"
                tick={{ fill: chartAxisColor, fontSize: 12 }}
                axisLine={{ stroke: chartGridColor }}
                tickLine={false}
              />
              <YAxis
                domain={[0, 100]}
                tick={{ fill: chartAxisColor, fontSize: 12 }}
                axisLine={false}
                tickLine={false}
                unit="%"
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: chartTooltipBg,
                  borderColor: chartTooltipBorder,
                  borderRadius: '10px',
                  color: chartTooltipText,
                  fontSize: '12px',
                }}
                formatter={(val: unknown) => [`${val}%`, 'Pencapaian Target']}
                labelFormatter={(label) => {
                  const found = chartData.find((d) => d.code === label);
                  return found ? `${found.fullCode}: ${found.name}` : String(label);
                }}
              />
              <Legend wrapperStyle={{ fontSize: '12px', color: chartAxisColor }} />
              <ReferenceLine
                y={100}
                stroke={isDark ? '#FFC801' : '#114C5A'}
                strokeDasharray="4 4"
              />
              <Bar
                dataKey="capaian"
                name="Pencapaian Target (%)"
                radius={[6, 6, 0, 0]}
                maxBarSize={48}
              >
                {chartData.map((entry) => (
                  <Cell
                    key={entry.code}
                    fill={
                      entry.status === 'Tercapai'
                        ? isDark
                          ? '#FFC801'
                          : '#114C5A'
                        : entry.status === 'Mendekati Target'
                        ? '#E0AD00'
                        : entry.status === 'Perlu Perhatian'
                        ? '#FF9932'
                        : isDark
                        ? '#466A78'
                        : '#9CB8AE'
                    }
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* KPI Indicators Scorecard Table */}
      <div className="no-print sneat-card rounded-[12px] overflow-hidden">
        <div className="px-4 py-3 border-b border-[#C2D5CE] dark:border-[#284756] bg-[#D9E8E2]/45 dark:bg-[#1F3845] flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display font-semibold text-base text-[#172B36] dark:text-[#F1F6F4]">
              Daftar Indikator KPI &amp; Rencana Tindak Lanjut ({report.indicators.length})
            </h2>
            <p className="text-xs text-[#3C5D68] dark:text-[#96B5AF]">
              {domain === 'ekskul'
                ? 'Dihitung otomatis dari data keanggotaan, presensi latihan, pembina, dan penilaian ekstrakurikuler aktif.'
                : 'Dihitung otomatis dari data kegiatan projek kokurikuler, target capaian fase, dan penilaian e-Rapor aktif.'}
            </p>
          </div>
        </div>

        {/* Desktop KPI Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="sneat-table-head text-xs font-semibold">
                <th className="py-2 px-3 min-w-[105px]">Kode</th>
                <th className="py-2 px-3 min-w-[230px]">Indikator Kinerja (KPI)</th>
                <th className="py-2 px-2.5 min-w-[115px]">Target</th>
                <th className="py-2 px-3 min-w-[155px]">Capaian Aktual</th>
                <th className="py-2 px-3 min-w-[145px]">Progres</th>
                <th className="py-2 px-2.5 text-center min-w-[130px]">Status</th>
                <th className="py-2 px-3 min-w-[240px]">Rekomendasi Tindak Lanjut</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#C2D5CE] dark:divide-[#284756] text-sm leading-snug">
              {report.indicators.map((ind, idx) => {
                const canJump =
                  Boolean(onNavigate) &&
                  Boolean(ind.actionTab) &&
                  canAccessTab(user.role, ind.actionTab!, ind.actionSubTab);
                return (
                  <tr
                    key={ind.id}
                    className={`align-top transition-colors ${
                      idx % 2 === 1
                        ? 'bg-[#F1F6F4]/70 dark:bg-[#14252E] hover:bg-[#D9E8E2]/55 dark:hover:bg-[#1F3845]'
                        : 'hover:bg-[#D9E8E2]/55 dark:hover:bg-[#1F3845]'
                    }`}
                  >
                    <td className="py-2.5 px-3 font-mono text-xs font-semibold text-[#114C5A] dark:text-[#FFC801] whitespace-nowrap">
                      {ind.code}
                    </td>
                    <td className="py-2.5 px-3">
                      <p className="font-semibold text-[#172B36] dark:text-[#F1F6F4]">{ind.title}</p>
                      <p className="text-xs text-[#3C5D68] dark:text-[#96B5AF] mt-0.5">
                        Kategori: {ind.category}
                      </p>
                    </td>
                    <td className="py-2.5 px-2.5 font-semibold text-[#1D3542] dark:text-[#D9E8E2] whitespace-nowrap tabular-nums">
                      {ind.targetLabel}
                    </td>
                    <td className="py-2.5 px-3 tabular-nums">
                      <p className="font-semibold text-[#172B36] dark:text-[#F1F6F4]">
                        {ind.actualLabel}
                      </p>
                      <p className="text-xs text-[#3C5D68] dark:text-[#96B5AF] mt-0.5">
                        {ind.gapLabel}
                      </p>
                    </td>
                    <td className="py-2.5 px-3 tabular-nums">
                      <div className="flex items-center justify-between text-xs font-bold mb-1 text-[#172B36] dark:text-[#F1F6F4]">
                        <span>{ind.attainmentPct}%</span>
                      </div>
                      <div className="w-full h-2 rounded-full bg-[#D9E8E2] dark:bg-[#0F1F28] overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${getProgressBarColor(
                            ind.status
                          )}`}
                          style={{ width: `${ind.attainmentPct}%` }}
                        />
                      </div>
                    </td>
                    <td className="py-2.5 px-2.5 text-center whitespace-nowrap">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-md border text-xs font-semibold ${getKpiStatusBadgeClass(
                          ind.status
                        )}`}
                      >
                        {ind.status}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-xs sm:text-sm text-[#1D3542] dark:text-[#D9E8E2]">
                      <p className="leading-snug">{ind.recommendation}</p>
                      {canJump && ind.actionTab && ind.actionLabel && (
                        <button
                          type="button"
                          onClick={() => onNavigate?.(ind.actionTab!, ind.actionSubTab)}
                          className="mt-1.5 inline-flex items-center gap-1 text-xs font-semibold text-[#114C5A] dark:text-[#FFC801] hover:underline cursor-pointer"
                        >
                          <span>{ind.actionLabel}</span>
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Mobile KPI Cards */}
        <div className="md:hidden divide-y divide-[#C2D5CE] dark:divide-[#284756]">
          {report.indicators.map((ind) => {
            const canJump =
              Boolean(onNavigate) &&
              Boolean(ind.actionTab) &&
              canAccessTab(user.role, ind.actionTab!, ind.actionSubTab);
            return (
              <div key={ind.id} className="p-3.5 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-mono text-xs font-semibold text-[#114C5A] dark:text-[#FFC801]">
                      {ind.code} · {ind.category}
                    </p>
                    <p className="font-semibold text-sm text-[#172B36] dark:text-[#F1F6F4] mt-0.5">
                      {ind.title}
                    </p>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-md border text-xs font-semibold shrink-0 ${getKpiStatusBadgeClass(
                      ind.status
                    )}`}
                  >
                    {ind.status}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs tabular-nums">
                  <div>
                    <span className="text-[#3C5D68] dark:text-[#96B5AF] block">Target</span>
                    <span className="font-semibold text-[#172B36] dark:text-[#F1F6F4]">
                      {ind.targetLabel}
                    </span>
                  </div>
                  <div>
                    <span className="text-[#3C5D68] dark:text-[#96B5AF] block">Aktual</span>
                    <span className="font-semibold text-[#172B36] dark:text-[#F1F6F4]">
                      {ind.actualLabel}
                    </span>
                  </div>
                </div>

                <div className="w-full h-2 rounded-full bg-[#D9E8E2] dark:bg-[#0F1F28] overflow-hidden">
                  <div
                    className={`h-full rounded-full ${getProgressBarColor(ind.status)}`}
                    style={{ width: `${ind.attainmentPct}%` }}
                  />
                </div>

                <p className="text-xs text-[#1D3542] dark:text-[#D9E8E2] leading-snug">
                  {ind.recommendation}
                </p>

                {canJump && ind.actionTab && ind.actionLabel && (
                  <button
                    type="button"
                    onClick={() => onNavigate?.(ind.actionTab!, ind.actionSubTab)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#114C5A] dark:text-[#FFC801] hover:underline cursor-pointer"
                  >
                    <span>{ind.actionLabel}</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Role-Specific Operational Breakdown Table */}
      <div className="no-print sneat-card rounded-[12px] overflow-hidden">
        <div className="px-4 py-3 border-b border-[#C2D5CE] dark:border-[#284756] bg-[#D9E8E2]/45 dark:bg-[#1F3845] flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
          <div>
            <h2 className="font-display font-semibold text-base text-[#172B36] dark:text-[#F1F6F4]">
              {report.breakdownTitle} ({filteredBreakdownRows.length})
            </h2>
            <p className="text-xs text-[#3C5D68] dark:text-[#96B5AF]">{report.breakdownSubtitle}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#3C5D68] dark:text-[#96B5AF] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={breakdownSearch}
                onChange={(e) => setBreakdownSearch(e.target.value)}
                placeholder="Cari rincian..."
                className="pl-8 pr-3 py-1 text-xs rounded-lg sneat-input w-48"
              />
            </div>
            <select
              aria-label="Filter status rincian KPI"
              value={breakdownStatusFilter}
              onChange={(e) => setBreakdownStatusFilter(e.target.value as 'Semua' | KpiStatus)}
              className="px-2.5 py-1 text-xs font-semibold rounded-lg sneat-input"
            >
              <option value="Semua">Semua Status</option>
              <option value="Tercapai">Tercapai</option>
              <option value="Mendekati Target">Mendekati Target</option>
              <option value="Perlu Perhatian">Perlu Perhatian</option>
              <option value="Belum Ada Data">Belum Ada Data</option>
            </select>
          </div>
        </div>

        {filteredBreakdownRows.length === 0 ? (
          <div className="p-8 text-center text-sm text-[#3C5D68] dark:text-[#96B5AF]">
            Tidak ada rincian operasional yang sesuai dengan filter pada periode ini.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="sneat-table-head text-xs font-semibold">
                  <th className="py-2 px-3 min-w-[180px]">{report.breakdownColumns[0]}</th>
                  <th className="py-2 px-3 min-w-[170px]">{report.breakdownColumns[1]}</th>
                  <th className="py-2 px-2.5 min-w-[130px]">{report.breakdownColumns[2]}</th>
                  <th className="py-2 px-2.5 min-w-[130px]">{report.breakdownColumns[3]}</th>
                  <th className="py-2 px-2.5 min-w-[140px]">{report.breakdownColumns[4]}</th>
                  <th className="py-2 px-2.5 text-center min-w-[135px]">
                    {report.breakdownColumns[5]}
                  </th>
                  <th className="py-2 px-3 min-w-[190px]">Catatan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#C2D5CE] dark:divide-[#284756] text-sm leading-snug">
                {filteredBreakdownRows.map((row, idx) => (
                  <tr
                    key={row.id}
                    className={`align-top transition-colors ${
                      idx % 2 === 1
                        ? 'bg-[#F1F6F4]/70 dark:bg-[#14252E] hover:bg-[#D9E8E2]/55 dark:hover:bg-[#1F3845]'
                        : 'hover:bg-[#D9E8E2]/55 dark:hover:bg-[#1F3845]'
                    }`}
                  >
                    <td className="py-2 px-3 font-semibold text-[#172B36] dark:text-[#F1F6F4]">
                      {row.label}
                    </td>
                    <td className="py-2 px-3 text-xs text-[#3C5D68] dark:text-[#96B5AF]">
                      {row.subLabel}
                    </td>
                    <td className="py-2 px-2.5 text-xs sm:text-sm text-[#1D3542] dark:text-[#D9E8E2] tabular-nums">
                      {row.metricA}
                    </td>
                    <td className="py-2 px-2.5 text-xs sm:text-sm font-semibold text-[#172B36] dark:text-[#F1F6F4] tabular-nums">
                      {row.metricB}
                    </td>
                    <td className="py-2 px-2.5 text-xs text-[#1D3542] dark:text-[#D9E8E2] tabular-nums">
                      {row.metricC}
                    </td>
                    <td className="py-2 px-2.5 text-center whitespace-nowrap">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-md border text-xs font-semibold tabular-nums ${getKpiStatusBadgeClass(
                          row.status
                        )}`}
                      >
                        {row.status} ({row.attainmentPct}%)
                      </span>
                    </td>
                    <td className="py-2 px-3 text-xs text-[#3C5D68] dark:text-[#96B5AF]">
                      {row.note}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Print Preview Modal for Official KPI Report */}
      {previewOpen && (
        <div className="print-modal-root fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-[#0F1F28]/70 backdrop-blur-[1px]">
          <div className="print-sheet sneat-card w-full max-w-6xl rounded-[12px] overflow-hidden max-h-[92vh] flex flex-col bg-white dark:bg-[#172B36]">
            <div className="no-print px-4 py-3 border-b border-[#C2D5CE] dark:border-[#284756] flex flex-wrap items-center justify-between gap-2.5">
              <div>
                <h2 className="font-display font-semibold text-base text-[#172B36] dark:text-[#F1F6F4]">
                  Pratinjau Cetak {report.reportTitle}
                </h2>
                <p className="text-xs text-[#3C5D68] dark:text-[#96B5AF]">
                  Format dokumen resmi untuk cetak atau ekspor PDF.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void handleDownloadPdf()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#114C5A] hover:bg-[#0D3C47] dark:bg-[#FFC801] dark:hover:bg-[#E5B400] text-[#F1F6F4] dark:text-[#172B36] text-xs sm:text-sm font-semibold whitespace-nowrap cursor-pointer"
                >
                  <FileDown className="w-3.5 h-3.5" />
                  <span>Unduh PDF KPI</span>
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#9CB8AE] dark:border-[#3A6173] text-xs sm:text-sm font-semibold text-[#172B36] dark:text-[#F1F6F4] hover:bg-[#D9E8E2]/60 dark:hover:bg-[#1F3845] whitespace-nowrap cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Cetak Langsung</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewOpen(false)}
                  aria-label="Tutup pratinjau cetak KPI"
                  className="p-1.5 rounded-lg text-[#3C5D68] dark:text-[#96B5AF] hover:bg-[#D9E8E2]/60 dark:hover:bg-[#1F3845] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-[#D9E8E2]/60 dark:bg-[#0F1F28] print:bg-white print:p-0">
              <div className="bg-white text-[#0F172A] p-6 sm:p-8 rounded-lg border border-[#D4DBE5] shadow-sm max-w-5xl mx-auto font-serif print:border-none print:shadow-none print:p-0 print:max-w-none">
                <ReportKopHeader schoolHeader={schoolHeader} />

                <div className="text-center text-[15px] leading-snug mb-4">
                  <p className="font-bold uppercase">{report.reportTitle}</p>
                  <p>
                    Bidang: {report.domainLabel} &middot; Peran: {report.roleLabel} &middot; Tahun
                    Ajaran {currentPeriod.year} &ndash; Semester {currentPeriod.semester}
                  </p>
                  <p className="text-[12.5px] text-[#334155] mt-0.5">
                    Indeks Pencapaian KPI Keseluruhan: {report.overallAttainmentPct}% (
                    {report.achievedCount}/{report.indicators.length} Indikator Tercapai)
                  </p>
                </div>

                <table className="w-full border-collapse text-[11.5px] border border-[#CBD5E1] font-serif mb-5">
                  <thead>
                    <tr className="bg-[#114C5A] text-white font-bold text-center">
                      <th className="border border-[#CBD5E1] py-2 px-2">Kode</th>
                      <th className="border border-[#CBD5E1] py-2 px-2.5">Indikator KPI</th>
                      <th className="border border-[#CBD5E1] py-2 px-2">Target</th>
                      <th className="border border-[#CBD5E1] py-2 px-2.5">Capaian Aktual</th>
                      <th className="border border-[#CBD5E1] py-2 px-2">Skor</th>
                      <th className="border border-[#CBD5E1] py-2 px-2">Status</th>
                      <th className="border border-[#CBD5E1] py-2 px-2.5">Rekomendasi Tindak Lanjut</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.indicators.map((ind, idx) => (
                      <tr key={ind.id} className={idx % 2 === 1 ? 'bg-[#F8FAFC]' : 'bg-white'}>
                        <td className="border border-[#CBD5E1] py-1.5 px-2 text-center whitespace-nowrap">
                          {ind.code}
                        </td>
                        <td className="border border-[#CBD5E1] py-1.5 px-2.5 text-left">
                          {ind.title}
                        </td>
                        <td className="border border-[#CBD5E1] py-1.5 px-2 text-center whitespace-nowrap">
                          {ind.targetLabel}
                        </td>
                        <td className="border border-[#CBD5E1] py-1.5 px-2.5 text-left">
                          {ind.actualLabel}
                        </td>
                        <td className="border border-[#CBD5E1] py-1.5 px-2 text-center font-bold">
                          {ind.attainmentPct}%
                        </td>
                        <td className="border border-[#CBD5E1] py-1.5 px-2 text-center whitespace-nowrap">
                          {ind.status}
                        </td>
                        <td className="border border-[#CBD5E1] py-1.5 px-2.5 text-left">
                          {ind.recommendation}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                {report.breakdownRows.length > 0 && (
                  <>
                    <p className="font-bold text-[13px] mb-2">{report.breakdownTitle}</p>
                    <table className="w-full border-collapse text-[11px] border border-[#CBD5E1] font-serif mb-6">
                      <thead>
                        <tr className="bg-[#1E3A8A] text-white font-bold text-center">
                          <th className="border border-[#CBD5E1] py-1.5 px-2 w-8">No</th>
                          <th className="border border-[#CBD5E1] py-1.5 px-2">
                            {report.breakdownColumns[0]}
                          </th>
                          <th className="border border-[#CBD5E1] py-1.5 px-2">
                            {report.breakdownColumns[1]}
                          </th>
                          <th className="border border-[#CBD5E1] py-1.5 px-2">
                            {report.breakdownColumns[2]}
                          </th>
                          <th className="border border-[#CBD5E1] py-1.5 px-2">
                            {report.breakdownColumns[3]}
                          </th>
                          <th className="border border-[#CBD5E1] py-1.5 px-2">
                            {report.breakdownColumns[4]}
                          </th>
                          <th className="border border-[#CBD5E1] py-1.5 px-2">
                            {report.breakdownColumns[5]}
                          </th>
                          <th className="border border-[#CBD5E1] py-1.5 px-2">Catatan</th>
                        </tr>
                      </thead>
                      <tbody>
                        {report.breakdownRows.map((row, idx) => (
                          <tr key={row.id} className={idx % 2 === 1 ? 'bg-[#F8FAFC]' : 'bg-white'}>
                            <td className="border border-[#CBD5E1] py-1.5 px-2 text-center">
                              {idx + 1}
                            </td>
                            <td className="border border-[#CBD5E1] py-1.5 px-2 text-left">
                              {row.label}
                            </td>
                            <td className="border border-[#CBD5E1] py-1.5 px-2 text-left">
                              {row.subLabel}
                            </td>
                            <td className="border border-[#CBD5E1] py-1.5 px-2 text-left">
                              {row.metricA}
                            </td>
                            <td className="border border-[#CBD5E1] py-1.5 px-2 text-left">
                              {row.metricB}
                            </td>
                            <td className="border border-[#CBD5E1] py-1.5 px-2 text-left">
                              {row.metricC}
                            </td>
                            <td className="border border-[#CBD5E1] py-1.5 px-2 text-center whitespace-nowrap">
                              {row.status} ({row.attainmentPct}%)
                            </td>
                            <td className="border border-[#CBD5E1] py-1.5 px-2 text-left">
                              {row.note}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </>
                )}

                <div className="grid grid-cols-2 gap-8 pt-6 text-[13px] text-[#0F172A] text-center break-inside-avoid">
                  <div>
                    <p>Mengetahui,</p>
                    <p className="mb-14">Principal</p>
                    <p className="underline underline-offset-2">{schoolHeader.principalName}</p>
                    <p>{schoolHeader.principalNbm}</p>
                  </div>
                  <div>
                    <p>Dicetak {todayFormatted}</p>
                    <p className="mb-14">{report.roleLabel}</p>
                    <p className="underline underline-offset-2">
                      {user.displayName || schoolHeader.coordinatorName || 'Penanggung Jawab'}
                    </p>
                    <p>{formatSignerNbm(user.nip || schoolHeader.coordinatorNbm)}</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
