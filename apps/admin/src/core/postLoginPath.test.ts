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
  it('preserves intentional links, prioritizes the finance queue and never infers access from a write permission', () => {
    const rights = ['business:procurement:read', 'business:payables:read'];
    expect(postLoginPath('/collaboration/approvals?order=10', rights)).toBe(
      '/collaboration/approvals?order=10',
    );
    expect(postLoginPath('/dashboard', rights)).toBe('/business/payables');
    expect(postLoginPath('/dashboard', ['business:inventory:create'])).toBe(
      '/dashboard',
    );
  });
});
