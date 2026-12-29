import { GET_ENROLLMENTS_FOR_REFUND, callerOf, organizerRefusal, refundPlanOf, refuse } from '../lib/ticketRefunds.js';
import { createHasuraClient } from '../lib/hasura.js';

/**
 * What cancelling or declining registrations would refund (issue #2338): the confirmation dialog
 * shows it before the organizer decides. The same plan cancelEnrollments acts on.
 *
 * Queries with the admin secret, so authorization lives here.
 */

/**
 * @param {import('express').Request} req
 * @param {import('winston').Logger} logger
 * @param {{ client?: { request: Function } }} [deps]
 */
export default async function enrollmentRefunds(req, logger, { client: providedClient } = {}) {
  const { courseId, enrollmentIds } = req.body?.input ?? {};

  if (!Number.isInteger(courseId) || !Array.isArray(enrollmentIds) || !enrollmentIds.every(Number.isInteger)) {
    return refuse('INVALID_INPUT', 'courseId and enrollmentIds are required');
  }

  try {
    const client = providedClient ?? createHasuraClient();
    const refusal = await organizerRefusal(client, callerOf(req), courseId);
    if (refusal) return refusal;
    if (enrollmentIds.length === 0) return { success: true, refunds: [] };

    const { CourseEnrollment: rows } = await client.request(GET_ENROLLMENTS_FOR_REFUND, { courseId, enrollmentIds });
    return { success: true, refunds: rows.map(refundPlanOf) };
  } catch (error) {
    logger.error('Error reading the refunds of registrations', { courseId, error: error.message });
    return refuse('REFUND_PREVIEW_ERROR', 'The refunds could not be read');
  }
}
