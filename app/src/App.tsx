import { HashRouter, Navigate, NavLink, Outlet, Route, Routes, useLocation, useNavigationType } from "react-router-dom";
import { Icon } from "./components/Icon";
import { getConfig } from "./lib/config";
import { useOnline, useQueue } from "./lib/hooks";
import { Catalog } from "./pages/Catalog";
import { CollectionPage, CollectionsPage } from "./pages/Collections";
import { GenrePage } from "./pages/GenrePage";
import { LanguagesSettings } from "./pages/LanguagesSettings";
import { Downloads } from "./pages/Downloads";
import { DownloadSeries } from "./pages/DownloadSeries";
import { Friends } from "./pages/Friends";
import { Library } from "./pages/Library";
import { Reader } from "./pages/Reader";
import { SearchPage } from "./pages/Search";
import { SeriesPage } from "./pages/Series";
import { Settings } from "./pages/Settings";
import { AppearanceSettings } from "./pages/AppearanceSettings";
import { SyncSettings } from "./pages/SyncSettings";
import { startSync } from "./lib/sync";
import { useEffect, useLayoutEffect } from "react";
import { Setup } from "./pages/Setup";

/** Senza proxy si passa dalla configurazione, ricordando dove si voleva andare (es. un link condiviso) */
function RequireConfig({ children }: { children: React.ReactNode }) {
  const location = useLocation();
  if (getConfig()) return <>{children}</>;
  return <Navigate to="/setup" replace state={{ from: location.pathname + location.search }} />;
}

function Shell() {
  const online = useOnline();
  // Sincronizzazione con gli altri dispositivi dello stesso accesso (vedi lib/sync.ts)
  useEffect(() => startSync(), []);
  // Una pagina nuova si apre dall'alto; tornando indietro si resta dove si era
  const { pathname } = useLocation();
  const navType = useNavigationType();
  useLayoutEffect(() => {
    if (navType !== "POP") window.scrollTo(0, 0);
  }, [pathname, navType]);
  const active = useQueue().filter((j) => j.status !== "error").length;
  return (
    <div className="shell">
      {!online && <div className="offline-bar">Sei offline: puoi leggere i capitoli scaricati.</div>}
      <main className="shell-main">
        <Outlet />
      </main>
      <nav className="tabbar" aria-label="Sezioni">
        <NavLink to="/" end className="tab">
          <Icon name="library" />
          <span>Libreria</span>
        </NavLink>
        <NavLink to="/catalog" className="tab">
          <Icon name="catalog" />
          <span>Catalogo</span>
        </NavLink>
        <NavLink to="/search" className="tab">
          <Icon name="search" />
          <span>Cerca</span>
        </NavLink>
        <NavLink to="/downloads" className="tab">
          <span className="tab-icon">
            <Icon name="download" />
            {active > 0 && <span className="tab-badge">{active}</span>}
          </span>
          <span>Download</span>
        </NavLink>
      </nav>
    </div>
  );
}

export function App() {
  return (
    <HashRouter>
      <Routes>
        <Route path="/setup" element={<Setup />} />
        <Route
          element={
            <RequireConfig>
              <Shell />
            </RequireConfig>
          }
        >
          <Route index element={<Library />} />
          <Route path="search" element={<SearchPage />} />
          <Route path="catalog" element={<Catalog />} />
          <Route path="catalog/collections" element={<CollectionsPage />} />
          <Route path="catalog/genre/:slug" element={<GenrePage />} />
          <Route path="catalog/collections/:slug" element={<CollectionPage />} />
          <Route path="downloads" element={<Downloads />} />
          <Route path="downloads/:id" element={<DownloadSeries />} />
          <Route path="settings" element={<Settings />} />
          <Route path="settings/friends" element={<Friends />} />
          <Route path="settings/languages" element={<LanguagesSettings />} />
          <Route path="settings/sync" element={<SyncSettings />} />
          <Route path="settings/aspetto" element={<AppearanceSettings />} />
          <Route path="series/:id/:slug" element={<SeriesPage />} />
        </Route>
        <Route
          path="/read/:id/:slug/:chapterId"
          element={
            <RequireConfig>
              <Reader />
            </RequireConfig>
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </HashRouter>
  );
}
