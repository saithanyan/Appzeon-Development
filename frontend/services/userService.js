import { authorizedRequest } from "../lib/apiClient";
import { config } from "../lib/config";

export async function listUsers(
  accessToken,
  { search = "", isActive = "", role = "", page = 1, pageSize = 10 } = {}
) {
  const params = new URLSearchParams({
    page: String(page),
    page_size: String(pageSize),
  });
  if (search.trim()) params.set("search", search.trim());
  if (isActive !== "") params.set("is_active", String(isActive));
  if (role) params.set("role", role);

  return authorizedRequest(
    `${config.apiBaseUrl}/api/v1/users?${params.toString()}`,
    accessToken,
    { method: "GET" }
  );
}

export async function getUser(accessToken, userId) {
  return authorizedRequest(
    `${config.apiBaseUrl}/api/v1/users/${userId}`,
    accessToken,
    { method: "GET" }
  );
}

export async function createUser(accessToken, payload) {
  return authorizedRequest(`${config.apiBaseUrl}/api/v1/users`, accessToken, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export async function updateUser(accessToken, userId, payload) {
  return authorizedRequest(
    `${config.apiBaseUrl}/api/v1/users/${userId}`,
    accessToken,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }
  );
}

export async function updateUserRole(accessToken, userId, role) {
  return authorizedRequest(
    `${config.apiBaseUrl}/api/v1/users/${userId}/role`,
    accessToken,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role }),
    }
  );
}

export async function updateUserStatus(accessToken, userId, isActive) {
  return authorizedRequest(
    `${config.apiBaseUrl}/api/v1/users/${userId}/status`,
    accessToken,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ is_active: isActive }),
    }
  );
}
