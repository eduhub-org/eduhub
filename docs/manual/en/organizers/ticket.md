---
title: Setting up a Ticket
slug: organizers/ticket
audience: [organizer, admin]
order: 25
language: en
summary: The Ticket tab of a course with direct registration, ticket types with their prices, free ticket types, the most tickets per order, the checklist before publishing, selling and the price shown on the course page.
---

A **Ticket** is what one person chooses when registering for a course. For now it consists of **ticket types** (Ticket Tiers), for example "Student", "Regular" and "Supporter", each with its own price. Buyers pick exactly one; its price is what they pay for taking part.

## The Ticket tab

Courses with direct registration have a **Ticket** tab on their manage page. The editor is on the left; on the right, always in view, are the checklist, the **Publish course** button and a preview of **What buyers see**. The preview and the checklist follow every change at once.

## Ticket types and prices

- **Add ticket type** adds a row. Give it a name and a price in euros; decimals are fine, with a comma or a point (for example `12,50` or `12.50`).
- Names and prices are saved when you leave the field. An amount that is not a valid price is marked and not saved, and the course can't be published until you correct it.
- The arrows move a ticket type up or down; buyers see them in this order. The bin deletes it after you confirm.

## Free ticket types

A ticket type may cost 0 €, for example free places next to paid ones. If at least one other price of the course is above 0, the course is paid, and a ticket type for 0 € needs the tick **This ticket type is free on purpose**. That way a forgotten price never gives places away. Changing the price takes the tick away again.

## Most tickets per order

A buyer can register other people in the same order. Under **More options** below the ticket types, **Most tickets per order** sets how many people one order may hold, the buyer included if they take part; it is 10 unless you change it. The field is saved when you leave it.

## Checklist and publishing

The checklist names everything that still has to be fixed, for example **Add at least one ticket type.** or a ticket type without a name. As long as it names anything, **Publish course** stays disabled. Once it shows **Ready to publish**, Admins and Org Admins can publish the course right there. Instructors see the checklist too; Admins and Org Admins publish the course for them.

**Publish Selected** under **Manage Courses** checks the same: a course whose Ticket still has open points is not published, and the message names it. Courses without a Ticket are published as before.

## Selling

As soon as the course is published, **Register Now** on the course page opens the buying page with these ticket types: see [Buying a Ticket](../participants/registration.md#buying-a-ticket). The preview on the Ticket tab is that page; you can try choosing there, but not continue. EduHub checks the Ticket again when someone buys, so a course whose Ticket has open points sells nothing even if it was published. A ticket type that has been bought can't be deleted any more. Participants who bought a Ticket appear in the participant list like everyone else who registered directly. If someone else bought it for them, the column **Bought by** names the buyer, with a link to write to them; the CSV export has the columns **Bought by** and **Buyer's email**. Someone registered by another person gets an email saying who registered them, once the order is paid; without an account they are a guest. The Stripe products and prices for the ticket types are kept up to date automatically.

## The price on the course page

As soon as a course with direct registration has ticket types, the course page shows their prices instead of the base price: every ticket type with its price when there are up to three, otherwise "from" the cheapest price.
