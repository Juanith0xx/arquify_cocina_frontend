import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import 'jspdf-autotable';
import { ClosetModule } from '../store';
import { renderArquifyPdfLogo } from './pdfLogo';
import { getFriendlyColorName } from './colorNames';

export interface ManufacturingData {
  height: number;
  depth: number;
  thickness: number;
  showTopWall: boolean;
  showBottomWall: boolean;
  showLeftWall: boolean;
  showRightWall: boolean;
  showBackWall: boolean;
  showSocle: boolean;
  showLegs?: boolean;

  structureMaterial?: 'melamina' | 'hpl';
  structureColor?: string;
  doorMaterial?: 'melamina' | 'hpl';
  doorColor: string;
  drawerFrontMaterial?: 'melamina' | 'hpl';
  drawerFrontColor?: string;
  drawerInnerMaterial?: 'melamina' | 'hpl';
  drawerInnerColor?: string;
  shelfMaterial?: 'melamina' | 'hpl';
  shelfColor?: string;
  socleMaterial?: 'melamina' | 'hpl';
  socleColor?: string;
  backColor: string;
  backMaterial?: 'melamina' | 'hpl' | 'durolac';
  backThickness?: number;
  drawerBottomMaterial?: 'melamina' | 'durolac';
  hplBalancer?: boolean;
  edgeBandingThicknessCabinets?: number;
  edgeBandingThicknessFronts?: number;
  drawerHardware: 'Provelcar' | 'Hafele';
  assemblyType?: 'spax' | 'minifix';
  drawerAssemblyType?: 'spax' | 'minifix';
  customTextures?: { name: string; url: string }[];
  modules: ClosetModule[];
}

/**
 * Criterio Técnico Industrial de Bisagras de Cazoleta 35mm según altura:
 * - Hasta 900 mm: 2 bisagras por hoja
 * - 901 mm a 1500 mm: 3 bisagras por hoja
 * - 1501 mm a 2000 mm: 4 bisagras por hoja
 * - 2001 mm a 2500 mm: 5 bisagras por hoja
 */
export function getHingesCountByHeight(doorHeightMm: number): number {
  if (doorHeightMm <= 900) return 2;
  if (doorHeightMm <= 1500) return 3;
  if (doorHeightMm <= 2000) return 4;
  return 5;
}

// Parámetros técnicos de herrajes según marca
const HARDWARE_SPECS = {
  Provelcar: {
    // Corredera Telescópica Lateral de Bolas (Acero cincado 45mm, cierre suave / ext. total)
    // SKW (Drawer Width) = LW (Inside Cabinet Width) - 26mm (13mm por lateral)
    slideClearanceTotal: 26, 
    slideName: 'Corredera Telescópica Lateral 45mm Ext. Total (Cierre Suave)',
    // SKL (Drawer Length) = NL (Largo nominal sin descuento)
    drawerLengthDeduction: 0,
    maxSideThickness: 18 // Espesor máximo admitido para el lateral del cajón
  },
  Hafele: {
    // Corredera Telescópica Heavy Duty Häfele (13mm por lado)
    slideClearanceTotal: 26, 
    slideName: 'Corredera Telescópica Häfele 45mm (Cierre Suave)',
    drawerLengthDeduction: 0,
    maxSideThickness: 18
  }
};

export interface Part {
  moduleId: string;
  moduleIndex: number;
  name: string;
  qty: number;
  length: number;
  width: number;
  thickness: number;
  material: string;
  edgeL1: boolean;
  edgeL2: boolean;
  edgeW1: boolean;
  edgeW2: boolean;
  notes?: string;
  grainDirection?: 'vertical' | 'horizontal';
  isHpl?: boolean;
  materialCategory?: 'doors' | 'structure' | 'backs' | 'cover';
  extraEdgeMeters?: number;
}

export function getNominalSlideLength(innerDepthMm: number): number {
  const availableNLs = [250, 300, 350, 400, 450, 500, 550];
  // Requerimiento mínimo (LT min = NL + 3). Usaremos +10mm de holgura de seguridad
  for (let i = availableNLs.length - 1; i >= 0; i--) {
    if (availableNLs[i] + 10 <= innerDepthMm) {
      return availableNLs[i];
    }
  }
  return 250; // Fallback mínimo si el mueble es demasiado poco profundo
}

/**
 * Determina si una textura o color corresponde a Melamina Blanca
 */
export function isWhiteMelamine(color?: string): boolean {
  if (!color) return false;
  const c = color.trim().toLowerCase();
  return (
    c === '#ffffff' ||
    c === '#fff' ||
    c === '#f8fafc' ||
    c === '#f9fafb' ||
    c === '#f3f4f6' ||
    c === 'white' ||
    c === 'blanco' ||
    c.includes('blanco') ||
    c.includes('white') ||
    c.includes('def_mas_blanco')
  );
}

export interface DrawerBottomSpecs {
  isDurolac: boolean;
  thicknessMm: number;
  thicknessCm: number;
  materialName: string;
  notes: string;
  isRestrictedFromDurolac: boolean;
}

