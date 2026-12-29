import Head from 'next/head';
import { useRouter } from 'next/router';
import { useTranslations } from 'next-intl';

import { Page } from '../../../components/layout/Page';
import { TicketPurchase } from '../../../components/pages/CourseContent/TicketPurchase';

/**
 * The buying page on its own (ADR 0015): what the course page shows as a dialog, at an address a
 * visitor returns to after logging in and that other sites can link to (`?return=` their page).
 */
export default function TicketPage() {
  const router = useRouter();
  const t = useTranslations('course.TicketPurchase');
  const courseId = Number.parseInt(String(router.query.courseId ?? ''), 10);
  const returnUrl = typeof router.query.return === 'string' ? router.query.return : null;

  return (
    <Page>
      <Head>
        <title>{t('title')}</title>
      </Head>
      <div className="mx-auto mt-24 min-h-[77vh] max-w-5xl px-4 pb-10 pt-10">
        {router.isReady && Number.isInteger(courseId) && (
          <TicketPurchase courseId={courseId} returnUrl={returnUrl} showCourseTitle />
        )}
      </div>
    </Page>
  );
}
