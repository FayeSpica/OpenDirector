import { useEffect, useRef, useState } from "react";
import { errorMessage } from "../../backend/api";
import { conversation, conversationIsEmpty, saveChatDraft } from "../../backend/chat";
import { draftOf } from "../../backend/chatDrafts";
import { getEditingState } from "../../backend/editSession";
import { releaseBackendProject } from "../../backend/projects";
import {
  createWorkspaceProject, lastWorkspaceProjectId, listWorkspaceProjects,
  openWorkspaceProject, primeInitialWorkspace, workspaceProjectPath, type WorkspaceProject,
} from "../../backend/workspace";
import { tNow } from "../../i18n/messages";
import { useT, type Translate } from "../../i18n/I18nProvider";
import { projectDisplayName } from "../canvas/projectDisplayName";
import HomePage from "./HomePage";

export type HomeEntry = "idea" | "blank" | "existing";
type Action = { kind: HomeEntry; id: string };
const draftKey = "opendirector.home.idea.v1";

function defaultName(suffix: number) {
  return suffix === 1 ? tNow("errors.backend.untitled") : tNow("errors.backend.untitledSuffix", { suffix });
}

function pendingCreation(): Action | null {
  const action = window.history.state?.homeCreation;
  if ((action?.kind === "idea" || action?.kind === "blank") && typeof action.id === "string") return action;
  return null;
}

function readIdea() {
  try { return sessionStorage.getItem(draftKey) ?? ""; }
  catch { return ""; }
}

async function openFromHome(action: Action, idea: string, t: Translate) {
  const { id, kind } = action;
  if (kind !== "existing") {
    const { projects, unreadable } = await listWorkspaceProjects({ fresh: true });
    if (!projects.some(p => p.id === id)) {
      const names = new Set([...projects, ...unreadable].map(p => p.name.toLowerCase()));
      const indices = new Set(projects.map(p => p.defaultNameIndex));
      let index = 1;
      while (
        indices.has(index) ||
        names.has(defaultName(index).toLowerCase()) ||
        names.has(projectDisplayName(t, "", index).toLowerCase())
      ) index++;
      await createWorkspaceProject(defaultName(index), id, index);
    }
  }
  const document = await openWorkspaceProject({ id });
  if (kind !== "idea") return document;
  try {
    if (getEditingState(id)?.mode !== "edit") throw new Error(t("home.draftConflict"));
    const { conversation: stored, activeTurnId } = await conversation(id);
    if (activeTurnId) throw new Error(t("home.draftConflict"));
    if (conversationIsEmpty(stored)) {
      await saveChatDraft(id, draftOf({ ...stored, draft: idea, draftContent: [{ type: "text", text: idea }] }));
    } else if (stored.draft !== idea) {
      throw new Error(t("home.draftConflict"));
    }
    return document;
  } catch (error) {
    await releaseBackendProject();
    throw error;
  }
}

export default function Home({ onEnter }: { onEnter: (entry: HomeEntry) => void }) {
  const t = useT();
  const [idea, setIdea] = useState(readIdea);
  const [projects, setProjects] = useState<WorkspaceProject[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState(pendingCreation);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const running = useRef(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    listWorkspaceProjects({ fresh: true }).then(result => {
      if (!cancelled) setProjects(result.projects);
    }).catch(reason => {
      if (!cancelled) setError(previous => previous || errorMessage(reason));
    }).finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [reload]);

  function changeIdea(text: string) {
    setIdea(text);
    try {
      if (text) sessionStorage.setItem(draftKey, text);
      else sessionStorage.removeItem(draftKey);
    } catch { return; }
  }

  async function enter(kind: HomeEntry, id = pending?.kind === kind ? pending.id : crypto.randomUUID()) {
    if (running.current || (kind === "idea" && !idea.trim())) return;
    running.current = true;
    setBusy(true);
    setError("");
    const action = { kind, id };
    setPending(action);
    try {
      if (kind !== "existing") {
        window.history.replaceState({ ...window.history.state, homeCreation: action }, "");
      }
      const document = await openFromHome(action, idea, t);
      window.history.replaceState(null, "", workspaceProjectPath(id));
      if (kind === "idea") changeIdea("");
      primeInitialWorkspace(document);
      onEnter(kind);
    } catch (reason) {
      setError(errorMessage(reason));
      setReload(value => value + 1);
      setBusy(false);
      running.current = false;
    }
  }

  return <HomePage
    projects={projects} lastId={lastWorkspaceProjectId()} loading={loading}
    busy={busy} idea={idea} onIdeaChange={changeIdea}
    error={error || (!busy && pending ? t("home.resume") : "")}
    canRetry={pending?.kind !== "idea" || !!idea.trim()}
    onStartNew={pending && pending.kind !== "existing" && (pending.kind === "blank" || idea.trim())
      ? () => void enter(pending.kind, crypto.randomUUID()) : undefined}
    onCreate={() => void enter("idea")} onBlank={() => void enter("blank")}
    onOpen={id => void enter("existing", id)}
    onRetry={() => {
      if (pending) void enter(pending.kind, pending.id);
      else { setError(""); setReload(value => value + 1); }
    }}
  />;
}
