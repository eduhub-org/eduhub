---
title: Setting up a Ticket
slug: organizers/ticket
audience: [organizer, admin]
order: 25
language: en
summary: The Ticket tab of a course with direct registration or with application and payment, ticket types and extras with their prices, places per option, more options (info, VAT, only with, hidden), free ticket types, questions to buyers, the most tickets per order, the ticket template of a program, the checklist before publishing, selling, the button for other websites and the price shown on the course page.
---

A **Ticket** is what one person chooses when registering for a course. It consists of **ticket types** (Ticket Tiers), for example "Student", "Regular" and "Supporter", each with its own price, optional **extras** (Add-ons) such as a closing dinner, and optionally **questions** that buyers answer. Buyers pick exactly one ticket type and any extras on top; together their prices are what they pay.

If you sell an online course, plan it mainly live, so that participants can ask questions directly, and say so in the description. Paid courses that consist mainly of videos, recordings or self-study can need approval as distance learning in Germany; without it the contract is void. Clear this with your organization before you sell.

## The Ticket tab

Courses with direct registration and courses with [application and payment](paid-applications.md) have a **Ticket** tab on their manage page. The editor for ticket types and extras is on the left; on the right, always in view, are the checklist, the **Publish course** button and a preview of **What buyers see**. The preview and the checklist follow every change at once.

## Ticket types and prices

- **Add ticket type** adds a row. Give it a name and a price in euros; decimals are fine, with a comma or a point (for example `12,50` or `12.50`).
- Names and prices are saved when you leave the field. An amount that is not a valid price is marked and not saved, and the course can't be published until you correct it.
- The arrows move a ticket type up or down; buyers see them in this order. The bin deletes it after you confirm.

## Extras

Under **Extras**, **Add extra** adds an extra with a name and a price, edited like a ticket type. Buyers see the extras under **Extras** on the buying page and tick the ones they want.

## Places per option

The **Places** field next to the price limits how many of a ticket type or an extra can be sold, for example 40 dinner seats. Leave it empty for no limit. Once an option has a limit or a buyer, the row shows how many are **sold**, how many are **in checkout** (held by buyers who are paying right now) and how many are still **left**. Buyers see **Only 3 left** when few remain and **Sold out** once none are left. On courses with application and payment these limits don't stop anyone from applying: see [Places and limits](paid-applications.md#places-and-limits).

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

## Questions

Under **Questions** you ask buyers what you need to know about each participant, for example their field of study, a T-shirt size or whether photos are fine. **Add question** adds one; it can only be added once the course has a ticket type.

- Type the question's text and choose its answer type: **Short text**, **Long text**, **Pick one**, **Pick several** or a **Yes/no checkbox**.
- For **Pick one** and **Pick several**, type the answers to pick from, one per line. Such a question needs at least two.
- **Required** means buyers can't continue without an answer. A required yes/no checkbox (**Must be ticked**) has to be ticked, for example to agree to something.
- **Only with:** limits a question to certain ticket types (or extras). Tick none and the question is always asked; tick some and it is only asked of buyers who chose one of them.
- Texts are saved when you leave the field, everything else at once. The arrows change the order, the bin deletes a question after you confirm. Answers already given to a deleted question stay stored, but are no longer shown.
- On a course that is already on sale, a new question pauses sales until it has its text (and, for a choice question, two answers): EduHub sells only a Ticket whose checklist is clear. Fill it in right away.

Don't ask about allergies, intolerances or anything else about health: such details are specially protected, and someone buying for others can't consent for them. If there is food, ask only for the choice, for example with **Pick one**: "Vegan", "Vegetarian", "With meat".

The preview shows the questions under **About you** as buyers will see them, including questions that only appear with a certain ticket type.

## Right of withdrawal

As soon as a price is above 0, **Right of withdrawal** sets whether consumers can withdraw from their order within 14 days:

- **14 days right of withdrawal**: this is the default for courses and degree programs.
- **No right of withdrawal: leisure event on a fixed date**: the law only allows this for leisure offerings such as a concert or a party. It usually doesn't fit courses, workshops and professional conferences. If in doubt, ask your organization.

