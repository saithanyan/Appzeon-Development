import { authorizedRequest } from "../lib/apiClient";
import { config } from "../lib/config";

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

  return authorizedRequest(
    `${config.apiBaseUrl}/api/v1/projects?${params.toString()}`,
    accessToken,
    { method: "GET" }
  );
}

export async function getProject(accessToken, projectId) {
  return authorizedRequest(
    `${config.apiBaseUrl}/api/v1/projects/${projectId}`,
    accessToken,
    { method: "GET" }
  );
}

export async function createProject(accessToken, payload) {
  return authorizedRequest(`${config.apiBaseUrl}/api/v1/projects`, accessToken, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export async function updateProject(accessToken, projectId, payload) {
  return authorizedRequest(
    `${config.apiBaseUrl}/api/v1/projects/${projectId}`,
    accessToken,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }
  );
}

export async function deleteProject(accessToken, projectId) {
  return authorizedRequest(
    `${config.apiBaseUrl}/api/v1/projects/${projectId}`,
    accessToken,
    { method: "DELETE" }
  );
}

export async function addProjectMember(accessToken, projectId, userId) {
  return authorizedRequest(
    `${config.apiBaseUrl}/api/v1/projects/${projectId}/members`,
    accessToken,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ user_id: userId }),
    }
  );
}

export async function removeProjectMember(accessToken, projectId, userId) {
  return authorizedRequest(
    `${config.apiBaseUrl}/api/v1/projects/${projectId}/members/${userId}`,
    accessToken,
    { method: "DELETE" }
  );
}

export async function listAssignableUsers(accessToken) {
  return authorizedRequest(
    `${config.apiBaseUrl}/api/v1/projects/assignable-users`,
    accessToken,
    { method: "GET" }
  );
}
