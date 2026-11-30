// Menu che si apre tenendo premuta una copertina nella home: continua, apri la serie, segna come non letto, togli
import { useNavigate } from "react-router-dom";
import { imageSrc } from "../lib/mangadex";
import { Icon } from "./Icon";
import { Sheet } from "./Sheet";

export interface CoverMenuTarget {
  id: string;
  slug: string;
  title: string;
  cover: string;
  /** Il punto di lettura, se c'è: il capitolo che "Segna come non letto" dimentica */
  chapterId?: string;
  chapterTitle?: string;
  page?: number;
  pageCount?: number;
}

export function CoverMenu({
  target: t,
  onClose,
  onUnread,
  onRemove,
}: {
  target: CoverMenuTarget;
  onClose: () => void;
  onUnread: (t: CoverMenuTarget) => void;
  onRemove: (t: CoverMenuTarget) => void;
}) {
  const navigate = useNavigate();
  const go = (to: string) => {
    onClose();
    navigate(to);
  };
  const where = t.chapterTitle
    ? `${t.chapterTitle}${t.page !== undefined && t.pageCount ? ` · pag. ${t.page + 1} di ${t.pageCount}` : ""}`
    : "Non ancora iniziata";

  return (
    <Sheet label={t.title} onClose={onClose}>
      <div className="cover-menu-head">
        {t.cover ? <img src={imageSrc(t.cover)} alt="" /> : <span />}
        <span>
          <b>{t.title}</b>
          <span>{where}</span>
        </span>
      </div>
      <div className="cover-menu-list">
        {t.chapterId && (
          <button className="cover-menu-item" onClick={() => go(`/read/${t.id}/${t.slug}/${t.chapterId}`)}>
            <Icon name="play" size={20} />
            <span>Continua a leggere</span>
          </button>
        )}
        <button className="cover-menu-item" onClick={() => go(`/series/${t.id}/${t.slug}`)}>
          <Icon name="list" size={20} />
          <span>Apri la serie</span>
        </button>
        {t.chapterId && (
          <button
            className="cover-menu-item"
            onClick={() => {
              onClose();
              onUnread(t);
            }}
          >
            <Icon name="history" size={20} />
            <span>
              Segna come non letto
              <small>Il {t.chapterTitle?.toLowerCase() ?? "capitolo"} esce da Riprendi e dalla Cronologia</small>
            </span>
          </button>
        )}
        <button
          className="cover-menu-item is-danger"
          onClick={() => {
            onClose();
            onRemove(t);
          }}
        >
          <Icon name="trash" size={20} />
          <span>Togli dalla libreria</span>
        </button>
      </div>
    </Sheet>
  );
}
