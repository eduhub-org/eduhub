-- The user's decisions on Ticket refunds (follow-ups to #2338).

-- 1. Whether money was taken for an enrollment: its own paid invoice (courses
-- without a Ticket) or a Ticket worth more than 0 in an Order whose invoice is
-- paid or being collected by direct debit (ISSUED: the places are confirmed and
-- the money is on its way, so cancelling is the organizers' decision too). The
-- participant guard uses it, so a paid Ticket is never cancelled by its holder
-- but goes to the organizers as a cancellation request; the course page reads
-- it as the computed field CourseEnrollment.isPaid.
CREATE FUNCTION "public"."course_enrollment_is_paid"(enrollment_row "public"."CourseEnrollment")
RETURNS boolean
LANGUAGE sql
STABLE
AS $$
  SELECT EXISTS (
    SELECT 1 FROM "public"."Invoice"
    WHERE "courseEnrollmentId" = enrollment_row."id" AND status = 'PAID'
  ) OR (
    enrollment_row."orderId" IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM "public"."Invoice"
      WHERE "orderId" = enrollment_row."orderId" AND status IN ('PAID', 'ISSUED')
    )
    AND (
      COALESCE(enrollment_row."priceAtPurchase", 0) > 0
      OR EXISTS (
        SELECT 1 FROM "public"."CourseEnrollmentTicketAddon" a
        WHERE a."courseEnrollmentId" = enrollment_row."id"
          AND a."orderId" = enrollment_row."orderId"
          AND a."priceAtPurchase" > 0
      )
    )
  );
$$;
COMMENT ON FUNCTION "public"."course_enrollment_is_paid"("public"."CourseEnrollment") IS
  E'Whether money was taken for this enrollment: its own paid invoice, or a paid Ticket of an Order whose invoice is paid or being collected.';

CREATE OR REPLACE FUNCTION "public"."course_enrollment_guard_participant_changes"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  session json;
  caller_role text;
  caller_id text;
  berlin_today date;
  course_row record;
  active_count bigint;
