import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';

import { RegistrationModal } from '../RegistrationModal';

const OWN_SURVEY = 'https://forms.example.org/s/own';
const PROGRAM_SURVEY = 'https://forms.example.org/s/program';

jest.mock('next-intl', () => ({
  useTranslations: () => {
    const t = (key: string) => key;
    t.rich = (key: string) => key;
    return t;
  },
}));
jest.mock('next/router', () => ({ useRouter: () => ({ locale: 'en' }) }));
jest.mock('../../../../../hooks/user', () => ({ useUserId: () => 'user-1' }));

const mockCreateEnrollment = jest.fn();
jest.mock('../../../../../hooks/authedMutation', () => ({ useRoleMutation: () => [mockCreateEnrollment] }));
jest.mock('../../../../common/FormbricksSurveyEmbed', () => ({
  FormbricksSurveyEmbed: ({ surveyUrl, onComplete }: { surveyUrl: string; onComplete: () => void }) => (
    <button onClick={onComplete}>survey {surveyUrl}</button>
  ),
}));

type Props = React.ComponentProps<typeof RegistrationModal>;

const open = (registrationType: string, course: Record<string, unknown> = {}, props: Partial<Props> = {}) => {
  const onSubmit = jest.fn(async () => ({ success: true }));
  render(
    <RegistrationModal
      visible
      closeModal={jest.fn()}
      course={
        {
          id: 42,
          title: 'Coding',
          basePrice: null,
          currency: 'EUR',
          formbricksEnrollmentSurveyUrl: OWN_SURVEY,
          Program: { defaultFormbricksEnrollmentSurveyUrl: PROGRAM_SURVEY },
          ...course,
        } as unknown as Props['course']
      }
      registrationType={registrationType as Props['registrationType']}
      onSubmit={onSubmit}
      isLoading={false}
      {...props}
    />
  );
  return { onSubmit };
};

const survey = () => screen.queryByRole('button', { name: /^survey/ });

describe('RegistrationModal', () => {
  beforeEach(() => {
    mockCreateEnrollment.mockReset();
    mockCreateEnrollment.mockResolvedValue({ data: { createPaidEnrollment: { success: true, enrollmentId: 99 } } });
  });

  describe('an application to a free course', () => {
    it('is sent once the questionnaire of the course is completed', async () => {
      const { onSubmit } = open('APPROVAL_WITH_INPUT');
      expect(survey()).toHaveTextContent(OWN_SURVEY);

      await act(async () => {
        fireEvent.click(survey()!);
      });
      expect(onSubmit).toHaveBeenCalledTimes(1);
      expect(mockCreateEnrollment).not.toHaveBeenCalled();
    });

    it('uses the questionnaire of the program when the course has none', () => {
      open('APPROVAL_WITH_INPUT', { formbricksEnrollmentSurveyUrl: null });
      expect(survey()).toHaveTextContent(PROGRAM_SURVEY);
    });

    it('joins the waitlist with the questionnaire too', async () => {
      const { onSubmit } = open('APPROVAL_WITH_INPUT', {}, { isCourseFull: true });
      await act(async () => {
        fireEvent.click(survey()!);
      });
      expect(onSubmit).toHaveBeenCalledTimes(1);
    });
  });

  it('asks for a text, not a survey, on direct registration', async () => {
    const { onSubmit } = open('DIRECT_WITH_INPUT');
    expect(survey()).not.toBeInTheDocument();

    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'I like code' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'modal.submit_direct' }));
    });
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ motivationLetter: 'I like code' }));
  });

  it.each(['DIRECT_WITH_INPUT_AND_PAYMENT', 'DIRECT_CONFIRMATION_AND_PAYMENT'])(
    'goes straight to paying the base price for %s without a Ticket',
    async (registrationType) => {
      const { onSubmit } = open(registrationType, { basePrice: 4900 });
      expect(survey()).not.toBeInTheDocument();
      await waitFor(() => expect(screen.getAllByText('49.00 EUR')).not.toHaveLength(0));

      fireEvent.click(screen.getByRole('checkbox'));
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'modal.proceed_to_payment' }));
      });
      expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ enrollmentId: 99, acceptTerms: true }));
    }
  );
});
