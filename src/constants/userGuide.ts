import {
  ActiveTab,
  KokurikulerSubTab,
  ReportsSubTab,
  UserRole,
} from '../types/domain';

export type GuideCategory =
  | 'all'
  | 'persiapan'
  | 'ekskul'
  | 'kokurikuler'
  | 'rapor_kpi'
  | 'sistem';

export interface GuideSubStep {
  title: string;
  detail: string;
}

export interface UserGuideStep {
  id: string;
  category: Exclude<GuideCategory, 'all'>;
  categoryLabel: string;
  title: string;
  summary: string;
  menuPath: string;
  estimatedTime: string;
  instructions: GuideSubStep[];
  tips: string[];
  actionLabel?: string;
  targetTab?: ActiveTab;
  targetSubTab?: KokurikulerSubTab;
  targetReportsSubTab?: ReportsSubTab;
}

export interface RoleGuideProfile {
  role: UserRole;
  title: string;
  subtitle: string;
  steps: UserGuideStep[];
}

export const GUIDE_CATEGORY_OPTIONS: Array<{ id: GuideCategory; label: string }> = [
  { id: 'all', label: 'Semua Langkah' },
  { id: 'persiapan', label: 'Persiapan Awal' },
  { id: 'ekskul', label: 'Ekstrakurikuler' },
  { id: 'kokurikuler', label: 'Kokurikuler' },
  { id: 'rapor_kpi', label: 'Rapor, TTD & KPI' },
  { id: 'sistem', label: 'Sistem' },
];

const STEP_SCHOOL_SETTINGS: UserGuideStep = {
  id: 'school_settings',
  category: 'persiapan',
  categoryLabel: 'Persiapan Awal',
  title: 'Atur Identitas Sekolah, Periode & Hak Akses',
  summary:
    'Lengkapi profil sekolah, pejabat penandatangan, tahun ajaran aktif, dan peran pengguna sebelum penilaian dimulai.',
  menuPath: 'Sistem · Pengaturan Sekolah & Hak Akses',
  estimatedTime: '3–5 menit',
  instructions: [
    {
      title: 'Lengkapi Identitas Sekolah & Pejabat Penandatangan',
      detail:
        'Buka menu Pengaturan Sekolah, lalu isi nama sekolah, NPSN, alamat, kontak, serta nama & NBM Principal, National Curriculum Manager, dan Koordinator Ekstrakurikuler.',
    },
    {
      title: 'Aktifkan Tahun Ajaran & Semester Berjalan',
      detail:
        'Pilih periode akademik aktif (misalnya Ganjil / Genap) dan pastikan bobot penilaian (Presensi, Praktik, Sikap) sudah sesuai ketentuan sekolah.',
    },
    {
      title: 'Atur Role & Cakupan Guru / Pembina / Wali Kelas',
      detail:
        'Buka tab Hak Akses Pengguna untuk menyetujui staf baru, menetapkan role (Pembina, Wali Kelas, Koordinator, Supervisor, Admin), serta menentukan kelas binaan khusus bagi Wali Kelas.',
    },
  ],
  tips: [
    'Nama Principal dan National Curriculum Manager pada Pengaturan Sekolah akan otomatis tampil pada kop dan kolom tanda tangan rapor PDF.',
    'Gunakan tombol Pratinjau Role di Navbar atas bila Admin/Super Admin ingin menguji tampilan role lain tanpa keluar akun.',
  ],
  actionLabel: 'Buka Pengaturan Sekolah',
  targetTab: 'settings',
};

const STEP_STUDENTS_MASTER: UserGuideStep = {
  id: 'students_master',
  category: 'persiapan',
  categoryLabel: 'Persiapan Awal',
  title: 'Kelola Master Data Peserta Didik',
  summary:
    'Pastikan seluruh data siswa aktif, NIS, NISN, dan penempatan kelas sudah terdaftar lengkap sebelum memetakan ke ekskul dan kokurikuler.',
  menuPath: 'Utama · Data Peserta Didik',
  estimatedTime: '3 menit',
  instructions: [
    {
      title: 'Tambah Siswa Manual atau Impor Massal Excel/CSV',
      detail:
        'Klik Tambah Siswa untuk input satuan, atau gunakan fitur Impor Data Siswa agar seluruh rombongan belajar masuk sekaligus lengkap dengan NIS dan NISN.',
    },
    {
      title: 'Periksa Penulisan Kelas dan NISN',
      detail:
        'Pastikan format nama kelas konsisten (misalnya I ILYAS, IV UMAR) dan kolom NISN terisi karena keduanya dicetak otomatis pada identitas rapor siswa.',
    },
    {
      title: 'Gunakan Filter Kelas & Status Aktif',
      detail:
        'Saring siswa berdasarkan kelas atau status Aktif/Nonaktif untuk memastikan tidak ada data ganda.',
    },
  ],
  tips: [
    'NISN siswa akan otomatis terbaca di halaman Cetak Rapor Siswa maupun file PDF ekspor.',
    'Pembina dan Wali Kelas memiliki akses baca/ekspor direktori siswa, sedangkan penambahan/impor dikelola oleh Admin atau Koordinator Ekskul.',
  ],
  actionLabel: 'Buka Data Peserta Didik',
  targetTab: 'students',
};

