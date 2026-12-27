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
  # -v also drops the anonymous volume, it holds a full copy of the database
  docker rm -fv "$src" >/dev/null 2>&1 || true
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

# key made as the host user with age-keygen -o, so it is 0600 like the owner's key
# -pq=false gives the classic key type the owner's host makes, the image defaults to a post quantum one
me="$(id -u):$(id -g)"
docker network create "$net" >/dev/null
docker run --rm --user "$me" -v "$work:/work" --entrypoint age-keygen "$image" -pq=false -o /work/key.txt

key_mode=$(stat -c %a "$key")
if [ "$key_mode" != 600 ]; then
  echo "round trip: key mode is $key_mode, expected 600" >&2
  exit 1
fi
recipient=$(docker run --rm --user "$me" -v "$key:/key.txt:ro" --entrypoint age-keygen "$image" -y /key.txt)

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

good_url="postgres://check:check@$src:5432/check"

docker run --rm --network "$net" \
  -e DATABASE_URL="$good_url" \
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

# the repeat restore must be refused, a failed restore has to be loud and exit non zero
if ! got=$(RESTORE_REPEAT=1 "$here/restore-check.sh" "$dump" "$key" "SELECT note || ' ' || ST_AsText(spot::geometry) FROM backup_marker"); then
  echo "round trip: restore check failed or the second restore was accepted" >&2
  exit 1
fi
if [ "$got" != "round trip POINT(-104.99 39.74)" ]; then
  echo "round trip: marker row came back as: $got" >&2
  exit 1
fi
echo "round trip: marker row restored"

# one backup run that must stop at a step, and nothing may land in its folder
expect_stop() {
  local name=$1 step=$2 folder=$3
  shift 3
  local log="$work/$name.log"
  if docker run --rm --network "$net" "$@" "$image" >"$log" 2>&1; then
    echo "round trip: $name exited zero" >&2
    exit 1
  fi
  # only the step line is echoed, the tool's own text would trip the grep
  if ! grep -F "backup failed: $step" "$log"; then
    echo "round trip: $name did not stop at $step" >&2
    exit 1
  fi
  if [ -n "$(find "$folder" -mindepth 1 -print -quit)" ]; then
    echo "round trip: $name wrote a file" >&2
    exit 1
  fi
  echo "round trip: $name exits non zero and writes no file"
}

# a wrong password must stop at pg_dump before any file is written
fail_out="$work/out-fail"
mkdir "$fail_out"
chmod 777 "$fail_out"
expect_stop "wrong password" pg_dump "$fail_out" \
  -e DATABASE_URL="postgres://check:wrong@$src:5432/check" \
  -e BACKUP_AGE_RECIPIENT="$recipient" \
  -e BACKUP_DEST=/out \
  -v "$fail_out:/out"

# a bad recipient must stop at encrypt, the database itself is fine
enc_out="$work/out-enc"
mkdir "$enc_out"
chmod 777 "$enc_out"
expect_stop "bad recipient" encrypt "$enc_out" \
  -e DATABASE_URL="$good_url" \
  -e BACKUP_AGE_RECIPIENT=not-a-key \
  -e BACKUP_DEST=/out \
  -v "$enc_out:/out"

# mode 555 gives the image user no write bit, so the upload has to fail
ro_out="$work/out-ro"
mkdir "$ro_out"
chmod 555 "$ro_out"
expect_stop "unwritable destination" upload "$ro_out" \
  -e DATABASE_URL="$good_url" \
  -e BACKUP_AGE_RECIPIENT="$recipient" \
  -e BACKUP_DEST=/out-ro \
  -v "$ro_out:/out-ro"

echo "round trip ok"
