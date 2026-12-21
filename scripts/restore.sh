#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
if [ "$#" != 2 ] || [ "$2" != "--replace" ] || [ ! -s "$1" ]; then
  echo '用法 sh scripts/restore.sh backups/scms-....dump --replace' >&2
  exit 2
fi
docker compose up -d --wait db
docker compose exec -T db pg_restore -l < "$1" >/dev/null
docker compose stop server
echo '备份当前数据库'
sh scripts/backup.sh
# 只接受本系统可信归档，单事务替换专用库；恢复失败时保持停服。
docker compose exec -T db pg_restore --single-transaction --exit-on-error --clean --if-exists --no-owner --no-privileges -U scms -d scms < "$1"
docker compose exec -T db psql -v ON_ERROR_STOP=1 -U scms -d scms -c 'DELETE FROM sessions'
docker compose up -d --wait server
