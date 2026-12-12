import { runCli } from './cli';

function execute(...args: string[]) {
  let out = '',
    error = '';
  const { exitCode } = runCli(
    ['studio', ...args],
    {
      write(s) {
        out += s;
      },
    },
    {
      write(s) {
        error += s;
      },
    },
  );
  return { exitCode, out, error };
}

describe('OpenForge Studio CLI', () => {
  const schema = 'tools/generator/examples/studio-equipment.json';
  it('accepts plan, diff and apply preview on a real studio definition', () => {
    for (const op of ['plan', 'diff', 'apply']) {
      const result = execute('--', op, '--schema', schema);
      expect(result.exitCode).toBe(0);
      const report = JSON.parse(result.out);
      expect(report.mode).toBe('dry-run');
      expect(
        report.entries.map((e: { targetPath: string }) => e.targetPath),
      ).toContain('generated/studio/equipment/model.ts');
    }
  });
  it.each([
    [],
    ['plan'],
    ['apply', '--schema', schema, '--yes', '--dry-run'],
    ['apply', '--yes', '--schema', '../bad.json'],
    ['diff', '--schema', schema, '--yes'],
    ['rollback', '--schema', schema],
    ['plan', '--schema', schema, '--schema', schema],
    ['apply', '--schema', schema, '--unsafe'],
  ])('rejects ambiguous or unsafe requests (%s)', (...args) => {
    const result = execute(...args);
    expect(result.exitCode).toBe(1);
    expect(result.error).not.toBe('');
  });
});
