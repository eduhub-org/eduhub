# ADR 0015: Define Tickets in EduHub, not in a Formbricks questionnaire

## Status
Accepted (2026-12-08); paid applications and refunds added 2026-12-22

## Context

A paid course with options is set up today across two systems:

1. In Formbricks, the organizer builds a link survey with the hidden fields
   `eduhubUserId` and `eduhubCourseId`, turns on the completion event and
   writes prices into the answer labels as text ("Certificate (+€50)").
2. In EduHub (Manage Courses, expanded course row), the organizer pastes the
   survey URL, enters the base price in cents, runs "Validate Add-ons", which
   extracts prices from the labels by regex, and confirms each price again in
   cents next to raw question and choice IDs.

This fails the people who set up most tickets, organizers who are not
technical, and lets setup errors reach buyers:

- Prices live twice (labels and `CourseAddonMapping`) and drift apart; removed
  choices and old surveys leave mappings behind, and the UI cannot delete them.
- After the survey, EduHub polls Formbricks for the response. If it is not
  found (missing hidden fields, timing), the buyer pays the base price only and
  nobody is told.
- The program default survey is saved without any check, and each course still
  validates its add-ons on its own.
- Formbricks has no notion of capacity, so limited options cannot be enforced
  there.

Alternatives considered:

- **Guide the two-system setup** (wizard, live checks, deep links). Still two
  sources of truth and the response polling.
- **Define the Ticket in EduHub and generate the Formbricks survey from it.**
  One source of truth, but keeps the polling and the iframe, and capacity must
  be enforced in EduHub anyway.
- **Define and collect the Ticket in EduHub; Formbricks only for application
  questionnaires.** Chosen.
- **Drop Formbricks everywhere.** Application questionnaires use it well; out
  of scope.

## Decision

A **Ticket** (see `CONTEXT.md`) is defined and bought entirely in EduHub, for
every course with direct registration, free or paid, and for every paid course
whose organizers select participants. A course is paid when at least one of
its prices is above 0.


- **Ticket Tiers**: the buyer picks exactly one; its price replaces the base
  price. Eligibility (e.g. student) is the buyer's own statement.
  Free tiers (price 0) are allowed.
- **Add-ons**: optional extras on top of the tier.
- **Option Capacity** per tier and add-on. Paid purchases and open checkouts
  count; an open checkout releases its count when the Stripe session expires.
  Sold-out options stay visible, greyed out.
- **Ticket Template** per Program, copied into a course once, when it first
  gets a direct registration type.
- **Conditions**, one kind only: an Add-on or Ticket Question can be limited
  to buyers who chose certain Ticket Tiers or Add-ons. Conditions do not chain.
- **Ticket Questions** collect information and never change the price. Types: short text, long text, single choice,
  multiple choice and checkbox, each required or optional. Answers appear in
  the course's participant list and CSV export.
- **Several Tickets in one Order** (decided 2026-12-18): a buyer can buy
  Tickets for other people in the same checkout.
  - Only on courses without selection. Where organizers select participants,
    the Ticket Questions are a personal application, so everyone buys their
    own Ticket.
  - Each person gets their own Ticket Tier and Add-ons; every Ticket counts
    towards Option Capacity.
  - The buyer names each other person (at least name and email) and answers
    the Ticket Questions for everyone in the same step. Each person can
    correct their own answers later.
  - Each other person gets an email ("{buyer} has registered you for …") and
    is registered at once, like a guest registration; they can create an
    account later, e.g. to get their certificate.
  - The buyer does not have to take part: "I'm taking part myself" is a
    checkbox, ticked by default.
  - One Ticket of an Order can be cancelled and refunded on its own; the
    cancellation rules of AGB § 7 apply to each Ticket.
  - At most 10 Tickets per Order by default; organizers can change the limit
    under "More options".

- **VAT per option**: each tier and add-on has a VAT rate, defaulting to the
  organization's `defaultVatRate`; the organizer can choose another rate or
  exempt under "More options" (e.g. an exempt course with a dinner at 19%).
  To be confirmed with bookkeeping before release.

Formbricks remains only for applications to free courses; paid courses with
selection use Ticket Questions instead (decided 2026-12-18). The Formbricks
enrollment survey, "Validate Add-ons", `CourseAddonMapping` and the response
polling are removed (no course used them in the 2026-11-05 backup).

Removed with #2341 and #2358, together with the base price and its checkout. On
2026-12-28 production had no `CourseAddonMapping` and no
`CourseEnrollmentAddon`; two free courses with direct registration still used a
survey, and their new registrations are asked for a text instead. The survey
URL columns on `Course` and `Program` stay, because applications to free
courses use the same ones.

Setting up: a **Ticket** tab on the course's manage page, with a live preview
of what the buyer sees. Prices are entered in euros with decimals. A course
cannot be published until its Ticket passes the checks (at least one tier,
no empty names; on a paid course, a tier priced 0 must be confirmed by the
organizer); the tab lists what is missing. After the first sale, prices and options can still change for new buyers; a sold
option can be hidden but not deleted.

Ticket tab layout, settled with the prototype (variant A, 2026-12-18): the
editor (tiers, add-ons, questions, each with "More options" for description,
VAT, condition and hiding) on the left; beside it, sticky, the checklist of
what is missing, the publish button and the live preview of the buying page.

