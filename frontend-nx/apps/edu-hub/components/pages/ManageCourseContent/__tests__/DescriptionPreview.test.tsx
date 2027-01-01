import React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom';

// next-intl ships as ESM only. The English texts stand in for it, so the test reads what people read.
jest.mock('next-intl', () => {
  const messages = jest.requireActual('../../../../locales/en.json');
  const read = (path: string) => path.split('.').reduce((node, key) => node?.[key], messages);
  const translators: Record<string, unknown> = {};
  return {
    useLocale: () => 'en',
    useTranslations: (namespace: string) => {
      if (!translators[namespace]) {
        const t = (key: string, values: Record<string, unknown> = {}) =>
          String(read(`${namespace}.${key}`) ?? `${namespace}.${key}`).replace(/\{(\w+)\}/g, (_, name) =>
            String(values[name])
          );
        t.rich = (key: string) => t(key);
        t.raw = (key: string) => read(`${namespace}.${key}`);
        t.has = (key: string) => read(`${namespace}.${key}`) !== undefined;
        translators[namespace] = t;
      }
      return translators[namespace];
    },
  };
});
jest.mock('next/router', () => ({ useRouter: () => ({ replace: jest.fn() }) }));
jest.mock('next-auth/react', () => ({ signIn: jest.fn() }));
jest.mock('../../../../hooks/authentication', () => ({
  useIsAdmin: () => false,
  useIsInstructor: () => true,
  useIsOrgAdmin: () => false,
  useIsLoggedIn: () => true,
  useIsUserIdInList: () => true,
}));
jest.mock('../../../../contexts/ImpersonationContext', () => ({ useImpersonation: () => ({ loading: false }) }));
jest.mock('../../../../contexts/AppSettingsContext', () => ({ useAppSettings: () => ({ timeZone: 'Europe/Berlin' }) }));
jest.mock('../../../../hooks/user', () => ({ useUserId: () => 'user-1', useUser: () => ({ id: 'user-1' }) }));
jest.mock('../../../../hooks/manageScope', () => ({ useManageCourseWhere: () => ({}) }));
jest.mock('../../../../hooks/useCanonicalManageCoursePath', () => ({ useCanonicalManageCoursePath: jest.fn() }));
jest.mock('../../../../helpers/imageHandling', () => ({ getBackgroundImage: async () => 'cover.jpg' }));
// ESM only; what matters here is which text arrives.
jest.mock('react-markdown', () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
jest.mock('remark-gfm', () => ({ __esModule: true, default: () => undefined }));

// The other tabs and the parts around the form have tests of their own.
jest.mock('../SessionsTab', () => ({}));
jest.mock('../ApplicationsTab', () => ({}));
jest.mock('../CourseParticipationsTab', () => ({}));
jest.mock('../DegreeParticipationsTab', () => ({}));
jest.mock('../TicketTab', () => ({}));
jest.mock('../ParticipantPreviewButton', () => ({ ParticipantPreviewButton: () => null }));
jest.mock('../PublicEventNotice', () => ({ PublicEventNotice: () => null }));
jest.mock('../RausgegangenEventSection', () => ({ RausgegangenEventSection: () => null }));
jest.mock('../DescriptionTab/CourseTeamCard', () => ({ CourseTeamCard: () => null }));
jest.mock('../InstructorConfidentialityGate', () => ({
  InstructorConfidentialityGate: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
jest.mock('../../../common/TileSlider/CourseProjectsSection', () => ({ __esModule: true, default: () => null }));

const mockMutate = jest.fn();
jest.mock('../../../../hooks/authedMutation', () => ({
  useRoleMutation: (document: unknown) => [(options: unknown) => mockMutate(document, options), {}],
  useAuthedMutation: (document: unknown) => [(options: unknown) => mockMutate(document, options), {}],
}));
const resizeCallbacks = new Set<() => void>();
let mockCourse: Record<string, unknown>;
jest.mock('../../../../hooks/authedQuery', () => ({
  useRoleQuery: (document: { definitions: { name?: { value: string } }[] }) => ({
    loading: false,
    data: document.definitions.some((d) => d.name?.value === 'ManagedCourse')
      ? { Course_by_pk: mockCourse }
      : undefined,
    refetch: jest.fn(),
  }),
  useOrgAdminQuery: () => ({ loading: false, data: undefined }),
}));

import { ManageCourseContent } from '../index';

const course = (overrides: Record<string, unknown> = {}) => ({
  id: 42,
  title: 'Machine Learning',
  tagline: 'Saved tagline',
  language: 'EN',
  weekDay: 'TUESDAY',
  startTime: '18:00:00',
  endTime: '20:00:00',
  coverImage: null,
  coverImageCredits: null,
  learningGoals: null,
  achievementCertificatePossible: false,
  headingDescriptionField1: 'What you need',
  contentDescriptionField1: 'A laptop',
  headingDescriptionField2: '',
  contentDescriptionField2: '',
  registrationType: 'DIRECT_CONFIRMATION',
  applicationEnd: new Date('2099-01-31'),
  maxParticipants: 20,
  showAvailablePlaces: true,
  activeParticipantCount: 5,
  publicParticipantCount: 5,
  waitlistCount: 0,
  guestRegistrationEnabled: true,
  externalRegistrationLink: null,
  sourceSessionId: null,
  Sessions: [
    {
      id: 1,
      title: 'Kick-off',
      description: '',
      isMandatory: true,
      programId: null,
      startDateTime: '2099-02-01T17:00:00Z',
      endDateTime: '2099-02-01T19:00:00Z',
      SessionSpeakers: [],
      SessionAddresses: [
        {
          id: 1,
          address: '',
          locationAddressId: null,
          OnlineMeetingLink: { id: 1, url: 'https://meet.example.org/secret' },
          CourseLocation: { id: 1, locationOption: 'ONLINE', defaultSessionAddressId: null },
        },
      ],
    },
  ],
  CourseLocations: [{ id: 1, locationOption: 'ONLINE', defaultSessionAddressId: null, OnlineMeetingLink: null }],
  CourseInstructors: [
    { id: 1, User: { id: 'user-1', firstName: 'Mara', lastName: 'Feldt', picture: null, externalProfile: null } },
  ],
  CourseFundingOrganizations: [],
  DegreeCourses: [],
  Ticket: null,
  Program: { id: 1, title: 'Winter', type: 'COURSES', Sessions: [] },
  ...overrides,
});

const open = async (overrides: Record<string, unknown> = {}) => {
  mockCourse = course(overrides);
  render(<ManageCourseContent courseId={42} expectedSegment="course" />);
  const frame = screen.getByTitle<HTMLIFrameElement>('What visitors see');
  const preview = () => within(frame.contentDocument!.body);
  await waitFor(() => expect(preview().getByRole('heading', { level: 1 })).toHaveTextContent('Machine Learning'));
  return { frame, preview };
};

const tagline = () => screen.getByPlaceholderText('Enter a brief description...');

describe('Live preview of the Description tab', () => {
  beforeAll(() => {
    global.ResizeObserver = class {
      private readonly callback: () => void;
      constructor(callback: ResizeObserverCallback) {
        this.callback = () => callback([], this);
      }
      observe() {
        resizeCallbacks.add(this.callback);
      }
      unobserve() {}
      disconnect() {
        resizeCallbacks.delete(this.callback);
      }
    };
  });
  beforeEach(() => {
    mockMutate.mockReset();
    mockMutate.mockResolvedValue({});
    window.localStorage.clear();
  });
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('follows what is typed before anything is saved, and the field still saves itself', async () => {
    const { preview } = await open();
    expect(preview().getByText('Saved tagline')).toBeInTheDocument();

    jest.useFakeTimers();
    fireEvent.change(tagline(), { target: { value: 'Typed just now' } });
    expect(preview().getByText('Typed just now')).toBeInTheDocument();
    expect(mockMutate).not.toHaveBeenCalled();

    act(() => jest.advanceTimersByTime(1000));
    expect(mockMutate).toHaveBeenCalledTimes(1);
    expect(mockMutate.mock.calls[0][1]).toEqual({ variables: { itemId: 42, text: 'Typed just now' } });
  });

  it('shows typed headings, texts and places', async () => {
    const { preview } = await open();
    const headings = screen.getAllByPlaceholderText('Title');
    fireEvent.change(headings[1], { target: { value: 'How it works' } });
    fireEvent.change(screen.getByDisplayValue('A laptop'), { target: { value: 'A laptop and time' } });
    fireEvent.change(screen.getByDisplayValue('20'), { target: { value: '30' } });

    expect(preview().getByRole('heading', { name: 'How it works' })).toBeInTheDocument();
    expect(preview().getByText('A laptop and time')).toBeInTheDocument();
    expect(preview().getByText('25 left')).toBeInTheDocument();
  });

  it('marks the part that is being edited', async () => {
    const { frame } = await open();
    const marked = () =>
      Array.from(frame.contentDocument!.querySelectorAll('style'))
        .map((style) => style.textContent ?? '')
        .join('\n');
    expect(marked()).not.toContain('data-page-part');

    fireEvent.focus(tagline());
    expect(marked()).toContain('[data-page-part="tagline"]');
    expect(frame.contentDocument!.querySelector('[data-page-part="tagline"]')).toHaveTextContent('Saved tagline');

    fireEvent.focus(screen.getByDisplayValue('A laptop'));
    expect(marked()).toContain('[data-page-part="details1"]');
  });

  it('scrolls to a part that only appears with its first words, but not again on every key', async () => {
    const { frame, preview } = await open();
    const view = frame.contentWindow as Window & typeof globalThis;
    const scrollTo = jest.fn();
    view.scrollTo = scrollTo;
    view.Element.prototype.getBoundingClientRect = () => ({ top: 5000, bottom: 5100 }) as DOMRect;
    jest.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(550);
    act(() => resizeCallbacks.forEach((callback) => callback()));

    const heading = screen.getAllByPlaceholderText('Title')[1];
    fireEvent.focus(heading);
    expect(scrollTo).not.toHaveBeenCalled();

    fireEvent.change(heading, { target: { value: 'How' } });
    await waitFor(() => expect(preview().getByRole('heading', { name: 'How' })).toBeInTheDocument());
    expect(scrollTo).toHaveBeenCalledTimes(1);

    fireEvent.change(heading, { target: { value: 'How it works' } });
    await waitFor(() => expect(preview().getByRole('heading', { name: 'How it works' })).toBeInTheDocument());
    expect(scrollTo).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['COURSES', /TUESDAY/, 'Kick-off'],
    ['EVENTS', 'Agenda', 'Kick-off'],
    ['DEGREES', 'Member course', 'Member course'],
  ])('shows %s as their public page does', async (type, ...texts) => {
    const { preview } = await open({
      Program: { id: 1, title: 'Winter', type, Sessions: [] },
      DegreeCourses: [
        {
          id: 1,
          courseId: 7,
          Course: { id: 7, title: 'Member course', published: true, Program: { id: 1, published: true } },
        },
        {
          id: 2,
          courseId: 8,
          Course: { id: 8, title: 'Draft course', published: false, Program: { id: 1, published: true } },
        },
      ],
    });
    texts.forEach((text) => expect(preview().getByText(text)).toBeInTheDocument());
    expect(preview().queryByText('Draft course')).not.toBeInTheDocument();
  });

  it('shows what visitors see, not what the organizer may see', async () => {
    const { frame, preview } = await open();
    expect(preview().getByText('ONLINE', { selector: 'dd' })).toBeInTheDocument();
    expect(frame.contentDocument!.body.innerHTML).not.toContain('meet.example.org');
  });

  it('opens a tooltip inside the preview, not on the page around it', async () => {
    const programSession = { ...course().Sessions[0], id: 2, title: 'Opening night', programId: 1 };
    const { preview } = await open({
      Program: { id: 1, title: 'Winter', type: 'COURSES', Sessions: [programSession] },
    });
    fireEvent.mouseOver(preview().getByText('Cross-course'));

    const tooltip = await preview().findByRole('tooltip');
    expect(tooltip).toHaveTextContent('Winter');
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
  });

  const ticket = { id: 1, TicketOptions: [{ id: 1, name: 'Regular', price: 2000 }] };
  it.each([
    ['DIRECT_CONFIRMATION', {}],
    ['DIRECT_WITH_INPUT', {}],
    ['APPROVAL_WITH_INPUT', {}],
    ['DIRECT_CONFIRMATION_AND_PAYMENT', { Ticket: ticket }],
    ['APPROVAL_WITH_INPUT_AND_PAYMENT', { Ticket: ticket }],
    ['EXTERNAL_REGISTRATION', { externalRegistrationLink: 'https://example.com' }],
    ['DIRECT_CONFIRMATION', { maxParticipants: 5 }],
  ])('lets nobody register, apply or buy: %s %j', async (registrationType, overrides) => {
    const openWindow = jest.spyOn(window, 'open').mockReturnValue(null);
    const { signIn } = jest.requireMock('next-auth/react');
    const { frame, preview } = await open({ registrationType, ...overrides });

    const buttons = preview().getAllByRole('button');
    expect(buttons.length).toBeGreaterThan(1);
    buttons.forEach((button) => fireEvent.click(button));

    expect(mockMutate).not.toHaveBeenCalled();
    expect(signIn).not.toHaveBeenCalled();
    expect(openWindow).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(frame.contentDocument!.querySelector('[role="dialog"]')).toBeNull();
    openWindow.mockRestore();
  });

  it('follows no link out of the preview', async () => {
    const { preview } = await open({
      SourceSession: { id: 1, title: 'Talk', Course: { id: 9, title: 'Parent course', published: true } },
    });
    // fireEvent returns false when the default action was prevented.
    expect(fireEvent.click(preview().getByRole('link', { name: 'Go to course' }))).toBe(false);
  });

  it('switches between desktop and phone', async () => {
    const { frame } = await open();
    const desktop = screen.getByRole('button', { name: 'Desktop' });
    const phone = screen.getByRole('button', { name: 'Phone' });
    expect(desktop).toHaveAttribute('aria-pressed', 'true');
    expect(parseInt(frame.style.width, 10)).toBeGreaterThanOrEqual(1024);

    fireEvent.click(phone);
    expect(phone).toHaveAttribute('aria-pressed', 'true');
    expect(frame.style.width).toBe('390px');
  });

  it('keeps unsaved input when switching between Edit and Preview on a phone', async () => {
    const { preview } = await open();
    fireEvent.change(tagline(), { target: { value: 'Still here' } });
    const views = within(screen.getByRole('group', { name: 'View' }));
    fireEvent.click(views.getByRole('button', { name: 'Preview' }));
    expect(views.getByRole('button', { name: 'Preview' })).toHaveAttribute('aria-pressed', 'true');
    expect(preview().getByText('Still here')).toBeInTheDocument();

    fireEvent.click(views.getByRole('button', { name: 'Edit' }));
    expect(tagline()).toHaveValue('Still here');
  });
});
