import { ticketPagePath } from './ticket';

/** The web address someone typed, `https://` added where it is missing; null if it is none. */
export const parseWebsiteUrl = (text: string): URL | null => {
  const trimmed = text.trim();
  if (trimmed === '') return null;
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
    const isWeb = url.protocol === 'https:' || url.protocol === 'http:';
    const isHost = url.hostname === 'localhost' || /[^.]\.[^.]/.test(url.hostname);
    return isWeb && isHost && !url.username && !url.password ? url : null;
  } catch {
    return null;
  }
};

/** What a Program stores of a website: its origin, e.g. https://example.org. */
export const websiteOrigin = (text: string): string | null => parseWebsiteUrl(text)?.origin ?? null;

/** Origins as Hasura takes them for a text[] column: a Postgres array literal, not a JSON list. */
export const originsLiteral = (origins: string[]): string => `{${origins.map((o) => JSON.stringify(o)).join(',')}}`;

/** Inline, because the button stands on pages without EduHub's styles. */
export const WEBSITE_BUTTON_STYLE =
  'display:inline-block;padding:12px 24px;border-radius:8px;background:#111111;color:#ffffff;font-weight:600;text-decoration:none';

const escapeHtml = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** The buying page's full address, for a button or link on another website. */
export const websiteButtonLink = (baseUrl: string, courseId: number, returnUrl: string | null, locale: string): string =>
  `${baseUrl.replace(/\/+$/, '')}${ticketPagePath(courseId, returnUrl, locale)}`;

/**
 * The button as HTML: a plain link, without a script. It opens a new tab, because neither the login
 * nor Stripe Checkout can be shown inside another website (ADR 0015).
 */
export const websiteButtonHtml = (link: string, label: string): string =>
  `<a href="${escapeHtml(link)}" target="_blank" rel="noopener" style="${WEBSITE_BUTTON_STYLE}">${escapeHtml(label)}</a>`;
