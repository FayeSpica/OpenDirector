const name = 'review-score-gate';
const missing = 'Need an independent approval with Score: 80/100 or higher / 需要独立批准且评分至少 80 分';

function decision(reviews) {
  const latest = new Map();
  for (const review of reviews) {
    const body = review.body ?? '';
    const fields = body.split(/\r?\n/).filter(line => /^\s*Score\s*[:：]/i.test(line));
    const score = fields.length === 1 && body.startsWith(fields[0]) && /^Score: (100|[1-9]?\d)\/100$/.exec(fields[0]);
    const changes = review.state === 'CHANGES_REQUESTED' ||
      /^\s*(?:Verdict:\s*)?(?:WITHHOLD|REQUEST CHANGES)\b/im.test(body);
    if (!changes && !fields.length) continue;
    const pass = review.state === 'APPROVED' && !changes && score && Number(score[1]) >= 80;
    latest.set(review.user.id, {
      pass: Boolean(pass),
      label: '@' + review.user.login + ' ' + (score ? score[1] + '/100' : '—') + ' #' + review.id,
    });
  }
  if (!latest.size) return { pass: false, summary: missing };
  const blocked = [...latest.values()].filter(item => !item.pass);
  const prefix = blocked.length ? 'Needs re-review / 需重新评分' : 'Approved / 已批准';
  return {
    pass: !blocked.length,
    summary: prefix + '\n\n' + [...latest.values()].map(item =>
      (item.pass ? '✅ ' : '❌ ') + item.label).join('\n\n'),
  };
}

async function evaluate(github, repo, pr) {
  const open = await github.paginate(github.rest.pulls.list, {
    ...repo, state: 'open', base: 'main', per_page: 100,
  });
  const matches = open.filter(p => p.head.sha === pr.head.sha);
  if (matches.length !== 1 || matches[0].number !== pr.number) {
    return { pass: false, summary: 'Head changed or shared by multiple PRs / 提交已变化或多个 PR 共用该提交' };
  }
  const reviews = await github.paginate(github.rest.pulls.listReviews, {
    ...repo, pull_number: pr.number, per_page: 100,
  });
  const trusted = new Map();
  const eligible = [];
  for (const review of reviews) {
    const user = review.user;
    if (!review.submitted_at || review.commit_id !== pr.head.sha ||
        !['APPROVED', 'CHANGES_REQUESTED', 'COMMENTED'].includes(review.state) ||
        user?.type !== 'User' || !user.id || user.id === pr.user.id) continue;
    if (!trusted.has(user.id)) {
      const { data } = await github.rest.repos.getCollaboratorPermissionLevel({
        ...repo, username: user.login,
      });
      trusted.set(user.id, ['admin', 'maintain', 'write'].includes(data.permission));
    }
    if (trusted.get(user.id)) eligible.push(review);
  }
  return decision(eligible.sort((a, b) => a.submitted_at.localeCompare(b.submitted_at) || a.id - b.id));
}

async function run({ github, context }) {
  const { payload, repo } = context;
  const number = payload.workflow_run
    ? /^PR-([1-9]\d*)$/.exec(payload.workflow_run.display_title)?.[1]
    : payload.pull_request?.number ?? payload.inputs?.number;
  if (!Number.isSafeInteger(Number(number)) || Number(number) < 1) throw new Error('Invalid PR / PR 编号无效');
  const params = { ...repo, pull_number: Number(number) };
  const { data: pr } = await github.rest.pulls.get(params);
  if (pr.state !== 'open' || pr.base.ref !== 'main') return;
  const { data: check } = await github.rest.checks.create({
    ...repo, name, head_sha: pr.head.sha, status: 'in_progress',
    details_url: pr.html_url,
  });
  const result = await evaluate(github, repo, pr);
  const { data: current } = await github.rest.pulls.get(params);
  const pass = result.pass && current.state === 'open' && current.base.ref === 'main'
    && current.head.sha === pr.head.sha && current.base.sha === pr.base.sha;
  await github.rest.checks.update({
    ...repo, check_run_id: check.id, status: 'completed',
    conclusion: pass ? 'success' : 'failure',
    output: {
      title: pass ? 'Review score ≥ 80 / 评分达标' : 'Review required / 评审未达标',
      summary: result.pass && !pass ? 'PR changed / PR 已变化' : result.summary,
    },
  });
}

module.exports = { run };
