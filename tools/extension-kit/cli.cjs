#!/usr/bin/env node
const {
  readFileSync,
  writeFileSync,
  mkdirSync,
  copyFileSync,
  cpSync,
  statSync,
} = require('node:fs');
const { join } = require('node:path');
const { createHash } = require('node:crypto');
const kit = require('./lib/tools/extension-kit/index.js');
const help =
  'init CODE NEW_DIRECTORY | check FILE [API_VERSION] | pack FILE NEW_FILE | compare PREVIOUS NEXT | simulate FILE RECORD_JSON';
function read(file) {
  const stat = statSync(file);
  if (!stat.isFile() || stat.size > kit.extensionBytes)
    throw Error('Expected a JSON file up to 512 KiB.');
  return JSON.parse(
    new TextDecoder('utf8', { fatal: true }).decode(readFileSync(file)),
  );
}
const manifest = (file) => kit.parseExtension(read(file));
const write = (file, data) =>
  writeFileSync(file, data, { flag: 'wx', mode: 0o600 });
function run(op, a, b, ...rest) {
  if (!a || rest.length || (!b && op !== 'check')) throw Error(help);
  if (op === 'init') {
    const sample = manifest(join(__dirname, 'examples', 'expenses-1.0.0.json'));
    const input = kit.parseExtension({
      ...sample,
      publisher: 'my_company',
      code: a,
    });
    mkdirSync(b, { mode: 0o700 });
    write(join(b, 'extension.json'), JSON.stringify(input, null, 2) + '\n');
    write(
      join(b, 'record.json'),
      JSON.stringify(
        {
          claim_no: 'BX-001',
          spent_on: '2026-03-02',
          amount: 5000,
          category: '差旅',
          receipt: 'PT-01',
          memo: '客户拜访',
        },
        null,
        2,
      ) + '\n',
    );
    copyFileSync(join(__dirname, 'starter.mts'), join(b, 'worker.mts'));
    cpSync(join(__dirname, 'lib'), join(b, 'lib'), {
      recursive: true,
      force: false,
      errorOnExist: true,
    });
    write(
      join(b, 'package.json'),
      JSON.stringify({ private: true, type: 'commonjs' }, null, 2) + '\n',
    );
    return { created: b, code: a };
  }
  const m = manifest(a);
  if (op === 'check') {
    kit.assertEngine(m, b || kit.extensionEngine);
    return {
      engine: b || kit.extensionEngine,
      ...kit.extensionIdentity(m),
      reviewers: kit.extensionSlots(m),
      requires: m.requires,
      events: m.events,
    };
  }
  kit.assertEngine(m);
  if (op === 'simulate') {
    const values = kit.validateExtensionRecord(m, read(b));
    const stages = m.workflow ? kit.workflowPath(m.workflow, values) : [];
    return {
      stages: stages.map(({ name, mode, reviewers, required }) => ({
        name,
        mode,
        reviewers,
        required,
      })),
    };
  }
  if (op === 'compare') {
    const next = manifest(b);
    kit.assertEngine(next);
    return {
      from: m.version,
      to: next.version,
      ...kit.compareExtensions(m, next),
      reviewers: kit.extensionSlots(next),
      requires: next.requires,
      rulesChanged: JSON.stringify(m.rules) !== JSON.stringify(next.rules),
      workflowChanged:
        JSON.stringify(m.workflow) !== JSON.stringify(next.workflow),
      eventsChanged: JSON.stringify(m.events) !== JSON.stringify(next.events),
      pivotsChanged: JSON.stringify(m.pivots) !== JSON.stringify(next.pivots),
    };
  }
  if (op === 'pack') {
    const bytes = Buffer.from(JSON.stringify(m));
    write(b, bytes);
    return {
      ...kit.extensionIdentity(m),
      bytes: bytes.length,
      sha256: createHash('sha256').update(bytes).digest('hex'),
    };
  }
  throw Error(help);
}
try {
  const [op, a, b, ...rest] = process.argv.slice(2);
  if (op === '--help' || !op) console.log(help);
  else console.log(JSON.stringify(run(op, a, b, ...rest), null, 2));
} catch (error) {
  console.error(
    [error.path, error.message, error.zh].filter(Boolean).join(' · '),
  );
  process.exitCode = 1;
}
