"use client";

import ProtectedRoute from "../../../components/ProtectedRoute";
import { ShieldIcon, UserIcon } from "../../../components/ui/Icons";
import StatusBadge from "../../../components/ui/StatusBadge";
import { useAuth } from "../../../hooks/useAuth";

const APP_ROLES = ["ADMIN", "PROJECT_MANAGER", "DEVELOPER"];

function getInitials(name = "") {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "U";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export default function ProfilePage() {
  const { user, roles } = useAuth();
  const appRoles = roles.filter((r) => APP_ROLES.includes(r));
  const initials = getInitials(user?.full_name || user?.email || "");

  return (
    <ProtectedRoute allowedRoles={APP_ROLES}>
      <section className="dashboard-stack">
        <div className="page-header">
          <div>
            <h1>Profile</h1>
            <p className="page-subtitle">
              Your APPZEON workspace account and Keycloak identity details
            </p>
          </div>
        </div>

        <div className="panel-card">
          <div className="profile-hero">
            <div className="profile-avatar-lg" aria-hidden="true">
              {initials}
            </div>
            <div className="profile-identity">
              <h2>{user?.full_name || "Authenticated User"}</h2>
              <p style={{ color: "var(--color-text-muted)", fontSize: "0.9375rem" }}>
                {user?.email}
              </p>
              <div className="profile-badges">
                {appRoles.map((role) => (
                  <StatusBadge key={role} value={role} />
                ))}
                <StatusBadge
                  value={user?.is_active ? "ACTIVE_USER" : "INACTIVE_USER"}
                  label={user?.is_active ? "Active Account" : "Inactive"}
                />
              </div>
            </div>
          </div>
        </div>

        <div className="charts-grid">
          <div className="panel-card">
            <div className="panel-header">
              <div>
                <h3>Account Information</h3>
                <p className="panel-subtitle">Synchronized PostgreSQL profile</p>
              </div>
              <span className="metric-icon metric-icon-indigo">
                <UserIcon size={17} />
              </span>
            </div>

            <div className="detail-grid" style={{ marginTop: 0 }}>
              <div className="detail-kv">
                <span className="detail-k">Full Name</span>
                <span className="detail-v">{user?.full_name || "—"}</span>
              </div>
              <div className="detail-kv">
                <span className="detail-k">Email Address</span>
                <span className="detail-v">{user?.email || "—"}</span>
              </div>
              <div className="detail-kv">
                <span className="detail-k">Username</span>
                <span className="detail-v">{user?.username || "—"}</span>
              </div>
              <div className="detail-kv">
                <span className="detail-k">Account Status</span>
                <span className="detail-v">
                  {user?.is_active ? "Active" : "Inactive"}
                </span>
              </div>
            </div>
          </div>

          <div className="panel-card">
            <div className="panel-header">
              <div>
                <h3>Keycloak Identity</h3>
                <p className="panel-subtitle">OpenID Connect authentication authority</p>
              </div>
              <span className="metric-icon metric-icon-emerald">
                <ShieldIcon size={17} />
              </span>
            </div>

            <div className="detail-grid" style={{ marginTop: 0 }}>
              <div className="detail-kv">
                <span className="detail-k">Identity Provider</span>
                <span className="detail-v">Keycloak OIDC (appzeon realm)</span>
              </div>
              <div className="detail-kv">
                <span className="detail-k">Assigned Roles</span>
                <span className="detail-v">
                  {appRoles.length > 0 ? appRoles.join(", ") : "None"}
                </span>
              </div>
              <div className="detail-kv" style={{ gridColumn: "1 / -1" }}>
                <span className="detail-k">Keycloak Subject (sub)</span>
                <span className="detail-v" style={{ fontFamily: "monospace", fontSize: "0.8125rem" }}>
                  {user?.keycloak_user_id || "—"}
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>
    </ProtectedRoute>
  );
}
