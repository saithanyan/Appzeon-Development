"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useAuth } from "../hooks/useAuth";
import { getDashboardSummary } from "../services/dashboardService";

function BarChartCard({ title, items }) {
  const maxVal = Math.max(1, ...items.map((i) => i.value));
  return (
    <div className="info-card">
      <h3>{title}</h3>
      <div className="chart-list">
        {items.map((item) => {
          const pct = Math.round((item.value / maxVal) * 100);
          return (
            <div key={item.label} className="chart-row">
              <span className="chart-label">{item.label}</span>
              <div className="chart-track">
                <div
                  className="chart-fill"
                  style={{ width: `${pct}%`, backgroundColor: item.color }}
                />
              </div>
              <span className="chart-value">{item.value}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default function DashboardView({ title, subtitle }) {
  const { accessToken, user, roles } = useAuth();
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!accessToken) return;
    setLoading(true);
    getDashboardSummary(accessToken)
      .then(setSummary)
      .catch((err) => setError(err.message || "Failed to load dashboard."))
      .finally(() => setLoading(false));
  }, [accessToken]);

  const statusItems = summary
    ? [
        { label: "TODO", value: summary.status_breakdown.todo, color: "#64748b" },
        {
          label: "IN_PROGRESS",
          value: summary.status_breakdown.in_progress,
          color: "#2563eb",
        },
        {
          label: "IN_REVIEW",
          value: summary.status_breakdown.in_review,
          color: "#7c3aed",
        },
        { label: "DONE", value: summary.status_breakdown.done, color: "#16a34a" },
        {
          label: "BLOCKED",
          value: summary.status_breakdown.blocked,
          color: "#dc2626",
        },
      ]
    : [];

  const priorityItems = summary
    ? [
        { label: "LOW", value: summary.priority_breakdown.low, color: "#64748b" },
        {
          label: "MEDIUM",
          value: summary.priority_breakdown.medium,
          color: "#0284c7",
        },
        { label: "HIGH", value: summary.priority_breakdown.high, color: "#d97706" },
        {
          label: "CRITICAL",
          value: summary.priority_breakdown.critical,
          color: "#dc2626",
        },
      ]
    : [];

  return (
    <section>
      <div className="page-header">
        <div>
          <h1>{title}</h1>
          <p className="auth-subtitle">
            {subtitle} — {user?.full_name} ({roles.join(", ")})
          </p>
        </div>
        <div className="auth-actions">
          <Link href="/projects" className="btn-secondary btn-sm">
            Projects
          </Link>
          <Link href="/tasks" className="btn-primary btn-sm">
            Tasks
          </Link>
        </div>
      </div>

      {error && <p className="auth-error">{error}</p>}

      {loading ? (
        <div className="info-card">Loading analytics...</div>
      ) : summary ? (
        <>
          <div className="kpi-grid">
            <div className="kpi-card">
              <span className="kpi-label">Total Projects</span>
              <strong className="kpi-value">{summary.total_projects}</strong>
            </div>
            <div className="kpi-card">
              <span className="kpi-label">Total Tasks</span>
              <strong className="kpi-value">{summary.total_tasks}</strong>
            </div>
            <div className="kpi-card">
              <span className="kpi-label">Pending</span>
              <strong className="kpi-value">{summary.pending_tasks}</strong>
            </div>
            <div className="kpi-card">
              <span className="kpi-label">In Progress</span>
              <strong className="kpi-value">{summary.in_progress_tasks}</strong>
            </div>
            <div className="kpi-card">
              <span className="kpi-label">Completed</span>
              <strong className="kpi-value">{summary.completed_tasks}</strong>
            </div>
            <div className="kpi-card">
              <span className="kpi-label">Overdue</span>
              <strong className="kpi-value text-danger">{summary.overdue_tasks}</strong>
            </div>
            <div className="kpi-card">
              <span className="kpi-label">Average Task Progress</span>
              <strong className="kpi-value">{summary.average_task_progress}%</strong>
            </div>
            <div className="kpi-card">
              <span className="kpi-label">Task Completion Rate</span>
              <strong className="kpi-value">{summary.completion_percentage}%</strong>
            </div>
            {summary.total_users !== null && (
              <div className="kpi-card">
                <span className="kpi-label">Active / Total Users</span>
                <strong className="kpi-value">
                  {summary.active_users} / {summary.total_users}
                </strong>
              </div>
            )}
          </div>

          <div className="charts-grid">
            <BarChartCard title="Tasks by Status" items={statusItems} />
            <BarChartCard title="Tasks by Priority" items={priorityItems} />
          </div>

          <div className="info-card">
            <h3>Recent Activity</h3>
            {summary.recent_activities.length === 0 ? (
              <p>No activity recorded yet.</p>
            ) : (
              <ul className="activity-list">
                {summary.recent_activities.map((act) => (
                  <li key={act.id} className="activity-item">
                    <div>
                      <strong>{act.actor_name}</strong> — {act.description}
                    </div>
                    <span className="activity-time">
                      {new Date(act.created_at).toLocaleString()}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      ) : null}
    </section>
  );
}
