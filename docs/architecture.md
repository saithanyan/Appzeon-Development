# APPZEON Architecture Overview

## Phase 1–4: Foundation, PostgreSQL, Keycloak & RBAC

### Frontend (`frontend/`)
- **Framework**: Next.js 15 (App Router) with React 19 and JavaScript
- **Authentication (OIDC PKCE S256)**:
  - `lib/keycloak.js`: PKCE `code_verifier` / `code_challenge` (SHA-256), Authorization Code token exchange, refresh token flow, and logout URL builder.
  - `features/auth/AuthProvider.js` & `hooks/useAuth.js`: Client-side session management, token expiration/refresh handling, and backend profile sync via `GET /api/v1/auth/me`.
  - `components/ProtectedRoute.js`: Protects dashboard routes, redirects unauthenticated users to `/login`, and renders Access Denied (`403`) for unauthorized roles.
- **Role-Based Routes**:
  - `ADMIN` → `/admin`
  - `PROJECT_MANAGER` → `/project-manager`
  - `DEVELOPER` → `/developer`

### Backend (`backend/`)
- **Framework**: FastAPI with Uvicorn
- **ORM & Migrations**: SQLAlchemy 2.0 + Alembic (`backend/alembic/`)
- **Database**: PostgreSQL 16 (`psycopg2-binary`)
- **Authentication & RBAC**:
  - `app/core/security.py`: Verifies Keycloak RS256 JWTs against Keycloak JWKS (`PyJWKClient`), validating signature, `exp`, `iss`, and `aud`, and extracting `realm_access.roles`.
  - `app/services/auth_service.py`: Synchronizes Keycloak `sub` into the PostgreSQL `users` table (`keycloak_user_id`), updating `full_name` and `email` without storing passwords.
  - `app/dependencies/auth.py`: Extracts Bearer tokens (`401` on missing/invalid/expired tokens) and resolves `AuthenticatedPrincipal`.
  - `app/dependencies/permissions.py`: Modular `require_roles(*roles)` factory (`403` on insufficient permissions) with `require_admin`, `require_project_manager`, `require_developer`, and `require_authenticated`.
  - `app/routers/auth.py`: `/api/v1/auth/me`, `/api/v1/auth/admin-check`, `/api/v1/auth/pm-check`, `/api/v1/auth/developer-check`.

### Infrastructure (`docker-compose.yml`)
- `appzeon-postgres` (`postgres:16-alpine`, port `5432`): Hosts isolated `appzeon_db` and `keycloak_db` databases.
- `appzeon-pgadmin` (`dpage/pgadmin4:latest`, port `5050`): Database administration UI.
- `appzeon-keycloak` (`quay.io/keycloak/keycloak:26.0.7`, port `8080`): Central OIDC/OAuth 2.0 identity provider with `appzeon` realm (`ADMIN`, `PROJECT_MANAGER`, `DEVELOPER`), `appzeon-frontend` (PKCE), and `appzeon-backend` (audience).

See [database-schema.md](database-schema.md) and [keycloak-architecture.md](keycloak-architecture.md) for detailed specifications.
