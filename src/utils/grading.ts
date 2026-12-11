import { AcademicPeriod, GradePredicate } from '../types/domain';

export const DEFAULT_PERIOD: AcademicPeriod = {
  id: '2025_2026_ganjil',
  name: '2025/2026 - Semester Ganjil',
  year: '2025/2026',
  semester: 'Ganjil',
  isActive: true,
  attendanceWeight: 30,
  practiceWeight: 40,
  attitudeWeight: 30,
  createdByUid: 'system',
};

export function clampScore(value: number): number {
  if (Number.isNaN(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value)));
}

export function calculateFinalScore(
  scoreAttendance: number,
  scorePractice: number,
  scoreAttitude: number,
  weights: Pick<AcademicPeriod, 'attendanceWeight' | 'practiceWeight' | 'attitudeWeight'>
): number {
  const att = clampScore(scoreAttendance);
  const pra = clampScore(scorePractice);
  const sik = clampScore(scoreAttitude);
  const totalWeight = weights.attendanceWeight + weights.practiceWeight + weights.attitudeWeight;
  if (totalWeight <= 0) return 0;
  const weighted =
    (att * weights.attendanceWeight + pra * weights.practiceWeight + sik * weights.attitudeWeight) /
    totalWeight;
  return Math.round(weighted * 10) / 10;
}

export function sanitizeIndicatorScores(
  indicators: string[],
  rawScores?: Record<string, number>
): Record<string, number> {
  const result: Record<string, number> = {};
  if (!rawScores) {
    for (const ind of indicators) {
      result[ind] = 0;
    }
    return result;
  }
  for (const ind of indicators) {
    const val = rawScores[ind];
    result[ind] = typeof val === 'number' ? clampScore(val) : 0;
  }
  return result;
}

export function calculateIndicatorAverage(
  indicators: string[],
  indicatorScores?: Record<string, number>
): number {
  if (!indicators.length || !indicatorScores) return 0;
  const scores = indicators.map((ind) => clampScore(Number(indicatorScores[ind] ?? 0)));
  const hasAnyScore = scores.some((s) => s > 0);
  if (!hasAnyScore) return 0;
  const sum = scores.reduce((acc, s) => acc + s, 0);
  return Math.round((sum / indicators.length) * 10) / 10;
}

export function formatIndicatorScoresSummary(
  indicators: string[],
  indicatorScores?: Record<string, number>
): string {
  if (!indicatorScores || Object.keys(indicatorScores).length === 0) return '';
  const orderedKeys =
    indicators.length > 0
      ? indicators.filter((k) => typeof indicatorScores[k] === 'number' && indicatorScores[k] > 0)
      : Object.keys(indicatorScores).filter((k) => indicatorScores[k] > 0);
  const targetKeys = orderedKeys.length > 0 ? orderedKeys : indicators;
  return targetKeys
    .map((ind) => `${ind}: ${clampScore(Number(indicatorScores[ind] ?? 0))}`)
    .join(' · ');
}

export function getPredicateFromScore(finalScore: number): GradePredicate {
  if (finalScore <= 0) return '-';
  if (finalScore >= 90) return 'A';
  if (finalScore >= 80) return 'B';
  if (finalScore >= 70) return 'C';
  return 'D';
}

export function getPredicateLabel(predicate: GradePredicate): string {
  switch (predicate) {
    case 'A':
      return 'Sangat Berkembang';
    case 'B':
      return 'Berkembang';
    case 'C':
      return 'Cukup Berkembang';
    case 'D':
      return 'Mulai Berkembang';
    default:
      return 'Belum Dinilai';
  }
}

export function generateNarrativeDescription(
  studentName: string,
  ekskulName: string,
  predicate: GradePredicate,
  indicators?: string[],
  indicatorScores?: Record<string, number>
): string {
  const cleanName = studentName.trim() || 'Peserta didik';
  const cleanEkskul = ekskulName.trim() || 'kegiatan ekstrakurikuler';

  const cleanIndicators = (indicators || []).map((i) => i.trim()).filter(Boolean);
  let highlightText = '';
  if (cleanIndicators.length > 0) {
    if (indicatorScores && Object.keys(indicatorScores).length > 0) {
      const sorted = [...cleanIndicators].sort(
        (a, b) => (indicatorScores[b] ?? 0) - (indicatorScores[a] ?? 0)
      );
      const top = sorted.slice(0, 3);
      highlightText = top.join(', ');
    } else {
      highlightText = cleanIndicators.slice(0, 3).join(', ');
    }
  }

  switch (predicate) {
    case 'A':
      return highlightText
        ? `${cleanName} menunjukkan capaian yang sangat berkembang pada indikator ${highlightText} dalam kegiatan ekstrakurikuler ${cleanEkskul}.`
        : `${cleanName} menunjukkan penguasaan materi, kedisiplinan, dan keaktifan yang sangat berkembang dalam kegiatan ekstrakurikuler ${cleanEkskul}.`;
    case 'B':
      return highlightText
        ? `${cleanName} aktif mengikuti kegiatan ekstrakurikuler ${cleanEkskul} dengan capaian yang berkembang pada indikator ${highlightText}.`
        : `${cleanName} aktif mengikuti kegiatan ekstrakurikuler ${cleanEkskul} dengan keterampilan dan kerja sama tim yang berkembang baik.`;
    case 'C':
      return highlightText
        ? `${cleanName} cukup berkembang dalam mengikuti kegiatan ekstrakurikuler ${cleanEkskul} (${highlightText}) serta perlu meningkatkan konsistensi latihan.`
        : `${cleanName} cukup berkembang dalam mengikuti kegiatan ekstrakurikuler ${cleanEkskul} serta perlu meningkatkan konsistensi kehadiran dan latihan.`;
    case 'D':
      return highlightText
        ? `${cleanName} mulai berkembang pada indikator ${highlightText} dan memerlukan pendampingan lebih lanjut dalam kegiatan ekstrakurikuler ${cleanEkskul}.`
        : `${cleanName} mulai berkembang dan memerlukan pendampingan lebih lanjut serta peningkatan kehadiran dalam kegiatan ekstrakurikuler ${cleanEkskul}.`;
    default:
      return '';
  }
}

export function sanitizeIdSegment(raw: string): string {
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_-]/g, '_');
  return cleaned.slice(0, 100) || `id_${Date.now()}`;
}

export function sanitizeText(raw: string, maxLen: number): string {
  return raw.trim().slice(0, maxLen);
}
