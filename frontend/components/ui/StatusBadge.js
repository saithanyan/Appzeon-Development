"use client";

const TONE_MAP = {
  // Project & Task statuses
  PLANNED: "slate",
  TODO: "slate",
  ACTIVE: "emerald",
  IN_PROGRESS: "indigo",
  ON_HOLD: "amber",
  IN_REVIEW: "amber",
  COMPLETED: "emerald",
  DONE: "emerald",
  ARCHIVED: "slate",
  BLOCKED: "danger",
  OVERDUE: "danger",
  // Priorities
  LOW: "slate",
  MEDIUM: "indigo",
  HIGH: "amber",
  CRITICAL: "danger",
  // Roles & Account states
  ADMIN: "indigo",
  PROJECT_MANAGER: "amber",
  DEVELOPER: "emerald",
  ACTIVE_USER: "emerald",
  INACTIVE_USER: "danger",
};

export default function StatusBadge({ value, label }) {
  const tone = TONE_MAP[value] || "slate";
  const display = label || String(value || "").replace(/_/g, " ");
  return (
    <span className={`pill-badge pill-badge-${tone}`}>
      <span className="pill-dot" aria-hidden="true" />
      {display}
    </span>
  );
}
