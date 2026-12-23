"use client";

import ProtectedRoute from "../../../components/ProtectedRoute";

export default function TasksPage() {
  return (
    <ProtectedRoute allowedRoles={["ADMIN", "PROJECT_MANAGER", "DEVELOPER"]}>
      <h1>Tasks</h1>
    </ProtectedRoute>
  );
}
