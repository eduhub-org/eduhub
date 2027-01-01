import { FC, useState } from 'react';
import { MdForum } from 'react-icons/md';
import { useTranslations } from 'next-intl';

import { AdminCourseList_Course } from '../../../../queries/__generated__/AdminCourseList';
import { Button } from '../../../common/Button';
import AddOn from '../AddOn';
import CreateMatrixRoomDialog from '../CreateMatrixRoomDialog';
import FieldHint from '../FieldHint';

/** The participant chat (Matrix / legacy channel). A chat that exists cannot be taken away here. */
const ChatAddOn: FC<{ course: AdminCourseList_Course }> = ({ course }) => {
  const t = useTranslations();
  const [matrixDialogOpen, setMatrixDialogOpen] = useState(false);

  const matrixRoomId = course.matrixRoomId;
  const elementBaseUrl = process.env.NEXT_PUBLIC_MATRIX_ELEMENT_CLIENT_URL?.replace(/\/+$/, '');
  const derivedMatrixLink =
    matrixRoomId && elementBaseUrl ? `${elementBaseUrl}/#/room/${matrixRoomId}` : '';
  const legacyChatUrl = course.chatLink?.trim() ?? '';
  const openParticipantChatHref = derivedMatrixLink || legacyChatUrl;

  const participantChatButtonKey = matrixRoomId
    ? 'manageCourses.participant_chat.button_open_element'
    : 'manageCourses.participant_chat.button_open_chat';
  const hasChat = Boolean(matrixRoomId || legacyChatUrl);

  return (
    <AddOn
      label={t('manageCourses.participant_chat.title')}
      description={t(`manageCourses.add_ons.description.${hasChat ? 'chat_exists' : 'chat'}`)}
      inUse={hasChat}
      disabled={hasChat}
    >
      <div className="flex items-center gap-3 flex-wrap">
        {openParticipantChatHref ? (
          <Button as="a" href={openParticipantChatHref} target="_blank" rel="noreferrer" filled>
            <span className="inline-flex items-center gap-2">
              <MdForum className="w-4 h-4" />
              {t(participantChatButtonKey)}
            </span>
          </Button>
        ) : (
          <Button onClick={() => setMatrixDialogOpen(true)}>
            <span className="inline-flex items-center gap-2">
              <MdForum className="w-4 h-4" />
              {t('manageCourses.matrix_room.button_create')}
            </span>
          </Button>
        )}
      </div>
      <FieldHint>
        {t(
          legacyChatUrl && !matrixRoomId
            ? 'manageCourses.participant_chat.explanation_external'
            : 'manageCourses.participant_chat.explanation'
        )}
      </FieldHint>
      <CreateMatrixRoomDialog open={matrixDialogOpen} onClose={() => setMatrixDialogOpen(false)} course={course} />
    </AddOn>
  );
};

export default ChatAddOn;
