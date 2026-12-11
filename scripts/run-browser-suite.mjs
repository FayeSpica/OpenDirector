#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { appendFileSync, closeSync, mkdirSync, openSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { performance } from "node:perf_hooks";
import { parseArgs } from "node:util";

const workflows = [
  { name: "large video import", script: "tests/browser/large_video_import.mjs" },
  { name: "timeline node output", script: "tests/browser/timeline_node_output.mjs" },
  {
    name: "example canvas picker",
    script: "tests/browser/example_canvas_picker.mjs",
  },
  { name: "locale", script: "tests/browser/locale.mjs" },
  { name: "creation closure", script: "scripts/verify_creation_browser.mjs" },
  { name: "assistant activity", script: "tests/browser/assistant_activity.mjs" },
  { name: "assistant wait outcome", script: "tests/browser/assistant_wait_outcome.mjs" },
  {
    name: "generation reference",
    script: "tests/browser/canvas_generation_reference.mjs",
  },
  {
    name: "tts reading references",
    script: "tests/browser/tts_reading_references.mjs",
  },
  { name: "minimax h3", script: "tests/browser/minimax_h3.mjs" },
  { name: "provider settings", script: "tests/browser/provider_settings.mjs" },
  { name: "new model discovery", script: "tests/browser/new_model_discovery.mjs" },
  { name: "model select all", script: "tests/browser/model_select_all.mjs" },
  { name: "Zhipu model settings feedback", script: "tests/browser/zhipu_provider.mjs" },
  { name: "capability discovery", script: "tests/browser/capability_discovery.mjs" },
  { name: "canvas composer placement", script: "tests/browser/canvas_composer_placement.mjs" },
  { name: "created node focus", script: "tests/browser/created_node_focus.mjs" },
  {
    name: "assistant reference dedupe",
    script: "tests/browser/assistant_reference_dedupe.mjs",
  },
  { name: "cross canvas paste", script: "tests/browser/cross_canvas_paste.mjs" },
  { name: "system clipboard", script: "tests/browser/canvas_system_clipboard.mjs" },
  { name: "reference reconnect", script: "tests/browser/reference_reconnect.mjs" },
  {
    name: "context menu dismissal",
    script: "tests/browser/context_menu_dismissal.mjs",
  },
  {
    name: "project list overflow",
    script: "tests/browser/project_list_overflow.mjs",
  },
  { name: "session lease", script: "tests/browser/session_lease.mjs" },
  { name: "mp4 export", script: "tests/browser/mp4_export.mjs" },
  { name: "editor save", script: "tests/browser/editor_save.mjs" },

  { name: "canvas crop", script: "tests/browser/canvas_crop.mjs" },
  { name: "canvas text Markdown", script: "tests/browser/canvas_text_markdown.mjs" },
  {
    name: "canvas layers",
    script: "tests/browser/canvas_layers.mjs",
    args: ["--generated"],
  },
  {
    name: "canvas switch",
    script: "tests/browser/canvas_switch.mjs",
  },
  {
    name: "canvas progressive load",
    script: "tests/browser/canvas_progressive_load.mjs",
  },
  {
    name: "canvas toolbar top bar",
    script: "tests/browser/canvas_toolbar_topbar.mjs",
  },
  {
    name: "structured editors",
    script: "tests/browser/structured_editors.mjs",
    args: ["--publish"],
  },
  {
    name: "local output delivery",
    script: "tests/browser/local_output_delivery.mjs",
  },
  {
    name: "timeline workflow",
    script: "tests/browser/timeline_workflow.mjs",
    args: ["--full-creation"],
    env: { PYTHON: "python" },
  },
  { name: "first-run setup", script: "tests/browser/first_run.mjs" },
  { name: "selection toolbar hover", script: "tests/browser/selection_toolbar_hover.mjs" },
  { name: "model editor hosts", script: "tests/browser/model_editor_hosts.mjs" },
  { name: "motion studio", script: "tests/browser/motion_studio.mjs" },
];

const { values } = parseArgs({
  options: {
    lane: { type: "string" },
    shard: { type: "string", default: "1/1" },
    list: { type: "boolean" },
    logs: { type: "string" },
    report: { type: "string" },
  },
});
const nightlyLanes = ["extended", "extendedFixture", "extendedHttpFixture", "production"];
if (values.lane && !nightlyLanes.includes(values.lane)) {
  console.error(`Unknown browser lane: ${values.lane}`);
  process.exit(2);
}
const entries = values.lane
  ? JSON.parse(readFileSync(new URL("../tests/browser/manifest.json", import.meta.url), "utf8"))
      .scripts.filter(({ lanes }) => lanes?.includes(values.lane))
      .map(({ file, args }) => ({ name: file, script: `tests/browser/${file}`, args }))
  : workflows;
const shard = /^([1-9]\d*)\/([1-9]\d*)$/.exec(values.shard);
const index = Number(shard?.[1]);
const count = Number(shard?.[2]);
if (!shard || index > count || count > entries.length) {
  console.error(`Expected --shard INDEX/COUNT with 1 <= INDEX <= COUNT <= ${entries.length}`);
  process.exit(2);
}
const selected = entries.filter((_, position) => position % count === index - 1);
if (values.list) {
  console.log(JSON.stringify(selected));
  process.exit(0);
}

console.log(`Browser shard ${index}/${count} (${selected.length} workflows)`);
if (values.logs) mkdirSync(values.logs, { recursive: true });
const failures = [];
const started = performance.now();
for (const workflow of selected) {
  console.log(`\n=== ${workflow.name}: ${workflow.script} ===`);
  const begin = performance.now();
  const log = values.logs && join(values.logs, `${basename(workflow.script, ".mjs")}.log`);
  const fd = log ? openSync(log, "w") : undefined;
  let result;
  try {
    result = spawnSync(process.execPath, [workflow.script, ...(workflow.args ?? [])], {
      stdio: fd === undefined ? "inherit" : ["inherit", fd, fd],
      env: { ...process.env, ...(workflow.env ?? {}) },
    });
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
  const seconds = ((performance.now() - begin) / 1000).toFixed(1);
  if (values.report) {
    const entry = [basename(workflow.script), ...(workflow.args ?? [])].join(" ");
    appendFileSync(values.report, `${result.status === 0 ? "pass" : "fail"} ${entry}\n`);
  }
  if (result.status === 0) {
    console.log(`PASS ${workflow.name} (${seconds}s)`);
  } else {
    const exit = result.error?.message ?? result.signal ?? `exit ${result.status}`;
    failures.push(`${workflow.name} (${exit})`);
    console.error(`FAIL ${workflow.name} (${exit}, ${seconds}s)`);
    if (log) console.error(readFileSync(log, "utf8").trimEnd().split("\n").slice(-40).join("\n"));
  }
}

const total = ((performance.now() - started) / 1000).toFixed(1);
console.log(
  `\n${selected.length - failures.length}/${selected.length} browser workflows passed in ${total}s`,
);
if (failures.length > 0) {
  console.error(`failed: ${failures.join(", ")}`);
  process.exit(1);
}
