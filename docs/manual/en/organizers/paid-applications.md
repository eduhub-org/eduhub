---
title: Applications with payment
slug: organizers/paid-applications
audience: [organizer, admin]
order: 35
language: en
summary: Courses where people apply with a Ticket and pay in the same step - the registration type, the Ticket and its questions, publishing, how applying works, places and limits, unfinished payments, accepting and declining applications, undecided applications before the start, applicants who withdraw or have their data deleted, deciding by rating, automatic refunds, who gets money back, and the Applications tab.
---

On a course with application and payment, people choose a [Ticket](ticket.md), answer its questions and pay when they apply; the Organizers then decide who takes part. You accept or decline applications one by one, several at once, or by rating. Anyone you decline gets their money back in full.

## Setting the registration type

Under **Manage Courses**, expand the course's row and switch on **Application process** and **Payment**. The line **Registration type** then reads "Approval Required with Application Process and Payment".

- **Questionnaire** stays on and can't be changed: the questions are those of the Ticket, not a Formbricks survey. The **Base Price** doesn't apply either; the Ticket's prices do.
- Switching **Payment** off again gives you a free application course with its questionnaire, as before. The Ticket stays stored and is there again when you switch **Payment** back on.
- People who applied before you switched **Payment** on stay in the list with their status. The answers they gave in the questionnaire are only shown while **Payment** is off. They have not paid, and the course page doesn't ask them to. Anyone still holding an open invitation can no longer accept it, so wait for the answers before you switch **Payment** on, or add the person as confirmed.

Degrees have no Ticket, so for them **Payment** can't be combined with an application process.

## The Ticket

