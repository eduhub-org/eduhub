/** @jest-environment node */
import { renderToString } from 'react-dom/server';

import { Footer } from '../Footer';

jest.mock('next-intl', () => ({ useTranslations: () => (key: string) => key }));

describe('Footer', () => {
  // A page built in December and opened in January would otherwise fail to hydrate.
  it('leaves the current year out of the server-rendered page', () => {
    const html = renderToString(<Footer />);
    expect(html).toContain('© 2010');
    expect(html).not.toContain(String(new Date().getFullYear()));
  });
});
