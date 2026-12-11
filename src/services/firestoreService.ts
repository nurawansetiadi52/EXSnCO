import { User } from 'firebase/auth';
import {
  collection,
  collectionGroup,
  deleteDoc,
  doc,
  DocumentData,
  getDoc,
  getDocs,
  limit,
  query,
  Query,
  QueryDocumentSnapshot,
  QuerySnapshot,
  serverTimestamp,
  setDoc,
  startAfter,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  EXTRACURRICULAR_INDICATOR_PRESETS,
  resolveExtracurricularIndicators,
  sanitizeIndicators,
} from '../constants/indicators';
import {
  formatCatalogTargetEntry,
  KOKURIKULER_DIMENSION_CATALOG,
  KOKURIKULER_PROJECT_PRESETS,
} from '../constants/kokurikuler';
import { DEFAULT_SCHOOL_IDENTITY } from '../constants/school';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  AcademicPeriod,
  AttendanceEntry,
  AttendanceSession,
  AttendanceStatus,
  EnrollmentAssessment,
  Extracurricular,
  GradePredicate,
  KokurikulerAssessment,
  KokurikulerPhase,
  KokurikulerProject,
  KokurikulerScale,
  SchoolClass,
  SchoolSetting,
  SignatureStampSetting,
  Student,
  Subject,
  TeacherAssignment,
  UserProfile,
  UserRole,
} from '../types/domain';
import {
  calculateFinalScore,
  calculateIndicatorAverage,
  DEFAULT_PERIOD,
  generateNarrativeDescription,
  getPredicateFromScore,
  sanitizeIdSegment,
  sanitizeIndicatorScores,
  sanitizeText,
} from '../utils/grading';
import {
  DEFAULT_MANAGER_SIGNATURE_ASSET,
  DEFAULT_PRINCIPAL_SIGNATURE_ASSET,
  DEFAULT_SCHOOL_STAMP_ASSET,
  normalizeReportPaperSize,
  normalizeSignatureMode,
  sanitizeImageAssetConfig,
} from '../utils/signatureImage';
import {
  classMatchesPhase,
  computeKokurikulerSummaryPredicate,
  generateKokurikulerProcessNote,
  sanitizeKokurikulerScores,
} from '../utils/kokurikuler';

const BOOTSTRAP_ADMIN_EMAIL = 'nurawansetiadi52@admin.sd.belajar.id';