The course gets the **Ticket** tab. If its program has a [ticket template](ticket.md#ticket-template-per-program), the course gets a copy of it, unless it already has a Ticket. Set up ticket types, extras and questions there as described under [Setting up a Ticket](ticket.md). **Most tickets per order** is missing, because everyone applies only for themselves.

## Publishing

The course can only be published with a complete Ticket, that is, with at least one ticket type and no open points in the checklist. The course page then shows the prices of the ticket types.

## How people apply

1. **Apply now** on the course page opens the buying page. Applicants choose a ticket type and extras and answer the questions. Each application is for one person.
2. Before paying they read: **You pay now to apply. If you're not accepted, you get the full amount back.** With **Apply and pay** they continue to the payment by card or direct debit. For a free ticket type the button reads **Apply**, and nothing is paid.
3. After that the course page says **Your application is under review**, and you see the application. Paying or choosing a free ticket type doesn't confirm anyone.
4. The applicant gets an email that the application was received, with any extras and the total. With direct debit it goes out once the person has confirmed the debit.

- **Payment not finished**: this is not an application. The person doesn't appear in the Applications tab, isn't counted and gets no emails you send from there. The course page tells them that the payment is missing, and **Continue application** lets them try again until the application deadline.
- **Direct debit**: the application counts from the moment the person confirms the direct debit. If the debit bounces later, the application ends and the person gets an email that the payment failed.
- Nobody can apply and pay twice, and someone who was declined can't apply again. Someone who [withdrew](#when-an-applicant-withdraws) can.

## Places and limits

- People can apply until the application deadline, even when all places are taken. The course page and the buying page say so, and a ticket type or extra without free places is marked **All places taken** but can still be chosen. There is no waitlist: undecided applicants are your reserve.
- Only accepted people count towards the places of the course and of a ticket type or extra. On the Ticket tab, **sold** therefore leaves out undecided applications, and nobody is counted as **in checkout**. EduHub warns you before you accept more people than there are places. A ticket type or extra that undecided applicants chose still can't be deleted; hide it instead.

## Accepting applications

Expand the person's row and click **Accept**, or select several people and choose **Accept Selected**. The rating doesn't matter for this; to go by it, see [Deciding by rating](#deciding-by-rating). Before you confirm, the dialog shows whom, or how many people, you are accepting and which email they get.

- The place is confirmed at once. There is no invitation and no deadline, since the person has paid already. They get the confirmation email **Application Confirmed**.
- If that is more people than there are places, the dialog warns you: for the course and for each ticket type and extra, it says how many places are missing. You can accept them anyway.
- Only open applications can be accepted. Selected people who already have a decision or have cancelled are left out; the dialog says how many. If an application is withdrawn or decided while the dialog is open, it stays as it is, and EduHub tells you afterwards how many were not accepted.
- People who applied before you switched **Payment** on have not paid, but can be accepted too. The dialog points them out.
- Accepted people who paid can't cancel by themselves. They send you a [cancellation request](registrations.md#cancelling-a-paid-ticket-with-a-refund), and you decide about the refund.

## Declining applications

Expand the person's row and click **Decline**, or select several people and choose **Decline Selected**. The dialog shows whom, or how many people, you are declining, how much is refunded in total and which email they get. **Decline** confirms.

- Everyone gets back the full amount they paid, for the ticket type and the extras, to the original payment method. You can't keep a fee. After a free ticket type there is nothing to refund.
- The person gets an email that the application was declined. If they paid, it also names the amount they get back and how; if the direct debit has not been collected yet, it says that the refund follows. Once the refund is completed, the credit note follows by email.
- A decline can't be undone, and the person can't apply again. If it was a mistake, add them with **Add or Edit Participants** and settle the payment outside EduHub.
- Only open applications can be declined. Someone you have accepted already is [cancelled](registrations.md#cancelling-a-paid-ticket-with-a-refund) instead.
- **Direct debit not collected yet**: a decline takes effect at once, whether you use **Decline**, **Decline Selected** or **Accept and Decline by Rating**. The refund follows by itself when the money arrives; the dialog says for how many people. If the debit bounces, there is nothing to refund, and the decline stands.
- **A refund fails**: the application is declined all the same, the others are not affected, and EduHub tells you. You can [try the refund again](registrations.md#when-a-refund-fails) on the person's row.
- With many people this takes a while. Keep the page open until it is done.

If you cancel an application you haven't decided on with **Cancel selected registrations**, it is refunded in full as well. You can't lower the amount or leave the refund out there. If the direct debit has not been collected yet, the cancellation takes effect at once, and the refund follows when the money arrives. The person gets the same email as after a decline.

## Undecided applications before the start

Applicants have paid already, so an application must not stay undecided until the course is over. EduHub takes care of it once a day:

- **A week before the first Session** every Organizer of the course gets an email with the number of applications nobody has decided on yet and a link to them. It comes once, and only if there are undecided applications.
- **On the day of the first Session** EduHub declines every application that is still undecided, exactly as [Decline](#declining-applications) does: the full amount is refunded, and the applicants get the usual email that their application was declined. If a direct debit has not been collected yet, the refund follows when the money arrives. If a refund fails, you get an email and can [try it again](registrations.md#when-a-refund-fails).
- **Without a Session date** nothing is declined automatically. You get the email two weeks after the application deadline instead. Once you set a Session date, the two steps above apply.

Applications whose payment was not finished are not affected, and neither are free application courses.

## When an applicant withdraws

Until you decide, applicants who paid can end their application themselves with **Withdraw application** on the course page. You don't have to do anything:

- They get the full amount back, for the ticket type and the extras, to the original payment method. If the direct debit has not been collected yet, the refund follows when the money arrives. The email that confirms the withdrawal says so too.
- The application shows the status **Withdrawn** instead of **Cancelled**, so you can tell it from one that you cancelled. After a free ticket type there is nothing to refund; those applicants use **Cancel registration**, and the status is **Cancelled**, or **aborted** once the course has started.
- They can apply and pay again while applications are open. The application is then open again, with the new ticket type and answers.
- If you accept someone at the moment they withdraw, only one of the two takes effect: they are either accepted or refunded, never both.
- If the refund fails, the application is withdrawn all the same, and the applicant is asked to contact you. You get an email about it and can [try the refund again](registrations.md#when-a-refund-fails) on the person's row. The full amount is refunded.

### When an applicant has their data deleted

If applicants delete their account before you decide, or an Admin deletes it, that counts as withdrawing: the application shows the status **Withdrawn**, and the full amount is refunded without you doing anything. You don't get an email about it, and the application stays in the list without the person's name. If the direct debit has not been collected yet, the refund follows when the money arrives. If the refund fails, you get an email and can [try it again](registrations.md#when-a-refund-fails) on that row. If the ticket type was free, the status is **Cancelled**.

If you had already accepted the person, their registration is cancelled without a refund. You get an email with the amount and [decide about a refund](registrations.md#cancelling-a-paid-ticket-with-a-refund).

## Deciding by rating

On these courses green stands for **Accept** and red for **Decline**. **Accept and Decline by Rating** decides on everyone rated green or red whose application is still open:

- Green applications are accepted, but only as many as the course has free places, earlier applications first. The dialog says how many were held back; they stay open. If a ticket type or an extra has too few places, the dialog warns you, but doesn't hold anyone back.
- Red applications are declined and refunded in full. The dialog shows how many there are and the total refund.
- Undecided and unrated applications stay open.

## Who gets money back

| What happens | Status | Money | Who acts |
|---|---|---|---|
| Payment not finished | No application | Nothing was paid | Nobody |
| You accept | **Confirmed** | You keep it | You |
| You decline | **Rejected** | Refunded in full | You; the refund is automatic |
| Applicant withdraws before you decide | **Withdrawn** | Refunded in full | The applicant; the refund is automatic |
| Accepted person wants to cancel | **Confirmed** until you agree | You decide: in full, in part or nothing | You, after a [cancellation request](registrations.md#cancelling-a-paid-ticket-with-a-refund) |
| Direct debit bounces | **aborted** | Nothing to refund | EduHub |
| Undecided applicant has their data deleted | **Withdrawn** | Refunded in full | EduHub |
| Still undecided on the day of the first Session | **Rejected** | Refunded in full | EduHub; you are reminded a week before |
| Accepted person has their data deleted | **Cancelled** | You decide | You; you get an email |

## The Applications tab

The registrations tab is called **Applications**. Expand a row to see the ticket type, the extras and all answers under **Application**, next to the rating; on wide screens the table shows them as columns too. You can rate, accept and decline applications there, cancel registrations and email people. Nobody is invited here.

With **Add or Edit Participants** you can add people as confirmed, including someone you declined. They take part without paying.
