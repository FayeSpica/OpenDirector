import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import { PROVIDER_PRESETS } from "../../../apps/web/src/features/providers/providerPresets.ts";
import sources from "../../../apps/web/src/features/providers/modelBrands.json" with { type: "json" };
import { modelBrand } from "../../../apps/web/src/features/providers/modelBrands.ts";

test("every provider preset resolves an explicit logo without a model fallback", () => {
  const missing = PROVIDER_PRESETS.filter(({ logoOrganization }) =>
    !logoOrganization?.trim() || !modelBrand("", logoOrganization)?.file,
  );
  assert.deepEqual(missing.map(({ id }) => id), []);
});

test("model brands recognize organizations and known bare names without assigning unknown aliases", () => {
  assert.equal(modelBrand("MiniMaxAI/MiniMax-H3")?.org, "MiniMaxAI");
  assert.equal(modelBrand("MiniMax-H3")?.org, "MiniMaxAI");
  assert.equal(modelBrand("speech-2.8-hd")?.org, "MiniMaxAI");
  assert.equal(modelBrand("speech-02-turbo")?.org, "MiniMaxAI");
  assert.equal(modelBrand("speech-custom"), undefined);
  assert.equal(modelBrand("kling-4.0")?.file, "kling.svg");
  assert.equal(modelBrand("kling-4.0-flash")?.file, "kling.svg");
  assert.equal(modelBrand("deepseek-ai/DeepSeek-V3")?.name, "DeepSeek");
  assert.equal(modelBrand("Qwen3-Omni")?.name, "Qwen");
  assert.equal(modelBrand("Phi-4")?.name, "Microsoft");
  assert.equal(modelBrand("gpt-4.1")?.file, "openai.svg");
  assert.equal(modelBrand("kimi-k2")?.file, "kimi.svg");
  assert.equal(modelBrand("my-private-model"), undefined);
  assert.equal(modelBrand("", "MiniMaxAI")?.name, "MiniMax");
});

test("brand assets resolve from local files or the installed Lobe dependency", () => {
  const require = createRequire(import.meta.url);
  for (const logo of sources.logos) {
    const file = logo.local
      ? new URL(`../../../apps/web/src/assets/provider-logos/${logo.file}`, import.meta.url)
      : require.resolve(`@lobehub/icons-static-svg/icons/${logo.file}`);
    const bytes = readFileSync(file);
    if (logo.file.endsWith(".png"))
      assert.equal(bytes.subarray(0, 8).toString("hex"), "89504e470d0a1a0a", logo.org);
    else assert.match(bytes.toString(), /<svg[\s>]/, logo.org);
  }
});
