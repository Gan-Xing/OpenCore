// Read the proposed release's own contract code, even before its migrations.
function rules() {
  if (!require.extensions['.ts'])
    require('ts-node').register({
      skipProject: true,
      transpileOnly: true,
      compilerOptions: {
        target: 'ES2022',
        module: 'commonjs',
        moduleResolution: 'node10',
        esModuleInterop: true,
      },
    });
  return {
    ...require('../../../packages/contracts/src/extension-engine.ts'),
    ...require('../../../packages/contracts/src/studio-impact.ts'),
  };
}

// Same tenant, role enablement and permission union as Studio's referenceDirectory.
// Only role codes and local IDs are read. Neither is included in a report.
async function directoryFor(db, tenantId) {
  const { rows } = await db.query(
    `SELECT r.code, array_agg(p.code) AS grants
    FROM public."Role" r LEFT JOIN public."RolePermission" rp ON rp."roleId"=r.id
    LEFT JOIN public."Permission" p ON p.id=rp."permissionId" AND p.code LIKE 'tool:studio:%'
    WHERE r."tenantId"=$1 AND r.enabled GROUP BY r.code`,
    [tenantId],
  );
  const grants = new Map(rows.map(({ code, grants }) => [code, grants]));
  const roles = new Map(
    rows.map(({ code, grants }) => {
      const canRead = grants.includes('tool:studio:read');
      return [
        code,
        {
          canRead,
          canWrite:
            canRead &&
            grants.includes('tool:studio:create') &&
            grants.includes('tool:studio:update'),
        },
      ];
    }),
  );
  const users = await db.query(
    `SELECT m."userId", array_agg(r.code) AS roles
    FROM public."TenantMembership" m JOIN public."User" u ON u.id=m."userId" AND u.enabled
    JOIN public."TenantMembershipRole" mr ON mr."membershipId"=m.id AND mr."tenantId"=m."tenantId"
    JOIN public."Role" r ON r.id=mr."roleId" AND r."tenantId"=m."tenantId" AND r.enabled
    WHERE m."tenantId"=$1 AND m.status='active' GROUP BY m."userId"`,
    [tenantId],
  );
  const approvers = new Map();
  for (const user of users.rows) {
    const codes = new Set(user.roles.flatMap((r) => grants.get(r) ?? []));
    if (codes.has('tool:studio:read') && codes.has('tool:studio:assign'))
      approvers.set(user.userId, {
        roles: user.roles,
        manager: codes.has('tool:studio:manage'),
      });
  }
  return { roles, approvers };
}

async function probeExtensions(db, { live = false, report, target } = {}) {
  // information_schema hides columns the role cannot read. Use the actual
  // schema so an incomplete grant fails on SELECT instead of clearing the
  // installation for upgrade as if it predated extension support.
  const check = await db.query(`SELECT EXISTS (
    SELECT 1 FROM pg_catalog.pg_attribute
    WHERE attrelid = pg_catalog.to_regclass('public."StudioModule"')
      AND attname = 'extension' AND attnum > 0 AND NOT attisdropped
  ) AS installed`);
  if (!check.rows[0].installed) return;
  const { extensionEngine, inspectInstallation, planImpact } = rules();
  const engine = target ?? extensionEngine;
  planImpact([], engine);
  const result = { engine, active: 0, inactive: 0 };
  let last, directory;
  let steps = [];
  function finish() {
    if (!last) return;
    const impact = planImpact(steps, engine);
    if (report) report(last.company, impact);
    else if (impact.blocked) {
      const step = impact.steps.find((s) => s.blocking);
      if (
        step.issues.some((issue) =>
          ['dependency', 'upstream', 'cycle'].includes(issue),
        )
      )
        throw Error(
          'An enabled extension has an incompatible dependency. Run impact before upgrading.',
        );
      throw Error(
        'Studio configuration ' +
          step.code +
          ' is incompatible with API ' +
          engine +
          '. Run impact before upgrading.',
      );
    }
    steps = [];
  }
  const pending = report
    ? `(SELECT count(*)::int FROM public."StudioRecord" r
    WHERE r."tenantId"=m."tenantId" AND r."moduleId"=m.id AND r.status='pending')`
    : '0';
  for (;;) {
    const { rows } = await db.query(
      `SELECT m."tenantId",t.code AS company,m.id,m.code,m.status,m.published,m.extension,m.features,${pending} AS pending
      FROM public."StudioModule" m JOIN public."Tenant" t ON t.id=m."tenantId"
      WHERE (m.extension IS NOT NULL OR m.features IS NOT NULL)
      AND ($1::text IS NULL OR (m."tenantId",m.id)>($1,$2))
      ORDER BY m."tenantId",m.id LIMIT 40`,
      [last?.tenantId ?? null, last?.id ?? null],
    );
    for (const row of rows) {
      if (last?.tenantId !== row.tenantId) {
        finish();
        directory = live ? await directoryFor(db, row.tenantId) : undefined;
      }
      last = row;
      steps.push(inspectInstallation(row, directory));
      if (row.extension !== null)
        result[row.status === 'enabled' ? 'active' : 'inactive']++;
    }
    if (rows.length < 40) break;
  }
  finish();
  return result;
}

// Write a new private directory only. Reports must never overwrite a previous
// assessment or be exposed through the service's public file store.
async function writeImpact(db, out, target, verifyIdentity) {
  const fs = require('node:fs');
  const path = require('node:path');
  const { impactActions, extensionEngine, planImpact } = rules();
  const engine = target ?? extensionEngine;
  planImpact([], engine);
  const files = [];
  let blocked = 0;
  const report = (company, impact) => {
    const file = path.join(
      out,
      'company-' + String(files.length + 1).padStart(4, '0') + '.json',
    );
    const steps = impact.steps.map((s) => ({
      ...s,
      actions: s.issues.map((i) => impactActions[i]),
    }));
    fs.writeFileSync(
      file,
      JSON.stringify({ company, ...impact, steps }, null, 2) + '\n',
      { mode: 0o600, flag: 'wx' },
    );
    files.push(file);
    blocked += impact.blocked;
  };
  fs.mkdirSync(out, { mode: 0o700 });
  try {
    await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    await verifyIdentity();
    await probeExtensions(db, { live: true, report, target: engine });
    await db.query('COMMIT');
    return { engine, companies: files.length, blocked };
  } catch (error) {
    await db.query('ROLLBACK').catch(() => {});
    for (const file of files) fs.rmSync(file);
    fs.rmdirSync(out);
    throw error;
  }
}
module.exports = { probeExtensions, writeImpact };
