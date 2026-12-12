import { parseArgs } from 'node:util';
import type { OpenForgePlanFormat } from '@opencore/contracts';
import {
  applyOpenForge,
  applyOpenForgeStudio,
  buildDiffPlan,
  buildGeneratePlan,
  buildPreflightReport,
  formatDiffPlanAsJson,
  formatPlanAsJson,
  formatPlanAsMarkdown,
  formatPreflightReportAsJson,
  getOpenForgeGeneratorCoreStatus,
  listOpenForgeManifests,
  rollbackOpenForge,
  rollbackOpenForgeStudio,
  runOpenForgeDoctor,
  showOpenForgeManifest,
} from '@opencore/generator-core';
import { getOpenForgeWorkspaceStatus } from './index';

type WritableStream = {
  write(message: string): void;
};

export type OpenForgeCliResult = {
  exitCode: number;
};

function printJson(stdout: WritableStream, value: unknown): void {
  stdout.write(`${JSON.stringify(value, null, 2)}\n`);
}

function printHelp(stdout: WritableStream): void {
  stdout.write(
    [
      'OpenForge V1 safe generator tool',
      '',
      'Commands:',
      '  plan      Output a read-only generate plan',
      '  diff      Output a read-only diff plan',
      '  check     Run read-only preflight checks',
      '  apply     Safely apply generated virtual files, defaulting to dry-run',
      '  rollback  Roll back files from an apply manifest, defaulting to dry-run',
      '  manifest  List or show OpenForge manifests',
      '  doctor    Check OpenForge workspace readiness without writing files',
      '  status    Print CLI wrapper and generator-core package status',
      '  studio    Generate a typed business module from a Studio definition',
      '',
      'Apply and rollback writes require explicit --yes.',
      '',
    ].join('\n'),
  );
}

function readOption(
  argv: readonly string[],
  name: string,
  fallback: string,
): string {
  const index = argv.indexOf(name);

  if (index === -1) {
    return fallback;
  }

  return argv[index + 1] ?? fallback;
}

function readFormat(argv: readonly string[]): OpenForgePlanFormat {
  const format = readOption(argv, '--format', 'json');

  if (format === 'markdown') {
    return 'markdown';
  }

  return 'json';
}

function hasFlag(argv: readonly string[], name: string): boolean {
  return argv.includes(name);
}

function buildApplyCommand(
  schemaPath: string,
  configPath: string,
  dryRun: boolean,
  yes: boolean,
): string {
  return [
    'pnpm openforge:apply --',
    '--schema',
    schemaPath,
    ...(configPath ? ['--config', configPath] : []),
    ...(dryRun ? ['--dry-run'] : []),
    ...(!dryRun && yes ? ['--yes'] : []),
  ].join(' ');
}

function buildRollbackCommand(
  manifestPath: string,
  dryRun: boolean,
  yes: boolean,
): string {
  return [
    'pnpm openforge:rollback --',
    '--manifest',
    manifestPath,
    ...(dryRun ? ['--dry-run'] : []),
    ...(!dryRun && yes ? ['--yes'] : []),
  ].join(' ');
}

