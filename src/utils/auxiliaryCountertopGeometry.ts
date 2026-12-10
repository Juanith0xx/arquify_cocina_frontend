import {
  AuxiliaryCountertopItem,
  AUX_MAX_CANTILEVER_WITHOUT_LEG_CM,
  AUX_MAX_PANEL_LENGTH_CM,
  AUX_MAX_PANEL_WIDTH_CM,
} from '../types/auxiliaryCountertop';
import { ContinuousRunInfo, detectContinuousCabinetRuns } from './countertopNesting';
import { CabinetType, ArchitecturalElement, IslandBackConfig } from '../store/kitchenStore';
import { CountertopConfig } from '../types/countertop';

export interface AuxSlabBoxLocal {
  id: string;
  label: string;
  /** Centro en coordenadas locales de la corrida [x, y, z] (cm) */
  center: [number, number, number];
  /** Dimensiones [sizeX, sizeY, sizeZ] en cm */
  size: [number, number, number];
  /** Eje longitudinal de la veta ('x' o 'z') */
  grainAxis: 'x' | 'z';
}

export interface AuxBracketLocal {
  id: string;
  /** Posición del punto de encuentro (esquina interior del ángulo L) en coordenadas locales de la corrida [x, y, z] (cm) */
  position: [number, number, number];
  /** Rotación en eje Y para que el ala horizontal apunte bajo la cubierta y el ala vertical pegue al mueble */
  rotationY: number;
  /** Ancho del ángulo metálico (perfil extruido) en cm */
  widthCm: number;
  /** Largo del ala horizontal bajo cubierta en cm */
  horizontalLegCm: number;
  /** Alto del ala vertical contra el mueble en cm */
  verticalLegCm: number;
}

export interface AuxSupportLegLocal {
  kind: 'wood_panel' | 'metal_frame';
  /** Centro del apoyo en coordenadas locales de la corrida [x, y, z] (cm) */
  center: [number, number, number];
  /** Dimensiones totales [sizeX, sizeY, sizeZ] en cm */
  size: [number, number, number];
  /** Orientación del plano del apoyo: 'yz' (perpendicular a X) o 'xy' (perpendicular a Z) */
  plane: 'yz' | 'xy';
}

export interface ResolvedAuxiliaryCountertop {
  item: AuxiliaryCountertopItem;
  run: ContinuousRunInfo;
  /** Origen mundial del grupo [x, 0, z] y rotación Y de la corrida */
  groupPosition: [number, number, number];
  groupRotationY: number;
  thicknessCm: number;
  /** Piezas rectangulares de madera (1 en modo recto, 2 en modo L) */
  slabs: AuxSlabBoxLocal[];
  /** Ángulos metálicos negros L bajo la cubierta fijados contra el mueble */
  brackets: AuxBracketLocal[];
  /** Apoyo en extremo libre (si aplica) */
  supportLeg: AuxSupportLegLocal | null;
  /** Métricas de despiece para BOM y cotización */
  woodPiecesMm: {
    name: string;
    lengthMm: number;
    widthMm: number;
    thicknessMm: number;
    areaM2: number;
  }[];
  totalWoodAreaM2: number;
  estimatedPanelsCount: number;
  bracketsCount: number;
  screwsCount: number;
  hasMetalFrame: boolean;
  exceedsSinglePanelNote?: string;
}

/**
 * Obtiene todas las corridas válidas (islas primero, luego bases) para adherir una cubierta auxiliar.
 */
