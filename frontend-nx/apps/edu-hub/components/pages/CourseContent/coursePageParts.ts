/**
 * The parts of the course page an organizer edits on the manage page. Each is marked in the page's
 * markup with `data-page-part`, so the preview there can highlight the one being edited.
 */
export type CoursePagePart = 'tagline' | 'details1' | 'details2' | 'dates' | 'location' | 'language' | 'places';

/** Spread onto the element that shows a part. Invisible on the page itself. */
export const pagePart = (part: CoursePagePart) => ({ 'data-page-part': part });
