import { parseWebsiteUrl, websiteButtonHtml, websiteButtonLink, websiteOrigin } from './websiteButton';

describe('website addresses', () => {
  it.each([
    ['example.org', 'https://example.org'],
    [' https://www.example.org/events?id=1 ', 'https://www.example.org'],
    ['http://localhost:3000/page', 'http://localhost:3000'],
  ])('stores %s as %s', (text, origin) => {
    expect(websiteOrigin(text)).toBe(origin);
  });

  it.each(['', 'example', 'javascript:alert(1)', 'ftp://example.org', 'https://user:pw@example.org', 'two words.org'])(
    'refuses "%s"',
    (text) => {
      expect(parseWebsiteUrl(text)).toBeNull();
    }
  );
});

describe('the button', () => {
  it('leads to the buying page in the chosen language, with the way back', () => {
    expect(websiteButtonLink('https://edu.example/', 42, null, 'de')).toBe('https://edu.example/course/42/ticket');
    expect(websiteButtonLink('https://edu.example', 42, 'https://example.org/a?b=1&c=2', 'en')).toBe(
      'https://edu.example/en/course/42/ticket?return=https%3A%2F%2Fexample.org%2Fa%3Fb%3D1%26c%3D2'
    );
  });

  it('is a plain link in a new tab whose texts cannot break out', () => {
    const holder = document.createElement('div');
    holder.innerHTML = websiteButtonHtml('https://edu.example/"><b>', '<i>Buy</i>');
    expect(holder.children).toHaveLength(1);
    const link = holder.querySelector('a');
    expect(link?.target).toBe('_blank');
    expect(link?.rel).toBe('noopener');
    expect(link?.textContent).toBe('<i>Buy</i>');
  });
});
