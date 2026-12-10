import { act, fireEvent, render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom';

import { NameTagDialog } from '../NameTagDialog';
import { readNameTagFormat, readNameTagMemory, writeNameTagMemory } from '../nameTagMemory';
import type { AddParticipantsSettings } from '../../ApplicationsTab/AddParticipantsForm';

jest.mock('next-intl', () => ({
  useTranslations: (namespace: string) => (key: string, values?: Record<string, unknown>) =>
    `${namespace}.${key}${values ? ` ${JSON.stringify(values)}` : ''}`,
}));

// Keeps MUI's portal and transitions out of the way: an open dialog is just its content.
jest.mock('../../../../common/dialogs/DialogShell', () => ({
  DialogShell: ({ open, title, children, actions }: Record<string, React.ReactNode>) =>
    open ? (
      <section aria-label={title as string}>
        {children}
        {actions}
      </section>
    ) : null,
}));

// The real checkbox saves through Hasura; here it is a plain checkbox.
jest.mock('../../../../inputs/CheckboxSelector', () => ({
  __esModule: true,
  default: ({ ariaLabel, checked, disabled }: { ariaLabel: string; checked: boolean; disabled?: boolean }) => (
    <input type="checkbox" aria-label={ariaLabel} checked={checked} disabled={disabled} readOnly />
  ),
}));

/** Stands in for the add-participants form: shows what it was given, and finishes either route. */
const mockFormProps = jest.fn();
jest.mock('../../ApplicationsTab/AddParticipantsForm', () => ({
  AddParticipantsForm: (props: Record<string, unknown>) => {
    mockFormProps(props);
    const { onSubmit, onGuestEnrolled } = props as {
      onSubmit: (enrolled: { id: string; name: string }[]) => void;
      onGuestEnrolled: (result: { messageKey: string }) => void;
    };
    return (
      <div>
        <button type="button" onClick={() => onSubmit([{ id: 'u-grace', name: 'Grace Hopper' }])}>
          finish account route
        </button>
        <button
          type="button"
          onClick={() =>
            onSubmit([
              { id: 'u-grace', name: 'Grace Hopper' },
              { id: 'u-alan', name: 'Alan Turing' },
            ])
          }
        >
          finish account route with two accounts
        </button>
        <button type="button" onClick={() => onGuestEnrolled({ messageKey: 'EXISTING_ACCOUNT_ENROLLED' })}>
          finish guest route
        </button>
      </div>
    );
  },
}));

const COURSE_ID = 7;
const DIALOG = 'manageCourse.participant_export.name_tag_dialog';

const settings: AddParticipantsSettings = {
  registrationType: null,
  hasApplicationProcess: true,
  hasCourseStarted: false,
  freePlaces: 3,
  takenPlaces: 17,
  maxParticipants: 20,
  canAddAccounts: true,
};

const renderDialog = (props: Partial<React.ComponentProps<typeof NameTagDialog>> = {}) =>
  render(
    <NameTagDialog
      open
      courseId={COURSE_ID}
      instructors={[]}
      downloading={false}
      onClose={jest.fn()}
      onDownload={jest.fn()}
      addParticipants={settings}
      onEnrolled={jest.fn()}
      {...props}
    />
  );

const extraPeopleList = () => screen.getByRole('list', { name: `${DIALOG}.extra_people` });

describe('NameTagDialog: enrolling an Extra Person', () => {
  beforeEach(() => {
    window.localStorage.clear();
    mockFormProps.mockClear();
    writeNameTagMemory(window.localStorage, COURSE_ID, {
      extraPeople: [
        { firstName: 'Ada', lastName: 'Lovelace', roleLine: 'Analytical Engines' },
        { firstName: 'Grace', lastName: 'Hopper', roleLine: '' },
      ],
      instructors: {},
    });
  });

  const openEnrollment = (name: string) =>
    fireEvent.click(screen.getByRole('button', { name: `${DIALOG}.enroll_extra_person ${JSON.stringify({ name })}` }));

  it('offers the add-participants form, prefilled for a Guest and confirming only', () => {
    renderDialog();
    openEnrollment('Ada Lovelace');

    expect(screen.getByRole('region', { name: `${DIALOG}.enroll_title {"name":"Ada Lovelace"}` })).toBeInTheDocument();
    expect(mockFormProps).toHaveBeenLastCalledWith(
      expect.objectContaining({
        ...settings,
        courseId: COURSE_ID,
        confirmedOnly: true,
        // The Role Line is for the Name Tag only, never the person's organization.
        initialGuestValues: { firstName: 'Ada', lastName: 'Lovelace' },
      })
    );
  });

  it('turns a Guest enrollment into a Participant: off the list, forgotten, reported, reloaded', () => {
    const onEnrolled = jest.fn();
    renderDialog({ onEnrolled });
    openEnrollment('Ada Lovelace');
    fireEvent.click(screen.getByRole('button', { name: 'finish guest route' }));

    expect(within(extraPeopleList()).queryByText('Ada Lovelace')).not.toBeInTheDocument();
    expect(within(extraPeopleList()).getByText('Grace Hopper')).toBeInTheDocument();
    expect(readNameTagMemory(window.localStorage, COURSE_ID).extraPeople).toEqual([
      { firstName: 'Grace', lastName: 'Hopper', roleLine: '' },
    ]);
    // The backend's answer says when the address already had an account.
    expect(screen.getByRole('status')).toHaveTextContent(
      'manageCourse.enroll_guest.result.EXISTING_ACCOUNT_ENROLLED {"name":"Ada Lovelace"}'
    );
    expect(onEnrolled).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('region', { name: /enroll_title/ })).not.toBeInTheDocument();
  });

  it('does the same after enrolling an account', () => {
    const onEnrolled = jest.fn();
    renderDialog({ onEnrolled });
    openEnrollment('Grace Hopper');
    fireEvent.click(screen.getByRole('button', { name: 'finish account route' }));

    expect(within(extraPeopleList()).queryByText('Grace Hopper')).not.toBeInTheDocument();
    expect(readNameTagMemory(window.localStorage, COURSE_ID).extraPeople).toHaveLength(1);
    expect(screen.getByRole('status')).toHaveTextContent(`${DIALOG}.enrolled {"name":"Grace Hopper"}`);
    expect(onEnrolled).toHaveBeenCalledTimes(1);
  });

  it('keeps the Extra Person when several accounts were enrolled, since it is unclear which one they were', () => {
    const onEnrolled = jest.fn();
    renderDialog({ onEnrolled });
    openEnrollment('Grace Hopper');
    fireEvent.click(screen.getByRole('button', { name: 'finish account route with two accounts' }));

    expect(within(extraPeopleList()).getByText('Grace Hopper')).toBeInTheDocument();
    expect(readNameTagMemory(window.localStorage, COURSE_ID).extraPeople).toHaveLength(2);
    expect(screen.getByRole('status')).toHaveTextContent(
      `${DIALOG}.enrolled_several {"count":2,"name":"Grace Hopper"}`
    );
    expect(onEnrolled).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('region', { name: /enroll_title/ })).not.toBeInTheDocument();
  });

  it('offers no enrollment where the caller may not enroll', () => {
    renderDialog({ addParticipants: null });
    expect(screen.queryByRole('button', { name: /enroll_extra_person/ })).not.toBeInTheDocument();
  });
});

