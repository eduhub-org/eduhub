-- Paid courses get their price only from their Ticket (ADR 0015, #2358). This removes what the old
-- checkout used: the base price of a course and the add-ons read from its Formbricks survey.
-- Invoices of past payments stay, and so do the survey URL columns: applications to free courses
-- use them. IF EXISTS: an earlier version of #2341 dropped the add-on tables on its own.
DROP TABLE IF EXISTS "public"."CourseEnrollmentAddon";
DROP TABLE IF EXISTS "public"."CourseAddonMapping";
ALTER TABLE "public"."Course"
  DROP COLUMN IF EXISTS "basePrice",
  DROP COLUMN IF EXISTS "currency",
  DROP COLUMN IF EXISTS "stripeProductId",
  DROP COLUMN IF EXISTS "stripePriceId";
