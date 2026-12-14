import asyncio
from typing import Protocol

from opendirector.application.providers.local_models import LocalModels
from opendirector.domain.providers.local_catalog import Recipe, model_library
from opendirector.domain.providers.local_models import local_error
from opendirector.local_h3 import catalog
from opendirector.local_h3.manager import LocalH3Manager


class Engine(Protocol):
    def recipes(self) -> list[Recipe]: ...

    async def deployment(self, recipe_id: str) -> dict[str, object] | None: ...


class LocalEngines:
    def __init__(self, *engines: Engine) -> None:
        self.engines = engines

    def library(self) -> dict[str, object]:
        return {'models': model_library(recipe for engine in self.engines for recipe in engine.recipes())}

    def resolve(self, recipe_id: str) -> tuple[Engine, Recipe]:
        matches = [(engine, recipe) for engine in self.engines for recipe in engine.recipes()
                   if recipe.id == recipe_id]
        if len(matches) != 1:
            raise local_error('local_model_recipe', 404)
        return matches[0]

    async def deployment(self, recipe_id: str) -> dict[str, object] | None:
        engine, recipe = self.resolve(recipe_id)
        if not recipe.platform_supported:
            return None
        return await engine.deployment(recipe.id)


class OmniEngine:
    def __init__(self, service: LocalModels) -> None:
        self.service = service

    def recipes(self) -> list[Recipe]:
        return [
            Recipe(id=item['id'], model_id=item['modelId'], name=item['name'], kind=item['kind'],
                   engine='vllm-omni', backend='metal', capabilities=(item['operation'],),
                   platform_supported=self.service.device['supported'], download_bytes=item['downloadBytes'],
                   dependencies=tuple(dep['modelId'] for dep in item.get('dependencies', ())),
                   experimental=item['experimental'], reference_audio=item['referenceAudio'])
            for item in self.service.recipes.values()
        ]

    async def deployment(self, recipe_id: str) -> dict[str, object] | None:
        return next((record for record in self.service.deployments()
                     if record['recipeId'] == recipe_id), None)


class ComfyEngine:
    def __init__(self, manager: LocalH3Manager, host: LocalModels) -> None:
        self.manager = manager
        self.device = host.device

    def recipes(self) -> list[Recipe]:
        return [catalog.library_recipe(system=self.device['platform'], arch=self.device['arch'])]

    async def deployment(self, recipe_id: str) -> dict[str, object] | None:
        status = await asyncio.to_thread(self.manager.status)
        capabilities = [key for key, enabled in status['capabilities'].items() if enabled]
        if not capabilities and not status['env_ready'] and not status['weights_bytes']:
            return None
        installed = bool(capabilities and status['env_ready'] and status['source_version'] == catalog.COMFYUI_VERSION)
        return {'id': recipe_id, 'recipeId': recipe_id, 'installed': installed,
                'state': 'running' if status['running'] else 'stopped',
                'capabilities': capabilities, 'totalBytes': status['weights_bytes']}
