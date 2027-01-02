// Placeholder the migration gave LocationAddress rows it could not match; not
// worth showing to a participant (same rule as the frontend's meaningfulLabel).
const PLACEHOLDER_LABEL = 'generic address';

/**
 * Where the session takes place, as display strings: a linked venue as
 * "Label (Address)", else the free-text address; online sessions show their
 * meeting link. A session without its own venue or address uses its course
 * location's default, as the course page does. Online without a link yet just
 * says "Online". Shared by the Session Reminder, the course calendar and the
 * Event Announcement.
 */
export function resolveSessionLocations(sessionAddresses = []) {
  const locations = sessionAddresses.map((sa) => {
    const courseLocation = sa.CourseLocation;
    const venue = sa.LocationAddress ?? courseLocation?.DefaultSessionAddress;
    const rawLabel = venue?.shortLabel?.trim();
    const label = rawLabel && rawLabel.toLowerCase() !== PLACEHOLDER_LABEL ? rawLabel : '';
    const venueAddress = venue?.address?.trim();
    if (venueAddress) {
      return label && label !== venueAddress ? `${label} (${venueAddress})` : venueAddress;
    }
    // A venue with a name but no address still says where (frontend does too).
    if (label) return label;
    const isOnline = (courseLocation?.locationOption ?? sa.locationOption) === 'ONLINE';
    // Meeting links live in OnlineMeetingLink, not in the public address columns.
    const address = isOnline
      ? sa.OnlineMeetingLink?.url?.trim() || courseLocation?.OnlineMeetingLink?.url?.trim()
      : sa.address?.trim() || courseLocation?.defaultSessionAddress?.trim();
    if (address) return address;
    return isOnline ? 'Online' : '';
  });
  return [...new Set(locations.filter(Boolean))];
}
