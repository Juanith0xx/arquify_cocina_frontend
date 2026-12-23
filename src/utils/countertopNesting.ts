import { CountertopConfig, QstoneProductItem, DEFAULT_QSTONE_CATALOG, QSTONE_SINKS, FDV_COOKTOPS, IslandBackConfig } from '../types/countertop';
import { CabinetType, ArchitecturalElement } from '../store/kitchenStore';
import { getPillarsBox2D, detectPeninsulaWings, PeninsulaConnectorWingMatch } from './kitchenCollision';

export interface CountertopPiece {
  id: string;
  name: string;
  type: 'slab' | 'apron' | 'backsplash' | 'waterfall';
  lengthMm: number;
  widthMm: number;
  thicknessMm: number;
  areaM2: number;
  edgePolishingM: number;
  notes?: string;
  runId?: string;
  hasCutout?: 'sink' | 'cooktop';
  cutoutWidthMm?: number;
  cutoutDepthMm?: number;
  cutoutOffsetMm?: number;
}

export interface FullBacksplashPanel {
  x0: number; // cm en eje local X de la corrida
  x1: number; // cm en eje local X de la corrida
  lengthCm: number;
  heightCm: number;
  lengthMm: number;
  heightMm: number;
  underWallCabinet: boolean;
  isTransportSplit: boolean;
}

export interface FullBacksplashLayout {
  bsMinX: number;
  bsMaxX: number;
  bsLenCm: number;
  bsBottomY: number;
  bsBackZ: number;
  targetHeightCm: number;
  panels: FullBacksplashPanel[];
}

export interface NestedPiecePlacement {
  pieceId: string;
  pieceName: string;
  type: 'slab' | 'apron' | 'backsplash' | 'waterfall';
  x: number; // mm from slab left
  y: number; // mm from slab top
  widthMm: number;
  lengthMm: number;
  rotated: boolean;
  slabIndex: number;
  hasCutout?: 'sink' | 'cooktop';
  cutoutWidthMm?: number;
  cutoutDepthMm?: number;
  cutoutOffsetMm?: number;
}

export interface SlabLayout {
  slabIndex: number;
  slabWidthMm: number; // 3200
  slabHeightMm: number; // 1600
  pieces: NestedPiecePlacement[];
  usedAreaM2: number;
  efficiencyPercent: number;
  offcutAreaM2: number;
}

export interface ContinuousRunInfo {
  id: string;
  name: string;
  type: 'base' | 'island';
  cabinets: CabinetType[];
  totalLengthMm: number;
  depthMm: number;
  heightMm: number;
  segmentsCount: number;
  segmentLengthsMm: number[];
  buildingType: 'casa' | 'edificio';
  maxTransportLengthMm: number;
  startFlankWorld: [number, number];
  endFlankWorld: [number, number];
  centerWorld: [number, number, number];
  rotation: number;
  canWaterfallLeft: boolean;
  canWaterfallRight: boolean;
  cornerExtensionLeftMm: number;
  cornerExtensionRightMm: number;
  cornerTrimLeftMm?: number;
  cornerTrimRightMm?: number;
  backsplashExtLeftMm?: number;
  backsplashExtRightMm?: number;
  extensionToWallLeftMm?: number;
  extensionToWallRightMm?: number;
  overhangFrontMm?: number;
  overhangRearMm?: number;
  overhangLeftMm?: number;
  overhangRightMm?: number;
  leftCoverThickMm?: number;
  rightCoverThickMm?: number;
  isPeninsulaRun?: boolean;
  peninsulaConnectorId?: string;
  peninsulaBackExtLeftMm?: number;
  peninsulaBackExtRightMm?: number;
}

export interface CountertopBOM {
  pieces: CountertopPiece[];
  totalNetAreaM2: number;
  slabsCount: number;
  slabAreaM2: number;
  grossBilledM2: number;
  efficiencyPercent: number;
  totalLinearEdgeM: number;
  cutouts: {
    type: 'sink' | 'cooktop';
    modelName: string;
    cutoutWidthMm: number;
    cutoutDepthMm: number;
    polished: boolean;
  }[];
  product: QstoneProductItem;
  materialCostClp: number;
  fabricationCostClp: number;
  totalCostClp: number;
  runs: ContinuousRunInfo[];
  slabsLayout: SlabLayout[];
}

/**
 * Determina si un punto de flanco en coordenadas de mundo colisiona o linda directamente
 * con un mueble de despensa (tipo 'tall') o columna/muro alto.
 */
export function isFlankBlockedByTall(
  flankWorld: [number, number],
  allCabinets: CabinetType[],
  toleranceCm = 8
): boolean {
  return allCabinets.some((c) => {
    if (c.type !== 'tall') return false;
    const rot = c.rotation || 0;
    const cos = Math.cos(rot);
    const sin = Math.sin(rot);
    // Three.js: uX = [cos, -sin], uZ = [sin, cos]
    const dx = flankWorld[0] - c.position[0];
    const dz = flankWorld[1] - c.position[2];
    const localX = dx * cos - dz * sin;
    const localZ = dx * sin + dz * cos;
    return (
      Math.abs(localX) <= c.width / 2 + toleranceCm &&
      Math.abs(localZ) <= c.depth / 2 + toleranceCm
    );
  });
}

/**
 * Determina si un flanco linda con otro mueble perpendicular o de esquina
 */
export function isFlankBlockedByAnyCabinet(
  flankWorld: [number, number],
  runCabinetIds: Set<string>,
  allCabinets: CabinetType[],
  toleranceCm = 8
): boolean {
  return allCabinets.some((c) => {
    if (runCabinetIds.has(c.id)) return false;
    if (c.type !== 'base' && c.type !== 'tall') return false;
    const rot = c.rotation || 0;
    const cos = Math.cos(rot);
    const sin = Math.sin(rot);
    const dx = flankWorld[0] - c.position[0];
    const dz = flankWorld[1] - c.position[2];
    const localX = dx * cos - dz * sin;
    const localZ = dx * sin + dz * cos;
    return (
      Math.abs(localX) <= c.width / 2 + toleranceCm &&
      Math.abs(localZ) <= c.depth / 2 + toleranceCm
    );
  });
}

/**
 * Determina si un flanco linda directamente con un pilar arquitectónico.
 */
export function isFlankBlockedByPillar(
  flankWorld: [number, number],
  elements: ArchitecturalElement[] = [],
  walls: { id: string; start: [number, number]; end: [number, number]; thickness?: number }[] = [],
  toleranceCm = 8
): boolean {
  if (!elements || elements.length === 0) return false;
  const pillarBoxes = getPillarsBox2D(elements, walls);
  return pillarBoxes.some((pBox) => {
    const dx = flankWorld[0] - pBox.center[0];
    const dz = flankWorld[1] - pBox.center[1];
    const uX = pBox.axes[0];
    const uZ = pBox.axes[1];
    const localX = dx * uX[0] + dz * uX[1];
    const localZ = dx * uZ[0] + dz * uZ[1];
    return (
      Math.abs(localX) <= pBox.width / 2 + toleranceCm &&
      Math.abs(localZ) <= pBox.depth / 2 + toleranceCm
    );
  });
}

/**
 * Calcula la extensión requerida del respaldo en el extremo izquierdo o derecho
 * para cubrir el rincón en encuentros de esquina en L.
 */
export function detectCornerBacksplashExtension(
  flankWorld: [number, number],
  runRot: number,
  isLeftFlank: boolean,
  runCabIds: Set<string>,
  allCabinets: CabinetType[],
  walls: { id: string; start: [number, number]; end: [number, number]; thickness?: number }[] = [],
  architecturalElements: ArchitecturalElement[] = []
): number {
  if (isFlankBlockedByPillar(flankWorld, architecturalElements, walls, 5)) {
    return 0;
  }
  const cos = Math.cos(runRot);
  const sin = Math.sin(runRot);
  // Vector apuntando hacia afuera del extremo de la corrida:
  // Si es flank izquierdo, hacia afuera es [-cos, sin]. Si es derecho, es [cos, -sin].
  const outwardDir: [number, number] = isLeftFlank ? [-cos, sin] : [cos, -sin];

  let rawExtCm = 0;

  // 1. Buscar mueble perpendicular adyacente en este extremo
  for (const other of allCabinets) {
    if (runCabIds.has(other.id)) continue;
    if (other.type !== 'base' && other.type !== 'tall') continue;

    const oRot = other.rotation || 0;
    const dot = Math.cos(oRot - runRot);
    // Perpendicular si el producto punto de ángulos es cercano a 0 (dentro de ~25° de ortogonalidad)
    if (Math.abs(dot) > 0.4) continue;

    const dx = other.position[0] - flankWorld[0];
    const dz = other.position[2] - flankWorld[1];
    const projOutward = dx * outwardDir[0] + dz * outwardDir[1];

    if (projOutward > -12 && projOutward < Math.max(other.width, other.depth) + 25) {
      const distToCab = Math.hypot(dx, dz);
      if (distToCab < Math.max(other.width, other.depth) + 30) {
        rawExtCm = (other.depth || 60) + 2;
        break;
      }
    }
  }

  if (rawExtCm <= 0) return 0;

  // 2. SEGURIDAD Y PRECISIÓN ESTRUCTURAL:
  // Si en la trayectoria de extensión hay un pilar arquitectónico, recortar la extensión
  // para que remate limpiamente contra la cara del pilar sin perforarlo.
  if (architecturalElements && architecturalElements.length > 0) {
    const pillarBoxes = getPillarsBox2D(architecturalElements, walls);
    for (const pBox of pillarBoxes) {
      const uX = pBox.axes[0];
      const uZ = pBox.axes[1];
      for (let t = 2; t <= rawExtCm; t += 2) {
        const ptX = flankWorld[0] + t * outwardDir[0];
        const ptZ = flankWorld[1] + t * outwardDir[1];
        const localX = (ptX - pBox.center[0]) * uX[0] + (ptZ - pBox.center[1]) * uX[1];
        const localZ = (ptX - pBox.center[0]) * uZ[0] + (ptZ - pBox.center[1]) * uZ[1];
        if (
          Math.abs(localX) <= pBox.width / 2 + 1 &&
          Math.abs(localZ) <= pBox.depth / 2 + 1
        ) {
          rawExtCm = Math.max(0, t - 2);
          break;
        }
      }
    }
  }

  return Math.round(rawExtCm * 10);
}

/**
 * Detecta la distancia exacta desde el flanco exterior de la corrida hasta la cara
 * de un muro o pilar arquitectónico frontal/adyacente, permitiendo que la cubierta
 * remate a tope contra el muro/pilar si el usuario activó la opción.
 */
export function getEffectiveWallsFromInputs(
  walls?: { id: string; start: [number, number]; end: [number, number]; thickness?: number; height?: number }[],
  roomConfig?: any
): { id: string; start: [number, number]; end: [number, number]; thickness: number; height?: number }[] {
  if (roomConfig?.vertices && roomConfig.vertices.length >= 3) {
    return roomConfig.vertices.map((v: any, i: number, arr: any[]) => {
      const next = arr[(i + 1) % arr.length];
      return {
        id: `wall_${i}`,
        start: [v.x, v.y] as [number, number],
        end: [next.x, next.y] as [number, number],
        thickness: roomConfig.wallThickness || 20,
        height: roomConfig.wallHeight || 250,
      };
    });
  }
  if (walls && walls.length > 0) {
    return walls.map((w, idx) => ({
      id: w.id || `wall_${idx}`,
      start: w.start,
      end: w.end,
      thickness: w.thickness || 20,
      height: w.height || 250,
    }));
  }
  return [];
}

/**
 * Detecta si el extremo libre de una corrida puede extenderse hacia un muro, pilar arquitectónico
 * o mueble adyacente dentro de una distancia máxima configurable (maxGapCm).
 * Calcula con precisión geométrica el tope exacto contra la cara interior del elemento.
 */
