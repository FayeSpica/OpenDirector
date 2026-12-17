import { createHash, randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { mkdir, open, readFile, realpath, rename, writeFile } from 'node:fs/promises';
import { basename, extname, join } from 'node:path';

const blockSize = 1024 * 1024;
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
const validId = id => typeof id === 'string' && uuid.test(id);
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const stamp = stat => [stat.dev, stat.ino, stat.size, stat.mtimeNs, stat.ctimeNs].join(':');

async function withFile(path, run) {
  if (await realpath(path) !== path) throw Error();
  const file = await open(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
  try {
    const stat = await file.stat({ bigint: true });
    if (!stat.isFile() || !stat.size || stat.size > BigInt(Number.MAX_SAFE_INTEGER)) throw Error();
    return await run(file, Number(stat.size), stamp(stat));
  } finally {
    await file.close();
  }
}

async function hasVideoTrack(file, size) {
  let remaining = 4096;
  async function scan(start, end, level) {
    const header = Buffer.alloc(20);
    for (let offset = start; offset + 8 <= end; ) {
      if (--remaining < 0) return false;
      const { bytesRead } = await file.read(header, 0, 20, offset);
      if (bytesRead < 8) return false;
      let length = header.readUInt32BE(0) || end - offset;
      const type = header.toString('latin1', 4, 8);
      const prefix = length === 1 ? 16 : 8;
      if (prefix === 16) {
        if (bytesRead < 16) return false;
        length = Number(header.readBigUInt64BE(8));
      }
      if (length < prefix || offset + length > end) return false;
      if (type === ['moov', 'trak', 'mdia', 'hdlr'][level]) {
        if (level === 3) {
          if (length < prefix + 12) return false;
          const handler = Buffer.alloc(4);
          await file.read(handler, 0, 4, offset + prefix + 8);
          return handler.toString('latin1') === 'vide';
        }
        if (await scan(offset + prefix, offset + length, level + 1)) return true;
      }
      offset += length;
    }
    return false;
  }
  return scan(0, size, 0);
}

async function block(file, size, index) {
  const offset = index * blockSize;
  const bytes = Buffer.alloc(Math.min(blockSize, size - offset));
  for (let n = 0; n < bytes.length;) {
    const { bytesRead } = await file.read(bytes, n, bytes.length - n, offset + n);
    if (!bytesRead) throw Error();
    n += bytesRead;
  }
  return bytes;
}

function interval(range, size) {
  if (!range) return [0, size - 1];
  const match = /^bytes=(\d*)-(\d*)$/.exec(range);
  if (!match || !(match[1] || match[2])) return;
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(size - 1, Number(match[2])) : size - 1;
  if (start <= end) return [start, end];
}

export function linkedVideos(directory, choose) {
  const tickets = new Map();
  const key = ({ projectId, assetId }) => join(directory, projectId + '-' + assetId + '.json');
  const valid = ref => validId(ref?.projectId) && validId(ref.assetId)
    && typeof ref.fingerprint === 'string' && /^sha256:[0-9a-f]{64}$/.test(ref.fingerprint);
  let busy = false;
  return {
    async pick(projectId, previous) {
      if (busy || !validId(projectId) || (previous && (!valid(previous) || previous.projectId !== projectId))) return 'failed';
      busy = true;
      try {
        const selected = await choose();
        if (!selected) return null;
        if (extname(selected).toLowerCase() !== '.mp4') return 'failed';
        if (previous) {
          const current = await readFile(key(previous), 'utf8').catch(error => {
            if (error.code !== 'ENOENT') throw error;
          });
          if (current && JSON.parse(current).fingerprint !== previous.fingerprint) return 'changed';
        }
        const path = await realpath(selected);
        const binding = await withFile(path, async (file, size, signature) => {
          if (!await hasVideoTrack(file, size)) throw Error();
          const hash = createHash('sha256');
          const blocks = [];
          for (let i = 0; i * blockSize < size; i++) {
            const bytes = await block(file, size, i);
            if (!i && bytes.toString('latin1', 4, 8) !== 'ftyp') throw Error();
            hash.update(bytes);
            blocks.push(digest(bytes));
          }
          if (stamp(await file.stat({ bigint: true })) !== signature) throw Error();
          return { path, size, signature, blocks, fingerprint: 'sha256:' + hash.digest('hex') };
        });
        if (previous && binding.fingerprint !== previous.fingerprint) return 'changed';
        const ref = { projectId, assetId: previous?.assetId ?? randomUUID(),
          fingerprint: binding.fingerprint, size: binding.size, name: basename(selected) };
        await mkdir(directory, { recursive: true, mode: 0o700 });
        const tmp = key(ref) + '.' + randomUUID();
        await writeFile(tmp, JSON.stringify(binding), { flag: 'wx', mode: 0o600 });
        await rename(tmp, key(ref));
        return ref;
      } catch { return 'failed'; }
      finally { busy = false; }
    },
    async preview(ref) {
      if (!valid(ref)) return 'offline';
      try {
        const binding = JSON.parse(await readFile(key(ref), 'utf8'));
        if (binding.fingerprint !== ref.fingerprint) return 'changed';
        const same = await withFile(binding.path, (_, size, signature) =>
          size === binding.size && signature === binding.signature);
        if (!same) return 'changed';
        const ticket = randomUUID();
        tickets.set(ticket, binding);
        return 'opendirector://app/linked-video/' + ticket;
      } catch { return 'offline'; }
    },
    async check(url) {
      const binding = typeof url === 'string' && tickets.get(url.split('/').pop());
      if (!binding) return 'offline';
      try {
        return await withFile(binding.path, (_, size, signature) =>
          size === binding.size && signature === binding.signature ? 'ready' : 'changed');
      } catch { return 'offline'; }
    },
    release(url) {
      if (typeof url === 'string') tickets.delete(url.split('/').pop());
    },
    clear() { tickets.clear(); },
    async serve(request) {
      const ticket = new URL(request.url).pathname.slice('/linked-video/'.length);
      const binding = tickets.get(ticket);
      if (!binding || !['GET', 'HEAD'].includes(request.method)) return new Response(null, { status: 403 });
      const { size, path, signature, blocks } = binding;
      const range = request.headers.get('range');
      const span = interval(range, size);
      if (!span) return new Response(null, { status: 416, headers: { 'Content-Range': 'bytes */' + size } });
      let [position, end] = span;
      const headers = { 'Content-Type': 'video/mp4', 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff', 'Content-Length': String(end - position + 1) };
      if (range) headers['Content-Range'] = `bytes ${position}-${end}/${size}`;
      const body = request.method === 'HEAD' ? null : new ReadableStream({
        async pull(controller) {
          if (request.signal.aborted || !tickets.has(ticket)) throw Error();
          const index = Math.floor(position / blockSize);
          const bytes = await withFile(path, async (file, length, current) => {
            if (length !== size || current !== signature) throw Error();
            return block(file, size, index);
          });
          if (digest(bytes) !== blocks[index] || !tickets.has(ticket)) throw Error();
          const part = bytes.subarray(position % blockSize, end - index * blockSize + 1);
          position += part.length;
          controller.enqueue(part);
          if (position > end) controller.close();
        },
      });
      return new Response(body, { status: range ? 206 : 200, headers });
    },
  };
}
