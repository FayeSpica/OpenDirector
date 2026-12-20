/** Real MP4 render through the app's own pipeline: WebCodecs, software AAC, muxing.
 * Runs in an isolated browser against the dev server; no model calls.
 * Set PLAYWRIGHT_MODULE, CHROMIUM_PATH and CREATION_WEB_URL when needed.
 */
import assert from "node:assert/strict";
import { renderFixture } from "./mp4_fixture.mjs";

try {
  const result = await renderFixture();
  assert.equal(result.type, "video/mp4", "render must produce an MP4 blob");
  assert.ok(result.ftyp, "the MP4 must start with an ftyp box");
  assert.ok(result.bytes > 5000, `unexpected size ${result.bytes}`);
  assert.equal(result.progressLast, 1, "progress must reach 1");
  assert.equal(
    result.cancelled,
    "AbortError",
    "an aborted render must reject instead of resolving",
  );
  console.log(JSON.stringify({ passed: true, ...result }));
} catch (error) {
  console.log(JSON.stringify({ passed: false, message: String(error).slice(0, 600) }));
  process.exitCode = 1;
}