const STEP_EKSKUL_UNITS: UserGuideStep = {
  id: 'ekskul_units',
  category: 'ekskul',
  categoryLabel: 'Ekstrakurikuler',
  title: 'Kelola Unit Ekstrakurikuler, Jadwal & Indikator',
  summary:
    'Daftarkan cabang ekstrakurikuler, tetapkan pembina penanggung jawab, jadwal latihan, dan indikator penilaian spesifik per ekskul.',
  menuPath: 'Management Ekstrakurikuler · Daftar Ekskul',
  estimatedTime: '3 menit',
  instructions: [
    {
      title: 'Buat Unit Baru atau Muat Templat Ekskul Standar',
      detail:
        'Klik Tambah Ekstrakurikuler untuk membuat unit baru, atau klik Muat 13 Ekskul Standar bila baru memulai dari awal.',
    },
    {
      title: 'Tetapkan Pembina, Jadwal & Lokasi Latihan',
      detail:
        'Pilih akun Pembina dari daftar staf agar pembina terkait langsung melihat unit binaannya di menu Presensi & Input Nilai Ekskul.',
    },
    {
      title: 'Sesuaikan Indikator Penilaian Ekstrakurikuler',
      detail:
        'Atur daftar indikator (misalnya Kedisiplinan, Teknik Dasar, Kerjasama) yang akan muncul saat pengisian nilai berbasis indikator angka.',
    },
  ],
  tips: [
    'Indikator yang Anda definisikan di unit ekskul akan otomatis dirangkai menjadi narasi Keterangan yang rapi pada rapor siswa.',
  ],
  actionLabel: 'Buka Daftar Ekskul',
  targetTab: 'extracurriculars',
};

const STEP_EKSKUL_ATTENDANCE: UserGuideStep = {
  id: 'ekskul_attendance',
  category: 'ekskul',
  categoryLabel: 'Ekstrakurikuler',
  title: 'Catat Presensi Latihan Ekstrakurikuler (H/S/I/A)',
  summary:
    'Rekam kehadiran siswa per sesi latihan agar rekap Hadir, Sakit, Izin, dan Alpha terhitung otomatis pada saat penilaian akhir.',
  menuPath: 'Management Ekstrakurikuler · Presensi Latihan',
  estimatedTime: '2 menit per sesi',
  instructions: [
    {
      title: 'Pilih Unit Ekskul & Buat Sesi Pertemuan',
      detail:
        'Tentukan ekstrakurikuler yang dilatih, lalu masukkan tanggal pertemuan dan materi/topik latihan.',
    },
    {
      title: 'Tandai Status Kehadiran Siswa',
      detail:
        'Pilih status Hadir (H), Sakit (S), Izin (I), atau Alpha (A) untuk setiap anggota, lalu klik Simpan Presensi Sesi.',
    },
    {
      title: 'Sinkronisasi ke Rekap Nilai',
      detail:
        'Jumlah pertemuan dan total kehadiran siswa dari menu ini dapat langsung dipantau dan disinkronkan di halaman Input Nilai Ekskul.',
    },
  ],
  tips: [
    'Pembina dapat memanfaatkan tombol cepat Tandai Semua Hadir lalu mengubah siswa yang berhalangan saja untuk mempercepat pencatatan.',
  ],
  actionLabel: 'Buka Presensi Latihan',
  targetTab: 'attendance',
};

