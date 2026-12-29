import type { CabinetType } from '../store/kitchenStore';
import { findPerpendicularCabinetForCorner, getCornerFillerDims } from './kitchenCollision';

type Point2D = [number, number];

function getNominalSlideLengthCm(innerDepthMm: number): number {
  const availableNLs = [250, 300, 350, 400, 450, 500, 550];
  for (let i = availableNLs.length - 1; i >= 0; i--) {
    if (availableNLs[i] + 10 <= innerDepthMm) {
      return availableNLs[i] / 10;
    }
  }
  return 25;
}

export function getOpenableElementKeys(cab: CabinetType): string[] {
  if (cab.type === 'decoration' || cab.variant?.startsWith('deco_')) return [];
  const variant = cab.variant;
  if (
    variant === 'wall_open' ||
    variant === 'tall_open' ||
    variant === 'tall_terminal_shelves' ||
    variant === 'open' ||
    variant?.includes('wine_rack')
  ) {
    return [];
  }

  const effectiveVariant = getEffectiveVariant(cab);

  if (effectiveVariant === 'wall_hood_new_flow') {
    return ['door-0', 'door-1', 'hood-visor'];
  }
  if (
    effectiveVariant === '2_doors' ||
    effectiveVariant === 'wall_2_doors' ||
    effectiveVariant === 'tall_2_doors' ||
    effectiveVariant === 'base_sink_2_doors' ||
    effectiveVariant === 'sink_2_doors'
  ) {
    return ['door-0', 'door-1'];
  }
  if (
    effectiveVariant === '1_door' ||
    effectiveVariant === 'wall_1_door' ||
    effectiveVariant === 'tall_1_door' ||
    effectiveVariant === 'corner_blind' ||
    effectiveVariant.startsWith('corner_blind') ||
    effectiveVariant.startsWith('wall_corner_blind')
  ) {
    return ['door-0'];
  }
  if (effectiveVariant === 'tall_split_2_doors' || effectiveVariant === 'wall_lift_up_double') {
    return ['door-upper', 'door-lower'];
  }
  if (effectiveVariant === 'wall_microwave_niche' || effectiveVariant === 'wall_door_shelf') {
    return ['door-top'];
  }
  if (effectiveVariant === 'wall_lift_up') {
    return ['door-lift'];
  }
  if (effectiveVariant === 'corner_l' || effectiveVariant === 'base_corner_l') {
    return ['door-0', 'door-1'];
  }
  if (effectiveVariant === 'sink_u_drawer' || effectiveVariant === '2_pot_drawers') {
    return ['drawer-0', 'drawer-1'];
  }
  if (effectiveVariant === 'tall_inner_drawers') {
    return ['door-0', 'drawer-0', 'drawer-1', 'drawer-2', 'drawer-3'];
  }
  if (
    effectiveVariant === 'tall_oven_micro' ||
    effectiveVariant === 'tall_oven_vent' ||
    effectiveVariant === 'tall_microwave_niche'
  ) {
    if (effectiveVariant === 'tall_oven_micro' && cab.towerLowerType === 'drawers') {
      return ['drawer-0', 'drawer-1', 'door-top'];
    }
    return ['door-lower', 'door-top'];
  }
  if (effectiveVariant === '1_door_1_drawer') {
    return ['drawer-0', 'door-0'];
  }
  if (effectiveVariant === '4_drawers') {
    return ['drawer-0', 'drawer-1', 'drawer-2', 'drawer-3'];
  }
  if (
    effectiveVariant === '3_drawers_veggie' ||
    effectiveVariant === 'base_3_drawers_veggie' ||
    effectiveVariant === '2_drawers_1_pot'
  ) {
    return ['drawer-2', 'drawer-1', 'drawer-0'];
  }
  if (effectiveVariant === 'base_cooktop_3_drawers' || effectiveVariant === 'cooktop_3_drawers') {
    return ['drawer-1', 'drawer-0'];
  }
  if (effectiveVariant === 'spice_rack') {
    return ['drawer-0'];
  }
  if (cab.type === 'closet' || effectiveVariant.startsWith('closet_')) {
    const keys: string[] = [];
    const isClosetDoors = Boolean(
      cab.hasDoors || effectiveVariant === 'closet_2_doors' || effectiveVariant === 'closet_inner_drawers'
    );
    if (isClosetDoors) {
      if ((Number(cab.width) || 60) > 50) {
        keys.push('door-0', 'door-1');
      } else {
        keys.push('door-0');
      }
    }
    const effDrawersCount =
      cab.drawersCount !== undefined
        ? cab.drawersCount
        : effectiveVariant === 'closet_drawers'
        ? 4
        : effectiveVariant === 'closet_mixed' || effectiveVariant === 'closet_inner_drawers'
        ? 3
        : effectiveVariant === 'closet_2_doors'
        ? 2
        : 0;
    for (let i = 0; i < effDrawersCount; i++) {
      keys.push(`drawer-${i}`);
    }
    return keys;
  }

  return [];
}

