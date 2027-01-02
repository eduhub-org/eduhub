import { gql } from '@apollo/client';

// A course's Ticket (ADR 0015): tiers, add-ons and Ticket Questions. Read and written on the
// course's Ticket tab; prices are cents, gross.

export const TICKET_OPTION_FRAGMENT = gql`
  fragment TicketOptionFragment on TicketOption {
    id
    kind
    name
    description
    price
    capacity
    vat
    hidden
    freeConfirmed
    onlyWith
    sortOrder
    soldCount
    inCheckoutCount
  }
`;

export const TICKET_QUESTION_FRAGMENT = gql`
  fragment TicketQuestionFragment on TicketQuestion {
    id
    label
    type
    choices
    required
    onlyWith
    sortOrder
  }
`;

export const COURSE_TICKET = gql`
  ${TICKET_OPTION_FRAGMENT}
  ${TICKET_QUESTION_FRAGMENT}
  query CourseTicket($courseId: Int!) {
    Course_by_pk(id: $courseId) {
      id
      Program {
        id
        allowedReturnOrigins
      }
    }
    Ticket(where: { courseId: { _eq: $courseId } }) {
      id
      maxPerOrder
      rightOfWithdrawal
      TicketOptions(order_by: [{ sortOrder: asc }, { id: asc }]) {
        ...TicketOptionFragment
      }
      TicketQuestions(order_by: [{ sortOrder: asc }, { id: asc }]) {
        ...TicketQuestionFragment
      }
    }
  }
`;

// A Program's Ticket Template (#2340): edited like a course's Ticket and copied into each course of
// the program once, when the course first gets a direct registration type.
export const PROGRAM_TICKET_TEMPLATE = gql`
  ${TICKET_OPTION_FRAGMENT}
  ${TICKET_QUESTION_FRAGMENT}
  query ProgramTicketTemplate($programId: Int!) {
    Ticket(where: { programId: { _eq: $programId } }) {
      id
      maxPerOrder
      rightOfWithdrawal
      TicketOptions(order_by: [{ sortOrder: asc }, { id: asc }]) {
        ...TicketOptionFragment
      }
      TicketQuestions(order_by: [{ sortOrder: asc }, { id: asc }]) {
        ...TicketQuestionFragment
      }
    }
  }
`;

// The template's first option creates it, like a course's Ticket.
export const INSERT_PROGRAM_TICKET_TEMPLATE_WITH_OPTION = gql`
  ${TICKET_OPTION_FRAGMENT}
  mutation InsertProgramTicketTemplateWithOption($programId: Int!, $option: TicketOption_insert_input!) {
    insert_Ticket_one(object: { programId: $programId, TicketOptions: { data: [$option] } }) {
      id
      maxPerOrder
      TicketOptions {
        ...TicketOptionFragment
      }
    }
  }
`;

// The Tickets of several courses, to check them before a bulk publish.
export const COURSES_TICKETS = gql`
  ${TICKET_OPTION_FRAGMENT}
  ${TICKET_QUESTION_FRAGMENT}
  query CoursesTickets($courseIds: [Int!]!) {
    Ticket(where: { courseId: { _in: $courseIds } }) {
      id
      courseId
      maxPerOrder
      rightOfWithdrawal
      TicketOptions {
        ...TicketOptionFragment
      }
      TicketQuestions {
        ...TicketQuestionFragment
      }
    }
  }
`;

// The course's first option creates its Ticket.
export const INSERT_TICKET_WITH_OPTION = gql`
  ${TICKET_OPTION_FRAGMENT}
  mutation InsertTicketWithOption($courseId: Int!, $option: TicketOption_insert_input!) {
    insert_Ticket_one(object: { courseId: $courseId, TicketOptions: { data: [$option] } }) {
      id
      maxPerOrder
      TicketOptions {
        ...TicketOptionFragment
      }
    }
  }
`;

export const INSERT_TICKET_OPTION = gql`
  ${TICKET_OPTION_FRAGMENT}
  mutation InsertTicketOption($option: TicketOption_insert_input!) {
    insert_TicketOption_one(object: $option) {
      ...TicketOptionFragment
    }
  }
`;

export const UPDATE_TICKET_OPTION = gql`
  ${TICKET_OPTION_FRAGMENT}
  mutation UpdateTicketOption($id: Int!, $changes: TicketOption_set_input!) {
    update_TicketOption_by_pk(pk_columns: { id: $id }, _set: $changes) {
      ...TicketOptionFragment
    }
  }
`;

export const DELETE_TICKET_OPTION = gql`
  mutation DeleteTicketOption($id: Int!) {
    delete_TicketOption_by_pk(id: $id) {
      id
    }
  }
`;

// Writes a new order of options in one statement.
export const REORDER_TICKET_OPTIONS = gql`
  mutation ReorderTicketOptions($updates: [TicketOption_updates!]!) {
    update_TicketOption_many(updates: $updates) {
      affected_rows
    }
  }
`;

export const INSERT_TICKET_QUESTION = gql`
  ${TICKET_QUESTION_FRAGMENT}
  mutation InsertTicketQuestion($question: TicketQuestion_insert_input!) {
    insert_TicketQuestion_one(object: $question) {
      ...TicketQuestionFragment
    }
  }
`;

export const UPDATE_TICKET_QUESTION = gql`
  ${TICKET_QUESTION_FRAGMENT}
  mutation UpdateTicketQuestion($id: Int!, $changes: TicketQuestion_set_input!) {
    update_TicketQuestion_by_pk(pk_columns: { id: $id }, _set: $changes) {
      ...TicketQuestionFragment
    }
  }
`;