export function detectCountertopExtensionToWallOrPillar(
  flankWorld: [number, number],
  runRot: number,
  isLeftFlank: boolean,
  walls: { id: string; start: [number, number]; end: [number, number]; thickness?: number }[] = [],
  architecturalElements: ArchitecturalElement[] = [],
  maxGapCm = 50,
  roomConfig?: any,
  allCabinets: CabinetType[] = [],
  runCabIds: Set<string> = new Set()
): number {
  const effectiveWalls = getEffectiveWallsFromInputs(walls, roomConfig);
  const cos = Math.cos(runRot);
  const sin = Math.sin(runRot);
  // Vector apuntando hacia afuera del flanco (en plano XZ de Three.js):
  // Local +X rotado por runRot es [cos, -sin] (extremo derecho)
  // Local -X rotado por runRot es [-cos, sin] (extremo izquierdo)
  const outwardDir: [number, number] = isLeftFlank ? [-cos, sin] : [cos, -sin];

  let minGapCm = Infinity;

  // 1. Verificar muros perpendiculares u oblicuos en la trayectoria del rayo
  if (effectiveWalls.length > 0) {
    for (const w of effectiveWalls) {
      const wdx = w.end[0] - w.start[0];
      const wdz = w.end[1] - w.start[1];
      const wLen = Math.hypot(wdx, wdz);
      if (wLen < 5) continue;

      const wallDir: [number, number] = [wdx / wLen, wdz / wLen];

      // Intersección de rayo desde flankWorld a lo largo de outwardDir con la recta del muro:
      // flankWorld + t * outwardDir = w.start + s * wallDir
      const denom = outwardDir[0] * wallDir[1] - outwardDir[1] * wallDir[0];
      if (Math.abs(denom) > 1e-4) {
        const dx = w.start[0] - flankWorld[0];
        const dz = w.start[1] - flankWorld[1];
        const t = (dx * wallDir[1] - dz * wallDir[0]) / denom;
        const s = (dx * outwardDir[1] - dz * outwardDir[0]) / denom;

        const halfThick = (w.thickness || 20) / 2;
        // Distancia neta hasta la cara interior del muro (descontando el semi-espesor proyectado)
        const tFace = t - (halfThick / Math.abs(denom));

        // s es la posición a lo largo del segmento de muro en cm (desde 0 en w.start hasta wLen en w.end).
        // Aceptamos intersecciones dentro de la extensión del muro con margen por su espesor:
        if (tFace > 0.5 && tFace <= maxGapCm && s >= -halfThick && s <= wLen + halfThick) {
          if (tFace < minGapCm) {
            minGapCm = tFace;
          }
        }
      }
    }
  }

  // 2. Verificar pilares arquitectónicos
  if (architecturalElements && architecturalElements.length > 0) {
    const pillarBoxes = getPillarsBox2D(architecturalElements, effectiveWalls);
    for (const pBox of pillarBoxes) {
      const uX = pBox.axes[0];
      const uZ = pBox.axes[1];
      const maxSteps = Math.min(maxGapCm, 300);
      for (let t = 1; t <= maxSteps; t += 1) {
        const ptX = flankWorld[0] + t * outwardDir[0];
        const ptZ = flankWorld[1] + t * outwardDir[1];
        const localX = (ptX - pBox.center[0]) * uX[0] + (ptZ - pBox.center[1]) * uX[1];
        const localZ = (ptX - pBox.center[0]) * uZ[0] + (ptZ - pBox.center[1]) * uZ[1];
        if (
          Math.abs(localX) <= pBox.width / 2 + 0.5 &&
          Math.abs(localZ) <= pBox.depth / 2 + 0.5
        ) {
          if (t < minGapCm) {
            minGapCm = t;
          }
          break;
        }
      }
    }
  }

  // 3. Verificar gabinetes adyacentes a través del vano (ej. vano de lavavajillas o columna)
  if (allCabinets && allCabinets.length > 0) {
    for (const other of allCabinets) {
      if (runCabIds.has(other.id)) continue;
      const otherRot = other.rotation || 0;
      const oCos = Math.cos(otherRot);
      const oSin = Math.sin(otherRot);
      const oWidth = other.width || 60;
      const oDepth = other.depth || 60;
      const oX = other.position[0];
      const oZ = other.position[2];

      const maxSteps = Math.min(maxGapCm, minGapCm === Infinity ? maxGapCm : minGapCm);
      for (let t = 2; t <= maxSteps; t += 2) {
        const ptX = flankWorld[0] + t * outwardDir[0];
        const ptZ = flankWorld[1] + t * outwardDir[1];
        const relX = ptX - oX;
        const relZ = ptZ - oZ;
        const localX = relX * oCos - relZ * oSin;
        const localZ = relX * oSin + relZ * oCos;
        if (Math.abs(localX) <= oWidth / 2 + 0.5 && Math.abs(localZ) <= oDepth / 2 + 0.5) {
          if (t < minGapCm) {
            minGapCm = t;
          }
          break;
        }
      }
    }
  }

  if (minGapCm === Infinity || minGapCm <= 0.5) return 0;
  return Math.round(minGapCm * 10);
}

/**
 * Resuelve y coordina encuentros de esquina en L entre corridas perpendiculares:
 * - Calcula el vértice exacto de intersección de muros posteriores (P_corner).
 * - Corrida Pasante (Dominante): La cubierta y el respaldo llegan de forma exacta hasta la cara del muro perpendicular (0 salientes hacia el exterior).
 * - Corrida a Tope (Secundaria): Se corta milimétricamente en la cara frontal de la cubierta pasante (0 colisión/traslape), mientras su respaldo continúa pegado al muro hasta el vértice P_corner (0 huecos).
 */
export function resolveCornerEncounters(runs: ContinuousRunInfo[]) {
  if (runs.length < 2) return;

  for (let i = 0; i < runs.length; i++) {
    for (let j = i + 1; j < runs.length; j++) {
      const runA = runs[i];
      const runB = runs[j];

      // Encuentro en L entre corrida base contra muro y corrida península (tipo isla) acoplada al conector esquinero
      const isBasePeninsulaPair =
        (runA.type === 'base' && runB.type === 'island' && runB.isPeninsulaRun) ||
        (runB.type === 'base' && runA.type === 'island' && runA.isPeninsulaRun);

      if (isBasePeninsulaPair) {
        const runWall = runA.type === 'base' ? runA : runB;
        const runPen = runA.type === 'island' ? runA : runB;

        if (!runPen.peninsulaConnectorId || !runWall.cabinets.some((c) => c.id === runPen.peninsulaConnectorId)) {
          continue;
        }

        const rotW = runWall.rotation || 0;
        const rotP = runPen.rotation || 0;
        if (Math.abs(Math.cos(rotW - rotP)) > 0.45) continue;

        const uLW: [number, number] = [Math.cos(rotW), -Math.sin(rotW)];
        const uRW: [number, number] = [-Math.sin(rotW), -Math.cos(rotW)];
        const DcabW = runWall.cabinets[0]?.depth || 60;
        const PrearW: [number, number] = [
          runWall.centerWorld[0] + (DcabW / 2) * uRW[0],
          runWall.centerWorld[2] + (DcabW / 2) * uRW[1],
        ];

        const uLP: [number, number] = [Math.cos(rotP), -Math.sin(rotP)];
        const uRP: [number, number] = [-Math.sin(rotP), -Math.cos(rotP)];
        const DcabP = Math.max(...runPen.cabinets.map((c) => c.depth || 60));
        const overhangRearP = (runPen.overhangRearMm || 0) / 10;
        const PouterP: [number, number] = [
          runPen.centerWorld[0] + (DcabP / 2 + overhangRearP) * uRP[0],
          runPen.centerWorld[2] + (DcabP / 2 + overhangRearP) * uRP[1],
        ];

        const detP = uLW[0] * uLP[1] - uLW[1] * uLP[0];
        if (Math.abs(detP) < 0.1) continue;

        const dxP = PouterP[0] - PrearW[0];
        const dyP = PouterP[1] - PrearW[1];
        const tCornerW = (dxP * uLP[1] - dyP * uLP[0]) / detP;
        const sCornerP = (dxP * uLW[1] - dyP * uLW[0]) / detP;

        const LcmW = runWall.totalLengthMm / 10;
        const LcmP = runPen.totalLengthMm / 10;
        const distW = Math.max(0, -LcmW / 2 - tCornerW, tCornerW - LcmW / 2);
        const distP = Math.max(0, -LcmP / 2 - sCornerP, sCornerP - LcmP / 2);
        const maxPenDist = Math.max(DcabW, DcabP) + overhangRearP + 45;

        if (distW <= maxPenDist && distP <= maxPenDist) {
          const isLeftW = tCornerW < 0;
          const isLeftP = sCornerP < 0;
          const DtotalWCm = (runWall.depthMm || 620) / 10;

          // Corrida contra muro (Dominante): conserva respaldo en muro y extiende cubierta/respaldo para empalmar con el voladizo trasero de la península
          if (isLeftW) {
            const extCm = Math.max(0, -LcmW / 2 - tCornerW);
            runWall.cornerExtensionLeftMm = Math.round(extCm * 10);
            runWall.backsplashExtLeftMm = Math.round(extCm * 10);
            runWall.canWaterfallLeft = false;
          } else {
            const extCm = Math.max(0, tCornerW - LcmW / 2);
            runWall.cornerExtensionRightMm = Math.round(extCm * 10);
            runWall.backsplashExtRightMm = Math.round(extCm * 10);
            runWall.canWaterfallRight = false;
          }

          // Corrida península (A tope, sin respaldo): remata limpiamente contra el frente de la cubierta del muro
          if (isLeftP) {
            const sAbutP = sCornerP + DtotalWCm;
            const flankS = -LcmP / 2;
            if (flankS < sAbutP - 0.5) {
              runPen.cornerTrimLeftMm = Math.round((sAbutP - flankS) * 10);
              runPen.cornerExtensionLeftMm = 0;
            } else if (flankS > sAbutP + 0.5) {
              runPen.cornerExtensionLeftMm = Math.round((flankS - sAbutP) * 10);
              runPen.cornerTrimLeftMm = 0;
            } else {
              runPen.cornerExtensionLeftMm = 0;
              runPen.cornerTrimLeftMm = 0;
            }
            runPen.backsplashExtLeftMm = 0;
            runPen.canWaterfallLeft = false;
          } else {
            const sAbutP = sCornerP - DtotalWCm;
            const flankS = LcmP / 2;
            if (flankS > sAbutP + 0.5) {
              runPen.cornerTrimRightMm = Math.round((flankS - sAbutP) * 10);
              runPen.cornerExtensionRightMm = 0;
            } else if (flankS < sAbutP - 0.5) {
              runPen.cornerExtensionRightMm = Math.round((sAbutP - flankS) * 10);
              runPen.cornerTrimRightMm = 0;
            } else {
              runPen.cornerExtensionRightMm = 0;
              runPen.cornerTrimRightMm = 0;
            }
            runPen.backsplashExtRightMm = 0;
            runPen.canWaterfallRight = false;
          }
        }
        continue;
      }

      // Ambos deben ser de tipo base
      if (runA.type !== 'base' || runB.type !== 'base') continue;

      const rotA = runA.rotation || 0;
      const rotB = runB.rotation || 0;
      const dotRot = Math.cos(rotA - rotB);
      // Deben ser perpendiculares (aprox 90°)
      if (Math.abs(dotRot) > 0.45) continue;

      const uLA: [number, number] = [Math.cos(rotA), -Math.sin(rotA)];
      const uRA: [number, number] = [-Math.sin(rotA), -Math.cos(rotA)];
      const DcabA = runA.cabinets[0]?.depth || 60;
      const PrearA: [number, number] = [
        runA.centerWorld[0] + (DcabA / 2) * uRA[0],
        runA.centerWorld[2] + (DcabA / 2) * uRA[1],
      ];

      const uLB: [number, number] = [Math.cos(rotB), -Math.sin(rotB)];
      const uRB: [number, number] = [-Math.sin(rotB), -Math.cos(rotB)];
      const DcabB = runB.cabinets[0]?.depth || 60;
      const PrearB: [number, number] = [
        runB.centerWorld[0] + (DcabB / 2) * uRB[0],
        runB.centerWorld[2] + (DcabB / 2) * uRB[1],
      ];

      // Intersección de líneas de muros posteriores: PrearA + t*uLA = PrearB + s*uLB
      const det = uLA[0] * uLB[1] - uLA[1] * uLB[0];
      if (Math.abs(det) < 0.1) continue;

      const dx = PrearB[0] - PrearA[0];
      const dy = PrearB[1] - PrearA[1];
      const tCornerA = (dx * uLB[1] - dy * uLB[0]) / det;
      const sCornerB = (dx * uLA[1] - dy * uLA[0]) / det;

      const LcmA = runA.totalLengthMm / 10;
      const LcmB = runB.totalLengthMm / 10;

      // Verificar proximidad a los extremos de las corridas (máx ~90cm del rincón)
      const distA = Math.max(0, -LcmA / 2 - tCornerA, tCornerA - LcmA / 2);
      const distB = Math.max(0, -LcmB / 2 - sCornerB, sCornerB - LcmB / 2);
      const maxCornerDist = Math.max(DcabA, DcabB) + 30;

      if (distA <= maxCornerDist && distB <= maxCornerDist) {
        // Encuentro en L detectado
        let isADominant = runA.totalLengthMm > runB.totalLengthMm;
        if (runA.totalLengthMm === runB.totalLengthMm) {
          isADominant = Math.abs(Math.sin(rotA)) <= Math.abs(Math.sin(rotB));
        }

        const runDom = isADominant ? runA : runB;
        const runSec = isADominant ? runB : runA;
        const tCornerDom = isADominant ? tCornerA : sCornerB;
        const tCornerSec = isADominant ? sCornerB : tCornerA;
        const isLeftDom = tCornerDom < 0;
        const isLeftSec = tCornerSec < 0;

        const LdomCm = runDom.totalLengthMm / 10;
        const LsecCm = runSec.totalLengthMm / 10;
        const DtotalDomCm = (runDom.depthMm || 620) / 10;

        // 1. CORRIDA DOMINANTE (Pasante): Cubre el rincón hasta el muro posterior perpendicular exacto
        if (isLeftDom) {
          const bsExtCm = Math.max(0, -LdomCm / 2 - tCornerDom);
          runDom.backsplashExtLeftMm = Math.round(bsExtCm * 10);
          runDom.cornerExtensionLeftMm = Math.round(bsExtCm * 10);
          const trimCm = Math.max(0, tCornerDom - (-LdomCm / 2));
          if (trimCm > 0.5) runDom.cornerTrimLeftMm = Math.round(trimCm * 10);
          runDom.canWaterfallLeft = false;
        } else {
          const bsExtCm = Math.max(0, tCornerDom - LdomCm / 2);
          runDom.backsplashExtRightMm = Math.round(bsExtCm * 10);
          runDom.cornerExtensionRightMm = Math.round(bsExtCm * 10);
          const trimCm = Math.max(0, LdomCm / 2 - tCornerDom);
          if (trimCm > 0.5) runDom.cornerTrimRightMm = Math.round(trimCm * 10);
          runDom.canWaterfallRight = false;
        }

        // 2. CORRIDA SECUNDARIA (A tope): Cubierta termina en el frente de la dominante; Respaldo llega hasta el muro posterior
        if (isLeftSec) {
          // Respaldo continuo contra muro
          const bsExtCm = Math.max(0, -LsecCm / 2 - tCornerSec);
          runSec.backsplashExtLeftMm = Math.round(bsExtCm * 10);

          // Canto de cubierta a tope contra el frente de la corrida dominante
          const tAbutSec = tCornerSec + DtotalDomCm;
          const flankT = -LsecCm / 2;
          if (flankT < tAbutSec - 0.5) {
            runSec.cornerTrimLeftMm = Math.round((tAbutSec - flankT) * 10);
            runSec.cornerExtensionLeftMm = 0;
          } else if (flankT > tAbutSec + 0.5) {
            runSec.cornerExtensionLeftMm = Math.round((flankT - tAbutSec) * 10);
            runSec.cornerTrimLeftMm = 0;
          } else {
            runSec.cornerExtensionLeftMm = 0;
            runSec.cornerTrimLeftMm = 0;
          }
          runSec.canWaterfallLeft = false;
        } else {
          // Respaldo continuo contra muro
          const bsExtCm = Math.max(0, tCornerSec - LsecCm / 2);
          runSec.backsplashExtRightMm = Math.round(bsExtCm * 10);

          // Canto de cubierta a tope contra el frente de la corrida dominante
          const tAbutSec = tCornerSec - DtotalDomCm;
          const flankT = LsecCm / 2;
          if (flankT > tAbutSec + 0.5) {
            runSec.cornerTrimRightMm = Math.round((flankT - tAbutSec) * 10);
            runSec.cornerExtensionRightMm = 0;
          } else if (flankT < tAbutSec - 0.5) {
            runSec.cornerExtensionRightMm = Math.round((tAbutSec - flankT) * 10);
            runSec.cornerTrimRightMm = 0;
          } else {
            runSec.cornerExtensionRightMm = 0;
            runSec.cornerTrimRightMm = 0;
          }
          runSec.canWaterfallRight = false;
        }
      }
    }
  }
}

