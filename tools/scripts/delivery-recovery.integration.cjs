// Rehearse a failed upgrade on isolated loopback services. Retain the snapshot
// for the operator, and never migrate an existing database in this test.
const assert = require('node:assert/strict');
const { spawn, execFileSync } = require('node:child_process');
const { createHash, randomBytes } = require('node:crypto');
const { once } = require('node:events');
const { cpSync, mkdirSync, readFileSync, writeFileSync } = require('node:fs');
const { resolve, join } = require('node:path');
const { parseEnv } = require('node:util');
const { Client } = require('pg');
const { postgres, preflightDelivery } = require('./delivery.cjs');

const checkContent = Buffer.from('OpenCore restore check\n');
const sha256 = (content) => createHash('sha256').update(content).digest('hex');
const api = resolve('dist/apps/api/main.js');
const tool = join(__dirname, 'delivery.cjs');

function testEnv(file, index) {
  const settings = parseEnv(readFileSync(file, 'utf8'));
  for (const key of ['DATABASE_URL', 'S3_ENDPOINT', 'REDIS_URL']) {
    const url = new URL(settings[key]);
    assert.ok(
      ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname),
      'Use isolated local services.',
    );
  }
  assert.match(
    new URL(settings.DATABASE_URL).pathname,
    /^\/opencore_rehearsal_[a-z0-9_]+$/,
  );
  assert.match(settings.S3_BUCKET, /^opencore-rehearsal-[a-z0-9-]+$/);
  return {
    ...process.env,
    ...settings,
    NODE_ENV: 'test',
    OPENCORE_SEED_PROFILE: 'delivery',
    API_HOST: '127.0.0.1',
    PORT: settings.OPENCORE_DEPLOY_API_PORT || String(39632 + index),
    API_SWAGGER_ENABLED: 'false',
    TS_NODE_TRANSPILE_ONLY: 'true',
  };
}

async function withDatabase(env, run) {
  const db = new Client({ connectionString: env.DATABASE_URL });
  await db.connect();
  try {
    return await run(db);
  } finally {
    await db.end();
  }
}

async function preflight(env) {
  // Validate both the migrations connection and the optional pg_dump container.
  await withDatabase(env, async (db) => {
    const result = await db.query(
      "SELECT count(*)::int AS tables FROM pg_tables WHERE schemaname='public'",
    );
    assert.equal(
      result.rows[0].tables,
      0,
      'Provide an empty PostgreSQL test database.',
    );
  });
  await postgres(env).assertEmpty();
  await preflightDelivery(env, '--delivery-install');
  await assert.rejects(
    preflightDelivery(env, '--delivery-upgrade'),
    /requires an initialized installation/,
  );
}

// Validate critical content in addition to the snapshot counters. Reopen the
// pending approval after both the first restart and disaster recovery.
async function verifyStudio(request, login, create) {
  const call = (path, body) =>
    request('/api/tools/studio/' + path, login.accessToken, body);
  const values = {
    serial: '000019',
    name: 'Recovery fixture',
    location: 'Factory A',
    state: '在用',
    amount: 1200.5,
  };
  const ref = { source: 'builtin', code: 'equipment', version: 1 };
  const code = 'recovery_equipment';
  if (create) {
    const catalog = await call('catalog');
    assert.equal(catalog.modules.length, 0);
    const installed = await call('templates/install', {
      ref,
      code,
      name: 'Equipment',
      scope: 'own',
      bindings: {
        readRoles: ['admin'],
        writeRoles: ['admin'],
        approverIds: [login.user.id],
        dependencies: [],
      },
    });
    const path = 'modules/' + installed.id;
    await call(path + '/templates', {
      revision: installed.revision,
      previousVersion: 0,
      code,
    });
    const draft = await call(path + '/records', {
      version: installed.version,
      values,
    });
    await call(path + '/records/' + draft.id + '/transition', {
      revision: draft.revision,
      action: 'submit',
    });
  }
  const module = (await call('catalog')).modules.find(
    (item) => item.code === code,
  );
  assert.equal(module.status, 'enabled');
  assert.deepEqual(module.definition.readRoles, ['admin']);
  assert.equal(module.template.source, 'builtin');
  const path = 'modules/' + module.id;
  const versions = await call(path + '/versions');
  assert.deepEqual(
    versions.map((v) => v.template),
    [ref],
  );
  const file = await call('templates/export', {
    source: 'company',
    code,
    version: 1,
  });
  assert.equal(file.definition.code, code);
  assert.equal(file.definition.steps.length, 1);
  assert.ok(!Object.hasOwn(file.definition.steps[0], 'approverId'));
  const pending = await call(path + '/search', { assigned: true });
  assert.equal(pending.total, 1);
  const row = pending.items[0];
  assert.deepEqual(row.values, values);
  assert.equal(row.status, 'pending');
  assert.equal(row.steps[row.stepIndex].approverId, login.user.id);
  assert.equal(row.history[0].action, 'submit');
}

