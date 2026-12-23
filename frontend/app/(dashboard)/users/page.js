"use client";

import ProtectedRoute from "../../../components/ProtectedRoute";

export default function UsersPage() {
  return (
    <ProtectedRoute allowedRoles={["ADMIN"]}>
      <h1>User Management</h1>
    </ProtectedRoute>
  );
}
