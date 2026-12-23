#!/usr/bin/env bash
# No real Docker or network calls.
set -euo pipefail
cd "$(dirname "$0")/.."
source scripts/start-ubuntu.sh
export fixture
fixture=$(mktemp -d)
trap 'rm -rf "$fixture"' EXIT
image=postgres:17-bookworm
sudo() {
  echo "$*" >> "$fixture/calls"
  case $* in
    *'image inspect'*) [[ -e $fixture/cached ]] ;;
    *'docker pull '*) [[ $* == *"$ok_registry/"* ]] ;;
    *'docker image tag '*) touch "$fixture/cached" ;;
    *) return 1 ;;
  esac
}
ok_registry=mirror.ccs.tencentyun.com
ensure_image "$image"
grep -q "image tag $ok_registry/library/$image $image$" "$fixture/calls"
ensure_image "$image"
[[ $(grep -c 'docker pull' "$fixture/calls") == 1 ]]
rm "$fixture/cached"
ok_registry=public.ecr.aws
ensure_image "$image"
grep -q "image tag $ok_registry/docker/library/$image $image$" "$fixture/calls"
rm "$fixture/cached"
ok_registry=unreachable
if ensure_image "$image"; then exit 1; fi
[[ ! -e $fixture/cached ]]

cat > "$fixture/ssh" <<'MOCK'
#!/bin/bash
set -eu
case "$*" in
  *'docker version'*) echo linux/amd64 ;;
  *'docker image load'*) gzip -dc >> "$fixture/received" ;;
  *'bash -s'*)
    cat >/dev/null
    if [[ -n ${fail_ssh:-} ]]; then exit 255; fi
    grep -q 'postgres:17-bookworm' "$fixture/received" || exit 71
    grep -q 'node:24-bookworm-slim' "$fixture/received" || exit 72 ;;
  *) exit 90 ;;
esac
MOCK
cat > "$fixture/docker" <<'MOCK'
#!/bin/bash
set -eu
echo "$*" >> "$fixture/local-calls"
case "$*" in
  info|'pull --platform linux/amd64 '*) exit 0 ;;
  'image save --platform linux/amd64 '*) echo "$5" ;;
  *) exit 91 ;;
esac
MOCK
touch "$fixture/received"
chmod +x "$fixture/docker" "$fixture/ssh"
export PATH="$fixture:$PATH"
bash scripts/deploy-ssh.sh test-host /tmp/project dummy-key
[[ $(wc -l <"$fixture/received") -eq 2 ]]
if fail_ssh=1 bash scripts/deploy-ssh.sh test-host /tmp/project dummy-key; then exit 1; else [[ $? == 255 ]]; fi
[[ $(grep -c 'pull --platform' "$fixture/local-calls") == 2 ]]
echo 'PASS: cached image, Tencent, ECR, failed pull, architecture-aware transfer, SSH refusal'
