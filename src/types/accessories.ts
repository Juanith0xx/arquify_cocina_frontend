import type { CabinetType } from '../store/kitchenStore';

export type CabinetAccessoryId = 'dph_trash_bin_40l';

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
  recommendedMinOuterWidthMm: number;
  /** Al activarse, limpia las repisas interiores a 0 para evitar colisión física */
  clearsInteriorShelves: boolean;
  /** Clave en openElements para animar/extraer el accesorio en 3D */
  openElementKey?: string;
  /** Etiqueta para el control de apertura/extracción en Modo Individual */
  openElementLabel?: string;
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
  const bodyHCm = Math.max(0, hCm - (isBaseOrIsland ? legsHeightCm : 0));

  // Luz interior real descontando laterales, puerta frontal + trasera y piso
  const innerWidthMm = Math.max(0, Math.round((wCm - thicknessCm * 2) * 10));
  const backAllowanceCm = cab.backThickness ? cab.backThickness / 10 : 1.8;
  const innerDepthMm = Math.max(0, Math.round((dCm - thicknessCm - backAllowanceCm) * 10));
  const innerHeightMm = Math.max(0, Math.round((bodyHCm - thicknessCm * 2) * 10));

  const issues: string[] = [];
  if (innerWidthMm < spec.minInnerWidthMm) {
    issues.push(
      `Ancho interior ${innerWidthMm} mm < mínimo ${spec.minInnerWidthMm} mm (módulo ≥ ${spec.recommendedMinOuterWidthMm} mm)`
    );
  }
  if (innerDepthMm < spec.minInnerDepthMm) {
    issues.push(`Fondo interior ${innerDepthMm} mm < mínimo ${spec.minInnerDepthMm} mm`);
  }
  if (innerHeightMm < spec.minInnerHeightMm) {
    issues.push(`Altura interior ${innerHeightMm} mm < mínimo ${spec.minInnerHeightMm} mm`);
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
