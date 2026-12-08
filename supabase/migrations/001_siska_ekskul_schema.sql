-- =============================================================================
-- Sistem Informasi Penilaian Ekstrakurikuler Sekolah (SiskaEkskul)
-- Normalized PostgreSQL / Supabase Schema + Relations + Row Level Security (RLS)
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- -----------------------------------------------------------------------------
-- 1. Custom Enum Types
-- -----------------------------------------------------------------------------
DO $$ BEGIN
  CREATE TYPE public.user_role AS ENUM ('admin', 'guru', 'siswa');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE public.semester_type AS ENUM ('Ganjil', 'Genap');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE public.grade_predicate AS ENUM ('Sangat Baik', 'Baik', 'Cukup', 'Kurang');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- -----------------------------------------------------------------------------
-- 2. Tables & Normalized Relations
-- -----------------------------------------------------------------------------

-- 2.1 Profiles (linked 1:1 to Supabase auth.users)
CREATE TABLE IF NOT EXISTS public.profiles (
  id          UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name   TEXT NOT NULL CHECK (char_length(trim(full_name)) BETWEEN 1 AND 120),
  nip_nis     TEXT NOT NULL UNIQUE CHECK (char_length(trim(nip_nis)) BETWEEN 1 AND 40),
  role        public.user_role NOT NULL DEFAULT 'siswa',
  avatar_url  TEXT NOT NULL DEFAULT '',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2.2 Academic Years & Semesters
CREATE TABLE IF NOT EXISTS public.academic_years (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  year_name   TEXT NOT NULL CHECK (char_length(trim(year_name)) BETWEEN 4 AND 20),
  semester    public.semester_type NOT NULL,
  is_active   BOOLEAN NOT NULL DEFAULT false,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_academic_year_semester UNIQUE (year_name, semester)
);

-- Enforce at most one active academic year/semester at a time
CREATE UNIQUE INDEX IF NOT EXISTS uq_single_active_academic_year
  ON public.academic_years (is_active)
  WHERE is_active = true;

-- 2.3 Classes (per academic year)
CREATE TABLE IF NOT EXISTS public.classes (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  class_name       TEXT NOT NULL CHECK (char_length(trim(class_name)) BETWEEN 1 AND 30),
  grade_level      TEXT NOT NULL CHECK (char_length(trim(grade_level)) BETWEEN 1 AND 20),
  academic_year_id UUID NOT NULL REFERENCES public.academic_years(id) ON DELETE RESTRICT,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_class_per_year UNIQUE (class_name, academic_year_id)
);

-- 2.4 Subjects (Mata Pelajaran)
CREATE TABLE IF NOT EXISTS public.subjects (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  subject_code TEXT NOT NULL UNIQUE CHECK (char_length(trim(subject_code)) BETWEEN 1 AND 20),
  subject_name TEXT NOT NULL CHECK (char_length(trim(subject_name)) BETWEEN 1 AND 100),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2.5 Extracurriculars
CREATE TABLE IF NOT EXISTS public.extracurriculars (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name          TEXT NOT NULL UNIQUE CHECK (char_length(trim(name)) BETWEEN 1 AND 100),
  category      TEXT NOT NULL CHECK (char_length(trim(category)) BETWEEN 1 AND 50),
  schedule_day  TEXT NOT NULL CHECK (char_length(trim(schedule_day)) BETWEEN 1 AND 30),
  schedule_time TEXT NOT NULL CHECK (char_length(trim(schedule_time)) BETWEEN 1 AND 40),
  description   TEXT NOT NULL DEFAULT '',
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2.6 Teacher Assignments (Many-to-Many: 1 Guru <-> Banyak Mapel <-> Banyak Kelas)
CREATE TABLE IF NOT EXISTS public.teacher_assignments (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  teacher_id       UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  subject_id       UUID NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
  class_id         UUID NOT NULL REFERENCES public.classes(id) ON DELETE CASCADE,
  academic_year_id UUID NOT NULL REFERENCES public.academic_years(id) ON DELETE CASCADE,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_teacher_subject_class_year
    UNIQUE (teacher_id, subject_id, class_id, academic_year_id)
);

-- 2.7 Extracurricular Mentors (Many-to-Many: Pembina <-> Ekstrakurikuler)
CREATE TABLE IF NOT EXISTS public.extracurricular_mentors (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  teacher_id         UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  extracurricular_id UUID NOT NULL REFERENCES public.extracurriculars(id) ON DELETE CASCADE,
  academic_year_id   UUID NOT NULL REFERENCES public.academic_years(id) ON DELETE CASCADE,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_mentor_ekskul_year
    UNIQUE (teacher_id, extracurricular_id, academic_year_id)
);

-- 2.8 Student Classes (Penempatan Siswa di Kelas per Tahun Ajaran)
CREATE TABLE IF NOT EXISTS public.student_classes (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id       UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  class_id         UUID NOT NULL REFERENCES public.classes(id) ON DELETE RESTRICT,
  academic_year_id UUID NOT NULL REFERENCES public.academic_years(id) ON DELETE CASCADE,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_student_class_per_year UNIQUE (student_id, academic_year_id)
);

-- 2.9 Extracurricular Enrollments (Keanggotaan Siswa di Ekstrakurikuler)
CREATE TABLE IF NOT EXISTS public.extracurricular_enrollments (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id         UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  extracurricular_id UUID NOT NULL REFERENCES public.extracurriculars(id) ON DELETE RESTRICT,
  academic_year_id   UUID NOT NULL REFERENCES public.academic_years(id) ON DELETE CASCADE,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_student_ekskul_year
    UNIQUE (student_id, extracurricular_id, academic_year_id)
);

-- 2.10 Extracurricular Grades & Attendance Summary
CREATE TABLE IF NOT EXISTS public.extracurricular_grades (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  enrollment_id    UUID NOT NULL UNIQUE REFERENCES public.extracurricular_enrollments(id) ON DELETE CASCADE,
  attendance_count INTEGER NOT NULL DEFAULT 0 CHECK (attendance_count >= 0),
  sick_count       INTEGER NOT NULL DEFAULT 0 CHECK (sick_count >= 0),
  permission_count INTEGER NOT NULL DEFAULT 0 CHECK (permission_count >= 0),
  alpha_count      INTEGER NOT NULL DEFAULT 0 CHECK (alpha_count >= 0),
  predicate        public.grade_predicate NOT NULL DEFAULT 'Baik',
  score            NUMERIC(5,2) NULL CHECK (score IS NULL OR (score >= 0 AND score <= 100)),
  description      TEXT NOT NULL DEFAULT '',
  updated_by       UUID NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- -----------------------------------------------------------------------------
-- 3. Performance Indexes
-- -----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_profiles_role ON public.profiles(role);
CREATE INDEX IF NOT EXISTS idx_classes_academic_year ON public.classes(academic_year_id);
CREATE INDEX IF NOT EXISTS idx_teacher_assignments_teacher ON public.teacher_assignments(teacher_id, academic_year_id);
CREATE INDEX IF NOT EXISTS idx_teacher_assignments_class ON public.teacher_assignments(class_id, academic_year_id);
CREATE INDEX IF NOT EXISTS idx_mentors_teacher ON public.extracurricular_mentors(teacher_id, academic_year_id);
CREATE INDEX IF NOT EXISTS idx_mentors_ekskul ON public.extracurricular_mentors(extracurricular_id, academic_year_id);
CREATE INDEX IF NOT EXISTS idx_student_classes_class ON public.student_classes(class_id, academic_year_id);
CREATE INDEX IF NOT EXISTS idx_enrollments_student ON public.extracurricular_enrollments(student_id, academic_year_id);
CREATE INDEX IF NOT EXISTS idx_enrollments_ekskul ON public.extracurricular_enrollments(extracurricular_id, academic_year_id);

-- -----------------------------------------------------------------------------
-- 4. Triggers (Timestamps & Auth Profile Bootstrap)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_academic_years_updated_at ON public.academic_years;
CREATE TRIGGER trg_academic_years_updated_at
  BEFORE UPDATE ON public.academic_years
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_classes_updated_at ON public.classes;
CREATE TRIGGER trg_classes_updated_at
  BEFORE UPDATE ON public.classes
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_subjects_updated_at ON public.subjects;
CREATE TRIGGER trg_subjects_updated_at
  BEFORE UPDATE ON public.subjects
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_extracurriculars_updated_at ON public.extracurriculars;
CREATE TRIGGER trg_extracurriculars_updated_at
  BEFORE UPDATE ON public.extracurriculars
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_grades_updated_at ON public.extracurricular_grades;
CREATE TRIGGER trg_grades_updated_at
  BEFORE UPDATE ON public.extracurricular_grades
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 5. Security Helper Functions for RLS
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS public.user_role
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role FROM public.profiles WHERE id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND role = 'admin'
  );
$$;

CREATE OR REPLACE FUNCTION public.is_mentor_of_enrollment(target_enrollment_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.extracurricular_enrollments ee
    JOIN public.extracurricular_mentors em
      ON em.extracurricular_id = ee.extracurricular_id
     AND em.academic_year_id = ee.academic_year_id
    WHERE ee.id = target_enrollment_id
      AND em.teacher_id = auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION public.can_teacher_view_student(target_student_id UUID, target_year_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    -- Guru mengajar di kelas tempat siswa berada
    SELECT 1
    FROM public.student_classes sc
    JOIN public.teacher_assignments ta
      ON ta.class_id = sc.class_id
     AND ta.academic_year_id = sc.academic_year_id
    WHERE sc.student_id = target_student_id
      AND sc.academic_year_id = target_year_id
      AND ta.teacher_id = auth.uid()
  )
  OR EXISTS (
    -- Pembina membina ekstrakurikuler yang diikuti siswa
    SELECT 1
    FROM public.extracurricular_enrollments ee
    JOIN public.extracurricular_mentors em
      ON em.extracurricular_id = ee.extracurricular_id
     AND em.academic_year_id = ee.academic_year_id
    WHERE ee.student_id = target_student_id
      AND ee.academic_year_id = target_year_id
      AND em.teacher_id = auth.uid()
  );
$$;

-- -----------------------------------------------------------------------------
-- 6. Row Level Security (RLS) Policies
-- -----------------------------------------------------------------------------
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.academic_years ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.classes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subjects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.extracurriculars ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.teacher_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.extracurricular_mentors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_classes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.extracurricular_enrollments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.extracurricular_grades ENABLE ROW LEVEL SECURITY;

-- 6.1 profiles
CREATE POLICY "profiles_select_policy" ON public.profiles
  FOR SELECT TO authenticated
  USING (
    public.is_admin()
    OR id = auth.uid()
    OR (
      public.current_user_role() = 'guru'
      AND (
        role = 'guru'
        OR EXISTS (
          SELECT 1 FROM public.academic_years ay
          WHERE ay.is_active = true
            AND public.can_teacher_view_student(profiles.id, ay.id)
        )
      )
    )
  );

CREATE POLICY "profiles_admin_insert" ON public.profiles
  FOR INSERT TO authenticated
  WITH CHECK (public.is_admin());

CREATE POLICY "profiles_update_policy" ON public.profiles
  FOR UPDATE TO authenticated
  USING (public.is_admin() OR id = auth.uid())
  WITH CHECK (
    public.is_admin()
    OR (
      id = auth.uid()
      AND role = (SELECT p.role FROM public.profiles p WHERE p.id = auth.uid())
    )
  );

CREATE POLICY "profiles_admin_delete" ON public.profiles
  FOR DELETE TO authenticated
  USING (public.is_admin());

-- 6.2 academic_years (Read for authenticated, Write for admin)
CREATE POLICY "academic_years_select" ON public.academic_years
  FOR SELECT TO authenticated
  USING (true);

CREATE POLICY "academic_years_admin_write" ON public.academic_years
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- 6.3 classes
CREATE POLICY "classes_select" ON public.classes
  FOR SELECT TO authenticated
  USING (
    public.is_admin()
    OR public.current_user_role() = 'guru'
    OR EXISTS (
      SELECT 1 FROM public.student_classes sc
      WHERE sc.class_id = classes.id AND sc.student_id = auth.uid()
    )
  );

CREATE POLICY "classes_admin_write" ON public.classes
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- 6.4 subjects
CREATE POLICY "subjects_select" ON public.subjects
  FOR SELECT TO authenticated
  USING (public.is_admin() OR public.current_user_role() = 'guru');

CREATE POLICY "subjects_admin_write" ON public.subjects
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- 6.5 extracurriculars (Schedules readable by all authenticated users)
CREATE POLICY "extracurriculars_select" ON public.extracurriculars
  FOR SELECT TO authenticated
  USING (true);

CREATE POLICY "extracurriculars_admin_write" ON public.extracurriculars
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- 6.6 teacher_assignments
CREATE POLICY "teacher_assignments_select" ON public.teacher_assignments
  FOR SELECT TO authenticated
  USING (public.is_admin() OR teacher_id = auth.uid());

CREATE POLICY "teacher_assignments_admin_write" ON public.teacher_assignments
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- 6.7 extracurricular_mentors
CREATE POLICY "extracurricular_mentors_select" ON public.extracurricular_mentors
  FOR SELECT TO authenticated
  USING (public.is_admin() OR teacher_id = auth.uid() OR public.current_user_role() = 'siswa');

CREATE POLICY "extracurricular_mentors_admin_write" ON public.extracurricular_mentors
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- 6.8 student_classes
CREATE POLICY "student_classes_select" ON public.student_classes
  FOR SELECT TO authenticated
  USING (
    public.is_admin()
    OR student_id = auth.uid()
    OR (
      public.current_user_role() = 'guru'
      AND public.can_teacher_view_student(student_id, academic_year_id)
    )
  );

CREATE POLICY "student_classes_admin_write" ON public.student_classes
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- 6.9 extracurricular_enrollments
CREATE POLICY "enrollments_select" ON public.extracurricular_enrollments
  FOR SELECT TO authenticated
  USING (
    public.is_admin()
    OR student_id = auth.uid()
    OR (
      public.current_user_role() = 'guru'
      AND public.can_teacher_view_student(student_id, academic_year_id)
    )
  );

CREATE POLICY "enrollments_write" ON public.extracurricular_enrollments
  FOR ALL TO authenticated
  USING (
    public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.extracurricular_mentors em
      WHERE em.extracurricular_id = extracurricular_enrollments.extracurricular_id
        AND em.academic_year_id = extracurricular_enrollments.academic_year_id
        AND em.teacher_id = auth.uid()
    )
  )
  WITH CHECK (
    public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.extracurricular_mentors em
      WHERE em.extracurricular_id = extracurricular_enrollments.extracurricular_id
        AND em.academic_year_id = extracurricular_enrollments.academic_year_id
        AND em.teacher_id = auth.uid()
    )
  );

-- 6.10 extracurricular_grades
CREATE POLICY "grades_select" ON public.extracurricular_grades
  FOR SELECT TO authenticated
  USING (
    public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.extracurricular_enrollments ee
      WHERE ee.id = extracurricular_grades.enrollment_id
        AND (
          ee.student_id = auth.uid()
          OR (
            public.current_user_role() = 'guru'
            AND public.can_teacher_view_student(ee.student_id, ee.academic_year_id)
          )
        )
    )
  );

CREATE POLICY "grades_insert_mentor_or_admin" ON public.extracurricular_grades
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_admin()
    OR public.is_mentor_of_enrollment(enrollment_id)
  );

CREATE POLICY "grades_update_mentor_or_admin" ON public.extracurricular_grades
  FOR UPDATE TO authenticated
  USING (
    public.is_admin()
    OR public.is_mentor_of_enrollment(enrollment_id)
  )
  WITH CHECK (
    public.is_admin()
    OR (
      public.is_mentor_of_enrollment(enrollment_id)
      AND updated_by = auth.uid()
    )
  );

CREATE POLICY "grades_delete_admin" ON public.extracurricular_grades
  FOR DELETE TO authenticated
  USING (public.is_admin());
