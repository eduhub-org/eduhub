import { setupPointsByCourse } from './courseSetup';

const listed = (id: number) => ({
  id,
  Program: { type: 'DEGREES' },
  registrationType: null,
  externalRegistrationLink: null,
  title: 'Degree',
  coverImage: null,
  coverImageCredits: null,
  achievementCertificatePossible: null,
  learningGoals: null,
  headingDescriptionField1: 'About',
  headingDescriptionField2: null,
  maxParticipants: null,
  CourseInstructors: [],
  CourseLocations: [],
  Sessions: [],
  Ticket: null,
});

it('reads from the id lists which courses have their long texts', () => {
  const points = setupPointsByCourse([listed(1), listed(2)], {
    CoursesWithTagline: [{ id: 1 }],
    CoursesWithContent1: [{ id: 2 }],
    CoursesWithContent2: [{ id: 1 }],
  });
  const done = (id: number, code: string) => points.get(id)?.find((point) => point.code === code)?.done;

  expect(done(1, 'shortDescription')).toBe(true);
  expect(done(2, 'shortDescription')).toBe(false);
  // Course 1 has only the text of the second block, which has no heading.
  expect(done(1, 'details')).toBe(false);
  expect(done(2, 'details')).toBe(true);
});
