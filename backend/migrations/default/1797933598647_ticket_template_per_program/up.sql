-- Ticket Template per Program (ADR 0015, issue #2340). A template is a
-- Ticket owned by a Program instead of a course, so its tiers, add-ons and
-- questions use the same tables and the same editor as a course's Ticket.
-- When a course of the Program first gets a direct registration type, the
-- template is copied into the course once; editing the template later never
-- touches a course's Ticket.

ALTER TABLE "public"."Ticket"
  ALTER COLUMN "courseId" DROP NOT NULL,
  ADD COLUMN "programId" integer,
  ADD CONSTRAINT "Ticket_programId_key" UNIQUE ("programId"),
  ADD CONSTRAINT "Ticket_one_owner_check" CHECK (("courseId" IS NULL) <> ("programId" IS NULL)),
  ADD CONSTRAINT "Ticket_programId_fkey"
    FOREIGN KEY ("programId") REFERENCES "public"."Program"("id")
    ON UPDATE RESTRICT ON DELETE CASCADE;
COMMENT ON TABLE "public"."Ticket" IS E'A course''s Ticket (courseId), or a Program''s Ticket Template (programId): its tiers, add-ons and questions (ADR 0015). At most one per course and one per program.';
COMMENT ON COLUMN "public"."Ticket"."programId" IS E'Set on a Program''s Ticket Template, copied into each course of the program when it first gets a direct registration type.';

-- Option ids in an onlyWith list, mapped to the copied options' ids. Ids the
-- map does not know (a dangling condition) are dropped.
CREATE FUNCTION "public"."ticket_remap_option_ids"(ids jsonb, id_map jsonb)
RETURNS jsonb
LANGUAGE sql IMMUTABLE AS $$
  SELECT COALESCE(jsonb_agg(id_map -> (elem #>> '{}') ORDER BY ord), '[]'::jsonb)
  FROM jsonb_array_elements(ids) WITH ORDINALITY AS e(elem, ord)
  WHERE id_map ? (elem #>> '{}')
$$;

-- Copies the program's template into the course, unless the course already
-- has a Ticket or the template is empty. Returns the new Ticket's id or NULL.
-- Stripe ids are not copied: the ticket_option_stripe_price trigger creates
-- them for the new options.
CREATE FUNCTION "public"."copy_program_ticket_template"(course_id integer, program_id integer)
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

-- A course gets the template when its registration type becomes direct
-- (DIRECT_*, the types that sell Tickets) from something else, when it is
-- created with one, or when a direct course moves to another program. The
-- copy itself skips courses that already have a Ticket.
CREATE FUNCTION "public"."course_copy_ticket_template"()
RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF COALESCE(NEW."registrationType", '') LIKE 'DIRECT%'
     AND NEW."programId" IS NOT NULL
     AND (TG_OP = 'INSERT'
          OR COALESCE(OLD."registrationType", '') NOT LIKE 'DIRECT%'
          OR OLD."programId" IS DISTINCT FROM NEW."programId") THEN
    PERFORM "public"."copy_program_ticket_template"(NEW."id", NEW."programId");
  END IF;
  RETURN NULL;
END;
$$;

CREATE TRIGGER "course_copy_ticket_template"
AFTER INSERT OR UPDATE OF "registrationType", "programId" ON "public"."Course"
FOR EACH ROW
EXECUTE PROCEDURE "public"."course_copy_ticket_template"();
