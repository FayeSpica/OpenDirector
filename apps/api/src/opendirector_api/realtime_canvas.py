"""A realtime model owns inference. Tool admission and execution stay in ToolGateway."""
import asyncio
from copy import deepcopy
from dataclasses import dataclass, field
from functools import lru_cache
from uuid import UUID, uuid4, uuid5

from fastapi import APIRouter, Header, HTTPException
from pydantic import BaseModel, ConfigDict, Field, JsonValue

from opendirector.agent.context import RunContext
from opendirector.agent.gateway import READ_ONLY_QUERIES, ToolGateway
from opendirector.agent.tools import tools


class Invocation(BaseModel):
    model_config = ConfigDict(extra='forbid')
    callId: str = Field(min_length=1, max_length=512)
    name: str = Field(min_length=1, max_length=128)
    arguments: dict[str, JsonValue]
    cursor: int = Field(ge=0, strict=True)


@dataclass
class Connection:
    browser: str
    gateway: ToolGateway
    lock: asyncio.Lock = field(default_factory=asyncio.Lock)
    timer: asyncio.TimerHandle | None = None


def public_result(call, outcome):
    name = call.name
    if outcome.error:
        return {'status': 'rejected'}
    value = outcome.value
    if name == 'query' and call.arguments.get('type') == 'canvas.status':
        item = value['item']
        return {'status': value['status'], 'item': {key: item[key] for key in
                ('id', 'kind', 'revision', 'position', 'visible', 'locked') if key in item}}
    if name == 'command_schema':
        return value
    if name == 'read_project':
        project = value['project']
        fields = ('id', 'revision', 'kind', 'position', 'width', 'height', 'visible', 'locked', 'parentId')
        items = project.get('canvasItems', [])
        return {'commands': value['commands'], 'eventCursor': project.get('eventCursor'),
                'canvasItems': [{k: it[k] for k in fields if k in it} for it in items[:100]],
                'truncated': len(items) > 100}
    if name == 'execute_command' and isinstance(value, dict):
        return {key: value[key] for key in ('status', 'eventCursor', 'changed', 'jobIds', 'canvasPlacements')
                if key in value}
    if isinstance(value, dict) and value.get('status') in ('applied', 'accepted', 'rejected', 'pending'):
        return {'status': value['status']}
    return {'status': 'tool_returned', 'details': 'local_only'}


@lru_cache(maxsize=1)
def catalog():
    return [entry['function'] for entry in tools()]


def realtime_routes(business, active, admission):
    router = APIRouter(prefix='/realtime')
    projects = business.projects
    live = {}

    def binding(pid, browser, run=None):
        with projects.local.transaction() as db:
            directory, _ = projects._find(db, pid)
            projects._lease(db, pid, directory, browser, browser_only=True)
            if run is not None and directory != run.directory:
                raise HTTPException(409)
            return directory

    async def close(identity, conn):
        if live.get(identity) is not conn:
            return
        live.pop(identity)
        if conn.timer:
            conn.timer.cancel()
        try:
            await conn.gateway.close()
        finally:
            await asyncio.to_thread(projects.local.release_agent_session, conn.gateway.run.session)

    def touch(identity, conn):
        if conn.timer:
            conn.timer.cancel()
        conn.timer = asyncio.get_running_loop().call_later(
            300, lambda: asyncio.create_task(close(identity, conn)))

    def lookup(pid, identity, browser):
        conn = live.get(identity)
        if not conn or conn.browser != str(browser) or conn.gateway.run.project_id != pid:
            raise HTTPException(409)
        return conn

    @router.post('')
    async def connect(project_id: UUID, x_opendirector_session: UUID = Header()):
        browser = str(x_opendirector_session)
        directory = await asyncio.to_thread(binding, project_id, browser)
        identity = uuid4()
        run = RunContext(runtime='default', project_id=project_id, turn_id=identity,
                         session=str(uuid4()), directory=directory, config=None,
                         messages=[], selected_skills=[])
        async with admission.setdefault(project_id, asyncio.Lock()):
            if project_id in active:
                raise HTTPException(409)
            for previous, connection in list(live.items()):
                if connection.gateway.run.project_id == project_id:
                    if connection.lock.locked():
                        raise HTTPException(409)
                    await close(previous, connection)
            conn = Connection(browser, ToolGateway(business, run))
            live[identity] = conn
            touch(identity, conn)
        return {'id': identity, 'tools': catalog()}

    @router.delete('/{identity}')
    async def disconnect(project_id: UUID, identity: UUID, x_opendirector_session: UUID = Header()):
        await close(identity, lookup(project_id, identity, x_opendirector_session))
        return {'closed': True}

    @router.post('/{identity}')
    async def invoke(project_id: UUID, identity: UUID, call: Invocation,
                     x_opendirector_session: UUID = Header()):
        conn = lookup(project_id, identity, x_opendirector_session)
        run = conn.gateway.run
        async with conn.lock:
            lookup(project_id, identity, x_opendirector_session)
            touch(identity, conn)
            if project_id in active:
                return {'status': 'busy'}
            await asyncio.to_thread(binding, project_id, conn.browser, run)
            if len(conn.gateway.calls) >= 512 and call.callId not in conn.gateway.calls:
                raise HTTPException(429)
            if call.name not in conn.gateway.names:
                return {'status': 'invalid'}
            args = deepcopy(call.arguments)
            kind = args.get('type')
            readonly_query = call.name == 'query' and isinstance(kind, str) and kind in READ_ONLY_QUERIES
            if not readonly_query and call.name not in ('read_project', 'command_schema') and call.callId not in conn.gateway.calls:
                snapshot = await asyncio.to_thread(projects.snapshot, project_id)
                if snapshot.eventCursor != call.cursor:
                    return {'status': 'stale'}
            created = None
            if call.name == 'execute_command' and args.get('type') == 'canvas.show':
                payload = args.get('payload')
                item = payload.get('item') if isinstance(payload, dict) else None
                if isinstance(item, dict):
                    item.setdefault('projectId', str(project_id))
                    created = item.setdefault('id', str(uuid5(identity, call.callId)))
            outcome = await conn.gateway.call(call.callId, call.name, args)
            result = public_result(call, outcome)
            if not isinstance(result, dict):
                return {'status': 'tool_returned'}
            if result.get('status') == 'applied' and created:
                result['itemId'] = created
            return result

    return router
