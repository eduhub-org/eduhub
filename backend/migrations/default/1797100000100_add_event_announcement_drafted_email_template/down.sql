DELETE FROM "public"."MailTemplate" WHERE "type" = 'EVENT_ANNOUNCEMENT_DRAFTED';

DELETE FROM "public"."MailTemplateType" WHERE "value" = 'EVENT_ANNOUNCEMENT_DRAFTED';
