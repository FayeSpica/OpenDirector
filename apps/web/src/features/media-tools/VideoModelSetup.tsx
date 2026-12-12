import { useState } from "react";
import { errorMessage } from "../../backend/api.ts";
import { connectToolModel } from "../../backend/connectToolModel.ts";
import type { BackendModels } from "../../backend/models.ts";
import type { ModelConfig } from "../../backend/rules.ts";
import { useI18n } from "../../i18n/I18nProvider.tsx";
import type { ToolCapability } from "./toolCatalog.ts";

const presets = [
  {
    capability: "video.matting",
    serviceProtocol: "vllm_omni_segmentation",
    name: "SAM 3",
    modelId: "facebook/sam3",
    protocol: "models.protocolOption.segmentation",
  },
  {
    capability: "video.motion_capture",
    serviceProtocol: "vllm_omni_depth",
    name: "Video Depth Anything Small",
    modelId: "depth-anything/Video-Depth-Anything-Small",
    protocol: "tools.videoEditor.motionProtocol",
  },
  {
    capability: "video.camera",
    serviceProtocol: "vllm_omni_depth",
    name: "Depth Anything 3",
    modelId: "depth-anything/DA3-LARGE-1.1",
    protocol: "tools.videoEditor.cameraProtocol",
  },
  {
    capability: "video.body_capture",
    serviceProtocol: "vllm_omni_bodies",
    name: "SAM 3D Body",
    modelId: "jetjodh/sam-3d-body-dinov3",
    protocol: "models.protocolOption.bodies",
  },
  {
    capability: "video.edit",
    serviceProtocol: "vllm_omni",
    name: "MiniMax H3",
    modelId: "MiniMaxAI/MiniMax-H3",
    protocol: "tools.videoEditor.editProtocol",
  },
] as const;

type Preset = (typeof presets)[number];
type Capability = Preset["capability"];
type Connection =
  | { configId: string; url: string }
  | { url: string; apiKey: string };
type Draft = { modelId: string; connection: Connection; error?: string };
type Drafts = Partial<Record<Capability, Draft>>;

export interface VideoSetup {
  missing: Preset[];
  refreshError: string;
  catalog: Pick<BackendModels, "models" | "refresh">;
  openSettings: () => void;
}

export function videoModelSetup(
  models: ToolCapability["models"],
  catalog: VideoSetup["catalog"],
  openSettings: () => void,
  refreshError: string,
): VideoSetup | undefined {
  if (!models) {
    if (refreshError)
      return { missing: [], catalog, openSettings, refreshError };
    return;
  }
  const required = presets.filter(({ capability }) => models[capability]);
  if (!required.length) return;
  return {
    missing: required.filter(({ capability }) => !models[capability].length),
    refreshError,
    catalog,
    openSettings,
  };
}

const protocols = new Set<ModelConfig["protocol"]>(
  presets.map((preset) => preset.serviceProtocol),
);

function reusableServices(models: readonly ModelConfig[]) {
  const services = new Map<string, ModelConfig>();
  for (const model of models) {
    if (model.kind !== "video" || !protocols.has(model.protocol)) continue;
    const key = model.providerId
      ? [model.providerId, model.protocol, model.url].join("|")
      : model.id;
    if (!services.has(key)) services.set(key, model);
  }
  return [...services.values()];
}

