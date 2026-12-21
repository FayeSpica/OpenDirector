import { connect } from 'node:net'
import { openMacDesktop, launchWindows } from './desktop-launch.js'
import { hostPlatform, installerSources } from './updates.js'
import { homedir, tmpdir } from 'node:os'
import {
  defaultWindowsExe,
  registeredWindowsInstall,
  windowsOwner,
  windowsRunning,
  uninstallWindows,
  startWindows,
  installWindows,
  upgradeWindows,
} from './windows-upgrade.js'
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createReadStream, statSync } from 'node:fs'
import { lstat, mkdir, mkdtemp, readFile, realpath, rm } from 'node:fs/promises'
import { basename, dirname, join, resolve, sep } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { promisify } from 'node:util'

const exec = promisify(execFile)
const app = '/Applications/OpenDirector.app'
const bundle = 'org.opendirector.desktop'
const run = async (tool, args, timeout = 15000) =>
  (await exec('/usr/bin/' + tool, args, { timeout })).stdout.trim()

export async function verifyImage(image, checksum) {
  const hash = createHash('sha256')
  for await (const bytes of createReadStream(image)) hash.update(bytes)
  if (checksum.trim() !== hash.digest('hex') + '  ' + basename(image)) throw Error('desktopVerify')
}

const curl =
  process.platform === 'win32' ? join(process.env.SystemRoot, 'System32/curl.exe') : '/usr/bin/curl'

export function transferProgress(headers, bytes) {
  const response = headers.split(/^HTTP\/[\d.]+ /m).at(-1)
  const total = Number(response.match(/^content-length:\s*(\d+)\s*$/im)?.[1])
  return Number.isSafeInteger(total) && total > 0 && bytes <= total ? { bytes, total } : { bytes }
}

export async function download(url, file, limit, report) {
  if (report) await rm(file, { force: true })
  const transfer = exec(
    curl,
    [
      '-q',
      '--fail',
      '--silent',
      '--location',
      '--max-redirs',
      '4',
      '--proto',
      '=https',
      '--proto-redir',
      '=https',
      '--max-filesize',
      String(limit),
      '--connect-timeout',
      '15',
      '--max-time',
      '600',
      ...(report ? ['--dump-header', '-'] : []),
      '--output',
      file,
      url,
    ],
    { timeout: 610000 },
  )
  if (!report) return transfer
  let headers = ''
  transfer.child.stdout.on('data', (chunk) => {
    headers += chunk
  })
  const sample = () => {
    let bytes
    try {
      bytes = statSync(file).size
    } catch {
      return
    }
    if (bytes != null) report(transferProgress(headers, bytes))
  }
  const timer = setInterval(sample, 400)
  try {
    await transfer
    sample()
  } finally {
    clearInterval(timer)
  }
}

export async function fetchInstaller(dir, version, platform, locale, progress, get = download) {
  const sources = installerSources(version, platform, locale)
  if (!sources.length) throw Error('changed')
  for (const url of sources) {
    const file = join(dir, basename(url))
    progress('desktopDownload')
    try {
      await get(url + '.sha256', file + '.sha256', 1024)
      await get(url, file, 2 ** 31, (data) => progress('desktopDownload', data))
    } catch (error) {
      if (url === sources.at(-1)) throw error
      continue
    }
    progress('desktopVerifyProgress')
    await verifyImage(file, await readFile(file + '.sha256', 'utf8'))
    return file
  }
}

export async function inspectBundle(path, version) {
  if (!(await lstat(path)).isDirectory() || (await realpath(path)) !== path) throw Error('desktopVerify')
  const plist = join(path, 'Contents/Info.plist')
  for (const [key, expected] of Object.entries({
    CFBundleShortVersionString: version,
    CFBundleIdentifier: bundle,
    CFBundleExecutable: 'OpenDirector',
  })) {
    if (key === 'CFBundleShortVersionString' && version === undefined) continue
    if ((await run('plutil', ['-extract', key, 'raw', '-o', '-', plist])) !== expected)
      throw Error('desktopVerify')
  }
}

export async function stageImage(image, dir, version) {
  const mount = join(dir, 'mount')
  const staged = join(dir, 'OpenDirector.app')
  await mkdir(mount)
  await run(
    'hdiutil',
    ['attach', image, '-readonly', '-nobrowse', '-noautoopen', '-mountpoint', mount],
    120000,
  )
  try {
    const source = join(mount, 'OpenDirector.app')
    await inspectBundle(source, version)
    await run('ditto', [source, staged], 180000)
  } finally {
    await run('hdiutil', ['detach', mount], 30000)
  }
  await inspectBundle(staged, version)
  await run('codesign', ['--verify', '--deep', '--strict', staged], 120000)
  return staged
}

