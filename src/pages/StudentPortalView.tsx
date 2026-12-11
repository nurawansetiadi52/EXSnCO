import React, { useMemo, useState } from 'react';
import { Award, BookOpenCheck, Calendar, Clock, FileDown, FileSpreadsheet, MapPin, Target } from 'lucide-react';
import { SchoolLogo } from '../components/SchoolLogo';
import { resolveExtracurricularIndicators } from '../constants/indicators';
import { exportRoleKpiAsXlsx, getSchoolHeaderSummary } from '../services/exportService';
import {
  generateKokurikulerRaporPdf,
  generateRoleKpiPdf,
  generateStudentRaporPdf,
} from '../services/pdfReportService';
import {
  AcademicPeriod,
  EnrollmentAssessment,
  Extracurricular,
  KokurikulerAssessment,
  KokurikulerProject,
  KokurikulerScale,
  SchoolSetting,
  SignatureStampSetting,
  Student,
  UserProfile,
} from '../types/domain';
import { getPredicateLabel } from '../utils/grading';
import {
  getKokurikulerScaleLabel,
  parseKokurikulerDimension,
  resolveKokurikulerActivities,
} from '../utils/kokurikuler';
import { buildRoleKpiReport } from '../utils/roleKpi';

interface StudentPortalViewProps {
  user: UserProfile;
  schoolSetting: SchoolSetting | null;
  signatureStampSetting?: SignatureStampSetting | null;
  activePeriod: AcademicPeriod;
  linkedStudent: Student | null;
  enrollments: EnrollmentAssessment[];
  extracurriculars: Extracurricular[];
  kokurikulerProjects?: KokurikulerProject[];
  kokurikulerAssessments?: KokurikulerAssessment[];
  staffUsers?: UserProfile[];
}

function getKokurikulerBadgeTone(scale: KokurikulerScale): string {
  switch (scale) {
    case 'SB':
      return 'bg-[#D9E8E2] text-[#114C5A] dark:bg-[#114C5A] dark:text-[#F1F6F4] border-[#9CB8AE] dark:border-[#3A6173]';
    case 'BSH':
      return 'bg-[#FFC801]/25 text-[#172B36] dark:bg-[#FFC801]/20 dark:text-[#FFC801] border-[#E0AD00] dark:border-[#FFC801]/40';
    case 'MB':
      return 'bg-[#FF9932]/25 text-[#172B36] dark:bg-[#FF9932]/20 dark:text-[#FF9932] border-[#E07F1F] dark:border-[#FF9932]/40';
    case 'BB':
      return 'bg-red-50 text-[#DC2626] dark:bg-red-500/15 dark:text-red-300 border-red-200 dark:border-red-500/30';
    default:
      return 'bg-[#F1F6F4] text-[#3C5D68] dark:bg-[#1F3845] dark:text-[#96B5AF] border-[#C2D5CE] dark:border-[#3A6173]';
  }
}

