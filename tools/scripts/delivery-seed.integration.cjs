const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { test } = require('node:test');
const { Client } = require('pg');

// Explicit, opt-in integration suite. Never send test rows to the provided DB.
async function isolatedDatabase(t) {
  const url = new URL(process.env.DATABASE_URL);
  assert.ok(
    ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname),
    'Use a local isolated PostgreSQL test server',
  );
  const host = new Client({ connectionString: url.href });
  await host.connect();
  const name = 'opencore_seed_' + randomBytes(8).toString('hex');
  await host.query('CREATE DATABASE ' + name);
  url.pathname = '/' + name;
  const db = new Client({ connectionString: url.href });
  t.after(async () => {
    await db.end();
    try {
      await host.query('DROP DATABASE ' + name);
    } finally {
      await host.end();
    }
  });
  await db.connect();
  const env = {
    ...process.env,
    NODE_ENV: 'test',
    DATABASE_URL: url.href,
    AUTH_TOKEN_SECRET: randomBytes(32).toString('hex'),
    BOOTSTRAP_ADMIN_PASSWORD: randomBytes(16).toString('hex'),
    TS_NODE_TRANSPILE_ONLY: 'true',
  };
  execFileSync('pnpm', ['prisma:migrate'], { env, stdio: 'pipe' });
  function seed(profile, options = {}) {
    return execFileSync('pnpm', ['prisma:seed'], {
      stdio: 'pipe',
      env: { ...env, OPENCORE_SEED_PROFILE: profile, ...options },
    });
  }
  return { db, seed };
}

test('delivery creates only the configured administrator and refuses a second bootstrap', async (t) => {
  const { db, seed } = await isolatedDatabase(t);
  assert.throws(
    () => seed('delivery', { BOOTSTRAP_ADMIN_PASSWORD: undefined }),
    /BOOTSTRAP_ADMIN_PASSWORD must be at least 12 characters/,
  );
  seed('delivery', {
    BOOTSTRAP_ADMIN_USERNAME: 'owner',
    BOOTSTRAP_ADMIN_EMAIL: 'owner@example.test',
    OPENCORE_GITHUB_OAUTH_CLIENT_ID: '',
    OPENCORE_GITHUB_OAUTH_CLIENT_SECRET: undefined,
    OPENCORE_GOOGLE_OAUTH_CLIENT_ID: '',
    OPENCORE_GOOGLE_OAUTH_CLIENT_SECRET: '',
    OPENCORE_MICROSOFT_OAUTH_CLIENT_ID: '',
    OPENCORE_MICROSOFT_OAUTH_CLIENT_SECRET: '',
  });
  const readAdmin = async () =>
    (
      await db.query(`SELECT u.username, u.email, u."passwordHash", r.code, m."isOwner" FROM "User" u
    JOIN "UserPlatformRole" p ON u.id=p."userId"
    JOIN "TenantMembership" m ON u.id=m."userId"
    JOIN "TenantMembershipRole" a ON m.id=a."membershipId"
    JOIN "Role" r ON r.id=a."roleId"`)
    ).rows;
  const [admin] = await readAdmin();
  assert.equal(admin.username, 'owner');
  assert.equal(admin.email, 'owner@example.test');
  assert.equal(admin.code, 'admin');
  assert.equal(admin.isOwner, true);
  const providers = await db.query(`SELECT
      count(*)::int AS total,
      count(*) FILTER (WHERE enabled OR "healthStatus" <> 'disabled')::int AS enabled,
      count(*) FILTER (WHERE "secretRefStatus" = 'valid' OR
        coalesce(config->>'clientSecret', '') NOT IN ('', '[REDACTED]'))::int AS credentials
    FROM "IntegrationProvider" WHERE type = 'oauth'`);
  assert.deepEqual(providers.rows[0], { total: 6, enabled: 0, credentials: 0 });
  const secrets = await db.query(
    `SELECT key FROM "SystemConfigSecretVersion" ORDER BY key`,
  );
  assert.deepEqual(secrets.rows, [{ key: 'auth.jwt.secretRef' }]);
  const counts = await db.query(`SELECT
    (SELECT count(*) FROM "User")::int AS users,
    (SELECT count(*) FROM "SystemConfig" WHERE key IN ('opencore.admin.title', 'opencore.admin.logo'))::int AS branding,
    (SELECT count(*) FROM "BusinessCustomer")::int AS customers,
    (SELECT count(*) FROM "FileAsset")::int AS files,
    (SELECT count(*) FROM "Ticket")::int AS tickets,
    (SELECT count(*) FROM "IntegrationOutbox")::int AS outbox,
    (SELECT count(*) FROM "OnlineUserSession")::int AS sessions`);
  assert.deepEqual(counts.rows[0], {
    users: 1,
    branding: 2,
    customers: 0,
    files: 0,
    tickets: 0,
    outbox: 0,
    sessions: 0,
  });
  assert.throws(
    () =>
      seed('delivery', {
        BOOTSTRAP_ADMIN_PASSWORD: randomBytes(16).toString('hex'),
      }),
    /requires a fresh database/,
  );
  assert.deepEqual(await readAdmin(), [admin]);
});

test('re-seeding does not grant tenant-only accounts root access or reset suspended members and branding', async (t) => {
  const { db, seed } = await isolatedDatabase(t);
  seed('demo');
  await db.query(`
    INSERT INTO "Tenant"(id,code,slug,name,"updatedAt") VALUES('other','other','other','Other',now());
    INSERT INTO "User" (id,username,"displayName","passwordHash","updatedAt")
      VALUES ('staff','staff','Staff','unset',now()), ('former','former','Former','unset',now());
    INSERT INTO "TenantMembership"(id,"tenantId","userId",status,"updatedAt")
      VALUES ('external','other','staff','active',now()), ('old','tenant_root','former','suspended',now());
    INSERT INTO "UserRole"("userId","roleId") SELECT 'former',id FROM "Role" WHERE code='viewer' AND "tenantId"='tenant_root';
    UPDATE "SystemConfig" SET value='My organization' WHERE key='opencore.admin.title';
  `);
  seed('demo');
  const members = await db.query(
    `SELECT "userId","tenantId",status FROM "TenantMembership" WHERE "userId" IN ('staff','former') ORDER BY "userId"`,
  );
  assert.deepEqual(members.rows, [
    { userId: 'former', tenantId: 'tenant_root', status: 'suspended' },
    { userId: 'staff', tenantId: 'other', status: 'active' },
  ]);
  assert.equal(
    (
      await db.query(
        `SELECT * FROM "TenantMembershipRole" WHERE "membershipId" = 'old'`,
      )
    ).rowCount,
    0,
  );
  assert.equal(
    (
      await db.query(
        `SELECT value FROM "SystemConfig" WHERE key='opencore.admin.title'`,
      )
    ).rows[0].value,
    'My organization',
  );
});
