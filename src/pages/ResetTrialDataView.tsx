import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  Lock,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { AdminResetScope, AdminResetSummary } from '../services/firestoreService';
import { UserProfile } from '../types/domain';
import { canResetTrialData } from '../utils/rbac';

export interface ResetTrialDataCounts {
  students: number;
  extracurriculars: number;
  enrollments: number;
  kokurikulerProjects: number;
  kokurikulerAssessments: number;
  classes: number;
  subjects: number;
  teacherAssignments: number;
}

interface ResetTrialDataViewProps {
  user: UserProfile;
  isSeeded: boolean;
  dataCounts: ResetTrialDataCounts;
  onResetTrialData: (scope: AdminResetScope) => Promise<AdminResetSummary>;
}

export const ResetTrialDataView: React.FC<ResetTrialDataViewProps> = ({
  user,
  isSeeded,
  dataCounts,
  onResetTrialData,
}) => {
  const [resetScope, setResetScope] = useState<AdminResetScope>('all');
  const [confirmModalOpen, setConfirmModalOpen] = useState(false);
  const [confirmText, setConfirmText] = useState('');
  const [resetting, setResetting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastSummary, setLastSummary] = useState<AdminResetSummary | null>(null);

  const hasPermission = canResetTrialData(user);

  const totalInputDocs =
    dataCounts.students +
    dataCounts.extracurriculars +
    dataCounts.enrollments +
    dataCounts.kokurikulerProjects +
    dataCounts.kokurikulerAssessments +
    dataCounts.classes +
    dataCounts.subjects +
    dataCounts.teacherAssignments;

  if (!hasPermission) {
    return (
      <div className="sneat-card rounded-[12px] p-6 border border-rose-200 dark:border-rose-900/60">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-[10px] bg-rose-500/12 text-rose-600 dark:bg-rose-500/20 dark:text-rose-400 flex items-center justify-center shrink-0">
            <Lock className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-display font-bold text-base text-[#172B36] dark:text-[#F1F6F4]">
              Akses Dibatasi — Khusus Super Admin
            </h2>
            <p className="text-sm text-[#3C5D68] dark:text-[#D9E8E2] mt-1">
              Menu Reset Data Uji Coba hanya dimiliki oleh pengguna dengan role{' '}
              <strong className="text-[#172B36] dark:text-[#F1F6F4]">Super Admin</strong>. Akun
              Admin Sekolah maupun peran lainnya tidak memiliki otorisasi untuk menghapus data uji
              coba secara massal.
            </p>
          </div>
        </div>
      </div>
    );
  }

  const handleConfirmReset = async () => {
    if (confirmText.trim().toUpperCase() !== 'RESET') {
      setErrorMsg('Ketik kata RESET dengan benar untuk melanjutkan.');
      return;
    }

    setResetting(true);
    setErrorMsg(null);
    try {
      const summary = await onResetTrialData(resetScope);
      setLastSummary(summary);
      setConfirmModalOpen(false);
      setConfirmText('');
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal mereset data uji coba. Silakan coba lagi.'
      );
    } finally {
      setResetting(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header Banner */}
      <div className="sneat-card rounded-[12px] p-5 border border-[#C2D5CE] dark:border-[#284756]">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-11 h-11 rounded-[12px] bg-[#114C5A] text-[#FFC801] dark:bg-[#FFC801] dark:text-[#172B36] flex items-center justify-center shrink-0 shadow-xs">
              <RotateCcw className="w-5 h-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display font-bold text-lg text-[#172B36] dark:text-[#F1F6F4]">
                  Reset Data Uji Coba
                </h2>
                <span className="inline-flex items-center gap-1 text-xs font-bold px-2.5 py-0.5 rounded-md bg-[#114C5A] text-[#FFC801] dark:bg-[#FFC801] dark:text-[#172B36]">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Eksklusif Super Admin
                </span>
                {isSeeded && (
                  <span className="text-xs font-semibold px-2 py-0.5 rounded-md bg-[#FFC801]/25 text-[#172B36] dark:bg-[#FFC801]/20 dark:text-[#FFC801] border border-[#FFC801]/50">
                    Data Contoh Aktif
                  </span>
                )}
              </div>
              <p className="text-sm text-[#3C5D68] dark:text-[#D9E8E2] mt-1 max-w-3xl leading-relaxed">
                Gunakan menu ini setelah selesai melakukan uji coba untuk membersihkan data simulasi
                atau data input sementara sebelum digunakan secara operasional. Akun pengguna,
                pengaturan hak akses RBAC, identitas sekolah, dan periode semester tetap
                dipertahankan.
              </p>
            </div>
          </div>

          <div className="rounded-[10px] px-3.5 py-2.5 bg-[#F1F6F4] dark:bg-[#1F3845] border border-[#C2D5CE] dark:border-[#284756] shrink-0">
            <p className="text-xs text-[#3C5D68] dark:text-[#96B5AF]">Total Dokumen Uji Coba</p>
            <p className="text-xl font-bold font-display tabular-nums text-[#172B36] dark:text-[#F1F6F4]">
              {totalInputDocs} dokumen
            </p>
          </div>
        </div>
      </div>

      {/* Inventory Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="sneat-card rounded-[12px] p-4">
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <span className="text-xs font-semibold text-[#3C5D68] dark:text-[#96B5AF]">
              Master Peserta Didik
            </span>
            <Database className="w-4 h-4 text-[#114C5A] dark:text-[#FFC801]" />
          </div>
          <p className="text-2xl font-bold tabular-nums text-[#172B36] dark:text-[#F1F6F4]">
            {dataCounts.students}
          </p>
          <p className="text-xs text-[#3C5D68] dark:text-[#96B5AF] mt-0.5">Data siswa terdaftar</p>
        </div>

        <div className="sneat-card rounded-[12px] p-4">
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <span className="text-xs font-semibold text-[#3C5D68] dark:text-[#96B5AF]">
              Management Ekskul
            </span>
            <Database className="w-4 h-4 text-[#114C5A] dark:text-[#FFC801]" />
          </div>
          <p className="text-2xl font-bold tabular-nums text-[#172B36] dark:text-[#F1F6F4]">
            {dataCounts.extracurriculars}{' '}
            <span className="text-sm font-semibold text-[#3C5D68] dark:text-[#96B5AF]">
              unit · {dataCounts.enrollments} nilai
            </span>
          </p>
          <p className="text-xs text-[#3C5D68] dark:text-[#96B5AF] mt-0.5">
            Unit, presensi &amp; penilaian ekskul
          </p>
        </div>

        <div className="sneat-card rounded-[12px] p-4">
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <span className="text-xs font-semibold text-[#3C5D68] dark:text-[#96B5AF]">
              Management Kokurikuler
            </span>
            <Database className="w-4 h-4 text-[#FF9932]" />
          </div>
          <p className="text-2xl font-bold tabular-nums text-[#172B36] dark:text-[#F1F6F4]">
            {dataCounts.kokurikulerProjects}{' '}
            <span className="text-sm font-semibold text-[#3C5D68] dark:text-[#96B5AF]">
              projek · {dataCounts.kokurikulerAssessments} nilai
            </span>
          </p>
          <p className="text-xs text-[#3C5D68] dark:text-[#96B5AF] mt-0.5">
            Kegiatan &amp; penilaian e-Rapor
          </p>
        </div>

        <div className="sneat-card rounded-[12px] p-4">
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <span className="text-xs font-semibold text-[#3C5D68] dark:text-[#96B5AF]">
              Kelas, Mapel &amp; Tugas
            </span>
            <Database className="w-4 h-4 text-[#114C5A] dark:text-[#FFC801]" />
          </div>
          <p className="text-2xl font-bold tabular-nums text-[#172B36] dark:text-[#F1F6F4]">
            {dataCounts.classes + dataCounts.subjects + dataCounts.teacherAssignments}
          </p>
          <p className="text-xs text-[#3C5D68] dark:text-[#96B5AF] mt-0.5 tabular-nums">
            {dataCounts.classes} kelas · {dataCounts.subjects} mapel ·{' '}
            {dataCounts.teacherAssignments} tugas
          </p>
        </div>
      </div>

      {/* Reset Mode Selector & Execution Panel */}
      <div className="sneat-card rounded-[12px] p-5 border border-rose-200 dark:border-rose-900/60 space-y-4">
        <div className="flex items-start gap-2.5">
          <div className="w-9 h-9 rounded-lg bg-rose-500/12 text-rose-600 dark:bg-rose-500/20 dark:text-rose-400 flex items-center justify-center shrink-0">
            <ShieldAlert className="w-4 h-4" />
          </div>
          <div>
            <h3 className="font-display font-semibold text-base text-[#172B36] dark:text-[#F1F6F4]">
              Pilih Cakupan Reset Data Uji Coba
            </h3>
            <p className="text-xs text-[#3C5D68] dark:text-[#96B5AF] mt-0.5">
              Otorisasi aktif: <strong className="text-[#172B36] dark:text-[#F1F6F4]">{user.displayName}</strong> ({user.email})
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <label
            className={`flex items-start gap-3 p-3.5 rounded-[10px] border cursor-pointer transition-colors ${
              resetScope === 'all'
                ? 'border-rose-500 bg-rose-50/75 dark:bg-rose-950/30 dark:border-rose-500/70'
                : 'border-[#C2D5CE] dark:border-[#284756] hover:bg-[#F1F6F4] dark:hover:bg-[#1F3845]'
            }`}
          >
            <input
              type="radio"
              name="superAdminResetScope"
              value="all"
              checked={resetScope === 'all'}
              onChange={() => setResetScope('all')}
              className="mt-0.5 accent-rose-600"
            />
            <div className="text-xs space-y-1">
              <p className="font-semibold text-sm text-[#172B36] dark:text-[#F1F6F4]">
                Reset Semua Data Uji Coba (Total)
              </p>
              <p className="text-[#3C5D68] dark:text-[#D9E8E2] leading-relaxed">
                Menghapus seluruh data siswa, kelas, mata pelajaran, penugasan guru, unit
                ekstrakurikuler, sesi presensi, nilai ekskul, kegiatan kokurikuler, dan penilaian
                kokurikuler. Penanda data contoh ikut direset agar siap diisi ulang dari awal.
              </p>
            </div>
          </label>

          <label
            className={`flex items-start gap-3 p-3.5 rounded-[10px] border cursor-pointer transition-colors ${
              resetScope === 'assessments_only'
                ? 'border-rose-500 bg-rose-50/75 dark:bg-rose-950/30 dark:border-rose-500/70'
                : 'border-[#C2D5CE] dark:border-[#284756] hover:bg-[#F1F6F4] dark:hover:bg-[#1F3845]'
            }`}
          >
            <input
              type="radio"
              name="superAdminResetScope"
              value="assessments_only"
              checked={resetScope === 'assessments_only'}
              onChange={() => setResetScope('assessments_only')}
              className="mt-0.5 accent-rose-600"
            />
            <div className="text-xs space-y-1">
              <p className="font-semibold text-sm text-[#172B36] dark:text-[#F1F6F4]">
                Reset Nilai, Presensi &amp; Kepesertaan Saja
              </p>
              <p className="text-[#3C5D68] dark:text-[#D9E8E2] leading-relaxed">
                Menghapus seluruh input nilai ekskul, sesi presensi latihan, dan penilaian
                kokurikuler hasil uji coba, sambil tetap mempertahankan master data siswa, daftar
                unit ekskul, dan daftar kegiatan kokurikuler.
              </p>
            </div>
          </label>
        </div>

        <div className="rounded-[10px] px-3.5 py-2.5 bg-[#D9E8E2]/65 dark:bg-[#1F3845] border border-[#C2D5CE] dark:border-[#284756] text-xs text-[#1D3542] dark:text-[#D9E8E2]">
          <strong className="text-[#114C5A] dark:text-[#FFC801]">Data yang tetap aman:</strong>{' '}
          seluruh akun Google pengguna, peran RBAC (termasuk Super Admin &amp; Admin Sekolah),
          identitas sekolah, serta tahun ajaran/periode semester tidak ikut terhapus.
        </div>

        {lastSummary && (
          <div className="rounded-[10px] px-4 py-3 bg-[#D9E8E2] dark:bg-[#114C5A] border border-[#9CB8AE] dark:border-[#3A6173] text-xs text-[#114C5A] dark:text-[#F1F6F4] flex items-start gap-2.5">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-sm">
                Reset data uji coba selesai ({lastSummary.totalDeleted} dokumen dihapus).
              </p>
              <p className="mt-1 opacity-95 tabular-nums">
                Rincian: {lastSummary.deletedEnrollments} nilai ekskul ·{' '}
                {lastSummary.deletedSessions} sesi &amp; {lastSummary.deletedSessionEntries} entri
                presensi · {lastSummary.deletedKokurikulerAssessments} nilai kokurikuler
                {lastSummary.scope === 'all'
                  ? ` · ${lastSummary.deletedExtracurriculars} unit ekskul · ${lastSummary.deletedKokurikulerProjects} kegiatan kokurikuler · ${lastSummary.deletedStudents} siswa · ${lastSummary.deletedClasses} kelas · ${lastSummary.deletedSubjects} mapel · ${lastSummary.deletedTeacherAssignments} penugasan`
                  : ''}
                .
              </p>
            </div>
          </div>
        )}

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-[#C2D5CE] dark:border-[#284756]">
          <p className="text-xs text-[#3C5D68] dark:text-[#96B5AF]">
            Tindakan ini permanen dan hanya dapat dijalankan oleh Super Admin. Pastikan rekap
            penting sudah diekspor bila diperlukan.
          </p>
          <button
            type="button"
            onClick={() => {
              setConfirmText('');
              setErrorMsg(null);
              setConfirmModalOpen(true);
            }}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer shrink-0 shadow-xs"
          >
            <AlertTriangle className="w-4 h-4" />
            <span>
              {resetScope === 'all'
                ? 'Reset Semua Data Uji Coba'
                : 'Reset Nilai & Presensi Uji Coba'}
            </span>
          </button>
        </div>
      </div>

      {/* Confirmation Modal */}
      {confirmModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="superadmin-reset-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F1F28]/75 backdrop-blur-[2px] p-4"
          onClick={() => {
            if (!resetting) setConfirmModalOpen(false);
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
                    id="superadmin-reset-modal-title"
                    className="font-display font-bold text-base text-[#172B36] dark:text-[#F1F6F4]"
                  >
                    Konfirmasi Reset Data Uji Coba
                  </h3>
                  <p className="text-xs text-[#3C5D68] dark:text-[#96B5AF]">
                    Otorisasi Eksklusif Super Admin · {user.displayName}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={resetting}
                onClick={() => setConfirmModalOpen(false)}
                aria-label="Tutup dialog konfirmasi reset"
                className="p-1.5 rounded-lg text-[#3C5D68] dark:text-[#D9E8E2] hover:bg-[#D9E8E2]/60 dark:hover:bg-[#1F3845] disabled:opacity-40 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-lg bg-rose-50/80 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/70 p-3 text-xs text-rose-900 dark:text-rose-200 space-y-1.5 mb-4">
              <p className="font-semibold">
                Mode dipilih:{' '}
                {resetScope === 'all'
                  ? 'Reset Semua Data Uji Coba (Total)'
                  : 'Reset Nilai, Presensi & Kepesertaan Saja'}
              </p>
              <ul className="list-disc pl-4 space-y-0.5 text-[11px]">
                <li>
                  Menghapus semua input nilai &amp; presensi ekstrakurikuler, serta semua penilaian
                  kokurikuler pada seluruh semester.
                </li>
                {resetScope === 'all' ? (
                  <li>
                    Menghapus seluruh data siswa, unit ekstrakurikuler, kegiatan kokurikuler, kelas,
                    mata pelajaran, dan penugasan guru serta mereset penanda data contoh.
                  </li>
                ) : (
                  <li>
                    Master peserta didik, daftar unit ekstrakurikuler, dan kegiatan kokurikuler tetap
                    dipertahankan.
                  </li>
                )}
                <li>
                  Akun pengguna, peran RBAC, profil sekolah, dan periode semester tetap aman.
                </li>
              </ul>
            </div>

            <div className="space-y-2 mb-4">
              <label
                htmlFor="superadmin-confirm-reset-input"
                className="block text-xs font-semibold text-[#172B36] dark:text-[#D9E8E2]"
              >
                Ketik <span className="font-mono text-rose-600 dark:text-rose-400">RESET</span>{' '}
                untuk mengaktifkan tombol hapus permanen:
              </label>
              <input
                id="superadmin-confirm-reset-input"
                type="text"
                autoFocus
                disabled={resetting}
                value={confirmText}
                onChange={(e) => {
                  setConfirmText(e.target.value);
                  if (errorMsg) setErrorMsg(null);
                }}
                placeholder="Ketik RESET"
                className="w-full px-3 py-2 text-sm font-mono uppercase rounded-lg sneat-input focus:ring-rose-500/40"
              />
              {errorMsg && (
                <p className="text-xs text-rose-600 dark:text-rose-400 font-medium">{errorMsg}</p>
              )}
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={resetting}
                onClick={() => setConfirmModalOpen(false)}
                className="px-3.5 py-2 rounded-lg border border-[#9CB8AE] dark:border-[#3A6173] text-xs font-semibold text-[#172B36] dark:text-[#D9E8E2] hover:bg-[#F1F6F4] dark:hover:bg-[#1F3845] disabled:opacity-50 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={resetting || confirmText.trim().toUpperCase() !== 'RESET'}
                onClick={handleConfirmReset}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-45 text-white text-xs font-semibold cursor-pointer"
              >
                <RotateCcw className={`w-3.5 h-3.5 ${resetting ? 'animate-spin' : ''}`} />
                <span>{resetting ? 'Mereset Data...' : 'Ya, Reset Data Uji Coba'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
