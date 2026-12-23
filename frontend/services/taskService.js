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

  const response = await fetch(
    `${config.apiBaseUrl}/api/v1/tasks?${params.toString()}`,
    {
      method: "GET",
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  return handleResponse(response);
}

export async function getTask(accessToken, taskId) {
  const response = await fetch(`${config.apiBaseUrl}/api/v1/tasks/${taskId}`, {
    method: "GET",
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  return handleResponse(response);
}

export async function createTask(accessToken, payload) {
  const response = await fetch(`${config.apiBaseUrl}/api/v1/tasks`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
  return handleResponse(response);
}

export async function updateTask(accessToken, taskId, payload) {
  const response = await fetch(`${config.apiBaseUrl}/api/v1/tasks/${taskId}`, {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
  return handleResponse(response);
}

export async function updateTaskStatus(accessToken, taskId, payload) {
  const response = await fetch(
    `${config.apiBaseUrl}/api/v1/tasks/${taskId}/status`,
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

export async function deleteTask(accessToken, taskId) {
  const response = await fetch(`${config.apiBaseUrl}/api/v1/tasks/${taskId}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  return handleResponse(response);
}

export async function addTaskComment(accessToken, taskId, content) {
  const response = await fetch(
    `${config.apiBaseUrl}/api/v1/tasks/${taskId}/comments`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ content }),
    }
  );
  return handleResponse(response);
}

export async function reviewTask(accessToken, taskId, action, comment = "") {
  const response = await fetch(
    `${config.apiBaseUrl}/api/v1/tasks/${taskId}/review`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ action, comment: comment || null }),
    }
  );
  return handleResponse(response);
}
