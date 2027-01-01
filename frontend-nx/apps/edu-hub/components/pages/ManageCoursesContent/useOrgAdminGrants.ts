import { useRoleQuery } from '../../../hooks/authedQuery';
import { useManageRole } from '../../../hooks/authentication';
import { useUserId } from '../../../hooks/user';
import { MY_ORG_ADMIN_CAPABILITIES } from '../../../queries/organizationAdmin';
import { MyOrgAdminCapabilities } from '../../../queries/__generated__/MyOrgAdminCapabilities';
import { AuthRoles } from '../../../types/enums';

const NO_GRANTS: MyOrgAdminCapabilities['OrganizationAdmin'] = [];

/**
 * The Org Admin's grants, or null for an Admin, who may do everything. Undefined until they are
 * loaded; none when loading them fails.
 */
const useOrgAdminGrants = (): MyOrgAdminCapabilities['OrganizationAdmin'] | null | undefined => {
  const role = useManageRole();
  const userId = useUserId();
  const isAdmin = role === AuthRoles.admin;
  const { data, error } = useRoleQuery<MyOrgAdminCapabilities>(MY_ORG_ADMIN_CAPABILITIES, {
    variables: { userId },
    context: { role },
    skip: isAdmin || !userId,
  });
  if (isAdmin) return null;
  return data?.OrganizationAdmin ?? (error ? NO_GRANTS : undefined);
};

export default useOrgAdminGrants;
