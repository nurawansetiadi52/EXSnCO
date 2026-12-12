import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  Clock,
  Compass,
  Keyboard,
  Lightbulb,
  RotateCcw,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import {
  GUIDE_CATEGORY_OPTIONS,
  ROLE_GUIDE_PROFILES,
  type GuideCategory,
  type UserGuideStep,
} from '../constants/userGuide';
import { getSchoolHeaderSummary } from '../services/exportService';
import {
  AcademicPeriod,
  ActiveTab,
  KokurikulerSubTab,
  ReportsSubTab,
  SchoolSetting,
  UserProfile,
  UserRole,
} from '../types/domain';
import { canAccessTab, getRoleDisplayLabel } from '../utils/rbac';

interface UserGuideViewProps {
  user: UserProfile;
  schoolSetting: SchoolSetting | null;
  activePeriod: AcademicPeriod;
  onNavigate: (
    tab: ActiveTab,
    kokurikulerSubTab?: KokurikulerSubTab,
    reportsSubTab?: ReportsSubTab
  ) => void;
  onNotify: (msg: string) => void;
}

const GUIDE_ROLE_ORDER: UserRole[] = [
  'super_admin',
  'admin',
  'extracurricular_division',
  'national_curriculum_manager',
  'pembina',
  'wali_kelas',
  'siswa',
];

function getStorageKey(role: UserRole): string {
  return `siska_guide_completed_v1_${role}`;
}

