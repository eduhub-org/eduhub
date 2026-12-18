-- A course's Ticket (ADR 0010, issue #2333): what one person buys when
-- registering. Tiers now; add-ons (#2335) share the option table, Ticket
-- Questions (#2336) will hang off "Ticket" too.

CREATE TABLE "public"."TicketOptionKind" (
  "value"   text NOT NULL,
  "comment" text NOT NULL,
  PRIMARY KEY ("value")
);
COMMENT ON TABLE "public"."TicketOptionKind" IS E'Kinds of Ticket options: a tier (pick exactly one) or an add-on (optional extra).';
INSERT INTO "public"."TicketOptionKind" ("value", "comment") VALUES
  ('TIER', 'Ticket Tier: the buyer picks exactly one'),
  ('ADDON', 'Add-on: optional extra on top of the tier');

CREATE TABLE "public"."Ticket" (
  "id"          serial      NOT NULL,
  "courseId"    integer     NOT NULL,
  "maxPerOrder" integer     NOT NULL DEFAULT 10,
  "created_at"  timestamptz NOT NULL DEFAULT now(),
  "updated_at"  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "Ticket_courseId_key" UNIQUE ("courseId"),
  CONSTRAINT "Ticket_maxPerOrder_check" CHECK ("maxPerOrder" > 0)
);
COMMENT ON TABLE "public"."Ticket" IS E'A course''s Ticket: its tiers, add-ons and questions (ADR 0010). At most one per course.';

ALTER TABLE "public"."Ticket"
  ADD CONSTRAINT "Ticket_courseId_fkey"
  FOREIGN KEY ("courseId") REFERENCES "public"."Course"("id")
  ON UPDATE RESTRICT ON DELETE CASCADE;

CREATE TRIGGER "set_public_Ticket_updated_at"
BEFORE UPDATE ON "public"."Ticket"
FOR EACH ROW
EXECUTE PROCEDURE "public"."set_current_timestamp_updated_at"();

CREATE TABLE "public"."TicketOption" (
  "id"            serial      NOT NULL,
  "ticketId"      integer     NOT NULL,
  "kind"          text        NOT NULL,
  "name"          text        NOT NULL DEFAULT '',
  "description"   text        NOT NULL DEFAULT '',
  "price"         integer     NOT NULL DEFAULT 0,
  "capacity"      integer,
  "vat"           text        NOT NULL DEFAULT 'org',
  "hidden"        boolean     NOT NULL DEFAULT false,
  "freeConfirmed" boolean     NOT NULL DEFAULT false,
  "onlyWith"      jsonb       NOT NULL DEFAULT '[]'::jsonb,
  "sortOrder"     integer     NOT NULL DEFAULT 0,
  "created_at"    timestamptz NOT NULL DEFAULT now(),
  "updated_at"    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "TicketOption_price_check" CHECK ("price" >= 0),
  CONSTRAINT "TicketOption_capacity_check" CHECK ("capacity" IS NULL OR "capacity" >= 0),
  CONSTRAINT "TicketOption_vat_check" CHECK ("vat" IN ('org', '19', '7', '0')),
  CONSTRAINT "TicketOption_onlyWith_check" CHECK (jsonb_typeof("onlyWith") = 'array')
);
COMMENT ON TABLE "public"."TicketOption" IS E'A Ticket Tier or Add-on of a Ticket. Price in cents, gross; vat ''org'' follows the organization''s rate; onlyWith lists option ids (empty = always offered).';

ALTER TABLE "public"."TicketOption"
  ADD CONSTRAINT "TicketOption_ticketId_fkey"
  FOREIGN KEY ("ticketId") REFERENCES "public"."Ticket"("id")
  ON UPDATE RESTRICT ON DELETE CASCADE;

ALTER TABLE "public"."TicketOption"
  ADD CONSTRAINT "TicketOption_kind_fkey"
  FOREIGN KEY ("kind") REFERENCES "public"."TicketOptionKind"("value")
  ON UPDATE RESTRICT ON DELETE RESTRICT;

CREATE INDEX "TicketOption_ticketId_idx" ON "public"."TicketOption" ("ticketId");

CREATE TRIGGER "set_public_TicketOption_updated_at"
BEFORE UPDATE ON "public"."TicketOption"
FOR EACH ROW
EXECUTE PROCEDURE "public"."set_current_timestamp_updated_at"();