Public course page: every tier with its price when there are up to three,
otherwise "from" the cheapest.

Paid courses keep today's model for refusals: the buyer pays first, the
organizers may decline the registration, and EduHub refunds the money.
This also holds where organizers select participants (e.g. the coding
courses, decided 2026-12-18): their questions are Ticket Questions, answered
in the same step as choosing and paying, not a separate questionnaire before
or after. The AGB already allow this: § 4 lets the fee be taken with the
application and promises a full, immediate refund to the original payment
method if the application is not accepted; § 3 makes the contract start only
with the organizer's confirmation.

### Paid applications and refunds (decided 2026-12-22)

Applying and paying, on courses where organizers select participants:

- These courses have their own registration type,
  `APPROVAL_WITH_INPUT_AND_PAYMENT`. Free application courses
  (`APPROVAL_WITH_INPUT`) keep Formbricks. A Ticket Template is copied into a
  course of the new type like into one with direct registration.
- The Application stays open until the deadline, also when every place is
  taken; there is no waitlist, as undecided applicants are the reserve. The
  buying page says when all places are taken.
- Only accepted people count towards Option Capacity and course places. The
  organizer is warned before accepting someone beyond a limit.
- Until accepted, an applicant can withdraw themselves and gets a full
  refund: under AGB § 3 there is no contract yet. They can apply again while
  applications are open. Once accepted, a paid Ticket is cancelled through a
  cancellation request, as everywhere.

Deciding:

- Accepting confirms the applicant at once (`CONFIRMED`), without an
  invitation or a deadline: they have paid already.
- Declining refunds in full, always, and is final. The confirmation states how
  many people are declined and the total refunded. A mistake is settled by
  adding the person by hand, with the payment outside EduHub.
- While a direct debit is still being collected, declining and withdrawing
  take effect at once and the refund follows when the money arrives.
- Organizers are reminded a week before the first Session about undecided
  applications. On the day it starts, the rest are declined and refunded.
  A course without a Session date gets only a reminder, two weeks after the
  application deadline.

When something goes wrong:

- Every refund that fails is mailed to the organizers. The decline or
  withdrawal stands; the applicant's row offers to try the refund again.
- A credit note that cannot be issued is tried again hourly for a day, then
  the organizers are mailed.
- When the holder of a paid Ticket has their data deleted, the organizers are
  mailed, without the person's name, and decide on a refund. An undecided
  applicant who does so is refunded in full without asking, as if they had
  withdrawn.

Ready for buying from other websites: a later widget (a "Buy ticket" button
on an organizer's own site) opens EduHub's buying page in a new tab or popup;
it cannot run inside an iframe there, because the Keycloak realm sets
`frame-ancestors 'self'` and Stripe Checkout cannot be framed. Built now so the
widget needs little later:

- The buyer's dialog also exists as its own page, `/course/{id}/ticket`: a
  dialog on the course page, a full page when opened directly, one component.
- The buyer chooses tier, add-ons and answers before logging in; the choice
  survives the Keycloak redirect. Nothing is held before checkout.
- The Stripe success and cancel URLs accept an optional return address. With
  the widget, the success page shows "Back to {site}" for return addresses the
  Program has registered; nothing else is followed.

Built on 2026-12-29 as a plain link in a new tab, without a script or popup: the
Ticket tab gives organizers the button's HTML and its address, and admins and
org admins register return websites (`allowedReturnOrigins`) in the program's
settings.

Buying page, settled with the prototype (branch `prototype/ticket-setup`,
variant D, 2026-12-18): one shop-like page with the order summary beside it.
It starts with a block for the buyer; "+ Add a person" adds a block with name
and email, its own Ticket Tier, Add-ons and Ticket Questions. Sections are
just "Ticket", "Extras" and "About you", unnumbered. An option's explanation
sits behind a small (i), opened by hover, focus or tap, not as text under
the option. Places chosen within the Order count against Option Capacity at
once ("None left" for the next person).

## Right of withdrawal (#2358)

`Ticket.rightOfWithdrawal` says whether consumers can withdraw within 14 days.
Courses and degrees have the right unless it is switched off; a paid event has
no default and cannot be published or sold before its organizers choose,
because the exemption only covers leisure events on a fixed date. The Order
keeps what applied when it was bought (`rightOfWithdrawal`,
`earlyStartAcceptedAt`, `contractFormedAt`). A withdrawal covers the whole
Order and refunds it in full, also when Sessions have been held.

## To check before release

- AGB § 7 needs to say that applicants can withdraw free of charge until they
  are accepted. The AGB are also copied in full into the
  APPLICATION_RECEIVED_PAID mail; both change together.
- AGB § 5 says registration and application data are collected with
  Formbricks; that no longer holds for Tickets. The privacy policy likely
  needs the same change.
- The AGB speak only of "der/die Teilnehmende". With Orders they need to say
  who the contracting party is when a buyer pays for others, and the privacy
  policy needs to cover the names and emails a buyer enters for others.
- All of these texts are checked legally before anything reaches `production`.

## Success criteria

- A new organizer sets up a Ticket with two tiers and two add-ons in under
  10 minutes, without help or documentation.
- No setup error reaches a buyer: every mistake is caught before the course is
  on sale.
