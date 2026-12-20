import { projectLinks } from './projects.js'
import { randomUUID } from 'node:crypto'
import { readFile, mkdtemp, mkdir, writeFile, symlink, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import assert from 'node:assert/strict'
import { address, boundTarget } from './runtime.js'
import { apply } from './index.js'

test('accept HTTPS origins and loopback tunnels only', () => {
  for (const url of [
    'http://remote.test',
    'https://test:password@remote.test',
    'https://remote.test/path',
    'https://remote.test?token=x',
    'file:///tmp/x',
  ])
    assert.throws(() => address(url, true))
  assert.equal(address('http://127.0.0.1:18001'), 'http://127.0.0.1:18001')
  assert.equal(address('https://studio.example.com/', true), 'https://studio.example.com')
})
test('only follow a changed port within the previously selected desktop workspace', () => {
  const saved = { workspace: 'one', kind: 'desktop', url: 'http://127.0.0.1:18000' }
  const fresh = { ...saved, url: 'http://127.0.0.1:18001' }
  assert.equal(boundTarget(saved, fresh), fresh)
  assert.equal(boundTarget(saved, { ...fresh, workspace: 'two' }), null)
  assert.equal(boundTarget(saved, undefined), null)
  const remote = { kind: 'remote', url: 'https://example.com' }
  assert.equal(boundTarget(remote, fresh), remote)
})
test('one generic tool and guarded mutations', async () => {
  const tools = []
  let route
  const ctx = {
    inject: (_, fn) => fn(ctx),
    tools: { register: (t) => tools.push(t) },
    effect: (f) => f(),
    connection: {
      fetch: {
        register: (r) => {
          route = r
        },
      },
    },
  }
  apply(ctx)
  assert.deepEqual(
    tools.map((t) => t.name),
    ['opendirector_connection'],
  )
  const r = await route.fetch(new Request('http://localhost/', { method: 'POST', body: '{}' }))
  assert.equal(r.status, 403)
})

test('navigation keeps only safe links and sorts dated projects first', async () => {
  const entry = { id: randomUUID(), name: 'example', path: '/private' }
  const newer = { ...entry, id: randomUUID(), updatedAt: '2026-04-02T00:00:00Z' }
  const rows = await projectLinks([entry, { ...entry, id: '../invalid' }, newer])
  assert.deepEqual(rows, [
    { id: newer.id, name: newer.name, modified: Date.parse(newer.updatedAt) },
    { id: entry.id, name: entry.name, modified: null },
  ])
})

test('only local workspace project folders get a manifest timestamp', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'od-recent-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const path = join(root, 'projects', 'a')
  await mkdir(path, { recursive: true })
  await writeFile(join(path, 'project.json'), '')
  const alias = join(root, 'projects', 'link')
  await symlink(path, alias)
  const p = { id: randomUUID(), name: 'example', path }
  assert.ok((await projectLinks([p], root))[0].modified > 0)
  assert.equal((await projectLinks([p]))[0].modified, null)
  assert.equal((await projectLinks([p], path))[0].modified, null)
  assert.equal((await projectLinks([{ ...p, path: alias }], root))[0].modified, null)
})