BEGIN
  session := NULLIF(current_setting('hasura.user', true), '')::json;
  caller_role := session ->> 'x-hasura-role';
  caller_id := lower(session ->> 'x-hasura-user-id');

  IF caller_role IS NULL OR caller_role IN ('admin', 'org_admin') THEN
    RETURN NEW;
  END IF;

  IF caller_role = 'instructor' AND EXISTS (
    SELECT 1 FROM "public"."CourseInstructor"
    WHERE "courseId" = NEW."courseId" AND "userId"::text = caller_id
  ) THEN
    IF TG_OP = 'UPDATE'
       AND NEW."motivationLetter" IS DISTINCT FROM OLD."motivationLetter"
       AND NEW."userId"::text IS DISTINCT FROM caller_id THEN
      RAISE EXCEPTION 'A motivation letter can only be changed by its author'
        USING ERRCODE = 'check_violation', HINT = 'enrollment_guard';
    END IF;
    RETURN NEW;
  END IF;

  IF caller_id IS NULL OR NEW."userId"::text IS DISTINCT FROM caller_id THEN
    RAISE EXCEPTION 'Participants can only change their own enrollment'
      USING ERRCODE = 'check_violation', HINT = 'enrollment_guard';
  END IF;

  berlin_today := (now() AT TIME ZONE 'Europe/Berlin')::date;

  IF TG_OP = 'INSERT' THEN
    IF NEW."motivationRating" IS DISTINCT FROM 'UNRATED' OR NEW."invitationExpirationDate" IS NOT NULL
       OR NEW."cancellationRequestedAt" IS NOT NULL OR NEW."cancellationRequestReason" IS NOT NULL THEN
      RAISE EXCEPTION 'Participants cannot set rating, invitation deadline or a cancellation request when registering'
        USING ERRCODE = 'check_violation', HINT = 'enrollment_guard';
    END IF;
  ELSE
    IF NEW."motivationRating" IS DISTINCT FROM OLD."motivationRating"
       OR (NEW."invitationExpirationDate" IS DISTINCT FROM OLD."invitationExpirationDate"
           AND NEW."invitationExpirationDate" IS NOT NULL) THEN
      RAISE EXCEPTION 'Participants cannot change rating or invitation deadline'
        USING ERRCODE = 'check_violation', HINT = 'enrollment_guard';
    END IF;

    -- Anything but a re-registration after a cancellation.
    IF NOT (OLD.status = 'CANCELLED' AND NEW.status IS DISTINCT FROM OLD.status) THEN
      IF NEW."motivationLetter" IS DISTINCT FROM OLD."motivationLetter"
         OR (OLD."termsAcceptedAt" IS NOT NULL
             AND NEW."termsAcceptedAt" IS DISTINCT FROM OLD."termsAcceptedAt") THEN
        RAISE EXCEPTION 'Participants cannot change motivation letter or terms acceptance here'
          USING ERRCODE = 'check_violation', HINT = 'enrollment_guard';
      END IF;

      IF NEW."cancellationRequestedAt" IS DISTINCT FROM OLD."cancellationRequestedAt"
         OR NEW."cancellationRequestReason" IS DISTINCT FROM OLD."cancellationRequestReason" THEN
        IF OLD."cancellationRequestedAt" IS NOT NULL
           OR NEW."cancellationRequestedAt" IS NULL
           OR NEW.status IS DISTINCT FROM OLD.status
           OR OLD.status NOT IN ('APPLIED', 'WAITLIST', 'INVITED', 'CONFIRMED', 'REGISTERED')
           OR NOT "public"."course_enrollment_is_paid"(OLD) THEN
          RAISE EXCEPTION 'A cancellation can be requested once, for a paid enrollment'
            USING ERRCODE = 'check_violation', HINT = 'enrollment_guard';
        END IF;
        NEW."cancellationRequestedAt" := now();
        NEW."cancellationRequestReason" := NULLIF(left(btrim(NEW."cancellationRequestReason"), 2000), '');
      END IF;

      IF NEW.status IS NOT DISTINCT FROM OLD.status THEN
        RETURN NEW;
      END IF;

      IF NEW.status IN ('CANCELLED', 'ABORTED')
         AND OLD.status IN ('APPLIED', 'WAITLIST', 'INVITED', 'CONFIRMED', 'REGISTERED') THEN
        IF "public"."course_enrollment_is_paid"(OLD) THEN
          RAISE EXCEPTION 'A paid enrollment is cancelled through the organizer'
            USING ERRCODE = 'check_violation', HINT = 'enrollment_guard';
        END IF;
        RETURN NEW;
      END IF;

      -- On a paid course an invitation is accepted by paying: the Stripe
      -- webhook confirms it, never the participant.
      IF OLD.status = 'INVITED' AND NEW.status = 'CONFIRMED'
         AND OLD."invitationExpirationDate" >= berlin_today
         AND NOT EXISTS (
           SELECT 1 FROM "public"."Course"
           WHERE id = NEW."courseId"
             AND "registrationType" IN ('DIRECT_CONFIRMATION_AND_PAYMENT', 'DIRECT_WITH_INPUT_AND_PAYMENT')
         ) THEN
        RETURN NEW;
      END IF;

      RAISE EXCEPTION 'Participants cannot change an enrollment from % to %', OLD.status, NEW.status
        USING ERRCODE = 'check_violation', HINT = 'enrollment_guard';
    END IF;
  END IF;

  -- Entering the course: a new registration or one after a cancellation. A
  -- request from the earlier participation does not carry over.
  IF TG_OP = 'UPDATE' THEN
    NEW."cancellationRequestedAt" := NULL;
    NEW."cancellationRequestReason" := NULL;
  END IF;

  SELECT "registrationType", "applicationEnd", "maxParticipants"
    INTO course_row
    FROM "public"."Course"
    WHERE id = NEW."courseId";

  IF course_row."applicationEnd" IS NULL OR course_row."applicationEnd" < berlin_today THEN
    RAISE EXCEPTION 'Registration for this course is closed'
      USING ERRCODE = 'check_violation', HINT = 'enrollment_guard';
  END IF;

  IF NEW.status = 'WAITLIST' THEN
    RETURN NEW;
  END IF;

  IF NEW.status = 'APPLIED' AND course_row."registrationType" = 'APPROVAL_WITH_INPUT' THEN
    RETURN NEW;
  END IF;

  IF NEW.status = 'CONFIRMED'
     AND course_row."registrationType" IN ('DIRECT_CONFIRMATION', 'DIRECT_WITH_INPUT') THEN
    IF course_row."maxParticipants" IS NOT NULL THEN
      -- Serialize registrations for the same course until commit, or two
      -- concurrent ones could both see the last free place. An advisory lock
      -- rather than FOR UPDATE on the Course row, so organizers editing the
      -- course are not blocked by it.
      PERFORM pg_advisory_xact_lock(hashtext('CourseEnrollmentCapacity'), NEW."courseId");
      -- Places held (as course_active_participant_count) plus the places
      -- reserved for the waitlist (as course_waitlist_count): a free place goes
      -- to the waitlist first, through the organizer. This row is in neither
      -- count, being new or CANCELLED.
      SELECT COUNT(*) INTO active_count
        FROM "public"."CourseEnrollment"
        WHERE "courseId" = NEW."courseId"
          AND status IN ('CONFIRMED', 'INVITED', 'REGISTERED', 'WAITLIST')
          AND NOT "isTest";
      IF active_count >= course_row."maxParticipants" THEN
        RAISE EXCEPTION 'This course is full'
          USING ERRCODE = 'check_violation', HINT = 'enrollment_guard';
      END IF;
    END IF;
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'Participants cannot register for this course with status %', NEW.status
    USING ERRCODE = 'check_violation', HINT = 'enrollment_guard';