/**
 * Aplica las reglas técnicas de fabricación para el fondo de cajón:
 * 1. Por defecto, el fondo es de la misma melamina (color y espesor 15/18mm) que la caja interior del cajón.
 * 2. Si la melamina interior es blanca (15 o 18mm), se permite Durolac blanco de 3mm SOLO hasta ancho de 50 cm (500mm).
 *    Si el ancho es > 50 cm, se restringe Durolac 3mm y pasa a melamina blanca de 15/18mm por resistencia a la flexión.
 */
export function getDrawerBottomSpecs(
  cabinetWidthCm: number,
  drawerInnerColor?: string,
  drawerInnerMaterial?: 'melamina' | 'hpl',
  thicknessCm: number = 1.8,
  drawerBottomMaterial?: 'melamina' | 'durolac'
): DrawerBottomSpecs {
  const isWhite = isWhiteMelamine(drawerInnerColor);
  const isOver50 = cabinetWidthCm > 50;

  // Si el usuario seleccionó explícitamente melamina
  if (drawerBottomMaterial === 'melamina') {
    const thickMm = Math.round(thicknessCm * 10);
    return {
      isDurolac: false,
      thicknessMm: thickMm,
      thicknessCm: thicknessCm,
      materialName: drawerInnerColor || (isWhite ? `Melamina Blanca ${thickMm}mm` : 'Melamina Cajón'),
      notes: `Fondo Melamina ${thickMm}mm (Misma melamina de la caja del cajón)`,
      isRestrictedFromDurolac: false
    };
  }

  // Si el usuario seleccionó durolac o está en automático
  const canUseDurolac3mm = isWhite && !isOver50;

  if (canUseDurolac3mm) {
    return {
      isDurolac: true,
      thicknessMm: 3,
      thicknessCm: 0.3,
      materialName: 'Durolac Blanco 3mm',
      notes: 'Fondo Durolac blanco 3mm ranurado/clavado (Gabinete <= 50cm)',
      isRestrictedFromDurolac: false
    };
  }

  const thickMm = Math.round(thicknessCm * 10);
  const isRestricted = isWhite && isOver50;

  return {
    isDurolac: false,
    thicknessMm: thickMm,
    thicknessCm: thicknessCm,
    materialName: drawerInnerColor || (isWhite ? `Melamina Blanca ${thickMm}mm` : 'Melamina Cajón'),
    isRestrictedFromDurolac: isRestricted,
    notes: isRestricted
      ? `Fondo Melamina Blanca ${thickMm}mm (Restricción técnica: Ancho > 50cm no admite Durolac 3mm por flexión)`
      : `Fondo Melamina ${thickMm}mm (Misma melamina de la caja del cajón)`
  };
}

