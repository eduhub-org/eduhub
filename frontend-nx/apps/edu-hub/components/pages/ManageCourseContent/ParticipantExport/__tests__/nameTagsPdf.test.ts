import { readFileSync } from 'fs';
import { join } from 'path';
import { PDFDocument } from 'pdf-lib';

import { buildNameTagsPdf, NAME_TAG_FONT_URLS } from '../nameTagsPdf';

const fontFile = (url: string) => new Uint8Array(readFileSync(join(__dirname, '../../../../../public', url)));

describe('buildNameTagsPdf', () => {
  it('builds A4 pages that load back, with umlauts and other Latin letters', async () => {
    const participants = Array.from({ length: 12 }, (_, index) => ({
      firstName: index === 0 ? 'Zoë-Łucja' : 'Jürgen',
      lastName: `Müller-Øresund ${index}`,
      organization: index % 2 ? 'Christian-Albrechts-Universität zu Kiel' : '',
    }));

    const bytes = await buildNameTagsPdf({
      formatId: 'L4785',
      startPosition: 1,
      courseTitle: 'Sommerakademie: Künstliche Intelligenz',
      participants,
      fonts: { regular: fontFile(NAME_TAG_FONT_URLS.regular), bold: fontFile(NAME_TAG_FONT_URLS.bold) },
    });

    const pdf = await PDFDocument.load(bytes);
    expect(pdf.getPageCount()).toBe(2);
    for (const page of pdf.getPages()) {
      const { width, height } = page.getSize();
      // A4 in points
      expect(width).toBeCloseTo(595.28, 1);
      expect(height).toBeCloseTo(841.89, 1);
    }
  });
});
