#!/bin/bash
# New Ubuntu 24.04 x64 host. Run once as root from the verified download directory:
#   bash prepare.sh <public-ip> [--deploy-key <key.pub>] [--firewall]
# --deploy-key  authorizes an OpenSSH public key for the driftcall-deploy publishing account.
# --firewall    enables ufw with only SSH, HTTPS and the media ports open. It is never enabled
#               without this flag. Set SSH_PORT when SSH does not listen on 22.
set -euo pipefail
umask 027
usage() {
  echo "Usage: bash prepare.sh <public-ip> [--deploy-key <key.pub>] [--firewall]" >&2
  exit 2
}
[ $# -ge 1 ] || usage
test "$(id -u)" = 0
IP="$1"
if ! [[ "$IP" =~ ^([0-9]{1,3}\.){3}[0-9]{1,3}$ ]] || ! awk -F. '($1<=255 && $2<=255 && $3<=255 && $4<=255){exit 0}{exit 1}' <<<"$IP"; then
  echo "The first argument must be an IPv4 address." >&2
  exit 2
fi
shift
deploy_key=''
firewall=0
while [ $# -gt 0 ]; do
  case "$1" in
    --deploy-key)
      [ $# -ge 2 ] || usage
      deploy_key=$(head -n 1 "$2")
      shift 2
      ;;
    --firewall)
      firewall=1
      shift
      ;;
    *) usage ;;
  esac
done
case "$deploy_key" in
  '' | ssh-* | ecdsa-* | sk-*) ;;
  *)
    echo "The deploy key must be one OpenSSH public key line." >&2
    exit 2
    ;;
esac
ssh_port="${SSH_PORT:-22}"
case "$ssh_port" in
  '' | *[!0-9]*)
    echo "SSH_PORT must be a port number." >&2
    exit 2
    ;;
esac
echo "9e1e8fccab70d0b5c0c9a507e94d0935fa8aead7aeef9bb4140a1127a1af793b  lk.tgz" | sha256sum -c
echo "2f2c0da162318f0de47665410c7c8c2ed3d36c8f3105de4bbc61176c70a7cbf2  node.tar.xz" | sha256sum -c
useradd --system --home-dir /var/lib/driftcall --shell /usr/sbin/nologin driftcall
# Publishing account: it can replace files in /opt/driftcall/updates and nothing else in the service tree.
useradd --create-home --user-group --shell /bin/bash driftcall-deploy
install -d -m 0755 /opt/driftcall
install -d -m 2775 -o root -g driftcall-deploy /opt/driftcall/updates
if [ -n "$deploy_key" ]; then
  install -d -m 0700 -o driftcall-deploy -g driftcall-deploy /home/driftcall-deploy/.ssh
  printf 'restrict %s\n' "$deploy_key" >/home/driftcall-deploy/.ssh/authorized_keys
  chown driftcall-deploy:driftcall-deploy /home/driftcall-deploy/.ssh/authorized_keys
  chmod 0600 /home/driftcall-deploy/.ssh/authorized_keys
fi
install -d -o driftcall -g driftcall -m 0700 /var/lib/driftcall
install -d -o driftcall -g driftcall -m 0700 /var/backups/driftcall
install -d -m 0750 -g driftcall /etc/driftcall
tar xzf lk.tgz livekit-server
install -m 0755 livekit-server /opt/driftcall/
tar xJf node.tar.xz
chmod -R a+rX node-v24.20.0-linux-x64
mv node-v24.20.0-linux-x64 /opt/driftcall/runtime
cd /etc/driftcall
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
if [ "$firewall" = 1 ]; then
  # Incoming traffic is limited to SSH, HTTPS, LiveKit TCP fallback and LiveKit UDP media.
  ufw allow "$ssh_port/tcp"
  ufw allow 443/tcp
  ufw allow 7881/tcp
  ufw allow 7882/udp
  ufw default deny incoming
  ufw default allow outgoing
  ufw --force enable
  ufw status verbose
fi
