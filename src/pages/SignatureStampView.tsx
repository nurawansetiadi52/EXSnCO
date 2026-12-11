import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Crop,
  Eye,
  FileText,
  Info,
  Layers,
  PenTool,
  Printer,
  RotateCcw,
  Save,
  Sparkles,
  Stamp,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  ReportSignatureSlot,
  useProcessedSignatureAssets,
} from '../components/ReportSignatureImageBlock';
import { extractReportCity, formatIndonesianDate, formatOptionalNbm } from '../components/ReportKopHeader';
import { getSchoolHeaderSummary } from '../services/exportService';
import { saveSignatureStampSetting } from '../services/firestoreService';
import {
  AcademicPeriod,
  ActiveTab,
  ReportPaperSize,
  SchoolSetting,
  SignatureImageAssetConfig,
  SignatureMode,
  SignatureStampSetting,
  UserProfile,
} from '../types/domain';
import { canEditSignatureStamp } from '../utils/rbac';
import {
  createDefaultSignatureStampSetting,
  DEFAULT_MANAGER_SIGNATURE_ASSET,
  DEFAULT_PRINCIPAL_SIGNATURE_ASSET,
  DEFAULT_SCHOOL_STAMP_ASSET,
  normalizeUploadedSignatureFile,
} from '../utils/signatureImage';

interface SignatureStampViewProps {
  user: UserProfile;
  schoolSetting: SchoolSetting | null;
  signatureStampSetting: SignatureStampSetting | null;
  activePeriod: AcademicPeriod;
  staffUsers?: UserProfile[];
  onRefreshSignatureSetting: () => Promise<void>;
  onNavigate?: (tab: ActiveTab) => void;
  onNotify: (msg: string) => void;
}

type AssetKey = 'principalSignature' | 'curriculumManagerSignature' | 'schoolStamp';

interface AssetEditorCardProps {
  assetKey: AssetKey;
  title: string;
  subtitle: string;
  kind: 'signature' | 'stamp';
  config: SignatureImageAssetConfig;
  defaultConfig: SignatureImageAssetConfig;
  processedPreviewUrl: string | null;
  canEdit: boolean;
  isModeManual: boolean;
  onChange: (next: SignatureImageAssetConfig) => void;
  onError: (msg: string) => void;
}

