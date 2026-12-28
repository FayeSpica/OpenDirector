import { useMemo, useRef, useState } from "react";
import logo from "../../assets/open_director_logo.png";
import type { WorkspaceProject } from "../../backend/workspace";
import { useI18n } from "../../i18n/I18nProvider";
import { CanvasIcon } from "../canvas/CanvasIcon";
import { projectDisplayName } from "../canvas/projectDisplayName";
import coffee from "./coffee.webp";
import story from "./story.webp";
import travel from "./travel.webp";
import "./HomePage.css";

interface HomePageProps {
  projects: WorkspaceProject[];
  lastId?: string;
  loading: boolean;
  error?: string;
  busy: boolean;
  idea: string;
  onIdeaChange: (value: string) => void;
  onCreate: () => void;
  onBlank: () => void;
  onOpen: (id: string) => void;
  canRetry: boolean;
  onRetry: () => void;
  onStartNew?: () => void;
}

const examples = [
  { label: "home.ad", idea: "home.adIdea", image: coffee },
  { label: "home.travel", idea: "home.travelIdea", image: travel },
  { label: "home.story", idea: "home.storyIdea", image: story },
] as const;

function HomeIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.75" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 10 12 3l9 7v11h-6v-7H9v7H3Z" />
    </svg>
  );
}

const pageSize = 12;

export default function HomePage({
  projects, lastId, loading, error, busy, idea,
  onIdeaChange, onCreate, onBlank, onOpen, canRetry, onRetry, onStartNew,
}: HomePageProps) {
  const { locale, setLocale, t } = useI18n();
  const input = useRef<HTMLTextAreaElement>(null);
  const [limit, setLimit] = useState(pageSize);
  const canCreate = !busy && !!idea.trim();
  const ordered = useMemo(() => {
    const last = projects.find(project => project.id === lastId);
    const items = last ? [last, ...projects.filter(project => project.id !== lastId)] : projects;
    return items.map(({ id, name, defaultNameIndex }) => ({
      id, title: projectDisplayName(t, name, defaultNameIndex),
    }));
  }, [projects, lastId, t]);

  function fillExample(text: string) {
    onIdeaChange(idea ? idea + "\n" + text : text);
    input.current?.focus();
    input.current?.scrollIntoView({ block: "center" });
  }

  return (
    <div className="od-home">
      <header className="od-home-bar">
        <span aria-current="page"><HomeIcon />{t("home.title")}</span>
        <button className="od-home-blank" disabled={busy} onClick={onBlank}>
          <CanvasIcon name="plus" size={16} />{t("home.blank")}
        </button>
        <div className="od-home-language" role="group" aria-label={t("common.language")}>
          <button aria-pressed={locale === "zh-CN"} onClick={() => setLocale("zh-CN")}>{t("common.chinese")}</button>
          <button aria-pressed={locale === "en-US"} onClick={() => setLocale("en-US")}>{t("common.englishShort")}</button>
        </div>
      </header>

      <aside className="od-home-side">
        <div className="od-home-brand"><img src={logo} alt="" />{t("home.brand")}</div>
        <button aria-current="page" onClick={() => input.current?.focus()}>
          <HomeIcon />{t("home.title")}
        </button>
        {ordered.length > 0 && <h2>{t("canvas.project.caption")}</h2>}
        <nav aria-label={t("canvas.project.menuLabel")}>
          {ordered.slice(0, 6).map(({ id, title }) => (
            <button key={id} disabled={busy} title={title} onClick={() => onOpen(id)}>
              <CanvasIcon name="timeline" /><span>{title}</span>
            </button>
          ))}
        </nav>
      </aside>

      <main>
        <h1>{t("home.heading")}</h1>
        <div className="od-home-composer">
          <textarea
            ref={input}
            value={idea}
            readOnly={busy}
            aria-label={t("home.idea")}
            aria-describedby="od-home-hint"
            placeholder={t("home.placeholder")}
            onChange={event => onIdeaChange(event.target.value)}
            onKeyDown={event => {
              if (event.key === "Enter" && (event.metaKey || event.ctrlKey) && !event.nativeEvent.isComposing) {
                event.preventDefault();
                if (canCreate && !event.repeat) onCreate();
              }
            }}
          />
          <div>
            <span id="od-home-hint"><CanvasIcon name="chatBubble" size={16} />{t("home.hint")}</span>
            <button className="od-home-create" disabled={!canCreate} onClick={onCreate}>
              {t("home.create")}<CanvasIcon name="arrowRight" />
            </button>
          </div>
        </div>
        {busy && <div role="status"><span className="canvas-loading-spinner" />{t("app.loading")}</div>}
        {error && (
          <div role="alert">
            <span>{error}</span>
            <button disabled={busy || !canRetry} onClick={onRetry}>{t("common.retry")}</button>
            {onStartNew && <button disabled={busy} onClick={onStartNew}>{t("home.startNew")}</button>}
          </div>
        )}

        <section>
          <h2>{t("home.examples")}<small>{t(idea ? "home.append" : "home.fill")}</small></h2>
          <div className="od-home-examples">
            {examples.map(example => (
              <button className="od-home-example" key={example.label} disabled={busy}
                onClick={() => fillExample(t(example.idea))}>
                <img src={example.image} alt="" />
                <span>{t(example.label)}</span>
                <CanvasIcon name="arrowUpRight" />
              </button>
            ))}
          </div>
        </section>

        <section>
          <h2>{t("canvas.project.caption")}</h2>
          {loading && <div role="status">{t("canvas.project.loading")}</div>}
          {!loading && !error && !ordered.length && <p>{t("home.empty")}</p>}
          <div className="od-home-projects">
            {ordered.slice(0, limit).map(({ id, title }) => (
              <button key={id} className="od-home-project" data-project-id={id}
                disabled={busy} title={title} onClick={() => onOpen(id)}>
                <CanvasIcon name="timeline" size={22} />
                {id === lastId && <small><CanvasIcon name="clock" size={14} />{t("home.last")}</small>}
                <span>{title}</span>
              </button>
            ))}
          </div>
          {ordered.length > limit && (
            <button className="od-home-more" onClick={() => setLimit(limit + pageSize)}>
              {t("common.more")}<CanvasIcon name="chevronDown" size={14} />
            </button>
          )}
        </section>
      </main>
    </div>
  );
}
