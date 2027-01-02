import { FC, useCallback, useEffect, useRef, useState } from 'react';

import { useRoleMutation } from '../../../../hooks/authedMutation';
import { useRoleQuery } from '../../../../hooks/authedQuery';
import { useProgramTypeTranslations } from '../../../../hooks/useProgramTypeTranslations';
import { DEFAULT_MAX_PER_ORDER } from '../../../../helpers/ticket';
import { PUBLISH_COURSES } from '../../../../queries/mutateCourse';
import {
  COURSE_TICKET,
  PROGRAM_TICKET_TEMPLATE,
  UPDATE_TICKET_MAX_PER_ORDER,
  UPDATE_TICKET_RIGHT_OF_WITHDRAWAL,
} from '../../../../queries/ticket';
import { CourseTicket, CourseTicketVariables } from '../../../../queries/__generated__/CourseTicket';
import {
  ProgramTicketTemplate,
  ProgramTicketTemplateVariables,
} from '../../../../queries/__generated__/ProgramTicketTemplate';
import {
  UpdateTicketMaxPerOrder,
  UpdateTicketMaxPerOrderVariables,
} from '../../../../queries/__generated__/UpdateTicketMaxPerOrder';
import {
  UpdateTicketRightOfWithdrawal,
  UpdateTicketRightOfWithdrawalVariables,
} from '../../../../queries/__generated__/UpdateTicketRightOfWithdrawal';
import { PublishCourses, PublishCoursesVariables } from '../../../../queries/__generated__/PublishCourses';
import { ErrorMessageDialog } from '../../../common/dialogs/ErrorMessageDialog';
import Loading from '../../../common/Loading';
import { validMaxPerOrder } from './OrderOptions';
import { TicketSetup } from './TicketSetup';
import { Owner, useTicketOptions } from './useTicketOptions';
import { useTicketQuestions } from './useTicketQuestions';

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
  const t = useProgramTypeTranslations('manageCourse.TicketTab', programType);
  const template = 'programId' in owner;

  const { data, loading, error } = useRoleQuery<
    CourseTicket | ProgramTicketTemplate,
    CourseTicketVariables | ProgramTicketTemplateVariables
  >(template ? PROGRAM_TICKET_TEMPLATE : COURSE_TICKET, {
    variables: owner,
    fetchPolicy: 'network-only',
  });
  const [publishCourses] = useRoleMutation<PublishCourses, PublishCoursesVariables>(PUBLISH_COURSES);
  const [updateMaxPerOrder] = useRoleMutation<UpdateTicketMaxPerOrder, UpdateTicketMaxPerOrderVariables>(
    UPDATE_TICKET_MAX_PER_ORDER
  );
  const [updateRightOfWithdrawal] = useRoleMutation<
    UpdateTicketRightOfWithdrawal,
    UpdateTicketRightOfWithdrawalVariables
  >(UPDATE_TICKET_RIGHT_OF_WITHDRAWAL);
  // The most Tickets per Order the server holds (#2337), to save only a change.
  const savedMaxPerOrder = useRef(DEFAULT_MAX_PER_ORDER);

  const [ticketId, setTicketId] = useState<number | null>(null);
  const [maxPerOrder, setMaxPerOrder] = useState(DEFAULT_MAX_PER_ORDER);
  const [rightOfWithdrawal, setRightOfWithdrawal] = useState<boolean | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  // Saves still running; publishing waits for them, so it never approves what was not stored.
  const pendingSaves = useRef(new Set<Promise<boolean>>());
  const track = useCallback((pending: Promise<boolean>) => {
    pendingSaves.current.add(pending);
    pending.finally(() => pendingSaves.current.delete(pending));
    return pending;
  }, []);

  const fail = useCallback(
    (e: unknown, messageKey = 'save_failed') => {
      console.error('Ticket save failed', e);
      setErrorMessage(t(messageKey));
    },
    [t]
  );

  const {
    loaded,
    tiers,
    addons,
    actions: optionActions,
    load: loadOptions,
  } = useTicketOptions({ owner, ticketId, onTicketCreated: setTicketId, fail, track });
  const { questions, actions: questionActions, load: loadQuestions } = useTicketQuestions({ ticketId, fail, track });

  useEffect(() => {
    if (!data || loaded) return;
    const ticket = data.Ticket[0];
    setTicketId(ticket?.id ?? null);
    setMaxPerOrder(ticket?.maxPerOrder ?? DEFAULT_MAX_PER_ORDER);
    savedMaxPerOrder.current = ticket?.maxPerOrder ?? DEFAULT_MAX_PER_ORDER;
    setRightOfWithdrawal(ticket?.rightOfWithdrawal ?? null);
    loadOptions(ticket?.TicketOptions ?? []);
    loadQuestions(ticket?.TicketQuestions ?? []);
  }, [data, loaded, loadOptions, loadQuestions]);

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

  // Saved at once, and tracked: publishing an event waits for its choice to be stored.
  const changeRightOfWithdrawal = (value: boolean) => {
    if (ticketId === null) return;
    const before = rightOfWithdrawal;
    setRightOfWithdrawal(value);
    track(
      updateRightOfWithdrawal({ variables: { id: ticketId, rightOfWithdrawal: value } }).then(
        () => true,
        (e) => {
          setRightOfWithdrawal(before);
          fail(e);
          return false;
        }
      )
    );
  };

  if (error) return <p className="text-error">{t('load_failed')}</p>;
  if (loading || !loaded) return <Loading />;

  return (
    <>
      <TicketSetup
        tiers={tiers}
        addons={addons}
        questions={questions}
        questionActions={questionActions}
        maxPerOrder={maxPerOrder}
        selection={!allowOthers}
        courseId={'courseId' in owner ? owner.courseId : undefined}
        allowedReturnOrigins={data && 'Course_by_pk' in data ? data.Course_by_pk?.Program?.allowedReturnOrigins : undefined}
        programType={programType}
        template={template}
        published={published}
        canPublish={canPublish}
        publishing={publishing}
        {...optionActions}
        onPublish={handlePublish}
        onMaxPerOrderChange={allowOthers && ticketId !== null ? setMaxPerOrder : undefined}
        onMaxPerOrderCommit={commitMaxPerOrder}
        rightOfWithdrawal={rightOfWithdrawal}
        onRightOfWithdrawalChange={ticketId !== null ? changeRightOfWithdrawal : undefined}
      />
      {errorMessage && <ErrorMessageDialog errorMessage={errorMessage} open onClose={() => setErrorMessage(null)} />}
    </>
  );
};
