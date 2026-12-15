import type { CabinetType } from '../store/kitchenStore';

export type CabinetAccessoryId =
  | 'dph_trash_bin_40l'
  | 'dph_corner_carousel_270'
  | 'dph_corner_carousel_270_chrome';

export interface CabinetAccessoryFloorDrillingSpec {
  /** Distancia desde el costado opuesto a las bisagras hasta el primer riel (mm) */
  offsetFromOppositeHingeMm: number;
  /** Espaciado L desde el eje central del basurero hacia cada riel (mm) -> distancia entre rieles = 2 * L */
  holeSpacingLMm: number;
  /** Línea a desde el borde frontal del piso (mm) */
  lineAMm: number;
  /** Línea b desde el borde frontal del piso (mm) */
  lineBMm: number;
  /** Especificación de tornillo de fijación según ficha técnica */
  screwSpec: string;
  /** Diámetro de perforación piloto CNC (mm) */
  pilotDiameterMm: number;
  /** Profundidad de perforación piloto CNC (mm) */
  pilotDepthMm: number;
}

export interface CabinetAccessorySpec {
  id: CabinetAccessoryId;
  supplyId: string;
  sku: string;
  name: string;
  shortLabel: string;
  description: string;
  supplier: string;
  priceClp: number;
  categoryLabel: string;
  compatibleCabinetTypes: Array<'base' | 'wall' | 'tall' | 'island' | 'closet'>;
  compatibleVariants: string[];
  dimensionsMm: {
    width: number;
    depth: number;
    height: number;
  };
  minInnerWidthMm: number;
  minInnerDepthMm: number;
  minInnerHeightMm: number;
  /** Altura interior máxima admitida (ej. eje telescópico regulable 560–790 mm) */
  maxInnerHeightMm?: number;
  recommendedMinOuterWidthMm: number;
  /** Profundidad total exterior mínima del módulo (ej. 800 mm en esquinero en L) */
  recommendedMinOuterDepthMm?: number;
  /** Profundidad mínima de cada brazo colindante en módulos esquineros en L (ej. 500 mm) */
  recommendedMinArmDepthMm?: number;
  /** Altura mínima recomendada del casco sin patas (ej. 600 mm en ficha técnica) */
  recommendedMinCarcassHeightMm?: number;
  /** Grupo de exclusión mutua: impide instalar dos mecanismos incompatibles a la vez */
  exclusiveGroup?: string;
  /** Al activarse, limpia las repisas interiores a 0 para evitar colisión física */
  clearsInteriorShelves: boolean;
  /** Clave en openElements para animar/extraer el accesorio en 3D */
  openElementKey?: string;
  /** Etiqueta para el control de apertura/extracción en Modo Individual */
  openElementLabel?: string;
  /** Etiquetas personalizadas del botón de prueba 3D en la tarjeta del accesorio */
  openActionLabels?: {
    open: string;
    close: string;
  };
  /** Mensaje cuando las medidas cumplen la ficha técnica */
  compatibleMessage?: string;
  /** Viñetas técnicas mostradas cuando el accesorio está instalado */
  installedSummaryLines?: string[];
  /** Muestra tarjeta compacta en el menú de accesorios (solo nombre, acción y control 3D) */
  compactCard?: boolean;
  /** Patrón de perforaciones CNC en el piso del módulo (ficha técnica Hinge Door Type) */
  cncFloorDrilling?: CabinetAccessoryFloorDrillingSpec;
}

