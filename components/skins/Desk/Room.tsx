"use client";

/**
 * The Desk: the physical set.
 *
 * Scene: "Basement Home Office #BADeskChallenge" by Fatih174 (Sketchfab),
 * CC BY 4.0. Compressed with gltf-transform (meshopt, webp, simplify).
 * The lighting is ours; the artist is credited in the outro.
 */

import { Environment, Lightformer, useGLTF } from "@react-three/drei";
import { memo, useMemo } from "react";
import * as THREE from "three";

const URL = "/models/room/room.glb";

export const ROOM_CREDIT = {
  title: "Basement Home Office",
  author: "Fatih174",
  href: "https://sketchfab.com/3d-models/none-324ceb119c754bed973ab7a603750742",
  license: "CC BY 4.0",
};

type V3 = [number, number, number];

const DESK_LAMP: V3 = [-1.12, 1.36, -1.16];
const DESK_AIM: V3 = [-0.55, 0.88, -0.75];

const PRINTS: [string, string, string][] = [
  ["#e9e2d2", "#d9793a", "#1c2448"],
  ["#141a36", "#ffb454", "#e8ecff"],
  ["#20242c", "#7cc7ff", "#e9e2d2"],
];

/** Abstract print: a ground, a disc and a few bars. No copy. */
function makePrint([ground, accent, ink]: [string, string, string]): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 384;
  const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;
  ctx.fillStyle = ground;
  ctx.fillRect(0, 0, 256, 384);
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.arc(128, 160, 66, Math.PI, 0);
  ctx.fill();
  ctx.fillStyle = ink;
  ctx.fillRect(40, 160, 176, 10);
  for (let i = 0; i < 5; i++) ctx.fillRect(62 + i * 7, 190 + i * 20, 132 - i * 14, 6);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.flipY = false;
  return texture;
}

export const RoomSet = memo(function RoomSet() {
  const { scene } = useGLTF(URL, false, true);

  const object = useMemo(() => {
    const posters = { count: 0 };
    scene.traverse((node) => {
      const mesh = node as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      const mat = mesh.material as THREE.MeshStandardMaterial;
      const name = mat.name;
      if (name.startsWith("screen")) {
        // The live IDE and canvas sit on top of these; keep the glass dark.
        mesh.castShadow = false;
      }
      if (name === "pc_glass") mesh.castShadow = false;
      // The model ships with film and band posters. Swap them for plain prints.
      if (/^(mad_max|fear_the_dark|obey_the_god)/.test(name)) {
        const i = posters.count++ % PRINTS.length;
        mat.map = makePrint(PRINTS[i]);
        mat.color.set("#ffffff");
        mat.transparent = false;
        mat.needsUpdate = true;
      }
    });
    return scene;
  }, [scene]);

  const lampTarget = useMemo(() => {
    const o = new THREE.Object3D();
    o.position.set(...DESK_AIM);
    return o;
  }, []);

  return (
    <group>
      <ambientLight intensity={0.16} color="#9db4ff" />
      <hemisphereLight args={["#3a4580", "#0c0e1c", 0.7]} />
      <primitive object={lampTarget} />
      {/* Desk lamp: the warm key */}
      <spotLight
        position={DESK_LAMP}
        target={lampTarget}
        angle={1.0}
        penumbra={0.9}
        intensity={5}
        distance={4}
        decay={1.7}
        color="#ffb866"
        castShadow
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-bias={-0.0003}
        shadow-normalBias={0.02}
      />
      {/* Floor lamp by the sofa */}
      <pointLight position={[-1.22, 1.55, 2.05]} intensity={2.4} distance={4.5} decay={1.8} color="#ffc98a" />
      {/* Screens spilling onto the desk */}
      <pointLight position={[0.22, 1.25, -0.85]} intensity={1.1} distance={2.2} decay={1.8} color="#7cc7ff" />
      {/* Neon on the wall behind the camera */}
      <pointLight position={[0.4, 1.7, 2.2]} intensity={1.6} distance={4} decay={1.8} color="#d05cff" />
      <Environment resolution={64} frames={1} environmentIntensity={0.3}>
        <Lightformer form="rect" intensity={2} color="#ffb877" position={[-3, 2.4, 1]} scale={[3, 2, 1]} />
        <Lightformer form="rect" intensity={1.4} color="#5d7bff" position={[3.5, 2, 0.5]} scale={[3, 3, 1]} />
        <Lightformer form="rect" intensity={0.5} color="#9fb4ff" position={[0, 4, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[6, 6, 1]} />
      </Environment>
      <primitive object={object} />
    </group>
  );
});

useGLTF.preload(URL, false, true);
