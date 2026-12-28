---
title: Handling registrations
slug: organizers/registrations
audience: [organizer, admin]
order: 30
language: en
summary: Rating applications, sending invitations and rejections, invitation deadlines, moving people up from the waitlist, overbooking, enrolling guests without an account, exporting participants, printing name tags, cancelling registrations and refunding paid Tickets.
---

You handle registrations on the registrations tab of the course's manage page. It is called **Applications**, **Registrations** or **Registrations and Payments**, depending on the registration type. Courses with an external registration link have no such tab.

## Rating applications

On an application course, rate each application in the **Evaluation** column:

- green **Invite**
- orange **Undecided**
- red **Reject**
- grey **Unrated**

The rating alone sends nothing. You decide when the applicants are told.

On courses with application and payment, green reads **Accept** and red **Decline**: you accept people without an invitation, and declining refunds them. See [Applications with payment](paid-applications.md#deciding-by-rating).

## Sending invitations and rejections

Click **Send Invitations and Rejections by Rating**. Applications rated green get an invitation and those rated red a rejection, as long as they have not been decided yet. Alternatively select people and choose **Invite Selected (green rating)** or **Reject Selected (red rating)**.

If there are fewer free places than green ratings, the waitlist goes first (in the order people joined it), then earlier applications. The rest are not invited, so the course is not overbooked by accident; the dialog tells you how many were held back.

### Invitation deadline

Every invitation has a last day, set in **Invitation deadline**. By default it is one week from today, but never later than the first day of the course. Invitations that are not accepted by then expire and their places are free again. **Renew Invitation** gives an invited person a new deadline.

## Moving people up from the waitlist

Moving up is always your decision; EduHub never does it automatically. In the row of a person on the waitlist:

- **Application course** or **paid course**: click **Invite now**. The person gets an invitation to confirm, or to pay, by the deadline.
- **Free course with direct registration**: click **Confirm participation**. The person is confirmed straight away.

Free places belong to the waitlist first. New people can only register directly again once the course has more free places than people waiting.

## Overbooking

You can give out more places than the course has, for example because you expect people to drop out. Before you do, EduHub warns you how many places you would overbook. People registering themselves can never overbook a course.

## Enrolling guests without an account

With **Add or Edit Participants** and the option **Guest without an account** you enroll someone who has no EduHub account, for example a person who comes to the event without having registered. Enter first name, last name, email address and, if you like, the organization, and click **Enroll guest**.

- The registration is confirmed at once; the person does not have to click a link. This also works when guest registration is switched off for the event; that switch only applies to the public form.
- The person gets an information email in the name of the event with the date and place, the privacy policy and a link to cancel the registration and have their data deleted. They do not get a newsletter. If they had registered for this event before and cancelled, they get the usual confirmation email instead.
- If the email address already belongs to an account, EduHub enrolls that account and tells you so. The person then gets the usual confirmation email. There is never a second record for the same address.
- If the person already has a confirmed, registered or completed place in the course, nothing changes: the status stays as it is, no email is sent, and the form tells you that the person is already enrolled.
- If no place is free, the form warns you before you overbook.
- Only enter people who agree to being registered.

After each enrollment the form is empty again, so you can enter several guests one after another.

## Exporting participants

**Export participants** includes all registered, confirmed and completed participants:

- **Participant list (CSV for Excel)** for spreadsheets and mail merge. On a course that sells Tickets it also has the ticket type and the answers to the [questions](ticket.md#questions).
- **Attendance list (print / PDF)** to tick off on site. It opens your browser's print dialog.
- **Name tags (PDF)** opens a dialog, see below.

### Name tags

In the **Name tags** dialog you choose the format:

- **Avery Zweckform L4785 label sheet**: 10 labels of 80 × 50 mm per A4 sheet. The sheets L4786, L4787 and J4785 have the same layout.
- **Plain A4 paper with cutting lines**: 10 tags of 90 × 55 mm per page, to cut out along the dashed lines, for example for badge holders.

EduHub remembers the last format you chose in your browser.

On label sheets, **First free label** sets where printing starts. This lets you use up a partly used sheet: the labels before it stay empty, and once a sheet is full the next one starts at the top left.

Besides the participants, the PDF can contain name tags for people who didn't register:

- **Team**: the course instructors are listed automatically. Their name tag shows a **role line** instead of the organization, "Team" by default. You can change it, for example to "Moderation" or "Speaker", or untick an instructor who won't be there. An instructor who is also a participant gets only one name tag: the participant one, with their organization. The dialog says so, and their role line can't be changed.
- **Extra people**: helpers, technical staff and others who aren't participants. Enter the first and last name and, optionally, an organization or role line, then click **Add**. They only appear on the name tags, not on the attendance list or in the CSV.
- **Blank name tags**: the number of empty tags for walk-ins to write their name on by hand.

To enroll an extra person as a participant, for example a walk-in, click **Enroll** next to them. The form is the one from **Add or Edit Participants**, without the status choice: the registration is always confirmed.

- As an Admin or instructor you can pick the person's EduHub account; you see which email they will get before you confirm. If you pick several accounts, the extra person stays on the list, since EduHub can't tell which of them they were: remove them yourself if they were one of them.
- With **Guest without an account** the name is filled in already; add the email address and, if you like, the organization, and click **Enroll guest**. The role line stays on the name tag only and isn't saved as the person's organization. Everything said above under "Enrolling guests without an account" applies, including that an address that already has an account enrolls that account. The dialog tells you which happened.

Once enrolled, the person is a participant: they leave the list of extra people and get exactly one name tag, as a participant.

Your browser remembers the extra people and changed role lines for this course, so you can reprint on the next day of an event without typing them again. They are not saved in EduHub. **Clear remembered entries** removes them.

**Download PDF** creates the PDF on your device; the data isn't sent anywhere for it. Each name tag shows the first name in large type, then the last name and organization or role line, and the course title in small type. Participants come first, sorted A to Z by last name, then the team and extra people, then the blank name tags. Long names are set smaller, never cut off.

Print the PDF at **actual size** (100 %), not "fit to page", or the tags won't line up with the labels.

## Cancelling a paid Ticket with a refund

When you cancel registrations with **Cancel selected registrations**, the dialog shows which of them are paid Tickets and their amount. With the box **Refund the paid Ticket** ticked (the default), EduHub pays back each Ticket's amount (its ticket type and extras) to the original payment method through Stripe. Only that Ticket is refunded: other Tickets of the same purchase stay valid.

- Cancellation fees are not computed. Under the cancellation terms you decide per case: refund in full (the default), lower the amount under **Refund for …** to keep the rest as a fee, or untick the box and cancel without a refund. The dialog shows what is refunded and what you keep. An amount above what the Ticket cost is not accepted.
- Once Stripe reports a refund as completed, EduHub issues a **credit note** (Gutschrift) on the purchase's invoice in Stripe, with its own number, the refunded amount and the VAT per rate, and emails it to the buyer. A refund that is still in progress (for example a direct debit) gets its credit note when it completes. Once every Ticket of a purchase is refunded in full, the invoice counts as refunded, and the **Payment** column shows **Refunded** in the buyer's row.
- A refund can fail, at once or days later: see [When a refund fails](#when-a-refund-fails).
- If EduHub can't issue a credit note, it keeps trying for a day. After that, the course's instructors and org admins get an email that says what to do; the refund itself is not affected.
- If a person with a paid Ticket has their data deleted, their registration is cancelled and nothing is refunded. The course's instructors and org admins get an email with the amount and the buyer, and decide on a refund. The registration is then listed without the person's name. An [application you haven't decided on](paid-applications.md#when-an-applicant-has-their-data-deleted) is refunded in full instead, without an email.
- Free Tickets are cancelled without a refund.
- An [application with payment](paid-applications.md#declining-applications) you haven't decided on yet is always refunded in full; there is no fee and no box to untick. If its direct debit has not been collected yet, the cancellation takes effect at once and the refund follows by itself when the money arrives.
- For any other Ticket, a direct debit that has not been collected yet can't be refunded. Cancel without a refund for now, or wait until the money is in.
- To refund later, for example a debit collected since, select the cancelled registration and cancel it again with the box ticked. Nothing else changes and no second email is sent.
- A Ticket is never refunded twice.
- Registrations paid without a Ticket are refunded in Stripe, as before.
- If Stripe does not accept a refund, the registration is cancelled all the same and you are told.

A person whose paid Ticket someone else bought can't cancel it themselves, neither from their account nor as a guest with the link in their emails: it becomes a cancellation request, which reaches you like any other. If you agree, cancel the registration as above; the refund goes to the buyer. A free Ticket can still be cancelled by its holder. Whenever a Ticket bought for someone else is cancelled, the buyer gets an email; a refund comes with the credit note email.

If someone pays a checkout after EduHub had already given up its places (rare: a payment completed just after a failure), the payment goes back automatically.

### When someone withdraws from the contract

Buyers with a [right of withdrawal](ticket.md#right-of-withdrawal) can withdraw from a paid order in EduHub within 14 days. EduHub then cancels every registration of that order and refunds the full amount. If you had already cancelled one of its Tickets and refunded only part of it or nothing, EduHub pays out the rest. The people appear as **Cancelled**, and the **Payment** column shows **Refunded** once the refund is completed. You get no separate email. If someone withdraws by email or letter instead, cancel their registrations yourself and refund the full amount.

### When a refund fails

A refund can fail at once, because Stripe refuses it, or days later, for example because the card was closed. Whether it fails after you cancel or decline, or after an applicant withdraws or has their data deleted, it goes the same way:

- The course's instructors and org admins get an email with the buyer, the amount and Stripe's reason. Every failed refund is mailed, also when you tried it yourself and saw the message.
- The person's row in the applications overview shows **Refund failed**. It stays there until the refund has worked, also when the person has applied again since. If they haven't paid the new application yet, the row shows **Payment not completed** next to it. Until then the **Payment** column shows **Paid** again instead of **Refunded**, because the money did not go back.
- To try again, expand the row and click **Try refund again**. EduHub refunds the amount that is owed and never pays it twice, even if several people click at the same time. If it fails again, you get another email.
- Rarely, a refund is interrupted before Stripe answers. The row then shows **Refund failed** after two hours, without an email, and you can try again in the same way.
- If it keeps failing, agree with the buyer how the money gets back to them, for example by bank transfer. Don't try again in EduHub after that: EduHub doesn't know about the transfer, and the row keeps showing **Refund failed**.
- Don't refund in Stripe by hand and in EduHub as well, or the person is paid twice.
- If the refund fails after its credit note was issued, it can't be tried again in EduHub, and the row has no button. Pay the money back another way; the credit note stays valid and documents that amount.

## Other actions

- **Cancel selected registrations** cancels registrations on someone's behalf.
- You can email people by status or rating from the tab.
- Requests to cancel a paid registration reach you; you decide on the cancellation and any refund.
- Only Admins and instructors can add people with an EduHub account from the list of all accounts or change their status by hand (**Add or Edit Participants**, option **People with an EduHub account**). As an org admin you enroll people by their email address (see above).
