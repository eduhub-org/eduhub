import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';

import { TicketTab } from '..';

// One object: the editor reloads its fields whenever the loaded Ticket changes.
const mockData = {
  Ticket: [{ id: 1, courseId: 7, maxPerOrder: 10, TicketOptions: [], TicketQuestions: [] }],
};
jest.mock('next-intl', () => ({ useLocale: () => 'en' }));
jest.mock('../../../../../hooks/useProgramTypeTranslations', () => ({
  useProgramTypeTranslations: () => (key: string) => key,
}));
jest.mock('../../../../../hooks/authedQuery', () => ({
  useRoleQuery: () => ({ data: mockData, loading: false, refetch: jest.fn() }),
}));
jest.mock('../../../../../hooks/authedMutation', () => ({ useRoleMutation: () => [jest.fn(), {}] }));
jest.mock('../TicketSetup', () => ({
  TicketSetup: ({ onMaxPerOrderChange }: { onMaxPerOrderChange?: unknown }) => (
    <div>{onMaxPerOrderChange ? 'most tickets per order' : 'no order limit'}</div>
  ),
}));

describe('TicketTab', () => {
  it.each([
    [true, 'most tickets per order'],
    [false, 'no order limit'],
  ])('with tickets for others allowed: %p → %s', (allowOthers, expected) => {
    render(
      <TicketTab
        courseId={7}
        programType="COURSES"
        published={false}
        canPublish
        allowOthers={allowOthers}
        onPublished={jest.fn()}
      />
    );
    expect(screen.getByText(expected)).toBeInTheDocument();
  });
});
