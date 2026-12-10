import {
  AuxiliaryAlignMode,
  AuxiliaryAttachSide,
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

const MIN_BRACKET_EDGE_INSET_CM = 5;
const DEFAULT_BRACKET_WIDTH_CM = 22;
const MIN_BRACKET_WIDTH_CM = 8;
const MIN_BRACKET_GAP_CM = 6;

/**
 * Calcula posiciones y ancho efectivo de ángulos metálicos L garantizando que el borde
 * exterior de cada ángulo quede siempre al menos 5 cm hacia adentro de ambos extremos
 * de la zona real de contacto (nunca asomándose por fuera del mueble ni de la cubierta).
 */
function generateBracketLayoutAlongSpan(
  start: number,
  end: number,
  spacingCm = 55,
  minEdgeInsetCm = MIN_BRACKET_EDGE_INSET_CM,
  preferredWidthCm = DEFAULT_BRACKET_WIDTH_CM
): { positions: number[]; widthCm: number } {
  const lo = Math.min(start, end);
  const hi = Math.max(start, end);
  const span = hi - lo;
  const availableInnerSpan = span - 2 * minEdgeInsetCm;

  if (availableInnerSpan < MIN_BRACKET_WIDTH_CM) {
    return { positions: [], widthCm: preferredWidthCm };
  }

  const effWidth = Math.min(preferredWidthCm, availableInnerSpan);
  const centerMargin = minEdgeInsetCm + effWidth / 2;
  const usableStart = lo + centerMargin;
  const usableEnd = hi - centerMargin;
  const usableSpan = usableEnd - usableStart;

  if (usableSpan < effWidth + MIN_BRACKET_GAP_CM) {
    return {
      positions: [(lo + hi) / 2],
      widthCm: effWidth,
    };
  }

  const maxNonOverlappingCount = Math.floor(usableSpan / (effWidth + MIN_BRACKET_GAP_CM)) + 1;
  const desiredCount = Math.max(2, Math.floor(usableSpan / spacingCm) + 1);
  const count = Math.max(2, Math.min(desiredCount, maxNonOverlappingCount));

  const positions: number[] = [];
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    positions.push(usableStart + t * usableSpan);
  }
  return { positions, widthCm: effWidth };
}

export interface IslandFlushRequirementCheck {
  needsFlushAdjustment: boolean;
  runId: string;
  runName: string;
  rearOverhangCm: number;
  maxCabDepthCm: number;
  backPanelEnabled: boolean;
  hasExtendedDecorativeSides: boolean;
  hasWaterfalls: boolean;
  isCountertopBackMaterial: boolean;
  hasDecorativeSides: boolean;
  extendedSideCabinetIds: { id: string; side: 'left' | 'right' }[];
}

/**
 * Evalúa si una corrida de isla requiere dejar su cubierta y placa trasera exterior
 * de tope con los bordes (sin voladizo/retranqueo trasero y con placa trasera activa)
 * antes de colocar una Cubierta Auxiliar en L.
 */
