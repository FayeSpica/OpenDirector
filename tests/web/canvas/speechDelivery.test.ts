import assert from "node:assert/strict";
import { test } from "node:test";
import { copySubject, copyGenerationSettings, sameNodeData, isGenerationSettings, validSpeechDelivery } from "../../../apps/web/src/features/canvas/dataBoundary.ts";
import { createDocument, createNode, DEFAULT_SETTINGS } from "../../../apps/web/src/features/providers/model.ts";
import { parseDocument, serializeDocument } from "../../../apps/web/src/features/canvas/storage.ts";
import { rebaseCanvasDocument, resolveNodeConflicts } from "../../../apps/web/src/backend/canvasRebase.ts";

test("structured delivery survives save/reopen without sharing mutable character or line settings", () => {
  const delivery = { emotion: "happy" as const, speed: .9, pitch: -2, volume: .8 };
  const subject = createNode("subject", undefined, { subject: {
    description: "", category: "character", auxiliaries: [], defaultSpeechDelivery: delivery,
  } });
  const settings = { ...DEFAULT_SETTINGS, mode: "audio" as const, speechSubjectId: subject.id,
    speechDeliveryMode: "override" as const, speechDelivery: delivery };
  const line = createNode("audio", undefined, { settings });
  const saved = serializeDocument({ ...createDocument(), nodes: [subject, line] });
  assert.ok(saved.ok);
  const reopened = parseDocument(saved.value);
  assert.ok(reopened.ok);
  assert.deepEqual(reopened.value.nodes, [subject, line]);
  assert.notEqual(copySubject(subject.data.subject!).defaultSpeechDelivery, delivery);
  assert.notEqual(copyGenerationSettings(settings).speechDelivery, delivery);
  assert.equal(sameNodeData(subject.data, { ...subject.data, subject: {
    ...subject.data.subject!, defaultSpeechDelivery: { ...delivery, emotion: "sad" },
  } }), false);
  assert.equal(sameNodeData(line.data, { ...line.data, settings: { ...settings,
    speechDelivery: { ...delivery, speed: 1.2 },
  } }), false);
  for (const invalid of [{ ...delivery, volume: 0 }, { ...delivery, speed: 2.1 },
    { ...delivery, pitch: 1.5 }, { ...delivery, emotion: "invented" }])
    assert.equal(validSpeechDelivery(invalid), false);
});

test("concurrent delivery conflicts keep a complete selected audio group after save/reopen", () => {
  const delivery = { emotion: "happy" as const, speed: .9, pitch: -2, volume: .8 };
  const initial = { ...DEFAULT_SETTINGS, mode: "audio" as const, speechSubjectId: "first",
    speechDeliveryMode: "override" as const, speechDelivery: delivery };
  const node = createNode("audio", undefined, { settings: initial });
  const base = { ...createDocument(), nodes: [node] };
  const mine = { ...initial, speechDelivery: { ...delivery, emotion: "angry" as const } };
  for (const theirs of [
    { ...initial, speechDeliveryMode: "none" as const, speechDelivery: undefined },
    { ...initial, speechSubjectId: "second" },
    { ...initial, speechDeliveryMode: "inherit" as const },
  ]) {
    const local = { ...base, nodes: [{ ...node, data: { ...node.data, prompt: "local words", settings: mine } }] };
    const remote = { ...base, nodes: [{ ...node, position: { x: 200, y: 100 }, data: { ...node.data, settings: theirs } }] };
    const result = rebaseCanvasDocument(base, local, remote);
    assert.deepEqual(result.conflicts.map((entry) => entry.groups), [["audio_parameters"]]);
    for (const choice of ["keepMine", "takeTheirs"] as const) {
      const resolved = resolveNodeConflicts(result, { [node.id]: choice });
      const saved = serializeDocument(resolved);
      assert.ok(saved.ok);
      const reopened = parseDocument(saved.value);
      assert.ok(reopened.ok);
      const current = reopened.value.nodes[0]!;
      const expected = choice === "keepMine" ? mine : theirs;
      for (const key of ["speechSubjectId", "speechDeliveryMode", "speechDelivery"] as const)
        assert.deepEqual(current.data.settings?.[key], expected[key]);
      assert.equal(current.data.prompt, "local words");
      assert.deepEqual(current.position, remote.nodes[0]!.position);
    }
  }
});
