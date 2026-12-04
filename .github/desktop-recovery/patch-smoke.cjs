const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const { copyFileSync, existsSync, mkdtempSync, readFileSync, renameSync, rmSync } = require('node:fs');
const { createRequire } = require('node:module');
const { tmpdir } = require('node:os');
const { dirname, join, resolve } = require('node:path');
const asar = createRequire(resolve('apps/desktop/package.json'))('@electron/asar');

async function patchInstalledTestCopy() {
  const [rawArchive, rawHarness] = process.argv.slice(2);
  assert.ok(rawArchive && rawHarness, 'Expected installed app.asar and the smoke module');
  const archive = resolve(rawArchive);
  const harness = resolve(rawHarness);
  const testPath = 'scripts/smoke-window.mjs';
  assert.ok(!existsSync(archive + '.unpacked'), 'Unexpected unpacked application files');
  const files = asar.listPackage(archive).map(path => path.slice(1).replaceAll('\\', '/'));
  assert.ok(files.includes(testPath), 'Missing installed smoke module');
  const staging = mkdtempSync(join(tmpdir(), 'opendirector-recovery-'));
  const replacement = join(dirname(archive), 'recovery-smoke.asar');
  try {
    asar.extractAll(archive, staging);
    copyFileSync(harness, join(staging, testPath));
    await asar.createPackage(staging, replacement);
    assert.deepEqual(asar.listPackage(replacement).sort(), asar.listPackage(archive).sort());
    for (const path of files) {
      if (asar.statFile(archive, path).files) continue;
      const expected = path === testPath ? readFileSync(harness) : asar.extractFile(archive, path);
      assert.deepEqual(asar.extractFile(replacement, path), expected, path);
    }
    if (process.platform === 'darwin') {
      const hash = createHash('sha256').update(asar.getRawHeader(replacement).headerString).digest('hex');
      const plist = resolve(dirname(archive), '..', 'Info.plist');
      execFileSync('/usr/libexec/private/tmp/opendirector-v017-fork-buildlistBuddy', ['-c', 'Set :ElectronAsarIntegrity:Resources/app.asar:hash ' + hash, plist]);
    }
    renameSync(replacement, archive);
    console.log('Matched every installed ASAR entry except the smoke fixture.');
  } finally {
    rmSync(staging, { recursive: true, force: true });
    rmSync(replacement, { force: true });
  }
}

patchInstalledTestCopy().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
