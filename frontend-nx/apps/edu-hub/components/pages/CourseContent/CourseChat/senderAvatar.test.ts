import { avatarColorClass, initials } from './senderAvatar';

describe('initials', () => {
  it('takes the first letters of the first and last name', () => {
    expect(initials('Lena Schmidt')).toBe('LS');
    expect(initials('Mira van der Berg')).toBe('MB');
  });

  it('uses one letter for a single name', () => {
    expect(initials('mira')).toBe('M');
  });

  it('splits a Matrix id without display name at dots', () => {
    expect(initials('@lena.schmidt.ab12')).toBe('LA');
  });

  it('falls back to a question mark', () => {
    expect(initials('  ')).toBe('?');
  });
});

describe('avatarColorClass', () => {
  it('gives the same sender the same colour', () => {
    expect(avatarColorClass('@a:example.org')).toBe(avatarColorClass('@a:example.org'));
  });
});
