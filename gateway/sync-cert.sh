#!/bin/sh
# 把 Let's Encrypt 证书复制到 ./certs，交给容器里的 node 用户（uid 1000）读取。
# /etc/letsencrypt/live 和 archive 默认只有 root 能读，容器以非 root 运行，不能直接挂载。
#
# 首次部署：sudo ./sync-cert.sh
# 续期后：certbot 的 deploy hook 调用本脚本，复制新证书并重启网关。
set -eu
cd "$(dirname "$0")"

HOST=$(sed -n 's/^MAIL_HOST=//p' .env 2>/dev/null | tr -d '"'"'"' \r')
HOST=${HOST:-imap.msfts.org}
SRC=/etc/letsencrypt/live/$HOST

mkdir -p certs
cp -L "$SRC/fullchain.pem" certs/fullchain.pem
cp -L "$SRC/privkey.pem" certs/privkey.pem
chown -R 1000:1000 certs
chmod 700 certs
chmod 644 certs/fullchain.pem
chmod 600 certs/privkey.pem
echo "[sync-cert] copied $SRC -> $(pwd)/certs"

if docker compose ps --status running --services 2>/dev/null | grep -qx gateway; then
  docker compose restart gateway
fi
