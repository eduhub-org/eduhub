import { isValidMatrixRoomId, normalizeMatrixRoomId } from './matrixRoom';

// Same pattern as the AppSettings_announcementApproverEmails_valid check in the database.
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * The Approver list as an admin typed it: entries are separated by line
 * breaks, commas, semicolons or spaces. Entries that are not email addresses
 * come back in `invalid`, so the list can be refused before saving.
 */
export function parseApproverEmails(input: string): { emails: string[]; invalid: string[] } {
  const entries = input.split(/[\s,;]+/).filter(Boolean);
  const seen = new Set<string>();
  const emails = entries.filter((entry) => {
    const key = entry.toLowerCase();
    if (!EMAIL_PATTERN.test(entry) || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return { emails, invalid: entries.filter((entry) => !EMAIL_PATTERN.test(entry)) };
}

/**
 * The News Channel room as an admin typed or pasted it (a room ID or a link
 * to the room). An empty field is valid and means the feature is off.
 */
export function parseNewsChannelRoomId(input: string): { roomId: string | null; valid: boolean } {
  const roomId = normalizeMatrixRoomId(input);
  return { roomId, valid: roomId === null || isValidMatrixRoomId(roomId) };
}
