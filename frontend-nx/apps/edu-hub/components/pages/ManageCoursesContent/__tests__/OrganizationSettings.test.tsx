import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom';

import OrganizationSettings from '../OrganizationSettings';
import { AdminCourseList_Course } from '../../../../queries/__generated__/AdminCourseList';
import { CourseRegistrationType_enum } from '../../../../__generated__/globalTypes';
import { ProgramType } from '../../../../types/enums';

// The cards are rendered on their own here: no course list, no table row, no data from around them.

const mockMutate = jest.fn();
const mockRefetch = jest.fn();
let mockCourseTemplates: unknown[] = [];
let mockRole = 'org_admin';
const SETTINGS_ADMIN = {
  organizationId: 5,
  canManageCourses: false,
  canManageEvents: false,
  canManageDegrees: false,
  canManageSettings: true,
};
let mockGrants: unknown[] | undefined;
let mockGrantsError: Error | undefined;
let mockDegrees: unknown[] = [];

jest.mock('next-intl', () => {
  const translate = (namespace?: string) => {
    const t = (key: string, values?: { names?: string }) =>
      (namespace ? `${namespace}.${key}` : key) + (key.endsWith('add_ons.locked') ? `: ${values?.names}` : '');
    t.has = () => true;
    return t;
  };
  return { useTranslations: translate, useLocale: () => 'en' };
});

const mockOperationName = (document: { definitions: { name?: { value: string } }[] }) =>
  document.definitions.find((definition) => definition.name)?.name?.value;

jest.mock('../../../../hooks/authedMutation', () => {
  const useMockMutation = (document: never) => [
    (options?: { variables: unknown }) => mockMutate(mockOperationName(document), options?.variables),
    { loading: false },
  ];
  return {
    useManageMutation: useMockMutation,
    useRoleMutation: useMockMutation,
    useFlexibleMutation: useMockMutation,
  };
});
jest.mock('../../../../hooks/authedQuery', () => ({
  useRoleQuery: (document: never) => {
    const data: Record<string, unknown> = {
      EmailTemplatesList: { MailTemplate: mockCourseTemplates },
      MyOrgAdminCapabilities: mockGrants && { OrganizationAdmin: mockGrants },
      DegreeCourses: { Course: mockDegrees },
    };
    const name = mockOperationName(document) ?? '';
    return {
      data: data[name],
      error: name === 'MyOrgAdminCapabilities' ? mockGrantsError : undefined,
      loading: false,
      refetch: mockRefetch,
    };
  },
  useLazyRoleQuery: () => [jest.fn(), {}],
}));
jest.mock('../../../../hooks/authentication', () => ({
  useCurrentRole: () => mockRole,
  useManageRole: () => mockRole,
}));
jest.mock('../../../../hooks/user', () => ({ useUserId: () => 'user-1' }));
jest.mock('../../../common/dialogs/SelectUserDialog', () => ({ SelectUserDialog: () => null }));
jest.mock('../../../common/dialogs/SelectOrganizationDialog', () => ({
  SelectOrganizationDialog: ({ where }: { where?: unknown }) => <p>{`offers ${JSON.stringify(where)}`}</p>,
}));
jest.mock('../../../common/dialogs/CreateUserDialog', () => ({ CreateUserDialog: () => null }));
jest.mock('../../ManageEmailTemplateEditor', () => () => null);
jest.mock('react-markdown', () => ({ __esModule: true, default: () => null }));
jest.mock('remark-gfm', () => ({ __esModule: true, default: () => undefined }));

