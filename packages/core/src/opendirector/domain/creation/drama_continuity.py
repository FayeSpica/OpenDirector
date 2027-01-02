"""Track the physical location of each registered object through a storyboard."""
from __future__ import annotations

from typing import Literal

from pydantic import Field

from .base import Contract


class PropTransition(Contract):
    """The result of a physical move during a shot, effective at the next opening."""

    assetKey: str = Field(min_length=1, max_length=120, description='Registered moving object ID.')
    location: Literal['held', 'ground', 'removed', 'installed', 'placed'] = Field(
        description='Physical location after the move.'
    )
    holderRef: str | None = Field(
        default=None, min_length=1, max_length=120, exclude_if=lambda value: value is None,
        description='Registered character ID for a held object.',
    )
    detail: str | None = Field(
        default=None, max_length=300, exclude_if=lambda value: value is None,
        description='Visible placement after the move, including the exposed surface if removed.',
    )
