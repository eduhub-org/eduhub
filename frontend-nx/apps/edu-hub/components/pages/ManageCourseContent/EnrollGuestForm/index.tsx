import { FC, FormEvent, useState } from 'react';
import { useTranslations } from 'next-intl';
import TextField from '@mui/material/TextField';
import { MdWarningAmber } from 'react-icons/md';

import { Button } from '../../../common/Button';
import { useRoleMutation } from '../../../../hooks/authedMutation';
import { ENROLL_GUEST_FOR_COURSE } from '../../../../queries/enrollGuestForCourse';
import {
  EnrollGuestForCourse,
  EnrollGuestForCourseVariables,
  EnrollGuestForCourse_enrollGuestForCourse,
} from '../../../../queries/__generated__/EnrollGuestForCourse';
import { fullName } from '../ParticipantExport/nameTags';

export interface GuestValues {
  firstName: string;
  lastName: string;
  email: string;
  organizationName: string;
}

const EMPTY: GuestValues = { firstName: '', lastName: '', email: '', organizationName: '' };

/** Results the backend reports as success, each with its message; anything else falls back to the plain one. */
export const GUEST_RESULT_KEYS = new Set([
  'GUEST_ENROLLED',
  'EXISTING_ACCOUNT_ENROLLED',
  'EXISTING_GUEST_ENROLLED',
  'ALREADY_ENROLLED',
]);

/** The message key to show for a successful enrollment, falling back to the plain one. */
export const guestResultKey = (messageKey: string | null | undefined): string =>
  messageKey && GUEST_RESULT_KEYS.has(messageKey) ? messageKey : 'GUEST_ENROLLED';

interface EnrollGuestFormProps {
  courseId: number;
  /** Places still free, null without a limit. Organizers may enroll beyond it; the form warns. */
  freePlaces: number | null;
  takenPlaces: number;
  maxParticipants: number | null;
  /** Prefills the fields, e.g. from an extra person on the name-tag list. */
  initialValues?: Partial<GuestValues>;
  /** Called after every successful enrollment, with the backend's answer. */
  onEnrolled: (result: EnrollGuestForCourse_enrollGuestForCourse) => void;
}

/**
 * An Organizer enrolls a Guest - someone without an account - by name, email
 * address and optional organization (ADR 0012). The enrollment is confirmed at
 * once and the Guest gets an information email; an address that already has an
 * account enrolls that account, and the form says so.
 *
 * After a success the fields are emptied for the next walk-in and the result
 * stays visible above them. Used in the add-participants form and meant for
 * the name-tag dialog too, hence the prefill and the result callback.
 */
export const EnrollGuestForm: FC<EnrollGuestFormProps> = ({
  courseId,
  freePlaces,
  takenPlaces,
  maxParticipants,
  initialValues,
  onEnrolled,
}) => {
  const t = useTranslations('manageCourse.enroll_guest');
  const tCourse = useTranslations('manageCourse');

  const [values, setValues] = useState<GuestValues>({ ...EMPTY, ...initialValues });
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const [result, setResult] = useState<{ messageKey: string; name: string } | null>(null);

  const [enrollGuest, { loading }] = useRoleMutation<EnrollGuestForCourse, EnrollGuestForCourseVariables>(
    ENROLL_GUEST_FOR_COURSE,
    { refetchQueries: ['ManagedCourseApplications', 'ManagedCourse'] }
  );

  const setField = (field: keyof GuestValues) => (event: React.ChangeEvent<HTMLInputElement>) => {
    setValues((current) => ({ ...current, [field]: event.target.value }));
    // The previous reason may no longer apply to the corrected input.
    setErrorKey(null);
  };

  // One more person, possibly beyond the free places. Whether the address is
  // already enrolled is only known after submitting, so the warning assumes not.
  const overbooking = freePlaces != null && freePlaces < 1;

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setErrorKey(null);
    setResult(null);

    const firstName = values.firstName.trim();
    const lastName = values.lastName.trim();
    const email = values.email.trim();
    if (!firstName || !lastName) {
      setErrorKey('name_required');
      return;
    }
    if (!email) {
      setErrorKey('email_required');
      return;
    }

    try {
      const response = await enrollGuest({
        variables: {
          courseId,
          firstName,
          lastName,
          email,
          organizationName: values.organizationName.trim() || null,
        },
      });
      const answer = response.data?.enrollGuestForCourse;
      if (!answer?.success) {
        setErrorKey((answer?.messageKey ?? 'ENROLL_GUEST_FAILED').toLowerCase());
        return;
      }
      setResult({ messageKey: guestResultKey(answer.messageKey), name: fullName({ firstName, lastName }) });
      setValues(EMPTY);
      onEnrolled(answer);
    } catch {
      setErrorKey('enroll_guest_failed');
    }
  };

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      <p className="text-sm text-label-secondary">{t('intro')}</p>

      {result && (
        <p className="text-sm text-label-primary" role="status">
          {t(`result.${result.messageKey}`, { name: result.name })}
        </p>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <TextField
          id={`enroll-guest-first-name-${courseId}`}
          label={t('first_name')}
          value={values.firstName}
          onChange={setField('firstName')}
          disabled={loading}
          required
          fullWidth
        />
        <TextField
          id={`enroll-guest-last-name-${courseId}`}
          label={t('last_name')}
          value={values.lastName}
          onChange={setField('lastName')}
          disabled={loading}
          required
          fullWidth
        />
      </div>
      <TextField
        id={`enroll-guest-email-${courseId}`}
        type="email"
        label={t('email')}
        value={values.email}
        onChange={setField('email')}
        disabled={loading}
        required
        fullWidth
      />
      <TextField
        id={`enroll-guest-organization-${courseId}`}
        label={t('organization')}
        value={values.organizationName}
        onChange={setField('organizationName')}
        disabled={loading}
        fullWidth
      />

      {overbooking && maxParticipants != null && (
        <p className="flex items-start gap-2 text-sm text-warning" role="alert">
          <MdWarningAmber className="mt-0.5 flex-shrink-0" aria-hidden="true" />
          {tCourse('bulk_actions.overbook_warning', { count: 1, taken: takenPlaces + 1, max: maxParticipants })}
        </p>
      )}

      <p className="text-sm text-label-secondary">{t('email_notice')}</p>

      {errorKey && (
        <div className="text-error" role="alert">
          {t(`errors.${errorKey}`)}
        </div>
      )}

      <div className="flex justify-center my-8">
        <Button filled type="submit" disabled={loading}>
          {t('submit')}
        </Button>
      </div>
    </form>
  );
};

export default EnrollGuestForm;
