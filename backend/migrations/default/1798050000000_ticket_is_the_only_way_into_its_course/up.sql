-- A course with a Ticket is joined by buying it (ADR 0015), whatever its
-- registration type: free and paid tiers live on every direct type, so the type
-- alone does not say whether money is due. A hidden tier counts too: hiding the
-- last one stops the sale and does not open the course for free.
CREATE OR REPLACE FUNCTION "public"."course_sells_tickets"(course_row "public"."Course")
RETURNS boolean
LANGUAGE sql
STABLE
AS $$
  SELECT (course_row."registrationType" LIKE 'DIRECT%'
          OR course_row."registrationType" = 'APPROVAL_WITH_INPUT_AND_PAYMENT')
    AND COALESCE(course_row."externalRegistrationLink", '') = ''
    AND EXISTS (
      SELECT 1
      FROM "public"."Ticket" t
      JOIN "public"."TicketOption" o ON o."ticketId" = t."id"
      WHERE t."courseId" = course_row."id" AND o."kind" = 'TIER'
    );
$$;
COMMENT ON FUNCTION "public"."course_sells_tickets"("public"."Course") IS
  E'Whether people get into this course only by buying its Ticket.';

-- The option of every Ticket and add-on an Order holds, one entry per place, as
-- ticket_option_in_checkout_count counts them. A buyer who tries again must not
-- be kept out by the places of their own open checkout.
CREATE OR REPLACE FUNCTION "public"."order_held_option_ids"(order_row "public"."Order")
RETURNS jsonb
LANGUAGE sql
STABLE
AS $$
  SELECT COALESCE(jsonb_agg(held."ticketOptionId"), '[]'::jsonb)
  FROM (
    SELECT e."ticketOptionId"
    FROM "public"."CourseEnrollment" e
    WHERE e."orderId" = order_row."id" AND e."ticketOptionId" IS NOT NULL AND NOT e."isTest"
    UNION ALL
    SELECT a."ticketOptionId"
    FROM "public"."CourseEnrollmentTicketAddon" a
    JOIN "public"."CourseEnrollment" e ON e."id" = a."courseEnrollmentId" AND e."orderId" = a."orderId"
    WHERE a."orderId" = order_row."id" AND a."ticketOptionId" IS NOT NULL AND NOT e."isTest"
  ) held;
$$;
COMMENT ON FUNCTION "public"."order_held_option_ids"("public"."Order") IS
  E'Ticket options this Order holds a place of, one entry per place.';

-- Participants cannot confirm themselves in a course that sells Tickets.
-- Otherwise as in migration 1797950000000.
CREATE OR REPLACE FUNCTION "public"."course_enrollment_guard_participant_changes"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  session json;
  caller_role text;
  caller_id text;
  berlin_today date;
  course_row record;
  active_count bigint;
