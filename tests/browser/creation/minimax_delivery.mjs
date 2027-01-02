import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { writeFile } from "node:fs/promises";
import { launchBrowser } from "../engine.mjs";
import { createDeliveryEvidence } from "../support/delivery-evidence.mjs";
const api = process.env.CREATION_API_URL ?? "http://127.0.0.1:8043";
const base = process.env.CREATION_WEB_URL ?? "http://127.0.0.1:5193";
const output = await createDeliveryEvidence(process.env.DELIVERY_EVIDENCE);
console.log(`MiniMax delivery evidence: ${output}`);
const headers = { "X-OpenDirector-Request": "1", "Content-Type": "application/json" };
async function call(path, body) {
  const r = await fetch(api + path, { headers, ...(body ? { method: "POST", body: JSON.stringify(body) } : {}) });
  assert.ok(r.ok, await r.clone().text());
  return r.json();
}
async function until(check) {
  for (let n = 0; n < 200; n++) {
    const value = await check();
    if (value) return value;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error("Saved MiniMax state did not match");
}
const health = await call("/api/minimax-delivery-test-health");
assert.equal(health.isolated, true);
assert.equal(health.provider, "httpx-mock");
const model = (await call("/api/model-configs")).find((m) => m.modelId === "speech-2.8-hd");
assert.ok(model);
const original = { emotion: "calm", speed: .9, pitch: -2, volume: .8 };
const selection = { connectionId: model.inputRules.voiceLibrary.connectionId, voiceId: "male-qn-qingse",
  name: "Narrator", source: "builtin", hasReferenceAudio: false };
const results = [];
const sessions = [];
const browser = await launchBrowser();
let page;
try {
  for (const locale of ["en-US", "zh-CN"]) {
    const pid = crypto.randomUUID(), doc = crypto.randomUUID(), subject = crypto.randomUUID();
    const specs = [crypto.randomUUID(), crypto.randomUUID()], items = [crypto.randomUUID(), crypto.randomUUID()];
    const command = (type, payload, expectedVersions = []) => call(`/api/creation/projects/${pid}/commands`, {
      commandId: crypto.randomUUID(), projectId: pid, type, payload, expectedVersions,
    });
    await command("project.create", { name: `MiniMax delivery ${locale} ${pid.slice(0, 8)}` });
    const session = crypto.randomUUID();
    sessions.push(session);
    headers["X-OpenDirector-Session"] = session;
    await call(`/api/creation/projects/${pid}/open`, {});
    await command("creation.batch", { operations: [
      { type: "editor.create", payload: { document: { id: doc, projectId: pid, kind: "subject",
        data: { defaultSpeechDelivery: original } } } },
      { type: "canvas.show", payload: { item: { id: subject, projectId: pid, kind: "subject", title: "Green shirt",
        position: { x: 30, y: 30 }, binding: { role: "editor", objectRef: { id: doc, kind: "subject" } } } } },
      ...specs.flatMap((id, i) => [
        { type: "generationSpec.create", payload: { spec: { id, projectId: pid, kind: "audio", modelConfigId: model.id,
          prompt: "大家好，很高兴见到你们。", parameters: { speechSubjectId: subject, voice: "male-qn-qingse", voiceSelection: selection } } } },
        { type: "canvas.show", payload: { item: { id: items[i], projectId: pid, kind: "audio", title: `Line ${i + 1}`,
          position: { x: 420 + i * 420, y: 30 }, binding: { role: "empty", draftSpec: { id } } } } },
      ]),
    ] });
    const state = () => call(`/api/creation/projects/${pid}`);
    const line = async (i) => (await state()).generationSpecs.find((s) => s.id === specs[i]).parameters;
    const zh = locale === "zh-CN";
    const labels = zh ? { mode: "这句的演绎设置", lineEmotion: "这句情绪", lineSpeed: "这句语速", linePitch: "这句音高", lineVolume: "这句音量",
      defaults: "角色默认演绎设置", defaultEmotion: "角色默认情绪", save: "保存角色演绎设置", advanced: "高级设置", generate: "提交生成" }
      : { mode: "Delivery controls for this line", lineEmotion: "Line emotion", lineSpeed: "Line speed", linePitch: "Line pitch", lineVolume: "Line volume",
        defaults: "Character default delivery controls", defaultEmotion: "Character default emotion", save: "Save character delivery controls", advanced: "Advanced settings", generate: "Generate" };
    page = await browser.newPage({ viewport: { width: 1700, height: 1200 },
      ...(process.env.DELIVERY_RECORD ? { recordVideo: { dir: output, size: { width: 1360, height: 960 } } } : {}),
    });
    page.setDefaultTimeout(20000);
    await page.addInitScript(({ locale, session }) => {
      localStorage.setItem("opendirector.modelSetup.v1", "dismissed");
      localStorage.setItem("opendirector.locale.v1", locale);
      sessionStorage.setItem("opendirector.session.v1", session);
    }, { locale, session });
    await page.route("**/*", async (route) => {
      const u = new URL(route.request().url());
      if (["http:", "https:"].includes(u.protocol) && !["127.0.0.1", "localhost"].includes(u.hostname))
        return route.abort();
      return route.continue();
    });
    const select = async (i) => {
      await page.locator('[data-testid="canvas-workspace"][aria-busy="false"]').waitFor();
      await page.locator(`.react-flow__node[data-id="${items[i]}"]`).click({ position: { x: 20, y: 40 } });
      await page.getByLabel(labels.mode, { exact: true }).waitFor();
    };
    await page.goto(`${base}/ai-tool/ai-canvas/${pid}?creation=unified`, { waitUntil: "domcontentloaded" });
    await select(0);
    assert.equal(await page.getByLabel(labels.lineEmotion, { exact: true }).inputValue(), "calm");
    assert.equal(await page.getByLabel(labels.lineVolume, { exact: true }).isVisible(), false);
    assert.equal(await page.getByLabel(labels.lineEmotion, { exact: true }).locator('option[value="whisper"]').count(), 0);
    await page.locator("summary").getByText(labels.defaults, { exact: true }).click();
    await page.getByLabel(labels.defaultEmotion, { exact: true }).selectOption("happy");
    await page.getByRole("button", { name: labels.save, exact: true }).click();
    await until(async () => (await state()).editorDocuments.find((d) => d.id === doc).data.defaultSpeechDelivery.emotion === "happy");
    assert.deepEqual((await line(0)).speechDelivery, original);
    assert.deepEqual((await line(1)).speechDelivery, original);
    const editedPrompt = "大家好，很高兴见到你们。欢迎回来。";
    await page.locator(".cw-composer .cw-prompt-input").first().fill(editedPrompt);
    await until(async () => (await state()).generationSpecs.find((spec) => spec.id === specs[0]).prompt === editedPrompt);
    await page.reload({ waitUntil: "domcontentloaded" });
    await select(0);
    assert.deepEqual((await line(0)).speechDelivery, original);
    assert.equal(await page.getByLabel(labels.lineEmotion, { exact: true }).inputValue(), "calm");
    await page.screenshot({ path: `${output}/${locale}-prompt-after-default-change.png`, fullPage: true });
    await select(1);
    await page.getByLabel(labels.mode, { exact: true }).selectOption("override");
    await page.getByLabel(labels.lineEmotion, { exact: true }).selectOption("sad");
    await page.getByLabel(labels.lineSpeed, { exact: true }).press("ArrowRight");
    await page.getByLabel(labels.linePitch, { exact: true }).press("ArrowRight");
    await until(async () => (await line(1)).speechDelivery?.speed === .95 &&
      (await line(1)).speechDelivery?.pitch === -1);
    const lineControls = page.locator(".cw-speech-delivery > .cw-speech-controls");
    const advanced = lineControls.getByRole("button", { name: labels.advanced, exact: true });
    if (await advanced.getAttribute("aria-expanded") !== "true") await advanced.click();
    const volume = page.getByLabel(labels.lineVolume, { exact: true });
    await volume.waitFor({ state: "visible" });
    await volume.scrollIntoViewIfNeeded();
    await volume.focus();
    await volume.press("ArrowRight");
    const override = { emotion: "sad", speed: .95, pitch: -1, volume: .81 };
    await until(async () => JSON.stringify((await line(1)).speechDelivery) === JSON.stringify(override));
    await page.reload({ waitUntil: "domcontentloaded" });
    await select(1);
    assert.equal(await page.getByLabel(labels.mode, { exact: true }).inputValue(), "override");
    assert.equal(await page.getByLabel(labels.lineSpeed, { exact: true }).inputValue(), "0.95");
    const prompt = await page.locator(".cw-composer .cw-prompt-input").first().boundingBox();
    assert.ok(prompt && prompt.height >= 48, "Delivery controls must leave the dialogue text editable");
    await page.screenshot({ path: `${output}/${locale}-controls.png`, fullPage: true });
    await page.getByLabel(labels.mode, { exact: true }).selectOption("none");
    await until(async () => (await line(1)).speechDeliveryMode === "none" && !(await line(1)).speechDelivery);
    await page.reload({ waitUntil: "domcontentloaded" });
    await select(1);
    assert.equal(await page.getByLabel(labels.mode, { exact: true }).inputValue(), "none");
    await page.getByLabel(labels.mode, { exact: true }).selectOption("inherit");
    await until(async () => (await line(1)).speechDelivery?.emotion === "happy");
    assert.deepEqual((await line(0)).speechDelivery, original);
    const before = (await call("/api/minimax-delivery-test-health")).calls.length;
    await page.getByRole("button", { name: labels.generate, exact: true }).click();
    const completed = await until(async () => {
      const s = await state();
      assert.ok(!s.jobs.some((j) => j.status === "failed"), JSON.stringify(s.jobs));
      return s.jobs.find((j) => j.status === "succeeded") && s;
    });
    const frozen = { ...original, emotion: "happy" };
    assert.deepEqual(completed.jobs[0].execution.speechDelivery, frozen);
    const provider = await call("/api/minimax-delivery-test-health");
    assert.equal(provider.calls.length, before + 1);
    assert.deepEqual(provider.calls.at(-1).voice_setting, {
      voice_id: "male-qn-qingse", emotion: "happy", speed: .9, pitch: -2, vol: .8,
    });
    await page.reload({ waitUntil: "domcontentloaded" });
    assert.deepEqual((await state()).jobs[0].execution.speechDelivery, frozen);
    await select(0);
    const uploadAudio = execFileSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i",
      "anullsrc=r=24000:cl=mono", "-t", "0.3", "-threads", "1", "-f", "mp3", "pipe:1"]);
    await page.locator(`.react-flow__node[data-id="${items[0]}"]`).hover();
    const chooserPromise = page.waitForEvent("filechooser");
    await page.locator(`.react-flow__node[data-id="${items[0]}"]`).getByText(
      zh ? "本地上传" : "Upload from computer", { exact: true },
    ).click();
    const chooser = await chooserPromise;
    await chooser.setFiles({ name: "delivery-upload.mp3", mimeType: "audio/mpeg", buffer: uploadAudio });
    const uploaded = await until(async () => {
      const item = (await state()).canvasItems.find((item) => item.id === items[0]);
      return item?.binding.role === "material" && item;
    });
    const audioId = uploaded.binding.objectRef.assetId;
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.locator('[data-testid="canvas-workspace"][aria-busy="false"]').waitFor();
    const restored = (await state()).canvasItems.find((item) => item.id === items[0]);
    assert.equal(restored.binding.role, "material");
    assert.equal(restored.binding.objectRef.assetId, audioId);
    const audio = page.locator(`.react-flow__node[data-id="${items[0]}"] audio`);
    await audio.waitFor({ state: "attached" });
    await until(() => audio.evaluate((element) => element.readyState >= 1 && !element.error));
    await page.screenshot({ path: `${output}/${locale}-uploaded.png`, fullPage: true });
    const saveDefault = async (value) => {
      const document = (await state()).editorDocuments.find((document) => document.id === doc);
      await command("editor.save", { document: { ...document,
        data: { ...document.data, defaultSpeechDelivery: value } } },
        [{ objectType: "editor_document", id: document.id, revision: document.revision }]);
    };
    const savedDefault = (await state()).editorDocuments.find((document) => document.id === doc).data.defaultSpeechDelivery;
    await saveDefault(null);
    await select(1);
    await page.locator(".cw-composer .cw-prompt-input").first().fill(editedPrompt);
    await until(async () => (await state()).generationSpecs.find((spec) => spec.id === specs[1]).prompt === editedPrompt);
    await page.reload({ waitUntil: "domcontentloaded" });
    await select(1);
    assert.deepEqual((await line(1)).speechDelivery, frozen);
    assert.deepEqual((await state()).jobs[0].execution.speechDelivery, frozen);
    await page.screenshot({ path: `${output}/${locale}-prompt-after-default-clear.png`, fullPage: true });
    specs.push(crypto.randomUUID());
    items.push(crypto.randomUUID());
    await command("creation.batch", { operations: [
      { type: "generationSpec.create", payload: { spec: { id: specs[2], projectId: pid, kind: "audio",
        modelConfigId: model.id, prompt: "Existing line without delivery controls.",
        parameters: { speechSubjectId: subject, voice: "male-qn-qingse", voiceSelection: selection } } } },
      { type: "canvas.show", payload: { item: { id: items[2], projectId: pid, kind: "audio", title: "Existing line",
        position: { x: 840, y: 270 }, binding: { role: "empty", draftSpec: { id: specs[2] } } } } },
    ] });
    await saveDefault(savedDefault);
    await page.reload({ waitUntil: "domcontentloaded" });
    await select(2);
    assert.equal(await page.getByLabel(labels.lineEmotion, { exact: true }).inputValue(), "");
    assert.equal(await page.getByLabel(labels.lineSpeed, { exact: true }).inputValue(), "1");
    assert.equal(await page.getByLabel(labels.linePitch, { exact: true }).inputValue(), "0");
    assert.equal((await line(2)).speechDelivery, undefined);
    await page.getByRole("button", { name: labels.generate, exact: true }).click();
    await until(async () => (await state()).jobs.some((job) => job.originItemId === items[2] && job.status === "succeeded"));
    assert.deepEqual((await call("/api/minimax-delivery-test-health")).calls.at(-1).voice_setting,
      { voice_id: "male-qn-qingse" });
    await page.screenshot({ path: `${output}/${locale}-saved-without-controls.png`, fullPage: true });
    results.push({ locale, project: pid, savedAndReopened: true, uploadAndReopen: true,
      promptEditAfterDefaultChange: true, promptEditAfterDefaultClear: true,
      savedUnconfiguredLinePreserved: true, mockedTTSCalls: 2, realTTSCalls: 0 });
    console.log(JSON.stringify(results.at(-1)));
    await page.close();
    page = null;
  }
  await writeFile(`${output}/results.json`, JSON.stringify(results, null, 2));
} catch (error) {
  if (page) {
    await page.screenshot({ path: `${output}/failure.png`, fullPage: true });
    console.log((await page.locator("body").innerText()).slice(-3500));
  }
  throw error;
} finally {
  await browser.close();
  for (const session of sessions) {
    const response = await fetch(`${api}/api/creation/sessions/${session}`, {
      method: "DELETE", headers: { ...headers, "X-OpenDirector-Session": session },
    });
    assert.ok(response.ok, await response.text());
  }
}
