-- Tickets are defined and bought in EduHub (ADR 0015); the add-ons read from
-- Formbricks answers and their Stripe prices are gone. The survey columns on
-- Course and Program stay: applications to free courses still use them.
DROP TABLE "public"."CourseEnrollmentAddon";
DROP TABLE "public"."CourseAddonMapping";
