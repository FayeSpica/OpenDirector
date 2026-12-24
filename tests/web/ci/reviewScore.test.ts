import assert from 'node:assert/strict';
import test from 'node:test';
import gate from '../../../scripts/github/review-score.cjs';

const pr = {
  number: 42, user: { id: 1 }, state: 'open', head: { sha: 'tip' },
  base: { ref: 'main', sha: 'base' }, body: 'Score: 100/100',
};
const approval = {
  id: 12, submitted_at: '2026-12-24T01:00:00Z', commit_id: 'tip',
  user: { id: 2, type: 'User', login: 'reviewer' }, state: 'APPROVED', body: 'Score: 80/100',
};

function fixture(reviews: Partial<typeof approval>[], permission = 'write') {
  const results: string[] = [];
  const open = [pr];
  let current = pr;
  const github = {
    rest: {
      pulls: {
        get: ({ pull_number }: { pull_number: number }) => {
          assert.equal(pull_number, 42);
          return { data: current };
        },
        list: () => open,
        listReviews: () => reviews.map(review => ({ ...approval, ...review })),
      },
      repos: { getCollaboratorPermissionLevel: () => ({ data: { permission } }) },
      checks: {
        create: (check: { head_sha: string; name: string; status: string }) => {
          assert.equal(check.name, 'review-score-gate');
          assert.equal(check.head_sha, 'tip');
          results.push(check.status);
          return { data: { id: 99 } };
        },
        update: (check: { check_run_id: number; conclusion: string }) => {
          assert.equal(check.check_run_id, 99);
          results.push(check.conclusion);
        },
      },
    },
    paginate: (list: () => unknown) => list(),
  };
  return {
    results, open, github,
    moveHead() { current = { ...pr, head: { sha: 'new' } }; },
    async run(payload: object = { pull_request: pr }) {
      await gate.run({ github, context: { payload, repo: { owner: 'org', repo: 'project' } } });
      return results.at(-1);
    },
  };
}

test('the author body, an old commit, dismissed reviews and ineligible accounts cannot approve', async () => {
  assert.equal(await fixture([]).run(), 'failure');
  assert.equal(await fixture([
    { user: { ...approval.user, id: 1 } }, { user: { ...approval.user, type: 'Bot' } },
    { commit_id: 'old' }, { state: 'DISMISSED' }, { state: 'PENDING' }, { submitted_at: '' },
  ]).run(), 'failure');
  assert.equal(await fixture([{}], 'read').run(), 'failure');
});

test('requires one explicit score on the first line and a native approval', async () => {
  assert.equal(await fixture([{}]).run({ workflow_run: { display_title: 'PR-42' } }), 'success');
  assert.equal(await fixture([{ body: 'Score: 100/100\r\nPASS tip' }]).run({ inputs: { number: '42' } }), 'success');
  for (const body of ['Score: 79/100', 'Score: 101/100', 'Score: 80.5/100', 'LGTM',
    'Score: 90/100\nScore: 20/100', 'Score: 90/100\nWITHHOLD', 'Example\nScore: 99/100', '> Score: 90/100']) {
    assert.equal(await fixture([{ body }]).run(), 'failure', body);
  }
  assert.equal(await fixture([{ state: 'COMMENTED' }]).run(), 'failure');
});

test('only the same reviewer can resolve their own low score with a new scored approval', async () => {
  const low = { id: 9, body: 'Score: 45/100', state: 'COMMENTED' };
  const other = { user: { ...approval.user, id: 3, login: 'second' } };
  assert.equal(await fixture([low, other, { id: 11, body: 'LGTM' }]).run(), 'failure');
  assert.equal(await fixture([{}, low, other]).run(), 'success');
  assert.equal(await fixture([{}, { id: 13, state: 'CHANGES_REQUESTED', body: '' }]).run(), 'failure');
  assert.equal(await fixture([{}, { id: 13, state: 'COMMENTED', body: 'REQUEST CHANGES tip' }]).run(), 'failure');
});

test('a shared or changed head cannot receive a passing check', async () => {
  const shared = fixture([{}]);
  shared.open.push({ ...pr, number: 43 });
  assert.equal(await shared.run(), 'failure');
  const moving = fixture([{}]);
  moving.github.rest.pulls.listReviews = () => { moving.moveHead(); return [approval]; };
  assert.equal(await moving.run(), 'failure');
});

test('a permission API error leaves a pending check and fails the workflow', async () => {
  const failed = fixture([{}]);
  failed.github.rest.repos.getCollaboratorPermissionLevel = () => { throw new Error('unavailable'); };
  await assert.rejects(failed.run(), /unavailable/);
  assert.deepEqual(failed.results, ['in_progress']);
});
