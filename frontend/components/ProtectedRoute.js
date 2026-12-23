"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useAuth } from "../hooks/useAuth";
import { getDashboardPathForRoles } from "../lib/keycloak";

export default function ProtectedRoute({ allowedRoles, children }) {
  const router = useRouter();
  const { user, roles, isAuthenticated, isLoading, logout } = useAuth();

  useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      router.replace("/login");
    }
  }, [isAuthenticated, isLoading, router]);

  if (isLoading) {
    return (
      <main className="route-container">
        <p>Verifying session...</p>
      </main>
    );
  }

  if (!isAuthenticated) {
    return null;
  }

  const hasAccess =
    !allowedRoles ||
    allowedRoles.length === 0 ||
    allowedRoles.some((role) => roles.includes(role));

  if (!hasAccess) {
    const homePath = getDashboardPathForRoles(roles);
    return (
      <main className="auth-container">
        <section className="auth-card">
          <h1>Access Denied</h1>
          <p className="auth-subtitle">
            You do not have permission to view this page. Required role:{" "}
            {allowedRoles.join(", ")}.
          </p>
          <div className="auth-actions">
            <Link href={homePath} className="btn-primary">
              Go to My Dashboard
            </Link>
            <button type="button" onClick={logout} className="btn-secondary">
              Sign Out
            </button>
          </div>
        </section>
      </main>
    );
  }

  const dashboardHome = getDashboardPathForRoles(roles);

  return (
    <div className="dashboard-shell">
      <header className="dashboard-header">
        <div className="dashboard-brand">
          <Link href={dashboardHome}>APPZEON</Link>
        </div>
        <nav className="dashboard-nav">
          <Link href={dashboardHome}>Dashboard</Link>
          <Link href="/projects">Projects</Link>
          <Link href="/tasks">Tasks</Link>
          {roles.includes("ADMIN") && <Link href="/users">Users</Link>}
          <Link href="/profile">Profile</Link>
        </nav>
        <div className="dashboard-user">
          <span>{user?.full_name}</span>
          <button type="button" onClick={logout} className="btn-secondary">
            Sign Out
          </button>
        </div>
      </header>
      <main className="route-container">{children}</main>
    </div>
  );
}