export const CABINET_ACCESSORY_CATALOG: CabinetAccessorySpec[] = [
  {
    id: 'dph_trash_bin_40l',
    supplyId: 'dph-basurero-40l-db20as',
    sku: 'DB20AS',
    name: 'Basurero Reciclaje 2 Contenedores Extraíbles (40 Litros)',
    shortLabel: 'Basurero Extraíble 40L (2×20L)',
    description:
      'Basurero reciclaje doble (2 contenedores de 20L) con correderas telescópicas y fijación a piso para puerta batiente con bisagras (módulo ≥ 400 mm).',
    supplier: 'DPH',
    priceClp: 53900,
    categoryLabel: 'Basureros y Reciclaje',
    compatibleCabinetTypes: ['base'],
    compatibleVariants: ['1_door'],
    dimensionsMm: {
      width: 335,
      depth: 480,
      height: 420,
    },
    minInnerWidthMm: 335,
    minInnerDepthMm: 480,
    minInnerHeightMm: 420,
    recommendedMinOuterWidthMm: 400,
    clearsInteriorShelves: true,
    openElementKey: 'acc-trash-bin-40l',
    openElementLabel: 'Basurero Extraíble 40L',
    cncFloorDrilling: {
      offsetFromOppositeHingeMm: 59,
      holeSpacingLMm: 110,
      lineAMm: 103,
      lineBMm: 350,
      screwSpec: 'M4×25 (6 unid.)',
      pilotDiameterMm: 3,
      pilotDepthMm: 10,
    },
  },
  {
    id: 'dph_corner_carousel_270',
    supplyId: 'dph-rotonda-esquinera-270-antracita',
    sku: 'ROT270-ANT',
    name: 'Rotonda Esquinera Antracita 270° (2 Bandejas Giratorias)',
    shortLabel: 'Rotonda Esquinera 270° Antracita',
    description:
      'Rotonda esquinera giratoria de 270° para muebles bajos en L con eje central regulable (560–790 mm) y 2 bandejas independientes en acero y MDF antracita (hasta 12 kg por bandeja, reversible).',
    supplier: 'DPH',
    priceClp: 76950,
    categoryLabel: 'Accesorios Esquineros',
    compatibleCabinetTypes: ['base'],
    compatibleVariants: ['corner_l', 'base_corner_l'],
    dimensionsMm: {
      width: 710,
      depth: 500,
      height: 560,
    },
    minInnerWidthMm: 710,
    minInnerDepthMm: 710,
    minInnerHeightMm: 560,
    maxInnerHeightMm: 790,
    recommendedMinOuterWidthMm: 800,
    recommendedMinOuterDepthMm: 800,
    recommendedMinArmDepthMm: 500,
    recommendedMinCarcassHeightMm: 600,
    exclusiveGroup: 'corner_l_mechanism',
    clearsInteriorShelves: true,
    openElementKey: 'acc-corner-carousel-270',
    openElementLabel: 'Rotonda Esquinera 270°',
    openActionLabels: {
      open: 'Rotar Rotonda 270° en 3D',
      close: 'Volver Rotonda a Posición',
    },
    compatibleMessage: 'Dimensiones del esquinero en L compatibles con ficha técnica DPH (270°).',
    installedSummaryLines: [
      'Repisa interior en L omitida del 3D y del despiece (BOM).',
      'Eje central telescópico regulable 560–790 mm · 2 bandejas antracita (12 kg c/u) · reversible.',
    ],
    compactCard: true,
  },
  {
    id: 'dph_corner_carousel_270_chrome',
    supplyId: 'dph-rotonda-esquinera-270-cromada',
    sku: 'ROT270-CRO',
    name: 'Rotonda Esquinera Cromada 270° (2 Bandejas Giratorias)',
    shortLabel: 'Rotonda Esquinera 270° Cromada',
    description:
      'Rotonda esquinera giratoria de 270° para muebles bajos en L con eje central regulable (560–790 mm) y 2 bandejas independientes en acero cromado (Ø 710 mm, hasta 12 kg por bandeja, reversible).',
    supplier: 'DPH',
    priceClp: 38600,
    categoryLabel: 'Accesorios Esquineros',
    compatibleCabinetTypes: ['base'],
    compatibleVariants: ['corner_l', 'base_corner_l'],
    dimensionsMm: {
      width: 710,
      depth: 500,
      height: 560,
    },
    minInnerWidthMm: 710,
    minInnerDepthMm: 710,
    minInnerHeightMm: 560,
    maxInnerHeightMm: 790,
    recommendedMinOuterWidthMm: 800,
    recommendedMinOuterDepthMm: 800,
    recommendedMinArmDepthMm: 500,
    recommendedMinCarcassHeightMm: 600,
    exclusiveGroup: 'corner_l_mechanism',
    clearsInteriorShelves: true,
    openElementKey: 'acc-corner-carousel-270-chrome',
    openElementLabel: 'Rotonda Esquinera 270° Cromada',
    openActionLabels: {
      open: 'Rotar Rotonda 270° en 3D',
      close: 'Volver Rotonda a Posición',
    },
    compatibleMessage: 'Dimensiones del esquinero en L compatibles con ficha técnica DPH (270°).',
    installedSummaryLines: [
      'Repisa interior en L omitida del 3D y del despiece (BOM).',
      'Eje central telescópico regulable 560–790 mm · 2 bandejas acero cromado (12 kg c/u) · reversible.',
    ],
    compactCard: true,
  },
];

