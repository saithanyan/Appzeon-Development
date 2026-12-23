# APPZEON Project Management Platform

## Technology Stack

- **Frontend:** Next.js 15 (App Router), React 19, JavaScript, ESLint
- **Backend:** Python 3.10+, FastAPI, SQLAlchemy 2.0, Alembic, Pydantic Settings
- **Database & Tooling:** PostgreSQL 16 (`postgres:16-alpine`), pgAdmin 4, Docker Compose
- **Identity Provider:** Keycloak `26.0.7` (OpenID Connect / OAuth 2.0 / JWT)

## Roles

- **Admin**
- **Project Manager**
- **Developer**

## Project Structure

```text
appzeon-project-management/
├── frontend/          # Next.js App Router frontend (JavaScript)
├── backend/           # FastAPI REST API backend (Python)
├── docs/              # Architecture and setup documentation
├── .env.example       # Shared environment variable template
├── .gitignore         # Git ignore rules
└── README.md          # Project overview and setup guide
```

## Prerequisites

- Node.js 20+ and npm
- Python 3.10+
- Docker Desktop (for PostgreSQL)

## Getting Started

### 1. Environment Configuration

Copy `.env.example` to `.env` in the project root (`appzeon-project-management/`):

```powershell
Copy-Item .env.example .env
```

Update `.env` with your local PostgreSQL credentials (`POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_PORT`) and matching `DATABASE_URL`:

```env
POSTGRES_DB=appzeon_db
POSTGRES_USER=appzeon_user
POSTGRES_PASSWORD=your-secure-password
POSTGRES_PORT=5432
DATABASE_URL="postgresql+psycopg2://appzeon_user:your-secure-password@localhost:5432/appzeon_db"
```

> `.env` is excluded from Git by `.gitignore`. Never commit real credentials.

### 2. PostgreSQL & pgAdmin (Docker Compose)

Start PostgreSQL and pgAdmin in the background:

```powershell
docker compose up -d
```

- **pgAdmin Web UI:** `http://localhost:5050` (sign in with `PGADMIN_DEFAULT_EMAIL` and `PGADMIN_DEFAULT_PASSWORD` from `.env`).
- **Keycloak Admin Console:** `http://localhost:8080` (sign in with `KEYCLOAK_ADMIN` and `KEYCLOAK_ADMIN_PASSWORD` from `.env`; realm: `appzeon`).
- **PostgreSQL Host Access:** `localhost:5432` (database `appzeon_db`, user `appzeon_user`).
- **Registering PostgreSQL in pgAdmin:** Add a new server with **Host**: `db`, **Port**: `5432`, **Maintenance database**: `appzeon_db`, **Username**: `appzeon_user`, **Password**: your `POSTGRES_PASSWORD`.

Check container status:

```powershell
docker compose ps
```

View PostgreSQL logs:

```powershell
docker compose logs -f db
```

Stop containers without deleting persistent database data:

```powershell
docker compose down
```

To remove the persistent database volume separately:

```powershell
docker compose down -v
```

> **Warning:** Removing the Docker volume (`-v` or `docker volume rm`) **permanently deletes all stored database data** and cannot be undone.

### 3. Backend Setup & Run

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn main:app --reload --host 127.0.0.1 --port 8000
```

- Application health check: `GET http://127.0.0.1:8000/health`
- Database health check: `GET http://127.0.0.1:8000/health/database`

#### Database Migrations (Alembic)

```powershell
cd backend
.\.venv\Scripts\alembic.exe upgrade head
# Generate a new migration after model changes:
.\.venv\Scripts\alembic.exe revision --autogenerate -m "describe_change"
```

#### Backend Tests

```powershell
cd backend
.\.venv\Scripts\python.exe -m pytest -v
```

### 4. Authentication & RBAC (Keycloak)

- **Architecture:** Next.js authenticates users directly with Keycloak (`appzeon` realm, `appzeon-frontend` client) using OIDC Authorization Code Flow with PKCE (`S256`). FastAPI independently verifies incoming `Authorization: Bearer <token>` JWTs against Keycloak JWKS (`http://localhost:8080/realms/appzeon/protocol/openid-connect/certs`), validates `iss`, `aud` (`appzeon-backend`), and `exp`, and synchronizes the user into PostgreSQL `users` via `keycloak_user_id` (`sub`).
- **Login & Logout Flow:**
  1. Click **Sign In with Keycloak** on `/` or `/login`.
  2. Keycloak authenticates and redirects to `/callback`.
  3. `/callback` exchanges the code for tokens, calls `GET /api/v1/auth/me` to sync the PostgreSQL profile, and redirects based on role (`ADMIN` → `/admin`, `PROJECT_MANAGER` → `/project-manager`, `DEVELOPER` → `/developer`).
  4. **Sign Out** clears the local session and redirects to Keycloak's end-session endpoint.
- **Assigning Roles in Keycloak:**
  1. Open `http://localhost:8080` and sign in as `KEYCLOAK_ADMIN`.
  2. Switch to the **`appzeon`** realm.
  3. Create or select a user → **Role mapping** → **Assign role** → choose `ADMIN`, `PROJECT_MANAGER`, or `DEVELOPER`.
- **API Authentication:** Include `Authorization: Bearer <access_token>` on requests to `/api/v1/auth/me`, `/api/v1/auth/admin-check`, `/api/v1/auth/pm-check`, and `/api/v1/auth/developer-check`.

### 5. Frontend Setup & Run

```bash
cd frontend
npm install
npm run dev
```

Frontend URL: `http://localhost:3000`
