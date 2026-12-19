---
title: Setting up a Ticket
slug: organizers/ticket
audience: [organizer, admin]
order: 25
language: en
summary: The Ticket tab of a course with direct registration, ticket types and extras with their prices, places per option, more options (info, VAT, only with, hidden), free ticket types, the checklist before publishing, selling and the price shown on the course page.
---

A **Ticket** is what one person chooses when registering for a course. It consists of **ticket types** (Ticket Tiers), for example "Student", "Regular" and "Supporter", each with its own price, and optional **extras** (Add-ons) such as a closing dinner. Buyers pick exactly one ticket type and any extras on top; together their prices are what they pay.

## The Ticket tab

Courses with direct registration have a **Ticket** tab on their manage page. The editor for ticket types and extras is on the left; on the right, always in view, are the checklist, the **Publish course** button and a preview of **What buyers see**. The preview and the checklist follow every change at once.

## Ticket types and prices

- **Add ticket type** adds a row. Give it a name and a price in euros; decimals are fine, with a comma or a point (for example `12,50` or `12.50`).
- Names and prices are saved when you leave the field. An amount that is not a valid price is marked and not saved, and the course can't be published until you correct it.
- The arrows move a ticket type up or down; buyers see them in this order. The bin deletes it after you confirm.

## Extras

Under **Extras**, **Add extra** adds an extra with a name and a price, edited like a ticket type. Buyers see the extras under **Extras** on the buying page and tick the ones they want.

## Places per option

The **Places** field next to the price limits how many of a ticket type or an extra can be sold, for example 40 dinner seats. Leave it empty for no limit. Once an option has a limit or a buyer, the row shows how many are **sold**, how many are **in checkout** (held by buyers who are paying right now) and how many are still **left**. Buyers see **Only 3 left** when few remain and **Sold out** once none are left.

## More options

**More options** under each ticket type and extra holds what is rarely needed:

- **Info for buyers**: an explanation that buyers open with the (i) next to the name.
- **VAT**: like the organization (the default), 19 %, 7 % or exempt, for example a dinner at 19 % on a course exempt from VAT. Stripe and the invoice show each option with its own VAT.
- **Only with** (extras only): offer the extra only to buyers who chose one of the ticked ticket types or extras, for example the dinner only with the "Regular" ticket. Nothing ticked means it is offered with every ticket. An extra can only depend on options that have no condition themselves.
- **Hidden**: the option is no longer offered to buyers, but stays in the editor and in past purchases.

## Changing options after sales started

An option that has been bought (or is being paid for right now) can't be deleted any more: its bin is disabled, so hide it under **More options** instead. You can still change its name and price; a new price applies to new buyers only, and earlier buyers keep what they paid.

## Free ticket types

A ticket type may cost 0 €, for example free places next to paid ones. If at least one other price of the course is above 0, the course is paid, and a ticket type for 0 € needs the tick **This ticket type is free on purpose**. That way a forgotten price never gives places away. Changing the price takes the tick away again.

## Checklist and publishing

The checklist names everything that still has to be fixed, for example **Add at least one ticket type.** or a ticket type without a name. As long as it names anything, **Publish course** stays disabled. Once it shows **Ready to publish**, Admins and Org Admins can publish the course right there. Instructors see the checklist too; Admins and Org Admins publish the course for them.

**Publish Selected** under **Manage Courses** checks the same: a course whose Ticket still has open points is not published, and the message names it. Courses without a Ticket are published as before.

## Selling

As soon as the course is published, **Register Now** on the course page opens the buying page with these ticket types: see [Buying a Ticket](../participants/registration.md#buying-a-ticket). The preview on the Ticket tab is that page; you can try choosing there, but not continue. EduHub checks the Ticket again when someone buys, so a course whose Ticket has open points sells nothing even if it was published. Participants who bought a Ticket appear in the participant list like everyone else who registered directly. The Stripe products and prices for the ticket types and extras are kept up to date automatically.

## The price on the course page

As soon as a course with direct registration has ticket types, the course page shows their prices instead of the base price: every ticket type with its price when there are up to three, otherwise "from" the cheapest price.
