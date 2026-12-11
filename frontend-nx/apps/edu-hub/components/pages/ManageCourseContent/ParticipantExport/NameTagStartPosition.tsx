import { useTranslations } from 'next-intl';
import { FC } from 'react';

import { NameTagFormat, tagsPerPage } from './nameTags';

interface NameTagStartPositionProps {
  format: NameTagFormat;
  startPosition: number;
  onChange: (position: number) => void;
}

/** The labels of one sheet as buttons: the Organizer picks the first free one, the ones before it are skipped. */
export const NameTagStartPosition: FC<NameTagStartPositionProps> = ({ format, startPosition, onChange }) => {
  const t = useTranslations('manageCourse.participant_export.name_tag_dialog');

  return (
    <section>
      <h3 className="mb-1 font-medium" id="name-tag-start-position">
        {t('start_position')}
      </h3>
      <p className="mb-2 text-sm text-label-secondary">{t('start_position_hint')}</p>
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
              onClick={() => onChange(position)}
              aria-pressed={selected}
              aria-label={t('position', { position })}
              className={`h-8 rounded border text-sm transition-colors ${
                selected
                  ? 'border-cta bg-cta text-cta-text'
                  : skipped
                    ? 'border-dashed border-border-secondary text-label-disabled'
                    : 'border-border-primary hover:bg-fill-secondary'
              }`}
            >
              {position}
            </button>
          );
        })}
      </div>
    </section>
  );
};
