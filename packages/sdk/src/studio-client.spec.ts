import type { SdkRequest } from './rbac-client';
import {
  createStudioClient,
  createStudioTemplate,
  type StudioDefinition,
} from './index';

const definition: StudioDefinition = {
  code: 'assets',
  name: 'Assets',
  fields: [{ key: 'active', label: 'Active', kind: 'boolean' }],
  steps: [],
  reports: [],
  dependencies: [],
  readRoles: [],
  writeRoles: [],
  scope: 'own',
};
const token = 'session';
const moduleId = 'a/b ?';
const modulePath = '/tools/studio/modules/a%2Fb%20%3F';
const id = 'row/#%';
const recordPath = modulePath + '/records/row%2F%23%25';

function setup() {
  const calls: Parameters<SdkRequest>[] = [];
  const request: SdkRequest = async (...args) => {
    calls.push(args);
    return {} as never;
  };
  return { calls, client: createStudioClient(request) };
}

describe('Studio SDK', () => {
  it('keeps all delivery requests authenticated with encoded resource identifiers', async () => {
    const { client, calls } = setup();
    const engine = { engine: '1.1.0' };
    const suite = {
      readRoles: ['r'],
      writeRoles: ['r'],
      supplierReviewer: 'q',
      purchaseReviewer: 'p',
      financeReviewer: 'f',
    };
    const batch = {
      applicantId: 'p',
      revision: 3,
      features: { pivots: [] },
      samples: [{ label: 'One', values: { amount: 1 } }],
    };
    const pivot = {
      version: 3,
      query: {},
      report: {
        name: 'Current',
        metric: 'count' as const,
        row: { field: 'type' },
      },
    };
    const query = { page: 1, pageSize: 5 };
    const pause = { userId: 'system', revision: 1 };
    const grant = {
      ...pause,
      name: 'Partner',
      events: ['approved' as const],
      expiresAt: '2030-01-01T00:00:00.000Z',
    };
    const read = { limit: 10 },
      receipt = { cursor: '9007199254740993', revision: 1 };
    await client.impact(token, engine);
    await client.installProcurement(token, suite);
    await client.trialApprovals(token, moduleId, batch);
    await client.archivePivot(token, moduleId, pivot);
    await client.archives(token, moduleId, query);
    await client.archive(token, moduleId, id);
    await client.exportArchive(token, moduleId, id);
    await client.recalculateArchive(token, moduleId, id);
    await client.subscriptions(token);
    await client.grantSubscription(token, moduleId, grant);
    await client.pauseSubscription(token, moduleId, pause);
    await client.pullSubscription(token, moduleId, read);
    await client.confirmSubscription(token, moduleId, receipt);
    const post = (body: unknown) => ({ token, method: 'POST', body });
    const archive = modulePath + '/archives/row%2F%23%25';
    const subscriptions = modulePath + '/subscriptions';
    expect(calls).toEqual([
      ['/tools/studio/extensions/impact', post(engine)],
      ['/tools/studio/templates/procurement', post(suite)],
      [modulePath + '/trials', post(batch)],
      [modulePath + '/archives', post(pivot)],
      [modulePath + '/archives/search', post(query)],
      [archive, { token }],
      [archive + '/export', { token, method: 'POST' }],
      [archive + '/recalculate', { token, method: 'POST' }],
      ['/tools/studio/subscriptions', { token }],
      [subscriptions + '/grant', post(grant)],
      [subscriptions + '/pause', post(pause)],
      [subscriptions + '/pull', post(read)],
      [subscriptions + '/confirm', post(receipt)],
    ]);
  });

  it('uses authenticated endpoints for library editions, navigation and template operations', async () => {
    const { client, calls } = setup();
    const ref = { source: 'company' as const, code: 'equipment', version: 2 };
    const publish = { revision: 4, code: ref.code, previousVersion: 1 };
    const file = createStudioTemplate(definition, ref.code, ref.version);
    const bindings = {
      readRoles: ['maker'],
      writeRoles: ['maker'],
      approverIds: [],
      dependencies: [],
    };
    const install = {
      ref,
      bindings,
      code: 'local',
      name: 'Local assets',
      scope: 'own' as const,
    };
    const upgrade = { revision: 3, ref, approverIds: [], dependencies: [] };
    await client.templates(token);
    await client.navigation(token);
    await client.publishTemplate(token, moduleId, publish);
    await client.importTemplate(token, file);
    await client.exportTemplate(token, ref);
    await client.installTemplate(token, install);
    await client.upgradeTemplate(token, moduleId, upgrade);
    const post = (body: unknown) => ({ token, method: 'POST', body });
    expect(calls).toEqual([
      ['/tools/studio/templates', { token }],
      ['/tools/studio/navigation', { token }],
      [modulePath + '/templates', post(publish)],
      ['/tools/studio/templates/import', post(file)],
      ['/tools/studio/templates/export', post(ref)],
      ['/tools/studio/templates/install', post(install)],
      [modulePath + '/upgrade', post(upgrade)],
    ]);
  });
  it('sends the catalog, draft and versions through authenticated module endpoints', async () => {
    const { client, calls } = setup();
    await client.catalog(token);
    await client.save(token, { definition, revision: 0 });
    await client.versions(token, moduleId);
    expect(calls).toEqual([
      ['/tools/studio/catalog', { token }],
      [
        '/tools/studio/modules',
        { token, method: 'POST', body: { definition, revision: 0 } },
      ],
      [modulePath + '/versions', { token }],
    ]);
  });
  it.each(['publish', 'disable', 'enable', 'uninstall', 'install'] as const)(
    'binds %s to a specific module revision',
    async (action) => {
      const { client, calls } = setup();
      await client.lifecycle(token, moduleId, action, 7);
      expect(calls).toEqual([
        [
          modulePath + '/lifecycle',
          { token, method: 'POST', body: { action, revision: 7 } },
        ],
      ]);
    },
  );
  it('escapes both identifiers and preserves field values and concurrency checks on record operations', async () => {
    const { client, calls } = setup();
    const values = { active: false };
    const query = {
      assigned: true,
      page: 2,
      pageSize: 10,
      search: 'P & Q',
      value: 'false',
      field: 'active',
    };
    await client.list(token, moduleId);
    await client.list(token, moduleId, query);
    await client.get(token, moduleId, id);
    await client.create(token, moduleId, { values, version: 3 });
    await client.update(token, moduleId, id, {
      values,
      version: 3,
      revision: 4,
    });
    await client.remove(token, moduleId, id, 5);
    expect(calls).toEqual([
      [modulePath + '/search', { token, method: 'POST', body: {} }],
      [modulePath + '/search', { token, method: 'POST', body: query }],
      [recordPath, { token }],
      [
        modulePath + '/records',
        { token, method: 'POST', body: { values, version: 3 } },
      ],
      [
        recordPath,
        { token, method: 'PATCH', body: { values, version: 3, revision: 4 } },
      ],
      [recordPath + '?revision=5', { token, method: 'DELETE' }],
    ]);
  });
  it.each(['submit', 'withdraw', 'approve', 'reject', 'return'] as const)(
    'sends %s to the individual approval endpoint',
    async (action) => {
      const { client, calls } = setup();
      await client.transition(token, moduleId, id, {
        action,
        revision: 12,
        comment: 'Review',
      });
      expect(calls).toEqual([
        [
          recordPath + '/transition',
          {
            token,
            method: 'POST',
            body: { action, revision: 12, comment: 'Review' },
          },
        ],
      ]);
    },
  );
  it('keeps Excel preflight distinct from commit and preserves data filters on export and reporting', async () => {
    const { client, calls } = setup();
    const file = { version: 4, contentBase64: 'YWJj' };
    const query = { status: 'pending' as const, search: 'private value' };
    const report = { name: 'By type', groupBy: 'type', sumField: 'price' };
    await client.importSheet(token, moduleId, { ...file, commit: false });
    await client.importSheet(token, moduleId, { ...file, commit: true });
    await client.exportSheet(token, moduleId, {
      format: 'xlsx',
      template: true,
      query: {},
    });
    await client.exportSheet(token, moduleId, { format: 'csv', query });
    await client.report(token, moduleId, { query, report });
    expect(calls).toEqual([
      [
        modulePath + '/import',
        { token, method: 'POST', body: { ...file, commit: false } },
      ],
      [
        modulePath + '/import',
        { token, method: 'POST', body: { ...file, commit: true } },
      ],
      [
        modulePath + '/export',
        {
          token,
          method: 'POST',
          body: { format: 'xlsx', template: true, query: {} },
        },
      ],
      [
        modulePath + '/export',
        { token, method: 'POST', body: { format: 'csv', query } },
      ],
      [
        modulePath + '/report',
        { token, method: 'POST', body: { query, report } },
      ],
    ]);
  });
  it('propagates rejected requests without replaying writes', async () => {
    const error = new Error('stale revision');
    const request = jest.fn().mockRejectedValue(error);
    await expect(
      createStudioClient(request).save(token, { definition, revision: 7 }),
    ).rejects.toBe(error);
    expect(request).toHaveBeenCalledTimes(1);
  });
});

