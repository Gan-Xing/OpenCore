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
if [[ "${NODE_ENV:-development}" == production || "${OPENCORE_EXTENSIONS_DISPOSABLE:-}" != true || "${OPENCORE_STUDIO_DISPOSABLE:-}" != true ]]; then
  echo 'Use a disposable local deployment. Verify the targets, then set OPENCORE_EXTENSIONS_DISPOSABLE=true and OPENCORE_STUDIO_DISPOSABLE=true.' >&2
  exit 2
fi
pnpm smoke:typed:check
pnpm guard:tenant-extension-scope
suites=(extensions extension-reports extension-kit admin-extensions)
for suite in "${suites[@]}"; do
  echo "==> smoke:$suite"
  TS_NODE_TRANSPILE_ONLY=true pnpm "smoke:$suite"
done
echo "Phase five extension acceptance passed: ${suites[*]}"
