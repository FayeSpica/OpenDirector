# Desktop installer gate validation

Candidate `80da55b938b8696e750d341a80b76efbbfa0c75b` against upstream main `181a5efb8bf8b03c8dd37b56b6ad5efdd88912e3`.

## Installed macOS package

- Environment: Apple Silicon macOS, Node 24.22.1, Electron 45.3.3, bundled CPython 3.12.16.
- Reproduction: prepare the runtime, build and ad-hoc sign the app, then run the candidate's **Build and smoke-test DMG** step locally. The step mounted the DMG read-only, copied the app from the mounted image, verified the installed app signature before and after smoke, and dismounted the image. The step exited 0.
- Inputs: the repository's WAV, MP4 and PNG fixtures and a fresh temporary workspace. Welcome selected the packaged OpenCode and Canvas, then imported the WAV with a fixture model configuration. The synthetic trace supplied a running flag and read appended JSONL through the packaged Host. No provider request was needed.
- The three launches checked media fingerprints and saved project identities, both locales, sidebar persistence, native trace windows and Host lifetime. The final output after all three launches was:

  ```text
  Packaged first run, canvas, media drag-and-drop, authenticated API, isolation, both locales, hidden-window Host, reopen and sidebar preferences: passed
  OpenDirector-v0.1.7-mac-arm64-adhoc.dmg: OK
  ```

- DMG receipt: `300098048` bytes. SHA-256 `5e34316486d6ad300a01622279c655f0eca5ea6d9b259293ca7538e83cde4ea2`.

## Regression and component checks

- The [v0.1.7 Desktop release run](https://github.com/ThinkFlowLab/OpenDirector/actions/runs/47198531313) failed in the installed smoke on macOS and Windows. A packaged app built from `461f31e44249fcccc12f152adc1e2b79b3348b50` locally reproduced `Welcome did not reach the task chooser` on launch one.
- Running `test_ci_and_release_share_read_only_installer_checks` against the exact target base failed with `KeyError: 'desktop'`. It passed on this candidate.
- On the candidate, full PR-diff pre-commit passed, including actionlint. `pytest tests/test_ci_scope.py tests/test_ci_summary.py tests/test_desktop_host.py tests/test_assistant_conversation_trace.py -q` passed 204 tests. The prepared runtime desktop tests passed 8, trace cursor tests passed 2, and the i18n and browser manifest checks passed.
- The release attachment shell step ran against a GitHub CLI double. A missing release creates a draft and uploads both installers and checksums. An existing draft uploads the four files. An already public release exits 1 before upload.

Pending on GitHub Actions: Windows install, smoke and uninstall, the hosted workflow and artifact handoff, and the other Release checks jobs. This receipt records local runs.
