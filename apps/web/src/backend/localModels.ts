import { useCallback, useEffect, useRef, useState } from "react";
import { errorMessage, json, request } from "./api.ts";

export type DeploymentState =
  | "preparing"
  | "downloading"
  | "starting"
  | "ready"
  | "stopping"
  | "stopped"
  | "failed";
export interface LocalRecipe {
  id: string;
  name: string;
  modelId: string;
  kind: "image" | "audio";
  operation: "image" | "tts" | "asr";
  downloadBytes: number | null;
  experimental: boolean;
  referenceAudio: boolean;
}
export interface LocalDeployment {
  id: string;
  recipeId: string;
  configId: string | null;
  state: DeploymentState;
  errorCode: string | null;
  installed: boolean;
  revision: string | null;
  totalBytes: number | null;
  progress: {
    phase?: string;
    phaseStartedAt?: number;
    artifact?: string;
    completedBytes?: number;
    totalBytes?: number;
    bytesPerSecond?: number | null;
    sampledAt?: number;
    completed?: number;
    total?: number;
    unit?: string;
  } | null;
}
export interface LocalModelsSnapshot {
  revision: number;
  catalogRevision: number;
  device: {
    supported: boolean;
    platform: string;
    arch: string;
    memoryBytes: number | null;
    runtimeFreeBytes: number;
    weightsFreeBytes: number;
  };
  directory: string;
  modelCacheDirectory: string;
  runtime: { id: string; state: string; shared: boolean };
  recipes: LocalRecipe[];
  deployments: LocalDeployment[];
}
export function deploymentBusy(state: DeploymentState) {
  return ["preparing", "downloading", "starting", "stopping"].includes(state);
}

export function useLocalModels(onCatalogChanged: () => Promise<void>) {
  const [snapshot, setSnapshot] = useState<LocalModelsSnapshot | null>(null);
  const [error, setError] = useState("");
  const current = useRef<LocalModelsSnapshot | null>(null);
  const changed = useRef(onCatalogChanged);
  changed.current = onCatalogChanged;
  const alive = useRef(true);
  const requestId = useRef(0);
  const refresh = useCallback(async () => {
    const serial = ++requestId.current;
    try {
      const next = await request<LocalModelsSnapshot>("/local-models");
      if (!alive.current || serial !== requestId.current) return;
      const previous = current.current;
      current.current = next;
      setSnapshot(next);
      setError("");
      if (previous && next.catalogRevision !== previous.catalogRevision)
        await changed.current();
    } catch (failure) {
      if (alive.current && serial === requestId.current)
        setError(errorMessage(failure));
    }
  }, []);
  useEffect(() => {
    alive.current = true;
    let timer: ReturnType<typeof setTimeout>;
    let disposed = false;
    const poll = async () => {
      await refresh();
      if (!disposed)
        timer = setTimeout(
          poll,
          current.current?.deployments.some((item) =>
            deploymentBusy(item.state),
          )
            ? 1000
            : 5000,
        );
    };
    void poll();
    return () => {
      disposed = true;
      alive.current = false;
      requestId.current++;
      clearTimeout(timer);
    };
  }, [refresh]);
  const act = async (path: string, options: RequestInit) => {
    try {
      setError("");
      await request(path, options);
      await refresh();
      await changed.current();
    } catch (failure) {
      if (alive.current) setError(errorMessage(failure));
      throw failure;
    }
  };
  return {
    snapshot,
    error,
    refresh,
    deploy: (recipeId: string) =>
      act("/local-models", json("POST", { recipeId })),
    start: (id: string) => act(`/local-models/${id}/start`, { method: "POST" }),
    stop: (id: string) => act(`/local-models/${id}/stop`, { method: "POST" }),
    remove: (id: string) => act(`/local-models/${id}`, { method: "DELETE" }),
  };
}

export type LocalModelsClient = ReturnType<typeof useLocalModels>;
