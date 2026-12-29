import { act, fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';

import { RegistrationModal } from '../RegistrationModal';

const OWN_SURVEY = 'https://forms.example.org/s/own';
const PROGRAM_SURVEY = 'https://forms.example.org/s/program';

jest.mock('next-intl', () => ({ useTranslations: () => (key: string) => key }));
jest.mock('../../../../../hooks/user', () => ({ useUserId: () => 'user-1' }));
jest.mock('../../../../common/FormbricksSurveyEmbed', () => ({
  FormbricksSurveyEmbed: ({ surveyUrl, onComplete }: { surveyUrl: string; onComplete: () => void }) => (
    <button onClick={onComplete}>survey {surveyUrl}</button>
  ),
}));

type Props = React.ComponentProps<typeof RegistrationModal>;

const open = (registrationType: string, course: Record<string, unknown> = {}) => {
  const onSubmit = jest.fn(async () => ({ success: true }));
  const closeModal = jest.fn();
  render(
    <RegistrationModal
      visible
      closeModal={closeModal}
      course={
        {
          id: 42,
          title: 'Coding',
          formbricksEnrollmentSurveyUrl: OWN_SURVEY,
          Program: { defaultFormbricksEnrollmentSurveyUrl: PROGRAM_SURVEY },
          ...course,
        } as unknown as Props['course']
      }
      registrationType={registrationType as Props['registrationType']}
      onSubmit={onSubmit}
      isLoading={false}
    />
  );
  return { onSubmit, closeModal };
};

const survey = () => screen.queryByRole('button', { name: /^survey/ });

/** Writes the text and sends it; without one, nothing can be sent. */
const sendText = async (submit: string) => {
  const button = screen.getByRole('button', { name: submit });
  expect(button).toBeDisabled();
  fireEvent.change(screen.getByRole('textbox'), { target: { value: ' I like code ' } });
  await act(async () => {
    fireEvent.click(button);
  });
};

describe('RegistrationModal', () => {
  describe('an application to a free course', () => {
    it('is sent once, when the questionnaire of the course is completed', async () => {
      const { onSubmit, closeModal } = open('APPROVAL_WITH_INPUT');
      expect(survey()).toHaveTextContent(OWN_SURVEY);
      expect(screen.queryByText('modal.submit_approval')).not.toBeInTheDocument();

      for (let i = 0; i < 2; i++) {
        await act(async () => {
          fireEvent.click(survey()!);
        });
      }
      expect(onSubmit).toHaveBeenCalledTimes(1);
      expect(onSubmit).toHaveBeenCalledWith({ motivationLetter: '[Formbricks Survey Completed]' });
      expect(closeModal).toHaveBeenCalled();
    });

    it('uses the questionnaire of the program when the course has none', () => {
      open('APPROVAL_WITH_INPUT', { formbricksEnrollmentSurveyUrl: null });
      expect(survey()).toHaveTextContent(PROGRAM_SURVEY);
    });

    it('is made with a motivation letter when there is no questionnaire', async () => {
      const { onSubmit } = open('APPROVAL_WITH_INPUT', { formbricksEnrollmentSurveyUrl: null, Program: null });
      await sendText('modal.submit_approval');
      expect(onSubmit).toHaveBeenCalledWith({ motivationLetter: 'I like code' });
    });
  });

  // With payment, only the waitlist is joined here.
  it.each(['DIRECT_WITH_INPUT', 'DIRECT_WITH_INPUT_AND_PAYMENT'])(
    'asks for a text, not a survey, on direct registration (%s)',
    async (registrationType) => {
      const { onSubmit, closeModal } = open(registrationType);
      expect(survey()).not.toBeInTheDocument();
      await sendText('modal.submit_direct');
      expect(onSubmit).toHaveBeenCalledWith({ motivationLetter: 'I like code' });
      expect(closeModal).toHaveBeenCalled();
    }
  );
});
