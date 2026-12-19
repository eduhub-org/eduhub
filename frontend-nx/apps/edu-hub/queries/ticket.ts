import { gql } from '@apollo/client';

// A course's Ticket (ADR 0010): tiers now, add-ons and questions to come. Read and written on the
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

export const COURSE_TICKET = gql`
  ${TICKET_OPTION_FRAGMENT}
  query CourseTicket($courseId: Int!) {
    Ticket(where: { courseId: { _eq: $courseId } }) {
      id
      maxPerOrder
      TicketOptions(order_by: [{ sortOrder: asc }, { id: asc }]) {
        ...TicketOptionFragment
      }
    }
  }
`;

// The Tickets of several courses, to check them before a bulk publish.
export const COURSES_TICKETS = gql`
  ${TICKET_OPTION_FRAGMENT}
  query CoursesTickets($courseIds: [Int!]!) {
    Ticket(where: { courseId: { _in: $courseIds } }) {
      id
      courseId
      maxPerOrder
      TicketOptions {
        ...TicketOptionFragment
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

// What the buying page shows (ADR 0010, #2334): the options still offered, with the places taken
// by paid purchases and open checkouts. Readable without logging in, so no organizer-only columns.
export const TICKET_PURCHASE = gql`
  query TicketPurchase($courseId: Int!) {
    Course_by_pk(id: $courseId) {
      id
      title
      registrationType
    }
    Ticket(where: { courseId: { _eq: $courseId } }) {
      id
      maxPerOrder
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
    }
  }
`;

// Called once when the buyer continues to payment; answers with the Stripe checkout to go to.
// `order` is the whole Order of the rules module (#2337); without it, `tierId` buys the buyer's own.
export const BUY_TICKET = gql`
  mutation BuyTicket($courseId: Int!, $tierId: Int, $acceptTerms: Boolean!, $returnUrl: String, $order: jsonb) {
    buyTicket(courseId: $courseId, tierId: $tierId, acceptTerms: $acceptTerms, returnUrl: $returnUrl, order: $order) {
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
