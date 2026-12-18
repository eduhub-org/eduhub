import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import type { MatrixClient, Room } from 'matrix-js-sdk';
import PinnedMessages from '../PinnedMessages';

jest.mock('next-intl', () => ({
  useTranslations: () => (key: string, values?: { count?: number }) =>
    values?.count !== undefined ? `${key}:${values.count}` : key,
}));
jest.mock('matrix-js-sdk', () => ({
  EventType: { RoomRedaction: 'm.room.redaction' },
  RoomEvent: { Timeline: 'Room.timeline' },
}));

const LONG = 'Course handbook link is in the room topic. '.repeat(5).trim();

const event = (id: string, body: string) => ({
  getSender: () => '@steffen:example',
  isRedacted: () => false,
  getContent: () => ({ body }),
  getId: () => id,
});

const room = {
  roomId: '!room:example',
  on: jest.fn(),
  off: jest.fn(),
  getMember: () => ({ name: 'Steffen' }),
  findEventById: (id: string) => (id === '$old' ? event('$old', 'Older pin') : event('$new', LONG)),
} as unknown as Room;

const renderPins = (canPin = true, onUnpin = jest.fn()) =>
  render(
    <PinnedMessages
      client={{} as MatrixClient}
      room={room}
      pinnedIds={['$old', '$new']}
      events={[]}
      canPin={canPin}
      onUnpin={onUnpin}
    />
  );

describe('PinnedMessages', () => {
  it('starts folded into one line with the count and the newest pin', async () => {
    renderPins();
    const toggle = await screen.findByRole('button', { name: /pinned_count:2/ });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByText(LONG)).toHaveClass('truncate');
    expect(screen.queryByText('Older pin')).not.toBeInTheDocument();
    expect(screen.queryByText('unpin')).not.toBeInTheDocument();
  });

  it('unfolds every pin in full on click, and folds again', async () => {
    const onUnpin = jest.fn();
    renderPins(true, onUnpin);
    const toggle = await screen.findByRole('button', { name: /pinned_count:2/ });
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('Older pin')).toBeInTheDocument();
    expect(screen.getByText(LONG)).not.toHaveClass('truncate');
    fireEvent.click(screen.getAllByText('unpin')[0]);
    expect(onUnpin).toHaveBeenCalledWith('$new');
    fireEvent.click(toggle);
    expect(screen.queryByText('Older pin')).not.toBeInTheDocument();
  });

  it('hides the unpin action from those who may not pin', async () => {
    renderPins(false);
    fireEvent.click(await screen.findByRole('button', { name: /pinned_count:2/ }));
    expect(screen.queryByText('unpin')).not.toBeInTheDocument();
  });
});
