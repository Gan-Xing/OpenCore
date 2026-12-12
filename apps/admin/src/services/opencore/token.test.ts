import { afterEach, describe, expect, it } from 'vitest';
import {
  ADMIN_TOKEN_STORAGE_KEY,
  getAdminToken,
  removeAdminToken,
  setAdminToken,
} from './token';

describe('admin session storage', () => {
  afterEach(removeAdminToken);

  it('keeps unremembered sessions in this tab even after tenant selection', () => {
    setAdminToken('previous');
    setAdminToken('temporary', false);
    setAdminToken('changed-tenant');
    expect(window.localStorage.getItem(ADMIN_TOKEN_STORAGE_KEY)).toBeNull();
    expect(window.sessionStorage.getItem(ADMIN_TOKEN_STORAGE_KEY)).toBe(
      'changed-tenant',
    );
    expect(getAdminToken()).toBe('changed-tenant');
    removeAdminToken();
    expect(getAdminToken()).toBeUndefined();
  });

  it('discards a previous tab session on explicit remembered login', () => {
    setAdminToken('temporary', false);
    setAdminToken('remembered', true);
    expect(window.sessionStorage.getItem(ADMIN_TOKEN_STORAGE_KEY)).toBeNull();
    expect(window.localStorage.getItem(ADMIN_TOKEN_STORAGE_KEY)).toBe(
      'remembered',
    );
  });
});
