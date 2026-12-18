import { actions, type Action } from "./voiceExamples";
import { useSyncExternalStore } from "react";
export const fishConfigured =
  import.meta.env.DEV && import.meta.env.OD_FISH_CONFIGURED === true;
const key = "opendirector.voiceAssistant.v1";
const eventName = "od:voice-settings";
type Preferences = {
  preset: Action;
  enabled: boolean;
  service: "fish" | "mock" | "thinker";
  language: "auto" | "zh-CN" | "en-US";
};
function snapshot() {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function subscribe(update: () => void) {
  const onStorage = (e: StorageEvent) => {
    if (e.key === key || e.key === null) update();
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener(eventName, update);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(eventName, update);
  };
}
export function useVoicePreferences(): Preferences {
  const raw = useSyncExternalStore(subscribe, snapshot, () => null);
  let value: Partial<Preferences> = {};
  try {
    value = JSON.parse(raw ?? "{}") ?? {};
  } catch {
  }
  return {
    preset: actions.find((action) => action === value.preset) ?? "create_note",
    enabled: value.enabled !== false,
    service:
      value.service === "mock"
        ? "mock"
        : value.service === "fish"
          ? fishConfigured
            ? "fish"
            : "mock"
          : value.service === "thinker" ||
              location.origin === "http://127.0.0.1:18001"
            ? "thinker"
            : fishConfigured
              ? "fish"
              : "mock",
    language:
      value.language === "en-US" || value.language === "zh-CN"
        ? value.language
        : "auto",
  };
}
export function saveVoicePreferences({
  enabled,
  preset,
  service,
  language,
}: Preferences) {
  try {
    localStorage.setItem(
      key,
      JSON.stringify({ enabled, service, language, preset }),
    );
  } catch {
    return false;
  }
  window.dispatchEvent(new Event(eventName));
  return true;
}
