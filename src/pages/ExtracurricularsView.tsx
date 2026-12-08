import React, { useMemo, useState } from 'react';
import { ListChecks, Pencil, Plus, Search, Sparkles, Trash2, X } from 'lucide-react';
import {
  DEFAULT_GENERIC_INDICATORS,
  EXTRACURRICULAR_INDICATOR_PRESETS,
  resolveExtracurricularIndicators,
  sanitizeIndicators,
} from '../constants/indicators';
import { EkskulCategory, Extracurricular, UserProfile } from '../types/domain';
import {
  canCreateExtracurricular,
  canDeleteEkskulItem,
  canEditEkskulItem,
  canManageAllExtracurriculars,
} from '../utils/rbac';

interface ExtracurricularsViewProps {
  user: UserProfile;
  extracurriculars: Extracurricular[];
  staffUsers: UserProfile[];
  onSave: (
    payload: Omit<Extracurricular, 'id' | 'createdByUid' | 'createdAt' | 'updatedAt'>,
    existingId?: string
  ) => Promise<void>;
  onSeedStandard: () => Promise<void>;
  onDelete: (ekskulId: string) => Promise<void>;
}

const CATEGORIES: EkskulCategory[] = [
  'Wajib',
  'Olahraga',
  'Seni & Budaya',
  'Sains & Teknologi',
  'Keagamaan',
  'Kepemimpinan',
];