describe('NameTagDialog: an enrollment that finishes late', () => {
  beforeEach(() => {
    window.localStorage.clear();
    mockFormProps.mockClear();
    writeNameTagMemory(window.localStorage, COURSE_ID, {
      extraPeople: [
        { firstName: 'Ada', lastName: 'Lovelace', roleLine: '' },
        { firstName: 'Grace', lastName: 'Hopper', roleLine: '' },
      ],
      instructors: {},
    });
  });

  it('does not bring back Extra People cleared in the meantime', () => {
    renderDialog();
    fireEvent.click(screen.getByRole('button', { name: `${DIALOG}.enroll_extra_person ${JSON.stringify({ name: 'Ada Lovelace' })}` }));
    const { onGuestEnrolled } = mockFormProps.mock.calls.at(-1)[0] as {
      onGuestEnrolled: (result: { messageKey: string }) => void;
    };

    fireEvent.click(screen.getByRole('button', { name: `${DIALOG}.clear` }));
    act(() => onGuestEnrolled({ messageKey: 'GUEST_ENROLLED' }));

    expect(readNameTagMemory(window.localStorage, COURSE_ID).extraPeople).toEqual([]);
  });
});

describe('NameTagDialog: team', () => {
  beforeEach(() => window.localStorage.clear());

  it('says that an instructor who takes part gets their Participant tag, and locks their Role Line', () => {
    renderDialog({
      instructors: [
        { userId: 'u1', firstName: 'Grace', lastName: 'Hopper' },
        { userId: 'u2', firstName: 'Alan', lastName: 'Turing' },
      ],
      participantUserIds: ['u1'],
    });

    expect(screen.getByRole('textbox', { name: `${DIALOG}.role_line_of {"name":"Grace Hopper"}` })).toBeDisabled();
    expect(screen.getByText(`${DIALOG}.team_is_participant`)).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: `${DIALOG}.role_line_of {"name":"Alan Turing"}` })).toBeEnabled();
  });
});

describe('NameTagDialog: format', () => {
  beforeEach(() => window.localStorage.clear());

  it('remembers the picked format right away, without a download', () => {
    renderDialog();
    fireEvent.click(screen.getByRole('radio', { name: new RegExp(`${DIALOG}\\.formats\\.PLAIN_A4\\.label`) }));

    expect(readNameTagFormat(window.localStorage)).toBe('PLAIN_A4');
  });
});
