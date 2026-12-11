import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  Bell,
  BookOpenCheck,
  CalendarCheck2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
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
  Sun,
  Target,
  UserCheck,
  Users,
  X,
  Eye,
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
  | 'reset_data';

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
  student_portal: 'student_portal',
  settings: 'settings_school',
  reset_data: 'reset_data',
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

  // Collapsible submenus in Sneat Sidebar
  const [clubsSubmenuOpen, setClubsSubmenuOpen] = useState(false);

  // Navbar interactive states
  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [previewMenuOpen, setPreviewMenuOpen] = useState(false);
  const [previewTab, setPreviewTab] = useState<'role' | 'user'>('role');
  const [previewUserSearch, setPreviewUserSearch] = useState('');

  // Footer quick modals
  const [guideModalOpen, setGuideModalOpen] = useState(false);
  const [helpModalOpen, setHelpModalOpen] = useState(false);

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

  const menuItemClass = (isActive: boolean, isCompact: boolean) =>
    `group relative w-full flex items-center justify-between gap-2.5 px-3 py-1.5 rounded-[10px] text-sm transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
      isActive
        ? 'bg-[#D9E8E2] text-[#114C5A] dark:bg-[#114C5A] dark:text-[#FFC801] font-semibold shadow-[0_1px_4px_rgba(17,76,90,0.14)]'
        : 'text-[#3C5D68] dark:text-[#D9E8E2] hover:bg-[#E5EFEA] dark:hover:bg-[#1F3845] hover:text-[#172B36] dark:hover:text-[#F1F6F4] font-medium'
    } ${isCompact ? 'justify-center px-2' : ''}`;

  const renderSectionHeading = (title: string, isCompact: boolean) => {
    if (isCompact) {
      return <div className="my-2 mx-2 border-t border-[#C2D5CE] dark:border-[#284756]" />;
    }
    return (
      <div className="px-3 pt-3.5 pb-1 flex items-center gap-2">
        <span className="text-xs font-semibold uppercase tracking-[0.05em] text-[#3C5D68] dark:text-[#96B5AF]">
          {title}
        </span>
      </div>
    );
  };

  const renderSidebarContent = (isMobile: boolean) => {
    const isCompact = collapsed && !isMobile;
    const isClubsActive = activeNavKey === 'extracurriculars';

    return (
      <div className="flex flex-col h-full bg-white dark:bg-[#172B36] text-[#1D3542] dark:text-[#D9E8E2] border-r border-[#C2D5CE] dark:border-[#284756] transition-colors duration-200">
        {/* Sidebar Brand Header */}
        <div className="min-h-[60px] py-2 flex items-center justify-between px-4 border-b border-[#C2D5CE] dark:border-[#284756] shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <SchoolLogo size="sm" />
            {!isCompact && (
              <div className="min-w-0">
                <span className="font-display font-bold text-base tracking-tight text-[#172B36] dark:text-[#F1F6F4] whitespace-nowrap block truncate">
                  SIP-EXSnCO
                </span>
                <span className="text-xs font-medium text-[#3C5D68] dark:text-[#96B5AF] block truncate leading-tight tabular-nums">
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
              className="p-1.5 rounded-lg text-[#3C5D68] dark:text-[#96B5AF] hover:bg-[#D9E8E2] dark:hover:bg-[#1F3845] lg:hidden cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setCollapsed((prev) => !prev)}
              aria-label={collapsed ? 'Perluas sidebar' : 'Perkecil sidebar'}
              className="hidden lg:flex items-center justify-center w-7 h-7 rounded-lg bg-[#D9E8E2] text-[#114C5A] dark:bg-[#1F3845] dark:text-[#FFC801] hover:bg-[#114C5A] hover:text-[#F1F6F4] dark:hover:bg-[#FFC801] dark:hover:text-[#172B36] transition-colors cursor-pointer shrink-0"
            >
              {collapsed ? (
                <ChevronRight className="w-4 h-4" />
              ) : (
                <ChevronLeft className="w-4 h-4" />
              )}
            </button>
          )}
        </div>

        {/* Grouped Navigation Menu */}
        <nav className="flex-1 overflow-y-auto px-3 py-2 space-y-0.5">
          {isStaff ? (
            <>
              {/* UTAMA */}
              {!isCompact && (
                <div className="px-3 pt-2 pb-1.5">
                  <span className="text-xs font-semibold uppercase tracking-[0.05em] text-[#3C5D68] dark:text-[#96B5AF]">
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
                {activeNavKey === 'dashboard' && (
                  <span
                    aria-hidden="true"
                    className="absolute right-0 top-1.5 bottom-1.5 w-[3px] rounded-l bg-[#114C5A] dark:bg-[#FFC801]"
                  />
                )}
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
                {activeNavKey === 'students' && (
                  <span
                    aria-hidden="true"
                    className="absolute right-0 top-1.5 bottom-1.5 w-[3px] rounded-l bg-[#114C5A] dark:bg-[#FFC801]"
                  />
                )}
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
                  {activeNavKey === 'student_portal' && (
                    <span
                      aria-hidden="true"
                      className="absolute right-0 top-1.5 bottom-1.5 w-[3px] rounded-l bg-[#114C5A] dark:bg-[#FFC801]"
                    />
                  )}
                  <span className="flex items-center gap-2.5 min-w-0">
                    <UserCheck className="w-[18px] h-[18px] shrink-0" />
                    {!isCompact && <span className="truncate">Portal Siswa & Ortu</span>}
                  </span>
                </button>
              )}

              {/* MANAGEMENT EKSTRAKURIKULER */}
              {renderSectionHeading('Management Ekstrakurikuler', isCompact)}

              {/* Collapsible Submenu: Daftar Ekskul */}
              <div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => navigateTo('extracurriculars', 'extracurriculars')}
                    title={isCompact ? 'Daftar Ekskul' : undefined}
                    className={menuItemClass(isClubsActive, isCompact)}
                  >
                    {isClubsActive && (
                      <span
                        aria-hidden="true"
                        className="absolute right-0 top-1.5 bottom-1.5 w-[3px] rounded-l bg-[#114C5A] dark:bg-[#FFC801]"
                      />
                    )}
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
                        className="p-0.5 rounded hover:bg-[#114C5A]/15 dark:hover:bg-[#FFC801]/20 transition-transform"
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
                  <div className="mt-0.5 ml-3 pl-3 border-l border-[#C2D5CE] dark:border-[#284756] space-y-0.5 max-h-48 overflow-y-auto">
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
                          className="w-full flex items-center gap-2 px-2.5 py-1 rounded-lg text-xs font-medium text-[#3C5D68] dark:text-[#D9E8E2] hover:bg-[#E5EFEA] dark:hover:bg-[#1F3845] hover:text-[#114C5A] dark:hover:text-[#FFC801] transition-colors cursor-pointer text-left"
                        >
                          <span className="w-1.5 h-1.5 rounded-full bg-[#9CB8AE] dark:bg-[#96B5AF] shrink-0" />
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
                {activeNavKey === 'pembina_schedule' && (
                  <span
                    aria-hidden="true"
                    className="absolute right-0 top-1.5 bottom-1.5 w-[3px] rounded-l bg-[#114C5A] dark:bg-[#FFC801]"
                  />
                )}
                <span className="flex items-center gap-2.5 min-w-0">
                  <CalendarCheck2 className="w-[18px] h-[18px] shrink-0" />
                  {!isCompact && <span className="truncate">Pembina & Jadwal</span>}
                </span>
              </button>

              {canGrade && (
                <button
                  type="button"
                  onClick={() => navigateTo('attendance', 'attendance')}
                  title={isCompact ? 'Presensi Latihan' : undefined}
                  className={menuItemClass(activeNavKey === 'attendance', isCompact)}
                >
                  {activeNavKey === 'attendance' && (
                    <span
                      aria-hidden="true"
                      className="absolute right-0 top-1.5 bottom-1.5 w-[3px] rounded-l bg-[#114C5A] dark:bg-[#FFC801]"
                    />
                  )}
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
                  {activeNavKey === 'grading' && (
                    <span
                      aria-hidden="true"
                      className="absolute right-0 top-1.5 bottom-1.5 w-[3px] rounded-l bg-[#114C5A] dark:bg-[#FFC801]"
                    />
                  )}
                  <span className="flex items-center gap-2.5 min-w-0">
                    <ClipboardList className="w-[18px] h-[18px] shrink-0" />
                    {!isCompact && <span className="truncate">Input Nilai Ekskul</span>}
                  </span>
                  {pendingGradingCount > 0 && !isCompact && (
                    <span
                      title={`${pendingGradingCount} penilaian ekskul belum difinalisasi`}
                      className="px-1.5 py-0.5 rounded-md bg-[#FF9932] text-[#172B36] text-xs tabular-nums font-bold leading-none shrink-0"
                    >
                      {pendingGradingCount}
                    </span>
                  )}
                  {pendingGradingCount > 0 && isCompact && (
                    <span
                      aria-label={`${pendingGradingCount} penilaian ekskul belum difinalisasi`}
                      className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#FF9932]"
                    />
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={() => navigateTo('reports', 'reports_ekskul', undefined, 'recap')}
                title={isCompact ? 'Rekap & Rapor Ekskul' : undefined}
                className={menuItemClass(activeNavKey === 'reports_ekskul', isCompact)}
              >
                {activeNavKey === 'reports_ekskul' && (
                  <span
                    aria-hidden="true"
                    className="absolute right-0 top-1.5 bottom-1.5 w-[3px] rounded-l bg-[#114C5A] dark:bg-[#FFC801]"
                  />
                )}
                <span className="flex items-center gap-2.5 min-w-0">
                  <Printer className="w-[18px] h-[18px] shrink-0" />
                  {!isCompact && <span className="truncate">Rekap & Rapor Ekskul</span>}
                </span>
              </button>

              <button
                type="button"
                onClick={() => navigateTo('reports', 'reports_kpi', undefined, 'kpi')}
                title={isCompact ? 'Laporan KPI Ekstrakurikuler' : undefined}
                className={menuItemClass(activeNavKey === 'reports_kpi', isCompact)}
              >
                {activeNavKey === 'reports_kpi' && (
                  <span
                    aria-hidden="true"
                    className="absolute right-0 top-1.5 bottom-1.5 w-[3px] rounded-l bg-[#114C5A] dark:bg-[#FFC801]"
                  />
                )}
                <span className="flex items-center gap-2.5 min-w-0">
                  <Target className="w-[18px] h-[18px] shrink-0" />
                  {!isCompact && <span className="truncate">Laporan KPI Ekskul</span>}
                </span>
              </button>

              {/* MANAGEMENT KOKURIKULER */}
              {renderSectionHeading('Management Kokurikuler', isCompact)}

              <button
                type="button"
                onClick={() => navigateTo('academic', 'kokurikuler_projects', 'projects')}
                title={isCompact ? 'Kegiatan & Target Capaian' : undefined}
                className={menuItemClass(activeNavKey === 'kokurikuler_projects', isCompact)}
              >
                {activeNavKey === 'kokurikuler_projects' && (
                  <span
                    aria-hidden="true"
                    className="absolute right-0 top-1.5 bottom-1.5 w-[3px] rounded-l bg-[#114C5A] dark:bg-[#FFC801]"
                  />
                )}
                <span className="flex items-center gap-2.5 min-w-0">
                  <BookOpenCheck className="w-[18px] h-[18px] shrink-0" />
                  {!isCompact && <span className="truncate">Kegiatan & Target Capaian</span>}
                </span>
              </button>

              {canGradeKokurikuler && (
                <button
                  type="button"
                  onClick={() => navigateTo('academic', 'kokurikuler_grading', 'grading')}
                  title={isCompact ? 'Input Nilai Kokurikuler' : undefined}
                  className={menuItemClass(activeNavKey === 'kokurikuler_grading', isCompact)}
                >
                  {activeNavKey === 'kokurikuler_grading' && (
                    <span
                      aria-hidden="true"
                      className="absolute right-0 top-1.5 bottom-1.5 w-[3px] rounded-l bg-[#114C5A] dark:bg-[#FFC801]"
                    />
                  )}
                  <span className="flex items-center gap-2.5 min-w-0">
                    <ClipboardList className="w-[18px] h-[18px] shrink-0" />
                    {!isCompact && <span className="truncate">Input Nilai Kokurikuler</span>}
                  </span>
                  {pendingKokurikulerCount > 0 && !isCompact && (
                    <span
                      title={`${pendingKokurikulerCount} penilaian kokurikuler belum difinalisasi`}
                      className="px-1.5 py-0.5 rounded-md bg-[#FFC801] text-[#172B36] text-xs tabular-nums font-bold leading-none shrink-0"
                    >
                      {pendingKokurikulerCount}
                    </span>
                  )}
                  {pendingKokurikulerCount > 0 && isCompact && (
                    <span
                      aria-label={`${pendingKokurikulerCount} penilaian kokurikuler belum difinalisasi`}
                      className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#FFC801]"
                    />
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={() => navigateTo('academic', 'kokurikuler_reports', 'reports')}
                title={isCompact ? 'Rekap & Rapor Kokurikuler' : undefined}
                className={menuItemClass(activeNavKey === 'kokurikuler_reports', isCompact)}
              >
                {activeNavKey === 'kokurikuler_reports' && (
                  <span
                    aria-hidden="true"
                    className="absolute right-0 top-1.5 bottom-1.5 w-[3px] rounded-l bg-[#114C5A] dark:bg-[#FFC801]"
                  />
                )}
                <span className="flex items-center gap-2.5 min-w-0">
                  <FileSpreadsheet className="w-[18px] h-[18px] shrink-0" />
                  {!isCompact && <span className="truncate">Rekap & Rapor Kokurikuler</span>}
                </span>
              </button>

              <button
                type="button"
                onClick={() => navigateTo('academic', 'kokurikuler_kpi', 'kpi')}
                title={isCompact ? 'Laporan KPI Kokurikuler' : undefined}
                className={menuItemClass(activeNavKey === 'kokurikuler_kpi', isCompact)}
              >
                {activeNavKey === 'kokurikuler_kpi' && (
                  <span
                    aria-hidden="true"
                    className="absolute right-0 top-1.5 bottom-1.5 w-[3px] rounded-l bg-[#114C5A] dark:bg-[#FFC801]"
                  />
                )}
                <span className="flex items-center gap-2.5 min-w-0">
                  <Target className="w-[18px] h-[18px] shrink-0" />
                  {!isCompact && <span className="truncate">Laporan KPI Kokurikuler</span>}
                </span>
              </button>

              {/* SISTEM */}
              {(canViewSettings || canAccessResetMenu) && (
                <>
                  {renderSectionHeading('Sistem', isCompact)}

                  {canViewSettings && (
                    <button
                      type="button"
                      onClick={() => navigateTo('settings', 'settings_school')}
                      title={isCompact ? 'Pengaturan Sekolah' : undefined}
                      className={menuItemClass(activeNavKey === 'settings_school', isCompact)}
                    >
                      {activeNavKey === 'settings_school' && (
                        <span
                          aria-hidden="true"
                          className="absolute right-0 top-1.5 bottom-1.5 w-[3px] rounded-l bg-[#114C5A] dark:bg-[#FFC801]"
                        />
                      )}
                      <span className="flex items-center gap-2.5 min-w-0">
                        <Settings className="w-[18px] h-[18px] shrink-0" />
                        {!isCompact && <span className="truncate">Pengaturan Sekolah</span>}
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
                      {activeNavKey === 'settings_access' && (
                        <span
                          aria-hidden="true"
                          className="absolute right-0 top-1.5 bottom-1.5 w-[3px] rounded-l bg-[#114C5A] dark:bg-[#FFC801]"
                        />
                      )}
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
                      {activeNavKey === 'reset_data' && (
                        <span
                          aria-hidden="true"
                          className="absolute right-0 top-1.5 bottom-1.5 w-[3px] rounded-l bg-[#114C5A] dark:bg-[#FFC801]"
                        />
                      )}
                      <span className="flex items-center gap-2.5 min-w-0">
                        <RotateCcw className="w-[18px] h-[18px] shrink-0 text-rose-600 dark:text-rose-400" />
                        {!isCompact && <span className="truncate">Reset Data Uji Coba</span>}
                      </span>
                    </button>
                  )}
                </>
              )}
            </>
          ) : (
            <>
              {!isCompact && (
                <div className="px-3 pt-2 pb-1.5">
                  <span className="text-xs font-semibold uppercase tracking-[0.05em] text-[#3C5D68] dark:text-[#96B5AF]">
                    Utama
                  </span>
                </div>
              )}
              <button
                type="button"
                onClick={() => navigateTo('student_portal', 'student_portal')}
                className={menuItemClass(activeNavKey === 'student_portal', isCompact)}
              >
                {activeNavKey === 'student_portal' && (
                  <span
                    aria-hidden="true"
                    className="absolute right-0 top-1.5 bottom-1.5 w-[3px] rounded-l bg-[#114C5A] dark:bg-[#FFC801]"
                  />
                )}
                <span className="flex items-center gap-2.5 min-w-0">
                  <UserCheck className="w-[18px] h-[18px] shrink-0" />
                  {!isCompact && <span className="truncate">Portal Siswa & Ortu</span>}
                </span>
              </button>
            </>
          )}
        </nav>

        {/* Sidebar Footer Profile Strip */}
        <div className="p-3 border-t border-[#C2D5CE] dark:border-[#284756] shrink-0 space-y-1.5">
          {!isCompact && (
            <div className="px-2.5 py-1.5 rounded-[10px] bg-[#D9E8E2]/65 dark:bg-[#1F3845] border border-[#C2D5CE] dark:border-[#284756]">
              <p className="text-sm font-semibold text-[#172B36] dark:text-[#F1F6F4] truncate">
                {user.displayName}
              </p>
              <p className="text-xs font-medium text-[#3C5D68] dark:text-[#96B5AF] truncate mt-0.5">
                {getRoleLabel(user.role)}
              </p>
            </div>
          )}
          <button
            type="button"
            onClick={onSignOut}
            title="Keluar dari akun"
            className={`w-full flex items-center gap-2.5 px-3 py-1.5 rounded-[10px] text-sm font-semibold text-[#DC2626] dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/15 transition-colors whitespace-nowrap cursor-pointer ${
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
    <div className="min-h-screen flex bg-[#F1F6F4] dark:bg-[#0F1F28] text-[#1D3542] dark:text-[#D9E8E2] transition-colors duration-200">
      {/* Desktop Sneat Sidebar */}
      <aside
        className={`no-print hidden lg:flex flex-col shrink-0 transition-[width] duration-200 ${
          collapsed ? 'w-[78px]' : 'w-[264px]'
        }`}
      >
        <div className="sticky top-0 h-screen">{renderSidebarContent(false)}</div>
      </aside>

      {/* Mobile Drawer Sidebar */}
      {mobileOpen && (
        <div className="no-print fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-[#172B36]/60 backdrop-blur-[1px]"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 w-[272px] max-w-[84vw] h-full shadow-2xl">
            {renderSidebarContent(true)}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Floating/Sticky Sneat Top Navbar */}
        <header className="no-print sticky top-3 z-30 mx-3 sm:mx-5 lg:mx-6 mt-3 min-h-13 py-1.5 sneat-card rounded-[12px] px-3 sm:px-4 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 sm:gap-3">
          {/* Left: Sidebar Toggle + Quick Search */}
          <div className="flex items-center gap-2 flex-1 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Buka menu navigasi"
              className="lg:hidden p-1.5 -ml-1 rounded-lg text-[#3C5D68] dark:text-[#D9E8E2] hover:bg-[#D9E8E2] dark:hover:bg-[#1F3845] cursor-pointer shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={() => setCollapsed((prev) => !prev)}
              aria-label={collapsed ? 'Perluas sidebar' : 'Perkecil sidebar'}
              className="hidden lg:inline-flex p-1.5 -ml-1 rounded-lg text-[#3C5D68] dark:text-[#D9E8E2] hover:bg-[#D9E8E2] dark:hover:bg-[#1F3845] cursor-pointer shrink-0"
            >
              <Menu className="w-[18px] h-[18px]" />
            </button>

            {/* Quick Search Input */}
            <div className="relative flex-1 min-w-[70px] max-w-md" ref={searchContainerRef}>
              <div className="relative flex items-center">
                <Search className="w-4 h-4 text-[#3C5D68] dark:text-[#96B5AF] absolute left-2.5 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onFocus={() => setSearchOpen(true)}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setSearchOpen(true);
                  }}
                  placeholder="Cari siswa, ekskul, atau menu..."
                  className="w-full pl-8 pr-7 py-1 text-sm rounded-lg bg-[#F1F6F4] dark:bg-[#1F3845] border border-[#C2D5CE] dark:border-[#284756] focus:border-[#114C5A] dark:focus:border-[#FFC801] focus:bg-white dark:focus:bg-[#172B36] text-[#172B36] dark:text-[#F1F6F4] placeholder-[#3C5D68]/75 dark:placeholder-[#96B5AF] focus:outline-none transition-colors"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Bersihkan pencarian"
                    className="absolute right-2 p-0.5 rounded text-[#3C5D68] hover:text-[#172B36] dark:hover:text-[#F1F6F4] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {searchOpen && (
                <div className="absolute left-0 right-0 mt-2 sneat-card rounded-[12px] shadow-xl overflow-hidden z-50">
                  <div className="px-3.5 py-2 border-b border-[#C2D5CE] dark:border-[#284756] bg-[#D9E8E2]/65 dark:bg-[#1F3845] flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-[#3C5D68] dark:text-[#96B5AF]">
                    <span>{searchQuery.trim() ? 'Hasil Pencarian' : 'Akses Menu'}</span>
                    <span className="tabular-nums">{quickSearchResults.length} hasil</span>
                  </div>
                  {quickSearchResults.length === 0 ? (
                    <div className="px-4 py-5 text-center text-xs text-[#3C5D68] dark:text-[#96B5AF]">
                      Tidak ada siswa, ekskul, atau menu yang cocok dengan "{searchQuery}".
                    </div>
                  ) : (
                    <div className="max-h-72 overflow-y-auto divide-y divide-[#C2D5CE] dark:divide-[#284756]">
                      {quickSearchResults.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            navigateTo(item.tab, item.navKey, item.subTab, item.reportsSubTab);
                            setSearchQuery('');
                          }}
                          className="w-full px-3.5 py-2 flex items-center justify-between gap-3 text-left hover:bg-[#E5EFEA] dark:hover:bg-[#1F3845] transition-colors cursor-pointer"
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-[#172B36] dark:text-[#F1F6F4] truncate">
                              {item.title}
                            </p>
                            <p className="text-xs text-[#3C5D68] dark:text-[#96B5AF] truncate">
                              {item.subtitle}
                            </p>
                          </div>
                          <span className="text-xs font-semibold text-[#114C5A] dark:text-[#FFC801] shrink-0">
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

          {/* Right: Preview + Theme + Notifications + User Profile */}
          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
            {/* Role / User Preview Switcher (Admin Only) */}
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
                      ? 'bg-[#114C5A] text-[#F1F6F4] dark:bg-[#FFC801] dark:text-[#172B36] shadow-[0_2px_6px_rgba(17,76,90,0.3)]'
                      : 'text-[#3C5D68] dark:text-[#D9E8E2] hover:bg-[#D9E8E2] dark:hover:bg-[#1F3845]'
                  }`}
                >
                  <Eye className="w-4 h-4 shrink-0" />
                  <span className="hidden sm:inline">
                    {previewConfig ? 'Pratinjau Aktif' : 'Pratinjau'}
                  </span>
                </button>

                {previewMenuOpen && (
                  <div className="absolute right-0 mt-2 w-[320px] sm:w-[360px] sneat-card rounded-[12px] shadow-xl overflow-hidden z-50">
                    <div className="px-4 py-2.5 border-b border-[#C2D5CE] dark:border-[#284756] flex items-center justify-between gap-2">
                      <div>
                        <p className="font-display font-semibold text-sm text-[#172B36] dark:text-[#F1F6F4]">
                          Pratinjau Role & Pengguna
                        </p>
                        <p className="text-xs text-[#3C5D68] dark:text-[#96B5AF]">
                          Simulasikan menu, hak akses & tampilan tanpa keluar akun.
                        </p>
                      </div>
                      {previewConfig && onStopPreview && (
                        <button
                          type="button"
                          onClick={() => {
                            onStopPreview();
                            setPreviewMenuOpen(false);
                          }}
                          className="px-2.5 py-1 rounded-md bg-[#FF9932]/25 text-[#172B36] dark:bg-[#FF9932] dark:text-[#172B36] text-xs font-semibold whitespace-nowrap cursor-pointer"
                        >
                          Akhiri
                        </button>
                      )}
                    </div>

                    <div className="px-3 pt-2.5 pb-2 border-b border-[#C2D5CE] dark:border-[#284756]">
                      <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#D9E8E2]/70 dark:bg-[#1F3845]">
                        <button
                          type="button"
                          onClick={() => setPreviewTab('role')}
                          className={`py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                            previewTab === 'role'
                              ? 'bg-white dark:bg-[#172B36] text-[#114C5A] dark:text-[#FFC801] shadow-xs'
                              : 'text-[#3C5D68] dark:text-[#96B5AF]'
                          }`}
                        >
                          Berdasarkan Role
                        </button>
                        <button
                          type="button"
                          onClick={() => setPreviewTab('user')}
                          className={`py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                            previewTab === 'user'
                              ? 'bg-white dark:bg-[#172B36] text-[#114C5A] dark:text-[#FFC801] shadow-xs'
                              : 'text-[#3C5D68] dark:text-[#96B5AF]'
                          }`}
                        >
                          Pengguna ({staffUsers.length})
                        </button>
                      </div>
                    </div>

                    {previewTab === 'role' ? (
                      <div className="max-h-72 overflow-y-auto divide-y divide-[#C2D5CE] dark:divide-[#284756]">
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
                              className={`w-full px-4 py-2 text-left transition-colors cursor-pointer flex items-start justify-between gap-2 ${
                                isCurrent
                                  ? 'bg-[#D9E8E2] dark:bg-[#114C5A]/55'
                                  : 'hover:bg-[#E5EFEA] dark:hover:bg-[#1F3845]'
                              }`}
                            >
                              <div className="min-w-0">
                                <p className="text-sm font-semibold text-[#172B36] dark:text-[#F1F6F4]">
                                  {opt.label}
                                </p>
                                <p className="text-xs text-[#3C5D68] dark:text-[#96B5AF] mt-0.5">
                                  {opt.summary}
                                </p>
                              </div>
                              {isCurrent && (
                                <span className="text-xs font-semibold text-[#114C5A] dark:text-[#FFC801] shrink-0">
                                  Aktif
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <div>
                        <div className="p-2.5 border-b border-[#C2D5CE] dark:border-[#284756]">
                          <input
                            type="text"
                            value={previewUserSearch}
                            onChange={(e) => setPreviewUserSearch(e.target.value)}
                            placeholder="Cari nama, email, atau role..."
                            className="w-full px-2.5 py-1.5 text-xs rounded-lg sneat-input"
                          />
                        </div>
                        <div className="max-h-64 overflow-y-auto divide-y divide-[#C2D5CE] dark:divide-[#284756]">
                          {filteredPreviewUsers.length === 0 ? (
                            <div className="px-4 py-6 text-center text-xs text-[#3C5D68] dark:text-[#96B5AF]">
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
                                      ? 'bg-[#D9E8E2] dark:bg-[#114C5A]/55'
                                      : 'hover:bg-[#E5EFEA] dark:hover:bg-[#1F3845]'
                                  }`}
                                >
                                  <div className="min-w-0">
                                    <p className="text-sm font-semibold text-[#172B36] dark:text-[#F1F6F4] truncate">
                                      {u.displayName}
                                    </p>
                                    <p className="text-xs text-[#3C5D68] dark:text-[#96B5AF] truncate">
                                      {getRoleLabel(u.role)} · {u.email}
                                    </p>
                                  </div>
                                  <span className="text-xs font-semibold text-[#114C5A] dark:text-[#FFC801] shrink-0">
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
                      <div className="p-3 border-t border-[#C2D5CE] dark:border-[#284756] bg-[#D9E8E2]/55 dark:bg-[#1F3845]/80 space-y-1">
                        <label className="block text-xs font-semibold text-[#3C5D68] dark:text-[#D9E8E2]">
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

            {/* Font Scale Switcher (A- / A / A+) */}
            <div
              role="group"
              aria-label="Pengatur ukuran font"
              className="inline-flex items-center rounded-lg border border-[#9CB8AE] dark:border-[#3A6173] bg-[#FFFFFF] dark:bg-[#1F3845] overflow-hidden shrink-0"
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
                      idx > 0 ? 'border-l border-[#C2D5CE] dark:border-[#3A6173]' : ''
                    } ${
                      isSelected
                        ? 'bg-[#114C5A] text-[#F1F6F4] dark:bg-[#FFC801] dark:text-[#172B36]'
                        : 'bg-[#FFFFFF] text-[#172B36] hover:bg-[#D9E8E2] dark:bg-[#1F3845] dark:text-[#D9E8E2] dark:hover:bg-[#254352]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            {/* Light / Dark Mode Toggle */}
            <button
              type="button"
              onClick={onToggleDark}
              aria-label={isDark ? 'Aktifkan Light Mode' : 'Aktifkan Dark Mode'}
              title={isDark ? 'Beralih ke Light Mode' : 'Beralih ke Dark Mode'}
              className="p-1.5 rounded-lg text-[#3C5D68] dark:text-[#D9E8E2] hover:bg-[#D9E8E2] dark:hover:bg-[#1F3845] transition-colors cursor-pointer shrink-0"
            >
              {isDark ? (
                <Sun className="w-[18px] h-[18px] text-[#FFC801]" />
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
                  className="relative p-2 rounded-lg text-[#3C5D68] dark:text-[#D9E8E2] hover:bg-[#D9E8E2] dark:hover:bg-[#1F3845] transition-colors cursor-pointer"
                >
                  <Bell className="w-[18px] h-[18px]" />
                  {totalNotifCount > 0 && (
                    <span className="absolute top-1 right-1 min-w-[16px] h-4 px-1 rounded-full bg-[#FF9932] text-[#172B36] text-[10px] font-bold flex items-center justify-center tabular-nums leading-none">
                      {totalNotifCount > 99 ? '99+' : totalNotifCount}
                    </span>
                  )}
                </button>

                {notifOpen && (
                  <div className="absolute right-0 mt-2 w-80 sneat-card rounded-[12px] shadow-xl overflow-hidden z-50">
                    <div className="px-4 py-3 border-b border-[#C2D5CE] dark:border-[#284756] flex items-center justify-between">
                      <span className="font-display font-semibold text-sm text-[#172B36] dark:text-[#F1F6F4]">
                        Notifikasi Penilaian
                      </span>
                      <span className="text-xs font-semibold text-[#114C5A] dark:text-[#FFC801] tabular-nums">
                        {totalNotifCount} aktif
                      </span>
                    </div>

                    <div className="divide-y divide-[#C2D5CE] dark:divide-[#284756] max-h-80 overflow-y-auto">
                      {canGrade && pendingGradingCount > 0 && (
                        <button
                          type="button"
                          onClick={() => navigateTo('grading', 'grading')}
                          className="w-full px-4 py-2.5 text-left hover:bg-[#E5EFEA] dark:hover:bg-[#1F3845] transition-colors cursor-pointer"
                        >
                          <p className="text-sm font-semibold text-[#172B36] dark:text-[#F1F6F4]">
                            {pendingGradingCount} Nilai Ekskul Menunggu Finalisasi
                          </p>
                          <p className="text-xs text-[#3C5D68] dark:text-[#96B5AF] mt-0.5">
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
                          className="w-full px-4 py-2.5 text-left hover:bg-[#E5EFEA] dark:hover:bg-[#1F3845] transition-colors cursor-pointer"
                        >
                          <p className="text-sm font-semibold text-[#172B36] dark:text-[#F1F6F4]">
                            {pendingKokurikulerCount} Capaian Kokurikuler Berstatus Draf
                          </p>
                          <p className="text-xs text-[#3C5D68] dark:text-[#96B5AF] mt-0.5">
                            Tinjau dimensi & catatan proses pada Management Kokurikuler.
                          </p>
                        </button>
                      )}

                      {finalizedReportsCount > 0 && (
                        <button
                          type="button"
                          onClick={() => navigateTo('reports', 'reports_ekskul')}
                          className="w-full px-4 py-2.5 text-left hover:bg-[#E5EFEA] dark:hover:bg-[#1F3845] transition-colors cursor-pointer"
                        >
                          <p className="text-sm font-semibold text-[#172B36] dark:text-[#F1F6F4]">
                            {finalizedReportsCount} Laporan Nilai Siap Cetak
                          </p>
                          <p className="text-xs text-[#3C5D68] dark:text-[#96B5AF] mt-0.5">
                            Buka menu Cetak Laporan untuk unduh PDF atau Excel.
                          </p>
                        </button>
                      )}

                      {totalNotifCount === 0 && finalizedReportsCount === 0 && (
                        <div className="px-4 py-6 text-center text-xs text-[#3C5D68] dark:text-[#96B5AF]">
                          Tidak ada pengingat penilaian tertunda pada semester aktif.
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* User Profile Dropdown */}
            <div
              className="relative pl-2 border-l border-[#C2D5CE] dark:border-[#284756]"
              ref={profileDropdownRef}
            >
              <button
                type="button"
                onClick={() => setProfileMenuOpen((prev) => !prev)}
                aria-expanded={profileMenuOpen}
                aria-haspopup="menu"
                className="flex items-center gap-2 py-1 px-1.5 rounded-lg hover:bg-[#D9E8E2] dark:hover:bg-[#1F3845] transition-colors cursor-pointer"
              >
                <div className="w-8 h-8 rounded-lg bg-[#114C5A] text-[#FFC801] dark:bg-[#FFC801] dark:text-[#172B36] flex items-center justify-center text-xs font-bold shrink-0 shadow-xs">
                  {initials || 'PG'}
                </div>
                <div className="hidden md:block text-left leading-tight">
                  <p className="text-sm font-semibold text-[#172B36] dark:text-[#F1F6F4] whitespace-nowrap max-w-[160px] truncate">
                    {user.displayName}
                  </p>
                  <p className="text-xs text-[#3C5D68] dark:text-[#96B5AF] whitespace-nowrap">
                    {getRoleLabel(user.role)}
                  </p>
                </div>
                <ChevronDown className="w-3.5 h-3.5 text-[#3C5D68] dark:text-[#96B5AF] shrink-0" />
              </button>

              {profileMenuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 mt-2 w-64 sneat-card rounded-[12px] shadow-xl py-1.5 z-50"
                >
                  <div className="px-4 py-2.5 border-b border-[#C2D5CE] dark:border-[#284756]">
                    <p className="text-sm font-semibold text-[#172B36] dark:text-[#F1F6F4] truncate">
                      {user.displayName}
                    </p>
                    <p className="text-xs text-[#3C5D68] dark:text-[#96B5AF] truncate mt-0.5">
                      {user.email}
                    </p>
                    <p className="text-xs font-semibold text-[#114C5A] dark:text-[#FFC801] mt-1 tabular-nums">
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
                        className="w-full flex items-center gap-2.5 px-4 py-1.5 text-sm font-medium text-[#1D3542] dark:text-[#D9E8E2] hover:bg-[#E5EFEA] dark:hover:bg-[#1F3845] cursor-pointer"
                      >
                        <Settings className="w-4 h-4 text-[#3C5D68] dark:text-[#96B5AF]" />
                        <span>Pengaturan & Profil Sekolah</span>
                      </button>
                    )}

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        onToggleDark();
                        setProfileMenuOpen(false);
                      }}
                      className="w-full flex items-center gap-2.5 px-4 py-1.5 text-sm font-medium text-[#1D3542] dark:text-[#D9E8E2] hover:bg-[#E5EFEA] dark:hover:bg-[#1F3845] cursor-pointer"
                    >
                      {isDark ? (
                        <Sun className="w-4 h-4 text-[#FFC801]" />
                      ) : (
                        <Moon className="w-4 h-4 text-[#3C5D68]" />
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
                        className="w-full flex items-center gap-2.5 px-4 py-1.5 text-sm font-medium text-[#1D3542] dark:text-[#D9E8E2] hover:bg-[#E5EFEA] dark:hover:bg-[#1F3845] cursor-pointer"
                      >
                        <Eye className="w-4 h-4 text-[#114C5A] dark:text-[#FFC801]" />
                        <span>Pratinjau Role / Pengguna</span>
                      </button>
                    )}

                    {canViewPortal && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => navigateTo('student_portal', 'student_portal')}
                        className="w-full flex items-center gap-2.5 px-4 py-1.5 text-sm font-medium text-[#1D3542] dark:text-[#D9E8E2] hover:bg-[#E5EFEA] dark:hover:bg-[#1F3845] cursor-pointer"
                      >
                        <UserCheck className="w-4 h-4 text-[#3C5D68] dark:text-[#96B5AF]" />
                        <span>Portal Siswa & Orang Tua</span>
                      </button>
                    )}
                  </div>

                  <div className="pt-1 border-t border-[#C2D5CE] dark:border-[#284756]">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setProfileMenuOpen(false);
                        onSignOut();
                      }}
                      className="w-full flex items-center gap-2.5 px-4 py-1.5 text-sm font-semibold text-[#DC2626] dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/15 cursor-pointer"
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

        {/* Main Scroll Content + Sneat Footer */}
        <main className="flex-1 w-full min-w-0 max-w-[1440px] mx-auto px-3 sm:px-5 lg:px-6 pt-4 pb-5 flex flex-col justify-between gap-4">
          <div className="space-y-3.5 min-w-0">
            {activeTab !== 'dashboard' && (
              <div className="no-print flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 px-0.5">
                <h1 className="font-display font-bold text-xl text-[#172B36] dark:text-[#F1F6F4] leading-tight">
                  {activeTab === 'students'
                    ? 'Data Peserta Didik'
                    : activeTab === 'extracurriculars'
                    ? 'Daftar Ekstrakurikuler & Pembina'
                    : activeTab === 'attendance'
                    ? 'Presensi Latihan Ekstrakurikuler'
                    : activeTab === 'grading'
                    ? 'Input Nilai Ekstrakurikuler'
                    : activeTab === 'reports'
                    ? 'Rekap & Rapor Ekstrakurikuler'
                    : activeTab === 'academic'
                    ? kokurikulerSubTab === 'projects'
                      ? 'Kegiatan & Target Capaian Kokurikuler'
                      : kokurikulerSubTab === 'reports'
                      ? 'Rekap & Rapor Kokurikuler'
                      : 'Input Nilai Kokurikuler'
                    : activeTab === 'student_portal'
                    ? 'Portal Siswa & Orang Tua'
                    : activeTab === 'reset_data'
                    ? 'Reset Data Uji Coba'
                    : 'Pengaturan Sekolah & Hak Akses'}
                </h1>
                <p className="text-xs text-[#3C5D68] dark:text-[#96B5AF] tabular-nums shrink-0">
                  {schoolHeader.schoolName} · {activePeriod.name}
                </p>
              </div>
            )}

            {canPreviewRoles && previewConfig && onStartPreview && onStopPreview && (
              <div className="no-print sneat-card rounded-[12px] px-4 py-2.5 border border-[#114C5A]/35 dark:border-[#FFC801]/45 bg-[#D9E8E2]/65 dark:bg-[#114C5A]/55 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="flex items-start sm:items-center gap-3 min-w-0">
                  <div className="w-8 h-8 rounded-[10px] bg-[#114C5A] text-[#FFC801] dark:bg-[#FFC801] dark:text-[#172B36] flex items-center justify-center shrink-0">
                    <Eye className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#114C5A] dark:text-[#FFC801]">
                      Mode Pratinjau Aktif · {previewConfig.mode === 'user' ? 'Pengguna Terdaftar' : 'Simulasi Role'}
                    </p>
                    <p className="text-sm font-bold text-[#172B36] dark:text-[#F1F6F4] truncate">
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
                    className="px-2.5 py-1 text-xs font-semibold rounded-lg sneat-input cursor-pointer"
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
                      className="px-2.5 py-1 text-xs font-medium rounded-lg sneat-input max-w-[220px] cursor-pointer"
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
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#114C5A] hover:bg-[#0D3C47] text-[#F1F6F4] dark:bg-[#FFC801] dark:hover:bg-[#E5B400] dark:text-[#172B36] text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Akhiri Pratinjau</span>
                  </button>
                </div>
              </div>
            )}

            <div className="min-w-0">{children}</div>
          </div>

          <footer className="no-print sneat-card rounded-[12px] px-4 sm:px-5 py-3 flex flex-col md:flex-row md:items-center justify-between gap-2.5 text-xs text-[#3C5D68] dark:text-[#96B5AF]">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0">
              <span className="font-display font-bold text-[#172B36] dark:text-[#F1F6F4]">
                SIP-EXSnCO
              </span>
              <span aria-hidden="true" className="hidden xl:inline text-[#9CB8AE]">·</span>
              <span className="hidden xl:inline text-[#3C5D68] dark:text-[#96B5AF]">
                Sistem Informasi Penilaian Ekstrakurikuler Dan Kokurikuler
              </span>
              <span aria-hidden="true" className="text-[#9CB8AE]">·</span>
              <span>
                © {new Date().getFullYear()} {schoolHeader.schoolName}
              </span>
              <span aria-hidden="true" className="text-[#9CB8AE]">·</span>
              <span className="font-semibold text-[#114C5A] dark:text-[#FFC801] tabular-nums">
                {activePeriod.name}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setGuideModalOpen(true)}
                className="font-medium text-[#1D3542] dark:text-[#D9E8E2] hover:text-[#114C5A] dark:hover:text-[#FFC801] hover:underline transition-colors cursor-pointer"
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
                className="font-medium text-[#1D3542] dark:text-[#D9E8E2] hover:text-[#114C5A] dark:hover:text-[#FFC801] hover:underline transition-colors cursor-pointer"
              >
                Format Laporan
              </button>
              <button
                type="button"
                onClick={() => setHelpModalOpen(true)}
                className="font-medium text-[#1D3542] dark:text-[#D9E8E2] hover:text-[#114C5A] dark:hover:text-[#FFC801] hover:underline transition-colors cursor-pointer"
              >
                Bantuan
              </button>
            </div>
          </footer>
        </main>
      </div>

      {/* Modal: Panduan Penilaian */}
      {guideModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#172B36]/60 backdrop-blur-[1px]">
          <div className="sneat-card w-full max-w-lg rounded-[12px] overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#C2D5CE] dark:border-[#284756] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <BookOpenCheck className="w-4 h-4 text-[#114C5A] dark:text-[#FFC801]" />
                <h2 className="font-display font-semibold text-base text-[#172B36] dark:text-[#F1F6F4]">
                  Panduan Penilaian SIP-EXSnCO
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setGuideModalOpen(false)}
                aria-label="Tutup panduan"
                className="p-1 rounded-lg text-[#3C5D68] hover:bg-[#D9E8E2] dark:hover:bg-[#1F3845] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3.5 text-sm text-[#1D3542] dark:text-[#D9E8E2]">
              <div>
                <p className="font-semibold text-[#172B36] dark:text-[#F1F6F4]">
                  1. Skala Nilai Ekstrakurikuler
                </p>
                <p className="text-xs text-[#3C5D68] dark:text-[#96B5AF] mt-1">
                  A (Sangat Berkembang: 90–100) · B (Berkembang: 80–89) · C (Cukup Berkembang: 70–79) · D (Mulai Berkembang: &lt;70).
                  Pembina dapat menilai berbasis indikator angka atau langsung predikat rapor.
                </p>
              </div>
              <div>
                <p className="font-semibold text-[#172B36] dark:text-[#F1F6F4]">
                  2. Alur Finalisasi Rapor
                </p>
                <p className="text-xs text-[#3C5D68] dark:text-[#96B5AF] mt-1">
                  Simpan sebagai <strong>Draft</strong> selama masa penilaian berjalan, lalu klik{' '}
                  <strong>Finalisasi</strong> setelah nilai, presensi H/S/I/A, dan deskripsi capaian lengkap agar laporan siap dicetak.
                </p>
              </div>
              <div>
                <p className="font-semibold text-[#172B36] dark:text-[#F1F6F4]">
                  3. Skala Kokurikuler (e-Rapor)
                </p>
                <p className="text-xs text-[#3C5D68] dark:text-[#96B5AF] mt-1">
                  BB (Belum Berkembang) · MB (Mulai Berkembang) · BSH (Berkembang Sesuai Harapan) · SB (Sangat Berkembang).
                </p>
              </div>
            </div>
            <div className="px-5 py-3 border-t border-[#C2D5CE] dark:border-[#284756] flex justify-end">
              <button
                type="button"
                onClick={() => setGuideModalOpen(false)}
                className="px-4 py-1.5 rounded-lg bg-[#114C5A] hover:bg-[#0D3C47] text-[#F1F6F4] dark:bg-[#FFC801] dark:hover:bg-[#E5B400] dark:text-[#172B36] text-xs font-semibold cursor-pointer"
              >
                Mengerti
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Bantuan & Kontak Sekolah */}
      {helpModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#172B36]/60 backdrop-blur-[1px]">
          <div className="sneat-card w-full max-w-md rounded-[12px] overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#C2D5CE] dark:border-[#284756] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <HelpCircle className="w-4 h-4 text-[#114C5A] dark:text-[#FFC801]" />
                <h2 className="font-display font-semibold text-base text-[#172B36] dark:text-[#F1F6F4]">
                  Bantuan & Informasi Sekolah
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setHelpModalOpen(false)}
                aria-label="Tutup bantuan"
                className="p-1 rounded-lg text-[#3C5D68] hover:bg-[#D9E8E2] dark:hover:bg-[#1F3845] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs text-[#1D3542] dark:text-[#D9E8E2]">
              <p className="font-semibold text-sm text-[#172B36] dark:text-[#F1F6F4]">
                {schoolHeader.schoolName}
              </p>
              <p className="flex items-start gap-2 text-[#3C5D68] dark:text-[#96B5AF]">
                <MapPin className="w-4 h-4 text-[#114C5A] dark:text-[#FFC801] shrink-0 mt-0.5" />
                <span>{schoolHeader.address}</span>
              </p>
              <p className="flex items-center gap-2 tabular-nums">
                <Phone className="w-4 h-4 text-[#114C5A] dark:text-[#FFC801] shrink-0" />
                <span>{schoolHeader.phone}</span>
              </p>
              <p className="flex items-center gap-2">
                <Mail className="w-4 h-4 text-[#114C5A] dark:text-[#FFC801] shrink-0" />
                <span>{schoolHeader.email}</span>
              </p>
              <p className="flex items-center gap-2">
                <Globe className="w-4 h-4 text-[#114C5A] dark:text-[#FFC801] shrink-0" />
                <span>{schoolHeader.website}</span>
              </p>
            </div>
            <div className="px-5 py-3 border-t border-[#C2D5CE] dark:border-[#284756] flex justify-end">
              <button
                type="button"
                onClick={() => setHelpModalOpen(false)}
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
