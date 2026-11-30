// Capitoli scaricati di una serie, per volume, con lo stato di lettura e le azioni per liberare spazio
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { Icon } from "../components/Icon";
import { downloadsForSeries, getProgress, getSeriesRecord, positionsForSeries, type DownloadRecord } from "../lib/db";
import { deleteDownload, formatBytes } from "../lib/downloads";
import { useDb } from "../lib/hooks";
import { allChapters } from "../lib/mangaworld";
import { imageSrc } from "../lib/mangadex";

type ChapterState = "read" | "started" | "unread";

interface Row extends DownloadRecord {
  state: ChapterState;
  page?: number;
}

export function DownloadSeries() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const [confirm, setConfirm] = useState<"read" | "all" | null>(null);

  const data = useDb(async () => {
    const [downloads, record, progress, positions] = await Promise.all([
      downloadsForSeries(id),
      getSeriesRecord(id),
      getProgress(id),
      positionsForSeries(id),
    ]);
    const read = new Set(progress?.read ?? []);
    const pos = new Map(positions.map((p) => [p.chapterId, p]));
    // Ordine dei capitoli della serie, se la conosciamo; altrimenti per titolo
    const order = new Map(record ? allChapters(record.series).map((c, i) => [c.id, i]) : []);
    const rows: Row[] = downloads
      .map((d) => {
        const p = pos.get(d.chapterId);
        const state: ChapterState = read.has(d.chapterId) ? "read" : p && p.page > 0 ? "started" : "unread";
        return { ...d, state, page: state === "started" ? p!.page + 1 : undefined };
      })
      .sort((a, b) =>
        order.size
          ? (order.get(a.chapterId) ?? 1e9) - (order.get(b.chapterId) ?? 1e9)
          : a.chapterTitle.localeCompare(b.chapterTitle, "it", { numeric: true }),
      );
    return { rows, record };
  }, [id]);

  if (!data) return null;
  const { rows, record } = data;
  const first = rows[0];
  const title = record?.series.title ?? first?.seriesTitle ?? "";
  const slug = record?.series.slug ?? first?.slug ?? "";
  const bytes = rows.reduce((n, r) => n + r.bytes, 0);
  const readRows = rows.filter((r) => r.state === "read");
  const readBytes = readRows.reduce((n, r) => n + r.bytes, 0);

  // Volumi nell'ordine in cui compaiono i capitoli
  const volumes: { name: string; rows: Row[] }[] = [];
  for (const r of rows) {
    const last = volumes[volumes.length - 1];
    if (last && last.name === r.volumeName) last.rows.push(r);
    else volumes.push({ name: r.volumeName, rows: [r] });
  }

  const removeAll = async (list: Row[]) => {
    for (const r of list) await deleteDownload(r.chapterId);
    if (list.length === rows.length) navigate("/downloads", { replace: true });
  };

  return (
    <div className="page">
      <header className="topbar">
        <Link className="icon-btn" to="/downloads" aria-label="Indietro">
          <Icon name="back" size={22} />
        </Link>
        <h1 className="topbar-title">{title}</h1>
      </header>

      {rows.length === 0 ? (
        <div className="empty">
          <p>Nessun capitolo scaricato per questa serie.</p>
        </div>
      ) : (
        <>
          <div className="dl-head">
            {record?.series.cover ? <img className="dl-head-cover" src={imageSrc(record.series.cover)} alt="" /> : <span className="dl-head-cover" />}
            <div className="dl-head-body">
              <strong>{formatBytes(bytes)}</strong>
              <span>
                {rows.length === 1 ? "1 capitolo scaricato" : `${rows.length} capitoli scaricati`}
                {readRows.length ? ` · ${readRows.length === 1 ? "1 già letto" : `${readRows.length} già letti`}` : ""}
              </span>
              <Link to={`/series/${id}/${slug}`}>Apri la serie</Link>
            </div>
          </div>

          <div className="dl-actions">
            <button className="btn" disabled={readRows.length === 0} onClick={() => setConfirm("read")}>
              {readRows.length ? `Elimina i letti · ${formatBytes(readBytes)}` : "Nessuno già letto"}
            </button>
            <button className="btn" onClick={() => setConfirm("all")}>
              Elimina tutto
            </button>
          </div>

          {volumes.map((v) => (
            <section key={v.name} className="dl-volume">
              <h2 className="dl-volume-title">{v.name}</h2>
              <ul className="dl-chapters">
                {v.rows.map((r) => (
                  <li key={r.chapterId} className={`dl-chapter is-${r.state}`}>
                    <span
                      className={`dl-dot is-${r.state}`}
                      role="img"
                      aria-label={r.state === "read" ? "Letto" : r.state === "started" ? "Iniziato" : "Da leggere"}
                    />
                    <Link className="dl-chapter-body" to={`/read/${id}/${r.slug}/${r.chapterId}`}>
                      <span className="dl-chapter-title">{r.chapterTitle}</span>
                      <span className="dl-chapter-meta">
                        {r.pages.length} pagine · {formatBytes(r.bytes)}
                        {r.page ? ` · a pagina ${r.page}` : ""}
                      </span>
                    </Link>
                    <button className="dl-remove" onClick={() => void deleteDownload(r.chapterId)} aria-label={`Elimina ${r.chapterTitle}`}>
                      <Icon name="trash" size={18} />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </>
      )}

      {confirm && (
        <ConfirmDialog
          title={confirm === "read" ? "Eliminare i capitoli già letti?" : "Eliminare tutti i download?"}
          confirmLabel="Elimina"
          onCancel={() => setConfirm(null)}
          onConfirm={() => {
            const list = confirm === "read" ? readRows : rows;
            setConfirm(null);
            void removeAll(list);
          }}
        >
          <p>
            {confirm === "read"
              ? `${readRows.length === 1 ? "1 capitolo" : `${readRows.length} capitoli`} di ${title}, ${formatBytes(readBytes)}. Potrai sempre riscaricarli o leggerli online.`
              : `${rows.length === 1 ? "1 capitolo" : `${rows.length} capitoli`} di ${title}, ${formatBytes(bytes)}. Potrai sempre riscaricarli o leggerli online.`}
          </p>
        </ConfirmDialog>
      )}
    </div>
  );
}
