# APPZEON Project Management Platform

APPZEON is a full-stack, role-based Project and Team Management Platform built with Next.js, FastAPI, PostgreSQL, and Keycloak. It supports three user roles (**Admin**, **Project Manager**, and **Developer**) with backend-enforced RBAC and resource-level authorization.

## Architecture Overview

APPZEON separates **Docker-managed infrastructure** from **native host application processes**:

| Layer | Runtime | Service / Technology | Port |
|---|---|---|---|
| **Frontend** | Native host (`Node.js`) | Next.js 15 (App Router), React 19, JavaScript | `3000` |
| **Backend API** | Native host (`Python .venv`) | FastAPI, Uvicorn, SQLAlchemy 2.0, Alembic, PyJWT | `8000` |
| **Application & Auth DB** | Docker (`postgres:16-alpine`) | PostgreSQL 16 (`appzeon-postgres`) | `5432` |
| **Identity Provider** | Docker (`quay.io/keycloak/keycloak:26.0.7`) | Keycloak 26 OIDC / OAuth 2.0 PKCE (`appzeon-keycloak`) | `8080` |
| **Database Admin UI (Optional)** | Docker (`dpage/pgadmin4:latest`) | pgAdmin 4 (`appzeon-pgadmin`) | `5050` |

## User Roles

- **ADMIN:** User provisioning, role assignment, account activation/deactivation, organization-wide project & task visibility, project creation/deletion, Project Manager assignment/reassignment, and platform analytics.
- **PROJECT_MANAGER:** Manage assigned projects, add/remove project developers, create/edit/assign tasks, review `IN_REVIEW` submissions (`APPROVE` / `REJECT` with mandatory comment), and monitor team analytics.
- **DEVELOPER:** Access assigned projects and assigned tasks, update task progress (`1%–99%`), report/resolve blockers, submit work for review (`100%`), add comments, and view personal workload statistics.

## Repository Structure

```text
appzeon-project-management/
├── docker/
│   └── postgres/
│       └── init-keycloak-db.sh   # Fresh-volume PostgreSQL init script for Keycloak DB/user
├── frontend/                     # Next.js 15 App Router frontend (JavaScript)
├── backend/                      # FastAPI REST API backend (Python)
│   ├── keycloak/
│   │   └── appzeon-realm.json    # Preconfigured Keycloak realm, client, and roles
│   ├── alembic/                  # Database migrations
│   └── tests/                    # Automated pytest suite
├── docs/                         # Architecture, database schema, and Keycloak docs
├── start.sh                      # One-command native startup (FastAPI + Next.js)
├── stop.sh                       # Graceful native shutdown (process trees + PID cleanup)
├── docker-compose.yml            # PostgreSQL 16, pgAdmin 4, and Keycloak 26 services
├── .env.example                  # Root environment variable template
├── .gitignore                    # Git ignore rules
└── README.md                     # Project documentation
```

## System Prerequisites & Software Versions

### Required Software

- **Python:** `3.10+` (verified with `3.10.11`)
- **Node.js & npm:** `Node.js 20+` and `npm`
- **Container Runtime:**
  - **Windows:** Docker Desktop for Windows (with **WSL 2** and hardware virtualization VT-x / AMD-V enabled)
  - **Linux:** Docker Engine + Docker Compose plugin (`docker compose`)
- **Shell:**
  - **Windows:** **Git Bash** (included with Git for Windows) for running `./start.sh` and `./stop.sh`
  - **Linux:** Standard `bash`

### Hardware Specifications

- **Minimum:** 2-core 64-bit CPU, **8 GB RAM**, **10 GB free disk space**
- **Recommended:** 4+ core CPU, **16 GB RAM**, **20+ GB free SSD space**

### Verified Application Dependencies

