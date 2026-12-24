#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
RUN_DIR="$SCRIPT_DIR/.appzeon-run"

BACKEND_PID_FILE="$RUN_DIR/backend.pid"
FRONTEND_PID_FILE="$RUN_DIR/frontend.pid"

info() {
  printf '[INFO] %s\n' "$1"
}

ok() {
  printf '[OK]   %s\n' "$1"
}

warn() {
  printf '[WARN] %s\n' "$1"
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

stop_service() {
  local name="$1"
  local pid_file="$2"

  if [ ! -f "$pid_file" ]; then
    info "$name is not running (no PID file)."
    return 0
  fi

  local pid
  pid="$(cat "$pid_file")"

  if [ -z "$pid" ] || ! is_pid_running "$pid"; then
    warn "$name PID file was stale (PID ${pid:-unknown} not running). Cleaning up."
    rm -f "$pid_file"
    return 0
  fi

  info "Stopping $name (PID $pid)..."

  if is_windows_shell && command -v taskkill >/dev/null 2>&1; then
    taskkill //PID "$pid" //T >/dev/null 2>&1 || true
    local waited=0
    while is_pid_running "$pid" && [ "$waited" -lt 10 ]; do
      sleep 0.5
      waited=$((waited + 1))
    done
    if is_pid_running "$pid"; then
      taskkill //PID "$pid" //T //F >/dev/null 2>&1 || true
    fi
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
      warn "$name did not exit gracefully; forcing termination..."
      if command -v pkill >/dev/null 2>&1; then
        pkill -KILL -P "$pid" >/dev/null 2>&1 || true
      fi
      kill -KILL "$pid" >/dev/null 2>&1 || true
    fi
  fi

  rm -f "$pid_file"
  ok "$name stopped."
}

info "Stopping APPZEON services..."
stop_service "Frontend" "$FRONTEND_PID_FILE"
stop_service "Backend" "$BACKEND_PID_FILE"
ok "APPZEON shutdown complete."
