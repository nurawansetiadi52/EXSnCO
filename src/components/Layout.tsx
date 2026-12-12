import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  Bell,
  BookOpen,
  BookOpenCheck,
  CalendarCheck2,
  ChevronDown,
  Circle,
  CircleDot,
  ClipboardList,
  Eye,
  FileSpreadsheet,
  Globe,
  HelpCircle,
  LayoutDashboard,
  LogOut,
  Mail,
  MapPin,
  Menu,
  Moon,
  Phone,
  Printer,
  RotateCcw,
  Search,
  Settings,
  ShieldCheck,
  Stamp,
  Sun,
  Target,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import {
  AcademicPeriod,
  ActiveTab,
  Extracurricular,
  KokurikulerProject,
  KokurikulerSubTab,
  ReportsSubTab,
  RolePreviewConfig,
  Student,
  UserProfile,
  UserRole,
} from '../types/domain';
import {
  canAccessResetTrialData,
  canAccessSettingsAccessTab,
  canAccessTab,
  canWriteEkskulGrading,
  canWriteKokurikuler,
  getRoleDisplayLabel,
  isPembinaOfEkskul,
} from '../utils/rbac';
import { FONT_SCALE_OPTIONS, type FontScaleMode } from '../utils/fontScale';
import { SchoolLogo } from './SchoolLogo';

export interface SchoolHeaderInfo {
  schoolName: string;
  npsn: string;
  principalName: string;
  address: string;
  phone: string;
  email: string;
  website: string;
}

interface LayoutProps {
  user: UserProfile;
  actorRole?: UserRole;
  activeTab: ActiveTab;
  kokurikulerSubTab?: KokurikulerSubTab;
  reportsSubTab?: ReportsSubTab;
  onSelectTab: (
    tab: ActiveTab,
    kokurikulerSubTab?: KokurikulerSubTab,
    reportsSubTab?: ReportsSubTab
  ) => void;
  activePeriod: AcademicPeriod;
  schoolHeader: SchoolHeaderInfo;
  pendingGradingCount: number;
  pendingKokurikulerCount?: number;
  finalizedReportsCount?: number;
  extracurriculars?: Extracurricular[];
  students?: Student[];
  kokurikulerProjects?: KokurikulerProject[];
  canPreviewRoles?: boolean;
  previewConfig?: RolePreviewConfig | null;
  staffUsers?: UserProfile[];
  onStartPreview?: (config: RolePreviewConfig) => void;
  onStopPreview?: () => void;
  isDark: boolean;
  onToggleDark: () => void;
  fontScale: FontScaleMode;
  onChangeFontScale: (scale: FontScaleMode) => void;
  onSignOut: () => void;
  children: React.ReactNode;
}

type NavKey =
  | 'dashboard'
  | 'students'
  | 'student_portal'
  | 'extracurriculars'
  | 'pembina_schedule'
  | 'attendance'
  | 'grading'
  | 'reports_ekskul'
  | 'reports_kpi'
  | 'kokurikuler_projects'
  | 'kokurikuler_grading'
  | 'kokurikuler_reports'
  | 'kokurikuler_kpi'
  | 'settings_school'
  | 'settings_access'
  | 'signature_stamp'
  | 'reset_data'
  | 'user_guide';

interface SearchResultItem {
  id: string;
  title: string;
  subtitle: string;
  category: 'Siswa' | 'Management Ekskul' | 'Management Kokurikuler' | 'Halaman';
  tab: ActiveTab;
  navKey: NavKey;
  subTab?: KokurikulerSubTab;
  reportsSubTab?: ReportsSubTab;
}

const TAB_TO_DEFAULT_KEY: Record<ActiveTab, NavKey> = {
  dashboard: 'dashboard',
  academic: 'kokurikuler_grading',
  extracurriculars: 'extracurriculars',
  students: 'students',
  attendance: 'attendance',
  grading: 'grading',
  reports: 'reports_ekskul',
  signature_stamp: 'signature_stamp',
  student_portal: 'student_portal',
  settings: 'settings_school',
  reset_data: 'reset_data',
  user_guide: 'user_guide',
};

function getRoleLabel(role: UserProfile['role']): string {
  return getRoleDisplayLabel(role);
}

const PREVIEW_ROLE_OPTIONS: Array<{
  role: UserRole;
  label: string;
  summary: string;
}> = [
  {
    role: 'super_admin',
    label: 'Super Admin',
    summary: 'Otoritas tertinggi sistem & akses eksklusif Reset Data Uji Coba',
  },
  {
    role: 'admin',
    label: 'Admin Sekolah',
    summary: 'Akses penuh manajemen sekolah, periode & hak akses (tanpa Reset Data Uji Coba)',
  },
  {
    role: 'extracurricular_division',
    label: 'Extracurricular Division',
    summary: 'Koordinator Ekstrakurikuler & penandatangan rekap ekskul',
  },
  {
    role: 'national_curriculum_manager',
    label: 'National Curriculum Manager',
    summary: 'Supervisor laporan rekap & peninjau capaian kokurikuler',
  },
  {
    role: 'pembina',
    label: 'Guru / Pembina Ekskul',
    summary: 'Kelola presensi, nilai ekskul binaan & kokurikuler',
  },
  {
    role: 'wali_kelas',
    label: 'Wali Kelas',
    summary: 'Penilaian kokurikuler siswa & pantau rekap rapor',
  },
  {
    role: 'siswa',
    label: 'Siswa / Orang Tua',
    summary: 'Portal baca saja rapor ekstrakurikuler & kokurikuler',
  },
];