export function getAccessorySpecById(id: string): CabinetAccessorySpec | undefined {
  return CABINET_ACCESSORY_CATALOG.find((item) => item.id === id);
}

export function getResolvedVariantForAccessories(cab: Partial<CabinetType>): string {
  return cab.variant || ((cab.width || 0) > 60 ? '2_doors' : '1_door');
}

export function getCompatibleAccessoriesForCabinet(cab: Partial<CabinetType>): CabinetAccessorySpec[] {
  if (!cab.type || cab.type === 'decoration' || cab.variant?.startsWith('deco_')) return [];
  const variant = getResolvedVariantForAccessories(cab);
  return CABINET_ACCESSORY_CATALOG.filter(
    (acc) =>
      acc.compatibleCabinetTypes.includes(cab.type as any) &&
      acc.compatibleVariants.includes(variant)
  );
}

export function hasCabinetAccessory(cab: Partial<CabinetType> | undefined, accessoryId: CabinetAccessoryId): boolean {
  if (!cab || !Array.isArray(cab.accessories)) return false;
  return cab.accessories.includes(accessoryId);
}

export interface AccessoryFitValidation {
  fits: boolean;
  innerWidthMm: number;
  innerDepthMm: number;
  innerHeightMm: number;
  issues: string[];
}

export interface AccessoryDimensionBoundsMm {
  minWidthMm?: number;
  minWidthSpec?: CabinetAccessorySpec;
  minDepthMm?: number;
  minDepthSpec?: CabinetAccessorySpec;
  minLeftArmDepthMm?: number;
  minLeftArmDepthSpec?: CabinetAccessorySpec;
  minRightArmDepthMm?: number;
  minRightArmDepthSpec?: CabinetAccessorySpec;
  minHeightMm?: number;
  minHeightSpec?: CabinetAccessorySpec;
  maxHeightMm?: number;
  maxHeightSpec?: CabinetAccessorySpec;
}

export function getAccessoryDimensionBoundsMm(
  cab: Partial<CabinetType> | undefined,
  thicknessMm = 18,
  socleHeightMm = 100
): AccessoryDimensionBoundsMm {
  if (!cab || !Array.isArray(cab.accessories) || cab.accessories.length === 0) {
    return {};
  }
  const isBaseOrIsland = cab.type === 'base' || cab.type === 'island';
  const legsMm = isBaseOrIsland ? socleHeightMm : 0;
  const bounds: AccessoryDimensionBoundsMm = {};

  cab.accessories.forEach((accId) => {
    const spec = getAccessorySpecById(accId);
    if (!spec) return;

    const reqMinWidthMm = Math.max(
      spec.recommendedMinOuterWidthMm,
      spec.minInnerWidthMm + thicknessMm * 2
    );
    if (bounds.minWidthMm === undefined || reqMinWidthMm > bounds.minWidthMm) {
      bounds.minWidthMm = reqMinWidthMm;
      bounds.minWidthSpec = spec;
    }

    if (spec.recommendedMinOuterDepthMm !== undefined) {
      const reqMinDepthMm = Math.max(
        spec.recommendedMinOuterDepthMm,
        spec.minInnerDepthMm + thicknessMm * 2
      );
      if (bounds.minDepthMm === undefined || reqMinDepthMm > bounds.minDepthMm) {
        bounds.minDepthMm = reqMinDepthMm;
        bounds.minDepthSpec = spec;
      }
    }

    if (spec.recommendedMinArmDepthMm !== undefined) {
      const reqArmMm = spec.recommendedMinArmDepthMm;
      if (bounds.minLeftArmDepthMm === undefined || reqArmMm > bounds.minLeftArmDepthMm) {
        bounds.minLeftArmDepthMm = reqArmMm;
        bounds.minLeftArmDepthSpec = spec;
      }
      if (bounds.minRightArmDepthMm === undefined || reqArmMm > bounds.minRightArmDepthMm) {
        bounds.minRightArmDepthMm = reqArmMm;
        bounds.minRightArmDepthSpec = spec;
      }
    }

    const reqMinCarcassMm = Math.max(
      spec.recommendedMinCarcassHeightMm || 0,
      spec.minInnerHeightMm + thicknessMm * 2
    );
    const reqMinHeightMm = reqMinCarcassMm + legsMm;
    if (bounds.minHeightMm === undefined || reqMinHeightMm > bounds.minHeightMm) {
      bounds.minHeightMm = reqMinHeightMm;
      bounds.minHeightSpec = spec;
    }

    if (spec.maxInnerHeightMm !== undefined) {
      const reqMaxHeightMm = spec.maxInnerHeightMm + thicknessMm * 2 + legsMm;
      if (bounds.maxHeightMm === undefined || reqMaxHeightMm < bounds.maxHeightMm) {
        bounds.maxHeightMm = reqMaxHeightMm;
        bounds.maxHeightSpec = spec;
      }
    }
  });

  return bounds;
}

