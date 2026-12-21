#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
umask 077
if [ ! -f .env ]; then
  password=$(openssl rand -hex 24)
  sed "s/^POSTGRES_PASSWORD=.*/POSTGRES_PASSWORD=$password/" .env.example > .env
fi
docker compose up --build -d --wait
docker compose ps
echo '新都课堂 http://127.0.0.1:2020'
