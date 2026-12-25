"use client";

/**
 * The Desk: the physical set. Everything here is static (no scroll state),
 * so it renders once and the per-scroll re-render only touches the screens.
 * All geometry is procedural; textures are drawn to canvas on the client.
 */

import { ContactShadows, Environment, Lightformer, RoundedBox } from "@react-three/drei";
import { memo, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";

type V3 = [number, number, number];

const DESK_Y = 0.7625; // top surface of the desk
const LAMP_HEAD: V3 = [0.8, 1.4, -0.1];
const LAMP_AIM: V3 = [0.3, DESK_Y, 0.16];

/* ─────────── Procedural textures ─────────── */

function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

function canvasOf(w: number, h: number) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  return { canvas, ctx: canvas.getContext("2d") as CanvasRenderingContext2D };
}

function finish(canvas: HTMLCanvasElement, repeat?: [number, number]) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  if (repeat) {
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(repeat[0], repeat[1]);
  }
  return texture;
}

/** Walnut: long streaks along the grain, a few darker figure lines. */
function makeWoodTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = canvasOf(1024, 512);
  const rnd = seeded(90210);
  ctx.fillStyle = "#6a4a33";
  ctx.fillRect(0, 0, 1024, 512);
  for (let i = 0; i < 520; i++) {
    const y = rnd() * 512;
    const light = rnd() < 0.5;
    ctx.strokeStyle = light
      ? `rgba(196, 148, 104, ${0.04 + rnd() * 0.1})`
      : `rgba(38, 22, 12, ${0.05 + rnd() * 0.16})`;
    ctx.lineWidth = 0.6 + rnd() * 2.4;
    ctx.beginPath();
    ctx.moveTo(0, y);
    const drift = (rnd() - 0.5) * 26;
    ctx.bezierCurveTo(340, y + drift, 680, y - drift, 1024, y + (rnd() - 0.5) * 12);
    ctx.stroke();
  }
  return finish(canvas);
}

/** Dark oak floorboards, staggered. */
function makeFloorTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = canvasOf(512, 512);
  const rnd = seeded(7717);
  const rows = 8;
  const rh = 512 / rows;
  for (let r = 0; r < rows; r++) {
    let x = -rnd() * 200;
    while (x < 512) {
      const len = 170 + rnd() * 160;
      const v = 22 + rnd() * 12;
      ctx.fillStyle = `rgb(${v + 6}, ${v + 2}, ${v + 14})`;
      ctx.fillRect(x, r * rh, len, rh);
      for (let k = 0; k < 14; k++) {
        ctx.strokeStyle = `rgba(0, 0, 0, ${0.05 + rnd() * 0.1})`;
        ctx.lineWidth = 1;
        const gy = r * rh + rnd() * rh;
        ctx.beginPath();
        ctx.moveTo(x, gy);
        ctx.lineTo(x + len, gy + (rnd() - 0.5) * 4);
        ctx.stroke();
      }
      ctx.fillStyle = "rgba(0, 0, 0, 0.55)";
      ctx.fillRect(x + len - 1.5, r * rh, 1.5, rh);
      x += len;
    }
    ctx.fillStyle = "rgba(0, 0, 0, 0.6)";
    ctx.fillRect(0, r * rh, 512, 1.5);
  }
  return finish(canvas, [5, 5]);
}

/** Flat-weave rug: fine cross-hatch with a thin inset border. */
function makeRugTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = canvasOf(512, 384);
  const rnd = seeded(31337);
  ctx.fillStyle = "#232846";
  ctx.fillRect(0, 0, 512, 384);
  for (let i = 0; i < 9000; i++) {
    ctx.fillStyle = rnd() < 0.5 ? "rgba(255, 255, 255, 0.035)" : "rgba(0, 0, 0, 0.09)";
    ctx.fillRect(rnd() * 512, rnd() * 384, 3, 1);
  }
  ctx.strokeStyle = "rgba(255, 180, 84, 0.42)";
  ctx.lineWidth = 3;
  ctx.strokeRect(22, 22, 468, 340);
  ctx.strokeStyle = "rgba(232, 236, 255, 0.16)";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(32, 32, 448, 320);
  return finish(canvas);
}

/** Soft radial falloff, used for every fake-bloom halo and wall wash. */
export function makeGlowTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = canvasOf(128, 128);
  const glow = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  glow.addColorStop(0, "rgba(255, 255, 255, 1)");
  glow.addColorStop(0.22, "rgba(255, 255, 255, 0.5)");
  glow.addColorStop(0.55, "rgba(255, 255, 255, 0.13)");
  glow.addColorStop(1, "rgba(255, 255, 255, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 128, 128);
  return finish(canvas);
}

