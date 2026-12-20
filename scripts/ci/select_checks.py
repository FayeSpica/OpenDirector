"""Select checks from the whole PR, merge group or push; fail closed on unknowns."""
import argparse
import json
import os
from pathlib import Path, PurePosixPath
import re
import subprocess


ROOT_DOCUMENTS = {'README.md', 'README.zh-CN.md', 'CONTRIBUTING.md', 'CHANGELOG.md'}
DOCUMENT_SUFFIXES = {'.md', '.png', '.jpg', '.jpeg', '.gif', '.webp'}
DESKTOP_INPUT_DIRS = (
    'apps/', 'packages/', 'scripts/', '.github/actions/',
    'tests/fixtures/timeline-text/',
)
DESKTOP_INPUT_FILES = {
    '.github/workflows/ci.yml', '.github/workflows/release-checks.yml',
    '.github/workflows/desktop-release.yml', '.github/workflows/desktop-installers.yml',
    '.nvmrc', '.npmrc', 'MANIFEST.in', 'build_backend.py',
    'package.json', 'package-lock.json', 'pyproject.toml', 'requirements.txt',
    'setup.py', 'vite.config.ts', 'tsconfig.json',
}
REASONS = {
    'docs_only': 'Documentation only; heavy checks skipped / 纯文档，跳过重检查',
    'non_documentation': 'Code, configuration or other inputs changed / 代码、配置或其他输入有变更',
    'comparison_unavailable': 'Diff could not be proven; run full checks / 无法确认差异，运行完整检查',
    'empty_diff': 'Empty diff; run full checks / 差异为空，运行完整检查',
    'event_requires_full': 'This event requires full checks / 本事件要求完整检查',
    'plugin_changed': 'Plugin or its check inputs changed / 插件或其检查输入有变更',
    'plugin_unchanged': 'No plugin check inputs changed; tests skipped / 插件检查输入未变，跳过测试',
}


def documentation(path):
    if path in ROOT_DOCUMENTS:
        return True
    if not path.startswith('docs/') or '\\' in path or any(part in {'', '.', '..'} for part in path.split('/')):
        return False
    return PurePosixPath(path).suffix.lower() in DOCUMENT_SUFFIXES


PR_SKIPS = {
    'standalone': ('browser', 'frontend', 'python', 'python-native', 'windows-cli'),
    'node_tests': ('browser', 'python', 'python-native', 'windows-cli'),
    'web': ('python', 'python-native', 'windows-cli'),
    'python_tests': ('browser', 'frontend'),
    'node_and_leaf': ('browser', 'python-native', 'windows-cli'),
    'leaf_tests': ('browser', 'frontend', 'python-native', 'windows-cli'),
    'provider': ('browser', 'python-native'),
    'skill': ('browser', 'python-native', 'windows-cli'),
}


NODE_INPUTS = 'tests/web/'


def pr_profile(paths):
    files = [path for path in paths if not documentation(path)]
    if not files:
        return ''
    if all(path.startswith(('website/', 'plugins/deepseek-harness/')) for path in files):
        return 'standalone'
    if all(path.startswith('tests/browser/') and path.endswith('.mjs') for path in files):
        scripts = json.loads((Path(__file__).parents[2] / 'tests/browser/manifest.json').read_text())['scripts']
        lanes = {path: {lane for row in scripts if path == 'tests/browser/' + row['file']
                        for lane in row.get('lanes', [])} for path in files}
        nightly = {'extended', 'extendedFixture', 'extendedHttpFixture', 'production'}
        if all(value and value <= nightly for value in lanes.values()):
            return 'node_tests'
    if all(path.startswith(NODE_INPUTS) for path in files):
        return 'node_tests'
    if all(path.startswith(('tests/web/', 'tests/browser/', 'apps/web/src/features/', 'apps/web/src/styles/',
                            'apps/web/src/i18n/messages/'))
           and path != 'apps/web/src/features/canvas/connectionPolicy.ts' for path in files):
        return 'web'
    tests = [path for path in files if not path.startswith(NODE_INPUTS)]
    if tests and all(path.startswith('tests/python/') and not path.startswith('tests/python/ci/')
           and re.fullmatch(r'test_\w+\.py', PurePosixPath(path).name) for path in tests):
        if len(tests) != len(files):
            return 'node_and_leaf'
        return 'python_tests'
    if any(path.startswith('packages/core/src/opendirector/') for path in files) and all(
            path.startswith(('packages/core/src/opendirector/integrations/',
                            'packages/core/src/opendirector/local_h3/',
                            'packages/core/src/opendirector/application/providers/',
                            'tests/python/providers/', 'tests/python/canvas/', 'tests/python/creation/')) for path in files):
        return 'provider'
    if any(path.startswith('packages/agent/skills/') for path in files) and all(
            path.startswith(('packages/agent/skills/', 'tests/python/creation/', 'tests/python/agent/test_skill_'))
            for path in files):
        return 'skill'
    return ''


