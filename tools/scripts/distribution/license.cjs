#!/usr/bin/env node
// Installation receipts for a private OpenCore handoff. No network or service dependency.
const {
  createHash,
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  sign,
  verify,
} = require('node:crypto');
const {
  closeSync,
  constants,
  fstatSync,
  openSync,
  readSync,
  realpathSync,
  unlinkSync,
  writeFileSync,
} = require('node:fs');
const {
  basename,
  dirname,
  isAbsolute,
  join,
  resolve,
  sep,
} = require('node:path');

const root = realpathSync(resolve(__dirname, '../../..'));
const maxBytes = 16384;
const id = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/u;

class LicenseError extends Error {}
function requireField(ok, code = 'FORMAT') {
  if (!ok) throw new LicenseError('OPENCORE_LICENSE_' + code);
}

// Do not surface paths, key parser errors, customer names or document contents.
function safe(code, operation) {
  try {
    return operation();
  } catch (e) {
    if (e instanceof LicenseError) throw e;
    throw new LicenseError('OPENCORE_LICENSE_' + code);
  }
}

function external(path) {
  requireField(typeof path === 'string' && isAbsolute(path), 'PATH');
  const file = join(realpathSync(dirname(path)), basename(path));
  requireField(file !== root && !file.startsWith(root + sep), 'PATH');
  return file;
}

function read(path, secret = false) {
  return safe('FILE', () => {
    const fd = openSync(
      external(path),
      constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
    );
    try {
      const stat = fstatSync(fd);
      requireField(
        stat.isFile() &&
          stat.nlink === 1 &&
          stat.size > 0 &&
          stat.size <= maxBytes,
        'FILE',
      );
      requireField(
        secret
          ? stat.uid === process.getuid() &&
              [0o400, 0o600].includes(stat.mode & 0o7777)
          : (stat.mode & 0o022) === 0,
        'PERMISSIONS',
      );
      const bytes = Buffer.alloc(stat.size);
      requireField(readSync(fd, bytes) === stat.size, 'FILE');
      return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(
        bytes,
      );
    } finally {
      closeSync(fd);
    }
  });
}

function writeNew(files) {
  safe('FILE', () => {
    const created = [];
    try {
      for (const [path, data] of files) {
        const file = external(path);
        const fd = openSync(file, 'wx', 0o600);
        created.push(file);
        try {
          writeFileSync(fd, data);
        } finally {
          closeSync(fd);
        }
      }
    } catch (e) {
      for (const file of created) unlinkSync(file);
      throw e;
    }
  });
}

function key(path, secret = false) {
  const pem = read(path, secret);
  return safe('KEY', () => {
    // createPublicKey can also accept private keys. Never accept one for verification.
    const label = /^-----BEGIN (PRIVATE|PUBLIC) KEY-----\n/u.exec(pem)?.[1];
    requireField(label === (secret ? 'PRIVATE' : 'PUBLIC'), 'KEY');
    const parsed = secret ? createPrivateKey(pem) : createPublicKey(pem);
    requireField(parsed.asymmetricKeyType === 'ed25519', 'KEY');
    requireField(
      parsed.export({ format: 'pem', type: secret ? 'pkcs8' : 'spki' }) === pem,
      'KEY',
    );
    return parsed;
  });
}

function date(value) {
  requireField(typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/u.test(value));
  const instant = Date.parse(value + 'T00:00:00.000Z');
  requireField(
    Number.isFinite(instant) &&
      new Date(instant).toISOString().slice(0, 10) === value,
  );
  return value;
}

function claims({
  customer,
  installationId,
  licenseId,
  validFrom,
  validUntil,
}) {
  requireField(
    typeof customer === 'string' &&
      customer.length > 0 &&
      customer.length <= 128 &&
      customer === customer.trim() &&
      !/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(customer),
  );
  for (const value of [installationId, licenseId])
    requireField(typeof value === 'string' && id.test(value));
  requireField(date(validFrom) <= date(validUntil));
  return {
    product: 'opencore',
    customer,
    installationId,
    licenseId,
    validFrom,
    validUntil,
  };
}

function payload(values) {
  return Buffer.from(JSON.stringify({ version: 1, ...values }));
}
function document(values, signature) {
  return JSON.stringify({ version: 1, ...values, signature });
}