export const StudentPortalView: React.FC<StudentPortalViewProps> = ({
  user,
  schoolSetting,
  signatureStampSetting = null,
  activePeriod,
  linkedStudent,
  enrollments,
  extracurriculars,
  kokurikulerProjects = [],
  kokurikulerAssessments = [],
  staffUsers = [],
}) => {
  const [selectedPeriodId, setSelectedPeriodId] = useState<string>('Semua');
  const curriculumManagerStaff = useMemo(
    () => staffUsers.find((u) => u.role === 'national_curriculum_manager') || null,
    [staffUsers]
  );

  const availablePeriods = useMemo(() => {
    const map = new Map<string, string>();
    map.set(activePeriod.id, activePeriod.name);
    for (const enr of enrollments) {
      map.set(enr.periodId, enr.periodName);
    }
    for (const ass of kokurikulerAssessments) {
      map.set(ass.periodId, ass.periodName);
    }
    return Array.from(map.entries());
  }, [enrollments, kokurikulerAssessments, activePeriod]);

  const filteredEnrollments = useMemo(() => {
    if (selectedPeriodId === 'Semua') return enrollments;
    return enrollments.filter((e) => e.periodId === selectedPeriodId);
  }, [enrollments, selectedPeriodId]);

  const filteredKokurikulerAssessments = useMemo(() => {
    if (selectedPeriodId === 'Semua') return kokurikulerAssessments;
    return kokurikulerAssessments.filter((a) => a.periodId === selectedPeriodId);
  }, [kokurikulerAssessments, selectedPeriodId]);

  const activeClubs = useMemo(
    () => extracurriculars.filter((ek) => ek.isActive),
    [extracurriculars]
  );

  const schoolHeader = getSchoolHeaderSummary(schoolSetting);

  const ekskulKpiReport = useMemo(
    () =>
      buildRoleKpiReport({
        domain: 'ekskul',
        user,
        targetRole: 'siswa',
        period: activePeriod,
        students: linkedStudent ? [linkedStudent] : [],
        extracurriculars,
        enrollments,
        kokurikulerProjects: [],
        kokurikulerAssessments: [],
        classes: [],
        staffUsers: [],
        scopedStudentId: linkedStudent?.id || user.studentId,
      }),
    [user, activePeriod, linkedStudent, extracurriculars, enrollments]
  );

  const kokurikulerKpiReport = useMemo(
    () =>
      buildRoleKpiReport({
        domain: 'kokurikuler',
        user,
        targetRole: 'siswa',
        period: activePeriod,
        students: linkedStudent ? [linkedStudent] : [],
        extracurriculars: [],
        enrollments: [],
        kokurikulerProjects,
        kokurikulerAssessments,
        classes: [],
        staffUsers: [],
        scopedStudentId: linkedStudent?.id || user.studentId,
      }),
    [user, activePeriod, linkedStudent, kokurikulerProjects, kokurikulerAssessments]
  );

  return (
    <div className="space-y-4">
      {/* Student Identity Card */}
      <div className="sneat-card rounded-[12px] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3.5">
          <SchoolLogo size="lg" />
          <div>
            <p className="text-xs font-semibold text-[#114C5A] dark:text-[#FFC801]">
              {schoolHeader.schoolName}
            </p>
            <p className="text-xs text-[#3C5D68] dark:text-[#96B5AF] mt-0.5 tabular-nums">
              Alamat : {schoolHeader.address} · Telp/ WA : {schoolHeader.phone}
            </p>
            <h2 className="font-display font-semibold text-base text-[#172B36] dark:text-[#F1F6F4] mt-1">
              {linkedStudent ? linkedStudent.fullName : user.displayName}
            </h2>
            {linkedStudent ? (
              <p className="text-xs text-[#1D3542] dark:text-[#D9E8E2] tabular-nums mt-0.5">
                NIS {linkedStudent.nis}
                {linkedStudent.nisn ? ` · NISN ${linkedStudent.nisn}` : ''} · Kelas{' '}
                {linkedStudent.className} · Status {linkedStudent.status}
              </p>
            ) : (
              <p className="text-xs font-medium text-[#DC2626] dark:text-red-400 mt-0.5">
                Akun ini belum ditautkan ke NIS siswa oleh Admin Sekolah. Silakan hubungi operator
                sekolah untuk melihat hasil nilai pribadi Anda.
              </p>
            )}
          </div>
        </div>

        <div className="shrink-0 flex flex-wrap items-center gap-2">
          <select
            value={selectedPeriodId}
            onChange={(e) => setSelectedPeriodId(e.target.value)}
            className="px-2.5 py-1.5 text-sm rounded-lg sneat-input"
          >
            <option value="Semua">Semua Semester</option>
            {availablePeriods.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={filteredEnrollments.length === 0}
            onClick={() => {
              void generateStudentRaporPdf({
                rows: filteredEnrollments,
                schoolSetting,
                signatureStampSetting,
                period: activePeriod,
                curriculumFormat: 'Kurikulum Merdeka',
                supervisorName: curriculumManagerStaff?.displayName,
                supervisorNip: curriculumManagerStaff?.nip,
                students: linkedStudent ? [linkedStudent] : [],
                filenamePrefix: 'rapor_ekskul_siswa',
                extracurriculars,
              });
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#114C5A] hover:bg-[#0D3C47] dark:bg-[#FFC801] dark:hover:bg-[#E5B400] disabled:opacity-50 text-[#F1F6F4] dark:text-[#172B36] text-sm font-semibold whitespace-nowrap cursor-pointer"
          >
            <FileDown className="w-4 h-4" />
            <span>Unduh Rapor PDF</span>
          </button>
        </div>
      </div>

      {/* Personal Student KPI Report: Ekstrakurikuler */}
      <div className="sneat-card rounded-[12px] p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-2.5 border-b border-[#C2D5CE] dark:border-[#284756]">
          <div>
            <div className="flex items-center gap-2">
              <Target className="w-4 h-4 text-[#114C5A] dark:text-[#FFC801]" />
              <h2 className="font-display font-semibold text-base text-[#172B36] dark:text-[#F1F6F4]">
                Laporan KPI Ekstrakurikuler Peserta Didik ({activePeriod.name})
              </h2>
            </div>
            <p className="text-xs text-[#3C5D68] dark:text-[#96B5AF] mt-0.5 tabular-nums">
              Indeks KPI Ekskul:{' '}
              <strong className="text-[#114C5A] dark:text-[#FFC801]">
                {ekskulKpiReport.overallAttainmentPct}%
              </strong>{' '}
              · {ekskulKpiReport.achievedCount} dari {ekskulKpiReport.indicators.length} target
              tercapai
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                const safeDate = new Date().toISOString().slice(0, 10);
                exportRoleKpiAsXlsx(
                  ekskulKpiReport,
                  `laporan_kpi_ekskul_siswa_${activePeriod.year}_${safeDate}.xlsx`
                );
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#9CB8AE] dark:border-[#3A6173] bg-white dark:bg-[#1F3845] hover:bg-[#D9E8E2]/60 dark:hover:bg-[#254352] text-xs font-semibold text-[#172B36] dark:text-[#F1F6F4] whitespace-nowrap cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-[#114C5A] dark:text-[#FFC801]" />
              <span>Export KPI Ekskul Excel</span>
            </button>
            <button
              type="button"
              onClick={() => {
                void generateRoleKpiPdf({
                  report: ekskulKpiReport,
                  schoolSetting,
                  period: activePeriod,
                  signerName: linkedStudent?.fullName || user.displayName,
                  signerNip: linkedStudent?.nis || '',
                });
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#9CB8AE] dark:border-[#3A6173] bg-[#D9E8E2] dark:bg-[#114C5A] hover:bg-[#C6DDD4] dark:hover:bg-[#165E6F] text-xs font-semibold text-[#114C5A] dark:text-[#F1F6F4] whitespace-nowrap cursor-pointer"
            >
              <FileDown className="w-3.5 h-3.5" />
              <span>Unduh KPI Ekskul PDF</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-2.5">
          {ekskulKpiReport.indicators.map((ind) => {
            const barTone =
              ind.status === 'Tercapai'
                ? 'bg-[#114C5A] dark:bg-[#FFC801]'
                : ind.status === 'Mendekati Target'
                ? 'bg-[#E0AD00] dark:bg-[#FFC801]'
                : ind.status === 'Perlu Perhatian'
                ? 'bg-[#FF9932]'
                : 'bg-[#9CB8AE] dark:bg-[#3A6173]';
            return (
              <div
                key={ind.id}
                className="rounded-lg border border-[#C2D5CE] dark:border-[#284756] p-3 flex flex-col justify-between gap-2"
              >
                <div>
                  <div className="flex items-center justify-between gap-1 text-[11px] font-semibold">
                    <span className="text-[#3C5D68] dark:text-[#96B5AF]">{ind.category}</span>
                    <span className="text-[#114C5A] dark:text-[#FFC801] tabular-nums">
                      {ind.attainmentPct}%
                    </span>
                  </div>
                  <p className="text-xs font-semibold text-[#172B36] dark:text-[#F1F6F4] mt-1 leading-snug">
                    {ind.title}
                  </p>
                </div>
                <div className="space-y-1.5">
                  <div className="w-full h-1.5 rounded-full bg-[#D9E8E2] dark:bg-[#0F1F28] overflow-hidden">
                    <div
                      className={`h-full rounded-full ${barTone}`}
                      style={{ width: `${ind.attainmentPct}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between gap-1 text-[11px] tabular-nums text-[#3C5D68] dark:text-[#96B5AF]">
                    <span>{ind.actualLabel}</span>
                    <span>Target {ind.targetLabel}</span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* My Extracurricular Attendance & Grades */}
      <div className="sneat-card rounded-[12px] p-4">
        <div className="flex items-center justify-between gap-3 mb-3">
          <div>
            <h2 className="font-display font-semibold text-base text-[#172B36] dark:text-[#F1F6F4]">
              Rekap Kehadiran & Penilaian Ekstrakurikuler
            </h2>
            <p className="text-xs text-[#3C5D68] dark:text-[#96B5AF] mt-0.5">
              Ringkasan keaktifan, predikat, dan deskripsi capaian per semester.
            </p>
          </div>
        </div>

        {filteredEnrollments.length === 0 ? (
          <div className="py-10 text-center">
            <Award className="w-8 h-8 text-[#3C5D68] dark:text-[#96B5AF] mx-auto mb-2" />
            <p className="text-sm font-medium text-[#172B36] dark:text-[#F1F6F4]">
              Belum Ada Catatan Penilaian Ekstrakurikuler
            </p>
            <p className="text-xs text-[#3C5D68] dark:text-[#96B5AF] mt-1">
              Hasil kehadiran dan predikat akan tampil di sini setelah pembina menginput penilaian.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredEnrollments.map((item) => {
              let predTone =
                'bg-[#F1F6F4] text-[#3C5D68] dark:bg-[#1F3845] dark:text-[#96B5AF] border-[#C2D5CE] dark:border-[#3A6173]';
              if (item.predicate === 'A') {
                predTone =
                  'bg-[#D9E8E2] text-[#114C5A] dark:bg-[#114C5A] dark:text-[#F1F6F4] border-[#9CB8AE] dark:border-[#3A6173]';
              } else if (item.predicate === 'B') {
                predTone =
                  'bg-[#FFC801]/25 text-[#172B36] dark:bg-[#FFC801]/20 dark:text-[#FFC801] border-[#E0AD00] dark:border-[#FFC801]/40';
              } else if (item.predicate === 'C') {
                predTone =
                  'bg-[#FF9932]/25 text-[#172B36] dark:bg-[#FF9932]/20 dark:text-[#FF9932] border-[#E07F1F] dark:border-[#FF9932]/40';
              } else if (item.predicate === 'D') {
                predTone =
                  'bg-red-50 text-[#DC2626] dark:bg-red-500/15 dark:text-red-300 border-red-200 dark:border-red-500/30';
              }

              const club = extracurriculars.find((ek) => ek.id === item.ekskulId);
              const indicators = resolveExtracurricularIndicators(
                item.ekskulName,
                club?.indicators
              );
              const hasIndicatorScores = indicators.some(
                (ind) => Number(item.indicatorScores?.[ind] ?? 0) > 0
              );

              return (
                <div
                  key={`${item.ekskulId}_${item.id}`}
                  className="p-3.5 rounded-lg border border-[#C2D5CE] dark:border-[#284756] space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-xs text-[#3C5D68] dark:text-[#96B5AF]">
                        {item.periodName} · {item.status}
                      </p>
                      <h3 className="font-display font-semibold text-base text-[#172B36] dark:text-[#F1F6F4]">
                        {item.ekskulName}
                      </h3>
                    </div>
                    <div className={`px-2.5 py-1 rounded-lg border text-center ${predTone}`}>
                      <p className="font-display font-bold text-xs leading-tight">
                        {item.predicate} · {getPredicateLabel(item.predicate)}
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3 text-sm pt-2 border-t border-[#C2D5CE] dark:border-[#284756]">
                    <div>
                      <span className="text-xs text-[#3C5D68] dark:text-[#96B5AF] block">
                        Kehadiran Latihan
                      </span>
                      <span className="tabular-nums font-semibold text-[#172B36] dark:text-[#F1F6F4]">
                        {item.attendanceCount} / {item.totalMeetings} sesi ({item.scoreAttendance}%)
                      </span>
                      <span className="block text-xs tabular-nums text-[#3C5D68] dark:text-[#96B5AF] mt-0.5">
                        Sakit {item.sickCount ?? 0} · Izin {item.permissionCount ?? 0} · Alpha{' '}
                        {item.alphaCount ?? 0}
                      </span>
                    </div>
                    <div>
                      <span className="text-xs text-[#3C5D68] dark:text-[#96B5AF] block">
                        Nilai Rata-Rata
                      </span>
                      <span className="tabular-nums font-semibold text-[#172B36] dark:text-[#F1F6F4]">
                        {item.finalScore > 0 ? item.finalScore.toFixed(1) : 'Penilaian Predikat'}
                      </span>
                    </div>
                  </div>

                  {hasIndicatorScores && (
                    <div className="pt-2 border-t border-[#C2D5CE] dark:border-[#284756]">
                      <p className="text-xs font-semibold text-[#3C5D68] dark:text-[#96B5AF] mb-1">
                        Indikator Penilaian
                      </p>
                      <div className="space-y-1">
                        {indicators.map((indicator) => {
                          const val = Number(item.indicatorScores?.[indicator] ?? 0);
                          return (
                            <div
                              key={indicator}
                              className="flex items-center justify-between gap-2 text-sm"
                            >
                              <span className="text-[#1D3542] dark:text-[#D9E8E2] truncate">
                                {indicator}
                              </span>
                              <span className="tabular-nums font-semibold text-[#172B36] dark:text-[#F1F6F4] shrink-0">
                                {val > 0 ? val : '-'}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {item.description && (
                    <p className="text-xs text-[#1D3542] dark:text-[#D9E8E2] leading-snug pt-2 border-t border-[#C2D5CE] dark:border-[#284756]">
                      {item.description}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Personal Student KPI Report: Kokurikuler */}
      <div className="sneat-card rounded-[12px] p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-2.5 border-b border-[#C2D5CE] dark:border-[#284756]">
          <div>
            <div className="flex items-center gap-2">
              <Target className="w-4 h-4 text-[#114C5A] dark:text-[#FF9932]" />
              <h2 className="font-display font-semibold text-base text-[#172B36] dark:text-[#F1F6F4]">
                Laporan KPI Kokurikuler Peserta Didik ({activePeriod.name})
              </h2>
            </div>
            <p className="text-xs text-[#3C5D68] dark:text-[#96B5AF] mt-0.5 tabular-nums">
              Indeks KPI Kokurikuler:{' '}
              <strong className="text-[#114C5A] dark:text-[#FFC801]">
                {kokurikulerKpiReport.overallAttainmentPct}%
              </strong>{' '}
              · {kokurikulerKpiReport.achievedCount} dari {kokurikulerKpiReport.indicators.length}{' '}
              target tercapai
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                const safeDate = new Date().toISOString().slice(0, 10);
                exportRoleKpiAsXlsx(
                  kokurikulerKpiReport,
                  `laporan_kpi_kokurikuler_siswa_${activePeriod.year}_${safeDate}.xlsx`
                );
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#9CB8AE] dark:border-[#3A6173] bg-white dark:bg-[#1F3845] hover:bg-[#D9E8E2]/60 dark:hover:bg-[#254352] text-xs font-semibold text-[#172B36] dark:text-[#F1F6F4] whitespace-nowrap cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-[#114C5A] dark:text-[#FF9932]" />
              <span>Export KPI Kokurikuler Excel</span>
            </button>
            <button
              type="button"
              onClick={() => {
                void generateRoleKpiPdf({
                  report: kokurikulerKpiReport,
                  schoolSetting,
                  period: activePeriod,
                  signerName: linkedStudent?.fullName || user.displayName,
                  signerNip: linkedStudent?.nis || '',
                });
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#FF9932]/60 bg-[#FF9932]/20 hover:bg-[#FF9932]/30 dark:bg-[#FF9932]/20 dark:text-[#FF9932] text-xs font-semibold text-[#172B36] whitespace-nowrap cursor-pointer"
            >
              <FileDown className="w-3.5 h-3.5" />
              <span>Unduh KPI Kokurikuler PDF</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-2.5">
          {kokurikulerKpiReport.indicators.map((ind) => {
            const barTone =
              ind.status === 'Tercapai'
                ? 'bg-[#114C5A] dark:bg-[#FFC801]'
                : ind.status === 'Mendekati Target'
                ? 'bg-[#E0AD00] dark:bg-[#FFC801]'
                : ind.status === 'Perlu Perhatian'
                ? 'bg-[#FF9932]'
                : 'bg-[#9CB8AE] dark:bg-[#3A6173]';
            return (
              <div
                key={ind.id}
                className="rounded-lg border border-[#C2D5CE] dark:border-[#284756] p-3 flex flex-col justify-between gap-2"
              >
                <div>
                  <div className="flex items-center justify-between gap-1 text-[11px] font-semibold">
                    <span className="text-[#3C5D68] dark:text-[#96B5AF]">{ind.category}</span>
                    <span className="text-[#114C5A] dark:text-[#FFC801] tabular-nums">
                      {ind.attainmentPct}%
                    </span>
                  </div>
                  <p className="text-xs font-semibold text-[#172B36] dark:text-[#F1F6F4] mt-1 leading-snug">
                    {ind.title}
                  </p>
                </div>
                <div className="space-y-1.5">
                  <div className="w-full h-1.5 rounded-full bg-[#D9E8E2] dark:bg-[#0F1F28] overflow-hidden">
                    <div
                      className={`h-full rounded-full ${barTone}`}
                      style={{ width: `${ind.attainmentPct}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between gap-1 text-[11px] tabular-nums text-[#3C5D68] dark:text-[#96B5AF]">
                    <span>{ind.actualLabel}</span>
                    <span>Target {ind.targetLabel}</span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Rapor Projek Kokurikuler (e-Rapor) */}
      <div className="sneat-card rounded-[12px] p-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-3">
          <div>
            <h2 className="font-display font-semibold text-base text-[#172B36] dark:text-[#F1F6F4] flex items-center gap-2">
              <BookOpenCheck className="w-4 h-4 text-[#114C5A] dark:text-[#FF9932] shrink-0" />
              <span>Rapor Projek Kokurikuler (e-Rapor)</span>
            </h2>
            <p className="text-xs text-[#3C5D68] dark:text-[#96B5AF] mt-0.5">
              Capaian dimensi profil lulusan (BB · MB · BSH · SB) dan catatan proses per projek.
            </p>
          </div>
          <button
            type="button"
            disabled={filteredKokurikulerAssessments.length === 0}
            onClick={() => {
              void generateKokurikulerRaporPdf({
                assessments: filteredKokurikulerAssessments,
                projects: kokurikulerProjects,
                schoolSetting,
                signatureStampSetting,
                period: activePeriod,
                filenamePrefix: 'rapor_kokurikuler_siswa',
              });
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#9CB8AE] dark:border-[#3A6173] bg-white dark:bg-[#1F3845] hover:bg-[#D9E8E2]/60 dark:hover:bg-[#254352] disabled:opacity-50 text-[#172B36] dark:text-[#F1F6F4] text-xs font-semibold whitespace-nowrap self-start sm:self-center cursor-pointer"
          >
            <FileDown className="w-3.5 h-3.5 text-[#114C5A] dark:text-[#FF9932]" />
            <span>Unduh Rapor Kokurikuler PDF</span>
          </button>
        </div>

        {filteredKokurikulerAssessments.length === 0 ? (
          <div className="py-8 text-center">
            <BookOpenCheck className="w-7 h-7 text-[#3C5D68] dark:text-[#96B5AF] mx-auto mb-2" />
            <p className="text-sm font-medium text-[#172B36] dark:text-[#F1F6F4]">
              Belum Ada Catatan Penilaian Kokurikuler
            </p>
            <p className="text-xs text-[#3C5D68] dark:text-[#96B5AF] mt-1">
              Capaian dimensi projek kokurikuler akan tampil di sini setelah fasilitator menginput penilaian.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {filteredKokurikulerAssessments.map((item) => {
              const project = kokurikulerProjects.find((p) => p.id === item.projectId);
              const activities = resolveKokurikulerActivities(project);
              const dims = project?.dimensions?.length
                ? project.dimensions
                : Object.keys(item.dimensionScores || {});
              const badgeTone = getKokurikulerBadgeTone(item.overallPredicate);

              return (
                <div
                  key={`${item.projectId}_${item.id}`}
                  className="p-3.5 rounded-lg border border-[#C2D5CE] dark:border-[#284756] space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs text-[#3C5D68] dark:text-[#96B5AF]">
                        {item.periodName} · {item.phase} · {item.status}
                      </p>
                      <h3 className="font-display font-semibold text-base text-[#172B36] dark:text-[#F1F6F4] leading-snug">
                        {item.projectTitle}
                      </h3>
                      <p className="text-xs text-[#9A4A00] dark:text-[#FF9932] font-medium mt-0.5">
                        Tema: {item.projectTheme}
                      </p>
                    </div>
                    <div className={`px-2.5 py-1 rounded-lg border text-center shrink-0 ${badgeTone}`}>
                      <p className="font-display font-bold text-xs leading-tight">
                        {item.overallPredicate} · {getKokurikulerScaleLabel(item.overallPredicate)}
                      </p>
                    </div>
                  </div>

                  {activities.length <= 1 ? (
                    (activities[0]?.finalGoal || project?.description) && (
                      <p className="text-xs text-[#1D3542] dark:text-[#D9E8E2] leading-snug">
                        <span className="font-semibold text-[#172B36] dark:text-[#F1F6F4]">
                          Tujuan Akhir:{' '}
                        </span>
                        {activities[0]?.finalGoal || project?.description}
                      </p>
                    )
                  ) : (
                    <div className="space-y-1 text-xs">
                      <p className="font-semibold text-[#3C5D68] dark:text-[#96B5AF]">
                        Daftar Nama Kegiatan & Tujuan Akhir
                      </p>
                      {activities.map((act, actIdx) => (
                        <div
                          key={`${item.id}_act_${actIdx}`}
                          className="rounded border border-[#C2D5CE] dark:border-[#284756] px-2.5 py-1.5"
                        >
                          <p className="font-semibold text-[#172B36] dark:text-[#F1F6F4]">
                            {actIdx + 1}. {act.name}
                          </p>
                          {act.finalGoal && (
                            <p className="text-[#3C5D68] dark:text-[#D9E8E2] mt-0.5">
                              Tujuan Akhir: {act.finalGoal}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {dims.length > 0 && (
                    <div className="pt-2 border-t border-[#C2D5CE] dark:border-[#284756] space-y-1.5">
                      <p className="text-xs font-semibold text-[#3C5D68] dark:text-[#96B5AF]">
                        Capaian Dimensi & Sub-Elemen
                      </p>
                      {dims.map((rawDim) => {
                        const parsed = parseKokurikulerDimension(rawDim);
                        const score = item.dimensionScores?.[rawDim] || '-';
                        return (
                          <div
                            key={rawDim}
                            className="flex items-start justify-between gap-2 text-xs py-1 border-b last:border-b-0 border-[#D9E8E2] dark:border-[#284756]"
                          >
                            <div className="min-w-0">
                              <p className="font-semibold text-[#172B36] dark:text-[#F1F6F4]">
                                {parsed.dimension}
                              </p>
                              <p className="text-[#3C5D68] dark:text-[#96B5AF]">
                                {parsed.subElement}
                              </p>
                            </div>
                            <span
                              className={`px-2 py-0.5 rounded border text-xs font-bold shrink-0 ${getKokurikulerBadgeTone(
                                score
                              )}`}
                            >
                              {score}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {item.processNote && (
                    <div className="pt-2 border-t border-[#C2D5CE] dark:border-[#284756]">
                      <p className="text-xs font-semibold text-[#3C5D68] dark:text-[#96B5AF] mb-0.5">
                        Catatan Proses
                      </p>
                      <p className="text-xs text-[#1D3542] dark:text-[#D9E8E2] leading-snug">
                        {item.processNote}
                      </p>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* School Extracurricular Schedule */}
      <div className="sneat-card rounded-[12px] p-4">
        <div className="flex items-center gap-2 mb-0.5">
          <Calendar className="w-4 h-4 text-[#114C5A] dark:text-[#FFC801]" />
          <h2 className="font-display font-semibold text-base text-[#172B36] dark:text-[#F1F6F4]">
            Jadwal Kegiatan Ekstrakurikuler Sekolah
          </h2>
        </div>
        <p className="text-xs text-[#3C5D68] dark:text-[#96B5AF] mb-3">
          Daftar ekstrakurikuler aktif beserta pembina dan lokasi latihan.
        </p>

        {activeClubs.length === 0 ? (
          <p className="text-sm text-[#3C5D68] dark:text-[#96B5AF] py-6 text-center">
            Belum ada jadwal ekstrakurikuler yang dipublikasikan.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
            {activeClubs.map((ek) => (
              <div
                key={ek.id}
                className="p-3.5 rounded-lg border border-[#C2D5CE] dark:border-[#284756] space-y-1.5"
              >
                <p className="text-xs text-[#3C5D68] dark:text-[#96B5AF]">{ek.category}</p>
                <h3 className="font-display font-semibold text-base text-[#172B36] dark:text-[#F1F6F4]">
                  {ek.name}
                </h3>
                <p className="text-sm text-[#1D3542] dark:text-[#D9E8E2] line-clamp-2">
                  {ek.description || 'Kegiatan pengembangan minat dan bakat siswa.'}
                </p>
                <div className="pt-1.5 space-y-1 text-xs text-[#1D3542] dark:text-[#D9E8E2]">
                  <p className="flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-[#114C5A] dark:text-[#FFC801] shrink-0" />
                    <span>{ek.schedule}</span>
                  </p>
                  <p className="flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-[#114C5A] dark:text-[#FFC801] shrink-0" />
                    <span>{ek.location || 'Lingkungan Sekolah'}</span>
                  </p>
                  <p className="text-xs text-[#3C5D68] dark:text-[#96B5AF] pt-0.5">
                    Pembina: {ek.pembinaName}
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
