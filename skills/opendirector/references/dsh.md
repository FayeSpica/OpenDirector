# OpenDirector in DeepSeek Harness

Use only the official npm package `dsh-opendirector`. It connects DSH to an
existing OpenDirector service. Never install a separate app, CLI, server,
connector or skill directory as part of DSH setup, even if a step fails.

## Use the selected DSH profile

For download only, run `npm pack dsh-opendirector@latest --registry=https://registry.npmjs.org/`
in the requested directory and stop before adding it.

Check the profile's plugins first. Reuse an enabled installation unless updating.
For a connection problem, go straight to verification. For an update, check
the installed and published versions and keep the same profile and settings.

- **DSH Desktop.** Open Plugins (插件) → Add plugin (添加插件), enter `dsh-opendirector`,
  choose Official npm registry (npm 官方源) and select Install (安装). For an existing plugin
  use its update control if available.
- **DSH CLI.** Check that pnpm is on PATH and compare DSH and Node.js versions
  with `npm view dsh-opendirector@latest engines --registry=https://registry.npmjs.org/`.
  Replace PROFILE with the selected profile name. Never reset an existing profile.
  For a new Web profile only,
  initialize it with `dsh --profile "PROFILE" --from-default-profile web --dump-config`
  and discard the output. To install or update, run

  ```sh
  dsh plugin --profile "PROFILE" add dsh-opendirector@latest --registry=https://registry.npmjs.org/
  ```

## Verify the plugin and connection separately

1. Confirm that the selected profile lists `dsh-opendirector`. Reload the
   profile if needed and check that `opendirector_projects` is available.
   If installation or loading fails, report the profile, version and error
   and stop.
2. To verify service access, call `opendirector_projects` with
   `{"action":"list"}`. An empty list is a successful connection. Do not
   create a test project. If the service is unreachable, check the profile's
   `baseUrl` and the intended running instance. Ask for the service address
   if missing. Preserve the installation and stop if the target is unavailable.

Report which checks passed and what remains unverified. Keep configuration
dumps, credentials and project details out of the report.
