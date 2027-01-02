import { FC, useCallback, useState } from 'react';
import { useTranslations } from 'next-intl';

import { useManageMutation } from '../../../../hooks/authedMutation';
import { useManageRole } from '../../../../hooks/authentication';
import useErrorHandler from '../../../../hooks/useErrorHandler';
import {
  DELETE_COURSE_FUNDING_ORGANIZATION,
  INSERT_COURSE_FUNDING_ORGANIZATION,
} from '../../../../queries/mutateCourseFundingOrganization';
import {
  AdminCourseList_Course,
  AdminCourseList_Course_CourseFundingOrganizations,
} from '../../../../queries/__generated__/AdminCourseList';
import {
  DeleteCourseFundingOrganization,
  DeleteCourseFundingOrganizationVariables,
} from '../../../../queries/__generated__/DeleteCourseFundingOrganization';
import {
  InsertCourseFundingOrganization,
  InsertCourseFundingOrganizationVariables,
} from '../../../../queries/__generated__/InsertCourseFundingOrganization';
import { OrganizationList_Organization } from '../../../../queries/__generated__/OrganizationList';
import { AuthRoles } from '../../../../types/enums';
import { ErrorMessageDialog } from '../../../common/dialogs/ErrorMessageDialog';
import { SelectOrganizationDialog } from '../../../common/dialogs/SelectOrganizationDialog';
import EntityListManager from '../../../inputs/EntityListManager';
import AddOn from '../AddOn';
import FieldHint from '../FieldHint';

const WITHOUT_REPORT_ACCESS = { ReportAccess: { hasReportAccess: { _eq: false } } };

/**
 * Who pays for a course. An event created from a course session shows the course's funding
 * organizations, synced by the database, and they can only be changed on the course.
 *
 * Organizations with an API key can fetch the participant reports of the courses they fund, so only
 * Admins add and remove them. Mirrors public_CourseFundingOrganization.yaml.
 */
