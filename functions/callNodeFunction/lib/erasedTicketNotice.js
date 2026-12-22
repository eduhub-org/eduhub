import { gql } from 'graphql-request';

import * as config from './config.js';
import { createRefundVariableReplacer } from './emailTemplateVariables.js';
import { queueEmail } from './queueEmail.js';
import { CANCEL_FROM, formatRefundAmount, personName, ticketAmount } from './ticketRefunds.js';
import { collectOrganizerRecipients } from '../sendCancellationRequestEmail/index.js';

/**
 * Someone who holds a paid Ticket has their data deleted (a guest behind their manage link, or an
 * account). Deletion cancels the Ticket without asking anyone, unlike a cancellation of a paid
 * Ticket otherwise, so the organizers are told and decide on a refund.
 *
 * Read the Tickets before the deletion cancels them, mail after it is done. The mail never names
 * the deleted person; the buyer is named only when it is someone else.
 */

/** The Tickets of `userId` that deleting their data takes away. */
export const GET_TICKETS_HELD = gql`
  query GetTicketsHeldBeforeErasure($userId: uuid!, $statuses: [CourseEnrollmentStatus_enum!]!) {
    CourseEnrollment(
      where: {
        userId: { _eq: $userId }
        status: { _in: $statuses }
        isTest: { _eq: false }
        Order: { status: { _eq: COMPLETED } }
      }
    ) {
      id
      isPaid
      priceAtPurchase
      TicketAddons {
        orderId
        priceAtPurchase
      }
      Order {
        id
        userId
        User {
          firstName
          lastName
          email
        }
      }
      Course {
        id
        title
        CourseInstructors {
          User {
            id
            firstName
            lastName
            email
          }
        }
        Program {
          type
          Organization {
            OrganizationAdmins {
              canManageCourses
              canManageEvents
              canManageDegrees
              canManageSettings
              User {
                id
                firstName
                lastName
                email
              }
            }
          }
        }
      }
    }
  }
`;

/** Never throws: a notice that cannot be prepared must not stop a deletion. */
export async function paidTicketsHeld(client, logger, userId) {
  try {
    const { CourseEnrollment: tickets = [] } = await client.request(GET_TICKETS_HELD, { userId, statuses: CANCEL_FROM });
    return tickets.filter((ticket) => ticket.isPaid);
  } catch (error) {
    logger.error('Could not read the paid Tickets of a person to delete; their organizers are not told', {
      userId,
      error: error.message,
    });
    return [];
  }
}

/** TICKET_HOLDER_DELETED_ORGANIZER to the organizers of each Ticket's course. Never throws. */
export async function notifyOrganizersOfErasedTickets(client, logger, userId, tickets) {
  for (const ticket of tickets) {
    try {
      const { Course: course, Order: order } = ticket;
      const boughtByOther = order.userId !== userId;
      const details = {
        buyerName: boughtByOther ? `${personName(order.User)} (${order.User?.email ?? ''})` : 'dieselbe Person / the same person',
        amount: formatRefundAmount(ticketAmount(ticket)),
        manageLink: `${config.frontendUrl()}/manage/course/${course.id}`,
      };
      let queued = 0;
      for (const organizer of collectOrganizerRecipients(course, userId)) {
        const result = await queueEmail({
          templateType: 'TICKET_HOLDER_DELETED_ORGANIZER',
          variableReplacer: createRefundVariableReplacer(organizer, course, details),
          recipientEmail: organizer.email,
          courseId: course.id,
          includeTemplateCopies: queued === 0,
          client,
          logger,
        });
        if (result.success) queued += 1;
        else logger.error('Could not queue the mail about a deleted Ticket holder', { enrollmentId: ticket.id, error: result.error });
      }
      if (queued === 0) logger.error('A paid Ticket was cancelled by a deletion and no organizer could be mailed', { enrollmentId: ticket.id });
    } catch (error) {
      logger.error(`Could not tell the organizers about a deleted Ticket holder: ${error.message}`, { enrollmentId: ticket.id });
    }
  }
}
