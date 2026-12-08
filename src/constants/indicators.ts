import { EkskulCategory } from '../types/domain';

export interface ExtracurricularIndicatorPreset {
  key: string;
  name: string;
  category: EkskulCategory;
  defaultSchedule: string;
  defaultLocation: string;
  indicators: string[];
}

export const DEFAULT_GENERIC_INDICATORS = [
  'Kedisiplinan',
  'Penguasaan Materi',
  'Keaktifan',
];

export const EXTRACURRICULAR_INDICATOR_PRESETS: ExtracurricularIndicatorPreset[] = [
  {
    key: 'hizbul_wathan',
    name: 'Hizbul Wathan',
    category: 'Wajib',
    defaultSchedule: 'Jumat, 14.00 - 15.30',
    defaultLocation: 'Lapangan Utama Sekolah',
    indicators: [
      'Janji Pandu HW',
      'Rukun Iman',
      'Kepanduan',
      'Mars Hw',
      'Kedisiplinan',
    ],
  },
  {
    key: 'tapak_suci',
    name: 'Tapak Suci',
    category: 'Olahraga',
    defaultSchedule: 'Sabtu, 08.00 - 09.30',
    defaultLocation: 'Halaman Sekolah',
    indicators: ['Disiplin', 'Tradisi', 'Jurus Dasar', 'Jurus Wajib'],
  },
  {
    key: 'renang',
    name: 'Renang',
    category: 'Olahraga',
    defaultSchedule: 'Sabtu, 08.00 - 09.30',
    defaultLocation: 'Kolam Renang',
    indicators: [
      'Teknik dasar dengan benar',
      'Melakukan gerakan pengambilan napas',
      'Kemampuan berenang',
    ],
  },
  {
    key: 'badminton',
    name: 'Badminton',
    category: 'Olahraga',
    defaultSchedule: 'Rabu, 14.30 - 16.00',
    defaultLocation: 'GOR / Lapangan Sekolah',
    indicators: ['Kedisiplinan', 'Service', 'Teknik dasar dan kelincahan'],
  },
  {
    key: 'futsal',
    name: 'Futsal',
    category: 'Olahraga',
    defaultSchedule: 'Kamis, 14.30 - 16.00',
    defaultLocation: 'Lapangan Futsal',
    indicators: ['Kedisiplinan', 'Teknik dasar', 'Shooting'],
  },
  {
    key: 'band_anak',
    name: 'Band Anak',
    category: 'Seni & Budaya',
    defaultSchedule: 'Selasa, 14.00 - 15.30',
    defaultLocation: 'Ruang Musik',
    indicators: [
      'Kedisiplinan dan tanggung jawab',
      'Penguasaan keterampilan musik',
      'Kerjasama dan pengembangan diri',
    ],
  },
  {
    key: 'seni_tari',
    name: 'Seni Tari',
    category: 'Seni & Budaya',
    defaultSchedule: 'Rabu, 14.00 - 15.30',
    defaultLocation: 'Aula Sekolah',
    indicators: ['Wiraga', 'Wirama', 'Wirasa'],
  },
  {
    key: 'lukis',
    name: 'Lukis',
    category: 'Seni & Budaya',
    defaultSchedule: 'Selasa, 14.00 - 15.15',
    defaultLocation: 'Ruang Seni',
    indicators: ['Penuangan ide', 'Menggambar', 'Mewarnai'],
  },
  {
    key: 'panahan',
    name: 'Panahan',
    category: 'Olahraga',
    defaultSchedule: 'Kamis, 14.30 - 16.00',
    defaultLocation: 'Lapangan Panahan',
    indicators: [
      'Penguasaan teknik',
      'Penguasaan alat panah',
      'Pengetahuan panahan',
    ],
  },
  {
    key: 'tilawah',
    name: 'Tilawah',
    category: 'Keagamaan',
    defaultSchedule: 'Selasa & Kamis, 14.00 - 15.15',
    defaultLocation: 'Masjid Sekolah',
    indicators: ['Tajwid', 'Fashohah', 'Suara', 'Lagu'],
  },
  {
    key: 'membatik',
    name: 'Membatik',
    category: 'Seni & Budaya',
    defaultSchedule: 'Rabu, 14.00 - 15.30',
    defaultLocation: 'Ruang Keterampilan',
    indicators: ['Kedisiplinan', 'Kerapian', 'Komposisi', 'Desain'],
  },
  {
    key: 'broadcasting',
    name: 'Broadcasting',
    category: 'Sains & Teknologi',
    defaultSchedule: 'Kamis, 14.00 - 15.30',
    defaultLocation: 'Ruang Multimedia',
    indicators: [
      'Kedisiplinan dan sikap',
      'Tanggung jawab, keaktifan',
      'Penguasaan materi',
      'Keterampilan komunikasi dan praktik',
      'Percaya diri',
    ],
  },
  {
    key: 'robotik',
    name: 'Robotik',
    category: 'Sains & Teknologi',
    defaultSchedule: 'Rabu, 14.00 - 15.30',
    defaultLocation: 'Lab Sains & Komputer',
    indicators: ['Logika', 'Pemrograman', 'Perakitan', 'Pemecahan masalah'],
  },
];

export function sanitizeIndicators(list: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of list) {
    const clean = raw.trim().slice(0, 100);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(clean);
    if (result.length >= 15) break;
  }
  return result;
}

export function findPresetByEkskulName(
  ekskulName: string
): ExtracurricularIndicatorPreset | undefined {
  const normalized = ekskulName.trim().toLowerCase();
  if (!normalized) return undefined;

  const exact = EXTRACURRICULAR_INDICATOR_PRESETS.find(
    (p) => p.name.toLowerCase() === normalized
  );
  if (exact) return exact;

  return EXTRACURRICULAR_INDICATOR_PRESETS.find(
    (p) =>
      normalized.includes(p.name.toLowerCase()) ||
      p.name.toLowerCase().includes(normalized)
  );
}

export function resolveExtracurricularIndicators(
  ekskulName: string,
  savedIndicators?: string[]
): string[] {
  const cleanedSaved = sanitizeIndicators(savedIndicators || []);
  if (cleanedSaved.length > 0) {
    return cleanedSaved;
  }
  const preset = findPresetByEkskulName(ekskulName);
  if (preset) {
    return preset.indicators;
  }
  return DEFAULT_GENERIC_INDICATORS;
}
