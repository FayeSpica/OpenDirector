import { useEffect, useState } from "react";
import { useT } from "../../i18n/I18nProvider.tsx";
import type { SpeechDelivery } from "../../contracts/generated.ts";
import type { GenerationSettings, SubjectData } from "../providers/model.ts";

const defaults: SpeechDelivery = { emotion: null, speed: 1, pitch: 0, volume: 1 };
const emotionKeys = {
  happy: "speechDelivery.happy", sad: "speechDelivery.sad", angry: "speechDelivery.angry",
  fearful: "speechDelivery.fearful", disgusted: "speechDelivery.disgusted", surprised: "speechDelivery.surprised",
  calm: "speechDelivery.calm", fluent: "speechDelivery.fluent", whisper: "speechDelivery.whisper",
} as const;

function Controls({ value, emotions, scope, disabled, onChange }: {
  value: SpeechDelivery; emotions: readonly string[]; scope: string; disabled: boolean;
  onChange: (value: SpeechDelivery) => void;
}) {
  const t = useT();
  const [advanced, setAdvanced] = useState(false);
  return <div className="cw-speech-controls">
    <label>{t("speechDelivery.emotion", { scope })}
      <select aria-label={t("speechDelivery.emotion", { scope })} disabled={disabled}
        value={value.emotion ?? ""}
        onChange={(event) => onChange({ ...value, emotion: (event.target.value || null) as SpeechDelivery["emotion"] })}>
        <option value="">{t("speechDelivery.autoEmotion")}</option>
        {value.emotion && !emotions.includes(value.emotion) &&
          <option value={value.emotion} disabled>{t(emotionKeys[value.emotion])}</option>}
        {emotions.filter((emotion) => emotion in emotionKeys).map((emotion) =>
          <option key={emotion} value={emotion}>{t(emotionKeys[emotion as keyof typeof emotionKeys])}</option>)}
      </select>
    </label>
    {(["speed", "pitch"] as const).map((key) => <label key={key}>
      {t(key === "speed" ? "speechDelivery.speed" : "speechDelivery.pitch", { scope })}: <output>{value[key]}</output>
      <input type="range" aria-label={t(key === "speed" ? "speechDelivery.speed" : "speechDelivery.pitch", { scope })}
        min={key === "speed" ? .5 : -12} max={key === "speed" ? 2 : 12} step={key === "speed" ? .05 : 1}
        disabled={disabled} value={value[key]}
        onChange={(event) => onChange({ ...value, [key]: Number(event.target.value) })} />
    </label>)}
    <div className="cw-speech-controls-advanced">
      <button type="button" aria-expanded={advanced} onClick={() => setAdvanced(!advanced)}>
        {t("speechDelivery.advanced")}
      </button>
      {advanced && <label>{t("speechDelivery.volume", { scope })}: <output>{value.volume}</output>
        <input type="range" aria-label={t("speechDelivery.volume", { scope })} min={.01} max={10} step={.01}
          disabled={disabled} value={value.volume}
          onChange={(event) => onChange({ ...value, volume: Number(event.target.value) })} />
      </label>}
    </div>
  </div>;
}

export function MiniMaxSpeechFields({ settings, updateSettings, subject, subjectLocked, disabled,
  emotions, onSaveDefault, reading = true }: {
  settings: GenerationSettings; updateSettings: (patch: Partial<GenerationSettings>) => void;
  subject?: SubjectData; subjectLocked: boolean; disabled: boolean; emotions: readonly string[];
  onSaveDefault?: (value: SpeechDelivery | undefined) => void;
  reading?: boolean;
}) {
  const t = useT();
  const [draft, setDraft] = useState<SpeechDelivery | null>(null);
  const inherited = subject?.defaultSpeechDelivery;
  useEffect(() => {
    if (JSON.stringify(draft) === JSON.stringify(inherited)) setDraft(null);
  }, [draft, inherited]);
  const mode = settings.speechDeliveryMode ?? "inherit";
  const current = settings.speechDelivery ?? defaults;
  if (!settings.speechDelivery && !(reading && (emotions.length || inherited))) return null;
  return <fieldset className="cw-speech-delivery nodrag" disabled={disabled}>
    <legend>{t("speechDelivery.controlsTitle")}</legend>
    {reading && subject && onSaveDefault && <details>
      <summary>{t("speechDelivery.characterControls")}</summary>
      <Controls value={draft ?? inherited ?? defaults} emotions={emotions} scope={t("speechDelivery.characterScope")}
        disabled={subjectLocked} onChange={setDraft} />
      <div className="cw-speech-controls-actions">
        <button type="button" disabled={subjectLocked || draft === null}
          onClick={() => { if (draft) onSaveDefault(draft); }}>{t("speechDelivery.saveControls")}</button>
        <button type="button" disabled={subjectLocked || !inherited}
          onClick={() => { setDraft(null); onSaveDefault(undefined); }}>{t("speechDelivery.clearControls")}</button>
      </div>
    </details>}
    <label>{t("speechDelivery.controlsMode")}
      <select aria-label={t("speechDelivery.controlsMode")} value={mode}
        onChange={(event) => {
          const mode = event.target.value as "inherit" | "override" | "none";
          updateSettings({ speechDeliveryMode: mode,
            speechDelivery: mode === "none" ? undefined : mode === "inherit" ? inherited : { ...current } });
        }}>
        <option value="inherit">{t("speechDelivery.inherit")}</option>
        <option value="override">{t("speechDelivery.overrideControls")}</option>
        <option value="none">{t("speechDelivery.providerDefaults")}</option>
      </select>
    </label>
    {mode !== "none" && <Controls value={current} emotions={emotions} scope={t("speechDelivery.lineScope")}
      disabled={mode !== "override"} onChange={(speechDelivery) => updateSettings({ speechDelivery })} />}
    {mode !== "none" && current.emotion && !emotions.includes(current.emotion) &&
      <p role="status">{t("speechDelivery.emotionUnsupported")}</p>}
    {emotions.length === 0 && <p role="status">{t("speechDelivery.controlsUnsupported")}</p>}
    <small>{t("speechDelivery.controlsHelp")}</small>
  </fieldset>;
}