const STEP_EKSKUL_GRADING: UserGuideStep = {
  id: 'ekskul_grading',
  category: 'ekskul',
  categoryLabel: 'Ekstrakurikuler',
  title: 'Input Nilai Ekstrakurikuler & Finalisasi Rapor',
  summary:
    'Daftarkan siswa ke unit ekskul, pilih mode penilaian (Indikator Angka atau Predikat Langsung), lengkapi deskripsi capaian, lalu finalisasi.',
  menuPath: 'Management Ekstrakurikuler · Input Nilai Ekskul',
  estimatedTime: '5 menit',
  instructions: [
    {
      title: 'Pilih Unit Ekskul & Tambahkan Peserta',
      detail:
        'Pilih ekstrakurikuler yang akan dinilai. Bila daftar siswa masih kosong, klik Tambah Peserta untuk mendaftarkan anggota dari master siswa.',
    },
    {
      title: 'Pilih Mode Penilaian: Indikator Angka atau Predikat Langsung',
      detail:
        'Gunakan mode Indikator Angka (0–100) untuk menghitung rata-rata nilai dan predikat otomatis, atau mode Predikat Langsung jika ingin langsung memilih Sangat Berkembang (A), Berkembang (B), Cukup Berkembang (C), atau Mulai Berkembang (D).',
    },
    {
      title: 'Hasilkan / Sunting Keterangan Capaian & Simpan Draft',
      detail:
        'Klik Buat Deskripsi Otomatis untuk menyusun kalimat capaian berdasarkan indikator dan predikat siswa, lalu simpan sebagai Draft selama proses masih berjalan.',
    },
    {
      title: 'Klik Finalisasi Nilai Sebelum Cetak Rapor',
      detail:
        'Setelah seluruh nilai dan deskripsi diperiksa, klik Finalisasi agar status berubah menjadi Terverifikasi dan siap dicetak di rapor siswa.',
    },
  ],
  tips: [
    'Skala predikat rapor Ekstrakurikuler: A (Sangat Berkembang), B (Berkembang), C (Cukup Berkembang), dan D (Mulai Berkembang).',
    'Data berstatus Final terkunci bagi pembina; hanya Admin/Koordinator yang dapat membuka kunci ulang jika diperlukan revisi.',
  ],
  actionLabel: 'Buka Input Nilai Ekskul',
  targetTab: 'grading',
};

const STEP_SIGNATURE_STAMP: UserGuideStep = {
  id: 'signature_stamp',
  category: 'rapor_kpi',
  categoryLabel: 'Rapor, TTD & KPI',
  title: 'Atur Mode TTD & Cap Sekolah (Manual / Digital)',
  summary:
    'Konfigurasikan mode tanda tangan manual atau unggah tanda tangan Principal, National Curriculum Manager, dan stempel sekolah digital.',
  menuPath: 'Sistem · TTD & Cap Sekolah',
  estimatedTime: '4 menit',
  instructions: [
    {
      title: 'Pilih Mode Manual atau Digital',
      detail:
        'Pilih Mode Manual untuk mencetak rapor kosong bagi tanda tangan basah, atau pilih Mode Digital untuk menempelkan gambar tanda tangan dan stempel langsung di PDF.',
    },
    {
      title: 'Unggah Gambar TTD Principal, Manager & Stempel Sekolah',
      detail:
        'Klik atau tarik-lepas (drag & drop) gambar PNG/JPG pada slot Principal, National Curriculum Manager, dan Stempel Sekolah.',
    },
    {
      title: 'Sesuaikan Hapus Latar Putih, Ukuran, Posisi & Transparansi',
      detail:
        'Atur penggeser sensitivitas hapus latar putih, aktifkan Pangkas Otomatis, serta sesuaikan skala, posisi geser (X/Y), dan transparansi stempel sambil memantau Pratinjau Langsung.',
    },
    {
      title: 'Pilih Ukuran Kertas Default (A4 / F4) & Simpan',
      detail:
        'Tentukan ukuran kertas baku sekolah (A4 atau F4 215×330 mm) lalu klik Simpan Pengaturan TTD & Cap Sekolah.',
    },
  ],
  tips: [
    'Pengaturan ini juga bisa dibuka cepat melalui tombol Atur TTD & Cap pada halaman Rekap & Rapor Siswa.',
    'Semua pengaturan tersimpan ke basis data dan langsung diterapkan baik pada pratinjau layar maupun dokumen PDF ekspor.',
  ],
  actionLabel: 'Buka TTD & Cap Sekolah',
  targetTab: 'signature_stamp',
};

const STEP_EKSKUL_REPORTS: UserGuideStep = {
  id: 'ekskul_reports',
  category: 'rapor_kpi',
  categoryLabel: 'Rapor, TTD & KPI',
  title: 'Tinjau Rekap, Cetak Rapor Siswa & Unduh PDF Per Kelas',
  summary:
    'Saring rekap capaian ekstrakurikuler, pratinjau format Student Academic Report resmi, dan unduh rapor satuan maupun 1 kelas dalam 1 file PDF.',
  menuPath: 'Management Ekstrakurikuler · Rekap & Rapor Ekskul',
  estimatedTime: '3 menit',
  instructions: [
    {
      title: 'Filter Data Berdasarkan Periode, Kelas, Ekskul & Status',
      detail:
        'Gunakan panel filter di bagian atas untuk menyaring siswa tertentu, memilih format Kurikulum Merdeka / Kurikulum 2013, dan memilih ukuran kertas A4 atau F4.',
    },
    {
      title: 'Pratinjau & Unduh Rapor Per Siswa',
      detail:
        'Klik ikon Pratinjau atau PDF pada baris siswa untuk membuka format resmi Student Academic Report — Specialization Extracurricular.',
    },
    {
      title: 'Unduh Semua Rapor 1 Kelas dalam 1 File PDF',
      detail:
        'Pilih kelas pada filter (atau klik tombol Unduh Rapor 1 Kelas (1 PDF)), pilih apakah hanya nilai Final atau semua data, lalu unduh satu berkas PDF multi-halaman untuk kelas tersebut.',
    },
    {
      title: 'Ekspor Rekap Excel / Salin ke Google Sheets',
      detail:
        'Gunakan tombol Ekspor Excel (.xlsx), CSV, atau Salin Sheets bila membutuhkan olah data tabel rekapitulasi.',
    },
  ],
  tips: [
    'Pastikan identitas Principal, National Curriculum Manager, dan NISN siswa terisi agar seluruh kolom rapor tampil lengkap.',
  ],
  actionLabel: 'Buka Rekap & Rapor Ekskul',
  targetTab: 'reports',
  targetReportsSubTab: 'recap',
};

