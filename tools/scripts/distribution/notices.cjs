// Offline inventory for release review. Read manifests as data, never require
// an installed package's entry point or copy the contents of its notice files.
const { createHash } = require('node:crypto');
const { lstatSync, readFileSync, readdirSync } = require('node:fs');
const { createRequire } = require('node:module');
const { join, resolve } = require('node:path');

// Nx already pins this parser in OpenCore's frozen dependency tree.
const yaml = createRequire(require.resolve('nx/package.json'))('yaml');
const groups = ['dependencies', 'devDependencies', 'optionalDependencies'];
const simple = new Set([
  'MIT',
  'MIT-0',
  'ISC',
  '0BSD',
  'BSD-2-Clause',
  'BSD-3-Clause',
  'Apache-2.0',
  'CC0-1.0',
  'Unlicense',
]);
const registryId =
  /^(?:@[a-zA-Z0-9_.-]+\/)?[a-zA-Z0-9_.-]+@\d+\.\d+\.\d+(?:[-+][a-zA-Z0-9_.+-]+)?$/;
const identifier = /^[a-zA-Z0-9][a-zA-Z0-9.+-]{0,63}$/;
const noticeName =
  /^(?:licen[cs]e|copying|copyright|notice|patents)(?:[._-][a-zA-Z0-9-]+)?(?:\.(?:txt|md|rst))?$/i;
const sorted = (values) => [...new Set(values)].sort();
const baseId = (key) => key.split('(', 1)[0];

function manifest(dir) {
  const file = join(dir, 'package.json');
  if (!lstatSync(file, { throwIfNoEntry: false })?.isFile()) return;
  return JSON.parse(readFileSync(file, 'utf8'));
}

function graph(root, lock) {
  if (
    lock.lockfileVersion !== '9.0' ||
    !lock.importers?.['.'] ||
    !lock.snapshots ||
    !lock.packages
  )
    throw Error('Invalid pnpm v9 lockfile');
  const packages = new Map();
  for (const id of Object.keys(lock.packages)) {
    if (!registryId.test(id)) throw Error('Unsupported non-registry package');
    packages.set(id, { direct: new Set(), origins: new Set(), copies: [] });
  }

  // A snapshot can include a patch hash and multiple peer contexts. Traverse
  // the exact snapshot first, then consolidate package versions in the report.
  const seen = new Set();
  function visit(name, version, origin, workspace) {
    if (version.startsWith('link:')) return;
    const reference = name + '@' + version;
    const key = Object.hasOwn(lock.snapshots, reference) ? reference : version; // npm alias
    const entry = packages.get(baseId(key));
    if (!entry || !Object.hasOwn(lock.snapshots, key))
      throw Error('Unknown lockfile dependency');
    if (workspace) entry.direct.add(workspace);
    entry.origins.add(origin);
    const marker = origin + ':' + key;
    if (seen.has(marker)) return;
    seen.add(marker);
    for (const category of groups) {
      for (const [child, ref] of Object.entries(
        lock.snapshots[key][category] ?? {},
      ))
        visit(child, ref, origin);
    }
  }
  for (const [workspace, importer] of Object.entries(lock.importers)) {
    let dir = root;
    if (workspace !== '.') {
      if (!/^(?:apps|packages|tools)\/[a-zA-Z0-9_-]+$/.test(workspace))
        throw Error('Unsupported workspace');
      for (const segment of workspace.split('/')) {
        dir = join(dir, segment);
        if (!lstatSync(dir).isDirectory()) throw Error('Linked workspace');
      }
    }
    const pkg = manifest(dir);
    if (!pkg) throw Error('Missing workspace manifest');
    for (const category of groups) {
      const direct = Object.keys(pkg[category] ?? {});
      const locked = importer[category] ?? {};
      if (direct.length !== Object.keys(locked).length)
        throw Error('Dependency count mismatch');
      for (const name of direct) {
        if (!Object.hasOwn(locked, name)) throw Error('Dependency mismatch');
        visit(name, locked[name].version, category, workspace);
      }
    }
  }
  return packages;
}

function directories(dir) {
  if (!lstatSync(dir, { throwIfNoEntry: false })?.isDirectory()) return [];
  return readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !d.name.startsWith('.'))
    .map((d) => d.name);
}