END;
$$;

-- 2. The buyer notice now goes out for any cancellation of a Ticket bought for
-- someone else, so it no longer says who cancelled; a refund comes with its own
-- credit note mail.
UPDATE "public"."MailTemplateType"
SET "comment" = 'Mail to the buyer when a Ticket they bought for someone else is cancelled'
WHERE "value" = 'TICKET_CANCELLED_BUYER_NOTICE';
UPDATE "public"."MailTemplate"
SET "subject" = '[Enrollment:CourseId--Course:Name]: Ticket von [Refund:ParticipantName] storniert / Ticket of [Refund:ParticipantName] cancelled'
WHERE "type" = 'TICKET_CANCELLED_BUYER_NOTICE' AND "courseId" IS NULL
  AND "subject" = '[Enrollment:CourseId--Course:Name]: [Refund:ParticipantName] hat storniert / has cancelled';
UPDATE "public"."MailTemplate"
SET "content" = replace("content", '<p><strong>[Refund:ParticipantName]</strong> hat die Anmeldung für <strong>[Enrollment:CourseId--Course:Name]</strong> storniert, die Du für sie bzw. ihn gekauft hast. Die anderen Tickets Deiner Bestellung bleiben gültig.</p>', '<p>Die Anmeldung von <strong>[Refund:ParticipantName]</strong> für <strong>[Enrollment:CourseId--Course:Name]</strong>, die Du gekauft hast, wurde storniert. Die anderen Tickets Deiner Bestellung bleiben gültig.</p>')
WHERE "type" = 'TICKET_CANCELLED_BUYER_NOTICE' AND "courseId" IS NULL;
UPDATE "public"."MailTemplate"
SET "content" = replace("content", '<p>Das Geld für dieses Ticket wird nicht automatisch erstattet. Ob Du etwas zurückbekommst, entscheiden die Organisator:innen nach den Stornobedingungen; wende Dich dafür bitte an sie.</p>', '<p>Haben die Organisator:innen dafür etwas erstattet, geht das Geld an die Zahlungsart zurück, mit der Du bezahlt hast, und Du bekommst eine eigene E-Mail mit der Gutschrift. Fragen zur Erstattung beantworten Dir die Organisator:innen.</p>')
WHERE "type" = 'TICKET_CANCELLED_BUYER_NOTICE' AND "courseId" IS NULL;
UPDATE "public"."MailTemplate"
SET "content" = replace("content", '<p><strong>[Refund:ParticipantName]</strong> has cancelled the registration for <strong>[Enrollment:CourseId--Course:Name]</strong> that you bought for them. The other Tickets of your order stay valid.</p>', '<p>The registration of <strong>[Refund:ParticipantName]</strong> for <strong>[Enrollment:CourseId--Course:Name]</strong> that you bought has been cancelled. The other Tickets of your order stay valid.</p>')
WHERE "type" = 'TICKET_CANCELLED_BUYER_NOTICE' AND "courseId" IS NULL;
UPDATE "public"."MailTemplate"
SET "content" = replace("content", '<p>The money for this Ticket is not refunded automatically. Whether you get anything back is up to the organizers under the cancellation terms; please contact them about it.</p>', '<p>If the organizers refunded anything for it, the money goes back to the payment method you paid with, and you get a separate email with the credit note. The organizers answer any questions about the refund.</p>')
WHERE "type" = 'TICKET_CANCELLED_BUYER_NOTICE' AND "courseId" IS NULL;