const emptySupply = {
  suppliers: 0,
  warehouses: 0,
  stocks: 0,
  stockFingerprint: null,
  movements: 0,
  events: 0,
  lines: 0,
  reviews: 0,
  pending: 0,
  sales: 0,
  purchases: 0,
  receivedCny: '0.00',
  paidCny: '0.00',
  outstandingCny: '0.00',
  refundCny: '0.00',
};

// Recreate the previous catalog in temporary tables. Run only this upgrade
// twice and compare its visible menus/permissions with a clean seed. Nothing in
// the exercise can change the installed accounts or the customer's plan data.
async function verifySupplyCatalogUpgrade(env) {
  const upgrade = readFileSync(
    resolve(
      'prisma/migrations/20261225210000_business_supply_catalog/migration.sql',
    ),
    'utf8',
  );
  await withDatabase(env, async (db) => {
    const menuSql = (
      prefix,
    ) => `SELECT m.key, m.title, m.component, m.path, m."order", p.code
      FROM ${prefix}"Menu" m JOIN ${prefix}"Permission" p ON p.id=m."permissionId"
      WHERE m.component LIKE 'Business/Supply/%' ORDER BY m.key`;
    const expected = (await db.query(menuSql('public.'))).rows;
    assert.equal(expected.length, 4);
    await db.query('BEGIN');
    try {
      for (const name of [
        'Permission',
        'Menu',
        'Role',
        'RolePermission',
        'TenantPlan',
        'TenantPlanModule',
        'Tenant',
      ]) {
        await db.query(
          `CREATE TEMP TABLE "${name}" (LIKE public."${name}" INCLUDING ALL) ON COMMIT DROP`,
        );
      }
      await db.query(`SET LOCAL search_path=pg_temp,pg_catalog;
        INSERT INTO "Menu" SELECT * FROM public."Menu" WHERE key='business';
        INSERT INTO "TenantPlan" (id,code,name,"updatedAt") VALUES ('f','system.full','Full',now()),('c','custom','Custom',now());
        INSERT INTO "Tenant" (id,code,slug,name,"planId","updatedAt") VALUES
          ('tenant_root','root','root','Platform','f',now()),('a','a','a','Company A','f',now()),('b','b','b','Company B','c',now());
        INSERT INTO "Role" (id,"tenantId",code,name,system,"updatedAt") VALUES
          ('root','tenant_root','admin','Platform',true,now()),('manager','a','tenant-owner','Owner',true,now()),
          ('custom','b','tenant-owner','Custom owner',true,now()),('staff','a','employee','Employee',false,now()),
          ('ordinary','a','admin','Ordinary role',false,now());`);
      for (let attempt = 0; attempt < 2; attempt++) {
        await db.query(upgrade);
        assert.deepEqual((await db.query(menuSql('pg_temp.'))).rows, expected);
        assert.deepEqual(
          (await db.query('SELECT "planId" FROM "TenantPlanModule"')).rows,
          [{ planId: 'f' }],
        );
        assert.deepEqual(
          (
            await db.query(
              'SELECT "roleId", count(*)::int AS total FROM "RolePermission" GROUP BY 1 ORDER BY 1',
            )
          ).rows,
          [
            { roleId: 'manager', total: 18 },
            { roleId: 'root', total: 18 },
          ],
        );
      }
      await db.query(
        `UPDATE "Menu" SET status='disabled',title='Local name' WHERE key='business.inventory'`,
      );
      await db.query(upgrade);
      assert.deepEqual(
        (
          await db.query(
            `SELECT status,title FROM "Menu" WHERE key='business.inventory'`,
          )
        ).rows,
        [{ status: 'disabled', title: 'Local name' }],
      );
    } finally {
      await db.query('ROLLBACK');
    }
  });
}

