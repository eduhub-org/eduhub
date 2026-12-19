import { FC, useCallback, useEffect, useRef, useState } from 'react';
import { useLocale } from 'next-intl';

import { useRoleMutation } from '../../../../hooks/authedMutation';
import { useRoleQuery } from '../../../../hooks/authedQuery';
import { useProgramTypeTranslations } from '../../../../hooks/useProgramTypeTranslations';
import { centsToEuroInput, DEFAULT_MAX_PER_ORDER, parseEuroToCents, TicketOptionRow } from '../../../../helpers/ticket';
import { PUBLISH_COURSES } from '../../../../queries/mutateCourse';
import {
  COURSE_TICKET,
  DELETE_TICKET_OPTION,
  INSERT_TICKET_OPTION,
  INSERT_TICKET_WITH_OPTION,
  REORDER_TICKET_OPTIONS,
  UPDATE_TICKET_MAX_PER_ORDER,
  UPDATE_TICKET_OPTION,
} from '../../../../queries/ticket';
import { CourseTicket, CourseTicketVariables } from '../../../../queries/__generated__/CourseTicket';
import { DeleteTicketOption, DeleteTicketOptionVariables } from '../../../../queries/__generated__/DeleteTicketOption';
import { InsertTicketOption, InsertTicketOptionVariables } from '../../../../queries/__generated__/InsertTicketOption';
import {
  InsertTicketWithOption,
  InsertTicketWithOptionVariables,
} from '../../../../queries/__generated__/InsertTicketWithOption';
import {
  ReorderTicketOptions,
  ReorderTicketOptionsVariables,
} from '../../../../queries/__generated__/ReorderTicketOptions';
import { UpdateTicketOption, UpdateTicketOptionVariables } from '../../../../queries/__generated__/UpdateTicketOption';
import {
  UpdateTicketMaxPerOrder,
  UpdateTicketMaxPerOrderVariables,
} from '../../../../queries/__generated__/UpdateTicketMaxPerOrder';
import { PublishCourses, PublishCoursesVariables } from '../../../../queries/__generated__/PublishCourses';
import { TicketOptionKind_enum } from '../../../../__generated__/globalTypes';
import { ErrorMessageDialog } from '../../../common/dialogs/ErrorMessageDialog';
import Loading from '../../../common/Loading';
import { TicketSetup, TierDraft, validMaxPerOrder } from './TicketSetup';

interface Props {
  courseId: number;
  programType: string;
  published: boolean;
  /** Admins and org admins publish courses; instructors may not. */
  canPublish: boolean;
  /** Reloads the course after it was published. */
  onPublished: () => void;
}

const toDraft = (row: TicketOptionRow, locale: string): TierDraft => ({
  ...row,
  priceText: centsToEuroInput(row.price, locale),
  priceInvalid: false,
});

/**
 * The course's Ticket tab: loads the Ticket, keeps the tiers being edited, and saves each tier when
 * a field is left (names and prices) or at once (everything else). Nothing waits for a save to show:
 * the checklist and preview follow every keystroke.
 */
