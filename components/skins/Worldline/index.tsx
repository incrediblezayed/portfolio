"use client";

import { cases, philosophy, profile, toolkit } from "@/content";
import { readCanonical, readOptionCanonical } from "@/lib/caseVoice";
import type { Case } from "@/lib/types";
import { useMediaQuery, useScrollProgress } from "@/lib/useScrollProgress";
import { Canvas, useFrame } from "@react-three/fiber";
import { MotionConfig, motion } from "motion/react";
import type { Variants } from "motion/react";
import type { RefObject } from "react";
import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
} from "react";
import * as THREE from "three";
import styles from "./Worldline.module.css";
import { buildWorldline } from "./worldline";

/**
 * Worldline — the career as one glowing line through deep space.
 *
 * Scroll flies the camera along it. Two faint strands braid into the line at
 * the origin (the parallel freelance + company years). Each case study is a
 * junction: the rejected options sprout as dim, dashed ghost branches that
 * droop and fray into the dark, while the chosen bet *is* the line continuing
 * forward. Philosophy is a loop-the-loop; the toolkit splits into braided
 * skill strands; everything converges to a single bright point at the end.
 *
 * The animation is the narrative: decisions, not decoration.
 */

/* ─────────── Chapters & palette ─────────── */

const CHAPTER_COUNT = cases.length + 4; // hero + cases + philosophy + toolkit + contact
const LABELS = [
  "Origin",
  ...cases.map((c) => c.title),
  "Philosophy",
  "Toolkit",
  "Convergence",
];

// Brand primaries are dark (picked for light UIs); lift lightness so the
// additive line glows instead of vanishing into the void.
function glowColor(hex: string): THREE.Color {
  const c = new THREE.Color(hex);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  c.setHSL(hsl.h, Math.min(1, hsl.s * 1.1 + 0.08), Math.max(hsl.l, 0.62));
  return c;
}

const CHAPTER_COLORS: THREE.Color[] = [
  new THREE.Color("#5cf0cd"), // origin — radiant mint
  ...cases.map((c) => glowColor(c.brand?.primary ?? "#8b7bff")),
  new THREE.Color("#f6d27c"), // philosophy — solar gold
  new THREE.Color("#8fb7ff"), // toolkit — ion blue
  new THREE.Color("#ff86b3"), // convergence — event-horizon pink
];

const CHAPTER_HEX = CHAPTER_COLORS.map((c) => `#${c.getHexString()}`);

const SPACER_HEIGHT_VH = CHAPTER_COUNT * 100; // 1 viewport of scroll per chapter

// Pure math (curves, no WebGL) — safe at module scope, shared by rig + meshes.
const WORLDLINE = buildWorldline(
  cases.map((c) => Math.max(0, c.options.length - 1)),
);

/** Piecewise color along the line: chapter color at each anchor param. */
function colorAt(u: number, out: THREE.Color): THREE.Color {
  const stops = WORLDLINE.chapterParams;
  if (u <= stops[0]) return out.copy(CHAPTER_COLORS[0]);
  for (let j = 0; j < stops.length - 1; j++) {
    if (u <= stops[j + 1]) {
      const t = (u - stops[j]) / (stops[j + 1] - stops[j]);
      return out.copy(CHAPTER_COLORS[j]).lerp(CHAPTER_COLORS[j + 1], t);
    }
  }
  return out.copy(CHAPTER_COLORS[CHAPTER_COLORS.length - 1]);
}

/* ─────────── Shaders ─────────── */

