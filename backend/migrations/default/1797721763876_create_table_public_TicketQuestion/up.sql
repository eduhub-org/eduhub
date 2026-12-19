-- Ticket Questions (ADR 0010, issue #2336): what a buyer is asked about each
-- person on the buying page. They hang off the course's Ticket; the answers
-- belong to each person's CourseEnrollment, keyed by question id.

CREATE TABLE "public"."TicketQuestionType" (
  "value"   text NOT NULL,
  "comment" text NOT NULL,
  PRIMARY KEY ("value")
);
COMMENT ON TABLE "public"."TicketQuestionType" IS E'Kinds of Ticket Questions and the answer each takes.';
INSERT INTO "public"."TicketQuestionType" ("value", "comment") VALUES
  ('SHORT', 'Short text: one line'),
  ('LONG', 'Long text: several lines'),
  ('SINGLE', 'Pick one of the choices: the answer is one choice'),
  ('MULTI', 'Pick several of the choices: the answer is a list of choices'),
  ('CHECKBOX', 'Yes/no checkbox: a required one must be ticked');

CREATE TABLE "public"."TicketQuestion" (
  "id"         serial      NOT NULL,
  "ticketId"   integer     NOT NULL,
  "label"      text        NOT NULL DEFAULT '',
  "type"       text        NOT NULL DEFAULT 'SHORT',
  "choices"    jsonb       NOT NULL DEFAULT '[]'::jsonb,
  "required"   boolean     NOT NULL DEFAULT false,
  "onlyWith"   jsonb       NOT NULL DEFAULT '[]'::jsonb,
  "sortOrder"  integer     NOT NULL DEFAULT 0,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "TicketQuestion_choices_check" CHECK (jsonb_typeof("choices") = 'array'),
  CONSTRAINT "TicketQuestion_onlyWith_check" CHECK (jsonb_typeof("onlyWith") = 'array')
);
COMMENT ON TABLE "public"."TicketQuestion" IS E'A question buyers answer for each Ticket. choices: the answers to pick from (SINGLE, MULTI); onlyWith: ids of tiers or add-ons it is limited to (empty = always asked).';

ALTER TABLE "public"."TicketQuestion"
  ADD CONSTRAINT "TicketQuestion_ticketId_fkey"
  FOREIGN KEY ("ticketId") REFERENCES "public"."Ticket"("id")
  ON UPDATE RESTRICT ON DELETE CASCADE;

ALTER TABLE "public"."TicketQuestion"
  ADD CONSTRAINT "TicketQuestion_type_fkey"
  FOREIGN KEY ("type") REFERENCES "public"."TicketQuestionType"("value")
  ON UPDATE RESTRICT ON DELETE RESTRICT;

CREATE INDEX "TicketQuestion_ticketId_idx" ON "public"."TicketQuestion" ("ticketId");

CREATE TRIGGER "set_public_TicketQuestion_updated_at"
BEFORE UPDATE ON "public"."TicketQuestion"
FOR EACH ROW
EXECUTE PROCEDURE "public"."set_current_timestamp_updated_at"();

-- One person's answers, written by buyTicket only. Kept when a question is
-- deleted later; the participant list shows the current questions.
ALTER TABLE "public"."CourseEnrollment"
  ADD COLUMN "ticketAnswers" jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD CONSTRAINT "CourseEnrollment_ticketAnswers_check" CHECK (jsonb_typeof("ticketAnswers") = 'object');
COMMENT ON COLUMN "public"."CourseEnrollment"."ticketAnswers" IS E'Answers to the Ticket Questions by question id: text, a choice, a list of choices or true (ADR 0010).';