- **Backend (`backend/requirements.txt`):** `fastapi==0.162.5`, `uvicorn[standard]==0.54.0`, `sqlalchemy==2.0.59`, `alembic==1.20.1`, `psycopg2-binary==2.9.13`, `pydantic-settings==2.15.0`, `PyJWT[crypto]==2.15.1`, `pytest==8.4.2`, `httpx==0.29.0`
- **Frontend (`frontend/package.json` & `frontend/package-lock.json`):** `next@^15.1.7` (`15.5.31` locked), `react@^19.0.0` (`19.3.1` locked), `react-dom@^19.0.0` (`19.3.1` locked), `eslint@^8.57.0` (`8.57.1` locked), `eslint-config-next@^15.1.7` (`15.5.31` locked)

---

## Environment Configuration

Two environment files are required locally (both are excluded from Git by `.gitignore`):

1. **Root `.env`** (copied from `.env.example`) — configures Docker Compose services and FastAPI:
   - Application: `APP_NAME`, `APP_VERSION`, `ENVIRONMENT`, `DEBUG`
   - Backend Server: `BACKEND_HOST`, `BACKEND_PORT`, `CORS_ORIGINS`
   - PostgreSQL Container: `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_PORT`
   - pgAdmin Container: `PGADMIN_DEFAULT_EMAIL`, `PGADMIN_DEFAULT_PASSWORD`, `PGADMIN_PORT`
   - Keycloak Container & Backend OIDC: `KEYCLOAK_DB`, `KEYCLOAK_DB_USER`, `KEYCLOAK_DB_PASSWORD`, `KEYCLOAK_ADMIN`, `KEYCLOAK_ADMIN_PASSWORD`, `KEYCLOAK_PORT`, `KEYCLOAK_REALM`, `KEYCLOAK_SERVER_URL`, `KEYCLOAK_CLIENT_ID`, `KEYCLOAK_AUDIENCE`
   - FastAPI DB URL: `DATABASE_URL` (uses `localhost:5432` because FastAPI runs natively on the host)
2. **Frontend `frontend/.env.local`** (copied from `frontend/.env.example`) — configures Next.js browser clients:
   - `NEXT_PUBLIC_API_URL=http://localhost:8000`
   - `NEXT_PUBLIC_KEYCLOAK_URL=http://localhost:8080`
   - `NEXT_PUBLIC_KEYCLOAK_REALM=appzeon`
   - `NEXT_PUBLIC_KEYCLOAK_CLIENT_ID=appzeon-frontend`

> Never commit `.env`, `frontend/.env.local`, or real passwords/secrets to version control.

---

## Windows Setup Instructions

1. **Install Prerequisites:** Install **Docker Desktop** (enable WSL 2 backend), **Git for Windows** (provides Git Bash), **Python 3.10+**, and **Node.js 20+**.
2. **Clone & Configure Environment (PowerShell):**
   ```powershell
   git clone https://github.com/saithanyan/Appzeon-Development.git
   cd Appzeon-Development
   Copy-Item .env.example .env
   Copy-Item frontend/.env.example frontend/.env.local
   ```
   Edit `.env` and replace the placeholder passwords (`POSTGRES_PASSWORD`, `PGADMIN_DEFAULT_PASSWORD`, `KEYCLOAK_DB_PASSWORD`, `KEYCLOAK_ADMIN_PASSWORD`, and the matching password in `DATABASE_URL`).
3. **Start Docker Infrastructure (PowerShell):**
   ```powershell
   docker compose up -d
   docker compose ps
   ```
   Wait until `appzeon-postgres` and `appzeon-keycloak` both report `healthy`.
4. **Install Backend Dependencies & Run Migrations (PowerShell):**
   ```powershell
   cd backend
   python -m venv .venv
   .\.venv\Scripts\Activate.ps1
   pip install -r requirements.txt
   alembic upgrade head
   cd ..
   ```
5. **Install Frontend Dependencies (PowerShell):**
   ```powershell
   cd frontend
   npm ci
   cd ..
   ```
6. **Start APPZEON (Git Bash):**
   Open **Git Bash** in the repository root and run:
   ```bash
   ./start.sh
   ```

---

## Linux Setup Instructions

