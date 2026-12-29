import { Part } from './manufacturing';
import { CabinetType } from '../store/kitchenStore';
import { KitchenHandleConfig } from '../types/handle';
import {
  getAccessorySpecById,
  computeAccessoryFloorDrillsMm,
  computeBlindCornerRailADrillsMm,
  computeBlindCornerRailBDrillsMm,
} from '../types/accessories';
import {
  HAFELE_MINIFIX_SPEC,
  computeEdgeMinifixLayout,
  computeMelamineBackBoltAxisXMm,
  computeDurolacBackRailCenterYsMm,
  isCabinetDurolacBack,
} from './minifixSystemRules';
import {
  isCabinetWithDoors,
  getResolvedCabinetShelfElevations,
} from './kitchenManufacturing';

export interface CncDrill {
  id: string;
  type: 'hinge_cup_35' | 'hinge_plate_5' | 'slide_hole_5' | 'shelf_pin_5' | 'minifix_15' | 'minifix_bolt_8' | 'dowel_8' | 'screw_confirmat_5' | 'handle_hole';
  face: 'face_A' | 'face_B' | 'edge_L1' | 'edge_L2' | 'edge_W1' | 'edge_W2';
  x: number; // mm from bottom-left corner of piece (0 to width)
  y: number; // mm from bottom-left corner (0 to length)
  diameter: number; // mm
  depth: number; // mm
  label: string;
}

export interface CncGroove {
  id: string;
  name: string;
  face: 'face_A' | 'face_B';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  width: number; // e.g. 4mm
  depth: number; // e.g. 8mm
}

export interface CncPocket {
  id: string;
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
  depth: number;
}

export interface CncCutout {
  id: string;
  type: 'oval_stadium' | 'rect';
  name: string;
  x: number; // mm from bottom-left corner
  y: number; // mm from bottom-left corner
  width: number; // mm
  height: number; // mm
  radius: number; // mm
  depth: number; // mm
  isThrough: boolean;
}

export interface CncMachinedPart {
  partCode: string;
  partName: string;
  moduleTag: string;
  moduleName: string;
  width: number; // mm
  length: number; // mm
  thickness: number; // mm
  material: string;
  grainDirection: 'vertical' | 'horizontal';
  edgeL1: boolean; // Left long edge
  edgeL2: boolean; // Right long edge
  edgeW1: boolean; // Top short edge
  edgeW2: boolean; // Bottom short edge
  edgeThicknessL1: number;
  edgeThicknessL2: number;
  edgeThicknessW1: number;
  edgeThicknessW2: number;
  notes: string;
  drills: CncDrill[];
  grooves: CncGroove[];
  pockets: CncPocket[];
  cutouts: CncCutout[];
}

/**
 * Calcula el despiece con mapeo paramétrico exhaustivo de perforaciones Sistema 32
 * para máquinas CNC (Router / Punto a Punto) y centros de mecanizado.
 */
