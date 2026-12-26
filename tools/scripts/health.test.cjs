const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { copyFile, mkdtemp, rm, writeFile } = require('node:fs/promises');
const { createServer } = require('node:http');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { test } = require('node:test');
const { assertHealthResponse } = require('../../packages/sdk/src/health.cjs');

const checks = ['process', 'config', 'database', 'redis'].map((name) => ({
  name,
  status: 'ok',
  critical: true,
}));
const ready = { service: 'opencore-api', status: 'ready', checks };
const live = { ...ready, status: 'ok', checks: checks.slice(0, 1) };

test('health contract validates the dependency set, not just HTTP success', async () => {
  await assertHealthResponse(Response.json(live), 'live');
  await assertHealthResponse(Response.json(ready), 'ready');
  for (const response of [
    new Response('<html>admin</html>', {
      headers: { 'content-type': 'text/html' },
    }),
    new Response('not JSON', {
      headers: { 'content-type': 'application/json' },
    }),
    Response.json(ready, { status: 503 }),
    Response.json(live),
    Response.json({ ...ready, service: 'other' }),
    Response.json({ ...ready, checks: checks.slice(0, 2) }),
    Response.json({ ...ready, checks: [...checks, checks[0]] }),
    Response.json({ ...ready, checks: [...checks, null] }),
    Response.json({
      ...ready,
      checks: checks.map((check) => ({ ...check, critical: false })),
    }),
    Response.json({
      ...ready,
      checks: [...checks, { name: 'extra', critical: true, status: 'failed' }],
    }),
  ]) {
    await assert.rejects(
      assertHealthResponse(response, 'ready'),
      /Invalid OpenCore ready/,
    );
  }
});

async function listen(server) {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return server.address().port;
}
async function staticHost(t, target) {
  const root = await mkdtemp(join(tmpdir(), 'opencore-static-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const entry = join(root, 'static.mjs');
  await copyFile(join(__dirname, 'serve-admin-static.ts'), entry);
  await writeFile(join(root, 'index.html'), '<html>admin</html>');
  const placeholder = createServer();
  const port = await listen(placeholder);
  await new Promise((resolve) => placeholder.close(resolve));
  const child = spawn(process.execPath, [entry], {
    env: {
      ADMIN_STATIC_ROOT: root,
      ADMIN_API_PROXY_TARGET: target || '',
      HOST: '127.0.0.1',
      PORT: String(port),
    },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  t.after(async () => {
    if (child.exitCode === null && child.signalCode === null) {
      const exit = once(child, 'exit');
      child.kill();
      await exit;
    }
  });
  const [line] = await once(child.stdout, 'data', {
    signal: AbortSignal.timeout(5000),
  });
  assert.equal(JSON.parse(line).status, 'ready');
  return 'http://127.0.0.1:' + port;
}
test('admin keeps probes outside /api, passes through 503 and preserves SPA routes', async (t) => {
  const api = createServer((req, res) => {
    res.setHeader('content-type', 'application/json; charset=utf-8');
    if (req.url === '/health/live?sample=1') res.end(JSON.stringify(live));
    else if (req.url === '/health/ready') {
      res.statusCode = 503;
      res.end(JSON.stringify({ status: 'not_ready' }));
    } else res.end(JSON.stringify({ path: req.url }));
  });
  const port = await listen(api);
  t.after(() => api.close());
  const host = await staticHost(t, 'http://127.0.0.1:' + port + '/api');
  await assertHealthResponse(
    await fetch(host + '/health/live?sample=1'),
    'live',
  );
  const failed = await fetch(host + '/health/ready/');
  assert.equal(failed.status, 503);
  assert.equal((await failed.json()).status, 'not_ready');
  assert.deepEqual(await (await fetch(host + '/api/api/test')).json(), {
    path: '/api/test',
  });
  assert.equal(
    await (await fetch(host + '/user/login')).text(),
    '<html>admin</html>',
  );
});
test('admin without a configured API never reports the SPA as healthy', async (t) => {
  const host = await staticHost(t);
  for (const probe of ['live', 'ready']) {
    const response = await fetch(host + '/health/' + probe);
    assert.equal(response.status, 503);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal((await response.json()).status, 'not_ready');
  }
});
