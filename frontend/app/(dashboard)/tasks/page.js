"use client";

import { useCallback, useEffect, useState } from "react";
import ProtectedRoute from "../../../components/ProtectedRoute";
import { useAuth } from "../../../hooks/useAuth";
import { getProject, listProjects } from "../../../services/projectService";
import {
  addTaskComment,
  createTask,
  deleteTask,
  getTask,
  listTasks,
  reviewTask,
  updateTaskStatus,
} from "../../../services/taskService";

const TASK_STATUSES = ["TODO", "IN_PROGRESS", "IN_REVIEW", "DONE", "BLOCKED"];
const TASK_PRIORITIES = ["LOW", "MEDIUM", "HIGH", "CRITICAL"];

function TasksContent() {
  const { accessToken, roles, user } = useAuth();
  const isAdmin = roles.includes("ADMIN");
  const isPM = roles.includes("PROJECT_MANAGER");
  const isDeveloper = roles.includes("DEVELOPER");
  const isPMOrAdmin = isAdmin || isPM;

  const [tasksData, setTasksData] = useState({
    items: [],
    total: 0,
    page: 1,
    page_size: 10,
    total_pages: 1,
  });
  const [projects, setProjects] = useState([]);
  const [projectMembers, setProjectMembers] = useState([]);
  const [selectedTask, setSelectedTask] = useState(null);

  const [search, setSearch] = useState("");
  const [projectFilter, setProjectFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [priorityFilter, setPriorityFilter] = useState("");
  const [sortBy, setSortBy] = useState("created_at_desc");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Create Task form state
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newProjectId, setNewProjectId] = useState("");
  const [newTitle, setNewTitle] = useState("");
  const [newDescription, setNewDescription] = useState("");
  const [newAssigneeId, setNewAssigneeId] = useState("");
  const [newPriority, setNewPriority] = useState("MEDIUM");
  const [newDueDate, setNewDueDate] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Detail interaction state
  const [commentText, setCommentText] = useState("");
  const [progressInput, setProgressInput] = useState(1);
  const [blockerReason, setBlockerReason] = useState("");
  const [reviewComment, setReviewComment] = useState("");

  const loadTasks = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    setError(null);
    try {
      const data = await listTasks(accessToken, {
        search,
        projectId: projectFilter,
        status: statusFilter,
        priority: priorityFilter,
        sortBy,
        page,
        pageSize: 10,
      });
      setTasksData(data);
    } catch (err) {
      setError(err.message || "Failed to load tasks.");
    } finally {
      setLoading(false);
    }
  }, [accessToken, page, priorityFilter, projectFilter, search, sortBy, statusFilter]);

  useEffect(() => {
    loadTasks();
  }, [loadTasks]);

  useEffect(() => {
    if (!accessToken) return;
    listProjects(accessToken, { page: 1, pageSize: 100 })
      .then((res) => setProjects(res.items || []))
      .catch(() => {});
  }, [accessToken]);

  useEffect(() => {
    if (!accessToken || !newProjectId) {
      setProjectMembers([]);
      return;
    }
    getProject(accessToken, newProjectId)
      .then((detail) => setProjectMembers(detail.members || []))
      .catch(() => setProjectMembers([]));
  }, [accessToken, newProjectId]);

  async function handleCreateSubmit(event) {
    event.preventDefault();
    if (!newProjectId || newTitle.trim().length < 2) {
      setError("Please select a project and enter a valid task title.");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await createTask(accessToken, {
        project_id: newProjectId,
        title: newTitle.trim(),
        description: newDescription.trim() || null,
        assigned_to: newAssigneeId || null,
        priority: newPriority,
        status: "TODO",
        progress_percentage: 0,
        due_date: newDueDate || null,
      });
      setNewTitle("");
      setNewDescription("");
      setNewAssigneeId("");
      setNewPriority("MEDIUM");
      setNewDueDate("");
      setShowCreateForm(false);
      setPage(1);
      await loadTasks();
    } catch (err) {
      setError(err.message || "Failed to create task.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSelectTask(taskId) {
    setError(null);
    try {
      const detail = await getTask(accessToken, taskId);
      setSelectedTask(detail);
      setProgressInput(detail.progress_percentage || 1);
      setBlockerReason("");
      setReviewComment("");
    } catch (err) {
      setError(err.message || "Failed to load task details.");
    }
  }

  async function handleTransition(taskId, payload) {
    setError(null);
    try {
      const updated = await updateTaskStatus(accessToken, taskId, payload);
      if (selectedTask?.id === taskId) {
        setSelectedTask(updated);
        setProgressInput(updated.progress_percentage || 1);
      }
      await loadTasks();
    } catch (err) {
      setError(err.message || "Failed to update task.");
    }
  }

  async function handleReview(taskId, action) {
    setError(null);
    try {
      const updated = await reviewTask(accessToken, taskId, action, reviewComment.trim());
      setSelectedTask(updated);
      setReviewComment("");
      await loadTasks();
    } catch (err) {
      setError(err.message || "Failed to submit task review.");
    }
  }

  async function handleDeleteTask(taskId) {
    setError(null);
    try {
      await deleteTask(accessToken, taskId);
      if (selectedTask?.id === taskId) {
        setSelectedTask(null);
      }
      await loadTasks();
    } catch (err) {
      setError(err.message || "Failed to delete task.");
    }
  }

  async function handleCommentSubmit(event) {
    event.preventDefault();
    if (!selectedTask || !commentText.trim()) return;
    setError(null);
    try {
      await addTaskComment(accessToken, selectedTask.id, commentText.trim());
      setCommentText("");
      const updated = await getTask(accessToken, selectedTask.id);
      setSelectedTask(updated);
    } catch (err) {
      setError(err.message || "Failed to post comment.");
    }
  }

  const isAssignedDev =
    selectedTask && isDeveloper && selectedTask.assigned_to === user?.id;

  return (
    <section>
      <div className="page-header">
        <h1>Tasks</h1>
        {isPMOrAdmin && (
          <button
            type="button"
            className="btn-primary"
            onClick={() => setShowCreateForm((prev) => !prev)}
          >
            {showCreateForm ? "Cancel" : "Create Task"}
          </button>
        )}
      </div>

      {error && <p className="auth-error">{error}</p>}

      {isPMOrAdmin && showCreateForm && (
        <form className="info-card form-grid" onSubmit={handleCreateSubmit}>
          <h2>Create Task</h2>
          <div className="form-row">
            <label htmlFor="task-project">Project</label>
            <select
              id="task-project"
              value={newProjectId}
              onChange={(e) => {
                setNewProjectId(e.target.value);
                setNewAssigneeId("");
              }}
              required
            >
              <option value="">Select a project...</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          <div className="form-row">
            <label htmlFor="task-title">Title</label>
            <input
              id="task-title"
              type="text"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              required
              minLength={2}
            />
          </div>
          <div className="form-row">
            <label htmlFor="task-desc">Description</label>
            <input
              id="task-desc"
              type="text"
              value={newDescription}
              onChange={(e) => setNewDescription(e.target.value)}
            />
          </div>
          <div className="form-row">
            <label htmlFor="task-assignee">Assign To (Project Member)</label>
            <select
              id="task-assignee"
              value={newAssigneeId}
              onChange={(e) => setNewAssigneeId(e.target.value)}
            >
              <option value="">Unassigned</option>
              {projectMembers.map((m) => (
                <option key={m.user_id} value={m.user_id}>
                  {m.full_name} ({m.email})
                </option>
              ))}
            </select>
          </div>
          <div className="form-row">
            <label htmlFor="task-priority">Priority</label>
            <select
              id="task-priority"
              value={newPriority}
              onChange={(e) => setNewPriority(e.target.value)}
            >
              {TASK_PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>
          <div className="form-row">
            <label htmlFor="task-due">Due Date</label>
            <input
              id="task-due"
              type="date"
              value={newDueDate}
              onChange={(e) => setNewDueDate(e.target.value)}
            />
          </div>
          <div className="form-actions">
            <button type="submit" disabled={submitting} className="btn-primary">
              {submitting ? "Creating..." : "Create Task"}
            </button>
          </div>
        </form>
      )}

      <div className="toolbar">
        <input
          type="search"
          placeholder="Search tasks by title..."
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
        />
        <select
          aria-label="Filter by project"
          value={projectFilter}
          onChange={(e) => {
            setProjectFilter(e.target.value);
            setPage(1);
          }}
        >
          <option value="">All Projects</option>
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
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
          {TASK_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <select
          aria-label="Filter by priority"
          value={priorityFilter}
          onChange={(e) => {
            setPriorityFilter(e.target.value);
            setPage(1);
          }}
        >
          <option value="">All Priorities</option>
          {TASK_PRIORITIES.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
        <select
          aria-label="Sort tasks"
          value={sortBy}
          onChange={(e) => {
            setSortBy(e.target.value);
            setPage(1);
          }}
        >
          <option value="created_at_desc">Newest First</option>
          <option value="due_date_asc">Due Date (Earliest)</option>
          <option value="due_date_desc">Due Date (Latest)</option>
        </select>
      </div>

      {loading ? (
        <div className="info-card">Loading tasks...</div>
      ) : tasksData.items.length === 0 ? (
        <div className="info-card">No tasks found.</div>
      ) : (
        <div className="table-wrapper">
          <table className="data-table">
            <thead>
              <tr>
                <th>Title</th>
                <th>Project</th>
                <th>Assignee</th>
                <th>Priority</th>
                <th>Status</th>
                <th>Progress</th>
                <th>Due Date</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {tasksData.items.map((t) => (
                <tr key={t.id}>
                  <td>
                    {t.title}{" "}
                    {t.is_overdue && (
                      <span className="badge badge-inactive">OVERDUE</span>
                    )}
                  </td>
                  <td>{t.project_name}</td>
                  <td>{t.assignee ? t.assignee.full_name : "Unassigned"}</td>
                  <td>{t.priority}</td>
                  <td>{t.status}</td>
                  <td>{t.progress_percentage}%</td>
                  <td>{t.due_date || "—"}</td>
                  <td className="auth-actions">
                    <button
                      type="button"
                      className="btn-secondary btn-sm"
                      onClick={() => handleSelectTask(t.id)}
                    >
                      Details
                    </button>
                    {isPMOrAdmin && (
                      <button
                        type="button"
                        className="btn-danger btn-sm"
                        onClick={() => handleDeleteTask(t.id)}
                      >
                        Delete
                      </button>
                    )}
                  </td>
                </tr>
              ))}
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
          Page {tasksData.page} of {tasksData.total_pages} ({tasksData.total} total)
        </span>
        <button
          type="button"
          className="btn-secondary btn-sm"
          disabled={page >= tasksData.total_pages}
          onClick={() => setPage((p) => p + 1)}
        >
          Next
        </button>
      </div>

      {selectedTask && (
        <div className="info-card">
          <div className="page-header">
            <h2>{selectedTask.title}</h2>
            <button
              type="button"
              className="btn-secondary btn-sm"
              onClick={() => setSelectedTask(null)}
            >
              Close
            </button>
          </div>
          <p>{selectedTask.description || "No description provided."}</p>
          <p>
            <strong>Project:</strong> {selectedTask.project_name} |{" "}
            <strong>Status:</strong> {selectedTask.status} |{" "}
            <strong>Progress:</strong> {selectedTask.progress_percentage}% |{" "}
            <strong>Priority:</strong> {selectedTask.priority} |{" "}
            <strong>Due:</strong> {selectedTask.due_date || "—"}
          </p>

          {/* Developer Lifecycle & Progress Controls */}
          {isAssignedDev && selectedTask.status === "TODO" && (
            <div className="toolbar">
              <button
                type="button"
                className="btn-primary btn-sm"
                onClick={() =>
                  handleTransition(selectedTask.id, {
                    status: "IN_PROGRESS",
                    progress_percentage: 1,
                  })
                }
              >
                Start Work (IN_PROGRESS)
              </button>
            </div>
          )}

          {isAssignedDev && selectedTask.status === "IN_PROGRESS" && (
            <div className="toolbar">
              <label htmlFor="detail-progress">Progress (1–99%):</label>
              <input
                id="detail-progress"
                type="number"
                min={1}
                max={99}
                value={progressInput}
                onChange={(e) => setProgressInput(Number(e.target.value))}
              />
              <button
                type="button"
                className="btn-secondary btn-sm"
                onClick={() =>
                  handleTransition(selectedTask.id, {
                    status: "IN_PROGRESS",
                    progress_percentage: progressInput,
                  })
                }
              >
                Save Progress
              </button>
              <button
                type="button"
                className="btn-primary btn-sm"
                onClick={() =>
                  handleTransition(selectedTask.id, {
                    status: "IN_REVIEW",
                    progress_percentage: 100,
                  })
                }
              >
                Submit for Review (100%)
              </button>
            </div>
          )}

          {/* Blocker Controls (TODO / IN_PROGRESS -> BLOCKED, BLOCKED -> IN_PROGRESS) */}
          {(isAssignedDev || isPMOrAdmin) &&
            (selectedTask.status === "TODO" ||
              selectedTask.status === "IN_PROGRESS") && (
              <div className="toolbar">
                <input
                  type="text"
                  placeholder="Blocker reason..."
                  value={blockerReason}
                  onChange={(e) => setBlockerReason(e.target.value)}
                />
                <button
                  type="button"
                  className="btn-danger btn-sm"
                  onClick={() =>
                    handleTransition(selectedTask.id, {
                      status: "BLOCKED",
                      reason: blockerReason,
                    })
                  }
                >
                  Mark Blocked
                </button>
              </div>
            )}

          {(isAssignedDev || isPMOrAdmin) &&
            selectedTask.status === "BLOCKED" && (
              <div className="toolbar">
                <input
                  type="text"
                  placeholder="Resolution note (optional)..."
                  value={blockerReason}
                  onChange={(e) => setBlockerReason(e.target.value)}
                />
                <button
                  type="button"
                  className="btn-primary btn-sm"
                  onClick={() =>
                    handleTransition(selectedTask.id, {
                      status: "IN_PROGRESS",
                      reason: blockerReason || "Blocker resolved",
                    })
                  }
                >
                  Resolve Blocker (Resume IN_PROGRESS)
                </button>
              </div>
            )}

          {/* Project Manager / Admin Review Controls for IN_REVIEW */}
          {isPMOrAdmin && selectedTask.status === "IN_REVIEW" && (
            <div className="toolbar">
              <input
                type="text"
                placeholder="Review comment (required for rejection)..."
                value={reviewComment}
                onChange={(e) => setReviewComment(e.target.value)}
              />
              <button
                type="button"
                className="btn-primary btn-sm"
                onClick={() => handleReview(selectedTask.id, "APPROVE")}
              >
                Approve (Mark DONE)
              </button>
              <button
                type="button"
                className="btn-danger btn-sm"
                onClick={() => handleReview(selectedTask.id, "REJECT")}
              >
                Reject (Return IN_PROGRESS)
              </button>
            </div>
          )}

          <h3>Comments ({selectedTask.comments.length})</h3>
          {selectedTask.comments.length === 0 ? (
            <p>No comments yet.</p>
          ) : (
            <ul className="activity-list">
              {selectedTask.comments.map((c) => (
                <li key={c.id} className="activity-item">
                  <div>
                    <strong>{c.author_name}</strong>: {c.content}
                  </div>
                  <span className="activity-time">
                    {new Date(c.created_at).toLocaleString()}
                  </span>
                </li>
              ))}
            </ul>
          )}

          <form className="toolbar" onSubmit={handleCommentSubmit}>
            <input
              type="text"
              placeholder="Write a comment..."
              value={commentText}
              onChange={(e) => setCommentText(e.target.value)}
              required
            />
            <button type="submit" className="btn-primary btn-sm">
              Post Comment
            </button>
          </form>

          <h3>Activity History ({selectedTask.activities.length})</h3>
          {selectedTask.activities.length === 0 ? (
            <p>No activity recorded.</p>
          ) : (
            <ul className="activity-list">
              {selectedTask.activities.map((a) => (
                <li key={a.id} className="activity-item">
                  <div>
                    <strong>{a.actor_name}</strong> — {a.description}
                  </div>
                  <span className="activity-time">
                    {new Date(a.created_at).toLocaleString()}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}

export default function TasksPage() {
  return (
    <ProtectedRoute allowedRoles={["ADMIN", "PROJECT_MANAGER", "DEVELOPER"]}>
      <TasksContent />
    </ProtectedRoute>
  );
}