const STEP_KOKURIKULER_PROJECTS: UserGuideStep = {
  id: 'kokurikuler_projects',
  category: 'kokurikuler',
  categoryLabel: 'Kokurikuler',
  title: 'Susun Kegiatan, Fase & Target Capaian Kokurikuler',
  summary:
    'Rancang projek kokurikuler per Fase (A, B, C), pilih tema & kelas sasaran, lalu petakan dimensi serta sub-elemen profil lulusan.',
  menuPath: 'Management Kokurikuler · Kegiatan & Target Capaian',
  estimatedTime: '4 menit',
  instructions: [
    {
      title: 'Buat Kegiatan Baru atau Muat Templat Kokurikuler',
      detail:
        'Klik Tambah Kegiatan Kokurikuler, isi judul kegiatan, pilih Tema, tentukan Fase (Fase A / B / C), kelas sasaran, dan fasilitator penanggung jawab.',
    },
    {
      title: 'Tambahkan Daftar Aktivitas & Tujuan Akhir',
      detail:
        'Isikan nama sub-kegiatan dan tujuan akhir pembelajarannya (bisa lebih dari satu kegiatan dalam satu projek).',
    },
    {
      title: 'Pilih Dimensi & Target Capaian Fase',
      detail:
        'Centang dimensi dan sub-elemen dari katalog standar e-Rapor atau tambahkan target capaian kustom sesuai fase peserta didik.',
    },
  ],
  tips: [
    'Fase A umumnya untuk kelas I–II, Fase B untuk kelas III–IV, dan Fase C untuk kelas V–VI.',
  ],
  actionLabel: 'Buka Kegiatan Kokurikuler',
  targetTab: 'academic',
  targetSubTab: 'projects',
};

const STEP_KOKURIKULER_GRADING: UserGuideStep = {
  id: 'kokurikuler_grading',
  category: 'kokurikuler',
  categoryLabel: 'Kokurikuler',
  title: 'Nilai Dimensi Kokurikuler (BB/MB/BSH/SB) & Catatan Proses',
  summary:
    'Daftarkan peserta kegiatan kokurikuler, berikan capaian tiap sub-elemen dimensi, tulis catatan proses, dan lakukan finalisasi.',
  menuPath: 'Management Kokurikuler · Input Nilai Kokurikuler',
  estimatedTime: '5 menit',
  instructions: [
    {
      title: 'Pilih Kegiatan & Daftarkan Siswa Peserta',
      detail:
        'Pilih kegiatan kokurikuler di panel atas. Bila peserta belum terdaftar, klik Daftarkan Siswa dan filter sesuai fase/kelas.',
    },
    {
      title: 'Tetapkan Skala Capaian Per Dimensi',
      detail:
        'Klik skala BB (Belum Berkembang), MB (Mulai Berkembang), BSH (Berkembang Sesuai Harapan), atau SB (Sangat Berkembang) pada setiap dimensi siswa.',
    },
    {
      title: 'Lengkapi Catatan Proses & Finalisasi',
      detail:
        'Gunakan generator catatan proses otomatis atau ketik manual narasi perkembangan siswa, simpan Draft, lalu klik Finalisasi Semua jika penilaian telah tuntas.',
    },
  ],
  tips: [
    'Capaian umum akan terhitung otomatis dari seluruh dimensi yang telah diisi, dan dapat tetap disesuaikan sebelum finalisasi.',
  ],
  actionLabel: 'Buka Input Nilai Kokurikuler',
  targetTab: 'academic',
  targetSubTab: 'grading',
};

