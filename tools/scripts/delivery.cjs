#!/usr/bin/env node
// Offline database and attachment snapshots for a dedicated OpenCore installation.
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const {
  createReadStream,
  createWriteStream,
  openSync,
  closeSync,
} = require('node:fs');
const {
  lstat,
  mkdir,
  readFile,
  rename,
  writeFile,
} = require('node:fs/promises');
const { createRequire } = require('node:module');
const { join, resolve } = require('node:path');
const { pipeline } = require('node:stream/promises');
const { isDeepStrictEqual } = require('node:util');
const Redis = require('ioredis');
const { Client: PgClient } = require('pg');
const { Client } = createRequire(
  resolve(__dirname, '../../packages/file/package.json'),
)('minio');

const metricsSql = `
SELECT json_build_object(
  'deliverySchema',to_regclass('public."StudioArchive"') IS NOT NULL OR to_regclass('public."StudioSubscription"') IS NOT NULL,
  'extensionSchema',to_regclass('public."StudioSignal"') IS NOT NULL,
  'supplySchema', to_regclass('public."BusinessOrder"') IS NOT NULL,
  'studioSchema', CASE
    WHEN to_regclass('public."StudioTemplateVersion"') IS NOT NULL THEN 2
    WHEN to_regclass('public."StudioModule"') IS NOT NULL THEN 1
    ELSE 0 END,
  'users', (SELECT count(*) FROM "User"),
  'roles', (SELECT count(*) FROM "Role"),
  'memberships', (SELECT count(*) FROM "TenantMembership"),
  'grants', (SELECT count(*) FROM "TenantMembershipRole"),
  'customers', (SELECT count(*) FROM "BusinessCustomer"),
  'tickets', (SELECT count(*) FROM "Ticket"),
  'files', (SELECT count(*) FROM "FileAsset"),
  'contracts', (SELECT count(*) FROM "BusinessContract"),
  'receivables', (SELECT count(*) FROM "BusinessReceivable"),
  'totals', (SELECT json_object_agg(currency, amounts) FROM (
     SELECT currency, json_build_array(sum(amount)::text, sum("paidAmount")::text) AS amounts
     FROM "BusinessReceivable" GROUP BY currency
  ) balances)
)`;

// Compare posting and stock state without storing warehouse, customer, SKU or
// voucher identifiers in the manifest. Use text for money to keep every cent.
// Hash each balance with its company and location so offsetting discrepancies
// in different warehouses cannot be hidden by a matching total.
const supplySql = `
SELECT json_build_object(
  'suppliers', (SELECT count(*) FROM public."BusinessSupplier"),
  'warehouses', (SELECT count(*) FROM public."BusinessWarehouse"),
  'stocks', (SELECT count(*) FROM public."BusinessStock"),
  'stockFingerprint', (SELECT encode(sha256(convert_to(string_agg(
      json_build_array("tenantId","warehouseId","productId","onHand"::text,"minimum"::text,revision)::text,
      E'\\n' ORDER BY id COLLATE "C"),'UTF8')),'hex') FROM public."BusinessStock"),
  'movements', (SELECT count(*) FROM public."BusinessMovement"),
  'events', (SELECT count(*) FROM public."BusinessOrderEvent"),
  'lines', (SELECT count(*) FROM public."BusinessOrderLine"),
  'reviews', (SELECT count(*) FROM public."CollaborationApprovalLite" WHERE "supplyOrderId" IS NOT NULL),
  'pending', (SELECT count(*) FROM public."CollaborationApprovalLite" WHERE "supplyOrderId" IS NOT NULL AND status='pending'),
  'sales', count(*) FILTER (WHERE kind='sale'),
  'purchases', count(*) FILTER (WHERE kind='purchase'),
  'receivedCny', coalesce(sum("receivedValue"),0)::numeric(38,2)::text,
  'paidCny', coalesce(sum(paid),0)::numeric(38,2)::text,
  'outstandingCny', coalesce(sum(greatest("receivedValue"-paid,0)),0)::numeric(38,2)::text,
  'refundCny', coalesce(sum(greatest(paid-"receivedValue",0)),0)::numeric(38,2)::text
) FROM public."BusinessOrder"`;