BEGIN
  session := NULLIF(current_setting('hasura.user', true), '')::json;
  caller_role := session ->> 'x-hasura-role';
  caller_id := lower(session ->> 'x-hasura-user-id');

  IF caller_role IS NULL OR caller_role IN ('admin', 'org_admin') THEN
    RETURN NEW;
  END IF;

  IF caller_role = 'instructor' AND EXISTS (
    SELECT 1 FROM "public"."CourseInstructor"
    WHERE "courseId" = NEW."courseId" AND "userId"::text = caller_id
  ) THEN
    IF TG_OP = 'UPDATE'
       AND NEW."motivationLetter" IS DISTINCT FROM OLD."motivationLetter"
       AND NEW."userId"::text IS DISTINCT FROM caller_id THEN
      RAISE EXCEPTION 'A motivation letter can only be changed by its author'
        USING ERRCODE = 'check_violation', HINT = 'enrollment_guard';
    END IF;
    RETURN NEW;
  END IF;

  IF caller_id IS NULL OR NEW."userId"::text IS DISTINCT FROM caller_id THEN
    RAISE EXCEPTION 'Participants can only change their own enrollment'
      USING ERRCODE = 'check_violation', HINT = 'enrollment_guard';
  END IF;

  berlin_today := (now() AT TIME ZONE 'Europe/Berlin')::date;

  IF TG_OP = 'INSERT' THEN
    IF NEW."motivationRating" IS DISTINCT FROM 'UNRATED' OR NEW."invitationExpirationDate" IS NOT NULL
       OR NEW."cancellationRequestedAt" IS NOT NULL OR NEW."cancellationRequestReason" IS NOT NULL THEN
      RAISE EXCEPTION 'Participants cannot set rating, invitation deadline or a cancellation request when registering'
        USING ERRCODE = 'check_violation', HINT = 'enrollment_guard';
    END IF;
  ELSE
    IF NEW."motivationRating" IS DISTINCT FROM OLD."motivationRating"
       OR (NEW."invitationExpirationDate" IS DISTINCT FROM OLD."invitationExpirationDate"
           AND NEW."invitationExpirationDate" IS NOT NULL) THEN
      RAISE EXCEPTION 'Participants cannot change rating or invitation deadline'
        USING ERRCODE = 'check_violation', HINT = 'enrollment_guard';
    END IF;

    -- Anything but a re-registration after a cancellation.
    IF NOT (OLD.status = 'CANCELLED' AND NEW.status IS DISTINCT FROM OLD.status) THEN
      IF NEW."motivationLetter" IS DISTINCT FROM OLD."motivationLetter"
         OR (OLD."termsAcceptedAt" IS NOT NULL
             AND NEW."termsAcceptedAt" IS DISTINCT FROM OLD."termsAcceptedAt") THEN
        RAISE EXCEPTION 'Participants cannot change motivation letter or terms acceptance here'
          USING ERRCODE = 'check_violation', HINT = 'enrollment_guard';
      END IF;

      IF NEW."cancellationRequestedAt" IS DISTINCT FROM OLD."cancellationRequestedAt"
         OR NEW."cancellationRequestReason" IS DISTINCT FROM OLD."cancellationRequestReason" THEN
        IF OLD."cancellationRequestedAt" IS NOT NULL
           OR NEW."cancellationRequestedAt" IS NULL
           OR NEW.status IS DISTINCT FROM OLD.status
           OR OLD.status NOT IN ('APPLIED', 'WAITLIST', 'INVITED', 'CONFIRMED', 'REGISTERED')
           OR NOT "public"."course_enrollment_is_paid"(OLD) THEN
          RAISE EXCEPTION 'A cancellation can be requested once, for a paid enrollment'
            USING ERRCODE = 'check_violation', HINT = 'enrollment_guard';
        END IF;
        NEW."cancellationRequestedAt" := now();
        NEW."cancellationRequestReason" := NULLIF(left(btrim(NEW."cancellationRequestReason"), 2000), '');
      END IF;

      IF NEW.status IS NOT DISTINCT FROM OLD.status THEN
        RETURN NEW;
      END IF;

      IF NEW.status IN ('CANCELLED', 'ABORTED')
         AND OLD.status IN ('APPLIED', 'WAITLIST', 'INVITED', 'CONFIRMED', 'REGISTERED') THEN
        IF "public"."course_enrollment_is_paid"(OLD) THEN
          RAISE EXCEPTION 'A paid enrollment is cancelled through the organizer'
            USING ERRCODE = 'check_violation', HINT = 'enrollment_guard';
        END IF;
        RETURN NEW;
      END IF;

      -- On a paid course, or one with a Ticket, an invitation is accepted by
      -- buying: the Stripe webhook or buyTicket confirms it, never the participant.
      IF OLD.status = 'INVITED' AND NEW.status = 'CONFIRMED'
         AND OLD."invitationExpirationDate" >= berlin_today
         AND NOT EXISTS (
           SELECT 1 FROM "public"."Course"
           WHERE id = NEW."courseId"
             AND "registrationType" IN (
               'DIRECT_CONFIRMATION_AND_PAYMENT', 'DIRECT_WITH_INPUT_AND_PAYMENT', 'APPROVAL_WITH_INPUT_AND_PAYMENT'
             )
         )
         AND NOT EXISTS (
           SELECT 1 FROM "public"."Course" c
           WHERE c.id = NEW."courseId" AND "public"."course_sells_tickets"(c)
         ) THEN
        RETURN NEW;
      END IF;

      RAISE EXCEPTION 'Participants cannot change an enrollment from % to %', OLD.status, NEW.status
        USING ERRCODE = 'check_violation', HINT = 'enrollment_guard';
    END IF;
  END IF;

  -- Entering the course: a new registration or one after a cancellation. A
  -- request from the earlier participation does not carry over.
  IF TG_OP = 'UPDATE' THEN
    NEW."cancellationRequestedAt" := NULL;
    NEW."cancellationRequestReason" := NULL;
  END IF;

  SELECT "registrationType", "applicationEnd", "maxParticipants"
    INTO course_row
    FROM "public"."Course"
    WHERE id = NEW."courseId";

  IF course_row."applicationEnd" IS NULL OR course_row."applicationEnd" < berlin_today THEN
    RAISE EXCEPTION 'Registration for this course is closed'
      USING ERRCODE = 'check_violation', HINT = 'enrollment_guard';
  END IF;

  -- An application with payment is made by buying a Ticket (admin secret), and
  -- such a course has no waitlist: no status lets a participant in here.
  IF NEW.status = 'WAITLIST'
     AND course_row."registrationType" IS DISTINCT FROM 'APPROVAL_WITH_INPUT_AND_PAYMENT' THEN
    RETURN NEW;
  END IF;

  IF NEW.status = 'APPLIED' AND course_row."registrationType" = 'APPROVAL_WITH_INPUT' THEN
    RETURN NEW;
  END IF;

  IF NEW.status = 'CONFIRMED' AND EXISTS (
    SELECT 1 FROM "public"."Course" c
    WHERE c.id = NEW."courseId" AND "public"."course_sells_tickets"(c)
  ) THEN
    RAISE EXCEPTION 'This course is joined by buying a Ticket'
      USING ERRCODE = 'check_violation', HINT = 'enrollment_guard';
  END IF;

  IF NEW.status = 'CONFIRMED'
     AND course_row."registrationType" IN ('DIRECT_CONFIRMATION', 'DIRECT_WITH_INPUT') THEN
    IF course_row."maxParticipants" IS NOT NULL THEN
      -- Serialize registrations for the same course until commit, or two
      -- concurrent ones could both see the last free place. An advisory lock
      -- rather than FOR UPDATE on the Course row, so organizers editing the
      -- course are not blocked by it.
      PERFORM pg_advisory_xact_lock(hashtext('CourseEnrollmentCapacity'), NEW."courseId");
      -- Places held (as course_active_participant_count) plus the places
      -- reserved for the waitlist (as course_waitlist_count): a free place goes
      -- to the waitlist first, through the organizer. This row is in neither
      -- count, being new or CANCELLED.
      SELECT COUNT(*) INTO active_count
        FROM "public"."CourseEnrollment"
        WHERE "courseId" = NEW."courseId"
          AND status IN ('CONFIRMED', 'INVITED', 'REGISTERED', 'WAITLIST')
          AND NOT "isTest";
      IF active_count >= course_row."maxParticipants" THEN
        RAISE EXCEPTION 'This course is full'
          USING ERRCODE = 'check_violation', HINT = 'enrollment_guard';
      END IF;
    END IF;
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'Participants cannot register for this course with status %', NEW.status
    USING ERRCODE = 'check_violation', HINT = 'enrollment_guard';
END;
$$;
