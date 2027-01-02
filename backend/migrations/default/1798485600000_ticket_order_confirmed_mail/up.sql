-- A buyer who only buys Tickets for others has no enrollment, so no mail told them
-- that their Order is confirmed or gave them the terms (AGB), which § 3 promises
-- (issue #2358). The same goes for a buyer whose own Ticket is free while the others
-- cost something. Sent by sendTicketOrderConfirmedEmail once the Order is COMPLETED.
INSERT INTO "public"."MailTemplateType" ("value", "comment")
VALUES
  ('TICKET_ORDER_CONFIRMED', 'Mail to a buyer who only bought Tickets for others, or whose own one was free, once the Order is completed: every Ticket, the total and the terms')
ON CONFLICT ("value") DO NOTHING;

INSERT INTO "public"."MailTemplate" ("type", "courseId", "subject", "content", "from", "created_at", "updated_at")
SELECT
  'TICKET_ORDER_CONFIRMED', NULL,
  '[Enrollment:CourseId--Course:Name]: Deine Bestellung ist bestätigt / Your order is confirmed',
  '<!DOCTYPE html>
<html>
<head><meta charset="UTF-8"></head>
<body>
  <!-- Deutsch -->
  <p>Moin [User:FirstName] [User:LastName],</p>
  <p>vielen Dank für Deine Bestellung vom [Order:CreatedAt] für <strong>[Enrollment:CourseId--Course:Name]</strong>. Sie ist bestätigt und umfasst diese Tickets:</p>
  [Order:TicketList]
  [#if:OrderPaid]<p><strong>Gesamtbetrag: [Order:TotalCost] €</strong></p>
  <p>Du hast die Zahlung abgeschlossen. Bei einer Lastschrift wird der Betrag in den nächsten Tagen eingezogen. Die Rechnung bekommst Du in einer eigenen E-Mail.</p>[/if:OrderPaid]
  [#if:CourseDateTime]<p><strong>Wann:</strong> [Course:DateTime]</p>[/if:CourseDateTime]
  [#if:CourseLocation]<p style="margin-bottom:0;"><strong>Wo:</strong></p>[Course:LocationList][/if:CourseLocation]
  <p>Alle anderen Personen in Deiner Bestellung bekommen eine eigene E-Mail, dass Du sie angemeldet hast.</p>
  <p>Alle Infos und mögliche Änderungen findest Du hier: <a href="[Enrollment:CourseLink]">[Enrollment:CourseLink]</a></p>
  <p>Viele Grüße<br>Das Team von [Enrollment:CourseId--Course:Name]</p>
  <hr style="margin: 2em 0; border: none; border-top: 1px solid #ccc;" />
  <!-- English -->
  <p>Hello [User:FirstName] [User:LastName],</p>
  <p>Thank you for your order of [Order:CreatedAt] for <strong>[Enrollment:CourseId--Course:Name]</strong>. It is confirmed and includes these tickets:</p>
  [Order:TicketList]
  [#if:OrderPaid]<p><strong>Total: [Order:TotalCost] €</strong></p>
  <p>You have completed the payment. With a direct debit, the amount is collected in the next few days. You get the invoice in a separate email.</p>[/if:OrderPaid]
  [#if:CourseDateTime]<p><strong>When:</strong> [Course:DateTime]</p>[/if:CourseDateTime]
  [#if:CourseLocation]<p style="margin-bottom:0;"><strong>Where:</strong></p>[Course:LocationList][/if:CourseLocation]
  <p>Everyone else in your order gets their own email saying that you registered them.</p>
  <p>All details and any changes are here: <a href="[Enrollment:CourseLink]">[Enrollment:CourseLink]</a></p>
  <p>Best regards<br>The team of [Enrollment:CourseId--Course:Name]</p>
  [#if:OrderPaid]<hr style="margin: 2em 0; border: none; border-top: 1px solid #ccc;" />
  <p>The terms and conditions follow in German. In English: <a href="[System:PortalUrl]/en/terms">[System:PortalUrl]/en/terms</a></p>
  [System:Terms][/if:OrderPaid]
</body>
</html>',
  'noreply@opencampus.sh', NOW(), NOW()
WHERE NOT EXISTS (SELECT 1 FROM "public"."MailTemplate" WHERE "type" = 'TICKET_ORDER_CONFIRMED' AND "courseId" IS NULL);

-- One such mail per Order, also when an event is delivered twice at the same moment
-- (as MailLog_application_received_order_unique).
CREATE UNIQUE INDEX "MailLog_ticket_order_confirmed_unique"
  ON "public"."MailLog" ((metadata ->> 'orderId'))
  WHERE metadata ->> 'type' = 'TICKET_ORDER_CONFIRMED';
