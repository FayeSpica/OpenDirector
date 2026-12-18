import json
import runpy
import subprocess
import sys

import pytest

from opendirector.installation import builtin_skills

ROOT = builtin_skills() / 'character-replacement'
SCRIPT = ROOT / 'scripts' / 'validate_frame_plan.py'
EXAMPLE = ROOT / 'examples' / 'case03-frame-plan.json'
validate_plan = runpy.run_path(str(SCRIPT))['validate_plan']


@pytest.fixture
def plan():
    return json.loads(EXAMPLE.read_text(encoding='utf-8'))


def test_reverse_and_forward_guides_from_later_anchor(tmp_path):
    result = subprocess.run([sys.executable, str(SCRIPT), str(EXAMPLE)], cwd=tmp_path,
                            capture_output=True, text=True, check=True)
    assert json.loads(result.stdout) == {'totalFrames': 648, 'intervals': 5}


@pytest.mark.parametrize('change,match', [
    (dict(source=[81, 180]), 'expected 80'),
    (dict(source=[79, 180]), 'expected 80'),
    (dict(keep=[17, 117]), 'keep'),
    (dict(keep=[True, 118]), 'integer'),
    (dict(segment='missing'), 'known generated'),
])
def test_reject_bad_delivery(plan, change, match):
    plan['timeline'][1].update(change)
    with pytest.raises(ValueError, match=match):
        validate_plan(plan)


@pytest.mark.parametrize('change,match', [
    (dict(id='B'), 'Duplicate'),
    (dict(rawFrames=83), 'rawFrames'),
    (dict(reverseLimit=124), 'reverseLimit'),
    (dict(guide=dict(segment='Z', frames=[0, 1])), 'existing guide'),
    (dict(guide=dict(segment='B', frames=[0, 124])), 'distinct guide'),
    (dict(guide=dict(segment='B', frames=[0, 0])), 'distinct guide'),
])
def test_reject_bad_windows(plan, change, match):
    plan['segments'][0].update(change)
    with pytest.raises(ValueError, match=match):
        validate_plan(plan)


def test_dependency_cycle(plan):
    plan['segments'][1]['guide'] = dict(segment='A', frames=[0, 21])
    with pytest.raises(ValueError, match='cycle'):
        validate_plan(plan)


def test_source_only_compares_coverage_and_allows_split_keeps(plan):
    plan['sourceOnly'] = [[181, 190]]
    plan['timeline'][2:3] = [
        dict(source=[180, 181], owner='generated', segment='C', keep=[22, 23]),
        dict(source=[181, 186], owner='source'),
        dict(source=[186, 190], owner='source'),
        dict(source=[190, 308], owner='generated', segment='C', keep=[32, 150]),
    ]
    assert validate_plan(plan) == (648, 8)
    plan['sourceOnly'][0][1] += 1
    with pytest.raises(ValueError, match='sourceOnly'):
        validate_plan(plan)
