import path from "node:path";
import assert from "node:assert/strict";
import { launchBrowser } from "../engine.mjs";

const base = process.env.CREATION_WEB_URL;
const headers = { "X-OpenDirector-Request": "1", "Content-Type": "application/json" };
const read = async (path) => {
  const response = await fetch(base + "/api/" + path, { headers });
  assert.equal(response.status, 200);
  return response.json();
};
const folders = () => read("settings/folders");
const initial = await folders();
assert.match(path.basename(process.env.OPENDIRECTOR_DESKTOP_DATA), /^od-storage-/);
assert.equal(initial.OPENDIRECTOR_ROOT.current, process.env.OPENDIRECTOR_ROOT);
assert.equal(initial.HF_HOME.current, process.env.HF_HOME);
const browser = await launchBrowser();
try {
  const locale = process.env.TEST_LOCALE;
  const zh = locale === "zh-CN";
  const page = await browser.newPage({ locale, viewport: {width: 1280, height: 800} });
  page.setDefaultTimeout(12000);
  await page.addInitScript(locale => {
    localStorage.setItem("opendirector.locale.v1", locale);
    localStorage.setItem("opendirector.modelSetup.v1", "dismissed");
    localStorage.setItem("opendirector.workspaceMode.v1", "canvas");
  }, locale);
  const projectId = crypto.randomUUID();
  const response = await fetch(base + "/api/creation/projects/" + projectId + "/commands", {
    method: "POST", headers, body: JSON.stringify({
      projectId, commandId: crypto.randomUUID(), type: "project.create", payload: { name: "Original " + locale },
    }),
  });
  assert.ok(response.ok, await response.text());
  await page.goto(base + "/ai-tool/ai-canvas/" + projectId + "?creation=unified");
  const settings = page.locator("#settings-dialog");
  const button = (within, name) => within.getByRole("button", { name, exact: true }).first();
  async function general() {
    await button(page, zh ? "设置" : "Settings").click();
    await button(page, zh ? "模型接入" : "Model connections").click();
    await button(settings, zh ? "通用" : "General").click();
    await settings.locator(".cw-folder-path").first().waitFor();
  }
  async function choose(key, clear = false) {
    const row = settings.locator(".cw-workspace-field").nth(key === "HF_HOME" ? 1 : 0);
    const receipt = page.waitForResponse(res => res.url().endsWith("/api/settings/folders") && res.request().method() === "PUT");
    if (clear) {
      await row.locator("summary").click();
      await button(row, zh ? "清除选择" : "Clear selection").click();
    } else {
      await button(row, zh ? "选择文件夹" : "Choose folder").click();
      const picker = page.locator(".cw-folder-picker");
      await button(picker, "New disk").click();
      await picker.locator(".cw-picker-path [aria-current=location]").filter({hasText:"New disk"}).waitFor();
      await button(picker, zh ? "选择此文件夹" : "Select this folder").click();
    }
    const result = await receipt;
    if (!result.ok()) throw Error(await result.text());
    const current = (await folders())[key];
    console.log(locale, key, current.current, current.next, current.restartRequired);
    return current;
  }
  try {
    await general();
    const model = await choose("HF_HOME");
    await settings.locator(".cw-folder-picker").waitFor({state:"detached"});
    const project = await choose("OPENDIRECTOR_ROOT");
    assert.deepEqual([model.restartRequired, project.restartRequired], [false, false]);
    assert.equal(model.cache, path.join(initial.HF_HOME.current, "New disk", "hub"));
    assert.equal(project.current, path.join(initial.OPENDIRECTOR_ROOT.current, "New disk"));
    await page.waitForURL(base + "/");
    assert.ok(!(await read("creation/projects")).projects.some(p => p.id === projectId));
    await general();
    assert.equal((await choose("HF_HOME", true)).current, initial.HF_HOME.current);
    await settings.locator(".cw-folder-path").nth(1).filter({hasText:initial.HF_HOME.current}).waitFor();
    const [, restored] = await Promise.all([
      page.waitForEvent("framenavigated", frame => frame === page.mainFrame()),
      choose("OPENDIRECTOR_ROOT", true),
    ]);
    assert.equal(restored.current, initial.OPENDIRECTOR_ROOT.current);
    assert.ok((await read("creation/projects")).projects.some(p => p.id === projectId));
    await button(page, zh ? "设置" : "Settings").waitFor();

    await page.evaluate(() => sessionStorage.setItem("opendirector.returnToSetup",
      JSON.stringify({ assistant: "fixture", recipe: "unavailable" })));
    await page.goto(base + "/?setup=welcome");
    const local = page.locator(".cw-first-local");
    await local.locator(".cw-welcome-secondary").click();
    await local.waitFor({ state: "detached" });
  } catch (error) {
    if (process.env.OPENDIRECTOR_LOCAL_EVIDENCE) await page.screenshot({path:path.join(process.env.OPENDIRECTOR_LOCAL_EVIDENCE, "folders-failure.png")});
    throw error;
  } finally {
    await page.close();
  }
} finally {
  await browser.close();
}
