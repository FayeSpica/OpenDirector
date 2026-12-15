"""Prepare pinned Linux model snapshots and publish validated MOSS merges."""
import asyncio
from pathlib import Path
import tempfile

from opendirector import local_hardware
from opendirector.domain.providers.local_models import load_catalog, local_error
from opendirector.infrastructure.local_inference import LocalInferenceBackend


MERGE_WORKER = Path(__file__).with_name('merge_moss_cuda.py')


def _complete(backend, recipe):
    return all(backend.inspect_weights(item)[1] for item in (recipe, *recipe.get('dependencies', ())))


def _check_merge_space(backend, recipe, source):
    base = backend.snapshot_directory(source)
    cached = sum(p.stat().st_size for p in base.rglob('*') if p.is_file())
    missing = max(0, source['downloadBytes'] - cached)
    if backend.acceleration(source) == 'missing':
        missing += source['optionalAdapter']['bytes']
    if local_hardware.disk_free_bytes(backend.cache) < recipe['mergedBytes'] + missing + 1024 ** 3:
        raise local_error('local_model_disk')
    return cached == source['downloadBytes'] and (base / 'model_index.json').is_file()


async def _merge(backend, recipe, source, target, on_progress):
    if backend.acceleration(source) == 'missing':
        await backend.download_adapter(source, on_progress, log_id=recipe['id'])
    if local_hardware.disk_free_bytes(target.parent) < recipe['mergedBytes'] + 1024 ** 3:
        raise local_error('local_model_disk')
    await asyncio.to_thread(backend.check_gpu_memory)
    on_progress(dict(phase='merging_adapter', artifact=recipe['modelId'], completed=0, total=252))
    with tempfile.TemporaryDirectory(dir=target.parent) as staging:
        output = Path(staging) / 'merged'
        await backend._run([backend.python, '-I', '-B', MERGE_WORKER, '--model', source['id'],
                            backend.snapshot_directory(source), backend._adapter_path(source), output],
                           log_id=recipe['id'], on_progress=on_progress)
        if not (await asyncio.to_thread(backend.inspect_weights, recipe, output))[1]:
            raise local_error('local_cuda_weights')
        if target.exists() or target.is_symlink():
            await asyncio.to_thread(backend.verify_weights, recipe)
        else:
            output.rename(target)


async def prepare_weights(backend, recipe, revision, on_progress):
    if revision not in (None, recipe['revision']):
        raise local_error('local_cuda_weights')
    target = backend.snapshot_directory(recipe)
    if not await asyncio.to_thread(_complete, backend, recipe):
        merge = 'mergedAdapter' in recipe
        if merge and (target.exists() or target.is_symlink()):
            raise local_error('local_cuda_weights')
        source = next(item for item in load_catalog()['models'] if item['modelId'] == recipe['modelId'])

        def progress(value):
            if merge and 'revision' in value:
                value = {**value, 'revision': recipe['revision']}
            on_progress(value)

        if not merge or not await asyncio.to_thread(_check_merge_space, backend, recipe, source):
            path, actual = await LocalInferenceBackend.download(
                backend, source, source['revision'], progress, log_id=recipe['id'])
            if actual != source['revision'] or Path(path) != backend.snapshot_directory(source).resolve():
                raise local_error('local_cuda_weights')
        if merge:
            await _merge(backend, recipe, source, target, on_progress)
        await asyncio.to_thread(backend.verify_weights, recipe)
    on_progress(dict(phase='finalizing_download', revision=recipe['revision'], totalBytes=recipe['downloadBytes']))
    return str(target), recipe['revision']
