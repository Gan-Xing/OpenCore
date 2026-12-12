import {
  OPENFORGE_GENERATED_MARKER_SIGNATURE,
  formatOpenForgeGeneratedMarker,
  type OpenForgeArtifactKind,
  type OpenForgeGeneratedMarker,
  type OpenForgeVirtualFile,
  type StudioDefinition,
  type StudioField,
} from '@opencore/contracts';
import { createStableHash } from '../hash/stable-hash';
import { OPENFORGE_DETERMINISTIC_TIMESTAMP } from '../planner/generate-plan';

export const STUDIO_VERSION = 'openforge-studio-v1';

function literal(value: unknown) {
  return JSON.stringify(value).replace(
    /[\u2028\u2029<]/g,
    (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'),
  );
}

function property(field: StudioField) {
  const type =
    field.kind === 'select'
      ? (field.options?.map(literal).join(' | ') ?? 'never')
      : field.kind === 'number' || field.kind === 'boolean'
        ? field.kind
        : 'string';
  return (
    '  ' + literal(field.key) + (field.required ? '' : '?') + ': ' + type + ';'
  );
}

function renderModel(def: StudioDefinition) {
  return `import { parseDefinition, parseValues, type StudioRecord } from '@opencore/contracts';

export const definition = parseDefinition(${literal(def)});
export type Values = {
${def.fields.map(property).join('\n')}
};
export type Row = Omit<StudioRecord, 'values'> & { values: Values };

export function validate(input: unknown): Values {
  return parseValues(definition, input) as Values;
}

export function decode(record: StudioRecord): Row {
  return { ...record, values: validate(record.values) };
}
`;
}

const install = `import { createStudioClient, type SdkRequest } from '@opencore/sdk';
import { definition } from './model';

export const manifest = {
  schema: definition,
  code: definition.code,
  path: '/tools/studio?code=' + definition.code,
  dependsOn: definition.dependencies,
  storage: 'studio',
} as const;

// Only a new module can be published without an explicit expected revision.
export async function installModule(request: SdkRequest, token: string, expectedRevision = 0) {
  const client = createStudioClient(request);
  const current = (await client.catalog(token)).modules.find(m => m.code === definition.code);
  if ((current?.revision ?? 0) !== expectedRevision) {
    throw new Error('Inspect the current module and supply its exact revision before upgrading.');
  }
  if (current && (current.status !== 'enabled' || current.draft)) {
    throw new Error('Resolve the existing draft or inactive module in Studio before upgrading.');
  }
  const saved = await client.save(token, { definition, revision: expectedRevision });
  return client.lifecycle(token, saved.id, 'publish', saved.revision);
}
`;

const client = `import { createStudioClient, type SdkRequest, type StudioQuery, type StudioTransition,
  type StudioReportInput, type StudioExportInput, type StudioImportInput } from '@opencore/sdk';
import { definition, decode, validate, type Values } from './model';

// Instantiate per user request. OpenCore checks the current tenant and permissions on every call.
export async function openModule(request: SdkRequest, token: string) {
  const api = createStudioClient(request);
  const current = (await api.catalog(token)).modules.find(m => m.code === definition.code);
  if (!current || current.status !== 'enabled') {
    throw Object.assign(new Error('Module unavailable.'), { status: 404 });
  }
  const { id, version } = current;
  const fields = current.definition.fields;
  if (fields.length !== definition.fields.length || definition.fields.some(field => {
    const actual = fields.find(f => f.key === field.key);
    return !actual || actual.kind !== field.kind || !!actual.required !== !!field.required ||
      actual.min !== field.min || actual.max !== field.max || !!actual.unique !== !!field.unique ||
      JSON.stringify(actual.options) !== JSON.stringify(field.options);
  })) {
    throw Object.assign(new Error('Published fields have changed. Regenerate this client.'), { status: 409 });
  }
  return {
    id, version,
    async list(query: StudioQuery = {}) {
      const result = await api.list(token, id, query);
      return { ...result, items: result.items.map(decode) };
    },
    async get(rowId: string) {
      return decode(await api.get(token, id, rowId));
    },
    async create(input: Values) {
      return decode(await api.create(token, id, { version, values: validate(input) }));
    },
    async update(rowId: string, input: Values, revision: number) {
      return decode(await api.update(token, id, rowId, { version, values: validate(input), revision }));
    },
    remove: (rowId: string, revision: number) => api.remove(token, id, rowId, revision),
    async transition(rowId: string, body: StudioTransition) {
      return decode(await api.transition(token, id, rowId, body));
    },
    importSheet: (input: Omit<StudioImportInput,'version'>) => api.importSheet(token, id, { ...input, version }),
    exportSheet: (input: StudioExportInput) => api.exportSheet(token, id, input),
    report: (input: StudioReportInput) => api.report(token, id, input),
  };
}
`;

const controller = `import { StudioRuleError } from '@opencore/contracts';
import type { SdkRequest } from '@opencore/sdk';
import { definition, validate } from './model';
import { openModule } from './client';

// Standard Fetch handler for applications exposing a typed facade in front of OpenCore.
export function createHandler(transport: SdkRequest) {
  return async function handle(req: Request): Promise<Response> {
    const fail = (status: number, error: string) => Response.json({ error }, { status });
    const token = req.headers.get('authorization')?.match(/^Bearer\\s+(\\S+)$/i)?.[1];
    if (!token) return fail(401, 'Authentication required.');
    const url = new URL(req.url);
    const [, code, id, ...extra] = url.pathname.split('/');
    if (code !== definition.code || extra.length || (id !== undefined && !/^[a-zA-Z0-9_-]+$/.test(id))) {
      return fail(404, 'Route not found.');
    }
    try {
      const service = await openModule(transport, token);
      if (req.method === 'GET') {
        if (id) return Response.json(await service.get(id));
        const page = Number(url.searchParams.get('page') ?? '1');
        const pageSize = Number(url.searchParams.get('pageSize') ?? '20');
        if (![page, pageSize].every(v => Number.isSafeInteger(v) && v > 0) || pageSize > 100) {
          return fail(400, 'Invalid page.');
        }
        const search = url.searchParams.get('search') || undefined;
        return Response.json(await service.list({ page, pageSize, search }));
      }
      if (!id && req.method === 'POST') {
        const input: unknown = await req.json();
        return Response.json(await service.create(validate(input)), { status: 201 });
      }
      if (id && (req.method === 'PATCH' || req.method === 'DELETE')) {
        const revision = Number(url.searchParams.get('revision'));
        if (!Number.isSafeInteger(revision) || revision < 1) return fail(400, 'Invalid revision.');
        if (req.method === 'DELETE') return Response.json(await service.remove(id, revision));
        const input: unknown = await req.json();
        return Response.json(await service.update(id, validate(input), revision));
      }
      return fail(405, 'Method not allowed.');
    } catch (error) {
      if (error instanceof StudioRuleError) return fail(400, error.message);
      if (error instanceof SyntaxError) return fail(400, 'Malformed JSON.');
      const status = Number((error as { status?: number } | null)?.status);
      if ([400, 401, 403, 404, 409, 422, 429].includes(status)) return fail(status, 'Request rejected.');
      return fail(502, 'OpenCore module unavailable.');
    }
  };
}
`;

const tests = `import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { createHandler, definition, manifest, validate } from './index';

test('module and fields are bound to the published definition', () => {
  assert.equal(manifest.code, definition.code);
  assert.ok(definition.fields.length > 0);
  assert.throws(() => validate({ 'unrecognized-field': 'invalid' }));
});

test('unauthenticated requests never reach OpenCore', async () => {
  const handler = createHandler(async () => { throw new Error('Unexpected request.'); });
  const response = await handler(new Request('https://example.invalid/' + definition.code));
  assert.equal(response.status, 401);
});
`;

const exportsFile = `export * from './model';
export * from './client';
export * from './install';
export * from './controller';
`;

function files(code: string) {
  const dir = 'generated/studio/' + code + '/';
  return {
    model: dir + 'model.ts',
    client: dir + 'client.ts',
    install: dir + 'install.ts',
    controller: dir + 'controller.ts',
    index: dir + 'index.ts',
    tests: dir + 'module.test.ts',
    guide: dir + 'README.md',
    page: 'apps/admin/src/pages/Generated/' + code + '/index.tsx',
  };
}

export function studioPaths(code: string) {
  return Object.values(files(code));
}

function source(
  marker: OpenForgeGeneratedMarker,
  body: string,
  markdown: boolean,
) {
  const start = markdown ? '<!--' : '/*';
  const end = markdown ? '-->' : '*/';
  const content = [
    start,
    formatOpenForgeGeneratedMarker(marker),
    end,
    '',
    body.trim(),
    '',
  ].join('\n');
  return (
    start +
    ' studioDigest=' +
    createStableHash(content) +
    ' ' +
    end +
    '\n' +
    content
  );
}

export function matchesStudioDigest(text: string) {
  const line = text.indexOf('\n');
  if (line === -1) return false;
  const digest =
    /^(?:\/\*|<!--) studioDigest=([0-9a-f]{64}) (?:\*\/|-->)$/.exec(
      text.slice(0, line),
    );
  return !!digest && digest[1] === createStableHash(text.slice(line + 1));
}

export function renderStudio(def: StudioDefinition): OpenForgeVirtualFile[] {
  const paths = files(def.code);
  const schemaHash = createStableHash(def);
  const page = `import Studio from '@/pages/Studio';

export default function GeneratedModulePage() {
  return <Studio initialCode="${def.code}" />;
}
`;
  const guide = `# OpenForge Studio · ${def.code}

Install with installModule(request, token) from index.ts. For an upgrade, review the current definition and pass its revision as the third argument. The current user must be authorized to publish. Open /tools/studio?code=${def.code} after publication.

The typed client is returned by openModule(request, token). The optional createHandler(request) adapter exposes /${def.code} and /${def.code}/{id} for an authorized user. Forward the caller's access token, never a fixed service credential. PATCH replaces all field values. PATCH and DELETE require the revision query parameter.

The React wrapper lives at ${paths.page}. Register it manually only when a dedicated route is needed. The standard Studio route already supports the module.

Generated content is managed by OpenForge. Edit the source definition and regenerate. Application data lives in the tenant's Studio tables. Rolling back generated source files leaves published definitions and business data intact.
`;
  const parts: [string, OpenForgeArtifactKind, string][] = [
    [paths.model, 'sdk.types', renderModel(def)],
    [paths.client, 'sdk.client', client],
    [paths.controller, 'api.controller', controller],
    [paths.install, 'api.module', install],
    [paths.index, 'sdk.generated-index', exportsFile],
    [paths.tests, 'test.api', tests],
    [paths.guide, 'docs.runbook', guide],
    [paths.page, 'admin.listPage', page],
  ];
  return parts.map(([targetPath, artifactKind, body]) => {
    const marker: OpenForgeGeneratedMarker = {
      signature: OPENFORGE_GENERATED_MARKER_SIGNATURE,
      generatedAt: OPENFORGE_DETERMINISTIC_TIMESTAMP,
      templateVersion: STUDIO_VERSION,
      artifactKind,
      schemaHash,
      moduleCode: 'tool.studio',
    };
    const markdown = artifactKind === 'docs.runbook';
    const value = source(marker, body, markdown);
    return {
      targetPath,
      artifactKind,
      content: { format: markdown ? 'markdown' : 'typescript', value },
      marker,
      contentHash: createStableHash(value),
      isGenerated: true,
      isPatchOnly: false,
      reason: 'Studio ' + def.code + ' ' + artifactKind,
    };
  });
}
