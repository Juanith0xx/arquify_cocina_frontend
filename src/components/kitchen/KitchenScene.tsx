import React, { useState, useEffect, useRef } from 'react';
import { Canvas, useThree, useFrame } from '@react-three/fiber';
import { Edges, OrthographicCamera, PerspectiveCamera, OrbitControls, Environment, Grid, Line, Text } from '@react-three/drei';
import { preloadFont } from 'troika-three-text';
import * as THREE from 'three';

// Precarga silenciosa en segundo plano para eliminar la suspensión de Troika/Drei al insertar el primer mueble
try {
  preloadFont({ characters: '0123456789.,MODcmPtaCiegoABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz:+-×/ ⚠️✛' }, () => {});
} catch {
  // Ignorar en entornos sin soporte de workers
}
import { useKitchenStore } from '../../store/kitchenStore';
import { useAdminStore } from '../../store/adminStore';
import { useStore } from '../../store';
import { Wall } from './Wall';
import { Cabinet } from './Cabinet';
import { CabinetRevealWrapper, KitchenFinishingReveal } from './CabinetRevealWrapper';
import { KitchenSocle } from './KitchenSocle';
import { KitchenRunDimensions } from './KitchenRunDimensions';
import { KitchenSpatialDimensions } from './KitchenSpatialDimensions';
import { RoomFloorAndDimensions } from './RoomFloorAndDimensions';
import { ArchitecturalElementsRenderer } from './ArchitecturalElementsRenderer';
import { KitchenCountertop3D } from './KitchenCountertop3D';
import { KitchenIslandBackPanel } from './KitchenIslandBackPanel';
import { KitchenAuxiliaryCountertop3D } from './KitchenAuxiliaryCountertop3D';
import {
  getAvailableRunsForAuxCountertop,
  getAuxCountertopMainSlabWorldCenter,
  inspectIslandFlushRequirementForAuxL,
  resolveAuxiliaryCountertopGeometry,
  resolveAuxCountertopDragTarget,
} from '../../utils/auxiliaryCountertopGeometry';
import { ContinuousRunInfo } from '../../utils/countertopNesting';
import { KitchenMepScene } from './KitchenMepScene';
import { StudioCapturePipeline } from '../common/StudioCapturePipeline';
import { NanoBananaCaptureBridge } from '../common/NanoBananaCaptureBridge';
import { resolvePlacement, getCabinetSpecsFromTool, getWallInwardNormal, getWallInteriorSpan, getOverlappingCabinetIds, constrainInsideRoomAndWalls, getCabinetBox2D, checkOBBCollision } from '../../utils/kitchenCollision';

function projectPointOntoWall(px: number, pz: number, walls: any[], maxDist: number = 25) {
  let bestProj: [number, number] | null = null;
  let bestDist = Infinity;
  let bestAngle = 0;
  let matchedWallId: string | null = null;

  for (const w of walls) {
    const [x1, z1] = w.start;
    const [x2, z2] = w.end;
    const dx = x2 - x1;
    const dz = z2 - z1;
    const lenSq = dx * dx + dz * dz;
    if (lenSq < 1) continue;
    const u = Math.max(0, Math.min(1, ((px - x1) * dx + (pz - z1) * dz) / lenSq));
    const projX = x1 + u * dx;
    const projZ = z1 + u * dz;
    const dist = Math.hypot(px - projX, pz - projZ);
    if (dist < maxDist && dist < bestDist) {
      bestDist = dist;
      bestProj = [Math.round(projX * 10) / 10, Math.round(projZ * 10) / 10];
      bestAngle = Math.atan2(dz, dx);
      matchedWallId = w.id;
    }
  }

  return bestProj ? { point: bestProj, angle: bestAngle, wallId: matchedWallId, dist: bestDist } : null;
}

