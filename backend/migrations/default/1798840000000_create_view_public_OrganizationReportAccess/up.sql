-- Whether an organization can fetch the participant reports of the courses it funds, as plain
-- yes or no. functions/apiProxy gives access to whoever holds the organization's API key, and
-- "apiKeyHash" is set exactly as long as there is one.
--
-- Org Admins may only add and remove funding organizations without that access (#2409). They need
-- the answer for every organization, but must not read the hash. A Hasura role has one row filter
-- per table and org_admin_access only reads its own organizations in "Organization", hence a view
-- (like "OrganizationSettings").
CREATE VIEW "public"."OrganizationReportAccess" AS
SELECT
  o."id",
  coalesce(o."apiKeyHash", '') <> '' AS "hasReportAccess"
FROM "public"."Organization" o;

COMMENT ON VIEW "public"."OrganizationReportAccess" IS E'Whether an organization can fetch the participant reports of the courses it funds, i.e. has an API key. Readable via Hasura only by Org Admins. "id" is the Organization id.';
