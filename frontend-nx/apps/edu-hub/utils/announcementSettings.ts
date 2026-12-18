import { isValidMatrixRoomId, normalizeMatrixRoomId } from './matrixRoom';

// Same pattern as the AppSettings_announcementApproverEmails_valid check in the database.
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * The Approver list as an admin typed it: entries are separated by line
 * breaks, commas, semicolons or spaces. Entries that are not email addresses
 * come back in `invalid`, so the list can be refused before saving.
 */
export function parseApproverEmails(input: string): { emails: string[]; invalid: string[] } {
  const emails: string[] = [];
  const invalid: string[] = [];
  const seen = new Set<string>();
  for (const entry of input.split(/[\s,;]+/).filter(Boolean)) {
    if (!EMAIL_PATTERN.test(entry)) {
      invalid.push(entry);
    } else if (!seen.has(entry.toLowerCase())) {
      seen.add(entry.toLowerCase());
      emails.push(entry);
    }
  }
  return { emails, invalid };
}

/**
 * The News Channel room as an admin typed or pasted it (a room ID or a link
 * to the room). An empty field is valid and means the feature is off.
 */
export function parseNewsChannelRoomId(input: string): { roomId: string | null; valid: boolean } {
  const roomId = normalizeMatrixRoomId(input);
  return { roomId, valid: roomId === null || isValidMatrixRoomId(roomId) };
}
