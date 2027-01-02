"""MiniMax delivery: shared commands and mocked provider HTTP, no live synthesis."""
import json
from pathlib import Path
import subprocess
from uuid import uuid4

import httpx
import pytest

from opendirector.domain.creation.generation import AudioParameters, SpeechDelivery
from opendirector.domain.creation.editors import SubjectData
from opendirector.domain.input_rules import input_rules
from opendirector.application.library.voice_library import VoiceLibrary
from opendirector.infrastructure.model_configs import ModelConfigs
from opendirector.infrastructure.creation_projects import CreationProjects
from opendirector.infrastructure.local_projects import LocalProjects
from test_creation_canvas_service import project, send, ver
from test_creation_generation_service import anyio_backend
from test_creation_parameters import setup, submit, done

pytestmark = pytest.mark.cpu
BASE = dict(emotion='happy', speed=.9, pitch=-2, volume=.8)


@pytest.mark.parametrize('initial', [BASE, None])
@pytest.mark.parametrize('changed', [{**BASE, 'emotion': 'angry'}, None])
def test_prompt_edits_preserve_saved_delivery_after_default_changes(project, initial, changed):
    store, pid, session = project
    doc_id, subject, line = (uuid4() for _ in range(3))
    assert send(store, pid, 'creation.batch', session=session, operations=[
        dict(type='editor.create', payload=dict(document=dict(id=doc_id, projectId=pid, kind='subject',
             data=dict(defaultSpeechDelivery=initial)))),
        dict(type='canvas.show', payload=dict(item=dict(id=subject, projectId=pid, kind='subject',
             binding=dict(role='editor', objectRef=dict(id=doc_id, kind='subject'))))),
        dict(type='generationSpec.create', payload=dict(spec=dict(id=line, projectId=pid, kind='audio',
             prompt='First line.', parameters=dict(speechSubjectId=subject)))),
    ]).status == 'applied'
    document = store.snapshot(pid).editorDocuments[0]
    updated = document.model_dump(mode='json')
    updated['data']['defaultSpeechDelivery'] = changed
    assert send(store, pid, 'editor.save', session=session, versions=[ver('editor_document', document)],
                document=updated).status in {'applied', 'noop'}
    cold = CreationProjects(LocalProjects(store.local.repository))
    spec = cold.snapshot(pid).generationSpecs[0]
    updated = spec.model_dump(mode='json')
    updated['prompt'] = 'Only the words changed.'
    assert send(cold, pid, 'generationSpec.update', session=session,
                versions=[ver('generation_spec', spec)], spec=updated).status == 'applied'
    reopened = CreationProjects(LocalProjects(store.local.repository)).snapshot(pid).generationSpecs[0]
    assert reopened.prompt == 'Only the words changed.'
    assert (reopened.parameters.speechDelivery.model_dump() if reopened.parameters.speechDelivery else None) == initial


