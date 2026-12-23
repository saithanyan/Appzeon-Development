"use client";

import DashboardView from "../../../components/DashboardView";
import ProtectedRoute from "../../../components/ProtectedRoute";

export default function DeveloperDashboardPage() {
  return (
    <ProtectedRoute allowedRoles={["DEVELOPER", "ADMIN"]}>
      <DashboardView
        title="Developer Dashboard"
        subtitle="My assigned tasks, deadlines, and completion progress"
      />
    </ProtectedRoute>
  );
}