/**
 * Divide una corrida larga en tramos transportables (<= maxSegmentLengthMm)
 * desplazando las juntas de corte fuera de las zonas de calado de lavaplatos o encimera.
 */
function computeSafeSegmentLengthsMm(
  chain: CabinetType[],
  totalLengthMm: number,
  leftCoverThickMm: number,
  maxSegmentLengthMm: number,
  config?: CountertopConfig
): number[] {
  if (totalLengthMm <= maxSegmentLengthMm) {
    return [totalLengthMm];
  }

  // Detectar intervalos prohibidos para juntas (calado + 120 mm de margen sólido por lado)
  const forbiddenZones: Array<{ start: number; end: number }> = [];
  const cabinetSeams: number[] = [];
  let cursorMm = leftCoverThickMm;

  for (let i = 0; i < chain.length; i++) {
    const cab = chain[i];
    const cabLenMm = Math.round(cab.width * 10);
    const centerMm = cursorMm + cabLenMm / 2;

    const isSink =
      cab.id === config?.sinkCabinetId ||
      cab.variant === 'base_sink_2_doors' ||
      cab.variant === 'sink_2_doors';

    const isCooktop =
      cab.id === config?.cooktopCabinetId ||
      cab.variant === 'base_cooktop_3_drawers' ||
      cab.variant === 'cooktop_3_drawers';

    if (isSink) {
      const model =
        config?.sinkModel && config.sinkModel !== 'none'
          ? config.sinkModel
          : 'alfa_onec_3018';
      const cutW = QSTONE_SINKS[model]?.cutoutWidthMm || 730;
      forbiddenZones.push({
        start: Math.max(0, Math.round(centerMm - cutW / 2 - 120)),
        end: Math.min(totalLengthMm, Math.round(centerMm + cutW / 2 + 120)),
      });
    }

    if (isCooktop) {
      const model =
        config?.cooktopModel && config.cooktopModel !== 'none'
          ? config.cooktopModel
          : 'fdv_design_60';
      const cutW = FDV_COOKTOPS[model]?.cutoutWidthMm || 840;
      forbiddenZones.push({
        start: Math.max(0, Math.round(centerMm - cutW / 2 - 120)),
        end: Math.min(totalLengthMm, Math.round(centerMm + cutW / 2 + 120)),
      });
    }

    cursorMm += cabLenMm;
    if (i < chain.length - 1) {
      cabinetSeams.push(cursorMm);
    }
  }

  const isInForbidden = (posMm: number) =>
    forbiddenZones.some((z) => posMm > z.start && posMm < z.end);

  const minSegs = Math.ceil(totalLengthMm / maxSegmentLengthMm);

  for (let numSegs = minSegs; numSegs <= minSegs + 2; numSegs++) {
    const cuts: number[] = [];
    let prevCut = 0;
    let validAll = true;

    for (let k = 1; k < numSegs; k++) {
      const remSegs = numSegs - k;
      const minCut = Math.max(prevCut + 250, totalLengthMm - remSegs * maxSegmentLengthMm);
      const maxCut = Math.min(prevCut + maxSegmentLengthMm, totalLengthMm - remSegs * 250);
      if (minCut > maxCut) {
        validAll = false;
        break;
      }

      const ideal = Math.round(prevCut + (totalLengthMm - prevCut) / (remSegs + 1));
      const candidates = new Set<number>();
      if (ideal >= minCut && ideal <= maxCut) candidates.add(ideal);

      for (const seam of cabinetSeams) {
        if (seam >= minCut && seam <= maxCut) candidates.add(seam);
      }
      for (const z of forbiddenZones) {
        if (z.start >= minCut && z.start <= maxCut) candidates.add(z.start);
        if (z.end >= minCut && z.end <= maxCut) candidates.add(z.end);
      }
      candidates.add(minCut);
      candidates.add(maxCut);

      const safeCandidates = Array.from(candidates)
        .filter((c) => c >= minCut && c <= maxCut && !isInForbidden(c))
        .sort((a, b) => Math.abs(a - ideal) - Math.abs(b - ideal));

      if (safeCandidates.length === 0) {
        validAll = false;
        break;
      }

      const chosen = safeCandidates[0];
      cuts.push(chosen);
      prevCut = chosen;
    }

    if (validAll && totalLengthMm - prevCut <= maxSegmentLengthMm) {
      const lengths: number[] = [];
      let start = 0;
      for (const cut of cuts) {
        lengths.push(cut - start);
        start = cut;
      }
      lengths.push(totalLengthMm - start);
      return lengths;
    }
  }

  // Fallback uniforme si una geometría extrema no admite margen completo
  const baseSeg = Math.floor(totalLengthMm / minSegs);
  const remainder = totalLengthMm - baseSeg * minSegs;
  return Array.from({ length: minSegs }, (_, idx) =>
    idx === minSegs - 1 ? baseSeg + remainder : baseSeg
  );
}

/**
 * Determina el descuento (mm) por extremo para la placa trasera de isla cuando existe una tapa lateral
 * de melamina/HPL cuya profundidad sobrepasa la cara trasera del módulo extremo (voladizo o isla escalonada),
 * evitando colisión/superposición y dejando la trasera estrictamente de tope contra la cara interior del lateral.
 */
export function computeIslandBackPanelEndTrimsMm(
  run: ContinuousRunInfo,
  config?: CountertopConfig,
  islandBackConfig?: IslandBackConfig
): { leftTrimMm: number; rightTrimMm: number } {
  if (run.type !== 'island' || !run.cabinets || run.cabinets.length === 0) {
    return { leftTrimMm: 0, rightTrimMm: 0 };
  }

  const leftCoverThickMm = run.leftCoverThickMm || 0;
  const rightCoverThickMm = run.rightCoverThickMm || 0;
  if (leftCoverThickMm <= 0 && rightCoverThickMm <= 0) {
    return { leftTrimMm: 0, rightTrimMm: 0 };
  }

  const firstCab = run.cabinets[0];
  const lastCab = run.cabinets[run.cabinets.length - 1];
  const maxCabDepthCm = Math.max(...run.cabinets.map((c) => Number(c.depth) || 60));
  const hasMixedDepth = run.cabinets.some(
    (c) => Math.abs((Number(c.depth) || 60) - maxCabDepthCm) > 0.5
  );
  const useSteppedMode =
    hasMixedDepth && (islandBackConfig?.steppedLayoutMode || 'stepped') === 'stepped';

  const isCountertopMaterial = islandBackConfig?.materialType === 'countertop';
  const runOv = config?.runOverrides?.[run.id];
  const isWaterLeft =
    runOv?.waterfallLeft !== undefined
      ? runOv.waterfallLeft
      : (config?.islandWaterfallLeft ?? config?.waterfallLeft ?? false);
  const isWaterRight =
    runOv?.waterfallRight !== undefined
      ? runOv.waterfallRight
      : (config?.islandWaterfallRight ?? config?.waterfallRight ?? false);

  const hasConfigSideLeft =
    !isCountertopMaterial &&
    Boolean(islandBackConfig?.sidesEnabled) &&
    islandBackConfig?.sideLeftEnabled !== false &&
    !isWaterLeft &&
    !firstCab?.leftCoverPanel?.enabled;
  const hasConfigSideRight =
    !isCountertopMaterial &&
    Boolean(islandBackConfig?.sidesEnabled) &&
    islandBackConfig?.sideRightEnabled !== false &&
    !isWaterRight &&
    !lastCab?.rightCoverPanel?.enabled;

  const configSideDepthCm = islandBackConfig?.sideDepthCm ?? maxCabDepthCm;

  const leftSideDepthCm = firstCab?.leftCoverPanel?.enabled
    ? (firstCab.leftCoverPanel.depth || (Number(firstCab.depth) || 60))
    : hasConfigSideLeft
      ? configSideDepthCm
      : 0;
  const rightSideDepthCm = lastCab?.rightCoverPanel?.enabled
    ? (lastCab.rightCoverPanel.depth || (Number(lastCab.depth) || 60))
    : hasConfigSideRight
      ? configSideDepthCm
      : 0;

  const leftBackRefDepthCm = useSteppedMode ? (Number(firstCab.depth) || 60) : maxCabDepthCm;
  const rightBackRefDepthCm = useSteppedMode ? (Number(lastCab.depth) || 60) : maxCabDepthCm;

  return {
    leftTrimMm:
      leftCoverThickMm > 0 && leftSideDepthCm > leftBackRefDepthCm + 0.05
        ? leftCoverThickMm
        : 0,
    rightTrimMm:
      rightCoverThickMm > 0 && rightSideDepthCm > rightBackRefDepthCm + 0.05
        ? rightCoverThickMm
        : 0,
  };
}

/**
 * Resuelve el regrueso efectivo (cm) para una corrida de cubierta considerando
 * sobreescrituras independientes por tramo, tipo (isla/base) y restricción HPL 8mm.
 */
export function getRunEffectiveRegruesoCm(
  run: ContinuousRunInfo,
  config?: CountertopConfig,
  product?: QstoneProductItem | null
): number {
  if (!config?.enabled) return 0;
  const isHpl8mm = Boolean(
    product && (product.thicknessMm === 8 || product.materialType === 'hpl_abet')
  );
  if (isHpl8mm) return 0;
  const override = config.runOverrides?.[run.id];
  const isIsland = run.type === 'island';
  const raw =
    override?.regruesoCm !== undefined
      ? override.regruesoCm
      : isIsland
        ? (config.islandRegruesoCm ?? config.regruesoCm ?? 0)
        : (config.baseRegruesoCm ?? config.regruesoCm ?? 0);
  return Math.max(0, Number(raw) || 0);
}

/**
 * Calcula cuánto baja (cm) el faldón lateral de cubierta por debajo del tope del mueble (cabTopY)
 * cuando ese extremo libre lleva regrueso lateral que intersecta la tapa/placa lateral de melamina.
 */
export function computeLateralRegruesoDropCm(
  run: ContinuousRunInfo,
  side: 'left' | 'right',
  config?: CountertopConfig,
  product?: QstoneProductItem | null
): number {
  if (!config?.enabled || config.regruesoOnOverhangSides === false) return 0;
  const regruesoCm = getRunEffectiveRegruesoCm(run, config, product);
  const stoneThicknessCm = (product?.thicknessMm || 20) / 10;
  if (regruesoCm <= stoneThicknessCm) return 0;

  const isIsland = run.type === 'island';
  const override = config.runOverrides?.[run.id];

  const isWater =
    side === 'left'
      ? override?.waterfallLeft !== undefined
        ? override.waterfallLeft
        : isIsland
          ? (config.islandWaterfallLeft ?? config.waterfallLeft ?? false)
          : (config.baseWaterfallLeft ?? config.waterfallLeft ?? false)
      : override?.waterfallRight !== undefined
        ? override.waterfallRight
        : isIsland
          ? (config.islandWaterfallRight ?? config.waterfallRight ?? false)
          : (config.baseWaterfallRight ?? config.waterfallRight ?? false);

  const canLateralApron =
    side === 'left'
      ? !isWater &&
        run.canWaterfallLeft &&
        run.cornerExtensionLeftMm === 0 &&
        (run.extensionToWallLeftMm || 0) === 0
      : !isWater &&
        run.canWaterfallRight &&
        run.cornerExtensionRightMm === 0 &&
        (run.extensionToWallRightMm || 0) === 0;

  if (!canLateralApron) return 0;

  // Si existe un voladizo lateral mayor o igual al espesor de la piedra, el faldón cae fuera de la tapa lateral
  const sideOverhangCm =
    (side === 'left' ? run.overhangLeftMm || 0 : run.overhangRightMm || 0) / 10;
  if (sideOverhangCm >= stoneThicknessCm - 0.01) return 0;

  return Math.max(0, Number((regruesoCm - stoneThicknessCm).toFixed(2)));
}

