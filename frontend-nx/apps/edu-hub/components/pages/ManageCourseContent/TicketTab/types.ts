import { TicketOptionRow } from '../../../../helpers/ticket';
import { OptionSettings } from './OptionMoreOptions';
import { QuestionActions, QuestionDraft } from './QuestionEditor';

/** A tier or add-on being edited: the stored row with the price and capacity fields' text as typed. */
export interface OptionDraft extends TicketOptionRow {
  priceText: string;
  /** The price field holds no valid amount; `price` keeps the last valid one. */
  priceInvalid: boolean;
  /** Empty = unlimited. */
  capacityText?: string;
  /** The capacity field holds no whole number; `capacity` keeps the last valid one. */
  capacityInvalid?: boolean;
}

export type OptionKind = 'TIER' | 'ADDON';

export interface TicketSetupProps {
  tiers: OptionDraft[];
  addons?: OptionDraft[];
  /** The Ticket Questions; their editor shows when `questionActions` is given. */
  questions?: QuestionDraft[];
  questionActions?: QuestionActions;
  maxPerOrder: number;
  /** A Program's Ticket Template (#2340): no counts and no publishing, a note on copying instead. */
  template?: boolean;
  published: boolean;
  /** The viewer may publish the course (admins and org admins; instructors may not). */
  canPublish: boolean;
  publishing?: boolean;
  /** Picks "course" or "event" wording for publishing. */
  programType?: string | null;
  onNameChange: (id: number, name: string) => void;
  onPriceChange: (id: number, text: string) => void;
  onCapacityChange?: (id: number, text: string) => void;
  onDescriptionChange?: (id: number, description: string) => void;
  /** A field lost focus: save what was typed. */
  onCommit: (id: number) => void;
  onFreeConfirmedChange: (id: number, confirmed: boolean) => void;
  /** VAT, condition or hidden changed: saved at once. */
  onSettingsChange?: (id: number, change: Partial<OptionSettings>) => void;
  onAdd: (kind: OptionKind) => void;
  onRemove: (id: number) => void;
  onMove: (id: number, direction: -1 | 1) => void;
  onPublish: () => void;
  /** The most Tickets per Order, under "More options" (#2337); absent while there is no Ticket yet. */
  onMaxPerOrderChange?: (maxPerOrder: number) => void;
  /** The field lost focus: save the maximum. */
  onMaxPerOrderCommit?: () => void;
  /** Whether buyers can withdraw from the contract (#2358); null or absent = not chosen. */
  rightOfWithdrawal?: boolean | null;
  /** Absent while there is no Ticket yet. */
  onRightOfWithdrawalChange?: (rightOfWithdrawal: boolean) => void;
  /** People apply and are chosen (#2361): the preview shows the page as applicants see it. */
  selection?: boolean;
  /** The course the button for other websites leads to; absent on a template. */
  courseId?: number;
  /** The websites (origins) the course's Program lets buyers return to. */
  allowedReturnOrigins?: string[];
}
