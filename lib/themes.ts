import type { ThemeId, ThemeRegistryEntry } from "./types";

export interface ThemeGroup {
  id: string;
  label: string;
  blurb: string;
  themes: ThemeId[];
}

// Curated set of 8 skins (pruned again Dec 2026). Redundant pin-scroll and
// paper variants were deleted, not hidden.
export const THEME_GROUPS: ThemeGroup[] = [
  {
    id: "flagship",
    label: "Flagship",
    blurb: "The face of the portfolio. A marked-up manuscript.",
    themes: ["redline"],
  },
  {
    id: "editorial",
    label: "Editorial",
    blurb: "Words-first. Quiet structure, deep typography.",
    themes: ["signature", "decisionlog"],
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
    blurb: "Real WebGL. One desk at night, and a career as one line in space.",
    themes: ["desk", "worldline"],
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
  desk: {
    id: "desk",
    name: "The Desk",
    description:
      "One dolly shot: into the monitor where the code types itself, then into the second screen where the product gets planned.",
    swatch: { background: "#0b0e20", foreground: "#e8ecff", accent: "#ffb454" },
    shortcut: "e",
  },
  worldline: {
    id: "worldline",
    name: "Worldline",
    description:
      "The career as one glowing line in space. Rejected bets branch off and fray, the chosen path flies on.",
    swatch: { background: "#030210", foreground: "#eef0ff", accent: "#5cf0cd" },
    shortcut: "w",
  },
};

export const ALL_THEME_IDS = THEME_ORDER;

export function isThemeId(value: string | null | undefined): value is ThemeId {
  if (!value) return false;
  return ALL_THEME_IDS.includes(value as ThemeId);
}
