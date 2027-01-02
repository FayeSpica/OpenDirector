import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, stat, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
const { createDeliveryEvidence } = await import(new URL("../../browser/support/delivery-evidence.mjs", import.meta.url).href);

test("delivery evidence isolates concurrent runs from a planted shared-directory symlink", async (t) => {
  const parent = await mkdtemp(join(tmpdir(), "delivery-evidence-test-"));
  t.after(() => rm(parent, { recursive: true, force: true }));
  const victim = join(parent, "existing");
  await mkdir(victim);
  const target = join(victim, "results.json");
  await writeFile(target, "unchanged");
  await symlink(victim, join(parent, "opendirector-minimax-delivery-evidence"), process.platform === "win32" ? "junction" : "dir");
  const directories = await Promise.all([createDeliveryEvidence(parent), createDeliveryEvidence(parent)]);
  assert.notEqual(directories[0], directories[1]);
  for (const directory of directories) {
    assert.equal((await stat(directory)).isDirectory(), true);
    if (process.platform !== "win32") assert.equal((await stat(directory)).mode & 0o777, 0o700);
    await writeFile(join(directory, "results.json"), "new evidence");
  }
  assert.equal(await readFile(target, "utf8"), "unchanged");
});