export function generatePartsList(data: ManufacturingData): Part[] {
  const parts: Part[] = [];
  const { thickness, height, depth, modules, showLeftWall, showRightWall, showTopWall, showBottomWall, showBackWall } = data;
  
  const innerHeight = height - (showTopWall ? thickness : 0) - (showBottomWall ? thickness : 0);
  const baseSocleHeightCm = data.showSocle ? 10 : 0;
  const sideWallHeightCm = height + baseSocleHeightCm;

  const defaultStructColor = data.structureColor || '#FFFFFF';
  const defaultStructMat = data.structureMaterial || 'melamina';
  const defaultDoorColor = data.doorColor || defaultStructColor;
  const defaultDoorMat = data.doorMaterial || 'melamina';
  const defaultDrawerFrontColor = data.drawerFrontColor || defaultDoorColor;
  const defaultDrawerFrontMat = data.drawerFrontMaterial || defaultDoorMat;
  const defaultDrawerInnerColor = data.drawerInnerColor || defaultStructColor;
  const defaultDrawerInnerMat = data.drawerInnerMaterial || defaultStructMat;
  const defaultShelfColor = data.shelfColor || defaultStructColor;
  const defaultShelfMat = data.shelfMaterial || defaultStructMat;
  const defaultSocleColor = data.socleColor || defaultStructColor;
  const defaultSocleMat = data.socleMaterial || defaultStructMat;

  const isGlobalDurolacBack =
    data.backMaterial === 'durolac' ||
    data.backThickness === 3 ||
    (!data.backMaterial && !data.backThickness);
  const resolvedBackThicknessMm = isGlobalDurolacBack
    ? 3
    : (data.backThickness || Math.round(thickness * 10));
  const shelfDepthMm = Math.max(100, (depth - (showBackWall ? thickness : 0) - 1.5) * 10);

  modules.forEach((mod, index) => {
    const innerW = mod.width - (showLeftWall ? thickness : 0) - (showRightWall ? thickness : 0);
    const modName = `(Mod ${index+1})`;

    const modStructColor = mod.overrides?.structureColor || defaultStructColor;
    const modStructIsHpl = (mod.overrides?.structureMaterial || defaultStructMat) === 'hpl';
    const modShelfColor = mod.overrides?.shelfColor || mod.overrides?.structureColor || defaultShelfColor;
    const modShelfIsHpl = (mod.overrides?.shelfMaterial || mod.overrides?.structureMaterial || defaultShelfMat) === 'hpl';
    const modDoorColor = mod.overrides?.doorColor || defaultDoorColor;
    const modDoorIsHpl = (mod.overrides?.doorMaterial || defaultDoorMat) === 'hpl';
    const modDrawerFrontColor = mod.overrides?.drawerFrontColor || defaultDrawerFrontColor;
    const modDrawerFrontIsHpl = (mod.overrides?.drawerFrontMaterial || defaultDrawerFrontMat) === 'hpl';
    const modDrawerInnerColor = mod.overrides?.drawerInnerColor || defaultDrawerInnerColor;
    const modDrawerInnerMat = mod.overrides?.drawerInnerMaterial || defaultDrawerInnerMat;
    const modDrawerInnerIsHpl = modDrawerInnerMat === 'hpl';
    const modSocleColor = mod.overrides?.socleColor || defaultSocleColor;
    const modSocleIsHpl = (mod.overrides?.socleMaterial || defaultSocleMat) === 'hpl';
    const modBackColor = mod.overrides?.backColor || data.backColor || defaultStructColor;
    const modBackIsDurolac = mod.overrides?.backMaterial
      ? false
      : isGlobalDurolacBack;
    const modBackThickMm = modBackIsDurolac ? 3 : resolvedBackThicknessMm;
    const modBackIsHpl = mod.overrides?.backMaterial === 'hpl' || (!modBackIsDurolac && data.backMaterial === 'hpl');

    // 1. Laterales (Sides — altura real incluye zócalo si showSocle, sin atravesar patas si showLegs)
    if (showLeftWall || showRightWall) {
      const qty = (showLeftWall ? 1 : 0) + (showRightWall ? 1 : 0);
      parts.push({
        name: `Lateral ${modName}`,
        moduleId: mod.id,
        moduleIndex: index,
        qty,
        length: sideWallHeightCm * 10,
        width: depth * 10,
        thickness: thickness * 10,
        material: modStructColor,
        materialCategory: 'structure',
        isHpl: modStructIsHpl,
        grainDirection: mod.overrides?.grainDirection || 'vertical',
        edgeL1: true, edgeL2: false, edgeW1: true, edgeW2: true,
        notes: data.showSocle ? 'Estructura indep. (a piso con zócalo)' : 'Estructura indep.'
      });
    }

    // 2. Techo y Base (Top/Bottom)
    if (showTopWall || showBottomWall) {
      const qty = (showTopWall ? 1 : 0) + (showBottomWall ? 1 : 0);
      parts.push({
        name: `Techo/Base ${modName}`,
        moduleId: mod.id,
        moduleIndex: index,
        qty,
        length: innerW * 10,
        width: depth * 10,
        thickness: thickness * 10,
        material: modStructColor,
        materialCategory: 'structure',
        isHpl: modStructIsHpl,
        edgeL1: true, edgeL2: false, edgeW1: false, edgeW2: false,
        notes: 'Fijación entre lat.'
      });
    }

    // 3. Trasera (Back — respeta backMaterial y backThickness)
    if (showBackWall) {
      parts.push({
        name: `Trasera ${modName}`,
        moduleId: mod.id,
        moduleIndex: index,
        qty: 1,
        length: innerHeight * 10,
        width: innerW * 10,
        thickness: modBackThickMm,
        material: modBackIsDurolac ? 'Durolac Blanco 3mm' : modBackColor,
        materialCategory: modBackThickMm <= 6 ? 'backs' : 'structure',
        isHpl: modBackIsHpl,
        edgeL1: false, edgeL2: false, edgeW1: false, edgeW2: false,
        notes: modBackThickMm <= 6 ? 'Placa encajada 3mm' : `Trasera estructural ${modBackThickMm}mm`
      });
    }

    // 4. Repisas y Barra (Shelves and Hanger — con retranqueo frontal 15mm alineado con 3D)
    if (mod.hasHanger) {
      if (mod.shelves > 0) {
        parts.push({
          name: `Maletero ${modName}`,
          moduleId: mod.id,
          moduleIndex: index,
          qty: 1,
          length: innerW * 10,
          width: shelfDepthMm,
          thickness: thickness * 10,
          material: modShelfColor,
          materialCategory: 'structure',
          isHpl: modShelfIsHpl,
          edgeL1: true, edgeL2: false, edgeW1: false, edgeW2: false,
        });
        if (mod.shelves > 1) {
          parts.push({
            name: `Repisa Inf. ${modName}`,
            moduleId: mod.id,
            moduleIndex: index,
            qty: 1,
            length: innerW * 10,
            width: shelfDepthMm,
            thickness: thickness * 10,
            material: modShelfColor,
            materialCategory: 'structure',
            isHpl: modShelfIsHpl,
            edgeL1: true, edgeL2: false, edgeW1: false, edgeW2: false,
          });
        }
      }
      parts.push({
        name: `Barra Colgar ${modName}`,
        moduleId: mod.id,
        moduleIndex: index,
        qty: 1,
        length: innerW * 10 - 2, // Descuento de holgura
        width: 30, // diámetro tubo mm
        thickness: 15,
        material: 'Tubo Metálico Ovalado',
        edgeL1: false, edgeL2: false, edgeW1: false, edgeW2: false,
        notes: '2 soportes lat.'
      });
    } else if (mod.shelves > 0) {
      parts.push({
        name: `Repisa ${modName}`,
        moduleId: mod.id,
        moduleIndex: index,
        qty: mod.shelves,
        length: innerW * 10,
        width: shelfDepthMm,
        thickness: thickness * 10,
        material: modShelfColor,
        materialCategory: 'structure',
        isHpl: modShelfIsHpl,
        edgeL1: true, edgeL2: false, edgeW1: false, edgeW2: false,
      });
    }

    // 5. Cajones (Drawers)
    if (mod.drawers > 0) {
      const isInnerDrawer = Boolean(mod.doors && (mod.innerDrawers !== false));
      const spacerGapMm = isInnerDrawer ? 35 : 0;
      const innerWallThickMm = isInnerDrawer ? (thickness * 10) : 0;
      const totalSideRedMm = spacerGapMm + innerWallThickMm;
      const freeInnerWMm = innerW * 10 - (totalSideRedMm * 2);

      // Tapa estructural divisoria sobre bloque de cajones (renderizada en Closet.tsx:489-496)
      parts.push({
        name: `Tapa Divisoria Cajonera ${modName}`,
        moduleId: mod.id,
        moduleIndex: index,
        qty: 1,
        length: innerW * 10,
        width: (depth - (showBackWall ? thickness : 0)) * 10,
        thickness: thickness * 10,
        material: modShelfColor,
        materialCategory: 'structure',
        isHpl: modShelfIsHpl,
        edgeL1: true, edgeL2: false, edgeW1: false, edgeW2: false,
        notes: 'Tapa superior estructural sobre bloque de cajones'
      });

      // 5.1 Frente de Cajón
      const drawerFrontHeightMm = isInnerDrawer ? (270 - 50) : (270 - 3);
      const drawerFrontWidthMm = isInnerDrawer ? (freeInnerWMm - 4) : (mod.width * 10 - 3);

      parts.push({
        name: `Frente Cajón ${modName}`,
        moduleId: mod.id,
        moduleIndex: index,
        qty: mod.drawers,
        length: drawerFrontWidthMm,
        width: drawerFrontHeightMm,
        thickness: thickness * 10,
        material: modDrawerFrontColor,
        materialCategory: 'doors',
        isHpl: modDrawerFrontIsHpl,
        edgeL1: true, edgeL2: true, edgeW1: true, edgeW2: true,
        notes: isInnerDrawer ? 'Tapacanto perimetral (Cajón Int. Uñero)' : 'Tapacanto perimetral',
        grainDirection: mod.overrides?.grainElements?.['drawer-0'] || mod.overrides?.grainDirection || 'vertical'
      });

      // 5.2 Cajón Interior (Cálculo según herraje seleccionado)
      const hwSpec = HARDWARE_SPECS[data.drawerHardware || 'Provelcar'];
      const internalClearanceZ = isInnerDrawer ? (thickness * 10) + 15 : 0;
      const innerDepthMm = (depth - (showBackWall ? 0.3 : 0)) * 10 - internalClearanceZ;
      const nominalLength = getNominalSlideLength(innerDepthMm);
      const drawerBoxLength = nominalLength - hwSpec.drawerLengthDeduction;

      if (isInnerDrawer) {
        const drawersTotalHeightMm = mod.drawers * 270;

        parts.push({
          name: `Lateral Int. Cajonera ${modName}`,
          moduleId: mod.id,
          moduleIndex: index,
          qty: 2,
          length: drawersTotalHeightMm,
          width: drawerBoxLength,
          thickness: thickness * 10,
          material: modStructColor,
          materialCategory: 'structure',
          isHpl: modStructIsHpl,
          edgeL1: true, edgeL2: false, edgeW1: false, edgeW2: false,
          notes: 'Lateral continuo int.'
        });

        parts.push({
          name: `Pilastra Frontal Cajonera ${modName}`,
          moduleId: mod.id,
          moduleIndex: index,
          qty: 2,
          length: drawersTotalHeightMm,
          width: spacerGapMm,
          thickness: thickness * 10,
          material: modStructColor,
          materialCategory: 'structure',
          isHpl: modStructIsHpl,
          edgeL1: true, edgeL2: true, edgeW1: false, edgeW2: false,
          notes: 'Regleta tapa-luz'
        });
      }

      const freeInnerW = isInnerDrawer ? freeInnerWMm : (innerW * 10);
      const drawerBoxOuterWidth = freeInnerW - hwSpec.slideClearanceTotal;
      const drawerFrontBackLength = drawerBoxOuterWidth - (2 * thickness * 10);
      const drawerSideHeight = isInnerDrawer ? 140 : 150;

      parts.push({
        name: `Lateral Cajón Int. ${modName}`,
        moduleId: mod.id,
        moduleIndex: index,
        qty: mod.drawers * 2,
        length: drawerBoxLength,
        width: drawerSideHeight,
        thickness: thickness * 10,
        material: modDrawerInnerColor,
        materialCategory: 'structure',
        isHpl: modDrawerInnerIsHpl,
        edgeL1: true, edgeL2: false, edgeW1: false, edgeW2: false,
        notes: `P/ ${hwSpec.slideName} (NL=${nominalLength}mm)`
      });

      parts.push({
        name: `Contrafrente Cajón Int. ${modName}`,
        moduleId: mod.id,
        moduleIndex: index,
        qty: mod.drawers,
        length: drawerFrontBackLength,
        width: drawerSideHeight,
        thickness: thickness * 10,
        material: modDrawerInnerColor,
        materialCategory: 'structure',
        isHpl: modDrawerInnerIsHpl,
        edgeL1: true, edgeL2: false, edgeW1: false, edgeW2: false,
        notes: 'Testero frontal interior p/ fijación de frente exterior'
      });

      parts.push({
        name: `Trasera Cajón Int. ${modName}`,
        moduleId: mod.id,
        moduleIndex: index,
        qty: mod.drawers,
        length: drawerFrontBackLength,
        width: drawerSideHeight,
        thickness: thickness * 10,
        material: modDrawerInnerColor,
        materialCategory: 'structure',
        isHpl: modDrawerInnerIsHpl,
        edgeL1: true, edgeL2: false, edgeW1: false, edgeW2: false,
        notes: `Testero posterior p/ ${hwSpec.slideName}`
      });

      const closetBotSpecs = getDrawerBottomSpecs(
        mod.width,
        modDrawerInnerColor,
        modDrawerInnerMat,
        thickness,
        data.drawerBottomMaterial
      );
      parts.push({
        name: `Fondo Cajón ${modName}`,
        moduleId: mod.id,
        moduleIndex: index,
        qty: mod.drawers,
        length: drawerBoxLength,
        width: closetBotSpecs.isDurolac ? drawerBoxOuterWidth : drawerFrontBackLength,
        thickness: closetBotSpecs.thicknessMm,
        material: closetBotSpecs.isDurolac ? 'Durolac Blanco 3mm' : modDrawerInnerColor,
        materialCategory: closetBotSpecs.isDurolac ? 'backs' : 'structure',
        isHpl: false,
        edgeL1: false, edgeL2: false, edgeW1: false, edgeW2: false,
        notes: closetBotSpecs.notes
      });
    }

    // 6. Puertas (Doors - Máx 600mm por hoja, altura alineada con Closet.tsx:850-851)
    if (mod.doors) {
      const isInnerDrawer = mod.innerDrawers !== false;
      const doorCount = Math.max(1, Math.ceil(mod.width / 60));
      const totalGap = (doorCount - 1) * 0.3 + 0.3;
      const doorW = (mod.width - totalGap) / doorCount;
      const totalDrawersHeight = (mod.drawers > 0 && !isInnerDrawer) ? mod.drawers * 27 : 0;
      const doorHeight = height - totalDrawersHeight;

      parts.push({
        name: `Puerta ${modName}`,
        moduleId: mod.id,
        moduleIndex: index,
        qty: doorCount,
        length: doorHeight * 10 - 3,
        width: Number((doorW * 10).toFixed(1)),
        thickness: thickness * 10,
        material: modDoorColor,
        materialCategory: 'doors',
        isHpl: modDoorIsHpl,
        edgeL1: true, edgeL2: true, edgeW1: true, edgeW2: true,
        notes: doorHeight * 10 > 2000 ? 'Tapacanto perimetral (Requiere enderezador/tensor)' : 'Tapacanto perimetral',
        grainDirection: mod.overrides?.grainElements?.['door-0'] || mod.overrides?.grainDirection || 'vertical'
      });
    }

    // 7. Zócalos (Socle)
    if (data.showSocle) {
      parts.push({
        name: `Zócalo Fr/Tr ${modName}`,
        moduleId: mod.id,
        moduleIndex: index,
        qty: 2,
        length: innerW * 10,
        width: 10 * 10, // 10cm baseOffset
        thickness: thickness * 10,
        material: modSocleColor,
        materialCategory: 'structure',
        isHpl: modSocleIsHpl,
        edgeL1: true, edgeL2: false, edgeW1: false, edgeW2: false,
        notes: 'Va a piso, tapacanto superior'
      });
    }
  });

  return parts;
}

