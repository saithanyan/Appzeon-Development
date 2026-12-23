import { config } from "../lib/config";

async function handleResponse(response) {
  if (response.status === 204) return null;
  if (response.ok) return response.json();
  let message = "Request failed.";
  try {
    const data = await response.json();
    if (data?.detail) {
      message = typeof data.detail === "string" ? data.detail : JSON.stringify(data.detail);
    }
  } catch {
    // ignore parse error
  }
  const error = new Error(message);
  error.status = response.status;
  throw error;
}

export async function listProjects(
  accessToken,
  { search = "", status = "", page = 1, pageSize = 10 } = {}
) {
  const params = new URLSearchParams({
    page: String(page),
    page_size: String(pageSize),
  });
  if (search.trim()) params.set("search", search.trim());
  if (status) params.set("status", status);

  const response = await fetch(
    `${config.apiBaseUrl}/api/v1/projects?${params.toString()}`,
    {
      method: "GET",
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  return handleResponse(response);
}

export async function getProject(accessToken, projectId) {
  const response = await fetch(
    `${config.apiBaseUrl}/api/v1/projects/${projectId}`,
    {
      method: "GET",
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  return handleResponse(response);
}

export async function createProject(accessToken, payload) {
  const response = await fetch(`${config.apiBaseUrl}/api/v1/projects`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
  return handleResponse(response);
}

export async function updateProject(accessToken, projectId, payload) {
  const response = await fetch(
    `${config.apiBaseUrl}/api/v1/projects/${projectId}`,
    {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    }
  );
  return handleResponse(response);
}

export async function deleteProject(accessToken, projectId) {
  const response = await fetch(
    `${config.apiBaseUrl}/api/v1/projects/${projectId}`,
    {
      method: "DELETE",
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  return handleResponse(response);
}

export async function addProjectMember(accessToken, projectId, userId) {
  const response = await fetch(
    `${config.apiBaseUrl}/api/v1/projects/${projectId}/members`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ user_id: userId }),
    }
  );
  return handleResponse(response);
}

export async function removeProjectMember(accessToken, projectId, userId) {
  const response = await fetch(
    `${config.apiBaseUrl}/api/v1/projects/${projectId}/members/${userId}`,
    {
      method: "DELETE",
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  return handleResponse(response);
}

export async function listAssignableUsers(accessToken) {
  const response = await fetch(
    `${config.apiBaseUrl}/api/v1/projects/assignable-users`,
    {
      method: "GET",
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  return handleResponse(response);
}
