import { onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Layout } from './components/Layout';
import { auth, googleAuthProvider } from './lib/firebase';
import { LoginView } from './pages/LoginView';

const AttendanceView = lazy(() =>
  import('./pages/AttendanceView').then((m) => ({ default: m.AttendanceView }))
);
const DashboardView = lazy(() =>
  import('./pages/DashboardView').then((m) => ({ default: m.DashboardView }))
);
const ExtracurricularsView = lazy(() =>
  import('./pages/ExtracurricularsView').then((m) => ({ default: m.ExtracurricularsView }))
);
const GradingView = lazy(() =>
  import('./pages/GradingView').then((m) => ({ default: m.GradingView }))
);
const KokurikulerView = lazy(() =>
  import('./pages/KokurikulerView').then((m) => ({ default: m.KokurikulerView }))
);
const ReportsView = lazy(() =>
  import('./pages/ReportsView').then((m) => ({ default: m.ReportsView }))
);
const ResetTrialDataView = lazy(() =>
  import('./pages/ResetTrialDataView').then((m) => ({ default: m.ResetTrialDataView }))
);
const SettingsView = lazy(() =>
  import('./pages/SettingsView').then((m) => ({ default: m.SettingsView }))
);
const SignatureStampView = lazy(() =>
  import('./pages/SignatureStampView').then((m) => ({ default: m.SignatureStampView }))
);
const StudentPortalView = lazy(() =>
  import('./pages/StudentPortalView').then((m) => ({ default: m.StudentPortalView }))
);
const StudentsView = lazy(() =>
  import('./pages/StudentsView').then((m) => ({ default: m.StudentsView }))
);
const UserGuideView = lazy(() =>
  import('./pages/UserGuideView').then((m) => ({ default: m.UserGuideView }))
);
import { getSchoolHeaderSummary } from './services/exportService';
import {
  fetchAcademicPeriods,
  fetchAllAccessibleEnrollments,
  fetchAllAccessibleKokurikulerAssessments,
  fetchAllUsers,
  fetchClasses,
  fetchExtracurriculars,
  fetchKokurikulerProjects,
  fetchSchoolSetting,
  fetchSignatureStampSetting,
  fetchStudentById,
  fetchStudents,
  fetchSubjects,
  fetchTeacherAssignments,
  importStudentsBatch,
  removeExtracurricular,
  removeStudent,
  removeStudentsBatch,
  resetTrialDataBySuperAdmin,
  saveExtracurricular,
  saveStudent,
  seedSampleSchoolData,
  seedStandardExtracurriculars,
  syncUserProfile,
  type AdminResetScope,
} from './services/firestoreService';
import {
  AcademicPeriod,
  ActiveTab,
  EnrollmentAssessment,
  Extracurricular,
  KokurikulerAssessment,
  KokurikulerProject,
  KokurikulerSubTab,
  ReportsSubTab,
  RolePreviewConfig,
  SchoolClass,
  SchoolSetting,
  SignatureStampSetting,
  Student,
  Subject,
  TeacherAssignment,
  UserProfile,
} from './types/domain';
import { DEFAULT_PERIOD } from './utils/grading';
import {
  canAccessTab,
  canCreateExtracurricular,
  canManageAllExtracurriculars,
  canManageMasterStudents,
  canResetTrialData,
  canWriteEkskulGrading,
  getRoleDisplayLabel,
  isAdminRole,
  isPembinaOfEkskul,
} from './utils/rbac';
import {
  applyFontScale,
  readStoredFontScale,
  type FontScaleMode,
} from './utils/fontScale';