export function getAvailableRunsForAuxCountertop(
  cabinets: CabinetType[],
  countertopConfig: CountertopConfig,
  walls: any[] = [],
  architecturalElements: ArchitecturalElement[] = [],
  roomConfig?: any,
  islandBackConfig?: IslandBackConfig
): ContinuousRunInfo[] {
  const runs = detectContinuousCabinetRuns(
    cabinets,
    countertopConfig,
    walls,
    architecturalElements,
    roomConfig,
    islandBackConfig
  );
  // Priorizar islas primero (caso más habitual), manteniendo orden estable
  return [...runs].sort((a, b) => {
    if (a.type === b.type) return a.id.localeCompare(b.id);
    return a.type === 'island' ? -1 : 1;
  });
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function generateBracketPositionsAlongSpan(
  start: number,
  end: number,
  spacingCm = 55,
  marginCm = 14
): number[] {
  const span = Math.abs(end - start);
  const lo = Math.min(start, end);
  const hi = Math.max(start, end);
  if (span < 20) return [(lo + hi) / 2];

  const effMargin = Math.min(marginCm, span * 0.22);
  const usableStart = lo + effMargin;
  const usableEnd = hi - effMargin;
  const usableSpan = usableEnd - usableStart;
  const count = Math.max(2, Math.floor(usableSpan / spacingCm) + 1);

  const positions: number[] = [];
  for (let i = 0; i < count; i++) {
    const t = count === 1 ? 0.5 : i / (count - 1);
    positions.push(usableStart + t * usableSpan);
  }
  return positions;
}

/**
 * Calcula la geometría exacta (3D, 2D y BOM) de una cubierta auxiliar adherida a una corrida base o isla.
 */
export function resolveAuxiliaryCountertopGeometry(
  item: AuxiliaryCountertopItem,
  runs: ContinuousRunInfo[],
  islandBackConfig?: IslandBackConfig
): ResolvedAuxiliaryCountertop | null {
  if (!runs || runs.length === 0) return null;

  const run =
    (item.targetRunId ? runs.find((r) => r.id === item.targetRunId) : undefined) ||
    runs.find((r) => r.type === 'island') ||
    runs[0];

  if (!run) return null;

  const isIsland = run.type === 'island';
  const runLenCm = run.totalLengthMm / 10;
  const runDepthCm = run.depthMm / 10;
  const halfRunX = runLenCm / 2;
  const halfRunZ = runDepthCm / 2;

  const leftCoverCm = (run.leftCoverThickMm || 0) / 10;
  const rightCoverCm = (run.rightCoverThickMm || 0) / 10;
  const backPanelThickCm = isIsland && islandBackConfig?.enabled ? (islandBackConfig.thicknessCm || 1.8) : 0;

  // Caras exteriores exactas del mueble en coordenadas locales de la corrida
  const leftFaceX = -halfRunX - leftCoverCm;
  const rightFaceX = halfRunX + rightCoverCm;
  const backFaceZ = -halfRunZ - backPanelThickCm;
  const frontFaceZ = halfRunZ;

  // Espesor real del tablero en cm (3.2 cm = 32 mm Ignis Terra)
  const thicknessCm = Math.max(1.8, (item.thicknessMm || 32) / 10);
  const topY = clamp(item.heightCm || 75, 65, Math.min(95, (run.heightMm || 880) / 10 + 4));
  const centerY = topY - thicknessCm / 2;
  const bottomY = topY - thicknessCm;

  const lengthCm = clamp(item.lengthCm || 130, 30, AUX_MAX_PANEL_LENGTH_CM);
  const widthCm = clamp(item.widthCm || 90, 35, AUX_MAX_PANEL_WIDTH_CM);
  const wingDepthCm = clamp(item.wingDepthCm || 35, 20, 60);

  const slabs: AuxSlabBoxLocal[] = [];
  const brackets: AuxBracketLocal[] = [];
  let supportLeg: AuxSupportLegLocal | null = null;

  // Regla constructiva: si sobresale > 45 cm y el usuario seleccionó 'none', permitimos 'none' solo si <= 45 cm
  const effectiveSupportType =
    lengthCm > AUX_MAX_CANTILEVER_WITHOUT_LEG_CM && item.supportType === 'none'
      ? 'wood_panel'
      : item.supportType;
  const supportSetback = clamp(item.supportSetbackCm ?? 15, 0, Math.max(0, lengthCm - 25));

  // Micro-holgura visual 0.05 cm para cero z-fighting contra la melamina del mueble
  const eps = 0.05;

  if (item.shape === 'straight') {
    if (item.attachSide === 'back') {
      // Adherida a la cara trasera (-Z) proyectándose hacia -Z
      const effectiveWidthX = clamp(widthCm, 40, AUX_MAX_PANEL_LENGTH_CM);
      const effectiveProjZ = clamp(lengthCm, 30, AUX_MAX_PANEL_WIDTH_CM);
      let cx = 0;
      if (item.alignMode === 'flush_back') {
        cx = leftFaceX + effectiveWidthX / 2;
      } else if (item.alignMode === 'flush_front') {
        cx = rightFaceX - effectiveWidthX / 2;
      }
      const cz = backFaceZ - eps - effectiveProjZ / 2;

      slabs.push({
        id: `${item.id}-main`,
        label: 'Cubierta Auxiliar Principal',
        center: [cx, centerY, cz],
        size: [effectiveWidthX, thicknessCm, effectiveProjZ],
        grainAxis: 'x',
      });

      // Zona de contacto real con la corrida en X
      const contactMinX = Math.max(leftFaceX, cx - effectiveWidthX / 2);
      const contactMaxX = Math.min(rightFaceX, cx + effectiveWidthX / 2);
      const bPositions = generateBracketPositionsAlongSpan(contactMinX, contactMaxX);
      bPositions.forEach((bx, idx) => {
        brackets.push({
          id: `${item.id}-brk-back-${idx}`,
          position: [bx, bottomY, backFaceZ - eps],
          rotationY: Math.PI, // Ala horizontal hacia -Z, vertical contra +Z (backFaceZ)
          widthCm: 22,
          horizontalLegCm: Math.min(24, effectiveProjZ * 0.6),
          verticalLegCm: 6.5,
        });
      });

      if (effectiveSupportType !== 'none' && effectiveProjZ > 35) {
        const legH = Math.max(10, bottomY);
        const legZ = backFaceZ - eps - effectiveProjZ + supportSetback + thicknessCm / 2;
        supportLeg = {
          kind: effectiveSupportType,
          center: [cx, legH / 2, legZ],
          size: [Math.max(30, effectiveWidthX - 6), legH, thicknessCm],
          plane: 'xy',
        };
      }
    } else {
      // Adherida a costado 'left' (-X) o 'right' (+X)
      const isLeft = item.attachSide === 'left';
      const dirX = isLeft ? -1 : 1;
      const contactX = isLeft ? leftFaceX - eps : rightFaceX + eps;
      const cx = contactX + dirX * (lengthCm / 2);

      let cz = 0;
      if (item.alignMode === 'flush_back') {
        cz = backFaceZ + widthCm / 2;
      } else if (item.alignMode === 'flush_front') {
        cz = frontFaceZ - widthCm / 2;
      }

      slabs.push({
        id: `${item.id}-main`,
        label: 'Cubierta Auxiliar Principal',
        center: [cx, centerY, cz],
        size: [lengthCm, thicknessCm, widthCm],
        grainAxis: 'x',
      });

      // Zona de contacto real con el costado del mueble en Z
      const contactMinZ = Math.max(backFaceZ, cz - widthCm / 2);
      const contactMaxZ = Math.min(frontFaceZ, cz + widthCm / 2);
      if (contactMaxZ - contactMinZ >= 12) {
        const bPositions = generateBracketPositionsAlongSpan(contactMinZ, contactMaxZ, 45, 10);
        bPositions.forEach((bz, idx) => {
          brackets.push({
            id: `${item.id}-brk-side-${idx}`,
            position: [contactX, bottomY, bz],
            // Local bracket geometry: vertical flange at z=0, horizontal flange extends along +Z
            // To extend along -X (isLeft): rotY = -Math.PI/2. Along +X (!isLeft): rotY = Math.PI/2
            rotationY: isLeft ? -Math.PI / 2 : Math.PI / 2,
            widthCm: 22,
            horizontalLegCm: Math.min(24, lengthCm * 0.45),
            verticalLegCm: 6.5,
          });
        });
      }

      if (effectiveSupportType !== 'none' && lengthCm > 35) {
        const legH = Math.max(10, bottomY);
        const legX = contactX + dirX * (lengthCm - supportSetback - thicknessCm / 2);
        supportLeg = {
          kind: effectiveSupportType,
          center: [legX, legH / 2, cz],
          size: [thicknessCm, legH, Math.max(30, widthCm - 6)],
          plane: 'yz',
        };
      }
    }
  } else {
    // MODO EN L: Borde/Ala a lo largo de wrapFace ('back' o 'front') + Mesa comedor proyectándose desde 'left' o 'right'
    const isLeft = item.attachSide !== 'right';
    const dirX = isLeft ? -1 : 1;
    const isWrapBack = item.wrapFace !== 'front';
    const dirZ = isWrapBack ? -1 : 1;

    const sideContactX = isLeft ? leftFaceX - eps : rightFaceX + eps;
    const faceContactZ = isWrapBack ? backFaceZ - eps : frontFaceZ + eps;

    // 1. Tramo B (Mesa principal en costado): nace en sideContactX hacia dirX * lengthCm.
    // Su borde exterior en Z queda AL RAS con el borde exterior del ala lateral (faceContactZ + dirZ * wingDepthCm).
    const outerWrapEdgeZ = faceContactZ + dirZ * wingDepthCm;
    const mainCenterZ = outerWrapEdgeZ - dirZ * (widthCm / 2);
    const mainCenterX = sideContactX + dirX * (lengthCm / 2);

    slabs.push({
      id: `${item.id}-main`,
      label: 'Cubierta Auxiliar — Mesa Principal',
      center: [mainCenterX, centerY, mainCenterZ],
      size: [lengthCm, thicknessCm, widthCm],
      grainAxis: 'x',
    });

    // 2. Tramo A (Ala/Borde sobre la otra cara): nace exactamente en sideContactX (sin solaparse con Tramo B)
    // y recorre la cara de la corrida hacia -dirX (a lo largo de la isla/base).
    const maxWingLen = Math.min(AUX_MAX_PANEL_LENGTH_CM, Math.max(40, runLenCm + leftCoverCm + rightCoverCm));
    const wingLen =
      item.wingLengthCm && item.wingLengthCm > 0
        ? clamp(item.wingLengthCm, 35, maxWingLen)
        : maxWingLen;

    const wingCenterX = sideContactX - dirX * (wingLen / 2);
    const wingCenterZ = faceContactZ + dirZ * (wingDepthCm / 2);

    slabs.push({
      id: `${item.id}-wing`,
      label: 'Cubierta Auxiliar — Ala Borde Lateral',
      center: [wingCenterX, centerY, wingCenterZ],
      size: [wingLen, thicknessCm, wingDepthCm],
      grainAxis: 'x',
    });

    // 3. Ángulos metálicos L debajo de AMBAS caras de encuentro contra el mueble:
    // 3a. Bajo Tramo A contra la cara trasera/frontal del mueble
    const wingMinX = Math.min(sideContactX, sideContactX - dirX * wingLen);
    const wingMaxX = Math.max(sideContactX, sideContactX - dirX * wingLen);
    const wingContactMinX = Math.max(leftFaceX, wingMinX);
    const wingContactMaxX = Math.min(rightFaceX, wingMaxX);
    if (wingContactMaxX - wingContactMinX >= 15) {
      const bWingPos = generateBracketPositionsAlongSpan(wingContactMinX, wingContactMaxX, 55, 15);
      bWingPos.forEach((bx, idx) => {
        brackets.push({
          id: `${item.id}-brk-wing-${idx}`,
          position: [bx, bottomY, faceContactZ],
          rotationY: isWrapBack ? Math.PI : 0, // +Z si front, -Z si back
          widthCm: 22,
          horizontalLegCm: Math.min(24, wingDepthCm * 0.68),
          verticalLegCm: 6.5,
        });
      });
    }

    // 3b. Bajo Tramo B contra el costado del mueble
    const mainMinZ = mainCenterZ - widthCm / 2;
    const mainMaxZ = mainCenterZ + widthCm / 2;
    const sideContactMinZ = Math.max(backFaceZ, mainMinZ);
    const sideContactMaxZ = Math.min(frontFaceZ, mainMaxZ);
    if (sideContactMaxZ - sideContactMinZ >= 12) {
      const bSidePos = generateBracketPositionsAlongSpan(sideContactMinZ, sideContactMaxZ, 45, 10);
      bSidePos.forEach((bz, idx) => {
        brackets.push({
          id: `${item.id}-brk-side-${idx}`,
          position: [sideContactX, bottomY, bz],
          rotationY: isLeft ? -Math.PI / 2 : Math.PI / 2,
          widthCm: 22,
          horizontalLegCm: Math.min(24, lengthCm * 0.45),
          verticalLegCm: 6.5,
        });
      });
    }

    // 4. Apoyo en el extremo libre de la mesa (Tramo B)
    if (effectiveSupportType !== 'none' && lengthCm > 35) {
      const legH = Math.max(10, bottomY);
      const legX = sideContactX + dirX * (lengthCm - supportSetback - thicknessCm / 2);
      supportLeg = {
        kind: effectiveSupportType,
        center: [legX, legH / 2, mainCenterZ],
        size: [thicknessCm, legH, Math.max(30, widthCm - 6)],
        plane: 'yz',
      };
    }
  }

  // Cálculo industrial de piezas de madera en mm (incluyendo pata panel si es de madera Lenga 32mm)
  const woodPiecesMm: ResolvedAuxiliaryCountertop['woodPiecesMm'] = slabs.map((s) => {
    const dimA = Math.round(s.size[0] * 10);
    const dimB = Math.round(s.size[2] * 10);
    const lengthMm = Math.max(dimA, dimB);
    const widthMm = Math.min(dimA, dimB);
    return {
      name: s.label,
      lengthMm,
      widthMm,
      thicknessMm: Math.round(thicknessCm * 10),
      areaM2: Math.round(((lengthMm * widthMm) / 1_000_000) * 1000) / 1000,
    };
  });

  if (supportLeg && supportLeg.kind === 'wood_panel') {
    const legSpanMm = Math.round(
      (supportLeg.plane === 'yz' ? supportLeg.size[2] : supportLeg.size[0]) * 10
    );
    const legHeightMm = Math.round(supportLeg.size[1] * 10);
    woodPiecesMm.push({
      name: 'Pata Panel Madera Cubierta Auxiliar',
      lengthMm: Math.max(legSpanMm, legHeightMm),
      widthMm: Math.min(legSpanMm, legHeightMm),
      thicknessMm: Math.round(thicknessCm * 10),
      areaM2: Math.round(((legSpanMm * legHeightMm) / 1_000_000) * 1000) / 1000,
    });
  }

  const totalWoodAreaM2 =
    Math.round(woodPiecesMm.reduce((acc, p) => acc + p.areaM2, 0) * 1000) / 1000;

  // Estimación real de paneles Ignis Terra (1000 x 2400 mm = 2.40 m²) considerando factor de corte/optimización 85%
  // y verificación geométrica simple (si una pieza es de ancho > 65cm y otra también, puede requerir 2 paneles)
  const areaBasedPanels = Math.max(1, Math.ceil(totalWoodAreaM2 / (2.4 * 0.85)));
  const totalLenIfWide = woodPiecesMm.reduce((acc, p) => acc + (p.widthMm > 500 ? p.lengthMm : 0), 0);
  const estimatedPanelsCount = Math.max(areaBasedPanels, totalLenIfWide > 2400 ? 2 : 1);

  const bracketsCount = item.showBrackets ? brackets.length : 0;
  // Cada ángulo metálico L usa aprox. 6 tornillos (3 al costado del mueble + 3 bajo la cubierta de 32mm)
  const screwsCount = bracketsCount * 6;

  return {
    item,
    run,
    groupPosition: [run.centerWorld[0], 0, run.centerWorld[2]],
    groupRotationY: run.rotation || 0,
    thicknessCm,
    slabs,
    brackets: item.showBrackets ? brackets : [],
    supportLeg,
    woodPiecesMm,
    totalWoodAreaM2,
    estimatedPanelsCount,
    bracketsCount,
    screwsCount,
    hasMetalFrame: supportLeg?.kind === 'metal_frame',
    exceedsSinglePanelNote:
      estimatedPanelsCount > 1
        ? `Requiere ${estimatedPanelsCount} paneles Ignis Terra (1000×2400 mm) por suma de piezas.`
        : undefined,
  };
}