1. **Install Prerequisites:** Ensure **Docker Engine**, **Docker Compose plugin** (`docker compose`), **Python 3.10+** (`python3`, `python3-venv`), **Node.js 20+**, **npm**, and **bash** are installed.
2. **Clone & Configure Environment:**
   ```bash
   git clone https://github.com/saithanyan/Appzeon-Development.git
   cd Appzeon-Development
   cp .env.example .env
   cp frontend/.env.example frontend/.env.local
   ```
   Edit `.env` and replace all placeholder passwords with your local values.
3. **Start Docker Infrastructure:**
   ```bash
   docker compose up -d
   docker compose ps
   ```
   Wait until `appzeon-postgres` and `appzeon-keycloak` both report `healthy`.
4. **Install Backend Dependencies & Run Migrations:**
   ```bash
   cd backend
   python3 -m venv .venv
   source .venv/bin/activate
   pip install -r requirements.txt
   alembic upgrade head
   cd ..
   ```
5. **Install Frontend Dependencies:**
   ```bash
   cd frontend
   npm ci
   cd ..
   ```
6. **Start APPZEON:**
   ```bash
   chmod +x start.sh stop.sh
   ./start.sh
   ```

---

## Database Initialization & Migrations

- **Fresh-Volume Initialization:** On a fresh `appzeon_postgres_data` volume, `postgres:16-alpine` automatically executes `docker/postgres/init-keycloak-db.sh` (mounted at `/docker-entrypoint-initdb.d/init-keycloak-db.sh`) to create the `KEYCLOAK_DB` database and `KEYCLOAK_DB_USER` role using the credentials from `.env`, alongside `POSTGRES_DB` (`appzeon_db`).
- **Schema Migrations (Alembic):** Run `alembic upgrade head` from `backend/` to create the six core application tables (`users`, `projects`, `project_members`, `tasks`, `comments`, `activity_logs`) and constraints.
  - Generate a new migration after model changes: `alembic revision --autogenerate -m "describe_change"`

### Indexing Rationale

1. **`users.keycloak_user_id` & `users.email` (unique indexes):** Every authenticated API request resolves the caller's Keycloak `sub` to a local `User` record, and user creation/updates check email uniqueness.
2. **`projects.name`, `projects.status`, `projects.created_by`, `projects.project_manager_id`:** Supports search, status filtering, and Project Manager-scoped project queries (`WHERE project_manager_id = ...`).
3. **`project_members.project_id`, `project_members.user_id` (+ unique `(project_id, user_id)`):** Accelerates membership authorization checks (`authorize_project_access`, `authorize_task_access`) and developer project listings.
4. **`tasks.project_id`, `tasks.assigned_to`, `tasks.status`, `tasks.priority`, `tasks.due_date`:** Optimizes role-scoped task queries, status/priority filtering, due-date sorting, and overdue task calculations.
5. **`comments.task_id`, `comments.user_id`:** Speeds up loading chronological comment threads on task details.
6. **`activity_logs.user_id`, `activity_logs.project_id`, `activity_logs.task_id`, `activity_logs.action`, `activity_logs.created_at`:** Optimizes role-scoped Recent Activity pagination (`ORDER BY created_at DESC`) and per-task audit timelines.

---

## Keycloak Startup & Realm Configuration

- Keycloak starts via `docker compose up -d` with `start-dev --import-realm`, automatically importing `backend/keycloak/appzeon-realm.json`.
- **Realm:** `appzeon`
- **Frontend Client:** `appzeon-frontend` (OIDC Authorization Code Flow with PKCE `S256`)
- **Backend Audience:** `appzeon-backend` (FastAPI validates RS256 signatures via Keycloak JWKS at `http://localhost:8080/realms/appzeon/protocol/openid-connect/certs`)
- **Realm Roles:** `ADMIN`, `PROJECT_MANAGER`, `DEVELOPER`
- **Assigning Roles in Keycloak Admin Console (`http://localhost:8080`):**
  1. Sign in with `KEYCLOAK_ADMIN` / `KEYCLOAK_ADMIN_PASSWORD` from `.env`.
  2. Switch to the **`appzeon`** realm.
  3. Create or select a user → **Role mapping** → **Assign role** → select `ADMIN`, `PROJECT_MANAGER`, or `DEVELOPER`.

