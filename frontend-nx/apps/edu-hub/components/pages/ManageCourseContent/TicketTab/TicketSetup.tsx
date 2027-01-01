import { FC, useState } from 'react';
import { useTranslations } from 'next-intl';
import { isPaid, publishProblems, rightOfWithdrawalOf } from '@opencampus/ticket-rules';

import AddButton from '../../../common/AddButton';
import { QuestionConfirmationDialog } from '../../../common/dialogs/QuestionConfirmationDialog';
import { isEventProgram, toRulesTicket } from '../../../../helpers/ticket';
import { OptionRow } from './OptionRow';
import { OrderOptions } from './OrderOptions';
import { QuestionEditor } from './QuestionEditor';
import { TicketPreview } from './TicketPreview';
import { Checklist, PublishArea, TemplateNote } from './TicketStatus';
import { OptionDraft, OptionKind, TicketSetupProps } from './types';
import { WebsiteButton } from './WebsiteButton';
import { WithdrawalSetting } from './WithdrawalSetting';

/**
 * The Ticket tab's layout A (ADR 0015): the tier and add-on editor on the left; beside it, staying
 * in view, the checklist, the publish button and a live preview of what buyers choose from. Every
 * edit shows at once on the right; saving is the caller's job.
 */
export const TicketSetup: FC<TicketSetupProps> = (props) => {
  const t = useTranslations('manageCourse.TicketTab');
  const addons = props.addons ?? [];
  const options = [...props.tiers, ...addons];
  const ticket = toRulesTicket({
    maxPerOrder: props.maxPerOrder,
    rightOfWithdrawal: props.rightOfWithdrawal,
    TicketOptions: options,
    TicketQuestions: props.questions ?? [],
  });
  const isEvent = isEventProgram(props.programType);
  const problems = publishProblems(ticket, { isEvent });
  // A field holding no valid value is not saved, so it blocks publishing like a problem.
  const fieldInvalid = options.some((o) => o.priceInvalid || o.capacityInvalid);
  const [removing, setRemoving] = useState<OptionDraft | null>(null);
  const removingKey = removing?.kind === 'ADDON' ? 'addon' : 'tier';

  const section = (kind: OptionKind, list: OptionDraft[]) => {
    const key = kind === 'ADDON' ? 'addon' : 'tier';
    return (
      <section className="space-y-3">
        <div>
          <h2 className="text-xl font-semibold">{t(`${key}s_heading`)}</h2>
          <p className="text-sm text-label-secondary">{t(`${key}s_hint`)}</p>
        </div>
        {list.map((option, index) => (
          <OptionRow
            {...props}
            key={option.id}
            option={option}
            index={index}
            count={list.length}
            tiers={props.tiers}
            addons={addons}
            askFreeConfirmation={
              kind === 'TIER' && isPaid(ticket) && option.price === 0 && !option.priceInvalid
            }
            onRemove={() => setRemoving(option)}
          />
        ))}
        <AddButton title={t(`add_${key}`)} onClick={() => props.onAdd(kind)} />
      </section>
    );
  };

  return (
    <div className="grid gap-8 text-label-primary lg:grid-cols-[minmax(0,1fr)_24rem]">
      <div className="space-y-10">
        {section('TIER', props.tiers)}
        {section('ADDON', addons)}
        {props.questionActions && (
          <QuestionEditor questions={props.questions ?? []} options={options} {...props.questionActions} />
        )}
        {isPaid(ticket) && (
          <WithdrawalSetting value={rightOfWithdrawalOf(ticket, { isEvent })} onChange={props.onRightOfWithdrawalChange} />
        )}
        {props.onMaxPerOrderChange && (
          <OrderOptions
            maxPerOrder={props.maxPerOrder}
            onChange={props.onMaxPerOrderChange}
            onCommit={props.onMaxPerOrderCommit}
          />
        )}
        {props.courseId !== undefined && props.tiers.length > 0 && (
          <WebsiteButton
            courseId={props.courseId}
            published={props.published}
            purpose={props.selection ? 'apply' : isPaid(ticket) ? 'buy' : 'register'}
            allowedReturnOrigins={props.allowedReturnOrigins ?? []}
          />
        )}
      </div>

      <aside className="space-y-4 lg:sticky lg:top-24 lg:h-fit">
        <Checklist
          problems={problems}
          options={options}
          questions={props.questions ?? []}
          template={props.template}
        />
        {props.template ? (
          <TemplateNote programType={props.programType} />
        ) : (
          <PublishArea
            programType={props.programType}
            published={props.published}
            canPublish={props.canPublish}
            disabled={problems.length > 0 || fieldInvalid || !!props.publishing}
            onPublish={props.onPublish}
          />
        )}
        <TicketPreview ticket={ticket} selection={props.selection} rightOfWithdrawal={rightOfWithdrawalOf(ticket, { isEvent })} />
      </aside>
      <QuestionConfirmationDialog
        open={removing !== null}
        question={t(`delete_${removingKey}_question`, { name: removing?.name || t('unnamed_tier') })}
        confirmationText={t('delete_tier_confirm')}
        onClose={() => setRemoving(null)}
        onConfirm={() => {
          if (removing) props.onRemove(removing.id);
          setRemoving(null);
        }}
      />
    </div>
  );
};
