import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { errorMessage } from "../../backend/api.ts";
import {
  connectLocalH3,
  installLocalH3,
  localH3Catalog,
  localH3Hardware,
  localH3Status,
  pickLocalH3Folder,
  startLocalH3,
  stopLocalH3,
  uninstallLocalH3,
  setLocalH3Root,
  type LocalH3Catalog,
  type LocalH3Hardware,
  type LocalH3Status,
} from "../../backend/localH3.ts";
import type { BackendModels } from "../../backend/models.ts";
import { useT } from "../../i18n/I18nProvider";
import type { MessageKey } from "../../i18n/types.ts";

const ABILITIES = [
  { id: "t2v", label: "models.localH3.abilityT2v", hint: "models.localH3.abilityDescT2v" },
  { id: "i2v", label: "models.localH3.abilityI2v", hint: "models.localH3.abilityDescI2v" },
  { id: "flf2v", label: "models.localH3.abilityFlf2v", hint: "models.localH3.abilityDescFlf2v" },
  { id: "r2v", label: "models.localH3.abilityR2v", hint: "models.localH3.abilityDescR2v" },
] as const;

const FILTERS = [
  { id: "all", label: "models.localH3.filterAll" },
  { id: "text", label: "models.localH3.filterText" },
  { id: "image", label: "models.localH3.filterImage" },
  { id: "video", label: "models.localH3.filterVideo" },
  { id: "audio", label: "models.localH3.filterAudio" },
] as const;

const KIND_LABELS: Record<string, MessageKey> = {
  text: "models.localH3.kindText",
  image: "models.localH3.kindImage",
  video: "models.localH3.kindVideo",
  audio: "models.localH3.kindAudio",
};

const CHECK_KEYS: Record<string, MessageKey> = {  os: "models.localH3.checkOs",
  gpu: "models.localH3.checkGpu",
  vram: "models.localH3.checkVram",
  ram: "models.localH3.checkRam",
  disk: "models.localH3.checkDisk",
  driver: "models.localH3.checkDriver",
};

function gigabytes(bytes: number) {
  return `${(bytes / 1000 ** 3).toFixed(1)} GB`;
}

