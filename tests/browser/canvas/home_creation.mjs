import assert from "node:assert/strict";
import { launchBrowser } from "../engine.mjs";

const base = process.env.CREATION_WEB_URL ?? "http://127.0.0.1:5179";
const headers = { "X-OpenDirector-Request": "1" };
async function read(path) {
  const response = await fetch(base + "/api/" + path, { headers });
  assert.ok(response.ok, await response.clone().text());
  return response.json();
}
assert.equal((await read("creation-test-health")).isolated, true);
const browser = await launchBrowser();
const page = await browser.newPage({ locale: "zh-CN", viewport: { width: 1440, height: 900 } });
const failures = [];
const creates = [];
const opens = [];
const sends = [];
const home = page.locator(".od-home");
const input = home.locator("textarea");
const composer = page.locator('#canvas-assistant [role="textbox"][contenteditable="true"]');
const projects = "creation/projects";
page.on("pageerror", error => failures.push(error.message));
page.on("request", request => {
  if (request.method() !== "POST") return;
  const path = new URL(request.url()).pathname;
  if (path.endsWith("/commands") && request.postDataJSON().type === "project.create")
    creates.push(request.postDataJSON().projectId);
  if (path.endsWith("/open-canvas")) opens.push(path);
  if (path.includes("/assistant/")) sends.push(path);
});
async function checkDraft(id, text) {
  await page.waitForURL(base + "/projects/" + id);
  await page.locator('[data-workspace-mode="canvas"][data-chat-dock="right"]').waitFor();
  await composer.waitFor();
  await page.waitForFunction(text => document.querySelector('#canvas-assistant [contenteditable="true"]')
    ?.innerText.includes(text), text);
  const saved = await read(projects + "/" + id + "/assistant");
  assert.equal(saved.draft, text);
  assert.deepEqual(saved.messages, []);
}

const create = home.locator(".od-home-create");
const blank = home.locator(".od-home-blank");
const layoutKey = "opendirector.assistant-layout.v1";
const layout = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)), layoutKey);
const brief = "为冷萃咖啡拍一支 15 秒的夏日广告。";

async function checkHover() {
  await input.fill(brief);
  for (const theme of ["light", "dark"]) {
    await page.evaluate(theme => document.documentElement.dataset.theme = theme, theme);
    await input.hover();
    const colors = () => create.evaluate(button => {
      const style = getComputedStyle(button);
      return [style.backgroundColor, style.color];
    });
    const normal = await colors();
    await create.hover();
    assert.deepEqual(await colors(), normal, theme + " Create hover");
  }
}

async function checkAdmission(button, text) {
  await page.evaluate(() => {
    localStorage.setItem("opendirector.modelSetup.v1", "chat-ready");
    localStorage.setItem("opendirector.workspaceMode.v1", "agent");
  });
  const languageOnly = async route => {
    const response = await route.fetch();
    const models = (await response.json()).filter(model => model.kind === "agent");
    assert.ok(models.length);
    await route.fulfill({ response, json: models });
  };
  const catalog = /\/api\/model-configs$/;
  await page.route(catalog, languageOnly);
  await input.fill(brief);
  const prior = creates.length;
  await button.click();
  const notice = page.locator("#settings-dialog .cw-settings-notice").filter({ hasText: "首次进入画布" });
  const back = notice.getByRole("button", { name: "回到对话" });
  await back.waitFor({ timeout: 10000 });
  assert.ok(await notice.getByRole("button", { name: "进入画布" }).isDisabled());
  await back.click();
  await page.locator('[data-workspace-mode="agent"]').waitFor();
  assert.equal(await page.evaluate(() => localStorage.getItem("opendirector.modelSetup.v1")), "chat-ready");
  await composer.waitFor();
  if (text) await composer.filter({ hasText: text }).waitFor();
  await page.getByTestId("workspace-mode-canvas").click();
  await back.click();
  await page.unroute(catalog, languageOnly);
  assert.equal(creates.length, prior + 1);
  const saved = await read(projects + "/" + creates.at(-1) + "/assistant");
  assert.equal(saved.draft, text);
  assert.deepEqual(saved.messages, []);
  await page.locator(".cw-home").click();
  await input.waitFor();
  assert.equal(await input.inputValue(), text ? "" : brief);
}

