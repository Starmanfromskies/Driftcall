set -euo pipefail
stage=preflight
echo "LUCID_STEP preflight" >&2
trap 'echo "Failed at $stage" >&2' ERR
test "$(id -u)" = 0
test ! -e /etc/driftcall/media-endpoint
test -f /opt/driftcall/server/index.mjs
cmp /opt/driftcall/server/package-lock.json server/package-lock.json
test "$(openssl x509 -in /etc/driftcall/tls.crt -noout -fingerprint -sha256)" = "$(openssl x509 -in core.crt -noout -fingerprint -sha256)"
export PATH=/opt/driftcall/runtime/bin:$PATH
for file in server/*.mjs; do node --check "$file"; done
db=$(sed -n 's/^DB=//p' /etc/driftcall/service.env)
test -f "$db"
test "$(dirname "$db")" = /var/lib/driftcall
stage=backup
echo "LUCID_STEP backup" >&2
save=$(mktemp -d /var/backups/lucid-upgrade-XXXXXXXX)
cp -a /opt/driftcall/server "$save/"
rollback(){
  trap - ERR HUP INT TERM
  set +e
  systemctl stop driftcall || true
  echo "Failed at $stage" >&2
  cp -a "$save/server/." /opt/driftcall/server/
  systemctl start driftcall
  exit 1
}
trap rollback ERR HUP INT TERM
systemctl stop driftcall
cp -a "$(dirname "$db")" "$save/data"
node backup.mjs --db "$db" --dir "$save/checked" --keep 1
stage=upgrade
echo "LUCID_STEP upgrade" >&2
install -o root -g root -m 0644 server/*.mjs /opt/driftcall/server/
systemctl start driftcall
stage=health
echo "LUCID_STEP health" >&2
curl --noproxy '*' --retry 8 --retry-connrefused --retry-delay 1 --max-time 8 -fsS --cacert core.crt --resolve "$core:443:127.0.0.1" "https://$core/routes" | grep -q '"signature"'
trap - ERR HUP INT TERM
echo "Backup $save"