export const DELETE_TICKET_QUESTION = gql`
  mutation DeleteTicketQuestion($id: Int!) {
    delete_TicketQuestion_by_pk(id: $id) {
      id
    }
  }
`;

export const REORDER_TICKET_QUESTIONS = gql`
  mutation ReorderTicketQuestions($updates: [TicketQuestion_updates!]!) {
    update_TicketQuestion_many(updates: $updates) {
      affected_rows
    }
  }
`;

// What the buying page shows (ADR 0015, #2334): the options still offered, with the places taken
// by paid purchases and open checkouts. Readable without logging in, so no organizer-only columns.
export const TICKET_PURCHASE = gql`
  ${TICKET_QUESTION_FRAGMENT}
  query TicketPurchase($courseId: Int!) {
    Course_by_pk(id: $courseId) {
      id
      title
      registrationType
      maxParticipants
      activeParticipantCount
      waitlistCount
      Program {
        id
        type
        Sessions {
          id
          startDateTime
          endDateTime
        }
      }
      Sessions {
        id
        startDateTime
        endDateTime
      }
    }
    Ticket(where: { courseId: { _eq: $courseId } }) {
      id
      maxPerOrder
      rightOfWithdrawal
      TicketOptions(where: { hidden: { _eq: false } }, order_by: [{ sortOrder: asc }, { id: asc }]) {
        id
        kind
        name
        description
        price
        capacity
        vat
        hidden
        onlyWith
        sortOrder
        soldCount
        inCheckoutCount
      }
      TicketQuestions(order_by: [{ sortOrder: asc }, { id: asc }]) {
        ...TicketQuestionFragment
      }
    }
  }
`;

// The places the buyer's own open checkouts hold: buying again gives them up, so the buying page
// must not count them as taken.
export const OWN_TICKET_CHECKOUTS = gql`
  query OwnTicketCheckouts($courseId: Int!) {
    Order(where: { courseId: { _eq: $courseId }, status: { _eq: OPEN } }) {
      id
      expiresAt
      heldOptionIds
    }
  }
`;

// Called once when the buyer continues to payment; answers with the Stripe checkout to go to.
// `order` is the whole Order of the rules module (#2337); without it, `tierId`, `addonIds` and `answers` buy the buyer's own.
export const BUY_TICKET = gql`
  mutation BuyTicket(
    $courseId: Int!
    $tierId: Int
    $addonIds: [Int!]
    $acceptTerms: Boolean!
    $acceptEarlyStart: Boolean
    $returnUrl: String
    $answers: jsonb
    $order: jsonb
    $locale: String
  ) {
    buyTicket(
      courseId: $courseId
      tierId: $tierId
      addonIds: $addonIds
      acceptTerms: $acceptTerms
      acceptEarlyStart: $acceptEarlyStart
      returnUrl: $returnUrl
      answers: $answers
      order: $order
      locale: $locale
    ) {
      success
      checkoutUrl
      orderId
      messageKey
      personIndex
    }
  }
`;

// The most Tickets in one Order, under the Ticket tab's "More options" (#2337).
export const UPDATE_TICKET_MAX_PER_ORDER = gql`
  mutation UpdateTicketMaxPerOrder($id: Int!, $maxPerOrder: Int!) {
    update_Ticket_by_pk(pk_columns: { id: $id }, _set: { maxPerOrder: $maxPerOrder }) {
      id
      maxPerOrder
    }
  }
`;

// Whether consumers can withdraw from buying this Ticket (#2358). A paid event cannot be published
// before it is chosen; the choice applies to Orders from then on.
export const UPDATE_TICKET_RIGHT_OF_WITHDRAWAL = gql`
  mutation UpdateTicketRightOfWithdrawal($id: Int!, $rightOfWithdrawal: Boolean!) {
    update_Ticket_by_pk(pk_columns: { id: $id }, _set: { rightOfWithdrawal: $rightOfWithdrawal }) {
      id
      rightOfWithdrawal
    }
  }
`;

// The buyer's Orders with a right of withdrawal, also those they withdrew from (#2358). `isRevocable`
// tells which can still be. The filter matters for admins, who read everybody's Orders.
export const OWN_WITHDRAWAL_ORDERS = gql`
  query OwnWithdrawalOrders($userId: uuid!) {
    Order(
      where: { userId: { _eq: $userId }, rightOfWithdrawal: { _eq: true }, contractFormedAt: { _is_null: false } }
      order_by: { created_at: desc }
    ) {
      id
      courseId
      status
      created_at
      rightOfWithdrawal
      contractFormedAt
      earlyStartAcceptedAt
      revokedAt
      Course {
        id
        title
        Sessions {
          id
          startDateTime
          endDateTime
        }
        Program {
          id
          Sessions {
            id
            startDateTime
            endDateTime
          }
        }
      }
    }
  }
`;

// The buyer withdraws from the contract of an Order (Widerruf, § 356a BGB). Answers with when it
// arrived; the receipt, the cancellation and the refund follow on the server.
export const REVOKE_ORDER = gql`
  mutation RevokeOrder($orderId: Int!) {
    revokeOrder(orderId: $orderId) {
      success
      revokedAt
      error
      messageKey
    }
  }
`;

// The buyer's Order after checkout, for the way back to the site they came from.
export const TICKET_ORDER = gql`
  query TicketOrder($orderId: Int!) {
    Order_by_pk(id: $orderId) {
      id
      status
      returnUrl
    }
  }
`;