const makeCourse = (type: ProgramType, changes: Record<string, unknown> = {}) =>
  ({
    id: 7,
    title: 'Open Lab',
    published: false,
    programId: 3,
    applicationEnd: '2027-03-01',
    registrationType: CourseRegistrationType_enum.DIRECT_CONFIRMATION,
    attendanceCertificatePossible: false,
    achievementCertificatePossible: type === ProgramType.DEGREES,
    maxMissedSessions: 2,
    sessionReminderLeadHours: 24,
    courseSeriesId: null,
    requiredEcts: null,
    requiredEventCount: null,
    learningGoals: null,
    chatLink: null,
    matrixRoomId: null,
    sourceSessionId: null,
    guestRegistrationEnabled: false,
    Program: { id: 3, type, organizationId: 5 },
    CourseInstructors: [],
    CourseGroups: [],
    CourseDegrees: [],
    CourseFundingOrganizations: [],
    InstructorPayment: null,
    InstructorPaymentShares: [],
    ...changes,
  } as unknown as AdminCourseList_Course);

const renderSettings = (type: ProgramType, changes: Record<string, unknown> = {}) =>
  render(
    <OrganizationSettings
      course={makeCourse(type, changes)}
      courseGroupOptions={[{ id: 1, name: 'Tech', organizationId: 5 }]}
      sliderCourseGroupIds={[]}
    />
  );

const GUEST = 'manageCourse.guest_registration.label';
const CERTIFICATES = 'manageCourses.certificates.enable';
const DEGREES = 'manageCourses.course_degree_title.label';
const REQUIREMENTS = 'manageCourses.degree_requirements.label';
const CHAT = 'manageCourses.participant_chat.title';
const MAILS = 'manageCourses.email_templates.label';
const GROUPS = 'manageCourses.course_group.label';
const SERIES = 'manageCourses.course_series.label';
const FUNDING = 'manageCourses.funding_organizations.label';

const addOns = () => within(screen.getByRole('region', { name: 'manageCourses.add_ons.title' }));
const addOn = (name: string) => addOns().getByRole('switch', { name });
const isOffered = (name: string) => addOns().queryByRole('switch', { name }) !== null;
const confirmSwitchOff = () =>
  act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'manageCourses.add_ons.switch_off' }));
  });

beforeEach(() => {
  mockMutate.mockReset().mockResolvedValue({});
  mockRefetch.mockReset();
  mockCourseTemplates = [];
  mockRole = 'org_admin';
  mockGrants = [SETTINGS_ADMIN];
  mockGrantsError = undefined;
  mockDegrees = [{ id: 9, title: 'ML', Program: { id: 4, organizationId: 5 } }];
});

