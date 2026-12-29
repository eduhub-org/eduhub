import {
  buildAttendanceListHtml,
  buildCsv,
  escapeHtml,
  exportFileName,
  participantCsvRows,
  toExportParticipants,
} from '../participantExport';

const enrollment = (user: Record<string, unknown>, status = 'REGISTERED') => ({
  status,
  User: { firstName: 'Ada', lastName: 'Lovelace', email: 'ada@example.com', ...user },
});

describe('toExportParticipants', () => {
  it('prefers the linked organization and falls back to the free text', () => {
    const [linked, guest, none] = toExportParticipants([
      enrollment({ Organization: { name: 'opencampus.sh' }, organizationName: 'typed' }),
      enrollment({ Organization: null, organizationName: 'Uni Kiel' }),
      enrollment({}),
    ]);
    expect(linked.organization).toBe('opencampus.sh');
    expect(guest.organization).toBe('Uni Kiel');
    expect(none.organization).toBe('');
  });
});

describe('toExportParticipants: buyer', () => {
  it('names who bought the Ticket when it was someone else (#2337)', () => {
    const [boughtByOther, own] = toExportParticipants([
      { ...enrollment({}), buyerName: 'Bea Buyer', buyerEmail: 'bea@example.com' },
      enrollment({}),
    ]);
    expect(boughtByOther).toMatchObject({ buyerName: 'Bea Buyer', buyerEmail: 'bea@example.com' });
    expect(own).toMatchObject({ buyerName: '', buyerEmail: '' });
  });
});

describe('buildCsv', () => {
  it('starts with a BOM and uses CRLF line endings', () => {
    expect(buildCsv([['a', 'b'], ['c', 'd']], ',')).toBe('﻿a,b\r\nc,d\r\n');
  });

  it('quotes delimiters, quotes and line breaks', () => {
    const csv = buildCsv([['Müller; Söhne', 'say "hi"', 'two\nlines', 'a,b']], ';');
    expect(csv).toBe('﻿"Müller; Söhne";"say ""hi""";"two\nlines";a,b\r\n');
  });

  it('keeps spreadsheet formulas as text', () => {
    const csv = buildCsv([['=HYPERLINK("x")', '+1', '-2', '@SUM(A1)', 'plain']], ',');
    expect(csv).toBe('﻿"\'=HYPERLINK(""x"")",\'+1,\'-2,\'@SUM(A1),plain\r\n');
  });
});

describe('attendance list', () => {
  const participants = toExportParticipants([
    enrollment({ firstName: '<script>', organizationName: 'A & B' }),
  ]);

  it('escapes every value', () => {
    expect(escapeHtml(`<a href="x">'&'</a>`)).toBe('&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;');

    const list = buildAttendanceListHtml({
      courseTitle: 'Event <1>',
      subtitle: 'Monday',
      participants,
      lang: 'en',
      labels: {
        number: 'No.',
        lastName: 'Last name',
        firstName: 'First name',
        organization: 'Organization',
        present: 'Present',
        signature: 'Signature',
        count: '1 participant',
      },
    });
    expect(list).not.toContain('<script>');
    expect(list).toContain('&lt;script&gt;');
    expect(list).toContain('A &amp; B');
    expect(list).toContain('Event &lt;1&gt;');
    expect(list).toContain('Monday · 1 participant');
  });
});

describe('exportFileName', () => {
  it('slugs the course title and appends the date', () => {
    expect(exportFileName('Künstliche Intelligenz: Grundlagen!', 'participants', 'csv', new Date('2026-09-28T10:00:00Z'))).toBe(
      'kunstliche-intelligenz-grundlagen-participants-2026-09-28.csv'
    );
    expect(exportFileName('***', 'participants', 'csv', new Date('2026-09-28T10:00:00Z'))).toBe(
      'course-participants-2026-09-28.csv'
    );
  });
});

describe('participantCsvRows', () => {
  const labels = { lastName: 'Last', firstName: 'First', organization: 'Org', email: 'Email', status: 'Status' };

  it('has the participant columns, then the extra columns such as the Ticket columns', () => {
    const participants = toExportParticipants([
      { ...enrollment({}, 'CONFIRMED'), ticketOptionId: 1, ticketAnswers: { 10: 'Kiel' } },
    ]);
    const extra = [
      { id: 'tier', header: 'Ticket', value: (e: { ticketOptionId?: number | null }) => (e.ticketOptionId === 1 ? 'Student' : '') },
      { id: 'q10', header: 'City', value: (e: { ticketAnswers?: unknown }) => String((e.ticketAnswers as Record<string, string>)[10]) },
    ];

    expect(participantCsvRows(participants, labels, (s) => s.toLowerCase(), extra)).toEqual([
      ['Last', 'First', 'Org', 'Email', 'Status', 'Ticket', 'City'],
      ['Lovelace', 'Ada', '', 'ada@example.com', 'confirmed', 'Student', 'Kiel'],
    ]);
  });
});
