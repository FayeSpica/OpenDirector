import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";
import { generationDefaults } from "../../../apps/web/src/features/canvas/generationCatalog.ts";

const hooks = registerHooks({
  load(url, context, nextLoad) {
    if (!url.endsWith(".tsx")) return nextLoad(url, context);
    return { format: "module", shortCircuit: true,
      source: ts.transpileModule(readFileSync(new URL(url), "utf8"), {
        compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ESNext },
      }).outputText };
  },
});
const { MiniMaxSpeechFields } = await import("../../../apps/web/src/features/canvas/MiniMaxSpeechFields.tsx");
const { I18nProvider } = await import("../../../apps/web/src/i18n/I18nProvider.tsx");
hooks.deregister();

test("saved line controls stay independent when a character default is added or changed", () => {
  for (const saved of [undefined, { emotion: "calm" as const, speed: .9, pitch: -2, volume: .8 }]) {
    const html = renderToStaticMarkup(createElement(I18nProvider, {
      children: createElement(MiniMaxSpeechFields, {
        settings: { ...generationDefaults("audio"), speechDelivery: saved },
        subject: { description: "", category: "character", auxiliaries: [],
          defaultSpeechDelivery: { emotion: "angry", speed: 1.8, pitch: 5, volume: 2 } },
        subjectLocked: false, disabled: false, emotions: ["calm", "angry"], updateSettings: () => {},
      }),
    }));
    const emotion = html.match(/<select[^>]*aria-label="(?:Line emotion|这句情绪)"[^>]*>(.*?)<\/select>/s)?.[1];
    assert.ok(emotion);
    assert.match(emotion, new RegExp(`value="${saved?.emotion ?? ""}" selected=""`));
    assert.match(html, new RegExp(`aria-label="(?:Line speed|这句语速)"[^>]*value="${saved?.speed ?? 1}"`));
    assert.match(html, new RegExp(`aria-label="(?:Line pitch|这句音高)"[^>]*value="${saved?.pitch ?? 0}"`));
  }
});

test("switching to music or unified audio retains a visible reset for unsupported saved controls", () => {
  for (const [audioCreationType, audioMode] of [["music", "tts"], ["audio", "unified"]] as const) {
    const settings = { ...generationDefaults("audio"), audioCreationType, audioMode,
      speechDelivery: { emotion: "angry" as const, speed: .9, pitch: -2, volume: .8 } };
    const render = (reset: boolean) => renderToStaticMarkup(createElement(I18nProvider, {
      children: createElement(MiniMaxSpeechFields, {
        settings: reset ? { ...settings, speechDeliveryMode: "none", speechDelivery: undefined } : settings,
        reading: false, subjectLocked: false, disabled: false, emotions: [], updateSettings: () => {},
      }),
    }));
    assert.match(render(false), /value="none"/);
    assert.match(render(false), /Use service defaults|使用服务默认值/);
    assert.match(render(false), /does not support these delivery controls|不支持这些演绎设置/);
    assert.equal(render(true), "");
  }
});