const STEP_KOKURIKULER_REPORTS: UserGuideStep = {
  id: 'kokurikuler_reports',
  category: 'kokurikuler',
  categoryLabel: 'Kokurikuler',
  title: 'Cetak Rapor Kokurikuler & Unduh PDF Per Kelas',
  summary:
    'Tinjau rekap capaian e-Rapor kokurikuler siswa, unduh format Excel, serta cetak rapor projek per siswa maupun gabungan 1 kelas.',
  menuPath: 'Management Kokurikuler · Rekap & Rapor Kokurikuler',
  estimatedTime: '3 menit',
  instructions: [
    {
      title: 'Saring Berdasarkan Kegiatan, Kelas, dan Status',
      detail:
        'Pilih kegiatan kokurikuler atau kelas tertentu untuk memeriksa kesiapan rapor siswa pada semester aktif.',
    },
    {
      title: 'Cetak / Unduh Rapor Kokurikuler PDF',
      detail:
        'Klik Pratinjau atau PDF pada siswa tertentu, atau klik Unduh Rapor 1 Kelas (1 PDF) untuk menghasilkan satu berkas PDF bagi seluruh siswa pada kelas terpilih.',
    },
    {
      title: 'Ekspor Rekapitulasi Excel',
      detail:
        'Klik Ekspor Excel (.xlsx) untuk mengarsipkan rekapitulasi capaian dimensi BB/MB/BSH/SB seluruh peserta.',
    },
  ],
  tips: [
    'Ukuran kertas A4/F4 dan tanda tangan digital dari menu TTD & Cap Sekolah juga otomatis berlaku pada PDF rapor kokurikuler.',
  ],
  actionLabel: 'Buka Rekap Kokurikuler',
  targetTab: 'academic',
  targetSubTab: 'reports',
};

const STEP_KPI_REPORTS: UserGuideStep = {
  id: 'kpi_reports',
  category: 'rapor_kpi',
  categoryLabel: 'Rapor, TTD & KPI',
  title: 'Pantau Laporan KPI Terpisah (Ekskul & Kokurikuler)',
  summary:
    'Evaluasi ketercapaian target kinerja (KPI) sesuai role Anda secara terpisah antara bidang Ekstrakurikuler dan bidang Kokurikuler.',
  menuPath: 'Laporan KPI Ekskul · Laporan KPI Kokurikuler',
  estimatedTime: '3 menit',
  instructions: [
    {
      title: 'Buka Laporan KPI Ekstrakurikuler',
      detail:
        'Pilih menu Laporan KPI Ekskul untuk mengevaluasi KPI cakupan partisipasi, kehadiran latihan, ketuntasan input nilai, dan finalisasi rapor ekskul.',
    },
    {
      title: 'Buka Laporan KPI Kokurikuler Secara Terpisah',
      detail:
        'Pilih menu Laporan KPI Kokurikuler untuk meninjau KPI pelaksanaan kegiatan, ketuntasan penilaian dimensi, catatan proses, dan capaian BSH/SB.',
    },
    {
      title: 'Unduh Dokumen Evaluasi KPI (PDF / Excel / CSV)',
      detail:
        'Admin juga dapat memilih simulasi role tertentu di halaman KPI, lalu mengunduh laporan KPI resmi dalam format PDF, Excel, atau CSV.',
    },
  ],
  tips: [
    'Setiap indikator KPI dilengkapi status (Tercapai, Mendekati Target, Perlu Perhatian) beserta rekomendasi tindak lanjut langsung ke menu terkait.',
  ],
  actionLabel: 'Buka Laporan KPI Ekskul',
  targetTab: 'reports',
  targetReportsSubTab: 'kpi',
};

const STEP_RESET_DATA: UserGuideStep = {
  id: 'reset_trial_data',
  category: 'sistem',
  categoryLabel: 'Sistem',
  title: 'Reset Data Uji Coba (Khusus Super Admin)',
  summary:
    'Bersihkan data simulasi/uji coba secara aman sebelum implementasi resmi tahun ajaran baru dimulai.',
  menuPath: 'Sistem · Reset Data Uji Coba',
  estimatedTime: '2 menit',
  instructions: [
    {
      title: 'Pilih Cakupan Penghapusan Data Uji Coba',
      detail:
        'Tentukan apakah hanya menghapus data penilaian & presensi uji coba (mempertahankan master siswa & ekskul) atau membersihkan seluruh data uji coba sekaligus.',
    },
    {
      title: 'Konfirmasi Penghapusan Secara Sadar',
      detail:
        'Periksa ringkasan jumlah dokumen yang akan dihapus, ketik frasa konfirmasi yang diminta sistem, lalu jalankan proses reset.',
    },
  ],
  tips: [
    'Menu ini eksklusif hanya tersedia untuk role Super Admin. Identitas akun dan pengaturan dasar sekolah tetap dipertahankan agar Anda tidak perlu mengulang login.',
  ],
  actionLabel: 'Buka Reset Data Uji Coba',
  targetTab: 'reset_data',
};

