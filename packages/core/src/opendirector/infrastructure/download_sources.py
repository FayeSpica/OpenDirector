import asyncio
from dataclasses import dataclass
import json
from pathlib import Path
import re
from tempfile import TemporaryDirectory
import time
import tomllib
from urllib.parse import urlsplit

import httpx


DEFAULTS = Path(__file__).parents[1] / 'domain' / 'download-sources.toml'
ORIGINS = {
    'pypi': 'https://files.pythonhosted.org/packages/',
    'torch-mac': 'https://download-r2.pytorch.org/whl/nightly/cpu/',
}


@dataclass(frozen=True)
class Policy:
    mode: str
    mirrors: dict[str, list[str]]
    timeout: float
    cooldown: int


def mirrors_for(values):
    if not isinstance(values, list) or len(values) > 8:
        raise ValueError
    for url in values:
        if not isinstance(url, str) or not re.fullmatch(r'https://[a-zA-Z0-9.-]+(?::[0-9]+)?/[a-zA-Z0-9._/-]*', url):
            raise ValueError
        if not url.endswith('/') or '..' in url or urlsplit(url).port == 0 or len(url) > 512:
            raise ValueError
    return list(dict.fromkeys(values))


def policy_for(root: Path) -> Policy:
    defaults = tomllib.loads(DEFAULTS.read_text(encoding='utf-8'))
    path = root / DEFAULTS.name
    user = tomllib.loads(path.read_text(encoding='utf-8')) if path.exists() else {}
    version = user.get('version', 1)
    if user.keys() - {'version', 'policy', 'sources'} or type(version) is not int or version != 1:
        raise ValueError
    policy = defaults['policy']
    options = user.get('policy', {})
    sources = user.get('sources', {})
    if not isinstance(options, dict) or options.keys() - policy.keys():
        raise ValueError
    if not isinstance(sources, dict) or sources.keys() - ORIGINS.keys():
        raise ValueError
    policy.update(options)
    mode = policy['mode']
    if mode not in ('auto', 'prefer-mirrors', 'official-only', 'custom'):
        raise ValueError
    timeout, cooldown = policy['probe_timeout_ms'], policy['cooldown_seconds']
    if type(timeout) is not int or not 100 <= timeout <= 15000 or type(cooldown) is not int or not 0 <= cooldown <= 86400:
        raise ValueError
    mirrors = {}
    for name in ORIGINS:
        source = sources.get(name, {} if mode == 'custom' else defaults['sources'][name])
        if not isinstance(source, dict) or source.keys() - {'mirrors'}:
            raise ValueError
        mirrors[name] = mirrors_for(source.get('mirrors', [])) if mode != 'official-only' else []
    return Policy(mode, mirrors, timeout / 1000, cooldown)


def locked_files(lock: str) -> dict[str, list[str]]:
    files = {}
    for package in tomllib.loads(lock)['package']:
        for item in [*package.get('wheels', []), package.get('sdist', {})]:
            if not re.fullmatch('sha256:[0-9a-f]{64}', item.get('hash', '')):
                continue
            url = item.get('url', '')
            for name, origin in ORIGINS.items():
                if url.startswith(origin):
                    files.setdefault(name, []).append(url)
    return files


def routed_lock(lock, files, routes):
    replacements = {url: prefix + url[len(ORIGINS[name]):]
                    for name, prefix in routes.items() for url in files[name]}
    return re.sub(r'"https://[^"]+"', lambda m: '"' + replacements.get(m[0][1:-1], m[0][1:-1]) + '"', lock)


async def probe(client, url, timeout):
    start = time.monotonic()
    try:
        async with asyncio.timeout(timeout):
            async with client.stream('GET', url, headers={'Range': 'bytes=0-3'}) as response:
                if response.status_code in (200, 206):
                    async for chunk in response.aiter_bytes(4):
                        if chunk == b'PK\x03\x04':
                            return time.monotonic() - start
                        break
    except (TimeoutError, httpx.HTTPError, httpx.InvalidURL):
        pass
    return None


