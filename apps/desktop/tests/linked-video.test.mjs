import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, createHash } from 'node:crypto';
import { mkdtemp, rename, readFile, rm, writeFile, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { linkedVideos } from '../src/linked-video.mjs';

function box(type, payload) {
  const bytes = Buffer.alloc(8 + payload.length);
  bytes.writeUInt32BE(bytes.length);
  bytes.write(type, 4);
  payload.copy(bytes, 8);
  return bytes;
}

function mp4Container(handler) {
  const track = box('hdlr', Buffer.concat([Buffer.alloc(8), Buffer.from(handler)]));
  return Buffer.concat([
    box('ftyp', Buffer.from('isom0000')),
    box('mdat', Buffer.alloc(1024 * 1024 + 13, 47)),
    box('moov', box('trak', box('mdia', track))),
  ]);
}

test('only a picked, matching original plays across restarts and relinks', async t => {
  const root = await mkdtemp(join(tmpdir(), 'od-video-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const original = join(root, 'original.mp4');
  let selected = original;
  const directory = join(root, 'bindings');
  const start = () => linkedVideos(directory, async () => selected);
  const project = randomUUID();
  await writeFile(original, mp4Container('soun'));
  assert.equal(await start().pick(project), 'failed');
  await writeFile(original, mp4Container('vide'));
  const bytes = await readFile(original);
  const first = start();
  const ref = await first.pick(project);
  assert.equal(ref.fingerprint, 'sha256:' + createHash('sha256').update(bytes).digest('hex'));
  assert.equal(JSON.stringify(ref).includes(root), false);
  assert.ok((await readFile(join(directory, project + '-' + ref.assetId + '.json'))).length < 4096);
  const host = start();
  const url = await host.preview(ref);
  assert.equal(await host.check(url), 'ready');
  const get = range => host.serve(new Request(url, { headers: { range } }));
  for (const [range, expected] of [['bytes=2-12', bytes.subarray(2, 13)], ['bytes=-9', bytes.subarray(-9)],
    ['bytes=1048560-', bytes.subarray(1048560)]]) {
    const response = await get(range);
    assert.equal(response.status, 206);
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), expected);
  }
  const head = await host.serve(new Request(url, { method: 'HEAD' }));
  assert.equal(head.headers.get('content-length'), String(bytes.length));
  assert.equal(head.body, null);
  assert.equal((await get('bytes=999999999-')).status, 416);
  assert.equal((await get('bytes=1-3,10-19')).status, 416);
  const controller = new AbortController();
  const stream = await host.serve(new Request(url, { signal: controller.signal }));
  controller.abort();
  await assert.rejects(stream.arrayBuffer());
  assert.equal(await host.preview({ ...ref, projectId: randomUUID() }), 'offline');
  assert.equal(await host.preview({ ...ref, assetId: '../bad' }), 'offline');
  assert.equal((await host.serve(new Request('opendirector://app/linked-video/bad'))).status, 403);
  const moved = join(root, 'moved.mp4');
  await rename(original, moved);
  assert.equal(await host.check(url), 'offline');
  assert.equal(await host.preview(ref), 'offline');
  await assert.rejects(async () => (await get('bytes=0-')).arrayBuffer());
  const wrong = Buffer.from(bytes);
  wrong[512] ^= 1;
  await writeFile(original, wrong);
  assert.equal(await host.preview(ref), 'changed');
  assert.equal(await host.pick(project, ref), 'changed');
  selected = null;
  assert.equal(await host.pick(project, ref), null);
  selected = moved;
  assert.equal((await host.pick(project, ref)).assetId, ref.assetId);
  const restored = start();
  const ticket = await restored.preview(ref);
  const response = await restored.serve(new Request(ticket));
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), bytes);
  restored.release(ticket);
  assert.equal((await restored.serve(new Request(ticket))).status, 403);
  await rename(moved, moved + '.old');
  await symlink(original, moved);
  assert.equal(await restored.preview(ref), 'offline');
});
