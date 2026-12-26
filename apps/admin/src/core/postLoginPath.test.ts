import { describe, expect, it } from 'vitest';
import { postLoginPath } from './postLoginPath';
describe('Landing page for dedicated business accounts', () => {
  it.each(['procurement', 'inventory', 'fulfillment', 'payables'])(
    'uses the assigned %s workspace without dashboard access',
    (area) => {
      const permission = 'business:' + area + ':read';
      expect(postLoginPath('/dashboard', [permission])).toBe(
        '/business/' + area,
      );
      expect(postLoginPath('/', [permission])).toBe('/business/' + area);
      expect(
        postLoginPath('/dashboard', [permission, 'core:dashboard:read']),
      ).toBe('/dashboard');
    },
  );
  it.each([
    ['business:core:read', '/business/accounts'],
    ['business:sales:read', '/business/overview'],
    ['business:commerce:read', '/business/receivables'],
    ['business:lifecycle:read', '/business/lifecycle'],
    ['tool:studio:read', '/tools/studio'],
    ['collaboration:approval-lite:read', '/collaboration/approvals'],
    ['collaboration:todo:read', '/collaboration/todos'],
    ['core:user:read', '/system/users'],
    ['monitor:queue:read', '/monitor/queues'],
  ])('uses the registered workspace for %s', (code, path) => {
    expect(postLoginPath('/dashboard?tab=tasks', [code])).toBe(path);
    expect(postLoginPath('/', [code])).toBe(path);
    expect(postLoginPath(path + '?selected=1#summary', [code])).toBe(
      path + '?selected=1#summary',
    );
  });
  it('does not send platform visitors into tenant-only Studio', () => {
    expect(
      postLoginPath(
        '/',
        ['tool:studio:read', 'core:user:read'],
        'platform-visit',
      ),
    ).toBe('/system/users');
  });
  it('preserves intentional links, prioritizes the finance queue and never infers access from a write permission', () => {
    const rights = ['business:procurement:read', 'business:payables:read'];
    expect(postLoginPath('/collaboration/approvals?order=10', rights)).toBe(
      '/collaboration/approvals?order=10',
    );
    expect(postLoginPath('/dashboard', rights)).toBe('/business/payables');
    expect(postLoginPath('/dashboard', ['business:inventory:create'])).toBe(
      '/personal/profile',
    );
  });
});