export function VideoModelSetup({
  missing,
  refreshError,
  catalog,
  openSettings,
  onBack,
}: VideoSetup & { onBack: () => void }) {
  const { t } = useI18n();
  const services = reusableServices(catalog.models);
  const [drafts, setDrafts] = useState<Drafts>(() =>
    Object.fromEntries(
      missing.map((preset) => [preset.capability, initial(preset)]),
    ),
  );
  const [shared, setShared] = useState(false);
  const [checking, setChecking] = useState<Preset | null>(null);
  const first = missing[0];
  const multiple = missing.length > 1;
  const busy = checking !== null;

  function initial(preset: Preset): Draft {
    const service =
      services.find((model) => model.protocol === preset.serviceProtocol) ??
      services[0];
    return {
      modelId: preset.modelId,
      connection: service
        ? { configId: service.id, url: service.url }
        : { url: "", apiKey: "" },
    };
  }
  function draft(preset: Preset): Draft {
    return drafts[preset.capability] ?? initial(preset);
  }
  function changed(connection: Connection) {
    return (
      "configId" in connection &&
      !services.some(
        ({ id, url }) => id === connection.configId && url === connection.url,
      )
    );
  }
  function update(preset: Preset, patch: Partial<Draft>) {
    const row = { ...draft(preset), error: undefined, ...patch };
    setDrafts((current) => ({ ...current, [preset.capability]: row }));
  }
  function connectionFor(preset: Preset) {
    return draft(shared ? first : preset).connection;
  }
  function ready(preset: Preset) {
    const source = connectionFor(preset);
    return (
      !refreshError &&
      Boolean(draft(preset).modelId.trim()) &&
      !changed(source) &&
      Boolean(source.url.trim())
    );
  }
  async function connect(rows: Preset[]) {
    if (busy || !rows.every(ready)) return;
    const saved = new Set<Capability>();
    try {
      for (const preset of rows) {
        const { capability } = preset;
        const source = connectionFor(preset);
        setChecking(preset);
        update(preset, {});
        try {
          await connectToolModel({
            capability,
            modelId: draft(preset).modelId.trim(),
            ...("configId" in source
              ? { configId: source.configId }
              : { url: source.url.trim(), apiKey: source.apiKey }),
          });
          saved.add(capability);
        } catch (error) {
          update(preset, { connection: source, error: errorMessage(error) });
        }
      }
      if (saved.size) {
        setDrafts((current) => {
          const next = { ...current };
          for (const preset of missing) {
            const key = preset.capability;
            if (saved.has(key)) delete next[key];
            else if (shared)
              next[key] = {
                ...(next[key] ?? draft(preset)),
                connection: connectionFor(preset),
              };
          }
          return next;
        });
        setShared(false);
        await catalog.refresh();
      }
    } finally {
      setChecking(null);
    }
  }

  return (
    <>
      <div className="cw-va-body cw-va-models" aria-busy={busy}>
        {refreshError && (
          <p className="cw-va-error" role="alert">
            {t("tools.videoEditor.refreshFailed", { error: refreshError })}{" "}
            <button
              type="button"
              disabled={busy}
              onClick={() => void catalog.refresh()}
            >
              {t("common.retry")}
            </button>
          </p>
        )}
        {multiple && (
          <label className="cw-va-confirm">
            <input
              type="checkbox"
              checked={shared}
              disabled={busy}
              onChange={(event) => setShared(event.target.checked)}
            />
            {t("tools.videoEditor.shareService")}
          </label>
        )}
        {missing.map((preset) => {
          const { capability, name } = preset;
          const { modelId, connection, error } = draft(preset);
          const showService = !shared || preset === first;
          const stale = changed(connection);
          return (
            <fieldset key={capability} disabled={busy} aria-label={name}>
              <legend>{t(preset.protocol)}</legend>
              <div className="cw-va-model-fields">
                {showService && (services.length > 0 || stale) && (
                  <label>
                    {t("tools.videoEditor.service")}
                    <select
                      value={
                        stale
                          ? "unavailable"
                          : "configId" in connection
                            ? connection.configId
                            : ""
                      }
                      onChange={(event) => {
                        const selected = services.find(
                          ({ id }) => id === event.target.value,
                        );
                        update(preset, {
                          connection: selected
                            ? { configId: selected.id, url: selected.url }
                            : { url: "", apiKey: "" },
                        });
                      }}
                    >
                      {stale && (
                        <option value="unavailable" disabled>
                          {t("tools.videoEditor.serviceChanged")}
                        </option>
                      )}
                      {services.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.url} · {item.modelId}
                        </option>
                      ))}
                      <option value="">
                        {t("tools.videoEditor.newService")}
                      </option>
                    </select>
                  </label>
                )}
                <label>
                  {t("tools.videoEditor.modelId")}
                  <input
                    value={modelId}
                    spellCheck={false}
                    onChange={(event) =>
                      update(preset, { modelId: event.target.value })
                    }
                  />
                </label>
                {showService && "apiKey" in connection && (
                  <>
                    <label>
                      {t("tools.videoEditor.serviceUrl")}
                      <input
                        type="url"
                        placeholder="http://127.0.0.1:8000/v1"
                        value={connection.url}
                        onChange={(event) =>
                          update(preset, {
                            connection: {
                              url: event.target.value,
                              apiKey: "",
                            },
                          })
                        }
                      />
                    </label>
                    <label>
                      {t("tools.videoEditor.apiKey")}
                      <input
                        type="password"
                        autoComplete="new-password"
                        value={connection.apiKey}
                        onChange={(event) =>
                          update(preset, {
                            connection: {
                              ...connection,
                              apiKey: event.target.value,
                            },
                          })
                        }
                      />
                    </label>
                  </>
                )}
                {multiple && (
                  <button
                    type="button"
                    disabled={!ready(preset)}
                    onClick={() => void connect([preset])}
                  >
                    {t("tools.videoEditor.connectOne", { name })}
                  </button>
                )}
              </div>
              {error && (
                <p className="cw-va-error" role="alert">
                  {error}
                </p>
              )}
            </fieldset>
          );
        })}
      </div>
      <footer>
        <button
          type="button"
          disabled={busy}
          onClick={onBack}
          className="cw-va-more"
        >
          {t("tools.videoEditor.back")}
        </button>
        <button type="button" disabled={busy} onClick={openSettings}>
          {t("tools.videoEditor.advanced")}
        </button>
        <button
          type="button"
          className="cw-va-primary"
          disabled={busy || !missing.length || !missing.every(ready)}
          onClick={() => void connect(missing)}
        >
          {busy
            ? t("tools.videoEditor.checking", {
                name: checking.name,
              })
            : t("tools.videoEditor.checkAndConnect")}
        </button>
      </footer>
    </>
  );
}
