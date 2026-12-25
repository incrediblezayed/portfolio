"use client";

/**
 * The Desk: the lens. Ambient occlusion in the corners and contacts, bloom on
 * the practical lights, a little film grain. Uses the passes that ship with
 * three, so no extra dependency.
 */

import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { FilmPass } from "three/examples/jsm/postprocessing/FilmPass.js";
import { GTAOPass } from "three/examples/jsm/postprocessing/GTAOPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { Pass } from "three/examples/jsm/postprocessing/Pass.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";

export function Post({ reduced }: Readonly<{ reduced: boolean }>) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);

  const composer = useMemo(() => {
    const target = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.HalfFloatType,
      samples: 4,
    });
    const c = new EffectComposer(gl, target);
    c.addPass(new RenderPass(scene, camera));

    // Transparent glows and steam must not write into the AO depth/normal
    // pass, or they come out as black cards. Hide them just for that pass.
    const skipped: THREE.Object3D[] = [];
    const toggle = (hide: boolean) => {
      const pass = new Pass();
      pass.needsSwap = false;
      pass.render = () => {
        if (hide) {
          skipped.length = 0;
          scene.traverse((o) => {
            if (o.visible && (o.userData.noAO || (o as THREE.Sprite).isSprite)) skipped.push(o);
          });
        }
        for (const o of skipped) o.visible = !hide;
      };
      return pass;
    };

    const ao = new GTAOPass(scene, camera, 1, 1);
    ao.updateGtaoMaterial({ radius: 0.22, distanceExponent: 1.4, thickness: 1.2, scale: 1.25, samples: 12 });
    ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 });
    ao.blendIntensity = 1;
    c.addPass(toggle(true));
    c.addPass(ao);
    c.addPass(toggle(false));

    c.addPass(new UnrealBloomPass(new THREE.Vector2(256, 256), 0.2, 0.7, 2.4));
    if (!reduced) c.addPass(new FilmPass(0.16));
    c.addPass(new OutputPass());
    return c;
  }, [gl, scene, camera, reduced]);

  useEffect(() => {
    composer.setPixelRatio(gl.getPixelRatio());
    composer.setSize(size.width, size.height);
  }, [composer, gl, size]);

  useEffect(() => () => composer.dispose(), [composer]);

  // Priority 1 takes over the render from R3F.
  useFrame((_, delta) => composer.render(delta), 1);
  return null;
}
