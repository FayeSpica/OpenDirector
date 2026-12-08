import assert from 'node:assert/strict';
import { app, BrowserWindow, Menu } from 'electron';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const base = process.env.OD_EVIDENCE_ROOT;
const runID = process.env.OD_EVIDENCE_RUN;
const home = join(base, 'fixture-home-' + runID);
const output = join(base, 'capture-' + runID);
const runtime = join(base, 'source/apps/desktop/runtime');
const workbenchData = join(base, 'fixture-electron-' + runID);
const frames = join(output, 'frames');
assert.equal(process.env.HOME, home);
for (const path of [home, workbenchData, frames]) mkdirSync(path, { recursive: true });
delete process.env.OPENDIRECTOR_ROOT;
delete process.env.OPENDIRECTOR_DESKTOP_DATA;
delete process.env.OPENDIRECTOR_API_URL;
process.env.OPENDIRECTOR_DESKTOP_PORT = '0';
process.env.OPENCODE_DISABLE_MODELS_FETCH = '1';
process.env.OPENCODE_PURE = '1';
app.setPath('userData', workbenchData);
app.setPath('sessionData', workbenchData);
writeFileSync(join(workbenchData, 'locale'), 'en-US');

const manifest = JSON.parse(readFileSync(join(runtime, 'manifest.json'), 'utf8'));
execFileSync(join(runtime, manifest.python), ['-I', '-B', join(base, 'fixture.py')], {
  env: { ...process.env, PATH: `${runtime}/bin:${process.env.PATH}` },
});
const projectRoot = join(home, '.opendirector', 'projects');
const main = () => BrowserWindow.getAllWindows().find(window => !window.getParentWindow());
const modal = () => BrowserWindow.getAllWindows().find(window => !!window.getParentWindow());
const js = (window, code) => window.webContents.executeJavaScript(code);
const text = (window, selector) => js(window, `document.querySelector(${JSON.stringify(selector)})?.textContent`);
const click = (window, selector) => js(window, `document.querySelector(${JSON.stringify(selector)}).click()`);
let frameIndex = 0;

async function waitFor(check, description, ms = 15_000) {
  const deadline = Date.now() + ms;
  while (Date.now() < deadline) {
    const result = await check();
    if (result) return result;
    await delay(70);
  }
  throw new Error('Timed out at ' + description);
}

async function frame(window, duplicate = 1, screenshot) {
  const image = await window.webContents.capturePage(undefined, { stayHidden: true });
  const png = image.resize({ width: Math.min(1300, image.getSize().width) }).toPNG();
  for (let index = 0; index < duplicate; index += 1) {
    writeFileSync(join(frames, String(frameIndex++).padStart(4, '0') + '.png'), png);
  }
  if (screenshot) writeFileSync(join(output, screenshot), png);
}

async function state(expected) {
  return waitFor(async () => {
    const window = modal();
    return window && (await text(window, '#title')) === expected ? window : null;
  }, expected);
}

function openWizard(label) {
  const item = Menu.getApplicationMenu().items.flatMap(item => item.submenu?.items ?? []).find(item => item.label === label);
  assert.ok(item?.enabled, label);
  item.click();
}

