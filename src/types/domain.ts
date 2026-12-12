export type UserRole =
  | 'super_admin'
  | 'admin'
  | 'extracurricular_division'
  | 'national_curriculum_manager'
  | 'pembina'
  | 'wali_kelas'
  | 'siswa';

export type CurriculumType = 'Kurikulum Merdeka' | 'Kurikulum 2013';

export type SubjectCategory = 'Umum' | 'Peminatan' | 'Muatan Lokal' | 'Projek P5';

export type EkskulCategory =
  | 'Wajib'
  | 'Olahraga'
  | 'Seni & Budaya'
  | 'Sains & Teknologi'
  | 'Keagamaan'
  | 'Kepemimpinan';

export type GradePredicate = 'A' | 'B' | 'C' | 'D' | '-';

export type AssessmentStatus = 'Draft' | 'Final';

export type AttendanceStatus = 'Hadir' | 'Izin' | 'Sakit' | 'Alpha';

export type StudentGender = 'L' | 'P';

export type StudentStatus = 'Aktif' | 'Nonaktif';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  isApprovedStaff: boolean;
  assignedClass: string;
  studentId: string;
  nip: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SchoolSetting {
  id: string;
  schoolName: string;
  npsn: string;
  principalName: string;
  principalNbm?: string;
  coordinatorName?: string;
  coordinatorNbm?: string;
  curriculumManagerName?: string;
  curriculumManagerNbm?: string;
  address?: string;
  phone?: string;
  email?: string;
  website?: string;
  seeded: boolean;
  updatedByUid: string;
  updatedAt?: unknown;
}

export interface AcademicPeriod {
  id: string;
  name: string;
  year: string;
  semester: 'Ganjil' | 'Genap';
  isActive: boolean;
  attendanceWeight: number;
  practiceWeight: number;
  attitudeWeight: number;
  createdByUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SchoolClass {
  id: string;
  name: string;
  gradeLevel: string;
  homeroomTeacherName: string;
  curriculum: CurriculumType;
  createdByUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Subject {
  id: string;
  code: string;
  name: string;
  category: SubjectCategory;
  createdByUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TeacherAssignment {
  id: string;
  teacherUid: string;
  teacherEmail: string;
  teacherName: string;
  subjectId: string;
  subjectName: string;
  classId: string;
  className: string;
  periodId: string;
  createdByUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Student {
  id: string;
  nis: string;
  nisn?: string;
  fullName: string;
  className: string;
  gender: StudentGender;
  status: StudentStatus;
  createdByUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Extracurricular {
  id: string;
  name: string;
  category: EkskulCategory;
  schedule: string;
  location: string;
  pembinaUid: string;
  pembinaName: string;
  pembinaEmail: string;
  description: string;
  indicators?: string[];
  isActive: boolean;
  createdByUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface EnrollmentAssessment {
  id: string;
  ekskulId: string;
  ekskulName: string;
  studentId: string;
  studentNis: string;
  studentName: string;
  studentClass: string;
  periodId: string;
  periodName: string;
  pembinaUid: string;
  attendanceCount: number;
  sickCount: number;
  permissionCount: number;
  alphaCount: number;
  totalMeetings: number;
  scoreAttendance: number;
  scorePractice: number;
  scoreAttitude: number;
  indicatorScores?: Record<string, number>;
  finalScore: number;
  predicate: GradePredicate;
  description: string;
  status: AssessmentStatus;
  createdByUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AttendanceSession {
  id: string;
  ekskulId: string;
  periodId: string;
  sessionDate: string;
  topic: string;
  presentCount: number;
  totalCount: number;
  createdByUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AttendanceEntry {
  id: string;
  sessionId: string;
  ekskulId: string;
  studentId: string;
  studentName: string;
  studentClass: string;
  status: AttendanceStatus;
  note: string;
  updatedByUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type KokurikulerScale = 'BB' | 'MB' | 'BSH' | 'SB' | '-';

export type KokurikulerPhase = 'Fase A' | 'Fase B' | 'Fase C';

export interface KokurikulerActivityItem {
  name: string;
  finalGoal: string;
}

export interface KokurikulerProject {
  id: string;
  title: string;
  theme: string;
  phase: KokurikulerPhase;
  targetClasses: string[];
  periodId: string;
  periodName: string;
  facilitatorUid: string;
  facilitatorName: string;
  facilitatorEmail: string;
  description: string;
  activities?: KokurikulerActivityItem[];
  dimensions: string[];
  isActive: boolean;
  createdByUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface KokurikulerAssessment {
  id: string;
  projectId: string;
  projectTitle: string;
  projectTheme: string;
  phase: KokurikulerPhase;
  studentId: string;
  studentNis: string;
  studentName: string;
  studentClass: string;
  periodId: string;
  periodName: string;
  facilitatorUid: string;
  dimensionScores: Record<string, KokurikulerScale>;
  overallPredicate: KokurikulerScale;
  processNote: string;
  status: AssessmentStatus;
  createdByUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type KokurikulerSubTab = 'projects' | 'grading' | 'reports' | 'kpi';

export type ReportsSubTab = 'recap' | 'kpi';

export type SignatureMode = 'manual' | 'digital';

export type ReportPaperSize = 'A4' | 'F4';

export interface SignatureImageAssetConfig {
  sourceDataUrl: string;
  removeWhiteSensitivity: number;
  autoCrop: boolean;
  scale: number;
  offsetX: number;
  offsetY: number;
  opacity: number;
}

export interface SignatureStampSetting {
  id: string;
  mode: SignatureMode;
  paperSize: ReportPaperSize;
  principalSignature: SignatureImageAssetConfig;
  curriculumManagerSignature: SignatureImageAssetConfig;
  schoolStamp: SignatureImageAssetConfig;
  updatedByUid: string;
  updatedAt?: unknown;
}

export type ActiveTab =
  | 'dashboard'
  | 'academic'
  | 'extracurriculars'
  | 'students'
  | 'attendance'
  | 'grading'
  | 'reports'
  | 'signature_stamp'
  | 'student_portal'
  | 'settings'
  | 'reset_data'
  | 'user_guide';

export interface RolePreviewConfig {
  mode: 'role' | 'user';
  role: UserRole;
  targetUser?: UserProfile;
  previewStudentId?: string;
}