// Counts alone cannot detect a wrong ballot, binding, event cursor or saved
// workflow. Aggregate fixed-size row digests so the manifest contains no
// employee identifiers or form data. The row kind separates the four tables.
const extensionSql = `
WITH configured AS (
 SELECT * FROM public."StudioModule" WHERE extension IS NOT NULL OR features IS NOT NULL
), items AS (
 SELECT jsonb_build_array('module',m) AS data FROM configured m
 UNION ALL
 SELECT jsonb_build_array('version',v) FROM public."StudioVersion" v JOIN configured m
 ON m."tenantId"=v."tenantId" AND m.id=v."moduleId"
 UNION ALL
 SELECT jsonb_build_array('record',r) FROM public."StudioRecord" r JOIN configured m
 ON m."tenantId"=r."tenantId" AND m.id=r."moduleId"
 UNION ALL
 SELECT jsonb_build_array('signal',s) FROM public."StudioSignal" s
), hashes AS (
 SELECT sha256(convert_to(data::text,'UTF8')) AS h FROM items
)
SELECT json_build_object(
  'installations',(SELECT count(*) FROM configured WHERE extension IS NOT NULL),
  'companySettings',(SELECT count(*) FROM configured WHERE features IS NOT NULL),
  'activeBallots',(SELECT count(*) FROM public."StudioRecord" WHERE status='pending' AND steps->"stepIndex" ? 'ballot'),
  'signals',(SELECT count(*) FROM public."StudioSignal"),
  'fingerprint',encode(sha256(string_agg(h,''::bytea ORDER BY h)),'hex')
) FROM hashes`;

// A restored report must preserve the original filters and decimals. A restored
// feed must preserve the precise grant, pause state and acknowledged position.
const deliverySql = `
WITH items AS (
 SELECT jsonb_build_array('archive',a) AS data FROM public."StudioArchive" a
 UNION ALL
 SELECT jsonb_build_array('subscription',s) FROM public."StudioSubscription" s
), hashes AS (SELECT sha256(convert_to(data::text,'UTF8')) AS h FROM items)
SELECT json_build_object(
  'archives',(SELECT count(*) FROM public."StudioArchive"),
  'subscriptions',(SELECT count(*) FROM public."StudioSubscription"),
  'paused',(SELECT count(*) FROM public."StudioSubscription" WHERE paused),
  'fingerprint',encode(sha256(string_agg(h,''::bytea ORDER BY h)),'hex')
) FROM hashes`;

// The same tool backs up pre-Studio, template-aware and supply instances.
// PostgreSQL resolves relation names even in an unreachable CASE arm, so
// reference the optional tables only after checking which schema is present.
function readMetrics(query) {
  const {
    studioSchema,
    supplySchema,
    extensionSchema,
    deliverySchema,
    ...metrics
  } = JSON.parse(query(metricsSql));
  if (deliverySchema) metrics.delivery = JSON.parse(query(deliverySql));
  if (extensionSchema) metrics.extensions = JSON.parse(query(extensionSql));
  if (supplySchema) metrics.supply = JSON.parse(query(supplySql));
  if (studioSchema === 0) return metrics;
  const templates =
    studioSchema === 2
      ? '(SELECT count(*) FROM public."StudioTemplateVersion")'
      : 'NULL';
  metrics.studio = JSON.parse(
    query(`
    SELECT json_build_object(
      'templateVersions', ${templates},
      'modules', (SELECT count(*) FROM public."StudioModule"),
      'enabled', (SELECT count(*) FROM public."StudioModule" WHERE status='enabled'),
      'versions', (SELECT count(*) FROM public."StudioVersion"),
      'records', count(*),
      'pending', count(*) FILTER (WHERE status='pending'),
      'events', coalesce(sum(jsonb_array_length(history)),0)
    ) FROM public."StudioRecord"`),
  );
  return metrics;
}

function required(env, key) {
  if (!env[key]?.trim()) throw new Error(`Missing ${key}`);
  return env[key].trim();
}