/**
 * Agrupa gabinetes adyacentes y alineados en corridas continuas (runs).
 */
export function detectContinuousCabinetRuns(
  cabinets: CabinetType[],
  config?: CountertopConfig,
  walls?: { id: string; start: [number, number]; end: [number, number]; thickness?: number }[],
  architecturalElements?: ArchitecturalElement[],
  roomConfig?: any,
  islandBackConfig?: IslandBackConfig
): ContinuousRunInfo[] {
  const isCornerLCabinet = (c: CabinetType) =>
    c.type === 'base' && (c.variant === 'corner_l' || c.variant === 'base_corner_l');

  // Descomponer cada Esquinero en L (corner_l) en sus dos brazos rectangulares reales
  // para encadenarlos con sus corridas contiguas y evitar una cubierta cuadrada 90x92 en el rincón.
  const expandCornerLToArmSegments = (cab: CabinetType): CabinetType[] => {
    const rawLeftD = Number(cab.cornerLeftDepth) > 0 ? Number(cab.cornerLeftDepth) : 60;
    const rawRightD = Number(cab.cornerRightDepth) > 0 ? Number(cab.cornerRightDepth) : 60;
    const effLeftD = Math.max(25, Math.min(rawLeftD, cab.width - 15));
    const effRightD = Math.max(25, Math.min(rawRightD, cab.depth - 15));
    const rightArmW = Math.max(5, cab.width - effLeftD);
    const leftArmW = Math.max(5, cab.depth - effRightD);

    const rot = cab.rotation || 0;
    const cos = Math.cos(rot);
    const sin = Math.sin(rot);
    const cx = cab.position?.[0] ?? 0;
    const cy = cab.position?.[1] ?? 0;
    const cz = cab.position?.[2] ?? 0;

    // Three.js: uX = [cos, -sin], uZ = [sin, cos]
    const toWorldXZ = (lx: number, lz: number): [number, number] => [
      cx + lx * cos + lz * sin,
      cz - lx * sin + lz * cos,
    ];

    // Brazo derecho (apoyado en muro -Z, frente hacia +Z, rotación = rot)
    const [rX, rZ] = toWorldXZ(effLeftD / 2, -cab.depth / 2 + effRightD / 2);
    const rightArm: CabinetType = {
      ...cab,
      id: `${cab.id}__cornerl_right`,
      width: rightArmW,
      depth: effRightD,
      position: [rX, cy, rZ],
      rotation: rot,
      leftCoverPanel: undefined,
    };

    // Brazo izquierdo (apoyado en muro -X, frente hacia +X, rotación = rot + PI/2)
    const [lX, lZ] = toWorldXZ(-cab.width / 2 + effLeftD / 2, effRightD / 2);
    const leftArm: CabinetType = {
      ...cab,
      id: `${cab.id}__cornerl_left`,
      width: leftArmW,
      depth: effLeftD,
      position: [lX, cy, lZ],
      rotation: rot + Math.PI / 2,
      rightCoverPanel: undefined,
    };

    return [rightArm, leftArm];
  };

  const normalizedCabinets: CabinetType[] = cabinets.flatMap((c) =>
    isCornerLCabinet(c) ? expandCornerLToArmSegments(c) : [c]
  );

  const eligible = normalizedCabinets.filter(
    (c) => (c.type === 'base' || c.type === 'island') && !c.variant?.startsWith('deco_')
  );
  if (eligible.length === 0) return [];

  const peninsulaWings = detectPeninsulaWings(cabinets);
  const peninsulaWingIds = new Set<string>();
  const peninsulaMatchByCabId = new Map<string, PeninsulaConnectorWingMatch>();
  for (const w of peninsulaWings) {
    for (const cid of w.wingCabinetIds) {
      peninsulaWingIds.add(cid);
      peninsulaMatchByCabId.set(cid, w);
    }
  }
  const isEffectivelyIsland = (c: CabinetType) => c.type === 'island' || peninsulaWingIds.has(c.id);

  const getPeninsulaConnectedSide = (
    cabList: CabinetType[],
    runRot: number
  ): { match: PeninsulaConnectorWingMatch; side: 'left' | 'right' } | null => {
    const match = cabList.map((c) => peninsulaMatchByCabId.get(c.id)).find(Boolean);
    if (!match) return null;
    const uRunX = Math.cos(runRot);
    const uRunZ = -Math.sin(runRot);
    const avgX = cabList.reduce((acc, c) => acc + c.position[0], 0) / cabList.length;
    const avgZ = cabList.reduce((acc, c) => acc + c.position[2], 0) / cabList.length;
    const dx = match.connector.position[0] - avgX;
    const dz = match.connector.position[2] - avgZ;
    return { match, side: dx * uRunX + dz * uRunZ < 0 ? 'left' : 'right' };
  };

  const resolveEndCoverThickCm = (
    cab: CabinetType,
    side: 'left' | 'right',
    isIsland: boolean,
    runId: string,
    isPeninsulaConnectedEnd = false
  ) => {
    const panel = side === 'left' ? cab.leftCoverPanel : cab.rightCoverPanel;
    if (panel?.enabled) {
      return panel.thickness || 1.5;
    }
    if (
      isIsland &&
      !isPeninsulaConnectedEnd &&
      islandBackConfig?.enabled &&
      islandBackConfig.materialType !== 'countertop' &&
      islandBackConfig.sidesEnabled
    ) {
      const sideEnabled =
        side === 'left'
          ? islandBackConfig.sideLeftEnabled !== false
          : islandBackConfig.sideRightEnabled !== false;
      const override = config?.runOverrides?.[runId];
      const isWater =
        side === 'left'
          ? (override?.waterfallLeft ?? config?.islandWaterfallLeft ?? config?.waterfallLeft ?? false)
          : (override?.waterfallRight ?? config?.islandWaterfallRight ?? config?.waterfallRight ?? false);
      if (sideEnabled && !isWater) {
        return islandBackConfig.thicknessCm || 1.8;
      }
    }
    return 0;
  };

  const bType = config?.buildingType || 'casa';
  const maxSegmentLengthMm = bType === 'edificio' ? 2000 : 2500;

  const getFlanks = (cab: CabinetType) => {
    const rot = cab.rotation || 0;
    const cos = Math.cos(rot);
    const sin = Math.sin(rot);
    // Three.js: uX = [cos, -sin], nFront = [sin, cos]
    const left: [number, number] = [
      cab.position[0] - (cab.width / 2) * cos,
      cab.position[2] + (cab.width / 2) * sin,
    ];
    const right: [number, number] = [
      cab.position[0] + (cab.width / 2) * cos,
      cab.position[2] - (cab.width / 2) * sin,
    ];
    const halfD = (cab.depth || 60) / 2;
    const frontLeft: [number, number] = [
      left[0] + halfD * sin,
      left[1] + halfD * cos,
    ];
    const frontRight: [number, number] = [
      right[0] + halfD * sin,
      right[1] + halfD * cos,
    ];
    return { left, right, frontLeft, frontRight, rot, cos, sin };
  };

  const dist = (p1: [number, number], p2: [number, number]) =>
    Math.hypot(p1[0] - p2[0], p1[1] - p2[1]);

  const areCollinear = (c1: CabinetType, c2: CabinetType) => {
    if (isEffectivelyIsland(c1) !== isEffectivelyIsland(c2)) return false;
    const diffRot = Math.abs((c1.rotation || 0) - (c2.rotation || 0));
    const isRotAligned = Math.cos(diffRot) > 0.92;
    const isHeightAligned =
      Math.abs(c1.position[1] + c1.height / 2 - (c2.position[1] + c2.height / 2)) < 5;
    return isRotAligned && isHeightAligned;
  };

  // Encontrar vecino derecho (en islas admite también contacto en la línea frontal cuando difieren en profundidad)
  const findRightNeighbor = (cab: CabinetType, list: CabinetType[]) => {
    if (!cab.position) return undefined;
    const { right, frontRight } = getFlanks(cab);
    const cabIsIsland = isEffectivelyIsland(cab);
    return list.find((other) => {
      if (other.id === cab.id || !other.position || !areCollinear(cab, other)) return false;
      const otherFlanks = getFlanks(other);
      return (
        dist(right, otherFlanks.left) < 4.5 ||
        (cabIsIsland && dist(frontRight, otherFlanks.frontLeft) < 4.5)
      );
    });
  };

  // Encontrar vecino izquierdo
  const findLeftNeighbor = (cab: CabinetType, list: CabinetType[]) => {
    if (!cab.position) return undefined;
    const { left, frontLeft } = getFlanks(cab);
    const cabIsIsland = isEffectivelyIsland(cab);
    return list.find((other) => {
      if (other.id === cab.id || !other.position || !areCollinear(cab, other)) return false;
      const otherFlanks = getFlanks(other);
      return (
        dist(left, otherFlanks.right) < 4.5 ||
        (cabIsIsland && dist(frontLeft, otherFlanks.frontRight) < 4.5)
      );
    });
  };

  const visited = new Set<string>();
  const runs: ContinuousRunInfo[] = [];

  // 1. Identificar cabezas de corrida (gabinetes que no tienen vecino a su izquierda)
  for (const cab of eligible) {
    if (visited.has(cab.id)) continue;
    const leftNeighbor = findLeftNeighbor(cab, eligible);
    if (!leftNeighbor) {
      // Iniciar corrida desde este extremo izquierdo
      const chain: CabinetType[] = [cab];
      visited.add(cab.id);
      let curr = cab;
      while (true) {
        const next = findRightNeighbor(curr, eligible);
        if (next && !visited.has(next.id)) {
          chain.push(next);
          visited.add(next.id);
          curr = next;
        } else {
          break;
        }
      }

      // Procesar esta corrida
      const isIsland = isEffectivelyIsland(chain[0]);
      const overhangFront = isIsland
        ? (config?.islandOverhangFrontCm ?? config?.overhangFrontCm ?? 2)
        : (config?.baseOverhangFrontCm ?? config?.overhangFrontCm ?? 2);
      const overhangRear = isIsland
        ? (config?.islandOverhangBackCm ?? config?.islandOverhangCm ?? config?.overhangBackCm ?? 30)
        : 0; // Muebles base contra muro SIEMPRE tienen 0 mm de voladizo posterior
      const baseRunDepthCm = isIsland
        ? Math.max(...chain.map((c) => c.depth || 60))
        : (chain[0].depth || 60);
      const depthMm = Math.round((baseRunDepthCm + overhangFront + overhangRear) * 10);
      // Altura exacta de la cara superior de los gabinetes de la corrida (apoyo real sin flotar)
      const cabTopCm = Math.max(
        ...chain.map((c) =>
          c.position ? c.position[1] + c.height / 2 : c.height || 85
        )
      );
      const heightMm = Math.round(cabTopCm * 10);
      const runId = `${isIsland ? 'ISL' : 'BASE'}-RUN-${runs.length + 1}`;
      const firstCab = chain[0];
      const lastCab = chain[chain.length - 1];
      const runRot = firstCab.rotation || 0;
      const penConn = getPeninsulaConnectedSide(chain, runRot);
      const leftCoverThickCm = resolveEndCoverThickCm(firstCab, 'left', isIsland, runId, penConn?.side === 'left');
      const rightCoverThickCm = resolveEndCoverThickCm(lastCab, 'right', isIsland, runId, penConn?.side === 'right');
      const leftCoverThickMm = Math.round(leftCoverThickCm * 10);
      const rightCoverThickMm = Math.round(rightCoverThickCm * 10);

      const baseLengthMm = Math.round(chain.reduce((acc, c) => acc + c.width * 10, 0));
      const totalLengthMm = baseLengthMm + leftCoverThickMm + rightCoverThickMm;

      const firstFlanks = getFlanks(firstCab);
      const lastFlanks = getFlanks(lastCab);
      const runCos = Math.cos(runRot);
      const runSin = Math.sin(runRot);

      // En corridas isla con profundidades mixtas alineadas al frente, proyectar flancos desde la línea frontal común
      // hacia el eje central de baseRunDepthCm para evitar desplazar o sesgar la cubierta continua
      const hasMixedIslandDepth =
        isIsland && chain.some((c) => Math.abs((c.depth || 60) - (chain[0].depth || 60)) > 0.5);
      const baseStartFlank: [number, number] = hasMixedIslandDepth
        ? [
            firstFlanks.frontLeft[0] - (baseRunDepthCm / 2) * runSin,
            firstFlanks.frontLeft[1] - (baseRunDepthCm / 2) * runCos,
          ]
        : firstFlanks.left;
      const baseEndFlank: [number, number] = hasMixedIslandDepth
        ? [
            lastFlanks.frontRight[0] - (baseRunDepthCm / 2) * runSin,
            lastFlanks.frontRight[1] - (baseRunDepthCm / 2) * runCos,
          ]
        : lastFlanks.right;

      // Flancos exteriores extendidos por el espesor de las tapas laterales
      const effectiveStartFlank: [number, number] = [
        baseStartFlank[0] - leftCoverThickCm * runCos,
        baseStartFlank[1] + leftCoverThickCm * runSin,
      ];
      const effectiveEndFlank: [number, number] = [
        baseEndFlank[0] + rightCoverThickCm * runCos,
        baseEndFlank[1] - rightCoverThickCm * runSin,
      ];

      const runCabIds = new Set(chain.map((c) => c.id));

      // Detección de bloqueos de cascada
      const isLeftBlockedByTall = isFlankBlockedByTall(effectiveStartFlank, cabinets);
      const isLeftBlockedByAny = isFlankBlockedByAnyCabinet(effectiveStartFlank, runCabIds, normalizedCabinets);
      const isLeftBlockedByPillar = isFlankBlockedByPillar(effectiveStartFlank, architecturalElements, walls);
      const isRightBlockedByTall = isFlankBlockedByTall(effectiveEndFlank, cabinets);
      const isRightBlockedByAny = isFlankBlockedByAnyCabinet(effectiveEndFlank, runCabIds, normalizedCabinets);
      const isRightBlockedByPillar = isFlankBlockedByPillar(effectiveEndFlank, architecturalElements, walls);

      const canWaterfallLeft = !isLeftBlockedByTall && !isLeftBlockedByAny && !isLeftBlockedByPillar && penConn?.side !== 'left';
      const canWaterfallRight = !isRightBlockedByTall && !isRightBlockedByAny && !isRightBlockedByPillar && penConn?.side !== 'right';

      let peninsulaBackExtLeftMm = 0;
      let peninsulaBackExtRightMm = 0;
      if (penConn && penConn.match.frame.mode === 'corner_blind') {
        const { connector: conn, frame } = penConn.match;
        const connRearX = conn.position[0] - ((conn.depth || 60) / 2) * frame.uOut[0];
        const connRearZ = conn.position[2] - ((conn.depth || 60) / 2) * frame.uOut[1];
        if (penConn.side === 'left') {
          const extCm =
            (effectiveStartFlank[0] - connRearX) * frame.uOut[0] +
            (effectiveStartFlank[1] - connRearZ) * frame.uOut[1];
          if (extCm > 0.5) peninsulaBackExtLeftMm = Math.round(extCm * 10);
        } else {
          const extCm =
            (effectiveEndFlank[0] - connRearX) * frame.uOut[0] +
            (effectiveEndFlank[1] - connRearZ) * frame.uOut[1];
          if (extCm > 0.5) peninsulaBackExtRightMm = Math.round(extCm * 10);
        }
      }

      // Segmentación según criterio logístico de transporte (Casa <= 2500mm, Edificio <= 2000mm),
      // evitando que cualquier junta de corte atraviese el calado de un lavaplatos o encimera.
      const segmentLengthsMm = computeSafeSegmentLengthsMm(
        chain,
        totalLengthMm,
        leftCoverThickMm,
        maxSegmentLengthMm,
        config
      );

      const centerWorld: [number, number, number] = [
        (effectiveStartFlank[0] + effectiveEndFlank[0]) / 2,
        chain[0].position[1] + chain[0].height / 2,
        (effectiveStartFlank[1] + effectiveEndFlank[1]) / 2,
      ];

      runs.push({
        id: runId,
        name: `Corrida Continua ${isIsland ? 'Isla' : 'Base'} (${totalLengthMm} mm)`,
        type: isIsland ? 'island' : 'base',
        cabinets: chain,
        totalLengthMm,
        depthMm,
        heightMm,
        segmentsCount: segmentLengthsMm.length,
        segmentLengthsMm,
        buildingType: bType,
        maxTransportLengthMm: maxSegmentLengthMm,
        startFlankWorld: effectiveStartFlank,
        endFlankWorld: effectiveEndFlank,
        centerWorld,
        rotation: runRot,
        canWaterfallLeft,
        canWaterfallRight,
        cornerExtensionLeftMm: 0,
        cornerExtensionRightMm: 0,
        cornerTrimLeftMm: 0,
        cornerTrimRightMm: 0,
        backsplashExtLeftMm: 0,
        backsplashExtRightMm: 0,
        extensionToWallLeftMm: 0,
        extensionToWallRightMm: 0,
        overhangFrontMm: Math.round(overhangFront * 10),
        overhangRearMm: Math.round(overhangRear * 10),
        overhangLeftMm: 0,
        overhangRightMm: 0,
        leftCoverThickMm,
        rightCoverThickMm,
        ...(penConn
          ? {
              isPeninsulaRun: true,
              peninsulaConnectorId: penConn.match.connector.id,
              peninsulaBackExtLeftMm,
              peninsulaBackExtRightMm,
            }
          : {}),
      });
    }
  }

  // 2. Gabinetes aislados o en ciclo que no entraron en las cabezas
  for (const cab of eligible) {
    if (visited.has(cab.id)) continue;
    visited.add(cab.id);
    const isIsland = isEffectivelyIsland(cab);
    const overhangFront = isIsland
      ? (config?.islandOverhangFrontCm ?? config?.overhangFrontCm ?? 2)
      : (config?.baseOverhangFrontCm ?? config?.overhangFrontCm ?? 2);
    const overhangRear = isIsland
      ? (config?.islandOverhangBackCm ?? config?.islandOverhangCm ?? config?.overhangBackCm ?? 30)
      : 0;
    const depthMm = Math.round(((cab.depth || 60) + overhangFront + overhangRear) * 10);
    const cabTopCm = cab.position ? cab.position[1] + cab.height / 2 : cab.height || 85;
    const heightMm = Math.round(cabTopCm * 10);

    const runId = `${isIsland ? 'ISL' : 'BASE'}-RUN-${runs.length + 1}`;
    const cabRot = cab.rotation || 0;
    const penConn = getPeninsulaConnectedSide([cab], cabRot);
    const leftCoverThickCm = resolveEndCoverThickCm(cab, 'left', isIsland, runId, penConn?.side === 'left');
    const rightCoverThickCm = resolveEndCoverThickCm(cab, 'right', isIsland, runId, penConn?.side === 'right');
    const leftCoverThickMm = Math.round(leftCoverThickCm * 10);
    const rightCoverThickMm = Math.round(rightCoverThickCm * 10);

    const totalLengthMm = Math.round(cab.width * 10) + leftCoverThickMm + rightCoverThickMm;
    const flanks = getFlanks(cab);
    const cabCos = Math.cos(cabRot);
    const cabSin = Math.sin(cabRot);

    const effectiveStartFlank: [number, number] = [
      flanks.left[0] - leftCoverThickCm * cabCos,
      flanks.left[1] + leftCoverThickCm * cabSin,
    ];
    const effectiveEndFlank: [number, number] = [
      flanks.right[0] + rightCoverThickCm * cabCos,
      flanks.right[1] - rightCoverThickCm * cabSin,
    ];

    const cabIds = new Set([cab.id]);

    const isLeftBlockedByTall = isFlankBlockedByTall(effectiveStartFlank, cabinets);
    const isLeftBlockedByAny = isFlankBlockedByAnyCabinet(effectiveStartFlank, cabIds, normalizedCabinets);
    const isLeftBlockedByPillar = isFlankBlockedByPillar(effectiveStartFlank, architecturalElements, walls);
    const isRightBlockedByTall = isFlankBlockedByTall(effectiveEndFlank, cabinets);
    const isRightBlockedByAny = isFlankBlockedByAnyCabinet(effectiveEndFlank, cabIds, normalizedCabinets);
    const isRightBlockedByPillar = isFlankBlockedByPillar(effectiveEndFlank, architecturalElements, walls);

    let peninsulaBackExtLeftMm = 0;
    let peninsulaBackExtRightMm = 0;
    if (penConn && penConn.match.frame.mode === 'corner_blind') {
      const { connector: conn, frame } = penConn.match;
      const connRearX = conn.position[0] - ((conn.depth || 60) / 2) * frame.uOut[0];
      const connRearZ = conn.position[2] - ((conn.depth || 60) / 2) * frame.uOut[1];
      if (penConn.side === 'left') {
        const extCm =
          (effectiveStartFlank[0] - connRearX) * frame.uOut[0] +
          (effectiveStartFlank[1] - connRearZ) * frame.uOut[1];
        if (extCm > 0.5) peninsulaBackExtLeftMm = Math.round(extCm * 10);
      } else {
        const extCm =
          (effectiveEndFlank[0] - connRearX) * frame.uOut[0] +
          (effectiveEndFlank[1] - connRearZ) * frame.uOut[1];
        if (extCm > 0.5) peninsulaBackExtRightMm = Math.round(extCm * 10);
      }
    }

    const centerWorld: [number, number, number] = [
      (effectiveStartFlank[0] + effectiveEndFlank[0]) / 2,
      cab.position[1] + cab.height / 2,
      (effectiveStartFlank[1] + effectiveEndFlank[1]) / 2,
    ];

    runs.push({
      id: runId,
      name: `Mueble Aislado (${totalLengthMm} mm)`,
      type: isIsland ? 'island' : 'base',
      cabinets: [cab],
      totalLengthMm,
      depthMm,
      heightMm,
      segmentsCount: 1,
      segmentLengthsMm: [totalLengthMm],
      buildingType: bType,
      maxTransportLengthMm: maxSegmentLengthMm,
      startFlankWorld: effectiveStartFlank,
      endFlankWorld: effectiveEndFlank,
      centerWorld,
      rotation: cabRot,
      canWaterfallLeft: !isLeftBlockedByTall && !isLeftBlockedByAny && !isLeftBlockedByPillar && penConn?.side !== 'left',
      canWaterfallRight: !isRightBlockedByTall && !isRightBlockedByAny && !isRightBlockedByPillar && penConn?.side !== 'right',
      cornerExtensionLeftMm: 0,
      cornerExtensionRightMm: 0,
      cornerTrimLeftMm: 0,
      cornerTrimRightMm: 0,
      backsplashExtLeftMm: 0,
      backsplashExtRightMm: 0,
      extensionToWallLeftMm: 0,
      extensionToWallRightMm: 0,
      overhangFrontMm: Math.round(overhangFront * 10),
      overhangRearMm: Math.round(overhangRear * 10),
      overhangLeftMm: 0,
      overhangRightMm: 0,
      leftCoverThickMm,
      rightCoverThickMm,
      ...(penConn
        ? {
            isPeninsulaRun: true,
            peninsulaConnectorId: penConn.match.connector.id,
            peninsulaBackExtLeftMm,
            peninsulaBackExtRightMm,
          }
        : {}),
    });
  }

  // 2.5 Aplicar sobreescrituras de voladizo frontal/posterior por tramo antes de resolver encuentros en L
  for (const run of runs) {
    const isIsland = run.type === 'island';
    const override = config?.runOverrides?.[run.id];
    if (override?.overhangFrontCm !== undefined) {
      run.overhangFrontMm = Math.round(override.overhangFrontCm * 10);
    }
    if (override?.overhangBackCm !== undefined && isIsland) {
      run.overhangRearMm = Math.round(override.overhangBackCm * 10);
    }
    const cabDepth = isIsland
      ? Math.max(...run.cabinets.map((c) => c.depth || 60))
      : (run.cabinets[0]?.depth || 60);
    run.depthMm = Math.round(cabDepth * 10) + (run.overhangFrontMm || 0) + (run.overhangRearMm || 0);
  }

  // 3. Resolver de forma coordinada todos los encuentros en L entre esquinas
  resolveCornerEncounters(runs);

  // 4. Extensión seleccionable por usuario hacia muro o pilar en extremos libres
  const maxGapCm = config?.extendToWallMaxGapCm ?? 50;
  const shouldExtendLeft = !!config?.extendToWallLeft;
  const shouldExtendRight = !!config?.extendToWallRight;

  for (const run of runs) {
    const isIsland = run.type === 'island';
    const allowExt = !isIsland || !config?.extendBaseOnly;
    if (shouldExtendLeft && allowExt && run.cornerExtensionLeftMm === 0 && run.cornerTrimLeftMm === 0) {
      run.extensionToWallLeftMm = detectCountertopExtensionToWallOrPillar(
        run.startFlankWorld,
        run.rotation,
        true,
        walls,
        architecturalElements,
        maxGapCm,
        roomConfig,
        normalizedCabinets,
        new Set(run.cabinets.map(c => c.id))
      );
      if (run.extensionToWallLeftMm > 0) {
        run.canWaterfallLeft = false;
      }
    }
    if (shouldExtendRight && allowExt && run.cornerExtensionRightMm === 0 && run.cornerTrimRightMm === 0) {
      run.extensionToWallRightMm = detectCountertopExtensionToWallOrPillar(
        run.endFlankWorld,
        run.rotation,
        false,
        walls,
        architecturalElements,
        maxGapCm,
        roomConfig,
        normalizedCabinets,
        new Set(run.cabinets.map(c => c.id))
      );
      if (run.extensionToWallRightMm > 0) {
        run.canWaterfallRight = false;
      }
    }
  }

  // 5. Aplicar voladizos laterales paramétricos y sobreescrituras por tramo
  for (const run of runs) {
    const isIsland = run.type === 'island';
    const override = config?.runOverrides?.[run.id];

    const isWaterLeft = override?.waterfallLeft !== undefined
      ? override.waterfallLeft
      : (isIsland
          ? (config?.islandWaterfallLeft ?? config?.waterfallLeft ?? false)
          : (config?.baseWaterfallLeft ?? config?.waterfallLeft ?? false));

    const isWaterRight = override?.waterfallRight !== undefined
      ? override.waterfallRight
      : (isIsland
          ? (config?.islandWaterfallRight ?? config?.waterfallRight ?? false)
          : (config?.baseWaterfallRight ?? config?.waterfallRight ?? false));

    const canLeft = run.canWaterfallLeft && !isWaterLeft && run.cornerExtensionLeftMm === 0 && (run.extensionToWallLeftMm || 0) === 0;
    const canRight = run.canWaterfallRight && !isWaterRight && run.cornerExtensionRightMm === 0 && (run.extensionToWallRightMm || 0) === 0;

    const lateralOverhangLeftCm = override?.overhangLeftCm !== undefined
      ? override.overhangLeftCm
      : (isIsland
          ? (config?.islandOverhangLeftCm ?? config?.overhangLeftCm ?? 0)
          : (config?.baseOverhangLeftCm ?? config?.overhangLeftCm ?? 0));

    const lateralOverhangRightCm = override?.overhangRightCm !== undefined
      ? override.overhangRightCm
      : (isIsland
          ? (config?.islandOverhangRightCm ?? config?.overhangRightCm ?? 0)
          : (config?.baseOverhangRightCm ?? config?.overhangRightCm ?? 0));

    run.overhangLeftMm = canLeft ? Math.round(lateralOverhangLeftCm * 10) : 0;
    run.overhangRightMm = canRight ? Math.round(lateralOverhangRightCm * 10) : 0;

    // Actualizar también front y rear overhang si fueron sobreescritos por este tramo
    if (override?.overhangFrontCm !== undefined) {
      run.overhangFrontMm = Math.round(override.overhangFrontCm * 10);
    }
    if (override?.overhangBackCm !== undefined && isIsland) {
      run.overhangRearMm = Math.round(override.overhangBackCm * 10);
    }
    // Re-calcular depthMm si cambiaron los voladizos
    const cabDepth = isIsland
      ? Math.max(...run.cabinets.map((c) => c.depth || 60))
      : (run.cabinets[0]?.depth || 60);
    run.depthMm = Math.round(cabDepth * 10) + (run.overhangFrontMm || 0) + (run.overhangRearMm || 0);
  }

  return runs;
}

