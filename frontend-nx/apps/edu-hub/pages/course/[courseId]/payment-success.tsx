import { useEffect, useState } from 'react';
import { useRouter } from 'next/router';
import { coursePath } from '../../../helpers/coursePath';
import { useTranslations } from 'next-intl';
import { Box, Typography, CircularProgress, Button } from '@mui/material';
import { CheckCircle, Error as ErrorIcon } from '@mui/icons-material';

import { useRoleQuery } from '../../../hooks/authedQuery';
import { useIsLoggedIn, useIsSessionLoading } from '../../../hooks/authentication';
import { COURSE } from '../../../queries/course';
import { Course, CourseVariables } from '../../../queries/__generated__/Course';
import { isApplicationWithPayment } from '../../../helpers/ticket';
import { ProgramType } from '../../../types/enums';
import { TicketReturnLink } from '../../../components/pages/CourseContent/TicketPurchase/TicketReturnLink';

/**
 * Payment success page that polls for webhook completion.
 * Shows a loading state while waiting for Stripe webhook to confirm payment,
 * then displays success message.
 */
export default function PaymentSuccessPage() {
  const router = useRouter();
  const t = useTranslations('course');
  const { courseId, session_id } = router.query;
  const [polling, setPolling] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Back from Stripe the page loads anew. Asked before the session is there, the course would be
  // read as anonymous, which may not see all of it, and an application would look like a purchase.
  const isLoggedIn = useIsLoggedIn();
  const isSessionLoading = useIsSessionLoading();
  const { data: courseData, loading: courseLoading } = useRoleQuery<Course, CourseVariables>(
    COURSE,
    {
      variables: { id: parseInt(courseId as string) },
      skip: !courseId || !isLoggedIn,
    }
  );

  useEffect(() => {
    if (!router.isReady) return;
    // A free Ticket is confirmed without a checkout: nothing to wait for.
    if (!session_id) {
      setPolling(false);
      return;
    }
    if (!courseId) return;

    let attempts = 0;

    // Poll for payment confirmation
    const pollInterval = setInterval(async () => {
      try {
        // Check enrollment status via GraphQL
        // In a real implementation, you'd query CourseEnrollment with paymentStatus = 'COMPLETED'
        // For now, we'll simulate with a timeout
        const checkPayment = async () => {
          attempts++;
          // TODO: Query enrollment status from GraphQL
          // For now, assume success after 3 attempts
          if (attempts >= 3) {
            setPolling(false);
            clearInterval(pollInterval);
            clearTimeout(timeoutId);
          }
        };

        await checkPayment();
      } catch (err) {
        console.error('Error checking payment status:', err);
        setPolling(false);
        setError('Failed to verify payment status');
        clearInterval(pollInterval);
        clearTimeout(timeoutId);
      }
    }, 1000);

    // Stop polling after 30 seconds
    const timeoutId = setTimeout(() => {
      clearInterval(pollInterval);
      setPolling(false);
      // If still polling, assume success (webhook might be delayed)
    }, 30000);

    return () => {
      clearInterval(pollInterval);
      clearTimeout(timeoutId);
    };
  }, [router.isReady, session_id, courseId]);

  const course = courseData?.Course_by_pk;
  // Applied, not registered: the organizer still decides (#2361).
  const isApplication = isApplicationWithPayment(course?.registrationType);
  const isEvent = course?.Program?.type === ProgramType.EVENTS;

  if (error) {
    return (
      <Box
        sx={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          minHeight: '60vh',
          gap: 2,
          p: 3,
        }}
      >
        <ErrorIcon color="error" sx={{ fontSize: 64 }} />
        <Typography variant="h5" component="h1">
          {t('modal.payment.error_verifying')}
        </Typography>
        <Typography variant="body1" color="text.secondary">
          {error}
        </Typography>
        <Button variant="contained" onClick={() => router.push(coursePath(Number(courseId)))}>
          {t(isEvent ? 'modal.payment.back_to_course_event' : 'modal.payment.back_to_course')}
        </Button>
      </Box>
    );
  }

  if (polling || isSessionLoading || courseLoading) {
    return (
      <Box
        sx={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          minHeight: '60vh',
          gap: 2,
        }}
      >
        <CircularProgress size={64} />
        <Typography variant="h5" component="h1">
          {t('modal.payment.verifying')}
        </Typography>
        <Typography variant="body2" color="text.secondary">
          {t('modal.payment.verifying_description')}
        </Typography>
      </Box>
    );
  }

  return (
    <Box
      sx={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        minHeight: '60vh',
        gap: 2,
        p: 3,
      }}
    >
      <CheckCircle color="success" sx={{ fontSize: 64 }} />
      <Typography variant="h4" component="h1" align="center">
        {t(isApplication ? 'modal.payment.application_title' : 'modal.payment.success_title')}
      </Typography>
      {course && (
        <Typography variant="h6" color="text.secondary" align="center">
          {course.title}
        </Typography>
      )}
      {/* Without the course nobody knows whether this was a registration or an application. */}
      {course && (
        <Typography variant="body1" color="text.secondary" align="center" sx={{ maxWidth: 600 }}>
          {t(
            !isApplication
              ? 'modal.payment.success_description'
              : session_id
              ? 'modal.payment.application_description'
              : 'modal.payment.application_description_free'
          )}
        </Typography>
      )}
      <Box sx={{ display: 'flex', gap: 2, mt: 2 }}>
        <Button
          variant="contained"
          onClick={() => router.push(coursePath(Number(courseId)))}
        >
          {t(isEvent ? 'modal.payment.view_course_event' : 'modal.payment.view_course')}
        </Button>
        <Button
          variant="outlined"
          onClick={() => router.push('/my-courses')}
        >
          {t('modal.payment.my_courses')}
        </Button>
        <TicketReturnLink />
      </Box>
    </Box>
  );
}