export function validateAccessoryFitForCabinet(
  spec: CabinetAccessorySpec,
  cab: Partial<CabinetType>,
  thicknessCm = 1.8,
  legsHeightCm = 10
): AccessoryFitValidation {
  const wCm = Number(cab.width) || 0;
  const hCm = Number(cab.height) || 0;
  const dCm = Number(cab.depth) || 0;
  const isBaseOrIsland = cab.type === 'base' || cab.type === 'island';
  const isCornerL = cab.variant === 'corner_l' || cab.variant === 'base_corner_l';
  const bodyHCm = Math.max(0, hCm - (isBaseOrIsland ? legsHeightCm : 0));

  // Luz interior real descontando laterales, puerta frontal + trasera y piso
  const outerWidthMm = Math.round(wCm * 10);
  const outerDepthMm = Math.round(dCm * 10);
  const carcassHeightMm = Math.round(bodyHCm * 10);
  const innerWidthMm = Math.max(0, Math.round((wCm - thicknessCm * 2) * 10));
  const backAllowanceCm = cab.backThickness ? cab.backThickness / 10 : 1.8;
  const innerDepthMm = isCornerL
    ? Math.max(0, Math.round((dCm - thicknessCm * 2) * 10))
    : Math.max(0, Math.round((dCm - thicknessCm - backAllowanceCm) * 10));
  const innerHeightMm = Math.max(0, Math.round((bodyHCm - thicknessCm * 2) * 10));

  const issues: string[] = [];
  if (outerWidthMm < spec.recommendedMinOuterWidthMm || innerWidthMm < spec.minInnerWidthMm) {
    issues.push(
      isCornerL
        ? `Largo muro fondo ${outerWidthMm} mm < mínimo ${spec.recommendedMinOuterWidthMm} mm`
        : `Ancho interior ${innerWidthMm} mm < mínimo ${spec.minInnerWidthMm} mm (módulo ≥ ${spec.recommendedMinOuterWidthMm} mm)`
    );
  }
  if (spec.recommendedMinOuterDepthMm !== undefined && outerDepthMm < spec.recommendedMinOuterDepthMm) {
    issues.push(
      `Largo muro izquierdo ${outerDepthMm} mm < mínimo ${spec.recommendedMinOuterDepthMm} mm`
    );
  } else if (innerDepthMm < spec.minInnerDepthMm) {
    issues.push(`Fondo interior ${innerDepthMm} mm < mínimo ${spec.minInnerDepthMm} mm`);
  }
  if (isCornerL && spec.recommendedMinArmDepthMm !== undefined) {
    const leftArmMm = Math.round(((cab.cornerLeftDepth && cab.cornerLeftDepth > 0 ? cab.cornerLeftDepth : 60)) * 10);
    const rightArmMm = Math.round(((cab.cornerRightDepth && cab.cornerRightDepth > 0 ? cab.cornerRightDepth : 60)) * 10);
    if (leftArmMm < spec.recommendedMinArmDepthMm) {
      issues.push(
        `Profundidad brazo izquierdo ${leftArmMm} mm < mínimo ${spec.recommendedMinArmDepthMm} mm`
      );
    }
    if (rightArmMm < spec.recommendedMinArmDepthMm) {
      issues.push(
        `Profundidad brazo derecho ${rightArmMm} mm < mínimo ${spec.recommendedMinArmDepthMm} mm`
      );
    }
  }
  if (spec.recommendedMinCarcassHeightMm !== undefined && carcassHeightMm < spec.recommendedMinCarcassHeightMm) {
    issues.push(
      `Alto de casco ${carcassHeightMm} mm < mínimo recomendado ${spec.recommendedMinCarcassHeightMm} mm`
    );
  } else if (innerHeightMm < spec.minInnerHeightMm) {
    issues.push(`Altura interior ${innerHeightMm} mm < mínimo ${spec.minInnerHeightMm} mm`);
  }
  if (spec.maxInnerHeightMm !== undefined && innerHeightMm > spec.maxInnerHeightMm) {
    issues.push(
      `Altura interior ${innerHeightMm} mm > máximo eje central ${spec.maxInnerHeightMm} mm`
    );
  }

  return {
    fits: issues.length === 0,
    innerWidthMm,
    innerDepthMm,
    innerHeightMm,
    issues,
  };
}