export function calculateCncMachiningForPart(
  part: Part,
  cab: CabinetType | undefined,
  hardwareBrand: 'Hafele' | 'Provelcar' = 'Hafele',
  assemblyType: 'spax' | 'minifix' = 'minifix',
  golaSystem: 'none' | 'aluminum' | 'black' = 'none',
  handleConfig?: KitchenHandleConfig,
  edgeOptions?: { frontsMm?: number; cabinetsMm?: number }
): CncMachinedPart {
  const isContrafrente = part.name.toLowerCase().includes('contrafrente');
  const isDrawerFront = (part.name.toLowerCase().includes('frente cajón') || part.name.toLowerCase().includes('frente')) && !isContrafrente;
  const isDrawerSide = part.name.toLowerCase().includes('lateral cajón');

  // En despiece industrial, los frentes y contrafrentes de cajón tienen su longitud en part.length y altura en part.width.
  // Para CNC y orientación horizontal de mecanizado: pw = ancho frontal (X), pl = alto frontal (Y)
  const isFrenteHoriz = (isDrawerFront || isContrafrente) && part.length > part.width;
  const pw = Math.round(isFrenteHoriz ? part.length : part.width);   // mm
  const pl = Math.round(isFrenteHoriz ? part.width : part.length);   // mm
  const th = Math.round(part.thickness);

  const drills: CncDrill[] = [];
  const grooves: CncGroove[] = [];
  const pockets: CncPocket[] = [];
  const cutouts: CncCutout[] = [];

  const isVeggieCab = cab ? (cab.variant === '3_drawers_veggie' || cab.variant === 'base_3_drawers_veggie') : false;
  const isVeggieFront = isDrawerFront && (part.name.toLowerCase().includes('verdulero') || part.notes?.toLowerCase().includes('verdulero') || isVeggieCab);
  const isVeggieContrafrente = isContrafrente && (part.name.toLowerCase().includes('verdulero') || part.notes?.toLowerCase().includes('calado ovalado') || part.notes?.toLowerCase().includes('verdulero') || isVeggieCab);

  const isLateral = /\blateral\b/i.test(part.name) && !/\btapa\b/i.test(part.name);
  const partLabel = part.name
    .replace(/\s*\(Cab\b[^)]*\)\s*$/i, '')
    .trim()
    .toLowerCase();

  const isBackRail = partLabel.includes('barra refuerzo trasera');
  const isFrontTopRail = partLabel.includes('barra frontal superior') || partLabel.includes('barra amarre');
  const isFullTopCover = partLabel.includes('tapa melamina completa');
  const isStructuralRail = isBackRail || isFrontTopRail;

  const isPiso = /\bpiso\b/.test(partLabel) || /^base(?:\s|$)/.test(partLabel);
  const isTecho = (partLabel.includes('techo') || isFullTopCover) && !isStructuralRail;
  const isDoor = part.name.toLowerCase().includes('puerta');
  const isRepisa = part.name.toLowerCase().includes('repisa') || part.name.toLowerCase().includes('estante');
  const isPanelCiego = partLabel.includes('panel ciego');
  const isDrawerPart = partLabel.includes('cajón') || partLabel.includes('cajon');
  const isBack = !isBackRail && !isDrawerPart && (th <= 4 || partLabel.includes('trasera') || partLabel.includes('fondo'));

  const blindCornerDrillingSpec =
    cab && Array.isArray(cab.accessories)
      ? cab.accessories
          .map((accId) => getAccessorySpecById(accId))
          .find((spec) => Boolean(spec?.cncBlindCornerDrilling))
      : undefined;

  const isBaseOrIsland = cab ? (cab.type === 'base' || cab.type === 'island') : false;
  const isWall = cab ? cab.type === 'wall' : false;
  const isTall = cab ? cab.type === 'tall' : false;

  const isMelamineBackCabinet = !isCabinetDurolacBack(cab);
  const resolvedBackThickMm = cab?.backThickness || (isMelamineBackCabinet ? th : 3);
  const hasFullTop = cab ? (cab.type !== 'base' && cab.type !== 'island') : true;

  const mfHousingLabel = hardwareBrand === 'Hafele'
    ? HAFELE_MINIFIX_SPEC.housing.name
    : 'Caja Excéntrica Minifix Ø15';
  const mfBoltLabel = hardwareBrand === 'Hafele'
    ? HAFELE_MINIFIX_SPEC.bolt.name
    : 'Perno Minifix C100 Ø8';
  const mfEdgeBoltLabel = hardwareBrand === 'Hafele'
    ? `Paso Perno Canto Häfele C100 Ø8 (${HAFELE_MINIFIX_SPEC.bolt.articleNo})`
    : 'Paso Perno Canto Minifix Ø8';
  const dowelLabel = HAFELE_MINIFIX_SPEC.dowel.name;

  // 1. LATERALES DE GABINETES
  if (isLateral && !isDrawerSide) {
    // 1.1 Ranura posterior para fondo Durolac 4mm (Groove) - omitida cuando la trasera es melamina 15/18mm
    if (!isMelamineBackCabinet) {
      grooves.push({
        id: 'grv-back',
        name: 'Ranura Fondo Durolac 4mm',
        face: 'face_A',
        x1: 18,
        y1: 0,
        x2: 18,
        y2: pl,
        width: 4,
        depth: 8
      });
    }

    // 1.2 Ensamble con Piso y Techo / Barra Frontal Superior (Sistema Häfele Minifix C100 o Spax)
    if (assemblyType === 'minifix') {
      // Opción 2A: eje de perno a dim. A = 7.5 mm desde la cara de la caja (262.26.132 para 15 y 18 mm)
      const axisOffsetA = HAFELE_MINIFIX_SPEC.housing.axisOffsetAMm;
      const yBottom = axisOffsetA;
      const yTop = Number((pl - axisOffsetA).toFixed(1));

      // 1.2.1 Unión inferior con Piso (espejo 1:1 con cantos del Piso)
      const pisoEdgeLayout = computeEdgeMinifixLayout(pw, 'dowel_outer');
      pisoEdgeLayout.points.forEach((pt, xIdx) => {
        if (pt.kind === 'minifix') {
          drills.push({
            id: `dr-minifix-lat-bot-${xIdx}`,
            type: 'minifix_bolt_8',
            face: 'face_A',
            x: pt.positionMm,
            y: yBottom,
            diameter: HAFELE_MINIFIX_SPEC.bolt.diameterMm,
            depth: HAFELE_MINIFIX_SPEC.bolt.faceDrillDepthMm,
            label: mfBoltLabel
          });
        } else {
          drills.push({
            id: `dr-dowel-lat-bot-${xIdx}`,
            type: 'dowel_8',
            face: 'face_A',
            x: pt.positionMm,
            y: yBottom,
            diameter: HAFELE_MINIFIX_SPEC.dowel.diameterMm,
            depth: HAFELE_MINIFIX_SPEC.dowel.faceDrillDepthMm,
            label: pt.standalone ? `${dowelLabel} (Intermedio)` : dowelLabel
          });
        }
      });

      // 1.2.2 Unión superior con Techo completo o Barra Frontal Superior (100 mm)
      if (hasFullTop) {
        const techoEdgeLayout = computeEdgeMinifixLayout(pw, 'dowel_outer');
        techoEdgeLayout.points.forEach((pt, xIdx) => {
          if (pt.kind === 'minifix') {
            drills.push({
              id: `dr-minifix-lat-top-${xIdx}`,
              type: 'minifix_bolt_8',
              face: 'face_A',
              x: pt.positionMm,
              y: yTop,
              diameter: HAFELE_MINIFIX_SPEC.bolt.diameterMm,
              depth: HAFELE_MINIFIX_SPEC.bolt.faceDrillDepthMm,
              label: mfBoltLabel
            });
          } else {
            drills.push({
              id: `dr-dowel-lat-top-${xIdx}`,
              type: 'dowel_8',
              face: 'face_A',
              x: pt.positionMm,
              y: yTop,
              diameter: HAFELE_MINIFIX_SPEC.dowel.diameterMm,
              depth: HAFELE_MINIFIX_SPEC.dowel.faceDrillDepthMm,
              label: pt.standalone ? `${dowelLabel} (Intermedio)` : dowelLabel
            });
          }
        });
      } else {
        // Barra Frontal Superior de 100 mm en módulos base/isla sin tapa completa
        const frontRailWidthMm = 100;
        const golaShiftMm = golaSystem !== 'none' ? 28 : 0;
        const barRearX = Math.max(0, pw - golaShiftMm - frontRailWidthMm);
        const frontRailLayout = computeEdgeMinifixLayout(frontRailWidthMm, 'dowel_outer');
        frontRailLayout.points.forEach((pt, xIdx) => {
          const xPos = barRearX + pt.positionMm;
          if (xPos > 4 && xPos < pw - 4) {
            drills.push({
              id: `dr-${pt.kind === 'minifix' ? 'minifix' : 'dowel'}-lat-frontrail-${xIdx}`,
              type: pt.kind === 'minifix' ? 'minifix_bolt_8' : 'dowel_8',
              face: 'face_A',
              x: xPos,
              y: yTop,
              diameter: pt.kind === 'minifix' ? HAFELE_MINIFIX_SPEC.bolt.diameterMm : HAFELE_MINIFIX_SPEC.dowel.diameterMm,
              depth: pt.kind === 'minifix' ? HAFELE_MINIFIX_SPEC.bolt.faceDrillDepthMm : HAFELE_MINIFIX_SPEC.dowel.faceDrillDepthMm,
              label: pt.kind === 'minifix' ? `${mfBoltLabel} (Barra Frontal)` : `${dowelLabel} (Barra Frontal)`
            });
          }
        });
      }

      // 1.2.3 Unión con Trasera Melamina 15/18mm (conservando retranqueo = espesor de casco)
      if (isMelamineBackCabinet) {
        const backAxisX = computeMelamineBackBoltAxisXMm(th, resolvedBackThickMm);
        const backInnerHeightMm = Math.max(0, hasFullTop ? pl - 2 * th : pl - th);
        const backVertLayout = computeEdgeMinifixLayout(backInnerHeightMm, 'minifix_outer');
        backVertLayout.points.forEach((pt, bIdx) => {
          const yPos = th + pt.positionMm;
          if (yPos > 4 && yPos < pl - 4 && backAxisX > 4 && backAxisX < pw - 4) {
            drills.push({
              id: `dr-${pt.kind === 'minifix' ? 'minifix' : 'dowel'}-lat-back-${bIdx}`,
              type: pt.kind === 'minifix' ? 'minifix_bolt_8' : 'dowel_8',
              face: 'face_A',
              x: backAxisX,
              y: yPos,
              diameter: pt.kind === 'minifix' ? HAFELE_MINIFIX_SPEC.bolt.diameterMm : HAFELE_MINIFIX_SPEC.dowel.diameterMm,
              depth: pt.kind === 'minifix' ? HAFELE_MINIFIX_SPEC.bolt.faceDrillDepthMm : HAFELE_MINIFIX_SPEC.dowel.faceDrillDepthMm,
              label: pt.kind === 'minifix'
                ? `${mfBoltLabel} (Trasera ${resolvedBackThickMm}mm)`
                : (pt.standalone ? `${dowelLabel} Intermedio (Trasera)` : `${dowelLabel} (Trasera)`)
            });
          }
        });
      } else if (cab) {
        // 1.2.4 Unión con Barras de Refuerzo Traseras (cuando trasera es Durolac 3mm, ubicadas en el retranqueo 0..th)
        const railAxisX = HAFELE_MINIFIX_SPEC.housing.axisOffsetAMm;
        const railCenterYs = computeDurolacBackRailCenterYsMm(cab.type, cab.variant, pl, th);
        const railEdgeLayout = computeEdgeMinifixLayout(100, 'minifix_outer');
        railCenterYs.forEach((centerY, rIdx) => {
          railEdgeLayout.points.forEach((pt, pIdx) => {
            const yPos = centerY - 50 + pt.positionMm;
            if (yPos > 4 && yPos < pl - 4 && railAxisX > 4 && railAxisX < pw - 4) {
              drills.push({
                id: `dr-${pt.kind === 'minifix' ? 'minifix' : 'dowel'}-lat-backrail-${rIdx}-${pIdx}`,
                type: pt.kind === 'minifix' ? 'minifix_bolt_8' : 'dowel_8',
                face: 'face_A',
                x: railAxisX,
                y: yPos,
                diameter: pt.kind === 'minifix' ? HAFELE_MINIFIX_SPEC.bolt.diameterMm : HAFELE_MINIFIX_SPEC.dowel.diameterMm,
                depth: pt.kind === 'minifix' ? HAFELE_MINIFIX_SPEC.bolt.faceDrillDepthMm : HAFELE_MINIFIX_SPEC.dowel.faceDrillDepthMm,
                label: pt.kind === 'minifix'
                  ? `${mfBoltLabel} (Barra Refuerzo Trasera)`
                  : `${dowelLabel} (Barra Refuerzo Trasera)`
              });
            }
          });
        });
      }
    } else {
      // Spax pasante Ø5 mm
      [Math.round(th / 2), Math.round(pl - th / 2)].forEach((yRef, idx) => {
        [50, pw - 50].forEach((xPos, xIdx) => {
          drills.push({
            id: `dr-spax-lat-${idx}-${xIdx}`,
            type: 'screw_confirmat_5',
            face: 'face_A',
            x: xPos,
            y: yRef,
            diameter: 5,
            depth: th,
            label: 'Perforación Pasante Spax Ø5'
          });
        });
      });
    }

    // 1.3 Contraplacas de Bisagras (para muebles con puertas)
    const hasDoors = cab ? (!cab.variant?.includes('drawers') && !cab.variant?.includes('pot') && !cab.variant?.includes('open') && !cab.variant?.includes('wine')) : true;
    if (hasDoors) {
      // Contraplaca Häfele / Estándar: a 37 mm del canto frontal (80 mm en bordes si lleva Riñón Starax A-5)
      const hingeX = pw - 37;
      const hingeEdgeOffset = blindCornerDrillingSpec?.cncBlindCornerDrilling?.doorHingeOffsetMm ?? 100;
      const hingeYs: number[] = [hingeEdgeOffset, pl - hingeEdgeOffset];
      if (pl >= 950) hingeYs.push(Math.round(pl / 2));
      if (pl >= 1600) hingeYs.push(Math.round(pl * 0.25), Math.round(pl * 0.75));

      hingeYs.forEach((yHinge, hIdx) => {
        // Cada contraplaca lleva 2 agujeros distanciados 32 mm en vertical (Sistema 32)
        drills.push({
          id: `dr-hinge-plate-${hIdx}-1`,
          type: 'hinge_plate_5',
          face: 'face_A',
          x: hingeX,
          y: yHinge - 16,
          diameter: 5,
          depth: 11,
          label: hardwareBrand === 'Hafele' ? 'Base Bisagra Häfele Metalla Ø5' : 'Base Bisagra Ø5'
        });
        drills.push({
          id: `dr-hinge-plate-${hIdx}-2`,
          type: 'hinge_plate_5',
          face: 'face_A',
          x: hingeX,
          y: yHinge + 16,
          diameter: 5,
          depth: 11,
          label: hardwareBrand === 'Hafele' ? 'Base Bisagra Häfele Metalla Ø5' : 'Base Bisagra Ø5'
        });
      });
    }

    // 1.4 Perforaciones para Correderas Ocultas (Häfele Matrix Runner / Provelcar)
    const isDrawerCab = cab && (cab.variant === '4_drawers' || cab.variant === '2_pot_drawers' || cab.variant === '2_drawers_1_pot' || cab.variant === '1_door_1_drawer' || cab.variant === 'tall_inner_drawers');
    if (isDrawerCab) {
      const drawerCount = cab.variant === '4_drawers' ? 4 : cab.variant === '2_drawers_1_pot' ? 3 : cab.variant === '2_pot_drawers' ? 2 : cab.variant === 'tall_inner_drawers' ? 4 : 1;
      const drawerPitch = Math.round((pl - 40) / drawerCount);
      const slideX1 = pw - 37; // Primera fijación a 37 mm del frente
      const slideX2 = pw - 229; // Segunda fijación a 37 + 192 mm (múltiplo 32)
      const slideX3 = pw - 325; // Tercera fijación a 37 + 288 mm

      for (let d = 0; d < drawerCount; d++) {
        const slideY = Math.round(25 + d * drawerPitch);
        [slideX1, slideX2, slideX3].forEach((sx, sIdx) => {
          if (sx > 40) {
            drills.push({
              id: `dr-slide-${d}-${sIdx}`,
              type: 'slide_hole_5',
              face: 'face_A',
              x: sx,
              y: slideY,
              diameter: 5,
              depth: 12,
              label: hardwareBrand === 'Hafele' ? 'Guía Häfele Matrix Runner Ø5' : 'Guía Corredera Oculta Ø5'
            });
          }
        });
      }
    }

    // 1.45 Perforaciones para Soportes de Repisa Regulables (Pitones Ø5mm + Regulación ±64mm)
    if (cab && cab.type !== 'decoration' && !cab.variant?.startsWith('deco_') && !cab.variant?.includes('wine_rack')) {
      const shelfElevationsCm = isCabinetWithDoors(cab)
        ? getResolvedCabinetShelfElevations(cab, th / 10)
        : (cab.variant === 'wall_open' || (cab.type === 'wall' && cab.variant === 'open'))
          ? [(pl / 10) * 0.33, (pl / 10) * 0.66]
          : cab.variant === 'tall_inner_drawers'
            ? [115, 150, 180].filter((h) => h < pl / 10 - 5)
            : ((cab.variant === 'wall_lift_up' || (cab.variant === 'wall_over_fridge' && cab.overFridgeFrontType === 'lift_up')) && pl / 10 > 50)
              ? [(pl / 10) / 2]
              : (cab.variant === 'wall_microwave_niche' && (pl / 10 - 38) > 45)
                ? [38 + (pl / 10 - 38) / 2]
                : (cab.variant === 'wall_hood_new_flow' && (pl / 10 - 17.6) > 40)
                  ? [17.6 + (pl / 10 - 17.6) / 2]
                  : [];

      if (shelfElevationsCm.length > 0) {
        const xFrontPin = pw - 37;
        const xRearPin = isMelamineBackCabinet
          ? Math.max(50, Math.round(computeMelamineBackBoltAxisXMm(th, resolvedBackThickMm) + 24))
          : 50;
        const pinXs = xFrontPin - xRearPin >= 60 ? [xRearPin, xFrontPin] : [Math.round(pw / 2)];
        const pinDepth = Math.min(9, Math.max(6, th - 4));
        const emittedPinKeys = new Set<string>();
        const regOffsets = [
          { dy: -64, tag: 'down64', desc: '-64mm Regulación' },
          { dy: 0, tag: 'base', desc: 'Posición Base' },
          { dy: 64, tag: 'up64', desc: '+64mm Regulación' },
        ];

        shelfElevationsCm.forEach((elevCm, sIdx) => {
          const yCenter = Math.round(elevCm * 10 - th / 2 - 2.5);
          regOffsets.forEach(({ dy, tag, desc }) => {
            const yPin = yCenter + dy;
            if (yPin < th + 25 || yPin > pl - th - 25) return;
            pinXs.forEach((xPos, xIdx) => {
              if (xPos < 15 || xPos > pw - 15) return;
              const dupKey = `${xPos}:${yPin}`;
              if (emittedPinKeys.has(dupKey)) return;
              const collidesExisting = drills.some(
                (d) =>
                  d.face === 'face_A' &&
                  Math.abs(d.x - xPos) < 10 &&
                  Math.abs(d.y - yPin) < 14
              );
              if (collidesExisting) return;
              emittedPinKeys.add(dupKey);
              drills.push({
                id: `dr-shelf-pin-${sIdx}-${tag}-${xIdx}`,
                type: 'shelf_pin_5',
                face: 'face_A',
                x: xPos,
                y: yPin,
                diameter: 5,
                depth: pinDepth,
                label: `Soporte Repisa Ø5mm (${desc})`,
              });
            });
          });
        });
      }
    }

    // 1.5 Destajes Paramétricos Perfil Gola
    if ((golaSystem === 'aluminum' || golaSystem === 'black') && isBaseOrIsland) {
      // Destaje Gola L Superior: 58mm x 26mm en la esquina superior frontal
      pockets.push({
        id: 'pkt-gola-l',
        name: 'Destaje CNC Riel Gola L (58x26mm)',
        x: pw - 26,
        y: pl - 58,
        width: 26,
        height: 58,
        depth: th
      });

      // Destaje Gola C Intermedio para cajones (68mm x 26mm)
      const hasGolaC = cab && (cab.variant === '1_door_1_drawer' || cab.variant === '2_pot_drawers' || cab.variant === '4_drawers' || cab.variant === '2_drawers_1_pot');
      if (hasGolaC) {
        const golaCY = Math.round(pl * 0.65);
        pockets.push({
          id: 'pkt-gola-c',
          name: 'Destaje CNC Riel Gola C (68x26mm)',
          x: pw - 26,
          y: golaCY - 34,
          width: 26,
          height: 68,
          depth: th
        });
      }
    }

    // 1.6 Perforaciones CNC Riel A (Starax Riñón Extraíble Esquinero Ciego, A = 26 mm desde frente, H = 32..544 mm sobre piso)
    if (blindCornerDrillingSpec?.cncBlindCornerDrilling) {
      const cfg = blindCornerDrillingSpec.cncBlindCornerDrilling;
      const targetSideLabel =
        cfg.direction === 'left' ? 'Solo Lateral Izquierdo (lado puerta)' : 'Solo Lateral Derecho (lado puerta)';
      const isWrongNamedSide =
        (cfg.direction === 'left' && partLabel.includes('derech')) ||
        (cfg.direction === 'right' && partLabel.includes('izquierd'));
      if (!isWrongNamedSide) {
        const railAPoints = computeBlindCornerRailADrillsMm(blindCornerDrillingSpec, pw, pl, th);
        railAPoints.forEach((pt, idx) => {
          drills.push({
            id: `dr-acc-${blindCornerDrillingSpec.id}-railA-${idx}`,
            type: 'slide_hole_5',
            face: 'face_A',
            x: pt.x,
            y: pt.y,
            diameter: cfg.pilotDiameterMm,
            depth: cfg.pilotDepthMm,
            label: `Riel A ${blindCornerDrillingSpec.shortLabel} (${blindCornerDrillingSpec.sku}) · ${targetSideLabel} · A=${cfg.railAOffsetFromFrontMm}mm · H=${pt.heightFromFloorMm}mm`
          });
        });
      }
    }
  }

  // 2. PUERTAS BATIENTES
  if (isDoor) {
    // Cazoletas de bisagra Ø35 mm x 12.5 mm a 21.5 mm del borde (80 mm en bordes si lleva Riñón Starax A-5)
    // Respeta cab.hingeSide / cab.doorHingeSides para espejar bisagras y tirador
    const resolvedHingeSide = cab?.doorHingeSides?.['door-0'] || cab?.hingeSide || 'left';
    const isRightHinged = resolvedHingeSide === 'right';
    const hingeX = isRightHinged ? (pw - 21.5) : 21.5;
    const hingeScrewX = isRightHinged ? (hingeX - 9.5) : (hingeX + 9.5);
    const doorHingeOffset = blindCornerDrillingSpec?.cncBlindCornerDrilling?.doorHingeOffsetMm ?? 100;
    const hingeYs: number[] = [doorHingeOffset, pl - doorHingeOffset];
    if (pl >= 950) hingeYs.push(Math.round(pl / 2));
    if (pl >= 1600) hingeYs.push(Math.round(pl * 0.25), Math.round(pl * 0.75));

    hingeYs.forEach((yHinge, hIdx) => {
      drills.push({
        id: `dr-hinge-cup-${hIdx}`,
        type: 'hinge_cup_35',
        face: 'face_A',
        x: hingeX,
        y: yHinge,
        diameter: 35,
        depth: 12.5,
        label: hardwareBrand === 'Hafele' ? 'Cazoleta Häfele Metalla Ø35mm' : 'Cazoleta Bisagra Ø35mm'
      });
      // Perforaciones para tornillos de fijación de cazoleta (paso 45mm o 48mm entre centros, a 9.5mm de distancia)
      drills.push({
        id: `dr-hinge-screw-${hIdx}-1`,
        type: 'slide_hole_5',
        face: 'face_A',
        x: hingeScrewX,
        y: yHinge - 22.5,
        diameter: 2.5,
        depth: 10,
        label: 'Tornillo Cazoleta Ø2.5'
      });
      drills.push({
        id: `dr-hinge-screw-${hIdx}-2`,
        type: 'slide_hole_5',
        face: 'face_A',
        x: hingeScrewX,
        y: yHinge + 22.5,
        diameter: 2.5,
        depth: 10,
        label: 'Tornillo Cazoleta Ø2.5'
      });
    });

    // Perforaciones para Tirador (lado opuesto a bisagras si no hay gola y requiere taladros pasantes)
    const effectiveHandle = cab?.handleConfig || handleConfig;
    if (golaSystem === 'none' && effectiveHandle && effectiveHandle.model !== 'none') {
      const isSingleHole = effectiveHandle.model === 'balin' || effectiveHandle.model === 'berlin';
      const isRearPestana = effectiveHandle.model === 'ce' || effectiveHandle.model === 'oslo';
      const handleX = isRightHinged ? 45 : (pw - 45);
      const handleCenterY = 70;

      if (!isRearPestana) {
        if (isSingleHole) {
          drills.push({
            id: 'dr-handle-0',
            type: 'handle_hole',
            face: 'face_A',
            x: handleX,
            y: handleCenterY,
            diameter: 4.5,
            depth: th,
            label: `Tirador Ø4.5mm Pasante (${effectiveHandle.model.toUpperCase()})`
          });
        } else {
          const hLen = effectiveHandle.lengthMm || 128;
          [handleCenterY, handleCenterY + hLen].forEach((yPos, hIdx) => {
            drills.push({
              id: `dr-handle-${hIdx}`,
              type: 'handle_hole',
              face: 'face_A',
              x: handleX,
              y: yPos,
              diameter: 4.5,
              depth: th,
              label: `Tirador 2x Ø4.5mm Pasante (${effectiveHandle.model.toUpperCase()} ${hLen}mm)`
            });
          });
        }
      }
    }
  }

  // 3. PISOS, TECHOS Y BASES HORIZONTALES
  if (isPiso || isTecho || isRepisa) {
    // Ranura posterior coincidente para el fondo Durolac 3mm (omitida cuando la trasera es melamina 15/18mm)
    if (!isRepisa && !isMelamineBackCabinet) {
      grooves.push({
        id: 'grv-back-horiz',
        name: 'Ranura Fondo Durolac 4mm',
        face: 'face_A',
        x1: 18,
        y1: 0,
        x2: 18,
        y2: pl,
        width: 4,
        depth: 8
      });
    }

    if (assemblyType === 'minifix' && !isRepisa) {
      // 3.1 Cajas excéntricas Häfele 262.26.132 (Ø15 x 12mm a B = 24mm) + paso perno canto Ø8 + tarugos canto Ø8
      const endLayout = computeEdgeMinifixLayout(pw, 'dowel_outer');
      const boxOffsetB = HAFELE_MINIFIX_SPEC.housing.drillingDistanceBMm;
      const ends: Array<{ edge: 'edge_W2' | 'edge_W1'; edgeY: number; boxY: number; tag: string }> = [
        { edge: 'edge_W2', edgeY: 0, boxY: boxOffsetB, tag: 'izq' },
        { edge: 'edge_W1', edgeY: pl, boxY: pl - boxOffsetB, tag: 'der' },
      ];

      ends.forEach(({ edge, edgeY, boxY, tag }) => {
        endLayout.points.forEach((pt, xIdx) => {
          if (pt.kind === 'minifix') {
            if (boxY > 7.5 && boxY < pl - 7.5 && pt.positionMm > 7.5 && pt.positionMm < pw - 7.5) {
              drills.push({
                id: `dr-minifix-box-${tag}-${xIdx}`,
                type: 'minifix_15',
                face: 'face_A',
                x: pt.positionMm,
                y: boxY,
                diameter: HAFELE_MINIFIX_SPEC.housing.diameterMm,
                depth: HAFELE_MINIFIX_SPEC.housing.depthMm,
                label: mfHousingLabel
              });
            }
            drills.push({
              id: `dr-minifix-edge-${tag}-${xIdx}`,
              type: 'minifix_bolt_8',
              face: edge,
              x: pt.positionMm,
              y: edgeY,
              diameter: HAFELE_MINIFIX_SPEC.housing.edgeBoltDiameterMm,
              depth: HAFELE_MINIFIX_SPEC.housing.edgeBoltDepthMm,
              label: mfEdgeBoltLabel
            });
          } else {
            drills.push({
              id: `dr-dowel-edge-${tag}-${xIdx}`,
              type: 'dowel_8',
              face: edge,
              x: pt.positionMm,
              y: edgeY,
              diameter: HAFELE_MINIFIX_SPEC.dowel.diameterMm,
              depth: HAFELE_MINIFIX_SPEC.dowel.edgeDrillDepthMm,
              label: pt.standalone ? `${dowelLabel} (Intermedio)` : dowelLabel
            });
          }
        });
      });

      // 3.2 Perforaciones espejo en cara interior para Trasera Melamina 15/18mm (conservando retranqueo)
      if (isMelamineBackCabinet) {
        const backAxisX = computeMelamineBackBoltAxisXMm(th, resolvedBackThickMm);
        const backHorizLayout = computeEdgeMinifixLayout(pl, 'dowel_outer');
        backHorizLayout.points.forEach((pt, bIdx) => {
          if (pt.positionMm > 4 && pt.positionMm < pl - 4 && backAxisX > 4 && backAxisX < pw - 4) {
            drills.push({
              id: `dr-${pt.kind === 'minifix' ? 'minifix' : 'dowel'}-horiz-back-${bIdx}`,
              type: pt.kind === 'minifix' ? 'minifix_bolt_8' : 'dowel_8',
              face: 'face_A',
              x: backAxisX,
              y: pt.positionMm,
              diameter: pt.kind === 'minifix' ? HAFELE_MINIFIX_SPEC.bolt.diameterMm : HAFELE_MINIFIX_SPEC.dowel.diameterMm,
              depth: pt.kind === 'minifix' ? HAFELE_MINIFIX_SPEC.bolt.faceDrillDepthMm : HAFELE_MINIFIX_SPEC.dowel.faceDrillDepthMm,
              label: pt.kind === 'minifix'
                ? `${mfBoltLabel} (Trasera ${resolvedBackThickMm}mm)`
                : (pt.standalone ? `${dowelLabel} Intermedio (Trasera)` : `${dowelLabel} (Trasera)`)
            });
          }
        });
      }
    }

    // 3.3 Perforaciones de fijación en Piso para Accesorios Interiores (ej. Basurero Extraíble 40L DPH DB20AS)
    if (isPiso && cab && Array.isArray(cab.accessories) && cab.accessories.length > 0) {
      const resolvedDoorHingeSide: 'left' | 'right' =
        cab.doorHingeSides?.['door-0'] || cab.hingeSide || 'left';
      cab.accessories.forEach((accId) => {
        const accSpec = getAccessorySpecById(accId);
        if (!accSpec?.cncFloorDrilling) return;
        const floorPoints = computeAccessoryFloorDrillsMm(
          accSpec,
          pw,
          pl,
          resolvedDoorHingeSide
        );
        floorPoints.forEach((pt, idx) => {
          drills.push({
            id: `dr-acc-${accSpec.id}-${pt.railTag}-${pt.rowTag}-${idx}`,
            type: 'slide_hole_5',
            face: 'face_A',
            x: pt.x,
            y: pt.y,
            diameter: accSpec.cncFloorDrilling!.pilotDiameterMm,
            depth: accSpec.cncFloorDrilling!.pilotDepthMm,
            label: `Fijación ${accSpec.shortLabel} (${accSpec.sku}) Ø${accSpec.cncFloorDrilling!.pilotDiameterMm} · ${accSpec.cncFloorDrilling!.screwSpec}`
          });
        });
      });
    }
  }

  // 3B. BARRAS DE REFUERZO TRASERAS (Durolac) Y BARRA FRONTAL SUPERIOR
  if (isStructuralRail && assemblyType === 'minifix') {
    const railOrder = isBackRail ? 'minifix_outer' : 'dowel_outer';
    const railEndLayout = computeEdgeMinifixLayout(pw, railOrder);
    const boxOffsetB = HAFELE_MINIFIX_SPEC.housing.drillingDistanceBMm;
    const railEnds: Array<{ edge: 'edge_W2' | 'edge_W1'; edgeY: number; boxY: number; tag: string }> = [
      { edge: 'edge_W2', edgeY: 0, boxY: boxOffsetB, tag: 'izq' },
      { edge: 'edge_W1', edgeY: pl, boxY: pl - boxOffsetB, tag: 'der' },
    ];

    railEnds.forEach(({ edge, edgeY, boxY, tag }) => {
      railEndLayout.points.forEach((pt, xIdx) => {
        if (pt.kind === 'minifix') {
          if (boxY > 7.5 && boxY < pl - 7.5 && pt.positionMm > 7.5 && pt.positionMm < pw - 7.5) {
            drills.push({
              id: `dr-minifix-rail-box-${tag}-${xIdx}`,
              type: 'minifix_15',
              face: 'face_A',
              x: pt.positionMm,
              y: boxY,
              diameter: HAFELE_MINIFIX_SPEC.housing.diameterMm,
              depth: HAFELE_MINIFIX_SPEC.housing.depthMm,
              label: mfHousingLabel
            });
          }
          drills.push({
            id: `dr-minifix-rail-edge-${tag}-${xIdx}`,
            type: 'minifix_bolt_8',
            face: edge,
            x: pt.positionMm,
            y: edgeY,
            diameter: HAFELE_MINIFIX_SPEC.housing.edgeBoltDiameterMm,
            depth: HAFELE_MINIFIX_SPEC.housing.edgeBoltDepthMm,
            label: mfEdgeBoltLabel
          });
        } else {
          drills.push({
            id: `dr-dowel-rail-edge-${tag}-${xIdx}`,
            type: 'dowel_8',
            face: edge,
            x: pt.positionMm,
            y: edgeY,
            diameter: HAFELE_MINIFIX_SPEC.dowel.diameterMm,
            depth: HAFELE_MINIFIX_SPEC.dowel.edgeDrillDepthMm,
            label: dowelLabel
          });
        }
      });
    });
  }

  // 3C. TRASERA DE MELAMINA 15 / 18mm (Matriz Minifix_-_tarugos.dxf + Häfele C100 B = 24mm)
  if (isBack && th >= 12 && assemblyType === 'minifix') {
    const boxOffsetB = HAFELE_MINIFIX_SPEC.housing.drillingDistanceBMm;

    const verticalLayout = computeEdgeMinifixLayout(pw, 'minifix_outer');
    const lateralEdges: Array<{ edge: 'edge_W2' | 'edge_W1'; edgeY: number; boxY: number; tag: string }> = [
      { edge: 'edge_W2', edgeY: 0, boxY: boxOffsetB, tag: 'lat-izq' },
      { edge: 'edge_W1', edgeY: pl, boxY: pl - boxOffsetB, tag: 'lat-der' },
    ];
    lateralEdges.forEach(({ edge, edgeY, boxY, tag }) => {
      verticalLayout.points.forEach((pt, idx) => {
        if (pt.kind === 'minifix') {
          if (boxY > 7.5 && boxY < pl - 7.5 && pt.positionMm > 7.5 && pt.positionMm < pw - 7.5) {
            drills.push({
              id: `dr-minifix-back-box-${tag}-${idx}`,
              type: 'minifix_15',
              face: 'face_A',
              x: pt.positionMm,
              y: boxY,
              diameter: HAFELE_MINIFIX_SPEC.housing.diameterMm,
              depth: HAFELE_MINIFIX_SPEC.housing.depthMm,
              label: mfHousingLabel
            });
          }
          drills.push({
            id: `dr-minifix-back-edge-${tag}-${idx}`,
            type: 'minifix_bolt_8',
            face: edge,
            x: pt.positionMm,
            y: edgeY,
            diameter: HAFELE_MINIFIX_SPEC.housing.edgeBoltDiameterMm,
            depth: HAFELE_MINIFIX_SPEC.housing.edgeBoltDepthMm,
            label: mfEdgeBoltLabel
          });
        } else {
          drills.push({
            id: `dr-dowel-back-edge-${tag}-${idx}`,
            type: 'dowel_8',
            face: edge,
            x: pt.positionMm,
            y: edgeY,
            diameter: HAFELE_MINIFIX_SPEC.dowel.diameterMm,
            depth: HAFELE_MINIFIX_SPEC.dowel.edgeDrillDepthMm,
            label: pt.standalone ? `${dowelLabel} (Intermedio)` : dowelLabel
          });
        }
      });
    });

    const horizontalLayout = computeEdgeMinifixLayout(pl, 'dowel_outer');
    const horizEdges: Array<{ edge: 'edge_L1' | 'edge_L2'; edgeX: number; boxX: number; tag: string }> = [
      { edge: 'edge_L1', edgeX: 0, boxX: boxOffsetB, tag: 'piso' },
    ];
    if (hasFullTop) {
      horizEdges.push({ edge: 'edge_L2', edgeX: pw, boxX: pw - boxOffsetB, tag: 'techo' });
    }
    horizEdges.forEach(({ edge, edgeX, boxX, tag }) => {
      horizontalLayout.points.forEach((pt, idx) => {
        if (pt.kind === 'minifix') {
          if (boxX > 7.5 && boxX < pw - 7.5 && pt.positionMm > 7.5 && pt.positionMm < pl - 7.5) {
            drills.push({
              id: `dr-minifix-back-box-${tag}-${idx}`,
              type: 'minifix_15',
              face: 'face_A',
              x: boxX,
              y: pt.positionMm,
              diameter: HAFELE_MINIFIX_SPEC.housing.diameterMm,
              depth: HAFELE_MINIFIX_SPEC.housing.depthMm,
              label: mfHousingLabel
            });
          }
          drills.push({
            id: `dr-minifix-back-edge-${tag}-${idx}`,
            type: 'minifix_bolt_8',
            face: edge,
            x: edgeX,
            y: pt.positionMm,
            diameter: HAFELE_MINIFIX_SPEC.housing.edgeBoltDiameterMm,
            depth: HAFELE_MINIFIX_SPEC.housing.edgeBoltDepthMm,
            label: mfEdgeBoltLabel
          });
        } else {
          drills.push({
            id: `dr-dowel-back-edge-${tag}-${idx}`,
            type: 'dowel_8',
            face: edge,
            x: edgeX,
            y: pt.positionMm,
            diameter: HAFELE_MINIFIX_SPEC.dowel.diameterMm,
            depth: HAFELE_MINIFIX_SPEC.dowel.edgeDrillDepthMm,
            label: pt.standalone ? `${dowelLabel} (Intermedio)` : dowelLabel
          });
        }
      });
    });
  }

  // 3C. PANEL CIEGO DE ESQUINERO (Perforaciones Riel B Starax Riñón Extraíble, B = 76 mm desde abertura, H = 32..544 mm)
  if (isPanelCiego && blindCornerDrillingSpec?.cncBlindCornerDrilling) {
    const cfg = blindCornerDrillingSpec.cncBlindCornerDrilling;
    const railBPoints = computeBlindCornerRailBDrillsMm(blindCornerDrillingSpec, pw, pl);
    railBPoints.forEach((pt, idx) => {
      drills.push({
        id: `dr-acc-${blindCornerDrillingSpec.id}-railB-${idx}`,
        type: 'slide_hole_5',
        face: 'face_A',
        x: pt.x,
        y: pt.y,
        diameter: cfg.pilotDiameterMm,
        depth: cfg.pilotDepthMm,
        label: `Riel B ${blindCornerDrillingSpec.shortLabel} (${blindCornerDrillingSpec.sku}) · Cara Interior Panel Ciego · B=${cfg.railBOffsetFromOpeningMm}mm · H=${pt.heightFromFloorMm}mm`
      });
    });
  }

  // 4. FRENTES DE CAJÓN
  if (isDrawerFront) {
    // Enganche frontal para corredera oculta Häfele Matrix / Provelcar
    // 2 agujeros Ø2.5 / Ø4 para clip de enganche a 25 mm de los bordes laterales y a 15 mm de la base
    [25, pw - 25].forEach((xPos, xIdx) => {
      drills.push({
        id: `dr-drawer-clip-${xIdx}`,
        type: 'slide_hole_5',
        face: 'face_A',
        x: xPos,
        y: 15,
        diameter: 3.5,
        depth: 10,
        label: hardwareBrand === 'Hafele' ? 'Clip de Enganche Häfele Matrix' : 'Clip de Regulación Cajón'
      });
    });

    // Perforaciones para Tirador en Frente de Cajón (Omitido en verdulero ya que la abertura ovalada actúa como tirador)
    if (!isVeggieFront && golaSystem === 'none' && handleConfig && handleConfig.model !== 'none') {
      const isSingleHole = handleConfig.model === 'balin' || handleConfig.model === 'berlin';
      const isRearPestana = handleConfig.model === 'ce' || handleConfig.model === 'oslo';
      const cy = pl / 2;

      if (!isRearPestana) {
        if (isSingleHole) {
          drills.push({
            id: 'dr-drawer-handle-0',
            type: 'handle_hole',
            face: 'face_A',
            x: pw / 2,
            y: cy,
            diameter: 4.5,
            depth: th,
            label: `Tirador Cajón Ø4.5mm Pasante (${handleConfig.model.toUpperCase()})`
          });
        } else {
          const hLen = handleConfig.lengthMm || 128;
          if (pw >= hLen + 40) {
            [pw / 2 - hLen / 2, pw / 2 + hLen / 2].forEach((xPos, hIdx) => {
              drills.push({
                id: `dr-drawer-handle-${hIdx}`,
                type: 'handle_hole',
                face: 'face_A',
                x: xPos,
                y: cy,
                diameter: 4.5,
                depth: th,
                label: `Tirador Cajón 2x Ø4.5mm Pasante (${handleConfig.model.toUpperCase()} ${hLen}mm)`
              });
            });
          }
        }
      }
    }

    // Calado Ovalado Verdulero Pasante CNC en Frente
    if (isVeggieFront) {
      let cutW = Math.min(360, Math.max(220, Math.round(pw * 0.55)));
      let cutH = 70;
      const noteMatch = part.notes?.match(/(\d+)x(\d+)mm/);
      if (noteMatch) {
        cutW = parseInt(noteMatch[1], 10);
        cutH = parseInt(noteMatch[2], 10);
      }
      cutouts.push({
        id: 'cut-veggie-front',
        type: 'oval_stadium',
        name: `Calado Ovalado Verdulero ${cutW}x${cutH}mm`,
        x: (pw - cutW) / 2,
        y: (pl - cutH) / 2,
        width: cutW,
        height: cutH,
        radius: cutH / 2,
        depth: th,
        isThrough: true
      });
    }
  }

  // 5. CONTRAFRENTES DE CAJÓN (Calado estructural ampliado para atornillado desde atrás en verdulero)
  if (isContrafrente && isVeggieContrafrente) {
    const baseFrontW = cab ? (cab.width * 10 - 6) : pw;
    const baseVeggieW = Math.min(360, Math.max(220, Math.round(baseFrontW * 0.55)));
    let cutW = baseVeggieW + 40;
    let cutH = Math.min(pl - 10, 70 + 40);
    const noteMatch = part.notes?.match(/(\d+)x(\d+)mm/);
    if (noteMatch) {
      cutW = parseInt(noteMatch[1], 10);
      cutH = parseInt(noteMatch[2], 10);
    }
    if (cutW > pw - 20) cutW = pw - 20;
    if (cutH > pl - 10) cutH = Math.max(30, pl - 10);

    cutouts.push({
      id: 'cut-veggie-contrafrente',
      type: 'oval_stadium',
      name: `Calado CNC Contrafrente ${cutW}x${cutH}mm`,
      x: (pw - cutW) / 2,
      y: (pl - cutH) / 2,
      width: cutW,
      height: cutH,
      radius: cutH / 2,
      depth: th,
      isThrough: true
    });
  }

  // Identificador de pieza estandarizado
  const moduleTag = cab ? (cab.type === 'wall' ? 'A' : cab.type === 'tall' ? 'T' : cab.type === 'island' ? 'I' : 'B') : 'M';
  const partCode = `${moduleTag}-${(part.moduleIndex || 0) + 1}.${part.name.substring(0, 3).toUpperCase()}`;

  const frontsEdgeMm = edgeOptions?.frontsMm ?? 2.0;
  const cabsEdgeMm = edgeOptions?.cabinetsMm ?? 0.45;
  const isFrontOrCoverEdge = isDoor || isDrawerFront || part.materialCategory === 'doors' || part.materialCategory === 'cover';
  const appliedEdgeMm = isFrontOrCoverEdge ? frontsEdgeMm : cabsEdgeMm;

  return {
    partCode,
    partName: part.name,
    moduleTag: `${moduleTag}-${(part.moduleIndex || 0) + 1}`,
    moduleName: cab ? `${cab.type.toUpperCase()} ${cab.width * 10}x${cab.height * 10}mm` : 'Módulo Cocina',
    width: pw,
    length: pl,
    thickness: th,
    material: part.material || 'Melamina 18mm',
    grainDirection: part.grainDirection || 'vertical',
    edgeL1: !!part.edgeL1,
    edgeL2: !!part.edgeL2,
    edgeW1: !!part.edgeW1,
    edgeW2: !!part.edgeW2,
    edgeThicknessL1: part.edgeL1 ? appliedEdgeMm : 0,
    edgeThicknessL2: part.edgeL2 ? appliedEdgeMm : 0,
    edgeThicknessW1: part.edgeW1 ? appliedEdgeMm : 0,
    edgeThicknessW2: part.edgeW2 ? appliedEdgeMm : 0,
    notes: part.notes || '',
    drills,
    grooves,
    pockets,
    cutouts
  };
}
