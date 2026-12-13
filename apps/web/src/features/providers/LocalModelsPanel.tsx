import { useState } from "react";
import { errorMessage } from "../../backend/api.ts";
import {
  deploymentBusy,
  type LocalModelsClient,
  type LocalRecipe,
  type DeploymentState,
  type LocalDeployment,
} from "../../backend/localModels.ts";
import {
  formatTransferBytes,
  localProgressMetrics,
} from "../../backend/localModelProgress.ts";
import { useT } from "../../i18n/I18nProvider.tsx";
import type { MessageKey } from "../../i18n/types.ts";
import { CanvasIcon } from "../canvas/CanvasIcon.tsx";
import "./local-models.css";

export const localStateKey = (state: DeploymentState): MessageKey =>
  `localModels.state.${state}`;
const gib = (bytes: number) => (bytes / 1024 ** 3).toFixed(1);
const errorKeys: Record<string, MessageKey> = {
  local_model_platform: "localModels.error.platform",
  local_model_busy: "localModels.error.busy",
  local_model_disk: "localModels.error.disk",
  local_model_runtime: "localModels.error.runtime",
  local_model_download: "localModels.error.download",
  local_model_start: "localModels.error.start",
};

const phaseKeys: Record<string, MessageKey> = {
  waiting_runtime: "localModels.phase.waitingRuntime",
  creating_environment: "localModels.phase.creatingEnvironment",
  installing_dependencies: "localModels.phase.installingDependencies",
  checking_environment: "localModels.phase.checkingEnvironment",
  resolving_files: "localModels.phase.resolvingFiles",
  downloading_weights: "localModels.phase.downloadingWeights",
  downloading_dependency: "localModels.phase.downloadingDependency",
  finalizing_download: "localModels.phase.finalizingDownload",
  launching_process: "localModels.phase.launchingProcess",
  waiting_service: "localModels.phase.waitingService",
  checking_service: "localModels.phase.checkingService",
  registering_model: "localModels.phase.registeringModel",
};

function LocalDeploymentProgress({
  deployment,
}: {
  deployment: LocalDeployment;
}) {
  const t = useT();
  if (!deploymentBusy(deployment.state)) return null;
  const metrics = localProgressMetrics(deployment);
  const download = deployment.state === "downloading";
  const phase = deployment.progress?.phase;
  return (
    <div
      className="cw-local-operation"
      aria-label={t("localModels.deploymentProgress")}
    >
      <div className="cw-local-operation-phase" role="status">
        <span>
          {t((phase && phaseKeys[phase]) || localStateKey(deployment.state))}
        </span>
        {download && metrics.percent !== null && (
          <strong>{metrics.percent}%</strong>
        )}
      </div>
      {download && metrics.completed !== null && metrics.total !== null ? (
        <progress
          aria-label={t("localModels.downloadProgress")}
          max={metrics.total}
          value={metrics.completed}
        />
      ) : (
        <progress aria-label={t("localModels.deploymentProgress")} />
      )}
      {download && (
        <div className="cw-local-transfer">
          <span>
            {metrics.completed !== null && metrics.total !== null
              ? `${formatTransferBytes(metrics.completed)} / ${formatTransferBytes(metrics.total)}`
              : t("localModels.waitingTransfer")}
          </span>
          <span>
            {t("localModels.downloadSpeed", {
              speed:
                metrics.speed === null
                  ? t("localModels.measuringSpeed")
                  : `${formatTransferBytes(metrics.speed)}/s`,
            })}
          </span>
        </div>
      )}
      {phase === "downloading_dependency" && deployment.progress?.artifact && (
        <small className="cw-local-operation-artifact">
          {deployment.progress.artifact}
        </small>
      )}
      {metrics.elapsed !== null && (
        <small>
          {t("localModels.phaseElapsed", { time: metrics.elapsed })}
        </small>
      )}
    </div>
  );
}