export function runCli(
  argv = process.argv.slice(2),
  stdout: WritableStream = process.stdout,
  stderr: WritableStream = process.stderr,
): OpenForgeCliResult {
  const [command] = argv;

  if (command === 'studio') {
    try {
      return studio(argv.slice(1), stdout);
    } catch (error) {
      stderr.write(
        (error instanceof Error ? error.message : 'Studio generation failed.') +
          '\n',
      );
      return { exitCode: 1 };
    }
  }

  if (!command || command === '--help' || command === '-h') {
    printHelp(stdout);
    return { exitCode: 0 };
  }

  if (command === 'plan') {
    const schemaPath = readOption(
      argv,
      '--schema',
      'tools/generator/examples/core.dict.schema.json',
    );
    const format = readFormat(argv);
    const plan = buildGeneratePlan({ schemaPath });

    stdout.write(
      format === 'markdown'
        ? formatPlanAsMarkdown(plan)
        : formatPlanAsJson(plan),
    );

    return { exitCode: plan.errors.length > 0 ? 1 : 0 };
  }

  if (command === 'diff') {
    const schemaPath = readOption(
      argv,
      '--schema',
      'tools/generator/examples/core.dict.schema.json',
    );
    const diffPlan = buildDiffPlan({ schemaPath });

    stdout.write(formatDiffPlanAsJson(diffPlan));

    return { exitCode: diffPlan.errors.length > 0 ? 1 : 0 };
  }

  if (command === 'check') {
    const schemaPath = readOption(
      argv,
      '--schema',
      'tools/generator/examples/core.dict.schema.json',
    );
    const report = buildPreflightReport({ schemaPath });

    stdout.write(formatPreflightReportAsJson(report));

    return { exitCode: report.valid ? 0 : 1 };
  }

  if (command === 'apply') {
    const schemaPath = readOption(
      argv,
      '--schema',
      'tools/generator/examples/core.dict.v1.schema.json',
    );
    const configPath = readOption(argv, '--config', '');
    const yes = hasFlag(argv, '--yes');
    const dryRun = hasFlag(argv, '--dry-run') || !yes;
    const result = applyOpenForge({
      schemaPath,
      configPath: configPath || undefined,
      mode: dryRun ? 'dry-run' : 'write',
      yes,
      command: buildApplyCommand(schemaPath, configPath, dryRun, yes),
    });

    printJson(stdout, result);

    return { exitCode: result.errors.length > 0 ? 1 : 0 };
  }

  if (command === 'rollback') {
    const manifestPath = readOption(argv, '--manifest', '');
    const yes = hasFlag(argv, '--yes');
    const dryRun = hasFlag(argv, '--dry-run') || !yes;
    const result = rollbackOpenForge({
      manifestPath,
      mode: dryRun ? 'dry-run' : 'write',
      yes,
      command: buildRollbackCommand(manifestPath, dryRun, yes),
    });

    printJson(stdout, result);

    return { exitCode: result.errors.length > 0 ? 1 : 0 };
  }

  if (command === 'manifest') {
    if (hasFlag(argv, '--list')) {
      const result = listOpenForgeManifests();

      printJson(stdout, result);

      return { exitCode: result.errors.length > 0 ? 1 : 0 };
    }

    const manifestIdOrPath = readOption(argv, '--show', '');
    const result = showOpenForgeManifest({ manifestIdOrPath });

    printJson(stdout, result);

    return { exitCode: result.errors.length > 0 ? 1 : 0 };
  }

  if (command === 'doctor') {
    const result = runOpenForgeDoctor();

    printJson(stdout, result);

    return { exitCode: result.valid ? 0 : 1 };
  }

  if (command === 'status') {
    printJson(stdout, {
      command,
      status: 'workspace-ready',
      workspace: getOpenForgeWorkspaceStatus(),
      generatorCore: getOpenForgeGeneratorCoreStatus(),
      message: 'OpenForge is registered as a read-only S9 planning workspace.',
    });
    return { exitCode: 0 };
  }

  stderr.write(`Unknown OpenForge command: ${command}\n`);
  stderr.write('Run --help to list available OpenForge commands.\n');
  return { exitCode: 1 };
}

function studio(input: string[], stdout: WritableStream): OpenForgeCliResult {
  const [op, ...args] = input[0] === '--' ? input.slice(1) : input;
  const usage =
    'pnpm openforge:studio plan|diff|apply --schema PATH [--yes] or rollback --manifest PATH [--yes]';
  if (op === '--help' || op === '-h') {
    stdout.write(usage + '\n');
    return { exitCode: 0 };
  }
  const { values, tokens } = parseArgs({
    args,
    tokens: true,
    options: {
      schema: { type: 'string' },
      manifest: { type: 'string' },
      yes: { type: 'boolean' },
      'dry-run': { type: 'boolean' },
    },
  });
  if (
    !['plan', 'diff', 'apply', 'rollback'].includes(op) ||
    tokens.length !== Object.keys(values).length ||
    (values.yes && (values['dry-run'] || op === 'plan' || op === 'diff')) ||
    (op === 'rollback'
      ? !values.manifest || values.schema !== undefined
      : !values.schema || values.manifest !== undefined)
  ) {
    throw new Error(usage);
  }
  const yes = values.yes === true;
  const mode = yes ? 'write' : 'dry-run';
  const command = 'pnpm openforge:studio ' + op + (yes ? ' --yes' : '');
  const result =
    op === 'rollback'
      ? rollbackOpenForgeStudio({
          manifestPath: values.manifest ?? '',
          mode,
          yes,
          command,
        })
      : applyOpenForgeStudio({
          schemaPath: values.schema ?? '',
          diff: op === 'diff',
          mode,
          yes,
          command,
        });
  printJson(stdout, result);
  return { exitCode: result.errors.length ? 1 : 0 };
}

if (require.main === module) {
  process.exitCode = runCli().exitCode;
}
