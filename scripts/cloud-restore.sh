#!/usr/bin/env bash
set -euo pipefail

# Restore an RDS PostgreSQL backup from AWS S3 into a target database (defaults to a separate verify DB so production data is never overwritten accidentally).
# Usage: ./scripts/cloud-restore.sh [s3_key] [target_db]

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
set -a
source "${REPO_ROOT}/.env"
set +a

S3_KEY="${1:-}"
TARGET_DB="${2:-life_insurance_restore_check}"

if [[ -z "${S3_KEY}" ]]; then
  echo "==> Available backups in s3://${S3_BUCKET}/backups/rds/:"
  docker run --rm \
    -e AWS_ACCESS_KEY_ID="${AWS_S3_ACCESS_KEY}" \
    -e AWS_SECRET_ACCESS_KEY="${AWS_S3_SECRET_KEY}" \
    -e AWS_DEFAULT_REGION="${AWS_REGION:-ap-southeast-2}" \
    amazon/aws-cli s3 ls "s3://${S3_BUCKET}/backups/rds/"
  echo ""
  echo "Usage: $0 backups/rds/<filename.sql.gz> [target_db]"
  exit 0
fi

TMP_FILE="/tmp/restore_$(date -u +%Y%m%d-%H%M%S).sql.gz"
trap 'rm -f "${TMP_FILE}"' EXIT

echo "==> Downloading s3://${S3_BUCKET}/${S3_KEY}..."
docker run --rm \
  -e AWS_ACCESS_KEY_ID="${AWS_S3_ACCESS_KEY}" \
  -e AWS_SECRET_ACCESS_KEY="${AWS_S3_SECRET_KEY}" \
  -e AWS_DEFAULT_REGION="${AWS_REGION:-ap-southeast-2}" \
  amazon/aws-cli s3 cp "s3://${S3_BUCKET}/${S3_KEY}" - > "${TMP_FILE}"

echo "==> Ensuring target database ${TARGET_DB} exists on ${RDS_HOST}..."
docker run --rm \
  -e PGPASSWORD="${RDS_MASTER_PASSWORD}" \
  -e PGSSLMODE=require \
  postgres:16-bookworm \
  psql -h "${RDS_HOST}" -p "${RDS_PORT:-5432}" -U "${RDS_MASTER_USER}" -d postgres \
  -c "DROP DATABASE IF EXISTS \"${TARGET_DB}\";" \
  -c "CREATE DATABASE \"${TARGET_DB}\";"

echo "==> Restoring backup into ${TARGET_DB}..."
gunzip -c "${TMP_FILE}" | docker run --rm -i \
  -e PGPASSWORD="${RDS_MASTER_PASSWORD}" \
  -e PGSSLMODE=require \
  postgres:16-bookworm \
  psql -h "${RDS_HOST}" -p "${RDS_PORT:-5432}" -U "${RDS_MASTER_USER}" -d "${TARGET_DB}" >/dev/null

echo "==> Verifying restored row counts in ${TARGET_DB}..."
docker run --rm \
  -e PGPASSWORD="${RDS_MASTER_PASSWORD}" \
  -e PGSSLMODE=require \
  postgres:16-bookworm \
  psql -h "${RDS_HOST}" -p "${RDS_PORT:-5432}" -U "${RDS_MASTER_USER}" -d "${TARGET_DB}" \
  -c "SELECT (SELECT count(*) FROM business.users) AS users, (SELECT count(*) FROM business.insurance_policies) AS policies, (SELECT count(*) FROM rag.rag_knowledge_chunks) AS rag_chunks;"

echo "==> Restore verification completed cleanly into ${TARGET_DB}."
