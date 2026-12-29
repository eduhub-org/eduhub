import { FC, useId, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';

import { Button } from '../../../common/Button';
import { getWidgetBaseUrl } from '../../../common/TileSlider/widgetBaseUrl';
import { parseWebsiteUrl, websiteButtonHtml, websiteButtonLink } from '../../../../helpers/websiteButton';
import { inputClasses } from './inputClasses';

interface Props {
  courseId: number;
  published: boolean;
  /** What the button invites to: buying, applying (with payment) or registering for free. */
  purpose: 'buy' | 'apply' | 'register';
  allowedReturnOrigins: string[];
}

/**
 * "Button for your website" (ADR 0015): the code of a button that opens the course's buying page
 * from any other site, and its address alone for a button the site already has. Nothing is saved.
 */
export const WebsiteButton: FC<Props> = ({ courseId, published, purpose, allowedReturnOrigins }) => {
  const t = useTranslations('manageCourse.TicketTab.WebsiteButton');
  const uiLocale = useLocale();
  const pageHintId = useId();
  const [language, setLanguage] = useState(uiLocale === 'en' ? 'en' : 'de');
  const [page, setPage] = useState('');
  const [copyResult, setCopyResult] = useState<{
    text: string;
    message: 'html_copied' | 'link_copied' | 'copy_failed';
  } | null>(null);

  const pageUrl = parseWebsiteUrl(page);
  const pageInvalid = page.trim() !== '' && pageUrl === null;
  const returnAllowed = pageUrl !== null && allowedReturnOrigins.includes(pageUrl.origin);
  const link = websiteButtonLink(getWidgetBaseUrl(), courseId, pageUrl?.href ?? null, language);
  const html = websiteButtonHtml(link, t(`labels.${purpose}.${language}`));

  const copy = async (text: string, message: 'html_copied' | 'link_copied') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopyResult({ text, message });
    } catch (error) {
      console.error('Copying the website button failed', error);
      setCopyResult({ text, message: 'copy_failed' });
    }
  };

  // Only about the code shown now, also when copying ends after it changed.
  const copyMessage = copyResult && [html, link].includes(copyResult.text) ? copyResult.message : null;

  let pageHint = t('page_hint');
  if (pageInvalid) pageHint = t('page_invalid');
  else if (pageUrl) pageHint = t(returnAllowed ? 'page_allowed' : 'page_not_allowed', { site: pageUrl.origin });

  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-xl font-semibold">{t('heading')}</h2>
        <p className="text-sm text-label-secondary">{t('hint')}</p>
      </div>
      {!published && <p className="text-sm">{t('not_published')}</p>}

      <label className="flex flex-wrap items-center gap-2 text-sm">
        {t('language_label')}
        <select
          className={inputClasses}
          value={language}
          onChange={(e) => setLanguage(e.target.value)}
        >
          <option value="de">{t('languages.de')}</option>
          <option value="en">{t('languages.en')}</option>
        </select>
      </label>

      <div className="text-sm">
        <label className="block">
          {t('page_label')}
          <input
            type="url"
            className={`${inputClasses} mt-1 block w-full`}
            placeholder="https://example.org/tickets"
            value={page}
            aria-invalid={pageInvalid}
            aria-describedby={pageHintId}
            onChange={(e) => setPage(e.target.value)}
          />
        </label>
        <p id={pageHintId} className={`mt-1 text-xs ${pageInvalid ? 'text-error' : 'text-label-secondary'}`}>
          {pageHint}
        </p>
      </div>

      <div>
        <p className="mb-1 text-sm">{t('preview')}</p>
        {/* The very code that is copied; built from fixed texts and an encoded address. On white,
            like most websites, whatever EduHub's own theme. */}
        <div className="light rounded border border-border-primary bg-fill-primary p-4" dangerouslySetInnerHTML={{ __html: html }} />
      </div>

      <textarea
        readOnly
        rows={4}
        aria-label={t('code_label')}
        className={`${inputClasses} block w-full break-all font-mono text-xs`}
        value={html}
        onFocus={(e) => e.target.select()}
      />
      <div className="flex flex-wrap items-center gap-3">
        <Button filled disabled={pageInvalid} onClick={() => copy(html, 'html_copied')}>
          {t('copy_html')}
        </Button>
        <Button disabled={pageInvalid} onClick={() => copy(link, 'link_copied')}>
          {t('copy_link')}
        </Button>
        <span role="status" className="text-sm">
          {copyMessage && t(copyMessage)}
        </span>
      </div>
      <p className="text-xs text-label-secondary">{t('copy_hint')}</p>
    </section>
  );
};
