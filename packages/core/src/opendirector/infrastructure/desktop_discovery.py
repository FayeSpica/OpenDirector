"""Locate the running Desktop Host for a CLI using this workspace."""
import json
from pathlib import Path
from urllib.parse import urlsplit

from opendirector.infrastructure.process import pid_alive
from opendirector.installation import data_root


def desktop_server_url(workspace: Path | None = None) -> str | None:
    workspace = workspace or data_root()
    path = workspace / '.opendirector' / 'server.json'
    try:
        if path.is_symlink() or path.parent.resolve() != path.parent:
            return None
        data = json.loads(path.read_text(encoding='utf-8'))
        if data.get('version') != 1 or data.get('mode') != 'desktop' or Path(data['workspace']) != workspace:
            return None
        url = urlsplit(data['url'])
        if (url.scheme == 'http' and url.hostname == '127.0.0.1' and url.port
                and url.path in {'', '/'} and not (url.username or url.password or url.query or url.fragment)
                and pid_alive(data['pid'])):
            return f'http://127.0.0.1:{url.port}'
    except (OSError, AttributeError, KeyError, TypeError, ValueError):
        pass
    return None
