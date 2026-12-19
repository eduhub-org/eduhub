import { createHash } from 'node:crypto';

/**
 * Transaction IDs of the thread replies under an Event Announcement (#2350).
 * Each is fixed for what it says, so a retry right after a lost answer, or two
 * Approvers clicking at once, give one message (Synapse answers a repeated
 * transaction with the first event). They never clash with the announcement's
 * own `eduhub-event-announcement-<id>`.
 */

/** One ID per announcement and the facts the correction reports. */
export const correctionTxnId = (eventAnnouncementId, facts) =>
  `eduhub-event-announcement-${eventAnnouncementId}-correction-${createHash('sha256')
    .update(JSON.stringify(facts))
    .digest('hex')
    .slice(0, 16)}`;

/** One ID per announcement: there is only one cancellation notice. */
export const cancellationTxnId = (eventAnnouncementId) => `eduhub-event-announcement-${eventAnnouncementId}-cancellation`;
