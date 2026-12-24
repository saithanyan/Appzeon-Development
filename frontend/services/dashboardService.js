import { authorizedRequest } from "../lib/apiClient";
import { config } from "../lib/config";

export async function getDashboardSummary(accessToken) {
  return authorizedRequest(
    `${config.apiBaseUrl}/api/v1/dashboard/summary`,
    accessToken,
    { method: "GET" }
  );
}

export async function getDashboardActivities(
  accessToken,
  page = 1,
  pageSize = 8
) {
  const params = new URLSearchParams({
    page: String(page),
    page_size: String(pageSize),
  });
  return authorizedRequest(
    `${config.apiBaseUrl}/api/v1/dashboard/activities?${params.toString()}`,
    accessToken,
    { method: "GET" }
  );
}