const STEP_SUPERVISOR_OVERVIEW: UserGuideStep = {
  id: 'supervisor_overview',
  category: 'persiapan',
  categoryLabel: 'Persiapan Awal',
  title: 'Pantau Dashboard Eksekutif & Cakupan Mutu',
  summary:
    'Tinjau persentase finalisasi penilaian Ekstrakurikuler dan Kokurikuler secara menyeluruh pada semester aktif dalam mode baca-saja.',
  menuPath: 'Utama · Dashboard',
  estimatedTime: '2 menit',
  instructions: [
    {
      title: 'Gunakan Filter Klasifikasi Dashboard',
      detail:
        'Pilih Semua Manajemen, Management Ekstrakurikuler, atau Management Kokurikuler untuk memfokuskan metrik dan grafik yang ingin ditinjau.',
    },
    {
      title: 'Periksa Sebaran Predikat & Status Verifikasi',
      detail:
        'Amati grafik batang penyelesaian per unit/kegiatan dan diagram donat distribusi predikat untuk mendeteksi unit yang masih tertunda.',
    },
  ],
  tips: [
    'Role National Curriculum Manager memiliki akses pengawasan baca-saja (Read-Only) penuh ke seluruh data, rapor, dan KPI.',
  ],
  actionLabel: 'Buka Dashboard',
  targetTab: 'dashboard',
};

const STEP_PEMBINA_DASHBOARD: UserGuideStep = {
  id: 'pembina_dashboard',
  category: 'persiapan',
  categoryLabel: 'Persiapan Awal',
  title: 'Cek Dashboard & Daftar Ekskul Binaan Anda',
  summary:
    'Pastikan unit ekstrakurikuler yang Anda bina sudah terhubung dengan akun Anda sehingga siap digunakan untuk presensi dan penilaian.',
  menuPath: 'Utama · Dashboard & Daftar Ekskul',
  estimatedTime: '2 menit',
  instructions: [
    {
      title: 'Pantau Ringkasan Unit Binaan di Dashboard',
      detail:
        'Periksa kartu progres penilaian dan pengingat draf/menunggu review di Dashboard utama.',
    },
    {
      title: 'Verifikasi Jadwal & Indikator Unit Ekskul',
      detail:
        'Buka Daftar Ekskul untuk memastikan jadwal latihan, lokasi, dan indikator penilaian pada unit binaan Anda sudah sesuai.',
    },
  ],
  tips: [
    'Jika unit ekskul yang Anda ampu belum muncul di bawah binaan Anda, minta Admin atau Koordinator Ekskul menetapkan email Anda sebagai Pembina.',
  ],
  actionLabel: 'Buka Daftar Ekskul',
  targetTab: 'extracurriculars',
};

const STEP_WALI_KELAS_OVERVIEW: UserGuideStep = {
  id: 'wali_kelas_overview',
  category: 'persiapan',
  categoryLabel: 'Persiapan Awal',
  title: 'Periksa Siswa Kelas Binaan Anda',
  summary:
    'Pastikan daftar peserta didik pada kelas binaan Anda sudah lengkap dan benar sebelum memantau rapor maupun menilai kokurikuler.',
  menuPath: 'Utama · Data Peserta Didik',
  estimatedTime: '2 menit',
  instructions: [
    {
      title: 'Buka Direktori Siswa Kelas Binaan',
      detail:
        'Masuk ke menu Data Peserta Didik untuk melihat daftar siswa pada kelas yang menjadi tanggung jawab Anda.',
    },
    {
      title: 'Periksa Kelengkapan NIS & NISN',
      detail:
        'Pastikan ejaan nama lengkap, NIS, NISN, dan kelas siswa sudah akurat; laporkan ke Admin bila ada perbaikan data induk.',
    },
  ],
  tips: [
    'Wali Kelas akan melihat data siswa dan rekap laporan sesuai kelas binaan yang telah diatur oleh Admin.',
  ],
  actionLabel: 'Buka Data Peserta Didik',
  targetTab: 'students',
};

const STEP_SISWA_1: UserGuideStep = {
  id: 'siswa_portal_intro',
  category: 'persiapan',
  categoryLabel: 'Persiapan Awal',
  title: 'Masuk & Periksa Identitas Siswa di Portal',
  summary:
    'Setelah masuk dengan akun Google terdaftar, periksa nama lengkap, NIS, NISN, kelas, dan periode semester aktif Anda.',
  menuPath: 'Utama · Portal Siswa & Ortu',
  estimatedTime: '1 menit',
  instructions: [
    {
      title: 'Cek Kartu Identitas Siswa',
      detail:
        'Pastikan nama, NIS, NISN, dan kelas pada bagian atas Portal Siswa sesuai dengan data sekolah Anda.',
    },
    {
      title: 'Periksa Periode Semester Aktif',
      detail:
        'Nilai yang tampil pada portal mengikuti tahun ajaran dan semester yang sedang aktif.',
    },
  ],
  tips: [
    'Jika profil siswa belum tertaut dengan akun Anda, hubungi Admin atau Wali Kelas untuk menautkan akun Google ke data siswa.',
  ],
  actionLabel: 'Buka Portal Siswa',
  targetTab: 'student_portal',
};

