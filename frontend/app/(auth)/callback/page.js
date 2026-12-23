"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { useAuth } from "../../../hooks/useAuth";
import { getDashboardPathForRoles } from "../../../lib/keycloak";

function CallbackHandler() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { completeLogin } = useAuth();
  const [errorMessage, setErrorMessage] = useState(null);
  const processedRef = useRef(false);

  useEffect(() => {
    if (processedRef.current) return;
    processedRef.current = true;

    const code = searchParams.get("code");
    const state = searchParams.get("state");
    const oauthError = searchParams.get("error_description") || searchParams.get("error");

    if (oauthError) {
      setErrorMessage(oauthError);
      return;
    }

    if (!code || !state) {
      setErrorMessage("Missing authorization code or state from Keycloak.");
      return;
    }

    completeLogin(code, state)
      .then((profile) => {
        router.replace(getDashboardPathForRoles(profile?.roles || []));
      })
      .catch((err) => {
        setErrorMessage(err.message || "Authentication failed.");
      });
  }, [completeLogin, router, searchParams]);

  return (
    <main className="auth-container">
      <section className="auth-card">
        {errorMessage ? (
          <>
            <h1>Authentication Error</h1>
            <p className="auth-error">{errorMessage}</p>
            <div className="auth-actions">
              <Link href="/login" className="btn-primary">
                Back to Login
              </Link>
            </div>
          </>
        ) : (
          <>
            <h1>Signing you in...</h1>
            <p className="auth-subtitle">
              Completing Keycloak authentication and synchronizing your profile.
            </p>
          </>
        )}
      </section>
    </main>
  );
}

export default function CallbackPage() {
  return (
    <Suspense
      fallback={
        <main className="auth-container">
          <section className="auth-card">
            <h1>Signing you in...</h1>
          </section>
        </main>
      }
    >
      <CallbackHandler />
    </Suspense>
  );
}
