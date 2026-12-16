import React, { useEffect } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { useKitchenStore } from '../../store/kitchenStore';
import { calculatePolygonArea } from '../../utils/roomGeometry';
import {
  CameraMode,
  CeilingLightingMode,
  InteriorCameraPose,
  applyRearWallPullBack,
  computeCeilingFixtures,
  getEffectiveRoomVertices,
} from '../../utils/interiorCameraPlanner';

export interface NanoBananaCaptureOptions {
  cameraMode: CameraMode;
  cameraPose?: InteriorCameraPose | null;
  bypassRearWall?: boolean;
  includeCeiling?: boolean;
  ceilingLighting?: CeilingLightingMode;
  lightingMood?: string;
  targetWidth?: number;
  targetHeight?: number;
  generateWindowMask?: boolean;
  isPreview?: boolean;
}

export interface NanoBananaCaptureResult {
  imageDataUrl: string;
  windowMaskDataUrl?: string;
  aspectRatio: string;
  width: number;
  height: number;
}

type CaptureBridgeHandler = (options: NanoBananaCaptureOptions) => Promise<NanoBananaCaptureResult>;

let activeNanoBananaBridge: CaptureBridgeHandler | null = null;

export function hasKitchenCaptureBridge(): boolean {
  return activeNanoBananaBridge !== null;
}

export async function captureKitchenForNanoBanana(
  options: NanoBananaCaptureOptions
): Promise<NanoBananaCaptureResult | null> {
  if (!activeNanoBananaBridge) return null;
  return await activeNanoBananaBridge(options);
}

