#!/usr/bin/env node
// Release only committed blobs. The customer's verifier needs Node and GNU tar,
// but no Git checkout, package dependencies or access to the origin.
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  unlinkSync,
  writeFileSync,
} = require('node:fs');
const { basename, dirname, join, resolve, sep } = require('node:path');
const { isDeepStrictEqual, parseArgs } = require('node:util');
const { gunzipSync, gzipSync } = require('node:zlib');

const limit = 128 * 1024 * 1024;
const metadata = 'opencore-release.json';
const usage =
  'Use build --version 0.2.0-rc.1 --out DIRECTORY or verify --file ARCHIVE [--sha256 EXPECTED]';

function check(ok, message) {
  if (!ok) throw new Error(message);
}

function command(name, args, input) {
  return execFileSync(name, args, {
    input,
    maxBuffer: limit,
    stdio: ['pipe', 'pipe', 'pipe'],
    env: { ...process.env, LC_ALL: 'C', TAR_OPTIONS: '' },
  });
}

function git(...args) {
  return command('git', args).toString().trimEnd();
}

function release(version, commit) {
  check(
    typeof version === 'string' &&
      version.length <= 64 &&
      /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-[a-z][a-z0-9-]*(?:\.[a-z0-9-]+)*)?$/.test(
        version,
      ),
    'Invalid version. Expected e.g. 0.2.0-rc.1.',
  );
  check(
    typeof commit === 'string' && /^[0-9a-f]{40}$/.test(commit),
    'Invalid commit.',
  );
  return { product: 'opencore', version, commit };
}

function checkPath(path) {
  const segments = path.split('/');
  const leaf = basename(path).toLowerCase();
  check(
    segments.every(
      (s) => /^[A-Za-z0-9@+_.-]+$/.test(s) && s !== '.' && s !== '..',
    ),
    'Unsafe source path.',
  );
  check(path.toLowerCase() !== metadata, 'Reserved release metadata path.');
  check(
    (path === '.env.example' ||
      !segments.some((s) => /[.]env([.]|$)/i.test(s))) &&
      (path === 'apps/admin/.npmrc' || leaf !== '.npmrc') &&
      !segments.includes('.opencore') &&
      !segments.some((s) =>
        /^(?:\.git|\.ssh|\.aws|\.gnupg|\.nx|node_modules|dist|coverage|backups?|secrets?|credentials?|\.netrc|\.pgpass|id_rsa|id_ed25519)(?:$|\.)/i.test(
          s,
        ),
      ) &&
      !/\.(?:pem|p12|pfx|der|key|jks|kdbx|sqlite3?|db|dump|bak|backup|log|tgz|gz|zip|tar|7z|xz|bz2|zst)$/.test(
        leaf,
      ) &&
      !/(?:^|[-_.])(?:private|secrets?|credentials?|licenses?)(?:[-_.].+)?\.(?:json|txt|ya?ml)$/.test(
        leaf,
      ) &&
      ((leaf === 'migration.sql' && path.startsWith('prisma/migrations/')) ||
        !leaf.endsWith('.sql')),
    'Sensitive or generated source path rejected: ' + path,
  );
}

function committedFiles(commit) {
  const files = new Map();
  for (const line of git('ls-tree', '-rz', '--full-tree', commit)
    .split('\0')
    .filter(Boolean)) {
    const match = /^100(?:644|755) blob ([a-f0-9]{40})\t(.+)$/.exec(line);
    check(match, 'Unsafe source entry. Links and submodules are unsupported.');
    // This tracked automation checkpoint belongs to the build workspace.
    if (match[2] === '.opencore/quality-cycle/state.json') continue;
    checkPath(match[2]);
    files.set(match[2], match[1]);
  }
  return files;
}

function inspect(tar, info, expected) {
  // Inspect in memory without unpacking to any path supplied by the archive.
  const prefix = 'opencore-' + info.version + '/';
  const listing = command(
    'tar',
    ['--numeric-owner', '--quoting-style=escape', '-tvf', '-'],
    tar,
  ).toString();
  const contents = command('tar', ['-xOf', '-'], tar);
  const seen = new Set();
  let offset = 0;
  for (const line of listing.trimEnd().split('\n')) {
    const item =
      /^([d-])(?:rwxr-xr-x|rw-r--r--) 0\/0\s+(\d+) \S+ \S+ (.+)$/.exec(line);
    check(item && item[3].startsWith(prefix), 'Unsafe archive entry or link.');
    const path = item[3].slice(prefix.length);
    const size = Number(item[2]);
    if (item[1] === 'd') {
      check(size === 0 && (!path || path.endsWith('/')), 'Invalid directory.');
      if (path) {
        const dir = path.slice(0, -1);
        check(
          !dir.split('/').some((s) => !s || s === '.' || s === '..') &&
            /^[A-Za-z0-9@+_.\/-]+$/.test(dir),
          'Unsafe directory.',
        );
      }
      continue;
    }
    check(!seen.has(path), 'Duplicate archive entry.');
    seen.add(path);
    const bytes = contents.subarray(offset, offset + size);
    offset += size;
    check(bytes.length === size, 'Archive size mismatch.');
    if (path === metadata) {
      check(
        bytes.toString() === JSON.stringify(info) + '\n',
        'Release metadata mismatch.',
      );
      continue;
    }
    checkPath(path);
    if (path === 'package.json') {
      check(
        JSON.parse(bytes).name === 'opencore',
        'Expected an OpenCore workspace.',
      );
    }
    if (path === 'apps/admin/.npmrc') {
      check(
        bytes.toString().trim() === 'legacy-peer-deps=true',
        'Unexpected admin .npmrc content.',
      );
    }
    check(
      !/-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----|(?:^|:)_(?:auth(?:Token)?|password)\s*=/im.test(
        bytes.toString('latin1'),
      ),
      'Sensitive credential material in ' + path,
    );
    if (expected) {
      // Git attributes and local archive configuration must not change source bytes.
      const hash = createHash('sha1')
        .update('blob ' + size + '\0')
        .update(bytes)
        .digest('hex');
      check(expected.get(path) === hash, 'Git blob mismatch: ' + path);
    }
  }
  check(
    offset === contents.length &&
      seen.has(metadata) &&
      seen.has('package.json') &&
      seen.has('pnpm-lock.yaml') &&
      (!expected || seen.size === expected.size + 1),
    'Missing release metadata or committed files.',
  );
}