export interface FloorDrillPointMm {
  x: number;
  y: number;
  railTag: 'ext' | 'int';
  rowTag: 'a' | 'mid' | 'b';
}

/**
 * Calcula las 6 perforaciones CNC sobre la cara superior (face_A) del Piso del módulo
 * según ficha técnica de instalación DPH DB20AS (Hinge Door Type, módulo 400mm/16"):
 * - Eje X (profundidad del piso): x = 0 es borde trasero, x = floorDepthMm es borde frontal.
 *   Línea a = 103 mm desde el frente; Línea b = 350 mm desde el frente; intermedia = 226.5 mm.
 * - Eje Y (ancho interior del piso): y = 0 es costado izquierdo, y = innerWidthMm es costado derecho.
 *   Medido desde el costado opuesto a las bisagras: riel 1 a 59 mm y riel 2 a 59 + 2*L (279 mm).
 */
export function computeAccessoryFloorDrillsMm(
  spec: CabinetAccessorySpec,
  floorDepthMm: number,
  innerWidthMm: number,
  hingeSide: 'left' | 'right' = 'left'
): FloorDrillPointMm[] {
  const cfg = spec.cncFloorDrilling;
  if (!cfg) return [];

  const xA = Number((floorDepthMm - cfg.lineAMm).toFixed(1));
  const xB = Number((floorDepthMm - cfg.lineBMm).toFixed(1));
  const xMid = Number(((xA + xB) / 2).toFixed(1));

  const rail1Offset = cfg.offsetFromOppositeHingeMm;
  const rail2Offset = cfg.offsetFromOppositeHingeMm + cfg.holeSpacingLMm * 2;

  // Bisagra izquierda -> lado opuesto es derecho (y = innerWidthMm)
  // Bisagra derecha -> lado opuesto es izquierdo (y = 0)
  const yRailExt =
    hingeSide === 'right'
      ? Number(rail1Offset.toFixed(1))
      : Number((innerWidthMm - rail1Offset).toFixed(1));
  const yRailInt =
    hingeSide === 'right'
      ? Number(rail2Offset.toFixed(1))
      : Number((innerWidthMm - rail2Offset).toFixed(1));

  const rows: Array<{ x: number; rowTag: 'a' | 'mid' | 'b' }> = [
    { x: xA, rowTag: 'a' },
    { x: xMid, rowTag: 'mid' },
    { x: xB, rowTag: 'b' },
  ];
  const rails: Array<{ y: number; railTag: 'ext' | 'int' }> = [
    { y: yRailExt, railTag: 'ext' },
    { y: yRailInt, railTag: 'int' },
  ];

  const points: FloorDrillPointMm[] = [];
  rails.forEach((rail) => {
    rows.forEach((row) => {
      if (row.x > 4 && row.x < floorDepthMm - 4 && rail.y > 4 && rail.y < innerWidthMm - 4) {
        points.push({
          x: row.x,
          y: rail.y,
          railTag: rail.railTag,
          rowTag: row.rowTag,
        });
      }
    });
  });

  return points;
}
