import { suggestionsFor } from '../suggestions';

const ROUTE = '/manage/course/[courseId]';

it('offers an instructor no task that their organization manages', () => {
  expect(suggestionsFor(ROUTE, 'instructor').tasks).toEqual(['shorten_tagline']);
});

it.each(['org_admin', 'admin'])('offers every task as %s', (role) => {
  expect(suggestionsFor(ROUTE, role).tasks).toEqual(['shorten_tagline', 'improve_goals', 'extend_application_end']);
});
