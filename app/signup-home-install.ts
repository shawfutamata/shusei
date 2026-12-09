// UI-only marker. It grants no access and is issued only for a newly created account.
export const SIGNUP_HOME_INSTALL_COOKIE = 'tasuki_signup_home_install';
export const signupHomeInstallCookieOptions = {
  path: '/', sameSite: 'lax', secure: true, maxAge: 120,
} as const;

export function takeSignupHomeInstallMarker(memberId: string) {
  const name = SIGNUP_HOME_INSTALL_COOKIE;
  const marker = document.cookie.split(';').map((cookie) => cookie.trim()).find((cookie) => cookie.startsWith(`${name}=`));
  if (!marker) return false;
  document.cookie = `${name}=; Max-Age=0; Path=/; SameSite=Lax${location.protocol === 'https:' ? '; Secure' : ''}`;
  return marker === `${name}=${memberId}`;
}
