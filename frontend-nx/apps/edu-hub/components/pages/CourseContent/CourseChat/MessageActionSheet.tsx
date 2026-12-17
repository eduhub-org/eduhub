import { FC, useEffect, useRef } from 'react';
import { useTranslations } from 'next-intl';
import { MdDeleteOutline, MdOutlinePushPin, MdPushPin } from 'react-icons/md';

interface MessageActionSheetProps {
  /** The message text shown at the top, so it is clear which message the actions apply to. */
  preview: string;
  senderName: string;
  showPin: boolean;
  isPinned: boolean;
  canRedact: boolean;
  onTogglePin: () => void;
  onRedact: () => void;
  onClose: () => void;
}

const SHEET_BUTTON =
  'flex w-full items-center gap-3 rounded-xl px-4 py-3 text-left text-base active:bg-bg-secondary focus:outline-none focus-visible:ring-2 focus-visible:ring-brand';

/**
 * The actions of one message as a sheet from the bottom of the screen: what a
 * long press opens on a touch screen, where the hover bar cannot appear.
 */
const MessageActionSheet: FC<MessageActionSheetProps> = ({
  preview,
  senderName,
  showPin,
  isPinned,
  canRedact,
  onTogglePin,
  onRedact,
  onClose,
}) => {
  const t = useTranslations('matrixChat');
  const firstButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    firstButton.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-[1250] flex items-end" role="presentation">
      <button
        type="button"
        aria-label={t('cancel')}
        className="absolute inset-0 bg-black/60"
        tabIndex={-1}
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t('actions_title')}
        className="relative w-full rounded-t-2xl bg-bg-card px-4 pb-6 pt-3 shadow-2xl"
      >
        <div aria-hidden="true" className="mx-auto mb-4 h-1 w-10 rounded-full bg-border-primary" />
        <div className="mb-3 rounded-xl bg-bg-secondary px-4 py-3">
          <p className="text-xs font-semibold text-label-secondary">{senderName}</p>
          <p className="mt-1 line-clamp-2 text-sm text-label-primary">{preview}</p>
        </div>
        {showPin && (
          <button
            ref={firstButton}
            type="button"
            className={`${SHEET_BUTTON} text-label-primary`}
            onClick={() => {
              onTogglePin();
              onClose();
            }}
          >
            {isPinned ? <MdPushPin aria-hidden="true" /> : <MdOutlinePushPin aria-hidden="true" />}
            {isPinned ? t('unpin') : t('pin')}
          </button>
        )}
        {canRedact && (
          <button
            ref={showPin ? undefined : firstButton}
            type="button"
            className={`${SHEET_BUTTON} text-error`}
            onClick={() => {
              onClose();
              onRedact();
            }}
          >
            <MdDeleteOutline aria-hidden="true" />
            {t('delete')}
          </button>
        )}
        <button type="button" className={`${SHEET_BUTTON} mt-2 justify-center font-semibold text-label-primary`} onClick={onClose}>
          {t('cancel')}
        </button>
      </div>
    </div>
  );
};

export default MessageActionSheet;
