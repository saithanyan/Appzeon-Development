"use client";

import Link from "next/link";
import { useAuth } from "../hooks/useAuth";
import { getDashboardPathForRoles } from "../lib/keycloak";

export default function HomePage() {
  const { isAuthenticated, isLoading, roles, login, logout } = useAuth();
  const dashboardPath = getDashboardPathForRoles(roles);

  return (
    <main className="landing-container">
      <h1 className="landing-title">APPZEON Project Management Platform</h1>
      <p className="landing-subtitle">
        Project and team management platform for Admins, Project Managers, and
        Developers.
      </p>
      <div className="auth-actions">
        {!isLoading && isAuthenticated ? (
          <>
            <Link href={dashboardPath} className="btn-primary">
              Go to Dashboard
            </Link>
            <button type="button" onClick={logout} className="btn-secondary">
              Sign Out
            </button>
          </>
        ) : (
          <button type="button" onClick={login} className="btn-primary">
            Sign In with Keycloak
          </button>
        )}
      </div>
    </main>
  );
}
