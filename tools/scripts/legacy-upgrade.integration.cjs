const { createHash, randomBytes } = require('node:crypto');
const assert = require('node:assert/strict');
const fs = require('node:fs');
// Run write on a disposable, seeded main installation and verify on both
// the upgraded API and an independent restored copy. The state file contains
// one random test password and must stay outside the source tree.
const stateFile = process.argv[3];
assert.ok(
  stateFile && ['write', 'verify'].includes(process.argv[2]),
  'Expected write|verify <private-state-path>',
);
assert.equal(process.env.OPENCORE_PHASE1_DISPOSABLE, 'true');
assert.notEqual(process.env.NODE_ENV, 'production');
assert.match(process.env.OPENCORE_DEPLOY_API_PORT, /^[0-9]{2,5}$/);
if (process.argv[2] === 'verify') assert.ok(fs.existsSync(stateFile));
const state = fs.existsSync(stateFile)
  ? JSON.parse(fs.readFileSync(stateFile))
  : { password: randomBytes(18).toString('hex') };
const store = (key, value) => {
  state[key] = value;
  fs.writeFileSync(stateFile, JSON.stringify(state), { mode: 0o600 });
  return value;
};
const write = process.argv[2] === 'write';
const base =
  'http://127.0.0.1:' + process.env.OPENCORE_DEPLOY_API_PORT + '/api';
let token;
async function api(url, body, raw = false) {
  const response = await fetch(base + url, {
    method: body
      ? url.endsWith('/pay') || url.endsWith('/activate')
        ? 'PATCH'
        : 'POST'
      : 'GET',
    body: body && JSON.stringify(body),
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
    },
  });
  assert.ok(response.ok, url + ' returned HTTP ' + response.status);
  return raw ? Buffer.from(await response.arrayBuffer()) : response.json();
}
async function main() {
  token = (
    await api('/auth/login', {
      username: 'admin',
      password: process.env.BOOTSTRAP_ADMIN_PASSWORD,
    })
  ).accessToken;
  assert.ok(token);
  if (write) {
    store('password', state.password);
    if (!state.role)
      store(
        'role',
        (
          await api('/core/roles', {
            code: 'legacy-auditor',
            name: 'Legacy auditor',
            dataScope: 'self',
            permissionCodes: ['core:dashboard:read'],
          })
        ).id,
      );
    if (!state.id)
      store(
        'id',
        (
          await api('/core/users', {
            username: 'legacy-proof',
            displayName: 'Legacy Operator',
            password: state.password,
            roleCodes: ['legacy-auditor'],
          })
        ).id,
      );
    const content = Buffer.from(
      'OpenCore 71b7921 attachment checkpoint 2026-12-12\n',
    );
    store('sha256', createHash('sha256').update(content).digest('hex'));
    if (!state.file)
      store(
        'file',
        (
          await api('/core/files/upload', {
            uploadedBy: 'admin',
            originalName: 'upgrade-proof.txt',
            mimeType: 'text/plain',
            contentBase64: content.toString('base64'),
            checksum: 'sha256:' + state.sha256,
          })
        ).id,
      );
    const customer = (await api('/business/core/customers?page=1&pageSize=1'))
      .items[0];
    const con = '/business/commerce/contracts',
      rec = '/business/commerce/receivables';
    if (!state.contract)
      store(
        'contract',
        (
          await api(con, {
            amount: '753.25',
            customerId: customer.id,
            name: 'Legacy contract',
            owner: 'admin',
          })
        ).id,
      );
    if ((await api(con + '/' + state.contract)).status === 'draft')
      await api(con + '/' + state.contract + '/activate', { actor: 'admin' });
    if (!state.rec)
      store(
        'rec',
        (
          await api(rec, {
            contractId: state.contract,
            amount: '753.25',
            dueAt: '2027-12-01T00:00:00Z',
            name: 'Legacy agreement',
          })
        ).id,
      );
    if (Number((await api(rec + '/' + state.rec)).paidAmount) === 0)
      await api(rec + '/' + state.rec + '/pay', {
        actor: 'admin',
        amount: '125.55',
      });
  }
  const attachment = await api(
    '/core/files/' + state.file + '/download',
    undefined,
    true,
  );
  const checksum = createHash('sha256').update(attachment).digest('hex');
  assert.equal(checksum, state.sha256);
  const rec = await api('/business/commerce/receivables/' + state.rec);
  assert.equal(rec.contractId, state.contract);
  assert.equal(Number(rec.amount), 753.25);
  assert.equal(Number(rec.paidAmount), 125.55);
  const person = await api('/core/users/' + state.id);
  assert.deepEqual(person.roleCodes, ['legacy-auditor']);
  token = undefined;
  const session = await api('/auth/login', {
    username: 'legacy-proof',
    password: state.password,
  });
  assert.equal(session.user.id, state.id);
  assert.deepEqual(session.user.permissionCodes, ['core:dashboard:read']);
  console.log(
    JSON.stringify({
      base,
      role: person.roleCodes,
      permission: session.user.permissionCodes,
      amount: rec.amount,
      paidAmount: rec.paidAmount,
      checksum,
    }),
  );
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
