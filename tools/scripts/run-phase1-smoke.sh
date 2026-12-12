#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
set -a
# shellcheck disable=SC1090
source "${OPENCORE_ENV_FILE:-.env.opencore.local}"
set +a
export OPENCORE_SMOKE_BASE_URL="${OPENCORE_SMOKE_BASE_URL:-http://127.0.0.1:${OPENCORE_DEPLOY_API_PORT:-39172}}"
export OPENCORE_SMOKE_ADMIN_BASE_URL="${OPENCORE_SMOKE_ADMIN_BASE_URL:-http://127.0.0.1:${OPENCORE_DEPLOY_ADMIN_PORT:-39174}}"
export OPENCORE_SMOKE_ADMIN_API_BASE_URL="${OPENCORE_SMOKE_ADMIN_API_BASE_URL:-$OPENCORE_SMOKE_BASE_URL}"
export OPENCORE_SMOKE_CHROME_BIN="${OPENCORE_SMOKE_CHROME_BIN:-/usr/bin/chromium}"
if [[ "${NODE_ENV:-development}" == production || "${OPENCORE_PHASE1_DISPOSABLE:-}" != true ]]; then
  echo 'Use a disposable test deployment. Set OPENCORE_PHASE1_DISPOSABLE=true only after checking target URLs, database, storage and SMTP inbox.' >&2
  exit 2
fi
pnpm smoke:typed:check
# Compile the whole smoke tree once above. Each scenario still has an isolated process.
suites=(
  core-tenant-opening core-tenant-role core-tenant-rbac core-tenant-switcher
  core-profile auth-recovery core-config core-file core-monitor-jobs
  core-collaboration-messages core-collaboration-notices core-collaboration-todos
  core-collaboration-approvals core-collaboration-tickets
  business-core-sales business-commerce business-lifecycle
  integration-health core-notice auth-social integration-oauth-tokens tool-openforge
  admin-error-ui admin-business-actions admin-phase1
)
for suite in "${suites[@]}"; do
  echo "==> smoke:$suite"
  TS_NODE_TRANSPILE_ONLY=true pnpm "smoke:$suite"
done
pnpm audit
echo "Phase 1 deployment acceptance passed (${#suites[@]} suites)."
