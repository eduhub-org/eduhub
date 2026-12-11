import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';

import { EnrollGuestForm } from '..';

const mockEnroll = jest.fn();

jest.mock('next-intl', () => ({
  useTranslations: () => (key: string, values?: Record<string, unknown>) =>
    values ? `${key} ${JSON.stringify(values)}` : key,
}));

jest.mock('../../../../../hooks/authedMutation', () => ({
  useRoleMutation: () => [mockEnroll, { loading: false }],
}));

const answer = (fields: Record<string, unknown>) => ({
  data: {
    enrollGuestForCourse: {
      __typename: 'EnrollGuestForCourseResult',
      success: true,
      error: null,
      messageKey: 'GUEST_ENROLLED',
      userId: 'u-1',
      existingAccount: false,
      existingGuest: false,
      alreadyEnrolled: false,
      ...fields,
    },
  },
});

const fill = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label, { exact: false }), { target: { value } });

const renderForm = (props: Partial<React.ComponentProps<typeof EnrollGuestForm>> = {}) =>
  render(
    <EnrollGuestForm
      courseId={7}
      freePlaces={5}
      takenPlaces={15}
      maxParticipants={20}
      onEnrolled={jest.fn()}
      {...props}
    />
  );

const fillAll = () => {
  fill('first_name', ' Erika ');
  fill('last_name', 'Mustermann');
  fill('email', ' erika@example.org ');
  fill('organization', 'Muster GmbH');
};

describe('EnrollGuestForm', () => {
  beforeEach(() => mockEnroll.mockReset().mockResolvedValue(answer({})));

  it('enrolls the guest with trimmed values and reports it', async () => {
    const onEnrolled = jest.fn();
    renderForm({ onEnrolled });
    fillAll();
    fireEvent.click(screen.getByRole('button', { name: 'submit' }));

    await waitFor(() => expect(onEnrolled).toHaveBeenCalled());
    expect(mockEnroll).toHaveBeenCalledWith({
      variables: {
        courseId: 7,
        firstName: 'Erika',
        lastName: 'Mustermann',
        email: 'erika@example.org',
        organizationName: 'Muster GmbH',
      },
    });
    expect(screen.getByRole('status')).toHaveTextContent('result.GUEST_ENROLLED');
    // Ready for the next walk-in.
    expect(screen.getByLabelText('first_name', { exact: false })).toHaveValue('');
  });

  it('says so when the address already belongs to an account', async () => {
    mockEnroll.mockResolvedValue(answer({ messageKey: 'EXISTING_ACCOUNT_ENROLLED', existingAccount: true }));
    renderForm();
    fillAll();
    fireEvent.click(screen.getByRole('button', { name: 'submit' }));

    expect(await screen.findByRole('status')).toHaveTextContent('result.EXISTING_ACCOUNT_ENROLLED');
  });

  it('sends a blank organization as null', async () => {
    renderForm();
    fillAll();
    fill('organization', '  ');
    fireEvent.click(screen.getByRole('button', { name: 'submit' }));

    await waitFor(() => expect(mockEnroll).toHaveBeenCalled());
    expect(mockEnroll.mock.calls[0][0].variables.organizationName).toBeNull();
  });

  it('asks for a name and an email address before submitting', () => {
    renderForm();
    fill('email', 'erika@example.org');
    fireEvent.click(screen.getByRole('button', { name: 'submit' }));

    expect(screen.getByRole('alert')).toHaveTextContent('errors.name_required');
    expect(mockEnroll).not.toHaveBeenCalled();
  });

  it('shows the server reason when the enrollment is refused', async () => {
    mockEnroll.mockResolvedValue(answer({ success: false, messageKey: 'INVALID_EMAIL' }));
    const onEnrolled = jest.fn();
    renderForm({ onEnrolled });
    fillAll();
    fireEvent.click(screen.getByRole('button', { name: 'submit' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('errors.invalid_email');
    expect(onEnrolled).not.toHaveBeenCalled();
    // The input stays so it can be corrected.
    expect(screen.getByLabelText('last_name', { exact: false })).toHaveValue('Mustermann');

    // Correcting the input takes the old reason away.
    fireEvent.change(screen.getByLabelText('email', { exact: false }), { target: { value: 'erika.m@example.org' } });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('warns before overbooking when no place is free', () => {
    renderForm({ freePlaces: 0, takenPlaces: 20, maxParticipants: 20 });
    expect(screen.getByText(/overbook_warning/)).toHaveTextContent('"count":1');
    expect(screen.getByText(/overbook_warning/)).toHaveTextContent('"taken":21');
  });

  it('does not warn while places are free or without a limit', () => {
    const { rerender } = renderForm({ freePlaces: 1 });
    expect(screen.queryByText(/overbook_warning/)).not.toBeInTheDocument();
    rerender(
      <EnrollGuestForm courseId={7} freePlaces={null} takenPlaces={3} maxParticipants={null} onEnrolled={jest.fn()} />
    );
    expect(screen.queryByText(/overbook_warning/)).not.toBeInTheDocument();
  });

  it('starts from the values it is given', () => {
    renderForm({ initialValues: { firstName: 'Max', lastName: 'Muster', organizationName: 'Technik' } });
    expect(screen.getByLabelText('first_name', { exact: false })).toHaveValue('Max');
    expect(screen.getByLabelText('organization', { exact: false })).toHaveValue('Technik');
  });
});
