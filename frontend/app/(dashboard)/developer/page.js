"use client";

import ProtectedRoute from "../../../components/ProtectedRoute";
import { useAuth } from "../../../hooks/useAuth";

export default function DeveloperDashboardPage() {
  const { user, roles } = useAuth();

  return (
    <ProtectedRoute allowedRoles={["DEVELOPER", "ADMIN"]}>
      <h1>Developer Dashboard</h1>
      <div className="info-card">
        <p>Signed in as: {user?.full_name} ({user?.email})</p>
        <p>Roles: {roles.join(", ")}</p>
      </div>
    </ProtectedRoute>
  );
}