async function verifySupply(request, login, create) {
  const call = (path, body = {}) =>
    request('/api/business/supply/' + path, login.accessToken, body);
  const key = () => randomBytes(16).toString('hex');
  const payment = {
    commandKey: 'rehearsal-offline-voucher-1',
    revision: 4,
    action: 'pay',
    reference: 'REHEARSAL-1',
    amount: '25.25',
  };
  if (create) {
    const code = 'supply-reviewer';
    const username = 'deliveryreviewer';
    const password = randomBytes(24).toString('hex');
    await request('/api/core/roles', login.accessToken, {
      name: 'Purchase reviewer',
      code,
      dataScope: 'all',
      permissionCodes: [
        'business:procurement:read',
        'business:procurement:assign',
        'collaboration:approval-lite:read',
        'collaboration:approval-lite:update',
      ],
    });
    const reviewer = await request('/api/core/users', login.accessToken, {
      username,
      password,
      displayName: 'Reviewer',
      roleCodes: [code],
    });
    const signedIn = await request('/api/auth/login', null, {
      username,
      password,
    });
    assert.equal(signedIn.status, 'authenticated');
    const product = await request(
      '/api/business/commerce/products',
      login.accessToken,
      {
        sku: 'PART-1',
        name: 'Replacement part',
        currency: 'CNY',
        unit: 'kg',
        listPrice: '100.00',
      },
    );
    const warehouse = await call('warehouses/save', {
      code: 'WH1',
      name: 'Parts warehouse',
      enabled: true,
    });
    const supplier = await call('suppliers/save', {
      code: 'SUP1',
      name: 'Parts supplier',
      enabled: true,
    });
    const purchase = {
      warehouseId: warehouse.id,
      supplierId: supplier.id,
      reviewerId: reviewer.id,
      note: 'Restoration rehearsal',
      dueDate: '2028-01-15',
      lines: [{ quantity: '2.50', productId: product.id, unitPrice: '85.20' }],
    };
    const order = await call('purchases', { ...purchase, commandKey: key() });
    const [pending] = (await call('purchases/search', { id: order.id })).items;
    await request(
      '/api/collaboration/approvals/' + pending.approvals[0].id + '/approve',
      signedIn.accessToken,
      { actor: username, comment: 'Checked' },
      'PATCH',
    );
    await call('purchases/' + order.id + '/transition', {
      commandKey: key(),
      action: 'place',
      revision: 2,
    });
    await call('inventory/' + order.id + '/receipts', {
      commandKey: key(),
      revision: 3,
      action: 'receive',
      lines: [{ productId: product.id, quantity: '1.25' }],
    });
    await call('payables/' + order.id + '/settlements', payment);
    await call('inventory/adjustments', {
      commandKey: key(),
      action: 'minimum',
      warehouseId: warehouse.id,
      productId: product.id,
      quantity: '2',
      note: 'Safety stock',
      revision: 1,
    });
    await call('purchases', { ...purchase, commandKey: key() });
  }
  const [stock] = (await call('stocks/search')).items;
  assert.equal(stock.onHand, '1.25');
  assert.equal(stock.minimum, '2.00');
  assert.equal(stock.low, true);
  const pending = await call('purchases/search', { status: 'pending' });
  assert.equal(pending.total, 1);
  assert.equal(pending.items[0].approvals[0].status, 'pending');
  const [payable] = (await call('payables/search')).items;
  assert.equal(payable.receivedValue, '106.50');
  assert.equal(payable.paid, '25.25');
  assert.equal(payable.balance, '81.25');
  // A retry after process restart or recovery must never post another payment.
  const retry = await call('payables/' + payable.id + '/settlements', payment);
  assert.equal(retry.replay, true);
  assert.equal((await call('movements/search')).total, 1);
}

