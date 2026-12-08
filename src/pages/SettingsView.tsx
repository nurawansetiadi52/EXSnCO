import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Check, Eye, Lock, Plus, RotateCcw, ShieldCheck, X } from 'lucide-react';
import { SchoolLogo } from '../components/SchoolLogo';
import { DEFAULT_SCHOOL_IDENTITY } from '../constants/school';
import {
  activateAcademicPeriod,
  fetchAllUsers,
  saveAcademicPeriod,
  saveSchoolSetting,
  updateUserAccessByAdmin,
  type AdminResetScope,
  type AdminResetSummary,
} from '../services/firestoreService';
import { AcademicPeriod, SchoolSetting, Student, UserProfile, UserRole } from '../types/domain';
import { normalizeClassLabel } from '../utils/kokurikuler';
import { ROLE_ACCESS_MATRIX } from '../utils/rbac';

interface SettingsResetDataCounts {
  students: number;
  extracurriculars: number;
  enrollments: number;
  kokurikulerProjects: number;
  kokurikulerAssessments: number;
  classes: number;
  subjects: number;
  teacherAssignments: number;
}

interface SettingsViewProps {
  user: UserProfile;
  schoolSetting: SchoolSetting | null;
  periods: AcademicPeriod[];
  activePeriod: AcademicPeriod;
  students: Student[];
  canResetAllData?: boolean;
  dataCounts?: SettingsResetDataCounts;
  onResetAllInputData?: (scope: AdminResetScope) => Promise<AdminResetSummary>;
  onRefreshCore: () => Promise<void>;
  onPreviewUser?: (target: UserProfile) => void;
  onNotify: (msg: string) => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  user,
  schoolSetting,
  periods,
  activePeriod,
  students,
  canResetAllData = false,
  dataCounts,
  onResetAllInputData,
  onRefreshCore,
  onPreviewUser,
  onNotify,
}) => {
  const isAdmin = user.role === 'admin';
  const showResetSection = isAdmin && canResetAllData && Boolean(onResetAllInputData);

  const [schoolName, setSchoolName] = useState(
    schoolSetting?.schoolName || DEFAULT_SCHOOL_IDENTITY.schoolName
  );
  const [npsn, setNpsn] = useState(schoolSetting?.npsn || DEFAULT_SCHOOL_IDENTITY.npsn);
  const [principalName, setPrincipalName] = useState(
    schoolSetting?.principalName || DEFAULT_SCHOOL_IDENTITY.principalName
  );
  const [principalNbm, setPrincipalNbm] = useState(
    schoolSetting?.principalNbm || DEFAULT_SCHOOL_IDENTITY.principalNbm
  );
  const [coordinatorName, setCoordinatorName] = useState(
    schoolSetting?.coordinatorName || DEFAULT_SCHOOL_IDENTITY.defaultCoordinatorName
  );
  const [coordinatorNbm, setCoordinatorNbm] = useState(
    schoolSetting?.coordinatorNbm || DEFAULT_SCHOOL_IDENTITY.defaultCoordinatorNbm
  );
  const [curriculumManagerName, setCurriculumManagerName] = useState(
    schoolSetting?.curriculumManagerName || ''
  );
  const [curriculumManagerNbm, setCurriculumManagerNbm] = useState(
    schoolSetting?.curriculumManagerNbm || ''
  );
  const [address, setAddress] = useState(schoolSetting?.address || DEFAULT_SCHOOL_IDENTITY.address);
  const [phone, setPhone] = useState(schoolSetting?.phone || DEFAULT_SCHOOL_IDENTITY.phone);
  const [email, setEmail] = useState(schoolSetting?.email || DEFAULT_SCHOOL_IDENTITY.email);
  const [website, setWebsite] = useState(schoolSetting?.website || DEFAULT_SCHOOL_IDENTITY.website);
  const [savingSchool, setSavingSchool] = useState(false);

  const [year, setYear] = useState('2025/2026');
  const [semester, setSemester] = useState<'Ganjil' | 'Genap'>('Ganjil');
  const [savingPeriod, setSavingPeriod] = useState(false);

  const [staffList, setStaffList] = useState<UserProfile[]>([]);
  const [savingUid, setSavingUid] = useState<string | null>(null);

  const [resetScope, setResetScope] = useState<AdminResetScope>('all');
  const [resetModalOpen, setResetModalOpen] = useState(false);
  const [resetConfirmText, setResetConfirmText] = useState('');
  const [resettingData, setResettingData] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);
  const [lastResetSummary, setLastResetSummary] = useState<AdminResetSummary | null>(null);

  const availableClasses = useMemo(() => {
    const set = new Set<string>();
    for (const st of students) {
      const lbl = normalizeClassLabel(st.className);
      if (lbl && lbl !== '-') set.add(lbl);
    }
    return Array.from(set).sort((a, b) =>
      a.localeCompare(b, 'id', { numeric: true, sensitivity: 'base' })
    );
  }, [students]);

  useEffect(() => {
    if (schoolSetting) {
      setSchoolName(schoolSetting.schoolName || DEFAULT_SCHOOL_IDENTITY.schoolName);
      setNpsn(schoolSetting.npsn || DEFAULT_SCHOOL_IDENTITY.npsn);
      setPrincipalName(schoolSetting.principalName || DEFAULT_SCHOOL_IDENTITY.principalName);
      setPrincipalNbm(schoolSetting.principalNbm || DEFAULT_SCHOOL_IDENTITY.principalNbm);
      setCoordinatorName(
        schoolSetting.coordinatorName || DEFAULT_SCHOOL_IDENTITY.defaultCoordinatorName
      );
      setCoordinatorNbm(
        schoolSetting.coordinatorNbm || DEFAULT_SCHOOL_IDENTITY.defaultCoordinatorNbm
      );
      setCurriculumManagerName(schoolSetting.curriculumManagerName || '');
      setCurriculumManagerNbm(schoolSetting.curriculumManagerNbm || '');
      setAddress(schoolSetting.address || DEFAULT_SCHOOL_IDENTITY.address);
      setPhone(schoolSetting.phone || DEFAULT_SCHOOL_IDENTITY.phone);
      setEmail(schoolSetting.email || DEFAULT_SCHOOL_IDENTITY.email);
      setWebsite(schoolSetting.website || DEFAULT_SCHOOL_IDENTITY.website);
    }
  }, [schoolSetting]);

  useEffect(() => {
    if (isAdmin) {
      void fetchAllUsers().then(setStaffList);
    }
  }, [isAdmin]);

  const handleSaveSchool = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || !schoolName.trim()) return;
    setSavingSchool(true);
    try {
      await saveSchoolSetting(user.uid, {
        schoolName: schoolName.trim(),
        npsn: npsn.trim(),
        principalName: principalName.trim(),
        principalNbm: principalNbm.trim(),
        coordinatorName: coordinatorName.trim(),
        coordinatorNbm: coordinatorNbm.trim(),
        curriculumManagerName: curriculumManagerName.trim(),
        curriculumManagerNbm: curriculumManagerNbm.trim(),
        address: address.trim(),
        phone: phone.trim(),
        email: email.trim(),
        website: website.trim(),
        seeded: Boolean(schoolSetting?.seeded),
      });
      await onRefreshCore();
      onNotify('Profil identitas sekolah berhasil disimpan.');
    } finally {
      setSavingSchool(false);
    }
  };

  const handleSavePeriod = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || !year.trim()) return;
    setSavingPeriod(true);
    try {
      await saveAcademicPeriod(user.uid, {
        name: `${year.trim()} - Semester ${semester}`,
        year: year.trim(),
        semester,
        isActive: periods.length === 0,
        attendanceWeight: 30,
        practiceWeight: 40,
        attitudeWeight: 30,
      });
      await onRefreshCore();
      onNotify('Periode tahun ajaran & semester berhasil disimpan.');
    } finally {
      setSavingPeriod(false);
    }
  };

  const handleActivatePeriod = async (periodId: string) => {
    await activateAcademicPeriod(periodId, periods);
    await onRefreshCore();
    onNotify('Periode semester aktif berhasil diganti.');
  };

  const handleUpdateUser = async (
    target: UserProfile,
    role: UserRole,
    isApprovedStaff: boolean,
    assignedClass: string,
    studentId: string,
    nip: string
  ) => {
    setSavingUid(target.uid);
    try {
      await updateUserAccessByAdmin(
        target,
        role,
        isApprovedStaff,
        assignedClass,
        studentId,
        nip
      );

      // Sync Extracurricular Division / National Curriculum Manager identity to school profile for report signatures
      if (
        isApprovedStaff &&
        (role === 'extracurricular_division' || role === 'national_curriculum_manager')
      ) {
        const nextCoordinatorName =
          role === 'extracurricular_division' ? target.displayName : coordinatorName.trim();
        const nextCoordinatorNbm =
          role === 'extracurricular_division' ? nip.trim() : coordinatorNbm.trim();
        const nextManagerName =
          role === 'national_curriculum_manager'
            ? target.displayName
            : curriculumManagerName.trim();
        const nextManagerNbm =
          role === 'national_curriculum_manager' ? nip.trim() : curriculumManagerNbm.trim();

        await saveSchoolSetting(user.uid, {
          schoolName: schoolName.trim() || DEFAULT_SCHOOL_IDENTITY.schoolName,
          npsn: npsn.trim() || DEFAULT_SCHOOL_IDENTITY.npsn,
          principalName: principalName.trim() || DEFAULT_SCHOOL_IDENTITY.principalName,
          principalNbm: principalNbm.trim() || DEFAULT_SCHOOL_IDENTITY.principalNbm,
          coordinatorName: nextCoordinatorName,
          coordinatorNbm: nextCoordinatorNbm,
          curriculumManagerName: nextManagerName,
          curriculumManagerNbm: nextManagerNbm,
          address: address.trim() || DEFAULT_SCHOOL_IDENTITY.address,
          phone: phone.trim() || DEFAULT_SCHOOL_IDENTITY.phone,
          email: email.trim() || DEFAULT_SCHOOL_IDENTITY.email,
          website: website.trim() || DEFAULT_SCHOOL_IDENTITY.website,
          seeded: Boolean(schoolSetting?.seeded),
        });
        await onRefreshCore();
      }

      const updated = await fetchAllUsers();
      setStaffList(updated);
      onNotify(`Hak akses ${target.displayName} berhasil diperbarui.`);
    } finally {
      setSavingUid(null);
    }
  };

  const handleConfirmResetData = async () => {
    if (!showResetSection || !onResetAllInputData) return;
    if (resetConfirmText.trim().toUpperCase() !== 'RESET') {
      setResetError('Ketik kata RESET dengan benar untuk melanjutkan.');
      return;
    }

    setResettingData(true);
    setResetError(null);
    try {
      const summary = await onResetAllInputData(resetScope);
      setLastResetSummary(summary);
      setResetModalOpen(false);
      setResetConfirmText('');
      if (isAdmin) {
        const updatedUsers = await fetchAllUsers();
        setStaffList(updatedUsers);
      }
    } catch (err) {
      setResetError(
        err instanceof Error ? err.message : 'Gagal mereset data input. Silakan coba lagi.'
      );
    } finally {
      setResettingData(false);
    }
  };

  return (
    <div className="space-y-4">
      {!isAdmin && (
        <div className="sneat-card rounded-lg px-4 py-2.5 text-xs text-[#3C5D68] dark:text-[#D9E8E2] flex items-center gap-2">
          <Lock className="w-3.5 h-3.5 text-[#114C5A] dark:text-[#FFC801] shrink-0" />
          <span>
            Mode Baca Saja: Anda dapat meninjau identitas sekolah dan periode semester aktif. Perubahan konfigurasi sekolah dan manajemen hak akses hanya tersedia bagi Admin Sekolah.
          </span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* School Profile */}
        <div className="lg:col-span-5 sneat-card rounded-lg p-4">
          <h2 className="font-display font-semibold text-base text-[#172B36] dark:text-[#F1F6F4] mb-0.5">
            Identitas Sekolah
          </h2>
          <p className="text-xs text-[#3C5D68] dark:text-[#96B5AF] mb-3.5">
            Ditampilkan pada kepala cetak rapor dan laporan rekapitulasi.
          </p>

          <div className="mb-4 p-3 rounded-lg bg-[#F1F6F4] dark:bg-[#1F3845] border border-[#C2D5CE] dark:border-[#284756] flex items-start gap-3">
            <SchoolLogo size="md" />
            <div className="min-w-0 text-xs">
              <p className="font-display font-bold text-[#172B36] dark:text-[#F1F6F4] leading-snug">
                {schoolName}
              </p>
              <p className="text-xs text-[#3C5D68] dark:text-[#D9E8E2] mt-0.5 leading-snug">
                Alamat : {address}
              </p>
              <p className="text-xs text-[#3C5D68] dark:text-[#96B5AF] mt-0.5 tabular-nums">
                Telp/ WA : {phone} · Email : {email} · Web : {website}
              </p>
            </div>
          </div>

          <form onSubmit={handleSaveSchool} className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-[#172B36] dark:text-[#D9E8E2] mb-1">
                Nama Sekolah
              </label>
              <input
                type="text"
                required
                disabled={!isAdmin}
                maxLength={150}
                value={schoolName}
                onChange={(e) => setSchoolName(e.target.value)}
                className="w-full px-2.5 py-1.5 text-sm rounded-lg sneat-input disabled:opacity-60"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#172B36] dark:text-[#D9E8E2] mb-1">
                Alamat
              </label>
              <textarea
                rows={2}
                disabled={!isAdmin}
                maxLength={300}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="w-full px-2.5 py-1.5 text-sm rounded-lg sneat-input disabled:opacity-60"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#172B36] dark:text-[#D9E8E2] mb-1">
                  Telp / WA
                </label>
                <input
                  type="text"
                  disabled={!isAdmin}
                  maxLength={40}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-sm tabular-nums rounded-lg sneat-input disabled:opacity-60"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#172B36] dark:text-[#D9E8E2] mb-1">
                  Email
                </label>
                <input
                  type="email"
                  disabled={!isAdmin}
                  maxLength={120}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-sm rounded-lg sneat-input disabled:opacity-60"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#172B36] dark:text-[#D9E8E2] mb-1">
                  Website
                </label>
                <input
                  type="text"
                  disabled={!isAdmin}
                  maxLength={120}
                  value={website}
                  onChange={(e) => setWebsite(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-sm rounded-lg sneat-input disabled:opacity-60"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#172B36] dark:text-[#D9E8E2] mb-1">
                  NPSN
                </label>
                <input
                  type="text"
                  disabled={!isAdmin}
                  maxLength={30}
                  value={npsn}
                  onChange={(e) => setNpsn(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-sm tabular-nums rounded-lg sneat-input disabled:opacity-60"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#172B36] dark:text-[#D9E8E2] mb-1">
                  Nama Kepala Sekolah (Principal)
                </label>
                <input
                  type="text"
                  disabled={!isAdmin}
                  maxLength={120}
                  value={principalName}
                  onChange={(e) => setPrincipalName(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-sm rounded-lg sneat-input disabled:opacity-60"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#172B36] dark:text-[#D9E8E2] mb-1">
                  NBM / NIP Principal
                </label>
                <input
                  type="text"
                  disabled={!isAdmin}
                  maxLength={40}
                  value={principalNbm}
                  onChange={(e) => setPrincipalNbm(e.target.value)}
                  placeholder="NBM. 1310 4420"
                  className="w-full px-2.5 py-1.5 text-sm tabular-nums rounded-lg sneat-input disabled:opacity-60"
                />
              </div>
            </div>

            <div className="pt-2 border-t border-[#C2D5CE] dark:border-[#284756] space-y-3">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[#3C5D68] dark:text-[#96B5AF]">
                Penandatangan Laporan Rekap Semua Ekstrakurikuler
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#172B36] dark:text-[#D9E8E2] mb-1">
                    Extracurricular Division (Koordinator)
                  </label>
                  <input
                    type="text"
                    disabled={!isAdmin}
                    maxLength={120}
                    value={coordinatorName}
                    onChange={(e) => setCoordinatorName(e.target.value)}
                    placeholder="Nama Koordinator Ekskul"
                    className="w-full px-2.5 py-1.5 text-sm rounded-lg sneat-input disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#172B36] dark:text-[#D9E8E2] mb-1">
                    NBM / NIP Koordinator
                  </label>
                  <input
                    type="text"
                    disabled={!isAdmin}
                    maxLength={40}
                    value={coordinatorNbm}
                    onChange={(e) => setCoordinatorNbm(e.target.value)}
                    placeholder="NBM. 1310 4421"
                    className="w-full px-2.5 py-1.5 text-sm tabular-nums rounded-lg sneat-input disabled:opacity-60"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#172B36] dark:text-[#D9E8E2] mb-1">
                    National Curriculum Manager (Supervisor)
                  </label>
                  <input
                    type="text"
                    disabled={!isAdmin}
                    maxLength={120}
                    value={curriculumManagerName}
                    onChange={(e) => setCurriculumManagerName(e.target.value)}
                    placeholder="Nama National Curriculum Manager"
                    className="w-full px-2.5 py-1.5 text-sm rounded-lg sneat-input disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#172B36] dark:text-[#D9E8E2] mb-1">
                    NBM / NIP Supervisor
                  </label>
                  <input
                    type="text"
                    disabled={!isAdmin}
                    maxLength={40}
                    value={curriculumManagerNbm}
                    onChange={(e) => setCurriculumManagerNbm(e.target.value)}
                    placeholder="Opsional (NBM / NIP)"
                    className="w-full px-2.5 py-1.5 text-sm tabular-nums rounded-lg sneat-input disabled:opacity-60"
                  />
                </div>
              </div>
            </div>

            {isAdmin && (
              <button
                type="submit"
                disabled={savingSchool}
                className="px-3.5 py-1.5 rounded-lg bg-[#114C5A] hover:bg-[#0D3C47] dark:bg-[#FFC801] dark:hover:bg-[#E5B400] disabled:opacity-60 text-[#F1F6F4] dark:text-[#172B36] text-sm font-semibold cursor-pointer"
              >
                {savingSchool ? 'Menyimpan...' : 'Simpan Identitas'}
              </button>
            )}
          </form>
        </div>

        {/* Academic Periods */}
        <div className="lg:col-span-7 sneat-card rounded-lg p-4">
          <h2 className="font-display font-semibold text-base text-[#172B36] dark:text-[#F1F6F4] mb-0.5">
            Tahun Ajaran & Semester Akademik
          </h2>
          <p className="text-xs text-[#3C5D68] dark:text-[#96B5AF] mb-3.5">
            Kelola tahun ajaran dan semester aktif. Penilaian siswa dihitung dari rata-rata indikator
            masing-masing ekstrakurikuler.
          </p>

          <div className="divide-y divide-[#C2D5CE] dark:divide-[#284756] border-t border-b border-[#C2D5CE] dark:border-[#284756] mb-4">
            {(periods.length > 0 ? periods : [activePeriod]).map((p) => (
              <div
                key={p.id}
                className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
              >
                <div>
                  <p className="text-sm font-semibold text-[#172B36] dark:text-[#F1F6F4]">{p.name}</p>
                  <p className="text-xs text-[#3C5D68] dark:text-[#96B5AF] mt-0.5 tabular-nums">
                    Tahun Ajaran {p.year} · Semester {p.semester}
                  </p>
                </div>
                {p.isActive ? (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#114C5A] dark:text-[#FFC801] self-start sm:self-center">
                    <Check className="w-3.5 h-3.5" />
                    <span>Aktif</span>
                  </span>
                ) : (
                  isAdmin && (
                    <button
                      type="button"
                      onClick={() => handleActivatePeriod(p.id)}
                      className="px-2.5 py-1 rounded-lg border border-[#9CB8AE] dark:border-[#3A6173] text-xs font-medium text-[#172B36] dark:text-[#D9E8E2] hover:bg-[#F1F6F4] dark:hover:bg-[#1F3845] cursor-pointer self-start sm:self-center"
                    >
                      Jadikan Aktif
                    </button>
                  )
                )}
              </div>
            ))}
          </div>

          {isAdmin && (
            <form onSubmit={handleSavePeriod} className="space-y-3">
              <p className="text-xs font-semibold text-[#172B36] dark:text-[#F1F6F4]">
                Tambah / Perbarui Periode Semester
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  value={year}
                  onChange={(e) => setYear(e.target.value)}
                  placeholder="Tahun Ajaran (mis. 2025/2026)"
                  className="px-2.5 py-1.5 text-sm tabular-nums rounded-lg sneat-input"
                />
                <select
                  value={semester}
                  onChange={(e) => setSemester(e.target.value as 'Ganjil' | 'Genap')}
                  className="px-2.5 py-1.5 text-sm rounded-lg sneat-input"
                >
                  <option value="Ganjil">Semester Ganjil</option>
                  <option value="Genap">Semester Genap</option>
                </select>
              </div>

              <div className="flex items-center justify-end gap-3">
                <button
                  type="submit"
                  disabled={savingPeriod}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#114C5A] hover:bg-[#0D3C47] dark:bg-[#FFC801] dark:hover:bg-[#E5B400] disabled:opacity-50 text-[#F1F6F4] dark:text-[#172B36] text-sm font-semibold cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>{savingPeriod ? 'Menyimpan...' : 'Simpan Periode'}</span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>

      {/* RBAC User Management (Admin Only) */}
      {isAdmin && (
        <div className="sneat-card rounded-lg p-4">
          <div className="flex items-center gap-2 mb-0.5">
            <ShieldCheck className="w-4 h-4 text-[#114C5A] dark:text-[#FFC801]" />
            <h2 className="font-display font-semibold text-base text-[#172B36] dark:text-[#F1F6F4]">
              Manajemen Akses Pengguna & Penautan Akun Siswa/Ortu
            </h2>
          </div>
          <p className="text-xs text-[#3C5D68] dark:text-[#96B5AF] mb-3.5">
            Atur peran (Admin, Extracurricular Division, National Curriculum Manager, Guru/Pembina,
            Wali Kelas, atau Siswa/Orang Tua), setujui akses staf sekolah, dan tautkan akun
            Siswa/Ortu ke NIS terkait.
          </p>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#C2D5CE] dark:border-[#284756] text-xs font-semibold text-[#3C5D68] dark:text-[#96B5AF]">
                  <th className="py-2 pr-3">Pengguna</th>
                  <th className="py-2 px-3">Peran</th>
                  <th className="py-2 px-3">NIP / Siswa Tertaut</th>
                  <th className="py-2 px-3">Akses Data Sekolah</th>
                  <th className="py-2 pl-3 text-right">Tindakan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#C2D5CE] dark:divide-[#284756] text-sm leading-snug">
                {staffList.map((staff) => (
                  <StaffRow
                    key={staff.uid}
                    staff={staff}
                    students={students}
                    availableClasses={availableClasses}
                    busy={savingUid === staff.uid}
                    onUpdate={handleUpdateUser}
                    onPreview={onPreviewUser}
                  />
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Role Access Matrix Reference (Admin Only) */}
      {isAdmin && (
        <div className="sneat-card rounded-lg p-4">
          <div className="mb-3">
            <h2 className="font-display font-semibold text-base text-[#172B36] dark:text-[#F1F6F4]">
              Matriks Batasan Akses per Role
            </h2>
            <p className="text-xs text-[#3C5D68] dark:text-[#96B5AF] mt-0.5">
              Ringkasan batas kewenangan setiap peran sesuai fungsi dan kapasitas ideal di SIP-EXSnCO.
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#C2D5CE] dark:border-[#284756] text-xs font-semibold text-[#3C5D68] dark:text-[#96B5AF]">
                  <th className="py-2 pr-3">Peran & Kapasitas</th>
                  <th className="py-2 px-3">Management Ekskul</th>
                  <th className="py-2 px-3">Management Kokurikuler</th>
                  <th className="py-2 px-3">Data Peserta Didik</th>
                  <th className="py-2 pl-3">Laporan & Sistem</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#C2D5CE] dark:divide-[#284756] text-sm leading-snug">
                {ROLE_ACCESS_MATRIX.map((policy) => (
                  <tr key={policy.role} className="align-top">
                    <td className="py-2 pr-3 min-w-[190px]">
                      <p className="font-semibold text-sm text-[#172B36] dark:text-[#F1F6F4]">
                        {policy.label}
                      </p>
                      <p className="text-xs text-[#3C5D68] dark:text-[#96B5AF] mt-0.5">
                        {policy.capacitySummary}
                      </p>
                    </td>
                    <td className="py-2 px-2.5 text-xs text-[#1D3542] dark:text-[#D9E8E2] min-w-[160px]">
                      {policy.ekskulAccess}
                    </td>
                    <td className="py-2 px-2.5 text-xs text-[#1D3542] dark:text-[#D9E8E2] min-w-[160px]">
                      {policy.kokurikulerAccess}
                    </td>
                    <td className="py-2 px-2.5 text-xs text-[#1D3542] dark:text-[#D9E8E2] min-w-[150px]">
                      {policy.studentsAccess}
                    </td>
                    <td className="py-2 pl-2.5 text-xs text-[#1D3542] dark:text-[#D9E8E2] min-w-[180px]">
                      <p>{policy.reportsAccess}</p>
                      <p className="text-[#3C5D68] dark:text-[#96B5AF] mt-0.5">
                        {policy.systemAccess}
                      </p>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Admin-Only Reset Input Data Section */}
      {showResetSection && (
        <div className="sneat-card rounded-lg p-4 border border-rose-200 dark:border-rose-900/60">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 mb-3">
            <div className="flex items-start gap-2.5">
              <div className="w-9 h-9 rounded-lg bg-rose-500/12 text-rose-600 dark:bg-rose-500/20 dark:text-rose-400 flex items-center justify-center shrink-0 mt-0.5">
                <RotateCcw className="w-4 h-4" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-display font-semibold text-base text-[#172B36] dark:text-[#F1F6F4]">
                    Reset Semua Input Data
                  </h2>
                  <span className="text-xs font-semibold px-2 py-0.5 rounded bg-rose-500/12 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300">
                    Khusus Admin Sekolah
                  </span>
                </div>
                <p className="text-xs text-[#3C5D68] dark:text-[#D9E8E2] mt-0.5">
                  Menghapus seluruh data yang telah diinput pada sistem secara permanen. Akun
                  pengguna, hak akses RBAC, identitas sekolah, dan periode tahun ajaran tetap
                  dipertahankan.
                </p>
              </div>
            </div>
          </div>

          {dataCounts && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 mb-3.5">
              <div className="rounded-lg px-3 py-2 bg-[#F1F6F4] dark:bg-[#1F3845] border border-[#C2D5CE] dark:border-[#284756]">
                <p className="text-xs text-[#3C5D68] dark:text-[#96B5AF]">Peserta Didik</p>
                <p className="text-sm font-bold tabular-nums text-[#172B36] dark:text-[#F1F6F4]">
                  {dataCounts.students} siswa
                </p>
              </div>
              <div className="rounded-lg px-3 py-2 bg-[#F1F6F4] dark:bg-[#1F3845] border border-[#C2D5CE] dark:border-[#284756]">
                <p className="text-xs text-[#3C5D68] dark:text-[#96B5AF]">
                  Ekskul &amp; Input Nilai
                </p>
                <p className="text-sm font-bold tabular-nums text-[#172B36] dark:text-[#F1F6F4]">
                  {dataCounts.extracurriculars} unit · {dataCounts.enrollments} nilai
                </p>
              </div>
              <div className="rounded-lg px-3 py-2 bg-[#F1F6F4] dark:bg-[#1F3845] border border-[#C2D5CE] dark:border-[#284756]">
                <p className="text-xs text-[#3C5D68] dark:text-[#96B5AF]">
                  Kokurikuler &amp; Nilai
                </p>
                <p className="text-sm font-bold tabular-nums text-[#172B36] dark:text-[#F1F6F4]">
                  {dataCounts.kokurikulerProjects} kegiatan · {dataCounts.kokurikulerAssessments} nilai
                </p>
              </div>
              <div className="rounded-lg px-3 py-2 bg-[#F1F6F4] dark:bg-[#1F3845] border border-[#C2D5CE] dark:border-[#284756]">
                <p className="text-xs text-[#3C5D68] dark:text-[#96B5AF]">
                  Kelas, Mapel &amp; Tugas
                </p>
                <p className="text-sm font-bold tabular-nums text-[#172B36] dark:text-[#F1F6F4]">
                  {dataCounts.classes + dataCounts.subjects + dataCounts.teacherAssignments} entri
                </p>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mb-4">
            <label
              className={`flex items-start gap-2.5 p-3 rounded-lg border cursor-pointer transition-colors ${
                resetScope === 'all'
                  ? 'border-rose-500 bg-rose-50/70 dark:bg-rose-950/25 dark:border-rose-500/70'
                  : 'border-[#C2D5CE] dark:border-[#284756] hover:bg-[#F1F6F4] dark:hover:bg-[#1F3845]'
              }`}
            >
              <input
                type="radio"
                name="adminResetScope"
                value="all"
                checked={resetScope === 'all'}
                onChange={() => setResetScope('all')}
                className="mt-0.5 accent-rose-600"
              />
              <div className="text-xs">
                <p className="font-semibold text-[#172B36] dark:text-[#F1F6F4]">
                  Reset Semua Data Input (Total)
                </p>
                <p className="text-[#3C5D68] dark:text-[#D9E8E2] mt-0.5 leading-relaxed">
                  Hapus seluruh data siswa, kelas, mapel, penugasan guru, unit ekskul, presensi,
                  nilai ekskul, kegiatan kokurikuler, dan penilaian kokurikuler.
                </p>
              </div>
            </label>

            <label
              className={`flex items-start gap-2.5 p-3 rounded-lg border cursor-pointer transition-colors ${
                resetScope === 'assessments_only'
                  ? 'border-rose-500 bg-rose-50/70 dark:bg-rose-950/25 dark:border-rose-500/70'
                  : 'border-[#C2D5CE] dark:border-[#284756] hover:bg-[#F1F6F4] dark:hover:bg-[#1F3845]'
              }`}
            >
              <input
                type="radio"
                name="adminResetScope"
                value="assessments_only"
                checked={resetScope === 'assessments_only'}
                onChange={() => setResetScope('assessments_only')}
                className="mt-0.5 accent-rose-600"
              />
              <div className="text-xs">
                <p className="font-semibold text-[#172B36] dark:text-[#F1F6F4]">
                  Reset Nilai, Presensi &amp; Peserta Kegiatan Saja
                </p>
                <p className="text-[#3C5D68] dark:text-[#D9E8E2] mt-0.5 leading-relaxed">
                  Hapus seluruh input nilai ekskul, sesi presensi, dan penilaian kokurikuler,
                  namun tetap pertahankan master siswa, unit ekskul, dan kegiatan kokurikuler.
                </p>
              </div>
            </label>
          </div>

          {lastResetSummary && (
            <div className="mb-3 rounded-lg px-3.5 py-2.5 bg-[#D9E8E2] dark:bg-[#114C5A] border border-[#9CB8AE] dark:border-[#3A6173] text-xs text-[#114C5A] dark:text-[#F1F6F4]">
              <p className="font-semibold">
                Reset berhasil dijalankan ({lastResetSummary.totalDeleted} total dokumen dihapus).
              </p>
              <p className="mt-0.5 text-[11px] opacity-90">
                Rincian: {lastResetSummary.deletedEnrollments} nilai ekskul ·{' '}
                {lastResetSummary.deletedSessions} sesi &amp;{' '}
                {lastResetSummary.deletedSessionEntries} entri presensi ·{' '}
                {lastResetSummary.deletedKokurikulerAssessments} nilai kokurikuler
                {lastResetSummary.scope === 'all'
                  ? ` · ${lastResetSummary.deletedExtracurriculars} unit ekskul · ${lastResetSummary.deletedKokurikulerProjects} kegiatan kokurikuler · ${lastResetSummary.deletedStudents} siswa`
                  : ''}
                .
              </p>
            </div>
          )}

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-[#C2D5CE] dark:border-[#284756]">
            <p className="text-[11px] text-[#3C5D68] dark:text-[#96B5AF]">
              Tindakan ini tidak dapat dibatalkan setelah dikonfirmasi. Pastikan Anda telah mengekspor
              rekap laporan apabila masih diperlukan.
            </p>
            <button
              type="button"
              onClick={() => {
                setResetConfirmText('');
                setResetError(null);
                setResetModalOpen(true);
              }}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer shrink-0"
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>
                {resetScope === 'all'
                  ? 'Reset Semua Data Input'
                  : 'Reset Nilai & Presensi'}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* Confirmation Modal for Admin Reset */}
      {showResetSection && resetModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="reset-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F1F28]/75 backdrop-blur-[2px] p-4"
          onClick={() => {
            if (!resettingData) setResetModalOpen(false);
          }}
        >
          <div
            className="w-full max-w-lg sneat-card rounded-[12px] p-5 border border-rose-200 dark:border-rose-900/70 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 mb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-lg bg-rose-500/15 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div>
                  <h3
                    id="reset-modal-title"
                    className="font-display font-bold text-base text-[#172B36] dark:text-[#F1F6F4]"
                  >
                    Konfirmasi Reset Data Input
                  </h3>
                  <p className="text-xs text-[#3C5D68] dark:text-[#96B5AF]">
                    Otorisasi Admin Sekolah ({user.displayName})
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={resettingData}
                onClick={() => setResetModalOpen(false)}
                aria-label="Tutup dialog reset"
                className="p-1.5 rounded-lg text-[#3C5D68] dark:text-[#D9E8E2] hover:bg-[#D9E8E2]/60 dark:hover:bg-[#1F3845] disabled:opacity-40 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-lg bg-rose-50/80 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/70 p-3 text-xs text-rose-900 dark:text-rose-200 space-y-1.5 mb-4">
              <p className="font-semibold">
                Mode dipilih:{' '}
                {resetScope === 'all'
                  ? 'Reset Semua Data Input (Total)'
                  : 'Reset Nilai, Presensi & Peserta Kegiatan Saja'}
              </p>
              <ul className="list-disc pl-4 space-y-0.5 text-[11px]">
                <li>
                  Menghapus semua input nilai &amp; presensi ekstrakurikuler, serta semua penilaian
                  kokurikuler di seluruh periode semester.
                </li>
                {resetScope === 'all' ? (
                  <li>
                    Menghapus seluruh master peserta didik, unit ekstrakurikuler, kegiatan
                    kokurikuler, kelas, mata pelajaran, dan penugasan guru.
                  </li>
                ) : (
                  <li>
                    Master peserta didik, daftar unit ekstrakurikuler, dan kegiatan kokurikuler tetap
                    dipertahankan.
                  </li>
                )}
                <li>
                  Tetap aman: akun pengguna, hak akses peran, profil sekolah, dan periode semester
                  tidak akan dihapus.
                </li>
              </ul>
            </div>

            <div className="space-y-2 mb-4">
              <label
                htmlFor="confirm-reset-input"
                className="block text-xs font-semibold text-[#172B36] dark:text-[#D9E8E2]"
              >
                Ketik <span className="font-mono text-rose-600 dark:text-rose-400">RESET</span> untuk
                mengaktifkan tombol hapus permanen:
              </label>
              <input
                id="confirm-reset-input"
                type="text"
                autoFocus
                disabled={resettingData}
                value={resetConfirmText}
                onChange={(e) => {
                  setResetConfirmText(e.target.value);
                  if (resetError) setResetError(null);
                }}
                placeholder="Ketik RESET"
                className="w-full px-3 py-2 text-sm font-mono uppercase rounded-lg sneat-input focus:ring-rose-500/40"
              />
              {resetError && (
                <p className="text-xs text-rose-600 dark:text-rose-400 font-medium">{resetError}</p>
              )}
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={resettingData}
                onClick={() => setResetModalOpen(false)}
                className="px-3.5 py-2 rounded-lg border border-[#9CB8AE] dark:border-[#3A6173] text-xs font-semibold text-[#172B36] dark:text-[#D9E8E2] hover:bg-[#F1F6F4] dark:hover:bg-[#1F3845] disabled:opacity-50 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={resettingData || resetConfirmText.trim().toUpperCase() !== 'RESET'}
                onClick={handleConfirmResetData}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-45 text-white text-xs font-semibold cursor-pointer"
              >
                <RotateCcw className={`w-3.5 h-3.5 ${resettingData ? 'animate-spin' : ''}`} />
                <span>{resettingData ? 'Mereset Data...' : 'Ya, Reset Data Sekarang'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

interface StaffRowProps {
  staff: UserProfile;
  students: Student[];
  availableClasses: string[];
  busy: boolean;
  onUpdate: (
    target: UserProfile,
    role: UserRole,
    isApprovedStaff: boolean,
    assignedClass: string,
    studentId: string,
    nip: string
  ) => Promise<void>;
  onPreview?: (target: UserProfile) => void;
}

const StaffRow: React.FC<StaffRowProps> = ({
  staff,
  students,
  availableClasses,
  busy,
  onUpdate,
  onPreview,
}) => {
  const [role, setRole] = useState<UserRole>(staff.role);
  const [approved, setApproved] = useState(staff.isApprovedStaff);
  const [assignedClass, setAssignedClass] = useState(staff.assignedClass || '');
  const [studentId, setStudentId] = useState(staff.studentId || '');
  const [nip, setNip] = useState(staff.nip || '');

  return (
    <tr>
      <td className="py-1.5 pr-3">
        <p className="font-semibold text-[#172B36] dark:text-[#F1F6F4]">{staff.displayName}</p>
        <p className="text-xs text-[#3C5D68] dark:text-[#96B5AF]">{staff.email}</p>
      </td>
      <td className="py-1.5 px-2.5">
        <select
          value={role}
          onChange={(e) => setRole(e.target.value as UserRole)}
          className="px-2.5 py-1 text-sm rounded-lg sneat-input"
        >
          <option value="pembina">Guru / Pembina Ekskul</option>
          <option value="extracurricular_division">Extracurricular Division (Koordinator Ekskul)</option>
          <option value="national_curriculum_manager">National Curriculum Manager (Supervisor)</option>
          <option value="wali_kelas">Wali Kelas</option>
          <option value="admin">Admin Sekolah</option>
          <option value="siswa">Siswa / Orang Tua (Read-Only)</option>
        </select>
      </td>
      <td className="py-1.5 px-2.5">
        {role === 'siswa' ? (
          <select
            value={studentId}
            onChange={(e) => setStudentId(e.target.value)}
            className="px-2.5 py-1 text-sm rounded-lg sneat-input max-w-[200px]"
          >
            <option value="">-- Pilih Siswa --</option>
            {students.map((s) => (
              <option key={s.id} value={s.id}>
                {s.nis} · {s.fullName} ({s.className})
              </option>
            ))}
          </select>
        ) : (
          <div className="flex flex-col sm:flex-row sm:items-center gap-1.5">
            <input
              type="text"
              maxLength={40}
              value={nip}
              onChange={(e) => setNip(e.target.value)}
              placeholder="NIP / NUPTK"
              className="px-2.5 py-1 text-sm tabular-nums rounded-lg sneat-input w-36"
            />
            {role === 'wali_kelas' && (
              <select
                aria-label={`Kelas binaan ${staff.displayName}`}
                value={assignedClass}
                onChange={(e) => setAssignedClass(e.target.value)}
                className="px-2.5 py-1 text-sm rounded-lg sneat-input max-w-[140px]"
              >
                <option value="">Semua Kelas</option>
                {assignedClass && !availableClasses.includes(assignedClass) && (
                  <option value={assignedClass}>Kelas {assignedClass}</option>
                )}
                {availableClasses.map((cls) => (
                  <option key={cls} value={cls}>
                    Kelas {cls}
                  </option>
                ))}
              </select>
            )}
          </div>
        )}
      </td>
      <td className="py-1.5 px-2.5">
        {role === 'siswa' ? (
          <span className="text-xs text-[#3C5D68] dark:text-[#96B5AF] whitespace-nowrap">Portal Baca Saja</span>
        ) : (
          <label className="inline-flex items-center gap-2 text-xs text-[#172B36] dark:text-[#D9E8E2] cursor-pointer whitespace-nowrap">
            <input
              type="checkbox"
              checked={approved}
              onChange={(e) => setApproved(e.target.checked)}
              className="w-4 h-4 accent-[#114C5A] dark:accent-[#FFC801]"
            />
            <span>{approved ? 'Disetujui' : 'Mandiri'}</span>
          </label>
        )}
      </td>
      <td className="py-1.5 pl-2.5 text-right">
        <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
          {onPreview && (
            <button
              type="button"
              onClick={() =>
                onPreview({
                  ...staff,
                  role,
                  isApprovedStaff: role === 'siswa' ? false : approved,
                  assignedClass: role === 'wali_kelas' ? assignedClass.trim() : '',
                  studentId: role === 'siswa' ? studentId : '',
                  nip,
                })
              }
              title={`Pratinjau tampilan sebagai ${staff.displayName}`}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[#9CB8AE] dark:border-[#3A6173] bg-white dark:bg-[#1F3845] hover:bg-[#F1F6F4] dark:hover:bg-[#254352] text-[#172B36] dark:text-[#F1F6F4] text-xs font-medium whitespace-nowrap cursor-pointer"
            >
              <Eye className="w-3.5 h-3.5 text-[#114C5A] dark:text-[#FFC801]" />
              <span>Pratinjau</span>
            </button>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              onUpdate(
                staff,
                role,
                role === 'siswa' ? false : approved,
                role === 'wali_kelas' ? assignedClass.trim() : '',
                role === 'siswa' ? studentId : '',
                nip
              )
            }
            className="px-2.5 py-1 rounded-lg bg-[#114C5A] hover:bg-[#0D3C47] dark:bg-[#FFC801] dark:hover:bg-[#E5B400] disabled:opacity-50 text-[#F1F6F4] dark:text-[#172B36] text-xs font-semibold whitespace-nowrap cursor-pointer"
          >
            {busy ? 'Menyimpan...' : 'Simpan'}
          </button>
        </div>
      </td>
    </tr>
  );
};
