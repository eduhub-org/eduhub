import { FC } from 'react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { lineItems, orderTotal, type Order, type Ticket } from '@opencampus/ticket-rules';

import { Button } from '../../../common/Button';
import { formatCents } from '../../../../helpers/ticket';
import type { TicketPurchaseFormProps } from './TicketPurchaseForm';

interface OrderSummaryProps
  extends Pick<
    TicketPurchaseFormProps,
    | 'account'
    | 'termsAccepted'
    | 'onTermsChange'
    | 'rightOfWithdrawal'
    | 'asksEarlyStart'
    | 'earlyStartAccepted'
    | 'onEarlyStartChange'
    | 'onContinue'
    | 'errorKey'
    | 'errorPersonIndex'
  > {
  ticket: Ticket;
  order: Order;
  selection: boolean;
  /** Everyone chose a tier and nothing costs money. */
  isFree: boolean;
  /** Names each person's Ticket, when the Order is for more than the buyer. */
  personLabel?: (index: number) => string;
  /** What is still to do before continuing, as sentences. */
  missing: string[];
  canContinue: boolean;
}

/** The order summary beside the choices: what is billed, the terms, what is missing, and Continue. */
export const OrderSummary: FC<OrderSummaryProps> = ({
  ticket,
  order,
  selection,
  isFree,
  personLabel,
  missing,
  canContinue,
  account,
  termsAccepted,
  onTermsChange,
  rightOfWithdrawal = null,
  asksEarlyStart = false,
  earlyStartAccepted = false,
  onEarlyStartChange,
  onContinue,
  errorKey,
  errorPersonIndex = null,
}) => {
  const t = useTranslations('course.TicketPurchase');
  const tCourse = useTranslations('course');
  const locale = useLocale();
  // What is billed: add-ons that no longer fit are dropped (the caller hears of it on the next change).
  const items = lineItems(ticket, order, 0);
  const price = (cents: number) => (cents === 0 ? t('free') : formatCents(cents, locale));
  return (
    <>
      <h3 className="mb-3 font-semibold">{t('summary_heading')}</h3>
      {items.length > 0 ? (
        items.map((item, i) => (
          <p key={i} className={`flex justify-between gap-3 text-sm ${item.kind === 'addon' ? 'mt-1' : ''}`}>
            <span>
              {personLabel && item.kind === 'tier' && (
                <span className="text-label-secondary">{personLabel(item.personIndex)}: </span>
              )}
              {item.kind === 'addon' ? `+ ${item.name}` : item.name}
            </span>
            <span>{price(item.price)}</span>
          </p>
        ))
      ) : (
        <p className="text-sm text-label-secondary">{t('nothing_chosen')}</p>
      )}
      <p className="mt-3 flex justify-between border-t border-border-primary pt-3 text-lg font-bold">
        <span>{t('total')}</span>
        <span>{formatCents(orderTotal(ticket, order), locale)}</span>
      </p>

      {selection && !isFree && (
        <p className="mt-3 rounded-lg border border-border-primary p-3 text-sm">{t('refund_promise')}</p>
      )}

      {rightOfWithdrawal !== null && !isFree && (
        <p className="mt-3 text-sm">
          {t.rich(rightOfWithdrawal ? 'withdrawal_applies' : 'withdrawal_none', {
            terms: (chunks) => (
              <Link href="/terms#withdrawal" target="_blank" rel="noopener noreferrer" className="underline">
                {chunks}
              </Link>
            ),
          })}
        </p>
      )}

      {account !== 'loggedOut' && asksEarlyStart && (
        <label className="mt-4 flex cursor-pointer items-start gap-2 text-sm">
          <input
            type="checkbox"
            checked={earlyStartAccepted}
            disabled={!onEarlyStartChange}
            onChange={(e) => onEarlyStartChange?.(e.target.checked)}
            className="mt-1 h-4 w-4 flex-shrink-0"
          />
          <span>{t('accept_early_start')}</span>
        </label>
      )}

      {account !== 'loggedOut' && (
        <label className="mt-4 flex cursor-pointer items-start gap-2 text-sm">
          <input
            type="checkbox"
            checked={termsAccepted}
            disabled={!onTermsChange}
            onChange={(e) => onTermsChange?.(e.target.checked)}
            className="mt-1 h-4 w-4 flex-shrink-0"
          />
          <span>
            {tCourse.rich('modal.accept_terms', {
              terms: (chunks) => (
                <Link href="/terms" target="_blank" rel="noopener noreferrer" className="underline">
                  {chunks}
                </Link>
              ),
              privacy: (chunks) => (
                <Link href="/privacy" target="_blank" rel="noopener noreferrer" className="underline">
                  {chunks}
                </Link>
              ),
            })}
          </span>
        </label>
      )}

      {missing.length > 0 && account !== 'loggedOut' && (
        <div className="mt-3 text-xs text-label-secondary">
          <p>{t('missing_heading')}</p>
          <ul className="list-disc pl-4">
            {missing.map((text) => (
              <li key={text}>{text}</li>
            ))}
          </ul>
        </div>
      )}

      {errorKey && (
        <p role="alert" className="mt-3 text-sm text-error">
          {personLabel && errorPersonIndex !== null && `${personLabel(errorPersonIndex)}: `}
          {t.has(`errors.${errorKey}`) ? t(`errors.${errorKey}`) : t('errors.default')}
        </p>
      )}

      <Button
        filled
        type="button"
        disabled={!canContinue}
        onClick={onContinue}
        className="mt-4 w-full font-semibold disabled:cursor-not-allowed"
      >
        {account === 'loggedOut'
          ? t('login_to_continue')
          : isFree
          ? t(selection ? 'apply_free' : 'register_free')
          : t(selection ? 'apply_and_pay' : 'order_with_payment')}
      </Button>
      <p className="mt-2 text-xs text-label-secondary">
        {account === 'preview'
          ? t('preview_note')
          : account === 'loggedOut'
          ? t('login_hint')
          : !isFree
          ? t('payment_hint')
          : null}
      </p>
    </>
  );
};
