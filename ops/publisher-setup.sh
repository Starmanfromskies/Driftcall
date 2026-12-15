# Read the public key, verifier and receiver from the generated setup stream.
set -euo pipefail
umask 077
cd /opt/driftcall
test "$(id -u)" = 0
test -x runtime/bin/node
test -d updates && test ! -L updates || exit 1
test "$(openssl x509 -in /etc/driftcall/tls.crt -noout -fingerprint -sha256 | cut -d= -f2)" = "$pin"
[[ "$public" =~ ^ssh-ed25519\ [A-Za-z0-9+/=]+$ ]]
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
printf '%s' "$verifier" | base64 -d > "$work/publisher.pub"
printf '%s' "$receiver" | base64 -d > "$work/receive-release.cjs"
runtime/bin/node --check "$work/receive-release.cjs"
if [ -e publisher.pub ]; then cmp "$work/publisher.pub" publisher.pub; else install -m 0644 "$work/publisher.pub" publisher.pub; fi
install -m 0644 "$work/receive-release.cjs" receive-release.cjs
if ! id driftcall-deploy >/dev/null 2>&1; then
  useradd --create-home --user-group --shell /bin/bash driftcall-deploy
fi
test "$(getent passwd driftcall-deploy | cut -d: -f6)" = /home/driftcall-deploy
test "$(id -gn driftcall-deploy)" = driftcall-deploy
if ! runuser -u driftcall-deploy -- test -w /opt/driftcall/updates; then
  test "$(stat -c %U:%G updates)" = root:root
  chgrp driftcall-deploy updates
  chmod g+rws updates
fi
runuser -u driftcall-deploy -- test -w /opt/driftcall/updates
line='restrict,command="/opt/driftcall/runtime/bin/node /opt/driftcall/receive-release.cjs" '"$public"' lucid-release-only'
runuser -u driftcall-deploy -- bash -ec '
  umask 077
  cd /home/driftcall-deploy
  mkdir -p .ssh
  chmod 700 .ssh
  touch .ssh/authorized_keys
  chmod 600 .ssh/authorized_keys
  if ! grep -Fxq "$1" .ssh/authorized_keys; then printf "\n%s\n" "$1" >>.ssh/authorized_keys; fi
' _ "$line"
echo 'Release key registered'
