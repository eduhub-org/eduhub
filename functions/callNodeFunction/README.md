# callNodeFunction

The Node dispatchers' code: `index.js` exports three entry points, each a
dispatcher that routes a Hasura request to a handler folder by its
`Function-Name` header: `callNodeFunction`, `identity` (Keycloak and Matrix)
and `media` (storage files). Terraform deploys this code once per entry
point, each with only its own secrets. The request contract, how to add
a handler and the Hasura metadata it needs are in
[`docs/SERVERLESS_FUNCTIONS.md`](../../docs/SERVERLESS_FUNCTIONS.md). This file
covers the email handlers and the test setup.

## Email handlers

### sendEnrollmentEmail
Automatically sends emails when course enrollment status changes. Triggered by Hasura event triggers.

**Supported Status Changes:**
- `APPLIED` → APPLICATION_RECEIVED email (not on courses with application and
  payment, see sendApplicationReceivedEmail)
- `CONFIRMED` → REGISTRATION_CONFIRMED for direct registration;
  APPLICATION_CONFIRMED for application workflows
- `INVITED` → INVITE email
- `REJECTED` → DECLINE email
- `CANCELLED` → ENROLLMENT_CANCELLED email
- a paid application that ends undecided → APPLICATION_DECLINED_PAID or
  APPLICATION_WITHDRAWN_PAID instead, with the refund (`applicationRefund.js`)
- `REGISTERED` → REGISTRATION_CONFIRMED email

### sendApplicationReceivedEmail
Mails an applicant on a course with application and payment once their Order is
`COMPLETED` (event trigger on `Order.status`): APPLICATION_RECEIVED_PAID with
the Ticket's total, or APPLICATION_RECEIVED when it costs nothing. Once per Order.

### sendTicketOrderConfirmedEmail
Mails TICKET_ORDER_CONFIRMED to a buyer on a course with direct registration once their Order is
`COMPLETED` (event trigger on `Order.status`), if they only bought for others or their own Ticket was
free while others cost something: every Ticket, the total and the terms (AGB). Once per Order.

