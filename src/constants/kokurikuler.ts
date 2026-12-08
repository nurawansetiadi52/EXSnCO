import { KokurikulerPhase, KokurikulerScale } from '../types/domain';

export const KOKURIKULER_THEMES: string[] = [
  'Gaya Hidup Berkelanjutan',
  'Kearifan Lokal',
  'Bhinneka Tunggal Ika',
  'Bangunlah Jiwa dan Raganya',
  'Rekayasa dan Teknologi',
  'Kewirausahaan',
  '7 Kebiasaan Anak Indonesia Hebat',
];

export const KOKURIKULER_PHASES: Array<{
  value: KokurikulerPhase;
  label: string;
  classesHint: string;
}> = [
  { value: 'Fase A', label: 'Fase A (Kelas 1–2)', classesHint: 'Kelas 1 & 2' },
  { value: 'Fase B', label: 'Fase B (Kelas 3–4)', classesHint: 'Kelas 3 & 4' },
  { value: 'Fase C', label: 'Fase C (Kelas 5–6)', classesHint: 'Kelas 5 & 6' },
];

export const KOKURIKULER_SCALE_OPTIONS: Array<{
  code: Exclude<KokurikulerScale, '-'>;
  shortLabel: string;
  label: string;
  description: string;
}> = [
  {
    code: 'BB',
    shortLabel: 'BB',
    label: 'Belum Berkembang',
    description: 'Siswa masih membutuhkan bimbingan dalam mengembangkan kemampuan',
  },
  {
    code: 'MB',
    shortLabel: 'MB',
    label: 'Mulai Berkembang',
    description: 'Siswa mulai mengembangkan kemampuan namun masih belum ajek',
  },
  {
    code: 'BSH',
    shortLabel: 'BSH',
    label: 'Berkembang Sesuai Harapan',
    description: 'Siswa telah mengembangkan kemampuan hingga berada dalam tahap ajek',
  },
  {
    code: 'SB',
    shortLabel: 'SB',
    label: 'Sangat Berkembang',
    description: 'Siswa mengembangkan kemampuannya melampaui harapan',
  },
];

export interface KokurikulerCatalogItem {
  id: string;
  dimension: string;
  subElement: string;
  targets: Record<KokurikulerPhase, string>;
}

/**
 * Katalog Dimensi, Sub-Elemen, dan Target Capaian e-Rapor SD (Kurikulum Merdeka).
 * Disimpan ke field `dimensions` proyek dalam format:
 * "Dimensi :: Sub-Elemen :: Target Capaian"
 */
export const KOKURIKULER_DIMENSION_CATALOG: KokurikulerCatalogItem[] = [
  {
    id: 'imtaq_ibadah',
    dimension: 'Keimanan & Ketakwaan terhadap Tuhan YME',
    subElement: 'Pelaksanaan Ibadah & Akhlak Mulia',
    targets: {
      'Fase A': 'Terbiasa melaksanakan ibadah wajib dan berdoa dengan bimbingan.',
      'Fase B': 'Melaksanakan ibadah rutin secara mandiri serta membiasakan perilaku jujur dan santun.',
      'Fase C': 'Memahami makna ibadah dalam kehidupan sehari-hari dan menerapkannya secara konsisten.',
    },
  },
  {
    id: 'imtaq_alam',
    dimension: 'Keimanan & Ketakwaan terhadap Tuhan YME',
    subElement: 'Menjaga Lingkungan Alam Sekitar',
    targets: {
      'Fase A': 'Membiasakan bersyukur dengan menjaga kebersihan diri dan kelas.',
      'Fase B': 'Terbiasa memahami tindakan ramah lingkungan dan merawat tanaman atau hewan sekitar.',
      'Fase C': 'Mewujudkan rasa syukur dengan berinisiatif menjaga kelestarian lingkungan sekolah.',
    },
  },
  {
    id: 'gotong_kolaborasi',
    dimension: 'Kolaborasi / Bergotong Royong',
    subElement: 'Kerja Sama dalam Kelompok',
    targets: {
      'Fase A': 'Menerima dan melaksanakan tugas serta peran yang diberikan kelompok bersama teman.',
      'Fase B': 'Menampilkan tindakan sesuai harapan dan tujuan kelompok secara aktif.',
      'Fase C': 'Menyelaraskan tindakan sendiri dengan tindakan orang lain untuk mencapai tujuan bersama.',
    },
  },
  {
    id: 'gotong_peduli',
    dimension: 'Kolaborasi / Bergotong Royong',
    subElement: 'Kepedulian & Berbagi',
    targets: {
      'Fase A': 'Peka dan mengapresiasi orang di lingkungan sekitar serta mau berbagi.',
      'Fase B': 'Tanggap terhadap kondisi lingkungan dan kebutuhan teman di sekolah.',
      'Fase C': 'Mengupayakan aksi sosial dan berbagi sumber daya untuk kebaikan lingkungan sekitar.',
    },
  },
  {
    id: 'kewargaan_toleransi',
    dimension: 'Kewargaan / Berkebinekaan Global',
    subElement: 'Mengenal & Menghargai Budaya',
    targets: {
      'Fase A': 'Mengidentifikasi keragaman identitas diri, teman, dan budaya di lingkungan sekitar.',
      'Fase B': 'Mendeskripsikan pengalaman dan pemahaman hidup bersama dalam keberagaman.',
      'Fase C': 'Menunjukkan sikap hormat, adil, dan apresiatif terhadap keragaman budaya bangsa.',
    },
  },
  {
    id: 'mandiri_regulasi',
    dimension: 'Kemandirian',
    subElement: 'Tanggung Jawab & Regulasi Diri',
    targets: {
      'Fase A': 'Mengenali emosi, minat, dan kebutuhan diri dalam menyelesaikan tugas sederhana.',
      'Fase B': 'Menunjukkan inisiatif dan bekerja secara mandiri dalam menyelesaikan projek kelas.',
      'Fase C': 'Mengatur waktu, strategi belajar, dan evaluasi diri secara bertanggung jawab.',
    },
  },
  {
    id: 'kritis_informasi',
    dimension: 'Penalaran Kritis',
    subElement: 'Mengajukan Pertanyaan & Mengolah Informasi',
    targets: {
      'Fase A': 'Mengajukan pertanyaan sederhana untuk mengidentifikasi masalah di sekitarnya.',
      'Fase B': 'Mengumpulkan, mengklasifikasikan, dan membandingkan informasi dari berbagai sumber.',
      'Fase C': 'Menganalisis informasi secara objektif dan menarik kesimpulan berbasis bukti.',
    },
  },
  {
    id: 'kreatif_karya',
    dimension: 'Kreativitas',
    subElement: 'Menghasilkan Gagasan & Karya Orisinal',
    targets: {
      'Fase A': 'Menggabungkan beberapa gagasan menjadi ide atau karya sederhana yang bermakna.',
      'Fase B': 'Mengeksplorasi dan mengekspresikan pikiran dalam bentuk karya kreatif yang beragam.',
      'Fase C': 'Merancang solusi dan karya orisinal yang bermanfaat bagi komunitas sekolah.',
    },
  },
  {
    id: 'kesehatan_jasmani',
    dimension: 'Kesehatan',
    subElement: 'Pola Hidup Bersih & Sehat',
    targets: {
      'Fase A': 'Membiasakan cuci tangan, memilih jajanan sehat, dan berolahraga teratur.',
      'Fase B': 'Menerapkan pola hidup bersih, sehat, serta menjaga kebugaran jasmani dan rohani.',
      'Fase C': 'Menjadi teladan budaya hidup sehat dan menjaga keseimbangan aktivitas belajar serta istirahat.',
    },
  },
  {
    id: 'komunikasi_presentasi',
    dimension: 'Komunikasi',
    subElement: 'Menyimak & Menyampaikan Gagasan',
    targets: {
      'Fase A': 'Menceritakan kembali pengalaman kegiatan projek secara lisan dengan runtut dan santun.',
      'Fase B': 'Menyampaikan gagasan dan hasil karya kelompok dengan bahasa yang jelas dan percaya diri.',
      'Fase C': 'Mempresentasikan hasil projek secara komunikatif, persuasif, dan menghargai pendapat lain.',
    },
  },
];