function postgres(env) {
  const url = new URL(required(env, 'DATABASE_URL'));
  const schema = url.searchParams.get('schema') || 'public';
  if (
    !['postgres:', 'postgresql:'].includes(url.protocol) ||
    schema !== 'public' ||
    !url.username ||
    !url.hostname ||
    url.pathname.length < 2
  ) {
    throw new Error('Expected a PostgreSQL database in the public schema.');
  }
  const container = env.OPENCORE_PG_CONTAINER;
  const settings = {
    PGUSER: decodeURIComponent(url.username),
    PGPASSWORD: decodeURIComponent(url.password),
    PGDATABASE: decodeURIComponent(url.pathname.slice(1)),
    PGHOST: container ? '127.0.0.1' : url.hostname,
    PGPORT: container ? '5432' : url.port || '5432',
    PGSSLMODE: url.searchParams.get('sslmode') || 'prefer',
    PGCONNECT_TIMEOUT: '10',
  };
  function run(program, args, input = 'ignore', output = 'pipe') {
    const executable = container ? 'docker' : program;
    const options = container
      ? [
          'exec',
          '-i',
          ...Object.keys(settings).flatMap((key) => ['--env', key]),
          '--',
          container,
          program,
          ...args,
        ]
      : args;
    try {
      return execFileSync(executable, options, {
        env: { ...env, ...settings },
        encoding: 'utf8',
        stdio: [input, output, 'pipe'],
      });
    } catch (error) {
      // Suppress connection strings and database row contents in operator logs.
      throw new Error(
        `PostgreSQL ${program} failed (${error.code ?? error.status}).`,
      );
    }
  }
  function query(sql) {
    return run('psql', [
      '-X',
      '-A',
      '-t',
      '-v',
      'ON_ERROR_STOP=1',
      '-c',
      sql,
    ]).trim();
  }
  return {
    metrics: () => readMetrics(query),
    async assertEmpty() {
      if (
        query(`SELECT count(*) FROM pg_class c JOIN pg_namespace n ON c.relnamespace = n.oid
         WHERE n.nspname NOT LIKE 'pg_%' AND n.nspname <> 'information_schema'
         AND c.relkind IN ('r','v','m','f','p','S')`) !== '0'
      ) {
        throw new Error('Restore requires an empty PostgreSQL database.');
      }
    },
    dump(file) {
      const fd = openSync(file, 'wx', 0o600);
      try {
        run(
          'pg_dump',
          [
            '--format=custom',
            '--no-owner',
            '--no-privileges',
            '--exclude-table-data=public."OnlineUserSession"',
          ],
          'ignore',
          fd,
        );
      } finally {
        closeSync(fd);
      }
    },
    restore(file) {
      const fd = openSync(file, 'r');
      try {
        run(
          'pg_restore',
          [
            '--dbname',
            settings.PGDATABASE,
            '--single-transaction',
            '--no-owner',
            '--no-privileges',
            '--exit-on-error',
          ],
          fd,
          'ignore',
        );
        // A recovery must not revive links already consumed after the snapshot.
        // Older installations predate the account recovery columns.
        query(`DO $$ BEGIN
          IF EXISTS (SELECT FROM information_schema.columns
            WHERE table_schema='public' AND table_name='User' AND column_name='passwordResetDigest') THEN
            UPDATE public."User" SET "passwordResetDigest"=NULL, "passwordResetExpiresAt"=NULL
            WHERE "passwordResetDigest" IS NOT NULL OR "passwordResetExpiresAt" IS NOT NULL;
          END IF;
        END $$`);
      } finally {
        closeSync(fd);
      }
    },
  };
}

function storage(env) {
  if (env.FILE_STORAGE_DRIVER !== 's3') {
    throw new Error('This snapshot command requires FILE_STORAGE_DRIVER=s3.');
  }
  const endpoint = new URL(required(env, 'S3_ENDPOINT'));
  if (
    !['https:', 'http:'].includes(endpoint.protocol) ||
    endpoint.pathname !== '/'
  ) {
    throw new Error('Expected an S3 endpoint origin.');
  }
  const bucket = required(env, 'S3_BUCKET');
  const client = new Client({
    endPoint: endpoint.hostname,
    useSSL: endpoint.protocol === 'https:',
    port: Number(endpoint.port || (endpoint.protocol === 'https:' ? 443 : 80)),
    accessKey: required(env, 'S3_ACCESS_KEY_ID'),
    secretKey: required(env, 'S3_SECRET_ACCESS_KEY'),
    region: env.S3_REGION || 'us-east-1',
    pathStyle: env.S3_FORCE_PATH_STYLE !== 'false',
  });

  return {
    async *list() {
      // The bucket is dedicated. User avatars can live outside S3_PREFIX.
      for await (const entry of client.listObjectsV2(bucket, '', true)) {
        yield entry.name;
      }
    },
    async download(key, path) {
      const { metaData } = await client.statObject(bucket, key);
      await pipeline(
        await client.getObject(bucket, key),
        createWriteStream(path, { flags: 'wx', mode: 0o600 }),
      );
      return metaData;
    },
    async upload(entry, path) {
      await client.fPutObject(bucket, entry.key, path, entry.metadata);
    },
    async checksum(key) {
      return digest(await client.getObject(bucket, key));
    },
    remove: (key) => client.removeObject(bucket, key),
  };
}

