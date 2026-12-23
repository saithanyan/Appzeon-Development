"use client";

import ProtectedRoute from "../../../components/ProtectedRoute";
import { useAuth } from "../../../hooks/useAuth";

export default function ProjectManagerDashboardPage() {
  const { user, roles } = useAuth();

  return (
    <ProtectedRoute allowedRoles={["PROJECT_MANAGER", "ADMIN"]}>
      <h1>Project Manager Dashboard</h1>
      <div className="info-card">
        <p>Signed in as: {user?.full_name} ({user?.email})</p>
        <p>Roles: {roles.join(", ")}</p>
      </div>
    </ProtectedRoute>
  );
}
