-- Several Tickets in one Order (ADR 0010, issue #2337): a buyer registers
-- other people, each with an enrollment in the buyer's Order.

-- The mail each other person gets once the Order is paid (or, when free, at
-- once). Sent by sendEnrollmentEmail when an enrollment whose Order belongs to
-- someone else moves from APPLIED to CONFIRMED; nothing is sent while it is
-- APPLIED. A guest's mail also gets their manage link (cancel, erase) from the
-- guest mail footer. Bilingual in one body, like the other guest templates.
INSERT INTO "public"."MailTemplateType" ("value", "comment")
VALUES
  ('TICKET_BOUGHT_FOR_YOU', 'Mail to a person whose Ticket someone else bought in their Order, once it is paid: who registered them, when and where')
ON CONFLICT ("value") DO NOTHING;

INSERT INTO "public"."MailTemplate" ("type", "courseId", "subject", "content", "from", "created_at", "updated_at")
SELECT
  'TICKET_BOUGHT_FOR_YOU', NULL,
  '[Enrollment:CourseId--Course:Name]: [Order:BuyerName] hat Dich angemeldet / has registered you',
  '<!DOCTYPE html>
<html>
<head><meta charset="UTF-8"></head>
<body>
  <!-- Deutsch -->
  <p>Moin [User:FirstName] [User:LastName],</p>
  <p>[Order:BuyerName] hat Dich für <strong>[Enrollment:CourseId--Course:Name]</strong> angemeldet. Deine Teilnahme ist bestätigt, Du musst nichts weiter tun.</p>
  [#if:CourseDateTime]<p><strong>Wann:</strong> [Course:DateTime]</p>[/if:CourseDateTime]
  [#if:CourseLocation]<p style="margin-bottom:0;"><strong>Wo:</strong></p>[Course:LocationList][/if:CourseLocation]
  [#if:Calendar]<p>Im Anhang findest Du eine Kalenderdatei, mit der Du die Termine in Deinen Kalender übernehmen kannst.</p>[/if:Calendar]
  <p>Alle Infos und mögliche Änderungen findest Du hier: <a href="[Enrollment:CourseLink]">[Enrollment:CourseLink]</a></p>
  <p>Für die Anmeldung hat [Order:BuyerName] Deinen Namen und Deine E-Mail-Adresse in EduHub eingetragen. Wir verwenden sie nur, um die Veranstaltung durchzuführen und Dich über Änderungen zu informieren, und löschen sie nach der in unserer <a href="[System:PrivacyPolicyLink]">Datenschutzerklärung</a> genannten Frist. Einen Newsletter bekommst Du nicht.</p>
  <p>Falls Du nicht teilnehmen kannst, gib bitte [Order:BuyerName] Bescheid.</p>
  <p>Viele Grüße<br>Das Team von [Enrollment:CourseId--Course:Name]</p>
  <hr style="margin: 2em 0; border: none; border-top: 1px solid #ccc;" />
  <!-- English -->
  <p>Hello [User:FirstName] [User:LastName],</p>
  <p>[Order:BuyerName] has registered you for <strong>[Enrollment:CourseId--Course:Name]</strong>. Your participation is confirmed, there is nothing else you need to do.</p>
  [#if:CourseDateTime]<p><strong>When:</strong> [Course:DateTime]</p>[/if:CourseDateTime]
  [#if:CourseLocation]<p style="margin-bottom:0;"><strong>Where:</strong></p>[Course:LocationList][/if:CourseLocation]
  [#if:Calendar]<p>The attached calendar file lets you add the dates to your calendar.</p>[/if:Calendar]
  <p>All details and any changes are here: <a href="[Enrollment:CourseLink]">[Enrollment:CourseLink]</a></p>
  <p>To register you, [Order:BuyerName] entered your name and your email address in EduHub. We use them only to run the event and to inform you about changes, and delete them after the period stated in our <a href="[System:PrivacyPolicyLink]">privacy policy</a>. You will not receive a newsletter.</p>
  <p>If you cannot take part, please let [Order:BuyerName] know.</p>
  <p>Best regards<br>The team of [Enrollment:CourseId--Course:Name]</p>
</body>
</html>',
  'noreply@opencampus.sh', NOW(), NOW()
WHERE NOT EXISTS (SELECT 1 FROM "public"."MailTemplate" WHERE "type" = 'TICKET_BOUGHT_FOR_YOU' AND "courseId" IS NULL);

-- Who bought a Ticket, for the participant list and its CSV: null when the
-- participant bought it themself (or it was not bought). Computed fields
-- rather than a relationship, so organizers see the buyer's name and email
-- without reading Orders or the buyer's User row.
CREATE FUNCTION "public"."course_enrollment_buyer_name"(enrollment_row "public"."CourseEnrollment")
RETURNS text
LANGUAGE sql
STABLE
AS $$
  SELECT NULLIF(trim(concat_ws(' ', u."firstName", u."lastName")), '')
  FROM "public"."Order" o
  JOIN "public"."User" u ON u."id" = o."userId"
  WHERE o."id" = enrollment_row."orderId"
    AND o."userId" <> enrollment_row."userId";
$$;
COMMENT ON FUNCTION "public"."course_enrollment_buyer_name"("public"."CourseEnrollment") IS
  E'Name of whoever bought this Ticket in their Order, when it is not the participant.';

CREATE FUNCTION "public"."course_enrollment_buyer_email"(enrollment_row "public"."CourseEnrollment")
RETURNS text
LANGUAGE sql
STABLE
AS $$
  SELECT u."email"
  FROM "public"."Order" o
  JOIN "public"."User" u ON u."id" = o."userId"
  WHERE o."id" = enrollment_row."orderId"
    AND o."userId" <> enrollment_row."userId";
$$;
COMMENT ON FUNCTION "public"."course_enrollment_buyer_email"("public"."CourseEnrollment") IS
  E'Email of whoever bought this Ticket in their Order, when it is not the participant.';
