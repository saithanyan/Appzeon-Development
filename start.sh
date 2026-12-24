#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKEND_DIR="$SCRIPT_DIR/backend"
FRONTEND_DIR="$SCRIPT_DIR/frontend"
RUN_DIR="$SCRIPT_DIR/.appzeon-run"

BACKEND_PID_FILE="$RUN_DIR/backend.pid"
FRONTEND_PID_FILE="$RUN_DIR/frontend.pid"
BACKEND_LOG_FILE="$RUN_DIR/backend.log"
FRONTEND_LOG_FILE="$RUN_DIR/frontend.log"

BACKEND_HOST="127.0.0.1"
BACKEND_PORT="8000"
FRONTEND_PORT="3000"

info() {
  printf '[INFO] %s\n' "$1"
}

ok() {
  printf '[OK]   %s\n' "$1"
}

warn() {
  printf '[WARN] %s\n' "$1"
}

err() {
  printf '[ERROR] %s\n' "$1" >&2
}

is_windows_shell() {
  case "$(uname -s 2>/dev/null || echo "")" in
    MINGW*|MSYS*|CYGWIN*) return 0 ;;
    *) return 1 ;;
  esac
}

is_pid_running() {
  local pid="$1"
  if [ -z "$pid" ]; then
    return 1
  fi
  if is_windows_shell && command -v tasklist >/dev/null 2>&1; then
    tasklist //FI "PID eq $pid" //NH 2>/dev/null | grep -qE "[[:space:]]${pid}[[:space:]]"
    return $?
  fi
  if kill -0 "$pid" 2>/dev/null; then
    return 0
  fi
  return 1
}

spawn_detached() {
  local cwd="$1"
  local log_file="$2"
  shift 2
  "$PYTHON_BIN" -c '
import os, subprocess, sys
cwd, log_path = sys.argv[1], sys.argv[2]
cmd = sys.argv[3:]
kwargs = {
    "cwd": cwd,
    "stdin": subprocess.DEVNULL,
    "stdout": open(log_path, "ab"),
    "stderr": subprocess.STDOUT,
}
if os.name == "nt":
    kwargs["creationflags"] = (
        subprocess.CREATE_NEW_PROCESS_GROUP | subprocess.DETACHED_PROCESS
    )
else:
    kwargs["start_new_session"] = True
proc = subprocess.Popen(cmd, **kwargs)
print(proc.pid)
' "$cwd" "$log_file" "$@"
}

stop_pid_tree() {
  local pid="$1"
  local name="$2"
  if [ -z "$pid" ] || ! is_pid_running "$pid"; then
    return 0
  fi

  if is_windows_shell && command -v taskkill >/dev/null 2>&1; then
    taskkill //PID "$pid" //T //F >/dev/null 2>&1 || true
  else
    if command -v pkill >/dev/null 2>&1; then
      pkill -TERM -P "$pid" >/dev/null 2>&1 || true
    fi
    kill -TERM "$pid" >/dev/null 2>&1 || true

    local waited=0
    while is_pid_running "$pid" && [ "$waited" -lt 10 ]; do
      sleep 0.5
      waited=$((waited + 1))
    done

    if is_pid_running "$pid"; then
      if command -v pkill >/dev/null 2>&1; then
        pkill -KILL -P "$pid" >/dev/null 2>&1 || true
      fi
      kill -KILL "$pid" >/dev/null 2>&1 || true
    fi
  fi
  info "Stopped $name (PID $pid)."
}

cleanup_partial_startup() {
  warn "Cleaning up partially started services..."
  if [ -f "$FRONTEND_PID_FILE" ]; then
    stop_pid_tree "$(cat "$FRONTEND_PID_FILE")" "Frontend"
    rm -f "$FRONTEND_PID_FILE"
  fi
  if [ -f "$BACKEND_PID_FILE" ]; then
    stop_pid_tree "$(cat "$BACKEND_PID_FILE")" "Backend"
    rm -f "$BACKEND_PID_FILE"
  fi
}

read_env_value() {
  local file="$1"
  local key="$2"
  local line
  line="$(grep -E "^${key}=" "$file" | tail -n 1 || true)"
  if [ -z "$line" ]; then
    echo ""
    return
  fi
  local val="${line#*=}"
  val="${val%\"}"
  val="${val#\"}"
  val="${val%\'}"
  val="${val#\'}"
  echo "$val"
}