describe('the organization settings outside the course list', () => {
  const everyType = [ProgramType.COURSES, ProgramType.EVENTS, ProgramType.DEGREES];

  it.each(everyType)('shows the basic settings at once (%s)', (type) => {
    renderSettings(type);
    expect(screen.getByDisplayValue('Open Lab')).toBeInTheDocument();
    expect(screen.getByText('manageCourses.cover_image.label')).toBeInTheDocument();
    expect(screen.getByLabelText('manageCourses.cover_image.credits_label')).toBeInTheDocument();
    expect(screen.getByText('manageCourses.registration_type.label')).toBeInTheDocument();
    expect(screen.getByText('manageCourses.registration_deadline')).toBeInTheDocument();
    expect(
      screen.getByRole('switch', { name: 'manageCourses.participants.show_available_places' })
    ).toBeInTheDocument();
    const event = type === ProgramType.EVENTS ? '_event' : '';
    expect(screen.getByText(`manageCourses.instructors.label${event}`)).toBeInTheDocument();
    expect(screen.getByText(`manageCourses.instructors.add${event}`)).toBeInTheDocument();
    expect(screen.getByLabelText(`manageCourses.instructor_payment.total_label${event}`)).toBeInTheDocument();
    expect(screen.getByText('manageCourses.instructor_certificates.generate')).toBeInTheDocument();
  });

  it.each([
    [ProgramType.COURSES, [CERTIFICATES, DEGREES], [GUEST, REQUIREMENTS]],
    [ProgramType.EVENTS, [GUEST, CERTIFICATES, DEGREES], [REQUIREMENTS]],
    [ProgramType.DEGREES, [REQUIREMENTS], [GUEST, CERTIFICATES, DEGREES]],
  ])('offers the add-ons that fit (%s)', (type, offered, missing) => {
    renderSettings(type);
    [...offered, CHAT, MAILS, GROUPS, SERIES, FUNDING].forEach((name) => expect(addOn(name)).not.toBeChecked());
    missing.forEach((name) => expect(isOffered(name)).toBe(false));
  });

  it('offers registration without an account only for a free, direct registration', () => {
    renderSettings(ProgramType.EVENTS, { registrationType: CourseRegistrationType_enum.APPROVAL_WITH_INPUT });
    expect(isOffered(GUEST)).toBe(false);
  });

  it('asks for the fields the registration type needs', () => {
    const { unmount } = renderSettings(ProgramType.COURSES, {
      registrationType: CourseRegistrationType_enum.EXTERNAL_REGISTRATION,
    });
    expect(screen.getByLabelText('manageCourses.external_registration_link.label')).toBeInTheDocument();
    expect(screen.queryByText('manageCourse.formbricks.title')).not.toBeInTheDocument();
    unmount();
    renderSettings(ProgramType.COURSES, { registrationType: CourseRegistrationType_enum.APPROVAL_WITH_INPUT });
    expect(screen.getByText('manageCourse.formbricks.title')).toBeInTheDocument();
    expect(screen.queryByLabelText('manageCourses.external_registration_link.label')).not.toBeInTheDocument();
  });

  it('offers a label for the registration button on courses only', () => {
    const { unmount } = renderSettings(ProgramType.COURSES);
    expect(screen.getByText('manageCourses.registration_button_label.button')).toBeInTheDocument();
    unmount();
    renderSettings(ProgramType.EVENTS);
    expect(screen.queryByText('manageCourses.registration_button_label.button')).not.toBeInTheDocument();
  });
});