const LINE_VERT = /* glsl */ `
attribute vec3 aColor;
varying vec2 vUv;
varying vec3 vColor;
void main() {
  vUv = uv;
  vColor = aColor;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

// Energy pulses travel the line; a hot "you are here" glow rides with the
// camera (uHead is the camera's arc-length param).
const LINE_FRAG = /* glsl */ `
uniform float uTime;
uniform float uHead;
uniform float uAlpha;
varying vec2 vUv;
varying vec3 vColor;
void main() {
  float pulse = pow(max(0.0, sin(vUv.x * 140.0 - uTime * 1.6)), 8.0) * 0.45;
  float head = exp(-pow((vUv.x - uHead) * 70.0, 2.0)) * 1.5;
  float alpha = (0.5 + pulse + head) * uAlpha;
  gl_FragColor = vec4(vColor * (0.85 + head + pulse), alpha);
}
`;

// Ghost branches: dashed, flickering, fraying to nothing at the far end.
const GHOST_FRAG = /* glsl */ `
uniform float uTime;
varying vec2 vUv;
varying vec3 vColor;
void main() {
  float fade = pow(1.0 - vUv.x, 1.4);
  float flicker = 0.6 + 0.4 * sin(uTime * 2.5 + vUv.x * 36.0);
  float dash = step(0.3, fract(vUv.x * 26.0));
  gl_FragColor = vec4(vColor, fade * flicker * dash * 0.5);
}
`;

const SPRITE_VERT = /* glsl */ `
uniform float uSize;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = uSize * (30.0 / -mv.z);
  gl_Position = projectionMatrix * mv;
}
`;

const SPRITE_FRAG = /* glsl */ `
uniform vec3 uColor;
void main() {
  float d = length(gl_PointCoord - 0.5);
  float a = exp(-d * d * 16.0) * 0.9 * smoothstep(0.5, 0.42, d) + exp(-d * d * 26.0) * 0.9;
  gl_FragColor = vec4(uColor, a * 0.6);
}
`;

/* ─────────── Top-level ─────────── */

export function Worldline() {
  const [scrollRef, progress] = useScrollProgress<HTMLDivElement>("pin");
  const progressRef = useRef(0);
  useLayoutEffect(() => {
    progressRef.current = progress;
  }, [progress]);

  const spacerEl = useRef<HTMLDivElement | null>(null);
  const setSpacerRef = useCallback(
    (node: HTMLDivElement | null) => {
      scrollRef(node);
      spacerEl.current = node;
    },
    [scrollRef],
  );

  const isMobile = useMediaQuery("(max-width: 720px)");
  const finePointer = useMediaQuery("(pointer: fine)");
  const reduced = useMediaQuery("(prefers-reduced-motion: reduce)");

  const activeIndex = Math.min(
    CHAPTER_COUNT - 1,
    Math.round(progress * (CHAPTER_COUNT - 1)),
  );

  const goTo = useCallback(
    (i: number) => {
      const el = spacerEl.current;
      if (!el) return;
      const top = el.getBoundingClientRect().top + globalThis.scrollY;
      const total = el.offsetHeight - globalThis.innerHeight;
      globalThis.scrollTo({
        top: top + (i / (CHAPTER_COUNT - 1)) * total,
        behavior: reduced ? "auto" : "smooth",
      });
    },
    [reduced],
  );

  return (
    <div className={styles.root}>
      <div className={styles.canvasWrap} aria-hidden="true">
        <Canvas
          className={styles.canvas}
          dpr={isMobile ? [1, 1.5] : [1, 2]}
          gl={{ antialias: true, alpha: false, powerPreference: "high-performance" }}
          camera={{ position: [0, 1.3, 4], fov: 58, near: 0.1, far: 90 }}
        >
          <color attach="background" args={["#030210"]} />
          <fog attach="fog" args={["#030210", 14, 46]} />
          <WorldlineScene progressRef={progressRef} reduced={reduced} isMobile={isMobile} />
        </Canvas>
        <div className={styles.vignette} />
        <div className={styles.grain} />
      </div>

      <div
        ref={setSpacerRef}
        className={styles.scrollSpacer}
        style={{ height: `${SPACER_HEIGHT_VH}vh` }}
        aria-hidden="true"
      />

      <MotionConfig reducedMotion="user">
        <ChapterLayer activeIndex={activeIndex} onNavigate={goTo} />
      </MotionConfig>

      <Hud progress={progress} activeIndex={activeIndex} onNavigate={goTo} />

      {finePointer && !reduced ? <Cursor /> : null}
    </div>
  );
}

/* ─────────── 3D scene ─────────── */

const plateau = (t: number) => Math.min(1, Math.max(0, (t - 0.15) / 0.7));

// Shared uniform *objects* — one .value update reaches every material that
// holds them. Module scope (one Worldline mounts at a time) keeps the frame
// loop's mutations out of render-created values.
const SHARED_UNIFORMS = {
  uTime: { value: 0 },
  uHead: { value: 0 },
};

const TMP_VEC = new THREE.Vector3();

function WorldlineScene({
  progressRef,
  reduced,
  isMobile,
}: Readonly<{
  progressRef: RefObject<number>;
  reduced: boolean;
  isMobile: boolean;
}>) {
  const { curve, chapterParams, junctions, ghosts, braids } = WORLDLINE;
  const shared = SHARED_UNIFORMS;

  const bundle = useMemo(() => {
    const tmp = new THREE.Color();

    const bakeColors = (geo: THREE.TubeGeometry) => {
      const uvAttr = geo.getAttribute("uv");
      const arr = new Float32Array(uvAttr.count * 3);
      for (let i = 0; i < uvAttr.count; i++) {
        colorAt(uvAttr.getX(i), tmp);
        arr[i * 3] = tmp.r;
        arr[i * 3 + 1] = tmp.g;
        arr[i * 3 + 2] = tmp.b;
      }
      geo.setAttribute("aColor", new THREE.BufferAttribute(arr, 3));
      return geo;
    };

    const flatColors = (geo: THREE.TubeGeometry, hex: string) => {
      const c = new THREE.Color(hex);
      const n = geo.getAttribute("uv").count;
      const arr = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        arr[i * 3] = c.r;
        arr[i * 3 + 1] = c.g;
        arr[i * 3 + 2] = c.b;
      }
      geo.setAttribute("aColor", new THREE.BufferAttribute(arr, 3));
      return geo;
    };

    const lineMaterial = (alpha: number, frag = LINE_FRAG) =>
      new THREE.ShaderMaterial({
        vertexShader: LINE_VERT,
        fragmentShader: frag,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uTime: shared.uTime,
          uHead: shared.uHead,
          uAlpha: { value: alpha },
        },
      });

    const segs = isMobile ? 400 : 700;
    const main = bakeColors(new THREE.TubeGeometry(curve, segs, 0.07, 8, false));
    const haloTube = bakeColors(new THREE.TubeGeometry(curve, segs, 0.3, 8, false));
    const ghostGeos = ghosts.map((g) =>
      flatColors(new THREE.TubeGeometry(g.curve, 48, 0.045, 6, false), "#7e8cb8"),
    );
    const braidGeos = braids.map((b) =>
      flatColors(
        new THREE.TubeGeometry(b.curve, 72, 0.035, 6, false),
        b.kind === "origin" ? "#5cf0cd" : "#8fb7ff",
      ),
    );

    // Background dust — deterministic LCG scatter in a tunnel around the path.
    const DUST = isMobile ? 1200 : 2600;
    const dustArr = new Float32Array(DUST * 3);
    let s = 987654321;
    const rnd = () => {
      s = (s * 16807) % 2147483647;
      return s / 2147483647;
    };
    const dp = new THREE.Vector3();
    for (let i = 0; i < DUST; i++) {
      curve.getPointAt(rnd(), dp);
      const r = 2.5 + rnd() * 8;
      const a = rnd() * Math.PI * 2;
      const b2 = (rnd() - 0.5) * Math.PI;
      dustArr[i * 3] = dp.x + Math.cos(a) * Math.cos(b2) * r;
      dustArr[i * 3 + 1] = dp.y + Math.sin(b2) * r;
      dustArr[i * 3 + 2] = dp.z + Math.sin(a) * Math.cos(b2) * r * 0.6;
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute("position", new THREE.BufferAttribute(dustArr, 3));

    // Sparks — energy packets flowing down the line (CPU-updated, cheap).
    const SPARKS = reduced ? 0 : 64;
    const sparkArr = new Float32Array(Math.max(1, SPARKS) * 3);
    const sparkSeeds: number[] = [];
    for (let i = 0; i < SPARKS; i++) sparkSeeds.push(rnd());
    const sparkGeo = new THREE.BufferGeometry();
    sparkGeo.setAttribute("position", new THREE.BufferAttribute(sparkArr, 3));

    const spriteMaterial = (hex: string, size: number) =>
      new THREE.ShaderMaterial({
        vertexShader: SPRITE_VERT,
        fragmentShader: SPRITE_FRAG,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uColor: { value: new THREE.Color(hex) },
          uSize: { value: size },
        },
      });

    const pointGeo = (v: THREE.Vector3) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute(
        "position",
        new THREE.BufferAttribute(new Float32Array([v.x, v.y, v.z]), 3),
      );
      return g;
    };

    return {
      main,
      haloTube,
      ghostGeos,
      braidGeos,
      dustGeo,
      sparkGeo,
      sparkSeeds,
      mainMat: lineMaterial(1),
      haloMat: lineMaterial(0.14),
      ghostMat: new THREE.ShaderMaterial({
        vertexShader: LINE_VERT,
        fragmentShader: GHOST_FRAG,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: { uTime: shared.uTime },
      }),
      braidMat: lineMaterial(0.55),
      originGlow: { geo: pointGeo(curve.getPointAt(0)), mat: spriteMaterial("#5cf0cd", 70) },
      endGlow: { geo: pointGeo(curve.getPointAt(1)), mat: spriteMaterial("#ff86b3", 110) },
      sparkMat: spriteMaterial("#cfeaff", 4),
      dustMat: new THREE.PointsMaterial({
        size: 0.05,
        color: "#4a5680",
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
        sizeAttenuation: true,
      }),
    };
  }, [curve, ghosts, braids, shared, isMobile, reduced]);

  useEffect(
    () => () => {
      const b = bundle;
      [b.main, b.haloTube, ...b.ghostGeos, ...b.braidGeos, b.dustGeo, b.sparkGeo, b.originGlow.geo, b.endGlow.geo].forEach(
        (g) => g.dispose(),
      );
      [b.mainMat, b.haloMat, b.ghostMat, b.braidMat, b.sparkMat, b.dustMat, b.originGlow.mat, b.endGlow.mat].forEach(
        (m) => m.dispose(),
      );
    },
    [bundle],
  );

  useFrame((state, delta) => {
    const progress = progressRef.current ?? 0;
    const cont = progress * (CHAPTER_COUNT - 1);
    const seg = Math.max(0, Math.min(CHAPTER_COUNT - 2, Math.floor(cont)));
    const t = cont - seg;
    const param = THREE.MathUtils.lerp(
      chapterParams[seg],
      chapterParams[seg + 1],
      plateau(t),
    );

    shared.uHead.value = param;
    if (!reduced) shared.uTime.value = state.clock.elapsedTime;

    // Sparks ride the line.
    if (bundle.sparkSeeds.length > 0) {
      const attr = bundle.sparkGeo.getAttribute("position") as THREE.BufferAttribute;
      const arr = attr.array as Float32Array;
      const time = state.clock.elapsedTime;
      for (let i = 0; i < bundle.sparkSeeds.length; i++) {
        const seed = bundle.sparkSeeds[i];
        const u = (seed + time * 0.012 * (0.5 + seed)) % 1;
        curve.getPointAt(u, TMP_VEC);
        arr[i * 3] = TMP_VEC.x;
        arr[i * 3 + 1] = TMP_VEC.y;
        arr[i * 3 + 2] = TMP_VEC.z;
      }
      attr.needsUpdate = true;
    }

    // Camera: just behind the head, slightly above, looking down-line.
    const back = Math.max(0, param - 0.012);
    const ahead = Math.min(1, param + 0.028);
    const base = curve.getPointAt(back, TMP_VEC);
    const px = reduced ? 0 : state.pointer.x;
    const py = reduced ? 0 : state.pointer.y;
    const cam = state.camera;
    cam.position.x = THREE.MathUtils.damp(cam.position.x, base.x + px * 1.1, 4, delta);
    cam.position.y = THREE.MathUtils.damp(cam.position.y, base.y + 1.35 + py * 0.7, 4, delta);
    cam.position.z = THREE.MathUtils.damp(cam.position.z, base.z, 4, delta);
    const look = curve.getPointAt(ahead, TMP_VEC);
    cam.lookAt(look.x, look.y + 0.35, look.z);
  });

  return (
    <group>
      <points geometry={bundle.dustGeo} material={bundle.dustMat} frustumCulled={false} />
      <mesh geometry={bundle.haloTube} material={bundle.haloMat} frustumCulled={false} />
      <mesh geometry={bundle.main} material={bundle.mainMat} frustumCulled={false} />
      {bundle.ghostGeos.map((g, i) => (
        <mesh key={`ghost-${ghosts[i].caseIndex}-${i}`} geometry={g} material={bundle.ghostMat} frustumCulled={false} />
      ))}
      {bundle.braidGeos.map((g, i) => (
        <mesh key={`braid-${braids[i].kind}-${i}`} geometry={g} material={bundle.braidMat} frustumCulled={false} />
      ))}
      {junctions.map((j) => (
        <mesh key={`junction-${j.caseIndex}`} position={j.position}>
          <sphereGeometry args={[0.13, 14, 14]} />
          <meshBasicMaterial color={CHAPTER_HEX[j.caseIndex + 1]} />
        </mesh>
      ))}
      <points geometry={bundle.originGlow.geo} material={bundle.originGlow.mat} frustumCulled={false} />
      <points geometry={bundle.endGlow.geo} material={bundle.endGlow.mat} frustumCulled={false} />
      {bundle.sparkSeeds.length > 0 ? (
        <points geometry={bundle.sparkGeo} material={bundle.sparkMat} frustumCulled={false} />
      ) : null}
    </group>
  );
}

/* ─────────── Motion variants ─────────── */

const EASE_OUT = [0.16, 1, 0.3, 1] as const;

const shellV: Variants = {
  hide: {
    opacity: 0,
    transition: { duration: 0.4 },
    transitionEnd: { visibility: "hidden" },
  },
  show: { opacity: 1, visibility: "visible", transition: { duration: 0.3 } },
};

const charV: Variants = {
  hide: { y: "118%", rotateX: -55, opacity: 0 },
  show: (i: number) => ({
    y: "0%",
    rotateX: 0,
    opacity: 1,
    transition: { delay: 0.1 + i * 0.028, duration: 0.7, ease: EASE_OUT },
  }),
};

const riseV: Variants = {
  hide: { opacity: 0, y: 26, filter: "blur(10px)" },
  show: (d: number) => ({
    opacity: 1,
    y: 0,
    filter: "blur(0px)",
    transition: { delay: 0.3 + d * 0.1, duration: 0.8, ease: EASE_OUT },
  }),
};

/* ─────────── DOM chapter layer ─────────── */

function SplitTitle({
  text,
  className,
}: Readonly<{ text: string; className?: string }>) {
  let charIndex = 0;
  return (
    <h2 className={`${styles.title} ${className ?? ""}`} aria-label={text}>
      {text.split(" ").map((word, wi) => (
        <span className={styles.word} key={`${word}-${wi}`} aria-hidden="true">
          {Array.from(word).map((ch, ci) => {
            const i = charIndex++;
            return (
              <motion.span
                key={`${ch}-${ci}`}
                className={styles.char}
                custom={i}
                variants={charV}
              >
                {ch}
              </motion.span>
            );
          })}
        </span>
      ))}
    </h2>
  );
}

const ChapterLayer = memo(function ChapterLayer({
  activeIndex,
  onNavigate,
}: Readonly<{ activeIndex: number; onNavigate: (i: number) => void }>) {
  return (
    <div className={styles.chapters}>
      <Shell active={activeIndex === 0} align="center">
        <HeroChapter onNavigate={onNavigate} />
      </Shell>
      {cases.map((c, i) => (
        <Shell key={c.id} active={activeIndex === i + 1} align="left">
          <CaseChapter caseStudy={c} accent={CHAPTER_HEX[i + 1]} />
        </Shell>
      ))}
      <Shell active={activeIndex === cases.length + 1} align="center">
        <PhilosophyChapter />
      </Shell>
      <Shell active={activeIndex === cases.length + 2} align="left">
        <ToolkitChapter />
      </Shell>
      <Shell active={activeIndex === cases.length + 3} align="center">
        <ContactChapter />
      </Shell>
    </div>
  );
});

function Shell({
  active,
  align,
  children,
}: Readonly<{
  active: boolean;
  align: "center" | "left";
  children: React.ReactNode;
}>) {
  return (
    <motion.section
      className={`${styles.chapter} ${align === "left" ? styles.chapterLeft : styles.chapterCenter}`}
      initial="hide"
      animate={active ? "show" : "hide"}
      variants={shellV}
      aria-hidden={!active}
    >
      <div className={styles.chapterInner}>{children}</div>
    </motion.section>
  );
}

function HeroChapter({
  onNavigate,
}: Readonly<{ onNavigate: (i: number) => void }>) {
  return (
    <>
      <motion.p className={styles.eyebrow} custom={0} variants={riseV}>
        {profile.currentRole} · {profile.location}
      </motion.p>
      <SplitTitle text={profile.name} className={styles.heroTitle} />
      <motion.p className={styles.tagline} custom={1} variants={riseV}>
        {profile.tagline}
      </motion.p>
      <motion.p className={styles.body} custom={2} variants={riseV}>
        {profile.intro}
      </motion.p>
      <motion.div className={styles.ctaRow} custom={3} variants={riseV}>
        <button
          type="button"
          className={styles.ctaPrimary}
          onClick={() => onNavigate(1)}
        >
          Follow the worldline
        </button>
        <a className={styles.ctaGhost} href={`mailto:${profile.email}`}>
          {profile.email}
        </a>
      </motion.div>
      <motion.p className={styles.availability} custom={4} variants={riseV}>
        <span
          className={styles.availabilityDot}
          data-signal={profile.availability.signal}
        />
        {profile.availability.message}
      </motion.p>
    </>
  );
}

function CaseChapter({
  caseStudy,
  accent,
}: Readonly<{ caseStudy: Case; accent: string }>) {
  const number = String(caseStudy.number).padStart(2, "0");
  const firstOutcome = caseStudy.outcome.paragraphs[0];
  const outcomeLede = firstOutcome ? readCanonical(firstOutcome) : "";
  const metrics = (caseStudy.outcome.metrics ?? []).slice(0, 3);

  return (
    <div style={{ "--accent": accent } as React.CSSProperties}>
      <motion.p className={styles.eyebrow} custom={0} variants={riseV}>
        Junction {number} — {caseStudy.meta.year} · {caseStudy.meta.role}
      </motion.p>
      <SplitTitle text={caseStudy.title} className={styles.caseTitle} />
      <motion.p className={styles.body} custom={1} variants={riseV}>
        {caseStudy.summary}
      </motion.p>

      <motion.div className={styles.optionsBlock} custom={2} variants={riseV}>
        <span className={styles.blockLabel}>Paths considered</span>
        <ul className={styles.optionsList}>
          {caseStudy.options.map((option) => {
            const voiced = readOptionCanonical(option);
            return (
              <li
                key={option.letter}
                className={styles.option}
                data-selected={option.selected || undefined}
              >
                <span className={styles.optionLetter}>{option.letter}</span>
                <span className={styles.optionText}>
                  <span className={styles.optionLabel}>{voiced.label}</span>
                  <span className={styles.optionNote}>
                    {option.selected ? "The bet — taken." : voiced.rejection}
                  </span>
                </span>
              </li>
            );
          })}
        </ul>
      </motion.div>

      <motion.div className={styles.outcomeBlock} custom={3} variants={riseV}>
        <span className={styles.blockLabel}>Where the line went</span>
        <p className={styles.outcomeLede}>{outcomeLede}</p>
      </motion.div>

      {metrics.length > 0 ? (
        <motion.ul className={styles.metricsRow} custom={4} variants={riseV}>
          {metrics.map((m) => (
            <li key={m.label} className={styles.metric}>
              <span className={styles.metricValue}>{m.value}</span>
              <span className={styles.metricLabel}>{m.label}</span>
            </li>
          ))}
        </motion.ul>
      ) : null}
    </div>
  );
}

function PhilosophyChapter() {
  return (
    <>
      <motion.p className={styles.eyebrow} custom={0} variants={riseV}>
        Philosophy — the loop the line always takes
      </motion.p>
      <div className={styles.philosophyLines}>
        {philosophy.quote.map((line, i) => (
          <motion.p
            key={line}
            className={i === 1 ? styles.philosophyAccent : styles.philosophyLine}
            custom={i + 1}
            variants={riseV}
          >
            {line}
          </motion.p>
        ))}
      </div>
      <motion.p
        className={styles.attribution}
        custom={philosophy.quote.length + 1}
        variants={riseV}
      >
        — {profile.name}
      </motion.p>
    </>
  );
}

function ToolkitChapter() {
  return (
    <>
      <motion.p className={styles.eyebrow} custom={0} variants={riseV}>
        Toolkit — the line splits into strands here
      </motion.p>
      <SplitTitle text="Parallel strands" className={styles.caseTitle} />
      <div className={styles.toolkitGrid}>
        {toolkit.engineering.map((group, gi) => (
          <motion.div
            key={group.category}
            className={styles.toolkitGroup}
            custom={gi + 1}
            variants={riseV}
          >
            <span className={styles.blockLabel}>{group.category}</span>
            <ul className={styles.chipRow}>
              {group.items.map((item) => (
                <li key={item} className={styles.chip}>
                  {item}
                </li>
              ))}
            </ul>
          </motion.div>
        ))}
      </div>
    </>
  );
}

function ContactChapter() {
  return (
    <>
      <motion.p className={styles.eyebrow} custom={0} variants={riseV}>
        Every path led here
      </motion.p>
      <SplitTitle text="Convergence" className={styles.heroTitle} />
      <motion.p className={styles.body} custom={1} variants={riseV}>
        {profile.availability.message}
      </motion.p>
      <motion.a
        className={styles.contactEmail}
        href={`mailto:${profile.email}`}
        custom={2}
        variants={riseV}
      >
        {profile.email}
      </motion.a>
      <motion.ul className={styles.socialRow} custom={3} variants={riseV}>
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
          <a href={profile.socials.x} target="_blank" rel="noreferrer">
            X
          </a>
        </li>
        <li>
          <a href={profile.socials.pubdev} target="_blank" rel="noreferrer">
            pub.dev
          </a>
        </li>
      </motion.ul>
    </>
  );
}

/* ─────────── HUD ─────────── */

function Hud({
  progress,
  activeIndex,
  onNavigate,
}: Readonly<{
  progress: number;
  activeIndex: number;
  onNavigate: (i: number) => void;
}>) {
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

      <nav className={styles.rail} aria-label="Chapters">
        {LABELS.map((label, i) => (
          <button
            key={label}
            type="button"
            className={styles.railDot}
            data-active={i === activeIndex}
            aria-label={`Go to ${label}`}
            aria-current={i === activeIndex ? "true" : undefined}
            onClick={() => onNavigate(i)}
          >
            <span className={styles.railLabel}>{label}</span>
          </button>
        ))}
      </nav>

      <div className={styles.counter} aria-live="polite">
        <span className={styles.counterIndex}>
          {String(activeIndex + 1).padStart(2, "0")} /{" "}
          {String(CHAPTER_COUNT).padStart(2, "0")}
        </span>
        <span className={styles.counterLabelMask}>
          <motion.span
            key={activeIndex}
            className={styles.counterLabel}
            initial={{ y: 16, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ duration: 0.45, ease: EASE_OUT }}
          >
            {LABELS[activeIndex]}
          </motion.span>
        </span>
      </div>

      <p
        className={styles.scrollHint}
        style={{ opacity: Math.max(0, 1 - progress * 24) }}
        aria-hidden="true"
      >
        scroll — follow the line
      </p>
    </>
  );
}

/* ─────────── Custom cursor (fine pointers only) ─────────── */

function Cursor() {
  const dotRef = useRef<HTMLDivElement>(null);
  const ringRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const pos = { x: -100, y: -100 };
    const ring = { x: -100, y: -100 };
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
        e.target instanceof Element && e.target.closest("a, button") !== null;
    };
    const onLeave = () => {
      visible = false;
    };

    const tick = () => {
      ring.x += (pos.x - ring.x) * 0.16;
      ring.y += (pos.y - ring.y) * 0.16;
      if (dotRef.current) {
        dotRef.current.style.opacity = visible ? "1" : "0";
        dotRef.current.style.transform = `translate3d(${pos.x}px, ${pos.y}px, 0) translate(-50%, -50%)`;
      }
      if (ringRef.current) {
        ringRef.current.style.opacity = visible ? "1" : "0";
        ringRef.current.style.transform = `translate3d(${ring.x}px, ${ring.y}px, 0) translate(-50%, -50%) scale(${hover ? 2 : 1})`;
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
      <div ref={ringRef} className={styles.cursorRing} aria-hidden="true" />
      <div ref={dotRef} className={styles.cursorDot} aria-hidden="true" />
    </>
  );
}
