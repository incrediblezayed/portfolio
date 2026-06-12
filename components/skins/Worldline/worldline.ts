import * as THREE from "three";

/**
 * Worldline path construction.
 *
 * The career is one continuous CatmullRom curve through deep space. Chapter
 * anchors sit along it; case-study junctions sprout dim ghost branches (the
 * rejected options) that droop and fray, while the chosen bet *is* the main
 * line continuing forward. Origin strands braid into the line (the parallel
 * freelance + company years) and the toolkit segment splits into braided
 * skill strands. Everything here is deterministic geometry — no randomness,
 * so SSR/CSR and re-renders always agree.
 */

const UP = new THREE.Vector3(0, 1, 0);
const CHAPTER_SPACING = 16;

export interface Junction {
  position: THREE.Vector3;
  param: number;
  caseIndex: number;
}

export interface Worldline {
  curve: THREE.CatmullRomCurve3;
  /** Arc-length param (0..1) of each chapter anchor along the curve. */
  chapterParams: number[];
  junctions: Junction[];
  /** Rejected-option branches, grouped per case. */
  ghosts: { curve: THREE.CatmullRomCurve3; caseIndex: number }[];
  /** Braided side strands: origin (merging in) + toolkit (splitting out). */
  braids: { curve: THREE.CatmullRomCurve3; kind: "origin" | "toolkit" }[];
}

/** Chapter anchor meander — alternating banks so the flythrough swings. */
function anchorFor(i: number, philosophyIndex: number): THREE.Vector3 {
  const xs = [0, 4.2, -4.4, 3.9, -3.4, 3.0, 0];
  const ys = [0, 1.2, -1.5, 1.1, 2.0, -1.2, 0.2];
  const x = xs[i % xs.length] * (i === 0 ? 1 : 1);
  const y = i === philosophyIndex ? 2.4 : ys[i % ys.length];
  return new THREE.Vector3(x, y, -i * CHAPTER_SPACING);
}

/**
 * Build the main curve's control points: anchors, banked midpoints between
 * them, and a loop-the-loop swoop at the philosophy chapter.
 */
function buildControlPoints(
  chapterCount: number,
  philosophyIndex: number,
): { points: THREE.Vector3[]; anchors: THREE.Vector3[] } {
  const anchors: THREE.Vector3[] = [];
  for (let i = 0; i < chapterCount; i++) {
    anchors.push(anchorFor(i, philosophyIndex));
  }

  const points: THREE.Vector3[] = [];
  for (let i = 0; i < chapterCount; i++) {
    const a = anchors[i];

    if (i === philosophyIndex) {
      // Loop-the-loop: a 3/4 vertical loop entering and exiting the anchor.
      const r = 2.6;
      const LOOP_STEPS = 6;
      for (let k = 0; k <= LOOP_STEPS; k++) {
        const theta = (k / LOOP_STEPS) * Math.PI * 1.5;
        points.push(
          new THREE.Vector3(
            a.x + Math.sin(theta) * r * 0.6,
            a.y + (1 - Math.cos(theta)) * r * 0.75 - r * 0.7,
            a.z + k * 0.9 - LOOP_STEPS * 0.45,
          ),
        );
      }
    } else {
      points.push(a.clone());
    }

    // Banked midpoint toward the next anchor.
    if (i < chapterCount - 1) {
      const b = anchors[i + 1];
      const mid = a.clone().add(b).multiplyScalar(0.5);
      const dir = b.clone().sub(a).normalize();
      const side = new THREE.Vector3().crossVectors(dir, UP).normalize();
      mid.addScaledVector(side, i % 2 === 0 ? 2.0 : -2.0);
      mid.y += i % 2 === 0 ? -0.6 : 0.7;
      points.push(mid);
    }
  }
  return { points, anchors };
}

/**
 * Arc-length params of each anchor, found by forward-scanning curve samples
 * (forward-only so the philosophy loop can't match an earlier pass-by).
 */
