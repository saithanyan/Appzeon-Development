"use client";

import DashboardView from "../../../components/DashboardView";
import ProtectedRoute from "../../../components/ProtectedRoute";

export default function ProjectManagerDashboardPage() {
  return (
    <ProtectedRoute allowedRoles={["PROJECT_MANAGER", "ADMIN"]}>
      <DashboardView
        title="Project Manager Dashboard"
        subtitle="Assigned projects, team workload, and task progress"
      />
    </ProtectedRoute>
  );
}