async function runWithApi(env, savedId) {
  const child = spawn(process.execPath, [api], {
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const exited = once(child, 'exit');
  child.stderr.resume();
  const timer = setTimeout(() => child.kill(), 60000);
  try {
    let log = '';
    for await (const chunk of child.stdout.iterator({
      destroyOnReturn: false,
    })) {
      log = (log + chunk.toString()).slice(-4096);
      if (log.includes('api.ready')) break;
    }
    assert.ok(
      log.includes('api.ready'),
      'Build and start the test API on an unused port.',
    );
    clearTimeout(timer);
    child.stdout.resume();
    async function request(path, token, data, method = data ? 'POST' : 'GET') {
      const response = await fetch('http://127.0.0.1:' + env.PORT + path, {
        method,
        headers: {
          'content-type': 'application/json',
          ...(token ? { authorization: 'Bearer ' + token } : {}),
        },
        body: data ? JSON.stringify(data) : undefined,
        signal: AbortSignal.timeout(20000),
      });
      assert.ok(response.ok, path + ' returned ' + response.status);
      if (path.endsWith('/download'))
        return Buffer.from(await response.arrayBuffer());
      const document = await response.json();
      return document.data ?? document;
    }
    await request('/health/ready');
    const login = await request('/api/auth/login', null, {
      username: env.BOOTSTRAP_ADMIN_USERNAME,
      password: env.BOOTSTRAP_ADMIN_PASSWORD,
    });
    assert.equal(login.status, 'authenticated');
    assert.equal(login.user.activeMembership.isOwner, true);
    assert.ok(
      login.user.roleCodes.includes('admin') &&
        login.user.permissionCodes.includes('platform:tenant:read'),
    );
    await verifyStudio(request, login, !savedId);
    await verifySupply(request, login, !savedId);
    const title = 'OpenCore delivery check';
    const logo =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
    if (!savedId) {
      const defaults = await request('/api/core/config/runtime');
      assert.equal(defaults.adminLogo, '/logo.svg');
      for (const [key, value] of Object.entries({ title, logo })) {
        await request(
          '/api/core/config/opencore.admin.' + key,
          login.accessToken,
          { value },
          'PATCH',
        );
      }
    }
    const branding = await request('/api/core/config/runtime');
    assert.equal(branding.adminTitle, title);
    assert.equal(branding.adminLogo, logo);
    const drift = await request('/api/tools/openapi/drift', login.accessToken);
    assert.equal(drift.swaggerPath, null);
    const fileId =
      savedId ||
      (
        await request('/api/core/files/upload', login.accessToken, {
          originalName: 'delivery.txt',
          mimeType: 'text/plain',
          uploadedBy: login.user.username,
          contentBase64: checkContent.toString('base64'),
          checksum: sha256(checkContent),
        })
      ).id;
    const content = await request(
      '/api/core/files/' + fileId + '/download',
      login.accessToken,
    );
    assert.deepEqual(content, checkContent);
    return fileId;
  } finally {
    clearTimeout(timer);
    child.kill();
    await exited;
  }
}

async function addBalances(env) {
  await withDatabase(env, (db) =>
    db.query(`
    UPDATE "User" SET "passwordResetDigest"='expiring', "passwordResetExpiresAt"=now()+interval '1 hour';
    INSERT INTO "BusinessCustomer" (id,number,name,owner,source,"updatedAt") VALUES ('customer_f','0001','Test customer','deliveryowner','test',now());
    INSERT INTO "BusinessContract" (id,"customerId",number,name,owner,amount,"updatedAt") VALUES ('contract_f','customer_f','0001','Recovery contract','deliveryowner',100.85,now());
    INSERT INTO "BusinessReceivable" (id,"customerId","contractId",number,name,amount,"paidAmount","dueAt","updatedAt") VALUES ('cash_f','customer_f','contract_f','0001','Cash',100.85,25.25,now(),now());
  `),
  );
}

function injectMigrationFailure(source, directory) {
  const staging = join(directory, 'migration-test');
  cpSync('prisma', staging, { recursive: true });
  const migration = join(
    staging,
    'migrations',
    '29990101000000_rehearsal_failure',
  );
  mkdirSync(migration);
  writeFileSync(
    join(migration, 'migration.sql'),
    'ALTER TABLE "BusinessContract" ADD COLUMN rehearsal TEXT;\nSELECT 1/0;\n',
  );
  const config = join(staging, 'prisma.config.ts');
  writeFileSync(
    config,
    "export default { schema: './schema.prisma', datasource: { url: process.env.DATABASE_URL } };",
  );
  assert.throws(
    () =>
      execFileSync(
        'pnpm',
        ['exec', 'prisma', 'migrate', 'deploy', '--config', config],
        { env: source, stdio: 'pipe' },
      ),
    /P3018[\s\S]*22012/,
  );
}

async function main() {
  const [sourceFile, targetFile, output] = process.argv.slice(2);
  if (!output)
    throw new Error(
      'Usage: node tools/scripts/delivery-recovery.integration.cjs SOURCE.env TARGET.env NEW_DIRECTORY',
    );
  const source = testEnv(sourceFile, 0);
  const target = testEnv(targetFile, 1);
  assert.notEqual(source.DATABASE_URL, target.DATABASE_URL);
  assert.notEqual(source.S3_BUCKET, target.S3_BUCKET);
  assert.notEqual(source.REDIS_URL, target.REDIS_URL);
  const auth = {
    BOOTSTRAP_ADMIN_USERNAME: 'deliveryowner',
    BOOTSTRAP_ADMIN_PASSWORD: randomBytes(24).toString('hex'),
    BOOTSTRAP_ADMIN_EMAIL: 'owner@example.test',
    AUTH_TOKEN_SECRET: randomBytes(32).toString('hex'),
  };
  const directory = resolve(output);
  mkdirSync(directory, { mode: 0o700 });
  for (const env of [source, target]) {
    Object.assign(env, auth);
    await preflight(env);
  }
  const archive = join(directory, 'snapshot');
  function snapshot(action, env) {
    return JSON.parse(
      execFileSync(process.execPath, [tool, action, archive], {
        env,
        encoding: 'utf8',
      }),
    );
  }

  execFileSync('pnpm', ['prisma:migrate'], { env: source, stdio: 'pipe' });
  execFileSync('pnpm', ['prisma:seed'], { env: source, stdio: 'pipe' });
  await assert.rejects(
    preflightDelivery(source, '--delivery-install'),
    /Existing accounts detected/,
  );
  await preflightDelivery(source, '--delivery-upgrade');
  const baseline = postgres(source).metrics();
  assert.deepEqual(baseline, {
    users: 1,
    roles: 2,
    memberships: 1,
    grants: 1,
    customers: 0,
    tickets: 0,
    files: 0,
    contracts: 0,
    receivables: 0,
    totals: null,
    supply: emptySupply,
    studio: {
      templateVersions: 0,
      modules: 0,
      enabled: 0,
      versions: 0,
      records: 0,
      pending: 0,
      events: 0,
    },
  });
  await verifySupplyCatalogUpgrade(source);
  const fileId = await runWithApi(source);
  await runWithApi(source, fileId);
  await addBalances(source);
  const original = snapshot('backup', source);
  assert.equal(original.objects, 1);
  assert.deepEqual(original.metrics.studio, {
    templateVersions: 1,
    modules: 1,
    enabled: 1,
    versions: 1,
    records: 1,
    pending: 1,
    events: 1,
  });
  const { stockFingerprint, ...supply } = original.metrics.supply;
  assert.match(stockFingerprint, /^[a-f0-9]{64}$/);
  assert.deepEqual(supply, {
    suppliers: 1,
    warehouses: 1,
    stocks: 1,
    movements: 1,
    events: 7,
    lines: 2,
    reviews: 2,
    pending: 1,
    sales: 0,
    purchases: 2,
    receivedCny: '106.50',
    paidCny: '25.25',
    outstandingCny: '81.25',
    refundCny: '0.00',
  });
  assert.deepEqual(original.metrics.totals, { USD: ['100.85', '25.25'] });
  assert.deepEqual(snapshot('verify', source).metrics, original.metrics);
  injectMigrationFailure(source, directory);
  const recovered = snapshot('restore', target);
  assert.deepEqual(recovered.metrics, original.metrics);
  await withDatabase(target, async (db) => {
    assert.equal(
      (
        await db.query(
          'SELECT id FROM "_prisma_migrations" WHERE finished_at IS NULL',
        )
      ).rowCount,
      0,
    );
    assert.equal(
      (await db.query('SELECT id FROM "OnlineUserSession"')).rowCount,
      0,
    );
    assert.equal(
      (
        await db.query(
          'SELECT id FROM "User" WHERE "passwordResetDigest" IS NOT NULL OR "passwordResetExpiresAt" IS NOT NULL',
        )
      ).rowCount,
      0,
    );
  });
  await runWithApi(target, fileId);
  console.log(
    JSON.stringify({
      cleanInstall: baseline,
      upgradeFailure: 'P3018/22012',
      recovered,
      login: true,
      brandingAfterRestartAndRestore: true,
      supplyAfterRestartAndRestore: true,
      supplyCatalogUpgrade: true,
      swaggerDisabled: true,
      attachmentSha256: sha256(checkContent),
    }),
  );
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