export function inspectIslandFlushRequirementForAuxL(
  run: ContinuousRunInfo | undefined | null,
  countertopConfig: CountertopConfig,
  islandBackConfig: IslandBackConfig
): IslandFlushRequirementCheck | null {
  if (!run || run.type !== 'island' || !run.cabinets || run.cabinets.length === 0) {
    return null;
  }

  const maxCabDepthCm = Math.max(...run.cabinets.map((c) => Number(c.depth) || 60));
  const rearOverhangCm = Math.max(0, Math.round(((run.overhangRearMm || 0) / 10) * 10) / 10);

  const override = countertopConfig?.runOverrides?.[run.id];
  const isWaterLeft =
    Boolean(countertopConfig?.enabled) &&
    run.canWaterfallLeft &&
    (override?.waterfallLeft !== undefined
      ? override.waterfallLeft
      : (countertopConfig?.islandWaterfallLeft ?? countertopConfig?.waterfallLeft ?? false));
  const isWaterRight =
    Boolean(countertopConfig?.enabled) &&
    run.canWaterfallRight &&
    (override?.waterfallRight !== undefined
      ? override.waterfallRight
      : (countertopConfig?.islandWaterfallRight ?? countertopConfig?.waterfallRight ?? false));
  const hasWaterfalls = isWaterLeft || isWaterRight;

  const isCountertopBackMaterial = islandBackConfig?.materialType === 'countertop';
  const backPanelEnabled = Boolean(islandBackConfig?.enabled);

  const firstCab = run.cabinets[0];
  const lastCab = run.cabinets[run.cabinets.length - 1];

  const extendedSideCabinetIds: { id: string; side: 'left' | 'right' }[] = [];
  if (
    firstCab?.leftCoverPanel?.enabled &&
    (firstCab.leftCoverPanel.depth || maxCabDepthCm) > maxCabDepthCm + 0.05
  ) {
    extendedSideCabinetIds.push({ id: firstCab.id, side: 'left' });
  }
  if (
    lastCab?.rightCoverPanel?.enabled &&
    (lastCab.rightCoverPanel.depth || maxCabDepthCm) > maxCabDepthCm + 0.05
  ) {
    extendedSideCabinetIds.push({ id: lastCab.id, side: 'right' });
  }

  const hasExtendedConfigSides =
    !isCountertopBackMaterial &&
    Boolean(islandBackConfig?.sidesEnabled) &&
    (islandBackConfig?.sideDepthCm ?? maxCabDepthCm) > maxCabDepthCm + 0.05;

  const hasExtendedDecorativeSides = hasExtendedConfigSides || extendedSideCabinetIds.length > 0;
  const hasDecorativeSides =
    (!isCountertopBackMaterial && Boolean(islandBackConfig?.sidesEnabled)) ||
    Boolean(firstCab?.leftCoverPanel?.enabled) ||
    Boolean(lastCab?.rightCoverPanel?.enabled);

  const effectiveRearOverhangCm = countertopConfig?.enabled === false ? 0 : rearOverhangCm;
  const needsFlushAdjustment =
    effectiveRearOverhangCm > 0.05 || hasExtendedDecorativeSides || !backPanelEnabled;

  return {
    needsFlushAdjustment,
    runId: run.id,
    runName: run.name,
    rearOverhangCm: effectiveRearOverhangCm,
    maxCabDepthCm,
    backPanelEnabled,
    hasExtendedDecorativeSides,
    hasWaterfalls,
    isCountertopBackMaterial,
    hasDecorativeSides,
    extendedSideCabinetIds,
  };
}

function getRunExteriorFaces(
  run: ContinuousRunInfo,
  islandBackConfig?: IslandBackConfig,
  countertopConfig?: CountertopConfig,
  stoneThicknessCm = 2.0
) {
  const isIsland = run.type === 'island';
  const runLenCm = run.totalLengthMm / 10;
  const maxCabDepthCm =
    run.cabinets && run.cabinets.length > 0
      ? Math.max(...run.cabinets.map((c) => Number(c.depth) || 60))
      : Math.max(
          30,
          run.depthMm / 10 - (run.overhangFrontMm || 0) / 10 - (run.overhangRearMm || 0) / 10
        );
  const halfRunX = runLenCm / 2;
  const halfCabZ = maxCabDepthCm / 2;

  const leftCoverCm = (run.leftCoverThickMm || 0) / 10;
  const rightCoverCm = (run.rightCoverThickMm || 0) / 10;

  const override = countertopConfig?.runOverrides?.[run.id];
  const isWaterLeft =
    Boolean(countertopConfig?.enabled) &&
    run.canWaterfallLeft &&
    (override?.waterfallLeft !== undefined
      ? override.waterfallLeft
      : isIsland
        ? (countertopConfig?.islandWaterfallLeft ?? countertopConfig?.waterfallLeft ?? false)
        : (countertopConfig?.baseWaterfallLeft ?? countertopConfig?.waterfallLeft ?? false));
  const isWaterRight =
    Boolean(countertopConfig?.enabled) &&
    run.canWaterfallRight &&
    (override?.waterfallRight !== undefined
      ? override.waterfallRight
      : isIsland
        ? (countertopConfig?.islandWaterfallRight ?? countertopConfig?.waterfallRight ?? false)
        : (countertopConfig?.baseWaterfallRight ?? countertopConfig?.waterfallRight ?? false));

  const leftWaterfallCm = isWaterLeft ? stoneThicknessCm : 0;
  const rightWaterfallCm = isWaterRight ? stoneThicknessCm : 0;

  const backPanelThickCm =
    isIsland && islandBackConfig?.enabled
      ? islandBackConfig.materialType === 'countertop'
        ? stoneThicknessCm
        : (islandBackConfig.thicknessCm || 1.8)
      : 0;

  return {
    isIsland,
    runLenCm,
    runDepthCm: maxCabDepthCm,
    leftCoverCm,
    rightCoverCm,
    leftFaceX: -halfRunX - leftWaterfallCm,
    rightFaceX: halfRunX + rightWaterfallCm,
    backFaceZ: -halfCabZ - backPanelThickCm,
    frontFaceZ: halfCabZ,
  };
}

