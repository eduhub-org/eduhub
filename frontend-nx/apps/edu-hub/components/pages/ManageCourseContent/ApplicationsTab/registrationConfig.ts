import { CourseRegistrationType_enum } from '../../../../__generated__/globalTypes';

export interface RegistrationFeatures {
  hasQuestionnaire: boolean;      // Show Formbricks responses in expanded row
  hasApplicationProcess: boolean; // Show judgement/rating column and controls
  hasInvitations: boolean;        // Invite, reject and send by rating
  hasPayment: boolean;            // Show payment status column
  tabNameKey: 'applications' | 'registrations' | 'registrations_and_payments';
}

export const getRegistrationFeatures = (
  registrationType: CourseRegistrationType_enum | null
): RegistrationFeatures => {
  // Default to approval-based if null
  if (!registrationType) {
    return {
      hasQuestionnaire: true,
      hasApplicationProcess: true,
      hasInvitations: true,
      hasPayment: false,
      tabNameKey: 'applications',
    };
  }

  const hasPayment = registrationType.includes('PAYMENT');
  const hasInput = registrationType.includes('INPUT');
  const isApproval = registrationType.startsWith('APPROVAL');

  return {
    // The answers to an application with payment are the Ticket's, not Formbricks'.
    hasQuestionnaire: hasInput && !(isApproval && hasPayment),
    hasApplicationProcess: isApproval,
    // An application with payment is accepted or declined, never invited; both follow with #2364.
    hasInvitations: isApproval && !hasPayment,
    hasPayment,
    tabNameKey: isApproval ? 'applications' : hasPayment ? 'registrations_and_payments' : 'registrations',
  };
};
