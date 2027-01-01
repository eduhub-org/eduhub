/* eslint-disable @typescript-eslint/ban-ts-comment */
import { FC, ReactNode, useCallback, useEffect, useMemo, useState } from 'react';
import { ColumnDef } from '@tanstack/react-table';
import { useManageMutation } from '../../../hooks/authedMutation';
import {
  instructorCertificatesResultMessage,
  useCreateInstructorCertificates,
} from './InstructorCertificatesButton';
import { useLazyRoleQuery, useRoleQuery } from '../../../hooks/authedQuery';

import { QUERY_LIMIT } from '../../../pages/manage/courses';
import { AdminCourseListVariables, AdminCourseList_Course } from '../../../queries/__generated__/AdminCourseList';
import { Programs_Program } from '../../../queries/__generated__/Programs';
import {
  UPDATE_COURSE_ACHIEVEMENT_CERTIFICATE_POSSIBLE,
  UPDATE_COURSE_ATTENDANCE_CERTIFICATE_POSSIBLE,
  UPDATE_COURSE_SHOW_AVAILABLE_PLACES,
} from '../../../queries/course';
import {
  UpdateCourseShowAvailablePlaces,
  UpdateCourseShowAvailablePlacesVariables,
} from '../../../queries/__generated__/UpdateCourseShowAvailablePlaces';
import {
  UpdateCourseAttendanceCertificatePossible,
  UpdateCourseAttendanceCertificatePossibleVariables,
} from '../../../queries/__generated__/UpdateCourseAttendanceCertificatePossible';
import {
  UpdateCourseAchievementCertificatePossible,
  UpdateCourseAchievementCertificatePossibleVariables,
} from '../../../queries/__generated__/UpdateCourseAchievementCertificatePossible';
import { isKnownCourseGroupOptionTitle } from '../../../helpers/courseGroupOptions';
import { programTypeMessageKey } from '../../../helpers/programType';
import { coursesWithoutInstructor } from '../../../helpers/courseInstructorRequirement';
import { coursesWithTicketProblems, hasTicketTab } from '../../../helpers/ticket';
import { COURSES_TICKETS } from '../../../queries/ticket';
import { CoursesTickets, CoursesTicketsVariables } from '../../../queries/__generated__/CoursesTickets';
import { DEGREE_COURSES } from '../../../queries/courseDegree';
import { DegreeCourses } from '../../../queries/__generated__/DegreeCourses';
import { DELETE_A_COURSE } from '../../../queries/mutateCourse';

import TableGrid from '../../common/TableGrid';
import Loading from '../../common/Loading';
import { useDeferredBulkAction, usePersistedPageSize, useTableGrid } from '../../common/TableGrid/hooks';
import { createMultiWordSearchCondition, NULLS_LAST } from '../../common/TableGrid/utils';
import { useManageQuery } from '../../../hooks/authedQuery';
import { useManageRole } from '../../../hooks/authentication';
import { useUserId } from '../../../hooks/user';
import { useManageCourseWhere } from '../../../hooks/manageScope';
import { ADMIN_COURSE_LIST, COURSE_TEXTS } from '../../../queries/courseList';
import { CourseTexts, CourseTextsVariables } from '../../../queries/__generated__/CourseTexts';
import { setupPointsByCourse } from '../../../helpers/courseSetup';
import { GET_COURSE_TEMPLATES_COUNT } from '../../../queries/emailTemplates';
import CourseSetupStatus, { SetupLegend } from './CourseSetupStatus';
import ExpandableCourseRow from './ExpandableCourseRow';
import ProgramSettingsPanel from '../ManageProgramsContent/ProgramSettingsPanel';
import { Tooltip } from '@mui/material';
import { getRegistrationFeatures } from '../ManageCourseContent/ApplicationsTab/registrationConfig';
import { useParallelQueries } from '../../../hooks/useParallelQueries';
import { CourseEnrollmentStatus_enum, order_by } from '../../../__generated__/globalTypes';
import { useTranslations, useLocale } from 'next-intl';
import { LocationOption_enum } from '../../../__generated__/globalTypes';
import InputField from '../../inputs/InputField';
import { UPDATE_COURSE_PROPERTY, INSERT_COURSE, PUBLISH_COURSES } from '../../../queries/mutateCourse';
import { COURSE_TITLES_IN_PROGRAMS, UPDATE_COURSE_TITLE } from '../../../queries/course';
import {
  CourseTitlesInPrograms,
  CourseTitlesInProgramsVariables,
} from '../../../queries/__generated__/CourseTitlesInPrograms';
import { findTitleClash, nextFreeTitle, titlesMustBeUnique } from '../../../helpers/courseTitles';
import { UpdateCourseByPk, UpdateCourseByPkVariables } from '../../../queries/__generated__/UpdateCourseByPk';
import { PublishCourses, PublishCoursesVariables } from '../../../queries/__generated__/PublishCourses';
import {
  InsertCourseWithLocation,
  InsertCourseWithLocationVariables,
} from '../../../queries/__generated__/InsertCourseWithLocation';
import DatePicker from 'react-datepicker';
import 'react-datepicker/dist/react-datepicker.css';
import { SelectProgramDialog } from './SelectProgramDialog';
import { COPY_COURSES_TO_PROGRAM } from '../../../queries/copyCourse';
import { MY_ORG_ADMIN_CAPABILITIES } from '../../../queries/organizationAdmin';
import {
  MyOrgAdminCapabilities,
  MyOrgAdminCapabilitiesVariables,
} from '../../../queries/__generated__/MyOrgAdminCapabilities';
import { splitLinksForCopy } from './copyableLinks';
import NotificationSnackbar from '../../common/dialogs/NotificationSnackbar';
import { InfoDialog } from '../../common/dialogs/InfoDialog';
import { MdMarkEmailRead, MdOpenInNew, MdSettings } from 'react-icons/md';

import { ProgramsMenubar } from '../../layout/ProgramsMenubar';
import type { StaticComponentProperty } from '../../../types/UIComponents';
import { AuthRoles, ProgramType } from '../../../types/enums';
import { useRausgegangenUnpublishPrompt } from '../ManageCourseContent/useRausgegangenUnpublishPrompt';
import {
  formatAttendedPercent,
  SessionAttendanceSummary,
} from '../ManageCourseContent/SessionsTab/SessionAttendanceSummary';
import { summarizeSessionAttendances } from '../../../helpers/attendanceDetails';
import {
  programTabStorageKey,
  resolveProgramTab,
  StoredProgramTab,
} from './organizationScope';

// Last selected program tab per program type and organization, so admins return to the program they
// worked on last (see programTabStorageKey). Browser-only; losing it just falls back to the default.
const PROGRAM_TAB_STORAGE_KEY = 'eduhub.manage.programTab.v1';

