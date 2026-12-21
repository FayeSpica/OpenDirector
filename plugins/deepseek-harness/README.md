# OpenDirector for DeepSeek Harness

[中文](README.zh-CN.md)

Use `dsh-opendirector` to find a project in the DSH sidebar and open its OpenDirector canvas. In chat, ask DSH to inspect a project, organize assets, or edit the timeline.

## Install the plugin

1. In DeepSeek Harness Desktop, open **Plugins** and select **Add plugin**.
2. Enter `dsh-opendirector` and select **Install**.
3. Open **OpenDirector** in the sidebar.

<img src="https://raw.githubusercontent.com/ThinkFlowLab/OpenDirector/3a198ba61cbc3754e6afb5e4da87ca9735269760/docs/guides/assets/dsh-plugin-install.jpg" alt="The Add plugin dialog in DeepSeek Harness Desktop with dsh-opendirector entered" width="900" />

## Connect to OpenDirector

If the panel already lists your projects, start searching. To switch workspaces, open the service menu above the project list.

| Workspace | How to connect |
| --- | --- |
| Projects in the desktop app | Select **OpenDirector Desktop**. If the app is closed, select **Start and connect**. On Apple Silicon Macs and Windows x64, you can also select **Download and install**. |
| Local service on macOS or Windows | Install `uv`, `ffmpeg`, and `ffprobe`. Select **Local service**, then **Install and start** to get the latest compatible stable release from PyPI. |
| Projects on another device | Select **Remote**. Enter an authorized HTTPS service address or a local tunnel address such as `http://127.0.0.1:18000`. Select **Connect**. |

DSH reuses a running OpenDirector service in the same workspace before installing or starting one. Desktop and the local service share `~/.opendirector` by default. Only the Python runtime is isolated. To use another workspace, set `OPENDIRECTOR_ROOT` before starting DSH. For projects in the previous DSH workspace, point it at `$DSH_HOME/opendirector-connector/workspace` (default `~/.dsh/opendirector-connector/workspace`). DSH does not move projects.

Installation and upgrades use the official PyPI index for version selection. Wheel downloads follow the workspace’s `download-sources.toml` PyPI policy and fall back to PyPI if a mirror fails.

After the switch succeeds, the project list refreshes. Start a new DSH chat for the new workspace. Jobs on the previous service keep running.

## Find a project and open its canvas

**Recent projects** lists up to eight projects by modification time. To find an older project, enter part of its name or ID in **Search projects**. Search includes collapsed rows. Select a result to open its canvas. Press **Esc** to clear the search field.

You can also search in chat. A search leaves projects closed and unchanged.

> Find projects with "Moon" in the name. List their names and project IDs, most recently modified first.

If two projects share a name, check the IDs before you choose a project.

> Inspect the first project in that list. Show me the shots on the timeline and the duration of each shot. Leave the timeline unchanged.

DSH uses `opendirector_connection` to discover the current service and its commands. It then runs the OpenDirector CLI in the shell. For a remote service, install a compatible OpenDirector CLI on the device that runs DSH.

## Manage the local service

For an externally started API service, use **Disconnect DSH** and manage the process where you started it. The DSH-managed local service keeps running when you quit DSH or select **Disconnect DSH**. You can reuse it when you reopen DSH. To stop the service, wait for jobs to finish, then turn off the local service switch and confirm. Your projects and settings stay on disk.

The service menu shows available updates. Wait for jobs to finish before an update that restarts the service. For the local service, select **Upgrade now**. For Desktop, follow the prompts to quit and restart. On Windows, press **Ctrl+Q** to quit Desktop. Closing the window only hides it.