export async function syncUserProfile(firebaseUser: User): Promise<UserProfile> {
  const uid = firebaseUser.uid;
  const email = (firebaseUser.email || '').trim();
  const displayName = sanitizeText(firebaseUser.displayName || email.split('@')[0] || 'Pengguna', 120);
  const isBootstrappedSuperAdmin =
    email.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL && firebaseUser.emailVerified;

  if (isBootstrappedSuperAdmin) {
    const adminRef = doc(db, 'admins', uid);
    try {
      const adminSnap = await getDoc(adminRef);
      if (!adminSnap.exists()) {
        await setDoc(adminRef, {
          uid,
          email,
          grantedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `admins/${uid}`);
    }
  }

  const userRef = doc(db, 'users', uid);
  try {
    const userSnap = await getDoc(userRef);
    if (userSnap.exists()) {
      const raw = userSnap.data() as Partial<UserProfile>;
      const normalized: UserProfile = {
        uid: raw.uid || uid,
        email: raw.email || email,
        displayName: raw.displayName || displayName,
        role: raw.role || (isBootstrappedSuperAdmin ? 'super_admin' : 'pembina'),
        isApprovedStaff: Boolean(raw.isApprovedStaff),
        assignedClass: raw.assignedClass || '',
        studentId: raw.studentId || '',
        nip: raw.nip || '',
        createdAt: raw.createdAt,
        updatedAt: raw.updatedAt,
      };
      if (
        isBootstrappedSuperAdmin &&
        (normalized.role !== 'super_admin' || !normalized.isApprovedStaff)
      ) {
        await updateDoc(userRef, {
          ...normalized,
          role: 'super_admin',
          isApprovedStaff: true,
          updatedAt: serverTimestamp(),
        });
        return { ...normalized, role: 'super_admin', isApprovedStaff: true };
      }
      return normalized;
    }

    const newProfile: UserProfile = {
      uid,
      email: sanitizeText(email, 150),
      displayName,
      role: isBootstrappedSuperAdmin ? 'super_admin' : 'pembina',
      isApprovedStaff: isBootstrappedSuperAdmin,
      assignedClass: '',
      studentId: '',
      nip: '',
    };

    await setDoc(userRef, {
      ...newProfile,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return newProfile;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}`);
  }
}

export async function fetchSchoolSetting(): Promise<SchoolSetting | null> {
  const path = 'settings/school_profile';
  try {
    const snap = await getDoc(doc(db, 'settings', 'school_profile'));
    if (!snap.exists()) return null;
    const raw = snap.data() as Partial<SchoolSetting>;
    const isLegacyPlaceholder = !raw.address && raw.schoolName === 'SMA Negeri 1 Nusantara';
    return {
      id: snap.id,
      schoolName: isLegacyPlaceholder
        ? DEFAULT_SCHOOL_IDENTITY.schoolName
        : raw.schoolName || DEFAULT_SCHOOL_IDENTITY.schoolName,
      npsn: raw.npsn || DEFAULT_SCHOOL_IDENTITY.npsn,
      principalName: raw.principalName || DEFAULT_SCHOOL_IDENTITY.principalName,
      principalNbm: raw.principalNbm || DEFAULT_SCHOOL_IDENTITY.principalNbm,
      coordinatorName: raw.coordinatorName || '',
      coordinatorNbm: raw.coordinatorNbm || '',
      curriculumManagerName: raw.curriculumManagerName || '',
      curriculumManagerNbm: raw.curriculumManagerNbm || '',
      address: raw.address || DEFAULT_SCHOOL_IDENTITY.address,
      phone: raw.phone || DEFAULT_SCHOOL_IDENTITY.phone,
      email: raw.email || DEFAULT_SCHOOL_IDENTITY.email,
      website: raw.website || DEFAULT_SCHOOL_IDENTITY.website,
      seeded: Boolean(raw.seeded),
      updatedByUid: raw.updatedByUid || '',
      updatedAt: raw.updatedAt,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveSchoolSetting(
  uid: string,
  payload: Pick<
    SchoolSetting,
    | 'schoolName'
    | 'npsn'
    | 'principalName'
    | 'principalNbm'
    | 'coordinatorName'
    | 'coordinatorNbm'
    | 'curriculumManagerName'
    | 'curriculumManagerNbm'
    | 'address'
    | 'phone'
    | 'email'
    | 'website'
    | 'seeded'
  >
): Promise<void> {
  const path = 'settings/school_profile';
  try {
    await setDoc(doc(db, 'settings', 'school_profile'), {
      schoolName: sanitizeText(payload.schoolName, 150),
      npsn: sanitizeText(payload.npsn, 30),
      principalName: sanitizeText(payload.principalName, 120),
      principalNbm: sanitizeText(payload.principalNbm || '', 40),
      coordinatorName: sanitizeText(payload.coordinatorName || '', 120),
      coordinatorNbm: sanitizeText(payload.coordinatorNbm || '', 40),
      curriculumManagerName: sanitizeText(payload.curriculumManagerName || '', 120),
      curriculumManagerNbm: sanitizeText(payload.curriculumManagerNbm || '', 40),
      address: sanitizeText(payload.address || '', 300),
      phone: sanitizeText(payload.phone || '', 40),
      email: sanitizeText(payload.email || '', 120),
      website: sanitizeText(payload.website || '', 120),
      seeded: payload.seeded,
      updatedByUid: uid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchSignatureStampSetting(): Promise<SignatureStampSetting | null> {
  const path = 'settings/signature_stamp';
  try {
    const snap = await getDoc(doc(db, 'settings', 'signature_stamp'));
    if (!snap.exists()) return null;
    const raw = snap.data() as Partial<SignatureStampSetting>;
    return {
      id: snap.id,
      mode: normalizeSignatureMode(raw.mode),
      paperSize: normalizeReportPaperSize(raw.paperSize),
      principalSignature: sanitizeImageAssetConfig(
        raw.principalSignature,
        DEFAULT_PRINCIPAL_SIGNATURE_ASSET
      ),
      curriculumManagerSignature: sanitizeImageAssetConfig(
        raw.curriculumManagerSignature,
        DEFAULT_MANAGER_SIGNATURE_ASSET
      ),
      schoolStamp: sanitizeImageAssetConfig(raw.schoolStamp, DEFAULT_SCHOOL_STAMP_ASSET),
      updatedByUid: typeof raw.updatedByUid === 'string' ? raw.updatedByUid : '',
      updatedAt: raw.updatedAt,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveSignatureStampSetting(
  uid: string,
  payload: Pick<
    SignatureStampSetting,
    'mode' | 'paperSize' | 'principalSignature' | 'curriculumManagerSignature' | 'schoolStamp'
  >
): Promise<void> {
  const path = 'settings/signature_stamp';
  try {
    await setDoc(doc(db, 'settings', 'signature_stamp'), {
      mode: normalizeSignatureMode(payload.mode),
      paperSize: normalizeReportPaperSize(payload.paperSize),
      principalSignature: sanitizeImageAssetConfig(
        payload.principalSignature,
        DEFAULT_PRINCIPAL_SIGNATURE_ASSET
      ),
      curriculumManagerSignature: sanitizeImageAssetConfig(
        payload.curriculumManagerSignature,
        DEFAULT_MANAGER_SIGNATURE_ASSET
      ),
      schoolStamp: sanitizeImageAssetConfig(payload.schoolStamp, DEFAULT_SCHOOL_STAMP_ASSET),
      updatedByUid: uid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchAcademicPeriods(canViewAll: boolean): Promise<AcademicPeriod[]> {
  const path = 'academicPeriods';
  try {
    const q = canViewAll
      ? query(collection(db, path), limit(30))
      : query(collection(db, path), where('isActive', '==', true), limit(10));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<AcademicPeriod, 'id'>),
    }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveAcademicPeriod(
  uid: string,
  period: Omit<AcademicPeriod, 'id' | 'createdByUid' | 'createdAt' | 'updatedAt'>,
  existingId?: string
): Promise<string> {
  const id = existingId || sanitizeIdSegment(`${period.year}_${period.semester}`);
  const path = `academicPeriods/${id}`;
  try {
    const ref = doc(db, 'academicPeriods', id);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        name: sanitizeText(period.name, 80),
        year: sanitizeText(period.year, 20),
        semester: period.semester,
        isActive: period.isActive,
        attendanceWeight: period.attendanceWeight,
        practiceWeight: period.practiceWeight,
        attitudeWeight: period.attitudeWeight,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        name: sanitizeText(period.name, 80),
        year: sanitizeText(period.year, 20),
        semester: period.semester,
        isActive: period.isActive,
        attendanceWeight: period.attendanceWeight,
        practiceWeight: period.practiceWeight,
        attitudeWeight: period.attitudeWeight,
        createdByUid: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function activateAcademicPeriod(periodId: string, allPeriods: AcademicPeriod[]): Promise<void> {
  try {
    const batch = writeBatch(db);
    for (const p of allPeriods) {
      batch.update(doc(db, 'academicPeriods', p.id), {
        isActive: p.id === periodId,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `academicPeriods/${periodId}`);
  }
}

// --- Classes CRUD ---
export async function fetchClasses(
  uid: string,
  isAdmin: boolean,
  isApprovedStaff: boolean
): Promise<SchoolClass[]> {
  const path = 'classes';
  try {
    const q =
      isAdmin || isApprovedStaff
        ? query(collection(db, path), limit(300))
        : query(collection(db, path), where('createdByUid', '==', uid), limit(300));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<SchoolClass, 'id'>) }))
      .sort((a, b) => a.name.localeCompare(b.name, 'id'));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveClass(
  uid: string,
  payload: Omit<SchoolClass, 'id' | 'createdByUid' | 'createdAt' | 'updatedAt'>,
  existingId?: string
): Promise<string> {
  const id = existingId || sanitizeIdSegment(`cls_${payload.name}_${Date.now().toString(36)}`);
  const path = `classes/${id}`;
  try {
    const ref = doc(db, 'classes', id);
    if (existingId) {
      await updateDoc(ref, {
        name: sanitizeText(payload.name, 30),
        gradeLevel: sanitizeText(payload.gradeLevel, 20),
        homeroomTeacherName: sanitizeText(payload.homeroomTeacherName, 120),
        curriculum: payload.curriculum,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        name: sanitizeText(payload.name, 30),
        gradeLevel: sanitizeText(payload.gradeLevel, 20),
        homeroomTeacherName: sanitizeText(payload.homeroomTeacherName, 120),
        curriculum: payload.curriculum,
        createdByUid: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function removeClass(classId: string): Promise<void> {
  const path = `classes/${classId}`;
  try {
    await deleteDoc(doc(db, 'classes', classId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- Subjects CRUD ---
export async function fetchSubjects(
  uid: string,
  isAdmin: boolean,
  isApprovedStaff: boolean
): Promise<Subject[]> {
  const path = 'subjects';
  try {
    const q =
      isAdmin || isApprovedStaff
        ? query(collection(db, path), limit(300))
        : query(collection(db, path), where('createdByUid', '==', uid), limit(300));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<Subject, 'id'>) }))
      .sort((a, b) => a.name.localeCompare(b.name, 'id'));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveSubject(
  uid: string,
  payload: Omit<Subject, 'id' | 'createdByUid' | 'createdAt' | 'updatedAt'>,
  existingId?: string
): Promise<string> {
  const id = existingId || sanitizeIdSegment(`sub_${payload.code}_${Date.now().toString(36)}`);
  const path = `subjects/${id}`;
  try {
    const ref = doc(db, 'subjects', id);
    if (existingId) {
      await updateDoc(ref, {
        code: sanitizeText(payload.code, 20),
        name: sanitizeText(payload.name, 100),
        category: payload.category,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        code: sanitizeText(payload.code, 20),
        name: sanitizeText(payload.name, 100),
        category: payload.category,
        createdByUid: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function removeSubject(subjectId: string): Promise<void> {
  const path = `subjects/${subjectId}`;
  try {
    await deleteDoc(doc(db, 'subjects', subjectId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- Teacher Assignments (Many-to-Many: Guru <-> Mapel <-> Kelas) ---
export async function fetchTeacherAssignments(
  uid: string,
  email: string,
  canViewAll: boolean
): Promise<TeacherAssignment[]> {
  const path = 'teacherAssignments';
  try {
    if (canViewAll) {
      const snap = await getDocs(query(collection(db, path), limit(300)));
      return snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<TeacherAssignment, 'id'>) }))
        .sort((a, b) => a.teacherName.localeCompare(b.teacherName, 'id'));
    }

    const map = new Map<string, TeacherAssignment>();
    const byUidSnap = await getDocs(
      query(collection(db, path), where('teacherUid', '==', uid), limit(150))
    );
    byUidSnap.docs.forEach((d) => {
      map.set(d.id, { id: d.id, ...(d.data() as Omit<TeacherAssignment, 'id'>) });
    });

    if (email) {
      const byEmailSnap = await getDocs(
        query(collection(db, path), where('teacherEmail', '==', email), limit(150))
      );
      byEmailSnap.docs.forEach((d) => {
        if (!map.has(d.id)) {
          map.set(d.id, { id: d.id, ...(d.data() as Omit<TeacherAssignment, 'id'>) });
        }
      });
    }

    return Array.from(map.values()).sort((a, b) => a.className.localeCompare(b.className, 'id'));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveTeacherAssignmentBatch(
  adminUid: string,
  input: {
    teacherUid: string;
    teacherEmail: string;
    teacherName: string;
    subjects: Subject[];
    classes: SchoolClass[];
    periodId: string;
  }
): Promise<number> {
  const path = 'teacherAssignments';
  try {
    const batch = writeBatch(db);
    let count = 0;
    const teacherKey = sanitizeIdSegment(input.teacherUid || input.teacherEmail || input.teacherName);

    for (const sub of input.subjects) {
      for (const cls of input.classes) {
        const id = sanitizeIdSegment(`asg_${teacherKey}_${sub.id}_${cls.id}_${input.periodId}`);
        batch.set(doc(db, 'teacherAssignments', id), {
          teacherUid: sanitizeText(input.teacherUid, 128),
          teacherEmail: sanitizeText(input.teacherEmail, 150),
          teacherName: sanitizeText(input.teacherName, 120),
          subjectId: sub.id,
          subjectName: sanitizeText(sub.name, 100),
          classId: cls.id,
          className: sanitizeText(cls.name, 30),
          periodId: sanitizeText(input.periodId, 80),
          createdByUid: adminUid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        count += 1;
      }
    }
    if (count > 0) {
      await batch.commit();
    }
    return count;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function removeTeacherAssignment(assignmentId: string): Promise<void> {
  const path = `teacherAssignments/${assignmentId}`;
  try {
    await deleteDoc(doc(db, 'teacherAssignments', assignmentId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- Students ---
export async function fetchStudents(
  uid: string,
  isAdmin: boolean,
  isApprovedStaff: boolean
): Promise<Student[]> {
  const path = 'students';
  try {
    const q =
      isAdmin || isApprovedStaff
        ? query(collection(db, path), limit(2500))
        : query(collection(db, path), where('createdByUid', '==', uid), limit(2500));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const raw = d.data() as Omit<Student, 'id'>;
        return {
          id: d.id,
          ...raw,
          nisn: raw.nisn || '',
        };
      })
      .sort((a, b) => a.fullName.localeCompare(b.fullName, 'id'));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchStudentById(studentId: string): Promise<Student | null> {
  if (!studentId) return null;
  const path = `students/${studentId}`;
  try {
    const snap = await getDoc(doc(db, 'students', studentId));
    if (!snap.exists()) return null;
    const raw = snap.data() as Omit<Student, 'id'>;
    return { id: snap.id, ...raw, nisn: raw.nisn || '' };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveStudent(
  uid: string,
  payload: Omit<Student, 'id' | 'createdByUid' | 'createdAt' | 'updatedAt'>,
  existingId?: string
): Promise<string> {
  const cleanNis = sanitizeText(payload.nis, 30).replace(/[^a-zA-Z0-9._-]/g, '');
  const cleanNisn = sanitizeText(payload.nisn || '', 20).replace(/[^a-zA-Z0-9._-]/g, '');
  const id = existingId || sanitizeIdSegment(`std_${cleanNis}_${Date.now().toString(36)}`);
  const path = `students/${id}`;
  const cleanName = sanitizeText(
    payload.fullName.replace(/[\u200B-\u200D\uFEFF]/g, '').replace(/\s+/g, ' '),
    120
  );
  const cleanClass = sanitizeText(
    payload.className.replace(/[\u200B-\u200D\uFEFF]/g, '').replace(/\s+/g, ' '),
    30
  );
  try {
    const ref = doc(db, 'students', id);
    if (existingId) {
      await updateDoc(ref, {
        nis: cleanNis,
        nisn: cleanNisn,
        fullName: cleanName,
        className: cleanClass,
        gender: payload.gender,
        status: payload.status,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        nis: cleanNis,
        nisn: cleanNisn,
        fullName: cleanName,
        className: cleanClass,
        gender: payload.gender,
        status: payload.status,
        createdByUid: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function importStudentsBatch(
  uid: string,
  rows: Array<Omit<Student, 'id' | 'createdByUid' | 'createdAt' | 'updatedAt'>>
): Promise<number> {
  const path = 'students';
  try {
    const validRows = rows
      .map((row) => {
        const rawNis = sanitizeText(row.nis, 30)
          .replace(/\s+/g, '')
          .replace(/[^a-zA-Z0-9._-]/g, '-')
          .replace(/^-+|-+$/g, '');
        const rawNisn = sanitizeText(row.nisn || '', 20)
          .replace(/\s+/g, '')
          .replace(/[^a-zA-Z0-9._-]/g, '')
          .replace(/^-+|-+$/g, '');
        return {
          nis: rawNis || rawNisn,
          nisn: rawNisn,
          fullName: sanitizeText(
            row.fullName.replace(/[\u200B-\u200D\uFEFF]/g, '').replace(/\s+/g, ' '),
            120
          ),
          className: sanitizeText(
            row.className.replace(/[\u200B-\u200D\uFEFF]/g, '').replace(/\s+/g, ' '),
            30
          ),
          gender: (row.gender === 'P' ? 'P' : 'L') as 'L' | 'P',
          status: (row.status === 'Nonaktif' ? 'Nonaktif' : 'Aktif') as 'Aktif' | 'Nonaktif',
        };
      })
      .filter((r) => Boolean(r.nis && r.fullName && r.className));

    let count = 0;
    const chunkSize = 250;
    const stamp = Date.now().toString(36);

    for (let start = 0; start < validRows.length; start += chunkSize) {
      const chunk = validRows.slice(start, start + chunkSize);
      const batch = writeBatch(db);
      for (const row of chunk) {
        const id = sanitizeIdSegment(`std_${row.nis}_${count}_${stamp}`);
        batch.set(doc(db, 'students', id), {
          nis: row.nis,
          nisn: row.nisn,
          fullName: row.fullName,
          className: row.className,
          gender: row.gender,
          status: row.status,
          createdByUid: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        count += 1;
      }
      await batch.commit();
    }

    return count;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function removeStudent(studentId: string): Promise<void> {
  const path = `students/${studentId}`;
  try {
    await deleteDoc(doc(db, 'students', studentId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function removeStudentsBatch(studentIds: string[]): Promise<number> {
  const uniqueIds = Array.from(new Set(studentIds.filter(Boolean)));
  if (uniqueIds.length === 0) return 0;
  const path = 'students';
  try {
    const chunkSize = 250;
    let deleted = 0;
    for (let start = 0; start < uniqueIds.length; start += chunkSize) {
      const chunk = uniqueIds.slice(start, start + chunkSize);
      const batch = writeBatch(db);
      for (const id of chunk) {
        batch.delete(doc(db, 'students', id));
        deleted += 1;
      }
      await batch.commit();
    }
    return deleted;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- Extracurriculars ---
export async function fetchExtracurriculars(
  uid: string,
  email: string,
  role: UserRole,
  isApprovedStaff: boolean
): Promise<Extracurricular[]> {
  const path = 'extracurriculars';
  try {
    const mapEkskul = (id: string, raw: Omit<Extracurricular, 'id'>): Extracurricular => ({
      id,
      ...raw,
      indicators: resolveExtracurricularIndicators(raw.name || '', raw.indicators),
    });

    if (role === 'super_admin' || role === 'admin' || isApprovedStaff) {
      const snap = await getDocs(query(collection(db, path), limit(100)));
      return snap.docs
        .map((d) => mapEkskul(d.id, d.data() as Omit<Extracurricular, 'id'>))
        .sort((a, b) => a.name.localeCompare(b.name, 'id'));
    }

    if (role === 'siswa') {
      const snap = await getDocs(
        query(collection(db, path), where('isActive', '==', true), limit(100))
      );
      return snap.docs
        .map((d) => mapEkskul(d.id, d.data() as Omit<Extracurricular, 'id'>))
        .sort((a, b) => a.name.localeCompare(b.name, 'id'));
    }

    const byUidSnap = await getDocs(
      query(collection(db, path), where('pembinaUid', '==', uid), limit(100))
    );
    const map = new Map<string, Extracurricular>();
    byUidSnap.docs.forEach((d) => {
      map.set(d.id, mapEkskul(d.id, d.data() as Omit<Extracurricular, 'id'>));
    });

    if (email) {
      const byEmailSnap = await getDocs(
        query(collection(db, path), where('pembinaEmail', '==', email), limit(100))
      );
      byEmailSnap.docs.forEach((d) => {
        if (!map.has(d.id)) {
          map.set(d.id, mapEkskul(d.id, d.data() as Omit<Extracurricular, 'id'>));
        }
      });
    }

    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name, 'id'));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveExtracurricular(
  uid: string,
  isAdmin: boolean,
  payload: Omit<Extracurricular, 'id' | 'createdByUid' | 'createdAt' | 'updatedAt'>,
  existingId?: string
): Promise<string> {
  const id = existingId || sanitizeIdSegment(`ekskul_${payload.name}_${Date.now().toString(36)}`);
  const path = `extracurriculars/${id}`;
  const cleanIndicators = sanitizeIndicators(
    payload.indicators && payload.indicators.length > 0
      ? payload.indicators
      : resolveExtracurricularIndicators(payload.name)
  );
  try {
    const ref = doc(db, 'extracurriculars', id);
    if (existingId) {
      if (isAdmin) {
        await updateDoc(ref, {
          name: sanitizeText(payload.name, 100),
          category: payload.category,
          schedule: sanitizeText(payload.schedule, 100),
          location: sanitizeText(payload.location, 100),
          pembinaUid: sanitizeText(payload.pembinaUid, 128),
          pembinaName: sanitizeText(payload.pembinaName, 120),
          pembinaEmail: sanitizeText(payload.pembinaEmail, 150),
          description: sanitizeText(payload.description, 500),
          indicators: cleanIndicators,
          isActive: payload.isActive,
          updatedAt: serverTimestamp(),
        });
      } else {
        await updateDoc(ref, {
          name: sanitizeText(payload.name, 100),
          category: payload.category,
          schedule: sanitizeText(payload.schedule, 100),
          location: sanitizeText(payload.location, 100),
          pembinaName: sanitizeText(payload.pembinaName, 120),
          description: sanitizeText(payload.description, 500),
          indicators: cleanIndicators,
          isActive: payload.isActive,
          updatedAt: serverTimestamp(),
        });
      }
    } else {
      await setDoc(ref, {
        name: sanitizeText(payload.name, 100),
        category: payload.category,
        schedule: sanitizeText(payload.schedule, 100),
        location: sanitizeText(payload.location, 100),
        pembinaUid: isAdmin ? sanitizeText(payload.pembinaUid || uid, 128) : uid,
        pembinaName: sanitizeText(payload.pembinaName, 120),
        pembinaEmail: sanitizeText(payload.pembinaEmail, 150),
        description: sanitizeText(payload.description, 500),
        indicators: cleanIndicators,
        isActive: payload.isActive,
        createdByUid: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function seedStandardExtracurriculars(
  uid: string,
  userName: string,
  userEmail: string,
  existing: Extracurricular[]
): Promise<number> {
  const path = 'extracurriculars';
  try {
    const existingNames = new Set(existing.map((e) => e.name.trim().toLowerCase()));
    const existingIds = new Set(existing.map((e) => e.id));
    const batch = writeBatch(db);
    let added = 0;

    for (const preset of EXTRACURRICULAR_INDICATOR_PRESETS) {
      const id = sanitizeIdSegment(`ekskul_${preset.key}`);
      if (existingIds.has(id) || existingNames.has(preset.name.toLowerCase())) {
        continue;
      }
      batch.set(doc(db, 'extracurriculars', id), {
        name: preset.name,
        category: preset.category,
        schedule: preset.defaultSchedule,
        location: preset.defaultLocation,
        pembinaUid: uid,
        pembinaName: sanitizeText(userName, 120),
        pembinaEmail: sanitizeText(userEmail, 150),
        description: `Kegiatan pengembangan minat dan bakat ${preset.name} dengan indikator: ${preset.indicators.join(', ')}.`,
        indicators: preset.indicators,
        isActive: true,
        createdByUid: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      added += 1;
    }

    if (added > 0) {
      await batch.commit();
    }
    return added;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function removeExtracurricular(ekskulId: string): Promise<void> {
  const path = `extracurriculars/${ekskulId}`;
  try {
    await deleteDoc(doc(db, 'extracurriculars', ekskulId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- Enrollments & Grading ---
export async function fetchEnrollmentsByEkskul(
  ekskulId: string,
  periodId?: string
): Promise<EnrollmentAssessment[]> {
  const path = `extracurriculars/${ekskulId}/enrollments`;
  try {
    const colRef = collection(db, 'extracurriculars', ekskulId, 'enrollments');
    const q = periodId
      ? query(colRef, where('periodId', '==', periodId), limit(2500))
      : query(colRef, limit(2500));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const raw = d.data() as Omit<EnrollmentAssessment, 'id'>;
        return {
          id: d.id,
          ...raw,
          sickCount: raw.sickCount ?? 0,
          permissionCount: raw.permissionCount ?? 0,
          alphaCount: raw.alphaCount ?? 0,
          indicatorScores: raw.indicatorScores || {},
        };
      })
      .sort((a, b) => a.studentName.localeCompare(b.studentName, 'id'));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchAllAccessibleEnrollments(
  uid: string,
  role: UserRole,
  isApprovedStaff: boolean,
  studentId?: string
): Promise<EnrollmentAssessment[]> {
  const path = 'enrollments (collectionGroup)';
  try {
    if (role === 'siswa') {
      if (!studentId) return [];
      const q = query(
        collectionGroup(db, 'enrollments'),
        where('studentId', '==', studentId),
        limit(100)
      );
      const snap = await getDocs(q);
      return snap.docs
        .map((d) => {
          const raw = d.data() as Omit<EnrollmentAssessment, 'id'>;
          return {
            id: d.id,
            ...raw,
            sickCount: raw.sickCount ?? 0,
            permissionCount: raw.permissionCount ?? 0,
            alphaCount: raw.alphaCount ?? 0,
            indicatorScores: raw.indicatorScores || {},
          };
        })
        .sort((a, b) => a.ekskulName.localeCompare(b.ekskulName, 'id'));
    }

    const q =
      role === 'super_admin' || role === 'admin' || isApprovedStaff
        ? query(collectionGroup(db, 'enrollments'), limit(2500))
        : query(collectionGroup(db, 'enrollments'), where('pembinaUid', '==', uid), limit(2500));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const raw = d.data() as Omit<EnrollmentAssessment, 'id'>;
        return {
          id: d.id,
          ...raw,
          sickCount: raw.sickCount ?? 0,
          permissionCount: raw.permissionCount ?? 0,
          alphaCount: raw.alphaCount ?? 0,
          indicatorScores: raw.indicatorScores || {},
        };
      })
      .sort((a, b) => a.studentName.localeCompare(b.studentName, 'id'));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function enrollStudentsToEkskul(
  uid: string,
  ekskul: Extracurricular,
  studentsToEnroll: Student[],
  period: AcademicPeriod
): Promise<number> {
  const path = `extracurriculars/${ekskul.id}/enrollments`;
  const validIdRegex = /^[a-zA-Z0-9_-]{1,128}$/;
  try {
    if (!validIdRegex.test(ekskul.id) || !validIdRegex.test(period.id) || period.id.length > 80) {
      throw new Error('ID ekstrakurikuler atau periode akademik tidak valid.');
    }

    const ekskulSnap = await getDoc(doc(db, 'extracurriculars', ekskul.id));
    if (!ekskulSnap.exists()) {
      throw new Error(`Unit ekstrakurikuler "${ekskul.name}" tidak ditemukan di database.`);
    }

    const existingEnrollments = await fetchEnrollmentsByEkskul(ekskul.id, period.id);
    const existingIds = new Set(existingEnrollments.map((item) => item.id));
    const existingStudentIds = new Set(existingEnrollments.map((item) => item.studentId));

    const seenStudentIds = new Set<string>();
    const validTargets = studentsToEnroll.filter((st) => {
      if (!st.id || !st.nis || !st.fullName || !st.className) return false;
      if (!validIdRegex.test(st.id)) return false;
      if (seenStudentIds.has(st.id) || existingStudentIds.has(st.id)) return false;
      const enrollmentId = sanitizeIdSegment(`${st.id}_${period.id}`);
      if (existingIds.has(enrollmentId)) return false;
      seenStudentIds.add(st.id);
      return true;
    });

    if (validTargets.length === 0) {
      return 0;
    }

    const safePembinaUid = validIdRegex.test(ekskul.pembinaUid || '')
      ? ekskul.pembinaUid
      : validIdRegex.test(uid)
      ? uid
      : '';

    // Firestore limits cross-document exists()/get() rule calls to 20 per writeBatch.
    // allow create on enrollments checks exists(students/$(studentId)) per doc, plus parent/admin lookups,
    // so keep batches <= 10 docs to stay safely below the 20-call limit.
    const chunkSize = 10;
    const chunks: Student[][] = [];
    for (let start = 0; start < validTargets.length; start += chunkSize) {
      chunks.push(validTargets.slice(start, start + chunkSize));
    }

    let added = 0;
    const concurrency = 4;
    for (let i = 0; i < chunks.length; i += concurrency) {
      const wave = chunks.slice(i, i + concurrency);
      const counts = await Promise.all(
        wave.map(async (chunk) => {
          const batch = writeBatch(db);
          for (const student of chunk) {
            const enrollmentId = sanitizeIdSegment(`${student.id}_${period.id}`);
            const ref = doc(db, 'extracurriculars', ekskul.id, 'enrollments', enrollmentId);
            batch.set(ref, {
              ekskulId: ekskul.id,
              ekskulName: sanitizeText(ekskul.name, 100) || 'Ekstrakurikuler',
              studentId: student.id,
              studentNis: sanitizeText(student.nis, 30) || '-',
              studentName: sanitizeText(student.fullName, 120) || 'Siswa',
              studentClass: sanitizeText(student.className, 30) || '-',
              periodId: period.id,
              periodName: sanitizeText(period.name, 80) || period.id,
              pembinaUid: safePembinaUid,
              attendanceCount: 0,
              sickCount: 0,
              permissionCount: 0,
              alphaCount: 0,
              totalMeetings: 0,
              scoreAttendance: 0,
              scorePractice: 0,
              scoreAttitude: 0,
              indicatorScores: {},
              finalScore: 0,
              predicate: '-',
              description: '',
              status: 'Draft',
              createdByUid: uid,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
          await batch.commit();
          return chunk.length;
        })
      );
      added += counts.reduce((sum, n) => sum + n, 0);
    }

    return added;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateEnrollmentGrade(
  ekskulId: string,
  enrollment: EnrollmentAssessment,
  updates: {
    indicators: string[];
    indicatorScores: Record<string, number>;
    description: string;
    status: 'Draft' | 'Final';
    manualPredicate?: GradePredicate;
    omitNumericScore?: boolean;
  }
): Promise<void> {
  const path = `extracurriculars/${ekskulId}/enrollments/${enrollment.id}`;
  try {
    const cleanIndicators = sanitizeIndicators(updates.indicators);
    const cleanScores = updates.omitNumericScore
      ? {}
      : sanitizeIndicatorScores(cleanIndicators, updates.indicatorScores);
    const finalScore = updates.omitNumericScore
      ? 0
      : calculateIndicatorAverage(cleanIndicators, cleanScores);
    const predicate =
      updates.omitNumericScore && updates.manualPredicate
        ? updates.manualPredicate
        : getPredicateFromScore(finalScore);
    const description = sanitizeText(updates.description, 500);

    await updateDoc(doc(db, 'extracurriculars', ekskulId, 'enrollments', enrollment.id), {
      scoreAttendance: enrollment.scoreAttendance,
      scorePractice: 0,
      scoreAttitude: 0,
      indicatorScores: cleanScores,
      finalScore,
      predicate,
      description,
      status: updates.status,
      attendanceCount: enrollment.attendanceCount,
      sickCount: enrollment.sickCount ?? 0,
      permissionCount: enrollment.permissionCount ?? 0,
      alphaCount: enrollment.alphaCount ?? 0,
      totalMeetings: enrollment.totalMeetings,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function bulkFinalizeEnrollments(
  ekskulId: string,
  enrollments: EnrollmentAssessment[],
  indicators: string[] = []
): Promise<void> {
  const path = `extracurriculars/${ekskulId}/enrollments`;
  try {
    const targets = enrollments.filter(
      (item) => item.status === 'Draft' && (item.finalScore > 0 || item.predicate !== '-')
    );
    const chunkSize = 250;
    for (let start = 0; start < targets.length; start += chunkSize) {
      const chunk = targets.slice(start, start + chunkSize);
      const batch = writeBatch(db);
      for (const item of chunk) {
        const resolvedIndicators =
          indicators.length > 0
            ? indicators
            : resolveExtracurricularIndicators(item.ekskulName);
        const desc =
          item.description.trim() ||
          generateNarrativeDescription(
            item.studentName,
            item.ekskulName,
            item.predicate,
            resolvedIndicators,
            item.indicatorScores
          );
        batch.update(doc(db, 'extracurriculars', ekskulId, 'enrollments', item.id), {
          scoreAttendance: item.scoreAttendance,
          scorePractice: item.scorePractice,
          scoreAttitude: item.scoreAttitude,
          indicatorScores: item.indicatorScores || {},
          finalScore: item.finalScore,
          predicate: item.predicate,
          description: sanitizeText(desc, 500),
          status: 'Final',
          attendanceCount: item.attendanceCount,
          sickCount: item.sickCount ?? 0,
          permissionCount: item.permissionCount ?? 0,
          alphaCount: item.alphaCount ?? 0,
          totalMeetings: item.totalMeetings,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function bulkSaveDraftEnrollments(
  ekskulId: string,
  items: Array<{
    enrollment: EnrollmentAssessment;
    indicators: string[];
    indicatorScores: Record<string, number>;
    manualPredicate: GradePredicate;
    omitNumericScore: boolean;
    description: string;
  }>
): Promise<number> {
  const path = `extracurriculars/${ekskulId}/enrollments`;
  try {
    const targets = items.filter((row) => row.enrollment.status !== 'Final');
    const chunkSize = 250;
    let count = 0;

    for (let start = 0; start < targets.length; start += chunkSize) {
      const chunk = targets.slice(start, start + chunkSize);
      const batch = writeBatch(db);
      for (const row of chunk) {
        const cleanIndicators = sanitizeIndicators(row.indicators);
        const cleanScores = row.omitNumericScore
          ? {}
          : sanitizeIndicatorScores(cleanIndicators, row.indicatorScores);
        const finalScore = row.omitNumericScore
          ? 0
          : calculateIndicatorAverage(cleanIndicators, cleanScores);
        const predicate =
          row.omitNumericScore && row.manualPredicate
            ? row.manualPredicate
            : getPredicateFromScore(finalScore);
        const description = sanitizeText(row.description, 500);

        batch.update(doc(db, 'extracurriculars', ekskulId, 'enrollments', row.enrollment.id), {
          scoreAttendance: row.enrollment.scoreAttendance,
          scorePractice: 0,
          scoreAttitude: 0,
          indicatorScores: cleanScores,
          finalScore,
          predicate,
          description,
          status: 'Draft',
          attendanceCount: row.enrollment.attendanceCount,
          sickCount: row.enrollment.sickCount ?? 0,
          permissionCount: row.enrollment.permissionCount ?? 0,
          alphaCount: row.enrollment.alphaCount ?? 0,
          totalMeetings: row.enrollment.totalMeetings,
          updatedAt: serverTimestamp(),
        });
        count += 1;
      }
      await batch.commit();
    }
    return count;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function reopenEnrollmentByAdmin(
  ekskulId: string,
  enrollment: EnrollmentAssessment
): Promise<void> {
  const path = `extracurriculars/${ekskulId}/enrollments/${enrollment.id}`;
  try {
    await updateDoc(doc(db, 'extracurriculars', ekskulId, 'enrollments', enrollment.id), {
      status: 'Draft',
      sickCount: enrollment.sickCount ?? 0,
      permissionCount: enrollment.permissionCount ?? 0,
      alphaCount: enrollment.alphaCount ?? 0,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function removeEnrollment(ekskulId: string, enrollmentId: string): Promise<void> {
  const path = `extracurriculars/${ekskulId}/enrollments/${enrollmentId}`;
  try {
    await deleteDoc(doc(db, 'extracurriculars', ekskulId, 'enrollments', enrollmentId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function removeEnrollmentsBatch(
  ekskulId: string,
  enrollmentIds: string[]
): Promise<number> {
  const uniqueIds = Array.from(new Set(enrollmentIds.map((id) => id.trim()).filter(Boolean)));
  if (!ekskulId || uniqueIds.length === 0) return 0;

  const path = `extracurriculars/${ekskulId}/enrollments`;
  try {
    const chunkSize = 10;
    let deleted = 0;
    for (let start = 0; start < uniqueIds.length; start += chunkSize) {
      const chunk = uniqueIds.slice(start, start + chunkSize);
      const batch = writeBatch(db);
      for (const enrollmentId of chunk) {
        batch.delete(doc(db, 'extracurriculars', ekskulId, 'enrollments', enrollmentId));
        deleted += 1;
      }
      await batch.commit();
    }
    return deleted;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- Attendance Sessions ---
export async function fetchSessionsByEkskul(
  ekskulId: string,
  periodId: string
): Promise<AttendanceSession[]> {
  const path = `extracurriculars/${ekskulId}/sessions`;
  try {
    const q = query(
      collection(db, 'extracurriculars', ekskulId, 'sessions'),
      where('periodId', '==', periodId),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<AttendanceSession, 'id'>) }))
      .sort((a, b) => b.sessionDate.localeCompare(a.sessionDate));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchSessionEntries(
  ekskulId: string,
  sessionId: string
): Promise<AttendanceEntry[]> {
  const path = `extracurriculars/${ekskulId}/sessions/${sessionId}/entries`;
  try {
    const snap = await getDocs(
      query(collection(db, 'extracurriculars', ekskulId, 'sessions', sessionId, 'entries'), limit(2500))
    );
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AttendanceEntry, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveAttendanceSessionWithEntries(
  uid: string,
  ekskulId: string,
  period: AcademicPeriod,
  sessionInput: {
    sessionId?: string;
    sessionDate: string;
    topic: string;
    entries: Array<{
      studentId: string;
      studentName: string;
      studentClass: string;
      status: AttendanceStatus;
      note: string;
    }>;
  }
): Promise<string> {
  const isEdit = Boolean(sessionInput.sessionId);
  const sessionId =
    sessionInput.sessionId ||
    sanitizeIdSegment(`ses_${sessionInput.sessionDate}_${Date.now().toString(36)}`);
  const path = `extracurriculars/${ekskulId}/sessions/${sessionId}`;

  try {
    const presentCount = sessionInput.entries.filter((e) => e.status === 'Hadir').length;
    const totalCount = sessionInput.entries.length;
    const sessionRef = doc(db, 'extracurriculars', ekskulId, 'sessions', sessionId);
    const existingEntryIds = isEdit
      ? new Set(
          (
            await getDocs(
              collection(db, 'extracurriculars', ekskulId, 'sessions', sessionId, 'entries')
            )
          ).docs.map((d) => d.id)
        )
      : new Set<string>();

    const chunkSize = 200;
    const entryChunks: typeof sessionInput.entries[] = [];
    for (let start = 0; start < sessionInput.entries.length; start += chunkSize) {
      entryChunks.push(sessionInput.entries.slice(start, start + chunkSize));
    }
    if (entryChunks.length === 0) {
      entryChunks.push([]);
    }

    for (let idx = 0; idx < entryChunks.length; idx += 1) {
      const batch = writeBatch(db);
      if (idx === 0) {
        if (isEdit) {
          batch.update(sessionRef, {
            sessionDate: sessionInput.sessionDate,
            topic: sanitizeText(sessionInput.topic, 150),
            presentCount,
            totalCount,
            updatedAt: serverTimestamp(),
          });
        } else {
          batch.set(sessionRef, {
            ekskulId,
            periodId: period.id,
            sessionDate: sessionInput.sessionDate,
            topic: sanitizeText(sessionInput.topic, 150),
            presentCount,
            totalCount,
            createdByUid: uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      }

      for (const entry of entryChunks[idx]) {
        const entryRef = doc(
          db,
          'extracurriculars',
          ekskulId,
          'sessions',
          sessionId,
          'entries',
          entry.studentId
        );
        if (isEdit && existingEntryIds.has(entry.studentId)) {
          batch.update(entryRef, {
            status: entry.status,
            note: sanitizeText(entry.note, 200),
            updatedByUid: uid,
            updatedAt: serverTimestamp(),
          });
        } else {
          batch.set(entryRef, {
            sessionId,
            ekskulId,
            studentId: entry.studentId,
            studentName: sanitizeText(entry.studentName, 120),
            studentClass: sanitizeText(entry.studentClass, 30),
            status: entry.status,
            note: sanitizeText(entry.note, 200),
            updatedByUid: uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      }

      await batch.commit();
    }

    // Sync attendance summary (Hadir, Sakit, Izin, Alpha) back into non-Final enrollments
    const sessions = await fetchSessionsByEkskul(ekskulId, period.id);
    const totalMeetings = sessions.length;
    const summaryMap = new Map<
      string,
      { present: number; sick: number; permission: number; alpha: number }
    >();

    for (const s of sessions) {
      const entries = await fetchSessionEntries(ekskulId, s.id);
      for (const e of entries) {
        const current = summaryMap.get(e.studentId) || {
          present: 0,
          sick: 0,
          permission: 0,
          alpha: 0,
        };
        if (e.status === 'Hadir') current.present += 1;
        else if (e.status === 'Sakit') current.sick += 1;
        else if (e.status === 'Izin') current.permission += 1;
        else if (e.status === 'Alpha') current.alpha += 1;
        summaryMap.set(e.studentId, current);
      }
    }

    const enrollments = (await fetchEnrollmentsByEkskul(ekskulId, period.id)).filter(
      (enr) => enr.status !== 'Final'
    );

    for (let start = 0; start < enrollments.length; start += chunkSize) {
      const chunk = enrollments.slice(start, start + chunkSize);
      const syncBatch = writeBatch(db);
      for (const enr of chunk) {
        const counts = summaryMap.get(enr.studentId) || {
          present: 0,
          sick: 0,
          permission: 0,
          alpha: 0,
        };
        const scoreAtt = totalMeetings > 0 ? Math.round((counts.present / totalMeetings) * 100) : 0;
        const hasIndicators = Boolean(
          enr.indicatorScores && Object.keys(enr.indicatorScores).length > 0
        );
        const finalScore = hasIndicators
          ? enr.finalScore
          : enr.scorePractice > 0 || enr.scoreAttitude > 0
          ? calculateFinalScore(scoreAtt, enr.scorePractice, enr.scoreAttitude, period)
          : enr.finalScore;
        const predicate = hasIndicators
          ? enr.predicate
          : finalScore > 0
          ? getPredicateFromScore(finalScore)
          : enr.predicate;
        syncBatch.update(doc(db, 'extracurriculars', ekskulId, 'enrollments', enr.id), {
          attendanceCount: counts.present,
          sickCount: counts.sick,
          permissionCount: counts.permission,
          alphaCount: counts.alpha,
          totalMeetings,
          scoreAttendance: scoreAtt,
          finalScore,
          predicate,
          updatedAt: serverTimestamp(),
        });
      }
      await syncBatch.commit();
    }

    return sessionId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function removeAttendanceSession(ekskulId: string, sessionId: string): Promise<void> {
  const path = `extracurriculars/${ekskulId}/sessions/${sessionId}`;
  try {
    const entries = await fetchSessionEntries(ekskulId, sessionId);
    const chunkSize = 200;
    for (let start = 0; start < entries.length; start += chunkSize) {
      const chunk = entries.slice(start, start + chunkSize);
      const batch = writeBatch(db);
      for (const entry of chunk) {
        batch.delete(
          doc(db, 'extracurriculars', ekskulId, 'sessions', sessionId, 'entries', entry.id)
        );
      }
      if (start + chunkSize >= entries.length) {
        batch.delete(doc(db, 'extracurriculars', ekskulId, 'sessions', sessionId));
      }
      await batch.commit();
    }
    if (entries.length === 0) {
      await deleteDoc(doc(db, 'extracurriculars', ekskulId, 'sessions', sessionId));
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- RBAC User Management ---
export async function fetchAllUsers(): Promise<UserProfile[]> {
  const path = 'users';
  try {
    const snap = await getDocs(query(collection(db, path), limit(200)));
    return snap.docs
      .map((d) => {
        const raw = d.data() as Partial<UserProfile>;
        return {
          uid: raw.uid || d.id,
          email: raw.email || '',
          displayName: raw.displayName || '',
          role: raw.role || 'pembina',
          isApprovedStaff: Boolean(raw.isApprovedStaff),
          assignedClass: raw.assignedClass || '',
          studentId: raw.studentId || '',
          nip: raw.nip || '',
        };
      })
      .sort((a, b) => a.displayName.localeCompare(b.displayName, 'id'));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function updateUserAccessByAdmin(
  actorUser: UserProfile,
  targetUser: UserProfile,
  role: UserRole,
  isApprovedStaff: boolean,
  assignedClass: string,
  studentId: string,
  nip: string
): Promise<void> {
  if (
    (role === 'super_admin' || targetUser.role === 'super_admin') &&
    actorUser.role !== 'super_admin'
  ) {
    throw new Error('Akses ditolak: Hanya Super Admin yang dapat mengelola role Super Admin.');
  }

  const path = `users/${targetUser.uid}`;
  try {
    await updateDoc(doc(db, 'users', targetUser.uid), {
      role,
      isApprovedStaff,
      assignedClass: sanitizeText(assignedClass, 30),
      studentId: sanitizeText(studentId, 128),
      nip: sanitizeText(nip, 40),
      updatedAt: serverTimestamp(),
    });
    if (role === 'super_admin' || role === 'admin') {
      const adminRef = doc(db, 'admins', targetUser.uid);
      const adminSnap = await getDoc(adminRef);
      if (!adminSnap.exists()) {
        await setDoc(adminRef, {
          uid: targetUser.uid,
          email: targetUser.email,
          grantedAt: serverTimestamp(),
        });
      }
    } else if (
      (targetUser.role === 'super_admin' || targetUser.role === 'admin') &&
      targetUser.uid !== actorUser.uid
    ) {
      const adminRef = doc(db, 'admins', targetUser.uid);
      const adminSnap = await getDoc(adminRef);
      if (adminSnap.exists()) {
        await deleteDoc(adminRef);
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function seedSampleSchoolData(
  uid: string,
  userName: string,
  userEmail: string
): Promise<void> {
  try {
    const settingRef = doc(db, 'settings', 'school_profile');
    const settingSnap = await getDoc(settingRef);
    if (settingSnap.exists() && settingSnap.data()?.seeded === true) {
      return;
    }

    const batch1 = writeBatch(db);

    batch1.set(settingRef, {
      schoolName: DEFAULT_SCHOOL_IDENTITY.schoolName,
      npsn: DEFAULT_SCHOOL_IDENTITY.npsn,
      principalName: DEFAULT_SCHOOL_IDENTITY.principalName,
      address: DEFAULT_SCHOOL_IDENTITY.address,
      phone: DEFAULT_SCHOOL_IDENTITY.phone,
      email: DEFAULT_SCHOOL_IDENTITY.email,
      website: DEFAULT_SCHOOL_IDENTITY.website,
      seeded: true,
      updatedByUid: uid,
      updatedAt: serverTimestamp(),
    });

    const periodId = DEFAULT_PERIOD.id;
    batch1.set(doc(db, 'academicPeriods', periodId), {
      name: DEFAULT_PERIOD.name,
      year: DEFAULT_PERIOD.year,
      semester: DEFAULT_PERIOD.semester,
      isActive: true,
      attendanceWeight: 30,
      practiceWeight: 40,
      attitudeWeight: 30,
      createdByUid: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const sampleClasses = [
      { id: 'cls_xa', name: '4-A', gradeLevel: 'IV', homeroomTeacherName: 'Budi Santoso, S.Pd.', curriculum: 'Kurikulum Merdeka' },
      { id: 'cls_xb', name: '4-B', gradeLevel: 'IV', homeroomTeacherName: 'Siti Aminah, S.Pd.', curriculum: 'Kurikulum Merdeka' },
      { id: 'cls_xi_ipa1', name: '5-A', gradeLevel: 'V', homeroomTeacherName: 'Rina Wijaya, S.Pd.', curriculum: 'Kurikulum Merdeka' },
      { id: 'cls_xii_ipa1', name: '6-A', gradeLevel: 'VI', homeroomTeacherName: 'Ahmad Fauzi, S.Pd.I.', curriculum: 'Kurikulum Merdeka' },
    ];

    for (const cls of sampleClasses) {
      batch1.set(doc(db, 'classes', cls.id), {
        ...cls,
        createdByUid: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const sampleSubjects = [
      { id: 'sub_mat', code: 'MAT-01', name: 'Matematika', category: 'Umum' },
      { id: 'sub_inf', code: 'INF-01', name: 'Informatika', category: 'Peminatan' },
      { id: 'sub_bind', code: 'BIN-01', name: 'Bahasa Indonesia', category: 'Umum' },
      { id: 'sub_p5', code: 'P5-01', name: 'Projek Penguatan Profil Pelajar Pancasila', category: 'Projek P5' },
    ];

    for (const sub of sampleSubjects) {
      batch1.set(doc(db, 'subjects', sub.id), {
        ...sub,
        createdByUid: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const sampleAssignments = [
      { id: 'asg_1', sub: sampleSubjects[0], cls: sampleClasses[0] },
      { id: 'asg_2', sub: sampleSubjects[0], cls: sampleClasses[1] },
      { id: 'asg_3', sub: sampleSubjects[1], cls: sampleClasses[2] },
      { id: 'asg_4', sub: sampleSubjects[3], cls: sampleClasses[0] },
    ];

    for (const asg of sampleAssignments) {
      batch1.set(doc(db, 'teacherAssignments', asg.id), {
        teacherUid: uid,
        teacherEmail: sanitizeText(userEmail, 150),
        teacherName: sanitizeText(userName, 120),
        subjectId: asg.sub.id,
        subjectName: asg.sub.name,
        classId: asg.cls.id,
        className: asg.cls.name,
        periodId,
        createdByUid: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const sampleEkskuls = [
      {
        id: 'ekskul_hizbul_wathan',
        name: 'Hizbul Wathan',
        category: 'Wajib',
        schedule: 'Jumat, 14.00 - 15.30',
        location: 'Lapangan Utama MBF',
        description: 'Pembinaan karakter islami, kepanduan Hizbul Wathan, janji pandu, dan kedisiplinan.',
        indicators: ['Janji Pandu HW', 'Rukun Iman', 'Kepanduan', 'Mars Hw', 'Kedisiplinan'],
      },
      {
        id: 'ekskul_tapak_suci',
        name: 'Tapak Suci',
        category: 'Olahraga',
        schedule: 'Sabtu, 08.00 - 09.30',
        location: 'Halaman Sekolah',
        description: 'Latihan bela diri Tapak Suci Putera Muhammadiyah, jurus dasar, tradisi, dan jurus wajib.',
        indicators: ['Disiplin', 'Tradisi', 'Jurus Dasar', 'Jurus Wajib'],
      },
      {
        id: 'ekskul_tilawah',
        name: 'Tilawah',
        category: 'Keagamaan',
        schedule: 'Selasa & Kamis, 14.00 - 15.15',
        location: 'Masjid Sekolah',
        description: 'Pembinaan seni baca Al-Qur\'an meliputi tajwid, fashohah, olah suara, dan variasi lagu.',
        indicators: ['Tajwid', 'Fashohah', 'Suara', 'Lagu'],
      },
      {
        id: 'ekskul_robotik',
        name: 'Robotik',
        category: 'Sains & Teknologi',
        schedule: 'Rabu, 14.00 - 15.30',
        location: 'Lab Sains & Komputer',
        description: 'Pengembangan logika komputasi, pemrograman blok, perakitan mekanik, dan pemecahan masalah.',
        indicators: ['Logika', 'Pemrograman', 'Perakitan', 'Pemecahan masalah'],
      },
    ];

    for (const ek of sampleEkskuls) {
      batch1.set(doc(db, 'extracurriculars', ek.id), {
        name: ek.name,
        category: ek.category,
        schedule: ek.schedule,
        location: ek.location,
        pembinaUid: uid,
        pembinaName: sanitizeText(userName, 120),
        pembinaEmail: sanitizeText(userEmail, 150),
        description: ek.description,
        indicators: ek.indicators,
        isActive: true,
        createdByUid: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const sampleStudents = [
      { id: 'std_2025001', nis: '2025001', nisn: '0152025001', fullName: 'Alya Putri Ramadhani', className: '4-A', gender: 'P' },
      { id: 'std_2025002', nis: '2025002', nisn: '0152025002', fullName: 'Bagas Pratama Wijaya', className: '4-A', gender: 'L' },
      { id: 'std_2025003', nis: '2025003', nisn: '0152025003', fullName: 'Citra Dewi Anggraini', className: '4-B', gender: 'P' },
      { id: 'std_2025004', nis: '2025004', nisn: '0152025004', fullName: 'Dimas Arya Saputra', className: '5-A', gender: 'L' },
      { id: 'std_2025005', nis: '2025005', nisn: '0152025005', fullName: 'Eka Safitri Maharani', className: '5-A', gender: 'P' },
      { id: 'std_2025006', nis: '2025006', nisn: '0152025006', fullName: 'Fajar Nugroho Santoso', className: '4-B', gender: 'L' },
      { id: 'std_2025007', nis: '2025007', nisn: '0152025007', fullName: 'Gita Larasati Kusuma', className: '6-A', gender: 'P' },
      { id: 'std_2025008', nis: '2025008', nisn: '0152025008', fullName: 'Hendra Kurniawan', className: '6-A', gender: 'L' },
    ];

    for (const st of sampleStudents) {
      batch1.set(doc(db, 'students', st.id), {
        nis: st.nis,
        nisn: st.nisn,
        fullName: st.fullName,
        className: st.className,
        gender: st.gender,
        status: 'Aktif',
        createdByUid: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await batch1.commit();

    const batch2 = writeBatch(db);
    const enrollmentPairs = [
      { ek: sampleEkskuls[0], st: sampleStudents[0], att: 95, scores: [94, 92, 93, 95, 96], status: 'Final' as const },
      { ek: sampleEkskuls[0], st: sampleStudents[1], att: 85, scores: [84, 86, 85, 82, 88], status: 'Final' as const },
      { ek: sampleEkskuls[1], st: sampleStudents[2], att: 92, scores: [92, 90, 94, 92], status: 'Final' as const },
      { ek: sampleEkskuls[1], st: sampleStudents[3], att: 78, scores: [78, 76, 74, 80], status: 'Draft' as const },
      { ek: sampleEkskuls[2], st: sampleStudents[4], att: 100, scores: [95, 94, 92, 91], status: 'Final' as const },
      { ek: sampleEkskuls[2], st: sampleStudents[5], att: 82, scores: [82, 80, 84, 82], status: 'Draft' as const },
      { ek: sampleEkskuls[3], st: sampleStudents[6], att: 90, scores: [90, 88, 92, 90], status: 'Final' as const },
      { ek: sampleEkskuls[3], st: sampleStudents[7], att: 70, scores: [70, 68, 72, 70], status: 'Draft' as const },
    ];

    for (const pair of enrollmentPairs) {
      const indicatorScores: Record<string, number> = {};
      pair.ek.indicators.forEach((ind, idx) => {
        indicatorScores[ind] = pair.scores[idx] ?? 85;
      });
      const finalScore = calculateIndicatorAverage(pair.ek.indicators, indicatorScores);
      const predicate = getPredicateFromScore(finalScore);
      const enrId = `${pair.st.id}_${periodId}`;
      batch2.set(doc(db, 'extracurriculars', pair.ek.id, 'enrollments', enrId), {
        ekskulId: pair.ek.id,
        ekskulName: pair.ek.name,
        studentId: pair.st.id,
        studentNis: pair.st.nis,
        studentName: pair.st.fullName,
        studentClass: pair.st.className,
        periodId,
        periodName: DEFAULT_PERIOD.name,
        pembinaUid: uid,
        attendanceCount: Math.round((pair.att / 100) * 10),
        sickCount: pair.att < 90 ? 1 : 0,
        permissionCount: pair.att < 80 ? 1 : 0,
        alphaCount: Math.max(0, 10 - Math.round((pair.att / 100) * 10) - (pair.att < 90 ? 1 : 0) - (pair.att < 80 ? 1 : 0)),
        totalMeetings: 10,
        scoreAttendance: pair.att,
        scorePractice: 0,
        scoreAttitude: 0,
        indicatorScores,
        finalScore,
        predicate,
        description: generateNarrativeDescription(
          pair.st.fullName,
          pair.ek.name,
          predicate,
          pair.ek.indicators,
          indicatorScores
        ),
        status: pair.status,
        createdByUid: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await batch2.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'seedSampleSchoolData');
  }
}

// --- Kokurikuler (e-Rapor SD) Projects & Assessments ---
export async function fetchKokurikulerProjects(
  uid: string,
  email: string,
  role: UserRole,
  isApprovedStaff: boolean
): Promise<KokurikulerProject[]> {
  const path = 'kokurikulerProjects';
  try {
    const mapProject = (id: string, raw: Omit<KokurikulerProject, 'id'>): KokurikulerProject => ({
      id,
      ...raw,
      targetClasses: Array.isArray(raw.targetClasses) ? raw.targetClasses : [],
      dimensions: Array.isArray(raw.dimensions) ? raw.dimensions : [],
      activities: Array.isArray(raw.activities)
        ? raw.activities
            .filter((item) => item && typeof item.name === 'string' && item.name.trim().length > 0)
            .map((item) => ({
              name: item.name.trim().slice(0, 150),
              finalGoal: typeof item.finalGoal === 'string' ? item.finalGoal.trim().slice(0, 600) : '',
            }))
        : undefined,
    });

    if (role === 'super_admin' || role === 'admin' || isApprovedStaff) {
      const snap = await getDocs(query(collection(db, path), limit(150)));
      return snap.docs
        .map((d) => mapProject(d.id, d.data() as Omit<KokurikulerProject, 'id'>))
        .sort((a, b) => a.title.localeCompare(b.title, 'id'));
    }

    if (role === 'siswa') {
      const snap = await getDocs(
        query(collection(db, path), where('isActive', '==', true), limit(100))
      );
      return snap.docs
        .map((d) => mapProject(d.id, d.data() as Omit<KokurikulerProject, 'id'>))
        .sort((a, b) => a.title.localeCompare(b.title, 'id'));
    }

    const map = new Map<string, KokurikulerProject>();
    const byUidSnap = await getDocs(
      query(collection(db, path), where('facilitatorUid', '==', uid), limit(100))
    );
    byUidSnap.docs.forEach((d) => {
      map.set(d.id, mapProject(d.id, d.data() as Omit<KokurikulerProject, 'id'>));
    });

    const byCreatorSnap = await getDocs(
      query(collection(db, path), where('createdByUid', '==', uid), limit(100))
    );
    byCreatorSnap.docs.forEach((d) => {
      if (!map.has(d.id)) {
        map.set(d.id, mapProject(d.id, d.data() as Omit<KokurikulerProject, 'id'>));
      }
    });

    if (email) {
      const byEmailSnap = await getDocs(
        query(collection(db, path), where('facilitatorEmail', '==', email), limit(100))
      );
      byEmailSnap.docs.forEach((d) => {
        if (!map.has(d.id)) {
          map.set(d.id, mapProject(d.id, d.data() as Omit<KokurikulerProject, 'id'>));
        }
      });
    }

    return Array.from(map.values()).sort((a, b) => a.title.localeCompare(b.title, 'id'));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveKokurikulerProject(
  uid: string,
  canManageAll: boolean,
  payload: Omit<KokurikulerProject, 'id' | 'createdByUid' | 'createdAt' | 'updatedAt'>,
  existingId?: string
): Promise<string> {
  const rawActivities =
    Array.isArray(payload.activities) && payload.activities.length > 0
      ? payload.activities
      : [{ name: payload.title, finalGoal: payload.description || '' }];
  const cleanActivities = rawActivities
    .map((item) => ({
      name: sanitizeText(item.name, 150),
      finalGoal: sanitizeText(item.finalGoal || '', 600),
    }))
    .filter((item) => item.name.length > 0)
    .slice(0, 10);

  if (cleanActivities.length === 0) {
    throw new Error('Minimal satu Nama Kegiatan Kokurikuler wajib diisi.');
  }

  const primaryTitle = cleanActivities[0].name;
  const primaryGoal = cleanActivities[0].finalGoal;
  const id = existingId || sanitizeIdSegment(`kok_${primaryTitle}_${Date.now().toString(36)}`);
  const path = `kokurikulerProjects/${id}`;
  const cleanTargetClasses = Array.from(
    new Set(
      (payload.targetClasses || [])
        .map((c) => sanitizeText(c, 30))
        .filter(Boolean)
    )
  ).slice(0, 24);
  const cleanDimensions = Array.from(
    new Set(
      (payload.dimensions || [])
        .map((d) => sanitizeText(d, 240))
        .filter(Boolean)
    )
  ).slice(0, 12);

  if (cleanDimensions.length === 0) {
    throw new Error('Minimal satu target dimensi atau sub-elemen kokurikuler wajib dipilih.');
  }

  try {
    const ref = doc(db, 'kokurikulerProjects', id);
    if (existingId) {
      if (canManageAll) {
        await updateDoc(ref, {
          title: primaryTitle,
          theme: sanitizeText(payload.theme, 100),
          phase: payload.phase,
          targetClasses: cleanTargetClasses,
          periodId: sanitizeText(payload.periodId, 80),
          periodName: sanitizeText(payload.periodName, 80),
          facilitatorUid: sanitizeText(payload.facilitatorUid, 128),
          facilitatorName: sanitizeText(payload.facilitatorName, 120),
          facilitatorEmail: sanitizeText(payload.facilitatorEmail, 150),
          description: primaryGoal,
          activities: cleanActivities,
          dimensions: cleanDimensions,
          isActive: payload.isActive,
          updatedAt: serverTimestamp(),
        });
      } else {
        await updateDoc(ref, {
          title: primaryTitle,
          theme: sanitizeText(payload.theme, 100),
          phase: payload.phase,
          targetClasses: cleanTargetClasses,
          periodId: sanitizeText(payload.periodId, 80),
          periodName: sanitizeText(payload.periodName, 80),
          facilitatorName: sanitizeText(payload.facilitatorName, 120),
          description: primaryGoal,
          activities: cleanActivities,
          dimensions: cleanDimensions,
          isActive: payload.isActive,
          updatedAt: serverTimestamp(),
        });
      }
    } else {
      await setDoc(ref, {
        title: primaryTitle,
        theme: sanitizeText(payload.theme, 100),
        phase: payload.phase,
        targetClasses: cleanTargetClasses,
        periodId: sanitizeText(payload.periodId, 80),
        periodName: sanitizeText(payload.periodName, 80),
        facilitatorUid: canManageAll ? sanitizeText(payload.facilitatorUid || uid, 128) : uid,
        facilitatorName: sanitizeText(payload.facilitatorName, 120),
        facilitatorEmail: sanitizeText(payload.facilitatorEmail, 150),
        description: primaryGoal,
        activities: cleanActivities,
        dimensions: cleanDimensions,
        isActive: payload.isActive,
        createdByUid: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function seedStandardKokurikulerProjects(
  uid: string,
  userName: string,
  userEmail: string,
  period: AcademicPeriod,
  students: Student[],
  existing: KokurikulerProject[]
): Promise<number> {
  const path = 'kokurikulerProjects';
  try {
    const existingIds = new Set(existing.map((p) => p.id));
    const existingTitles = new Set(existing.map((p) => p.title.trim().toLowerCase()));
    const allStudentClasses = Array.from(
      new Set(
        students
          .filter((s) => s.status === 'Aktif' && s.className.trim())
          .map((s) => s.className.trim())
      )
    ).sort((a, b) => a.localeCompare(b, 'id', { numeric: true, sensitivity: 'base' }));

    const catalogById = new Map(KOKURIKULER_DIMENSION_CATALOG.map((item) => [item.id, item]));
    const batch = writeBatch(db);
    let added = 0;

    const fallbackClassesByPhase: Record<KokurikulerPhase, string[]> = {
      'Fase A': ['1-A', '2-A'],
      'Fase B': ['3-A', '4-A'],
      'Fase C': ['5-A', '6-A'],
    };

    for (const preset of KOKURIKULER_PROJECT_PRESETS) {
      const id = sanitizeIdSegment(`kok_${preset.key}_${period.id}`);
      if (existingIds.has(id) || existingTitles.has(preset.title.toLowerCase())) {
        continue;
      }

      const matchingClasses = allStudentClasses
        .filter((cls) => classMatchesPhase(cls, preset.phase))
        .slice(0, 24);
      const targetClasses =
        matchingClasses.length > 0 ? matchingClasses : fallbackClassesByPhase[preset.phase];

      const dimensions = preset.catalogIds
        .map((cid) => catalogById.get(cid))
        .filter((item): item is NonNullable<typeof item> => Boolean(item))
        .map((item) => formatCatalogTargetEntry(item, preset.phase));

      batch.set(doc(db, 'kokurikulerProjects', id), {
        title: preset.title,
        theme: preset.theme,
        phase: preset.phase,
        targetClasses,
        periodId: period.id,
        periodName: sanitizeText(period.name, 80),
        facilitatorUid: uid,
        facilitatorName: sanitizeText(userName, 120),
        facilitatorEmail: sanitizeText(userEmail, 150),
        description: preset.description,
        activities: [{ name: preset.title, finalGoal: preset.description }],
        dimensions,
        isActive: true,
        createdByUid: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      added += 1;
    }

    if (added > 0) {
      await batch.commit();
    }
    return added;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function removeKokurikulerProject(projectId: string): Promise<void> {
  const path = `kokurikulerProjects/${projectId}`;
  try {
    await deleteDoc(doc(db, 'kokurikulerProjects', projectId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchKokurikulerAssessmentsByProject(
  projectId: string,
  periodId?: string
): Promise<KokurikulerAssessment[]> {
  const path = `kokurikulerProjects/${projectId}/assessments`;
  try {
    const colRef = collection(db, 'kokurikulerProjects', projectId, 'assessments');
    const q = periodId
      ? query(colRef, where('periodId', '==', periodId), limit(2500))
      : query(colRef, limit(2500));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const raw = d.data() as Omit<KokurikulerAssessment, 'id'>;
        return {
          id: d.id,
          ...raw,
          dimensionScores: raw.dimensionScores || {},
          overallPredicate: raw.overallPredicate || '-',
          processNote: raw.processNote || '',
        };
      })
      .sort((a, b) => a.studentName.localeCompare(b.studentName, 'id'));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchAllAccessibleKokurikulerAssessments(
  uid: string,
  role: UserRole,
  isApprovedStaff: boolean,
  studentId?: string
): Promise<KokurikulerAssessment[]> {
  const path = 'assessments (collectionGroup)';
  try {
    if (role === 'siswa') {
      if (!studentId) return [];
      const q = query(
        collectionGroup(db, 'assessments'),
        where('studentId', '==', studentId),
        limit(100)
      );
      const snap = await getDocs(q);
      return snap.docs
        .map((d) => {
          const raw = d.data() as Omit<KokurikulerAssessment, 'id'>;
          return {
            id: d.id,
            ...raw,
            dimensionScores: raw.dimensionScores || {},
            overallPredicate: raw.overallPredicate || '-',
            processNote: raw.processNote || '',
          };
        })
        .sort((a, b) => a.projectTitle.localeCompare(b.projectTitle, 'id'));
    }

    const q =
      role === 'super_admin' || role === 'admin' || isApprovedStaff
        ? query(collectionGroup(db, 'assessments'), limit(2500))
        : query(collectionGroup(db, 'assessments'), where('facilitatorUid', '==', uid), limit(2500));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const raw = d.data() as Omit<KokurikulerAssessment, 'id'>;
        return {
          id: d.id,
          ...raw,
          dimensionScores: raw.dimensionScores || {},
          overallPredicate: raw.overallPredicate || '-',
          processNote: raw.processNote || '',
        };
      })
      .sort((a, b) => a.studentName.localeCompare(b.studentName, 'id'));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function enrollStudentsToKokurikuler(
  uid: string,
  project: KokurikulerProject,
  studentsToEnroll: Student[],
  period: AcademicPeriod
): Promise<number> {
  const path = `kokurikulerProjects/${project.id}/assessments`;
  const validIdRegex = /^[a-zA-Z0-9_-]{1,128}$/;
  try {
    if (!validIdRegex.test(project.id) || !validIdRegex.test(period.id) || period.id.length > 80) {
      throw new Error('ID projek kokurikuler atau periode akademik tidak valid.');
    }

    const projSnap = await getDoc(doc(db, 'kokurikulerProjects', project.id));
    if (!projSnap.exists()) {
      throw new Error(`Projek kokurikuler "${project.title}" tidak ditemukan di database.`);
    }

    const existingList = await fetchKokurikulerAssessmentsByProject(project.id, period.id);
    const existingIds = new Set(existingList.map((item) => item.id));
    const existingStudentIds = new Set(existingList.map((item) => item.studentId));

    const seenStudentIds = new Set<string>();
    const validTargets = studentsToEnroll.filter((st) => {
      if (!st.id || !st.nis || !st.fullName || !st.className) return false;
      if (!validIdRegex.test(st.id)) return false;
      if (seenStudentIds.has(st.id) || existingStudentIds.has(st.id)) return false;
      const assessmentId = sanitizeIdSegment(`${st.id}_${period.id}`);
      if (existingIds.has(assessmentId)) return false;
      seenStudentIds.add(st.id);
      return true;
    });

    if (validTargets.length === 0) return 0;

    const safeFacilitatorUid = validIdRegex.test(project.facilitatorUid || '')
      ? project.facilitatorUid
      : validIdRegex.test(uid)
      ? uid
      : '';

    const chunkSize = 10;
    const chunks: Student[][] = [];
    for (let start = 0; start < validTargets.length; start += chunkSize) {
      chunks.push(validTargets.slice(start, start + chunkSize));
    }

    let added = 0;
    const concurrency = 4;
    for (let i = 0; i < chunks.length; i += concurrency) {
      const wave = chunks.slice(i, i + concurrency);
      const counts = await Promise.all(
        wave.map(async (chunk) => {
          const batch = writeBatch(db);
          for (const student of chunk) {
            const assessmentId = sanitizeIdSegment(`${student.id}_${period.id}`);
            const ref = doc(db, 'kokurikulerProjects', project.id, 'assessments', assessmentId);
            batch.set(ref, {
              projectId: project.id,
              projectTitle: sanitizeText(project.title, 150) || 'Projek Kokurikuler',
              projectTheme: sanitizeText(project.theme, 100) || 'Kokurikuler',
              phase: project.phase,
              studentId: student.id,
              studentNis: sanitizeText(student.nis, 30) || '-',
              studentName: sanitizeText(student.fullName, 120) || 'Siswa',
              studentClass: sanitizeText(student.className, 30) || '-',
              periodId: period.id,
              periodName: sanitizeText(period.name, 80) || period.id,
              facilitatorUid: safeFacilitatorUid,
              dimensionScores: {},
              overallPredicate: '-',
              processNote: '',
              status: 'Draft',
              createdByUid: uid,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
          await batch.commit();
          return chunk.length;
        })
      );
      added += counts.reduce((sum, n) => sum + n, 0);
    }

    return added;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateKokurikulerAssessment(
  project: KokurikulerProject,
  assessment: KokurikulerAssessment,
  updates: {
    dimensionScores: Record<string, KokurikulerScale>;
    processNote: string;
    status: 'Draft' | 'Final';
  }
): Promise<void> {
  const path = `kokurikulerProjects/${project.id}/assessments/${assessment.id}`;
  try {
    const cleanScores = sanitizeKokurikulerScores(project.dimensions, updates.dimensionScores);
    const overallPredicate = computeKokurikulerSummaryPredicate(project.dimensions, cleanScores);
    const autoNote =
      updates.status === 'Final' && !updates.processNote.trim()
        ? generateKokurikulerProcessNote(
            assessment.studentName,
            project.title,
            project.dimensions,
            cleanScores
          )
        : updates.processNote;

    await updateDoc(doc(db, 'kokurikulerProjects', project.id, 'assessments', assessment.id), {
      projectTitle: sanitizeText(project.title, 150),
      projectTheme: sanitizeText(project.theme, 100),
      phase: project.phase,
      dimensionScores: cleanScores,
      overallPredicate,
      processNote: sanitizeText(autoNote, 700),
      status: updates.status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function bulkSaveKokurikulerDrafts(
  project: KokurikulerProject,
  items: Array<{
    assessment: KokurikulerAssessment;
    dimensionScores: Record<string, KokurikulerScale>;
    processNote: string;
  }>
): Promise<number> {
  const path = `kokurikulerProjects/${project.id}/assessments`;
  try {
    const targets = items.filter((row) => row.assessment.status !== 'Final');
    const chunkSize = 250;
    let count = 0;

    for (let start = 0; start < targets.length; start += chunkSize) {
      const chunk = targets.slice(start, start + chunkSize);
      const batch = writeBatch(db);
      for (const row of chunk) {
        const cleanScores = sanitizeKokurikulerScores(project.dimensions, row.dimensionScores);
        const overallPredicate = computeKokurikulerSummaryPredicate(project.dimensions, cleanScores);
        batch.update(
          doc(db, 'kokurikulerProjects', project.id, 'assessments', row.assessment.id),
          {
            projectTitle: sanitizeText(project.title, 150),
            projectTheme: sanitizeText(project.theme, 100),
            phase: project.phase,
            dimensionScores: cleanScores,
            overallPredicate,
            processNote: sanitizeText(row.processNote, 700),
            status: 'Draft',
            updatedAt: serverTimestamp(),
          }
        );
        count += 1;
      }
      await batch.commit();
    }
    return count;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function bulkFinalizeKokurikuler(
  project: KokurikulerProject,
  items: Array<{
    assessment: KokurikulerAssessment;
    dimensionScores: Record<string, KokurikulerScale>;
    processNote: string;
  }>
): Promise<number> {
  const path = `kokurikulerProjects/${project.id}/assessments`;
  try {
    const targets = items.filter((row) => {
      if (row.assessment.status === 'Final') return false;
      const cleanScores = sanitizeKokurikulerScores(project.dimensions, row.dimensionScores);
      return computeKokurikulerSummaryPredicate(project.dimensions, cleanScores) !== '-';
    });

    const chunkSize = 250;
    let count = 0;
    for (let start = 0; start < targets.length; start += chunkSize) {
      const chunk = targets.slice(start, start + chunkSize);
      const batch = writeBatch(db);
      for (const row of chunk) {
        const cleanScores = sanitizeKokurikulerScores(project.dimensions, row.dimensionScores);
        const overallPredicate = computeKokurikulerSummaryPredicate(project.dimensions, cleanScores);
        const note =
          row.processNote.trim() ||
          generateKokurikulerProcessNote(
            row.assessment.studentName,
            project.title,
            project.dimensions,
            cleanScores
          );
        batch.update(
          doc(db, 'kokurikulerProjects', project.id, 'assessments', row.assessment.id),
          {
            projectTitle: sanitizeText(project.title, 150),
            projectTheme: sanitizeText(project.theme, 100),
            phase: project.phase,
            dimensionScores: cleanScores,
            overallPredicate,
            processNote: sanitizeText(note, 700),
            status: 'Final',
            updatedAt: serverTimestamp(),
          }
        );
        count += 1;
      }
      await batch.commit();
    }
    return count;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function reopenKokurikulerByAdmin(
  projectId: string,
  assessmentId: string
): Promise<void> {
  const path = `kokurikulerProjects/${projectId}/assessments/${assessmentId}`;
  try {
    await updateDoc(doc(db, 'kokurikulerProjects', projectId, 'assessments', assessmentId), {
      status: 'Draft',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function removeKokurikulerAssessment(
  projectId: string,
  assessmentId: string
): Promise<void> {
  const path = `kokurikulerProjects/${projectId}/assessments/${assessmentId}`;
  try {
    await deleteDoc(doc(db, 'kokurikulerProjects', projectId, 'assessments', assessmentId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function removeKokurikulerAssessmentsBatch(
  projectId: string,
  assessmentIds: string[]
): Promise<number> {
  const uniqueIds = Array.from(new Set(assessmentIds.map((id) => id.trim()).filter(Boolean)));
  if (!projectId || uniqueIds.length === 0) return 0;

  const path = `kokurikulerProjects/${projectId}/assessments`;
  try {
    const chunkSize = 10;
    let deleted = 0;
    for (let start = 0; start < uniqueIds.length; start += chunkSize) {
      const chunk = uniqueIds.slice(start, start + chunkSize);
      const batch = writeBatch(db);
      for (const assessmentId of chunk) {
        batch.delete(doc(db, 'kokurikulerProjects', projectId, 'assessments', assessmentId));
        deleted += 1;
      }
      await batch.commit();
    }
    return deleted;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export type AdminResetScope = 'all' | 'assessments_only';

export interface AdminResetSummary {
  scope: AdminResetScope;
  deletedSessionEntries: number;
  deletedSessions: number;
  deletedEnrollments: number;
  deletedExtracurriculars: number;
  deletedKokurikulerAssessments: number;
  deletedKokurikulerProjects: number;
  deletedStudents: number;
  deletedClasses: number;
  deletedSubjects: number;
  deletedTeacherAssignments: number;
  unlinkedStudentAccounts: number;
  totalDeleted: number;
}

async function deleteDocRefsInSafeBatches(
  refs: Array<ReturnType<typeof doc>>,
  errorPath: string
): Promise<number> {
  if (refs.length === 0) return 0;
  const chunkSize = 15;
  const chunks: Array<Array<ReturnType<typeof doc>>> = [];
  for (let start = 0; start < refs.length; start += chunkSize) {
    chunks.push(refs.slice(start, start + chunkSize));
  }

  let deleted = 0;
  const concurrency = 4;
  try {
    for (let i = 0; i < chunks.length; i += concurrency) {
      const wave = chunks.slice(i, i + concurrency);
      const counts = await Promise.all(
        wave.map(async (chunk) => {
          const batch = writeBatch(db);
          for (const ref of chunk) {
            batch.delete(ref);
          }
          await batch.commit();
          return chunk.length;
        })
      );
      deleted += counts.reduce((sum, n) => sum + n, 0);
    }
    return deleted;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, errorPath);
  }
}

async function deleteEntireCollection(pathSegments: string[]): Promise<number> {
  const path = pathSegments.join('/');
  const colRef = collection(db, pathSegments[0], ...pathSegments.slice(1));
  let totalDeleted = 0;

  try {
    while (true) {
      const snap = await getDocs(query(colRef, limit(200)));
      if (snap.empty) break;
      const refs = snap.docs.map((d) => d.ref);
      const deleted = await deleteDocRefsInSafeBatches(refs, path);
      totalDeleted += deleted;
      if (snap.size < 200) break;
    }
    return totalDeleted;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

async function collectAllDocRefsPaginated(
  collectionName: string
): Promise<Array<QueryDocumentSnapshot<DocumentData>>> {
  const colRef = collection(db, collectionName);
  const allDocs: Array<QueryDocumentSnapshot<DocumentData>> = [];
  let cursor: QueryDocumentSnapshot<DocumentData> | null = null;

  try {
    while (true) {
      const q: Query<DocumentData> = cursor
        ? query(colRef, startAfter(cursor), limit(200))
        : query(colRef, limit(200));
      const snap: QuerySnapshot<DocumentData> = await getDocs(q);
      if (snap.empty) break;
      allDocs.push(...snap.docs);
      if (snap.size < 200) break;
      cursor = snap.docs[snap.docs.length - 1];
    }
    return allDocs;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, collectionName);
  }
}

export async function resetTrialDataBySuperAdmin(
  currentUser: UserProfile,
  scope: AdminResetScope = 'all'
): Promise<AdminResetSummary> {
  if (!currentUser || currentUser.role !== 'super_admin') {
    throw new Error(
      'Akses ditolak: Hanya role Super Admin yang memiliki hak untuk mereset data uji coba.'
    );
  }

  const summary: AdminResetSummary = {
    scope,
    deletedSessionEntries: 0,
    deletedSessions: 0,
    deletedEnrollments: 0,
    deletedExtracurriculars: 0,
    deletedKokurikulerAssessments: 0,
    deletedKokurikulerProjects: 0,
    deletedStudents: 0,
    deletedClasses: 0,
    deletedSubjects: 0,
    deletedTeacherAssignments: 0,
    unlinkedStudentAccounts: 0,
    totalDeleted: 0,
  };

  // 1. Management Ekstrakurikuler (children deleted bottom-up: entries -> sessions -> enrollments -> extracurriculars)
  const ekskulDocs = await collectAllDocRefsPaginated('extracurriculars');
  for (const ekskulDoc of ekskulDocs) {
    const ekskulId = ekskulDoc.id;
    try {
      const sessionDocs = await collectAllDocRefsPaginated(
        `extracurriculars/${ekskulId}/sessions`
      );
      for (const sessionDoc of sessionDocs) {
        summary.deletedSessionEntries += await deleteEntireCollection([
          'extracurriculars',
          ekskulId,
          'sessions',
          sessionDoc.id,
          'entries',
        ]);
      }
      summary.deletedSessions += await deleteDocRefsInSafeBatches(
        sessionDocs.map((d) => d.ref),
        `extracurriculars/${ekskulId}/sessions`
      );
      summary.deletedEnrollments += await deleteEntireCollection([
        'extracurriculars',
        ekskulId,
        'enrollments',
      ]);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `extracurriculars/${ekskulId}`);
    }
  }

  // Clean up any orphaned enrollment documents left from previously deleted extracurriculars
  try {
    while (true) {
      const orphanSnap = await getDocs(query(collectionGroup(db, 'enrollments'), limit(200)));
      if (orphanSnap.empty) break;
      const deleted = await deleteDocRefsInSafeBatches(
        orphanSnap.docs.map((d) => d.ref),
        'enrollments (collectionGroup)'
      );
      summary.deletedEnrollments += deleted;
      if (orphanSnap.size < 200) break;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, 'enrollments (collectionGroup)');
  }

  if (scope === 'all') {
    summary.deletedExtracurriculars = await deleteDocRefsInSafeBatches(
      ekskulDocs.map((d) => d.ref),
      'extracurriculars'
    );
  }

  // 2. Management Kokurikuler (children deleted bottom-up: assessments -> kokurikulerProjects)
  const projectDocs = await collectAllDocRefsPaginated('kokurikulerProjects');
  for (const projectDoc of projectDocs) {
    summary.deletedKokurikulerAssessments += await deleteEntireCollection([
      'kokurikulerProjects',
      projectDoc.id,
      'assessments',
    ]);
  }

  // Clean up any orphaned assessment documents left from previously deleted kokurikuler projects
  try {
    while (true) {
      const orphanSnap = await getDocs(query(collectionGroup(db, 'assessments'), limit(200)));
      if (orphanSnap.empty) break;
      const deleted = await deleteDocRefsInSafeBatches(
        orphanSnap.docs.map((d) => d.ref),
        'assessments (collectionGroup)'
      );
      summary.deletedKokurikulerAssessments += deleted;
      if (orphanSnap.size < 200) break;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, 'assessments (collectionGroup)');
  }

  if (scope === 'all') {
    summary.deletedKokurikulerProjects = await deleteDocRefsInSafeBatches(
      projectDocs.map((d) => d.ref),
      'kokurikulerProjects'
    );

    // 3. Master Input Data (Siswa, Kelas, Mapel, Penugasan Guru)
    summary.deletedStudents = await deleteEntireCollection(['students']);
    summary.deletedClasses = await deleteEntireCollection(['classes']);
    summary.deletedSubjects = await deleteEntireCollection(['subjects']);
    summary.deletedTeacherAssignments = await deleteEntireCollection(['teacherAssignments']);

    // 4. Unlink dangling studentId references on student user accounts without deleting accounts/roles
    try {
      const userDocs = await collectAllDocRefsPaginated('users');
      const linkedUsers = userDocs.filter((d) => {
        const sid = (d.data() as Partial<UserProfile>).studentId;
        return typeof sid === 'string' && sid.trim().length > 0;
      });
      const chunkSize = 15;
      for (let start = 0; start < linkedUsers.length; start += chunkSize) {
        const chunk = linkedUsers.slice(start, start + chunkSize);
        const batch = writeBatch(db);
        for (const uDoc of chunk) {
          batch.update(uDoc.ref, {
            studentId: '',
            updatedAt: serverTimestamp(),
          });
          summary.unlinkedStudentAccounts += 1;
        }
        await batch.commit();
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, 'users');
    }

    // 5. Reset school_profile.seeded flag while preserving school identity
    const existingSetting = await fetchSchoolSetting();
    if (existingSetting && existingSetting.seeded) {
      await saveSchoolSetting(currentUser.uid, {
        schoolName: existingSetting.schoolName,
        npsn: existingSetting.npsn,
        principalName: existingSetting.principalName,
        principalNbm: existingSetting.principalNbm || '',
        coordinatorName: existingSetting.coordinatorName || '',
        coordinatorNbm: existingSetting.coordinatorNbm || '',
        curriculumManagerName: existingSetting.curriculumManagerName || '',
        curriculumManagerNbm: existingSetting.curriculumManagerNbm || '',
        address: existingSetting.address || '',
        phone: existingSetting.phone || '',
        email: existingSetting.email || '',
        website: existingSetting.website || '',
        seeded: false,
      });
    }
  }

  summary.totalDeleted =
    summary.deletedSessionEntries +
    summary.deletedSessions +
    summary.deletedEnrollments +
    summary.deletedExtracurriculars +
    summary.deletedKokurikulerAssessments +
    summary.deletedKokurikulerProjects +
    summary.deletedStudents +
    summary.deletedClasses +
    summary.deletedSubjects +
    summary.deletedTeacherAssignments;

  return summary;
}

export const resetAllInputDataByAdmin = resetTrialDataBySuperAdmin;


