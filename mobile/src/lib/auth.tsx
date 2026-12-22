import { createContext, PropsWithChildren, useContext, useEffect, useMemo, useState } from 'react';
import { authApi, clearSessionToken, getSessionToken, saveSessionToken, type AppUser, type MembershipAccess } from './api';
import { clearDevicePreferences } from './request-preferences';
import { unregisterPushNotifications } from './notifications';
import { createSignOut } from './session-actions';

type AuthValue = {
  user: AppUser | null;
  membership: MembershipAccess | null;
  loading: boolean;
  requestCode: (email: string) => Promise<void>;
  verifyCode: (email: string, code: string) => Promise<void>;
  completeSession: (token: string) => Promise<void>;
  signOut: () => Promise<void>;
  deleteAccount: () => Promise<{ done: boolean; pending: boolean; message: string }>;
};

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: PropsWithChildren) {
  const [user, setUser] = useState<AppUser | null>(null);
  const [membership, setMembership] = useState<MembershipAccess | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const token = await getSessionToken();
        if (!token || !active) return;
        const result = await authApi.session();
        if (active) {
          setUser(result.user);
          setMembership(result.membership);
        }
      } catch {
        if (active) await clearSessionToken().catch(() => undefined);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, []);

  const signOut = useMemo(() => createSignOut({
    unregisterPush: unregisterPushNotifications,
    revokeSession: authApi.logout,
    clearToken: clearSessionToken,
    finish: () => { setUser(null); setMembership(null); },
  }), []);

  const value = useMemo<AuthValue>(() => ({
    user,
    membership,
    loading,
    requestCode: async (email) => { await authApi.requestCode(email); },
    verifyCode: async (email, code) => {
      const result = await authApi.verifyCode(email, code);
      await saveSessionToken(result.token);
      const session = await authApi.session();
      setUser(session.user);
      setMembership(session.membership);
    },
    completeSession: async (token) => {
      await saveSessionToken(token);
      try {
        const session = await authApi.session();
        setUser(session.user);
        setMembership(session.membership);
      } catch (error) {
        await clearSessionToken().catch(() => undefined);
        throw error;
      }
    },
    signOut,
    deleteAccount: async () => {
      const result = await authApi.deleteAccount();
      if (user) await clearDevicePreferences(user.userId).catch(() => undefined);
      await clearSessionToken().catch(() => undefined);
      setUser(null);
      setMembership(null);
      return result;
    },
  }), [loading, membership, signOut, user]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error('AuthProvider is missing');
  return value;
}
