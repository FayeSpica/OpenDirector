import test from "node:test";
import assert from "node:assert/strict";
import {
  encodeWav,
  thinker,
  thinkerUrl,
  thinkerModel,
} from "../../../apps/web/src/features/canvas/realtime/thinker.ts";
import { setImmediate as tick } from "node:timers/promises";
test("Thinker WAV is mono PCM16 at 16 kHz", () => {
  const wav = Buffer.from(encodeWav([Int16Array.of(22, -143)]), "base64");
  assert.equal(wav.readUInt16LE(22), 1);
  assert.equal(wav.readUInt32LE(24), 16000);
  assert.equal(wav.readUInt16LE(34), 16);
  assert.equal(wav.readInt16LE(46), -143);
});
test("Thinker local VAD, tool continuation and interruption without any network", async (t) => {
  const session = new AbortController();
  let calls = 0,
    executed = 0,
    failed = false,
    reply = "";
  const requests: AbortSignal[] = [];
  t.mock.method(
    globalThis,
    "fetch",
    async (url: string, options: RequestInit) => {
      assert.equal(url, thinkerUrl + "/chat/completions");
      assert.equal(options.credentials, "omit");
      const body = JSON.parse(String(options.body));
      assert.equal(body.model, thinkerModel);
      requests.push(options.signal!);
      calls++;
      if (calls === 3)
        return new Promise((_r, reject) =>
          options.signal!.addEventListener("abort", () => reject(Error())),
        );
      if (calls === 2) assert.equal(body.messages.at(-1).tool_call_id, "one");
      return Response.json({
        choices: [
          {
            message:
              calls === 1
                ? {
                    tool_calls: [
                      {
                        id: "one",
                        function: { name: "example", arguments: "{}" },
                      },
                    ],
                  }
                : { content: "done" },
          },
        ],
      });
    },
  );
  const speech = thinker({
    signal: session.signal,
    locale: "zh-CN",
    ready() {},
    thinking() {},
    interrupt() {},
    error() {
      failed = true;
    },
    reply(s) {
      reply = s;
    },
    tools: [{ name: "example", description: "local", parameters: {} }],
    execute: async () => {
      executed++;
      return { status: "applied" };
    },
  });
  const frames = (n: number, sample: number) => {
    for (let i = 0; i < n; i++) speech.append(new Int16Array(960).fill(sample));
  };
  frames(25, 0);
  frames(4, 800);
  frames(8, 0);
  assert.equal(calls, 0);
  frames(1, 0);
  await tick();
  assert.equal(reply, "done");
  assert.equal(executed, 1);
  frames(4, 1100);
  frames(9, 0);
  assert.equal(calls, 3);
  frames(3, 1000);
  assert.equal(requests[2].aborted, true);
  session.abort();
  frames(10, 0);
  await tick();
  assert.equal(calls, 3);
  assert.equal(failed, false);
});