async function checkLayout() {
  await page.evaluate(key => {
    localStorage.setItem("opendirector.modelSetup.v1", "dismissed");
    localStorage.setItem("opendirector.workspaceMode.v1", "canvas");
    localStorage.removeItem("opendirector.assistant-floating.v1");
    localStorage.setItem(key, JSON.stringify({ side: "left", open: false, width: 380 }));
  }, layoutKey);
  await input.fill(brief);
  await create.click();
  await composer.waitFor();
  await checkDraft(creates.at(-1), brief);
  assert.deepEqual(await layout(), { side: "left", open: false, width: 380 });
  await page.locator(".cw-assistant-collapse").click();
  await page.locator(".cw-chat-button").click();
  await composer.waitFor();
  assert.deepEqual(await layout(), { side: "left", open: true, width: 380 });
  await page.reload();
  await page.locator('[data-chat-dock="left"]').waitFor();
  await composer.filter({ hasText: brief }).waitFor();
  await page.locator(".cw-home").click();
  await input.waitFor();
}

async function checkLostResponse(stage) {
  const count = (await read(projects)).projects.length;
  const prior = creates.length;
  const lost = async route => {
    const response = await route.fetch();
    assert.ok(response.ok());
    await route.fulfill({ status: 503, json: { detail: "Response lost" } });
  };
  const path = stage === "create" ? "**/commands" : "**/assistant/draft";
  const receipt = "**/receipts/*";
  if (stage === "create") await page.route(receipt, route => route.fulfill({ status: 503, json: {} }));
  await page.route(path, lost, { times: 1 });
  await input.fill(brief);
  await create.click();
  await home.getByRole("alert").waitFor();
  if (stage === "create") await page.unroute(receipt);
  const id = creates[prior];
  assert.ok((await read(projects)).projects.some(project => project.id === id));
  await page.reload();
  await input.waitFor();
  assert.equal(await input.inputValue(), brief);
  if (stage === "conflict") {
    await home.locator(".od-home-language button").last().click();
    const revised = "A new idea for winter";
    await input.fill(revised);
    await home.getByRole("button", { name: "Retry", exact: true }).click();
    await home.getByRole("alert").filter({ hasText: "already has a draft" }).waitFor();
    assert.equal(creates.length, prior + 1);
    await home.getByRole("button", { name: "Create separately" }).click();
    await composer.waitFor();
    assert.equal(creates.length, prior + 2);
    assert.notEqual(creates.at(-1), id);
    await checkDraft(creates.at(-1), revised);
    assert.equal((await read(projects + "/" + id + "/assistant")).draft, brief);
    await page.locator(".cw-home").click();
    await home.locator(".od-home-language button").first().click();
    return;
  }
  await create.click();
  await composer.waitFor();
  assert.equal(creates.length, prior + 1, stage + " retry must keep the original project");
  await checkDraft(id, brief);
  assert.equal((await read(projects)).projects.length, count + 1);
  await page.locator(".cw-home").click();
  await input.waitFor();
  assert.equal(await input.inputValue(), "");
}

