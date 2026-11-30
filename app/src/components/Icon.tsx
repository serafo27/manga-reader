// Icone a tratto, disegnate a mano: poche e coerenti
const paths = {
  library: "M5 4h3v16H5zM10 4h3v16h-3zM15.2 4.6l2.9-.8 3.9 15.5-2.9.8z",
  search: "M10.5 4a6.5 6.5 0 1 1 0 13 6.5 6.5 0 0 1 0-13zM15.5 15.5 20 20",
  download: "M12 4v11M7 10.5l5 5 5-5M5 20h14",
  check: "M5 12.5l4.5 4.5L19 7.5",
  back: "M15 5l-7 7 7 7",
  close: "M6 6l12 12M18 6 6 18",
  trash: "M5 7h14M10 7V4.5h4V7M7 7l1 13h8l1-13",
  // Ingranaggio a 8 denti con foro centrale
  settings:
    "M10.46 4.86L10.72 2.49L13.28 2.49L13.54 4.86A7.3 7.3 0 0 1 15.96 5.87L17.82 4.37L19.63 6.18L18.13 8.04A7.3 7.3 0 0 1 19.14 10.46L21.51 10.72L21.51 13.28L19.14 13.54A7.3 7.3 0 0 1 18.13 15.96L19.63 17.82L17.82 19.63L15.96 18.13A7.3 7.3 0 0 1 13.54 19.14L13.28 21.51L10.72 21.51L10.46 19.14A7.3 7.3 0 0 1 8.04 18.13L6.18 19.63L4.37 17.82L5.87 15.96A7.3 7.3 0 0 1 4.86 13.54L2.49 13.28L2.49 10.72L4.86 10.46A7.3 7.3 0 0 1 5.87 8.04L4.37 6.18L6.18 4.37L8.04 5.87A7.3 7.3 0 0 1 10.46 4.86ZM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z",
  translate: "M4 5h9M8.5 3v2M6 5c0 4 3 7 6 8M11 5c0 4-3 7-6 8M13 21l4-9 4 9M14.5 18h5",
  catalog: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z",
  filter: "M4 7h10M18 7h2M4 17h4M12 17h8M16 5a2 2 0 1 1 0 4 2 2 0 0 1 0-4zM10 15a2 2 0 1 1 0 4 2 2 0 0 1 0-4z",
  sort: "M8 5v14M4.5 15.5 8 19l3.5-3.5M16 19V5M12.5 8.5 16 5l3.5 3.5",
  chevron: "M9 6l6 6-6 6",
  next: "M5 12h13M13 6l6 6-6 6",
  prev: "M19 12H6M11 6l-6 6 6 6",
  bookmark: "M7 4h10v16l-5-4-5 4z",
  // Nuvola con la spunta: sincronizzazione
  cloud: "M7 18a4.5 4.5 0 0 1-.6-8.96A6 6 0 0 1 18 8.5a4 4 0 0 1-.5 9.5H7zM9.5 13.5l2 2 3.5-3.5",
  phone: "M8 3h8a1.5 1.5 0 0 1 1.5 1.5v15A1.5 1.5 0 0 1 16 21H8a1.5 1.5 0 0 1-1.5-1.5v-15A1.5 1.5 0 0 1 8 3zM11 18h2",
  tablet: "M5 3h14a1.5 1.5 0 0 1 1.5 1.5v15A1.5 1.5 0 0 1 19 21H5a1.5 1.5 0 0 1-1.5-1.5v-15A1.5 1.5 0 0 1 5 3zM11 18h2",
  // Scintille: "migliora le pagine"
  enhance: "M10 4l1.6 4.4L16 10l-4.4 1.6L10 16l-1.6-4.4L4 10l4.4-1.6zM18 14l.8 2.2L21 17l-2.2.8L18 20l-.8-2.2L15 17l2.2-.8z",
  pages: "M3 5h8v14H3zM13 5h8v14h-8z",
  scroll: "M7 3h10v6H7zM7 11h10v6H7zM7 19h10v2H7z",
  hand: "M9 11V6a1.5 1.5 0 0 1 3 0v5M12 10V8.5a1.5 1.5 0 0 1 3 0V11M15 10.5a1.5 1.5 0 0 1 3 0V15a6 6 0 0 1-6 6h-1a6 6 0 0 1-5-2.7L4 16a1.5 1.5 0 0 1 2.4-1.8L9 16.5",
  select: "M7 4h10a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3zM8.5 12l2.5 2.5 4.5-5",
  gridLarge: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z",
  gridSmall: "M4 4h4v4H4zM10 4h4v4h-4zM16 4h4v4h-4zM4 10h4v4H4zM10 10h4v4h-4zM16 10h4v4h-4zM4 16h4v4H4zM10 16h4v4h-4zM16 16h4v4h-4z",
  list: "M4 5h4v5H4zM11 6.5h9M11 9h6M4 14h4v5H4zM11 15.5h9M11 18h6",
  // Lista con una spunta in fondo: "letti in fondo"
  readLast: "M4 6h16M4 11h16M4 16h8M15 16.5l2.2 2.2L21 14.5",
  plus: "M12 5v14M5 12h14",
  upload: "M12 20V9M7 13.5l5-5 5 5M5 4h14",
  disk: "M4 6h16v12H4zM8 14h.01M12 14h.01",
  link: "M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1",
  key: "M14 10a4 4 0 1 0-3.5 4L9 15.5V18H6.5v2H4v-3l6-6M15.5 8.5h.01",
  exit: "M14 4h5v16h-5M10 8l-4 4 4 4M6 12h10",
  play: "M8 5v14l11-7z",
  star: "M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z",
  share: "M12 3v12M7.5 7.5 12 3l4.5 4.5M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7",
  users: "M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21a7 7 0 0 1 14 0M16 3.5a4 4 0 0 1 0 7.5M18 14a6 6 0 0 1 4 7",
  sun: "M12 8a4 4 0 1 1 0 8 4 4 0 0 1 0-8zM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4",
  pause: "M9 5v14M15 5v14",
  history: "M4 12a8 8 0 1 0 2.4-5.7M4 4v4h4M12 8v4l3 2",
} as const;

export type IconName = keyof typeof paths;

export function Icon({ name, size = 22, filled = false }: { name: IconName; size?: number; filled?: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      aria-hidden="true"
      fill={filled ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[name]} />
    </svg>
  );
}
