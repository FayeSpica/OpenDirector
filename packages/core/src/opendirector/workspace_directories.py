"""Workspace paths and private application storage."""
from dataclasses import dataclass
import os
from pathlib import Path


def _check_link(path: Path) -> None:
    if path.is_symlink() or getattr(path, 'is_junction', lambda: False)():
        raise ValueError(path)


def ensure_private(path: Path, *, preserve_posix_mode: bool = False) -> Path:
    """Create private application state. Never rewrite an existing Windows ACL."""
    _check_link(path)
    if os.name == 'nt':
        from .windows_directories import create_private
        if not path.is_dir():
            path.parent.mkdir(parents=True, exist_ok=True)
            create_private(path)
            _check_link(path)
    else:
        path.mkdir(mode=0o700, parents=True, exist_ok=True)
        if not preserve_posix_mode:
            path.chmod(0o700)
    return path


@dataclass(frozen=True)
class WorkspaceDirectories:
    workspace: Path

    @property
    def state(self) -> Path:
        return self.workspace / '.opendirector'

    @property
    def inference(self) -> Path:
        return self.state / 'local-inference'

    @staticmethod
    def _check_existing(*paths: Path) -> None:
        for path in paths:
            _check_link(path)
            try:
                with os.scandir(path):
                    pass
            except FileNotFoundError:
                return

    def check_configuration(self) -> None:
        self._check_existing(self.state)

    def check_inference(self) -> None:
        """Read-only preflight. A missing directory can be created on first use."""
        if os.environ.get('OPENDIRECTOR_LOCAL_MODELS_ROOT'):
            return
        self._check_existing(self.state, self.inference, self.inference / 'logs')
