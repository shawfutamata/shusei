import { createContext, PropsWithChildren, useContext, useEffect, useMemo, useState, useCallback } from 'react';
import { authApi, clearSessionToken, getSessionToken, saveSessionToken, type AppUser, type MembershipAccess } from './api';
import { clearDevicePreferences } from './request-preferences';
import { unregisterPushNotifications, retryPendingPushRemoval } from './notifications';
import { createSignOut, restoreSavedSession } from './session-actions';

type AuthValue = {
  user: AppUser | null;
  membership: MembershipAccess | null;
  loading: boolean;
  restoreError: boolean;
  retryRestore: () => void;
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
  const [restoreError, setRestoreError] = useState(false);
  const [restoreAttempt, setRestoreAttempt] = useState(0);
  const retryRestore = useCallback(() => {
    setLoading(true); setRestoreError(false); setRestoreAttempt((current) => current + 1);
  }, []);

  useEffect(() => {
    let active = true;
    void (async () => {
      const result = await restoreSavedSession({ getToken: getSessionToken, verify: authApi.session, clear: clearSessionToken });
      if (!active) return;
      if (result.state === 'ready') { setUser(result.value.user); setMembership(result.value.membership); }
      else { setUser(null); setMembership(null); }
      setRestoreError(result.state === 'retry');
      setLoading(false);
    })();
    return () => { active = false; };
  }, [restoreAttempt]);

  const signOut = useMemo(() => createSignOut({
    unregisterPush: () => unregisterPushNotifications(user?.userId),
    revokeSession: authApi.logout,
    clearToken: clearSessionToken,
    finish: () => { setUser(null); setMembership(null); setRestoreError(false); },
  }), [user?.userId]);

  useEffect(() => {
    if (user && membership?.canUseApp) void retryPendingPushRemoval(user.userId).catch(() => undefined);
  }, [user, membership?.canUseApp]);

  const completeSession = useCallback(async (token: string) => {
    await saveSessionToken(token);
    const result = await restoreSavedSession({ getToken: getSessionToken, verify: authApi.session, clear: clearSessionToken });
    if (result.state === 'ready') {
      setUser(result.value.user); setMembership(result.value.membership); setRestoreError(false); return;
    }
    setUser(null); setMembership(null); setRestoreError(result.state === 'retry');
    throw new Error(result.state === 'retry' ? '通信環境を確認して、ログイン状態をもう一度確認してください。' : 'ログインをもう一度お試しください。');
  }, []);
  const value = useMemo<AuthValue>(() => ({
    user,
    membership,
    loading,
    restoreError,
    retryRestore,
    requestCode: async (email) => { await authApi.requestCode(email); },
    verifyCode: async (email, code) => {
      const result = await authApi.verifyCode(email, code);
      await completeSession(result.token);
    },
    completeSession,
    signOut,
    deleteAccount: async () => {
      const result = await authApi.deleteAccount();
      if (user) await clearDevicePreferences(user.userId).catch(() => undefined);
      await clearSessionToken().catch(() => undefined);
      setUser(null);
      setMembership(null);
      return result;
    },
  }), [loading, membership, restoreError, retryRestore, completeSession, signOut, user]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error('AuthProvider is missing');
  return value;
}
