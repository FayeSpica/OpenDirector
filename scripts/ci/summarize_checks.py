"""Fail the stable required check unless every enabled release lane succeeded."""
import json
import os
from pathlib import Path

if __package__:
    from .select_checks import PR_SKIPS
else:
    from select_checks import PR_SKIPS


def main(env):
    results = json.loads(env['CHECK_RESULTS'])
    static_enabled = json.loads(env['STATIC_ENABLED'])
    if not isinstance(static_enabled, bool):
        raise SystemExit('STATIC_ENABLED must be a JSON boolean')
    expected = {'static', 'python', 'python-native', 'windows-cli', 'frontend', 'browser', 'desktop'}
    if set(results) != expected:
        raise SystemExit('Missing or unexpected release-check lanes')
    scope = results['static'].get('outputs', {})
    heavy = scope.get('run-heavy', '')
    desktop = scope.get('run-desktop', '')
    if any(decision not in {'', 'true', 'false'} for decision in (heavy, desktop)):
        raise SystemExit('Invalid check-scope decision / 检查范围判定无效')
    docs_only = heavy == 'false'
    skip_desktop = desktop == 'false'
    event = env.get('GITHUB_EVENT_NAME')
    comparable = (static_enabled and results['static']['result'] == 'success'
                  and str(scope.get('changed-files', '')).isdigit()
                  and int(scope['changed-files']) > 0)
    if docs_only and not (
        comparable and event in {'pull_request', 'merge_group'}
        and scope.get('scope-reason') == 'docs_only'
    ):
        raise SystemExit('Unproven documentation-only skip / 无法证明纯文档跳过依据')
    if skip_desktop and not (
        comparable and (
            (event in {'pull_request', 'merge_group'} and scope.get('scope-reason') in {'docs_only', 'non_documentation'})
            or (event == 'push' and scope.get('scope-reason') == 'event_requires_full')
        )
    ):
        raise SystemExit('Unproven desktop skip / 无法证明桌面安装检查的跳过依据')
    profile = scope.get('pr-profile', '')
    skipped = PR_SKIPS.get(profile, ())
    if profile or scope.get('pr-skip'):
        if not (comparable and event == 'pull_request' and heavy == 'true' and skipped
                and scope.get('scope-reason') == 'non_documentation'
                and scope.get('pr-skip') == ',' + ','.join(skipped) + ','):
            raise SystemExit('Invalid PR scope / PR 检查范围无效')
    shards = scope.get('python-shards')
    focused = profile in {'leaf_tests', 'node_and_leaf'}
    if focused or shards:
        names = list(json.loads(Path(__file__).with_name('python_shards.json').read_text())['shards'])
        selected = json.loads(shards or '[]')
        if (not focused or not isinstance(selected, list) or 'core' not in selected
                or selected != [name for name in names if name in selected]):
            raise SystemExit('Invalid test shard selection / 选定的测试分片无效')
    rows = []
    failed = []
    for name in sorted(expected):
        result = results[name]['result']
        allowed = {'success'}
        if name in skipped or (name == 'desktop' and skip_desktop) or (docs_only and name not in {'static', 'desktop'}):
            allowed = {'skipped'}
        if name == 'static' and not static_enabled:
            allowed.add('skipped')
        rows.append(f'| {name} | {result} |')
        if result not in allowed:
            failed.append(name)
    summary = 'Full checks required / 需要完整检查'
    if docs_only:
        summary = ('Documentation-only PR / merge group: static passed; heavy checks intentionally skipped. / '
                   '纯文档 PR / 合并组合：静态通过，按明确范围跳过重检查。')
    elif profile:
        summary = f'PR scope / PR 检查范围 — {profile}'
        if shards:
            summary += ' · Python ' + ', '.join(selected)
    elif skip_desktop:
        summary = 'Desktop installers skipped by path scope. / 按变更范围跳过桌面安装检查。'
    report = '\n'.join([
        '## Release checks / 发布检查', '', summary,
        'Scope / 范围: ' + str(scope.get('scope-reason', 'full'))
        + '; changed paths / 变更路径数: ' + str(scope.get('changed-files', 'unknown')), '',
        '| Lane / 检查线 | Result / 结果 |', '| --- | --- |', *rows, '',
    ])
    print(report)
    if path := env.get('GITHUB_STEP_SUMMARY'):
        with Path(path).open('a', encoding='utf-8') as output:
            output.write(report)
    if failed:
        raise SystemExit('Release checks failed / 发布检查失败: ' + ', '.join(failed))


if __name__ == '__main__':
    main(os.environ)
