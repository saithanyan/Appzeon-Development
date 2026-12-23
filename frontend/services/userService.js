import { config } from "../lib/config";

async function handleResponse(response) {
  if (response.ok) {
    return response.json();
  }
  let message = "Request failed.";
  try {
    const data = await response.json();
    if (data?.detail) {
      message = typeof data.detail === "string" ? data.detail : JSON.stringify(data.detail);
    }
  } catch {
    // ignore JSON parse error
  }
  const error = new Error(message);
  error.status = response.status;
  throw error;
}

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

  const response = await fetch(
    `${config.apiBaseUrl}/api/v1/users?${params.toString()}`,
    {
      method: "GET",
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  return handleResponse(response);
}

export async function getUser(accessToken, userId) {
  const response = await fetch(`${config.apiBaseUrl}/api/v1/users/${userId}`, {
    method: "GET",
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  return handleResponse(response);
}

export async function createUser(accessToken, payload) {
  const response = await fetch(`${config.apiBaseUrl}/api/v1/users`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
  return handleResponse(response);
}

export async function updateUser(accessToken, userId, payload) {
  const response = await fetch(`${config.apiBaseUrl}/api/v1/users/${userId}`, {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
  return handleResponse(response);
}

export async function updateUserRole(accessToken, userId, role) {
  const response = await fetch(
    `${config.apiBaseUrl}/api/v1/users/${userId}/role`,
    {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ role }),
    }
  );
  return handleResponse(response);
}

export async function updateUserStatus(accessToken, userId, isActive) {
  const response = await fetch(
    `${config.apiBaseUrl}/api/v1/users/${userId}/status`,
    {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ is_active: isActive }),
    }
  );
  return handleResponse(response);
}
