from uuid import uuid4

import pytest
from drama_fixtures import make_asset, make_shot, state_ref
from opendirector.domain.creation.drama_continuity import PropTransition
from opendirector.domain.creation.drama_registry import (
    DramaStyleSpec,
    L1Constitution,
    compute_compile_clip_duration_ms,
    count_prop_shot_references,
    parse_entity_token,
    scan_at_entity_keys,
)
from opendirector.domain.creation.drama_script import (
    Citation,
    ForeshadowingTag,
    Scene,
    Storyboard,
    collect_shot_referenced_asset_keys,
    estimate_dialogue_duration_ms,
    storyboard_clip_bounds_ms,
)

pytestmark = pytest.mark.cpu


def test_entity_tokens_separate_versions_and_states():
    known = ('char_01', 'char_02', 'scene_01', 'prop_01', 'prop_06', 'prop_red-cup')
    assert parse_entity_token('@char_01:costume', known) == ('char_01', 'costume', None)
    assert parse_entity_token('@prop_01:pushed', known) == ('prop_01', 'pushed', None)
    assert parse_entity_token('@prop_06:used-常态', known) == ('prop_06', 'used', None)
    assert parse_entity_token('@char_01@1', known) == ('char_01', None, 1)
    assert parse_entity_token('@char_01@v2:costume', known) == ('char_01', 'costume', 2)
    assert parse_entity_token('@char_01@v2-换装态', known) == ('char_01', '换装态', 2)
    assert parse_entity_token('@prop_01-used', known) == ('prop_01', 'used', None)
    assert parse_entity_token('@prop_red-cup-used', known) == ('prop_red-cup', 'used', None)
    assert parse_entity_token('@prop_red-cup@v3-used', known) == ('prop_red-cup', 'used', 3)
    assert parse_entity_token('@char_01-换装态', known) == ('char_01', '换装态', None)
    assert parse_entity_token('prop_08_prop_06_used', known) == ('prop_06', 'used', None)
    assert parse_entity_token('@unregistered:路人甲', known) == ('unregistered:路人甲', None, None)

    ambiguous_compound = ('prop_01_prop_02_used', 'prop_02')
    assert parse_entity_token('@prop_01_prop_02_used', ambiguous_compound) == ('prop_01_prop_02_used', None, None)
    assert parse_entity_token('@prop_01_prop_02_used@v2:cracked', ambiguous_compound) == ('prop_01_prop_02_used', 'cracked', 2)
    assert parse_entity_token('@prop_01_prop_02_used-cracked', ambiguous_compound) == ('prop_01_prop_02_used', 'cracked', None)

    scanned = scan_at_entity_keys('镜头里@char_01@v2-换装态端起@prop_red-cup@v3-used看向窗外。', known)
    assert scanned == ['@char_01@v2-换装态', '@prop_red-cup@v3-used']
    assert [parse_entity_token(tok, known) for tok in scanned] == [
        ('char_01', '换装态', 2),
        ('prop_red-cup', 'used', 3),
    ]


