# Security Specification & Hardened Rules Audit

## 1. Data Invariants
1. **Identity & Privilege Isolation**: No user may create or update their `/users/{userId}` document with `role: 'super_admin'`, `role: 'admin'`, or `isApprovedStaff: true` unless executed by an authorized admin (`isSuperAdmin()` for `'super_admin'`; `isAdmin()` for `'admin'` and staff approval). Only `isSuperAdmin()` may assign `'super_admin'` or modify/delete a `'super_admin'` account or reset trial/sample data in the application.
2. **PII Isolation**: `/users/{userId}` documents contain `email` and are strictly readable only by the document owner (`userId == request.auth.uid`) or verified Admin (`isAdmin()`).
3. **Master Gate Relational Sync**: Every subcollection document under `/extracurriculars/{ekskulId}` (`enrollments`, `sessions`, `entries`) and `/kokurikulerProjects/{projectId}` (`assessments`) MUST verify parent ownership/assignment (`pembinaUid`/`facilitatorUid` or email) or `isAdmin()`/`isExtracurricularDivision()` via `get()`.
4. **Terminal State Locking**: An enrollment or Kokurikuler assessment with `status == 'Final'` cannot be modified or deleted by non-admin/coordinator users; only `isAdmin()` or `isExtracurricularDivision()` may reopen or adjust a finalized grade.
5. **Temporal Integrity & Immutability**: All `createdAt` and `updatedAt` fields MUST equal `request.time` on creation, `updatedAt == request.time` on update, and `createdAt` + `createdByUid` remain immutable.
6. **Verified Auth & Strict Key Allowlisting**: All writes require `request.auth != null && request.auth.token.email_verified == true`. All writes validate exact key sets (`hasAll` + `hasOnly` on create, `affectedKeys().hasOnly(...)` on update) and enforce string `.size()` bounds and ID regex `^[a-zA-Z0-9_\-]+$`.

## 2. "Dirty Dozen" Adversarial Payloads (Must All Return PERMISSION_DENIED)
1. **Privilege Self-Escalation on Create**: Non-admin POST to `/users/{myUid}` with `role: "admin"` or `"super_admin"`, `isApprovedStaff: true`.
2. **Role Tampering on Update**: Pembina or Admin Sekolah PATCH to `/users/{targetUid}` changing `role` to `"super_admin"`, or Admin Sekolah modifying a `"super_admin"` profile.
3. **Cross-User PII Read**: Pembina A GET/LIST on `/users/{pembinaB_Uid}` attempting to scrape emails.
4. **Unverified Email Spoofing**: Request with `email: "nurawansetiadi52@admin.sd.belajar.id"` and `email_verified: false`.
5. **Shadow Field Injection**: Create `/students/{id}` containing extra ghost field `isScholarship: true`.
6. **ID Poisoning**: Create `/students/invalid..id$$1500chars` failing `isValidId()`.
7. **Orphaned Enrollment**: Create `/extracurriculars/nonexistent/enrollments/{id}` or referencing nonexistent `studentId`.
8. **Cross-Coach Tampering**: Pembina A attempting to update an enrollment inside Pembina B's `/extracurriculars/{ekskulB}/enrollments/{id}`.
9. **Terminal Finalization Bypass**: Pembina updating `finalScore` or `predicate` on an enrollment whose existing `status == "Final"`.
10. **Client-Forged Timestamp**: Create `/extracurriculars/{id}` with `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time`.
11. **Out-of-Bounds Score Poisoning**: Update enrollment with `scorePractice: 150` or `predicate: "S+"`.
12. **Unscoped Collection Scraping**: Non-admin `LIST` on `/students` without matching `createdByUid == uid` or `isApprovedStaff()`.