const FundingAddOn: FC<{ course: AdminCourseList_Course }> = ({ course }) => {
  const t = useTranslations();
  const { error, handleError, resetError } = useErrorHandler();
  const [fundingOrgDialogOpen, setFundingOrgDialogOpen] = useState(false);
  const fundingOrganizations = course.CourseFundingOrganizations ?? [];
  const isSynced = course.sourceSessionId != null;
  const isAdmin = useManageRole() === AuthRoles.admin;
  const isLocked = useCallback(
    ({ Organization }: AdminCourseList_Course_CourseFundingOrganizations) =>
      !isAdmin && Organization.ReportAccess?.hasReportAccess !== false,
    [isAdmin]
  );
  const lockedNames = fundingOrganizations.filter(isLocked).map((cfo) => cfo.Organization.name);

  const renderFundingOrganization = useCallback(
    (fundingOrg: AdminCourseList_Course_CourseFundingOrganizations, onDelete: (id: number) => void) => (
      <div className="flex items-center justify-between bg-bg-secondary p-2 rounded">
        <div className="flex-1">
          <div className="font-medium text-label-primary">
            {fundingOrg.Organization.name}
            {fundingOrg.Organization.description && (
              <div className="text-sm text-label-secondary mt-1">{fundingOrg.Organization.description}</div>
            )}
            <div className="text-xs text-label-secondary mt-1">{fundingOrg.Organization.type}</div>
          </div>
        </div>
        {!isLocked(fundingOrg) && (
          <button onClick={() => onDelete(fundingOrg.Organization.id)} className="text-error hover:text-error p-1">
            ×
          </button>
        )}
      </div>
    ),
    [isLocked]
  );

  const [insertCourseFundingOrg] = useManageMutation<
    InsertCourseFundingOrganization,
    InsertCourseFundingOrganizationVariables
  >(INSERT_COURSE_FUNDING_ORGANIZATION, {
    refetchQueries: ['AdminCourseList'],
  });

  const [deleteCourseFundingOrg] = useManageMutation<
    DeleteCourseFundingOrganization,
    DeleteCourseFundingOrganizationVariables
  >(DELETE_COURSE_FUNDING_ORGANIZATION, { refetchQueries: ['AdminCourseList'], awaitRefetchQueries: true });

  // Funding organization management functions
  const openFundingOrgDialog = useCallback(() => {
    setFundingOrgDialogOpen(true);
  }, []);

  const closeFundingOrgDialog = useCallback(() => {
    setFundingOrgDialogOpen(false);
  }, []);

  const addFundingOrgHandler = useCallback(
    async (confirmed: boolean, organization: OrganizationList_Organization | null) => {
      if (!confirmed || organization == null) {
        closeFundingOrgDialog();
        return;
      }

      // Check if organization is already associated with the course
      if (course.CourseFundingOrganizations?.some((cfo) => cfo.Organization.id === organization.id)) {
        closeFundingOrgDialog();
        return;
      }

      const response = await insertCourseFundingOrg({
        variables: {
          courseId: course.id,
          organizationId: organization.id,
        },
      });

      if (response.errors) {
        handleError(response.errors?.[0]?.message || t('operation_failed'));
        closeFundingOrgDialog();
        return;
      }

      closeFundingOrgDialog();
    },
    [insertCourseFundingOrg, course, closeFundingOrgDialog, handleError, t]
  );

  const syncedHint = (
    <FieldHint>
      {t('manageCourses.funding_organizations.synced_from_course', {
        course: course.SourceSession?.Course?.title ?? '',
      })}
    </FieldHint>
  );

  return (
    <AddOn
      label={t('manageCourses.funding_organizations.label')}
      description={t('manageCourses.add_ons.description.funding')}
      inUse={fundingOrganizations.length > 0}
      disabled={isSynced || lockedNames.length > 0}
      discardQuestion={t('manageCourses.add_ons.discard.funding', {
        names: fundingOrganizations.map((cfo) => cfo.Organization.name).join(', '),
      })}
      onSwitchOff={() =>
        Promise.all(
          fundingOrganizations.map((cfo) =>
            deleteCourseFundingOrg({ variables: { courseId: course.id, organizationId: cfo.Organization.id } })
          )
        )
      }
      offContent={isSynced && syncedHint}
    >
      {isSynced ? (
        <div className="flex flex-col gap-2">
          {fundingOrganizations.map((cfo) => (
            <div key={cfo.id} className="bg-bg-secondary p-2 rounded font-medium text-label-primary">
              {cfo.Organization.name}
            </div>
          ))}
          {syncedHint}
        </div>
      ) : (
        <EntityListManager
          variant="material"
          label=""
          addButtonText={t('manageCourses.funding_organizations.add')}
          itemId={course.id}
          entities={fundingOrganizations}
          renderEntity={renderFundingOrganization}
          selectionDialog={
            <SelectOrganizationDialog
              onClose={addFundingOrgHandler}
              open={fundingOrgDialogOpen}
              title={t('manageCourses.funding_organizations.add')}
              where={isAdmin ? undefined : WITHOUT_REPORT_ACCESS}
            />
          }
          dialogOpen={fundingOrgDialogOpen}
          onOpenDialog={openFundingOrgDialog}
          onCloseDialog={closeFundingOrgDialog}
          onEntitySelected={addFundingOrgHandler}
          insertEntityMutation={INSERT_COURSE_FUNDING_ORGANIZATION}
          deleteEntityMutation={DELETE_COURSE_FUNDING_ORGANIZATION}
          buildInsertVariables={(courseId, organization) => ({
            courseId,
            organizationId: organization.id,
          })}
          buildDeleteVariables={(courseId, organizationId) => ({ courseId, organizationId })}
          refetchQueries={['AdminCourseList']}
        />
      )}
      {!isSynced && lockedNames.length > 0 && (
        <FieldHint>{t('manageCourses.add_ons.locked', { names: lockedNames.join(', ') })}</FieldHint>
      )}
      {error && <ErrorMessageDialog errorMessage={error} open={!!error} onClose={resetError} />}
    </AddOn>
  );
};

export default FundingAddOn;
