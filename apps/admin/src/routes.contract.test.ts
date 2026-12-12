import { describe, expect, it } from 'vitest';
import routes from '../config/routes';

type AdminRoute = {
  component?: string;
  hideInMenu?: boolean;
  layout?: boolean;
  name?: string;
  path?: string;
  redirect?: string;
  routes?: AdminRoute[];
};

function flattenRoutes(items: readonly AdminRoute[]): AdminRoute[] {
  return items.flatMap((item) => [
    item,
    ...(item.routes ? flattenRoutes(item.routes) : []),
  ]);
}

describe('Admin routes', () => {
  const flatRoutes = flattenRoutes(routes as AdminRoute[]);

  it('registers one visible Studio entry under tools behind its own read permission', () => {
    const studio = flatRoutes.filter((route) => route.path === '/tools/studio');
    expect(studio).toHaveLength(1);
    expect(studio[0]).toMatchObject({
      name: 'studio',
      component: './Studio',
      access: 'canReadStudio',
    });
    expect(studio[0].hideInMenu).not.toBe(true);
    expect(studio[0].redirect).toBeUndefined();
    expect(routes.find((route) => route.path === '/tools')?.routes).toContain(
      studio[0],
    );
  });

  it('registers hidden redirect and exception routes', () => {
    expect(flatRoutes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          component: './Redirect',
          hideInMenu: true,
          layout: false,
          path: '/redirect/*',
        }),
        expect.objectContaining({
          component: './Exception/403',
          hideInMenu: true,
          name: 'exception.403',
          path: '/403',
        }),
        expect.objectContaining({
          component: './Exception/404',
          hideInMenu: true,
          name: 'exception.404',
          path: '/404',
        }),
        expect.objectContaining({
          component: './Exception/500',
          hideInMenu: true,
          name: 'exception.500',
          path: '/500',
        }),
      ]),
    );
  });

  it.each(['/business/pool', '/business/lifecycle'])(
    'requires lifecycle read access for %s',
    (path) => {
      expect(flatRoutes.find((route) => route.path === path)).toMatchObject({
        access: 'canReadLifecycle',
      });
    },
  );

  it('registers the system notices route', () => {
    expect(flatRoutes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          component: './System/Notices',
          name: 'notices',
          path: '/system/notices',
        }),
      ]),
    );
  });

  it('registers system area and redirects the old tool entry', () => {
    expect(flatRoutes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          access: 'canReadAreaData',
          component: './System/Area',
          name: 'area',
          path: '/system/area',
        }),
        expect.objectContaining({
          hideInMenu: true,
          path: '/tools/area',
          redirect: '/system/area',
        }),
      ]),
    );
  });

  it('keeps the catch-all route after explicit exception routes', () => {
    const explicit404Index = routes.findIndex((route) => route.path === '/404');
    const catchAllIndex = routes.findIndex((route) => route.path === '/*');

    expect(explicit404Index).toBeGreaterThanOrEqual(0);
    expect(catchAllIndex).toBeGreaterThan(explicit404Index);
  });
});
