import { createContext, PropsWithChildren, useContext, useEffect, useMemo, useState } from 'react';
import { authApi, clearSessionToken, getSessionToken, saveSessionToken, type AppUser, type MembershipAccess } from './api';
import { clearDevicePreferences } from './request-preferences';
import { unregisterPushNotifications } from './notifications';
type AuthValue = { user: AppUser | null; membership: MembershipAccess | null; loading: boolean; requestCode: (email: string) => Promise<void>; verifyCode: (email: string, code: string) => Promise<void>; completeSession: (token: string) => Promise<void>; signOut: () => Promise<void>; deleteAccount: () => Promise<{ done: boolean; pending: boolean; message: string }> };
const AuthContext = createContext<AuthValue | null>(null);
export function AuthProvider({ children }: PropsWithChildren) {
  const [user, setUser] = useState<AppUser | null>(null); const [membership, setMembership] = useState<MembershipAccess | null>(null); const [loading, setLoading] = useState(true);
  useEffect(() => { getSessionToken().then((token) => token ? authApi.session().then((result) => { setUser(result.user); setMembership(result.membership); }).catch(clearSessionToken) : undefined).finally(() => setLoading(false)); }, []);
  const value = useMemo<AuthValue>(() => ({ user, membership, loading, requestCode: async (email) => { await authApi.requestCode(email); }, verifyCode: async (email, code) => { const result = await authApi.verifyCode(email, code); await saveSessionToken(result.token); const session = await authApi.session(); setUser(session.user); setMembership(session.membership); }, completeSession: async (token) => { await saveSessionToken(token); try { const session = await authApi.session(); setUser(session.user); setMembership(session.membership); } catch (error) { await clearSessionToken(); throw error; } }, signOut: async () => { await unregisterPushNotifications().catch(() => undefined); await authApi.logout().catch(() => undefined); await clearSessionToken(); setUser(null); setMembership(null); }, deleteAccount: async () => { const result = await authApi.deleteAccount(); if (user) await clearDevicePreferences(user.userId).catch(() => undefined); await clearSessionToken(); setUser(null); setMembership(null); return result; } }), [loading, membership, user]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
export function useAuth() { const value = useContext(AuthContext); if (!value) throw new Error('AuthProvider is missing'); return value; }
