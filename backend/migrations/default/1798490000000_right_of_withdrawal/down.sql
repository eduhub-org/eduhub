DROP INDEX IF EXISTS "public"."MailLog_order_revoked_unique";

-- Course templates organizers made later keep the type alive, so deleting a type they use fails
-- rather than taking their templates with it.
DELETE FROM "public"."MailTemplate" WHERE "type" = 'ORDER_REVOKED' AND "courseId" IS NULL;
DELETE FROM "public"."MailTemplateType" WHERE "value" = 'ORDER_REVOKED';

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

  INSERT INTO "public"."Ticket" ("courseId", "maxPerOrder")
  SELECT course_id, t."maxPerOrder" FROM "public"."Ticket" t WHERE t."id" = template_id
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

DROP TRIGGER IF EXISTS "course_enrollment_forms_contract" ON "public"."CourseEnrollment";
DROP FUNCTION IF EXISTS "public"."course_enrollment_forms_contract"();
DROP TRIGGER IF EXISTS "order_set_contract_formed_at" ON "public"."Order";
DROP FUNCTION IF EXISTS "public"."order_set_contract_formed_at"();

ALTER TABLE "public"."Order"
  DROP COLUMN IF EXISTS "revokedAt",
  DROP COLUMN IF EXISTS "contractFormedAt",
  DROP COLUMN IF EXISTS "earlyStartAcceptedAt",
  DROP COLUMN IF EXISTS "rightOfWithdrawal";
ALTER TABLE "public"."Ticket" DROP COLUMN IF EXISTS "rightOfWithdrawal";
