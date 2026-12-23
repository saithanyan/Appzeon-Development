# APPZEON Architecture Overview

## Phase 1: Project Foundation

This phase establishes a clean separation between the Next.js frontend and FastAPI backend.

### Frontend (`frontend/`)
- **Framework**: Next.js (App Router) with React and JavaScript
- **Route Groups**:
  - `(auth)/`: `/login`, `/register`
  - `(dashboard)/`: `/admin`, `/project-manager`, `/developer`, `/projects`, `/tasks`, `/users`, `/profile`
- **Directories**:
  - `components/`: Reusable UI components
  - `features/`: Feature-specific modules
  - `services/`: API service modules
  - `hooks/`: Custom React hooks
  - `lib/`: Shared utilities and configuration
  - `public/`: Static assets
  - `styles/`: Global and modular stylesheets

### Backend (`backend/`)
- **Framework**: FastAPI with Uvicorn
- **ORM & Database**: SQLAlchemy configured for PostgreSQL (`psycopg2-binary`)
- **Configuration**: Pydantic Settings (`app/core/config.py`)
- **Modules**:
  - `main.py`: FastAPI application entry point
  - `app/core/`: Application configuration and security utilities
  - `app/db/`: Database engine and session management
  - `app/routers/`: Versioned API and health route registration
  - `app/models/`: SQLAlchemy ORM models (future phases)
  - `app/schemas/`: Pydantic request/response schemas (future phases)
  - `app/services/`: Business logic layer (future phases)
  - `app/dependencies/`: FastAPI dependencies (future phases)
  - `tests/`: Automated test suite
