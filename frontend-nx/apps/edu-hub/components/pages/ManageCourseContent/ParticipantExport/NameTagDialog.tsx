import { useTranslations } from 'next-intl';
import { FC, useEffect, useState } from 'react';

import { Button } from '../../../common/Button';
import { DialogShell } from '../../../common/dialogs/DialogShell';
import RadioSelector from '../../../inputs/RadioSelector';
import { isNameTagFormatId, NAME_TAG_FORMAT_IDS, NAME_TAG_FORMATS, NameTagFormatId, tagsPerPage } from './nameTags';

const FORMAT_STORAGE_KEY = 'eduhub.nameTags.format';

const readStoredFormat = (): NameTagFormatId => {
  try {
    const stored = window.localStorage.getItem(FORMAT_STORAGE_KEY);
    return isNameTagFormatId(stored) ? stored : 'L4785';
  } catch {
    return 'L4785';
  }
};

const storeFormat = (formatId: NameTagFormatId) => {
  try {
    window.localStorage.setItem(FORMAT_STORAGE_KEY, formatId);
  } catch {
    // Private mode or full storage: the choice just isn't remembered.
  }
};

export interface NameTagOptions {
  formatId: NameTagFormatId;
  startPosition: number;
}

interface NameTagDialogProps {
  open: boolean;
  downloading: boolean;
  onClose: () => void;
  onDownload: (options: NameTagOptions) => void;
}

/** Lets the Organizer pick the sheet format and, on label sheets, the first free label. */
export const NameTagDialog: FC<NameTagDialogProps> = ({ open, downloading, onClose, onDownload }) => {
  const t = useTranslations('manageCourse.participant_export.name_tag_dialog');
  const tCommon = useTranslations('common');

  const [formatId, setFormatId] = useState<NameTagFormatId>('L4785');
  const [startPosition, setStartPosition] = useState(1);

  useEffect(() => {
    if (!open) return;
    setFormatId(readStoredFormat());
    setStartPosition(1);
  }, [open]);

  const format = NAME_TAG_FORMATS[formatId];

  const handleDownload = () => {
    storeFormat(formatId);
    onDownload({ formatId, startPosition: format.labelSheet ? startPosition : 1 });
  };

  return (
    <DialogShell
      open={open}
      onClose={onClose}
      title={t('title')}
      actions={
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>{tCommon('cancel')}</Button>
          <Button filled onClick={handleDownload} disabled={downloading}>
            {downloading ? t('downloading') : t('download')}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-5 pt-1">
        <section>
          <h3 className="mb-2 font-medium">{t('format')}</h3>
          <RadioSelector
            value={formatId}
            onValueChange={(value) => isNameTagFormatId(value) && setFormatId(value)}
            options={NAME_TAG_FORMAT_IDS.map((id) => ({
              value: id,
              label: t(`formats.${id}.label`),
              description: t(`formats.${id}.description`),
            }))}
          />
        </section>

        {format.labelSheet && (
          <section>
            <h3 className="mb-1 font-medium" id="name-tag-start-position">
              {t('start_position')}
            </h3>
            <p className="mb-2 text-sm text-gray-600">{t('start_position_hint')}</p>
            <div
              role="group"
              aria-labelledby="name-tag-start-position"
              className="grid w-40 gap-1"
              style={{ gridTemplateColumns: `repeat(${format.columns}, minmax(0, 1fr))` }}
            >
              {Array.from({ length: tagsPerPage(format) }, (_, index) => index + 1).map((position) => {
                const selected = position === startPosition;
                const skipped = position < startPosition;
                return (
                  <button
                    key={position}
                    type="button"
                    onClick={() => setStartPosition(position)}
                    aria-pressed={selected}
                    aria-label={t('position', { position })}
                    className={`h-8 rounded border text-sm transition-colors ${
                      selected
                        ? 'border-black bg-black text-white'
                        : skipped
                          ? 'border-dashed border-gray-300 text-gray-300'
                          : 'border-gray-400 hover:bg-gray-100'
                    }`}
                  >
                    {position}
                  </button>
                );
              })}
            </div>
          </section>
        )}
      </div>
    </DialogShell>
  );
};
