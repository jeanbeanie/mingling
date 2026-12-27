#!/bin/sh
# Decrypt a dump and restore it into a database. Runs inside the backup image
# usage: restore.sh <encrypted dump> <age identity file> <target database url>
set -eu

dump=${1:?usage: restore.sh <encrypted dump> <age identity file> <target database url>}
identity=${2:?identity file is required}
target=${3:?target database url is required}

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

age --decrypt --identity "$identity" --output "$work/db.dump" "$dump"

# stop at the first error instead of carrying on, pg_restore exits non zero either way
pg_restore --no-owner --no-privileges --exit-on-error --dbname="$target" "$work/db.dump"
