-- The right of withdrawal (Widerrufsrecht, §§ 312g, 355-357a BGB) per Ticket, and the function to
-- use it (§ 356a BGB), issue #2358.

-- 1. The organizers' choice. Only an event people attend in their leisure time on a fixed date is
-- exempt by law, and EduHub can't tell which one is, so a paid event has no default.
ALTER TABLE "public"."Ticket" ADD COLUMN "rightOfWithdrawal" boolean;
COMMENT ON COLUMN "public"."Ticket"."rightOfWithdrawal" IS
  E'Whether consumers who buy this Ticket can withdraw within 14 days. NULL = not chosen: the right applies to courses and degrees, and a paid event cannot be published or sold before it is chosen.';

-- 2. What applied to an Order when it was bought; changing the Ticket later does not touch it.
ALTER TABLE "public"."Order"
  ADD COLUMN "rightOfWithdrawal" boolean,
  ADD COLUMN "earlyStartAcceptedAt" timestamptz,
  ADD COLUMN "contractFormedAt" timestamptz,
  ADD COLUMN "revokedAt" timestamptz;
COMMENT ON COLUMN "public"."Order"."rightOfWithdrawal" IS
  E'Whether the buyer was told that they can withdraw within 14 days. False for a free Order. NULL on Orders from before this was recorded.';
COMMENT ON COLUMN "public"."Order"."earlyStartAcceptedAt" IS
  E'When the buyer asked for the course to start within the withdrawal period and confirmed that the right ends once it is fully provided (§ 356 BGB). NULL when they were not asked.';
COMMENT ON COLUMN "public"."Order"."contractFormedAt" IS
  E'When the withdrawal period began: the Order was completed, or, on a course with application and payment, the applicant was accepted (AGB § 3).';
COMMENT ON COLUMN "public"."Order"."revokedAt" IS
  E'When the buyer withdrew from the contract. Written once by the revokeOrder action; the order_revoked event trigger mails the receipt, cancels the Tickets and refunds them.';

CREATE FUNCTION "public"."order_set_contract_formed_at"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM "public"."Course"
    WHERE "id" = NEW."courseId" AND "registrationType" = 'APPROVAL_WITH_INPUT_AND_PAYMENT'
  ) THEN
    NEW."contractFormedAt" := now();
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "order_set_contract_formed_at"
BEFORE UPDATE OF "status" ON "public"."Order"
FOR EACH ROW
WHEN (NEW."status" = 'COMPLETED' AND OLD."status" IS DISTINCT FROM 'COMPLETED' AND NEW."contractFormedAt" IS NULL)
EXECUTE FUNCTION "public"."order_set_contract_formed_at"();

-- An applicant is accepted: whichever way the status is written.
CREATE FUNCTION "public"."course_enrollment_forms_contract"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  UPDATE "public"."Order"
  SET "contractFormedAt" = now()
  WHERE "id" = NEW."orderId" AND "status" = 'COMPLETED' AND "contractFormedAt" IS NULL;
  RETURN NULL;
END;
$$;
CREATE TRIGGER "course_enrollment_forms_contract"
AFTER UPDATE OF "status" ON "public"."CourseEnrollment"
FOR EACH ROW
WHEN (NEW."status" = 'CONFIRMED' AND OLD."status" IS DISTINCT FROM 'CONFIRMED' AND NEW."orderId" IS NOT NULL)
EXECUTE FUNCTION "public"."course_enrollment_forms_contract"();

-- 3. A Program's Ticket Template passes its choice on to its courses. Unchanged otherwise.
CREATE OR REPLACE FUNCTION "public"."copy_program_ticket_template"(course_id integer, program_id integer)
RETURNS integer
LANGUAGE plpgsql AS $$
DECLARE
  template_id   integer;
  new_ticket_id integer;
  new_option_id integer;
  id_map        jsonb := '{}'::jsonb;
  option_row    record;