describe('an add-on', () => {
  it.each([
    [CERTIFICATES, ProgramType.COURSES, { attendanceCertificatePossible: true }],
    [GUEST, ProgramType.EVENTS, { guestRegistrationEnabled: true }],
    [DEGREES, ProgramType.COURSES, { CourseDegrees: [{ id: 1, degreeCourseId: 9, DegreeCourse: { title: 'ML', Program: { id: 4, organizationId: 5 } } }] }],
    [REQUIREMENTS, ProgramType.DEGREES, { requiredEcts: 0 }],
    [REQUIREMENTS, ProgramType.DEGREES, { learningGoals: 'Learn' }],
    [CHAT, ProgramType.COURSES, { matrixRoomId: '!room' }],
    [CHAT, ProgramType.COURSES, { chatLink: 'https://chat.example.org' }],
    [MAILS, ProgramType.COURSES, { sessionReminderLeadHours: null }],
    [GROUPS, ProgramType.COURSES, { CourseGroups: [{ id: 1, CourseGroupOption: { id: 1, title: 'Tech', organizationId: 5 } }] }],
    [SERIES, ProgramType.COURSES, { courseSeriesId: 4 }],
    [FUNDING, ProgramType.COURSES, { CourseFundingOrganizations: [{ id: 1, Organization: { id: 2, name: 'Fund', ReportAccess: { id: 2, hasReportAccess: false } } }] }],
  ])('is on when it differs from the default: %s (%s, %j)', (name, type, changes) => {
    renderSettings(type, changes);
    expect(addOn(name)).toBeChecked();
  });

  it('is on when the course has its own copy of a mail', () => {
    mockCourseTemplates = [{ id: 11, type: 'DECLINE' }];
    renderSettings(ProgramType.COURSES);
    expect(addOn(MAILS)).toBeChecked();
  });

  it('keeps a changed limit of missed sessions visible without certificates', () => {
    const { unmount } = renderSettings(ProgramType.COURSES);
    expect(screen.queryByLabelText('manageCourses.max_missed_sessions.label')).not.toBeInTheDocument();
    unmount();
    renderSettings(ProgramType.COURSES, { maxMissedSessions: 3 });
    expect(addOn(CERTIFICATES)).not.toBeChecked();
    expect(screen.getByLabelText('manageCourses.max_missed_sessions.label')).toHaveValue('3');
  });

  it('only opens its fields when it is switched on, and closes them without asking while they are empty', async () => {
    renderSettings(ProgramType.COURSES);
    await act(async () => void fireEvent.click(addOn(FUNDING)));
    expect(addOn(FUNDING)).toBeChecked();
    expect(screen.getByText('manageCourses.funding_organizations.add')).toBeInTheDocument();
    await act(async () => void fireEvent.click(addOn(FUNDING)));
    expect(addOn(FUNDING)).not.toBeChecked();
    expect(screen.queryByText('manageCourses.add_ons.switch_off')).not.toBeInTheDocument();
    expect(mockMutate).not.toHaveBeenCalled();
  });

  it('keeps its value when the question is cancelled', async () => {
    renderSettings(ProgramType.COURSES, { courseSeriesId: 4 });
    fireEvent.click(addOn(SERIES));
    fireEvent.click(screen.getByRole('button', { name: 'common.cancel' }));
    await waitFor(() => expect(screen.queryByText('manageCourses.add_ons.discard.series')).not.toBeInTheDocument());
    expect(addOn(SERIES)).toBeChecked();
    expect(mockMutate).not.toHaveBeenCalled();
  });

  it.each([
    [
      DEGREES,
      ProgramType.COURSES,
      { CourseDegrees: [{ id: 1, degreeCourseId: 9, DegreeCourse: { title: 'ML', Program: { id: 4, organizationId: 5 } } }] },
      [['DeleteCourseDegreeTag', { itemId: 7, tagId: 9 }]],
    ],
    [
      REQUIREMENTS,
      ProgramType.DEGREES,
      { requiredEcts: 12.5 },
      [['UpdateCourseByPk', { id: 7, changes: { requiredEcts: null, requiredEventCount: null, learningGoals: null } }]],
    ],
    [
      GROUPS,
      ProgramType.COURSES,
      { CourseGroups: [{ id: 1, CourseGroupOption: { id: 1, title: 'Tech', organizationId: 5 } }] },
      [['DeleteCourseGroup', { itemId: 7, tagId: 1 }]],
    ],
    [
      SERIES,
      ProgramType.COURSES,
      { courseSeriesId: 4 },
      [['UpdateCourseByPk', { id: 7, changes: { courseSeriesId: null } }]],
    ],
    [
      FUNDING,
      ProgramType.COURSES,
      { CourseFundingOrganizations: [{ id: 1, Organization: { id: 2, name: 'Fund', ReportAccess: { id: 2, hasReportAccess: false } } }] },
      [['DeleteCourseFundingOrganization', { courseId: 7, organizationId: 2 }]],
    ],
  ])('asks before it discards a value: %s', async (name, type, changes, expected) => {
    renderSettings(type, changes);
    fireEvent.click(addOn(name));
    expect(mockMutate).not.toHaveBeenCalled();
    await confirmSwitchOff();
    expect(mockMutate.mock.calls).toEqual(expected);
  });

  it('goes back to the standard mails and reminder after asking', async () => {
    mockCourseTemplates = [{ id: 11, type: 'DECLINE' }];
    renderSettings(ProgramType.COURSES, { sessionReminderLeadHours: null });
    fireEvent.click(addOn(MAILS));
    expect(mockMutate).not.toHaveBeenCalled();
    await confirmSwitchOff();
    expect(mockMutate.mock.calls).toEqual([
      ['UpdateCourseByPk', { id: 7, changes: { sessionReminderLeadHours: 24 } }],
      ['DeleteEmailTemplate', { id: 11 }],
    ]);
  });

  it('reloads the mails when deleting one of them fails', async () => {
    mockCourseTemplates = [{ id: 11, type: 'DECLINE' }];
    mockMutate.mockImplementation((name) =>
      name === 'DeleteEmailTemplate' ? Promise.reject(new Error('not allowed')) : Promise.resolve({})
    );
    renderSettings(ProgramType.COURSES);
    fireEvent.click(addOn(MAILS));
    await confirmSwitchOff();
    expect(screen.getByText('manageCourses.save_failed')).toBeInTheDocument();
    expect(mockRefetch).toHaveBeenCalled();
  });

  it('waits for the other mails before reloading when deleting one fails', async () => {
    mockCourseTemplates = [
      { id: 11, type: 'DECLINE' },
      { id: 12, type: 'INVITE' },
    ];
    let finishSecond: (value: unknown) => void = () => undefined;
    mockMutate.mockImplementation((name, variables) => {
      if (name !== 'DeleteEmailTemplate') return Promise.resolve({});
      if (variables.id === 11) return Promise.reject(new Error('not allowed'));
      return new Promise((resolve) => (finishSecond = resolve));
    });
    renderSettings(ProgramType.COURSES);
    fireEvent.click(addOn(MAILS));
    await confirmSwitchOff();
    expect(mockRefetch).not.toHaveBeenCalled();
    await act(async () => finishSecond({}));
    expect(mockRefetch).toHaveBeenCalledTimes(1);
  });

  it('shows the tags that are left when only some could be removed', async () => {
    const group = (id: number, title: string) => ({ id, CourseGroupOption: { id, title, organizationId: 5 } });
    const settings = (groups: unknown[]) => (
      <OrganizationSettings
        course={makeCourse(ProgramType.COURSES, { CourseGroups: groups })}
        courseGroupOptions={[
          { id: 1, name: 'Tech', organizationId: 5 },
          { id: 2, name: 'Art', organizationId: 5 },
        ]}
        sliderCourseGroupIds={[]}
      />
    );
    const { rerender } = render(settings([group(1, 'Tech'), group(2, 'Art')]));
    expect(screen.getByText(/Tech/)).toBeInTheDocument();
    mockMutate.mockImplementation((_name, variables) => {
      if (variables.tagId === 2) return Promise.reject(new Error('not allowed'));
      rerender(settings([group(2, 'Art')]));
      return Promise.resolve({});
    });
    fireEvent.click(addOn(GROUPS));
    await confirmSwitchOff();
    expect(screen.getByText(/Art/)).toBeInTheDocument();
    expect(screen.queryByText(/Tech/)).not.toBeInTheDocument();
  });

  it('goes off again and says why when switching it on fails', async () => {
    mockMutate.mockRejectedValue(new Error('not allowed'));
    renderSettings(ProgramType.EVENTS);
    await act(async () => void fireEvent.click(addOn(CERTIFICATES)));
    expect(screen.getByText('manageCourses.save_failed')).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: CERTIFICATES, hidden: true })).not.toBeChecked();
  });

  it('stays on and says why when switching it off fails', async () => {
    mockMutate.mockRejectedValue(new Error('not allowed'));
    renderSettings(ProgramType.COURSES, { courseSeriesId: 4 });
    fireEvent.click(addOn(SERIES));
    await confirmSwitchOff();
    expect(screen.getByText('manageCourses.save_failed')).toBeInTheDocument();
    // Hidden from assistive technology while the error dialog is open.
    expect(screen.getByRole('switch', { name: SERIES, hidden: true })).toBeChecked();
  });

  it('switches registration without an account at once, as nothing gets lost', async () => {
    renderSettings(ProgramType.EVENTS, { guestRegistrationEnabled: true });
    await act(async () => void fireEvent.click(addOn(GUEST)));
    expect(mockMutate.mock.calls).toEqual([
      ['UpdateCourseByPk', { id: 7, changes: { guestRegistrationEnabled: false } }],
    ]);
  });

  it('cannot switch off a chat that exists', () => {
    renderSettings(ProgramType.COURSES, { matrixRoomId: '!room' });
    expect(addOn(CHAT)).toBeDisabled();
  });

  it('has no own mails with an external registration', () => {
    renderSettings(ProgramType.COURSES, {
      registrationType: CourseRegistrationType_enum.EXTERNAL_REGISTRATION,
      sessionReminderLeadHours: null,
    });
    expect(addOn(MAILS)).toBeDisabled();
    expect(addOn(MAILS)).not.toBeChecked();
    expect(screen.getByText('manageCourses.email_templates.external_registration_note')).toBeInTheDocument();
  });

  it('goes off when the course changes to an external registration', () => {
    const settings = (changes: Record<string, unknown>) => (
      <OrganizationSettings
        course={makeCourse(ProgramType.COURSES, { sessionReminderLeadHours: null, ...changes })}
        courseGroupOptions={[]}
        sliderCourseGroupIds={[]}
      />
    );
    const { rerender } = render(settings({}));
    expect(addOn(MAILS)).toBeChecked();
    rerender(settings({ registrationType: CourseRegistrationType_enum.EXTERNAL_REGISTRATION }));
    expect(addOn(MAILS)).not.toBeChecked();
  });

  it('shows the funders an event has from its course, without a way to change them', () => {
    renderSettings(ProgramType.EVENTS, {
      sourceSessionId: 5,
      SourceSession: { id: 5, Course: { id: 1, title: 'ML' } },
      CourseFundingOrganizations: [{ id: 1, Organization: { id: 2, name: 'Fund', ReportAccess: { id: 2, hasReportAccess: false } } }],
    });
    expect(addOn(FUNDING)).toBeDisabled();
    expect(screen.getByText('Fund')).toBeInTheDocument();
    expect(screen.queryByText('manageCourses.funding_organizations.add')).not.toBeInTheDocument();
  });
});

