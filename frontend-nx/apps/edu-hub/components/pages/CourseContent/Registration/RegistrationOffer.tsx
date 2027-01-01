import { FC, ReactNode } from 'react';
import { useTranslations } from 'next-intl';

import { CourseRegistrationType_enum } from '../../../../__generated__/globalTypes';
import { Course_Course_by_pk } from '../../../../queries/__generated__/Course';
import { isApplicationWithPayment, joinsByTicket, requiresTicket } from '../../../../helpers/ticket';
import { RegistrationButton } from './RegistrationButton';
import { RegistrationPrivacyNotice } from './RegistrationPrivacyNotice';
import { getRegistrationTypeConfig, isRegistrationClosed, placesOpenForRegistration } from './types';

/** Which ways into the course are open to someone who is not registered, worked out from the course alone. */
export const registrationOffer = (course: Course_Course_by_pk) => {
  // An application with payment (#2361) has no waitlist: applying stays possible, with a notice.
  const isApplication = isApplicationWithPayment(course.registrationType);
  const placesTaken = placesOpenForRegistration(course) === 0;
  const isCourseFull = placesTaken && !isApplication;

  // A course with Ticket Tiers is joined by buying a Ticket (ADR 0015): the buying page opens
  // instead of the registration form, for visitors too (they log in there). Joining the waitlist
  // of a full course stays as it is. Courses without a Ticket keep the flow below untouched.
  const sellsTicket = joinsByTicket(course);

  const isClosed = isRegistrationClosed(course.applicationEnd);

  return {
    registrationType: course.registrationType || CourseRegistrationType_enum.APPROVAL_WITH_INPUT,
    isApplication,
    placesTaken,
    isCourseFull,
    sellsTicket,
    buysTicket: sellsTicket && !isCourseFull,
    // A course with payment is only joined by buying a Ticket. Without one the page offers no way in
    // at all: not the application form, the waitlist or a checkout.
    isNotOnSale: requiresTicket(course.registrationType) && !sellsTicket,
    isClosed,
    // Mirrors the backend guard in registerGuestForCourse. Both checks exist on
    // purpose: this one keeps the button off a page where it would fail, the
    // server-side one is what actually enforces it. The deadline is part of that:
    // without it the link sits directly under the "registration period ended"
    // notice and offers the way in that the notice just took away. The same goes
    // for a full course: guests cannot join the waitlist, so the server answers
    // COURSE_FULL.
    canRegisterAsGuest:
      !sellsTicket &&
      !!course.guestRegistrationEnabled &&
      !isClosed &&
      !isCourseFull &&
      (course.registrationType === CourseRegistrationType_enum.DIRECT_CONFIRMATION ||
        course.registrationType === CourseRegistrationType_enum.DIRECT_WITH_INPUT),
  };
};

interface RegistrationOfferProps {
  course: Course_Course_by_pk;
  isLoggedIn: boolean;
  onRegister: () => void;
  onRegisterAsGuest: () => void;
  /** The dialogs the two actions open. */
  children?: ReactNode;
}

/**
 * What someone who is not registered sees: the button, the deadline and the guest route, or why there
 * is no way in. It registers nobody itself, so the manage page's live preview can show it.
 */
export const RegistrationOffer: FC<RegistrationOfferProps> = ({
  course,
  isLoggedIn,
  onRegister,
  onRegisterAsGuest,
  children,
}) => {
  const tGuest = useTranslations('guest');
  const tTicket = useTranslations('course.TicketPurchase');
  const offer = registrationOffer(course);

  if (offer.isNotOnSale && !offer.isClosed) {
    return <p className="text-label-secondary">{tTicket('not_on_sale')}</p>;
  }

  return (
    <div className="w-full">
      <RegistrationButton
        course={course}
        registrationType={offer.registrationType}
        isCourseFull={offer.isCourseFull}
        placesTaken={offer.placesTaken}
        onClick={onRegister}
      />
      {isLoggedIn && !getRegistrationTypeConfig(offer.registrationType).isExternal && <RegistrationPrivacyNotice />}
      {/* Offered alongside login, never instead of it: an account is still the
          better option for anyone who has one, so guest registration is the
          second choice on the page, not the default. */}
      {!isLoggedIn && offer.canRegisterAsGuest && (
        /* Same hue as the CTA above it, one step down in weight: filled is
           the primary way in, text is the quieter one. Both are the same
           action, so they belong to the same colour family. */
        <button
          type="button"
          onClick={onRegisterAsGuest}
          className="mt-3 w-full text-sm text-cta-text hover:underline min-h-[44px]"
        >
          {tGuest('register_without_account')}
        </button>
      )}
      {children}
    </div>
  );
};
