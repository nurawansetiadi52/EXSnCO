import {
  ActiveTab,
  Extracurricular,
  KokurikulerProject,
  KokurikulerSubTab,
  UserProfile,
  UserRole,
} from '../types/domain';

export interface RolePolicySummary {
  role: UserRole;
  label: string;
  shortLabel: string;
  capacitySummary: string;
  ekskulAccess: string;
  kokurikulerAccess: string;
  studentsAccess: string;
  reportsAccess: string;
  systemAccess: string;
}

export const ROLE_LABELS: Record<UserRole, string> = {
  super_admin: 'Super Admin',
  admin: 'Admin Sekolah',
  extracurricular_division: 'Koordinator Ekstrakurikuler',
  national_curriculum_manager: 'Supervisor Kurikulum',
  pembina: 'Guru / Pembina Ekskul',
  wali_kelas: 'Wali Kelas',
  siswa: 'Siswa / Orang Tua',
};

export const ROLE_ACCESS_MATRIX: RolePolicySummary[] = [
  {
    role: 'super_admin',
    label: 'Super Admin',
    shortLabel: 'Super Admin',
    capacitySummary:
      'Otoritas tertinggi sistem, kendali penuh seluruh modul, pengelolaan role Super Admin, dan hak eksklusif Reset Data Uji Coba.',
    ekskulAccess: 'Penuh (Semua unit, presensi, nilai & buka kunci Final)',
    kokurikulerAccess: 'Penuh (Semua kegiatan, nilai & buka kunci Final)',
    studentsAccess: 'Penuh (Tambah, impor, ubah, hapus & ekspor)',
    reportsAccess: 'Penuh (Semua rekap, rapor siswa, KPI & penandatangan)',
    systemAccess: 'Penuh + Eksklusif: Menu Reset Data Uji Coba & Kelola Super Admin',
  },
  {
    role: 'admin',
    label: 'Admin Sekolah',
    shortLabel: 'Admin',
    capacitySummary:
      'Pengendali operasional konfigurasi sekolah, periode, RBAC pengguna, dan seluruh manajemen tanpa hak reset data uji coba.',
    ekskulAccess: 'Penuh (Semua unit, presensi, nilai & buka kunci Final)',
    kokurikulerAccess: 'Penuh (Semua kegiatan, nilai & buka kunci Final)',
    studentsAccess: 'Penuh (Tambah, impor, ubah, hapus & ekspor)',
    reportsAccess: 'Penuh (Semua rekap, rapor siswa & penandatangan)',
    systemAccess: 'Penuh (Identitas sekolah, periode, hak akses & pratinjau; tanpa Reset Data Uji Coba)',
  },
  {
    role: 'extracurricular_division',
    label: 'Koordinator Ekstrakurikuler',
    shortLabel: 'Koordinator Ekskul',
    capacitySummary: 'Koordinator operasional seluruh unit ekstrakurikuler, master peserta didik, dan kokurikuler.',
    ekskulAccess: 'Penuh (Semua unit, tetapkan pembina, presensi, nilai & buka kunci)',
    kokurikulerAccess: 'Penuh (Semua kegiatan, nilai & buka kunci Final)',
    studentsAccess: 'Kelola (Tambah, impor, ubah, hapus buatan sendiri & ekspor)',
    reportsAccess: 'Penuh (Semua rekap & penandatangan Koordinator)',
    systemAccess: 'Baca Saja Identitas Sekolah & Periode (Tanpa Hak Akses)',
  },
  {
    role: 'national_curriculum_manager',
    label: 'Supervisor Kurikulum',
    shortLabel: 'Supervisor',
    capacitySummary: 'Pengawas mutu kurikulum & penjaminan capaian dengan akses baca saja (Read-Only).',
    ekskulAccess: 'Baca Saja Daftar Ekskul (Tanpa Presensi & Input Nilai)',
    kokurikulerAccess: 'Baca Saja Kegiatan & Rekap (Tanpa Input Penilaian)',
    studentsAccess: 'Baca Saja & Ekspor Data Siswa',
    reportsAccess: 'Baca Saja Semua Rekap & Penandatangan Supervisor',
    systemAccess: 'Baca Saja Identitas Sekolah & Periode (Tanpa Hak Akses)',
  },
  {
    role: 'pembina',
    label: 'Guru / Pembina Ekskul',
    shortLabel: 'Pembina',
    capacitySummary: 'Pengelola unit ekstrakurikuler binaan sendiri (presensi & nilai) serta fasilitator projeknya.',
    ekskulAccess: 'Terbatas Unit Binaan (Ubah, presensi & nilai unit sendiri)',
    kokurikulerAccess: 'Terbatas Kegiatan Diampu (Ubah & nilai projek sendiri)',
    studentsAccess: 'Baca Saja & Ekspor Direktori Siswa',
    reportsAccess: 'Tercakup Unit Binaan Sendiri (PDF & Excel)',
    systemAccess: 'Tidak Ada Akses Pengaturan Sistem',
  },
  {
    role: 'wali_kelas',
    label: 'Wali Kelas',
    shortLabel: 'Wali Kelas',
    capacitySummary: 'Fokus manajemen & penilaian kokurikuler serta pantau rekap siswa pada kelas binaan.',
    ekskulAccess: 'Baca Saja Daftar Ekskul (Tanpa Presensi & Input Nilai)',
    kokurikulerAccess: 'Kelola & Nilai Kegiatan (Tercakup Kelas Binaan bila diatur)',
    studentsAccess: 'Baca Saja & Ekspor (Tercakup Kelas Binaan bila diatur)',
    reportsAccess: 'Baca Saja Rekap & Rapor (Tercakup Kelas Binaan bila diatur)',
    systemAccess: 'Tidak Ada Akses Pengaturan Sistem',
  },
  {
    role: 'siswa',
    label: 'Siswa / Orang Tua',
    shortLabel: 'Siswa / Ortu',
    capacitySummary: 'Portal baca saja rapor ekstrakurikuler dan kokurikuler siswa tertaut.',
    ekskulAccess: 'Portal Baca Saja (Nilai & daftar ekskul aktif)',
    kokurikulerAccess: 'Portal Baca Saja (Capaian dimensi & catatan proses)',
    studentsAccess: 'Hanya Profil Siswa Tertaut',
    reportsAccess: 'Lihat Rapor Pribadi di Portal',
    systemAccess: 'Tidak Ada Akses Pengaturan Sistem',
  },
];

