# EduHub

Courses, events and degrees that people register for, and the organizers who run them.

## Language

### Taking part

**Course**:
Anything people register for: a course, an event or a degree, offered in a program.
_Avoid_: Offering (in code), Kurs/Veranstaltung used interchangeably

**Registration**:
A person's enrollment in a course, whatever its state. Direct registration needs no decision by an organizer; an application does.
_Avoid_: Sign-up (in code and copy)

**Registration Type**:
How people get into a course: by direct registration or by application, each free or paid, or by registering on an external site. It says whether the course sells a **Ticket**. Admins, and **Org Admins** once #2384 is done, can change it by hand at any time; a **Proposed Change** can change it only while nobody has registered yet (planned, #2385).
_Avoid_: registration mode, enrollment type

**Place**:
One of a course's limited participant slots (`maxParticipants`). A place is **held** by someone confirmed, registered or invited.
_Avoid_: Seat, spot (except in user-facing English copy)

**Waitlist**:
The people who registered while no place was open to them, in the order they registered. Free places belong to the waitlist first: a course reopens to newcomers only when it has more free places than people waiting.
_Avoid_: Queue

**Invitation**:
An offer of a held place that the invited person accepts by a deadline (the invitation's last day). On an application course they confirm it; on a paid course they accept it by paying. An invitation that is not accepted in time expires and frees its place. On a course with application and payment nobody is invited: accepting an applicant confirms them at once, as they have paid already.
_Avoid_: Offer, promotion (for the invitation itself)

**Moving up**:
An organizer giving someone on the waitlist a place: confirmed straight away on a free direct-registration course, or an invitation everywhere else.
_Avoid_: Promotion (in copy), automatic moving up — it is always the organizer's decision

**Declining**:
An invited person giving up their invitation. Its place is free again and the organizers are told. On a course with application and payment nobody is invited; there, declining is the organizer's final "no" to an applicant, who always gets the full amount back.

**Withdrawing**:
An applicant ending their own paid application before the organizers have decided on it. They always get the full amount back and can apply again while applications are open. Having their data deleted before a decision counts as withdrawing. Once accepted, a person sends a cancellation request instead.
_Avoid_: Cancelling (for a paid, undecided application), declining (that is the organizer's decision)

**Revoking an Order**:
A buyer withdrawing from the contract within 14 days (Widerruf, § 355 BGB), for all Tickets of the Order at once and with the full amount back. Only where the Order carries a right of withdrawal, which the Ticket sets when it is bought. In copy: "Vertrag widerrufen" / "Withdraw from contract".
_Avoid_: Withdrawing (that ends an undecided application), cancelling

**Event**:
A Course whose Program has type `EVENTS`. It follows every Course rule; it is not a separate concept.
_Avoid_: treating externally synced listings (e.g. Rausgegangen) as Events

**Setup Point**:
One thing a Course should have before people see it, such as a cover image or a first Session. It is either **needed to publish** or **recommended**, and which ones apply depends on the kind of Course (course, **Event** or degree) and its **Registration Type**. Always worked out from the Course itself, never stored.
_Avoid_: Requirement, task, todo

**Setup Status**:
How many of a Course's **Setup Points** are done, per tab of its manage page. Shown as a pie in the course list. (Planned, see #2405: a Course can only be published when every point needed to publish is done; a Course published before stays published and shows what is missing.)
_Avoid_: Course status (the old `Course.status`, which nothing updates), progress

**Course Phase**:
Where a Course stands: draft, registration open, registration closed, running or finished. Worked out from whether it is published, its registration deadline and its **Sessions**. (Planned.)
_Avoid_: Course status

**Next Step**:
The one thing an **Organizer** should do next for a Course, shown in the course list: deciding on applications, checking attendance, a missing **Setup Point**, or publishing. (Planned.)

**Course Group**:
A named set of Courses. A Course Group tied to a Program type holds all its published Courses on its own; the others hold the Courses put into them by hand. Only Course Groups owned by no organization can be rows on the start page; an organization's own Course Groups appear only in its course widget.
_Avoid_: category, slider (for the group itself)

**Session**:
One scheduled meeting of a Course, with a start and an end.

**Session Location**:
A place a Session takes place at. A Course's Session takes place at all of the Course's locations unless one was removed for that Session (e.g. a Session that is exceptionally online only); it always keeps at least one.

**First Session**:
The Course's Session with the earliest start time.

**Participant**:
Someone whose Registration is confirmed or registered and is not a test enrollment.

**Guest**:
A Participant without an EduHub account, known only by name, email address and optionally an organization. A Guest either registers themself and confirms their email address, or is enrolled by an Organizer and only informed.
_Avoid_: Gast-Account, anonymous participant; "guest" for people at an event who are not Participants (they are **Extra People**)

**Overbooking**:
More places held than the course has. Only organizers can overbook, and are warned before they do; people registering themselves never can.

### Attendance

**Attendance Record**:
One entry from an attendance source for a Session: a Zoom participant or a submitted check-in (LimeSurvey) response. Check-ins are kept as they came in. A Zoom record holds only the person's time inside the Session: someone in the meeting only before or after it gets no record. Many records match nobody (other courses, unsubmitted, unknown names).
_Avoid_: attendance (for a raw entry)

**Attendance**:
A Participant's result for one Session: attended or missed. It is set automatically from the Attendance Records, or by an Organizer as a Manual Attendance. Until a Session has been checked there is no Attendance: it is unknown, never missed. A checked Session with no Attendance Records at all makes everyone missed.

**Minimum Attendance Time**:
The share of a Session (50 %) someone must spend in the online meeting for it to count as attended. Several Zoom records of the same person (renamed for breakout rooms, phone dial-in) add up; time on two devices at once counts once. A check-in on site counts as attended regardless of time. When someone has both, the one that counts wins.

**Check-in Window**:
From 30 minutes before a Session starts to 30 minutes after it ends. Only check-ins inside it belong to the Session.

**Manual Attendance**:
An Attendance an Organizer set by hand. It always takes precedence over the automatic one, which is kept underneath and comes back when the Organizer reverts their setting.

**Attendance Location**:
Where an attended Attendance took place: on site (a Course location such as Kiel or Heide) or online. A Manual Attendance has none and is counted as "manual".

**Registration Location**:
The Course location stored on a Registration: the Attendance Location of the person's first attended Session, where an on-site check-in that day wins over online. A daily job sets it once and never changes it; the person does not choose it when registering. Registrations without an attended Session have none, as do many from before the summer term 2026. It decides the Registration's **Course Instance** and stays when the account is deleted.
_Avoid_: booked location, location the person registered for

### Paying

**Invoice**:
The numbered document (Rechnung) a buyer receives for a paid course or job posting. Paid by card or **Direct debit**, it exists only once the money is collected, so for a direct debit it follows days after the purchase. Bought on account (bank transfer), it is issued first and paid afterwards.
_Avoid_: Receipt, Beleg (for the invoice itself)

**Direct debit**:
Paying by SEPA Lastschrift: the course place or job posting is granted at checkout, but the money is collected days later, and the invoice is sent separately once it is.
_Avoid_: SEPA (on its own, in copy)

**Ticket**:
What is chosen for one person registering for a course, free or paid: exactly one **Ticket Tier**, any **Add-ons**, and answers to the **Ticket Questions**. Defined in EduHub, not in a questionnaire (ADR 0015).
_Avoid_: Enrollment survey, questionnaire (for the ticket itself)

**Ticket Tier**:
One of the mutually exclusive choices of a Ticket (e.g. student, regular, supporter), each with its own price, which may be 0. A paid Course has no other price. Eligibility is the buyer's own statement; nobody checks proof.
_Avoid_: Discount, price level

**Add-on**:
An optional extra with its own price, bought on top of the Ticket Tier (e.g. a dinner or a certificate).
_Avoid_: Addon mapping (in copy), choice

**Ticket Question**:
A question answered when buying a Ticket. It never changes the price (e.g. meal choice, T-shirt size). Where organizers select participants, the Ticket Questions are the application, answered together with paying.

**Order**:
One checkout in which a buyer pays for one or more Tickets, their own and other people's, each other person named with at least name and email (ADR 0015).

**Option Capacity**:
The most times a Ticket Tier or Add-on can be sold. Paid purchases and open checkouts count; an open checkout releases its count when its payment session expires. An option at capacity is **sold out**: buyers still see it, greyed out. With application and payment only accepted people count, and an option at capacity can still be applied for.
_Avoid_: Stock, inventory

**Ticket Template**:
A Program's default Ticket. It is copied into a course once, when the course first gets a direct registration type or application with payment; after that the course's Ticket is its own, and changes to the template do not reach it.

### Organizers

**Organizer**:
Someone who runs a course: its instructors and the admins of its organization who manage that kind of program.
_Avoid_: Kursleitung (as a role name in code)

**Admin**:
Someone with full access to everything on the platform, across all organizations. Not tied to any one organization.
_Avoid_: Super admin

**Org Admin**:
Someone who manages the programs of one organization, limited to the kinds of program (courses, events, degrees) they are allowed to manage.

### Experts

**Expert**:
A person who taught, spoke or mentored on the platform: an instructor of a course (an organizer for events), a speaker at a session, a mentor of a project or a mentor of an achievement option. Only active accounts count. The **Expert Directory** lists them so admins can find someone for a topic again.
_Avoid_: Referent:in (as the umbrella term), Dozent:in

**Expert Role**:
One thing an **Expert** did: one course they led, one session they spoke at, one project or achievement option they mentored. Search, match explanations and similarity all work per role, not per person.

**Last Active**:
The date of an **Expert's** most recent **Expert Role**: a course's program start, a session's start, or when a mentored project or achievement option was created.

**Expert Note**:
A dated entry an **Admin** or **Org Admin** writes about an **Expert**, e.g. what they talked about or when they are available. Notes from central admins are seen by admins only; notes from an org admin are seen by that organization's admins and by central admins. Written as if the expert will read them: they can ask to see them.
_Avoid_: Bewertung, rating (notes are facts, not judgements)

**Similar Expert**:
An **Expert** who did not match the words of a search, but one of whose **Expert Roles** is close to it in meaning. Shown below the keyword results, with the role that made them similar.

**Do Not Contact**:
A mark on a person that they do not want to be contacted about new formats. Admins and the org admins of their courses can set it; only admins can remove it. The **Expert Directory** greys them out, hides the contact buttons and leaves them out of exports.

### Projects

**Project**:
Work done by a team of participants within a course: proposed, carried out, submitted and reviewed. It can be listed in more than one course.

**Project Template**:
A project offered in a course for teams to take on. It is not worked on directly: each team gets its own **Project Copy**.
_Avoid_: Vorlage (in code)

**Project Copy**:
A team's own project, created from a **Project Template**. Its title comes from the template and can't be changed while it is still linked to that template.

**Project Team**:
The participants accepted onto a project. They do the work and decide on **Join Requests**.
_Avoid_: owner (for the team)

**Project Proposer**:
The person who started a project: whoever proposed it, created it in a course, or took on the **Project Template** it was copied from. For a **Project Copy** that is the team member who took on the template, never the template's creator. Being the proposer gives no say over the project once a team exists.
_Avoid_: owner

**Join Request**:
A participant's request to become a member of an existing **Project Team**. The team accepts or declines it; course instructors can as well.

**Project Page**:
The page showing one project. Anyone can see a published project or an open **Project Template**; every other project only the people who can see it in its course: its team, its proposer, its mentors, the course's instructors and participants.

**Passed Project**:
A project whose review rated it as passed, whether it has been published or not, and any project shown in the public showcase. A project rated as not passed and not shown in the showcase is not a passed project.

**Removing a project from a course**:
Taking a project out of one course. The project stays in every other course it is listed in, and is only deleted once no course is left. A **Passed Project** can't be taken out of its last course, since that would delete it.
_Avoid_: Deleting (when the project is still listed in other courses)

**Project Status**:
The phase a project is in, as organizers and teams see it: Project Template, Awaiting Confirmation, Ongoing, Sent Back, Submitted, Passed, Suggested for Publication, Published or Not Passed.
_Avoid_: Overview status, chip status, the raw lifecycle values (PROPOSED, ONGOING, …) in copy

**Project Confirmation**:
An **Organizer** fixing a proposed project's topic, **Project Team** and format so that work can start. Until then the project is **Awaiting Confirmation**, even if its team is just the **Project Proposer**.
_Avoid_: Team confirmation (it is the project that is confirmed, not only the team)

**Sent Back**:
A submitted project that a review returned to its **Project Team** for changes. It stops being sent back once the team submits it again.

**Needs Attention**:
The projects waiting for a decision that the viewer can make: a **Project Confirmation**, a review, and, for **Admins** only, publication. In the course list: the Courses whose **Next Step** is waiting. (The course list is planned.)

### Communication

**Session Reminder**:
One email per Participant per Course, sent a set Reminder Lead Time before the Course's First Session. It is sent at most once: moving the First Session or adding an earlier one does not send another. A Participant who registers after the reminder time but before the First Session starts gets it late rather than not at all.
_Avoid_: reminders for later Sessions, multiple reminders per Course

**Reminder Lead Time**:
How long before the First Session the Session Reminder goes out, set per Course in hours, or off to send none.

**Session Change Notification**:
The email organizers send by hand when Sessions are rescheduled or their Session Locations change. It says what the Session was before. Separate from the Session Reminder.

**Registration Confirmation**:
The email a person gets once their Registration is confirmed. It is the same for Events and other Courses: when and where it names follow the Course's Sessions and Session Locations, not its Program type.
_Avoid_: event confirmation vs. course confirmation as separate emails

### Announcements

**Event Announcement**:
A message in a News Room that tells the opencampus.sh community about an upcoming public Event, a few days before its First Session. It appears only after an Approver has approved its Announcement Draft. Its facts (when, where, who speaks, what you take away, the link) always come from the Event itself; only its short intro is generated.
_Avoid_: news post, Matrix message, Einzelveranstaltungs-Post

**News Room**:
A chat room on the opencampus.sh chat server where Event Announcements appear. The general News Room ("opencampus News") gets every announced Event.
_Avoid_: News Channel, Matrix room, Kanal; Course Chat (which belongs to one Course)

**Announcement Draft**:
The generated intro of an Event Announcement, waiting for an Approver. It is approved, edited and approved, or rejected; a rejected draft comes back only when the Event's First Session moves.
_Avoid_: Assistant output (the Assistant acts for one person and writes no drafts)

**Approver**:
An Admin who is told about new Announcement Drafts and decides on them. The first decision counts.
_Avoid_: Org Admin as Approver by default, editor, moderator

**Announcement Correction**:
A reply to an Event Announcement saying that the Event's time or place changed. It is posted without approval because it holds no generated text.
_Avoid_: Session Change Notification (the email organizers send by hand)

**Cancellation Notice**:
A reply to an Event Announcement saying that the Event will not take place as announced. When an announced Event is unpublished, nothing is posted on its own: the Approvers are told, and one of them may post the Cancellation Notice, once, because unpublishing does not always mean the Event is cancelled.
_Avoid_: Announcement Correction (a changed time or place, posted without anyone deciding); cancelling, which a Participant does to a Registration

**News bot**:
The chat account that posts Event Announcements, Announcement Corrections and Cancellation Notices. Each environment has its own, and it can post only in the News Rooms it was invited to; it is never the chat server's admin account, which creates Course Chats.
_Avoid_: Matrix admin, bot user, Assistant (which is not a chat account)

### Chat

**Chat Account**:
The opencampus.sh chat identity (`@<Chat Handle>:opencampus.sh`) of one EduHub account. Every EduHub account has exactly one, fixed by its Chat Handle; it is created on the chat server at the person's first confirmed Registration in a Course with a Course Chat or at their first chat login, whichever comes first. A person with two EduHub accounts therefore has two Chat Accounts.
_Avoid_: Matrix user, Element account; accounts on other chat servers (e.g. matrix.org), which are not Chat Accounts

**Chat Handle**:
The fixed name of a Chat Account. It is set when the EduHub account is created and never changes, not even when the person's name does.
_Avoid_: Matrix ID, username

**Course Chat**:
A Course's chat room. Participants enter it with their Chat Account; nobody from outside opencampus.sh can. A Participant is invited once their Registration is confirmed and is never removed automatically, not even after cancelling or dropping out; only Organizers remove people.
_Avoid_: Matrix room, Element room, Kanal, "SIS-Element"; "Element" names the app only

### Assistant

**Assistant**:
The in-app AI chat that answers questions about the platform, its courses and the asker's own data, and helps **Organizers** set up their courses. It acts only on behalf of the person chatting and can never see or do more than they can. It is plainly a machine: it has no human name or persona and never claims to be human.
_Avoid_: Chatbot, agent, bot (in copy), any persona name

**Proposed Change**:
A change to a course that the **Assistant**, or an AI assistant of the **Organizer's** own, has drafted for them, shown as before and after. Nothing is saved until the Organizer applies it with a click in EduHub; no assistant can apply one. They can also discard it. A Proposed Change can only touch a Course's Sessions or its **Registration Type** while nobody has registered for the Course yet, in any state (applied, invited, waitlisted or confirmed). It can only create a Course for someone who may already create one. (Planned, see ADR 0016 and #2383: today an own assistant can still apply a change itself, and none can change a Registration Type.)
_Avoid_: Action, auto-edit

**Report**:
A bug report or feature idea about the platform that a person sends through the **Assistant**. The Assistant drafts it; only the person's click sends it. Others with the same problem or wish join it instead of sending another, and everyone who sent or joined one sees its status and the team's public note. Admins triage Reports and read a weekly summary of them.
_Avoid_: Ticket, issue (in copy), feedback (that is the thumbs up or down on an answer)

### On site

**Name Tag**:
The printed badge one person wears at a Course's Session: for a Participant, for a course instructor, for an **Extra Person**, or blank for someone to fill in by hand.
_Avoid_: Badge (taken by project awards), Namensschild/Etikett used interchangeably in copy

**Role Line**:
The line on the **Name Tag** of a course instructor or an **Extra Person** that says what they do at the event ("Team", "Technik", "Moderation"), shown in place of an organization.

**Extra Person**:
Someone who gets a **Name Tag** but is not a Participant, such as a helper or technical staff. They are known only on the Organizer's own device and are not stored in EduHub; enrolling one makes them a Participant (with their account, or as a **Guest**) and they stop being an Extra Person.
_Avoid_: Guest, staff member (as a term)

### Funder reporting

**Course Instance**:
One bookable variant of a Course: one per Course location, with online counting as a location. A Course without locations has exactly one. Every Registration belongs to exactly one Course Instance: the one of its **Registration Location** or, when there is none or the Course no longer offers it, the one the platform shows the person (ONLINE before KIEL before HEIDE before any other location). The term exists for MOOChub and funders; inside EduHub a Course is still one Course.
_Avoid_: Session, course run, "Kurs" for a single location

**Certificate**:
A PDF EduHub issues to a person for a Course: an Attendance Certificate, an Achievement Certificate, or a Degree Certificate (the Achievement Certificate of a degree). It is **issued** when its PDF is created and **withdrawn** when an Organizer removes it. That it was issued, and when, outlives the PDF, including when the person deletes their account. Regenerating a PDF does not issue it again.
_Avoid_: Nachweis (in code), learning achievement; instructor certificates are not Certificates in this sense

**Funder Report**:
What a funding organization receives through the Participants API: one report per Course Instance of the Courses it funds, listing every Registration in it, including those of deleted accounts, under a participant id that only this funder can link.
_Avoid_: Report (that is a bug report or idea sent through the Assistant), participant export

## Relationships

- A **Course** has a number of **Places** and at most one **Registration** per person
- A **Waitlist** belongs to one **Course**; **Moving up** takes someone off it
- An **Invitation** holds one **Place** until it is accepted, declined or expires
- A **Course** has zero or more **Sessions**; when it has any, exactly one of them is its **First Session**
- A published course or event has at least one instructor (for an event, its **Organizers**); a degree has none
- A **Participant** receives at most one **Session Reminder** per **Course**
- An **Event** has at most one **Event Announcement** per **News Room**, and only if its organization allows its Events to be announced; one approved **Announcement Draft** covers every News Room it appears in
- An EduHub account has exactly one **Chat Account**; a **Course** has at most one **Course Chat**
- A **Session** has many **Attendance Records** and at most one **Attendance** per **Participant** (or person who completed the Course); a **Manual Attendance** overrides the automatic one
- An **Attendance Record** belongs to at most one **Attendance**; an **Attendance** can combine several Zoom **Attendance Records** of the same person
- A **Session** has at most one **Manual Attendance** per **Participant**
- A **Project** is listed in one or more **Courses**; removing it from its last course deletes it, so a **Passed Project** can't be removed from its last course
- A **Project Template** has zero or more **Project Copies**; deleting the template keeps the copies as projects of their own
- A **Passed Project** can't be deleted by anyone, **Admins** included
- A **Project** has exactly one **Project Status** at a time; **Needs Attention** differs between an **Admin** and an **Org Admin** looking at the same project
- A **Join Request** is announced to the **Project Team**; only a project with no team yet announces it to its mentors (or, without mentors, the course instructors)
- An **Expert** has one or more **Expert Roles** and zero or more **Expert Notes**; each note belongs to no organization (central admins) or exactly one
- An **Org Admin** sees only the **Experts** of their organization's courses, and only their organization's **Expert Notes**
- An **Assistant** conversation belongs to one person and acts with that person's rights only; a **Proposed Change** belongs to one **Course** and is applied by one of its **Organizers**
- A **Guest** is one person with one email address; enrolling a **Guest** whose address already has an account enrolls that account instead
- A Course's **Name Tags** are one per Participant, one per included course instructor, one per **Extra Person**, plus any blank ones; nobody gets two
- A **Course** has one or more **Course Instances**; every **Registration** belongs to exactly one of them
- A **Registration** has at most one **Certificate** of each kind; a **Certificate** appears in a **Funder Report** only once it is issued, and stays there with its withdrawal date once withdrawn
- Deleting an account changes nothing a **Funder Report** says about the person's **Registrations**; only the **Certificate** PDFs and personal data are deleted

## Example dialogue

> **Dev:** "Someone cancelled on a full paid event and nobody is waiting — does the place go to the next person who registers?"
> **Domain expert:** "Yes. Only when people are waiting does a free place belong to the **Waitlist**; then the organizer **moves someone up** with an **Invitation**, and the place is held until they pay or the deadline passes."

## Flagged ambiguities

- "Expertendatenbank" was the admin page of instructors and speakers. Resolved: it is the **Expert Directory**, and mentors of projects and achievement options are **Experts** too.
- "Invite" meant both the application decision (green rating) and moving someone up from the waitlist. Both are an **Invitation**: the same held place with a deadline; how it is accepted depends on the course (confirm or pay).
- "Attendance" meant both a raw Zoom/LimeSurvey entry and a Participant's result for a Session. Resolved: the entry is an **Attendance Record**, the result an **Attendance**.
- "Session reminder" meant three emails (24h, 1h, 15min) before sessions. Resolved: one email, before the First Session only, at the Course's Reminder Lead Time.
- "Project owner" meant both the person who started a project and the team running it, and a **Project Copy** treated the template's creator as its starter. Resolved: the **Project Proposer** is whoever started that project (for a copy, the team member who took on the template), and the **Project Team** decides on **Join Requests**.
- "Waiting for team confirmation" was used both for a project awaiting an organizer's go-ahead and for a person waiting to join a team. Resolved: the first is a project **Awaiting Confirmation** (an Organizer's **Project Confirmation**), the second a **Join Request**, decided by the **Project Team**.
- "Event confirmation mail" was asked for as a separate template from the course one. Resolved: there is one **Registration Confirmation**; a Course with a single Session simply reads like an event invitation because it has one date.
- "Course" in MOOChub v4 and the Participants API means what EduHub calls a Course, but a funder books and counts per location. Resolved: the per-location variant is a **Course Instance**; v1's "course id" was already one.
- "Chatbot" was used for the in-app AI help, and "instructors" for those who may change courses through it. Resolved: it is the **Assistant**, and course changes through it are for **Organizers** (and **Admins**), within the rights they already have.
- "Einzelveranstaltungen" was asked for in the opencampus News chat, with a "summary from Claude". Resolved: they are **Events**, including Events with several Sessions, announced once before the First Session; the summary is the generated intro of an **Announcement Draft**, not the **Assistant**.
- "Guests" was used both for people registered without an account and for unregistered helpers who need a name tag. Resolved: a **Guest** is a Participant without an account; a helper who is not a Participant is an **Extra Person**.
