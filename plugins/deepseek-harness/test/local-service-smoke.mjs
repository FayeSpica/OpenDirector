import assert from 'node:assert/strict'
import { copyFile, mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const home = await mkdtemp(join(tmpdir(), 'dsh local '))
process.env.DSH_HOME = home
process.env.PYTHONIOENCODING = 'cp1252'
const windows = process.platform === 'win32'
process.env[windows ? 'USERPROFILE' : 'HOME'] = home
const bin = join(home, '.local', 'bin')
await mkdir(bin, { recursive: true })
const stub = join(bin, windows ? 'uv.exe' : 'uv')
await copyFile(windows ? join(process.env.SystemRoot, 'System32', 'where.exe') : '/usr/bin/false', stub)
const { apply } = await import(pathToFileURL(resolve(process.argv[2], 'index.js')))
let route, tool
const ctx = {
  inject: (_, register) => register(ctx),
  effect: (register) => register(),
  connection: {
    fetch: {
      register: (handler) => {
        route = handler
      },
    },
  },
  tools: {
    register: (handler) => {
      tool = handler
    },
  },
}
apply(ctx)
async function request(action, input) {
  const url = 'http://localhost/api/dsh-opendirector/target'
  const state = await (await route.fetch(new Request(url))).json()
  if (!action) return state
  const response = await route.fetch(
    new Request(url, {
      method: 'POST',
      headers: { 'X-OD-Connector': state.nonce },
      body: JSON.stringify({ action, input, revision: state.revision }),
    }),
  )
  const result = await response.json()
  console.log(action, response.status, result.error ?? result.connected?.kind ?? 'disconnected')
  assert.equal(response.status, 200, action + ': ' + result.error)
  return result
}
try {
  assert.equal((await request()).installed, false)
  await assert.rejects(request('install'), /missingUv/)
  const failed = await request()
  assert.equal(failed.localError, 'missingUv')
  assert.equal(failed.installed, false)
  await rm(stub)
  console.log('Simulated unavailable uv reported on install and refresh')
  for (const action of ['install', 'local', 'local']) {
    const state = await request(action)
    assert.equal(state.installed, true)
    assert.equal(state.connected.kind, 'local')
    assert.equal(state.localError, undefined)
    const projects = await request('listProjects', state.connected.url)
    assert.deepEqual(projects.projects, [])
    const info = JSON.parse(await tool.execute({}, { signal: AbortSignal.timeout(30000) }))
    assert.equal(info.status, 'connected')
    assert.ok(info.catalog.length)
    assert.equal(process.env.PYTHONIOENCODING, 'cp1252')
    const stopped = await request('stop', state.running)
    assert.equal(stopped.running, null)
    assert.equal(stopped.connected, null)
    console.log(
      action,
      state.connected.version,
      'connected, listed projects, read CLI capabilities and stopped',
    )
  }
} catch (error) {
  try {
    const state = await request()
    console.error('Failure state', {
      installed: state.installed,
      phase: state.phase,
      running: !!state.running,
    })
    if (state.running) await request('stop', state.running)
  } catch (cleanupError) {
    throw new AggregateError([error, cleanupError], 'Smoke and service cleanup failed')
  }
  throw error
}
await rm(home, { recursive: true, force: true, maxRetries: 10 })
