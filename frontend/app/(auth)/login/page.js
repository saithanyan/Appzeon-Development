"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useAuth } from "../../../hooks/useAuth";
import { getDashboardPathForRoles } from "../../../lib/keycloak";

export default function LoginPage() {
  const router = useRouter();
  const { isAuthenticated, isLoading, roles, authError, login } = useAuth();

  useEffect(() => {
    if (!isLoading && isAuthenticated) {
      router.replace(getDashboardPathForRoles(roles));
    }
  }, [isAuthenticated, isLoading, roles, router]);

  return (
    <main className="auth-container">
      <section className="auth-card">
        <h1>Sign In to APPZEON</h1>
        <p className="auth-subtitle">
          Authenticate securely through Keycloak OpenID Connect (PKCE).
        </p>
        {authError && <p className="auth-error">{authError}</p>}
        <div className="auth-actions">
          <button
            type="button"
            onClick={login}
            disabled={isLoading}
            className="btn-primary"
          >
            {isLoading ? "Checking session..." : "Sign In with Keycloak"}
          </button>
        </div>
      </section>
    </main>
  );
}
