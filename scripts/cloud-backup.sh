#!/usr/bin/env bash
set -euo pipefail

# Daily RDS PostgreSQL backup -> gzip -> AWS S3
# Usage: ./scripts/cloud-backup.sh
# Requires .env with RDS_HOST, RDS_PORT, RDS_DB_NAME, RDS_MASTER_USER, RDS_MASTER_PASSWORD, S3_BUCKET, AWS_REGION, AWS_S3_ACCESS_KEY, AWS_S3_SECRET_KEY

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
set -a
source "${REPO_ROOT}/.env"
set +a

STAMP="$(date -u +%Y%m%d-%H%M%S)"
BACKUP_FILE="/tmp/life_insurance_${STAMP}.sql.gz"
S3_KEY="backups/rds/life_insurance_${STAMP}.sql.gz"

echo "==> Dumping RDS database ${RDS_DB_NAME:-life_insurance} from ${RDS_HOST}..."
docker run --rm \
  -e PGPASSWORD="${RDS_MASTER_PASSWORD}" \
  -e PGSSLMODE=require \
  postgres:16-bookworm \
  pg_dump -h "${RDS_HOST}" -p "${RDS_PORT:-5432}" -U "${RDS_MASTER_USER}" -d "${RDS_DB_NAME:-life_insurance}" \
  | gzip > "${BACKUP_FILE}"

echo "==> Uploading ${BACKUP_FILE} to s3://${S3_BUCKET}/${S3_KEY}..."
docker run --rm \
  -v "${BACKUP_FILE}:/backup.sql.gz:ro" \
  -e AWS_ACCESS_KEY_ID="${AWS_S3_ACCESS_KEY}" \
  -e AWS_SECRET_ACCESS_KEY="${AWS_S3_SECRET_KEY}" \
  -e AWS_DEFAULT_REGION="${AWS_REGION:-ap-southeast-2}" \
  amazon/aws-cli s3 cp /backup.sql.gz "s3://${S3_BUCKET}/${S3_KEY}"

rm -f "${BACKUP_FILE}"
echo "==> Backup completed: s3://${S3_BUCKET}/${S3_KEY}"