const jxa = (script, ...args) => run('osascript', ['-l', 'JavaScript', '-e', script, ...args])
const RENAME_EXCL = 4
export const swapBundles = (left, right) => moveBundle(left, right, 2)
async function moveBundle(left, right, flags) {
  await jxa(
    `ObjC.bindFunction('renamex_np', ['int', ['char *', 'char *', 'int']])
    function run(args) {
      if ($.renamex_np(args[0], args[1], +args[2]) !== 0) throw Error('swap')
    }`,
    left,
    right,
    String(flags),
  )
}

export async function runningApp(path, id, quitPid = 0) {
  const result = await jxa(
    `ObjC.import('AppKit')
    function run(args) {
      const apps = ObjC.unwrap($.NSRunningApplication.runningApplicationsWithBundleIdentifier(args[1]))
      if (!apps.length) return '0'
      const item = apps[0]
      if (apps.length !== 1 || ObjC.unwrap(item.bundleURL.path) !== args[0]) throw Error('changed')
      const pid = item.processIdentifier
      if (+args[2] && (+args[2] !== pid || !item.terminate)) throw Error('quit')
      return String(pid)
    }`,
    path,
    id,
    String(quitPid),
  )
  if (!/^\d+$/.test(result)) throw Error('changed')
  return Number(result)
}

async function macOwner(target, path = app) {
  const pid = await runningApp(path, bundle)
  const {
    pid: child,
    url,
    mode,
  } = JSON.parse(await readFile(join(target.workspace, '.opendirector/server.json'), 'utf8'))
  if (mode !== 'desktop' || !pid || !Number.isSafeInteger(child) || child <= 1 || url !== target.url)
    throw Error('changed')
  const { stdout } = await exec('/bin/ps', ['-ww', '-p', String(child), '-o', 'ppid=,command='], {
    timeout: 5000,
  })
  if (!stdout.trim().startsWith(pid + ' ') || !/ -m opendirector_api\.desktop( |$)/.test(stdout.trim()))
    throw Error('changed')
  const port = new URL(url).port
  const listeners = await exec(
    '/usr/sbin/lsof',
    ['-nP', '-a', '-p', String(child), '-iTCP:' + port, '-sTCP:LISTEN', '-Fn'],
    { timeout: 5000 },
  )
  if (!listeners.stdout.split('\n').includes('n127.0.0.1:' + port)) throw Error('changed')
  const started = await exec('/bin/ps', ['-p', pid + ',' + child, '-o', 'pid=,lstart='], { timeout: 5000 })
  if (started.stdout.trim().split('\n').length !== 2) throw Error('changed')
  return { pid, child, started: started.stdout }
}

async function fileIdentity(path, directory = false) {
  const stat = await lstat(path, { bigint: true })
  if (!(directory ? stat.isDirectory() : stat.isFile()) || (await realpath(path)) !== path)
    throw Error('changed')
  return [stat.dev, stat.ino, stat.size, stat.ctimeNs].map(String)
}

const windows = process.platform === 'win32'

async function nativeDesktop(target) {
  if (!hostPlatform()) return null
  const install = await installedDesktop()
  if (!install) return undefined
  const { exe } = install
  let owner, files
  if (windows) {
    if (!install.uninstaller || !install.version) return null
    files = await Promise.all([fileIdentity(exe), fileIdentity(install.uninstaller)])
    if (target) {
      owner = await windowsOwner(target)
      if (owner.exe.toLowerCase() !== exe.toLowerCase() || install.version !== target.version) return null
    } else if (await windowsRunning(exe)) return null
  } else {
    await inspectBundle(exe, target?.version)
    files = await Promise.all([
      fileIdentity(exe, true),
      fileIdentity(join(exe, 'Contents/MacOS/OpenDirector')),
      fileIdentity(join(exe, 'Contents/Info.plist')),
    ])
    if (target) owner = await macOwner(target, exe)
    else {
      if (await runningApp(exe, bundle)) return null
      const processes = await exec('/bin/ps', ['-axww', '-o', 'comm='], { timeout: 5000 })
      if (processes.stdout.split('\n').some((path) => path.startsWith(exe + '/'))) return null
    }
  }
  const id = createHash('sha256')
    .update(JSON.stringify([install, files, owner, target?.workspace, target?.url, target?.version]))
    .digest('hex')
  return { state: owner ? 'running' : 'stopped', id, install, owner }
}

export async function desktopState(target, inspect = nativeDesktop) {
  const snapshot = await inspect(target).catch(() => null)
  const state = target
    ? 'found'
    : snapshot
      ? 'desktopStopped'
      : snapshot === undefined
        ? 'uninstalled'
        : 'missing'
  return {
    desktopState: state,
    desktopControl: snapshot ? { state: snapshot.state, id: snapshot.id } : null,
    desktopCanUpgrade: Boolean(
      target?.installer && snapshot?.state === 'running' && (windows || snapshot.install.exe === app),
    ),
  }
}

