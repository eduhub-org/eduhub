---
title: Setting up Event Announcements
slug: organizers/event-announcements
audience: [admin]
order: 70
language: en
summary: How admins set the News Channel and the Approvers for Event Announcements, decide per organization whether its Events are announced, and find the drafts on the News drafts page.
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

You find the **News drafts** page in the menu under **Management**. Each entry shows the Event, its first session, the status and a preview of the complete announcement as it would be posted:

- title and intro
- 📅 every session, or "from <date>, N sessions" for more than four sessions
- 📍 the place; for online sessions it only says "Online", never the meeting link
- 🎤 the speakers of the sessions
- **What you take away**, from the learning goals
- the link to the Event page

A line for which the Event has no data is left out. Sessions, place and speakers always come up to date from the Event: if you change them there, the preview changes too.

Approving, editing and rejecting are not possible on this page yet, and nothing is posted yet.
