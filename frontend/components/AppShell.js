"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useMemo, useState } from "react";
import { getDashboardPathForRoles } from "../lib/keycloak";
import {
  CheckSquareIcon,
  FolderIcon,
  LayoutDashboardIcon,
  LogOutIcon,
  UserIcon,
  UsersIcon,
} from "./ui/Icons";

const ROUTE_TITLES = {
  "/admin": "Admin Dashboard",
  "/project-manager": "Project Manager Dashboard",
  "/developer": "Developer Dashboard",
  "/projects": "Projects",
  "/tasks": "Tasks",
  "/users": "User Management",
  "/profile": "Profile",
};

function getPrimaryRoleLabel(roles = []) {
  if (roles.includes("ADMIN")) return "ADMIN";
  if (roles.includes("PROJECT_MANAGER")) return "PROJECT_MANAGER";
  if (roles.includes("DEVELOPER")) return "DEVELOPER";
  return "USER";
}

function getInitials(name = "") {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "U";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export default function AppShell({ user, roles, onLogout, children }) {
  const pathname = usePathname();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const dashboardHome = getDashboardPathForRoles(roles);
  const primaryRole = getPrimaryRoleLabel(roles);
  const initials = getInitials(user?.full_name || user?.email || "");

  const navItems = useMemo(() => {
    const items = [
      { href: dashboardHome, label: "Dashboard", icon: LayoutDashboardIcon },
      { href: "/projects", label: "Projects", icon: FolderIcon },
      { href: "/tasks", label: "Tasks", icon: CheckSquareIcon },
    ];
    if (roles.includes("ADMIN")) {
      items.push({ href: "/users", label: "User Management", icon: UsersIcon });
    }
    items.push({ href: "/profile", label: "Profile", icon: UserIcon });
    return items;
  }, [dashboardHome, roles]);

  const currentTitle = ROUTE_TITLES[pathname] || "Workspace";

  return (
    <div className="app-shell">
      {sidebarOpen && (
        <div
          className="sidebar-backdrop"
          aria-hidden="true"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <aside
        className={`app-sidebar ${sidebarOpen ? "app-sidebar-open" : ""}`}
        aria-label="Primary Navigation"
      >
        <div className="sidebar-header">
          <Link
            href={dashboardHome}
            className="sidebar-brand"
            onClick={() => setSidebarOpen(false)}
          >
            <span className="brand-mark">A</span>
            <span>APPZEON</span>
          </Link>
        </div>

        <nav className="sidebar-nav">
          {navItems.map((item) => {
            const isActive = pathname === item.href;
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={isActive ? "page" : undefined}
                className={`sidebar-link ${isActive ? "sidebar-link-active" : ""}`}
                onClick={() => setSidebarOpen(false)}
              >
                <Icon size={17} />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          <div className="sidebar-user">
            <div className="user-avatar" aria-hidden="true">
              {initials}
            </div>
            <div className="user-meta">
              <div className="user-name">{user?.full_name || "User"}</div>
              <div className="user-role">{primaryRole.replace(/_/g, " ")}</div>
            </div>
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="btn-secondary btn-sm sidebar-logout"
          >
            <LogOutIcon size={15} />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      <div className="app-main-wrapper">
        <header className="app-topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="mobile-menu-btn"
              aria-label="Toggle navigation menu"
              aria-expanded={sidebarOpen}
              onClick={() => setSidebarOpen((prev) => !prev)}
            >
              Menu
            </button>
            <nav className="topbar-breadcrumb" aria-label="Breadcrumb">
              <span className="breadcrumb-root">APPZEON</span>
              <span className="breadcrumb-sep">/</span>
              <span className="breadcrumb-current">{currentTitle}</span>
            </nav>
          </div>
          <div className="topbar-right">
            <span className="role-pill">{primaryRole.replace(/_/g, " ")}</span>
          </div>
        </header>

        <main className="app-content">{children}</main>
      </div>
    </div>
  );
}