try {
  const count = (await read(projects)).projects.length;
  await page.goto(base + "/?home");
  await input.waitFor({ timeout: 10000 });
  await page.evaluate(() => {
    localStorage.setItem("opendirector.modelSetup.v1", "dismissed");
    localStorage.setItem("opendirector.workspaceMode.v1", "agent");
    localStorage.setItem("opendirector.assistant-layout.v1", JSON.stringify({ open: false, side: "left" }));
    localStorage.setItem("opendirector.assistant-floating.v1", JSON.stringify({ floating: true, position: { x: 0, y: 0 } }));
  });
  await page.reload();
  await home.getByRole("heading", { name: "今天想拍点什么？" }).waitFor();
  await home.locator(".od-home-language button").last().click();
  await home.getByRole("button", { name: "Create", exact: true }).waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  assert.ok(await home.locator("main").evaluate(el => el.scrollWidth <= el.clientWidth));
  await input.fill("   ");
  assert.ok(await home.locator(".od-home-create").isDisabled());
  await input.fill("Keep this");
  await home.locator(".od-home-example").first().click();
  assert.match(await input.inputValue(), /^Keep this\n.+/);
  assert.equal((await read(projects)).projects.length, count);
  assert.deepEqual(opens, []);
  assert.deepEqual(creates, []);
  await page.setViewportSize({ width: 1440, height: 900 });
  await home.locator(".od-home-language button").first().click();
  await checkHover();
  const text = "给冷萃咖啡拍一支广告，最后一秒出现品牌名。";
  await input.fill(text);
  await page.route("**/assistant/draft", route => route.fulfill({ status: 503, json: { detail: "Unavailable" } }), { times: 1 });
  await home.locator(".od-home-create").dblclick();
  await home.getByRole("alert").waitFor();
  assert.equal(await input.inputValue(), text);
  assert.equal(creates.length, 1);
  await page.reload();
  await home.getByRole("alert").getByRole("button", { name: "重试" }).click();
  const [id] = creates;
  headers["X-OpenDirector-Client-Partition"] = await page.evaluate(() => localStorage.getItem("opendirector.clientPartition.v1"));
  await checkDraft(id, text);
  assert.equal(await page.locator(".cw-assistant-panel[data-floating]").count(), 0);
  assert.equal(await page.evaluate(() => localStorage.getItem("opendirector.workspaceMode.v1")), "agent");
  assert.equal(creates.length, 1);
  const floating = () => page.evaluate(() => JSON.parse(localStorage.getItem("opendirector.assistant-floating.v1")).floating);
  assert.equal(await floating(), true);
  await page.getByRole("button", { name: "停靠到左侧", exact: true }).click();
  await page.locator('[data-chat-dock="left"]').waitFor();
  await page.reload();
  await page.getByTestId("workspace-mode-canvas").click();
  await composer.filter({ hasText: text }).waitFor();
  assert.equal(await floating(), false);
  assert.equal(await page.locator("#canvas-assistant[data-floating]").count(), 0);
  await page.locator('[data-chat-dock="left"]').waitFor();
  await page.locator(".cw-home").click();
  await input.waitFor();
  assert.equal(await input.inputValue(), "");
  await input.fill("留给下一次的想法");
  await home.locator(".od-home-blank").click();
  await page.locator('[data-workspace-mode="canvas"][data-edit-mode="edit"]').waitFor();
  assert.equal(creates.length, 2);
  assert.notEqual(creates[1], id);
  assert.equal((await read(projects + "/" + creates[1])).canvasItems.length, 0);
  assert.equal((await read(projects + "/" + creates[1] + "/assistant")).draft, "");
  await page.locator(".cw-home").click();
  await input.waitFor();
  assert.equal(await input.inputValue(), "留给下一次的想法");
  const original = home.locator('[data-project-id="' + id + '"]');
  await home.locator(".od-home-project").first().waitFor();
  const more = home.locator(".od-home-more");
  while (!(await original.count()) && await more.isVisible()) await more.click();
  await original.click();
  await page.waitForURL(base + "/projects/" + id);
  await composer.filter({ hasText: text }).waitFor();
  await page.reload();
  await composer.filter({ hasText: text }).waitFor();
  assert.deepEqual(failures, []);
  assert.deepEqual(sends, []);
  assert.equal((await read(projects)).projects.length, count + 2);
  await page.locator(".cw-home").click();
  await input.waitFor();
  await checkLayout();
  await checkLostResponse("create");
  await checkLostResponse("draft");
  await checkLostResponse("conflict");
  await checkAdmission(create, brief);
  await checkAdmission(blank, "");
  await create.click();
  await composer.waitFor();
  await checkDraft(creates.at(-1), brief);
  assert.equal(await page.evaluate(() => localStorage.getItem("opendirector.modelSetup.v1")), "dismissed");
  assert.deepEqual(failures, []);
  assert.deepEqual(sends, []);
  console.log(JSON.stringify({ count, creates, sends, failures }));
} catch (error) {
  console.error(page.url(), (await page.locator("body").innerText()).slice(0, 600), { failures, creates, opens, sends });
  throw error;
} finally {
  await browser.close();
}
