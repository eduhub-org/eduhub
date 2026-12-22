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
  INSERT_PROGRAM_TICKET_TEMPLATE_WITH_OPTION,
  INSERT_TICKET_WITH_OPTION,
  PROGRAM_TICKET_TEMPLATE,
  REORDER_TICKET_OPTIONS,
  UPDATE_TICKET_MAX_PER_ORDER,
  UPDATE_TICKET_OPTION,
} from '../../../../queries/ticket';
import { CourseTicket, CourseTicketVariables } from '../../../../queries/__generated__/CourseTicket';
import {
  ProgramTicketTemplate,
  ProgramTicketTemplateVariables,
} from '../../../../queries/__generated__/ProgramTicketTemplate';
import {
  InsertProgramTicketTemplateWithOption,
  InsertProgramTicketTemplateWithOptionVariables,
} from '../../../../queries/__generated__/InsertProgramTicketTemplateWithOption';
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
import { OptionDraft, OptionKind, TicketSetup, validMaxPerOrder } from './TicketSetup';
import { onlyWithIds, OptionSettings } from './OptionMoreOptions';
import { useTicketQuestions } from './useTicketQuestions';

/** Whose Ticket is edited: a course's, or a Program's Ticket Template (#2340). */
type Owner = { courseId: number } | { programId: number };

interface Props {
  courseId: number;
  programType: string;
  published: boolean;
  /** Admins and org admins publish courses; instructors may not. */
  canPublish: boolean;
  /** One order may hold Tickets for several people; an application is for oneself only. */
  allowOthers: boolean;
  /** Reloads the course after it was published. */
  onPublished: () => void;
}

const toDraft = (row: TicketOptionRow, locale: string): OptionDraft => ({
  ...row,
  priceText: centsToEuroInput(row.price, locale),
  priceInvalid: false,
  capacityText: row.capacity === null ? '' : String(row.capacity),
  capacityInvalid: false,
});

/** What a draft stores: the columns organizers edit. */
const editable = (o: OptionDraft) => ({
  name: o.name,
  price: o.price,
  freeConfirmed: o.freeConfirmed,
  capacity: o.capacity,
  description: o.description,
  vat: o.vat,
  hidden: o.hidden,
  onlyWith: onlyWithIds(o),
});

/** A capacity as typed: empty = unlimited, else a whole number of places; undefined = invalid. */
const parseCapacity = (text: string): number | null | undefined => {
  const trimmed = text.trim();
  if (trimmed === '') return null;
  return /^\d+$/.test(trimmed) ? Number(trimmed) : undefined;
};

/** Constraints that keep a bought option from being deleted. */
const BOUGHT_CONSTRAINTS = ['CourseEnrollment_ticketOptionId_fkey', 'CourseEnrollmentTicketAddon_ticketOptionId_fkey'];

/**
 * The course's Ticket tab: loads the Ticket, keeps the tiers and add-ons being edited, and saves
 * each option when a field is left (names, prices, capacities, info) or at once (everything else).
 * Nothing waits for a save to show: the checklist and preview follow every keystroke.
 */
export const TicketTab: FC<Props> = ({ courseId, ...props }) => <TicketEditor owner={{ courseId }} {...props} />;

/**
 * A Program's Ticket Template (#2340), with the Ticket tab's editor. Nothing is published or sold
 * here: each course of the program gets a copy once, when it first gets a type that sells Tickets.
 */
export const TicketTemplateEditor: FC<{ programId: number; programType: string }> = ({ programId, programType }) => (
  <TicketEditor
    owner={{ programId }}
    programType={programType}
    published={false}
    canPublish={false}
    allowOthers
    onPublished={() => undefined}
  />
);

