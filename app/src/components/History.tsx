// Cronologia: gli ultimi capitoli aperti, dal più recente, con la pagina raggiunta; le voci si possono togliere
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { allPositions, allSeriesRecords, setHiddenInHistory } from "../lib/db";
import { useDb } from "../lib/hooks";
import { allChapters } from "../lib/mangaworld";
import { ConfirmDialog } from "./ConfirmDialog";
import { Icon } from "./Icon";
import { whenRead } from "./Resume";
import { imageSrc } from "../lib/mangadex";

const LIMIT = 60;

export function History() {
  const items = useDb(async () => {
    const [positions, records] = await Promise.all([allPositions(), allSeriesRecords()]);
    const byId = new Map(records.map((r) => [r.id, r]));
    return positions
      .filter((p) => !p.hidden)
      .slice(0, LIMIT)
      .flatMap((p) => {
        const rec = byId.get(p.seriesId);
        const chapter = rec && allChapters(rec.series).find((c) => c.id === p.chapterId);
        if (!rec || !chapter) return [];
        return [{ ...p, series: rec.series, chapterTitle: chapter.title }];
      });
  }, []);
  const [undo, setUndo] = useState<{ message: string; ids: string[] } | null>(null);
  const [confirmAll, setConfirmAll] = useState(false);

  // Il messaggio con "Annulla" sparisce da solo
  useEffect(() => {
    if (!undo) return;
    const t = setTimeout(() => setUndo(null), 5000);
    return () => clearTimeout(t);
  }, [undo]);

  const remove = (ids: string[], message: string) => {
    void setHiddenInHistory(ids, true);
    setUndo({ message, ids });
  };

  if (!items) return null;

  return (
    <>
      {items.length === 0 ? (
        <div className="empty">
          <p>Qui trovi gli ultimi capitoli che hai aperto, con la pagina a cui eri arrivato.</p>
        </div>
      ) : (
        <>
          <ul className="history">
            {items.map((h) => {
              const finished = h.pageCount > 0 && h.page >= h.pageCount - 1;
              return (
                <li key={h.chapterId} className="history-item">
                  <Link className="history-row" to={`/read/${h.seriesId}/${h.series.slug}/${h.chapterId}`}>
                    {h.series.cover ? (
                      <img className="history-cover" src={imageSrc(h.series.cover)} alt="" loading="lazy" />
                    ) : (
                      <span className="history-cover" />
                    )}
                    <span className="history-body">
                      <span className="history-title">{h.series.title}</span>
                      <span className="history-meta">
                        {h.chapterTitle} · {finished ? "finito" : `pag. ${h.page + 1} di ${h.pageCount}`}
                      </span>
                    </span>
                    <span className="history-when">{whenRead(h.updatedAt)}</span>
                  </Link>
                  <button
                    className="history-remove"
                    aria-label={`Togli ${h.series.title}, ${h.chapterTitle} dalla cronologia`}
                    onClick={() => remove([h.chapterId], "Tolto dalla cronologia")}
                  >
                    <Icon name="close" size={18} />
                  </button>
                </li>
              );
            })}
          </ul>
          <button className="btn history-clear" onClick={() => setConfirmAll(true)}>
            <Icon name="trash" size={18} />
            Cancella la cronologia
          </button>
        </>
      )}

      {confirmAll && (
        <ConfirmDialog
          title="Cancellare la cronologia?"
          confirmLabel="Cancella"
          onCancel={() => setConfirmAll(false)}
          onConfirm={() => {
            setConfirmAll(false);
            remove(
              items.map((h) => h.chapterId),
              "Cronologia cancellata",
            );
          }}
        >
          <p>Spariscono tutte le voci. Le pagine a cui eri arrivato restano ricordate, così come i progressi delle serie.</p>
        </ConfirmDialog>
      )}

      {undo && (
        <div className="toast toast-action" role="status">
          <span>{undo.message}</span>
          <button
            onClick={() => {
              void setHiddenInHistory(undo.ids, false);
              setUndo(null);
            }}
          >
            Annulla
          </button>
        </div>
      )}
    </>
  );
}