function alive(pid) {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    if (error.code === 'ESRCH') return false
    throw error
  }
}

function listening(url) {
  return new Promise((resolve, reject) => {
    const socket = connect({ host: '127.0.0.1', port: Number(new URL(url).port) })
    socket.setTimeout(1000, () => socket.destroy(Error('timeout')))
    socket.once('error', (error) => (error.code === 'ECONNREFUSED' ? resolve(false) : reject(error)))
    socket.once('connect', () => {
      socket.destroy()
      resolve(true)
    })
  })
}

async function requestQuit({ install, owner }) {
  if (windows) return launchWindows(install.exe, undefined, owner)
  await runningApp(install.exe, bundle, owner.pid)
}

export async function stopDesktop(
  target,
  id,
  ops = { nativeDesktop, requestQuit, alive, listening, delay, windows },
) {
  const snapshot = await ops.nativeDesktop(target).catch(() => null)
  if (!snapshot?.owner || snapshot.id !== id) throw Error('changed')
  const { pid, child } = snapshot.owner
  try {
    await ops.requestQuit(snapshot)
    const deadline = Date.now() + 60000
    while (Date.now() < deadline) {
      if (!ops.alive(pid) && !ops.alive(child) && !(await ops.listening(target.url))) return
      await ops.delay(500)
    }
    if (ops.alive(pid)) throw Error(ops.windows ? 'desktopManualStop' : 'desktopCancelled')
  } catch (error) {
    if (['desktopManualStop', 'desktopCancelled', 'changed'].includes(error.message)) throw error
  }
  throw Error('stopFailed')
}

export async function uninstallDesktop(id, workspace, ops = { nativeDesktop, removeDesktop }) {
  const snapshot = await ops.nativeDesktop().catch(() => null)
  if (snapshot?.state !== 'stopped' || snapshot.id !== id || !workspace) throw Error('changed')
  const { exe } = snapshot.install
  const root = windows ? dirname(exe) : exe
  const data = await realpath(workspace).catch((error) => {
    if (error.code !== 'ENOENT') throw error
    return resolve(workspace)
  })
  if (
    [data, resolve(workspace)].some((path) =>
      (path + sep).toLowerCase().startsWith((root + sep).toLowerCase()),
    )
  )
    throw Error('changed')
  return ops.removeDesktop(snapshot.install)
}

async function removeDesktop(install) {
  if (windows) return uninstallWindows(install)
  await jxa(
    `ObjC.import('Foundation')
    function run(args) {
      ObjC.import('AppKit')
      if (ObjC.unwrap($.NSRunningApplication.runningApplicationsWithBundleIdentifier(args[1])).length) throw Error('changed')
      if (!$.NSFileManager.defaultManager.trashItemAtURLResultingItemURLError($.NSURL.fileURLWithPath(args[0]), null, null))
        throw Error('uninstallFailed')
    }`,
    install.exe,
    bundle,
  )
}

export async function upgradeDesktop(input, current, progress) {
  const target = await current()
  if (
    !target?.installer ||
    !input ||
    target.platform !== hostPlatform() ||
    target.installer !== installerSources(target.update, target.platform, 'en-US')[0] ||
    target.url !== input?.url ||
    target.version !== input.version ||
    target.update !== input.update
  )
    throw Error('changed')
  const prepare = (dir, version) => fetchInstaller(dir, version, target.platform, input.locale, progress)
  if (process.platform === 'win32') return upgradeWindows(target, current, progress, prepare)
  await inspectBundle(app, target.version)
  const original = await lstat(app)
  const control = await nativeDesktop(target)
  if (!control) throw Error('changed')
  const dir = await mkdtemp(join(dirname(app), '.opendirector-update-')).catch(() => {
    throw Error('desktopPermission')
  })
  let keep = false
  let quit = false
  const open = () => startDesktop(app)
  try {
    const image = await prepare(dir, target.update)
    const staged = await stageImage(image, dir, target.update)
    const fresh = await current()
    if (
      fresh?.installer !== target.installer ||
      fresh.workspace !== target.workspace ||
      fresh.version !== target.version ||
      fresh.url !== target.url
    )
      throw Error('changed')
    progress('desktopQuit')
    await stopDesktop(target, control.id)
    quit = true
    await inspectBundle(app, target.version)
    const atQuit = await lstat(app)
    if (original.dev !== atQuit.dev || original.ino !== atQuit.ino || (await runningApp(app, bundle))) {
      quit = false
      throw Error('changed')
    }
    progress('desktopRestart')
    await swapBundles(app, staged)
    keep = true
    quit = false
    try {
      await open()
      const deadline = Date.now() + 90000
      while (Date.now() < deadline) {
        await delay(1000)
        const next = await current()
        if (
          next?.workspace === target.workspace &&
          next.version === target.update &&
          (await macOwner(next))
        ) {
          keep = false
          return
        }
      }
    } catch {}
    if (await runningApp(app, bundle)) throw Error('desktopUnconfirmed')
    await inspectBundle(staged, target.version)
    await inspectBundle(app, target.update)
    await swapBundles(app, staged)
    keep = false
    await open()
    throw Error('desktopRestored')
  } finally {
    if (quit) await open().catch(() => {})
    if (!keep) await cleanupStage(dir)
  }
}