const readStoredProgramTabs = (): Record<string, StoredProgramTab> => {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(PROGRAM_TAB_STORAGE_KEY) ?? '{}');
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
};

const storeProgramTab = (key: string, tab: StoredProgramTab) => {
  try {
    window.localStorage.setItem(PROGRAM_TAB_STORAGE_KEY, JSON.stringify({ ...readStoredProgramTabs(), [key]: tab }));
  } catch {
    // Storage can be unavailable (private mode, blocked site data); the default tab still works.
  }
};

/**
 * Counted as confirmed, as in the course's own statistics: guests and other direct sign-ups are
 * REGISTERED, not CONFIRMED.
 */
const CONFIRMED_STATUSES = [
  CourseEnrollmentStatus_enum.CONFIRMED,
  CourseEnrollmentStatus_enum.COMPLETED,
  CourseEnrollmentStatus_enum.REGISTERED,
];

/** Participants the attendance check covers; their count is the attendance denominator. */
const getParticipantIds = (course: AdminCourseList_Course) =>
  new Set(
    course.CourseEnrollments.filter((enrollment) =>
      CONFIRMED_STATUSES.includes(enrollment.CourseEnrollmentStatus.value as CourseEnrollmentStatus_enum)
    ).map((enrollment) => enrollment.userId)
  );

// Courses without an application process only report confirmed participants.
const hasApplicationProcess = (course: AdminCourseList_Course) =>
  getRegistrationFeatures(course.registrationType).hasApplicationProcess;

/**
 * The list is loaded again each time it is opened, as the setup may have changed on a course's
 * manage page in the meantime. What is known already shows while it loads.
 */
const useCourseListQuery: typeof useManageQuery = (query, options) =>
  useManageQuery(query, { ...options, fetchPolicy: 'cache-and-network', nextFetchPolicy: 'cache-first' });

interface IProps {
  programs: Programs_Program[];
  /** Scopes the list (including the "All" tab) to a single Program.type. */
  programType: ProgramType;
  /** Organization the dashboard is scoped to; see ProgramManagementDashboard. */
  organizationId: number;
  /** Organization dropdown of the dashboard, shown in the header row next to the program settings button. */
  organizationSelector?: ReactNode;
}