function describe(info, archive, data) {
  return {
    ...info,
    archive,
    bytes: data.length,
    sha256: createHash('sha256').update(data).digest('hex'),
  };
}

function build({ version, out }) {
  check(out, usage);
  const root = process.cwd();
  check(
    git('rev-parse', '--show-toplevel') === root,
    'Run from the Git repository root.',
  );
  const info = release(version, git('rev-parse', '--verify', 'HEAD^{commit}'));
  check(
    !git('status', '--porcelain=v1', '--untracked-files=all'),
    'A clean Git worktree is required.',
  );
  const files = committedFiles(info.commit);
  const base = 'opencore-' + version;
  const tar = command('git', [
    '-c',
    'tar.umask=0022',
    '-c',
    'core.autocrlf=false',
    'archive',
    '--format=tar',
    '--add-virtual-file=' +
      base +
      '/' +
      metadata +
      ':' +
      JSON.stringify(info) +
      '\n',
    '--prefix=' + base + '/',
    info.commit,
    '--',
    '.',
    ':(exclude).opencore',
  ]);
  inspect(tar, info, files);
  const data = gzipSync(tar, { level: 9 });
  const manifest = describe(info, base + '.tar.gz', data);
  const outside = (p) =>
    check(
      p !== root && !p.startsWith(root + sep),
      'Write the release outside the source repository.',
    );
  let ancestor = resolve(out);
  outside(ancestor);
  while (!existsSync(ancestor)) ancestor = dirname(ancestor);
  outside(realpathSync(ancestor));
  mkdirSync(resolve(out), { recursive: true, mode: 0o700 });
  const target = realpathSync(resolve(out));
  outside(target);
  const file = join(target, manifest.archive);
  const opts = { flag: 'wx', mode: 0o600 };
  writeFileSync(file, data, opts);
  try {
    writeFileSync(
      join(target, base + '.manifest.json'),
      JSON.stringify(manifest, null, 2) + '\n',
      opts,
    );
  } catch (error) {
    unlinkSync(file);
    throw error;
  }
  return manifest;
}

function readRegular(path, maximum) {
  const stat = lstatSync(path);
  check(
    stat.isFile() && stat.size > 0 && stat.size <= maximum,
    'Expected a regular, bounded file. Links are not allowed.',
  );
  return readFileSync(path);
}

function verify({ file, sha256 }) {
  check(file && file.endsWith('.tar.gz'), usage);
  const name = basename(file, '.tar.gz');
  const manifest = JSON.parse(
    readRegular(join(dirname(file), name + '.manifest.json'), 4096),
  );
  const info = release(manifest.version, manifest.commit);
  const data = readRegular(file, limit);
  const actual = describe(info, basename(file), data);
  check(
    actual.sha256 === manifest.sha256 &&
      (sha256 === undefined || sha256 === actual.sha256),
    'SHA256 digest mismatch.',
  );
  check(
    name === 'opencore-' + info.version && isDeepStrictEqual(manifest, actual),
    'Invalid manifest.',
  );
  inspect(gunzipSync(data, { maxOutputLength: limit }), info);
  return actual;
}

function main([action, ...args]) {
  check(action === 'build' || action === 'verify', usage);
  const names = action === 'build' ? ['version', 'out'] : ['file', 'sha256'];
  const { values, tokens } = parseArgs({
    args,
    tokens: true,
    options: Object.fromEntries(
      names.map((name) => [name, { type: 'string' }]),
    ),
  });
  check(tokens.length === Object.keys(values).length, 'Duplicate option.');
  console.log(
    JSON.stringify(action === 'build' ? build(values) : verify(values)),
  );
}

try {
  main(process.argv.slice(2));
} catch (error) {
  console.error(
    error instanceof SyntaxError ? 'Invalid manifest.' : error.message,
  );
  process.exitCode = 1;
}
