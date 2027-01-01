---
title: Setting up a course
slug: organizers/course-setup
audience: [organizer, admin]
order: 10
language: en
summary: Creating a course, unique titles, the description and settings, registration types, certificates and publishing.
---

## Creating a course

Only Org Admins and Admins can create courses. Open **Manage Courses**, choose the program tab the course belongs to, and click **Add Course** (or **Add Event** / **Add Degree**). The course is created immediately as **Untitled Course**, with the program's default deadline and an online location. You then fill in everything else.

You can also let the [Assistant](assistant.md) create the course and draft its texts.

### When there is no program yet

Every course belongs to a program. If you don't see any program of this kind yet, **Manage Courses** says so and shows **Create course program** (or **Create events program** / **Create degree program**). Click it and confirm with **Create**. If you manage several organizations, first choose the one the program belongs to. The button only appears while none of your organizations has a program of this kind; once one exists, further programs are created under **Settings → Programs** (Org Admins who may manage settings, and platform admins). The program is created as **New Program**, and you can change its title, dates and other settings afterwards. You only see the button for the kinds of programs you are allowed to manage. Otherwise, ask a platform admin to set up the program.

### Course titles must be unique

Within a course or degree program, every course needs its own title. Upper and lower case and spaces at the start or end don't count as a difference. If the title is taken, you see: "This program already has “…”. Titles must be unique within a program." Event programs are exempt: several events may have the same title.

## Texts and basic information

On the **Description** tab of the course's manage page you fill in:

- **Short Description** (up to 500 characters), shown at the top of the course page.
- **Info Block 1** and **Info Block 2**, each with a heading and text.
- **Weekday**, **Start Time** and **End Time**, if the course takes place regularly.
- **Language** of the course.
- **Maximum number of participants**. Leave it empty for no limit. When the course is full, people can only join the waitlist.
- **Location**: add a **Link or Address** per location with **Add location**, for example an online meeting or a room. An online meeting link is shown only to the course's participants (confirmed, registered or completed), its instructors, Org Admins allowed to manage the program and Admins; everyone else sees just "Online".

**Learning Goals** are only shown for courses with an Achievement Certificate.

### Live preview

Next to the form, **What visitors see** shows the public page of the course, event or degree, even before it is published. The preview shows what you type right away, before it is saved, and outlines the part you are editing. Every field still saves automatically.

- **Desktop** and **Phone** switch the size of the preview.
- On a phone, **Edit** and **Preview** switch between the form and the page. What you typed is kept.
- The preview shows what people see who are not logged in. Registering, applying and buying don't work there, and links lead nowhere.

## Settings in the course list

The title, the cover image with its credits, the learning goals and the settings below are managed by the organization: only Org Admins and Admins can change them, instructors can't. Prices are the exception: instructors can set them in the Ticket too. You find them in the expanded row of the course under **Manage Courses**, grouped into four cards. You can also change the title and the registration deadline in the list itself.

**Title and image**: the title, the cover image and its credits.

**How people join**:

- **Registration type**: switch on **External registration**, **Application process**, **Questionnaire** or **Payment**. An application process always includes a questionnaire. Combined with payment, people pay when they apply: see [Applications with payment](paid-applications.md). The line **Registration type** sums up the result, for example "Direct Confirmation with Short Text".
- **Application Questionnaire**: the Formbricks questionnaire people use to apply to a free course with an application process. If none is set here or as the program's default, they write a **Motivation Letter**. Direct registration has no Formbricks questionnaire; if **Questionnaire** is switched on, people write a short text there.
- **Prices** of paid courses are only set in the [Ticket](ticket.md). When you switch **Payment** on, **Go to the Ticket** takes you straight there. Degrees have no Ticket, so **Payment** can't be switched on for them.
- **Registration deadline** and **Show available places on the offering's page**.

**Instructors** (for events: **Organizers**): who runs the course, plus the instructors' fee and certificates.

