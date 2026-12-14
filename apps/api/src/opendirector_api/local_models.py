from uuid import UUID

from fastapi import APIRouter
from pydantic import BaseModel, ConfigDict, Field

from opendirector.application.providers.local_engines import LocalEngines
from opendirector.application.providers.local_models import LocalModels


class DeploymentInput(BaseModel):
    model_config = ConfigDict(extra='forbid')
    recipeId: str = Field(min_length=1, max_length=100)


def local_model_routes(service: LocalModels, engines: LocalEngines) -> APIRouter:
    router = APIRouter(prefix='/api/local-models')

    @router.get('/catalog')
    async def catalog() -> dict[str, object]:
        return engines.library()

    @router.get('/recipes/{recipe_id}')
    async def deployment(recipe_id: str) -> dict[str, object]:
        return {'deployment': await engines.deployment(recipe_id)}

    @router.get('')
    async def status():
        return service.status()

    @router.post('', status_code=202)
    async def deploy(value: DeploymentInput):
        return dict(await service.deploy(value.recipeId))

    @router.post('/{deployment_id}/start', status_code=202)
    async def start(deployment_id: UUID):
        return dict(await service.start_deployment(str(deployment_id)))

    @router.post('/{deployment_id}/stop', status_code=204)
    async def stop(deployment_id: UUID):
        await service.stop(str(deployment_id))

    @router.delete('/{deployment_id}', status_code=204)
    async def remove(deployment_id: UUID):
        await service.remove(str(deployment_id))

    return router