function verifyLicense(input) {
  return safe('FORMAT', () => {
    const raw = read(input.licensePath);
    const record = JSON.parse(raw);
    const values = claims(record);
    const signature = record.signature;
    requireField(
      typeof signature === 'string' && /^[\w-]{86}$/u.test(signature),
    );
    const bytes = Buffer.from(signature, 'base64url');
    requireField(bytes.toString('base64url') === signature);
    // Reconstruct the whole envelope. Reject duplicate keys and unsigned extensions.
    const canonical = document(values, signature);
    requireField(raw === canonical || raw === canonical + '\n');
    requireField(
      verify(null, payload(values), key(input.publicKeyPath), bytes),
      'SIGNATURE',
    );
    requireField(
      values.customer === input.customer &&
        values.installationId === input.installationId &&
        (input.licenseId === undefined || values.licenseId === input.licenseId),
      'BINDING',
    );
    const today = new Date(Date.now()).toISOString().slice(0, 10);
    requireField(today >= values.validFrom, 'NOT_YET_VALID');
    requireField(today <= values.validUntil, 'EXPIRED');
    return values;
  });
}

function cli([command, ...args]) {
  const required = new Map([
    ['keygen', ['private', 'public']],
    [
      'issue',
      [
        'private',
        'out',
        'customer',
        'installation',
        'license',
        'from',
        'until',
      ],
    ],
    ['verify', ['public', 'file', 'customer', 'installation']],
  ]).get(command);
  requireField(required && args.length % 2 === 0, 'USAGE');
  const flags = Object.create(null);
  for (let i = 0; i < args.length; i += 2) {
    const name = args[i].slice(2);
    const value = args[i + 1];
    requireField(
      args[i].startsWith('--') &&
        (required.includes(name) ||
          (command === 'verify' && name === 'license')) &&
        !(name in flags) &&
        value &&
        !value.startsWith('--'),
      'USAGE',
    );
    flags[name] = value;
  }
  requireField(
    required.every((k) => k in flags),
    'USAGE',
  );
  if (command === 'keygen') {
    const { privateKey, publicKey } = generateKeyPairSync('ed25519', {
      privateKeyEncoding: { format: 'pem', type: 'pkcs8' },
      publicKeyEncoding: { format: 'pem', type: 'spki' },
    });
    writeNew([
      [flags.private, privateKey],
      [flags.public, publicKey],
    ]);
    return {
      status: 'created',
      publicKeySha256: createHash('sha256').update(publicKey).digest('hex'),
    };
  }
  const target = {
    customer: flags.customer,
    installationId: flags.installation,
    licenseId: flags.license,
  };
  if (command === 'issue') {
    const values = claims({
      ...target,
      validFrom: flags.from,
      validUntil: flags.until,
    });
    const signature = sign(
      null,
      payload(values),
      key(flags.private, true),
    ).toString('base64url');
    writeNew([[flags.out, document(values, signature) + '\n']]);
    return { status: 'issued' };
  }
  const verified = verifyLicense({
    ...target,
    publicKeyPath: flags.public,
    licensePath: flags.file,
  });
  return {
    status: 'verified',
    product: verified.product,
    validUntil: verified.validUntil,
  };
}

const help = [
  'OpenCore 离线授权 · 使用安装目录之外的绝对路径，日期按 UTC 计算',
  '  keygen --private PATH --public PATH',
  '  issue --private PATH --out PATH --customer NAME --installation ID --license ID --from YYYY-MM-DD --until YYYY-MM-DD',
  '  verify --public PATH --file PATH --customer NAME --installation ID [--license ID]',
  '私钥仅限签发方保管。核对公钥指纹后再验签。详见 docs/deployment/opencore-license.md。',
].join('\n');

if (
  require.main === module &&
  process.argv.length === 3 &&
  process.argv[2] === '--help'
) {
  console.log(help);
} else if (require.main === module) {
  try {
    console.log(
      JSON.stringify(safe('FAILED', () => cli(process.argv.slice(2)))),
    );
  } catch (error) {
    console.error(error.message);
    if (error.message === 'OPENCORE_LICENSE_USAGE') console.error(help);
    process.exitCode = 1;
  }
}

module.exports = { verifyLicense };
