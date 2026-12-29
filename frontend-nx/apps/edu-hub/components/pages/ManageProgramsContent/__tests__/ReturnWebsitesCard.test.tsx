import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';

import { ReturnWebsitesCard } from '../ReturnWebsitesCard';

// The English texts, so the tests name what people see.
jest.mock('next-intl', () => {
  const texts = jest.requireActual('../../../../locales/en.json');
  const read = (path: string) => path.split('.').reduce((node, key) => node?.[key], texts);
  return {
    useLocale: () => 'en',
    useTranslations: (namespace = '') => (key: string, values: Record<string, string> = {}) =>
      String(read([namespace, key].filter(Boolean).join('.'))).replace(/\{(\w+)\}/g, (_, name) => values[name]),
  };
});

const mockUpdate = jest.fn();
jest.mock('../../../../hooks/authedMutation', () => ({ useFlexibleMutation: () => [mockUpdate, {}] }));

const add = (text: string) => {
  const input = screen.getByLabelText('Allowed websites');
  fireEvent.change(input, { target: { value: text } });
  fireEvent.keyDown(input, { key: 'Enter' });
};

const stored = ['https://example.org'];
beforeEach(() => {
  mockUpdate.mockReset().mockResolvedValue({ data: {} });
  render(
    <ReturnWebsitesCard programId={3} origins={stored} />
  );
});

describe('ReturnWebsitesCard', () => {
  it('stores a website as its origin', async () => {
    add('www.example.com/events');
    await waitFor(() =>
      expect(mockUpdate).toHaveBeenCalledWith({
        variables: { id: 3, tags: '{"https://example.org","https://www.example.com"}' },
      })
    );
    expect(mockUpdate).toHaveBeenCalledTimes(1);
  });

  it('takes no further change while one is being saved', async () => {
    let finish = () => undefined as void;
    mockUpdate.mockReturnValue(new Promise((resolve) => (finish = () => resolve({ data: {} }))));
    add('example.com');
    await waitFor(() => expect(screen.getByLabelText('Allowed websites')).toHaveAttribute('readonly'));
    expect(screen.queryByTestId('CancelIcon')).not.toBeInTheDocument();
    await act(async () => finish());
    expect(screen.getByLabelText('Allowed websites')).not.toHaveAttribute('readonly');
    expect(screen.getAllByTestId('CancelIcon')).toHaveLength(2);
    expect(mockUpdate).toHaveBeenCalledTimes(1);
  });

  it('refuses what is no web address', async () => {
    add('nonsense');
    expect(await screen.findByRole('alert')).toHaveTextContent('“nonsense” is not a web address');
    expect(mockUpdate).not.toHaveBeenCalled();
  });
});