export function LocalModelSettings({ catalog }: { catalog: BackendModels }) {
  const t = useT();
  const [modelCatalog, setModelCatalog] = useState<LocalH3Catalog | null>(null);
  const [status, setStatus] = useState<LocalH3Status | null>(null);
  const [hardware, setHardware] = useState<LocalH3Hardware | null>(null);
  const [dialog, setDialog] = useState(false);
  const [removeOpen, setRemoveOpen] = useState(false);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]["id"]>("all");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const synced = useRef("");

  const refresh = useCallback(async () => {
    try {
      setStatus(await localH3Status());
    } catch (failure) {
      setError(errorMessage(failure));
    }
  }, []);

  useEffect(() => {
    void (async () => {
      try {
        const [catalogValue, statusValue, hardwareValue] = await Promise.all([
          localH3Catalog(),
          localH3Status(),
          localH3Hardware(["t2v", "i2v", "flf2v", "r2v"]),
        ]);
        setModelCatalog(catalogValue);
        setStatus(statusValue);
        setHardware(hardwareValue);
      } catch (failure) {
        setError(errorMessage(failure));
      }
    })();
  }, []);

  const installedKey = Object.entries(status?.capabilities ?? {}).filter(([, ok]) => ok)
    .map(([id]) => id).sort().join(",");
  useEffect(() => {
    const syncKey = `${installedKey}:${status?.configuredPort ?? ""}`;
    if (!status?.installed || !installedKey || synced.current === syncKey) return;
    synced.current = syncKey;
    void connectLocalH3(installedKey.split(","), true)
      .then(() => catalog.refresh())
      .catch(() => { synced.current = ""; });
  }, [status?.installed, installedKey, status?.configuredPort, catalog]);

  useEffect(() => {
    if (!status?.install.running) return;
    const timer = window.setInterval(() => void refresh(), 2000);
    return () => window.clearInterval(timer);
  }, [status?.install.running, refresh]);

  const models = modelCatalog?.models ?? [];
  const visibleModels = filter === "all" ? models : models.filter((item) => item.kind === filter);
  const model = visibleModels[0];
  const installed = Boolean(status?.installed);
  const running = Boolean(status?.running);
  const size = status?.modelsBytes ?? model?.totalBytes ?? 0;
  const installError = status?.install.error;
  const banner = error || installError || "";
  const removable = Boolean(status && (status.env_ready || status.weights_bytes > 0));

  const stop = async () => {
    setBusy(true);
    setError("");
    try {
      await stopLocalH3();
      await refresh();
      await catalog.refresh();
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  };

  const start = async () => {
    setBusy(true);
    setError("");
    try {
      await startLocalH3();
      await refresh();
      await catalog.refresh();
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="cw-local-models" aria-label={t("models.localH3.heading")}>
      <header className="cw-local-models-header">
        <div>
          <h3>{t("models.localH3.heading")}</h3>
          <p>{t("models.localH3.hint")}</p>
        </div>
      </header>
      {banner && (
        <p className="cw-settings-notice" role="alert">{banner}</p>
      )}
      <div className="cw-local-models-filters" role="tablist">
        {FILTERS.map((item) => (
          <button key={item.id} type="button" role="tab" aria-pressed={filter === item.id}
                  onClick={() => setFilter(item.id)}>
            {t(item.label as MessageKey)}
          </button>
        ))}
      </div>
      {!modelCatalog ? (
        <p role="status">{t("models.localH3.loading")}</p>
      ) : !model ? (
        <p className="cw-local-empty" role="status">{t("models.localH3.emptyFilter")}</p>
      ) : (
        <div className="cw-local-model-grid">
          <article className="cw-local-model-card">
            <div className="cw-local-model-card-top">
              <span className="cw-local-model-icon">H3</span>
              <div>
                <h4>
                  {t("models.localH3.liteName")}
                  <span className="cw-local-model-badge">{t("models.localH3.tierLite")}</span>
                </h4>
                <p>{t(KIND_LABELS[model.kind] ?? "models.localH3.kindVideo")}</p>
              </div>
            </div>
            <p className="cw-local-model-source">Comfy-Org/minimax-H3</p>
            <div className="cw-local-model-meta">
              <span className={`cw-local-model-dot${running ? " is-running" : installed ? " is-installed" : ""}`} />
              <span>
                {running
                  ? t("models.localH3.statusRunning", { port: status?.port ?? "" })
                  : installed
                    ? t("models.localH3.statusInstalled")
                    : t("models.localH3.statusUndeployed")}
              </span>
              <span>{gigabytes(size)}</span>
            </div>
            <div className="cw-local-model-actions">
              {!installed ? (
                <button
                  className="cw-settings-button cw-settings-button-primary"
                  disabled={busy || status?.install.running}
                  onClick={() => setDialog(true)}
                >
                  {t("models.localH3.deploy")}
                </button>
              ) : running ? (
                <button
                  className="cw-settings-button cw-settings-button-primary"
                  disabled={busy}
                  onClick={() => void stop()}
                >
                  {t("models.localH3.stopModel")}
                </button>
              ) : (
                <button
                  className="cw-settings-button cw-settings-button-primary"
                  disabled={busy}
                  onClick={() => void start()}
                >
                  {t("models.localH3.startEnvironment")}
                </button>
              )}
              <button className="cw-settings-button" onClick={() => setDialog(true)}>
                {t("models.localH3.details")}
              </button>
              <button className="cw-settings-button cw-local-remove-action"
                      disabled={!removable || busy}
                      onClick={() => setRemoveOpen(true)}>
                {t("models.localH3.remove")}
              </button>
            </div>
          </article>
        </div>
      )}
      <p className="cw-local-models-footer">{t("models.localH3.footer")}</p>
      <details className="cw-local-models-storage">
        <summary>{t("models.localH3.storageLogs")}</summary>
        <code>{status?.root ?? ""}</code>
      </details>
      {dialog && model && (
        <LocalModelDialog
          t={t}
          model={model}
          status={status}
          hardware={hardware}
          busy={busy}
          setBusy={setBusy}
          setError={setError}
          onClose={() => setDialog(false)}
          refresh={refresh}
          onRefreshCatalog={() => void catalog.refresh()}
        />
      )}
      {removeOpen && status && (
        <RemoveLocalModelDialog
          t={t}
          status={status}
          busy={busy}
          setBusy={setBusy}
          setError={setError}
          onClose={() => setRemoveOpen(false)}
          refresh={refresh}
          onRefreshCatalog={() => void catalog.refresh()}
        />
      )}
    </section>
  );
}

function LocalModelDialog({
  t, model, status, hardware, busy, setBusy, setError, onClose, refresh, onRefreshCatalog,
}: {
  t: ReturnType<typeof useT>;
  model: LocalH3Catalog["models"][number];
  status: LocalH3Status | null;
  hardware: LocalH3Hardware | null;
  busy: boolean;
  setBusy: (value: boolean) => void;
  setError: (value: string) => void;
  onClose: () => void;
  refresh: () => Promise<void>;
  onRefreshCatalog: () => void;
}) {
  const installed = new Set(Object.entries(status?.capabilities ?? {}).filter(([, ok]) => ok).map(([id]) => id));
  const initial = useMemo(
    () => new Set(model.capabilities.filter((item) => !installed.has(item.id))
      .map((item) => item.id as (typeof ABILITIES)[number]["id"])),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  const [selected, setSelected] = useState<Set<string>>(initial);
  const [accepted, setAccepted] = useState(false);
  const [localHardware, setLocalHardware] = useState(hardware);
  const [rootPath, setRootPath] = useState(status?.root ?? "");
  const [picking, setPicking] = useState(false);
  const installing = Boolean(status?.install.running);
  const progress = status?.install.progress;
  const percent = progress?.percent ?? 0;
  const currentArtifact = progress?.artifact ?? "";

  useEffect(() => {
    const ids = [...selected];
    if (!ids.length) return;
    void localH3Hardware(ids).then(setLocalHardware).catch(() => undefined);
  }, [selected]);

  useEffect(() => {
    if (status?.root) setRootPath(status.root);
  }, [status?.root]);

  const toggle = (id: string) => {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectedCaps = [...selected].filter((id) => !installed.has(id));
  const selectedInstalled = [...selected].filter((id) => installed.has(id));
  const capabilityProgress = (capabilityId: string) => {
    const capability = model.capabilities.find((item) => item.id === capabilityId);
    if (!capability || !status) return 0;
    if (installed.has(capabilityId)) return 100;
    const paths = new Set([...model.commonArtifacts, ...capability.artifacts]);
    const artifacts = status.artifacts.filter((item) => paths.has(item.path));
    const total = artifacts.reduce((sum, item) => sum + item.bytes, 0) || 1;
    const done = artifacts.reduce((sum, item) => sum + (item.installed ? item.bytes : 0), 0);
    const active = artifacts.some((item) => item.path === currentArtifact);
    return Math.min(99, Math.round((done / total) * 100) + (active && progress?.percent ? 1 : 0));
  };

  const install = async () => {
    setBusy(true);
    setError("");
    try {
      await installLocalH3(true, selectedCaps);
      await refresh();
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  };

  const uninstall = async () => {
    if (!selectedInstalled.length) return;
    setBusy(true);
    setError("");
    try {
      await uninstallLocalH3({ capabilities: selectedInstalled });
      setSelected(new Set());
      await refresh();
      onRefreshCatalog();
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  };

  const applyRoot = async () => {
    const next = rootPath.trim();
    if (!next || next === status?.root) return;
    setBusy(true);
    setError("");
    try {
      const value = await setLocalH3Root(next, true);
      setRootPath(value.root);
      await refresh();
      onRefreshCatalog();
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  };

  const browseRoot = async () => {
    setError("");
    setPicking(true);
    try {
      const value = await pickLocalH3Folder();
      if (value.path) setRootPath(value.path);
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setPicking(false);
    }
  };

  const checks = localHardware?.checks ?? [];
  const nextUninstalled = model.capabilities.filter((item) => !installed.has(item.id));

  return (
    <div className="cw-local-dialog-backdrop" role="presentation" onClick={onClose}>
      <div className="cw-local-dialog" role="dialog" aria-modal="true"
           aria-label={t("models.localH3.dialogTitle")} onClick={(event) => event.stopPropagation()}>
        <header>
          <div>
            <h3>{t("models.localH3.liteName")}</h3>
            <p>{t("models.localH3.dialogHint")}</p>
          </div>
          <button type="button" className="cw-settings-button" onClick={onClose}>
            {t("models.localH3.close")}
          </button>
        </header>
        <ol className="cw-local-steps">
          <li className="is-active">{t("models.localH3.stepAbility")}</li>
          <li>{t("models.localH3.stepConfirm")}</li>
          <li>{t("models.localH3.stepInstall")}</li>
        </ol>
        <div className="cw-local-dialog-body">
          <div className="cw-local-abilities">
            {ABILITIES.map((ability) => {
              const capability = model.capabilities.find((item) => item.id === ability.id);
              const isInstalled = installed.has(ability.id);
              const isSelected = selected.has(ability.id);
              return (
                <label key={ability.id} className={`cw-local-ability${isSelected ? " is-selected" : ""}`}>
                  <input type="checkbox" checked={isSelected} onChange={() => toggle(ability.id)}
                         disabled={installing} />
                  <span>
                    <strong>{t(ability.label as MessageKey)}</strong>
                    <em>{t(ability.hint as MessageKey)}</em>
                  </span>
                  <span className={`cw-local-ability-state${isInstalled ? " is-installed" : ""}`}>
                    {isInstalled ? t("models.localH3.installed")
                      : capability ? gigabytes(capability.totalBytes) : ""}
                  </span>
                  {isInstalled && <span className="cw-local-ability-bar is-done" />}
                  {!isInstalled && capabilityProgress(ability.id) > 0 && (
                    <span className="cw-local-ability-bar">
                      <i style={{ width: `${capabilityProgress(ability.id)}%` }} />
                    </span>
                  )}
                </label>
              );
            })}
            <p className="cw-local-hint">{t("models.localH3.uninstallHint")}</p>
          </div>
          <aside className="cw-local-hardware">
            <div className="cw-local-path">
              <label htmlFor="cw-local-install-path">{t("models.localH3.installPath")}</label>
              <div className="cw-local-path-row">
                <input id="cw-local-install-path" value={rootPath} spellCheck={false}
                       disabled={installing || busy || picking}
                       onChange={(event) => setRootPath(event.target.value)} />
                <button className="cw-settings-button" disabled={installing || busy || picking}
                        onClick={() => void browseRoot()}>
                  {t("models.localH3.browsePath")}
                </button>
                <button className="cw-settings-button"
                        disabled={installing || busy || picking || !rootPath.trim() || rootPath.trim() === status?.root}
                        onClick={() => void applyRoot()}>
                  {busy ? t("models.localH3.movingPath") : t("models.localH3.applyPath")}
                </button>
              </div>
              <p className="cw-local-hint">{t("models.localH3.installPathHint")}</p>
            </div>
            {installing && (
              <div className="cw-local-progress">
                <p>{t("models.localH3.progress", { percent })}</p>
                <span className="cw-local-progress-bar"><i style={{ width: `${percent}%` }} /></span>
              </div>
            )}
            <h4>{t("models.localH3.recommendTable")}</h4>
            <table>
              <thead>
                <tr><th>{t("models.localH3.checkItem")}</th><th>{t("models.localH3.detected")}</th><th>{t("models.localH3.need")}</th></tr>
              </thead>
              <tbody>
                {checks.map((check) => (
                  <tr key={check.id}>
                    <td>{t(CHECK_KEYS[check.id] ?? "models.localH3.checkItem")}</td>
                    <td>{check.detected}</td>
                    <td>{check.required}</td>
                    <td className={check.ok ? "cw-check-ok" : "cw-check-fail"} aria-label={check.ok ? "ok" : "fail"}>
                      {check.ok ? "\u2713" : "\u2715"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <label className="cw-local-license">
              <input type="checkbox" checked={accepted} onChange={(event) => setAccepted(event.target.checked)} />
              {t("models.localH3.license")}
            </label>
            <div className="cw-local-dialog-actions">
              <button className="cw-settings-button cw-settings-button-primary"
                      disabled={busy || installing || !accepted || !selectedCaps.length}
                      onClick={() => void install()}>
                {installing ? t("models.localH3.installing")
                  : nextUninstalled.length && installed.size ? t("models.localH3.installRest")
                    : t("models.localH3.installSelected")}
              </button>
              {selectedInstalled.length > 0 && (
                <button className="cw-settings-button cw-local-remove-action"
                        disabled={busy || installing}
                        onClick={() => void uninstall()}>
                  {busy ? t("models.localH3.uninstalling") : t("models.localH3.uninstallSelected")}
                </button>
              )}
              {installing && (
                <button className="cw-settings-button" onClick={onClose}>
                  {t("models.localH3.backgroundInstall")}
                </button>
              )}
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}

function RemoveLocalModelDialog({
  t, status, busy, setBusy, setError, onClose, refresh, onRefreshCatalog,
}: {
  t: ReturnType<typeof useT>;
  status: LocalH3Status;
  busy: boolean;
  setBusy: (value: boolean) => void;
  setError: (value: string) => void;
  onClose: () => void;
  refresh: () => Promise<void>;
  onRefreshCatalog: () => void;
}) {
  const [framework, setFramework] = useState(false);
  const [models, setModels] = useState(false);
  const canFramework = Boolean(status.env_ready || status.source_version);
  const canModels = status.weights_bytes > 0;
  const confirm = async () => {
    if (!framework && !models) {
      setError(t("models.localH3.removeNothing"));
      return;
    }
    setBusy(true);
    setError("");
    try {
      await uninstallLocalH3({ framework, models });
      await refresh();
      onRefreshCatalog();
      onClose();
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="cw-local-dialog-backdrop" role="presentation" onClick={onClose}>
      <div className="cw-local-dialog cw-local-dialog-compact" role="dialog" aria-modal="true"
           aria-label={t("models.localH3.removeTitle")} onClick={(event) => event.stopPropagation()}>
        <header>
          <div>
            <h3>{t("models.localH3.removeTitle")}</h3>
            <p>{t("models.localH3.removeDescription")}</p>
          </div>
          <button type="button" className="cw-settings-button" onClick={onClose}>
            {t("models.localH3.close")}
          </button>
        </header>
        <div className="cw-local-remove-body">
          <label className={`cw-local-remove-option${framework ? " is-selected" : ""}`}>
            <input type="checkbox" checked={framework} disabled={!canFramework || busy}
                   onChange={(event) => setFramework(event.target.checked)} />
            <span>
              <strong>{t("models.localH3.removeFramework")}</strong>
              <em>{t("models.localH3.removeFrameworkHint")}</em>
            </span>
          </label>
          <label className={`cw-local-remove-option${models ? " is-selected" : ""}`}>
            <input type="checkbox" checked={models} disabled={!canModels || busy}
                   onChange={(event) => setModels(event.target.checked)} />
            <span>
              <strong>{t("models.localH3.removeModels")}</strong>
              <em>{t("models.localH3.removeModelsHint", { size: gigabytes(status.modelsBytes) })}</em>
            </span>
          </label>
        </div>
        <div className="cw-local-dialog-footer">
          <button className="cw-settings-button" onClick={onClose}>
            {t("models.localH3.close")}
          </button>
          <button className="cw-settings-button cw-local-danger"
                  disabled={busy || (!framework && !models)}
                  onClick={() => void confirm()}>
            {busy ? t("models.localH3.removing") : t("models.localH3.removeConfirm")}
          </button>
        </div>
      </div>
    </div>
  );
}