For events nothing is preselected: a paid event can only be published and sold once you have chosen. The choice is saved at once and is shown on the buying page before payment. A change only applies to new orders; existing ones keep what applied when they were bought.

If someone withdraws, EduHub cancels all Tickets of the order and refunds the full amount, even if Sessions have already taken place. You don't have to do anything: see [When someone withdraws from the contract](registrations.md#when-someone-withdraws-from-the-contract).

## Most tickets per order

A buyer can register other people in the same order. Under **More options** at the end of the editor, below the questions, **Most tickets per order** sets how many people one order may hold, the buyer included if they take part; it is 10 unless you change it. The field is saved when you leave it. Courses with application and payment don't have it: everyone applies only for themselves.

## Checklist and publishing

The checklist names everything that still has to be fixed, for example **Add at least one ticket type.**, a ticket type without a name, a question without text or a pick-one question with fewer than two answers. As long as it names anything, **Publish course** stays disabled. Once it shows **Ready to publish**, Admins and Org Admins can publish the course right there. Instructors see the checklist too; Admins and Org Admins publish the course for them.

**Publish Selected** under **Manage Courses** checks the same: a course whose Ticket still has open points is not published, and the message names it. A course with **Payment** always needs a Ticket. Free courses with direct registration can also be published without one.

## Selling

As soon as a course with direct registration is published, **Register Now** on the course page opens the buying page with these ticket types: see [Buying a Ticket](../participants/registration.md#buying-a-ticket). The preview on the Ticket tab is that page; you can try choosing there, but not continue. EduHub checks the Ticket again when someone buys, so a course whose Ticket has open points sells nothing even if it was published. Participants who bought a Ticket appear in the registration list like everyone else who registered directly, with a **Ticket** column for the ticket type they bought and one column per question with their answer. On narrow screens some of these columns are missing: open the row to see the ticket type, extras and all answers under **Ticket**. The participant list in CSV has the same columns. If someone else bought a Ticket for a participant, the column **Bought by** names the buyer, with a link to write to them, and the **Payment** column says **Via buyer**, because the payment is on the buyer's row; the CSV export has the columns **Bought by** and **Buyer's email**. Someone registered by another person gets an email saying who registered them, once the order is paid; without an account they are a guest. The Stripe products and prices for the ticket types and extras are kept up to date automatically.

## A button for your website

**Button for your website**, at the end of the editor, gives you a button that offers the Ticket on any other website, for example your homepage. It opens the course's buying page in EduHub in a new tab; choosing, logging in and paying happen there. The section appears once the course has a ticket type, and the button works once the course is published.

1. Choose the **Language** of the button and the buying page.
2. Optionally enter the **Address of the page with the button**. EduHub then shows a link back to that page after the purchase. The website has to be allowed for the program; the line under the field says whether it is. Without that the button still works, only the link back is missing.
3. **Copy button code** copies the HTML for your website. If it already has a button, use **Copy link only** and enter the link there.

EduHub doesn't save these entries: for another page or language, simply copy the code again.

Admins and Org Admins allow websites under **Programs**: expand the program's row and enter them under **Websites with a ticket button**, for example `https://example.org`. The exact address counts, so `https://www.example.org` is a website of its own. Degree programs don't have this field.

## Ticket template per program

Admins and Org Admins can prepare a Ticket once for a whole program. Under **Programs**, expand a program's row: the **Ticket template** card (not for degree programs) has the same editor as the Ticket tab, with ticket types, extras, questions and **Most tickets per order**. The checklist shows **The template is complete** once nothing is missing; there is no publish button and no count of sold places, because a template sells nothing.

When a course or event of the program is set to direct registration or to application with payment and has no Ticket yet, it gets a copy of the template, once: also when it is created with such a registration type or copied into the program from another one. Conditions (**Only with**) point to the copied options. From then on the course's Ticket is its own: edit it on its Ticket tab. Later changes to the template don't change Tickets already copied, and a course that already has a Ticket keeps it. Courses that already had such a registration type before the template was set up get no copy unless their registration type is changed, for example to a free application, and back.

## The price on the course page

As soon as a course with direct registration or with application and payment has ticket types, the course page shows their prices: every ticket type with its price when there are up to three, otherwise "from" the cheapest price.