const STEP_SISWA_2: UserGuideStep = {
  id: 'siswa_ekskul_view',
  category: 'ekskul',
  categoryLabel: 'Ekstrakurikuler',
  title: 'Lihat Nilai, Presensi & Predikat Ekstrakurikuler',
  summary:
    'Pantau seluruh unit ekstrakurikuler yang diikuti beserta rekap kehadiran, predikat capaian, dan deskripsi dari pembina.',
  menuPath: 'Portal Siswa & Ortu · Bagian Ekstrakurikuler',
  estimatedTime: '2 menit',
  instructions: [
    {
      title: 'Tinjau Daftar Ekstrakurikuler yang Diikuti',
      detail:
        'Periksa setiap cabang ekskul beserta status penilaian (Final / Draft) dan persentase kehadiran latihan.',
    },
    {
      title: 'Pahami Predikat & Keterangan Pembina',
      detail:
        'Baca predikat (Sangat Berkembang / Berkembang / Cukup Berkembang / Mulai Berkembang) serta uraian deskripsi capaian pada tiap kegiatan.',
    },
  ],
  tips: [
    'Nilai yang sudah berstatus Final adalah nilai resmi yang akan tercetak pada lembar Student Academic Report.',
  ],
  actionLabel: 'Lihat di Portal Siswa',
  targetTab: 'student_portal',
};

const STEP_SISWA_3: UserGuideStep = {
  id: 'siswa_kokurikuler_view',
  category: 'kokurikuler',
  categoryLabel: 'Kokurikuler',
  title: 'Tinjau Capaian Dimensi & Catatan Proses Kokurikuler',
  summary:
    'Pelajari perkembangan profil lulusan per dimensi/sub-elemen (BB, MB, BSH, SB) serta catatan proses dari fasilitator.',
  menuPath: 'Portal Siswa & Ortu · Bagian Kokurikuler',
  estimatedTime: '2 menit',
  instructions: [
    {
      title: 'Buka Daftar Projek Kokurikuler',
      detail:
        'Gulir ke bagian Rapor Kokurikuler pada Portal Siswa untuk melihat judul kegiatan, tema, dan fase yang diikuti.',
    },
    {
      title: 'Baca Matriks Dimensi & Catatan Proses',
      detail:
        'Periksa tanda capaian tiap sub-elemen (BB, MB, BSH, atau SB) dan baca catatan proses sebagai bahan refleksi belajar di rumah.',
    },
  ],
  tips: [
    'Skala BSH (Berkembang Sesuai Harapan) dan SB (Sangat Berkembang) menandakan target capaian fase telah terpenuhi atau terlampaui.',
  ],
  actionLabel: 'Lihat di Portal Siswa',
  targetTab: 'student_portal',
};

const STEP_SISWA_4: UserGuideStep = {
  id: 'siswa_download_rapor',
  category: 'rapor_kpi',
  categoryLabel: 'Rapor, TTD & KPI',
  title: 'Unduh atau Cetak Rapor Resmi (PDF)',
  summary:
    'Unduh file PDF rapor ekstrakurikuler maupun kokurikuler resmi lengkap dengan tanda tangan & stempel sekolah (jika mode digital aktif).',
  menuPath: 'Portal Siswa & Ortu · Tombol Unduh Rapor',
  estimatedTime: '1 menit',
  instructions: [
    {
      title: 'Pilih Tombol Unduh Rapor Ekstrakurikuler / Kokurikuler',
      detail:
        'Gunakan tombol Unduh PDF Rapor pada kartu yang tersedia di Portal Siswa untuk menyimpan dokumen resmi ke perangkat Anda.',
    },
    {
      title: 'Simpan atau Cetak Langsung',
      detail:
        'Buka file PDF hasil unduhan untuk dicetak pada kertas A4/F4 atau disimpan sebagai arsip digital orang tua.',
    },
  ],
  tips: [
    'Bila rapor belum bisa dicetak penuh, kemungkinan pembina atau wali kelas masih berstatus Draft dan belum melakukan Finalisasi.',
  ],
  actionLabel: 'Buka Portal Siswa',
  targetTab: 'student_portal',
};

