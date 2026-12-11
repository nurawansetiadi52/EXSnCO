import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpenCheck,
  Check,
  CheckCircle2,
  ClipboardList,
  Database,
  FileDown,
  FileSpreadsheet,
  Filter,
  Keyboard,
  Lock,
  Pencil,
  Plus,
  Printer,
  Save,
  Search,
  Sparkles,
  Target,
  Trash2,
  Unlock,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { RoleKpiReportSection } from '../components/RoleKpiReportSection';
import {
  formatIndonesianWeekdayDate,
  formatOptionalNbm,
  formatSignerNbm,
  ReportKopHeader,
} from '../components/ReportKopHeader';
import {
  ReportSignatureSlot,
  useProcessedSignatureAssets,
} from '../components/ReportSignatureImageBlock';
import {
  formatCatalogTargetEntry,
  KOKURIKULER_DIMENSION_CATALOG,
  KOKURIKULER_PHASES,
  KOKURIKULER_SCALE_OPTIONS,
  KOKURIKULER_THEMES,
} from '../constants/kokurikuler';
import { DEFAULT_SCHOOL_IDENTITY } from '../constants/school';
import { exportKokurikulerAsXlsx, getSchoolHeaderSummary } from '../services/exportService';
import {
  bulkFinalizeKokurikuler,
  bulkSaveKokurikulerDrafts,
  enrollStudentsToKokurikuler,
  fetchKokurikulerAssessmentsByProject,
  removeKokurikulerAssessment,
  removeKokurikulerAssessmentsBatch,
  removeKokurikulerProject,
  reopenKokurikulerByAdmin,
  saveKokurikulerProject,
  seedStandardKokurikulerProjects,
  updateKokurikulerAssessment,
} from '../services/firestoreService';
import {
  generateKokurikulerRaporPdf,
  generateKokurikulerRekapPdf,
} from '../services/pdfReportService';
import {
  AcademicPeriod,
  ActiveTab,
  KokurikulerActivityItem,
  KokurikulerAssessment,
  KokurikulerPhase,
  KokurikulerProject,
  KokurikulerScale,
  KokurikulerSubTab,
  SchoolClass,
  SchoolSetting,
  SignatureStampSetting,
  Student,
  UserProfile,
} from '../types/domain';
import {
  classMatchesPhase,
  computeKokurikulerSummaryPredicate,
  formatClassOptionLabel,
  formatKokurikulerDimensionString,
  generateKokurikulerProcessNote,
  getKokurikulerScaleLabel,
  normalizeClassKey,
  normalizeClassLabel,
  parseKokurikulerDimension,
  resolveKokurikulerActivities,
  sanitizeKokurikulerScores,
} from '../utils/kokurikuler';
import {
  canEditKokurikulerProject,
  canWriteKokurikuler,
  getNormalizedAssignedClass,
  isReadOnlySupervisor,
  isSchoolCoordinator,
} from '../utils/rbac';

interface KokurikulerViewProps {
  user: UserProfile;
  schoolSetting: SchoolSetting | null;
  signatureStampSetting?: SignatureStampSetting | null;
  periods: AcademicPeriod[];
  activePeriod: AcademicPeriod;
  classes: SchoolClass[];
  students: Student[];
  staffUsers: UserProfile[];
  projects: KokurikulerProject[];
  allAssessments: KokurikulerAssessment[];
  activeSubTab?: KokurikulerSubTab;
  onSubTabChange?: (subTab: KokurikulerSubTab) => void;
  onRefreshProjects: () => Promise<void>;
  onRefreshAssessments: () => Promise<void>;
  onNavigate?: (tab: ActiveTab, kokurikulerSubTab?: KokurikulerSubTab) => void;
  isDark?: boolean;
  onNotify: (msg: string) => void;
}

interface DraftAssessmentRow {
  dimensionScores: Record<string, KokurikulerScale>;
  processNote: string;
}

function getScaleTone(scale: KokurikulerScale): string {
  switch (scale) {
    case 'SB':
      return 'bg-[#D9E8E2] text-[#114C5A] border-[#9CB8AE] dark:bg-[#114C5A] dark:text-[#F1F6F4] dark:border-[#3A6173]';
    case 'BSH':
      return 'bg-[#FFC801]/25 text-[#172B36] border-[#E0AD00] dark:bg-[#FFC801]/20 dark:text-[#FFC801] dark:border-[#FFC801]/40';
    case 'MB':
      return 'bg-[#FF9932]/25 text-[#172B36] border-[#E07F1F] dark:bg-[#FF9932]/20 dark:text-[#FF9932] dark:border-[#FF9932]/40';
    case 'BB':
      return 'bg-red-50 text-[#DC2626] border-red-200 dark:bg-red-500/15 dark:text-red-300 dark:border-red-500/30';
    default:
      return 'bg-[#F1F6F4] text-[#3C5D68] border-[#C2D5CE] dark:bg-[#1F3845] dark:text-[#D9E8E2] dark:border-[#3A6173]';
  }
}

