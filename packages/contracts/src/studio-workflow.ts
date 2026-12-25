import type { StudioField, StudioRecord, StudioValues } from './studio';
import type {
  ReviewStage,
  StudioWorkflow,
  StudioReassign,
} from './studio-extension';
import { matches, parseCondition } from './studio-condition';
import { check, distinct, list, oneOf, shape, text } from './studio-validation';

type Snapshot = StudioRecord['steps'][number];

export function parseWorkflow(
  input: unknown,
  fields: StudioField[],
): StudioWorkflow {
  const data = shape(input, 'workflow', ['stages']);
  const stages = list(data.stages, 'workflow.stages', 12, 1).map(
    (raw, i): ReviewStage => {
      const path = 'workflow.stages.' + i;
      const s = shape(raw, path, [
        'name',
        'mode',
        'reviewers',
        'required',
        'when',
      ]);
      const mode = oneOf(
        s.mode,
        ['all', 'any', 'quorum', 'sequential'],
        path + '.mode',
      );
      const reviewers = list(
        s.reviewers,
        path + '.reviewers',
        12,
        mode === 'quorum' ? 2 : 1,
      ).map((id, j) => text(id, path + '.reviewers.' + j, 128));
      distinct(reviewers, path + '.reviewers');
      const stage: ReviewStage = {
        name: text(s.name, path + '.name'),
        mode,
        reviewers,
      };
      if (mode === 'quorum') {
        check(
          typeof s.required === 'number' &&
            Number.isInteger(s.required) &&
            s.required >= 1 &&
            s.required <= reviewers.length,
          path + '.required',
          'Quorum must be between one and the reviewer count.',
          '通过人数须在 1 和审批人数之间。',
        );
        stage.required = s.required;
      } else
        check(
          s.required === undefined,
          path + '.required',
          'Only a quorum accepts a threshold.',
          '只有指定人数通过时才需要设置人数。',
        );
      if (s.when !== undefined) {
        const cond = shape(s.when, path + '.when', ['match', 'conditions']);
        stage.when = {
          match: oneOf(cond.match, ['all', 'any'], path + '.when.match'),
          conditions: list(
            cond.conditions,
            path + '.when.conditions',
            6,
            1,
          ).map((v, n) =>
            parseCondition(v, fields, path + '.when.conditions.' + n),
          ),
        };
      }
      return stage;
    },
  );
  distinct(
    stages.map((s) => s.name),
    'workflow.stages',
    '.name',
  );
  check(
    stages.some((s) => !s.when),
    'workflow.stages',
    'Keep at least one unconditional review stage.',
    '至少保留一个无条件审核节点。',
  );
  return { stages };
}

// Take a snapshot once. A later publication, department change or upgrade
// must not silently change the voting rules on an open request.
export function workflowPath(workflow: StudioWorkflow, values: StudioValues) {
  return workflow.stages.filter(
    ({ when }) =>
      !when ||
      when.conditions[when.match === 'all' ? 'every' : 'some']((condition) =>
        matches({ condition }, values),
      ),
  );
}

export function beginWorkflow(
  workflow: StudioWorkflow,
  values: StudioValues,
  creator: string,
): Snapshot[] {
  return workflowPath(workflow, values).map((stage) => {
    check(
      !stage.reviewers.includes(creator),
      'workflow',
      'Applicants cannot review their own submission.',
      '申请人不能参加本人单据的审批，请联系管理员调整审批人。',
    );
    const required =
      stage.mode === 'any' ? 1 : (stage.required ?? stage.reviewers.length);
    return {
      name: stage.name,
      approverId: stage.reviewers[0],
      ballot: {
        mode: stage.mode,
        reviewers: [...stage.reviewers],
        required,
        approved: [],
      },
    };
  });
}

export function pendingReviewers(step: Snapshot | undefined): string[] {
  if (!step) return [];
  if (!step.ballot) return [step.approverId];
  const { reviewers, approved, mode, required } = step.ballot;
  if (approved.length >= required) return [];
  const waiting = reviewers.filter((id) => !approved.includes(id));
  return mode === 'sequential' ? waiting.slice(0, 1) : waiting;
}

export function castVote(current: Snapshot, actorId: string) {
  check(
    current.ballot && pendingReviewers(current).includes(actorId),
    'actorId',
    'No outstanding vote for this member.',
    '该成员没有待处理的审批任务。',
  );
  const ballot = {
    ...current.ballot,
    approved: [...current.ballot.approved, actorId],
  };
  const step = { ...current, ballot };
  const waiting = pendingReviewers(step);
  step.approverId = waiting[0] ?? actorId;
  return { step, complete: waiting.length === 0 };
}

export function reassignReview(
  record: StudioRecord,
  input: StudioReassign,
  actorId: string,
): StudioRecord {
  const current = record.steps[record.stepIndex];
  const from = text(input.from, 'from', 128),
    to = text(input.to, 'to', 128);
  const comment = text(input.reason, 'reason', 500);
  check(
    record.status === 'pending' &&
      current?.ballot &&
      pendingReviewers(current).includes(from),
    'from',
    'Select an outstanding advanced review.',
    '请选择当前高级流程中未处理的审批人。',
  );
  check(
    to !== record.createdBy && !current.ballot.reviewers.includes(to),
    'to',
    'Choose a new reviewer other than the applicant.',
    '新审批人不能是申请人或本节点已有审批人。',
  );
  const ballot = {
    ...current.ballot,
    reviewers: current.ballot.reviewers.map((id) => (id === from ? to : id)),
  };
  const step = {
    ...current,
    ballot,
    approverId: current.approverId === from ? to : current.approverId,
  };
  return {
    ...record,
    steps: record.steps.map((s, i) => (i === record.stepIndex ? step : s)),
    history: [
      ...record.history,
      {
        action: 'reassign',
        at: new Date().toISOString(),
        actorId,
        step: current.name,
        comment,
        from,
        to,
      },
    ],
  };
}
