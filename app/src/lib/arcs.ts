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
  naruto: [
    { name: "Prologo: il Paese delle Onde", start: 1 },
    { name: "L'esame dei Chunin", start: 34 },
    { name: "La distruzione di Konoha", start: 116 },
    { name: "Alla ricerca di Tsunade", start: 139 },
    { name: "Il recupero di Sasuke", start: 172 },
    { name: "Kakashi Gaiden", start: 239 },
    { name: "Il salvataggio del Kazekage", start: 245 },
    { name: "Il ponte Tenchi", start: 282 },
    { name: "La caccia all'Akatsuki", start: 311 },
    { name: "Sulle tracce di Itachi", start: 343 },
    { name: "La storia di Jiraiya", start: 368 },
    { name: "Lo scontro tra fratelli", start: 384 },
    { name: "L'assalto di Pain", start: 413 },
    { name: "Il summit dei cinque Kage", start: 454 },
    { name: "Quarta guerra: preparativi", start: 484 },
    { name: "Quarta guerra: lo scontro", start: 516 },
    { name: "Quarta guerra: il culmine", start: 560 },
    { name: "Il Jinchuriki del Decacoda", start: 640 },
    { name: "Kaguya Otsutsuki", start: 678 },
    { name: "Epilogo", start: 700 },
  ],
  dragonball: [
    { name: "L'imperatore Pilaf", start: 1 },
    { name: "Il torneo Tenkaichi", start: 24 },
    { name: "L'esercito del Red Ribbon", start: 55 },
    { name: "Il generale Blue", start: 70 },
    { name: "Il comandante Red", start: 84 },
    { name: "La veggente Baba", start: 97 },
    { name: "Tenshinhan", start: 113 },
    { name: "Il Grande Mago Piccolo", start: 135 },
    { name: "Piccolo Junior", start: 162 },
    { name: "Radish", start: 195 },
    { name: "Vegeta", start: 207 },
    { name: "Namecc", start: 242 },
    { name: "La squadra Ginew", start: 282 },
    { name: "Freezer", start: 291 },
    { name: "Trunks", start: 330 },
    { name: "I cyborg", start: 337 },
    { name: "Cell imperfetto", start: 358 },
    { name: "Cell perfetto", start: 374 },
    { name: "Il Cell Game", start: 389 },
    { name: "Great Saiyaman", start: 421 },
    { name: "Il torneo Tenkaichi di Majin Bu", start: 432 },
    { name: "Babidi", start: 446 },
    { name: "Majin Bu", start: 460 },
    { name: "La fusione", start: 484 },
    { name: "Bu puro", start: 508 },
    { name: "Un mondo in pace", start: 518 },
  ],
  bokunoheroacademia: [
    { name: "L'esame d'ammissione", start: 1 },
    { name: "Il test delle unicità", start: 5 },
    { name: "Esercitazione di combattimento", start: 8 },
    { name: "L'USJ", start: 12 },
    { name: "Il festival sportivo", start: 22 },
    { name: "Il killer di eroi", start: 45 },
    { name: "Gli esami finali", start: 60 },
    { name: "Il campo estivo", start: 70 },
    { name: "L'irruzione nel covo", start: 84 },
    { name: "La licenza provvisoria", start: 98 },
    { name: "Gli Shie Hassaikai", start: 122 },
    { name: "Il corso di recupero", start: 163 },
    { name: "Il festival scolastico", start: 169 },
    { name: "Eroi professionisti", start: 184 },
    { name: "L'allenamento congiunto", start: 194 },
    { name: "Il Meta Liberation Army", start: 218 },
    { name: "L'agenzia di Endeavor", start: 241 },
    { name: "La guerra di liberazione", start: 253 },
    { name: "Dark Hero", start: 307 },
    { name: "Star and Stripe", start: 329 },
    { name: "Il traditore della Yuei", start: 335 },
    { name: "La guerra finale", start: 343 },
    { name: "Epilogo", start: 425 },
  ],
  jujutsukaisen: [
    { name: "Il grembo maledetto", start: 1 },
    { name: "Contro Mahito", start: 19 },
    { name: "L'evento di Kyoto", start: 32 },
    { name: "I dipinti della morte", start: 55 },
    { name: "Il passato di Gojo", start: 65 },
    { name: "L'incidente di Shibuya", start: 80 },
    { name: "Il Culling Game", start: 138 },
    { name: "Lo scontro di Shinjuku", start: 222 },
  ],
  kimetsunoyaiba: [
    { name: "La selezione finale", start: 1 },
    { name: "Il demone della palude", start: 10 },
    { name: "Asakusa", start: 14 },
    { name: "La residenza dei tamburi", start: 20 },
    { name: "Il monte Natagumo", start: 28 },
    { name: "La riabilitazione", start: 45 },
    { name: "Il treno Mugen", start: 54 },
    { name: "Il quartiere dei piaceri", start: 67 },
    { name: "Il villaggio dei forgiatori", start: 98 },
    { name: "L'allenamento dei Pilastri", start: 128 },
    { name: "Il castello dell'infinito", start: 140 },
    { name: "Il conto alla rovescia per l'alba", start: 184 },
  ],
  shingekinokyojin: [
    { name: "Prologo: la caduta di Shiganshina", start: 1 },
    { name: "La battaglia di Trost", start: 3 },
    { name: "Il 104° corpo d'addestramento", start: 15 },
    { name: "Il gigante femmina", start: 19 },
    { name: "Lo scontro dei giganti", start: 35 },
    { name: "Il governo reale", start: 51 },
    { name: "Ritorno a Shiganshina", start: 71 },
    { name: "Marley", start: 91 },
    { name: "La guerra per Paradis", start: 107 },
  ],
  chainsawman: [
    { name: "Introduzione", start: 1 },
    { name: "Il demone pipistrello", start: 5 },
    { name: "Il demone dell'eternità", start: 13 },
    { name: "L'uomo katana", start: 22 },
    { name: "La ragazza bomba", start: 39 },
    { name: "Gli assassini internazionali", start: 53 },
    { name: "Il demone pistola", start: 71 },
    { name: "Il demone del controllo", start: 80 },
    { name: "Parte 2: il demone della giustizia", start: 98 },
    { name: "L'appuntamento con Denji", start: 112 },
    { name: "Il demone della caduta", start: 121 },
    { name: "La chiesa di Chainsaw Man", start: 132 },
    { name: "Il demone dell'invecchiamento", start: 156 },
    { name: "Il demone della guerra", start: 191 },
  ],
  berserk: [
    { name: "Il guerriero nero", start: 0.01 },
    { name: "L'epoca d'oro", start: 0.09 },
    { name: "La condanna", start: 95 },
    { name: "Il falco del millennio", start: 177 },
    { name: "Fantasia", start: 308 },
  ],
  fairytail: [
    { name: "Macao", start: 1 },
    { name: "Daybreak", start: 4 },
    { name: "Eisenwald", start: 10 },
    { name: "L'isola di Galuna", start: 24 },
    { name: "Phantom Lord", start: 47 },
    { name: "Loke", start: 70 },
    { name: "La torre del paradiso", start: 75 },
    { name: "La battaglia di Fairy Tail", start: 103 },
    { name: "Oración Seis", start: 131 },
    { name: "Edolas", start: 165 },
    { name: "L'isola Tenrou", start: 200 },
    { name: "Anno X791", start: 254 },
    { name: "I Grandi Giochi della Magia", start: 258 },
    { name: "Il villaggio del sole", start: 341 },
    { name: "Tartaros", start: 356 },
    { name: "Avatar", start: 418 },
    { name: "Alvarez", start: 438 },
  ],
  blackclover: [
    { name: "L'ingresso nei Cavalieri Magici", start: 1 },
    { name: "Il dungeon", start: 11 },
    { name: "L'assalto alla capitale", start: 22 },
    { name: "L'Occhio del Sole di Mezzanotte", start: 38 },
    { name: "Il tempio sottomarino", start: 57 },
    { name: "La foresta delle streghe", start: 75 },
    { name: "I Cavalieri Reali", start: 102 },
    { name: "La reincarnazione degli elfi", start: 150 },
    { name: "L'alleanza con il Regno di Heart", start: 229 },
    { name: "L'invasione del Regno di Spade", start: 261 },
    { name: "La saga finale", start: 332 },
  ],
  haganenorenkinjutsushi: [
    { name: "L'inizio", start: 1 },
    { name: "Scar", start: 6 },
    { name: "Il laboratorio 5", start: 10 },
    { name: "L'arrivo di Winry", start: 14 },
    { name: "Rush Valley", start: 17 },
    { name: "Dublith", start: 20 },
    { name: "Ling", start: 32 },
    { name: "Rivelazioni", start: 40 },
    { name: "Il ritorno di Scar", start: 45 },
    { name: "Envy", start: 49 },
    { name: "Ishval", start: 57 },
    { name: "Briggs", start: 63 },
    { name: "Il giorno promesso", start: 84 },
  ],
  onepunchman: [
    { name: "L'introduzione di Saitama", start: 1 },
    { name: "La Casa dell'Evoluzione", start: 5 },
    { name: "Il Paradise Group", start: 12 },
    { name: "Il registro degli eroi", start: 16 },
    { name: "Il mostro delle voci", start: 20 },
    { name: "Il meteorite gigante", start: 21 },
    { name: "Il mostro marino", start: 23 },
    { name: "Gli invasori alieni", start: 30 },
    { name: "King", start: 38 },
    { name: "L'arrivo di Garou", start: 40 },
    { name: "Il gruppo Blizzard", start: 42 },
    { name: "La caccia agli eroi", start: 46 },
    { name: "L'assalto dei mostri", start: 52 },
    { name: "Il Super Fight", start: 66 },
    { name: "L'Associazione dei Mostri", start: 78 },
    { name: "Le sorelle psichiche", start: 176 },
    { name: "I Neo Eroi", start: 189 },
    { name: "I ninja", start: 193 },
    { name: "L'eroe supremo", start: 204 },
    { name: "La rivolta dei Neo Eroi", start: 219 },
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

/** Altri titoli con cui le stesse serie compaiono (MangaDex usa spesso quello inglese) */
const ALIASES: Record<string, string> = {
  myheroacademia: "bokunoheroacademia",
  demonslayer: "kimetsunoyaiba",
  demonslayerkimetsunoyaiba: "kimetsunoyaiba",
  attackontitan: "shingekinokyojin",
  fullmetalalchemist: "haganenorenkinjutsushi",
};

export function builtinArcs(series: Pick<Series, "title" | "altTitles">): Arc[] | undefined {
  const titles = [series.title, ...series.altTitles.split(/,\s*/)];
  for (const t of titles) {
    const key = normTitle(t);
    const hit = BUILTIN[ALIASES[key] ?? key];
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