function SceneContent({ theme = 'dark', cameraBridgeRef }: { theme?: 'dark' | 'light'; cameraBridgeRef?: React.MutableRefObject<THREE.Camera | null> }) {
  const { viewMode, toolMode, walls, cabinets, addWall, drawingStart, setDrawingStart, addCabinet, setToolMode, setActiveCabinet, roomConfig, activeCabinetId, addArchitecturalElement, draggingArchElementId, draggingCabinetId, setDraggingCabinetId, updateCabinet, architecturalElements, activeArchElementId, setActiveArchElement, setActiveWall, activeWallId, draggingWallId, setDraggingWallId, updateWall, draggingAuxCountertopId, multiSelectMode } = useKitchenStore();
  const [currentMousePos, setCurrentMousePos] = useState<[number, number] | null>(null);
  const lastMousePosRef = useRef<[number, number] | null>(null);
  const [isShiftDown, setIsShiftDown] = useState(false);
  const [ghostCabinet, setGhostCabinet] = useState<{
    pos: [number, number, number];
    rot: number;
    isColliding?: boolean;
    wallId?: string;
    offset?: number;
    wallThickness?: number;
    inwardSign?: number;
  } | null>(null);
  const [dragBlockedState, setDragBlockedState] = useState<{
    pos: [number, number, number];
    rot: number;
    width: number;
    height: number;
    depth: number;
  } | null>(null);
  const dragBlockedRef = useRef<boolean>(false);
  const lastPlacementPointerRef = useRef<{ x: number; y: number } | null>(null);

  const overlapMap = React.useMemo(() => getOverlappingCabinetIds(cabinets), [cabinets]);

  useEffect(() => {
    const handleShift = (e: KeyboardEvent) => setIsShiftDown(e.shiftKey);
    window.addEventListener('keydown', handleShift);
    window.addEventListener('keyup', handleShift);
    return () => {
      window.removeEventListener('keydown', handleShift);
      window.removeEventListener('keyup', handleShift);
    };
  }, []);
  const { camera, raycaster, pointer, scene, size } = useThree();

  const is2D = viewMode === '2d';
  const controls2dRef = useRef<any>(null);
  const controls3dRef = useRef<any>(null);

  const roomBounds = React.useMemo(() => {
    const vertices = roomConfig?.vertices && roomConfig.vertices.length >= 3
      ? roomConfig.vertices
      : [
          { id: 'v1', x: -250, y: -200 },
          { id: 'v2', x: 250, y: -200 },
          { id: 'v3', x: 250, y: 200 },
          { id: 'v4', x: -250, y: 200 },
        ];
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    vertices.forEach((v) => {
      if (v.x < minX) minX = v.x;
      if (v.x > maxX) maxX = v.x;
      if (v.y < minY) minY = v.y;
      if (v.y > maxY) maxY = v.y;
    });
    const centerX = (minX + maxX) / 2;
    const centerZ = (minY + maxY) / 2;
    const width = maxX - minX;
    const height = maxY - minY;
    return { minX, maxX, minY, maxY, centerX, centerZ, width, height };
  }, [roomConfig?.vertices]);

  const ideal2DZoom = React.useMemo(() => {
    const contentW = (roomBounds.width || 500) + 180;
    const contentH = (roomBounds.height || 400) + 190;
    const w = size.width || 1200;
    const h = size.height || 800;
    const fitFactor = 0.82;
    const zX = (w / contentW) * fitFactor;
    const zY = (h / contentH) * fitFactor;
    return Math.max(0.4, Math.min(2.5, Math.min(zX, zY)));
  }, [roomBounds.width, roomBounds.height, size.width, size.height]);

  useEffect(() => {
    if (camera) {
      camera.far = 40000;
      if (is2D) {
        camera.position.set(roomBounds.centerX, 1500, roomBounds.centerZ);
        camera.up.set(0, 0, -1);
        camera.lookAt(roomBounds.centerX, 0, roomBounds.centerZ);
        if ((camera as any).isOrthographicCamera) {
          (camera as THREE.OrthographicCamera).zoom = ideal2DZoom;
        }
        if (controls2dRef.current) {
          controls2dRef.current.target.set(roomBounds.centerX, 0, roomBounds.centerZ);
          controls2dRef.current.update();
        }
      }
      camera.updateProjectionMatrix();
    }
  }, [is2D, roomBounds.centerX, roomBounds.centerZ, ideal2DZoom, camera]);

  const dynamicGroundSize = React.useMemo(() => {
    const baseW = Math.max(roomBounds.width || 500, 500);
    const baseH = Math.max(roomBounds.height || 400, 400);
    const maxDim = Math.max(baseW, baseH);
    return Math.max(15000, maxDim * 4);
  }, [roomBounds.width, roomBounds.height]);

  const groundPlaneMath = React.useMemo(() => new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), []);
  const dragPlaneMath = React.useMemo(() => new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), []);
  const intersectPoint = React.useMemo(() => new THREE.Vector3(), []);

  const effectiveWalls = React.useMemo(() => {
    if (walls && walls.length > 0) return walls;
    if (roomConfig?.vertices && roomConfig.vertices.length >= 3) {
      return roomConfig.vertices.map((v, i, arr) => {
        const next = arr[(i + 1) % arr.length];
        return {
          id: `wall_v_${i}`,
          start: [v.x, v.y] as [number, number],
          end: [next.x, next.y] as [number, number],
          thickness: roomConfig.wallThickness || 20,
          height: roomConfig.wallHeight || 250,
        };
      });
    }
    return [];
  }, [walls, roomConfig]);

  // Controlador aislado de cámara 3D para comandos de Ettore (grados, presets y enfoque suave)
  const cameraAnimRef = useRef<{
    startTime: number;
    duration: number;
    startRadius: number;
    endRadius: number;
    startPhi: number;
    endPhi: number;
    startTheta: number;
    endTheta: number;
    startTarget: THREE.Vector3;
    endTarget: THREE.Vector3;
  } | null>(null);
  const pendingCameraCmdRef = useRef<any>(null);
  const camTmpTargetRef = useRef(new THREE.Vector3());
  const camTmpOffsetRef = useRef(new THREE.Vector3());

  const applyAiCameraCommand = React.useCallback((cmd: any) => {
    if (!cmd || typeof cmd !== 'object') return;
    const controls = controls3dRef.current;
    if (is2D || !controls || !camera) {
      pendingCameraCmdRef.current = cmd;
      return;
    }

    const degToRad = (d: number) => (d * Math.PI) / 180;
    const clampElevationDeg = (d: number) => Math.max(5, Math.min(85, d));
    const normalizeShortestDelta = (delta: number) => {
      let d = delta % (Math.PI * 2);
      if (d > Math.PI) d -= Math.PI * 2;
      if (d < -Math.PI) d += Math.PI * 2;
      return d;
    };

    const startTarget = controls.target.clone();
    const startOffset = camera.position.clone().sub(startTarget);
    const startSpherical = new THREE.Spherical().setFromVector3(
      startOffset.lengthSq() > 1 ? startOffset : new THREE.Vector3(460, 360, 560)
    );

    const roomDiag = Math.hypot(
      Math.max(roomBounds.width || 500, 260),
      Math.max(roomBounds.height || 400, 260)
    );
    const roomFitRadius = Math.max(580, Math.min(2400, roomDiag * 1.25));

    let endTarget = startTarget.clone();
    let endRadius = Math.max(120, startSpherical.radius || roomFitRadius);
    let endPhi = startSpherical.phi;
    let endTheta = startSpherical.theta;
    let useShortestTheta = false;

    switch (cmd.preset) {
      case 'isometric_aerial':
        endTheta = degToRad(42);
        endPhi = degToRad(90 - 48);
        endRadius = roomFitRadius * 1.05;
        endTarget.set(roomBounds.centerX, 45, roomBounds.centerZ);
        useShortestTheta = true;
        break;
      case 'aerial_top':
        endTheta = degToRad(0);
        endPhi = degToRad(90 - 82);
        endRadius = roomFitRadius * 1.15;
        endTarget.set(roomBounds.centerX, 20, roomBounds.centerZ);
        useShortestTheta = true;
        break;
      case 'front':
        endTheta = degToRad(0);
        endPhi = degToRad(90 - 20);
        endRadius = roomFitRadius * 0.95;
        endTarget.set(roomBounds.centerX, 85, roomBounds.centerZ);
        useShortestTheta = true;
        break;
      case 'back':
        endTheta = degToRad(180);
        endPhi = degToRad(90 - 20);
        endRadius = roomFitRadius * 0.95;
        endTarget.set(roomBounds.centerX, 85, roomBounds.centerZ);
        useShortestTheta = true;
        break;
      case 'right':
        endTheta = degToRad(90);
        endPhi = degToRad(90 - 20);
        endRadius = roomFitRadius * 0.95;
        endTarget.set(roomBounds.centerX, 85, roomBounds.centerZ);
        useShortestTheta = true;
        break;
      case 'left':
        endTheta = degToRad(-90);
        endPhi = degToRad(90 - 20);
        endRadius = roomFitRadius * 0.95;
        endTarget.set(roomBounds.centerX, 85, roomBounds.centerZ);
        useShortestTheta = true;
        break;
      case 'eye_level':
        endPhi = degToRad(90 - 10);
        endRadius = Math.max(260, Math.min(roomFitRadius * 0.68, 560));
        endTarget.set(roomBounds.centerX, 115, roomBounds.centerZ);
        break;
      case 'reset':
        endTheta = degToRad(39.4);
        endPhi = degToRad(90 - 26.4);
        endRadius = roomFitRadius;
        endTarget.set(roomBounds.centerX, 30, roomBounds.centerZ);
        useShortestTheta = true;
        break;
    }

    if (typeof cmd.wallLabel === 'string' && cmd.wallLabel.trim()) {
      const wanted = cmd.wallLabel.trim().toUpperCase();
      const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
      let perimIdx = 0;
      let intIdx = 0;
      const poly = roomConfig?.vertices?.map((v) => [v.x, v.y] as [number, number]) || [];
      let matchedWall: any = null;
      for (const w of effectiveWalls) {
        const isInterior = Boolean(
          (w as any).isInterior || (w.id && !w.id.startsWith('wall_v_') && !/^wall_\d+_/.test(w.id))
        );
        let label = '';
        if (isInterior) {
          const tMatch = w.id?.match(/wall_interior_(T\d+)/i);
          label = tMatch?.[1] ? tMatch[1].toUpperCase() : `T${intIdx + 1}`;
          intIdx++;
        } else {
          const vMatch = w.id?.match(/^wall_v_(\d+)$/i);
          const idx = vMatch ? parseInt(vMatch[1], 10) : perimIdx;
          label = idx < 26 ? letters[idx] : letters[Math.floor(idx / 26) - 1] + letters[idx % 26];
          perimIdx++;
        }
        if (label === wanted) {
          matchedWall = w;
          break;
        }
      }
      if (matchedWall) {
        const [x1, z1] = matchedWall.start;
        const [x2, z2] = matchedWall.end;
        const inward = getWallInwardNormal(x1, z1, x2, z2, poly);
        endTheta = Math.atan2(inward[0], inward[1]);
        endPhi = degToRad(90 - 18);
        endTarget.set((x1 + x2) / 2, 100, (z1 + z2) / 2);
        endRadius = Math.max(320, Math.min(roomFitRadius, Math.hypot(x2 - x1, z2 - z1) * 1.15));
        useShortestTheta = true;
      }
    }

    if (cmd.focusTarget === 'island') {
      const islandCabs = cabinets.filter((c) => c.type === 'island');
      if (islandCabs.length > 0) {
        let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
        let sumX = 0, sumZ = 0;
        islandCabs.forEach((c) => {
          const [cx, , cz] = c.position;
          sumX += cx;
          sumZ += cz;
          if (cx < minX) minX = cx;
          if (cx > maxX) maxX = cx;
          if (cz < minZ) minZ = cz;
          if (cz > maxZ) maxZ = cz;
        });
        endTarget.set(sumX / islandCabs.length, 65, sumZ / islandCabs.length);
        if (!cmd.preset) {
          const span = Math.hypot(maxX - minX + 90, maxZ - minZ + 90);
          endRadius = Math.min(endRadius, Math.max(300, span * 1.6));
        }
      }
    } else if (cmd.focusTarget === 'room' && !cmd.preset && !cmd.wallLabel) {
      endTarget.set(roomBounds.centerX, 60, roomBounds.centerZ);
    }

    if (typeof cmd.azimuthDeg === 'number' && Number.isFinite(cmd.azimuthDeg)) {
      endTheta = degToRad(cmd.azimuthDeg);
      useShortestTheta = true;
    }
    if (typeof cmd.elevationDeg === 'number' && Number.isFinite(cmd.elevationDeg)) {
      endPhi = degToRad(90 - clampElevationDeg(cmd.elevationDeg));
    }

    if (useShortestTheta) {
      endTheta = startSpherical.theta + normalizeShortestDelta(endTheta - startSpherical.theta);
    }
    if (typeof cmd.deltaAzimuthDeg === 'number' && Number.isFinite(cmd.deltaAzimuthDeg)) {
      endTheta += degToRad(cmd.deltaAzimuthDeg);
    }
    if (typeof cmd.deltaElevationDeg === 'number' && Number.isFinite(cmd.deltaElevationDeg)) {
      const currentElevDeg = 90 - (endPhi * 180) / Math.PI;
      endPhi = degToRad(90 - clampElevationDeg(currentElevDeg + cmd.deltaElevationDeg));
    }
    if (typeof cmd.zoomFactor === 'number' && Number.isFinite(cmd.zoomFactor) && cmd.zoomFactor > 0) {
      const safeFactor = Math.max(0.25, Math.min(4.0, cmd.zoomFactor));
      endRadius = Math.max(120, Math.min(8000, endRadius * safeFactor));
    }

    endPhi = Math.max(degToRad(5), Math.min(Math.PI / 2 - 0.08, endPhi));

    cameraAnimRef.current = {
      startTime: performance.now(),
      duration: 620,
      startRadius: startSpherical.radius || roomFitRadius,
      endRadius,
      startPhi: startSpherical.phi,
      endPhi,
      startTheta: startSpherical.theta,
      endTheta,
      startTarget,
      endTarget,
    };
  }, [is2D, camera, roomBounds, effectiveWalls, roomConfig, cabinets]);

  const applyAiCameraCommandRef = useRef(applyAiCameraCommand);
  applyAiCameraCommandRef.current = applyAiCameraCommand;

  useEffect(() => {
    const handleCameraEvent = (ev: Event) => {
      const detail = (ev as CustomEvent)?.detail;
      if (detail) {
        applyAiCameraCommandRef.current(detail);
      }
    };
    window.addEventListener('arquify:kitchen-camera-command', handleCameraEvent);
    return () => {
      window.removeEventListener('arquify:kitchen-camera-command', handleCameraEvent);
    };
  }, []);

  useEffect(() => {
    if (is2D) {
      cameraAnimRef.current = null;
      return;
    }
    const controls = controls3dRef.current;
    if (!controls) return;
    const cancelAnim = () => {
      cameraAnimRef.current = null;
    };
    controls.addEventListener('start', cancelAnim);
    return () => {
      controls.removeEventListener('start', cancelAnim);
    };
  }, [is2D]);

  useFrame(() => {
    if (is2D || !controls3dRef.current) return;
    if (pendingCameraCmdRef.current) {
      const pending = pendingCameraCmdRef.current;
      pendingCameraCmdRef.current = null;
      applyAiCameraCommandRef.current(pending);
    }
    const anim = cameraAnimRef.current;
    if (!anim) return;

    const rawT = Math.min(1, (performance.now() - anim.startTime) / anim.duration);
    const t = 1 - Math.pow(1 - rawT, 3);

    const r = anim.startRadius + (anim.endRadius - anim.startRadius) * t;
    const phi = anim.startPhi + (anim.endPhi - anim.startPhi) * t;
    const theta = anim.startTheta + (anim.endTheta - anim.startTheta) * t;

    const target = camTmpTargetRef.current.lerpVectors(anim.startTarget, anim.endTarget, t);
    const offset = camTmpOffsetRef.current.setFromSphericalCoords(r, phi, theta);

    controls3dRef.current.target.copy(target);
    camera.position.copy(target).add(offset);
    controls3dRef.current.update();

    if (rawT >= 1) {
      cameraAnimRef.current = null;
    }
  });

  // Clamping y alineación no-rebote contra muros perimetrales exteriores con contacto a ras
  const clampWallAgainstPerimeters = React.useCallback((
    start: [number, number],
    end: [number, number],
    thickness: number
  ): { start: [number, number]; end: [number, number] } => {
    const perimeterWalls = effectiveWalls.filter(
      (w) => !w.isInterior && (w.id.startsWith('wall_v_') || /^wall_\d+_/.test(w.id))
    );
    const halfThick = thickness / 2;
    const poly = roomConfig?.vertices?.map((v) => [v.x, v.y] as [number, number]) || [];

    const dx = end[0] - start[0];
    const dz = end[1] - start[1];
    const wLen = Math.hypot(dx, dz);
    if (wLen < 1) return { start, end };

    const uX = dx / wLen;
    const uZ = dz / wLen;
    const nX = -uZ;
    const nZ = uX;

    let clampedStart: [number, number] = [start[0], start[1]];
    let clampedEnd: [number, number] = [end[0], end[1]];

    for (const pw of perimeterWalls) {
      const [px1, pz1] = pw.start;
      const [px2, pz2] = pw.end;
      const pwLen = Math.hypot(px2 - px1, pz2 - pz1);
      if (pwLen < 1) continue;
      const pwUx = (px2 - px1) / pwLen;
      const pwUz = (pz2 - pz1) / pwLen;
      const [pwnX, pwnZ] = getWallInwardNormal(px1, pz1, px2, pz2, poly);
      const pwThick = pw.thickness || 20;
      const reqClearance = pwThick / 2;

      const testCorners: [number, number][] = [
        [clampedStart[0] + nX * halfThick, clampedStart[1] + nZ * halfThick],
        [clampedStart[0] - nX * halfThick, clampedStart[1] - nZ * halfThick],
        [clampedEnd[0] + nX * halfThick, clampedEnd[1] + nZ * halfThick],
        [clampedEnd[0] - nX * halfThick, clampedEnd[1] - nZ * halfThick],
      ];

      let maxPenetration = 0;
      let minDistToInnerFace = Infinity;

      for (const [tcX, tcZ] of testCorners) {
        const s = (tcX - px1) * pwUx + (tcZ - pz1) * pwUz;
        if (s >= -10 && s <= pwLen + 10) {
          const normDist = (tcX - px1) * pwnX + (tcZ - pz1) * pwnZ;
          if (normDist < reqClearance) {
            const pen = reqClearance - normDist;
            if (pen > maxPenetration) {
              maxPenetration = pen;
            }
          } else {
            const distToFace = normDist - reqClearance;
            if (distToFace < minDistToInnerFace) {
              minDistToInnerFace = distToFace;
            }
          }
        }
      }

      if (maxPenetration > 0) {
        clampedStart[0] += maxPenetration * pwnX;
        clampedStart[1] += maxPenetration * pwnZ;
        clampedEnd[0] += maxPenetration * pwnX;
        clampedEnd[1] += maxPenetration * pwnZ;
      } else if (minDistToInnerFace >= 0 && minDistToInnerFace <= 3.0) {
        clampedStart[0] -= minDistToInnerFace * pwnX;
        clampedStart[1] -= minDistToInnerFace * pwnZ;
        clampedEnd[0] -= minDistToInnerFace * pwnX;
        clampedEnd[1] -= minDistToInnerFace * pwnZ;
      }
    }

    return { start: clampedStart, end: clampedEnd };
  }, [effectiveWalls, roomConfig]);

  // Proyección precisa sobre la cara interior de los muros visibles para puertas, ventanas y pilares
  const findArchPlacementOnWalls = React.useCallback((
    archWidth: number,
    archHeight: number,
    archElevation: number,
    archType: 'door' | 'window' | 'pillar',
    groundPoint: [number, number] | null
  ): {
    pos: [number, number, number];
    rot: number;
    wallId: string;
    offset: number;
    wallThickness: number;
    inwardSign: number;
  } | null => {
    if (!effectiveWalls || effectiveWalls.length === 0) return null;
    const poly = roomConfig?.vertices?.map(v => [v.x, v.y] as [number, number]) || [];
    const defaultY = archElevation + archHeight / 2;
    const camPos = camera.position;
    const rayOrigin = raycaster.ray.origin;
    const rayDir = raycaster.ray.direction;

    const isWallVisibleForRay = (w: any, cx: number, cz: number, inwardNormal: [number, number]) => {
      if (is2D) return true;
      const isInteriorWall = Boolean(w.isInterior || (w.id && !w.id.startsWith('wall_v_') && !/^wall_\d+_/.test(w.id)));
      if (isInteriorWall) return true;
      const camDot = (camPos.x - cx) * inwardNormal[0] + (camPos.z - cz) * inwardNormal[1];
      return camDot > -5;
    };

    let bestWall: any = null;
    let bestRawS = 0;
    let bestRayDist = Infinity;

    // 1. Raycast en 3D contra el plano de la cara interior de cada muro visible (elige el impacto más cercano a cámara)
    if (!is2D) {
      const planeHit = new THREE.Vector3();
      for (const w of effectiveWalls) {
        const [x1, z1] = w.start;
        const [x2, z2] = w.end;
        const wLen = Math.hypot(x2 - x1, z2 - z1);
        if (wLen < 10) continue;

        const inwardNormal = getWallInwardNormal(x1, z1, x2, z2, poly);
        const cx = (x1 + x2) / 2;
        const cz = (z1 + z2) / 2;
        if (!isWallVisibleForRay(w, cx, cz, inwardNormal)) continue;

        const wallThick = w.thickness || 20;
        const isInteriorWall = Boolean(w.isInterior || (w.id && !w.id.startsWith('wall_v_') && !/^wall_\d+_/.test(w.id)));
        const camDot = (camPos.x - cx) * inwardNormal[0] + (camPos.z - cz) * inwardNormal[1];
        const faceSign = isInteriorWall ? (camDot >= 0 ? 1 : -1) : 1;

        const faceX = cx + faceSign * inwardNormal[0] * (wallThick / 2);
        const faceZ = cz + faceSign * inwardNormal[1] * (wallThick / 2);

        const wallPlane = new THREE.Plane().setFromNormalAndCoplanarPoint(
          new THREE.Vector3(inwardNormal[0] * faceSign, 0, inwardNormal[1] * faceSign),
          new THREE.Vector3(faceX, defaultY, faceZ)
        );

        if (raycaster.ray.intersectPlane(wallPlane, planeHit)) {
          const toHitX = planeHit.x - rayOrigin.x;
          const toHitY = planeHit.y - rayOrigin.y;
          const toHitZ = planeHit.z - rayOrigin.z;
          const rayT = toHitX * rayDir.x + toHitY * rayDir.y + toHitZ * rayDir.z;
          if (rayT <= 0) continue;

          const uX = (x2 - x1) / wLen;
          const uZ = (z2 - z1) / wLen;
          const s = (planeHit.x - x1) * uX + (planeHit.z - z1) * uZ;
          const span = getWallInteriorSpan(w, effectiveWalls, poly);
          const wHeight = w.height || 250;

          if (s >= span.sInnerStart - 25 && s <= span.sInnerEnd + 25 && planeHit.y >= -20 && planeHit.y <= wHeight + 40) {
            if (rayT < bestRayDist) {
              bestRayDist = rayT;
              bestWall = w;
              bestRawS = s;
            }
          }
        }
      }
    }

    // 2. Fallback por proyección desde el piso (en modo 2D o cuando el puntero apunta al suelo junto a un muro)
    if (!bestWall && groundPoint) {
      const [rawX, rawZ] = groundPoint;
      let minFloorDist = Infinity;
      for (const w of effectiveWalls) {
        const [x1, z1] = w.start;
        const [x2, z2] = w.end;
        const wLen = Math.hypot(x2 - x1, z2 - z1);
        if (wLen < 10) continue;

        const inwardNormal = getWallInwardNormal(x1, z1, x2, z2, poly);
        const cx = (x1 + x2) / 2;
        const cz = (z1 + z2) / 2;
        if (!isWallVisibleForRay(w, cx, cz, inwardNormal)) continue;

        const uX = (x2 - x1) / wLen;
        const uZ = (z2 - z1) / wLen;
        const span = getWallInteriorSpan(w, effectiveWalls, poly);
        const s = (rawX - x1) * uX + (rawZ - z1) * uZ;
        const sProj = Math.max(span.sInnerStart, Math.min(span.sInnerEnd, s));
        const wallThick = w.thickness || 20;
        const pX = x1 + sProj * uX + inwardNormal[0] * (wallThick / 2);
        const pZ = z1 + sProj * uZ + inwardNormal[1] * (wallThick / 2);
        const dist = Math.hypot(rawX - pX, rawZ - pZ);

        if (dist < minFloorDist) {
          minFloorDist = dist;
          bestWall = w;
          bestRawS = s;
        }
      }
    }

    if (!bestWall) return null;

    const [x1, z1] = bestWall.start;
    const [x2, z2] = bestWall.end;
    const wLen = Math.hypot(x2 - x1, z2 - z1);
    const uX = (x2 - x1) / wLen;
    const uZ = (z2 - z1) / wLen;
    const inwardNormal = getWallInwardNormal(x1, z1, x2, z2, poly);
    const span = getWallInteriorSpan(bestWall, effectiveWalls, poly);

    const sMin = span.sInnerStart + archWidth / 2;
    const sMax = span.sInnerEnd - archWidth / 2;
    let sClamped: number;
    if (sMin >= sMax) {
      sClamped = (span.sInnerStart + span.sInnerEnd) / 2;
    } else {
      sClamped = Math.max(sMin, Math.min(sMax, bestRawS));
      // Imán de esquina interior para pilares: fija a ras (0 cm) con la cara interior del muro perpendicular
      if (archType === 'pillar') {
        if (sClamped - sMin <= 12) {
          sClamped = sMin;
        } else if (sMax - sClamped <= 12) {
          sClamped = sMax;
        } else {
          sClamped = Math.round(sClamped * 2) / 2;
        }
      } else {
        sClamped = Math.round(sClamped * 2) / 2;
        sClamped = Math.max(sMin, Math.min(sMax, sClamped));
      }
    }

    const pX = x1 + sClamped * uX;
    const pZ = z1 + sClamped * uZ;
    const rot = Math.atan2(x1 - x2, z1 - z2);
    const inwardSign = (-(z2 - z1) * inwardNormal[0] + (x2 - x1) * inwardNormal[1]) >= 0 ? 1 : -1;

    return {
      pos: [pX, defaultY, pZ],
      rot,
      wallId: bestWall.id,
      offset: sClamped - wLen / 2,
      wallThickness: bestWall.thickness || 20,
      inwardSign,
    };
  }, [effectiveWalls, roomConfig, camera, raycaster, is2D]);

  // Al activar la herramienta "Mover", situar de inmediato el ghost y la flecha sobre el mueble activo
  useEffect(() => {
    if (toolMode === 'move_active') {
      if (activeCabinetId) {
        const activeCab = useKitchenStore.getState().cabinets.find(c => c.id === activeCabinetId);
        if (activeCab && Array.isArray(activeCab.position)) {
          setGhostCabinet({
            pos: [Number(activeCab.position[0]) || 0, Number(activeCab.position[1]) || 40, Number(activeCab.position[2]) || 0],
            rot: Number(activeCab.rotation) || 0,
            isColliding: false,
          });
        } else {
          setGhostCabinet({
            pos: [0, 40, 0],
            rot: 0,
            isColliding: false,
          });
        }
      } else if (activeArchElementId) {
        const activeArch = useKitchenStore.getState().architecturalElements.find(a => a.id === activeArchElementId);
        if (activeArch && Array.isArray(activeArch.position)) {
          const w = effectiveWalls.find(
            (wall) => wall.id === activeArch.wallId || `wall_${wall.id}` === activeArch.wallId || wall.id === `wall_${activeArch.wallId}`
          );
          const poly = roomConfig?.vertices?.map(v => [v.x, v.y] as [number, number]) || [];
          const inwardNorm = w ? getWallInwardNormal(w.start[0], w.start[1], w.end[0], w.end[1], poly) : [0, 1];
          const inwardSign = w
            ? (-(w.end[1] - w.start[1]) * inwardNorm[0] + (w.end[0] - w.start[0]) * inwardNorm[1]) >= 0
              ? 1
              : -1
            : 1;
          setGhostCabinet({
            pos: [Number(activeArch.position[0]) || 0, Number(activeArch.position[1]) || (activeArch.elevation + activeArch.height / 2), Number(activeArch.position[2]) || 0],
            rot: Number(activeArch.rotation) || 0,
            isColliding: false,
            wallId: activeArch.wallId,
            offset: activeArch.offset,
            wallThickness: w?.thickness || 20,
            inwardSign,
          });
        } else {
          setGhostCabinet({
            pos: [0, 120, 0],
            rot: 0,
            isColliding: false,
          });
        }
      } else if (activeWallId) {
        setGhostCabinet(null);
      }
    } else if (!toolMode.startsWith('place_')) {
      setGhostCabinet(null);
    }
    lastPlacementPointerRef.current = null;
  }, [toolMode, activeCabinetId, activeArchElementId, activeWallId]);

  const dragInfoRef = useRef<{
    id: string;
    startPointer: { x: number; y: number };
    startHitS: number;
    startOffset: number;
    hasMovedPastThreshold: boolean;
  } | null>(null);
  const cabinetDragRef = useRef<{
    id: string;
    startPointer: { x: number; y: number };
    lastPointer: { x: number; y: number } | null;
    startFloorHit: [number, number];
    startCabPos: [number, number, number];
    dragY: number;
    startRot: number;
    hasMovedPastThreshold: boolean;
    groupStartPositions?: Record<string, [number, number, number]>;
  } | null>(null);
  const wallDragRef = useRef<{
    id: string;
    startPointer: { x: number; y: number };
    startFloorHit: [number, number];
    startWallStart: [number, number];
    startWallEnd: [number, number];
    hasMovedPastThreshold: boolean;
  } | null>(null);
  const auxDragRef = useRef<{
    id: string;
    startPointer: { x: number; y: number };
    lastPointer: { x: number; y: number } | null;
    startFloorHit: [number, number];
    startSlabCenter: [number, number];
    dragY: number;
    runs: ContinuousRunInfo[];
    hasMovedPastThreshold: boolean;
    startAuxSnapshot: {
      targetRunId: string | null;
      attachSide: 'left' | 'right' | 'back';
      wrapFace: 'back';
      alignMode: 'center' | 'flush_back' | 'flush_front';
      offsetAlongFaceCm?: number;
    };
  } | null>(null);

  useEffect(() => {
    const handleGlobalPointerUp = () => {
      const state = useKitchenStore.getState();
      const dragData = auxDragRef.current;
      const draggedId = state.draggingAuxCountertopId || dragData?.id || null;
      if (state.draggingAuxCountertopId) {
        state.setDraggingAuxCountertopId(null);
        if (document.body.style.cursor === 'grabbing') {
          document.body.style.cursor = 'auto';
        }
      }
      if (draggedId && dragData && dragData.id === draggedId && dragData.hasMovedPastThreshold) {
        const auxItem = (state.auxiliaryCountertops || []).find((a) => a.id === draggedId);
        if (auxItem && auxItem.shape === 'l_shape') {
          const targetRun =
            (auxItem.targetRunId
              ? dragData.runs.find((r) => r.id === auxItem.targetRunId)
              : undefined) || dragData.runs[0];
          const flushCheck = inspectIslandFlushRequirementForAuxL(
            targetRun,
            state.countertopConfig,
            state.islandBackConfig
          );
          if (flushCheck?.needsFlushAdjustment) {
            state.setAuxIslandFlushAlert({
              isOpen: true,
              action: 'drag_to_island',
              auxId: draggedId,
              ...flushCheck,
              previousAuxSnapshot: dragData.startAuxSnapshot,
            });
          }
        }
      }
      auxDragRef.current = null;
      if (state.draggingCabinetId) {
        const dragId = state.draggingCabinetId;
        if (state.multiSelectMode && state.selectedCabinetIds.includes(dragId)) {
          if (!cabinetDragRef.current?.hasMovedPastThreshold) {
            state.toggleCabinetSelection(dragId);
          } else {
            const finalPositions: Record<string, [number, number, number]> = {};
            const selSet = new Set(state.selectedCabinetIds);
            for (const c of state.cabinets) {
              if (selSet.has(c.id)) {
                finalPositions[c.id] = [c.position[0], c.position[1], c.position[2]];
              }
            }
            state.commitMoveCabinetsBatch(finalPositions);
          }
          state.setDraggingCabinetId(null);
        } else {
          const cab = state.cabinets.find((c) => c.id === dragId);
          if (cab) {
            state.updateCabinet(dragId, {
              position: cab.position,
              rotation: cab.rotation,
            });
          }
          state.setDraggingCabinetId(null);
        }
      }
      cabinetDragRef.current = null;
      if (dragBlockedRef.current) {
        dragBlockedRef.current = false;
        setDragBlockedState(null);
      }
      if (state.draggingWallId) {
        state.setDraggingWallId(null);
      }
      wallDragRef.current = null;
      if (state.draggingArchElementId) {
        const dragId = state.draggingArchElementId;
        const el = state.architecturalElements.find((a) => a.id === dragId);
        if (el && dragInfoRef.current?.hasMovedPastThreshold) {
          state.updateArchitecturalElement(dragId, {
            position: el.position,
            rotation: el.rotation,
            wallId: el.wallId,
            offset: el.offset,
          });
        }
        state.setDraggingArchElementId(null);
        dragInfoRef.current = null;
        setGhostCabinet(null);
      }
    };
    window.addEventListener('pointerup', handleGlobalPointerUp);
    return () => {
      window.removeEventListener('pointerup', handleGlobalPointerUp);
    };
  }, []);

  useFrame(() => {
    if (cameraBridgeRef) {
      cameraBridgeRef.current = camera;
    }
    const draggingAuxId = useKitchenStore.getState().draggingAuxCountertopId;
    if (draggingAuxId) {
      const state = useKitchenStore.getState();
      const auxItem = (state.auxiliaryCountertops || []).find((a) => a.id === draggingAuxId);
      if (auxItem) {
        const cachedRuns =
          auxDragRef.current && auxDragRef.current.id === draggingAuxId
            ? auxDragRef.current.runs
            : getAvailableRunsForAuxCountertop(
                state.cabinets,
                state.countertopConfig,
                effectiveWalls,
                state.architecturalElements,
                state.roomConfig,
                state.islandBackConfig
              );

        const dragY =
          auxDragRef.current && auxDragRef.current.id === draggingAuxId
            ? auxDragRef.current.dragY
            : Math.max(40, auxItem.heightCm || 75);

        raycaster.setFromCamera(pointer, camera);
        dragPlaneMath.constant = -dragY;
        const hit =
          raycaster.ray.intersectPlane(dragPlaneMath, intersectPoint) ||
          raycaster.ray.intersectPlane(groundPlaneMath, intersectPoint);

        if (hit && cachedRuns.length > 0) {
          const activeStoneProd =
            state.qstoneCatalog.find((p) => p.id === state.countertopConfig.selectedProductId) ||
            state.qstoneCatalog[0];
          const stoneThicknessCm = (activeStoneProd?.thicknessMm || 20) / 10;

          if (!auxDragRef.current || auxDragRef.current.id !== draggingAuxId) {
            const resolved = resolveAuxiliaryCountertopGeometry(
              auxItem,
              cachedRuns,
              state.islandBackConfig,
              state.countertopConfig,
              stoneThicknessCm
            );
            const startCenter = resolved
              ? getAuxCountertopMainSlabWorldCenter(resolved)
              : ([intersectPoint.x, dragY, intersectPoint.z] as [number, number, number]);

            auxDragRef.current = {
              id: draggingAuxId,
              startPointer: { x: pointer.x, y: pointer.y },
              lastPointer: null,
              startFloorHit: [intersectPoint.x, intersectPoint.z],
              startSlabCenter: [startCenter[0], startCenter[2]],
              dragY: startCenter[1],
              runs: cachedRuns,
              hasMovedPastThreshold: false,
              startAuxSnapshot: {
                targetRunId: auxItem.targetRunId,
                attachSide: auxItem.attachSide,
                wrapFace: auxItem.wrapFace,
                alignMode: auxItem.alignMode,
                offsetAlongFaceCm: auxItem.offsetAlongFaceCm,
              },
            };
          }

          const drag = auxDragRef.current;
          const pointerDist = Math.hypot(
            pointer.x - drag.startPointer.x,
            pointer.y - drag.startPointer.y
          );

          if (!drag.hasMovedPastThreshold) {
            if (pointerDist > 0.012) {
              drag.hasMovedPastThreshold = true;
            } else {
              return;
            }
          }

          if (
            drag.lastPointer &&
            Math.abs(pointer.x - drag.lastPointer.x) < 0.0004 &&
            Math.abs(pointer.y - drag.lastPointer.y) < 0.0004
          ) {
            return;
          }
          drag.lastPointer = { x: pointer.x, y: pointer.y };

          const targetX = drag.startSlabCenter[0] + (intersectPoint.x - drag.startFloorHit[0]);
          const targetZ = drag.startSlabCenter[1] + (intersectPoint.z - drag.startFloorHit[1]);

          const snap = resolveAuxCountertopDragTarget(
            [targetX, targetZ],
            auxItem,
            drag.runs,
            state.islandBackConfig,
            state.countertopConfig,
            stoneThicknessCm
          );

          if (
            snap &&
            (snap.targetRunId !== auxItem.targetRunId ||
              snap.attachSide !== auxItem.attachSide ||
              snap.wrapFace !== auxItem.wrapFace ||
              snap.alignMode !== auxItem.alignMode ||
              snap.offsetAlongFaceCm !== auxItem.offsetAlongFaceCm)
          ) {
            state.updateAuxiliaryCountertop(draggingAuxId, snap);
          }
        }
      }
      return;
    } else if (auxDragRef.current) {
      auxDragRef.current = null;
    }

    const draggingCabinetId = useKitchenStore.getState().draggingCabinetId;
    if (draggingCabinetId) {
       const storeState = useKitchenStore.getState();
       const currentCabinets = storeState.cabinets;
       const cab = currentCabinets.find(c => c.id === draggingCabinetId);
       if (cab) {
          const isGroupDrag =
             storeState.multiSelectMode &&
             storeState.selectedCabinetIds.length > 1 &&
             storeState.selectedCabinetIds.includes(draggingCabinetId);
          const dragY =
             cabinetDragRef.current && cabinetDragRef.current.id === draggingCabinetId
                ? cabinetDragRef.current.dragY
                : (Array.isArray(cab.position) ? Number(cab.position[1]) || cab.height / 2 : cab.height / 2);

          raycaster.setFromCamera(pointer, camera);
          // Intersectar en el plano horizontal a la altura real del mueble (elimina paralaje al arrastrar muebles aéreos)
          dragPlaneMath.constant = -dragY;
          const hit =
             raycaster.ray.intersectPlane(dragPlaneMath, intersectPoint) ||
             raycaster.ray.intersectPlane(groundPlaneMath, intersectPoint);
          if (hit) {
             if (!cabinetDragRef.current || cabinetDragRef.current.id !== draggingCabinetId) {
                const groupStartPositions: Record<string, [number, number, number]> | undefined = isGroupDrag
                   ? Object.fromEntries(
                        currentCabinets
                           .filter((c) => storeState.selectedCabinetIds.includes(c.id))
                           .map((c) => [c.id, [c.position[0], c.position[1], c.position[2]] as [number, number, number]])
                     )
                   : undefined;
                cabinetDragRef.current = {
                   id: draggingCabinetId,
                   startPointer: { x: pointer.x, y: pointer.y },
                   lastPointer: null,
                   startFloorHit: [intersectPoint.x, intersectPoint.z],
                   startCabPos: [cab.position[0], cab.position[1], cab.position[2]],
                   dragY,
                   startRot: cab.rotation || 0,
                   hasMovedPastThreshold: false,
                   groupStartPositions,
                };
             }

             const drag = cabinetDragRef.current;
             const pointerDist = Math.hypot(pointer.x - drag.startPointer.x, pointer.y - drag.startPointer.y);

             // Umbral mínimo de movimiento para diferenciar un clic de un arrastre intencional
             if (!drag.hasMovedPastThreshold) {
                if (pointerDist > 0.015) {
                   drag.hasMovedPastThreshold = true;
                } else {
                   return; // Si no se ha superado el umbral, es un clic simple: NO mover el mueble
                }
             }

             // Omitir recálculos redundantes a 60 FPS cuando el puntero no se movió
             if (
                drag.lastPointer &&
                Math.abs(pointer.x - drag.lastPointer.x) < 0.0004 &&
                Math.abs(pointer.y - drag.lastPointer.y) < 0.0004
             ) {
                return;
             }
             drag.lastPointer = { x: pointer.x, y: pointer.y };

             if (isGroupDrag && drag.groupStartPositions) {
                const rawDeltaX = Math.round((intersectPoint.x - drag.startFloorHit[0]) * 2) / 2;
                const rawDeltaZ = Math.round((intersectPoint.z - drag.startFloorHit[1]) * 2) / 2;
                const selectedSet = new Set(storeState.selectedCabinetIds);
                const groupCabs = currentCabinets.filter((c) => selectedSet.has(c.id));
                const roomPoly = roomConfig?.vertices?.map((v) => [v.x, v.y] as [number, number]) || [];

                // Determinar si el grupo contiene muebles anclados a muro (base, wall, tall, closet, electrodomésticos)
                const isWallBoundCab = (c: typeof groupCabs[number]) => {
                   if (c.type === 'island') return false;
                   if (c.variant === 'deco_barstool' || c.variant === 'deco_plant') return false;
                   return (
                      c.type === 'base' ||
                      c.type === 'tall' ||
                      c.type === 'wall' ||
                      c.type === 'closet' ||
                      c.type === 'decoration' ||
                      c.variant === 'deco_hood' ||
                      c.variant === 'deco_stove' ||
                      c.variant === 'deco_fridge' ||
                      c.variant === 'deco_dishwasher'
                   );
                };
                const wallBoundCabs = effectiveWalls.length > 0 ? groupCabs.filter(isWallBoundCab) : [];

                let wallAxisMode: 'free' | 'wall_axis' | 'conflict' = 'free';
                let wallUX = 1;
                let wallUZ = 0;

                if (wallBoundCabs.length > 0) {
                   const getWallAngle = (c: typeof groupCabs[number]) => {
                      const rawRot = c.rotation || 0;
                      if (c.isPeninsulaConnector && c.peninsulaConnectorMode !== 'corner_blind') {
                         const backSide = c.peninsulaBackSide || (c.variant === 'corner_blind_left' ? 'left' : 'right');
                         return rawRot - (backSide === 'left' ? -Math.PI / 2 : Math.PI / 2);
                      }
                      return rawRot;
                   };
                   const refRot = getWallAngle(wallBoundCabs[0]);
                   const refNX = Math.sin(refRot);
                   const refNZ = Math.cos(refRot);
                   const allParallel = wallBoundCabs.every((wc) => {
                      const r = getWallAngle(wc);
                      const dotN = Math.abs(Math.sin(r) * refNX + Math.cos(r) * refNZ);
                      return dotN > 0.98;
                   });
                   if (allParallel) {
                      wallAxisMode = 'wall_axis';
                      wallUX = Math.cos(refRot);
                      wallUZ = -Math.sin(refRot);
                   } else {
                      wallAxisMode = 'conflict';
                   }
                }

                if (wallAxisMode === 'conflict') {
                   dragBlockedRef.current = true;
                   setDragBlockedState({
                      pos: cab.position,
                      rot: cab.rotation || 0,
                      width: cab.width,
                      height: cab.height,
                      depth: cab.depth,
                   });
                   return;
                }

                let effDeltaX = rawDeltaX;
                let effDeltaZ = rawDeltaZ;

                const wallDecorations = useKitchenStore.getState().spaceDecoration?.wallDecorations;
                const adminTextures = useAdminStore.getState().textures;

                if (wallAxisMode === 'wall_axis') {
                   // Proyectar estrictamente sobre el eje tangente del muro (impide despegar muebles base/muro hacia el centro)
                   let effSlide = rawDeltaX * wallUX + rawDeltaZ * wallUZ;
                   for (const gc of groupCabs) {
                      const sp = drag.groupStartPositions[gc.id] || gc.position;
                      const candPos: [number, number, number] = [
                         sp[0] + effSlide * wallUX,
                         sp[1],
                         sp[2] + effSlide * wallUZ,
                      ];
                      const clampedPos = constrainInsideRoomAndWalls(
                         candPos,
                         gc.rotation || 0,
                         gc.width,
                         gc.depth,
                         gc.height,
                         effectiveWalls,
                         roomPoly,
                         architecturalElements,
                         wallDecorations,
                         adminTextures
                      );
                      const tanCorrection = (clampedPos[0] - candPos[0]) * wallUX + (clampedPos[2] - candPos[2]) * wallUZ;
                      effSlide += tanCorrection;
                   }
                   effSlide = Math.round(effSlide * 2) / 2;
                   effDeltaX = effSlide * wallUX;
                   effDeltaZ = effSlide * wallUZ;
                } else {
                   for (const gc of groupCabs) {
                      const sp = drag.groupStartPositions[gc.id] || gc.position;
                      const candPos: [number, number, number] = [sp[0] + effDeltaX, sp[1], sp[2] + effDeltaZ];
                      const clampedPos = constrainInsideRoomAndWalls(
                         candPos,
                         gc.rotation || 0,
                         gc.width,
                         gc.depth,
                         gc.height,
                         effectiveWalls,
                         roomPoly,
                         architecturalElements,
                         wallDecorations,
                         adminTextures
                      );
                      effDeltaX += clampedPos[0] - candPos[0];
                      effDeltaZ += clampedPos[2] - candPos[2];
                   }
                }

                const nextPositionsById: Record<string, [number, number, number]> = {};
                let blockedCab: { pos: [number, number, number]; rot: number; width: number; height: number; depth: number } | null = null;
                let anyChanged = false;

                for (const gc of groupCabs) {
                   const sp = drag.groupStartPositions[gc.id] || gc.position;
                   const nextPos: [number, number, number] =
                      wallAxisMode === 'wall_axis'
                         ? [
                              Math.round((sp[0] + effDeltaX) * 100) / 100,
                              sp[1],
                              Math.round((sp[2] + effDeltaZ) * 100) / 100,
                           ]
                         : [
                              Math.round((sp[0] + effDeltaX) * 2) / 2,
                              sp[1],
                              Math.round((sp[2] + effDeltaZ) * 2) / 2,
                           ];

                   if (wallAxisMode === 'wall_axis') {
                      const startClamped = constrainInsideRoomAndWalls(
                         sp,
                         gc.rotation || 0,
                         gc.width,
                         gc.depth,
                         gc.height,
                         effectiveWalls,
                         roomPoly,
                         architecturalElements,
                         wallDecorations,
                         adminTextures
                      );
                      const startOffset = Math.hypot(startClamped[0] - sp[0], startClamped[2] - sp[2]);
                      const verifyClamped = constrainInsideRoomAndWalls(
                         nextPos,
                         gc.rotation || 0,
                         gc.width,
                         gc.depth,
                         gc.height,
                         effectiveWalls,
                         roomPoly,
                         architecturalElements,
                         wallDecorations,
                         adminTextures
                      );
                      const nextOffset = Math.hypot(verifyClamped[0] - nextPos[0], verifyClamped[2] - nextPos[2]);
                      if (nextOffset > Math.max(1.0, startOffset + 0.5)) {
                         blockedCab = {
                            pos: nextPos,
                            rot: gc.rotation || 0,
                            width: gc.width,
                            height: gc.height,
                            depth: gc.depth,
                         };
                         break;
                      }
                   }

                   const candBox = getCabinetBox2D({
                      position: nextPos,
                      width: gc.width,
                      depth: gc.depth,
                      height: gc.height,
                      rotation: gc.rotation || 0,
                      type: gc.type,
                   });
                   const collidesNonSelected = currentCabinets.some((other) => {
                      if (selectedSet.has(other.id)) return false;
                      return checkOBBCollision(candBox, getCabinetBox2D(other), 0.6).colliding;
                   });
                   if (collidesNonSelected) {
                      blockedCab = {
                         pos: nextPos,
                         rot: gc.rotation || 0,
                         width: gc.width,
                         height: gc.height,
                         depth: gc.depth,
                      };
                      break;
                   }
                   nextPositionsById[gc.id] = nextPos;
                   if (nextPos[0] !== gc.position[0] || nextPos[2] !== gc.position[2]) {
                      anyChanged = true;
                   }
                }

                if (!blockedCab) {
                   if (dragBlockedRef.current) {
                      dragBlockedRef.current = false;
                      setDragBlockedState(null);
                   }
                   if (anyChanged) {
                      storeState.moveCabinetsBatchTransient(nextPositionsById);
                   }
                } else {
                   dragBlockedRef.current = true;
                   setDragBlockedState(blockedCab);
                }
                return;
             }

             // Desplazamiento relativo desde el punto de inicio de agarre
             const deltaX = intersectPoint.x - drag.startFloorHit[0];
             const deltaZ = intersectPoint.z - drag.startFloorHit[1];
             const targetX = Math.round((drag.startCabPos[0] + deltaX) * 2) / 2;
             const targetZ = Math.round((drag.startCabPos[2] + deltaZ) * 2) / 2;

             const result = resolvePlacement({
                mouseX: targetX,
                mouseZ: targetZ,
                cabWidth: cab.width,
                cabHeight: cab.height,
                cabDepth: cab.depth,
                cabType: cab.type,
                variant: cab.variant,
                customY: Array.isArray(cab.position) ? cab.position[1] : undefined,
                preferredRot: cab.rotation ?? drag.startRot,
                cabinets: currentCabinets,
                ignoreId: cab.id,
                walls: effectiveWalls,
                roomVertices: roomConfig?.vertices,
                architecturalElements,
                wallDecorations: useKitchenStore.getState().spaceDecoration?.wallDecorations,
                adminTextures: useAdminStore.getState().textures,
             });

             if (!result.isColliding) {
                if (dragBlockedRef.current) {
                   dragBlockedRef.current = false;
                   setDragBlockedState(null);
                }
                if (result.position[0] !== cab.position[0] || result.position[2] !== cab.position[2] || result.rotation !== cab.rotation) {
                   useKitchenStore.getState().moveCabinetTransient(draggingCabinetId, {
                      position: result.position,
                      rotation: result.rotation,
                   });
                }
             } else {
                dragBlockedRef.current = true;
                setDragBlockedState({
                   pos: result.position,
                   rot: result.rotation,
                   width: cab.width,
                   height: cab.height,
                   depth: cab.depth,
                });
             }
          }
       }
       return;
    } else {
       if (cabinetDragRef.current) {
          cabinetDragRef.current = null;
       }
       if (dragBlockedRef.current) {
          dragBlockedRef.current = false;
          setDragBlockedState(null);
       }
    }

    const draggingArchElementId = useKitchenStore.getState().draggingArchElementId;
    if (draggingArchElementId) {
       const currentElements = useKitchenStore.getState().architecturalElements;
       const moveArchElementTransient = useKitchenStore.getState().moveArchElementTransient;
       const el = currentElements.find(e => e.id === draggingArchElementId);
       if (el) {
          const wall =
            effectiveWalls.find(
              w => w.id === el.wallId || `wall_${w.id}` === el.wallId || w.id === `wall_${el.wallId}`
            ) || effectiveWalls[0];
          if (wall) {
             const [x1, z1] = wall.start;
             const [x2, z2] = wall.end;
             const wLen = Math.hypot(x2 - x1, z2 - z1);
             if (wLen >= 10) {
                const uX = (x2 - x1) / wLen;
                const uZ = (z2 - z1) / wLen;
                const poly = roomConfig?.vertices?.map(v => [v.x, v.y] as [number, number]) || [];
                const inwardNormal = getWallInwardNormal(x1, z1, x2, z2, poly);
                const wallThick = wall.thickness || 20;
                const elemY = (el.elevation || 0) + el.height / 2;

                // Proyección 1:1 del puntero sobre el plano de la cara interior del muro (o plano horizontal en 2D / ángulo rasante)
                raycaster.setFromCamera(pointer, camera);
                const wallPlaneNormal = new THREE.Vector3(inwardNormal[0], 0, inwardNormal[1]);
                const wallFacePoint = new THREE.Vector3(
                   (x1 + x2) / 2 + inwardNormal[0] * (wallThick / 2),
                   elemY,
                   (z1 + z2) / 2 + inwardNormal[1] * (wallThick / 2)
                );
                const wallPlane = new THREE.Plane().setFromNormalAndCoplanarPoint(wallPlaneNormal, wallFacePoint);
                const hitPt = new THREE.Vector3();
                const isGrazingOr2D = is2D || Math.abs(raycaster.ray.direction.dot(wallPlaneNormal)) < 0.08;
                let hasHit = false;

                if (!isGrazingOr2D && raycaster.ray.intersectPlane(wallPlane, hitPt)) {
                   const rayT = hitPt.clone().sub(raycaster.ray.origin).dot(raycaster.ray.direction);
                   if (rayT > 0) hasHit = true;
                }
                if (!hasHit) {
                   dragPlaneMath.constant = -elemY;
                   hasHit = Boolean(
                      raycaster.ray.intersectPlane(dragPlaneMath, hitPt) ||
                      raycaster.ray.intersectPlane(groundPlaneMath, hitPt)
                   );
                }

                if (hasHit) {
                   const hitS = (hitPt.x - x1) * uX + (hitPt.z - z1) * uZ;

                   if (!dragInfoRef.current || dragInfoRef.current.id !== draggingArchElementId) {
                      dragInfoRef.current = {
                         id: draggingArchElementId,
                         startPointer: { x: pointer.x, y: pointer.y },
                         startHitS: hitS,
                         startOffset: el.offset || 0,
                         hasMovedPastThreshold: false,
                      };
                   }

                   const drag = dragInfoRef.current;
                   const pointerDist = Math.hypot(pointer.x - drag.startPointer.x, pointer.y - drag.startPointer.y);
                   if (!drag.hasMovedPastThreshold) {
                      if (pointerDist > 0.012) {
                         drag.hasMovedPastThreshold = true;
                      } else {
                         return;
                      }
                   }

                   const deltaS = hitS - drag.startHitS;
                   const rawNewOffset = drag.startOffset + deltaS;

                   // Límites estrictos entre las caras interiores de los muros contiguos
                   const span = getWallInteriorSpan(wall, effectiveWalls, poly);
                   const sMin = span.sInnerStart + el.width / 2;
                   const sMax = span.sInnerEnd - el.width / 2;
                   const minOffset = sMin >= sMax ? (span.sInnerStart + span.sInnerEnd) / 2 - wLen / 2 : sMin - wLen / 2;
                   const maxOffset = sMin >= sMax ? minOffset : sMax - wLen / 2;

                   let clampedOffset = Math.max(minOffset, Math.min(maxOffset, rawNewOffset));

                   // Imán en esquinas interiores para pilares
                   if (el.type === 'pillar' && maxOffset > minOffset) {
                      if (clampedOffset - minOffset <= 10) {
                         clampedOffset = minOffset;
                      } else if (maxOffset - clampedOffset <= 10) {
                         clampedOffset = maxOffset;
                      } else {
                         clampedOffset = Math.round(clampedOffset * 2) / 2;
                      }
                   } else {
                      clampedOffset = Math.round(clampedOffset * 2) / 2;
                      clampedOffset = Math.max(minOffset, Math.min(maxOffset, clampedOffset));
                   }

                   // Overlap prevention with other elements on the same wall
                   const otherElements = currentElements.filter(
                      other =>
                         other.id !== el.id &&
                         (other.wallId === wall.id ||
                            `wall_${wall.id}` === other.wallId ||
                            wall.id === `wall_${other.wallId}`)
                   );
                   for (const other of otherElements) {
                      const otherOffset = other.offset || 0;
                      const otherHalf = other.width / 2 + 2;
                      const myHalf = el.width / 2;

                      if (clampedOffset > otherOffset && drag.startOffset <= otherOffset) {
                         const limit = otherOffset - otherHalf - myHalf;
                         if (clampedOffset > limit) clampedOffset = limit;
                      } else if (clampedOffset < otherOffset && drag.startOffset >= otherOffset) {
                         const limit = otherOffset + otherHalf + myHalf;
                         if (clampedOffset < limit) clampedOffset = limit;
                      }
                   }

                   clampedOffset = Math.max(minOffset, Math.min(maxOffset, clampedOffset));

                   const sClamped = clampedOffset + wLen / 2;
                   const pX = x1 + sClamped * uX;
                   const pZ = z1 + sClamped * uZ;
                   const bestPos: [number, number, number] = [pX, elemY, pZ];
                   const bestRot = Math.atan2(x1 - x2, z1 - z2);

                   if (Math.abs(clampedOffset - (el.offset || 0)) > 0.01) {
                      moveArchElementTransient(draggingArchElementId, {
                         wallId: wall.id || el.wallId,
                         offset: clampedOffset,
                         position: bestPos,
                         rotation: bestRot,
                      });
                   }
                }
             }
          }
       }
       return;
    } else {
       if (dragInfoRef.current) {
          dragInfoRef.current = null;
       }
    }

    const draggingWallId = useKitchenStore.getState().draggingWallId;
    if (draggingWallId) {
       raycaster.setFromCamera(pointer, camera);
       const hit = raycaster.ray.intersectPlane(groundPlaneMath, intersectPoint);
       if (hit) {
          const state = useKitchenStore.getState();
          const currentWalls = state.walls;
          const targetWall = currentWalls.find((w) => w.id === draggingWallId);
          if (targetWall) {
             if (!wallDragRef.current || wallDragRef.current.id !== draggingWallId) {
                wallDragRef.current = {
                   id: draggingWallId,
                   startPointer: { x: pointer.x, y: pointer.y },
                   startFloorHit: [intersectPoint.x, intersectPoint.z],
                   startWallStart: [targetWall.start[0], targetWall.start[1]],
                   startWallEnd: [targetWall.end[0], targetWall.end[1]],
                   hasMovedPastThreshold: false,
                };
             }

             const drag = wallDragRef.current;
             const pointerDist = Math.hypot(pointer.x - drag.startPointer.x, pointer.y - drag.startPointer.y);
             if (!drag.hasMovedPastThreshold) {
                if (pointerDist > 0.012) {
                   drag.hasMovedPastThreshold = true;
                } else {
                   return;
                }
             }

             const rawDeltaX = intersectPoint.x - drag.startFloorHit[0];
             const rawDeltaZ = intersectPoint.z - drag.startFloorHit[1];

             let newStart: [number, number] = [drag.startWallStart[0] + rawDeltaX, drag.startWallStart[1] + rawDeltaZ];
             let newEnd: [number, number] = [drag.startWallEnd[0] + rawDeltaX, drag.startWallEnd[1] + rawDeltaZ];

             const wallThick = targetWall.thickness || 15;
             const { start: clampedStart, end: clampedEnd } = clampWallAgainstPerimeters(
                newStart,
                newEnd,
                wallThick
             );

             const finalStart: [number, number] = [
                Math.round(clampedStart[0] * 2) / 2,
                Math.round(clampedStart[1] * 2) / 2,
             ];
             const finalEnd: [number, number] = [
                Math.round(clampedEnd[0] * 2) / 2,
                Math.round(clampedEnd[1] * 2) / 2,
             ];

             if (
                finalStart[0] !== targetWall.start[0] ||
                finalStart[1] !== targetWall.start[1] ||
                finalEnd[0] !== targetWall.end[0] ||
                finalEnd[1] !== targetWall.end[1]
             ) {
                const shiftX = finalStart[0] - targetWall.start[0];
                const shiftZ = finalStart[1] - targetWall.start[1];

                state.updateWall(draggingWallId, {
                   start: finalStart,
                   end: finalEnd,
                });

                // Desplazar solidariamente los vanos (puertas/ventanas) alojados en este muro
                const archElements = state.architecturalElements;
                for (const el of archElements) {
                   if (el.wallId === draggingWallId) {
                      state.updateArchitecturalElement(el.id, {
                         position: [
                            el.position[0] + shiftX,
                            el.position[1],
                            el.position[2] + shiftZ,
                         ],
                      });
                   }
                }
             }
          }
       }
       return;
    } else {
       if (wallDragRef.current) {
          wallDragRef.current = null;
       }
    }

    raycaster.setFromCamera(pointer, camera);
    const hit = raycaster.ray.intersectPlane(groundPlaneMath, intersectPoint);
    const isArchPlacementOrMove =
      toolMode.startsWith('place_arch_') ||
      (toolMode === 'move_active' && Boolean(useKitchenStore.getState().activeArchElementId));
    if (!hit && !isArchPlacementOrMove) return;
    const groundPoint: [number, number] | null = hit
      ? [Math.round(intersectPoint.x * 2) / 2, Math.round(intersectPoint.z * 2) / 2]
      : null;

    if (toolMode === 'draw_wall') {
      const rx = intersectPoint.x;
      const rz = intersectPoint.z;

      const updateMousePos = (pos: [number, number]) => {
        if (!lastMousePosRef.current || Math.abs(lastMousePosRef.current[0] - pos[0]) > 0.1 || Math.abs(lastMousePosRef.current[1] - pos[1]) > 0.1) {
          lastMousePosRef.current = pos;
          setCurrentMousePos(pos);
        }
      };

      if (!drawingStart) {
        // Point is hovering before click: snap to nearby wall or clean 5cm grid
        const wallSnap = projectPointOntoWall(rx, rz, effectiveWalls, 25);
        if (wallSnap) {
          updateMousePos(wallSnap.point);
        } else {
          updateMousePos([Math.round(rx / 5) * 5, Math.round(rz / 5) * 5]);
        }
      } else {
        // We are currently drawing a wall from drawingStart to cursor:
        // Calculate snap point with 90° ortho & source wall perpendicular alignment
        const [x0, z0] = drawingStart;
        const dx = rx - x0;
        const dz = rz - z0;
        const dist = Math.hypot(dx, dz);

        if (dist > 5) {
          const currentAngle = Math.atan2(dz, dx);
          const sourceWallInfo = projectPointOntoWall(x0, z0, effectiveWalls, 35);

          // Candidate angles for 90° escuadra
          const candidateAngles: number[] = [0, Math.PI / 2, Math.PI, -Math.PI / 2];
          if (sourceWallInfo) {
            candidateAngles.push(
              sourceWallInfo.angle + Math.PI / 2,
              sourceWallInfo.angle - Math.PI / 2,
              sourceWallInfo.angle,
              sourceWallInfo.angle + Math.PI
            );
          }

          let bestAngle: number | null = null;
          let minAngleDiff = Infinity;
          for (const cand of candidateAngles) {
            const diff = Math.abs(Math.atan2(Math.sin(currentAngle - cand), Math.cos(currentAngle - cand)));
            if (diff < minAngleDiff) {
              minAngleDiff = diff;
              bestAngle = cand;
            }
          }

          // Angle snap tolerance ~15 degrees (or unconditional if Shift key)
          const angleTolerance = isShiftDown ? Infinity : (15 * Math.PI) / 180;
          let snappedPos: [number, number];

          if (bestAngle !== null && minAngleDiff < angleTolerance) {
            const isHorizontal = Math.abs(Math.sin(bestAngle)) < 0.05;
            const isVertical = Math.abs(Math.cos(bestAngle)) < 0.05;

            if (isHorizontal) {
              snappedPos = [x0 + Math.round(dx / 5) * 5, z0];
            } else if (isVertical) {
              snappedPos = [x0, z0 + Math.round(dz / 5) * 5];
            } else {
              const snappedDist = Math.round(dist / 5) * 5;
              snappedPos = [
                Math.round((x0 + snappedDist * Math.cos(bestAngle)) * 10) / 10,
                Math.round((z0 + snappedDist * Math.sin(bestAngle)) * 10) / 10,
              ];
            }
          } else {
            snappedPos = [Math.round(rx / 5) * 5, Math.round(rz / 5) * 5];
          }

          // Also check if end point snaps onto another target wall
          const targetWallSnap = projectPointOntoWall(snappedPos[0], snappedPos[1], effectiveWalls, 18);
          if (targetWallSnap && Math.hypot(targetWallSnap.point[0] - x0, targetWallSnap.point[1] - z0) > 10) {
            snappedPos = targetWallSnap.point;
          }

          updateMousePos(snappedPos);
        } else {
          updateMousePos([Math.round(rx / 5) * 5, Math.round(rz / 5) * 5]);
        }
      }
    } else if (toolMode.startsWith('place_') || toolMode === 'move_active') {
      const rawX = Math.round(intersectPoint.x * 2) / 2;
      const rawZ = Math.round(intersectPoint.z * 2) / 2;
      
      let cabWidth = 60;
      let cabDepth = 60;
      let cabHeight = 80;
      let cabType = 'base';
      let cabVariant = '1_door';
      let cabRot = 0;
      let customY: number | undefined = undefined;
      const activeCabId = useKitchenStore.getState().activeCabinetId;
      const activeArchId = useKitchenStore.getState().activeArchElementId;
      const draggingArchId = useKitchenStore.getState().draggingArchElementId;
      const targetArchId = draggingArchId || (toolMode === 'move_active' ? activeArchId : null);

      if (targetArchId) {
         const activeArch = architecturalElements.find(e => e.id === targetArchId);
         if (activeArch) {
            const archWidth = activeArch.width;
            const archHeight = activeArch.height;
            const archElevation = activeArch.elevation || 0;
            const placed = findArchPlacementOnWalls(
               archWidth,
               archHeight,
               archElevation,
               activeArch.type,
               groundPoint
            );

            if (placed) {
               // Actualización instantánea en el store: el muro recalcula wallOpenings y abre el vano en vivo
               useKitchenStore.getState().moveArchElementTransient(targetArchId, {
                  position: placed.pos,
                  rotation: placed.rot,
                  wallId: placed.wallId,
                  offset: placed.offset,
               });

               setGhostCabinet({
                  pos: placed.pos,
                  rot: placed.rot,
                  isColliding: false,
                  wallId: placed.wallId,
                  offset: placed.offset,
                  wallThickness: placed.wallThickness,
                  inwardSign: placed.inwardSign,
               });
            }
            return;
         }
      }

      if (toolMode === 'move_active') {
         const currentActiveWallId = useKitchenStore.getState().activeWallId;
         const isCurrentlyDragging = Boolean(useKitchenStore.getState().draggingWallId);
         if (currentActiveWallId && !isCurrentlyDragging) {
            const targetWall = walls.find(w => w.id === currentActiveWallId);
            if (targetWall) {
               const wDx = targetWall.end[0] - targetWall.start[0];
               const wDz = targetWall.end[1] - targetWall.start[1];
               const halfDx = wDx / 2;
               const halfDz = wDz / 2;
               let newStart: [number, number] = [rawX - halfDx, rawZ - halfDz];
               let newEnd: [number, number] = [rawX + halfDx, rawZ + halfDz];
               const wallThick = targetWall.thickness || 15;

               const { start: clampedStart, end: clampedEnd } = clampWallAgainstPerimeters(
                  newStart,
                  newEnd,
                  wallThick
               );

               const finalStart: [number, number] = [
                  Math.round(clampedStart[0] * 2) / 2,
                  Math.round(clampedStart[1] * 2) / 2,
               ];
               const finalEnd: [number, number] = [
                  Math.round(clampedEnd[0] * 2) / 2,
                  Math.round(clampedEnd[1] * 2) / 2,
               ];

               if (
                  finalStart[0] !== targetWall.start[0] ||
                  finalStart[1] !== targetWall.start[1] ||
                  finalEnd[0] !== targetWall.end[0] ||
                  finalEnd[1] !== targetWall.end[1]
               ) {
                  const shiftX = finalStart[0] - targetWall.start[0];
                  const shiftZ = finalStart[1] - targetWall.start[1];
                  useKitchenStore.getState().updateWall(currentActiveWallId, {
                     start: finalStart,
                     end: finalEnd,
                  });
                  const archElements = useKitchenStore.getState().architecturalElements;
                  for (const el of archElements) {
                     if (el.wallId === currentActiveWallId) {
                        useKitchenStore.getState().updateArchitecturalElement(el.id, {
                           position: [
                              el.position[0] + shiftX,
                              el.position[1],
                              el.position[2] + shiftZ,
                           ],
                        });
                     }
                  }
               }
            }
            return;
         }

         const activeCab = cabinets.find(c => c.id === activeCabId) || null;
         if (activeCab) {
            cabWidth = Number(activeCab.width) || 60;
            cabDepth = Number(activeCab.depth) || 60;
            cabHeight = Number(activeCab.height) || 80;
            cabType = activeCab.type || 'base';
            cabVariant = activeCab.variant || '1_door';
            cabRot = Number(activeCab.rotation) || 0;
            customY = Array.isArray(activeCab.position) ? Number(activeCab.position[1]) || 40 : undefined;
         }

         if (
            lastPlacementPointerRef.current &&
            Math.abs(pointer.x - lastPlacementPointerRef.current.x) < 0.0004 &&
            Math.abs(pointer.y - lastPlacementPointerRef.current.y) < 0.0004
         ) {
            return;
         }
         lastPlacementPointerRef.current = { x: pointer.x, y: pointer.y };

         let moveX = rawX;
         let moveZ = rawZ;
         if (customY !== undefined && customY > 90) {
            dragPlaneMath.constant = -customY;
            const elevHit = new THREE.Vector3();
            if (raycaster.ray.intersectPlane(dragPlaneMath, elevHit)) {
               moveX = Math.round(elevHit.x * 2) / 2;
               moveZ = Math.round(elevHit.z * 2) / 2;
            }
         }

         const result = resolvePlacement({
           mouseX: moveX,
           mouseZ: moveZ,
           cabWidth,
           cabHeight,
           cabDepth,
           cabType,
           variant: cabVariant,
           customY,
           preferredRot: cabRot,
           cabinets,
           ignoreId: activeCabId,
           walls: effectiveWalls,
           roomVertices: roomConfig?.vertices,
           architecturalElements,
           wallDecorations: useKitchenStore.getState().spaceDecoration?.wallDecorations,
           adminTextures: useAdminStore.getState().textures,
         });

         setGhostCabinet({ pos: result.position, rot: result.rotation, isColliding: result.isColliding });
         return;
      } else if (toolMode.startsWith('place_arch_')) {
         const archType = toolMode === 'place_arch_door' ? 'door' : toolMode === 'place_arch_window' ? 'window' : 'pillar';
         const archWidth = archType === 'door' ? 90 : archType === 'window' ? 120 : 40;
         const archHeight = archType === 'door' ? 205 : archType === 'window' ? 100 : 240;
         const archElevation = archType === 'window' ? 90 : 0;

         const placed = findArchPlacementOnWalls(
            archWidth,
            archHeight,
            archElevation,
            archType,
            groundPoint
         );

         if (placed) {
            setGhostCabinet({
               pos: placed.pos,
               rot: placed.rot,
               isColliding: false,
               wallId: placed.wallId,
               offset: placed.offset,
               wallThickness: placed.wallThickness,
               inwardSign: placed.inwardSign,
            });
         }
         return;
      } else {
        const specs = getCabinetSpecsFromTool(toolMode, cabinets);
        cabType = specs.type;
        cabVariant = specs.variant;
        cabWidth = specs.width;
        cabHeight = specs.height;
        cabDepth = specs.depth;
        customY = specs.defaultY;
        if (cabType === 'island') {
          const existingIsland = cabinets.find((c) => c.type === 'island');
          if (existingIsland && existingIsland.rotation !== undefined) {
            cabRot = existingIsland.rotation;
          }
        }
      }

      if (
        lastPlacementPointerRef.current &&
        Math.abs(pointer.x - lastPlacementPointerRef.current.x) < 0.0004 &&
        Math.abs(pointer.y - lastPlacementPointerRef.current.y) < 0.0004
      ) {
        return;
      }
      lastPlacementPointerRef.current = { x: pointer.x, y: pointer.y };

      let placeX = rawX;
      let placeZ = rawZ;
      const targetPlaneY =
        customY !== undefined
          ? customY
          : cabType === 'wall'
          ? 140 + cabHeight / 2
          : cabVariant === 'deco_hood'
          ? 145 + cabHeight / 2
          : 0;
      if (targetPlaneY > 90) {
        dragPlaneMath.constant = -targetPlaneY;
        const elevHit = new THREE.Vector3();
        if (raycaster.ray.intersectPlane(dragPlaneMath, elevHit)) {
          placeX = Math.round(elevHit.x * 2) / 2;
          placeZ = Math.round(elevHit.z * 2) / 2;
        }
      }

      const result = resolvePlacement({
        mouseX: placeX,
        mouseZ: placeZ,
        cabWidth,
        cabHeight,
        cabDepth,
        cabType,
        variant: cabVariant,
        customY,
        preferredRot: cabRot,
        cabinets,
        ignoreId: null,
        walls: effectiveWalls,
        roomVertices: roomConfig?.vertices,
        architecturalElements,
        wallDecorations: useKitchenStore.getState().spaceDecoration?.wallDecorations,
        adminTextures: useAdminStore.getState().textures,
      });

      setGhostCabinet({ pos: result.position, rot: result.rotation, isColliding: result.isColliding });
    }
  });

  const handlePointerDown = (e: any) => {
    if (toolMode === 'select') {
      if (useKitchenStore.getState().multiSelectMode) {
        return;
      }
      setActiveCabinet(null);
      setActiveArchElement(null);
      setActiveWall(null);
      return;
    }
    e.stopPropagation();

    if (toolMode === 'draw_wall') {
      const pt = currentMousePos || [Math.round(e.point.x / 5) * 5, Math.round(e.point.z / 5) * 5];
      if (!drawingStart) {
        setDrawingStart(pt);
      } else {
        const wallLen = Math.hypot(pt[0] - drawingStart[0], pt[1] - drawingStart[1]);
        if (wallLen >= 15) {
          const newWallId = crypto.randomUUID();
          addWall({
            id: newWallId,
            start: drawingStart,
            end: pt,
            thickness: 15,
            height: 240,
            isInterior: true,
          });
          setActiveWall(newWallId);
        }
        setDrawingStart(null); 
      }
      return;
    } else if (toolMode.startsWith('place_arch_')) {
      const type = toolMode === 'place_arch_door' ? 'door' : toolMode === 'place_arch_window' ? 'window' : 'pillar';
      const name = type === 'door' ? 'Puerta' : type === 'window' ? 'Ventana' : 'Pilar / Muro Corto';
      const width = type === 'door' ? 90 : type === 'window' ? 120 : 40;
      const height = type === 'door' ? 205 : type === 'window' ? 100 : 240;
      const elevation = type === 'window' ? 90 : 0;
      const depth = 20;

      const resolved =
        ghostCabinet && ghostCabinet.wallId && ghostCabinet.offset !== undefined
          ? {
              wallId: ghostCabinet.wallId,
              offset: ghostCabinet.offset,
              pos: ghostCabinet.pos,
              rot: ghostCabinet.rot,
            }
          : findArchPlacementOnWalls(
              width,
              height,
              elevation,
              type,
              e.point ? [e.point.x, e.point.z] : null
            );

      if (!resolved) return;

      addArchitecturalElement({
        id: crypto.randomUUID(),
        wallId: resolved.wallId,
        offset: resolved.offset,
        type,
        name,
        width,
        height,
        elevation,
        depth,
        position: resolved.pos,
        rotation: resolved.rot,
      });
      setToolMode('select');
    } else if (toolMode === 'move_active') {
        if (useKitchenStore.getState().activeWallId) {
          setToolMode('select');
          return;
        }
        if (!ghostCabinet || !ghostCabinet.pos || ghostCabinet.isColliding) return;
        const activeCabId = useKitchenStore.getState().activeCabinetId;
        const activeArchId = useKitchenStore.getState().activeArchElementId;
        if (activeCabId) {
           const safePosX = Number(ghostCabinet.pos[0]) || 0;
           const safePosY = Number(ghostCabinet.pos[1]) || 40;
           const safePosZ = Number(ghostCabinet.pos[2]) || 0;
           const safeRot = Number(ghostCabinet.rot) || 0;
           useKitchenStore.getState().updateCabinet(activeCabId, {
             position: [safePosX, safePosY, safePosZ],
             rotation: safeRot,
           });
        } else if (activeArchId) {
           const activeArch = useKitchenStore.getState().architecturalElements.find(e => e.id === activeArchId);
           if (activeArch) {
              const resolved =
                ghostCabinet.wallId && ghostCabinet.offset !== undefined
                  ? {
                      wallId: ghostCabinet.wallId,
                      offset: ghostCabinet.offset,
                      pos: ghostCabinet.pos,
                      rot: ghostCabinet.rot,
                    }
                  : findArchPlacementOnWalls(
                      activeArch.width,
                      activeArch.height,
                      activeArch.elevation || 0,
                      activeArch.type,
                      [ghostCabinet.pos[0], ghostCabinet.pos[2]]
                    );

              if (resolved) {
                useKitchenStore.getState().updateArchitecturalElement(activeArchId, {
                  position: resolved.pos,
                  rotation: resolved.rot,
                  wallId: resolved.wallId,
                  offset: resolved.offset,
                });
              }
           }
        }
        setToolMode('select');
    } else if (toolMode.startsWith('place_') && ghostCabinet && !ghostCabinet.isColliding) {
      const specs = getCabinetSpecsFromTool(toolMode, cabinets);
      const cabType = specs.type;
      const cabVariant = specs.variant;
      const cabWidth = specs.width;
      const cabHeight = specs.height;
      const cabDepth = specs.depth;

      const newId = crypto.randomUUID();
      const gState = useStore.getState();
      addCabinet({
         id: newId,
         type: cabType,
         variant: cabVariant,
         width: cabWidth,
         height: cabHeight,
         depth: cabDepth,
         position: ghostCabinet.pos,
         rotation: ghostCabinet.rot,
         color: '#f8fafc',
         structureColor: gState.structureColor || '#f8fafc',
         doorColor: gState.doorColor || '#f8fafc',
         drawerFrontColor: gState.drawerFrontColor || gState.doorColor || '#f8fafc',
         drawerInnerColor: gState.drawerInnerColor || '#f8fafc',
         shelfColor: gState.shelfColor || '#f8fafc',
         backColor: gState.backColor || '#f8fafc',
         socleColor: gState.socleColor || '#111',
         structureMaterial: gState.structureMaterial,
         doorMaterial: gState.doorMaterial,
         drawerFrontMaterial: gState.drawerFrontMaterial,
         drawerInnerMaterial: gState.drawerInnerMaterial,
         shelfMaterial: gState.shelfMaterial,
         socleMaterial: gState.socleMaterial,
         ...(specs.blindWidth !== undefined ? { blindWidth: specs.blindWidth } : {}),
         ...(specs.cornerFillerFront !== undefined ? { cornerFillerFront: specs.cornerFillerFront } : {}),
         ...(specs.cornerFillerReturn !== undefined ? { cornerFillerReturn: specs.cornerFillerReturn } : {}),
      });
      const isDeco = cabType === 'decoration' || cabVariant.startsWith('deco_');
      if (!isDeco) {
        setActiveCabinet(newId);
      } else {
        setActiveCabinet(null);
      }
      setToolMode('select');
    }
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
         setDrawingStart(null);
         setActiveWall(null);
         setToolMode('select');
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [setDrawingStart, setToolMode, setActiveWall]);

  const isLight = theme === 'light';

  return (
    <>
      <color attach="background" args={[isLight ? '#e2e8f0' : '#1a1a1a']} />
      <ambientLight intensity={isLight ? 0.65 : 0.55} />
      <directionalLight
        position={[200, 350, 250]}
        castShadow={!is2D}
        intensity={1.1}
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0001}
        shadow-normalBias={0.04}
        shadow-camera-near={10}
        shadow-camera-far={1500}
        shadow-camera-left={-500}
        shadow-camera-right={500}
        shadow-camera-top={500}
        shadow-camera-bottom={-500}
      />
      <directionalLight position={[-250, 250, -200]} intensity={0.35} />
      <hemisphereLight args={[isLight ? '#f8fafc' : '#e0f2fe', isLight ? '#94a3b8' : '#334155', 0.45]} />

      {is2D ? (
        <OrthographicCamera 
          key="camera-2d"
          makeDefault 
          position={[roomBounds.centerX, 1000, roomBounds.centerZ]} 
          up={[0, 0, -1]} 
          zoom={ideal2DZoom} 
          near={1} 
          far={3000} 
        />
      ) : (
        <PerspectiveCamera 
          key="camera-3d"
          makeDefault 
          position={[460, 390, 560]} 
          fov={45} 
          near={1} 
          far={3000} 
        />
      )}
      
      {(() => {
        const isInteracting = Boolean(
          draggingArchElementId ||
          draggingCabinetId ||
          draggingWallId ||
          draggingAuxCountertopId ||
          (activeWallId && toolMode === 'move_active')
        );
        return is2D ? (
          <OrbitControls 
            key="controls-2d"
            ref={controls2dRef}
            enableRotate={false}
            enableZoom={!isInteracting}
            enablePan={!isInteracting && !multiSelectMode}
            screenSpacePanning={true}
            target={[roomBounds.centerX, 0, roomBounds.centerZ]}
          />
        ) : (
          <OrbitControls 
            key="controls-3d"
            ref={controls3dRef}
            enableRotate={!isInteracting && !multiSelectMode} 
            enableZoom={!isInteracting}
            enablePan={!isInteracting}
            minPolarAngle={0} 
            maxPolarAngle={Math.PI / 2 - 0.05} 
            target={[0, 30, 0]}
            maxDistance={40000}
            minDistance={5}
          />
        );
      })()}

      <group name="kitchenGroup">
        {/* Ground Plane (fondo exterior separado verticalmente para evitar z-fighting, ampliado a 200m x 200m) */}
        <mesh name="groundPlane" rotation={[-Math.PI/2, 0, 0]} position={[0, -1, 0]} receiveShadow={!is2D} onPointerDown={handlePointerDown}>
          <planeGeometry args={[20000, 20000]} />
          {is2D ? (
            <meshBasicMaterial key="ground-2d" color={isLight ? '#e2e8f0' : '#1a1a1a'} toneMapped={false} />
          ) : (
            <meshStandardMaterial key="ground-3d" color={isLight ? '#cbd5e1' : '#1e2022'} roughness={0.9} />
          )}
        </mesh>

        <RoomFloorAndDimensions onPointerDown={handlePointerDown} />
        {effectiveWalls.map((wall, idx) => <Wall key={wall.id} {...wall} index={idx} onPlacePointerDown={handlePointerDown} />)}
        <React.Suspense fallback={null}>
          {cabinets.map((cab, idx) => {
            if (toolMode === 'move_active' && cab.id === useKitchenStore.getState().activeCabinetId) return null;
            return (
              <CabinetRevealWrapper key={cab.id} cabinet={cab}>
                <Cabinet {...cab} index={idx} overlapCount={overlapMap.get(cab.id)?.length || 0} />
              </CabinetRevealWrapper>
            );
          })}
          {!draggingCabinetId && (
            <>
              <KitchenFinishingReveal>
                <KitchenSocle />
                <KitchenCountertop3D />
                <KitchenIslandBackPanel />
                <KitchenAuxiliaryCountertop3D />
              </KitchenFinishingReveal>
              <KitchenRunDimensions />
              <KitchenSpatialDimensions />
              <KitchenMepScene />
            </>
          )}
          <ArchitecturalElementsRenderer />
          <StudioCapturePipeline />
          <NanoBananaCaptureBridge />
        </React.Suspense>

        {/* Feedback visual cuando el arrastre directo está bloqueado por colisión */}
        {draggingCabinetId && dragBlockedState && !is2D && (
          <group
            position={dragBlockedState.pos}
            rotation={[0, dragBlockedState.rot, 0]}
            renderOrder={1010}
          >
            <mesh>
              <boxGeometry args={[dragBlockedState.width + 0.6, dragBlockedState.height + 0.6, dragBlockedState.depth + 0.6]} />
              <meshBasicMaterial color="#ef4444" transparent opacity={0.28} depthWrite={false} />
              <Edges scale={1.0} color="#ef4444" renderOrder={1011} />
            </mesh>
            <Text
              position={[0, dragBlockedState.height / 2 + 12, 0]}
              fontSize={5.5}
              color="#ef4444"
              anchorX="center"
              anchorY="bottom"
              outlineWidth={0.45}
              outlineColor="#000000"
              material-depthTest={false}
              material-toneMapped={false}
              renderOrder={1012}
            >
              ⚠️ ESPACIO BLOQUEADO
            </Text>
          </group>
        )}

        {/* Drawing Preview */}
        {toolMode === 'draw_wall' && drawingStart && currentMousePos && (
          <WallPreview start={drawingStart} end={currentMousePos} thickness={15} height={240} />
        )}

        {/* Cabinet Preview */}
        {(toolMode.startsWith('place_') || toolMode === 'move_active') && ghostCabinet && !is2D && (() => {
           if (!ghostCabinet || !ghostCabinet.pos) return null;
           let previewW = 60;
           let previewH = 80;
           let previewD = 60;
           let isArch = false;
           let archType = '';

           const activeCab = useKitchenStore.getState().cabinets.find(c => c.id === useKitchenStore.getState().activeCabinetId);
           const activeArch = useKitchenStore.getState().architecturalElements.find(a => a.id === useKitchenStore.getState().activeArchElementId);
           if (toolMode === 'move_active' && activeCab) {
              previewW = activeCab.width;
              previewH = activeCab.height;
              previewD = activeCab.depth;
           } else if (toolMode === 'move_active' && activeArch) {
              isArch = true;
              archType = activeArch.type;
              previewW = activeArch.width;
              previewH = activeArch.height;
              previewD = activeArch.type === 'pillar' ? (activeArch.depth ?? 20) : (activeArch.depth ?? 16);
           } else if (toolMode.startsWith('place_arch_')) {
              isArch = true;
              archType = toolMode === 'place_arch_door' ? 'door' : toolMode === 'place_arch_window' ? 'window' : 'pillar';
              previewW = archType === 'door' ? 90 : archType === 'window' ? 120 : 40;
              previewH = archType === 'door' ? 205 : archType === 'window' ? 100 : 240;
              previewD = archType === 'pillar' ? 20 : 16;
           } else if (toolMode.startsWith('place_')) {
              const specs = getCabinetSpecsFromTool(toolMode, cabinets);
              previewW = specs.width;
              previewH = specs.height;
              previewD = specs.depth;
           }

           const wallThickness = ghostCabinet.wallThickness || 20;
           const casingDepth = Math.max(previewD, wallThickness + 4);
           const pillarPreviewZ = (ghostCabinet.inwardSign ?? 1) * (wallThickness / 2 + previewD / 2);
           const posX = ghostCabinet.pos[0];
           const posY = ghostCabinet.pos[1];
           const posZ = ghostCabinet.pos[2];

           return (
             <group position={[posX, posY, posZ]} rotation={[0, isArch ? ghostCabinet.rot + Math.PI / 2 : ghostCabinet.rot, 0]}>
               {isArch ? (
                 <group>
                   {archType === 'door' && (
                     <group>
                       {/* Marco perimetral abrazando el espesor del muro */}
                       <mesh position={[0, 0, 0]}>
                         <boxGeometry args={[previewW, previewH, casingDepth]} />
                         <meshStandardMaterial color="#38bdf8" transparent opacity={0.35} side={THREE.DoubleSide} />
                         <Edges scale={1.0} color="#0284c7" renderOrder={2000} />
                       </mesh>
                       {/* Tapajuntas frontal cara interior */}
                       <mesh position={[0, 0, casingDepth / 2 + 0.6]}>
                         <boxGeometry args={[previewW + 8, previewH + 4, 1.2]} />
                         <meshStandardMaterial color="#0284c7" transparent opacity={0.7} side={THREE.DoubleSide} />
                         <Edges scale={1.0} color="#0369a1" renderOrder={2001} />
                       </mesh>
                       {/* Tapajuntas trasero cara exterior */}
                       <mesh position={[0, 0, -casingDepth / 2 - 0.6]}>
                         <boxGeometry args={[previewW + 8, previewH + 4, 1.2]} />
                         <meshStandardMaterial color="#0284c7" transparent opacity={0.7} side={THREE.DoubleSide} />
                         <Edges scale={1.0} color="#0369a1" renderOrder={2001} />
                       </mesh>
                       {/* Hoja de puerta interior */}
                       <mesh position={[0, 0, 0]}>
                         <boxGeometry args={[previewW - 8, previewH - 6, 3.8]} />
                         <meshStandardMaterial color="#cbd5e1" transparent opacity={0.65} side={THREE.DoubleSide} />
                       </mesh>
                     </group>
                   )}
                   {archType === 'window' && (
                     <group>
                       {/* Marco perimetral abrazando el espesor del muro */}
                       <mesh position={[0, 0, 0]}>
                         <boxGeometry args={[previewW, previewH, casingDepth]} />
                         <meshStandardMaterial color="#38bdf8" transparent opacity={0.35} side={THREE.DoubleSide} />
                         <Edges scale={1.0} color="#0284c7" renderOrder={2000} />
                       </mesh>
                       {/* Chambrana frontal cara interior */}
                       <mesh position={[0, 0, casingDepth / 2 + 0.6]}>
                         <boxGeometry args={[previewW + 8, previewH + 8, 1.2]} />
                         <meshStandardMaterial color="#0284c7" transparent opacity={0.7} side={THREE.DoubleSide} />
                         <Edges scale={1.0} color="#0369a1" renderOrder={2001} />
                       </mesh>
                       {/* Chambrana trasera cara exterior */}
                       <mesh position={[0, 0, -casingDepth / 2 - 0.6]}>
                         <boxGeometry args={[previewW + 8, previewH + 8, 1.2]} />
                         <meshStandardMaterial color="#0284c7" transparent opacity={0.7} side={THREE.DoubleSide} />
                         <Edges scale={1.0} color="#0369a1" renderOrder={2001} />
                       </mesh>
                       {/* Vidrio central */}
                       <mesh position={[0, 0, 0]}>
                         <boxGeometry args={[previewW - 10, previewH - 10, 1.5]} />
                         <meshStandardMaterial color="#bae6fd" transparent opacity={0.5} side={THREE.DoubleSide} />
                       </mesh>
                     </group>
                   )}
                   {archType === 'pillar' && (
                     <mesh position={[0, 0, pillarPreviewZ]}>
                       <boxGeometry args={[previewW, previewH, previewD]} />
                       <meshStandardMaterial color="#38bdf8" transparent opacity={0.6} side={THREE.DoubleSide} />
                       <Edges scale={1.0} color="#0284c7" renderOrder={2000} />
                     </mesh>
                   )}
                 </group>
               ) : (
                 <mesh>
                   <boxGeometry args={[previewW, previewH, previewD]} />
                   <meshStandardMaterial color={ghostCabinet.isColliding ? '#ef4444' : '#f97316'} transparent opacity={0.45} />
                   <Edges scale={1.0} color={ghostCabinet.isColliding ? '#ef4444' : '#f97316'} />
                 </mesh>
               )}
               {toolMode === 'move_active' && (
                 <MoveArrowGizmo height={previewH} width={previewW} depth={previewD} isColliding={ghostCabinet.isColliding} />
               )}
             </group>
           );
        })()}
      </group>
    </>
  )
}