async def ranked_sources(name, urls, policy, health):
    origin = ORIGINS[name]
    candidates = [p for p in policy.mirrors[name] if p != origin and health.get(p, 0) <= time.time()]
    wheel = next((url for url in urls if url.endswith('.whl')), None)
    if not candidates or not wheel:
        return [origin]
    if policy.mode == 'auto':
        candidates.append(origin)
    async with httpx.AsyncClient(follow_redirects=False, limits=httpx.Limits(max_connections=2)) as client:
        timings = await asyncio.gather(*(probe(client, p + wheel[len(origin):], policy.timeout) for p in candidates))
    ranked = sorted((delay, p) for p, delay in zip(candidates, timings) if delay is not None)
    choices = [p for _, p in ranked]
    if origin not in choices:
        choices.append(origin)
    return choices


def read_health(path: Path):
    try:
        data = json.loads(path.read_text(encoding='utf-8'))
        cooldowns = {k: v for k, v in data['cooldowns'].items()
                     if type(v) in (float, int) and time.time() < v <= time.time() + 86400}
        return cooldowns, data.get('torch-mac')
    except (OSError, ValueError, AttributeError, TypeError, KeyError, RecursionError):
        return {}, None


def write_project(project, temp, lock, files, routes):
    if all(prefix == ORIGINS[name] for name, prefix in routes.items()):
        return project
    (temp / 'pyproject.toml').write_bytes((project / 'pyproject.toml').read_bytes())
    (temp / 'uv.lock').write_text(routed_lock(lock, files, routes), encoding='utf-8')
    return temp


def record_health(save, path, cooldowns, torch):
    try:
        save(path, {'cooldowns': cooldowns, 'torch-mac': torch})
    except OSError:
        pass


def log_tail(log, offset):
    if not log.exists():
        return b''
    with log.open('rb') as stream:
        stream.seek(max(offset, log.stat().st_size - 16384))
        return stream.read()


async def sync_runtime(root, project, install, save):
    log = root / 'logs' / 'runtime.log'
    try:
        policy = policy_for(root)
    except (OSError, ValueError, RecursionError):
        with log.open('ab') as stream:
            stream.write(b'download-sources.toml: invalid configuration, using original URLs\n')
        policy = Policy('official-only', {name: [] for name in ORIGINS}, 3, 0)
    lock = (project / 'uv.lock').read_text(encoding='utf-8')
    files = locked_files(lock)
    health_path = root / 'source-health.json'
    health, last = read_health(health_path)
    with TemporaryDirectory(dir=root) as directory:
        temp = Path(directory)
        cached = {}
        if 'torch-mac' in files and last in policy.mirrors['torch-mac']:
            cached['torch-mac'] = last
        offset = log.stat().st_size if log.exists() else 0
        try:
            await install(write_project(project, temp, lock, files, cached), True)
            return
        except RuntimeError:
            error = log_tail(log, offset).lower()
            if b'offline mode' not in error and b'--offline' not in error and b'network connectivity is disabled' not in error:
                raise
        choices = {name: await ranked_sources(name, urls, policy, health) for name, urls in files.items()}
        while True:
            routes = {name: queue[0] for name, queue in choices.items()}
            selected = write_project(project, temp, lock, files, routes)
            with log.open('ab') as stream:
                hosts = {k: urlsplit(v).hostname for k, v in routes.items()}
                stream.write(f'\ndownload-sources: {hosts}\n'.encode())
                offset = stream.tell()
            try:
                await install(selected, False)
                record_health(save, health_path, health, routes.get('torch-mac', last))
                return
            except RuntimeError:
                error = log_tail(log, offset)
                failed = next((name for name, prefix in routes.items() if prefix.encode() in error), None)
                if failed is None or len(choices[failed]) < 2:
                    raise
                prefix = choices[failed].pop(0)
                if prefix != ORIGINS[failed] and not re.search(rb'\b404\b', error):
                    health[prefix] = time.time() + policy.cooldown
                    record_health(save, health_path, health, last)