export const TicketTab: FC<Props> = ({ courseId, programType, published, canPublish, onPublished }) => {
  const t = useProgramTypeTranslations('manageCourse.ticket', programType);
  const locale = useLocale();

  const { data, loading, error } = useRoleQuery<CourseTicket, CourseTicketVariables>(COURSE_TICKET, {
    variables: { courseId },
    fetchPolicy: 'network-only',
  });
  const [insertTicket] = useRoleMutation<InsertTicketWithOption, InsertTicketWithOptionVariables>(
    INSERT_TICKET_WITH_OPTION
  );
  const [insertOption] = useRoleMutation<InsertTicketOption, InsertTicketOptionVariables>(INSERT_TICKET_OPTION);
  const [updateOption] = useRoleMutation<UpdateTicketOption, UpdateTicketOptionVariables>(UPDATE_TICKET_OPTION);
  const [deleteOption] = useRoleMutation<DeleteTicketOption, DeleteTicketOptionVariables>(DELETE_TICKET_OPTION);
  const [reorderOptions] = useRoleMutation<ReorderTicketOptions, ReorderTicketOptionsVariables>(
    REORDER_TICKET_OPTIONS
  );
  const [publishCourses] = useRoleMutation<PublishCourses, PublishCoursesVariables>(PUBLISH_COURSES);
  const [updateMaxPerOrder] = useRoleMutation<UpdateTicketMaxPerOrder, UpdateTicketMaxPerOrderVariables>(
    UPDATE_TICKET_MAX_PER_ORDER
  );
  // The most Tickets per Order the server holds (#2337), to save only a change.
  const savedMaxPerOrder = useRef(DEFAULT_MAX_PER_ORDER);

  const [ticketId, setTicketId] = useState<number | null>(null);
  const [maxPerOrder, setMaxPerOrder] = useState(DEFAULT_MAX_PER_ORDER);
  // Tiers as edited here; filled once from the server, then kept in step with each save.
  const [tiers, setTiers] = useState<TierDraft[] | null>(null);
  // Add-ons are edited from #2335 on; kept so the checklist sees the whole Ticket.
  const [otherOptions, setOtherOptions] = useState<TicketOptionRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  // The last state of each tier the server holds, to save only what changed.
  const saved = useRef(new Map<number, TierDraft>());

  useEffect(() => {
    if (!data || tiers !== null) return;
    const ticket = data.Ticket[0];
    setTicketId(ticket?.id ?? null);
    setMaxPerOrder(ticket?.maxPerOrder ?? DEFAULT_MAX_PER_ORDER);
    savedMaxPerOrder.current = ticket?.maxPerOrder ?? DEFAULT_MAX_PER_ORDER;
    const options = ticket?.TicketOptions ?? [];
    const drafts = options.filter((o) => o.kind === TicketOptionKind_enum.TIER).map((o) => toDraft(o, locale));
    drafts.forEach((draft) => saved.current.set(draft.id, draft));
    setTiers(drafts);
    setOtherOptions(options.filter((o) => o.kind !== TicketOptionKind_enum.TIER));
  }, [data, tiers, locale]);

  const fail = useCallback(
    (e: unknown) => {
      console.error('Ticket save failed', e);
      setErrorMessage(t('save_failed'));
    },
    [t]
  );

  const patch = (id: number, change: Partial<TierDraft>) =>
    setTiers((current) => current?.map((tier) => (tier.id === id ? { ...tier, ...change } : tier)) ?? current);

  // Saves still running; publishing waits for them, so it never approves what was not stored.
  const pendingSaves = useRef(new Set<Promise<boolean>>());

  const save = (tier: TierDraft) => {
    const pending = saveNow(tier);
    pendingSaves.current.add(pending);
    pending.finally(() => pendingSaves.current.delete(pending));
    return pending;
  };

  /** Resolves to whether the tier is stored as shown. */
  const saveNow = async (tier: TierDraft): Promise<boolean> => {
    const before = saved.current.get(tier.id);
    const changes = { name: tier.name, price: tier.price, freeConfirmed: tier.freeConfirmed };
    const unchanged =
      before?.name === changes.name && before.price === changes.price && before.freeConfirmed === changes.freeConfirmed;
    if (unchanged) return true;
    try {
      await updateOption({ variables: { id: tier.id, changes } });
      saved.current.set(tier.id, tier);
      return true;
    } catch (e) {
      fail(e);
      return false;
    }
  };

  const handleNameChange = (id: number, name: string) => patch(id, { name });

  const handlePriceChange = (id: number, text: string) => {
    const cents = parseEuroToCents(text);
    const tier = tiers?.find((x) => x.id === id);
    if (cents === null || !tier) return patch(id, { priceText: text, priceInvalid: true });
    // A new price needs a new confirmation that a tier is free on purpose.
    patch(id, {
      priceText: text,
      priceInvalid: false,
      price: cents,
      freeConfirmed: cents === tier.price ? tier.freeConfirmed : false,
    });
  };

  const handleCommit = (id: number) => {
    const tier = tiers?.find((x) => x.id === id);
    if (tier) save(tier);
  };

  const handleFreeConfirmedChange = (id: number, freeConfirmed: boolean) => {
    const tier = tiers?.find((x) => x.id === id);
    if (!tier) return;
    patch(id, { freeConfirmed });
    save({ ...tier, freeConfirmed });
  };

  const handleAdd = async () => {
    if (!tiers || busy) return;
    setBusy(true);
    const option = {
      kind: TicketOptionKind_enum.TIER,
      sortOrder: tiers.reduce((max, tier) => Math.max(max, tier.sortOrder + 1), 0),
    };
    try {
      let row: TicketOptionRow | undefined;
      if (ticketId === null) {
        const result = await insertTicket({ variables: { courseId, option } });
        const ticket = result.data?.insert_Ticket_one;
        if (ticket) setTicketId(ticket.id);
        row = ticket?.TicketOptions[0];
      } else {
        const result = await insertOption({ variables: { option: { ...option, ticketId } } });
        row = result.data?.insert_TicketOption_one ?? undefined;
      }
      if (row) {
        const draft = toDraft(row, locale);
        saved.current.set(draft.id, draft);
        setTiers((current) => [...(current ?? []), draft]);
      }
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };

  const handleRemove = async (id: number) => {
    if (busy) return;
    setBusy(true);
    try {
      await deleteOption({ variables: { id } });
      saved.current.delete(id);
      setTiers((current) => current?.filter((tier) => tier.id !== id) ?? current);
    } catch (e) {
      // A ticket type someone has bought (or started to buy) stays: the database refuses.
      if (String((e as Error)?.message ?? '').includes('CourseEnrollment_ticketOptionId_fkey')) {
        console.error('Ticket save failed', e);
        setErrorMessage(t('delete_tier_bought'));
      } else {
        fail(e);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleMove = async (id: number, direction: -1 | 1) => {
    if (!tiers || busy) return;
    const from = tiers.findIndex((tier) => tier.id === id);
    const to = from + direction;
    if (from < 0 || to < 0 || to >= tiers.length) return;
    const reordered = [...tiers];
    [reordered[from], reordered[to]] = [reordered[to], reordered[from]];
    const renumbered = reordered.map((tier, sortOrder) => ({ ...tier, sortOrder }));
    setTiers(renumbered);
    setBusy(true);
    try {
      await reorderOptions({
        variables: {
          updates: renumbered.map((tier) => ({ where: { id: { _eq: tier.id } }, _set: { sortOrder: tier.sortOrder } })),
        },
      });
    } catch (e) {
      setTiers(tiers);
      fail(e);
    } finally {
      setBusy(false);
    }
  };

  const handlePublish = async () => {
    setPublishing(true);
    try {
      // Clicking Publish leaves a field, which starts its save: wait for every save first.
      const results = await Promise.all(pendingSaves.current);
      if (results.includes(false)) return;
      await publishCourses({ variables: { ids: [courseId] } });
      onPublished();
    } catch (e) {
      const message = e instanceof Error ? e.message : '';
      console.error('Publishing failed', e);
      setErrorMessage(t(message.includes('published_course_requires_instructor') ? 'publish_needs_instructor' : 'publish_failed'));
    } finally {
      setPublishing(false);
    }
  };

  const commitMaxPerOrder = async () => {
    if (ticketId === null || !validMaxPerOrder(maxPerOrder) || maxPerOrder === savedMaxPerOrder.current) return;
    try {
      await updateMaxPerOrder({ variables: { id: ticketId, maxPerOrder } });
      savedMaxPerOrder.current = maxPerOrder;
    } catch (e) {
      fail(e);
    }
  };

  if (error) return <p className="text-error">{t('load_failed')}</p>;
  if (loading || tiers === null) return <Loading />;

  return (
    <>
      <TicketSetup
        tiers={tiers}
        otherOptions={otherOptions}
        maxPerOrder={maxPerOrder}
        programType={programType}
        published={published}
        canPublish={canPublish}
        publishing={publishing}
        onNameChange={handleNameChange}
        onPriceChange={handlePriceChange}
        onCommit={handleCommit}
        onFreeConfirmedChange={handleFreeConfirmedChange}
        onAdd={handleAdd}
        onRemove={handleRemove}
        onMove={handleMove}
        onPublish={handlePublish}
        onMaxPerOrderChange={ticketId !== null ? setMaxPerOrder : undefined}
        onMaxPerOrderCommit={commitMaxPerOrder}
      />
      {errorMessage && <ErrorMessageDialog errorMessage={errorMessage} open onClose={() => setErrorMessage(null)} />}
    </>
  );
};
