// This module is imported from the server page only. Never forward the email as a prop.
const DASHBOARD_OWNER_EMAIL = 'swp0121swp@gmail.com';

export function ownerDashboardHref(
  verifiedSessionEmail: string | undefined,
  isPlatformAdmin: (email: string) => boolean,
): string | undefined {
  const email = verifiedSessionEmail?.trim().toLowerCase();
  if (email !== DASHBOARD_OWNER_EMAIL || !isPlatformAdmin(email)) return undefined;
  return '/admin?tab=analytics';
}
