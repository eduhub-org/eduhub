import { NAME_TAG_FORMATS, NameTagPerson, planNameTags, PlannedNameTag } from '../nameTags';

/** Every character is half as wide as the font size: 1 pt = 25.4 / 72 mm. */
const measureText = (text: string, fontSize: number) => text.length * fontSize * 0.5 * (25.4 / 72);

const person = (firstName: string, lastName: string, organization = ''): NameTagPerson => ({
  firstName,
  lastName,
  organization,
});

const people = (count: number) =>
  Array.from({ length: count }, (_, index) => person('Ada', `Lovelace ${String(index).padStart(2, '0')}`));

const plan = (overrides: Partial<Parameters<typeof planNameTags>[0]> = {}) =>
  planNameTags({
    formatId: 'L4785',
    startPosition: 1,
    courseTitle: 'Summer School',
    participants: people(3),
    measureText,
    ...overrides,
  });

const lineOf = (tag: PlannedNameTag, kind: string) => tag.lines.find((line) => line.kind === kind);

describe('planNameTags', () => {
  it('puts 10 tags on each A4 page at the L4785 template positions', () => {
    const { pages, pageWidth, pageHeight, cuttingLines } = plan({ participants: people(12) });

    expect([pageWidth, pageHeight]).toEqual([210, 297]);
    expect(cuttingLines).toBe(false);
    expect(pages.map((page) => page.tags.length)).toEqual([10, 2]);

    const boxes = pages[0].tags.map(({ position, x, y, width, height }) => ({ position, x, y, width, height }));
    expect(boxes[0]).toEqual({ position: 1, x: 17.5, y: 13.5, width: 80, height: 50 });
    expect(boxes[1]).toEqual({ position: 2, x: 112.5, y: 13.5, width: 80, height: 50 });
    expect(boxes[2]).toEqual({ position: 3, x: 17.5, y: 68.5, width: 80, height: 50 });
    expect(boxes[9]).toEqual({ position: 10, x: 112.5, y: 233.5, width: 80, height: 50 });
    expect(pages[1].tags[0].position).toBe(1);
  });

  it('puts 10 tags of 90 x 55 mm on plain A4 with cutting lines, edge to edge', () => {
    const { pages, cuttingLines } = plan({ formatId: 'PLAIN_A4', participants: people(11) });

    expect(cuttingLines).toBe(true);
    expect(pages.map((page) => page.tags.length)).toEqual([10, 1]);
    const [first, second, third] = pages[0].tags;
    expect(first).toMatchObject({ x: 15, y: 11, width: 90, height: 55 });
    expect(second).toMatchObject({ x: 105, y: 11 });
    expect(third).toMatchObject({ x: 15, y: 66 });
    expect(pages[0].tags[9]).toMatchObject({ x: 105, y: 231 });
  });

  it('leaves positions before the start position empty and continues on the next page', () => {
    const { pages } = plan({ startPosition: 9, participants: people(3) });

    expect(pages).toHaveLength(2);
    expect(pages[0].tags.map((tag) => tag.position)).toEqual([9, 10]);
    expect(pages[0].tags[0]).toMatchObject({ x: 17.5, y: 233.5 });
    expect(pages[1].tags.map((tag) => tag.position)).toEqual([1]);
  });

  it('ignores the start position on plain paper', () => {
    const { pages } = plan({ formatId: 'PLAIN_A4', startPosition: 9, participants: people(3) });
    expect(pages[0].tags.map((tag) => tag.position)).toEqual([1, 2, 3]);
  });

  it('keeps the start position within the sheet', () => {
    expect(plan({ startPosition: 0 }).pages[0].tags[0].position).toBe(1);
    expect(plan({ startPosition: 42, participants: people(1) }).pages[0].tags[0].position).toBe(10);
  });

  it('orders Participants A-Z by last name, then first name, with umlauts in place', () => {
    const { pages } = plan({
      participants: [person('Zoë', 'Zander'), person('Ben', 'Ähren'), person('Ada', 'Adler'), person('Aaron', 'Adler')],
    });
    const names = pages[0].tags.map((tag) => `${lineOf(tag, 'firstName')?.text} ${lineOf(tag, 'lastName')?.text}`);
    expect(names).toEqual(['Aaron Adler', 'Ada Adler', 'Ben Ähren', 'Zoë Zander']);
  });

  it('shows first name (large), last name, organization and the course title (small)', () => {
    const [tag] = plan({ participants: [person('Jürgen', 'Müller', 'Uni Kiel')] }).pages[0].tags;

    expect(tag.lines.map((line) => [line.kind, line.text])).toEqual([
      ['firstName', 'Jürgen'],
      ['lastName', 'Müller'],
      ['organization', 'Uni Kiel'],
      ['courseTitle', 'Summer School'],
    ]);
    const size = (kind: string) => lineOf(tag, kind)?.fontSize ?? 0;
    expect(size('firstName')).toBeGreaterThan(size('lastName'));
    expect(size('lastName')).toBeGreaterThan(size('courseTitle'));
    expect(lineOf(tag, 'firstName')?.bold).toBe(true);

    const baselines = tag.lines.map((line) => line.y);
    expect([...baselines].sort((a, b) => a - b)).toEqual(baselines);
    for (const line of tag.lines) {
      expect(line.y).toBeGreaterThan(tag.y);
      expect(line.y).toBeLessThan(tag.y + tag.height);
    }
  });

  it('leaves out the organization line when there is none', () => {
    const [tag] = plan({ participants: [person('Ada', 'Lovelace')] }).pages[0].tags;
    expect(tag.lines.map((line) => line.kind)).toEqual(['firstName', 'lastName', 'courseTitle']);
  });

  it('shrinks over-long names to fit the tag instead of cutting them off', () => {
    const longName = 'Maximiliane-Friederike-Charlotte';
    const [short, long] = plan({
      participants: [
        person('Ada', 'Lovelace'),
        person(longName, 'Zylinski', 'Christian-Albrechts-Universität zu Kiel'),
      ],
    }).pages[0].tags;

    const longFirst = lineOf(long, 'firstName');
    expect(longFirst?.text).toBe(longName);
    expect(longFirst?.fontSize).toBeLessThan(lineOf(short, 'firstName')?.fontSize ?? 0);

    for (const tag of [short, long]) {
      for (const line of tag.lines) {
        const width = measureText(line.text, line.fontSize);
        expect(line.x).toBeGreaterThanOrEqual(tag.x);
        expect(line.x + width).toBeLessThanOrEqual(tag.x + tag.width);
      }
    }
  });

  it('centres each line on its tag', () => {
    const [tag] = plan({ participants: [person('Ada', 'Lovelace')] }).pages[0].tags;
    for (const line of tag.lines) {
      const width = measureText(line.text, line.fontSize);
      expect(line.x + width / 2).toBeCloseTo(tag.x + tag.width / 2);
    }
  });

  it('returns no pages without Participants', () => {
    expect(plan({ participants: [] }).pages).toEqual([]);
  });

  it('describes every format as data', () => {
    for (const format of Object.values(NAME_TAG_FORMATS)) {
      const usedWidth = format.marginLeft + format.columns * format.tagWidth + (format.columns - 1) * format.gapX;
      const usedHeight = format.marginTop + format.rows * format.tagHeight + (format.rows - 1) * format.gapY;
      expect(usedWidth).toBeLessThanOrEqual(format.pageWidth);
      expect(usedHeight).toBeLessThanOrEqual(format.pageHeight);
    }
  });
});
