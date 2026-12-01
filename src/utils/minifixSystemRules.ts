/**
 * Especificación técnica del sistema de ensamble Häfele Minifix® 15 + C100 y Tarugos Ø8×30mm.
 *
 * Basado en fichas oficiales Häfele y criterios de distribución `Minifix_-_tarugos.dxf`:
 * - Caja excéntrica sin reborde: Häfele Minifix® 15, Art. 262.26.132 (Ø15 mm, D = 12 mm, A = 7.5 mm)
 * - Perno expansible sin herramientas: Häfele Minifix® C100, Art. 262.09.202 (Ø8 mm, L = 11.5 mm, B = 24 mm)
 * - Tapa embellecedora: Häfele Minifix® 15 sin reborde SW4, Art. 262.24.751 (cabeza Ø17×1 mm, vástago Ø4×3 mm)
 * - Tarugo de madera hermanado: Ø8 × 30 mm a paso Sistema 32 mm (32 mm entre centros)
 *
 * Criterio Opción 2A: se usa el mismo SKU de caja 262.26.132 (A = 7.5 mm, D = 12 mm) tanto para
 * melamina de 15 mm como de 18 mm, alineando el eje del perno/tarugo en el panel receptor a A = 7.5 mm
 * desde la cara que aloja la caja.
 */

export const HAFELE_MINIFIX_SPEC = {
  housing: {
    articleNo: '262.26.132',
    name: 'Caja Excéntrica Häfele Minifix 15 (262.26.132)',
    diameterMm: 15,
    depthMm: 12, // D = 12 mm (tablero >= 15 mm)
    axisOffsetAMm: 7.5, // dim. A = 7.5 mm desde cara de caja (Opción 2A: 15 mm y 18 mm)
    drillingDistanceBMm: 24, // B = 24 mm desde el canto al centro de la caja Ø15 mm
    edgeBoltDiameterMm: 8, // Perforación horizontal de paso de perno en canto
    edgeBoltDepthMm: 32, // Penetración canto hasta cruzar el centro de caja (24 + 7.5 = 31.5 mm)
  },
  bolt: {
    articleNo: '262.09.202',
    name: 'Perno Expansible Häfele Minifix C100 (262.09.202)',
    diameterMm: 8,
    threadLengthMm: 11.5, // L = 11.5 mm
    faceDrillDepthMm: 12, // Profundidad de taladro en cara receptora (>= 11.5 mm, seguro en 15 mm)
  },
  coverCap: {
    articleNo: '262.24.751',
    name: 'Tapa Embellecedora Häfele Minifix 15 SW4 (262.24.751)',
    headDiameterMm: 17,
    headHeightMm: 1,
    shaftDiameterMm: 4,
    shaftHeightMm: 3,
  },
  dowel: {
    name: 'Tarugo de Madera Ø8x30mm',
    diameterMm: 8,
    lengthMm: 30,
    edgeDrillDepthMm: 20, // Profundidad en canto de pieza ensamblada
    faceDrillDepthMm: 12, // Profundidad en cara receptora (20 + 12 = 32 mm -> 2 mm holgura cola)
    system32StepMm: 32, // Separación hermanada respecto al Minifix
  },
  layout: {
    cornerOuterMm: 64,
    cornerInnerMm: 96, // 64 + 32
    narrowOuterMm: 32,
    narrowInnerMm: 64,
    maxIntermediateSpanMm: 600,
  },
} as const;

export type EdgeCornerOrder = 'dowel_outer' | 'minifix_outer';

export interface EdgeFastenerPoint {
  kind: 'minifix' | 'dowel';
  /** Coordenada en mm a lo largo del borde (0 .. edgeLengthMm) */
  positionMm: number;
  /** True cuando el tarugo es intermedio solo (sin Minifix hermanado) */
  standalone?: boolean;
}

export interface EdgeMinifixLayout {
  edgeLengthMm: number;
  points: EdgeFastenerPoint[];
  minifixCount: number;
  dowelCount: number;
  standaloneDowelCount: number;
}

/**
 * Calcula las posiciones exactas de Minifix y Tarugos a lo largo de un canto de largo `edgeLengthMm`,
 * siguiendo la matriz `Minifix_-_tarugos.dxf`:
 *
 * - L <= 160 mm (barras de refuerzo/amarre de 100 mm): 1 par centrado (34 mm / 66 mm para 100 mm)
 * - 161..279 mm (módulos muy angostos): resguardo sin colisión (1 par centrado si < 200; 2 pares a 32/64 si >= 200)
 * - 280..600 mm: 2 pares en extremos (64 / 96 mm)
 * - 601..800 mm: 2 pares en extremos + 1 tarugo solo al centro (L / 2)
 * - 801..1000 mm: 3 pares (2 extremos + 1 par centrado)
 * - 1001..2000 mm: 4 pares (2 extremos + 2 pares intermedios equidistantes)
 * - 2001..2500 mm: 5 pares (2 extremos + 3 pares intermedios equidistantes)
 * - > 2500 mm: extensión paramétrica manteniendo vanos <= 600 mm
 */
