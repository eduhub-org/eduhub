import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';

import { PublicEventNotice } from '../PublicEventNotice';

const mockUpdate = jest.fn().mockResolvedValue({});
const mockFetchTickets = jest.fn();
jest.mock('next-intl', () => ({ useTranslations: () => (key: string) => key }));
jest.mock('../../../../helpers/dateTimeHelpers', () => ({ useDisplayDate: () => () => '1.1.2027' }));
jest.mock('../../../../hooks/authentication', () => ({
  useIsAdmin: () => true,
  useManageRole: () => 'admin',
}));
jest.mock('../../../../hooks/orgAdminCapabilities', () => ({ useOrgAdminCapabilities: () => ({}) }));
jest.mock('../../../../hooks/authedMutation', () => ({ useManageMutation: () => [mockUpdate, { loading: false }] }));
jest.mock('../../../../hooks/authedQuery', () => ({ useLazyRoleQuery: () => [mockFetchTickets] }));
jest.mock('../useRausgegangenUnpublishPrompt', () => ({
  useRausgegangenUnpublishPrompt: () => ({ confirmUnpublish: jest.fn(), dialog: null }),
}));

const event = (registrationType: string) =>
  ({
    id: 7,
    title: 'Talk',
    published: false,
    registrationType,
    sourceSessionId: 3,
    SourceSession: { title: 'Session', startDateTime: '2027-01-01', Course: null },
  } as unknown as React.ComponentProps<typeof PublicEventNotice>['course']);

beforeEach(() => {
  mockUpdate.mockClear();
  mockFetchTickets.mockResolvedValue({ data: { Ticket: [] } });
});

describe('PublicEventNotice', () => {
  it('does not publish an application with payment that has no Ticket', async () => {
    render(<PublicEventNotice course={event('APPROVAL_WITH_INPUT_AND_PAYMENT')} />);
    fireEvent.click(screen.getByRole('button', { name: 'publish' }));
    expect(await screen.findByText('requires_ticket')).toBeInTheDocument();
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it('publishes an event with direct registration and no Ticket as before', async () => {
    render(<PublicEventNotice course={event('DIRECT_CONFIRMATION')} />);
    fireEvent.click(screen.getByRole('button', { name: 'publish' }));
    await waitFor(() => expect(mockUpdate).toHaveBeenCalledWith({ variables: { id: 7, changes: { published: true } } }));
  });
});
