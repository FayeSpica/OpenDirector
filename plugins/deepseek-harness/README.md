# OpenDirector for DeepSeek Harness

[中文](README.zh-CN.md)

Create media from a DSH conversation, follow generation progress, and open the same project in OpenDirector to keep editing. Generated files, editable generation settings, references, and candidate results stay together in the OpenDirector project.

## Install in DeepSeek Harness Desktop

1. [Start OpenDirector](../../docs/guides/installation.md).
2. In DeepSeek Harness Desktop, open **Plugins** and select **Add plugin**.
3. Enter `dsh-opendirector` and select **Install**.

<img src="https://raw.githubusercontent.com/ThinkFlowLab/OpenDirector/3a198ba61cbc3754e6afb5e4da87ca9735269760/docs/guides/assets/dsh-plugin-install.jpg" alt="The Add plugin dialog in DeepSeek Harness Desktop with dsh-opendirector entered" width="900" />

### Check the connection

Choose a workspace and a chat model in DSH. Send this request before you configure a generation model.

> List the names and IDs of projects in the current OpenDirector workspace. Leave all projects unchanged.

An empty list is a valid response for a new workspace. If you see unexpected projects, check `baseUrl`. When you leave it blank, the plugin reads the Desktop address from `.opendirector/server.json` in the workspace. Desktop starts at `http://127.0.0.1:18000` and tries higher ports if needed. If the plugin cannot find a running Desktop instance, it tries `http://127.0.0.1:8000`.

The npm release `0.1.0` supports project queries, media generation, and candidate selection in chat. It does not include sidebar search, service switching, background service controls, or upgrades.

## Try a complete workflow

In OpenDirector, configure an image model under **Settings → Model connections** first. The [user guide](../../docs/guides/user-guide.md) explains model connections. The example uses that configured service.

In DSH Web, choose **Create media** in the composer and describe what you want:

> Create a project called “Moonlit studio”. Use one of my configured image models to make a cinematic moonlit room. Show me the candidate before adopting it.

1. DSH creates the project, saves a generation node, and submits the job. When the job finishes, preview the candidate on its card in chat.
2. If the canvas is open, save your changes and close it to release the edit session.
3. Select **Adopt** on the candidate card. Review and send the draft in DSH. Wait for confirmation.
4. Follow the project link in the confirmation to edit the prompt, change references, or select another candidate on the canvas.

To revise an image, choose **Edit** on its result card. Describe the change on the card and choose **Send request**. Use a model that accepts reference images. DSH uses `sourceResultId` to pin the exact saved image, then creates a separate generation node in the same project. The result card shows the source and candidate together. Both remain available on the canvas. Card actions preserve your current draft and attachments.

### Continue a video

With a configured MiniMax-H3 vLLM-Omni connection, choose **Animate** on an image result, describe the shot on the card, and send the request. Once the clip is ready, play it in the result card. Choose **Continue** and describe what should happen next. DSH shows the source clip and the continuation together before you decide whether to adopt the new candidate.

The first job uses `videoMode: first_frame` with the saved image's `sourceResultId`. The next uses `videoMode: continuation` with the saved clip's result ID. The configured backend must still hold that clip's continuation cache. If the cache has expired, DSH shows the job's recovery guidance. Regenerate the source on that backend or choose first-frame or reference mode. Both the existing clip and the failed attempt's inputs stay in the project.

## Install in DSH Web

Use DSH `0.2.2-rc.1` or later and Node.js `24.9.0` or later. Put `pnpm` on your `PATH`. If you have a Web profile, skip the first command and replace `studio` with your profile name.

```sh
dsh --profile studio --from-default-profile web --dump-config
dsh plugin --profile studio add dsh-opendirector
dsh --profile studio
```

Open the full address printed in the terminal. Choose a workspace and a chat model.

## Configuration

For a separate API address, a Vite frontend, or Chinese tool text, override the row in the profile’s `cordis.patch.yml` or a `--patch` file:

```yaml
- id: opendirector
  config:
    baseUrl: http://127.0.0.1:8000
    canvasBaseUrl: http://127.0.0.1:5173
    locale: en-US
    requestTimeoutMs: 30000
```

A row override replaces its entire `config`. Loading the plugin validates this configuration without contacting OpenDirector.

| Setting | Default | Purpose |
| --- | --- | --- |
| `baseUrl` | `""` (auto-discover Desktop `server.json`, else `http://127.0.0.1:8000`) | OpenDirector API address; HTTP or HTTPS, without credentials, query, or fragment. |
| `canvasBaseUrl` | same as `baseUrl` | OpenDirector frontend address; project links are appended here. |
| `locale` | `en-US` | `en-US` or `zh-CN` for tool descriptions, summaries, and errors. |
| `requestTimeoutMs` | `30000` | Timeout for one request. Media headers and each pending body read have a timeout capped at five seconds. A timeout does not cancel an accepted generation job. |