-- 3. A credit note is issued only for a refund that succeeded, so none is left
-- to void when one fails.
UPDATE "public"."MailTemplate"
SET "content" = replace("content", '<p>Bitte kläre mit der Käuferin bzw. dem Käufer, wie das Geld zurückkommen soll (z. B. per Überweisung), und storniere eine schon ausgestellte Gutschrift in Stripe, falls nötig.</p>', '<p>Bitte kläre mit der Käuferin bzw. dem Käufer, wie das Geld zurückkommen soll (z. B. per Überweisung). Eine schon ausgestellte Gutschrift bleibt gültig: Sie belegt den Betrag, den Du auf diesem Weg zurückzahlst.</p>')
WHERE "type" = 'REFUND_FAILED_ORGANIZER' AND "courseId" IS NULL;
UPDATE "public"."MailTemplate"
SET "content" = replace("content", '<p>Please agree with the buyer how the money gets back to them (e.g. by bank transfer), and void a credit note already issued in Stripe if needed.</p>', '<p>Please agree with the buyer how the money gets back to them (e.g. by bank transfer). A credit note already issued stays valid: it documents the amount you pay back that way.</p>')
WHERE "type" = 'REFUND_FAILED_ORGANIZER' AND "courseId" IS NULL;

-- The organizers decide a holder's request for a paid Ticket in EduHub now,
-- where the refund is set.
UPDATE "public"."MailTemplate"
SET "content" = replace("content", 'setze die Anmeldung in der Bewerbungsübersicht auf „storniert“ und veranlasse eine eventuelle Erstattung in Stripe.', 'storniere die Anmeldung in der Bewerbungsübersicht; bei einem bezahlten Ticket legst Du dort fest, wie viel der Käuferin bzw. dem Käufer erstattet wird, sonst veranlasse eine eventuelle Erstattung in Stripe.')
WHERE "type" = 'CANCELLATION_REQUEST_ORGANIZER' AND "courseId" IS NULL;
UPDATE "public"."MailTemplate"
SET "content" = replace("content", 'set it to "cancelled" in the applications overview and issue any refund in Stripe.', 'cancel it in the applications overview; for a paid Ticket you set there how much the buyer gets back, otherwise issue any refund in Stripe.')
WHERE "type" = 'CANCELLATION_REQUEST_ORGANIZER' AND "courseId" IS NULL;

-- 4. EduHub mails the buyer each credit note.
INSERT INTO "public"."MailTemplateType" ("value", "comment")
VALUES ('CREDIT_NOTE_ISSUED', 'Mail to the buyer with the credit note of a Ticket refund, once Stripe reports the refund succeeded')
ON CONFLICT ("value") DO NOTHING;

INSERT INTO "public"."MailTemplate" ("type", "courseId", "subject", "content", "from", "created_at", "updated_at")
SELECT
  'CREDIT_NOTE_ISSUED', NULL,
  'Gutschrift [CreditNote:Number] / Credit note - [Enrollment:CourseId--Course:Name]',
  '<!DOCTYPE html>
<html>
<head><meta charset="UTF-8"></head>
<body>
  <!-- Deutsch -->
  <p>Moin [User:FirstName],</p>
  <p>für das Ticket von <strong>[Refund:ParticipantName]</strong> für <strong>[Enrollment:CourseId--Course:Name]</strong> haben wir Dir <strong>[Refund:Amount]</strong> erstattet. Das Geld geht an die Zahlungsart zurück, mit der Du bezahlt hast; je nach Bank dauert das einige Tage.</p>
  <p>Deine Gutschrift [CreditNote:Number] zur Rechnung findest Du hier: <a href="[CreditNote:PdfUrl]">Gutschrift als PDF</a></p>
  <p>Viele Grüße<br>Das Team von [Enrollment:CourseId--Course:Name]</p>
  <hr style="margin: 2em 0; border: none; border-top: 1px solid #ccc;" />
  <!-- English -->
  <p>Hello [User:FirstName],</p>
  <p>we have refunded <strong>[Refund:Amount]</strong> for the Ticket of <strong>[Refund:ParticipantName]</strong> for <strong>[Enrollment:CourseId--Course:Name]</strong>. The money goes back to the payment method you paid with; depending on your bank this takes a few days.</p>
  <p>Your credit note [CreditNote:Number] for the invoice is here: <a href="[CreditNote:PdfUrl]">Credit note as PDF</a></p>
  <p>Best regards<br>The team of [Enrollment:CourseId--Course:Name]</p>
</body>
</html>',
  'noreply@opencampus.sh', NOW(), NOW()
WHERE NOT EXISTS (SELECT 1 FROM "public"."MailTemplate" WHERE "type" = 'CREDIT_NOTE_ISSUED' AND "courseId" IS NULL);
