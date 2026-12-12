import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { launchBrowser } from "../engine.mjs";

const base = process.env.CREATION_WEB_URL ?? "http://127.0.0.1:5179";
const headers = { "X-OpenDirector-Request": "1" };
const browser = await launchBrowser();
const page = await browser.newPage({
  locale: "en-US",
  viewport: { width: 1360, height: 900 },
});
page.setDefaultTimeout(6000);
const button = (name) => page.getByRole("button", { name, exact: true });
try {
  const health = await page.request.get(base + "/api/creation-test-health", {
    headers,
  });
  assert.equal((await health.json()).isolated, true);
  const projectId = crypto.randomUUID();
  const project = base + "/api/creation/projects/" + projectId;
  const create = await page.request.post(project + "/commands", {
    headers,
    data: {
      projectId,
      commandId: crypto.randomUUID(),
      type: "project.create",
      payload: { name: "Video model guide " + projectId },
    },
  });
  assert.ok(create.ok(), await create.text());
  await page.addInitScript(() =>
    localStorage.setItem("opendirector.modelSetup.v1", "dismissed"),
  );
  const connected = new Set();
  const capabilities = {
    "video.edit": "视频局部重绘",
    "video.matting": "视频抠像",
    "video.motion_capture": "深度动作捕捉",
    "video.camera": "相机与场景估计",
    "video.body_capture": "三维人体重建",
  };
  await page.route("**/api/tools", async (route) => {
    const response = await route.fetch();
    const catalog = await response.json();
    for (const tool of catalog.tools) {
      if (
        ![
          "video-edit",
          "video-partial-reshoot",
          "video-subtitle-erasure",
          "video-matting",
          "video-depth-capture",
          "video-structure-reference",
          "video-blockout",
        ].includes(tool.id)
      )
        continue;
      const missing = [];
      for (const key of Object.keys(tool.models)) {
        tool.models[key] = connected.has(key) ? [{ id: key, label: key }] : [];
        if (!connected.has(key)) missing.push(capabilities[key]);
      }
      tool.available = missing.length === 0;
      tool.reason = tool.available
        ? undefined
        : `需要接入具备「${missing.join("、")}」能力的模型。`;
    }
    await route.fulfill({ response, json: catalog });
  });
  const attempts = [];
  await page.route("**/api/model-configs/connect-tool", async (route) => {
    const data = route.request().postDataJSON();
    attempts.push(data.capability);
    if (data.modelId === "missing") {
      await route.fulfill({
        status: 400,
        json: { detail: "Model not listed" },
      });
    } else {
      connected.add(data.capability);
      await route.fulfill({ json: { id: data.capability } });
    }
  });
  await page.goto(base + "/ai-tool/ai-canvas/" + projectId);
  await page.getByText("Saved on this device", { exact: true }).waitFor();
  const buffer = execFileSync("ffmpeg", [
    "-v",
    "error",
    "-f",
    "lavfi",
    "-i",
    "color=c=blue:s=160x96:r=10:d=1",
    "-c:v",
    "libx264",
    "-movflags",
    "frag_keyframe+empty_moov",
    "-f",
    "mp4",
    "pipe:1",
  ]);
  await page
    .getByLabel("Choose local asset files", { exact: true })
    .setInputFiles({
      name: "source.mp4",
      mimeType: "video/mp4",
      buffer,
    });
  const selectVideo = () =>
    page.locator(".react-flow__node").click({ position: { x: 40, y: 60 } });
  const guide = button("Connect video model");
  const group = (name) => page.getByRole("group", { name, exact: true });
  const url = "http://127.0.0.1:19097/v1";
  const check = button("Check and connect");
  const modelId = (parent) => parent.getByLabel("Model ID", { exact: true });
  async function newService(parent) {
    const service = parent.getByRole("combobox", {
      name: "Service",
      exact: true,
    });
    if (await service.count()) await service.selectOption("");
    await parent.getByLabel("Service URL", { exact: true }).fill(url);
  }
  const closeEditor = () =>
    page
      .locator(".cw-video-action-editor")
      .getByRole("button", { name: /^Close / })
      .click();
  async function startSetup() {
    await guide.waitFor();
    assert.ok(await button("Generate").isDisabled());
    await page
      .getByRole("status")
      .filter({ hasText: "Setup needed" })
      .waitFor();
    await guide.click();
    await check.waitFor();
    assert.equal(await button("Add service").count(), 0);
  }
  async function ready() {
    await page
      .getByRole("status")
      .filter({ hasText: "Ready to submit" })
      .waitFor();
    assert.ok(await button("Generate").isEnabled());
    assert.equal(await guide.count(), 0);
  }

  await selectVideo();
  for (const title of ["Video edit", "Partial reshoot", "Erase subtitles"]) {
    if (title === "Erase subtitles") {
      await button("Tools").click();
      await page.getByRole("menuitem", { name: title }).click();
    } else await button(title).click();
    await startSetup();
    assert.equal(await modelId(page).inputValue(), "MiniMaxAI/MiniMax-H3");
    await button("Back").click();
    await closeEditor();
    await selectVideo();
  }
  await button("Depth motion capture").click();
  await startSetup();
  assert.equal(
    await modelId(page).inputValue(),
    "depth-anything/Video-Depth-Anything-Small",
  );
  await button("Advanced settings").click();
  await button("Add service").waitFor();
  assert.equal(await button("Video").getAttribute("aria-pressed"), "true");
  await button("Close settings").click();
  await button("Back").click();
  await closeEditor();

  await selectVideo();
  await button("Tools").click();
  await page.getByRole("menuitem", { name: "Video matting" }).click();
  const subject = page.getByRole("textbox", { name: "Subjects to matte" });
  await subject.fill("runner");
  await startSetup();
  assert.equal(await modelId(page).inputValue(), "facebook/sam3");
  await newService(page);
  const key = page.getByLabel("API key (optional)", { exact: true });
  await page.route("**/api/model-configs/discover", (route) =>
    route.fulfill({ json: { models: ["facebook/sam3", "sam-alias"] } }),
  );
  await key.fill("draft-key");
  await button("Fetch models").click();
  const choices = page.getByRole("combobox", {
    name: "Service models",
    exact: true,
  });
  await choices.selectOption("sam-alias");
  assert.equal(await modelId(page).inputValue(), "sam-alias");
  await page.getByLabel("Service URL", { exact: true }).fill(url + "/other");
  assert.equal(await key.inputValue(), "");
  assert.equal(await choices.count(), 0);
  await check.click();
  await ready();
  assert.equal(await subject.inputValue(), "runner");
  await closeEditor();
  await selectVideo();
  await button("Structure reference").click();
  await startSetup();
  assert.equal(await group("SAM 3").count(), 0);
  await group("Video Depth Anything Small").waitFor();
  await button("Back").click();
  await closeEditor();

  await selectVideo();
  await button("Video blockout").click();
  await startSetup();
  assert.equal(await group("SAM 3").count(), 0);
  const camera = group("Depth Anything 3");
  const body = group("SAM 3D Body");
  assert.equal(
    await modelId(camera).inputValue(),
    "depth-anything/DA3-LARGE-1.1",
  );
  const bodyId = await modelId(body).inputValue();
  await modelId(body).fill("missing");
  await page.getByLabel("Use one service for all models").check();
  await newService(camera);
  await key.fill("shared-key");
  await check.click();
  await page.getByRole("alert").first().waitFor();
  await camera.waitFor({ state: "hidden" });
  assert.equal(await modelId(body).inputValue(), "missing");
  assert.equal(
    await body.getByLabel("Service URL", { exact: true }).inputValue(),
    url,
  );
  assert.equal(await key.inputValue(), "shared-key");
  await body.getByLabel("Service URL", { exact: true }).fill(url + "/retry");
  assert.equal(await key.inputValue(), "");
  assert.equal(await choices.count(), 0);
  await modelId(body).fill(bodyId);
  await check.click();
  await ready();
  assert.deepEqual(attempts, [
    "video.matting",
    "video.camera",
    "video.body_capture",
    "video.body_capture",
  ]);
  const tasks = await page.request.get(project + "/tool-tasks", { headers });
  assert.deepEqual((await tasks.json()).tasks, []);
} catch (error) {
  console.error((await page.locator("body").innerText()).slice(-650));
  throw error;
} finally {
  await browser.close();
}