function buildTempCeilingGroup(
  roomConfig: any,
  cabinets: any[],
  ceilingLighting: CeilingLightingMode,
  isNightOrWarm: boolean
): THREE.Group {
  const group = new THREE.Group();
  group.name = '__nanoBananaTempCeiling';

  const vertices = getEffectiveRoomVertices(roomConfig);
  const wallHeight = Number(roomConfig?.wallHeight) || 250;
  const courtyards = (roomConfig?.courtyards || []).filter(
    (poly: any) => Array.isArray(poly) && poly.length >= 3
  );

  // 1. Losa plana del cielo raso usando el mismo polígono del piso (y huecos courtyards)
  const outerPts = vertices.map((v) => new THREE.Vector2(v.x, -v.y));
  const outerIsCW = THREE.ShapeUtils.isClockWise(outerPts);
  const shape = new THREE.Shape();
  shape.moveTo(outerPts[0].x, outerPts[0].y);
  for (let i = 1; i < outerPts.length; i++) {
    shape.lineTo(outerPts[i].x, outerPts[i].y);
  }
  shape.closePath();

  for (const holePoly of courtyards) {
    if (calculatePolygonArea(holePoly) < 0.2) continue;
    let holePts = holePoly.map((v: any) => new THREE.Vector2(v.x, -v.y));
    if (THREE.ShapeUtils.isClockWise(holePts) === outerIsCW) {
      holePts = [...holePts].reverse();
    }
    const holePath = new THREE.Path();
    holePath.moveTo(holePts[0].x, holePts[0].y);
    for (let i = 1; i < holePts.length; i++) {
      holePath.lineTo(holePts[i].x, holePts[i].y);
    }
    holePath.closePath();
    shape.holes.push(holePath);
  }

  const ceilingGeom = new THREE.ShapeGeometry(shape);
  ceilingGeom.computeVertexNormals();

  // Nota: ShapeGeometry tiene normal +Z; rotando +PI/2 en X apunta hacia -Y (abajo, interior)
  // castShadow = false para NO bloquear la directionalLight superior de la escena
  const ceilingMat = new THREE.MeshStandardMaterial({
    color: '#f3f4f2',
    roughness: 0.92,
    metalness: 0.0,
    side: THREE.FrontSide,
  });
  const ceilingMesh = new THREE.Mesh(ceilingGeom, ceilingMat);
  ceilingMesh.rotation.x = Math.PI / 2;
  ceilingMesh.position.y = wallHeight;
  ceilingMesh.castShadow = false;
  ceilingMesh.receiveShadow = true;
  group.add(ceilingMesh);

  // 2. Luz interior de relleno suave bajo el techo para que las melaminas mantengan color fiel
  const cx = vertices.reduce((s, v) => s + v.x, 0) / vertices.length;
  const cz = vertices.reduce((s, v) => s + v.y, 0) / vertices.length;
  const fillLight = new THREE.PointLight(
    isNightOrWarm ? '#ffe8c2' : '#ffffff',
    isNightOrWarm ? 0.55 : 0.4,
    700,
    1.2
  );
  fillLight.position.set(cx, wallHeight - 20, cz);
  fillLight.castShadow = false;
  group.add(fillLight);

  // 3. Guías geométricas de luminarias en el techo
  const fixtures = computeCeilingFixtures(roomConfig, cabinets, wallHeight, ceilingLighting);

  if (fixtures.downlights.length > 0) {
    const trimGeom = new THREE.RingGeometry(4.2, 5.8, 24);
    const lensGeom = new THREE.CircleGeometry(4.2, 24);
    const trimMat = new THREE.MeshStandardMaterial({
      color: '#e5e7eb',
      roughness: 0.4,
      metalness: 0.1,
      side: THREE.FrontSide,
    });
    const lensMat = new THREE.MeshStandardMaterial({
      color: isNightOrWarm ? '#fff7dc' : '#f8fafc',
      emissive: new THREE.Color(isNightOrWarm ? '#ffdfa0' : '#ffffff'),
      emissiveIntensity: isNightOrWarm ? 1.4 : 0.75,
      roughness: 0.2,
      side: THREE.FrontSide,
    });

    for (const [dx, dz] of fixtures.downlights) {
      const trim = new THREE.Mesh(trimGeom, trimMat);
      trim.rotation.x = Math.PI / 2;
      trim.position.set(dx, wallHeight - 0.3, dz);
      trim.castShadow = false;
      group.add(trim);

      const lens = new THREE.Mesh(lensGeom, lensMat);
      lens.rotation.x = Math.PI / 2;
      lens.position.set(dx, wallHeight - 0.35, dz);
      lens.castShadow = false;
      group.add(lens);
    }
  }

  if (fixtures.pendants.length > 0) {
    const canopyMat = new THREE.MeshStandardMaterial({ color: '#1f2937', roughness: 0.4, metalness: 0.6 });
    const shadeMat = new THREE.MeshStandardMaterial({ color: '#27272a', roughness: 0.35, metalness: 0.5, side: THREE.DoubleSide });
    const bulbMat = new THREE.MeshStandardMaterial({
      color: '#fff7dc',
      emissive: new THREE.Color('#ffda99'),
      emissiveIntensity: isNightOrWarm ? 1.6 : 0.7,
    });

    for (const p of fixtures.pendants) {
      const rodLen = Math.max(20, wallHeight - p.dropToY - 12);
      const canopy = new THREE.Mesh(new THREE.CylinderGeometry(5, 5, 2, 16), canopyMat);
      canopy.position.set(p.x, wallHeight - 1, p.z);
      group.add(canopy);

      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, rodLen, 10), canopyMat);
      rod.position.set(p.x, wallHeight - 2 - rodLen / 2, p.z);
      group.add(rod);

      const shade = new THREE.Mesh(new THREE.CylinderGeometry(6, 13, 14, 24, 1, true), shadeMat);
      shade.position.set(p.x, p.dropToY + 7, p.z);
      group.add(shade);

      const bulb = new THREE.Mesh(new THREE.SphereGeometry(3.5, 16, 12), bulbMat);
      bulb.position.set(p.x, p.dropToY + 4, p.z);
      group.add(bulb);
    }
  }

  if (fixtures.coveLoops.length > 0) {
    const coveMat = new THREE.MeshStandardMaterial({
      color: '#fff3d6',
      emissive: new THREE.Color('#ffd58a'),
      emissiveIntensity: isNightOrWarm ? 1.35 : 0.65,
      roughness: 0.3,
    });

    for (const loop of fixtures.coveLoops) {
      for (let i = 0; i < loop.length; i++) {
        const [x1, z1] = loop[i];
        const [x2, z2] = loop[(i + 1) % loop.length];
        const segLen = Math.hypot(x2 - x1, z2 - z1);
        if (segLen < 5) continue;
        const bar = new THREE.Mesh(new THREE.BoxGeometry(segLen, 1.4, 2.2), coveMat);
        bar.position.set((x1 + x2) / 2, wallHeight - 1.0, (z1 + z2) / 2);
        bar.rotation.y = -Math.atan2(z2 - z1, x2 - x1);
        bar.castShadow = false;
        group.add(bar);
      }
    }
  }

  return group;
}

