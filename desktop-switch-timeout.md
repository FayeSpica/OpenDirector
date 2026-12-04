# Installed desktop smoke timeout validation

- Base `f3251839da5a52818ade05eec766fee3cc51d3f9`.
- Candidate `56497d501c1bb5f9a357f513c46e6982c8f381ac`.
- [The baseline macOS CI run](https://github.com/ThinkFlowLab/OpenDirector/actions/runs/47289727846/job/144895292605) reported `Rapid project switching did not settle` during the third launch. Its log establishes where the check failed.

## Controlled-clock probe

Run [probe.mjs](probe.mjs) with Node 24 and the two smoke scripts from an OpenDirector checkout that contains the candidate:

```sh
git show f3251839da5a52818ade05eec766fee3cc51d3f9:apps/desktop/scripts/smoke-window.mjs > /tmp/opendirector-smoke-base.mjs
git show 56497d501c1bb5f9a357f513c46e6982c8f381ac:apps/desktop/scripts/smoke-window.mjs > /tmp/opendirector-smoke-candidate.mjs
node probe.mjs /tmp/opendirector-smoke-base.mjs old
node probe.mjs /tmp/opendirector-smoke-candidate.mjs new
```

The probe executes the project-switch block from each script with a synthetic browser clock and readiness state. The 7-second switch fails at 5 seconds on the base. On the candidate all eight batches complete after that delayed switch. A permanently pending switch fails at 10 seconds, the delayed sequence fails at the 40-second budget, and substituting a new canvas still fails. This models a slow switch. The original CI cause remains open.

## Installed macOS smoke

Built on macOS arm64 with Node 24.22.1, Electron 45.3.3 and CPython 3.12.16. Ran the **Build and smoke-test DMG** workflow step, including mounting the read-only DMG, copying the app, and verifying the installed signature before and after the smoke. Extracting `scripts/smoke-window.mjs` from the installed app's ASAR yielded byte-for-byte equality with the candidate.

The smoke used repository media fixtures and isolated application data. It completed all three launches with exit code 0:

```text
Packaged first run, canvas, media drag-and-drop, authenticated API, isolation, both locales, hidden-window Host, reopen and sidebar preferences: passed
OpenDirector-v0.1.7-mac-arm64-adhoc.dmg: OK
```

The log also recorded one `net::ERR_CONNECTION_REFUSED` while the complete run still returned success. The verified DMG SHA-256 was `84bd51154ddc06d7dd34c8d96f6648d6f16cc8fd0fb59f109eb72c8bc6189a21`.

The candidate also passed full PR-diff pre-commit, Node syntax validation, and 8/8 desktop tests against the prepared Host. Hosted macOS and Windows installer checks remain pending.
