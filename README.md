# Desktop legacy workspace migration evidence

Tested candidate `e7d3288c55fd59db4b2972043a020ed84155e4dc` against base
`5877d1eaff817aec5830555f43b8f8f5638aae1f` on macOS arm64.
The build sources were checked against the committed diff. The capture runs
the candidate Electron main entry and its bundled Python runtime, with a
separate Electron profile and a synthetic home directory.

## Recording

[Play the migration workflow](desktop-migration.mp4)

| From | Observable result |
| --- | --- |
| 0:00 | Startup detects two legacy projects in the Chinese wizard |
| 0:02 | **Later** returns to the current canvas. The fixture remains only in the legacy workspace |
| 0:04 | The language changes to English and the app menu reopens the wizard |
| 0:06 | Confirmation starts copying. The first fixture is published and the second begins copying |
| 0:08 | Pause leaves the published project available. Continue migrates the remaining fixture |
| 0:14 | The summary returns to the project list, where the migrated canvas can be selected |
| 0:19 | The image asset and canvas remain visible after reload. The terminal discovery assertion also passes |

- [Chinese detection](detection-zh.png) and [English detection](detection-en.png)
- [Paused after the first publication](paused.png) and [completed summary](summary.png)
- [Unified project list](project-list.png) and [migrated canvas after reload](after-reload.png)

## Local checks

| Check | Result |
| --- | --- |
| Focused project, migration, desktop, CLI, and localization tests | 168 passed |
| Additional CLI integration tests with an isolated HOME | 50 passed |
| Desktop tests against the bundled Python runtime | 15 passed |
| i18n and browser locale checks | Passed |
| Python import boundaries and production frontend build | Passed |
| Recording integrity | H.264, 1200 × 760, 22.83 seconds, fully decoded with FFmpeg |

Python coverage includes host access, a playable source video retrieved by
byte range, collision handling, preservation of legacy model configuration,
and forced process termination before and after publication. Regression coverage includes default and custom workspace routing, standalone API discovery, and orphaned Desktop leases. The video uses
two generated fixtures. The image is synthetic and the large timing file
makes the pause state reproducible. No provider calls or private production
projects are part of the evidence.

Windows and Linux desktop runs and the hosted Release checks are pending.

## Repeat the capture

Build the desktop runtime from the tested SHA. In a temporary directory, place
the resulting checkout at `source/` and copy [capture.mjs](capture.mjs)
and [fixture.py](fixture.py) to the temporary directory. From there, run:

```sh
OD_EVIDENCE_ROOT="$PWD" OD_EVIDENCE_RUN=1 HOME="$PWD/fixture-home-1" \
  source/apps/desktop/node_modules/electron/dist/Electron.app/Contents/MacOS/Electron \
  "$PWD/capture.mjs"
```

The recording frames and screenshots appear in `capture-1/`.