async function run() {
  let wizard = await waitFor(async () => {
    const current = modal();
    return current && ['迁移旧版工程', 'Migrate legacy projects'].includes(await text(current, '#title')) ? current : null;
  }, 'automatic startup migration');
  await delay(180);
  const startingLanguage = (await text(wizard, '#title')) === '迁移旧版工程' ? 'zh' : 'en';
  await frame(wizard, 14, 'detection-' + startingLanguage + '.png');
  await click(wizard, '#secondary');
  await waitFor(() => !modal(), 'Later closes the wizard');
  assert.ok(!existsSync(join(projectRoot, 'A Legacy canvas')));
  assert.equal(readFileSync(join(workbenchData, 'legacy-migration-deferred'), 'utf8'), 'true');

  const window = main();
  await waitFor(() => js(window, "document.readyState === 'complete' && !!document.querySelector('.cw-workspace')"), 'Desktop shell');
  await js(window, `localStorage.setItem('opendirector.modelSetup.v1', 'dismissed');
    localStorage.setItem('opendirector.workspaceMode.v1', 'canvas'); true`);
  window.webContents.reload();
  await waitFor(() => js(window, "!!document.querySelector('.react-flow') && !document.querySelector('dialog.cw-welcome[open]')"), 'existing canvas profile');
  window.setSize(1200, 760);
  await delay(180);
  await frame(window, 10);
  const chinese = startingLanguage === 'en';
  await click(window, '.cw-language-toggle button:' + (chinese ? 'first' : 'last') + '-of-type');
  await waitFor(() => readFileSync(join(workbenchData, 'locale'), 'utf8') === (chinese ? 'zh-CN' : 'en-US'), 'locale preference');
  const title = chinese ? '迁移旧版工程' : 'Migrate legacy projects';
  const runningTitle = chinese ? '正在复制和校验工程' : 'Copying and verifying projects';
  openWizard(title);
  wizard = await state(title);
  await delay(180);
  await frame(wizard, 14, chinese ? 'detection-zh.png' : 'detection-en.png');
  await click(wizard, '#primary');
  await state(runningTitle);
  await waitFor(async () => (await text(wizard, '#current')) === 'Z Copy and verify fixture', 'first project published and second project being copied');
  await frame(wizard, 8);
  await click(wizard, '#secondary');
  await state(chinese ? '迁移已暂停' : 'Migration paused');
  await delay(180);
  await frame(wizard, 12, 'paused.png');
  assert.ok(existsSync(join(projectRoot, 'A Legacy canvas', 'project.json')));
  assert.ok(!existsSync(join(projectRoot, 'Z Copy and verify fixture', 'project.json')));

  await click(wizard, '#secondary');
  await state(chinese ? '继续迁移' : 'Continue migration');
  await delay(150);
  await frame(wizard, 12);
  await click(wizard, '#primary');
  await state(runningTitle);
  await delay(300);
  if ((await text(wizard, '#title')) === runningTitle) await frame(wizard, 8);
  await state(chinese ? '迁移结果' : 'Migration results');
  await delay(180);
  await frame(wizard, 14, 'summary.png');
  await click(wizard, '#primary');
  await waitFor(() => !modal(), 'summary closes');
  const select = `[...document.querySelectorAll('.cw-project-option')].find(option => option.title === 'A Legacy canvas')`;
  await waitFor(() => js(window, `Boolean(${select})`), 'migrated project visible in project list');
  await delay(180);
  await frame(window, 15, 'project-list.png');
  await js(window, `(${select}).click()`);
  await waitFor(() => js(window, "location.pathname.includes('31fb6475-cb42-4e02-82b2-11803209be01') && !!document.querySelector('.react-flow__node')"), 'original canvas is open');
  await delay(300);
  await frame(window, 15, 'reopened-canvas.png');
  window.webContents.reload();
  await waitFor(() => js(window, "location.pathname.includes('31fb6475-cb42-4e02-82b2-11803209be01') && !!document.querySelector('.react-flow__node') && !!document.querySelector('.cw-save-status i.saved')"), 'canvas restored after reload');
  assert.ok(execFileSync(join(runtime, 'bin/opendirector'), ['project', 'list'], { encoding: 'utf8' }).includes('A Legacy canvas'));
  assert.ok(existsSync(join(home, 'Library/Application Support/OpenDirector/workspace/projects/A Legacy canvas/project.json')));
  await delay(250);
  await frame(window, 15, 'after-reload.png');
  console.log('PASS: startup detection, Later, menu reopening, bilingual wizard, pause, resume, project list, real canvas reload and CLI discovery');
  app.quit();
}

void import(join(base, 'source/apps/desktop/src/main.mjs')).then(() => app.whenReady()).then(run).catch(error => {
  console.error(error);
  app.quit();
  setTimeout(() => app.exit(1), 2500).unref();
  process.exitCode = 1;
});
