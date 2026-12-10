/**
 * Draws the Name Tags planned by `planNameTags` into a PDF with exact sizes,
 * built on the Organizer's device. Kept apart from the planning so pdf-lib is
 * only loaded when someone downloads Name Tags.
 */
import fontkit from '@pdf-lib/fontkit';
import { PDFDocument, PDFFont, rgb } from 'pdf-lib';

import { NameTagLineKind, NameTagPlanInput, planNameTags } from './nameTags';

/**
 * Static cuts of the app's font: the standard PDF fonts can't encode most
 * Latin letters beyond German, and pdf-lib can't subset variable fonts.
 */
export const NAME_TAG_FONT_URLS = {
  regular: '/fonts/plus-jakarta-sans/PlusJakartaSans-Regular.ttf',
  bold: '/fonts/plus-jakarta-sans/PlusJakartaSans-Bold.ttf',
};

export interface NameTagFonts {
  regular: Uint8Array | ArrayBuffer;
  bold: Uint8Array | ArrayBuffer;
}

const PT_PER_MM = 72 / 25.4;
const MM_PER_PT = 1 / PT_PER_MM;

const LINE_COLORS: Record<NameTagLineKind, ReturnType<typeof rgb>> = {
  firstName: rgb(0, 0, 0),
  lastName: rgb(0, 0, 0),
  organization: rgb(0.2, 0.2, 0.2),
  roleLine: rgb(0.2, 0.2, 0.2),
  courseTitle: rgb(0.4, 0.4, 0.4),
};

export const buildNameTagsPdf = async ({
  fonts,
  ...input
}: Omit<NameTagPlanInput, 'measureText'> & { fonts: NameTagFonts }): Promise<Uint8Array> => {
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  pdf.setTitle(input.courseTitle);
  const regular = await pdf.embedFont(fonts.regular, { subset: true });
  const bold = await pdf.embedFont(fonts.bold, { subset: true });
  const fontFor = (isBold: boolean): PDFFont => (isBold ? bold : regular);

  const plan = planNameTags({
    ...input,
    measureText: (text, fontSize, isBold) => fontFor(isBold).widthOfTextAtSize(text, fontSize) * MM_PER_PT,
  });

  // PDF coordinates run in points from the bottom-left corner.
  const toX = (mm: number) => mm * PT_PER_MM;
  const toY = (mm: number) => (plan.pageHeight - mm) * PT_PER_MM;

  for (const { tags } of plan.pages) {
    const page = pdf.addPage([plan.pageWidth * PT_PER_MM, plan.pageHeight * PT_PER_MM]);
    for (const tag of tags) {
      if (plan.cuttingLines) {
        page.drawRectangle({
          x: toX(tag.x),
          y: toY(tag.y + tag.height),
          width: tag.width * PT_PER_MM,
          height: tag.height * PT_PER_MM,
          borderColor: rgb(0.6, 0.6, 0.6),
          borderWidth: 0.5,
          borderDashArray: [3, 3],
        });
      }
      for (const line of tag.lines) {
        page.drawText(line.text, {
          x: toX(line.x),
          y: toY(line.y),
          size: line.fontSize,
          font: fontFor(line.bold),
          color: LINE_COLORS[line.kind],
        });
      }
    }
  }

  return pdf.save();
};

export const loadNameTagFonts = async (): Promise<NameTagFonts> => {
  const load = async (url: string) => {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Font ${url} could not be loaded`);
    return response.arrayBuffer();
  };
  const [regular, bold] = await Promise.all([load(NAME_TAG_FONT_URLS.regular), load(NAME_TAG_FONT_URLS.bold)]);
  return { regular, bold };
};