export function generateEdgeBandingList(parts: Part[], edgeFronts = 2.0, edgeCabinets = 0.45) {
  let edge2mm = 0; // en milímetros
  let edge045mm = 0; // en milímetros
  let edgeRehau1mm = 0; // en milímetros para Rehau Rauvisio (Canteado exclusivo 1mm)

  parts.forEach(part => {
    const matLower = (part.material || '').toLowerCase();
    const notesLower = (part.notes || '').toLowerCase();
    const isRehauPart = matLower.includes('rehau') || matLower.includes('rauvisio') || notesLower.includes('rehau') || notesLower.includes('rauvisio');

    // Calcular el perímetro de cantos aplicados en la pieza actual
    const partEdgeLength = 
      (part.edgeL1 ? part.length : 0) + 
      (part.edgeL2 ? part.length : 0) + 
      (part.edgeW1 ? part.width : 0) + 
      (part.edgeW2 ? part.width : 0);
    
    const totalEdgeForPart = partEdgeLength * part.qty;

    if (isRehauPart) {
      edgeRehau1mm += totalEdgeForPart;
    } else if (
      part.materialCategory === 'doors' ||
      part.materialCategory === 'cover' ||
      part.material === 'Melamina Frente' ||
      part.material === 'Melamina Frente Cajón'
    ) {
      // Puertas y Frentes de Cajón usan tapacanto de frentes
      edge2mm += totalEdgeForPart;
    } else if (part.material !== 'Tubo Metálico Ovalado' && totalEdgeForPart > 0) {
      // Gabinetes y Repisas usan tapacanto de cuerpo
      edge045mm += totalEdgeForPart;
    }
  });

  // Convertir a metros y agregar 10% de margen de pérdida (desperdicio estándar)
  const margin = 1.1;
  const meters2mm = (edge2mm / 1000) * margin;
  const meters045mm = (edge045mm / 1000) * margin;
  const metersRehau1mm = (edgeRehau1mm / 1000) * margin;

  const edgeList = [];
  if (metersRehau1mm > 0) {
    edgeList.push({
      Especialidad: 'Insumos',
      Item: 'Tapacanto PVC 1.00mm (Rehau Rauvisio Exclusivo)',
      Cantidad: Number(metersRehau1mm.toFixed(1)),
      Unidad: 'Metros',
      Notas: 'Canteado exclusivo Rehau Rauvisio (incluye 10% desperdicio)'
    });
  }
  if (meters2mm > 0) {
    edgeList.push({
      Especialidad: 'Insumos',
      Item: `Tapacanto PVC ${edgeFronts.toFixed(2)}mm (Frentes)`,
      Cantidad: Number(meters2mm.toFixed(1)),
      Unidad: 'Metros',
      Notas: 'Incluye 10% desperdicio'
    });
  }
  if (meters045mm > 0) {
    edgeList.push({
      Especialidad: 'Insumos',
      Item: `Tapacanto PVC ${edgeCabinets.toFixed(2)}mm (Cuerpo)`,
      Cantidad: Number(meters045mm.toFixed(1)),
      Unidad: 'Metros',
      Notas: 'Incluye 10% desperdicio'
    });
  }

  return edgeList;
}

