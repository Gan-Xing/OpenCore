import {
  effectiveFeatures,
  parseDefinition,
  parseValues,
  submissionSteps,
  StudioRuleError,
  type ReviewPlan,
  type StudioRecord,
  type StudioValues,
  type TrialInput,
  type TrialPath,
  type TrialResult,
} from '@opencore/contracts';
import type { PrismaTransactionClient as Tx } from '@opencore/database';
import type { StudioModule } from '@prisma/client';
import {
  assertCurrent,
  forbidden,
  invalid,
  validateBody,
  type Actor,
} from './studio-policy';
import { installed, requireInstaller, checkValues } from './studio-extensions';
import {
  activePeople,
  checkReferences,
  referenceDirectory,
} from './studio-directory';

export function reviewStages(
  steps: StudioRecord['steps'],
  names: ReadonlyMap<string, string>,
): ReviewPlan['stages'] {
  return steps.map((step) => ({
    name: step.name,
    mode: step.ballot?.mode ?? 'sequential',
    required: step.ballot?.required ?? 1,
    reviewers: (step.ballot?.reviewers ?? [step.approverId]).map((id) => ({
      id,
      name: names.get(id) ?? id,
    })),
  }));
}

function failed(error: unknown): TrialPath {
  if (!(error instanceof StudioRuleError)) throw error;
  return {
    stages: [],
    error: { en: error.message, zh: error.zh, path: error.path },
  };
}
function outcome(
  a: TrialPath,
  b: TrialPath,
): TrialResult['cases'][number]['outcome'] {
  if (a.error || b.error) return 'blocked';
  if (a.stages.length < b.stages.length) return 'added';
  if (a.stages.length > b.stages.length) return 'reduced';
  return JSON.stringify(a.stages) === JSON.stringify(b.stages)
    ? 'same'
    : 'changed';
}

// Parse each side once. Invalid bindings on one side should still leave the
// working path visible on the other, including when repairing an old workflow.
export async function trialApprovals(
  tx: Tx,
  u: Actor,
  row: StudioModule,
  body: TrialInput,
): Promise<TrialResult> {
  if (!u.manager) forbidden();
  if (row.extension) requireInstaller(u);
  validateBody(body, ['revision', 'features', 'applicantId', 'samples']);
  assertCurrent(row.revision, body.revision);
  if (!row.published || row.draft)
    invalid('Publish the current draft first.', '请先发布模块草稿。');
  if (
    !body.features ||
    !Array.isArray(body.samples) ||
    !body.samples.length ||
    body.samples.length > 30 ||
    typeof body.applicantId !== 'string' ||
    !body.applicantId.trim() ||
    body.applicantId.length > 128 ||
    body.applicantId.includes('\0')
  )
    invalid(
      'Select an applicant and provide 1–30 cases.',
      '请选择申请人并提供 1 至 30 组试算数据。',
    );
  const def = parseDefinition(row.published),
    ext = installed(row);
  const { eligible } = await activePeople(tx, u.tenantId, [body.applicantId]);
  const applicant = eligible.find((a) => a.id === body.applicantId && a.writer);
  if (
    !applicant ||
    (!applicant.manager &&
      [def.readRoles, def.writeRoles].some(
        (roles) =>
          roles.length && !roles.some((r) => applicant.roles.includes(r)),
      ))
  )
    invalid(
      'Choose an active company member with write access.',
      '请选择本企业有权填报的在职申请人。',
    );
  const directory = await referenceDirectory(tx, u.tenantId);
  const names = new Map(
    [...directory.approvers].map(([id, p]) => [id, p.name]),
  );
  const check = checkValues(ext);
  async function prepare(features: unknown) {
    try {
      const { workflow } = effectiveFeatures(def, ext, features);
      await checkReferences(
        tx,
        u.tenantId,
        def,
        !!ext,
        workflow?.stages.flatMap((s) => s.reviewers),
        directory,
      );
      return (values: StudioValues): TrialPath => {
        try {
          const parsed = parseValues(def, values);
          check?.(parsed);
          return {
            stages: reviewStages(
              submissionSteps(def, parsed, body.applicantId, workflow),
              names,
            ),
          };
        } catch (error) {
          return failed(error);
        }
      };
    } catch (error) {
      const problem = failed(error);
      return () => problem;
    }
  }
  const currentPath = await prepare(row.features),
    proposedPath = await prepare(body.features);
  const cases = body.samples.map((sample) => {
    validateBody(sample, ['label', 'values']);
    const { label, values } = sample;
    if (
      typeof label !== 'string' ||
      !label.trim() ||
      label.length > 80 ||
      /[\p{Cc}\p{Cs}]/u.test(label)
    )
      invalid('Provide a short case label.', '请使用 1 至 80 字的试算名称。');
    const current = currentPath(values),
      proposed = proposedPath(values);
    return {
      label: label.trim(),
      current,
      proposed,
      outcome: outcome(current, proposed),
    };
  });
  return { revision: row.revision, version: row.version, cases };
}