export interface ElementOpeningVolume {
  cabinetId: string;
  elementKey: string;
  polygonXZ: Point2D[];
  yMin: number;
  yMax: number;
}

export interface ConflictingCabinetElements {
  cabinetId: string;
  elementKeys: string[];
}

const DEFAULT_THICKNESS_CM = 1.8;
const DEFAULT_GAP_CM = 0.3;
const DEFAULT_DOOR_MAX_ANGLE = Math.PI * 0.44;
const VERTICAL_OVERLAP_THRESHOLD_CM = 1.0;
const HORIZONTAL_PENETRATION_THRESHOLD_CM = 1.5;

function localToWorldXZ(cab: CabinetType, lx: number, lz: number): Point2D {
  const rot = Number(cab.rotation) || 0;
  const cos = Math.cos(rot);
  const sin = Math.sin(rot);
  const cx = Number(cab.position?.[0]) || 0;
  const cz = Number(cab.position?.[2]) || 0;
  return [
    cx + lx * cos + lz * sin,
    cz - lx * sin + lz * cos,
  ];
}

function cross2D(o: Point2D, a: Point2D, b: Point2D): number {
  return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
}

function computeConvexHull(points: Point2D[]): Point2D[] {
  if (points.length <= 3) return points;
  const sorted = [...points].sort((a, b) => (a[0] === b[0] ? a[1] - b[1] : a[0] - b[0]));

  const lower: Point2D[] = [];
  for (const p of sorted) {
    while (lower.length >= 2 && cross2D(lower[lower.length - 2], lower[lower.length - 1], p) <= 1e-6) {
      lower.pop();
    }
    lower.push(p);
  }

  const upper: Point2D[] = [];
  for (let i = sorted.length - 1; i >= 0; i--) {
    const p = sorted[i];
    while (upper.length >= 2 && cross2D(upper[upper.length - 2], upper[upper.length - 1], p) <= 1e-6) {
      upper.pop();
    }
    upper.push(p);
  }

  upper.pop();
  lower.pop();
  return lower.concat(upper);
}

function getPolygonPenetrationDepth(polyA: Point2D[], polyB: Point2D[]): number {
  if (polyA.length < 3 || polyB.length < 3) return 0;
  let minOverlap = Infinity;

  const checkAxes = (poly: Point2D[]) => {
    for (let i = 0; i < poly.length; i++) {
      const p1 = poly[i];
      const p2 = poly[(i + 1) % poly.length];
      const edgeX = p2[0] - p1[0];
      const edgeZ = p2[1] - p1[1];
      const len = Math.hypot(edgeX, edgeZ);
      if (len < 1e-6) continue;
      const axisX = -edgeZ / len;
      const axisZ = edgeX / len;

      let minA = Infinity;
      let maxA = -Infinity;
      for (const p of polyA) {
        const proj = p[0] * axisX + p[1] * axisZ;
        if (proj < minA) minA = proj;
        if (proj > maxA) maxA = proj;
      }

      let minB = Infinity;
      let maxB = -Infinity;
      for (const p of polyB) {
        const proj = p[0] * axisX + p[1] * axisZ;
        if (proj < minB) minB = proj;
        if (proj > maxB) maxB = proj;
      }

      const overlap = Math.min(maxA, maxB) - Math.max(minA, minB);
      if (overlap <= 0) return false;
      if (overlap < minOverlap) minOverlap = overlap;
    }
    return true;
  };

  if (!checkAxes(polyA)) return 0;
  if (!checkAxes(polyB)) return 0;
  return Number.isFinite(minOverlap) ? minOverlap : 0;
}

function buildLocalRectWorldPolygon(
  cab: CabinetType,
  xMin: number,
  xMax: number,
  zMin: number,
  zMax: number
): Point2D[] {
  const localCorners: Point2D[] = [
    [xMin, zMin],
    [xMax, zMin],
    [xMax, zMax],
    [xMin, zMax],
  ];
  return computeConvexHull(localCorners.map(([lx, lz]) => localToWorldXZ(cab, lx, lz)));
}

function buildSwingDoorWorldPolygon(
  cab: CabinetType,
  doorCenterX: number,
  doorW: number,
  frontZ: number,
  isRightHinge: boolean,
  maxAngle = DEFAULT_DOOR_MAX_ANGLE
): Point2D[] {
  const thickness = DEFAULT_THICKNESS_CM;
  const hingeX = isRightHinge ? doorCenterX + doorW / 2 : doorCenterX - doorW / 2;
  const hingeZ = frontZ - thickness / 2;
  const dir = isRightHinge ? -1 : 1;
  const steps = 5;

  const localPoints: Point2D[] = [[hingeX, hingeZ]];
  for (let i = 0; i <= steps; i++) {
    const phi = (maxAngle * i) / steps;
    const tipX = hingeX + dir * doorW * Math.cos(phi);
    const tipZ = hingeZ + doorW * Math.sin(phi);
    localPoints.push([tipX, tipZ]);
  }

  return computeConvexHull(localPoints.map(([lx, lz]) => localToWorldXZ(cab, lx, lz)));
}