const TicketEditor: FC<Omit<Props, 'courseId'> & { owner: Owner }> = ({
  owner,
  programType,
  published,
  canPublish,
  allowOthers,
  onPublished,
}) => {
  const t = useProgramTypeTranslations('manageCourse.ticket', programType);
  const locale = useLocale();
  const template = 'programId' in owner;

  const { data, loading, error } = useRoleQuery<
    CourseTicket | ProgramTicketTemplate,
    CourseTicketVariables | ProgramTicketTemplateVariables
  >(template ? PROGRAM_TICKET_TEMPLATE : COURSE_TICKET, {
    variables: owner,
    fetchPolicy: 'network-only',
  });
  const [insertTicket] = useRoleMutation<
    InsertTicketWithOption | InsertProgramTicketTemplateWithOption,
    InsertTicketWithOptionVariables | InsertProgramTicketTemplateWithOptionVariables
  >(template ? INSERT_PROGRAM_TICKET_TEMPLATE_WITH_OPTION : INSERT_TICKET_WITH_OPTION);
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
  // Tiers and add-ons as edited here; filled once from the server, then kept in step with each save.
  const [options, setOptions] = useState<OptionDraft[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  // The last state of each option the server holds, to save only what changed.
  const saved = useRef(new Map<number, OptionDraft>());
  // Saves still running; publishing waits for them, so it never approves what was not stored.
  const pendingSaves = useRef(new Set<Promise<boolean>>());
  const track = useCallback((pending: Promise<boolean>) => {
    pendingSaves.current.add(pending);
    pending.finally(() => pendingSaves.current.delete(pending));
    return pending;
  }, []);

  const fail = useCallback(
    (e: unknown) => {
      console.error('Ticket save failed', e);
      setErrorMessage(t('save_failed'));
    },
    [t]
  );

  const { questions, actions: questionActions, load: loadQuestions } = useTicketQuestions({ ticketId, fail, track });

  useEffect(() => {
    if (!data || options !== null) return;
    const ticket = data.Ticket[0];
    setTicketId(ticket?.id ?? null);
    setMaxPerOrder(ticket?.maxPerOrder ?? DEFAULT_MAX_PER_ORDER);
    savedMaxPerOrder.current = ticket?.maxPerOrder ?? DEFAULT_MAX_PER_ORDER;
    const drafts = (ticket?.TicketOptions ?? []).map((o) => toDraft(o, locale));
    drafts.forEach((draft) => saved.current.set(draft.id, draft));
    setOptions(drafts);
    loadQuestions(ticket?.TicketQuestions ?? []);
  }, [data, options, locale, loadQuestions]);

  const ofKind = (kind: OptionKind) =>
    (options ?? []).filter((o) => o.kind === kind).sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id);

  const patch = (id: number, change: Partial<OptionDraft>) =>
    setOptions((current) => current?.map((o) => (o.id === id ? { ...o, ...change } : o)) ?? current);

  const save = (option: OptionDraft) => track(saveNow(option));

  /** Resolves to whether the option is stored as shown. */
  const saveNow = async (option: OptionDraft): Promise<boolean> => {
    const before = saved.current.get(option.id);
    const changes = editable(option);
    if (before && JSON.stringify(editable(before)) === JSON.stringify(changes)) return true;
    try {
      await updateOption({ variables: { id: option.id, changes } });
      saved.current.set(option.id, option);
      return true;
    } catch (e) {
      fail(e);
      return false;
    }
  };

  const handleNameChange = (id: number, name: string) => patch(id, { name });

  const handlePriceChange = (id: number, text: string) => {
    const cents = parseEuroToCents(text);
    const option = options?.find((x) => x.id === id);
    if (cents === null || !option) return patch(id, { priceText: text, priceInvalid: true });
    // A new price needs a new confirmation that a tier is free on purpose.
    patch(id, {
      priceText: text,
      priceInvalid: false,
      price: cents,
      freeConfirmed: cents === option.price ? option.freeConfirmed : false,
    });
  };

  const handleCapacityChange = (id: number, text: string) => {
    const capacity = parseCapacity(text);
    if (capacity === undefined) return patch(id, { capacityText: text, capacityInvalid: true });
    patch(id, { capacityText: text, capacityInvalid: false, capacity });
  };

  const handleDescriptionChange = (id: number, description: string) => patch(id, { description });

  const handleCommit = (id: number) => {
    const option = options?.find((x) => x.id === id);
    if (option) save(option);
  };

  /** Shows and saves one change at once, leaving fields still being typed in to their own save. */
  const saveChange = (id: number, change: Partial<OptionDraft>) => {
    patch(id, change);
    const stored = saved.current.get(id);
    if (stored) save({ ...stored, ...change });
  };

  const handleFreeConfirmedChange = (id: number, freeConfirmed: boolean) => saveChange(id, { freeConfirmed });

  const handleSettingsChange = (id: number, change: Partial<OptionSettings>) => saveChange(id, change);

  const handleAdd = async (kind: OptionKind) => {
    if (!options || busy) return;
    setBusy(true);
    const option = {
      kind: kind === 'ADDON' ? TicketOptionKind_enum.ADDON : TicketOptionKind_enum.TIER,
      sortOrder: ofKind(kind).reduce((max, o) => Math.max(max, o.sortOrder + 1), 0),
    };
    try {
      let row: TicketOptionRow | undefined;
      if (ticketId === null) {
        const result = await insertTicket({ variables: { ...owner, option } });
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
        setOptions((current) => [...(current ?? []), draft]);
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
      setOptions((current) => current?.filter((o) => o.id !== id) ?? current);
      // Add-ons offered only with the deleted option lose that condition rather than point nowhere.
      [...saved.current.values()]
        .filter((o) => onlyWithIds(o).includes(id))
        .forEach((o) => saveChange(o.id, { onlyWith: onlyWithIds(o).filter((x) => x !== id) }));
    } catch (e) {
      // An option someone has bought (or started to buy) stays: the database refuses.
      const message = String((e as Error)?.message ?? '');
      if (BOUGHT_CONSTRAINTS.some((constraint) => message.includes(constraint))) {
        console.error('Ticket save failed', e);
        setErrorMessage(t(options?.find((o) => o.id === id)?.kind === 'ADDON' ? 'delete_addon_bought' : 'delete_tier_bought'));
      } else {
        fail(e);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleMove = async (id: number, direction: -1 | 1) => {
    const moved = options?.find((o) => o.id === id);
    if (!options || !moved || busy) return;
    const list = ofKind(moved.kind as OptionKind);
    const from = list.findIndex((o) => o.id === id);
    const to = from + direction;
    if (from < 0 || to < 0 || to >= list.length) return;
    const reordered = [...list];
    [reordered[from], reordered[to]] = [reordered[to], reordered[from]];
    const renumbered = new Map(reordered.map((o, sortOrder) => [o.id, sortOrder]));
    const before = options;
    setOptions(options.map((o) => (renumbered.has(o.id) ? { ...o, sortOrder: renumbered.get(o.id) as number } : o)));
    setBusy(true);
    try {
      await reorderOptions({
        variables: {
          updates: [...renumbered].map(([optionId, sortOrder]) => ({ where: { id: { _eq: optionId } }, _set: { sortOrder } })),
        },
      });
    } catch (e) {
      setOptions(before);
      fail(e);
    } finally {
      setBusy(false);
    }
  };

  const handlePublish = async () => {
    if (!('courseId' in owner)) return;
    setPublishing(true);
    try {
      // Clicking Publish leaves a field, which starts its save: wait for every save first.
      const results = await Promise.all(pendingSaves.current);
      if (results.includes(false)) return;
      await publishCourses({ variables: { ids: [owner.courseId] } });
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
  if (loading || options === null) return <Loading />;

  return (
    <>
      <TicketSetup
        tiers={ofKind('TIER')}
        addons={ofKind('ADDON')}
        questions={questions}
        questionActions={questionActions}
        maxPerOrder={maxPerOrder}
        selection={!allowOthers}
        programType={programType}
        template={template}
        published={published}
        canPublish={canPublish}
        publishing={publishing}
        onNameChange={handleNameChange}
        onPriceChange={handlePriceChange}
        onCapacityChange={handleCapacityChange}
        onDescriptionChange={handleDescriptionChange}
        onCommit={handleCommit}
        onSettingsChange={handleSettingsChange}
        onFreeConfirmedChange={handleFreeConfirmedChange}
        onAdd={handleAdd}
        onRemove={handleRemove}
        onMove={handleMove}
        onPublish={handlePublish}
        onMaxPerOrderChange={allowOthers && ticketId !== null ? setMaxPerOrder : undefined}
        onMaxPerOrderCommit={commitMaxPerOrder}
      />
      {errorMessage && <ErrorMessageDialog errorMessage={errorMessage} open onClose={() => setErrorMessage(null)} />}
    </>
  );
};
