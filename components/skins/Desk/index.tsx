"use client";

import { cases, experience, philosophy, profile, toolkit } from "@/content";
import { readCanonical, readOptionCanonical } from "@/lib/caseVoice";
import type { Case } from "@/lib/types";
import {
  mapRange,
  useMediaQuery,
  useScrollProgress,
} from "@/lib/useScrollProgress";
import { Billboard, Html, RoundedBox } from "@react-three/drei";
import { Canvas, useFrame } from "@react-three/fiber";
import type { RefObject } from "react";
import {
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import * as THREE from "three";
import styles from "./Desk.module.css";
import { makeGlowTexture, MonitorBody, StaticRoom } from "./Set";

/**
 * The Desk: one continuous camera shot through a real 3D room.
 *
 * Wide: a desk at night. Lamp light, mug steam, dust, a silhouette typing.
 * Scroll dollies the camera over the shoulder into the monitor, where an IDE
 * types each case study out as code and then the role history as a log
 * (scrub-driven, so scrolling back untypes it). The camera pulls out, banks
 * and dives into the iPad lying on the desk, where the product side is
 * handwritten on a canvas. Final pull-back: contact, and the name set large.
 *
 * Every fact on either screen is read from content/. Nothing is typed here.
 */

/* ─────────── Scroll choreography ─────────── */

const T = {
  heroFade: [0.03, 0.075] as const,
  monDive: [0.08, 0.15] as const,
  ide: [0.16, 0.6] as const,
  monExit: [0.61, 0.67] as const,
  padDive: [0.68, 0.735] as const,
  pad: [0.74, 0.885] as const,
  padExit: [0.89, 0.94] as const,
  contact: [0.925, 0.962] as const,
  finale: [0.955, 0.998] as const,
};

const SPACER_HEIGHT_VH = 1300;

const smooth = (t: number) => t * t * (3 - 2 * t);
const bell = (p: number, from: number, to: number) =>
  Math.sin(Math.PI * mapRange(p, from, to, 0, 1));

/* ─────────── World layout (metres) ─────────── */

// Monitor screen: 0.64 × 0.38 plane facing +z.
const SCREEN = { pos: new THREE.Vector3(0, 1.18, -0.28), w: 0.64, h: 0.38 };
// iPad lies flat on the desk, swivelled about Y.
const PAD = { pos: new THREE.Vector3(0.74, 0.768, 0.2), w: 0.3, h: 0.22, rotY: -0.32 };
// The pad content's "up" (top edge direction) in world space, used as the
// camera's up vector when looking straight down at it.
const PAD_UP = new THREE.Vector3(
  -Math.sin(PAD.rotY),
  0,
  -Math.cos(PAD.rotY),
).normalize();

type Vec3 = [number, number, number];

interface CamKey {
  t: number;
  pos: Vec3;
  look: Vec3;
  up: Vec3;
  /** Close-ups: distance is solved per frame so the screen fits any aspect. */
  fit?: "mon" | "pad";
}

const Y_UP: Vec3 = [0, 1, 0];
const PAD_CAM_POS: Vec3 = [PAD.pos.x, PAD.pos.y + 0.34, PAD.pos.z];
const PAD_LOOK: Vec3 = [PAD.pos.x, PAD.pos.y, PAD.pos.z];
const PAD_UP_ARR: Vec3 = [PAD_UP.x, PAD_UP.y, PAD_UP.z];
const MON_CAM_POS: Vec3 = [SCREEN.pos.x, SCREEN.pos.y, 0.36];
const MON_LOOK: Vec3 = [SCREEN.pos.x, SCREEN.pos.y, SCREEN.pos.z];

// The opening frame looks left of the desk, which slides the desk into the
// right half of the picture and leaves the left for the title.
const WIDE_POS: Vec3 = [1.95, 1.58, 3.0];
const WIDE_LOOK: Vec3 = [-0.9, 1.1, -0.1];
const END_POS: Vec3 = [-1.7, 1.6, 2.55];
const END_LOOK: Vec3 = [0, 1.0, -0.05];

const CAM_KEYS: CamKey[] = [
  { t: 0, pos: WIDE_POS, look: WIDE_LOOK, up: Y_UP },
  { t: T.monDive[0], pos: WIDE_POS, look: WIDE_LOOK, up: Y_UP },
  { t: T.monDive[1], pos: MON_CAM_POS, look: MON_LOOK, up: Y_UP, fit: "mon" },
  { t: T.monExit[0], pos: MON_CAM_POS, look: MON_LOOK, up: Y_UP, fit: "mon" },
  { t: T.monExit[1], pos: [1.3, 1.55, 2.1], look: [0.35, 0.95, 0], up: Y_UP },
  { t: T.padDive[1], pos: PAD_CAM_POS, look: PAD_LOOK, up: PAD_UP_ARR, fit: "pad" },
  { t: T.padExit[0], pos: PAD_CAM_POS, look: PAD_LOOK, up: PAD_UP_ARR, fit: "pad" },
  { t: 0.975, pos: END_POS, look: END_LOOK, up: Y_UP },
  { t: 1, pos: END_POS, look: END_LOOK, up: Y_UP },
];

/* ─────────── Content → code (typed out in the IDE) ─────────── */

interface Tok {
  t: string;
  c: "kw" | "pl" | "op" | "str" | "strSel" | "cmt" | "fn";
}
type CodeLine = Tok[];

interface TermLine {
  text: string;
  kind: "cmd" | "out";
}

/** Clamp to whole sentences within a budget, so nothing is cut mid-word. */
function sentenceClamp(text: string, budget: number): string {
  if (text.length <= budget) return text;
  const sentences = text.match(/[^.!?]+[.!?]+["')\]]*\s*/g) ?? [text];
  let out = "";
  for (const s of sentences) {
    if (out && (out + s).length > budget) break;
    out += s;
  }
  return (out || sentences[0]).trim();
}

/** Greedy word-wrap into lines of at most `width` chars. */
function wrapText(text: string, width: number): string[] {
  const out: string[] = [];
  let cur = "";
  for (const word of text.split(" ")) {
    if (cur && cur.length + 1 + word.length > width) {
      out.push(cur);
      cur = word;
    } else {
      cur = cur ? `${cur} ${word}` : word;
    }
  }
  if (cur) out.push(cur);
  return out;
}

type Lang = "swift" | "dart" | "ts";

function langFor(c: Case): Lang {
  const stack = c.meta.stack.toLowerCase();
  if (stack.includes("flutter") || stack.includes("dart")) return "dart";
  if (stack.includes("swift")) return "swift";
  return "ts";
}

const LANG_EXT: Record<Lang, string> = { swift: "swift", dart: "dart", ts: "ts" };

// Real syntax per language: Swift is `let` + double quotes and no
// semicolons; Dart is `final` + single quotes + semicolons; TS is `const` +
// double quotes.
const LANG_SYNTAX: Record<
  Lang,
  { decl: string; q: string; semi: string; indent: string; docMark: string }
> = {
  swift: { decl: "let", q: '"', semi: "", indent: "    ", docMark: "///" },
  dart: { decl: "final", q: "'", semi: ";", indent: "  ", docMark: "///" },
  ts: { decl: "const", q: '"', semi: ";", indent: "  ", docMark: "//" },
};

const SUMMARY_BUDGET = 210;
const OUTCOME_BUDGET = 200;
const WRAP_WIDTH = 72;

/**
 * The problem string, in each language's idiomatic long-string form:
 * Swift `"""` multiline blocks, Dart adjacent string literals, TS `+`
 * concatenation. Single-line when it fits.
 */
function problemLines(summary: string, lang: Lang): CodeLine[] {
  const syn = LANG_SYNTAX[lang];
  const chunks = wrapText(summary, WRAP_WIDTH - 12);
  if (chunks.length === 1) {
    return [
      [
        { t: syn.decl, c: "kw" },
        { t: " problem ", c: "pl" },
        { t: "= ", c: "op" },
        { t: `${syn.q}${summary}${syn.q}`, c: "str" },
        ...(syn.semi ? [{ t: syn.semi, c: "op" } satisfies Tok] : []),
      ],
    ];
  }
  if (lang === "swift") {
    return [
      [
        { t: "let", c: "kw" },
        { t: " problem ", c: "pl" },
        { t: "= ", c: "op" },
        { t: '"""', c: "str" },
      ],
      ...chunks.map((chunk): CodeLine => [{ t: `    ${chunk}`, c: "str" }]),
      [{ t: '    """', c: "str" }],
    ];
  }
  const joiner = lang === "ts" ? " +" : ""; // Dart concatenates adjacent literals
  return [
    [
      { t: syn.decl, c: "kw" },
      { t: " problem ", c: "pl" },
      { t: "=", c: "op" },
    ],
    ...chunks.map((chunk, i): CodeLine => {
      const last = i === chunks.length - 1;
      return [
        { t: syn.indent, c: "pl" },
        { t: `${syn.q}${chunk}${last ? "" : " "}${syn.q}`, c: "str" },
        { t: last ? syn.semi : joiner, c: "op" },
      ];
    }),
  ];
}

function buildCaseCode(c: Case, lang: Lang): CodeLine[] {
  const syn = LANG_SYNTAX[lang];
  const summary = sentenceClamp(c.summary, SUMMARY_BUDGET);
  const firstOutcome = c.outcome.paragraphs[0];
  const outcome = sentenceClamp(
    firstOutcome ? readCanonical(firstOutcome) : "",
    OUTCOME_BUDGET,
  );

  const lines: CodeLine[] = [
    [
      {
        t: `${syn.docMark} ${String(c.number).padStart(2, "0")} · ${c.title} · ${c.meta.year}`,
        c: "cmt",
      },
    ],
    ...problemLines(summary, lang),
    [
      { t: syn.decl, c: "kw" },
      { t: " options ", c: "pl" },
      { t: "= [", c: "op" },
    ],
  ];
  for (const option of c.options) {
    const voiced = readOptionCanonical(option);
    const line: CodeLine = [
      { t: syn.indent, c: "pl" },
      {
        t: `${syn.q}${option.letter}: ${voiced.label}${syn.q}`,
        c: option.selected ? "strSel" : "str",
      },
      { t: ",", c: "op" },
    ];
    if (option.selected) line.push({ t: "  // the bet", c: "cmt" });
    lines.push(line);
  }
  lines.push(
    [{ t: `]${syn.semi}`, c: "op" }],
    [
      { t: "commit", c: "fn" },
      { t: "(", c: "op" },
      { t: "bet", c: "pl" },
      { t: `)${syn.semi}`, c: "op" },
    ],
  );
  // Outcome as a wrapped doc-comment block.
  const outcomeChunks = wrapText(`outcome: ${outcome}`, WRAP_WIDTH - syn.docMark.length);
  for (const chunk of outcomeChunks) {
    lines.push([{ t: `${syn.docMark} ${chunk}`, c: "cmt" }]);
  }
  return lines;
}

/** The terminal prints the case's own status line and its outcome metrics. */
function caseTerm(c: Case): TermLine[] {
  const metrics = (c.outcome.metrics ?? []).slice(0, 3);
  return [
    { text: `$ status ${c.id}`, kind: "cmd" },
    { text: c.meta.status, kind: "out" },
    ...metrics.map(
      (m): TermLine => ({ text: `${m.label}: ${m.value}`, kind: "out" }),
    ),
  ];
}

/** Every role in content/experience.ts, in the engineering voice. */
function buildCareerCode(): CodeLine[] {
  const periodWidth = Math.max(...experience.map((r) => r.period.length));
  const lines: CodeLine[] = [[{ t: "# experience", c: "cmt" }]];
  for (const role of experience) {
    lines.push(
      [{ t: "", c: "pl" }],
      [
        { t: role.period.padEnd(periodWidth + 2), c: "cmt" },
        { t: role.title, c: "strSel" },
        { t: " @ ", c: "op" },
        { t: role.company, c: "fn" },
      ],
      ...wrapText(role.engineeringSummary, WRAP_WIDTH - 4).map(
        (chunk): CodeLine => [{ t: `  ${chunk}`, c: "pl" }],
      ),
    );
  }
  return lines;
}

function careerTerm(): TermLine[] {
  const out: TermLine[] = [];
  for (const category of ["Backend", "Cloud / infra"]) {
    const group = toolkit.engineering.find((g) => g.category === category);
    if (!group) continue;
    out.push(
      {
        text: `$ cat toolkit/${category.toLowerCase().replaceAll(/[^a-z]+/g, "-")}`,
        kind: "cmd",
      },
      { text: group.items.join(", "), kind: "out" },
    );
  }
  return out;
}

interface IdeFile {
  id: string;
  /** Short name for buttons and the HUD. */
  label: string;
  file: string;
  folder: "cases" | "career";
  code: CodeLine[];
  term: TermLine[];
  /** Share of the IDE chapter's scroll this file gets. */
  weight: number;
}

const IDE_FILES: IdeFile[] = [
  ...cases.map((c): IdeFile => {
    const lang = langFor(c);
    return {
      id: c.id,
      label: c.title,
      file: `${c.id}.${LANG_EXT[lang]}`,
      folder: "cases",
      code: buildCaseCode(c, lang),
      term: caseTerm(c),
      weight: 1,
    };
  }),
  {
    id: "experience",
    label: "Experience",
    file: "experience.log",
    folder: "career",
    code: buildCareerCode(),
    term: careerTerm(),
    weight: 1.8,
  },
];

// Cumulative share of the IDE chapter at which each file starts (plus 1).
const IDE_BOUNDS = (() => {
  const total = IDE_FILES.reduce((n, f) => n + f.weight, 0);
  const out = [0];
  let acc = 0;
  for (const f of IDE_FILES) {
    acc += f.weight;
    out.push(acc / total);
  }
  return out;
})();

/** IDE chapter progress (0..1) → file index + fraction, as one number. */
function ideSubAt(t: number): number {
  if (t >= 1) return IDE_FILES.length;
  let i = 0;
  while (i < IDE_FILES.length - 1 && t >= IDE_BOUNDS[i + 1]) i++;
  return i + (t - IDE_BOUNDS[i]) / (IDE_BOUNDS[i + 1] - IDE_BOUNDS[i]);
}

/** Scroll progress at which file `i` is typed out and its terminal has run. */
function fileProgress(i: number): number {
  const t = IDE_BOUNDS[i] + 0.985 * (IDE_BOUNDS[i + 1] - IDE_BOUNDS[i]);
  return T.ide[0] + t * (T.ide[1] - T.ide[0]);
}

const codeCharCount = (lines: CodeLine[]) =>
  lines.reduce((n, l) => n + l.reduce((m, tok) => m + tok.t.length, 0), 0);

/* ─────────── Chapters ─────────── */

const CHAPTERS = [
  { id: "desk", label: "Desk", at: 0 },
  { id: "ide", label: "IDE", at: fileProgress(0) },
  { id: "canvas", label: "Canvas", at: T.pad[0] + 0.96 * (T.pad[1] - T.pad[0]) },
  { id: "contact", label: "Contact", at: 1 },
] as const;

function chapterFor(progress: number): number {
  if (progress < (T.monDive[0] + T.monDive[1]) / 2) return 0;
  if (progress < (T.monExit[0] + T.monExit[1]) / 2) return 1;
  if (progress < (T.padExit[0] + T.padExit[1]) / 2) return 2;
  return 3;
}

/** Snap progress to the nearest held framing for prefers-reduced-motion. */
function nearestCut(p: number): number {
  return [0, (T.ide[0] + T.ide[1]) / 2, (T.pad[0] + T.pad[1]) / 2, 1][chapterFor(p)];
}

/* ─────────── Top-level ─────────── */

export function Desk() {
  const [scrollRef, progress] = useScrollProgress<HTMLDivElement>("pin");
  const progressRef = useRef(0);
  useLayoutEffect(() => {
    progressRef.current = progress;
  }, [progress]);

  const reduced = useMediaQuery("(prefers-reduced-motion: reduce)");
  const isMobile = useMediaQuery("(max-width: 720px)");
  const finePointer = useMediaQuery("(pointer: fine)");
  const [sceneReady, setSceneReady] = useState(false);

  const spacerEl = useRef<HTMLDivElement | null>(null);
  const setSpacerRef = useCallback(
    (node: HTMLDivElement | null) => {
      scrollRef(node);
      spacerEl.current = node;
    },
    [scrollRef],
  );

  // Every jump (devices, chapter nav, file tabs) rides the same dolly.
  const goTo = useCallback(
    (p: number) => {
      const el = spacerEl.current;
      if (!el) return;
      const top = el.getBoundingClientRect().top + globalThis.scrollY;
      const total = el.offsetHeight - globalThis.innerHeight;
      globalThis.scrollTo({
        top: top + p * total,
        behavior: reduced ? "auto" : "smooth",
      });
    },
    [reduced],
  );
  const goToFile = useCallback((i: number) => goTo(fileProgress(i)), [goTo]);
  const goToCanvas = useCallback(() => goTo(CHAPTERS[2].at), [goTo]);

  const heroOpacity = 1 - mapRange(progress, T.heroFade[0], T.heroFade[1], 0, 1);
  const ideRaw = ideSubAt(mapRange(progress, T.ide[0], T.ide[1], 0, 1));
  // Reduced motion: no typing scrub. Each file is simply there, complete.
  const ideSub = reduced
    ? Math.min(IDE_FILES.length - 1, Math.floor(ideRaw)) + 0.999
    : ideRaw;
  const monSheen = 1 - mapRange(progress, T.monDive[0], T.monDive[1] - 0.02, 0, 1);
  const padSub = reduced ? 1 : mapRange(progress, T.pad[0], T.pad[1], 0, 1);
  const padSheen = 1 - mapRange(progress, T.padDive[0], T.padDive[1] - 0.01, 0, 1);
  const contactT = mapRange(progress, T.contact[0], T.contact[1], 0, 1);
  const finaleT = mapRange(progress, T.finale[0], T.finale[1], 0, 1);
  const chapter = chapterFor(progress);
  const fileIdx = Math.min(IDE_FILES.length - 1, Math.floor(ideSub));
  const phase = [
    "The desk",
    `IDE / ${IDE_FILES[fileIdx].file}`,
    "Canvas / product notes",
    "Contact",
  ][chapter];
  // Letterbox bars close in while the camera is travelling between framings.
  const bars =
    isMobile || reduced
      ? 0
      : Math.max(
          bell(progress, T.monDive[0], T.monDive[1]),
          bell(progress, T.monExit[0], T.padDive[1]),
          bell(progress, T.padExit[0], T.contact[1]),
        );

  return (
    <div className={styles.root}>
      <div
        ref={setSpacerRef}
        className={styles.scrollSpacer}
        style={{ height: `${SPACER_HEIGHT_VH}vh` }}
        aria-hidden="true"
      />

      <div
        className={styles.canvasWrap}
        data-ready={sceneReady || undefined}
        aria-hidden="true"
      >
        <Canvas
          className={styles.canvas}
          // three r184 deprecated PCFSoftShadowMap (R3F's default for
          // `shadows`) and warns every frame; "percentage" = PCFShadowMap,
          // which is what PCFSoft now aliases to anyway.
          shadows={isMobile ? false : "percentage"}
          dpr={isMobile ? [1, 1.5] : [1, 2]}
          gl={{ antialias: true, alpha: false }}
          camera={{
            position: WIDE_POS,
            fov: isMobile ? 56 : 42,
            near: 0.05,
            far: 30,
          }}
          onCreated={() => setSceneReady(true)}
        >
          <color attach="background" args={["#0b0e20"]} />
          <fog attach="fog" args={["#0b0e20", 5.5, 11]} />
          <Suspense fallback={null}>
            <Room
              ideSub={ideSub}
              monSheen={monSheen}
              padSub={padSub}
              padSheen={padSheen}
              padLive={progress > T.monExit[0]}
              screensLive={!isMobile}
              onMonitor={() => goToFile(0)}
              onPad={goToCanvas}
              onJumpFile={goToFile}
            />
            <CameraRig progressRef={progressRef} reduced={reduced} isMobile={isMobile} />
            <Ambience reduced={reduced} />
          </Suspense>
        </Canvas>
      </div>
      <div className={styles.vignette} aria-hidden="true" />
      <div
        className={styles.bar}
        data-pos="top"
        style={{ transform: `scaleY(${bars})` }}
        aria-hidden="true"
      />
      <div
        className={styles.bar}
        data-pos="bottom"
        style={{ transform: `scaleY(${bars})` }}
        aria-hidden="true"
      />

      <HeroOverlay opacity={heroOpacity} onFile={goToFile} onCanvas={goToCanvas} />
      {isMobile ? (
        <MobilePanels progress={progress} ideSub={ideSub} padSub={padSub} />
      ) : null}
      <Outro t={contactT} finaleT={finaleT} reduced={reduced} onTop={() => goTo(0)} />
      <Hud
        progress={progress}
        phase={phase}
        chapter={chapter}
        onChapter={(i) => goTo(CHAPTERS[i].at)}
      />
      <Transcript />

      {finePointer && !reduced ? <Cursor /> : null}
    </div>
  );
}

/* ─────────── Mobile: room becomes the backdrop; screens become panels ───────────
   A landscape monitor inside a portrait viewport can't be both framed and
   readable, so on phones the dolly stays wide (slow push-in) and the IDE /
   canvas render as full-width DOM panels on the same scroll timeline. Same
   typing scrub, same pencil writing. */

const panelOpacity = (p: number, from: number, to: number, ramp = 0.03) =>
  Math.min(mapRange(p, from, from + ramp, 0, 1), mapRange(p, to - ramp, to, 1, 0));

function MobilePanels({
  progress,
  ideSub,
  padSub,
}: Readonly<{ progress: number; ideSub: number; padSub: number }>) {
  const ideV = panelOpacity(progress, T.monDive[0], T.monExit[1]);
  const padV = panelOpacity(progress, T.padDive[0], T.padExit[1]);

  // PadScreen is laid out in absolute px on a 380×270 design canvas, so
  // scale it to the viewport instead of reflowing it.
  const [vw, setVw] = useState(390);
  useEffect(() => {
    const read = () => setVw(globalThis.innerWidth);
    read();
    globalThis.addEventListener("resize", read);
    return () => globalThis.removeEventListener("resize", read);
  }, []);
  const padScale = Math.min(vw * 0.92, 430) / 380;

  return (
    <>
      <section
        className={styles.mobilePanel}
        style={{
          opacity: ideV,
          visibility: ideV > 0 ? "visible" : "hidden",
          transform: `translateY(${(1 - ideV) * 18}px)`,
        }}
        aria-hidden="true"
      >
        <div className={styles.mobileIdeBox}>
          <IdeScreen sub={ideSub} />
        </div>
        <p className={styles.mobileCaption}>The monitor. Where it gets built.</p>
      </section>

      <section
        className={styles.mobilePanel}
        style={{
          opacity: padV,
          visibility: padV > 0 ? "visible" : "hidden",
          transform: `translateY(${(1 - padV) * 18}px)`,
        }}
        aria-hidden="true"
      >
        <div
          className={styles.mobilePadFrame}
          style={{ width: 380 * padScale, height: 270 * padScale }}
        >
          <div
            className={styles.mobilePadBox}
            style={{ transform: `scale(${padScale})` }}
          >
            <PadScreen sub={padSub} />
          </div>
        </div>
        <p className={styles.mobileCaption}>The iPad. Where it gets planned.</p>
      </section>
    </>
  );
}

/* ─────────── Camera rig ─────────── */

const TMP_POS = new THREE.Vector3();
const TMP_LOOK = new THREE.Vector3();
const TMP_UP = new THREE.Vector3();
const TMP_A = new THREE.Vector3();
const TMP_B = new THREE.Vector3();

function lerpKey(out: THREE.Vector3, a: Vec3, b: Vec3, t: number): THREE.Vector3 {
  TMP_A.set(a[0], a[1], a[2]);
  TMP_B.set(b[0], b[1], b[2]);
  return out.copy(TMP_A).lerp(TMP_B, t);
}

/** A key's camera position, with close-ups pulled back to fit the viewport. */
function keyPos(out: THREE.Vector3, key: CamKey, monDist: number, padDist: number) {
  if (key.fit === "mon") return out.set(SCREEN.pos.x, SCREEN.pos.y, SCREEN.pos.z + monDist);
  if (key.fit === "pad") return out.set(PAD.pos.x, PAD.pos.y + padDist, PAD.pos.z);
  return out.set(key.pos[0], key.pos[1], key.pos[2]);
}

function CameraRig({
  progressRef,
  reduced,
  isMobile,
}: Readonly<{
  progressRef: RefObject<number>;
  reduced: boolean;
  isMobile: boolean;
}>) {
  // Scroll wheels deliver stepped deltas; damping the progress per-frame turns
  // those steps into a continuous glide, which is what makes the dolly feel
  // high-refresh instead of notchy.
  const smoothed = useRef(0);
  const pointer = useRef({ x: 0, y: 0 });
  useFrame((state, delta) => {
    const raw = progressRef.current ?? 0;
    let p: number;
    if (reduced) {
      p = nearestCut(raw);
      smoothed.current = p;
    } else {
      smoothed.current = THREE.MathUtils.damp(smoothed.current, raw, 4.5, delta);
      p = smoothed.current;
    }
    const time = state.clock.elapsedTime;
    // Opening move: the shot starts a little further back and settles in.
    const settle = reduced ? 0 : (1 - Math.min(1, time / 3.2)) ** 3 * (1 - mapRange(p, 0, 0.05, 0, 1));

    // Mobile: the room is a cinematic backdrop. Wide framing with a slow
    // push-in; the story panels live in the DOM instead of the screens.
    if (isMobile) {
      const sway = reduced ? 0 : Math.sin(time * 0.25) * 0.04;
      const cam = state.camera;
      cam.position.set(1.0 - p * 0.5 + sway, 1.62 + settle * 0.12, 4.0 - p * 1.1 + settle * 0.7);
      cam.up.set(0, 1, 0);
      // Under the title the camera tilts down, which lifts the desk into the
      // top of the frame, clear of the text. It levels out as the title goes.
      cam.lookAt(0, 0.5 + 0.52 * smooth(mapRange(p, 0.02, T.monDive[1], 0, 1)), -0.15);
      return;
    }

    // Solve the close-up distances for this viewport so the whole screen is
    // in frame on narrow windows too, with room left for the HUD.
    const cam = state.camera as THREE.PerspectiveCamera;
    const tanHalf = Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2);
    const aspect = state.size.width / Math.max(1, state.size.height);
    const fitDist = (w: number, h: number, margin: number) =>
      Math.max(h / (2 * tanHalf), w / (2 * tanHalf * aspect)) * margin;
    const monDist = fitDist(SCREEN.w + 0.05, SCREEN.h + 0.05, 1.16);
    const padDist = fitDist(PAD.w + 0.02, PAD.h + 0.02, 1.2);

    let i = 0;
    while (i < CAM_KEYS.length - 2 && p > CAM_KEYS[i + 1].t) i++;
    const a = CAM_KEYS[i];
    const b = CAM_KEYS[i + 1];
    const span = b.t - a.t || 1;
    const t = smooth(Math.min(1, Math.max(0, (p - a.t) / span)));

    keyPos(TMP_A, a, monDist, padDist);
    keyPos(TMP_B, b, monDist, padDist);
    TMP_POS.copy(TMP_A).lerp(TMP_B, t);
    lerpKey(TMP_LOOK, a.look, b.look, t);
    lerpKey(TMP_UP, a.up, b.up, t).normalize();

    // Handheld sway + mouse parallax, damped near the screens so the close-up
    // framing stays steady enough to read. The pointer itself is smoothed,
    // because raw mouse events arrive stepwise and would jitter the camera.
    const closeness = Math.max(
      1 - Math.abs(p - (T.ide[0] + T.ide[1]) / 2) / ((T.ide[1] - T.ide[0]) / 2 + 0.06),
      1 - Math.abs(p - (T.pad[0] + T.pad[1]) / 2) / ((T.pad[1] - T.pad[0]) / 2 + 0.06),
      0,
    );
    const steady = 1 - Math.min(1, closeness * 3);
    if (!reduced) {
      pointer.current.x = THREE.MathUtils.damp(pointer.current.x, state.pointer.x, 5, delta);
      pointer.current.y = THREE.MathUtils.damp(pointer.current.y, state.pointer.y, 5, delta);
      TMP_POS.x += (Math.sin(time * 0.31) * 0.018 + pointer.current.x * 0.06) * steady;
      TMP_POS.y += (Math.cos(time * 0.23) * 0.012 + pointer.current.y * 0.04) * steady;
      TMP_POS.z += settle * 0.7;
      TMP_POS.y += settle * 0.12;
    }

    cam.position.copy(TMP_POS);
    cam.up.copy(TMP_UP);
    cam.lookAt(TMP_LOOK);
  });
  return null;
}

/* ─────────── The room ─────────── */

function Room({
  ideSub,
  monSheen,
  padSub,
  padSheen,
  padLive,
  screensLive,
  onMonitor,
  onPad,
  onJumpFile,
}: Readonly<{
  ideSub: number;
  monSheen: number;
  padSub: number;
  padSheen: number;
  padLive: boolean;
  screensLive: boolean;
  onMonitor: () => void;
  onPad: () => void;
  onJumpFile: (index: number) => void;
}>) {
  return (
    <group>
      <StaticRoom lite={!screensLive} />
      <Monitor
        ideSub={ideSub}
        monSheen={monSheen}
        live={screensLive}
        onActivate={onMonitor}
        onJumpFile={onJumpFile}
      />
      <Ipad
        padSub={padSub}
        padSheen={padSheen}
        live={padLive && screensLive}
        onActivate={onPad}
      />
    </group>
  );
}

/* ─────────── Monitor + IDE ─────────── */

function useDeviceHover(): {
  hovered: boolean;
  handlers: {
    onPointerOver: (e: { stopPropagation: () => void }) => void;
    onPointerOut: () => void;
  };
} {
  const [hovered, setHovered] = useState(false);
  useEffect(() => {
    if (!hovered) return;
    document.body.style.cursor = "pointer";
    return () => {
      document.body.style.cursor = "";
    };
  }, [hovered]);
  return {
    hovered,
    handlers: {
      onPointerOver: (e) => {
        e.stopPropagation();
        setHovered(true);
      },
      onPointerOut: () => setHovered(false),
    },
  };
}

function Monitor({
  ideSub,
  monSheen,
  live,
  onActivate,
  onJumpFile,
}: Readonly<{
  ideSub: number;
  monSheen: number;
  live: boolean;
  onActivate: () => void;
  onJumpFile: (index: number) => void;
}>) {
  // In the wide shot the whole monitor is one click target. Once the camera
  // is inside it, the tabs and file tree take over.
  const wide = monSheen > 0.3;
  const glowRef = useRef<THREE.PointLight>(null);
  const bezelMat = useRef<THREE.MeshStandardMaterial>(null);
  const { hovered, handlers } = useDeviceHover();

  useFrame((state, delta) => {
    // Subtle screen-light flicker on the room.
    if (glowRef.current) {
      const time = state.clock.elapsedTime;
      glowRef.current.intensity =
        1.6 + Math.sin(time * 9.7) * 0.12 + Math.sin(time * 23.3) * 0.08;
    }
    // Hover: the bezel rim warms up, eased.
    if (bezelMat.current) {
      bezelMat.current.emissiveIntensity = THREE.MathUtils.damp(
        bezelMat.current.emissiveIntensity,
        hovered && wide ? 0.55 : 0,
        8,
        delta,
      );
    }
  });

  return (
    <group
      position={SCREEN.pos.toArray()}
      onClick={(e) => {
        e.stopPropagation();
        if (wide) onActivate();
      }}
      onPointerOver={wide ? handlers.onPointerOver : undefined}
      onPointerOut={handlers.onPointerOut}
    >
      {/* Bezel */}
      <RoundedBox args={[SCREEN.w + 0.024, SCREEN.h + 0.024, 0.024]} radius={0.008} smoothness={3} castShadow>
        <meshStandardMaterial
          ref={bezelMat}
          color="#0d0f1c"
          roughness={0.35}
          metalness={0.6}
          emissive="#7cc7ff"
          emissiveIntensity={0}
        />
      </RoundedBox>
      {hovered && wide ? (
        <Html
          position={[0, SCREEN.h / 2 + 0.12, 0.05]}
          center
          wrapperClass={styles.deviceTagWrap}
        >
          <span className={styles.deviceTag}>Open the IDE</span>
        </Html>
      ) : null}
      {/* Emissive screen plate (read as glow from the wide shot) */}
      <mesh position={[0, 0, 0.0165]}>
        <planeGeometry args={[SCREEN.w, SCREEN.h]} />
        <meshStandardMaterial
          color="#0d1117"
          emissive="#16314a"
          emissiveIntensity={1.4}
          roughness={0.4}
        />
      </mesh>
      {/* Screen light spilling onto the desk & person */}
      <pointLight
        ref={glowRef}
        position={[0, -0.05, 0.5]}
        intensity={1.6}
        distance={1.9}
        decay={1.8}
        color="#7cc7ff"
      />
      {/* Live IDE. The DOM face sits over the mesh and swallows pointer
          events before the raycaster sees them — so in the wide shot the
          surface itself takes the click/hover (otherwise only the bezel
          would be clickable). On mobile the screen stays an emissive glow;
          the IDE renders as a full-width panel instead. */}
      {live ? (
        <Html
          transform
          distanceFactor={(SCREEN.w * 400) / 560}
          position={[0, 0, 0.018]}
          style={{ width: 560, height: 330, pointerEvents: "none" }}
          wrapperClass={styles.screenHtml}
        >
          <div
            className={styles.screenSurface}
            style={{
              width: 560,
              height: 330,
              pointerEvents: wide ? "auto" : "none",
            }}
            onClick={wide ? onActivate : undefined}
            onMouseEnter={handlers.onPointerOver}
            onMouseLeave={handlers.onPointerOut}
          >
            <IdeScreen sub={ideSub} termWidth={92} onJump={wide ? undefined : onJumpFile} />
            <div className={styles.screenSheen} style={{ opacity: monSheen * 0.85 }} />
          </div>
        </Html>
      ) : null}
      <MonitorBody w={SCREEN.w} h={SCREEN.h} y={SCREEN.pos.y} />
    </group>
  );
}

/* ─────────── iPad + canvas ─────────── */

function Ipad({
  padSub,
  padSheen,
  live,
  onActivate,
}: Readonly<{
  padSub: number;
  padSheen: number;
  live: boolean;
  onActivate: () => void;
}>) {
  const bodyMat = useRef<THREE.MeshStandardMaterial>(null);
  const { hovered, handlers } = useDeviceHover();

  useFrame((_, delta) => {
    if (bodyMat.current) {
      bodyMat.current.emissiveIntensity = THREE.MathUtils.damp(
        bodyMat.current.emissiveIntensity,
        hovered && !live ? 0.5 : 0,
        8,
        delta,
      );
    }
  });

  return (
    <group
      position={PAD.pos.toArray()}
      rotation={[0, PAD.rotY, 0]}
      onClick={(e) => {
        e.stopPropagation();
        if (!live) onActivate();
      }}
      onPointerOver={live ? undefined : handlers.onPointerOver}
      onPointerOut={handlers.onPointerOut}
    >
      {/* Invisible hit proxy — a flat tablet seen at an angle projects to a
          sliver on screen; this fattens the click/hover target. */}
      <mesh position={[0, 0.06, 0]}>
        <boxGeometry args={[PAD.w + 0.14, 0.14, PAD.h + 0.14]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
      <RoundedBox args={[PAD.w + 0.02, 0.012, PAD.h + 0.02]} radius={0.006} castShadow>
        <meshStandardMaterial
          ref={bodyMat}
          color="#23273f"
          roughness={0.45}
          metalness={0.5}
          emissive="#ffd9a0"
          emissiveIntensity={0}
        />
      </RoundedBox>
      {/* Sleeping glass — what you see until the camera comes for it. The DOM
          canvas only mounts when the dolly is close, which also avoids the
          glancing-angle flicker CSS-3D screens have from across the room. */}
      <mesh position={[0, 0.0068, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[PAD.w, PAD.h]} />
        <meshStandardMaterial color="#0a0d1c" roughness={0.18} metalness={0.4} />
      </mesh>
      {/* Soft glow above the pad */}
      <pointLight position={[0, 0.16, 0]} intensity={0.5} distance={0.8} decay={2} color="#fff6da" />
      {live ? (
        <Html
          transform
          distanceFactor={(PAD.w * 400) / 380}
          position={[0, 0.0075, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          style={{ width: 380, height: 270, pointerEvents: "none" }}
          wrapperClass={styles.screenHtml}
        >
          <div className={styles.screenSurface} style={{ width: 380, height: 270 }}>
            <PadScreen sub={padSub} />
            <div className={styles.screenSheen} style={{ opacity: padSheen * 0.9 }} />
          </div>
        </Html>
      ) : null}
      {hovered && !live ? (
        <Html position={[0, 0.14, 0]} center wrapperClass={styles.deviceTagWrap}>
          <span className={styles.deviceTag}>Open the canvas</span>
        </Html>
      ) : null}
      {/* Apple Pencil resting beside the pad */}
      <mesh position={[PAD.w / 2 + 0.045, 0.008, 0.02]} rotation={[0, 0.18, Math.PI / 2]} castShadow>
        <cylinderGeometry args={[0.0045, 0.0045, 0.17, 12]} />
        <meshStandardMaterial color="#ececf2" roughness={0.35} />
      </mesh>
    </group>
  );
}

/* ─────────── Ambience: dust motes + steam ─────────── */

const DUST_COUNT = 70;
const DUST_BASE = (() => {
  const arr = new Float32Array(DUST_COUNT * 3);
  let s = 1357911;
  const rnd = () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
  for (let i = 0; i < DUST_COUNT; i++) {
    arr[i * 3] = 0.35 + rnd() * 1.3; // drift around the lamp light
    arr[i * 3 + 1] = 0.8 + rnd() * 1.0;
    arr[i * 3 + 2] = -0.45 + rnd() * 1.1;
  }
  return arr;
})();

/** A soft round sprite, so the motes read as dust and not as square pixels. */
function makeDustMaterial(): THREE.PointsMaterial {
  const canvas = document.createElement("canvas");
  canvas.width = 32;
  canvas.height = 32;
  const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;
  const glow = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
  glow.addColorStop(0, "rgba(255, 255, 255, 1)");
  glow.addColorStop(0.4, "rgba(255, 255, 255, 0.5)");
  glow.addColorStop(1, "rgba(255, 255, 255, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 32, 32);
  return new THREE.PointsMaterial({
    size: 0.014,
    map: new THREE.CanvasTexture(canvas),
    color: "#ffd9a0",
    transparent: true,
    opacity: 0.32,
    depthWrite: false,
  });
}

const STEAM_COUNT = 4;

function Ambience({ reduced }: Readonly<{ reduced: boolean }>) {
  const dustRef = useRef<THREE.Points>(null);
  const steamRefs = useRef<(THREE.Mesh | null)[]>([]);
  // Client-only (R3F children never render during SSR), so document is safe.
  const dustMat = useMemo(() => makeDustMaterial(), []);
  const steamMap = useMemo(() => makeGlowTexture(), []);

  useFrame((state) => {
    if (reduced) return;
    const time = state.clock.elapsedTime;

    const dust = dustRef.current;
    if (dust) {
      const attr = dust.geometry.getAttribute("position") as THREE.BufferAttribute;
      const arr = attr.array as Float32Array;
      for (let i = 0; i < DUST_COUNT; i++) {
        const bx = DUST_BASE[i * 3];
        const by = DUST_BASE[i * 3 + 1];
        const bz = DUST_BASE[i * 3 + 2];
        arr[i * 3] = bx + Math.sin(time * 0.12 + i * 1.7) * 0.06;
        arr[i * 3 + 1] = by + ((time * 0.014 + i * 0.13) % 1.0) * 0.25 - 0.125;
        arr[i * 3 + 2] = bz + Math.cos(time * 0.1 + i * 2.3) * 0.06;
      }
      attr.needsUpdate = true;
    }

    for (let i = 0; i < STEAM_COUNT; i++) {
      const wisp = steamRefs.current[i];
      if (!wisp) continue;
      const cycle = (time * 0.22 + i * 0.27) % 1;
      wisp.position.y = 0.07 + cycle * 0.2;
      wisp.scale.setScalar(0.5 + cycle * 1.1);
      const mat = wisp.material as THREE.MeshBasicMaterial;
      mat.opacity = Math.sin(cycle * Math.PI) * 0.22;
    }
  });

  return (
    <group>
      <points ref={dustRef} frustumCulled={false}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[DUST_BASE.slice(), 3]} />
        </bufferGeometry>
        <primitive object={dustMat} attach="material" />
      </points>
      {/* Steam wisps above the mug */}
      <group position={[-0.52, 0.86, 0.28]}>
        {Array.from({ length: STEAM_COUNT }, (_, i) => (
          <Billboard key={i}>
            <mesh
              ref={(node) => {
                steamRefs.current[i] = node;
              }}
            >
              <planeGeometry args={[0.07, 0.07]} />
              <meshBasicMaterial
                map={steamMap}
                color="#dce4ff"
                transparent
                opacity={0}
                depthWrite={false}
              />
            </mesh>
          </Billboard>
        ))}
      </group>
    </group>
  );
}

/* ─────────── IDE (DOM, mounted on the monitor) ─────────── */

function IdeItem({
  className,
  active,
  status,
  onClick,
  children,
}: Readonly<{
  className: string;
  active?: boolean;
  status?: "added" | "deleted";
  onClick?: () => void;
  children: React.ReactNode;
}>) {
  if (onClick) {
    return (
      <button
        type="button"
        tabIndex={-1}
        className={`${className} ${styles.ideJump}`}
        data-active={active}
        data-status={status}
        onClick={(e) => {
          e.stopPropagation();
          onClick();
        }}
      >
        {children}
      </button>
    );
  }
  return (
    <span className={className} data-active={active} data-status={status}>
      {children}
    </span>
  );
}

function IdeScreen({
  sub,
  termWidth,
  onJump,
}: Readonly<{
  sub: number;
  /** Wrap terminal output at this many chars (the 3D screen cannot reflow). */
  termWidth?: number;
  /** When set, tabs and tree entries are buttons that jump to that file. */
  onJump?: (index: number) => void;
}>) {
  const idx = Math.min(IDE_FILES.length - 1, Math.floor(sub));
  const frac = Math.min(1, Math.max(0, sub - idx));
  const entry = IDE_FILES[idx];
  const done = sub >= IDE_FILES.length;

  const total = codeCharCount(entry.code);
  const typeT = done ? 1 : mapRange(frac, 0.03, 0.74, 0, 1);
  const visibleChars = Math.floor(typeT * total);
  const termLines = entry.term.flatMap((line): TermLine[] =>
    line.kind === "out" && termWidth
      ? wrapText(line.text, termWidth).map((text) => ({ text, kind: "out" }))
      : [line],
  );
  const termT = done ? 1 : mapRange(frac, 0.78, 0.96, 0, 1);
  const termVisible = Math.ceil(termT * termLines.length);
  const jump = (i: number) => (onJump ? () => onJump(i) : undefined);

  return (
    <div className={styles.ide}>
      <div className={styles.ideTitlebar}>
        <span className={styles.light} data-c="r" />
        <span className={styles.light} data-c="y" />
        <span className={styles.light} data-c="g" />
        <span className={styles.ideTitle}>
          {entry.folder}/{entry.file}
        </span>
        <span className={styles.ideCount}>
          {idx + 1}/{IDE_FILES.length}
        </span>
      </div>
      <div className={styles.ideBody}>
        <div className={styles.ideSidebar}>
          {(["cases", "career"] as const).map((folder) => (
            <div key={folder}>
              <p className={styles.ideTreeHead}>{folder}/</p>
              {IDE_FILES.map((f, i) => {
                if (f.folder !== folder) return null;
                // How far this file's chapter has progressed (1 once passed).
                let fileFrac = 0;
                if (i < idx) fileFrac = 1;
                else if (i === idx) fileFrac = frac;

                // The InfoPhone rebuild told in the file tree: the Flutter
                // file gets deleted, two native files take its place.
                if (f.id === "infophone") {
                  return (
                    <div key={f.file}>
                      <span
                        className={styles.ideFile}
                        data-status={fileFrac > 0.02 ? "deleted" : undefined}
                      >
                        infophone.dart
                        {fileFrac > 0.02 ? (
                          <span className={styles.fileMark} data-m="d">
                            D
                          </span>
                        ) : null}
                      </span>
                      {fileFrac > 0.04 ? (
                        <IdeItem
                          className={styles.ideFile}
                          active={i === idx}
                          status="added"
                          onClick={jump(i)}
                        >
                          infophone.swift
                          <span className={styles.fileMark} data-m="a">
                            A
                          </span>
                        </IdeItem>
                      ) : null}
                      {fileFrac > 0.09 ? (
                        <span className={styles.ideFile} data-status="added">
                          infophone.kt
                          <span className={styles.fileMark} data-m="a">
                            A
                          </span>
                        </span>
                      ) : null}
                    </div>
                  );
                }
                return (
                  <IdeItem
                    key={f.file}
                    className={styles.ideFile}
                    active={i === idx}
                    onClick={jump(i)}
                  >
                    {f.file}
                  </IdeItem>
                );
              })}
            </div>
          ))}
        </div>
        <div className={styles.ideMain}>
          <div className={styles.ideTabs}>
            {IDE_FILES.map((f, i) => (
              <IdeItem
                key={f.file}
                className={styles.ideTab}
                active={i === idx}
                onClick={jump(i)}
              >
                {f.file}
              </IdeItem>
            ))}
          </div>
          <CodeBlock lines={entry.code} visibleChars={visibleChars} />
          <div className={styles.terminal}>
            {termLines.slice(0, termVisible).map((line, i) => (
              <p key={i} className={styles.termLine} data-kind={line.kind}>
                {line.text}
              </p>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function CodeBlock({
  lines,
  visibleChars,
}: Readonly<{ lines: CodeLine[]; visibleChars: number }>) {
  const total = codeCharCount(lines);
  const typing = visibleChars < total;
  // Plain loop (not a .map closure) so the budget counters stay render-local.
  const out: React.ReactNode[] = [];
  let used = 0;
  for (let li = 0; li < lines.length; li++) {
    if (typing && used >= visibleChars && li > 0) break;
    const line = lines[li];
    const rendered: React.ReactNode[] = [];
    for (let ti = 0; ti < line.length && used < visibleChars; ti++) {
      const tok = line[ti];
      const take = Math.min(tok.t.length, visibleChars - used);
      rendered.push(
        <span key={ti} className={styles[tok.c]}>
          {tok.t.slice(0, take)}
        </span>,
      );
      used += take;
    }
    const exhaustedHere = typing && used >= visibleChars;
    out.push(
      <div key={li} className={styles.codeLine}>
        <span className={styles.lineNo}>{li + 1}</span>
        {rendered}
        {exhaustedHere ? <span className={styles.caret} /> : null}
      </div>,
    );
    if (exhaustedHere) break;
  }
  // .code is a bottom-anchored viewport: once the file outgrows it, the view
  // follows the caret the way an editor does.
  return (
    <pre className={styles.code}>
      <div className={styles.codeInner}>{out}</div>
    </pre>
  );
}

/* ─────────── iPad canvas (DOM, mounted on the iPad) ─────────── */

// Quadratic bezier the pencil draws: from what is on his plate now to the
// thing he believes about it.
const ARROW = { p0: { x: 246, y: 208 }, c: { x: 314, y: 206 }, p1: { x: 302, y: 160 } };

function bezier(t: number) {
  const u = 1 - t;
  return {
    x: u * u * ARROW.p0.x + 2 * u * t * ARROW.c.x + t * t * ARROW.p1.x,
    y: u * u * ARROW.p0.y + 2 * u * t * ARROW.c.y + t * t * ARROW.p1.y,
  };
}

// Arrowhead: two short strokes swept back from the tip along the tangent.
const ARROW_HEAD = (() => {
  const angle = Math.atan2(ARROW.c.y - ARROW.p1.y, ARROW.c.x - ARROW.p1.x);
  const wing = (offset: number) =>
    `${(ARROW.p1.x + Math.cos(angle + offset) * 9).toFixed(1)} ${(ARROW.p1.y + Math.sin(angle + offset) * 9).toFixed(1)}`;
  return `M ${wing(0.5)} L ${ARROW.p1.x} ${ARROW.p1.y} L ${wing(-0.5)}`;
})();

const appear = (sub: number, from: number, span = 0.08) =>
  mapRange(sub, from, from + span, 0, 1);

// Where each sticky note sits in the 380×270 canvas (px).
const NOTE_POS = [
  { x: 14, y: 40, rot: -3 },
  { x: 118, y: 46, rot: 2.5 },
  { x: 22, y: 112, rot: 2 },
  { x: 126, y: 118, rot: -2 },
];
const QUOTE_POS = { x: 240, y: 36 };

// Character offset at which each line of the quote starts being written.
const QUOTE_STARTS = philosophy.quote.map((_, i) =>
  philosophy.quote.slice(0, i).reduce((n, l) => n + l.length, 0),
);
const QUOTE_TOTAL = philosophy.quote.reduce((n, l) => n + l.length, 0);

const PAD_NOTES = toolkit.product.slice(0, NOTE_POS.length);
const CURRENT_ROLE = experience[0];
// Only the products the current role still lists as running.
const CURRENT_PRODUCTS = (CURRENT_ROLE?.subProducts ?? []).filter((s) =>
  s.period.includes("present"),
);
const PAD_HEADING = CURRENT_ROLE
  ? `${CURRENT_ROLE.title}, ${CURRENT_ROLE.company}`
  : profile.currentRole;

function PadScreen({ sub }: Readonly<{ sub: number }>) {
  const drawT = mapRange(sub, 0.74, 0.9, 0, 1);

  // Handwriting scrub: text appears character by character as the pencil
  // "writes" it (scroll back and it un-writes).
  const write = (text: string, from: number, span = 0.07) => {
    const t = mapRange(sub, from, from + span, 0, 1);
    return text.slice(0, Math.ceil(t * text.length));
  };

  // The quote is written line by line with one continuous stroke budget.
  const quoteBudget = Math.ceil(mapRange(sub, 0.56, 0.7, 0, 1) * QUOTE_TOTAL);

  // The pencil visits whatever is currently being written, then draws the
  // arrow. CSS transitions smooth the hops between stations.
  const writers = [
    { from: 0.02, to: 0.11, x: 150, y: 26 },
    ...PAD_NOTES.map((_, i) => ({
      from: 0.22 + i * 0.08,
      to: 0.29 + i * 0.08,
      x: NOTE_POS[i].x + 58,
      y: NOTE_POS[i].y + 40,
    })),
    { from: 0.56, to: 0.7, x: QUOTE_POS.x + 70, y: QUOTE_POS.y + 60 },
  ];
  const writer = writers.find((w) => sub >= w.from && sub <= w.to);
  let pencil: { x: number; y: number; mode: "write" | "draw" } | null = null;
  if (writer) pencil = { x: writer.x, y: writer.y, mode: "write" };
  else if (drawT > 0 && drawT < 1) pencil = { ...bezier(drawT), mode: "draw" };

  return (
    <div className={styles.pad}>
      <p className={styles.padHeading} style={noteStyle(appear(sub, 0.02), -1)}>
        {write(PAD_HEADING, 0.02, 0.09)}
      </p>

      {PAD_NOTES.map((note, i) => (
        <div
          key={note.category}
          className={styles.sticky}
          data-tone={i % 4}
          style={{
            ...noteStyle(appear(sub, 0.2 + i * 0.08), NOTE_POS[i].rot),
            left: NOTE_POS[i].x,
            top: NOTE_POS[i].y,
          }}
        >
          <span className={styles.stickyHead}>{note.category}</span>
          {write(note.headline, 0.22 + i * 0.08)}
        </div>
      ))}

      <div
        className={`${styles.sticky} ${styles.stickyBig}`}
        data-tone="big"
        style={{
          ...noteStyle(appear(sub, 0.54), -2),
          left: QUOTE_POS.x,
          top: QUOTE_POS.y,
        }}
      >
        {philosophy.quote.map((line, i) => (
          <span key={line} className={styles.quoteLine}>
            {line.slice(0, Math.max(0, quoteBudget - QUOTE_STARTS[i]))}
          </span>
        ))}
      </div>

      {CURRENT_PRODUCTS.length > 0 ? (
        <div className={styles.padLane} style={noteStyle(appear(sub, 0.1), 0)}>
          <span className={styles.padLaneLabel}>on the desk now</span>
          <div className={styles.padLaneRow}>
            {CURRENT_PRODUCTS.map((p, i) => (
              <span
                key={p.product}
                className={styles.padMilestone}
                style={noteStyle(appear(sub, 0.12 + i * 0.04), 0)}
              >
                <b>{p.product}</b> {p.period}
              </span>
            ))}
          </div>
        </div>
      ) : null}

      <svg className={styles.padSvg} viewBox="0 0 380 270">
        {drawT > 0.004 ? (
          <path
            d={`M ${ARROW.p0.x} ${ARROW.p0.y} Q ${ARROW.c.x} ${ARROW.c.y} ${ARROW.p1.x} ${ARROW.p1.y}`}
            className={styles.padArrow}
            pathLength={1}
            style={{ strokeDashoffset: 1 - drawT }}
          />
        ) : null}
        {drawT > 0.96 ? <path d={ARROW_HEAD} className={styles.padArrowHead} /> : null}
      </svg>

      <div
        className={styles.pencil}
        data-writing={pencil?.mode === "write" || undefined}
        style={{
          left: pencil?.x ?? 190,
          top: pencil?.y ?? 135,
          opacity: pencil ? 1 : 0,
        }}
      />
    </div>
  );
}

function noteStyle(t: number, rot: number): React.CSSProperties {
  return {
    opacity: t,
    transform: `rotate(${rot}deg) scale(${0.86 + 0.14 * smooth(t)})`,
  };
}

/* ─────────── Overlays & HUD ─────────── */

const delay = (seconds: number) => ({ "--d": `${seconds}s` }) as React.CSSProperties;

function HeroOverlay({
  opacity,
  onFile,
  onCanvas,
}: Readonly<{
  opacity: number;
  onFile: (index: number) => void;
  onCanvas: () => void;
}>) {
  const live = opacity > 0.3;
  return (
    <header
      className={styles.hero}
      style={{ opacity, visibility: opacity > 0 ? "visible" : "hidden" }}
    >
      <div
        className={styles.heroInner}
        style={{
          pointerEvents: live ? "auto" : "none",
          transform: `translateY(${(1 - opacity) * -28}px)`,
        }}
      >
        <p className={styles.heroEyebrow} style={delay(0.15)}>
          <span className={styles.statusDot} data-signal={profile.availability.signal} />
          {profile.availability.message}
          <span className={styles.heroLoc}>
            <span className={styles.heroSep}>/</span>
            {profile.location}
          </span>
        </p>
        <h1 className={styles.heroName}>
          {profile.name.split(" ").map((word, wi) => (
            <span key={word} className={styles.heroWord}>
              <span className={styles.heroWordInner} style={delay(0.3 + wi * 0.12)}>
                {word}
              </span>{" "}
            </span>
          ))}
        </h1>
        <p className={styles.heroTagline} style={delay(0.6)}>
          {profile.tagline}
        </p>
        <p className={styles.heroRole} style={delay(0.72)}>
          {profile.currentRole}
        </p>
        <p className={styles.heroIntro} style={delay(0.84)}>
          {profile.intro}
        </p>
        <nav className={styles.heroJump} style={delay(1)} aria-label="Jump to a screen">
          <span className={styles.heroJumpLabel}>On the monitor</span>
          {IDE_FILES.map((f, i) => (
            <button
              key={f.id}
              type="button"
              className={styles.chip}
              tabIndex={live ? 0 : -1}
              onClick={() => onFile(i)}
            >
              <span className={styles.chipNo}>{String(i + 1).padStart(2, "0")}</span>
              {f.label}
            </button>
          ))}
          <span className={styles.heroJumpLabel}>On the iPad</span>
          <button
            type="button"
            className={styles.chip}
            tabIndex={live ? 0 : -1}
            onClick={onCanvas}
          >
            <span className={styles.chipNo}>
              {String(IDE_FILES.length + 1).padStart(2, "0")}
            </span>
            Product notes
          </button>
        </nav>
        <p className={styles.heroHint} style={delay(1.3)}>
          <span className={styles.heroHintLine} />
          Scroll to move the camera
        </p>
      </div>
    </header>
  );
}

/* ─────────── Viewfinder cursor (you're operating the camera) ─────────── */

function Cursor() {
  const dotRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const pos = { x: -100, y: -100 };
    const frame = { x: -100, y: -100 };
    let hover = false;
    let visible = false;
    let raf = 0;

    const onMove = (e: MouseEvent) => {
      pos.x = e.clientX;
      pos.y = e.clientY;
      visible = true;
    };
    const onOver = (e: MouseEvent) => {
      hover =
        (e.target instanceof Element && e.target.closest("a, button") !== null) ||
        document.body.style.cursor === "pointer";
    };
    const onLeave = () => {
      visible = false;
    };

    const tick = () => {
      // The devices set body cursor via R3F hover — fold that in.
      const deviceHover = document.body.style.cursor === "pointer";
      frame.x += (pos.x - frame.x) * 0.18;
      frame.y += (pos.y - frame.y) * 0.18;
      if (dotRef.current) {
        dotRef.current.style.opacity = visible ? "1" : "0";
        dotRef.current.style.transform = `translate3d(${pos.x}px, ${pos.y}px, 0) translate(-50%, -50%)`;
      }
      if (frameRef.current) {
        frameRef.current.style.opacity = visible ? "1" : "0";
        frameRef.current.style.transform = `translate3d(${frame.x}px, ${frame.y}px, 0) translate(-50%, -50%) scale(${hover || deviceHover ? 1.7 : 1})`;
        frameRef.current.dataset.hover = hover || deviceHover ? "true" : "false";
      }
      raf = requestAnimationFrame(tick);
    };

    globalThis.addEventListener("mousemove", onMove, { passive: true });
    document.addEventListener("mouseover", onOver);
    document.documentElement.addEventListener("mouseleave", onLeave);
    raf = requestAnimationFrame(tick);
    return () => {
      globalThis.removeEventListener("mousemove", onMove);
      document.removeEventListener("mouseover", onOver);
      document.documentElement.removeEventListener("mouseleave", onLeave);
      cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <>
      <div ref={frameRef} className={styles.cursorFrame} aria-hidden="true">
        <span className={styles.cornerTL} />
        <span className={styles.cornerTR} />
        <span className={styles.cornerBL} />
        <span className={styles.cornerBR} />
      </div>
      <div ref={dotRef} className={styles.cursorDot} aria-hidden="true" />
    </>
  );
}

/* ─────────── Outro: contact card, then the name set large ─────────── */

const SOCIAL_LINKS = [
  { label: "LinkedIn", href: profile.socials.linkedin },
  { label: "GitHub", href: profile.socials.github },
  { label: "pub.dev", href: profile.socials.pubdev },
  { label: "X", href: profile.socials.x },
];

const NAME_WORDS = profile.name.split(" ");
const NAME_WORD_STARTS = NAME_WORDS.map((_, i) =>
  NAME_WORDS.slice(0, i).reduce((n, w) => n + w.length, 0),
);
const NAME_LETTERS = NAME_WORDS.reduce((n, w) => n + w.length, 0);

function Outro({
  t,
  finaleT,
  reduced,
  onTop,
}: Readonly<{ t: number; finaleT: number; reduced: boolean; onTop: () => void }>) {
  const live = t > 0.5;

  return (
    <footer
      className={styles.outro}
      style={{ opacity: t, visibility: t > 0 ? "visible" : "hidden" }}
    >
      <div
        className={styles.contact}
        style={{
          pointerEvents: live ? "auto" : "none",
          transform: `translateY(${(1 - t) * 28}px) scale(${0.97 + 0.03 * t})`,
        }}
      >
        <p className={styles.contactEyebrow}>
          <span className={styles.statusDot} data-signal={profile.availability.signal} />
          {profile.availability.message}
        </p>
        <h2 className={styles.contactTitle}>
          Built on one screen. Planned on the other.
        </h2>
        <p className={styles.contactBody}>{profile.currentRole}</p>
        <a
          className={styles.contactEmail}
          href={`mailto:${profile.email}`}
          tabIndex={live ? 0 : -1}
        >
          {profile.email}
        </a>
        <ul className={styles.contactSocials}>
          {SOCIAL_LINKS.map((link) => (
            <li key={link.label}>
              <a
                className={styles.socialLink}
                href={link.href}
                target="_blank"
                rel="noreferrer"
                tabIndex={live ? 0 : -1}
              >
                {link.label}
              </a>
            </li>
          ))}
        </ul>
      </div>

      <div className={styles.finale} style={{ opacity: mapRange(finaleT, 0, 0.25, 0, 1) }}>
        <div className={styles.finaleMeta}>
          <span>{profile.location}</span>
          <button
            type="button"
            className={styles.topLink}
            style={{ pointerEvents: live ? "auto" : "none" }}
            tabIndex={live ? 0 : -1}
            onClick={onTop}
          >
            Back to the desk
          </button>
        </div>
        <p className={styles.bigName} aria-hidden="true">
          {NAME_WORDS.map((word, wi) => (
            <span key={word} className={styles.bigWord}>
              {[...word].map((letter, li) => {
                const start = ((NAME_WORD_STARTS[wi] + li) / NAME_LETTERS) * 0.55;
                const lt = smooth(mapRange(finaleT, start, start + 0.42, 0, 1));
                return (
                  <span
                    key={li}
                    className={styles.bigLetter}
                    style={
                      reduced
                        ? { opacity: finaleT }
                        : {
                            transform: `translateY(${(1 - lt) * 108}%) rotate(${(1 - lt) * 7}deg)`,
                          }
                    }
                  >
                    {letter}
                  </span>
                );
              })}
            </span>
          ))}
        </p>
      </div>
    </footer>
  );
}

function Hud({
  progress,
  phase,
  chapter,
  onChapter,
}: Readonly<{
  progress: number;
  phase: string;
  chapter: number;
  onChapter: (index: number) => void;
}>) {
  return (
    <>
      <div
        className={styles.progressHairline}
        style={{ transform: `scaleX(${progress})` }}
        aria-hidden="true"
      />
      <div className={styles.hudScrim} data-pos="top" aria-hidden="true" />
      <div className={styles.hudScrim} data-pos="bottom" aria-hidden="true" />
      <div className={styles.brandTag} data-tucked={chapter === 0 || undefined}>
        <span className={styles.brandName}>{profile.name}</span>
      </div>
      <nav className={styles.chapters} aria-label="Chapters">
        {CHAPTERS.map((c, i) => (
          <button
            key={c.id}
            type="button"
            className={styles.chapter}
            data-active={i === chapter}
            aria-current={i === chapter ? "step" : undefined}
            onClick={() => onChapter(i)}
          >
            <span className={styles.chapterNo}>{String(i + 1).padStart(2, "0")}</span>
            {c.label}
          </button>
        ))}
      </nav>
      <p className={styles.phaseTag} aria-live="polite">
        <span key={phase} className={styles.phaseText}>
          {phase}
        </span>
      </p>
    </>
  );
}

/* ─────────── Transcript ───────────
   The two screens are pixels inside an aria-hidden canvas. This is the same
   content as plain markup for screen readers and crawlers. */

function Transcript() {
  return (
    <section className={styles.srOnly} aria-label="Case studies and experience">
      <h2>Case studies</h2>
      <ul>
        {cases.map((c) => (
          <li key={c.id}>
            <h3>{c.title}</h3>
            <p>{c.summary}</p>
            <p>{c.meta.status}</p>
          </li>
        ))}
      </ul>
      <h2>Experience</h2>
      <ul>
        {experience.map((role) => (
          <li key={`${role.company}:${role.period}`}>
            <h3>
              {role.title}, {role.company} ({role.period})
            </h3>
            <p>{role.description}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