function buildBiFoldCornerLWorldPolygon(cab: CabinetType): Point2D[] {
  const width = Number(cab.width) || 90;
  const thickness = DEFAULT_THICKNESS_CM;
  const gap = DEFAULT_GAP_CM;
  const doorW = Math.max(15, 30 - gap * 2);
  const pivot1X = width / 2 - gap;
  const pivot1Z = 15 + thickness / 2;
  const steps = 5;

  const localPoints: Point2D[] = [[pivot1X, pivot1Z]];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const rot1 = t * Math.PI * 0.52;
    const rot2 = t * -Math.PI * 0.48;
    const rotTotal = rot1 + rot2;

    const h2x = pivot1X - doorW * Math.cos(rot1);
    const h2z = pivot1Z + doorW * Math.sin(rot1);
    const tip2x = h2x + doorW * Math.sin(rotTotal);
    const tip2z = h2z + doorW * Math.cos(rotTotal);

    localPoints.push([h2x, h2z], [tip2x, tip2z]);
  }

  return computeConvexHull(localPoints.map(([lx, lz]) => localToWorldXZ(cab, lx, lz)));
}

function getResolvedDoorHingeIsRight(
  cab: CabinetType,
  doorKey: string,
  defaultSide: 'left' | 'right' = 'left'
): boolean {
  if (cab.doorHingeSides?.[doorKey]) {
    return cab.doorHingeSides[doorKey] === 'right';
  }
  if ((doorKey === 'door-0' || doorKey === 'door-top') && cab.hingeSide) {
    return cab.hingeSide === 'right';
  }
  return defaultSide === 'right';
}

function getEffectiveVariant(cab: CabinetType): string {
  const width = Number(cab.width) || 60;
  const isWidthOver60 = width > 60;
  if (cab.variant === 'wall_over_fridge') {
    return cab.overFridgeFrontType === 'lift_up' ? 'wall_lift_up' : 'wall_2_doors';
  }
  if (cab.variant === 'wall_1_door' && isWidthOver60) return 'wall_2_doors';
  return cab.variant || (isWidthOver60 ? '2_doors' : '1_door');
}

function getCabinetBaseY(cab: CabinetType): number {
  const height = Number(cab.height) || 80;
  const cy = Number(cab.position?.[1]) || height / 2;
  return cy - height / 2;
}

function getCabinetLegsHeight(cab: CabinetType, socleHeight: number): number {
  const isCloset = cab.type === 'closet';
  const isBaseOrTall = cab.type === 'base' || cab.type === 'tall' || cab.type === 'island';
  if (!isBaseOrTall && !isCloset) return 0;
  return isCloset ? (cab.closetSocleHeight ?? 7) : socleHeight;
}

export function isCabinetElementEffectivelyOpen(cab: CabinetType, elementKey: string): boolean {
  const variant = getEffectiveVariant(cab);
  const direct = (key: string) => cab.openElements?.[key] ?? cab.isOpen ?? false;

  if (variant === 'corner_l' || variant === 'base_corner_l') {
    return direct('door-0') || direct('door-1') || direct('door-l');
  }
  if (variant === 'wall_door_shelf' && (elementKey === 'door-top' || elementKey === 'door-0')) {
    return direct('door-top') || direct('door-0');
  }
  if (variant === 'tall_inner_drawers' && elementKey.startsWith('drawer-')) {
    return direct('door-0') && direct(elementKey);
  }
  if (cab.type === 'closet' || variant.startsWith('closet_')) {
    if (elementKey === 'door-0' || elementKey === 'door-left') {
      return direct('door-0') || direct('door-left');
    }
    if (elementKey === 'door-1' || elementKey === 'door-right') {
      return direct('door-1') || direct('door-right');
    }
    const isClosetDoors = Boolean(
      cab.hasDoors || variant === 'closet_2_doors' || variant === 'closet_inner_drawers'
    );
    if (isClosetDoors && elementKey.startsWith('drawer-')) {
      const isAnyDoorOpen =
        direct('door-0') || direct('door-1') || direct('door-left') || direct('door-right');
      return isAnyDoorOpen && direct(elementKey);
    }
  }
  return direct(elementKey);
}

export function expandCoupledCloseKeys(cab: CabinetType, elementKey: string): string[] {
  const variant = getEffectiveVariant(cab);
  if (
    (variant === 'corner_l' || variant === 'base_corner_l') &&
    (elementKey === 'door-0' || elementKey === 'door-1' || elementKey === 'door-l')
  ) {
    return ['door-0', 'door-1', 'door-l'];
  }
  if (variant === 'wall_door_shelf' && (elementKey === 'door-top' || elementKey === 'door-0')) {
    return ['door-top', 'door-0'];
  }
  if (cab.type === 'closet' || variant.startsWith('closet_')) {
    if (elementKey === 'door-0' || elementKey === 'door-left') {
      return ['door-0', 'door-left'];
    }
    if (elementKey === 'door-1' || elementKey === 'door-right') {
      return ['door-1', 'door-right'];
    }
  }
  return [elementKey];
}