describe('links to groups and degrees', () => {
  const settings = (changes: Record<string, unknown> = {}) => (
    <OrganizationSettings
      course={makeCourse(ProgramType.COURSES, changes)}
      courseGroupOptions={[
        { id: 1, name: 'Tech', organizationId: 5 },
        { id: 2, name: 'Shared', organizationId: null },
        { id: 3, name: 'Foreign', organizationId: 6 },
      ]}
      sliderCourseGroupIds={[]}
    />
  );
  const group = (id: number, title: string, organizationId: number | null) => ({
    id,
    CourseGroupOption: { id, title, organizationId },
  });
  const openOptions = async (name: string) => {
    await act(async () => void fireEvent.click(addOn(name)));
    fireEvent.mouseDown(screen.getByRole('combobox', { name }));
    return screen.getAllByRole('option').map((option) => option.textContent);
  };

  it('offers an Org Admin only the groups and degrees they may link', async () => {
    mockDegrees = [
      { id: 9, title: 'ML', Program: { id: 4, organizationId: 5 } },
      { id: 10, title: 'Other', Program: { id: 8, organizationId: 6 } },
    ];
    const { unmount } = render(settings());
    expect(await openOptions(GROUPS)).toEqual(['Tech']);
    unmount();
    render(settings());
    expect(await openOptions(DEGREES)).toEqual(['ML']);
  });

  it('offers an Admin all of them', async () => {
    mockRole = 'admin';
    mockGrants = undefined;
    render(settings());
    expect(await openOptions(GROUPS)).toEqual(['Tech', 'Shared', 'Foreign']);
  });

  it('leaves out an add-on without anything to choose', () => {
    mockGrants = [{ ...SETTINGS_ADMIN, canManageSettings: false, canManageCourses: true }];
    render(settings());
    expect(isOffered(GROUPS)).toBe(true);
    expect(isOffered(DEGREES)).toBe(false);
  });

  it('shows links the Org Admin may not change, without a way to remove them or switch off', () => {
    render(settings({ CourseGroups: [group(1, 'Tech', 5), group(2, 'Shared', null)] }));
    expect(addOn(GROUPS)).toBeChecked();
    expect(addOn(GROUPS)).toBeDisabled();
    expect(screen.getByText('manageCourses.add_ons.locked: Shared')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tech' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Shared' })).not.toBeInTheDocument();
  });

  it('says so when the grants cannot be loaded, instead of calling the links locked', () => {
    mockRole = 'org_admin';
    mockGrants = undefined;
    mockGrantsError = new Error('offline');
    renderSettings(ProgramType.COURSES, {
      CourseGroups: [{ id: 1, CourseGroupOption: { id: 1, title: 'Tech', organizationId: 5 } }],
    });

    expect(screen.getByRole('alert')).toHaveTextContent('manageCourses.add_ons.load_failed');
    expect(isOffered(GROUPS)).toBe(false);
    expect(screen.queryByText(/add_ons\.locked/)).not.toBeInTheDocument();
  });

  it('is not locked by an old link to a group that fills itself', () => {
    const automatic = { id: 5, CourseGroupOption: { id: 5, title: 'Courses', organizationId: null, programType: 'COURSES' } };
    render(settings({ CourseGroups: [automatic] }));
    expect(addOn(GROUPS)).not.toBeChecked();
    expect(addOn(GROUPS)).toBeEnabled();
  });

  it('shows a linked degree the Org Admin may not even see', () => {
    render(settings({ CourseDegrees: [{ id: 1, degreeCourseId: 12, DegreeCourse: null }] }));
    expect(addOn(DEGREES)).toBeDisabled();
    expect(
      screen.getByText('manageCourses.add_ons.locked: manageCourses.copy_left_out_dialog.hidden')
    ).toBeInTheDocument();
  });

  it('waits for the grants, so that the saved links are all there', async () => {
    mockGrants = undefined;
    const course = { CourseGroups: [group(1, 'Tech', 5)] };
    const { rerender } = render(settings(course));
    expect(isOffered(GROUPS)).toBe(false);
    mockGrants = [SETTINGS_ADMIN];
    rerender(settings(course));
    expect(screen.getByRole('button', { name: 'Tech' })).toBeInTheDocument();
  });
});

