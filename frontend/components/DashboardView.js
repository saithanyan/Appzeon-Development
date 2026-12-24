"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useAuth } from "../hooks/useAuth";
import {
  getDashboardActivities,
  getDashboardSummary,
} from "../services/dashboardService";
import {
  ActivityIcon,
  AlertTriangleIcon,
  CheckCircleIcon,
  CheckSquareIcon,
  ClockIcon,
  FolderIcon,
  TrendingUpIcon,
  UsersIcon,
} from "./ui/Icons";

function MetricCard({ label, value, hint, icon: Icon, tone = "indigo" }) {
  return (
    <article className={`metric-card metric-card-${tone}`}>
      <div className="metric-card-top">
        <span className="metric-label">{label}</span>
        <span className={`metric-icon metric-icon-${tone}`}>
          <Icon size={17} />
        </span>
      </div>
      <div className="metric-value">{value}</div>
      {hint && <div className="metric-hint">{hint}</div>}
    </article>
  );
}

function StatusDonutChart({ items, totalTasks, completionPct }) {
  const radius = 56;
  const circumference = 2 * Math.PI * radius;
  const safeTotal = Math.max(1, totalTasks);

  let cumulativeOffset = 0;
  const segments = items.map((item) => {
    const fraction = totalTasks > 0 ? item.value / safeTotal : 0;
    const dashLength = fraction * circumference;
    const segment = {
      ...item,
      dashArray: `${dashLength} ${circumference - dashLength}`,
      dashOffset: -cumulativeOffset,
      pct: totalTasks > 0 ? Math.round(fraction * 100) : 0,
    };
    cumulativeOffset += dashLength;
    return segment;
  });

  return (
    <div className="panel-card">
      <div className="panel-header">
        <div>
          <h3>Task Status Distribution</h3>
          <p className="panel-subtitle">Live breakdown across workflow stages</p>
        </div>
        <span className="panel-badge">{totalTasks} total</span>
      </div>

      <div className="donut-layout">
        <div className="donut-svg-wrap">
          <svg
            width="148"
            height="148"
            viewBox="0 0 148 148"
            role="img"
            aria-label="Task status distribution donut chart"
          >
            <circle
              cx="74"
              cy="74"
              r={radius}
              fill="none"
              stroke="#E2E8F0"
              strokeWidth="16"
            />
            {totalTasks > 0 &&
              segments.map(
                (seg) =>
                  seg.value > 0 && (
                    <circle
                      key={seg.label}
                      cx="74"
                      cy="74"
                      r={radius}
                      fill="none"
                      stroke={seg.color}
                      strokeWidth="16"
                      strokeDasharray={seg.dashArray}
                      strokeDashoffset={seg.dashOffset}
                      transform="rotate(-90 74 74)"
                      className="donut-segment"
                    />
                  )
              )}
          </svg>
          <div className="donut-center">
            <span className="donut-center-value">{completionPct}%</span>
            <span className="donut-center-label">Done</span>
          </div>
        </div>

        <ul className="donut-legend">
          {segments.map((seg) => (
            <li key={seg.label} className="legend-row">
              <span className="legend-left">
                <span
                  className="legend-dot"
                  style={{ backgroundColor: seg.color }}
                />
                <span>{seg.label}</span>
              </span>
              <span className="legend-right">
                <strong>{seg.value}</strong>
                <span className="legend-pct">{seg.pct}%</span>
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function PriorityColumnChart({ items }) {
  const maxVal = Math.max(1, ...items.map((i) => i.value));

  return (
    <div className="panel-card">
      <div className="panel-header">
        <div>
          <h3>Tasks by Priority</h3>
          <p className="panel-subtitle">Urgency distribution across active work</p>
        </div>
      </div>

      <div className="column-chart">
        {items.map((item) => {
          const heightPct = item.value === 0 ? 4 : Math.max(12, Math.round((item.value / maxVal) * 100));
          return (
            <div key={item.label} className="column-item">
              <span className="column-value">{item.value}</span>
              <div className="column-track">
                <div
                  className="column-bar"
                  style={{
                    height: `${heightPct}%`,
                    backgroundColor: item.value === 0 ? "#E2E8F0" : item.color,
                  }}
                />
              </div>
              <span className="column-label">{item.label}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function getActionTone(action = "") {
  if (action.includes("APPROVED") || action.includes("CREATED") || action.includes("ACTIVATED")) {
    return "success";
  }
  if (action.includes("REJECTED") || action.includes("BLOCKED") || action.includes("DELETED") || action.includes("DEACTIVATED")) {
    return "danger";
  }
  if (action.includes("STATUS") || action.includes("PROGRESS") || action.includes("ROLE")) {
    return "accent";
  }
  return "neutral";
}

function DashboardSkeleton() {
  return (
    <div className="dashboard-stack">
      <div className="kpi-grid-modern">
        {Array.from({ length: 8 }).map((_, idx) => (
          <div key={idx} className="skeleton-card">
            <div className="skeleton-line skeleton-sm" />
            <div className="skeleton-line skeleton-lg" />
            <div className="skeleton-line skeleton-xs" />
          </div>
        ))}
      </div>
      <div className="charts-grid">
        <div className="skeleton-card skeleton-panel" />
        <div className="skeleton-card skeleton-panel" />
      </div>
    </div>
  );
}

export default function DashboardView({ title, subtitle }) {
  const { accessToken, user, roles } = useAuth();
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [activityPage, setActivityPage] = useState(1);
  const [activitiesData, setActivitiesData] = useState({
    items: [],
    total: 0,
    page: 1,
    page_size: 8,
    total_pages: 1,
  });
  const [activitiesLoading, setActivitiesLoading] = useState(true);
  const [activitiesError, setActivitiesError] = useState(null);

  useEffect(() => {
    if (!accessToken) return;
    setLoading(true);
    setError(null);
    getDashboardSummary(accessToken)
      .then(setSummary)
      .catch((err) => setError(err.message || "Failed to load dashboard."))
      .finally(() => setLoading(false));
  }, [accessToken]);

  useEffect(() => {
    if (!accessToken) return;
    setActivitiesLoading(true);
    setActivitiesError(null);
    getDashboardActivities(accessToken, activityPage, 8)
      .then(setActivitiesData)
      .catch((err) =>
        setActivitiesError(err.message || "Failed to load recent activities.")
      )
      .finally(() => setActivitiesLoading(false));
  }, [accessToken, activityPage]);

  const statusItems = summary
    ? [
        { label: "To Do", value: summary.status_breakdown.todo, color: "#64748B" },
        {
          label: "In Progress",
          value: summary.status_breakdown.in_progress,
          color: "#4F46E5",
        },
        {
          label: "In Review",
          value: summary.status_breakdown.in_review,
          color: "#D97706",
        },
        { label: "Done", value: summary.status_breakdown.done, color: "#059669" },
        {
          label: "Blocked",
          value: summary.status_breakdown.blocked,
          color: "#DC2626",
        },
      ]
    : [];

  const priorityItems = summary
    ? [
        { label: "Low", value: summary.priority_breakdown.low, color: "#64748B" },
        {
          label: "Medium",
          value: summary.priority_breakdown.medium,
          color: "#4F46E5",
        },
        { label: "High", value: summary.priority_breakdown.high, color: "#D97706" },
        {
          label: "Critical",
          value: summary.priority_breakdown.critical,
          color: "#DC2626",
        },
      ]
    : [];

  return (
    <section className="dashboard-stack">
      <div className="page-header">
        <div>
          <h1>{title}</h1>
          <p className="page-subtitle">
            {subtitle} · Signed in as <strong>{user?.full_name}</strong>
          </p>
        </div>
        <div className="auth-actions">
          <Link href="/projects" className="btn-secondary btn-sm">
            View Projects
          </Link>
          <Link href="/tasks" className="btn-primary btn-sm">
            Manage Tasks
          </Link>
          {roles.includes("ADMIN") && (
            <Link href="/users" className="btn-secondary btn-sm">
              Manage Users
            </Link>
          )}
        </div>
      </div>

      {error && <p className="auth-error">{error}</p>}

      {loading ? (
        <DashboardSkeleton />
      ) : summary ? (
        <>
          <div className="kpi-grid-modern">
            <MetricCard
              label="Total Projects"
              value={summary.total_projects}
              hint="Visible in workspace"
              icon={FolderIcon}
              tone="indigo"
            />
            <MetricCard
              label="Total Tasks"
              value={summary.total_tasks}
              hint="Tracked work items"
              icon={CheckSquareIcon}
              tone="slate"
            />
            <MetricCard
              label="Pending"
              value={summary.pending_tasks}
              hint="To Do & Blocked"
              icon={ClockIcon}
              tone="slate"
            />
            <MetricCard
              label="In Progress"
              value={summary.in_progress_tasks}
              hint="Active & In Review"
              icon={ActivityIcon}
              tone="indigo"
            />
            <MetricCard
              label="Completed"
              value={summary.completed_tasks}
              hint="Approved as Done"
              icon={CheckCircleIcon}
              tone="emerald"
            />
            <MetricCard
              label="Overdue"
              value={summary.overdue_tasks}
              hint="Past due date"
              icon={AlertTriangleIcon}
              tone={summary.overdue_tasks > 0 ? "danger" : "slate"}
            />
            <MetricCard
              label="Average Progress"
              value={`${summary.average_task_progress}%`}
              hint="Mean task progress"
              icon={TrendingUpIcon}
              tone="amber"
            />
            <MetricCard
              label="Completion Rate"
              value={`${summary.completion_percentage}%`}
              hint="Done / Total tasks"
              icon={CheckCircleIcon}
              tone="emerald"
            />
            {summary.total_users !== null && (
              <MetricCard
                label="Active Users"
                value={`${summary.active_users} / ${summary.total_users}`}
                hint="Enabled platform accounts"
                icon={UsersIcon}
                tone="indigo"
              />
            )}
          </div>

          <div className="charts-grid">
            <StatusDonutChart
              items={statusItems}
              totalTasks={summary.total_tasks}
              completionPct={summary.completion_percentage}
            />
            <PriorityColumnChart items={priorityItems} />
          </div>

          <div className="panel-card">
            <div className="panel-header">
              <div>
                <h3>Recent Activity</h3>
                <p className="panel-subtitle">
                  Latest auditable events across projects and tasks
                </p>
              </div>
              <span className="panel-badge">
                {activitiesData.total} events
              </span>
            </div>

            {activitiesError && <p className="auth-error">{activitiesError}</p>}

            {activitiesLoading ? (
              <div className="empty-state">
                <p>Loading recent activities...</p>
              </div>
            ) : activitiesData.items.length === 0 ? (
              <div className="empty-state">
                <p>No activity recorded yet.</p>
              </div>
            ) : (
              <ol className="timeline-list">
                {activitiesData.items.map((act) => {
                  const tone = getActionTone(act.action);
                  return (
                    <li key={act.id} className="timeline-item">
                      <span
                        className={`timeline-dot timeline-dot-${tone}`}
                        aria-hidden="true"
                      />
                      <div className="timeline-body">
                        <div className="timeline-top">
                          <span className="timeline-actor">{act.actor_name}</span>
                          <span className={`timeline-action timeline-action-${tone}`}>
                            {act.action}
                          </span>
                          <span className="timeline-time">
                            {new Date(act.created_at).toLocaleString()}
                          </span>
                        </div>
                        <p className="timeline-desc">{act.description}</p>
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}

            <div className="pagination">
              <button
                type="button"
                className="btn-secondary btn-sm"
                disabled={activitiesLoading || activityPage <= 1}
                onClick={() => setActivityPage((p) => Math.max(1, p - 1))}
              >
                Previous
              </button>
              <span>
                Page {activitiesData.page} of {activitiesData.total_pages} (
                {activitiesData.total} total)
              </span>
              <button
                type="button"
                className="btn-secondary btn-sm"
                disabled={
                  activitiesLoading || activityPage >= activitiesData.total_pages
                }
                onClick={() => setActivityPage((p) => p + 1)}
              >
                Next
              </button>
            </div>
          </div>
        </>
      ) : null}
    </section>
  );
}
