import assert from "node:assert/strict";
import test from "node:test";
import type { ChatMessage } from "../src/backend/chat.ts";
import { headingCatalogRuntimes, replyModelLine } from "../src/canvas/replyHeading.ts";
import { translate } from "../src/i18n/messages.ts";
import type { Translate } from "../src/i18n/I18nProvider.tsx";

const zh = ((key, params) => translate("zh-CN", key, params)) as Translate;
const en = ((key, params) => translate("en-US", key, params)) as Translate;
const runtimes = [
  { id: "default", label: "Default" }, { id: "codex", label: "Codex" }, { id: "antigravity", label: "Antigravity" },
  { id: "deepseek", label: "DeepSeek Harness" }, { id: "claude", label: "Claude Code" },
] as const;
const reply = (fields: Partial<ChatMessage>) => ({ runtime: undefined, model: undefined, ...fields }) as ChatMessage;

test("a CLI-default turn names the catalog default, as the Agent picker does", () => {
  const catalogs = { codex: [{ id: "gpt-x", label: "GPT X", efforts: [], isDefault: true }, { id: "o", label: "O", efforts: [] }] };
  assert.equal(replyModelLine(reply({ runtime: "codex", modelIsCliDefault: true }), runtimes, catalogs, zh), "GPT X - Codex");
});

test("without a default in the catalog (agy, Pi) or without a catalog, it says CLI default model", () => {
  const agy = { antigravity: [{ id: "gemini", label: "Gemini", efforts: [] }] };
  assert.equal(replyModelLine(reply({ runtime: "antigravity", modelIsCliDefault: true }), runtimes, agy, zh), "CLI 默认模型 - Antigravity");
  assert.equal(replyModelLine(reply({ runtime: "codex", modelIsCliDefault: true }), runtimes, {}, en), "CLI default model - Codex");
});

test("an explicit model uses its catalog label when loaded, else the recorded id", () => {
  const catalogs = { claude: [{ id: "sonnet", label: "Sonnet 5.5", efforts: [] }] };
  assert.equal(replyModelLine(reply({ runtime: "claude", model: "sonnet" }), runtimes, catalogs, en), "Sonnet 5.5 - Claude Code");
  assert.equal(replyModelLine(reply({ runtime: "claude", model: "opus" }), runtimes, catalogs, en), "opus - Claude Code");
});

test("DeepSeek keeps its harness name without a catalog and is not repeated", () => {
  assert.equal(replyModelLine(reply({ runtime: "deepseek", model: "ds-internal" }), runtimes, {}, en), "DeepSeek Harness");
  const catalogs = { deepseek: [{ id: "ds-internal", label: "DeepSeek V4", efforts: [] }] };
  assert.equal(replyModelLine(reply({ runtime: "deepseek", model: "ds-internal" }), runtimes, catalogs, en), "DeepSeek V4 - DeepSeek Harness");
});

test("the built-in runtime, unknown runtimes and turns without a model add no CLI suffix or nothing", () => {
  assert.equal(replyModelLine(reply({ runtime: "default", model: "Qwen" }), runtimes, {}, en), "Qwen");
  assert.equal(replyModelLine(reply({ runtime: "codex", model: "gpt-x" }), [], {}, en), "gpt-x");
  assert.equal(replyModelLine(reply({ runtime: "codex" }), runtimes, {}, en), null);
});

test("headings fetch catalogs only for CLI-default turns and DeepSeek", () => {
  const messages = [
    { role: "assistant", runtime: "codex", modelIsCliDefault: true },
    { role: "assistant", runtime: "claude", model: "sonnet" },
    { role: "assistant", runtime: "deepseek", model: "ds" },
    { role: "assistant", runtime: "default", modelIsCliDefault: true },
    { role: "user", runtime: "pi", modelIsCliDefault: true },
  ] as ChatMessage[];
  assert.deepEqual(headingCatalogRuntimes(messages), ["codex", "deepseek"]);
});
