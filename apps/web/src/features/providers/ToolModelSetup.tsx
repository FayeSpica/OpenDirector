import { useState } from "react";
import type { BackendModels, ToolModelPreset } from "../../backend/models.ts";
import { errorMessage } from "../../backend/api.ts";
import { useT } from "../../i18n/I18nProvider.tsx";
import type { ToolCapability } from "../media-tools/toolCatalog.ts";
import {
  ConnectionFields,
  connectionChanged,
  discoverServiceModels,
  initialConnection,
  protocolLabel,
  reusableServices,
  type ServiceConnection,
} from "./ConnectionFields";
import "./ToolModelSetup.css";

export interface ToolSetup {
  missing: ToolModelPreset[];
  refreshError: string;
  catalog: Pick<BackendModels, "models" | "refresh" | "connect">;
  openSettings: () => void;
}

export function toolModelSetup(
  presets: readonly ToolModelPreset[],
  requirement: string | ToolCapability | undefined,
  catalog: ToolSetup["catalog"],
  openSettings: (kind: ToolModelPreset["kind"]) => void,
  refreshError: string,
): ToolSetup | undefined {
  const required =
    typeof requirement === "string"
      ? presets.filter((item) => item.capability === requirement)
      : presets.filter((item) => requirement?.models?.[item.capability]);
  if (!required.length && !refreshError) return;
  const missing = required.filter((item) =>
    typeof requirement === "string"
      ? !item.available
      : !requirement?.models?.[item.capability]?.length,
  );
  return {
    missing,
    catalog,
    refreshError,
    openSettings: () => {
      const target = missing[0] ?? required[0];
      if (target) openSettings(target.kind);
    },
  };
}

interface Draft {
  connection: ServiceConnection;
  modelId: string;
  error?: string;
  options?: string[];
}