function installed(root, packages) {
  const modules = join(root, 'node_modules');
  if (!lstatSync(modules).isDirectory())
    throw Error('Expected pnpm installation');
  const store = join(modules, '.pnpm');
  for (const slot of directories(store)) {
    if (slot === 'node_modules') continue;
    const dir = join(store, slot, 'node_modules');
    for (const key of directories(dir)) {
      const names = key.startsWith('@')
        ? directories(join(dir, key)).map((name) => key + '/' + name)
        : [key];
      for (const name of names) {
        const location = join(dir, name);
        const pkg = manifest(location);
        if (pkg?.name !== name) continue;
        const entry = packages.get(name + '@' + pkg.version);
        if (!entry) continue; // e.g. stale virtual store directories
        const files = readdirSync(location, { withFileTypes: true })
          .filter((f) => f.isFile() && noticeName.test(f.name))
          .map((f) => f.name);
        entry.copies.push({ license: pkg.license ?? pkg.licenses, files });
      }
    }
  }
}

function describe(id, entry, patched) {
  const reasons = new Set(),
    licenses = new Set();
  let empty = 0;
  for (const copy of entry.copies) {
    const value = copy.license;
    if (
      value == null ||
      value === '' ||
      (Array.isArray(value) && !value.length)
    ) {
      empty++;
      continue;
    }
    if (typeof value !== 'string') reasons.add('legacy');
    for (const item of Array.isArray(value) ? value : [value]) {
      const raw = typeof item === 'object' ? item?.type : item;
      // Keep bounded SPDX-like expressions, never URLs or raw license objects.
      if (
        typeof raw !== 'string' ||
        raw.length > 180 ||
        !raw
          .replace(/[()]/g, ' ')
          .trim()
          .split(/\s+/)
          .every((token) => identifier.test(token))
      ) {
        reasons.add('nonstandard');
        continue;
      }
      const license = raw.trim();
      licenses.add(license);
      if (!simple.has(license)) reasons.add('check-expression');
    }
  }
  if (empty) reasons.add('missing');
  if (licenses.size > 1) reasons.add('multiple');
  if (patched) reasons.add('patched');
  return {
    id,
    licenses: sorted(licenses),
    status:
      empty === entry.copies.length
        ? 'undeclared'
        : reasons.size
          ? 'review'
          : 'declared',
    reasons: sorted(reasons),
    direct: sorted(entry.direct),
    origins: sorted(entry.origins),
    noticeFiles: sorted(entry.copies.flatMap((copy) => copy.files)),
  };
}

function inventory(root) {
  const file = join(root, 'pnpm-lock.yaml');
  if (!lstatSync(file).isFile()) throw Error('Expected a regular lockfile');
  const text = readFileSync(file, 'utf8');
  const lock = yaml.parse(text);
  const graphEntries = graph(root, lock);
  installed(root, graphEntries);
  const packages = [],
    notInstalled = [],
    summary = {
      locked: graphEntries.size,
      installed: 0,
      notInstalled: 0,
      declared: 0,
      review: 0,
      undeclared: 0,
    };
  for (const id of sorted(graphEntries.keys())) {
    const entry = graphEntries.get(id);
    if (!entry.copies.length) {
      notInstalled.push(id);
      summary.notInstalled++;
      continue;
    }
    const metadata = describe(
      id,
      entry,
      Object.hasOwn(lock.patchedDependencies ?? {}, id),
    );
    packages.push(metadata);
    summary.installed++;
    summary[metadata.status]++;
  }
  if (!packages.length) throw Error('No installed packages found');
  return {
    lockSha256: createHash('sha256').update(text).digest('hex'),
    summary,
    packages,
    notInstalled,
  };
}
module.exports = { inventory };

if (require.main === module) {
  try {
    process.stdout.write(
      JSON.stringify(inventory(resolve(__dirname, '../../..')), null, 2) + '\n',
    );
  } catch {
    console.error(
      'Could not inventory dependencies. Check workspace manifests and run pnpm install --frozen-lockfile with the default pnpm v9 lockfile layout.',
    );
    process.exitCode = 1;
  }
}