/** Two abstract prints for the wall. Shapes only, no copy. */
function makePrintTexture(kind: 0 | 1): THREE.CanvasTexture {
  const { canvas, ctx } = canvasOf(256, 352);
  ctx.fillStyle = kind === 0 ? "#e9e2d2" : "#141a36";
  ctx.fillRect(0, 0, 256, 352);
  if (kind === 0) {
    ctx.fillStyle = "#d9793a";
    ctx.beginPath();
    ctx.arc(128, 150, 62, Math.PI, 0);
    ctx.fill();
    ctx.fillStyle = "#1c2448";
    ctx.fillRect(44, 150, 168, 10);
    for (let i = 0; i < 5; i++) ctx.fillRect(66 + i * 6, 176 + i * 18, 124 - i * 12, 5);
  } else {
    ctx.strokeStyle = "#ffb454";
    ctx.lineWidth = 3;
    for (let i = 0; i < 7; i++) {
      ctx.beginPath();
      ctx.arc(128, 300, 40 + i * 30, Math.PI * 1.08, Math.PI * 1.92);
      ctx.stroke();
    }
    ctx.fillStyle = "#e8ecff";
    ctx.beginPath();
    ctx.arc(182, 86, 16, 0, Math.PI * 2);
    ctx.fill();
  }
  return finish(canvas);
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

/* ─────────── Small builders ─────────── */

const UP = new THREE.Vector3(0, 1, 0);

/** A cylinder between two points. */
function Rod({
  a,
  b,
  r,
  color,
  metalness = 0.85,
  roughness = 0.38,
}: Readonly<{ a: V3; b: V3; r: number; color: string; metalness?: number; roughness?: number }>) {
  const { pos, quat, len } = useMemo(() => {
    const va = new THREE.Vector3(...a);
    const vb = new THREE.Vector3(...b);
    const dir = vb.clone().sub(va);
    const length = dir.length();
    return {
      pos: va.clone().add(vb).multiplyScalar(0.5),
      quat: new THREE.Quaternion().setFromUnitVectors(UP, dir.normalize()),
      len: length,
    };
  }, [a, b]);
  return (
    <mesh position={pos} quaternion={quat} castShadow>
      <cylinderGeometry args={[r, r, len, 14]} />
      <meshStandardMaterial color={color} metalness={metalness} roughness={roughness} />
    </mesh>
  );
}

function Glow({
  map,
  position,
  scale,
  color,
  opacity,
}: Readonly<{ map: THREE.Texture; position: V3; scale: [number, number]; color: string; opacity: number }>) {
  return (
    <sprite position={position} scale={[scale[0], scale[1], 1]} renderOrder={5}>
      <spriteMaterial
        map={map}
        color={color}
        opacity={opacity}
        transparent
        depthWrite={false}
        blending={THREE.AdditiveBlending}
        toneMapped={false}
      />
    </sprite>
  );
}

/* ─────────── The set ─────────── */

export const StaticRoom = memo(function StaticRoom({ lite }: Readonly<{ lite: boolean }>) {
  // Client-only (R3F children never render during SSR), so document is safe.
  const glow = useMemo(() => makeGlowTexture(), []);
  return (
    <group>
      <Lights />
      {/* Reflections only: two soft cards, no HDR download. */}
      <Environment resolution={64} frames={1} environmentIntensity={0.32}>
        <Lightformer form="rect" intensity={2.2} color="#ffb877" position={[3, 2.4, 1]} scale={[3, 2, 1]} />
        <Lightformer form="rect" intensity={1.4} color="#5d7bff" position={[-3.5, 2, 0.5]} scale={[3, 3, 1]} />
        <Lightformer form="rect" intensity={0.5} color="#9fb4ff" position={[0, 4, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[6, 6, 1]} />
      </Environment>
      <Architecture glow={glow} />
      <Window glow={glow} />
      <Shelf />
      <Prints />
      <DeskFurniture />
      <Chair />
      <DeskMat />
      <Keyboard />
      <Mouse />
      <Mug />
      <Plant />
      <Books />
      <Notebook />
      <Phone />
      <Lamp glow={glow} />
      {lite ? null : (
        <ContactShadows
          position={[0, 0.006, 0.4]}
          opacity={0.6}
          scale={6}
          blur={2.2}
          far={1.4}
          resolution={512}
          frames={1}
        />
      )}
    </group>
  );
});

function Lights() {
  const target = useMemo(() => {
    const o = new THREE.Object3D();
    o.position.set(...LAMP_AIM);
    return o;
  }, []);
  return (
    <>
      <ambientLight intensity={0.22} color="#9db4ff" />
      <hemisphereLight args={["#3a4580", "#0c0e1c", 0.95]} />
      <primitive object={target} />
      {/* Lamp: the warm key light */}
      <spotLight
        position={LAMP_HEAD}
        target={target}
        angle={0.95}
        penumbra={0.85}
        intensity={11}
        distance={4.5}
        decay={1.7}
        color="#ffb866"
        castShadow
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-bias={-0.0003}
        shadow-normalBias={0.012}
      />
      {/* LED strip behind the desk washing the wall */}
      <pointLight position={[0, 0.98, -0.72]} intensity={1.5} distance={2.6} decay={1.8} color="#ff8a3d" />
      {/* Cool moonlight from the window */}
      <directionalLight position={[-2.4, 2.6, 0.2]} intensity={0.9} color="#5a74d8" />
      {/* Rim from behind camera-left so dark objects keep an edge */}
      <directionalLight position={[-1.5, 1.6, 3.5]} intensity={0.45} color="#8fa2ff" />
    </>
  );
}

function Architecture({ glow }: Readonly<{ glow: THREE.Texture }>) {
  const floorMap = useMemo(() => makeFloorTexture(), []);
  const rugMap = useMemo(() => makeRugTexture(), []);
  return (
    <group>
      {/* Floor */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[11, 9]} />
        <meshStandardMaterial map={floorMap} roughness={0.5} metalness={0.05} />
      </mesh>
      {/* Rug */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[-0.1, 0.006, 0.75]} receiveShadow>
        <planeGeometry args={[2.9, 2.0]} />
        <meshStandardMaterial map={rugMap} roughness={1} />
      </mesh>
      {/* Back wall */}
      <mesh position={[0, 1.7, -1.65]} receiveShadow>
        <planeGeometry args={[11, 4.4]} />
        <meshStandardMaterial color="#171c38" roughness={0.96} />
      </mesh>
      {/* Wall wash from the LED strip (sits just off the wall) */}
      <mesh position={[0, 1.02, -1.64]}>
        <planeGeometry args={[4.4, 2.3]} />
        <meshBasicMaterial
          map={glow}
          color="#ff7a2e"
          transparent
          opacity={0.42}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          toneMapped={false}
        />
      </mesh>
      {/* Baseboard */}
      <mesh position={[0, 0.05, -1.635]}>
        <boxGeometry args={[11, 0.1, 0.02]} />
        <meshStandardMaterial color="#232a4f" roughness={0.7} />
      </mesh>
      {/* Side walls, ceiling, wall behind the camera */}
      <mesh position={[-2.6, 1.7, 1.6]} rotation={[0, Math.PI / 2, 0]} receiveShadow>
        <planeGeometry args={[8, 4.4]} />
        <meshStandardMaterial color="#131730" roughness={0.98} />
      </mesh>
      <mesh position={[2.9, 1.7, 1.6]} rotation={[0, -Math.PI / 2, 0]} receiveShadow>
        <planeGeometry args={[8, 4.4]} />
        <meshStandardMaterial color="#11152c" roughness={0.98} />
      </mesh>
      <mesh position={[0, 3.4, 0.8]} rotation={[Math.PI / 2, 0, 0]}>
        <planeGeometry args={[11, 9]} />
        <meshStandardMaterial color="#0d1126" roughness={1} />
      </mesh>
      <mesh position={[0, 1.7, 4.2]} rotation={[0, Math.PI, 0]}>
        <planeGeometry args={[11, 4.4]} />
        <meshStandardMaterial color="#10142a" roughness={1} />
      </mesh>
    </group>
  );
}

function Window({ glow }: Readonly<{ glow: THREE.Texture }>) {
  const skyMap = useMemo(() => makeSkyTexture(), []);
  const W = 1.1;
  const H = 1.0;
  const frame = "#232842";
  return (
    <group position={[-1.05, 1.82, -1.63]}>
      <mesh>
        <planeGeometry args={[W, H]} />
        <meshBasicMaterial map={skyMap} toneMapped={false} />
      </mesh>
      {/* Glass */}
      <mesh position={[0, 0, 0.012]}>
        <planeGeometry args={[W, H]} />
        <meshPhysicalMaterial color="#9fb4ff" transparent opacity={0.07} roughness={0.05} metalness={0.2} />
      </mesh>
      {/* Reveal + frame */}
      {(
        [
          [0, H / 2 + 0.025, 0.03, W + 0.1, 0.05, 0.07],
          [0, -H / 2 - 0.025, 0.03, W + 0.1, 0.05, 0.07],
          [-W / 2 - 0.025, 0, 0.03, 0.05, H, 0.07],
          [W / 2 + 0.025, 0, 0.03, 0.05, H, 0.07],
          [0, 0, 0.022, 0.028, H, 0.03],
          [0, 0.08, 0.022, W, 0.028, 0.03],
        ] as const
      ).map(([x, y, z, w, h, d]) => (
        <mesh key={`${x}:${y}`} position={[x, y, z]} castShadow>
          <boxGeometry args={[w, h, d]} />
          <meshStandardMaterial color={frame} roughness={0.6} />
        </mesh>
      ))}
      {/* Sill */}
      <RoundedBox args={[W + 0.2, 0.03, 0.16]} radius={0.008} position={[0, -H / 2 - 0.06, 0.07]} castShadow>
        <meshStandardMaterial color="#323c6c" roughness={0.6} />
      </RoundedBox>
      <Glow map={glow} position={[0.2, 0.1, 0.1]} scale={[2.0, 1.8]} color="#5f7cff" opacity={0.2} />
      <pointLight position={[0, 0, 0.5]} intensity={0.8} distance={2.4} decay={2} color="#7d92e8" />
    </group>
  );
}

function Shelf() {
  const rnd = seeded(555);
  const palette = ["#c9793f", "#31406f", "#8a93b8", "#2c7a6a", "#d8d2c2", "#5a2f3a", "#384a8a"];
  let x = -0.36;
  const books: { x: number; w: number; h: number; c: string; lean: number }[] = [];
  for (let i = 0; i < 11; i++) {
    const w = 0.022 + rnd() * 0.02;
    books.push({
      x: x + w / 2,
      w,
      h: 0.15 + rnd() * 0.07,
      c: palette[Math.floor(rnd() * palette.length)],
      lean: i === 10 ? 0.22 : 0,
    });
    x += w + 0.003;
  }
  return (
    <group position={[1.2, 2.0, -1.55]}>
      <RoundedBox args={[0.95, 0.028, 0.2]} radius={0.006} castShadow receiveShadow>
        <meshStandardMaterial color="#3a2a22" roughness={0.7} />
      </RoundedBox>
      {/* Brackets */}
      {[-0.36, 0.36].map((bx) => (
        <mesh key={bx} position={[bx, -0.06, -0.06]}>
          <boxGeometry args={[0.016, 0.1, 0.06]} />
          <meshStandardMaterial color="#14182c" metalness={0.7} roughness={0.4} />
        </mesh>
      ))}
      {books.map((b) => (
        <mesh
          key={b.x}
          position={[b.x + b.lean * 0.4, 0.014 + b.h / 2, 0]}
          rotation={[0, 0, -b.lean]}
          castShadow
        >
          <boxGeometry args={[b.w, b.h, 0.14]} />
          <meshStandardMaterial color={b.c} roughness={0.85} />
        </mesh>
      ))}
      {/* A small brass sphere as a bookend */}
      <mesh position={[0.34, 0.014 + 0.04, 0.01]} castShadow>
        <sphereGeometry args={[0.04, 28, 20]} />
        <meshStandardMaterial color="#c99a4a" metalness={1} roughness={0.25} />
      </mesh>
    </group>
  );
}

function Prints() {
  const a = useMemo(() => makePrintTexture(0), []);
  const b = useMemo(() => makePrintTexture(1), []);
  const items: { x: number; y: number; map: THREE.Texture; s: number }[] = [
    { x: 0.42, y: 1.98, map: a, s: 1 },
    { x: 2.05, y: 1.55, map: b, s: 0.8 },
  ];
  return (
    <group>
      {items.map((it) => (
        <group key={it.x} position={[it.x, it.y, -1.63]} scale={it.s}>
          <RoundedBox args={[0.4, 0.54, 0.03]} radius={0.004} castShadow>
            <meshStandardMaterial color="#0f1224" roughness={0.5} metalness={0.3} />
          </RoundedBox>
          <mesh position={[0, 0, 0.0155]}>
            <planeGeometry args={[0.36, 0.5]} />
            <meshStandardMaterial color="#efe9dc" roughness={0.9} />
          </mesh>
          <mesh position={[0, 0, 0.0162]}>
            <planeGeometry args={[0.26, 0.36]} />
            <meshStandardMaterial map={it.map} roughness={0.9} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/* ─────────── Furniture ─────────── */

const LEGS: [V3, V3][] = [
  [[-1.02, DESK_Y - 0.05, -0.36], [-1.1, 0, -0.42]],
  [[1.02, DESK_Y - 0.05, -0.36], [1.1, 0, -0.42]],
  [[-1.02, DESK_Y - 0.05, 0.36], [-1.1, 0, 0.42]],
  [[1.02, DESK_Y - 0.05, 0.36], [1.1, 0, 0.42]],
];

function DeskFurniture() {
  const wood = useMemo(() => makeWoodTexture(), []);
  return (
    <group>
      {/* Top: walnut slab with a soft edge and a thin lacquer */}
      <RoundedBox
        args={[2.3, 0.045, 0.95]}
        radius={0.012}
        smoothness={4}
        position={[0, DESK_Y - 0.0225, 0]}
        castShadow
        receiveShadow
      >
        <meshPhysicalMaterial map={wood} roughness={0.52} clearcoat={0.35} clearcoatRoughness={0.4} />
      </RoundedBox>
      {/* Steel apron + splayed legs */}
      <mesh position={[0, DESK_Y - 0.075, 0]}>
        <boxGeometry args={[2.06, 0.05, 0.74]} />
        <meshStandardMaterial color="#12152a" metalness={0.6} roughness={0.5} />
      </mesh>
      {LEGS.map(([a, b]) => (
        <Rod key={a.join()} a={a} b={b} r={0.019} color="#161a30" metalness={0.75} roughness={0.42} />
      ))}
      {/* LED strip along the back edge (the source of the wall wash) */}
      <mesh position={[0, DESK_Y - 0.03, -0.482]}>
        <boxGeometry args={[2.1, 0.008, 0.006]} />
        <meshBasicMaterial color="#ffa255" toneMapped={false} />
      </mesh>
    </group>
  );
}

const CHAIR_DARK = "#15182c";
const STAR = [0, 1, 2, 3, 4].map((i) => (i / 5) * Math.PI * 2);

/** An empty task chair, pushed back and turned a little. Someone just got up. */
function Chair() {
  return (
    <group position={[-0.5, 0, 1.08]} rotation={[0, 0.55, 0]}>
      {/* Seat */}
      <RoundedBox args={[0.48, 0.07, 0.46]} radius={0.03} smoothness={4} position={[0, 0.5, 0]} castShadow>
        <meshStandardMaterial color="#2a3058" roughness={0.9} />
      </RoundedBox>
      {/* Back: one upholstered pad, leaning a little */}
      <RoundedBox
        args={[0.44, 0.46, 0.06]}
        radius={0.03}
        smoothness={5}
        position={[0, 0.9, 0.26]}
        rotation={[0.12, 0, 0]}
        castShadow
      >
        <meshStandardMaterial color="#2a3058" roughness={0.9} />
      </RoundedBox>
      {/* Spine */}
      <Rod a={[0, 0.47, 0.18]} b={[0, 0.7, 0.275]} r={0.018} color={CHAIR_DARK} />
      {/* Armrests */}
      {[-1, 1].map((k) => (
        <group key={k}>
          <Rod a={[k * 0.25, 0.5, 0.06]} b={[k * 0.27, 0.69, 0.06]} r={0.012} color={CHAIR_DARK} />
          <RoundedBox args={[0.05, 0.022, 0.24]} radius={0.01} position={[k * 0.27, 0.7, 0.02]} castShadow>
            <meshStandardMaterial color="#101325" roughness={0.7} />
          </RoundedBox>
        </group>
      ))}
      {/* Gas lift */}
      <mesh position={[0, 0.3, 0]} castShadow>
        <cylinderGeometry args={[0.024, 0.03, 0.34, 18]} />
        <meshStandardMaterial color="#8d93ab" metalness={1} roughness={0.25} />
      </mesh>
      {/* Five-star base with casters */}
      {STAR.map((ang) => {
        const tip: V3 = [Math.sin(ang) * 0.3, 0.055, Math.cos(ang) * 0.3];
        return (
          <group key={ang}>
            <Rod a={[0, 0.12, 0]} b={tip} r={0.014} color="#8d93ab" metalness={1} roughness={0.3} />
            <mesh position={[tip[0], 0.028, tip[2]]} castShadow>
              <sphereGeometry args={[0.028, 14, 12]} />
              <meshStandardMaterial color="#0c0e1a" roughness={0.6} />
            </mesh>
          </group>
        );
      })}
    </group>
  );
}

/* ─────────── On the desk ─────────── */

function DeskMat() {
  return (
    <RoundedBox args={[0.86, 0.004, 0.36]} radius={0.002} position={[-0.02, DESK_Y + 0.002, 0.25]} receiveShadow>
      <meshStandardMaterial color="#14172b" roughness={1} />
    </RoundedBox>
  );
}

const KEY_U = 0.0205;
const KEY_ROWS: number[][] = [
  new Array<number>(15).fill(1),
  [1.5, ...new Array<number>(12).fill(1), 1.5],
  [1.75, ...new Array<number>(11).fill(1), 2.25],
  [2.25, ...new Array<number>(10).fill(1), 2.75],
  [1.25, 1.25, 1.25, 6.25, 1, 1, 1, 1, 1],
];
const KEYS = KEY_ROWS.flatMap((row, r) => {
  let u = 0;
  return row.map((w, i) => {
    const x = (u + w / 2 - 7.5) * KEY_U;
    u += w;
    const accent = (r === 0 && i === 0) || (r === 2 && i === row.length - 1);
    const mod = i === 0 || i === row.length - 1 || r === 4;
    let c = "#d9dbe6";
    if (accent) c = "#ffa545";
    else if (mod && w !== 6.25) c = "#4a5078";
    return { x, z: (r - 2) * KEY_U, w, c };
  });
});

function Keyboard() {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    KEYS.forEach((k, i) => {
      dummy.position.set(k.x, 0.0135, k.z);
      dummy.scale.set((k.w * KEY_U - 0.0028) / 0.0177, 1, 1);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      mesh.setColorAt(i, color.set(k.c));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, []);
  return (
    <group position={[-0.06, DESK_Y + 0.004, 0.27]} rotation={[0.07, 0, 0]}>
      <RoundedBox args={[15 * KEY_U + 0.016, 0.018, 5 * KEY_U + 0.016]} radius={0.006} smoothness={3} castShadow>
        <meshStandardMaterial color="#1b1f38" metalness={0.75} roughness={0.38} />
      </RoundedBox>
      <instancedMesh ref={ref} args={[undefined, undefined, KEYS.length]} castShadow>
        <boxGeometry args={[0.0177, 0.009, 0.0177]} />
        <meshStandardMaterial roughness={0.6} />
      </instancedMesh>
    </group>
  );
}

function Mouse() {
  return (
    <group position={[0.3, DESK_Y + 0.004, 0.3]} rotation={[0, -0.2, 0]}>
      <mesh scale={[0.03, 0.019, 0.052]} position={[0, 0.006, 0]} castShadow>
        <sphereGeometry args={[1, 32, 20, 0, Math.PI * 2, 0, Math.PI * 0.62]} />
        <meshStandardMaterial color="#e3e5ee" roughness={0.35} />
      </mesh>
      <mesh position={[0, 0.0235, -0.02]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.005, 0.005, 0.006, 14]} />
        <meshStandardMaterial color="#ffa545" roughness={0.5} />
      </mesh>
    </group>
  );
}

/** Wall-thickness mug from a lathe profile, on a cork coaster. */
function Mug() {
  const profile = useMemo(
    () =>
      [
        [0, 0],
        [0.036, 0],
        [0.04, 0.006],
        [0.042, 0.09],
        [0.04, 0.094],
        [0.037, 0.09],
        [0.035, 0.012],
        [0, 0.01],
      ].map(([x, y]) => new THREE.Vector2(x, y)),
    [],
  );
  return (
    <group position={[-0.52, DESK_Y, 0.28]}>
      <mesh position={[0, 0.003, 0]} receiveShadow>
        <cylinderGeometry args={[0.056, 0.056, 0.006, 32]} />
        <meshStandardMaterial color="#8a6a48" roughness={1} />
      </mesh>
      <group position={[0, 0.006, 0]}>
        <mesh castShadow>
          <latheGeometry args={[profile, 40]} />
          <meshStandardMaterial color="#e7e1d4" roughness={0.3} side={THREE.DoubleSide} />
        </mesh>
        <mesh position={[0.043, 0.05, 0]} rotation={[0, 0, -Math.PI / 2]} castShadow>
          <torusGeometry args={[0.024, 0.0065, 12, 24, Math.PI]} />
          <meshStandardMaterial color="#e7e1d4" roughness={0.3} />
        </mesh>
        <mesh position={[0, 0.078, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[0.0365, 32]} />
          <meshStandardMaterial color="#24140b" roughness={0.12} metalness={0.2} />
        </mesh>
      </group>
    </group>
  );
}

/** Snake plant: tall tapering blades in a glazed pot. */
function Plant() {
  const blades = useMemo(() => {
    const rnd = seeded(8128);
    return Array.from({ length: 13 }, (_, i) => {
      const ang = (i / 13) * Math.PI * 2 + rnd() * 0.5;
      const lean = 0.06 + rnd() * 0.22;
      return {
        ang,
        lean,
        h: 0.26 + rnd() * 0.22,
        r: 0.012 + rnd() * 0.03,
        c: rnd() < 0.5 ? "#2f7d57" : "#3f9a6a",
      };
    });
  }, []);
  const pot = useMemo(
    () =>
      [
        [0, 0],
        [0.05, 0],
        [0.058, 0.01],
        [0.072, 0.12],
        [0.076, 0.13],
        [0.066, 0.13],
        [0.062, 0.115],
        [0, 0.115],
      ].map(([x, y]) => new THREE.Vector2(x, y)),
    [],
  );
  return (
    <group position={[-0.93, DESK_Y, -0.24]}>
      <mesh castShadow>
        <latheGeometry args={[pot, 40]} />
        <meshStandardMaterial color="#c8643c" roughness={0.42} side={THREE.DoubleSide} />
      </mesh>
      {blades.map((b) => (
        <group key={b.ang} position={[Math.sin(b.ang) * b.r, 0.11, Math.cos(b.ang) * b.r]} rotation={[0, b.ang, 0]}>
          <group rotation={[b.lean, 0, 0]}>
            <mesh position={[0, b.h / 2, 0]} scale={[1, 1, 0.16]} castShadow>
              <coneGeometry args={[0.024, b.h, 10, 1]} />
              <meshStandardMaterial color={b.c} roughness={0.55} />
            </mesh>
          </group>
        </group>
      ))}
    </group>
  );
}

function Books() {
  const stack = [
    { w: 0.26, d: 0.19, h: 0.03, c: "#31406f", r: 0.12 },
    { w: 0.24, d: 0.17, h: 0.024, c: "#c9793f", r: -0.06 },
    { w: 0.2, d: 0.15, h: 0.02, c: "#d8d2c2", r: 0.2 },
  ];
  let y = 0;
  return (
    <group position={[-0.62, DESK_Y, -0.22]} rotation={[0, 0.25, 0]}>
      {stack.map((b) => {
        const cy = y + b.h / 2;
        y += b.h;
        return (
          <group key={b.c} position={[0, cy, 0]} rotation={[0, b.r, 0]}>
            <RoundedBox args={[b.w, b.h, b.d]} radius={0.003} castShadow receiveShadow>
              <meshStandardMaterial color={b.c} roughness={0.8} />
            </RoundedBox>
            {/* Page block showing on three sides */}
            <mesh position={[0.004, 0, 0]}>
              <boxGeometry args={[b.w - 0.002, b.h - 0.007, b.d + 0.001]} />
              <meshStandardMaterial color="#efe8d8" roughness={0.95} />
            </mesh>
          </group>
        );
      })}
    </group>
  );
}

function Notebook() {
  return (
    <group position={[-0.74, DESK_Y, 0.16]} rotation={[0, -0.28, 0]}>
      <RoundedBox args={[0.15, 0.012, 0.21]} radius={0.004} position={[0, 0.006, 0]} castShadow>
        <meshStandardMaterial color="#15182c" roughness={0.75} />
      </RoundedBox>
      {/* Elastic band */}
      <mesh position={[0.05, 0.0125, 0]}>
        <boxGeometry args={[0.008, 0.001, 0.211]} />
        <meshStandardMaterial color="#ffa545" roughness={0.8} />
      </mesh>
      {/* Pen */}
      <group position={[0.11, 0.006, 0.01]} rotation={[0, 0.3, 0]}>
        <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
          <cylinderGeometry args={[0.005, 0.005, 0.13, 14]} />
          <meshStandardMaterial color="#c99a4a" metalness={1} roughness={0.3} />
        </mesh>
        <mesh position={[0, 0, 0.074]} rotation={[Math.PI / 2, 0, 0]}>
          <coneGeometry args={[0.005, 0.018, 14]} />
          <meshStandardMaterial color="#1a1a1a" metalness={0.6} roughness={0.4} />
        </mesh>
      </group>
    </group>
  );
}

/** A phone face down. The build under test stays off-screen. */
function Phone() {
  return (
    <group position={[-0.5, DESK_Y, 0.02]} rotation={[0, 0.5, 0]}>
      <RoundedBox args={[0.072, 0.008, 0.148]} radius={0.004} smoothness={4} position={[0, 0.004, 0]} castShadow>
        <meshStandardMaterial color="#2b3050" metalness={0.8} roughness={0.3} />
      </RoundedBox>
      <RoundedBox args={[0.03, 0.003, 0.03]} radius={0.0014} position={[-0.014, 0.009, -0.05]}>
        <meshStandardMaterial color="#12152a" metalness={0.9} roughness={0.2} />
      </RoundedBox>
    </group>
  );
}

const LAMP_BASE: V3 = [1.05, DESK_Y, -0.22];
const LAMP_ELBOW: V3 = [1.18, 1.22, -0.27];

/** Two-arm architect lamp. The head points at the middle of the desk. */
function Lamp({ glow }: Readonly<{ glow: THREE.Texture }>) {
  const headQuat = useMemo(() => {
    const dir = new THREE.Vector3(...LAMP_AIM).sub(new THREE.Vector3(...LAMP_HEAD)).normalize();
    return new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir);
  }, []);
  const metal = "#20243f";
  return (
    <group>
      <mesh position={[LAMP_BASE[0], DESK_Y + 0.011, LAMP_BASE[2]]} castShadow>
        <cylinderGeometry args={[0.085, 0.09, 0.022, 40]} />
        <meshStandardMaterial color={metal} metalness={0.85} roughness={0.35} />
      </mesh>
      <Rod a={[LAMP_BASE[0], DESK_Y + 0.02, LAMP_BASE[2]]} b={LAMP_ELBOW} r={0.009} color={metal} />
      <Rod a={LAMP_ELBOW} b={LAMP_HEAD} r={0.009} color={metal} />
      {/* Joints */}
      {[LAMP_ELBOW, LAMP_HEAD].map((p) => (
        <mesh key={p.join()} position={p} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.018, 0.018, 0.03, 20]} />
          <meshStandardMaterial color="#c99a4a" metalness={1} roughness={0.28} />
        </mesh>
      ))}
      {/* Head */}
      <group position={LAMP_HEAD} quaternion={headQuat}>
        <mesh position={[0, -0.07, 0]} castShadow>
          <cylinderGeometry args={[0.03, 0.085, 0.12, 40, 1, true]} />
          <meshStandardMaterial color={metal} metalness={0.85} roughness={0.35} side={THREE.DoubleSide} />
        </mesh>
        <mesh position={[0, -0.012, 0]}>
          <cylinderGeometry args={[0.03, 0.03, 0.024, 24]} />
          <meshStandardMaterial color={metal} metalness={0.85} roughness={0.35} />
        </mesh>
        {/* Bulb */}
        <mesh position={[0, -0.085, 0]}>
          <sphereGeometry args={[0.03, 20, 16]} />
          <meshBasicMaterial color="#ffe2b0" toneMapped={false} />
        </mesh>
      </group>
      <Glow map={glow} position={[LAMP_HEAD[0] - 0.04, LAMP_HEAD[1] - 0.1, LAMP_HEAD[2] + 0.03]} scale={[0.7, 0.7]} color="#ffb060" opacity={0.5} />
    </group>
  );
}

/* ─────────── Monitor body (the screen itself lives in index.tsx) ─────────── */

/** Positioned in the monitor's own space: origin at the screen centre. */
export function MonitorBody({ w, h, y }: Readonly<{ w: number; h: number; y: number }>) {
  const baseY = DESK_Y - y; // desk surface, in monitor space
  const alu = "#9aa0b8";
  return (
    <group>
      {/* Rear housing */}
      <RoundedBox args={[w * 0.62, h * 0.6, 0.04]} radius={0.016} smoothness={3} position={[0, -0.01, -0.028]} castShadow>
        <meshStandardMaterial color="#14172b" roughness={0.55} metalness={0.4} />
      </RoundedBox>
      {/* Neck + foot */}
      <Rod a={[0, -0.03, -0.05]} b={[0, baseY + 0.012, -0.085]} r={0.017} color={alu} metalness={1} roughness={0.3} />
      <RoundedBox args={[0.26, 0.012, 0.19]} radius={0.005} smoothness={3} position={[0, baseY + 0.006, -0.04]} castShadow receiveShadow>
        <meshStandardMaterial color={alu} metalness={1} roughness={0.32} />
      </RoundedBox>
      {/* Light bar clipped to the top edge */}
      <mesh position={[0, h / 2 + 0.03, 0.03]} rotation={[0, 0, Math.PI / 2]} castShadow>
        <cylinderGeometry args={[0.011, 0.011, w * 0.72, 20]} />
        <meshStandardMaterial color="#101325" metalness={0.8} roughness={0.35} />
      </mesh>
      <mesh position={[0, h / 2 + 0.02, 0.034]}>
        <boxGeometry args={[w * 0.66, 0.003, 0.008]} />
        <meshBasicMaterial color="#ffe6c2" toneMapped={false} />
      </mesh>
      <mesh position={[0, h / 2 + 0.022, 0.006]}>
        <boxGeometry args={[0.04, 0.03, 0.05]} />
        <meshStandardMaterial color="#101325" metalness={0.8} roughness={0.35} />
      </mesh>
    </group>
  );
}