/**
 * Empaca 2D las piezas de marmolería en planchas Qstone (3200 x 1600 mm)
 * considerando espesor de disco diamantado (kerf 3.5mm) y despunte perimetral (10mm).
 */
export function packPiecesIntoSlabs(
  pieces: CountertopPiece[],
  sheetWidthMm = 3200,
  sheetHeightMm = 1600,
  kerf = 3.5,
  margin = 10
): SlabLayout[] {
  if (pieces.length === 0) return [];

  const usableW = sheetWidthMm - margin * 2;
  const usableH = sheetHeightMm - margin * 2;

  // Ordenar piezas: primero cubiertas mayores y cascadas, luego faldones y respaldos por longitud
  const sorted = [...pieces].sort((a, b) => {
    const rank = (type: string) => {
      if (type === 'slab') return 1;
      if (type === 'waterfall') return 2;
      if (type === 'backsplash') return 3;
      return 4; // apron
    };
    if (rank(a.type) !== rank(b.type)) return rank(a.type) - rank(b.type);
    return b.areaM2 - a.areaM2;
  });

  interface SlabState {
    index: number;
    placements: NestedPiecePlacement[];
    // Bounding boxes ocupados [x1, y1, x2, y2]
    occupied: [number, number, number, number][];
  }

  const slabs: SlabState[] = [];

  const canPlace = (
    slab: SlabState,
    x: number,
    y: number,
    w: number,
    h: number
  ): boolean => {
    if (x + w > margin + usableW || y + h > margin + usableH) return false;
    for (const [ox1, oy1, ox2, oy2] of slab.occupied) {
      // Chequear colisión con margen kerf
      const collides = !(
        x + w <= ox1 - kerf ||
        x >= ox2 + kerf ||
        y + h <= oy1 - kerf ||
        y >= oy2 + kerf
      );
      if (collides) return false;
    }
    return true;
  };

  const findPositionInSlab = (
    slab: SlabState,
    w: number,
    h: number
  ): { x: number; y: number; rotated: boolean } | null => {
    // Generar candidatos de coordenadas (x, y) anclados a las esquinas de piezas existentes
    const candidateX = [margin];
    const candidateY = [margin];

    for (const [ox1, oy1, ox2, oy2] of slab.occupied) {
      candidateX.push(ox2 + kerf);
      candidateY.push(oy2 + kerf);
    }

    candidateX.sort((a, b) => a - b);
    candidateY.sort((a, b) => a - b);

    // Intentar orientación normal primero
    for (const y of candidateY) {
      for (const x of candidateX) {
        if (canPlace(slab, x, y, w, h)) {
          return { x, y, rotated: false };
        }
      }
    }

    // Intentar orientación rotada 90°
    for (const y of candidateY) {
      for (const x of candidateX) {
        if (canPlace(slab, x, y, h, w)) {
          return { x, y, rotated: true };
        }
      }
    }

    return null;
  };

  for (const piece of sorted) {
    const pW = piece.lengthMm;
    const pH = piece.widthMm;
    let placed = false;

    // Buscar espacio en planchas abiertas
    for (const slab of slabs) {
      const pos = findPositionInSlab(slab, pW, pH);
      if (pos) {
        const actualW = pos.rotated ? pH : pW;
        const actualH = pos.rotated ? pW : pH;
        slab.placements.push({
          pieceId: piece.id,
          pieceName: piece.name,
          type: piece.type,
          x: pos.x,
          y: pos.y,
          widthMm: actualW,
          lengthMm: actualH,
          rotated: pos.rotated,
          slabIndex: slab.index,
          hasCutout: piece.hasCutout,
          cutoutWidthMm: piece.cutoutWidthMm,
          cutoutDepthMm: piece.cutoutDepthMm,
          cutoutOffsetMm: piece.cutoutOffsetMm,
        });
        slab.occupied.push([pos.x, pos.y, pos.x + actualW, pos.y + actualH]);
        placed = true;
        break;
      }
    }

    // Si no cupo en ninguna plancha, abrir una nueva
    if (!placed) {
      const newIndex = slabs.length + 1;
      const newSlab: SlabState = {
        index: newIndex,
        placements: [],
        occupied: [],
      };

      // Comprobar si cabe directo o rotada
      let actualW = pW;
      let actualH = pH;
      let isRotated = false;

      if (pW > usableW && pH <= usableW) {
        actualW = pH;
        actualH = pW;
        isRotated = true;
      }

      newSlab.placements.push({
        pieceId: piece.id,
        pieceName: piece.name,
        type: piece.type,
        x: margin,
        y: margin,
        widthMm: actualW,
        lengthMm: actualH,
        rotated: isRotated,
        slabIndex: newIndex,
        hasCutout: piece.hasCutout,
        cutoutWidthMm: piece.cutoutWidthMm,
        cutoutDepthMm: piece.cutoutDepthMm,
        cutoutOffsetMm: piece.cutoutOffsetMm,
      });
      newSlab.occupied.push([margin, margin, margin + actualW, margin + actualH]);
      slabs.push(newSlab);
    }
  }

  const slabTotalAreaM2 = (sheetWidthMm * sheetHeightMm) / 1000000;

  return slabs.map((s) => {
    const usedM2 = s.placements.reduce((acc, p) => acc + (p.widthMm * p.lengthMm) / 1000000, 0);
    const eff = Math.min(96, Math.round((usedM2 / slabTotalAreaM2) * 100));
    return {
      slabIndex: s.index,
      slabWidthMm: sheetWidthMm,
      slabHeightMm: sheetHeightMm,
      pieces: s.placements,
      usedAreaM2: Number(usedM2.toFixed(3)),
      efficiencyPercent: eff,
      offcutAreaM2: Number(Math.max(0, slabTotalAreaM2 - usedM2).toFixed(3)),
    };
  });
}

