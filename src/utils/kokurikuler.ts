import { KOKURIKULER_SCALE_OPTIONS } from '../constants/kokurikuler';
import {
  KokurikulerActivityItem,
  KokurikulerPhase,
  KokurikulerProject,
  KokurikulerScale,
} from '../types/domain';

export interface ParsedKokurikulerDimension {
  key: string;
  dimension: string;
  subElement: string;
  target: string;
}

export function parseKokurikulerDimension(raw: string): ParsedKokurikulerDimension {
  const parts = raw.split('::').map((p) => p.trim());
  if (parts.length >= 3) {
    return {
      key: raw,
      dimension: parts[0] || 'Dimensi Kokurikuler',
      subElement: parts[1] || parts[0] || 'Sub-Elemen',
      target: parts.slice(2).join(' · ') || parts[1] || raw,
    };
  }
  if (parts.length === 2) {
    return {
      key: raw,
      dimension: parts[0] || 'Dimensi Kokurikuler',
      subElement: parts[1] || parts[0] || 'Sub-Elemen',
      target: parts[1] || raw,
    };
  }
  return {
    key: raw,
    dimension: 'Dimensi Profil Lulusan',
    subElement: raw,
    target: raw,
  };
}

export function formatKokurikulerDimensionString(
  dimension: string,
  subElement: string,
  target: string
): string {
  const d = dimension.trim().slice(0, 70) || 'Dimensi Kokurikuler';
  const s = subElement.trim().slice(0, 70) || 'Sub-Elemen';
  const t = target.trim().slice(0, 90) || s;
  return `${d} :: ${s} :: ${t}`.slice(0, 240);
}

export function isKokurikulerScale(value: unknown): value is KokurikulerScale {
  return value === 'BB' || value === 'MB' || value === 'BSH' || value === 'SB' || value === '-';
}

export function sanitizeKokurikulerScores(
  dimensions: string[],
  rawScores?: Record<string, KokurikulerScale | string>
): Record<string, KokurikulerScale> {
  const result: Record<string, KokurikulerScale> = {};
  for (const dim of dimensions) {
    const val = rawScores?.[dim];
    result[dim] = isKokurikulerScale(val) ? val : '-';
  }
  return result;
}

const SCALE_RANK: Record<Exclude<KokurikulerScale, '-'>, number> = {
  BB: 1,
  MB: 2,
  BSH: 3,
  SB: 4,
};

export function computeKokurikulerSummaryPredicate(
  dimensions: string[],
  scores?: Record<string, KokurikulerScale>
): KokurikulerScale {
  if (!dimensions.length || !scores) return '-';
  const rated = dimensions
    .map((dim) => scores[dim])
    .filter((v): v is Exclude<KokurikulerScale, '-'> => Boolean(v && v !== '-'));
  if (rated.length === 0) return '-';
  const avg = rated.reduce((sum, code) => sum + SCALE_RANK[code], 0) / rated.length;
  if (avg >= 3.5) return 'SB';
  if (avg >= 2.5) return 'BSH';
  if (avg >= 1.5) return 'MB';
  return 'BB';
}

export function getKokurikulerScaleLabel(scale: KokurikulerScale): string {
  const found = KOKURIKULER_SCALE_OPTIONS.find((opt) => opt.code === scale);
  return found ? found.label : 'Belum Dinilai';
}

export function inferPhaseFromClassName(className?: string): KokurikulerPhase {
  const cleaned = (className || '').trim();
  const match = cleaned.match(/\b([1-6])\b/) || cleaned.match(/^([1-6])/);
  const grade = match ? Number(match[1]) : 0;
  if (grade === 1 || grade === 2) return 'Fase A';
  if (grade === 3 || grade === 4) return 'Fase B';
  if (grade === 5 || grade === 6) return 'Fase C';
  if (/^(I|II)\b/i.test(cleaned)) return 'Fase A';
  if (/^(III|IV)\b/i.test(cleaned)) return 'Fase B';
  if (/^(V|VI)\b/i.test(cleaned)) return 'Fase C';
  return 'Fase B';
}

export function classMatchesPhase(className: string, phase: KokurikulerPhase): boolean {
  return inferPhaseFromClassName(className) === phase;
}

export function generateKokurikulerProcessNote(
  studentName: string,
  projectTitle: string,
  dimensions: string[],
  scores?: Record<string, KokurikulerScale>
): string {
  const name = studentName.trim() || 'Ananda';
  const title = projectTitle.trim() || 'kegiatan kokurikuler';
  if (!dimensions.length || !scores) return '';

  const sbList: string[] = [];
  const bshList: string[] = [];
  const developingList: string[] = [];

  for (const rawDim of dimensions) {
    const score = scores[rawDim];
    if (!score || score === '-') continue;
    const parsed = parseKokurikulerDimension(rawDim);
    const label = `${parsed.dimension} (${parsed.subElement})`;
    if (score === 'SB') sbList.push(label);
    else if (score === 'BSH') bshList.push(label);
    else developingList.push(label);
  }

  if (sbList.length === 0 && bshList.length === 0 && developingList.length === 0) {
    return '';
  }

  const parts: string[] = [];
  if (sbList.length > 0) {
    parts.push(
      `Dalam melaksanakan projek "${title}", ${name} sangat berkembang dan melampaui harapan pada dimensi ${sbList.slice(0, 3).join(', ')}.`
    );
  } else if (bshList.length > 0) {
    parts.push(
      `Dalam melaksanakan projek "${title}", ${name} berkembang sesuai harapan secara konsisten pada dimensi ${bshList.slice(0, 3).join(', ')}.`
    );
  } else {
    parts.push(`Dalam mengikuti projek "${title}", ${name} mulai menunjukkan perkembangan bertahap.`);
  }

  if (sbList.length > 0 && bshList.length > 0) {
    parts.push(
      `Selain itu, capaian pada dimensi ${bshList.slice(0, 2).join(', ')} sudah berkembang sesuai harapan.`
    );
  }

  if (developingList.length > 0) {
    parts.push(
      `Perlu pendampingan dan pembiasaan lanjutan pada aspek ${developingList.slice(0, 2).join(', ')} agar berkembang lebih optimal.`
    );
  }

  return parts.join(' ').slice(0, 700);
}

export function normalizeClassLabel(raw?: string): string {
  return (raw || '')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/[\u00A0\u2000-\u200A\u202F\u205F\u3000\t\r\n]+/g, ' ')
    .replace(/ {2,}/g, ' ')
    .trim();
}

export function normalizeClassKey(raw?: string): string {
  return normalizeClassLabel(raw).replace(/^kelas\s+/i, '').toLowerCase();
}

export function formatClassOptionLabel(label: string): string {
  const cleaned = normalizeClassLabel(label);
  if (!cleaned || cleaned === '-') return 'Tanpa Kelas';
  return /^kelas\s+/i.test(cleaned) ? cleaned : `Kelas ${cleaned}`;
}

export function resolveKokurikulerActivities(
  project?: Pick<KokurikulerProject, 'title' | 'description' | 'activities'> | null
): KokurikulerActivityItem[] {
  if (!project) return [];
  if (Array.isArray(project.activities) && project.activities.length > 0) {
    const cleaned = project.activities
      .map((item) => ({
        name: (item?.name || '').trim(),
        finalGoal: (item?.finalGoal || '').trim(),
      }))
      .filter((item) => item.name.length > 0);
    if (cleaned.length > 0) return cleaned;
  }
  const primaryTitle = (project.title || '').trim();
  if (!primaryTitle) return [];
  return [
    {
      name: primaryTitle,
      finalGoal: (project.description || '').trim(),
    },
  ];
}