export const Layout: React.FC<LayoutProps> = ({
  user,
  actorRole = user.role,
  activeTab,
  kokurikulerSubTab = 'grading',
  reportsSubTab = 'recap',
  onSelectTab,
  activePeriod,
  schoolHeader,
  pendingGradingCount,
  pendingKokurikulerCount = 0,
  finalizedReportsCount = 0,
  extracurriculars = [],
  students = [],
  kokurikulerProjects = [],
  canPreviewRoles = false,
  previewConfig = null,
  staffUsers = [],
  onStartPreview,
  onStopPreview,
  isDark,
  onToggleDark,
  fontScale,
  onChangeFontScale,
  onSignOut,
  children,
}) => {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [activeNavKey, setActiveNavKey] = useState<NavKey>(TAB_TO_DEFAULT_KEY[activeTab]);

  const [clubsSubmenuOpen, setClubsSubmenuOpen] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [previewMenuOpen, setPreviewMenuOpen] = useState(false);
  const [previewTab, setPreviewTab] = useState<'role' | 'user'>('role');
  const [previewUserSearch, setPreviewUserSearch] = useState('');

  const [guideModalOpen, setGuideModalOpen] = useState(false);
  const [helpModalOpen, setHelpModalOpen] = useState(false);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const searchContainerRef = useRef<HTMLDivElement>(null);
  const notifDropdownRef = useRef<HTMLDivElement>(null);
  const profileDropdownRef = useRef<HTMLDivElement>(null);
  const previewDropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (activeTab === 'academic') {
      const targetKey: NavKey =
        kokurikulerSubTab === 'projects'
          ? 'kokurikuler_projects'
          : kokurikulerSubTab === 'reports'
          ? 'kokurikuler_reports'
          : kokurikulerSubTab === 'kpi'
          ? 'kokurikuler_kpi'
          : 'kokurikuler_grading';
      setActiveNavKey(targetKey);
      return;
    }

    if (activeTab === 'reports') {
      setActiveNavKey(reportsSubTab === 'kpi' ? 'reports_kpi' : 'reports_ekskul');
      return;
    }

    const expectedTab =
      activeNavKey === 'pembina_schedule'
        ? 'extracurriculars'
        : activeNavKey === 'reports_ekskul' || activeNavKey === 'reports_kpi'
        ? 'reports'
        : activeNavKey === 'settings_school' || activeNavKey === 'settings_access'
        ? 'settings'
        : activeNavKey === 'kokurikuler_projects' ||
          activeNavKey === 'kokurikuler_grading' ||
          activeNavKey === 'kokurikuler_reports' ||
          activeNavKey === 'kokurikuler_kpi'
        ? 'academic'
        : activeNavKey;
    if (expectedTab !== activeTab) {
      setActiveNavKey(TAB_TO_DEFAULT_KEY[activeTab]);
    }
  }, [activeTab, kokurikulerSubTab, reportsSubTab, activeNavKey]);

  // Ctrl+K / Cmd+K quick search shortcut (Vuexy Navbar signature)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
        setSearchOpen(true);
      } else if (e.key === 'Escape') {
        setSearchOpen(false);
        setNotifOpen(false);
        setProfileMenuOpen(false);
        setPreviewMenuOpen(false);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);

  const navigateTo = (
    tab: ActiveTab,
    navKey?: NavKey,
    subTab?: KokurikulerSubTab,
    nextReportsSubTab?: ReportsSubTab
  ) => {
    setActiveNavKey(navKey || TAB_TO_DEFAULT_KEY[tab]);
    onSelectTab(tab, subTab, nextReportsSubTab);
    setMobileOpen(false);
    setProfileMenuOpen(false);
    setNotifOpen(false);
    setSearchOpen(false);
    setPreviewMenuOpen(false);
  };

  const filteredPreviewUsers = useMemo(() => {
    const baseUsers =
      actorRole === 'super_admin'
        ? staffUsers
        : staffUsers.filter((u) => u.role !== 'super_admin');
    const q = previewUserSearch.trim().toLowerCase();
    if (!q) return baseUsers;
    return baseUsers.filter(
      (u) =>
        u.displayName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        getRoleLabel(u.role).toLowerCase().includes(q)
    );
  }, [staffUsers, previewUserSearch, actorRole]);

  const availablePreviewRoleOptions = useMemo(() => {
    if (actorRole === 'super_admin') return PREVIEW_ROLE_OPTIONS;
    return PREVIEW_ROLE_OPTIONS.filter((opt) => opt.role !== 'super_admin');
  }, [actorRole]);

  const isStaff = user.role !== 'siswa';
  const canGrade = canWriteEkskulGrading(user);
  const canGradeKokurikuler = canWriteKokurikuler(user);
  const canViewPortal = canAccessTab(user.role, 'student_portal') && isStaff;
  const canViewSettings = canAccessTab(user.role, 'settings');
  const canViewSignatureStamp = canAccessTab(user.role, 'signature_stamp');
  const canViewSettingsAccess = canAccessSettingsAccessTab(user.role);
  const canAccessResetMenu = canAccessResetTrialData(user.role);

  useEffect(() => {
    const handleOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (profileDropdownRef.current && !profileDropdownRef.current.contains(target)) {
        setProfileMenuOpen(false);
      }
      if (notifDropdownRef.current && !notifDropdownRef.current.contains(target)) {
        setNotifOpen(false);
      }
      if (searchContainerRef.current && !searchContainerRef.current.contains(target)) {
        setSearchOpen(false);
      }
      if (previewDropdownRef.current && !previewDropdownRef.current.contains(target)) {
        setPreviewMenuOpen(false);
      }
    };

    document.addEventListener('mousedown', handleOutside);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
    };
  }, []);

  const totalNotifCount =
    (canGrade ? pendingGradingCount : 0) +
    (canGradeKokurikuler ? pendingKokurikulerCount : 0);

  const quickSearchResults = useMemo<SearchResultItem[]>(() => {
    const q = searchQuery.trim().toLowerCase();
    const results: SearchResultItem[] = [];

    const pageItems: SearchResultItem[] = isStaff
      ? [
          {
            id: 'page_dashboard',
            title: 'Dashboard SIP-EXSnCO',
            subtitle: 'Klasifikasi Management Ekstrakurikuler & Management Kokurikuler',
            category: 'Halaman',
            tab: 'dashboard',
            navKey: 'dashboard',
          },
          ...(canGrade
            ? [
                {
                  id: 'page_grading',
                  title: 'Input Nilai Ekstrakurikuler',
                  subtitle: 'Management Ekstrakurikuler · Nilai indikator & deskripsi',
                  category: 'Management Ekskul' as const,
                  tab: 'grading' as ActiveTab,
                  navKey: 'grading' as NavKey,
                },
                {
                  id: 'page_attendance',
                  title: 'Presensi Latihan Ekstrakurikuler',
                  subtitle: 'Management Ekstrakurikuler · Kehadiran H/S/I/A',
                  category: 'Management Ekskul' as const,
                  tab: 'attendance' as ActiveTab,
                  navKey: 'attendance' as NavKey,
                },
              ]
            : []),
          {
            id: 'page_extracurriculars',
            title: 'Daftar Ekstrakurikuler & Pembina',
            subtitle: 'Management Ekstrakurikuler · Unit ekskul, jadwal & pembina',
            category: 'Management Ekskul',
            tab: 'extracurriculars',
            navKey: 'extracurriculars',
          },
          {
            id: 'page_reports',
            title: 'Rekap & Rapor Ekstrakurikuler',
            subtitle: 'Management Ekstrakurikuler · Cetak PDF & ekspor Excel',
            category: 'Management Ekskul',
            tab: 'reports',
            navKey: 'reports_ekskul',
            reportsSubTab: 'recap',
          },
          {
            id: 'page_reports_kpi',
            title: 'Laporan KPI Ekstrakurikuler',
            subtitle: 'Management Ekstrakurikuler · Evaluasi KPI peran & unit ekskul',
            category: 'Management Ekskul',
            tab: 'reports',
            navKey: 'reports_kpi',
            reportsSubTab: 'kpi',
          },
          {
            id: 'page_kokurikuler_projects',
            title: 'Kegiatan & Target Capaian Kokurikuler',
            subtitle: 'Management Kokurikuler · Tema, fase & dimensi profil lulusan',
            category: 'Management Kokurikuler',
            tab: 'academic',
            navKey: 'kokurikuler_projects',
            subTab: 'projects',
          },
          ...(canGradeKokurikuler
            ? [
                {
                  id: 'page_kokurikuler_grading',
                  title: 'Input Nilai Kokurikuler',
                  subtitle: 'Management Kokurikuler · Capaian BB/MB/BSH/SB & catatan proses',
                  category: 'Management Kokurikuler' as const,
                  tab: 'academic' as ActiveTab,
                  navKey: 'kokurikuler_grading' as NavKey,
                  subTab: 'grading' as KokurikulerSubTab,
                },
              ]
            : []),
          {
            id: 'page_kokurikuler_reports',
            title: 'Rekap & Rapor Kokurikuler',
            subtitle: 'Management Kokurikuler · Cetak rapor & ekspor Excel',
            category: 'Management Kokurikuler',
            tab: 'academic',
            navKey: 'kokurikuler_reports',
            subTab: 'reports',
          },
          {
            id: 'page_kokurikuler_kpi',
            title: 'Laporan KPI Kokurikuler',
            subtitle: 'Management Kokurikuler · Evaluasi KPI projek & capaian e-Rapor',
            category: 'Management Kokurikuler',
            tab: 'academic',
            navKey: 'kokurikuler_kpi',
            subTab: 'kpi',
          },
          {
            id: 'page_students',
            title: 'Data Peserta Didik',
            subtitle: 'Master siswa aktif per kelas',
            category: 'Halaman',
            tab: 'students',
            navKey: 'students',
          },
          ...(canViewSettings
            ? [
                {
                  id: 'page_settings',
                  title: canViewSettingsAccess
                    ? 'Pengaturan Sekolah & Hak Akses'
                    : 'Pengaturan Sekolah (Baca Saja)',
                  subtitle: canViewSettingsAccess
                    ? 'Identitas sekolah, tahun ajaran & peran pengguna'
                    : 'Identitas sekolah & tahun ajaran aktif',
                  category: 'Halaman' as const,
                  tab: 'settings' as ActiveTab,
                  navKey: 'settings_school' as NavKey,
                },
              ]
            : []),
          ...(canViewSignatureStamp
            ? [
                {
                  id: 'page_signature_stamp',
                  title: 'TTD & Cap Sekolah',
                  subtitle: 'Mode digital/manual, tanda tangan kepala sekolah, manager & stempel',
                  category: 'Halaman' as const,
                  tab: 'signature_stamp' as ActiveTab,
                  navKey: 'signature_stamp' as NavKey,
                },
              ]
            : []),
          ...(canAccessResetMenu
            ? [
                {
                  id: 'page_reset_data',
                  title: 'Reset Data Uji Coba',
                  subtitle: 'Khusus Super Admin · Bersihkan data simulasi & uji coba',
                  category: 'Halaman' as const,
                  tab: 'reset_data' as ActiveTab,
                  navKey: 'reset_data' as NavKey,
                },
              ]
            : []),
          {
            id: 'page_user_guide',
            title: 'Petunjuk Penggunaan Aplikasi',
            subtitle: 'Panduan interaktif step-by-step sesuai role Anda',
            category: 'Halaman',
            tab: 'user_guide',
            navKey: 'user_guide',
          },
        ]
      : [
          {
            id: 'page_portal',
            title: 'Portal Siswa & Orang Tua',
            subtitle: 'Lihat nilai ekstrakurikuler & kokurikuler',
            category: 'Halaman',
            tab: 'student_portal',
            navKey: 'student_portal',
          },
          {
            id: 'page_siswa_user_guide',
            title: 'Petunjuk Penggunaan Aplikasi',
            subtitle: 'Panduan langkah demi langkah untuk Siswa & Orang Tua',
            category: 'Halaman',
            tab: 'user_guide',
            navKey: 'user_guide',
          },
        ];

    if (!q) {
      return pageItems.slice(0, 6);
    }

    for (const page of pageItems) {
      if (`${page.title} ${page.subtitle}`.toLowerCase().includes(q)) {
        results.push(page);
      }
    }

    if (isStaff) {
      for (const ek of extracurriculars) {
        if (`${ek.name} ${ek.category} ${ek.pembinaName}`.toLowerCase().includes(q)) {
          const canGradeThisEk = canGrade && isPembinaOfEkskul(user, ek);
          results.push({
            id: `ek_${ek.id}`,
            title: ek.name,
            subtitle: `${ek.category} · Pembina: ${ek.pembinaName}`,
            category: 'Management Ekskul',
            tab: canGradeThisEk ? 'grading' : 'extracurriculars',
            navKey: canGradeThisEk ? 'grading' : 'extracurriculars',
          });
        }
        if (results.length >= 10) break;
      }

      for (const st of students) {
        if (`${st.fullName} ${st.nis} ${st.className}`.toLowerCase().includes(q)) {
          results.push({
            id: `st_${st.id}`,
            title: st.fullName,
            subtitle: `NIS ${st.nis} · Kelas ${st.className}`,
            category: 'Siswa',
            tab: 'students',
            navKey: 'students',
          });
        }
        if (results.length >= 12) break;
      }

      for (const proj of kokurikulerProjects) {
        if (`${proj.title} ${proj.theme} ${proj.phase}`.toLowerCase().includes(q)) {
          results.push({
            id: `kok_${proj.id}`,
            title: proj.title,
            subtitle: `${proj.phase} · ${proj.theme}`,
            category: 'Management Kokurikuler',
            tab: 'academic',
            navKey: canGradeKokurikuler ? 'kokurikuler_grading' : 'kokurikuler_projects',
            subTab: canGradeKokurikuler ? 'grading' : 'projects',
          });
        }
        if (results.length >= 14) break;
      }
    }

    return results.slice(0, 10);
  }, [
    searchQuery,
    isStaff,
    user,
    canGrade,
    canGradeKokurikuler,
    canViewSettings,
    canViewSignatureStamp,
    canViewSettingsAccess,
    canAccessResetMenu,
    extracurriculars,
    students,
    kokurikulerProjects,
  ]);

  const initials = (user.displayName || 'PG')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('');

  const currentPageTitle =
    activeTab === 'students'
      ? 'Data Peserta Didik'
      : activeTab === 'extracurriculars'
      ? 'Daftar Ekstrakurikuler & Pembina'
      : activeTab === 'attendance'
      ? 'Presensi Latihan Ekstrakurikuler'
      : activeTab === 'grading'
      ? 'Input Nilai Ekstrakurikuler'
      : activeTab === 'reports'
      ? reportsSubTab === 'kpi'
        ? 'Laporan KPI Ekstrakurikuler'
        : 'Rekap & Rapor Ekstrakurikuler'
      : activeTab === 'academic'
      ? kokurikulerSubTab === 'projects'
        ? 'Kegiatan & Target Capaian Kokurikuler'
        : kokurikulerSubTab === 'reports'
        ? 'Rekap & Rapor Kokurikuler'
        : kokurikulerSubTab === 'kpi'
        ? 'Laporan KPI Kokurikuler'
        : 'Input Nilai Kokurikuler'
      : activeTab === 'student_portal'
      ? 'Portal Siswa & Orang Tua'
      : activeTab === 'signature_stamp'
      ? 'TTD & Cap Sekolah'
      : activeTab === 'reset_data'
      ? 'Reset Data Uji Coba'
      : activeTab === 'user_guide'
      ? 'Petunjuk Penggunaan Aplikasi'
      : 'Pengaturan Sekolah & Hak Akses';

  const menuItemClass = (isActive: boolean, isCompact: boolean) =>
    `group relative w-full flex items-center justify-between gap-2.5 px-3 py-2 rounded-[8px] text-[14px] transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
      isActive
        ? 'vuexy-nav-active font-semibold'
        : 'text-[#444050] dark:text-[#CFCBE4] hover:bg-[#F3F2F7] dark:hover:bg-[#373B53] hover:text-[#2F2B3D] dark:hover:text-white font-medium'
    } ${isCompact ? 'justify-center px-2' : ''}`;

  const renderSectionHeading = (title: string, isCompact: boolean) => {
    if (isCompact) {
      return <div className="my-2.5 mx-2 border-t border-[#E6E6EC] dark:border-[#434968]" />;
    }
    return (
      <div className="px-3 pt-4 pb-1.5 flex items-center">
        <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#8E8A99] dark:text-[#7E829D]">
          {title}
        </span>
      </div>
    );
  };

  const renderSidebarContent = (isMobile: boolean) => {
    const isCompact = collapsed && !isMobile;
    const isClubsActive = activeNavKey === 'extracurriculars';

    return (
      <div className="flex flex-col h-full bg-white dark:bg-[#2F3349] text-[#444050] dark:text-[#CFCBE4] border-r border-[#E6E6EC] dark:border-[#434968] shadow-[0_0_15px_rgba(47,43,61,0.06)] dark:shadow-[0_0_18px_rgba(12,14,24,0.35)] transition-colors duration-200">
        {/* Vuexy Brand Header + Pin Toggle */}
        <div className="h-[64px] flex items-center justify-between px-4 border-b border-[#E6E6EC] dark:border-[#434968] shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <SchoolLogo size="sm" />
            {!isCompact && (
              <div className="min-w-0">
                <span className="font-display font-bold text-[17px] tracking-tight text-[#2F2B3D] dark:text-[#E1DEF5] whitespace-nowrap block truncate leading-tight">
                  SIP-EXSnCO
                </span>
                <span className="text-[11px] font-medium text-[#6D6B77] dark:text-[#9699B5] block truncate leading-tight tabular-nums">
                  {activePeriod.name}
                </span>
              </div>
            )}
          </div>

          {isMobile ? (
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label="Tutup menu navigasi"
              className="p-1.5 rounded-lg text-[#6D6B77] dark:text-[#9699B5] hover:bg-[#F3F2F7] dark:hover:bg-[#373B53] lg:hidden cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setCollapsed((prev) => !prev)}
              aria-label={collapsed ? 'Perluas sidebar' : 'Perkecil sidebar'}
              title={collapsed ? 'Perluas Sidebar' : 'Perkecil Sidebar'}
              className="hidden lg:flex items-center justify-center w-7 h-7 rounded-full text-[#7367F0] dark:text-[#8F85F3] hover:bg-[#7367F0]/12 transition-colors cursor-pointer shrink-0"
            >
              {collapsed ? (
                <Circle className="w-4 h-4" />
              ) : (
                <CircleDot className="w-4 h-4" />
              )}
            </button>
          )}
        </div>

        {/* Vuexy Vertical Navigation */}
        <nav className="flex-1 overflow-y-auto px-3 py-2.5 space-y-1">
          {isStaff ? (
            <>
              {!isCompact && (
                <div className="px-3 pt-1.5 pb-1">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#8E8A99] dark:text-[#7E829D]">
                    Utama
                  </span>
                </div>
              )}

              <button
                type="button"
                onClick={() => navigateTo('dashboard', 'dashboard')}
                title={isCompact ? 'Dashboard' : undefined}
                className={menuItemClass(activeNavKey === 'dashboard', isCompact)}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <LayoutDashboard className="w-[18px] h-[18px] shrink-0" />
                  {!isCompact && <span className="truncate">Dashboard</span>}
                </span>
              </button>

              <button
                type="button"
                onClick={() => navigateTo('students', 'students')}
                title={isCompact ? 'Data Peserta Didik' : undefined}
                className={menuItemClass(activeNavKey === 'students', isCompact)}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Users className="w-[18px] h-[18px] shrink-0" />
                  {!isCompact && <span className="truncate">Data Peserta Didik</span>}
                </span>
              </button>

              {canViewPortal && (
                <button
                  type="button"
                  onClick={() => navigateTo('student_portal', 'student_portal')}
                  title={isCompact ? 'Portal Siswa & Ortu' : undefined}
                  className={menuItemClass(activeNavKey === 'student_portal', isCompact)}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <UserCheck className="w-[18px] h-[18px] shrink-0" />
                    {!isCompact && <span className="truncate">Portal Siswa &amp; Ortu</span>}
                  </span>
                </button>
              )}

              {renderSectionHeading('Management Ekstrakurikuler', isCompact)}

              <div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => navigateTo('extracurriculars', 'extracurriculars')}
                    title={isCompact ? 'Daftar Ekskul' : undefined}
                    className={menuItemClass(isClubsActive, isCompact)}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Award className="w-[18px] h-[18px] shrink-0" />
                      {!isCompact && <span className="truncate">Daftar Ekskul</span>}
                    </span>
                    {!isCompact && extracurriculars.length > 0 && (
                      <span
                        onClick={(e) => {
                          e.stopPropagation();
                          setClubsSubmenuOpen((prev) => !prev);
                        }}
                        role="button"
                        tabIndex={0}
                        aria-label="Buka submenu daftar ekskul"
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            e.stopPropagation();
                            setClubsSubmenuOpen((prev) => !prev);
                          }
                        }}
                        className={`p-0.5 rounded transition-transform ${
                          isClubsActive
                            ? 'hover:bg-white/20'
                            : 'hover:bg-[#7367F0]/15 dark:hover:bg-[#7367F0]/25'
                        }`}
                      >
                        <ChevronDown
                          className={`w-4 h-4 transition-transform duration-150 ${
                            clubsSubmenuOpen ? 'rotate-0' : '-rotate-90'
                          }`}
                        />
                      </span>
                    )}
                  </button>
                </div>

                {!isCompact && clubsSubmenuOpen && extracurriculars.length > 0 && (
                  <div className="mt-1 ml-3 pl-2.5 space-y-0.5 max-h-48 overflow-y-auto">
                    {extracurriculars.slice(0, 8).map((ek) => {
                      const canGradeEk = canGrade && isPembinaOfEkskul(user, ek);
                      return (
                        <button
                          key={ek.id}
                          type="button"
                          onClick={() =>
                            navigateTo(
                              canGradeEk ? 'grading' : 'extracurriculars',
                              canGradeEk ? 'grading' : 'extracurriculars'
                            )
                          }
                          className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-[8px] text-[13px] font-medium text-[#444050] dark:text-[#CFCBE4] hover:bg-[#F3F2F7] dark:hover:bg-[#373B53] hover:text-[#7367F0] dark:hover:text-[#9E95F5] transition-colors cursor-pointer text-left"
                        >
                          <Circle className="w-2.5 h-2.5 shrink-0 opacity-70" />
                          <span className="truncate">{ek.name}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => navigateTo('extracurriculars', 'pembina_schedule')}
                title={isCompact ? 'Pembina & Jadwal' : undefined}
                className={menuItemClass(activeNavKey === 'pembina_schedule', isCompact)}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <CalendarCheck2 className="w-[18px] h-[18px] shrink-0" />
                  {!isCompact && <span className="truncate">Pembina &amp; Jadwal</span>}
                </span>
              </button>

              {canGrade && (
                <button
                  type="button"
                  onClick={() => navigateTo('attendance', 'attendance')}
                  title={isCompact ? 'Presensi Latihan' : undefined}
                  className={menuItemClass(activeNavKey === 'attendance', isCompact)}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <UserCheck className="w-[18px] h-[18px] shrink-0" />
                    {!isCompact && <span className="truncate">Presensi Latihan</span>}
                  </span>
                </button>
              )}

              {canGrade && (
                <button
                  type="button"
                  onClick={() => navigateTo('grading', 'grading')}
                  title={isCompact ? 'Input Nilai Ekskul' : undefined}
                  className={menuItemClass(activeNavKey === 'grading', isCompact)}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <ClipboardList className="w-[18px] h-[18px] shrink-0" />
                    {!isCompact && <span className="truncate">Input Nilai Ekskul</span>}
                  </span>
                  {pendingGradingCount > 0 && !isCompact && (
                    <span
                      title={`${pendingGradingCount} penilaian ekskul belum difinalisasi`}
                      className={`px-2 py-0.5 rounded-full text-[11px] tabular-nums font-bold leading-none shrink-0 ${
                        activeNavKey === 'grading'
                          ? 'bg-white text-[#7367F0]'
                          : 'bg-[#FF4C51] text-white'
                      }`}
                    >
                      {pendingGradingCount}
                    </span>
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={() => navigateTo('reports', 'reports_ekskul', undefined, 'recap')}
                title={isCompact ? 'Rekap & Rapor Ekskul' : undefined}
                className={menuItemClass(activeNavKey === 'reports_ekskul', isCompact)}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Printer className="w-[18px] h-[18px] shrink-0" />
                  {!isCompact && <span className="truncate">Rekap &amp; Rapor Ekskul</span>}
                </span>
              </button>

              <button
                type="button"
                onClick={() => navigateTo('reports', 'reports_kpi', undefined, 'kpi')}
                title={isCompact ? 'Laporan KPI Ekstrakurikuler' : undefined}
                className={menuItemClass(activeNavKey === 'reports_kpi', isCompact)}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Target className="w-[18px] h-[18px] shrink-0" />
                  {!isCompact && <span className="truncate">Laporan KPI Ekskul</span>}
                </span>
              </button>

              {renderSectionHeading('Management Kokurikuler', isCompact)}

              <button
                type="button"
                onClick={() => navigateTo('academic', 'kokurikuler_projects', 'projects')}
                title={isCompact ? 'Kegiatan & Target Capaian' : undefined}
                className={menuItemClass(activeNavKey === 'kokurikuler_projects', isCompact)}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <BookOpenCheck className="w-[18px] h-[18px] shrink-0" />
                  {!isCompact && <span className="truncate">Kegiatan &amp; Target Capaian</span>}
                </span>
              </button>

              {canGradeKokurikuler && (
                <button
                  type="button"
                  onClick={() => navigateTo('academic', 'kokurikuler_grading', 'grading')}
                  title={isCompact ? 'Input Nilai Kokurikuler' : undefined}
                  className={menuItemClass(activeNavKey === 'kokurikuler_grading', isCompact)}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <ClipboardList className="w-[18px] h-[18px] shrink-0" />
                    {!isCompact && <span className="truncate">Input Nilai Kokurikuler</span>}
                  </span>
                  {pendingKokurikulerCount > 0 && !isCompact && (
                    <span
                      title={`${pendingKokurikulerCount} penilaian kokurikuler belum difinalisasi`}
                      className={`px-2 py-0.5 rounded-full text-[11px] tabular-nums font-bold leading-none shrink-0 ${
                        activeNavKey === 'kokurikuler_grading'
                          ? 'bg-white text-[#7367F0]'
                          : 'bg-[#FF9F43] text-white'
                      }`}
                    >
                      {pendingKokurikulerCount}
                    </span>
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={() => navigateTo('academic', 'kokurikuler_reports', 'reports')}
                title={isCompact ? 'Rekap & Rapor Kokurikuler' : undefined}
                className={menuItemClass(activeNavKey === 'kokurikuler_reports', isCompact)}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <FileSpreadsheet className="w-[18px] h-[18px] shrink-0" />
                  {!isCompact && <span className="truncate">Rekap &amp; Rapor Kokurikuler</span>}
                </span>
              </button>

              <button
                type="button"
                onClick={() => navigateTo('academic', 'kokurikuler_kpi', 'kpi')}
                title={isCompact ? 'Laporan KPI Kokurikuler' : undefined}
                className={menuItemClass(activeNavKey === 'kokurikuler_kpi', isCompact)}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Target className="w-[18px] h-[18px] shrink-0" />
                  {!isCompact && <span className="truncate">Laporan KPI Kokurikuler</span>}
                </span>
              </button>

              {(canViewSettings || canViewSignatureStamp || canAccessResetMenu) && (
                <>
                  {renderSectionHeading('Sistem', isCompact)}

                  {canViewSettings && (
                    <button
                      type="button"
                      onClick={() => navigateTo('settings', 'settings_school')}
                      title={isCompact ? 'Pengaturan Sekolah' : undefined}
                      className={menuItemClass(activeNavKey === 'settings_school', isCompact)}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <Settings className="w-[18px] h-[18px] shrink-0" />
                        {!isCompact && <span className="truncate">Pengaturan Sekolah</span>}
                      </span>
                    </button>
                  )}

                  {canViewSignatureStamp && (
                    <button
                      type="button"
                      onClick={() => navigateTo('signature_stamp', 'signature_stamp')}
                      title={isCompact ? 'TTD & Cap Sekolah' : undefined}
                      className={menuItemClass(activeNavKey === 'signature_stamp', isCompact)}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <Stamp className="w-[18px] h-[18px] shrink-0" />
                        {!isCompact && <span className="truncate">TTD &amp; Cap Sekolah</span>}
                      </span>
                    </button>
                  )}

                  {canViewSettingsAccess && (
                    <button
                      type="button"
                      onClick={() => navigateTo('settings', 'settings_access')}
                      title={isCompact ? 'Hak Akses Pengguna' : undefined}
                      className={menuItemClass(activeNavKey === 'settings_access', isCompact)}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <ShieldCheck className="w-[18px] h-[18px] shrink-0" />
                        {!isCompact && <span className="truncate">Hak Akses Pengguna</span>}
                      </span>
                    </button>
                  )}

                  {canAccessResetMenu && (
                    <button
                      type="button"
                      onClick={() => navigateTo('reset_data', 'reset_data')}
                      title={isCompact ? 'Reset Data Uji Coba (Khusus Super Admin)' : undefined}
                      className={menuItemClass(activeNavKey === 'reset_data', isCompact)}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <RotateCcw
                          className={`w-[18px] h-[18px] shrink-0 ${
                            activeNavKey === 'reset_data'
                              ? 'text-white'
                              : 'text-[#FF4C51]'
                          }`}
                        />
                        {!isCompact && <span className="truncate">Reset Data Uji Coba</span>}
                      </span>
                    </button>
                  )}
                </>
              )}

              {renderSectionHeading('Panduan', isCompact)}

              <button
                type="button"
                onClick={() => navigateTo('user_guide', 'user_guide')}
                title={isCompact ? 'Petunjuk Penggunaan' : undefined}
                className={menuItemClass(activeNavKey === 'user_guide', isCompact)}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <BookOpen className="w-[18px] h-[18px] shrink-0" />
                  {!isCompact && <span className="truncate">Petunjuk Penggunaan</span>}
                </span>
              </button>
            </>
          ) : (
            <>
              {!isCompact && (
                <div className="px-3 pt-1.5 pb-1">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#8E8A99] dark:text-[#7E829D]">
                    Utama
                  </span>
                </div>
              )}
              <button
                type="button"
                onClick={() => navigateTo('student_portal', 'student_portal')}
                className={menuItemClass(activeNavKey === 'student_portal', isCompact)}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <UserCheck className="w-[18px] h-[18px] shrink-0" />
                  {!isCompact && <span className="truncate">Portal Siswa &amp; Ortu</span>}
                </span>
              </button>

              <button
                type="button"
                onClick={() => navigateTo('user_guide', 'user_guide')}
                title={isCompact ? 'Petunjuk Penggunaan' : undefined}
                className={menuItemClass(activeNavKey === 'user_guide', isCompact)}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <BookOpen className="w-[18px] h-[18px] shrink-0" />
                  {!isCompact && <span className="truncate">Petunjuk Penggunaan</span>}
                </span>
              </button>
            </>
          )}
        </nav>

        {/* Sidebar Footer Strip */}
        <div className="p-3 border-t border-[#E6E6EC] dark:border-[#434968] shrink-0 space-y-2">
          {!isCompact && (
            <div className="px-3 py-2 rounded-[8px] bg-[#F8F7FA] dark:bg-[#25293C] border border-[#E6E6EC] dark:border-[#434968]">
              <p className="text-sm font-semibold text-[#2F2B3D] dark:text-[#E1DEF5] truncate">
                {user.displayName}
              </p>
              <p className="text-xs font-medium text-[#6D6B77] dark:text-[#9699B5] truncate mt-0.5">
                {getRoleLabel(user.role)}
              </p>
            </div>
          )}
          <button
            type="button"
            onClick={onSignOut}
            title="Keluar dari akun"
            className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-[8px] text-sm font-semibold text-[#FF4C51] hover:bg-[#FF4C51]/10 transition-colors whitespace-nowrap cursor-pointer ${
              isCompact ? 'justify-center px-2' : ''
            }`}
          >
            <LogOut className="w-4 h-4 shrink-0" />
            {!isCompact && <span>Keluar</span>}
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-screen flex bg-[#F8F7FA] dark:bg-[#25293C] text-[#444050] dark:text-[#CFCBE4] transition-colors duration-200">
      {/* Desktop Vuexy Sidebar */}
      <aside
        className={`no-print hidden lg:flex flex-col shrink-0 transition-[width] duration-200 ${
          collapsed ? 'w-[78px]' : 'w-[260px]'
        }`}
      >
        <div className="sticky top-0 h-screen">{renderSidebarContent(false)}</div>
      </aside>

      {/* Mobile Drawer Sidebar */}
      {mobileOpen && (
        <div className="no-print fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-[#2F2B3D]/55 backdrop-blur-[1px]"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 w-[264px] max-w-[84vw] h-full shadow-2xl">
            {renderSidebarContent(true)}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Floating Frosted Glass Vuexy Navbar */}
        <header className="no-print sticky top-3.5 z-30 mx-3 sm:mx-5 lg:mx-6 mt-3.5 min-h-[60px] py-2 vuexy-glass-navbar rounded-[10px] px-3.5 sm:px-5 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 sm:gap-4">
          {/* Left: Drawer Trigger + Quick Search */}
          <div className="flex items-center gap-2.5 flex-1 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Buka menu navigasi"
              className="lg:hidden p-1.5 -ml-1 rounded-lg text-[#444050] dark:text-[#CFCBE4] hover:bg-[#F3F2F7] dark:hover:bg-[#373B53] cursor-pointer shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>

            <div className="relative flex-1 min-w-[80px] max-w-md" ref={searchContainerRef}>
              <div className="relative flex items-center">
                <Search className="w-[18px] h-[18px] text-[#6D6B77] dark:text-[#9699B5] absolute left-2 pointer-events-none" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchQuery}
                  onFocus={() => setSearchOpen(true)}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setSearchOpen(true);
                  }}
                  placeholder="Cari siswa, ekskul, atau menu..."
                  className="w-full pl-9 pr-14 py-1.5 text-sm rounded-lg bg-transparent hover:bg-[#F3F2F7]/70 dark:hover:bg-[#373B53]/70 focus:bg-[#F8F7FA] dark:focus:bg-[#25293C] border border-transparent focus:border-[#7367F0]/45 text-[#2F2B3D] dark:text-[#E1DEF5] placeholder-[#6D6B77] dark:placeholder-[#9699B5] focus:outline-none transition-colors"
                />
                {searchQuery ? (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Bersihkan pencarian"
                    className="absolute right-2 p-0.5 rounded text-[#6D6B77] hover:text-[#2F2B3D] dark:hover:text-white cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                ) : (
                  <span className="hidden md:inline-flex items-center px-1.5 py-0.5 rounded border border-[#E6E6EC] dark:border-[#434968] bg-[#F8F7FA] dark:bg-[#25293C] text-[11px] font-mono text-[#6D6B77] dark:text-[#9699B5] absolute right-2 pointer-events-none">
                    ⌘K
                  </span>
                )}
              </div>

              {searchOpen && (
                <div className="absolute left-0 right-0 mt-2.5 vuexy-card rounded-[10px] shadow-xl overflow-hidden z-50">
                  <div className="px-4 py-2.5 border-b border-[#E6E6EC] dark:border-[#434968] bg-[#F8F7FA] dark:bg-[#25293C] flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-[#6D6B77] dark:text-[#9699B5]">
                    <span>{searchQuery.trim() ? 'Hasil Pencarian' : 'Navigasi Cepat'}</span>
                    <span className="tabular-nums">{quickSearchResults.length} hasil</span>
                  </div>
                  {quickSearchResults.length === 0 ? (
                    <div className="px-4 py-6 text-center text-xs text-[#6D6B77] dark:text-[#9699B5]">
                      Tidak ada siswa, ekskul, atau menu yang cocok dengan "{searchQuery}".
                    </div>
                  ) : (
                    <div className="max-h-72 overflow-y-auto divide-y divide-[#E6E6EC] dark:divide-[#434968]">
                      {quickSearchResults.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            navigateTo(item.tab, item.navKey, item.subTab, item.reportsSubTab);
                            setSearchQuery('');
                          }}
                          className="w-full px-4 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-[#F3F2F7] dark:hover:bg-[#373B53] transition-colors cursor-pointer"
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-[#2F2B3D] dark:text-[#E1DEF5] truncate">
                              {item.title}
                            </p>
                            <p className="text-xs text-[#6D6B77] dark:text-[#9699B5] truncate">
                              {item.subtitle}
                            </p>
                          </div>
                          <span className="text-xs font-semibold text-[#7367F0] dark:text-[#9E95F5] shrink-0">
                            {item.category}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Right: Preview + Font + Theme + Notifications + User Avatar */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {canPreviewRoles && onStartPreview && (
              <div className="relative" ref={previewDropdownRef}>
                <button
                  type="button"
                  onClick={() => setPreviewMenuOpen((prev) => !prev)}
                  aria-label="Pratinjau Role atau Pengguna"
                  aria-expanded={previewMenuOpen}
                  title="Pratinjau tampilan berdasarkan role atau akun pengguna"
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    previewConfig
                      ? 'bg-[#7367F0] text-white shadow-[0_2px_6px_rgba(115,103,240,0.35)]'
                      : 'text-[#444050] dark:text-[#CFCBE4] hover:bg-[#F3F2F7] dark:hover:bg-[#373B53]'
                  }`}
                >
                  <Eye className="w-4 h-4 shrink-0" />
                  <span className="hidden sm:inline">
                    {previewConfig ? 'Pratinjau Aktif' : 'Pratinjau'}
                  </span>
                </button>

                {previewMenuOpen && (
                  <div className="absolute right-0 mt-2.5 w-[320px] sm:w-[360px] vuexy-card rounded-[10px] shadow-xl overflow-hidden z-50">
                    <div className="px-4 py-3 border-b border-[#E6E6EC] dark:border-[#434968] flex items-center justify-between gap-2">
                      <div>
                        <p className="font-display font-semibold text-sm text-[#2F2B3D] dark:text-[#E1DEF5]">
                          Pratinjau Role &amp; Pengguna
                        </p>
                        <p className="text-xs text-[#6D6B77] dark:text-[#9699B5]">
                          Simulasikan menu, hak akses &amp; tampilan tanpa keluar akun.
                        </p>
                      </div>
                      {previewConfig && onStopPreview && (
                        <button
                          type="button"
                          onClick={() => {
                            onStopPreview();
                            setPreviewMenuOpen(false);
                          }}
                          className="px-2.5 py-1 rounded-md bg-[#FF9F43]/18 text-[#D97706] dark:text-[#FFB169] text-xs font-semibold whitespace-nowrap cursor-pointer"
                        >
                          Akhiri
                        </button>
                      )}
                    </div>

                    <div className="px-3 pt-2.5 pb-2 border-b border-[#E6E6EC] dark:border-[#434968]">
                      <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#F3F2F7] dark:bg-[#25293C]">
                        <button
                          type="button"
                          onClick={() => setPreviewTab('role')}
                          className={`py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                            previewTab === 'role'
                              ? 'bg-white dark:bg-[#2F3349] text-[#7367F0] dark:text-[#9E95F5] shadow-xs'
                              : 'text-[#6D6B77] dark:text-[#9699B5]'
                          }`}
                        >
                          Berdasarkan Role
                        </button>
                        <button
                          type="button"
                          onClick={() => setPreviewTab('user')}
                          className={`py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                            previewTab === 'user'
                              ? 'bg-white dark:bg-[#2F3349] text-[#7367F0] dark:text-[#9E95F5] shadow-xs'
                              : 'text-[#6D6B77] dark:text-[#9699B5]'
                          }`}
                        >
                          Pengguna ({staffUsers.length})
                        </button>
                      </div>
                    </div>

                    {previewTab === 'role' ? (
                      <div className="max-h-72 overflow-y-auto divide-y divide-[#E6E6EC] dark:divide-[#434968]">
                        {availablePreviewRoleOptions.map((opt) => {
                          const isCurrent = previewConfig
                            ? previewConfig.mode === 'role' && previewConfig.role === opt.role
                            : opt.role === actorRole;
                          return (
                            <button
                              key={opt.role}
                              type="button"
                              onClick={() => {
                                if (opt.role === actorRole && onStopPreview) {
                                  onStopPreview();
                                } else {
                                  onStartPreview({
                                    mode: 'role',
                                    role: opt.role,
                                    previewStudentId:
                                      opt.role === 'siswa' ? students[0]?.id || '' : undefined,
                                  });
                                }
                                setPreviewMenuOpen(false);
                              }}
                              className={`w-full px-4 py-2.5 text-left transition-colors cursor-pointer flex items-start justify-between gap-2 ${
                                isCurrent
                                  ? 'bg-[#7367F0]/10 dark:bg-[#7367F0]/20'
                                  : 'hover:bg-[#F3F2F7] dark:hover:bg-[#373B53]'
                              }`}
                            >
                              <div className="min-w-0">
                                <p className="text-sm font-semibold text-[#2F2B3D] dark:text-[#E1DEF5]">
                                  {opt.label}
                                </p>
                                <p className="text-xs text-[#6D6B77] dark:text-[#9699B5] mt-0.5">
                                  {opt.summary}
                                </p>
                              </div>
                              {isCurrent && (
                                <span className="text-xs font-semibold text-[#7367F0] dark:text-[#9E95F5] shrink-0">
                                  Aktif
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <div>
                        <div className="p-2.5 border-b border-[#E6E6EC] dark:border-[#434968]">
                          <input
                            type="text"
                            value={previewUserSearch}
                            onChange={(e) => setPreviewUserSearch(e.target.value)}
                            placeholder="Cari nama, email, atau role..."
                            className="w-full px-2.5 py-1.5 text-xs rounded-lg sneat-input"
                          />
                        </div>
                        <div className="max-h-64 overflow-y-auto divide-y divide-[#E6E6EC] dark:divide-[#434968]">
                          {filteredPreviewUsers.length === 0 ? (
                            <div className="px-4 py-6 text-center text-xs text-[#6D6B77] dark:text-[#9699B5]">
                              Tidak ada pengguna yang cocok.
                            </div>
                          ) : (
                            filteredPreviewUsers.map((u) => {
                              const isCurrent =
                                previewConfig?.mode === 'user' &&
                                previewConfig.targetUser?.uid === u.uid;
                              return (
                                <button
                                  key={u.uid}
                                  type="button"
                                  onClick={() => {
                                    onStartPreview({
                                      mode: 'user',
                                      role: u.role,
                                      targetUser: u,
                                      previewStudentId:
                                        u.role === 'siswa'
                                          ? u.studentId || students[0]?.id || ''
                                          : undefined,
                                    });
                                    setPreviewMenuOpen(false);
                                  }}
                                  className={`w-full px-4 py-2 text-left transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                                    isCurrent
                                      ? 'bg-[#7367F0]/10 dark:bg-[#7367F0]/20'
                                      : 'hover:bg-[#F3F2F7] dark:hover:bg-[#373B53]'
                                  }`}
                                >
                                  <div className="min-w-0">
                                    <p className="text-sm font-semibold text-[#2F2B3D] dark:text-[#E1DEF5] truncate">
                                      {u.displayName}
                                    </p>
                                    <p className="text-xs text-[#6D6B77] dark:text-[#9699B5] truncate">
                                      {getRoleLabel(u.role)} · {u.email}
                                    </p>
                                  </div>
                                  <span className="text-xs font-semibold text-[#7367F0] dark:text-[#9E95F5] shrink-0">
                                    {isCurrent ? 'Aktif' : 'Pilih'}
                                  </span>
                                </button>
                              );
                            })
                          )}
                        </div>
                      </div>
                    )}

                    {previewConfig?.role === 'siswa' && students.length > 0 && (
                      <div className="p-3 border-t border-[#E6E6EC] dark:border-[#434968] bg-[#F8F7FA] dark:bg-[#25293C] space-y-1">
                        <label className="block text-xs font-semibold text-[#444050] dark:text-[#CFCBE4]">
                          Pilih Data Siswa untuk Portal
                        </label>
                        <select
                          value={previewConfig.previewStudentId || students[0]?.id || ''}
                          onChange={(e) =>
                            onStartPreview({
                              ...previewConfig,
                              previewStudentId: e.target.value,
                            })
                          }
                          className="w-full px-2.5 py-1.5 text-xs rounded-lg sneat-input"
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
                )}
              </div>
            )}

            {/* Font Scale Switcher */}
            <div
              role="group"
              aria-label="Pengatur ukuran font"
              className="inline-flex items-center rounded-lg border border-[#E6E6EC] dark:border-[#434968] bg-[#F8F7FA] dark:bg-[#25293C] overflow-hidden shrink-0"
            >
              {FONT_SCALE_OPTIONS.map((opt, idx) => {
                const isSelected = fontScale === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => onChangeFontScale(opt.value)}
                    aria-pressed={isSelected}
                    title={opt.description}
                    className={`px-2 py-1 text-xs font-semibold leading-none transition-colors whitespace-nowrap cursor-pointer ${
                      idx > 0 ? 'border-l border-[#E6E6EC] dark:border-[#434968]' : ''
                    } ${
                      isSelected
                        ? 'bg-[#7367F0] text-white'
                        : 'text-[#444050] hover:bg-[#ECEAEF] dark:text-[#CFCBE4] dark:hover:bg-[#373B53]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            {/* Step-by-Step User Guide Quick Trigger */}
            <button
              type="button"
              onClick={() => navigateTo('user_guide', 'user_guide')}
              aria-label="Buka petunjuk penggunaan aplikasi step by step"
              title="Petunjuk Penggunaan Step-by-Step"
              className={`p-2 rounded-full transition-colors cursor-pointer shrink-0 ${
                activeTab === 'user_guide'
                  ? 'bg-[#7367F0] text-white'
                  : 'text-[#444050] dark:text-[#CFCBE4] hover:bg-[#F3F2F7] dark:hover:bg-[#373B53]'
              }`}
            >
              <BookOpen className="w-[18px] h-[18px]" />
            </button>

            {/* Light / Dark Mode Toggle */}
            <button
              type="button"
              onClick={onToggleDark}
              aria-label={isDark ? 'Aktifkan Light Mode' : 'Aktifkan Dark Mode'}
              title={isDark ? 'Beralih ke Light Mode' : 'Beralih ke Dark Mode'}
              className="p-2 rounded-full text-[#444050] dark:text-[#CFCBE4] hover:bg-[#F3F2F7] dark:hover:bg-[#373B53] transition-colors cursor-pointer shrink-0"
            >
              {isDark ? (
                <Sun className="w-[18px] h-[18px] text-[#FF9F43]" />
              ) : (
                <Moon className="w-[18px] h-[18px]" />
              )}
            </button>

            {/* Notifications Bell */}
            {isStaff && (
              <div className="relative" ref={notifDropdownRef}>
                <button
                  type="button"
                  onClick={() => setNotifOpen((prev) => !prev)}
                  aria-label="Buka notifikasi penilaian"
                  aria-expanded={notifOpen}
                  className="relative p-2 rounded-full text-[#444050] dark:text-[#CFCBE4] hover:bg-[#F3F2F7] dark:hover:bg-[#373B53] transition-colors cursor-pointer"
                >
                  <Bell className="w-[18px] h-[18px]" />
                  {totalNotifCount > 0 && (
                    <span className="absolute top-0.5 right-0.5 min-w-[17px] h-[17px] px-1 rounded-full bg-[#FF4C51] text-white text-[10px] font-bold flex items-center justify-center tabular-nums leading-none">
                      {totalNotifCount > 99 ? '99+' : totalNotifCount}
                    </span>
                  )}
                </button>

                {notifOpen && (
                  <div className="absolute right-0 mt-2.5 w-80 vuexy-card rounded-[10px] shadow-xl overflow-hidden z-50">
                    <div className="px-4 py-3 border-b border-[#E6E6EC] dark:border-[#434968] flex items-center justify-between">
                      <span className="font-display font-semibold text-sm text-[#2F2B3D] dark:text-[#E1DEF5]">
                        Notifikasi Penilaian
                      </span>
                      <span className="text-xs font-semibold text-[#7367F0] dark:text-[#9E95F5] tabular-nums">
                        {totalNotifCount} aktif
                      </span>
                    </div>

                    <div className="divide-y divide-[#E6E6EC] dark:divide-[#434968] max-h-80 overflow-y-auto">
                      {canGrade && pendingGradingCount > 0 && (
                        <button
                          type="button"
                          onClick={() => navigateTo('grading', 'grading')}
                          className="w-full px-4 py-3 text-left hover:bg-[#F3F2F7] dark:hover:bg-[#373B53] transition-colors cursor-pointer"
                        >
                          <p className="text-sm font-semibold text-[#2F2B3D] dark:text-[#E1DEF5]">
                            {pendingGradingCount} Nilai Ekskul Menunggu Finalisasi
                          </p>
                          <p className="text-xs text-[#6D6B77] dark:text-[#9699B5] mt-0.5">
                            Lengkapi dan finalisasi nilai untuk periode {activePeriod.name}.
                          </p>
                        </button>
                      )}

                      {canGradeKokurikuler && pendingKokurikulerCount > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            navigateTo('academic', 'kokurikuler_grading', 'grading')
                          }
                          className="w-full px-4 py-3 text-left hover:bg-[#F3F2F7] dark:hover:bg-[#373B53] transition-colors cursor-pointer"
                        >
                          <p className="text-sm font-semibold text-[#2F2B3D] dark:text-[#E1DEF5]">
                            {pendingKokurikulerCount} Capaian Kokurikuler Berstatus Draf
                          </p>
                          <p className="text-xs text-[#6D6B77] dark:text-[#9699B5] mt-0.5">
                            Tinjau dimensi &amp; catatan proses pada Management Kokurikuler.
                          </p>
                        </button>
                      )}

                      {finalizedReportsCount > 0 && (
                        <button
                          type="button"
                          onClick={() => navigateTo('reports', 'reports_ekskul')}
                          className="w-full px-4 py-3 text-left hover:bg-[#F3F2F7] dark:hover:bg-[#373B53] transition-colors cursor-pointer"
                        >
                          <p className="text-sm font-semibold text-[#2F2B3D] dark:text-[#E1DEF5]">
                            {finalizedReportsCount} Laporan Nilai Siap Cetak
                          </p>
                          <p className="text-xs text-[#6D6B77] dark:text-[#9699B5] mt-0.5">
                            Buka menu Rekap &amp; Rapor untuk unduh PDF atau Excel.
                          </p>
                        </button>
                      )}

                      {totalNotifCount === 0 && finalizedReportsCount === 0 && (
                        <div className="px-4 py-6 text-center text-xs text-[#6D6B77] dark:text-[#9699B5]">
                          Tidak ada pengingat penilaian tertunda pada semester aktif.
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* User Profile Avatar Dropdown (Vuexy Style) */}
            <div
              className="relative pl-1.5 border-l border-[#E6E6EC] dark:border-[#434968]"
              ref={profileDropdownRef}
            >
              <button
                type="button"
                onClick={() => setProfileMenuOpen((prev) => !prev)}
                aria-expanded={profileMenuOpen}
                aria-haspopup="menu"
                className="flex items-center gap-2.5 py-1 px-1.5 rounded-lg hover:bg-[#F3F2F7] dark:hover:bg-[#373B53] transition-colors cursor-pointer"
              >
                <div className="hidden md:block text-right leading-tight">
                  <p className="text-sm font-semibold text-[#2F2B3D] dark:text-[#E1DEF5] whitespace-nowrap max-w-[160px] truncate">
                    {user.displayName}
                  </p>
                  <p className="text-[11px] text-[#6D6B77] dark:text-[#9699B5] whitespace-nowrap">
                    {getRoleLabel(user.role)}
                  </p>
                </div>
                <div className="w-9 h-9 rounded-full bg-[#7367F0]/15 text-[#7367F0] dark:bg-[#7367F0] dark:text-white flex items-center justify-center text-xs font-bold shrink-0">
                  {initials || 'PG'}
                </div>
              </button>

              {profileMenuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 mt-2.5 w-64 vuexy-card rounded-[10px] shadow-xl py-1.5 z-50"
                >
                  <div className="px-4 py-3 border-b border-[#E6E6EC] dark:border-[#434968]">
                    <p className="text-sm font-semibold text-[#2F2B3D] dark:text-[#E1DEF5] truncate">
                      {user.displayName}
                    </p>
                    <p className="text-xs text-[#6D6B77] dark:text-[#9699B5] truncate mt-0.5">
                      {user.email}
                    </p>
                    <p className="text-xs font-semibold text-[#7367F0] dark:text-[#9E95F5] mt-1 tabular-nums">
                      {getRoleLabel(user.role)}
                      {user.nip ? ` · NIP ${user.nip}` : ''}
                    </p>
                  </div>

                  <div className="py-1">
                    {canViewSettings && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => navigateTo('settings', 'settings_school')}
                        className="w-full flex items-center gap-2.5 px-4 py-2 text-sm font-medium text-[#444050] dark:text-[#CFCBE4] hover:bg-[#F3F2F7] dark:hover:bg-[#373B53] cursor-pointer"
                      >
                        <Settings className="w-4 h-4 text-[#6D6B77] dark:text-[#9699B5]" />
                        <span>Pengaturan &amp; Profil Sekolah</span>
                      </button>
                    )}

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        onToggleDark();
                        setProfileMenuOpen(false);
                      }}
                      className="w-full flex items-center gap-2.5 px-4 py-2 text-sm font-medium text-[#444050] dark:text-[#CFCBE4] hover:bg-[#F3F2F7] dark:hover:bg-[#373B53] cursor-pointer"
                    >
                      {isDark ? (
                        <Sun className="w-4 h-4 text-[#FF9F43]" />
                      ) : (
                        <Moon className="w-4 h-4 text-[#6D6B77]" />
                      )}
                      <span>{isDark ? 'Beralih ke Light Mode' : 'Beralih ke Dark Mode'}</span>
                    </button>

                    {canPreviewRoles && onStartPreview && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setProfileMenuOpen(false);
                          setPreviewMenuOpen(true);
                        }}
                        className="w-full flex items-center gap-2.5 px-4 py-2 text-sm font-medium text-[#444050] dark:text-[#CFCBE4] hover:bg-[#F3F2F7] dark:hover:bg-[#373B53] cursor-pointer"
                      >
                        <Eye className="w-4 h-4 text-[#7367F0] dark:text-[#9E95F5]" />
                        <span>Pratinjau Role / Pengguna</span>
                      </button>
                    )}

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => navigateTo('user_guide', 'user_guide')}
                      className="w-full flex items-center gap-2.5 px-4 py-2 text-sm font-medium text-[#444050] dark:text-[#CFCBE4] hover:bg-[#F3F2F7] dark:hover:bg-[#373B53] cursor-pointer"
                    >
                      <BookOpen className="w-4 h-4 text-[#7367F0] dark:text-[#9E95F5]" />
                      <span>Petunjuk Penggunaan</span>
                    </button>

                    {canViewPortal && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => navigateTo('student_portal', 'student_portal')}
                        className="w-full flex items-center gap-2.5 px-4 py-2 text-sm font-medium text-[#444050] dark:text-[#CFCBE4] hover:bg-[#F3F2F7] dark:hover:bg-[#373B53] cursor-pointer"
                      >
                        <UserCheck className="w-4 h-4 text-[#6D6B77] dark:text-[#9699B5]" />
                        <span>Portal Siswa &amp; Orang Tua</span>
                      </button>
                    )}
                  </div>

                  <div className="pt-1 border-t border-[#E6E6EC] dark:border-[#434968]">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setProfileMenuOpen(false);
                        onSignOut();
                      }}
                      className="w-full flex items-center gap-2.5 px-4 py-2 text-sm font-semibold text-[#FF4C51] hover:bg-[#FF4C51]/10 cursor-pointer"
                    >
                      <LogOut className="w-4 h-4" />
                      <span>Keluar dari SIP-EXSnCO</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Main Scroll Content + Vuexy Clean Footer */}
        <main className="flex-1 w-full min-w-0 max-w-[1440px] mx-auto px-3 sm:px-5 lg:px-6 pt-5 pb-4 flex flex-col justify-between gap-6">
          <div className="space-y-4 min-w-0">
            {activeTab !== 'dashboard' && (
              <div className="no-print flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 px-0.5">
                <h1 className="font-display font-bold text-xl text-[#2F2B3D] dark:text-[#E1DEF5] leading-tight">
                  {currentPageTitle}
                </h1>
                <p className="text-xs text-[#6D6B77] dark:text-[#9699B5] tabular-nums shrink-0">
                  {schoolHeader.schoolName} · {activePeriod.name}
                </p>
              </div>
            )}

            {canPreviewRoles && previewConfig && onStartPreview && onStopPreview && (
              <div className="no-print vuexy-card rounded-[10px] px-4 py-3 border-[#7367F0]/35 dark:border-[#7367F0]/45 bg-[#7367F0]/8 dark:bg-[#7367F0]/18 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="flex items-start sm:items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-[8px] bg-[#7367F0] text-white flex items-center justify-center shrink-0">
                    <Eye className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#7367F0] dark:text-[#9E95F5]">
                      Mode Pratinjau Aktif ·{' '}
                      {previewConfig.mode === 'user' ? 'Pengguna Terdaftar' : 'Simulasi Role'}
                    </p>
                    <p className="text-sm font-bold text-[#2F2B3D] dark:text-[#E1DEF5] truncate">
                      {user.displayName} — {getRoleLabel(user.role)}
                      {user.role === 'wali_kelas' && user.assignedClass
                        ? ` (Kelas ${user.assignedClass})`
                        : ''}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <select
                    aria-label="Ganti role pratinjau"
                    value={previewConfig.mode === 'role' ? previewConfig.role : '__user__'}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val === actorRole) {
                        onStopPreview();
                      } else if (val !== '__user__') {
                        const nextRole = val as UserRole;
                        onStartPreview({
                          mode: 'role',
                          role: nextRole,
                          previewStudentId:
                            nextRole === 'siswa' ? students[0]?.id || '' : undefined,
                        });
                      }
                    }}
                    className="px-2.5 py-1.5 text-xs font-semibold rounded-lg sneat-input cursor-pointer"
                  >
                    {previewConfig.mode === 'user' && (
                      <option value="__user__">
                        Pengguna: {user.displayName} ({getRoleLabel(user.role)})
                      </option>
                    )}
                    {availablePreviewRoleOptions.map((opt) => (
                      <option key={opt.role} value={opt.role}>
                        {opt.role === actorRole
                          ? `Kembali ke ${getRoleLabel(actorRole)} Asli`
                          : `Role: ${opt.label}`}
                      </option>
                    ))}
                  </select>

                  {previewConfig.role === 'siswa' && students.length > 0 && (
                    <select
                      aria-label="Pilih siswa untuk pratinjau portal"
                      value={previewConfig.previewStudentId || students[0]?.id || ''}
                      onChange={(e) =>
                        onStartPreview({
                          ...previewConfig,
                          previewStudentId: e.target.value,
                        })
                      }
                      className="px-2.5 py-1.5 text-xs font-medium rounded-lg sneat-input max-w-[220px] cursor-pointer"
                    >
                      {students.map((st) => (
                        <option key={st.id} value={st.id}>
                          {st.nis} · {st.fullName} ({st.className})
                        </option>
                      ))}
                    </select>
                  )}

                  <button
                    type="button"
                    onClick={onStopPreview}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#7367F0] hover:bg-[#685DD8] text-white text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Akhiri Pratinjau</span>
                  </button>
                </div>
              </div>
            )}

            <div className="min-w-0">{children}</div>
          </div>

          {/* Vuexy Clean Minimalist Footer */}
          <footer className="no-print pt-4 pb-2 border-t border-[#E6E6EC] dark:border-[#434968] flex flex-col md:flex-row md:items-center justify-between gap-2.5 text-[13px] text-[#6D6B77] dark:text-[#9699B5]">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0">
              <span>
                © {new Date().getFullYear()}{' '}
                <span className="font-semibold text-[#2F2B3D] dark:text-[#E1DEF5]">
                  SIP-EXSnCO
                </span>
              </span>
              <span aria-hidden="true">·</span>
              <span>{schoolHeader.schoolName}</span>
              <span aria-hidden="true">·</span>
              <span className="font-semibold text-[#7367F0] dark:text-[#9E95F5] tabular-nums">
                {activePeriod.name}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 shrink-0">
              <button
                type="button"
                onClick={() => navigateTo('user_guide', 'user_guide')}
                className="font-semibold text-[#7367F0] dark:text-[#9E95F5] hover:underline transition-colors cursor-pointer"
              >
                Petunjuk Step-by-Step
              </button>
              <button
                type="button"
                onClick={() => setGuideModalOpen(true)}
                className="font-medium text-[#6D6B77] dark:text-[#9699B5] hover:text-[#7367F0] dark:hover:text-[#9E95F5] transition-colors cursor-pointer"
              >
                Panduan Penilaian
              </button>
              <button
                type="button"
                onClick={() =>
                  isStaff
                    ? navigateTo('reports', 'reports_ekskul')
                    : navigateTo('student_portal', 'student_portal')
                }
                className="font-medium text-[#6D6B77] dark:text-[#9699B5] hover:text-[#7367F0] dark:hover:text-[#9E95F5] transition-colors cursor-pointer"
              >
                Format Laporan
              </button>
              <button
                type="button"
                onClick={() => setHelpModalOpen(true)}
                className="font-medium text-[#6D6B77] dark:text-[#9699B5] hover:text-[#7367F0] dark:hover:text-[#9E95F5] transition-colors cursor-pointer"
              >
                Bantuan
              </button>
            </div>
          </footer>
        </main>
      </div>

      {/* Modal: Panduan Penilaian */}
      {guideModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#2F2B3D]/55 backdrop-blur-[1px]">
          <div className="vuexy-card w-full max-w-lg rounded-[10px] overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#E6E6EC] dark:border-[#434968] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <BookOpenCheck className="w-4 h-4 text-[#7367F0] dark:text-[#9E95F5]" />
                <h2 className="font-display font-semibold text-base text-[#2F2B3D] dark:text-[#E1DEF5]">
                  Panduan Penilaian SIP-EXSnCO
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setGuideModalOpen(false)}
                aria-label="Tutup panduan"
                className="p-1 rounded-lg text-[#6D6B77] hover:bg-[#F3F2F7] dark:hover:bg-[#373B53] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3.5 text-sm text-[#444050] dark:text-[#CFCBE4]">
              <div>
                <p className="font-semibold text-[#2F2B3D] dark:text-[#E1DEF5]">
                  1. Skala Nilai Ekstrakurikuler
                </p>
                <p className="text-xs text-[#6D6B77] dark:text-[#9699B5] mt-1">
                  A (Sangat Berkembang: 90–100) · B (Berkembang: 80–89) · C (Cukup Berkembang:
                  70–79) · D (Mulai Berkembang: &lt;70). Pembina dapat menilai berbasis indikator
                  angka atau langsung predikat rapor.
                </p>
              </div>
              <div>
                <p className="font-semibold text-[#2F2B3D] dark:text-[#E1DEF5]">
                  2. Alur Finalisasi Rapor
                </p>
                <p className="text-xs text-[#6D6B77] dark:text-[#9699B5] mt-1">
                  Simpan sebagai <strong>Draft</strong> selama masa penilaian berjalan, lalu klik{' '}
                  <strong>Finalisasi</strong> setelah nilai, presensi H/S/I/A, dan deskripsi
                  capaian lengkap agar laporan siap dicetak.
                </p>
              </div>
              <div>
                <p className="font-semibold text-[#2F2B3D] dark:text-[#E1DEF5]">
                  3. Skala Kokurikuler (e-Rapor)
                </p>
                <p className="text-xs text-[#6D6B77] dark:text-[#9699B5] mt-1">
                  BB (Belum Berkembang) · MB (Mulai Berkembang) · BSH (Berkembang Sesuai Harapan) ·
                  SB (Sangat Berkembang).
                </p>
              </div>
            </div>
            <div className="px-5 py-3 border-t border-[#E6E6EC] dark:border-[#434968] flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  setGuideModalOpen(false);
                  navigateTo('user_guide', 'user_guide');
                }}
                className="text-xs font-semibold text-[#7367F0] dark:text-[#9E95F5] hover:underline cursor-pointer"
              >
                Buka Petunjuk Step-by-Step →
              </button>
              <button
                type="button"
                onClick={() => setGuideModalOpen(false)}
                className="px-4 py-1.5 rounded-lg bg-[#7367F0] hover:bg-[#685DD8] text-white text-xs font-semibold cursor-pointer"
              >
                Mengerti
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Bantuan & Kontak Sekolah */}
      {helpModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#2F2B3D]/55 backdrop-blur-[1px]">
          <div className="vuexy-card w-full max-w-md rounded-[10px] overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#E6E6EC] dark:border-[#434968] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <HelpCircle className="w-4 h-4 text-[#7367F0] dark:text-[#9E95F5]" />
                <h2 className="font-display font-semibold text-base text-[#2F2B3D] dark:text-[#E1DEF5]">
                  Bantuan &amp; Informasi Sekolah
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setHelpModalOpen(false)}
                aria-label="Tutup bantuan"
                className="p-1 rounded-lg text-[#6D6B77] hover:bg-[#F3F2F7] dark:hover:bg-[#373B53] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs text-[#444050] dark:text-[#CFCBE4]">
              <p className="font-semibold text-sm text-[#2F2B3D] dark:text-[#E1DEF5]">
                {schoolHeader.schoolName}
              </p>
              <p className="flex items-start gap-2 text-[#6D6B77] dark:text-[#9699B5]">
                <MapPin className="w-4 h-4 text-[#7367F0] dark:text-[#9E95F5] shrink-0 mt-0.5" />
                <span>{schoolHeader.address}</span>
              </p>
              <p className="flex items-center gap-2 tabular-nums">
                <Phone className="w-4 h-4 text-[#7367F0] dark:text-[#9E95F5] shrink-0" />
                <span>{schoolHeader.phone}</span>
              </p>
              <p className="flex items-center gap-2">
                <Mail className="w-4 h-4 text-[#7367F0] dark:text-[#9E95F5] shrink-0" />
                <span>{schoolHeader.email}</span>
              </p>
              <p className="flex items-center gap-2">
                <Globe className="w-4 h-4 text-[#7367F0] dark:text-[#9E95F5] shrink-0" />
                <span>{schoolHeader.website}</span>
              </p>
            </div>
            <div className="px-5 py-3 border-t border-[#E6E6EC] dark:border-[#434968] flex justify-end">
              <button
                type="button"
                onClick={() => setHelpModalOpen(false)}
                className="px-4 py-1.5 rounded-lg bg-[#7367F0] hover:bg-[#685DD8] text-white text-xs font-semibold cursor-pointer"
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
