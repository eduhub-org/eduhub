/**
 * Places still free, or null when the course has no limit. Organizers may overbook: "send by
 * rating" stays within the free places, every other invitation or confirmation warns first.
 */
export const freePlacesOf = (
  course: { maxParticipants: number | null; TakenPlaces: { aggregate: { count: number } | null } } | null
): number | null => {
  if (course?.maxParticipants == null) return null;
  return Math.max(0, course.maxParticipants - (course.TakenPlaces.aggregate?.count ?? 0));
};

/** People an action places beyond the free places; 0 when it fits or the course has no limit. */
export const overbookingOf = (freePlaces: number | null, placesTaken: number) =>
  freePlaces == null ? 0 : Math.max(0, placesTaken - freePlaces);
