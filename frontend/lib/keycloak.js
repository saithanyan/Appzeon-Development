import { config } from "./config";

const PKCE_VERIFIER_KEY = "appzeon_pkce_verifier";
const OIDC_STATE_KEY = "appzeon_oidc_state";

function getOidcBaseUrl() {
  const base = config.keycloakUrl.replace(/\/+$/, "");
  return `${base}/realms/${config.keycloakRealm}/protocol/openid-connect`;
}

function base64UrlEncode(bytes) {
  const binary = Array.from(bytes, (b) => String.fromCharCode(b)).join("");
  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function generateRandomString(length = 43) {
  const array = new Uint8Array(length);
  window.crypto.getRandomValues(array);
  return base64UrlEncode(array);
}

async function generateCodeChallenge(verifier) {
  const data = new TextEncoder().encode(verifier);
  const digest = await window.crypto.subtle.digest("SHA-256", data);
  return base64UrlEncode(new Uint8Array(digest));
}

export function decodeJwtPayload(token) {
  if (!token) return null;
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), "=");
    return JSON.parse(atob(padded));
  } catch {
    return null;
  }
}

export function isTokenExpired(token, skewSeconds = 30) {
  const payload = decodeJwtPayload(token);
  if (!payload || typeof payload.exp !== "number") return true;
  return Date.now() >= (payload.exp - skewSeconds) * 1000;
}

export function getDashboardPathForRoles(roles = []) {
  if (roles.includes("ADMIN")) return "/admin";
  if (roles.includes("PROJECT_MANAGER")) return "/project-manager";
  if (roles.includes("DEVELOPER")) return "/developer";
  return "/profile";
}

export async function buildAuthorizationUrl() {
  const verifier = generateRandomString(48);
  const challenge = await generateCodeChallenge(verifier);
  const state = generateRandomString(24);

  sessionStorage.setItem(PKCE_VERIFIER_KEY, verifier);
  sessionStorage.setItem(OIDC_STATE_KEY, state);

  const redirectUri = `${window.location.origin}/callback`;
  const params = new URLSearchParams({
    client_id: config.keycloakClientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "openid profile email",
    state,
    code_challenge: challenge,
    code_challenge_method: "S256",
  });

  return `${getOidcBaseUrl()}/auth?${params.toString()}`;
}

export async function exchangeCodeForTokens(code, returnedState) {
  const expectedState = sessionStorage.getItem(OIDC_STATE_KEY);
  const verifier = sessionStorage.getItem(PKCE_VERIFIER_KEY);

  sessionStorage.removeItem(OIDC_STATE_KEY);
  sessionStorage.removeItem(PKCE_VERIFIER_KEY);

  if (!expectedState || returnedState !== expectedState) {
    throw new Error("Invalid OIDC state parameter.");
  }
  if (!verifier) {
    throw new Error("Missing PKCE code verifier.");
  }

  const body = new URLSearchParams({
    grant_type: "authorization_code",
    client_id: config.keycloakClientId,
    code,
    redirect_uri: `${window.location.origin}/callback`,
    code_verifier: verifier,
  });

  const response = await fetch(`${getOidcBaseUrl()}/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });

  if (!response.ok) {
    throw new Error("Failed to exchange authorization code for tokens.");
  }

  return response.json();
}

export async function refreshAccessToken(refreshToken) {
  const body = new URLSearchParams({
    grant_type: "refresh_token",
    client_id: config.keycloakClientId,
    refresh_token: refreshToken,
  });

  const response = await fetch(`${getOidcBaseUrl()}/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });

  if (!response.ok) {
    throw new Error("Session refresh failed.");
  }

  return response.json();
}

export function buildLogoutUrl(idToken) {
  const params = new URLSearchParams({
    client_id: config.keycloakClientId,
    post_logout_redirect_uri: `${window.location.origin}/login`,
  });
  if (idToken) {
    params.set("id_token_hint", idToken);
  }
  return `${getOidcBaseUrl()}/logout?${params.toString()}`;
}