describe('funding organizations with access to participant reports', () => {
  const funder = (id: number, name: string, ReportAccess: unknown) => ({ id, Organization: { id, name, ReportAccess } });
  const own = funder(2, 'Fund', { id: 2, hasReportAccess: false });
  const LOCKED = /add_ons\.locked/;
  const openDialog = () => fireEvent.click(screen.getByText('manageCourses.funding_organizations.add'));

  it.each([
    ['has access', { id: 3, hasReportAccess: true }],
    ['has an unknown status', null],
  ])('keeps an Org Admin from removing one that %s', (_name, access) => {
    renderSettings(ProgramType.COURSES, { CourseFundingOrganizations: [own, funder(3, 'Ministry', access)] });
    expect(addOn(FUNDING)).toBeDisabled();
    expect(screen.getByText('manageCourses.add_ons.locked: Ministry')).toBeInTheDocument();
    expect(addOns().getAllByText('×')).toHaveLength(1);
  });

  it('offers an Org Admin only those without access', () => {
    renderSettings(ProgramType.COURSES, { CourseFundingOrganizations: [own] });
    expect(addOn(FUNDING)).toBeEnabled();
    expect(screen.queryByText(LOCKED)).not.toBeInTheDocument();
    openDialog();
    expect(screen.getByText('offers {"ReportAccess":{"hasReportAccess":{"_eq":false}}}')).toBeInTheDocument();
  });

  it('lets an Admin choose and remove all', () => {
    mockRole = 'admin';
    renderSettings(ProgramType.COURSES, {
      CourseFundingOrganizations: [funder(3, 'Ministry', { id: 3, hasReportAccess: true })],
    });
    expect(addOn(FUNDING)).toBeEnabled();
    expect(addOns().getAllByText('×')).toHaveLength(1);
    expect(screen.queryByText(LOCKED)).not.toBeInTheDocument();
    openDialog();
    expect(screen.getByText('offers undefined')).toBeInTheDocument();
  });
});
