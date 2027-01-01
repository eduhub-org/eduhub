import { FC, ReactNode, useState } from 'react';
import { useTranslations } from 'next-intl';
import { MdDesktopWindows, MdSmartphone } from 'react-icons/md';

import type { CoursePagePart } from '../../CourseContent/coursePageParts';
import { PreviewDevice, PreviewFrame } from './PreviewFrame';
import { SegmentedSwitch } from './SegmentedSwitch';

/** Tailwind's `lg`, from which the form and the preview fit beside each other. */
const SIDE_BY_SIDE_PX = 1024;

interface EditWithPreviewProps {
  /** The form. */
  children: ReactNode;
  preview: ReactNode;
  /** The part of the page the field being edited shows up in. */
  activePart?: CoursePagePart | null;
}

/**
 * A tab of the manage page with its form on the left and the public page on the right, staying in
 * view. On a phone the two take turns. Both stay mounted, so switching loses nothing typed.
 */
export const EditWithPreview: FC<EditWithPreviewProps> = ({ children, preview, activePart }) => {
  const t = useTranslations('manageCourse.live_preview');
  const [view, setView] = useState<'edit' | 'preview'>('edit');
  const [device, setDevice] = useState<PreviewDevice>(() =>
    typeof window !== 'undefined' && window.innerWidth < SIDE_BY_SIDE_PX ? 'phone' : 'desktop'
  );

  return (
    <div>
      <SegmentedSwitch
        label={t('view')}
        value={view}
        onChange={setView}
        options={[
          { value: 'edit', label: t('edit') },
          { value: 'preview', label: t('preview') },
        ]}
        className="mb-4 lg:hidden"
      />
      <div className="grid gap-8 lg:grid-cols-2">
        <div className={`min-w-0 ${view === 'edit' ? '' : 'hidden lg:block'}`}>{children}</div>
        <section
          aria-label={t('heading')}
          className={`h-[calc(100dvh-8rem)] min-w-0 flex-col gap-3 lg:sticky lg:top-24 lg:flex ${
            view === 'preview' ? 'flex' : 'hidden'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-label-secondary">{t('heading')}</p>
            <SegmentedSwitch
              label={t('device')}
              value={device}
              onChange={setDevice}
              options={[
                { value: 'desktop', label: t('desktop'), icon: <MdDesktopWindows aria-hidden="true" /> },
                { value: 'phone', label: t('phone'), icon: <MdSmartphone aria-hidden="true" /> },
              ]}
            />
          </div>
          <div className="min-h-0 flex-1 overflow-hidden rounded-2xl border border-border-primary">
            <PreviewFrame title={t('heading')} device={device} activePart={activePart}>
              {preview}
            </PreviewFrame>
          </div>
          <p className="text-xs text-label-secondary">{t('inactive_hint')}</p>
        </section>
      </div>
    </div>
  );
};