export function generateHardwareList(data: ManufacturingData) {
  const hardware: any[] = [];
  let totalDrawers = 0;
  let totalDoors = 0;
  let totalHinges = 0;
  let totalHangers = 0;
  let totalHangerLengthMm = 0;
  let totalShelves = 0;
  const slidesByNL: Record<number, number> = {};

  data.modules.forEach(mod => {
    const isInnerDrawer = Boolean(mod.doors && (mod.innerDrawers !== false));
    totalDrawers += mod.drawers;
    if (mod.drawers > 0) {
      const internalClearanceZ = isInnerDrawer ? (data.thickness * 10) + 15 : 0;
      const innerDepthMm = (data.depth - (data.showBackWall ? 0.3 : 0)) * 10 - internalClearanceZ;
      const nl = getNominalSlideLength(innerDepthMm);
      slidesByNL[nl] = (slidesByNL[nl] || 0) + mod.drawers;
    }
    if (mod.doors) {
      const doorCount = Math.max(1, Math.ceil(mod.width / 60));
      const totalDrawersHeight = (mod.drawers > 0 && !isInnerDrawer) ? mod.drawers * 27 : 0;
      const doorHeightMm = (data.height - totalDrawersHeight) * 10;
      const hingesPerDoor = getHingesCountByHeight(doorHeightMm);
      totalHinges += doorCount * hingesPerDoor;
      totalDoors += doorCount;
    }
    if (mod.hasHanger) {
      totalHangers++;
      const innerW = mod.width - (data.showLeftWall ? data.thickness : 0) - (data.showRightWall ? data.thickness : 0);
      totalHangerLengthMm += Math.max(0, innerW * 10 - 2);
      if (mod.shelves > 0) totalShelves += Math.min(2, mod.shelves);
    } else if (mod.shelves > 0) {
      totalShelves += mod.shelves;
    }
  });

  const hwSpec = HARDWARE_SPECS[data.drawerHardware || 'Provelcar'];

  Object.entries(slidesByNL).forEach(([nlStr, qty]) => {
    const nl = Number(nlStr);
    hardware.push({
      Especialidad: 'Quincallería',
      Item: `${hwSpec.slideName} ${nl}mm (NL)`,
      Cantidad: qty,
      Unidad: 'Pares',
      Ubicación: 'Cajones',
    });
  });

  if (totalDoors > 0) {
    hardware.push({
      Especialidad: 'Quincallería',
      Item: data.drawerHardware === 'Hafele'
        ? 'Bisagra Cazoleta Häfele Metalla 35mm (Cierre Suave)'
        : 'Bisagra Cazoleta 35mm (Cierre Suave)',
      Cantidad: totalHinges,
      Unidad: 'Unidades',
      Ubicación: `Puertas (${totalDoors} hojas batientes, según criterio de altura)`,
    });
    hardware.push({
      Especialidad: 'Insumos',
      Item: 'Tornillos Fijación Bisagras 3.5x16mm',
      Cantidad: totalHinges * 4,
      Unidad: 'Unidades',
      Ubicación: 'Cazoletas y bases de montaje',
    });
  }

  if (totalShelves > 0) {
    hardware.push({
      Especialidad: 'Quincallería',
      Item: 'Soportes de Repisa Niquelados Ø5mm (Pitones)',
      Cantidad: totalShelves * 4,
      Unidad: 'Unidades',
      Ubicación: `${totalShelves} repisas interiores`,
    });
  }

  if (totalHangers > 0) {
    const totalBars3m = Math.max(1, Math.ceil(totalHangerLengthMm / 3000));
    hardware.push({
      Especialidad: 'Quincallería',
      Item: 'Barra Ovalada de Colgar Cromada (Tira 3m)',
      Cantidad: totalBars3m,
      Unidad: 'Tiras 3m',
      Ubicación: `${totalHangers} barras (${(totalHangerLengthMm / 1000).toFixed(2)} m lineales)`,
    });
    hardware.push({
      Especialidad: 'Quincallería',
      Item: 'Soporte Lateral (Brida) para Barra Ovalada',
      Cantidad: totalHangers * 2,
      Unidad: 'Unidades',
      Ubicación: 'Barras de Colgar',
    });
  }

  if (data.showLegs && !data.showSocle && data.modules.length > 0) {
    hardware.push({
      Especialidad: 'Quincallería',
      Item: 'Patas Regulables Clóset 100mm',
      Cantidad: data.modules.length * 4,
      Unidad: 'Unidades',
      Ubicación: `Nivelación base (${data.modules.length} módulos)`,
    });
  }

  // Elementos generales de armado (cascos)
  const assemblyMethod = data.assemblyType || 'minifix';

  if (assemblyMethod === 'spax') {
    hardware.push({
      Especialidad: 'Insumos',
      Item: 'Tornillo Soberbio / Spax 4x50mm',
      Cantidad: data.modules.length * 24,
      Unidad: 'Unidades',
      Ubicación: 'Estructura General',
    });
    hardware.push({
      Especialidad: 'Insumos',
      Item: 'Tapas Adhesivas p/Tornillos',
      Cantidad: data.modules.length * 24,
      Unidad: 'Unidades',
      Ubicación: 'Estructura General',
    });
  } else {
    hardware.push({
      Especialidad: 'Quincallería',
      Item: 'Perno Minifix + Caja Excéntrica 15mm',
      Cantidad: data.modules.length * 24,
      Unidad: 'Juegos',
      Ubicación: 'Estructura General (Uniones ocultas)',
    });
    hardware.push({
      Especialidad: 'Insumos',
      Item: 'Tarugo de Madera 8x30mm',
      Cantidad: data.modules.length * 48,
      Unidad: 'Unidades',
      Ubicación: 'Estructura General (Guías)',
    });
    hardware.push({
      Especialidad: 'Insumos',
      Item: 'Tapas Embellecedoras para Minifix 15mm',
      Cantidad: data.modules.length * 24,
      Unidad: 'Unidades',
      Ubicación: 'Ocultamiento cajas excéntricas',
    });
  }

  // Fijaciones de cajas de cajón (respeta drawerAssemblyType)
  if (totalDrawers > 0) {
    const drawerAssembly = data.drawerAssemblyType || assemblyMethod;
    if (drawerAssembly === 'minifix') {
      hardware.push({
        Especialidad: 'Quincallería',
        Item: 'Perno Minifix + Caja Excéntrica 15mm (Cajones)',
        Cantidad: totalDrawers * 8,
        Unidad: 'Juegos',
        Ubicación: `${totalDrawers} cajas de cajón (Armado Minifix)`,
      });
      hardware.push({
        Especialidad: 'Insumos',
        Item: 'Tarugo de Madera 8x30mm (Cajones)',
        Cantidad: totalDrawers * 8,
        Unidad: 'Unidades',
        Ubicación: `${totalDrawers} cajas de cajón`,
      });
    } else {
      hardware.push({
        Especialidad: 'Insumos',
        Item: 'Tornillo Spax 4x40mm (Armado Cajones)',
        Cantidad: totalDrawers * 12,
        Unidad: 'Unidades',
        Ubicación: `${totalDrawers} cajas de cajón (Armado Spax)`,
      });
    }
    hardware.push({
      Especialidad: 'Insumos',
      Item: 'Tornillo 4x30mm Fijación Frente Cajón',
      Cantidad: totalDrawers * 4,
      Unidad: 'Unidades',
      Ubicación: `Fijación frentes exteriores (${totalDrawers} cajones)`,
    });
  }

  return hardware;
}

