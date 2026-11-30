// Player dei tuoi video: un indirizzo diretto (mp4, webm o playlist HLS .m3u8) o un file del telefono.
// Solo streaming: niente viene salvato, tranne il punto raggiunto per riprendere da lì.
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Icon } from "../components/Icon";
import { allVideos, getVideo, removeVideo, saveVideo, type VideoRecord } from "../lib/animeDb";
import { notifyDbChange } from "../lib/db";
import { useDb } from "../lib/hooks";

interface Source {
  key: string;
  title: string;
  src: string;
  url?: string;
}

const isHls = (url: string) => /\.m3u8(?:[?#]|$)/i.test(url);
/** Il nome del file nell'indirizzo, per il titolo */
function titleFromUrl(url: string): string {
  try {
    const name = decodeURIComponent(new URL(url).pathname.split("/").filter(Boolean).pop() ?? "");
    return name.replace(/\.[a-z0-9]{2,5}$/i, "") || new URL(url).hostname;
  } catch {
    return url;
  }
}

export function formatTime(s: number): string {
  const t = Math.max(0, Math.floor(s));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const sec = String(t % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}

/** Ogni quanto si salva il punto raggiunto durante la visione */
const SAVE_EVERY_MS = 5000;
/** Vicino alla fine il video conta come finito: la prossima volta riparte dall'inizio */
const END_MARGIN_S = 15;

function Player({ source, onClose }: { source: Source; onClose: () => void }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState<string>();

  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    let hls: { destroy(): void } | undefined;
    let alive = true;
    setError(undefined);

    // HLS: Safari lo legge da solo; altrove serve hls.js, caricato solo adesso
    if (source.url && isHls(source.url) && !video.canPlayType("application/vnd.apple.mpegurl")) {
      void import("hls.js/light").then(({ default: Hls }) => {
        if (!alive) return;
        if (!Hls.isSupported()) return setError("Questo browser non sa riprodurre le playlist HLS.");
        const h = new Hls();
        hls = h;
        h.on(Hls.Events.ERROR, (_e, data) => {
          if (data.fatal) setError("La playlist non si apre: controlla l'indirizzo, o il server non ne permette la riproduzione.");
        });
        h.loadSource(source.src);
        h.attachMedia(video);
      });
    } else {
      video.src = source.src;
    }

    let lastSave = 0;
    const save = () => {
      if (!video.duration || !Number.isFinite(video.duration)) return;
      const ended = video.currentTime > video.duration - END_MARGIN_S;
      lastSave = Date.now();
      void saveVideo({
        key: source.key,
        title: source.title,
        url: source.url,
        position: ended ? 0 : video.currentTime,
        duration: video.duration,
        updatedAt: Date.now(),
      });
    };
    const onMeta = async () => {
      const saved = await getVideo(source.key);
      if (saved && saved.position > 0 && saved.position < video.duration - END_MARGIN_S) video.currentTime = saved.position;
      save();
      notifyDbChange();
    };
    const onTime = () => Date.now() - lastSave > SAVE_EVERY_MS && save();
    const onError = () =>
      setError(
        "Il video non si apre. L'indirizzo deve portare direttamente a un file video (mp4, webm) o a una playlist HLS, e il server deve permetterne la riproduzione.",
      );
    video.addEventListener("loadedmetadata", onMeta);
    video.addEventListener("timeupdate", onTime);
    video.addEventListener("pause", save);
    video.addEventListener("error", onError);

    // Comandi dalla schermata di blocco e dalle cuffie
    if ("mediaSession" in navigator) navigator.mediaSession.metadata = new MediaMetadata({ title: source.title });

    return () => {
      alive = false;
      save();
      notifyDbChange();
      video.removeEventListener("loadedmetadata", onMeta);
      video.removeEventListener("timeupdate", onTime);
      video.removeEventListener("pause", save);
      video.removeEventListener("error", onError);
      hls?.destroy();
      video.removeAttribute("src");
      video.load();
      if (source.src.startsWith("blob:")) URL.revokeObjectURL(source.src);
    };
  }, [source]);

  const skip = (s: number) => {
    const v = ref.current;
    if (v) v.currentTime = Math.max(0, Math.min(v.duration || Infinity, v.currentTime + s));
  };

  return (
    <section className="vp">
      <div className="vp-head">
        <h2 className="vp-title">{source.title}</h2>
        <button className="icon-btn" onClick={onClose} aria-label="Chiudi il video">
          <Icon name="close" size={20} />
        </button>
      </div>
      <video ref={ref} className="vp-video" controls playsInline autoPlay preload="metadata" />
      {error && <p className="notice notice-error">{error}</p>}
      <div className="vp-tools">
        <button className="btn btn-small" onClick={() => skip(-10)}>
          −10 s
        </button>
        <button className="btn btn-small" onClick={() => skip(10)}>
          +10 s
        </button>
        <button className="btn btn-small" onClick={() => skip(85)}>
          Salta sigla +85 s
        </button>
      </div>
    </section>
  );
}

export function VideoPlayer() {
  const navigate = useNavigate();
  const [input, setInput] = useState("");
  const [source, setSource] = useState<Source | null>(null);
  const [formError, setFormError] = useState<string>();
  const fileRef = useRef<HTMLInputElement>(null);
  const recent = useDb(allVideos, []);

  const openUrl = (raw: string) => {
    const url = raw.trim();
    try {
      const u = new URL(url);
      if (u.protocol !== "https:" && u.protocol !== "http:") throw new Error();
    } catch {
      setFormError("Scrivi un indirizzo completo, che inizi con https://");
      return;
    }
    setFormError(undefined);
    setSource({ key: url, url, src: url, title: titleFromUrl(url) });
  };

  const openFile = (file: File) => {
    setSource({
      key: `file:${file.name}:${file.size}`,
      title: file.name.replace(/\.[a-z0-9]{2,5}$/i, ""),
      src: URL.createObjectURL(file),
    });
  };

  const openRecent = (v: VideoRecord) => {
    if (v.url) setSource({ key: v.key, url: v.url, src: v.url, title: v.title });
    else fileRef.current?.click();
  };

  return (
    <div className="page">
      <header className="topbar">
        <button className="icon-btn" onClick={() => (history.length > 1 ? navigate(-1) : navigate("/anime"))} aria-label="Indietro">
          <Icon name="back" size={20} />
        </button>
        <h1 className="topbar-title">Player</h1>
      </header>

      {source ? (
        <Player source={source} onClose={() => setSource(null)} />
      ) : (
        <>
          <p className="hint vp-intro">
            Guarda in streaming i tuoi video: un indirizzo diretto a un file (mp4, webm) o a una playlist HLS (.m3u8), oppure
            un file dal telefono. L'app ricorda il punto raggiunto, non salva il video.
          </p>
          <form
            className="search"
            onSubmit={(e) => {
              e.preventDefault();
              openUrl(input);
            }}
          >
            <div className="search-field">
              <Icon name="link" size={18} />
              <input
                type="url"
                inputMode="url"
                enterKeyHint="go"
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                placeholder="https://…/video.mp4"
                aria-label="Indirizzo del video"
                value={input}
                onChange={(e) => setInput(e.target.value)}
              />
              <button type="submit" className="btn btn-small btn-primary" disabled={!input.trim()}>
                Apri
              </button>
            </div>
          </form>
          {formError && <p className="form-error">{formError}</p>}
          <button className="btn" onClick={() => fileRef.current?.click()}>
            <Icon name="upload" size={18} />
            Scegli un file dal telefono
          </button>
        </>
      )}
      <input
        ref={fileRef}
        type="file"
        accept="video/*"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) openFile(f);
          e.target.value = "";
        }}
      />

      {recent && recent.length > 0 && (
        <section className="anime-section">
          <h2 className="section-title">Visti di recente</h2>
          <ul className="vp-recent">
            {recent.map((v) => (
              <li key={v.key} className="vp-recent-row">
                <button className="vp-recent-main" onClick={() => openRecent(v)}>
                  <span className="vp-recent-title">{v.title}</span>
                  <span className="vp-recent-meta">
                    {v.url ? "Indirizzo" : "File del telefono: sceglilo di nuovo"} ·{" "}
                    {v.position > 0 ? `${formatTime(v.position)} / ${formatTime(v.duration)}` : formatTime(v.duration)}
                  </span>
                  <span className="bar" aria-hidden="true">
                    <i style={{ width: `${v.duration ? Math.max(2, (v.position / v.duration) * 100) : 0}%` }} />
                  </span>
                </button>
                <button className="icon-btn" onClick={() => void removeVideo(v.key)} aria-label={`Togli ${v.title}`}>
                  <Icon name="trash" size={18} />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