export function computeEdgeMinifixLayout(
  edgeLengthMm: number,
  cornerOrder: EdgeCornerOrder = 'dowel_outer'
): EdgeMinifixLayout {
  const L = Math.round(edgeLengthMm);
  const step = HAFELE_MINIFIX_SPEC.dowel.system32StepMm;
  const points: EdgeFastenerPoint[] = [];

  const pushPair = (minifixPos: number, dowelPos: number) => {
    points.push({ kind: 'minifix', positionMm: Math.round(minifixPos) });
    points.push({ kind: 'dowel', positionMm: Math.round(dowelPos), standalone: false });
  };

  if (L < 40) {
    return { edgeLengthMm: L, points, minifixCount: 0, dowelCount: 0, standaloneDowelCount: 0 };
  }

  // Barras angostas (ej. Barras de Refuerzo Traseras y Barra Frontal Superior de 100 mm)
  if (L < 80) {
    points.push({ kind: 'minifix', positionMm: Math.round(L / 2) });
  } else if (L < 200) {
    // 1 par centrado separado 32 mm (para L = 100 mm -> 34 mm y 66 mm)
    const p1 = Math.round(L / 2 - step / 2);
    const p2 = p1 + step;
    if (cornerOrder === 'minifix_outer') {
      pushPair(p1, p2);
    } else {
      pushPair(p2, p1);
    }
  } else {
    const useNarrowMargins = L < 280;
    const outer = useNarrowMargins
      ? HAFELE_MINIFIX_SPEC.layout.narrowOuterMm
      : HAFELE_MINIFIX_SPEC.layout.cornerOuterMm;
    const inner = useNarrowMargins
      ? HAFELE_MINIFIX_SPEC.layout.narrowInnerMm
      : HAFELE_MINIFIX_SPEC.layout.cornerInnerMm;

    // Par extremo inicial (simétrico al extremo final)
    if (cornerOrder === 'dowel_outer') {
      // Bordes horizontales (ancho): Tarugo a 64, Minifix a 96 | Extremo opuesto: Minifix a L-96, Tarugo a L-64
      pushPair(inner, outer);
      pushPair(L - inner, L - outer);
    } else {
      // Bordes verticales (alto): Minifix a 64, Tarugo a 96 | Extremo opuesto espejado: Tarugo a L-96, Minifix a L-64
      pushPair(outer, inner);
      pushPair(L - outer, L - inner);
    }

    // Reglas intermedias según rango de medida
    if (L >= 601 && L <= 800) {
      // 1 tarugo solo al centro del vano
      points.push({ kind: 'dowel', positionMm: Math.round(L / 2), standalone: true });
    } else if (L >= 801) {
      let intermediatePairs = 1;
      if (L <= 1000) {
        intermediatePairs = 1;
      } else if (L <= 2000) {
        intermediatePairs = 2;
      } else if (L <= 2500) {
        intermediatePairs = 3;
      } else {
        intermediatePairs = Math.max(3, Math.ceil((L - inner * 2) / HAFELE_MINIFIX_SPEC.layout.maxIntermediateSpanMm) - 1);
      }

      const spanStart = inner;
      const spanEnd = L - inner;
      const spanLen = spanEnd - spanStart;
      const segments = intermediatePairs + 1;

      for (let i = 1; i <= intermediatePairs; i++) {
        const center = spanStart + (spanLen * i) / segments;
        const pLow = Math.round(center - step / 2);
        const pHigh = pLow + step;
        if (cornerOrder === 'dowel_outer') {
          pushPair(pHigh, pLow);
        } else {
          pushPair(pLow, pHigh);
        }
      }
    }
  }

  points.sort((a, b) => a.positionMm - b.positionMm);

  const minifixCount = points.filter(p => p.kind === 'minifix').length;
  const dowelCount = points.filter(p => p.kind === 'dowel').length;
  const standaloneDowelCount = points.filter(p => p.kind === 'dowel' && p.standalone).length;

  return {
    edgeLengthMm: L,
    points,
    minifixCount,
    dowelCount,
    standaloneDowelCount,
  };
}

export interface BackPanelMinifixSummary {
  left: EdgeMinifixLayout;
  right: EdgeMinifixLayout;
  bottom: EdgeMinifixLayout;
  top: EdgeMinifixLayout | null;
  totalMinifix: number;
  totalDowels: number;
  totalStandaloneDowels: number;
}

