#!/usr/bin/env bash
set -euo pipefail

DOMAIN="${1:?Usage: ./scripts/cloud-init-ssl.sh <domain> <email>}"
EMAIL="${2:?Usage: ./scripts/cloud-init-ssl.sh <domain> <email>}"

echo "==> Ensuring 2GB swap exists on EC2 to prevent OOM during Docker builds..."
if ! swapon --show | grep -q '/swapfile'; then
  sudo fallocate -l 2G /swapfile
  sudo chmod 600 /swapfile
  sudo mkswap /swapfile
  sudo swapon /swapfile
  echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab >/dev/null
fi

echo "==> Installing certbot if missing..."
if ! command -v certbot >/dev/null 2>&1; then
  sudo apt-get update -y
  sudo apt-get install -y certbot
fi

sudo mkdir -p /var/www/certbot

echo "==> Stopping gateway temporarily if port 80 is busy..."
docker compose -f compose.yaml -f compose.cloud.yaml stop gateway >/dev/null 2>&1 || true

echo "==> Requesting Let's Encrypt certificate for ${DOMAIN}..."
sudo certbot certonly --standalone \
  --preferred-challenges http \
  -d "${DOMAIN}" \
  --email "${EMAIL}" \
  --agree-tos \
  --non-interactive

echo "==> SSL certificate ready at /etc/letsencrypt/live/${DOMAIN}/"
