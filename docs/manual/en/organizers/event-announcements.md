---
title: Setting up Event Announcements
slug: organizers/event-announcements
audience: [admin]
order: 70
language: en
summary: How admins set the News Channel and the Approvers for Event Announcements, decide per organization whether its Events are announced, approve or reject the drafts on the News drafts page, when approved announcements are posted, and how corrections and cancellation notices appear in the thread.
---

An **Event Announcement** presents a public Event in the **News Channel**, a room on the opencampus.sh chat server, a few days before its first session. Its facts (when, where, who speaks, what you take away, the link) always come from the Event itself; only a short intro is generated. Nothing is posted until an **Approver** has approved the draft. Admins set this up in two places; the drafts are on the **News drafts** page.

## News Channel and Approvers

Under **Settings** → **Chat**, in the **Event Announcements** section:

- **News Channel room ID**: the Matrix room ID of the room where announcements appear. It starts with "!". You can also paste a link to the room from Element; EduHub stores the room ID from it. While the field is empty, the feature is off and nothing is announced.
- **Approvers (email addresses)**: one address per line. These people get new drafts by email and decide on them; the first decision counts.

**Save** stores both. If an entry is not a valid email address or the room ID is invalid, nothing is saved and EduHub shows you the entry that is wrong.

## Which organizations are announced

Under **Settings** → **Organizations**, expand an organization's row and, in the **Activated features** section, tick **Announce Events in opencampus News**. Drafts are only made for the Events of these organizations. New organizations don't have it ticked; opencampus.sh does.

## When a draft is made

Every morning at 9:00, EduHub checks the Events. Seven days before the first session, a **draft** is made if

- the Event and its program are published,
- its organization has **Announce Events in opencampus News** ticked,
- its first session is still ahead and
- a News Channel room ID is set.

If an Event is created or published later, its draft is made the next morning. Each Event gets only one draft per News Channel.

A language model writes the intro, using only the Event's **Short Description** and its two **Info Blocks**: in German, or in English for English Events. All Approvers get an email with a link to the **News drafts** page.

## News drafts

You find the **News drafts** page in the menu under **Management**. Each entry shows the Event, its first session, the status, who decided and when, and a preview of the complete announcement as it would be posted:

- title and intro
- 📅 every session, or "from <date>, N sessions" for more than four sessions
- 📍 the place; for online sessions it only says "Online", never the meeting link
- 🎤 the speakers of the sessions
- **What you take away**, from the learning goals
- the link to the Event page

A line for which the Event has no data is left out. Sessions, place and speakers always come up to date from the Event: if you change them there, the preview changes too.

## Approving or rejecting

While nobody has decided on a draft yet, its **Intro** is shown above the preview:

- You can edit the intro. The preview shows your change shortly after you stop typing. Only the intro comes from the language model; check it for details that aren't in the Event.
- **Approve** approves the draft with the intro as it is in the field.
- **Reject** rejects it; the Event is then not announced.

Both ask you first and can't be changed afterwards. The first decision counts: if another Approver has already decided, yours is not saved and the page shows theirs. After that, the entry shows the status and **Decided by <name> on <date>**.

If the News Channel was changed or turned off after the draft was written, the draft can no longer be approved. For a new News Channel, a new draft is written the next morning.

A rejected draft stays rejected, even if you change the Event. Only if its first session moves afterwards is a new draft made, once the new first session is at most seven days away, and the Approvers get an email again.

If nobody has decided six days before the first session, the day before posting, all Approvers get one reminder by email. Nothing is posted without approval.

## Posting

An approved announcement is posted in the News Channel by the **News bot**, a separate chat account that may post only there:

- at 9:00 five days before the first session,
- right away when you approve it after that time,
- but never later than 24 hours before the first session. An announcement approved later is not posted.

The facts are filled in from the Event at the moment of posting, so changes you make up to then are included. After that, the entry shows **Posted in the News Channel on <date>**.

If posting fails, for example because the News bot is not a member of the room or its access token is missing, the entry shows the status **Failed** and the reason. Fix the cause; the next morning at 9:00 EduHub tries again, as long as the first session is more than 24 hours away.

## Corrections and cancellations

After posting, EduHub checks the announced Events every morning at 9:00, as long as they still have sessions ahead. Corrections are only posted until the first session starts.

**Corrections:** if the time or place of the first session changes, the News bot replies in the announcement's thread, for example with

- "⚠️ Neue Uhrzeit: Do., 14.01.2027, 18:00–20:00" or
- "⚠️ Neuer Ort: Wissenschaftspark, Kiel",

and in English ("⚠️ New time: …", "⚠️ New place: …") for English Events. A correction needs no approval because it contains no generated text. All Approvers get an email with the posted text. The same change is corrected only once. Because EduHub checks only once a day, a correction can appear up to a day later. Other changes, for example to speakers or further sessions, do not trigger a correction.

**Cancellations:** if an announced Event or its program is no longer published, EduHub posts nothing on its own. All Approvers get one email, and the entry on the **News drafts** page shows that the Event is no longer published. If the Event is cancelled, click **Post a cancellation notice in the thread** there. After you confirm, the News bot replies in the announcement's thread with "⚠️ Cancelled: this event will not take place as announced." (in German for German Events). This works only once; afterwards the entry shows **Cancellation notice posted in the thread on <date>**, and no more corrections are posted. If posting fails, for example because the News bot is not in the room, EduHub tells you and you can try again.
