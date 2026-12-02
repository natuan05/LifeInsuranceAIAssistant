#!/usr/bin/env bash
set -euo pipefail

# Cloud smoke check for HTTPS gateway, Core readiness, SSL expiry, and container status.
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
set -a
source "${REPO_ROOT}/.env"
set +a

BASE_URL="https://${CLOUD_DOMAIN:?Set CLOUD_DOMAIN in .env}"

echo "==> 1. Checking Docker Compose container status..."
docker compose -f "${REPO_ROOT}/compose.yaml" -f "${REPO_ROOT}/compose.cloud.yaml" ps

echo "==> 2. Checking HTTPS endpoints at ${BASE_URL}..."
for path in "/gateway-health" "/api/v1/health/live" "/api/v1/health/ready"; do
  code="$(curl -sS -o /dev/null -w '%{http_code}' "${BASE_URL}${path}")"
  echo "   GET ${path} -> HTTP ${code}"
  [[ "${code}" == "200" ]]
done

echo "==> 3. Checking TLS certificate expiration..."
echo | openssl s_client -servername "${CLOUD_DOMAIN}" -connect "${CLOUD_DOMAIN}:443" 2>/dev/null \
  | openssl x509 -noout -dates -subject

echo "==> All cloud smoke checks passed."
