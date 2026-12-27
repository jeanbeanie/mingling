#!/usr/bin/env bash
# Back up a seeded scratch database, restore it and read the marker row back
# Expects the mingling-backup image and only touches its own throwaway containers
# usage: TMPDIR=<scratch dir> bash ops/backup/round-trip.sh
set -euo pipefail

here=$(cd "$(dirname "$0")" && pwd)
image=mingling-backup

# pid in the names so two runs never clash
net="mingling-backup-check-$$-net"
src="mingling-backup-check-$$-src"
work=$(mktemp -d)

cleanup() {
  docker rm -f "$src" >/dev/null 2>&1 || true
  docker network rm "$net" >/dev/null 2>&1 || true
  rm -rf "$work"
}
trap cleanup EXIT

if ! docker image inspect "$image" >/dev/null 2>&1; then
  echo "round trip: image $image not found, build Dockerfile.backup first" >&2
  exit 1
fi

# the image user is postgres (uid 70), so it needs to traverse and write here
chmod 755 "$work"
key="$work/key.txt"
out="$work/out"
mkdir "$out"
chmod 777 "$out"

docker network create "$net" >/dev/null

docker run --rm --entrypoint age-keygen "$image" >"$key"
chmod 644 "$key"
recipient=$(docker run --rm -v "$key:/key.txt:ro" --entrypoint age-keygen "$image" -y /key.txt)

wait_ready() {
  local name=$1
  for _ in $(seq 1 60); do
    if docker exec "$name" pg_isready -h 127.0.0.1 -U check -d check >/dev/null 2>&1; then
      return 0
    fi
    sleep 1
  done
  echo "round trip: $name did not start" >&2
  exit 1
}

docker run -d --name "$src" --network "$net" \
  -e POSTGRES_USER=check -e POSTGRES_PASSWORD=check -e POSTGRES_DB=check \
  postgis/postgis:17-3.5 >/dev/null
wait_ready "$src"

docker exec -i "$src" psql -X -v ON_ERROR_STOP=1 -U check -d check >/dev/null <<'SQL'
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE TABLE backup_marker (note text, spot geography(Point, 4326));
INSERT INTO backup_marker VALUES ('round trip', ST_MakePoint(-104.99, 39.74));
SQL

docker run --rm --network "$net" \
  -e DATABASE_URL="postgres://check:check@$src:5432/check" \
  -e BACKUP_AGE_RECIPIENT="$recipient" \
  -e BACKUP_DEST=/out \
  -v "$out:/out" \
  "$image"

mapfile -t dumps < <(find "$out" -maxdepth 1 -name 'mingling-*.dump.age')
if [ "${#dumps[@]}" -ne 1 ]; then
  echo "round trip: expected one dump, found ${#dumps[@]}" >&2
  exit 1
fi
dump=${dumps[0]}

header=$(head -c 21 "$dump")
if [ "$header" != "age-encryption.org/v1" ]; then
  echo "round trip: dump is not age encrypted" >&2
  exit 1
fi

got=$("$here/restore-check.sh" "$dump" "$key" "SELECT note || ' ' || ST_AsText(spot::geometry) FROM backup_marker")
if [ "$got" != "round trip POINT(-104.99 39.74)" ]; then
  echo "round trip: marker row came back as: $got" >&2
  exit 1
fi
echo "round trip: marker row restored"

# a wrong password must stop the run before any file is written
fail_out="$work/out-fail"
fail_log="$work/fail.log"
mkdir "$fail_out"
chmod 777 "$fail_out"

if docker run --rm --network "$net" \
  -e DATABASE_URL="postgres://check:wrong@$src:5432/check" \
  -e BACKUP_AGE_RECIPIENT="$recipient" \
  -e BACKUP_DEST=/out \
  -v "$fail_out:/out" \
  "$image" >"$fail_log" 2>&1; then
  echo "round trip: failure case exited zero" >&2
  exit 1
fi

# only the step line is echoed, pg_dump's own text would trip the grep
grep -F 'backup failed: pg_dump' "$fail_log" || {
  echo "round trip: failure case did not stop at pg_dump" >&2
  exit 1
}

if [ -n "$(find "$fail_out" -mindepth 1 -print -quit)" ]; then
  echo "round trip: failure case wrote a file" >&2
  exit 1
fi
echo "round trip: failure case exits non zero and writes no file"

echo "round trip ok"
