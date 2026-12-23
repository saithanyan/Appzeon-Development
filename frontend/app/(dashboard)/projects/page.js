"use client";

import { useCallback, useEffect, useState } from "react";
import ProtectedRoute from "../../../components/ProtectedRoute";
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

function ProjectsContent() {
  const { accessToken, roles, user } = useAuth();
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
    if (name.trim().length < 2) {
      setError("Project name must be at least 2 characters.");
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
      setError(err.message || "Failed to create project.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSelectProject(projectId) {
    setError(null);
    try {
      const detail = await getProject(accessToken, projectId);
      setSelectedProject(detail);
      setSelectedMemberId("");
    } catch (err) {
      setError(err.message || "Failed to load project details.");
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
      await loadProjects();
    } catch (err) {
      setError(err.message || "Failed to update project status.");
    }
  }

  async function handleDeleteProject(projectId) {
    setError(null);
    try {
      await deleteProject(accessToken, projectId);
      if (selectedProject?.id === projectId) {
        setSelectedProject(null);
      }
      await loadProjects();
    } catch (err) {
      setError(err.message || "Failed to delete project.");
    }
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
      await loadProjects();
    } catch (err) {
      setError(err.message || "Failed to add team member.");
    }
  }

  async function handleRemoveMember(userId) {
    if (!selectedProject) return;
    setError(null);
    try {
      const updated = await removeProjectMember(
        accessToken,
        selectedProject.id,
        userId
      );
      setSelectedProject(updated);
      await loadProjects();
    } catch (err) {
      setError(err.message || "Failed to remove team member.");
    }
  }

  const canManageSelected =
    selectedProject &&
    (isAdmin ||
      (roles.includes("PROJECT_MANAGER") &&
        selectedProject.project_manager_id === user?.id));

  return (
    <section>
      <div className="page-header">
        <h1>Projects</h1>
        {isAdmin && (
          <button
            type="button"
            className="btn-primary"
            onClick={() => setShowCreateForm((prev) => !prev)}
          >
            {showCreateForm ? "Cancel" : "Create Project"}
          </button>
        )}
      </div>

      {error && <p className="auth-error">{error}</p>}

      {isAdmin && showCreateForm && (
        <form className="info-card form-grid" onSubmit={handleCreateSubmit}>
          <h2>Create Project</h2>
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
            <label htmlFor="project-desc">Description</label>
            <input
              id="project-desc"
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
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
                  {s}
                </option>
              ))}
            </select>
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
          <div className="form-row">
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
          <div className="form-actions">
            <button type="submit" disabled={submitting} className="btn-primary">
              {submitting ? "Creating..." : "Create Project"}
            </button>
          </div>
        </form>
      )}

      <div className="toolbar">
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
              {s}
            </option>
          ))}
        </select>
      </div>

      {loading ? (
        <div className="info-card">Loading projects...</div>
      ) : projectsData.items.length === 0 ? (
        <div className="info-card">No projects found.</div>
      ) : (
        <div className="table-wrapper">
          <table className="data-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Status</th>
                <th>Project Manager</th>
                <th>Members</th>
                <th>Dates</th>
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
                    <td>{proj.name}</td>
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
                              {s}
                            </option>
                          ))}
                        </select>
                      ) : (
                        proj.status
                      )}
                    </td>
                    <td>
                      {proj.project_manager
                        ? proj.project_manager.full_name
                        : "Unassigned"}
                    </td>
                    <td>{proj.member_count}</td>
                    <td>
                      {proj.start_date || "—"} → {proj.end_date || "—"}
                    </td>
                    <td className="auth-actions">
                      <button
                        type="button"
                        className="btn-secondary btn-sm"
                        onClick={() => handleSelectProject(proj.id)}
                      >
                        Details & Team
                      </button>
                      {isAdmin && (
                        <button
                          type="button"
                          className="btn-danger btn-sm"
                          onClick={() => handleDeleteProject(proj.id)}
                        >
                          Delete
                        </button>
                      )}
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

      {selectedProject && (
        <div className="info-card">
          <div className="page-header">
            <h2>{selectedProject.name} — Team & Details</h2>
            <button
              type="button"
              className="btn-secondary btn-sm"
              onClick={() => setSelectedProject(null)}
            >
              Close
            </button>
          </div>
          <p>{selectedProject.description || "No description provided."}</p>
          <p>
            <strong>Status:</strong> {selectedProject.status} |{" "}
            <strong>Manager:</strong>{" "}
            {selectedProject.project_manager?.full_name || "Unassigned"}
          </p>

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
            <p>No team members assigned yet.</p>
          ) : (
            <table className="data-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Email</th>
                  {canManageSelected && <th>Action</th>}
                </tr>
              </thead>
              <tbody>
                {selectedProject.members.map((m) => (
                  <tr key={m.id}>
                    <td>{m.full_name}</td>
                    <td>{m.email}</td>
                    {canManageSelected && (
                      <td>
                        <button
                          type="button"
                          className="btn-danger btn-sm"
                          onClick={() => handleRemoveMember(m.user_id)}
                        >
                          Remove
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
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
