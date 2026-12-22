import { FC, ReactNode } from 'react';
import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';

import { ApplicationsTab } from '..';

let mockCourse: Record<string, unknown>;

jest.mock('next-intl', () => ({ useTranslations: () => (key: string) => key, useLocale: () => 'en' }));
jest.mock('../../../../../hooks/authentication', () => ({ useIsInstructor: () => true, useIsAdmin: () => false }));
jest.mock('../../../../../hooks/authedQuery', () => ({
  useRoleQuery: () => ({ data: undefined, loading: false }),
  useLazyRoleQuery: () => [jest.fn(), {}],
}));
jest.mock('../../../../../hooks/authedMutation', () => ({
  identityEventMapper: jest.fn(),
  pickIdPkMapper: jest.fn(),
  useRoleMutation: () => [jest.fn(), {}],
  useUpdateCallback2: () => jest.fn(),
}));
jest.mock('../../../../../helpers/dateTimeHelpers', () => ({ useDisplayDate: () => (date: string) => date }));
jest.mock('../../ParticipantExport/ParticipantExportMenu', () => ({ ParticipantExportMenu: () => null }));
jest.mock('../../../../common/TableGrid/hooks', () => ({
  useDeferredBulkAction: () => [null, jest.fn()],
  usePersistedPageSize: () => [20, jest.fn()],
  useTableGrid: () => ({
    data: { Course_by_pk: mockCourse },
    loading: false,
    queryResult: { refetch: jest.fn() },
    pageIndex: 0,
    searchFilter: '',
    sorting: [],
  }),
}));

interface TableProps {
  data: { id: number }[];
  bulkActions: { value: string }[];
  toolbarActions: ReactNode;
  expandableRowComponent: FC<{ row: { id: number } }>;
}
// The table shows what the tab hands it: every bulk action, the toolbar and all rows opened.
jest.mock('../../../../common/TableGrid', () => ({
  __esModule: true,
  default: ({ data, bulkActions, toolbarActions, expandableRowComponent: Row }: TableProps) => (
    <div>
      <ul>
        {bulkActions.map(({ value }) => (
          <li key={value}>{value}</li>
        ))}
      </ul>
      {toolbarActions}
      {data.map((row) => (
        <Row key={row.id} row={row} />
      ))}
    </div>
  ),
}));

const count = { aggregate: { count: 0 } };
const enrollment = (id: number, status: string) => ({
  id,
  status,
  courseId: 7,
  userId: `u${id}`,
  motivationRating: 'UNRATED',
  created_at: '2026-10-01T10:00:00Z',
  invitationExpirationDate: null,
  Invoices: [],
  User: { firstName: 'Lena', lastName: 'Sommer', email: 'lena@example.com', CourseEnrollments: [] },
});

const renderTab = (registrationType: string) => {
  mockCourse = {
    id: 7,
    registrationType,
    Sessions: [],
    maxParticipants: null,
    CourseEnrollments: [enrollment(1, 'APPLIED'), enrollment(2, 'INVITED'), enrollment(3, 'WAITLIST')],
    WaitlistOrder: [],
    CourseEnrollments_aggregate: count,
    TakenPlaces: count,
    TotalCourseEnrollments: count,
    RejectedCourseEnrollments: count,
    ExpiredCourseEnrollments: count,
    InvitedCourseEnrollments: count,
    ConfirmedCourseEnrollments: count,
    CancelledCourseEnrollments: count,
    AbortedCourseEnrollments: count,
    GuestCourseEnrollments: count,
    PendingCourseEnrollments: count,
    WaitlistedCourseEnrollments: count,
  };
  render(<ApplicationsTab course={mockCourse as unknown as React.ComponentProps<typeof ApplicationsTab>['course']} />);
};

const INVITE_OR_REJECT = [
  'send_invitations_selected',
  'send_rejections_selected',
  'bulk_actions.send_decisions_by_rating',
  'application_details.invite_single',
  'application_details.extend_invitation',
];

describe('ApplicationsTab', () => {
  it('invites and rejects on a free application course', () => {
    renderTab('APPROVAL_WITH_INPUT');
    INVITE_OR_REJECT.forEach((action) => expect(screen.getAllByText(action).length).toBeGreaterThan(0));
  });

  it('neither invites nor rejects on an application with payment, but still rates', () => {
    renderTab('APPROVAL_WITH_INPUT_AND_PAYMENT');
    INVITE_OR_REJECT.forEach((action) => expect(screen.queryByText(action)).not.toBeInTheDocument());
    expect(screen.getAllByRole('button', { name: /rating\.reject/ })).toHaveLength(3);
    expect(screen.getByText('cancel_registrations_selected')).toBeInTheDocument();
  });

  it('still invites from the waitlist on direct registration with payment', () => {
    renderTab('DIRECT_CONFIRMATION_AND_PAYMENT');
    expect(screen.getAllByText('application_details.invite_single')).toHaveLength(1);
  });
});