/**
 * Calcula el layout completo de fijaciones Minifix + Tarugos para una trasera de melamina (15 o 18 mm).
 *
 * @param widthMm Ancho interior de la trasera (unión con Piso y Techo)
 * @param heightMm Alto interior de la trasera (unión con Laterales izquierdo y derecho)
 * @param includeTopEdge True cuando el módulo tiene techo completo (wall, tall, closet o base con tapa completa)
 */
export function computeBackPanelMinifixLayout(
  widthMm: number,
  heightMm: number,
  includeTopEdge = true
): BackPanelMinifixSummary {
  const left = computeEdgeMinifixLayout(heightMm, 'minifix_outer');
  const right = computeEdgeMinifixLayout(heightMm, 'minifix_outer');
  const bottom = computeEdgeMinifixLayout(widthMm, 'dowel_outer');
  const top = includeTopEdge ? computeEdgeMinifixLayout(widthMm, 'dowel_outer') : null;

  const edges = [left, right, bottom, ...(top ? [top] : [])];
  const totalMinifix = edges.reduce((acc, e) => acc + e.minifixCount, 0);
  const totalDowels = edges.reduce((acc, e) => acc + e.dowelCount, 0);
  const totalStandaloneDowels = edges.reduce((acc, e) => acc + e.standaloneDowelCount, 0);

  return {
    left,
    right,
    bottom,
    top,
    totalMinifix,
    totalDowels,
    totalStandaloneDowels,
  };
}

/**
 * Calcula la coordenada X (mm desde el canto posterior de Laterales/Piso/Techo)
 * del eje de pernos y tarugos para la trasera de melamina 15/18 mm,
 * conservando exactamente el retranqueo estructural del casco (`carcassThicknessMm`, ej. 15 o 18 mm)
 * y la Opción 2A (`A = 7.5 mm` desde la cara interior `face_A` de la trasera).
 */
export function computeMelamineBackBoltAxisXMm(
  carcassThicknessMm: number,
  backThicknessMm: number
): number {
  const setbackMm = Math.round(carcassThicknessMm);
  const axisX = setbackMm + Math.round(backThicknessMm) - HAFELE_MINIFIX_SPEC.housing.axisOffsetAMm;
  return Number(axisX.toFixed(1));
}

/**
 * Calcula las posiciones verticales Y (mm desde la base del lateral, sin zócalo/patas)
 * de las Barras de Refuerzo Traseras cuando la trasera es Durolac 3 mm.
 * Coincide exactamente con la geometría 3D en `Cabinet.tsx`.
 */
export function computeDurolacBackRailCenterYsMm(
  cabType: 'base' | 'wall' | 'tall' | 'island' | 'decoration' | 'closet',
  variant: string | undefined,
  cabBodyHeightMm: number,
  carcassThicknessMm: number
): number[] {
  if (cabType === 'closet' || cabType === 'decoration') return [];
  const th = carcassThicknessMm;
  const halfRail = 50; // Barra de 100 mm de alto

  if (variant === 'wall_hood_new_flow') {
    return [
      Math.round(cabBodyHeightMm - th - halfRail),
      Math.round(176 + th + halfRail),
    ];
  }
  if (cabType === 'base' || cabType === 'island') {
    return [
      Math.round(cabBodyHeightMm - halfRail),
      Math.round(th + halfRail),
    ];
  }
  if (cabType === 'wall') {
    return [
      Math.round(cabBodyHeightMm - th - halfRail),
      Math.round(th + halfRail),
    ];
  }
  if (cabType === 'tall') {
    const topRail = Math.round(cabBodyHeightMm - th - halfRail);
    if (variant === 'tall_oven_vent') {
      const ys = [Math.round(th + halfRail), Math.round(700 - halfRail)];
      if (1680 + halfRail < topRail - halfRail) {
        ys.push(Math.round(1680 + halfRail));
      }
      ys.push(topRail);
      return ys;
    }
    if (cabBodyHeightMm < 1500) {
      return [
        Math.round(th + halfRail),
        Math.round(cabBodyHeightMm / 2),
        topRail,
      ];
    }
    return [
      Math.round(th + halfRail),
      Math.round(cabBodyHeightMm / 3),
      Math.round((cabBodyHeightMm * 2) / 3),
      topRail,
    ];
  }

  return [];
}

/**
 * Determina si un gabinete utiliza trasera de Durolac 3 mm (ranurada + barras de refuerzo traseras)
 * o trasera estructural de Melamina/HPL (15 o 18 mm con ensamble perimetral Minifix + Tarugos).
 */
export function isCabinetDurolacBack(cab?: {
  backMaterial?: string;
  backThickness?: number;
  backColor?: string;
}): boolean {
  if (!cab) return true;
  if (cab.backMaterial === 'durolac' || cab.backThickness === 3) return true;
  if (cab.backThickness && cab.backThickness >= 12) return false;
  if (cab.backMaterial === 'melamina' || cab.backMaterial === 'hpl') return false;
  return true;
}