check_port_in_use() {
  local host="$1"
  local port="$2"
  "$PYTHON_BIN" -c "
import socket, sys
s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
s.settimeout(1.0)
res = s.connect_ex(('$host', int('$port')))
s.close()
sys.exit(0 if res == 0 else 1)
" 2>/dev/null
}

wait_for_http() {
  local url="$1"
  local timeout_secs="$2"
  local pid="$3"
  local elapsed=0

  while [ "$elapsed" -lt "$timeout_secs" ]; do
    if ! is_pid_running "$pid"; then
      return 2
    fi
    if "$PYTHON_BIN" -c "
import urllib.request, sys
try:
    with urllib.request.urlopen('$url', timeout=2) as r:
        sys.exit(0 if r.status < 500 else 1)
except Exception:
    sys.exit(1)
" 2>/dev/null; then
      return 0
    fi
    sleep 1
    elapsed=$((elapsed + 1))
  done
  return 1
}

info "Starting APPZEON Project Management Platform..."

# 1. Check duplicate instances via PID files
mkdir -p "$RUN_DIR"
if [ -f "$BACKEND_PID_FILE" ]; then
  existing_backend_pid="$(cat "$BACKEND_PID_FILE")"
  if is_pid_running "$existing_backend_pid"; then
    err "Backend is already running (PID $existing_backend_pid). Run ./stop.sh first."
    exit 1
  else
    warn "Removing stale backend PID file."
    rm -f "$BACKEND_PID_FILE"
  fi
fi

if [ -f "$FRONTEND_PID_FILE" ]; then
  existing_frontend_pid="$(cat "$FRONTEND_PID_FILE")"
  if is_pid_running "$existing_frontend_pid"; then
    err "Frontend is already running (PID $existing_frontend_pid). Run ./stop.sh first."
    exit 1
  else
    warn "Removing stale frontend PID file."
    rm -f "$FRONTEND_PID_FILE"
  fi
fi

# 2. Check environment configuration files (never print secret values)
ROOT_ENV_FILE="$SCRIPT_DIR/.env"
FRONTEND_ENV_FILE="$FRONTEND_DIR/.env.local"

if [ ! -f "$ROOT_ENV_FILE" ]; then
  err "Missing $ROOT_ENV_FILE. Copy .env.example to .env and configure it before starting."
  exit 1
fi

for required_var in DATABASE_URL KEYCLOAK_SERVER_URL KEYCLOAK_REALM KEYCLOAK_CLIENT_ID KEYCLOAK_AUDIENCE; do
  val="$(read_env_value "$ROOT_ENV_FILE" "$required_var")"
  if [ -z "$val" ]; then
    err "Required environment variable '$required_var' is missing or empty in .env."
    exit 1
  fi
done
ok "Root .env configuration verified."

if [ ! -f "$FRONTEND_ENV_FILE" ]; then
  err "Missing $FRONTEND_ENV_FILE. Copy frontend/.env.example to frontend/.env.local before starting."
  exit 1
fi
ok "Frontend .env.local configuration verified."

# Read optional ports from .env without printing secrets
env_backend_port="$(read_env_value "$ROOT_ENV_FILE" "BACKEND_PORT")"
if [ -n "$env_backend_port" ]; then
  BACKEND_PORT="$env_backend_port"
fi
postgres_port="$(read_env_value "$ROOT_ENV_FILE" "POSTGRES_PORT")"
postgres_port="${postgres_port:-5432}"
keycloak_port="$(read_env_value "$ROOT_ENV_FILE" "KEYCLOAK_PORT")"
keycloak_port="${keycloak_port:-8080}"

# 3. Verify backend Python virtual environment & dependencies
if [ -x "$BACKEND_DIR/.venv/Scripts/python.exe" ]; then
  PYTHON_BIN="$BACKEND_DIR/.venv/Scripts/python.exe"
elif [ -x "$BACKEND_DIR/.venv/bin/python" ]; then
  PYTHON_BIN="$BACKEND_DIR/.venv/bin/python"
else
  err "Backend virtual environment not found in backend/.venv. Create it and run: pip install -r backend/requirements.txt"
  exit 1
fi

if ! "$PYTHON_BIN" -c "import fastapi, uvicorn, sqlalchemy, alembic, pydantic_settings, jwt, psycopg2" 2>/dev/null; then
  err "Backend Python dependencies are missing or incomplete. Run: pip install -r backend/requirements.txt"
  exit 1
fi
ok "Backend Python environment and dependencies verified."

