// Saghe delle serie: un elenco pronto per alcune serie molto lette, più quelle create o corrette a mano
// (salvate sul telefono, per serie). Una saga va dal suo capitolo d'inizio fino a quello prima della successiva.
import { allChapters, type Chapter, type Series } from "./mangaworld";
import { normTitle } from "./sources";

export interface Arc {
  name: string;
  /** Numero del primo capitolo */
  start: number;
}

/** Elenco pronto, per titolo normalizzato */
const BUILTIN: Record<string, Arc[]> = {
  hunterxhunter: [
    { name: "Esame per Hunter", start: 1 },
    { name: "Famiglia Zoldyck", start: 37 },
    { name: "Torre Celeste", start: 45 },
    { name: "York Shin", start: 64 },
    { name: "Greed Island", start: 120 },
    { name: "Formiche Chimera", start: 186 },
    { name: "Elezione del presidente", start: 319 },
    { name: "Continente Oscuro", start: 340 },
  ],
  onepiece: [
    { name: "Romance Dawn", start: 1 },
    { name: "Orange Town", start: 8 },
    { name: "Villaggio Syrup", start: 22 },
    { name: "Baratie", start: 42 },
    { name: "Arlong Park", start: 69 },
    { name: "Rogue Town", start: 96 },
    { name: "Reverse Mountain", start: 101 },
    { name: "Whisky Peak", start: 106 },
    { name: "Little Garden", start: 115 },
    { name: "Isola di Drum", start: 130 },
    { name: "Alabasta", start: 155 },
    { name: "Jaya", start: 218 },
    { name: "Skypiea", start: 237 },
    { name: "Long Ring Long Land", start: 303 },
    { name: "Water Seven", start: 322 },
    { name: "Enies Lobby", start: 375 },
    { name: "Dopo Enies Lobby", start: 431 },
    { name: "Thriller Bark", start: 442 },
    { name: "Arcipelago Sabaody", start: 490 },
    { name: "Amazon Lily", start: 514 },
    { name: "Impel Down", start: 525 },
    { name: "Marineford", start: 550 },
    { name: "Dopo la guerra", start: 581 },
    { name: "Ritorno a Sabaody", start: 598 },
    { name: "Isola degli uomini-pesce", start: 603 },
    { name: "Punk Hazard", start: 654 },
    { name: "Dressrosa", start: 700 },
    { name: "Zou", start: 802 },
    { name: "Whole Cake Island", start: 825 },
    { name: "Reverie", start: 903 },
    { name: "Wano", start: 909 },
    { name: "Egghead", start: 1058 },
    { name: "Elbaf", start: 1126 },
  ],
};

export function builtinArcs(series: Pick<Series, "title" | "altTitles">): Arc[] | undefined {
  const titles = [series.title, ...series.altTitles.split(/,\s*/)];
  for (const t of titles) {
    const hit = BUILTIN[normTitle(t)];
    if (hit) return hit;
  }
  return undefined;
}

const KEY = "tankobon.arcs";
function readAll(): Record<string, Arc[]> {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "{}") as Record<string, Arc[]>;
  } catch {
    return {};
  }
}

export function getUserArcs(seriesId: string): Arc[] | undefined {
  return readAll()[seriesId];
}

/** null torna all'elenco pronto (o a nessuna saga) */
export function saveUserArcs(seriesId: string, arcs: Arc[] | null): void {
  const all = readAll();
  if (arcs) all[seriesId] = [...arcs].sort((a, b) => a.start - b.start);
  else delete all[seriesId];
  try {
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    // Senza spazio locale restano solo per questa sessione
  }
}

export interface ArcGroup {
  name: string;
  chapters: Chapter[];
  /** Numeri del primo e dell'ultimo capitolo della saga, quando si conoscono */
  from: number | null;
  to: number | null;
  /** L'ultima saga: per una serie in corso continua ancora */
  last: boolean;
}

/**
 * Divide i capitoli della serie nelle saghe. Un capitolo senza numero resta nella saga del precedente;
 * quelli prima della prima saga finiscono nella prima. Le saghe senza capitoli non compaiono.
 */
export function groupByArcs(series: Series, arcs: Arc[]): ArcGroup[] {
  const sorted = [...arcs].sort((a, b) => a.start - b.start);
  const groups = sorted.map((a) => ({ name: a.name, chapters: [] as Chapter[] }));
  let current = 0;
  for (const c of allChapters(series)) {
    if (c.number !== null) {
      let i = 0;
      for (let k = 0; k < sorted.length; k++) if (sorted[k].start <= c.number) i = k;
      current = i;
    }
    groups[current]?.chapters.push(c);
  }
  const kept = groups.filter((g) => g.chapters.length > 0);
  return kept.map((g, i) => {
    const nums = g.chapters.map((c) => c.number).filter((n): n is number => n !== null);
    return {
      ...g,
      from: nums.length ? Math.min(...nums) : null,
      to: nums.length ? Math.max(...nums) : null,
      last: i === kept.length - 1,
    };
  });
}

/** Raggruppare la lista dei capitoli per volumi o per saghe (quando la serie ne ha) */
export type GroupBy = "volumes" | "arcs";
const GROUP_KEY = "tankobon.groupBy";
export function getGroupBy(): GroupBy {
  try {
    return localStorage.getItem(GROUP_KEY) === "volumes" ? "volumes" : "arcs";
  } catch {
    return "arcs";
  }
}
export function saveGroupBy(g: GroupBy): void {
  try {
    localStorage.setItem(GROUP_KEY, g);
  } catch {
    // pazienza
  }
}
