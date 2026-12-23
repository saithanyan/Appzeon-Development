"use client";

import DashboardView from "../../../components/DashboardView";
import ProtectedRoute from "../../../components/ProtectedRoute";

export default function AdminDashboardPage() {
  return (
    <ProtectedRoute allowedRoles={["ADMIN"]}>
      <DashboardView
        title="Admin Dashboard"
        subtitle="Organization-wide project, task, and user analytics"
      />
    </ProtectedRoute>
  );
}
