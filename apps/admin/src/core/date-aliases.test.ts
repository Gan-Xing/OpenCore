import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { isAbsolute, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { dateAliases } from '../../config/date-aliases';

describe('admin date imports', () => {
  it('routes both Umi and bare imports to the same localized Day.js', () => {
    const aliases = dateAliases();
    const absolute = Object.keys(aliases).filter(isAbsolute);
    expect(absolute).toHaveLength(1);
    const resolve = createRequire(join(__dirname, 'test.cjs'));
    expect(resolve(absolute[0] + '/package.json').name).toBe('moment');
    expect(aliases[absolute[0]]).toBe(aliases.moment);
    expect(resolve(aliases.moment + '/package.json').name).toBe('dayjs');
    for (const lang of ['en', 'zh-cn']) {
      expect(existsSync(join(aliases.moment, 'locale', lang + '.js'))).toBe(
        true,
      );
    }
  });
});
