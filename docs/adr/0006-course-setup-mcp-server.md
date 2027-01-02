# ADR 0006: Course setup through an EduHub MCP server with propose and apply

## Status
Accepted; for external clients, ADR 0016 revises points 2 and 4 and the
consequence that Proposed Changes leave no record on the server (not built yet).
Narrowed for instructors by #2402 (see point 3).

## Context

The **Assistant** lets **Organizers** set up a course: its texts, its settings
and its Sessions. Organizers also want to do this from their own assistants
(Claude, ChatGPT, Le Chat, …) later. Hasura's GraphQL API already enforces
permissions, but it is too low-level for an LLM and knows none of the
course-setup rules.

## Decision

1. **The course-setup operations are an EduHub MCP server**, not tools private
   to the Assistant. The Assistant is its first client; in v2 external clients
   connect with OAuth through Keycloak and act as that Organizer under Hasura's
   normal permissions.
2. **Changes are two steps in the API itself.** An operation returns a
   **Proposed Change** (before and after); only an explicit apply saves it, and
   the apply checks the rules again. So no client, ours or an external one, can
   save a change in one step.
3. **v1 operations:** course texts (in the course's own language, since a
   Course has one set of texts; also drafted from pasted notes, in German or
   English), course settings, and Sessions. **Sessions can only be
   changed while the Course has no Registrations in any state** (applied,
   invited, waitlisted or confirmed); after that, organizers change them by
   hand and send the Session Change Notification themselves. Creating a course
   stays limited to Org Admins and Admins, as in Hasura today; instructors use
   the Assistant to fill in a course they were assigned to.
   *Narrowed by #2402:* instructors can only propose what they can change on the
   tabs of the manage page: short description, info blocks, language, weekday
   and times, maximum participants, and Sessions. Title, learning goals and the
   other settings are managed by the organization; the tools refuse them for
   instructors (`MANAGED_BY_ORGANIZATION`) at propose and at apply.
   Actions on people (moving up, invitations, attendance) and emails are out of
   scope.
4. **Where it runs and how it remembers proposals:** it is a Next.js API route
   in edu-hub (`/api/mcp`, Streamable HTTP). Callers send their Keycloak access
   token and Hasura role, which are passed to Hasura unchanged. A Proposed
   Change is not stored: the server signs it (HMAC) and the client hands it back
   to apply. The signed change names the proposing user and role and a
   fingerprint of the part of the course it touches, so apply refuses a
   proposal made against an older state.

## Consequences

- A thin layer sits between clients and Hasura; it must not grant more than the
  caller's Hasura role, so it calls Hasura with the caller's token, never as admin.
- Proposed Changes leave no record on the server: there is no list of pending
  proposals and no audit trail of who proposed what. Only anonymous counts of
  proposals created and applied are logged.
- Opening it to external clients means data leaves our setup through the
  Organizer's chosen LLM; that is the Organizer's decision and needs a privacy
  note and Keycloak OAuth client registration (v2).
