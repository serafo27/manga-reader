// Impostazioni › Aspetto: tema (scuro, chiaro, e-reader) e le regolazioni della carta e-ink
import { Link } from "react-router-dom";
import { Icon } from "../components/Icon";
import { saveAppearance, useAppearance, type Appearance, type InkContrast, type Theme } from "../lib/theme";

const THEMES: { id: Theme; label: string }[] = [
  { id: "dark", label: "Scuro" },
  { id: "light", label: "Chiaro" },
  { id: "eink", label: "E-reader" },
];

const INK: { key: keyof Pick<Appearance, "gray" | "flash" | "grain" | "noAnim">; label: string; sub: string }[] = [
  { key: "gray", label: "Copertine e pagine in bianco e nero", sub: "Toni di grigio con un leggero retino, come su un e-reader" },
  { key: "flash", label: "Lampo al cambio pagina", sub: "Un breve nero-bianco tra una pagina e l’altra, come il refresh dell’inchiostro" },
  { key: "grain", label: "Grana della carta", sub: "Una trama leggerissima sullo sfondo" },
  { key: "noAnim", label: "Niente animazioni", sub: "Pannelli e menu compaiono di colpo, senza scorrere" },
];

const CONTRASTS: { id: InkContrast; label: string }[] = [
  { id: "soft", label: "Morbido" },
  { id: "normal", label: "Normale" },
  { id: "sharp", label: "Netto" },
];

export function AppearanceSettings() {
  const a = useAppearance();
  const ink = a.theme === "eink";

  return (
    <div className="page appearance">
      <header className="appearance-top">
        <Link className="icon-btn" to="/settings" aria-label="Indietro">
          <Icon name="back" size={22} />
        </Link>
        <h1>Aspetto</h1>
      </header>

      <section className="appearance-section">
        <p className="appearance-kicker">Tema</p>
        <div className="appearance-themes" role="radiogroup" aria-label="Tema">
          {THEMES.map((t) => (
            <button key={t.id} role="radio" aria-checked={a.theme === t.id} onClick={() => saveAppearance({ theme: t.id })}>
              <span className={`appearance-swatch is-${t.id}`} aria-hidden="true" />
              {t.label}
            </button>
          ))}
        </div>
      </section>

      {ink && (
        <>
          <section className="appearance-section is-ink">
            <p className="appearance-kicker">Carta e-ink</p>
            <div className="appearance-rows">
              {INK.map((r) => (
                <button key={r.key} role="switch" aria-checked={a[r.key]} onClick={() => saveAppearance({ [r.key]: !a[r.key] })}>
                  <span className="appearance-row-text">
                    <span className="appearance-row-label">{r.label}</span>
                    <span className="appearance-row-sub">{r.sub}</span>
                  </span>
                  <span className={`appearance-switch${a[r.key] ? " is-on" : ""}`} aria-hidden="true">
                    <span />
                  </span>
                </button>
              ))}
            </div>
          </section>

          <section className="appearance-section">
            <p className="appearance-kicker">Contrasto delle pagine</p>
            <div className="appearance-contrast" role="radiogroup" aria-label="Contrasto delle pagine">
              {CONTRASTS.map((c) => (
                <button key={c.id} role="radio" aria-checked={a.contrast === c.id} onClick={() => saveAppearance({ contrast: c.id })}>
                  {c.label}
                </button>
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
