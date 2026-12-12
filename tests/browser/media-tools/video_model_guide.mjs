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
  let connected = false;
  await page.route("**/api/tools", async (route) => {
    const response = await route.fetch();
    const catalog = await response.json();
    const tool = catalog.tools.find((item) => item.id === "video-matting");
    tool.available = connected;
    tool.models["video.matting"] = connected
      ? [{ id: "test", label: "SAM 3" }]
      : [];
    tool.reason = connected
      ? undefined
      : "需要接入具备「视频抠像」能力的模型。";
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
  await page.locator(".react-flow__node").click({ position: { x: 40, y: 60 } });
  await button("Tools").click();
  await page.getByRole("menuitem", { name: "Video matting" }).click();
  await page.getByRole("textbox", { name: "Subjects to matte" }).fill("runner");
  assert.ok(await button("Generate").isDisabled());
  await page.getByText(/vLLM-Omni segmentation API \(SAM 3\)/).waitFor();
  await button("Connect video model").click();
  await button("Add service").waitFor();
  assert.equal(await button("Video").getAttribute("aria-pressed"), "true");
  await button("Close settings").click();
  assert.equal(
    await page.getByRole("textbox", { name: "Subjects to matte" }).inputValue(),
    "runner",
  );
  connected = true;
  await button("Connect video model").click();
  await button("Close settings").click();
  await button("Connect video model").waitFor({ state: "hidden" });
  assert.ok(await button("Generate").isEnabled());
  assert.equal(
    await page.getByRole("textbox", { name: "Subjects to matte" }).inputValue(),
    "runner",
  );
  const tasks = await page.request.get(project + "/tool-tasks", { headers });
  assert.deepEqual((await tasks.json()).tasks, []);
} catch (error) {
  console.error((await page.locator("body").innerText()).slice(-650));
  throw error;
} finally {
  await browser.close();
}