---

## Startup, Access URLs & Shutdown

### One-Command Startup (`./start.sh`)

Run from the repository root (in **Git Bash** on Windows, or `bash` on Linux):

```bash
./start.sh
```

`start.sh` validates `.env` and `frontend/.env.local`, verifies Python/Node dependencies, confirms PostgreSQL (`5432`) and Keycloak (`8080`) are reachable, prevents duplicate instances, starts FastAPI (`8000`) and Next.js (`3000`), and rolls back partial startups on failure. Runtime logs and PIDs are stored in `.appzeon-run/`.

### Manual Fallback Startup (if running services individually)

- **Backend:** `cd backend && uvicorn main:app --host 127.0.0.1 --port 8000`
- **Frontend:** `cd frontend && npm run dev -- --port 3000`

### Application & Documentation URLs

| Resource | URL |
|---|---|
| APPZEON Frontend | `http://localhost:3000` |
| FastAPI Backend | `http://127.0.0.1:8000` |
| Swagger UI (OpenAPI) | `http://127.0.0.1:8000/docs` |
| ReDoc API Docs | `http://127.0.0.1:8000/redoc` |
| Application Health | `http://127.0.0.1:8000/health` |
| Database Health | `http://127.0.0.1:8000/health/database` |
| Keycloak Admin Console | `http://localhost:8080` |
| pgAdmin 4 Web UI | `http://localhost:5050` |

### Shutdown Instructions

```bash
# 1. Gracefully stop FastAPI and Next.js (terminates process trees & removes PID files)
./stop.sh

# 2. Stop Docker containers while preserving persistent database data
docker compose down
```

> **Warning:** Running `docker compose down -v` removes named Docker volumes (`appzeon_postgres_data`, `appzeon_pgadmin_data`) and **permanently deletes all stored database data**.

---

## Testing & Verification

```bash
# Backend automated test suite (31 tests)
cd backend
# Windows: .\.venv\Scripts\python.exe -m pytest -v
# Linux:   ./.venv/bin/python -m pytest -v

# Frontend lint & production build
cd frontend
npm run lint
npm run build
```

---

## Troubleshooting

- **`PostgreSQL is not reachable on localhost:5432` or `Keycloak is not reachable on localhost:8080`:** Start Docker infrastructure first with `docker compose up -d` and wait for `docker compose ps` to show `healthy`.
- **`./start.sh` fails in Windows PowerShell:** Run `./start.sh` and `./stop.sh` in **Git Bash**, not PowerShell.
- **`Port 8000 is already in use` or `Port 3000 is already in use`:** Run `./stop.sh` first, or stop the conflicting process listening on that port.
- **Keycloak fails to connect to `keycloak_db` on an older volume:** `/docker-entrypoint-initdb.d/` scripts only run when `appzeon_postgres_data` is first created. If you have an existing volume created before `init-keycloak-db.sh` existed, either create `keycloak_db` / `keycloak_user` manually or reset only in a non-production environment with `docker compose down -v && docker compose up -d`.
- **`401 Unauthorized` / Session Expired in Browser:** Confirm Keycloak is running on `http://localhost:8080`, the `appzeon` realm is imported, and `NEXT_PUBLIC_KEYCLOAK_URL` in `frontend/.env.local` matches `KEYCLOAK_SERVER_URL` in `.env`.
- **Alembic `alembic upgrade head` fails:** Verify `DATABASE_URL` in `.env` uses the exact `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_PORT` (`5432`), and `POSTGRES_DB` configured for the `db` container.


---

## Demo Login Credentials

Use the following credentials to access the APPZEON application during evaluation.

**Application URL:** http://localhost:3000

| Field | Value |
|---|---|
| Role | Administrator |
| Username | appzeon.admin |
| Password | Admin@123 |

| Role | Manager |
| Username | appzeon.manager |
| Password | Manager@123 |

| Role | Developer |
| Username | appzeon.developer |
| Password | Developer@123 | 


After opening the application, select Login and authenticate through Keycloak.

**Security Note:** These are evaluation credentials only. Please do not reuse personal or production passwords.
