import { ApolloError } from '@apollo/client';

import de from '../locales/de.json';
import en from '../locales/en.json';
import { handleForeignKeyError } from './errorHandling';

/** What Hasura answers when Postgres refuses to delete a course because of `constraint`. */
const refusedCourseDeletion = (constraint: string) => {
  const [childTable] = constraint.split('_');
  return new ApolloError({
    errorMessage: `Foreign key violation. update or delete on table "Course" violates foreign key constraint "${constraint}" on table "${childTable}"`,
  });
};

/** A minimal translator for the `common` namespace, which is what TableGridDeleteButton passes. */
const translate =
  ({ common }: { common: object }) =>
  (key: string, values: Record<string, string> = {}): string => {
    const text = key.split('.').reduce<unknown>((node, part) => (node as Record<string, unknown>)[part], common);
    return (text as string).replace(/{(\w+)}/g, (_, name) => values[name]);
  };

describe('handleForeignKeyError for a refused course deletion', () => {
  it('asks to take the courses out of a degree that still has some', () => {
    const error = refusedCourseDeletion('CourseDegree_degreeCourseId_fkey');

    expect(handleForeignKeyError(error, translate(en))).toBe(
      'A degree cannot be deleted while courses are still linked to it. Please remove these links first.'
    );
    expect(handleForeignKeyError(error, translate(de))).toBe(
      'Ein Degree kann nicht gelöscht werden, solange noch Kurse damit verknüpft sind. Bitte entferne zuerst diese Verknüpfungen.'
    );
  });

  it('still names the registrations of a course that has some', () => {
    const error = refusedCourseDeletion('CourseEnrollment_courseId_fkey');

    expect(handleForeignKeyError(error, translate(en))).toBe(
      'Courses cannot be deleted when they are still associated with enrollments. Please remove all enrollments first.'
    );
  });
});
