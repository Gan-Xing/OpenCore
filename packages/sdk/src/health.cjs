// Shared by the admin, the SDK smoke runner and the dependency-free Node CLI.
// An HTTP 200 from a SPA fallback or an older process-only probe is not ready.
async function assertHealthResponse(response, probe) {
  const required =
    probe === 'ready'
      ? ['process', 'config', 'database', 'redis']
      : ['process'];
  const invalid = () =>
    Error('Invalid OpenCore ' + probe + ' health response.');
  if (
    !['live', 'ready'].includes(probe) ||
    response.status !== 200 ||
    response.redirected ||
    response.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !==
      'application/json'
  ) {
    await response.body?.cancel();
    throw invalid();
  }
  const result = await response.json().catch(() => null);
  const checks = result?.checks;
  if (
    result?.service !== 'opencore-api' ||
    result.status !== (probe === 'ready' ? 'ready' : 'ok') ||
    !Array.isArray(checks) ||
    !checks.every(
      (check) =>
        typeof check?.name === 'string' &&
        typeof check.critical === 'boolean' &&
        (check.status === 'ok' ||
          (!check.critical && check.status === 'failed')),
    ) ||
    new Set(checks.map((check) => check.name)).size !== checks.length ||
    !required.every((name) =>
      checks.some((check) => check.name === name && check.critical),
    )
  ) {
    throw invalid();
  }
  return result;
}
exports.assertHealthResponse = assertHealthResponse;
