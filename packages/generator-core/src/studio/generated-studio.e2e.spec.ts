import { execFileSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { applyOpenForgeStudio } from '../apply/apply-writer';
import { rollbackOpenForgeStudio } from '../rollback/rollback-engine';

const schemaPath = 'tools/generator/examples/studio-equipment.json';
const supplier = 'tools/generator/examples/studio-supplier.json';
const model = 'generated/studio/equipment/model.ts';

describe('OpenForge Studio', () => {
  let root: string;
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'opencore-studio-'));
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));
  const plan = (schema = schemaPath) =>
    applyOpenForgeStudio({ repoRoot: root, schemaPath: schema, diff: true });
  const write = (schema = schemaPath, sourceRoot?: string) =>
    applyOpenForgeStudio({
      repoRoot: root,
      sourceRoot,
      schemaPath: schema,
      mode: 'write',
      yes: true,
    });
  const undo = (manifestPath: string) =>
    rollbackOpenForgeStudio({
      repoRoot: root,
      manifestPath,
      mode: 'write',
      yes: true,
    });
  const read = (path: string) => readFileSync(join(root, path), 'utf8');
  function manifest(result: ReturnType<typeof write>) {
    if (!result.manifestPath) throw new Error(JSON.stringify(result.errors));
    return result.manifestPath;
  }
  function editSchema() {
    const input = JSON.parse(readFileSync(schemaPath, 'utf8'));
    input.fields[1].label = 'Device "type" </script> ${process.exit()}';
    writeFileSync(join(root, 'change.json'), JSON.stringify(input));
  }
  it('previews without touching disk and requires deliberate write mode', () => {
    const diff = plan();
    expect(diff.mode).toBe('dry-run');
    expect(diff.changes?.length).toBe(8);
    expect(
      diff.changes?.find((c) => c.targetPath === model)?.after.join('\n'),
    ).toContain('parseDefinition');
    expect(
      applyOpenForgeStudio({ repoRoot: root, schemaPath, mode: 'write' })
        .applied,
    ).toBe(false);
    expect(existsSync(join(root, 'generated'))).toBe(false);
  });
  it('upgrades, stores independent backups and reverses only matching generated output', () => {
    const first = write();
    expect(first.applied).toBe(true);
    const initial = read(model);
    expect(plan().changes).toHaveLength(0);
    expect(write().applied).toBe(false);
    expect(
      rollbackOpenForgeStudio({
        repoRoot: root,
        manifestPath: manifest(first),
        mode: 'write',
      }).rolledBack,
    ).toBe(false);
    expect(read(model)).toBe(initial);
    editSchema();
    const next = write('change.json', root);
    expect(next.applied).toBe(true);
    expect(read(model)).not.toBe(initial);
    expect(read(model)).not.toContain('</script>');
    expect(read(model)).toContain('\\u003c/script>');
    expect(undo(manifest(first)).rolledBack).toBe(false);
    expect(undo(manifest(next)).rolledBack).toBe(true);
    expect(read(model)).toBe(initial);
    expect(undo(manifest(first)).rolledBack).toBe(true);
    expect(existsSync(join(root, model))).toBe(false);
  });
  it('protects handwritten changes even when the generated header is retained', () => {
    const first = write();
    const edited = read(model) + '// reviewed by the customer\n';
    writeFileSync(join(root, model), edited);
    expect(plan().entries.find((e) => e.targetPath === model)?.action).toBe(
      'blocked',
    );
    expect(write().applied).toBe(false);
    expect(undo(manifest(first)).rolledBack).toBe(false);
    expect(read(model)).toBe(edited);
  });
  it('rejects unsafe output paths, links, invalid definitions and altered manifest targets', () => {
    expect(() => plan('../wrong.json')).toThrow('workspace-relative');
    const schema = JSON.parse(readFileSync(schemaPath, 'utf8'));
    writeFileSync(
      join(root, 'path.json'),
      JSON.stringify({ ...schema, code: '../secret' }),
    );
    expect(() => write('path.json', root)).toThrow();
    mkdirSync(join(root, 'keep'));
    symlinkSync(join(root, 'keep'), join(root, 'generated'), 'dir');
    expect(() => write()).toThrow('without links');
    expect(existsSync(join(root, 'keep', 'studio'))).toBe(false);
    rmSync(join(root, 'generated'));
    const applied = write();
    const path = manifest(applied);
    const changed = JSON.parse(read(path));
    changed.entries[0].targetPath = 'packages/contracts/src/index.ts';
    writeFileSync(join(root, path), JSON.stringify(changed));
    expect(() => undo(path)).toThrow('Invalid Studio manifest entry');
    expect(existsSync(join(root, model))).toBe(true);
  });
  it('typechecks both generated stacks and runs the install, controller and SDK against an isolated transport', () => {
    expect(write().applied).toBe(true);
    expect(write(supplier).applied).toBe(true);
    // Only the UI host is declared locally. Model, validation and SDK use the real workspace sources.
    writeFileSync(
      join(root, 'studio-host.d.ts'),
      "declare module '@/pages/Studio' { export default function Studio(props: { initialCode: string }): null; }",
    );
    writeFileSync(
      join(root, 'type-contract.ts'),
      `
     import type {Values} from './generated/studio/equipment';
     const valid: Values = { asset_no:'E1',name:'Lathe',status:'active',cost:5 };
     // @ts-expect-error invalid enum value
     const wrong: Values = { ...valid, status:'broken' };
     // @ts-expect-error cost must be a number
     const wrongCost: Values = { ...valid, cost:'12' };
     // @ts-expect-error omitted required fields
     const missing: Values = { name:'Incomplete' };
   `,
    );
    writeFileSync(
      join(root, 'tsconfig.json'),
      JSON.stringify({
        extends: resolve('tsconfig.base.json'),
        compilerOptions: {
          types: ['node'],
          typeRoots: [resolve('node_modules/@types')],
          jsx: 'preserve',
        },
        include: ['**/*.ts', '**/*.tsx'],
      }),
    );
    execFileSync(
      process.execPath,
      [
        require.resolve('typescript/bin/tsc'),
        '-p',
        join(root, 'tsconfig.json'),
        '--noEmit',
      ],
      { stdio: ['ignore', 'inherit', 'inherit'] },
    );
    const file = join(root, 'exercise.cjs');
    writeFileSync(
      file,
      `
     const assert = require('node:assert/strict');
     const { test } = require('node:test');
     require('./generated/studio/equipment/module.test.ts');
     require('./generated/studio/supplier/module.test.ts');
     const { installModule, openModule, createHandler, validate } = require('./generated/studio/equipment/index.ts');
     const modules = [], items = [];
     const value = {asset_no:'EQ-1',name:'Drill',status:'active',cost:0};
     const request = async(path,options) => {
       assert.equal(options.token,'operator');
       if(path === '/tools/studio/catalog')return {modules};
       if(path === '/tools/studio/modules'){
         assert.equal(options.body.revision,0);
         const mod = { id:'m1',revision:1,code:'equipment',definition:options.body.definition };
         modules.push(mod);
         return mod;
       }
       if(path === '/tools/studio/modules/m1/lifecycle'){
         assert.deepEqual(options.body,{action:'publish',revision:1});
         return Object.assign(modules[0],{status:'enabled',revision:2,version:1});
       }
       if(path === '/tools/studio/modules/m1/records'){
         assert.equal(options.body.version,1);
         const record={...options.body,id:'r1',revision:1};
         items.push(record);return record;
       }
       if(path === '/tools/studio/modules/m1/search')return {items,total:items.length};
       if(path === '/tools/studio/modules/m1/records/r1'&&options.method==='PATCH'){
         assert.equal(options.body.revision,1);
         return Object.assign(items[0],{...options.body,revision:2});
       }
       if(path === '/tools/studio/modules/m1/records/r1?revision=2'&&options.method==='DELETE'){
         items.pop();return {deleted:true};
       }
       throw Error('Unexpected path '+path);
     };
     test('runtime integration',async()=>{
       assert.throws(()=>validate({...value,cost:-1}));
       assert.throws(()=>validate({...value,status:'invalid'}));
       await installModule(request,'operator');
       await assert.rejects(installModule(request,'operator'),/exact revision/);
       modules[0].draft = modules[0].definition;
       await assert.rejects(installModule(request,'operator',2),/draft/);
       delete modules[0].draft;
       const client=await openModule(request,'operator');
       const handler=createHandler(request);
       const call=(suffix,method='GET',values)=>handler(new Request('https://example.invalid/equipment'+suffix,{
         method,headers:{Authorization:'Bearer operator'},body:JSON.stringify(values)
       }));
       assert.equal((await call('','POST',{...value,status:'invalid'})).status,400);
       assert.equal((await call('','POST',value)).status,201);
       assert.equal((await call('/r1','PATCH',value)).status,400);
       assert.equal((await client.list()).items[0].values.name,'Drill');
       assert.equal((await call('/r1?revision=1','PATCH',{...value,cost:3})).status,200);
       assert.equal((await (await call('')).json()).items[0].values.cost,3);
       assert.equal((await call('/r1?revision=2','DELETE')).status,200);
       assert.equal((await client.list()).total,0);
       modules[0].definition={...modules[0].definition,fields:[]};
       await assert.rejects(openModule(request,'operator'),/changed/);
       assert.equal((await call('')).status,409);
       modules.pop();
       assert.equal((await call('')).status,404);
     });
   `,
    );
    const env = {
      ...process.env,
      TS_NODE_PROJECT: resolve('tsconfig.base.json'),
      TS_NODE_COMPILER_OPTIONS: JSON.stringify({
        module: 'commonjs',
        moduleResolution: 'node10',
        customConditions: null,
      }),
    };
    const flags = [
      '-r',
      require.resolve('ts-node/register/transpile-only'),
      '-r',
      require.resolve('tsconfig-paths/register'),
    ];
    const output = execFileSync(process.execPath, [...flags, file], {
      env,
      encoding: 'utf8',
    });
    expect(output).toContain('pass 5');
  }, 120000);
});
