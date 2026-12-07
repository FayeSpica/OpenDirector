# Release tags and daily cuts

Public releases are SemVer git tags plus a GitHub Release. This page is how a cut is made. Release readiness stays the go/no-go on [#7](https://github.com/ThinkFlowLab/OpenDirector/issues/7).

## Tag

Public tags are `vMAJOR.MINOR.PATCH`. Keep a single public stream. Do not add CalVer, date tags, nightly tags, or any other public tag family.

- Daily patch cuts stay on the current minor, `v0.N.x`.
- Every 14 days, cut the next minor (`v0.2.0`, `v0.3.0`, and so on). This page does not name a calendar date for the first `v0.2.0`.
- Bump MAJOR only when declaring a supported public product (`v1.0.0`).

`v0.1.0`, `v0.1.1`, and `v0.1.2` are the first tags on this line. Each published tag has a GitHub Release. In-tree version fields stay at the last cut until the next version-bump pull request lands.

A published tag is immutable and points at one `main` commit: the commit after the version-bump pull request merges. Do not retag. Do not create a floating `latest` git tag.

Pushing the tag starts [Desktop release](../../.github/workflows/desktop-release.yml). Wait for it to attach both verified installers and their checksums to the draft, then publish the GitHub Release. Notes are English and list the merges since the previous tag.

## Stage the DSH plugin on npm

```mermaid
flowchart LR
    A["Protected release tag on main"] --> B["Pack and test on DSH"]
    B --> C["CI stages the tarball"]
    C --> D["Maintainer approves to next with 2FA"]
    D --> E["Verify the npm install"]
    E --> F["Maintainer promotes to latest"]
```

1. A repository admin enables a release tag ruleset that limits tag creation to release maintainers and protects tags against updates and deletion. Add the `NPM_TOKEN` Actions secret using a granular token scoped to `dsh-opendirector` with **Read and write (stage only)** permissions.
2. Bump the plugin version in its own package and lockfile when its tarball changes. A protected official release tag starts [DSH npm release](../../.github/workflows/dsh-npm-release.yml). It tests the tarball on DSH `0.2.2-rc.1` and `0.2.2-rc.5`, retains it with its SHA-256 in the run, and stages it for `next`. A rerun skips identical pending or published versions and stops on conflicts.
3. The npm maintainer reviews the stage ID from Actions and runs `npm stage approve <stage-id>` with 2FA. Verify the npm version from a clean DSH desktop installation and through the CLI. After the release acceptance in [RFC #728](https://github.com/ThinkFlowLab/OpenDirector/issues/728) passes, the maintainer runs `npm dist-tag add dsh-opendirector@<version> latest`.

### DSH 插件发布

1. 仓库管理员启用正式标签保护规则，仅允许发布维护者创建正式标签，并保护标签免于修改或删除。在 Actions Secrets 添加 `NPM_TOKEN`，范围限于 `dsh-opendirector`，权限选 **Read and write (stage only)**。
2. 插件产物有变化时，单独更新包清单和锁文件中的插件版本。受保护的正式标签触发打包，在 DSH `0.2.2-rc.1` 和 `0.2.2-rc.5` 试装后，保留 tarball 和 SHA-256，再提交到 npm 的 `next` 待审。重跑时，内容一致就跳过，发现冲突就停止。
3. npm 维护者根据 Actions 里的 stage ID 执行 `npm stage approve <stage-id>`，用 2FA 批准后版本进入 `next`。从 npm 用 DSH 桌面版和 CLI 验证安装。[RFC #728](https://github.com/ThinkFlowLab/OpenDirector/issues/728) 的首发验收通过后，再执行 `npm dist-tag add dsh-opendirector@<version> latest`。

## When to cut

Do not tag every merge. One cut covers that day's landed work: a version-bump pull request, then one tag.

Cut around 04:00 Asia/Shanghai, after the nightly that starts at about 02:00 Asia/Shanghai (`0 18 * * *` UTC in [`nightly.yml`](../../.github/workflows/nightly.yml)). A daily patch runs only when `main` has merges since the previous tag and both of these are green:

- [Release checks](../../.github/workflows/release-checks.yml)
- the last nightly `gate-parity` lane

Skip that morning's patch when there are no merges, or when that gate is red or still running. The advisory nightly lanes `browser-production`, `browser-extended`, and `perf-outputs` do not block. What each nightly lane covers stays in the [validation guide](validation.md).

Nightly CI is a gate, not a public release. It does not create a tag.

## Minor every 14 days

Every 14 days, the ~04:00 Asia/Shanghai cut is a minor ("big release"): `v0.(N+1).0`, not another patch. Use the same version-field alignment and an English GitHub Release. Daily patches then continue on the new minor.

If the gate is red or still running when that minor is due, delay the minor until the gate is green. Do not skip the minor, and do not cut it while the gate is red. The next green cut while a minor is waiting is that minor, not a patch.

## Version-bump pull request

Align the same fields as [#248](https://github.com/ThinkFlowLab/OpenDirector/pull/248) and [#204](https://github.com/ThinkFlowLab/OpenDirector/pull/204):

| Field | Where |
| --- | --- |
| npm package and lockfile | `package.json`, `package-lock.json` |
| Python distribution | `pyproject.toml` |
| Local API OpenAPI version | `apps/api/src/opendirector_api/main.py` (`FastAPI` `version`) |
| DeepSeek ACP `clientInfo` | `packages/core/src/opendirector/agent/deepseek.py` |
| Claude plugin manifest | `packages/core/src/opendirector/agent/native.py` (the `version` written into `.claude-plugin/plugin.json`) |

On every other change, leave these fields at the last cut. Tag the `main` commit after this pull request merges.

## Later installable nightlies

If installable nightlies are added later, publish them as GitHub prereleases (for example `v0.1.3-nightly.YYYYMMDD`) and keep the repository's latest release on the public SemVer tag. Prereleases stay off the public tag stream.
