# APPZEON Keycloak Identity Architecture

## Overview

Keycloak (`quay.io/keycloak/keycloak:26.0.7`) serves as the central OpenID Connect (OIDC) / OAuth 2.0 Identity Provider for APPZEON. FastAPI does not store passwords or issue its own auth tokens.

## Realm & Roles (`backend/keycloak/appzeon-realm.json`)

- **Realm:** `appzeon`
- **Realm Roles:**
  1. `ADMIN` — Platform-wide user, project, and analytics management.
  2. `PROJECT_MANAGER` — Assigned project management, team membership, and task assignment.
  3. `DEVELOPER` — Assigned project/task access, progress updates, and comments.
- **Planned Clients (Phase 4 integration):**
  - `appzeon-frontend`: Public OIDC client using Authorization Code Flow with PKCE (`S256`).
  - `appzeon-backend`: Bearer-only resource server client for JWT validation.

## Docker Service & Database Separation

- **Container:** `appzeon-keycloak` (`http://localhost:8080`)
- **Database:** Uses the shared PostgreSQL 16 container (`appzeon-postgres`) with strict database isolation:
  - `appzeon_db` — owned by `appzeon_user` (APPZEON FastAPI only).
  - `keycloak_db` — owned by `keycloak_user` (Keycloak only; privileges on `appzeon_db` are revoked).
- **Persistent Storage:** Stored on the existing `appzeon_postgres_data` Docker volume.

## Environment Variables

Configured via `.env` (never committed to Git):
- `KEYCLOAK_DB` (`keycloak_db`)
- `KEYCLOAK_DB_USER` (`keycloak_user`)
- `KEYCLOAK_DB_PASSWORD`
- `KEYCLOAK_ADMIN`
- `KEYCLOAK_ADMIN_PASSWORD`
- `KEYCLOAK_PORT` (`8080`)
- `KEYCLOAK_REALM` (`appzeon`)

## Local Administrator Access

- **Admin Console:** `http://localhost:8080`
- Sign in using `KEYCLOAK_ADMIN` and `KEYCLOAK_ADMIN_PASSWORD` from `.env`.

## Development vs. Production Considerations

> **Warning:** The Docker Compose service runs `start-dev --import-realm` for local development convenience (HTTP enabled, local hostnames). **Do not use `start-dev` in production.** Production deployments must use `kc.sh start` behind TLS/HTTPS, a dedicated hostname (`KC_HOSTNAME`), hardened admin credentials, and external secret management.
