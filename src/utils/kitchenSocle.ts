import { CabinetType, WallType } from '../store/kitchenStore';
import { getClosestPointOnSegment, getCornerFillerDims, isCornerBlindVariant } from './kitchenCollision';

export interface SocleWorldPiece {
  id: string;
  length: number; // in cm
  center: [number, number, number];
  rotation: number;
}

export interface SocleWorldJoint {
  id: string;
  position: [number, number, number];
  rotation: number;
}

export interface SocleLateralReturn {
  id: string;
  position: [number, number, number];
  rotation: number;
  depth: number;
  isRight: boolean;
}

export interface SocleCorner {
  id: string;
  position: [number, number, number];
  rotation: number;
  isRight: boolean;
}

export interface ProcessedSocleSystem {
  pieces: SocleWorldPiece[];
  straightJoints: SocleWorldJoint[];
  laterals: SocleLateralReturn[];
  corners: SocleCorner[];
  socleColor: string;
}

/**
 * Calculates continuous kitchen socle system optimized for standard 3000mm (3m) commercial profiles.
 * - Base, tall, and island modules on the floor are unified into collinear runs.
 * - Intermediate joints between adjacent modules are strictly omitted.
 * - Straight 180° H-joints are only placed when a single continuous run exceeds 3000mm.
 * - Lateral returns and 90° corners are only generated on exposed flanks (not against walls or adjacent cabinets).
 */
