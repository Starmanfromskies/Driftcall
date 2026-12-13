#!/bin/bash
# New Ubuntu 24.04 x64 host. Run once as root from the verified download directory.
set -euo pipefail
umask 027
echo "9e1e8fccab70d0b5c0c9a507e94d0935fa8aead7aeef9bb4140a1127a1af793b  lk.tgz" | sha256sum -c
echo "2f2c0da162318f0de47665410c7c8c2ed3d36c8f3105de4bbc61176c70a7cbf2  node.tar.xz" | sha256sum -c
useradd --system --home-dir /var/lib/driftcall --shell /usr/sbin/nologin driftcall
install -d -m 0755 /opt/driftcall /opt/driftcall/updates
install -d -o driftcall -g driftcall -m 0700 /var/lib/driftcall
install -d -m 0750 -g driftcall /etc/driftcall
tar xzf lk.tgz livekit-server
install -m 0755 livekit-server /opt/driftcall/
tar xJf node.tar.xz
chmod -R a+rX node-v24.20.0-linux-x64
mv node-v24.20.0-linux-x64 /opt/driftcall/runtime
cd /etc/driftcall
IP="$1"
openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -days 3650 -keyout tls.key -out tls.crt -subj "/CN=$IP" -addext "subjectAltName=IP:$IP" -addext "extendedKeyUsage=serverAuth"
key="DC$(openssl rand -hex 10)"
secret=$(openssl rand -hex 32)
cat > service.env <<EOF
PORT=443
TLS_KEY=/etc/driftcall/tls.key
TLS_CERT=/etc/driftcall/tls.crt
DB=/var/lib/driftcall/chat.sqlite
UPDATES=/opt/driftcall/updates
INVITE=$(openssl rand -hex 12)
LK_KEY=$key
LK_SECRET=$secret
EOF
cat > livekit.yaml <<EOF
port: 7880
bind_addresses:
  - "127.0.0.1"
rtc:
  node_ip: "$IP"
  use_external_ip: false
  udp_port: 7882
  tcp_port: 7881
keys:
  $key: $secret
logging:
  level: warn
EOF
chmod 0640 tls.* livekit.yaml
chgrp driftcall tls.* livekit.yaml
chmod 0600 service.env