def test_shards(paths, repository):
    """Keep the inventory audit and whole owning shards for leaf test edits."""
    root = Path(repository or '.')
    files = {path for path in paths if not documentation(path)}
    if any(path.startswith(('tests/python/desktop/', 'tests/python/agent/')) for path in files):
        return None
    if not all((root / path).is_file() for path in files):
        return None
    names = {PurePosixPath(path).stem for path in files}
    for source in (root / 'tests').rglob('*.py'):
        if source.relative_to(root).as_posix() not in files:
            text = source.read_text(encoding='utf-8')
            if any(name in text for name in names):
                return None
    manifest = json.loads(Path(__file__).with_name('python_shards.json').read_text())
    return [name for name, modules in manifest['shards'].items()
            if name == manifest['default_shard'] or files.intersection(modules)]


def changed_paths(event, base, *, head=None, repository=None):
    """Return all changed paths, or None when the range cannot be proven."""
    if not re.fullmatch(r'[0-9a-f]{40}', base or ''):
        return None
    try:
        if event == 'merge_group':
            if not re.fullmatch(r'[0-9a-f]{40}', head or ''):
                return None
            actual = subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=repository,
                                            stderr=subprocess.DEVNULL, timeout=30).decode().strip()
            if actual != head:
                return None
            subprocess.check_output(['git', 'merge-base', '--is-ancestor', base, head],
                                    cwd=repository, stderr=subprocess.DEVNULL, timeout=30)
        # PRs use the merge base; queues use the event's base through the entire
        # synthetic head, including preceding PRs. Keep both sides of renames.
        comparison = base + ('...HEAD' if event == 'pull_request' else '..HEAD')
        diff = subprocess.check_output(
            ['git', 'diff', '--no-ext-diff', '--no-renames', '--name-only', '-z', comparison, '--'],
            cwd=repository, stderr=subprocess.DEVNULL, timeout=30,
        )
        if diff and not diff.endswith(b'\0'):
            return None
        return diff.decode('utf-8').rstrip('\0').split('\0') if diff else []
    except (OSError, subprocess.SubprocessError, UnicodeError):
        return None


def select(event, base, *, head=None, repository=None):
    result = {'run-heavy': 'true', 'run-desktop': 'true',
              'scope-reason': 'event_requires_full', 'changed-files': '0'}
    if event not in {'pull_request', 'merge_group', 'push'}:
        return result
    result['scope-reason'] = 'comparison_unavailable'
    paths = changed_paths(event, base, head=head, repository=repository)
    if paths is None:
        return result
    result['changed-files'] = str(len(paths))
    if not paths:
        result['scope-reason'] = 'empty_diff'
    else:
        if not any(path.startswith(DESKTOP_INPUT_DIRS) or path in DESKTOP_INPUT_FILES for path in paths):
            result['run-desktop'] = 'false'
        if event != 'push' and all(documentation(path) for path in paths):
            result.update({'run-heavy': 'false', 'scope-reason': 'docs_only'})
        else:
            result['scope-reason'] = 'event_requires_full' if event == 'push' else 'non_documentation'
    if event == 'pull_request' and (profile := pr_profile(paths)):
        if profile in {'python_tests', 'node_and_leaf'}:
            tests = [p for p in paths if not p.startswith(NODE_INPUTS)]
            if shards := test_shards(tests, repository):
                profile = 'leaf_tests' if profile == 'python_tests' else 'node_and_leaf'
                result['python-shards'] = json.dumps(shards, separators=(',', ':'))
            elif profile == 'node_and_leaf':
                return result
        result['pr-profile'] = profile
        result['pr-skip'] = ',' + ','.join(PR_SKIPS[profile]) + ','
    return result


def select_dsh(event, base, *, head=None, repository=None):
    result = {'run-dsh': 'true', 'scope-reason': 'event_requires_full', 'changed-files': '0'}
    if event not in {'pull_request', 'merge_group', 'push'}:
        return result
    paths = changed_paths(event, base, head=head, repository=repository)
    if paths is None:
        result['scope-reason'] = 'comparison_unavailable'
    elif not paths:
        result['scope-reason'] = 'empty_diff'
    else:
        result['changed-files'] = str(len(paths))
        relevant = any(path.startswith('plugins/deepseek-harness/') or path in {
            '.github/workflows/dsh-plugin.yml', '.github/workflows/dsh-npm-release.yml',
            'scripts/ci/select_checks.py', 'scripts/ci/verify_dsh_install.sh',
        } for path in paths)
        result.update({'run-dsh': 'true' if relevant else 'false',
                       'scope-reason': 'plugin_changed' if relevant else 'plugin_unchanged'})
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--dsh', action='store_true', help='Select plugin checks / 判断插件检查范围')
    args = parser.parse_args()
    event = os.environ.get('GITHUB_EVENT_NAME')
    base = os.environ.get({'merge_group': 'MERGE_GROUP_BASE_SHA', 'push': 'PUSH_BASE_SHA'}.get(event, 'PR_BASE_SHA'))
    selector = select_dsh if args.dsh else select
    result = selector(event, base, head=os.environ.get('GITHUB_SHA'))
    print(json.dumps(result))
    if path := os.environ.get('GITHUB_OUTPUT'):
        with Path(path).open('a', encoding='utf-8') as output:
            output.writelines(f'{key}={value}\n' for key, value in result.items())
    if path := os.environ.get('GITHUB_STEP_SUMMARY'):
        with Path(path).open('a', encoding='utf-8') as output:
            output.write('## Check scope / 检查范围\n\n' + REASONS[result['scope-reason']]
                         + '\n\nChanged paths / 变更路径数: ' + result['changed-files'] + '\n')


if __name__ == '__main__':
    main()
