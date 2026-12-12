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
  async function checkGuide(segmentation, depth) {
    await guide.waitFor();
    await page.getByRole("status").filter({ hasText: "Setup needed" }).waitFor();
    assert.ok(await button("Generate").isDisabled());
    const text = await page.locator(".cw-va-unavailable").innerText();
    assert.equal(
      text.includes("vLLM-Omni segmentation API (SAM 3)"),
      segmentation,
      text,
    );
    assert.equal(
      text.includes("vLLM-Omni depth API (Video Depth Anything"),
      depth,
      text,
    );
    await guide.click();
    await button("Add service").waitFor();
    assert.equal(await button("Video").getAttribute("aria-pressed"), "true");
    await button("Close settings").click();
  }
  const closeEditor = () =>
    page
      .getByRole("button", { name: /^Close / })
      .and(page.locator(".cw-video-action-editor button"))
      .click();

  await selectVideo();
  await button("Depth motion capture").click();
  await checkGuide(false, true);
  await closeEditor();

  await selectVideo();
  await button("Structure reference").click();
  connected.add("video.matting");
  await checkGuide(true, true);
  await page
    .getByText(/vLLM-Omni segmentation API/)
    .waitFor({ state: "hidden" });
  connected.delete("video.matting");
  connected.add("video.motion_capture");
  await checkGuide(false, true);
  await page.getByText(/vLLM-Omni depth API/).waitFor({ state: "hidden" });
  connected.clear();
  await checkGuide(true, false);
  await page.getByText(/vLLM-Omni depth API/).waitFor();
  await closeEditor();

  await selectVideo();
  await button("Tools").click();
  await page.getByRole("menuitem", { name: "Video matting" }).click();
  await page.getByRole("textbox", { name: "Subjects to matte" }).fill("runner");
  await checkGuide(true, false);
  assert.equal(
    await page.getByRole("textbox", { name: "Subjects to matte" }).inputValue(),
    "runner",
  );
  connected.add("video.matting");
  await guide.click();
  await button("Close settings").click();
  await guide.waitFor({ state: "hidden" });
  assert.ok(await button("Generate").isEnabled());
  await page.getByRole("status").filter({ hasText: "Ready to submit" }).waitFor();
  assert.equal(
    await page.getByRole("textbox", { name: "Subjects to matte" }).inputValue(),
    "runner",
  );
  await closeEditor();
  await selectVideo();
  await button("Video blockout").click();
  await page.getByText(/vLLM-Omni depth API \(Depth Anything 3\)/).waitFor();
  await page.getByText(/vLLM-Omni 3D body API \(SAM 3D Body\)/).waitFor();
  connected.add("video.camera");
  await checkGuide(false, false);
  await page.getByText(/vLLM-Omni depth API/).waitFor({ state: "hidden" });
  await page.getByText(/SAM 3D Body/).first().waitFor();
  connected.add("video.body_capture");
  await checkGuide(false, false);
  await guide.waitFor({ state: "hidden" });
  assert.ok(await button("Generate").isEnabled());
  const tasks = await page.request.get(project + "/tool-tasks", { headers });
  assert.deepEqual((await tasks.json()).tasks, []);
} catch (error) {
  console.error((await page.locator("body").innerText()).slice(-650));
  throw error;
} finally {
  await browser.close();
}
