import {
  checkThinker,
  thinkerUrl,
  thinkerModel,
} from "../canvas/realtime/thinker";
import { actions, type Action } from "./voiceExamples";
import { useState } from "react";
import { useT } from "../../i18n/I18nProvider";
import {
  fishConfigured,
  saveVoicePreferences,
  useVoicePreferences,
} from "./voicePreferences";
import "./voice-settings.css";

export function VoiceSettings() {
  const t = useT();
  const prefs = useVoicePreferences();
  const [check, setCheck] = useState<
    "testRelay" | "checking" | "available" | "unavailable"
  >("testRelay");
  const [failed, setFailed] = useState(false);
  const save = (changes: Partial<typeof prefs>) =>
    setFailed(!saveVoicePreferences({ ...prefs, ...changes }));
  return (
    <section
      className="od-voice-settings"
      role="tabpanel"
      aria-label={t("realtime.settings")}
    >
      <label className="od-vs-heading">
        <span>
          <strong>{t("realtime.show")}</strong>
          <small>{t("realtime.scope")}</small>
        </span>
        <input
          type="checkbox"
          role="switch"
          aria-label={t("realtime.show")}
          checked={prefs.enabled}
          onChange={(e) => save({ enabled: e.target.checked })}
        />
      </label>
      <fieldset>
        <legend>{t("realtime.service")}</legend>
        <label>
          <input
            type="radio"
            name="voice-service"
            checked={prefs.service === "thinker"}
            onChange={() => save({ service: "thinker" })}
          />
          <span>
            <strong>Fish Realtime1-Mini · A100</strong>
            <small>{t("realtime.relay")}</small>
          </span>
        </label>
        {prefs.service === "thinker" && (
          <div className="od-thinker-config">
            <label>
              {t("realtime.endpoint")}
              <input
                type="text"
                readOnly
                value={thinkerUrl + "/chat/completions"}
              />
            </label>
            <label>
              {t("realtime.modelId")}
              <input type="text" readOnly value={thinkerModel} />
            </label>
            <button
              type="button"
              className="cw-settings-button"
              disabled={check === "checking"}
              onClick={async () => {
                setCheck("checking");
                try {
                  setCheck(
                    (await checkThinker()) ? "available" : "unavailable",
                  );
                } catch {
                  setCheck("unavailable");
                }
              }}
            >
              {t(("realtime." + check) as `realtime.${typeof check}`)}
            </button>
          </div>
        )}
        <label>
          <input
            type="radio"
            name="voice-service"
            checked={prefs.service === "fish"}
            disabled={!fishConfigured}
            onChange={() => save({ service: "fish" })}
          />
          <span>
            <strong>Fish Realtime1-Mini</strong>
            <small>
              {t(fishConfigured ? "realtime.present" : "realtime.absent")}
            </small>
          </span>
        </label>
        <label>
          <input
            type="radio"
            name="voice-service"
            checked={prefs.service === "mock"}
            onChange={() => save({ service: "mock" })}
          />
          <span>
            <strong>{t("realtime.mock")}</strong>
            <small>{t("realtime.local")}</small>
          </span>
        </label>
      </fieldset>
      {prefs.service === "mock" ? (
        <label className="od-vs-language">
          <strong>{t("realtime.preset")}</strong>
          <select
            value={prefs.preset}
            onChange={(e) => save({ preset: e.target.value as Action })}
          >
            {actions.map((a) => (
              <option value={a} key={a}>
                {t(`realtime.${a}`)}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <label className="od-vs-language">
          <strong>{t("realtime.language")}</strong>
          <select
            value={prefs.language}
            onChange={(e) =>
              save({ language: e.target.value as typeof prefs.language })
            }
          >
            <option value="auto">{t("realtime.follow")}</option>
            <option value="zh-CN">{t("realtime.chinese")}</option>
            <option value="en-US">{t("realtime.english")}</option>
          </select>
        </label>
      )}
      <small>
        {t(
          prefs.service === "thinker"
            ? "realtime.thinkerNotice"
            : prefs.service === "fish"
              ? "realtime.notice"
              : "realtime.mockWrite",
        )}
      </small>
      {failed && <p role="alert">{t("realtime.saveError")}</p>}
    </section>
  );
}
