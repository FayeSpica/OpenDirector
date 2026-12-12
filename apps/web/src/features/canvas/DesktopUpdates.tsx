import { useEffect, useRef, useState } from "react";
import { Streamdown } from "streamdown";
import { createPortal } from "react-dom";
import type { DesktopUpdates, UpdateSnapshot } from "../../desktop";
import { useI18n } from "../../i18n/I18nProvider";
import { CanvasIcon } from "./CanvasIcon";
import "./text-markdown.css";

const noteElements = [
  "p", "br", "hr", "h1", "h2", "h3", "h4", "h5", "h6", "strong", "em", "del",
  "ul", "ol", "li", "blockquote", "pre", "code", "table", "thead", "tbody", "tr", "th", "td",
];

function useUpdates(updates: DesktopUpdates) {
  const [snapshot, setSnapshot] = useState<UpdateSnapshot | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let waiting = true;
    const unsubscribe = updates.subscribe(value => {
      waiting = false;
      setFailed(false);
      setSnapshot(value);
    });
    void updates.snapshot().then(value => {
      if (waiting) setSnapshot(value);
    }, () => {
      if (waiting) setFailed(true);
    });
    return () => {
      waiting = false;
      unsubscribe();
    };
  }, [updates]);
  return { snapshot, failed };
}

export function UpdateIndicator({ updates }: { updates: DesktopUpdates }) {
  const { t } = useI18n();
  const { snapshot } = useUpdates(updates);
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => updates.onMenu(() => {
    if (!document.querySelector("#settings-dialog .cw-updates")) setOpen(true);
  }), [updates]);
  useEffect(() => {
    if (open) dialog.current?.showModal();
  }, [open]);
  return <>
    {snapshot?.badge && snapshot.compatible && (
      <button
        className="cw-update-badge"
        title={t("updates.available", { version: snapshot.compatible, platform: snapshot.platform })}
        onClick={() => setOpen(true)}
      >
        <CanvasIcon name="arrowUp" size={16} />
        <span>{snapshot.compatible}</span>
      </button>
    )}
    {open && createPortal(
      <dialog ref={dialog} className="cw-settings-dialog cw-update-dialog"
        aria-labelledby="update-title" onClose={() => setOpen(false)}>
        <header className="cw-settings-header">
          <h2 id="update-title">{t("updates.about")}</h2>
          <button className="cw-settings-close" aria-label={t("common.close")}
            onClick={() => dialog.current?.close()}>
            <CanvasIcon name="close" size={20} />
          </button>
        </header>
        <div className="cw-settings-body">
          <UpdatePanel updates={updates} onClose={() => dialog.current?.close()} />
        </div>
      </dialog>,
      document.body,
    )}
  </>;
}

export function UpdatePanel({ updates, onClose }: {
  updates: DesktopUpdates;
  onClose: () => void;
}) {
  const { t, locale } = useI18n();
  const { snapshot, failed } = useUpdates(updates);
  const [failure, setFailure] = useState<"unavailable" | "openFailed" | null>(null);
  async function act(request: Promise<UpdateSnapshot | boolean>) {
    setFailure(null);
    try {
      if ((await request) === false) setFailure("openFailed");
    } catch {
      setFailure("unavailable");
    }
  }
  if (!snapshot && !failed) return <div className="cw-updates" role="status">{t("updates.checking")}</div>;
  const error = failure || (failed ? "unavailable" : snapshot?.error);
  const formatDate = (time: number) => new Date(time).toLocaleString(locale);
  const offer = snapshot?.status === "available" && snapshot.compatible;
  const pending = snapshot?.status === "pending" || (offer && offer !== snapshot?.latest);
  return <div className="cw-updates">
    <div className="cw-settings-field">
      {snapshot && <div>
        <strong>{t("updates.installed", { version: snapshot.current, platform: snapshot.platform })}</strong>
        <p>{snapshot.lastSuccess ? t("updates.last", { date: formatDate(snapshot.lastSuccess) }) : t("updates.never")}</p>
      </div>}
      <button className="cw-settings-button cw-update-check" disabled={snapshot?.checking}
        onClick={() => void act(updates.check())}>
        {t(snapshot?.checking ? "updates.checking" : error ? "common.retry" : "updates.check")}
      </button>
    </div>
    {snapshot && <div className="cw-settings-field">
      <div>
        <label htmlFor="updates-automatic">{t("updates.automatic")}</label>
        <p>{t(snapshot.canAutomate ? "updates.hint" : "updates.development")}</p>
      </div>
      <button id="updates-automatic" className="cw-settings-switch" role="switch"
        aria-checked={snapshot.automatic} disabled={!snapshot.canAutomate}
        onClick={() => void act(updates.setAutomatic(!snapshot.automatic))}>
        <span />
      </button>
    </div>}
    <div role="status">
      {snapshot?.checking ? t("updates.checking") : error ? (
        <div className="cw-settings-notice">
          <span>{t(`updates.${error}`)} {error === snapshot?.error && snapshot.retryAt && t("updates.retryAt", { date: formatDate(snapshot.retryAt) })}</span>
        </div>
      ) : snapshot?.status === "current" ? t("updates.current") : null}
      {snapshot && pending && snapshot.latest && (
        <p>{t("updates.pending", { version: snapshot.latest, platform: snapshot.platform })}</p>
      )}
      {snapshot && offer && (
        <strong>{t("updates.available", { version: offer, platform: snapshot.platform })}</strong>
      )}
    </div>
    {snapshot && offer && <>
      <div>
        <h3>{t("updates.notes")}</h3>
        <div className="cw-update-notes" dir="auto" tabIndex={0}>
          {snapshot.notes.trim() ? (
            <Streamdown
              className="cw-text-markdown"
              mode="static"
              controls={false}
              skipHtml
              rehypePlugins={[]}
              allowedElements={noteElements}
              unwrapDisallowed
              components={{
                pre: ({ children }) => <pre>{children}</pre>,
                code: ({ children }) => <code>{children}</code>,
              }}
            >
              {snapshot.notes}
            </Streamdown>
          ) : t("updates.noNotes")}
        </div>
      </div>
      <div className="cw-update-actions">
        <button className="cw-settings-button cw-settings-button-primary cw-update-download"
          onClick={() => void act(updates.open("download", offer))}>
          {t("updates.download", { version: offer })}<CanvasIcon name="arrowUpRight" size={14} />
        </button>
        <button className="cw-settings-button cw-update-later" onClick={onClose}>{t("updates.later")}</button>
        {snapshot.skipped === offer ? <span>{t("updates.skipped")}</span> : (
          <button className="cw-settings-button cw-settings-button-quiet cw-update-skip"
            onClick={() => void act(updates.skip(offer))}>{t("updates.skip")}</button>
        )}
      </div>
    </>}
    <button className="cw-update-release"
      onClick={() => void act(snapshot?.latest ? updates.open("release", snapshot.latest) : updates.open("releases"))}>
      {snapshot?.latest ? t("updates.release", { version: snapshot.latest }) : t("updates.releases")}
      <CanvasIcon name="arrowUpRight" size={14} />
    </button>
  </div>;
}
