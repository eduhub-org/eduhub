import { CourseRegistrationType_enum } from '../../../../__generated__/globalTypes';
import { flagsToRegistrationType, registrationTypeToFlags } from '../registrationFlags';

describe('registrationFlags', () => {
  it('round-trips every registration type', () => {
    for (const type of Object.values(CourseRegistrationType_enum)) {
      expect(flagsToRegistrationType(registrationTypeToFlags(type))).toBe(type);
    }
  });

  it('treats a missing type as an application', () => {
    expect(registrationTypeToFlags(null)).toEqual({
      external: false,
      application: true,
      questionnaire: true,
      payment: false,
    });
  });

  it('combines the application process with payment, whatever the questionnaire switch says', () => {
    const flags = { external: false, application: true, questionnaire: false };
    expect(flagsToRegistrationType({ ...flags, payment: true })).toBe(
      CourseRegistrationType_enum.APPROVAL_WITH_INPUT_AND_PAYMENT
    );
    expect(flagsToRegistrationType({ ...flags, payment: false })).toBe(CourseRegistrationType_enum.APPROVAL_WITH_INPUT);
  });

  it('switches back from application with payment, one switch at a time', () => {
    const flags = registrationTypeToFlags(CourseRegistrationType_enum.APPROVAL_WITH_INPUT_AND_PAYMENT);
    expect(flags).toEqual({ external: false, application: true, questionnaire: true, payment: true });
    expect(flagsToRegistrationType({ ...flags, payment: false })).toBe(CourseRegistrationType_enum.APPROVAL_WITH_INPUT);
    expect(flagsToRegistrationType({ ...flags, application: false })).toBe(
      CourseRegistrationType_enum.DIRECT_WITH_INPUT_AND_PAYMENT
    );
  });

  it('lets external registration win over all other switches', () => {
    expect(
      flagsToRegistrationType({ external: true, application: true, questionnaire: true, payment: true })
    ).toBe(CourseRegistrationType_enum.EXTERNAL_REGISTRATION);
  });
});
