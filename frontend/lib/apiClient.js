import { isTokenExpired, refreshAccessToken } from "./keycloak";

export const SESSION_STORAGE_KEY = "appzeon_auth_session";
export const SESSION_UPDATED_EVENT = "appzeon:session-updated";
export const SESSION_EXPIRED_EVENT = "appzeon:session-expired";

let inflightRefresh = null;

export function readStoredSession() {
  if (typeof window === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(SESSION_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function writeStoredSession(session) {
  if (typeof window === "undefined") return;
  if (!session) {
    sessionStorage.removeItem(SESSION_STORAGE_KEY);
    return;
  }
  sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
}

function expireSessionAndRedirect() {
  writeStoredSession(null);
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(SESSION_EXPIRED_EVENT));
    if (window.location.pathname !== "/login") {
      window.location.assign("/login");
    }
  }
}

async function refreshSessionOnce() {
  if (inflightRefresh) {
    return inflightRefresh;
  }

  inflightRefresh = (async () => {
    const stored = readStoredSession();
    if (!stored?.refresh_token || isTokenExpired(stored.refresh_token, 5)) {
      expireSessionAndRedirect();
      throw new Error("Your session has expired. Please sign in again.");
    }

    try {
      const nextTokens = await refreshAccessToken(stored.refresh_token);
      writeStoredSession(nextTokens);
      if (typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent(SESSION_UPDATED_EVENT, { detail: nextTokens })
        );
      }
      return nextTokens.access_token;
    } catch {
      expireSessionAndRedirect();
      throw new Error("Your session has expired. Please sign in again.");
    }
  })();

  try {
    return await inflightRefresh;
  } finally {
    inflightRefresh = null;
  }
}

export async function handleApiResponse(response) {
  if (response.status === 204) return null;
  if (response.ok) return response.json();
  if (response.status === 401) {
    const err = new Error("Your session has expired. Please sign in again.");
    err.status = 401;
    throw err;
  }
  let message = "Request failed.";
  try {
    const data = await response.json();
    if (Array.isArray(data?.errors) && data.errors.length > 0) {
      message = data.errors.map((e) => e.message).join(" ");
    } else if (data?.detail) {
      message =
        typeof data.detail === "string"
          ? data.detail
          : JSON.stringify(data.detail);
    }
  } catch {
    // ignore JSON parse error
  }
  const error = new Error(message);
  error.status = response.status;
  throw error;
}

export async function authorizedRequest(url, accessToken, options = {}) {
  const stored = readStoredSession();
  let token = stored?.access_token || accessToken;

  if (token && isTokenExpired(token) && stored?.refresh_token) {
    token = await refreshSessionOnce();
  }

  const buildHeaders = (activeToken) => ({
    ...(options.headers || {}),
    ...(activeToken ? { Authorization: `Bearer ${activeToken}` } : {}),
  });

  let response = await fetch(url, {
    ...options,
    headers: buildHeaders(token),
  });

  if (response.status === 401) {
    const refreshedToken = await refreshSessionOnce();
    response = await fetch(url, {
      ...options,
      headers: buildHeaders(refreshedToken),
    });
    if (response.status === 401) {
      expireSessionAndRedirect();
    }
  }

  return handleApiResponse(response);
}