export function KitchenScene({ theme = 'dark' }: { theme?: 'dark' | 'light' }) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const cameraBridgeRef = useRef<THREE.Camera | null>(null);
  const multiSelectMode = useKitchenStore((s) => s.multiSelectMode);
  const hasMultiSelection = useKitchenStore((s) => s.selectedCabinetIds.length > 0);
  const isDraggingMultiSelected = useKitchenStore(
    (s) => Boolean(s.draggingCabinetId && s.selectedCabinetIds.includes(s.draggingCabinetId))
  );
  const [marqueeRect, setMarqueeRect] = useState<{ x: number; y: number; w: number; h: number } | null>(null);

  const handleMarqueePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const state = useKitchenStore.getState();
    if (!state.multiSelectMode || state.toolMode !== 'select') return;
    if (
      (e.nativeEvent as any)?.__cabinetMultiHandled ||
      state.draggingCabinetId ||
      state.draggingWallId ||
      state.draggingArchElementId ||
      state.draggingAuxCountertopId
    ) {
      return;
    }

    const container = containerRef.current;
    if (!container) return;
    const bounds = container.getBoundingClientRect();
    const startX = e.clientX - bounds.left;
    const startY = e.clientY - bounds.top;
    const additive = e.shiftKey;

    let latestRect = { x: startX, y: startY, w: 0, h: 0 };

    const handleMove = (moveEvent: PointerEvent) => {
      const curX = Math.max(0, Math.min(bounds.width, moveEvent.clientX - bounds.left));
      const curY = Math.max(0, Math.min(bounds.height, moveEvent.clientY - bounds.top));
      const x = Math.min(startX, curX);
      const y = Math.min(startY, curY);
      const w = Math.abs(curX - startX);
      const h = Math.abs(curY - startY);
      latestRect = { x, y, w, h };
      if (w > 4 || h > 4) {
        setMarqueeRect(latestRect);
      }
    };

    const handleUp = () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      setMarqueeRect(null);

      const currentState = useKitchenStore.getState();
      if (!currentState.multiSelectMode) return;

      if (latestRect.w < 6 && latestRect.h < 6) {
        if (!additive) {
          currentState.clearMultiSelection();
        }
        return;
      }

      const cam = cameraBridgeRef.current;
      if (!cam) return;
      cam.updateMatrixWorld();

      const rx1 = latestRect.x;
      const ry1 = latestRect.y;
      const rx2 = latestRect.x + latestRect.w;
      const ry2 = latestRect.y + latestRect.h;

      const matchedIds: string[] = [];
      const tmpVec = new THREE.Vector3();

      for (const cab of currentState.cabinets) {
        const cx = Number(cab.position?.[0]) || 0;
        const cy = Number(cab.position?.[1]) || cab.height / 2;
        const cz = Number(cab.position?.[2]) || 0;
        const rot = Number(cab.rotation) || 0;
        const cosR = Math.cos(rot);
        const sinR = Math.sin(rot);
        const hw = (cab.width || 60) / 2;
        const hh = (cab.height || 80) / 2;
        const hd = (cab.depth || 60) / 2;

        tmpVec.set(cx, cy, cz).project(cam);
        if (tmpVec.z < -1 || tmpVec.z > 1) continue;
        const centerSx = (tmpVec.x * 0.5 + 0.5) * bounds.width;
        const centerSy = (-tmpVec.y * 0.5 + 0.5) * bounds.height;

        if (centerSx >= rx1 && centerSx <= rx2 && centerSy >= ry1 && centerSy <= ry2) {
          matchedIds.push(cab.id);
          continue;
        }

        let minSx = centerSx;
        let maxSx = centerSx;
        let minSy = centerSy;
        let maxSy = centerSy;
        for (const sxSign of [-1, 1]) {
          for (const sySign of [-1, 1]) {
            for (const szSign of [-1, 1]) {
              const lx = sxSign * hw;
              const ly = sySign * hh;
              const lz = szSign * hd;
              const wx = cx + lx * cosR + lz * sinR;
              const wy = cy + ly;
              const wz = cz - lx * sinR + lz * cosR;
              tmpVec.set(wx, wy, wz).project(cam);
              if (tmpVec.z >= -1 && tmpVec.z <= 1) {
                const px = (tmpVec.x * 0.5 + 0.5) * bounds.width;
                const py = (-tmpVec.y * 0.5 + 0.5) * bounds.height;
                if (px < minSx) minSx = px;
                if (px > maxSx) maxSx = px;
                if (py < minSy) minSy = py;
                if (py > maxSy) maxSy = py;
              }
            }
          }
        }

        const intersects = !(maxSx < rx1 || minSx > rx2 || maxSy < ry1 || minSy > ry2);
        if (intersects) {
          matchedIds.push(cab.id);
        }
      }

      if (additive) {
        currentState.setSelectedCabinetIds([...currentState.selectedCabinetIds, ...matchedIds]);
      } else {
        currentState.setSelectedCabinetIds(matchedIds);
      }
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
  };

  const containerCursorClass = !multiSelectMode
    ? ''
    : marqueeRect
      ? 'cursor-crosshair'
      : isDraggingMultiSelected
        ? 'cursor-grabbing'
        : hasMultiSelection
          ? 'cursor-grab'
          : 'cursor-crosshair';

  return (
    <div
      ref={containerRef}
      onPointerDown={handleMarqueePointerDown}
      className={`relative w-full h-full select-none ${containerCursorClass}`}
    >
      <Canvas 
        shadows={{ type: THREE.PCFSoftShadowMap }}
        camera={{ far: 40000 }}
        gl={{ 
          antialias: true, 
          powerPreference: 'high-performance',
          preserveDrawingBuffer: true,
        }}
        onPointerMissed={() => {
          const state = useKitchenStore.getState();
          if (state.multiSelectMode) return;
          if (state.toolMode === 'select') {
            state.setActiveCabinet(null);
            state.setActiveArchElement(null);
            state.setActiveAuxCountertopId(null);
          }
        }}
      >
        <React.Suspense fallback={null}>
          <SceneContent theme={theme} cameraBridgeRef={cameraBridgeRef} />
        </React.Suspense>
      </Canvas>
      {marqueeRect && (
        <div
          className="pointer-events-none absolute z-30 rounded-md border-2 border-dashed border-orange-500 bg-orange-500/15 shadow-[0_0_0_1px_rgba(249,115,22,0.35)]"
          style={{
            left: `${marqueeRect.x}px`,
            top: `${marqueeRect.y}px`,
            width: `${marqueeRect.w}px`,
            height: `${marqueeRect.h}px`,
          }}
        />
      )}
    </div>
  )
}