**Add-ons**: everything not every offering needs, each with a switch. An add-on is on as soon as it is in use. If switching it off would delete something, EduHub asks first.

- **Participant chat**: whether the course has a course chat. Once a chat exists, it can't be switched off here.
- **Email Templates**, including when the Session reminder is sent: off, or 2 hours to 1 week before the first Session. On courses with application and payment there are two emails for a received application: **Application Received (Paid)** with the total, and **Application Received** when there was nothing to pay. When a paid application ends before it is accepted, **Paid Application Declined** or **Paid Application Withdrawn** is sent, with the amount that is refunded; **Application Declined** is only used there when there was nothing to pay. Courses with direct registration that sell Tickets likewise use **Payment Confirmed** with the total, also for a direct debit that is still to be collected, and **Registration Confirmed** when there was nothing to pay. Someone who only buys Tickets for others gets **Ticket order confirmed** with every Ticket of the order.
- **Award certificates**: which certificates the course can award (Attendance Certificate, Achievement Certificate), the ECTS credits and the **Maximum Missed Sessions**.
- **Part of the following degrees** and **Sliders & widgets**: the degrees the offering counts towards, and the sliders and widgets that show it. As an Org Admin you can choose groups of your own organization and degrees you are allowed to manage yourself. EduHub also shows links only admins can change, but then you can't switch the add-on off. If there is nothing for you to choose, the add-on is missing.
- **Funding Organizations**: who funds the offering. As an Org Admin you can add and remove every organization that has no API key. With an API key, an organization can fetch the participant report of the courses it funds (pseudonymised, without names), so only admins add and remove it. EduHub still shows it, and the add-on can't be switched off.

## What is still missing: the chart in the course list

The **Setup** column under **Manage Courses** shows a pie chart for every course, event and degree, and next to it how much is done, for example "7 of 9 done". The pie has one slice per tab: **Organization settings**, **Description**, **Dates** (**Programme** for events) and **Ticket**, as far as there is something to fill in. The colors mean:

- **Done** (green): it is filled in.
- **Missing** (orange): it should be there before people see the offering.
- **Recommended** (grey): still open, but not strictly necessary.

Click the chart to see all points. Clicking a point takes you to the matching tab of the manage page; the points under **Organization settings** open the expanded row of the course. The chart is always worked out from the current content, also for courses that are already published. Texts made up only of spaces count as empty.

| Point | When it counts | Without it |
|---|---|---|
| **Title**, **Cover image** | always | Missing |
| **Instructor** (**Organizer** for events) | courses and events | Missing |
| **External registration link** | with external registration | Missing |
| **Image credits** | once there is a cover image | Recommended |
| **Learning goals** | courses with an Achievement Certificate | Recommended |
| **Short description** | always | Missing |
| **Info block with heading and text** | always; one of the two is enough | Missing |
| **Address** | courses and events with an on-site location; one address for the location or one for every Session there | Missing for events, Recommended for courses |
| **Online meeting link** | courses and events that take place online | Recommended |
| **Maximum number of participants** | always | Recommended |
| **First session** | courses and events; with start and end | Missing |
| **Titles of all sessions** | courses and events | Recommended |
| **Ticket with a clear checklist** | if there is a Ticket or the registration type **Payment** requires one | Missing |

The chart is a hint: what you need in order to publish is described under [Publishing](#publishing).

## Publishing

A course only appears in the catalogue once it is published. Under **Manage Courses**, select the course and choose **Publish Selected**; **Unpublish Selected** takes it offline again. A course or event can only be published once it has at least one instructor (for an event, an organizer) and, if it has a Ticket, once its checklist is clear (see [Setting up a Ticket](ticket.md#checklist-and-publishing)). The **Published** column shows a green dot for published courses.

## Next steps

- Add the dates of the course: [Sessions](sessions.md).
- Once people register: [Handling registrations](registrations.md).