async function cleanupStage(dir) {
  const mount = await lstat(join(dir, 'mount')).catch(() => null)
  if (!mount || mount.dev === (await lstat(dir)).dev)
    await rm(dir, { recursive: true, force: true }).catch(() => {})
}

async function installedDesktop() {
  const paths =
    process.platform === 'win32'
      ? [defaultWindowsExe()]
      : [app, join(homedir(), 'Applications/OpenDirector.app')]
  let found
  for (const path of paths) {
    try {
      const item = await lstat(path)
      if (found || !(windows ? item.isFile() : item.isDirectory())) throw Error('desktopVerify')
      found = { exe: path }
    } catch (error) {
      if (error.code !== 'ENOENT') throw error
    }
  }
  if (!windows) return found
  const registered = await registeredWindowsInstall()
  if (found && registered?.exe.toLowerCase() !== found.exe.toLowerCase()) throw Error('changed')
  return registered
}

export async function latestDesktopVersion(platform, request = exec) {
  const releases = 'https://github.com/ThinkFlowLab/OpenDirector/releases/'
  const { stdout: location } = await request(
    curl,
    [
      '-q',
      '--fail',
      '--silent',
      '--head',
      '--max-time',
      '12',
      '--output',
      process.platform === 'win32' ? 'NUL' : '/dev/null',
      '--write-out',
      '%{redirect_url}',
      releases + 'latest',
    ],
    { timeout: 15000 },
  )
  const prefix = releases + 'tag/v'
  const version = location?.startsWith(prefix) && location.slice(prefix.length)
  if (!installerSources(version, platform, 'en-US').length) throw Error('desktopVerify')
  return version
}

async function installDesktop(locale, progress) {
  const platform = hostPlatform()
  if (!platform) throw Error('changed')
  const windows = process.platform === 'win32'
  const dir = await mkdtemp(join(windows ? tmpdir() : dirname(app), '.opendirector-install-')).catch(() => {
    throw Error(windows ? 'desktopInstallFailed' : 'desktopPermission')
  })
  try {
    progress('desktopDownload')
    const version = await latestDesktopVersion(platform)
    const file = await fetchInstaller(dir, version, platform, locale, progress)
    progress('desktopInstalling')
    if (await installedDesktop()) throw Error('changed')
    if (windows) return await installWindows(file)
    const staged = await stageImage(file, dir, version)
    await moveBundle(staged, app, RENAME_EXCL)
  } finally {
    await cleanupStage(dir)
  }
}

async function startDesktop(path) {
  if (process.platform === 'win32') return startWindows(path)
  await inspectBundle(path)
  if (!(await runningApp(path, bundle))) await openMacDesktop(path)
}

export async function ensureDesktop(
  action,
  locale,
  progress,
  detect,
  ops = {
    installedDesktop: async () => (await installedDesktop())?.exe,
    installDesktop,
    startDesktop,
    delay,
    verify: nativeDesktop,
  },
) {
  const ready = await detect()
  if (ready) return ready
  let failure = 'desktopInstallFailed'
  try {
    let path = await ops.installedDesktop()
    if (!path) {
      if (action !== 'installDesktop') throw Error('changed')
      await ops.installDesktop(locale, progress)
      path = await ops.installedDesktop()
      if (!path) throw Error(failure)
    }
    failure = 'desktopStartFailed'
    progress('desktopStarting')
    await ops.startDesktop(path)
    const deadline = Date.now() + 90000
    while (Date.now() < deadline) {
      const target = await detect()
      if (target) {
        const live = await ops.verify(target)
        if (live?.state !== 'running' || live.install.exe !== path) throw Error('changed')
        return target
      }
      await ops.delay(750)
    }
    throw Error(failure)
  } catch (error) {
    if (['desktopPermission', 'desktopVerify', 'changed'].includes(error.message)) throw error
    throw Error(failure)
  }
}