export function calculateSocleSystem(
  cabinets: CabinetType[],
  walls: WallType[] = [],
  _roomVertices: any[] = [],
  socleFinish: 'aluminum' | 'black' | string = 'aluminum',
  socleHeight: number = 10
): ProcessedSocleSystem {
  // Filter all floor-standing cabinets that have legs/socle
  const floorCabinets = cabinets.filter(
    (c) => c.type === 'base' || c.type === 'island' || c.type === 'tall'
  );

  const defaultColor = socleFinish === 'black' ? '#18181b' : '#e2e8f0';

  if (floorCabinets.length === 0) {
    return { pieces: [], straightJoints: [], laterals: [], corners: [], socleColor: defaultColor };
  }

  const socleColor = socleFinish === 'black' ? '#18181b' : (socleFinish === 'aluminum' ? '#e2e8f0' : (floorCabinets[0]?.socleColor || '#e2e8f0'));
  const legsHeight = socleHeight || 10;
  const socleY = legsHeight / 2;

  // Helper to get unit vectors and front/flank coordinates for a cabinet
  const getCabGeo = (cab: CabinetType) => {
    const rot = cab.rotation || 0;
    const cos = Math.cos(rot);
    const sin = Math.sin(rot);
    // Three.js: uX: vector along width from left to right ([cos, -sin])
    const uX: [number, number] = [cos, -sin];
    // uZ: vector along depth from back to front ([sin, cos])
    const uZ: [number, number] = [sin, cos];

    const cx = cab.position[0];
    const cz = cab.position[2];

    const left: [number, number] = [cx - (cab.width / 2) * uX[0], cz - (cab.width / 2) * uX[1]];
    const right: [number, number] = [cx + (cab.width / 2) * uX[0], cz + (cab.width / 2) * uX[1]];
    const frontCenter: [number, number] = [cx + (cab.depth / 2 - 2) * uZ[0], cz + (cab.depth / 2 - 2) * uZ[1]];

    return { cx, cz, uX, uZ, rot, left, right, frontCenter, width: cab.width, depth: cab.depth };
  };

  // Helper to check if a world point (x, z) is against or very close to any wall
  const isPointNearWall = (px: number, pz: number, threshold = 15): boolean => {
    if (!walls || walls.length === 0) return false;
    for (const w of walls) {
      const proj = getClosestPointOnSegment(px, pz, w.start[0], w.start[1], w.end[0], w.end[1]);
      if (proj.dist < threshold + (w.thickness || 20) / 2) {
        return true;
      }
    }
    return false;
  };

  const dist = (p1: [number, number], p2: [number, number]) =>
    Math.hypot(p1[0] - p2[0], p1[1] - p2[1]);

  const visited = new Set<string>();
  const pieces: SocleWorldPiece[] = [];
  const straightJoints: SocleWorldJoint[] = [];
  const laterals: SocleLateralReturn[] = [];
  const corners: SocleCorner[] = [];

  const isCornerL = (c: CabinetType) => c.variant === 'corner_l' || c.variant === 'base_corner_l';

  // Procesamiento geométrico dedicado para Esquinero en L (corner_l / base_corner_l):
  // Dos tramos de zócalo interiores a 90° retranqueados 2cm bajo las puertas bi-fold,
  // respetando profundidades independientes de ambos brazos (cornerLeftDepth / cornerRightDepth).
  for (const cab of floorCabinets) {
    if (!isCornerL(cab)) continue;
    visited.add(cab.id);

    const geo = getCabGeo(cab);
    const { cx, cz, uX, uZ, rot } = geo;
    const rawLeftD = Number(cab.cornerLeftDepth) > 0 ? Number(cab.cornerLeftDepth) : 60;
    const rawRightD = Number(cab.cornerRightDepth) > 0 ? Number(cab.cornerRightDepth) : 60;
    const effLeftD = Math.max(25, Math.min(rawLeftD, cab.width - 15));
    const effRightD = Math.max(25, Math.min(rawRightD, cab.depth - 15));

    const localToWorld = (lx: number, lz: number): [number, number] => [
      cx + lx * uX[0] + lz * uZ[0],
      cz + lx * uX[1] + lz * uZ[1],
    ];

    const socleX = -cab.width / 2 + effLeftD - 2;
    const socleZ = -cab.depth / 2 + effRightD - 2;

    // 1. Tramo derecho (muro fondo -Z, frente hacia +Z): desde socleX hasta +width/2
    const rightLen = Math.max(2, cab.width / 2 - socleX);
    const [rMidX, rMidZ] = localToWorld((socleX + cab.width / 2) / 2, socleZ);
    pieces.push({
      id: `socle-piece-cornerl-right-${cab.id}`,
      length: rightLen,
      center: [rMidX, socleY, rMidZ],
      rotation: rot,
    });

    // 2. Tramo izquierdo (muro izquierdo -X, frente hacia +X): desde socleZ hasta +depth/2
    const leftRot = rot + Math.PI / 2;
    const leftLen = Math.max(2, cab.depth / 2 - socleZ);
    const [lMidX, lMidZ] = localToWorld(socleX, (socleZ + cab.depth / 2) / 2);
    pieces.push({
      id: `socle-piece-cornerl-left-${cab.id}`,
      length: leftLen,
      center: [lMidX, socleY, lMidZ],
      rotation: leftRot,
    });

    // 3. Conector esquinero interior 90° uniendo ambos tramos en (socleX, socleZ)
    const [inCornX, inCornZ] = localToWorld(socleX, socleZ);
    corners.push({
      id: `socle-corn-cornerl-inner-${cab.id}`,
      position: [inCornX, socleY, inCornZ],
      rotation: rot,
      isRight: false,
    });

    const hasAdjacentCabinetAtPoint = (px: number, pz: number): boolean =>
      floorCabinets.some((other) => {
        if (other.id === cab.id) return false;
        const oGeo = getCabGeo(other);
        const extraFiller = isCornerBlindVariant(other.variant) ? getCornerFillerDims(other).returnCm : 0;
        const dx = (px - oGeo.cx) * oGeo.uX[0] + (pz - oGeo.cz) * oGeo.uX[1];
        const dz = (px - oGeo.cx) * oGeo.uZ[0] + (pz - oGeo.cz) * oGeo.uZ[1];
        return Math.abs(dx) <= other.width / 2 + 5 && Math.abs(dz) <= other.depth / 2 + extraFiller + 5;
      });

    // 4. Retorno lateral en extremo derecho (+X) solo si está expuesto (sin muro ni vecino)
    const [rFlankX, rFlankZ] = localToWorld(cab.width / 2, -cab.depth / 2 + effRightD / 2);
    if (!isPointNearWall(rFlankX, rFlankZ, 12) && !hasAdjacentCabinetAtPoint(rFlankX, rFlankZ)) {
      const [latRX, latRZ] = localToWorld(cab.width / 2 - 0.6, -cab.depth / 2 + effRightD / 2);
      laterals.push({
        id: `socle-lat-cornerl-right-${cab.id}`,
        position: [latRX, socleY, latRZ],
        rotation: rot,
        depth: Math.max(5, effRightD - 4),
        isRight: true,
      });
      const [cornRX, cornRZ] = localToWorld(cab.width / 2 - 0.6, socleZ);
      corners.push({
        id: `socle-corn-cornerl-right-${cab.id}`,
        position: [cornRX, socleY, cornRZ],
        rotation: rot,
        isRight: true,
      });
    }

    // 5. Retorno lateral en extremo frontal izquierdo (+Z) solo si está expuesto (sin muro ni vecino)
    const [lFlankX, lFlankZ] = localToWorld(-cab.width / 2 + effLeftD / 2, cab.depth / 2);
    if (!isPointNearWall(lFlankX, lFlankZ, 12) && !hasAdjacentCabinetAtPoint(lFlankX, lFlankZ)) {
      const [latLX, latLZ] = localToWorld(-cab.width / 2 + effLeftD / 2, cab.depth / 2 - 0.6);
      laterals.push({
        id: `socle-lat-cornerl-left-${cab.id}`,
        position: [latLX, socleY, latLZ],
        rotation: leftRot,
        depth: Math.max(5, effLeftD - 4),
        isRight: false,
      });
      const [cornLX, cornLZ] = localToWorld(socleX, cab.depth / 2 - 0.6);
      corners.push({
        id: `socle-corn-cornerl-left-${cab.id}`,
        position: [cornLX, socleY, cornLZ],
        rotation: leftRot,
        isRight: false,
      });
    }
  }

  for (const cab of floorCabinets) {
    if (visited.has(cab.id)) continue;

    // Collect all collinear touching/overlapping cabinets into a single run
    const component: CabinetType[] = [];
    const queue: CabinetType[] = [cab];
    visited.add(cab.id);

    while (queue.length > 0) {
      const current = queue.shift()!;
      component.push(current);

      const curGeo = getCabGeo(current);

      for (const other of floorCabinets) {
        if (visited.has(other.id)) continue;

        // Check parallel orientation (modulo PI)
        const rotDiff = Math.abs((other.rotation || 0) - (current.rotation || 0)) % Math.PI;
        const isParallel = rotDiff < 0.12 || Math.abs(rotDiff - Math.PI) < 0.12;
        if (!isParallel) continue;

        const otherGeo = getCabGeo(other);

        // Check that their front planes or centerlines are aligned along depth axis
        const depthOffset = (otherGeo.cx - curGeo.cx) * curGeo.uZ[0] + (otherGeo.cz - curGeo.cz) * curGeo.uZ[1];
        const maxAllowedDepthOffset = (current.type === 'island' || other.type === 'island') ? 25 : 15;
        if (Math.abs(depthOffset) > maxAllowedDepthOffset) continue; // Not on the same run line

        // Check if their width spans touch or overlap along the uX axis
        const isTouching =
          dist(curGeo.right, otherGeo.left) < 12 ||
          dist(curGeo.left, otherGeo.right) < 12 ||
          dist(curGeo.right, otherGeo.right) < 12 ||
          dist(curGeo.left, otherGeo.left) < 12;

        if (isTouching) {
          visited.add(other.id);
          queue.push(other);
        }
      }
    }

    // Orientation reference from the component (Three.js coordinate system)
    const baseRot = component[0].rotation || 0;
    const cos = Math.cos(baseRot);
    const sin = Math.sin(baseRot);
    const uX: [number, number] = [cos, -sin];
    const uZ: [number, number] = [sin, cos];

    // Sort all cabinets in the run along the uX axis (from leftmost to rightmost)
    component.sort((a, b) => {
      const projA = a.position[0] * uX[0] + a.position[2] * uX[1];
      const projB = b.position[0] * uX[0] + b.position[2] * uX[1];
      return projA - projB;
    });

    const leftmostCab = component[0];
    const leftX = leftmostCab.position[0] - (leftmostCab.width / 2) * uX[0];
    const leftZ = leftmostCab.position[2] - (leftmostCab.width / 2) * uX[1];

    const rightmostCab = component[component.length - 1];
    const rightX = rightmostCab.position[0] + (rightmostCab.width / 2) * uX[0];
    const rightZ = rightmostCab.position[2] + (rightmostCab.width / 2) * uX[1];

    // Detect adjoining terminal shelf modules (Torre Terminal Repisas Abiertas) on flanks
    const rightTerminal = floorCabinets.find((c) => {
      if (c.variant !== 'tall_terminal_shelves' || visited.has(c.id)) return false;
      const cDist = dist([rightX, rightZ], [c.position[0], c.position[2]]);
      return cDist < (c.depth / 2 + 15);
    });

    const leftTerminal = floorCabinets.find((c) => {
      if (c.variant !== 'tall_terminal_shelves' || visited.has(c.id)) return false;
      const cDist = dist([leftX, leftZ], [c.position[0], c.position[2]]);
      return cDist < (c.depth / 2 + 15);
    });

    if (rightTerminal) visited.add(rightTerminal.id);
    if (leftTerminal) visited.add(leftTerminal.id);

    // Proyección ortonormal sobre (uX, uZ) para alinear siempre el zócalo frontal a la cara delantera real,
    // incluso cuando la corrida combina módulos de distinta profundidad (ej. isla con 60 cm y 80 cm).
    const toWorld = (projX: number, projZ: number): [number, number] => [
      projX * uX[0] + projZ * uZ[0],
      projX * uX[1] + projZ * uZ[1],
    ];
    const commonFrontSocleZ = Math.max(
      ...component.map(
        (c) => c.position[0] * uZ[0] + c.position[2] * uZ[1] + (c.depth / 2 - 2)
      )
    );
    const leftEdgeProjX =
      leftmostCab.position[0] * uX[0] + leftmostCab.position[2] * uX[1] - leftmostCab.width / 2;
    const rightEdgeProjX =
      rightmostCab.position[0] * uX[0] + rightmostCab.position[2] * uX[1] + rightmostCab.width / 2;

    // Detectar si el extremo izquierdo o derecho de la corrida se acopla al lado ciego de un esquinero (escuadra en L)
    // para extender el zócalo frontal hasta la línea del zócalo del esquinero sin dejar hueco bajo el retorno de la escuadra.
    const findBlindCornerExtension = (flankX: number, flankZ: number, dirSign: -1 | 1): number => {
      for (const other of floorCabinets) {
        if (component.some((c) => c.id === other.id)) continue;
        if (!isCornerBlindVariant(other.variant)) continue;
        const oGeo = getCabGeo(other);
        const dotPerp = Math.abs(uX[0] * oGeo.uX[0] + uX[1] * oGeo.uX[1]);
        if (dotPerp > 0.25) continue; // Debe ser perpendicular (~90°)

        const { returnCm } = getCornerFillerDims(other);
        const dx = (flankX - oGeo.cx) * oGeo.uX[0] + (flankZ - oGeo.cz) * oGeo.uX[1];
        const dz = (flankX - oGeo.cx) * oGeo.uZ[0] + (flankZ - oGeo.cz) * oGeo.uZ[1];

        // El flanco del tramo perpendicular queda frente a la zona ciega del esquinero a distancia ~returnCm del frente (depth/2)
        if (Math.abs(dx) <= other.width / 2 + 5 && dz >= other.depth / 2 - 4 && dz <= other.depth / 2 + returnCm + 6) {
          // Verificar que extender en dirSign acerque el flanco hacia la cara delantera del zócalo del esquinero
          const targetSocleLineZ = other.depth / 2 - 2; // línea de zócalo del esquinero (retranqueado 2cm)
          const moveDot = (dirSign * uX[0]) * (-oGeo.uZ[0]) + (dirSign * uX[1]) * (-oGeo.uZ[1]);
          if (moveDot > 0.7) {
            return Math.max(0, Math.min(returnCm + 2.5, dz - targetSocleLineZ));
          }
        }
      }
      return 0;
    };

    const leftBlindCornerExt = leftTerminal ? 0 : findBlindCornerExtension(leftX, leftZ, -1);
    const rightBlindCornerExt = rightTerminal ? 0 : findBlindCornerExtension(rightX, rightZ, 1);

    // Physical start (left) and end (right) of this continuous front run along uX
    const runStartProjX = leftTerminal ? leftEdgeProjX - leftTerminal.depth : (leftEdgeProjX - leftBlindCornerExt);
    const runEndProjX = rightTerminal ? rightEdgeProjX + rightTerminal.depth : (rightEdgeProjX + rightBlindCornerExt);

    const totalRunWidth = Math.max(0, runEndProjX - runStartProjX);

    // Build Continuous Commercial Strips (Commercial length = 300 cm / 3000 mm)
    // Seamless continuous strip across all cabinets (and terminal shelves) in the run
    let currentStartProjX = runStartProjX;
    let remainingWidth = totalRunWidth;
    let stripIndex = 0;

    while (remainingWidth > 0.01) {
      const segLen = Math.min(300, remainingWidth);
      const nextEndProjX = currentStartProjX + segLen;

      const [stripCenterX, stripCenterZ] = toWorld(
        (currentStartProjX + nextEndProjX) / 2,
        commonFrontSocleZ
      );

      pieces.push({
        id: `socle-piece-${component.map((c) => c.id).join('-')}-${stripIndex}`,
        length: segLen,
        center: [stripCenterX, socleY, stripCenterZ],
        rotation: baseRot,
      });

      remainingWidth -= segLen;

      // If the run exceeds 3000mm, insert a 180° Straight H-Joint profile between strips
      if (remainingWidth > 0.01) {
        const [jointX, jointZ] = toWorld(nextEndProjX, commonFrontSocleZ);
        straightJoints.push({
          id: `socle-joint-${component[0].id}-${stripIndex}`,
          position: [jointX, socleY, jointZ],
          rotation: baseRot,
        });
      }

      currentStartProjX = nextEndProjX;
      stripIndex++;
    }

    // Evaluate Left Flank & Terminal Shelves returns
    if (leftTerminal) {
      const [cornLeftX, cornLeftZ] = toWorld(runStartProjX + 0.6, commonFrontSocleZ);
      corners.push({
        id: `socle-corn-left-${leftTerminal.id}`,
        position: [cornLeftX, socleY, cornLeftZ],
        rotation: baseRot,
        isRight: false,
      });

      const latDepth = leftTerminal.width - 4;
      const latCenterZ = commonFrontSocleZ - latDepth / 2;
      const [latLeftX, latLeftZ] = toWorld(runStartProjX + 0.6, latCenterZ);
      laterals.push({
        id: `socle-lat-left-${leftTerminal.id}`,
        position: [latLeftX, socleY, latLeftZ],
        rotation: baseRot,
        depth: latDepth,
        isRight: false,
      });

      const rearZ = commonFrontSocleZ - latDepth;
      const [rearCornerX, rearCornerZ] = toWorld(runStartProjX, rearZ);
      if (!isPointNearWall(rearCornerX, rearCornerZ, 12)) {
        const [rearCornX, rearCornZ] = toWorld(runStartProjX + 0.6, rearZ);
        corners.push({
          id: `socle-corn-rear-left-${leftTerminal.id}`,
          position: [rearCornX, socleY, rearCornZ],
          rotation: baseRot,
          isRight: false,
        });
        const [rearMidX, rearMidZ] = toWorld((runStartProjX + leftEdgeProjX) / 2, rearZ);
        pieces.push({
          id: `socle-rear-left-${leftTerminal.id}`,
          length: leftTerminal.depth,
          center: [rearMidX, socleY, rearMidZ],
          rotation: baseRot,
        });
      }
    } else {
      const isLeftNearWall = isPointNearWall(leftX, leftZ, 12);
      const hasPerpLeftNeighbor = leftBlindCornerExt > 0 || floorCabinets.some((other) => {
        if (component.some((c) => c.id === other.id)) return false;
        const oGeo = getCabGeo(other);
        const extraFiller = isCornerBlindVariant(other.variant) ? getCornerFillerDims(other).returnCm : 0;
        const dx = (leftX - oGeo.cx) * oGeo.uX[0] + (leftZ - oGeo.cz) * oGeo.uX[1];
        const dz = (leftX - oGeo.cx) * oGeo.uZ[0] + (leftZ - oGeo.cz) * oGeo.uZ[1];
        return Math.abs(dx) <= other.width / 2 + 5 && Math.abs(dz) <= other.depth / 2 + extraFiller + 5;
      });

      if (!isLeftNearWall && !hasPerpLeftNeighbor) {
        const latLeftX = leftX + 0.6 * uX[0] - 1.0 * uZ[0];
        const latLeftZ = leftZ + 0.6 * uX[1] - 1.0 * uZ[1];
        laterals.push({
          id: `socle-lat-left-${leftmostCab.id}`,
          position: [latLeftX, socleY, latLeftZ],
          rotation: baseRot,
          depth: leftmostCab.depth - 4,
          isRight: false,
        });

        const [cornLeftX, cornLeftZ] = toWorld(leftEdgeProjX + 0.6, commonFrontSocleZ);
        corners.push({
          id: `socle-corn-left-${leftmostCab.id}`,
          position: [cornLeftX, socleY, cornLeftZ],
          rotation: baseRot,
          isRight: false,
        });
      }
    }

    // Evaluate Right Flank & Terminal Shelves returns
    if (rightTerminal) {
      const [cornRightX, cornRightZ] = toWorld(runEndProjX - 0.6, commonFrontSocleZ);
      corners.push({
        id: `socle-corn-right-${rightTerminal.id}`,
        position: [cornRightX, socleY, cornRightZ],
        rotation: baseRot,
        isRight: true,
      });

      const latDepth = rightTerminal.width - 4;
      const latCenterZ = commonFrontSocleZ - latDepth / 2;
      const [latRightX, latRightZ] = toWorld(runEndProjX - 0.6, latCenterZ);
      laterals.push({
        id: `socle-lat-right-${rightTerminal.id}`,
        position: [latRightX, socleY, latRightZ],
        rotation: baseRot,
        depth: latDepth,
        isRight: true,
      });

      const rearZ = commonFrontSocleZ - latDepth;
      const [rearCornerX, rearCornerZ] = toWorld(runEndProjX, rearZ);
      if (!isPointNearWall(rearCornerX, rearCornerZ, 12)) {
        const [rearCornX, rearCornZ] = toWorld(runEndProjX - 0.6, rearZ);
        corners.push({
          id: `socle-corn-rear-right-${rightTerminal.id}`,
          position: [rearCornX, socleY, rearCornZ],
          rotation: baseRot,
          isRight: true,
        });
        const [rearMidX, rearMidZ] = toWorld((runEndProjX + rightEdgeProjX) / 2, rearZ);
        pieces.push({
          id: `socle-rear-right-${rightTerminal.id}`,
          length: rightTerminal.depth,
          center: [rearMidX, socleY, rearMidZ],
          rotation: baseRot,
        });
      }
    } else {
      const isRightNearWall = isPointNearWall(rightX, rightZ, 12);
      const hasPerpRightNeighbor = rightBlindCornerExt > 0 || floorCabinets.some((other) => {
        if (component.some((c) => c.id === other.id)) return false;
        const oGeo = getCabGeo(other);
        const extraFiller = isCornerBlindVariant(other.variant) ? getCornerFillerDims(other).returnCm : 0;
        const dx = (rightX - oGeo.cx) * oGeo.uX[0] + (rightZ - oGeo.cz) * oGeo.uX[1];
        const dz = (rightX - oGeo.cx) * oGeo.uZ[0] + (rightZ - oGeo.cz) * oGeo.uZ[1];
        return Math.abs(dx) <= other.width / 2 + 5 && Math.abs(dz) <= other.depth / 2 + extraFiller + 5;
      });

      if (!isRightNearWall && !hasPerpRightNeighbor) {
        const latRightX = rightX - 0.6 * uX[0] - 1.0 * uZ[0];
        const latRightZ = rightZ - 0.6 * uX[1] - 1.0 * uZ[1];
        laterals.push({
          id: `socle-lat-right-${rightmostCab.id}`,
          position: [latRightX, socleY, latRightZ],
          rotation: baseRot,
          depth: rightmostCab.depth - 4,
          isRight: true,
        });

        const [cornRightX, cornRightZ] = toWorld(rightEdgeProjX - 0.6, commonFrontSocleZ);
        corners.push({
          id: `socle-corn-right-${rightmostCab.id}`,
          position: [cornRightX, socleY, cornRightZ],
          rotation: baseRot,
          isRight: true,
        });
      }
    }
  }

  return { pieces, straightJoints, laterals, corners, socleColor };
}

