"""HTTP adapter for the managed local H3 runtime."""
from __future__ import annotations

import json
import sys
import threading
import time
import traceback

from fastapi import APIRouter, Query
from pydantic import BaseModel, Field
from starlette.concurrency import run_in_threadpool

from opendirector.domain.projects import ProjectError
from opendirector.local_h3.errors import LocalH3Error
from opendirector.local_h3.manager import LocalH3Manager


class InstallRequest(BaseModel):
    acceptLicense: bool = False
    capabilities: list[str] = Field(default_factory=list)


class UninstallRequest(BaseModel):
    capabilities: list[str] = Field(default_factory=list)
    models: bool = False
    framework: bool = False


class RootRequest(BaseModel):
    path: str = Field(min_length=1, max_length=1024)
    move: bool = True


class ConnectionRequest(BaseModel):
    capabilities: list[str] = Field(default_factory=list)
    allowStopped: bool = False


def _translate(error: Exception) -> ProjectError:
    if isinstance(error, LocalH3Error):
        return ProjectError(str(error), error.status, code=error.code)
    return error


def _installing(thread: threading.Thread | None) -> bool:
    return bool(thread and thread.is_alive())


def _selected(value: str | None) -> list[str] | None:
    return [item for item in value.split(',') if item] if value else None


def _record_failure(manager, error: Exception) -> None:
    """Persist unexpected local-runtime failures beside the runtime logs."""
    try:
        path = manager.installer.layout.logs / 'api-errors.log'
        path.parent.mkdir(parents=True, exist_ok=True)
        with path.open('a', encoding='utf-8') as handle:
            handle.write(f'{time.strftime("%Y-%m-%dT%H:%M:%S")} {error!r}\n')
            handle.write(traceback.format_exc())
            handle.write('\n')
    except OSError:
        pass


def _pick_folder() -> str | None:
    """Open the Windows folder picker on the machine running the API."""
    if sys.platform != 'win32':
        return None
    import ctypes
    from ctypes import wintypes

    class BrowseInfo(ctypes.Structure):
        _fields_ = [('hwndOwner', wintypes.HWND), ('pidlRoot', ctypes.c_void_p),
                    ('pszDisplayName', wintypes.LPWSTR), ('lpszTitle', wintypes.LPCWSTR),
                    ('ulFlags', wintypes.UINT), ('lpfn', ctypes.c_void_p),
                    ('lParam', wintypes.LPARAM), ('iImage', ctypes.c_int)]

    shell32 = ctypes.WinDLL('shell32')
    ole32 = ctypes.WinDLL('ole32')
    shell32.SHBrowseForFolderW.argtypes = [ctypes.POINTER(BrowseInfo)]
    shell32.SHBrowseForFolderW.restype = ctypes.c_void_p
    shell32.SHGetPathFromIDListW.argtypes = [ctypes.c_void_p, wintypes.LPWSTR]
    shell32.SHGetPathFromIDListW.restype = wintypes.BOOL
    ole32.CoTaskMemFree.argtypes = [ctypes.c_void_p]

    ole32.CoInitialize(None)
    try:
        display = ctypes.create_unicode_buffer(1024)
        info = BrowseInfo()
        info.hwndOwner = None
        info.pszDisplayName = ctypes.cast(display, wintypes.LPWSTR)
        info.ulFlags = 0x00000001 | 0x00000010 | 0x00000040
        pidl = shell32.SHBrowseForFolderW(ctypes.byref(info))
        if not pidl:
            return None
        try:
            path = ctypes.create_unicode_buffer(1024)
            if not shell32.SHGetPathFromIDListW(pidl, path):
                return None
            return path.value or None
        finally:
            ole32.CoTaskMemFree(pidl)
    finally:
        ole32.CoUninitialize()


