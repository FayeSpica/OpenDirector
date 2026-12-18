import { thinker } from "./thinker";
import { actions, type Action } from "../../providers/voiceExamples";
import {
  fishConfigured as configured,
  useVoicePreferences,
  saveVoicePreferences,
} from "../../providers/voicePreferences";
import { isLanWorkspace } from "../workspace/workspaceHost";
import { useEffect, useRef, useState } from "react";
import type { WorkspaceRuntime } from "../workspace/runtimeTypes.ts";
import { fish, microphone } from "./audio.ts";
import { type Result, executeIntent, observe } from "./mock.ts";
import { connectTools } from "./execute.ts";
import "./realtime.css";

type Status =
  | Result
  | "idle"
  | "connecting"
  | "listening"
  | "thinking"
  | "stopped"
  | "micError"
  | "socksError"
  | "transportError"
  | "upgradeRejected"
  | "thinkerError"
  | "fishError"
  | "saveError"
  | "detected";

type VoiceProps = { rt: WorkspaceRuntime; readOnly: boolean };
export function RealtimeCanvas(props: VoiceProps) {
  const prefs = useVoicePreferences();
  if (!prefs.enabled || isLanWorkspace()) return null;
  return (
    <VoiceSession
      {...props}
      key={prefs.service + prefs.language + prefs.preset}
      preferences={prefs}
    />
  );
}
function VoiceSession({
  preferences,
  rt,
  readOnly,
}: {
  preferences: ReturnType<typeof useVoicePreferences>;
  rt: WorkspaceRuntime;
  readOnly: boolean;
}) {
  const { t } = rt;
  const [open, setOpen] = useState(false);
  const [menu, setMenu] = useState<"options" | null>(null);
  const [input, setInput] = useState("");
  const root = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!menu) return;
    const dismiss = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setMenu(null);
    };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [menu]);
  const localFish = preferences.service === "thinker";
  const live = preferences.service !== "mock";
  const notice = localFish
    ? "realtime.thinkerNotice"
    : live
      ? "realtime.notice"
      : "realtime.local";
  const [preset, setPreset] = useState<Action>(preferences.preset);
  const [active, setActive] = useState(false);
  const [status, setStatus] = useState<Status>("idle");
  const [reply, setReply] = useState("");
  const session = useRef<AbortController | null>(null);
  const currentRuntime = useRef(rt);
  currentRuntime.current = rt;
  const busy = useRef(false);
  const pending = useRef<AbortController | null>(null);

  function stop(reason: Status = "stopped") {
    session.current?.abort();
    pending.current?.abort();
    root.current?.style.removeProperty("--level");
    setActive(false);
    setStatus(reason);
    setReply("");
  }
  useEffect(() => {
    const hide = () => {
      if (document.hidden) stop();
    };
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("pagehide", hide);
    return () => {
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("pagehide", hide);
      session.current?.abort();
      pending.current?.abort();
    };
  }, []);

  async function start(localAction?: Action) {
    if (readOnly || active) return;
    setMenu(null);
    stop();
    const controller = new AbortController();
    session.current = controller;
    const { signal } = controller;
    const fail = (reason: Status) => {
      if (!signal.aborted) stop(reason);
    };
    setActive(true);
    setStatus("connecting");
    let view = observe(rt);
    const execute = async (action: Action): Promise<Result> => {
      if (signal.aborted) return "stale";
      if (busy.current) return "busy";
      busy.current = true;
      const request = new AbortController();
      pending.current = request;
      setStatus("thinking");
      try {
        const result = await executeIntent(rt, action, view, request.signal);
        if (!signal.aborted && !request.signal.aborted) setStatus(result);
        return result;
      } catch {
        if (!signal.aborted && !request.signal.aborted) setStatus("failed");
        return "failed";
      } finally {
        request.abort();
        busy.current = false;
      }
    };
    if (localAction) {
      await execute(localAction);
      if (!signal.aborted) {
        controller.abort();
        setActive(false);
      }
      return;
    }
    const mock = () => {
      setStatus("thinking");
      const timer = setTimeout(async () => {
        await execute(preset);
        if (!signal.aborted) {
          controller.abort();
          setActive(false);
        }
      }, 900);
      signal.addEventListener("abort", () => clearTimeout(timer), {
        once: true,
      });
    };

    let client: ReturnType<typeof fish> | undefined;
    let streaming = false,
      voiced = 0,
      quiet = 0,
      finished = false;
    try {
      const opening = live
        ? connectTools(rt.doc.id, signal).catch(() => null)
        : null;
      await microphone(
        signal,
        (pcm) => {
          const energy = Math.sqrt(
            pcm.reduce((sum, v) => sum + v * v, 0) / pcm.length,
          );
          root.current?.style.setProperty(
            "--level",
            String(Math.min(1, energy / 3600)),
          );
          if (live) {
            if (streaming) client?.append(pcm);
            return;
          }
          if (finished) return;
          const loud = energy > 500;
          if (loud) {
            if (!voiced) view = observe(rt);
            voiced++;
            quiet = 0;
            if (voiced === 4) setStatus("detected");
          } else if (voiced >= 4 && ++quiet >= 12) {
            finished = true;
            mock();
          } else if (voiced < 4) voiced = 0;
        },
        () => fail("micError"),
        localFish ? 16000 : 24000,
      );
      if (signal.aborted) return;
      if (!live) {
        setStatus("listening");
        const timeout = setTimeout(() => fail("stopped"), 20000);
        signal.addEventListener("abort", () => clearTimeout(timeout), {
          once: true,
        });
        return;
      }
      const gateway = await opening;
      if (signal.aborted) return;
      if (!gateway) return fail("failed");
      let turn = new AbortController();
      let queue = Promise.resolve();
      signal.addEventListener("abort", () => turn.abort(), { once: true });
      const connect = localFish ? thinker : fish;
      client = connect({
        thinking: () => setStatus("thinking"),
        signal,
        locale:
          preferences.language === "auto" ? rt.locale : preferences.language,
        tools: gateway.tools,
        execute: (call) => {
          const task = turn;
          const operation = queue.then(async () => {
            if (task.signal.aborted) return { status: "stale" };
            setStatus("thinking");
            try {
              const result = await gateway.invoke(
                currentRuntime.current,
                call,
                view.cursor,
                task.signal,
                true,
              );
              if (!task.signal.aborted) {
                if (typeof result.eventCursor === "number")
                  view.cursor = result.eventCursor;
                setStatus(
                  result.status === "rejected"
                    ? "failed"
                    : result.status === "stale"
                      ? "stale"
                      : "listening",
                );
              }
              return result;
            } catch {
              if (!task.signal.aborted) setStatus("failed");
              return { status: "unknown" };
            }
          });
          queue = operation.then(() => {});
          return operation;
        },
        ready: () => {
          streaming = true;
          setStatus("listening");
        },
        error: (attempt) => {
          if (localFish) return fail("thinkerError");
          fail(attempt ? "transportError" : "fishError");
          if (!attempt) return;
          void fetch(attempt, {
            credentials: "omit",
            redirect: "error",
            signal: AbortSignal.timeout(1500),
          })
            .then((r) => r.text())
            .then((code) => {
              if (session.current !== controller) return;
              if (code === "socks") setStatus("socksError");
              if (code === "rejected") setStatus("upgradeRejected");
            })
            .catch(() => {
            });
        },
        interrupt: () => {
          pending.current?.abort();
          turn.abort();
          turn = new AbortController();
          view = observe(currentRuntime.current);
          setStatus("listening");
          setReply("");
        },
        reply: setReply,
      });
    } catch {
      fail("micError");
    }
  }

  function collapse() {
    setMenu(null);
    stop("idle");
    setOpen(false);
  }

  function sendText() {
    const normalize = (value: string) =>
      value.toLowerCase().replace(/[\s。.!！]+/g, "");
    const command = normalize(input);
    if (!command || active || readOnly) return;
    const action = actions.find((a) =>
      [t(`realtime.${a}`), ...t(`realtime.alias.${a}`).split("|")].some(
        (v) => normalize(v) === command,
      ),
    );
    if (!action) {
      setStatus("invalid");
      setReply("");
      setMenu("options");
      return;
    }
    setInput("");
    void start(action);
  }

  const mode = localFish ? "Fish · A100" : live ? "Fish" : t("realtime.mock");
  const voiceLabel = t(live ? "realtime.start" : "realtime.trigger");
  const label = active
    ? t("realtime.stop")
    : input.trim()
      ? t("realtime.send")
      : voiceLabel;
  const mic = (
    <svg
      aria-hidden="true"
      width="21"
      height="21"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
    >
      <rect x="9" y="2.5" width="6" height="12" rx="3" />
      <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 18v3.5" />
    </svg>
  );

  if (!open)
    return (
      <div className="od-voice is-compact">
        <button
          type="button"
          className="od-voice-launch"
          onClick={() => {
            setOpen(true);
            void start();
            requestAnimationFrame(() =>
              field.current?.focus({ preventScroll: true }),
            );
          }}
          disabled={readOnly}
          aria-label={t("realtime.title") + " · " + mode + " · " + voiceLabel}
          title={t(readOnly ? "realtime.readOnlyHint" : notice)}
        >
          {mic}
          <span>{t("realtime.title")}</span>
          <small>{mode}</small>
        </button>
      </div>
    );

  return (
    <div
      className="od-voice"
      ref={root}
      data-phase={status}
      role="region"
      aria-label={t("realtime.title")}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key !== "Escape" || e.nativeEvent.isComposing) return;
        if (active) stop();
        else if (menu) setMenu(null);
        else collapse();
      }}
    >
      <button
        type="button"
        className="od-voice-close"
        aria-label={t("realtime.minimize")}
        onClick={collapse}
      >
        <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
          <path
            d="M2 2l8 8M10 2l-8 8"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinecap="round"
          />
        </svg>
      </button>
      {menu && !active && !readOnly && (
        <div className="od-voice-pop">
          <div className="od-voice-options">
            <select
              aria-label={t("realtime.service")}
              value={preferences.service}
              onChange={(e) => {
                stop("idle");
                if (
                  !saveVoicePreferences({
                    ...preferences,
                    service: e.target.value as typeof preferences.service,
                  })
                )
                  setStatus("saveError");
              }}
            >
              <option value="thinker">Fish · A100</option>
              <option value="fish" disabled={!configured}>
                {t("realtime.cloud")}
              </option>
              <option value="mock">{t("realtime.mock")}</option>
            </select>
            <button type="button" onClick={collapse}>
              {t("realtime.minimize")}
            </button>
          </div>
          <p>{t(notice)}</p>
          {live ? (
            <p>{t("realtime.example")}</p>
          ) : (
            <select
              aria-label={t("realtime.preset")}
              value={preset}
              onChange={(e) => setPreset(e.target.value as Action)}
            >
              {actions.map((a) => (
                <option key={a} value={a}>
                  {t(`realtime.${a}`)}
                </option>
              ))}
            </select>
          )}
          <p>{t("realtime.commands")}</p>
          <div className="od-voice-examples">
            {actions.map((a) => (
              <button
                type="button"
                key={a}
                onClick={() => {
                  setInput(t(`realtime.${a}`));
                  setPreset(a);
                  setMenu(null);
                  requestAnimationFrame(() => field.current?.focus());
                }}
              >
                {t(`realtime.${a}`)}
              </button>
            ))}
          </div>
          <p>{t("realtime.boundary")}</p>
        </div>
      )}
      {reply && !menu && (
        <div className="od-voice-reply" aria-live="polite">
          {reply}
        </div>
      )}
      <form
        className="od-voice-bar"
        onSubmit={(event) => {
          event.preventDefault();
          sendText();
        }}
      >
        <input
          ref={field}
          type="text"
          autoComplete="off"
          aria-label={t("realtime.title")}
          disabled={readOnly}
          value={input}
          placeholder={t(
            readOnly
              ? "realtime.readOnlyHint"
              : active
                ? status === "listening"
                  ? "realtime.listening"
                  : "realtime.active"
                : "realtime.placeholder",
          )}
          onChange={(e) => {
            if (active) stop();
            setInput(e.target.value);
            setMenu(null);
            setReply("");
            setStatus("idle");
          }}
        />
        <button
          type="button"
          className="od-voice-wave"
          title={t("realtime.options")}
          aria-label={t("realtime.options")}
          aria-expanded={menu === "options"}
          disabled={active || readOnly}
          onClick={() => setMenu(menu === "options" ? null : "options")}
        >
          <i />
          <i />
          <i />
          <i />
        </button>
        <button
          className="od-voice-orb"
          type="button"
          aria-label={label}
          title={!active && !input.trim() ? t(notice) : label}
          disabled={readOnly}
          data-active={active}
          onClick={() =>
            active ? stop() : input.trim() ? sendText() : void start()
          }
        >
          {active ? (
            <span />
          ) : input.trim() ? (
            <svg
              width="22"
              height="22"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M12 20V4m-7 7 7-7 7 7" />
            </svg>
          ) : (
            mic
          )}
        </button>
      </form>
      <div className="od-voice-status" role="status" data-active={active}>
        <button
          type="button"
          aria-label={active ? t("realtime.stop") : undefined}
          onClick={() =>
            active
              ? stop()
              : readOnly
                ? collapse()
                : setMenu(menu === "options" ? null : "options")
          }
        >
          <i />
          {readOnly
            ? t("realtime.preview")
            : status === "idle"
              ? t("realtime.title") + " · " + mode
              : t(`realtime.${status}`)}
          {!active && (
            <svg
              width="12"
              height="12"
              viewBox="0 0 12 12"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.4"
              aria-hidden="true"
            >
              <path d="m3 7.5 3-3 3 3" />
            </svg>
          )}
        </button>
      </div>
    </div>
  );
}
