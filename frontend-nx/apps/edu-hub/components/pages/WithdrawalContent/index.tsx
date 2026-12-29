import { FC, useState } from 'react';
import { signIn } from 'next-auth/react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';

import { useDisplayDate } from '../../../helpers/dateTimeHelpers';
import { useRoleMutation } from '../../../hooks/authedMutation';
import { useIsLoggedIn } from '../../../hooks/authentication';
import { useUser } from '../../../hooks/user';
import { REVOKE_ORDER } from '../../../queries/ticket';
import { RevokeOrder, RevokeOrderVariables } from '../../../queries/__generated__/RevokeOrder';
import { Button } from '../../common/Button';
import { QuestionConfirmationDialog } from '../../common/dialogs/QuestionConfirmationDialog';
import Loading from '../../common/Loading';
import { useOwnWithdrawalOrders, WithdrawalOrder } from './useOwnWithdrawalOrders';

const CONTACT_EMAIL = 'edu@opencampus.sh';

/**
 * The withdrawal function of § 356a BGB (#2358): a buyer picks an Order ("Vertrag widerrufen"), sees
 * who withdraws from what and where the receipt goes, and confirms ("Widerruf bestätigen"). The two
 * labels are the law's. Anyone who has nothing listed here can still withdraw by email.
 */
const WithdrawalContent: FC = () => {
  const t = useTranslations('contractWithdrawal');
  const isLoggedIn = useIsLoggedIn();
  return (
    <div className="mx-6 max-w-2xl text-label-primary xl:mx-0">
      <h1 className="mb-4 text-3xl font-bold">{t('title')}</h1>
      <p className="mb-8">
        {t.rich('intro', {
          terms: (chunks) => (
            <Link href="/terms#withdrawal" className="underline">
              {chunks}
            </Link>
          ),
        })}
      </p>
      {isLoggedIn ? <OwnOrders /> : <LoginFirst />}
      <p className="mt-8 text-sm text-label-secondary">
        {t.rich('by_email', {
          email: () => (
            <a href={`mailto:${CONTACT_EMAIL}`} className="underline">
              {CONTACT_EMAIL}
            </a>
          ),
        })}
      </p>
    </div>
  );
};

const LoginFirst: FC = () => {
  const t = useTranslations('contractWithdrawal');
  return (
    <>
      <p className="mb-4">{t('login_hint')}</p>
      <Button filled onClick={() => signIn('keycloak', { callbackUrl: window.location.href })}>
        {t('login')}
      </Button>
    </>
  );
};

const OwnOrders: FC = () => {
  const t = useTranslations('contractWithdrawal');
  const locale = useLocale();
  const displayDate = useDisplayDate();
  const user = useUser();
  const { revocable, revoked, loading, error, refetch } = useOwnWithdrawalOrders();
  const [revokeOrder, { loading: sending }] = useRoleMutation<RevokeOrder, RevokeOrderVariables>(REVOKE_ORDER);
  const [chosen, setChosen] = useState<WithdrawalOrder | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  if (error) return <p role="alert">{t('load_failed')}</p>;
  if (loading || !user) return <Loading />;

  const describe = (order: WithdrawalOrder) =>
    t('order', { title: order.Course?.title ?? t('unnamed_course'), number: String(order.id), date: displayDate(order.created_at) });

  const confirm = async () => {
    if (!chosen) return;
    setProblem(null);
    try {
      const { data } = await revokeOrder({ variables: { orderId: chosen.id } });
      const result = data?.revokeOrder;
      if (!result?.success) setProblem(t(result?.messageKey === 'NOT_REVOCABLE' ? 'not_revocable' : 'failed'));
    } catch {
      setProblem(t('failed'));
    }
    setChosen(null);
    // Shows it as received, or what has changed since.
    refetch().catch(() => undefined);
  };

  return (
    <>
      {problem && (
        <p role="alert" className="mb-4 rounded-lg border border-error p-3">
          {problem}
        </p>
      )}
      {revoked.map((order) => (
        <p key={order.id} role="status" className="mb-4 rounded-lg border border-border-primary p-4">
          <strong className="block">{describe(order)}</strong>
          {t('received', {
            date: new Date(order.revokedAt ?? '').toLocaleString(locale === 'de' ? 'de-DE' : 'en-GB', {
              dateStyle: 'long',
              timeStyle: 'short',
              timeZone: 'Europe/Berlin',
            }),
          })}
        </p>
      ))}
      {revocable.map((order) => (
        <div key={order.id} className="mb-4 rounded-lg border border-border-primary p-4">
          <p className="mb-3 font-semibold">{describe(order)}</p>
          <Button filled onClick={() => setChosen(order)}>
            {t('withdraw')}
          </Button>
        </div>
      ))}
      {revocable.length === 0 && <p>{t('none')}</p>}

      <QuestionConfirmationDialog
        open={chosen !== null}
        title={t('withdraw')}
        question={t('statement')}
        confirmationText={t('confirm')}
        confirmDisabled={sending}
        onClose={() => setChosen(null)}
        onConfirm={confirm}
      >
        {chosen && (
          <>
            <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
              <dt className="font-semibold">{t('contract')}</dt>
              <dd>{describe(chosen)}</dd>
              <dt className="font-semibold">{t('name')}</dt>
              <dd>{[user.firstName, user.lastName].filter(Boolean).join(' ')}</dd>
              <dt className="font-semibold">{t('receipt_to')}</dt>
              <dd className="break-all">{user.email}</dd>
            </dl>
            <p className="mt-4">{t('consequences')}</p>
          </>
        )}
      </QuestionConfirmationDialog>
    </>
  );
};

export default WithdrawalContent;