@pytest.mark.parametrize('remote_edit', ['none', 'character', 'inherit'])
@pytest.mark.parametrize('choice', ['keepMine', 'takeTheirs'])
def test_delivery_conflict_resolution_commits_and_cold_reopens(project, remote_edit, choice):
    store, pid, session = project
    subjects = [uuid4(), uuid4()]
    for subject in subjects:
        doc_id = uuid4()
        assert send(store, pid, 'creation.batch', session=session, operations=[
            dict(type='editor.create', payload=dict(document=dict(id=doc_id, projectId=pid, kind='subject',
                 data=dict(defaultSpeechDelivery=BASE)))),
            dict(type='canvas.show', payload=dict(item=dict(id=subject, projectId=pid, kind='subject',
                 binding=dict(role='editor', objectRef=dict(id=doc_id, kind='subject'))))),
        ]).status == 'applied'
    sid = uuid4()
    parameters = dict(speechSubjectId=str(subjects[0]), speechDeliveryMode='override', speechDelivery=BASE)
    assert send(store, pid, 'generationSpec.create', session=session, spec=dict(id=sid, projectId=pid,
                kind='audio', prompt='Original words.', parameters=parameters)).status == 'applied'
    script = '''
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { rebaseCanvasDocument, resolveNodeConflicts } from './apps/web/src/backend/canvasRebase.ts';
import { createDocument, createNode, DEFAULT_SETTINGS } from './apps/web/src/features/providers/model.ts';
import { parseDocument, serializeDocument } from './apps/web/src/features/canvas/storage.ts';
const input = JSON.parse(readFileSync(0, 'utf8'));
const initial = { ...DEFAULT_SETTINGS, mode: 'audio', ...input.parameters };
const node = createNode('audio', undefined, { settings: initial });
const base = { ...createDocument(), nodes: [node] };
const mine = { ...initial, speechDelivery: { ...initial.speechDelivery, emotion: 'angry' } };
const theirs = { ...initial };
if (input.remote === 'none') { theirs.speechDeliveryMode = 'none'; delete theirs.speechDelivery; }
if (input.remote === 'character') theirs.speechSubjectId = input.other;
if (input.remote === 'inherit') theirs.speechDeliveryMode = 'inherit';
const document = (settings) => ({ ...base, nodes: [{ ...node, data: { ...node.data, settings } }] });
const result = rebaseCanvasDocument(base, document(mine), document(theirs));
assert.deepEqual(result.conflicts[0]?.groups, ['audio_parameters']);
const saved = serializeDocument(resolveNodeConflicts(result, { [node.id]: input.choice }));
assert.ok(saved.ok);
const reopened = parseDocument(saved.value);
assert.ok(reopened.ok);
console.log(JSON.stringify(reopened.value.nodes[0].data.settings));
'''
    result = subprocess.run(['node', '--input-type=module', '--eval', script],
        input=json.dumps(dict(parameters=parameters, remote=remote_edit, choice=choice, other=str(subjects[1]))),
        text=True, capture_output=True, check=True, cwd=Path(__file__).resolve().parents[3])
    selected = json.loads(result.stdout)
    spec = store.snapshot(pid).generationSpecs[0]
    updated = spec.model_dump(mode='json')
    updated['parameters'] = {key: selected[key] for key in
        ('speechSubjectId', 'speechDeliveryMode', 'speechDelivery') if key in selected}
    assert send(store, pid, 'generationSpec.update', session=session,
                versions=[ver('generation_spec', spec)], spec=updated).status in {'applied', 'noop'}
    reopened = CreationProjects(LocalProjects(store.local.repository)).snapshot(pid).generationSpecs[0].parameters
    expected_mode = 'override' if choice == 'keepMine' else ('inherit' if remote_edit == 'inherit' else
                    'none' if remote_edit == 'none' else 'override')
    assert reopened.speechDeliveryMode == expected_mode
    assert str(reopened.speechSubjectId) == str(subjects[1] if choice == 'takeTheirs' and remote_edit == 'character' else subjects[0])
    expected = None if expected_mode == 'none' else {**BASE, 'emotion': 'angry' if choice == 'keepMine' else 'happy'}
    assert (reopened.speechDelivery.model_dump() if reopened.speechDelivery else None) == expected


@pytest.mark.parametrize('action', ['reselect', 'refresh', 'character'])
def test_explicit_inheritance_or_character_selection_uses_current_default(project, action):
    store, pid, session = project
    doc, subject, sid, other_doc, other_subject = (uuid4() for _ in range(5))
    updated_default = {**BASE, 'emotion': 'sad', 'pitch': 3}
    for document, item, delivery in [(doc, subject, BASE), (other_doc, other_subject, updated_default)]:
        assert send(store, pid, 'creation.batch', session=session, operations=[
            dict(type='editor.create', payload=dict(document=dict(id=document, projectId=pid, kind='subject',
                 data=dict(defaultSpeechDelivery=delivery)))),
            dict(type='canvas.show', payload=dict(item=dict(id=item, projectId=pid, kind='subject',
                 binding=dict(role='editor', objectRef=dict(id=document, kind='subject'))))),
        ]).status == 'applied'
    assert send(store, pid, 'generationSpec.create', session=session, spec=dict(id=sid, projectId=pid,
                kind='audio', parameters=dict(speechSubjectId=subject))).status == 'applied'
    document = next(d for d in store.snapshot(pid).editorDocuments if d.id == doc)
    updated = document.model_dump(mode='json')
    updated['data']['defaultSpeechDelivery'] = updated_default
    assert send(store, pid, 'editor.save', session=session, versions=[ver('editor_document', document)],
                document=updated).status == 'applied'
    if action == 'reselect':
        spec = store.snapshot(pid).generationSpecs[0]
        updated = spec.model_dump(mode='json')
        updated['parameters']['speechDeliveryMode'] = 'override'
        assert send(store, pid, 'generationSpec.update', session=session,
                    versions=[ver('generation_spec', spec)], spec=updated).status == 'applied'
    spec = store.snapshot(pid).generationSpecs[0]
    updated = spec.model_dump(mode='json')
    if action == 'character':
        updated['parameters']['speechSubjectId'] = str(other_subject)
    elif action == 'refresh':
        updated['parameters']['speechDelivery'] = updated_default
    else:
        updated['parameters']['speechDeliveryMode'] = 'inherit'
    assert send(store, pid, 'generationSpec.update', session=session,
                versions=[ver('generation_spec', spec)], spec=updated).status == 'applied'
    reopened = CreationProjects(LocalProjects(store.local.repository)).snapshot(pid).generationSpecs[0]
    assert reopened.parameters.speechDeliveryMode == 'inherit'
    assert reopened.parameters.speechDelivery.model_dump() == updated_default


