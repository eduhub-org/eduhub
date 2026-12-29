# Email Template Variables Reference

This document provides a comprehensive reference for all available email template variables in the EduHub email system.

## Overview

The email template variable system is centralized in `lib/emailTemplateVariables.js` to ensure consistency, maintainability, and ease of use across all email functions.

## Available Variables

### User Variables
*Available in: enrollment emails, session reminders*

- **`[User:FirstName]`**: User's first name
  - Example: `John`
  
- **`[User:LastName]`**: User's last name
  - Example: `Doe`

### Course Variables
*Available in: enrollment emails*

- **`[Enrollment:CourseId--Course:Name]`**: Course title
  - Example: `Introduction to Data Science`
  - Available in: enrollment emails, session reminders

- **`[Course:StartTime]`**: Course start date (formatted based on app timezone)
  - Example: `15. Januar 2024` (German locale) or `January 15, 2024` (US locale)
  - Shows: `TBD` if not set

- **`[Course:EndTime]`**: Course end date (formatted based on app timezone)
  - Example: `20. März 2024` (German locale) or `March 20, 2024` (US locale)
  - Shows: `TBD` if not set

- **`[Course:DateTime]`**: When the course takes place, from its Sessions, in
  numeric Berlin time so it reads right in the German and the English half
  - One Session: `26.11.2026, 18:00–20:00` (both full timestamps when it ends on another day)
  - Several Sessions: first to last date, `14.01.2027 – 25.03.2027` (or one day
    with first start and last end when they all fall on it)
  - No Sessions: the course start date, `03.07.2027`; empty without one

- **`[Course:LocationList]`**: Bulleted list of every place the course's
  Sessions take place at, each once: the location with its venue, or just
  `Online` (never the meeting link)
  - Example: `<ul><li>Kiel – ZBW (Düsternbrooker Weg 120, 24105 Kiel)</li><li>Online</li></ul>`

- **Conditional blocks** in all enrollment emails:
  `[#if:CourseDateTime]…[/if:CourseDateTime]` (a date is known),
  `[#if:CourseLocation]…[/if:CourseLocation]` (a place is known),
  `[#if:Online]…[/if:Online]` (one of the places is online),
  `[#if:Calendar]…[/if:Calendar]` (this mail carries the course's `.ics` file;
  only the confirmation mails do, and only when the course has Sessions)

### Enrollment Variables
*Available in: enrollment emails*

- **`[Enrollment:CreatedAt]`**: Application/enrollment date (formatted)
  - Example: `10. Januar 2024`

- **`[Enrollment:ExpirationDate]`**: Invitation expiration date (formatted)
  - Example: `25. Januar 2024`
  - Shows: `TBD` if not set

- **`[Enrollment:CourseLink]`**: Link to course page
  - Example: `https://edu.opencampus.sh/course/123`
  - Available in: enrollment emails, session reminders

- **`[Enrollment:CertificateLink]`**: Link to the issued certificate (achievement or attendance); falls back to the course page
  - Example: `https://edu.opencampus.sh/course/123`
  - Available in: certificate-ready emails

### Project Variables
*Available in: project lifecycle emails*

- **`[Project:Title]`**: Project title
  - Example: `Solar-powered water purifier`

- **`[Project:Link]`**: Link to the project page
  - Example: `https://edu.opencampus.sh/project/123`

- **`[Project:ReviewComment]`**: The comment the instructor left in the review
  dialog, rendered as a labelled paragraph. Expands to nothing when no comment
  was left, so the template never shows an empty heading. The label carries both
  languages, since one template body holds the German and English half.
  - Example: `<p><strong>Kommentar der Kursleitung / Instructor comment:</strong><br>Bitte die Quellen ergänzen.</p>`
  - Available in: `PROJECT_APPROVED`, `PROJECT_REJECTED`, `PROJECT_SENT_BACK`

