/**
 * The Ticket columns of the participant list and its CSV export (ADR 0015, #2336): the tier each
 * person bought, in the list also their add-ons (#2361), and one column per Ticket Question with
 * their answer, as text. Questions come in
 * their current order and wording; answers to deleted questions are kept but not shown.
 */

export const TICKET_TIER_COLUMN = 'ticket.tier';
export const TICKET_ADDONS_COLUMN = 'ticket.addons';

interface TicketOptionName {
  id: number;
  /** TIER or ADDON; needed for the add-ons column only. */
  kind?: string;
  name: string;
}

interface TicketQuestionColumn {
  id: number;
  label: string;
  sortOrder: number;
}

export interface TicketColumnsSource {
  TicketOptions: TicketOptionName[];
  TicketQuestions: TicketQuestionColumn[];
}

/** What the columns read of an enrollment. */
export interface TicketColumnsEnrollment {
  ticketOptionId?: number | null;
  /** jsonb: answers by question id. */
  ticketAnswers?: unknown;
  orderId?: number | null;
  /** Of every Order the person was in; only those of the current one were bought. */
  TicketAddons?: ReadonlyArray<{ orderId: number; ticketOptionId: number }>;
}

export interface TicketColumn {
  id: string;
  header: string;
  value: (enrollment: TicketColumnsEnrollment) => string;
}

/** An answer as text: text as given, choices separated by commas, a tick as "yes". */
const answerText = (answer: unknown, yes: string): string => {
  if (typeof answer === 'string') return answer;
  if (Array.isArray(answer)) return answer.filter((a) => typeof a === 'string').join(', ');
  return answer === true ? yes : '';
};

export const ticketColumns = (
  ticket: TicketColumnsSource | null | undefined,
  labels: { tier: string; yes: string; unlabelled: string; addons?: string }
): TicketColumn[] => {
  if (!ticket) return [];
  const names = new Map(ticket.TicketOptions.map((o) => [o.id, o.name]));
  const questions = [...ticket.TicketQuestions].sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id);
  return [
    {
      id: TICKET_TIER_COLUMN,
      header: labels.tier,
      value: (e) => (e.ticketOptionId != null ? names.get(e.ticketOptionId) ?? '' : ''),
    },
    ...(labels.addons && ticket.TicketOptions.some((o) => o.kind === 'ADDON')
      ? [
          {
            id: TICKET_ADDONS_COLUMN,
            header: labels.addons,
            value: (e: TicketColumnsEnrollment) =>
              (e.TicketAddons ?? [])
                .filter((a) => e.orderId != null && a.orderId === e.orderId)
                .map((a) => names.get(a.ticketOptionId) ?? '')
                .filter(Boolean)
                .join(', '),
          },
        ]
      : []),
    ...questions.map((q) => ({
      id: `ticket.question.${q.id}`,
      header: q.label.trim() || labels.unlabelled,
      value: (e: TicketColumnsEnrollment) => {
        const answers = e.ticketAnswers;
        const answer =
          answers && typeof answers === 'object' && !Array.isArray(answers)
            ? (answers as Record<string, unknown>)[String(q.id)]
            : undefined;
        return answerText(answer, labels.yes);
      },
    })),
  ];
};
