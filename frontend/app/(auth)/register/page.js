"use client";

import Link from "next/link";

export default function RegisterPage() {
  return (
    <main className="auth-container">
      <section className="auth-card">
        <h1>Account Registration</h1>
        <p className="auth-subtitle">
          User accounts and roles are centrally managed by Keycloak. Contact an
          administrator or sign in with your Keycloak account.
        </p>
        <div className="auth-actions">
          <Link href="/login" className="btn-primary">
            Go to Sign In
          </Link>
        </div>
      </section>
    </main>
  );
}
