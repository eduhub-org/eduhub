// The Setup Points live in frontend-nx/libs/course-setup and reach this unit
// through the ./courseSetup symlink (the zip carries a real copy). Their own
// tests run with node --test; this only checks the unit can import them,
// including the Ticket rules they use.
import { setupPoints } from '../../courseSetup/index.js';

describe('course setup import', () => {
  it('names the Ticket as missing through the shared module', () => {
    const points = setupPoints({
      Program: { type: 'COURSES' },
      registrationType: 'DIRECT_CONFIRMATION_AND_PAYMENT',
      CourseInstructors: [],
      CourseLocations: [],
      Sessions: [],
      Ticket: null,
    });
    expect(points.find(({ code }) => code === 'ticket')).toMatchObject({ done: false, needed: true });
  });
});
