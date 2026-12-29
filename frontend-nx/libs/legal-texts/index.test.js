import assert from 'node:assert/strict';
import { test } from 'node:test';

import { TERMS_SECTIONS, termsHtml } from './index.js';

test('every heading and paragraph exists in both languages', () => {
  for (const { title, paragraphs } of TERMS_SECTIONS) {
    for (const text of [title, ...paragraphs.map((paragraph) => paragraph.text)]) {
      assert.ok(text.de.trim() && text.en.trim(), text.de || text.en);
    }
  }
});

test('the paragraphs that name another section point to the right one', () => {
  assert.equal(TERMS_SECTIONS[2].title.en, 'Contract Formation and Parties');
  assert.match(TERMS_SECTIONS[6].title.en, /Cancellation/);
  assert.match(TERMS_SECTIONS[7].title.en, /Participation/);
});

test('the mail HTML holds every section, escaped, with links and the date', () => {
  const html = termsHtml('de', 'https://example.org/privacy');
  assert.equal(html.match(/<h2>/g)?.length, TERMS_SECTIONS.length);
  assert.ok(html.includes('<h2>§ 8 Teilnahme &amp; Ausschluss</h2>'));
  assert.ok(html.includes('<a href="https://example.org/privacy">Datenschutzerklärung</a>'));
  assert.ok(!html.includes('[['));
  assert.match(html, /<p>Stand: \d+\. \S+ \d{4}<\/p>$/);
});

test('German uses the informal form', () => {
  assert.doesNotMatch(termsHtml('de', ''), /\b(Ihr|Ihnen|Ihre[mnrs]?)\b|\bSie (haben|müssen)\b/);
});