const ManageCoursesContent: FC<IProps> = ({ programs, programType, organizationId, organizationSelector }) => {
  const t = useTranslations('manageCourses');
  const tCommon = useTranslations('common');
  const tAttendance = useTranslations('manageCourse.SessionsTab.attendance_data');
  const locale = useLocale();

  // Management role (admin for super-admins, org_admin otherwise) and the organization scope that
  // restricts org admins to courses of programs in their own organizations (empty for super-admins).
  const manageRole = useManageRole();
  const userId = useUserId();
  const orgCourseWhere = useManageCourseWhere();

  // Scopes every course query — including the "All" tab, which applies no program filter — to the
  // current program type and the selected organization.
  const programTypeWhere = useMemo(
    () => ({
      Program: {
        type: { _eq: programType },
        organizationId: { _eq: organizationId },
      },
    }),
    [programType, organizationId]
  );

  // Suffix of the program-type-aware message keys, so dialogs and snackbars talk about events or
  // degrees instead of courses when this page manages those.
  const messageKey = programTypeMessageKey(programType);

  const addButtonText = useMemo(() => {
    switch (programType) {
      case ProgramType.EVENTS:
        return t('add_event_button');
      case ProgramType.DEGREES:
        return t('add_degree_button');
      default:
        return t('add_course_button');
    }
  }, [programType, t]);

  // Calculate default program
  const sortedPrograms = useMemo(() => {
    return [...programs].sort((a, b) => {
      // Assign specific indices for 'EVENTS' and 'DEGREES'
      const indexA = a.type === 'EVENTS' ? -2 : a.type === 'DEGREES' ? -1 : programs.indexOf(a);
      const indexB = b.type === 'EVENTS' ? -2 : b.type === 'DEGREES' ? -1 : programs.indexOf(b);
      // Sort based on these indices
      return indexA - indexB;
    });
  }, [programs]);

  const defaultProgramId = useMemo(() => {
    if (sortedPrograms.length === 0) {
      return undefined;
    }
    const preferredRegularProgram = sortedPrograms.find(
      (program) => program.type !== 'EVENTS' && program.type !== 'DEGREES'
    );
    return (preferredRegularProgram ?? sortedPrograms[0]).id;
  }, [sortedPrograms]);

  const [persistedPageSize, setPersistedPageSize] = usePersistedPageSize('manageCourses', 100);

  // Filter state management (single source of truth)
  const [filter, setFilter] = useState<AdminCourseListVariables>({
    limit: persistedPageSize,
    where: {
      ...programTypeWhere,
      programId: { _eq: defaultProgramId },
    },
    order_by: [{ id: order_by.desc }],
  });

  // Settings panel of the selected program; it follows the program tabs while open.
  const [showProgramSettings, setShowProgramSettings] = useState(false);

  // Menubar configuration
  const allTabId = -1;
  const maxOtherPrograms = 6;

  // Create programs list for menubar: EVENTS + DEGREES + 6 most recent others + All
  const menubarPrograms: Programs_Program[] = useMemo(() => {
    const programs: Programs_Program[] = [];

    // First, add EVENTS and DEGREES if they exist (maintain their priority)
    const eventsProgram = sortedPrograms.find((p) => p.type === 'EVENTS');
    const degreesProgram = sortedPrograms.find((p) => p.type === 'DEGREES');

    if (eventsProgram) programs.push(eventsProgram);
    if (degreesProgram) programs.push(degreesProgram);

    // Then, get other programs (excluding EVENTS and DEGREES)
    const otherPrograms = sortedPrograms.filter((p) => p.type !== 'EVENTS' && p.type !== 'DEGREES');

    // Take the most recent other programs (they should already be sorted by recency)
    const recentOtherPrograms = otherPrograms.slice(0, maxOtherPrograms);
    programs.push(...recentOtherPrograms);

    // Add "All" option as a pseudo-program
    programs.push({
      id: allTabId,
      shortTitle: t('all_programs'),
      title: t('all_programs'),
      __typename: 'Program',
    } as Programs_Program);

    return programs;
  }, [sortedPrograms, allTabId, maxOtherPrograms, t]);

  // Derive current program ID from filter (single source of truth)
  const currentProgramId = filter.where?.programId?._eq ?? allTabId;

  // Efficient filter update function
  const updateFilter = useCallback((newState: AdminCourseListVariables) => {
    setFilter(newState);
  }, []);

  // Use TableGrid hook with proper refetchFilter for search debouncing
  const {
    queryResult,
    data,
    loading: requestLoading,
    initialLoading,
    error,
    refetch,
    searchFilter,
    pageIndex,
    sorting,
    setSearchFilter,
    setPageIndex,
    setSorting,
    fetchAllRows,
  } = useTableGrid({
    queryHook: useCourseListQuery,
    query: ADMIN_COURSE_LIST,
    queryVariables: filter,
    pageSize: filter.limit || QUERY_LIMIT, // Use actual page size for offset calculations
    debounceMs: 1000, // Increased debounce time for search
    sortColumnMapper: (columnId) => {
      // Map table column IDs to GraphQL field names
      switch (columnId) {
        case 'title':
          return 'title';
        case 'applications':
          // Return nested structure for aggregate field sorting
          return { CourseEnrollments_aggregate: { count: null } };
        case 'applicationEnd':
          return 'applicationEnd';
        case 'lastSessionAttendance':
          // Courses without a checked session sort last in both directions.
          return { lastSessionAttendanceRate: NULLS_LAST };
        default:
          return null;
      }
    },
    refetchFilter: useCallback(
      (searchTerm: string) => {
        // Return the complete queryVariables including search
        const searchCondition = createMultiWordSearchCondition(searchTerm, ['title']);
        const baseWhere = {
          ...filter.where, // Include current program filter
          ...searchCondition, // Add multi-word search filter
        };
        const hasOrgScope = Object.keys(orgCourseWhere).length > 0;
        // Org admins are additionally restricted to their own organizations' courses (covers the
        // "All" tab, where no program filter is applied).
        return {
          where: hasOrgScope ? { _and: [orgCourseWhere, baseWhere] } : baseWhere,
        };
      },
      [filter.where, orgCourseWhere] // Update when program filter or org scope changes
    ),
  });

  const loading = requestLoading && !queryResult.data;

  const courses: AdminCourseList_Course[] = useMemo(() => data?.Course || [], [data?.Course]);
  const setupPoints = useMemo(() => (data ? setupPointsByCourse(data.Course, data) : null), [data]);
  // Setup Points of the organization settings open the course's expandable row.
  const [openRowRequest, setOpenRowRequest] = useState<{ rowId: number } | null>(null);
  const totalCount = data?.Course_aggregate?.aggregate?.count || 0;

  const loadAllCourses = useCallback(async (): Promise<AdminCourseList_Course[]> => {
    const allData = await fetchAllRows(totalCount);
    return allData?.Course ?? [];
  }, [fetchAllRows, totalCount]);

  // Fetch template counts for visible courses using parallel queries hook
  const courseIds = useMemo(() => courses.map((course) => course.id), [courses]);
  const getTemplateVariables = useCallback((courseId: number) => ({ courseId }), []);
  const extractTemplateCount = useCallback(
    (result: any) => result.data?.MailTemplate_aggregate?.aggregate?.count || 0,
    []
  );
  const courseTemplateCounts = useParallelQueries(
    GET_COURSE_TEMPLATES_COUNT,
    courseIds,
    getTemplateVariables,
    extractTemplateCount,
    manageRole
  );

  // Select a program tab (moved after useTableGrid to access setPageIndex)
  const applyProgramTab = useCallback(
    (tabId: number) => {
      // Update the base filter with the new program selection. Keep program-type scope so the
      // "All" tab never leaks courses of other types.
      updateFilter({
        ...filter,
        where: tabId === allTabId ? { ...programTypeWhere } : { ...programTypeWhere, programId: { _eq: tabId } },
      });
      // Reset pagination state when switching programs
      setPageIndex(0);
      // Keep search term when switching programs
    },
    [filter, updateFilter, allTabId, setPageIndex, programTypeWhere]
  );

  const programTabKey = programTabStorageKey(programType, organizationId);

  const handleTabClick = useCallback(
    (property: StaticComponentProperty) => {
      const tabId = property.key;
      applyProgramTab(tabId);
      storeProgramTab(programTabKey, tabId === allTabId ? 'all' : tabId);
    },
    [applyProgramTab, programTabKey, allTabId]
  );

  // Restore the tab remembered for this program type and organization. Read after mount (not during
  // render) because localStorage is browser-only; runs once per mount — an organization change
  // remounts this component (see ProgramManagementDashboard).
  const [programTabRestored, setProgramTabRestored] = useState(false);
  useEffect(() => {
    if (programTabRestored) {
      return;
    }
    setProgramTabRestored(true);
    // Without tabs (a single program) there is nothing to switch back to, so keep the default.
    if (programs.length <= 1) {
      return;
    }
    const tabId = resolveProgramTab(
      readStoredProgramTabs()[programTabKey],
      menubarPrograms.map((program) => program.id),
      allTabId,
      defaultProgramId
    );
    if (tabId !== undefined && tabId !== currentProgramId) {
      applyProgramTab(tabId);
    }
  }, [
    programTabRestored,
    programs.length,
    programTabKey,
    menubarPrograms,
    allTabId,
    defaultProgramId,
    currentProgramId,
    applyProgramTab,
  ]);

  // Dialog state for program selection
  const [showProgramDialog, setShowProgramDialog] = useState(false);
  const [coursesToCopy, setCoursesToCopy] = useState<AdminCourseList_Course[]>([]);
  // One text per copied course that lists the links its copy did not get.
  const [leftOutLinks, setLeftOutLinks] = useState<string[]>([]);

  // Notification state
  const [showSuccessNotification, setShowSuccessNotification] = useState(false);
  const [successMessage, setSuccessMessage] = useState('');
  const [showErrorNotification, setShowErrorNotification] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const [updateShowAvailablePlaces] = useManageMutation<
    UpdateCourseShowAvailablePlaces,
    UpdateCourseShowAvailablePlacesVariables
  >(UPDATE_COURSE_SHOW_AVAILABLE_PLACES, {
    refetchQueries: ['AdminCourseList'],
  });

  const [updateAttendanceCertificatePossible] = useManageMutation<
    UpdateCourseAttendanceCertificatePossible,
    UpdateCourseAttendanceCertificatePossibleVariables
  >(UPDATE_COURSE_ATTENDANCE_CERTIFICATE_POSSIBLE, {
    refetchQueries: ['AdminCourseList'],
  });

  const [updateAchievementCertificatePossible] = useManageMutation<
    UpdateCourseAchievementCertificatePossible,
    UpdateCourseAchievementCertificatePossibleVariables
  >(UPDATE_COURSE_ACHIEVEMENT_CERTIFICATE_POSSIBLE, {
    refetchQueries: ['AdminCourseList'],
  });

  const [updateCourse] = useManageMutation<UpdateCourseByPk, UpdateCourseByPkVariables>(UPDATE_COURSE_PROPERTY);
  const [publishCourses] = useManageMutation<PublishCourses, PublishCoursesVariables>(PUBLISH_COURSES);
  const { confirmUnpublish, dialog: rausgegangenUnpublishDialog } = useRausgegangenUnpublishPrompt();

  const [insertCourse] = useManageMutation<InsertCourseWithLocation, InsertCourseWithLocationVariables>(INSERT_COURSE);

  const [copyCourses] = useManageMutation(COPY_COURSES_TO_PROGRAM);

  // Course titles are unique within a course or degree program (not within event programs).
  const enforceUniqueTitles = titlesMustBeUnique(programType);
  const [fetchCourseTitles] = useLazyRoleQuery<CourseTitlesInPrograms, CourseTitlesInProgramsVariables>(
    COURSE_TITLES_IN_PROGRAMS,
    { context: { role: manageRole }, fetchPolicy: 'network-only' }
  );
  // Before a bulk publish: the selected courses' Tickets, which must pass the Ticket checks.
  const [fetchCoursesTickets] = useLazyRoleQuery<CoursesTickets, CoursesTicketsVariables>(COURSES_TICKETS, {
    context: { role: manageRole },
    fetchPolicy: 'network-only',
  });
  // Copying leaves out the links an Org Admin may not set.
  const [fetchGrants] = useLazyRoleQuery<MyOrgAdminCapabilities, MyOrgAdminCapabilitiesVariables>(
    MY_ORG_ADMIN_CAPABILITIES,
    { context: { role: manageRole }, fetchPolicy: 'network-only' }
  );
  // The list leaves out the long texts, so copying loads them.
  const [fetchCourseTexts] = useLazyRoleQuery<CourseTexts, CourseTextsVariables>(COURSE_TEXTS, {
    context: { role: manageRole },
    fetchPolicy: 'network-only',
  });
  const courseTitlesIn = useCallback(
    async (programId: number) => {
      const { data, error } = await fetchCourseTitles({ variables: { programIds: [programId] } });
      if (error || !data) throw error ?? new Error('Could not load the course titles');
      return data.Course;
    },
    [fetchCourseTitles]
  );
  /** For a title field: an error message when another course in the program has the title. */
  const titleFreeCheck = useCallback(
    (courseId: number, programId: number) => async (title: string) => {
      const clash = findTitleClash(await courseTitlesIn(programId), title, courseId);
      return clash ? t('title_taken', { title: clash.title.trim() }) : null;
    },
    [courseTitlesIn, t]
  );
  const [createInstructorCertificates] = useCreateInstructorCertificates();

  // A new offering needs a concrete program, hence a program tab (not "All") selected.
  const selectedProgramId = filter.where.programId?._eq;
  const addDisabledHint =
    selectedProgramId === undefined || selectedProgramId === null ? t('add_disabled_hint.select_program') : null;

  // Add course handler
  const handleAddCourse = useCallback(async () => {
    const selectedProgram = sortedPrograms.find((program) => program.id === selectedProgramId);
    if (!selectedProgram) {
      return;
    }

    try {
      const defaultTitle = t(`default_title.${messageKey}`);
      let title = defaultTitle;
      if (enforceUniqueTitles) {
        // A second "add" would repeat the default title, so number it ("… 2", "… 3").
        title = nextFreeTitle(
          defaultTitle,
          (await courseTitlesIn(selectedProgram.id).catch(() => [])).map((c) => c.title)
        );
      }
      await insertCourse({
        variables: {
          title,
          applicationEnd:
            selectedProgram?.defaultApplicationEnd && new Date(selectedProgram.defaultApplicationEnd) > new Date()
              ? selectedProgram.defaultApplicationEnd
              : new Date(),
          maxMissedSessions: 2,
          programId: selectedProgram.id,
          locationOption: LocationOption_enum.ONLINE,
        },
        refetchQueries: ['AdminCourseList'],
      });

      setSuccessMessage(t(`notifications.added_success.${messageKey}`));
      setShowSuccessNotification(true);
    } catch (error) {
      console.error('Error adding course:', error);
      setErrorMessage(t(`notifications.add_failed.${messageKey}`));
      setShowErrorNotification(true);
    }
  }, [selectedProgramId, sortedPrograms, insertCourse, t, messageKey, enforceUniqueTitles, courseTitlesIn]);

  // Copying runs in two steps (bulk action opens the dialog, the dialog does the work), so the
  // selection is only released once the copy itself succeeded.
  const copyBulkAction = useDeferredBulkAction();

  // Bulk action handlers
  const handleBulkAction = useCallback(
    async (action: string, selectedCourses: AdminCourseList_Course[]) => {
      const courseIds = selectedCourses.map((course) => course.id);

      if (action === 'copy') {
        // Open program selection dialog; handleProgramDialogClose settles the action.
        setCoursesToCopy(selectedCourses);
        setShowProgramDialog(true);
        return copyBulkAction.start();
      }

      try {
        if (action === 'publish') {
          // A course or event can only go public with an instructor/organizer (the database
          // refuses it too). Name the ones missing one instead of a generic failure.
          const withoutInstructor = coursesWithoutInstructor(selectedCourses, programType);
          if (withoutInstructor.length > 0) {
            setErrorMessage(
              t(`notifications.publish_requires_instructor.${messageKey}`, {
                titles: withoutInstructor.map((course) => course.title).join(', '),
              })
            );
            setShowErrorNotification(true);
            return false;
          }
          // A course whose Ticket still has problems (the Ticket tab's checklist) stays unpublished.
          const unpublished = selectedCourses.filter((course) => !course.published);
          if (unpublished.length > 0) {
            const { data, error } = await fetchCoursesTickets({
              variables: { courseIds: unpublished.map((course) => course.id) },
            });
            if (error || !data) throw error ?? new Error('Could not load the Tickets');
            const blocked = coursesWithTicketProblems(unpublished, data.Ticket);
            if (blocked.length > 0) {
              setErrorMessage(
                t(`notifications.publish_requires_ticket.${messageKey}`, {
                  titles: unpublished
                    .filter((course) => blocked.includes(course.id))
                    .map((course) => course.title)
                    .join(', '),
                })
              );
              setShowErrorNotification(true);
              return false;
            }
          }
          // One statement for all selected courses: they all go public or none do.
          await publishCourses({ variables: { ids: courseIds } });
          // The publish mutation only returns the id, so the list rows (published marker and
          // status) have to be refetched for the page to show the new state.
          await refetch();
          setSuccessMessage(
            t(
              selectedCourses.length === 1
                ? `notifications.published_success_singular.${messageKey}`
                : `notifications.published_success_plural.${messageKey}`,
              {
                count: selectedCourses.length,
              }
            )
          );
          setShowSuccessNotification(true);
        } else if (action === 'unpublish') {
          // Shared on Rausgegangen? Ask whether to unpublish there too (cancel keeps everything).
          if (!(await confirmUnpublish(courseIds))) return false;
          // Update all selected courses to unpublished
          await Promise.all(
            courseIds.map((id) =>
              updateCourse({
                variables: {
                  id,
                  changes: { published: false },
                },
              })
            )
          );
          await refetch();
          setSuccessMessage(
            t(
              selectedCourses.length === 1
                ? `notifications.unpublished_success_singular.${messageKey}`
                : `notifications.unpublished_success_plural.${messageKey}`,
              {
                count: selectedCourses.length,
              }
            )
          );
          setShowSuccessNotification(true);
        } else if (action === 'generate_instructor_certificates') {
          const { data } = await createInstructorCertificates({ variables: { courseIds } });
          const { ok, message } = instructorCertificatesResultMessage(t, data?.createInstructorCertificates);
          if (!data?.createInstructorCertificates?.success) throw new Error(message);
          if (ok) {
            setSuccessMessage(message);
            setShowSuccessNotification(true);
          } else {
            // Some courses were skipped: worth noticing, but the others were generated.
            setErrorMessage(message);
            setShowErrorNotification(true);
          }
        }
      } catch (error) {
        console.error(`Error during bulk ${action} action:`, error);
        setErrorMessage(t(`notifications.bulk_action_failed.${messageKey}`));
        setShowErrorNotification(true);
        // Rethrow so TableGrid keeps the rows selected for a retry.
        throw error;
      }
    },
    [
      copyBulkAction,
      refetch,
      updateCourse,
      publishCourses,
      fetchCoursesTickets,
      createInstructorCertificates,
      t,
      messageKey,
      confirmUnpublish,
      programType,
    ]
  );

  const bulkActions = [
    { value: 'publish', label: t('bulk_action.publish') },
    { value: 'unpublish', label: t('bulk_action.unpublish') },
    { value: 'copy', label: t('bulk_action.copy') },
    { value: 'generate_instructor_certificates', label: t('bulk_action.generate_instructor_certificates') },
  ];

  const courseGroupName = useCallback(
    (title: string | null) =>
      isKnownCourseGroupOptionTitle(title) ? tCommon(`course_group_options.${title}`) : title ?? '—',
    [tCommon]
  );

  const courseGroupOptions = useMemo(() => {
    if (data && !loading && !error) {
      return (
        data.CourseGroupOption
          // Program-type based groups (Courses, Events, Degrees) are assigned
          // automatically via the program type, so they must not be manually
          // selectable here. Project and job slider rows are not course groups.
          ?.filter(
            (option: { programType: string | null; contentType: string }) =>
              option.programType == null && option.contentType === 'COURSE'
          )
          .map((option: { id: number; title: string | null }) => ({
            id: option.id,
            name: courseGroupName(option.title),
          })) || []
      );
    } else {
      return [];
    }
  }, [courseGroupName, data, loading, error]);

  const sliderCourseGroupIds = useMemo(() => {
    if (data && !loading && !error) {
      return (
        data.CourseGroupOption?.filter((option: { sliderGroup: boolean }) => option.sliderGroup).map(
          (option: { id: number }) => option.id
        ) || []
      );
    } else {
      return [];
    }
  }, [data, loading, error]);

  const degreeCoursesQuery = useRoleQuery<DegreeCourses>(DEGREE_COURSES);
  const degreeCourses = useMemo(() => {
    if (degreeCoursesQuery.data && !degreeCoursesQuery.loading && !degreeCoursesQuery.error) {
      return degreeCoursesQuery.data.Course.map((course) => ({
        id: course.id,
        name: course.title,
      }));
    } else {
      return [];
    }
  }, [degreeCoursesQuery.data, degreeCoursesQuery.loading, degreeCoursesQuery.error]);

  const handleShowAvailablePlaces = useCallback(
    async (c: AdminCourseList_Course, showAvailablePlaces: boolean) => {
      try {
        await updateShowAvailablePlaces({
          variables: { courseId: c.id, showAvailablePlaces },
        });
      } catch (error) {
        console.error('Error updating available places setting:', error);
        setErrorMessage(t('notifications.show_available_places_update_failed'));
        setShowErrorNotification(true);
      }
    },
    [updateShowAvailablePlaces, t]
  );

  const handleAttendanceCertificatePossible = useCallback(
    async (c: AdminCourseList_Course, isPossible: boolean) => {
      try {
        await updateAttendanceCertificatePossible({
          variables: {
            courseId: c.id,
            isPossible,
          },
        });
      } catch (error) {
        console.error('Error updating attendance certificate setting:', error);
        setErrorMessage(t('notifications.attendance_certificate_update_failed'));
        setShowErrorNotification(true);
      }
    },
    [updateAttendanceCertificatePossible, t]
  );

  const handleAchievementCertificatePossible = useCallback(
    async (c: AdminCourseList_Course, isPossible: boolean) => {
      try {
        await updateAchievementCertificatePossible({
          variables: {
            courseId: c.id,
            isPossible,
          },
        });
      } catch (error) {
        console.error('Error updating achievement certificate setting:', error);
        setErrorMessage(t('notifications.achievement_certificate_update_failed'));
        setShowErrorNotification(true);
      }
    },
    [updateAchievementCertificatePossible, t]
  );

  const handleApplicationEndChange = useCallback(
    (course: AdminCourseList_Course) => async (applicationEnd: Date | null) => {
      try {
        await updateCourse({
          variables: {
            id: course.id,
            changes: {
              applicationEnd: applicationEnd ? applicationEnd.toISOString().split('T')[0] : null,
            },
          },
          refetchQueries: ['AdminCourseList'],
        });
      } catch (error) {
        console.error('Error updating application end date:', error);
        setErrorMessage(t('notifications.application_end_update_failed'));
        setShowErrorNotification(true);
      }
    },
    [updateCourse, t]
  );

  const handleProgramDialogClose = useCallback(
    async (confirmed: boolean, targetProgram: Programs_Program | null) => {
      setShowProgramDialog(false);

      if (confirmed && targetProgram && coursesToCopy.length > 0) {
        try {
          // Titles are unique within a course or degree program: skip a course whose title the
          // target program already has (or that an earlier course in this copy already took).
          let copyable = coursesToCopy;
          const skippedTitles: string[] = [];
          if (enforceUniqueTitles) {
            // A copy, because Apollo freezes its results in development and the titles are added to below.
            const taken: { id: number; title: string | null }[] = [...(await courseTitlesIn(targetProgram.id))];
            copyable = coursesToCopy.filter((course) => {
              if (findTitleClash(taken, course.title)) {
                skippedTitles.push(course.title.trim());
                return false;
              }
              taken.push({ id: -course.id, title: course.title });
              return true;
            });
          }
          if (copyable.length === 0) {
            setErrorMessage(
              t(`notifications.copy_titles_taken.${messageKey}`, {
                titles: skippedTitles.join(', '),
                programTitle: targetProgram.title,
              })
            );
            setShowErrorNotification(true);
            copyBulkAction.fail();
            setCoursesToCopy([]);
            return;
          }

          const { data: textData, error: textError } = await fetchCourseTexts({
            variables: { courseIds: copyable.map((course) => course.id) },
          });
          if (textError || !textData) throw textError ?? new Error('Could not load the course texts');

          let grants: MyOrgAdminCapabilities['OrganizationAdmin'] | null = null;
          if (manageRole !== AuthRoles.admin) {
            const { data: grantsData, error: grantsError } = await fetchGrants({ variables: { userId } });
            if (grantsError || !grantsData) throw grantsError ?? new Error('Could not load the admin grants');
            grants = grantsData.OrganizationAdmin;
          }
          const leftOutOfCopies: string[] = [];

          // Prepare course data for copying
          const coursesToInsert = copyable.map((course) => {
            const texts = textData.Course.find(({ id }) => id === course.id);
            if (!texts) throw new Error(`Could not load the texts of course ${course.id}`);
            // Use target program's default application deadline if available, otherwise use current date
            const defaultApplicationEnd = targetProgram.defaultApplicationEnd
              ? targetProgram.defaultApplicationEnd
              : new Date().toISOString().split('T')[0];

            const { courseGroups, courseDegrees, leftOut } = splitLinksForCopy(course, grants, programType);
            const groupNames = leftOut.courseGroups.map(courseGroupName);
            const degreeNames = leftOut.degrees.map((title) => title ?? t('copy_left_out_dialog.hidden'));
            if (groupNames.length || degreeNames.length) {
              const lines = [course.title];
              if (groupNames.length) lines.push(`${t('course_group.label')}: ${groupNames.join(', ')}`);
              if (degreeNames.length) lines.push(`${tCommon('degrees')}: ${degreeNames.join(', ')}`);
              leftOutOfCopies.push(lines.join('\n'));
            }

            return {
              title: course.title,
              tagline: texts.tagline || '',
              language: course.language || 'DE',
              applicationEnd: defaultApplicationEnd,
              ects: course.ects,
              maxMissedSessions: course.maxMissedSessions || 0,
              maxParticipants: course.maxParticipants,
              learningGoals: course.learningGoals,
              headingDescriptionField1: course.headingDescriptionField1,
              contentDescriptionField1: texts.contentDescriptionField1,
              headingDescriptionField2: course.headingDescriptionField2,
              contentDescriptionField2: texts.contentDescriptionField2,
              achievementCertificatePossible: course.achievementCertificatePossible,
              attendanceCertificatePossible: course.attendanceCertificatePossible,
              weekDay: course.weekDay || 'NONE',
              startTime: course.startTime,
              endTime: course.endTime,
              registrationType: course.registrationType,
              externalRegistrationLink: course.externalRegistrationLink,
              programId: targetProgram.id,
              // A copy is the next run of the same course. A series belongs to one organization,
              // so a copy into another organization's program gets its own series when it is published.
              courseSeriesId:
                course.Program?.organizationId === targetProgram.organizationId ? course.courseSeriesId : null,
              published: false, // Always start as unpublished
              // Copy tile slider groups
              CourseGroups: courseGroups.length > 0 ? { data: courseGroups } : undefined,
              // Copy degree relationships
              CourseDegrees: courseDegrees.length > 0 ? { data: courseDegrees } : undefined,
              // Note: We don't copy sessions, enrollments, or other related data
            };
          });

          await copyCourses({
            variables: {
              courses: coursesToInsert,
            },
            refetchQueries: ['AdminCourseList'],
          });

          setSuccessMessage(
            t(
              copyable.length === 1
                ? `notifications.copied_success_singular.${messageKey}`
                : `notifications.copied_success_plural.${messageKey}`,
              {
                count: copyable.length,
                programTitle: targetProgram.title,
              }
            )
          );
          setShowSuccessNotification(true);
          setLeftOutLinks(leftOutOfCopies);
          if (skippedTitles.length) {
            setErrorMessage(
              t(`notifications.copy_titles_taken.${messageKey}`, {
                titles: skippedTitles.join(', '),
                programTitle: targetProgram.title,
              })
            );
            setShowErrorNotification(true);
          }
          copyBulkAction.succeed();
        } catch (error) {
          console.error('Error copying courses:', error);
          setErrorMessage(t(`notifications.bulk_action_failed.${messageKey}`));
          setShowErrorNotification(true);
          // The copy failed, so the rows stay selected for a retry.
          copyBulkAction.fail();
        }
      } else {
        // Cancelled: nothing was copied, so the rows stay selected.
        copyBulkAction.fail();
      }

      setCoursesToCopy([]);
    },
    [
      copyBulkAction,
      coursesToCopy,
      copyCourses,
      fetchCourseTexts,
      fetchGrants,
      manageRole,
      userId,
      programType,
      courseGroupName,
      t,
      tCommon,
      messageKey,
      enforceUniqueTitles,
      courseTitlesIn,
    ]
  );

  const getStatusCounts = useCallback((course: AdminCourseList_Course) => {
    const statusRecordsWithSum: { [key: string]: number } = {};
    course.CourseEnrollments.forEach((courseEn) => {
      statusRecordsWithSum[courseEn.CourseEnrollmentStatus.value] = statusRecordsWithSum[
        courseEn.CourseEnrollmentStatus.value
      ]
        ? statusRecordsWithSum[courseEn.CourseEnrollmentStatus.value] + 1
        : 1;
    });
    return statusRecordsWithSum;
  }, []);

  const getApplicationsCount = useCallback(
    (course: AdminCourseList_Course) => {
      if (!hasApplicationProcess(course)) return '';
      const statusCounts = getStatusCounts(course);
      return Object.keys(statusCounts).reduce((sum, key) => sum + statusCounts[key], 0);
    },
    [getStatusCounts]
  );

  const getConfirmedCount = useCallback(
    (course: AdminCourseList_Course) => {
      const statusCounts = getStatusCounts(course);
      return CONFIRMED_STATUSES.reduce((sum, status) => sum + (statusCounts[status] ?? 0), 0);
    },
    [getStatusCounts]
  );

  const getUnratedAndRatedButNotInformed = useCallback(
    (course: AdminCourseList_Course) => {
      if (!hasApplicationProcess(course)) return '';
      const statusCounts = getStatusCounts(course);
      const unrated = statusCounts[CourseEnrollmentStatus_enum.APPLIED] ?? 0;
      const ratedButNotInformed = statusCounts[CourseEnrollmentStatus_enum.COMPLETED] ?? 0;
      return `${unrated} / ${ratedButNotInformed}`;
    },
    [getStatusCounts]
  );

  const renderSetupStatus = useCallback(
    (course: AdminCourseList_Course) => (
      <CourseSetupStatus
        courseId={course.id}
        programType={course.Program?.type}
        points={setupPoints?.get(course.id) ?? []}
        hasTicketTab={hasTicketTab(course)}
        onOpenSettings={() => setOpenRowRequest({ rowId: course.id })}
      />
    ),
    [setupPoints]
  );

  const columns = useMemo<ColumnDef<AdminCourseList_Course>[]>(
    () => [
      {
        header: t('table_header.published'),
        accessorKey: 'published',
        size: 70,
        meta: { align: 'center' },
        cell: ({ row }) => (
          <div className="flex justify-center">
            <div
              className={`w-3 h-3 rounded-full ${row.original.published ? 'bg-green-500' : 'bg-red-500'}`}
              title={row.original.published ? t('table_header.published') : t('not_published')}
            />
          </div>
        ),
      },
      {
        header: t('table_header.title'),
        accessorKey: 'title',
        size: 320,
        minSize: 250,
        enableSorting: true,
        meta: { align: 'center' },
        cell: ({ row }) => {
          const defaultTitle = t(`default_title.${messageKey}`);

          return (
            <div className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-2 pr-3">
              <div className="min-w-0">
                <InputField
                  variant="material"
                  type="input"
                  placeholder={defaultTitle}
                  itemId={row.original.id}
                  value={row.original.title || ''}
                  updateValueMutation={UPDATE_COURSE_TITLE}
                  validateBeforeSave={
                    enforceUniqueTitles ? titleFreeCheck(row.original.id, row.original.programId) : undefined
                  }
                  refetchQueries={['AdminCourseList']}
                />
              </div>
              <a
                href={`course/${row.original.id}`}
                target="_blank"
                rel="noopener noreferrer"
                className="shrink-0 text-blue-600 hover:text-blue-800"
                title={t('open_in_new_tab')}
                aria-label={t('open_in_new_tab')}
              >
                <MdOpenInNew className="text-lg" aria-hidden />
              </a>
            </div>
          );
        },
      },
      {
        // Sorted by the number of applications (all enrollments).
        header: t('table_header.applications_confirmed'),
        accessorKey: 'applications',
        size: 130,
        enableSorting: true,
        meta: { align: 'center' },
        cell: ({ row }) => {
          const applications = getApplicationsCount(row.original);
          const confirmed = getConfirmedCount(row.original);
          return (
            <div className="text-center w-full tabular-nums">
              {applications === '' ? confirmed : `${applications} / ${confirmed}`}
            </div>
          );
        },
      },
      {
        header: t('table_header.last_session_attendance'),
        id: 'lastSessionAttendance',
        // Sorted on the server by the same rate (see sortColumnMapper).
        accessorFn: (course) => course.lastSessionAttendanceRate,
        size: 150,
        enableSorting: true,
        meta: { align: 'center' },
        cell: ({ row }) => {
          const session = row.original.LastCheckedSession[0];
          if (!session) return <div className="text-center w-full text-label-secondary">–</div>;
          const date = new Intl.DateTimeFormat(locale, { day: '2-digit', month: '2-digit', year: 'numeric' }).format(
            new Date(session.startDateTime)
          );
          const locationOptions = Array.from(
            new Set(
              (row.original.CourseLocations ?? [])
                .map((location) => location.locationOption)
                .filter((option): option is LocationOption_enum => Boolean(option))
            )
          );
          return (
            <Tooltip title={t('table_header.last_session_attendance_hint', { title: session.title ?? '', date })}>
              <div className="w-full">
                <SessionAttendanceSummary
                  summary={summarizeSessionAttendances(session.Attendances, getParticipantIds(row.original))}
                  locationOptions={locationOptions}
                  compact
                />
              </div>
            </Tooltip>
          );
        },
      },
      {
        header: t('table_header.unrated_rated_not_informed'),
        accessorKey: 'unratedRatedNotInformed',
        size: 140,
        meta: { align: 'center' },
        cell: ({ row }) => <div className="text-center w-full">{getUnratedAndRatedButNotInformed(row.original)}</div>,
      },
      {
        header: t('table_header.application_end'),
        accessorKey: 'applicationEnd',
        size: 110,
        enableSorting: true,
        meta: { align: 'center' },
        cell: ({ row }) => {
          const endDate = row.original.applicationEnd ? new Date(row.original.applicationEnd) : null;
          return (
            <div className="text-center">
              {/* @ts-ignore: https://github.com/Hacker0x01/react-datepicker/issues/3784 */}
              <DatePicker
                className="w-full text-center bg-transparent text-sm p-1 rounded"
                dateFormat={locale === 'de' ? 'dd.MM.yyyy' : 'MM/dd/yyyy'}
                selected={endDate}
                onChange={handleApplicationEndChange(row.original)}
                locale={locale}
                placeholderText="-"
              />
            </div>
          );
        },
      },
      {
        header: t('table_header.setup'),
        id: 'setup',
        size: 170,
        meta: { align: 'center' },
        cell: ({ row }) => {
          const templateCount = courseTemplateCounts.get(row.original.id) || 0;
          const hasCustomTemplates = templateCount > 0;

          return (
            <div className="flex items-center justify-center gap-1 w-full">
              {renderSetupStatus(row.original)}
              {hasCustomTemplates && (
                <MdMarkEmailRead
                  className="w-4 h-4 text-blue-600 ml-1"
                  title={t(`table_header.has_custom_templates.${messageKey}`)}
                />
              )}
            </div>
          );
        },
      },
    ],
    [
      t,
      messageKey,
      handleApplicationEndChange,
      locale,
      getApplicationsCount,
      getConfirmedCount,
      getUnratedAndRatedButNotInformed,
      courseTemplateCounts,
      renderSetupStatus,
      enforceUniqueTitles,
      titleFreeCheck,
    ]
  );

  // Phones: one card per offering instead of the wide grid; the expanded row holds the rest.
  const renderMobileRow = useCallback(
    (course: AdminCourseList_Course) => {
      const applications = getApplicationsCount(course);
      return (
        <div className="flex flex-col gap-1 min-w-0">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className={`w-3 h-3 shrink-0 rounded-full ${course.published ? 'bg-green-500' : 'bg-red-500'}`}
              title={course.published ? t('table_header.published') : t('not_published')}
            />
            <div className="flex-1 min-w-0">
              <InputField
                variant="material"
                type="input"
                placeholder={t(`default_title.${messageKey}`)}
                itemId={course.id}
                value={course.title || ''}
                updateValueMutation={UPDATE_COURSE_TITLE}
                validateBeforeSave={enforceUniqueTitles ? titleFreeCheck(course.id, course.programId) : undefined}
                refetchQueries={['AdminCourseList']}
              />
            </div>
            <a
              href={`course/${course.id}`}
              target="_blank"
              rel="noopener noreferrer"
              className="shrink-0 text-blue-600 hover:text-blue-800"
              title={t('open_in_new_tab')}
              aria-label={t('open_in_new_tab')}
            >
              <MdOpenInNew className="text-lg" aria-hidden />
            </a>
          </div>
          <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-label-secondary">
            {course.Program?.shortTitle && <span>{course.Program.shortTitle}</span>}
            {applications !== '' && (
              <span>
                {t('table_header.applications')}: {applications}
              </span>
            )}
            <span>
              {t('table_header.confirmed')}: {getConfirmedCount(course)}
            </span>
            {course.LastCheckedSession[0] && (
              <span>
                {t('table_header.last_session_attendance')}:{' '}
                {(() => {
                  const summary = summarizeSessionAttendances(
                    course.LastCheckedSession[0].Attendances,
                    getParticipantIds(course)
                  );
                  return formatAttendedPercent(summary, tAttendance);
                })()}
              </span>
            )}
          </div>
          <div>{renderSetupStatus(course)}</div>
        </div>
      );
    },
    [
      t,
      tAttendance,
      messageKey,
      getApplicationsCount,
      getConfirmedCount,
      renderSetupStatus,
      enforceUniqueTitles,
      titleFreeCheck,
    ]
  );

  const handlePageSizeChange = useCallback(
    (newPageSize: number) => {
      setPersistedPageSize(newPageSize);
      // Update the filter with new page size (useTableGrid handles offset)
      updateFilter({
        ...filter,
        limit: newPageSize,
      });
      setPageIndex(0);
    },
    [filter, updateFilter, setPageIndex, setPersistedPageSize]
  );

  const settingsProgramId = currentProgramId === allTabId ? null : currentProgramId;

  return (
    <>
      {rausgegangenUnpublishDialog}
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          {organizationSelector}
          {/* Only show the program tab select when there is more than one program to switch between. */}
          {programs.length > 1 && (
            <div className="flex justify-start mb-5 text-white">
              <ProgramsMenubar
                programs={menubarPrograms}
                defaultProgramId={defaultProgramId ?? 0}
                currentSelectedId={currentProgramId}
                onTabClicked={handleTabClick}
              />
            </div>
          )}
        </div>
        {/* The span keeps the tooltip working while the button is disabled on the "All" tab. */}
        <Tooltip title={settingsProgramId === null ? t('program_settings.select_program_hint') : t('program_settings.open')}>
          <span className="mb-5 flex-shrink-0">
            <button
              type="button"
              onClick={() => setShowProgramSettings((open) => !open)}
              disabled={settingsProgramId === null}
              aria-label={t('program_settings.open')}
              aria-expanded={showProgramSettings && settingsProgramId !== null}
              className={`p-2 rounded-lg border border-border-primary transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                showProgramSettings && settingsProgramId !== null
                  ? 'bg-fill-primary text-label-primary'
                  : 'text-white hover:bg-white/10'
              }`}
            >
              <MdSettings size={22} />
            </button>
          </span>
        </Tooltip>
      </div>

      {showProgramSettings && settingsProgramId !== null && (
        <ProgramSettingsPanel programId={settingsProgramId} onClose={() => setShowProgramSettings(false)} />
      )}

      {!initialLoading && <SetupLegend />}
      {initialLoading ? (
        <div className="pb-12 pt-16">
          <Loading />
        </div>
      ) : (
        <TableGrid<AdminCourseList_Course>
          columns={columns}
          data={courses}
          loading={loading}
          error={error}
          enablePagination={true}
          totalCount={totalCount}
          pageIndex={pageIndex}
          onPageChange={setPageIndex}
          pageSize={filter.limit ?? QUERY_LIMIT}
          onPageSizeChange={handlePageSizeChange}
          searchFilter={searchFilter}
          onSearchFilterChange={setSearchFilter}
          sorting={sorting}
          onSortingChange={setSorting}
          refetchQueries={['AdminCourseList']}
          bulkActions={bulkActions}
          onBulkAction={handleBulkAction}
          loadAllRows={loadAllCourses}
          onAddButtonClick={handleAddCourse}
          addButtonDisabledHint={addDisabledHint}
          addButtonText={addButtonText}
          renderMobileRow={renderMobileRow}
          openRowRequest={openRowRequest}
          expandableRowComponent={(props) => (
            <ExpandableCourseRow
              course={props.row}
              courseGroupOptions={courseGroupOptions}
              sliderCourseGroupIds={sliderCourseGroupIds}
              degreeCourses={degreeCourses}
              onSetShowAvailablePlaces={handleShowAvailablePlaces}
              onSetAttendanceCertificatePossible={handleAttendanceCertificatePossible}
              onSetAchievementCertificatePossible={handleAchievementCertificatePossible}
            />
          )}
          deleteMutation={DELETE_A_COURSE}
          deleteIdType="number"
          role={manageRole}
          generateDeletionConfirmationQuestion={(row) =>
            t(`delete_button.delete_confirmation.${messageKey}`, {
              title: row.title || t(`default_title.${messageKey}`),
            })
          }
        />
      )}

      <SelectProgramDialog
        open={showProgramDialog}
        programs={sortedPrograms}
        onClose={handleProgramDialogClose}
        programType={programType}
      />

      <InfoDialog
        open={leftOutLinks.length > 0}
        onClose={() => setLeftOutLinks([])}
        title={t('copy_left_out_dialog.title')}
        content={[t('copy_left_out_dialog.text'), ...leftOutLinks].join('\n\n')}
      />

      <NotificationSnackbar
        open={showSuccessNotification}
        onClose={() => setShowSuccessNotification(false)}
        message={successMessage}
        duration={4000}
      />

      <NotificationSnackbar
        open={showErrorNotification}
        onClose={() => setShowErrorNotification(false)}
        message={errorMessage}
        duration={6000}
      />
    </>
  );
};

export default ManageCoursesContent;
