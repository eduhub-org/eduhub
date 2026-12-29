import Head from 'next/head';
import { FC } from 'react';
import { useTranslations } from 'next-intl';

import { Page } from '../../components/layout/Page';
import WithdrawalContent from '../../components/pages/WithdrawalContent';

/** The withdrawal function (Widerruf, § 356a BGB), linked in the footer of every page. */
const Withdrawal: FC = () => {
  const t = useTranslations('contractWithdrawal');
  return (
    <div className="max-w-screen-xl mx-auto mt-14">
      <Head>
        <title>{`${t('title')} | EduHub | opencampus.sh`}</title>
        <link rel="icon" href="/favicon.png" />
      </Head>
      <Page className="text-white">
        <div className="min-h-[60vh] pt-24">
          <WithdrawalContent />
        </div>
      </Page>
    </div>
  );
};

export default Withdrawal;
