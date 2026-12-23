"use client";

import ProtectedRoute from "../../../components/ProtectedRoute";

export default function ProjectsPage() {
  return (
    <ProtectedRoute allowedRoles={["ADMIN", "PROJECT_MANAGER", "DEVELOPER"]}>
      <h1>Projects</h1>
    </ProtectedRoute>
  );
}
