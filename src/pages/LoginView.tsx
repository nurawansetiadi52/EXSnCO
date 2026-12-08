import React, { useState } from 'react';
import {
  Award,
  CalendarCheck2,
  Check,
  Copy,
  ExternalLink,
  FileSpreadsheet,
  Globe,
  Mail,
  MapPin,
  Phone,
  ShieldCheck,
} from 'lucide-react';
import { SchoolLogo } from '../components/SchoolLogo';
import { DEFAULT_SCHOOL_IDENTITY } from '../constants/school';
import { firebaseProjectId } from '../lib/firebase';

interface LoginViewProps {
  onSignIn: (emailHint?: string) => Promise<void>;
  error: string | null;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ILLUSTRATION_SRC =
  '/assets/aistudio/Keceriaan_Ekstrakurikuler_SD_MBF_Al_Adzkiya_17810859.png';

const LOGIN_FEATURES = [
  {
    icon: CalendarCheck2,
    title: 'Presensi H/S/I/A',
    description: 'Rekam kehadiran latihan setiap pertemuan dengan rekap otomatis.',
  },
  {
    icon: Award,
    title: 'Indikator & Rapor',
    description: 'Penilaian indikator terstruktur lengkap dengan predikat dan deskripsi.',
  },
  {
    icon: FileSpreadsheet,
    title: 'Ekspor Excel & PDF',
    description: 'Unduh lembar nilai .xlsx, CSV, atau cetak rapor resmi sekolah.',
  },
] as const;

export const LoginView: React.FC<LoginViewProps> = ({ onSignIn, error }) => {
  const [loading, setLoading] = useState(false);
  const [emailHint, setEmailHint] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [illustrationError, setIllustrationError] = useState(false);
  const [copiedHost, setCopiedHost] = useState(false);

  const unauthorizedHost =
    !formError && error?.startsWith('UNAUTHORIZED_DOMAIN:')
      ? error.replace('UNAUTHORIZED_DOMAIN:', '') ||
        (typeof window !== 'undefined' ? window.location.hostname : '')
      : null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = emailHint.trim();
    if (trimmed && !EMAIL_PATTERN.test(trimmed)) {
      setFormError(
        'Masukkan format alamat email sekolah yang valid (contoh: sdmbfaladzkiya@gmail.com).'
      );
      return;
    }
    setFormError(null);
    setLoading(true);
    try {
      await onSignIn(trimmed || undefined);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#F1F6F4] via-[#E5EFEA] to-[#D9E8E2] dark:from-[#0F1F28] dark:via-[#172B36] dark:to-[#114C5A]/45 flex items-center justify-center px-4 py-8 sm:px-6 lg:px-10">
      <div className="w-full max-w-6xl grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
        {/* Left Column: School Identity + Framed Illustration Card + 3 Feature Summaries */}
        <div className="lg:col-span-7 flex flex-col">
          {/* School Identity Header */}
          <div className="flex items-center gap-3.5 mb-5">
            <SchoolLogo size="md" />
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[#114C5A] dark:text-[#FFC801]">
                SIP-EXSnCO <span aria-hidden="true">·</span> Sistem Informasi Penilaian Ekstrakurikuler Dan Kokurikuler
              </p>
              <h1 className="font-display font-bold text-xl text-[#172B36] dark:text-[#F1F6F4] leading-snug mt-0.5">
                {DEFAULT_SCHOOL_IDENTITY.schoolName}
              </h1>
            </div>
          </div>

          {/* Framed Illustration Card (rounded 16px-24px + soft shadow) */}
          <div className="rounded-[22px] bg-white/95 dark:bg-[#172B36] p-2.5 border border-[#C2D5CE] dark:border-[#284756] shadow-[0_18px_42px_-16px_rgba(17,76,90,0.22)]">
            <div className="rounded-[12px] overflow-hidden bg-[#D9E8E2] dark:bg-[#1F3845]">
              {!illustrationError ? (
                <img
                  src={ILLUSTRATION_SRC}
                  alt="Ilustrasi Keceriaan Multi Ekstrakurikuler SD MBF Al Adzkiya: Seni Musik, Catur, Tapak Suci, Olahraga, Melukis, dan Robotik"
                  referrerPolicy="no-referrer"
                  onError={() => setIllustrationError(true)}
                  className="w-full h-auto block object-cover"
                />
              ) : (
                <div className="aspect-[3/2] w-full flex flex-col items-center justify-center p-8 text-center bg-gradient-to-br from-[#F1F6F4] via-[#FFFFFF] to-[#D9E8E2] dark:from-[#172B36] dark:to-[#114C5A]">
                  <SchoolLogo size="xl" />
                  <p className="mt-4 font-display font-bold text-base text-[#114C5A] dark:text-[#FFC801]">
                    Multi Ekstrakurikuler {DEFAULT_SCHOOL_IDENTITY.shortName}
                  </p>
                  <p className="mt-1 text-xs text-[#3C5D68] dark:text-[#D9E8E2]">
                    Talenta Berkembang, Prestasi Gemilang
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* 3 Brief Feature Summaries Below Illustration with Generous Spacing */}
          <div className="mt-7 pt-6 border-t border-[#C2D5CE] dark:border-[#284756] grid grid-cols-1 sm:grid-cols-3 gap-6">
            {LOGIN_FEATURES.map((feature, idx) => {
              const Icon = feature.icon;
              const iconBg =
                idx === 1
                  ? 'bg-[#FFC801]/25 border-[#FFC801]/60 text-[#172B36] dark:bg-[#FFC801]/20 dark:border-[#FFC801]/45 dark:text-[#FFC801]'
                  : idx === 2
                  ? 'bg-[#FF9932]/20 border-[#FF9932]/60 text-[#172B36] dark:bg-[#FF9932]/20 dark:border-[#FF9932]/45 dark:text-[#FF9932]'
                  : 'bg-[#D9E8E2] border-[#9CB8AE] text-[#114C5A] dark:bg-[#114C5A]/50 dark:border-[#3A6173] dark:text-[#F1F6F4]';
              return (
                <div key={feature.title} className="flex items-start gap-3">
                  <div
                    className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 mt-0.5 ${iconBg}`}
                  >
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#172B36] dark:text-[#F1F6F4] leading-snug">
                      {feature.title}
                    </p>
                    <p className="text-xs text-[#3C5D68] dark:text-[#D9E8E2] leading-relaxed mt-1">
                      {feature.description}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right Column: Clean, Bright, High-Readability Login Card */}
        <div className="lg:col-span-5">
          <div className="rounded-[20px] bg-white dark:bg-[#172B36] border border-[#C2D5CE] dark:border-[#284756] shadow-[0_18px_40px_-18px_rgba(23,43,54,0.2)] p-6 sm:p-8">
            <div className="mb-6">
              <span className="inline-block px-2.5 py-0.5 rounded-md bg-[#FFC801]/25 border border-[#FFC801]/60 text-[#172B36] dark:bg-[#FFC801] dark:text-[#172B36] text-xs font-bold mb-2">
                Portal Guru, Pembina &amp; Siswa
              </span>
              <h2 className="font-display font-semibold text-base text-[#172B36] dark:text-[#F1F6F4]">
                Masuk ke Portal Sekolah
              </h2>
              <p className="text-sm text-[#3C5D68] dark:text-[#D9E8E2] leading-relaxed mt-1.5">
                Masuk menggunakan akun Google untuk langsung terhubung ke dasbor Admin,
                Pembina Ekskul, Wali Kelas, atau Portal Siswa.
              </p>
            </div>

            {(error || formError) && (
              <div
                role="alert"
                className="mb-5 p-3 rounded-lg bg-red-50 dark:bg-red-500/15 border border-red-200 dark:border-red-500/40 text-xs font-medium text-[#DC2626] dark:text-red-300 space-y-2"
              >
                {unauthorizedHost ? (
                  <>
                    <p className="font-semibold">
                      Domain belum terdaftar di Firebase Authentication (auth/unauthorized-domain).
                    </p>
                    <p className="text-[#172B36] dark:text-[#D9E8E2] leading-relaxed font-normal">
                      Tambahkan domain berikut pada menu{' '}
                      <strong>Authentication → Settings → Authorized domains</strong> di Firebase
                      Console proyek <code className="font-mono">{firebaseProjectId}</code>:
                    </p>
                    <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md bg-white dark:bg-[#172B36] border border-[#C2D5CE] dark:border-[#284756]">
                      <code className="font-mono text-xs text-[#172B36] dark:text-[#F1F6F4] truncate">
                        {unauthorizedHost}
                      </code>
                      <button
                        type="button"
                        onClick={() => {
                          if (typeof navigator !== 'undefined' && navigator.clipboard) {
                            void navigator.clipboard.writeText(unauthorizedHost);
                            setCopiedHost(true);
                            setTimeout(() => setCopiedHost(false), 2000);
                          }
                        }}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#114C5A] text-[#F1F6F4] dark:bg-[#FFC801] dark:text-[#172B36] text-[11px] font-semibold shrink-0 cursor-pointer"
                      >
                        {copiedHost ? (
                          <>
                            <Check className="w-3 h-3" />
                            <span>Tersalin</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            <span>Salin</span>
                          </>
                        )}
                      </button>
                    </div>
                    <a
                      href={`https://console.firebase.google.com/project/${firebaseProjectId}/authentication/settings`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#114C5A] dark:text-[#FFC801] hover:underline"
                    >
                      <span>Buka Pengaturan Authorized Domains Firebase</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                    <p className="text-[11px] text-[#3C5D68] dark:text-[#96B5AF] leading-relaxed font-normal">
                      Jika proyek <code className="font-mono">{firebaseProjectId}</code> tidak bisa
                      diubah (proyek bawaan Starter Tier AI Studio), Anda dapat menghubungkan proyek
                      Firebase pribadi melalui Environment Variables{' '}
                      <code className="font-mono">VITE_FIREBASE_*</code> di Vercel atau meng-upgrade
                      proyek tersebut di Google Cloud Console.
                    </p>
                  </>
                ) : (
                  <p>{formError || error}</p>
                )}
              </div>
            )}

            <form onSubmit={handleSubmit} noValidate className="space-y-4">
              <div>
                <label
                  htmlFor="school-email-hint"
                  className="block text-xs font-semibold text-[#172B36] dark:text-[#F1F6F4] mb-1.5"
                >
                  Email Akun Sekolah (Opsional)
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-[#3C5D68] dark:text-[#96B5AF] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="school-email-hint"
                    type="email"
                    value={emailHint}
                    onChange={(e) => {
                      setEmailHint(e.target.value);
                      if (formError) setFormError(null);
                    }}
                    placeholder="nama@sekolah.sch.id atau belajar.id"
                    className="w-full pl-10 pr-3.5 py-2.5 text-sm rounded-xl border border-[#9CB8AE] dark:border-[#3A6173] bg-white dark:bg-[#1F3845] text-[#172B36] dark:text-[#F1F6F4] placeholder:text-[#3C5D68]/70 dark:placeholder:text-[#96B5AF] focus:outline-none focus:ring-2 focus:ring-[#114C5A]/30 dark:focus:ring-[#FFC801]/35 focus:border-[#114C5A] dark:focus:border-[#FFC801]"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full flex items-center justify-center gap-2.5 px-4 py-2.5 rounded-xl bg-[#114C5A] hover:bg-[#0D3C47] text-[#F1F6F4] dark:bg-[#FFC801] dark:hover:bg-[#E5B400] dark:text-[#172B36] disabled:opacity-60 text-sm font-semibold shadow-sm transition-colors cursor-pointer whitespace-nowrap"
              >
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="currentColor"
                    d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27c3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10c5.35 0 9.25-3.67 9.25-9.09c0-1.15-.15-1.81-.15-1.81Z"
                  />
                </svg>
                <span>{loading ? 'Memproses Autentikasi...' : 'Masuk dengan Akun Google'}</span>
              </button>
            </form>

            <div className="mt-6 pt-5 border-t border-[#C2D5CE] dark:border-[#284756] space-y-3.5">
              <div className="flex items-start gap-2.5 text-xs text-[#3C5D68] dark:text-[#D9E8E2]">
                <ShieldCheck className="w-4 h-4 text-[#114C5A] dark:text-[#FFC801] shrink-0 mt-0.5" />
                <p className="leading-relaxed">
                  Autentikasi terverifikasi Google. Hak akses disesuaikan otomatis berdasarkan peran
                  akun yang terdaftar.
                </p>
              </div>

              <div className="pt-3 border-t border-[#D9E8E2] dark:border-[#284756] space-y-1.5 text-xs text-[#3C5D68] dark:text-[#D9E8E2]">
                <p className="flex items-start gap-2">
                  <MapPin className="w-3.5 h-3.5 text-[#114C5A] dark:text-[#FFC801] shrink-0 mt-0.5" />
                  <span>{DEFAULT_SCHOOL_IDENTITY.address}</span>
                </p>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-0.5">
                  <span className="inline-flex items-center gap-1.5 tabular-nums">
                    <Phone className="w-3.5 h-3.5 text-[#114C5A] dark:text-[#FFC801] shrink-0" />
                    {DEFAULT_SCHOOL_IDENTITY.phone}
                  </span>
                  <span aria-hidden="true" className="text-[#9CB8AE] dark:text-[#3A6173]">
                    ·
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Mail className="w-3.5 h-3.5 text-[#114C5A] dark:text-[#FFC801] shrink-0" />
                    {DEFAULT_SCHOOL_IDENTITY.email}
                  </span>
                  <span aria-hidden="true" className="text-[#9CB8AE] dark:text-[#3A6173]">
                    ·
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-[#114C5A] dark:text-[#FFC801] font-semibold">
                    <Globe className="w-3.5 h-3.5 shrink-0" />
                    {DEFAULT_SCHOOL_IDENTITY.website}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