def test_delivery_limits_and_legacy_omission():
    assert 'speechDelivery' not in AudioParameters().model_dump()
    assert 'defaultSpeechDelivery' not in SubjectData().model_dump()
    for key, value in [('speed', .49), ('speed', 2.01), ('pitch', -13), ('pitch', 1.5),
                       ('volume', 0), ('volume', 10.01), ('emotion', 'invented'), ('speed', float('nan'))]:
        with pytest.raises(ValueError):
            SpeechDelivery.model_validate({**BASE, key: value})


def test_model_specific_emotions():
    config = dict(kind='audio', protocol='openai', url='https://api.minimax.cn/v1', connectionType='api')
    modern = input_rules({**config, 'modelId': 'speech-2.8-hd'})['speechEmotions']
    assert 'fluent' in modern and 'whisper' not in modern
    assert 'whisper' in input_rules({**config, 'modelId': 'speech-2.6-turbo'})['speechEmotions']
    assert 'fluent' not in input_rules({**config, 'modelId': 'speech-02-hd'})['speechEmotions']


def test_later_character_default_does_not_change_saved_unconfigured_line(project):
    store, pid, session = project
    doc_id, subject, old_line, new_line = (uuid4() for _ in range(4))
    assert send(store, pid, 'creation.batch', session=session, operations=[
        dict(type='editor.create', payload=dict(document=dict(id=doc_id, projectId=pid, kind='subject', data={}))),
        dict(type='canvas.show', payload=dict(item=dict(id=subject, projectId=pid, kind='subject',
             binding=dict(role='editor', objectRef=dict(id=doc_id, kind='subject'))))),
        dict(type='generationSpec.create', payload=dict(spec=dict(id=old_line, projectId=pid,
             kind='audio', prompt='Existing line.', parameters=dict(speechSubjectId=subject)))),
    ]).status == 'applied'
    document = store.snapshot(pid).editorDocuments[0]
    changed = document.model_dump(mode='json')
    changed['data']['defaultSpeechDelivery'] = BASE
    assert send(store, pid, 'editor.save', session=session, versions=[ver('editor_document', document)],
                document=changed).status == 'applied'
    assert send(store, pid, 'generationSpec.create', session=session, spec=dict(id=new_line, projectId=pid,
                kind='audio', prompt='New line.', parameters=dict(speechSubjectId=subject))).status == 'applied'
    reopened = CreationProjects(LocalProjects(store.local.repository)).snapshot(pid)
    lines = {spec.id: spec.parameters for spec in reopened.generationSpecs}
    assert lines[old_line].speechDelivery is None
    assert lines[new_line].speechDelivery.model_dump() == BASE


def test_character_defaults_line_override_clear_and_cold_reopen(project):
    store, pid, session = project
    doc_id, subject = uuid4(), uuid4()
    assert send(store, pid, 'creation.batch', session=session, operations=[
        dict(type='editor.create', payload=dict(document=dict(id=doc_id, projectId=pid, kind='subject',
             data=dict(defaultSpeechDelivery=BASE)))),
        dict(type='canvas.show', payload=dict(item=dict(id=subject, projectId=pid, kind='subject',
             binding=dict(role='editor', objectRef=dict(id=doc_id, kind='subject'))))),
    ]).status == 'applied'
    ids = [uuid4() for _ in range(3)]
    for sid in ids:
        assert send(store, pid, 'generationSpec.create', session=session, spec=dict(id=sid, projectId=pid,
            kind='audio', prompt='Hello.', parameters=dict(speechSubjectId=subject))).status == 'applied'
    snapshot = store.snapshot(pid)
    assert all(s.parameters.speechDelivery.model_dump() == BASE for s in snapshot.generationSpecs)
    for sid, mode, value in [(ids[1], 'override', {**BASE, 'emotion': 'sad', 'speed': 1.2}),
                              (ids[2], 'none', BASE)]:
        spec = next(s for s in store.snapshot(pid).generationSpecs if s.id == sid)
        updated = spec.model_dump(mode='json')
        updated['parameters'].update(speechDeliveryMode=mode, speechDelivery=value)
        assert send(store, pid, 'generationSpec.update', session=session,
                    versions=[ver('generation_spec', spec)], spec=updated).status == 'applied'
    cold = CreationProjects(LocalProjects(store.local.repository))
    saved = {s.id: s.parameters for s in cold.snapshot(pid).generationSpecs}
    assert saved[ids[0]].speechDelivery.model_dump() == BASE
    assert saved[ids[1]].speechDelivery.emotion == 'sad' and saved[ids[1]].speechDelivery.speed == 1.2
    assert saved[ids[2]].speechDelivery is None and saved[ids[2]].speechDeliveryMode == 'none'
    doc = cold.snapshot(pid).editorDocuments[0]
    changed = doc.model_dump(mode='json')
    changed['data']['defaultSpeechDelivery'] = {**BASE, 'pitch': 3}
    assert send(cold, pid, 'editor.save', session=session,
                versions=[ver('editor_document', doc)], document=changed).status == 'applied'
    assert {s.id: s.parameters for s in cold.snapshot(pid).generationSpecs} == saved
    spec = next(s for s in cold.snapshot(pid).generationSpecs if s.id == ids[1])
    updated = spec.model_dump(mode='json')
    updated['parameters']['speechDeliveryMode'] = 'inherit'
    assert send(cold, pid, 'generationSpec.update', session=session,
                versions=[ver('generation_spec', spec)], spec=updated).status == 'applied'
    reopened = CreationProjects(LocalProjects(store.local.repository)).snapshot(pid)
    assert next(s for s in reopened.generationSpecs if s.id == ids[1]).parameters.speechDelivery.pitch == 3