export interface KokurikulerProjectPreset {
  key: string;
  title: string;
  theme: string;
  phase: KokurikulerPhase;
  description: string;
  catalogIds: string[];
}

export const KOKURIKULER_PROJECT_PRESETS: KokurikulerProjectPreset[] = [
  {
    key: 'zero_waste_fase_a',
    title: 'Aku Cinta Lingkungan: Pilah Sampah & Taman Kelas',
    theme: 'Gaya Hidup Berkelanjutan',
    phase: 'Fase A',
    description:
      'Pembiasaan memilah sampah organik/anorganik, menjaga kebersihan kelas, dan menanam tanaman hias sekolah.',
    catalogIds: ['imtaq_alam', 'gotong_kolaborasi', 'mandiri_regulasi', 'kesehatan_jasmani'],
  },
  {
    key: 'kearifan_lokal_fase_b',
    title: 'Jelajah Budaya & Kuliner Khas Wonosobo',
    theme: 'Kearifan Lokal',
    phase: 'Fase B',
    description:
      'Mengenal kekayaan seni tradisional, bahasa daerah, dan olahan pangan khas Wonosobo melalui pameran karya mini.',
    catalogIds: ['kewargaan_toleransi', 'gotong_kolaborasi', 'kreatif_karya', 'komunikasi_presentasi'],
  },
  {
    key: 'kebiasaan_hebat_fase_b',
    title: 'Generasi Tangguh: 7 Kebiasaan Anak Indonesia Hebat',
    theme: '7 Kebiasaan Anak Indonesia Hebat',
    phase: 'Fase B',
    description:
      'Implementasi bangun pagi, beribadah, berolahraga, makan sehat bergizi, gemar belajar, bermasyarakat, dan tidur cepat.',
    catalogIds: ['imtaq_ibadah', 'kesehatan_jasmani', 'mandiri_regulasi', 'gotong_peduli'],
  },
  {
    key: 'market_day_fase_c',
    title: 'Market Day Islami & Inovasi Daur Ulang Kreatif',
    theme: 'Kewirausahaan',
    phase: 'Fase C',
    description:
      'Siswa merancang produk kreatif ramah lingkungan, menghitung modal sederhana, mempromosikan, dan mempraktikkan jual beli jujur.',
    catalogIds: ['imtaq_ibadah', 'kritis_informasi', 'kreatif_karya', 'komunikasi_presentasi'],
  },
];

export function formatCatalogTargetEntry(
  item: KokurikulerCatalogItem,
  phase: KokurikulerPhase
): string {
  return `${item.dimension} :: ${item.subElement} :: ${item.targets[phase]}`;
}
