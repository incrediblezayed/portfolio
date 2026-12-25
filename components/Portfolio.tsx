"use client";

import dynamic from "next/dynamic";
import type { ComponentType } from "react";
import { useTheme } from "./ThemeProvider";
import type { ThemeId } from "@/lib/types";

// Each skin is code-split into its own chunk via next/dynamic. Only the active
// theme's chunk loads — the initial bundle doesn't ship every skin (or their
// three.js / motion / animejs deps) up front. SSR stays on (default), so the
// active skin is still server-rendered for SEO and first paint.
//
// The Record<ThemeId, …> shape makes a missing/renamed theme a compile error,
// keeping this map in lockstep with the ThemeId union.
const SKINS: Record<ThemeId, ComponentType> = {
  redline: dynamic(() => import("./skins/Redline").then((m) => m.Redline)),
  signature: dynamic(() => import("./skins/Signature").then((m) => m.Signature)),
  decisionlog: dynamic(() => import("./skins/DecisionLog").then((m) => m.DecisionLog)),
  readingroom: dynamic(() => import("./skins/ReadingRoom").then((m) => m.ReadingRoom)),
  threltedocs: dynamic(() => import("./skins/ThrelteDocs").then((m) => m.ThrelteDocs)),
  twocolumn: dynamic(() => import("./skins/TwoColumns").then((m) => m.TwoColumns)),
  terminal: dynamic(() => import("./skins/Terminal").then((m) => m.Terminal)),
  issueboard: dynamic(() => import("./skins/IssueBoard").then((m) => m.IssueBoard)),
  reel: dynamic(() => import("./skins/Reel").then((m) => m.Reel)),
  horizontalreel: dynamic(() => import("./skins/HorizontalReel").then((m) => m.HorizontalReel)),
  keynote: dynamic(() => import("./skins/Keynote").then((m) => m.Keynote)),
  scene: dynamic(() => import("./skins/Scene").then((m) => m.Scene)),
  worldline: dynamic(() => import("./skins/Worldline").then((m) => m.Worldline)),
  desk: dynamic(() => import("./skins/Desk").then((m) => m.Desk)),
};

export function Portfolio() {
  const { theme } = useTheme();
  const Skin = SKINS[theme] ?? SKINS.signature;
  return <Skin />;
}