export const ROLE_GUIDE_PROFILES: Record<UserRole, RoleGuideProfile> = {
  super_admin: {
    role: 'super_admin',
    title: 'Panduan Lengkap Super Admin',
    subtitle:
      'Alur menyeluruh dari persiapan sistem, manajemen data sekolah, penilaian Ekstrakurikuler & Kokurikuler, konfigurasi TTD/Cap digital, laporan KPI, hingga reset data uji coba.',
    steps: [
      STEP_SCHOOL_SETTINGS,
      STEP_STUDENTS_MASTER,
      STEP_EKSKUL_UNITS,
      STEP_EKSKUL_ATTENDANCE,
      STEP_EKSKUL_GRADING,
      STEP_KOKURIKULER_PROJECTS,
      STEP_KOKURIKULER_GRADING,
      STEP_SIGNATURE_STAMP,
      STEP_EKSKUL_REPORTS,
      STEP_KOKURIKULER_REPORTS,
      STEP_KPI_REPORTS,
      STEP_RESET_DATA,
    ],
  },
  admin: {
    role: 'admin',
    title: 'Panduan Operasional Admin Sekolah',
    subtitle:
      'Langkah sistematis menyiapkan tahun ajaran, hak akses staf, master siswa, unit ekskul & projek kokurikuler, pengaturan TTD & cap, serta cetak rapor kelas.',
    steps: [
      STEP_SCHOOL_SETTINGS,
      STEP_STUDENTS_MASTER,
      STEP_EKSKUL_UNITS,
      STEP_EKSKUL_ATTENDANCE,
      STEP_EKSKUL_GRADING,
      STEP_KOKURIKULER_PROJECTS,
      STEP_KOKURIKULER_GRADING,
      STEP_SIGNATURE_STAMP,
      STEP_EKSKUL_REPORTS,
      STEP_KOKURIKULER_REPORTS,
      STEP_KPI_REPORTS,
    ],
  },
  extracurricular_division: {
    role: 'extracurricular_division',
    title: 'Panduan Koordinator Ekstrakurikuler',
    subtitle:
      'Alur koordinasi seluruh unit ekskul, pemetaan pembina, pengawasan presensi & nilai, pengaturan TTD/Cap sekolah, serta pelaporan KPI koordinator.',
    steps: [
      STEP_STUDENTS_MASTER,
      STEP_EKSKUL_UNITS,
      STEP_EKSKUL_ATTENDANCE,
      STEP_EKSKUL_GRADING,
      STEP_KOKURIKULER_PROJECTS,
      STEP_KOKURIKULER_GRADING,
      STEP_SIGNATURE_STAMP,
      STEP_EKSKUL_REPORTS,
      STEP_KOKURIKULER_REPORTS,
      STEP_KPI_REPORTS,
    ],
  },
  national_curriculum_manager: {
    role: 'national_curriculum_manager',
    title: 'Panduan Supervisor Kurikulum (Read-Only)',
    subtitle:
      'Alur penjaminan mutu untuk memantau progres penilaian, meninjau rekap serta rapor Ekstrakurikuler dan Kokurikuler, dan mengevaluasi KPI sekolah.',
    steps: [
      STEP_SUPERVISOR_OVERVIEW,
      STEP_EKSKUL_REPORTS,
      STEP_KOKURIKULER_REPORTS,
      STEP_KPI_REPORTS,
    ],
  },
  pembina: {
    role: 'pembina',
    title: 'Panduan Guru / Pembina Ekstrakurikuler',
    subtitle:
      'Panduan praktis pembina mulai dari mengecek unit binaan, mencatat presensi latihan, menginput nilai (indikator atau predikat langsung), finalisasi, hingga mencetak rapor.',
    steps: [
      STEP_PEMBINA_DASHBOARD,
      STEP_EKSKUL_ATTENDANCE,
      STEP_EKSKUL_GRADING,
      STEP_EKSKUL_REPORTS,
      STEP_KOKURIKULER_GRADING,
      STEP_KPI_REPORTS,
    ],
  },
  wali_kelas: {
    role: 'wali_kelas',
    title: 'Panduan Wali Kelas',
    subtitle:
      'Alur kerja Wali Kelas untuk mengecek siswa kelas binaan, menyusun & menilai projek kokurikuler e-Rapor, memantau rekap rapor kelas, serta melihat KPI kelas.',
    steps: [
      STEP_WALI_KELAS_OVERVIEW,
      STEP_KOKURIKULER_PROJECTS,
      STEP_KOKURIKULER_GRADING,
      STEP_KOKURIKULER_REPORTS,
      STEP_EKSKUL_REPORTS,
      STEP_KPI_REPORTS,
    ],
  },
  siswa: {
    role: 'siswa',
    title: 'Panduan Portal Siswa & Orang Tua',
    subtitle:
      'Langkah mudah memeriksa identitas akun, membaca nilai ekstrakurikuler, meninjau capaian dimensi kokurikuler, serta mengunduh rapor PDF resmi.',
    steps: [STEP_SISWA_1, STEP_SISWA_2, STEP_SISWA_3, STEP_SISWA_4],
  },
};