export const KokurikulerView: React.FC<KokurikulerViewProps> = ({
  user,
  schoolSetting,
  signatureStampSetting = null,
  periods,
  activePeriod,
  classes,
  students,
  staffUsers,
  projects,
  allAssessments,
  activeSubTab,
  onSubTabChange,
  onRefreshProjects,
  onRefreshAssessments,
  onNavigate,
  isDark = false,
  onNotify,
}) => {
  const processedSignatureAssets = useProcessedSignatureAssets(signatureStampSetting);
  const isSupervisorOnly = isReadOnlySupervisor(user.role);
  const canManageAll = isSchoolCoordinator(user.role);
  const canCreateProject = canWriteKokurikuler(user);
  const assignedClassScope = getNormalizedAssignedClass(user);
  const assignedClassKey = assignedClassScope ? normalizeClassKey(assignedClassScope) : '';

  const [subTab, setSubTab] = useState<KokurikulerSubTab>(() => {
    const initial = activeSubTab || (projects.length > 0 ? 'grading' : 'projects');
    if (isSupervisorOnly && initial === 'grading') return 'reports';
    return initial;
  });

  useEffect(() => {
    if (activeSubTab) {
      setSubTab(isSupervisorOnly && activeSubTab === 'grading' ? 'reports' : activeSubTab);
    } else if (isSupervisorOnly && subTab === 'grading') {
      setSubTab('reports');
    }
  }, [activeSubTab, isSupervisorOnly, subTab]);

  const selectSubTab = (next: KokurikulerSubTab) => {
    const safeNext = isSupervisorOnly && next === 'grading' ? 'reports' : next;
    setSubTab(safeNext);
    onSubTabChange?.(safeNext);
  };
  const [selectedPeriodId, setSelectedPeriodId] = useState(activePeriod.id);
  const [selectedProjectId, setSelectedProjectId] = useState(projects[0]?.id || '');

  // Project modal states
  const [projectModalOpen, setProjectModalOpen] = useState(false);
  const [editingProject, setEditingProject] = useState<KokurikulerProject | null>(null);
  const [projActivities, setProjActivities] = useState<KokurikulerActivityItem[]>([
    { name: '', finalGoal: '' },
  ]);
  const [projTheme, setProjTheme] = useState(KOKURIKULER_THEMES[0]);
  const [projPhase, setProjPhase] = useState<KokurikulerPhase>('Fase B');
  const [projPeriodId, setProjPeriodId] = useState(activePeriod.id);
  const [projFacilitatorUid, setProjFacilitatorUid] = useState(user.uid);
  const [projFacilitatorName, setProjFacilitatorName] = useState(user.displayName);
  const [projFacilitatorEmail, setProjFacilitatorEmail] = useState(user.email);
  const [projTargetClasses, setProjTargetClasses] = useState<string[]>([]);
  const [projDimensions, setProjDimensions] = useState<string[]>([]);
  const [projIsActive, setProjIsActive] = useState(true);
  const [customDimName, setCustomDimName] = useState('');
  const [customSubName, setCustomSubName] = useState('');
  const [customTargetText, setCustomTargetText] = useState('');
  const [savingProject, setSavingProject] = useState(false);
  const [seedingProjects, setSeedingProjects] = useState(false);

  // Grading tab states
  const [assessments, setAssessments] = useState<KokurikulerAssessment[]>([]);
  const [drafts, setDrafts] = useState<Record<string, DraftAssessmentRow>>({});
  const [loadingAssessments, setLoadingAssessments] = useState(false);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [classFilter, setClassFilter] = useState('Semua');
  const [statusFilter, setStatusFilter] = useState<'Semua' | 'Draft' | 'Final'>('Semua');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeAssessmentId, setActiveAssessmentId] = useState<string | null>(null);
  const [shortcutsHelpOpen, setShortcutsHelpOpen] = useState(false);
  const kokGridRef = useRef<HTMLDivElement>(null);
  const kokSearchInputRef = useRef<HTMLInputElement>(null);
  const kokJumpSelectRef = useRef<HTMLSelectElement>(null);

  // Enroll modal states
  const [enrollModalOpen, setEnrollModalOpen] = useState(false);
  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>([]);
  const [enrollSearch, setEnrollSearch] = useState('');
  const [enrollClassFilter, setEnrollClassFilter] = useState('Semua');
  const [enrollingBusy, setEnrollingBusy] = useState(false);
  const [removeFilteredConfirmOpen, setRemoveFilteredConfirmOpen] = useState(false);

  // Reports tab states
  const [reportProjectId, setReportProjectId] = useState<string>('Semua');
  const [reportClassFilter, setReportClassFilter] = useState<string>('Semua');
  const [reportStatusFilter, setReportStatusFilter] = useState<'Semua' | 'Final' | 'Draft'>('Semua');
  const [reportMode, setReportMode] = useState<'rapor' | 'rekap'>('rapor');
  const [selectedReportStudentId, setSelectedReportStudentId] = useState<string>('');
  const [exportingPdf, setExportingPdf] = useState(false);

  const availablePeriods = useMemo(() => {
    if (periods.length === 0) return [activePeriod];
    return periods.some((p) => p.id === activePeriod.id) ? periods : [activePeriod, ...periods];
  }, [periods, activePeriod]);

  const currentPeriod = useMemo(
    () => availablePeriods.find((p) => p.id === selectedPeriodId) || activePeriod,
    [availablePeriods, selectedPeriodId, activePeriod]
  );

  useEffect(() => {
    if (!selectedProjectId && projects.length > 0) {
      setSelectedProjectId(projects[0].id);
    } else if (selectedProjectId && !projects.some((p) => p.id === selectedProjectId)) {
      setSelectedProjectId(projects[0]?.id || '');
    }
  }, [projects, selectedProjectId]);

  const currentProject = useMemo(
    () => projects.find((p) => p.id === selectedProjectId) || null,
    [projects, selectedProjectId]
  );

  const canEditProject = (proj: KokurikulerProject): boolean => {
    if (isSupervisorOnly) return false;
    return canEditKokurikulerProject(user, proj);
  };

  const canAssessCurrentProject = currentProject ? canEditProject(currentProject) : false;

  const studentLookup = useMemo(() => {
    const byId = new Map<string, Student>();
    const byNis = new Map<string, Student>();
    for (const st of students) {
      byId.set(st.id, st);
      const nisKey = (st.nis || '').trim().toLowerCase();
      if (nisKey && !byNis.has(nisKey)) byNis.set(nisKey, st);
    }
    return { byId, byNis };
  }, [students]);

  const resolveAssessmentClass = (row: KokurikulerAssessment): string => {
    const matched =
      studentLookup.byId.get(row.studentId) ||
      studentLookup.byNis.get((row.studentNis || '').trim().toLowerCase());
    return normalizeClassLabel(matched?.className || row.studentClass);
  };

  const allKnownSchoolClasses = useMemo(() => {
    const map = new Map<string, string>();
    for (const cls of classes) {
      const label = normalizeClassLabel(cls.name);
      const key = normalizeClassKey(label);
      if (key && !map.has(key)) map.set(key, label);
    }
    for (const st of students) {
      if (st.status === 'Nonaktif') continue;
      const label = normalizeClassLabel(st.className);
      const key = normalizeClassKey(label);
      if (key && !map.has(key)) map.set(key, label);
    }
    return Array.from(map.values()).sort((a, b) =>
      a.localeCompare(b, 'id', { numeric: true, sensitivity: 'base' })
    );
  }, [classes, students]);

  const loadProjectAssessments = async (project: KokurikulerProject, periodId: string) => {
    setLoadingAssessments(true);
    try {
      const list = await fetchKokurikulerAssessmentsByProject(project.id, periodId);
      setAssessments(list);
      const nextDrafts: Record<string, DraftAssessmentRow> = {};
      for (const item of list) {
        nextDrafts[item.id] = {
          dimensionScores: sanitizeKokurikulerScores(project.dimensions, item.dimensionScores),
          processNote: item.processNote || '',
        };
      }
      setDrafts(nextDrafts);
    } finally {
      setLoadingAssessments(false);
    }
  };

  useEffect(() => {
    if (currentProject) {
      setClassFilter('Semua');
      void loadProjectAssessments(currentProject, currentPeriod.id);
    } else {
      setAssessments([]);
      setDrafts({});
    }
  }, [currentProject?.id, currentPeriod.id]);

  // Normalized & natural sorted class options for Grading tab
  const classOptionsWithCounts = useMemo(() => {
    const map = new Map<string, { key: string; label: string; count: number }>();
    for (const row of assessments) {
      const label = resolveAssessmentClass(row);
      const key = normalizeClassKey(label);
      if (!key) continue;
      const existing = map.get(key);
      if (existing) existing.count += 1;
      else map.set(key, { key, label, count: 1 });
    }
    for (const clsName of allKnownSchoolClasses) {
      const key = normalizeClassKey(clsName);
      if (key && !map.has(key)) {
        map.set(key, { key, label: clsName, count: 0 });
      }
    }
    return Array.from(map.values()).sort((a, b) =>
      a.label.localeCompare(b.label, 'id', { numeric: true, sensitivity: 'base' })
    );
  }, [assessments, allKnownSchoolClasses, studentLookup]);

  const filteredAssessments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return assessments.filter((item) => {
      const itemClassKey = normalizeClassKey(resolveAssessmentClass(item));
      if (assignedClassKey && itemClassKey !== assignedClassKey) {
        return false;
      }
      if (classFilter !== 'Semua' && itemClassKey !== classFilter) {
        return false;
      }
      if (statusFilter !== 'Semua' && item.status !== statusFilter) {
        return false;
      }
      if (q) {
        const hay = `${item.studentName} ${item.studentNis} ${resolveAssessmentClass(item)}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [assessments, assignedClassKey, classFilter, statusFilter, searchQuery, studentLookup]);

  const removableFilteredAssessments = useMemo(
    () => filteredAssessments.filter((row) => row.status !== 'Final' || canManageAll),
    [filteredAssessments, canManageAll]
  );

  const lockedFilteredAssessmentCount =
    filteredAssessments.length - removableFilteredAssessments.length;

  // Enroll modal available students & class options
  const enrolledStudentIds = useMemo(
    () => new Set(assessments.map((a) => a.studentId)),
    [assessments]
  );

  const enrollClassOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const st of students) {
      if (st.status !== 'Aktif') continue;
      const label = normalizeClassLabel(st.className);
      const key = normalizeClassKey(label);
      if (key && !map.has(key)) map.set(key, label);
    }
    return Array.from(map.entries())
      .map(([key, label]) => ({ key, label }))
      .sort((a, b) => a.label.localeCompare(b.label, 'id', { numeric: true, sensitivity: 'base' }));
  }, [students]);

  const availableStudentsForEnroll = useMemo(() => {
    const q = enrollSearch.trim().toLowerCase();
    return students.filter((st) => {
      if (st.status !== 'Aktif') return false;
      if (enrolledStudentIds.has(st.id)) return false;
      if (enrollClassFilter !== 'Semua' && normalizeClassKey(st.className) !== enrollClassFilter) {
        return false;
      }
      if (q) {
        const hay = `${st.fullName} ${st.nis} ${st.className}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [students, enrolledStudentIds, enrollClassFilter, enrollSearch]);

  // Open project modal
  const openProjectModal = (proj?: KokurikulerProject) => {
    setEditingProject(proj || null);
    const resolvedActivities = resolveKokurikulerActivities(proj);
    setProjActivities(
      resolvedActivities.length > 0 ? resolvedActivities : [{ name: '', finalGoal: '' }]
    );
    setProjTheme(proj?.theme || KOKURIKULER_THEMES[0]);
    const phase = proj?.phase || 'Fase B';
    setProjPhase(phase);
    setProjPeriodId(proj?.periodId || currentPeriod.id);
    setProjFacilitatorUid(proj?.facilitatorUid || user.uid);
    setProjFacilitatorName(proj?.facilitatorName || user.displayName);
    setProjFacilitatorEmail(proj?.facilitatorEmail || user.email);
    setProjTargetClasses(
      proj?.targetClasses?.length
        ? proj.targetClasses
        : allKnownSchoolClasses.filter((cls) => classMatchesPhase(cls, phase))
    );
    setProjDimensions(
      proj?.dimensions?.length
        ? proj.dimensions
        : KOKURIKULER_DIMENSION_CATALOG.slice(0, 3).map((item) =>
            formatCatalogTargetEntry(item, phase)
          )
    );
    setProjIsActive(proj ? proj.isActive : true);
    setCustomDimName('');
    setCustomSubName('');
    setCustomTargetText('');
    setProjectModalOpen(true);
  };

  const handleAddActivityRow = () => {
    setProjActivities((prev) => {
      if (prev.length >= 10) return prev;
      return [...prev, { name: '', finalGoal: '' }];
    });
  };

  const handleUpdateActivityRow = (
    index: number,
    field: keyof KokurikulerActivityItem,
    value: string
  ) => {
    setProjActivities((prev) =>
      prev.map((item, idx) => (idx === index ? { ...item, [field]: value } : item))
    );
  };

  const handleRemoveActivityRow = (index: number) => {
    setProjActivities((prev) => {
      if (prev.length <= 1) return prev;
      return prev.filter((_, idx) => idx !== index);
    });
  };

  const handleSelectPhaseInModal = (nextPhase: KokurikulerPhase) => {
    setProjPhase(nextPhase);
    if (!editingProject) {
      const matchingClasses = allKnownSchoolClasses.filter((cls) =>
        classMatchesPhase(cls, nextPhase)
      );
      setProjTargetClasses(matchingClasses);
    }
  };

  const toggleCatalogDimension = (catalogId: string) => {
    const item = KOKURIKULER_DIMENSION_CATALOG.find((c) => c.id === catalogId);
    if (!item) return;
    const prefix = `${item.dimension} :: ${item.subElement} ::`;
    setProjDimensions((prev) => {
      const existsIdx = prev.findIndex((entry) => entry.startsWith(prefix));
      if (existsIdx >= 0) {
        return prev.filter((_, idx) => idx !== existsIdx);
      }
      if (prev.length >= 12) return prev;
      return [...prev, formatCatalogTargetEntry(item, projPhase)];
    });
  };

  const handleAddCustomDimension = () => {
    if (!customSubName.trim() || projDimensions.length >= 12) return;
    const formatted = formatKokurikulerDimensionString(
      customDimName.trim() || 'Dimensi Profil Lulusan',
      customSubName.trim(),
      customTargetText.trim() || customSubName.trim()
    );
    if (!projDimensions.includes(formatted)) {
      setProjDimensions((prev) => [...prev, formatted]);
    }
    setCustomDimName('');
    setCustomSubName('');
    setCustomTargetText('');
  };

  const handleSaveProject = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedActivities = projActivities
      .map((item) => ({
        name: item.name.trim().slice(0, 150),
        finalGoal: item.finalGoal.trim().slice(0, 600),
      }))
      .filter((item) => item.name.length > 0)
      .slice(0, 10);
    if (cleanedActivities.length === 0 || projDimensions.length === 0) return;

    const targetPeriod =
      availablePeriods.find((p) => p.id === projPeriodId) || currentPeriod;
    setSavingProject(true);
    try {
      const savedId = await saveKokurikulerProject(
        user.uid,
        canManageAll,
        {
          title: cleanedActivities[0].name,
          theme: projTheme.trim() || KOKURIKULER_THEMES[0],
          phase: projPhase,
          targetClasses: projTargetClasses,
          periodId: targetPeriod.id,
          periodName: targetPeriod.name,
          facilitatorUid: canManageAll ? projFacilitatorUid || user.uid : user.uid,
          facilitatorName: projFacilitatorName.trim() || user.displayName,
          facilitatorEmail: projFacilitatorEmail.trim() || user.email,
          description: cleanedActivities[0].finalGoal,
          activities: cleanedActivities,
          dimensions: projDimensions,
          isActive: projIsActive,
        },
        editingProject?.id
      );
      setProjectModalOpen(false);
      await onRefreshProjects();
      setSelectedProjectId(savedId);
      onNotify(
        editingProject
          ? 'Kegiatan kokurikuler berhasil diperbarui.'
          : 'Kegiatan kokurikuler baru berhasil dibuat.'
      );
    } finally {
      setSavingProject(false);
    }
  };

  const handleSeedStandardProjects = async () => {
    setSeedingProjects(true);
    try {
      const added = await seedStandardKokurikulerProjects(
        user.uid,
        user.displayName,
        user.email,
        currentPeriod,
        students,
        projects
      );
      await onRefreshProjects();
      onNotify(
        added > 0
          ? `${added} projek kokurikuler standar e-Rapor berhasil ditambahkan.`
          : 'Seluruh projek kokurikuler standar untuk semester ini sudah tersedia.'
      );
    } finally {
      setSeedingProjects(false);
    }
  };

  // Grading interactions
  const updateDraftScore = (
    assessmentId: string,
    dimensionKey: string,
    scale: KokurikulerScale
  ) => {
    setDrafts((prev) => {
      const current = prev[assessmentId] || { dimensionScores: {}, processNote: '' };
      return {
        ...prev,
        [assessmentId]: {
          ...current,
          dimensionScores: {
            ...current.dimensionScores,
            [dimensionKey]: scale,
          },
        },
      };
    });
  };

  const setAllDimensionsForStudent = (
    assessmentId: string,
    dimensions: string[],
    scale: KokurikulerScale
  ) => {
    setDrafts((prev) => {
      const current = prev[assessmentId] || { dimensionScores: {}, processNote: '' };
      const nextScores: Record<string, KokurikulerScale> = { ...current.dimensionScores };
      for (const dim of dimensions) {
        nextScores[dim] = scale;
      }
      return {
        ...prev,
        [assessmentId]: {
          ...current,
          dimensionScores: nextScores,
        },
      };
    });
  };

  const handleGenerateAutoNote = (row: KokurikulerAssessment) => {
    if (!currentProject) return;
    const draft = drafts[row.id];
    const scores = draft?.dimensionScores || row.dimensionScores;
    const note = generateKokurikulerProcessNote(
      row.studentName,
      currentProject.title,
      currentProject.dimensions,
      scores
    );
    if (!note) {
      onNotify('Pilih minimal satu capaian (BB/MB/BSH/SB) terlebih dahulu.');
      return;
    }
    setDrafts((prev) => ({
      ...prev,
      [row.id]: {
        dimensionScores: scores,
        processNote: note,
      },
    }));
  };

  const focusKokDimRow = (studentIdx: number, dimIdx: number): boolean => {
    const root = kokGridRef.current;
    if (!root) return false;
    const target = root.querySelector<HTMLElement>(
      `[data-kok-student="${studentIdx}"][data-kok-dim="${dimIdx}"]`
    );
    if (!target || target.getAttribute('aria-disabled') === 'true') return false;
    target.focus();
    target.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    return true;
  };

  const focusNextEditableKokStudent = (fromStudentIdx: number) => {
    for (let s = fromStudentIdx + 1; s < filteredAssessments.length; s++) {
      if (focusKokDimRow(s, 0)) return;
    }
  };

  const focusNextKokDim = (studentIdx: number, dimIdx: number) => {
    const dimCount = currentProject?.dimensions.length || 0;
    if (dimIdx + 1 < dimCount) {
      if (focusKokDimRow(studentIdx, dimIdx + 1)) return;
    }
    focusNextEditableKokStudent(studentIdx);
  };

  const focusPrevKokDim = (studentIdx: number, dimIdx: number) => {
    const dimCount = currentProject?.dimensions.length || 0;
    if (dimIdx - 1 >= 0) {
      if (focusKokDimRow(studentIdx, dimIdx - 1)) return;
    }
    for (let s = studentIdx - 1; s >= 0; s--) {
      if (dimCount > 0 && focusKokDimRow(s, dimCount - 1)) return;
    }
  };

  const handleSaveRow = async (
    row: KokurikulerAssessment,
    targetStatus: 'Draft' | 'Final',
    advanceAfterFinal = false
  ) => {
    if (!currentProject) return;
    const rowIdx = filteredAssessments.findIndex((a) => a.id === row.id);
    const draft = drafts[row.id] || {
      dimensionScores: sanitizeKokurikulerScores(currentProject.dimensions, row.dimensionScores),
      processNote: row.processNote || '',
    };
    const predicate = computeKokurikulerSummaryPredicate(
      currentProject.dimensions,
      draft.dimensionScores
    );
    if (targetStatus === 'Final' && predicate === '-') {
      onNotify('Isi minimal satu capaian dimensi (BB/MB/BSH/SB) sebelum finalisasi.');
      return;
    }
    setSavingId(row.id);
    try {
      await updateKokurikulerAssessment(currentProject, row, {
        dimensionScores: draft.dimensionScores,
        processNote: draft.processNote,
        status: targetStatus,
      });
      await loadProjectAssessments(currentProject, currentPeriod.id);
      await onRefreshAssessments();
      onNotify(
        targetStatus === 'Final'
          ? `Nilai kokurikuler ${row.studentName} difinalisasi.`
          : `Draf kokurikuler ${row.studentName} disimpan.`
      );
      if (advanceAfterFinal && rowIdx >= 0) {
        window.setTimeout(() => {
          focusNextEditableKokStudent(rowIdx);
        }, 70);
      }
    } finally {
      setSavingId(null);
    }
  };

  const handleBulkSaveDrafts = async () => {
    if (!currentProject) return;
    const editable = filteredAssessments.filter((r) => r.status !== 'Final');
    if (editable.length === 0) return;
    setBulkBusy(true);
    try {
      const count = await bulkSaveKokurikulerDrafts(
        currentProject,
        editable.map((assessment) => ({
          assessment,
          dimensionScores:
            drafts[assessment.id]?.dimensionScores || assessment.dimensionScores,
          processNote: drafts[assessment.id]?.processNote ?? assessment.processNote,
        }))
      );
      await loadProjectAssessments(currentProject, currentPeriod.id);
      await onRefreshAssessments();
      onNotify(`${count} draf penilaian kokurikuler berhasil disimpan.`);
    } finally {
      setBulkBusy(false);
    }
  };

  const handleBulkFinalize = async () => {
    if (!currentProject) return;
    const editable = filteredAssessments.filter((r) => r.status !== 'Final');
    if (editable.length === 0) return;
    setBulkBusy(true);
    try {
      const count = await bulkFinalizeKokurikuler(
        currentProject,
        editable.map((assessment) => ({
          assessment,
          dimensionScores:
            drafts[assessment.id]?.dimensionScores || assessment.dimensionScores,
          processNote: drafts[assessment.id]?.processNote ?? assessment.processNote,
        }))
      );
      await loadProjectAssessments(currentProject, currentPeriod.id);
      await onRefreshAssessments();
      onNotify(
        count > 0
          ? `${count} penilaian kokurikuler berhasil difinalisasi.`
          : 'Belum ada siswa dengan capaian terisi untuk difinalisasi.'
      );
    } finally {
      setBulkBusy(false);
    }
  };

  const handleSetAllBshDrafts = () => {
    if (!currentProject) return;
    const editable = filteredAssessments.filter((r) => r.status !== 'Final');
    if (editable.length === 0) return;
    setDrafts((prev) => {
      const next = { ...prev };
      for (const item of editable) {
        const current = next[item.id] || { dimensionScores: {}, processNote: item.processNote };
        const filled: Record<string, KokurikulerScale> = { ...current.dimensionScores };
        for (const dim of currentProject.dimensions) {
          if (!filled[dim] || filled[dim] === '-') {
            filled[dim] = 'BSH';
          }
        }
        const autoNote =
          current.processNote.trim() ||
          generateKokurikulerProcessNote(
            item.studentName,
            currentProject.title,
            currentProject.dimensions,
            filled
          );
        next[item.id] = {
          dimensionScores: filled,
          processNote: autoNote,
        };
      }
      return next;
    });
    onNotify('Capaian BSH & catatan proses awal diterapkan ke siswa berstatus Draf.');
  };

  const handleEnrollSelected = async () => {
    if (!currentProject || selectedStudentIds.length === 0) return;
    const picked = students.filter((s) => selectedStudentIds.includes(s.id));
    setEnrollingBusy(true);
    try {
      const added = await enrollStudentsToKokurikuler(
        user.uid,
        currentProject,
        picked,
        currentPeriod
      );
      setEnrollModalOpen(false);
      setSelectedStudentIds([]);
      await loadProjectAssessments(currentProject, currentPeriod.id);
      await onRefreshAssessments();
      onNotify(`${added} siswa ditambahkan ke projek ${currentProject.title}.`);
    } finally {
      setEnrollingBusy(false);
    }
  };

  const handleRemoveFilteredAssessments = async () => {
    if (!currentProject || removableFilteredAssessments.length === 0) return;
    setBulkBusy(true);
    try {
      const deleted = await removeKokurikulerAssessmentsBatch(
        currentProject.id,
        removableFilteredAssessments.map((a) => a.id)
      );
      setRemoveFilteredConfirmOpen(false);
      await loadProjectAssessments(currentProject, currentPeriod.id);
      await onRefreshAssessments();
      onNotify(
        `${deleted} peserta terfilter berhasil dikeluarkan dari projek "${currentProject.title}".`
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

  const handleEnrollAllTargetClasses = async () => {
    if (!currentProject) return;
    const targetKeys = new Set(
      (currentProject.targetClasses || []).map((c) => normalizeClassKey(c)).filter(Boolean)
    );
    const matchingStudents = students.filter((st) => {
      if (st.status !== 'Aktif' || enrolledStudentIds.has(st.id)) return false;
      if (targetKeys.size > 0) {
        return targetKeys.has(normalizeClassKey(st.className));
      }
      return classMatchesPhase(st.className, currentProject.phase);
    });
    if (matchingStudents.length === 0) {
      onNotify('Semua siswa pada kelas sasaran sudah terdaftar di projek ini.');
      return;
    }
    setEnrollingBusy(true);
    try {
      const added = await enrollStudentsToKokurikuler(
        user.uid,
        currentProject,
        matchingStudents,
        currentPeriod
      );
      setEnrollModalOpen(false);
      await loadProjectAssessments(currentProject, currentPeriod.id);
      await onRefreshAssessments();
      onNotify(`${added} siswa kelas sasaran berhasil didaftarkan.`);
    } finally {
      setEnrollingBusy(false);
    }
  };

  // Reports filtering (across all accessible Kokurikuler assessments)
  const reportPeriodAssessments = useMemo(
    () =>
      allAssessments.filter(
        (a) =>
          a.periodId === currentPeriod.id &&
          (!assignedClassKey || normalizeClassKey(resolveAssessmentClass(a)) === assignedClassKey)
      ),
    [allAssessments, currentPeriod.id, assignedClassKey, studentLookup]
  );

  const reportClassOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const row of reportPeriodAssessments) {
      const label = resolveAssessmentClass(row);
      const key = normalizeClassKey(label);
      if (key && !map.has(key)) map.set(key, label);
    }
    return Array.from(map.entries())
      .map(([key, label]) => ({ key, label }))
      .sort((a, b) => a.label.localeCompare(b.label, 'id', { numeric: true, sensitivity: 'base' }));
  }, [reportPeriodAssessments, studentLookup]);

  const selectedReportClassLabel = useMemo(
    () => reportClassOptions.find((o) => o.key === reportClassFilter)?.label || '',
    [reportClassOptions, reportClassFilter]
  );

  const filteredReportRows = useMemo(() => {
    return reportPeriodAssessments.filter((row) => {
      if (reportProjectId !== 'Semua' && row.projectId !== reportProjectId) return false;
      if (
        reportClassFilter !== 'Semua' &&
        normalizeClassKey(resolveAssessmentClass(row)) !== reportClassFilter
      ) {
        return false;
      }
      if (reportStatusFilter !== 'Semua' && row.status !== reportStatusFilter) return false;
      return true;
    });
  }, [reportPeriodAssessments, reportProjectId, reportClassFilter, reportStatusFilter, studentLookup]);

  const reportStudentsList = useMemo(() => {
    const map = new Map<
      string,
      {
        studentId: string;
        studentName: string;
        studentNis: string;
        studentClass: string;
        phase: KokurikulerPhase;
        items: KokurikulerAssessment[];
      }
    >();
    for (const row of filteredReportRows) {
      const resolvedClass = resolveAssessmentClass(row);
      const existing = map.get(row.studentId);
      if (existing) {
        existing.items.push(row);
      } else {
        map.set(row.studentId, {
          studentId: row.studentId,
          studentName: row.studentName,
          studentNis: row.studentNis,
          studentClass: resolvedClass,
          phase: row.phase,
          items: [row],
        });
      }
    }
    return Array.from(map.values()).sort((a, b) =>
      a.studentName.localeCompare(b.studentName, 'id')
    );
  }, [filteredReportRows, studentLookup]);

  useEffect(() => {
    if (
      reportStudentsList.length > 0 &&
      !reportStudentsList.some((s) => s.studentId === selectedReportStudentId)
    ) {
      setSelectedReportStudentId(reportStudentsList[0].studentId);
    } else if (reportStudentsList.length === 0) {
      setSelectedReportStudentId('');
    }
  }, [reportStudentsList, selectedReportStudentId]);

  const activeReportStudent = useMemo(
    () => reportStudentsList.find((s) => s.studentId === selectedReportStudentId) || null,
    [reportStudentsList, selectedReportStudentId]
  );

  const projectMap = useMemo(
    () => new Map(projects.map((p) => [p.id, p])),
    [projects]
  );
  const schoolHeader = getSchoolHeaderSummary(schoolSetting);
  const todayFormatted = formatIndonesianWeekdayDate(new Date());

  const totalFinalCount = useMemo(
    () => reportPeriodAssessments.filter((a) => a.status === 'Final').length,
    [reportPeriodAssessments]
  );

  useEffect(() => {
    if (
      subTab !== 'grading' ||
      !currentProject ||
      !canAssessCurrentProject ||
      projectModalOpen ||
      enrollModalOpen ||
      removeFilteredConfirmOpen
    ) {
      return;
    }

    const handleKokShortcut = (event: KeyboardEvent) => {
      const lower = event.key.toLowerCase();
      const activeRow = activeAssessmentId
        ? filteredAssessments.find((a) => a.id === activeAssessmentId) || null
        : null;
      const isRowEditable = Boolean(activeRow && activeRow.status !== 'Final');

      if ((event.ctrlKey || event.metaKey) && event.shiftKey && lower === 's') {
        event.preventDefault();
        if (!bulkBusy && !filteredAssessments.every((a) => a.status === 'Final')) {
          void handleBulkSaveDrafts();
        }
        return;
      }

      if ((event.ctrlKey || event.metaKey) && !event.shiftKey && lower === 's') {
        event.preventDefault();
        if (activeRow && isRowEditable && savingId !== activeRow.id) {
          void handleSaveRow(activeRow, 'Draft');
        } else if (!bulkBusy && !filteredAssessments.every((a) => a.status === 'Final')) {
          void handleBulkSaveDrafts();
        }
        return;
      }

      if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
        if (activeRow && isRowEditable && savingId !== activeRow.id) {
          event.preventDefault();
          void handleSaveRow(activeRow, 'Final', true);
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
          kokJumpSelectRef.current?.focus();
          return;
        }
        if (lower === 'f') {
          event.preventDefault();
          kokSearchInputRef.current?.focus();
          kokSearchInputRef.current?.select();
          return;
        }
        if (activeRow && isRowEditable) {
          if (lower === 'd') {
            event.preventDefault();
            handleGenerateAutoNote(activeRow);
            return;
          }
          if (lower === '1' || lower === '2' || lower === '3' || lower === '4') {
            event.preventDefault();
            const map: Record<string, KokurikulerScale> = {
              '1': 'BB',
              '2': 'MB',
              '3': 'BSH',
              '4': 'SB',
            };
            const scale = map[lower];
            setAllDimensionsForStudent(activeRow.id, currentProject.dimensions, scale);
            onNotify(`Capaian ${scale} diterapkan ke semua dimensi ${activeRow.studentName}.`);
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
        focusNextEditableKokStudent(-1);
      }
    };

    document.addEventListener('keydown', handleKokShortcut);
    return () => document.removeEventListener('keydown', handleKokShortcut);
  }, [
    subTab,
    currentProject,
    canAssessCurrentProject,
    projectModalOpen,
    enrollModalOpen,
    removeFilteredConfirmOpen,
    shortcutsHelpOpen,
    activeAssessmentId,
    filteredAssessments,
    bulkBusy,
    savingId,
    drafts,
  ]);

  return (
    <div className="space-y-4">
      {(isSupervisorOnly || assignedClassScope) && (
        <div className="sneat-card rounded-lg px-4 py-2.5 text-xs text-[#3C5D68] dark:text-[#D9E8E2] flex flex-wrap items-center justify-between gap-2">
          <span>
            {isSupervisorOnly
              ? 'Mode Supervisor Kurikulum (Baca Saja): Anda dapat meninjau daftar kegiatan kokurikuler serta rekap & rapor capaian tanpa mengubah penilaian.'
              : `Cakupan Wali Kelas: Penilaian dan rekap kokurikuler difokuskan pada siswa Kelas ${assignedClassScope}.`}
          </span>
        </div>
      )}

      {/* Sub-navigation bar */}
      <div className="no-print flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="sneat-card rounded-lg p-1 inline-flex flex-wrap gap-1 self-start">
          <button
            type="button"
            onClick={() => selectSubTab('projects')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs sm:text-sm font-medium transition-colors cursor-pointer ${
              subTab === 'projects'
                ? 'bg-[#FF9932] text-[#172B36] font-semibold'
                : 'text-[#172B36] dark:text-[#D9E8E2] hover:bg-[#D9E8E2]/60 dark:hover:bg-[#1F3845]'
            }`}
          >
            <BookOpenCheck className="w-4 h-4" />
            <span>Projek & Target Capaian ({projects.length})</span>
          </button>

          {!isSupervisorOnly && (
            <button
              type="button"
              onClick={() => selectSubTab('grading')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs sm:text-sm font-medium transition-colors cursor-pointer ${
                subTab === 'grading'
                  ? 'bg-[#FF9932] text-[#172B36] font-semibold'
                  : 'text-[#172B36] dark:text-[#D9E8E2] hover:bg-[#D9E8E2]/60 dark:hover:bg-[#1F3845]'
              }`}
            >
              <ClipboardList className="w-4 h-4" />
              <span>Input Penilaian Kokurikuler</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => selectSubTab('reports')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs sm:text-sm font-medium transition-colors cursor-pointer ${
              subTab === 'reports'
                ? 'bg-[#FF9932] text-[#172B36] font-semibold'
                : 'text-[#172B36] dark:text-[#D9E8E2] hover:bg-[#D9E8E2]/60 dark:hover:bg-[#1F3845]'
            }`}
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>Rekap & Rapor Kokurikuler</span>
          </button>

          <button
            type="button"
            onClick={() => selectSubTab('kpi')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs sm:text-sm font-medium transition-colors cursor-pointer ${
              subTab === 'kpi'
                ? 'bg-[#FF9932] text-[#172B36] font-semibold'
                : 'text-[#172B36] dark:text-[#D9E8E2] hover:bg-[#D9E8E2]/60 dark:hover:bg-[#1F3845]'
            }`}
          >
            <Target className="w-4 h-4" />
            <span>Laporan KPI Kokurikuler</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs text-[#3C5D68] dark:text-[#D9E8E2] tabular-nums">
          <span>
            {projects.filter((p) => p.isActive).length} Projek Aktif · {reportPeriodAssessments.length} Peserta ·{' '}
            <strong className="text-[#114C5A] dark:text-[#FFC801]">
              {totalFinalCount} Final
            </strong>
          </span>
        </div>
      </div>

      {/* TAB 1: PROJEK & TARGET CAPAIAN */}
      {subTab === 'projects' && (
        <div className="space-y-4">
          <div className="sneat-card rounded-lg p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-display font-semibold text-base text-[#172B36] dark:text-[#F1F6F4]">
                Manajemen Projek & Target Capaian Kokurikuler (e-Rapor SD)
              </h2>
              <p className="text-xs text-[#3C5D68] dark:text-[#96B5AF] mt-0.5">
                Tetapkan tema, fase (A/B/C), kelas sasaran, fasilitator, dan pemetaan dimensi serta sub-elemen profil lulusan.
              </p>
            </div>

            {canCreateProject && (
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleSeedStandardProjects}
                  disabled={seedingProjects}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#9CB8AE] dark:border-[#3A6173] bg-white dark:bg-[#1F3845] hover:bg-[#F1F6F4] dark:hover:bg-[#254352] text-xs sm:text-sm font-medium text-[#172B36] dark:text-[#F1F6F4] cursor-pointer"
                >
                  <Database className="w-4 h-4 text-[#114C5A] dark:text-[#FFC801]" />
                  <span>{seedingProjects ? 'Memuat...' : 'Muat Projek Standar e-Rapor'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => openProjectModal()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#114C5A] hover:bg-[#0D3C47] dark:bg-[#FFC801] dark:hover:bg-[#E5B400] text-[#F1F6F4] dark:text-[#172B36] text-xs sm:text-sm font-semibold cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Buat Projek Kokurikuler</span>
                </button>
              </div>
            )}
          </div>

          {projects.length === 0 ? (
            <div className="sneat-card rounded-lg p-8 text-center space-y-3">
              <BookOpenCheck className="w-9 h-9 text-[#114C5A] dark:text-[#FFC801] mx-auto" />
              <h3 className="font-display font-semibold text-base text-[#172B36] dark:text-[#F1F6F4]">
                Belum Ada Projek Kokurikuler
              </h3>
              <p className="text-sm text-[#3C5D68] dark:text-[#D9E8E2] max-w-lg mx-auto">
                Tambahkan projek kokurikuler baru atau muat 4 projek standar SD Kurikulum Merdeka (Fase A, B, dan C) lengkap dengan dimensi dan target capaian e-Rapor.
              </p>
              {canCreateProject && (
                <div className="flex justify-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleSeedStandardProjects}
                    disabled={seedingProjects}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#114C5A] hover:bg-[#0D3C47] dark:bg-[#FFC801] dark:hover:bg-[#E5B400] text-[#F1F6F4] dark:text-[#172B36] text-sm font-semibold cursor-pointer"
                  >
                    <Database className="w-4 h-4" />
                    <span>{seedingProjects ? 'Memuat...' : 'Muat Projek Standar Kokurikuler'}</span>
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {projects.map((proj) => {
                const projAssessments = reportPeriodAssessments.filter(
                  (a) => a.projectId === proj.id
                );
                const projFinals = projAssessments.filter((a) => a.status === 'Final').length;
                const editable = canEditProject(proj);
                const activities = resolveKokurikulerActivities(proj);

                return (
                  <div
                    key={proj.id}
                    className="sneat-card rounded-lg p-4 flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-[#9A4A00] dark:text-[#FF9932]">
                            {proj.phase} · {proj.theme} · {proj.isActive ? 'Aktif' : 'Nonaktif'}
                          </p>
                          <h3 className="font-display font-semibold text-base text-[#172B36] dark:text-[#F1F6F4] mt-0.5 leading-snug">
                            {activities[0]?.name || proj.title}
                          </h3>
                        </div>
                        <span className="text-xs tabular-nums font-semibold text-[#3C5D68] dark:text-[#D9E8E2] shrink-0">
                          {projFinals}/{projAssessments.length} Final
                        </span>
                      </div>

                      {activities.length <= 1 ? (
                        (activities[0]?.finalGoal || proj.description) && (
                          <p className="text-xs text-[#3C5D68] dark:text-[#D9E8E2] leading-relaxed">
                            <span className="font-semibold text-[#172B36] dark:text-[#F1F6F4]">
                              Tujuan Akhir:{' '}
                            </span>
                            {activities[0]?.finalGoal || proj.description}
                          </p>
                        )
                      ) : (
                        <div className="space-y-1.5">
                          <p className="text-xs font-semibold text-[#3C5D68] dark:text-[#96B5AF]">
                            Daftar Nama Kegiatan Kokurikuler & Tujuan Akhir ({activities.length})
                          </p>
                          <div className="space-y-1">
                            {activities.map((act, actIdx) => (
                              <div
                                key={`${proj.id}_act_${actIdx}`}
                                className="text-xs bg-[#F1F6F4] dark:bg-[#1F3845] border border-[#C2D5CE] dark:border-[#284756] rounded-md px-2.5 py-1.5"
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
                        </div>
                      )}

                      <div className="text-xs text-[#1D3542] dark:text-[#D9E8E2] space-y-1 pt-1 border-t border-[#C2D5CE] dark:border-[#284756]">
                        <p>
                          <span className="text-[#3C5D68] dark:text-[#96B5AF]">Fasilitator: </span>
                          <strong className="font-semibold text-[#172B36] dark:text-[#F1F6F4]">
                            {proj.facilitatorName}
                          </strong>
                        </p>
                        <p>
                          <span className="text-[#3C5D68] dark:text-[#96B5AF]">Kelas Sasaran: </span>
                          <span className="font-medium text-[#172B36] dark:text-[#D9E8E2]">
                            {proj.targetClasses.length > 0
                              ? proj.targetClasses.join(', ')
                              : 'Semua kelas fase terkait'}
                          </span>
                        </p>
                      </div>

                      <div className="pt-1">
                        <p className="text-xs font-semibold text-[#3C5D68] dark:text-[#96B5AF] mb-1.5">
                          Target Dimensi & Sub-Elemen ({proj.dimensions.length})
                        </p>
                        <div className="space-y-1">
                          {proj.dimensions.map((raw) => {
                            const parsed = parseKokurikulerDimension(raw);
                            return (
                              <div
                                key={raw}
                                className="text-xs bg-[#F1F6F4] dark:bg-[#1F3845] border border-[#C2D5CE] dark:border-[#284756] rounded-md px-2.5 py-1.5"
                              >
                                <p className="font-semibold text-[#172B36] dark:text-[#F1F6F4]">
                                  {parsed.dimension} · {parsed.subElement}
                                </p>
                                <p className="text-[#3C5D68] dark:text-[#D9E8E2] mt-0.5">
                                  {parsed.target}
                                </p>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>

                    <div className="pt-2.5 border-t border-[#C2D5CE] dark:border-[#284756] flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          if (isSupervisorOnly) {
                            setReportProjectId(proj.id);
                            selectSubTab('reports');
                          } else {
                            setSelectedProjectId(proj.id);
                            selectSubTab('grading');
                          }
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#114C5A] hover:bg-[#0D3C47] dark:bg-[#FFC801] dark:hover:bg-[#E5B400] text-[#F1F6F4] dark:text-[#172B36] text-xs font-semibold cursor-pointer"
                      >
                        <ClipboardList className="w-3.5 h-3.5" />
                        <span>
                          {isSupervisorOnly ? 'Lihat Rekap Capaian' : 'Buka Penilaian Siswa'}
                        </span>
                      </button>

                      {editable && (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openProjectModal(proj)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#9CB8AE] dark:border-[#3A6173] text-xs font-medium text-[#172B36] dark:text-[#D9E8E2] hover:bg-[#F1F6F4] dark:hover:bg-[#1F3845] cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            <span>Ubah</span>
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await removeKokurikulerProject(proj.id);
                              await onRefreshProjects();
                              await onRefreshAssessments();
                              onNotify(`Projek "${proj.title}" dihapus.`);
                            }}
                            aria-label={`Hapus projek ${proj.title}`}
                            className="p-1.5 rounded-lg text-[#DC2626] hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/10 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: INPUT PENILAIAN KOKURIKULER */}
      {subTab === 'grading' && (
        <div className="space-y-4">
          <div className="sneat-card rounded-lg p-4 space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#172B36] dark:text-[#D9E8E2] mb-1">
                  Periode Semester
                </label>
                <select
                  value={selectedPeriodId}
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

              <div>
                <label className="block text-xs font-semibold text-[#172B36] dark:text-[#D9E8E2] mb-1">
                  Fase
                </label>
                <select
                  value={selectedProjectId}
                  onChange={(e) => setSelectedProjectId(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-sm rounded-lg sneat-input"
                >
                  {projects.length === 0 ? (
                    <option value="">-- Belum ada kegiatan --</option>
                  ) : (
                    projects.map((p) => {
                      const acts = resolveKokurikulerActivities(p);
                      return (
                        <option key={p.id} value={p.id}>
                          [{p.phase}] {p.title}
                          {acts.length > 1 ? ` (+${acts.length - 1} kegiatan)` : ''}
                        </option>
                      );
                    })
                  )}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#172B36] dark:text-[#D9E8E2] mb-1">
                  Filter Kelas
                </label>
                <select
                  value={classFilter}
                  onChange={(e) => setClassFilter(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-sm rounded-lg sneat-input"
                >
                  <option value="Semua">Semua Kelas ({assessments.length})</option>
                  {classOptionsWithCounts.map((opt) => (
                    <option key={opt.key} value={opt.key}>
                      {formatClassOptionLabel(opt.label)} ({opt.count})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#172B36] dark:text-[#D9E8E2] mb-1">
                  Cari Siswa & Status
                </label>
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <Search className="w-3.5 h-3.5 text-[#3C5D68] dark:text-[#96B5AF] absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      ref={kokSearchInputRef}
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Nama / NIS (Alt+F)..."
                      className="w-full pl-8 pr-2.5 py-1.5 text-sm rounded-lg sneat-input"
                    />
                  </div>
                  <select
                    value={statusFilter}
                    onChange={(e) =>
                      setStatusFilter(e.target.value as 'Semua' | 'Draft' | 'Final')
                    }
                    className="px-2 py-1.5 text-xs rounded-lg sneat-input"
                  >
                    <option value="Semua">Semua</option>
                    <option value="Draft">Draf</option>
                    <option value="Final">Final</option>
                  </select>
                </div>
              </div>
            </div>

            {currentProject && (
              <div className="pt-2.5 border-t border-[#C2D5CE] dark:border-[#284756] flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
                <div className="text-xs text-[#3C5D68] dark:text-[#D9E8E2] space-y-0.5">
                  <p>
                    <strong className="text-[#172B36] dark:text-[#F1F6F4]">
                      {currentProject.theme}
                    </strong>{' '}
                    · {currentProject.phase} · {currentProject.dimensions.length} Dimensi/Sub-Elemen · Fasilitator:{' '}
                    {currentProject.facilitatorName}
                  </p>
                  {resolveKokurikulerActivities(currentProject)[0]?.finalGoal && (
                    <p className="text-xs text-[#3C5D68] dark:text-[#D9E8E2]">
                      <span className="font-semibold text-[#172B36] dark:text-[#F1F6F4]">
                        Tujuan Akhir:{' '}
                      </span>
                      {resolveKokurikulerActivities(currentProject)[0].finalGoal}
                    </p>
                  )}
                  <p className="text-[11px] text-[#3C5D68] dark:text-[#96B5AF]">
                    Skala e-Rapor: <strong className="text-[#DC2626] dark:text-red-400">BB</strong> Belum Berkembang ·{' '}
                    <strong className="text-[#9A4A00] dark:text-[#FF9932]">MB</strong> Mulai Berkembang ·{' '}
                    <strong className="text-[#946D00] dark:text-[#FFC801]">BSH</strong> Berkembang Sesuai Harapan ·{' '}
                    <strong className="text-[#114C5A] dark:text-[#D9E8E2]">SB</strong> Sangat Berkembang
                  </p>
                </div>

                {canAssessCurrentProject && (
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setEnrollClassFilter(classFilter);
                        setSelectedStudentIds([]);
                        setEnrollSearch('');
                        setEnrollModalOpen(true);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#9CB8AE] dark:border-[#3A6173] bg-white dark:bg-[#1F3845] hover:bg-[#F1F6F4] dark:hover:bg-[#254352] text-xs font-semibold text-[#172B36] dark:text-[#F1F6F4] cursor-pointer"
                    >
                      <UserPlus className="w-3.5 h-3.5 text-[#114C5A] dark:text-[#FFC801]" />
                      <span>Tambah Peserta</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleSetAllBshDrafts}
                      disabled={bulkBusy || filteredAssessments.every((a) => a.status === 'Final')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#9CB8AE] dark:border-[#3A6173] bg-white dark:bg-[#1F3845] hover:bg-[#F1F6F4] dark:hover:bg-[#254352] disabled:opacity-50 text-xs font-semibold text-[#172B36] dark:text-[#F1F6F4] cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-[#FF9932] dark:text-[#FFC801]" />
                      <span>Isi Cepat BSH (Draf)</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleBulkSaveDrafts}
                      disabled={bulkBusy || filteredAssessments.every((a) => a.status === 'Final')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#114C5A] dark:border-[#FFC801]/60 text-[#114C5A] dark:text-[#FFC801] hover:bg-[#D9E8E2]/60 dark:hover:bg-[#FFC801]/10 disabled:opacity-50 text-xs font-semibold cursor-pointer"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>Simpan Semua Draf</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleBulkFinalize}
                      disabled={bulkBusy || filteredAssessments.every((a) => a.status === 'Final')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#114C5A] hover:bg-[#0D3C47] dark:bg-[#FFC801] dark:hover:bg-[#E5B400] disabled:opacity-50 text-[#F1F6F4] dark:text-[#172B36] text-xs font-semibold cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Finalisasi Massal</span>
                    </button>

                    {removableFilteredAssessments.length > 0 && (
                      <button
                        type="button"
                        disabled={bulkBusy}
                        onClick={() => setRemoveFilteredConfirmOpen(true)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-200 dark:border-red-500/40 bg-red-50 dark:bg-red-500/15 hover:bg-red-100 dark:hover:bg-red-500/25 disabled:opacity-50 text-[#DC2626] dark:text-red-300 text-xs font-semibold cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Keluarkan Terfilter ({removableFilteredAssessments.length})</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {!currentProject ? (
            <div className="sneat-card rounded-lg p-8 text-center space-y-3">
              <p className="text-sm text-[#3C5D68] dark:text-[#D9E8E2]">
                Belum ada projek kokurikuler yang dipilih. Buat atau muat projek terlebih dahulu pada tab Projek & Target Capaian.
              </p>
              <button
                type="button"
                onClick={() => selectSubTab('projects')}
                className="px-4 py-2 rounded-lg bg-[#114C5A] hover:bg-[#0D3C47] dark:bg-[#FFC801] dark:hover:bg-[#E5B400] text-[#F1F6F4] dark:text-[#172B36] text-sm font-semibold cursor-pointer"
              >
                Kelola Projek Kokurikuler
              </button>
            </div>
          ) : loadingAssessments ? (
            <div className="sneat-card rounded-lg p-8 text-center text-sm text-[#3C5D68] dark:text-[#D9E8E2]">
              Memuat data penilaian peserta projek kokurikuler...
            </div>
          ) : filteredAssessments.length === 0 ? (
            <div className="sneat-card rounded-lg p-8 text-center space-y-3">
              <Users className="w-8 h-8 text-[#3C5D68] dark:text-[#96B5AF] mx-auto" />
              <p className="text-sm font-medium text-[#172B36] dark:text-[#F1F6F4]">
                {assessments.length === 0
                  ? `Belum ada peserta terdaftar di projek "${currentProject.title}".`
                  : 'Tidak ada siswa yang sesuai dengan filter kelas/pencarian.'}
              </p>
              {canAssessCurrentProject && assessments.length === 0 && (
                <div className="flex flex-wrap justify-center gap-2">
                  <button
                    type="button"
                    onClick={handleEnrollAllTargetClasses}
                    disabled={enrollingBusy}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#114C5A] hover:bg-[#0D3C47] dark:bg-[#FFC801] dark:hover:bg-[#E5B400] text-[#F1F6F4] dark:text-[#172B36] text-xs sm:text-sm font-semibold cursor-pointer"
                  >
                    <Users className="w-4 h-4" />
                    <span>
                      {enrollingBusy ? 'Mendaftarkan...' : 'Daftarkan Otomatis Siswa Kelas Sasaran'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEnrollClassFilter('Semua');
                      setEnrollModalOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border border-[#9CB8AE] dark:border-[#3A6173] text-xs sm:text-sm font-medium text-[#172B36] dark:text-[#F1F6F4] hover:bg-[#F1F6F4] dark:hover:bg-[#1F3845] cursor-pointer"
                  >
                    <UserPlus className="w-4 h-4" />
                    <span>Pilih Siswa Manual</span>
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div ref={kokGridRef} className="space-y-3">
              {/* Quick Student Jump & Keyboard Input Guide */}
              {canAssessCurrentProject && (
                <div className="sneat-card rounded-lg px-3.5 py-2.5 flex flex-col xl:flex-row xl:items-center justify-between gap-2.5 text-xs text-[#3C5D68] dark:text-[#D9E8E2]">
                  <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                    <Keyboard className="w-4 h-4 text-[#114C5A] dark:text-[#FFC801] shrink-0" />
                    <span className="truncate">
                      {activeAssessmentId ? (
                        <>
                          Siswa aktif:{' '}
                          <strong className="text-[#172B36] dark:text-[#F1F6F4]">
                            {filteredAssessments.find((a) => a.id === activeAssessmentId)
                              ?.studentName || '-'}
                          </strong>
                        </>
                      ) : (
                        'Tekan / atau klik baris dimensi untuk mulai menilai cepat'
                      )}
                    </span>
                    <select
                      ref={kokJumpSelectRef}
                      aria-label="Lompat ke siswa di daftar penilaian"
                      value={activeAssessmentId || ''}
                      onChange={(e) => {
                        const targetId = e.target.value;
                        if (!targetId) return;
                        setActiveAssessmentId(targetId);
                        const idx = filteredAssessments.findIndex((a) => a.id === targetId);
                        if (idx >= 0) {
                          if (!focusKokDimRow(idx, 0)) {
                            const card = kokGridRef.current?.querySelector<HTMLElement>(
                              `[data-kok-card="${targetId}"]`
                            );
                            card?.scrollIntoView({ block: 'center', behavior: 'smooth' });
                          }
                        }
                      }}
                      className="px-2 py-1 text-xs font-medium rounded-md sneat-input max-w-[230px]"
                    >
                      <option value="">Lompat ke Siswa ({filteredAssessments.length})...</option>
                      {filteredAssessments.map((st, idx) => (
                        <option key={st.id} value={st.id}>
                          {idx + 1}. {st.studentName} ({st.status})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                    <span><kbd className="px-1 py-0.5 rounded border border-[#9CB8AE] dark:border-[#3A6173] font-mono">1-4</kbd> BB/MB/BSH/SB &amp; Lanjut</span>
                    <span><kbd className="px-1 py-0.5 rounded border border-[#9CB8AE] dark:border-[#3A6173] font-mono">↑ ↓</kbd> Pindah Dimensi</span>
                    <span><kbd className="px-1 py-0.5 rounded border border-[#9CB8AE] dark:border-[#3A6173] font-mono">Alt+1..4</kbd> Set 1 Siswa</span>
                    <span><kbd className="px-1 py-0.5 rounded border border-[#9CB8AE] dark:border-[#3A6173] font-mono">Alt+D</kbd> Catatan</span>
                    <span><kbd className="px-1 py-0.5 rounded border border-[#9CB8AE] dark:border-[#3A6173] font-mono">Ctrl+S</kbd> Draf</span>
                    <span><kbd className="px-1 py-0.5 rounded border border-[#9CB8AE] dark:border-[#3A6173] font-mono">Ctrl+Enter</kbd> Final &amp; Lanjut</span>
                    <button
                      type="button"
                      onClick={() => setShortcutsHelpOpen(true)}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[#9CB8AE] dark:border-[#FFC801]/40 bg-[#D9E8E2]/70 dark:bg-[#FFC801]/15 text-[#114C5A] dark:text-[#FFC801] font-semibold hover:bg-[#D9E8E2] dark:hover:bg-[#FFC801]/25 cursor-pointer"
                    >
                      <span>? Pintasan Grid</span>
                    </button>
                  </div>
                </div>
              )}

              {filteredAssessments.map((row, rowIdx) => {
                const draft = drafts[row.id] || {
                  dimensionScores: sanitizeKokurikulerScores(
                    currentProject.dimensions,
                    row.dimensionScores
                  ),
                  processNote: row.processNote || '',
                };
                const isFinal = row.status === 'Final';
                const locked = isFinal || !canAssessCurrentProject;
                const isRowActive = activeAssessmentId === row.id;
                const summaryPred = computeKokurikulerSummaryPredicate(
                  currentProject.dimensions,
                  draft.dimensionScores
                );
                const resolvedClass = resolveAssessmentClass(row);

                return (
                  <div
                    key={row.id}
                    data-kok-card={row.id}
                    onFocusCapture={() => setActiveAssessmentId(row.id)}
                    className={`sneat-card rounded-lg overflow-hidden transition-colors ${
                      isRowActive ? 'ring-2 ring-[#114C5A]/45 dark:ring-[#FFC801]/50' : ''
                    }`}
                  >
                    {/* Student Card Header */}
                    <div className="px-3.5 py-2 bg-[#F1F6F4] dark:bg-[#1F3845] border-b border-[#C2D5CE] dark:border-[#284756] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 min-w-0">
                        <span className="text-xs font-semibold tabular-nums text-[#3C5D68] dark:text-[#96B5AF]">
                          NIS {row.studentNis}
                        </span>
                        <h3 className="font-display font-semibold text-base text-[#172B36] dark:text-[#F1F6F4] truncate">
                          {row.studentName}
                        </h3>
                        <span className="text-xs font-medium text-[#3C5D68] dark:text-[#D9E8E2]">
                          · {formatClassOptionLabel(resolvedClass)}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <span
                          className={`px-2 py-0.5 rounded border text-xs font-semibold ${getScaleTone(
                            summaryPred
                          )}`}
                        >
                          {summaryPred === '-'
                            ? 'Belum Dinilai'
                            : `${summaryPred} · ${getKokurikulerScaleLabel(summaryPred)}`}
                        </span>

                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#3C5D68] dark:text-[#D9E8E2]">
                          {isFinal ? (
                            <>
                              <Lock className="w-3.5 h-3.5 text-[#114C5A] dark:text-[#FFC801]" />
                              <span className="text-[#114C5A] dark:text-[#FFC801]">Final</span>
                            </>
                          ) : (
                            <span>Draf</span>
                          )}
                        </span>

                        {canAssessCurrentProject && !isFinal && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleSaveRow(row, 'Draft')}
                              disabled={savingId === row.id}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[#9CB8AE] dark:border-[#3A6173] bg-white dark:bg-[#172B36] hover:bg-[#D9E8E2]/60 dark:hover:bg-[#254352] text-xs font-medium text-[#172B36] dark:text-[#F1F6F4] cursor-pointer"
                            >
                              <Save className="w-3.5 h-3.5" />
                              <span>Simpan</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSaveRow(row, 'Final')}
                              disabled={savingId === row.id}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#114C5A] hover:bg-[#0D3C47] dark:bg-[#FFC801] dark:hover:bg-[#E5B400] text-[#F1F6F4] dark:text-[#172B36] text-xs font-semibold cursor-pointer"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>Finalisasi</span>
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                await removeKokurikulerAssessment(currentProject.id, row.id);
                                await loadProjectAssessments(currentProject, currentPeriod.id);
                                await onRefreshAssessments();
                                onNotify(`${row.studentName} dihapus dari projek ini.`);
                              }}
                              aria-label={`Hapus ${row.studentName}`}
                              className="p-1 rounded-md text-[#DC2626] hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/10 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}

                        {canManageAll && isFinal && (
                          <button
                            type="button"
                            onClick={async () => {
                              await reopenKokurikulerByAdmin(currentProject.id, row.id);
                              await loadProjectAssessments(currentProject, currentPeriod.id);
                              await onRefreshAssessments();
                              onNotify(`Kunci penilaian ${row.studentName} dibuka kembali.`);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[#E07F1F] text-[#9A4A00] dark:border-[#FF9932]/50 dark:text-[#FF9932] text-xs font-semibold hover:bg-[#FF9932]/15 cursor-pointer"
                          >
                            <Unlock className="w-3.5 h-3.5" />
                            <span>Buka Kunci</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Dimension Scoring Matrix + Process Note */}
                    <div className="p-3 space-y-2.5">
                      {!locked && (
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="text-[#3C5D68] dark:text-[#96B5AF]">
                            Pilih capaian per sub-elemen (fokuskan baris &amp; tekan 1–4):
                          </span>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[#3C5D68] dark:text-[#96B5AF]">Set baris:</span>
                            {KOKURIKULER_SCALE_OPTIONS.map((opt) => (
                              <button
                                key={opt.code}
                                type="button"
                                onClick={() =>
                                  setAllDimensionsForStudent(
                                    row.id,
                                    currentProject.dimensions,
                                    opt.code
                                  )
                                }
                                className="px-2 py-0.5 rounded border border-[#9CB8AE] dark:border-[#3A6173] hover:bg-[#D9E8E2]/60 dark:hover:bg-[#1F3845] text-xs font-semibold text-[#172B36] dark:text-[#D9E8E2] cursor-pointer"
                              >
                                {opt.code}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      <div className="divide-y divide-[#C2D5CE] dark:divide-[#284756] border border-[#C2D5CE] dark:border-[#284756] rounded-lg overflow-hidden">
                        {currentProject.dimensions.map((rawDim, dimIdx) => {
                          const parsed = parseKokurikulerDimension(rawDim);
                          const val = draft.dimensionScores[rawDim] || '-';
                          return (
                            <div
                              key={rawDim}
                              className="p-2 sm:px-2.5 flex flex-col md:flex-row md:items-center justify-between gap-2 bg-white dark:bg-[#172B36]"
                            >
                              <div className="min-w-0">
                                <p className="text-sm font-semibold text-[#172B36] dark:text-[#F1F6F4] leading-snug">
                                  {parsed.dimension} · {parsed.subElement}
                                </p>
                                <p className="text-xs text-[#3C5D68] dark:text-[#D9E8E2] mt-0.5">
                                  {parsed.target}
                                </p>
                              </div>

                              <div
                                data-kok-grid="true"
                                data-kok-student={rowIdx}
                                data-kok-dim={dimIdx}
                                tabIndex={locked ? -1 : 0}
                                aria-disabled={locked ? 'true' : undefined}
                                onKeyDown={(e) => {
                                  if (locked || e.ctrlKey || e.metaKey || e.altKey) return;
                                  const codes: KokurikulerScale[] = ['BB', 'MB', 'BSH', 'SB'];
                                  if (e.key === '1' || e.key === '2' || e.key === '3' || e.key === '4') {
                                    e.preventDefault();
                                    const code = codes[Number(e.key) - 1];
                                    updateDraftScore(row.id, rawDim, code);
                                    focusNextKokDim(rowIdx, dimIdx);
                                  } else if (e.key === 'ArrowRight') {
                                    e.preventDefault();
                                    const currIdx = codes.indexOf(val as KokurikulerScale);
                                    const nextCode = codes[currIdx < 0 ? 0 : Math.min(codes.length - 1, currIdx + 1)];
                                    updateDraftScore(row.id, rawDim, nextCode);
                                  } else if (e.key === 'ArrowLeft') {
                                    e.preventDefault();
                                    const currIdx = codes.indexOf(val as KokurikulerScale);
                                    const prevCode = codes[currIdx < 0 ? 0 : Math.max(0, currIdx - 1)];
                                    updateDraftScore(row.id, rawDim, prevCode);
                                  } else if (e.key === 'ArrowDown' || (e.key === 'Enter' && !e.shiftKey)) {
                                    e.preventDefault();
                                    focusNextKokDim(rowIdx, dimIdx);
                                  } else if (e.key === 'ArrowUp' || (e.key === 'Enter' && e.shiftKey)) {
                                    e.preventDefault();
                                    focusPrevKokDim(rowIdx, dimIdx);
                                  }
                                }}
                                className="inline-flex rounded-lg border border-[#C2D5CE] dark:border-[#284756] bg-[#F1F6F4] dark:bg-[#0F1F28] p-0.5 gap-0.5 shrink-0 self-start md:self-center focus:outline-none focus:ring-2 focus:ring-[#114C5A] dark:focus:ring-[#FFC801]"
                                role="group"
                                aria-label={`Capaian ${parsed.subElement} untuk ${row.studentName}`}
                              >
                                {KOKURIKULER_SCALE_OPTIONS.map((opt) => {
                                  const selected = val === opt.code;
                                  return (
                                    <button
                                      key={opt.code}
                                      type="button"
                                      tabIndex={-1}
                                      disabled={locked}
                                      title={`${opt.code} - ${opt.label}: ${opt.description}`}
                                      onClick={() =>
                                        updateDraftScore(row.id, rawDim, opt.code)
                                      }
                                      className={`px-2.5 py-1 rounded-md text-xs font-bold transition-colors ${
                                        locked ? 'cursor-not-allowed' : 'cursor-pointer'
                                      } ${
                                        selected
                                          ? opt.code === 'SB'
                                            ? 'bg-[#114C5A] text-[#F1F6F4]'
                                            : opt.code === 'BSH'
                                            ? 'bg-[#FFC801] text-[#172B36]'
                                            : opt.code === 'MB'
                                            ? 'bg-[#FF9932] text-[#172B36]'
                                            : 'bg-[#DC2626] text-white'
                                          : 'text-[#3C5D68] dark:text-[#D9E8E2] hover:bg-white dark:hover:bg-[#1F3845]'
                                      }`}
                                    >
                                      {opt.code}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      <div>
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <label className="text-xs font-semibold text-[#172B36] dark:text-[#D9E8E2]">
                            Catatan Proses (Deskripsi e-Rapor)
                          </label>
                          {!locked && (
                            <button
                              type="button"
                              onClick={() => handleGenerateAutoNote(row)}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-[#114C5A] hover:underline dark:text-[#FFC801] cursor-pointer"
                            >
                              <Sparkles className="w-3.5 h-3.5" />
                              <span>Buat Catatan Otomatis</span>
                            </button>
                          )}
                        </div>
                        <textarea
                          rows={2}
                          maxLength={700}
                          disabled={locked}
                          value={draft.processNote}
                          onChange={(e) =>
                            setDrafts((prev) => ({
                              ...prev,
                              [row.id]: {
                                dimensionScores: draft.dimensionScores,
                                processNote: e.target.value,
                              },
                            }))
                          }
                          placeholder="Tuliskan catatan proses perkembangan siswa selama melaksanakan projek kokurikuler..."
                          className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg sneat-input disabled:opacity-75"
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: REKAP & RAPOR KOKURIKULER */}
      {subTab === 'reports' && (
        <div className="space-y-4">
          <div className="no-print sneat-card rounded-lg p-4 space-y-3">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <h2 className="font-display font-semibold text-base text-[#172B36] dark:text-[#F1F6F4]">
                  Pratinjau & Ekspor Rapor Kokurikuler (Format e-Rapor SD)
                </h2>
                <p className="text-xs text-[#3C5D68] dark:text-[#96B5AF] mt-0.5">
                  Cetak atau unduh rapor projek kokurikuler individu maupun rekapitulasi kelas.
                </p>
              </div>

              <div className="inline-flex rounded-lg bg-[#D9E8E2] dark:bg-[#1F3845] border border-[#9CB8AE] dark:border-[#3A6173] p-1 gap-1 self-start">
                <button
                  type="button"
                  onClick={() => setReportMode('rapor')}
                  className={`px-3 py-1 rounded-md text-xs font-semibold cursor-pointer transition-colors ${
                    reportMode === 'rapor'
                      ? 'bg-[#114C5A] dark:bg-[#FFC801] text-[#F1F6F4] dark:text-[#172B36] shadow-sm'
                      : 'text-[#172B36] dark:text-[#D9E8E2] hover:bg-[#F1F6F4]/60 dark:hover:bg-[#244352]'
                  }`}
                >
                  Rapor Individu Siswa
                </button>
                <button
                  type="button"
                  onClick={() => setReportMode('rekap')}
                  className={`px-3 py-1 rounded-md text-xs font-semibold cursor-pointer transition-colors ${
                    reportMode === 'rekap'
                      ? 'bg-[#114C5A] dark:bg-[#FFC801] text-[#F1F6F4] dark:text-[#172B36] shadow-sm'
                      : 'text-[#172B36] dark:text-[#D9E8E2] hover:bg-[#F1F6F4]/60 dark:hover:bg-[#244352]'
                  }`}
                >
                  Rekapitulasi Projek
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-[#C2D5CE] dark:border-[#284756]">
              <div>
                <label className="block text-xs font-semibold text-[#172B36] dark:text-[#D9E8E2] mb-1">
                  Periode Semester
                </label>
                <select
                  value={selectedPeriodId}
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

              <div>
                <label className="block text-xs font-semibold text-[#172B36] dark:text-[#D9E8E2] mb-1">
                  Filter Projek
                </label>
                <select
                  value={reportProjectId}
                  onChange={(e) => setReportProjectId(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-sm rounded-lg sneat-input"
                >
                  <option value="Semua">Semua Projek ({projects.length})</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      [{p.phase}] {p.title}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#172B36] dark:text-[#D9E8E2] mb-1">
                  Filter Kelas
                </label>
                <select
                  value={reportClassFilter}
                  onChange={(e) => setReportClassFilter(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-sm rounded-lg sneat-input"
                >
                  <option value="Semua">Semua Kelas</option>
                  {reportClassOptions.map((opt) => (
                    <option key={opt.key} value={opt.key}>
                      {formatClassOptionLabel(opt.label)}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#172B36] dark:text-[#D9E8E2] mb-1">
                  {reportMode === 'rapor' ? 'Pilih Siswa (Pratinjau)' : 'Status Nilai'}
                </label>
                {reportMode === 'rapor' ? (
                  <select
                    value={selectedReportStudentId}
                    onChange={(e) => setSelectedReportStudentId(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-sm rounded-lg sneat-input"
                  >
                    {reportStudentsList.length === 0 ? (
                      <option value="">-- Tidak ada data --</option>
                    ) : (
                      reportStudentsList.map((st) => (
                        <option key={st.studentId} value={st.studentId}>
                          {st.studentName} ({st.studentClass})
                        </option>
                      ))
                    )}
                  </select>
                ) : (
                  <select
                    value={reportStatusFilter}
                    onChange={(e) =>
                      setReportStatusFilter(e.target.value as 'Semua' | 'Final' | 'Draft')
                    }
                    className="w-full px-2.5 py-1.5 text-sm rounded-lg sneat-input"
                  >
                    <option value="Semua">Semua Status</option>
                    <option value="Final">Sudah Final</option>
                    <option value="Draft">Masih Draf</option>
                  </select>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#C2D5CE] dark:border-[#284756]">
              <div className="flex items-center gap-2 text-xs text-[#3C5D68] dark:text-[#96B5AF]">
                <Filter className="w-3.5 h-3.5" />
                <span className="tabular-nums">
                  {filteredReportRows.length} data penilaian · {reportStudentsList.length} siswa
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={filteredReportRows.length === 0}
                  onClick={() => {
                    const safeDate = new Date().toISOString().slice(0, 10);
                    exportKokurikulerAsXlsx(
                      filteredReportRows,
                      projects,
                      `rekap_kokurikuler_${currentPeriod.year}_${safeDate}.xlsx`
                    );
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#9CB8AE] dark:border-[#3A6173] bg-[#FFFFFF] dark:bg-[#1F3845] hover:bg-[#F1F6F4] dark:hover:bg-[#244352] disabled:opacity-50 text-xs font-semibold text-[#172B36] dark:text-[#F1F6F4] cursor-pointer"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-[#114C5A] dark:text-[#FFC801]" />
                  <span>Ekspor Excel</span>
                </button>

                <button
                  type="button"
                  disabled={filteredReportRows.length === 0 || exportingPdf}
                  onClick={async () => {
                    setExportingPdf(true);
                    try {
                      if (reportMode === 'rapor') {
                        const targetRows = activeReportStudent
                          ? activeReportStudent.items
                          : filteredReportRows;
                        await generateKokurikulerRaporPdf({
                          assessments: targetRows,
                          projects,
                          schoolSetting,
                          signatureStampSetting,
                          period: currentPeriod,
                          signerName: user.displayName,
                          signerNip: user.nip,
                        });
                      } else {
                        const proj =
                          reportProjectId !== 'Semua'
                            ? projectMap.get(reportProjectId) || null
                            : null;
                        await generateKokurikulerRekapPdf({
                          assessments: filteredReportRows,
                          project: proj,
                          schoolSetting,
                          signatureStampSetting,
                          period: currentPeriod,
                          signerName: user.displayName,
                          signerNip: user.nip,
                        });
                      }
                    } finally {
                      setExportingPdf(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#114C5A] hover:bg-[#0D3C47] dark:bg-[#FFC801] dark:hover:bg-[#E5B400] disabled:opacity-50 text-[#F1F6F4] dark:text-[#172B36] text-xs font-semibold cursor-pointer"
                >
                  <FileDown className="w-3.5 h-3.5" />
                  <span>
                    {exportingPdf
                      ? 'Menyiapkan PDF...'
                      : reportMode === 'rapor'
                      ? 'Unduh Rapor PDF'
                      : 'Unduh Rekap PDF'}
                  </span>
                </button>

                {reportMode === 'rapor' &&
                  (reportStudentsList.length > 1 ||
                    (reportClassFilter !== 'Semua' && reportStudentsList.length > 0)) && (
                    <button
                      type="button"
                      disabled={exportingPdf}
                      onClick={async () => {
                        setExportingPdf(true);
                        try {
                          await generateKokurikulerRaporPdf({
                            assessments: filteredReportRows,
                            projects,
                            schoolSetting,
                            signatureStampSetting,
                            period: currentPeriod,
                            signerName: user.displayName,
                            signerNip: user.nip,
                            classLabel: selectedReportClassLabel || undefined,
                            filenamePrefix: selectedReportClassLabel
                              ? 'rapor_kokurikuler'
                              : 'rapor_kokurikuler_kolektif',
                          });
                          onNotify(
                            selectedReportClassLabel
                              ? `Berhasil mengunduh 1 file PDF berisi ${reportStudentsList.length} rapor kokurikuler Kelas ${selectedReportClassLabel}.`
                              : `Berhasil mengunduh 1 file PDF berisi ${reportStudentsList.length} rapor kokurikuler siswa.`
                          );
                        } finally {
                          setExportingPdf(false);
                        }
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#114C5A] dark:border-[#FFC801] text-[#114C5A] dark:text-[#FFC801] hover:bg-[#D9E8E2]/60 dark:hover:bg-[#FFC801]/10 disabled:opacity-50 text-xs font-semibold cursor-pointer"
                    >
                      <FileDown className="w-3.5 h-3.5" />
                      <span>
                        {selectedReportClassLabel
                          ? `Unduh Rapor Kelas ${selectedReportClassLabel} (${reportStudentsList.length} Siswa · 1 PDF)`
                          : `Unduh Semua Siswa (${reportStudentsList.length} · 1 PDF)`}
                      </span>
                    </button>
                  )}

                <button
                  type="button"
                  disabled={filteredReportRows.length === 0}
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#9CB8AE] dark:border-[#3A6173] bg-[#FFFFFF] dark:bg-[#1F3845] hover:bg-[#F1F6F4] dark:hover:bg-[#244352] disabled:opacity-50 text-xs font-semibold text-[#172B36] dark:text-[#F1F6F4] cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Cetak</span>
                </button>
              </div>
            </div>
          </div>

          {filteredReportRows.length === 0 ? (
            <div className="sneat-card rounded-lg p-8 text-center text-sm text-[#3C5D68] dark:text-[#96B5AF]">
              Belum ada data penilaian kokurikuler yang sesuai dengan filter.
            </div>
          ) : reportMode === 'rapor' && activeReportStudent ? (
            /* Printable e-Rapor Kokurikuler Preview Sheet */
            <div className="print-sheet bg-white text-[#0F172A] rounded-lg border border-[#D4DBE5] p-6 sm:p-8 shadow-sm font-serif">
              <ReportKopHeader schoolHeader={schoolHeader} />

              <div className="text-center mb-5">
                <h3 className="text-sm sm:text-base font-bold uppercase tracking-wide">
                  Rapor Projek Penguatan Profil Pelajar / Kokurikuler
                </h3>
                <p className="text-xs sm:text-sm mt-0.5">
                  Tahun Ajaran {currentPeriod.year} – Semester {currentPeriod.semester}
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-1 text-xs sm:text-sm mb-5">
                <div className="grid grid-cols-[135px_1fr]">
                  <span>Nama Peserta Didik</span>
                  <span>: {activeReportStudent.studentName}</span>
                </div>
                <div className="grid grid-cols-[110px_1fr]">
                  <span>Fase</span>
                  <span>: {activeReportStudent.phase}</span>
                </div>
                <div className="grid grid-cols-[135px_1fr]">
                  <span>NIS</span>
                  <span className="tabular-nums">: {activeReportStudent.studentNis}</span>
                </div>
                <div className="grid grid-cols-[110px_1fr]">
                  <span>Tahun Ajaran</span>
                  <span className="tabular-nums">: {currentPeriod.year}</span>
                </div>
                <div className="grid grid-cols-[135px_1fr]">
                  <span>Kelas</span>
                  <span>: {activeReportStudent.studentClass}</span>
                </div>
                <div className="grid grid-cols-[110px_1fr]">
                  <span>Semester</span>
                  <span>: {currentPeriod.semester}</span>
                </div>
              </div>

              <div className="space-y-5">
                {activeReportStudent.items.map((assessment, projIdx) => {
                  const project = projectMap.get(assessment.projectId);
                  const activities = resolveKokurikulerActivities(project);
                  const dims = project?.dimensions?.length
                    ? project.dimensions
                    : Object.keys(assessment.dimensionScores || {});

                  return (
                    <div key={assessment.id} className="space-y-2">
                      <div className="space-y-1">
                        <p className="font-bold text-sm text-[#1E3A8A]">
                          Kegiatan {projIdx + 1}: {assessment.projectTitle}
                        </p>
                        <p className="text-xs text-[#475569]">
                          Tema: {assessment.projectTheme}
                          {activities.length <= 1 && (activities[0]?.finalGoal || project?.description)
                            ? ` · Tujuan Akhir: ${activities[0]?.finalGoal || project?.description}`
                            : ''}
                        </p>
                        {activities.length > 1 && (
                          <div className="text-xs text-[#334155] space-y-0.5 pl-3 border-l-2 border-[#CBD5E1]">
                            {activities.map((act, actIdx) => (
                              <p key={`${assessment.id}_act_${actIdx}`}>
                                <strong>{actIdx + 1}. {act.name}</strong>
                                {act.finalGoal ? ` — Tujuan Akhir: ${act.finalGoal}` : ''}
                              </p>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="overflow-x-auto">
                        <table className="w-full border-collapse border border-[#CBD5E1] text-xs">
                          <thead>
                            <tr className="bg-[#1E3A8A] text-white">
                              <th className="border border-[#CBD5E1] px-2.5 py-2 text-left w-[28%]">
                                Dimensi & Sub-Elemen
                              </th>
                              <th className="border border-[#CBD5E1] px-2.5 py-2 text-left">
                                Target Capaian Fase
                              </th>
                              <th className="border border-[#CBD5E1] px-2 py-2 text-center w-11">
                                BB
                              </th>
                              <th className="border border-[#CBD5E1] px-2 py-2 text-center w-11">
                                MB
                              </th>
                              <th className="border border-[#CBD5E1] px-2 py-2 text-center w-11">
                                BSH
                              </th>
                              <th className="border border-[#CBD5E1] px-2 py-2 text-center w-11">
                                SB
                              </th>
                            </tr>
                          </thead>
                          <tbody>
                            {dims.map((raw) => {
                              const parsed = parseKokurikulerDimension(raw);
                              const val = assessment.dimensionScores?.[raw] || '-';
                              return (
                                <tr key={raw} className="odd:bg-white even:bg-[#F3F5F8]">
                                  <td className="border border-[#CBD5E1] px-2.5 py-2 align-top">
                                    <p className="font-bold">{parsed.dimension}</p>
                                    <p className="text-[#475569]">{parsed.subElement}</p>
                                  </td>
                                  <td className="border border-[#CBD5E1] px-2.5 py-2 align-top">
                                    {parsed.target}
                                  </td>
                                  {(['BB', 'MB', 'BSH', 'SB'] as const).map((code) => (
                                    <td
                                      key={code}
                                      className="border border-[#CBD5E1] px-2 py-2 text-center font-bold text-[#1E3A8A]"
                                    >
                                      {val === code ? <Check className="w-4 h-4 mx-auto" /> : ''}
                                    </td>
                                  ))}
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>

                      <div className="border border-[#CBD5E1] rounded-sm">
                        <div className="bg-[#E9EDF3] px-3 py-1.5 border-b border-[#CBD5E1] text-xs font-bold">
                          Catatan Proses
                        </div>
                        <p className="px-3 py-2 text-xs leading-relaxed">
                          {assessment.processNote ||
                            `Capaian umum peserta didik pada projek ini: ${getKokurikulerScaleLabel(
                              assessment.overallPredicate
                            )}.`}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>

              <p className="text-[11px] text-[#475569] mt-4">
                Keterangan: BB = Belum Berkembang | MB = Mulai Berkembang | BSH = Berkembang Sesuai Harapan | SB = Sangat Berkembang
              </p>

              <div className="grid grid-cols-2 gap-6 mt-8 text-xs sm:text-sm text-center">
                <div>
                  <p>Mengetahui,</p>
                  <p>Principal</p>
                  <div className="relative h-[17mm] flex items-center justify-center overflow-visible">
                    <ReportSignatureSlot
                      slot="principal"
                      setting={signatureStampSetting}
                      processed={processedSignatureAssets}
                    />
                  </div>
                  <p className="font-bold underline relative z-0">{schoolHeader.principalName}</p>
                  <p className="tabular-nums">{schoolHeader.principalNbm}</p>
                </div>
                <div>
                  <p>Dicetak {todayFormatted}</p>
                  <p>Fasilitator / Wali Kelas</p>
                  <div className="h-[17mm]" />
                  <p className="font-bold underline">
                    {user.displayName ||
                      schoolHeader.coordinatorName ||
                      DEFAULT_SCHOOL_IDENTITY.defaultCoordinatorName}
                  </p>
                  <p className="tabular-nums">
                    {formatSignerNbm(user.nip || schoolHeader.coordinatorNbm)}
                  </p>
                </div>
              </div>
            </div>
          ) : (
            /* Printable Recap Table Mode */
            <div className="print-sheet bg-white text-[#0F172A] rounded-lg border border-[#D4DBE5] p-6 sm:p-8 shadow-sm font-serif">
              <ReportKopHeader schoolHeader={schoolHeader} />

              <div className="text-center mb-4">
                <h3 className="text-sm sm:text-base font-bold">
                  Rekapitulasi Penilaian Kokurikuler (e-Rapor Kurikulum Merdeka)
                </h3>
                <p className="text-xs sm:text-sm mt-0.5">
                  Tahun Ajaran {currentPeriod.year} – Semester {currentPeriod.semester}
                </p>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full border-collapse border border-[#CBD5E1] text-xs">
                  <thead>
                    <tr className="bg-[#1E3A8A] text-white">
                      <th className="border border-[#CBD5E1] px-2 py-2 text-center w-9">No</th>
                      <th className="border border-[#CBD5E1] px-2 py-2 text-center w-20">NIS</th>
                      <th className="border border-[#CBD5E1] px-2 py-2 text-left">Nama Siswa</th>
                      <th className="border border-[#CBD5E1] px-2 py-2 text-center w-20">Kelas</th>
                      <th className="border border-[#CBD5E1] px-2 py-2 text-left">Nama Kegiatan Kokurikuler</th>
                      <th className="border border-[#CBD5E1] px-2 py-2 text-left">Predikat</th>
                      <th className="border border-[#CBD5E1] px-2 py-2 text-left">Catatan Proses</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredReportRows.map((row, idx) => {
                      const rowActs = resolveKokurikulerActivities(projectMap.get(row.projectId));
                      return (
                      <tr key={`${row.projectId}_${row.id}`} className="odd:bg-white even:bg-[#F3F5F8]">
                        <td className="border border-[#CBD5E1] px-2 py-1.5 text-center tabular-nums">
                          {idx + 1}
                        </td>
                        <td className="border border-[#CBD5E1] px-2 py-1.5 text-center tabular-nums">
                          {row.studentNis}
                        </td>
                        <td className="border border-[#CBD5E1] px-2 py-1.5 font-semibold">
                          {row.studentName}
                        </td>
                        <td className="border border-[#CBD5E1] px-2 py-1.5 text-center">
                          {resolveAssessmentClass(row)}
                        </td>
                        <td className="border border-[#CBD5E1] px-2 py-1.5">
                          <p className="font-semibold">
                            {row.projectTitle}
                            {rowActs.length > 1 ? ` (+${rowActs.length - 1} kegiatan)` : ''}
                          </p>
                          <p className="text-[11px] text-[#475569]">
                            {row.projectTheme} · {row.phase}
                          </p>
                        </td>
                        <td className="border border-[#CBD5E1] px-2 py-1.5 font-semibold">
                          {row.overallPredicate === '-'
                            ? 'Belum Dinilai'
                            : `${row.overallPredicate} (${getKokurikulerScaleLabel(
                                row.overallPredicate
                              )})`}
                        </td>
                        <td className="border border-[#CBD5E1] px-2 py-1.5">
                          {row.processNote || '-'}
                        </td>
                      </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 mt-8 text-xs sm:text-sm text-center">
                <div>
                  <p>Mengetahui,</p>
                  <p>Principal</p>
                  <div className="relative h-[17mm] flex items-center justify-center overflow-visible">
                    <ReportSignatureSlot
                      slot="principal"
                      setting={signatureStampSetting}
                      processed={processedSignatureAssets}
                    />
                  </div>
                  <p className="font-bold underline relative z-0">{schoolHeader.principalName}</p>
                  <p className="tabular-nums">{schoolHeader.principalNbm}</p>
                </div>
                <div>
                  <p>Supervisor,</p>
                  <p>National Curriculum Manager</p>
                  <div className="relative h-[17mm] flex items-center justify-center overflow-visible">
                    <ReportSignatureSlot
                      slot="curriculumManager"
                      setting={signatureStampSetting}
                      processed={processedSignatureAssets}
                    />
                  </div>
                  <p className="font-bold underline relative z-0">
                    {schoolHeader.curriculumManagerName ||
                      DEFAULT_SCHOOL_IDENTITY.defaultCurriculumManagerName}
                  </p>
                  {formatOptionalNbm(schoolHeader.curriculumManagerNbm) && (
                    <p className="tabular-nums">
                      {formatOptionalNbm(schoolHeader.curriculumManagerNbm)}
                    </p>
                  )}
                </div>
                <div>
                  <p>Dicetak {todayFormatted}</p>
                  <p>Koordinator / Fasilitator Kokurikuler</p>
                  <div className="h-[17mm]" />
                  <p className="font-bold underline">
                    {user.displayName ||
                      schoolHeader.coordinatorName ||
                      DEFAULT_SCHOOL_IDENTITY.defaultCoordinatorName}
                  </p>
                  <p className="tabular-nums">
                    {formatSignerNbm(user.nip || schoolHeader.coordinatorNbm)}
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: LAPORAN KPI KOKURIKULER */}
      {subTab === 'kpi' && (
        <RoleKpiReportSection
          domain="kokurikuler"
          user={user}
          schoolSetting={schoolSetting}
          periods={periods}
          activePeriod={activePeriod}
          students={students}
          kokurikulerProjects={projects}
          kokurikulerAssessments={allAssessments}
          classes={classes}
          staffUsers={staffUsers}
          isDark={isDark}
          onNavigate={onNavigate}
          onNotify={onNotify}
        />
      )}

      {/* MODAL: CREATE / EDIT PROJEK KOKURIKULER */}
      {projectModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0F1F28]/70 backdrop-blur-[1px]">
          <div className="sneat-card w-full max-w-3xl max-h-[90vh] flex flex-col rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#C2D5CE] dark:border-[#284756] flex items-center justify-between shrink-0">
              <h2 className="font-display font-semibold text-base text-[#172B36] dark:text-[#F1F6F4]">
                {editingProject ? 'Ubah Projek Kokurikuler' : 'Tambah Projek Kokurikuler (e-Rapor)'}
              </h2>
              <button
                type="button"
                onClick={() => setProjectModalOpen(false)}
                className="p-1.5 rounded text-[#3C5D68] dark:text-[#96B5AF] hover:bg-[#D9E8E2]/60 dark:hover:bg-[#1F3845] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveProject} className="flex-1 overflow-y-auto p-5 space-y-4">
              {/* Nama Kegiatan Kokurikuler & Tujuan Akhir */}
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-[#172B36] dark:text-[#D9E8E2]">
                    Nama Kegiatan Kokurikuler & Tujuan Akhir ({projActivities.length}/10)
                  </label>
                  <button
                    type="button"
                    onClick={handleAddActivityRow}
                    disabled={projActivities.length >= 10}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#114C5A]/40 dark:border-[#FFC801]/40 bg-[#D9E8E2]/70 hover:bg-[#D9E8E2] dark:bg-[#FFC801]/15 dark:hover:bg-[#FFC801]/25 disabled:opacity-50 text-xs font-semibold text-[#114C5A] dark:text-[#FFC801] cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Tambah Nama Kegiatan Kokurikuler</span>
                  </button>
                </div>

                <div className="space-y-3">
                  {projActivities.map((act, idx) => (
                    <div
                      key={idx}
                      className="rounded-lg border border-[#C2D5CE] dark:border-[#284756] bg-[#F1F6F4] dark:bg-[#1F3845]/75 p-3 space-y-2.5"
                    >
                      {projActivities.length > 1 && (
                        <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-[#C2D5CE] dark:border-[#284756]">
                          <span className="text-xs font-semibold text-[#114C5A] dark:text-[#FFC801]">
                            Kegiatan Kokurikuler #{idx + 1}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleRemoveActivityRow(idx)}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-[#DC2626] dark:text-red-400 hover:underline cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Hapus</span>
                          </button>
                        </div>
                      )}

                      <div>
                        <label className="block text-xs font-semibold text-[#172B36] dark:text-[#D9E8E2] mb-1">
                          Nama Kegiatan Kokurikuler{projActivities.length > 1 ? ` ${idx + 1}` : ''}
                        </label>
                        <input
                          type="text"
                          required={idx === 0}
                          maxLength={150}
                          value={act.name}
                          onChange={(e) => handleUpdateActivityRow(idx, 'name', e.target.value)}
                          placeholder="Contoh: Sampahku Tanggung Jawabku (Zero Waste)"
                          className="w-full px-3 py-1.5 text-sm rounded-lg sneat-input"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-[#172B36] dark:text-[#D9E8E2] mb-1">
                          Tujuan Akhir
                        </label>
                        <textarea
                          rows={2}
                          maxLength={600}
                          value={act.finalGoal}
                          onChange={(e) =>
                            handleUpdateActivityRow(idx, 'finalGoal', e.target.value)
                          }
                          placeholder={
                            act.name.trim()
                              ? `Tuliskan tujuan akhir dari kegiatan "${act.name.trim()}"...`
                              : 'Tuliskan tujuan akhir dari nama kegiatan kokurikuler yang diisikan...'
                          }
                          className="w-full px-3 py-1.5 text-sm rounded-lg sneat-input"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-[#172B36] dark:text-[#D9E8E2] mb-1">
                    Tema Kokurikuler
                  </label>
                  <select
                    value={projTheme}
                    onChange={(e) => setProjTheme(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-sm rounded-lg sneat-input"
                  >
                    {KOKURIKULER_THEMES.map((theme) => (
                      <option key={theme} value={theme}>
                        {theme}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#172B36] dark:text-[#D9E8E2] mb-1">
                    Fase Pembelajaran SD
                  </label>
                  <select
                    value={projPhase}
                    onChange={(e) => handleSelectPhaseInModal(e.target.value as KokurikulerPhase)}
                    className="w-full px-2.5 py-1.5 text-sm rounded-lg sneat-input"
                  >
                    {KOKURIKULER_PHASES.map((ph) => (
                      <option key={ph.value} value={ph.value}>
                        {ph.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#172B36] dark:text-[#D9E8E2] mb-1">
                    Periode Semester
                  </label>
                  <select
                    value={projPeriodId}
                    onChange={(e) => setProjPeriodId(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-sm rounded-lg sneat-input"
                  >
                    {availablePeriods.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#172B36] dark:text-[#D9E8E2] mb-1">
                    Fasilitator / Koordinator Projek
                  </label>
                  {canManageAll && staffUsers.length > 0 ? (
                    <select
                      value={projFacilitatorUid}
                      onChange={(e) => {
                        const uid = e.target.value;
                        setProjFacilitatorUid(uid);
                        const found = staffUsers.find((u) => u.uid === uid);
                        if (found) {
                          setProjFacilitatorName(found.displayName);
                          setProjFacilitatorEmail(found.email);
                        }
                      }}
                      className="w-full px-2.5 py-1.5 text-sm rounded-lg sneat-input"
                    >
                      <option value={user.uid}>
                        {user.displayName} ({user.email})
                      </option>
                      {staffUsers
                        .filter((s) => s.role !== 'siswa' && s.uid !== user.uid)
                        .map((st) => (
                          <option key={st.uid} value={st.uid}>
                            {st.displayName} ({st.email})
                          </option>
                        ))}
                    </select>
                  ) : (
                    <input
                      type="text"
                      required
                      maxLength={120}
                      value={projFacilitatorName}
                      onChange={(e) => setProjFacilitatorName(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-sm rounded-lg sneat-input"
                    />
                  )}
                </div>
              </div>

              {/* Target Classes */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-[#172B36] dark:text-[#D9E8E2]">
                    Kelas Sasaran ({projTargetClasses.length} dipilih)
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setProjTargetClasses(
                        allKnownSchoolClasses.filter((cls) => classMatchesPhase(cls, projPhase))
                      )
                    }
                    className="text-xs font-semibold text-[#114C5A] dark:text-[#FFC801] hover:underline cursor-pointer"
                  >
                    Pilih Kelas {projPhase}
                  </button>
                </div>
                {allKnownSchoolClasses.length === 0 ? (
                  <p className="text-xs text-[#3C5D68] dark:text-[#96B5AF]">Belum ada daftar kelas dari data siswa.</p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {allKnownSchoolClasses.map((cls) => {
                      const checked = projTargetClasses.includes(cls);
                      return (
                        <button
                          key={cls}
                          type="button"
                          onClick={() =>
                            setProjTargetClasses((prev) =>
                              checked ? prev.filter((c) => c !== cls) : [...prev, cls].slice(0, 24)
                            )
                          }
                          className={`px-2.5 py-1 rounded-md border text-xs font-semibold transition-colors cursor-pointer ${
                            checked
                              ? 'bg-[#114C5A] border-[#114C5A] text-[#F1F6F4] dark:bg-[#FFC801] dark:border-[#FFC801] dark:text-[#172B36]'
                              : 'border-[#9CB8AE] dark:border-[#3A6173] text-[#172B36] dark:text-[#D9E8E2] hover:bg-[#D9E8E2]/60 dark:hover:bg-[#1F3845]'
                          }`}
                        >
                          {cls}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Catalog Dimension Picker */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-[#172B36] dark:text-[#D9E8E2]">
                    Pemetaan Dimensi, Sub-Elemen & Target Capaian e-Rapor ({projDimensions.length}/12)
                  </label>
                </div>
                <div className="max-h-56 overflow-y-auto border border-[#C2D5CE] dark:border-[#284756] rounded-lg divide-y divide-[#C2D5CE] dark:divide-[#284756]">
                  {KOKURIKULER_DIMENSION_CATALOG.map((item) => {
                    const prefix = `${item.dimension} :: ${item.subElement} ::`;
                    const isPicked = projDimensions.some((entry) => entry.startsWith(prefix));
                    return (
                      <label
                        key={item.id}
                        className="flex items-start gap-2.5 p-2.5 hover:bg-[#D9E8E2]/45 dark:hover:bg-[#1F3845]/60 cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={isPicked}
                          onChange={() => toggleCatalogDimension(item.id)}
                          className="w-4 h-4 mt-0.5 accent-[#114C5A] dark:accent-[#FFC801] shrink-0"
                        />
                        <div className="text-xs">
                          <p className="font-semibold text-[#172B36] dark:text-[#F1F6F4]">
                            {item.dimension} · {item.subElement}
                          </p>
                          <p className="text-[#3C5D68] dark:text-[#96B5AF] mt-0.5">
                            {item.targets[projPhase]}
                          </p>
                        </div>
                      </label>
                    );
                  })}
                </div>

                {/* Selected custom dimensions preview + add custom */}
                {projDimensions.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {projDimensions.map((raw) => {
                      const parsed = parseKokurikulerDimension(raw);
                      return (
                        <span
                          key={raw}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#D9E8E2] dark:bg-[#114C5A]/45 border border-[#9CB8AE] dark:border-[#114C5A] text-xs font-medium text-[#114C5A] dark:text-[#D9E8E2]"
                        >
                          <span>{parsed.subElement}</span>
                          <button
                            type="button"
                            onClick={() =>
                              setProjDimensions((prev) => prev.filter((x) => x !== raw))
                            }
                            aria-label={`Hapus ${parsed.subElement}`}
                            className="hover:text-[#DC2626] cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      );
                    })}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                  <input
                    type="text"
                    maxLength={70}
                    value={customDimName}
                    onChange={(e) => setCustomDimName(e.target.value)}
                    placeholder="Dimensi kustom (opsional)"
                    className="px-2.5 py-1.5 text-xs rounded-lg sneat-input"
                  />
                  <input
                    type="text"
                    maxLength={70}
                    value={customSubName}
                    onChange={(e) => setCustomSubName(e.target.value)}
                    placeholder="Sub-elemen kustom"
                    className="px-2.5 py-1.5 text-xs rounded-lg sneat-input"
                  />
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      maxLength={90}
                      value={customTargetText}
                      onChange={(e) => setCustomTargetText(e.target.value)}
                      placeholder="Target capaian..."
                      className="flex-1 min-w-0 px-2.5 py-1.5 text-xs rounded-lg sneat-input"
                    />
                    <button
                      type="button"
                      onClick={handleAddCustomDimension}
                      disabled={!customSubName.trim() || projDimensions.length >= 12}
                      className="px-2.5 py-1.5 rounded-lg border border-[#9CB8AE] dark:border-[#3A6173] text-xs font-semibold text-[#114C5A] dark:text-[#FFC801] hover:bg-[#D9E8E2]/60 dark:hover:bg-[#1F3845] disabled:opacity-50 cursor-pointer shrink-0"
                    >
                      + Tambah
                    </button>
                  </div>
                </div>
              </div>

              <label className="inline-flex items-center gap-2 text-xs font-medium text-[#172B36] dark:text-[#D9E8E2] cursor-pointer">
                <input
                  type="checkbox"
                  checked={projIsActive}
                  onChange={(e) => setProjIsActive(e.target.checked)}
                  className="w-4 h-4 accent-[#114C5A] dark:accent-[#FFC801]"
                />
                <span>Tampilkan projek ini sebagai aktif pada semester berjalan</span>
              </label>

              <div className="flex justify-end gap-2.5 pt-3 border-t border-[#C2D5CE] dark:border-[#284756]">
                <button
                  type="button"
                  onClick={() => setProjectModalOpen(false)}
                  className="px-3.5 py-1.5 rounded-lg border border-[#9CB8AE] dark:border-[#3A6173] text-sm text-[#172B36] dark:text-[#D9E8E2] hover:bg-[#D9E8E2]/60 dark:hover:bg-[#1F3845] cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={
                    savingProject ||
                    !projActivities.some((a) => a.name.trim().length > 0) ||
                    projDimensions.length === 0
                  }
                  className="px-4 py-1.5 rounded-lg bg-[#114C5A] hover:bg-[#0D3C47] dark:bg-[#FFC801] dark:hover:bg-[#E5B400] disabled:opacity-50 text-[#F1F6F4] dark:text-[#172B36] text-sm font-semibold cursor-pointer"
                >
                  {savingProject ? 'Menyimpan...' : 'Simpan Projek Kokurikuler'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: ENROLL STUDENTS TO KOKURIKULER PROJECT */}
      {enrollModalOpen && currentProject && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0F1F28]/70 backdrop-blur-[1px]">
          <div className="sneat-card w-full max-w-2xl max-h-[88vh] flex flex-col rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#C2D5CE] dark:border-[#284756] flex items-center justify-between shrink-0">
              <div>
                <h2 className="font-display font-semibold text-base text-[#172B36] dark:text-[#F1F6F4]">
                  Tambah Peserta Projek Kokurikuler
                </h2>
                <p className="text-xs text-[#3C5D68] dark:text-[#96B5AF] mt-0.5">
                  {currentProject.title} ({currentProject.phase})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEnrollModalOpen(false)}
                className="p-1.5 rounded text-[#3C5D68] dark:text-[#96B5AF] hover:bg-[#D9E8E2]/60 dark:hover:bg-[#1F3845] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 border-b border-[#C2D5CE] dark:border-[#284756] space-y-2.5 shrink-0">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="relative">
                  <Search className="w-4 h-4 text-[#3C5D68] dark:text-[#96B5AF] absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={enrollSearch}
                    onChange={(e) => setEnrollSearch(e.target.value)}
                    placeholder="Cari nama atau NIS siswa..."
                    className="w-full pl-8 pr-3 py-1.5 text-sm rounded-lg sneat-input"
                  />
                </div>
                <select
                  value={enrollClassFilter}
                  onChange={(e) => setEnrollClassFilter(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-sm rounded-lg sneat-input"
                >
                  <option value="Semua">Semua Kelas</option>
                  {enrollClassOptions.map((opt) => (
                    <option key={opt.key} value={opt.key}>
                      {formatClassOptionLabel(opt.label)}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-[#3C5D68] dark:text-[#96B5AF] tabular-nums">
                  {availableStudentsForEnroll.length} siswa tersedia · {selectedStudentIds.length} dipilih
                </span>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedStudentIds(availableStudentsForEnroll.map((s) => s.id))
                    }
                    className="font-semibold text-[#114C5A] dark:text-[#FFC801] hover:underline cursor-pointer"
                  >
                    Pilih Semua Terfilter
                  </button>
                  <button
                    type="button"
                    onClick={handleEnrollAllTargetClasses}
                    disabled={enrollingBusy}
                    className="font-semibold text-[#114C5A] dark:text-[#FF9932] hover:underline cursor-pointer"
                  >
                    Daftarkan Otomatis Kelas Sasaran
                  </button>
                </div>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-[#C2D5CE] dark:divide-[#284756]">
              {availableStudentsForEnroll.length === 0 ? (
                <p className="py-8 text-center text-sm text-[#3C5D68] dark:text-[#96B5AF]">
                  Seluruh siswa pada filter ini sudah terdaftar atau tidak ditemukan.
                </p>
              ) : (
                availableStudentsForEnroll.map((st) => {
                  const checked = selectedStudentIds.includes(st.id);
                  return (
                    <label
                      key={st.id}
                      className="flex items-center justify-between gap-3 px-4 py-2.5 hover:bg-[#D9E8E2]/45 dark:hover:bg-[#1F3845]/60 cursor-pointer text-sm"
                    >
                      <div className="flex items-center gap-3 min-w-0">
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
                          className="w-4 h-4 accent-[#114C5A] dark:accent-[#FFC801]"
                        />
                        <div className="min-w-0">
                          <p className="font-semibold text-[#172B36] dark:text-[#F1F6F4] truncate">
                            {st.fullName}
                          </p>
                          <p className="text-xs text-[#3C5D68] dark:text-[#96B5AF] tabular-nums">
                            NIS {st.nis} · {formatClassOptionLabel(st.className)}
                          </p>
                        </div>
                      </div>
                      <span className="text-xs text-[#3C5D68] dark:text-[#96B5AF] shrink-0">
                        {st.gender === 'L' ? 'Laki-laki' : 'Perempuan'}
                      </span>
                    </label>
                  );
                })
              )}
            </div>

            <div className="px-5 py-3 border-t border-[#C2D5CE] dark:border-[#284756] flex justify-end gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setEnrollModalOpen(false)}
                className="px-3.5 py-1.5 rounded-lg border border-[#9CB8AE] dark:border-[#3A6173] text-sm text-[#172B36] dark:text-[#D9E8E2] hover:bg-[#D9E8E2]/60 dark:hover:bg-[#1F3845] cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={enrollingBusy || selectedStudentIds.length === 0}
                onClick={handleEnrollSelected}
                className="px-4 py-1.5 rounded-lg bg-[#114C5A] hover:bg-[#0D3C47] dark:bg-[#FFC801] dark:hover:bg-[#E5B400] disabled:opacity-50 text-[#F1F6F4] dark:text-[#172B36] text-sm font-semibold cursor-pointer"
              >
                {enrollingBusy
                  ? 'Mendaftarkan...'
                  : `Tambahkan (${selectedStudentIds.length} Siswa)`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: CONFIRM REMOVE FILTERED KOKURIKULER PARTICIPANTS */}
      {removeFilteredConfirmOpen && currentProject && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0F1F28]/70 backdrop-blur-[1px]">
          <div className="sneat-card w-full max-w-md rounded-lg p-5 space-y-4">
            <div>
              <h2 className="font-display font-semibold text-base text-[#172B36] dark:text-[#F1F6F4]">
                Keluarkan Peserta Terfilter?
              </h2>
              <p className="text-sm text-[#3C5D68] dark:text-[#96B5AF] mt-1">
                Sebanyak{' '}
                <strong className="text-[#DC2626] dark:text-red-400 tabular-nums">
                  {removableFilteredAssessments.length} peserta
                </strong>{' '}
                yang sesuai filter saat ini akan dikeluarkan dari kegiatan{' '}
                <strong className="text-[#172B36] dark:text-[#F1F6F4]">{currentProject.title}</strong> ({currentPeriod.name}).
              </p>
              {lockedFilteredAssessmentCount > 0 && (
                <p className="text-xs text-[#172B36] dark:text-[#FFC801] mt-2 bg-[#FF9932]/20 dark:bg-[#FF9932]/15 border border-[#FF9932]/50 rounded-md px-2.5 py-1.5">
                  {lockedFilteredAssessmentCount} peserta berstatus Final tetap dipertahankan karena terkunci.
                </p>
              )}
            </div>

            <div className="flex justify-end gap-2.5 pt-1">
              <button
                type="button"
                disabled={bulkBusy}
                onClick={() => setRemoveFilteredConfirmOpen(false)}
                className="px-3.5 py-1.5 rounded-lg border border-[#9CB8AE] dark:border-[#3A6173] text-sm font-medium text-[#172B36] dark:text-[#D9E8E2] hover:bg-[#D9E8E2]/60 dark:hover:bg-[#1F3845] cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={bulkBusy || removableFilteredAssessments.length === 0}
                onClick={handleRemoveFilteredAssessments}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#DC2626] hover:bg-[#B91C1C] disabled:opacity-60 text-white text-sm font-medium cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                <span>
                  {bulkBusy
                    ? 'Mengeluarkan...'
                    : `Ya, Keluarkan (${removableFilteredAssessments.length})`}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Grid Shortcuts Modal (Only for Grid Input Penilaian Kokurikuler) */}
      {shortcutsHelpOpen && subTab === 'grading' && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0F1F28]/70 backdrop-blur-[1px]"
          onClick={() => setShortcutsHelpOpen(false)}
        >
          <div
            className="sneat-card w-full max-w-lg rounded-[12px] overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-[#C2D5CE] dark:border-[#284756] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Keyboard className="w-4 h-4 text-[#114C5A] dark:text-[#FFC801]" />
                <h2 className="font-display font-semibold text-base text-[#172B36] dark:text-[#F1F6F4]">
                  Pintasan Grid Input Penilaian Kokurikuler
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShortcutsHelpOpen(false)}
                aria-label="Tutup panduan pintasan"
                className="p-1 rounded-lg text-[#3C5D68] dark:text-[#96B5AF] hover:bg-[#D9E8E2]/60 dark:hover:bg-[#1F3845] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 divide-y divide-[#C2D5CE] dark:divide-[#284756] text-xs">
              {[
                ['/', 'Fokus ke dimensi siswa pertama yang belum dikunci'],
                ['Alt + J', 'Fokus ke menu Lompat ke Siswa'],
                ['Alt + F', 'Fokus ke kolom Cari Siswa (Nama / NIS)'],
                ['1 / 2 / 3 / 4', 'Pilih BB / MB / BSH / SB dan otomatis lanjut ke dimensi berikutnya'],
                ['← / →', 'Geser capaian BB ↔ MB ↔ BSH ↔ SB pada dimensi terfokus'],
                ['↑ / ↓ atau Enter', 'Pindah fokus antar dimensi dan antar siswa'],
                ['Alt + 1 / 2 / 3 / 4', 'Terapkan BB / MB / BSH / SB ke seluruh dimensi siswa aktif'],
                ['Alt + D', 'Buat Catatan Proses otomatis untuk siswa aktif'],
                ['Ctrl + S', 'Simpan Draf siswa aktif (atau Simpan Semua jika di luar kartu)'],
                ['Ctrl + Enter', 'Finalisasi siswa aktif & lanjut ke siswa berikutnya'],
                ['Ctrl + Shift + S', 'Simpan semua draf kokurikuler yang tampil'],
                ['?', 'Buka / Tutup daftar pintasan grid ini'],
              ].map(([keys, desc]) => (
                <div key={keys} className="py-2 flex items-center justify-between gap-3">
                  <span className="text-[#172B36] dark:text-[#D9E8E2]">{desc}</span>
                  <kbd className="px-2 py-0.5 rounded bg-[#F1F6F4] dark:bg-[#1F3845] border border-[#C2D5CE] dark:border-[#284756] font-mono text-[11px] font-semibold text-[#172B36] dark:text-[#F1F6F4] shrink-0">
                    {keys}
                  </kbd>
                </div>
              ))}
            </div>
            <div className="px-5 py-3 border-t border-[#C2D5CE] dark:border-[#284756] flex justify-end">
              <button
                type="button"
                onClick={() => setShortcutsHelpOpen(false)}
                className="px-4 py-1.5 rounded-lg bg-[#114C5A] hover:bg-[#0D3C47] dark:bg-[#FFC801] dark:hover:bg-[#E5B400] text-[#F1F6F4] dark:text-[#172B36] text-xs font-semibold cursor-pointer"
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
