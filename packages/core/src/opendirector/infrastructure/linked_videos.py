from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, ValidationError

from opendirector.domain.creation.base import Fingerprint
from opendirector.domain.projects import ProjectError
from .creation_records import durable_json
from .directories import directory, sync_directory
from .local_projects import child, read_json


class LinkedVideo(BaseModel):
    model_config = ConfigDict(extra='forbid', frozen=True)

    version: Literal[1] = 1
    mode: Literal['linked'] = 'linked'
    access: Literal['read_only'] = 'read_only'
    projectId: UUID
    assetId: UUID
    fingerprint: Fingerprint
    size: int = Field(gt=0, strict=True)


def _folder(project, *, create=False):
    for name in ('extensions', 'linked-media'):
        parent = project
        project = directory(child(parent, name))
        if create and not project.exists():
            project.mkdir()
            sync_directory(parent)
    return project


def _read(folder, project_id, asset_id):
    path = child(folder, f'{asset_id}.json')
    try:
        value = LinkedVideo.model_validate(read_json(path))
    except FileNotFoundError:
        return None
    except (ValidationError, ValueError, OSError):
        raise ProjectError('原位引用记录不可用。', 409, code='storage_unavailable') from None
    if value.projectId != project_id or value.assetId != asset_id:
        raise ProjectError('原位引用记录与工程不符。', 409, code='storage_unavailable')
    return value


class LinkedVideoStorage:
    def stage_linked_video(self, project_id, descriptor, session):
        if descriptor.projectId != project_id:
            raise ProjectError('素材不属于当前工程。', 400, code='invalid_input')
        with self._publication_lock(project_id):
            path, _ = self.verify_session(project_id, session, browser_only=True)
            folder = _folder(path, create=True)
            existing = _read(folder, project_id, descriptor.assetId)
            if existing == descriptor:
                return
            if existing or any(a.id == descriptor.assetId for a in self.snapshot(project_id).assets):
                raise ProjectError('素材标识已使用。', 409, code='command_conflict')
            durable_json(child(folder, f'{descriptor.assetId}.json'), descriptor.model_dump(mode='json'))

    def linked_video(self, project_id, asset_id):
        path, _ = self._published_manifest(project_id)
        return _read(_folder(path), project_id, asset_id)

    def linked_video_ids(self, snapshot, resolved_path=None):
        candidates = [a for a in snapshot.assets if a.kind == 'video' and a.provenance.source == 'manual']
        if not candidates:
            return []
        try:
            folder = _folder(resolved_path or self._published_manifest(snapshot.project.id)[0])
            if not folder.exists():
                return []
        except (ProjectError, OSError):
            return []
        ids = []
        for asset in candidates:
            try:
                link = _read(folder, asset.projectId, asset.id)
            except (ProjectError, OSError):
                continue
            if link and link.fingerprint == asset.fingerprint and link.size == asset.metadata.size:
                ids.append(str(asset.id))
        return ids