- **`[Project:SubmissionDeadline]`**: The deadline the team has to meet — the
  project's own `submissionDeadline`, else its course's
  `projectSubmissionDeadline`, else the program's
  `defaultProjectSubmissionDeadline`, else the program's
  `achievementRecordUploadDeadline` — rendered as a labelled paragraph. Expands to nothing when no
  deadline is set, so a template never shows a dangling label. Date only
  (`dd.mm.yyyy`); the label carries both languages, like `[Project:ReviewComment]`.
  - Example: `<p><strong>Abgabefrist / Submission deadline:</strong> 04.09.2026</p>`
  - Available in: all project lifecycle emails; used by `PROJECT_SENT_BACK`,
    where instructors can extend the deadline while sending a project back

- **`[Project:ApplicantName]`**: Name of the user who requested to join the project
  - Example: `Jane Doe`
  - Available in: `PROJECT_JOIN_REQUESTED` emails only

### Session Variables
*Available in: session reminder emails*

- **`[Session:Title]`**: Session title
  - Example: `Introduction to Machine Learning`

- **`[Session:StartDateTime]`**: Session start date and time (localized)
  - Example: `15.1.2024, 14:00:00`

- **`[Session:EndDateTime]`**: Session end date and time (localized); the clock
  time alone when the session ends on the day it starts
  - Example: `16:00`
  - Available in: `SESSION_RESCHEDULED` emails

- **`[Session:DateTimeRange]`**: Session date with start and end time (Berlin
  time); both full timestamps when it ends on another day
  - Example: `27.10.2026, 17:00–19:00`

- **`[Session:PreviousDateTimeRange]`**: The date and time before the change, in
  the same form
  - Example: `20.10.2026, 17:00–19:00`
  - Available in: `SESSION_RESCHEDULED`, `SESSION_LOCATION_CHANGED` emails

- **`[Session:LocationList]`**: Bulleted list of where the session now takes
  place: the location with its venue, or just `Online` (never the meeting link)
  - Example: `<ul><li>Kiel – ZBW (Düsternbrooker Weg 120)</li><li>Online</li></ul>`
  - Available in: `SESSION_LOCATION_CHANGED` emails

- **`[Session:PreviousLocationList]`**: The same list for where the session
  took place before the change
  - Available in: `SESSION_LOCATION_CHANGED` emails

- **Conditional blocks** in the session change emails: `[#if:TimeChanged]…[/if:TimeChanged]`
  and `[#if:TimeUnchanged]…[/if:TimeUnchanged]` (`SESSION_LOCATION_CHANGED`),
  `[#if:PreviousTime]…[/if:PreviousTime]` (`SESSION_RESCHEDULED`, set when the
  previous time is known)

- **`[Session:Duration]`**: Session duration (calculated from start/end times)
  - Example: `2 hours` or `90 minutes`

- **`[Session:ReminderText]`**: Dynamic reminder text based on timing
  - Examples: `starts tomorrow`, `starts in 1 hour`, `starts in 15 minutes`

- **`[Session:ReminderTime]`**: Dynamic time text based on timing
  - Examples: `tomorrow`, `in 1 hour`, `in 15 minutes`

### System Variables
*Available in: general emails (e.g., user creation)*

- **`[System:PasswordResetLink]`**: Password reset link for user account creation
  - Example: `https://keycloak.example.com/realms/edu-hub/login-actions/reset-credentials?client_id=hasura`
  - Available in: user creation emails

- **`[System:PortalUrl]`**: Portal URL for user login
  - Example: `https://edu.opencampus.sh`
  - Available in: all emails except the job board mails, which use their own replacers

- **`[System:PrivacyPolicyLink]`**: Link to the privacy policy
  - Example: `https://edu.opencampus.sh/privacy`
  - Available in: all emails except the job board mails, which use their own replacers

