"use client";

import { useCallback, useEffect, useState } from "react";
import ProtectedRoute from "../../../components/ProtectedRoute";
import ConfirmModal from "../../../components/ui/ConfirmModal";
import { PlusIcon } from "../../../components/ui/Icons";
import StatusBadge from "../../../components/ui/StatusBadge";
import { useToast } from "../../../components/ui/ToastProvider";
import { useAuth } from "../../../hooks/useAuth";
import {
  addProjectMember,
  createProject,
  deleteProject,
  getProject,
  listAssignableUsers,
  listProjects,
  removeProjectMember,
  updateProject,
} from "../../../services/projectService";

const PROJECT_STATUSES = [
  "PLANNED",
  "ACTIVE",
  "ON_HOLD",
  "COMPLETED",
  "ARCHIVED",
];

function getInitials(name = "") {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function ProjectsContent() {
  const { accessToken, roles, user } = useAuth();
  const toast = useToast();
  const isAdmin = roles.includes("ADMIN");
  const isPMOrAdmin = isAdmin || roles.includes("PROJECT_MANAGER");

  const [projectsData, setProjectsData] = useState({
    items: [],
    total: 0,
    page: 1,
    page_size: 10,
    total_pages: 1,
  });
  const [assignableUsers, setAssignableUsers] = useState([]);
  const [selectedProject, setSelectedProject] = useState(null);
  const [selectedMemberId, setSelectedMemberId] = useState("");

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [showCreateForm, setShowCreateForm] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [status, setStatus] = useState("PLANNED");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [managerId, setManagerId] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Edit project state
  const [editingProjectId, setEditingProjectId] = useState(null);
  const [editName, setEditName] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editStartDate, setEditStartDate] = useState("");
  const [editEndDate, setEditEndDate] = useState("");
  const [editManagerId, setEditManagerId] = useState("");
  const [editSubmitting, setEditSubmitting] = useState(false);

  // Confirmation dialog state
  const [confirmState, setConfirmState] = useState({ open: false, busy: false });

  const loadProjects = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    setError(null);
    try {
      const data = await listProjects(accessToken, {
        search,
        status: statusFilter,
        page,
        pageSize: 10,
      });
      setProjectsData(data);
    } catch (err) {
      setError(err.message || "Failed to load projects.");
    } finally {
      setLoading(false);
    }
  }, [accessToken, page, search, statusFilter]);

  useEffect(() => {
    loadProjects();
  }, [loadProjects]);

  useEffect(() => {
    if (!accessToken || !isPMOrAdmin) return;
    listAssignableUsers(accessToken)
      .then(setAssignableUsers)
      .catch(() => {});
  }, [accessToken, isPMOrAdmin]);

  async function handleCreateSubmit(event) {
    event.preventDefault();
    if (submitting) return;
    if (name.trim().length < 2) {
      setError("Project name must be at least 2 characters.");
      return;
    }
    if (startDate && endDate && endDate < startDate) {
      setError("Project end date cannot be earlier than start date.");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await createProject(accessToken, {
        name: name.trim(),
        description: description.trim() || null,
        status,
        start_date: startDate || null,
        end_date: endDate || null,
        project_manager_id: managerId || null,
      });
      toast.success(`Project "${name.trim()}" created.`);
      setName("");
      setDescription("");
      setStatus("PLANNED");
      setStartDate("");
      setEndDate("");
      setManagerId("");
      setShowCreateForm(false);
      setPage(1);
      await loadProjects();
    } catch (err) {
      const msg = err.message || "Failed to create project.";
      setError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  }

  function startEditProject(proj) {
    setError(null);
    setShowCreateForm(false);
    setEditingProjectId(proj.id);
    setEditName(proj.name || "");
    setEditDescription(proj.description || "");
    setEditStartDate(proj.start_date || "");
    setEditEndDate(proj.end_date || "");
    setEditManagerId(proj.project_manager_id || "");
  }

  function cancelEditProject() {
    setEditingProjectId(null);
    setEditName("");
    setEditDescription("");
    setEditStartDate("");
    setEditEndDate("");
    setEditManagerId("");
  }

  async function handleEditSubmit(event) {
    event.preventDefault();
    if (!editingProjectId || editSubmitting) return;
    if (editName.trim().length < 2) {
      setError("Project name must be at least 2 characters.");
      return;
    }
    if (editStartDate && editEndDate && editEndDate < editStartDate) {
      setError("Project end date cannot be earlier than start date.");
      return;
    }

    setEditSubmitting(true);
    setError(null);
    try {
      const payload = {
        name: editName.trim(),
        description: editDescription.trim() || null,
        start_date: editStartDate || null,
        end_date: editEndDate || null,
      };
      if (isAdmin && editManagerId) {
        payload.project_manager_id = editManagerId;
      }
      const updated = await updateProject(accessToken, editingProjectId, payload);
      if (selectedProject?.id === editingProjectId) {
        setSelectedProject(updated);
      }
      toast.success(`Project "${updated.name}" updated.`);
      cancelEditProject();
      await loadProjects();
    } catch (err) {
      const msg = err.message || "Failed to update project.";
      setError(msg);
      toast.error(msg);
    } finally {
      setEditSubmitting(false);
    }
  }

  async function handleSelectProject(projectId) {
    setError(null);
    try {
      const detail = await getProject(accessToken, projectId);
      setSelectedProject(detail);
      setSelectedMemberId("");
    } catch (err) {
      toast.error(err.message || "Failed to load project details.");
    }
  }

  async function handleStatusChange(projectId, nextStatus) {
    setError(null);
    try {
      const updated = await updateProject(accessToken, projectId, {
        status: nextStatus,
      });
      if (selectedProject?.id === projectId) {
        setSelectedProject(updated);
      }
      toast.success(`Project status updated to ${nextStatus.replace(/_/g, " ")}.`);
      await loadProjects();
    } catch (err) {
      toast.error(err.message || "Failed to update project status.");
    }
  }

  function requestDeleteProject(proj) {
    setConfirmState({
      open: true,
      busy: false,
      title: "Delete Project",
      message: `Are you sure you want to delete "${proj.name}"? All tasks and comments inside this project will be removed.`,
      confirmLabel: "Delete Project",
      onConfirm: async () => {
        setConfirmState((s) => ({ ...s, busy: true }));
        try {
          await deleteProject(accessToken, proj.id);
          if (selectedProject?.id === proj.id) setSelectedProject(null);
          if (editingProjectId === proj.id) cancelEditProject();
          toast.success(`Project "${proj.name}" deleted.`);
          setConfirmState({ open: false, busy: false });
          await loadProjects();
        } catch (err) {
          toast.error(err.message || "Failed to delete project.");
          setConfirmState({ open: false, busy: false });
        }
      },
    });
  }

  async function handleAddMember(event) {
    event.preventDefault();
    if (!selectedProject || !selectedMemberId) return;
    setError(null);
    try {
      const updated = await addProjectMember(
        accessToken,
        selectedProject.id,
        selectedMemberId
      );
      setSelectedProject(updated);
      setSelectedMemberId("");
      toast.success("Team member added to project.");
      await loadProjects();
    } catch (err) {
      toast.error(err.message || "Failed to add team member.");
    }
  }

  function requestRemoveMember(member) {
    if (!selectedProject) return;
    setConfirmState({
      open: true,
      busy: false,
      title: "Remove Team Member",
      message: `Remove ${member.full_name} (${member.email}) from "${selectedProject.name}"?`,
      confirmLabel: "Remove Member",
      onConfirm: async () => {
        setConfirmState((s) => ({ ...s, busy: true }));
        try {
          const updated = await removeProjectMember(
            accessToken,
            selectedProject.id,
            member.user_id
          );
          setSelectedProject(updated);
          toast.success(`${member.full_name} removed from project.`);
          setConfirmState({ open: false, busy: false });
          await loadProjects();
        } catch (err) {
          toast.error(err.message || "Failed to remove team member.");
          setConfirmState({ open: false, busy: false });
        }
      },
    });
  }

  const canManageSelected =
    selectedProject &&
    (isAdmin ||
      (roles.includes("PROJECT_MANAGER") &&
        selectedProject.project_manager_id === user?.id));

  return (
    <section className="dashboard-stack">
      <div className="page-header">
        <div>
          <h1>Projects</h1>
          <p className="page-subtitle">
            Manage project timelines, leads, and cross-functional team memberships
          </p>
        </div>
        {isAdmin && (
          <button
            type="button"
            className="btn-primary"
            onClick={() => {
              cancelEditProject();
              setShowCreateForm((prev) => !prev);
            }}
          >
            <PlusIcon size={16} />
            <span style={{ marginLeft: "0.375rem" }}>
              {showCreateForm ? "Close Form" : "Create Project"}
            </span>
          </button>
        )}
      </div>

      {error && <p className="auth-error">{error}</p>}

      {isAdmin && showCreateForm && (
        <form className="panel-card" onSubmit={handleCreateSubmit}>
          <div className="panel-header">
            <div>
              <h2>Create Project</h2>
              <p className="panel-subtitle">Provision a new workspace project</p>
            </div>
          </div>
          <div className="form-grid-2">
            <div className="form-row">
              <label htmlFor="project-name">Project Name</label>
              <input
                id="project-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                minLength={2}
              />
            </div>
            <div className="form-row">
              <label htmlFor="project-status">Status</label>
              <select
                id="project-status"
                value={status}
                onChange={(e) => setStatus(e.target.value)}
              >
                {PROJECT_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s.replace(/_/g, " ")}
                  </option>
                ))}
              </select>
            </div>
            <div className="form-row form-span-2">
              <label htmlFor="project-desc">Description</label>
              <input
                id="project-desc"
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>
            <div className="form-row">
              <label htmlFor="project-start">Start Date</label>
              <input
                id="project-start"
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
              />
            </div>
            <div className="form-row">
              <label htmlFor="project-end">End Date</label>
              <input
                id="project-end"
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
              />
            </div>
            <div className="form-row form-span-2">
              <label htmlFor="project-manager">Project Manager</label>
              <select
                id="project-manager"
                value={managerId}
                onChange={(e) => setManagerId(e.target.value)}
              >
                <option value="">Unassigned</option>
                {assignableUsers.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.full_name} ({u.email})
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
              {submitting ? "Creating..." : "Create Project"}
            </button>
          </div>
        </form>
      )}

      {editingProjectId && (
        <form className="panel-card" onSubmit={handleEditSubmit}>
          <div className="panel-header">
            <div>
              <h2>Edit Project</h2>
              <p className="panel-subtitle">Update project schedule and metadata</p>
            </div>
          </div>
          <div className="form-grid-2">
            <div className="form-row form-span-2">
              <label htmlFor="edit-project-name">Project Name</label>
              <input
                id="edit-project-name"
                type="text"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                required
                minLength={2}
              />
            </div>
            <div className="form-row form-span-2">
              <label htmlFor="edit-project-desc">Description</label>
              <input
                id="edit-project-desc"
                type="text"
                value={editDescription}
                onChange={(e) => setEditDescription(e.target.value)}
              />
            </div>
            <div className="form-row">
              <label htmlFor="edit-project-start">Start Date</label>
              <input
                id="edit-project-start"
                type="date"
                value={editStartDate}
                onChange={(e) => setEditStartDate(e.target.value)}
              />
            </div>
            <div className="form-row">
              <label htmlFor="edit-project-end">End Date</label>
              <input
                id="edit-project-end"
                type="date"
                value={editEndDate}
                onChange={(e) => setEditEndDate(e.target.value)}
              />
            </div>
            {isAdmin && (
              <div className="form-row form-span-2">
                <label htmlFor="edit-project-manager">Project Manager</label>
                <select
                  id="edit-project-manager"
                  value={editManagerId}
                  onChange={(e) => setEditManagerId(e.target.value)}
                >
                  <option value="">Keep Current / Unassigned</option>
                  {assignableUsers.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.full_name} ({u.email})
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
          <div className="form-actions" style={{ marginTop: "1rem" }}>
            <button
              type="button"
              className="btn-secondary"
              disabled={editSubmitting}
              onClick={cancelEditProject}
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
            placeholder="Search projects by name or description..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
          <select
            aria-label="Filter by project status"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All Statuses</option>
            {PROJECT_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s.replace(/_/g, " ")}
              </option>
            ))}
          </select>
        </div>

        {loading ? (
          <div className="skeleton-card" style={{ border: "none", padding: "1rem 0" }}>
            <div className="skeleton-line skeleton-lg" />
            <div className="skeleton-line skeleton-sm" />
            <div className="skeleton-line skeleton-xs" />
          </div>
        ) : projectsData.items.length === 0 ? (
          <div className="empty-state">
            <p>No projects match your current filters.</p>
          </div>
        ) : (
          <div className="table-wrapper" style={{ boxShadow: "none" }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Project</th>
                  <th>Status</th>
                  <th>Project Manager</th>
                  <th>Team</th>
                  <th>Timeline</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {projectsData.items.map((proj) => {
                  const canManageRow =
                    isAdmin ||
                    (roles.includes("PROJECT_MANAGER") &&
                      proj.project_manager_id === user?.id);
                  return (
                    <tr key={proj.id}>
                      <td>
                        <div style={{ fontWeight: 600, color: "var(--color-primary)" }}>
                          {proj.name}
                        </div>
                        {proj.description && (
                          <div style={{ fontSize: "0.75rem", color: "var(--color-text-subtle)" }}>
                            {proj.description}
                          </div>
                        )}
                      </td>
                      <td>
                        {canManageRow ? (
                          <select
                            aria-label={`Status for ${proj.name}`}
                            value={proj.status}
                            onChange={(e) =>
                              handleStatusChange(proj.id, e.target.value)
                            }
                          >
                            {PROJECT_STATUSES.map((s) => (
                              <option key={s} value={s}>
                                {s.replace(/_/g, " ")}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <StatusBadge value={proj.status} />
                        )}
                      </td>
                      <td>
                        {proj.project_manager ? (
                          <span className="user-cell">
                            <span className="mini-avatar" aria-hidden="true">
                              {getInitials(proj.project_manager.full_name)}
                            </span>
                            <span>{proj.project_manager.full_name}</span>
                          </span>
                        ) : (
                          <span style={{ color: "var(--color-text-subtle)" }}>Unassigned</span>
                        )}
                      </td>
                      <td>
                        <span className="panel-badge">{proj.member_count} members</span>
                      </td>
                      <td style={{ whiteSpace: "nowrap", fontSize: "0.8125rem", color: "var(--color-text-muted)" }}>
                        {proj.start_date || "—"} → {proj.end_date || "—"}
                      </td>
                      <td>
                        <div className="table-actions">
                          <button
                            type="button"
                            className="btn-secondary btn-sm"
                            onClick={() => handleSelectProject(proj.id)}
                          >
                            Details & Team
                          </button>
                          {canManageRow && (
                            <button
                              type="button"
                              className="btn-secondary btn-sm"
                              onClick={() => startEditProject(proj)}
                            >
                              Edit
                            </button>
                          )}
                          {isAdmin && (
                            <button
                              type="button"
                              className="btn-danger btn-sm"
                              onClick={() => requestDeleteProject(proj)}
                            >
                              Delete
                            </button>
                          )}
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
            Page {projectsData.page} of {projectsData.total_pages} (
            {projectsData.total} total)
          </span>
          <button
            type="button"
            className="btn-secondary btn-sm"
            disabled={page >= projectsData.total_pages}
            onClick={() => setPage((p) => p + 1)}
          >
            Next
          </button>
        </div>
      </div>

      {selectedProject && (
        <div className="panel-card">
          <div className="panel-header">
            <div>
              <h2>{selectedProject.name}</h2>
              <p className="panel-subtitle">
                {selectedProject.description || "No description provided."}
              </p>
            </div>
            <button
              type="button"
              className="btn-secondary btn-sm"
              onClick={() => setSelectedProject(null)}
            >
              Close
            </button>
          </div>

          <div className="detail-grid">
            <div className="detail-kv">
              <span className="detail-k">Status</span>
              <span className="detail-v">
                <StatusBadge value={selectedProject.status} />
              </span>
            </div>
            <div className="detail-kv">
              <span className="detail-k">Project Manager</span>
              <span className="detail-v">
                {selectedProject.project_manager?.full_name || "Unassigned"}
              </span>
            </div>
            <div className="detail-kv">
              <span className="detail-k">Start Date</span>
              <span className="detail-v">{selectedProject.start_date || "—"}</span>
            </div>
            <div className="detail-kv">
              <span className="detail-k">End Date</span>
              <span className="detail-v">{selectedProject.end_date || "—"}</span>
            </div>
          </div>

          <h3>Team Members ({selectedProject.members.length})</h3>

          {canManageSelected && (
            <form className="toolbar" onSubmit={handleAddMember}>
              <select
                aria-label="Select user to add"
                value={selectedMemberId}
                onChange={(e) => setSelectedMemberId(e.target.value)}
                required
              >
                <option value="">Select user to add...</option>
                {assignableUsers.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.full_name} ({u.email})
                  </option>
                ))}
              </select>
              <button type="submit" className="btn-primary btn-sm">
                Add Member
              </button>
            </form>
          )}

          {selectedProject.members.length === 0 ? (
            <div className="empty-state">No team members assigned yet.</div>
          ) : (
            <div className="table-wrapper" style={{ boxShadow: "none", marginTop: "0.75rem" }}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Member</th>
                    <th>Email</th>
                    {canManageSelected && <th>Action</th>}
                  </tr>
                </thead>
                <tbody>
                  {selectedProject.members.map((m) => (
                    <tr key={m.id}>
                      <td>
                        <span className="user-cell">
                          <span className="mini-avatar" aria-hidden="true">
                            {getInitials(m.full_name)}
                          </span>
                          <span>{m.full_name}</span>
                        </span>
                      </td>
                      <td>{m.email}</td>
                      {canManageSelected && (
                        <td>
                          <button
                            type="button"
                            className="btn-danger btn-sm"
                            onClick={() => requestRemoveMember(m)}
                          >
                            Remove
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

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

export default function ProjectsPage() {
  return (
    <ProtectedRoute allowedRoles={["ADMIN", "PROJECT_MANAGER", "DEVELOPER"]}>
      <ProjectsContent />
    </ProtectedRoute>
  );
}