export function exportToExcel(data: ManufacturingData, filename = 'listado_de_cortes.xlsx') {
  const parts = generatePartsList(data);
  const hardware = generateHardwareList(data);
  const edgeBanding = generateEdgeBandingList(parts);
  
  const wsData = parts.map(p => ({
    Especialidad: 'Carpintería / Muebles',
    Material: p.material,
    Pieza: p.name,
    Cantidad: p.qty,
    'Largo (mm)': p.length.toFixed(1),
    'Ancho (mm)': p.width.toFixed(1),
    'Espesor (mm)': p.thickness.toFixed(1),
    'Tapacanto Largo 1': p.edgeL1 ? 'Sí' : 'No',
    'Tapacanto Largo 2': p.edgeL2 ? 'Sí' : 'No',
    'Tapacanto Ancho 1': p.edgeW1 ? 'Sí' : 'No',
    'Tapacanto Ancho 2': p.edgeW2 ? 'Sí' : 'No',
    Notas: p.notes || ''
  }));

  const ws = XLSX.utils.json_to_sheet(wsData);
  const wsHardware = XLSX.utils.json_to_sheet(hardware);
  const wsEdgeBanding = XLSX.utils.json_to_sheet(edgeBanding);

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Despiece Melamina");
  XLSX.utils.book_append_sheet(wb, wsHardware, "Quincallería");
  XLSX.utils.book_append_sheet(wb, wsEdgeBanding, "Tapacantos");
  
  XLSX.writeFile(wb, filename);
}

