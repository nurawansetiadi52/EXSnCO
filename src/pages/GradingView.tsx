import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronRight,
  CopyCheck,
  Filter,
  Keyboard,
  Lock,
  Save,
  Search,
  Sparkles,
  Trash2,
  Unlock,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { resolveExtracurricularIndicators } from '../constants/indicators';
import {
  bulkFinalizeEnrollments,
  bulkSaveDraftEnrollments,
  enrollStudentsToEkskul,
  fetchEnrollmentsByEkskul,
  removeEnrollment,
  removeEnrollmentsBatch,
  reopenEnrollmentByAdmin,
  updateEnrollmentGrade,
} from '../services/firestoreService';
import {
  AcademicPeriod,
  EnrollmentAssessment,
  Extracurricular,
  GradePredicate,
  Student,
  UserProfile,
} from '../types/domain';
import {
  calculateIndicatorAverage,
  clampScore,
  generateNarrativeDescription,
  getPredicateFromScore,
  getPredicateLabel,
  sanitizeIndicatorScores,
} from '../utils/grading';
import {
  canManageAllExtracurriculars,
  canWriteEkskulGrading,
  getAccessibleExtracurriculars,
} from '../utils/rbac';

interface GradingViewProps {
  user: UserProfile;
  periods: AcademicPeriod[];
  activePeriod: AcademicPeriod;
  extracurriculars: Extracurricular[];
  students: Student[];
  allEnrollments?: EnrollmentAssessment[];
  onRefreshEnrollments: () => Promise<void>;
  onNotify: (msg: string) => void;
}

interface DraftRow {
  indicatorScores: Record<string, number>;
  manualPredicate: GradePredicate;
  omitNumericScore: boolean;
  description: string;
}

type GridTargetColumn =
  | { kind: 'indicator'; index: number }
  | { kind: 'predicate' }
  | { kind: 'description' };

type RowStatusCategory = 'Semua' | 'Belum Dinilai' | 'Draft' | 'Terverifikasi';

function normalizeClassLabel(raw?: string): string {
  return (raw || '')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/[\u00A0\u2000-\u200A\u202F\u205F\u3000\t\r\n]+/g, ' ')
    .replace(/ {2,}/g, ' ')
    .trim();
}

function normalizeClassKey(raw?: string): string {
  const cleaned = normalizeClassLabel(raw).replace(/^kelas\s+/i, '');
  return cleaned.toLowerCase();
}

function formatClassOptionLabel(label: string): string {
  const cleaned = normalizeClassLabel(label);
  if (!cleaned || cleaned === '-') return 'Tanpa Kelas';
  return /^kelas\s+/i.test(cleaned) ? cleaned : `Kelas ${cleaned}`;
}

function computeAttendancePct(item: EnrollmentAssessment): number | null {
  if (!item.totalMeetings || item.totalMeetings <= 0) return null;
  return Math.min(100, Math.max(0, Math.round((item.attendanceCount / item.totalMeetings) * 100)));
}

const PREDICATE_PILLS: Array<{
  value: 'A' | 'B' | 'C' | 'D';
  short: string;
  label: string;
}> = [
  { value: 'A', short: 'A', label: 'Sangat Berkembang' },
  { value: 'B', short: 'B', label: 'Berkembang' },
  { value: 'C', short: 'C', label: 'Cukup Berkembang' },
  { value: 'D', short: 'D', label: 'Mulai Berkembang' },
];

