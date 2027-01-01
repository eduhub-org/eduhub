import { useMemo, useState } from 'react';

import { ManagedCourse_Course_by_pk } from '../../../../queries/__generated__/ManagedCourse';

type Draft = Pick<
  ManagedCourse_Course_by_pk,
  | 'tagline'
  | 'headingDescriptionField1'
  | 'contentDescriptionField1'
  | 'headingDescriptionField2'
  | 'contentDescriptionField2'
  | 'maxParticipants'
>;

/**
 * The course as the form shows it, including what is typed but not saved yet. Each text field reports
 * what it holds; everything chosen from a list saves at once and arrives with the course.
 */
export const useCourseDraft = (course: ManagedCourse_Course_by_pk) => {
  const [draft, setDraft] = useState<Partial<Draft>>({});

  const onDraftChange = useMemo(() => {
    const set = (change: Partial<Draft>) => setDraft((current) => ({ ...current, ...change }));
    return {
      tagline: (tagline: string) => set({ tagline }),
      headingDescriptionField1: (headingDescriptionField1: string) => set({ headingDescriptionField1 }),
      contentDescriptionField1: (contentDescriptionField1: string) => set({ contentDescriptionField1 }),
      headingDescriptionField2: (headingDescriptionField2: string) => set({ headingDescriptionField2 }),
      contentDescriptionField2: (contentDescriptionField2: string) => set({ contentDescriptionField2 }),
      // Empty means no limit, as when it is saved.
      maxParticipants: (text: string) => set({ maxParticipants: text === '' ? null : Number.parseInt(text, 10) }),
    };
  }, []);

  const draftCourse = useMemo(() => ({ ...course, ...draft }), [course, draft]);
  return { draftCourse, onDraftChange };
};