export function exportToPDF(data: ManufacturingData, filename = 'optimizacion_cortes.pdf') {
  const parts = generatePartsList(data);
  
  // @ts-ignore
  const doc = new jsPDF('landscape', 'mm', 'a4');
  
  renderArquifyPdfLogo(doc, 14, 16, 22);

  doc.setTextColor(30, 41, 59);
  doc.setFontSize(14);
  doc.text("Plan de Optimización de Cortes - Clóset Modular", 14, 25);
  
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text("Reporte Técnico & Plan de Fabricación Industrial", 14, 31);
  doc.text("Material Estándar de Placa: 2440 mm x 1830 mm", 14, 36);

  const tableData = parts.map(p => [
    p.name,
    getFriendlyColorName(p.material, (data as any).customTextures),
    p.qty,
    `${p.length.toFixed(1)} x ${p.width.toFixed(1)}`,
    (p.edgeL1 || p.edgeL2 || p.edgeW1 || p.edgeW2) ? 'Perimetral / Seleccionado' : 'Sin Tapacanto'
  ]);

  // @ts-ignore
  doc.autoTable({
    startY: 45,
    head: [['Pieza', 'Material', 'Cant.', 'Dimensiones (L x A) [mm]', 'Tapacantos']],
    body: tableData,
    theme: 'grid',
    headStyles: { fillColor: [249, 115, 22], textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 8 },
    styles: { fontSize: 7.5, cellPadding: 2.2, overflow: 'linebreak' },
    columnStyles: {
      0: { cellWidth: 70 },
      1: { cellWidth: 60 },
      2: { cellWidth: 20, halign: 'center' },
      3: { cellWidth: 60, halign: 'center' },
      4: { cellWidth: 50 }
    }
  });

  // @ts-ignore
  let finalY = doc.lastAutoTable.finalY + 20;
  
  if (finalY > 150) {
    doc.addPage();
    finalY = 20;
  }
  
  doc.setFontSize(14);
  doc.text("Esquema de Corte (Pre-visualización Heurística)", 14, finalY);
  
  const scale = 0.08; 
  const boardW = 2440 * scale;
  const boardH = 1830 * scale;
  
  doc.setDrawColor(0);
  doc.setFillColor(230, 230, 230);
  doc.rect(14, finalY + 10, boardW, boardH, 'DF');
  
  let currentX = 14;
  let currentY = finalY + 10;
  let rowHeight = 0;
  
  doc.setFontSize(6);
  
  parts.forEach(p => {
    for (let i = 0; i < p.qty; i++) {
      let pieceW = p.length * scale;
      let pieceH = p.width * scale;
      
      if (pieceW > pieceH && pieceW > (14 + boardW - currentX)) {
        const temp = pieceW;
        pieceW = pieceH;
        pieceH = temp;
      }
      
      if (currentX + pieceW > 14 + boardW) {
        currentX = 14;
        currentY += rowHeight;
        rowHeight = 0;
      }
      
      if (currentY + pieceH <= finalY + 10 + boardH) {
        doc.setFillColor(249, 115, 22);
        doc.rect(currentX, currentY, pieceW - 0.5, pieceH - 0.5, 'DF');
        doc.setTextColor(255);
        
        if (pieceW > 10 && pieceH > 5) {
            doc.text(`${p.name.substring(0, 3)}`, currentX + 2, currentY + 5);
        }
        
        currentX += pieceW;
        if (pieceH > rowHeight) rowHeight = pieceH;
      }
    }
  });

  doc.save(filename);
}
