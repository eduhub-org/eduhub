---
title: Setting up Event Announcements
slug: organizers/event-announcements
audience: [admin]
order: 70
language: en
summary: How admins set the News Channel and the Approvers for Event Announcements and decide per organization whether its Events are announced.
---

An **Event Announcement** presents a public Event in the **News Channel**, a room on the opencampus.sh chat server, a few days before its first session. Its facts (when, where, who speaks, what you take away, the link) always come from the Event itself; only a short intro is generated. Nothing is posted until an **Approver** has approved the draft. Admins set this up in two places.

## News Channel and Approvers

Under **Settings** → **Chat**, in the **Event Announcements** section:

- **News Channel room ID**: the Matrix room ID of the room where announcements appear. It starts with "!". You can also paste a link to the room from Element; EduHub stores the room ID from it. While the field is empty, the feature is off and nothing is announced.
- **Approvers (email addresses)**: one address per line. These people get new drafts by email and decide on them; the first decision counts.

**Save** stores both. If an entry is not a valid email address or the room ID is invalid, nothing is saved and EduHub shows you the entry that is wrong.

## Which organizations are announced

Under **Settings** → **Organizations**, expand an organization's row and, in the **Activated features** section, tick **Announce Events in opencampus News**. Drafts are only made for the Events of these organizations. New organizations don't have it ticked; opencampus.sh does.
