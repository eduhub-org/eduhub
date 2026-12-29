-- Brings back the structure, not the data.
-- Add pricing columns to Course table
ALTER TABLE "public"."Course" 
ADD COLUMN "basePrice" integer DEFAULT 0,
ADD COLUMN "currency" text DEFAULT 'EUR',
ADD COLUMN "stripeProductId" text,
ADD COLUMN "stripePriceId" text;

COMMENT ON COLUMN "public"."Course"."basePrice" IS 'Base price in cents (e.g., 5000 = €50.00)';
COMMENT ON COLUMN "public"."Course"."currency" IS 'Currency code (EUR, USD, etc.)';
COMMENT ON COLUMN "public"."Course"."stripeProductId" IS 'Stripe Product ID for the base course price';
COMMENT ON COLUMN "public"."Course"."stripePriceId" IS 'Stripe Price ID for the base course price';

-- Create CourseAddonMapping table for validated add-on prices
CREATE TABLE "public"."CourseAddonMapping" (
  "id" serial PRIMARY KEY,
  "courseId" integer NOT NULL REFERENCES "public"."Course"("id") ON DELETE CASCADE,
  "questionId" text NOT NULL,
  "choiceId" text,
  "questionTextDe" text,
  "questionTextEn" text,
  "extractedPrice" integer NOT NULL,
  "validatedPrice" integer NOT NULL,
  "currency" text NOT NULL DEFAULT 'EUR',
  "description" text NOT NULL,
  "stripeProductId" text,
  "stripePriceId" text,
  "confidence" text DEFAULT 'high',
  "validatedAt" timestamptz,
  "validatedBy" uuid REFERENCES "public"."User"("id") ON DELETE SET NULL,
  "created_at" timestamptz DEFAULT now(),
  "updated_at" timestamptz DEFAULT now()
);

-- Add partial unique index for non-choice questions (choiceId IS NULL)
-- Ensures only one mapping per courseId + questionId for questions without choices
CREATE UNIQUE INDEX "CourseAddonMapping_unique_no_choice" 
ON "public"."CourseAddonMapping" ("courseId", "questionId") 
WHERE "choiceId" IS NULL;

-- Add partial unique index for choice-based questions (choiceId IS NOT NULL)
-- Ensures uniqueness per courseId + questionId + choiceId for questions with choices
CREATE UNIQUE INDEX "CourseAddonMapping_unique_with_choice" 
ON "public"."CourseAddonMapping" ("courseId", "questionId", "choiceId") 
WHERE "choiceId" IS NOT NULL;

COMMENT ON TABLE "public"."CourseAddonMapping" IS 'Stores validated add-on price mappings from Formbricks surveys';
COMMENT ON COLUMN "public"."CourseAddonMapping"."choiceId" IS 'Formbricks choice ID for multiple choice questions (null for non-choice questions like OpenText, Date, FileUpload, etc.)';
COMMENT ON COLUMN "public"."CourseAddonMapping"."extractedPrice" IS 'Price extracted from question text (in cents)';
COMMENT ON COLUMN "public"."CourseAddonMapping"."validatedPrice" IS 'Admin-validated price (in cents), can override extracted price';
COMMENT ON COLUMN "public"."CourseAddonMapping"."confidence" IS 'Confidence level: high, medium, or low';
COMMENT ON COLUMN "public"."CourseAddonMapping"."stripeProductId" IS 'Stripe Product ID for this add-on';
COMMENT ON COLUMN "public"."CourseAddonMapping"."stripePriceId" IS 'Stripe Price ID for this add-on';

CREATE TABLE "public"."CourseEnrollmentAddon" (
  "id" serial PRIMARY KEY,
  "enrollmentId" integer NOT NULL REFERENCES "public"."CourseEnrollment"("id") ON DELETE CASCADE,
  "addonMappingId" integer NOT NULL REFERENCES "public"."CourseAddonMapping"("id") ON DELETE RESTRICT,
  "priceAtPurchase" integer NOT NULL,
  "currency" text NOT NULL DEFAULT 'EUR',
  "created_at" timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX "CourseEnrollmentAddon_enrollmentId_addonMappingId_key"
  ON "public"."CourseEnrollmentAddon" ("enrollmentId", "addonMappingId");
CREATE INDEX "CourseEnrollmentAddon_enrollmentId_idx" ON "public"."CourseEnrollmentAddon" ("enrollmentId");
CREATE INDEX "CourseEnrollmentAddon_addonMappingId_idx" ON "public"."CourseEnrollmentAddon" ("addonMappingId");
COMMENT ON TABLE "public"."CourseEnrollmentAddon" IS 'Tracks which add-ons were selected and purchased for each course enrollment';
