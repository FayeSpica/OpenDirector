# Connect or set up OpenDirector

## Find an instance

1. Keep the user's explicit target or active OpenDirector connection.
   For a remote service, use its supplied address and access settings.
   A failed remote connection does not authorize switching to a local project.
2. Check for a running desktop app, a local service, an installed app and
   an existing virtual environment. Check `opendirector --help` in the
   intended environment. A missing command on PATH can mean the CLI lives
   under `.venv/bin` or `.venv\Scripts`. A desktop install may have no shell CLI.
3. Use the actual startup URL or configured `OPENDIRECTOR_API_URL`.
   For standalone access, verify `/api/health` with the
   header `X-OpenDirector-Request: 1` and check for HTTP 200 with `{"status":"ok"}`, then run
   `opendirector --url URL project list` if project access is needed.
   The server and CLI defaults can differ. Preserve the existing agent
   transport inside OpenDirector.

## Start or repair

Open the installed desktop app or run `opendirector serve` in the installed
Python environment. Keep the terminal open while using the service. On a
port conflict, preserve the existing listener and select a free port with
`--port`. Wait for startup and verify the address before retrying.

Check the executable path, startup logs, address and permissions before
reinstalling. For a broken source checkout, use the
[source installation guide](https://github.com/ThinkFlowLab/OpenDirector/blob/main/docs/guides/installation.md#source-installation).
If a CLI lacks `skill`, check its version and installation before updating.
Preserve projects, credentials and unrelated processes.

## Install or update

Follow [installation and update](install.md) for the requested platform.
When reading this skill by URL, fetch its linked references from the same
revision. Respect download-only requests. Keep an explicitly requested
running instance available after verification. Installation alone does not
authorize configuring models, submitting jobs or opening public ports.
