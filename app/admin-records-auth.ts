import { getAppAccess } from './app-auth';
import { isAdminEmail } from './admin-emails';

/** Same operator allowlist; no session touch or schema initialization on GET. */
export async function getReadOnlyAdmin() {
  const access = await getAppAccess({ readOnly: true });
  return access && isAdminEmail(access.user.email) ? access.user : null;
}
