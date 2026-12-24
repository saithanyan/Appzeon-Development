"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import ProtectedRoute from "../../../components/ProtectedRoute";
import ConfirmModal from "../../../components/ui/ConfirmModal";
import { PlusIcon } from "../../../components/ui/Icons";
import StatusBadge from "../../../components/ui/StatusBadge";
import { useToast } from "../../../components/ui/ToastProvider";
import { useAuth } from "../../../hooks/useAuth";
import { getProject, listProjects } from "../../../services/projectService";
import {
  addTaskComment,
  createTask,
  deleteTask,
  getTask,
  listTasks,
  reviewTask,
  updateTask,
  updateTaskStatus,
} from "../../../services/taskService";

const TASK_STATUSES = ["TODO", "IN_PROGRESS", "IN_REVIEW", "DONE", "BLOCKED"];
const TASK_PRIORITIES = ["LOW", "MEDIUM", "HIGH", "CRITICAL"];
const KANBAN_COLUMNS = [
  { key: "TODO", label: "To Do", tone: "#64748B" },
  { key: "IN_PROGRESS", label: "In Progress", tone: "#4F46E5" },
  { key: "IN_REVIEW", label: "In Review", tone: "#D97706" },
  { key: "BLOCKED", label: "Blocked", tone: "#DC2626" },
  { key: "DONE", label: "Done", tone: "#059669" },
];

