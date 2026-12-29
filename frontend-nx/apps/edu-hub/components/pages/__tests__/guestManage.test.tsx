import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';

import GuestManage from '../../../pages/guest/manage';

const mockManage = jest.fn();
const mockRouter = { isReady: true, query: { token: 'signed' } };
const mockT = (key: string) => key;
jest.mock('next-intl', () => ({ useTranslations: () => mockT }));
jest.mock('next/router', () => ({ useRouter: () => mockRouter }));
jest.mock('../../../hooks/authedMutation', () => ({ useRoleMutation: () => [mockManage, { loading: false }] }));
jest.mock('../../layout/Page', () => ({ Page: ({ children }: { children: ReactNode }) => <div>{children}</div> }));

const answer = (fields: object) => ({ data: { manageGuestRegistration: fields } });

it('offers the deletion again when it stopped halfway (#2367)', async () => {
  mockManage
    .mockResolvedValueOnce(answer({ success: true, firstName: 'Gus', registrations: [] }))
    .mockResolvedValueOnce(answer({ success: false, messageKey: 'GUEST_MANAGE_FAILED' }))
    .mockResolvedValueOnce(answer({ success: true, messageKey: 'GUEST_DATA_DELETED' }));
  render(<GuestManage />);

  fireEvent.click(await screen.findByRole('button', { name: 'manage.delete_button' }));
  fireEvent.click(screen.getAllByRole('button', { name: 'manage.delete_button' }).at(-1) as HTMLElement);
  expect(await screen.findByText('errors.guest_manage_failed')).toBeInTheDocument();

  fireEvent.click(await screen.findByRole('button', { name: 'manage.delete_button' }));
  expect(await screen.findByText('manage.deleted_title')).toBeInTheDocument();
});

it('offers no deletion for an invalid link', async () => {
  mockManage.mockResolvedValueOnce(answer({ success: false, messageKey: 'INVALID_TOKEN' }));
  render(<GuestManage />);
  expect(await screen.findByText('errors.invalid_token')).toBeInTheDocument();
  expect(screen.queryByRole('button')).not.toBeInTheDocument();
});
