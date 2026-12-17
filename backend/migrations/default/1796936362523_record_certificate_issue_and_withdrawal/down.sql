DROP TRIGGER IF EXISTS "record_certificate_issue_and_withdrawal" ON "public"."CourseEnrollment";
DROP FUNCTION IF EXISTS "public"."record_certificate_issue_and_withdrawal"();
ALTER TABLE "public"."CourseEnrollment"
  DROP COLUMN IF EXISTS "achievementCertificateIssuedAt",
  DROP COLUMN IF EXISTS "achievementCertificateWithdrawnAt",
  DROP COLUMN IF EXISTS "attendanceCertificateIssuedAt",
  DROP COLUMN IF EXISTS "attendanceCertificateWithdrawnAt";