function MoveArrowGizmo({ height, width, depth, isColliding }: { height: number; width: number; depth: number; isColliding?: boolean }) {
  const groupRef = React.useRef<THREE.Group>(null);
  const color = isColliding ? '#ef4444' : '#f97316';
  const glowColor = isColliding ? '#fca5a5' : '#fed7aa';

  useFrame(({ clock }) => {
    if (!groupRef.current) return;
    const t = clock.getElapsedTime();
    groupRef.current.position.y = height / 2 + 18 + Math.sin(t * 5) * 2.5;
  });

  const arrowArm = Math.max(25, Math.min(45, width * 0.4));

  return (
    <group position={[0, 0, 0]}>
      {/* 1. Flechas cardinales en el piso/base del mueble indicando traslación */}
      <group position={[0, -height / 2 + 0.5, 0]}>
        {/* Eje X (Izquierda / Derecha) */}
        <Line points={[[-arrowArm, 0, 0], [arrowArm, 0, 0]]} color={color} lineWidth={3} depthTest={false} renderOrder={1001} />
        <mesh position={[arrowArm, 0, 0]} rotation={[0, 0, -Math.PI / 2]}>
          <coneGeometry args={[2.5, 5, 8]} />
          <meshBasicMaterial color={color} depthTest={false} />
        </mesh>
        <mesh position={[-arrowArm, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
          <coneGeometry args={[2.5, 5, 8]} />
          <meshBasicMaterial color={color} depthTest={false} />
        </mesh>

        {/* Eje Z (Adelante / Atrás) */}
        <Line points={[[0, 0, -arrowArm], [0, 0, arrowArm]]} color={color} lineWidth={3} depthTest={false} renderOrder={1001} />
        <mesh position={[0, 0, arrowArm]} rotation={[Math.PI / 2, 0, 0]}>
          <coneGeometry args={[2.5, 5, 8]} />
          <meshBasicMaterial color={color} depthTest={false} />
        </mesh>
        <mesh position={[0, 0, -arrowArm]} rotation={[-Math.PI / 2, 0, 0]}>
          <coneGeometry args={[2.5, 5, 8]} />
          <meshBasicMaterial color={color} depthTest={false} />
        </mesh>
      </group>

      {/* 2. Flecha / Cursor 3D vertical descendente situada directamente sobre el mueble */}
      <group ref={groupRef} position={[0, height / 2 + 18, 0]}>
        {/* Fuste cilíndrico de la flecha */}
        <mesh position={[0, 6, 0]}>
          <cylinderGeometry args={[1.2, 1.2, 12, 16]} />
          <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.6} roughness={0.2} metalness={0.8} />
        </mesh>
        {/* Punta cónica de la flecha apuntando hacia abajo al mueble */}
        <mesh position={[0, 0, 0]} rotation={[Math.PI, 0, 0]}>
          <coneGeometry args={[4.5, 9, 24]} />
          <meshStandardMaterial color={color} emissive={glowColor} emissiveIntensity={0.8} roughness={0.2} metalness={0.8} />
        </mesh>

        {/* Anillo de enfoque / halo luminoso */}
        <mesh position={[0, 12, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <torusGeometry args={[5, 0.6, 12, 24]} />
          <meshBasicMaterial color={color} />
        </mesh>

        {/* Rótulo 3D flotante */}
        <group position={[0, 16, 0]}>
          <Text
            fontSize={6.5}
            color={color}
            anchorX="center"
            anchorY="bottom"
            material-depthTest={false}
            material-toneMapped={false}
            renderOrder={1002}
          >
            {isColliding ? '⚠️ POSICIÓN BLOQUEADA' : '✛ MOVER ELEMENTO'}
          </Text>
          <Text
            position={[0, -4.5, 0]}
            fontSize={4}
            color="#ffffff"
            anchorX="center"
            anchorY="bottom"
            material-depthTest={false}
            material-toneMapped={false}
            renderOrder={1002}
          >
            Clic en muro o piso para fijar
          </Text>
        </group>
      </group>
    </group>
  );
}

function WallPreview({start, end, thickness, height}: any) {
  const length = Math.hypot(end[0] - start[0], end[1] - start[1]);
  const cx = (start[0] + end[0]) / 2;
  const cz = (start[1] + end[1]) / 2;
  const rotY = Math.atan2(start[0] - end[0], start[1] - end[1]);

  return (
    <group position={[cx, height/2, cz]} rotation={[0, rotY, 0]}>
      <mesh position={[0, 0, 0]}>
        <boxGeometry args={[thickness, height, length]} />
        <meshStandardMaterial color="#f97316" transparent opacity={0.65} roughness={0.7} />
      </mesh>
      <group position={[0, height / 2 + 10, 0]} renderOrder={999}>
        <Line points={[[0, 0, -length / 2], [0, 0, length / 2]]} color="#f97316" lineWidth={2.5} depthTest={false} renderOrder={999} />
        <Line points={[[-3, 0, -length / 2], [3, 0, -length / 2]]} color="#f97316" lineWidth={2.5} depthTest={false} renderOrder={999} />
        <Line points={[[-3, 0, length / 2], [3, 0, length / 2]]} color="#f97316" lineWidth={2.5} depthTest={false} renderOrder={999} />
        <Text position={[0, 4, 0]} rotation={[0, Math.PI / 2, 0]} fontSize={8} color="#f97316" anchorX="center" anchorY="bottom" material-depthTest={false} material-toneMapped={false} renderOrder={1000}>
          {`${Math.round(length)} cm`}
        </Text>
      </group>
    </group>
  );
}
