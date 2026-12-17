DELETE FROM "public"."MailTemplate" WHERE "type" = 'GUEST_ENROLLED_BY_ORGANIZER';

DELETE FROM "public"."MailTemplateType" WHERE "value" = 'GUEST_ENROLLED_BY_ORGANIZER';