BEGIN
  SELECT t."id" INTO template_id FROM "public"."Ticket" t WHERE t."programId" = program_id;
  IF template_id IS NULL
     OR (NOT EXISTS (SELECT 1 FROM "public"."TicketOption" WHERE "ticketId" = template_id)
         AND NOT EXISTS (SELECT 1 FROM "public"."TicketQuestion" WHERE "ticketId" = template_id)) THEN
    RETURN NULL;
  END IF;

  INSERT INTO "public"."Ticket" ("courseId", "maxPerOrder", "rightOfWithdrawal")
  SELECT course_id, t."maxPerOrder", t."rightOfWithdrawal" FROM "public"."Ticket" t WHERE t."id" = template_id
  ON CONFLICT ("courseId") DO NOTHING
  RETURNING "id" INTO new_ticket_id;
  IF new_ticket_id IS NULL THEN
    RETURN NULL;
  END IF;

  FOR option_row IN
    SELECT * FROM "public"."TicketOption" WHERE "ticketId" = template_id ORDER BY "sortOrder", "id"
  LOOP
    INSERT INTO "public"."TicketOption"
      ("ticketId", "kind", "name", "description", "price", "capacity", "vat", "hidden", "freeConfirmed", "sortOrder")
    VALUES
      (new_ticket_id, option_row."kind", option_row."name", option_row."description", option_row."price",
       option_row."capacity", option_row."vat", option_row."hidden", option_row."freeConfirmed", option_row."sortOrder")
    RETURNING "id" INTO new_option_id;
    id_map := id_map || jsonb_build_object(option_row."id"::text, new_option_id);
  END LOOP;

  -- Conditions name options, so they are set once every option has its new id.
  UPDATE "public"."TicketOption" copy
  SET "onlyWith" = "public"."ticket_remap_option_ids"(original."onlyWith", id_map)
  FROM "public"."TicketOption" original
  WHERE original."ticketId" = template_id
    AND copy."id" = (id_map ->> original."id"::text)::integer
    AND original."onlyWith" <> '[]'::jsonb;

  INSERT INTO "public"."TicketQuestion"
    ("ticketId", "label", "type", "choices", "required", "onlyWith", "sortOrder")
  SELECT new_ticket_id, q."label", q."type", q."choices", q."required",
         "public"."ticket_remap_option_ids"(q."onlyWith", id_map), q."sortOrder"
  FROM "public"."TicketQuestion" q
  WHERE q."ticketId" = template_id
  ORDER BY q."sortOrder", q."id";

  RETURN new_ticket_id;
END;
$$;

-- 4. The receipt § 356a BGB asks for: what was declared, and when it arrived.
INSERT INTO "public"."MailTemplateType" ("value", "comment")
VALUES ('ORDER_REVOKED', 'Receipt to a buyer who withdrew from the contract (Widerruf) in EduHub: what was declared and when it arrived')
ON CONFLICT ("value") DO NOTHING;

INSERT INTO "public"."MailTemplate" ("type", "courseId", "subject", "content", "from", "created_at", "updated_at")
SELECT
  'ORDER_REVOKED', NULL,
  '[Enrollment:CourseId--Course:Name]: Dein Widerruf ist eingegangen / We received your withdrawal',
  '<!DOCTYPE html>
<html>
<head><meta charset="UTF-8"></head>
<body>
  <!-- Deutsch -->
  <p>Moin [User:FirstName] [User:LastName],</p>
  <p>wir haben Deinen Widerruf erhalten. Diese E-Mail bestätigt den Eingang:</p>
  <ul>
    <li>Erklärung: Hiermit widerrufe ich den Vertrag über <strong>[Enrollment:CourseId--Course:Name]</strong>.</li>
    <li>Bestellung: Nr. [Revocation:OrderNumber] vom [Order:CreatedAt]</li>
    <li>Name: [User:FirstName] [User:LastName]</li>
    <li>E-Mail: [Revocation:Email]</li>
    <li>Eingegangen am: [Revocation:ReceivedAt]</li>
  </ul>
  <p>Der Widerruf gilt für alle Tickets dieser Bestellung. Wir erstatten Dir, was Du dafür bezahlt hast, spätestens 14 Tage nach Eingang des Widerrufs und auf dem Weg, auf dem Du bezahlt hast. Ist eine Lastschrift noch nicht eingezogen, folgt die Erstattung, sobald das Geld da ist.</p>
  <p>Viele Grüße<br>Das Team von opencampus.sh</p>
  <hr style="margin: 2em 0; border: none; border-top: 1px solid #ccc;" />
  <!-- English -->
  <p>Hello [User:FirstName] [User:LastName],</p>
  <p>We have received your withdrawal from the contract. This email confirms its receipt:</p>
  <ul>
    <li>Statement: I hereby withdraw from the contract for <strong>[Enrollment:CourseId--Course:Name]</strong>.</li>
    <li>Order: no. [Revocation:OrderNumber] of [Order:CreatedAt]</li>
    <li>Name: [User:FirstName] [User:LastName]</li>
    <li>Email: [Revocation:Email]</li>
    <li>Received: [Revocation:ReceivedAt]</li>
  </ul>
  <p>The withdrawal covers all tickets of this order. We refund what you paid for them within 14 days of receiving your withdrawal, to the payment method you used. If a direct debit has not been collected yet, the refund follows once the money has arrived.</p>
  <p>Best regards<br>The opencampus.sh team</p>
</body>
</html>',
  'noreply@opencampus.sh', NOW(), NOW()
WHERE NOT EXISTS (SELECT 1 FROM "public"."MailTemplate" WHERE "type" = 'ORDER_REVOKED' AND "courseId" IS NULL);

-- One receipt per Order, also when the event is delivered twice at the same moment.
CREATE UNIQUE INDEX "MailLog_order_revoked_unique"
  ON "public"."MailLog" ((metadata ->> 'orderId'))
  WHERE metadata ->> 'type' = 'ORDER_REVOKED';
