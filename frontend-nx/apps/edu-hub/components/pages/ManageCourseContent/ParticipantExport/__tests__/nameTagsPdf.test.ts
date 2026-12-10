import { readFileSync } from 'fs';
import { join } from 'path';
import { PDFDocument } from 'pdf-lib';

import { buildNameTagsPdf, NAME_TAG_FONT_URLS } from '../nameTagsPdf';

const fontFile = (url: string) => new Uint8Array(readFileSync(join(__dirname, '../../../../../public', url)));

describe('buildNameTagsPdf', () => {
  it('builds A4 pages that load back, with umlauts and other Latin letters, team and blank tags', async () => {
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
      instructors: [{ userId: 'u1', firstName: 'Grace', lastName: 'Hopper', roleLine: 'Team', included: true }],
      extraPeople: [{ firstName: 'Øystein', lastName: 'Ærø', roleLine: 'Technik' }],
      blankCount: 7,
      fonts: { regular: fontFile(NAME_TAG_FONT_URLS.regular), bold: fontFile(NAME_TAG_FONT_URLS.bold) },
    });

    const pdf = await PDFDocument.load(bytes);
    // 12 Participants + 2 team + 7 blank tags = 21 tags on 10-tag pages
    expect(pdf.getPageCount()).toBe(3);
    for (const page of pdf.getPages()) {
      const { width, height } = page.getSize();
      // A4 in points
      expect(width).toBeCloseTo(595.28, 1);
      expect(height).toBeCloseTo(841.89, 1);
    }
  });

  it('still builds the PDF for names in scripts the font lacks, rather than failing the whole export', async () => {
    const bytes = await buildNameTagsPdf({
      formatId: 'PLAIN_A4',
      startPosition: 1,
      courseTitle: 'Kurs',
      participants: [
        { firstName: 'Жанна', lastName: 'Иванова', organization: '' },
        { firstName: '王', lastName: '小明', organization: '' },
        { firstName: 'Ana 🎉', lastName: 'Şahin', organization: '' },
      ],
      instructors: [],
      extraPeople: [],
      blankCount: 0,
      fonts: { regular: fontFile(NAME_TAG_FONT_URLS.regular), bold: fontFile(NAME_TAG_FONT_URLS.bold) },
    });

    expect((await PDFDocument.load(bytes)).getPageCount()).toBe(1);
  });
});
