import React from 'react';
import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';

import { CourseFacts } from '../CourseFacts';

jest.mock('next-intl', () => ({
  useTranslations: () => {
    const t = (key: string, values?: Record<string, unknown>) =>
      values ? `${key}:${JSON.stringify(values)}` : key;
    t.raw = () => ({});
    return t;
  },
  useLocale: () => 'de',
}));

jest.mock('../../../../contexts/AppSettingsContext', () => ({
  useAppSettings: () => ({ timeZone: 'Europe/Berlin' }),
}));

jest.mock('../../../../helpers/dateTimeHelpers', () => ({
  useStartTimeString: () => () => '19:00',
  useEndTimeString: () => () => '21:00',
  getWeekdayString: () => 'DIENSTAG',
}));

/** Tomorrow, so registration counts as open unless a test says otherwise. */
const OPEN = new Date(Date.now() + 86_400_000);
const CLOSED = new Date(Date.now() - 86_400_000);

const course = (overrides: Record<string, unknown> = {}) =>
  ({
    Program: { type: 'COURSES' },
    weekDay: 'NONE',
    Sessions: [],
    CourseLocations: [],
    CourseInstructors: [],
    language: null,
    ects: null,
    achievementCertificatePossible: false,
    registrationType: null,
    applicationEnd: OPEN,
    activeParticipantCount: 16,
    publicParticipantCount: 16,
    maxParticipants: 20,
    showAvailablePlaces: false,
    ...overrides,
  } as any);

const placesShown = () => screen.queryByText(/info\.places_left/);
const countShown = () => screen.queryByText(/info\.participant_count/);

describe('CourseFacts participant numbers', () => {
  it('shows how many are taking part once the course is 80% full', () => {
    render(<CourseFacts course={course()} />);

    expect(countShown()).toHaveTextContent('info.participant_count:{"count":16}');
    expect(placesShown()).not.toBeInTheDocument();
  });

  it('shows the free places instead once the course opts in', () => {
    render(<CourseFacts course={course({ showAvailablePlaces: true })} />);

    expect(placesShown()).toHaveTextContent('info.places_left:{"count":4}');
    expect(screen.getByText(/info\.places_total/)).toHaveTextContent('{"count":20}');
    expect(countShown()).not.toBeInTheDocument();
  });

  it.each([
    ['null', null],
    ['zero', 0],
  ])('never shows places when maxParticipants is %s, even when opted in', (_label, maxParticipants) => {
    render(<CourseFacts course={course({ showAvailablePlaces: true, maxParticipants })} />);

    expect(placesShown()).not.toBeInTheDocument();
    // and no count either: without a cap there is no 80% to reach
    expect(countShown()).not.toBeInTheDocument();
  });

  it('stops offering places once registration has closed', () => {
    render(<CourseFacts course={course({ showAvailablePlaces: true, applicationEnd: CLOSED })} />);

    expect(placesShown()).not.toBeInTheDocument();
  });

  it('stops offering places when the course is full', () => {
    render(
      <CourseFacts
        course={course({ showAvailablePlaces: true, activeParticipantCount: 20, publicParticipantCount: 20 })}
      />
    );

    expect(placesShown()).not.toBeInTheDocument();
  });

  it('does not offer places reserved for the waitlist', () => {
    // 16 held, 3 waiting: 1 place is still open to newcomers.
    render(<CourseFacts course={course({ showAvailablePlaces: true, waitlistCount: 3 })} />);

    expect(placesShown()).toHaveTextContent('info.places_left:{"count":1}');
  });

  it('stops offering places when the waitlist takes up the rest', () => {
    render(<CourseFacts course={course({ showAvailablePlaces: true, waitlistCount: 4 })} />);

    expect(placesShown()).not.toBeInTheDocument();
  });

  it('states the public count but measures places against held seats', () => {
    // 18 taken, 2 more invited but not yet accepted: 18 people are taking part,
    // and there are no places left to offer.
    render(
      <CourseFacts
        course={course({ showAvailablePlaces: true, activeParticipantCount: 20, publicParticipantCount: 18 })}
      />
    );

    expect(placesShown()).not.toBeInTheDocument();
    expect(countShown()).toHaveTextContent('info.participant_count:{"count":18}');
  });

  it('does not count invited people as participants', () => {
    render(<CourseFacts course={course({ activeParticipantCount: 18, publicParticipantCount: 17 })} />);

    expect(countShown()).toHaveTextContent('info.participant_count:{"count":17}');
  });

  it('hides the count while the course is below 80% full', () => {
    render(<CourseFacts course={course({ activeParticipantCount: 15, publicParticipantCount: 15 })} />);

    expect(countShown()).not.toBeInTheDocument();
  });

  it('measures the 80% against people taking part, not invited ones', () => {
    // 16 seats held, but only 15 people have taken theirs
    render(<CourseFacts course={course({ activeParticipantCount: 16, publicParticipantCount: 15 })} />);

    expect(countShown()).not.toBeInTheDocument();
  });

  it('says nothing at all about numbers when nobody has joined yet', () => {
    render(<CourseFacts course={course({ activeParticipantCount: 0, publicParticipantCount: 0 })} />);

    expect(countShown()).not.toBeInTheDocument();
    expect(placesShown()).not.toBeInTheDocument();
  });
});