export function ToolModelSetup({
  missing,
  catalog,
  openSettings,
  refreshError,
  onBack,
}: ToolSetup & { onBack: () => void }) {
  const t = useT();
  const services = (item: ToolModelPreset) =>
    reusableServices(catalog.models, item.allowedSources);
  function initial(item: ToolModelPreset): Draft {
    return {
      modelId: item.modelId,
      connection: initialConnection(services(item), item.protocol),
    };
  }
  const [drafts, setDrafts] = useState<Record<string, Draft>>(() =>
    Object.fromEntries(missing.map((item) => [item.capability, initial(item)])),
  );
  const [share, setShare] = useState(false);
  const [pending, setPending] = useState<"saving" | { fetch: string } | null>(
    null,
  );
  const first = missing[0];
  const multiple = missing.length > 1;
  const canShare =
    multiple && missing.every((item) => item.kind === first.kind);
  const shared = canShare && share;
  const draft = (item: ToolModelPreset) =>
    drafts[item.capability] ?? initial(item);
  const source = (item: ToolModelPreset) =>
    draft(shared ? first : item).connection;
  const hasConnection = (item: ToolModelPreset) =>
    !refreshError &&
    !!source(item).url.trim() &&
    !connectionChanged(source(item), services(item));
  const ready = (item: ToolModelPreset) =>
    hasConnection(item) && !!draft(item).modelId.trim();

  function update(item: ToolModelPreset, patch: Partial<Draft>) {
    setDrafts((current) => {
      const next = { ...current };
      if (patch.connection) {
        for (const target of shared ? missing : [item]) {
          next[target.capability] = {
            ...draft(target),
            options: undefined,
            error: undefined,
          };
        }
      }
      next[item.capability] = {
        ...(next[item.capability] ?? initial(item)),
        error: undefined,
        ...patch,
      };
      return next;
    });
  }
  async function discover(item: ToolModelPreset) {
    setPending({ fetch: item.capability });
    try {
      const options = await discoverServiceModels(
        item,
        source(item),
        services(item),
      );
      update(item, { options });
    } catch (error) {
      update(item, { error: errorMessage(error), options: undefined });
    } finally {
      setPending(null);
    }
  }
  async function connect(rows: ToolModelPreset[]) {
    if (pending || !rows.every(ready)) return;
    setPending("saving");
    try {
      const failures = await catalog.connect(
        rows.map((item) => {
          const connection = source(item);
          return {
            capability: item.capability,
            modelId: draft(item).modelId.trim(),
            ...("configId" in connection
              ? { configId: connection.configId }
              : { url: connection.url.trim(), apiKey: connection.apiKey }),
          };
        }),
      );
      const remaining: Record<string, Draft> = {};
      for (const item of missing) {
        const error = failures.get(item.capability);
        if (!rows.includes(item) || error)
          remaining[item.capability] = {
            ...draft(item),
            connection: source(item),
            error,
          };
      }
      setDrafts(remaining);
      if (failures.size !== rows.length) setShare(false);
    } finally {
      setPending(null);
    }
  }
  return (
    <div className="cw-tool-model-setup" aria-busy={!!pending}>
      {refreshError && (
        <p role="alert">
          {t("tools.setup.refreshFailed", { error: refreshError })}
          <button
            type="button"
            disabled={!!pending}
            onClick={() => void catalog.refresh()}
          >
            {t("common.retry")}
          </button>
        </p>
      )}
      {canShare && (
        <label>
          <input
            type="checkbox"
            checked={shared}
            disabled={!!pending}
            onChange={(event) => {
              setShare(event.target.checked);
              setDrafts((current) =>
                Object.fromEntries(
                  Object.entries(current).map(([key, row]) => [
                    key,
                    { ...row, options: undefined, error: undefined },
                  ]),
                ),
              );
            }}
          />
          {t("tools.setup.shareService")}
        </label>
      )}
      {missing.map((item) => {
        const { capability, name } = item;
        const { connection, modelId, options, error } = draft(item);
        return (
          <fieldset key={capability} disabled={!!pending} aria-label={name}>
            <legend title={t(protocolLabel(item.kind, item.protocol))}>
              {name}
            </legend>
            <div className="cw-model-setup-fields">
              {(!shared || item === first) && (
                <ConnectionFields
                  mode="inline"
                  services={services(item)}
                  connection={connection}
                  onChange={(value) => update(item, { connection: value })}
                />
              )}
              <label>
                {t("tools.setup.modelId")}
                <input
                  value={modelId}
                  maxLength={200}
                  spellCheck={false}
                  onChange={(event) =>
                    update(item, { modelId: event.target.value })
                  }
                />
              </label>
              <div className="cw-model-setup-actions">
                <button
                  type="button"
                  disabled={!hasConnection(item)}
                  onClick={() => void discover(item)}
                >
                  {t(
                    pending &&
                      pending !== "saving" &&
                      pending.fetch === capability
                      ? "generation.picker.loading"
                      : "generation.picker.fetch",
                  )}
                </button>
                {multiple && (
                  <button
                    type="button"
                    disabled={!ready(item)}
                    onClick={() => void connect([item])}
                  >
                    {t("tools.setup.connectOne", { name })}
                  </button>
                )}
              </div>
            </div>
            {options &&
              (options.length ? (
                <select
                  aria-label={t("tools.setup.availableModels")}
                  value={options.includes(modelId) ? modelId : ""}
                  onChange={(event) =>
                    update(item, { modelId: event.target.value })
                  }
                >
                  <option disabled value="">
                    {t("generation.picker.fetched", { count: options.length })}
                  </option>
                  {options.map((id) => (
                    <option key={id} value={id}>
                      {id}
                    </option>
                  ))}
                </select>
              ) : (
                <p role="status">{t("generation.picker.noReturned")}</p>
              ))}
            {error && <p role="alert">{error}</p>}
          </fieldset>
        );
      })}
      <footer>
        <button type="button" disabled={!!pending} onClick={onBack}>
          {t("tools.setup.back")}
        </button>
        <button
          type="button"
          disabled={!!pending || !missing.length}
          onClick={openSettings}
        >
          {t("tools.setup.advanced")}
        </button>
        <button
          type="button"
          className="cw-setup-submit"
          disabled={!!pending || !missing.length || !missing.every(ready)}
          onClick={() => void connect(missing)}
        >
          {t(
            pending === "saving"
              ? "tools.setup.checking"
              : "tools.setup.checkAndConnect",
          )}
        </button>
      </footer>
    </div>
  );
}
