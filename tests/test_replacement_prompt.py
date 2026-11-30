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
        'targetAppearances': ['short brown hair', 'short gray hair and thin-framed glasses'],
        'shotVisuals': [
            {'framing': 'low-angle two-shot', 'background': 'bedroom and bookshelf', 'wardrobe': 'dark blazer', 'action': 'the left performer lowers the device'},
            {'framing': 'right performer close-up', 'background': 'bedroom and warm lamp', 'wardrobe': None, 'action': None},
        ],
    }
    prompt = renderer.build_prompt(inputs)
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
    assert 'Source wardrobe: dark blazer.' in prompt
    assert 'Source action: the left performer lowers the device.' in prompt
    detail = prompt.split('detailed_description:\n')[1].split('\n\n')[0]
    assert '<Subject 2>: The target identity from <Picture 2>, with short gray hair and thin-framed glasses.' in prompt
    assert '<Subject 4>: right performer in <Video 1>.' in prompt
    assert 'Replace <Subject 4> with <Subject 2>.' in prompt
    assert [line for line in detail.splitlines() if line.startswith('[Shot ')] == [
        '[Shot 1] Visible: <Subject 3> as <Subject 1>, <Subject 4> as <Subject 2>. Out of frame: none.',
        '[Shot 2] Visible: <Subject 4> as <Subject 2>. Out of frame: <Subject 3>.',
    ]
    with pytest.raises(ValueError, match='shotSubjects is required'):
        renderer.build_prompt({key: value for key, value in inputs.items() if key != 'shotSubjects'})
    assert 'Source framing: right performer close-up. Source background: bedroom and warm lamp.' in detail
    assert detail.count('includes short gray hair and thin-framed glasses.') == 2
    assert 'Keep <Subject 4> as <Subject 2> from the first visible frame through this shot, with the face from <Picture 2>.' in detail
    assert 'with the same face from <Picture 2> established on this source performer in Shot 1.' in detail
    assert 'same face from <Picture 1>' not in detail
    sound = prompt.split('overall_soundscape:\n')[1].split('\n\n')[0]
    assert sound == 'Use the synchronized source audio in <Video 1> for speech timing and action rhythm.'
    with pytest.raises(ValueError, match='shotVisuals'):
        renderer.build_prompt({**inputs, 'shotVisuals': inputs['shotVisuals'][:1]})
    with pytest.raises(ValueError, match='unknown fields: dialogueBindings'):
        renderer.build_prompt({**inputs, 'dialogueBindings': []})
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

    malformed = prompt.replace(
        '[Shot 2] Visible: <Subject 4> as <Subject 2>. Out of frame: <Subject 3>.',
        '[Shot 2] Visible: <Subject 4> as <Subject 2>. Out of frame: none.',
    )
    saved.write_text(json.dumps({'W1': malformed}), encoding='utf-8')
    result = subprocess.run(command[:-2], capture_output=True, text=True, check=False, timeout=10)
    assert result.returncode == 1
    assert 'list each source subject exactly once' in result.stderr
