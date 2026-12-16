import type { CabinetType } from '../store/kitchenStore';

export type CabinetAccessoryId =
  | 'dph_trash_bin_40l'
  | 'dph_corner_carousel_270'
  | 'dph_corner_carousel_270_chrome'
  | 'starax_blind_corner_kidney_left'
  | 'starax_blind_corner_kidney_right';

export interface CabinetAccessoryBlindCornerDrillingSpec {
  /** Dirección de extracción de bandejas según ficha Starax ('left' = SOL, 'right' = SAĞ) */
  direction: 'left' | 'right';
  /** Distancia A desde el canto frontal del lateral lado puerta hasta el eje del riel A (mm) */
  railAOffsetFromFrontMm: number;
  /** Distancia B desde el canto de abertura del panel ciego hasta el eje del riel B (mm) */
  railBOffsetFromOpeningMm: number;
  /** Alturas de las 10 perforaciones del perfil acanalado A&B medidas desde el piso interior (mm) */
  railHoleHeightsMm: number[];
  /** Largo total del perfil vertical acanalado A&B (mm) */
  railHeightMm: number;
  /** Distancia de cazoletas de bisagra desde bordes superior e inferior de la puerta según diagrama A-5 (mm) */
  doorHingeOffsetMm: number;
  /** Diámetro de perforación piloto CNC (mm) */
  pilotDiameterMm: number;
  /** Profundidad de perforación piloto CNC (mm) */
  pilotDepthMm: number;
  /** Especificación descriptiva de fijación */
  screwSpec: string;
}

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
  /** Ancho nominal mínimo de puerta batiente C (ej. 450 mm en esquinero ciego Starax) */
  minDoorWidthMm?: number;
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
  /** Patrón de perforaciones CNC en lateral y panel ciego para mecanismo esquinero ciego (Starax A&B) */
  cncBlindCornerDrilling?: CabinetAccessoryBlindCornerDrillingSpec;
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
  {
    id: 'starax_blind_corner_kidney_left',
    supplyId: 'dph-rinon-esquinero-ciego-45-izq-antracita',
    sku: 'STX-RIN45-IZQ',
    name: 'Esquinero Extraíble Tipo Riñón Antracita Puerta 45 cm (Apertura Izquierda)',
    shortLabel: 'Riñón Extraíble 45 cm Izq. (Antracita)',
    description:
      'Esquinero ciego tipo riñón Starax color antracita (apertura izquierda, puerta ≥ 450 mm) con 2 bandejas independientes regulables en perfil acanalado, cierre suave y capacidad 20 kg por estante (850×475×600 mm).',
    supplier: 'DPH',
    priceClp: 179990,
    categoryLabel: 'Accesorios Esquineros',
    compatibleCabinetTypes: ['base'],
    compatibleVariants: ['corner_blind_right', 'corner_blind'],
    dimensionsMm: {
      width: 850,
      depth: 475,
      height: 600,
    },
    minInnerWidthMm: 864,
    minInnerDepthMm: 520,
    minInnerHeightMm: 600,
    recommendedMinOuterWidthMm: 900,
    minDoorWidthMm: 450,
    exclusiveGroup: 'corner_blind_mechanism',
    clearsInteriorShelves: true,
    openElementKey: 'acc-blind-corner-kidney-left',
    openElementLabel: 'Riñón Extraíble 45 cm Izq.',
    openActionLabels: {
      open: 'Extraer Riñón en 3D',
      close: 'Guardar Riñón en 3D',
    },
    compatibleMessage:
      'Dimensiones del esquinero ciego compatibles con ficha técnica Starax (puerta ≥ 450 mm, apertura izquierda).',
    installedSummaryLines: [
      'Repisa interior omitida del 3D y del despiece (BOM).',
      '2 bandejas riñón independientes antracita (20 kg c/u, cierre suave) · 20 perf. CNC rieles A (26 mm) y B (76 mm).',
    ],
    compactCard: true,
    cncBlindCornerDrilling: {
      direction: 'left',
      railAOffsetFromFrontMm: 26,
      railBOffsetFromOpeningMm: 76,
      railHoleHeightsMm: [32, 48, 110, 172, 234, 296, 358, 420, 482, 544],
      railHeightMm: 560,
      doorHingeOffsetMm: 80,
      pilotDiameterMm: 3,
      pilotDepthMm: 10,
      screwSpec: 'Fijación rieles A (26mm) & B (76mm) Starax (20 perf. piloto Ø3×10 mm)',
    },
  },
  {
    id: 'starax_blind_corner_kidney_right',
    supplyId: 'dph-rinon-esquinero-ciego-45-der-antracita',
    sku: 'STX-RIN45-DER',
    name: 'Esquinero Extraíble Tipo Riñón Antracita Puerta 45 cm (Apertura Derecha)',
    shortLabel: 'Riñón Extraíble 45 cm Der. (Antracita)',
    description:
      'Esquinero ciego tipo riñón Starax color antracita (apertura derecha, puerta ≥ 450 mm) con 2 bandejas independientes regulables en perfil acanalado, cierre suave y capacidad 20 kg por estante (850×475×600 mm).',
    supplier: 'DPH',
    priceClp: 179990,
    categoryLabel: 'Accesorios Esquineros',
    compatibleCabinetTypes: ['base'],
    compatibleVariants: ['corner_blind_left'],
    dimensionsMm: {
      width: 850,
      depth: 475,
      height: 600,
    },
    minInnerWidthMm: 864,
    minInnerDepthMm: 520,
    minInnerHeightMm: 600,
    recommendedMinOuterWidthMm: 900,
    minDoorWidthMm: 450,
    exclusiveGroup: 'corner_blind_mechanism',
    clearsInteriorShelves: true,
    openElementKey: 'acc-blind-corner-kidney-right',
    openElementLabel: 'Riñón Extraíble 45 cm Der.',
    openActionLabels: {
      open: 'Extraer Riñón en 3D',
      close: 'Guardar Riñón en 3D',
    },
    compatibleMessage:
      'Dimensiones del esquinero ciego compatibles con ficha técnica Starax (puerta ≥ 450 mm, apertura derecha).',
    installedSummaryLines: [
      'Repisa interior omitida del 3D y del despiece (BOM).',
      '2 bandejas riñón independientes antracita (20 kg c/u, cierre suave) · 20 perf. CNC rieles A (26 mm) y B (76 mm).',
    ],
    compactCard: true,
    cncBlindCornerDrilling: {
      direction: 'right',
      railAOffsetFromFrontMm: 26,
      railBOffsetFromOpeningMm: 76,
      railHoleHeightsMm: [32, 48, 110, 172, 234, 296, 358, 420, 482, 544],
      railHeightMm: 560,
      doorHingeOffsetMm: 80,
      pilotDiameterMm: 3,
      pilotDepthMm: 10,
      screwSpec: 'Fijación rieles A (26mm) & B (76mm) Starax (20 perf. piloto Ø3×10 mm)',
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
  minDoorWidthMm?: number;
  minDoorWidthSpec?: CabinetAccessorySpec;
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

    const reqMinWidthMm = getRequiredMinOuterWidthMmForCabinet(spec, cab, thicknessMm);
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

    if (spec.minDoorWidthMm !== undefined) {
      if (bounds.minDoorWidthMm === undefined || spec.minDoorWidthMm > bounds.minDoorWidthMm) {
        bounds.minDoorWidthMm = spec.minDoorWidthMm;
        bounds.minDoorWidthSpec = spec;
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
  const isCornerBlind =
    cab.variant === 'corner_blind' ||
    cab.variant === 'corner_blind_right' ||
    cab.variant === 'corner_blind_left';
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
  if (isCornerBlind && spec.minDoorWidthMm !== undefined) {
    const blindW = cab.blindWidth && cab.blindWidth > 0 ? cab.blindWidth : 60;
    const fillerFrontW =
      typeof cab.cornerFillerFront === 'number' && Number.isFinite(cab.cornerFillerFront) && cab.cornerFillerFront >= 2
        ? Math.min(20, Math.round(cab.cornerFillerFront * 10) / 10)
        : 5;
    const nominalDoorMm = Math.max(0, Math.round((wCm - blindW - fillerFrontW) * 10));
    if (nominalDoorMm < spec.minDoorWidthMm) {
      issues.push(
        `Ancho puerta batiente ${nominalDoorMm} mm < mínimo ${spec.minDoorWidthMm} mm (ficha Starax 45 cm)`
      );
    }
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

export function isBlindCornerKidneyAccessoryId(id: string): boolean {
  return id === 'starax_blind_corner_kidney_left' || id === 'starax_blind_corner_kidney_right';
}

export function hasBlindCornerKidneyAccessory(cab: Partial<CabinetType> | undefined): boolean {
  if (!cab || !Array.isArray(cab.accessories)) return false;
  return cab.accessories.some((id) => isBlindCornerKidneyAccessoryId(id));
}

/**
 * Lado obligatorio de bisagras para la puerta de un esquinero ciego con riñón extraíble Starax:
 * las bisagras deben ir del lado del panel ciego/rincón (opuesto al barrido de extracción)
 * para despejar el vano y evitar colisión con las bandejas:
 * - `corner_blind_right` (ciego derecho, puerta izquierda) -> bisagras `'right'`
 * - `corner_blind_left` (ciego izquierdo, puerta derecha) -> bisagras `'left'`
 */
export function getRequiredBlindCornerDoorHingeSide(variant?: string): 'left' | 'right' {
  return variant === 'corner_blind_left' ? 'left' : 'right';
}

/**
 * Calcula el ancho total exterior mínimo efectivo (mm) para instalar un accesorio en un módulo.
 * En esquineros ciegos considera zona ciega + ala frontal de escuadra + puerta mínima exigida.
 */
export function getRequiredMinOuterWidthMmForCabinet(
  spec: CabinetAccessorySpec,
  cab: Partial<CabinetType> | undefined,
  thicknessMm = 18
): number {
  let reqMinWidthMm = Math.max(
    spec.recommendedMinOuterWidthMm,
    spec.minInnerWidthMm + thicknessMm * 2
  );
  const isCornerBlind =
    cab?.variant === 'corner_blind' ||
    cab?.variant === 'corner_blind_right' ||
    cab?.variant === 'corner_blind_left';
  if (isCornerBlind && spec.minDoorWidthMm !== undefined) {
    const blindW = cab?.blindWidth && cab.blindWidth > 0 ? cab.blindWidth : 60;
    const fillerFrontW =
      typeof cab?.cornerFillerFront === 'number' &&
      Number.isFinite(cab.cornerFillerFront) &&
      cab.cornerFillerFront >= 2
        ? Math.min(20, Math.round(cab.cornerFillerFront * 10) / 10)
        : 5;
    const reqMinFromDoorMm = Math.round((blindW + fillerFrontW) * 10) + spec.minDoorWidthMm;
    if (reqMinFromDoorMm > reqMinWidthMm) {
      reqMinWidthMm = reqMinFromDoorMm;
    }
  }
  return reqMinWidthMm;
}

/**
 * Mapeo físico verificado contra ficha Starax:
 * - `corner_blind_right` (Derecho / Ciego Der, puerta a la izquierda) -> Riñón Izquierdo (`Sol-Left`)
 * - `corner_blind_left` (Izquierdo / Ciego Izq, puerta a la derecha) -> Riñón Derecho (`Sağ-Right`)
 */
export function getExpectedBlindCornerKidneyIdForVariant(
  variant?: string
): 'starax_blind_corner_kidney_left' | 'starax_blind_corner_kidney_right' {
  return variant === 'corner_blind_left'
    ? 'starax_blind_corner_kidney_right'
    : 'starax_blind_corner_kidney_left';
}

/**
 * Sincroniza el accesorio riñón instalado cuando el usuario cambia la mano del esquinero ciego.
 */
export function syncBlindCornerAccessoriesForVariant(
  accessories: CabinetAccessoryId[] | undefined,
  nextVariant?: string
): {
  nextAccessories: CabinetAccessoryId[];
  changed: boolean;
  previousId?: CabinetAccessoryId;
  nextId?: CabinetAccessoryId;
} {
  if (!Array.isArray(accessories) || accessories.length === 0) {
    return { nextAccessories: accessories || [], changed: false };
  }
  const expectedId = getExpectedBlindCornerKidneyIdForVariant(nextVariant);
  let changed = false;
  let previousId: CabinetAccessoryId | undefined;
  const nextAccessories = accessories.map((accId) => {
    if (isBlindCornerKidneyAccessoryId(accId) && accId !== expectedId) {
      changed = true;
      previousId = accId;
      return expectedId;
    }
    return accId;
  });
  return {
    nextAccessories,
    changed,
    previousId,
    nextId: changed ? expectedId : undefined,
  };
}

export interface BlindCornerRailDrillPointMm {
  x: number;
  y: number;
  rail: 'A' | 'B';
  heightFromFloorMm: number;
}

/**
 * Calcula las 10 perforaciones CNC del Riel A sobre el lateral lado puerta (face_A)
 * según diagrama Starax A-1 / A-2 (puerta C = 450 mm: A = 26 mm desde canto frontal,
 * alturas 32..544 mm medidas desde la cara superior del piso = thicknessMm).
 */
export function computeBlindCornerRailADrillsMm(
  spec: CabinetAccessorySpec,
  lateralDepthMm: number,
  lateralHeightMm: number,
  thicknessMm = 18
): BlindCornerRailDrillPointMm[] {
  const cfg = spec.cncBlindCornerDrilling;
  if (!cfg) return [];
  const x = Number((lateralDepthMm - cfg.railAOffsetFromFrontMm).toFixed(1));
  if (x <= 4 || x >= lateralDepthMm - 4) return [];

  const points: BlindCornerRailDrillPointMm[] = [];
  cfg.railHoleHeightsMm.forEach((hMm) => {
    const y = Number((thicknessMm + hMm).toFixed(1));
    if (y > 4 && y < lateralHeightMm - 4) {
      points.push({ x, y, rail: 'A', heightFromFloorMm: hMm });
    }
  });
  return points;
}

/**
 * Calcula las 10 perforaciones CNC del Riel B sobre la cara interior (face_A) del Panel Ciego
 * según diagrama Starax A-1 / A-2 (puerta C = 450 mm: B = 76 mm desde el borde del vano puerta,
 * alturas 32..544 mm medidas desde el canto inferior del panel ciego embutido sobre piso).
 * - Apertura Izquierda (`direction === 'left'`, ciego derecho): mirando face_A desde el interior,
 *   la abertura queda a la derecha -> x = blindPanelWidthMm - B.
 * - Apertura Derecha (`direction === 'right'`, ciego izquierdo): mirando face_A desde el interior,
 *   la abertura queda a la izquierda -> x = B.
 */
export function computeBlindCornerRailBDrillsMm(
  spec: CabinetAccessorySpec,
  blindPanelWidthMm: number,
  blindPanelHeightMm: number
): BlindCornerRailDrillPointMm[] {
  const cfg = spec.cncBlindCornerDrilling;
  if (!cfg) return [];
  const x =
    cfg.direction === 'left'
      ? Number((blindPanelWidthMm - cfg.railBOffsetFromOpeningMm).toFixed(1))
      : Number(cfg.railBOffsetFromOpeningMm.toFixed(1));
  if (x <= 4 || x >= blindPanelWidthMm - 4) return [];

  const points: BlindCornerRailDrillPointMm[] = [];
  cfg.railHoleHeightsMm.forEach((hMm) => {
    const y = Number(hMm.toFixed(1));
    if (y > 4 && y < blindPanelHeightMm - 4) {
      points.push({ x, y, rail: 'B', heightFromFloorMm: hMm });
    }
  });
  return points;
}