function disposeGroup(group: THREE.Group) {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  group.traverse((obj: any) => {
    if (obj.geometry) geometries.add(obj.geometry);
    if (obj.material) {
      if (Array.isArray(obj.material)) {
        obj.material.forEach((m: THREE.Material) => materials.add(m));
      } else {
        materials.add(obj.material);
      }
    }
  });
  geometries.forEach((g) => g.dispose());
  materials.forEach((m) => m.dispose());
}

/**
 * Puente aislado de captura para Render AI (Nano Banana 3).
 * Inyecta temporalmente cámara 1ª persona, techo, luminarias y captura máscara
 * de vidrios de ventanas, restaurando 100% la escena en `finally`.
 */
export const NanoBananaCaptureBridge: React.FC = () => {
  const { gl, scene, camera } = useThree();

  useEffect(() => {
    activeNanoBananaBridge = async (options: NanoBananaCaptureOptions) => {
      const kitchenState = useKitchenStore.getState();
      const {
        cameraMode,
        cameraPose,
        bypassRearWall = true,
        includeCeiling = false,
        ceilingLighting = 'smooth_clean',
        lightingMood = '',
        targetWidth = options.isPreview ? 768 : 1536,
        targetHeight = options.isPreview ? 432 : 864,
        generateWindowMask = false,
      } = options;

      const targetAspect = targetWidth / targetHeight;
      const isNightOrWarm =
        lightingMood.toLowerCase().includes('noche') ||
        lightingMood.toLowerCase().includes('atardecer');

      // Guardar estado original de WebGL y escena
      const origSize = new THREE.Vector2();
      gl.getSize(origSize);
      const origPixelRatio = gl.getPixelRatio();
      const origToneMapping = gl.toneMapping;
      const origToneExposure = gl.toneMappingExposure;

      const persCam = (camera as THREE.PerspectiveCamera).isPerspectiveCamera
        ? (camera as THREE.PerspectiveCamera)
        : null;
      const origAspect = persCam ? persCam.aspect : 16 / 9;

      // Guardar estado original de visibilidad y opacidad de muros
      const savedWalls: Array<{
        obj: THREE.Object3D;
        visible: boolean;
        childMats: Array<{ mesh: THREE.Mesh; transparent: boolean; opacity: number; depthWrite: boolean }>;
      }> = [];

      let tempCeilingGroup: THREE.Group | null = null;
      let renderCamera: THREE.Camera = camera;

      try {
        // 1. Preparar cámara de captura
        if (cameraMode === 'first_person_interior' && cameraPose) {
          const finalXZ = bypassRearWall
            ? applyRearWallPullBack(cameraPose, 55)
            : cameraPose.pos;
          const tempCam = new THREE.PerspectiveCamera(
            cameraPose.fov || 54,
            targetAspect,
            5,
            40000
          );
          tempCam.position.set(finalXZ[0], cameraPose.eyeHeightCm || 158, finalXZ[1]);
          tempCam.up.set(0, 1, 0);
          tempCam.lookAt(
            cameraPose.target[0],
            cameraPose.targetHeightCm || 132,
            cameraPose.target[1]
          );
          tempCam.updateProjectionMatrix();
          tempCam.updateMatrixWorld(true);
          renderCamera = tempCam;

          // Evaluar visibilidad de muros según la nueva cámara 1ª persona
          scene.traverse((obj) => {
            if (obj.userData?.isKitchenWallBody) {
              const childMats: Array<{
                mesh: THREE.Mesh;
                transparent: boolean;
                opacity: number;
                depthWrite: boolean;
              }> = [];
              obj.traverse((ch: any) => {
                if (ch.isMesh && ch.material && !Array.isArray(ch.material)) {
                  childMats.push({
                    mesh: ch,
                    transparent: Boolean(ch.material.transparent),
                    opacity: Number(ch.material.opacity ?? 1),
                    depthWrite: Boolean(ch.material.depthWrite ?? true),
                  });
                }
              });
              savedWalls.push({ obj, visible: obj.visible, childMats });

              const isInterior = Boolean(obj.userData.isInteriorWall);
              const wcx = Number(obj.userData.wallCenterX) || 0;
              const wcz = Number(obj.userData.wallCenterZ) || 0;
              const normal = obj.userData.inwardNormal as [number, number] | undefined;

              if (!isInterior && normal) {
                const dot =
                  (tempCam.position.x - wcx) * normal[0] +
                  (tempCam.position.z - wcz) * normal[1];
                // Si la cámara está detrás de un muro perimetral (o muy pegada al retroceder), ocultarlo
                obj.visible = bypassRearWall ? dot > 8 : dot > -5;
              } else {
                // Muros interiores y muros frente a la cámara siempre sólidos para render realista
                obj.visible = true;
                for (const cm of childMats) {
                  const mat: any = cm.mesh.material;
                  if (!mat.wireframe) {
                    mat.transparent = false;
                    mat.opacity = 1.0;
                    mat.depthWrite = true;
                  }
                }
              }
            }
          });
        } else if (persCam) {
          persCam.aspect = targetAspect;
          persCam.updateProjectionMatrix();
        }

        // 2. Inyectar techo temporal + luminarias si está activo
        if (includeCeiling) {
          tempCeilingGroup = buildTempCeilingGroup(
            kitchenState.roomConfig,
            kitchenState.cabinets,
            ceilingLighting,
            isNightOrWarm
          );
          scene.add(tempCeilingGroup);
        }

        // 3. Configurar WebGL limpio y capturar frame principal
        gl.toneMapping = THREE.ACESFilmicToneMapping;
        gl.toneMappingExposure = 1.05;
        gl.setPixelRatio(1);
        gl.setSize(targetWidth, targetHeight, false);
        gl.render(scene, renderCamera);

        const imageDataUrl = gl.domElement.toDataURL('image/png', 1.0);

        // 4. Opcional: Captura de máscara binaria de vidrios de ventana (blanco = vidrio visible, negro = interior bloqueado)
        let windowMaskDataUrl: string | undefined;
        if (generateWindowMask) {
          const savedBackground = scene.background;
          const savedMaterials: Array<{ mesh: THREE.Mesh; material: THREE.Material | THREE.Material[] }> = [];
          const hiddenHelpers: Array<{ obj: THREE.Object3D; visible: boolean }> = [];

          const whiteMaskMat = new THREE.MeshBasicMaterial({
            color: 0xffffff,
            side: THREE.DoubleSide,
            toneMapped: false,
          });
          const blackMaskMat = new THREE.MeshBasicMaterial({
            color: 0x000000,
            side: THREE.DoubleSide,
            toneMapped: false,
          });

          let foundGlass = false;
          try {
            scene.background = new THREE.Color(0x000000);
            scene.traverse((obj: any) => {
              if (!obj.visible) return;
              if (obj.isLine || obj.isLineSegments || obj.isGridHelper || obj.isSprite) {
                hiddenHelpers.push({ obj, visible: obj.visible });
                obj.visible = false;
                return;
              }
              if (obj.isMesh && obj.material) {
                savedMaterials.push({ mesh: obj, material: obj.material });
                if (obj.userData?.isWindowGlass) {
                  foundGlass = true;
                  obj.material = whiteMaskMat;
                } else {
                  obj.material = blackMaskMat;
                }
              }
            });

            if (foundGlass) {
              gl.toneMapping = THREE.NoToneMapping;
              gl.render(scene, renderCamera);
              windowMaskDataUrl = gl.domElement.toDataURL('image/png', 1.0);
            }
          } finally {
            scene.background = savedBackground;
            for (const item of savedMaterials) {
              item.mesh.material = item.material;
            }
            for (const h of hiddenHelpers) {
              h.obj.visible = h.visible;
            }
            whiteMaskMat.dispose();
            blackMaskMat.dispose();
          }
        }

        return {
          imageDataUrl,
          windowMaskDataUrl,
          aspectRatio: '16:9',
          width: targetWidth,
          height: targetHeight,
        };
      } finally {
        // Restaurar escena 3D al estado exacto del editor sin ningún efecto colateral
        if (tempCeilingGroup) {
          scene.remove(tempCeilingGroup);
          disposeGroup(tempCeilingGroup);
        }

        for (const w of savedWalls) {
          w.obj.visible = w.visible;
          for (const cm of w.childMats) {
            const mat: any = cm.mesh.material;
            mat.transparent = cm.transparent;
            mat.opacity = cm.opacity;
            mat.depthWrite = cm.depthWrite;
          }
        }

        gl.setPixelRatio(origPixelRatio);
        gl.setSize(origSize.x, origSize.y, true);
        gl.toneMapping = origToneMapping;
        gl.toneMappingExposure = origToneExposure;

        if (persCam) {
          persCam.aspect = origAspect;
          persCam.updateProjectionMatrix();
        }
        gl.render(scene, camera);
      }
    };

    return () => {
      activeNanoBananaBridge = null;
    };
  }, [gl, scene, camera]);

  return null;
};
