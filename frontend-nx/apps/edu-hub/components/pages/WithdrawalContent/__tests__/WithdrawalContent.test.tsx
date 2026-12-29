import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom';

import WithdrawalContent from '..';

jest.mock('next-intl', () => {
  const messages = jest.requireActual('../../../../locales/en.json');
  const text = (key: string, values: Record<string, unknown> = {}) =>
    (messages.contractWithdrawal[key] ?? key).replace(/\{(\w+)\}/g, (_: string, name: string) => String(values[name] ?? ''));
  return {
    useTranslations: () => {
      const t = (key: string, values?: Record<string, unknown>) => text(key, values);
      t.rich = (key: string) => text(key).replace(/<\/?\w+>/g, '');
      return t;
    },
    useLocale: () => 'en',
  };
});
let mockLoggedIn = true;
let mockOrders: unknown[] = [];
const mockRevoke = jest.fn();
const mockRefetch = jest.fn().mockResolvedValue({});
const mockQuery = jest.fn();
jest.mock('next-auth/react', () => ({ signIn: jest.fn() }));
jest.mock('../../../../hooks/authentication', () => ({ useIsLoggedIn: () => mockLoggedIn }));
jest.mock('../../../../hooks/user', () => ({
  useUserId: () => 'u1',
  useUser: () => ({ firstName: 'Bea', lastName: 'Beispiel', email: 'bea@example.org' }),
}));
jest.mock('../../../../hooks/authedMutation', () => ({ useRoleMutation: () => [mockRevoke, { loading: false }] }));
jest.mock('../../../../hooks/authedQuery', () => ({
  useRoleQuery: (...args: unknown[]) => {
    mockQuery(...args);
    return { data: { Order: mockOrders }, loading: false, refetch: mockRefetch };
  },
}));
jest.mock('../../../../helpers/dateTimeHelpers', () => ({ useDisplayDate: () => (date: string) => date.slice(0, 10) }));

const daysAgo = (days: number) => new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
const order = (id: number, fields: Record<string, unknown> = {}) => ({
  id,
  courseId: 42,
  status: 'COMPLETED',
  created_at: daysAgo(2),
  rightOfWithdrawal: true,
  contractFormedAt: daysAgo(2),
  earlyStartAcceptedAt: null,
  revokedAt: null,
  Course: { id: 42, title: 'Coding', Sessions: [], Program: { id: 1, Sessions: [] } },
  ...fields,
});

beforeEach(() => {
  mockLoggedIn = true;
  mockOrders = [];
  mockRefetch.mockClear();
  mockQuery.mockClear();
  mockRevoke.mockReset().mockResolvedValue({ data: { revokeOrder: { success: true } } });
});

describe('WithdrawalContent (#2358)', () => {
  it('withdraws in two steps, naming who withdraws from what and where the receipt goes', async () => {
    mockOrders = [order(7)];
    render(<WithdrawalContent />);
    fireEvent.click(screen.getByRole('button', { name: 'Withdraw from contract' }));
    const dialog = within(screen.getByRole('dialog'));
    expect(dialog.getByText(/Coding, order no. 7/)).toBeInTheDocument();
    expect(dialog.getByText('Bea Beispiel')).toBeInTheDocument();
    expect(dialog.getByText('bea@example.org')).toBeInTheDocument();
    expect(mockRevoke).not.toHaveBeenCalled();

    fireEvent.click(dialog.getByRole('button', { name: 'Confirm withdrawal' }));
    await waitFor(() => expect(mockRevoke).toHaveBeenCalledWith({ variables: { orderId: 7 } }));
    await waitFor(() => expect(mockRefetch).toHaveBeenCalled());
  });

  it('asks only for the viewer\'s own Orders', () => {
    render(<WithdrawalContent />);
    expect(mockQuery.mock.calls[0][1]).toMatchObject({ variables: { userId: 'u1' }, skip: false });
  });

  it('offers no Order whose period is over, and shows a withdrawal as received', () => {
    mockOrders = [order(8, { contractFormedAt: daysAgo(40) }), order(9, { revokedAt: daysAgo(1) })];
    render(<WithdrawalContent />);
    expect(screen.queryByRole('button', { name: 'Withdraw from contract' })).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(/order no. 9.*Your withdrawal arrived on/);
  });

  it('says when it could not be saved', async () => {
    mockRevoke.mockRejectedValue(new Error('offline'));
    mockOrders = [order(7)];
    render(<WithdrawalContent />);
    fireEvent.click(screen.getByRole('button', { name: 'Withdraw from contract' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm withdrawal' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/could not be saved/);
  });

  it('leads a visitor to the login first', () => {
    mockLoggedIn = false;
    render(<WithdrawalContent />);
    expect(screen.getByRole('button', { name: 'Log in' })).toBeInTheDocument();
    expect(mockQuery).not.toHaveBeenCalled();
  });
});
