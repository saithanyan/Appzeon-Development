import { config } from "../lib/config";

export async function getDashboardSummary(accessToken) {
  const response = await fetch(`${config.apiBaseUrl}/api/v1/dashboard/summary`, {
    method: "GET",
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!response.ok) {
    throw new Error("Failed to load dashboard analytics.");
  }
  return response.json();
}
