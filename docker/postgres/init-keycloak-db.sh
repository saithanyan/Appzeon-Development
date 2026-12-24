#!/bin/sh
set -eu

KC_DB="${KEYCLOAK_DB:-keycloak_db}"
KC_USER="${KEYCLOAK_DB_USER:-keycloak_user}"
KC_PASS="${KEYCLOAK_DB_PASSWORD:-}"

if [ -z "$KC_PASS" ]; then
  echo "KEYCLOAK_DB_PASSWORD is not set; cannot initialize Keycloak database." >&2
  exit 1
fi

psql -v ON_ERROR_STOP=1 \
  --username "$POSTGRES_USER" \
  --dbname "$POSTGRES_DB" \
  -v kc_user="$KC_USER" \
  -v kc_pass="$KC_PASS" \
  -v kc_db="$KC_DB" <<'EOSQL'
SELECT format('CREATE USER %I WITH PASSWORD %L', :'kc_user', :'kc_pass')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = :'kc_user')\gexec

SELECT format('CREATE DATABASE %I OWNER %I', :'kc_db', :'kc_user')
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = :'kc_db')\gexec

SELECT format('GRANT ALL PRIVILEGES ON DATABASE %I TO %I', :'kc_db', :'kc_user')\gexec
EOSQL
