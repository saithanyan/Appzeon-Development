# APPZEON Project Management Platform

APPZEON is a full-stack, role-based Project and Team Management Platform built with Next.js, FastAPI, PostgreSQL, and Keycloak. It supports three user roles (**Admin**, **Project Manager**, and **Developer**) with backend-enforced RBAC and resource-level authorization.

## Technology Stack

- **Frontend:** Next.js 15 (App Router), React 19, JavaScript, HTML5, CSS3, ESLint
- **Backend:** Python 3.10+, FastAPI, SQLAlchemy 2.0, Alembic, Pydantic Settings, PyJWT
- **Database & Tooling:** PostgreSQL 16 (`postgres:16-alpine`), pgAdmin 4, Docker Compose
- **Identity Provider:** Keycloak 26 (OpenID Connect Authorization Code Flow with PKCE `S256`, RS256 JWKS)
- **Version Control:** Git & GitHub

## User Roles

- **ADMIN:** User provisioning/role/status management, organization-wide project & task visibility, project creation/deletion, Project Manager assignment/reassignment, and platform analytics.
- **PROJECT_MANAGER:** Manage assigned projects, add/remove project developers, create/edit/assign tasks, review `IN_REVIEW` submissions (`APPROVE` / `REJECT` with mandatory comment), and monitor team analytics.
- **DEVELOPER:** Access assigned projects and assigned tasks, update task progress (`1%–99%`), report/resolve blockers, submit work for review (`100%`), add comments, and view personal workload statistics.

## Project Structure

```text
appzeon-project-management/
├── frontend/          # Next.js App Router frontend (JavaScript)
├── backend/           # FastAPI REST API backend (Python)
├── docs/              # Architecture, database schema, and Keycloak documentation
├── start.sh           # One-command startup script (FastAPI + Next.js)
├── stop.sh            # Graceful shutdown script (process trees + PID cleanup)
├── docker-compose.yml # PostgreSQL 16, pgAdmin 4, and Keycloak 26 services
├── .env.example       # Root environment variable template
├── .gitignore         # Git ignore rules
└── README.md          # Project overview and setup guide
```

## Prerequisites

- **Node.js 20+** and **npm**
- **Python 3.10+**
- **Docker Desktop** (for PostgreSQL, pgAdmin, and Keycloak)
- **Bash** (macOS/Linux terminal, or **Git Bash** on Windows for `./start.sh` and `./stop.sh`)

## Required Ports & Service URLs

| Service | Port | URL / Endpoint |
|---|---|---|
| Next.js Frontend | `3000` | `http://localhost:3000` |
| FastAPI Backend | `8000` | `http://127.0.0.1:8000` |
| Swagger UI (OpenAPI) | `8000` | `http://127.0.0.1:8000/docs` |
| ReDoc API Docs | `8000` | `http://127.0.0.1:8000/redoc` |
| PostgreSQL 16 | `5432` | `localhost:5432` |
| pgAdmin 4 | `5050` | `http://localhost:5050` |
| Keycloak 26 | `8080` | `http://localhost:8080` |

## Setup & Installation

### 1. Environment Configuration

Copy the root and frontend environment templates and replace placeholder passwords with your local values:

```bash
# Root environment file (used by Docker Compose & FastAPI)
cp .env.example .env

# Frontend environment file (used by Next.js)
cp frontend/.env.example frontend/.env.local
```

On Windows PowerShell:

```powershell
Copy-Item .env.example .env
Copy-Item frontend/.env.example frontend/.env.local
```

> `.env` and `.env.local` are excluded from Git by `.gitignore`. Never commit real credentials or secrets.

### 2. Start Infrastructure (PostgreSQL, pgAdmin & Keycloak)

```bash
docker compose up -d
docker compose ps
```

- **Keycloak Admin Console:** `http://localhost:8080` (realm: `appzeon`, frontend client: `appzeon-frontend`, backend audience: `appzeon-backend`).
- **pgAdmin Web UI:** `http://localhost:5050` (connect to host `db`, port `5432`, database `appzeon_db`).
- **Stop Docker containers (preserving data):** `docker compose down`
- **Remove Docker volumes (permanently deletes all stored DB data):** `docker compose down -v`

### 3. Install Backend & Frontend Dependencies

**Backend:**

```bash
cd backend
python -m venv .venv
# Linux/macOS: source .venv/bin/activate
# Windows PowerShell: .\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
alembic upgrade head
```

**Frontend:**

```bash
cd frontend
npm ci
```

