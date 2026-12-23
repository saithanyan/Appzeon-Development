import { config } from "../lib/config";

export async function fetchCurrentUser(accessToken) {
  const response = await fetch(`${config.apiBaseUrl}/api/v1/auth/me`, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (!response.ok) {
    const error = new Error("Failed to fetch authenticated user profile.");
    error.status = response.status;
    throw error;
  }

  return response.json();
}
