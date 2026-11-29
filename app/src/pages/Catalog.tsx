// Catalogo: nuove uscite (feed di MangaWorld), classifiche, generi e tutte le serie dalla A alla Z
import { useState } from "react";
import { Link } from "react-router-dom";
import { AzList, thousands } from "../components/AzList";
import { Icon } from "../components/Icon";
import { OptionsSheet } from "../components/OptionsSheet";
import { SwipePager } from "../components/SwipePager";
import { Rankings } from "../components/Rankings";
import { Releases } from "../components/Releases";
import { oneOf, readSession, writeSession } from "../lib/session";
import { GENRES, STATUSES, TYPES } from "../lib/mangaworld";

type Tab = "releases" | "trending" | "genres" | "az";
const TABS: { id: Tab; label: string }[] = [
  { id: "releases", label: "Nuove uscite" },
  { id: "trending", label: "Classifiche" },
  { id: "genres", label: "Generi" },
  { id: "az", label: "A–Z" },
];

// Scheda e filtri A–Z restano anche aggiornando la pagina
const TAB_IDS = TABS.map((t) => t.id);
const isAz = (v: unknown): v is { type: string; status: string } =>
  !!v && typeof (v as { type?: unknown }).type === "string" && typeof (v as { status?: unknown }).status === "string";

export function Catalog() {
  const [tab, setTabState] = useState<Tab>(() => readSession("catalogTab", "releases", oneOf(TAB_IDS)));
  const setTab = (t: Tab) => {
    writeSession("catalogTab", t);
    setTabState(t);
  };
  const index = TABS.findIndex((t) => t.id === tab);
  // Filtri della scheda A–Z: restano finché l'app è aperta
  const [az, setAzState] = useState(() => readSession("catalogAz", { type: "", status: "" }, isAz));
  const setAz = (next: { type: string; status: string }) => {
    writeSession("catalogAz", next);
    setAzState(next);
  };
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [azTotal, setAzTotal] = useState<number>();
  const azSummary = [TYPES.find((t) => t.id === az.type && t.id), STATUSES.find((t) => t.id === az.status && t.id)]
    .filter((x) => !!x)
    .map((x) => x!.label);

  return (
    <div className="page">
      <header className="topbar">
        <h1 className="topbar-title catalog-title">Catalogo</h1>
        {tab === "az" && azTotal !== undefined && <span className="catalog-count">{thousands(azTotal)} serie</span>}
        {tab === "az" && (
          <button
            className={`icon-btn catalog-filter${az.type || az.status ? " is-on" : ""}`}
            onClick={() => setFiltersOpen(true)}
            aria-label="Filtri"
          >
            <Icon name="filter" size={20} />
          </button>
        )}
      </header>

      <div className="library-row catalog-row">
        <div className="library-tabs" role="tablist" aria-label="Catalogo">
          {TABS.map((t) => (
            <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}>
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <SwipePager
        index={index}
        count={TABS.length}
        onChange={(i) => setTab(TABS[i].id)}
        renderPage={(i) => (
          <div className="library-pane">
            {TABS[i].id === "releases" ? (
              <Releases />
            ) : TABS[i].id === "trending" ? (
              <Rankings />
            ) : TABS[i].id === "genres" ? (
              <Genres />
            ) : (
              <>
                {azSummary.length > 0 && <p className="az-summary">{azSummary.join(" · ")}</p>}
                <AzList type={az.type} status={az.status} onTotal={setAzTotal} />
              </>
            )}
          </div>
        )}
      />

      {filtersOpen && (
        <OptionsSheet
          title="Filtri"
          onClose={() => setFiltersOpen(false)}
          groups={[
            { title: "Tipo", value: az.type, choices: TYPES, onPick: (id) => setAz({ ...az, type: id }) },
            { title: "Stato", value: az.status, choices: STATUSES, onPick: (id) => setAz({ ...az, status: id }) },
          ]}
        />
      )}
    </div>
  );
}

// ---------- Generi ----------

function Genres() {
  return (
    <div className="genre-grid">
      {GENRES.map((g) => (
        <Link key={g.slug} className="genre-tile" to={`/search?genre=${g.slug}&sort=most_read`}>
          {g.label}
        </Link>
      ))}
    </div>
  );
}
