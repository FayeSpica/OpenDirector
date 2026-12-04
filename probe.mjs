import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const [path, expectation] = process.argv.slice(2);
const text = readFileSync(path, 'utf8');
const start = text.indexOf('    \x27No other editable project was available for rapid switching\x27);');
const end = text.indexOf('  result.sidebarFinallyOpen', start);
assert.ok(start !== -1 && end > start);
const block = text.slice(text.indexOf('\n', start), end);

async function exercise(delays, replaceCanvas = false) {
  let now = 0;
  let project = 0;
  let pending = null;
  let clicks = 0;
  let switches = 0;
  const canvas = {};
  const otherCanvas = {};
  const button = [0, 1].map(id => ({
    click() {
      clicks += 1;
      if (pending === null) pending = { id, ends: now + (delays[switches] ?? 100) };
    },
    matches() { return id === project; },
  }));
  const document = {
    querySelector(selector) {
      if (selector.includes('.od-sidebar-project-select')) return button[1 - project];
      if (selector === '.react-flow') return replaceCanvas && now >= 1000 ? otherCanvas : canvas;
      if (selector === '.canvas-loading-screen') return null;
      if (selector === '.cw-workspace[aria-busy="false"]') return pending === null ? {} : null;
      throw new Error('Unexpected selector: ' + selector);
    },
  };
  const performance = { now: () => now };
  const requestAnimationFrame = resolve => {
    now += 100;
    if (pending && pending.ends <= now) {
      project = pending.id;
      pending = null;
      switches += 1;
    }
    resolve();
  };
  const window = {
    webContents: { executeJavaScript: source => runInNewContext(source, { performance, document, requestAnimationFrame }) },
  };
  try {
    await runInNewContext('(async () => {' + block + '})()', { performance, window });
    return { now, clicks, switches };
  } catch (error) {
    return { now, clicks, switches, error: error.message };
  }
}
const slow = await exercise([7000]);
if (expectation === 'old') {
  assert.match(slow.error, /did not settle/);
  assert.equal(slow.now, 5000);
  console.log('Baseline rejects a switch that settles in 7 seconds:', slow);
} else {
  assert.deepEqual(slow, { now: 7700, clicks: 40, switches: 8 });
  const stuck = await exercise([Infinity]);
  assert.match(stuck.error, /did not settle/);
  assert.equal(stuck.now, 10000);
  const series = await exercise(Array(8).fill(7000));
  assert.match(series.error, /did not settle|budget/);
  assert.equal(series.now, 40000);
  const replaced = await exercise([7000], true);
  assert.match(replaced.error, /obscured or replaced the canvas/);
  assert.equal(replaced.now, 1000);
  console.log('7-second switch passed; a stuck switch, the 40-second total budget and canvas replacement still fail.');
}
