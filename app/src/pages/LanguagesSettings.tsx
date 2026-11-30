// Impostazioni › Fonti e lingue: quali siti usare e in che ordine preferire le lingue dei capitoli
import { useRef, useState, type PointerEvent } from "react";
import { Link } from "react-router-dom";
import { Icon } from "../components/Icon";
import { OptionsSheet } from "../components/OptionsSheet";
import { searchMd } from "../lib/mangadex";
import {
  getLangOrder,
  getMdEnabled,
  getMdStrictLangs,
  languageName,
  LANGUAGES,
  saveLangOrder,
  saveMdEnabled,
  saveMdStrictLangs,
} from "../lib/config";

const HINTS: Record<number, string> = { 0: "Prima scelta" };

export function LanguagesSettings() {
  const [order, setOrderState] = useState(getLangOrder);
  const [md, setMd] = useState(getMdEnabled);
  const [strict, setStrict] = useState(getMdStrictLangs);
  const [adding, setAdding] = useState(false);
  const [probe, setProbe] = useState<{ state: "wait" | "ok" | "error"; text: string }>();
  const testMd = () => {
    setProbe({ state: "wait", text: "Provo…" });
    searchMd("Berserk", [], undefined, 3).then(
      (r) => setProbe(r.length ? { state: "ok", text: `MangaDex risponde (${r.length} risultati per "Berserk").` } : { state: "error", text: "MangaDex risponde, ma senza risultati." }),
      (e: Error) => setProbe({ state: "error", text: e.message }),
    );
  };
  const setOrder = (next: string[]) => {
    setOrderState(next);
    saveLangOrder(next);
  };

  // Trascinare la maniglia sposta la lingua su o giù di una riga alla volta
  const drag = useRef<{ index: number; y: number; row: number } | null>(null);
  const [dragging, setDragging] = useState<number | null>(null);
  const onHandleDown = (i: number) => (e: PointerEvent<HTMLSpanElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const row = (e.currentTarget.closest("li") as HTMLElement | null)?.offsetHeight ?? 56;
    drag.current = { index: i, y: e.clientY, row };
    setDragging(i);
  };
  const onHandleMove = (e: PointerEvent<HTMLSpanElement>) => {
    const d = drag.current;
    if (!d) return;
    const steps = Math.trunc((e.clientY - d.y) / d.row);
    if (steps === 0) return;
    const to = Math.max(0, Math.min(order.length - 1, d.index + steps));
    if (to === d.index) return;
    const next = [...order];
    const [moved] = next.splice(d.index, 1);
    next.splice(to, 0, moved);
    drag.current = { ...d, index: to, y: d.y + (to - d.index) * d.row };
    setDragging(to);
    setOrder(next);
  };
  const onHandleUp = () => {
    drag.current = null;
    setDragging(null);
  };

  const hint = (i: number) => HINTS[i] ?? `Se manca ${languageName(order[i - 1]).toLowerCase()}`;
  const addable = LANGUAGES.filter((l) => !order.includes(l.code));

  return (
    <div className="page lang-page">
      <header className="topbar">
        <Link className="icon-btn" to="/settings" aria-label="Indietro">
          <Icon name="back" />
        </Link>
        <h1 className="topbar-title">Fonti e lingue</h1>
      </header>

      <h2 className="lang-section">Fonti</h2>
      <div className="lang-box">
        <div className="lang-row">
          <span className="src-tag is-mw">MW</span>
          <span className="lang-row-text">
            <b>MangaWorld</b>
            <span>Italiano · Catalogo, classifiche, raccolte</span>
          </span>
          <span className="switch is-on is-locked" role="img" aria-label="Sempre attiva" />
        </div>
        <label className="lang-row">
          <span className="src-tag is-md">MD</span>
          <span className="lang-row-text">
            <b>MangaDex</b>
            <span>Tante lingue · nella ricerca e nel catalogo</span>
          </span>
          <input
            type="checkbox"
            className="visually-hidden"
            checked={md}
            onChange={(e) => {
              setMd(e.target.checked);
              saveMdEnabled(e.target.checked);
            }}
          />
          <span className={`switch${md ? " is-on" : ""}`} aria-hidden="true" />
        </label>
        {md && (
          <div className="lang-row lang-probe">
            <span className={`lang-row-text${probe?.state === "error" ? " is-error" : ""}`}>
              <b>Collegamento a MangaDex</b>
              <span>{probe?.text ?? "Controlla che il proxy raggiunga MangaDex"}</span>
            </span>
            <button className="btn" onClick={testMd} disabled={probe?.state === "wait"}>
              Prova
            </button>
          </div>
        )}
      </div>

      <h2 className="lang-section">Lingue dei capitoli di MangaDex</h2>
      <p className="lang-note">Per ogni capitolo si usa la prima lingua disponibile, in quest'ordine. Trascina per cambiarlo.</p>
      <ol className="lang-box lang-order">
        {order.map((code, i) => (
          <li key={code} className={dragging === i ? "is-dragging" : undefined}>
            <span className="lang-num">{i + 1}</span>
            <span className="lang-row-text">
              <b>{languageName(code)}</b>
              <span>{hint(i)}</span>
            </span>
            {order.length > 1 && code !== "it" && (
              <button className="lang-remove" aria-label={`Togli ${languageName(code)}`} onClick={() => setOrder(order.filter((c) => c !== code))}>
                <Icon name="close" size={16} />
              </button>
            )}
            <span
              className="lang-handle"
              role="img"
              aria-label={`Trascina per spostare ${languageName(code)}`}
              onPointerDown={onHandleDown(i)}
              onPointerMove={onHandleMove}
              onPointerUp={onHandleUp}
              onPointerCancel={onHandleUp}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
                <path d="M5 9h14M5 15h14" />
              </svg>
            </span>
          </li>
        ))}
        {addable.length > 0 && (
          <li>
            <button className="lang-add" onClick={() => setAdding(true)}>
              <Icon name="plus" size={18} />
              Aggiungi una lingua
            </button>
          </li>
        )}
      </ol>

      <h2 className="lang-section">Ricerca</h2>
      <label className="lang-box lang-row">
        <span className="lang-row-text">
          <b>Solo serie con capitoli nelle mie lingue</b>
          <span>Nasconde da MangaDex le serie senza capitoli leggibili</span>
        </span>
        <input
          type="checkbox"
          className="visually-hidden"
          checked={strict}
          onChange={(e) => {
            setStrict(e.target.checked);
            saveMdStrictLangs(e.target.checked);
          }}
        />
        <span className={`switch${strict ? " is-on" : ""}`} aria-hidden="true" />
      </label>

      {adding && (
        <OptionsSheet
          title="Aggiungi una lingua"
          onClose={() => setAdding(false)}
          groups={[
            {
              title: "Lingue",
              value: "",
              choices: addable.map((l) => ({ id: l.code, label: l.name })),
              onPick: (code) => {
                setOrder([...order, code]);
                setAdding(false);
              },
            },
          ]}
        />
      )}
    </div>
  );
}
