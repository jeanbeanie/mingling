#!/usr/bin/env bash
# Restore an encrypted dump into a throwaway PostGIS container and print a check query
# usage: restore-check.sh <encrypted dump> <age identity file> [check sql]
# RESTORE_REPEAT=1 also restores again into the same database and wants a refusal
set -euo pipefail

if [ "$#" -lt 2 ]; then
  echo "usage: restore-check.sh <encrypted dump> <age identity file> [check sql]" >&2
  exit 1
fi

dump_path=$1
identity_path=$2
sql=${3:-}

# a typo here would otherwise make docker create an empty folder with that name
for file in "$dump_path" "$identity_path"; do
  if [ ! -f "$file" ]; then
    echo "restore-check: file not found: $file" >&2
    exit 1
  fi
done

# docker -v needs absolute paths
dump="$(cd "$(dirname "$dump_path")" && pwd)/$(basename "$dump_path")"
identity="$(cd "$(dirname "$identity_path")" && pwd)/$(basename "$identity_path")"

if [ -z "$sql" ]; then
  sql="SELECT name FROM schema_migrations ORDER BY name; SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename;"
fi

# pid in the names so two runs never clash
net="mingling-backup-check-$$-net"
db="mingling-backup-check-$$-db"

cleanup() {
  # -v also drops the anonymous volume, it holds a full copy of the database
  docker rm -fv "$db" >/dev/null 2>&1 || true
  docker network rm "$net" >/dev/null 2>&1 || true
}
trap cleanup EXIT

docker network create "$net" >/dev/null
docker run -d --name "$db" --network "$net" \
  -e POSTGRES_USER=check -e POSTGRES_PASSWORD=check -e POSTGRES_DB=check \
  postgis/postgis:17-3.5 >/dev/null

# TCP only answers after the init scripts finish, the socket answers too early
ready=0
for _ in $(seq 1 60); do
  if docker exec "$db" pg_isready -h 127.0.0.1 -U check -d check >/dev/null 2>&1; then
    ready=1
    break
  fi
  sleep 1
done
if [ "$ready" != 1 ]; then
  echo "restore-check: database did not start" >&2
  exit 1
fi

# a fresh database from template1 has no extensions, the dump brings them back
docker exec "$db" psql -X -v ON_ERROR_STOP=1 -U check -d check -c 'CREATE DATABASE restored' >/dev/null

# the image runs as uid 70, so run it as the host user to read a 0600 key
restore_into() {
  docker run --rm --network "$net" --user "$(id -u):$(id -g)" \
    -v "$dump:/in/dump.age:ro" \
    -v "$identity:/in/identity.txt:ro" \
    --entrypoint /usr/local/bin/restore.sh \
    mingling-backup /in/dump.age /in/identity.txt "postgres://check:check@$db:5432/restored"
}

restore_into >/dev/null

docker exec "$db" psql -X -tA -v ON_ERROR_STOP=1 -U check -d restored -c "$sql"

if [ "${RESTORE_REPEAT:-}" = 1 ]; then
  # a second restore into the same database must stop on "already exists"
  if repeat_out=$(restore_into 2>&1); then
    echo "restore-check: second restore into the same database was accepted" >&2
    exit 1
  fi
  if ! grep -q 'already exists' <<<"$repeat_out"; then
    echo "restore-check: second restore stopped for another reason" >&2
    printf '%s\n' "$repeat_out" >&2
    exit 1
  fi
  echo "restore-check: second restore refused" >&2
fi
