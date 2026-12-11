import React from 'react';
import { DEFAULT_SCHOOL_IDENTITY } from '../constants/school';
import { getSchoolHeaderSummary } from '../services/exportService';

const REPORT_LOGO_PATH = '/assets/aistudio/LOGO_ALADZKIYA_E-RAPOR_aadb6d05.png';

let cachedSealDataUrl: string | null = null;

export async function getSchoolSealPngDataUrl(): Promise<string | null> {
  if (cachedSealDataUrl) return cachedSealDataUrl;
  if (typeof window === 'undefined') return null;

  try {
    const response = await fetch(REPORT_LOGO_PATH);
    if (response.ok) {
      const blob = await response.blob();
      const dataUrl = await new Promise<string | null>((resolve) => {
        const reader = new FileReader();
        reader.onloadend = () => {
          resolve(typeof reader.result === 'string' ? reader.result : null);
        };
        reader.onerror = () => resolve(null);
        reader.readAsDataURL(blob);
      });
      if (dataUrl) {
        cachedSealDataUrl = dataUrl;
        return dataUrl;
      }
    }
  } catch {
    // Fall back to image/canvas loader below
  }

  if (typeof document === 'undefined') return null;

  return new Promise((resolve) => {
    try {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        try {
          const width = img.naturalWidth || 300;
          const height = img.naturalHeight || 300;
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(null);
            return;
          }
          ctx.clearRect(0, 0, width, height);
          ctx.drawImage(img, 0, 0, width, height);
          const png = canvas.toDataURL('image/png');
          cachedSealDataUrl = png;
          resolve(png);
        } catch {
          resolve(null);
        }
      };
      img.onerror = () => resolve(null);
      img.src = REPORT_LOGO_PATH;
    } catch {
      resolve(null);
    }
  });
}

const INDONESIAN_MONTHS = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

export function formatIndonesianDate(date: Date): string {
  return `${date.getDate()} ${INDONESIAN_MONTHS[date.getMonth()]} ${date.getFullYear()}`;
}

export function extractReportCity(address?: string): string {
  const clean = (address || '').trim();
  if (!clean) return 'Wonosobo';
  const kabMatch = clean.match(/(?:Kab\.?|Kabupaten|Kota)\s+([A-Za-zÀ-ÿ\s]+?)(?=,|\s+Prov\.?|$)/i);
  if (kabMatch?.[1]?.trim()) {
    return kabMatch[1].trim();
  }
  const kecMatch = clean.match(/Kec\.?\s+([A-Za-zÀ-ÿ\s]+?)(?=,|$)/i);
  if (kecMatch?.[1]?.trim()) {
    return kecMatch[1].trim();
  }
  return 'Wonosobo';
}

export function formatIndonesianWeekdayDate(date: Date): string {
  const days = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
  return `${days[date.getDay()]}, ${formatIndonesianDate(date)}`;
}

export function formatOptionalNbm(nip?: string): string {
  const clean = (nip || '').trim();
  if (!clean) return '';
  if (/^(NBM|NIP)/i.test(clean)) return clean;
  return `NBM. ${clean}`;
}

export function formatSignerNbm(nip?: string): string {
  return formatOptionalNbm(nip) || DEFAULT_SCHOOL_IDENTITY.defaultCoordinatorNbm;
}

interface ReportKopHeaderProps {
  schoolHeader: ReturnType<typeof getSchoolHeaderSummary>;
}

export const ReportKopHeader: React.FC<ReportKopHeaderProps> = ({ schoolHeader }) => {
  return (
    <div className="mb-5 font-serif text-[#0F172A]">
      <div className="flex items-center justify-center gap-5 pb-3">
        <img
          src={REPORT_LOGO_PATH}
          alt="Logo SD MBF Al Adzkiya"
          className="w-20 h-20 sm:w-24 sm:h-24 shrink-0 object-contain rounded-full"
        />

        <div className="text-center leading-tight">
          <p className="text-[12px] sm:text-[13px] tracking-[0.02em] uppercase">
            {DEFAULT_SCHOOL_IDENTITY.majelisLine1}
          </p>
          <p className="text-[12px] sm:text-[13px] tracking-[0.02em] uppercase mt-0.5">
            {DEFAULT_SCHOOL_IDENTITY.majelisLine2}
          </p>
          <p className="text-[12px] sm:text-[13px] tracking-[0.02em] uppercase mt-0.5">
            {DEFAULT_SCHOOL_IDENTITY.pcmLine}
          </p>
          <h3 className="text-[16px] sm:text-[18px] font-bold uppercase tracking-wide mt-0.5">
            {schoolHeader.kopSchoolName}
          </h3>
          <p className="text-[11px] sm:text-[11.5px] mt-1">{schoolHeader.kopAddress}</p>
          <p className="text-[11px] sm:text-[11.5px] mt-0.5">
            Telepon {schoolHeader.phone}, email :{' '}
            <span className="text-[#1D4ED8] underline">{schoolHeader.email}</span>, web :{' '}
            <span className="text-[#1D4ED8] underline">{schoolHeader.website}</span>
          </p>
        </div>
      </div>

      {/* Double Steel-Blue Hairline Rule */}
      <div className="border-t-[2.5px] border-[#335C81] pt-[2px]">
        <div className="border-b border-[#335C81]" />
      </div>
    </div>
  );
};