function AppShell() {
  const [authReady, setAuthReady] = useState(false);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');
  const [kokurikulerSubTab, setKokurikulerSubTab] = useState<KokurikulerSubTab>('grading');
  const [reportsSubTab, setReportsSubTab] = useState<ReportsSubTab>('recap');
  const [previewConfig, setPreviewConfig] = useState<RolePreviewConfig | null>(null);
  const prePreviewTabRef = useRef<ActiveTab | null>(null);
  const [isDark, setIsDark] = useState<boolean>(() => {
    return typeof window !== 'undefined' && localStorage.getItem('siska_theme') === 'dark';
  });
  const [fontScale, setFontScale] = useState<FontScaleMode>(() => readStoredFontScale());

  const [loadingData, setLoadingData] = useState(false);
  const [schoolSetting, setSchoolSetting] = useState<SchoolSetting | null>(null);
  const [signatureStampSetting, setSignatureStampSetting] = useState<SignatureStampSetting | null>(
    null
  );
  const [periods, setPeriods] = useState<AcademicPeriod[]>([]);
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [teacherAssignments, setTeacherAssignments] = useState<TeacherAssignment[]>([]);
  const [extracurriculars, setExtracurriculars] = useState<Extracurricular[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [linkedStudent, setLinkedStudent] = useState<Student | null>(null);
  const [enrollments, setEnrollments] = useState<EnrollmentAssessment[]>([]);
  const [kokurikulerProjects, setKokurikulerProjects] = useState<KokurikulerProject[]>([]);
  const [kokurikulerAssessments, setKokurikulerAssessments] = useState<KokurikulerAssessment[]>([]);
  const [staffUsers, setStaffUsers] = useState<UserProfile[]>([]);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
    localStorage.setItem('siska_theme', isDark ? 'dark' : 'light');
  }, [isDark]);

  useEffect(() => {
    applyFontScale(fontScale);
  }, [fontScale]);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 3600);
  }, []);

  const loadWorkspaceData = useCallback(async (profile: UserProfile) => {
    setLoadingData(true);
    try {
      const isAdmin = isAdminRole(profile.role);
      const canViewAllAssignments =
        isAdmin ||
        (profile.isApprovedStaff &&
          (profile.role === 'extracurricular_division' ||
            profile.role === 'national_curriculum_manager'));
      if (profile.role === 'siswa') {
        const [
          setting,
          sigSetting,
          periodList,
          ekskulList,
          enrollmentList,
          ownStudent,
          kokurikulerProjectList,
          kokurikulerAssessmentList,
        ] = await Promise.all([
          fetchSchoolSetting(),
          fetchSignatureStampSetting(),
          fetchAcademicPeriods(false),
          fetchExtracurriculars(profile.uid, profile.email, profile.role, false),
          fetchAllAccessibleEnrollments(profile.uid, profile.role, false, profile.studentId),
          profile.studentId ? fetchStudentById(profile.studentId) : Promise.resolve(null),
          fetchKokurikulerProjects(profile.uid, profile.email, profile.role, false),
          fetchAllAccessibleKokurikulerAssessments(
            profile.uid,
            profile.role,
            false,
            profile.studentId
          ),
        ]);
        setSchoolSetting(setting);
        setSignatureStampSetting(sigSetting);
        setPeriods(periodList);
        setExtracurriculars(ekskulList);
        setEnrollments(enrollmentList);
        setLinkedStudent(ownStudent);
        setKokurikulerProjects(kokurikulerProjectList);
        setKokurikulerAssessments(kokurikulerAssessmentList);
        setClasses([]);
        setSubjects([]);
        setTeacherAssignments([]);
        setStudents([]);
        setStaffUsers([]);
        return;
      }

      const [
        setting,
        sigSetting,
        periodList,
        classList,
        subjectList,
        assignmentList,
        ekskulList,
        studentList,
        enrollmentList,
        kokurikulerProjectList,
        kokurikulerAssessmentList,
      ] = await Promise.all([
        fetchSchoolSetting(),
        fetchSignatureStampSetting(),
        fetchAcademicPeriods(isAdmin || profile.isApprovedStaff),
        fetchClasses(profile.uid, isAdmin, profile.isApprovedStaff),
        fetchSubjects(profile.uid, isAdmin, profile.isApprovedStaff),
        fetchTeacherAssignments(profile.uid, profile.email, canViewAllAssignments),
        fetchExtracurriculars(
          profile.uid,
          profile.email,
          profile.role,
          profile.isApprovedStaff
        ),
        fetchStudents(profile.uid, isAdmin, profile.isApprovedStaff),
        fetchAllAccessibleEnrollments(profile.uid, profile.role, profile.isApprovedStaff),
        fetchKokurikulerProjects(
          profile.uid,
          profile.email,
          profile.role,
          profile.isApprovedStaff
        ),
        fetchAllAccessibleKokurikulerAssessments(
          profile.uid,
          profile.role,
          profile.isApprovedStaff
        ),
      ]);

      setSchoolSetting(setting);
      setSignatureStampSetting(sigSetting);
      setPeriods(periodList);
      setClasses(classList);
      setSubjects(subjectList);
      setTeacherAssignments(assignmentList);
      setExtracurriculars(ekskulList);
      setStudents(studentList);
      setEnrollments(enrollmentList);
      setKokurikulerProjects(kokurikulerProjectList);
      setKokurikulerAssessments(kokurikulerAssessmentList);
      setLinkedStudent(null);

      if (isAdmin) {
        const users = await fetchAllUsers();
        setStaffUsers(users);
      } else {
        setStaffUsers([]);
      }
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser) {
        setUserProfile(null);
        setAuthReady(true);
        return;
      }

      try {
        const profile = await syncUserProfile(fbUser);
        setUserProfile(profile);
        setAuthError(null);
        if (profile.role === 'siswa') {
          setActiveTab('student_portal');
        }
        await loadWorkspaceData(profile);
      } catch (err) {
        setAuthError(err instanceof Error ? err.message : 'Gagal memuat profil pengguna.');
      } finally {
        setAuthReady(true);
      }
    });
    return () => unsub();
  }, [loadWorkspaceData]);

  const activePeriod = useMemo<AcademicPeriod>(() => {
    return periods.find((p) => p.isActive) || periods[0] || DEFAULT_PERIOD;
  }, [periods]);

  const canPreviewRoles = userProfile ? isAdminRole(userProfile.role) : false;

  const effectiveUser = useMemo<UserProfile | null>(() => {
    if (!userProfile) return null;
    if (!previewConfig || !isAdminRole(userProfile.role)) return userProfile;

    const selectedStudentId =
      previewConfig.previewStudentId ||
      previewConfig.targetUser?.studentId ||
      students[0]?.id ||
      '';
    const matchedStudent = students.find((s) => s.id === selectedStudentId) || null;

    if (previewConfig.mode === 'user' && previewConfig.targetUser) {
      const target = previewConfig.targetUser;
      if (target.role === 'super_admin' && userProfile.role !== 'super_admin') {
        return userProfile;
      }
      return {
        ...target,
        studentId: target.role === 'siswa' ? matchedStudent?.id || target.studentId : '',
      };
    }

    const simulatedRole = previewConfig.role;
    if (simulatedRole === 'super_admin' && userProfile.role !== 'super_admin') {
      return userProfile;
    }

    const simulatedName =
      simulatedRole === 'super_admin'
        ? userProfile.displayName
        : simulatedRole === 'admin'
        ? userProfile.role === 'admin'
          ? userProfile.displayName
          : 'Admin Sekolah (Pratinjau)'
        : simulatedRole === 'extracurricular_division'
        ? schoolSetting?.coordinatorName || 'Koordinator Ekstrakurikuler (Pratinjau)'
        : simulatedRole === 'national_curriculum_manager'
        ? schoolSetting?.curriculumManagerName || 'National Curriculum Manager (Pratinjau)'
        : simulatedRole === 'pembina'
        ? 'Guru / Pembina Ekskul (Pratinjau)'
        : simulatedRole === 'wali_kelas'
        ? 'Wali Kelas (Pratinjau)'
        : matchedStudent?.fullName || 'Siswa / Orang Tua (Pratinjau)';

    const simulatedNip =
      simulatedRole === 'extracurricular_division'
        ? schoolSetting?.coordinatorNbm || ''
        : simulatedRole === 'national_curriculum_manager'
        ? schoolSetting?.curriculumManagerNbm || ''
        : simulatedRole === userProfile.role
        ? userProfile.nip
        : '';

    return {
      uid: simulatedRole === userProfile.role ? userProfile.uid : `preview_${simulatedRole}`,
      email: userProfile.email,
      displayName: simulatedName,
      role: simulatedRole,
      isApprovedStaff: simulatedRole !== 'siswa',
      assignedClass: '',
      studentId: simulatedRole === 'siswa' ? matchedStudent?.id || '' : '',
      nip: simulatedNip,
    };
  }, [userProfile, previewConfig, students, schoolSetting]);

  const previewTargetStudent = useMemo<Student | null>(() => {
    if (!effectiveUser) return null;
    if (userProfile?.role === 'siswa') return linkedStudent;
    if (effectiveUser.role === 'siswa') {
      const targetId =
        previewConfig?.previewStudentId || effectiveUser.studentId || students[0]?.id || '';
      return students.find((s) => s.id === targetId) || null;
    }
    if (isAdminRole(effectiveUser.role)) {
      return linkedStudent || students[0] || null;
    }
    return linkedStudent;
  }, [effectiveUser, userProfile?.role, previewConfig, students, linkedStudent]);

  const effectiveEnrollments = useMemo(() => {
    if (!effectiveUser) return enrollments;
    if (userProfile?.role !== 'siswa' && effectiveUser.role === 'siswa') {
      return previewTargetStudent
        ? enrollments.filter((e) => e.studentId === previewTargetStudent.id)
        : [];
    }
    return enrollments;
  }, [effectiveUser, userProfile?.role, previewTargetStudent, enrollments]);

  const effectiveKokurikulerAssessments = useMemo(() => {
    if (!effectiveUser) return kokurikulerAssessments;
    if (userProfile?.role !== 'siswa' && effectiveUser.role === 'siswa') {
      return previewTargetStudent
        ? kokurikulerAssessments.filter((a) => a.studentId === previewTargetStudent.id)
        : [];
    }
    return kokurikulerAssessments;
  }, [effectiveUser, userProfile?.role, previewTargetStudent, kokurikulerAssessments]);

  const pendingGradingCount = useMemo(() => {
    if (!effectiveUser || !canWriteEkskulGrading(effectiveUser)) return 0;
    const coachedIds =
      effectiveUser.role === 'pembina'
        ? new Set(
            extracurriculars
              .filter((ek) => isPembinaOfEkskul(effectiveUser, ek))
              .map((ek) => ek.id)
          )
        : null;
    return effectiveEnrollments.filter(
      (e) =>
        e.periodId === activePeriod.id &&
        e.status !== 'Final' &&
        (!coachedIds || coachedIds.has(e.ekskulId))
    ).length;
  }, [effectiveUser, extracurriculars, effectiveEnrollments, activePeriod.id]);

  const pendingKokurikulerCount = useMemo(() => {
    if (!effectiveUser || !canAccessTab(effectiveUser.role, 'academic', 'grading')) return 0;
    return effectiveKokurikulerAssessments.filter(
      (a) => a.periodId === activePeriod.id && a.status !== 'Final'
    ).length;
  }, [effectiveUser, effectiveKokurikulerAssessments, activePeriod.id]);

  const finalizedReportsCount = useMemo(() => {
    return effectiveEnrollments.filter(
      (e) => e.periodId === activePeriod.id && e.status === 'Final'
    ).length;
  }, [effectiveEnrollments, activePeriod.id]);

  const schoolHeader = useMemo(
    () => getSchoolHeaderSummary(schoolSetting),
    [schoolSetting]
  );

  const handleSignIn = async (emailHint?: string) => {
    setAuthError(null);
    try {
      googleAuthProvider.setCustomParameters(
        emailHint ? { prompt: 'select_account', login_hint: emailHint } : { prompt: 'select_account' }
      );
      await signInWithPopup(auth, googleAuthProvider);
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code || '')
          : '';
      const rawMessage = err instanceof Error ? err.message : String(err || '');
      const host = typeof window !== 'undefined' ? window.location.hostname : '';

      if (
        code === 'auth/unauthorized-domain' ||
        rawMessage.includes('auth/unauthorized-domain')
      ) {
        setAuthError(`UNAUTHORIZED_DOMAIN:${host}`);
        return;
      }
      if (code === 'auth/popup-blocked' || rawMessage.includes('auth/popup-blocked')) {
        setAuthError(
          'Popup login Google diblokir oleh browser. Izinkan jendela popup untuk situs ini lalu coba masuk kembali.'
        );
        return;
      }
      if (
        code === 'auth/popup-closed-by-user' ||
        code === 'auth/cancelled-popup-request' ||
        rawMessage.includes('auth/popup-closed-by-user')
      ) {
        setAuthError('Jendela login Google ditutup sebelum proses masuk selesai.');
        return;
      }
      if (
        code === 'auth/network-request-failed' ||
        rawMessage.includes('auth/network-request-failed')
      ) {
        setAuthError('Gagal terhubung ke layanan autentikasi Google. Periksa koneksi internet Anda.');
        return;
      }

      setAuthError(
        err instanceof Error
          ? err.message
          : 'Autentikasi Google dibatalkan atau gagal diproses.'
      );
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    setUserProfile(null);
    setPreviewConfig(null);
    prePreviewTabRef.current = null;
    setExtracurriculars([]);
    setStudents([]);
    setEnrollments([]);
    setKokurikulerProjects([]);
    setKokurikulerAssessments([]);
    setClasses([]);
    setSubjects([]);
    setTeacherAssignments([]);
    setLinkedStudent(null);
    setSignatureStampSetting(null);
    setActiveTab('dashboard');
    setKokurikulerSubTab('grading');
  };

  const handleSelectTab = useCallback(
    (tab: ActiveTab, subTab?: KokurikulerSubTab, nextReportsSubTab?: ReportsSubTab) => {
      if (effectiveUser && !canAccessTab(effectiveUser.role, tab, subTab)) {
        if (tab === 'academic' && canAccessTab(effectiveUser.role, 'academic', 'reports')) {
          setActiveTab('academic');
          setKokurikulerSubTab('reports');
          return;
        }
        notify('Akses menu dibatasi sesuai kapasitas role Anda.');
        setActiveTab(effectiveUser.role === 'siswa' ? 'student_portal' : 'dashboard');
        return;
      }
      setActiveTab(tab);
      if (tab === 'academic' && subTab) {
        setKokurikulerSubTab(subTab);
      }
      if (tab === 'reports' && nextReportsSubTab) {
        setReportsSubTab(nextReportsSubTab);
      }
    },
    [effectiveUser, notify]
  );

  const handleStartPreview = useCallback(
    (config: RolePreviewConfig) => {
      if (!canPreviewRoles) return;
      if (config.role === 'super_admin' && userProfile?.role !== 'super_admin') {
        notify('Hanya Super Admin yang dapat mempratinjau role Super Admin.');
        return;
      }
      if (!previewConfig) {
        prePreviewTabRef.current = activeTab;
      }
      setPreviewConfig(config);
      if (config.role === 'siswa') {
        setActiveTab('student_portal');
      } else if (!canAccessTab(config.role, activeTab)) {
        setActiveTab('dashboard');
      } else if (
        activeTab === 'academic' &&
        !canAccessTab(config.role, 'academic', kokurikulerSubTab)
      ) {
        setKokurikulerSubTab('reports');
      }
      const targetLabel =
        config.mode === 'user' && config.targetUser
          ? `${config.targetUser.displayName} (${getRoleDisplayLabel(config.role)})`
          : getRoleDisplayLabel(config.role);
      notify(`Mode pratinjau aktif: ${targetLabel}.`);
    },
    [canPreviewRoles, userProfile?.role, previewConfig, activeTab, kokurikulerSubTab, notify]
  );

  const handleStopPreview = useCallback(() => {
    setPreviewConfig(null);
    const prevTab = prePreviewTabRef.current;
    prePreviewTabRef.current = null;
    if (prevTab) {
      setActiveTab(prevTab);
    } else {
      setActiveTab('dashboard');
    }
    notify(
      `Pratinjau diakhiri. Kembali ke akun ${getRoleDisplayLabel(userProfile?.role || 'admin')}.`
    );
  }, [notify, userProfile?.role]);

  const handleRefreshCore = async () => {
    if (!userProfile) return;
    await loadWorkspaceData(userProfile);
  };

  const handleRefreshSignatureSetting = async () => {
    const nextSetting = await fetchSignatureStampSetting();
    setSignatureStampSetting(nextSetting);
  };

  const handleRefreshEnrollments = async () => {
    if (!userProfile) return;
    const list = await fetchAllAccessibleEnrollments(
      userProfile.uid,
      userProfile.role,
      userProfile.isApprovedStaff,
      userProfile.studentId
    );
    setEnrollments(list);
  };

  const handleRefreshKokurikulerProjects = async () => {
    if (!userProfile) return;
    const list = await fetchKokurikulerProjects(
      userProfile.uid,
      userProfile.email,
      userProfile.role,
      userProfile.isApprovedStaff
    );
    setKokurikulerProjects(list);
  };

  const handleRefreshKokurikulerAssessments = async () => {
    if (!userProfile) return;
    const list = await fetchAllAccessibleKokurikulerAssessments(
      userProfile.uid,
      userProfile.role,
      userProfile.isApprovedStaff,
      userProfile.studentId
    );
    setKokurikulerAssessments(list);
  };

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8F7FA] dark:bg-[#25293C]">
        <div className="vuexy-card rounded-[10px] px-6 py-4 text-sm font-medium text-[#2F2B3D] dark:text-[#E1DEF5]">
          Memuat SIP-EXSnCO — Sistem Informasi Penilaian Ekstrakurikuler Dan Kokurikuler...
        </div>
      </div>
    );
  }

  if (!userProfile || !effectiveUser) {
    return <LoginView onSignIn={handleSignIn} error={authError} />;
  }

  return (
    <Layout
      user={effectiveUser}
      actorRole={userProfile.role}
      activeTab={activeTab}
      kokurikulerSubTab={kokurikulerSubTab}
      reportsSubTab={reportsSubTab}
      onSelectTab={handleSelectTab}
      activePeriod={activePeriod}
      schoolHeader={schoolHeader}
      pendingGradingCount={pendingGradingCount}
      pendingKokurikulerCount={pendingKokurikulerCount}
      finalizedReportsCount={finalizedReportsCount}
      extracurriculars={extracurriculars}
      students={students}
      kokurikulerProjects={kokurikulerProjects}
      canPreviewRoles={canPreviewRoles}
      previewConfig={previewConfig}
      staffUsers={staffUsers}
      onStartPreview={handleStartPreview}
      onStopPreview={handleStopPreview}
      isDark={isDark}
      onToggleDark={() => setIsDark((prev) => !prev)}
      fontScale={fontScale}
      onChangeFontScale={setFontScale}
      onSignOut={handleSignOut}
    >
      {loadingData && extracurriculars.length === 0 && students.length === 0 ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <div className="h-28 rounded-[12px] sneat-card animate-pulse" />
            <div className="h-28 rounded-[12px] sneat-card animate-pulse" />
            <div className="h-28 rounded-[12px] sneat-card animate-pulse" />
            <div className="h-28 rounded-[12px] sneat-card animate-pulse" />
          </div>
          <div className="h-72 rounded-[12px] sneat-card animate-pulse" />
        </div>
      ) : (
        <Suspense
          fallback={
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                <div className="h-24 rounded-[12px] sneat-card animate-pulse" />
                <div className="h-24 rounded-[12px] sneat-card animate-pulse" />
                <div className="h-24 rounded-[12px] sneat-card animate-pulse" />
                <div className="h-24 rounded-[12px] sneat-card animate-pulse" />
              </div>
              <div className="h-64 rounded-[12px] sneat-card animate-pulse" />
            </div>
          }
        >
          {activeTab === 'dashboard' && canAccessTab(effectiveUser.role, 'dashboard') && (
            <DashboardView
              user={effectiveUser}
              schoolSetting={schoolSetting}
              activePeriod={activePeriod}
              extracurriculars={extracurriculars}
              students={students}
              enrollments={effectiveEnrollments}
              teacherAssignments={teacherAssignments}
              kokurikulerProjects={kokurikulerProjects}
              kokurikulerAssessments={effectiveKokurikulerAssessments}
              isDark={isDark}
              onNavigate={handleSelectTab}
              onSeedSampleData={async () => {
                if (!isAdminRole(effectiveUser.role)) return;
                await seedSampleSchoolData(
                  userProfile.uid,
                  userProfile.displayName,
                  userProfile.email
                );
                await loadWorkspaceData(userProfile);
                notify('Contoh data sekolah lengkap berhasil dimuat.');
              }}
            />
          )}

          {activeTab === 'academic' && canAccessTab(effectiveUser.role, 'academic') && (
            <KokurikulerView
              user={effectiveUser}
              schoolSetting={schoolSetting}
              signatureStampSetting={signatureStampSetting}
              periods={periods}
              activePeriod={activePeriod}
              classes={classes}
              students={students}
              staffUsers={staffUsers}
              projects={kokurikulerProjects}
              allAssessments={effectiveKokurikulerAssessments}
              activeSubTab={
                canAccessTab(effectiveUser.role, 'academic', kokurikulerSubTab)
                  ? kokurikulerSubTab
                  : 'reports'
              }
              onSubTabChange={(next) => {
                if (canAccessTab(effectiveUser.role, 'academic', next)) {
                  setKokurikulerSubTab(next);
                }
              }}
              onRefreshProjects={handleRefreshKokurikulerProjects}
              onRefreshAssessments={handleRefreshKokurikulerAssessments}
              onNavigate={handleSelectTab}
              isDark={isDark}
              onNotify={notify}
            />
          )}

          {activeTab === 'extracurriculars' &&
            canAccessTab(effectiveUser.role, 'extracurriculars') && (
              <ExtracurricularsView
                user={effectiveUser}
                extracurriculars={extracurriculars}
                staffUsers={staffUsers}
                onSave={async (payload, existingId) => {
                  if (!canCreateExtracurricular(effectiveUser)) {
                    throw new Error('Role ini memiliki akses baca saja pada unit ekstrakurikuler.');
                  }
                  await saveExtracurricular(
                    userProfile.uid,
                    canManageAllExtracurriculars(effectiveUser),
                    payload,
                    existingId
                  );
                  await loadWorkspaceData(userProfile);
                  notify(
                    existingId
                      ? 'Data ekstrakurikuler berhasil diperbarui.'
                      : 'Unit ekstrakurikuler baru berhasil ditambahkan.'
                  );
                }}
                onSeedStandard={async () => {
                  if (!canManageAllExtracurriculars(effectiveUser)) {
                    throw new Error('Hanya Admin atau Koordinator Ekskul yang dapat memuat templat standar.');
                  }
                  const added = await seedStandardExtracurriculars(
                    userProfile.uid,
                    userProfile.displayName,
                    userProfile.email,
                    extracurriculars
                  );
                  await loadWorkspaceData(userProfile);
                  notify(
                    added > 0
                      ? `${added} ekstrakurikuler standar beserta indikatornya berhasil ditambahkan.`
                      : 'Seluruh 13 ekstrakurikuler standar sudah terdaftar.'
                  );
                }}
                onDelete={async (ekskulId) => {
                  if (!canCreateExtracurricular(effectiveUser)) {
                    throw new Error('Role ini tidak memiliki izin menghapus unit ekstrakurikuler.');
                  }
                  await removeExtracurricular(ekskulId);
                  await loadWorkspaceData(userProfile);
                  notify('Unit ekstrakurikuler berhasil dihapus.');
                }}
              />
            )}

          {activeTab === 'students' && canAccessTab(effectiveUser.role, 'students') && (
            <StudentsView
              user={effectiveUser}
              students={students}
              onSave={async (payload, existingId) => {
                if (!canManageMasterStudents(effectiveUser)) {
                  throw new Error('Hanya Admin atau Koordinator Ekskul yang dapat mengubah master data siswa.');
                }
                await saveStudent(userProfile.uid, payload, existingId);
                await loadWorkspaceData(userProfile);
                notify(
                  existingId ? 'Data siswa berhasil diperbarui.' : 'Siswa baru berhasil ditambahkan.'
                );
              }}
              onImportBatch={async (rows) => {
                if (!canManageMasterStudents(effectiveUser)) {
                  throw new Error('Hanya Admin atau Koordinator Ekskul yang dapat mengimpor data siswa.');
                }
                const count = await importStudentsBatch(userProfile.uid, rows);
                await loadWorkspaceData(userProfile);
                notify(`${count} data siswa berhasil diimpor.`);
                return count;
              }}
              onDelete={async (studentId) => {
                if (!canManageMasterStudents(effectiveUser)) {
                  throw new Error('Hanya Admin atau Koordinator Ekskul yang dapat menghapus data siswa.');
                }
                await removeStudent(studentId);
                await loadWorkspaceData(userProfile);
                notify('Data siswa berhasil dihapus.');
              }}
              onDeleteBatch={async (studentIds) => {
                if (!canManageMasterStudents(effectiveUser)) {
                  throw new Error('Hanya Admin atau Koordinator Ekskul yang dapat menghapus data siswa.');
                }
                const count = await removeStudentsBatch(studentIds);
                await loadWorkspaceData(userProfile);
                notify(`${count} data siswa berhasil dihapus.`);
                return count;
              }}
              onNotify={notify}
            />
          )}

          {activeTab === 'attendance' && canAccessTab(effectiveUser.role, 'attendance') && (
            <AttendanceView
              user={effectiveUser}
              activePeriod={activePeriod}
              extracurriculars={extracurriculars}
              onRefreshEnrollments={handleRefreshEnrollments}
              onNotify={notify}
            />
          )}

          {activeTab === 'grading' && canAccessTab(effectiveUser.role, 'grading') && (
            <GradingView
              user={effectiveUser}
              periods={periods}
              activePeriod={activePeriod}
              extracurriculars={extracurriculars}
              students={students}
              allEnrollments={effectiveEnrollments}
              onRefreshEnrollments={handleRefreshEnrollments}
              onNotify={notify}
            />
          )}

          {activeTab === 'reports' && canAccessTab(effectiveUser.role, 'reports') && (
            <ReportsView
              user={effectiveUser}
              schoolSetting={schoolSetting}
              signatureStampSetting={signatureStampSetting}
              periods={periods}
              activePeriod={activePeriod}
              extracurriculars={extracurriculars}
              enrollments={effectiveEnrollments}
              subjects={subjects}
              teacherAssignments={teacherAssignments}
              students={students}
              classes={classes}
              staffUsers={staffUsers}
              activeSubTab={reportsSubTab}
              onSubTabChange={setReportsSubTab}
              onNavigate={handleSelectTab}
              isDark={isDark}
              onNotify={notify}
            />
          )}

          {activeTab === 'signature_stamp' &&
            canAccessTab(effectiveUser.role, 'signature_stamp') && (
              <SignatureStampView
                user={effectiveUser}
                schoolSetting={schoolSetting}
                signatureStampSetting={signatureStampSetting}
                activePeriod={activePeriod}
                staffUsers={staffUsers}
                onRefreshSignatureSetting={handleRefreshSignatureSetting}
                onNavigate={handleSelectTab}
                onNotify={notify}
              />
            )}

          {(activeTab === 'student_portal' ||
            (effectiveUser.role === 'siswa' && activeTab !== 'user_guide')) &&
            canAccessTab(effectiveUser.role, 'student_portal') && (
              <StudentPortalView
                user={effectiveUser}
                schoolSetting={schoolSetting}
                signatureStampSetting={signatureStampSetting}
                activePeriod={activePeriod}
                linkedStudent={previewTargetStudent}
                enrollments={
                  isAdminRole(effectiveUser.role) && students[0]
                    ? effectiveEnrollments.filter((e) => e.studentId === students[0].id)
                    : effectiveEnrollments
                }
                extracurriculars={extracurriculars}
                kokurikulerProjects={kokurikulerProjects}
                kokurikulerAssessments={
                  isAdminRole(effectiveUser.role) && students[0]
                    ? effectiveKokurikulerAssessments.filter((a) => a.studentId === students[0].id)
                    : effectiveKokurikulerAssessments
                }
                staffUsers={staffUsers}
              />
            )}

          {activeTab === 'settings' && canAccessTab(effectiveUser.role, 'settings') && (
            <SettingsView
              user={effectiveUser}
              schoolSetting={schoolSetting}
              periods={periods}
              activePeriod={activePeriod}
              students={students}
              onRefreshCore={handleRefreshCore}
              onPreviewUser={
                canPreviewRoles
                  ? (target) =>
                      handleStartPreview({
                        mode: 'user',
                        role: target.role,
                        targetUser: target,
                        previewStudentId:
                          target.role === 'siswa'
                            ? target.studentId || students[0]?.id || ''
                            : undefined,
                      })
                  : undefined
              }
              onNotify={notify}
            />
          )}

          {activeTab === 'reset_data' &&
            canAccessTab(effectiveUser.role, 'reset_data') &&
            canResetTrialData(userProfile) &&
            canResetTrialData(effectiveUser) && (
              <ResetTrialDataView
                user={effectiveUser}
                isSeeded={Boolean(schoolSetting?.seeded)}
                dataCounts={{
                  students: students.length,
                  extracurriculars: extracurriculars.length,
                  enrollments: enrollments.length,
                  kokurikulerProjects: kokurikulerProjects.length,
                  kokurikulerAssessments: kokurikulerAssessments.length,
                  classes: classes.length,
                  subjects: subjects.length,
                  teacherAssignments: teacherAssignments.length,
                }}
                onResetTrialData={async (scope: AdminResetScope) => {
                  const summary = await resetTrialDataBySuperAdmin(userProfile, scope);
                  await loadWorkspaceData(userProfile);
                  notify(
                    scope === 'all'
                      ? `Reset data uji coba selesai: ${summary.totalDeleted} dokumen dihapus.`
                      : `Reset nilai & presensi uji coba selesai: ${summary.totalDeleted} dokumen dihapus.`
                  );
                  return summary;
                }}
              />
            )}

          {activeTab === 'user_guide' && canAccessTab(effectiveUser.role, 'user_guide') && (
            <UserGuideView
              user={effectiveUser}
              schoolSetting={schoolSetting}
              activePeriod={activePeriod}
              onNavigate={handleSelectTab}
              onNotify={notify}
            />
          )}
        </Suspense>
      )}

      {toast && (
        <div
          role="status"
          className="no-print fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-[10px] bg-[#2F2B3D] text-white dark:bg-[#7367F0] dark:text-white text-sm font-semibold shadow-lg max-w-sm border border-[#7367F0]/35"
        >
          {toast}
        </div>
      )}
    </Layout>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppShell />
    </ErrorBoundary>
  );
}
