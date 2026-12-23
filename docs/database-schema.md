# APPZEON Database Schema

All application tables reside in the `appzeon_db` PostgreSQL database and are managed via Alembic migrations (`backend/alembic/`).

## Entity Relationship Diagram

```mermaid
erDiagram
    users ||--o{ projects : "creates (created_by)"
    users ||--o{ projects : "manages (project_manager_id)"
    users ||--o{ project_members : "belongs to"
    projects ||--o{ project_members : "has members"
    projects ||--o{ tasks : "contains"
    users ||--o{ tasks : "assigned_to"
    users ||--o{ tasks : "created_by"
    tasks ||--o{ comments : "has"
    users ||--o{ comments : "authors"
    users ||--o{ activity_logs : "performs"
    projects ||--o{ activity_logs : "logged for"
    tasks ||--o{ activity_logs : "logged for"

    users {
        uuid id PK
        varchar keycloak_user_id UK
        varchar full_name
        varchar email UK
        boolean is_active
        timestamptz created_at
        timestamptz updated_at
    }

    projects {
        uuid id PK
        varchar name
        text description
        varchar status
        date start_date
        date end_date
        uuid created_by FK
        uuid project_manager_id FK
        timestamptz created_at
        timestamptz updated_at
    }

    project_members {
        uuid id PK
        uuid project_id FK
        uuid user_id FK
        timestamptz assigned_at
    }

    tasks {
        uuid id PK
        uuid project_id FK
        varchar title
        text description
        uuid assigned_to FK
        uuid created_by FK
        varchar priority
        varchar status
        integer progress_percentage
        date start_date
        date due_date
        timestamptz completed_at
        timestamptz created_at
        timestamptz updated_at
    }

    comments {
        uuid id PK
        uuid task_id FK
        uuid user_id FK
        text content
        timestamptz created_at
        timestamptz updated_at
    }

    activity_logs {
        uuid id PK
        uuid user_id FK
        uuid project_id FK
        uuid task_id FK
        varchar action
        text description
        timestamptz created_at
    }
```

## Tables & Constraints

### 1. `users`
- **Primary Key:** `id` (`UUID`)
- **Unique Constraints / Indexes:** `keycloak_user_id` (`NOT NULL`, `UNIQUE`, indexed), `email` (`NOT NULL`, `UNIQUE`, indexed)
- **Notes:** Linked to Keycloak `sub` claim; **no** `password_hash` or global role columns. Users with historical activity are deactivated (`is_active = false`) rather than hard-deleted.

### 2. `projects`
- **Primary Key:** `id` (`UUID`)
- **Foreign Keys:** `created_by -> users.id` (`ON DELETE RESTRICT`), `project_manager_id -> users.id` (`ON DELETE RESTRICT`, nullable)
- **Check Constraints:** `ck_projects_valid_status` (`PLANNED`, `ACTIVE`, `ON_HOLD`, `COMPLETED`, `ARCHIVED`)
- **Indexes:** `name`, `status`, `created_by`, `project_manager_id`

### 3. `project_members`
- **Primary Key:** `id` (`UUID`)
- **Foreign Keys:** `project_id -> projects.id` (`ON DELETE CASCADE`), `user_id -> users.id` (`ON DELETE RESTRICT`)
- **Unique Constraints:** `uq_project_members_project_user` on `(project_id, user_id)`
- **Indexes:** `project_id`, `user_id`

### 4. `tasks`
- **Primary Key:** `id` (`UUID`)
- **Foreign Keys:** `project_id -> projects.id` (`ON DELETE CASCADE`), `assigned_to -> users.id` (`ON DELETE RESTRICT`, nullable), `created_by -> users.id` (`ON DELETE RESTRICT`)
- **Check Constraints:**
  - `ck_tasks_progress_range` (`progress_percentage >= 0 AND progress_percentage <= 100`)
  - `ck_tasks_valid_priority` (`LOW`, `MEDIUM`, `HIGH`, `CRITICAL`)
  - `ck_tasks_valid_status` (`TODO`, `IN_PROGRESS`, `IN_REVIEW`, `DONE`, `BLOCKED`)
- **Indexes:** `project_id`, `assigned_to`, `created_by`, `priority`, `status`, `due_date`

### 5. `comments`
- **Primary Key:** `id` (`UUID`)
- **Foreign Keys:** `task_id -> tasks.id` (`ON DELETE CASCADE`), `user_id -> users.id` (`ON DELETE RESTRICT`)
- **Indexes:** `task_id`, `user_id`

### 6. `activity_logs`
- **Primary Key:** `id` (`UUID`)
- **Foreign Keys:** `user_id -> users.id` (`ON DELETE RESTRICT`), `project_id -> projects.id` (`ON DELETE SET NULL`, nullable), `task_id -> tasks.id` (`ON DELETE SET NULL`, nullable)
- **Indexes:** `user_id`, `project_id`, `task_id`, `action`, `created_at`