# 4. Verify frontend Node/npm and lockfile dependencies
if ! command -v node >/dev/null 2>&1 || ! command -v npm >/dev/null 2>&1; then
  err "Node.js and npm are required but were not found on PATH."
  exit 1
fi

if [ ! -f "$FRONTEND_DIR/package-lock.json" ]; then
  err "Missing frontend/package-lock.json."
  exit 1
fi

if [ ! -d "$FRONTEND_DIR/node_modules" ] || [ ! -d "$FRONTEND_DIR/node_modules/next" ]; then
  err "Frontend dependencies are not installed. Run: cd frontend && npm ci"
  exit 1
fi
ok "Frontend Node.js environment and dependencies verified."

# 5. Check for port conflicts
if check_port_in_use "$BACKEND_HOST" "$BACKEND_PORT"; then
  err "Port $BACKEND_PORT is already in use by another process. Stop it or run ./stop.sh."
  exit 1
fi

if check_port_in_use "127.0.0.1" "$FRONTEND_PORT"; then
  err "Port $FRONTEND_PORT is already in use by another process. Stop it or run ./stop.sh."
  exit 1
fi

# 6. Check infrastructure availability (PostgreSQL & Keycloak)
if ! check_port_in_use "127.0.0.1" "$postgres_port"; then
  err "PostgreSQL is not reachable on localhost:$postgres_port. Start infrastructure first with: docker compose up -d"
  exit 1
fi
ok "PostgreSQL is reachable on localhost:$postgres_port."

if ! check_port_in_use "127.0.0.1" "$keycloak_port"; then
  err "Keycloak is not reachable on localhost:$keycloak_port. Start infrastructure first with: docker compose up -d"
  exit 1
fi
ok "Keycloak is reachable on localhost:$keycloak_port."

# 7. Start FastAPI Backend
info "Starting FastAPI backend on http://127.0.0.1:$BACKEND_PORT ..."
BACKEND_PID="$(spawn_detached "$BACKEND_DIR" "$BACKEND_LOG_FILE" "$PYTHON_BIN" -m uvicorn main:app --host "$BACKEND_HOST" --port "$BACKEND_PORT")"
echo "$BACKEND_PID" >"$BACKEND_PID_FILE"

set +e
wait_for_http "http://127.0.0.1:${BACKEND_PORT}/health" 20 "$BACKEND_PID"
backend_ready=$?
set -e

if [ "$backend_ready" -ne 0 ]; then
  err "FastAPI backend failed to start or become healthy."
  if [ -f "$BACKEND_LOG_FILE" ]; then
    err "Last 15 lines of backend.log:"
    tail -n 15 "$BACKEND_LOG_FILE" >&2 || true
  fi
  cleanup_partial_startup
  exit 1
fi
ok "FastAPI backend is running (PID $BACKEND_PID) -> http://127.0.0.1:$BACKEND_PORT"

# 8. Start Next.js Frontend
info "Starting Next.js frontend on http://localhost:$FRONTEND_PORT ..."
NPM_CMD="npm"
if is_windows_shell && command -v npm.cmd >/dev/null 2>&1; then
  NPM_CMD="npm.cmd"
fi
FRONTEND_PID="$(spawn_detached "$FRONTEND_DIR" "$FRONTEND_LOG_FILE" "$NPM_CMD" run dev -- --port "$FRONTEND_PORT")"
echo "$FRONTEND_PID" >"$FRONTEND_PID_FILE"

set +e
wait_for_http "http://127.0.0.1:${FRONTEND_PORT}" 30 "$FRONTEND_PID"
frontend_ready=$?
set -e

if [ "$frontend_ready" -ne 0 ]; then
  err "Next.js frontend failed to start or become ready."
  if [ -f "$FRONTEND_LOG_FILE" ]; then
    err "Last 15 lines of frontend.log:"
    tail -n 15 "$FRONTEND_LOG_FILE" >&2 || true
  fi
  cleanup_partial_startup
  exit 1
fi
ok "Next.js frontend is running (PID $FRONTEND_PID) -> http://localhost:$FRONTEND_PORT"

printf '\n'
printf 'APPZEON started successfully!\n'
printf '  Frontend : http://localhost:%s\n' "$FRONTEND_PORT"
printf '  Backend  : http://127.0.0.1:%s\n' "$BACKEND_PORT"
printf '  Swagger  : http://127.0.0.1:%s/docs\n' "$BACKEND_PORT"
printf '  Logs     : %s\n' "$RUN_DIR"
printf '  Stop     : ./stop.sh\n'
