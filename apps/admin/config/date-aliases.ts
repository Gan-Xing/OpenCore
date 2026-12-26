import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

// Umi 4's locale provider generates an absolute import for Moment and its
// locales. Resolve it from the provider itself to support pnpm's layout.
// The moment2dayjs preset also injects a legacy adapter into the browser.
export function dateAliases(): Record<string, string> {
  const app = createRequire(join(__dirname, '..', 'package.json'));
  const umi = createRequire(app.resolve('@umijs/max/package.json'));
  const provider = createRequire(umi.resolve('@umijs/plugins/package.json'));
  const moment = dirname(provider.resolve('moment/package.json')).replaceAll(
    '\\',
    '/',
  );
  const dayjs = dirname(app.resolve('dayjs/package.json')).replaceAll(
    '\\',
    '/',
  );
  return { moment: dayjs, [moment]: dayjs };
}
