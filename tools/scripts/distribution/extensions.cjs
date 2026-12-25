// Upgrade checks run from the proposed release, before migrations and service
// replacement. Use its exact readers, including old-format compatibility.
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
  const {
    extensionEngine,
  } = require('../../../packages/contracts/src/extension-engine.ts');
  const {
    parseInstallation,
    boundWorkflow,
    extensionDefinition,
    effectiveFeatures,
    assertEngine,
    assertDependencies,
  } = require('../../../packages/contracts/src/studio-extension-rules.ts');
  const {
    parseDefinition,
  } = require('../../../packages/contracts/src/studio-rules.ts');
  return {
    extensionEngine,
    parseInstallation,
    boundWorkflow,
    extensionDefinition,
    effectiveFeatures,
    assertEngine,
    assertDependencies,
    parseDefinition,
  };
}

async function probeExtensions(db) {
  const check =
    await db.query(`SELECT EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='StudioModule' AND column_name='extension') AS installed`);
  if (!check.rows[0].installed) return;
  const {
    extensionEngine,
    parseInstallation,
    boundWorkflow,
    extensionDefinition,
    effectiveFeatures,
    assertEngine,
    assertDependencies,
    parseDefinition,
  } = rules();
  const result = { engine: extensionEngine, active: 0, inactive: 0 };
  let last;
  let active = [];
  function finish() {
    for (const item of active) assertDependencies(item, active);
    active = [];
  }
  // Only a compact list of dependency claims survives past each page. Never
  // read record contents, credentials, or export private manifests to logs.
  for (;;) {
    const { rows } = await db.query(
      `SELECT "tenantId",id,code,status,published,extension,features
      FROM public."StudioModule" WHERE (extension IS NOT NULL OR features IS NOT NULL)
      AND ($1::text IS NULL OR ("tenantId",id)>($1,$2))
      ORDER BY "tenantId",id LIMIT 40`,
      [last?.tenantId ?? null, last?.id ?? null],
    );
    for (const row of rows) {
      if (last && last.tenantId !== row.tenantId)
        try {
          finish();
        } catch {
          throw Error('An enabled extension has an incompatible dependency.');
        }
      last = row;
      try {
        const def = parseDefinition(row.published);
        if (def.code !== row.code) throw Error();
        if (row.extension === null) {
          effectiveFeatures(def, undefined, row.features);
          continue;
        }
        const installation = parseInstallation(row.extension);
        const m = installation.manifest;
        // Check the same normalized schema the running application uses,
        // including company workflows and packaged/local report name collisions.
        if (JSON.stringify(extensionDefinition(m, def)) !== JSON.stringify(def))
          throw Error();
        boundWorkflow(installation);
        effectiveFeatures(def, installation, row.features);
        if (row.status === 'enabled') {
          assertEngine(m, extensionEngine);
          const { code, publisher, version, requires } = m;
          active.push({ code, publisher, version, requires });
          result.active++;
        } else result.inactive++;
      } catch {
        const code = /^[a-z][a-z0-9_]{0,47}$/.test(row.code)
          ? row.code
          : '(unknown)';
        throw Error(
          (row.extension === null ? 'Studio configuration ' : 'Extension ') +
            code +
            ' is incompatible with API ' +
            extensionEngine +
            '. Review its configuration in the current release before upgrading.',
        );
      }
    }
    if (rows.length < 40) break;
  }
  try {
    finish();
  } catch {
    throw Error('An enabled extension has an incompatible dependency.');
  }
  return result;
}
module.exports = { probeExtensions };