### revokeOrder
Hasura action of the withdrawal function (Widerruf, § 356a BGB, #2358): the buyer withdraws from the
contract of an Order. Only records `Order.revokedAt`, so a withdrawal counts even if Stripe or the mail
is down. Who may, and until when, is `isRevocable` in `ticketRules`.

### settleRevokedOrder
Event trigger `order_revoked` on `Order.revokedAt`: mails the receipt ORDER_REVOKED once, cancels every
registration of the Order and refunds it in full. Hasura retries it until all of that is done.

### settleUndecidedApplications
Daily cron job (`settle_undecided_applications`) for paid applications nobody has
decided on (issue #2357, ADR 0015). A week before the first Session each organizer
gets UNDECIDED_APPLICATIONS_REMINDER once; on the day of the first Session the rest
are declined and refunded in full through `endRegistrations` (the code of
`cancelEnrollments`). A course without a Session is only reminded, two weeks after
its application deadline. Berlin calendar days; running twice changes nothing.

### sendSessionReminders
Sends automated session reminder emails for the **first session only** of each course.

**Reminder Windows:**
- 24 hours before (±15 minutes tolerance)
- 1 hour before (±15 minutes tolerance)  
- 15 minutes before (±6 minutes tolerance)

## Shared modules (`lib/`)

Handlers use these instead of reading `process.env` or building clients:

- `lib/config.js`: every environment variable, read at call time
  (`requireEnv`, `hasuraConfig`, `frontendUrl`, `keycloakConfig`, ...).
- `lib/hasura.js`: `createHasuraClient()`, the admin GraphQL client.
- `lib/logger.js`: the winston logger for modules that are not passed one
  (never import it from `../index.js`).
- `lib/http.js`: fetch-based JSON client; `lib/keycloak.js`: admin login.
- `lib/requestHeaders.js`: `getFunctionName`, `getBucket` (Hasura headers).
- `lib/dispatcher.js`: `createDispatcher`, the request contract of all three
  entry points.
- `lib/queueEmail.js`: renders a MailTemplate into MailLog.

A new handler is a folder with an `index.js`, imported and added to one
unit's map in `index.js` (`callNodeFunctionHandlers`, `identityHandlers`,
`mediaHandlers`, chosen by the secrets it needs); `__tests__/registry.test.js`
fails until a Hasura entry with that unit's URL names it too. Step by step: `docs/SERVERLESS_FUNCTIONS.md`.

## Email Template Variables

Both email functions use a **centralized variable system** (`lib/emailTemplateVariables.js`) that provides:

✅ **Centralized Management**: Single source of truth for all email variables  
✅ **Automatic Date Formatting**: Dates formatted based on app timezone settings  
✅ **Template Validation**: Validates templates against known variables  
✅ **Type Safety**: Prevents runtime errors from missing data  
✅ **Easy Maintenance**: Add new variables in one place  

### Quick Usage
```javascript
import { createEnrollmentVariableReplacer } from '../lib/emailTemplateVariables.js';

const replaceVariables = createEnrollmentVariableReplacer(enrollmentDetails, formatDate);
const emailContent = replaceVariables(template.content);
```

**Complete Documentation**: [`EMAIL_TEMPLATE_VARIABLES.md`](EMAIL_TEMPLATE_VARIABLES.md)

## Testing

### Prerequisites
```bash
npm ci   # also run it in ../sendMail: its tests run from here
```

### Running Tests
```bash
# Run all tests
npm test

# Run tests in watch mode (re-runs on file changes)
npm run test:watch

# Run tests with coverage report
npm run test:coverage

# Run specific test file
npm test sendEnrollmentEmail.test.js

# Run tests in verbose mode (shows console output)
VERBOSE=1 npm test
```

### Test Structure

Tests live next to the code they test:

```
functions/callNodeFunction/
├── __tests__/                    # dispatcher (index.js) tests only
├── <handler>/
│   ├── __tests__/<name>.test.js  # handler tests
│   └── index.js
├── lib/
│   ├── __tests__/<name>.test.js  # shared helper tests
│   └── <name>.js
├── jest.config.js                # Jest configuration (also runs ../sendMail/__tests__)
├── jest.setup.js                 # Global test setup
└── package.json
```

### Test Coverage

The tests cover:

**sendEnrollmentEmail:**
- ✅ Event operation filtering (INSERT/UPDATE/DELETE)
- ✅ Status change detection
- ✅ Email template mapping for all statuses
- ✅ Variable replacement in email content
- ✅ Error handling (GraphQL errors, missing data, missing templates)
- ✅ Email metadata and properties
- ✅ Success/failure response formats

**sendSessionReminders:**
- ✅ First session filtering (only first sessions get reminders)
- ✅ Multiple reminder time windows (24h, 1h, 15m)
- ✅ Duplicate prevention via MailLog metadata
- ✅ Variable replacement and session duration calculation
- ✅ Error handling (GraphQL errors, missing templates)
- ✅ Email metadata and tracking
- ✅ Response format validation

### Mock Data

Each suite builds its own fixtures and mocks `graphql-request` (or the `lib/`
module it depends on) with `jest.unstable_mockModule`.

### Environment Variables

Test environment automatically sets:
- `HASURA_ENDPOINT=http://localhost:8080/v1/graphql`
- `HASURA_ADMIN_SECRET=test-admin-secret`
- `FRONTEND_URL=https://test.edu.opencampus.sh`

### Example Test Output

```bash
$ npm test

> callNodeFunction@0.0.1 test
> node --experimental-vm-modules node_modules/.bin/jest

 PASS  sendEnrollmentEmail/__tests__/sendEnrollmentEmail.test.js
 PASS  sendSessionReminders/__tests__/sendSessionReminders.test.js

Test Suites: 2 passed, 2 total
Tests:       45 passed, 45 total
Snapshots:   0 total
Time:        2.34s
Ran all test suites.
```

### Debugging Tests

To see detailed console output during tests:
```bash
VERBOSE=1 npm test
```

To run a specific test case:
```bash
npm test -- --testNamePattern="should send reminders only for first sessions"
```

### Continuous Integration

The tests are designed to be deterministic and can be run in CI/CD environments. They use:
- Fixed mock dates for consistent time-based testing
- Comprehensive mocking of external dependencies
- No real network calls or database connections

## Development

### Adding New Tests

1. Create test files in the `__tests__` directory next to the function
2. Create suite-local fixtures (see [Mock Data](#mock-data))
3. Follow the existing test patterns for consistency
4. Ensure good test coverage for both happy path and error scenarios

### Test Naming Convention

- Describe blocks: Feature or component being tested
- Test cases: "should [expected behavior] when [condition]"
- Use clear, descriptive names that explain the test purpose