async function digest(stream) {
  const hash = createHash('sha256');
  for await (const chunk of stream) hash.update(chunk);
  return hash.digest('hex');
}

async function fileDigest(path) {
  if (!(await lstat(path)).isFile())
    throw new Error('Expected a regular snapshot file.');
  return digest(createReadStream(path));
}

async function requireFreshRedis(url) {
  const redis = new Redis(url, {
    lazyConnect: true,
    connectTimeout: 5000,
    retryStrategy: () => null,
  });
  // Connection errors are reported by the awaited connect/dbsize calls.
  redis.on('error', () => undefined);
  try {
    await redis.connect();
    if (await redis.dbsize())
      throw new Error('Restore requires an empty Redis database.');
  } finally {
    redis.disconnect();
  }
}

async function preflightDelivery(env, mode) {
  if (!['--delivery-install', '--delivery-upgrade'].includes(mode))
    throw new Error('Invalid delivery mode.');
  const installing = mode === '--delivery-install';
  const secret = required(env, 'AUTH_TOKEN_SECRET');
  if (secret.length < 32 || secret.includes('change-me')) {
    throw new Error(
      'Configure a unique AUTH_TOKEN_SECRET with at least 32 characters.',
    );
  }
  if (installing) {
    const password = required(env, 'BOOTSTRAP_ADMIN_PASSWORD');
    if (
      password.length < 12 ||
      /[<>]|change-me|local-bootstrap/i.test(password)
    ) {
      throw new Error(
        'Choose a unique initial administrator password with at least 12 characters.',
      );
    }
  }
  const url = required(env, 'DATABASE_URL');
  const redis = required(env, 'REDIS_URL');
  const files = storage(env);
  const db = new PgClient({
    connectionString: url,
    connectionTimeoutMillis: 10000,
  });
  await db.connect();
  try {
    const { rows } = await db.query(
      `SELECT to_regclass('public."User"') AS users`,
    );
    const exists =
      rows[0].users &&
      (await db.query('SELECT 1 FROM "User" LIMIT 1')).rowCount;
    if (installing && exists)
      throw new Error('Existing accounts detected. Use --delivery-upgrade.');
    if (!installing && !exists)
      throw new Error('An upgrade requires an initialized installation.');
  } finally {
    await db.end();
  }
  if (installing) {
    await requireFreshRedis(redis);
    await requireEmptyBucket(files);
  }
}

async function requireEmptyBucket(files) {
  for await (const key of files.list()) {
    if (key) throw new Error('Use a dedicated empty bucket.');
  }
}

function objectPath(dir, index) {
  // Never use an object key as a path on the local filesystem.
  return join(dir, 'objects', String(index));
}

async function backup(dir, db, files, prefix) {
  await mkdir(dir, { mode: 0o700 });
  await mkdir(join(dir, 'objects'), { mode: 0o700 });
  const metrics = db.metrics();
  const dump = join(dir, 'database.dump');
  db.dump(dump);
  const objects = [];
  for await (const key of files.list()) {
    const path = objectPath(dir, objects.length);
    const metadata = await files.download(key, path);
    objects.push({ key, metadata, sha256: await fileDigest(path) });
  }
  if (!isDeepStrictEqual(metrics, db.metrics())) {
    throw new Error(
      'The data changed during backup. Stop writers and retry with a new path.',
    );
  }
  const manifest = {
    version: 1,
    created: new Date().toISOString(),
    prefix,
    databaseSha256: await fileDigest(dump),
    metrics,
    objects,
  };
  const pending = join(dir, 'manifest.pending');
  await writeFile(pending, JSON.stringify(manifest, null, 2), {
    mode: 0o600,
    flag: 'wx',
  });
  await rename(pending, join(dir, 'manifest.json'));
  return manifest;
}

