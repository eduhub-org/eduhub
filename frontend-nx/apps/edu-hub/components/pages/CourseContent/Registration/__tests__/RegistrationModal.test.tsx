import '@testing-library/jest-dom';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';

import { CourseRegistrationType_enum } from '../../../../../__generated__/globalTypes';
import { RegistrationModal } from '../RegistrationModal';

jest.mock('next-intl', () => ({ useTranslations: () => (key: string) => key }));
jest.mock('../../../../../hooks/user', () => ({ useUserId: () => 'user-1' }));
let completeSurvey: () => void;
jest.mock('../../../../common/FormbricksSurveyEmbed', () => ({
  FormbricksSurveyEmbed: ({ surveyUrl, onComplete }: { surveyUrl: string; onComplete: () => void }) => {
    completeSurvey = onComplete;
    return <div>{surveyUrl}</div>;
  },
}));

const open = (registrationType: string, formbricksEnrollmentSurveyUrl: string | null = null) => {
  const onSubmit = jest.fn().mockResolvedValue({ success: true });
  const closeModal = jest.fn();
  render(
    <RegistrationModal
      visible
      closeModal={closeModal}
      course={{ id: 1, title: 'Course', formbricksEnrollmentSurveyUrl, Program: null } as any}
      registrationType={registrationType as CourseRegistrationType_enum}
      onSubmit={onSubmit}
      isLoading={false}
    />
  );
  return { onSubmit, closeModal };
};

describe('RegistrationModal', () => {
  // The last one is the waitlist of a paid course: joining it costs nothing.
  it.each([
    ['APPROVAL_WITH_INPUT', 'modal.submit_approval'],
    ['DIRECT_WITH_INPUT', 'modal.submit_direct'],
    ['DIRECT_WITH_INPUT_AND_PAYMENT', 'modal.submit_direct'],
  ])('sends the motivation letter once there is one (%s)', async (registrationType, submit) => {
    const { onSubmit, closeModal } = open(registrationType);
    const button = screen.getByText(submit).closest('button')!;
    expect(button).toBeDisabled();

    fireEvent.change(screen.getByRole('textbox'), { target: { value: ' I like it ' } });
    fireEvent.click(button);

    await waitFor(() => expect(closeModal).toHaveBeenCalled());
    expect(onSubmit).toHaveBeenCalledWith({ motivationLetter: 'I like it' });
  });

  it('registers once when the survey is completed', async () => {
    const { onSubmit, closeModal } = open('APPROVAL_WITH_INPUT', 'https://survey.example/s/1');
    expect(screen.getByText('https://survey.example/s/1')).toBeInTheDocument();
    expect(screen.queryByText('modal.submit_approval')).not.toBeInTheDocument();

    await act(async () => completeSurvey());
    await act(async () => completeSurvey());

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(closeModal).toHaveBeenCalled();
  });
});
