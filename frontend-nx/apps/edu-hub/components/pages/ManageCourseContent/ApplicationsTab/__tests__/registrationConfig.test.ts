import { CourseRegistrationType_enum } from '../../../../../__generated__/globalTypes';
import { getRegistrationFeatures } from '../registrationConfig';

describe('getRegistrationFeatures', () => {
  it('rates but neither invites nor rejects on an application with payment, whose answers are the Ticket\'s', () => {
    expect(getRegistrationFeatures(CourseRegistrationType_enum.APPROVAL_WITH_INPUT_AND_PAYMENT)).toEqual({
      hasQuestionnaire: false,
      hasTicketAnswers: true,
      hasApplicationProcess: true,
      canDecideApplications: false,
      hasPayment: true,
      tabNameKey: 'applications',
    });
  });

  it.each([null, CourseRegistrationType_enum.APPROVAL_WITH_INPUT])('invites and rejects on a free application (%p)', (type) => {
    expect(getRegistrationFeatures(type)).toEqual({
      hasQuestionnaire: true,
      hasTicketAnswers: false,
      hasApplicationProcess: true,
      canDecideApplications: true,
      hasPayment: false,
      tabNameKey: 'applications',
    });
  });

  it('names the tab of direct registration with payment after both', () => {
    expect(getRegistrationFeatures(CourseRegistrationType_enum.DIRECT_WITH_INPUT_AND_PAYMENT)).toMatchObject({
      hasQuestionnaire: true,
      hasTicketAnswers: false,
      hasApplicationProcess: false,
      canDecideApplications: false,
      tabNameKey: 'registrations_and_payments',
    });
  });
});
