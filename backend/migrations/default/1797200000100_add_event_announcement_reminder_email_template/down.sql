DELETE FROM "public"."MailTemplate" WHERE "type" = 'EVENT_ANNOUNCEMENT_REMINDER';

DELETE FROM "public"."MailTemplateType" WHERE "value" = 'EVENT_ANNOUNCEMENT_REMINDER';
