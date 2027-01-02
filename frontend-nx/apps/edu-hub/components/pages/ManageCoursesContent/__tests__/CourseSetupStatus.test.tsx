import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { setupPoints, type SetupCourse } from '@opencampus/course-setup';

import CourseSetupStatus from '../CourseSetupStatus';

let mockLocale: 'en' | 'de' = 'en';

// The real texts, as what a screen reader says is part of what is tested here. Plurals always take
// the "other" form.
jest.mock('next-intl', () => ({
  useTranslations:
    (namespace: string) =>
    (key: string, values: Record<string, unknown> = {}) => {
      const messages = jest.requireActual(`../../../../locales/${mockLocale}.json`);
      const text: string = `${namespace}.${key}`.split('.').reduce((node: any, part) => node[part], messages);
      return text
        .replace(/\{(\w+), plural, .*other \{# ([^}]*)\}\}/, '{$1} $2')
        .replace(/\{(\w+)\}/g, (_, name) => String(values[name]));
    },
}));

const course = (fields: Partial<SetupCourse> = {}): SetupCourse => ({
  Program: { type: 'COURSES' },
  registrationType: 'DIRECT_CONFIRMATION_AND_PAYMENT',
  externalRegistrationLink: null,
  title: 'Machine Learning',
  coverImage: null,
  coverImageCredits: null,
  achievementCertificatePossible: false,
  learningGoals: null,
  tagline: true,
  headingDescriptionField1: 'About',
  contentDescriptionField1: true,
  headingDescriptionField2: null,
  contentDescriptionField2: false,
  maxParticipants: null,
  CourseInstructors: [{}],
  CourseLocations: [],
  Sessions: [],
  Ticket: null,
  ...fields,
});

const renderStatus = (setup: SetupCourse, locale: 'en' | 'de' = 'en', hasTicketTab = true) => {
  mockLocale = locale;
  const onOpenSettings = jest.fn();
  render(
    <CourseSetupStatus
      courseId={7}
      programType={setup.Program?.type}
      points={setupPoints(setup)}
      hasTicketTab={hasTicketTab}
      onOpenSettings={onOpenSettings}
    />
  );
  return onOpenSettings;
};

describe('CourseSetupStatus', () => {
  it('says next to the pie how much is done and, for screen readers, how much is missing', () => {
    renderStatus(course());
    // Done: title, instructor, short description, details. Missing: cover image, first session, ticket.
    expect(screen.getByRole('button', { name: 'Setup: 4 of 9 done, 3 points missing' })).toBeVisible();
  });

  it('lists every point with its state in words, and closes with Escape', async () => {
    renderStatus(course());
    fireEvent.click(screen.getByRole('button', { name: /^Setup/ }));

    const dialog = screen.getByRole('dialog', { name: 'Setup: 4 of 9 done' });
    expect(within(dialog).getAllByRole('listitem')).toHaveLength(9);
    expect(within(dialog).getByRole('link', { name: 'Short description Done' })).toBeInTheDocument();
    expect(within(dialog).getByRole('link', { name: 'First session Missing' })).toBeInTheDocument();
    expect(within(dialog).getByRole('link', { name: 'Titles of all sessions Recommended' })).toBeInTheDocument();

    fireEvent.keyDown(dialog, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('leads to the tab of the manage page where a point is filled in', () => {
    renderStatus(course());
    fireEvent.click(screen.getByRole('button', { name: /^Setup/ }));
    const target = (name: string) => screen.getByRole('link', { name }).getAttribute('href');
    expect(target('Short description Done')).toBe('/manage/course/7#description');
    expect(target('First session Missing')).toBe('/manage/course/7#sessions');
    expect(target('Ticket with a clear checklist Missing')).toBe('/manage/course/7#ticket');
  });

  it('opens the row of the course for the points of the organization settings', () => {
    const onOpenSettings = renderStatus(course());
    fireEvent.click(screen.getByRole('button', { name: /^Setup/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Cover image Missing' }));
    expect(onOpenSettings).toHaveBeenCalledTimes(1);
  });

  it('opens the row for the Ticket when the manage page has no Ticket tab', () => {
    const onOpenSettings = renderStatus(course({ Program: { type: 'DEGREES' } }), 'en', false);
    fireEvent.click(screen.getByRole('button', { name: /^Setup/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Ticket with a clear checklist Missing' }));
    expect(onOpenSettings).toHaveBeenCalledTimes(1);
  });

  it('speaks of organizers and the programme for an event', () => {
    renderStatus(course({ Program: { type: 'EVENTS' } }), 'de');
    fireEvent.click(screen.getByRole('button', { name: /^Einrichtung/ }));
    expect(screen.getByRole('button', { name: 'Organisator:in Erledigt' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Programm' })).toBeInTheDocument();
  });
});
