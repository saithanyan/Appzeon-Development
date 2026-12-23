"use client";

import { useCallback, useEffect, useState } from "react";
import ProtectedRoute from "../../../components/ProtectedRoute";
import { useAuth } from "../../../hooks/useAuth";
import {
  createUser,
  listUsers,
  updateUserRole,
  updateUserStatus,
} from "../../../services/userService";

const REALM_ROLES = ["ADMIN", "PROJECT_MANAGER", "DEVELOPER"];

function UserManagementContent() {
  const { accessToken, user: currentUser } = useAuth();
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
    if (fullName.trim().length < 2) {
      setError("Full name must be at least 2 characters.");
      return;
    }
    if (!email.includes("@")) {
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
      setFullName("");
      setEmail("");
      setPassword("");
      setNewRole("DEVELOPER");
      setShowCreateForm(false);
      setPage(1);
      await loadUsers();
    } catch (err) {
      setError(err.message || "Failed to create user.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRoleChange(userId, role) {
    setError(null);
    try {
      await updateUserRole(accessToken, userId, role);
      await loadUsers();
    } catch (err) {
      setError(err.message || "Failed to update user role.");
    }
  }

  async function handleStatusToggle(userId, currentActive) {
    setError(null);
    try {
      await updateUserStatus(accessToken, userId, !currentActive);
      await loadUsers();
    } catch (err) {
      setError(err.message || "Failed to update user status.");
    }
  }

  return (
    <section>
      <div className="page-header">
        <h1>User Management</h1>
        <button
          type="button"
          className="btn-primary"
          onClick={() => setShowCreateForm((prev) => !prev)}
        >
          {showCreateForm ? "Cancel" : "Create User"}
        </button>
      </div>

      {error && <p className="auth-error">{error}</p>}

      {showCreateForm && (
        <form className="info-card form-grid" onSubmit={handleCreateSubmit}>
          <h2>Register New User</h2>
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
                  {r}
                </option>
              ))}
            </select>
          </div>
          <div className="form-actions">
            <button type="submit" disabled={submitting} className="btn-primary">
              {submitting ? "Creating..." : "Create User"}
            </button>
          </div>
        </form>
      )}

      <div className="toolbar">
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
              {r}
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
        <div className="info-card">Loading users...</div>
      ) : usersData.items.length === 0 ? (
        <div className="info-card">No users match the current filters.</div>
      ) : (
        <div className="table-wrapper">
          <table className="data-table">
            <thead>
              <tr>
                <th>Full Name</th>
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
                    <td>{item.full_name}</td>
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
                            {r}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <span
                        className={
                          item.is_active ? "badge badge-active" : "badge badge-inactive"
                        }
                      >
                        {item.is_active ? "Active" : "Inactive"}
                      </span>
                    </td>
                    <td>
                      <button
                        type="button"
                        className="btn-secondary btn-sm"
                        disabled={isSelf}
                        onClick={() => handleStatusToggle(item.id, item.is_active)}
                      >
                        {item.is_active ? "Deactivate" : "Activate"}
                      </button>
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
