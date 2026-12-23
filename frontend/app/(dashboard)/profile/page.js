"use client";

import ProtectedRoute from "../../../components/ProtectedRoute";
import { useAuth } from "../../../hooks/useAuth";

export default function ProfilePage() {
  const { user, roles } = useAuth();

  return (
    <ProtectedRoute allowedRoles={["ADMIN", "PROJECT_MANAGER", "DEVELOPER"]}>
      <h1>Profile</h1>
      <div className="info-card">
        <p><strong>Full Name:</strong> {user?.full_name}</p>
        <p><strong>Email:</strong> {user?.email}</p>
        <p><strong>Username:</strong> {user?.username || "—"}</p>
        <p><strong>Keycloak Subject:</strong> {user?.keycloak_user_id}</p>
        <p><strong>Roles:</strong> {roles.join(", ") || "None"}</p>
      </div>
    </ProtectedRoute>
  );
}