describe('Extension SDK', () => {
  it('keeps the token, request, module and record boundaries on every endpoint', async () => {
    const { client, calls } = setup();
    const binding = {
      readRoles: ['r'],
      writeRoles: ['r'],
      scope: 'own' as const,
      revision: 0,
      bindings: [],
    };
    const request = {
      ...binding,
      manifest: {
        format: 'opencore.extension/v1' as const,
        code: 'assets',
        name: 'Assets',
        publisher: 'group',
        fields: definition.fields,
        version: '1.0.0',
        engine: { min: '1.0.0', maxExclusive: '2.0.0' },
        events: [],
        rules: [],
        requires: [],
        pivots: [],
      },
    };
    const features = { revision: 1, features: { pivots: [] } };
    const change = { revision: 2, from: 'a', to: 'b', reason: 'Leave' };
    const page = { after: '123', limit: 25 };
    const pivot = {
      query: {},
      version: 3,
      report: {
        name: 'Counts',
        row: { field: 'active' },
        metric: 'count' as const,
      },
    };
    const drill = { ...pivot, selection: { row: false }, page: 1, pageSize: 5 };
    await client.extensions(token);
    await client.previewExtension(token, request);
    await client.installExtension(token, request);
    await client.rebindExtension(token, moduleId, binding);
    await client.setFeatures(token, moduleId, features);
    await client.reviewPlan(token, moduleId, id);
    await client.reassign(token, moduleId, id, change);
    await client.signals(token, moduleId, page);
    await client.pivot(token, moduleId, pivot);
    await client.pivotDrill(token, moduleId, drill);
    await client.pivotExport(token, moduleId, pivot);
    const post = (body: unknown) => ({ token, method: 'POST', body });
    expect(calls).toEqual([
      ['/tools/studio/extensions', { token }],
      ['/tools/studio/extensions/preview', post(request)],
      ['/tools/studio/extensions/apply', post(request)],
      [modulePath + '/bindings', post(binding)],
      [modulePath + '/features', post(features)],
      [recordPath + '/review-plan', { token }],
      [recordPath + '/reassign', post(change)],
      [modulePath + '/signals', post(page)],
      [modulePath + '/pivot', post(pivot)],
      [modulePath + '/pivot/drill', post(drill)],
      [modulePath + '/pivot/export', post(pivot)],
    ]);
  });
});