function resolveStraightOffsetBounds(faceMin: number, faceMax: number, slabSpan: number) {
  const mid = (faceMin + faceMax) / 2;
  const flushMinCenter = faceMin + slabSpan / 2;
  const flushMaxCenter = faceMax - slabSpan / 2;
  const flushMinOffset = flushMinCenter - mid;
  const flushMaxOffset = flushMaxCenter - mid;
  return {
    mid,
    flushMinOffset,
    flushMaxOffset,
    minOffset: Math.min(flushMinOffset, flushMaxOffset),
    maxOffset: Math.max(flushMinOffset, flushMaxOffset),
  };
}

/**
 * Calcula la geometría exacta (3D, 2D y BOM) de una cubierta auxiliar adherida a una corrida base o isla.
 */
export function resolveAuxiliaryCountertopGeometry(
  item: AuxiliaryCountertopItem,
  runs: ContinuousRunInfo[],
  islandBackConfig?: IslandBackConfig,
  countertopConfig?: CountertopConfig,
  stoneThicknessCm = 2.0
): ResolvedAuxiliaryCountertop | null {
  if (!runs || runs.length === 0) return null;

  const run =
    (item.targetRunId ? runs.find((r) => r.id === item.targetRunId) : undefined) ||
    runs.find((r) => r.type === 'island') ||
    runs[0];

  if (!run) return null;

  const {
    leftFaceX,
    rightFaceX,
    backFaceZ,
    frontFaceZ,
  } = getRunExteriorFaces(run, islandBackConfig, countertopConfig, stoneThicknessCm);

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
      const boundsX = resolveStraightOffsetBounds(leftFaceX, rightFaceX, effectiveWidthX);
      let cx = boundsX.mid;
      if (typeof item.offsetAlongFaceCm === 'number' && Number.isFinite(item.offsetAlongFaceCm)) {
        cx = boundsX.mid + clamp(item.offsetAlongFaceCm, boundsX.minOffset, boundsX.maxOffset);
      } else if (item.alignMode === 'flush_back') {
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

      // Zona de contacto real con la corrida en X (respetando >= 5 cm desde borde exterior hacia adentro)
      const contactMinX = Math.max(leftFaceX, cx - effectiveWidthX / 2);
      const contactMaxX = Math.min(rightFaceX, cx + effectiveWidthX / 2);
      const bLayout = generateBracketLayoutAlongSpan(contactMinX, contactMaxX, 55, MIN_BRACKET_EDGE_INSET_CM);
      bLayout.positions.forEach((bx, idx) => {
        brackets.push({
          id: `${item.id}-brk-back-${idx}`,
          position: [bx, bottomY, backFaceZ - eps],
          rotationY: Math.PI, // Ala horizontal hacia -Z, vertical contra +Z (backFaceZ)
          widthCm: bLayout.widthCm,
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

      const boundsZ = resolveStraightOffsetBounds(backFaceZ, frontFaceZ, widthCm);
      let cz = boundsZ.mid;
      if (typeof item.offsetAlongFaceCm === 'number' && Number.isFinite(item.offsetAlongFaceCm)) {
        cz = boundsZ.mid + clamp(item.offsetAlongFaceCm, boundsZ.minOffset, boundsZ.maxOffset);
      } else if (item.alignMode === 'flush_back') {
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

      // Zona de contacto real con el costado del mueble en Z (respetando >= 5 cm desde borde exterior hacia adentro)
      const contactMinZ = Math.max(backFaceZ, cz - widthCm / 2);
      const contactMaxZ = Math.min(frontFaceZ, cz + widthCm / 2);
      const bLayout = generateBracketLayoutAlongSpan(contactMinZ, contactMaxZ, 45, MIN_BRACKET_EDGE_INSET_CM);
      bLayout.positions.forEach((bz, idx) => {
        brackets.push({
          id: `${item.id}-brk-side-${idx}`,
          position: [contactX, bottomY, bz],
          // Local bracket geometry: vertical flange at z=0, horizontal flange extends along +Z
          // To extend along -X (isLeft): rotY = -Math.PI/2. Along +X (!isLeft): rotY = Math.PI/2
          rotationY: isLeft ? -Math.PI / 2 : Math.PI / 2,
          widthCm: bLayout.widthCm,
          horizontalLegCm: Math.min(24, lengthCm * 0.45),
          verticalLegCm: 6.5,
        });
      });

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
    // MODO EN L: Borde/Ala SIEMPRE en cara trasera (-Z) para nunca tapar puertas ni frentes de cajón,
    // más Mesa comedor proyectándose desde costado 'left' o 'right'.
    const isLeft = item.attachSide !== 'right';
    const dirX = isLeft ? -1 : 1;
    const isWrapBack = true;
    const dirZ = -1;

    const sideContactX = isLeft ? leftFaceX - eps : rightFaceX + eps;
    const faceContactZ = backFaceZ - eps;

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

    // 2. Tramo A (Ala/Borde sobre la cara trasera): nace exactamente en sideContactX (sin solaparse con Tramo B)
    // y recorre la cara trasera de la corrida hacia -dirX (a lo largo de la isla/base).
    const maxWingLen = Math.min(AUX_MAX_PANEL_LENGTH_CM, Math.max(40, rightFaceX - leftFaceX));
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

    // 3. Ángulos metálicos L debajo de AMBAS caras de encuentro contra el mueble (siempre >= 5 cm desde borde exterior):
    // 3a. Bajo Tramo A contra la cara trasera del mueble
    const wingMinX = Math.min(sideContactX, sideContactX - dirX * wingLen);
    const wingMaxX = Math.max(sideContactX, sideContactX - dirX * wingLen);
    const wingContactMinX = Math.max(leftFaceX, wingMinX);
    const wingContactMaxX = Math.min(rightFaceX, wingMaxX);
    const wingBrkLayout = generateBracketLayoutAlongSpan(
      wingContactMinX,
      wingContactMaxX,
      55,
      MIN_BRACKET_EDGE_INSET_CM
    );
    wingBrkLayout.positions.forEach((bx, idx) => {
      brackets.push({
        id: `${item.id}-brk-wing-${idx}`,
        position: [bx, bottomY, faceContactZ],
        rotationY: isWrapBack ? Math.PI : 0, // -Z (cara trasera)
        widthCm: wingBrkLayout.widthCm,
        horizontalLegCm: Math.min(24, wingDepthCm * 0.68),
        verticalLegCm: 6.5,
      });
    });

    // 3b. Bajo Tramo B contra el costado del mueble
    const mainMinZ = mainCenterZ - widthCm / 2;
    const mainMaxZ = mainCenterZ + widthCm / 2;
    const sideContactMinZ = Math.max(backFaceZ, mainMinZ);
    const sideContactMaxZ = Math.min(frontFaceZ, mainMaxZ);
    const sideBrkLayout = generateBracketLayoutAlongSpan(
      sideContactMinZ,
      sideContactMaxZ,
      45,
      MIN_BRACKET_EDGE_INSET_CM
    );
    sideBrkLayout.positions.forEach((bz, idx) => {
      brackets.push({
        id: `${item.id}-brk-side-${idx}`,
        position: [sideContactX, bottomY, bz],
        rotationY: isLeft ? -Math.PI / 2 : Math.PI / 2,
        widthCm: sideBrkLayout.widthCm,
        horizontalLegCm: Math.min(24, lengthCm * 0.45),
        verticalLegCm: 6.5,
      });
    });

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

/**
 * Convierte un punto local [lx, lz] de una corrida a coordenadas mundiales [wx, wz].
 */
function runLocalToWorldXZ(
  run: ContinuousRunInfo,
  lx: number,
  lz: number
): [number, number] {
  const rot = run.rotation || 0;
  const cos = Math.cos(rot);
  const sin = Math.sin(rot);
  return [
    run.centerWorld[0] + lx * cos + lz * sin,
    run.centerWorld[2] - lx * sin + lz * cos,
  ];
}

/**
 * Convierte un punto mundial [wx, wz] a coordenadas locales [lx, lz] de una corrida.
 */
function worldToRunLocalXZ(
  run: ContinuousRunInfo,
  wx: number,
  wz: number
): [number, number] {
  const rot = run.rotation || 0;
  const cos = Math.cos(rot);
  const sin = Math.sin(rot);
  const dx = wx - run.centerWorld[0];
  const dz = wz - run.centerWorld[2];
  return [dx * cos - dz * sin, dx * sin + dz * cos];
}

/**
 * Obtiene el centro mundial [wx, wy, wz] del tablero principal de una cubierta auxiliar resuelta.
 */
export function getAuxCountertopMainSlabWorldCenter(
  resolved: ResolvedAuxiliaryCountertop
): [number, number, number] {
  const mainSlab = resolved.slabs[0];
  if (!mainSlab) {
    return [resolved.groupPosition[0], resolved.item.heightCm || 75, resolved.groupPosition[2]];
  }
  const [wx, wz] = runLocalToWorldXZ(resolved.run, mainSlab.center[0], mainSlab.center[2]);
  return [wx, mainSlab.center[1], wz];
}

export interface AuxCountertopDragSnapResult {
  targetRunId: string;
  attachSide: AuxiliaryAttachSide;
  wrapFace: 'back';
  alignMode: AuxiliaryAlignMode;
  offsetAlongFaceCm: number;
}

function pointToSegmentDist(
  px: number,
  pz: number,
  x1: number,
  z1: number,
  x2: number,
  z2: number
): number {
  const dx = x2 - x1;
  const dz = z2 - z1;
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 1e-6) return Math.hypot(px - x1, pz - z1);
  const t = clamp(((px - x1) * dx + (pz - z1) * dz) / lenSq, 0, 1);
  return Math.hypot(px - (x1 + t * dx), pz - (z1 + t * dz));
}

/**
 * Resuelve el anclaje (corrida, costado y desplazamiento continuo a lo largo de la cara)
 * al arrastrar una cubierta auxiliar en el visor 3D.
 * - Nunca adhiere sobre la cara frontal (+Z) para no tapar puertas ni frentes de cajón.
 * - En modo 'straight': permite deslizar a lo largo del costado/respaldo con imán al centro exacto (0).
 * - En modo 'l_shape': acopla a esquina izquierda o derecha envolviendo siempre la cara trasera.
 */
export function resolveAuxCountertopDragTarget(
  targetWorldXZ: [number, number],
  item: AuxiliaryCountertopItem,
  runs: ContinuousRunInfo[],
  islandBackConfig?: IslandBackConfig,
  countertopConfig?: CountertopConfig,
  stoneThicknessCm = 2.0
): AuxCountertopDragSnapResult | null {
  if (!runs || runs.length === 0) return null;

  const [wx, wz] = targetWorldXZ;
  const widthCm = clamp(item.widthCm || 90, 35, AUX_MAX_PANEL_WIDTH_CM);
  const currentRunId =
    (item.targetRunId && runs.some((r) => r.id === item.targetRunId)
      ? item.targetRunId
      : runs[0].id);

  if (item.shape === 'l_shape') {
    let bestRun = runs[0];
    let bestSide: AuxiliaryAttachSide = item.attachSide === 'right' ? 'right' : 'left';
    let bestScore = Infinity;

    for (const run of runs) {
      const faces = getRunExteriorFaces(run, islandBackConfig, countertopConfig, stoneThicknessCm);
      const [lx, lz] = worldToRunLocalXZ(run, wx, wz);

      const distToBox = Math.hypot(
        Math.max(0, faces.leftFaceX - lx, lx - faces.rightFaceX),
        Math.max(0, faces.backFaceZ - lz, lz - faces.frontFaceZ)
      );

      let side: AuxiliaryAttachSide = lx < 0 ? 'left' : 'right';
      if (run.id === currentRunId && Math.abs(lx) < 6) {
        side = item.attachSide === 'right' ? 'right' : 'left';
      }

      const hysteresis = run.id === currentRunId ? -6 : 0;
      const score = distToBox + hysteresis;
      if (score < bestScore) {
        bestScore = score;
        bestRun = run;
        bestSide = side;
      }
    }

    return {
      targetRunId: bestRun.id,
      attachSide: bestSide,
      wrapFace: 'back',
      alignMode: 'center',
      offsetAlongFaceCm: 0,
    };
  }

  // Modo 'straight': evaluar costados izquierdo, derecho y cara trasera (jamás cara frontal +Z)
  let bestCandidate: {
    run: ContinuousRunInfo;
    side: AuxiliaryAttachSide;
    lx: number;
    lz: number;
    faces: ReturnType<typeof getRunExteriorFaces>;
    score: number;
  } | null = null;

  for (const run of runs) {
    const faces = getRunExteriorFaces(run, islandBackConfig, countertopConfig, stoneThicknessCm);
    const [lx, lz] = worldToRunLocalXZ(run, wx, wz);

    const sides: AuxiliaryAttachSide[] = ['left', 'right'];
    // Cara trasera siempre habilitada en islas; en muebles base solo si el puntero está claramente detrás
    if (faces.isIsland || lz < faces.backFaceZ - 14) {
      sides.push('back');
    }

    for (const side of sides) {
      let segDist = Infinity;
      let outsideHalfSpace = false;

      if (side === 'left') {
        segDist = pointToSegmentDist(
          lx,
          lz,
          faces.leftFaceX,
          faces.backFaceZ,
          faces.leftFaceX,
          faces.frontFaceZ
        );
        outsideHalfSpace = lx <= faces.leftFaceX;
      } else if (side === 'right') {
        segDist = pointToSegmentDist(
          lx,
          lz,
          faces.rightFaceX,
          faces.backFaceZ,
          faces.rightFaceX,
          faces.frontFaceZ
        );
        outsideHalfSpace = lx >= faces.rightFaceX;
      } else {
        segDist = pointToSegmentDist(
          lx,
          lz,
          faces.leftFaceX,
          faces.backFaceZ,
          faces.rightFaceX,
          faces.backFaceZ
        );
        outsideHalfSpace = lz <= faces.backFaceZ;
      }

      const halfSpacePenalty = outsideHalfSpace ? 0 : 14;
      const currentBonus =
        run.id === currentRunId && side === item.attachSide ? -8 : run.id === currentRunId ? -2 : 0;
      const score = segDist + halfSpacePenalty + currentBonus;

      if (!bestCandidate || score < bestCandidate.score) {
        bestCandidate = { run, side, lx, lz, faces, score };
      }
    }
  }

  if (!bestCandidate) return null;

  const { run, side, lx, lz, faces } = bestCandidate;
  const centerSnapThreshold = 6;
  const edgeSnapThreshold = 4;

  const bounds =
    side === 'back'
      ? resolveStraightOffsetBounds(
          faces.leftFaceX,
          faces.rightFaceX,
          clamp(widthCm, 40, AUX_MAX_PANEL_LENGTH_CM)
        )
      : resolveStraightOffsetBounds(faces.backFaceZ, faces.frontFaceZ, widthCm);

  const rawCoord = side === 'back' ? lx : lz;
  const rawOffset = clamp(rawCoord - bounds.mid, bounds.minOffset, bounds.maxOffset);

  let finalOffset = Math.round(rawOffset);
  let alignMode: AuxiliaryAlignMode = 'center';

  if (Math.abs(rawOffset) <= centerSnapThreshold) {
    finalOffset = 0;
    alignMode = 'center';
  } else if (Math.abs(rawOffset - bounds.flushMinOffset) <= edgeSnapThreshold) {
    finalOffset = Math.round(bounds.flushMinOffset * 10) / 10;
    alignMode = 'flush_back';
  } else if (Math.abs(rawOffset - bounds.flushMaxOffset) <= edgeSnapThreshold) {
    finalOffset = Math.round(bounds.flushMaxOffset * 10) / 10;
    alignMode = 'flush_front';
  }

  return {
    targetRunId: run.id,
    attachSide: side,
    wrapFace: 'back',
    alignMode,
    offsetAlongFaceCm: finalOffset,
  };
}
