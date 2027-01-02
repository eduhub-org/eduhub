import { useCallback, useRef, useState } from 'react';
import { useLocale } from 'next-intl';

import { useRoleMutation } from '../../../../hooks/authedMutation';
import { centsToEuroInput, parseEuroToCents, TicketOptionRow } from '../../../../helpers/ticket';
import {
  DELETE_TICKET_OPTION,
  INSERT_PROGRAM_TICKET_TEMPLATE_WITH_OPTION,
  INSERT_TICKET_OPTION,
  INSERT_TICKET_WITH_OPTION,
  REORDER_TICKET_OPTIONS,
  UPDATE_TICKET_OPTION,
} from '../../../../queries/ticket';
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
import { TicketOptionKind_enum } from '../../../../__generated__/globalTypes';
import { onlyWithIds, OptionSettings } from './OptionMoreOptions';
import { OptionDraft, OptionKind } from './types';

/** Whose Ticket is edited: a course's, or a Program's Ticket Template (#2340). */
export type Owner = { courseId: number } | { programId: number };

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

interface Options {
  owner: Owner;
  /** Null until the first option creates the Ticket. */
  ticketId: number | null;
  onTicketCreated: (ticketId: number) => void;
  /** Shows that a save failed: by default with the general message, else the one of this key. */
  fail: (e: unknown, messageKey?: string) => void;
  /** Registers a save that publishing must wait for; resolves to whether it was stored. */
  track: (save: Promise<boolean>) => Promise<boolean>;
}

/**
 * The Ticket tab's tiers and add-ons: kept as edited, saved when a field is left (names, prices,
 * capacities, info) or at once (everything else). `load` fills them once from the server.
 */
export const useTicketOptions = ({ owner, ticketId, onTicketCreated, fail, track }: Options) => {
  const locale = useLocale();
  // The course's tiers and prices also show in the preview of the Description tab.
  const refresh = 'courseId' in owner ? { refetchQueries: ['ManagedCourse'] } : {};
  const [insertTicket] = useRoleMutation<
    InsertTicketWithOption | InsertProgramTicketTemplateWithOption,
    InsertTicketWithOptionVariables | InsertProgramTicketTemplateWithOptionVariables
  >('programId' in owner ? INSERT_PROGRAM_TICKET_TEMPLATE_WITH_OPTION : INSERT_TICKET_WITH_OPTION, refresh);
  const [insertOption] = useRoleMutation<InsertTicketOption, InsertTicketOptionVariables>(INSERT_TICKET_OPTION, refresh);
  const [updateOption] = useRoleMutation<UpdateTicketOption, UpdateTicketOptionVariables>(UPDATE_TICKET_OPTION, refresh);
  const [deleteOption] = useRoleMutation<DeleteTicketOption, DeleteTicketOptionVariables>(DELETE_TICKET_OPTION, refresh);
  const [reorderOptions] = useRoleMutation<ReorderTicketOptions, ReorderTicketOptionsVariables>(
    REORDER_TICKET_OPTIONS,
    refresh
  );

  // Tiers and add-ons as edited here; filled once from the server, then kept in step with each save.
  const [options, setOptions] = useState<OptionDraft[] | null>(null);
  const [busy, setBusy] = useState(false);
  // The last state of each option the server holds, to save only what changed.
  const saved = useRef(new Map<number, OptionDraft>());

  const load = useCallback(
    (rows: TicketOptionRow[]) => {
      const drafts = rows.map((row) => toDraft(row, locale));
      saved.current = new Map(drafts.map((draft) => [draft.id, draft]));
      setOptions(drafts);
    },
    [locale]
  );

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

  const onNameChange = (id: number, name: string) => patch(id, { name });

  const onPriceChange = (id: number, text: string) => {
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

  const onCapacityChange = (id: number, text: string) => {
    const capacity = parseCapacity(text);
    if (capacity === undefined) return patch(id, { capacityText: text, capacityInvalid: true });
    patch(id, { capacityText: text, capacityInvalid: false, capacity });
  };

  const onDescriptionChange = (id: number, description: string) => patch(id, { description });

  const onCommit = (id: number) => {
    const option = options?.find((x) => x.id === id);
    if (option) save(option);
  };

  /** Shows and saves one change at once, leaving fields still being typed in to their own save. */
  const saveChange = (id: number, change: Partial<OptionDraft>) => {
    patch(id, change);
    const stored = saved.current.get(id);
    if (stored) save({ ...stored, ...change });
  };

  const onFreeConfirmedChange = (id: number, freeConfirmed: boolean) => saveChange(id, { freeConfirmed });

  const onSettingsChange = (id: number, change: Partial<OptionSettings>) => saveChange(id, change);

  const onAdd = async (kind: OptionKind) => {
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
        if (ticket) onTicketCreated(ticket.id);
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

  const onRemove = async (id: number) => {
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
        fail(e, options?.find((o) => o.id === id)?.kind === 'ADDON' ? 'delete_addon_bought' : 'delete_tier_bought');
      } else {
        fail(e);
      }
    } finally {
      setBusy(false);
    }
  };

  const onMove = async (id: number, direction: -1 | 1) => {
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

  const actions = {
    onNameChange,
    onPriceChange,
    onCapacityChange,
    onDescriptionChange,
    onCommit,
    onFreeConfirmedChange,
    onSettingsChange,
    onAdd,
    onRemove,
    onMove,
  };

  return { loaded: options !== null, tiers: ofKind('TIER'), addons: ofKind('ADDON'), actions, load };
};
