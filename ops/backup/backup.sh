#!/bin/sh
# Nightly dump: pg_dump, age encrypt, one PutObject to S3. Runs inside the backup image
# Never add set -x here, DATABASE_URL holds the password
set -eu

: "${DATABASE_URL:?DATABASE_URL is not set}"
: "${BACKUP_AGE_RECIPIENT:?BACKUP_AGE_RECIPIENT is not set}"
: "${BACKUP_DEST:?BACKUP_DEST is not set}"

# a hung connection must not block the next Railway run
export PGCONNECT_TIMEOUT=10

stamp=$(date -u +%Y-%m-%dT%H%M%SZ)
name="mingling-$stamp.dump.age"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

ping() {
  # healthchecks is optional and a ping must never fail the backup
  if [ -n "${BACKUP_HEALTHCHECK_URL:-}" ]; then
    curl -fsS -m 10 --retry 3 -o /dev/null "$BACKUP_HEALTHCHECK_URL$1" || true
  fi
}

fail() {
  echo "backup failed: $1" >&2
  ping /fail
  exit 1
}

ping /start

# the timeout keeps one stuck run from blocking the schedule
timeout 900 pg_dump --format=custom --no-owner --no-privileges --file="$work/db.dump" "$DATABASE_URL" || fail pg_dump

age --recipient "$BACKUP_AGE_RECIPIENT" --output "$work/$name" "$work/db.dump" || fail encrypt
rm "$work/db.dump"

# no check and no head flags come from the image env, so this is one PutObject
timeout 900 rclone copyto --no-check-dest --contimeout 15s --timeout 60s "$work/$name" "$BACKUP_DEST/$name" || fail upload

echo "backup uploaded: $name ($(wc -c < "$work/$name") bytes)"
ping ""