/**
 * Calcula los paños rectangulares reales del respaldo alto ('full_height') para una corrida base,
 * actuando como Fuente Única de Verdad compartida entre el render 3D (normal / Rayos X) y el
 * despiece / nesting de marmolería:
 * - Respeta la altura regulable `fullBacksplashHeightCm` limitada por formato de placa y altura de muro.
 * - Detecta muebles aéreos y cierra micro-holguras de colocación (<= 0.5 cm) para evitar cortes falsos
 *   o líneas divisorias entre muebles aéreos contiguos a la misma altura.
 * - Divide limpiamente en paños rectangulares ante cambios reales de altura y subdivide cualquier
 *   paño que supere el límite de transporte (Casa 2500mm / Edificio 2000mm) o el largo útil de plancha.
 */
export function computeFullHeightBacksplashLayout({
  run,
  cabinets,
  config,
  product,
  roomConfig,
}: {
  run: ContinuousRunInfo;
  cabinets: CabinetType[];
  config: CountertopConfig;
  product: QstoneProductItem;
  roomConfig?: any;
}): FullBacksplashLayout {
  const override = config.runOverrides?.[run.id];
  const stoneThicknessCm = (product?.thicknessMm || 20) / 10;
  const totalRunLengthCm = run.totalLengthMm / 10;

  const isWaterLeft =
    override?.waterfallLeft !== undefined
      ? override.waterfallLeft
      : (config.baseWaterfallLeft ?? config.waterfallLeft);
  const isWaterRight =
    override?.waterfallRight !== undefined
      ? override.waterfallRight
      : (config.baseWaterfallRight ?? config.waterfallRight);

  const waterLeftExtCm = isWaterLeft && run.canWaterfallLeft ? stoneThicknessCm : 0;
  const waterRightExtCm = isWaterRight && run.canWaterfallRight ? stoneThicknessCm : 0;

  const bsExtLeftCm =
    ((run.backsplashExtLeftMm || 0) +
      (run.extensionToWallLeftMm || 0) +
      (run.overhangLeftMm || 0)) /
      10 +
    waterLeftExtCm;
  const bsExtRightCm =
    ((run.backsplashExtRightMm || 0) +
      (run.extensionToWallRightMm || 0) +
      (run.overhangRightMm || 0)) /
      10 +
    waterRightExtCm;

  const bsMinX = -totalRunLengthCm / 2 - bsExtLeftCm;
  const bsMaxX = totalRunLengthCm / 2 + bsExtRightCm;
  const bsLenCm = Math.max(0.1, bsMaxX - bsMinX);
  const bsBottomY = run.heightMm / 10 + stoneThicknessCm;
  const bsBackZ = -(run.cabinets[0]?.depth || 60) / 2;

  const slabHeightCm = Math.round((product?.sheetHeightMm || 1600) / 10);
  const maxBySlabCm = Math.max(55, slabHeightCm - 2);
  const roomWallHeightCm = roomConfig?.wallHeight || 240;
  const maxByWallCm = Math.max(10, roomWallHeightCm - bsBottomY);
  const maxAllowedFullBsCm = Math.max(10, Math.min(maxBySlabCm, maxByWallCm));
  const rawFullBsHeightCm =
    override?.fullBacksplashHeightCm !== undefined
      ? override.fullBacksplashHeightCm
      : (config.fullBacksplashHeightCm ?? 55);
  const targetHeightCm = Math.min(maxAllowedFullBsCm, Math.max(10, rawFullBsHeightCm));

  if (bsMaxX - bsMinX <= 0.1 || targetHeightCm <= 0.1) {
    return {
      bsMinX,
      bsMaxX,
      bsLenCm,
      bsBottomY,
      bsBackZ,
      targetHeightCm,
      panels: [],
    };
  }

  const MICRO_GAP_CM = 0.5; // Cierra holguras de colocación (ej. 0.1 cm) entre aéreos adyacentes
  const HEIGHT_TOL_CM = 0.2; // Fusiona paños contiguos con igual altura (tolerancia 2 mm)

  const cosRun = Math.cos(run.rotation);
  const sinRun = Math.sin(run.rotation);
  const bsFrontZ = bsBackZ + stoneThicknessCm;
  const zTol = 4.0;

  const obstacles: Array<{ minX: number; maxX: number; maxH: number }> = [];

  for (const cab of cabinets) {
    if (cab.type !== 'wall' || !cab.position) continue;
    const cabBottomY = cab.position[1] - cab.height / 2;
    const cabTopY = cab.position[1] + cab.height / 2;

    if (cabTopY <= bsBottomY + 0.1) continue;
    if (cabBottomY >= bsBottomY + targetHeightCm - 0.05) continue;

    const hw = (cab.width || 60) / 2;
    const hd = (cab.depth || 35) / 2;
    const cRot = cab.rotation || 0;
    const cosC = Math.cos(cRot);
    const sinC = Math.sin(cRot);

    let obsMinX = Infinity;
    let obsMaxX = -Infinity;
    let obsMinZ = Infinity;
    let obsMaxZ = -Infinity;

    const corners: Array<[number, number]> = [
      [-hw, -hd],
      [hw, -hd],
      [hw, hd],
      [-hw, hd],
    ];

    for (const [sx, sz] of corners) {
      const wx = cab.position[0] + sx * cosC + sz * sinC;
      const wz = cab.position[2] - sx * sinC + sz * cosC;
      const dx = wx - run.centerWorld[0];
      const dz = wz - run.centerWorld[2];
      const lx = dx * cosRun - dz * sinRun;
      const lz = dx * sinRun + dz * cosRun;

      if (lx < obsMinX) obsMinX = lx;
      if (lx > obsMaxX) obsMaxX = lx;
      if (lz < obsMinZ) obsMinZ = lz;
      if (lz > obsMaxZ) obsMaxZ = lz;
    }

    if (obsMinZ > bsFrontZ + zTol || obsMaxZ < bsBackZ - zTol) continue;

    let clampedMinX = Math.max(bsMinX, obsMinX);
    let clampedMaxX = Math.min(bsMaxX, obsMaxX);
    if (clampedMaxX - clampedMinX <= 0.2) continue;

    // Ajustar bordes de aéreos muy próximos a los extremos del respaldo para evitar astillas verticales
    if (clampedMinX - bsMinX <= MICRO_GAP_CM) clampedMinX = bsMinX;
    if (bsMaxX - clampedMaxX <= MICRO_GAP_CM) clampedMaxX = bsMaxX;

    const maxAllowedH = Math.max(0, cabBottomY - bsBottomY);
    obstacles.push({ minX: clampedMinX, maxX: clampedMaxX, maxH: maxAllowedH });
  }

  // Ordenar obstáculos en X y cerrar micro-holguras (<= 0.5 cm) entre aéreos contiguos
  obstacles.sort((a, b) => a.minX - b.minX || a.maxX - b.maxX);
  if (obstacles.length > 1) {
    let bestPrev = obstacles[0];
    for (let i = 1; i < obstacles.length; i++) {
      const curr = obstacles[i];
      const gap = curr.minX - bestPrev.maxX;
      if (gap > 0 && gap <= MICRO_GAP_CM) {
        const mid = (bestPrev.maxX + curr.minX) / 2;
        bestPrev.maxX = mid;
        curr.minX = mid;
      }
      if (curr.maxX > bestPrev.maxX) {
        bestPrev = curr;
      }
    }
  }

  // Sweep-line 1D en el eje X local del respaldo
  const rawXs = [bsMinX, bsMaxX];
  for (const obs of obstacles) {
    rawXs.push(obs.minX, obs.maxX);
  }
  rawXs.sort((a, b) => a - b);

  const uniqueXs: number[] = [];
  for (const x of rawXs) {
    if (uniqueXs.length === 0 || x - uniqueXs[uniqueXs.length - 1] > 0.02) {
      uniqueXs.push(x);
    }
  }

  interface RawSpan {
    x0: number;
    x1: number;
    h: number;
  }

  const mergeSameHeightSpans = (list: RawSpan[]): RawSpan[] => {
    const out: RawSpan[] = [];
    for (const s of list) {
      if (s.x1 - s.x0 <= 0.02 || s.h <= 0.5) continue;
      const prev = out[out.length - 1];
      if (prev && Math.abs(prev.x1 - s.x0) <= 0.1 && Math.abs(prev.h - s.h) <= HEIGHT_TOL_CM) {
        prev.x1 = s.x1;
        prev.h = Math.min(prev.h, s.h);
      } else {
        out.push({ x0: s.x0, x1: s.x1, h: s.h });
      }
    }
    return out;
  };

  const initialSpans: RawSpan[] = [];
  for (let i = 0; i < uniqueXs.length - 1; i++) {
    const x0 = uniqueXs[i];
    const x1 = uniqueXs[i + 1];
    if (x1 - x0 <= 0.02) continue;
    const xm = (x0 + x1) / 2;
    let h = targetHeightCm;
    for (const obs of obstacles) {
      if (xm >= obs.minX && xm <= obs.maxX) {
        if (obs.maxH < h) h = obs.maxH;
      }
    }
    if (h <= 0.5) continue;
    initialSpans.push({ x0, x1, h });
  }

  let spans = mergeSameHeightSpans(initialSpans);

  // Absorber eventuales micro-tramos residuales (<= 0.5 cm por traslapes mínimos) sin abrir ranuras
  if (spans.length > 1) {
    let changed = true;
    while (changed) {
      changed = false;
      for (let i = 0; i < spans.length; i++) {
        const s = spans[i];
        if (s.x1 - s.x0 > MICRO_GAP_CM) continue;
        const left = i > 0 && Math.abs(spans[i - 1].x1 - s.x0) <= 0.1 ? spans[i - 1] : null;
        const right = i < spans.length - 1 && Math.abs(s.x1 - spans[i + 1].x0) <= 0.1 ? spans[i + 1] : null;
        if (left && right) {
          if (left.h <= right.h) {
            left.x1 = s.x1;
          } else {
            right.x0 = s.x0;
          }
          spans.splice(i, 1);
          changed = true;
          break;
        } else if (left) {
          left.x1 = s.x1;
          spans.splice(i, 1);
          changed = true;
          break;
        } else if (right) {
          right.x0 = s.x0;
          spans.splice(i, 1);
          changed = true;
          break;
        }
      }
    }
    spans = mergeSameHeightSpans(spans);
  }

  // Subdividir paños que excedan el límite de transporte (2500mm Casa / 2000mm Edificio) o el largo útil de plancha
  const maxTransportCm =
    (run.maxTransportLengthMm || (config.buildingType === 'edificio' ? 2000 : 2500)) / 10;
  const slabUsableMaxCm = Math.max(100, ((product?.sheetWidthMm || 3200) - 20) / 10);
  const maxPanelLenCm = Math.min(maxTransportCm, slabUsableMaxCm);

  const panels: FullBacksplashPanel[] = [];
  for (const s of spans) {
    const spanLenCm = s.x1 - s.x0;
    if (spanLenCm <= 0.1 || s.h <= 0.5) continue;
    const underWallCabinet = s.h < targetHeightCm - HEIGHT_TOL_CM;
    const numParts = Math.max(1, Math.ceil(spanLenCm / maxPanelLenCm));
    const partLenCm = spanLenCm / numParts;
    const heightMm = Math.round(s.h * 10);

    for (let k = 0; k < numParts; k++) {
      const px0 = s.x0 + k * partLenCm;
      const px1 = k === numParts - 1 ? s.x1 : s.x0 + (k + 1) * partLenCm;
      const lenCm = px1 - px0;
      panels.push({
        x0: px0,
        x1: px1,
        lengthCm: lenCm,
        heightCm: s.h,
        lengthMm: Math.max(10, Math.round(lenCm * 10)),
        heightMm: Math.max(10, heightMm),
        underWallCabinet,
        isTransportSplit: numParts > 1,
      });
    }
  }

  return {
    bsMinX,
    bsMaxX,
    bsLenCm,
    bsBottomY,
    bsBackZ,
    targetHeightCm,
    panels,
  };
}

