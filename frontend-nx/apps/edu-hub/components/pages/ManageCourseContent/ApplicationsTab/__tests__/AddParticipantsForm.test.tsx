import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';

import { AddParticipantsForm, canSearchAccounts } from '../AddParticipantsForm';
import { CourseEnrollmentStatus_enum, CourseRegistrationType_enum } from '../../../../../__generated__/globalTypes';

const mockInsert = jest.fn();
const mockGuestFormProps = jest.fn();
const mockEmailNotice = jest.fn();

jest.mock('next-intl', () => ({
  useTranslations: () => (key: string) => key,
}));

jest.mock('../../../../../hooks/authedQuery', () => ({
  useRoleQuery: (_query: unknown, options: { skip?: boolean; variables?: { userIds?: string[] } }) =>
    options?.variables?.userIds
      ? { data: options.skip ? undefined : { CourseEnrollment: [] }, error: undefined }
      : { data: { User: [{ id: 'u-1', firstName: 'Ada', lastName: 'Lovelace', email: 'ada@example.org' }] } },
}));

jest.mock('../../../../../hooks/authedMutation', () => ({
  useRoleMutation: () => [mockInsert],
  // Used by the status radio buttons, which never save on their own here.
  useAdminMutation: () => [jest.fn()],
}));

// The account search, reduced to picking the one account on offer.
jest.mock('../../../../inputs/TagSelector', () => ({
  __esModule: true,
  default: ({ onValueUpdated, options }: { onValueUpdated: (v: unknown[]) => void; options: unknown[] }) => (
    <button type="button" onClick={() => onValueUpdated(options)}>
      pick account
    </button>
  ),
}));

jest.mock('../../../../common/StatusChangeEmailNotice', () => ({
  StatusChangeEmailNotice: (props: unknown) => {
    mockEmailNotice(props);
    return <p>status email notice</p>;
  },
}));

jest.mock('../../EnrollGuestForm', () => ({
  EnrollGuestForm: (props: { onEnrolled: (result: unknown) => void }) => {
    mockGuestFormProps(props);
    return (
      <button type="button" onClick={() => props.onEnrolled({ messageKey: 'GUEST_ENROLLED' })}>
        enroll guest
      </button>
    );
  },
}));

const renderForm = (props: Partial<React.ComponentProps<typeof AddParticipantsForm>> = {}) =>
  render(
    <AddParticipantsForm
      courseId={7}
      registrationType={null}
      hasApplicationProcess
      hasCourseStarted={false}
      freePlaces={3}
      takenPlaces={17}
      maxParticipants={20}
      canAddAccounts
      onSubmit={jest.fn()}
      {...props}
    />
  );

describe('AddParticipantsForm, confirming only (from the name-tag dialog)', () => {
  beforeEach(() => {
    mockInsert.mockReset().mockResolvedValue({ data: { insert_CourseEnrollment: { affected_rows: 1 } } });
    mockGuestFormProps.mockClear();
    mockEmailNotice.mockClear();
  });

  it('enrolls the chosen account as CONFIRMED without offering other statuses', async () => {
    const onSubmit = jest.fn();
    renderForm({ confirmedOnly: true, onSubmit });

    expect(screen.queryByRole('radiogroup', { name: 'status_label' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'pick account' }));
    expect(await screen.findByText('status email notice')).toBeInTheDocument();
    expect(mockEmailNotice).toHaveBeenLastCalledWith(
      expect.objectContaining({ emails: [expect.objectContaining({ count: 1 })] })
    );
    fireEvent.click(screen.getByRole('button', { name: 'submit' }));

    // Says who was enrolled, so a caller can tell which person that was.
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith([expect.objectContaining({ id: 'u-1' })]));
    expect(mockInsert).toHaveBeenCalledWith({
      variables: expect.objectContaining({ courseId: 7, userId: 'u-1', status: CourseEnrollmentStatus_enum.CONFIRMED }),
    });
  });

  it('prefills the Guest form and reports its result', () => {
    const onGuestEnrolled = jest.fn();
    renderForm({
      canAddAccounts: false,
      confirmedOnly: true,
      initialGuestValues: { firstName: 'Ada', lastName: 'Lovelace' },
      onGuestEnrolled,
    });

    expect(mockGuestFormProps).toHaveBeenLastCalledWith(
      expect.objectContaining({ initialValues: { firstName: 'Ada', lastName: 'Lovelace' } })
    );
    fireEvent.click(screen.getByRole('button', { name: 'enroll guest' }));
    expect(onGuestEnrolled).toHaveBeenCalledWith({ messageKey: 'GUEST_ENROLLED' });
  });

  it('still offers the status choice in the Applications tab', () => {
    renderForm();
    expect(screen.getByRole('radiogroup', { name: 'status_label' })).toBeInTheDocument();
  });

  it('offers applied and invited on a free application course', () => {
    renderForm({ registrationType: CourseRegistrationType_enum.APPROVAL_WITH_INPUT });
    expect(screen.getByRole('radio', { name: 'add_as_applied' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'add_as_invited' })).toBeInTheDocument();
  });

  it('adds people to an application with payment as confirmed, without payment, never as invited', () => {
    renderForm({ registrationType: CourseRegistrationType_enum.APPROVAL_WITH_INPUT_AND_PAYMENT });
    expect(screen.queryByRole('radio', { name: 'add_as_applied' })).not.toBeInTheDocument();
    expect(screen.queryByRole('radio', { name: 'add_as_invited' })).not.toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'add_as_confirmed' })).toBeChecked();
    expect(screen.getByText('add_paid_no_payment_hint')).toBeInTheDocument();
  });
});

describe('AddParticipantsForm, a failed insert', () => {
  beforeEach(() => mockInsert.mockReset().mockRejectedValue(new Error('network down')));

  it('keeps the account selected, says so and reports no success', async () => {
    const onSubmit = jest.fn();
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    renderForm({ confirmedOnly: true, onSubmit });
    fireEvent.click(screen.getByRole('button', { name: 'pick account' }));
    await screen.findByText('status email notice');
    fireEvent.click(screen.getByRole('button', { name: 'submit' }));

    expect(await screen.findByText('add_user_failed')).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });
});

describe('canSearchAccounts', () => {
  it('lets admins and instructors search accounts, as both already read every account', () => {
    expect(canSearchAccounts({ isAdmin: true, isInstructor: false, manageAsOrgAdmin: false })).toBe(true);
    expect(canSearchAccounts({ isAdmin: false, isInstructor: true, manageAsOrgAdmin: false })).toBe(true);
  });

  it('leaves org admins on the guest form: they see only some accounts and sign no confidentiality commitment', () => {
    expect(canSearchAccounts({ isAdmin: false, isInstructor: false, manageAsOrgAdmin: true })).toBe(false);
    expect(canSearchAccounts({ isAdmin: false, isInstructor: true, manageAsOrgAdmin: true })).toBe(false);
  });

  it('still lets an admin search when managing as org admin', () => {
    expect(canSearchAccounts({ isAdmin: true, isInstructor: false, manageAsOrgAdmin: true })).toBe(true);
  });
});
