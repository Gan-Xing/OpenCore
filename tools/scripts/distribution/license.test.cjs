const assert = require('node:assert/strict');
const { test } = require('node:test');
const { spawnSync } = require('node:child_process');
const { createHash, generateKeyPairSync, sign } = require('node:crypto');
const {
  chmodSync,
  existsSync,
  linkSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { verifyLicense } = require('./license.cjs');

const tool = join(__dirname, 'license.cjs');
const customer = '示例公司';
const installationId = 'site-01';
const licenseId = 'grant-1';
const identity = [
  '--customer',
  customer,
  '--installation',
  installationId,
  '--license',
  licenseId,
];

function cli(...args) {
  const result = spawnSync(process.execPath, [tool, ...args], {
    encoding: 'utf8',
  });
  assert.equal(result.signal, null);
  assert.doesNotMatch(
    result.stdout + result.stderr,
    /BEGIN PRIVATE|示例公司|do-not-log|opencore-test-license-|Error:| at /,
  );
  return result;
}

function signedFixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'opencore-test-license-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const sk = join(dir, 'issuer.pem');
  const pk = join(dir, 'issuer.pub');
  const file = join(dir, 'customer.json');
  const keygen = ['keygen', '--private', sk, '--public', pk];
  const issue = [
    'issue',
    '--private',
    sk,
    '--out',
    file,
    ...identity,
    '--from',
    '2020-02-29',
    '--until',
    '2099-05-01',
  ];
  const verify = ['verify', '--public', pk, '--file', file, ...identity];
  const input = {
    publicKeyPath: pk,
    licensePath: file,
    customer,
    installationId,
    licenseId,
  };
  const generated = cli(...keygen);
  assert.equal(generated.status, 0);
  assert.equal(
    JSON.parse(generated.stdout).publicKeySha256,
    createHash('sha256').update(readFileSync(pk)).digest('hex'),
  );
  assert.equal(cli(...issue).status, 0);
  return { dir, sk, pk, file, input, verify, keygen, issue };
}

test('help gives offline instructions without generating any material', () => {
  const result = cli('--help');
  assert.equal(result.status, 0);
  for (const verb of ['keygen', 'issue', 'verify'])
    assert.ok(result.stdout.includes(verb));
  assert.equal(result.stderr, '');
});

test('issued credentials round-trip through both offline verification entry points', (t) => {
  const { sk, pk, file, verify, input } = signedFixture(t);
  for (const path of [sk, pk, file])
    assert.equal(statSync(path).mode & 0o777, 0o600);
  const result = cli(...verify);
  assert.equal(result.status, 0);
  assert.deepEqual(JSON.parse(result.stdout), {
    status: 'verified',
    product: 'opencore',
    validUntil: '2099-05-01',
  });
  assert.match(
    cli(...verify.map((v) => (v === licenseId ? 'wrong-grant' : v))).stderr,
    /BINDING/,
  );
  const binding = {
    product: 'opencore',
    customer,
    installationId,
    licenseId,
    validFrom: '2020-02-29',
    validUntil: '2099-05-01',
  };
  assert.deepEqual(verifyLicense(input), binding);
  assert.deepEqual(verifyLicense({ ...input, licenseId: undefined }), binding);
  for (const key of ['customer', 'installationId', 'licenseId']) {
    assert.throws(
      () => verifyLicense({ ...input, [key]: 'unrelated' }),
      /BINDING/,
    );
  }
  assert.throws(() => verifyLicense({ ...input, customer: undefined }));
  assert.throws(() => verifyLicense({ ...input, installationId: undefined }));
});

test('the complete UTC start and end dates are included, with neither early use nor a grace period', (t) => {
  const { input } = signedFixture(t);
  const check = (time, error) => {
    const clock = t.mock.method(Date, 'now', () => Date.parse(time));
    if (error) assert.throws(() => verifyLicense(input), error);
    else assert.equal(verifyLicense(input).customer, customer);
    clock.mock.restore();
  };
  check('2020-02-28T23:59:59.999Z', /NOT_YET_VALID/);
  check('2020-02-29T00:00:00Z');
  check('2099-05-01T23:59:59.999Z');
  check('2099-05-02T00:00:00Z', /EXPIRED/);
});

test('unsigned changes, duplicate or unknown fields and noncanonical signatures fail closed', (t) => {
  const { input, file } = signedFixture(t);
  const text = readFileSync(file, 'utf8');
  const doc = JSON.parse(text);
  for (const patch of [
    { customer: 'new' },
    { installationId: 'cloned' },
    { licenseId: 'new' },
    { validUntil: '2099-07-01' },
    { version: 2 },
    { product: 'another-app' },
    { unexpected: true },
    { signature: doc.signature + '=' },
    { signature: Buffer.alloc(64).toString('base64url') },
  ]) {
    writeFileSync(file, JSON.stringify({ ...doc, ...patch }) + '\n');
    assert.throws(() => verifyLicense(input), /SIGNATURE|FORMAT/);
  }
  for (const value of [
    text.replace('{', '{"version":1,'),
    '{}',
    'null',
    'do-not-log'.repeat(3000),
  ]) {
    writeFileSync(file, value);
    assert.throws(() => verifyLicense(input), /FORMAT|FILE/);
  }
});

