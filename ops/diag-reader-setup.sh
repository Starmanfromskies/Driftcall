# Registers a strictly read-only SSH key that can only read Lucid Diagnostic reports.
set -euo pipefail
umask 077
cd /opt/driftcall
test "$(id -u)" = 0
test -x runtime/bin/node
test "$(openssl x509 -in /etc/driftcall/tls.crt -noout -fingerprint -sha256 | cut -d= -f2)" = "$pin"
[[ "$public" =~ ^ssh-ed25519\ [A-Za-z0-9+/=]+$ ]]
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
printf '%s' "$reader" | base64 -d > "$work/read-diagnostics.mjs"
runtime/bin/node --check "$work/read-diagnostics.mjs"
install -m 0644 -o root -g root "$work/read-diagnostics.mjs" /opt/driftcall/read-diagnostics.mjs
cat > /usr/local/bin/lucid-diag-run <<'EOF'
#!/bin/sh
exec sudo -n -u driftcall /opt/driftcall/runtime/bin/node /opt/driftcall/read-diagnostics.mjs
EOF
chmod 0755 /usr/local/bin/lucid-diag-run
chown root:root /usr/local/bin/lucid-diag-run
if ! id lucid-diag >/dev/null 2>&1; then
  useradd --create-home --user-group --shell /bin/bash lucid-diag
fi
test "$(getent passwd lucid-diag | cut -d: -f6)" = /home/lucid-diag
test "$(id -gn lucid-diag)" = lucid-diag
printf 'lucid-diag ALL=(driftcall) NOPASSWD: /opt/driftcall/runtime/bin/node /opt/driftcall/read-diagnostics.mjs\n' > "$work/lucid-diag.sudoers"
visudo -cf "$work/lucid-diag.sudoers" >/dev/null
install -m 0440 -o root -g root "$work/lucid-diag.sudoers" /etc/sudoers.d/lucid-diag
line='restrict,command="/usr/local/bin/lucid-diag-run" '"$public"' lucid-diag-readonly'
runuser -u lucid-diag -- bash -ec '
  umask 077
  cd /home/lucid-diag
  mkdir -p .ssh
  chmod 700 .ssh
  touch .ssh/authorized_keys
  chmod 600 .ssh/authorized_keys
  if ! grep -Fxq "$1" .ssh/authorized_keys; then printf "\n%s\n" "$1" >>.ssh/authorized_keys; fi
' _ "$line"
echo 'Lucid Diagnostic read-only key registered'
