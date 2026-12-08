import React, { useEffect, useState } from 'react';
import { CalendarCheck2, CheckCheck, Plus, Trash2 } from 'lucide-react';
import {
  fetchEnrollmentsByEkskul,
  fetchSessionEntries,
  fetchSessionsByEkskul,
  removeAttendanceSession,
  saveAttendanceSessionWithEntries,
} from '../services/firestoreService';
import {
  AcademicPeriod,
  AttendanceSession,
  AttendanceStatus,
  EnrollmentAssessment,
  Extracurricular,
  UserProfile,
} from '../types/domain';
import { canWriteEkskulGrading, getAccessibleExtracurriculars } from '../utils/rbac';

interface AttendanceViewProps {
  user: UserProfile;
  activePeriod: AcademicPeriod;
  extracurriculars: Extracurricular[];
  onRefreshEnrollments: () => Promise<void>;
  onNotify: (msg: string) => void;
}

interface EditableRow {
  studentId: string;
  studentName: string;
  studentClass: string;
  status: AttendanceStatus;
  note: string;
}

const STATUS_OPTIONS: AttendanceStatus[] = ['Hadir', 'Izin', 'Sakit', 'Alpha'];

export const AttendanceView: React.FC<AttendanceViewProps> = ({
  user,
  activePeriod,
  extracurriculars,
  onRefreshEnrollments,
  onNotify,
}) => {
  const accessibleExtracurriculars = React.useMemo(
    () => getAccessibleExtracurriculars(user, extracurriculars),
    [user, extracurriculars]
  );

  const [selectedEkskulId, setSelectedEkskulId] = useState<string>(
    accessibleExtracurriculars[0]?.id || ''
  );
  const [sessions, setSessions] = useState<AttendanceSession[]>([]);
  const [members, setMembers] = useState<EnrollmentAssessment[]>([]);
  const [loading, setLoading] = useState(false);

  const [editingSessionId, setEditingSessionId] = useState<string | undefined>(undefined);
  const [sessionDate, setSessionDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [topic, setTopic] = useState('');
  const [rows, setRows] = useState<EditableRow[]>([]);
  const [saving, setSaving] = useState(false);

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

  const loadEkskulData = async (ekskulId: string) => {
    if (!ekskulId) return;
    setLoading(true);
    try {
      const [sesList, enrList] = await Promise.all([
        fetchSessionsByEkskul(ekskulId, activePeriod.id),
        fetchEnrollmentsByEkskul(ekskulId, activePeriod.id),
      ]);
      setSessions(sesList);
      setMembers(enrList);
      startNewSession(enrList);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (selectedEkskulId) {
      void loadEkskulData(selectedEkskulId);
    }
  }, [selectedEkskulId, activePeriod.id]);

  const startNewSession = (memberList: EnrollmentAssessment[] = members) => {
    setEditingSessionId(undefined);
    setSessionDate(new Date().toISOString().slice(0, 10));
    setTopic('');
    setRows(
      memberList.map((m) => ({
        studentId: m.studentId,
        studentName: m.studentName,
        studentClass: m.studentClass,
        status: 'Hadir',
        note: '',
      }))
    );
  };

  const handleSelectSession = async (ses: AttendanceSession) => {
    setEditingSessionId(ses.id);
    setSessionDate(ses.sessionDate);
    setTopic(ses.topic);
    const entries = await fetchSessionEntries(selectedEkskulId, ses.id);
    const entryMap = new Map(entries.map((e) => [e.studentId, e]));

    setRows(
      members.map((m) => {
        const existing = entryMap.get(m.studentId);
        return {
          studentId: m.studentId,
          studentName: m.studentName,
          studentClass: m.studentClass,
          status: existing?.status || 'Hadir',
          note: existing?.note || '',
        };
      })
    );
  };

  const handleStatusChange = (studentId: string, status: AttendanceStatus) => {
    setRows((prev) => prev.map((r) => (r.studentId === studentId ? { ...r, status } : r)));
  };

  const handleNoteChange = (studentId: string, note: string) => {
    setRows((prev) => prev.map((r) => (r.studentId === studentId ? { ...r, note } : r)));
  };

  const handleMarkAllPresent = () => {
    setRows((prev) => prev.map((r) => ({ ...r, status: 'Hadir' })));
  };

  const handleSaveSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEkskulId || !topic.trim() || rows.length === 0) return;
    setSaving(true);
    try {
      await saveAttendanceSessionWithEntries(user.uid, selectedEkskulId, activePeriod, {
        sessionId: editingSessionId,
        sessionDate,
        topic: topic.trim(),
        entries: rows,
      });
      await loadEkskulData(selectedEkskulId);
      await onRefreshEnrollments();
      onNotify('Presensi pertemuan disimpan dan persentase kehadiran diperbarui.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteSession = async (sessionId: string) => {
    await removeAttendanceSession(selectedEkskulId, sessionId);
    await loadEkskulData(selectedEkskulId);
    onNotify('Catatan pertemuan berhasil dihapus.');
  };

  const canWrite = canWriteEkskulGrading(user);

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
            ? 'Tambahkan unit ekstrakurikuler dan daftarkan anggota terlebih dahulu untuk mencatat presensi.'
            : 'Anda hanya dapat mencatat presensi pada unit ekstrakurikuler yang ditugaskan kepada Anda sebagai pembina.'}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Selector Header */}
      <div className="sneat-card rounded-[12px] p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
          <label className="text-xs font-semibold text-[#172B36] dark:text-[#D9E8E2] whitespace-nowrap">
            Unit Ekstrakurikuler
          </label>
          <select
            value={selectedEkskulId}
            onChange={(e) => setSelectedEkskulId(e.target.value)}
            className="px-2.5 py-1.5 text-sm font-medium rounded-lg sneat-input"
          >
            {accessibleExtracurriculars.map((ek) => (
              <option key={ek.id} value={ek.id}>
                {ek.name} ({ek.schedule})
              </option>
            ))}
          </select>
        </div>

        {canWrite && (
          <button
            type="button"
            onClick={() => startNewSession()}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#114C5A] hover:bg-[#0D3C47] dark:bg-[#FFC801] dark:hover:bg-[#E5B400] text-[#F1F6F4] dark:text-[#172B36] text-sm font-semibold whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Pertemuan Baru</span>
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Sessions History Column */}
        <div className="lg:col-span-4 sneat-card rounded-[12px] p-4">
          <h2 className="font-display font-semibold text-base text-[#172B36] dark:text-[#F1F6F4] mb-0.5">
            Riwayat Pertemuan
          </h2>
          <p className="text-xs text-[#3C5D68] dark:text-[#96B5AF] mb-3">
            Pilih pertemuan untuk melihat atau mengubah presensi.
          </p>

          {loading ? (
            <div className="space-y-2.5">
              <div className="h-12 rounded-lg bg-[#D9E8E2]/60 dark:bg-[#1F3845] animate-pulse" />
              <div className="h-12 rounded-lg bg-[#D9E8E2]/60 dark:bg-[#1F3845] animate-pulse" />
            </div>
          ) : sessions.length === 0 ? (
            <p className="text-xs text-[#3C5D68] dark:text-[#96B5AF] py-5 text-center">
              Belum ada catatan pertemuan pada semester ini.
            </p>
          ) : (
            <div className="space-y-2">
              {sessions.map((ses) => {
                const isSelected = editingSessionId === ses.id;
                return (
                  <div
                    key={ses.id}
                    className={`p-2.5 rounded-lg border transition-colors flex items-start justify-between gap-2 ${
                      isSelected
                        ? 'border-[#114C5A] bg-[#D9E8E2]/70 dark:border-[#FFC801] dark:bg-[#114C5A]/45'
                        : 'border-[#C2D5CE] dark:border-[#284756] hover:bg-[#F1F6F4] dark:hover:bg-[#1F3845]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleSelectSession(ses)}
                      className="text-left flex-1 min-w-0 cursor-pointer"
                    >
                      <p className="text-xs tabular-nums text-[#3C5D68] dark:text-[#96B5AF]">
                        {ses.sessionDate} · Hadir {ses.presentCount}/{ses.totalCount}
                      </p>
                      <p className="text-sm font-semibold text-[#172B36] dark:text-[#F1F6F4] truncate mt-0.5">
                        {ses.topic}
                      </p>
                    </button>
                    {canWrite && (
                      <button
                        type="button"
                        onClick={() => handleDeleteSession(ses.id)}
                        aria-label={`Hapus pertemuan ${ses.sessionDate}`}
                        className="p-1 rounded-md text-[#DC2626] hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/10 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Attendance Entry Form Column */}
        <div className="lg:col-span-8 sneat-card rounded-[12px] p-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-3 border-b border-[#C2D5CE] dark:border-[#284756] mb-4">
            <div>
              <h2 className="font-display font-semibold text-base text-[#172B36] dark:text-[#F1F6F4]">
                {editingSessionId ? 'Ubah Presensi Pertemuan' : 'Catat Presensi Pertemuan Baru'}
              </h2>
              <p className="text-xs text-[#3C5D68] dark:text-[#96B5AF] mt-0.5">
                Nilai kehadiran siswa dihitung otomatis dari persentase status Hadir.
              </p>
            </div>
            {canWrite && rows.length > 0 && (
              <button
                type="button"
                onClick={handleMarkAllPresent}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#9CB8AE] dark:border-[#3A6173] text-xs font-medium text-[#114C5A] dark:text-[#F1F6F4] hover:bg-[#D9E8E2]/60 dark:hover:bg-[#1F3845] whitespace-nowrap cursor-pointer"
              >
                <CheckCheck className="w-3.5 h-3.5 text-[#114C5A] dark:text-[#FFC801]" />
                <span>Tandai Semua Hadir</span>
              </button>
            )}
          </div>

          {members.length === 0 ? (
            <div className="py-10 text-center">
              <CalendarCheck2 className="w-8 h-8 text-[#3C5D68] dark:text-[#96B5AF] mx-auto mb-2" />
              <p className="text-sm font-medium text-[#172B36] dark:text-[#F1F6F4]">
                Belum Ada Anggota Terdaftar
              </p>
              <p className="text-xs text-[#3C5D68] dark:text-[#96B5AF] mt-1">
                Daftarkan siswa ke ekstrakurikuler ini melalui menu Input Penilaian terlebih dahulu.
              </p>
            </div>
          ) : (
            <form onSubmit={handleSaveSession} className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#172B36] dark:text-[#D9E8E2] mb-1">
                    Tanggal Pertemuan
                  </label>
                  <input
                    type="date"
                    required
                    disabled={!canWrite}
                    value={sessionDate}
                    onChange={(e) => setSessionDate(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-sm tabular-nums rounded-lg sneat-input"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-[#172B36] dark:text-[#D9E8E2] mb-1">
                    Materi / Agenda Latihan
                  </label>
                  <input
                    type="text"
                    required
                    disabled={!canWrite}
                    maxLength={150}
                    value={topic}
                    onChange={(e) => setTopic(e.target.value)}
                    placeholder="Contoh: Latihan teknik dasar & evaluasi kekompakan"
                    className="w-full px-2.5 py-1.5 text-sm rounded-lg sneat-input"
                  />
                </div>
              </div>

              <div className="divide-y divide-[#C2D5CE] dark:divide-[#284756] border-t border-b border-[#C2D5CE] dark:border-[#284756]">
                {rows.map((row) => (
                  <div
                    key={row.studentId}
                    className="py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#172B36] dark:text-[#F1F6F4] truncate">
                        {row.studentName}
                      </p>
                      <p className="text-xs text-[#3C5D68] dark:text-[#96B5AF]">
                        Kelas {row.studentClass}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <div className="inline-flex rounded-lg bg-[#D9E8E2]/70 dark:bg-[#0F1F28] p-0.5 gap-0.5 border border-[#C2D5CE] dark:border-[#284756]">
                        {STATUS_OPTIONS.map((st) => {
                          const active = row.status === st;
                          let activeStyle = 'bg-white dark:bg-[#172B36] text-[#172B36] dark:text-[#F1F6F4] shadow-sm';
                          if (active && st === 'Hadir') {
                            activeStyle = 'bg-[#114C5A] text-[#F1F6F4] dark:bg-[#FFC801] dark:text-[#172B36]';
                          } else if (active && st === 'Izin') {
                            activeStyle = 'bg-[#2A7B88] text-[#F1F6F4] dark:bg-[#D9E8E2] dark:text-[#172B36]';
                          } else if (active && st === 'Sakit') {
                            activeStyle = 'bg-[#FF9932] text-[#172B36]';
                          } else if (active && st === 'Alpha') {
                            activeStyle = 'bg-[#DC2626] text-white';
                          }

                          return (
                            <button
                              key={st}
                              type="button"
                              disabled={!canWrite}
                              onClick={() => handleStatusChange(row.studentId, st)}
                              className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                                active
                                  ? activeStyle
                                  : 'text-[#3C5D68] dark:text-[#96B5AF] hover:text-[#172B36] dark:hover:text-[#F1F6F4]'
                              }`}
                            >
                              {st}
                            </button>
                          );
                        })}
                      </div>

                      <input
                        type="text"
                        maxLength={200}
                        disabled={!canWrite}
                        value={row.note}
                        onChange={(e) => handleNoteChange(row.studentId, e.target.value)}
                        placeholder="Catatan (opsional)"
                        className="w-full sm:w-40 px-2.5 py-1 text-sm rounded-lg sneat-input"
                      />
                    </div>
                  </div>
                ))}
              </div>

              {canWrite && (
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-4 py-1.5 rounded-lg bg-[#114C5A] hover:bg-[#0D3C47] dark:bg-[#FFC801] dark:hover:bg-[#E5B400] disabled:opacity-60 text-[#F1F6F4] dark:text-[#172B36] text-sm font-semibold transition-colors cursor-pointer"
                  >
                    {saving
                      ? 'Menyimpan Presensi...'
                      : editingSessionId
                      ? 'Perbarui Presensi'
                      : 'Simpan Presensi'}
                  </button>
                </div>
              )}
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
