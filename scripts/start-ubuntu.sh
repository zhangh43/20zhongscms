#!/usr/bin/env bash
# Run via SSH from the existing project directory. No repository upload required.
set -euo pipefail

has_candidates() {
  local package candidate
  for package in "$@"; do
    candidate=$(LC_ALL=C apt-cache policy "$package" 2>/dev/null | awk '$1 == "Candidate:" {print $2}') || return 1
    [[ -n "$candidate" && "$candidate" != '(none)' ]] || return 1
  done
}

installed() {
  dpkg-query -W -f='${Status}' "$1" 2>/dev/null | grep -qx 'install ok installed'
}

install_engine() {
  local -a packages=(ca-certificates curl openssl)
  local -a ubuntu=(docker.io docker-compose-v2)
  local -a ce=(docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin)
  local repo=https://download.docker.com/linux/ubuntu
  local -a apt=(sudo -n env DEBIAN_FRONTEND=noninteractive apt-get)
  "${apt[@]}" update
  if installed docker.io; then
    packages+=(docker-compose-v2)
    if has_candidates docker-buildx; then packages+=(docker-buildx); fi
  elif installed docker-ce; then
    packages+=(docker-compose-plugin docker-buildx-plugin)
  elif has_candidates "${ubuntu[@]}"; then
    packages+=("${ubuntu[@]}")
    if has_candidates docker-buildx; then packages+=(docker-buildx); fi
  else
    if ! has_candidates "${ce[@]}"; then
      "${apt[@]}" install -y --no-remove ca-certificates curl
      sudo -n install -m 0755 -d /etc/apt/keyrings
      if [[ ! -e /etc/apt/sources.list.d/docker.sources && ! -e /etc/apt/sources.list.d/docker.list ]]; then
        curl -fsSL --max-time 45 "$repo/gpg" | sudo -n tee /etc/apt/keyrings/docker.asc >/dev/null
        sudo -n chmod 0644 /etc/apt/keyrings/docker.asc
        printf 'Types: deb\nURIs: %s\nSuites: %s\nComponents: stable\nArchitectures: %s\nSigned-By: /etc/apt/keyrings/docker.asc\n' \
          "$repo" "${UBUNTU_CODENAME:-$VERSION_CODENAME}" "$(dpkg --print-architecture)" |
          sudo -n tee /etc/apt/sources.list.d/docker.sources >/dev/null
        sudo -n chmod 0644 /etc/apt/sources.list.d/docker.sources
      fi
      "${apt[@]}" update
    fi
    packages+=("${ce[@]}")
  fi
  if ! has_candidates "${packages[@]}"; then
    echo '没有找到完整可安装的 Docker 和 Compose 软件包。请核对下列系统版本、架构和 APT 候选版本。' >&2
    dpkg --print-architecture >&2
    LC_ALL=C apt-cache policy "${ubuntu[@]}" docker-buildx "${ce[@]}" >&2 || true
    return 1
  fi
  echo "即将安装 ${packages[*]}"
  "${apt[@]}" --simulate install --no-remove "${packages[@]}" || return 1
  "${apt[@]}" install -y --no-remove "${packages[@]}"
}

# Populate the local image store without changing daemon.json or restarting Docker.
ensure_image() {
  local image=$1 registry ref
  if sudo -n docker image inspect "$image" >/dev/null 2>&1; then
    echo "使用本地镜像 $image"
    return 0
  fi
  for registry in mirror.ccs.tencentyun.com/library public.ecr.aws/docker/library docker.io/library; do
    ref="$registry/$image"
    echo "尝试拉取 $ref"
    if sudo -n timeout --kill-after=15s 240s docker pull "$ref"; then
      if [[ $registry != docker.io/library ]]; then
        sudo -n docker image tag "$ref" "$image" || return 1
      fi
      sudo -n docker image inspect "$image" >/dev/null || return 1
      return 0
    fi
  done
  echo "服务器未能下载 ${image}，将尝试从部署端传输。" >&2
  return 1
}

start_scms() {
  source /etc/os-release
  [[ "$ID" == ubuntu ]] || { echo '此安装脚本仅适用于 Ubuntu。' >&2; return 1; }
  printf '主机 %s，系统 %s，目录 %s\n' "$(hostname)" "$PRETTY_NAME" "$PWD"
  for f in Dockerfile compose.yaml .env.example package-lock.json 20_logo.png tests/live.js; do
    [[ -s "$f" ]] || { echo "项目缺少 ${f}，请核对目录及版本。" >&2; return 1; }
  done
  sudo -n true || { echo '当前用户没有免密 sudo 权限。' >&2; return 1; }
  if ! sudo -n docker compose version >/dev/null 2>&1 ||
     ! command -v curl >/dev/null || ! command -v openssl >/dev/null; then
    install_engine
  fi
  if ! sudo -n docker info >/dev/null 2>&1; then
    sudo -n systemctl enable --now docker
  fi
  local -a dc=(sudo -n docker compose)
  "${dc[@]}" version
  if [[ ! -e .env ]]; then
    (umask 077; set -C; password=$(openssl rand -hex 24)
      sed "s/^POSTGRES_PASSWORD=.*/POSTGRES_PASSWORD=$password/" .env.example >.env)
  fi
  "${dc[@]}" config -q
  if [[ -n "$(ss -H -ltn 'sport = :2020')" && -z "$("${dc[@]}" ps -q server)" ]]; then
    echo '2020 端口已被其他服务占用，未停止该服务。' >&2
    return 1
  fi
  # Exit codes 71/72 let the SSH wrapper transfer only the missing image.
  ensure_image postgres:17-bookworm || return 71
  ensure_image node:24-bookworm-slim || return 72
  if ! "${dc[@]}" up -d --build --pull never --wait --wait-timeout 180; then
    "${dc[@]}" ps -a
    "${dc[@]}" logs --tail 40 server db
    return 1
  fi
  "${dc[@]}" ps
  "${dc[@]}" exec -T db pg_isready -U scms -d scms
  "${dc[@]}" exec -T server node --input-type=module <tests/live.js
  curl --noproxy '*' -fsS --max-time 10 http://127.0.0.1:2020/api/health | grep -q '"ok":true'
  echo '服务器本机 127.0.0.1:2020 健康检查通过。'
}

if [[ ${BASH_SOURCE[0]:-$0} == "$0" ]]; then start_scms; fi
