/** Measure a browser Agent turn against an isolated OpenDirector API. */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { launchBrowser } from "./engine.mjs";

const imagePrompt = "A red ceramic mug on a pale blue table in soft window light.";
const size = "2048x2048";
const prompt = `Generate one image on the canvas. Set the generation size to ${size} and output format to PNG. Use this exact image prompt: "${imagePrompt}" Keep the image visible on the canvas.`;
const web = loopback(process.env.CREATION_WEB_URL ?? "http://127.0.0.1:5179");
const api = loopback(process.env.CREATION_API_URL ?? "http://127.0.0.1:8019");
const runs = count("AGENT_IMAGE_RUNS", 5, 1);
const warmups = count("AGENT_IMAGE_WARMUPS", 1, 0);
const timeout = count("AGENT_IMAGE_TIMEOUT_MS", 120_000, 1);
const variant = process.env.AGENT_IMAGE_VARIANT ?? "baseline";
const baseHeaders = { "X-OpenDirector-Request": "1" };

function loopback(value) {
  const url = new URL(value);
  assert.equal(url.protocol, "http:");
  assert.equal(url.hostname, "127.0.0.1", "Use an isolated loopback service");
  return url.origin;
}

function count(name, fallback, minimum) {
  const value = Number(process.env[name] ?? fallback);
  assert.ok(Number.isSafeInteger(value) && value >= minimum, `Invalid ${name}`);
  return value;
}