export function getRoleDisplayLabel(role: UserRole): string {
  return ROLE_LABELS[role] || 'Pembina Ekskul';
}

export function isSuperAdmin(role: UserRole): boolean {
  return role === 'super_admin';
}

export function isAdminRole(role: UserRole): boolean {
  return role === 'super_admin' || role === 'admin';
}

export function canResetTrialData(user: Pick<UserProfile, 'role'>): boolean {
  return user.role === 'super_admin';
}

export function canAccessResetTrialData(role: UserRole): boolean {
  return role === 'super_admin';
}

export function isSchoolCoordinator(role: UserRole): boolean {
  return isAdminRole(role) || role === 'extracurricular_division';
}

export function isReadOnlySupervisor(role: UserRole): boolean {
  return role === 'national_curriculum_manager';
}

export function canAccessTab(
  role: UserRole,
  tab: ActiveTab,
  subTab?: KokurikulerSubTab
): boolean {
  if (role === 'siswa') {
    return tab === 'student_portal' || tab === 'user_guide';
  }

  switch (tab) {
    case 'dashboard':
    case 'students':
    case 'extracurriculars':
    case 'reports':
    case 'user_guide':
      return true;
    case 'student_portal':
      return isAdminRole(role);
    case 'attendance':
    case 'grading':
      return isAdminRole(role) || role === 'extracurricular_division' || role === 'pembina';
    case 'academic':
      if (subTab === 'grading') {
        return role !== 'national_curriculum_manager';
      }
      return true;
    case 'settings':
      return (
        isAdminRole(role) ||
        role === 'extracurricular_division' ||
        role === 'national_curriculum_manager'
      );
    case 'signature_stamp':
      return (
        isAdminRole(role) ||
        role === 'extracurricular_division' ||
        role === 'national_curriculum_manager'
      );
    case 'reset_data':
      return isSuperAdmin(role);
    default:
      return false;
  }
}

