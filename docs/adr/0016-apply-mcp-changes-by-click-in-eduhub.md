# ADR 0016: Changes drafted over MCP are applied by a click in EduHub

## Status
Accepted (2026-12-29), not built yet; revises points 2 and 4 of ADR 0006

## Context

ADR 0006 gives every client the same two steps, propose and apply. In the
Assistant only the Organizer's click applies, because its model never sees the
apply tool. An external client (e.g. Claude Code) does see it, so there only
the tool's description and the client's own permission prompt stand between a
draft and the course. That was acceptable for texts. With registration types
and Tickets a change can alter prices of a course that is on sale.

Two facts stand in the way of the same click over MCP:

- A Proposed Change is a signed token that contains the whole change. With a
  Ticket or a mail it is too long for a link, and a model may garble it.
- Hasura accepts any valid token of our Keycloak realm. A client that holds
  one can write to Hasura directly and skip the MCP server altogether.

## Decision

1. **No client can apply.** `apply_proposed_change` leaves the MCP server. A
   Proposed Change made over MCP answers with a short link to an EduHub page
   that shows before and after with Apply and Discard, and lists the person's
   other open changes. The client can ask what became of a change.
2. **Proposed Changes made over MCP are stored**, for 24 hours, readable only
   by the person they belong to, then deleted. There is no history. The checks
   on apply (person, role, staleness, rules) stay as in ADR 0006. In the
   Assistant nothing changes: its drafts stay signed and unstored.
3. **Clients log in with OAuth through Keycloak**, not with API keys. Their
   token is valid only for the MCP endpoint, which exchanges it for one that
   Hasura accepts. The client never holds a token Hasura would take.
4. **Clients are registered by us**: Claude Code and Claude (web and desktop)
   first, others on request. Nobody can register a client themselves.
5. **Every Organizer may connect a client**, with the rights they have anyway.
   The tools return course content and the number of Registrations, never
   data about participants.

## Considered options

- **Let clients apply, relying on their permission prompts:** no new storage
  and no page, but prompts can be switched off and differ between clients.
- **A click only for prices and registration types:** two rules to remember
  for little gain.
- **Personal API keys:** simpler to set up in a client, but long-lived secrets
  on people's machines, and Hasura would need a way to accept them.
- **The click without the restricted token:** much less work in Keycloak, but
  then the click is only a convention.

## Consequences

- Working from an external client means switching to the browser for each
  change. Related changes should therefore be one Proposed Change, e.g. a
  registration type together with its whole Ticket.
- We store drafts for the first time, so they need a table, permissions and a
  daily deletion.
- Course content goes to the AI provider the Organizer chose. The manual and
  the privacy policy have to say so.
