from opendirector.domain.creation.drama_registry import (
    DramaAssetSpec,
    ShotAssetStateRef,
)
from opendirector.domain.creation.drama_script import Citation, Scene, Shot, Storyboard


def make_asset(key, kind, name, **fields):
    return DramaAssetSpec(key=key, kind=kind, name=name, **fields)


def state_ref(key, **fields):
    return ShotAssetStateRef(assetKey=key, **fields)


def make_shot(number, duration_ms, text, source_id, locator, *, speech=None, **fields):
    if speech is not None:
        fields.update(dialogue=speech.line, dialogueSpec=speech)
    return Shot(number=number, durationMs=duration_ms, text=text,
                sources=(Citation(assetId=source_id, locator=locator),), **fields)


def one_scene(title, scene_title, *, shots, scene_id=None, **fields):
    scene = Scene(title=scene_title, shots=shots, sceneId=scene_id)
    return Storyboard(title=title, scenes=(scene,), **fields)
