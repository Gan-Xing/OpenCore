#!/usr/bin/env node
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const { resolve, join } = require('node:path');

function buildKit(destination) {
  const root = resolve(__dirname, '../..');
  const target = resolve(destination);
  fs.mkdirSync(target, { recursive: false });
  execFileSync(
    process.execPath,
    [
      require.resolve('typescript/bin/tsc'),
      '--target',
      'ES2022',
      '--module',
      'commonjs',
      '--moduleResolution',
      'node10',
      '--strict',
      '--skipLibCheck',
      '--declaration',
      '--rootDir',
      root,
      '--outDir',
      join(target, 'lib'),
      join(__dirname, 'index.ts'),
    ],
    { cwd: root, stdio: 'inherit' },
  );
  for (const name of ['examples', 'cli.cjs', 'README.md', 'starter.mts']) {
    const source =
      name === 'examples'
        ? join(root, 'packages/contracts/src/extension-examples')
        : join(__dirname, name);
    fs.cpSync(source, join(target, name), {
      recursive: true,
      force: false,
      errorOnExist: true,
    });
  }
  const main = './lib/tools/extension-kit/index.js';
  // Avoid caching a missing package.json in Node when a builder immediately
  // imports the new package in the same process.
  const version = execFileSync(
    process.execPath,
    ['-p', 'require(process.argv[1]).extensionEngine', join(target, main)],
    { encoding: 'utf8' },
  ).trim();
  fs.writeFileSync(
    join(target, 'package.json'),
    JSON.stringify(
      {
        name: '@opencore/extension-kit',
        version,
        private: true,
        type: 'commonjs',
        main,
        types: main.replace(/\.js$/, '.d.ts'),
        bin: { 'opencore-extension': './cli.cjs' },
        engines: { node: '>=22' },
      },
      null,
      2,
    ) + '\n',
    { flag: 'wx' },
  );
  const kit = require(join(target, main));
  for (const file of fs.readdirSync(join(target, 'examples'))) {
    kit.assertEngine(
      kit.parseExtension(
        JSON.parse(fs.readFileSync(join(target, 'examples', file), 'utf8')),
      ),
    );
  }
  return target;
}
module.exports = { buildKit };
if (require.main === module) {
  const dir = process.argv[2];
  if (!dir || process.argv.length !== 3)
    throw Error('pnpm extension:kit NEW_DIRECTORY');
  console.log('Built ' + buildKit(dir));
}