/**
 * Genera el BOM completo de marmolería Qstone considerando:
 * - Corridas continuas de gabinetes (en lugar de partir la cubierta por cada gabinete individual)
 * - Restricciones de transporte reales (Casa: máx 2500mm, Edificio/Depto: máx 2000mm)
 * - Tiras de faldón/regrueso y respaldo/zócalo continuas
 * - Patas cascada en extremos libres
 * - Optimización gráfica de corte (Nesting) en planchas de 3200 x 1600 mm
 */
export function generateCountertopPieces(
  cabinets: CabinetType[],
  config: CountertopConfig,
  catalog: QstoneProductItem[] = DEFAULT_QSTONE_CATALOG,
  islandBackConfig?: IslandBackConfig,
  walls?: { id: string; start: [number, number]; end: [number, number]; thickness?: number }[],
  architecturalElements?: ArchitecturalElement[],
  roomConfig?: any
): CountertopBOM | null {
  if (!config.enabled) return null;

  const product = catalog.find((p) => p.id === config.selectedProductId) || catalog[0];
  const maxSegmentLengthMm = config.buildingType === 'edificio' ? 2000 : 2500;
  const pieces: CountertopPiece[] = [];

  const continuousRuns = detectContinuousCabinetRuns(cabinets, config, walls, architecturalElements, roomConfig, islandBackConfig);
  if (continuousRuns.length === 0) return null;

  let pieceCounter = 1;
  let fullBacksplashCounter = 1;

  for (const run of continuousRuns) {
    const isIsland = run.type === 'island';
    const prefix = isIsland ? 'ISL' : 'BASE';
    const override = config.runOverrides?.[run.id];

    const isHpl8mm = product.thicknessMm === 8 || product.materialType === 'hpl_abet';
    const rawRegruesoCm = override?.regruesoCm !== undefined
      ? override.regruesoCm
      : (isIsland ? (config.islandRegruesoCm ?? config.regruesoCm) : (config.baseRegruesoCm ?? config.regruesoCm));
    const runRegruesoCm = isHpl8mm ? 0 : rawRegruesoCm;

    const runBacksplashMode = override?.backsplashMode !== undefined
      ? override.backsplashMode
      : config.backsplashMode;

    const runBacksplashHeightCm = override?.backsplashHeightCm !== undefined
      ? override.backsplashHeightCm
      : config.backsplashHeightCm;

    const isWaterLeft = override?.waterfallLeft !== undefined
      ? override.waterfallLeft
      : (isIsland
          ? (config.islandWaterfallLeft ?? config.waterfallLeft)
          : (config.baseWaterfallLeft ?? config.waterfallLeft));

    const isWaterRight = override?.waterfallRight !== undefined
      ? override.waterfallRight
      : (isIsland
          ? (config.islandWaterfallRight ?? config.waterfallRight)
          : (config.baseWaterfallRight ?? config.waterfallRight));

    // Chequear si esta corrida contiene encastre de lavaplatos o encimera
    const sinkCab = run.cabinets.find((c) => c.id === config.sinkCabinetId || c.variant === 'base_sink_2_doors' || c.variant === 'sink_2_doors');
    const cooktopCab = run.cabinets.find((c) => c.id === config.cooktopCabinetId || c.variant === 'base_cooktop_3_drawers' || c.variant === 'cooktop_3_drawers');

    let sinkDistFromRunLeftMm: number | null = null;
    let sinkCutoutW = 720;
    let sinkCutoutD = 400;
    if (sinkCab) {
      const sinkModel = (config.sinkModel && config.sinkModel !== 'none') ? config.sinkModel : 'alfa_onec_3018';
      const spec = QSTONE_SINKS[sinkModel] || QSTONE_SINKS.alfa_onec_3018;
      sinkCutoutW = spec.cutoutWidthMm;
      sinkCutoutD = spec.cutoutDepthMm;
      let d = (run.leftCoverThickMm || 0);
      for (const cab of run.cabinets) {
        if (cab.id === sinkCab.id) {
          sinkDistFromRunLeftMm = d + (cab.width * 10) / 2;
          break;
        }
        d += cab.width * 10;
      }
    }

    let cooktopDistFromRunLeftMm: number | null = null;
    let cooktopCutoutW = 560;
    let cooktopCutoutD = 490;
    if (cooktopCab) {
      const cooktopModel = (config.cooktopModel && config.cooktopModel !== 'none') ? config.cooktopModel : 'fdv_design_60';
      const spec = FDV_COOKTOPS[cooktopModel] || FDV_COOKTOPS.fdv_design_60;
      cooktopCutoutW = spec.cutoutWidthMm;
      cooktopCutoutD = spec.cutoutDepthMm;
      let d = (run.leftCoverThickMm || 0);
      for (const cab of run.cabinets) {
        if (cab.id === cooktopCab.id) {
          cooktopDistFromRunLeftMm = d + (cab.width * 10) / 2;
          break;
        }
        d += cab.width * 10;
      }
    }

    let currentSegStartMm = 0;
    // Si la corrida no supera la cota de transporte: ES UN ÚNICO TRAMO ENTERO CONTINUO
    for (let segIdx = 0; segIdx < run.segmentLengthsMm.length; segIdx++) {
      const segLengthMm = run.segmentLengthsMm[segIdx];
      const segEndMm = currentSegStartMm + segLengthMm;
      const pieceId = `${prefix}-TOP-${pieceCounter}`;
      const isSingleSegment = run.segmentLengthsMm.length === 1;

      const extraLeft =
        segIdx === 0
          ? (run.cornerExtensionLeftMm || 0) + (run.extensionToWallLeftMm || 0) + (run.overhangLeftMm || 0)
          : 0;
      const extraRight =
        segIdx === run.segmentLengthsMm.length - 1
          ? (run.cornerExtensionRightMm || 0) + (run.extensionToWallRightMm || 0) + (run.overhangRightMm || 0)
          : 0;
      const trimLeft = segIdx === 0 ? (run.cornerTrimLeftMm || 0) : 0;
      const trimRight = segIdx === run.segmentLengthsMm.length - 1 ? (run.cornerTrimRightMm || 0) : 0;

      const totalSlabLengthMm = Math.max(100, segLengthMm + extraLeft + extraRight - trimLeft - trimRight);

      const slabName = isSingleSegment
        ? `Tramo Cubierta Corrida ${pieceId} (${totalSlabLengthMm}x${run.depthMm}mm)`
        : `Tramo Cubierta ${pieceId} (Seg. ${segIdx + 1}/${run.segmentLengthsMm.length} - ${totalSlabLengthMm}x${run.depthMm}mm)`;

      let cutoutType: 'sink' | 'cooktop' | undefined = undefined;
      let cutoutWidthMm: number | undefined = undefined;
      let cutoutDepthMm: number | undefined = undefined;
      let cutoutOffsetMm: number | undefined = undefined;

      if (sinkDistFromRunLeftMm !== null && sinkDistFromRunLeftMm >= currentSegStartMm - 10 && sinkDistFromRunLeftMm <= segEndMm + 10) {
        cutoutType = 'sink';
        cutoutWidthMm = sinkCutoutW;
        cutoutDepthMm = sinkCutoutD;
        cutoutOffsetMm = Math.round(sinkDistFromRunLeftMm - currentSegStartMm + extraLeft - trimLeft);
      } else if (cooktopDistFromRunLeftMm !== null && cooktopDistFromRunLeftMm >= currentSegStartMm - 10 && cooktopDistFromRunLeftMm <= segEndMm + 10) {
        cutoutType = 'cooktop';
        cutoutWidthMm = cooktopCutoutW;
        cutoutDepthMm = cooktopCutoutD;
        cutoutOffsetMm = Math.round(cooktopDistFromRunLeftMm - currentSegStartMm + extraLeft - trimLeft);
      }

      currentSegStartMm += segLengthMm;

      // 1. Tramo horizontal de cubierta (cubre la totalidad de la superficie hasta el muro/pilar y voladizos)
      pieces.push({
        id: pieceId,
        name: slabName,
        type: 'slab',
        lengthMm: totalSlabLengthMm,
        widthMm: run.depthMm,
        thicknessMm: product.thicknessMm,
        areaM2: (totalSlabLengthMm * run.depthMm) / 1000000,
        edgePolishingM:
          (totalSlabLengthMm + (segIdx === 0 || segIdx === run.segmentLengthsMm.length - 1 ? run.depthMm : 0)) /
          1000,
        notes: isSingleSegment
          ? `Tramo continuo entero sin uniones intermedias (${config.buildingType === 'casa' ? 'Casa: máx 2500mm' : 'Edificio: máx 2000mm'})${extraLeft || extraRight ? ' (incluye voladizo/extensión a muro/pilar/esquina)' : ''}.`
          : `Junta ortogonal a 90° rectificada con disco diamantado kerf 3.5mm${extraLeft || extraRight ? ' (incluye voladizo/extensión a muro/pilar/esquina)' : ''}.`,
        runId: run.id,
        hasCutout: cutoutType,
        cutoutWidthMm,
        cutoutDepthMm,
        cutoutOffsetMm,
      });

      // 2. Faldón Delantero / Regrueso
      if (runRegruesoCm > 0) {
        const apronHeightMm = Math.round(runRegruesoCm * 10);
        const apronLengthMm = Math.max(100, segLengthMm + extraLeft + extraRight - trimLeft - trimRight);
        pieces.push({
          id: `${pieceId}-FALDON`,
          name: `Faldón Delantero ${pieceId} (${apronLengthMm}x${apronHeightMm}mm)`,
          type: 'apron',
          lengthMm: apronLengthMm,
          widthMm: apronHeightMm,
          thicknessMm: product.thicknessMm,
          areaM2: (apronLengthMm * apronHeightMm) / 1000000,
          edgePolishingM: apronLengthMm / 1000,
          notes: `Tira de regrueso frontal ${runRegruesoCm}cm ingletada o a tope 90°.`,
          runId: run.id,
        });
      }

      // 3. Zócalo Posterior 5cm (solo en muros pegados a pared, abarca TODO el largo de la cubierta y patas)
      if (!isIsland && runBacksplashMode === 'standard_5cm') {
        const bsHeightMm = Math.round(runBacksplashHeightCm * 10);
        const waterLeftExtMm = isWaterLeft && run.canWaterfallLeft ? product.thicknessMm : 0;
        const waterRightExtMm = isWaterRight && run.canWaterfallRight ? product.thicknessMm : 0;
        const bsLeft =
          segIdx === 0
            ? (run.backsplashExtLeftMm || 0) + (run.extensionToWallLeftMm || 0) + (run.overhangLeftMm || 0) + waterLeftExtMm
            : 0;
        const bsRight =
          segIdx === run.segmentLengthsMm.length - 1
            ? (run.backsplashExtRightMm || 0) + (run.extensionToWallRightMm || 0) + (run.overhangRightMm || 0) + waterRightExtMm
            : 0;
        const totalBsLengthMm = segLengthMm + bsLeft + bsRight;

        pieces.push({
          id: `${pieceId}-RESPALDO`,
          name: `Zócalo / Respaldo 5cm ${pieceId} (${totalBsLengthMm}x${bsHeightMm}mm)`,
          type: 'backsplash',
          lengthMm: totalBsLengthMm,
          widthMm: bsHeightMm,
          thicknessMm: product.thicknessMm,
          areaM2: (totalBsLengthMm * bsHeightMm) / 1000000,
          edgePolishingM: totalBsLengthMm / 1000,
          notes: `Zócalo de protección perimetral 50mm con canto superior pulido${bsLeft || bsRight ? ' (incluye extensión continua a cubierta y cascadas)' : ''}`,
          runId: run.id,
        });
      }

      pieceCounter++;
    }

    // 3b. Revestimiento Muro Completo / Respaldo Alto (calculado con la geometría real compartida con el 3D)
    if (!isIsland && runBacksplashMode === 'full_height') {
      const bsLayout = computeFullHeightBacksplashLayout({
        run,
        cabinets,
        config,
        product,
        roomConfig,
      });

      for (let panelIdx = 0; panelIdx < bsLayout.panels.length; panelIdx++) {
        const panel = bsLayout.panels[panelIdx];
        const bsPieceId = `${prefix}-RESPALDO-${fullBacksplashCounter}`;
        const panelScopeLabel = panel.underWallCabinet
          ? 'Revestimiento Bajo Aéreo'
          : 'Revestimiento Muro Alto';

        pieces.push({
          id: bsPieceId,
          name: `${panelScopeLabel} ${bsPieceId} (${panel.lengthMm}x${panel.heightMm}mm)`,
          type: 'backsplash',
          lengthMm: panel.lengthMm,
          widthMm: panel.heightMm,
          thicknessMm: product.thicknessMm,
          areaM2: (panel.lengthMm * panel.heightMm) / 1000000,
          edgePolishingM: panel.lengthMm / 1000,
          notes: `${
            panel.underWallCabinet
              ? 'Paño rectangular ajustado a la base de muebles aéreos'
              : `Paño rectangular de altura libre configurada (${Math.round(bsLayout.targetHeightCm)} cm)`
          }${
            panel.isTransportSplit
              ? ` · Junta vertical 90° por transporte (${config.buildingType === 'edificio' ? 'Edificio máx. 2000mm' : 'Casa máx. 2500mm'})`
              : ''
          }`,
          runId: run.id,
        });
        fullBacksplashCounter++;
      }
    }

    // 4. Faldones Laterales y Traseros en Extremos Libres con Regrueso (si no hay pata cascada)
    if (runRegruesoCm > 0 && config.regruesoOnOverhangSides !== false) {
      const apronHeightMm = Math.round(runRegruesoCm * 10);
      if (!isWaterLeft && run.canWaterfallLeft && run.cornerExtensionLeftMm === 0 && (run.extensionToWallLeftMm || 0) === 0) {
        pieces.push({
          id: `${prefix}-FALDON-LAT-IZQ`,
          name: `Faldón Lateral Izquierdo (${run.depthMm}x${apronHeightMm}mm)`,
          type: 'apron',
          lengthMm: run.depthMm,
          widthMm: apronHeightMm,
          thicknessMm: product.thicknessMm,
          areaM2: (run.depthMm * apronHeightMm) / 1000000,
          edgePolishingM: run.depthMm / 1000,
          notes: `Tira de faldón/regrueso lateral izquierdo ${runRegruesoCm}cm ingletada o a tope 90°.`,
          runId: run.id,
        });
      }
      if (!isWaterRight && run.canWaterfallRight && run.cornerExtensionRightMm === 0 && (run.extensionToWallRightMm || 0) === 0) {
        pieces.push({
          id: `${prefix}-FALDON-LAT-DER`,
          name: `Faldón Lateral Derecho (${run.depthMm}x${apronHeightMm}mm)`,
          type: 'apron',
          lengthMm: run.depthMm,
          widthMm: apronHeightMm,
          thicknessMm: product.thicknessMm,
          areaM2: (run.depthMm * apronHeightMm) / 1000000,
          edgePolishingM: run.depthMm / 1000,
          notes: `Tira de faldón/regrueso lateral derecho ${runRegruesoCm}cm ingletada o a tope 90°.`,
          runId: run.id,
        });
      }

      // Faldón Trasero en Isla (barra volada con regrueso perimetral continuo)
      if (isIsland && (run.overhangRearMm || 0) > 0) {
        const extraLeft = (run.cornerExtensionLeftMm || 0) + (run.extensionToWallLeftMm || 0) + (run.overhangLeftMm || 0);
        const extraRight = (run.cornerExtensionRightMm || 0) + (run.extensionToWallRightMm || 0) + (run.overhangRightMm || 0);
        const totalRearApronLen = Math.max(100, run.totalLengthMm + extraLeft + extraRight);
        pieces.push({
          id: `${prefix}-FALDON-TRASERO`,
          name: `Faldón Trasero Barra Isla (${totalRearApronLen}x${apronHeightMm}mm)`,
          type: 'apron',
          lengthMm: totalRearApronLen,
          widthMm: apronHeightMm,
          thicknessMm: product.thicknessMm,
          areaM2: (totalRearApronLen * apronHeightMm) / 1000000,
          edgePolishingM: totalRearApronLen / 1000,
          notes: `Tira de faldón/regrueso trasero ${runRegruesoCm}cm para barra volada ingletada 90°.`,
          runId: run.id,
        });
      }
    }

    // 5. Patas Cascada (Waterfall) laterales - Solo si el extremo está libre (sin despensa ni esquina)
    if (isWaterLeft && run.canWaterfallLeft) {
      pieces.push({
        id: `${prefix}-CASCADA-IZQ`,
        name: `Pata Cascada Lateral Izquierda (${run.heightMm}x${run.depthMm}mm)`,
        type: 'waterfall',
        lengthMm: run.heightMm,
        widthMm: run.depthMm,
        thicknessMm: product.thicknessMm,
        areaM2: (run.heightMm * run.depthMm) / 1000000,
        edgePolishingM: (run.heightMm * 2 + run.depthMm) / 1000,
        notes: 'Bajada vertical a piso 90° con pulido de cantos (extremo libre)',
        runId: run.id,
      });
    }

    if (isWaterRight && run.canWaterfallRight) {
      pieces.push({
        id: `${prefix}-CASCADA-DER`,
        name: `Pata Cascada Lateral Derecha (${run.heightMm}x${run.depthMm}mm)`,
        type: 'waterfall',
        lengthMm: run.heightMm,
        widthMm: run.depthMm,
        thicknessMm: product.thicknessMm,
        areaM2: (run.heightMm * run.depthMm) / 1000000,
        edgePolishingM: (run.heightMm * 2 + run.depthMm) / 1000,
        notes: 'Bajada vertical a piso 90° con pulido de cantos (extremo libre)',
        runId: run.id,
      });
    }

    // 5. Panel Trasero Trasdosado Continuo de Isla (en material de cubierta, siempre a piso)
    if (isIsland && islandBackConfig?.enabled && islandBackConfig.materialType === 'countertop') {
      const { leftTrimMm, rightTrimMm } = computeIslandBackPanelEndTrimsMm(run, config, islandBackConfig);
      const panelLengthMm = Math.max(
        100,
        run.totalLengthMm - leftTrimMm - rightTrimMm + (run.peninsulaBackExtLeftMm || 0) + (run.peninsulaBackExtRightMm || 0)
      );
      const panelHeightMm = run.heightMm; // estrictamente a piso
      pieces.push({
        id: `${prefix}-TRASERA-ISLA`,
        name: `Panel Trasero Trasdosado Isla (${panelLengthMm}x${panelHeightMm}mm)`,
        type: 'slab',
        lengthMm: panelLengthMm,
        widthMm: panelHeightMm,
        thicknessMm: product.thicknessMm,
        areaM2: (panelLengthMm * panelHeightMm) / 1000000,
        edgePolishingM: (panelLengthMm * 2 + panelHeightMm * 2) / 1000,
        notes: 'Panel trasero continuo a piso en piedra de cubierta (sin zócalo)',
        runId: run.id,
      });
    }
  }

  if (pieces.length === 0) return null;

  // Encastres
  const cutouts: CountertopBOM['cutouts'] = [];

  if (config.sinkModel && config.sinkModel !== 'none') {
    const sink = QSTONE_SINKS[config.sinkModel];
    if (sink) {
      cutouts.push({
        type: 'sink',
        modelName: sink.name,
        cutoutWidthMm: sink.cutoutWidthMm,
        cutoutDepthMm: sink.cutoutDepthMm,
        polished: true,
      });
    }
  }

  if (config.cooktopModel && config.cooktopModel !== 'none') {
    const cooktop = FDV_COOKTOPS[config.cooktopModel];
    if (cooktop) {
      cutouts.push({
        type: 'cooktop',
        modelName: cooktop.name,
        cutoutWidthMm: cooktop.cutoutWidthMm,
        cutoutDepthMm: cooktop.cutoutDepthMm,
        polished: false,
      });
    }
  }

  // Nesting 2D real en planchas 3200 x 1600 mm
  const slabsLayout = packPiecesIntoSlabs(
    pieces,
    product.sheetWidthMm,
    product.sheetHeightMm,
    3.5,
    10
  );
  const slabAreaM2 = (product.sheetWidthMm * product.sheetHeightMm) / 1000000;
  const slabsCount = Math.max(1, slabsLayout.length);
  const grossBilledM2 = slabsCount * slabAreaM2;

  const totalNetAreaM2 = pieces.reduce((sum, p) => sum + p.areaM2, 0);
  const totalLinearEdgeM = pieces.reduce((sum, p) => sum + p.edgePolishingM, 0);
  const efficiencyPercent = Math.min(
    95,
    Math.round((totalNetAreaM2 / grossBilledM2) * 100)
  );

  // Costos
  const materialCostClp = Math.round(totalNetAreaM2 * product.priceM2Clp);
  const polishCost = Math.round(totalLinearEdgeM * 18000);
  const cutoutCost = cutouts.reduce((acc, c) => acc + (c.polished ? 45000 : 25000), 0);
  const fabricationCostClp = polishCost + cutoutCost;
  const totalCostClp = materialCostClp + fabricationCostClp;

  return {
    pieces,
    totalNetAreaM2: Number(totalNetAreaM2.toFixed(2)),
    slabsCount,
    slabAreaM2: Number(slabAreaM2.toFixed(2)),
    grossBilledM2: Number(grossBilledM2.toFixed(2)),
    efficiencyPercent,
    totalLinearEdgeM: Number(totalLinearEdgeM.toFixed(2)),
    cutouts,
    product,
    materialCostClp,
    fabricationCostClp,
    totalCostClp,
    runs: continuousRuns,
    slabsLayout,
  };
}
