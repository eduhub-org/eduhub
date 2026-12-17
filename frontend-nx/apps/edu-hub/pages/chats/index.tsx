import Head from 'next/head';
import dynamic from 'next/dynamic';
import { FC } from 'react';
import { useTranslations } from 'next-intl';
import { Page } from '../../components/layout/Page';
import { useIsLoggedIn } from '../../hooks/authentication';
import { useCourseChatsAvailable } from '../../hooks/courseChatsAvailable';

// Runs the Matrix client, which only works in the browser.
const ChatsContent = dynamic(() => import('../../components/pages/ChatsContent'), { ssr: false });

const ChatsPage: FC = () => {
  const t = useTranslations('chatsPage');
  const isLoggedIn = useIsLoggedIn();
  const available = useCourseChatsAvailable();

  let content = <ChatsContent />;
  if (!isLoggedIn) content = <p className="pt-32 text-center text-lg">{t('not_authenticated')}</p>;
  else if (!available) content = <p className="pt-32 text-center text-label-secondary">{t('unavailable')}</p>;

  return (
    <>
      <Head>
        <title>{`${t('title')} | EduHub | opencampus.sh`}</title>
        <link rel="icon" href="/favicon.png" />
      </Head>
      <Page>{content}</Page>
    </>
  );
};

export default ChatsPage;
