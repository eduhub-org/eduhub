/**
 * Plans the Name Tags of a course on A4 sheets: which person lands at which
 * position, and where each text line sits at which font size. Pure, so the
 * layout is tested without a PDF; `nameTagsPdf.ts` only draws the result.
 *
 * All lengths are in millimetres from the top-left corner of the page; font
 * sizes are in points.
 */

export type NameTagFormatId = 'L4785' | 'PLAIN_A4';

export interface NameTagFormat {
  id: NameTagFormatId;
  pageWidth: number;
  pageHeight: number;
  tagWidth: number;
  tagHeight: number;
  columns: number;
  rows: number;
  /** Left edge of the first column. */
  marginLeft: number;
  /** Top edge of the first row. */
  marginTop: number;
  /** Space between two columns. */
  gapX: number;
  /** Space between two rows. */
  gapY: number;
  /** Pre-cut label sheet: the Organizer may start at any position to use up a partly used sheet. */
  labelSheet: boolean;
  /** Dashed lines round each tag, for cutting plain paper. */
  cuttingLines: boolean;
}

export const NAME_TAG_FORMATS: Record<NameTagFormatId, NameTagFormat> = {
  /**
   * Avery Zweckform L4785 name badge labels, 80 x 50 mm, 2 x 5 per A4 sheet;
   * L4786, L4787 and J4785 share the die cut.
   *
   * Source: Avery's Word template for L4785
   * (https://www.avery.ae/sites/avery.ae/files/avery_importer/template/files/Avery_L4785_WordTemplate.doc,
   * linked from https://www.avery.ae/template-l4785). Its table has 80 mm
   * columns with a 15 mm gap and 50 mm rows with 5 mm spacer rows; the page
   * margins put the first label's corner at 17.67 mm from the left and
   * 13.42 mm from the top. That is the sheet's block of 175 x 270 mm centred
   * on A4 (17.5 / 13.5 mm) within the template's 0.2 mm rounding, so we use
   * the centred values. gLabels' template (avery-iso-templates.xml) has the
   * same pitch, at 18 / 13 mm.
   */
  L4785: {
    id: 'L4785',
    pageWidth: 210,
    pageHeight: 297,
    tagWidth: 80,
    tagHeight: 50,
    columns: 2,
    rows: 5,
    marginLeft: 17.5,
    marginTop: 13.5,
    gapX: 15,
    gapY: 5,
    labelSheet: true,
    cuttingLines: false,
  },
  /** Plain paper cut into 90 x 55 mm inserts for clip-on badge holders, centred on A4. */
  PLAIN_A4: {
    id: 'PLAIN_A4',
    pageWidth: 210,
    pageHeight: 297,
    tagWidth: 90,
    tagHeight: 55,
    columns: 2,
    rows: 5,
    marginLeft: 15,
    marginTop: 11,
    gapX: 0,
    gapY: 0,
    labelSheet: false,
    cuttingLines: true,
  },
};

export const NAME_TAG_FORMAT_IDS = Object.keys(NAME_TAG_FORMATS) as NameTagFormatId[];

export const isNameTagFormatId = (value: unknown): value is NameTagFormatId =>
  typeof value === 'string' && (NAME_TAG_FORMAT_IDS as string[]).includes(value);

export const tagsPerPage = (format: NameTagFormat): number => format.columns * format.rows;

/** First and last name as one, without stray spaces when one is missing. */
export const fullName = ({ firstName, lastName }: { firstName: string; lastName: string }): string =>
  `${firstName} ${lastName}`.trim();

export interface NameTagPerson {
  firstName: string;
  lastName: string;
  organization: string;
  /** Lets an instructor who is also a Participant get only one Name Tag. */
  userId?: string;
}

/** A course instructor, listed automatically; the Organizer edits the Role Line or leaves them out. */
export interface NameTagInstructor {
  userId: string;
  firstName: string;
  lastName: string;
  roleLine: string;
  included: boolean;
}

