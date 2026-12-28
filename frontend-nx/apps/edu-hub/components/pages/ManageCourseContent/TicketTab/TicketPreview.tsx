import { FC, useState } from 'react';
import { useTranslations } from 'next-intl';
import { tidy, type Ticket } from '@opencampus/ticket-rules';

import { TicketPurchaseForm } from '../../CourseContent/TicketPurchase/TicketPurchaseForm';

/**
 * The buying page as buyers will see it, live (ADR 0015). A tier and add-ons can be picked to see
 * the summary; continuing is not possible here.
 */
export const TicketPreview: FC<{ ticket: Ticket; selection?: boolean; rightOfWithdrawal: boolean | null }> = ({
  ticket,
  selection,
  rightOfWithdrawal,
}) => {
  const t = useTranslations('manageCourse.TicketTab');
  const [tierId, setTierId] = useState<string | null>(null);
  const [addonIds, setAddonIds] = useState<string[]>([]);
  const [answers, setAnswers] = useState<Record<string, unknown>>({});
  // What still fits the Ticket as edited: an option may have been hidden or deleted meanwhile.
  const choice = tidy(ticket, { tierId, addonIds, answers, name: '', email: '' });
  return (
    <div>
      <p className="mb-2 text-xs uppercase tracking-wide text-label-secondary">{t('preview_heading')}</p>
      <div className="rounded-lg border border-dashed border-border-primary p-3" data-testid="ticket-preview">
        {ticket.tiers.some((tier) => !tier.hidden) ? (
          <TicketPurchaseForm
            ticket={ticket}
            tierId={choice.tierId}
            onTierChange={setTierId}
            addonIds={choice.addonIds}
            onAddonsChange={setAddonIds}
            answers={answers}
            onAnswerChange={(id, answer) => setAnswers((current) => ({ ...current, [id]: answer }))}
            selection={selection}
            rightOfWithdrawal={rightOfWithdrawal}
            account="preview"
            termsAccepted={false}
            layout="stacked"
          />
        ) : (
          <p className="text-sm text-label-secondary">{t('preview_empty')}</p>
        )}
      </div>
    </div>
  );
};
