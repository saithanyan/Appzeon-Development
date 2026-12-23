# APPZEON Project Management Platform

A full-stack Project and Team Management Platform built with Next.js (App Router, JavaScript) and FastAPI (Python, SQLAlchemy, PostgreSQL).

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

### 4. Frontend Setup & Run

```bash
cd frontend
npm install
npm run dev
```

Frontend URL: `http://localhost:3000`
