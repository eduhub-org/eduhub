# ADR 0010: Organizers enroll Guests without double opt-in

## Status
Accepted (2026-12-10). The privacy-policy paragraph it requires still needs
approval before release.

## Context

Until now a Guest (see `CONTEXT.md`) could only come into being by registering
themself: they type their details into the public form, and their Registration
only exists once they confirm their email address (double opt-in). That keeps
an address someone else typed from ever becoming a Registration or receiving
follow-up mail, and the privacy policy describes only this path.

At events, people turn up who never registered: walk-ins, colleagues brought
along. Organizers want them on the participant list and on a Name Tag right
away (issue #2282), but they can only add people who already have an account.

Alternatives considered:

- **Organizer starts the normal double opt-in.** No privacy change, but the
  person is not a Participant until they click a link, which at the door they
  rarely do.
- **Enroll with a name only, no email address.** Breaks the Guest model, which
  is tied to one email address, and leaves the person no way to cancel or have
  their data deleted.
- **Organizer enrolls the Guest directly, with name and email address, and the
  Guest is informed by email.** Chosen.

## Decision

An Organizer (or Admin) of a Course can enroll a Guest directly. The
Registration is confirmed at once, without double opt-in. The Guest receives an
information email in the Course's name with the privacy policy and their
personal manage link to cancel and have their data deleted, and no newsletter
opt-in. If the address already belongs to an account, that account is
enrolled instead; no second user is created for one address. This works even
when the public guest registration of the Course is switched off, which governs
only the public form.

## Consequences

- The privacy policy gains a paragraph on Organizers entering a Guest's data on
  their behalf, worded as a changed practice, not as newly documented existing
  practice.
- Unlike the public guest action, this one may tell its caller whether an
  address already has an account: it is only available to the course's Organizers, so
  it is not a membership oracle for anonymous visitors.
- Responsibility for having the person's consent to be listed moves to the
  Organizer who enrolls them; the information email is the person's way to
  object.