export function getElementOpeningVolume(
  cab: CabinetType,
  elementKey: string,
  allCabinets: CabinetType[],
  socleHeight = 10
): ElementOpeningVolume | null {
  if (cab.type === 'decoration' || cab.variant?.startsWith('deco_')) return null;

  const width = Number(cab.width) || 60;
  const height = Number(cab.height) || 80;
  const depth = Number(cab.depth) || 60;
  const thickness = DEFAULT_THICKNESS_CM;
  const gap = DEFAULT_GAP_CM;
  const legsHeight = getCabinetLegsHeight(cab, socleHeight);
  const cabH = Math.max(10, height - legsHeight);
  const baseY = getCabinetBaseY(cab);
  const frontZ = depth / 2 - thickness / 2;
  const bodyDepth = depth - thickness;
  const effectiveVariant = getEffectiveVariant(cab);

  const makeVolume = (polygonXZ: Point2D[], localYMin: number, localYMax: number): ElementOpeningVolume => ({
    cabinetId: cab.id,
    elementKey,
    polygonXZ,
    yMin: baseY + localYMin,
    yMax: baseY + localYMax,
  });

  const makeDrawerVolume = (localYCenter: number, drawerH: number, openZOffset: number, drawerW = width - gap * 2) => {
    const halfW = Math.max(5, drawerW / 2);
    const zMin = depth / 2 - 1;
    const zMax = depth / 2 + Math.max(8, openZOffset);
    return makeVolume(
      buildLocalRectWorldPolygon(cab, -halfW, halfW, zMin, zMax),
      localYCenter - drawerH / 2,
      localYCenter + drawerH / 2
    );
  };

  const makeLiftUpVolume = (localYCenter: number, doorH: number, doorW = width - gap * 2) => {
    const halfW = Math.max(5, doorW / 2);
    const zMin = depth / 2 - 1;
    const zMax = depth / 2 + Math.max(10, doorH * Math.sin(Math.PI * 0.45));
    return makeVolume(
      buildLocalRectWorldPolygon(cab, -halfW, halfW, zMin, zMax),
      localYCenter - doorH / 2,
      localYCenter + doorH / 2
    );
  };

  const standardDrawerOffset = () => {
    const innerDepthMm = (bodyDepth - 1.5) * 10;
    const nominalLength = getNominalSlideLengthCm(innerDepthMm);
    return Math.max(12, nominalLength - 3);
  };

  // 1. Esquinero en L (Bi-fold acoplado)
  if (effectiveVariant === 'corner_l' || effectiveVariant === 'base_corner_l') {
    if (elementKey === 'door-0' || elementKey === 'door-1' || elementKey === 'door-l') {
      return makeVolume(buildBiFoldCornerLWorldPolygon(cab), legsHeight + gap, legsHeight + cabH - gap);
    }
    return null;
  }

  // 2. Esquinero ciego (Base y Aéreo)
  if (
    effectiveVariant === 'corner_blind' ||
    effectiveVariant === 'corner_blind_right' ||
    effectiveVariant === 'corner_blind_left' ||
    effectiveVariant === 'wall_corner_blind' ||
    effectiveVariant === 'wall_corner_blind_right' ||
    effectiveVariant === 'wall_corner_blind_left'
  ) {
    if (elementKey !== 'door-0') return null;
    const isWallCorner = effectiveVariant.startsWith('wall_corner_blind');
    const isRight = effectiveVariant !== 'corner_blind_left' && effectiveVariant !== 'wall_corner_blind_left';
    const perpCab = findPerpendicularCabinetForCorner(cab, allCabinets);
    const fallbackBlind = isWallCorner ? depth : 60;
    const resolvedBlindW =
      perpCab && perpCab.depth > 0
        ? perpCab.depth
        : cab.blindWidth && cab.blindWidth > 0
        ? cab.blindWidth
        : fallbackBlind;
    const { frontCm: fillerFrontW } = getCornerFillerDims(cab);
    const blindFaceW = resolvedBlindW + fillerFrontW;
    const doorW = Math.max(15, width - blindFaceW - gap * 2);
    const doorX = isRight ? -width / 2 + gap + doorW / 2 : width / 2 - gap - doorW / 2;
    const isRightHinge = getResolvedDoorHingeIsRight(cab, 'door-0', !isRight ? 'right' : 'left');
    return makeVolume(
      buildSwingDoorWorldPolygon(cab, doorX, doorW, frontZ, isRightHinge),
      legsHeight + gap,
      legsHeight + cabH - gap
    );
  }

  // 3. 1 puerta estándar (base, aéreo, torre)
  if (effectiveVariant === '1_door' || effectiveVariant === 'tall_1_door' || effectiveVariant === 'wall_1_door') {
    if (elementKey !== 'door-0') return null;
    const doorW = Math.max(10, width - gap * 2);
    const isRightHinge = getResolvedDoorHingeIsRight(cab, 'door-0', 'left');
    return makeVolume(
      buildSwingDoorWorldPolygon(cab, 0, doorW, frontZ, isRightHinge),
      legsHeight + gap,
      legsHeight + cabH - gap
    );
  }

  // 4. 2 puertas estándar (base, fregadero, aéreo, torre)
  if (
    effectiveVariant === '2_doors' ||
    effectiveVariant === 'tall_2_doors' ||
    effectiveVariant === 'wall_2_doors' ||
    effectiveVariant === 'base_sink_2_doors' ||
    effectiveVariant === 'sink_2_doors'
  ) {
    const doorW = Math.max(10, (width - gap * 3) / 2);
    if (elementKey === 'door-0') {
      const leftDoorX = -width / 2 + gap + doorW / 2;
      return makeVolume(
        buildSwingDoorWorldPolygon(cab, leftDoorX, doorW, frontZ, false),
        legsHeight + gap,
        legsHeight + cabH - gap
      );
    }
    if (elementKey === 'door-1') {
      const rightDoorX = width / 2 - gap - doorW / 2;
      return makeVolume(
        buildSwingDoorWorldPolygon(cab, rightDoorX, doorW, frontZ, true),
        legsHeight + gap,
        legsHeight + cabH - gap
      );
    }
    return null;
  }

  // 5. Campana integrada New Flow 60
  if (effectiveVariant === 'wall_hood_new_flow') {
    const visorH = 4.0;
    const doorH = Math.max(15, cabH - visorH - gap * 2);
    const doorW = Math.max(10, (width - gap * 3) / 2);
    if (elementKey === 'door-0') {
      return makeVolume(
        buildSwingDoorWorldPolygon(cab, -width / 4, doorW, frontZ, false),
        legsHeight + visorH + gap,
        legsHeight + visorH + gap + doorH
      );
    }
    if (elementKey === 'door-1') {
      return makeVolume(
        buildSwingDoorWorldPolygon(cab, width / 4, doorW, frontZ, true),
        legsHeight + visorH + gap,
        legsHeight + visorH + gap + doorH
      );
    }
    if (elementKey === 'hood-visor') {
      return makeDrawerVolume(legsHeight + visorH / 2, visorH, 16, width);
    }
    return null;
  }

  // 6. Aéreos elevables y nicho microondas / repisa
  if (effectiveVariant === 'wall_lift_up') {
    if (elementKey !== 'door-lift') return null;
    const doorH = Math.max(10, cabH - gap * 2);
    return makeLiftUpVolume(legsHeight + cabH / 2, doorH);
  }

  if (effectiveVariant === 'wall_lift_up_double') {
    const sectionH = Math.max(10, (cabH - gap * 3) / 2);
    if (elementKey === 'door-lower') {
      return makeLiftUpVolume(legsHeight + gap + sectionH / 2, sectionH);
    }
    if (elementKey === 'door-upper') {
      return makeLiftUpVolume(legsHeight + gap + sectionH + gap + sectionH / 2, sectionH);
    }
    return null;
  }

  if (effectiveVariant === 'wall_microwave_niche') {
    if (elementKey !== 'door-top') return null;
    const nicheH = 38;
    const topH = Math.max(20, cabH - nicheH - gap * 2);
    const topDoorH = Math.max(10, topH - gap * 2);
    const topY = legsHeight + nicheH + gap + topDoorH / 2;
    return makeLiftUpVolume(topY, topDoorH);
  }

  if (effectiveVariant === 'wall_door_shelf') {
    if (elementKey !== 'door-top' && elementKey !== 'door-0') return null;
    const nicheH = Math.min(30, Math.max(22, Math.round(cabH * 0.35)));
    const topH = Math.max(20, cabH - nicheH - gap);
    const topDoorH = Math.max(10, topH - gap * 2);
    const topY = legsHeight + nicheH + gap + topDoorH / 2;
    const isRightHinge = getResolvedDoorHingeIsRight(cab, 'door-top', 'left');
    return makeVolume(
      buildSwingDoorWorldPolygon(cab, 0, Math.max(10, width - gap * 2), frontZ, isRightHinge),
      topY - topDoorH / 2,
      topY + topDoorH / 2
    );
  }

  // 7. Torres (despensa dividida, hornos, nicho micro, cajones interiores)
  if (effectiveVariant === 'tall_split_2_doors') {
    const baseH = 70;
    const lowerDoorH = Math.max(10, baseH - gap * 2);
    const upperDoorH = Math.max(10, cabH - baseH - gap * 2);
    const doorW = Math.max(10, width - gap * 2);
    if (elementKey === 'door-lower') {
      return makeVolume(
        buildSwingDoorWorldPolygon(cab, 0, doorW, frontZ, getResolvedDoorHingeIsRight(cab, 'door-lower', 'left')),
        legsHeight + gap,
        legsHeight + gap + lowerDoorH
      );
    }
    if (elementKey === 'door-upper') {
      return makeVolume(
        buildSwingDoorWorldPolygon(cab, 0, doorW, frontZ, getResolvedDoorHingeIsRight(cab, 'door-upper', 'left')),
        legsHeight + baseH + gap,
        legsHeight + baseH + gap + upperDoorH
      );
    }
    return null;
  }

  if (
    effectiveVariant === 'tall_oven_micro' ||
    effectiveVariant === 'tall_oven_vent' ||
    effectiveVariant === 'tall_microwave_niche'
  ) {
    const baseH = effectiveVariant === 'tall_oven_micro' ? 60 : 70;
    const topStart =
      effectiveVariant === 'tall_microwave_niche'
        ? baseH + 45
        : baseH + 60 + 38;
    const topH = Math.max(10, cabH - topStart);
    const lowerDoorH = Math.max(10, baseH - gap * 2);
    const topDoorH = Math.max(10, topH - gap * 2);
    const doorW = Math.max(10, width - gap * 2);

    if (effectiveVariant === 'tall_oven_micro' && cab.towerLowerType === 'drawers') {
      const singleDrawerH = (baseH - gap * 3) / 2;
      if (elementKey === 'drawer-0') {
        return makeDrawerVolume(legsHeight + gap + singleDrawerH / 2, singleDrawerH, standardDrawerOffset());
      }
      if (elementKey === 'drawer-1') {
        return makeDrawerVolume(
          legsHeight + gap + singleDrawerH + gap + singleDrawerH / 2,
          singleDrawerH,
          standardDrawerOffset()
        );
      }
    } else if (elementKey === 'door-lower') {
      return makeVolume(
        buildSwingDoorWorldPolygon(cab, 0, doorW, frontZ, getResolvedDoorHingeIsRight(cab, 'door-lower', 'left')),
        legsHeight + gap,
        legsHeight + gap + lowerDoorH
      );
    }

    if (elementKey === 'door-top') {
      return makeVolume(
        buildSwingDoorWorldPolygon(cab, 0, doorW, frontZ, getResolvedDoorHingeIsRight(cab, 'door-top', 'left')),
        legsHeight + topStart + gap,
        legsHeight + topStart + gap + topDoorH
      );
    }
    return null;
  }

  if (effectiveVariant === 'tall_inner_drawers') {
    if (elementKey === 'door-0') {
      const doorW = Math.max(10, width - gap * 2);
      const isRightHinge = getResolvedDoorHingeIsRight(cab, 'door-0', 'left');
      return makeVolume(
        buildSwingDoorWorldPolygon(cab, 0, doorW, frontZ, isRightHinge, Math.PI * 0.5),
        legsHeight + gap,
        legsHeight + cabH - gap
      );
    }
    const match = elementKey.match(/^drawer-(\d+)$/);
    if (match) {
      const idx = parseInt(match[1], 10);
      const yCenter = legsHeight + 86 - idx * 24;
      const innerDepthMm = (depth - 1.5) * 10;
      const nominalLength = getNominalSlideLengthCm(innerDepthMm);
      return makeDrawerVolume(yCenter, 14, Math.max(12, nominalLength - 2), Math.max(10, width - thickness * 2 - 2.6));
    }
    return null;
  }

  // 8. 1 puerta + 1 cajón superior
  if (effectiveVariant === '1_door_1_drawer') {
    const baseDrawerH = (cabH - gap * 5) / 4;
    const yDrawerCenter = legsHeight + gap + 3 * (baseDrawerH + gap) + baseDrawerH / 2;
    const drawerBottomY = yDrawerCenter - baseDrawerH / 2;
    if (elementKey === 'drawer-0') {
      return makeDrawerVolume(yDrawerCenter, baseDrawerH, standardDrawerOffset());
    }
    if (elementKey === 'door-0') {
      const doorTopY = drawerBottomY - gap;
      const doorBottomY = legsHeight + gap;
      const doorW = Math.max(10, width - gap * 2);
      return makeVolume(
        buildSwingDoorWorldPolygon(cab, 0, doorW, frontZ, getResolvedDoorHingeIsRight(cab, 'door-0', 'left')),
        doorBottomY,
        Math.max(doorBottomY + 10, doorTopY)
      );
    }
    return null;
  }

  // 9. Especiero extraíble
  if (effectiveVariant === 'spice_rack') {
    if (elementKey !== 'drawer-0') return null;
    const innerDepthMm = (depth - 1.5) * 10;
    const nominalLength = getNominalSlideLengthCm(innerDepthMm);
    const cartDepth = nominalLength - 1.0;
    return makeDrawerVolume(legsHeight + cabH / 2, Math.max(10, cabH - gap * 2), Math.max(12, cartDepth - 3));
  }

  // 10. Cajoneras estándar (4 cajones, 2 ollas, 2+1, encimera 3 cajones, verdulero, fregadero en U)
  if (effectiveVariant === '4_drawers') {
    const match = elementKey.match(/^drawer-(\d+)$/);
    if (!match) return null;
    const idxFromTop = parseInt(match[1], 10);
    const iFromBottom = Math.max(0, Math.min(3, 3 - idxFromTop));
    const drawerH = (cabH - gap * 5) / 4;
    const yCenter = legsHeight + gap + drawerH / 2 + iFromBottom * (drawerH + gap);
    return makeDrawerVolume(yCenter, drawerH, standardDrawerOffset());
  }

  if (effectiveVariant === '2_pot_drawers') {
    const drawerH = (cabH - gap * 3) / 2;
    if (elementKey === 'drawer-0') {
      return makeDrawerVolume(legsHeight + gap + drawerH / 2, drawerH, standardDrawerOffset());
    }
    if (elementKey === 'drawer-1') {
      return makeDrawerVolume(legsHeight + gap + drawerH + gap + drawerH / 2, drawerH, standardDrawerOffset());
    }
    return null;
  }

  if (effectiveVariant === 'sink_u_drawer') {
    const drawerH = (cabH - gap * 3) / 2;
    if (elementKey === 'drawer-1') {
      return makeDrawerVolume(legsHeight + gap + drawerH / 2, drawerH, standardDrawerOffset());
    }
    if (elementKey === 'drawer-0') {
      return makeDrawerVolume(legsHeight + gap + drawerH + gap + drawerH / 2, drawerH, standardDrawerOffset());
    }
    return null;
  }

  if (
    effectiveVariant === '2_drawers_1_pot' ||
    effectiveVariant === 'base_cooktop_3_drawers' ||
    effectiveVariant === 'cooktop_3_drawers'
  ) {
    const availableH = cabH - gap * 4;
    const lowerH = Math.round(availableH * 0.5 * 10) / 10;
    const upperH = (availableH - lowerH) / 2;
    if (elementKey === 'drawer-0') {
      return makeDrawerVolume(legsHeight + gap + lowerH / 2, lowerH, standardDrawerOffset());
    }
    if (elementKey === 'drawer-1') {
      return makeDrawerVolume(legsHeight + gap + lowerH + gap + upperH / 2, upperH, standardDrawerOffset());
    }
    if (elementKey === 'drawer-2' && effectiveVariant === '2_drawers_1_pot') {
      return makeDrawerVolume(
        legsHeight + gap + lowerH + gap + upperH + gap + upperH / 2,
        upperH,
        standardDrawerOffset()
      );
    }
    return null;
  }

  if (effectiveVariant === '3_drawers_veggie' || effectiveVariant === 'base_3_drawers_veggie') {
    const availableH = cabH - gap * 4;
    const lowerH = Math.round(availableH * 0.43 * 10) / 10;
    const midH = Math.round(availableH * 0.33 * 10) / 10;
    const topH = Math.max(8, Math.round((availableH - lowerH - midH) * 10) / 10);
    if (elementKey === 'drawer-0') {
      return makeDrawerVolume(legsHeight + gap + lowerH / 2, lowerH, standardDrawerOffset());
    }
    if (elementKey === 'drawer-1') {
      return makeDrawerVolume(legsHeight + gap + lowerH + gap + midH / 2, midH, standardDrawerOffset());
    }
    if (elementKey === 'drawer-2') {
      return makeDrawerVolume(legsHeight + gap + lowerH + gap + midH + gap + topH / 2, topH, standardDrawerOffset());
    }
    return null;
  }

  // 11. Clósets dentro del configurador de cocina
  if (cab.type === 'closet' || effectiveVariant.startsWith('closet_')) {
    const isClosetDoors = Boolean(
      cab.hasDoors || effectiveVariant === 'closet_2_doors' || effectiveVariant === 'closet_inner_drawers'
    );
    if (isClosetDoors && (elementKey === 'door-0' || elementKey === 'door-left' || elementKey === 'door-1' || elementKey === 'door-right')) {
      if (width > 50) {
        const doorW = Math.max(10, (width - gap * 3) / 2);
        if (elementKey === 'door-0' || elementKey === 'door-left') {
          return makeVolume(
            buildSwingDoorWorldPolygon(cab, -width / 4 + gap / 2, doorW, frontZ, false),
            legsHeight + gap,
            legsHeight + cabH - gap
          );
        }
        return makeVolume(
          buildSwingDoorWorldPolygon(cab, width / 4 - gap / 2, doorW, frontZ, true),
          legsHeight + gap,
          legsHeight + cabH - gap
        );
      }
      const doorW = Math.max(10, width - gap * 2);
      return makeVolume(
        buildSwingDoorWorldPolygon(cab, 0, doorW, frontZ, getResolvedDoorHingeIsRight(cab, 'door-0', 'left')),
        legsHeight + gap,
        legsHeight + cabH - gap
      );
    }

    const match = elementKey.match(/^drawer-(\d+)$/);
    if (match) {
      const dIdx = parseInt(match[1], 10);
      const effDrawersCount =
        cab.drawersCount !== undefined
          ? cab.drawersCount
          : effectiveVariant === 'closet_drawers'
          ? 4
          : effectiveVariant === 'closet_mixed' || effectiveVariant === 'closet_inner_drawers'
          ? 3
          : effectiveVariant === 'closet_2_doors'
          ? 2
          : 0;
      const drawerH = 22;
      const yCenter = legsHeight + gap + Math.max(0, effDrawersCount - 1 - dIdx) * drawerH + drawerH / 2;
      const innerDepthMm = (depth - 1.5) * 10;
      const nominalLength = getNominalSlideLengthCm(innerDepthMm);
      return makeDrawerVolume(yCenter, drawerH, Math.max(12, nominalLength - 4));
    }
    return null;
  }

  // Fallback genérico para cualquier clave de puerta o cajón no listada arriba
  if (elementKey.startsWith('door')) {
    const doorW = Math.max(10, width - gap * 2);
    return makeVolume(
      buildSwingDoorWorldPolygon(cab, 0, doorW, frontZ, getResolvedDoorHingeIsRight(cab, elementKey, 'left')),
      legsHeight + gap,
      legsHeight + cabH - gap
    );
  }
  if (elementKey.startsWith('drawer')) {
    return makeDrawerVolume(legsHeight + cabH / 2, Math.max(10, cabH - gap * 2), standardDrawerOffset());
  }

  return null;
}

