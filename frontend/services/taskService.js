import { authorizedRequest } from "../lib/apiClient";
import { config } from "../lib/config";

export async function listTasks(
  accessToken,
  {
    search = "",
    projectId = "",
    status = "",
    priority = "",
    sortBy = "created_at_desc",
    page = 1,
    pageSize = 10,
  } = {}
) {
  const params = new URLSearchParams({
    page: String(page),
    page_size: String(pageSize),
    sort_by: sortBy,
  });
  if (search.trim()) params.set("search", search.trim());
  if (projectId) params.set("project_id", projectId);
  if (status) params.set("status", status);
  if (priority) params.set("priority", priority);

  return authorizedRequest(
    `${config.apiBaseUrl}/api/v1/tasks?${params.toString()}`,
    accessToken,
    { method: "GET" }
  );
}

export async function getTask(accessToken, taskId) {
  return authorizedRequest(
    `${config.apiBaseUrl}/api/v1/tasks/${taskId}`,
    accessToken,
    { method: "GET" }
  );
}

export async function createTask(accessToken, payload) {
  return authorizedRequest(`${config.apiBaseUrl}/api/v1/tasks`, accessToken, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export async function updateTask(accessToken, taskId, payload) {
  return authorizedRequest(
    `${config.apiBaseUrl}/api/v1/tasks/${taskId}`,
    accessToken,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }
  );
}

export async function updateTaskStatus(accessToken, taskId, payload) {
  return authorizedRequest(
    `${config.apiBaseUrl}/api/v1/tasks/${taskId}/status`,
    accessToken,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }
  );
}

export async function deleteTask(accessToken, taskId) {
  return authorizedRequest(
    `${config.apiBaseUrl}/api/v1/tasks/${taskId}`,
    accessToken,
    { method: "DELETE" }
  );
}

export async function addTaskComment(accessToken, taskId, content) {
  return authorizedRequest(
    `${config.apiBaseUrl}/api/v1/tasks/${taskId}/comments`,
    accessToken,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content }),
    }
  );
}

export async function reviewTask(accessToken, taskId, action, comment = "") {
  return authorizedRequest(
    `${config.apiBaseUrl}/api/v1/tasks/${taskId}/review`,
    accessToken,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, comment: comment || null }),
    }
  );
}