def test_detached_prop_reconciliation_normalizes_prefixed_and_hyphenated_exclusions():
    doc_id = uuid4()
    raw_shot = make_shot(
        '1-1-01',
        3000,
        '杯子被移走',
        doc_id,
        'L1',
        propKeys=('@prop_01-used', 'prop_red-cup', 'prop_keep'),
        excludedPropKeys=('@prop_01', '@prop_red-cup'),
        dominantSubjectKey='@prop_red-cup-used',
        propStateRefs=(
            state_ref('@prop_01-used', stateKey='used'),
            state_ref('@prop_red-cup-used', stateKey='used'),
            state_ref('@prop_keep', stateKey='clean'),
        ),
        propTransitions=(
            PropTransition(assetKey='@prop_01-used', location='placed'),
            PropTransition(assetKey='@prop_red-cup-used', location='removed'),
            PropTransition(assetKey='@prop_keep', location='held', holderRef='@char_01'),
        ),
        pinnedAssetRevisions={
            '@prop_01@v2-used': 2,
            '@prop_red-cup@v3-used': 3,
            'prop_keep': 1,
        },
        firstFrame='桌上原本有@prop_01-used与@prop_red-cup-used，仅保留@prop_keep。',
    )
    board = Storyboard(
        title='Detached Props',
        overview='Reconcile detached props once registry keys are available.',
        assets=(
            make_asset('char_01', 'character', '角色一'),
            make_asset('prop_01', 'prop', '道具一'),
            make_asset('prop_red-cup', 'prop', '红茶杯'),
            make_asset('prop_keep', 'prop', '保留物'),
        ),
        scenes=(Scene(title='S1', shots=(raw_shot,)),),
    )
    shot = board.scenes[0].shots[0]
    assert shot.excludedPropKeys == ('prop_01', 'prop_red-cup')
    assert shot.propKeys == ('prop_keep',)
    assert tuple(r.assetKey for r in shot.propStateRefs) == ('@prop_keep',)
    assert tuple(t.assetKey for t in shot.propTransitions) == ('@prop_keep',)
    assert shot.dominantSubjectKey is None
    assert shot.pinnedAssetRevisions == {'prop_keep': 1}
    assert collect_shot_referenced_asset_keys(
        shot,
        known_asset_keys=('char_01', 'prop_01', 'prop_red-cup', 'prop_keep'),
    ) == ['prop_keep', 'char_01']

    sibling_board = Storyboard(
        title='Distinct Hyphen Prop Keys',
        overview='Excluding prop_01-used must not erase registered prop_01.',
        assets=(
            make_asset('prop_01', 'prop', '新茶杯'),
            make_asset('prop_01-used', 'prop', '旧茶杯'),
        ),
        scenes=(
            Scene(
                title='S1',
                shots=(
                    make_shot(
                        '1-1-01',
                        3000,
                        '保留新茶杯',
                        doc_id,
                        'L1',
                        propKeys=('prop_01', 'prop_01-used'),
                        excludedPropKeys=('@prop_01-used',),
                        dominantSubjectKey='@prop_01',
                        propStateRefs=(
                            state_ref('@prop_01', stateKey='clean'),
                            state_ref('@prop_01-used', stateKey='worn'),
                        ),
                        propTransitions=(
                            PropTransition(assetKey='@prop_01', location='placed'),
                            PropTransition(assetKey='@prop_01-used', location='removed'),
                        ),
                        pinnedAssetRevisions={'@prop_01@v2': 2, '@prop_01-used@v3': 3},
                    ),
                ),
            ),
        ),
    )
    kept_shot = sibling_board.scenes[0].shots[0]
    assert kept_shot.excludedPropKeys == ('prop_01-used',)
    assert kept_shot.propKeys == ('prop_01',)
    assert kept_shot.dominantSubjectKey == '@prop_01'
    assert tuple(r.assetKey for r in kept_shot.propStateRefs) == ('@prop_01',)
    assert tuple(t.assetKey for t in kept_shot.propTransitions) == ('@prop_01',)
    assert kept_shot.pinnedAssetRevisions == {'@prop_01@v2': 2}
    assert collect_shot_referenced_asset_keys(
        kept_shot,
        known_asset_keys=('prop_01', 'prop_01-used'),
    ) == ['prop_01']


def test_clip_duration_bounds_filter_discrete_tiers_and_reject_inverted_ranges():
    assert (
        compute_compile_clip_duration_ms(
            8000,
            min_clip_ms=4000,
            max_clip_ms=8000,
            supported_durations_sec=(5, 10),
        )
        == 5000
    )
    assert (
        compute_compile_clip_duration_ms(
            4200,
            min_clip_ms=4000,
            max_clip_ms=10000,
            supported_durations_sec=(5, 10),
        )
        == 5000
    )
    with pytest.raises(ValueError, match='No supported clip duration tier'):
        compute_compile_clip_duration_ms(
            3000,
            min_clip_ms=4000,
            max_clip_ms=8000,
            supported_durations_sec=(2, 3),
        )
    with pytest.raises(ValueError, match='No supported clip duration tier'):
        compute_compile_clip_duration_ms(
            5000,
            min_clip_ms=6000,
            max_clip_ms=8000,
            supported_durations_sec=(5, 10),
        )
    with pytest.raises(ValueError, match='min_clip_ms'):
        compute_compile_clip_duration_ms(5000, min_clip_ms=15000, max_clip_ms=5000)

    with pytest.raises(ValueError, match='minClipDurationSec'):
        L1Constitution(minClipDurationSec=15, maxClipDurationSec=5)
    with pytest.raises(ValueError, match='minClipDurationMs'):
        DramaStyleSpec(minClipDurationMs=15000, maxClipDurationMs=5000)

    doc_id = uuid4()
    cross_inverted = Storyboard(
        title='Bounds',
        overview='Cross config bounds check.',
        l1Constitution=L1Constitution(minClipDurationSec=4, maxClipDurationSec=8),
        style=DramaStyleSpec(minClipDurationMs=10000, maxClipDurationMs=12000),
        scenes=(Scene(title='S1', shots=(make_shot('1-1-01', 4000, 'Action', doc_id, 'L1'),)),),
    )
    valid_cross = Storyboard(
        title='Bounds',
        overview='Cross config bounds check.',
        l1Constitution=L1Constitution(minClipDurationSec=4, maxClipDurationSec=8),
        style=DramaStyleSpec(minClipDurationMs=10000),
        scenes=(Scene(title='S1', shots=(make_shot('1-1-01', 4000, 'Action', doc_id, 'L1'),)),),
    )
    assert storyboard_clip_bounds_ms(cross_inverted) == (10000, 12000)
    with pytest.raises(ValueError, match='minClipDurationMs'):
        storyboard_clip_bounds_ms(valid_cross)


