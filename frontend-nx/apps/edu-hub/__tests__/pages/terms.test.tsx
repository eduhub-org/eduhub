import fs from 'node:fs';
import path from 'node:path';
import { render } from '@testing-library/react';
import { useRouter } from 'next/router';

import Terms from '../../pages/terms';

jest.mock('next/router', () => ({ useRouter: jest.fn() }));
jest.mock('../../components/layout/Page', () => ({
  Page: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

/**
 * The default APPLICATION_RECEIVED_PAID mail holds a German copy of the terms (issue #2369). It lives
 * in the database, so its § 7 is rebuilt here: the template as shipped, then the migration that
 * changed § 7. A later migration that changes § 7 of this mail belongs into this test as well.
 */
const migration = (name: string) =>
  fs.readFileSync(path.join(__dirname, '../../../../../backend/migrations/default', name, 'up.sql'), 'utf8');

const shippedMail = () => {
  const [, mail] = migration('1769769305473_add_paid_email_templates').split("\n  'APPLICATION_RECEIVED_PAID',\n");
  return mail.slice(0, mail.indexOf('</html>'));
};

const mailWithWithdrawal = () => {
  const sql = migration('1798030000000_application_received_paid_mail_withdrawing_an_application');
  const [, replacement] = sql.match(/"section",\s*'([^']*)'/) ?? [];
  const [, shippedSection] = sql.match(/VALUES \(\s*'([^']*)'/) ?? [];
  // Postgres writes the groups as \1, JavaScript as $1.
  return shippedMail().replace(new RegExp(shippedSection), replacement.replace(/\\(\d)/g, '$$$1'));
};

/** The text of every element between the heading of § 7 and the next one. */
const cancellationSection = (root: ParentNode) => {
  const heading = Array.from(root.querySelectorAll('h2')).find((h2) => h2.textContent?.startsWith('§ 7'));
  const paragraphs: string[] = [];
  for (let next = heading?.nextElementSibling; next && next.tagName !== 'H2'; next = next.nextElementSibling) {
    paragraphs.push(next.textContent ?? '');
  }
  return paragraphs;
};

const mailSection = (html: string) => cancellationSection(new DOMParser().parseFromString(html, 'text/html'));

const pageSection = (locale: string) => {
  (useRouter as jest.Mock).mockReturnValue({ locale });
  return cancellationSection(render(<Terms />).container);
};

describe('§ 7 of the terms', () => {
  it('says the same on the terms page and in the mail about a paid application', () => {
    const page = pageSection('de');
    expect(page[0]).toContain('kostenfrei zurückziehen');
    expect(mailSection(mailWithWithdrawal())).toEqual(page);
  });

  it('keeps the rules for cancelling after acceptance as they were shipped', () => {
    const shipped = mailSection(shippedMail());
    expect(shipped).toHaveLength(3);
    expect(pageSection('de').slice(-3)).toEqual(shipped);
  });

  it('has the same paragraphs in English', () => {
    const page = pageSection('en');
    expect(page).toHaveLength(pageSection('de').length);
    expect(page[0]).toContain('withdraw their application free of charge');
    expect(page.slice(-3)).toEqual([
      'Free cancellation is possible up to 14 days before the start of the offering.',
      'For later cancellations, there is no right to a refund unless there is an important reason (e.g., illness).',
      'If cancelled by the provider, the participation fee will be fully refunded.',
    ]);
  });
});
