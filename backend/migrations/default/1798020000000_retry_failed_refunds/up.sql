-- Failed refunds are mailed to the organizers and can be tried again on the person's row (ADR 0015,
-- "Paid applications and refunds", issue #2368).

-- 1. Stripe answers an idempotency key it knows with its first answer for a day, also when that was
-- a refusal. The count goes into the key, so a new attempt is one.
ALTER TABLE "public"."Refund" ADD COLUMN "refusedCount" integer NOT NULL DEFAULT 0;
COMMENT ON COLUMN "public"."Refund"."refusedCount" IS
  E'How often Stripe refused to make this refund: part of the idempotency key, so that a new attempt is not answered with the earlier refusal.';

-- 2. What the row of a registration shows the organizers: how much was to be paid back and was not.
-- From its refunds of every Order: the person may have applied again since.
CREATE FUNCTION "public"."refund_has_failed"(refund_row "public"."Refund")
RETURNS boolean
LANGUAGE sql
STABLE
AS $$
  SELECT refund_row."status" = 'FAILED'
    -- Whoever was making it stopped halfway. Keep in step with STUCK_AFTER_MS in the node functions'
    -- lib/ticketRefunds.js.
    OR (refund_row."status" = 'REQUESTED' AND refund_row."updated_at" < now() - interval '2 hours');
$$;
COMMENT ON FUNCTION "public"."refund_has_failed"("public"."Refund") IS
  E'Whether the money of this refund did not go back: Stripe refused it or could not complete it, or it was never finished.';

CREATE FUNCTION "public"."course_enrollment_failed_refund_amount"(enrollment_row "public"."CourseEnrollment")
RETURNS integer
LANGUAGE sql
STABLE
AS $$
  SELECT sum(r."amount")::integer FROM "public"."Refund" r
  WHERE r."courseEnrollmentId" = enrollment_row."id" AND "public"."refund_has_failed"(r);
$$;
COMMENT ON FUNCTION "public"."course_enrollment_failed_refund_amount"("public"."CourseEnrollment") IS
  E'Gross cents of this registration''s refunds that failed, of all its Orders; null when none did.';

CREATE FUNCTION "public"."course_enrollment_refund_to_retry_amount"(enrollment_row "public"."CourseEnrollment")
RETURNS integer
LANGUAGE sql
STABLE
AS $$
  SELECT sum(r."amount")::integer FROM "public"."Refund" r
  WHERE r."courseEnrollmentId" = enrollment_row."id" AND "public"."refund_has_failed"(r)
    -- A refund with a credit note is settled: the note documents what the organizers pay back by hand.
    AND r."stripeCreditNoteId" IS NULL;
$$;
COMMENT ON FUNCTION "public"."course_enrollment_refund_to_retry_amount"("public"."CourseEnrollment") IS
  E'The part of the failed refunds, in gross cents, that can be tried again in EduHub; null when there is none.';

-- 3. The mail goes out for every failed refund and says that it can be tried again.
UPDATE "public"."MailTemplateType"
SET "comment" = 'Mail to the organizers of a course when a Ticket refund failed, whether Stripe refused it at once or reported it later'
WHERE "value" = 'REFUND_FAILED_ORGANIZER';

-- Only the default as shipped: a text edited in the settings stays as it is.
UPDATE "public"."MailTemplate"
SET "content" = replace(
  replace(
    "content",
    '<p>Bitte kläre mit der Käuferin bzw. dem Käufer, wie das Geld zurückkommen soll (z. B. per Überweisung). Eine schon ausgestellte Gutschrift bleibt gültig: Sie belegt den Betrag, den Du auf diesem Weg zurückzahlst.</p>',
    '[#if:RetryInEduHub]<p>Du kannst es in EduHub erneut versuchen: Klappe in der Bewerbungsübersicht die Zeile der Person auf und klicke auf <strong>Erstattung erneut versuchen</strong>. Erstatte nicht zusätzlich von Hand in Stripe, sonst bekommt die Person das Geld doppelt.</p>
  <p>Klappt es wieder nicht (z. B. weil die Karte gekündigt wurde), kläre mit der Käuferin bzw. dem Käufer, wie das Geld zurückkommen soll, z. B. per Überweisung. Versuche es danach nicht noch einmal in EduHub.</p>[/if:RetryInEduHub][#if:SettleByHand]<p>In EduHub lässt sich diese Erstattung nicht erneut versuchen. Bitte kläre mit der Käuferin bzw. dem Käufer, wie das Geld zurückkommen soll (z. B. per Überweisung). Eine schon ausgestellte Gutschrift bleibt gültig: Sie belegt den Betrag, den Du auf diesem Weg zurückzahlst.</p>[/if:SettleByHand]'
  ),
  '<p>Please agree with the buyer how the money gets back to them (e.g. by bank transfer). A credit note already issued stays valid: it documents the amount you pay back that way.</p>',
  '[#if:RetryInEduHub]<p>You can try again in EduHub: expand the person''s row in the applications overview and click <strong>Try refund again</strong>. Don''t refund in Stripe by hand as well, or the person is paid twice.</p>
  <p>If it fails again (e.g. because the card was closed), agree with the buyer how the money gets back to them, e.g. by bank transfer. Don''t try again in EduHub after that.</p>[/if:RetryInEduHub][#if:SettleByHand]<p>This refund can''t be tried again in EduHub. Please agree with the buyer how the money gets back to them (e.g. by bank transfer). A credit note already issued stays valid: it documents the amount you pay back that way.</p>[/if:SettleByHand]'
)
WHERE "type" = 'REFUND_FAILED_ORGANIZER' AND "courseId" IS NULL AND md5("content") = '59943eb317b256a32619e973a9915667';
