#!/usr/bin/env bash
set -euo pipefail

# Install idempotent cron jobs on EC2 for daily RDS->S3 backup and weekly SSL renewal.
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"

chmod +x "${REPO_ROOT}/scripts/cloud-backup.sh" "${REPO_ROOT}/scripts/cloud-restore.sh" "${REPO_ROOT}/scripts/cloud-smoke-check.sh"

BACKUP_CRON="0 2 * * * cd ${REPO_ROOT} && ./scripts/cloud-backup.sh >> /tmp/life-insurance-backup.log 2>&1"
SSL_CRON="0 3 * * 1 sudo certbot renew --quiet --deploy-hook 'docker compose -f ${REPO_ROOT}/compose.yaml -f ${REPO_ROOT}/compose.cloud.yaml exec -T gateway nginx -s reload'"

CURRENT_CRON="$(crontab -l 2>/dev/null || true)"
UPDATED_CRON="$(printf '%s\n' "${CURRENT_CRON}" | grep -v 'cloud-backup.sh' | grep -v 'certbot renew' || true)"
printf '%s\n%s\n%s\n' "${UPDATED_CRON}" "${BACKUP_CRON}" "${SSL_CRON}" | sed '/^$/d' | crontab -

echo "==> Installed Cloud operations cron jobs:"
crontab -l
