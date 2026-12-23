import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { applyConditionalBlocks } from '../../lib/conditionalBlocks.js';

/**
 * The two texts the migration puts into the shipped REFUND_FAILED_ORGANIZER mail (issue #2368):
 * what the organizers read when the refund can be tried again in EduHub, and when it can't.
 */
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const sql = fs.readFileSync(path.join(ROOT, 'backend/migrations/default/1798020000000_retry_failed_refunds/up.sql'), 'utf8');
const texts = [...sql.matchAll(/'(\[#if:RetryInEduHub\](?:[^']|'')*)'/g)].map((match) => match[1].replaceAll("''", "'"));
const locale = (language) => JSON.parse(fs.readFileSync(path.join(ROOT, `frontend-nx/apps/edu-hub/locales/${language}.json`), 'utf8'));

describe.each([
  ['de', 0, /lässt sich diese Erstattung nicht erneut versuchen/],
  ['en', 1, /can't be tried again in EduHub/],
])('the shipped mail about a failed refund (%s)', (language, index, settleByHand) => {
  const button = locale(language).manageCourse.failed_refund.retry;

  it('tells organizers to try again, with the label of the button', () => {
    const text = applyConditionalBlocks(texts[index], { RetryInEduHub: true, SettleByHand: false });
    expect(text).toContain(`<strong>${button}</strong>`);
    expect(text).not.toMatch(settleByHand);
    expect(text).not.toMatch(/\[[#/]if/);
  });

  it('does not offer it when it is not possible', () => {
    const text = applyConditionalBlocks(texts[index], { RetryInEduHub: false, SettleByHand: true });
    expect(text).toMatch(settleByHand);
    expect(text).not.toContain(button);
    expect(text).not.toMatch(/\[[#/]if/);
  });
});