### 4. One-Command Startup & Shutdown (`start.sh` / `stop.sh`)

From the repository root (in Git Bash on Windows, or bash on Linux/macOS):

```bash
# Start FastAPI backend (:8000) and Next.js frontend (:3000)
./start.sh

# Gracefully stop both services and clean up PID files
./stop.sh
```

`start.sh` validates `.env` and `frontend/.env.local`, checks Python/Node dependencies, verifies PostgreSQL (`5432`) and Keycloak (`8080`) availability, prevents duplicate instances, and rolls back partial startups if either service fails. Runtime logs and PID files are stored in `.appzeon-run/`.

## Database Schema & Indexing Decisions

APPZEON uses six core PostgreSQL tables managed via SQLAlchemy 2.0 and Alembic (see [docs/database-schema.md](docs/database-schema.md)):

1. **`users`**: Application profiles linked to Keycloak `sub` (`keycloak_user_id`). No passwords are stored in PostgreSQL.
2. **`projects`**: Project metadata, lifecycle status, start/end dates, creator, and assigned `project_manager_id`.
3. **`project_members`**: Many-to-many project team membership with a composite unique constraint (`uq_project_members_project_user`) preventing duplicate assignments.
4. **`tasks`**: Project tasks with priority (`LOW`, `MEDIUM`, `HIGH`, `CRITICAL`), status (`TODO`, `IN_PROGRESS`, `IN_REVIEW`, `DONE`, `BLOCKED`), progress (`0–100` check constraint), and dates.
5. **`comments`**: Chronological task discussion comments (`CASCADE` delete with task).
6. **`activity_logs`**: Immutable audit trail (`SET NULL` on project/task deletion so historical accountability is preserved).

### Indexing Rationale

- **`users.keycloak_user_id` & `users.email` (unique indexes):** Every authenticated API request resolves the caller's Keycloak `sub` to a local `User` record, and user creation/updates check email uniqueness.
- **`projects.name`, `projects.status`, `projects.created_by`, `projects.project_manager_id`:** Supports search, status filtering, and PM-scoped project queries (`WHERE project_manager_id = ...`).
- **`project_members.project_id`, `project_members.user_id` (+ unique `(project_id, user_id)`):** Accelerates membership authorization checks (`authorize_project_access`, `authorize_task_access`) and developer project listings.
- **`tasks.project_id`, `tasks.assigned_to`, `tasks.status`, `tasks.priority`, `tasks.due_date`:** Optimizes role-scoped task queries, status/priority filtering, due-date sorting, and overdue task calculations.
- **`comments.task_id`, `comments.user_id`:** Speeds up loading chronological comment threads on task details.
- **`activity_logs.user_id`, `activity_logs.project_id`, `activity_logs.task_id`, `activity_logs.action`, `activity_logs.created_at`:** Optimizes role-scoped Recent Activity pagination (`ORDER BY created_at DESC`) and per-task audit timelines.

## API Documentation & Health Checks

- **Swagger UI:** `http://127.0.0.1:8000/docs`
- **ReDoc:** `http://127.0.0.1:8000/redoc`
- **Application Health:** `GET http://127.0.0.1:8000/health`
- **Database Health:** `GET http://127.0.0.1:8000/health/database`

## Testing & Verification

```bash
# Backend automated test suite (31 tests)
cd backend
.\.venv\Scripts\python.exe -m pytest -v

# Frontend lint & production build
cd frontend
npm run lint
npm run build
```

## Troubleshooting

- **`PostgreSQL is not reachable on localhost:5432` or `Keycloak is not reachable on localhost:8080`:** Ensure Docker Desktop is running and start containers with `docker compose up -d`.
- **`Port 8000 is already in use` or `Port 3000 is already in use`:** Run `./stop.sh` to stop existing APPZEON processes, or stop the conflicting process before running `./start.sh`.
- **`./start.sh` fails on Windows PowerShell:** Run `./start.sh` and `./stop.sh` inside **Git Bash** (`"C:\Program Files\Git\bin\bash.exe"`), not PowerShell.
- **401 Unauthorized / Expired Session in Browser:** Ensure Keycloak is running on `http://localhost:8080`, the `appzeon` realm and `appzeon-frontend` client are configured, and `NEXT_PUBLIC_KEYCLOAK_URL` matches `KEYCLOAK_SERVER_URL`.
- **Alembic migration issues:** Run `alembic upgrade head` from `backend/` after confirming `DATABASE_URL` in `.env` matches your running PostgreSQL container.
