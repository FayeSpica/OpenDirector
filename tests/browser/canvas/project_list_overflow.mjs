/** Many unreadable-project warnings must not push the project list out of the menu. */
import assert from "node:assert/strict";
import { launchBrowser } from "../engine.mjs";
const base = process.env.CREATION_WEB_URL ?? "http://127.0.0.1:5179";
const api = process.env.CREATION_API_URL ?? "http://127.0.0.1:8019";
const headers = { "X-OpenDirector-Request": "1", "Content-Type": "application/json" };
async function call(path, body) {
  const response = await fetch(api + path, { headers, ...(body ? { method: "POST", body: JSON.stringify(body) } : {}) });
  assert.ok(response.ok, await response.clone().text());
  return response.json();
}
assert.equal((await call("/api/creation-test-health")).isolated, true);
const id = crypto.randomUUID();
await call(`/api/creation/projects/${id}/commands`, { projectId: id, commandId: crypto.randomUUID(),
  type: "project.create", payload: { name: `Project list ${id.slice(0, 8)}` } });
const browser = await launchBrowser();
try {
  const page = await browser.newPage({ locale: "en-US", viewport: { width: 420, height: 760 } });
  // Skip the first-run model setup welcome; it covers the canvas.
  await page.addInitScript(() =>
    localStorage.setItem("opendirector.modelSetup.v1", "dismissed"),
  );
  page.setDefaultTimeout(15000);
  let releaseCatalog;
  const catalogGate = new Promise(resolve => { releaseCatalog = resolve; });
  const prefix = `Listed ${id}`;
  const listedProjects = Array.from({ length: 25 }, (_, index) => ({
    id: crypto.randomUUID(), name: `${prefix} ${String(index + 1).padStart(2, "0")}`, path: "/fixture" }));
  const laterProjects = Array.from({ length: 20 }, (_, index) => ({
    id: crypto.randomUUID(), name: `ZZ Existing ${id} ${String(index + 1).padStart(2, "0")}`, path: "/fixture" }));
  const duplicateProjects = Array.from({ length: 2 }, () => ({
    id: crypto.randomUUID(), name: "Listed 10", path: "/fixture" }));
  // Twenty legacy projects each add one warning line, as in a long-lived workspace.
  await page.route(/\/api\/creation\/projects(\?.*)?$/, async (route) => {
    if (route.request().method() !== "GET") return route.continue();
    const navigation = new URL(route.request().url()).searchParams.get("navigation") === "true";
    if (!navigation) await catalogGate;
    const listed = await (await route.fetch()).json();
    const legacy = Array.from({ length: 20 }, () => crypto.randomUUID());
    await route.fulfill({ json: {
      projects: [...listed.projects, ...listedProjects, ...laterProjects, ...duplicateProjects],
      unreadable: legacy.map((project) => ({ id: project, name: project, path: "/fixture", reason: "legacy" })),
      warnings: legacy.map((project) => `工程 ${project} 使用旧格式，统一工程接口不支持读取或转换。`),
    } });
  });
  await page.goto(`${base}/ai-tool/ai-canvas/${id}`);
  await page.getByText("Saved on this device", { exact: true }).waitFor({ state: "attached" });
  await page.getByRole("button", { name: "Switch project", exact: true }).click();
  const search = page.locator(".cw-project-dropdown").getByRole("searchbox");
  const first = page.getByRole("menuitemradio", { name: listedProjects[0].name, exact: true });
  try {
    await search.fill(listedProjects[0].name);
    await first.waitFor();
    assert.equal(await first.isEnabled(), true);
    assert.equal(await page.getByRole("menuitemradio").count(), 1);
  } finally {
    releaseCatalog();
  }
  await page.locator('.cw-project-list[aria-busy="false"]').waitFor();
  assert.equal(await search.inputValue(), listedProjects[0].name);
  await search.fill("");
  const outside = await page.evaluate(() => {
    const menu = document.querySelector(".cw-project-dropdown").getBoundingClientRect();
    return [...document.querySelectorAll(".cw-project-dropdown > :not(.cw-project-actions)")]
      .filter((element) => element.getBoundingClientRect().bottom > menu.bottom + 1)
      .map((element) => element.className);
  });
  assert.deepEqual(outside, [], "every menu section stays inside the menu");
  const list = page.locator(".cw-project-list");
  assert.equal(await list.getByRole("menuitemradio", { name: new RegExp(`^${prefix} \\d{2}$`) }).count(), 25);
  const duplicateRows = list.locator(".cw-project-row").filter({
    has: page.locator(".cw-project-option-name").filter({ hasText: /^Listed 10$/ }),
  });
  const duplicateCount = await duplicateRows.count();
  assert.ok(duplicateCount >= 2, "shared catalog includes duplicate legacy names");
  assert.equal(await duplicateRows.locator(".cw-project-code").count(), duplicateCount);
  assert.equal(await list.getByRole("menuitemradio", { name: "Listed 10", exact: true }).count(), 0);
  await list.hover();
  await page.mouse.wheel(0, await list.evaluate(element => element.scrollHeight));
  await page.waitForFunction(() => {
    const list = document.querySelector(".cw-project-list");
    const last = list?.querySelector(".cw-project-row:last-child [role=menuitemradio]");
    if (!last) return false;
    const row = last.getBoundingClientRect();
    const viewport = list.getBoundingClientRect();
    return row.top >= viewport.top - 1 && row.bottom <= viewport.bottom + 1 &&
      list.scrollHeight - list.clientHeight - list.scrollTop <= 1;
  });
  await page.getByRole("menuitem", { name: /Remove unreadable projects/ }).waitFor();
  console.log("PASS project list: warnings scroll inside the menu and every project stays reachable");
} finally {
  await browser.close();
}
