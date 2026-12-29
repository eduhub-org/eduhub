import { act, fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';

import { WebsiteButton } from '../WebsiteButton';

// The English texts, so the tests name what people see.
jest.mock('next-intl', () => {
  const texts = jest.requireActual('../../../../../locales/en.json');
  const read = (path: string) => path.split('.').reduce((node, key) => node?.[key], texts);
  return {
    useLocale: () => 'en',
    useTranslations: (namespace = '') => (key: string, values: Record<string, string> = {}) =>
      String(read([namespace, key].filter(Boolean).join('.'))).replace(/\{(\w+)\}/g, (_, name) => values[name]),
  };
});

const writeText = jest.fn();
Object.assign(navigator, { clipboard: { writeText } });

const show = (props: Partial<React.ComponentProps<typeof WebsiteButton>> = {}) =>
  render(
    <WebsiteButton
      courseId={42}
      published
      purpose="buy"
      allowedReturnOrigins={['https://example.org']}
      {...props}
    />
  );
const enterPage = (value: string) =>
  fireEvent.change(screen.getByLabelText(/Address of the page/), { target: { value } });

beforeEach(() => writeText.mockReset().mockResolvedValue(undefined));

describe('WebsiteButton', () => {
  it('copies the button in the chosen language', async () => {
    show();
    expect(screen.getByRole('link', { name: 'Buy ticket' })).toHaveAttribute(
      'href',
      expect.stringMatching(/\/en\/course\/42\/ticket$/)
    );
    fireEvent.change(screen.getByLabelText('Language'), { target: { value: 'de' } });
    fireEvent.click(screen.getByRole('button', { name: 'Copy button code' }));
    expect(await screen.findByText('Code copied.')).toBeInTheDocument();
    expect(writeText).toHaveBeenCalledWith(expect.stringMatching(/^<a href="[^"]*(?<!\/en)\/course\/42\/ticket".*Ticket kaufen<\/a>$/));
  });

  it('copies only the link, with the way back to an allowed website', async () => {
    show();
    enterPage('example.org/event');
    expect(screen.getByText(/shows a link back to https:\/\/example\.org/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Copy link only' }));
    expect(await screen.findByText('Link copied.')).toBeInTheDocument();
    expect(writeText).toHaveBeenCalledWith(expect.stringMatching(/ticket\?return=https%3A%2F%2Fexample\.org%2Fevent$/));
  });

  it('says when a website is not allowed yet, and copies nothing with an invalid address', () => {
    show();
    enterPage('https://www.example.org');
    expect(screen.getByText(/is not allowed for this program yet/)).toBeInTheDocument();
    enterPage('nonsense');
    expect(screen.getByText(/Enter a web address/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Copy button code' })).toBeDisabled();
  });

  it('says that the button waits for publishing', () => {
    show({ published: false, purpose: 'apply' });
    expect(screen.getByText(/only works once/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Apply now' })).toBeInTheDocument();
  });

  it('does not call new code copied when copying ends after a change', async () => {
    let finish = () => undefined as void;
    writeText.mockReturnValue(new Promise<void>((resolve) => (finish = resolve)));
    show();
    fireEvent.click(screen.getByRole('button', { name: 'Copy button code' }));
    fireEvent.change(screen.getByLabelText('Language'), { target: { value: 'de' } });
    await act(async () => finish());
    expect(screen.queryByText('Code copied.')).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Language'), { target: { value: 'en' } });
    expect(screen.getByText('Code copied.')).toBeInTheDocument();
  });

  it('says when copying failed', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    writeText.mockRejectedValue(new Error('denied'));
    show();
    fireEvent.click(screen.getByRole('button', { name: 'Copy button code' }));
    expect(await screen.findByText(/Copying failed/)).toBeInTheDocument();
  });
});