def local_h3_routes(manager: LocalH3Manager, model_configs):
    router = APIRouter(prefix='/api/local-h3')
    job: dict = {'thread': None, 'error': None}

    def progress() -> dict | None:
        try:
            return json.loads(manager.installer.layout.state.read_text(encoding='utf-8'))
        except (OSError, ValueError):
            return None

    @router.get('/catalog')
    async def catalog():
        return await run_in_threadpool(manager.catalog)

    @router.get('/hardware')
    async def hardware(capabilities: str | None = Query(default=None)):
        try:
            return await run_in_threadpool(manager.hardware, _selected(capabilities))
        except ValueError as error:
            raise ProjectError(str(error), 422, code='local_h3_capabilities') from None

    @router.get('/status')
    async def status(capabilities: str | None = Query(default=None)):
        try:
            value = await run_in_threadpool(manager.status, _selected(capabilities))
        except (LocalH3Error, ValueError) as error:
            raise _translate(error) from None
        except Exception as error:
            _record_failure(manager, error)
            raise
        value['install'] = {'running': _installing(job['thread']), 'error': job['error'], 'progress': progress()}
        return value

    @router.post('/install', status_code=202)
    async def install(body: InstallRequest):
        if _installing(job['thread']):
            raise ProjectError('本地 H3 运行时正在安装。', 409, code='local_h3_installing')
        if not body.acceptLicense:
            raise ProjectError('安装会下载并运行 ComfyUI（GPL-3.0）与 MiniMax H3 权重，请先确认许可。',
                               409, code='local_h3_license')

        def run() -> None:
            job['error'] = None
            try:
                manager.installer.install(accept_license=True, capabilities=body.capabilities or None)
            except Exception as error:
                job['error'] = str(error)

        job['thread'] = threading.Thread(target=run, name='local-h3-install', daemon=True)
        job['thread'].start()
        return {'started': True}

    @router.post('/uninstall')
    async def uninstall(body: UninstallRequest):
        if _installing(job['thread']):
            raise ProjectError('本地 H3 运行时正在安装。', 409, code='local_h3_installing')
        if not body.capabilities and not body.models and not body.framework:
            raise ProjectError('请选择要卸载的内容。', 422, code='local_h3_uninstall_empty')
        try:
            value = await run_in_threadpool(
                manager.uninstall, body.capabilities or None,
                models=body.models, framework=body.framework)
        except ValueError as error:
            raise ProjectError(str(error), 422, code='local_h3_capabilities') from None
        except Exception as error:
            _record_failure(manager, error)
            raise
        if not any(value.capabilities.values()):
            for item in model_configs.list():
                if item.get('protocol') == 'comfyui' and item.get('kind') == 'video':
                    try:
                        model_configs.delete(item['id'])
                    except ProjectError:
                        pass
        result = value.as_dict()
        result['install'] = {'running': False, 'error': None, 'progress': progress()}
        return result

    @router.put('/root')
    async def set_root(body: RootRequest):
        if _installing(job['thread']):
            raise ProjectError('本地 H3 运行时正在安装。', 409, code='local_h3_installing')
        try:
            value = await run_in_threadpool(manager.relocate, body.path, move=body.move)
        except ValueError as error:
            raise ProjectError(str(error), 422, code='local_h3_path') from None
        except LocalH3Error as error:
            raise _translate(error) from None
        except OSError as error:
            _record_failure(manager, error)
            raise ProjectError(f'无法使用该路径：{error}', 409, code='local_h3_path') from None
        result = value if isinstance(value, dict) else value.as_dict()
        result['install'] = {'running': False, 'error': None, 'progress': progress()}
        return result

    @router.post('/pick-folder')
    async def pick_folder():
        if sys.platform != 'win32':
            raise ProjectError('当前平台不支持文件夹选择。', 501, code='local_h3_folder_picker')
        try:
            path = await run_in_threadpool(_pick_folder)
        except OSError as error:
            _record_failure(manager, error)
            raise ProjectError(f'无法打开文件夹选择窗口：{error}', 500,
                               code='local_h3_folder_picker') from None
        except Exception as error:
            _record_failure(manager, error)
            raise ProjectError(f'无法打开文件夹选择窗口：{error}', 500,
                               code='local_h3_folder_picker') from None
        return {'path': path}

    @router.post('/start')
    async def start():
        try:
            running = await run_in_threadpool(manager.start)
        except LocalH3Error as error:
            raise _translate(error) from None
        except Exception as error:
            _record_failure(manager, error)
            raise
        return {'pid': running.pid, 'port': running.port}

    @router.post('/stop')
    async def stop():
        try:
            return {'stopped': await run_in_threadpool(manager.stop)}
        except Exception as error:
            _record_failure(manager, error)
            raise

    @router.post('/connection')
    async def connection(body: ConnectionRequest | None = None):
        try:
            value = await run_in_threadpool(
                manager.connection, body.capabilities if body else None,
                require_running=not (body.allowStopped if body else False))
        except LocalH3Error as error:
            raise _translate(error) from None
        except LookupError:
            raise ProjectError('本地 H3 运行时尚未启动。', 409, code='local_h3_not_running') from None
        except Exception as error:
            _record_failure(manager, error)
            raise
        if not value['localCapabilities']:
            raise ProjectError('尚未安装可用的本地 H3 能力。', 409, code='local_h3_not_installed')
        try:
            existing = next((item for item in model_configs.list()
                             if item.get('protocol') == 'comfyui' and item.get('kind') == 'video'), None)
            saved = await run_in_threadpool(
                model_configs.save, 'video', value['url'], value['modelId'], '',
                existing['id'] if existing else None,
                connection_type='self_hosted', protocol='comfyui', auth_mode='none',
                local_capabilities=value['localCapabilities'])
        except ProjectError as error:
            raise ProjectError(str(error), error.status, code=error.code) from None
        return saved

    return router
