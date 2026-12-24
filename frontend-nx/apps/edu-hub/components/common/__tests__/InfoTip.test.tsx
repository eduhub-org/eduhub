import { fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';

import { InfoTip } from '../InfoTip';

const BUTTON = 44;

/** Where the open tip lies on a screen this wide, with the (i) starting at `buttonLeft`. */
const openAt = (buttonLeft: number, screenWidth: number) => {
  jest.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(screenWidth);
  jest
    .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
    .mockReturnValue({ left: buttonLeft, width: BUTTON } as DOMRect);
  render(<InfoTip text="Bring your student ID" label="More about Student" />);
  fireEvent.click(screen.getByRole('button', { name: 'More about Student' }));
  const { left, width } = screen.getByRole('tooltip').style;
  return { left: buttonLeft + parseFloat(left), right: buttonLeft + parseFloat(left) + parseFloat(width) };
};

describe('InfoTip', () => {
  afterEach(() => jest.restoreAllMocks());

  it('is centred below the (i) where there is room', () => {
    expect(openAt(500, 1200)).toEqual({ left: 394, right: 650 });
  });

  it.each([
    ['right', 270, 390],
    ['left', 60, 390],
    ['both', 100, 240],
  ])('stays on the screen at the edge: %s', (_, buttonLeft, screenWidth) => {
    const { left, right } = openAt(buttonLeft, screenWidth);
    expect(left).toBeGreaterThanOrEqual(8);
    expect(right).toBeLessThanOrEqual(screenWidth - 8);
  });
});