async function request(path, { method = "GET", body, session, base = api } = {}) {
  const response = await fetch(base + path, {
    method,
    redirect: "error",
    headers: {
      ...baseHeaders,
      ...(session ? { "X-OpenDirector-Session": session } : {}),
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  if (!response.ok) throw new Error(`${method} ${path}: ${response.status} ${await response.text()}`);
  return response;
}

async function json(path, options) {
  return (await request(path, options)).json();
}

const healthPath = "/api/creation-test-health";
const [apiHealth, webHealth] = await Promise.all([json(healthPath), json(healthPath, { base: web })]);
assert.equal(apiHealth.isolated, true);
assert.equal(webHealth.isolated, true);
assert.ok(apiHealth.root);
assert.equal(apiHealth.root, webHealth.root, "The web and API must share a fixture root");
assert.equal(apiHealth.assistantFixture, false, "Use the actual Agent runtime");

const models = await json("/api/model-configs");
function selectedModel(kind, name) {
  const options = models.filter((model) => model.kind === kind && (!name || model.modelId === name));
  assert.equal(options.length, 1, `Select one ${kind} model explicitly`);
  return options[0];
}
const agent = selectedModel("agent", process.env.AGENT_IMAGE_AGENT_MODEL);
const image = selectedModel("image", process.env.AGENT_IMAGE_MODEL);

async function createProject(project, projectId) {
  await json(project + "/commands", {
    method: "POST",
    body: {
      type: "project.create", projectId, commandId: crypto.randomUUID(),
      payload: { name: `Agent image latency ${projectId}` },
    },
  });
  const session = crypto.randomUUID();
  await request(project + "/open", { method: "POST", session });
  try {
    const { conversationId } = await json(project + "/assistant");
    await request(project + "/assistant/draft", {
      method: "PUT", session,
      body: { conversationId, runtime: "default", modelSelections: { agent: agent.id, image: image.id } },
    });
  } finally {
    await request(`/api/creation/sessions/${session}`, { method: "DELETE" });
  }
}

// Both endpoints are sampled on animation frames on the same page clock.
// The preview must be decoded and must intersect the visible canvas, not just be in the DOM.
function measureOnClick(button, timeout) {
  function visible(element, pane) {
    const box = element.getBoundingClientRect();
    const clip = pane.getBoundingClientRect();
    const style = getComputedStyle(element);
    return box.width > 0 && box.height > 0 && box.left < clip.right && box.right > clip.left
      && box.top < clip.bottom && box.bottom > clip.top && style.visibility === "visible";
  }

  button.addEventListener("click", () => {
    const started = performance.now();
    const decoded = new WeakMap();
    const pending = new WeakMap();
    const sample = { clickEpochMs: performance.timeOrigin + started, firstCanvasMs: null, imageCompleteMs: null };
    window.agentImageLatency = sample;
    let resolveSample;
    window.agentImageLatencyDone = new Promise((resolve) => { resolveSample = resolve; });
    let frameId = requestAnimationFrame(frame);
    const deadline = setTimeout(() => {
      cancelAnimationFrame(frameId);
      resolveSample(null);
    }, timeout);

    function frame() {
      const pane = document.querySelector(".react-flow");
      const node = pane && [...pane.querySelectorAll(".react-flow__node-image")].find((element) => visible(element, pane));
      if (node) {
        const elapsed = performance.now() - started;
        if (sample.firstCanvasMs === null) {
          sample.firstCanvasMs = elapsed;
          sample.firstItemId = node.dataset.id;
        }
        const preview = node.querySelector("img.cw-image-preview");
        if (preview?.naturalWidth > 0 && visible(preview, pane)) {
          const source = preview.currentSrc;
          if (decoded.get(preview) === source) {
            sample.imageCompleteMs = elapsed;
            sample.resultItemId = node.dataset.id;
            sample.width = preview.naturalWidth;
            sample.height = preview.naturalHeight;
            clearTimeout(deadline);
            resolveSample(sample);
            return;
          }
          if (pending.get(preview) !== source) {
            pending.set(preview, source);
            preview.decode().then(() => decoded.set(preview, source)).catch(() => {});
          }
        }
      }
      frameId = requestAnimationFrame(frame);
    }
  }, { capture: true, once: true });
}

async function verify(project, timing, previewDigest) {
  const deadline = performance.now() + timeout;
  let conversation;
  do {
    conversation = await json(project + "/assistant");
    if (!conversation.activeTurnId && conversation.messages.length === 2) break;
    await new Promise((resolve) => setTimeout(resolve, 100));
  } while (performance.now() < deadline);

  assert.equal(conversation.activeTurnId, undefined, "Agent must finish the turn");
  assert.equal(conversation.messages.length, 2);
  const [user, reply] = conversation.messages;
  assert.equal(user.text, prompt);
  assert.equal(user.runtime, "default");
  assert.equal(user.model, agent.modelId);
  assert.equal(user.modelSelections.image, image.id);
  assert.equal(reply.status, "complete", `Agent turn ended in ${reply.status}`);

  const [snapshot, lineage] = await Promise.all([
    json(project),
    json(`${project}/assistant/turns/${user.id}/jobs`),
  ]);
  assert.equal(snapshot.jobs.length, 1, "The project must contain exactly one job");
  assert.equal(lineage.length, 1, "The turn must submit exactly one job");
  const [job] = snapshot.jobs;
  assert.equal(job.id, lineage[0].jobId);
  assert.equal(job.status, "succeeded");
  assert.equal(lineage[0].status, "succeeded");
  assert.equal(job.adopted, true);
  assert.equal(lineage[0].adopted, true);
  assert.equal(job.technicalCheck?.status, "passed");
  assert.ok(job.createdAt);
  assert.equal(job.inputSnapshot.spec.kind, "image");
  assert.equal(job.inputSnapshot.spec.modelConfigId, image.id);
  assert.equal(job.inputSnapshot.spec.prompt, imagePrompt, "Job must use the fixed image prompt");
  assert.deepEqual(job.inputSnapshot.references, []);
  assert.equal(job.execution.size, size);
  assert.equal(job.execution.outputFormat, "png");
  assert.equal(`${timing.width}x${timing.height}`, size);
  const asset = snapshot.assets.find((entry) => entry.id === job.asset.assetId);
  assert.equal(asset?.kind, "image");
  const nodes = snapshot.canvasItems.filter((item) => item.visible);
  assert.equal(nodes.length, 1, "Exactly one editable canvas item must remain");
  assert.equal(nodes[0].kind, "image");
  assert.equal(nodes[0].id, timing.firstItemId);
  assert.equal(nodes[0].id, timing.resultItemId);
  const spec = snapshot.generationSpecs.find((entry) => entry.id === nodes[0].binding.objectRef.id);
  const result = snapshot.results.find((entry) => entry.id === spec?.currentResultId);
  const displayed = nodes[0].binding.materialOverride ?? result?.asset ?? nodes[0].binding.objectRef;
  assert.equal(displayed.assetId, asset.id, "Saved canvas must display the job output");
  const response = await request(`${project}/assets/${asset.id}/content`);
  assert.match(response.headers.get("content-type"), /^image\//);
  const bytes = Buffer.from(await response.arrayBuffer());
  assert.ok(bytes.length > 0);
  assert.equal(asset.fingerprint, `sha256:${createHash("sha256").update(bytes).digest("hex")}`);
  assert.equal(previewDigest, asset.fingerprint, "The rendered preview must contain the job output bytes");
  return {
    turnId: user.id, jobId: job.id, assetId: asset.id, jobCreatedAt: job.createdAt,
    execution: job.execution, adapterParameters: job.adapterParameters,
  };
}

async function run(browser, sample, warmup) {
  const projectId = crypto.randomUUID();
  const project = `/api/creation/projects/${projectId}`;
  const errors = [];
  const page = await browser.newPage({ locale: "en-US", viewport: { width: 1500, height: 1000 } });
  try {
    await createProject(project, projectId);
    page.setDefaultTimeout(timeout);
    page.on("pageerror", (error) => errors.push(error.message));
    await page.addInitScript(() => {
      localStorage.setItem("opendirector.modelSetup.v1", "dismissed");
      localStorage.setItem("opendirector.locale.v1", "en-US");
    });
    await page.goto(`${web}/ai-tool/ai-canvas/${projectId}?creation=unified`);
    await page.getByText("Saved on this device", { exact: true }).waitFor({ state: "attached" });
    assert.equal(await page.locator(".react-flow__node").count(), 0);
    const panel = page.getByRole("complementary", { name: "AI chat", exact: true });
    if (!(await panel.isVisible())) {
      await page.getByRole("button", { name: "Chat with AI", exact: true }).click();
    }
    await panel.getByRole("textbox", { name: "Message content", exact: true }).fill(prompt);
    const send = panel.getByRole("button", { name: "Send message", exact: true });
    await send.evaluate(measureOnClick, timeout);
    await send.click();
    const timing = await page.evaluate(() => window.agentImageLatencyDone);
    assert.ok(timing, "Image did not become visible before the sample deadline");
    assert.ok(timing.firstCanvasMs > 0 && timing.imageCompleteMs >= timing.firstCanvasMs);
    const previewDigest = await page.locator(`.react-flow__node[data-id="${timing.resultItemId}"] img.cw-image-preview`).evaluate(async (preview) => {
      const bytes = await (await fetch(preview.currentSrc)).arrayBuffer();
      const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
      return `sha256:${[...digest].map((byte) => byte.toString(16).padStart(2, "0")).join("")}`;
    });
    const ids = await verify(project, timing, previewDigest);
    assert.deepEqual(errors, []);
    return { sample, warmup, projectId, ...ids, ...timing };
  } catch (error) {
    const timing = await page.evaluate(() => window.agentImageLatency).catch(() => null);
    const conversation = await json(project + "/assistant").catch(() => null);
    const snapshot = await json(project).catch(() => null);
    return { sample, warmup, projectId, timing, error: String(error), pageErrors: errors,
      turnId: conversation?.messages.find((message) => message.role === "user")?.id,
      turnStatus: conversation?.messages.at(-1)?.status,
      jobs: snapshot?.jobs.map(({ id, status, phase }) => ({ id, status, phase })),
    };
  } finally {
    await page.close();
  }
}

const browser = await launchBrowser();
console.log(JSON.stringify({ type: "configuration", variant, prompt, runtime: "default", mode: apiHealth.mode ?? "fixture",
  imageModel: image.modelId, agentModel: agent.modelId, runs, warmups, timeout,
  browser: browser.browserType().name(), browserVersion: browser.version(), platform: process.platform, arch: process.arch,
}));
const measured = [];
let failures = 0;
try {
  for (let sample = 1; sample <= warmups + runs; sample++) {
    const result = await run(browser, sample, sample <= warmups);
    console.log(JSON.stringify({ type: "sample", variant, ...result }));
    if (result.error) failures++;
    else if (!result.warmup) measured.push(result);
  }
} finally {
  await browser.close();
}

function percentile(metric, fraction) {
  const sorted = measured.map((result) => result[metric]).sort((a, b) => a - b);
  return sorted[Math.ceil(sorted.length * fraction) - 1] ?? null;
}

console.log(JSON.stringify({
  type: "summary", variant, validRuns: measured.length, failures,
  firstCanvasMs: { p50: percentile("firstCanvasMs", .5), p90: percentile("firstCanvasMs", .9) },
  imageCompleteMs: { p50: percentile("imageCompleteMs", .5), p90: percentile("imageCompleteMs", .9) },
}));
if (failures) process.exitCode = 1;