test('switch only after probing, preserve original on failure and reject stale changes', async (t) => {
  const home = await mkdtemp(join(tmpdir(), 'od-switch-'))
  const previous = process.env.DSH_HOME
  process.env.DSH_HOME = home
  t.after(() => rm(home, { recursive: true, force: true }))
  let runtime
  try {
    runtime = await import('./runtime.js?switch-test')
  } finally {
    if (previous === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = previous
  }
  t.mock.method(globalThis, 'fetch', async (url) => {
    if (url.includes('offline.test')) throw Error('offline')
    return Response.json(
      url.endsWith('/api/health')
        ? { status: 'ok' }
        : { info: { title: 'OpenDirector', version: '1' }, installation: 'desktop', current: '1' },
    )
  })
  await runtime.change('remote', 'https://one.test', 0)
  await assert.rejects(runtime.change('remote', 'https://offline.test', 1), /offline/)
  assert.equal((await runtime.status()).connected.url, 'https://one.test')
  await runtime.change('remote', 'https://two.test', 1)
  await assert.rejects(runtime.change('disconnect', null, 1), /changed/)
  assert.equal((await runtime.status()).connected.url, 'https://two.test')
  await runtime.change('disconnect', null, 2)
  const state = await runtime.status()
  assert.equal(state.bound, null)
  assert.equal(state.remoteUrl, 'https://two.test')
})

test('opening the panel restores a valid binding, falls back in order and respects disconnect', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'od-open-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const root = join(dir, 'opendirector-connector')
  const oldHome = process.env.DSH_HOME,
    oldRoot = process.env.OPENDIRECTOR_ROOT
  process.env.DSH_HOME = dir
  process.env.OPENDIRECTOR_ROOT = dir
  t.after(() => {
    for (const [key, value] of Object.entries({ DSH_HOME: oldHome, OPENDIRECTOR_ROOT: oldRoot })) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
  })
  const desktop = 'http://127.0.0.1:18661',
    local = 'http://127.0.0.1:18662',
    remote = 'https://studio.test'
  for (const [folder, mode, url] of [
    [dir, 'desktop', desktop],
    [join(root, 'workspace'), 'api', local],
  ]) {
    await mkdir(join(folder, '.opendirector'), { recursive: true })
    await writeFile(
      join(folder, '.opendirector/server.json'),
      JSON.stringify({
        version: 1,
        mode,
        url,
        workspace: folder,
        pid: process.pid,
        port: Number(new URL(url).port),
      }),
    )
  }
  const live = new Set([desktop, local, remote])
  t.mock.method(globalThis, 'fetch', async (url) => {
    if (!live.has(new URL(url).origin)) throw Error('offline')
    return Response.json(
      url.endsWith('/api/health')
        ? { status: 'ok' }
        : { installation: 'desktop', current: '1', info: { title: 'OpenDirector', version: '1' } },
    )
  })
  const r = await import('./runtime.js?open-test')
  const open = async () => {
    await r.change('auto', undefined, (await r.status()).revision)
    return (await r.status()).connected?.url
  }
  assert.equal((await r.status()).connected, null)
  assert.equal(await open(), desktop)
  await r.change('remote', remote, 1)
  assert.equal(await open(), remote)
  live.delete(remote)
  assert.equal(await open(), desktop)
  live.delete(desktop)
  assert.equal(await open(), local)
  live.delete(local)
  assert.equal(await open(), undefined)
  live.add(remote)
  assert.equal(await open(), remote)
  await r.change('disconnect', null, (await r.status()).revision)
  live.add(desktop)
  assert.equal(await open(), undefined)
})

test('stop refuses a stale or foreign local service record without changing the binding', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'od-stop-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const root = join(dir, 'opendirector-connector')
  const workspace = join(root, 'workspace')
  const folder = join(workspace, '.opendirector')
  await mkdir(folder, { recursive: true })
  const old = process.env.DSH_HOME
  process.env.DSH_HOME = dir
  const r = await import('./runtime.js?stop-test').finally(() => {
    if (old === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = old
  })
  const url = 'http://127.0.0.1:18112'
  const record = { mode: 'api', version: 1, url, port: 18112, pid: process.pid, workspace }
  const file = join(folder, 'server.json')
  const saved = JSON.stringify({ kind: 'local', url })
  await writeFile(join(root, 'connection.json'), saved)
  const kill = t.mock.method(process, 'kill', () => {
    throw Error('unexpected signal')
  })
  for (const candidate of [
    record,
    { ...record, pid: -1 },
    { ...record, workspace: dir },
    { ...record, port: 18113 },
  ]) {
    await writeFile(file, JSON.stringify(candidate))
    if (candidate !== record) assert.equal(r.boundTarget({ kind: 'local' }), undefined)
    await assert.rejects(r.change('stop', { url, pid: candidate.pid }, 0), /stopFailed|changed/)
  }
  await assert.rejects(r.change('stop', { url, pid: 42 }, 0), /changed/)
  assert.equal(kill.mock.callCount(), 0)
  assert.equal(await readFile(join(root, 'connection.json'), 'utf8'), saved)
})

test('managed service always starts at 18000 and advances only on conflicts', async () => {
  const { freePort } = await import('./runtime.js')
  const attempts = []
  const check = async (port) => {
    attempts.push(port)
    if (port < 18003) throw Object.assign(Error('occupied'), { code: 'EADDRINUSE' })
  }
  assert.equal(await freePort(check), 18003)
  assert.deepEqual(attempts, [18000, 18001, 18002, 18003])
  assert.equal(await freePort(async () => {}), 18000)
  await assert.rejects(
    freePort(async () => {
      throw Error('denied')
    }),
    /denied/,
  )
})
