#!/bin/sh
set -eu
umask 077
cd "$(dirname "$0")/.."
mkdir -p backups
out="backups/scms-$(date +%Y%m%d-%H%M%S)-$$.dump"
trap 'rm -f "$out.tmp"' EXIT
docker compose exec -T db pg_dump -U scms -d scms --format=custom --no-owner > "$out.tmp"
docker compose exec -T db pg_restore -l < "$out.tmp" >/dev/null
mv "$out.tmp" "$out"
echo "$out"
