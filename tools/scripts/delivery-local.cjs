// The local driver uses object keys as relative paths only inside a dedicated,
// offline root. Archive objects themselves always have numeric file names.
const { createHash } = require('node:crypto');
const { constants, createReadStream } = require('node:fs');
const {
  lstat,
  mkdir,
  open,
  readdir,
  realpath,
  rmdir,
  unlink,
} = require('node:fs/promises');
const { homedir } = require('node:os');
const { dirname, join, resolve, sep } = require('node:path');
const { pipeline } = require('node:stream/promises');

function assertLocalKey(key) {
  if (
    typeof key !== 'string' ||
    key.trim() !== key ||
    key.includes('\\') ||
    key.includes(':') ||
    key.includes('\0') ||
    key.split('/').some((part) => !part || part === '.' || part === '..')
  )
    throw new Error('Unsafe local object key.');
}

function contains(directory, path) {
  return path === directory || path.startsWith(directory + sep);
}

async function directory(path) {
  if (!(await lstat(path)).isDirectory() || (await realpath(path)) !== path)
    throw new Error('Local storage requires real directories without links.');
}

async function regular(path) {
  const stat = await lstat(path);
  if (!stat.isFile() || stat.nlink !== 1)
    throw new Error('Expected a regular local file without links.');
  return stat;
}

async function copy(source, target) {
  await regular(source);
  const output = await open(target, 'wx', 0o600);
  try {
    await pipeline(
      createReadStream(source, {
        flags: constants.O_RDONLY | constants.O_NOFOLLOW,
      }),
      output.createWriteStream(),
    );
  } catch (error) {
    await unlink(target);
    throw error;
  } finally {
    await output.close();
  }
}

function localStorage(env) {
  const root = resolve(
    env.FILE_STORAGE_LOCAL_ROOT?.trim() || '.opencore/storage',
  );
  if (
    root === dirname(root) ||
    contains(root, process.cwd()) ||
    contains(root, homedir())
  )
    throw new Error('Use a dedicated FILE_STORAGE_LOCAL_ROOT.');

  async function* walk(dir, prefix) {
    await directory(dir);
    for (const name of (await readdir(dir)).sort()) {
      const key = prefix + name;
      assertLocalKey(key);
      const path = join(dir, name);
      const info = await lstat(path);
      if (info.isDirectory()) yield* walk(path, key + '/');
      else {
        await regular(path);
        yield key;
      }
    }
  }

  async function objectPath(key, create = false) {
    assertLocalKey(key);
    await directory(root);
    let current = root;
    const parts = key.split('/');
    for (const part of parts.slice(0, -1)) {
      current = join(current, part);
      if (create) {
        try {
          await mkdir(current, { mode: 0o700 });
        } catch (error) {
          if (error.code !== 'EEXIST') throw error;
        }
      }
      await directory(current);
    }
    return join(current, parts.at(-1));
  }

  return {
    driver: 'local',
    async separate(snapshot) {
      const archive = resolve(snapshot);
      if (contains(root, archive) || contains(archive, root))
        throw new Error(
          'Local storage and snapshot directories must be separate.',
        );
      await directory(root);
      await directory(dirname(archive));
    },
    async assertEmpty() {
      await directory(root);
      if ((await readdir(root)).length)
        throw new Error('Use a dedicated empty local storage directory.');
    },
    list: () => walk(root, ''),
    async download(key, path) {
      await copy(await objectPath(key), path);
    },
    async upload(entry, path) {
      await copy(path, await objectPath(entry.key, true));
    },
    async checksum(key) {
      const file = await objectPath(key);
      await regular(file);
      const hash = createHash('sha256');
      for await (const chunk of createReadStream(file, {
        flags: constants.O_RDONLY | constants.O_NOFOLLOW,
      })) {
        hash.update(chunk);
      }
      return hash.digest('hex');
    },
    async remove(key) {
      const file = await objectPath(key);
      await regular(file);
      await unlink(file);
      // Only remove empty directories from our initially empty target.
      for (let dir = dirname(file); dir !== root; dir = dirname(dir)) {
        try {
          await rmdir(dir);
        } catch (error) {
          if (error.code === 'ENOTEMPTY') break;
          throw error;
        }
      }
    },
  };
}

// FileAsset also supports metadata-only registration. Without a recorded
// content digest we cannot distinguish those rows from missing objects.
// Report them explicitly, never count them as a successful binary backup.
function auditLocalReferences(references, objects) {
  const byKey = new Map(objects.map((entry) => [entry.key, entry]));
  const fingerprint = createHash('sha256');
  let matched = 0;
  let unresolved = 0;
  for (const [key, size, checksum, kind] of references) {
    fingerprint.update(JSON.stringify([key, size, checksum, kind]) + '\n');
    const object = byKey.get(key);
    const digest = /^(?:sha256:)?([a-f0-9]{64})$/i
      .exec(checksum)?.[1]
      ?.toLowerCase();
    if (!object) {
      if (kind === 'avatar' || digest)
        throw new Error('A referenced local attachment is missing.');
      unresolved++;
      continue;
    }
    if (
      (size != null && size !== object.size) ||
      (digest && digest !== object.sha256)
    )
      throw new Error('Local attachment size or checksum mismatch.');
    matched++;
  }
  return { matched, unresolved, fingerprint: fingerprint.digest('hex') };
}

module.exports = { localStorage, assertLocalKey, auditLocalReferences };
