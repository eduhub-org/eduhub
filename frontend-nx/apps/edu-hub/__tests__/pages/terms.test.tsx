import { TERMS_SECTIONS, termsAsOf, termsHtml } from '@opencampus/legal-texts';
import { render } from '@testing-library/react';
import { useRouter } from 'next/router';

import Terms from '../../pages/terms';

jest.mock('next/router', () => ({ useRouter: jest.fn() }));
jest.mock('../../components/layout/Page', () => ({
  Page: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

const page = (locale: string) => {
  (useRouter as jest.Mock).mockReturnValue({ locale });
  return render(<Terms />).container;
};

const texts = (root: ParentNode, selector: string) =>
  Array.from(root.querySelectorAll(selector)).map((element) => element.textContent);

describe('terms page', () => {
  it.each(['de', 'en'] as const)('says the same as the terms in the mails (%s)', (locale) => {
    const mail = new DOMParser().parseFromString(termsHtml(locale, '/privacy'), 'text/html');
    const container = page(locale);
    expect(texts(container, 'h2')).toEqual(texts(mail, 'h2'));
    // The mail opens with the title, which the page shows as its h1.
    expect(texts(container, 'p')).toEqual(texts(mail, 'p').slice(1));
  });

  it('numbers the sections, links the privacy policy and shows the date', () => {
    const container = page('de');
    expect(texts(container, 'h2')[6]).toBe(`§ 7 ${TERMS_SECTIONS[6].title.de}`);
    expect(container.querySelectorAll('a[href="/privacy"]')).toHaveLength(2);
    expect(container.textContent).toContain(termsAsOf('de'));
  });
});