/** Someone the Organizer typed in who gets a Name Tag without being a Participant. */
export interface NameTagExtraPerson {
  firstName: string;
  lastName: string;
  /** What they do at the event, or their organization; may be empty. */
  roleLine: string;
}

/** Width of `text` in mm at `fontSize` pt, from the font that will draw it. */
export type MeasureText = (text: string, fontSize: number, bold: boolean) => number;

export interface NameTagPlanInput {
  formatId: NameTagFormatId;
  /** First position (1-based) to print on the first sheet; label sheets only. */
  startPosition: number;
  courseTitle: string;
  participants: NameTagPerson[];
  instructors?: NameTagInstructor[];
  extraPeople?: NameTagExtraPerson[];
  /** Name Tags with only the course title, for walk-ins to write on. */
  blankCount?: number;
  measureText: MeasureText;
  /** Collation for the A-Z order. */
  locale?: string;
}

export type NameTagLineKind = 'firstName' | 'lastName' | 'organization' | 'roleLine' | 'courseTitle';

export interface NameTagLine {
  kind: NameTagLineKind;
  text: string;
  fontSize: number;
  bold: boolean;
  /** Left end of the text. */
  x: number;
  /** Baseline. */
  y: number;
}

export interface PlannedNameTag {
  /** 1-based position on its page, row by row. */
  position: number;
  x: number;
  y: number;
  width: number;
  height: number;
  lines: NameTagLine[];
}

export interface NameTagPage {
  tags: PlannedNameTag[];
}

export interface NameTagPlan {
  pageWidth: number;
  pageHeight: number;
  cuttingLines: boolean;
  pages: NameTagPage[];
}

/** Millimetres per typographic point. */
export const MM_PER_PT = 25.4 / 72;
const PADDING_X = 5;
/** Baseline of the course title above the tag's bottom edge. */
const COURSE_TITLE_BOTTOM = 4;
/** Space kept free above the course title for the name block. */
const COURSE_TITLE_SPACE = 9;
const LINE_HEIGHT = 1.15;
/** Share of the line height above the baseline. */
const ASCENT = 0.8;

const LINE_STYLES: Record<NameTagLineKind, { fontSize: number; bold: boolean; spaceBefore: number }> = {
  firstName: { fontSize: 22, bold: true, spaceBefore: 0 },
  lastName: { fontSize: 14, bold: false, spaceBefore: 1 },
  organization: { fontSize: 11, bold: false, spaceBefore: 3 },
  roleLine: { fontSize: 11, bold: false, spaceBefore: 3 },
  courseTitle: { fontSize: 7, bold: false, spaceBefore: 0 },
};

/** The style's size, or smaller if the text would not fit the width. */
const fittingFontSize = (text: string, kind: NameTagLineKind, maxWidth: number, measureText: MeasureText) => {
  const { fontSize, bold } = LINE_STYLES[kind];
  const width = measureText(text, fontSize, bold);
  return width <= maxWidth ? fontSize : fontSize * (maxWidth / width);
};

/** What one Name Tag says above the course title; a blank tag says nothing. */
interface TagText {
  firstName: string;
  lastName: string;
  thirdLine: string;
  thirdLineKind: 'organization' | 'roleLine';
}

const BLANK: TagText = { firstName: '', lastName: '', thirdLine: '', thirdLineKind: 'organization' };

