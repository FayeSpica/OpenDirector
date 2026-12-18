import assert from "node:assert/strict";
import test from "node:test";
import {
  FishTurns,
  sessionUpdate,
  toolResult,
} from "../../../apps/web/src/features/canvas/realtime/protocol.ts";
const tools = [
  {
    name: "future_agent_tool",
    description: "fixture",
    parameters: { type: "object" },
  },
];
test("Fish advertises the host catalog without an action enum or audio output", () => {
  const { session } = sessionUpdate("zh-CN", tools);
  assert.deepEqual(session.tools, [{ ...tools[0], type: "function" }]);
  assert.deepEqual(session.output_modalities, ["text"]);
  assert.equal(session.audio.input.format.rate, 24000);
  assert.deepEqual(toolResult("id", { status: "applied" }).item, {
    type: "function_call_output",
    call_id: "id",
    output: '{"status":"applied"}',
  });
});
test("forward structured arguments and correlate exactly one result even after response.done", async () => {
  const turns = new FishTurns(tools);
  turns.start("r");
  let count = 0;
  const run = () =>
    turns.run("r", "id", tools[0].name, '{"nested":{"a":2}}', async (call) => {
      count++;
      assert.deepEqual(call, {
        callId: "id",
        name: tools[0].name,
        arguments: { nested: { a: 2 } },
      });
      return { status: "applied" };
    });
  const first = run(),
    second = run();
  turns.finish("r");
  assert.deepEqual(await first, { status: "applied" });
  assert.equal(await second, undefined);
  assert.equal(count, 1);
});
test("invalid tool data and late calls cannot execute, interruption suppresses stale results", async () => {
  const turns = new FishTurns(tools);
  turns.start("r");
  for (const raw of ["null", "[]", "{"])
    assert.deepEqual(
      await turns.run("r", raw, tools[0].name, raw, async () => assert.fail()),
      { status: "invalid" },
    );
  assert.deepEqual(
    await turns.run("r", "x", "canvas_action", "{}", async () => assert.fail()),
    { status: "invalid" },
  );
  const pending = turns.run("r", "valid", tools[0].name, "{}", async () => ({
    status: "applied",
  }));
  turns.interrupt();
  assert.equal(await pending, undefined);
  assert.equal(
    await turns.run("r", "late", tools[0].name, "{}", async () =>
      assert.fail(),
    ),
    undefined,
  );
});