export const GradingView: React.FC<GradingViewProps> = ({
  user,
  periods,
  activePeriod,
  extracurriculars,
  students,
  allEnrollments = [],
  onRefreshEnrollments,
  onNotify,
}) => {
  const accessibleExtracurriculars = useMemo(
    () => getAccessibleExtracurriculars(user, extracurriculars),
    [user, extracurriculars]
  );

  const [selectedPeriodId, setSelectedPeriodId] = useState(activePeriod.id);
  const [selectedEkskulId, setSelectedEkskulId] = useState(accessibleExtracurriculars[0]?.id || '');
  const [classFilter, setClassFilter] = useState('Semua');
  const [memberSearch, setMemberSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<RowStatusCategory>('Semua');
  const [presetGradeChoice, setPresetGradeChoice] = useState<'A' | 'B' | 'C' | 'D'>('B');

  const [enrollments, setEnrollments] = useState<EnrollmentAssessment[]>([]);
  const [drafts, setDrafts] = useState<Record<string, DraftRow>>({});
  const [loading, setLoading] = useState(false);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [activeRowId, setActiveRowId] = useState<string | null>(null);
  const [activeTarget, setActiveTarget] = useState<GridTargetColumn>({
    kind: 'indicator',
    index: 0,
  });
  const [shortcutsHelpOpen, setShortcutsHelpOpen] = useState(false);
  const gridRef = useRef<HTMLTableElement>(null);
  const quickJumpSelectRef = useRef<HTMLSelectElement>(null);

  const [enrollModalOpen, setEnrollModalOpen] = useState(false);
  const [enrollAllConfirmOpen, setEnrollAllConfirmOpen] = useState(false);
  const [removeFilteredConfirmOpen, setRemoveFilteredConfirmOpen] = useState(false);
  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>([]);
  const [studentSearch, setStudentSearch] = useState('');
  const [enrollClassFilter, setEnrollClassFilter] = useState('Semua');
  const [enrollGenderFilter, setEnrollGenderFilter] = useState<'Semua' | 'L' | 'P'>('Semua');
  const [enrollParticipationFilter, setEnrollParticipationFilter] = useState<
    'all' | 'none' | 'has_other'
  >('all');

  const availablePeriods = useMemo(() => {
    if (periods.length === 0) return [activePeriod];
    return periods.some((p) => p.id === activePeriod.id) ? periods : [activePeriod, ...periods];
  }, [periods, activePeriod]);

  const currentPeriod = useMemo(
    () => availablePeriods.find((p) => p.id === selectedPeriodId) || activePeriod,
    [availablePeriods, selectedPeriodId, activePeriod]
  );

  useEffect(() => {
    if (
      accessibleExtracurriculars.length > 0 &&
      !accessibleExtracurriculars.some((ek) => ek.id === selectedEkskulId)
    ) {
      setSelectedEkskulId(accessibleExtracurriculars[0].id);
    } else if (accessibleExtracurriculars.length === 0 && selectedEkskulId) {
      setSelectedEkskulId('');
    }
  }, [accessibleExtracurriculars, selectedEkskulId]);

  const currentEkskul = useMemo(
    () => accessibleExtracurriculars.find((e) => e.id === selectedEkskulId) || null,
    [accessibleExtracurriculars, selectedEkskulId]
  );

  const activeIndicators = useMemo(
    () =>
      resolveExtracurricularIndicators(
        currentEkskul?.name || '',
        currentEkskul?.indicators
      ),
    [currentEkskul]
  );

  const loadMembers = async (ekskulId: string, periodId: string) => {
    if (!ekskulId) return;
    const ekskulObj = extracurriculars.find((e) => e.id === ekskulId);
    const resolvedIndicators = resolveExtracurricularIndicators(
      ekskulObj?.name || '',
      ekskulObj?.indicators
    );
    setLoading(true);
    try {
      const list = await fetchEnrollmentsByEkskul(ekskulId, periodId);
      setEnrollments(list);
      const nextDrafts: Record<string, DraftRow> = {};
      for (const item of list) {
        const omitNumeric = item.finalScore === 0 && item.predicate !== '-';
        nextDrafts[item.id] = {
          indicatorScores: sanitizeIndicatorScores(resolvedIndicators, item.indicatorScores),
          manualPredicate: item.predicate,
          omitNumericScore: omitNumeric,
          description: item.description,
        };
      }
      setDrafts(nextDrafts);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (selectedEkskulId) {
      setClassFilter('Semua');
      setStatusFilter('Semua');
      setMemberSearch('');
      setActiveTarget({ kind: 'indicator', index: 0 });
      void loadMembers(selectedEkskulId, currentPeriod.id);
    }
  }, [selectedEkskulId, currentPeriod.id]);

  const studentLookup = useMemo(() => {
    const byId = new Map<string, Student>();
    const byNis = new Map<string, Student>();
    for (const st of students) {
      byId.set(st.id, st);
      const nisKey = (st.nis || '').trim().toLowerCase();
      if (nisKey && !byNis.has(nisKey)) {
        byNis.set(nisKey, st);
      }
    }
    return { byId, byNis };
  }, [students]);

  const getEffectiveEnrollmentClass = (item: EnrollmentAssessment): string => {
    const matchedStudent =
      studentLookup.byId.get(item.studentId) ||
      studentLookup.byNis.get((item.studentNis || '').trim().toLowerCase());
    const liveClass = normalizeClassLabel(matchedStudent?.className);
    if (liveClass && liveClass !== '-') return liveClass;
    const enrClass = normalizeClassLabel(item.studentClass);
    return enrClass && enrClass !== '-' ? enrClass : '';
  };

  const mainClassOptions = useMemo(() => {
    const classMap = new Map<string, { key: string; label: string; count: number }>();

    for (const st of students) {
      if (st.status !== 'Aktif') continue;
      const label = normalizeClassLabel(st.className);
      const key = normalizeClassKey(label);
      if (!key || key === '-') continue;
      if (!classMap.has(key)) {
        classMap.set(key, { key, label: label.replace(/^kelas\s+/i, ''), count: 0 });
      }
    }

    for (const enr of enrollments) {
      const label = getEffectiveEnrollmentClass(enr);
      const key = normalizeClassKey(label);
      if (!key) continue;
      const existing = classMap.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        classMap.set(key, { key, label: label.replace(/^kelas\s+/i, ''), count: 1 });
      }
    }

    return Array.from(classMap.values()).sort((a, b) =>
      a.label.localeCompare(b.label, 'id', { numeric: true, sensitivity: 'base' })
    );
  }, [students, enrollments, studentLookup]);

  useEffect(() => {
    if (classFilter !== 'Semua' && !mainClassOptions.some((c) => c.key === classFilter)) {
      setClassFilter('Semua');
    }
  }, [classFilter, mainClassOptions]);

  const selectedMainClassLabel = useMemo(() => {
    if (classFilter === 'Semua') return 'Semua';
    return mainClassOptions.find((c) => c.key === classFilter)?.label || classFilter;
  }, [classFilter, mainClassOptions]);

  const getRowDraft = (item: EnrollmentAssessment): DraftRow => {
    return (
      drafts[item.id] || {
        indicatorScores: sanitizeIndicatorScores(activeIndicators, item.indicatorScores),
        manualPredicate: item.predicate,
        omitNumericScore: item.finalScore === 0 && item.predicate !== '-',
        description: item.description,
      }
    );
  };

  const computePreview = (d: DraftRow) => {
    const liveFinal = d.omitNumericScore
      ? 0
      : calculateIndicatorAverage(activeIndicators, d.indicatorScores);
    const livePred = d.omitNumericScore ? d.manualPredicate : getPredicateFromScore(liveFinal);
    return { liveFinal, livePred };
  };

  const isRowDirty = (item: EnrollmentAssessment): boolean => {
    const d = getRowDraft(item);
    const savedOmit = item.finalScore === 0 && item.predicate !== '-';
    if (d.omitNumericScore !== savedOmit) return true;
    if (d.omitNumericScore && d.manualPredicate !== item.predicate) return true;
    if ((d.description || '') !== (item.description || '')) return true;
    if (!d.omitNumericScore) {
      const savedScores = sanitizeIndicatorScores(activeIndicators, item.indicatorScores);
      for (const ind of activeIndicators) {
        if ((d.indicatorScores[ind] ?? 0) !== (savedScores[ind] ?? 0)) return true;
      }
    }
    return false;
  };

  const getRowDisplayStatus = (
    item: EnrollmentAssessment
  ): 'Belum Diisi' | 'Draft' | 'Terverifikasi' => {
    if (item.status === 'Final') return 'Terverifikasi';
    const d = getRowDraft(item);
    const { liveFinal, livePred } = computePreview(d);
    if (livePred !== '-' || liveFinal > 0 || d.description.trim() !== '') {
      return 'Draft';
    }
    return 'Belum Diisi';
  };

  const progressSummary = useMemo(() => {
    const classScoped =
      classFilter === 'Semua'
        ? enrollments
        : enrollments.filter(
            (e) => normalizeClassKey(getEffectiveEnrollmentClass(e)) === classFilter
          );

    let verifiedCount = 0;
    let draftOnlyCount = 0;
    let unfilledCount = 0;
    let dirtyCount = 0;

    for (const item of classScoped) {
      const status = getRowDisplayStatus(item);
      if (status === 'Terverifikasi') verifiedCount += 1;
      else if (status === 'Draft') draftOnlyCount += 1;
      else unfilledCount += 1;
      if (isRowDirty(item)) dirtyCount += 1;
    }

    const assessedCount = verifiedCount + draftOnlyCount;
    const totalCount = classScoped.length;
    const assessedPct = totalCount > 0 ? Math.round((assessedCount / totalCount) * 100) : 0;
    const verifiedPct = totalCount > 0 ? Math.round((verifiedCount / totalCount) * 100) : 0;

    return {
      totalCount,
      assessedCount,
      verifiedCount,
      draftOnlyCount,
      unfilledCount,
      dirtyCount,
      assessedPct,
      verifiedPct,
    };
  }, [enrollments, classFilter, drafts, activeIndicators, studentLookup]);

  const visibleEnrollments = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    return enrollments.filter((item) => {
      if (classFilter !== 'Semua' && normalizeClassKey(getEffectiveEnrollmentClass(item)) !== classFilter) {
        return false;
      }
      if (statusFilter !== 'Semua' && getRowDisplayStatus(item) !== statusFilter) {
        return false;
      }
      if (q) {
        const cls = getEffectiveEnrollmentClass(item).toLowerCase();
        if (
          !item.studentName.toLowerCase().includes(q) &&
          !item.studentNis.toLowerCase().includes(q) &&
          !cls.includes(q)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [enrollments, classFilter, statusFilter, memberSearch, drafts, activeIndicators, studentLookup]);

  const draftCount = useMemo(
    () => visibleEnrollments.filter((e) => e.status !== 'Final').length,
    [visibleEnrollments]
  );

  const isCoordinatorOrAdmin = canManageAllExtracurriculars(user);
  const canWrite = canWriteEkskulGrading(user);

  const removableFilteredEnrollments = useMemo(
    () =>
      visibleEnrollments.filter(
        (e) => e.status !== 'Final' || isCoordinatorOrAdmin
      ),
    [visibleEnrollments, isCoordinatorOrAdmin]
  );

  const lockedFilteredCount = visibleEnrollments.length - removableFilteredEnrollments.length;

  const studentPeriodClubsMap = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const enr of allEnrollments) {
      if (enr.periodId !== currentPeriod.id) continue;
      const existing = map.get(enr.studentId);
      if (existing) {
        if (!existing.includes(enr.ekskulName)) existing.push(enr.ekskulName);
      } else {
        map.set(enr.studentId, [enr.ekskulName]);
      }
    }
    return map;
  }, [allEnrollments, currentPeriod.id]);

  const baseUnenrolledStudents = useMemo(() => {
    const enrolledIds = new Set(enrollments.map((e) => e.studentId));
    return students
      .filter((s) => s.status === 'Aktif' && !enrolledIds.has(s.id))
      .sort((a, b) =>
        a.className !== b.className
          ? a.className.localeCompare(b.className, 'id', { numeric: true, sensitivity: 'base' })
          : a.fullName.localeCompare(b.fullName, 'id')
      );
  }, [students, enrollments]);

  const availableEnrollClasses = useMemo(() => {
    const classMap = new Map<string, { key: string; label: string; count: number }>();
    for (const st of baseUnenrolledStudents) {
      const label = normalizeClassLabel(st.className);
      const key = normalizeClassKey(label);
      if (!key || key === '-') continue;
      const existing = classMap.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        classMap.set(key, { key, label: label.replace(/^kelas\s+/i, ''), count: 1 });
      }
    }
    return Array.from(classMap.values()).sort((a, b) =>
      a.label.localeCompare(b.label, 'id', { numeric: true, sensitivity: 'base' })
    );
  }, [baseUnenrolledStudents]);

  const unenrolledStudents = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    return baseUnenrolledStudents.filter((s) => {
      if (enrollClassFilter !== 'Semua' && normalizeClassKey(s.className) !== enrollClassFilter) {
        return false;
      }
      if (enrollGenderFilter !== 'Semua' && s.gender !== enrollGenderFilter) return false;
      const joinedClubs = studentPeriodClubsMap.get(s.id) || [];
      if (enrollParticipationFilter === 'none' && joinedClubs.length > 0) return false;
      if (enrollParticipationFilter === 'has_other' && joinedClubs.length === 0) return false;
      if (!q) return true;
      return (
        s.fullName.toLowerCase().includes(q) ||
        s.className.toLowerCase().includes(q) ||
        s.nis.toLowerCase().includes(q) ||
        (s.nisn || '').toLowerCase().includes(q)
      );
    });
  }, [
    baseUnenrolledStudents,
    studentSearch,
    enrollClassFilter,
    enrollGenderFilter,
    enrollParticipationFilter,
    studentPeriodClubsMap,
  ]);

  const allFilteredSelected = useMemo(() => {
    if (unenrolledStudents.length === 0) return false;
    const selectedSet = new Set(selectedStudentIds);
    return unenrolledStudents.every((s) => selectedSet.has(s.id));
  }, [unenrolledStudents, selectedStudentIds]);

  const hasActiveEnrollFilters =
    studentSearch.trim() !== '' ||
    enrollClassFilter !== 'Semua' ||
    enrollGenderFilter !== 'Semua' ||
    enrollParticipationFilter !== 'all';

  const openEnrollModal = () => {
    const prefillClass =
      classFilter !== 'Semua' && availableEnrollClasses.some((c) => c.key === classFilter)
        ? classFilter
        : 'Semua';
    setEnrollClassFilter(prefillClass);
    setEnrollGenderFilter('Semua');
    setEnrollParticipationFilter('all');
    setStudentSearch('');
    setSelectedStudentIds([]);
    setEnrollModalOpen(true);
  };

  const resetEnrollFilters = () => {
    setEnrollClassFilter('Semua');
    setEnrollGenderFilter('Semua');
    setEnrollParticipationFilter('all');
    setStudentSearch('');
  };

  const handleToggleSelectAllFiltered = () => {
    const filteredIds = unenrolledStudents.map((s) => s.id);
    if (allFilteredSelected) {
      const filteredSet = new Set(filteredIds);
      setSelectedStudentIds((prev) => prev.filter((id) => !filteredSet.has(id)));
    } else {
      setSelectedStudentIds((prev) => Array.from(new Set([...prev, ...filteredIds])));
    }
  };

  const updateDraftField = <K extends keyof DraftRow>(
    id: string,
    field: K,
    value: DraftRow[K]
  ) => {
    setDrafts((prev) => ({
      ...prev,
      [id]: {
        ...(prev[id] || {
          indicatorScores: sanitizeIndicatorScores(activeIndicators),
          manualPredicate: '-',
          omitNumericScore: false,
          description: '',
        }),
        [field]: value,
      },
    }));
  };

  const updateIndicatorScore = (id: string, indicator: string, value: number) => {
    setDrafts((prev) => {
      const current = prev[id] || {
        indicatorScores: sanitizeIndicatorScores(activeIndicators),
        manualPredicate: '-',
        omitNumericScore: false,
        description: '',
      };
      return {
        ...prev,
        [id]: {
          ...current,
          indicatorScores: {
            ...current.indicatorScores,
            [indicator]: clampScore(value),
          },
        },
      };
    });
  };

  const focusGridCell = (rowIndex: number, colIndex: number): boolean => {
    const root = gridRef.current;
    if (!root) return false;
    let target = root.querySelector<HTMLElement>(
      `[data-grid-row="${rowIndex}"][data-grid-col="${colIndex}"]:not(:disabled)`
    );
    if (!target) {
      target = root.querySelector<HTMLElement>(
        `[data-grid-row="${rowIndex}"][data-grid-col]:not(:disabled)`
      );
    }
    if (!target) return false;
    target.focus();
    target.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    if (target instanceof HTMLInputElement && target.type !== 'checkbox') {
      target.select();
    }
    return true;
  };

  const resolveColIndexForRow = (
    item: EnrollmentAssessment,
    target: GridTargetColumn
  ): number => {
    const d = getRowDraft(item);
    if (target.kind === 'description') {
      return d.omitNumericScore ? 1 : activeIndicators.length;
    }
    if (target.kind === 'predicate' || d.omitNumericScore) {
      return 0;
    }
    return Math.max(0, Math.min(target.index, activeIndicators.length - 1));
  };

  const focusRowWithTarget = (rowIndex: number, target: GridTargetColumn): boolean => {
    const item = visibleEnrollments[rowIndex];
    if (!item) return false;
    return focusGridCell(rowIndex, resolveColIndexForRow(item, target));
  };

  const focusAdjacentEditableRow = (
    fromRowIndex: number,
    direction: 1 | -1,
    target: GridTargetColumn = activeTarget
  ) => {
    let idx = fromRowIndex + direction;
    while (idx >= 0 && idx < visibleEnrollments.length) {
      if (focusRowWithTarget(idx, target)) return;
      idx += direction;
    }
  };

  const jumpToTargetColumn = (target: GridTargetColumn) => {
    setActiveTarget(target);
    if (visibleEnrollments.length === 0) return;

    const currentIdx = activeRowId
      ? visibleEnrollments.findIndex((e) => e.id === activeRowId)
      : -1;
    const candidateIndices =
      currentIdx >= 0
        ? [
            currentIdx,
            ...visibleEnrollments.map((_, idx) => idx).filter((idx) => idx !== currentIdx),
          ]
        : visibleEnrollments.map((_, idx) => idx);

    if (target.kind === 'predicate') {
      const predRowIdx = candidateIndices.find((idx) => {
        const row = visibleEnrollments[idx];
        const locked = row.status === 'Final' && !isCoordinatorOrAdmin;
        return !locked && getRowDraft(row).omitNumericScore;
      });
      if (predRowIdx !== undefined) {
        focusGridCell(predRowIdx, 0);
        return;
      }
      const editableIdx = candidateIndices.find((idx) => {
        const row = visibleEnrollments[idx];
        return !(row.status === 'Final' && !isCoordinatorOrAdmin);
      });
      if (editableIdx !== undefined) {
        const modeBtn = gridRef.current?.querySelector<HTMLElement>(
          `[data-grid-row="${editableIdx}"][data-grid-mode="true"]:not(:disabled)`
        );
        if (modeBtn) {
          modeBtn.focus();
          modeBtn.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        } else {
          focusRowWithTarget(editableIdx, target);
        }
        onNotify('Baris ini memakai mode Angka. Tekan Alt+M atau klik Predikat untuk beralih mode.');
      }
      return;
    }

    if (target.kind === 'indicator') {
      const numRowIdx = candidateIndices.find((idx) => {
        const row = visibleEnrollments[idx];
        const locked = row.status === 'Final' && !isCoordinatorOrAdmin;
        return !locked && !getRowDraft(row).omitNumericScore;
      });
      if (numRowIdx !== undefined) {
        focusRowWithTarget(numRowIdx, target);
        return;
      }
    }

    for (const idx of candidateIndices) {
      if (focusRowWithTarget(idx, target)) return;
    }
  };

  const cycleTargetColumn = (direction: 1 | -1) => {
    const targets: GridTargetColumn[] = [
      ...activeIndicators.map((_, idx) => ({ kind: 'indicator' as const, index: idx })),
      { kind: 'predicate' as const },
      { kind: 'description' as const },
    ];
    const currentPos = targets.findIndex(
      (t) =>
        t.kind === activeTarget.kind &&
        (t.kind !== 'indicator' ||
          (activeTarget.kind === 'indicator' && t.index === activeTarget.index))
    );
    const nextPos =
      currentPos < 0
        ? 0
        : (currentPos + direction + targets.length) % targets.length;
    jumpToTargetColumn(targets[nextPos]);
  };

  const applySingleTargetPreset = (
    item: EnrollmentAssessment,
    target: GridTargetColumn,
    grade: 'A' | 'B' | 'C' | 'D',
    advanceAfter = true
  ) => {
    const scoreMap: Record<'A' | 'B' | 'C' | 'D', number> = { A: 95, B: 85, C: 75, D: 65 };
    const rowIdx = visibleEnrollments.findIndex((e) => e.id === item.id);
    const current = getRowDraft(item);

    if (current.omitNumericScore) {
      updateDraftField(item.id, 'manualPredicate', grade);
      onNotify(`Predikat ${grade} diterapkan ke ${item.studentName}.`);
      if (advanceAfter && rowIdx >= 0) {
        window.setTimeout(() => {
          focusAdjacentEditableRow(rowIdx, 1, { kind: 'predicate' });
        }, 20);
      }
      return;
    }

    const indIdx =
      target.kind === 'indicator'
        ? Math.max(0, Math.min(target.index, activeIndicators.length - 1))
        : 0;
    const indName = activeIndicators[indIdx];
    if (!indName) return;

    updateIndicatorScore(item.id, indName, scoreMap[grade]);
    onNotify(`${indName}: ${scoreMap[grade]} (${grade}) untuk ${item.studentName}.`);

    if (advanceAfter && rowIdx >= 0) {
      window.setTimeout(() => {
        if (indIdx + 1 < activeIndicators.length) {
          focusGridCell(rowIdx, indIdx + 1);
        } else {
          focusAdjacentEditableRow(rowIdx, 1, { kind: 'indicator', index: 0 });
        }
      }, 20);
    }
  };

  const applyRowPreset = (item: EnrollmentAssessment, grade: 'A' | 'B' | 'C' | 'D') => {
    const scoreMap: Record<'A' | 'B' | 'C' | 'D', number> = { A: 95, B: 85, C: 75, D: 65 };
    const current = getRowDraft(item);
    if (current.omitNumericScore) {
      updateDraftField(item.id, 'manualPredicate', grade);
    } else {
      const nextScores: Record<string, number> = {};
      for (const ind of activeIndicators) {
        nextScores[ind] = scoreMap[grade];
      }
      updateDraftField(item.id, 'indicatorScores', nextScores);
    }
    onNotify(`Isi cepat predikat ${grade} diterapkan ke ${item.studentName}.`);
  };

  const handleBulkPresetPredicate = (scope: 'unfilled' | 'all_visible') => {
    const scoreMap: Record<'A' | 'B' | 'C' | 'D', number> = { A: 95, B: 85, C: 75, D: 65 };
    let applied = 0;

    setDrafts((prev) => {
      const next = { ...prev };
      for (const item of visibleEnrollments) {
        if (item.status === 'Final' && !isCoordinatorOrAdmin) continue;
        const d = next[item.id] || getRowDraft(item);
        const { livePred } = computePreview(d);
        if (scope === 'unfilled' && livePred !== '-') continue;

        if (d.omitNumericScore) {
          next[item.id] = {
            ...d,
            manualPredicate: presetGradeChoice,
            description:
              d.description.trim() ||
              generateNarrativeDescription(
                item.studentName,
                item.ekskulName,
                presetGradeChoice,
                activeIndicators,
                d.indicatorScores
              ),
          };
        } else {
          const nextScores: Record<string, number> = {};
          for (const ind of activeIndicators) {
            nextScores[ind] = scoreMap[presetGradeChoice];
          }
          next[item.id] = {
            ...d,
            indicatorScores: nextScores,
            description:
              d.description.trim() ||
              generateNarrativeDescription(
                item.studentName,
                item.ekskulName,
                presetGradeChoice,
                activeIndicators,
                nextScores
              ),
          };
        }
        applied += 1;
      }
      return next;
    });

    if (applied > 0) {
      onNotify(
        `Preset predikat ${presetGradeChoice} (${getPredicateLabel(
          presetGradeChoice
        )}) diterapkan ke ${applied} siswa.`
      );
    } else {
      onNotify('Tidak ada siswa yang memenuhi target preset saat ini.');
    }
  };

  const handleSyncAndCopyAttendance = async () => {
    if (!selectedEkskulId) return;
    setBulkBusy(true);
    try {
      const latest = await fetchEnrollmentsByEkskul(selectedEkskulId, currentPeriod.id);
      setEnrollments(latest);
      let updatedNotes = 0;

      setDrafts((prev) => {
        const next = { ...prev };
        for (const item of latest) {
          const baseDraft = next[item.id] || {
            indicatorScores: sanitizeIndicatorScores(activeIndicators, item.indicatorScores),
            manualPredicate: item.predicate,
            omitNumericScore: item.finalScore === 0 && item.predicate !== '-',
            description: item.description,
          };

          const pct = computeAttendancePct(item);
          if (pct !== null && !(item.status === 'Final' && !isCoordinatorOrAdmin)) {
            const attPhrase = `Tingkat kehadiran ${pct}% (H ${item.attendanceCount}/${item.totalMeetings}).`;
            if (!baseDraft.description.trim()) {
              const { livePred } = computePreview(baseDraft);
              const narrative =
                livePred !== '-'
                  ? generateNarrativeDescription(
                      item.studentName,
                      item.ekskulName,
                      livePred,
                      activeIndicators,
                      baseDraft.indicatorScores
                    )
                  : `${item.studentName} mengikuti kegiatan ${item.ekskulName}.`;
              next[item.id] = {
                ...baseDraft,
                description: `${narrative} ${attPhrase}`.slice(0, 500),
              };
              updatedNotes += 1;
            }
          }
        }
        return next;
      });

      onNotify(
        updatedNotes > 0
          ? `Kehadiran disinkronkan dan ringkasan presensi disalin ke ${updatedNotes} catatan pembina.`
          : 'Data presensi (H/S/I/A) berhasil disinkronkan dari catatan pertemuan.'
      );
    } finally {
      setBulkBusy(false);
    }
  };

  const handleSaveRow = async (
    item: EnrollmentAssessment,
    targetStatus: 'Draft' | 'Final',
    advanceAfterFinal = false
  ) => {
    const rowIdx = visibleEnrollments.findIndex((e) => e.id === item.id);
    const d = getRowDraft(item);
    setSavingId(item.id);
    try {
      const { livePred } = computePreview(d);
      const desc =
        d.description.trim() ||
        (targetStatus === 'Final'
          ? generateNarrativeDescription(
              item.studentName,
              item.ekskulName,
              livePred,
              activeIndicators,
              d.indicatorScores
            )
          : '');

      await updateEnrollmentGrade(selectedEkskulId, item, {
        indicators: activeIndicators,
        indicatorScores: d.indicatorScores,
        manualPredicate: d.manualPredicate,
        omitNumericScore: d.omitNumericScore,
        description: desc,
        status: targetStatus,
      });
      await loadMembers(selectedEkskulId, currentPeriod.id);
      await onRefreshEnrollments();
      onNotify(
        targetStatus === 'Final'
          ? `Nilai ${item.studentName} diverifikasi dan difinalisasi.`
          : `Draf nilai ${item.studentName} tersimpan.`
      );
      if (advanceAfterFinal && rowIdx >= 0) {
        window.setTimeout(() => {
          focusAdjacentEditableRow(rowIdx, 1);
        }, 60);
      }
    } finally {
      setSavingId(null);
    }
  };

  const handleAutoDescribe = (item: EnrollmentAssessment) => {
    const d = getRowDraft(item);
    const { livePred } = computePreview(d);
    if (livePred === '-') {
      onNotify('Pilih predikat atau isi skor indikator terlebih dahulu.');
      return;
    }
    updateDraftField(
      item.id,
      'description',
      generateNarrativeDescription(
        item.studentName,
        item.ekskulName,
        livePred,
        activeIndicators,
        d.indicatorScores
      )
    );
  };

  const handleAutoDescribeAll = () => {
    let generated = 0;
    setDrafts((prev) => {
      const next = { ...prev };
      for (const item of visibleEnrollments) {
        if (item.status === 'Final' && !isCoordinatorOrAdmin) continue;
        const d = next[item.id] || getRowDraft(item);
        const { livePred } = computePreview(d);
        if (livePred !== '-') {
          next[item.id] = {
            ...d,
            description: generateNarrativeDescription(
              item.studentName,
              item.ekskulName,
              livePred,
              activeIndicators,
              d.indicatorScores
            ),
          };
          generated += 1;
        }
      }
      return next;
    });
    if (generated > 0) {
      onNotify(`Template deskripsi dibuat otomatis untuk ${generated} siswa.`);
    } else {
      onNotify('Belum ada siswa dengan predikat terisi untuk dibuatkan deskripsi.');
    }
  };

  const handleBatchSaveDrafts = async () => {
    const draftTargets = visibleEnrollments.filter((e) => e.status !== 'Final');
    if (draftTargets.length === 0) return;
    setBulkBusy(true);
    try {
      const payload = draftTargets.map((enrollment) => {
        const d = getRowDraft(enrollment);
        return {
          enrollment,
          indicators: activeIndicators,
          indicatorScores: d.indicatorScores,
          manualPredicate: d.manualPredicate,
          omitNumericScore: d.omitNumericScore,
          description: d.description,
        };
      });
      const count = await bulkSaveDraftEnrollments(selectedEkskulId, payload);
      await loadMembers(selectedEkskulId, currentPeriod.id);
      await onRefreshEnrollments();
      onNotify(`${count} draf penilaian berhasil disimpan sekaligus.`);
    } finally {
      setBulkBusy(false);
    }
  };

  const handleBulkFinalize = async () => {
    setBulkBusy(true);
    try {
      const mergedRows: EnrollmentAssessment[] = visibleEnrollments.map((item) => {
        if (item.status === 'Final') return item;
        const d = getRowDraft(item);
        const { liveFinal, livePred } = computePreview(d);
        return {
          ...item,
          indicatorScores: d.omitNumericScore ? {} : d.indicatorScores,
          finalScore: liveFinal,
          predicate: livePred,
          description: d.description,
        };
      });

      const finalizableCount = mergedRows.filter(
        (item) => item.status === 'Draft' && (item.finalScore > 0 || item.predicate !== '-')
      ).length;

      if (finalizableCount === 0) {
        onNotify('Belum ada siswa berstatus Draft dengan nilai/predikat terisi untuk difinalisasi.');
        return;
      }

      await bulkFinalizeEnrollments(selectedEkskulId, mergedRows, activeIndicators);
      await loadMembers(selectedEkskulId, currentPeriod.id);
      await onRefreshEnrollments();
      onNotify(`${finalizableCount} penilaian berhasil diverifikasi dan difinalisasi.`);
    } finally {
      setBulkBusy(false);
    }
  };

  const handleUnlock = async (item: EnrollmentAssessment) => {
    setSavingId(item.id);
    try {
      await reopenEnrollmentByAdmin(selectedEkskulId, item);
      await loadMembers(selectedEkskulId, currentPeriod.id);
      await onRefreshEnrollments();
      onNotify(`Kunci finalisasi nilai ${item.studentName} dibuka kembali.`);
    } finally {
      setSavingId(null);
    }
  };

  const enrollStudentTargets = async (targets: Student[]): Promise<boolean> => {
    if (!currentEkskul || targets.length === 0) return false;
    setBulkBusy(true);
    try {
      const added = await enrollStudentsToEkskul(user.uid, currentEkskul, targets, currentPeriod);
      setEnrollModalOpen(false);
      setEnrollAllConfirmOpen(false);
      setSelectedStudentIds([]);
      await loadMembers(selectedEkskulId, currentPeriod.id);
      await onRefreshEnrollments();
      onNotify(
        added > 0
          ? `${added} siswa berhasil didaftarkan ke ${currentEkskul.name}.`
          : `Seluruh siswa yang dipilih sudah terdaftar pada ${currentEkskul.name}.`
      );
      return true;
    } catch (err) {
      onNotify(
        err instanceof Error
          ? `Gagal mendaftarkan siswa: ${err.message}`
          : 'Gagal mendaftarkan siswa ke ekstrakurikuler.'
      );
      return false;
    } finally {
      setBulkBusy(false);
    }
  };

  const handleEnrollSubmit = async () => {
    if (!currentEkskul || selectedStudentIds.length === 0) return;
    const picked = students.filter((s) => selectedStudentIds.includes(s.id));
    await enrollStudentTargets(picked);
  };

  const handleEnrollAllFiltered = async () => {
    await enrollStudentTargets(unenrolledStudents);
  };

  const handleEnrollAllStudents = async () => {
    await enrollStudentTargets(baseUnenrolledStudents);
  };

  const handleRemoveMember = async (item: EnrollmentAssessment) => {
    setSavingId(item.id);
    try {
      await removeEnrollment(selectedEkskulId, item.id);
      await loadMembers(selectedEkskulId, currentPeriod.id);
      await onRefreshEnrollments();
      onNotify(`${item.studentName} dikeluarkan dari daftar anggota.`);
    } finally {
      setSavingId(null);
    }
  };

  const handleRemoveFilteredMembers = async () => {
    if (!selectedEkskulId || removableFilteredEnrollments.length === 0) return;
    setBulkBusy(true);
    try {
      const deleted = await removeEnrollmentsBatch(
        selectedEkskulId,
        removableFilteredEnrollments.map((e) => e.id)
      );
      setRemoveFilteredConfirmOpen(false);
      await loadMembers(selectedEkskulId, currentPeriod.id);
      await onRefreshEnrollments();
      const scopeText =
        classFilter === 'Semua'
          ? 'semua kelas'
          : formatClassOptionLabel(selectedMainClassLabel);
      onNotify(
        `${deleted} peserta terfilter (${scopeText}) berhasil dikeluarkan dari ${
          currentEkskul?.name || 'ekstrakurikuler'
        }.`
      );
    } catch (err) {
      onNotify(
        err instanceof Error
          ? `Gagal mengeluarkan peserta terfilter: ${err.message}`
          : 'Gagal mengeluarkan peserta terfilter.'
      );
    } finally {
      setBulkBusy(false);
    }
  };

  useEffect(() => {
    if (!canWrite || enrollModalOpen || enrollAllConfirmOpen || removeFilteredConfirmOpen) {
      return;
    }

    const handleGridKeyDown = (event: KeyboardEvent) => {
      const lower = event.key.toLowerCase();
      const activeItem = activeRowId
        ? visibleEnrollments.find((e) => e.id === activeRowId) || null
        : null;
      const isRowEditable = Boolean(
        activeItem && !(activeItem.status === 'Final' && !isCoordinatorOrAdmin)
      );

      if ((event.ctrlKey || event.metaKey) && event.shiftKey && lower === 's') {
        event.preventDefault();
        if (!bulkBusy && !visibleEnrollments.every((e) => e.status === 'Final')) {
          void handleBatchSaveDrafts();
        }
        return;
      }

      if ((event.ctrlKey || event.metaKey) && !event.shiftKey && lower === 's') {
        event.preventDefault();
        if (activeItem && isRowEditable && savingId !== activeItem.id) {
          const targetStatus =
            activeItem.status === 'Final' && isCoordinatorOrAdmin ? 'Final' : 'Draft';
          void handleSaveRow(activeItem, targetStatus);
        } else if (!bulkBusy && !visibleEnrollments.every((e) => e.status === 'Final')) {
          void handleBatchSaveDrafts();
        }
        return;
      }

      if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
        if (activeItem && isRowEditable && savingId !== activeItem.id) {
          const { livePred } = computePreview(getRowDraft(activeItem));
          if (livePred !== '-') {
            event.preventDefault();
            void handleSaveRow(activeItem, 'Final', true);
          } else {
            onNotify('Isi nilai atau pilih predikat terlebih dahulu sebelum finalisasi.');
          }
        }
        return;
      }

      if (event.key === 'Escape' && shortcutsHelpOpen) {
        event.preventDefault();
        setShortcutsHelpOpen(false);
        return;
      }

      if (event.altKey && !event.ctrlKey && !event.metaKey) {
        if (lower === 'j') {
          event.preventDefault();
          quickJumpSelectRef.current?.focus();
          return;
        }
        if (lower === 'i') {
          event.preventDefault();
          cycleTargetColumn(event.shiftKey ? -1 : 1);
          return;
        }
        if (lower === 'n') {
          event.preventDefault();
          openEnrollModal();
          return;
        }
        if (activeItem && isRowEditable) {
          if (lower === 'd') {
            event.preventDefault();
            handleAutoDescribe(activeItem);
            return;
          }
          if (lower === 'm') {
            event.preventDefault();
            const curr = getRowDraft(activeItem);
            const nextOmit = !curr.omitNumericScore;
            updateDraftField(activeItem.id, 'omitNumericScore', nextOmit);
            setActiveTarget(nextOmit ? { kind: 'predicate' } : { kind: 'indicator', index: 0 });
            const rowIdx = visibleEnrollments.findIndex((e) => e.id === activeItem.id);
            if (rowIdx >= 0) {
              window.setTimeout(() => {
                focusGridCell(rowIdx, 0);
              }, 20);
            }
            return;
          }
          const digitFromEvent =
            event.code === 'Digit1' || lower === '1' || lower === '!'
              ? '1'
              : event.code === 'Digit2' || lower === '2' || lower === '@'
              ? '2'
              : event.code === 'Digit3' || lower === '3' || lower === '#'
              ? '3'
              : event.code === 'Digit4' || lower === '4' || lower === '$'
              ? '4'
              : null;
          if (digitFromEvent) {
            event.preventDefault();
            const map: Record<'1' | '2' | '3' | '4', 'A' | 'B' | 'C' | 'D'> = {
              '1': 'A',
              '2': 'B',
              '3': 'C',
              '4': 'D',
            };
            if (event.shiftKey) {
              applyRowPreset(activeItem, map[digitFromEvent]);
            } else {
              applySingleTargetPreset(activeItem, activeTarget, map[digitFromEvent], true);
            }
            return;
          }
        }
      }

      const target = event.target as HTMLElement | null;
      const inEditable =
        target instanceof HTMLElement &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if (!inEditable && event.key === '?' && !event.ctrlKey && !event.metaKey && !event.altKey) {
        event.preventDefault();
        setShortcutsHelpOpen((prev) => !prev);
        return;
      }

      if (!inEditable && event.key === '/' && !event.ctrlKey && !event.metaKey && !event.altKey) {
        event.preventDefault();
        for (let i = 0; i < visibleEnrollments.length; i++) {
          if (focusRowWithTarget(i, activeTarget)) break;
        }
      }
    };

    document.addEventListener('keydown', handleGridKeyDown);
    return () => document.removeEventListener('keydown', handleGridKeyDown);
  }, [
    canWrite,
    enrollModalOpen,
    enrollAllConfirmOpen,
    removeFilteredConfirmOpen,
    shortcutsHelpOpen,
    activeRowId,
    activeTarget,
    visibleEnrollments,
    isCoordinatorOrAdmin,
    bulkBusy,
    savingId,
    drafts,
    activeIndicators,
  ]);

  if (accessibleExtracurriculars.length === 0) {
    return (
      <div className="sneat-card rounded-[12px] p-8 text-center">
        <h2 className="font-display font-semibold text-base text-[#172B36] dark:text-[#F1F6F4] mb-1">
          {extracurriculars.length === 0
            ? 'Belum Ada Unit Ekstrakurikuler'
            : 'Belum Ada Unit Ekskul yang Diampu'}
        </h2>
        <p className="text-sm text-[#3C5D68] dark:text-[#96B5AF]">
          {extracurriculars.length === 0
            ? 'Buat unit ekstrakurikuler terlebih dahulu sebelum melakukan penilaian siswa.'
            : 'Anda hanya dapat menginput penilaian pada unit ekstrakurikuler yang ditugaskan kepada Anda sebagai pembina.'}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3.5">
      {/* 1. Header Halaman, Breadcrumb, Filter Utama & Ringkasan Progres */}
      <div className="sneat-card rounded-[12px] p-3.5 sm:p-4 space-y-3.5">
        {/* Breadcrumb & Active Context */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2 pb-2.5 border-b border-[#C2D5CE] dark:border-[#284756]">
          <div className="space-y-0.5 min-w-0">
            <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1 text-xs text-[#3C5D68] dark:text-[#96B5AF]">
              <span>Management Ekstrakurikuler</span>
              <ChevronRight className="w-3.5 h-3.5 shrink-0 text-[#9CB8AE] dark:text-[#3A6173]" />
              <span>Input Nilai Ekskul</span>
              {currentEkskul && (
                <>
                  <ChevronRight className="w-3.5 h-3.5 shrink-0 text-[#9CB8AE] dark:text-[#3A6173]" />
                  <span className="font-semibold text-[#114C5A] dark:text-[#FFC801]">
                    {currentEkskul.name}
                  </span>
                </>
              )}
            </nav>
            <p className="text-xs text-[#3C5D68] dark:text-[#96B5AF]">
              Pembina:{' '}
              <strong className="text-[#172B36] dark:text-[#F1F6F4]">
                {currentEkskul?.pembinaName || '-'}
              </strong>{' '}
              · {currentEkskul?.schedule || 'Jadwal fleksibel'} · Indikator ({activeIndicators.length}):{' '}
              {activeIndicators.join(', ')}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {progressSummary.dirtyCount > 0 && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[#FF9932]/65 bg-[#FF9932]/20 dark:bg-[#FF9932] text-[#172B36] text-xs font-semibold tabular-nums">
                {progressSummary.dirtyCount} perubahan belum disimpan
              </span>
            )}
            <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-[#D9E8E2]/70 dark:bg-[#1F3845] border border-[#C2D5CE] dark:border-[#284756] text-xs font-semibold text-[#172B36] dark:text-[#D9E8E2] tabular-nums">
              {currentPeriod.name}
            </span>
          </div>
        </div>

        {/* Main 3 Selectors + Progress Bar Card */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-3 items-stretch">
          <div className="xl:col-span-7 grid grid-cols-1 sm:grid-cols-3 gap-2.5 min-w-0">
            <div className="min-w-0">
              <label className="block text-xs font-semibold text-[#172B36] dark:text-[#D9E8E2] mb-1 truncate">
                Tahun Ajaran / Semester
              </label>
              <select
                value={currentPeriod.id}
                onChange={(e) => setSelectedPeriodId(e.target.value)}
                className="w-full min-w-0 px-2.5 py-1.5 text-sm font-medium rounded-lg sneat-input"
              >
                {availablePeriods.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} {p.isActive ? '(Aktif)' : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="min-w-0">
              <label className="block text-xs font-semibold text-[#172B36] dark:text-[#D9E8E2] mb-1 truncate">
                Nama Ekstrakurikuler
              </label>
              <select
                value={selectedEkskulId}
                onChange={(e) => setSelectedEkskulId(e.target.value)}
                className="w-full min-w-0 px-2.5 py-1.5 text-sm font-medium rounded-lg sneat-input"
              >
                {accessibleExtracurriculars.map((ek) => (
                  <option key={ek.id} value={ek.id}>
                    {ek.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="min-w-0">
              <label className="block text-xs font-semibold text-[#172B36] dark:text-[#D9E8E2] mb-1 truncate">
                Rombel / Kelas
              </label>
              <select
                value={classFilter}
                onChange={(e) => setClassFilter(e.target.value)}
                className="w-full min-w-0 px-2.5 py-1.5 text-sm font-medium rounded-lg sneat-input"
              >
                <option value="Semua">Semua Kelas ({enrollments.length})</option>
                {mainClassOptions.map((cls) => (
                  <option key={cls.key} value={cls.key}>
                    {formatClassOptionLabel(cls.label)} ({cls.count})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Ringkasan Progres Pengisian */}
          <div className="xl:col-span-5 min-w-0 rounded-[10px] sneat-surface-subtle p-3 flex flex-col justify-between gap-2">
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs">
              <span className="font-semibold text-[#172B36] dark:text-[#F1F6F4] tabular-nums">
                {progressSummary.assessedCount} dari {progressSummary.totalCount} siswa sudah dinilai (
                {progressSummary.assessedPct}%)
              </span>
              <span className="font-semibold text-[#114C5A] dark:text-[#FFC801] tabular-nums">
                {progressSummary.verifiedPct}% Terverifikasi
              </span>
            </div>

            <div className="h-2 w-full rounded-full bg-white dark:bg-[#0F1F28] overflow-hidden flex">
              {progressSummary.totalCount > 0 && (
                <>
                  <div
                    className="h-full bg-[#114C5A] dark:bg-[#FFC801] transition-all duration-300"
                    style={{
                      width: `${Math.round(
                        (progressSummary.verifiedCount / progressSummary.totalCount) * 100
                      )}%`,
                    }}
                    title={`Terverifikasi: ${progressSummary.verifiedCount}`}
                  />
                  <div
                    className="h-full bg-[#FF9932] transition-all duration-300"
                    style={{
                      width: `${Math.round(
                        (progressSummary.draftOnlyCount / progressSummary.totalCount) * 100
                      )}%`,
                    }}
                    title={`Draft: ${progressSummary.draftOnlyCount}`}
                  />
                </>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs tabular-nums">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#D9E8E2] dark:bg-[#114C5A] text-[#114C5A] dark:text-[#D9E8E2] font-semibold">
                {progressSummary.verifiedCount} Terverifikasi
              </span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#FFC801]/30 dark:bg-[#FFC801] text-[#172B36] font-semibold">
                {progressSummary.draftOnlyCount} Draft
              </span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white dark:bg-[#1F3845] border border-[#C2D5CE] dark:border-[#284756] text-[#3C5D68] dark:text-[#96B5AF] font-semibold">
                {progressSummary.unfilledCount} Belum Diisi
              </span>
            </div>
          </div>
        </div>

        {/* 2. Toolbar Filter Status, Keanggotaan & Aksi Massal */}
        <div className="pt-3 border-t border-[#C2D5CE] dark:border-[#284756] space-y-2.5">
          {/* Baris 1: Pencarian, Filter Status & Pendaftaran Anggota */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
            <div className="flex flex-col sm:flex-row sm:items-center gap-2 flex-1 min-w-0">
              <div className="relative w-full sm:w-64 max-w-full shrink-0">
                <Search className="w-4 h-4 text-[#3C5D68] dark:text-[#96B5AF] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={memberSearch}
                  onChange={(e) => setMemberSearch(e.target.value)}
                  placeholder="Cari nama atau NIS siswa..."
                  className="w-full pl-8 pr-7 py-1.5 text-sm rounded-lg sneat-input"
                />
                {memberSearch && (
                  <button
                    type="button"
                    onClick={() => setMemberSearch('')}
                    aria-label="Hapus pencarian siswa"
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-[#3C5D68] hover:text-[#172B36] dark:hover:text-[#F1F6F4] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div
                role="group"
                aria-label="Filter status nilai"
                className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#D9E8E2]/70 dark:bg-[#0F1F28] border border-[#C2D5CE] dark:border-[#284756] self-start sm:self-auto max-w-full"
              >
                {(['Semua', 'Belum Dinilai', 'Draft', 'Terverifikasi'] as const).map((status) => (
                  <button
                    key={status}
                    type="button"
                    onClick={() => setStatusFilter(status)}
                    className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                      statusFilter === status
                        ? 'bg-[#114C5A] text-[#F1F6F4] dark:bg-[#FFC801] dark:text-[#172B36] shadow-xs'
                        : 'text-[#3C5D68] dark:text-[#96B5AF] hover:text-[#172B36] dark:hover:text-[#F1F6F4]'
                    }`}
                  >
                    {status}
                  </button>
                ))}
              </div>
            </div>

            {canWrite && (
              <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                {baseUnenrolledStudents.length > 0 && (
                  <button
                    type="button"
                    disabled={bulkBusy}
                    onClick={() => setEnrollAllConfirmOpen(true)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#9CB8AE] dark:border-[#3A6173] bg-[#D9E8E2]/80 dark:bg-[#114C5A] hover:bg-[#D9E8E2] dark:hover:bg-[#165E6F] disabled:opacity-50 text-xs font-semibold text-[#114C5A] dark:text-[#F1F6F4] whitespace-nowrap cursor-pointer"
                  >
                    <Users className="w-3.5 h-3.5" />
                    <span>Daftarkan Semua Siswa ({baseUnenrolledStudents.length})</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={openEnrollModal}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#9CB8AE] dark:border-[#3A6173] bg-white dark:bg-[#1F3845] hover:bg-[#D9E8E2]/60 dark:hover:bg-[#254352] text-xs font-semibold text-[#172B36] dark:text-[#D9E8E2] whitespace-nowrap cursor-pointer"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>Daftarkan Anggota</span>
                </button>
              </div>
            )}
          </div>

          {/* Baris 2: Ringkasan Tampil + Preset Massal + Simpan / Finalisasi */}
          {canWrite && (
            <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-2.5 pt-2.5 border-t border-[#C2D5CE]/70 dark:border-[#284756]">
              <div className="flex flex-wrap items-center gap-2 text-xs text-[#3C5D68] dark:text-[#96B5AF] min-w-0">
                <span>
                  Menampilkan <strong className="text-[#172B36] dark:text-[#F1F6F4] tabular-nums">{visibleEnrollments.length}</strong> dari{' '}
                  <strong className="text-[#172B36] dark:text-[#F1F6F4] tabular-nums">{enrollments.length}</strong> peserta
                </span>
                {draftCount > 0 && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#FF9932]/25 dark:bg-[#FF9932] text-[#172B36] font-semibold tabular-nums">
                    {draftCount} Belum Difinalisasi
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5 min-w-0 max-w-full">
                <div className="flex flex-wrap sm:inline-flex items-stretch rounded-lg border border-[#9CB8AE] dark:border-[#3A6173] bg-[#F1F6F4] dark:bg-[#1F3845] overflow-hidden max-w-full">
                  <select
                    aria-label="Pilih predikat preset cepat"
                    value={presetGradeChoice}
                    onChange={(e) => setPresetGradeChoice(e.target.value as 'A' | 'B' | 'C' | 'D')}
                    className="min-w-0 flex-1 sm:flex-initial px-2 py-1.5 text-xs font-semibold bg-transparent text-[#172B36] dark:text-[#F1F6F4] focus:outline-none cursor-pointer"
                  >
                    <option value="A">Preset: A (Sangat Berkembang)</option>
                    <option value="B">Preset: B (Berkembang)</option>
                    <option value="C">Preset: C (Cukup Berkembang)</option>
                    <option value="D">Preset: D (Mulai Berkembang)</option>
                  </select>
                  <button
                    type="button"
                    disabled={visibleEnrollments.length === 0}
                    onClick={() => handleBulkPresetPredicate('unfilled')}
                    title="Terapkan predikat preset ke siswa yang belum dinilai"
                    className="px-2.5 py-1.5 border-t sm:border-t-0 sm:border-l border-[#C2D5CE] dark:border-[#3A6173] bg-white dark:bg-[#172B36] hover:bg-[#D9E8E2]/60 dark:hover:bg-[#254352] disabled:opacity-50 text-xs font-semibold text-[#114C5A] dark:text-[#FFC801] whitespace-nowrap cursor-pointer"
                  >
                    Isi Kosong
                  </button>
                  <button
                    type="button"
                    disabled={visibleEnrollments.length === 0}
                    onClick={() => handleBulkPresetPredicate('all_visible')}
                    title="Terapkan predikat preset ke seluruh baris yang tampil"
                    className="px-2.5 py-1.5 border-t sm:border-t-0 border-l border-[#C2D5CE] dark:border-[#3A6173] bg-white dark:bg-[#172B36] hover:bg-[#D9E8E2]/60 dark:hover:bg-[#254352] disabled:opacity-50 text-xs font-semibold text-[#172B36] dark:text-[#D9E8E2] whitespace-nowrap cursor-pointer"
                  >
                    Semua
                  </button>
                </div>

                <button
                  type="button"
                  disabled={bulkBusy || visibleEnrollments.length === 0}
                  onClick={handleSyncAndCopyAttendance}
                  title="Sinkronkan persentase kehadiran terbaru dan salin ke catatan kosong"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#9CB8AE] dark:border-[#3A6173] bg-white dark:bg-[#1F3845] hover:bg-[#D9E8E2]/60 dark:hover:bg-[#254352] disabled:opacity-50 text-xs font-semibold text-[#172B36] dark:text-[#D9E8E2] whitespace-nowrap cursor-pointer"
                >
                  <CopyCheck className="w-3.5 h-3.5" />
                  <span>Salin Kehadiran</span>
                </button>

                <button
                  type="button"
                  disabled={visibleEnrollments.length === 0}
                  onClick={handleAutoDescribeAll}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#9CB8AE] dark:border-[#3A6173] bg-white dark:bg-[#1F3845] hover:bg-[#D9E8E2]/60 dark:hover:bg-[#254352] disabled:opacity-50 text-xs font-semibold text-[#114C5A] dark:text-[#FFC801] whitespace-nowrap cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Template Deskripsi</span>
                </button>

                <button
                  type="button"
                  disabled={bulkBusy || visibleEnrollments.every((e) => e.status === 'Final')}
                  onClick={handleBatchSaveDrafts}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#114C5A]/35 bg-[#D9E8E2] hover:bg-[#C6DDD4] dark:border-[#3A6173] dark:bg-[#1F3845] dark:hover:bg-[#254352] disabled:opacity-50 text-xs font-semibold text-[#114C5A] dark:text-[#D9E8E2] whitespace-nowrap cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{bulkBusy ? 'Menyimpan...' : 'Simpan Draft'}</span>
                </button>

                <button
                  type="button"
                  onClick={handleBulkFinalize}
                  disabled={bulkBusy || visibleEnrollments.every((e) => e.status === 'Final')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#114C5A] hover:bg-[#0D3C47] text-[#F1F6F4] dark:bg-[#FFC801] dark:hover:bg-[#E5B400] dark:text-[#172B36] disabled:opacity-50 text-xs font-semibold shadow-xs whitespace-nowrap cursor-pointer"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Ajukan / Finalisasi Nilai</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Inline Grading Table (Desktop) + Mobile Cards */}
      {loading ? (
        <div className="sneat-card rounded-[12px] p-4 space-y-2.5">
          <div className="h-10 rounded-lg bg-[#D9E8E2] dark:bg-[#1F3845] animate-pulse" />
          <div className="h-10 rounded-lg bg-[#D9E8E2] dark:bg-[#1F3845] animate-pulse" />
          <div className="h-10 rounded-lg bg-[#D9E8E2] dark:bg-[#1F3845] animate-pulse" />
        </div>
      ) : visibleEnrollments.length === 0 ? (
        <div className="sneat-card rounded-[12px] p-8 text-center">
          <h2 className="font-display font-semibold text-base text-[#172B36] dark:text-[#F1F6F4] mb-1">
            {enrollments.length === 0
              ? `Belum Ada Anggota di ${currentEkskul?.name}`
              : 'Tidak Ada Siswa Sesuai Filter'}
          </h2>
          <p className="text-sm text-[#3C5D68] dark:text-[#96B5AF] mb-4">
            {enrollments.length === 0
              ? 'Daftarkan siswa dari master data siswa untuk mulai menginput nilai dan presensi.'
              : 'Ubah kata kunci pencarian, filter kelas, atau filter status nilai untuk melihat data.'}
          </p>
          {enrollments.length === 0 && canWrite ? (
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              {baseUnenrolledStudents.length > 0 && (
                <button
                  type="button"
                  disabled={bulkBusy}
                  onClick={() => setEnrollAllConfirmOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border border-[#9CB8AE] dark:border-[#3A6173] bg-[#D9E8E2] dark:bg-[#114C5A] hover:bg-[#C6DDD4] dark:hover:bg-[#165E6F] disabled:opacity-50 text-[#114C5A] dark:text-[#F1F6F4] text-sm font-semibold cursor-pointer"
                >
                  <Users className="w-4 h-4" />
                  <span>Daftarkan Semua Siswa ({baseUnenrolledStudents.length})</span>
                </button>
              )}
              <button
                type="button"
                onClick={openEnrollModal}
                className="px-3.5 py-1.5 rounded-lg bg-[#114C5A] hover:bg-[#0D3C47] text-[#F1F6F4] dark:bg-[#FFC801] dark:hover:bg-[#E5B400] dark:text-[#172B36] text-sm font-semibold cursor-pointer"
              >
                {classFilter === 'Semua'
                  ? 'Daftarkan Anggota Pertama'
                  : `Daftarkan Anggota ${formatClassOptionLabel(selectedMainClassLabel)}`}
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                setMemberSearch('');
                setStatusFilter('Semua');
                setClassFilter('Semua');
              }}
              className="px-3.5 py-1.5 rounded-lg border border-[#9CB8AE] dark:border-[#3A6173] bg-white dark:bg-[#1F3845] text-sm font-semibold text-[#172B36] dark:text-[#D9E8E2] cursor-pointer"
            >
              Reset Filter Tampilan
            </button>
          )}
        </div>
      ) : (
        <>
          {/* Keyboard Grid Quick Navigation & Helper Strip (Per Indikator / Predikat) */}
          {canWrite && (
            <div className="hidden lg:block sneat-card rounded-[12px] px-3.5 py-2.5 space-y-2 text-xs text-[#3C5D68] dark:text-[#96B5AF]">
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-2.5 min-w-0 flex-1">
                  <Keyboard className="w-4 h-4 text-[#114C5A] dark:text-[#FFC801] shrink-0" />
                  <span className="truncate max-w-full min-w-0">
                    {activeRowId ? (
                      <>
                        Aktif:{' '}
                        <strong className="text-[#172B36] dark:text-[#F1F6F4]">
                          {visibleEnrollments.find((e) => e.id === activeRowId)?.studentName || '-'}
                        </strong>
                        {' · '}
                        <span className="font-semibold text-[#114C5A] dark:text-[#FFC801]">
                          {activeTarget.kind === 'description'
                            ? 'Deskripsi Capaian'
                            : activeTarget.kind === 'predicate'
                            ? 'Predikat Manual'
                            : `Indikator ${activeTarget.index + 1}: ${
                                activeIndicators[activeTarget.index] || '-'
                              }`}
                        </span>
                      </>
                    ) : (
                      'Pilih indikator/predikat tujuan atau tekan / untuk mulai input cepat'
                    )}
                  </span>
                  <select
                    ref={quickJumpSelectRef}
                    aria-label="Lompat cepat ke siswa pada indikator atau predikat aktif"
                    value={activeRowId || ''}
                    onChange={(e) => {
                      const targetId = e.target.value;
                      if (!targetId) return;
                      setActiveRowId(targetId);
                      const idx = visibleEnrollments.findIndex((row) => row.id === targetId);
                      if (idx >= 0) {
                        if (!focusRowWithTarget(idx, activeTarget)) {
                          const rowEl = gridRef.current?.querySelector<HTMLElement>(
                            `[data-ek-row="${targetId}"]`
                          );
                          rowEl?.scrollIntoView({ block: 'center', behavior: 'smooth' });
                        }
                      }
                    }}
                    className="px-2 py-1 text-xs font-medium rounded-md sneat-input min-w-0 max-w-[230px]"
                  >
                    <option value="">Lompat ke Siswa ({visibleEnrollments.length})...</option>
                    {visibleEnrollments.map((st, idx) => (
                      <option key={st.id} value={st.id}>
                        {idx + 1}. {st.studentName} ({getRowDisplayStatus(st)})
                      </option>
                    ))}
                  </select>
                </div>

                <button
                  type="button"
                  onClick={() => setShortcutsHelpOpen(true)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[#9CB8AE] dark:border-[#3A6173] bg-[#D9E8E2]/80 dark:bg-[#1F3845] text-[#114C5A] dark:text-[#FFC801] font-semibold hover:bg-[#D9E8E2] dark:hover:bg-[#254352] cursor-pointer shrink-0"
                >
                  <span>? Pintasan Grid</span>
                </button>
              </div>

              {/* Per-Indicator / Predicate Quick-Jump Buttons */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#C2D5CE] dark:border-[#284756]">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs font-semibold text-[#3C5D68] dark:text-[#96B5AF] mr-1">
                    Navigasi Cepat Kolom:
                  </span>
                  {activeIndicators.map((ind, idx) => {
                    const selected =
                      activeTarget.kind === 'indicator' && activeTarget.index === idx;
                    return (
                      <button
                        key={ind}
                        type="button"
                        onClick={() => jumpToTargetColumn({ kind: 'indicator', index: idx })}
                        className={`px-2 py-0.5 rounded-md text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                          selected
                            ? 'bg-[#114C5A] text-[#F1F6F4] border-[#114C5A] dark:bg-[#FFC801] dark:text-[#172B36] dark:border-[#FFC801]'
                            : 'bg-[#F1F6F4] dark:bg-[#1F3845] text-[#172B36] dark:text-[#D9E8E2] border-[#C2D5CE] dark:border-[#284756] hover:border-[#114C5A]/60 dark:hover:border-[#FFC801]/60'
                        }`}
                      >
                        {idx + 1}. {ind}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => jumpToTargetColumn({ kind: 'predicate' })}
                    className={`px-2 py-0.5 rounded-md text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                      activeTarget.kind === 'predicate'
                        ? 'bg-[#114C5A] text-[#F1F6F4] border-[#114C5A] dark:bg-[#FFC801] dark:text-[#172B36] dark:border-[#FFC801]'
                        : 'bg-[#F1F6F4] dark:bg-[#1F3845] text-[#172B36] dark:text-[#D9E8E2] border-[#C2D5CE] dark:border-[#284756] hover:border-[#114C5A]/60 dark:hover:border-[#FFC801]/60'
                    }`}
                  >
                    Predikat
                  </button>
                  <button
                    type="button"
                    onClick={() => jumpToTargetColumn({ kind: 'description' })}
                    className={`px-2 py-0.5 rounded-md text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                      activeTarget.kind === 'description'
                        ? 'bg-[#114C5A] text-[#F1F6F4] border-[#114C5A] dark:bg-[#FFC801] dark:text-[#172B36] dark:border-[#FFC801]'
                        : 'bg-[#F1F6F4] dark:bg-[#1F3845] text-[#172B36] dark:text-[#D9E8E2] border-[#C2D5CE] dark:border-[#284756] hover:border-[#114C5A]/60 dark:hover:border-[#FFC801]/60'
                    }`}
                  >
                    Deskripsi
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                  <span>
                    <kbd className="px-1 py-0.5 rounded bg-[#F1F6F4] dark:bg-[#1F3845] border border-[#9CB8AE] dark:border-[#3A6173] font-mono text-[#172B36] dark:text-[#F1F6F4]">
                      ↑ ↓ / Enter
                    </kbd>{' '}
                    Siswa
                  </span>
                  <span>
                    <kbd className="px-1 py-0.5 rounded bg-[#F1F6F4] dark:bg-[#1F3845] border border-[#9CB8AE] dark:border-[#3A6173] font-mono text-[#172B36] dark:text-[#F1F6F4]">
                      Alt+I
                    </kbd>{' '}
                    Kolom
                  </span>
                  <span>
                    <kbd className="px-1 py-0.5 rounded bg-[#F1F6F4] dark:bg-[#1F3845] border border-[#9CB8AE] dark:border-[#3A6173] font-mono text-[#172B36] dark:text-[#F1F6F4]">
                      Alt+1..4
                    </kbd>{' '}
                    Isi &amp; Lanjut
                  </span>
                  <span>
                    <kbd className="px-1 py-0.5 rounded bg-[#F1F6F4] dark:bg-[#1F3845] border border-[#9CB8AE] dark:border-[#3A6173] font-mono text-[#172B36] dark:text-[#F1F6F4]">
                      Ctrl+S
                    </kbd>{' '}
                    Draf
                  </span>
                  <span>
                    <kbd className="px-1 py-0.5 rounded bg-[#F1F6F4] dark:bg-[#1F3845] border border-[#9CB8AE] dark:border-[#3A6173] font-mono text-[#172B36] dark:text-[#F1F6F4]">
                      Ctrl+Enter
                    </kbd>{' '}
                    Final
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* 3. Desktop Inline Grading Table */}
          <div className="hidden lg:block sneat-card rounded-[12px] overflow-hidden">
            <div className="overflow-x-auto">
              <table ref={gridRef} className="w-full table-auto text-left border-collapse">
                <thead>
                  <tr className="sneat-table-head text-xs font-semibold">
                    <th className="py-2.5 px-2.5 text-center w-10">No</th>
                    <th className="py-2.5 px-2.5 min-w-[175px]">Siswa &amp; Kelas</th>
                    <th className="py-2.5 px-2.5 min-w-[120px]">Kehadiran</th>
                    <th className="py-2.5 px-2.5 min-w-[265px]">Penilaian (Indikator / Predikat)</th>
                    <th className="py-2.5 px-2 text-center min-w-[104px]">Nilai Akhir</th>
                    <th className="py-2.5 px-2.5 min-w-[215px]">Deskripsi Capaian / Catatan</th>
                    <th className={`py-2.5 px-2.5 ${canWrite ? 'text-right min-w-[144px]' : 'text-center min-w-[112px]'}`}>
                      {canWrite ? (
                        <div className="flex flex-col items-end gap-1">
                          <span>Status &amp; Aksi</span>
                          {removableFilteredEnrollments.length > 0 && (
                            <button
                              type="button"
                              disabled={bulkBusy}
                              onClick={() => setRemoveFilteredConfirmOpen(true)}
                              title={`Keluarkan ${removableFilteredEnrollments.length} anggota yang sedang tampil`}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-red-300 dark:border-red-500/40 bg-red-50 dark:bg-red-500/15 hover:bg-red-100 dark:hover:bg-red-500/25 disabled:opacity-50 text-xs font-semibold text-[#B91C1C] dark:text-red-300 whitespace-nowrap cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>Keluarkan ({removableFilteredEnrollments.length})</span>
                            </button>
                          )}
                        </div>
                      ) : (
                        <span>Status</span>
                      )}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#C2D5CE] dark:divide-[#284756] text-sm leading-snug">
                  {visibleEnrollments.map((item, rowIdx) => {
                    const d = getRowDraft(item);
                    const { liveFinal, livePred } = computePreview(d);
                    const isLocked = item.status === 'Final' && !isCoordinatorOrAdmin;
                    const isRowBusy = savingId === item.id;
                    const isRowActive = activeRowId === item.id;
                    const isDirty = isRowDirty(item);
                    const rowStatus = getRowDisplayStatus(item);
                    const attPct = computeAttendancePct(item);
                    const descColIdx = d.omitNumericScore ? 1 : activeIndicators.length;
                    const effectiveClass = getEffectiveEnrollmentClass(item);

                    let predTone =
                      'bg-[#F1F6F4] text-[#172B36] border-[#C2D5CE] dark:bg-[#1F3845] dark:text-[#D9E8E2] dark:border-[#284756]';
                    if (livePred === 'A') {
                      predTone =
                        'bg-[#D9E8E2] text-[#114C5A] border-[#9CB8AE] dark:bg-[#114C5A] dark:text-[#F1F6F4] dark:border-[#3A6173]';
                    } else if (livePred === 'B') {
                      predTone =
                        'bg-[#FFC801]/25 text-[#172B36] border-[#FFC801]/65 dark:bg-[#FFC801] dark:text-[#172B36] dark:border-[#FFC801]';
                    } else if (livePred === 'C') {
                      predTone =
                        'bg-[#FF9932]/25 text-[#172B36] border-[#FF9932]/65 dark:bg-[#FF9932] dark:text-[#172B36] dark:border-[#FF9932]';
                    } else if (livePred === 'D') {
                      predTone =
                        'bg-red-50 text-[#B91C1C] border-red-300/80 dark:bg-red-500/15 dark:text-red-300 dark:border-red-500/35';
                    }

                    const statusBadgeClass =
                      rowStatus === 'Terverifikasi'
                        ? 'bg-[#D9E8E2] text-[#114C5A] border-[#9CB8AE] dark:bg-[#114C5A] dark:text-[#D9E8E2] dark:border-[#3A6173]'
                        : rowStatus === 'Draft'
                        ? 'bg-[#FFC801]/25 text-[#172B36] border-[#FFC801]/60 dark:bg-[#FFC801] dark:text-[#172B36] dark:border-[#FFC801]'
                        : 'bg-[#F1F6F4] text-[#3C5D68] border-[#C2D5CE] dark:bg-[#1F3845] dark:text-[#96B5AF] dark:border-[#284756]';

                    return (
                      <tr
                        key={`${item.ekskulId}_${item.id}`}
                        data-ek-row={item.id}
                        onFocusCapture={() => setActiveRowId(item.id)}
                        className={`align-top transition-colors ${
                          isRowActive
                            ? 'bg-[#D9E8E2]/65 dark:bg-[#114C5A]/45'
                            : isDirty
                            ? 'bg-[#FFC801]/[0.10] dark:bg-[#FFC801]/[0.08] hover:bg-[#FFC801]/[0.16] dark:hover:bg-[#FFC801]/[0.12]'
                            : rowIdx % 2 === 1
                            ? 'bg-[#F1F6F4]/70 dark:bg-[#14252E] hover:bg-[#D9E8E2]/45 dark:hover:bg-[#1F3845]/75'
                            : 'hover:bg-[#D9E8E2]/45 dark:hover:bg-[#1F3845]/75'
                        }`}
                      >
                        <td className="py-2.5 px-2.5 text-center text-xs font-semibold text-[#3C5D68] dark:text-[#96B5AF] tabular-nums">
                          {rowIdx + 1}
                        </td>

                        <td className="py-2.5 px-2.5">
                          <p className="font-semibold text-sm text-[#172B36] dark:text-[#F1F6F4] break-words">
                            {item.studentName}
                          </p>
                          <p className="text-xs tabular-nums text-[#3C5D68] dark:text-[#96B5AF] mt-0.5">
                            {effectiveClass ? formatClassOptionLabel(effectiveClass) : 'Tanpa Kelas'} · NIS {item.studentNis}
                          </p>
                          {isDirty && (
                            <p className="text-[11px] font-semibold text-[#9A4A00] dark:text-[#FF9932] mt-1">
                              Belum disimpan
                            </p>
                          )}
                        </td>

                        <td className="py-2.5 px-2.5">
                          <div className="space-y-1">
                            <div className="flex items-center justify-between gap-1.5 text-xs tabular-nums">
                              <span className="font-bold text-[#172B36] dark:text-[#F1F6F4]">
                                {attPct !== null ? `${attPct}%` : 'Belum ada'}
                              </span>
                              <span className="text-[#3C5D68] dark:text-[#96B5AF] whitespace-nowrap">
                                H {item.attendanceCount}/{item.totalMeetings}
                              </span>
                            </div>
                            {attPct !== null && (
                              <div className="h-1.5 w-full rounded-full bg-[#D9E8E2] dark:bg-[#0F1F28] overflow-hidden">
                                <div
                                  className={`h-full rounded-full ${
                                    attPct >= 80
                                      ? 'bg-[#114C5A] dark:bg-[#FFC801]'
                                      : attPct >= 60
                                      ? 'bg-[#FF9932]'
                                      : 'bg-red-500'
                                  }`}
                                  style={{ width: `${attPct}%` }}
                                />
                              </div>
                            )}
                            <p className="text-[11px] tabular-nums text-[#3C5D68] dark:text-[#96B5AF] whitespace-nowrap">
                              S {item.sickCount ?? 0} · I {item.permissionCount ?? 0} · A{' '}
                              {item.alphaCount ?? 0}
                            </p>
                          </div>
                        </td>

                        <td className="py-2.5 px-2.5">
                          <div className="space-y-2">
                            <div className="flex items-center justify-between gap-2 pb-1 border-b border-[#C2D5CE]/70 dark:border-[#284756]">
                              <span className="text-[11px] font-semibold text-[#3C5D68] dark:text-[#96B5AF]">
                                Mode: {d.omitNumericScore ? 'Predikat Langsung' : 'Skor Indikator'}
                              </span>
                              <button
                                type="button"
                                data-grid-row={rowIdx}
                                data-grid-mode="true"
                                disabled={!canWrite || isLocked}
                                onClick={() => {
                                  const nextOmit = !d.omitNumericScore;
                                  updateDraftField(item.id, 'omitNumericScore', nextOmit);
                                  setActiveTarget(
                                    nextOmit ? { kind: 'predicate' } : { kind: 'indicator', index: 0 }
                                  );
                                }}
                                title="Ganti mode input antara Angka dan Predikat (Alt+M)"
                                className="px-2 py-0.5 rounded-md border border-[#9CB8AE] dark:border-[#3A6173] bg-[#F1F6F4] dark:bg-[#1F3845] text-[11px] font-semibold text-[#114C5A] dark:text-[#FFC801] hover:bg-[#D9E8E2] dark:hover:bg-[#254352] disabled:opacity-50 whitespace-nowrap cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#114C5A]/40 dark:focus:ring-[#FFC801]/40 shrink-0"
                              >
                                {d.omitNumericScore ? 'Pakai Angka' : 'Pakai Predikat'}
                              </button>
                            </div>

                            {d.omitNumericScore ? (
                              <div className="space-y-1.5">
                                {/* Segmented Pill Predikat (1-klik) */}
                                <div
                                  role="group"
                                  aria-label={`Pilih predikat untuk ${item.studentName}`}
                                  className="grid grid-cols-4 gap-1 p-1 rounded-lg bg-[#D9E8E2]/70 dark:bg-[#0F1F28] border border-[#C2D5CE] dark:border-[#284756]"
                                >
                                  {PREDICATE_PILLS.map((pill) => {
                                    const selected = d.manualPredicate === pill.value;
                                    return (
                                      <button
                                        key={pill.value}
                                        type="button"
                                        disabled={!canWrite || isLocked}
                                        title={`${pill.value} — ${pill.label}`}
                                        onClick={() =>
                                          updateDraftField(item.id, 'manualPredicate', pill.value)
                                        }
                                        className={`px-1.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 ${
                                          selected
                                            ? 'bg-[#114C5A] text-[#F1F6F4] dark:bg-[#FFC801] dark:text-[#172B36] shadow-xs'
                                            : 'text-[#172B36] dark:text-[#D9E8E2] hover:bg-white/80 dark:hover:bg-[#1F3845]'
                                        }`}
                                      >
                                        {pill.short}
                                      </button>
                                    );
                                  })}
                                </div>
                                <select
                                  data-grid-row={rowIdx}
                                  data-grid-col={0}
                                  disabled={!canWrite || isLocked}
                                  value={d.manualPredicate}
                                  onFocus={() => setActiveTarget({ kind: 'predicate' })}
                                  onChange={(e) =>
                                    updateDraftField(
                                      item.id,
                                      'manualPredicate',
                                      e.target.value as GradePredicate
                                    )
                                  }
                                  onKeyDown={(e) => {
                                    const lowerKey = e.key.toLowerCase();
                                    const quickMap: Record<string, 'A' | 'B' | 'C' | 'D'> = {
                                      '1': 'A',
                                      '2': 'B',
                                      '3': 'C',
                                      '4': 'D',
                                      a: 'A',
                                      b: 'B',
                                      c: 'C',
                                      d: 'D',
                                    };
                                    if (
                                      !e.ctrlKey &&
                                      !e.metaKey &&
                                      !e.altKey &&
                                      quickMap[lowerKey]
                                    ) {
                                      e.preventDefault();
                                      applySingleTargetPreset(
                                        item,
                                        { kind: 'predicate' },
                                        quickMap[lowerKey],
                                        true
                                      );
                                    } else if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
                                      e.preventDefault();
                                      if (e.shiftKey) {
                                        focusAdjacentEditableRow(rowIdx, -1, { kind: 'predicate' });
                                      } else {
                                        focusAdjacentEditableRow(rowIdx, 1, { kind: 'predicate' });
                                      }
                                    } else if (e.altKey && e.key === 'ArrowDown') {
                                      e.preventDefault();
                                      focusAdjacentEditableRow(rowIdx, 1, { kind: 'predicate' });
                                    } else if (e.altKey && e.key === 'ArrowUp') {
                                      e.preventDefault();
                                      focusAdjacentEditableRow(rowIdx, -1, { kind: 'predicate' });
                                    } else if (e.altKey && e.key === 'ArrowRight') {
                                      e.preventDefault();
                                      focusGridCell(rowIdx, 1);
                                    }
                                  }}
                                  className={`w-full min-w-0 px-2.5 py-1 text-xs font-medium rounded-lg sneat-input disabled:opacity-60 ${
                                    isRowActive && activeTarget.kind === 'predicate'
                                      ? 'border-[#114C5A] dark:border-[#FFC801] ring-2 ring-[#114C5A]/25 dark:ring-[#FFC801]/25'
                                      : ''
                                  }`}
                                >
                                  <option value="-">-- Pilih Predikat --</option>
                                  <option value="A">A — Sangat Berkembang</option>
                                  <option value="B">B — Berkembang</option>
                                  <option value="C">C — Cukup Berkembang</option>
                                  <option value="D">D — Mulai Berkembang</option>
                                </select>
                              </div>
                            ) : (
                              <div className="space-y-1.5">
                                {activeIndicators.map((ind, indIdx) => {
                                  const isIndFocused =
                                    isRowActive &&
                                    activeTarget.kind === 'indicator' &&
                                    activeTarget.index === indIdx;
                                  return (
                                    <div
                                      key={ind}
                                      className={`flex items-center justify-between gap-2.5 rounded-md px-2 py-0.5 transition-colors ${
                                        isIndFocused
                                          ? 'bg-[#D9E8E2] dark:bg-[#114C5A]'
                                          : ''
                                      }`}
                                    >
                                      <span
                                        className={`min-w-0 flex-1 text-xs sm:text-sm leading-snug break-words ${
                                          isIndFocused
                                            ? 'font-semibold text-[#114C5A] dark:text-[#FFC801]'
                                            : 'text-[#1D3542] dark:text-[#D9E8E2]'
                                        }`}
                                      >
                                        {ind}
                                      </span>
                                      <input
                                        type="number"
                                        min={0}
                                        max={100}
                                        data-grid-row={rowIdx}
                                        data-grid-col={indIdx}
                                        disabled={!canWrite || isLocked}
                                        value={d.indicatorScores[ind] ?? 0}
                                        onFocus={(e) => {
                                          e.currentTarget.select();
                                          setActiveTarget({ kind: 'indicator', index: indIdx });
                                        }}
                                        onChange={(e) =>
                                          updateIndicatorScore(
                                            item.id,
                                            ind,
                                            clampScore(Number(e.target.value))
                                          )
                                        }
                                        onKeyDown={(e) => {
                                          if (e.key === 'ArrowDown') {
                                            e.preventDefault();
                                            focusAdjacentEditableRow(rowIdx, 1, {
                                              kind: 'indicator',
                                              index: indIdx,
                                            });
                                          } else if (e.key === 'ArrowUp') {
                                            e.preventDefault();
                                            focusAdjacentEditableRow(rowIdx, -1, {
                                              kind: 'indicator',
                                              index: indIdx,
                                            });
                                          } else if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
                                            e.preventDefault();
                                            if (e.shiftKey) {
                                              focusAdjacentEditableRow(rowIdx, -1, {
                                                kind: 'indicator',
                                                index: indIdx,
                                              });
                                            } else {
                                              let moved = false;
                                              for (
                                                let r = rowIdx + 1;
                                                r < visibleEnrollments.length;
                                                r++
                                              ) {
                                                if (
                                                  focusRowWithTarget(r, {
                                                    kind: 'indicator',
                                                    index: indIdx,
                                                  })
                                                ) {
                                                  moved = true;
                                                  break;
                                                }
                                              }
                                              if (!moved) {
                                                const nextCol = indIdx + 1;
                                                if (nextCol < activeIndicators.length) {
                                                  for (let r = 0; r < visibleEnrollments.length; r++) {
                                                    if (
                                                      focusRowWithTarget(r, {
                                                        kind: 'indicator',
                                                        index: nextCol,
                                                      })
                                                    ) {
                                                      break;
                                                    }
                                                  }
                                                } else {
                                                  focusGridCell(rowIdx, descColIdx);
                                                }
                                              }
                                            }
                                          } else if (e.altKey && e.key === 'ArrowRight') {
                                            e.preventDefault();
                                            focusGridCell(rowIdx, Math.min(descColIdx, indIdx + 1));
                                          } else if (e.altKey && e.key === 'ArrowLeft') {
                                            e.preventDefault();
                                            focusGridCell(rowIdx, Math.max(0, indIdx - 1));
                                          }
                                        }}
                                        aria-label={`${ind} untuk ${item.studentName}`}
                                        className="w-16 px-2 py-0.5 text-sm font-semibold tabular-nums text-right rounded-md sneat-input disabled:opacity-60 shrink-0"
                                      />
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        </td>

                        <td className="py-2.5 px-2 text-center">
                          <div className={`px-2 py-1.5 rounded-lg border ${predTone}`}>
                            <p className="tabular-nums font-bold text-sm whitespace-nowrap">
                              {d.omitNumericScore
                                ? livePred
                                : liveFinal > 0
                                ? `${liveFinal.toFixed(1)} (${livePred})`
                                : '-'}
                            </p>
                            <p className="text-[11px] font-medium leading-tight mt-0.5 break-words">
                              {getPredicateLabel(livePred)}
                            </p>
                          </div>
                        </td>

                        <td className="py-2.5 px-2.5">
                          <div className="space-y-1.5">
                            <textarea
                              rows={2}
                              maxLength={500}
                              data-grid-row={rowIdx}
                              data-grid-col={descColIdx}
                              disabled={!canWrite || isLocked}
                              value={d.description}
                              onFocus={() => setActiveTarget({ kind: 'description' })}
                              onChange={(e) => updateDraftField(item.id, 'description', e.target.value)}
                              onKeyDown={(e) => {
                                if (e.altKey && e.key === 'ArrowDown') {
                                  e.preventDefault();
                                  focusAdjacentEditableRow(rowIdx, 1, { kind: 'description' });
                                } else if (e.altKey && e.key === 'ArrowUp') {
                                  e.preventDefault();
                                  focusAdjacentEditableRow(rowIdx, -1, { kind: 'description' });
                                } else if (e.altKey && e.key === 'ArrowLeft') {
                                  e.preventDefault();
                                  focusGridCell(rowIdx, Math.max(0, descColIdx - 1));
                                }
                              }}
                              placeholder="Deskripsi capaian / catatan pembina..."
                              className="w-full min-w-0 px-2.5 py-1 text-sm leading-snug rounded-lg sneat-input disabled:opacity-60"
                            />
                            {canWrite && !isLocked && (
                              <button
                                type="button"
                                onClick={() => handleAutoDescribe(item)}
                                className="inline-flex items-center gap-1 text-xs font-semibold text-[#114C5A] hover:text-[#0D3C47] dark:text-[#FFC801] cursor-pointer"
                              >
                                <Sparkles className="w-3 h-3" />
                                <span>Template Otomatis</span>
                              </button>
                            )}
                          </div>
                        </td>

                        <td className={`py-2.5 px-2.5 ${canWrite ? 'text-right' : 'text-center'}`}>
                          <div className={`flex flex-col gap-1.5 ${canWrite ? 'items-end' : 'items-center'}`}>
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-md border text-xs font-semibold whitespace-nowrap ${statusBadgeClass}`}
                            >
                              {rowStatus}
                            </span>

                            {canWrite && (
                              <>
                                {item.status === 'Final' ? (
                                  isCoordinatorOrAdmin ? (
                                    <div className="flex flex-wrap justify-end items-center gap-1">
                                      <button
                                        type="button"
                                        disabled={isRowBusy}
                                        onClick={() => handleUnlock(item)}
                                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[#9CB8AE] dark:border-[#3A6173] bg-[#F1F6F4] dark:bg-[#1F3845] text-xs font-semibold text-[#172B36] dark:text-[#D9E8E2] hover:bg-[#D9E8E2] dark:hover:bg-[#254352] whitespace-nowrap cursor-pointer"
                                      >
                                        <Unlock className="w-3 h-3" />
                                        <span>Buka</span>
                                      </button>
                                      <button
                                        type="button"
                                        disabled={isRowBusy}
                                        onClick={() => handleSaveRow(item, 'Final')}
                                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#114C5A] hover:bg-[#0D3C47] text-[#F1F6F4] dark:bg-[#FFC801] dark:hover:bg-[#E5B400] dark:text-[#172B36] text-xs font-semibold whitespace-nowrap cursor-pointer"
                                      >
                                        <Save className="w-3 h-3" />
                                        <span>Simpan</span>
                                      </button>
                                    </div>
                                  ) : (
                                    <span className="inline-flex items-center gap-1 text-xs text-[#3C5D68] dark:text-[#96B5AF] whitespace-nowrap">
                                      <Lock className="w-3 h-3" />
                                      <span>Terkunci</span>
                                    </span>
                                  )
                                ) : (
                                  <div className="flex flex-wrap justify-end items-center gap-1">
                                    <button
                                      type="button"
                                      disabled={isRowBusy}
                                      onClick={() => handleSaveRow(item, 'Draft')}
                                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[#9CB8AE] dark:border-[#3A6173] bg-white dark:bg-[#1F3845] text-xs font-semibold text-[#172B36] dark:text-[#D9E8E2] hover:bg-[#D9E8E2]/60 dark:hover:bg-[#254352] whitespace-nowrap cursor-pointer"
                                    >
                                      <Save className="w-3 h-3" />
                                      <span>Draf</span>
                                    </button>
                                    <button
                                      type="button"
                                      disabled={isRowBusy || livePred === '-'}
                                      onClick={() => handleSaveRow(item, 'Final')}
                                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#114C5A] hover:bg-[#0D3C47] text-[#F1F6F4] dark:bg-[#FFC801] dark:hover:bg-[#E5B400] dark:text-[#172B36] disabled:opacity-50 text-xs font-semibold whitespace-nowrap cursor-pointer"
                                    >
                                      <CheckCircle2 className="w-3 h-3" />
                                      <span>Final</span>
                                    </button>
                                  </div>
                                )}

                                {(!isLocked || isCoordinatorOrAdmin) && (
                                  <button
                                    type="button"
                                    disabled={isRowBusy}
                                    onClick={() => handleRemoveMember(item)}
                                    className="inline-flex items-center gap-1 text-xs font-medium text-[#DC2626] dark:text-red-400 hover:underline whitespace-nowrap cursor-pointer"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                    <span>Keluarkan</span>
                                  </button>
                                )}
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile Card View */}
          <div className="lg:hidden space-y-3">
            {canWrite && removableFilteredEnrollments.length > 0 && (
              <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-red-300 dark:border-red-500/35 bg-red-50/80 dark:bg-red-500/10">
                <span className="text-xs font-semibold text-[#172B36] dark:text-[#D9E8E2] tabular-nums">
                  {visibleEnrollments.length} peserta terfilter
                </span>
                <button
                  type="button"
                  disabled={bulkBusy}
                  onClick={() => setRemoveFilteredConfirmOpen(true)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-red-300 dark:border-red-500/40 bg-white dark:bg-[#172B36] hover:bg-red-50 dark:hover:bg-red-500/20 disabled:opacity-50 text-xs font-semibold text-[#DC2626] dark:text-red-300 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Keluarkan ({removableFilteredEnrollments.length})</span>
                </button>
              </div>
            )}
            {visibleEnrollments.map((item, idx) => {
              const d = getRowDraft(item);
              const { liveFinal, livePred } = computePreview(d);
              const isLocked = item.status === 'Final' && !isCoordinatorOrAdmin;
              const isRowBusy = savingId === item.id;
              const isDirty = isRowDirty(item);
              const rowStatus = getRowDisplayStatus(item);
              const attPct = computeAttendancePct(item);

              let predTone =
                'bg-[#F1F6F4] text-[#172B36] border-[#C2D5CE] dark:bg-[#1F3845] dark:text-[#D9E8E2] dark:border-[#284756]';
              if (livePred === 'A') {
                predTone =
                  'bg-[#D9E8E2] text-[#114C5A] border-[#9CB8AE] dark:bg-[#114C5A] dark:text-[#F1F6F4] dark:border-[#3A6173]';
              } else if (livePred === 'B') {
                predTone =
                  'bg-[#FFC801]/25 text-[#172B36] border-[#FFC801]/65 dark:bg-[#FFC801] dark:text-[#172B36] dark:border-[#FFC801]';
              } else if (livePred === 'C') {
                predTone =
                  'bg-[#FF9932]/25 text-[#172B36] border-[#FF9932]/65 dark:bg-[#FF9932] dark:text-[#172B36] dark:border-[#FF9932]';
              } else if (livePred === 'D') {
                predTone =
                  'bg-red-50 text-[#B91C1C] border-red-300 dark:bg-red-500/15 dark:text-red-300 dark:border-red-500/35';
              }

              return (
                <div key={`${item.ekskulId}_${item.id}`} className="sneat-card rounded-[12px] p-3.5 space-y-2.5">
                  <div className="flex items-start justify-between gap-3 pb-2.5 border-b border-[#C2D5CE] dark:border-[#284756]">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-semibold text-[#3C5D68] dark:text-[#96B5AF] tabular-nums">
                          #{idx + 1}
                        </span>
                        <h3 className="font-display font-semibold text-base text-[#172B36] dark:text-[#F1F6F4]">
                          {item.studentName}
                        </h3>
                        <span
                          className={`px-1.5 py-0.5 rounded text-xs font-semibold ${
                            rowStatus === 'Terverifikasi'
                              ? 'bg-[#D9E8E2] text-[#114C5A] dark:bg-[#114C5A] dark:text-[#D9E8E2]'
                              : rowStatus === 'Draft'
                              ? 'bg-[#FFC801]/25 text-[#172B36] dark:bg-[#FFC801] dark:text-[#172B36]'
                              : 'bg-[#F1F6F4] text-[#3C5D68] dark:bg-[#1F3845] dark:text-[#96B5AF]'
                          }`}
                        >
                          {rowStatus}
                        </span>
                        {isDirty && (
                          <span className="text-[11px] font-semibold text-[#9A4A00] dark:text-[#FF9932]">
                            · Belum disimpan
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[#3C5D68] dark:text-[#96B5AF] mt-0.5 tabular-nums">
                        NIS {item.studentNis} · {formatClassOptionLabel(getEffectiveEnrollmentClass(item))}
                      </p>
                      <p className="text-xs text-[#3C5D68] dark:text-[#96B5AF] mt-0.5 tabular-nums">
                        Kehadiran {attPct !== null ? `${attPct}%` : '-'} · H {item.attendanceCount}/
                        {item.totalMeetings} · S {item.sickCount ?? 0} · I {item.permissionCount ?? 0} · A{' '}
                        {item.alphaCount ?? 0}
                      </p>
                    </div>
                    <div className={`px-2.5 py-1 rounded-lg text-center shrink-0 border ${predTone}`}>
                      <p className="tabular-nums font-bold text-sm">
                        {d.omitNumericScore
                          ? livePred
                          : liveFinal > 0
                          ? `${liveFinal.toFixed(1)} (${livePred})`
                          : '-'}
                      </p>
                      <p className="text-xs">{getPredicateLabel(livePred)}</p>
                    </div>
                  </div>

                  {canWrite && !isLocked && (
                    <div className="inline-flex rounded-lg bg-[#D9E8E2]/70 dark:bg-[#0F1F28] p-1 gap-1 border border-[#C2D5CE] dark:border-[#284756]">
                      <button
                        type="button"
                        onClick={() => updateDraftField(item.id, 'omitNumericScore', false)}
                        className={`px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                          !d.omitNumericScore
                            ? 'bg-[#114C5A] text-[#F1F6F4] dark:bg-[#FFC801] dark:text-[#172B36] shadow-xs'
                            : 'text-[#3C5D68] dark:text-[#96B5AF]'
                        }`}
                      >
                        Angka + Predikat
                      </button>
                      <button
                        type="button"
                        onClick={() => updateDraftField(item.id, 'omitNumericScore', true)}
                        className={`px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                          d.omitNumericScore
                            ? 'bg-[#114C5A] text-[#F1F6F4] dark:bg-[#FFC801] dark:text-[#172B36] shadow-xs'
                            : 'text-[#3C5D68] dark:text-[#96B5AF]'
                        }`}
                      >
                        Predikat Saja
                      </button>
                    </div>
                  )}

                  {d.omitNumericScore ? (
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-1.5">
                      {PREDICATE_PILLS.map((pill) => {
                        const selected = d.manualPredicate === pill.value;
                        return (
                          <button
                            key={pill.value}
                            type="button"
                            disabled={!canWrite || isLocked}
                            onClick={() =>
                              updateDraftField(item.id, 'manualPredicate', pill.value)
                            }
                            className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold text-left sm:text-center transition-colors cursor-pointer disabled:opacity-50 ${
                              selected
                                ? 'bg-[#114C5A] border-[#114C5A] text-[#F1F6F4] dark:bg-[#FFC801] dark:border-[#FFC801] dark:text-[#172B36]'
                                : 'bg-[#F1F6F4] dark:bg-[#1F3845] border-[#C2D5CE] dark:border-[#284756] text-[#172B36] dark:text-[#D9E8E2]'
                            }`}
                          >
                            {pill.short} · {pill.label}
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      {activeIndicators.map((ind) => (
                        <div key={ind} className="flex items-center justify-between gap-3">
                          <label className="min-w-0 flex-1 text-sm font-medium text-[#172B36] dark:text-[#D9E8E2] leading-snug break-words">
                            {ind}
                          </label>
                          <input
                            type="number"
                            min={0}
                            max={100}
                            disabled={!canWrite || isLocked}
                            value={d.indicatorScores[ind] ?? 0}
                            onChange={(e) =>
                              updateIndicatorScore(
                                item.id,
                                ind,
                                clampScore(Number(e.target.value))
                              )
                            }
                            className="w-20 px-2.5 py-1 text-sm font-semibold tabular-nums text-right rounded-lg sneat-input shrink-0"
                          />
                        </div>
                      ))}
                    </div>
                  )}

                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                      <label className="text-xs font-semibold text-[#172B36] dark:text-[#D9E8E2]">
                        Deskripsi Capaian / Catatan Pembina
                      </label>
                      {canWrite && !isLocked && (
                        <button
                          type="button"
                          onClick={() => handleAutoDescribe(item)}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-[#114C5A] dark:text-[#FFC801] cursor-pointer"
                        >
                          <Sparkles className="w-3 h-3" />
                          <span>Buat Otomatis</span>
                        </button>
                      )}
                    </div>
                    <textarea
                      rows={2}
                      maxLength={500}
                      disabled={!canWrite || isLocked}
                      value={d.description}
                      onChange={(e) => updateDraftField(item.id, 'description', e.target.value)}
                      className="w-full px-2.5 py-1.5 text-sm rounded-lg sneat-input"
                    />
                  </div>

                  {canWrite && (
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#C2D5CE] dark:border-[#284756]">
                      <button
                        type="button"
                        disabled={isRowBusy || (isLocked && !isCoordinatorOrAdmin)}
                        onClick={() => handleRemoveMember(item)}
                        className="text-xs font-medium text-[#DC2626] dark:text-red-400 cursor-pointer"
                      >
                        Keluarkan
                      </button>
                      {item.status === 'Final' ? (
                        isCoordinatorOrAdmin ? (
                          <div className="flex gap-2">
                            <button
                              type="button"
                              disabled={isRowBusy}
                              onClick={() => handleUnlock(item)}
                              className="px-2.5 py-1.5 rounded-lg border border-[#9CB8AE] dark:border-[#3A6173] bg-[#F1F6F4] dark:bg-[#1F3845] text-xs font-semibold text-[#172B36] dark:text-[#D9E8E2] cursor-pointer"
                            >
                              Buka Kunci
                            </button>
                            <button
                              type="button"
                              disabled={isRowBusy}
                              onClick={() => handleSaveRow(item, 'Final')}
                              className="px-3 py-1.5 rounded-lg bg-[#114C5A] text-[#F1F6F4] dark:bg-[#FFC801] dark:text-[#172B36] text-xs font-semibold cursor-pointer"
                            >
                              Simpan Nilai
                            </button>
                          </div>
                        ) : (
                          <span className="text-xs text-[#3C5D68] dark:text-[#96B5AF]">Terkunci</span>
                        )
                      ) : (
                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={isRowBusy}
                            onClick={() => handleSaveRow(item, 'Draft')}
                            className="px-3 py-1.5 rounded-lg border border-[#9CB8AE] dark:border-[#3A6173] bg-white dark:bg-[#1F3845] text-xs font-semibold text-[#172B36] dark:text-[#D9E8E2] cursor-pointer"
                          >
                            Simpan Draf
                          </button>
                          <button
                            type="button"
                            disabled={isRowBusy || livePred === '-'}
                            onClick={() => handleSaveRow(item, 'Final')}
                            className="px-3 py-1.5 rounded-lg bg-[#114C5A] hover:bg-[#0D3C47] text-[#F1F6F4] dark:bg-[#FFC801] dark:hover:bg-[#E5B400] dark:text-[#172B36] disabled:opacity-50 text-xs font-semibold cursor-pointer"
                          >
                            Finalisasi
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* Enroll Students Modal (Filtered) */}
      {enrollModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0F1F28]/70 backdrop-blur-[1px]">
          <div className="sneat-card w-full max-w-2xl rounded-[12px] overflow-hidden max-h-[90vh] flex flex-col">
            <div className="px-5 py-3.5 border-b border-[#C2D5CE] dark:border-[#284756] flex items-center justify-between gap-3">
              <div>
                <h2 className="font-display font-semibold text-base text-[#172B36] dark:text-[#F1F6F4]">
                  Daftarkan Anggota ke {currentEkskul?.name}
                </h2>
                <p className="text-xs text-[#3C5D68] dark:text-[#96B5AF] mt-0.5">
                  Filter siswa berdasarkan kelas, jenis kelamin, atau kepesertaan ekskul di{' '}
                  {currentPeriod.name}.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEnrollModalOpen(false)}
                aria-label="Tutup modal pendaftaran anggota"
                className="p-1 rounded-lg text-[#3C5D68] hover:bg-[#D9E8E2] dark:text-[#96B5AF] dark:hover:bg-[#1F3845] cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3.5 sm:p-4 border-b border-[#C2D5CE] dark:border-[#284756] space-y-2.5 bg-[#F1F6F4] dark:bg-[#1F3845]/60">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                <div className="relative sm:col-span-2 lg:col-span-4">
                  <Search className="w-4 h-4 text-[#3C5D68] dark:text-[#96B5AF] absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={studentSearch}
                    onChange={(e) => setStudentSearch(e.target.value)}
                    placeholder="Cari nama siswa, NIS, NISN, atau kelas..."
                    className="w-full pl-8 pr-2.5 py-1.5 text-sm rounded-lg sneat-input"
                  />
                </div>

                <div className="sm:col-span-1 lg:col-span-2">
                  <label className="block text-xs font-semibold text-[#172B36] dark:text-[#D9E8E2] mb-1">
                    Filter Kelas
                  </label>
                  <select
                    value={enrollClassFilter}
                    onChange={(e) => setEnrollClassFilter(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-sm rounded-lg sneat-input"
                  >
                    <option value="Semua">
                      Semua Kelas ({baseUnenrolledStudents.length})
                    </option>
                    {availableEnrollClasses.map((cls) => (
                      <option key={cls.key} value={cls.key}>
                        {formatClassOptionLabel(cls.label)} ({cls.count})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#172B36] dark:text-[#D9E8E2] mb-1">
                    Jenis Kelamin
                  </label>
                  <select
                    value={enrollGenderFilter}
                    onChange={(e) =>
                      setEnrollGenderFilter(e.target.value as 'Semua' | 'L' | 'P')
                    }
                    className="w-full px-2.5 py-1.5 text-sm rounded-lg sneat-input"
                  >
                    <option value="Semua">Semua (L/P)</option>
                    <option value="L">Laki-laki (L)</option>
                    <option value="P">Perempuan (P)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#172B36] dark:text-[#D9E8E2] mb-1">
                    Status Ekskul
                  </label>
                  <select
                    value={enrollParticipationFilter}
                    onChange={(e) =>
                      setEnrollParticipationFilter(
                        e.target.value as 'all' | 'none' | 'has_other'
                      )
                    }
                    className="w-full px-2.5 py-1.5 text-sm rounded-lg sneat-input"
                  >
                    <option value="all">Semua Tersedia</option>
                    <option value="none">Belum Ada Ekskul</option>
                    <option value="has_other">Sudah Ikut Ekskul Lain</option>
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
                <div className="flex items-center gap-2 text-[#3C5D68] dark:text-[#96B5AF]">
                  <Filter className="w-3.5 h-3.5 text-[#114C5A] dark:text-[#FFC801] shrink-0" />
                  <span className="tabular-nums">
                    Menampilkan <strong className="text-[#172B36] dark:text-[#F1F6F4]">{unenrolledStudents.length}</strong>{' '}
                    dari {baseUnenrolledStudents.length} siswa aktif tersedia
                  </span>
                  {hasActiveEnrollFilters && (
                    <button
                      type="button"
                      onClick={resetEnrollFilters}
                      className="text-[#114C5A] dark:text-[#FFC801] font-semibold hover:underline cursor-pointer"
                    >
                      Reset Filter
                    </button>
                  )}
                </div>

                {unenrolledStudents.length > 0 && (
                  <button
                    type="button"
                    onClick={handleToggleSelectAllFiltered}
                    className="text-xs font-semibold text-[#114C5A] dark:text-[#FFC801] hover:underline cursor-pointer"
                  >
                    {allFilteredSelected
                      ? `Batal Pilih Filter (${unenrolledStudents.length})`
                      : `Pilih Semua Filter (${unenrolledStudents.length})`}
                  </button>
                )}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-3.5 space-y-1.5">
              {unenrolledStudents.length === 0 ? (
                <div className="text-center py-6 space-y-2">
                  <p className="text-sm text-[#3C5D68] dark:text-[#96B5AF]">
                    {baseUnenrolledStudents.length === 0
                      ? 'Seluruh siswa aktif sudah terdaftar pada ekstrakurikuler ini.'
                      : 'Tidak ada siswa yang sesuai dengan kriteria filter.'}
                  </p>
                  {hasActiveEnrollFilters && (
                    <button
                      type="button"
                      onClick={resetEnrollFilters}
                      className="text-xs font-semibold text-[#114C5A] dark:text-[#FFC801] hover:underline cursor-pointer"
                    >
                      Tampilkan Semua Siswa Tersedia
                    </button>
                  )}
                </div>
              ) : (
                unenrolledStudents.map((st) => {
                  const checked = selectedStudentIds.includes(st.id);
                  const joinedClubs = studentPeriodClubsMap.get(st.id) || [];
                  return (
                    <label
                      key={st.id}
                      className={`flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 sm:gap-3 px-3 py-2 rounded-lg border transition-colors cursor-pointer ${
                        checked
                          ? 'border-[#114C5A] bg-[#D9E8E2]/70 dark:border-[#FFC801] dark:bg-[#114C5A]/50'
                          : 'border-[#C2D5CE] dark:border-[#284756] hover:bg-[#F1F6F4] dark:hover:bg-[#1F3845]'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedStudentIds((prev) => [...prev, st.id]);
                            } else {
                              setSelectedStudentIds((prev) => prev.filter((id) => id !== st.id));
                            }
                          }}
                          className="w-4 h-4 accent-[#114C5A] dark:accent-[#FFC801] shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <p className="text-sm font-semibold text-[#172B36] dark:text-[#F1F6F4] truncate">
                              {st.fullName}
                            </p>
                            <span className="text-xs font-semibold text-[#3C5D68] dark:text-[#96B5AF] shrink-0">
                              ({st.gender})
                            </span>
                          </div>
                          <p className="text-xs text-[#3C5D68] dark:text-[#96B5AF] tabular-nums">
                            NIS {st.nis}
                            {st.nisn ? ` · NISN ${st.nisn}` : ''} · Kelas {st.className}
                          </p>
                        </div>
                      </div>
                      <div className="pl-6 sm:pl-0 sm:text-right shrink-0 sm:max-w-[190px]">
                        <p
                          className={`text-xs truncate ${
                            joinedClubs.length > 0
                              ? 'text-[#172B36] dark:text-[#D9E8E2] font-medium'
                              : 'text-[#3C5D68] dark:text-[#96B5AF]'
                          }`}
                          title={
                            joinedClubs.length > 0
                              ? `Sudah ikut: ${joinedClubs.join(', ')}`
                              : 'Belum mengikuti ekstrakurikuler'
                          }
                        >
                          {joinedClubs.length > 0
                            ? `Ikut: ${joinedClubs.join(', ')}`
                            : 'Belum ada ekskul'}
                        </p>
                      </div>
                    </label>
                  );
                })
              )}
            </div>

            <div className="px-5 py-3 border-t border-[#C2D5CE] dark:border-[#284756] flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex items-center gap-2.5 text-xs text-[#3C5D68] dark:text-[#96B5AF] tabular-nums">
                <span>
                  <strong className="text-[#172B36] dark:text-[#F1F6F4]">
                    {selectedStudentIds.length}
                  </strong>{' '}
                  siswa dipilih
                </span>
                {selectedStudentIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedStudentIds([])}
                    className="text-[#DC2626] dark:text-red-400 font-medium hover:underline cursor-pointer"
                  >
                    Bersihkan Pilihan
                  </button>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setEnrollModalOpen(false)}
                  className="px-3.5 py-1.5 rounded-lg border border-[#9CB8AE] dark:border-[#3A6173] text-sm font-medium text-[#172B36] dark:text-[#D9E8E2] cursor-pointer"
                >
                  Batal
                </button>
                {unenrolledStudents.length > 0 && (
                  <button
                    type="button"
                    disabled={bulkBusy}
                    onClick={handleEnrollAllFiltered}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border border-[#9CB8AE] dark:border-[#3A6173] bg-[#D9E8E2] dark:bg-[#1F3845] hover:bg-[#C6DDD4] dark:hover:bg-[#254352] disabled:opacity-50 text-[#114C5A] dark:text-[#F1F6F4] text-sm font-semibold cursor-pointer"
                  >
                    <Users className="w-3.5 h-3.5" />
                    <span>
                      {bulkBusy
                        ? 'Mendaftarkan...'
                        : hasActiveEnrollFilters
                        ? `Daftarkan Semua Filter (${unenrolledStudents.length})`
                        : `Daftarkan Semua Siswa (${unenrolledStudents.length})`}
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  disabled={bulkBusy || selectedStudentIds.length === 0}
                  onClick={handleEnrollSubmit}
                  className="px-3.5 py-1.5 rounded-lg bg-[#114C5A] hover:bg-[#0D3C47] text-[#F1F6F4] dark:bg-[#FFC801] dark:hover:bg-[#E5B400] dark:text-[#172B36] disabled:opacity-50 text-sm font-semibold cursor-pointer"
                >
                  {bulkBusy
                    ? 'Mendaftarkan...'
                    : `Daftarkan Terpilih (${selectedStudentIds.length})`}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Enroll All Active Students Modal */}
      {enrollAllConfirmOpen && currentEkskul && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0F1F28]/70 backdrop-blur-[1px]">
          <div className="sneat-card w-full max-w-md rounded-[12px] p-5 space-y-4">
            <div>
              <h2 className="font-display font-semibold text-base text-[#172B36] dark:text-[#F1F6F4]">
                Daftarkan Semua Siswa ke {currentEkskul.name}?
              </h2>
              <p className="text-sm text-[#3C5D68] dark:text-[#96B5AF] mt-1">
                Sebanyak{' '}
                <strong className="text-[#172B36] dark:text-[#F1F6F4] tabular-nums">
                  {baseUnenrolledStudents.length} siswa aktif
                </strong>{' '}
                yang belum terdaftar akan langsung ditambahkan sebagai anggota{' '}
                <strong>{currentEkskul.name}</strong> pada periode{' '}
                <strong>{currentPeriod.name}</strong>.
              </p>
            </div>

            <div className="flex justify-end gap-2.5 pt-1">
              <button
                type="button"
                disabled={bulkBusy}
                onClick={() => setEnrollAllConfirmOpen(false)}
                className="px-3.5 py-1.5 rounded-lg border border-[#9CB8AE] dark:border-[#3A6173] text-sm font-medium text-[#172B36] dark:text-[#D9E8E2] cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={bulkBusy || baseUnenrolledStudents.length === 0}
                onClick={handleEnrollAllStudents}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#114C5A] hover:bg-[#0D3C47] text-[#F1F6F4] dark:bg-[#FFC801] dark:hover:bg-[#E5B400] dark:text-[#172B36] disabled:opacity-60 text-sm font-semibold cursor-pointer"
              >
                <Users className="w-4 h-4" />
                <span>
                  {bulkBusy
                    ? 'Mendaftarkan...'
                    : `Ya, Daftarkan Semua (${baseUnenrolledStudents.length})`}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Remove Filtered Enrollments Modal */}
      {removeFilteredConfirmOpen && currentEkskul && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0F1F28]/70 backdrop-blur-[1px]">
          <div className="sneat-card w-full max-w-md rounded-[12px] p-5 space-y-4">
            <div>
              <h2 className="font-display font-semibold text-base text-[#172B36] dark:text-[#F1F6F4]">
                Keluarkan Peserta Terfilter dari {currentEkskul.name}?
              </h2>
              <p className="text-sm text-[#3C5D68] dark:text-[#96B5AF] mt-1">
                Sebanyak{' '}
                <strong className="text-[#DC2626] dark:text-red-400 tabular-nums">
                  {removableFilteredEnrollments.length} peserta
                </strong>{' '}
                pada filter{' '}
                <strong>
                  {classFilter === 'Semua'
                    ? 'Semua Kelas'
                    : formatClassOptionLabel(selectedMainClassLabel)}
                </strong>{' '}
                akan dikeluarkan dari <strong>{currentEkskul.name}</strong> ({currentPeriod.name}).
                Data nilai dan rekap presensi peserta tersebut pada periode ini akan dihapus.
              </p>
              {lockedFilteredCount > 0 && (
                <p className="text-xs text-[#172B36] dark:text-[#172B36] mt-2 bg-[#FFC801]/25 dark:bg-[#FFC801] border border-[#FFC801]/65 rounded-md px-2.5 py-1.5">
                  {lockedFilteredCount} peserta berstatus Final tetap dipertahankan karena terkunci.
                </p>
              )}
            </div>

            <div className="flex justify-end gap-2.5 pt-1">
              <button
                type="button"
                disabled={bulkBusy}
                onClick={() => setRemoveFilteredConfirmOpen(false)}
                className="px-3.5 py-1.5 rounded-lg border border-[#9CB8AE] dark:border-[#3A6173] text-sm font-medium text-[#172B36] dark:text-[#D9E8E2] cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={bulkBusy || removableFilteredEnrollments.length === 0}
                onClick={handleRemoveFilteredMembers}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#DC2626] hover:bg-[#B91C1C] disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                <span>
                  {bulkBusy
                    ? 'Mengeluarkan...'
                    : `Ya, Keluarkan (${removableFilteredEnrollments.length})`}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Grid Shortcuts Modal (Only for Grid Input Nilai Ekskul) */}
      {shortcutsHelpOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0F1F28]/70 backdrop-blur-[1px]"
          onClick={() => setShortcutsHelpOpen(false)}
        >
          <div
            className="sneat-card w-full max-w-lg rounded-[12px] overflow-hidden max-h-[90vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-[#C2D5CE] dark:border-[#284756] flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <Keyboard className="w-4 h-4 text-[#114C5A] dark:text-[#FFC801]" />
                <h2 className="font-display font-semibold text-base text-[#172B36] dark:text-[#F1F6F4]">
                  Pintasan Grid Input Nilai Ekstrakurikuler
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShortcutsHelpOpen(false)}
                aria-label="Tutup panduan pintasan"
                className="p-1 rounded-lg text-[#3C5D68] hover:bg-[#D9E8E2] dark:text-[#96B5AF] dark:hover:bg-[#1F3845] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 divide-y divide-[#C2D5CE] dark:divide-[#284756] text-xs overflow-y-auto flex-1">
              {[
                ['/', 'Fokus ke sel indikator / predikat target pada siswa pertama'],
                ['Alt + J', 'Fokus ke menu Lompat ke Siswa (pada indikator/predikat aktif)'],
                ['Alt + I / Alt + Shift + I', 'Berpindah antar kolom Indikator, Predikat, dan Deskripsi'],
                ['↑ / ↓ atau Enter', 'Pindah siswa pada indikator atau predikat yang sama'],
                ['Tab / Alt + ← →', 'Pindah antar tiap indikator, predikat, dan kotak deskripsi'],
                ['Alt + 1 / 2 / 3 / 4', 'Isi cepat indikator aktif (95/85/75/65) atau predikat lalu lanjut'],
                ['Alt + Shift + 1..4', 'Terapkan predikat A–D ke seluruh indikator siswa aktif'],
                ['1–4 atau A–D (Mode Predikat)', 'Pilih predikat A/B/C/D secara instan & lanjut ke siswa berikutnya'],
                ['Alt + D', 'Buat Template Deskripsi otomatis untuk siswa aktif'],
                ['Alt + M', 'Ganti mode Angka ↔ Predikat pada baris aktif'],
                ['Alt + N', 'Buka dialog Daftarkan Anggota'],
                ['Ctrl + S', 'Simpan Draf baris aktif (atau Simpan Semua jika di luar baris)'],
                ['Ctrl + Enter', 'Finalisasi baris aktif & lanjut ke siswa berikutnya'],
                ['Ctrl + Shift + S', 'Simpan semua draf penilaian sekaligus'],
                ['?', 'Buka / Tutup daftar pintasan grid ini'],
              ].map(([keys, desc]) => (
                <div key={keys} className="py-2 flex items-center justify-between gap-3">
                  <span className="text-[#1D3542] dark:text-[#D9E8E2]">{desc}</span>
                  <kbd className="px-2 py-0.5 rounded bg-[#F1F6F4] dark:bg-[#1F3845] border border-[#9CB8AE] dark:border-[#3A6173] font-mono text-[11px] font-semibold text-[#172B36] dark:text-[#F1F6F4] shrink-0">
                    {keys}
                  </kbd>
                </div>
              ))}
            </div>
            <div className="px-5 py-3 border-t border-[#C2D5CE] dark:border-[#284756] flex justify-end">
              <button
                type="button"
                onClick={() => setShortcutsHelpOpen(false)}
                className="px-4 py-1.5 rounded-lg bg-[#114C5A] hover:bg-[#0D3C47] text-[#F1F6F4] dark:bg-[#FFC801] dark:hover:bg-[#E5B400] dark:text-[#172B36] text-xs font-semibold cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