- **`[System:Terms]`**: The full current terms (AGB) in German, the text of the terms page
  (`frontend-nx/libs/legal-texts`). Nothing in a subject. Above them stands
  what applies to this Order: the right of withdrawal, or that there is none (#2358)
  - Used in: `REGISTRATION_CONFIRMED_PAID`, `APPLICATION_RECEIVED_PAID`, `TICKET_ORDER_CONFIRMED`

### Ticket Order Variables
*Available in: `TICKET_ORDER_CONFIRMED`, where `[User:*]` is the buyer*

- **`[Order:CreatedAt]`**: Date of the order
- **`[Order:TicketList]`**: Bulleted list of every ticket: person, ticket type, extras and price
- **`[Order:TotalCost]`**: What the whole order cost, without currency
- **`[#if:OrderPaid]…[/if:OrderPaid]`**: Kept only when the order cost something

### Order Revoked Variables
*Available in: `ORDER_REVOKED`, where `[User:*]` is the buyer who withdrew from the contract*

- **`[Order:CreatedAt]`**: Date of the order
- **`[Revocation:OrderNumber]`**: Number of the order
- **`[Revocation:Email]`**: Email address the receipt goes to
- **`[Revocation:ReceivedAt]`**: Date and time the withdrawal arrived

### Event Announcement Variables
*Available in: EVENT_ANNOUNCEMENT_DRAFTED, EVENT_ANNOUNCEMENT_REMINDER, EVENT_ANNOUNCEMENT_CORRECTED, EVENT_ANNOUNCEMENT_UNPUBLISHED (to the Approvers)*

- **`[EventAnnouncement:DraftsLink]`**: Link to the News drafts admin page
  - Example: `https://edu.opencampus.sh/manage/news-drafts`
- **`[EventAnnouncement:CorrectionText]`**: The Announcement Correction the
  News bot posted, one line per change (EVENT_ANNOUNCEMENT_CORRECTED only)
  - Example: `⚠️ Neuer Ort: Wissenschaftspark, Kiel`
- The Event's title is `[Enrollment:CourseId--Course:Name]`, its First
  Session `[Session:DateTimeRange]`. Approvers are listed by email address
  only, so `[User:*]` stays empty.

### StuJo Job Board Variables
*Available in: job posting emails (employer-facing)*

> **These do not go through `createVariableReplacer`.** The job board mails are
> substituted by their own replacers, in
> `frontend-nx/apps/edu-hub/lib/stripeJobPosting.ts` (`buildMailVars`) and
> `functions/callNodeFunction/publishJobPosting/index.js`
> (`buildJobPostingMailVars`). A test asserts the two key sets are identical,
> because the replacers only substitute keys they are handed -- a variable added
> to one path but not the other reaches the employer as literal
> `[Invoice:Number]` text. Adding a variable therefore means editing both
> replacers as well as the registry.

- **`[JobPosting:Title]`**: Job posting title
  - Example: `Werkstudent:in Frontend`
- **`[JobPosting:Type]`**: Posting category as a display label, not the raw enum
  - Example: `Studentenjob`
- **`[JobPosting:PublishedAt]`** / **`[JobPosting:ExpiresAt]`**: Run dates
  - Example: `29. August 2026`
- **`[JobPosting:Payment]`**: How the posting was paid for
  - Example: `59,50 € (bezahlt)`, `kostenlos`, `Kontingent`
- **`[JobPosting:DashboardUrl]`** / **`[JobPosting:RepostUrl]`** / **`[JobPosting:AdminUrl]`**: Links
- **`[JobPosting:TermsAcceptedAt]`**: When the employer accepted the terms; empty if never recorded
- **`[Organization:Name]`**: Employer organisation name
- **`[Legal:TermsUrl]`**: Terms URL for the mail footer

### Invoice Variables
*Available in: job posting emails*

Empty on free and credit-funded postings, which have no `Invoice` row.

- **`[Invoice:Number]`**: The number printed on the Stripe invoice document, falling
  back to our own record key while Stripe has not finalized it
  - Example: `VGD1VIPO-0001`
- **`[Invoice:Date]`**, **`[Invoice:NetTotal]`**, **`[Invoice:VatRate]`**,
  **`[Invoice:VatTotal]`**, **`[Invoice:GrossTotal]`**, **`[Invoice:PaymentStatus]`**
- **`[Invoice:HostedUrl]`**: Stripe hosted invoice page

### Conditional Blocks

Job board templates support `[#if:Flag] ... [/if:Flag]`, dropped when the flag is
falsy. This is what lets one template serve paid, free and credit-funded
postings. Blocks may nest.

| Flag | True when |
| --- | --- |
| `Invoice` | The posting was paid for and has an invoice |
| `InvoicePdf` | The invoice PDF is actually attached to this mail |
| `InvoiceLink` | A hosted invoice URL exists |
| `InvoicePending` | Neither PDF nor link exists yet, so the document follows separately |
| `TermsAccepted` | A consent timestamp was recorded |

`InvoicePdf` is deliberately separate from `Invoice`: the mail must not claim a
PDF is attached when the fallback sweep had to send without one.

The mail about a failed refund (`REFUND_FAILED_ORGANIZER`) has two more, of which
exactly one is true:

| Flag | True when |
| --- | --- |
| `RetryInEduHub` | The refund can be tried again on the person's row |
| `SettleByHand` | It can't: its credit note is issued, or its Order was released and is on nobody's row |

The reminder about undecided paid applications (`UNDECIDED_APPLICATIONS_REMINDER`,
issue #2357) has `[Applications:UndecidedCount]`, `[Applications:DeclineDate]` and
`[Applications:ManageLink]`, and two blocks, of which exactly one is true:

| Flag | True when |
| --- | --- |
| `BeforeStart` | The course has a first Session; what is undecided on its day is declined and refunded |
| `NoSessionDate` | It has none: the reminder came two weeks after the application deadline |

## Date Formatting

All date variables are automatically formatted based on the app's timezone setting:

- **Europe/Berlin**: German format (`15. Januar 2024`)
- **Europe/London**: British format (`15 January 2024`)
- **Europe/Paris**: French format (`15 janvier 2024`)
- **America/New_York**: US format (`January 15, 2024`)
- **UTC**: US format (`January 15, 2024`)

The timezone is retrieved from the `AppSettings` table and mapped to appropriate locale automatically.

## Usage in Email Templates

### For Enrollment Emails

```html
<!DOCTYPE html>
<html>
<body>
  <p>Hello [User:FirstName] [User:LastName],</p>
  <p>Your application for <strong>[Enrollment:CourseId--Course:Name]</strong> has been received.</p>
  <p>Application submitted: [Enrollment:CreatedAt]</p>
  <p>Course starts: [Course:StartTime] and ends: [Course:EndTime]</p>
  <p>View course: <a href="[Enrollment:CourseLink]">[Enrollment:CourseLink]</a></p>
</body>
</html>
```

### For Session Reminder Emails

```html
<!DOCTYPE html>
<html>
<body>
  <p>Hello [User:FirstName] [User:LastName],</p>
  <p>Your session <strong>[Session:Title]</strong> for course <strong>[Enrollment:CourseId--Course:Name]</strong> [Session:ReminderText].</p>
  <p>Session starts: [Session:StartDateTime]</p>
  <p>Duration: [Session:Duration]</p>
  <p>Course page: <a href="[Enrollment:CourseLink]">[Enrollment:CourseLink]</a></p>
</body>
</html>
```

### For User Creation Emails

```html
<!DOCTYPE html>
<html>
<body>
  <p>Hello [User:FirstName] [User:LastName],</p>
  <p>Your account has been created for the EduHub platform.</p>
  <p>To set your password, please click on the following link:</p>
  <p><a href="[System:PasswordResetLink]">Set Password</a></p>
  <p>You can log in here: <a href="[System:PortalUrl]">[System:PortalUrl]</a></p>
</body>
</html>
```

## Template Validation

The system includes template validation to ensure only known variables are used:

```javascript
import { validateTemplate } from './lib/emailTemplateVariables.js';

const template = 'Hello [User:FirstName], welcome to [Unknown:Variable]!';
const validation = validateTemplate(template);

console.log(validation);
// Output: { valid: false, unknownVariables: ['[Unknown:Variable]'] }
```

## Adding New Variables

To add new variables to the system:

1. **Update the registry** in `lib/emailTemplateVariables.js`:

```javascript
export const EMAIL_VARIABLES = {
  // ... existing categories ...
  
  NEW_CATEGORY: {
    '[New:Variable]': {
      description: 'Description of the new variable',
      example: 'Example value',
      categories: ['enrollment', 'session'] // Where it's available
    }
  }
};
```

2. **Update the replacement logic** in `createVariableReplacer()`:

```javascript
// Add to the replacement function
result = result
  .replaceAll('[New:Variable]', data.newData?.variableValue || 'default');
```

3. **Update convenience functions** if needed:

```javascript
export function createEnrollmentVariableReplacer(enrollmentDetails, formatDate) {
  return createVariableReplacer({
    // ... existing data ...
    newData: { variableValue: 'computed value' }
  }, formatDate);
}
```

4. **Add tests** for the new variable in `__tests__/emailTemplateVariables.test.js`

5. **Update documentation** in this file and any relevant README files

## Development Tools

### Generate Documentation

```javascript
import { generateVariableDocumentation } from './lib/emailTemplateVariables.js';

// Generate documentation for all variables
const fullDocs = generateVariableDocumentation();

// Generate documentation for specific category
const enrollmentDocs = generateVariableDocumentation('enrollment');
```

### Get Variables by Category

```javascript
import { getVariablesByCategory } from './lib/emailTemplateVariables.js';

const sessionVars = getVariablesByCategory('session');
console.log(Object.keys(sessionVars)); // List of session variables
```

### Validate Templates

```javascript
import { validateTemplate } from './lib/emailTemplateVariables.js';

const isValid = validateTemplate(templateContent);
if (!isValid.valid) {
  console.log('Unknown variables:', isValid.unknownVariables);
}
```

## Best Practices

1. **Always use the centralized system**: Don't create manual variable replacement logic
2. **Validate templates**: Use the validation function to check templates before deployment
3. **Use appropriate categories**: Only include variables that make sense for the email type
4. **Provide fallbacks**: Always include meaningful fallbacks for optional data
5. **Test thoroughly**: Add tests for new variables and edge cases
6. **Document changes**: Update this documentation when adding new variables

## Error Handling

The system gracefully handles missing data:

- **Missing user data**: Variables are replaced with empty strings
- **Missing dates**: Variables show `TBD` (To Be Determined)
- **Missing optional data**: Variables use sensible defaults or empty strings
- **Invalid templates**: Validation catches unknown variables before processing

## Implementation Examples

### Enrollment Email Function

```javascript
import { createEnrollmentVariableReplacer } from '../lib/emailTemplateVariables.js';

const replaceVariables = createEnrollmentVariableReplacer(enrollmentDetails, formatDate);
// `{ html: false }` for the subject: it is plain text, so entity-escaping a
// title like "Solar & Co" there would show up as "Solar &amp; Co".
const emailSubject = replaceVariables(template.subject, { html: false });
const emailContent = replaceVariables(template.content);
```

Values that come from users (names, course and project titles) are HTML-escaped
for the body and inserted verbatim into the subject. `queueEmail` already does
this; functions that build a mail themselves have to pass `{ html: false }` for
the subject.

### Session Reminder Function

```javascript
import { createSessionVariableReplacer } from '../lib/emailTemplateVariables.js';

const replaceVariables = createSessionVariableReplacer(session, enrollment, {
  startDateTime: sessionStart.toLocaleString(),
  duration: calculateDuration(session),
  reminderText: getReminderText(window.type),
  reminderTime: getReminderTime(window.type)
});
```

## Migration Guide

If you have existing email functions using manual variable replacement:

1. **Import the centralized system**:
   ```javascript
   import { createEnrollmentVariableReplacer } from '../lib/emailTemplateVariables.js';
   ```

2. **Replace manual logic**:
   ```javascript
   // Old way
   const replaceVariables = (text) => {
     return text
       .replaceAll('[User:FirstName]', user.firstName)
       .replaceAll('[User:LastName]', user.lastName);
   };

   // New way
   const replaceVariables = createEnrollmentVariableReplacer(enrollmentDetails, formatDate);
   ```

3. **Update tests** to use the new system
4. **Remove duplicate code** and rely on the centralized implementation

This centralized approach ensures consistency, reduces code duplication, and makes the email system more maintainable and robust. 