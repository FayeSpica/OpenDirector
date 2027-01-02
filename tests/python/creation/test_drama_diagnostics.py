from uuid import uuid4

import pytest
from drama_fixtures import make_asset, make_shot, state_ref
from opendirector.domain.creation.drama_registry import (
    filter_structural_registry_props,
    select_core_canvas_anchor_keys,
    should_admit_prop_to_registry,
)
from opendirector.domain.creation.drama_script import ForeshadowingTag, Scene, ShotDialogueSpec, Storyboard

pytestmark = pytest.mark.cpu


def test_registry_keeps_story_relevant_props_and_replaces_discarded_asset_tokens():
    doc_id = uuid4()
    raw_assets = (
        make_asset(
            'char_01', 'character', '护工', description='45岁夜班男护工，深蓝工作服，左眉一道浅疤',
            anchor='45岁东亚男性，左眉浅疤，寸头', baseOutfit='深蓝工作服',
        ),
        make_asset(
            'char_02', 'character', '护士', description='30岁急诊女护士，浅青洗手衣，马尾利落',
            anchor='30岁女性，高马尾，冷白肤色', baseOutfit='浅青色洗手衣',
        ),
        make_asset(
            'scene_01', 'scene', '值班监控室', description='四面监视屏泛冷蓝光，中央长桌摆着值班登记簿',
            anchor='四面监视屏冷蓝光监控室', spatialTopology='左门右窗，中央长桌',
        ),
        make_asset(
            'prop_cup', 'prop', '水杯', description='透明玻璃水杯，杯沿留有半枚暗红口红印', anchor='透明玻璃水杯',
            stateVariants={'initial': '满水透明玻璃杯', '1-1-03+': '水已倒空、杯沿露出暗红口红印'},
        ),
        make_asset('prop_wipe', 'prop', '清洁纸巾', description='印有急诊科批号的铝箔包装清洁纸巾', anchor='银色铝箔包装清洁纸巾'),
        make_asset(
            'prop_bin', 'prop', '回收箱', description='桌下灰黑色脚踏回收箱，箱沿卡着撕碎的值班签条', anchor='灰黑色脚踏回收箱',
            isPlotCritical=True,
        ),
        make_asset('prop_kiosk', 'prop', '路边旧报亭', description='窗外一闪而过的铁皮旧报亭', anchor='绿色铁皮旧报亭'),
    )

    raw_scenes = (
        Scene(
            sceneId='1-1',
            title='第一场 值班监控室',
            shots=(
                make_shot(
                    '1-1-01', 3000, '护工走进监控室，顺手把水杯放在桌角，手肘擦过桌上的清洁纸巾。', doc_id, 'L1',
                    shotKey='s01_sh001', characterKeys=('char_01',), sceneKey='scene_01',
                    propKeys=('prop_cup', 'prop_wipe', 'prop_kiosk'), shotSizeAndAngle='中景·正面平视',
                    cameraMove='固定', subjectRefs=(state_ref('@char_01'),), environmentRef=state_ref('@scene_01'),
                    propStateRefs=(state_ref('@prop_cup', stateKey='initial'), state_ref('@prop_wipe'), state_ref('@prop_kiosk')),
                    firstFrame='@scene_01内，窗外可见@prop_kiosk，@char_01站在长桌右侧，手握@prop_cup，桌角摆着@prop_wipe。',
                    actionAndLanding='@char_01放下@prop_cup，手肘轻碰@prop_wipe滑至桌沿。',
                    foreshadowingTag=ForeshadowingTag(role='plant', pairId='dna-wipe'), tensionIntensity=3,
                    segmentArchetype='establish',
                ),
                make_shot(
                    '1-1-02', 3500, '护士推门质问护工水杯里的残留物。', doc_id, 'L2', shotKey='s01_sh002',
                    characterKeys=('char_02', 'char_01'), sceneKey='scene_01', propKeys=('prop_cup', 'prop_bin'),
                    speakerKey='char_02', dialogue='这只水杯和回收箱里的签条，你打算怎么解释？',
                    shotSizeAndAngle='近景·越肩平视', cameraMove='固定', subjectRefs=(state_ref('@char_02'),),
                    counterpartRefs=('@char_01',), environmentRef=state_ref('@scene_01'),
                    propStateRefs=(state_ref('@prop_cup'), state_ref('@prop_bin')),
                    firstFrame='@char_02站在桌左紧盯@prop_cup，桌下露着@prop_bin。',
                    actionAndLanding='@char_02指尖敲向桌面，逼视@char_01。',
                    dialogueSpec=ShotDialogueSpec(
                        speakerRef='@char_02', speakerLabel='护士', emotionTone='冷静质问',
                        deliveryMode='on_screen', line='护士：“这只水杯和回收箱里的签条，你打算怎么解释？”',
                    ),
                    tensionIntensity=6, segmentArchetype='clash',
                ),
                make_shot(
                    '1-1-03', 3000, '特写清洁纸巾被护工攥进掌心，水杯口红印暴露。', doc_id, 'L3', shotKey='s01_sh003',
                    characterKeys=('char_01', 'char_02'), sceneKey='scene_01',
                    propKeys=('prop_cup', 'prop_wipe'), speakerKey='char_01', shotSizeAndAngle='特写·桌面斜俯',
                    cameraMove='从杯沿移焦至攥紧的手指', subjectRefs=(state_ref('@char_01'),),
                    environmentRef=state_ref('@scene_01'),
                    propStateRefs=(state_ref('@prop_cup', stateKey='1-1-03+'), state_ref('@prop_wipe')),
                    firstFrame='@prop_cup杯沿露出暗红印记，旁边是铝箔@prop_wipe。',
                    actionAndLanding='@char_01五指收拢将@prop_wipe死死攥进掌心。',
                    speech=ShotDialogueSpec(
                        speakerRef='@char_01', speakerLabel='护工', emotionTone='低沉压抑',
                        deliveryMode='off_screen', isContinuation=True, line='你来晚了半小时。',
                    ),
                    foreshadowingTag=ForeshadowingTag(role='payoff', pairId='dna-wipe'), tensionIntensity=9,
                    segmentArchetype='climax',
                ),
            ),
        ),
    )

    assert should_admit_prop_to_registry(raw_assets[3], raw_scenes) is True
    assert should_admit_prop_to_registry(raw_assets[4], raw_scenes) is True
    assert should_admit_prop_to_registry(raw_assets[5], raw_scenes) is True
    assert should_admit_prop_to_registry(raw_assets[6], raw_scenes) is False

    kept_assets, cleaned_scenes = filter_structural_registry_props(raw_assets, raw_scenes)
    kept_names = {a.name for a in kept_assets}
    assert {'护工', '护士', '值班监控室', '水杯', '清洁纸巾', '回收箱'} == kept_names
    assert '路边旧报亭' not in kept_names

    assert '@prop_kiosk' not in (cleaned_scenes[0].shots[0].firstFrame or '')
    assert '路边旧报亭' in (cleaned_scenes[0].shots[0].firstFrame or '')

    sb = Storyboard(
        title='零点监控室',
        overview='急诊护士追查监控室水杯与纸巾线索。',
        visualMotifPolarity='冷蓝电子屏硬光 → 暗红玻璃反光',
        assets=kept_assets,
        scenes=cleaned_scenes,
    )

    core_keys = select_core_canvas_anchor_keys(sb)
    assert {'char_01', 'char_02', 'scene_01'} <= core_keys
