import { CourseRegistrationType_enum } from '../../../../__generated__/globalTypes';

export interface RegistrationFeatures {
  hasQuestionnaire: boolean;      // Show Formbricks responses in expanded row
  hasTicketAnswers: boolean;      // Show tier, add-ons and Ticket answers in expanded row
  hasApplicationProcess: boolean; // Show judgement/rating column and controls
  canDecideApplications: boolean; // Invite, reject and send by rating
  canAcceptApplications: boolean; // Accept (confirmed at once, already paid) and decline with a full refund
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
      hasTicketAnswers: false,
      hasApplicationProcess: true,
      canDecideApplications: true,
      canAcceptApplications: false,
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
    hasTicketAnswers: isApproval && hasPayment,
    hasApplicationProcess: isApproval,
    // An application with payment is accepted, never invited, and declined only with its refund.
    canDecideApplications: isApproval && !hasPayment,
    canAcceptApplications: isApproval && hasPayment,
    hasPayment,
    tabNameKey: isApproval ? 'applications' : hasPayment ? 'registrations_and_payments' : 'registrations',
  };
};
