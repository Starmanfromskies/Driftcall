set -euo pipefail
umask 077
stage=preflight
trap 'echo "Failed at $stage" >&2' ERR
test "$(id -u)" = 0
test "$(uname -m)" = x86_64
. /etc/os-release
test "$ID:$VERSION_ID" = ubuntu:24.04
test ! -e /opt/driftcall
test ! -e /etc/driftcall
test ! -e /var/lib/driftcall
test ! -e /etc/systemd/system/driftcall.service
test -z "$(ss -H -ltn 'sport = :443 or sport = :7881')$(ss -H -lun 'sport = :7882')"
stage=prerequisites
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y --no-install-recommends ca-certificates curl xz-utils openssl tar
stage=downloads
curl -fsSL --retry 2 -o node.tar.xz https://nodejs.org/dist/v24.20.0/node-v24.20.0-linux-x64.tar.xz
curl -fsSL --retry 2 -o lk.tgz https://github.com/livekit/livekit/releases/download/v1.14.0/livekit_1.14.0_linux_amd64.tar.gz
ip=$(getent ahostsv4 "$endpoint" | awk 'NR==1 {print $1}')
test -n "$ip"
stage=runtime
bash prepare.sh "$ip"
if [ "$ip" != "$endpoint" ]; then
  openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -days 3650 -keyout /etc/driftcall/tls.key -out /etc/driftcall/tls.crt -subj "/CN=$endpoint" -addext "subjectAltName=DNS:$endpoint" -addext "extendedKeyUsage=serverAuth"
  chgrp driftcall /etc/driftcall/tls.*
  chmod 0640 /etc/driftcall/tls.*
fi
install -m 0644 core.crt /etc/driftcall/core.crt
printf 'CORE=%s\nCORE_CERT=/etc/driftcall/core.crt\n' "$core" >> /etc/driftcall/service.env
stage=dependencies
export PATH=/opt/driftcall/runtime/bin:$PATH
umask 022
(cd server && npm ci --omit=dev --ignore-scripts --no-audit --no-fund)
chmod -R a+rX server
mv server /opt/driftcall/server
stage=services
sed -i 's|node index.mjs|node node.mjs|' driftcall.service
install -m 0644 driftcall.service drift-media.service /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now drift-media driftcall
sleep 3
systemctl is-active --quiet drift-media
systemctl is-active --quiet driftcall
echo "$endpoint" >/etc/driftcall/media-endpoint