test('even the issuer cannot sign a different product, unknown field or invalid dates into the schema', (t) => {
  const { input, file, sk } = signedFixture(t);
  const { signature, ...body } = JSON.parse(readFileSync(file, 'utf8'));
  assert.equal(typeof signature, 'string');
  for (const patch of [
    { product: 'other' },
    { extra: true },
    { validFrom: '2022-02-29' },
    { validUntil: '2019-12-31' },
    { installationId: 'site\n01' },
  ]) {
    const claims = { ...body, ...patch };
    const sig = sign(
      null,
      Buffer.from(JSON.stringify(claims)),
      readFileSync(sk),
    ).toString('base64url');
    writeFileSync(file, JSON.stringify({ ...claims, signature: sig }) + '\n');
    assert.throws(() => verifyLicense(input), /FORMAT/);
  }
});

test('the expected issuer is a public Ed25519 key, not a key chosen by the license', (t) => {
  const { input, pk, sk } = signedFixture(t);
  assert.throws(() => verifyLicense({ ...input, publicKeyPath: sk }), /KEY/);
  for (const alg of ['ed25519', 'ed448']) {
    const { publicKey } = generateKeyPairSync(alg);
    writeFileSync(pk, publicKey.export({ type: 'spki', format: 'pem' }));
    assert.throws(
      () => verifyLicense(input),
      alg === 'ed25519' ? /SIGNATURE/ : /KEY/,
    );
  }
});

test('no replacement of existing keys or grants, even with partially occupied key paths', (t) => {
  const { keygen, issue, file, dir, pk, sk } = signedFixture(t);
  const original = [file, pk, sk].map((p) => readFileSync(p, 'utf8'));
  assert.notEqual(cli(...keygen).status, 0);
  assert.notEqual(cli(...issue).status, 0);
  const spare = join(dir, 'unused');
  assert.notEqual(cli('keygen', '--private', spare, '--public', pk).status, 0);
  assert.equal(existsSync(spare), false);
  assert.deepEqual(
    [file, pk, sk].map((p) => readFileSync(p, 'utf8')),
    original,
  );
});

test('refuses unsafe paths, symlinks, hardlinks, relaxed permissions and leaking private material', (t) => {
  const { dir, sk, issue, input, pk, file } = signedFixture(t);
  const alias = join(dir, 'alias');
  symlinkSync(__dirname, alias);
  const output = join(dir, 'new-license');
  const signNew = (path) =>
    cli(...issue.map((v) => (v === file ? output : v === sk ? path : v)));
  assert.match(signNew('do-not-log').stderr, /PATH/);
  assert.match(
    cli(...issue.map((v) => (v === file ? join(alias, 'license.cjs') : v)))
      .stderr,
    /PATH/,
  );
  assert.throws(
    () => verifyLicense({ ...input, licensePath: __filename }),
    /PATH/,
  );
  symlinkSync(pk, join(dir, 'public-link'));
  assert.throws(
    () => verifyLicense({ ...input, publicKeyPath: join(dir, 'public-link') }),
    /FILE/,
  );
  chmodSync(sk, 0o640);
  assert.match(signNew(sk).stderr, /PERMISSIONS/);
  chmodSync(sk, 0o600);
  linkSync(sk, join(dir, 'hardlink'));
  assert.notEqual(signNew(sk).status, 0);
  assert.equal(existsSync(output), false);
  chmodSync(pk, 0o666);
  assert.throws(() => verifyLicense(input), /PERMISSIONS/);
});

test('CLI rejects malformed or ambiguous options without disclosing user inputs', (t) => {
  const { verify, issue, dir, file } = signedFixture(t);
  const output = join(dir, 'new-license');
  for (const args of [
    [...verify, '--customer', 'do-not-log'],
    [...verify, '--ignored', 'do-not-log'],
    verify.slice(0, -1),
    ['verify', '--file', 'do-not-log'],
  ]) {
    const result = cli(...args);
    assert.notEqual(result.status, 0);
    assert.equal(result.stdout, '');
    assert.match(result.stderr, /USAGE/);
  }
  for (const args of [
    issue.map((v) => (v === customer ? ' padded ' : v)),
    issue.map((v) => (v === '2020-02-29' ? '2023-02-29' : v)),
    issue.map((v) => (v === installationId ? 'site/bad' : v)),
    issue.map((v) => (v === licenseId ? '' : v)),
  ]) {
    const result = cli(...args.map((v) => (v === file ? output : v)));
    assert.notEqual(result.status, 0);
    assert.equal(result.stdout, '');
  }
  assert.equal(existsSync(output), false);
});
