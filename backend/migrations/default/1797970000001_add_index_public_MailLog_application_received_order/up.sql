-- One application-received mail per Order (issue #2362). The handler looks into
-- MailLog before it inserts, but two deliveries of one event could both pass
-- that check, so the database decides, as for job posting mails. Partial: it
-- constrains only the mails that sendApplicationReceivedEmail marks.
CREATE UNIQUE INDEX "MailLog_application_received_order_unique"
  ON "public"."MailLog" ((metadata ->> 'orderId'))
  WHERE metadata ->> 'type' = 'APPLICATION_RECEIVED';
