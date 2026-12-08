import React, { useMemo, useRef, useState } from 'react';
import {
  Download,
  FileSpreadsheet,
  FileUp,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  downloadStudentTemplateCsv,
  downloadStudentTemplateXlsx,
  exportStudentsAsCsv,
  exportStudentsAsXlsx,
  parseStudentPastedText,
  parseStudentSpreadsheetFileDetailed,
  SkippedImportRow,
  StudentImportRow,
} from '../services/exportService';
import { Student, StudentGender, StudentStatus, UserProfile } from '../types/domain';
import { normalizeClassKey } from '../utils/kokurikuler';
import { canManageMasterStudents, getNormalizedAssignedClass } from '../utils/rbac';

interface StudentsViewProps {
  user: UserProfile;
  students: Student[];
  onSave: (
    payload: Omit<Student, 'id' | 'createdByUid' | 'createdAt' | 'updatedAt'>,
    existingId?: string
  ) => Promise<void>;
  onImportBatch: (rows: StudentImportRow[]) => Promise<number>;
  onDelete: (studentId: string) => Promise<void>;
  onDeleteBatch: (studentIds: string[]) => Promise<number>;
  onNotify: (msg: string) => void;
}

type ImportMode = 'file' | 'paste';

export const StudentsView: React.FC<StudentsViewProps> = ({
  user,
  students,
  onSave,
  onImportBatch,
  onDelete,
  onDeleteBatch,
  onNotify,
}) => {
  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState('Semua');
  const [statusFilter, setStatusFilter] = useState<'Semua' | StudentStatus>('Semua');
  const [genderFilter, setGenderFilter] = useState<'Semua' | StudentGender>('Semua');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [batchDeleteTarget, setBatchDeleteTarget] = useState<{
    mode: 'filtered' | 'selected';
    students: Student[];
  } | null>(null);
  const [deletingBatch, setDeletingBatch] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [editing, setEditing] = useState<Student | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [nis, setNis] = useState('');
  const [nisn, setNisn] = useState('');
  const [fullName, setFullName] = useState('');
  const [className, setClassName] = useState('');
  const [gender, setGender] = useState<StudentGender>('L');
  const [status, setStatus] = useState<StudentStatus>('Aktif');

  const [importMode, setImportMode] = useState<ImportMode>('file');
  const [csvText, setCsvText] = useState('');
  const [selectedFileName, setSelectedFileName] = useState('');
  const [fileParsedRows, setFileParsedRows] = useState<StudentImportRow[]>([]);
  const [fileSkippedRows, setFileSkippedRows] = useState<SkippedImportRow[]>([]);
  const [fileSheetsProcessed, setFileSheetsProcessed] = useState<string[]>([]);
  const [skipDuplicates, setSkipDuplicates] = useState(true);
  const [importError, setImportError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const assignedClassScope = getNormalizedAssignedClass(user);
  const assignedClassKey = assignedClassScope ? normalizeClassKey(assignedClassScope) : '';

  const scopedStudents = useMemo(() => {
    if (!assignedClassKey) return students;
    return students.filter((s) => normalizeClassKey(s.className) === assignedClassKey);
  }, [students, assignedClassKey]);

  const uniqueClasses = useMemo(() => {
    const set = new Set(scopedStudents.map((s) => s.className).filter(Boolean));
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'id'));
  }, [scopedStudents]);

  const existingNisSet = useMemo(() => {
    return new Set(students.map((s) => s.nis.trim().toLowerCase()));
  }, [students]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return scopedStudents.filter((s) => {
      const matchSearch =
        !q ||
        s.fullName.toLowerCase().includes(q) ||
        s.nis.toLowerCase().includes(q) ||
        (s.nisn || '').toLowerCase().includes(q) ||
        s.className.toLowerCase().includes(q);
      const matchClass = classFilter === 'Semua' || s.className === classFilter;
      const matchStatus = statusFilter === 'Semua' || s.status === statusFilter;
      const matchGender = genderFilter === 'Semua' || s.gender === genderFilter;
      return matchSearch && matchClass && matchStatus && matchGender;
    });
  }, [scopedStudents, search, classFilter, statusFilter, genderFilter]);

  const canModify = canManageMasterStudents(user);

  const canDeleteStudent = (st: Student): boolean => {
    if (!canModify) return false;
    return user.role === 'super_admin' || user.role === 'admin' || st.createdByUid === user.uid;
  };

  const deletableFiltered = useMemo(
    () => filtered.filter((st) => canDeleteStudent(st)),
    [filtered, user.role, user.uid]
  );

  const selectedDeletableStudents = useMemo(() => {
    const selectedSet = new Set(selectedIds);
    return filtered.filter((st) => selectedSet.has(st.id) && canDeleteStudent(st));
  }, [filtered, selectedIds, user.role, user.uid]);

  const allDeletableFilteredSelected = useMemo(() => {
    if (deletableFiltered.length === 0) return false;
    const selectedSet = new Set(selectedIds);
    return deletableFiltered.every((st) => selectedSet.has(st.id));
  }, [deletableFiltered, selectedIds]);

  const hasActiveFilter =
    search.trim() !== '' ||
    classFilter !== 'Semua' ||
    statusFilter !== 'Semua' ||
    genderFilter !== 'Semua';

  const activeFilterSummary = useMemo(() => {
    const parts: string[] = [];
    if (classFilter !== 'Semua') parts.push(`Kelas ${classFilter}`);
    if (statusFilter !== 'Semua') parts.push(`Status ${statusFilter}`);
    if (genderFilter !== 'Semua') parts.push(`Jenis Kelamin ${genderFilter}`);
    if (search.trim()) parts.push(`Kata kunci "${search.trim()}"`);
    return parts.join(' · ');
  }, [classFilter, statusFilter, genderFilter, search]);

  const toggleSelectAllFiltered = () => {
    const targetIds = deletableFiltered.map((s) => s.id);
    if (allDeletableFilteredSelected) {
      const targetSet = new Set(targetIds);
      setSelectedIds((prev) => prev.filter((id) => !targetSet.has(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...targetIds])));
    }
  };

  const toggleRowSelected = (studentId: string, checked: boolean) => {
    setSelectedIds((prev) =>
      checked ? Array.from(new Set([...prev, studentId])) : prev.filter((id) => id !== studentId)
    );
  };

  const handleConfirmBatchDelete = async () => {
    if (!batchDeleteTarget || batchDeleteTarget.students.length === 0) return;
    setDeletingBatch(true);
    try {
      const ids = batchDeleteTarget.students.map((s) => s.id);
      await onDeleteBatch(ids);
      const deletedSet = new Set(ids);
      setSelectedIds((prev) => prev.filter((id) => !deletedSet.has(id)));
      setBatchDeleteTarget(null);
    } catch (err) {
      onNotify(
        err instanceof Error ? `Gagal menghapus data siswa: ${err.message}` : 'Gagal menghapus data siswa.'
      );
    } finally {
      setDeletingBatch(false);
    }
  };

  const pastedRows = useMemo(() => parseStudentPastedText(csvText), [csvText]);
  const rawImportRows = importMode === 'file' ? fileParsedRows : pastedRows;

  const { rowsToImport, duplicateCount } = useMemo(() => {
    const seenInImport = new Set<string>();
    const valid: StudentImportRow[] = [];
    let dupes = 0;

    for (const row of rawImportRows) {
      const key = row.nis.trim().toLowerCase();
      const isDuplicate = existingNisSet.has(key) || seenInImport.has(key);
      if (isDuplicate) {
        dupes += 1;
        if (skipDuplicates) continue;
      }
      seenInImport.add(key);
      valid.push(row);
    }
    return { rowsToImport: valid, duplicateCount: dupes };
  }, [rawImportRows, existingNisSet, skipDuplicates]);

  const openCreate = () => {
    setEditing(null);
    setNis('');
    setNisn('');
    setFullName('');
    setClassName('');
    setGender('L');
    setStatus('Aktif');
    setModalOpen(true);
  };

  const openEdit = (st: Student) => {
    setEditing(st);
    setNis(st.nis);
    setNisn(st.nisn || '');
    setFullName(st.fullName);
    setClassName(st.className);
    setGender(st.gender);
    setStatus(st.status);
    setModalOpen(true);
  };

  const resetImportModal = () => {
    setImportOpen(false);
    setImportMode('file');
    setCsvText('');
    setSelectedFileName('');
    setFileParsedRows([]);
    setFileSkippedRows([]);
    setFileSheetsProcessed([]);
    setImportError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nis.trim() || !fullName.trim() || !className.trim()) return;
    setSaving(true);
    try {
      await onSave(
        {
          nis: nis.trim(),
          nisn: nisn.trim(),
          fullName: fullName.trim(),
          className: className.trim(),
          gender,
          status,
        },
        editing?.id
      );
      setModalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportError(null);
    setSelectedFileName(file.name);
    try {
      const result = await parseStudentSpreadsheetFileDetailed(file);
      setFileParsedRows(result.rows);
      setFileSkippedRows(result.skippedRows);
      setFileSheetsProcessed(result.sheetsProcessed);
      if (result.rows.length === 0) {
        setImportError(
          'Tidak ditemukan baris siswa valid pada berkas ini. Pastikan terdapat kolom NIS/NISN, Nama Lengkap, dan Kelas.'
        );
      }
    } catch {
      setFileParsedRows([]);
      setFileSkippedRows([]);
      setFileSheetsProcessed([]);
      setImportError('Berkas tidak dapat dibaca. Gunakan format .xlsx, .xls, atau .csv yang valid.');
    }
  };

  const handleImportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setImportError(null);

    if (rowsToImport.length === 0) {
      setImportError(
        rawImportRows.length > 0 && skipDuplicates
          ? 'Semua NIS pada data impor sudah terdaftar di sistem.'
          : 'Belum ada data siswa valid untuk diimpor. Unggah berkas Excel/CSV atau tempel data terlebih dahulu.'
      );
      return;
    }

    setSaving(true);
    try {
      await onImportBatch(rowsToImport);
      resetImportModal();
    } catch (err) {
      setImportError(
        err instanceof Error
          ? `Sebagian atau seluruh data gagal disimpan: ${err.message}`
          : 'Terjadi kesalahan saat menyimpan data impor siswa ke basis data.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleExportCsv = () => {
    const safeDate = new Date().toISOString().slice(0, 10);
    exportStudentsAsCsv(filtered, `data_siswa_${safeDate}.csv`);
    onNotify(`${filtered.length} data siswa berhasil diekspor ke CSV.`);
  };

  const handleExportXlsx = () => {
    const safeDate = new Date().toISOString().slice(0, 10);
    exportStudentsAsXlsx(filtered, `data_siswa_${safeDate}.xlsx`);
    onNotify(`${filtered.length} data siswa berhasil diekspor ke Excel (.xlsx).`);
  };

  return (
    <div className="space-y-4">
      {!canModify && (
        <div className="sneat-card rounded-lg px-4 py-2.5 text-xs text-[#3C5D68] dark:text-[#D9E8E2] flex flex-wrap items-center justify-between gap-2">
          <span>
            {assignedClassScope
              ? `Cakupan Wali Kelas (Baca Saja): Menampilkan peserta didik untuk Kelas ${assignedClassScope}. Perubahan data induk siswa dikelola oleh Admin / Koordinator Ekskul.`
              : 'Mode Baca Saja: Perubahan data induk siswa (tambah, impor, ubah, dan hapus) hanya tersedia untuk Admin Sekolah dan Koordinator Ekstrakurikuler.'}
          </span>
        </div>
      )}

      {/* Filter & Action Toolbar */}
      <div className="sneat-card rounded-lg p-3.5 sm:p-4 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row gap-2.5 flex-1">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-[#3C5D68] dark:text-[#96B5AF] absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari NIS, NISN, atau nama siswa..."
              className="w-full pl-8 pr-2.5 py-1.5 text-sm rounded-lg sneat-input"
            />
          </div>

          <select
            value={classFilter}
            onChange={(e) => setClassFilter(e.target.value)}
            disabled={Boolean(assignedClassScope)}
            className="px-2.5 py-1.5 text-sm rounded-lg sneat-input disabled:opacity-60"
          >
            <option value="Semua">
              {assignedClassScope ? `Kelas Binaan: ${assignedClassScope}` : 'Semua Kelas'}
            </option>
            {uniqueClasses.map((cls) => (
              <option key={cls} value={cls}>
                Kelas {cls}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'Semua' | StudentStatus)}
            className="px-2.5 py-1.5 text-sm rounded-lg sneat-input"
          >
            <option value="Semua">Semua Status</option>
            <option value="Aktif">Aktif</option>
            <option value="Nonaktif">Nonaktif</option>
          </select>

          <select
            value={genderFilter}
            onChange={(e) => setGenderFilter(e.target.value as 'Semua' | StudentGender)}
            className="px-2.5 py-1.5 text-sm rounded-lg sneat-input"
          >
            <option value="Semua">Semua L/P</option>
            <option value="L">Laki-laki (L)</option>
            <option value="P">Perempuan (P)</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#9CB8AE] dark:border-[#3A6173] bg-white dark:bg-[#1F3845] hover:bg-[#F1F6F4] dark:hover:bg-[#254352] disabled:opacity-50 text-sm font-medium text-[#172B36] dark:text-[#F1F6F4] whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Ekspor CSV</span>
          </button>

          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={handleExportXlsx}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#9CB8AE] dark:border-[#3A6173] bg-[#D9E8E2]/80 dark:bg-[#114C5A] hover:bg-[#D9E8E2] dark:hover:bg-[#114C5A]/80 disabled:opacity-50 text-sm font-semibold text-[#114C5A] dark:text-[#F1F6F4] whitespace-nowrap cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Ekspor Excel (.xlsx)</span>
          </button>

          {canModify && (
            <>
              <button
                type="button"
                onClick={() => setImportOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E0AD00] dark:border-[#FFC801]/50 bg-[#FFC801]/25 hover:bg-[#FFC801]/40 dark:bg-[#FFC801]/15 dark:hover:bg-[#FFC801]/25 text-sm font-semibold text-[#172B36] dark:text-[#FFC801] whitespace-nowrap cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Impor Excel / CSV</span>
              </button>
              <button
                type="button"
                onClick={openCreate}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#114C5A] hover:bg-[#0D3C47] dark:bg-[#FFC801] dark:hover:bg-[#E5B400] text-[#F1F6F4] dark:text-[#172B36] text-sm font-semibold whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Tambah Siswa</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Empty State */}
      {filtered.length === 0 ? (
        <div className="sneat-card rounded-lg p-8 text-center">
          <h2 className="font-display font-semibold text-base text-[#172B36] dark:text-[#F1F6F4] mb-1">
            Data Siswa Kosong
          </h2>
          <p className="text-sm text-[#3C5D68] dark:text-[#D9E8E2] mb-4">
            Tambahkan data induk siswa secara satuan atau impor langsung dari berkas Excel (.xlsx) / CSV.
          </p>
          {canModify && (
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => setImportOpen(true)}
                className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg border border-[#9CB8AE] dark:border-[#3A6173] bg-white dark:bg-[#1F3845] hover:bg-[#F1F6F4] dark:hover:bg-[#254352] text-sm font-medium text-[#172B36] dark:text-[#F1F6F4] cursor-pointer"
              >
                <Upload className="w-4 h-4" />
                <span>Impor Excel / CSV</span>
              </button>
              <button
                type="button"
                onClick={openCreate}
                className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg bg-[#114C5A] hover:bg-[#0D3C47] dark:bg-[#FFC801] dark:hover:bg-[#E5B400] text-[#F1F6F4] dark:text-[#172B36] text-sm font-semibold cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Tambah Siswa Pertama</span>
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="sneat-card rounded-lg overflow-hidden">
          <div className="px-4 py-2 border-b border-[#C2D5CE] dark:border-[#284756] bg-[#F1F6F4] dark:bg-[#1F3845] flex flex-wrap items-center justify-between gap-2.5 text-xs text-[#3C5D68] dark:text-[#D9E8E2]">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="font-medium tabular-nums">
                Menampilkan <strong className="text-[#172B36] dark:text-[#F1F6F4]">{filtered.length}</strong>{' '}
                dari <strong className="text-[#172B36] dark:text-[#F1F6F4]">{scopedStudents.length}</strong> siswa
              </span>
              {hasActiveFilter && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setClassFilter('Semua');
                    setStatusFilter('Semua');
                    setGenderFilter('Semua');
                  }}
                  className="text-xs text-[#114C5A] dark:text-[#FFC801] font-semibold hover:underline cursor-pointer"
                >
                  Reset Filter
                </button>
              )}
            </div>

            {canModify ? (
              <div className="flex flex-wrap items-center gap-2">
                {selectedDeletableStudents.length > 0 && (
                  <>
                    <button
                      type="button"
                      onClick={() => setSelectedIds([])}
                      className="text-xs font-medium text-[#3C5D68] dark:text-[#96B5AF] hover:underline cursor-pointer"
                    >
                      Bersihkan Pilihan ({selectedDeletableStudents.length})
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setBatchDeleteTarget({
                          mode: 'selected',
                          students: selectedDeletableStudents,
                        })
                      }
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#DC2626] hover:bg-[#B91C1C] text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Hapus Terpilih ({selectedDeletableStudents.length})</span>
                    </button>
                  </>
                )}
                {deletableFiltered.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      setBatchDeleteTarget({
                        mode: 'filtered',
                        students: deletableFiltered,
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-red-200 dark:border-red-500/40 bg-red-50 dark:bg-red-500/15 hover:bg-red-100 dark:hover:bg-red-500/25 text-xs font-semibold text-[#DC2626] dark:text-red-300 whitespace-nowrap cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Hapus Terfilter ({deletableFiltered.length})</span>
                  </button>
                )}
              </div>
            ) : (
              <span>Format Ekspor: .xlsx & .csv</span>
            )}
          </div>

          {/* Desktop Table View */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#C2D5CE] dark:border-[#284756] sneat-table-head text-xs font-semibold">
                  {canModify && (
                    <th className="py-1.5 pl-3 pr-2 w-9">
                      <input
                        type="checkbox"
                        checked={allDeletableFilteredSelected}
                        disabled={deletableFiltered.length === 0}
                        onChange={toggleSelectAllFiltered}
                        aria-label="Pilih semua siswa hasil filter"
                        className="w-4 h-4 accent-[#114C5A] dark:accent-[#FFC801] cursor-pointer"
                      />
                    </th>
                  )}
                  <th className="py-1.5 px-2.5">NIS</th>
                  <th className="py-1.5 px-2.5">NISN</th>
                  <th className="py-1.5 px-2.5">Nama Lengkap</th>
                  <th className="py-1.5 px-2.5">Kelas</th>
                  <th className="py-1.5 px-2.5">L/P</th>
                  <th className="py-1.5 px-2.5">Status</th>
                  {canModify && <th className="py-1.5 px-3 text-right">Aksi</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#C2D5CE] dark:divide-[#284756] text-sm leading-snug">
                {filtered.map((st) => {
                  const rowSelected = selectedIds.includes(st.id);
                  const rowDeletable = canDeleteStudent(st);
                  return (
                    <tr
                      key={st.id}
                      className={`hover:bg-[#F1F6F4] dark:hover:bg-[#1F3845] ${
                        rowSelected ? 'bg-[#D9E8E2]/55 dark:bg-[#114C5A]/30' : ''
                      }`}
                    >
                      {canModify && (
                        <td className="py-1.5 pl-3 pr-2">
                          <input
                            type="checkbox"
                            checked={rowSelected}
                            disabled={!rowDeletable}
                            onChange={(e) => toggleRowSelected(st.id, e.target.checked)}
                            aria-label={`Pilih ${st.fullName}`}
                            className="w-4 h-4 accent-[#114C5A] dark:accent-[#FFC801] cursor-pointer disabled:opacity-40"
                          />
                        </td>
                      )}
                      <td className="py-1.5 px-2.5 tabular-nums text-sm text-[#3C5D68] dark:text-[#D9E8E2] whitespace-nowrap">
                        {st.nis}
                      </td>
                      <td className="py-1.5 px-2.5 tabular-nums text-sm text-[#3C5D68] dark:text-[#D9E8E2] whitespace-nowrap">
                        {st.nisn || '-'}
                      </td>
                      <td className="py-1.5 px-2.5 font-semibold text-[#172B36] dark:text-[#F1F6F4]">
                        {st.fullName}
                      </td>
                      <td className="py-1.5 px-2.5 text-[#172B36] dark:text-[#D9E8E2] whitespace-nowrap">
                        {st.className}
                      </td>
                      <td className="py-1.5 px-2.5 text-[#172B36] dark:text-[#D9E8E2]">{st.gender}</td>
                      <td className="py-1.5 px-2.5">
                        <span
                          className={`text-xs font-semibold ${
                            st.status === 'Aktif'
                              ? 'text-[#114C5A] dark:text-[#FFC801]'
                              : 'text-[#3C5D68] dark:text-[#96B5AF]'
                          }`}
                        >
                          {st.status}
                        </span>
                      </td>
                      {canModify && (
                        <td className="py-1.5 px-3 text-right">
                          <div className="inline-flex items-center gap-0.5">
                            <button
                              type="button"
                              onClick={() => openEdit(st)}
                              aria-label={`Ubah ${st.fullName}`}
                              className="p-1 rounded-md text-[#3C5D68] dark:text-[#D9E8E2] hover:text-[#114C5A] dark:hover:text-[#FFC801] hover:bg-[#D9E8E2]/70 dark:hover:bg-[#1F3845] cursor-pointer"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            {rowDeletable && (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(st.id)}
                                aria-label={`Hapus ${st.fullName}`}
                                className="p-1 rounded-md text-[#DC2626] hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/10 cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile Card View */}
          <div className="md:hidden divide-y divide-[#C2D5CE] dark:divide-[#284756]">
            {canModify && deletableFiltered.length > 0 && (
              <div className="px-4 py-2 bg-[#F1F6F4] dark:bg-[#1F3845] flex items-center justify-between text-xs">
                <label className="inline-flex items-center gap-2 text-[#172B36] dark:text-[#D9E8E2] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={allDeletableFilteredSelected}
                    onChange={toggleSelectAllFiltered}
                    className="w-4 h-4 accent-[#114C5A] dark:accent-[#FFC801]"
                  />
                  <span>Pilih semua terfilter ({deletableFiltered.length})</span>
                </label>
              </div>
            )}
            {filtered.map((st) => {
              const rowSelected = selectedIds.includes(st.id);
              const rowDeletable = canDeleteStudent(st);
              return (
                <div
                  key={st.id}
                  className={`p-3.5 flex items-start justify-between gap-3 ${
                    rowSelected ? 'bg-[#D9E8E2]/55 dark:bg-[#114C5A]/30' : ''
                  }`}
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    {canModify && (
                      <input
                        type="checkbox"
                        checked={rowSelected}
                        disabled={!rowDeletable}
                        onChange={(e) => toggleRowSelected(st.id, e.target.checked)}
                        aria-label={`Pilih ${st.fullName}`}
                        className="w-4 h-4 mt-0.5 accent-[#114C5A] dark:accent-[#FFC801] shrink-0 disabled:opacity-40"
                      />
                    )}
                    <div className="min-w-0">
                      <p className="font-semibold text-sm text-[#172B36] dark:text-[#F1F6F4] truncate">
                        {st.fullName}
                      </p>
                      <p className="text-xs text-[#3C5D68] dark:text-[#D9E8E2] mt-0.5 tabular-nums">
                        NIS {st.nis} · NISN {st.nisn || '-'} · {st.className} ·{' '}
                        {st.gender === 'L' ? 'Laki-laki' : 'Perempuan'} ·{' '}
                        <span className={st.status === 'Aktif' ? 'text-[#114C5A] dark:text-[#FFC801] font-semibold' : ''}>
                          {st.status}
                        </span>
                      </p>
                    </div>
                  </div>
                  {canModify && (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEdit(st)}
                        className="p-1.5 rounded-md text-[#3C5D68] dark:text-[#D9E8E2] hover:text-[#114C5A] dark:hover:text-[#FFC801] cursor-pointer"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      {rowDeletable && (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(st.id)}
                          className="p-1.5 rounded-md text-[#DC2626] dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Single Add / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0F1F28]/70 backdrop-blur-[1px]">
          <div className="sneat-card w-full max-w-md rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#C2D5CE] dark:border-[#284756] flex items-center justify-between">
              <h2 className="font-display font-semibold text-base text-[#172B36] dark:text-[#F1F6F4]">
                {editing ? 'Ubah Data Siswa' : 'Tambah Siswa Baru'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 rounded-lg text-[#3C5D68] dark:text-[#D9E8E2] hover:bg-[#D9E8E2]/60 dark:hover:bg-[#1F3845] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-5 space-y-3.5">
              {!editing && (
                <div className="p-2.5 rounded-lg bg-[#F1F6F4] dark:bg-[#1F3845] border border-[#C2D5CE] dark:border-[#284756] flex items-center justify-between gap-2">
                  <span className="text-xs text-[#3C5D68] dark:text-[#D9E8E2]">
                    Ingin menambah banyak siswa sekaligus?
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setModalOpen(false);
                      setImportOpen(true);
                    }}
                    className="text-xs font-semibold text-[#114C5A] dark:text-[#FFC801] hover:underline whitespace-nowrap cursor-pointer"
                  >
                    Impor Excel / CSV
                  </button>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-[#172B36] dark:text-[#D9E8E2] mb-1">
                    Nomor Induk Siswa (NIS)
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={30}
                    value={nis}
                    onChange={(e) => setNis(e.target.value)}
                    placeholder="Contoh: 2025010"
                    className="w-full px-3 py-1.5 text-sm tabular-nums rounded-lg sneat-input"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#172B36] dark:text-[#D9E8E2] mb-1">
                    NISN
                  </label>
                  <input
                    type="text"
                    maxLength={20}
                    value={nisn}
                    onChange={(e) => setNisn(e.target.value)}
                    placeholder="Contoh: 0152025010"
                    className="w-full px-3 py-1.5 text-sm tabular-nums rounded-lg sneat-input"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#172B36] dark:text-[#D9E8E2] mb-1">
                  Nama Lengkap Siswa
                </label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Nama lengkap sesuai rapor"
                  className="w-full px-3 py-1.5 text-sm rounded-lg sneat-input"
                />
              </div>

              <div className="grid grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-[#172B36] dark:text-[#D9E8E2] mb-1">
                    Kelas
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={30}
                    value={className}
                    onChange={(e) => setClassName(e.target.value)}
                    placeholder="Contoh: 4-A"
                    className="w-full px-3 py-1.5 text-sm rounded-lg sneat-input"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#172B36] dark:text-[#D9E8E2] mb-1">
                    Jenis Kelamin
                  </label>
                  <select
                    value={gender}
                    onChange={(e) => setGender(e.target.value as StudentGender)}
                    className="w-full px-3 py-1.5 text-sm rounded-lg sneat-input"
                  >
                    <option value="L">Laki-laki (L)</option>
                    <option value="P">Perempuan (P)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#172B36] dark:text-[#D9E8E2] mb-1">
                  Status Siswa
                </label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as StudentStatus)}
                  className="w-full px-3 py-1.5 text-sm rounded-lg sneat-input"
                >
                  <option value="Aktif">Aktif</option>
                  <option value="Nonaktif">Nonaktif</option>
                </select>
              </div>

              <div className="pt-2 flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-3.5 py-1.5 rounded-lg border border-[#9CB8AE] dark:border-[#3A6173] text-sm font-medium text-[#172B36] dark:text-[#D9E8E2] hover:bg-[#F1F6F4] dark:hover:bg-[#1F3845] cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-3.5 py-1.5 rounded-lg bg-[#114C5A] hover:bg-[#0D3C47] dark:bg-[#FFC801] dark:hover:bg-[#E5B400] disabled:opacity-60 text-[#F1F6F4] dark:text-[#172B36] text-sm font-semibold cursor-pointer"
                >
                  {saving ? 'Menyimpan...' : 'Simpan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Excel / CSV Import Modal */}
      {importOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0F1F28]/70 backdrop-blur-[1px]">
          <div className="sneat-card w-full max-w-2xl rounded-lg overflow-hidden max-h-[92vh] flex flex-col">
            <div className="px-5 py-3.5 border-b border-[#C2D5CE] dark:border-[#284756] flex items-center justify-between shrink-0">
              <div>
                <h2 className="font-display font-semibold text-base text-[#172B36] dark:text-[#F1F6F4]">
                  Impor Excel / CSV Data Tambah Siswa
                </h2>
                <p className="text-xs text-[#3C5D68] dark:text-[#96B5AF] mt-0.5">
                  Mendukung file Excel (.xlsx, .xls), CSV (.csv), atau tempel langsung dari spreadsheet.
                </p>
              </div>
              <button
                type="button"
                onClick={resetImportModal}
                aria-label="Tutup modal impor"
                className="p-1 rounded-lg text-[#3C5D68] dark:text-[#D9E8E2] hover:bg-[#D9E8E2]/60 dark:hover:bg-[#1F3845] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleImportSubmit} className="p-5 space-y-4 overflow-y-auto">
              {/* Template Download Strip */}
              <div className="p-3 rounded-lg bg-[#F1F6F4] dark:bg-[#1F3845] border border-[#C2D5CE] dark:border-[#284756] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="text-xs">
                  <p className="font-semibold text-[#172B36] dark:text-[#F1F6F4]">
                    Unduh Format Template Siswa
                  </p>
                  <p className="text-[#3C5D68] dark:text-[#96B5AF] mt-0.5">
                    Kolom: NIS, NISN, Nama Lengkap, Kelas, L/P, Status
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      downloadStudentTemplateXlsx();
                      onNotify('Template Excel (.xlsx) siswa berhasil diunduh.');
                    }}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#9CB8AE] dark:border-[#3A6173] bg-[#D9E8E2]/80 dark:bg-[#114C5A] text-xs font-semibold text-[#114C5A] dark:text-[#F1F6F4] hover:bg-[#D9E8E2] dark:hover:bg-[#114C5A]/80 cursor-pointer"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                    <span>Template .xlsx</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      downloadStudentTemplateCsv();
                      onNotify('Template CSV siswa berhasil diunduh.');
                    }}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#9CB8AE] dark:border-[#3A6173] bg-white dark:bg-[#172B36] text-xs font-medium text-[#172B36] dark:text-[#F1F6F4] hover:bg-[#D9E8E2]/50 dark:hover:bg-[#254352] cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Template .csv</span>
                  </button>
                </div>
              </div>

              {/* Mode Switcher */}
              <div className="inline-flex rounded-lg bg-[#D9E8E2]/70 dark:bg-[#0F1F28] border border-[#C2D5CE] dark:border-[#284756] p-1 gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setImportMode('file');
                    setImportError(null);
                  }}
                  className={`px-3 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                    importMode === 'file'
                      ? 'bg-white dark:bg-[#1F3845] text-[#114C5A] dark:text-[#FFC801] font-semibold shadow-sm'
                      : 'text-[#3C5D68] dark:text-[#D9E8E2]'
                  }`}
                >
                  Unggah Berkas (.xlsx / .csv)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setImportMode('paste');
                    setImportError(null);
                  }}
                  className={`px-3 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                    importMode === 'paste'
                      ? 'bg-white dark:bg-[#1F3845] text-[#114C5A] dark:text-[#FFC801] font-semibold shadow-sm'
                      : 'text-[#3C5D68] dark:text-[#D9E8E2]'
                  }`}
                >
                  Tempel dari Excel / Sheets
                </button>
              </div>

              {importMode === 'file' ? (
                <div>
                  <label className="block rounded-lg border-2 border-dashed border-[#9CB8AE] dark:border-[#3A6173] hover:border-[#114C5A] dark:hover:border-[#FFC801] bg-[#F1F6F4] dark:bg-[#1F3845] p-5 text-center cursor-pointer transition-colors">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".xlsx,.xls,.csv"
                      onChange={handleFileSelected}
                      className="sr-only"
                    />
                    <FileUp className="w-7 h-7 text-[#114C5A] dark:text-[#FFC801] mx-auto mb-1.5" />
                    <p className="text-sm font-semibold text-[#172B36] dark:text-[#F1F6F4]">
                      {selectedFileName
                        ? `Berkas dipilih: ${selectedFileName}`
                        : 'Pilih berkas Excel (.xlsx / .xls) atau CSV (.csv)'}
                    </p>
                    <p className="text-xs text-[#3C5D68] dark:text-[#96B5AF] mt-0.5">
                      Klik di sini untuk menelusuri file dari komputer atau ponsel Anda
                    </p>
                  </label>
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-semibold text-[#172B36] dark:text-[#D9E8E2] mb-1">
                    Tempel Baris Data (NIS, NISN, Nama Lengkap, Kelas, L/P, Status)
                  </label>
                  <textarea
                    rows={5}
                    value={csvText}
                    onChange={(e) => {
                      setCsvText(e.target.value);
                      if (importError) setImportError(null);
                    }}
                    placeholder={`2025101,0152025101,Nadia Kusuma Putri,4-A,P,Aktif\n2025102,0152025102,Rizky Ramadhan,4-B,L,Aktif`}
                    className="w-full px-3 py-2 text-sm tabular-nums rounded-lg sneat-input"
                  />
                </div>
              )}

              {importError && (
                <div
                  role="alert"
                  className="p-3 rounded-lg bg-red-50 dark:bg-red-500/15 border border-red-200 dark:border-red-500/40 text-xs font-medium text-[#DC2626] dark:text-red-300"
                >
                  {importError}
                </div>
              )}

              {/* Live Parsed Preview Table */}
              {rawImportRows.length > 0 && (
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <span className="font-semibold text-[#172B36] dark:text-[#F1F6F4] tabular-nums">
                        Pratinjau Data: {rowsToImport.length} siap diimpor
                        {importMode === 'file' && fileSheetsProcessed.length > 1 && (
                          <span className="text-[#114C5A] dark:text-[#FFC801] font-medium">
                            {' '}
                            (dari {fileSheetsProcessed.length} sheet)
                          </span>
                        )}
                      </span>
                      {duplicateCount > 0 && (
                        <span className="block text-xs text-[#3C5D68] dark:text-[#96B5AF]">
                          {duplicateCount} NIS duplikat {skipDuplicates ? 'dilewati' : 'disertakan'}
                        </span>
                      )}
                    </div>
                    <label className="inline-flex items-center gap-2 text-xs text-[#172B36] dark:text-[#D9E8E2] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={skipDuplicates}
                        onChange={(e) => setSkipDuplicates(e.target.checked)}
                        className="w-3.5 h-3.5 accent-[#114C5A] dark:accent-[#FFC801]"
                      />
                      <span>Lewati NIS yang sudah terdaftar</span>
                    </label>
                  </div>

                  {importMode === 'file' && fileSkippedRows.length > 0 && (
                    <div className="p-2.5 rounded-lg bg-[#FF9932]/20 dark:bg-[#FF9932]/15 border border-[#E07F1F] dark:border-[#FF9932]/40 text-xs text-[#172B36] dark:text-[#FF9932] space-y-1">
                      <p className="font-semibold tabular-nums">
                        {fileSkippedRows.length} baris dilewati karena data wajib belum lengkap:
                      </p>
                      <ul className="list-disc pl-4 space-y-0.5 text-xs">
                        {fileSkippedRows.slice(0, 5).map((sk, idx) => (
                          <li key={`${sk.sheetName}-${sk.rowNumber}-${idx}`}>
                            Sheet <strong>{sk.sheetName}</strong> baris {sk.rowNumber}: {sk.reason} (
                            {sk.preview})
                          </li>
                        ))}
                        {fileSkippedRows.length > 5 && (
                          <li>... dan {fileSkippedRows.length - 5} baris lainnya.</li>
                        )}
                      </ul>
                    </div>
                  )}

                  <div className="border border-[#C2D5CE] dark:border-[#284756] rounded-lg overflow-hidden">
                    <div className="max-h-52 overflow-y-auto">
                      <table className="w-full text-left border-collapse">
                        <thead className="sticky top-0 z-10">
                          <tr className="sneat-table-head border-b border-[#C2D5CE] dark:border-[#284756] text-xs">
                            <th className="py-2 px-2.5">#</th>
                            <th className="py-2 px-2.5">NIS</th>
                            <th className="py-2 px-2.5">NISN</th>
                            <th className="py-2 px-2.5">Nama Lengkap</th>
                            <th className="py-2 px-2.5">Kelas</th>
                            <th className="py-2 px-2.5">L/P</th>
                            <th className="py-2 px-2.5">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#C2D5CE] dark:divide-[#284756] text-sm">
                          {rowsToImport.slice(0, 100).map((row, idx) => (
                            <tr key={`${row.nis}-${idx}`}>
                              <td className="py-1.5 px-2.5 tabular-nums text-[#3C5D68] dark:text-[#96B5AF]">
                                {idx + 1}
                              </td>
                              <td className="py-1.5 px-2.5 tabular-nums">{row.nis}</td>
                              <td className="py-1.5 px-2.5 tabular-nums">{row.nisn || '-'}</td>
                              <td className="py-1.5 px-2.5 font-medium text-[#172B36] dark:text-[#F1F6F4]">
                                {row.fullName}
                              </td>
                              <td className="py-1.5 px-2.5">{row.className}</td>
                              <td className="py-1.5 px-2.5">{row.gender}</td>
                              <td className="py-1.5 px-2.5">{row.status}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    {rowsToImport.length > 100 && (
                      <div className="px-3 py-1.5 bg-[#F1F6F4] dark:bg-[#1F3845] border-t border-[#C2D5CE] dark:border-[#284756] text-xs text-[#3C5D68] dark:text-[#D9E8E2] tabular-nums">
                        Menampilkan 100 dari {rowsToImport.length} siswa siap diimpor (seluruh{' '}
                        {rowsToImport.length} baris akan disimpan).
                      </div>
                    )}
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2.5 pt-2 border-t border-[#C2D5CE] dark:border-[#284756]">
                <button
                  type="button"
                  onClick={resetImportModal}
                  className="px-3.5 py-1.5 rounded-lg border border-[#9CB8AE] dark:border-[#3A6173] text-sm font-medium text-[#172B36] dark:text-[#D9E8E2] hover:bg-[#F1F6F4] dark:hover:bg-[#1F3845] cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving || rowsToImport.length === 0}
                  className="px-3.5 py-1.5 rounded-lg bg-[#114C5A] hover:bg-[#0D3C47] dark:bg-[#FFC801] dark:hover:bg-[#E5B400] disabled:opacity-50 text-[#F1F6F4] dark:text-[#172B36] text-sm font-semibold cursor-pointer"
                >
                  {saving
                    ? 'Mengimpor...'
                    : `Impor ${rowsToImport.length > 0 ? `${rowsToImport.length} ` : ''}Siswa`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Single Delete Confirmation Modal */}
      {confirmDeleteId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0F1F28]/70 backdrop-blur-[1px]">
          <div className="sneat-card w-full max-w-md rounded-lg p-5">
            <h2 className="font-display font-semibold text-base text-[#172B36] dark:text-[#F1F6F4] mb-1.5">
              Hapus Data Siswa?
            </h2>
            <p className="text-sm text-[#3C5D68] dark:text-[#D9E8E2] mb-5">
              Data induk siswa akan dihapus dari daftar master.
            </p>
            <div className="flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmDeleteId(null)}
                className="px-3.5 py-1.5 rounded-lg border border-[#9CB8AE] dark:border-[#3A6173] text-sm font-medium text-[#172B36] dark:text-[#D9E8E2] hover:bg-[#F1F6F4] dark:hover:bg-[#1F3845] cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={async () => {
                  const target = confirmDeleteId;
                  setConfirmDeleteId(null);
                  await onDelete(target);
                }}
                className="px-3.5 py-1.5 rounded-lg bg-[#DC2626] hover:bg-[#B91C1C] text-white text-sm font-medium cursor-pointer"
              >
                Hapus
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Filtered / Selected Batch Delete Confirmation Modal */}
      {batchDeleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0F1F28]/70 backdrop-blur-[1px]">
          <div className="sneat-card w-full max-w-lg rounded-lg p-5 space-y-3.5">
            <div>
              <h2 className="font-display font-semibold text-base text-[#172B36] dark:text-[#F1F6F4]">
                {batchDeleteTarget.mode === 'filtered'
                  ? `Hapus ${batchDeleteTarget.students.length} Data Siswa Terfilter?`
                  : `Hapus ${batchDeleteTarget.students.length} Data Siswa Terpilih?`}
              </h2>
              <p className="text-sm text-[#3C5D68] dark:text-[#D9E8E2] mt-1">
                Tindakan ini akan menghapus permanen{' '}
                <strong className="text-[#DC2626] dark:text-red-400">
                  {batchDeleteTarget.students.length} siswa
                </strong>{' '}
                dari data master siswa.
              </p>
            </div>

            {batchDeleteTarget.mode === 'filtered' && (
              <div className="p-2.5 rounded-lg bg-[#F1F6F4] dark:bg-[#1F3845] border border-[#C2D5CE] dark:border-[#284756] text-xs">
                <p className="font-semibold text-[#172B36] dark:text-[#F1F6F4]">
                  Filter Aktif:
                </p>
                <p className="text-[#3C5D68] dark:text-[#D9E8E2] mt-0.5">
                  {activeFilterSummary || 'Tidak ada filter aktif (seluruh data siswa yang dapat Anda kelola)'}
                </p>
              </div>
            )}

            <div className="border border-[#C2D5CE] dark:border-[#284756] rounded-lg max-h-40 overflow-y-auto divide-y divide-[#C2D5CE] dark:divide-[#284756] text-xs">
              {batchDeleteTarget.students.slice(0, 10).map((st) => (
                <div key={st.id} className="px-3 py-1.5 flex items-center justify-between gap-2">
                  <span className="font-medium text-[#172B36] dark:text-[#F1F6F4] truncate">
                    {st.fullName}
                  </span>
                  <span className="tabular-nums text-[#3C5D68] dark:text-[#96B5AF] shrink-0">
                    {st.nis} · {st.className}
                  </span>
                </div>
              ))}
              {batchDeleteTarget.students.length > 10 && (
                <div className="px-3 py-1.5 bg-[#F1F6F4] dark:bg-[#1F3845] text-[#3C5D68] dark:text-[#D9E8E2] tabular-nums">
                  ... dan {batchDeleteTarget.students.length - 10} siswa lainnya.
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2.5 pt-1">
              <button
                type="button"
                disabled={deletingBatch}
                onClick={() => setBatchDeleteTarget(null)}
                className="px-3.5 py-1.5 rounded-lg border border-[#9CB8AE] dark:border-[#3A6173] text-sm font-medium text-[#172B36] dark:text-[#D9E8E2] hover:bg-[#F1F6F4] dark:hover:bg-[#1F3845] cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={deletingBatch}
                onClick={handleConfirmBatchDelete}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#DC2626] hover:bg-[#B91C1C] disabled:opacity-60 text-white text-sm font-medium cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                <span>
                  {deletingBatch
                    ? 'Menghapus...'
                    : `Ya, Hapus (${batchDeleteTarget.students.length}) Siswa`}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