const layoutTag = (
  box: Omit<PlannedNameTag, 'lines'>,
  person: TagText,
  courseTitle: string,
  measureText: MeasureText
): PlannedNameTag => {
  const maxWidth = box.width - 2 * PADDING_X;
  const centred = (kind: NameTagLineKind, text: string, y: number, fontSize: number): NameTagLine => {
    const { bold } = LINE_STYLES[kind];
    return { kind, text, fontSize, bold, x: box.x + (box.width - measureText(text, fontSize, bold)) / 2, y };
  };

  const block = (
    [
      ['firstName', person.firstName],
      ['lastName', person.lastName],
      [person.thirdLineKind, person.thirdLine],
    ] as [NameTagLineKind, string][]
  )
    .map(([kind, text]) => [kind, text.trim()] as const)
    .filter(([, text]) => text !== '')
    .map(([kind, text]) => ({ kind, text, fontSize: fittingFontSize(text, kind, maxWidth, measureText) }));

  const lineHeight = (fontSize: number) => fontSize * MM_PER_PT * LINE_HEIGHT;
  const blockHeight = block.reduce(
    (sum, line, index) => sum + (index === 0 ? 0 : LINE_STYLES[line.kind].spaceBefore) + lineHeight(line.fontSize),
    0
  );

  // The name block is centred in the space above the course title.
  let top = box.y + (box.height - COURSE_TITLE_SPACE - blockHeight) / 2;
  const lines = block.map((line, index) => {
    if (index > 0) top += LINE_STYLES[line.kind].spaceBefore;
    const baseline = top + lineHeight(line.fontSize) * ASCENT;
    top += lineHeight(line.fontSize);
    return centred(line.kind, line.text, baseline, line.fontSize);
  });

  const title = courseTitle.trim();
  if (title) {
    lines.push(
      centred(
        'courseTitle',
        title,
        box.y + box.height - COURSE_TITLE_BOTTOM,
        fittingFontSize(title, 'courseTitle', maxWidth, measureText)
      )
    );
  }

  return { ...box, lines };
};

export const planNameTags = ({
  formatId,
  startPosition,
  courseTitle,
  participants,
  instructors = [],
  extraPeople = [],
  blankCount = 0,
  measureText,
  locale = 'de',
}: NameTagPlanInput): NameTagPlan => {
  const format = NAME_TAG_FORMATS[formatId];
  const perPage = tagsPerPage(format);
  const firstIndex = format.labelSheet ? Math.min(Math.max(Math.round(startPosition) || 1, 1), perPage) - 1 : 0;

  const collator = new Intl.Collator(locale, { sensitivity: 'base' });
  const participantTags: TagText[] = [...participants]
    .sort((a, b) => collator.compare(a.lastName, b.lastName) || collator.compare(a.firstName, b.firstName))
    .map(({ firstName, lastName, organization }) => ({
      firstName,
      lastName,
      thirdLine: organization,
      thirdLineKind: 'organization',
    }));

  // Nobody gets two tags: a Participant's tag wins over their team tag, and an
  // instructor listed twice gets one.
  const taken = new Set(participants.map((p) => p.userId).filter(Boolean));
  const teamTags: TagText[] = [
    ...instructors.filter(({ included, userId }) => {
      if (!included || taken.has(userId)) return false;
      taken.add(userId);
      return true;
    }),
    ...extraPeople.filter(({ firstName, lastName }) => `${firstName}${lastName}`.trim() !== ''),
  ].map(({ firstName, lastName, roleLine }) => ({ firstName, lastName, thirdLine: roleLine, thirdLineKind: 'roleLine' }));

  const blanks: TagText[] = Array.from({ length: Math.max(0, Math.round(blankCount) || 0) }, () => BLANK);

  // Participants A-Z, then the team in the Organizer's order, then blank tags.
  const ordered = [...participantTags, ...teamTags, ...blanks];

  const pages: NameTagPage[] = [];
  ordered.forEach((person, index) => {
    const slot = firstIndex + index;
    const pageIndex = Math.floor(slot / perPage);
    const positionIndex = slot % perPage;
    const column = positionIndex % format.columns;
    const row = Math.floor(positionIndex / format.columns);

    if (!pages[pageIndex]) pages[pageIndex] = { tags: [] };
    pages[pageIndex].tags.push(
      layoutTag(
        {
          position: positionIndex + 1,
          x: format.marginLeft + column * (format.tagWidth + format.gapX),
          y: format.marginTop + row * (format.tagHeight + format.gapY),
          width: format.tagWidth,
          height: format.tagHeight,
        },
        person,
        courseTitle,
        measureText
      )
    );
  });

  return { pageWidth: format.pageWidth, pageHeight: format.pageHeight, cuttingLines: format.cuttingLines, pages };
};
