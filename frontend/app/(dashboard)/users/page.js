"use client";

import { useCallback, useEffect, useState } from "react";
import ProtectedRoute from "../../../components/ProtectedRoute";
import ConfirmModal from "../../../components/ui/ConfirmModal";
import { PlusIcon } from "../../../components/ui/Icons";
import StatusBadge from "../../../components/ui/StatusBadge";
import { useToast } from "../../../components/ui/ToastProvider";
import { useAuth } from "../../../hooks/useAuth";
import {
  createUser,
  listUsers,
  updateUser,
  updateUserRole,
  updateUserStatus,
} from "../../../services/userService";

const REALM_ROLES = ["ADMIN", "PROJECT_MANAGER", "DEVELOPER"];
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function getInitials(name = "") {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function UserManagementContent() {
  const { accessToken, user: currentUser } = useAuth();
  const toast = useToast();

  const [usersData, setUsersData] = useState({
    items: [],
    total: 0,
    page: 1,
    page_size: 10,
    total_pages: 1,
  });
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [showCreateForm, setShowCreateForm] = useState(false);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [newRole, setNewRole] = useState("DEVELOPER");
  const [submitting, setSubmitting] = useState(false);

  const [editingUserId, setEditingUserId] = useState(null);
  const [editFullName, setEditFullName] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [editSubmitting, setEditSubmitting] = useState(false);

  const [confirmState, setConfirmState] = useState({ open: false, busy: false });

  const loadUsers = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    setError(null);
    try {
      const data = await listUsers(accessToken, {
        search,
        isActive: statusFilter,
        role: roleFilter,
        page,
        pageSize: 10,
      });
      setUsersData(data);
    } catch (err) {
      setError(err.message || "Failed to load users.");
    } finally {
      setLoading(false);
    }
  }, [accessToken, page, roleFilter, search, statusFilter]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  async function handleCreateSubmit(event) {
    event.preventDefault();
    if (submitting) return;
    if (fullName.trim().length < 2) {
      setError("Full name must be at least 2 characters.");
      return;
    }
    if (!EMAIL_PATTERN.test(email.trim())) {
      setError("Please enter a valid email address.");
      return;
    }
    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      await createUser(accessToken, {
        full_name: fullName.trim(),
        email: email.trim(),
        password,
        role: newRole,
        is_active: true,
      });
      toast.success(`User "${email.trim()}" created with role ${newRole}.`);
      setFullName("");
      setEmail("");
      setPassword("");
      setNewRole("DEVELOPER");
      setShowCreateForm(false);
      setPage(1);
      await loadUsers();
    } catch (err) {
      const msg = err.message || "Failed to create user.";
      setError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  }

  function startEditUser(item) {
    setError(null);
    setShowCreateForm(false);
    setEditingUserId(item.id);
    setEditFullName(item.full_name || "");
    setEditEmail(item.email || "");
  }

  function cancelEditUser() {
    setEditingUserId(null);
    setEditFullName("");
    setEditEmail("");
  }

  async function handleEditSubmit(event) {
    event.preventDefault();
    if (!editingUserId || editSubmitting) return;

    const trimmedName = editFullName.trim();
    const trimmedEmail = editEmail.trim();
    if (trimmedName.length < 2) {
      setError("Full name must be at least 2 characters.");
      return;
    }
    if (!EMAIL_PATTERN.test(trimmedEmail)) {
      setError("Please enter a valid email address.");
      return;
    }

    setEditSubmitting(true);
    setError(null);
    try {
      await updateUser(accessToken, editingUserId, {
        full_name: trimmedName,
        email: trimmedEmail,
      });
      toast.success(`Updated profile for "${trimmedEmail}".`);
      cancelEditUser();
      await loadUsers();
    } catch (err) {
      const msg = err.message || "Failed to update user.";
      setError(msg);
      toast.error(msg);
    } finally {
      setEditSubmitting(false);
    }
  }

  async function handleRoleChange(userId, role) {
    setError(null);
    try {
      await updateUserRole(accessToken, userId, role);
      toast.success(`Assigned role ${role.replace(/_/g, " ")}.`);
      await loadUsers();
    } catch (err) {
      toast.error(err.message || "Failed to update user role.");
    }
  }

  function requestStatusToggle(item) {
    const nextActive = !item.is_active;
    if (!nextActive) {
      setConfirmState({
        open: true,
        busy: false,
        title: "Deactivate User",
        message: `Deactivate ${item.full_name} (${item.email})? They will be unable to sign in until reactivated.`,
        confirmLabel: "Deactivate",
        onConfirm: async () => {
          setConfirmState((s) => ({ ...s, busy: true }));
          try {
            await updateUserStatus(accessToken, item.id, false);
            toast.success(`${item.email} deactivated.`);
            setConfirmState({ open: false, busy: false });
            await loadUsers();
          } catch (err) {
            toast.error(err.message || "Failed to deactivate user.");
            setConfirmState({ open: false, busy: false });
          }
        },
      });
      return;
    }

    updateUserStatus(accessToken, item.id, true)
      .then(() => {
        toast.success(`${item.email} activated.`);
        return loadUsers();
      })
      .catch((err) => {
        toast.error(err.message || "Failed to activate user.");
      });
  }

  return (
    <section className="dashboard-stack">
      <div className="page-header">
        <div>
          <h1>User Management</h1>
          <p className="page-subtitle">
            Provision Keycloak identities, assign application roles, and manage account status
          </p>
        </div>
        <button
          type="button"
          className="btn-primary"
          onClick={() => {
            cancelEditUser();
            setShowCreateForm((prev) => !prev);
          }}
        >
          <PlusIcon size={16} />
          <span style={{ marginLeft: "0.375rem" }}>
            {showCreateForm ? "Close Form" : "Create User"}
          </span>
        </button>
      </div>

      {error && <p className="auth-error">{error}</p>}

      {showCreateForm && (
        <form className="panel-card" onSubmit={handleCreateSubmit}>
          <div className="panel-header">
            <div>
              <h2>Register New User</h2>
              <p className="panel-subtitle">
                Provisions user in Keycloak and synchronizes profile to PostgreSQL
              </p>
            </div>
          </div>
          <div className="form-grid-2">
            <div className="form-row">
              <label htmlFor="user-full-name">Full Name</label>
              <input
                id="user-full-name"
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required
                minLength={2}
              />
            </div>
            <div className="form-row">
              <label htmlFor="user-email">Email</label>
              <input
                id="user-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>
            <div className="form-row">
              <label htmlFor="user-password">Initial Password</label>
              <input
                id="user-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={8}
              />
            </div>
            <div className="form-row">
              <label htmlFor="user-role">Role</label>
              <select
                id="user-role"
                value={newRole}
                onChange={(e) => setNewRole(e.target.value)}
              >
                {REALM_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {r.replace(/_/g, " ")}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="form-actions" style={{ marginTop: "1rem" }}>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setShowCreateForm(false)}
            >
              Cancel
            </button>
            <button type="submit" disabled={submitting} className="btn-primary">
              {submitting ? "Creating..." : "Create User"}
            </button>
          </div>
        </form>
      )}

      {editingUserId && (
        <form className="panel-card" onSubmit={handleEditSubmit}>
          <div className="panel-header">
            <div>
              <h2>Edit User</h2>
              <p className="panel-subtitle">Update name and email across Keycloak and PostgreSQL</p>
            </div>
          </div>
          <div className="form-grid-2">
            <div className="form-row">
              <label htmlFor="edit-user-full-name">Full Name</label>
              <input
                id="edit-user-full-name"
                type="text"
                value={editFullName}
                onChange={(e) => setEditFullName(e.target.value)}
                required
                minLength={2}
              />
            </div>
            <div className="form-row">
              <label htmlFor="edit-user-email">Email</label>
              <input
                id="edit-user-email"
                type="email"
                value={editEmail}
                onChange={(e) => setEditEmail(e.target.value)}
                required
              />
            </div>
          </div>
          <div className="form-actions" style={{ marginTop: "1rem" }}>
            <button
              type="button"
              className="btn-secondary"
              disabled={editSubmitting}
              onClick={cancelEditUser}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={editSubmitting}
              className="btn-primary"
            >
              {editSubmitting ? "Saving..." : "Save Changes"}
            </button>
          </div>
        </form>
      )}

      <div className="panel-card">
        <div className="toolbar" style={{ marginTop: 0 }}>
          <input
            type="search"
            placeholder="Search by name or email..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
          <select
            aria-label="Filter by role"
            value={roleFilter}
            onChange={(e) => {
              setRoleFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All Roles</option>
            {REALM_ROLES.map((r) => (
              <option key={r} value={r}>
                {r.replace(/_/g, " ")}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All Statuses</option>
            <option value="true">Active</option>
            <option value="false">Inactive</option>
          </select>
        </div>

        {loading ? (
          <div className="skeleton-card" style={{ border: "none", padding: "1rem 0" }}>
            <div className="skeleton-line skeleton-lg" />
            <div className="skeleton-line skeleton-sm" />
            <div className="skeleton-line skeleton-xs" />
          </div>
        ) : usersData.items.length === 0 ? (
          <div className="empty-state">
            <p>No users match the current filters.</p>
          </div>
        ) : (
          <div className="table-wrapper" style={{ boxShadow: "none" }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>User</th>
                  <th>Email</th>
                  <th>Role</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {usersData.items.map((item) => {
                  const isSelf = item.id === currentUser?.id;
                  const primaryRole = item.roles?.[0] || "DEVELOPER";
                  return (
                    <tr key={item.id}>
                      <td>
                        <span className="user-cell">
                          <span className="mini-avatar" aria-hidden="true">
                            {getInitials(item.full_name)}
                          </span>
                          <span style={{ fontWeight: 600, color: "var(--color-primary)" }}>
                            {item.full_name}
                          </span>
                        </span>
                      </td>
                      <td>{item.email}</td>
                      <td>
                        <select
                          aria-label={`Role for ${item.email}`}
                          value={primaryRole}
                          disabled={isSelf}
                          onChange={(e) => handleRoleChange(item.id, e.target.value)}
                        >
                          {REALM_ROLES.map((r) => (
                            <option key={r} value={r}>
                              {r.replace(/_/g, " ")}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td>
                        <StatusBadge
                          value={item.is_active ? "ACTIVE_USER" : "INACTIVE_USER"}
                          label={item.is_active ? "Active" : "Inactive"}
                        />
                      </td>
                      <td>
                        <div className="table-actions">
                          <button
                            type="button"
                            className="btn-secondary btn-sm"
                            onClick={() => startEditUser(item)}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className={`${item.is_active ? "btn-danger" : "btn-primary"} btn-sm`}
                            disabled={isSelf}
                            onClick={() => requestStatusToggle(item)}
                          >
                            {item.is_active ? "Deactivate" : "Activate"}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <div className="pagination">
          <button
            type="button"
            className="btn-secondary btn-sm"
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
          >
            Previous
          </button>
          <span>
            Page {usersData.page} of {usersData.total_pages} ({usersData.total} total)
          </span>
          <button
            type="button"
            className="btn-secondary btn-sm"
            disabled={page >= usersData.total_pages}
            onClick={() => setPage((p) => p + 1)}
          >
            Next
          </button>
        </div>
      </div>

      <ConfirmModal
        open={confirmState.open}
        title={confirmState.title || "Confirm Action"}
        message={confirmState.message || ""}
        confirmLabel={confirmState.confirmLabel || "Confirm"}
        busy={confirmState.busy}
        onConfirm={confirmState.onConfirm}
        onCancel={() => setConfirmState({ open: false, busy: false })}
      />
    </section>
  );
}

export default function UsersPage() {
  return (
    <ProtectedRoute allowedRoles={["ADMIN"]}>
      <UserManagementContent />
    </ProtectedRoute>
  );
}