def test_foreshadowing_asset_key_citation_excerpt_and_dialogue_rates_align_with_web():
    doc_id = uuid4()
    payload = {
        'title': 'Parity',
        'overview': 'Cross-layer contract round-trip.',
        'assets': [
            {
                'key': 'prop_red-cup',
                'kind': 'prop',
                'name': '红茶杯',
                'description': '带裂纹红茶杯',
            },
            {
                'key': 'prop_coaster',
                'kind': 'prop',
                'name': '软木杯垫',
                'description': '普通软木杯垫',
            },
        ],
        'scenes': [
            {
                'title': 'Scene 1',
                'shots': [
                    {
                        'number': '1-1-01',
                        'durationMs': 4000,
                        'text': '红茶杯放在软木杯垫上。',
                        'propKeys': ['prop_red-cup', 'prop_coaster'],
                        'sources': [
                            {
                                'assetId': str(doc_id),
                                'locator': 'L1',
                                'excerpt': '红茶杯放在桌角。',
                            }
                        ],
                        'foreshadowingTag': {
                            'role': 'plant',
                            'pairId': 'cup-clue',
                            'assetKey': '@prop_red-cup',
                        },
                    }
                ],
            }
        ],
    }
    board = Storyboard.model_validate(payload)
    shot = board.scenes[0].shots[0]
    assert shot.foreshadowingTag == ForeshadowingTag(
        role='plant',
        pairId='cup-clue',
        assetKey='@prop_red-cup',
    )
    assert shot.sources == (
        Citation(assetId=doc_id, locator='L1', excerpt='红茶杯放在桌角。'),
    )
    assert count_prop_shot_references(board.assets[0], board.scenes) == (1, True)
    assert count_prop_shot_references(board.assets[1], board.scenes) == (1, False)

    assert estimate_dialogue_duration_ms('一二三四五六七八九十甲乙丙丁') == 4000
    assert (
        estimate_dialogue_duration_ms(
            'We will never leave anyone behind on this rainy platform.'
        )
        == 4000
    )
    assert (
        estimate_dialogue_duration_ms(
            '快看那边站台的 train leaves at midnight tonight!'
        )
        == 4000
    )

    from opendirector.domain.creation.drama_registry import (
        DramaAssetSpec,
        compute_storyboard_blast_radius,
        select_core_canvas_anchor_keys,
    )
    from opendirector.domain.creation.drama_script import Shot

    blast_board = Storyboard(
        title='Blast Radius Hyphen Key',
        overview='Stale revision check with hyphenated prop key.',
        assets=(
            DramaAssetSpec(key='char_lead-hero', kind='character', name='主角', description='主角设定', revision=1),
            DramaAssetSpec(key='prop_red-cup', kind='prop', name='红茶杯', description='红茶杯设定', revision=4),
        ),
        scenes=(
            Scene(
                title='Scene 1',
                shots=(
                    Shot(
                        number='1-1-01',
                        durationMs=4000,
                        text='主角拿起红茶杯。',
                        sources=(Citation(assetId=doc_id, locator='L1'),),
                        speakerKey='@char_lead-hero@v1-换装态',
                        dialogue='茶杯裂了。',
                        propKeys=('prop_red-cup',),
                        pinnedAssetRevisions={'@prop_red-cup@v3-used': 3},
                    ),
                ),
            ),
        ),
    )
    blast = compute_storyboard_blast_radius(blast_board)
    assert blast.staleShotCount == 1
    assert blast.affectedAssetKeys == ('prop_red-cup',)
    assert blast.staleShots[0].staleRefs[0].pinnedRev == 3
    assert blast.staleShots[0].staleRefs[0].currentRev == 4
    assert 'char_lead-hero' in select_core_canvas_anchor_keys(blast_board)


