import { act, renderHook } from '@testing-library/react';

import { CourseRegistrationType_enum } from '../../../../../../__generated__/globalTypes';
import { Course_Course_by_pk } from '../../../../../../queries/__generated__/Course';
import { CREATE_STRIPE_CHECKOUT } from '../../../../../../queries/stripe';
import { useRegistrationHandler } from '../useRegistrationHandler';

let mockLocale = 'de';
const mockCheckout = jest.fn();
const mockAcceptTerms = jest.fn();

jest.mock('next-auth/react', () => ({ signIn: jest.fn(), useSession: () => ({ data: null }) }));
jest.mock('next-intl', () => ({ useTranslations: () => (key: string) => key, useLocale: () => mockLocale }));
jest.mock('@apollo/client', () => ({ ...jest.requireActual('@apollo/client'), useApolloClient: () => ({}) }));
jest.mock('../../../../../../hooks/authentication', () => ({ useCurrentRole: () => 'user' }));
jest.mock('../../../../../../hooks/user', () => ({ useUserId: () => 'user-1' }));
jest.mock('../../../../../../hooks/authedMutation', () => ({
  useAuthedMutation: (document: unknown) => [document === CREATE_STRIPE_CHECKOUT ? mockCheckout : mockAcceptTerms],
}));

const course = {
  id: 42,
  registrationType: CourseRegistrationType_enum.DIRECT_WITH_INPUT_AND_PAYMENT,
} as Course_Course_by_pk;

describe('useRegistrationHandler', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockAcceptTerms.mockResolvedValue({ data: { update_CourseEnrollment: { affected_rows: 1 } } });
    mockCheckout.mockResolvedValue({ data: { createStripeCheckout: { success: false, error: 'stop here' } } });
  });

  it.each(['de', 'en'])('sends the language of the page (%s) to the checkout', async (locale) => {
    mockLocale = locale;
    const { result } = renderHook(() => useRegistrationHandler({ course, isCourseFull: false }));

    await act(async () => {
      await result.current.submitRegistration({ enrollmentId: 7, acceptTerms: true });
    });

    expect(mockCheckout).toHaveBeenCalledTimes(1);
    expect(mockCheckout.mock.calls[0][0].variables).toMatchObject({ courseId: 42, enrollmentId: 7, locale });
  });
});