@pytest.mark.anyio
@pytest.mark.parametrize('delivery', [BASE, dict(emotion=None, speed=1., pitch=0, volume=1.), None])
async def test_exact_minimax_wire_and_execution_are_frozen(project, delivery, public_cdn):
    calls = []
    audio = subprocess.run(['ffmpeg', '-v', 'error', '-f', 'lavfi', '-i', 'anullsrc=r=24000:cl=mono',
        '-t', '0.2', '-threads', '1', '-f', 'mp3', 'pipe:1'], capture_output=True, check=True).stdout
    def handler(request):
        if request.url.path == '/v1/get_voice':
            return httpx.Response(200, json=dict(base_resp=dict(status_code=0), system_voice=[dict(voice_id='male-qn-qingse', voice_name='Narrator')]))
        if request.method == 'POST':
            calls.append(json.loads(request.content))
            return httpx.Response(200, json=dict(base_resp=dict(status_code=0),
                data=dict(status=2, audio='https://93.184.215.14/speech.mp3')))
        if request.method == 'GET' and request.url.host == '93.184.215.14':
            return httpx.Response(200, content=audio, headers={'content-type': 'audio/mpeg'})
        raise AssertionError(f'Unexpected request: {request.method} {request.url}')
    runner, item, sid = setup(project, 'audio', dict(voice='male-qn-qingse', speechDeliveryMode='override',
        speechDelivery=delivery), handler, model='speech-2.8-hd', url='https://api.minimax.cn/v1', connection_type='api')
    store, pid, session = project
    runner.voices = VoiceLibrary(ModelConfigs(store.local.repository), httpx.MockTransport(handler))
    try:
        _, receipt = await submit(project, runner, item, sid)
        assert receipt.status == 'accepted', receipt.model_dump_json(indent=2)
        await done(runner)
        job = store.snapshot(pid).jobs[-1]
        assert job.status == 'succeeded', job.errorDetails
        expected = dict(voice_id='male-qn-qingse')
        if delivery is not None:
            expected.update(speed=delivery['speed'], pitch=delivery['pitch'], vol=delivery['volume'])
            if delivery['emotion'] is not None:
                expected['emotion'] = delivery['emotion']
        assert calls == [dict(model='speech-2.8-hd', text='Make an output', stream=False,
            voice_setting=expected, audio_setting=dict(format='mp3'), output_format='url')]
        assert (job.execution.speechDelivery.model_dump() if job.execution.speechDelivery else None) == delivery
        current = next(s for s in store.snapshot(pid).generationSpecs if s.id == sid)
        changed = current.model_dump(mode='json')
        changed['parameters'].update(speechDeliveryMode='none', speechDelivery=None)
        assert send(store, pid, 'generationSpec.update', session=session,
                    versions=[ver('generation_spec', current)], spec=changed).status == 'applied'
        reopened = CreationProjects(LocalProjects(store.local.repository)).snapshot(pid)
        assert reopened.jobs[-1].execution == job.execution
        assert reopened.jobs[-1].inputSnapshot == job.inputSnapshot
        assert len(calls) == 1
    finally:
        await runner.close()


@pytest.mark.anyio
@pytest.mark.parametrize('model,url,emotion', [('speech-2.8-hd', 'https://api.minimax.cn/v1', 'whisper'),
    ('tts-1', 'https://api.openai.com/v1', 'happy')])
async def test_unsupported_controls_fail_before_http(project, model, url, emotion):
    calls = []
    runner, item, sid = setup(project, 'audio', dict(voice='male-qn-qingse', speechDeliveryMode='override',
        speechDelivery={**BASE, 'emotion': emotion}), lambda request: calls.append(request),
        model=model, url=url, connection_type='api')
    try:
        _, receipt = await submit(project, runner, item, sid)
        assert receipt.status == 'rejected', receipt
        assert not calls
    finally:
        await runner.close()
