# ADR 0014: Event Announcements: template facts, approved generated intro, own bot

## Status
Accepted (2026-12-18); not implemented yet

## Context

Event Announcements post public Events into the opencampus News chat a few
days before their First Session, with a short machine-written summary. A
generated text speaks for opencampus.sh in a public channel, and language
models invent people and promises when an Event's description is thin.

## Decision

- **Facts come from a template, not from the model.** Date and time, place,
  speakers, what you take away and the link are filled in from the Event's
  own data when the announcement is posted. The model writes only a two-to-three
  sentence intro and gets no other job. A line whose data is missing is left
  out instead of being generated.
- **Nothing generated is posted without an Approver.** Approval covers the
  intro only, so changes to time or place after approval need no new
  approval, and Announcement Corrections (pure template) are posted
  automatically.
- **A dedicated bot account per environment posts**, never the Matrix admin
  account the room provisioning uses. The News Channel's room is a setting
  admins edit in the app; what keeps staging out of the real channel is that
  the staging bot is not a member of it.
- **Announcements are recorded per Event and News Channel**, so routing by
  Course Group to further channels can be added without changing drafts,
  approvals or corrections.

## Considered Options

- *Let the model write the whole post*: shorter to build, but every fact would
  need checking by the Approver, and an unnoticed invented speaker goes public.
- *Post fully automatically*: removes the Approver's work, but nobody reads a
  generated text before it speaks for opencampus.sh. Revisit once drafts have
  proven reliable.
- *Room ID as an environment variable*: safer against a wrong room in the
  database, but admins could not change the channel themselves; the per-
  environment bot gives the same protection.

## Consequences

- Wording that is not in the Event's data cannot appear in an announcement;
  organizers have to enter it. An external speaker without an EduHub account
  is entered as a speaker by creating an account for them in the Event's
  sessions tab, as organizers already can; there is no separate free-text
  speaker field.
- The bot's access token is a separate secret per environment, and the bot
  has to be invited into each News Channel by hand.
