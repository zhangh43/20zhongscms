#!/usr/bin/env bash
# Package-selection regression tests. Never use real sudo, apt, or the network.
set -euo pipefail
source "$(dirname "$0")/../scripts/start-ubuntu.sh"
UBUNTU_CODENAME=jammy
engine=''
available=''
simulate=0
calls=$(mktemp)
trap 'rm -f "$calls"' EXIT

dpkg-query() { [[ "$3" == "$engine" ]] && echo 'install ok installed'; }
dpkg() { echo amd64; }
curl() { echo mock-key; }
apt-cache() {
  if [[ $1 == show ]]; then return 0; fi
  [[ $1 == policy ]] || return 1
  case " $available " in
    *" $2 "*) printf '%s:\n  Candidate: 2:1.0-1\n' "$2" ;;
    *' no-index '*) return 0 ;;
    *) printf '%s:\n  Candidate: (none)\n' "$2" ;;
  esac
}
sudo() {
  echo "$*" >> "$calls"
  case "$*" in
    *'--simulate install'*) return "$simulate" ;;
    *'tee '*) cat >/dev/null ;;
  esac
}

base='ca-certificates curl openssl'
ubuntu='docker.io docker-compose-v2'
ce='docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin'

# APT knows the name docker-ce but has no candidate for it.
available="$base $ubuntu"
apt-cache show docker-ce
if has_candidates docker-ce; then exit 1; fi
install_engine
grep -q "install -y --no-remove $base $ubuntu$" "$calls"
! grep -q 'docker-ce' "$calls" || exit 1

: > "$calls"
available="$base $ce"
install_engine
grep -q "install -y --no-remove $base $ce$" "$calls"

: > "$calls"
available="$base no-index docker-ce docker-ce-cli"
if install_engine 2>/dev/null; then exit 1; fi
if grep -q 'install -y .*docker-ce' "$calls"; then exit 1; fi

: > "$calls"
engine=docker.io
available="$base $ubuntu docker-buildx $ce"
install_engine
grep -q "install -y --no-remove $base docker-compose-v2 docker-buildx$" "$calls"

: > "$calls"
engine=docker-ce
install_engine
grep -q "install -y --no-remove $base docker-compose-plugin docker-buildx-plugin$" "$calls"

: > "$calls"
simulate=1
if install_engine; then exit 1; fi
if grep -q 'install -y ' "$calls"; then exit 1; fi
echo 'PASS: six simulated Ubuntu package selection and dependency cases'
