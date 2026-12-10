-- When each Certificate of a Registration was issued and withdrawn (ADR 0011).
-- One trigger maintains them from the certificate links, so PDF generation,
-- regeneration and the Organizer's "remove certificate" need no change.
ALTER TABLE "public"."CourseEnrollment"
  ADD COLUMN "achievementCertificateIssuedAt" timestamptz,
  ADD COLUMN "achievementCertificateWithdrawnAt" timestamptz,
  ADD COLUMN "attendanceCertificateIssuedAt" timestamptz,
  ADD COLUMN "attendanceCertificateWithdrawnAt" timestamptz;

-- Backfill (ADR 0011): Certificates issued before this migration get an
-- approximate IssuedAt, so a later account deletion, which clears the links,
-- cannot erase the fact that they were issued. The date is the Course's
-- project submission deadline, else the Program's default, else the end of
-- the Course's last Session, else when the Registration was last changed.
UPDATE "public"."CourseEnrollment" ce
SET "achievementCertificateIssuedAt" = CASE
      WHEN NULLIF(ce."achievementCertificateURL", '') IS NOT NULL
      THEN COALESCE(d."issuedAt", ce."updated_at") END,
    "attendanceCertificateIssuedAt" = CASE
      WHEN NULLIF(ce."attendanceCertificateURL", '') IS NOT NULL
      THEN COALESCE(d."issuedAt", ce."updated_at") END
FROM (
  SELECT c."id" AS "courseId",
         COALESCE(
           c."projectSubmissionDeadline",
           p."defaultProjectSubmissionDeadline",
           (SELECT max(s."endDateTime") FROM "public"."Session" s WHERE s."courseId" = c."id")
         ) AS "issuedAt"
  FROM "public"."Course" c
  LEFT JOIN "public"."Program" p ON p."id" = c."programId"
) d
WHERE d."courseId" = ce."courseId"
  AND (NULLIF(ce."achievementCertificateURL", '') IS NOT NULL
       OR NULLIF(ce."attendanceCertificateURL", '') IS NOT NULL);

COMMENT ON COLUMN "public"."CourseEnrollment"."achievementCertificateIssuedAt" IS E'When the current or last achievement certificate was first issued; kept on regeneration and withdrawal. Set by a trigger.';
COMMENT ON COLUMN "public"."CourseEnrollment"."achievementCertificateWithdrawnAt" IS E'When the achievement certificate was removed; cleared when it is issued again. Account deletion does not set it. Set by a trigger.';
COMMENT ON COLUMN "public"."CourseEnrollment"."attendanceCertificateIssuedAt" IS E'When the current or last attendance certificate was first issued; kept on regeneration and withdrawal. Set by a trigger.';
COMMENT ON COLUMN "public"."CourseEnrollment"."attendanceCertificateWithdrawnAt" IS E'When the attendance certificate was removed; cleared when it is issued again. Account deletion does not set it. Set by a trigger.';

CREATE OR REPLACE FUNCTION "public"."record_certificate_issue_and_withdrawal"()
RETURNS TRIGGER AS $$
DECLARE
  had_achievement_link boolean := TG_OP = 'UPDATE' AND NULLIF(OLD."achievementCertificateURL", '') IS NOT NULL;
  has_achievement_link boolean := NULLIF(NEW."achievementCertificateURL", '') IS NOT NULL;
  had_attendance_link boolean := TG_OP = 'UPDATE' AND NULLIF(OLD."attendanceCertificateURL", '') IS NOT NULL;
  has_attendance_link boolean := NULLIF(NEW."attendanceCertificateURL", '') IS NOT NULL;
  account_deleted boolean;
BEGIN
  -- Issued (first time, or again after a withdrawal). Regeneration keeps both.
  IF has_achievement_link AND NOT had_achievement_link
     AND (NEW."achievementCertificateIssuedAt" IS NULL OR NEW."achievementCertificateWithdrawnAt" IS NOT NULL) THEN
    NEW."achievementCertificateIssuedAt" := now();
    NEW."achievementCertificateWithdrawnAt" := NULL;
  END IF;
  IF has_attendance_link AND NOT had_attendance_link
     AND (NEW."attendanceCertificateIssuedAt" IS NULL OR NEW."attendanceCertificateWithdrawnAt" IS NOT NULL) THEN
    NEW."attendanceCertificateIssuedAt" := now();
    NEW."attendanceCertificateWithdrawnAt" := NULL;
  END IF;

  -- Withdrawn, unless the links are cleared by account deletion, which marks
  -- the user DELETED first in the same transaction.
  IF (had_achievement_link AND NOT has_achievement_link) OR (had_attendance_link AND NOT has_attendance_link) THEN
    SELECT "status" = 'DELETED' INTO account_deleted FROM "public"."User" WHERE "id" = NEW."userId";
    IF NOT COALESCE(account_deleted, false) THEN
      IF had_achievement_link AND NOT has_achievement_link THEN
        NEW."achievementCertificateWithdrawnAt" := now();
      END IF;
      IF had_attendance_link AND NOT has_attendance_link THEN
        NEW."attendanceCertificateWithdrawnAt" := now();
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "record_certificate_issue_and_withdrawal"
BEFORE INSERT OR UPDATE OF "achievementCertificateURL", "attendanceCertificateURL" ON "public"."CourseEnrollment"
FOR EACH ROW
EXECUTE PROCEDURE "public"."record_certificate_issue_and_withdrawal"();

COMMENT ON TRIGGER "record_certificate_issue_and_withdrawal" ON "public"."CourseEnrollment"
IS 'Maintains the four certificate IssuedAt/WithdrawnAt timestamps from the certificate links (ADR 0011).';
