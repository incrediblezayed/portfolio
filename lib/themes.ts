import type { ThemeId, ThemeRegistryEntry } from "./types";

export interface ThemeGroup {
  id: string;
  label: string;
  blurb: string;
  themes: ThemeId[];
}

// Curated set — pruned from 28 skins to the 10 that earn their place
// (May 2026 review). Every remaining skin is distinct in concept AND
// well-executed; redundant or thin variants were deleted, not hidden.
export const THEME_GROUPS: ThemeGroup[] = [
  {
    id: "flagship",
    label: "Flagship",
    blurb: "The face of the portfolio. Quiet paper, scroll-revealed.",
    themes: ["redline", "signature"],
  },
  {
    id: "editorial",
    label: "Editorial",
    blurb: "Words-first. Quiet structure, deep typography.",
    themes: ["decisionlog", "readingroom", "threltedocs"],
  },
  {
    id: "system",
    label: "System & data",
    blurb: "Console and dashboard feels. Where the work shows.",
    themes: ["twocolumn", "terminal", "issueboard"],
  },
  {
    id: "cinematic",
    label: "Cinematic",
    blurb: "Pin-scroll narratives. One moment per section.",
    themes: ["reel", "horizontalreel", "keynote", "desk"],
  },
  {
    id: "spatial",
    label: "3D",
    blurb: "Real WebGL. Panels in space, and a career-as-worldline flythrough.",
    themes: ["scene", "worldline"],
  },
];

export const THEME_ORDER: ThemeId[] = THEME_GROUPS.flatMap((group) => group.themes);

export const THEMES: Record<ThemeId, ThemeRegistryEntry> = {
  redline: {
    id: "redline",
    name: "Redline",
    description: "A marked-up manuscript. What got cut stays on the page, struck in red.",
    swatch: { background: "#fbfaf5", foreground: "#17160f", accent: "#d2311c" },
    shortcut: "r",
  },
  signature: {
    id: "signature",
    name: "Signature",
    description: "The flagship. Warm paper, evergreen ink, scroll-driven reveals.",
    swatch: { background: "#f7f5f0", foreground: "#181611", accent: "#186049" },
    shortcut: "1",
  },
  decisionlog: {
    id: "decisionlog",
    name: "Decision Log",
    description: "The hiring-signal version. Quiet structure, deep substance.",
    swatch: { background: "#fbfaf7", foreground: "#1a1a1a", accent: "#2848d4" },
    shortcut: "2",
  },
  readingroom: {
    id: "readingroom",
    name: "Reading Room",
    description: "Library quiet. Drop caps, single column, long-form prose.",
    swatch: { background: "#fbf7f0", foreground: "#2a2520", accent: "#8b3a1f" },
    shortcut: "3",
  },
  threltedocs: {
    id: "threltedocs",
    name: "Docs Site",
    description: "Devtool documentation. Sidebar, code blocks, syntax-highlighted bets.",
    swatch: { background: "#fafaf9", foreground: "#0f172a", accent: "#ec4899" },
    shortcut: "4",
  },
  twocolumn: {
    id: "twocolumn",
    name: "Two Columns, One Person",
    description: "Builder on the left, strategist on the right. Same stories.",
    swatch: { background: "#0d0d0d", foreground: "#f1ebe1", accent: "#6ce29b" },
    shortcut: "5",
  },
  terminal: {
    id: "terminal",
    name: "Brutalist Terminal",
    description: "ASCII chrome, slash commands, blinking caret.",
    swatch: { background: "#0a0a0a", foreground: "#e4e4e4", accent: "#ffaa33" },
    shortcut: "6",
  },
  issueboard: {
    id: "issueboard",
    name: "Issue Board",
    description: "SaaS console. Sidebar, status pills, sub-tasks, Cmd+K palette.",
    swatch: { background: "#0e0f15", foreground: "#e8e8f0", accent: "#5e6ad2" },
    shortcut: "7",
  },
  reel: {
    id: "reel",
    name: "The Reel",
    description: "Cinematic pin-scroll. Chapters morph between palettes.",
    swatch: { background: "#0e0e10", foreground: "#f5f1ea", accent: "#d94a1f" },
    shortcut: "8",
  },
  horizontalreel: {
    id: "horizontalreel",
    name: "Horizontal Reel",
    description: "Vertical scroll pans the camera sideways. Filmstrip showreel.",
    swatch: { background: "#0a0a0a", foreground: "#fafafa", accent: "#ff8c42" },
    shortcut: "q",
  },
  keynote: {
    id: "keynote",
    name: "Keynote",
    description: "Product-launch pin-scroll. One headline per moment, lots of whitespace.",
    swatch: { background: "#f5f5f7", foreground: "#1d1d1f", accent: "#0071e3" },
    shortcut: "9",
  },
  scene: {
    id: "scene",
    name: "Scene",
    description: "Real WebGL 3D. Camera glides through floating panels in space.",
    swatch: { background: "#06061a", foreground: "#f5f5fa", accent: "#a78bfa" },
    shortcut: "0",
  },
  desk: {
    id: "desk",
    name: "The Desk",
    description:
      "One dolly shot: into the monitor where the code types itself, out and into the iPad where the product gets planned.",
    swatch: { background: "#0b0e20", foreground: "#e8ecff", accent: "#ffb454" },
    shortcut: "e",
  },
  worldline: {
    id: "worldline",
    name: "Worldline",
    description:
      "The career as one glowing line in space — rejected bets branch off and fray; the chosen path flies on.",
    swatch: { background: "#030210", foreground: "#eef0ff", accent: "#5cf0cd" },
    shortcut: "w",
  },
};

export const ALL_THEME_IDS = THEME_ORDER;

export function isThemeId(value: string | null | undefined): value is ThemeId {
  if (!value) return false;
  return ALL_THEME_IDS.includes(value as ThemeId);
}
