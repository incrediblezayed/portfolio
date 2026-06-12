"use client";

import { cases, philosophy, profile, toolkit } from "@/content";
import { readCanonical, readOptionCanonical } from "@/lib/caseVoice";
import type { Case } from "@/lib/types";
import {
  mapRange,
  useMediaQuery,
  useScrollProgress,
} from "@/lib/useScrollProgress";
import { Billboard, ContactShadows, Html, RoundedBox } from "@react-three/drei";
import { Canvas, useFrame } from "@react-three/fiber";
import type { RefObject } from "react";
import {
  Suspense,
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import * as THREE from "three";
import styles from "./Desk.module.css";

/**
 * The Desk — one continuous camera shot through a real 3D room.
 *
 * Wide: a programmer's desk at night — lamp light, mug steam, dust motes,
 * a silhouette typing. Scroll dollies the camera over the shoulder *into the
 * monitor*, where an IDE types each case study out as code (scrub-driven —
 * scrolling back untypes it). The camera then pulls out, banks, and dives
 * into the iPad lying on the desk, where the same person plans product on a
 * canvas: sticky notes, an Apple Pencil drawing arrows. Final pull-back:
 * one desk, both screens, say hi.
 *
 * Engineer → PM, told through the devices the work happens on.
 */

/* ─────────── Scroll choreography ─────────── */

const T = {
  heroFade: [0.04, 0.095] as const,
  monDive: [0.1, 0.18] as const,
  ide: [0.19, 0.55] as const,
  monExit: [0.56, 0.635] as const,
  padDive: [0.645, 0.71] as const,
  pad: [0.715, 0.9] as const,
  padExit: [0.905, 0.965] as const,
  contact: [0.93, 0.985] as const,
};

const SPACER_HEIGHT_VH = 1000;

const smooth = (t: number) => t * t * (3 - 2 * t);

/* ─────────── World layout (metres) ─────────── */

// Monitor screen: 0.64 × 0.38 plane facing +z.
const SCREEN = { pos: new THREE.Vector3(0, 1.18, -0.28), w: 0.64, h: 0.38 };
// iPad lies flat on the desk, swivelled about Y.
const PAD = { pos: new THREE.Vector3(0.74, 0.768, 0.2), w: 0.3, h: 0.22, rotY: -0.32 };
// The pad content's "up" (top edge direction) in world space — used as the
// camera's up vector when looking straight down at it.
const PAD_UP = new THREE.Vector3(
  -Math.sin(PAD.rotY),
  0,
  -Math.cos(PAD.rotY),
).normalize();

interface CamKey {
  t: number;
  pos: [number, number, number];
  look: [number, number, number];
  up: [number, number, number];
}

const Y_UP: [number, number, number] = [0, 1, 0];
const PAD_CAM_POS: [number, number, number] = [
  PAD.pos.x,
  PAD.pos.y + 0.34,
  PAD.pos.z,
];
const PAD_LOOK: [number, number, number] = [PAD.pos.x, PAD.pos.y, PAD.pos.z];
const PAD_UP_ARR: [number, number, number] = [PAD_UP.x, PAD_UP.y, PAD_UP.z];

const CAM_KEYS: CamKey[] = [
  { t: 0, pos: [1.75, 1.55, 2.7], look: [0, 1.05, -0.1], up: Y_UP },
  { t: T.monDive[0], pos: [1.75, 1.55, 2.7], look: [0, 1.05, -0.1], up: Y_UP },
  { t: T.monDive[1], pos: [0, 1.18, 0.36], look: [0, 1.18, -0.28], up: Y_UP },
  { t: T.monExit[0], pos: [0, 1.18, 0.36], look: [0, 1.18, -0.28], up: Y_UP },
  { t: T.monExit[1], pos: [1.3, 1.55, 2.1], look: [0.35, 0.95, 0], up: Y_UP },
  { t: T.padDive[1], pos: PAD_CAM_POS, look: PAD_LOOK, up: PAD_UP_ARR },
  { t: T.padExit[0], pos: PAD_CAM_POS, look: PAD_LOOK, up: PAD_UP_ARR },
  { t: 1, pos: [-1.7, 1.6, 2.55], look: [0, 1.0, -0.05], up: Y_UP },
];

/* ─────────── Case → code (typed out in the IDE) ─────────── */

interface Tok {
  t: string;
  c: "kw" | "pl" | "op" | "str" | "strSel" | "cmt" | "fn";
}
type CodeLine = Tok[];

const truncate = (s: string, n: number) =>
  s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s;

/** Clamp to whole sentences within a budget — no mid-word "…" cuts. */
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

// Real syntax per language: Swift is `let` + double quotes + `try await`
// and no semicolons; Dart is `final` + single quotes + semicolons; TS is
// `const` + double quotes.
const LANG_SYNTAX: Record<
  Lang,
  {
    decl: string;
    q: string;
    semi: string;
    indent: string;
    docMark: string;
    shipLead: Tok[];
  }
> = {
  swift: {
    decl: "let",
    q: '"',
    semi: "",
    indent: "    ",
    docMark: "///",
    shipLead: [
      { t: "try", c: "kw" },
      { t: " ", c: "pl" },
      { t: "await", c: "kw" },
    ],
  },
  dart: {
    decl: "final",
    q: "'",
    semi: ";",
    indent: "  ",
    docMark: "///",
    shipLead: [{ t: "await", c: "kw" }],
  },
  ts: {
    decl: "const",
    q: '"',
    semi: ";",
    indent: "  ",
    docMark: "//",
    shipLead: [{ t: "await", c: "kw" }],
  },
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

function buildCode(c: Case, lang: Lang): CodeLine[] {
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
        t: `${syn.docMark} ${String(c.number).padStart(2, "0")} · ${c.title} — ${c.meta.year}`,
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
    if (option.selected) line.push({ t: "  // ← the bet", c: "cmt" });
    lines.push(line);
  }
  lines.push(
    [{ t: `]${syn.semi}`, c: "op" }],
    [
      ...syn.shipLead,
      { t: " ship", c: "fn" },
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

function termLinesFor(c: Case, lang: Lang): string[] {
  const metrics = (c.outcome.metrics ?? []).slice(0, 3);
  const runCmd: Record<Lang, string> = {
    swift: `$ swift test --filter ${c.id}`,
    dart: `$ flutter test test/${c.id}_test.dart`,
    ts: `$ npx vitest run ${c.id}`,
  };
  return [
    runCmd[lang],
    ...metrics.map((m) => `  ✓ ${m.label} → ${m.value}`),
    `  done · ${c.meta.duration}`,
  ];
}

const CASE_FILES = cases.map((c) => {
  const lang = langFor(c);
  return {
    case: c,
    file: `${c.id}.${LANG_EXT[lang]}`,
    code: buildCode(c, lang),
    term: termLinesFor(c, lang),
  };
});

const codeCharCount = (lines: CodeLine[]) =>
  lines.reduce((n, l) => n + l.reduce((m, tok) => m + tok.t.length, 0), 0);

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

  const spacerEl = useRef<HTMLDivElement | null>(null);
  const setSpacerRef = useCallback(
    (node: HTMLDivElement | null) => {
      scrollRef(node);
      spacerEl.current = node;
    },
    [scrollRef],
  );

  // Click a device → ride the dolly to its chapter.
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

  const heroOpacity = 1 - mapRange(progress, T.heroFade[0], T.heroFade[1], 0, 1);
  const ideSub = reduced
    ? CASE_FILES.length
    : mapRange(progress, T.ide[0], T.ide[1], 0, CASE_FILES.length);
  const monSheen = 1 - mapRange(progress, T.monDive[0], T.monDive[1] - 0.02, 0, 1);
  const padSub = reduced ? 1 : mapRange(progress, T.pad[0], T.pad[1], 0, 1);
  const padSheen = 1 - mapRange(progress, T.padDive[0], T.padDive[1] - 0.01, 0, 1);
  const contactT = mapRange(progress, T.contact[0], T.contact[1], 0, 1);
  const phase = phaseFor(progress);

  return (
    <div className={styles.root}>
      <div
        ref={setSpacerRef}
        className={styles.scrollSpacer}
        style={{ height: `${SPACER_HEIGHT_VH}vh` }}
        aria-hidden="true"
      />

      <div className={styles.canvasWrap} aria-hidden="true">
        <Canvas
          className={styles.canvas}
          // three r184 deprecated PCFSoftShadowMap (R3F's default for
          // `shadows`) and warns every frame; "percentage" = PCFShadowMap,
          // which is what PCFSoft now aliases to anyway.
          shadows={isMobile ? false : "percentage"}
          dpr={isMobile ? [1, 1.5] : [1, 2]}
          gl={{ antialias: true, alpha: false }}
          camera={{
            position: [1.75, 1.55, 2.7],
            fov: isMobile ? 56 : 42,
            near: 0.05,
            far: 30,
          }}
        >
          <color attach="background" args={["#0b0e20"]} />
          <fog attach="fog" args={["#0b0e20", 5.5, 11]} />
          <Suspense fallback={null}>
            <Room
              ideSub={ideSub}
              monSheen={monSheen}
              padSub={padSub}
              padSheen={padSheen}
              padLive={progress > 0.6}
              screensLive={!isMobile}
              onMonitor={() => goTo(0.215)}
              onPad={() => goTo(0.73)}
            />
            <CameraRig progressRef={progressRef} reduced={reduced} isMobile={isMobile} />
            <Ambience reduced={reduced} />
          </Suspense>
        </Canvas>
      </div>

      <HeroOverlay opacity={heroOpacity} />
      {isMobile ? (
        <MobilePanels progress={progress} ideSub={ideSub} padSub={padSub} />
      ) : null}
      <ContactOverlay t={contactT} />
      <Hud progress={progress} phase={phase} />

      {finePointer && !reduced ? <Cursor /> : null}
    </div>
  );
}

/* ─────────── Mobile: room becomes the backdrop; screens become panels ───────────
   A landscape monitor inside a portrait viewport can't be both framed and
   readable, so on phones the dolly stays wide (slow push-in) and the IDE /
   canvas render as full-width DOM panels on the same scroll timeline — same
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

  // PadScreen is laid out in absolute px on a 380×270 design canvas —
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
        style={{ opacity: ideV, visibility: ideV > 0 ? "visible" : "hidden" }}
        aria-hidden={ideV === 0}
      >
        <div className={styles.mobileIdeBox}>
          <IdeScreen sub={ideSub} />
        </div>
        <p className={styles.mobileCaption}>the IDE — where it&apos;s built</p>
      </section>

      <section
        className={styles.mobilePanel}
        style={{ opacity: padV, visibility: padV > 0 ? "visible" : "hidden" }}
        aria-hidden={padV === 0}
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
        <p className={styles.mobileCaption}>the canvas — where it&apos;s planned</p>
      </section>
    </>
  );
}

function phaseFor(progress: number): string {
  if (progress < T.monDive[0]) return "the desk";
  if (progress < T.monExit[1]) return "the IDE — where it's built";
  if (progress < T.padExit[0]) return "the canvas — where it's planned";
  return "say hi";
}

/** Snap progress to the nearest held framing for prefers-reduced-motion. */
function nearestCut(p: number): number {
  if (p < (T.monDive[0] + T.monDive[1]) / 2) return 0;
  if (p < (T.monExit[0] + T.monExit[1]) / 2) return (T.ide[0] + T.ide[1]) / 2;
  if (p < (T.padExit[0] + T.padExit[1]) / 2) return (T.pad[0] + T.pad[1]) / 2;
  return 1;
}

/* ─────────── Camera rig ─────────── */

const TMP_POS = new THREE.Vector3();
const TMP_LOOK = new THREE.Vector3();
const TMP_UP = new THREE.Vector3();
const TMP_A = new THREE.Vector3();
const TMP_B = new THREE.Vector3();

function lerpKey(
  out: THREE.Vector3,
  a: [number, number, number],
  b: [number, number, number],
  t: number,
): THREE.Vector3 {
  TMP_A.set(a[0], a[1], a[2]);
  TMP_B.set(b[0], b[1], b[2]);
  return out.copy(TMP_A).lerp(TMP_B, t);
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
  // those steps into a continuous glide — this is what makes the dolly feel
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

    // Mobile: the room is a cinematic backdrop — wide framing with a slow
    // push-in; the story panels live in the DOM instead of the screens.
    if (isMobile) {
      const time = state.clock.elapsedTime;
      const sway = reduced ? 0 : Math.sin(time * 0.25) * 0.04;
      const cam = state.camera;
      cam.position.set(1.0 - p * 0.5 + sway, 1.62, 4.0 - p * 1.1);
      cam.up.set(0, 1, 0);
      cam.lookAt(0, 1.02, -0.15);
      return;
    }

    let i = 0;
    while (i < CAM_KEYS.length - 2 && p > CAM_KEYS[i + 1].t) i++;
    const a = CAM_KEYS[i];
    const b = CAM_KEYS[i + 1];
    const span = b.t - a.t || 1;
    const t = smooth(Math.min(1, Math.max(0, (p - a.t) / span)));

    lerpKey(TMP_POS, a.pos, b.pos, t);
    lerpKey(TMP_LOOK, a.look, b.look, t);
    lerpKey(TMP_UP, a.up, b.up, t).normalize();

    // Handheld sway + mouse parallax, damped near the screens so the close-up
    // framing stays steady enough to read. The pointer itself is smoothed —
    // raw mouse events arrive stepwise and would jitter the camera.
    const closeness = Math.max(
      1 - Math.abs(p - (T.ide[0] + T.ide[1]) / 2) / 0.3,
      1 - Math.abs(p - (T.pad[0] + T.pad[1]) / 2) / 0.25,
      0,
    );
    const steady = 1 - 0.82 * Math.min(1, closeness);
    if (!reduced) {
      const time = state.clock.elapsedTime;
      pointer.current.x = THREE.MathUtils.damp(
        pointer.current.x,
        state.pointer.x,
        5,
        delta,
      );
      pointer.current.y = THREE.MathUtils.damp(
        pointer.current.y,
        state.pointer.y,
        5,
        delta,
      );
      TMP_POS.x += (Math.sin(time * 0.31) * 0.018 + pointer.current.x * 0.05) * steady;
      TMP_POS.y += (Math.cos(time * 0.23) * 0.012 + pointer.current.y * 0.035) * steady;
    }

    const cam = state.camera;
    cam.position.copy(TMP_POS);
    cam.up.copy(TMP_UP);
    cam.lookAt(TMP_LOOK);
  });
  return null;
}

/* ─────────── Materials shared with the frame loop ─────────── */

const PERSON_MAT = new THREE.MeshStandardMaterial({
  color: "#11152c",
  roughness: 0.9,
  transparent: true,
});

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
}: Readonly<{
  ideSub: number;
  monSheen: number;
  padSub: number;
  padSheen: number;
  padLive: boolean;
  screensLive: boolean;
  onMonitor: () => void;
  onPad: () => void;
}>) {
  return (
    <group>
      <StaticRoom />
      <Monitor
        ideSub={ideSub}
        monSheen={monSheen}
        live={screensLive}
        onActivate={onMonitor}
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

// Everything that doesn't depend on scroll progress — memoised so the
// per-scroll-tick re-render only reconciles the two screens, not the room.
const StaticRoom = memo(function StaticRoom() {
  return (
    <group>
      <Lights />
      <Architecture />
      <DeskFurniture />
      <Person />
      <Props />
      <ContactShadows
        position={[0, 0.005, 0.4]}
        opacity={0.55}
        scale={6}
        blur={2.4}
        far={1.6}
        resolution={256}
        frames={1}
      />
    </group>
  );
});

function Lights() {
  return (
    <>
      <ambientLight intensity={0.16} color="#9db4ff" />
      <hemisphereLight args={["#36406e", "#0a0c18", 0.5]} />
      {/* Lamp — the warm key light */}
      <spotLight
        position={[1.05, 1.62, -0.18]}
        angle={0.85}
        penumbra={0.6}
        intensity={26}
        distance={6}
        decay={1.6}
        color="#ffb454"
        castShadow
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
        shadow-bias={-0.0004}
        target-position={[0, 0.75, 0.2]}
      />
      {/* Cool moonlight from the window */}
      <directionalLight position={[-2.4, 2.4, 0.6]} intensity={0.5} color="#5a74d8" />
    </>
  );
}

function Architecture() {
  return (
    <group>
      {/* Floor */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[9, 9]} />
        <meshStandardMaterial color="#101327" roughness={0.95} />
      </mesh>
      {/* Rug */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.004, 0.7]} receiveShadow>
        <circleGeometry args={[1.5, 40]} />
        <meshStandardMaterial color="#1a1f3d" roughness={1} />
      </mesh>
      {/* Back wall */}
      <mesh position={[0, 1.7, -1.65]} receiveShadow>
        <planeGeometry args={[11, 4.4]} />
        <meshStandardMaterial color="#161b36" roughness={0.98} />
      </mesh>
      {/* Left wall */}
      <mesh position={[-2.6, 1.7, 1.6]} rotation={[0, Math.PI / 2, 0]} receiveShadow>
        <planeGeometry args={[8, 4.4]} />
        <meshStandardMaterial color="#131730" roughness={0.98} />
      </mesh>
      {/* Right wall */}
      <mesh position={[2.9, 1.7, 1.6]} rotation={[0, -Math.PI / 2, 0]} receiveShadow>
        <planeGeometry args={[8, 4.4]} />
        <meshStandardMaterial color="#11152c" roughness={0.98} />
      </mesh>
      {/* Ceiling */}
      <mesh position={[0, 3.4, 0.8]} rotation={[Math.PI / 2, 0, 0]}>
        <planeGeometry args={[11, 9]} />
        <meshStandardMaterial color="#0d1126" roughness={1} />
      </mesh>
      {/* Wall behind the camera — closes the box at the widest angles */}
      <mesh position={[0, 1.7, 4.2]} rotation={[0, Math.PI, 0]}>
        <planeGeometry args={[11, 4.4]} />
        <meshStandardMaterial color="#10142a" roughness={1} />
      </mesh>

      <Window />
      <Shelf />
      <Poster />
    </group>
  );
}

/** A quiet framed print on the back wall — fills the space behind the lamp. */
function Poster() {
  return (
    <group position={[0.85, 1.95, -1.63]}>
      <mesh castShadow>
        <boxGeometry args={[0.46, 0.62, 0.025]} />
        <meshStandardMaterial color="#21284a" roughness={0.7} />
      </mesh>
      <mesh position={[0, 0, 0.015]}>
        <planeGeometry args={[0.4, 0.56]} />
        <meshStandardMaterial color="#0e1330" roughness={0.9} />
      </mesh>
      {/* Minimal print: a small moon over a line — echoes the worldline */}
      <mesh position={[0.08, 0.14, 0.02]}>
        <circleGeometry args={[0.045, 24]} />
        <meshBasicMaterial color="#cfa86a" />
      </mesh>
      <mesh position={[0, -0.08, 0.02]}>
        <planeGeometry args={[0.3, 0.006]} />
        <meshBasicMaterial color="#5a6aa8" />
      </mesh>
    </group>
  );
}

/**
 * The night outside, baked into one canvas texture: sky gradient, stars,
 * a haloed moon and a sleeping city skyline with a few lit windows. One
 * texture, one draw call — and it reads as *outside* instead of a black
 * hole in the wall.
 */
function makeSkyTexture(): THREE.CanvasTexture {
  const W = 256;
  const H = 224;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;

  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, "#070d2a");
  sky.addColorStop(0.55, "#101b44");
  sky.addColorStop(0.85, "#1c2b5e");
  sky.addColorStop(1, "#2c3c70");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);

  // Stars (seeded)
  let s = 424242;
  const rnd = () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
  for (let i = 0; i < 90; i++) {
    const x = rnd() * W;
    const y = rnd() * H * 0.72;
    const r = rnd() < 0.85 ? 0.7 : 1.4;
    ctx.fillStyle = `rgba(207, 216, 255, ${0.35 + rnd() * 0.65})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Moon with halo
  const mx = W * 0.68;
  const my = H * 0.24;
  const halo = ctx.createRadialGradient(mx, my, 4, mx, my, 46);
  halo.addColorStop(0, "rgba(244, 240, 226, 0.85)");
  halo.addColorStop(0.3, "rgba(220, 226, 255, 0.22)");
  halo.addColorStop(1, "rgba(220, 226, 255, 0)");
  ctx.fillStyle = halo;
  ctx.fillRect(mx - 50, my - 50, 100, 100);
  ctx.fillStyle = "#f4f0e2";
  ctx.beginPath();
  ctx.arc(mx, my, 13, 0, Math.PI * 2);
  ctx.fill();
  // Crescent shading
  ctx.fillStyle = "rgba(20, 28, 64, 0.55)";
  ctx.beginPath();
  ctx.arc(mx - 6, my - 3, 11, 0, Math.PI * 2);
  ctx.fill();

  // City skyline, asleep
  ctx.fillStyle = "#0a0f26";
  let x = 0;
  while (x < W) {
    const bw = 14 + rnd() * 26;
    const bh = 16 + rnd() * 34;
    ctx.fillRect(x, H - bh, bw, bh);
    // a few windows still lit
    for (let k = 0; k < 4; k++) {
      if (rnd() < 0.3) {
        ctx.fillStyle = "rgba(255, 190, 110, 0.75)";
        ctx.fillRect(x + 3 + rnd() * (bw - 6), H - bh + 3 + rnd() * (bh - 8), 2, 3);
        ctx.fillStyle = "#0a0f26";
      }
    }
    x += bw + 2;
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function Window() {
  // Client-only (R3F children never render during SSR), so document is safe.
  const skyMap = useMemo(() => makeSkyTexture(), []);

  return (
    <group position={[-1.05, 1.78, -1.63]}>
      {/* The night outside */}
      <mesh>
        <planeGeometry args={[1.1, 0.92]} />
        <meshBasicMaterial map={skyMap} toneMapped={false} />
      </mesh>
      {/* Inner glass sheen */}
      <mesh position={[0, 0, 0.006]}>
        <planeGeometry args={[1.1, 0.92]} />
        <meshStandardMaterial
          color="#9db4ff"
          transparent
          opacity={0.05}
          roughness={0.15}
          metalness={0.1}
        />
      </mesh>
      {/* Frame + sill */}
      {[
        { p: [0, 0.475, 0.03] as const, s: [1.22, 0.07, 0.07] as const },
        { p: [-0.575, 0, 0.03] as const, s: [0.07, 1.02, 0.07] as const },
        { p: [0.575, 0, 0.03] as const, s: [0.07, 1.02, 0.07] as const },
        { p: [0, 0, 0.02] as const, s: [0.04, 0.94, 0.05] as const },
        { p: [0, 0, 0.02] as const, s: [1.12, 0.04, 0.05] as const },
      ].map((bar, i) => (
        <mesh key={i} position={[bar.p[0], bar.p[1], bar.p[2]]} castShadow>
          <boxGeometry args={[bar.s[0], bar.s[1], bar.s[2]]} />
          <meshStandardMaterial color="#283156" roughness={0.7} />
        </mesh>
      ))}
      <mesh position={[0, -0.49, 0.05]} castShadow>
        <boxGeometry args={[1.26, 0.045, 0.12]} />
        <meshStandardMaterial color="#2e3760" roughness={0.7} />
      </mesh>
      {/* Moonlight spilling in around the window */}
      <pointLight position={[0, 0, 0.4]} intensity={0.7} distance={2.2} decay={2} color="#7d92e8" />
    </group>
  );
}

function Shelf() {
  const books = [
    { x: -0.16, h: 0.16, c: "#7a4a3b" },
    { x: -0.08, h: 0.2, c: "#3b5e7a" },
    { x: 0, h: 0.15, c: "#867242" },
    { x: 0.08, h: 0.19, c: "#4c4468" },
    { x: 0.16, h: 0.17, c: "#6e3a52" },
  ];
  return (
    <group position={[1.25, 2.05, -1.58]}>
      <mesh castShadow>
        <boxGeometry args={[0.6, 0.025, 0.16]} />
        <meshStandardMaterial color="#2a2138" roughness={0.85} />
      </mesh>
      {books.map((b) => (
        <mesh key={b.x} position={[b.x, 0.0125 + b.h / 2, 0]} castShadow>
          <boxGeometry args={[0.05, b.h, 0.12]} />
          <meshStandardMaterial color={b.c} roughness={0.9} />
        </mesh>
      ))}
    </group>
  );
}

function DeskFurniture() {
  return (
    <group>
      {/* Desktop */}
      <mesh position={[0, 0.74, 0]} castShadow receiveShadow>
        <boxGeometry args={[2.3, 0.045, 0.95]} />
        <meshStandardMaterial color="#5b4332" roughness={0.65} />
      </mesh>
      {/* Legs */}
      {[
        [-1.08, -0.42],
        [1.08, -0.42],
        [-1.08, 0.42],
        [1.08, 0.42],
      ].map(([x, z]) => (
        <mesh key={`${x}:${z}`} position={[x, 0.36, z]} castShadow>
          <boxGeometry args={[0.06, 0.72, 0.06]} />
          <meshStandardMaterial color="#2c2118" roughness={0.8} />
        </mesh>
      ))}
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
}: Readonly<{
  ideSub: number;
  monSheen: number;
  live: boolean;
  onActivate: () => void;
}>) {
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
        hovered ? 0.55 : 0,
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
        onActivate();
      }}
      onPointerOver={handlers.onPointerOver}
      onPointerOut={handlers.onPointerOut}
    >
      {/* Bezel */}
      <RoundedBox args={[SCREEN.w + 0.05, SCREEN.h + 0.05, 0.03]} radius={0.012} castShadow>
        <meshStandardMaterial
          ref={bezelMat}
          color="#1b2036"
          roughness={0.5}
          metalness={0.4}
          emissive="#7cc7ff"
          emissiveIntensity={0}
        />
      </RoundedBox>
      {hovered && monSheen > 0.35 ? (
        <Html
          position={[0, SCREEN.h / 2 + 0.12, 0.05]}
          center
          wrapperClass={styles.deviceTagWrap}
        >
          <span className={styles.deviceTag}>click — into the IDE</span>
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
              pointerEvents: monSheen > 0.3 ? "auto" : "none",
            }}
            onClick={onActivate}
            onMouseEnter={handlers.onPointerOver}
            onMouseLeave={handlers.onPointerOut}
          >
            <IdeScreen sub={ideSub} />
            <div className={styles.screenSheen} style={{ opacity: monSheen * 0.85 }} />
          </div>
        </Html>
      ) : null}
      {/* Stand */}
      <mesh position={[0, -SCREEN.h / 2 - 0.1, -0.02]} castShadow>
        <boxGeometry args={[0.06, 0.2, 0.04]} />
        <meshStandardMaterial color="#161a2c" roughness={0.6} metalness={0.3} />
      </mesh>
      <mesh position={[0, -SCREEN.h / 2 - 0.205, 0.04]} castShadow>
        <cylinderGeometry args={[0.13, 0.15, 0.018, 28]} />
        <meshStandardMaterial color="#1a1e36" roughness={0.6} metalness={0.3} />
      </mesh>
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
        hovered ? 0.5 : 0,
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
        onActivate();
      }}
      onPointerOver={handlers.onPointerOver}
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
          <span className={styles.deviceTag}>click — into the plan</span>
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

/* ─────────── Person (back view, typing) ─────────── */

function Person() {
  const groupRef = useRef<THREE.Group>(null);
  const handL = useRef<THREE.Mesh>(null);
  const handR = useRef<THREE.Mesh>(null);

  useFrame((state) => {
    const time = state.clock.elapsedTime;
    if (groupRef.current) {
      // Breathing + the chair's slight swivel.
      groupRef.current.position.y = Math.sin(time * 1.1) * 0.008;
      groupRef.current.rotation.y = Math.sin(time * 0.4) * 0.03;
    }
    // Typing.
    if (handL.current) handL.current.position.y = 0.795 + Math.max(0, Math.sin(time * 7)) * 0.012;
    if (handR.current) handR.current.position.y = 0.795 + Math.max(0, Math.sin(time * 7 + 2.1)) * 0.012;
  });

  return (
    <group ref={groupRef}>
      {/* Head */}
      <mesh position={[0, 1.32, 0.72]} material={PERSON_MAT} castShadow>
        <sphereGeometry args={[0.095, 24, 24]} />
      </mesh>
      {/* Torso */}
      <mesh position={[0, 1.06, 0.76]} material={PERSON_MAT} castShadow>
        <capsuleGeometry args={[0.13, 0.22, 8, 18]} />
      </mesh>
      {/* Arms reaching the keyboard */}
      <mesh
        position={[-0.14, 0.92, 0.55]}
        rotation={[0.9, 0, 0.25]}
        material={PERSON_MAT}
        castShadow
      >
        <capsuleGeometry args={[0.026, 0.28, 6, 12]} />
      </mesh>
      <mesh
        position={[0.14, 0.92, 0.55]}
        rotation={[0.9, 0, -0.25]}
        material={PERSON_MAT}
        castShadow
      >
        <capsuleGeometry args={[0.026, 0.28, 6, 12]} />
      </mesh>
      {/* Hands on the keys */}
      <mesh ref={handL} position={[-0.12, 0.795, 0.34]} material={PERSON_MAT}>
        <sphereGeometry args={[0.04, 12, 12]} />
      </mesh>
      <mesh ref={handR} position={[0.12, 0.795, 0.34]} material={PERSON_MAT}>
        <sphereGeometry args={[0.04, 12, 12]} />
      </mesh>
      {/* Chair */}
      <mesh position={[0, 0.62, 0.86]} material={PERSON_MAT} castShadow>
        <cylinderGeometry args={[0.2, 0.2, 0.05, 22]} />
      </mesh>
      <mesh position={[0, 1.0, 1.04]} rotation={[0.08, 0, 0]} material={PERSON_MAT} castShadow>
        <boxGeometry args={[0.36, 0.5, 0.05]} />
      </mesh>
      <mesh position={[0, 0.42, 0.86]} material={PERSON_MAT}>
        <cylinderGeometry args={[0.025, 0.025, 0.36, 10]} />
      </mesh>
      <mesh position={[0, 0.24, 0.86]} material={PERSON_MAT}>
        <cylinderGeometry args={[0.16, 0.18, 0.02, 18]} />
      </mesh>
    </group>
  );
}

/* ─────────── Desk props ─────────── */

function Props() {
  return (
    <group>
      {/* Keyboard */}
      <mesh position={[0, 0.772, 0.3]} rotation={[0.06, 0, 0]} castShadow>
        <boxGeometry args={[0.42, 0.014, 0.15]} />
        <meshStandardMaterial color="#23284a" roughness={0.6} />
      </mesh>
      {/* Mouse */}
      <mesh position={[0.34, 0.775, 0.33]} castShadow>
        <sphereGeometry args={[0.035, 16, 12]} />
        <meshStandardMaterial color="#2a2f4d" roughness={0.5} />
      </mesh>
      <Mug />
      <Plant />
      <Lamp />
    </group>
  );
}

function Mug() {
  return (
    <group position={[-0.52, 0.81, 0.28]}>
      <mesh castShadow>
        <cylinderGeometry args={[0.042, 0.038, 0.095, 22]} />
        <meshStandardMaterial color="#a8543e" roughness={0.55} />
      </mesh>
      <mesh position={[0.055, 0.008, 0]} rotation={[0, 0, Math.PI / 2]}>
        <torusGeometry args={[0.028, 0.007, 10, 20]} />
        <meshStandardMaterial color="#93412f" roughness={0.55} />
      </mesh>
      {/* Coffee */}
      <mesh position={[0, 0.044, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[0.036, 20]} />
        <meshStandardMaterial color="#2b1a10" roughness={0.3} />
      </mesh>
    </group>
  );
}

function Plant() {
  return (
    <group position={[-0.95, 0.762, -0.28]}>
      <mesh castShadow>
        <cylinderGeometry args={[0.055, 0.045, 0.09, 18]} />
        <meshStandardMaterial color="#8a5a3b" roughness={0.8} />
      </mesh>
      {[
        { p: [0, 0.13, 0] as const, s: 0.07 },
        { p: [-0.05, 0.1, 0.02] as const, s: 0.055 },
        { p: [0.05, 0.11, -0.02] as const, s: 0.06 },
      ].map((leaf, i) => (
        <mesh key={i} position={[leaf.p[0], leaf.p[1], leaf.p[2]]} castShadow>
          <sphereGeometry args={[leaf.s, 12, 10]} />
          <meshStandardMaterial color="#2f8a5d" roughness={0.85} />
        </mesh>
      ))}
    </group>
  );
}

function Lamp() {
  return (
    <group position={[1.05, 0.762, -0.18]}>
      <mesh castShadow>
        <cylinderGeometry args={[0.07, 0.085, 0.025, 20]} />
        <meshStandardMaterial color="#232743" roughness={0.6} metalness={0.4} />
      </mesh>
      <mesh position={[0, 0.4, 0]} castShadow>
        <cylinderGeometry args={[0.012, 0.012, 0.8, 10]} />
        <meshStandardMaterial color="#232743" roughness={0.6} metalness={0.4} />
      </mesh>
      <mesh position={[0, 0.84, 0.02]} rotation={[0.5, 0, 0]} castShadow>
        <coneGeometry args={[0.09, 0.13, 22, 1, true]} />
        <meshStandardMaterial
          color="#2c3154"
          emissive="#ffb454"
          emissiveIntensity={0.7}
          side={THREE.DoubleSide}
          roughness={0.5}
        />
      </mesh>
    </group>
  );
}

/* ─────────── Ambience: dust motes + steam ─────────── */

const DUST_COUNT = 110;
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

const DUST_MAT = new THREE.PointsMaterial({
  size: 0.008,
  color: "#ffd9a0",
  transparent: true,
  opacity: 0.4,
  depthWrite: false,
});

const STEAM_COUNT = 4;

function Ambience({ reduced }: Readonly<{ reduced: boolean }>) {
  const dustRef = useRef<THREE.Points>(null);
  const steamRefs = useRef<(THREE.Mesh | null)[]>([]);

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
      mat.opacity = Math.sin(cycle * Math.PI) * 0.16;
    }
  });

  return (
    <group>
      <points ref={dustRef} frustumCulled={false}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[DUST_BASE.slice(), 3]} />
        </bufferGeometry>
        <primitive object={DUST_MAT} attach="material" />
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
              <circleGeometry args={[0.022, 14]} />
              <meshBasicMaterial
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

function IdeScreen({ sub }: Readonly<{ sub: number }>) {
  const idx = Math.min(CASE_FILES.length - 1, Math.floor(sub));
  const frac = Math.min(1, Math.max(0, sub - idx));
  const entry = CASE_FILES[idx];

  const total = codeCharCount(entry.code);
  const typeT = sub >= CASE_FILES.length ? 1 : mapRange(frac, 0.04, 0.72, 0, 1);
  const visibleChars = Math.floor(typeT * total);
  const termT = sub >= CASE_FILES.length ? 1 : mapRange(frac, 0.76, 0.98, 0, 1);
  const termVisible = Math.ceil(termT * entry.term.length);

  return (
    <div className={styles.ide}>
      <div className={styles.ideTitlebar}>
        <span className={styles.light} data-c="r" />
        <span className={styles.light} data-c="y" />
        <span className={styles.light} data-c="g" />
        <span className={styles.ideTitle}>
          {profile.name.toLowerCase().replaceAll(" ", "-")} — portfolio
        </span>
      </div>
      <div className={styles.ideBody}>
        <div className={styles.ideSidebar}>
          <p className={styles.ideTreeHead}>cases/</p>
          {CASE_FILES.map((f, i) => {
            // How far this case's chapter has progressed (1 once passed).
            let caseFrac = 0;
            if (i < idx) caseFrac = 1;
            else if (i === idx) caseFrac = frac;

            // The InfoPhone rebuild told in the file tree: the Flutter file
            // gets deleted, two native files take its place.
            if (f.case.id === "infophone") {
              return (
                <div key={f.file}>
                  <p
                    className={styles.ideFile}
                    data-status={caseFrac > 0.02 ? "deleted" : undefined}
                  >
                    infophone.dart
                    {caseFrac > 0.02 ? (
                      <span className={styles.fileMark} data-m="d">
                        D
                      </span>
                    ) : null}
                  </p>
                  {caseFrac > 0.04 ? (
                    <p
                      className={styles.ideFile}
                      data-active={i === idx}
                      data-status="added"
                    >
                      infophone.swift
                      <span className={styles.fileMark} data-m="a">
                        A
                      </span>
                    </p>
                  ) : null}
                  {caseFrac > 0.09 ? (
                    <p className={styles.ideFile} data-status="added">
                      infophone.kt
                      <span className={styles.fileMark} data-m="a">
                        A
                      </span>
                    </p>
                  ) : null}
                </div>
              );
            }
            return (
              <p key={f.file} className={styles.ideFile} data-active={i === idx}>
                {f.file}
              </p>
            );
          })}
          <p className={styles.ideTreeHead}>notes/</p>
          <p className={styles.ideFile}>philosophy.md</p>
        </div>
        <div className={styles.ideMain}>
          <div className={styles.ideTabs}>
            {CASE_FILES.map((f, i) => (
              <span key={f.file} className={styles.ideTab} data-active={i === idx}>
                {f.file}
              </span>
            ))}
          </div>
          <CodeBlock lines={entry.code} visibleChars={visibleChars} />
          <div className={styles.terminal}>
            {entry.term.slice(0, termVisible).map((line) => (
              <p key={line} className={styles.termLine}>
                {line}
              </p>
            ))}
            {termVisible > 0 && termVisible >= entry.term.length ? (
              <p className={styles.termLine}>
                <span className={styles.termOk}>exit 0</span>
              </p>
            ) : null}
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
  return <pre className={styles.code}>{out}</pre>;
}

/* ─────────── iPad canvas (DOM, mounted on the iPad) ─────────── */

// Quadratic bezier the pencil draws: from the "shipped" lane to the big idea.
const ARROW = { p0: { x: 64, y: 212 }, c: { x: 170, y: 130 }, p1: { x: 252, y: 96 } };

function bezier(t: number) {
  const u = 1 - t;
  return {
    x: u * u * ARROW.p0.x + 2 * u * t * ARROW.c.x + t * t * ARROW.p1.x,
    y: u * u * ARROW.p0.y + 2 * u * t * ARROW.c.y + t * t * ARROW.p1.y,
  };
}

const appear = (sub: number, from: number, span = 0.1) =>
  mapRange(sub, from, from + span, 0, 1);

// Where each sticky note sits in the 380×270 canvas (px).
const notePos = (i: number) => ({ x: 38 + i * 114, y: i === 1 ? 140 : 92 });

function PadScreen({ sub }: Readonly<{ sub: number }>) {
  const productNotes = toolkit.product.slice(0, 3);
  const drawT = mapRange(sub, 0.58, 0.85, 0, 1);
  const quote = philosophy.quote.join(" ");

  // Handwriting scrub: text appears character by character as the pencil
  // "writes" it (scroll back and it un-writes).
  const write = (text: string, from: number, span = 0.09) => {
    const t = mapRange(sub, from, from + span, 0, 1);
    return text.slice(0, Math.ceil(t * text.length));
  };

  // The pencil visits whatever is currently being written, then draws the
  // arrow. CSS transitions smooth the hops between stations.
  const writers = [
    { from: 0.02, to: 0.12, x: 190, y: 30 },
    ...productNotes.map((_, i) => ({
      from: 0.18 + i * 0.1,
      to: 0.27 + i * 0.1,
      x: notePos(i).x + 58,
      y: notePos(i).y + 40,
    })),
    { from: 0.44, to: 0.56, x: 298, y: 70 },
  ];
  const writer = writers.find((w) => sub >= w.from && sub <= w.to);
  let pencil: { x: number; y: number; mode: "write" | "draw" } | null = null;
  if (writer) pencil = { x: writer.x, y: writer.y, mode: "write" };
  else if (drawT > 0 && drawT < 1) pencil = { ...bezier(drawT), mode: "draw" };

  return (
    <div className={styles.pad}>
      <p className={styles.padHeading} style={noteStyle(appear(sub, 0.02), -1)}>
        {write("product plan — what the code was for", 0.02, 0.1)}
      </p>

      <div className={styles.padLane} style={noteStyle(appear(sub, 0.08), 0)}>
        <span className={styles.padLaneLabel}>shipped</span>
        {cases.map((c) => (
          <span key={c.id} className={styles.padMilestone}>
            ✓ {c.title}
          </span>
        ))}
      </div>

      {productNotes.map((note, i) => (
        <div
          key={note.category}
          className={styles.sticky}
          data-tone={i % 3}
          style={{
            ...noteStyle(appear(sub, 0.16 + i * 0.1), i % 2 === 0 ? -3 : 2.5),
            left: notePos(i).x,
            top: notePos(i).y,
          }}
        >
          <span className={styles.stickyHead}>{note.category}</span>
          {write(truncate(note.headline, 60), 0.18 + i * 0.1)}
        </div>
      ))}

      <div
        className={`${styles.sticky} ${styles.stickyBig}`}
        data-tone="big"
        style={{ ...noteStyle(appear(sub, 0.42), -2), left: "62%", top: "8%" }}
      >
        <span className={styles.stickyHead}>north star</span>
        {write(truncate(quote, 90), 0.44, 0.12)}
      </div>

      <svg className={styles.padSvg} viewBox="0 0 380 270">
        {drawT > 0.004 ? (
          <path
            d={`M ${ARROW.p0.x} ${ARROW.p0.y} Q ${ARROW.c.x} ${ARROW.c.y} ${ARROW.p1.x} ${ARROW.p1.y}`}
            className={styles.padArrow}
            pathLength={1}
            style={{ strokeDashoffset: 1 - drawT }}
          />
        ) : null}
        {drawT > 0.96 ? (
          <path
            d={`M ${ARROW.p1.x - 9} ${ARROW.p1.y + 7} L ${ARROW.p1.x} ${ARROW.p1.y} L ${ARROW.p1.x - 2} ${ARROW.p1.y + 11}`}
            className={styles.padArrow}
          />
        ) : null}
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

function HeroOverlay({ opacity }: Readonly<{ opacity: number }>) {
  return (
    <div
      className={styles.hero}
      style={{ opacity, pointerEvents: opacity > 0.3 ? "auto" : "none" }}
    >
      <p className={styles.heroEyebrow} style={{ "--d": "0.1s" } as React.CSSProperties}>
        {profile.currentRole} · {profile.location}
      </p>
      <h1 className={styles.heroName}>
        {profile.name.split(" ").map((word, wi) => (
          <span key={word} className={styles.heroWord}>
            <span
              className={styles.heroWordInner}
              style={{ "--d": `${0.25 + wi * 0.12}s` } as React.CSSProperties}
            >
              {word}
            </span>{" "}
          </span>
        ))}
      </h1>
      <p className={styles.heroTagline} style={{ "--d": "0.55s" } as React.CSSProperties}>
        {profile.tagline}
      </p>
      <p className={styles.heroIntro} style={{ "--d": "0.7s" } as React.CSSProperties}>
        {profile.intro}
      </p>
      <p className={styles.heroHint} style={{ "--d": "1.1s" } as React.CSSProperties}>
        scroll — into the screen
      </p>
    </div>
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

function ContactOverlay({ t }: Readonly<{ t: number }>) {
  return (
    <div
      className={styles.contact}
      style={{
        opacity: t,
        pointerEvents: t > 0.5 ? "auto" : "none",
        transform: `translate(-50%, calc(-50% + ${(1 - t) * 24}px))`,
      }}
    >
      <p className={styles.contactEyebrow}>One desk. Both screens.</p>
      <h2 className={styles.contactTitle}>Built it. Planned it. Shipped it.</h2>
      <p className={styles.contactBody}>{profile.availability.message}</p>
      <a className={styles.contactEmail} href={`mailto:${profile.email}`}>
        {profile.email}
      </a>
      <ul className={styles.contactSocials}>
        <li>
          <a href={profile.socials.linkedin} target="_blank" rel="noreferrer">
            LinkedIn
          </a>
        </li>
        <li>
          <a href={profile.socials.github} target="_blank" rel="noreferrer">
            GitHub
          </a>
        </li>
        <li>
          <a href={profile.socials.pubdev} target="_blank" rel="noreferrer">
            pub.dev
          </a>
        </li>
      </ul>
    </div>
  );
}

function Hud({ progress, phase }: Readonly<{ progress: number; phase: string }>) {
  return (
    <>
      <div
        className={styles.progressHairline}
        style={{ transform: `scaleX(${progress})` }}
        aria-hidden="true"
      />
      <div className={styles.brandTag}>
        <span className={styles.brandName}>{profile.name}</span>
        <span className={styles.brandRole}>{profile.currentRole}</span>
      </div>
      <p className={styles.phaseTag} aria-live="polite">
        {phase}
      </p>
    </>
  );
}