export function LocalModelsPanel({
  client,
  initialKind,
}: {
  client: LocalModelsClient;
  initialKind: string | null;
}) {
  const t = useT();
  const [kind, setKind] = useState(
    initialKind === "image" || initialKind === "audio" ? initialKind : "all",
  );
  const [wizard, setWizard] = useState<LocalRecipe | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const [failure, setFailure] = useState("");
  const snapshot = client.snapshot;
  const operate = async (id: string, run: () => Promise<void>) => {
    setPending(id);
    setFailure("");
    try {
      await run();
    } catch (error) {
      setFailure(errorMessage(error));
    } finally {
      setPending(null);
    }
  };
  if (!snapshot)
    return (
      <section className="cw-omni-models" aria-busy={!client.error}>
        <p role="status">{client.error || t("localModels.loading")}</p>
        {client.error && (
          <button
            className="cw-settings-button"
            onClick={() => void client.refresh()}
          >
            {t("models.reload")}
          </button>
        )}
      </section>
    );
  const supported = snapshot.device.supported;
  const deployments = new Map(
    snapshot.deployments.map((item) => [item.recipeId, item]),
  );
  const target = wizard ? deployments.get(wizard.id) : undefined;
  const targetBusy = target && deploymentBusy(target.state);

  function deviceSummary() {
    return (
      <dl className="cw-local-facts">
        <div>
          <dt>{t("localModels.device")}</dt>
          <dd>
            {snapshot!.device.platform} · {snapshot!.device.arch}
          </dd>
        </div>
        <div>
          <dt>{t("localModels.memory")}</dt>
          <dd>
            {snapshot!.device.memoryBytes === null
              ? t("localModels.unknown")
              : `${gib(snapshot!.device.memoryBytes)} GiB`}
          </dd>
        </div>
        <div>
          <dt>{t("localModels.runtimeFreeDisk")}</dt>
          <dd>{gib(snapshot!.device.runtimeFreeBytes)} GiB</dd>
        </div>
        <div>
          <dt>{t("localModels.weightsFreeDisk")}</dt>
          <dd>{gib(snapshot!.device.weightsFreeBytes)} GiB</dd>
        </div>
        <div>
          <dt>{t("localModels.engine")}</dt>
          <dd>vLLM-Omni + vLLM-Metal</dd>
        </div>
      </dl>
    );
  }

  return (
    <section className="cw-omni-models" aria-label={t("localModels.title")}>
      {!supported && (
        <p className="cw-settings-notice" role="status">
          {t("localModels.unsupported")}
        </p>
      )}
      {(failure || client.error) && (
        <p className="cw-model-feedback" role="alert">
          {failure || client.error}
        </p>
      )}
      {wizard ? (
        <>
          <button
            className="cw-settings-button cw-settings-button-quiet cw-local-back"
            onClick={() => setWizard(null)}
          >
            {t("localModels.back")}
          </button>
          <header className="cw-local-heading">
            <div>
              <h3>{t("localModels.deployTitle", { name: wizard.name })}</h3>
              <p>{t("localModels.wizardHint")}</p>
            </div>
          </header>
          {deviceSummary()}
          <dl className="cw-local-facts">
            <div>
              <dt>{t("localModels.weights")}</dt>
              <dd>{wizard.modelId}</dd>
            </div>
            <div>
              <dt>{t("localModels.downloadSize")}</dt>
              <dd>
                {target?.totalBytes || wizard.downloadBytes
                  ? `${gib(target?.totalBytes || wizard.downloadBytes!)} GiB`
                  : t("localModels.sizeUnknown")}
              </dd>
            </div>
          </dl>
          <p className="cw-local-note">{t("localModels.experimentalHint")}</p>
          {wizard.referenceAudio && (
            <p className="cw-local-note">{t("localModels.voiceHint")}</p>
          )}
          <ol className="cw-omni-steps">
            {[
              "localModels.step.environment",
              "localModels.step.download",
              "localModels.step.start",
              "localModels.step.register",
            ].map((key) => (
              <li key={key}>{t(key as MessageKey)}</li>
            ))}
          </ol>
          {target && (
            <div className="cw-omni-progress">
              <strong role="status">{t(localStateKey(target.state))}</strong>
              <LocalDeploymentProgress deployment={target} />
              {target.errorCode && (
                <p>
                  {t(
                    errorKeys[target.errorCode] ?? "localModels.error.generic",
                  )}
                </p>
              )}
              {target.state === "ready" && (
                <p>
                  {t(
                    wizard.operation === "asr"
                      ? "localModels.asrReady"
                      : "localModels.readyHint",
                  )}
                </p>
              )}
            </div>
          )}
          <div className="cw-local-actions cw-local-wizard-actions">
            {targetBusy ? (
              <button
                className="cw-settings-button"
                disabled={pending !== null || target.state === "stopping"}
                onClick={() =>
                  void operate(wizard.id, () => client.stop(target!.id))
                }
              >
                {t("localModels.cancelDeployment")}
              </button>
            ) : target?.state === "ready" ? (
              <button
                className="cw-settings-button cw-settings-button-primary"
                onClick={() => setWizard(null)}
              >
                {t("localModels.done")}
              </button>
            ) : (
              <button
                className="cw-settings-button cw-settings-button-primary"
                disabled={!supported || pending !== null}
                onClick={() =>
                  void operate(wizard.id, () => client.deploy(wizard.id))
                }
              >
                {t(
                  target?.installed
                    ? "localModels.start"
                    : "localModels.deploy",
                )}
              </button>
            )}
          </div>
        </>
      ) : (
        <>
          <header className="cw-local-heading">
            <div>
              <h3>{t("localModels.title")}</h3>
              <p>{t("localModels.listHint")}</p>
            </div>
            <button
              className="cw-settings-button cw-settings-button-quiet"
              onClick={() => void client.refresh()}
            >
              {t("models.reload")}
            </button>
          </header>
          <nav
            className="cw-model-categories"
            aria-label={t("models.categories")}
          >
            <button
              aria-pressed={kind === "all"}
              onClick={() => setKind("all")}
            >
              {t("localModels.all")}
            </button>
            <button
              aria-pressed={kind === "image"}
              onClick={() => setKind("image")}
            >
              {t("models.category.imageShort")}
            </button>
            <button
              aria-pressed={kind === "audio"}
              onClick={() => setKind("audio")}
            >
              {t("models.category.audioShort")}
            </button>
          </nav>
          <div className="cw-local-grid">
            {snapshot.recipes
              .filter((recipe) => kind === "all" || recipe.kind === kind)
              .map((recipe) => {
                const deployment = deployments.get(recipe.id);
                const busy = deployment && deploymentBusy(deployment.state);
                return (
                  <article className="cw-local-card" key={recipe.id}>
                    <div className="cw-local-card-heading">
                      <span className="cw-omni-model-icon">
                        <CanvasIcon name={recipe.kind} size={22} />
                      </span>
                      <div>
                        <h4>{recipe.name}</h4>
                        <p>{t(`localModels.operation.${recipe.operation}`)}</p>
                      </div>
                      <span className="cw-local-badge">
                        {t("localModels.experimental")}
                      </span>
                    </div>
                    <p className="cw-local-model-id" title={recipe.modelId}>
                      {recipe.modelId}
                    </p>
                    <div className="cw-local-card-status" role="status">
                      <span data-ready={deployment?.state === "ready"}>
                        {deployment
                          ? t(localStateKey(deployment.state))
                          : t("localModels.notInstalled")}
                      </span>
                      <small>
                        {recipe.downloadBytes
                          ? `${gib(recipe.downloadBytes)} GiB`
                          : t("localModels.sizeUnknown")}
                      </small>
                    </div>
                    {deployment && (
                      <LocalDeploymentProgress deployment={deployment} />
                    )}
                    {deployment?.errorCode && (
                      <p className="cw-model-feedback">
                        {t(
                          errorKeys[deployment.errorCode] ??
                            "localModels.error.generic",
                        )}
                      </p>
                    )}
                    <div className="cw-local-actions">
                      {!deployment ||
                      deployment.state === "failed" ||
                      deployment.state === "stopped" ? (
                        <button
                          className="cw-settings-button cw-settings-button-primary"
                          disabled={!supported || pending !== null}
                          onClick={() => setWizard(recipe)}
                        >
                          {t(
                            deployment?.installed
                              ? "localModels.start"
                              : deployment
                                ? "localModels.resume"
                                : "localModels.setUp",
                          )}
                        </button>
                      ) : (
                        <button
                          className="cw-settings-button"
                          disabled={
                            pending !== null || deployment.state === "stopping"
                          }
                          onClick={() =>
                            void operate(recipe.id, () =>
                              client.stop(deployment.id),
                            )
                          }
                        >
                          {t(
                            busy
                              ? "localModels.cancelDeployment"
                              : "localModels.stop",
                          )}
                        </button>
                      )}
                      {deployment && (
                        <button
                          className="cw-settings-button cw-settings-button-quiet"
                          onClick={() => setWizard(recipe)}
                        >
                          {t("localModels.details")}
                        </button>
                      )}
                      {deployment && !busy && (
                        <button
                          className="cw-settings-button cw-settings-button-quiet"
                          disabled={pending !== null}
                          onClick={() => setRemoving(deployment.id)}
                        >
                          {t("localModels.remove")}
                        </button>
                      )}
                    </div>
                    {removing === deployment?.id && (
                      <div className="cw-local-remove" role="alert">
                        <p>{t("localModels.removeHint")}</p>
                        <button
                          className="cw-settings-button"
                          disabled={pending !== null}
                          onClick={() =>
                            void operate(recipe.id, async () => {
                              await client.remove(deployment.id);
                              setRemoving(null);
                            })
                          }
                        >
                          {t("localModels.confirmRemove")}
                        </button>
                        <button
                          className="cw-settings-button cw-settings-button-quiet"
                          onClick={() => setRemoving(null)}
                        >
                          {t("models.cancel")}
                        </button>
                      </div>
                    )}
                  </article>
                );
              })}
          </div>
          <p className="cw-local-note">{t("localModels.switchHint")}</p>
        </>
      )}
      <details className="cw-local-storage">
        <summary>{t("localModels.storage")}</summary>
        <p>{t("localModels.weightsDirectory")}</p>
        <code>{snapshot.modelCacheDirectory}</code>
        <p>{t("localModels.runtimeDirectory")}</p>
        <code>{snapshot.directory}</code>
        <p>{t("localModels.logHint")}</p>
      </details>
    </section>
  );
}