function readCompletedStepIds(role: UserRole): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(getStorageKey(role));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export const UserGuideView: React.FC<UserGuideViewProps> = ({
  user,
  schoolSetting,
  activePeriod,
  onNavigate,
  onNotify,
}) => {
  const [selectedGuideRole, setSelectedGuideRole] = useState<UserRole>(user.role);
  const [categoryFilter, setCategoryFilter] = useState<GuideCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [completedIds, setCompletedIds] = useState<string[]>(() =>
    readCompletedStepIds(user.role)
  );
  const [activeStepId, setActiveStepId] = useState<string>(
    () => ROLE_GUIDE_PROFILES[user.role].steps[0]?.id || ''
  );

  // Sync guide role when previewing or switching actual logged-in role
  useEffect(() => {
    setSelectedGuideRole(user.role);
    setCategoryFilter('all');
    setSearchQuery('');
  }, [user.role]);

  useEffect(() => {
    setCompletedIds(readCompletedStepIds(selectedGuideRole));
    const firstStep = ROLE_GUIDE_PROFILES[selectedGuideRole].steps[0];
    setActiveStepId(firstStep?.id || '');
    setCategoryFilter('all');
  }, [selectedGuideRole]);

  const roleProfile = ROLE_GUIDE_PROFILES[selectedGuideRole];
  const allRoleSteps = roleProfile.steps;

  const availableCategories = useMemo(() => {
    const present = new Set(allRoleSteps.map((s) => s.category));
    return GUIDE_CATEGORY_OPTIONS.filter(
      (opt) => opt.id === 'all' || present.has(opt.id)
    );
  }, [allRoleSteps]);

  const filteredSteps = useMemo<UserGuideStep[]>(() => {
    const q = searchQuery.trim().toLowerCase();
    return allRoleSteps.filter((step) => {
      const matchCategory = categoryFilter === 'all' || step.category === categoryFilter;
      if (!matchCategory) return false;
      if (!q) return true;
      const haystack = [
        step.title,
        step.summary,
        step.menuPath,
        step.categoryLabel,
        ...step.instructions.map((i) => `${i.title} ${i.detail}`),
        ...step.tips,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [allRoleSteps, categoryFilter, searchQuery]);

  // Keep activeStepId valid when filtering
  useEffect(() => {
    if (filteredSteps.length === 0) return;
    if (!filteredSteps.some((s) => s.id === activeStepId)) {
      setActiveStepId(filteredSteps[0].id);
    }
  }, [filteredSteps, activeStepId]);

  const activeStepIndex = filteredSteps.findIndex((s) => s.id === activeStepId);
  const activeStep =
    activeStepIndex >= 0 ? filteredSteps[activeStepIndex] : filteredSteps[0] || null;

  const overallStepNumber = activeStep
    ? allRoleSteps.findIndex((s) => s.id === activeStep.id) + 1
    : 0;

  const completedSet = useMemo(() => new Set(completedIds), [completedIds]);
  const completedCount = useMemo(
    () => allRoleSteps.filter((s) => completedSet.has(s.id)).length,
    [allRoleSteps, completedSet]
  );
  const progressPct =
    allRoleSteps.length > 0 ? Math.round((completedCount / allRoleSteps.length) * 100) : 0;

  const persistCompleted = (nextIds: string[]) => {
    setCompletedIds(nextIds);
    try {
      localStorage.setItem(getStorageKey(selectedGuideRole), JSON.stringify(nextIds));
    } catch {
      // Ignore storage quota errors
    }
  };

  const toggleStepCompleted = (stepId: string) => {
    if (completedSet.has(stepId)) {
      persistCompleted(completedIds.filter((id) => id !== stepId));
    } else {
      persistCompleted([...completedIds, stepId]);
    }
  };

  const handleCompleteAndNext = () => {
    if (!activeStep) return;
    if (!completedSet.has(activeStep.id)) {
      persistCompleted([...completedIds, activeStep.id]);
    }
    if (activeStepIndex >= 0 && activeStepIndex < filteredSteps.length - 1) {
      setActiveStepId(filteredSteps[activeStepIndex + 1].id);
    } else {
      onNotify(`Seluruh langkah panduan ${getRoleDisplayLabel(selectedGuideRole)} selesai ditandai.`);
    }
  };

  const handleResetProgress = () => {
    persistCompleted([]);
    if (allRoleSteps[0]) {
      setActiveStepId(allRoleSteps[0].id);
    }
    onNotify('Progres checklist panduan telah diatur ulang.');
  };

  const isStaff = user.role !== 'siswa';
  const schoolHeader = getSchoolHeaderSummary(schoolSetting);
  const canJumpToActiveStep = Boolean(
    activeStep?.targetTab &&
      canAccessTab(user.role, activeStep.targetTab, activeStep.targetSubTab)
  );

  return (
    <div className="space-y-5">
      {/* 1. Header Card + Progress Tracker + Filters */}
      <div className="vuexy-card rounded-[12px] p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
          <div className="space-y-1.5 min-w-0">
            <p className="text-xs font-semibold text-[#7367F0] dark:text-[#9E95F5]">
              Panduan Interaktif · {schoolHeader.schoolName} · {activePeriod.name}
            </p>
            <h2 className="font-display font-bold text-xl text-[#2F2B3D] dark:text-[#E1DEF5] leading-tight">
              {roleProfile.title}
            </h2>
            <p className="text-sm text-[#6D6B77] dark:text-[#9699B5] max-w-3xl leading-snug">
              {roleProfile.subtitle}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {isStaff && (
              <div className="flex items-center gap-2">
                <label
                  htmlFor="guide-role-select"
                  className="text-xs font-semibold text-[#6D6B77] dark:text-[#9699B5] whitespace-nowrap"
                >
                  Panduan Role:
                </label>
                <select
                  id="guide-role-select"
                  value={selectedGuideRole}
                  onChange={(e) => setSelectedGuideRole(e.target.value as UserRole)}
                  className="px-3 py-1.5 text-xs font-semibold rounded-lg sneat-input cursor-pointer"
                >
                  {GUIDE_ROLE_ORDER.map((r) => (
                    <option key={r} value={r}>
                      {getRoleDisplayLabel(r)}
                      {r === user.role ? ' (Role Anda)' : ''}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {completedCount > 0 && (
              <button
                type="button"
                onClick={handleResetProgress}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#D8D6DE] dark:border-[#434968] bg-white dark:bg-[#373B53]/50 hover:bg-[#F3F2F7] dark:hover:bg-[#373B53] text-xs font-semibold text-[#444050] dark:text-[#CFCBE4] transition-colors cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Checklist</span>
              </button>
            )}
          </div>
        </div>

        {/* Progress Bar */}
        <div className="rounded-[10px] bg-[#F8F7FA] dark:bg-[#25293C] px-4 py-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-[#2F2B3D] dark:text-[#E1DEF5]">
              Progres Checklist Panduan ({getRoleDisplayLabel(selectedGuideRole)})
            </span>
            <span className="font-semibold text-[#7367F0] dark:text-[#9E95F5] tabular-nums">
              {completedCount} dari {allRoleSteps.length} langkah selesai ({progressPct}%)
            </span>
          </div>
          <div className="h-2 w-full rounded-full bg-[#E6E6EC] dark:bg-[#373B53] overflow-hidden">
            <div
              className="h-full rounded-full bg-[#7367F0] transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        {/* Search + Category Pills */}
        <div className="pt-1 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#F3F2F7] dark:bg-[#25293C] self-start">
            {availableCategories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategoryFilter(cat.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  categoryFilter === cat.id
                    ? 'bg-[#7367F0] text-white shadow-xs'
                    : 'text-[#6D6B77] dark:text-[#9699B5] hover:text-[#2F2B3D] dark:hover:text-[#E1DEF5]'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>

          <div className="relative w-full lg:w-72">
            <Search className="w-4 h-4 text-[#6D6B77] dark:text-[#9699B5] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari langkah (misal: stempel, KPI, PDF)..."
              className="w-full pl-9 pr-8 py-1.5 text-sm rounded-lg sneat-input"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Bersihkan pencarian panduan"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#6D6B77] hover:text-[#2F2B3D] dark:hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* 2. Interactive 2-Column Step-by-Step Workspace */}
      {filteredSteps.length === 0 || !activeStep ? (
        <div className="vuexy-card rounded-[12px] p-10 text-center space-y-3">
          <p className="text-sm text-[#6D6B77] dark:text-[#9699B5]">
            Tidak ditemukan langkah panduan yang cocok dengan pencarian "{searchQuery}".
          </p>
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setCategoryFilter('all');
            }}
            className="px-4 py-2 rounded-lg bg-[#7367F0] hover:bg-[#685DD8] text-white text-xs font-semibold cursor-pointer"
          >
            Tampilkan Semua Langkah
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left Rail: Numbered Stepper List */}
          <aside className="lg:col-span-4 vuexy-card rounded-[12px] p-3 space-y-1.5">
            <div className="px-2.5 py-1.5 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-[#8E8A99] dark:text-[#7E829D]">
              <span>Urutan Langkah</span>
              <span className="tabular-nums">{filteredSteps.length} langkah</span>
            </div>

            <div className="space-y-1">
              {filteredSteps.map((step) => {
                const isSelected = step.id === activeStep.id;
                const isDone = completedSet.has(step.id);
                const stepNum = allRoleSteps.findIndex((s) => s.id === step.id) + 1;

                return (
                  <div
                    key={step.id}
                    className={`group rounded-[10px] p-2.5 flex items-start gap-2.5 transition-colors ${
                      isSelected
                        ? 'bg-[#7367F0]/12 dark:bg-[#7367F0]/22'
                        : 'hover:bg-[#F8F7FA] dark:hover:bg-[#373B53]/70'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => toggleStepCompleted(step.id)}
                      title={isDone ? 'Tandai belum selesai' : 'Tandai langkah selesai'}
                      aria-label={
                        isDone
                          ? `Batalkan selesai langkah ${stepNum}`
                          : `Tandai selesai langkah ${stepNum}`
                      }
                      className={`mt-0.5 w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold tabular-nums shrink-0 transition-colors cursor-pointer ${
                        isDone
                          ? 'bg-[#28C76F] text-white'
                          : isSelected
                          ? 'bg-[#7367F0] text-white'
                          : 'bg-[#F3F2F7] dark:bg-[#25293C] text-[#444050] dark:text-[#CFCBE4] group-hover:bg-[#E6E6EC] dark:group-hover:bg-[#434968]'
                      }`}
                    >
                      {isDone ? <Check className="w-3.5 h-3.5" /> : stepNum}
                    </button>

                    <button
                      type="button"
                      onClick={() => setActiveStepId(step.id)}
                      className="flex-1 min-w-0 text-left cursor-pointer"
                    >
                      <p
                        className={`text-sm leading-snug ${
                          isSelected
                            ? 'font-semibold text-[#7367F0] dark:text-[#9E95F5]'
                            : 'font-medium text-[#2F2B3D] dark:text-[#E1DEF5]'
                        }`}
                      >
                        {step.title}
                      </p>
                      <p className="text-[11px] text-[#6D6B77] dark:text-[#9699B5] mt-0.5 truncate">
                        {step.categoryLabel} · {step.estimatedTime}
                      </p>
                    </button>
                  </div>
                );
              })}
            </div>
          </aside>

          {/* Right Panel: Active Step Detail Instructions */}
          <div className="lg:col-span-8 vuexy-card rounded-[12px] p-5 sm:p-6 space-y-5">
            {/* Step Header */}
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-4 border-b border-[#E6E6EC] dark:border-[#434968]">
              <div className="space-y-1.5 min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="px-2.5 py-0.5 rounded-md bg-[#7367F0]/12 dark:bg-[#7367F0]/22 text-[#7367F0] dark:text-[#9E95F5] font-semibold tabular-nums">
                    Langkah {overallStepNumber} dari {allRoleSteps.length}
                  </span>
                  <span className="text-[#6D6B77] dark:text-[#9699B5] font-medium">
                    {activeStep.categoryLabel}
                  </span>
                  <span aria-hidden="true" className="text-[#6D6B77] dark:text-[#9699B5]">
                    ·
                  </span>
                  <span className="inline-flex items-center gap-1 text-[#6D6B77] dark:text-[#9699B5]">
                    <Clock className="w-3.5 h-3.5" />
                    {activeStep.estimatedTime}
                  </span>
                </div>

                <h3 className="font-display font-bold text-lg text-[#2F2B3D] dark:text-[#E1DEF5] leading-snug">
                  {activeStep.title}
                </h3>

                <p className="text-xs font-medium text-[#7367F0] dark:text-[#9E95F5]">
                  Lokasi Menu: {activeStep.menuPath}
                </p>
              </div>

              <button
                type="button"
                onClick={() => toggleStepCompleted(activeStep.id)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  completedSet.has(activeStep.id)
                    ? 'bg-[#28C76F]/16 text-[#1A8A4B] dark:bg-[#28C76F]/22 dark:text-[#4CE08D]'
                    : 'border border-[#D8D6DE] dark:border-[#434968] bg-white dark:bg-[#373B53]/50 hover:bg-[#F3F2F7] dark:hover:bg-[#373B53] text-[#444050] dark:text-[#CFCBE4]'
                }`}
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>
                  {completedSet.has(activeStep.id) ? 'Sudah Selesai' : 'Tandai Selesai'}
                </span>
              </button>
            </div>

            {/* Summary */}
            <p className="text-sm text-[#444050] dark:text-[#CFCBE4] leading-relaxed">
              {activeStep.summary}
            </p>

            {/* Sub-step Instructions */}
            <div className="space-y-2.5">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#6D6B77] dark:text-[#9699B5]">
                Urutan Pelaksanaan
              </p>

              <div className="space-y-2.5">
                {activeStep.instructions.map((sub, idx) => (
                  <div
                    key={sub.title}
                    className="rounded-[10px] bg-[#F8F7FA] dark:bg-[#25293C] p-3.5 sm:p-4 flex items-start gap-3.5"
                  >
                    <span className="w-7 h-7 rounded-[8px] bg-[#7367F0]/14 dark:bg-[#7367F0]/24 text-[#7367F0] dark:text-[#9E95F5] font-mono text-xs font-bold flex items-center justify-center shrink-0 tabular-nums">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    <div className="min-w-0 space-y-1">
                      <p className="text-sm font-semibold text-[#2F2B3D] dark:text-[#E1DEF5]">
                        {sub.title}
                      </p>
                      <p className="text-xs sm:text-sm text-[#6D6B77] dark:text-[#9699B5] leading-relaxed">
                        {sub.detail}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Tips & Rules Callout */}
            {activeStep.tips.length > 0 && (
              <div className="rounded-[10px] bg-[#FF9F43]/12 dark:bg-[#FF9F43]/16 p-4 space-y-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#B85D00] dark:text-[#FFB66B]">
                  <Lightbulb className="w-4 h-4 shrink-0" />
                  <span>Tips &amp; Ketentuan Penting</span>
                </div>
                <ul className="space-y-1.5 text-xs sm:text-sm text-[#444050] dark:text-[#CFCBE4] list-disc pl-5">
                  {activeStep.tips.map((tip) => (
                    <li key={tip} className="leading-relaxed">
                      {tip}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Notice if viewing guide for a role different from current role */}
            {selectedGuideRole !== user.role && !canJumpToActiveStep && activeStep.targetTab && (
              <div className="rounded-[10px] bg-[#7367F0]/10 dark:bg-[#7367F0]/18 px-4 py-2.5 text-xs text-[#5E52D6] dark:text-[#A9A1F7]">
                Anda sedang membaca panduan untuk role{' '}
                <strong>{getRoleDisplayLabel(selectedGuideRole)}</strong>. Tombol pintasan menu
                dinonaktifkan karena menu tersebut di luar hak akses akun aktif Anda (
                {getRoleDisplayLabel(user.role)}).
              </div>
            )}

            {/* Step Footer Navigation */}
            <div className="pt-4 border-t border-[#E6E6EC] dark:border-[#434968] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                {canJumpToActiveStep && activeStep.targetTab && (
                  <button
                    type="button"
                    onClick={() =>
                      onNavigate(
                        activeStep.targetTab!,
                        activeStep.targetSubTab,
                        activeStep.targetReportsSubTab
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#7367F0] hover:bg-[#685DD8] text-white text-xs sm:text-sm font-semibold shadow-xs transition-colors cursor-pointer"
                  >
                    <Compass className="w-4 h-4" />
                    <span>{activeStep.actionLabel || 'Buka Halaman Terkait'}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={activeStepIndex <= 0}
                  onClick={() => {
                    if (activeStepIndex > 0) {
                      setActiveStepId(filteredSteps[activeStepIndex - 1].id);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#D8D6DE] dark:border-[#434968] bg-white dark:bg-[#373B53]/50 hover:bg-[#F3F2F7] dark:hover:bg-[#373B53] disabled:opacity-45 disabled:cursor-not-allowed text-xs sm:text-sm font-semibold text-[#2F2B3D] dark:text-[#E1DEF5] transition-colors cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Sebelumnya</span>
                </button>

                <button
                  type="button"
                  onClick={handleCompleteAndNext}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#28C76F] hover:bg-[#22B061] text-white text-xs sm:text-sm font-semibold shadow-xs transition-colors cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>
                    {activeStepIndex < filteredSteps.length - 1
                      ? 'Selesai & Lanjut'
                      : 'Selesaikan Panduan'}
                  </span>
                  {activeStepIndex < filteredSteps.length - 1 && (
                    <ArrowRight className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 3. Quick Reference Card: Skala Predikat & Pintasan Cepat */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <div className="lg:col-span-7 vuexy-card rounded-[12px] p-5 space-y-3">
          <div className="flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-[#7367F0] dark:text-[#9E95F5]" />
            <h3 className="font-display font-semibold text-base text-[#2F2B3D] dark:text-[#E1DEF5]">
              Referensi Skala Penilaian Resmi
            </h3>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
            <div className="rounded-[10px] bg-[#F8F7FA] dark:bg-[#25293C] p-3.5 space-y-2">
              <p className="font-semibold text-[#2F2B3D] dark:text-[#E1DEF5]">
                Predikat Ekstrakurikuler
              </p>
              <div className="space-y-1.5 text-[#444050] dark:text-[#CFCBE4]">
                <div className="flex items-center justify-between gap-2">
                  <span>A · Sangat Berkembang</span>
                  <span className="font-mono font-semibold tabular-nums text-[#7367F0] dark:text-[#9E95F5]">
                    90 – 100
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span>B · Berkembang</span>
                  <span className="font-mono font-semibold tabular-nums text-[#00899B] dark:text-[#33D0E4]">
                    80 – 89
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span>C · Cukup Berkembang</span>
                  <span className="font-mono font-semibold tabular-nums text-[#B85D00] dark:text-[#FFB66B]">
                    70 – 79
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span>D · Mulai Berkembang</span>
                  <span className="font-mono font-semibold tabular-nums text-[#C92A30] dark:text-[#FF7579]">
                    &lt; 70
                  </span>
                </div>
              </div>
            </div>

            <div className="rounded-[10px] bg-[#F8F7FA] dark:bg-[#25293C] p-3.5 space-y-2">
              <p className="font-semibold text-[#2F2B3D] dark:text-[#E1DEF5]">
                Skala Capaian Kokurikuler (e-Rapor)
              </p>
              <div className="space-y-1.5 text-[#444050] dark:text-[#CFCBE4]">
                <div className="flex items-center justify-between gap-2">
                  <span>SB</span>
                  <span className="font-medium text-right">Sangat Berkembang</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span>BSH</span>
                  <span className="font-medium text-right">Berkembang Sesuai Harapan</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span>MB</span>
                  <span className="font-medium text-right">Mulai Berkembang</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span>BB</span>
                  <span className="font-medium text-right">Belum Berkembang</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="lg:col-span-5 vuexy-card rounded-[12px] p-5 flex flex-col justify-between space-y-3">
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <Keyboard className="w-4 h-4 text-[#7367F0] dark:text-[#9E95F5]" />
              <h3 className="font-display font-semibold text-base text-[#2F2B3D] dark:text-[#E1DEF5]">
                Pintasan &amp; Bantuan Cepat
              </h3>
            </div>
            <div className="space-y-2 text-xs text-[#444050] dark:text-[#CFCBE4]">
              <div className="flex items-center justify-between gap-2 py-1.5 border-b border-[#E6E6EC] dark:border-[#434968]">
                <span>Pencarian Cepat Siswa, Ekskul &amp; Menu</span>
                <kbd className="px-2 py-0.5 rounded border border-[#D8D6DE] dark:border-[#434968] bg-[#F8F7FA] dark:bg-[#25293C] font-mono text-[11px]">
                  Ctrl / ⌘ + K
                </kbd>
              </div>
              <div className="flex items-center justify-between gap-2 py-1.5 border-b border-[#E6E6EC] dark:border-[#434968]">
                <span>Ukuran Huruf Aplikasi</span>
                <span className="font-semibold text-[#7367F0] dark:text-[#9E95F5]">
                  A- / A / A+ di Navbar
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 py-1.5">
                <span>Mode Tampilan Layar</span>
                <span className="font-semibold text-[#7367F0] dark:text-[#9E95F5]">
                  Light Mode &amp; Dark Mode
                </span>
              </div>
            </div>
          </div>

          <p className="text-xs text-[#6D6B77] dark:text-[#9699B5]">
            Butuh bantuan teknis atau penautan akun? Hubungi admin sekolah ({schoolHeader.email}).
          </p>
        </div>
      </div>
    </div>
  );
};
