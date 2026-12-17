import { useEffect, useState } from "react";
import type { LinkedVideo } from "../../desktop";
import { useT } from "../../i18n/I18nProvider";

export function LinkedVideoCard({ link, active, locked }: {
  link: LinkedVideo; active: boolean; locked: boolean;
}) {
  const t = useT();
  const videos = window.opendirectorDesktop?.videos;
  const [attempt, retry] = useState(0);
  const [url, setUrl] = useState("");
  const [status, setStatus] = useState<"offline" | "changed" | "failed" | "check" | "preview">("preview");
  const { projectId, assetId, fingerprint } = link;
  useEffect(() => {
    if (!active || !videos) return;
    let disposed = false;
    let ticket = "";
    let timer: ReturnType<typeof setTimeout>;
    function unavailable(state: "offline" | "changed") {
      if (disposed) return;
      if (ticket) videos!.release(ticket);
      ticket = "";
      setUrl("");
      setStatus(state);
    }
    function check() {
      timer = setTimeout(() => {
        unavailable("offline");
      }, 8000);
      videos!.check(ticket).catch(() => "offline" as const).then(state => {
        clearTimeout(timer);
        if (disposed || !ticket) return;
        if (state !== "ready") unavailable(state);
        else timer = setTimeout(check, 10000);
      });
    }
    timer = setTimeout(() => { if (!disposed) setStatus("offline"); }, 8000);
    setUrl("");
    setStatus("preview");
    videos.preview({ projectId, assetId, fingerprint, size: link.size, name: link.name }).then(result => {
      clearTimeout(timer);
      if (result === "offline" || result === "changed") {
        if (!disposed) setStatus(result);
      } else if (disposed) videos.release(result);
      else {
        ticket = result;
        setUrl(ticket);
        setStatus("preview");
        timer = setTimeout(check, 10000);
      }
    }).catch(() => { if (!disposed) setStatus("offline"); });
    return () => {
      disposed = true;
      clearTimeout(timer);
      if (ticket) videos.release(ticket);
    };
  }, [active, videos, projectId, assetId, fingerprint, link.size, link.name, attempt]);

  async function relink() {
    if (!videos || locked) return;
    setStatus("check");
    try {
      const result = await videos.pick(projectId, link);
      if (typeof result === "string") setStatus(result);
      else retry(n => n + 1);
    } catch { setStatus("failed"); }
  }

  return <div className="cw-linked-video nodrag nopan nowheel">
    {active && url && <video controls preload="metadata" src={url}
      onError={() => setStatus("failed")} onStalled={() => setStatus("offline")}
      onPlaying={() => setStatus("preview")} />}
    <div role="status">
      {t(videos ? `canvas.link.${status}` : "canvas.link.desktop")}
      {videos && status !== "check" && <>
        {status !== "preview" && <button onClick={() => retry(n => n + 1)}>{t("canvas.link.retry")}</button>}
        {!locked && <button onClick={relink}>{t("canvas.link.relink")}</button>}
      </>}
    </div>
  </div>;
}
