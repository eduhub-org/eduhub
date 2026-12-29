import { useCallback, useRef, useState } from 'react';

import { useRoleMutation } from '../../../../hooks/authedMutation';
import { TicketQuestionRow } from '../../../../helpers/ticket';
import {
  DELETE_TICKET_QUESTION,
  INSERT_TICKET_QUESTION,
  REORDER_TICKET_QUESTIONS,
  UPDATE_TICKET_QUESTION,
} from '../../../../queries/ticket';
import { DeleteTicketQuestion, DeleteTicketQuestionVariables } from '../../../../queries/__generated__/DeleteTicketQuestion';
import { InsertTicketQuestion, InsertTicketQuestionVariables } from '../../../../queries/__generated__/InsertTicketQuestion';
import {
  ReorderTicketQuestions,
  ReorderTicketQuestionsVariables,
} from '../../../../queries/__generated__/ReorderTicketQuestions';
import { UpdateTicketQuestion, UpdateTicketQuestionVariables } from '../../../../queries/__generated__/UpdateTicketQuestion';
import { TicketQuestionType_enum } from '../../../../__generated__/globalTypes';
import { QuestionActions, QuestionDraft } from './QuestionEditor';

export const toQuestionDraft = (row: TicketQuestionRow): QuestionDraft => ({
  ...row,
  choicesText: Array.isArray(row.choices) ? row.choices.join('\n') : '',
});

/** The columns of a question that are saved; the rest is the draft's or the database's. */
const savedFields = (q: QuestionDraft) => ({
  label: q.label,
  type: q.type as TicketQuestionType_enum,
  choices: Array.isArray(q.choices) ? q.choices : [],
  required: q.required,
  onlyWith: Array.isArray(q.onlyWith) ? q.onlyWith : [],
});

const sameFields = (a: QuestionDraft, b: QuestionDraft) =>
  JSON.stringify(savedFields(a)) === JSON.stringify(savedFields(b));

interface Options {
  ticketId: number | null;
  /** Shows that a save failed. */
  fail: (e: unknown) => void;
  /** Registers a save that publishing must wait for; resolves to whether it was stored. */
  track: (save: Promise<boolean>) => Promise<boolean>;
}

/**
 * The Ticket tab's Ticket Questions (#2336): kept as edited, saved when a text field is left or at
 * once for everything else, like the tiers. `load` fills them once from the server.
 */
export const useTicketQuestions = ({ ticketId, fail, track }: Options) => {
  const [questions, setQuestions] = useState<QuestionDraft[]>([]);
  const [busy, setBusy] = useState(false);
  // The last state of each question the server holds, to save only what changed.
  const saved = useRef(new Map<number, QuestionDraft>());

  const [insertQuestion] = useRoleMutation<InsertTicketQuestion, InsertTicketQuestionVariables>(INSERT_TICKET_QUESTION);
  const [updateQuestion] = useRoleMutation<UpdateTicketQuestion, UpdateTicketQuestionVariables>(UPDATE_TICKET_QUESTION);
  const [deleteQuestion] = useRoleMutation<DeleteTicketQuestion, DeleteTicketQuestionVariables>(DELETE_TICKET_QUESTION);
  const [reorderQuestions] = useRoleMutation<ReorderTicketQuestions, ReorderTicketQuestionsVariables>(
    REORDER_TICKET_QUESTIONS
  );

  const load = useCallback((rows: TicketQuestionRow[]) => {
    const drafts = rows.map(toQuestionDraft);
    saved.current = new Map(drafts.map((d) => [d.id, d]));
    setQuestions(drafts);
  }, []);

  const save = (question: QuestionDraft) =>
    track(
      (async () => {
        const before = saved.current.get(question.id);
        if (before && sameFields(before, question)) return true;
        try {
          await updateQuestion({ variables: { id: question.id, changes: savedFields(question) } });
          saved.current.set(question.id, question);
          return true;
        } catch (e) {
          fail(e);
          return false;
        }
      })()
    );

  const patched = (id: number, change: Partial<QuestionDraft>) => {
    const question = questions.find((q) => q.id === id);
    return question ? { ...question, ...change } : null;
  };

  const actions: QuestionActions = {
    canAdd: ticketId !== null,
    onChange: (id, change) => setQuestions((current) => current.map((q) => (q.id === id ? { ...q, ...change } : q))),
    onCommit: (id) => {
      const question = questions.find((q) => q.id === id);
      if (question) save(question);
    },
    onSet: (id, change) => {
      const question = patched(id, change);
      if (!question) return;
      setQuestions((current) => current.map((q) => (q.id === id ? question : q)));
      save(question);
    },
    onAdd: async () => {
      if (ticketId === null || busy) return;
      setBusy(true);
      try {
        const sortOrder = questions.reduce((max, q) => Math.max(max, q.sortOrder + 1), 0);
        const result = await insertQuestion({ variables: { question: { ticketId, sortOrder } } });
        const row = result.data?.insert_TicketQuestion_one;
        if (row) {
          const draft = toQuestionDraft(row);
          saved.current.set(draft.id, draft);
          setQuestions((current) => [...current, draft]);
        }
      } catch (e) {
        fail(e);
      } finally {
        setBusy(false);
      }
    },
    onRemove: async (id) => {
      if (busy) return;
      setBusy(true);
      try {
        await deleteQuestion({ variables: { id } });
        saved.current.delete(id);
        setQuestions((current) => current.filter((q) => q.id !== id));
      } catch (e) {
        fail(e);
      } finally {
        setBusy(false);
      }
    },
    onMove: async (id, direction) => {
      if (busy) return;
      const from = questions.findIndex((q) => q.id === id);
      const to = from + direction;
      if (from < 0 || to < 0 || to >= questions.length) return;
      const reordered = [...questions];
      [reordered[from], reordered[to]] = [reordered[to], reordered[from]];
      const renumbered = reordered.map((q, sortOrder) => ({ ...q, sortOrder }));
      setQuestions(renumbered);
      setBusy(true);
      try {
        await reorderQuestions({
          variables: {
            updates: renumbered.map((q) => ({ where: { id: { _eq: q.id } }, _set: { sortOrder: q.sortOrder } })),
          },
        });
      } catch (e) {
        setQuestions(questions);
        fail(e);
      } finally {
        setBusy(false);
      }
    },
  };

  return { questions, actions, load };
};
