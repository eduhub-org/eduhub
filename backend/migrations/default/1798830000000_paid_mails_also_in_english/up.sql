-- The two mails about a paid booking or application were German only, apart from the note on the
-- right of withdrawal, also for someone who bought in English. Like the other mails they now hold
-- both languages: the English text goes in front of the terms (AGB), which stay German with a link
-- to the English ones, as in TICKET_ORDER_CONFIRMED (1798485600000).
-- Only the global defaults (courseId IS NULL): course templates stay as their organizers wrote
-- them. The German text is not touched, and a default without the terms or with an English text
-- of its own is left alone.
UPDATE "public"."MailTemplate"
SET "content" = regexp_replace("content", '<hr\s*/?>\s*\[System:Terms\]', '<hr style="margin: 2em 0; border: none; border-top: 1px solid #ccc;" />
    <!-- English -->
    <p>Hello [User:FirstName],</p>
    <p>Thank you for registering through EduHub.</p>
    <p>We hereby confirm your booking of the following offering:</p>
    <p><strong>Your booking:</strong></p>
    <p>– [Enrollment:CourseId--Course:Name]<br />
    Participation fee: [Course:BasePrice] €</p>
    <p>[Enrollment:Addons]</p>
    <p><strong>Total: [Enrollment:TotalCost] €</strong></p>
    [#if:CourseDateTime]<p><strong>When:</strong> [Course:DateTime]</p>[/if:CourseDateTime][#if:CourseLocation]<p style="margin-bottom:0;"><strong>Where:</strong></p>[Course:LocationList][/if:CourseLocation][#if:Calendar]<p>The attached calendar file lets you add the dates to your calendar.</p>[/if:Calendar][#if:Online]<p>You will find the access link for online participation on the course or event page before the start.</p>[/if:Online]
    <p>Organizer: Campus Business Box e.V.</p>
    <p>You have completed the payment. With a direct debit, the amount is collected in the next few days.</p>
    <p>If you have any questions, you can reach us at any time at: edu@opencampus.sh</p>
    <p>Best regards<br />Your EduHub team</p>
    <hr style="margin: 2em 0; border: none; border-top: 1px solid #ccc;" />
    <p>The terms and conditions follow in German. In English: <a href="[System:PortalUrl]/en/terms">[System:PortalUrl]/en/terms</a>. Privacy policy: <a href="[System:PortalUrl]/en/privacy">[System:PortalUrl]/en/privacy</a></p>
    [System:Terms]'),
    "updated_at" = NOW()
WHERE "type" = 'REGISTRATION_CONFIRMED_PAID' AND "courseId" IS NULL
  AND "content" ~ '<hr\s*/?>\s*\[System:Terms\]'
  AND "content" !~ '\m(Hello|Dear)\M';

UPDATE "public"."MailTemplate"
SET "subject" = 'Bestätigung deiner Buchung auf EduHub / Your booking on EduHub is confirmed', "updated_at" = NOW()
WHERE "type" = 'REGISTRATION_CONFIRMED_PAID' AND "courseId" IS NULL
  AND "subject" = 'Bestätigung deiner Buchung auf EduHub'
  AND "content" ~ '\mHello\M';

UPDATE "public"."MailTemplate"
SET "content" = regexp_replace("content", '<hr\s*/?>\s*\[System:Terms\]', '<hr style="margin: 2em 0; border: none; border-top: 1px solid #ccc;" />
    <!-- English -->
    <p>Hello [User:FirstName],</p>
    <p>Thank you for applying through EduHub.</p>
    <p>We have received your application for the following offering:</p>
    <p><strong>Your application includes:</strong></p>
    <p>– [Enrollment:CourseId--Course:Name]<br />
    Participation fee: [Course:BasePrice] €</p>
    <p>[Enrollment:Addons]</p>
    <p><strong>Total: [Enrollment:TotalCost] €</strong></p>
    <p>You have completed the payment. With a direct debit, the amount is collected in the next few days.</p>
    <p><strong>Please note:</strong><br />
    Your participation is only agreed once you receive a separate confirmation.<br />
    If your application is not accepted, everything you paid is refunded in full and without delay to the payment method you used.</p>
    <p>You will get another email as soon as your application has been decided.</p>
    <p>If you have any questions, you can reach us at any time at: edu@opencampus.sh</p>
    <p>Best regards<br />Your EduHub team</p>
    <hr style="margin: 2em 0; border: none; border-top: 1px solid #ccc;" />
    <p>The terms and conditions follow in German. In English: <a href="[System:PortalUrl]/en/terms">[System:PortalUrl]/en/terms</a>. Privacy policy: <a href="[System:PortalUrl]/en/privacy">[System:PortalUrl]/en/privacy</a></p>
    [System:Terms]'),
    "updated_at" = NOW()
WHERE "type" = 'APPLICATION_RECEIVED_PAID' AND "courseId" IS NULL
  AND "content" ~ '<hr\s*/?>\s*\[System:Terms\]'
  AND "content" !~ '\m(Hello|Dear)\M';

UPDATE "public"."MailTemplate"
SET "subject" = 'Deine Bewerbung auf EduHub ist eingegangen / We received your application on EduHub', "updated_at" = NOW()
WHERE "type" = 'APPLICATION_RECEIVED_PAID' AND "courseId" IS NULL
  AND "subject" = 'Deine Bewerbung auf EduHub ist eingegangen'
  AND "content" ~ '\mHello\M';
