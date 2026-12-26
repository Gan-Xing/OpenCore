#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
set -a
# shellcheck disable=SC1090
source "${OPENCORE_ENV_FILE:-.env.opencore.local}"
set +a
if [[ "${NODE_ENV:-development}" == production || "${OPENCORE_STUDIO_DISPOSABLE:-}" != true ]]; then
  echo 'Use a disposable local deployment. Verify its targets before setting OPENCORE_STUDIO_DISPOSABLE=true.' >&2
  exit 2
fi
export OPENCORE_SMOKE_BASE_URL="${OPENCORE_SMOKE_BASE_URL:-http://127.0.0.1:${OPENCORE_DEPLOY_API_PORT:-39172}}"
export OPENCORE_SMOKE_ADMIN_BASE_URL="${OPENCORE_SMOKE_ADMIN_BASE_URL:-http://127.0.0.1:${OPENCORE_DEPLOY_ADMIN_PORT:-39174}}"
export OPENCORE_SMOKE_ADMIN_API_BASE_URL="${OPENCORE_SMOKE_ADMIN_API_BASE_URL:-$OPENCORE_SMOKE_BASE_URL}"
export OPENCORE_SMOKE_CHROME_BIN="${OPENCORE_SMOKE_CHROME_BIN:-/usr/bin/chromium}"

# Reject SPA fallbacks on both loopback endpoints before creating any test data.
node --input-type=module - "$OPENCORE_SMOKE_BASE_URL" "$OPENCORE_SMOKE_ADMIN_BASE_URL" <<'NODE'
import assert from 'node:assert/strict';
import { assertHealthResponse } from './packages/sdk/src/health.cjs';
for (const raw of process.argv.slice(2)) {
  const url = new URL(raw);
  assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(url.hostname));
  assert.ok(['http:', 'https:'].includes(url.protocol) && url.href === url.origin + '/');
  for (const probe of ['live','ready']) {
    const response = await fetch(url.origin + '/health/' + probe, {
      redirect: 'error', signal: AbortSignal.timeout(4500),
    });
    await assertHealthResponse(response,probe);
  }
}
NODE
pnpm smoke:typed:check
pnpm guard:tenant-business-platform-scope
pnpm guard:tenant-business-domain-admission
node --test tools/scripts/health.test.cjs tools/scripts/delivery.test.cjs
for suite in receivable-aging admin-workspaces; do
  echo "==> smoke:$suite"
  TS_NODE_TRANSPILE_ONLY=true pnpm "smoke:$suite"
done
echo 'Phase seven business and reliability acceptance passed.'
