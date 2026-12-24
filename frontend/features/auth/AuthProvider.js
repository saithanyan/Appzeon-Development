"use client";

import {
  createContext,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  readStoredSession,
  SESSION_EXPIRED_EVENT,
  SESSION_UPDATED_EVENT,
  writeStoredSession,
} from "../../lib/apiClient";
import {
  buildAuthorizationUrl,
  buildLogoutUrl,
  exchangeCodeForTokens,
  isTokenExpired,
  refreshAccessToken,
} from "../../lib/keycloak";
import { fetchCurrentUser } from "../../services/authService";

export const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [user, setUser] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [authError, setAuthError] = useState(null);

  const clearSession = useCallback(() => {
    writeStoredSession(null);
    setSession(null);
    setUser(null);
  }, []);

  const syncBackendProfile = useCallback(async (tokens) => {
    const profile = await fetchCurrentUser(tokens.access_token);
    writeStoredSession(tokens);
    setSession(tokens);
    setUser(profile);
    setAuthError(null);
    return profile;
  }, []);

  useEffect(() => {
    let active = true;

    async function restoreSession() {
      const stored = readStoredSession();
      if (!stored || !stored.access_token) {
        if (active) setIsLoading(false);
        return;
      }

      try {
        let activeTokens = stored;
        if (isTokenExpired(stored.access_token)) {
          if (!stored.refresh_token || isTokenExpired(stored.refresh_token, 5)) {
            throw new Error("Session expired.");
          }
          activeTokens = await refreshAccessToken(stored.refresh_token);
        }
        if (active) {
          await syncBackendProfile(activeTokens);
        }
      } catch (err) {
        if (active) {
          clearSession();
          setAuthError(err.message || "Session expired.");
        }
      } finally {
        if (active) setIsLoading(false);
      }
    }

    restoreSession();
    return () => {
      active = false;
    };
  }, [clearSession, syncBackendProfile]);

  useEffect(() => {
    function handleSessionUpdated(event) {
      if (event?.detail?.access_token) {
        setSession(event.detail);
      }
    }
    function handleSessionExpired() {
      clearSession();
      setAuthError("Your session has expired. Please sign in again.");
    }
    window.addEventListener(SESSION_UPDATED_EVENT, handleSessionUpdated);
    window.addEventListener(SESSION_EXPIRED_EVENT, handleSessionExpired);
    return () => {
      window.removeEventListener(SESSION_UPDATED_EVENT, handleSessionUpdated);
      window.removeEventListener(SESSION_EXPIRED_EVENT, handleSessionExpired);
    };
  }, [clearSession]);

  const login = useCallback(async () => {
    setAuthError(null);
    const url = await buildAuthorizationUrl();
    window.location.assign(url);
  }, []);

  const completeLogin = useCallback(
    async (code, state) => {
      setIsLoading(true);
      setAuthError(null);
      try {
        const tokens = await exchangeCodeForTokens(code, state);
        return await syncBackendProfile(tokens);
      } catch (err) {
        clearSession();
        setAuthError(err.message || "Authentication failed.");
        throw err;
      } finally {
        setIsLoading(false);
      }
    },
    [clearSession, syncBackendProfile]
  );

  const logout = useCallback(() => {
    const idToken = session?.id_token;
    clearSession();
    window.location.assign(buildLogoutUrl(idToken));
  }, [clearSession, session]);

  const value = useMemo(
    () => ({
      user,
      roles: user?.roles || [],
      accessToken: session?.access_token || null,
      isAuthenticated: Boolean(user && session?.access_token),
      isLoading,
      authError,
      login,
      logout,
      completeLogin,
    }),
    [authError, completeLogin, isLoading, login, logout, session, user]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