const AssetEditorCard: React.FC<AssetEditorCardProps> = ({
  title,
  subtitle,
  kind,
  config,
  defaultConfig,
  processedPreviewUrl,
  canEdit,
  isModeManual,
  onChange,
  onError,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);

  const handleFiles = async (files: FileList | null) => {
    if (!canEdit || !files || files.length === 0) return;
    const file = files[0];
    setUploading(true);
    try {
      const normalizedDataUrl = await normalizeUploadedSignatureFile(file, kind);
      onChange({
        ...config,
        sourceDataUrl: normalizedDataUrl,
      });
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Gagal memproses berkas gambar.');
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  return (
    <div className="sneat-card rounded-[12px] p-4 space-y-3.5">
      <div className="flex flex-wrap items-start justify-between gap-2 pb-2.5 border-b border-[#C2D5CE] dark:border-[#284756]">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-[10px] bg-[#D9E8E2] dark:bg-[#114C5A] border border-[#9CB8AE] dark:border-[#3A6173] text-[#114C5A] dark:text-[#FFC801] flex items-center justify-center shrink-0">
            {kind === 'stamp' ? <Stamp className="w-4 h-4" /> : <PenTool className="w-4 h-4" />}
          </div>
          <div className="min-w-0">
            <h3 className="font-display font-semibold text-sm sm:text-base text-[#172B36] dark:text-[#F1F6F4]">
              {title}
            </h3>
            <p className="text-xs text-[#3C5D68] dark:text-[#96B5AF] mt-0.5">{subtitle}</p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            disabled={!canEdit}
            onClick={() =>
              onChange({
                ...defaultConfig,
                sourceDataUrl: config.sourceDataUrl,
              })
            }
            title="Kembalikan pengaturan slider ke bawaan"
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[#C2D5CE] dark:border-[#284756] text-xs font-medium text-[#3C5D68] dark:text-[#D9E8E2] hover:bg-[#D9E8E2]/60 dark:hover:bg-[#1F3845] disabled:opacity-50 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Posisi</span>
          </button>
          {config.sourceDataUrl && canEdit && (
            <button
              type="button"
              onClick={() =>
                onChange({
                  ...config,
                  sourceDataUrl: '',
                })
              }
              title="Hapus gambar"
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-red-200 dark:border-red-500/35 text-xs font-semibold text-[#DC2626] dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-500/15 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Hapus</span>
            </button>
          )}
        </div>
      </div>

      {/* Drag & Drop + Click Upload Zone */}
      <div
        onDragOver={(e) => {
          if (!canEdit) return;
          e.preventDefault();
          e.stopPropagation();
          setDragging(true);
        }}
        onDragLeave={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setDragging(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setDragging(false);
          if (canEdit) {
            void handleFiles(e.dataTransfer.files);
          }
        }}
        onClick={() => {
          if (canEdit && !uploading) inputRef.current?.click();
        }}
        role={canEdit ? 'button' : undefined}
        tabIndex={canEdit ? 0 : undefined}
        onKeyDown={(e) => {
          if (canEdit && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            inputRef.current?.click();
          }
        }}
        className={`relative rounded-xl border-2 border-dashed p-3.5 transition-colors ${
          canEdit ? 'cursor-pointer' : 'cursor-default opacity-80'
        } ${
          dragging
            ? 'border-[#114C5A] bg-[#D9E8E2]/80 dark:border-[#FFC801] dark:bg-[#114C5A]/45'
            : 'border-[#9CB8AE] dark:border-[#3A6173] bg-[#F1F6F4]/70 dark:bg-[#0F1F28]/60 hover:border-[#114C5A] dark:hover:border-[#FFC801]'
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="hidden"
          disabled={!canEdit}
          onChange={(e) => {
            void handleFiles(e.target.files);
          }}
        />

        {config.sourceDataUrl ? (
          <div className="flex flex-col sm:flex-row items-center gap-3.5">
            <div
              className="w-full sm:w-44 h-24 rounded-lg border border-[#C2D5CE] dark:border-[#284756] flex items-center justify-center p-2 overflow-hidden shrink-0"
              style={{
                backgroundImage:
                  'linear-gradient(45deg, #f3f6f4 25%, transparent 25%), linear-gradient(-45deg, #f3f6f4 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #f3f6f4 75%), linear-gradient(-45deg, transparent 75%, #f3f6f4 75%)',
                backgroundSize: '12px 12px',
                backgroundPosition: '0 0, 0 6px, 6px -6px, -6px 0px',
                backgroundColor: '#ffffff',
              }}
            >
              <img
                src={processedPreviewUrl || config.sourceDataUrl}
                alt={`Hasil olah ${title}`}
                className="max-w-full max-h-full object-contain"
                style={{
                  opacity: kind === 'stamp' ? config.opacity / 100 : 1,
                }}
              />
            </div>

            <div className="flex-1 min-w-0 text-center sm:text-left space-y-1">
              <p className="text-xs font-semibold text-[#114C5A] dark:text-[#FFC801] flex items-center justify-center sm:justify-start gap-1">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>Gambar terpasang ({kind === 'stamp' ? 'Stempel' : 'Tanda Tangan'})</span>
              </p>
              <p className="text-xs text-[#3C5D68] dark:text-[#96B5AF]">
                {canEdit
                  ? 'Klik area ini atau tarik-lepas (drag & drop) file baru untuk mengganti gambar.'
                  : 'Mode baca saja — hanya Admin atau Koordinator Ekskul yang dapat mengubah.'}
              </p>
              {isModeManual && (
                <p className="text-[11px] font-medium text-[#9A4A00] dark:text-[#FF9932]">
                  Saat ini Mode Manual aktif; aktifkan Mode Digital di atas untuk mencetak gambar ini.
                </p>
              )}
            </div>
          </div>
        ) : (
          <div className="py-4 text-center space-y-1.5">
            <div className="w-10 h-10 rounded-full bg-[#D9E8E2] dark:bg-[#1F3845] text-[#114C5A] dark:text-[#FFC801] mx-auto flex items-center justify-center">
              <Upload className="w-4 h-4" />
            </div>
            <p className="text-xs sm:text-sm font-semibold text-[#172B36] dark:text-[#F1F6F4]">
              {uploading
                ? 'Mengompres & memproses gambar...'
                : 'Klik atau Tarik-Lepas (Drag & Drop) Gambar di Sini'}
            </p>
            <p className="text-xs text-[#3C5D68] dark:text-[#96B5AF]">
              Format PNG, JPG/JPEG, atau WEBP (disarankan latar putih/transparan)
            </p>
          </div>
        )}
      </div>

      {/* Processing & Positioning Sliders */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-3 pt-1">
        {/* White Background Removal Sensitivity */}
        <div className="space-y-1">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-[#1D3542] dark:text-[#D9E8E2] flex items-center gap-1">
              <Sparkles className="w-3.5 h-3.5 text-[#114C5A] dark:text-[#FFC801]" />
              <span>Hapus Latar Putih</span>
            </span>
            <span className="tabular-nums font-semibold text-[#114C5A] dark:text-[#FFC801]">
              {config.removeWhiteSensitivity === 0 ? 'Nonaktif' : `${config.removeWhiteSensitivity}%`}
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            step={1}
            disabled={!canEdit}
            value={config.removeWhiteSensitivity}
            onChange={(e) =>
              onChange({ ...config, removeWhiteSensitivity: Number(e.target.value) })
            }
            aria-label={`Sensitivitas hapus latar putih ${title}`}
            className="w-full accent-[#114C5A] dark:accent-[#FFC801] cursor-pointer disabled:opacity-50"
          />
        </div>

        {/* Auto Crop Toggle */}
        <div className="flex items-center justify-between gap-2 rounded-lg border border-[#C2D5CE] dark:border-[#284756] px-3 py-2 bg-[#F1F6F4]/60 dark:bg-[#0F1F28]/40">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-[#1D3542] dark:text-[#D9E8E2] flex items-center gap-1">
              <Crop className="w-3.5 h-3.5 text-[#114C5A] dark:text-[#FFC801]" />
              <span>Pangkas Otomatis</span>
            </p>
            <p className="text-[11px] text-[#3C5D68] dark:text-[#96B5AF]">
              Potong margin kosong otomatis
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={config.autoCrop}
            disabled={!canEdit}
            onClick={() => onChange({ ...config, autoCrop: !config.autoCrop })}
            className={`relative inline-flex h-5 w-9 shrink-0 rounded-full border-2 border-transparent transition-colors cursor-pointer disabled:opacity-50 ${
              config.autoCrop
                ? 'bg-[#114C5A] dark:bg-[#FFC801]'
                : 'bg-[#9CB8AE] dark:bg-[#3A6173]'
            }`}
          >
            <span
              className={`pointer-events-none inline-block h-4 w-4 rounded-full bg-white dark:bg-[#0F1F28] shadow-xs transition-transform ${
                config.autoCrop ? 'translate-x-4' : 'translate-x-0'
              }`}
            />
          </button>
        </div>

        {/* Scale / Size */}
        <div className="space-y-1">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-[#1D3542] dark:text-[#D9E8E2]">Ukuran</span>
            <span className="tabular-nums font-semibold text-[#114C5A] dark:text-[#FFC801]">
              {config.scale}%
            </span>
          </div>
          <input
            type="range"
            min={40}
            max={200}
            step={2}
            disabled={!canEdit}
            value={config.scale}
            onChange={(e) => onChange({ ...config, scale: Number(e.target.value) })}
            aria-label={`Ukuran ${title}`}
            className="w-full accent-[#114C5A] dark:accent-[#FFC801] cursor-pointer disabled:opacity-50"
          />
        </div>

        {/* Stamp Opacity (for Stamp) */}
        {kind === 'stamp' ? (
          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-[#1D3542] dark:text-[#D9E8E2]">
                Transparansi Cap
              </span>
              <span className="tabular-nums font-semibold text-[#114C5A] dark:text-[#FFC801]">
                {config.opacity}%
              </span>
            </div>
            <input
              type="range"
              min={10}
              max={100}
              step={2}
              disabled={!canEdit}
              value={config.opacity}
              onChange={(e) => onChange({ ...config, opacity: Number(e.target.value) })}
              aria-label="Transparansi cap sekolah"
              className="w-full accent-[#114C5A] dark:accent-[#FFC801] cursor-pointer disabled:opacity-50"
            />
          </div>
        ) : (
          <div className="hidden sm:flex items-center text-[11px] text-[#3C5D68] dark:text-[#96B5AF] px-1">
            Posisi relatif terhadap kolom tanda tangan pada rapor &amp; PDF.
          </div>
        )}

        {/* Horizontal Offset X */}
        <div className="space-y-1">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-[#1D3542] dark:text-[#D9E8E2]">
              Geser Kiri / Kanan (X)
            </span>
            <span className="tabular-nums font-semibold text-[#114C5A] dark:text-[#FFC801]">
              {config.offsetX > 0 ? `+${config.offsetX}` : config.offsetX} mm
            </span>
          </div>
          <input
            type="range"
            min={-45}
            max={45}
            step={0.5}
            disabled={!canEdit}
            value={config.offsetX}
            onChange={(e) => onChange({ ...config, offsetX: Number(e.target.value) })}
            aria-label={`Posisi horizontal ${title}`}
            className="w-full accent-[#114C5A] dark:accent-[#FFC801] cursor-pointer disabled:opacity-50"
          />
        </div>

        {/* Vertical Offset Y */}
        <div className="space-y-1">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-[#1D3542] dark:text-[#D9E8E2]">
              Geser Atas / Bawah (Y)
            </span>
            <span className="tabular-nums font-semibold text-[#114C5A] dark:text-[#FFC801]">
              {config.offsetY > 0 ? `+${config.offsetY}` : config.offsetY} mm
            </span>
          </div>
          <input
            type="range"
            min={-45}
            max={45}
            step={0.5}
            disabled={!canEdit}
            value={config.offsetY}
            onChange={(e) => onChange({ ...config, offsetY: Number(e.target.value) })}
            aria-label={`Posisi vertikal ${title}`}
            className="w-full accent-[#114C5A] dark:accent-[#FFC801] cursor-pointer disabled:opacity-50"
          />
        </div>
      </div>
    </div>
  );
};

export const SignatureStampView: React.FC<SignatureStampViewProps> = ({
  user,
  schoolSetting,
  signatureStampSetting,
  activePeriod,
  staffUsers = [],
  onRefreshSignatureSetting,
  onNavigate,
  onNotify,
}) => {
  const canEdit = canEditSignatureStamp(user.role);
  const schoolHeader = getSchoolHeaderSummary(schoolSetting);

  const [draft, setDraft] = useState<SignatureStampSetting>(() =>
    signatureStampSetting ?? createDefaultSignatureStampSetting()
  );
  const [saving, setSaving] = useState(false);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);

  useEffect(() => {
    if (signatureStampSetting) {
      setDraft(signatureStampSetting);
      setHasUnsavedChanges(false);
    }
  }, [signatureStampSetting]);

  const updateDraft = (updater: (prev: SignatureStampSetting) => SignatureStampSetting) => {
    setDraft((prev) => updater(prev));
    setHasUnsavedChanges(true);
  };

  // Always compute processed images for live card thumbnails even if mode is currently manual
  const previewDigitalDraft = useMemo<SignatureStampSetting>(
    () => ({
      ...draft,
      mode: 'digital',
    }),
    [draft]
  );
  const processedThumbs = useProcessedSignatureAssets(previewDigitalDraft);
  const processedLive = useProcessedSignatureAssets(draft);

  const curriculumManagerStaff = useMemo(
    () => staffUsers.find((u) => u.role === 'national_curriculum_manager') || null,
    [staffUsers]
  );
  const resolvedManagerName =
    schoolHeader.curriculumManagerName ||
    curriculumManagerStaff?.displayName ||
    'Okasoviana, S.Pd.';
  const resolvedManagerNbm =
    formatOptionalNbm(
      schoolHeader.curriculumManagerName
        ? schoolHeader.curriculumManagerNbm
        : curriculumManagerStaff?.nip || 'NBM. 1310 4421'
    ) || 'NBM. 1310 4421';

  const reportCity = extractReportCity(schoolHeader.address);
  const reportDateFormatted = formatIndonesianDate(new Date());

  const handleSave = async () => {
    if (!canEdit) return;
    setSaving(true);
    try {
      await saveSignatureStampSetting(user.uid, {
        mode: draft.mode,
        paperSize: draft.paperSize,
        principalSignature: draft.principalSignature,
        curriculumManagerSignature: draft.curriculumManagerSignature,
        schoolStamp: draft.schoolStamp,
      });
      await onRefreshSignatureSetting();
      setHasUnsavedChanges(false);
      onNotify('Pengaturan TTD & Cap Sekolah berhasil disimpan ke Firestore.');
    } catch (err) {
      onNotify(
        err instanceof Error
          ? err.message
          : 'Gagal menyimpan pengaturan TTD & Cap Sekolah.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      {!canEdit && (
        <div className="sneat-card rounded-[12px] px-4 py-3 flex items-start gap-2.5 text-xs text-[#3C5D68] dark:text-[#D9E8E2]">
          <Info className="w-4 h-4 text-[#114C5A] dark:text-[#FFC801] shrink-0 mt-0.5" />
          <p>
            Mode baca saja: Anda dapat melihat konfigurasi TTD &amp; Cap Sekolah yang aktif. Hubungi{' '}
            <strong>Admin Sekolah</strong> atau <strong>Koordinator Ekstrakurikuler</strong> untuk
            mengubah gambar tanda tangan atau stempel.
          </p>
        </div>
      )}

      {/* Top Mode, Paper Size & Save Strip */}
      <div className="sneat-card rounded-[12px] p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-4">
          {/* Signature Mode Switch */}
          <div>
            <p className="text-xs font-semibold text-[#3C5D68] dark:text-[#96B5AF] mb-1.5">
              Mode Pengesahan Rapor
            </p>
            <div className="inline-flex rounded-lg bg-[#D9E8E2]/70 dark:bg-[#0F1F28] border border-[#C2D5CE] dark:border-[#284756] p-1 gap-1">
              {([
                { value: 'manual' as SignatureMode, label: 'Mode Manual (TTD Basah)' },
                { value: 'digital' as SignatureMode, label: 'Mode Digital (Otomatis)' },
              ]).map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  disabled={!canEdit}
                  onClick={() => updateDraft((prev) => ({ ...prev, mode: opt.value }))}
                  className={`px-3 py-1.5 rounded-md text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60 ${
                    draft.mode === opt.value
                      ? 'bg-white dark:bg-[#114C5A] text-[#114C5A] dark:text-[#FFC801] shadow-xs border border-[#9CB8AE]/70 dark:border-[#3A6173]'
                      : 'text-[#3C5D68] dark:text-[#96B5AF] hover:text-[#172B36] dark:hover:text-[#F1F6F4]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Paper Size Default */}
          <div>
            <p className="text-xs font-semibold text-[#3C5D68] dark:text-[#96B5AF] mb-1.5">
              Ukuran Kertas Default PDF
            </p>
            <div className="inline-flex rounded-lg bg-[#D9E8E2]/70 dark:bg-[#0F1F28] border border-[#C2D5CE] dark:border-[#284756] p-1 gap-1">
              {([
                { value: 'A4' as ReportPaperSize, label: 'A4 (210 × 297 mm)' },
                { value: 'F4' as ReportPaperSize, label: 'F4 / Folio (215 × 330 mm)' },
              ]).map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  disabled={!canEdit}
                  onClick={() => updateDraft((prev) => ({ ...prev, paperSize: opt.value }))}
                  className={`px-3 py-1.5 rounded-md text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60 ${
                    draft.paperSize === opt.value
                      ? 'bg-white dark:bg-[#114C5A] text-[#114C5A] dark:text-[#FFC801] shadow-xs border border-[#9CB8AE]/70 dark:border-[#3A6173]'
                      : 'text-[#3C5D68] dark:text-[#96B5AF] hover:text-[#172B36] dark:hover:text-[#F1F6F4]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#9CB8AE] dark:border-[#3A6173] bg-white dark:bg-[#1F3845] hover:bg-[#D9E8E2]/60 dark:hover:bg-[#254352] text-xs sm:text-sm font-semibold text-[#172B36] dark:text-[#F1F6F4] whitespace-nowrap cursor-pointer"
            >
              <Printer className="w-4 h-4 text-[#114C5A] dark:text-[#FFC801]" />
              <span>Buka Cetak Rapor</span>
            </button>
          )}
          {canEdit && (
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#114C5A] hover:bg-[#0D3C47] dark:bg-[#FFC801] dark:hover:bg-[#E5B400] disabled:opacity-50 text-[#F1F6F4] dark:text-[#172B36] text-xs sm:text-sm font-semibold shadow-xs whitespace-nowrap cursor-pointer"
            >
              <Save className="w-4 h-4" />
              <span>
                {saving
                  ? 'Menyimpan...'
                  : hasUnsavedChanges
                  ? 'Simpan Pengaturan TTD & Cap *'
                  : 'Simpan Pengaturan TTD & Cap'}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Main Studio Grid: Left Asset Controls + Right Live Preview */}
      <div className="grid grid-cols-1 xl:grid-cols-[1.15fr_0.85fr] gap-4 items-start">
        <div className="space-y-4">
          <AssetEditorCard
            assetKey="principalSignature"
            title="1. Tanda Tangan Kepala Sekolah (Principal)"
            subtitle={`Penandatangan kiri: ${schoolHeader.principalName} · ${schoolHeader.principalNbm}`}
            kind="signature"
            config={draft.principalSignature}
            defaultConfig={DEFAULT_PRINCIPAL_SIGNATURE_ASSET}
            processedPreviewUrl={processedThumbs.principal?.previewDataUrl || null}
            canEdit={canEdit}
            isModeManual={draft.mode === 'manual'}
            onChange={(next) =>
              updateDraft((prev) => ({ ...prev, principalSignature: next }))
            }
            onError={onNotify}
          />

          <AssetEditorCard
            assetKey="curriculumManagerSignature"
            title="2. Tanda Tangan National Curriculum Manager"
            subtitle={`Penandatangan kanan: ${resolvedManagerName} · ${resolvedManagerNbm}`}
            kind="signature"
            config={draft.curriculumManagerSignature}
            defaultConfig={DEFAULT_MANAGER_SIGNATURE_ASSET}
            processedPreviewUrl={processedThumbs.curriculumManager?.previewDataUrl || null}
            canEdit={canEdit}
            isModeManual={draft.mode === 'manual'}
            onChange={(next) =>
              updateDraft((prev) => ({ ...prev, curriculumManagerSignature: next }))
            }
            onError={onNotify}
          />

          <AssetEditorCard
            assetKey="schoolStamp"
            title="3. Cap / Stempel Sekolah"
            subtitle="Ditempatkan menyentuh sisi tanda tangan Kepala Sekolah dengan transparansi alami"
            kind="stamp"
            config={draft.schoolStamp}
            defaultConfig={DEFAULT_SCHOOL_STAMP_ASSET}
            processedPreviewUrl={processedThumbs.stamp?.previewDataUrl || null}
            canEdit={canEdit}
            isModeManual={draft.mode === 'manual'}
            onChange={(next) =>
              updateDraft((prev) => ({ ...prev, schoolStamp: next }))
            }
            onError={onNotify}
          />
        </div>

        {/* Sticky Live Preview Panel */}
        <div className="xl:sticky xl:top-20 space-y-4">
          <div className="sneat-card rounded-[12px] overflow-hidden">
            <div className="px-4 py-3 border-b border-[#C2D5CE] dark:border-[#284756] flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Eye className="w-4 h-4 text-[#114C5A] dark:text-[#FFC801]" />
                <h2 className="font-display font-semibold text-sm sm:text-base text-[#172B36] dark:text-[#F1F6F4]">
                  Pratinjau Langsung pada Rapor Siswa
                </h2>
              </div>
              <div className="flex items-center gap-1.5 text-xs font-semibold">
                <span className="px-2 py-0.5 rounded-md bg-[#D9E8E2] text-[#114C5A] dark:bg-[#114C5A] dark:text-[#FFC801]">
                  {draft.mode === 'digital' ? 'Mode Digital' : 'Mode Manual'}
                </span>
                <span className="px-2 py-0.5 rounded-md bg-[#F1F6F4] dark:bg-[#1F3845] border border-[#C2D5CE] dark:border-[#284756] text-[#172B36] dark:text-[#D9E8E2]">
                  {draft.paperSize}
                </span>
              </div>
            </div>

            <div className="p-4 bg-[#D9E8E2]/55 dark:bg-[#0F1F28]">
              {/* Simulated Report Footer Sheet (exact proportions of Student Academic Report) */}
              <div className="bg-white text-black rounded-lg border border-[#CBD5E1] shadow-sm px-5 py-6 font-serif">
                {/* Mini snippet of bottom of assessment table for spatial context */}
                <table className="w-full border-collapse border border-[#BFC8D4] text-[11px] text-black">
                  <thead>
                    <tr className="bg-[#DDE3EA] font-bold text-center">
                      <th className="border border-[#BFC8D4] py-1.5 px-2 w-[28%]">
                        EKSTRAKURIKULER
                      </th>
                      <th className="border border-[#BFC8D4] py-1.5 px-2 w-[22%]">PREDIKAT</th>
                      <th className="border border-[#BFC8D4] py-1.5 px-2 w-[50%]">KETERANGAN</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td className="border border-[#BFC8D4] p-2">Badminton</td>
                      <td className="border border-[#BFC8D4] p-2">Sangat Berkembang</td>
                      <td className="border border-[#BFC8D4] p-2 leading-snug">
                        Menunjukkan penguasaan sangat baik pada indikator kedisiplinan dan teknik
                        dasar ({activePeriod.name}).
                      </td>
                    </tr>
                  </tbody>
                </table>

                {/* Exact 2-Column Signature Area Matching Report & PDF */}
                <div className="grid grid-cols-2 gap-6 mt-7 text-[12px] text-black text-center">
                  <div>
                    <p className="invisible" aria-hidden="true">
                      {reportCity}, {reportDateFormatted}
                    </p>
                    <p>Principal</p>
                    <div className="relative h-[17mm] flex items-center justify-center overflow-visible">
                      <ReportSignatureSlot
                        slot="principal"
                        setting={draft}
                        processed={processedLive}
                      />
                    </div>
                    <p className="font-bold underline underline-offset-2 relative z-0">
                      {schoolHeader.principalName}
                    </p>
                    <p>{schoolHeader.principalNbm}</p>
                  </div>

                  <div>
                    <p>
                      {reportCity}, {reportDateFormatted}
                    </p>
                    <p>National Curriculum Manager</p>
                    <div className="relative h-[17mm] flex items-center justify-center overflow-visible">
                      <ReportSignatureSlot
                        slot="curriculumManager"
                        setting={draft}
                        processed={processedLive}
                      />
                    </div>
                    <p className="font-bold underline underline-offset-2 relative z-0">
                      {resolvedManagerName}
                    </p>
                    <p>{resolvedManagerNbm}</p>
                  </div>
                </div>
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[#3C5D68] dark:text-[#96B5AF]">
                <span className="flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5 text-[#114C5A] dark:text-[#FFC801]" />
                  <span>
                    {draft.mode === 'manual'
                      ? 'Mode Manual: ruang tanda tangan dibiarkan kosong untuk TTD & cap basah.'
                      : 'Mode Digital: posisi X/Y (mm) diterapkan persis sama di pratinjau & PDF.'}
                  </span>
                </span>
                <span className="flex items-center gap-1 font-semibold text-[#114C5A] dark:text-[#FFC801]">
                  <Layers className="w-3.5 h-3.5" />
                  <span>
                    {draft.paperSize === 'F4' ? 'F4 (215×330mm)' : 'A4 (210×297mm)'}
                  </span>
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
