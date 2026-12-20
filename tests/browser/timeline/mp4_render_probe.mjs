/** Real MP4 render plus container verification: WebCodecs, software AAC, muxing, ffprobe.
 * Like mp4_export.mjs it renders through the app's own pipeline, but the bytes are
 * handed to Node, written to disk and probed with ffprobe so duration, streams and
 * frame count are checked on the actual file, not only on the in-memory blob.
 * Set PLAYWRIGHT_MODULE, CHROMIUM_PATH and CREATION_WEB_URL when needed.
 * Requires ffmpeg/ffprobe on PATH.
 */
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { renderFixture } from "./mp4_fixture.mjs";

const execFileAsync = promisify(execFile);
const tempDir = process.env.RENDER_PROBE_OUTPUT
  ? null
  : await fs.mkdtemp(path.join(os.tmpdir(), "opendirector-render-probe-"));
const output = process.env.RENDER_PROBE_OUTPUT ?? path.join(tempDir, "probe.mp4");

try {
  const result = await renderFixture({ probe: true });
  assert.equal(result.progressLast, 1, "progress must reach 1");
  await fs.writeFile(output, Buffer.from(result.base64, "base64"));
  const { stdout } = await execFileAsync("ffprobe", [
    "-v", "error",
    "-print_format", "json",
    "-show_format", "-show_streams",
    output,
  ]);
  const probe = JSON.parse(stdout);
  const video = probe.streams.find((stream) => stream.codec_type === "video");
  const audio = probe.streams.find((stream) => stream.codec_type === "audio");
  assert.ok(video, "file must contain a video stream");
  assert.ok(audio, "file must contain an audio stream");
  const duration = Number(probe.format.duration);
  const frames = Number(video.nb_frames);
  assert.ok(
    Math.abs(duration - 2) <= 0.3,
    `duration must be ~2 s, got ${duration}`,
  );
  assert.equal(video.codec_name, "h264", "video codec must be h264");
  assert.equal(video.width, 640, "render width must be 640");
  assert.equal(video.height, 360, "render height must be 360");
  assert.ok(
    Math.abs(frames - 48) <= 2,
    `frame count must be ~48 at 24 fps / 2 s, got ${frames}`,
  );
  assert.equal(audio.codec_name, "aac", "audio codec must be aac");
  assert.equal(Number(audio.sample_rate), 48000, "audio sample rate must be 48000");
  const stat = await fs.stat(output);
  assert.ok(stat.size > 5000, `unexpected file size ${stat.size}`);
  console.log(
    JSON.stringify({
      passed: true,
      output,
      bytes: stat.size,
      renderMs: result.renderMs,
      duration,
      frames,
      video: { codec: video.codec_name, width: video.width, height: video.height },
      audio: { codec: audio.codec_name, sampleRate: Number(audio.sample_rate) },
    }),
  );
} catch (error) {
  console.log(JSON.stringify({ passed: false, message: String(error).slice(0, 600) }));
  process.exitCode = 1;
}