def test_storyboard_model_copy_reconciles_without_mutating_original_frozen_shots():
    from opendirector.domain.creation.drama_continuity import PropTransition
    from opendirector.domain.creation.drama_registry import DramaAssetSpec, DramaStyleSpec, L1Constitution
    from opendirector.domain.creation.drama_script import Shot, ShotAssetStateRef, storyboard_clip_bounds_ms

    doc_id = uuid4()
    prop_base = DramaAssetSpec(key='prop_01', kind='prop', name='怀表', description='完整怀表', revision=2)
    prop_used = DramaAssetSpec(key='prop_01-used', kind='prop', name='受损怀表', description='裂盖怀表', revision=3)
    orig = Storyboard(
        title='Copy Isolation',
        overview='Shallow model_copy must not mutate original shots.',
        assets=(prop_base, prop_used),
        scenes=(
            Scene(
                title='Scene 1',
                shots=(
                    Shot(
                        number='1-1-01',
                        durationMs=3000,
                        text='主角握紧怀表。',
                        sources=(Citation(assetId=doc_id, locator='L1'),),
                        propKeys=('prop_01',),
                        dominantSubjectKey='prop_01',
                        propStateRefs=(ShotAssetStateRef(assetKey='@prop_01', stateKey='intact'),),
                        propTransitions=(
                            PropTransition(
                                assetKey='@prop_01',
                                location='placed',
                                detail='桌上',
                            ),
                        ),
                        pinnedAssetRevisions={'prop_01': 2},
                        excludedPropKeys=('prop_01-used',),
                    ),
                ),
            ),
        ),
    )

    orig_shot_ref = orig.scenes[0].shots[0]
    copied = orig.model_copy(update={'assets': (prop_base,)})

    assert orig.scenes[0].shots[0] is orig_shot_ref
    assert orig_shot_ref.propKeys == ('prop_01',)
    assert orig_shot_ref.dominantSubjectKey == 'prop_01'
    assert orig_shot_ref.propStateRefs == (ShotAssetStateRef(assetKey='@prop_01', stateKey='intact'),)
    assert len(orig_shot_ref.propTransitions) == 1
    assert orig_shot_ref.pinnedAssetRevisions == {'prop_01': 2}
    assert orig_shot_ref.excludedPropKeys == ('prop_01-used',)

    copied_shot = copied.scenes[0].shots[0]
    assert copied_shot is not orig_shot_ref
    assert copied_shot.propKeys == ()
    assert copied_shot.dominantSubjectKey is None
    assert copied_shot.propStateRefs == ()
    assert copied_shot.propTransitions == ()
    assert copied_shot.pinnedAssetRevisions == {}
    assert copied_shot.excludedPropKeys == ('prop_01',)

    short_style_board = orig.model_copy(update={'style': DramaStyleSpec(maxClipDurationMs=3000)})
    assert storyboard_clip_bounds_ms(short_style_board) == (3000, 3000)
    short_rt_dict = Storyboard.model_validate(short_style_board.model_dump())
    short_rt_json = Storyboard.model_validate_json(short_style_board.model_dump_json())
    assert storyboard_clip_bounds_ms(short_rt_dict) == (3000, 3000)
    assert storyboard_clip_bounds_ms(short_rt_json) == (3000, 3000)
    assert 'minClipDurationMs' not in short_rt_json.style.model_fields_set
    assert DramaStyleSpec(maxClipDurationMs=3000).model_copy(update={'maxClipDurationMs': 8000}).minClipDurationMs == 4000

    conflicting_l1_and_short_style = orig.model_copy(
        update={
            'l1Constitution': L1Constitution(minClipDurationSec=4, maxClipDurationSec=8),
            'style': DramaStyleSpec(maxClipDurationMs=3000),
        }
    )
    for candidate in (
        conflicting_l1_and_short_style,
        Storyboard.model_validate(conflicting_l1_and_short_style.model_dump()),
        Storyboard.model_validate_json(conflicting_l1_and_short_style.model_dump_json()),
    ):
        assert 'minClipDurationMs' not in candidate.style.model_fields_set
        with pytest.raises(ValueError, match='minClipDurationMs'):
            storyboard_clip_bounds_ms(candidate)

    explicit_default_min_override = orig.model_copy(
        update={
            'l1Constitution': L1Constitution(minClipDurationSec=6, maxClipDurationSec=10),
            'style': DramaStyleSpec(minClipDurationMs=4000),
        }
    )
    for candidate in (
        explicit_default_min_override,
        Storyboard.model_validate(explicit_default_min_override.model_dump()),
        Storyboard.model_validate_json(explicit_default_min_override.model_dump_json()),
    ):
        assert storyboard_clip_bounds_ms(candidate) == (4000, 10000)

    assert L1Constitution(maxClipDurationSec=3).minClipDurationSec == 3