function paramsForAnchors(
  curve: THREE.CatmullRomCurve3,
  anchors: THREE.Vector3[],
): number[] {
  const SAMPLES = 1600;
  const pts = curve.getSpacedPoints(SAMPLES);
  const params: number[] = [];
  let from = 0;
  for (const anchor of anchors) {
    let best = from;
    let bestD = Infinity;
    const windowEnd = Math.min(SAMPLES, from + Math.ceil(SAMPLES / anchors.length) * 2);
    for (let i = from; i <= windowEnd; i++) {
      const d = pts[i].distanceToSquared(anchor);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    params.push(best / SAMPLES);
    from = best;
  }
  return params;
}

/** A ghost branch: leaves the junction forward-ish, then droops and dies. */
function ghostCurve(
  junction: THREE.Vector3,
  tangent: THREE.Vector3,
  spread: number,
  lift: number,
): THREE.CatmullRomCurve3 {
  const side = new THREE.Vector3().crossVectors(tangent, UP).normalize();
  const dir = new THREE.Vector3()
    .addScaledVector(tangent, 0.85)
    .addScaledVector(side, spread)
    .addScaledVector(UP, lift)
    .normalize();
  return new THREE.CatmullRomCurve3([
    junction.clone(),
    junction.clone().addScaledVector(dir, 2.6),
    junction.clone().addScaledVector(dir, 5.2).add(new THREE.Vector3(0, -0.9, 0)),
    junction.clone().addScaledVector(dir, 7.4).add(new THREE.Vector3(0, -2.6, 0)),
  ]);
}

/** A strand spiralling around the main line between params u0..u1. */
function braidCurve(
  curve: THREE.CatmullRomCurve3,
  u0: number,
  u1: number,
  phase: number,
  radius: number,
  taper: "in" | "out",
): THREE.CatmullRomCurve3 {
  const STEPS = 36;
  const pts: THREE.Vector3[] = [];
  const side = new THREE.Vector3();
  const upv = new THREE.Vector3();
  for (let k = 0; k <= STEPS; k++) {
    const f = k / STEPS;
    const u = THREE.MathUtils.clamp(u0 + (u1 - u0) * f, 0, 1);
    const p = curve.getPointAt(u);
    const tan = curve.getTangentAt(u);
    side.crossVectors(tan, UP).normalize();
    upv.crossVectors(side, tan).normalize();
    // "in" braids start wide and merge to zero; "out" braids grow from zero.
    const r = radius * (taper === "in" ? 1 - f : Math.sin(f * Math.PI));
    const ang = phase + k * 0.55;
    pts.push(
      p
        .clone()
        .addScaledVector(side, Math.cos(ang) * r)
        .addScaledVector(upv, Math.sin(ang) * r),
    );
  }
  return new THREE.CatmullRomCurve3(pts);
}

/**
 * @param caseOptionCounts number of *rejected* options per case (ghost count)
 */
export function buildWorldline(caseOptionCounts: number[]): Worldline {
  const caseCount = caseOptionCounts.length;
  const chapterCount = caseCount + 4;
  const philosophyIndex = caseCount + 1;
  const toolkitIndex = caseCount + 2;

  const { points, anchors } = buildControlPoints(chapterCount, philosophyIndex);
  const curve = new THREE.CatmullRomCurve3(points, false, "catmullrom", 0.5);
  const chapterParams = paramsForAnchors(curve, anchors);

  const junctions: Junction[] = [];
  const ghosts: Worldline["ghosts"] = [];
  for (let c = 0; c < caseCount; c++) {
    const param = chapterParams[c + 1];
    const position = curve.getPointAt(param);
    junctions.push({ position, param, caseIndex: c });
    const tangent = curve.getTangentAt(param);
    const n = caseOptionCounts[c];
    for (let k = 0; k < n; k++) {
      const spread = (k - (n - 1) / 2) * 1.5 || 1.2;
      const lift = 0.5 - k * 0.55;
      ghosts.push({ curve: ghostCurve(position, tangent, spread, lift), caseIndex: c });
    }
  }

  const braids: Worldline["braids"] = [
    // Origin: two parallel careers merging into one line before case 01.
    { curve: braidCurve(curve, 0, chapterParams[1] * 0.6, 0, 0.8, "in"), kind: "origin" },
    { curve: braidCurve(curve, 0, chapterParams[1] * 0.6, Math.PI, 0.8, "in"), kind: "origin" },
    // Toolkit: the line splits into braided skill strands, then rejoins.
    {
      curve: braidCurve(
        curve,
        Math.max(0, chapterParams[toolkitIndex] - 0.03),
        Math.min(1, chapterParams[toolkitIndex] + 0.035),
        0,
        0.6,
        "out",
      ),
      kind: "toolkit",
    },
    {
      curve: braidCurve(
        curve,
        Math.max(0, chapterParams[toolkitIndex] - 0.03),
        Math.min(1, chapterParams[toolkitIndex] + 0.035),
        Math.PI * 0.66,
        0.6,
        "out",
      ),
      kind: "toolkit",
    },
    {
      curve: braidCurve(
        curve,
        Math.max(0, chapterParams[toolkitIndex] - 0.03),
        Math.min(1, chapterParams[toolkitIndex] + 0.035),
        Math.PI * 1.33,
        0.6,
        "out",
      ),
      kind: "toolkit",
    },
  ];

  return { curve, chapterParams, junctions, ghosts, braids };
}
