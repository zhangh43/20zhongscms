#!/usr/bin/env bash
# Usage: bash scripts/deploy-ssh.sh user@host /remote/project /local/private-key
set -euo pipefail
cd "$(dirname "$0")/.."
host=${1:?需要 SSH 地址}
project=${2:?需要远端项目路径}
key=${3:?需要本地 SSH 密钥路径}
[[ $project =~ ^/[a-zA-Z0-9_./-]+$ && $host != -* ]] || exit 2
remote=(ssh -T -i "$key" -o IdentitiesOnly=yes -o BatchMode=yes -o StrictHostKeyChecking=yes
        -o ConnectTimeout=10 -o ServerAliveInterval=20 -o ServerAliveCountMax=6 "$host")

transfer_image() {
  local image=$1 platform
  if ! docker info >/dev/null 2>&1; then
    echo "本机 Docker 不可用。请启动 Docker Desktop 后重新执行，才能通过 SSH 传输 ${image}。" >&2
    return 1
  fi
  platform=$("${remote[@]}" "sudo -n docker version --format '{{.Server.Os}}/{{.Server.Arch}}'")
  case "$platform" in
    linux/amd64|linux/arm64) ;;
    *) echo "未识别的目标架构 $platform" >&2; return 1 ;;
  esac
  echo "使用本机 Docker 下载 $platform 版本的 $image"
  docker pull --platform "$platform" "$image"
  echo "正在通过 SSH 传输 $image"
  docker image save --platform "$platform" "$image" | gzip -1 |
    "${remote[@]}" 'sudo -n docker image load'
}

sent_postgres=0
sent_node=0
while true; do
  if "${remote[@]}" "cd '$project' && bash -s" < scripts/start-ubuntu.sh; then
    exit 0
  else
    status=$?
  fi
  case $status in
    71) [[ $sent_postgres == 0 ]] || exit 71
        transfer_image postgres:17-bookworm
        sent_postgres=1 ;;
    72) [[ $sent_node == 0 ]] || exit 72
        transfer_image node:24-bookworm-slim
        sent_node=1 ;;
    *) exit "$status" ;;
  esac
done
