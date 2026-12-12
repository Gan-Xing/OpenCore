export const ADMIN_TOKEN_STORAGE_KEY = 'opencore.admin.token';

let memoryToken: string | undefined;

export function getAdminToken(): string | undefined {
  if (typeof window === 'undefined') return memoryToken;
  return (
    window.sessionStorage.getItem(ADMIN_TOKEN_STORAGE_KEY) ??
    window.localStorage.getItem(ADMIN_TOKEN_STORAGE_KEY) ??
    undefined
  );
}

export function setAdminToken(token: string, remember?: boolean): void {
  if (typeof window === 'undefined') {
    memoryToken = token;
    return;
  }
  const { localStorage, sessionStorage } = window;
  const persist =
    remember ?? sessionStorage.getItem(ADMIN_TOKEN_STORAGE_KEY) === null;
  const target = persist ? localStorage : sessionStorage;
  const previous = persist ? sessionStorage : localStorage;
  previous.removeItem(ADMIN_TOKEN_STORAGE_KEY);
  target.setItem(ADMIN_TOKEN_STORAGE_KEY, token);
}

export function removeAdminToken(): void {
  memoryToken = undefined;
  if (typeof window === 'undefined') return;
  window.sessionStorage.removeItem(ADMIN_TOKEN_STORAGE_KEY);
  window.localStorage.removeItem(ADMIN_TOKEN_STORAGE_KEY);
}
