const labels = require('../../.github/pr-labels.json');

async function run({ github, context, core }) {
  if (!['push', 'workflow_dispatch'].includes(context.eventName)) return;
  const repo = context.repo;
  for (const label of labels) {
    try {
      await github.rest.issues.getLabel({ ...repo, name: label.name });
    } catch (error) {
      if (error.status !== 404) throw error;
      await github.rest.issues.createLabel({ ...repo, ...label });
    }
  }
  await core.summary.addHeading('Labels / 标签')
    .addRaw('Configured labels exist; existing labels are preserved. / 配置中的标签已存在，保留原有标签。')
    .write();
}
module.exports = { run };