describe('CourseFacts price from Ticket Tiers', () => {
  const paid = { registrationType: 'DIRECT_CONFIRMATION_AND_PAYMENT' };
  const withTiers = (...tiers: [string, number][]) =>
    course({
      ...paid,
      Ticket: { id: 1, TicketOptions: tiers.map(([name, price], i) => ({ id: i + 1, name, price })) },
    });
  const priceFact = () => screen.getByText('info.price').closest('div') as HTMLElement;

  it('lists every tier with its price when there are up to three', () => {
    render(<CourseFacts course={withTiers(['Student', 1000], ['Regular', 2500], ['Supporter', 0])} />);

    const fact = priceFact();
    expect(fact).toHaveTextContent('Student');
    expect(fact).toHaveTextContent('10,00 EUR');
    expect(fact).toHaveTextContent('Regular');
    expect(fact).toHaveTextContent('25,00 EUR');
    expect(fact).toHaveTextContent('Supporter');
    expect(fact).toHaveTextContent('free_course');
    // the tiers replace the base price
    expect(fact).not.toHaveTextContent('99,00');
  });

  it('says "from" the cheapest tier when there are more than three', () => {
    render(<CourseFacts course={withTiers(['A', 3000], ['B', 1500], ['C', 2000], ['D', 4000])} />);

    const fact = priceFact();
    expect(fact).toHaveTextContent('info.price_from:{"price":"15,00 EUR"}');
    expect(fact).not.toHaveTextContent('A');
  });

  it('states no price for an external registration', () => {
    render(<CourseFacts course={course({ registrationType: 'EXTERNAL_REGISTRATION' })} />);

    expect(screen.queryByText('info.price')).not.toBeInTheDocument();
  });

  it('states the tier prices of an application with payment', () => {
    render(<CourseFacts course={{ ...withTiers(['Regular', 2500]), registrationType: 'APPROVAL_WITH_INPUT_AND_PAYMENT' }} />);

    expect(priceFact()).toHaveTextContent('Regular: 25,00 EUR');
  });

  it.each([
    'APPROVAL_WITH_INPUT_AND_PAYMENT',
    'DIRECT_CONFIRMATION_AND_PAYMENT',
  ])('states no price for a course with payment without tiers, least of all "free" (%s)', (registrationType) => {
    render(<CourseFacts course={course({ registrationType, Ticket: null })} />);

    expect(screen.queryByText('info.price')).not.toBeInTheDocument();
  });
});