function getInitials(name = "") {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function TasksContent() {
  const { accessToken, roles, user } = useAuth();
  const toast = useToast();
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
  const [viewMode, setViewMode] = useState("board");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const detailRef = useRef(null);
  const [draggingTask, setDraggingTask] = useState(null);
  const [dragOverCol, setDragOverCol] = useState(null);
  const [promptModal, setPromptModal] = useState({
    open: false,
    mode: null,
    task: null,
    input: "",
    busy: false,
  });

  // Create Task form state
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newProjectId, setNewProjectId] = useState("");
  const [newTitle, setNewTitle] = useState("");
  const [newDescription, setNewDescription] = useState("");
  const [newAssigneeId, setNewAssigneeId] = useState("");
  const [newPriority, setNewPriority] = useState("MEDIUM");
  const [newDueDate, setNewDueDate] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Edit Task Metadata state
  const [editingTaskId, setEditingTaskId] = useState(null);
  const [editTitle, setEditTitle] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editPriority, setEditPriority] = useState("MEDIUM");
  const [editDueDate, setEditDueDate] = useState("");
  const [editAssigneeId, setEditAssigneeId] = useState("");
  const [editMembers, setEditMembers] = useState([]);
  const [editSubmitting, setEditSubmitting] = useState(false);

  // Detail interaction state
  const [commentText, setCommentText] = useState("");
  const [progressInput, setProgressInput] = useState("");
  const [blockerReason, setBlockerReason] = useState("");
  const [reviewComment, setReviewComment] = useState("");

  // Confirmation modal state
  const [confirmState, setConfirmState] = useState({ open: false, busy: false });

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
        page: viewMode === "board" ? 1 : page,
        pageSize: viewMode === "board" ? 100 : 10,
      });
      setTasksData(data);
    } catch (err) {
      setError(err.message || "Failed to load tasks.");
    } finally {
      setLoading(false);
    }
  }, [accessToken, page, priorityFilter, projectFilter, search, sortBy, statusFilter, viewMode]);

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
    if (submitting) return;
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
      toast.success(`Task "${newTitle.trim()}" created.`);
      setNewTitle("");
      setNewDescription("");
      setNewAssigneeId("");
      setNewPriority("MEDIUM");
      setNewDueDate("");
      setShowCreateForm(false);
      setPage(1);
      await loadTasks();
    } catch (err) {
      const msg = err.message || "Failed to create task.";
      setError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  }

  function startEditTask(task) {
    setError(null);
    setShowCreateForm(false);
    setEditingTaskId(task.id);
    setEditTitle(task.title || "");
    setEditDescription(task.description || "");
    setEditPriority(task.priority || "MEDIUM");
    setEditDueDate(task.due_date || "");
    setEditAssigneeId(task.assigned_to || "");
    setEditMembers([]);
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }

    getProject(accessToken, task.project_id)
      .then((detail) => setEditMembers(detail.members || []))
      .catch(() => setEditMembers([]));
  }

  function cancelEditTask() {
    setEditingTaskId(null);
    setEditTitle("");
    setEditDescription("");
    setEditPriority("MEDIUM");
    setEditDueDate("");
    setEditAssigneeId("");
    setEditMembers([]);
  }

  async function handleEditSubmit(event) {
    event.preventDefault();
    if (!editingTaskId || editSubmitting) return;
    if (editTitle.trim().length < 2) {
      setError("Task title must be at least 2 characters.");
      return;
    }

    setEditSubmitting(true);
    setError(null);
    try {
      const updated = await updateTask(accessToken, editingTaskId, {
        title: editTitle.trim(),
        description: editDescription.trim() || null,
        priority: editPriority,
        due_date: editDueDate || null,
        assigned_to: editAssigneeId || null,
      });
      if (selectedTask?.id === editingTaskId) {
        setSelectedTask(updated);
      }
      toast.success(`Task "${updated.title}" updated.`);
      cancelEditTask();
      await loadTasks();
    } catch (err) {
      const msg = err.message || "Failed to update task.";
      setError(msg);
      toast.error(msg);
    } finally {
      setEditSubmitting(false);
    }
  }

  async function handleSelectTask(taskId) {
    setError(null);
    try {
      const detail = await getTask(accessToken, taskId);
      setSelectedTask(detail);
      setProgressInput(
        detail.progress_percentage ? String(detail.progress_percentage) : ""
      );
      setBlockerReason("");
      setReviewComment("");
      setTimeout(() => {
        detailRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }, 60);
    } catch (err) {
      toast.error(err.message || "Failed to load task details.");
    }
  }

  async function handleBoardDrop(targetStatus) {
    setDragOverCol(null);
    const task = draggingTask;
    setDraggingTask(null);
    if (!task || task.status === targetStatus) return;

    const isDevOwner = isDeveloper && task.assigned_to === user?.id;

    if (task.status === "DONE") {
      toast.error("Completed tasks cannot be moved out of Done.");
      return;
    }

    if (task.status === "TODO" && targetStatus === "IN_PROGRESS") {
      if (!isDevOwner) {
        toast.error("Only the assigned developer can start work on a task.");
        return;
      }
      await handleTransition(task.id, {
        status: "IN_PROGRESS",
        progress_percentage: 1,
      });
      return;
    }

    if (task.status === "IN_PROGRESS" && targetStatus === "IN_REVIEW") {
      if (!isDevOwner) {
        toast.error("Only the assigned developer can submit a task for review.");
        return;
      }
      await handleTransition(task.id, {
        status: "IN_REVIEW",
        progress_percentage: 100,
      });
      return;
    }

    if (task.status === "IN_REVIEW" && targetStatus === "DONE") {
      if (!isPMOrAdmin) {
        toast.error("Only a Project Manager or Admin can approve tasks to Done.");
        return;
      }
      try {
        const updated = await reviewTask(accessToken, task.id, "APPROVE", "");
        if (selectedTask?.id === task.id) setSelectedTask(updated);
        toast.success(`Approved '${task.title}' and marked Done.`);
        await loadTasks();
      } catch (err) {
        toast.error(err.message || "Failed to approve task.");
      }
      return;
    }

    if (task.status === "IN_REVIEW" && targetStatus === "IN_PROGRESS") {
      if (!isPMOrAdmin) {
        toast.error("Only a Project Manager or Admin can reject a review submission.");
        return;
      }
      setPromptModal({
        open: true,
        mode: "REJECT",
        task,
        input: "",
        busy: false,
      });
      return;
    }

    if (
      (task.status === "TODO" || task.status === "IN_PROGRESS") &&
      targetStatus === "BLOCKED"
    ) {
      if (!isPMOrAdmin) {
        toast.error("Only a Project Manager or Admin can mark tasks as Blocked.");
        return;
      }
      setPromptModal({
        open: true,
        mode: "BLOCK",
        task,
        input: "",
        busy: false,
      });
      return;
    }

    if (
      task.status === "BLOCKED" &&
      (targetStatus === "IN_PROGRESS" || targetStatus === "TODO")
    ) {
      if (!isPMOrAdmin) {
        toast.error("Only a Project Manager or Admin can resolve task blockers.");
        return;
      }
      await handleTransition(task.id, {
        status: targetStatus,
        reason: "Blocker resolved",
      });
      return;
    }

    toast.error(
      `Invalid transition from ${task.status.replace(/_/g, " ")} to ${targetStatus.replace(/_/g, " ")}.`
    );
  }

  async function handlePromptSubmit(event) {
    event.preventDefault();
    if (promptModal.busy || !promptModal.task) return;
    const text = promptModal.input.trim();
    if (!text) {
      toast.error(
        promptModal.mode === "REJECT"
          ? "A review comment is required when rejecting."
          : "A blocker reason is required."
      );
      return;
    }
    setPromptModal((prev) => ({ ...prev, busy: true }));
    try {
      if (promptModal.mode === "REJECT") {
        const updated = await reviewTask(
          accessToken,
          promptModal.task.id,
          "REJECT",
          text
        );
        if (selectedTask?.id === promptModal.task.id) setSelectedTask(updated);
        toast.success("Task rejected and returned to In Progress.");
      } else {
        const updated = await updateTaskStatus(accessToken, promptModal.task.id, {
          status: "BLOCKED",
          reason: text,
        });
        if (selectedTask?.id === promptModal.task.id) setSelectedTask(updated);
        toast.success("Task marked as Blocked.");
      }
      setPromptModal({ open: false, mode: null, task: null, input: "", busy: false });
      await loadTasks();
    } catch (err) {
      toast.error(err.message || "Failed to update task.");
      setPromptModal((prev) => ({ ...prev, busy: false }));
    }
  }

  async function handleTransition(taskId, payload) {
    setError(null);
    try {
      const updated = await updateTaskStatus(accessToken, taskId, payload);
      if (selectedTask?.id === taskId) {
        setSelectedTask(updated);
        setProgressInput(
          updated.progress_percentage ? String(updated.progress_percentage) : ""
        );
      }
      toast.success(`Task updated (${updated.status.replace(/_/g, " ")} · ${updated.progress_percentage}%).`);
      await loadTasks();
    } catch (err) {
      const msg = err.message || "Failed to update task.";
      setError(msg);
      toast.error(msg);
    }
  }

  async function handleReview(taskId, action) {
    setError(null);
    try {
      const updated = await reviewTask(accessToken, taskId, action, reviewComment.trim());
      setSelectedTask(updated);
      setReviewComment("");
      toast.success(
        action === "APPROVE"
          ? "Task approved and marked Done."
          : "Task rejected and returned to In Progress."
      );
      await loadTasks();
    } catch (err) {
      const msg = err.message || "Failed to submit task review.";
      setError(msg);
      toast.error(msg);
    }
  }

  function requestDeleteTask(task) {
    setConfirmState({
      open: true,
      busy: false,
      title: "Delete Task",
      message: `Are you sure you want to delete "${task.title}"?`,
      confirmLabel: "Delete Task",
      onConfirm: async () => {
        setConfirmState((s) => ({ ...s, busy: true }));
        try {
          await deleteTask(accessToken, task.id);
          if (selectedTask?.id === task.id) setSelectedTask(null);
          if (editingTaskId === task.id) cancelEditTask();
          toast.success(`Task "${task.title}" deleted.`);
          setConfirmState({ open: false, busy: false });
          await loadTasks();
        } catch (err) {
          toast.error(err.message || "Failed to delete task.");
          setConfirmState({ open: false, busy: false });
        }
      },
    });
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
      toast.success("Comment posted.");
    } catch (err) {
      toast.error(err.message || "Failed to post comment.");
    }
  }

  const isAssignedDev =
    selectedTask && isDeveloper && selectedTask.assigned_to === user?.id;

  return (
    <section className="dashboard-stack">
      <div className="page-header">
        <div>
          <h1>Tasks</h1>
          <p className="page-subtitle">
            Track work progress, review submissions, and collaborate on deliverables
          </p>
        </div>
        {isPMOrAdmin && (
          <button
            type="button"
            className="btn-primary"
            onClick={() => {
              cancelEditTask();
              setShowCreateForm((prev) => !prev);
            }}
          >
            <PlusIcon size={16} />
            <span style={{ marginLeft: "0.375rem" }}>
              {showCreateForm ? "Close Form" : "Create Task"}
            </span>
          </button>
        )}
      </div>

      {error && <p className="auth-error">{error}</p>}

      {isPMOrAdmin && showCreateForm && (
        <form className="panel-card" onSubmit={handleCreateSubmit}>
          <div className="panel-header">
            <div>
              <h2>Create Task</h2>
              <p className="panel-subtitle">Assign a new deliverable to a project member</p>
            </div>
          </div>
          <div className="form-grid-2">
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
            <div className="form-row form-span-2">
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
            <div className="form-row form-span-2">
              <label htmlFor="task-desc">Description</label>
              <input
                id="task-desc"
                type="text"
                value={newDescription}
                onChange={(e) => setNewDescription(e.target.value)}
              />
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
              {submitting ? "Creating..." : "Create Task"}
            </button>
          </div>
        </form>
      )}

      {isPMOrAdmin && editingTaskId && (
        <form className="panel-card" onSubmit={handleEditSubmit}>
          <div className="panel-header">
            <div>
              <h2>Edit Task Metadata</h2>
              <p className="panel-subtitle">Update task details, priority, deadline, or assignee</p>
            </div>
          </div>
          <div className="form-grid-2">
            <div className="form-row form-span-2">
              <label htmlFor="edit-task-title">Title</label>
              <input
                id="edit-task-title"
                type="text"
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                required
                minLength={2}
              />
            </div>
            <div className="form-row form-span-2">
              <label htmlFor="edit-task-desc">Description</label>
              <input
                id="edit-task-desc"
                type="text"
                value={editDescription}
                onChange={(e) => setEditDescription(e.target.value)}
              />
            </div>
            <div className="form-row">
              <label htmlFor="edit-task-priority">Priority</label>
              <select
                id="edit-task-priority"
                value={editPriority}
                onChange={(e) => setEditPriority(e.target.value)}
              >
                {TASK_PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
            <div className="form-row">
              <label htmlFor="edit-task-due">Due Date</label>
              <input
                id="edit-task-due"
                type="date"
                value={editDueDate}
                onChange={(e) => setEditDueDate(e.target.value)}
              />
            </div>
            <div className="form-row form-span-2">
              <label htmlFor="edit-task-assignee">Assign To (Project Member)</label>
              <select
                id="edit-task-assignee"
                value={editAssigneeId}
                onChange={(e) => setEditAssigneeId(e.target.value)}
              >
                <option value="">Unassigned</option>
                {editMembers.map((m) => (
                  <option key={m.user_id} value={m.user_id}>
                    {m.full_name} ({m.email})
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="form-actions" style={{ marginTop: "1rem" }}>
            <button
              type="button"
              className="btn-secondary"
              disabled={editSubmitting}
              onClick={cancelEditTask}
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
                {s.replace(/_/g, " ")}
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
          <div className="view-toggle" role="group" aria-label="Task view mode">
            <button
              type="button"
              className={`view-toggle-btn ${viewMode === "board" ? "active" : ""}`}
              onClick={() => setViewMode("board")}
            >
              Board
            </button>
            <button
              type="button"
              className={`view-toggle-btn ${viewMode === "list" ? "active" : ""}`}
              onClick={() => setViewMode("list")}
            >
              List
            </button>
          </div>
        </div>

        {loading ? (
          <div className="skeleton-card" style={{ border: "none", padding: "1rem 0" }}>
            <div className="skeleton-line skeleton-lg" />
            <div className="skeleton-line skeleton-sm" />
            <div className="skeleton-line skeleton-xs" />
          </div>
        ) : viewMode === "board" ? (
          <div className="kanban-board">
            {KANBAN_COLUMNS.map((col) => {
              const colTasks = tasksData.items.filter((t) => t.status === col.key);
              return (
                <div
                  key={col.key}
                  className={`kanban-column ${dragOverCol === col.key ? "kanban-column-over" : ""}`}
                  onDragOver={(e) => {
                    e.preventDefault();
                    if (dragOverCol !== col.key) setDragOverCol(col.key);
                  }}
                  onDragLeave={() => {
                    if (dragOverCol === col.key) setDragOverCol(null);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    handleBoardDrop(col.key);
                  }}
                >
                  <div className="kanban-col-header">
                    <span className="kanban-col-title">
                      <span
                        className="legend-dot"
                        style={{ backgroundColor: col.tone }}
                      />
                      <span>{col.label}</span>
                    </span>
                    <span className="panel-badge">{colTasks.length}</span>
                  </div>

                  <div className="kanban-col-body">
                    {colTasks.length === 0 ? (
                      <div className="kanban-empty">No tasks</div>
                    ) : (
                      colTasks.map((t) => {
                        const canDrag =
                          t.status !== "DONE" &&
                          (isPMOrAdmin ||
                            (isDeveloper && t.assigned_to === user?.id));
                        return (
                          <article
                            key={t.id}
                            draggable={canDrag}
                            onDragStart={() => setDraggingTask(t)}
                            onDragEnd={() => {
                              setDraggingTask(null);
                              setDragOverCol(null);
                            }}
                            onClick={() => handleSelectTask(t.id)}
                            className={`kanban-card ${
                              selectedTask?.id === t.id ? "kanban-card-selected" : ""
                            } ${canDrag ? "kanban-card-draggable" : ""}`}
                          >
                            <div className="kanban-card-top">
                              <StatusBadge value={t.priority} />
                              {t.is_overdue && (
                                <StatusBadge value="OVERDUE" label="Overdue" />
                              )}
                            </div>

                            <h4 className="kanban-card-title">{t.title}</h4>
                            <p className="kanban-card-project">{t.project_name}</p>

                            <div className="progress-cell" style={{ minWidth: 0 }}>
                              <div className="progress-track">
                                <div
                                  className="progress-fill"
                                  style={{ width: `${t.progress_percentage}%` }}
                                />
                              </div>
                              <span className="progress-label">
                                {t.progress_percentage}%
                              </span>
                            </div>

                            <div className="kanban-card-footer">
                              <span className="user-cell" style={{ gap: "0.4rem" }}>
                                <span
                                  className="mini-avatar"
                                  style={{
                                    width: "24px",
                                    height: "24px",
                                    fontSize: "0.68rem",
                                  }}
                                >
                                  {t.assignee ? getInitials(t.assignee.full_name) : "?"}
                                </span>
                                <span
                                  style={{
                                    fontSize: "0.78rem",
                                    color: "var(--color-text-muted)",
                                  }}
                                >
                                  {t.assignee ? t.assignee.full_name : "Unassigned"}
                                </span>
                              </span>
                              <span className="kanban-card-date">
                                {t.due_date || "No due date"}
                              </span>
                            </div>

                            {isPMOrAdmin && (
                              <div
                                className="kanban-card-actions"
                                onMouseDown={(e) => e.stopPropagation()}
                                onClick={(e) => e.stopPropagation()}
                              >
                                <button
                                  type="button"
                                  className="btn-secondary btn-sm"
                                  onClick={() => startEditTask(t)}
                                >
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  className="btn-danger btn-sm"
                                  onClick={() => requestDeleteTask(t)}
                                >
                                  Delete
                                </button>
                              </div>
                            )}
                          </article>
                        );
                      })
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ) : tasksData.items.length === 0 ? (
          <div className="empty-state">
            <p>No tasks match your current filters.</p>
          </div>
        ) : (
          <div className="table-wrapper" style={{ boxShadow: "none" }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Task</th>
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
                      <div style={{ fontWeight: 600, color: "var(--color-primary)" }}>
                        {t.title}
                      </div>
                      {t.is_overdue && (
                        <div style={{ marginTop: "0.25rem" }}>
                          <StatusBadge value="OVERDUE" label="OVERDUE" />
                        </div>
                      )}
                    </td>
                    <td>{t.project_name}</td>
                    <td>
                      {t.assignee ? (
                        <span className="user-cell">
                          <span className="mini-avatar" aria-hidden="true">
                            {getInitials(t.assignee.full_name)}
                          </span>
                          <span>{t.assignee.full_name}</span>
                        </span>
                      ) : (
                        <span style={{ color: "var(--color-text-subtle)" }}>Unassigned</span>
                      )}
                    </td>
                    <td>
                      <StatusBadge value={t.priority} />
                    </td>
                    <td>
                      <StatusBadge value={t.status} />
                    </td>
                    <td>
                      <div className="progress-cell">
                        <div className="progress-track">
                          <div
                            className={`progress-fill ${t.progress_percentage === 100 ? "progress-fill-done" : ""}`}
                            style={{ width: `${t.progress_percentage}%` }}
                          />
                        </div>
                        <span className="progress-text">{t.progress_percentage}%</span>
                      </div>
                    </td>
                    <td style={{ whiteSpace: "nowrap", fontSize: "0.8125rem", color: "var(--color-text-muted)" }}>
                      {t.due_date || "—"}
                    </td>
                    <td>
                      <div className="table-actions">
                        <button
                          type="button"
                          className="btn-secondary btn-sm"
                          onClick={() => handleSelectTask(t.id)}
                        >
                          Details
                        </button>
                        {isPMOrAdmin && (
                          <>
                            <button
                              type="button"
                              className="btn-secondary btn-sm"
                              onClick={() => startEditTask(t)}
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              className="btn-danger btn-sm"
                              onClick={() => requestDeleteTask(t)}
                            >
                              Delete
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {viewMode === "list" && (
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
        )}
      </div>

      {selectedTask && (
        <div className="panel-card" ref={detailRef}>
          <div className="panel-header">
            <div>
              <h2>{selectedTask.title}</h2>
              <p className="panel-subtitle">
                {selectedTask.description || "No description provided."}
              </p>
            </div>
            <button
              type="button"
              className="btn-secondary btn-sm"
              onClick={() => setSelectedTask(null)}
            >
              Close
            </button>
          </div>

          <div className="detail-grid">
            <div className="detail-kv">
              <span className="detail-k">Project</span>
              <span className="detail-v">{selectedTask.project_name}</span>
            </div>
            <div className="detail-kv">
              <span className="detail-k">Status</span>
              <span className="detail-v">
                <StatusBadge value={selectedTask.status} />
              </span>
            </div>
            <div className="detail-kv">
              <span className="detail-k">Priority</span>
              <span className="detail-v">
                <StatusBadge value={selectedTask.priority} />
              </span>
            </div>
            <div className="detail-kv">
              <span className="detail-k">Progress</span>
              <span className="detail-v">
                <div className="progress-cell">
                  <div className="progress-track">
                    <div
                      className={`progress-fill ${selectedTask.progress_percentage === 100 ? "progress-fill-done" : ""}`}
                      style={{ width: `${selectedTask.progress_percentage}%` }}
                    />
                  </div>
                  <span className="progress-text">{selectedTask.progress_percentage}%</span>
                </div>
              </span>
            </div>
            <div className="detail-kv">
              <span className="detail-k">Due Date</span>
              <span className="detail-v">{selectedTask.due_date || "—"}</span>
            </div>
          </div>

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
              <label htmlFor="detail-progress" style={{ fontWeight: 600, fontSize: "0.875rem" }}>
                Progress (1–99%):
              </label>
              <input
                id="detail-progress"
                type="number"
                min={1}
                max={99}
                placeholder="1–99"
                value={progressInput}
                onChange={(e) => {
                  const raw = e.target.value;
                  setProgressInput(
                    raw === "" ? "" : raw.replace(/^0+(?=\d)/, "")
                  );
                }}
                style={{ maxWidth: "6rem", flex: "0 0 auto" }}
              />
              <button
                type="button"
                className="btn-secondary btn-sm"
                onClick={() => {
                  const parsed = Number(progressInput);
                  if (
                    progressInput === "" ||
                    !Number.isInteger(parsed) ||
                    parsed < 1 ||
                    parsed > 99
                  ) {
                    toast.error("Enter a progress percentage between 1 and 99.");
                    return;
                  }
                  handleTransition(selectedTask.id, {
                    status: "IN_PROGRESS",
                    progress_percentage: parsed,
                  });
                }}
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

          {isPMOrAdmin &&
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

          {isPMOrAdmin &&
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

          <h3 style={{ marginTop: "1rem" }}>
            Comments ({selectedTask.comments.length})
          </h3>
          {selectedTask.comments.length === 0 ? (
            <p style={{ color: "var(--color-text-subtle)", fontSize: "0.875rem", marginTop: "0.5rem" }}>
              No comments yet.
            </p>
          ) : (
            <ul className="activity-list">
              {selectedTask.comments.map((c) => (
                <li key={c.id} className="activity-item">
                  <div className="user-cell">
                    <span className="mini-avatar" aria-hidden="true">
                      {getInitials(c.author_name)}
                    </span>
                    <div>
                      <strong>{c.author_name}</strong>: {c.content}
                    </div>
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

          <h3 style={{ marginTop: "1rem" }}>
            Activity History ({selectedTask.activities.length})
          </h3>
          {selectedTask.activities.length === 0 ? (
            <p style={{ color: "var(--color-text-subtle)", fontSize: "0.875rem", marginTop: "0.5rem" }}>
              No activity recorded.
            </p>
          ) : (
            <ol className="timeline-list" style={{ marginTop: "0.75rem" }}>
              {selectedTask.activities.map((a) => (
                <li key={a.id} className="timeline-item">
                  <span className="timeline-dot timeline-dot-accent" aria-hidden="true" />
                  <div className="timeline-body">
                    <div className="timeline-top">
                      <span className="timeline-left">
                        <span className="timeline-actor">{a.actor_name}</span>
                        <span className="timeline-action timeline-action-accent">
                          {a.action.replace(/_/g, " ")}
                        </span>
                      </span>
                      <span className="timeline-time">
                        {new Date(a.created_at).toLocaleString(undefined, {
                          month: "short",
                          day: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </span>
                    </div>
                    <p className="timeline-desc">{a.description}</p>
                  </div>
                </li>
              ))}
            </ol>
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

      {promptModal.open && (
        <div className="modal-backdrop" role="presentation">
          <div
            className="modal-card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="kanban-prompt-title"
          >
            <h3 id="kanban-prompt-title">
              {promptModal.mode === "REJECT"
                ? "Reject Task Submission"
                : "Mark Task as Blocked"}
            </h3>
            <p className="modal-message">
              {promptModal.mode === "REJECT"
                ? `Provide a review comment for returning '${promptModal.task?.title}' to In Progress:`
                : `Provide a blocker reason for '${promptModal.task?.title}':`}
            </p>
            <form onSubmit={handlePromptSubmit}>
              <input
                type="text"
                autoFocus
                placeholder={
                  promptModal.mode === "REJECT"
                    ? "Review comment..."
                    : "Blocker reason..."
                }
                value={promptModal.input}
                onChange={(e) =>
                  setPromptModal((prev) => ({ ...prev, input: e.target.value }))
                }
                style={{ width: "100%", marginBottom: "1rem" }}
              />
              <div className="modal-actions">
                <button
                  type="button"
                  className="btn-secondary"
                  disabled={promptModal.busy}
                  onClick={() =>
                    setPromptModal({
                      open: false,
                      mode: null,
                      task: null,
                      input: "",
                      busy: false,
                    })
                  }
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn-danger"
                  disabled={promptModal.busy}
                >
                  {promptModal.busy
                    ? "Submitting..."
                    : promptModal.mode === "REJECT"
                      ? "Reject Task"
                      : "Mark Blocked"}
                </button>
              </div>
            </form>
          </div>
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