## Enable, disable, and remove

Disable the plugin with this profile override:

```yaml
- id: opendirector
  disabled: true
```

Set `disabled: false` to enable it again. Live profiles apply the change when they reload; profiles without hot reload need a restart. To uninstall, replace `studio` with your profile name.

```sh
dsh plugin --profile studio remove dsh-opendirector
```

Accepted OpenDirector jobs keep running when the DSH plugin is disabled or an agent stops waiting. Re-enable it and use `opendirector_job` to read their saved results.

## Native tools in `dsh-opendirector@0.1.0`

| Tool | Example request in DSH | What to expect |
| --- | --- | --- |
| `opendirector_projects` | “List my projects” or “Create a project called Moonlit studio.” | Project list or create receipt. |
| `opendirector_project` | “Show Moonlit studio and its configured image models.” | Project, model catalog, current object revisions, and project link. |
| `opendirector_create_generation` | “Set up an image node for a moonlit room. Wait before generating.” | Editable node and its saved references. |
| `opendirector_submit` | “Run that image generation.” | Accepted job ID with `candidate_only` selection policy. |
| `opendirector_job` | “Check the job and show me the saved candidates.” | Job state, candidates, and selection state. |
| `opendirector_adopt_result` | “Use the candidate I just reviewed as the canvas result.” | Selection receipt, using current spec and canvas revisions. |
| `opendirector_cancel` | “Cancel this generation and check whether it stopped.” | Cancellation request using the current job revision, then confirmation from a job query. |
| `opendirector_operation` | “The write timed out. Check its operation ID before retrying.” | Existing write receipt, if available. |

Read spec and canvas revisions from `opendirector_project` and the job revision from `opendirector_job`. `expectedCanvasVersions` contains `{id, revision}` entries for canvas items bound to the target spec. On a revision conflict, reread the project and review the intervening edit before retrying.

Each modifying call takes an explicit UUID `operationId`. Creating a project also takes an explicit UUID `projectId`. Replaying the exact same input preserves its IDs and versions; changing the input requires a new operation after resolving the previous outcome. Child IDs are derived from the operation with UUIDv5.

## Editing and task ownership

Queries work without an edit lease. A write briefly opens its own OpenDirector session, renews it while needed, and releases only that session. If another window owns the project, the tool reports `storage_busy`; save and close that project window before handing editing over to DSH. Read-only queries remain available.

If a write loses its response, its error includes the original `operationId` and the `opendirector_operation` lookup. Check that receipt and the project before deciding whether to replay. An absent receipt alone does not prove that the original request was never accepted.

If DSH cannot reach OpenDirector, check `baseUrl` and that the server is running. If the job itself fails, read its failure details with `opendirector_job` and correct the configured model, credentials, or input in OpenDirector as indicated. The generation node and previous selection remain available.

Cancellation is an explicit `opendirector_cancel` action. Aborting a tool request or unloading the plugin stops local waiting and never sends `job.cancel`. OpenDirector owns accepted generation jobs, provider cancellation, files, and project history; DSH owns the conversation and planning.

## Results and presentation

Tools return canonical JSON for programmatic use. Submission, progress, candidate selection, and cancellation render short localized summaries with the project name, useful IDs, next step, and project link. A full project/model read is available when the agent needs it.

DSH Web shows saved images and videos on result cards in the current interface language. Editing and continuation can be sent from the card. **Adopt** prepares a draft for you to review before sending. Once it succeeds, the receipt has a direct link to the editable canvas.

## Development checks

```sh
npm ci
npm test
npm pack --dry-run
```

Client tests use an injected HTTP transport. The host test loads the plugin with the real Cordis Loader, DSH tools, and Native executor against an isolated HTTP fixture; it covers nullable results, English/Chinese summaries, disable, and re-enable. These checks do not call a real model provider.

To also exercise the real OpenDirector project API, start the existing image-provider fixture from the repository root in a second terminal (with OpenDirector's Python dependencies installed):

```sh
PYTHONPATH=packages/core/src:apps/api/src python tests/browser/creation_server.py --port 8019
```

Then, from this package directory after `npm install`, run:

```sh
node test/creation.integration.mjs
```

This checks project creation, a saved PNG candidate, result selection and replay, edit-session conflicts, and an accepted job completing while the plugin is disabled. It requires the fixture's health marker before writing. `OPENDIRECTOR_FIXTURE_URL` can select another fixture port; the test uses generated fixture images rather than a model service.

The minimum DSH version is `0.2.2-rc.1`. The release rehearsal checks installation on `0.2.2-rc.1` and `0.2.2-rc.5`. OpenDirector’s own installation requirements are maintained in its installation guide.