async function verify(dir) {
  const manifest = JSON.parse(
    await readFile(join(dir, 'manifest.json'), 'utf8'),
  );
  if (
    manifest.version !== 1 ||
    typeof manifest.prefix !== 'string' ||
    !manifest.metrics ||
    !Array.isArray(manifest.objects) ||
    !(await lstat(join(dir, 'objects'))).isDirectory()
  ) {
    throw new Error('Invalid or unsupported snapshot.');
  }
  if (
    (await fileDigest(join(dir, 'database.dump'))) !== manifest.databaseSha256
  ) {
    throw new Error('Database checksum mismatch.');
  }
  const seen = new Set();
  for (const [index, entry] of manifest.objects.entries()) {
    if (typeof entry.key !== 'string' || !entry.key || seen.has(entry.key)) {
      throw new Error('Invalid or duplicate object key.');
    }
    seen.add(entry.key);
    if ((await fileDigest(objectPath(dir, index))) !== entry.sha256) {
      throw new Error(`Attachment ${index} checksum mismatch.`);
    }
  }
  return manifest;
}

async function restore(dir, db, files, prefix, checkRedis) {
  const manifest = await verify(dir);
  if (manifest.prefix !== prefix)
    throw new Error('S3_PREFIX must match the source installation.');
  await db.assertEmpty();
  await checkRedis();
  await requireEmptyBucket(files);

  const uploaded = [];
  try {
    for (const [index, entry] of manifest.objects.entries()) {
      await files.upload(entry, objectPath(dir, index));
      uploaded.push(entry.key);
      if ((await files.checksum(entry.key)) !== entry.sha256) {
        throw new Error(`Restored object ${index} checksum mismatch.`);
      }
    }
  } catch (error) {
    for (const key of uploaded) await files.remove(key);
    throw error;
  }

  // pg_restore applies the entire database in one transaction. An interrupted
  // connection can leave its outcome unknown; never delete objects after this point.
  db.restore(join(dir, 'database.dump'));
  const actual = { ...db.metrics() };
  // Original v1 archives predate Studio counters, even when the database
  // already included those tables. Check every counter recorded at backup.
  if (!Object.hasOwn(manifest.metrics, 'studio')) delete actual.studio;
  if (!Object.hasOwn(manifest.metrics, 'supply')) delete actual.supply;
  if (!Object.hasOwn(manifest.metrics, 'extensions')) delete actual.extensions;
  if (!Object.hasOwn(manifest.metrics, 'delivery')) delete actual.delivery;
  if (!isDeepStrictEqual(manifest.metrics, actual)) {
    throw new Error(
      'Restored row counts or balances differ. Keep the destination offline.',
    );
  }
  return manifest;
}

async function main() {
  const [action, path, extra] = process.argv.slice(2);
  if (!['backup', 'restore', 'verify'].includes(action) || !path || extra) {
    throw new Error(
      'Usage: node tools/scripts/delivery.cjs backup|verify|restore ARCHIVE_DIRECTORY',
    );
  }
  const directory = resolve(path);
  let manifest;
  if (action === 'verify') {
    manifest = await verify(directory);
  } else {
    const env = process.env;
    const db = postgres(env);
    const files = storage(env);
    const prefix = (env.S3_PREFIX || 'runtime/').trim().replace(/\/?$/, '/');
    if (action === 'backup') {
      manifest = await backup(directory, db, files, prefix);
    } else {
      manifest = await restore(directory, db, files, prefix, () =>
        requireFreshRedis(required(env, 'REDIS_URL')),
      );
    }
  }
  console.log(
    JSON.stringify({
      action,
      objects: manifest.objects.length,
      metrics: manifest.metrics,
    }),
  );
}

module.exports = {
  backup,
  restore,
  verify,
  digest,
  postgres,
  readMetrics,
  storage,
  preflightDelivery,
};
if (require.main === module) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