export function canEditSignatureStamp(role: UserRole): boolean {
  return isAdminRole(role) || role === 'extracurricular_division';
}

export function canAccessSettingsAccessTab(role: UserRole): boolean {
  return isAdminRole(role);
}

export function canManageMasterStudents(user: UserProfile): boolean {
  return isAdminRole(user.role) || user.role === 'extracurricular_division';
}

export function canManageAllExtracurriculars(user: UserProfile): boolean {
  return isAdminRole(user.role) || user.role === 'extracurricular_division';
}

export function canCreateExtracurricular(user: UserProfile): boolean {
  return (
    isAdminRole(user.role) ||
    user.role === 'extracurricular_division' ||
    user.role === 'pembina'
  );
}

export function isPembinaOfEkskul(
  user: UserProfile,
  ekskul?: Pick<Extracurricular, 'pembinaUid' | 'createdByUid' | 'pembinaEmail'> | null
): boolean {
  if (!ekskul) return false;
  if (canManageAllExtracurriculars(user)) return true;
  if (user.role !== 'pembina') return false;
  return (
    ekskul.pembinaUid === user.uid ||
    ekskul.createdByUid === user.uid ||
    (Boolean(ekskul.pembinaEmail) &&
      ekskul.pembinaEmail.toLowerCase() === user.email.toLowerCase())
  );
}

export function canEditEkskulItem(
  user: UserProfile,
  ekskul: Pick<Extracurricular, 'pembinaUid' | 'createdByUid' | 'pembinaEmail'>
): boolean {
  if (canManageAllExtracurriculars(user)) return true;
  if (user.role !== 'pembina') return false;
  return isPembinaOfEkskul(user, ekskul);
}

export function canDeleteEkskulItem(
  user: UserProfile,
  ekskul: Pick<Extracurricular, 'createdByUid'>
): boolean {
  if (canManageAllExtracurriculars(user)) return true;
  if (user.role !== 'pembina') return false;
  return ekskul.createdByUid === user.uid;
}

export function canWriteEkskulGrading(user: UserProfile): boolean {
  return (
    isAdminRole(user.role) ||
    user.role === 'extracurricular_division' ||
    user.role === 'pembina'
  );
}

export function canWriteKokurikuler(user: UserProfile): boolean {
  return (
    isAdminRole(user.role) ||
    user.role === 'extracurricular_division' ||
    user.role === 'pembina' ||
    user.role === 'wali_kelas'
  );
}

export function canEditKokurikulerProject(
  user: UserProfile,
  project: Pick<KokurikulerProject, 'facilitatorUid' | 'createdByUid' | 'facilitatorEmail'>
): boolean {
  if (isAdminRole(user.role) || user.role === 'extracurricular_division') return true;
  if (user.role !== 'pembina' && user.role !== 'wali_kelas') return false;
  return (
    project.facilitatorUid === user.uid ||
    project.createdByUid === user.uid ||
    (Boolean(project.facilitatorEmail) &&
      project.facilitatorEmail.toLowerCase() === user.email.toLowerCase())
  );
}

export function getAccessibleExtracurriculars(
  user: UserProfile,
  extracurriculars: Extracurricular[]
): Extracurricular[] {
  if (canManageAllExtracurriculars(user)) return extracurriculars;
  if (user.role === 'pembina') {
    return extracurriculars.filter((ek) => isPembinaOfEkskul(user, ek));
  }
  return [];
}

export function getNormalizedAssignedClass(user: UserProfile): string {
  return user.role === 'wali_kelas' ? (user.assignedClass || '').trim() : '';
}
