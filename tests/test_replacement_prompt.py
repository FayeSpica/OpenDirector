import importlib.util
import json
import subprocess
import sys

import pytest

from opendirector.installation import builtin_skills


def test_replacement_prompt_checks_exact_saved_text(tmp_path):
    path = builtin_skills() / 'character-replacement/scripts/build_head_prompts.py'
    module_spec = importlib.util.spec_from_file_location('head_prompt_renderer', path)
    renderer = importlib.util.module_from_spec(module_spec)
    module_spec.loader.exec_module(renderer)
    inputs = {
        'tracks': ['left performer', 'right performer'],
        'shotSubjects': [[1, 2], [2]],
        'sourceAudio': True,
        'eyewear': [False, True],
        'dialogueBinding': {'shot': 2, 'subject': 2},
    }
    prompt = renderer.build_prompt(inputs)
    portrait_only = renderer.build_prompt({**inputs, 'portraitAppearanceOnly': True})
    assert portrait_only.replace(
        ' Reference pictures supply only the assigned appearance. '
        'Keep the source background and framing throughout.', '', 1,
    ) == prompt
    assert portrait_only != prompt
    complete_hair = renderer.build_prompt({**inputs, 'completeHairReplacement': 2})
    assert complete_hair.replace(
        ' Match the complete hairstyle from <Picture 2>, including the hair behind the ears and at the nape.',
        '', 1,
    ) == prompt
    assert complete_hair != prompt
    outline = renderer.build_prompt({**inputs, 'targetHairOutline': 2})
    assert outline.replace(
        ' Give <Subject 2> the hair outline of <Picture 2> and leave the ears and neck exposed as in the portrait.',
        '', 1,
    ) == prompt
    with pytest.raises(ValueError, match='targetHairOutline'):
        renderer.build_prompt({**inputs, 'targetHairOutline': 2, 'completeHairReplacement': 2})
    with pytest.raises(ValueError, match='completeHairReplacement'):
        renderer.build_prompt({**inputs, 'completeHairReplacement': 3})
    detail = prompt.split('detailed_description:\n')[1].split('\n\n')[0]
    assert detail.splitlines() == [
        '[Shot 1] <Subject 1> -> <Picture 1>, <Subject 2> -> <Picture 2>.',
        '[Shot 2] <Subject 2> -> <Picture 2>.',
        'Preserve the original cut between these shots in <Video 1>.',
        'Shot 2 stays on <Subject 2>, the same source performer as in the opening shot.',
    ]
    sound = prompt.split('overall_soundscape:\n')[1].split('\n\n')[0]
    assert sound.endswith(
        'In Shot 2, keep the original dialogue and its matching mouth movements on <Subject 2>.'
    )
    for invalid in ({'shot': 2, 'subject': 1}, {'shot': 3, 'subject': 2}):
        with pytest.raises(ValueError, match='dialogueBinding'):
            renderer.build_prompt({**inputs, 'dialogueBinding': invalid})
    with pytest.raises(ValueError, match='dialogueBinding'):
        renderer.build_prompt({**inputs, 'sourceAudio': False})
    expected = tmp_path / 'expected.json'
    saved = tmp_path / 'saved.json'
    expected.write_text(json.dumps({'W1': prompt}), encoding='utf-8')
    command = [sys.executable, str(path.with_name('check_prompt.py')), str(saved), '--expected', str(expected)]
    for text, code in ((prompt, 0), (prompt + ' ', 1)):
        saved.write_text(json.dumps({'W1': text}), encoding='utf-8')
        result = subprocess.run(command, capture_output=True, text=True, check=False, timeout=10)
        assert result.returncode == code
        if code:
            assert 'W1: line' in result.stderr