export function doOpeningVolumesOverlap(volA: ElementOpeningVolume, volB: ElementOpeningVolume): boolean {
  const verticalOverlap = Math.min(volA.yMax, volB.yMax) - Math.max(volA.yMin, volB.yMin);
  if (verticalOverlap <= VERTICAL_OVERLAP_THRESHOLD_CM) return false;

  const horizontalPenetration = getPolygonPenetrationDepth(volA.polygonXZ, volB.polygonXZ);
  return horizontalPenetration > HORIZONTAL_PENETRATION_THRESHOLD_CM;
}

/**
 * Encuentra todos los elementos (puertas/cajones) actualmente abiertos en OTROS muebles
 * cuyo volumen de apertura 3D se sobrepone con los elementos que se solicita abrir.
 */
export function findConflictingOpenElements(
  allCabinets: CabinetType[],
  targetCabinetId: string,
  targetElementKeys: string[],
  socleHeight = 10
): ConflictingCabinetElements[] {
  const targetCab = allCabinets.find((c) => c.id === targetCabinetId);
  if (!targetCab || targetElementKeys.length === 0) return [];

  const targetVolumes: ElementOpeningVolume[] = [];
  for (const key of targetElementKeys) {
    const vol = getElementOpeningVolume(targetCab, key, allCabinets, socleHeight);
    if (vol) targetVolumes.push(vol);
  }
  if (targetVolumes.length === 0) return [];

  const conflicts: ConflictingCabinetElements[] = [];

  for (const otherCab of allCabinets) {
    if (otherCab.id === targetCabinetId) continue;

    const interactiveKeys = getOpenableElementKeys(otherCab);
    if (interactiveKeys.length === 0) continue;

    const conflictingKeys = new Set<string>();

    for (const elKey of interactiveKeys) {
      if (!isCabinetElementEffectivelyOpen(otherCab, elKey)) continue;
      const otherVol = getElementOpeningVolume(otherCab, elKey, allCabinets, socleHeight);
      if (!otherVol) continue;

      const overlaps = targetVolumes.some((tVol) => doOpeningVolumesOverlap(tVol, otherVol));
      if (overlaps) {
        for (const closeKey of expandCoupledCloseKeys(otherCab, elKey)) {
          conflictingKeys.add(closeKey);
        }
      }
    }

    if (conflictingKeys.size > 0) {
      conflicts.push({
        cabinetId: otherCab.id,
        elementKeys: Array.from(conflictingKeys),
      });
    }
  }

  return conflicts;
}

export function doCabinetElementSetsOverlap(
  allCabinets: CabinetType[],
  cabIdA: string,
  keysA: string[],
  cabIdB: string,
  keysB: string[],
  socleHeight = 10
): boolean {
  if (cabIdA === cabIdB || keysA.length === 0 || keysB.length === 0) return false;
  const cabA = allCabinets.find((c) => c.id === cabIdA);
  const cabB = allCabinets.find((c) => c.id === cabIdB);
  if (!cabA || !cabB) return false;

  const volsA = keysA
    .map((k) => getElementOpeningVolume(cabA, k, allCabinets, socleHeight))
    .filter((v): v is ElementOpeningVolume => v !== null);
  if (volsA.length === 0) return false;

  for (const keyB of keysB) {
    const volB = getElementOpeningVolume(cabB, keyB, allCabinets, socleHeight);
    if (!volB) continue;
    if (volsA.some((volA) => doOpeningVolumesOverlap(volA, volB))) {
      return true;
    }
  }
  return false;
}