export const ExtracurricularsView: React.FC<ExtracurricularsViewProps> = ({
  user,
  extracurriculars,
  staffUsers,
  onSave,
  onSeedStandard,
  onDelete,
}) => {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('Semua');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Extracurricular | null>(null);
  const [saving, setSaving] = useState(false);
  const [seedingStandard, setSeedingStandard] = useState(false);

  const [name, setName] = useState('');
  const [category, setCategory] = useState<EkskulCategory>('Olahraga');
  const [schedule, setSchedule] = useState('');
  const [location, setLocation] = useState('');
  const [pembinaUid, setPembinaUid] = useState(user.uid);
  const [pembinaName, setPembinaName] = useState(user.displayName);
  const [pembinaEmail, setPembinaEmail] = useState(user.email);
  const [description, setDescription] = useState('');
  const [indicators, setIndicators] = useState<string[]>(DEFAULT_GENERIC_INDICATORS);
  const [selectedPresetKey, setSelectedPresetKey] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    return extracurriculars.filter((ek) => {
      const matchSearch =
        ek.name.toLowerCase().includes(search.toLowerCase()) ||
        ek.pembinaName.toLowerCase().includes(search.toLowerCase()) ||
        ek.location.toLowerCase().includes(search.toLowerCase());
      const matchCat = categoryFilter === 'Semua' || ek.category === categoryFilter;
      return matchSearch && matchCat;
    });
  }, [extracurriculars, search, categoryFilter]);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setCategory('Olahraga');
    setSchedule('Jumat, 14.00 - 15.30');
    setLocation('Lapangan Sekolah');
    setPembinaUid(user.uid);
    setPembinaName(user.displayName);
    setPembinaEmail(user.email);
    setDescription('');
    setIndicators([...DEFAULT_GENERIC_INDICATORS]);
    setSelectedPresetKey('');
    setIsActive(true);
    setModalOpen(true);
  };

  const openEdit = (ek: Extracurricular) => {
    setEditing(ek);
    setName(ek.name);
    setCategory(ek.category);
    setSchedule(ek.schedule);
    setLocation(ek.location);
    setPembinaUid(ek.pembinaUid);
    setPembinaName(ek.pembinaName);
    setPembinaEmail(ek.pembinaEmail);
    setDescription(ek.description);
    setIndicators(resolveExtracurricularIndicators(ek.name, ek.indicators));
    setSelectedPresetKey('');
    setIsActive(ek.isActive);
    setModalOpen(true);
  };

  const handleApplyPreset = (presetKey: string) => {
    setSelectedPresetKey(presetKey);
    const preset = EXTRACURRICULAR_INDICATOR_PRESETS.find((p) => p.key === presetKey);
    if (!preset) return;
    if (!name.trim() || !editing) {
      setName(preset.name);
      setCategory(preset.category);
      setSchedule(preset.defaultSchedule);
      setLocation(preset.defaultLocation);
    }
    setIndicators([...preset.indicators]);
  };

  const handleStaffSelect = (selectedUid: string) => {
    setPembinaUid(selectedUid);
    const found = staffUsers.find((u) => u.uid === selectedUid);
    if (found) {
      setPembinaName(found.displayName);
      setPembinaEmail(found.email);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !schedule.trim() || !pembinaName.trim()) return;
    const cleanIndicators = sanitizeIndicators(indicators);
    setSaving(true);
    try {
      const canAssignAnyPembina = canManageAllExtracurriculars(user);
      await onSave(
        {
          name: name.trim(),
          category,
          schedule: schedule.trim(),
          location: location.trim(),
          pembinaUid: canAssignAnyPembina ? pembinaUid : editing?.pembinaUid || user.uid,
          pembinaName: pembinaName.trim(),
          pembinaEmail: canAssignAnyPembina ? pembinaEmail.trim() : editing?.pembinaEmail || user.email,
          description: description.trim(),
          indicators:
            cleanIndicators.length > 0
              ? cleanIndicators
              : resolveExtracurricularIndicators(name.trim()),
          isActive,
        },
        editing?.id
      );
      setModalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const handleSeedStandard = async () => {
    setSeedingStandard(true);
    try {
      await onSeedStandard();
    } finally {
      setSeedingStandard(false);
    }
  };

  const canCoordinateAll = canManageAllExtracurriculars(user);
  const canManageClub = canCreateExtracurricular(user);

  return (
    <div className="space-y-4">
      {(!canManageClub || user.role === 'pembina') && (
        <div className="sneat-card rounded-[12px] px-4 py-2.5 text-xs text-[#3C5D68] dark:text-[#D9E8E2] flex flex-wrap items-center justify-between gap-2">
          <span>
            {!canManageClub
              ? 'Mode Baca Saja: Role Anda dapat meninjau daftar unit ekstrakurikuler, jadwal, dan pembina tanpa mengubah data.'
              : 'Batasan Akses Pembina: Anda dapat mengubah unit ekstrakurikuler yang Anda bina; unit pembina lain bersifat baca saja.'}
          </span>
        </div>
      )}

      {/* Toolbar */}
      <div className="sneat-card rounded-[12px] p-3.5 sm:p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row gap-2.5 flex-1">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-[#3C5D68] dark:text-[#96B5AF] absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama ekskul atau pembina..."
              className="w-full pl-8 pr-3 py-1.5 text-sm rounded-lg sneat-input"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="px-2.5 py-1.5 text-sm rounded-lg sneat-input"
          >
            <option value="Semua">Semua Kategori</option>
            {CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>

        {canManageClub && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {canCoordinateAll && (
              <button
                type="button"
                disabled={seedingStandard}
                onClick={handleSeedStandard}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#9CB8AE] dark:border-[#3A6173] bg-[#D9E8E2]/80 hover:bg-[#D9E8E2] dark:bg-[#1F3845] dark:hover:bg-[#254352] dark:text-[#FFC801] disabled:opacity-60 text-[#114C5A] text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors cursor-pointer"
              >
                <Sparkles className="w-4 h-4" />
                <span>{seedingStandard ? 'Memuat...' : 'Muat 13 Ekskul Standar'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#114C5A] hover:bg-[#0D3C47] dark:bg-[#FFC801] dark:hover:bg-[#E5B400] text-[#F1F6F4] dark:text-[#172B36] text-sm font-semibold whitespace-nowrap transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Tambah Ekstrakurikuler</span>
            </button>
          </div>
        )}
      </div>

      {/* Empty State */}
      {filtered.length === 0 ? (
        <div className="sneat-card rounded-[12px] p-8 text-center">
          <h2 className="font-display font-semibold text-base text-[#172B36] dark:text-[#F1F6F4] mb-1">
            Tidak Ada Ekstrakurikuler Ditemukan
          </h2>
          <p className="text-sm text-[#3C5D68] dark:text-[#96B5AF] mb-4">
            Tambahkan unit kegiatan ekstrakurikuler untuk mulai mengelola anggota dan penilaian.
          </p>
          {canManageClub && (
            <button
              type="button"
              onClick={openCreate}
              className="px-3.5 py-1.5 rounded-lg bg-[#114C5A] hover:bg-[#0D3C47] dark:bg-[#FFC801] dark:hover:bg-[#E5B400] text-[#F1F6F4] dark:text-[#172B36] text-sm font-semibold cursor-pointer"
            >
              Buat Ekstrakurikuler Pertama
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map((ek) => (
            <div key={ek.id} className="sneat-card rounded-[12px] p-4 flex flex-col justify-between">
              <div>
                <div className="flex items-start justify-between gap-2.5 mb-2">
                  <div>
                    <p className="text-xs text-[#3C5D68] dark:text-[#96B5AF] mb-0.5">
                      {ek.category} · {ek.isActive ? 'Aktif' : 'Nonaktif'}
                    </p>
                    <h2 className="font-display font-semibold text-base text-[#172B36] dark:text-[#F1F6F4]">
                      {ek.name}
                    </h2>
                  </div>
                  {(canEditEkskulItem(user, ek) || canDeleteEkskulItem(user, ek)) && (
                    <div className="flex items-center gap-1 shrink-0">
                      {canEditEkskulItem(user, ek) && (
                        <button
                          type="button"
                          onClick={() => openEdit(ek)}
                          aria-label={`Ubah ${ek.name}`}
                          className="p-1 rounded-md text-[#3C5D68] dark:text-[#96B5AF] hover:text-[#114C5A] dark:hover:text-[#FFC801] hover:bg-[#D9E8E2]/60 dark:hover:bg-[#1F3845] cursor-pointer"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                      )}
                      {canDeleteEkskulItem(user, ek) && (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(ek.id)}
                          aria-label={`Hapus ${ek.name}`}
                          className="p-1 rounded-md text-[#DC2626] hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/10 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  )}
                </div>

                <p className="text-sm text-[#1D3542] dark:text-[#D9E8E2] leading-snug mb-2.5 line-clamp-2">
                  {ek.description || 'Belum ada deskripsi kegiatan.'}
                </p>

                <div className="mb-3 p-2.5 rounded-lg bg-[#F1F6F4] dark:bg-[#1F3845] border border-[#C2D5CE] dark:border-[#284756]">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[#114C5A] dark:text-[#FFC801] mb-0.5">
                    <ListChecks className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      Indikator Penilaian ({resolveExtracurricularIndicators(ek.name, ek.indicators).length})
                    </span>
                  </div>
                  <p className="text-xs text-[#1D3542] dark:text-[#D9E8E2] leading-snug">
                    {resolveExtracurricularIndicators(ek.name, ek.indicators).join(' · ')}
                  </p>
                </div>
              </div>

              <div className="pt-2.5 border-t border-[#C2D5CE] dark:border-[#284756] space-y-1 text-sm">
                <div className="flex justify-between gap-2">
                  <span className="text-xs text-[#3C5D68] dark:text-[#96B5AF]">Pembina</span>
                  <span className="font-semibold text-[#172B36] dark:text-[#F1F6F4] text-right truncate">
                    {ek.pembinaName}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-xs text-[#3C5D68] dark:text-[#96B5AF]">Jadwal</span>
                  <span className="font-medium text-[#172B36] dark:text-[#D9E8E2] text-right">
                    {ek.schedule}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-xs text-[#3C5D68] dark:text-[#96B5AF]">Lokasi</span>
                  <span className="font-medium text-[#172B36] dark:text-[#D9E8E2] text-right">
                    {ek.location || '-'}
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0F1F28]/70 backdrop-blur-[1px]">
          <div className="sneat-card w-full max-w-lg rounded-[12px] overflow-hidden max-h-[92vh] flex flex-col">
            <div className="px-5 py-3.5 border-b border-[#C2D5CE] dark:border-[#284756] flex items-center justify-between">
              <h2 className="font-display font-semibold text-base text-[#172B36] dark:text-[#F1F6F4]">
                {editing ? 'Ubah Ekstrakurikuler' : 'Tambah Ekstrakurikuler Baru'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg text-[#3C5D68] dark:text-[#96B5AF] hover:bg-[#D9E8E2]/60 dark:hover:bg-[#1F3845] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-5 space-y-3.5 overflow-y-auto">
              <div className="p-3 rounded-lg bg-[#F1F6F4] dark:bg-[#1F3845] border border-[#C2D5CE] dark:border-[#284756]">
                <label className="block text-xs font-semibold text-[#114C5A] dark:text-[#FFC801] mb-1">
                  Templat Indikator Mata Pelajaran Sekolah (Opsional)
                </label>
                <select
                  value={selectedPresetKey}
                  onChange={(e) => handleApplyPreset(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-sm rounded-lg sneat-input"
                >
                  <option value="">-- Pilih Templat Ekstrakurikuler & Indikator --</option>
                  {EXTRACURRICULAR_INDICATOR_PRESETS.map((preset) => (
                    <option key={preset.key} value={preset.key}>
                      {preset.name} ({preset.indicators.length} indikator)
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#172B36] dark:text-[#D9E8E2] mb-1">
                  Nama Ekstrakurikuler
                </label>
                <input
                  type="text"
                  required
                  maxLength={100}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Contoh: Hizbul Wathan"
                  className="w-full px-2.5 py-1.5 text-sm rounded-lg sneat-input"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#172B36] dark:text-[#D9E8E2] mb-1">
                    Kategori
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as EkskulCategory)}
                    className="w-full px-2.5 py-1.5 text-sm rounded-lg sneat-input"
                  >
                    {CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#172B36] dark:text-[#D9E8E2] mb-1">
                    Status Unit
                  </label>
                  <select
                    value={isActive ? 'aktif' : 'nonaktif'}
                    onChange={(e) => setIsActive(e.target.value === 'aktif')}
                    className="w-full px-2.5 py-1.5 text-sm rounded-lg sneat-input"
                  >
                    <option value="aktif">Aktif</option>
                    <option value="nonaktif">Nonaktif</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#172B36] dark:text-[#D9E8E2] mb-1">
                    Jadwal Latihan
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={100}
                    value={schedule}
                    onChange={(e) => setSchedule(e.target.value)}
                    placeholder="Jumat, 15.00 - 17.00"
                    className="w-full px-2.5 py-1.5 text-sm rounded-lg sneat-input"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#172B36] dark:text-[#D9E8E2] mb-1">
                    Lokasi Kegiatan
                  </label>
                  <input
                    type="text"
                    maxLength={100}
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    placeholder="Lapangan Utama"
                    className="w-full px-2.5 py-1.5 text-sm rounded-lg sneat-input"
                  />
                </div>
              </div>

              {canCoordinateAll && staffUsers.length > 0 && (
                <div>
                  <label className="block text-xs font-semibold text-[#172B36] dark:text-[#D9E8E2] mb-1">
                    Pilih Akun Pembina Terdaftar (Opsional)
                  </label>
                  <select
                    value={pembinaUid}
                    onChange={(e) => handleStaffSelect(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-sm rounded-lg sneat-input"
                  >
                    <option value="">-- Isi Manual di Bawah --</option>
                    {staffUsers.map((st) => (
                      <option key={st.uid} value={st.uid}>
                        {st.displayName} ({st.email})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#172B36] dark:text-[#D9E8E2] mb-1">
                    Nama Pembina
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={pembinaName}
                    onChange={(e) => setPembinaName(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-sm rounded-lg sneat-input"
                  />
                </div>
                {canCoordinateAll && (
                  <div>
                    <label className="block text-xs font-semibold text-[#172B36] dark:text-[#D9E8E2] mb-1">
                      Email Pembina (Untuk Akses Login)
                    </label>
                    <input
                      type="email"
                      maxLength={150}
                      value={pembinaEmail}
                      onChange={(e) => setPembinaEmail(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-sm rounded-lg sneat-input"
                    />
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#172B36] dark:text-[#D9E8E2] mb-1">
                  Deskripsi Program Kerja
                </label>
                <textarea
                  rows={2}
                  maxLength={500}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Ringkasan materi latihan dan target capaian siswa..."
                  className="w-full px-2.5 py-1.5 text-sm rounded-lg sneat-input"
                />
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="block text-xs font-semibold text-[#172B36] dark:text-[#D9E8E2]">
                    Indikator Penilaian ({indicators.length}/15)
                  </label>
                  {indicators.length < 15 && (
                    <button
                      type="button"
                      onClick={() => setIndicators((prev) => [...prev, ''])}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#114C5A] dark:text-[#FFC801] hover:underline cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Tambah Indikator</span>
                    </button>
                  )}
                </div>
                <div className="space-y-1.5">
                  {indicators.map((ind, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <span className="w-5 text-xs tabular-nums text-[#3C5D68] dark:text-[#96B5AF] text-right shrink-0">
                        {idx + 1}.
                      </span>
                      <input
                        type="text"
                        maxLength={100}
                        value={ind}
                        onChange={(e) => {
                          const val = e.target.value;
                          setIndicators((prev) => prev.map((item, i) => (i === idx ? val : item)));
                        }}
                        placeholder={`Indikator penilaian ${idx + 1}`}
                        className="flex-1 px-2.5 py-1.5 text-sm rounded-lg sneat-input"
                      />
                      {indicators.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setIndicators((prev) => prev.filter((_, i) => i !== idx))
                          }
                          aria-label={`Hapus indikator ${idx + 1}`}
                          className="p-1.5 rounded-md text-[#DC2626] hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/10 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              <div className="pt-2 flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-3.5 py-1.5 rounded-lg border border-[#9CB8AE] dark:border-[#3A6173] text-sm font-medium text-[#1D3542] dark:text-[#D9E8E2] hover:bg-[#D9E8E2]/60 dark:hover:bg-[#1F3845] cursor-pointer"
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

      {/* Delete Confirmation Modal */}
      {confirmDeleteId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0F1F28]/70 backdrop-blur-[1px]">
          <div className="sneat-card w-full max-w-md rounded-[12px] p-5">
            <h2 className="font-display font-semibold text-base text-[#172B36] dark:text-[#F1F6F4] mb-1.5">
              Hapus Ekstrakurikuler?
            </h2>
            <p className="text-sm text-[#3C5D68] dark:text-[#96B5AF] mb-5">
              Tindakan ini akan menghapus data unit ekstrakurikuler tersebut secara permanen.
            </p>
            <div className="flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmDeleteId(null)}
                className="px-3.5 py-1.5 rounded-lg border border-[#9CB8AE] dark:border-[#3A6173] text-sm font-medium text-[#1D3542] dark:text-[#D9E8E2] cursor-pointer"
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
                className="px-3.5 py-1.5 rounded-lg bg-[#DC2626] hover:bg-[#B91C1C] text-white text-sm font-semibold cursor-pointer"
              >
                Hapus
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
