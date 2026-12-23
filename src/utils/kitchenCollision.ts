import { CabinetType, ArchitecturalElement, WallDecorationItem } from '../store/kitchenStore';
import { resolveRibbedCladdingSpec, CustomTextureLike } from './ribbedCladdingTextures';

export interface WallCladdingSpan {
  wallId: string;
  sMin: number;
  sMax: number;
  offsetCm: number;
}

function findWallDecorationForWall(
  wallId?: string,
  wallDecorations?: Record<string, WallDecorationItem>
): WallDecorationItem | undefined {
  if (!wallId || !wallDecorations) return undefined;
  if (wallDecorations[wallId]) {
    return wallDecorations[wallId];
  }
  const idMatch = wallId.match(/wall_v?_?(\d+)/i) || wallId.match(/\d+/);
  if (idMatch) {
    const idx = idMatch[1] || idMatch[0];
    for (const [key, val] of Object.entries(wallDecorations)) {
      const keyMatch = key.match(/wall_v?_?(\d+)/i) || key.match(/\d+/);
      if (keyMatch && (keyMatch[1] || keyMatch[0]) === idx) {
        return val;
      }
    }
  }
  return undefined;
}

function resolveWallCladdingThicknessMm(
  wallDeco?: WallDecorationItem,
  adminTextures?: CustomTextureLike[]
): number {
  if (!wallDeco) return 0;
  const spec = resolveRibbedCladdingSpec(
    wallDeco.textureId || wallDeco.supplyId || wallDeco.imageUrl,
    adminTextures
  );
  if (spec) return spec.thicknessMm;
  if (wallDeco.finishType === 'revestimiento') {
    const combined = `${wallDeco.supplyName || ''} ${wallDeco.textureId || ''} ${wallDeco.supplyId || ''}`.toLowerCase();
    if (combined.includes('ripado')) {
      return combined.includes('micro') ? 12 : 15;
    }
  }
  return 0;
}

/**
 * Calcula el tramo longitudinal [sMin, sMax] y el espesor sobresaliente (cm) del revestimiento
 * volumétrico (ej. ripado/micro ripado) sobre la cara interior (+inwardNormal) de un muro.
 * Replica exactamente la geometría renderizada por Wall.tsx.
 */
export function getWallCladdingSpan(
  wall: { id?: string; start: [number, number]; end: [number, number]; thickness?: number },
  wallDecorations?: Record<string, WallDecorationItem>,
  roomPoly: [number, number][] = [],
  adminTextures?: CustomTextureLike[]
): WallCladdingSpan | null {
  if (!wall?.id || !wallDecorations) return null;
  const wallDeco = findWallDecorationForWall(wall.id, wallDecorations);
  const thicknessMm = resolveWallCladdingThicknessMm(wallDeco, adminTextures);
  if (thicknessMm <= 0 || !wallDeco) return null;

  const [x1, z1] = wall.start;
  const [x2, z2] = wall.end;
  const wallLen = Math.hypot(x2 - x1, z2 - z1);
  if (wallLen < 1) return null;

  const [nX, nZ] = getWallInwardNormal(x1, z1, x2, z2, roomPoly);
  const inwardSign = (-(z2 - z1) * nX + (x2 - x1) * nZ) >= 0 ? 1 : -1;
  const panelThickCm = Math.max(0.8, thicknessMm / 10);
  const offsetCm = Math.round((panelThickCm + 0.05) * 100) / 100;

  const isPartial = wallDeco.coverageMode === 'partial';
  const coverWidthCm = isPartial
    ? Math.max(10, Math.min(wallLen, wallDeco.sectionWidthCm ?? wallLen))
    : wallLen;
  const maxOffsetCm = Math.max(0, wallLen - coverWidthCm);
  const offsetFromLeft = isPartial
    ? Math.max(0, Math.min(maxOffsetCm, wallDeco.sectionOffsetCm ?? 0))
    : 0;

  const sMin = inwardSign >= 0 ? offsetFromLeft : wallLen - offsetFromLeft - coverWidthCm;
  const sMax = sMin + coverWidthCm;

  return {
    wallId: wall.id,
    sMin,
    sMax,
    offsetCm,
  };
}

/**
 * Devuelve el espesor físico sobresaliente (cm) del revestimiento de un muro en el tramo [sStart, sEnd].
 * Retorna 0 si el tramo no intersecta el revestimiento (tolerancia de 2 mm en bordes) o en cara trasera de tabique.
 */
export function getWallCladdingOffsetForSpan(
  wall: { id?: string; start: [number, number]; end: [number, number]; thickness?: number },
  sStart: number,
  sEnd: number,
  wallDecorations?: Record<string, WallDecorationItem>,
  roomPoly: [number, number][] = [],
  adminTextures?: CustomTextureLike[],
  normalDir: number = 1
): number {
  if (normalDir < 0) return 0;
  const span = getWallCladdingSpan(wall, wallDecorations, roomPoly, adminTextures);
  if (!span) return 0;
  const lo = Math.min(sStart, sEnd);
  const hi = Math.max(sStart, sEnd);
  const overlap = Math.min(hi, span.sMax) - Math.max(lo, span.sMin);
  return overlap > 0.2 ? span.offsetCm : 0;
}

function getWallCladdingBox2D(
  wall: { id?: string; start: [number, number]; end: [number, number]; thickness?: number; height?: number },
  span: WallCladdingSpan,
  roomPoly: [number, number][] = []
): Box2D | null {
  const [x1, z1] = wall.start;
  const [x2, z2] = wall.end;
  const wallLen = Math.hypot(x2 - x1, z2 - z1);
  if (wallLen < 1) return null;
  const uX = (x2 - x1) / wallLen;
  const uZ = (z2 - z1) / wallLen;
  const [nX, nZ] = getWallInwardNormal(x1, z1, x2, z2, roomPoly);
  const wallThick = wall.thickness || 20;
  const spanLen = span.sMax - span.sMin;
  if (spanLen <= 0.1) return null;

  const sMid = (span.sMin + span.sMax) / 2;
  const nMid = wallThick / 2 + span.offsetCm / 2;
  const cx = x1 + sMid * uX + nMid * nX;
  const cz = z1 + sMid * uZ + nMid * nZ;
  const hs = spanLen / 2;
  const hn = span.offsetCm / 2;

  const corners: [number, number][] = [
    [cx - hs * uX - hn * nX, cz - hs * uZ - hn * nZ],
    [cx + hs * uX - hn * nX, cz + hs * uZ - hn * nZ],
    [cx + hs * uX + hn * nX, cz + hs * uZ + hn * nZ],
    [cx - hs * uX + hn * nX, cz - hs * uZ + hn * nZ],
  ];

  return {
    corners,
    center: [cx, cz],
    axes: [
      [uX, uZ],
      [nX, nZ],
    ],
    width: spanLen,
    depth: span.offsetCm,
    rotation: Math.atan2(nX, nZ),
    yMin: 0,
    yMax: wall.height || 250,
  };
}

/**
 * Ajusta un candidato adosado a muro (ej. en snap flanco-a-flanco) para que su trasera apoye
 * exactamente en la superficie real del muro (muro desnudo o revestimiento ripado según su tramo).
 */
function alignWallBackedCandidateToCladding(
  candidatePos: [number, number, number],
  rot: number,
  cabWidth: number,
  cabDepth: number,
  walls: any[] = [],
  roomPoly: [number, number][] = [],
  wallDecorations?: Record<string, WallDecorationItem>,
  adminTextures?: CustomTextureLike[]
): [number, number, number] {
  if (!wallDecorations || Object.keys(wallDecorations).length === 0 || !walls || walls.length === 0) {
    return candidatePos;
  }

  const cabSin = Math.sin(rot);
  const cabCos = Math.cos(rot);

  for (const w of walls) {
    const span = getWallCladdingSpan(w, wallDecorations, roomPoly, adminTextures);
    if (!span) continue;

    const [x1, z1] = w.start;
    const [x2, z2] = w.end;
    const wallLen = Math.hypot(x2 - x1, z2 - z1);
    if (wallLen < 1) continue;

    const uX = (x2 - x1) / wallLen;
    const uZ = (z2 - z1) / wallLen;
    const [nX, nZ] = getWallInwardNormal(x1, z1, x2, z2, roomPoly);
    if (nX * cabSin + nZ * cabCos <= 0.92) continue;

    const s = (candidatePos[0] - x1) * uX + (candidatePos[2] - z1) * uZ;
    if (s < -cabWidth / 2 || s > wallLen + cabWidth / 2) continue;

    const wallThick = w.thickness || 20;
    const normDist = (candidatePos[0] - x1) * nX + (candidatePos[2] - z1) * nZ;
    const bareFlush = wallThick / 2 + cabDepth / 2;
    const cladFlush = bareFlush + span.offsetCm;

    // Solo intervenir si el candidato está apoyado contra este muro (ya sea a ras del muro o a ras del ripado)
    if (normDist >= bareFlush - 2.0 && normDist <= cladFlush + 2.0) {
      const targetOffset = getWallCladdingOffsetForSpan(
        w,
        s - cabWidth / 2,
        s + cabWidth / 2,
        wallDecorations,
        roomPoly,
        adminTextures,
        1
      );
      const targetFlush = bareFlush + targetOffset;
      const delta = targetFlush - normDist;
      if (Math.abs(delta) > 0.02) {
        return [
          candidatePos[0] + delta * nX,
          candidatePos[1],
          candidatePos[2] + delta * nZ,
        ];
      }
    }
  }

  return candidatePos;
}

export function isCornerBlindVariant(variant?: string): boolean {
  if (!variant) return false;
  return (
    variant === 'corner_blind' ||
    variant.startsWith('corner_blind_') ||
    variant === 'wall_corner_blind' ||
    variant.startsWith('wall_corner_blind_')
  );
}

export function getCornerFillerDims(cab?: {
  cornerFillerFront?: number;
  cornerFillerReturn?: number;
}): { frontCm: number; returnCm: number } {
  const rawFront = cab?.cornerFillerFront;
  const rawReturn = cab?.cornerFillerReturn;
  const frontCm =
    typeof rawFront === 'number' && Number.isFinite(rawFront) && rawFront >= 2
      ? Math.min(20, Math.round(rawFront * 10) / 10)
      : 5.0;
  const returnCm =
    typeof rawReturn === 'number' && Number.isFinite(rawReturn) && rawReturn >= 2
      ? Math.min(20, Math.round(rawReturn * 10) / 10)
      : 5.0;
  return { frontCm, returnCm };
}

export function normalizeAngleRad(rad: number): number {
  const twoPi = Math.PI * 2;
  return ((rad % twoPi) + twoPi) % twoPi;
}

export function getPeninsulaConnectorFrame(conn: CabinetType): {
  mode: 'exterior_door' | 'exterior_open' | 'corner_blind';
  backSide: 'left' | 'right';
  wallRot: number;
  uOut: [number, number];
  uRight: [number, number];
  islandRot: number;
  computeIslandDockPos: (cabWidth: number, cabDepth: number, defaultY: number) => [number, number, number];
} {
  const mode: 'exterior_door' | 'exterior_open' | 'corner_blind' =
    conn.peninsulaConnectorMode || (isCornerBlindVariant(conn.variant) ? 'corner_blind' : 'exterior_door');
  const backSide: 'left' | 'right' =
    conn.peninsulaBackSide || (conn.variant === 'corner_blind_left' ? 'left' : 'right');
  const rawRot = conn.rotation || 0;
  const wallRot =
    mode === 'corner_blind'
      ? normalizeAngleRad(rawRot)
      : normalizeAngleRad(rawRot - (backSide === 'left' ? -Math.PI / 2 : Math.PI / 2));

  const uOut: [number, number] = [Math.sin(wallRot), Math.cos(wallRot)];
  const uRight: [number, number] = [Math.cos(wallRot), -Math.sin(wallRot)];
  // Trasera de la península (-Z del módulo isla) mirando hacia backSide (+uRight si right, -uRight si left)
  const islandRot =
    backSide === 'right'
      ? normalizeAngleRad(wallRot - Math.PI / 2)
      : normalizeAngleRad(wallRot + Math.PI / 2);

  const computeIslandDockPos = (
    cabWidth: number,
    cabDepth: number,
    defaultY: number
  ): [number, number, number] => {
    if (mode === 'corner_blind') {
      const { returnCm } = getCornerFillerDims(conn);
      const isRight = backSide === 'right';
      const localBlindOffsetX = isRight
        ? conn.width / 2 - cabDepth / 2
        : -conn.width / 2 + cabDepth / 2;
      const dockLocalZ = conn.depth / 2 + returnCm + cabWidth / 2;
      return [
        conn.position[0] + localBlindOffsetX * uRight[0] + dockLocalZ * uOut[0],
        defaultY,
        conn.position[2] + localBlindOffsetX * uRight[1] + dockLocalZ * uOut[1],
      ];
    }
    const dockOutDist = (conn.width + cabWidth) / 2;
    const backDirSign = backSide === 'right' ? 1 : -1;
    const backAlignShift = ((conn.depth - cabDepth) / 2) * backDirSign;
    return [
      conn.position[0] + dockOutDist * uOut[0] + backAlignShift * uRight[0],
      defaultY,
      conn.position[2] + dockOutDist * uOut[1] + backAlignShift * uRight[1],
    ];
  };

  return { mode, backSide, wallRot, uOut, uRight, islandRot, computeIslandDockPos };
}

export interface PeninsulaConnectorWingMatch {
  connector: CabinetType;
  frame: ReturnType<typeof getPeninsulaConnectorFrame>;
  wingCabinetIds: Set<string>;
}

/**
 * Identifica las alas de península conectadas ortogonalmente a un módulo Conexión Base Península.
 * Reconoce tanto módulos `island` como módulos `base` que continúen el ala de la península.
 */
export function detectPeninsulaWings(cabinets: CabinetType[]): PeninsulaConnectorWingMatch[] {
  const connectors = cabinets.filter((c) => c.isPeninsulaConnector);
  if (connectors.length === 0) return [];

  const candidates = cabinets.filter(
    (c) =>
      (c.type === 'island' || c.type === 'base') &&
      !c.isPeninsulaConnector &&
      !c.variant?.startsWith('deco_')
  );

  const matches: PeninsulaConnectorWingMatch[] = [];

  for (const conn of connectors) {
    const frame = getPeninsulaConnectorFrame(conn);
    const wingIds = new Set<string>();
    const penCos = Math.cos(frame.islandRot);
    const penSin = Math.sin(frame.islandRot);

    const aligned = candidates.filter((c) => {
      const diffRot = Math.abs((c.rotation || 0) - frame.islandRot);
      return Math.cos(diffRot) > 0.92;
    });

    const queue: CabinetType[] = [];
    for (const c of aligned) {
      const expectedDock = frame.computeIslandDockPos(c.width, c.depth || 60, c.position[1]);
      const dx = c.position[0] - expectedDock[0];
      const dz = c.position[2] - expectedDock[2];
      const alongOut = dx * frame.uOut[0] + dz * frame.uOut[1];
      const alongRight = dx * frame.uRight[0] + dz * frame.uRight[1];
      const maxPerpTol = Math.max(25, Math.abs((conn.depth || 60) - (c.depth || 60)) + 15);
      if (Math.abs(alongOut) <= 12 && Math.abs(alongRight) <= maxPerpTol) {
        wingIds.add(c.id);
        queue.push(c);
      }
    }

    const getFlanks = (cab: CabinetType) => {
      const halfW = cab.width / 2;
      const halfD = (cab.depth || 60) / 2;
      const left: [number, number] = [cab.position[0] - halfW * penCos, cab.position[2] + halfW * penSin];
      const right: [number, number] = [cab.position[0] + halfW * penCos, cab.position[2] - halfW * penSin];
      const frontLeft: [number, number] = [left[0] + halfD * penSin, left[1] + halfD * penCos];
      const frontRight: [number, number] = [right[0] + halfD * penSin, right[1] + halfD * penCos];
      const backLeft: [number, number] = [left[0] - halfD * penSin, left[1] - halfD * penCos];
      const backRight: [number, number] = [right[0] - halfD * penSin, right[1] - halfD * penCos];
      return { left, right, frontLeft, frontRight, backLeft, backRight };
    };

    const ptDist = (a: [number, number], b: [number, number]) => Math.hypot(a[0] - b[0], a[1] - b[1]);

    while (queue.length > 0) {
      const curr = queue.shift()!;
      const fA = getFlanks(curr);
      for (const other of aligned) {
        if (wingIds.has(other.id)) continue;
        const fB = getFlanks(other);
        const adjacent =
          ptDist(fA.right, fB.left) < 6 ||
          ptDist(fA.left, fB.right) < 6 ||
          ptDist(fA.frontRight, fB.frontLeft) < 6 ||
          ptDist(fA.frontLeft, fB.frontRight) < 6 ||
          ptDist(fA.backRight, fB.backLeft) < 6 ||
          ptDist(fA.backLeft, fB.backRight) < 6;
        if (adjacent) {
          wingIds.add(other.id);
          queue.push(other);
        }
      }
    }

    matches.push({ connector: conn, frame, wingCabinetIds: wingIds });
  }

  return matches;
}

export interface Box2D {
  corners: [number, number][]; // 4 corners in XZ
  center: [number, number];
  axes: [number, number][]; // 2 normalized normal axes
  width: number;
  depth: number;
  rotation: number;
  yMin: number;
  yMax: number;
}

export function getCabinetBox2D(
  cab: {
    position: [number, number, number];
    width: number;
    depth: number;
    height: number;
    rotation?: number;
    type?: string;
  }
): Box2D {
  const rot = Number(cab.rotation) || 0;
  const cos = Math.cos(rot);
  const sin = Math.sin(rot);
  const cx = Number(cab.position?.[0]) || 0;
  const cz = Number(cab.position?.[2]) || 0;
  const width = Number(cab.width) || 60;
  const depth = Number(cab.depth) || 60;
  const height = Number(cab.height) || 80;
  const hw = width / 2;
  const hd = depth / 2;

  // Local corners relative to center: (-hw, -hd), (hw, -hd), (hw, hd), (-hw, hd)
  const localCorners: [number, number][] = [
    [-hw, -hd],
    [hw, -hd],
    [hw, hd],
    [-hw, hd],
  ];

  const corners: [number, number][] = localCorners.map(([lx, lz]) => [
    cx + lx * cos + lz * sin,
    cz - lx * sin + lz * cos,
  ]);

  const axes: [number, number][] = [
    [cos, -sin],
    [sin, cos],
  ];

  const cy = Number(cab.position?.[1]) || (height / 2);
  const yMin = cy - height / 2;
  const yMax = cy + height / 2;

  return {
    corners,
    center: [cx, cz],
    axes,
    width,
    depth,
    rotation: rot,
    yMin,
    yMax,
  };
}

export interface CoverPanelLike {
  enabled?: boolean;
  thickness?: number;
  extendToFloor?: boolean;
  depth?: number;
}

export interface CabinetCollisionLike {
  position: [number, number, number];
  width: number;
  depth: number;
  height: number;
  rotation?: number;
  type?: string;
  variant?: string;
  leftCoverPanel?: CoverPanelLike;
  rightCoverPanel?: CoverPanelLike;
}

const DEFAULT_COVER_PANEL_THICK_CM = 1.8;

export function getCabinetCoverExtents(cab?: {
  leftCoverPanel?: CoverPanelLike;
  rightCoverPanel?: CoverPanelLike;
}): {
  left: number;
  right: number;
  leftExtendToFloor: boolean;
  rightExtendToFloor: boolean;
} {
  const left = cab?.leftCoverPanel?.enabled
    ? Math.max(0.5, Number(cab.leftCoverPanel.thickness) || DEFAULT_COVER_PANEL_THICK_CM)
    : 0;
  const right = cab?.rightCoverPanel?.enabled
    ? Math.max(0.5, Number(cab.rightCoverPanel.thickness) || DEFAULT_COVER_PANEL_THICK_CM)
    : 0;
  return {
    left,
    right,
    leftExtendToFloor: Boolean(cab?.leftCoverPanel?.enabled && cab?.leftCoverPanel?.extendToFloor),
    rightExtendToFloor: Boolean(cab?.rightCoverPanel?.enabled && cab?.rightCoverPanel?.extendToFloor),
  };
}

function buildLocalSubBox2D(
  cab: { position: [number, number, number]; rotation?: number },
  localCenterX: number,
  localCenterZ: number,
  subWidth: number,
  subDepth: number,
  yMin: number,
  yMax: number
): Box2D {
  const rot = Number(cab.rotation) || 0;
  const cos = Math.cos(rot);
  const sin = Math.sin(rot);
  const cx = (Number(cab.position?.[0]) || 0) + localCenterX * cos + localCenterZ * sin;
  const cz = (Number(cab.position?.[2]) || 0) - localCenterX * sin + localCenterZ * cos;
  const hw = subWidth / 2;
  const hd = subDepth / 2;

  const localCorners: [number, number][] = [
    [-hw, -hd],
    [hw, -hd],
    [hw, hd],
    [-hw, hd],
  ];

  const corners: [number, number][] = localCorners.map(([lx, lz]) => [
    cx + lx * cos + lz * sin,
    cz - lx * sin + lz * cos,
  ]);

  const axes: [number, number][] = [
    [cos, -sin],
    [sin, cos],
  ];

  return {
    corners,
    center: [cx, cz],
    axes,
    width: subWidth,
    depth: subDepth,
    rotation: rot,
    yMin,
    yMax,
  };
}

function getCabinetEffectiveYRange(
  cab: CabinetCollisionLike,
  options?: { allowOverFridgeNiche?: boolean }
): { yMin: number; yMax: number } {
  const height = Number(cab.height) || 80;
  const cy = Number(cab.position?.[1]) || height / 2;
  const baseYMin = cy - height / 2;
  const baseYMax = cy + height / 2;
  const ext = getCabinetCoverExtents(cab);
  const hasOverFridgeFloorPanel =
    cab.variant === 'wall_over_fridge' && (ext.leftExtendToFloor || ext.rightExtendToFloor);
  if (hasOverFridgeFloorPanel && !options?.allowOverFridgeNiche) {
    return { yMin: 0, yMax: baseYMax };
  }
  return { yMin: baseYMin, yMax: baseYMax };
}

export function getCabinetCollisionBoxes(
  cab: CabinetCollisionLike,
  options?: { allowOverFridgeNiche?: boolean }
): Box2D[] {
  const width = Number(cab.width) || 60;
  const depth = Number(cab.depth) || 60;
  const height = Number(cab.height) || 80;
  const cy = Number(cab.position?.[1]) || height / 2;
  const baseYMin = cy - height / 2;
  const baseYMax = cy + height / 2;
  const ext = getCabinetCoverExtents(cab);
  const isOverFridge = cab.variant === 'wall_over_fridge';
  const hasOverFridgeFloorPanel =
    isOverFridge && (ext.leftExtendToFloor || ext.rightExtendToFloor);

  if (hasOverFridgeFloorPanel && options?.allowOverFridgeNiche) {
    const boxes: Box2D[] = [
      buildLocalSubBox2D(cab, 0, 0, width, depth, baseYMin, baseYMax),
    ];
    if (ext.left > 0) {
      const leftDepth = Math.max(1, Number(cab.leftCoverPanel?.depth) || depth);
      const leftZ = cab.leftCoverPanel?.depth ? depth / 2 - leftDepth / 2 : 0;
      boxes.push(
        buildLocalSubBox2D(
          cab,
          -width / 2 - ext.left / 2,
          leftZ,
          ext.left,
          leftDepth,
          ext.leftExtendToFloor ? 0 : baseYMin,
          baseYMax
        )
      );
    }
    if (ext.right > 0) {
      const rightDepth = Math.max(1, Number(cab.rightCoverPanel?.depth) || depth);
      const rightZ = cab.rightCoverPanel?.depth ? depth / 2 - rightDepth / 2 : 0;
      boxes.push(
        buildLocalSubBox2D(
          cab,
          width / 2 + ext.right / 2,
          rightZ,
          ext.right,
          rightDepth,
          ext.rightExtendToFloor ? 0 : baseYMin,
          baseYMax
        )
      );
    }
    return boxes;
  }

  const effectiveYMin = hasOverFridgeFloorPanel ? 0 : baseYMin;
  const totalWidth = width + ext.left + ext.right;
  const centerShiftX = (ext.right - ext.left) / 2;
  const boxes: Box2D[] = [
    buildLocalSubBox2D(cab, centerShiftX, 0, totalWidth, depth, effectiveYMin, baseYMax),
  ];

  if (ext.left > 0 && cab.leftCoverPanel?.depth && cab.leftCoverPanel.depth > depth + 0.1) {
    const leftDepth = cab.leftCoverPanel.depth;
    const leftZ = depth / 2 - leftDepth / 2;
    boxes.push(
      buildLocalSubBox2D(
        cab,
        -width / 2 - ext.left / 2,
        leftZ,
        ext.left,
        leftDepth,
        ext.leftExtendToFloor && isOverFridge ? 0 : baseYMin,
        baseYMax
      )
    );
  }

  if (ext.right > 0 && cab.rightCoverPanel?.depth && cab.rightCoverPanel.depth > depth + 0.1) {
    const rightDepth = cab.rightCoverPanel.depth;
    const rightZ = depth / 2 - rightDepth / 2;
    boxes.push(
      buildLocalSubBox2D(
        cab,
        width / 2 + ext.right / 2,
        rightZ,
        ext.right,
        rightDepth,
        ext.rightExtendToFloor && isOverFridge ? 0 : baseYMin,
        baseYMax
      )
    );
  }

  return boxes;
}

export function checkCabinetPairCollision(
  cabA: CabinetCollisionLike,
  cabB: CabinetCollisionLike,
  margin = 0.5
): { colliding: boolean; overlap: number; mtvAxis: [number, number] | null } {
  const allowOverFridgeNiche =
    (cabA.variant === 'deco_fridge' && cabB.variant === 'wall_over_fridge') ||
    (cabB.variant === 'deco_fridge' && cabA.variant === 'wall_over_fridge');

  const boxesA = getCabinetCollisionBoxes(cabA, { allowOverFridgeNiche });
  const boxesB = getCabinetCollisionBoxes(cabB, { allowOverFridgeNiche });

  let worst: { colliding: boolean; overlap: number; mtvAxis: [number, number] | null } = {
    colliding: false,
    overlap: 0,
    mtvAxis: null,
  };

  for (const bA of boxesA) {
    for (const bB of boxesB) {
      const isThinPanelTest =
        allowOverFridgeNiche && (bA.width <= 3 || bB.width <= 3);
      const effectiveMargin = isThinPanelTest ? Math.min(margin, 0.3) : margin;
      const col = checkOBBCollision(bA, bB, effectiveMargin);
      if (col.colliding && col.overlap > worst.overlap) {
        worst = col;
      }
    }
  }

  return worst;
}

export function getWallBox2D(wall: {
  start: [number, number];
  end: [number, number];
  thickness?: number;
  height?: number;
}): Box2D {
  const [x1, z1] = wall.start;
  const [x2, z2] = wall.end;
  const dx = x2 - x1;
  const dz = z2 - z1;
  const length = Math.hypot(dx, dz);
  const thickness = wall.thickness || 20;
  const height = wall.height || 250;
  const cx = (x1 + x2) / 2;
  const cz = (z1 + z2) / 2;

  const rot = Math.atan2(dx, dz);
  const cos = Math.cos(rot);
  const sin = Math.sin(rot);

  const hw = thickness / 2;
  const hd = length / 2;

  const localCorners: [number, number][] = [
    [-hw, -hd],
    [hw, -hd],
    [hw, hd],
    [-hw, hd],
  ];

  const corners: [number, number][] = localCorners.map(([lx, lz]) => [
    cx + lx * cos + lz * sin,
    cz - lx * sin + lz * cos,
  ]);

  const axes: [number, number][] = [
    [cos, -sin],
    [sin, cos],
  ];

  return {
    corners,
    center: [cx, cz],
    axes,
    width: thickness,
    depth: length,
    rotation: rot,
    yMin: 0,
    yMax: height,
  };
}

export function getPolygonSignedArea(poly: [number, number][]): number {
  if (!poly || poly.length < 3) return 0;
  let area = 0;
  for (let i = 0; i < poly.length; i++) {
    const p1 = poly[i];
    const p2 = poly[(i + 1) % poly.length];
    area += (p1[0] * p2[1] - p2[0] * p1[1]);
  }
  return area / 2;
}

export function getWallInwardNormal(
  x1: number,
  z1: number,
  x2: number,
  z2: number,
  roomPoly: [number, number][] = []
): [number, number] {
  const dx = x2 - x1;
  const dz = z2 - z1;
  const wallLen = Math.hypot(dx, dz);
  if (wallLen < 0.0001) return [0, 1];

  const uX = dx / wallLen;
  const uZ = dz / wallLen;

  let nX = -uZ;
  let nZ = uX;

  if (roomPoly && roomPoly.length >= 3) {
    const signedArea = getPolygonSignedArea(roomPoly);
    if (signedArea < 0) {
      nX = uZ;
      nZ = -uX;
    }

    // Comprobación local con punto de prueba perpendicular al punto medio del muro
    const midX = (x1 + x2) / 2;
    const midZ = (z1 + z2) / 2;
    const testDist = 2.0;
    const isCandidateInside = isPointInPolygon(midX + nX * testDist, midZ + nZ * testDist, roomPoly);
    const isOppositeInside = isPointInPolygon(midX - nX * testDist, midZ - nZ * testDist, roomPoly);

    if (!isCandidateInside && isOppositeInside) {
      nX = -nX;
      nZ = -nZ;
    }
  }

  return [nX, nZ];
}

export interface WallInteriorSpan {
  sInnerStart: number;
  sInnerEnd: number;
  innerLength: number;
  wLen: number;
  isStartOnLeft: boolean;
}

/**
 * Calcula el tramo útil interior [sInnerStart, sInnerEnd] de un muro
 * medido entre las caras interiores de los muros contiguos en sus extremos,
 * e indica si `start` corresponde al extremo izquierdo visto desde el interior.
 */
export function getWallInteriorSpan(
  wall: { id?: string; start: [number, number]; end: [number, number]; thickness?: number; isInterior?: boolean },
  allWalls: Array<{ id?: string; start: [number, number]; end: [number, number]; thickness?: number; isInterior?: boolean }> = [],
  roomPoly: [number, number][] = []
): WallInteriorSpan {
  const [x1, z1] = wall.start;
  const [x2, z2] = wall.end;
  const dx = x2 - x1;
  const dz = z2 - z1;
  const wLen = Math.hypot(dx, dz);
  if (wLen < 1) {
    return { sInnerStart: 0, sInnerEnd: wLen, innerLength: wLen, wLen, isStartOnLeft: true };
  }

  const uX = dx / wLen;
  const uZ = dz / wLen;
  const [nX, nZ] = getWallInwardNormal(x1, z1, x2, z2, roomPoly);
  const tSelf = wall.thickness || 20;

  // Visto desde el interior hacia la cara interior del muro (-n), la derecha del observador es (nZ, -nX).
  // Si coincide con +u (start -> end), entonces start está a la izquierda y end a la derecha.
  const isStartOnLeft = nZ * uX - nX * uZ >= 0;

  const computeEndpointInset = (pt: [number, number], uDirX: number, uDirZ: number): number => {
    let bestInset = 0;

    for (const other of allWalls) {
      if (wall.id && other.id && other.id === wall.id) continue;
      const [ox1, oz1] = other.start;
      const [ox2, oz2] = other.end;
      const oLen = Math.hypot(ox2 - ox1, oz2 - oz1);
      if (oLen < 1) continue;

      const sameSeg =
        (Math.hypot(ox1 - x1, oz1 - z1) < 0.5 && Math.hypot(ox2 - x2, oz2 - z2) < 0.5) ||
        (Math.hypot(ox1 - x2, oz1 - z2) < 0.5 && Math.hypot(ox2 - x1, oz2 - z1) < 0.5);
      if (sameSeg) continue;

      const tOther = other.thickness || 20;
      const distStart = Math.hypot(ox1 - pt[0], oz1 - pt[1]);
      const distEnd = Math.hypot(ox2 - pt[0], oz2 - pt[1]);

      if (distStart < 1.0 || distEnd < 1.0) {
        // Dirección del muro vecino saliendo desde el vértice compartido
        const vX = distStart < 1.0 ? (ox2 - ox1) / oLen : (ox1 - ox2) / oLen;
        const vZ = distStart < 1.0 ? (oz2 - oz1) / oLen : (oz1 - oz2) / oLen;

        // Solo si el muro vecino entra hacia el lado interior de este muro (esquina interior)
        const dotInward = vX * nX + vZ * nZ;
        if (dotInward > 0.05) {
          const [onX, onZ] = getWallInwardNormal(ox1, oz1, ox2, oz2, roomPoly);
          // Asegurar que la normal del vecino apunta hacia el interior de este muro (+uDir)
          const otherNormalSign = onX * uDirX + onZ * uDirZ >= 0 ? 1 : -1;
          const effOnX = onX * otherNormalSign;
          const effOnZ = onZ * otherNormalSign;

          // Intersección de ambas caras interiores:
          // pt + (tSelf/2)*n + t*uDir = pt + (tOther/2)*effOn + k*v
          const denom = uDirX * vZ - uDirZ * vX;
          if (Math.abs(denom) > 1e-4) {
            const dX = (tOther / 2) * effOnX - (tSelf / 2) * nX;
            const dZ = (tOther / 2) * effOnZ - (tSelf / 2) * nZ;
            const tIntersect = (dX * vZ - dZ * vX) / denom;
            if (tIntersect > bestInset && tIntersect < wLen / 3) {
              bestInset = tIntersect;
            }
          }
        }
      } else {
        // Caso tabique interior cuyo extremo topa en el tramo intermedio de otro muro
        const ouX = (ox2 - ox1) / oLen;
        const ouZ = (oz2 - oz1) / oLen;
        const sOther = (pt[0] - ox1) * ouX + (pt[1] - oz1) * ouZ;
        if (sOther >= -1 && sOther <= oLen + 1) {
          const projX = ox1 + sOther * ouX;
          const projZ = oz1 + sOther * ouZ;
          const distToLine = Math.hypot(pt[0] - projX, pt[1] - projZ);
          if (distToLine < 1.0 && Math.abs(uDirX * ouX + uDirZ * ouZ) < 0.3) {
            const inset = tOther / 2;
            if (inset > bestInset && inset < wLen / 3) {
              bestInset = inset;
            }
          }
        }
      }
    }

    return Math.round(bestInset * 100) / 100;
  };

  const startInset = computeEndpointInset([x1, z1], uX, uZ);
  const endInset = computeEndpointInset([x2, z2], -uX, -uZ);

  const sInnerStart = startInset;
  const sInnerEnd = Math.max(sInnerStart + 10, wLen - endInset);

  return {
    sInnerStart,
    sInnerEnd,
    innerLength: Math.max(0, sInnerEnd - sInnerStart),
    wLen,
    isStartOnLeft,
  };
}

export function getPillarBox2D(
  el: ArchitecturalElement,
  walls: any[] = [],
  roomPoly: [number, number][] = []
): Box2D {
  const width = Number(el.width) || 40;
  const height = Number(el.height) || 240;
  const depth = Number(el.depth) || 20;
  const elevation = Number(el.elevation) || 0;

  let cx = Number(el.position?.[0]) || 0;
  let cz = Number(el.position?.[2]) || 0;
  let rot = Number(el.rotation) || 0;

  let uX = 1;
  let uZ = 0;
  let nX = 0;
  let nZ = 1;

  const wall = el.wallId
    ? walls.find((w) => w.id === el.wallId || `wall_${w.id}` === el.wallId || w.id === `wall_${el.wallId}`)
    : null;
  if (wall) {
    const [x1, z1] = wall.start;
    const [x2, z2] = wall.end;
    const dx = x2 - x1;
    const dz = z2 - z1;
    const wLen = Math.hypot(dx, dz);
    if (wLen > 1) {
      uX = dx / wLen;
      uZ = dz / wLen;
      const normal = getWallInwardNormal(x1, z1, x2, z2, roomPoly);
      nX = normal[0];
      nZ = normal[1];

      const wMidX = (x1 + x2) / 2;
      const wMidZ = (z1 + z2) / 2;
      const offset = Number(el.offset) || 0;

      const pWallX = wMidX + offset * uX;
      const pWallZ = wMidZ + offset * uZ;

      const wallThick = wall.thickness || 20;
      // Anclado a la cara interior del muro: su cara trasera queda a ras de wallThick/2
      const shiftNormal = wallThick / 2 + depth / 2;

      cx = pWallX + nX * shiftNormal;
      cz = pWallZ + nZ * shiftNormal;

      rot = Math.atan2(nX, nZ);
    }
  } else {
    const cosR = Math.cos(rot);
    const sinR = Math.sin(rot);
    uX = cosR;
    uZ = sinR;
    nX = -sinR;
    nZ = cosR;
  }

  const hw = width / 2;
  const hd = depth / 2;

  const corners: [number, number][] = [
    [cx - hw * uX - hd * nX, cz - hw * uZ - hd * nZ],
    [cx + hw * uX - hd * nX, cz + hw * uZ - hd * nZ],
    [cx + hw * uX + hd * nX, cz + hw * uZ + hd * nZ],
    [cx - hw * uX + hd * nX, cz - hw * uZ + hd * nZ],
  ];

  const axes: [number, number][] = [
    [uX, uZ],
    [nX, nZ],
  ];

  return {
    corners,
    center: [cx, cz],
    axes,
    width,
    depth,
    rotation: rot,
    yMin: elevation,
    yMax: elevation + height,
  };
}

export function getPillarsBox2D(
  elements: ArchitecturalElement[] = [],
  walls: any[] = [],
  roomPoly: [number, number][] = []
): Box2D[] {
  if (!elements || elements.length === 0) return [];
  return elements
    .filter((el) => el.type === 'pillar')
    .map((el) => getPillarBox2D(el, walls, roomPoly));
}

export function checkOBBCollision(
  boxA: Box2D,
  boxB: Box2D,
  margin = 0.5
): { colliding: boolean; overlap: number; mtvAxis: [number, number] | null } {
  // Check vertical overlap first
  const vOverlap = Math.min(boxA.yMax, boxB.yMax) - Math.max(boxA.yMin, boxB.yMin);
  if (vOverlap <= 5) {
    return { colliding: false, overlap: 0, mtvAxis: null };
  }

  const axes = [...boxA.axes, ...boxB.axes];
  let minOverlap = Infinity;
  let smallestAxis: [number, number] | null = null;

  for (const axis of axes) {
    // Project boxA corners onto axis
    let minA = Infinity;
    let maxA = -Infinity;
    for (const c of boxA.corners) {
      const proj = c[0] * axis[0] + c[1] * axis[1];
      if (proj < minA) minA = proj;
      if (proj > maxA) maxA = proj;
    }

    // Project boxB corners onto axis
    let minB = Infinity;
    let maxB = -Infinity;
    for (const c of boxB.corners) {
      const proj = c[0] * axis[0] + c[1] * axis[1];
      if (proj < minB) minB = proj;
      if (proj > maxB) maxB = proj;
    }

    // Check interval overlap
    const overlap = Math.min(maxA, maxB) - Math.max(minA, minB);
    if (overlap <= margin) {
      // Separating axis found -> No collision
      return { colliding: false, overlap: 0, mtvAxis: null };
    }

    if (overlap < minOverlap) {
      minOverlap = overlap;
      // Ensure axis points from boxB toward boxA
      const centerAProj = boxA.center[0] * axis[0] + boxA.center[1] * axis[1];
      const centerBProj = boxB.center[0] * axis[0] + boxB.center[1] * axis[1];
      if (centerAProj < centerBProj) {
        smallestAxis = [-axis[0], -axis[1]];
      } else {
        smallestAxis = [axis[0], axis[1]];
      }
    }
  }

  return { colliding: true, overlap: minOverlap, mtvAxis: smallestAxis };
}

// Algoritmo Ray-Casting para comprobar si un punto (x, z) está dentro del polígono de la habitación
export function isPointInPolygon(x: number, z: number, poly: [number, number][]): boolean {
  if (!poly || poly.length < 3) return true;
  let inside = false;
  const n = poly.length;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = poly[i][0];
    const zi = poly[i][1];
    const xj = poly[j][0];
    const zj = poly[j][1];
    const intersect =
      zi > z !== zj > z &&
      x < ((xj - xi) * (z - zi)) / (zj - zi + 0.00000001) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

// Calcula la distancia euclidiana y el punto más cercano sobre un segmento [A, B]
export function getClosestPointOnSegment(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number
): { point: [number, number]; t: number; dist: number } {
  const abX = bx - ax;
  const abZ = bz - az;
  const abLen2 = abX * abX + abZ * abZ;
  if (abLen2 === 0) {
    const d = Math.hypot(px - ax, pz - az);
    return { point: [ax, az], t: 0, dist: d };
  }
  const apX = px - ax;
  const apZ = pz - az;
  const t = Math.max(0, Math.min(1, (apX * abX + apZ * abZ) / abLen2));
  const cx = ax + t * abX;
  const cz = az + t * abZ;
  return { point: [cx, cz], t, dist: Math.hypot(px - cx, pz - cz) };
}

// Comprueba si una caja 2D de mueble está completamente dentro del polígono de la habitación
export function isBoxInsidePolygon(
  box: Box2D,
  poly: [number, number][],
  tolerance = 1.0
): boolean {
  if (!poly || poly.length < 3) return true;
  if (!isPointInPolygon(box.center[0], box.center[1], poly)) return false;

  for (const [cx, cz] of box.corners) {
    if (!isPointInPolygon(cx, cz, poly)) {
      let minDist = Infinity;
      for (let i = 0; i < poly.length; i++) {
        const p1 = poly[i];
        const p2 = poly[(i + 1) % poly.length];
        const proj = getClosestPointOnSegment(cx, cz, p1[0], p1[1], p2[0], p2[1]);
        if (proj.dist < minDist) minDist = proj.dist;
      }
      if (minDist > tolerance) return false;
    }
  }
  return true;
}

/**
 * Constrains a candidate cabinet position strictly inside the room boundary and away from wall cores.
 */
export function constrainInsideRoomAndWalls(
  pos: [number, number, number],
  rot: number,
  cabWidth: number,
  cabDepth: number,
  cabHeight: number,
  walls: any[] = [],
  roomPoly: [number, number][] = [],
  architecturalElements: ArchitecturalElement[] = [],
  wallDecorations?: Record<string, WallDecorationItem>,
  adminTextures?: CustomTextureLike[],
  coverExtents?: { left: number; right: number }
): [number, number, number] {
  let [cx, cy, cz] = pos;

  if (roomPoly.length < 3 && (!walls || walls.length === 0)) {
    return [cx, cy, cz];
  }

  const leftPad = coverExtents?.left ? Math.max(0, coverExtents.left) : 0;
  const rightPad = coverExtents?.right ? Math.max(0, coverExtents.right) : 0;
  const makeConstrainedBox = (x: number, y: number, z: number): Box2D =>
    leftPad > 0 || rightPad > 0
      ? buildLocalSubBox2D(
          { position: [x, y, z], rotation: rot },
          (rightPad - leftPad) / 2,
          0,
          cabWidth + leftPad + rightPad,
          cabDepth,
          y - cabHeight / 2,
          y + cabHeight / 2
        )
      : getCabinetBox2D({
          position: [x, y, z],
          width: cabWidth,
          depth: cabDepth,
          height: cabHeight,
          rotation: rot,
        });

  // Iterate relaxation steps to ensure no corner penetrates walls or exits the room boundary
  for (let iter = 0; iter < 4; iter++) {
    const box = makeConstrainedBox(cx, cy, cz);

    // 1. Constrain against actual wall segments (finite segments)
    if (walls && walls.length > 0) {
      for (const w of walls) {
        const x1 = w.start[0];
        const z1 = w.start[1];
        const x2 = w.end[0];
        const z2 = w.end[1];
        const dx = x2 - x1;
        const dz = z2 - z1;
        const wallLen = Math.hypot(dx, dz);
        if (wallLen < 1) continue;

        const uX = dx / wallLen;
        const uZ = dz / wallLen;
        const thickness = w.thickness || 20;

        // Inward normal pointing into the room
        const [nX, nZ] = getWallInwardNormal(x1, z1, x2, z2, roomPoly);
        const isInteriorWall = Boolean(w.isInterior || (w.id && !w.id.startsWith('wall_v_') && !/^wall_\d+_/.test(w.id)));

        if (isInteriorWall) {
          const wallBox = getWallBox2D(w);
          const col = checkOBBCollision(box, wallBox, 0.1);
          if (col.colliding && col.mtvAxis && col.overlap > 0.1) {
            cx += col.mtvAxis[0] * (col.overlap + 0.1);
            cz += col.mtvAxis[1] * (col.overlap + 0.1);
          }
        }

        const claddingSpan = getWallCladdingSpan(w, wallDecorations, roomPoly, adminTextures);
        let cabCladdingOffset = 0;
        if (claddingSpan) {
          let cabSMin = Infinity;
          let cabSMax = -Infinity;
          for (const [px, pz] of box.corners) {
            const sC = (px - x1) * uX + (pz - z1) * uZ;
            if (sC < cabSMin) cabSMin = sC;
            if (sC > cabSMax) cabSMax = sC;
          }
          if (Math.min(cabSMax, claddingSpan.sMax) - Math.max(cabSMin, claddingSpan.sMin) > 0.2) {
            cabCladdingOffset = claddingSpan.offsetCm;
          }
        }

        // Check if any corner penetrates THIS finite wall segment (or its physical cladding)
        let maxPerimeterPush = 0;
        let maxInteriorPosPush = 0;
        let maxInteriorNegPush = 0;
        for (const [px, pz] of box.corners) {
          const s = (px - x1) * uX + (pz - z1) * uZ;
          // Only apply if the point is within this finite wall segment span
          if (s >= -2 && s <= wallLen + 2) {
            const distFromWallLine = (px - x1) * nX + (pz - z1) * nZ;

            if (isInteriorWall) {
              // Muro interior: sólo empujar si el vértice penetra físicamente dentro del espesor del tabique o su revestimiento
              const requiredDist = thickness / 2 + (distFromWallLine >= 0 ? cabCladdingOffset : 0);
              if (Math.abs(distFromWallLine) < requiredDist - 0.02) {
                const push = requiredDist - Math.abs(distFromWallLine);
                if (distFromWallLine >= 0) {
                  if (push > maxInteriorPosPush) maxInteriorPosPush = push;
                } else {
                  if (push > maxInteriorNegPush) maxInteriorNegPush = push;
                }
              }
            } else {
              // Muro perimetral exterior: empuje hacia el interior de la habitación sin despegar si ya está a ras
              const requiredDist = thickness / 2 + cabCladdingOffset;
              if (distFromWallLine < requiredDist - 0.02) {
                const push = requiredDist - distFromWallLine;
                if (push > maxPerimeterPush) maxPerimeterPush = push;
              }
            }
          }
        }
        if (maxPerimeterPush > 0) {
          cx += maxPerimeterPush * nX;
          cz += maxPerimeterPush * nZ;
        }
        if (maxInteriorPosPush > 0) {
          cx += maxInteriorPosPush * nX;
          cz += maxInteriorPosPush * nZ;
        } else if (maxInteriorNegPush > 0) {
          cx -= maxInteriorNegPush * nX;
          cz -= maxInteriorNegPush * nZ;
        }
      }
    }

    // 2. Clamp corners inside room polygon
    if (roomPoly.length >= 3) {
      const currentBox = makeConstrainedBox(cx, cy, cz);

      for (const [cpx, cpz] of currentBox.corners) {
        if (!isPointInPolygon(cpx, cpz, roomPoly)) {
          let closestDist = Infinity;
          let closestPt: [number, number] = [cpx, cpz];
          let edgeStart: [number, number] = [0, 0];
          let edgeEnd: [number, number] = [0, 0];

          for (let i = 0; i < roomPoly.length; i++) {
            const p1 = roomPoly[i];
            const p2 = roomPoly[(i + 1) % roomPoly.length];
            const cp = getClosestPointOnSegment(cpx, cpz, p1[0], p1[1], p2[0], p2[1]);
            if (cp.dist < closestDist) {
              closestDist = cp.dist;
              closestPt = cp.point;
              edgeStart = p1;
              edgeEnd = p2;
            }
          }

          const [edgeNormalX, edgeNormalZ] = getWallInwardNormal(
            edgeStart[0],
            edgeStart[1],
            edgeEnd[0],
            edgeEnd[1],
            roomPoly
          );

          // Push the point directly back across the edge into the room interior
          const pushX = (closestPt[0] - cpx) + edgeNormalX * 0.05;
          const pushZ = (closestPt[1] - cpz) + edgeNormalZ * 0.05;
          cx += pushX;
          cz += pushZ;
          break;
        }
      }
    }

    // 3. Constrain against architectural pillars (act as structural obstacles)
    if (architecturalElements && architecturalElements.length > 0) {
      const pillarBoxes = getPillarsBox2D(architecturalElements, walls, roomPoly);
      for (const pBox of pillarBoxes) {
        const curBox = makeConstrainedBox(cx, cy, cz);
        const col = checkOBBCollision(curBox, pBox, 0.2);
        if (col.colliding && col.mtvAxis && col.overlap > 0.05) {
          cx += col.mtvAxis[0] * (col.overlap + 0.1);
          cz += col.mtvAxis[1] * (col.overlap + 0.1);
        }
      }
    }
  }

  return [cx, cy, cz];
}

/**
 * Re-snaps and clamps all cabinets when the room dimensions, shape or vertices change.
 * Ensures every cabinet stays strictly within the interior boundary and snaps to the nearest wall.
 */
export function repositionCabinetsOnRoomChange(
  cabinets: CabinetType[],
  walls: any[],
  roomConfig?: any
): CabinetType[] {
  if (!cabinets || cabinets.length === 0) return [];

  const vertices = roomConfig?.vertices || [];
  let roomPoly: [number, number][] = [];
  if (vertices.length >= 3) {
    roomPoly = vertices.map((v: any) => [v.x, v.y]);
  } else if (walls && walls.length >= 3) {
    roomPoly = walls.map((w: any) => [w.start[0], w.start[1]]);
  }

  const wallBoundTypes = new Set(['base', 'wall', 'tall', 'closet']);

  return cabinets.map((cab) => {
    const isWallBound =
      wallBoundTypes.has(cab.type) ||
      cab.variant === 'deco_hood' ||
      cab.variant === 'deco_stove' ||
      cab.variant === 'deco_fridge' ||
      cab.variant === 'deco_dishwasher';

    if (isWallBound && walls && walls.length > 0) {
      let bestWall: any = null;
      let bestDist = Infinity;
      let bestS = 0;
      let bestNormal: [number, number] = [0, 1];
      let bestWallLen = 0;

      for (const w of walls) {
        const x1 = w.start[0];
        const z1 = w.start[1];
        const x2 = w.end[0];
        const z2 = w.end[1];
        const dx = x2 - x1;
        const dz = z2 - z1;
        const wallLen = Math.hypot(dx, dz);
        if (wallLen < 1) continue;

        const uX = dx / wallLen;
        const uZ = dz / wallLen;

        const [nX, nZ] = getWallInwardNormal(x1, z1, x2, z2, roomPoly);
        const isInteriorWall = Boolean(w.isInterior || (w.id && !w.id.startsWith('wall_v_') && !/^wall_\d+_/.test(w.id)));
        const candidateDirs = isInteriorWall ? [1, -1] : [1];

        const isRotatedPeninsula = Boolean(
          cab.isPeninsulaConnector && cab.peninsulaConnectorMode !== 'corner_blind'
        );
        const spanAlongWall = isRotatedPeninsula ? cab.depth : cab.width;
        const depthFromWall = isRotatedPeninsula ? cab.width : cab.depth;
        const s = (cab.position[0] - x1) * uX + (cab.position[2] - z1) * uZ;
        const sClamped = Math.max(spanAlongWall / 2 + 0.5, Math.min(wallLen - spanAlongWall / 2 - 0.5, s));
        const projX = x1 + sClamped * uX;
        const projZ = z1 + sClamped * uZ;
        const wallThickness = w.thickness || roomConfig?.wallThickness || 20;
        const flushDist = wallThickness / 2 + depthFromWall / 2;

        for (const dir of candidateDirs) {
          const curNX = nX * dir;
          const curNZ = nZ * dir;
          const candX = projX + flushDist * curNX;
          const candZ = projZ + flushDist * curNZ;
          const dist = Math.hypot(cab.position[0] - candX, cab.position[2] - candZ);

          if (dist < bestDist) {
            bestDist = dist;
            bestWall = w;
            bestS = sClamped;
            bestNormal = [curNX, curNZ];
            bestWallLen = wallLen;
          }
        }
      }

      if (bestWall) {
        const isRotatedPeninsula = Boolean(
          cab.isPeninsulaConnector && cab.peninsulaConnectorMode !== 'corner_blind'
        );
        const wallThickness = bestWall.thickness || roomConfig?.wallThickness || 20;
        const flushDist = wallThickness / 2 + (isRotatedPeninsula ? cab.width : cab.depth) / 2;
        const baseWallRot = Math.atan2(bestNormal[0], bestNormal[1]);
        const rot = isRotatedPeninsula
          ? normalizeAngleRad(baseWallRot + (cab.peninsulaBackSide === 'left' ? -Math.PI / 2 : Math.PI / 2))
          : baseWallRot;
        const uX = (bestWall.end[0] - bestWall.start[0]) / bestWallLen;
        const uZ = (bestWall.end[1] - bestWall.start[1]) / bestWallLen;
        const newX = bestWall.start[0] + bestS * uX + flushDist * bestNormal[0];
        const newZ = bestWall.start[1] + bestS * uZ + flushDist * bestNormal[1];

        let newY = cab.position[1];
        if (
          cab.type === 'base' ||
          cab.type === 'tall' ||
          cab.type === 'closet' ||
          cab.type === 'island' ||
          cab.variant === 'deco_stove' ||
          cab.variant === 'deco_fridge' ||
          cab.variant === 'deco_dishwasher' ||
          cab.variant === 'deco_plant' ||
          cab.variant === 'deco_barstool'
        ) {
          newY = cab.height / 2;
        } else if (cab.type === 'wall') {
          newY = cab.position[1] || 140 + cab.height / 2;
        } else if (cab.variant === 'deco_hood') {
          newY = cab.position[1] || 145 + cab.height / 2;
        }

        const constrainedPos = constrainInsideRoomAndWalls(
          [newX, newY, newZ],
          rot,
          cab.width,
          cab.depth,
          cab.height,
          walls,
          roomPoly
        );

        return {
          ...cab,
          position: constrainedPos,
          rotation: rot,
        };
      }
    }

    const constrainedPos = constrainInsideRoomAndWalls(
      cab.position,
      cab.rotation || 0,
      cab.width,
      cab.depth,
      cab.height,
      walls,
      roomPoly
    );

    return {
      ...cab,
      position: constrainedPos,
    };
  });
}

export function isCandidateValid(
  candidate: CabinetCollisionLike,
  existingCabinets: CabinetType[],
  walls: any[] = [],
  ignoreId?: string | null,
  roomPoly: [number, number][] = [],
  architecturalElements: ArchitecturalElement[] = [],
  wallDecorations?: Record<string, WallDecorationItem>,
  adminTextures?: CustomTextureLike[]
): boolean {
  const candBoxes = getCabinetCollisionBoxes(candidate);

  // 1. Validar colisión contra otros muebles
  for (const cab of existingCabinets) {
    if (ignoreId && cab.id === ignoreId) continue;
    const isContactWithPantry =
      ((candidate as any).variant === 'tall_terminal_shelves' && ((cab as any).type === 'tall' || (cab as any).type === 'base')) ||
      (((cab as any).variant === 'tall_terminal_shelves') && ((candidate as any).type === 'tall' || (candidate as any).type === 'base'));
    const result = checkCabinetPairCollision(candidate, cab, isContactWithPantry ? 2.5 : 0.8);
    if (result.colliding) {
      return false;
    }
  }

  // 2. Validar colisión contra tabiques/muros y revestimientos físicos (ripado)
  for (const wall of walls) {
    const wallBox = getWallBox2D(wall);
    for (const candBox of candBoxes) {
      if (checkOBBCollision(candBox, wallBox, 0.8).colliding) {
        return false;
      }
    }
    const claddingSpan = getWallCladdingSpan(wall, wallDecorations, roomPoly, adminTextures);
    if (claddingSpan) {
      const claddingBox = getWallCladdingBox2D(wall, claddingSpan, roomPoly);
      if (claddingBox) {
        for (const candBox of candBoxes) {
          if (checkOBBCollision(candBox, claddingBox, 0.4).colliding) {
            return false;
          }
        }
      }
    }
  }

  // 3. Validar colisión contra pilares arquitectónicos
  if (architecturalElements && architecturalElements.length > 0) {
    const pillarBoxes = getPillarsBox2D(architecturalElements, walls, roomPoly);
    for (const pBox of pillarBoxes) {
      for (const candBox of candBoxes) {
        if (checkOBBCollision(candBox, pBox, 0.5).colliding) {
          return false;
        }
      }
    }
  }

  // 4. Validar que el mueble quede dentro del polígono interior de la cocina
  if (roomPoly.length >= 3) {
    for (const candBox of candBoxes) {
      if (!isBoxInsidePolygon(candBox, roomPoly, 1.5)) {
        return false;
      }
    }
  }

  return true;
}

/**
 * Detecta todos los muebles que presentan superposición volumétrica real (3D OBB + altura Y)
 * entre sí. Retorna un mapa id -> lista de IDs con los que colisiona.
 */
export function getOverlappingCabinetIds(
  cabinets: CabinetType[],
  margin = 1.5
): Map<string, string[]> {
  const overlaps = new Map<string, string[]>();
  if (!cabinets || cabinets.length < 2) return overlaps;

  for (let i = 0; i < cabinets.length; i++) {
    const cabA = cabinets[i];
    for (let j = i + 1; j < cabinets.length; j++) {
      const cabB = cabinets[j];
      const isContactWithPantry =
        (cabA.variant === 'tall_terminal_shelves' && (cabB.type === 'tall' || cabB.type === 'base')) ||
        (cabB.variant === 'tall_terminal_shelves' && (cabA.type === 'tall' || cabA.type === 'base'));
      const effectiveMargin = isContactWithPantry ? 2.5 : margin;
      if (checkCabinetPairCollision(cabA, cabB, effectiveMargin).colliding) {
        const listA = overlaps.get(cabA.id);
        if (listA) listA.push(cabB.id);
        else overlaps.set(cabA.id, [cabB.id]);

        const listB = overlaps.get(cabB.id);
        if (listB) listB.push(cabA.id);
        else overlaps.set(cabB.id, [cabA.id]);
      }
    }
  }

  return overlaps;
}

export function resolveCabinetsAgainstPillars(
  cabinets: CabinetType[],
  elements: ArchitecturalElement[] = [],
  walls: any[] = [],
  roomPoly: [number, number][] = []
): CabinetType[] {
  const pillarBoxes = getPillarsBox2D(elements, walls, roomPoly);
  if (pillarBoxes.length === 0) return cabinets;

  return cabinets.map((cab) => {
    let [cx, cy, cz] = cab.position;
    const rot = cab.rotation || 0;
    let modified = false;

    // Detect if cabinet is flush against a wall
    let wallDir: [number, number] | null = null;
    let wallInward: [number, number] | null = null;
    let wallStartPt: [number, number] | null = null;
    let wallLength = 0;
    let flushDist = 0;

    for (const w of walls) {
      const [wx1, wz1] = w.start;
      const [wx2, wz2] = w.end;
      const wLen = Math.hypot(wx2 - wx1, wz2 - wz1);
      if (wLen < 1) continue;
      const [nX, nZ] = getWallInwardNormal(wx1, wz1, wx2, wz2, roomPoly);
      const distNormal = Math.abs((cx - wx1) * nX + (cz - wz1) * nZ);
      const wallThick = w.thickness || 20;
      const expectedFlush = wallThick / 2 + cab.depth / 2;
      if (distNormal < expectedFlush + 15) {
        wallDir = [(wx2 - wx1) / wLen, (wz2 - wz1) / wLen];
        wallInward = [nX, nZ];
        wallStartPt = [wx1, wz1];
        wallLength = wLen;
        flushDist = expectedFlush;
        break;
      }
    }

    for (let iter = 0; iter < 5; iter++) {
      let collided = false;
      const cabBox = getCabinetBox2D({
        position: [cx, cy, cz],
        width: cab.width,
        depth: cab.depth,
        height: cab.height,
        rotation: rot,
      });

      for (const pBox of pillarBoxes) {
        const col = checkOBBCollision(cabBox, pBox, 0.2);
        if (col.colliding && col.mtvAxis && col.overlap > 0.05) {
          collided = true;
          modified = true;

          if (wallDir && wallStartPt && wallInward) {
            // Push along the wall direction to remain tight to the wall
            const sCab = (cx - wallStartPt[0]) * wallDir[0] + (cz - wallStartPt[1]) * wallDir[1];
            
            // Calculate true projected range of pillar along wallDir
            let pMin = Infinity;
            let pMax = -Infinity;
            for (const c of pBox.corners) {
              const sProj = (c[0] - wallStartPt[0]) * wallDir[0] + (c[1] - wallStartPt[1]) * wallDir[1];
              if (sProj < pMin) pMin = sProj;
              if (sProj > pMax) pMax = sProj;
            }

            const pCenter = (pMin + pMax) / 2;
            const pushDir = sCab >= pCenter ? 1 : -1;
            let newS = pushDir > 0 ? (pMax + cab.width / 2 + 0.05) : (pMin - cab.width / 2 - 0.05);

            // Clamp to wall boundaries
            newS = Math.max(cab.width / 2 + 0.5, Math.min(wallLength - cab.width / 2 - 0.5, newS));
            cx = wallStartPt[0] + newS * wallDir[0] + flushDist * wallInward[0];
            cz = wallStartPt[1] + newS * wallDir[1] + flushDist * wallInward[1];
          } else {
            cx += col.mtvAxis[0] * (col.overlap + 0.2);
            cz += col.mtvAxis[1] * (col.overlap + 0.2);
          }
        }
      }
      if (!collided) break;
    }

    if (!modified) return cab;

    const constrained = constrainInsideRoomAndWalls(
      [cx, cy, cz],
      rot,
      cab.width,
      cab.depth,
      cab.height,
      walls,
      roomPoly,
      elements
    );

    return {
      ...cab,
      position: constrained,
    };
  });
}

export interface SnapAndCollisionResult {
  position: [number, number, number];
  rotation: number;
  isSnapped: boolean;
  isColliding: boolean;
}

export function resolvePlacement({
  mouseX,
  mouseZ,
  cabWidth,
  cabHeight,
  cabDepth,
  cabType,
  variant,
  customY,
  preferredRot = 0,
  cabinets,
  ignoreId = null,
  walls = [],
  roomVertices = [],
  architecturalElements = [],
  wallDecorations,
  adminTextures,
  leftCoverPanel,
  rightCoverPanel,
}: {
  mouseX: number;
  mouseZ: number;
  cabWidth: number;
  cabHeight: number;
  cabDepth: number;
  cabType: string;
  variant?: string;
  customY?: number;
  preferredRot?: number;
  cabinets: CabinetType[];
  ignoreId?: string | null;
  walls?: any[];
  roomVertices?: { x: number; y: number }[];
  architecturalElements?: ArchitecturalElement[];
  wallDecorations?: Record<string, WallDecorationItem>;
  adminTextures?: CustomTextureLike[];
  leftCoverPanel?: CoverPanelLike;
  rightCoverPanel?: CoverPanelLike;
}): SnapAndCollisionResult {
  // Altura estándar según tipología o altura personalizada
  const defaultY =
    customY !== undefined
      ? customY
      : cabType === 'wall'
      ? 140 + cabHeight / 2
      : variant === 'deco_hood'
      ? 145 + cabHeight / 2
      : cabType === 'decoration' && variant === 'window'
      ? 90 + cabHeight / 2
      : cabHeight / 2;

  const otherCabinets = cabinets.filter((c) => !ignoreId || c.id !== ignoreId);
  const movingCab = ignoreId ? cabinets.find((c) => c.id === ignoreId) : undefined;
  const effectiveLeftCover =
    leftCoverPanel ??
    movingCab?.leftCoverPanel ??
    (!ignoreId && variant === 'wall_over_fridge' ? { enabled: true, extendToFloor: true } : undefined);
  const effectiveRightCover =
    rightCoverPanel ??
    movingCab?.rightCoverPanel ??
    (!ignoreId && variant === 'wall_over_fridge' ? { enabled: true, extendToFloor: true } : undefined);
  const movingExt = getCabinetCoverExtents({
    leftCoverPanel: effectiveLeftCover,
    rightCoverPanel: effectiveRightCover,
  });
  const movingCoverParam =
    movingExt.left > 0 || movingExt.right > 0
      ? { left: movingExt.left, right: movingExt.right }
      : undefined;
  const makeCand = (pos: [number, number, number], rot: number): CabinetCollisionLike => ({
    position: pos,
    width: cabWidth,
    depth: cabDepth,
    height: cabHeight,
    rotation: rot,
    type: cabType,
    variant,
    leftCoverPanel: effectiveLeftCover,
    rightCoverPanel: effectiveRightCover,
  });
  const isMovingRotatedPeninsula = Boolean(
    movingCab?.isPeninsulaConnector && movingCab.peninsulaConnectorMode !== 'corner_blind'
  );

  // Polígono de la estancia (XZ)
  let roomPoly: [number, number][] = [];
  if (roomVertices && roomVertices.length >= 3) {
    roomPoly = roomVertices.map((v) => [v.x, v.y]);
  } else if (walls && walls.length >= 3) {
    roomPoly = walls.map((w) => [w.start[0], w.start[1]]);
  }

  // Centroide del polígono
  let roomCenterX = 0;
  let roomCenterZ = 0;
  if (roomPoly.length > 0) {
    let sumX = 0;
    let sumZ = 0;
    roomPoly.forEach(([vx, vz]) => {
      sumX += vx;
      sumZ += vz;
    });
    roomCenterX = sumX / roomPoly.length;
    roomCenterZ = sumZ / roomPoly.length;
  }

  // Construir lista efectiva de muros si vienen desde vertices de habitación
  let effectiveWalls = walls && walls.length > 0 ? walls : [];
  if (effectiveWalls.length === 0 && roomVertices && roomVertices.length >= 3) {
    effectiveWalls = [];
    const n = roomVertices.length;
    for (let i = 0; i < n; i++) {
      const vCur = roomVertices[i];
      const vNext = roomVertices[(i + 1) % n];
      effectiveWalls.push({
        id: `wall_v_${i}`,
        start: [vCur.x, vCur.y],
        end: [vNext.x, vNext.y],
        thickness: 20,
        height: 240,
      });
    }
  }

  const pillarBoxes = getPillarsBox2D(architecturalElements, effectiveWalls, roomPoly);
  const isFreeFloorBarStool = variant === 'deco_barstool';

  // 1. Detección y atracción magnética a otros muebles adyacentes y pilares (Snapping Flanco a Flanco suave)
  const snapThreshold = cabType === 'island' ? 26 : 16;
  let bestSnap: { pos: [number, number, number]; rot: number; dist: number } | null = null;
  const isCornerMoving =
    isCornerBlindVariant(variant) || variant === 'corner_l' || variant === 'base_corner_l';

  // Si estamos arrastrando un esquinero cerca de un vértice de esquina real, ceder prioridad al imán de esquina (Paso 2)
  let isCornerNearWallVertex = false;
  if (isCornerMoving && effectiveWalls.length >= 2) {
    for (const w of effectiveWalls) {
      const dStart = Math.hypot(mouseX - w.start[0], mouseZ - w.start[1]);
      const dEnd = Math.hypot(mouseX - w.end[0], mouseZ - w.end[1]);
      if (Math.min(dStart, dEnd) < Math.max(cabWidth, 85)) {
        isCornerNearWallVertex = true;
        break;
      }
    }
  }

  for (const cab of isFreeFloorBarStool ? [] : otherCabinets) {
    const rot = cab.rotation || 0;
    const isCornerBlind = isCornerBlindVariant(cab.variant);
    const isRightBlind = cab.variant !== 'corner_blind_left' && cab.variant !== 'wall_corner_blind_left';

    const cos = Math.cos(rot);
    const sin = Math.sin(rot);
    const uX: [number, number] = [cos, -sin];
    const nFront: [number, number] = [sin, cos];

    // 1.1 Snapping paralelo clásico flanco a flanco (excepto para Torre Terminal Repisas, que es estrictamente perpendicular)
    if (variant !== 'tall_terminal_shelves' && !isCornerNearWallVertex) {
      const isFridgeAndOverFridgePair =
        (variant === 'deco_fridge' && cab.variant === 'wall_over_fridge') ||
        (cab.variant === 'deco_fridge' && variant === 'wall_over_fridge');
      // Filtrar por nivel vertical (Y) considerando laterales al piso en Sobre Refrigerador
      const otherY = getCabinetEffectiveYRange(cab, { allowOverFridgeNiche: isFridgeAndOverFridgePair });
      const candY = getCabinetEffectiveYRange(makeCand([0, defaultY, 0], rot), { allowOverFridgeNiche: isFridgeAndOverFridgePair });
      const vOverlap = Math.min(otherY.yMax, candY.yMax) - Math.max(otherY.yMin, candY.yMin);
      const isVerticalCompatible =
        !isFridgeAndOverFridgePair &&
        vOverlap > 5 &&
        !(cabType === 'wall' && cab.type === 'island') &&
        !(cabType === 'island' && cab.type !== 'island') &&
        !(isMovingRotatedPeninsula && cab.type !== 'base') &&
        !(cab.isPeninsulaConnector && cab.peninsulaConnectorMode !== 'corner_blind');

      if (isVerticalCompatible) {
        if (isMovingRotatedPeninsula && cab.type === 'base') {
          const otherExt = getCabinetCoverExtents(cab);
          const sideDistRight = cab.width / 2 + otherExt.right + cabDepth / 2;
          const sideDistLeft = cab.width / 2 + otherExt.left + cabDepth / 2;
          const depthAlign = (cabWidth - (Number(cab.depth) || 60)) / 2;
          const penRot = normalizeAngleRad(
            rot + (movingCab?.peninsulaBackSide === 'left' ? -Math.PI / 2 : Math.PI / 2)
          );
          const candRightPen: [number, number, number] = [
            cab.position[0] + sideDistRight * uX[0] + depthAlign * nFront[0],
            defaultY,
            cab.position[2] + sideDistRight * uX[1] + depthAlign * nFront[1],
          ];
          const candLeftPen: [number, number, number] = [
            cab.position[0] - sideDistLeft * uX[0] + depthAlign * nFront[0],
            defaultY,
            cab.position[2] - sideDistLeft * uX[1] + depthAlign * nFront[1],
          ];
          for (const cand of [candRightPen, candLeftPen]) {
            const distCand = Math.hypot(mouseX - cand[0], mouseZ - cand[2]);
            if (distCand < snapThreshold * 1.4) {
              const constrained = constrainInsideRoomAndWalls(cand, penRot, cabWidth, cabDepth, cabHeight, effectiveWalls, roomPoly, architecturalElements);
              const isCandValid = isCandidateValid(makeCand(constrained, penRot), otherCabinets, effectiveWalls, ignoreId, roomPoly, architecturalElements);
              if (isCandValid && (!bestSnap || distCand < bestSnap.dist)) {
                bestSnap = { pos: constrained, rot: penRot, dist: distCand };
              }
            }
          }
        } else {
        const otherExt = getCabinetCoverExtents(cab);
        const rightDist = cab.width / 2 + otherExt.right + movingExt.left + cabWidth / 2;
        const leftDist = -(cab.width / 2 + otherExt.left + movingExt.right + cabWidth / 2);
        // En islas, enrasar la línea frontal; en muebles de muro (ej. aéreo junto a torre), enrasar siempre la trasera contra el muro
        const depthAlignOffset =
          cabType === 'island' && cab.type === 'island'
            ? ((Number(cab.depth) || 60) - (Number(cabDepth) || 60)) / 2
            : cabType !== 'island' && cab.type !== 'island'
            ? ((Number(cabDepth) || 60) - (Number(cab.depth) || 60)) / 2
            : 0;

        const candidateRight: [number, number, number] = [
          cab.position[0] + rightDist * uX[0] + depthAlignOffset * nFront[0],
          defaultY,
          cab.position[2] + rightDist * uX[1] + depthAlignOffset * nFront[1],
        ];

        const candidateLeft: [number, number, number] = [
          cab.position[0] + leftDist * uX[0] + depthAlignOffset * nFront[0],
          defaultY,
          cab.position[2] + leftDist * uX[1] + depthAlignOffset * nFront[1],
        ];

        const distR = Math.hypot(mouseX - candidateRight[0], mouseZ - candidateRight[2]);
        if (distR < snapThreshold) {
          // Validate that candidate does not breach walls, physical cladding, or pillars
          const alignedRight =
            cabType !== 'island' && cab.type !== 'island'
              ? alignWallBackedCandidateToCladding(candidateRight, rot, cabWidth, cabDepth, effectiveWalls, roomPoly, wallDecorations, adminTextures)
              : candidateRight;
          const constrained = constrainInsideRoomAndWalls(alignedRight, rot, cabWidth, cabDepth, cabHeight, effectiveWalls, roomPoly, architecturalElements, wallDecorations, adminTextures, movingCoverParam);
          const isCandValid = isCandidateValid(makeCand(constrained, rot), otherCabinets, effectiveWalls, ignoreId, roomPoly, architecturalElements, wallDecorations, adminTextures);

          if (isCandValid && (!bestSnap || distR < bestSnap.dist)) {
            bestSnap = { pos: constrained, rot, dist: distR };
          }
        }

        const distL = Math.hypot(mouseX - candidateLeft[0], mouseZ - candidateLeft[2]);
        if (distL < snapThreshold) {
          const alignedLeft =
            cabType !== 'island' && cab.type !== 'island'
              ? alignWallBackedCandidateToCladding(candidateLeft, rot, cabWidth, cabDepth, effectiveWalls, roomPoly, wallDecorations, adminTextures)
              : candidateLeft;
          const constrained = constrainInsideRoomAndWalls(alignedLeft, rot, cabWidth, cabDepth, cabHeight, effectiveWalls, roomPoly, architecturalElements, wallDecorations, adminTextures, movingCoverParam);
          const isCandValid = isCandidateValid(makeCand(constrained, rot), otherCabinets, effectiveWalls, ignoreId, roomPoly, architecturalElements, wallDecorations, adminTextures);

          if (isCandValid && (!bestSnap || distL < bestSnap.dist)) {
            bestSnap = { pos: constrained, rot, dist: distL };
          }
        }
        }
      }
    }

    // Acople ortogonal de península (90°) para muebles Isla o Base regulares sobre Conexión Base Península
    const isRegularBaseForPeninsula =
      cabType === 'base' &&
      !movingCab?.isPeninsulaConnector &&
      !isCornerBlindVariant(variant) &&
      variant !== 'corner_l' &&
      variant !== 'base_corner_l';
    if ((cabType === 'island' || isRegularBaseForPeninsula) && cab.isPeninsulaConnector) {
      const frame = getPeninsulaConnectorFrame(cab);
      const dockPos = frame.computeIslandDockPos(cabWidth, cabDepth, defaultY);
      const distDock = Math.hypot(mouseX - dockPos[0], mouseZ - dockPos[2]);
      if (distDock < snapThreshold * 2.2) {
        const constrained = constrainInsideRoomAndWalls(
          dockPos,
          frame.islandRot,
          cabWidth,
          cabDepth,
          cabHeight,
          effectiveWalls,
          roomPoly,
          architecturalElements
        );
        const isCandValid = isCandidateValid(
          {
            position: constrained,
            width: cabWidth,
            depth: cabDepth,
            height: cabHeight,
            rotation: frame.islandRot,
            type: cabType,
          },
          otherCabinets,
          effectiveWalls,
          ignoreId,
          roomPoly,
          architecturalElements
        );
        if (isCandValid && (!bestSnap || distDock < bestSnap.dist)) {
          bestSnap = { pos: constrained, rot: frame.islandRot, dist: distDock };
        }
      }
    }

    // Acople perpendicular a tope (0mm) para Torre Terminal Repisas Abiertas pegada al lateral de una torre
    if (variant === 'tall_terminal_shelves' && (cab.type === 'tall' || cab.type === 'base') && cab.variant !== 'tall_terminal_shelves') {
      const u_pX = cos;
      const u_pZ = -sin;
      const n_pX = sin;
      const n_pZ = cos;
      // Enrase perfecto a plomo con la cara exterior de la puerta de la despensa
      const doorThickness = (cab.variant !== 'open' && cab.variant !== 'tall_open') ? ((cab as any).thickness || 1.8) : 0;
      const zOffset = (cab.depth - cabWidth) / 2 + doorThickness;
      const lateralDist = (cab.width + cabDepth) / 2;

      // Lateral Izquierdo de la despensa: la torre terminal mira hacia la izquierda (repisas al exterior), trasera pegada al lateral
      const rotOrthoLeft = (rot - Math.PI / 2 + Math.PI * 2) % (Math.PI * 2);
      const candLeft: [number, number, number] = [
        cab.position[0] - lateralDist * u_pX + zOffset * n_pX,
        defaultY,
        cab.position[2] - lateralDist * u_pZ + zOffset * n_pZ,
      ];
      const distL = Math.hypot(mouseX - candLeft[0], mouseZ - candLeft[2]);
      if (distL < snapThreshold * 2.2) {
        if (!bestSnap || distL < bestSnap.dist) {
          bestSnap = { pos: candLeft, rot: rotOrthoLeft, dist: distL };
        }
      }

      // Lateral Derecho de la despensa: la torre terminal mira hacia la derecha (repisas al exterior), trasera pegada al lateral
      const rotOrthoRight = (rot + Math.PI / 2) % (Math.PI * 2);
      const candRight: [number, number, number] = [
        cab.position[0] + lateralDist * u_pX + zOffset * n_pX,
        defaultY,
        cab.position[2] + lateralDist * u_pZ + zOffset * n_pZ,
      ];
      const distR = Math.hypot(mouseX - candRight[0], mouseZ - candRight[2]);
      if (distR < snapThreshold * 2.2) {
        if (!bestSnap || distR < bestSnap.dist) {
          bestSnap = { pos: candRight, rot: rotOrthoRight, dist: distR };
        }
      }
    }

    // Acople ortogonal en esquineros ciegos (base y aéreo) respetando el retorno de la escuadra en L
    if (isCornerBlind) {
      const sameTierForCorner =
        (cab.type === 'wall' && cabType === 'wall') ||
        ((cab.type === 'base' || cab.type === 'island') && (cabType === 'base' || cabType === 'island'));

      if (sameTierForCorner) {
        const { returnCm } = getCornerFillerDims(cab);
        // Trasera del mueble entrante a plomo contra el muro del lado ciego (±cab.width/2)
        const localBlindOffsetX = isRightBlind
          ? cab.width / 2 - cabDepth / 2
          : -cab.width / 2 + cabDepth / 2;
        // Orientación mirando hacia el centro de la cocina (Three.js: nFront = [sin, cos])
        // Si ciego derecho (+uX): mirar hacia -uX => rot - PI/2; si ciego izquierdo (-uX): mirar hacia +uX => rot + PI/2
        const orthoRot = isRightBlind ? rot - Math.PI / 2 : rot + Math.PI / 2;
        // Separación real del ala retorno de la escuadra en L desde la cara frontal del esquinero
        const dockLocalZ = cab.depth / 2 + returnCm + cabWidth / 2;

        // Transformación local -> mundo consistente con Three.js: P_w = P_c + lx * uX + lz * nFront
        const dockWorldX = cab.position[0] + localBlindOffsetX * uX[0] + dockLocalZ * nFront[0];
        const dockWorldZ = cab.position[2] + localBlindOffsetX * uX[1] + dockLocalZ * nFront[1];
        const distDock = Math.hypot(mouseX - dockWorldX, mouseZ - dockWorldZ);

        if (distDock < snapThreshold * 1.6) {
          const dockPos: [number, number, number] = [dockWorldX, defaultY, dockWorldZ];
          const constrained = constrainInsideRoomAndWalls(dockPos, orthoRot, cabWidth, cabDepth, cabHeight, effectiveWalls, roomPoly, architecturalElements);
          const isCandValid = isCandidateValid({
            position: constrained,
            width: cabWidth,
            depth: cabDepth,
            height: cabHeight,
            rotation: orthoRot,
            type: cabType,
          }, otherCabinets, effectiveWalls, ignoreId, roomPoly, architecturalElements);

          if (isCandValid && (!bestSnap || distDock < bestSnap.dist)) {
            bestSnap = { pos: constrained, rot: orthoRot, dist: distDock };
          }
        }
      }
    }

    // Detección de contacto magnético posterior (espalda con espalda) para islas
    if (cabType === 'island' && cab.type === 'island') {
      const backDist = (cab.depth + cabDepth) / 2;
      const backDockX = cab.position[0] - backDist * sin;
      const backDockZ = cab.position[2] + backDist * cos;
      
      // Candidato espalda con espalda mirando hacia afuera (rot + PI)
      const candBackOpposite: [number, number, number] = [
        backDockX,
        defaultY,
        backDockZ,
      ];
      const rotOpposite = (rot + Math.PI) % (Math.PI * 2);
      const distBackOpp = Math.hypot(mouseX - candBackOpposite[0], mouseZ - candBackOpposite[2]);

      if (distBackOpp < snapThreshold * 1.2) {
        const constrained = constrainInsideRoomAndWalls(candBackOpposite, rotOpposite, cabWidth, cabDepth, cabHeight, effectiveWalls, roomPoly, architecturalElements);
        const isCandValid = isCandidateValid({
          position: constrained,
          width: cabWidth,
          depth: cabDepth,
          height: cabHeight,
          rotation: rotOpposite,
          type: cabType,
        }, otherCabinets, effectiveWalls, ignoreId, roomPoly, architecturalElements);

        if (isCandValid && (!bestSnap || distBackOpp < bestSnap.dist)) {
          bestSnap = { pos: constrained, rot: rotOpposite, dist: distBackOpp };
        }
      }

      // Candidato espalda con trasera en misma orientación (rot)
      const candBackSame: [number, number, number] = [
        backDockX,
        defaultY,
        backDockZ,
      ];
      const distBackSame = Math.hypot(mouseX - candBackSame[0], mouseZ - candBackSame[2]);
      if (distBackSame < snapThreshold * 1.2) {
        const constrained = constrainInsideRoomAndWalls(candBackSame, rot, cabWidth, cabDepth, cabHeight, effectiveWalls, roomPoly, architecturalElements);
        const isCandValid = isCandidateValid({
          position: constrained,
          width: cabWidth,
          depth: cabDepth,
          height: cabHeight,
          rotation: rot,
          type: cabType,
        }, otherCabinets, effectiveWalls, ignoreId, roomPoly, architecturalElements);

        if (isCandValid && (!bestSnap || distBackSame < bestSnap.dist)) {
          bestSnap = { pos: constrained, rot, dist: distBackSame };
        }
      }
    }
  }

  // Snapping magnético lateral contra pilares arquitectónicos
  if (!isFreeFloorBarStool && cabType !== 'island' && pillarBoxes.length > 0 && effectiveWalls.length > 0) {
    for (const pBox of pillarBoxes) {
      for (const w of effectiveWalls) {
        const x1 = w.start[0];
        const z1 = w.start[1];
        const x2 = w.end[0];
        const z2 = w.end[1];
        const wallLen = Math.hypot(x2 - x1, z2 - z1);
        if (wallLen < 15) continue;

        const uX = (x2 - x1) / wallLen;
        const uZ = (z2 - z1) / wallLen;
        const [nX, nZ] = getWallInwardNormal(x1, z1, x2, z2, roomPoly);
        const isInteriorWall = Boolean(w.isInterior || (w.id && !w.id.startsWith('wall_v_') && !/^wall_\d+_/.test(w.id)));
        const candidateDirs = isInteriorWall ? [1, -1] : [1];

        for (const dir of candidateDirs) {
          const curNormX = nX * dir;
          const curNormZ = nZ * dir;

          let pMin = Infinity;
          let pMax = -Infinity;
          let nMin = Infinity;
          let nMax = -Infinity;
          for (const c of pBox.corners) {
            const sP = (c[0] - x1) * uX + (c[1] - z1) * uZ;
            if (sP < pMin) pMin = sP;
            if (sP > pMax) pMax = sP;
            const nP = (c[0] - x1) * curNormX + (c[1] - z1) * curNormZ;
            if (nP < nMin) nMin = nP;
            if (nP > nMax) nMax = nP;
          }

          const wallThick = w.thickness || 20;
          const flushDist = wallThick / 2 + cabDepth / 2;
          const wallRot = Math.atan2(curNormX, curNormZ);

          if (nMax > 0.5 && nMin < flushDist + cabDepth / 2 + 10) {
            const halfW = cabWidth / 2;
            const candidateSList = [pMax + halfW, pMin - halfW];

            for (const candS of candidateSList) {
              if (candS >= halfW + 0.5 && candS <= wallLen - halfW - 0.5) {
                const pillarCladOffset = getWallCladdingOffsetForSpan(
                  w,
                  candS - halfW,
                  candS + halfW,
                  wallDecorations,
                  roomPoly,
                  adminTextures,
                  dir
                );
                const effFlushDist = flushDist + pillarCladOffset;
                const candX = x1 + candS * uX + effFlushDist * curNormX;
                const candZ = z1 + candS * uZ + effFlushDist * curNormZ;
                const dist = Math.hypot(mouseX - candX, mouseZ - candZ);

                if (dist < snapThreshold) {
                  const candidatePos: [number, number, number] = [candX, defaultY, candZ];
                  const isCandValid = isCandidateValid(
                    {
                      position: candidatePos,
                      width: cabWidth,
                      depth: cabDepth,
                      height: cabHeight,
                      rotation: wallRot,
                      type: cabType,
                    },
                    otherCabinets,
                    effectiveWalls,
                    ignoreId,
                    roomPoly,
                    architecturalElements,
                    wallDecorations,
                    adminTextures
                  );

                  if (isCandValid && (!bestSnap || dist < bestSnap.dist)) {
                    bestSnap = { pos: candidatePos, rot: wallRot, dist };
                  }
                }
              }
            }
          }
        }
      }
    }
  }

  if (bestSnap) {
    return {
      position: bestSnap.pos,
      rotation: bestSnap.rot,
      isSnapped: true,
      isColliding: false,
    };
  }

  // 1.5 Imán de esquina interior dedicado para Esquinero en L (alinea respaldos -Z y -X a ambos muros rotando 90° automáticamente)
  if ((variant === 'corner_l' || variant === 'base_corner_l') && effectiveWalls.length >= 2) {
    const cornerCandidates = computeCornerLInteriorCornerCandidates(
      cabWidth,
      cabDepth,
      defaultY,
      effectiveWalls,
      roomPoly,
      wallDecorations,
      adminTextures
    );
    let bestCornerSnap: { pos: [number, number, number]; rot: number; dist: number } | null = null;
    const cornerPullRadius = Math.max(65, Math.max(cabWidth, cabDepth) * 0.72);

    for (const cand of cornerCandidates) {
      const distToVertex = Math.hypot(mouseX - cand.vertex[0], mouseZ - cand.vertex[1]);
      const distToCenter = Math.hypot(mouseX - cand.position[0], mouseZ - cand.position[2]);
      const dist = Math.min(distToVertex, distToCenter);
      if (dist > cornerPullRadius) continue;

      const valid = isCandidateValid(
        {
          position: cand.position,
          width: cabWidth,
          depth: cabDepth,
          height: cabHeight,
          rotation: cand.rotation,
          type: cabType,
        },
        otherCabinets,
        effectiveWalls,
        ignoreId,
        roomPoly,
        architecturalElements,
        wallDecorations,
        adminTextures
      );
      if (valid && (!bestCornerSnap || dist < bestCornerSnap.dist)) {
        bestCornerSnap = { pos: cand.position, rot: cand.rotation, dist };
      }
    }

    if (bestCornerSnap) {
      return {
        position: bestCornerSnap.pos,
        rotation: bestCornerSnap.rot,
        isSnapped: true,
        isColliding: false,
      };
    }
  }

  // 2. Detección y atracción magnética directa al muro para muebles
  // Los muebles base, despensa (tall), murales (wall) y electrodomésticos se anclan SIEMPRE a muro por su cara posterior
  const isWallBound =
    !isFreeFloorBarStool &&
    (cabType === 'base' ||
      cabType === 'tall' ||
      cabType === 'wall' ||
      cabType === 'closet' ||
      cabType === 'decoration' ||
      variant === 'deco_hood' ||
      variant === 'deco_stove' ||
      variant === 'deco_fridge' ||
      variant === 'deco_dishwasher');
  const wallSnapThreshold = isWallBound ? Infinity : (cabType === 'island' || isFreeFloorBarStool ? 0 : 50);
  let bestWallSnap: {
    pos: [number, number, number];
    rot: number;
    score: number;
    cursorWallDist: number;
    isColliding: boolean;
  } | null = null;

  if (!isFreeFloorBarStool && effectiveWalls.length > 0) {
    for (const w of effectiveWalls) {
      const x1 = w.start[0];
      const z1 = w.start[1];
      const x2 = w.end[0];
      const z2 = w.end[1];
      const wallLen = Math.hypot(x2 - x1, z2 - z1);
      if (wallLen < 15) continue;

      const uX = (x2 - x1) / wallLen;
      const uZ = (z2 - z1) / wallLen;

      // Inward normal pointing into the room
      const [nX, nZ] = getWallInwardNormal(x1, z1, x2, z2, roomPoly);
      const isInteriorWall = Boolean(w.isInterior || (w.id && !w.id.startsWith('wall_v_') && !/^wall_\d+_/.test(w.id)));
      const candidateDirs = isInteriorWall ? [1, -1] : [1];

      for (const dir of candidateDirs) {
        const curNormX = nX * dir;
        const curNormZ = nZ * dir;

        // Calcular márgenes reales en extremos según espesor de muros perpendiculares que convergen hacia esta cara
        let startMargin = 0.5;
        let endMargin = 0.5;
        let hasPerpStart = false;
        let hasPerpEnd = false;

        for (const otherW of effectiveWalls) {
          if (otherW.id === w.id) continue;
          const [ox1, oz1] = otherW.start;
          const [ox2, oz2] = otherW.end;
          const oLen = Math.hypot(ox2 - ox1, oz2 - oz1);
          if (oLen < 10) continue;
          const [onX, onZ] = getWallInwardNormal(ox1, oz1, ox2, oz2, roomPoly);
          if (Math.abs(curNormX * onX + curNormZ * onZ) >= 0.5) continue;

          const perpThick = otherW.thickness || 20;
          const oMidX = (ox1 + ox2) / 2;
          const oMidZ = (oz1 + oz2) / 2;

          const dStart = Math.min(Math.hypot(ox1 - x1, oz1 - z1), Math.hypot(ox2 - x1, oz2 - z1));
          if (dStart < 30) {
            const sideProj = (oMidX - x1) * curNormX + (oMidZ - z1) * curNormZ;
            if (sideProj > -5) {
              const otherStartsAtCorner = Math.hypot(ox1 - x1, oz1 - z1) < Math.hypot(ox2 - x1, oz2 - z1);
              const cornerSpanLen = (w.thickness || 20) / 2 + cabDepth;
              const perpClad = getWallCladdingOffsetForSpan(
                otherW,
                otherStartsAtCorner ? 0 : Math.max(0, oLen - cornerSpanLen),
                otherStartsAtCorner ? Math.min(oLen, cornerSpanLen) : oLen,
                wallDecorations,
                roomPoly,
                adminTextures,
                1
              );
              startMargin = Math.max(startMargin, perpThick / 2 + perpClad);
              hasPerpStart = true;
            }
          }

          const dEnd = Math.min(Math.hypot(ox1 - x2, oz1 - z2), Math.hypot(ox2 - x2, oz2 - z2));
          if (dEnd < 30) {
            const sideProj = (oMidX - x2) * curNormX + (oMidZ - z2) * curNormZ;
            if (sideProj > -5) {
              const otherStartsAtCorner = Math.hypot(ox1 - x2, oz1 - z2) < Math.hypot(ox2 - x2, oz2 - z2);
              const cornerSpanLen = (w.thickness || 20) / 2 + cabDepth;
              const perpClad = getWallCladdingOffsetForSpan(
                otherW,
                otherStartsAtCorner ? 0 : Math.max(0, oLen - cornerSpanLen),
                otherStartsAtCorner ? Math.min(oLen, cornerSpanLen) : oLen,
                wallDecorations,
                roomPoly,
                adminTextures,
                1
              );
              endMargin = Math.max(endMargin, perpThick / 2 + perpClad);
              hasPerpEnd = true;
            }
          }
        }

        const wallThickness = w.thickness || 20;
        const wallSpanW = isMovingRotatedPeninsula ? cabDepth : cabWidth;
        const wallDepthD = isMovingRotatedPeninsula ? cabWidth : cabDepth;
        const isWallMountedDeco = variant === 'deco_hood' || variant === 'deco_stove' || variant === 'deco_fridge' || variant === 'deco_dishwasher';
        const isFreeFloorDeco = variant === 'deco_plant' || variant === 'deco_barstool';
        const flushDist = (cabType === 'decoration' && !isWallMountedDeco && !isFreeFloorDeco) ? 0 : (isFreeFloorDeco ? 0 : wallThickness / 2 + wallDepthD / 2);

        // La rotación asegura que la trasera (-Z) esté contra la pared y el frente (+Z) hacia la habitación
        const baseWallRot = Math.atan2(curNormX, curNormZ);
        const wallRot = isMovingRotatedPeninsula
          ? normalizeAngleRad(baseWallRot + (movingCab?.peninsulaBackSide === 'left' ? -Math.PI / 2 : Math.PI / 2))
          : baseWallRot;

        // Proyectar ratón sobre el muro
        const cabRightAlongWall = Math.cos(wallRot) * uX + (-Math.sin(wallRot)) * uZ >= 0;
        const startCoverPad = isMovingRotatedPeninsula ? 0 : (cabRightAlongWall ? movingExt.left : movingExt.right);
        const endCoverPad = isMovingRotatedPeninsula ? 0 : (cabRightAlongWall ? movingExt.right : movingExt.left);
        const s = (mouseX - x1) * uX + (mouseZ - z1) * uZ;
        const minCenterWall = startMargin + wallSpanW / 2 + startCoverPad;
        const maxCenterWall = wallLen - endMargin - wallSpanW / 2 - endCoverPad;
        let sClamped = maxCenterWall >= minCenterWall
          ? Math.max(minCenterWall, Math.min(maxCenterWall, s))
          : wallLen / 2;
        let targetS = s;

        // Imantación magnética de esquina para muebles esquineros (tope exacto a 0mm contra muro perpendicular)
        const isCornerBlindVar = isCornerBlindVariant(variant);
        const isCornerLVar = variant === 'corner_l' || variant === 'base_corner_l';
        if (isCornerBlindVar || isCornerLVar) {
          const cabRightX = Math.cos(wallRot);
          const cabRightZ = -Math.sin(wallRot);
          const rightMatchesEnd = cabRightX * uX + cabRightZ * uZ >= 0;
          const isBlindRight = !variant?.endsWith('_left');
          const snapEndAllowed = isCornerLVar || (isBlindRight ? rightMatchesEnd : !rightMatchesEnd);
          const snapStartAllowed = isCornerLVar || (isBlindRight ? !rightMatchesEnd : rightMatchesEnd);

          const cornerPullRadius = 48;
          if (snapEndAllowed && hasPerpEnd && s > maxCenterWall - cornerPullRadius) {
            sClamped = maxCenterWall;
            targetS = maxCenterWall;
          } else if (snapStartAllowed && hasPerpStart && s < minCenterWall + cornerPullRadius) {
            sClamped = minCenterWall;
            targetS = minCenterWall;
          }
        } else {
          // Suave imantación de borde a esquina para módulos regulares (8cm)
          if (hasPerpEnd && Math.abs(s - maxCenterWall) < 8) {
            targetS = maxCenterWall;
          } else if (hasPerpStart && Math.abs(s - minCenterWall) < 8) {
            targetS = minCenterWall;
          }
        }

        const wallCladdingSpan = dir > 0 ? getWallCladdingSpan(w, wallDecorations, roomPoly, adminTextures) : null;
        const maxWallCladdingCm = wallCladdingSpan ? wallCladdingSpan.offsetCm : 0;

        // La posición de enganche siempre queda exactamente en la cara correspondiente del tabique
        let snapPosX = x1 + sClamped * uX + flushDist * curNormX;
        let snapPosZ = z1 + sClamped * uZ + flushDist * curNormZ;

        // --- COMPROBACIÓN Y RESOLUCIÓN DE COLISIÓN RIGUROSA A LO LARGO DEL MURO (1D INTERVAL FREE GAP) ---
        // 1. Recolectar todos los muebles y pilares que comparten este tramo de muro y solapan verticalmente en altura
        const rawIntervals: [number, number][] = [];
        const stripBackLimit = wallThickness / 2 + 0.5;
        const stripFrontLimit = flushDist + wallDepthD / 2 + maxWallCladdingCm - 0.5;

        for (const otherCab of otherCabinets) {
          const allowOverFridgeNiche =
            (variant === 'deco_fridge' && otherCab.variant === 'wall_over_fridge') ||
            (otherCab.variant === 'deco_fridge' && variant === 'wall_over_fridge');
          const candYForPair = getCabinetEffectiveYRange(makeCand([0, defaultY, 0], wallRot), {
            allowOverFridgeNiche,
          });
          const otherBoxes = getCabinetCollisionBoxes(otherCab, { allowOverFridgeNiche });

          for (const otherBox of otherBoxes) {
            // Verificar si se solapan verticalmente (Y)
            if (Math.min(otherBox.yMax, candYForPair.yMax) - Math.max(otherBox.yMin, candYForPair.yMin) <= 2) {
              continue; // No chocan en altura (ej. aéreo sobre mueble base)
            }

            // Comprobar si el otro mueble o su pieza lateral está dentro de la profundidad ocupada en este muro
            let pMin = Infinity;
            let pMax = -Infinity;
            let nMin = Infinity;
            let nMax = -Infinity;

            for (const c of otherBox.corners) {
              const sProj = (c[0] - x1) * uX + (c[1] - z1) * uZ;
              if (sProj < pMin) pMin = sProj;
              if (sProj > pMax) pMax = sProj;
              const normProj = (c[0] - x1) * curNormX + (c[1] - z1) * curNormZ;
              if (normProj < nMin) nMin = normProj;
              if (normProj > nMax) nMax = normProj;
            }

            // Solo contar como obstáculo si intersecta la franja real de profundidad [wallThickness/2, flushDist + cabDepth/2]
            // (evita que muebles perpendiculares separados por la escuadra de retorno bloqueen la esquina)
            if (nMax > stripBackLimit && nMin < stripFrontLimit) {
              rawIntervals.push([Math.max(0, pMin), Math.min(wallLen, pMax)]);
            }
          }
        }

        // Incorporar pilares arquitectónicos como obstáculos físicos en el muro
        for (const pBox of pillarBoxes) {
          let pMin = Infinity;
          let pMax = -Infinity;
          let nMin = Infinity;
          let nMax = -Infinity;

          for (const c of pBox.corners) {
            const sProj = (c[0] - x1) * uX + (c[1] - z1) * uZ;
            if (sProj < pMin) pMin = sProj;
            if (sProj > pMax) pMax = sProj;
            const normProj = (c[0] - x1) * curNormX + (c[1] - z1) * curNormZ;
            if (normProj < nMin) nMin = normProj;
            if (normProj > nMax) nMax = normProj;
          }

          if (nMax > stripBackLimit && nMin < stripFrontLimit + 2) {
            rawIntervals.push([Math.max(0, pMin), Math.min(wallLen, pMax)]);
          }
        }

        // 2. Fusionar intervalos solapados o contiguos a lo largo del muro
        rawIntervals.sort((a, b) => a[0] - b[0]);
        const mergedIntervals: [number, number][] = [];
        for (const iv of rawIntervals) {
          if (mergedIntervals.length === 0) {
            mergedIntervals.push([iv[0], iv[1]]);
          } else {
            const prev = mergedIntervals[mergedIntervals.length - 1];
            if (iv[0] <= prev[1] + 0.1) {
              prev[1] = Math.max(prev[1], iv[1]);
            } else {
              mergedIntervals.push([iv[0], iv[1]]);
            }
          }
        }

        // 3. Extraer vanos libres continuos (Free Gaps) respetando caras interiores de muros perpendiculares
        const freeGaps: [number, number][] = [];
        let currentEdge = startMargin;
        const wallEndLimit = wallLen - endMargin;
        for (const [oStart, oEnd] of mergedIntervals) {
          if (oStart > currentEdge + 0.1) {
            freeGaps.push([currentEdge, Math.min(wallEndLimit, oStart)]);
          }
          currentEdge = Math.max(currentEdge, oEnd);
        }
        if (currentEdge < wallEndLimit - 0.1) {
          freeGaps.push([currentEdge, wallEndLimit]);
        }

        // 4. Filtrar vanos donde quepa físicamente el ancho del módulo más sus tapas laterales activas
        const totalSpanWithCovers = wallSpanW + startCoverPad + endCoverPad;
        const validGaps = freeGaps.filter(([gStart, gEnd]) => (gEnd - gStart) >= totalSpanWithCovers - 0.05);

        let resolvedS = sClamped;
        let hasValidWallSlot = false;

        if (validGaps.length > 0) {
          hasValidWallSlot = true;
          let bestGapDist = Infinity;
          let bestGapS = sClamped;

          for (const [gStart, gEnd] of validGaps) {
            const minCenter = gStart + wallSpanW / 2 + startCoverPad;
            const maxCenter = gEnd - wallSpanW / 2 - endCoverPad;
            const clampedInGap = Math.max(minCenter, Math.min(maxCenter, targetS));
            const dist = Math.abs(targetS - clampedInGap);
            if (dist < bestGapDist) {
              bestGapDist = dist;
              bestGapS = clampedInGap;
            }
          }
          resolvedS = bestGapS;
        } else {
          // En caso de muro saturado sin vanos disponibles para este módulo
          hasValidWallSlot = false;
          resolvedS = sClamped;
        }

        const claddingOffsetAtSlot =
          flushDist > 0
            ? getWallCladdingOffsetForSpan(
                w,
                resolvedS - wallSpanW / 2 - startCoverPad,
                resolvedS + wallSpanW / 2 + endCoverPad,
                wallDecorations,
                roomPoly,
                adminTextures,
                dir
              )
            : 0;
        const effectiveFlushDist = flushDist + claddingOffsetAtSlot;

        snapPosX = x1 + resolvedS * uX + effectiveFlushDist * curNormX;
        snapPosZ = z1 + resolvedS * uZ + effectiveFlushDist * curNormZ;

        let snapCandidatePos: [number, number, number] = [snapPosX, defaultY, snapPosZ];
        snapCandidatePos = constrainInsideRoomAndWalls(snapCandidatePos, wallRot, cabWidth, cabDepth, cabHeight, effectiveWalls, roomPoly, architecturalElements, wallDecorations, adminTextures, movingCoverParam);

        // Comprobar colisión volumétrica precisa OBB (incluyendo laterales vistos y Sobre Refrigerador)
        const finalCandObj = makeCand(snapCandidatePos, wallRot);
        const finalCandBoxes = getCabinetCollisionBoxes(finalCandObj);

        let isStillColliding = !hasValidWallSlot;
        if (!isStillColliding) {
          for (const otherCab of otherCabinets) {
            if (checkCabinetPairCollision(finalCandObj, otherCab, 0.4).colliding) {
              isStillColliding = true;
              break;
            }
          }
        }

        if (!isStillColliding) {
          for (const pBox of pillarBoxes) {
            if (finalCandBoxes.some((b) => checkOBBCollision(b, pBox, 0.4).colliding)) {
              isStillColliding = true;
              break;
            }
          }
        }

        if (!isStillColliding && isInteriorWall) {
          const wallBox = getWallBox2D(w);
          if (finalCandBoxes.some((b) => checkOBBCollision(b, wallBox, 0.4).colliding)) {
            isStillColliding = true;
          }
        }

        // Priorizar el muro bajo el cursor (evitando saltos bruscos a otros muros cuando el muro actual tiene varios muebles)
        const sCursorOnWall = Math.max(0, Math.min(wallLen, s));
        const wallCursorRefX = x1 + sCursorOnWall * uX + flushDist * curNormX;
        const wallCursorRefZ = z1 + sCursorOnWall * uZ + flushDist * curNormZ;
        const cursorWallDist = Math.hypot(mouseX - wallCursorRefX, mouseZ - wallCursorRefZ);
        const slideDist = Math.abs(resolvedS - targetS);
        const sameRotBonus = Math.cos(wallRot - preferredRot) > 0.92 ? -12 : 0;
        const score = cursorWallDist * 1.8 + slideDist * 0.45 + sameRotBonus;

        const distToSnap = Math.hypot(mouseX - snapCandidatePos[0], mouseZ - snapCandidatePos[2]);

        if (distToSnap < wallSnapThreshold) {
          const shouldReplace =
            !bestWallSnap ||
            (!isStillColliding && bestWallSnap.isColliding && cursorWallDist < bestWallSnap.cursorWallDist + 70) ||
            (isStillColliding === bestWallSnap.isColliding && score < bestWallSnap.score) ||
            (isStillColliding && !bestWallSnap.isColliding && cursorWallDist + 70 < bestWallSnap.cursorWallDist);

          if (shouldReplace) {
            bestWallSnap = {
              pos: snapCandidatePos,
              rot: wallRot,
              score,
              cursorWallDist,
              isColliding: isStillColliding,
            };
          }
        }
      }
    }
  }

  if (bestWallSnap) {
    return {
      position: bestWallSnap.pos,
      rotation: bestWallSnap.rot,
      isSnapped: true,
      isColliding: bestWallSnap.isColliding,
    };
  }

  // 3. Posición libre: resolución de colisión OBB / SAT para evitar que los muebles se sobrepongan entre sí
  let candidatePos: [number, number, number] = [
    cabType === 'island' ? Math.round(mouseX / 5) * 5 : mouseX,
    defaultY,
    cabType === 'island' ? Math.round(mouseZ / 5) * 5 : mouseZ,
  ];
  const curRot = preferredRot;

  // Si no está snappeado, empujar fuera de cualquier colisión con otros muebles
  for (let iter = 0; iter < 6; iter++) {
    let hadCollision = false;
    const candObj = makeCand(candidatePos, curRot);

    for (const otherCab of otherCabinets) {
      const isContactPantry =
        (variant === 'tall_terminal_shelves' && (otherCab.type === 'tall' || otherCab.type === 'base')) ||
        (otherCab.variant === 'tall_terminal_shelves' && (cabType === 'tall' || cabType === 'base'));

      const col = checkCabinetPairCollision(candObj, otherCab, isContactPantry ? 2.5 : 0.2);
      if (col.colliding && col.mtvAxis && col.overlap > 0.05) {
        hadCollision = true;
        candidatePos[0] += col.mtvAxis[0] * (col.overlap + 0.1);
        candidatePos[2] += col.mtvAxis[1] * (col.overlap + 0.1);
        break;
      }
    }

    if (!hadCollision) break;
  }

  candidatePos = constrainInsideRoomAndWalls(candidatePos, curRot, cabWidth, cabDepth, cabHeight, effectiveWalls, roomPoly, architecturalElements, wallDecorations, adminTextures, movingCoverParam);

  // Verificación final de colisión
  const finalCandObjFree = makeCand(candidatePos, curRot);

  let isColliding = false;
  for (const otherCab of otherCabinets) {
    const isContactPantry =
      (variant === 'tall_terminal_shelves' && (otherCab.type === 'tall' || otherCab.type === 'base')) ||
      (otherCab.variant === 'tall_terminal_shelves' && (cabType === 'tall' || cabType === 'base'));
    if (checkCabinetPairCollision(finalCandObjFree, otherCab, isContactPantry ? 2.5 : 0.4).colliding) {
      isColliding = true;
      break;
    }
  }

  return {
    position: candidatePos,
    rotation: curRot,
    isSnapped: false,
    isColliding,
  };
}

export interface CabinetToolSpecs {
  type: 'base' | 'tall' | 'wall' | 'island' | 'decoration' | 'closet';
  variant: string;
  name: string;
  width: number;
  height: number;
  depth: number;
  defaultY?: number;
  shelvesCount?: number;
  drawersCount?: number;
  hasHanger?: boolean;
  hasDoors?: boolean;
  innerDrawers?: boolean;
  blindWidth?: number;
  cornerFillerFront?: number;
  cornerFillerReturn?: number;
  isPeninsulaConnector?: boolean;
  peninsulaConnectorMode?: 'exterior_door' | 'exterior_open' | 'corner_blind';
  peninsulaBackSide?: 'left' | 'right';
  overFridgeFrontType?: '2_doors' | 'lift_up';
  leftCoverPanel?: { enabled: boolean; extendToFloor?: boolean };
  rightCoverPanel?: { enabled: boolean; extendToFloor?: boolean };
}

export const DEFAULT_BASE_ISLAND_HEIGHT_CM = 88.2; // 90 cm finales con cubierta de cuarzo estándar 18 mm (1.8 cm)

export function getCabinetSpecsFromTool(toolMode: string, existingCabinets: any[] = []): CabinetToolSpecs {
  // Clósets & Roperos
  if (toolMode.startsWith('place_closet_')) {
    const v = toolMode.replace('place_closet_', '');
    if (v === 'hanger') {
      return { type: 'closet', variant: 'closet_hanger', name: 'Clóset Barra + Maletero', width: 80, height: 220, depth: 60, shelvesCount: 1, drawersCount: 0, hasHanger: true, hasDoors: false };
    }
    if (v === 'mixed') {
      return { type: 'closet', variant: 'closet_mixed', name: 'Clóset Mixto (Barra + Cajones + Repisas)', width: 80, height: 220, depth: 60, shelvesCount: 2, drawersCount: 3, hasHanger: true, hasDoors: false };
    }
    if (v === 'shelves') {
      return { type: 'closet', variant: 'closet_shelves', name: 'Clóset Lencero (Repisas)', width: 60, height: 220, depth: 60, shelvesCount: 5, drawersCount: 0, hasHanger: false, hasDoors: false };
    }
    if (v === 'drawers') {
      return { type: 'closet', variant: 'closet_drawers', name: 'Clóset Cajonera 4 Cajones', width: 80, height: 220, depth: 60, shelvesCount: 1, drawersCount: 4, hasHanger: true, hasDoors: false };
    }
    if (v === '2_doors') {
      return { type: 'closet', variant: 'closet_2_doors', name: 'Clóset 2 Puertas Batientes', width: 80, height: 220, depth: 60, shelvesCount: 1, drawersCount: 2, hasHanger: true, hasDoors: true };
    }
    if (v === 'walkin') {
      return { type: 'closet', variant: 'closet_walkin', name: 'Módulo Walk-in Abierto', width: 90, height: 220, depth: 55, shelvesCount: 3, drawersCount: 0, hasHanger: true, hasDoors: false };
    }
    if (v === 'inner_drawers') {
      return { type: 'closet', variant: 'closet_inner_drawers', name: 'Clóset 2 Ptas + Cajones Ocultos', width: 80, height: 220, depth: 60, shelvesCount: 1, drawersCount: 3, innerDrawers: true, hasHanger: true, hasDoors: true };
    }
    return { type: 'closet', variant: 'closet_mixed', name: 'Clóset Modular', width: 80, height: 220, depth: 60, shelvesCount: 2, drawersCount: 2, hasHanger: true, hasDoors: false };
  }

  // Bases
  if (toolMode.startsWith('place_base_')) {
    const v = toolMode.replace('place_base_', '');
    let w = 60;
    let d = 60;
    let name = 'Módulo Base';
    let variant = v;
    if (v === '1_door') { w = 60; name = 'Base 1 Puerta'; }
    else if (v === '1_door_1_drawer') { w = 60; name = 'Base 1 Pta + 1 Cajón'; }
    else if (v === '2_doors') { w = 80; name = 'Base 2 Puertas'; }
    else if (v === '4_drawers') { w = 80; name = 'Base 4 Cajones'; }
    else if (v === '3_drawers_veggie' || v === 'base_3_drawers_veggie') { w = 60; name = 'Base Verdulero (3 Cajones)'; variant = '3_drawers_veggie'; }
    else if (v === '2_pot_drawers') { w = 80; name = 'Base 2 Olleros'; }
    else if (v === '2_drawers_1_pot') { w = 80; name = 'Base 2 Cajones + 1 Ollero'; }
    else if (v === 'sink_u_drawer') { w = 90; name = 'Fregadero Cajón en U'; }
    else if (v === 'sink_2_doors' || v === 'base_sink_2_doors') { w = 80; name = 'Base Lavaplatos (2 Puertas)'; variant = 'base_sink_2_doors'; }
    else if (v === 'cooktop_3_drawers' || v === 'base_cooktop_3_drawers') { w = 80; name = 'Base Encimera (3 Cajones, 1° Fijo)'; variant = 'base_cooktop_3_drawers'; }
    else if (v === 'spice_rack') { w = 15; name = 'Especiero Extraíble'; }
    else if (v === 'wine_rack') { w = 20; name = 'Botellero Base'; }
    else if (v === 'corner_blind') { w = 110; name = 'Esquinero Ciego'; variant = 'corner_blind_right'; }
    else if (v === 'corner_l') { w = 90; d = 90; name = 'Esquinero en L'; }
    else if (v === 'peninsula_connector') {
      const refBase = existingCabinets.find((c: any) => c.type === 'base' && !c.isPeninsulaConnector);
      const refDepth = refBase?.depth || 60;
      const refHeight = refBase?.height || DEFAULT_BASE_ISLAND_HEIGHT_CM;
      return {
        type: 'base',
        variant: '1_door',
        name: 'Conexión Base Península',
        width: refDepth,
        height: refHeight,
        depth: 60,
        shelvesCount: 1,
        isPeninsulaConnector: true,
        peninsulaConnectorMode: 'exterior_door',
        peninsulaBackSide: 'right',
      };
    }
    return { 
      type: 'base', 
      variant, 
      name, 
      width: w, 
      height: DEFAULT_BASE_ISLAND_HEIGHT_CM, 
      depth: d, 
      blindWidth: v === 'corner_blind' ? 60 : undefined,
      cornerFillerFront: v === 'corner_blind' ? 5 : undefined,
      cornerFillerReturn: v === 'corner_blind' ? 5 : undefined,
      shelvesCount: (v === 'sink_2_doors' || v === 'base_sink_2_doors') ? 0 : undefined,
      drawersCount: (v === '3_drawers_veggie' || v === 'base_3_drawers_veggie' || v === 'cooktop_3_drawers' || v === 'base_cooktop_3_drawers' || v === '2_drawers_1_pot') ? 3 : (v === '4_drawers' ? 4 : (v === '2_pot_drawers' ? 2 : undefined))
    };
  }

  // Torres
  if (toolMode.startsWith('place_tall')) {
    const raw = toolMode === 'place_tall' ? 'tall_1_door' : (toolMode.startsWith('place_tall_') ? toolMode.replace('place_', '') : toolMode);
    let w = 60;
    let name = 'Torre Despensa';
    if (raw === 'tall_1_door') { w = 60; name = 'Torre 1 Puerta Larga'; }
    else if (raw === 'tall_split_2_doors') { w = 60; name = 'Torre 2 Puertas'; }
    else if (raw === 'tall_oven_micro') { w = 60; name = 'Torre Horno + Microondas'; }
    else if (raw === 'tall_oven_vent') { w = 60; name = 'Torre Hornos Vent. Técnica'; }
    else if (raw === 'tall_inner_drawers') { w = 60; name = 'Torre Cajones Interiores'; }
    else if (raw === 'tall_microwave_niche') { w = 60; name = 'Torre Nicho Microondas'; }
    else if (raw === 'tall_open') { w = 60; name = 'Torre Repisas a la Vista'; }
    else if (raw === 'tall_terminal_shelves') { return { type: 'tall', variant: raw, name: 'Torre Terminal Repisas Abiertas', width: 60, height: 215, depth: 25 }; }
    else if (raw === 'tall_wine_rack') { w = 30; name = 'Torre Botellero'; }
    else if (raw === 'tall_2_doors') { w = 80; name = 'Torre Despensa 2 Puertas'; }
    return { type: 'tall', variant: raw, name, width: w, height: 215, depth: 60 };
  }

  // Murales / Aéreos
  if (toolMode.startsWith('place_wall')) {
    const v = toolMode === 'place_wall' ? '2_doors' : toolMode.replace('place_wall_', '');
    let w = 60;
    let h = 70;
    let d = 35;
    let name = 'Módulo Aéreo';
    let variant = v;
    if (v === '1_door') { variant = 'wall_1_door'; w = 60; name = 'Aéreo 1 Puerta'; }
    else if (v === '2_doors') { variant = 'wall_2_doors'; w = 80; name = 'Aéreo 2 Puertas'; }
    else if (v === 'lift_up') { variant = 'wall_lift_up'; w = 80; h = 40; name = 'Aéreo Puerta Elevable'; }
    else if (v === 'lift_up_double') { variant = 'wall_lift_up_double'; w = 80; h = 70; name = 'Aéreo Doble Elevable'; }
    else if (v === 'microwave_niche') { variant = 'wall_microwave_niche'; w = 60; h = 80; d = 38; name = 'Aéreo Nicho Microondas'; }
    else if (v === 'open') { variant = 'wall_open'; w = 60; h = 70; name = 'Aéreo Repisas a la Vista'; }
    else if (v === 'corner_blind') { variant = 'wall_corner_blind_right'; w = 70; h = 70; name = 'Aéreo Esquinero Ciego'; }
    else if (v === 'wine_rack') { variant = 'wall_wine_rack'; w = 20; h = 70; name = 'Aéreo Botellero'; }
    else if (v === 'hood_new_flow' || v === 'hood_neu_flow') { variant = 'wall_hood_new_flow'; w = 60; h = 70; d = 35; name = 'New Flow 60'; }
    else if (v === 'door_shelf' || v === 'wall_door_shelf') { variant = 'wall_door_shelf'; w = 60; h = 80; d = 35; name = 'Aéreo Puerta + Repisa Inferior'; }
    else if (v === 'over_fridge' || v === 'wall_over_fridge') {
      return {
        type: 'wall',
        variant: 'wall_over_fridge',
        name: 'Aéreo Sobre Refrigerador',
        width: 95,
        height: 35,
        depth: 65,
        defaultY: 180 + 35 / 2,
        shelvesCount: 0,
        overFridgeFrontType: '2_doors',
        leftCoverPanel: { enabled: true, extendToFloor: true },
        rightCoverPanel: { enabled: true, extendToFloor: true },
      };
    }
    return {
      type: 'wall',
      variant,
      name,
      width: w,
      height: h,
      depth: d,
      blindWidth: v === 'corner_blind' ? d : undefined,
      cornerFillerFront: v === 'corner_blind' ? 5 : undefined,
      cornerFillerReturn: v === 'corner_blind' ? 5 : undefined,
    };
  }

  // Islas
  if (toolMode.startsWith('place_island')) {
    const existingIsland = existingCabinets.find((c: any) => c.type === 'island');
    const defaultIslandDepth = existingIsland?.depth || 80;
    const defaultIslandHeight = existingIsland?.height || DEFAULT_BASE_ISLAND_HEIGHT_CM;
    let v = '2_pot_drawers';
    let w = 90;
    let name = 'Isla 2 Olleros';
    let shelvesCount: number | undefined = undefined;
    let drawersCount: number | undefined = undefined;
    if (toolMode === 'place_island_wine_rack') { v = 'wine_rack'; w = 25; name = 'Botellero Isla'; }
    else if (toolMode === 'place_island_4_drawers') { v = '4_drawers'; w = 80; name = 'Isla 4 Cajones'; }
    else if (toolMode === 'place_island_2_drawers_1_pot') { v = '2_drawers_1_pot'; w = 80; name = 'Isla 2 Cajones + 1 Ollero'; }
    else if (toolMode === 'place_island_1_door') { v = '1_door'; w = 60; name = 'Isla 1 Puerta'; }
    else if (toolMode === 'place_island_2_doors') { v = '2_doors'; w = 80; name = 'Isla 2 Puertas'; }
    else if (toolMode === 'place_island_sink_2_doors') { v = 'sink_2_doors'; w = 80; name = 'Isla Lavaplatos (2 Puertas)'; shelvesCount = 0; }
    else if (toolMode === 'place_island_cooktop_3_drawers') { v = 'cooktop_3_drawers'; w = 80; name = 'Isla Encimera (3 Cajones, 1° Fijo)'; shelvesCount = 0; drawersCount = 3; }
    return { type: 'island', variant: v, name, width: w, height: defaultIslandHeight, depth: defaultIslandDepth, shelvesCount, drawersCount };
  }

  // Decoraciones / Equipamiento
  if (toolMode === 'place_deco_stove') return { type: 'decoration', variant: 'deco_stove', name: 'Cocina FDV 90', width: 90, height: 90, depth: 60 };
  if (toolMode === 'place_deco_fridge') return { type: 'decoration', variant: 'deco_fridge', name: 'Refrigerador SBS', width: 91, height: 177, depth: 67 };
  if (toolMode === 'place_deco_hood') return { type: 'decoration', variant: 'deco_hood', name: 'Campana FDV Conic 90', width: 89.8, height: 70, depth: 50 };
  if (toolMode === 'place_deco_plant') return { type: 'decoration', variant: 'deco_plant', name: 'Planta Interior', width: 40, height: 95, depth: 40 };
  if (toolMode === 'place_deco_dishwasher') return { type: 'decoration', variant: 'deco_dishwasher', name: 'Lavavajillas FDV 12C', width: 59.8, height: 84.5, depth: 60 };
  if (toolMode === 'place_deco_barstool') return { type: 'decoration', variant: 'deco_barstool', name: 'Piso Barra', width: 48, height: 89, depth: 46.5 };

  return { type: 'base', variant: '1_door', name: 'Módulo Base', width: 60, height: DEFAULT_BASE_ISLAND_HEIGHT_CM, depth: 60 };
}

/**
 * Busca de forma autónoma la ubicación paramétrica ideal y 100% libre de colisiones
 * para insertar un nuevo módulo en la cocina (evitando sobreposiciones de Aéreos sobre Torres,
 * o Despensas sobre Muebles Base).
 */
export function findSmartWallPlacement(
  specs: CabinetToolSpecs,
  currentCabinets: CabinetType[],
  walls: any[] = [],
  roomVertices: { x: number; y: number }[] = [],
  architecturalElements: ArchitecturalElement[] = [],
  wallDecorations?: Record<string, WallDecorationItem>,
  adminTextures?: CustomTextureLike[]
): { position: [number, number, number]; rotation: number; peninsulaBackSide?: 'left' | 'right'; dockedAsPeninsula?: boolean } {
  let roomPoly: [number, number][] = [];
  if (roomVertices && roomVertices.length >= 3) {
    roomPoly = roomVertices.map((v) => [v.x, v.y]);
  } else if (walls && walls.length >= 3) {
    roomPoly = walls.map((w) => [w.start[0], w.start[1]]);
  }

  let effectiveWalls = walls && walls.length > 0 ? walls : [];
  if (effectiveWalls.length === 0 && roomVertices && roomVertices.length >= 3) {
    effectiveWalls = roomVertices.map((v, i, arr) => {
      const next = arr[(i + 1) % arr.length];
      return { id: `wall_v_${i}`, start: [v.x, v.y] as [number, number], end: [next.x, next.y] as [number, number], thickness: 20, height: 240 };
    });
  }

  const defaultY =
    specs.defaultY !== undefined
      ? specs.defaultY
      : specs.type === 'wall'
      ? 140 + specs.height / 2
      : specs.variant === 'deco_hood'
      ? 145 + specs.height / 2
      : specs.type === 'decoration' && specs.variant === 'window'
      ? 90 + specs.height / 2
      : specs.height / 2;

  const specsExt = getCabinetCoverExtents(specs);
  const makeSpecsCand = (pos: [number, number, number], rot: number, overrideType?: string): CabinetCollisionLike => ({
    position: pos,
    width: specs.width,
    depth: specs.depth,
    height: specs.height,
    rotation: rot,
    type: overrideType ?? specs.type,
    variant: specs.variant,
    leftCoverPanel: specs.leftCoverPanel,
    rightCoverPanel: specs.rightCoverPanel,
  });

  // 0.5 AÉREO SOBRE REFRIGERADOR: Si ya existe un refrigerador sin aéreo encima, alinearlo directamente sobre él
  if (specs.variant === 'wall_over_fridge') {
    const fridges = currentCabinets.filter((c) => c.variant === 'deco_fridge');
    for (const fridge of fridges) {
      const rot = fridge.rotation || 0;
      const sin = Math.sin(rot);
      const cos = Math.cos(rot);
      const fridgeTopY = (fridge.position[1] || fridge.height / 2) + fridge.height / 2;
      const targetBottomY = Math.max(180, Math.ceil(fridgeTopY + 3));
      const targetY = targetBottomY + specs.height / 2;
      // Mantener la trasera del aéreo alineada con la trasera del refrigerador (hacia el muro)
      const depthShift = (specs.depth - fridge.depth) / 2;
      const rawCand: [number, number, number] = [
        fridge.position[0] + depthShift * sin,
        targetY,
        fridge.position[2] + depthShift * cos,
      ];
      const candPos = alignWallBackedCandidateToCladding(
        rawCand,
        rot,
        specs.width,
        specs.depth,
        effectiveWalls,
        roomPoly,
        wallDecorations,
        adminTextures
      );
      if (
        isCandidateValid(
          makeSpecsCand(candPos, rot),
          currentCabinets,
          effectiveWalls,
          null,
          roomPoly,
          architecturalElements,
          wallDecorations,
          adminTextures
        )
      ) {
        return { position: candPos, rotation: rot };
      }
    }
  }

  // 1. ISLAS
  if (specs.type === 'island') {
    const islandCabinets = currentCabinets.filter((c) => c.type === 'island');
    if (islandCabinets.length > 0) {
      const lastIsland = islandCabinets[islandCabinets.length - 1];
      const rot = lastIsland.rotation || 0;
      const lastIslandExt = getCabinetCoverExtents(lastIsland);
      const rightDist = lastIsland.width / 2 + lastIslandExt.right + specsExt.left + specs.width / 2;
      const leftDist = lastIsland.width / 2 + lastIslandExt.left + specsExt.right + specs.width / 2;
      const cos = Math.cos(rot);
      const sin = Math.sin(rot);
      const targetPosRight: [number, number, number] = [
        lastIsland.position[0] + rightDist * cos,
        defaultY,
        lastIsland.position[2] - rightDist * sin,
      ];
      if (
        isCandidateValid(
          makeSpecsCand(targetPosRight, rot),
          currentCabinets,
          effectiveWalls,
          null,
          roomPoly,
          architecturalElements
        )
      ) {
        return { position: targetPosRight, rotation: rot };
      }
      const targetPosLeft: [number, number, number] = [
        lastIsland.position[0] - leftDist * cos,
        defaultY,
        lastIsland.position[2] + leftDist * sin,
      ];
      if (
        isCandidateValid(
          makeSpecsCand(targetPosLeft, rot),
          currentCabinets,
          effectiveWalls,
          null,
          roomPoly,
          architecturalElements
        )
      ) {
        return { position: targetPosLeft, rotation: rot };
      }
    }

    // Si existe un módulo Conexión Base Península, acoplar automáticamente la primera Isla a 90° respetando su trasera
    const peninsulaConnector = currentCabinets.find((c) => c.isPeninsulaConnector);
    if (peninsulaConnector) {
      const frame = getPeninsulaConnectorFrame(peninsulaConnector);
      const rawDockPos = frame.computeIslandDockPos(specs.width, specs.depth, defaultY);
      const dockPos = constrainInsideRoomAndWalls(
        rawDockPos,
        frame.islandRot,
        specs.width,
        specs.depth,
        specs.height,
        effectiveWalls,
        roomPoly,
        architecturalElements
      );
      if (
        isCandidateValid(
          { position: dockPos, width: specs.width, depth: specs.depth, height: specs.height, rotation: frame.islandRot, type: specs.type },
          currentCabinets,
          effectiveWalls,
          null,
          roomPoly,
          architecturalElements
        )
      ) {
        return { position: dockPos, rotation: frame.islandRot };
      }
    }

    let centerX = 0;
    let centerZ = 0;
    if (roomPoly.length >= 3) {
      const xs = roomPoly.map((p) => p[0]);
      const zs = roomPoly.map((p) => p[1]);
      centerX = Math.round((Math.min(...xs) + Math.max(...xs)) / 2 / 5) * 5;
      centerZ = Math.round((Math.min(...zs) + Math.max(...zs)) / 2 / 5) * 5;
    }
    const result = resolvePlacement({
      mouseX: centerX,
      mouseZ: centerZ,
      cabWidth: specs.width,
      cabHeight: specs.height,
      cabDepth: specs.depth,
      cabType: specs.type,
      variant: specs.variant,
      customY: defaultY,
      preferredRot: 0,
      cabinets: currentCabinets,
      walls: effectiveWalls,
      roomVertices,
      architecturalElements,
    });
    return { position: result.position, rotation: result.rotation };
  }

  // 2. MUEBLES ADOSADOS A MUROS (BASE, TALL, WALL, DECORATION)
  if (effectiveWalls.length === 0) {
    const result = resolvePlacement({
      mouseX: 0,
      mouseZ: 0,
      cabWidth: specs.width,
      cabHeight: specs.height,
      cabDepth: specs.depth,
      cabType: specs.type,
      variant: specs.variant,
      customY: defaultY,
      preferredRot: 0,
      cabinets: currentCabinets,
      walls: effectiveWalls,
      roomVertices,
      architecturalElements,
    });
    return { position: result.position, rotation: result.rotation };
  }

  // Posicionamiento inteligente automático para Conexión Base Península
  if (specs.isPeninsulaConnector) {
    const regularBases = currentCabinets.filter((c) => c.type === 'base' && !c.isPeninsulaConnector);
    if (regularBases.length > 0) {
      const lastCab = regularBases[regularBases.length - 1];
      const wRot = lastCab.rotation || 0;
      const cos = Math.cos(wRot);
      const sin = Math.sin(wRot);
      const sideDist = (lastCab.width + specs.depth) / 2;
      const depthAlign = (specs.width - (Number(lastCab.depth) || 60)) / 2;

      const rotRight = normalizeAngleRad(wRot + Math.PI / 2);
      const candRight: [number, number, number] = [
        lastCab.position[0] + sideDist * cos + depthAlign * sin,
        defaultY,
        lastCab.position[2] - sideDist * sin + depthAlign * cos,
      ];
      if (
        isCandidateValid(
          { position: candRight, width: specs.width, depth: specs.depth, height: specs.height, rotation: rotRight, type: specs.type },
          currentCabinets,
          effectiveWalls,
          null,
          roomPoly,
          architecturalElements
        )
      ) {
        return { position: candRight, rotation: rotRight, peninsulaBackSide: 'right' };
      }

      const rotLeft = normalizeAngleRad(wRot - Math.PI / 2);
      const candLeft: [number, number, number] = [
        lastCab.position[0] - sideDist * cos + depthAlign * sin,
        defaultY,
        lastCab.position[2] + sideDist * sin + depthAlign * cos,
      ];
      if (
        isCandidateValid(
          { position: candLeft, width: specs.width, depth: specs.depth, height: specs.height, rotation: rotLeft, type: specs.type },
          currentCabinets,
          effectiveWalls,
          null,
          roomPoly,
          architecturalElements
        )
      ) {
        return { position: candLeft, rotation: rotLeft, peninsulaBackSide: 'left' };
      }
    }

    for (const w of effectiveWalls) {
      const [x1, z1] = w.start;
      const [x2, z2] = w.end;
      const wallLen = Math.hypot(x2 - x1, z2 - z1);
      if (wallLen < specs.depth + 20) continue;
      const uX = (x2 - x1) / wallLen;
      const uZ = (z2 - z1) / wallLen;
      const [nX, nZ] = getWallInwardNormal(x1, z1, x2, z2, roomPoly);
      const wallThick = w.thickness || 20;
      const flushDist = wallThick / 2 + specs.width / 2;
      const wRot = Math.atan2(nX, nZ);
      const penRot = normalizeAngleRad(wRot + Math.PI / 2);
      const candPos: [number, number, number] = [
        x1 + (wallLen / 2) * uX + flushDist * nX,
        defaultY,
        z1 + (wallLen / 2) * uZ + flushDist * nZ,
      ];
      if (
        isCandidateValid(
          { position: candPos, width: specs.width, depth: specs.depth, height: specs.height, rotation: penRot, type: specs.type },
          currentCabinets,
          effectiveWalls,
          null,
          roomPoly,
          architecturalElements
        )
      ) {
        return { position: candPos, rotation: penRot, peninsulaBackSide: 'right' };
      }
    }
  }

  // Posicionamiento inteligente automático para Torre Terminal Repisas Abiertas
  if (specs.variant === 'tall_terminal_shelves') {
    const tallCabinets = currentCabinets.filter((c) => c.type === 'tall' && c.variant !== 'tall_terminal_shelves');
    if (tallCabinets.length > 0) {
      const targetCab = tallCabinets[tallCabinets.length - 1];
      const rot = targetCab.rotation || 0;
      const cos = Math.cos(rot);
      const sin = Math.sin(rot);
      const u_pX = cos;
      const u_pZ = -sin;
      const n_pX = sin;
      const n_pZ = cos;

      // Alineación a plomo con el frente de la puerta de la despensa:
      // Si la torre es más ancha que el fondo de la despensa (para tapar el muro),
      // zOffset desplaza el centro hacia atrás manteniendo el frente coplanar con la puerta.
      const doorThickness = (targetCab.variant !== 'open' && targetCab.variant !== 'tall_open') ? ((targetCab as any).thickness || 1.8) : 0;
      const zOffset = (targetCab.depth - specs.width) / 2 + doorThickness;
      const lateralDist = (targetCab.width + specs.depth) / 2;

      // 1. Lateral Derecho de la despensa: la torre mira hacia la derecha (repisas al exterior), trasera pegada al lateral
      const rotRight = (rot + Math.PI / 2) % (Math.PI * 2);
      const candRight: [number, number, number] = [
        targetCab.position[0] + lateralDist * u_pX + zOffset * n_pX,
        defaultY,
        targetCab.position[2] + lateralDist * u_pZ + zOffset * n_pZ,
      ];
      if (
        isCandidateValid(
          { position: candRight, width: specs.width, depth: specs.depth, height: specs.height, rotation: rotRight, type: specs.type, variant: specs.variant } as any,
          currentCabinets,
          effectiveWalls,
          targetCab.id,
          roomPoly,
          architecturalElements
        )
      ) {
        return { position: candRight, rotation: rotRight };
      }

      // 2. Lateral Izquierdo de la despensa: la torre mira hacia la izquierda (repisas al exterior), trasera pegada al lateral
      const rotLeft = (rot - Math.PI / 2 + Math.PI * 2) % (Math.PI * 2);
      const candLeft: [number, number, number] = [
        targetCab.position[0] - lateralDist * u_pX + zOffset * n_pX,
        defaultY,
        targetCab.position[2] - lateralDist * u_pZ + zOffset * n_pZ,
      ];
      if (
        isCandidateValid(
          { position: candLeft, width: specs.width, depth: specs.depth, height: specs.height, rotation: rotLeft, type: specs.type, variant: specs.variant } as any,
          currentCabinets,
          effectiveWalls,
          targetCab.id,
          roomPoly,
          architecturalElements
        )
      ) {
        return { position: candLeft, rotation: rotLeft };
      }

      // Fallback pegado a la derecha
      return { position: candRight, rotation: rotRight };
    }
  }

  // Posicionamiento inteligente automático para Esquineros (Ciegos y en L) adosados a esquina de muro
  if (specs.variant?.startsWith('corner_blind') || specs.variant === 'corner_l' || specs.variant?.startsWith('wall_corner_blind')) {
    const dummyCab: any = {
      id: 'temp_corner',
      variant: specs.variant,
      width: specs.width,
      depth: specs.depth,
      height: specs.height,
      position: currentCabinets.length > 0 ? currentCabinets[currentCabinets.length - 1].position : [0, defaultY, 0],
      rotation: currentCabinets.length > 0 ? (currentCabinets[currentCabinets.length - 1].rotation || 0) : 0,
      type: specs.type,
    };
    const cornerSnap = findCornerSnapForCabinet(dummyCab, currentCabinets, effectiveWalls, roomPoly, 'auto', wallDecorations, adminTextures);
    if (cornerSnap) {
      return { position: cornerSnap.position, rotation: cornerSnap.rotation };
    }
  }

  // Continuación automática de península al insertar Muebles Base regulares después de Conexión Base Península
  if (
    specs.type === 'base' &&
    !specs.isPeninsulaConnector &&
    !isCornerBlindVariant(specs.variant) &&
    specs.variant !== 'corner_l' &&
    specs.variant !== 'base_corner_l'
  ) {
    const peninsulaWings = detectPeninsulaWings(currentCabinets);
    if (peninsulaWings.length > 0) {
      const baseOrIslandCabs = currentCabinets.filter(
        (c) => (c.type === 'base' || c.type === 'island') && !c.variant?.startsWith('deco_')
      );
      const lastRelevant = baseOrIslandCabs[baseOrIslandCabs.length - 1];
      const activeWing =
        peninsulaWings.find(
          (w) =>
            lastRelevant &&
            (w.connector.id === lastRelevant.id || w.wingCabinetIds.has(lastRelevant.id))
        ) || null;

      if (activeWing) {
        const { frame, wingCabinetIds } = activeWing;
        const wingCabs = currentCabinets.filter((c) => wingCabinetIds.has(c.id));

        if (wingCabs.length > 0) {
          const lastWing = wingCabs[wingCabs.length - 1];
          const penRot = frame.islandRot;
          const penSin = Math.sin(penRot);
          const penCos = Math.cos(penRot);
          const stepOutDist = (lastWing.width + specs.width) / 2;
          const frontAlignOffset = ((Number(lastWing.depth) || 60) - specs.depth) / 2;
          const candOut: [number, number, number] = [
            lastWing.position[0] + stepOutDist * frame.uOut[0] + frontAlignOffset * penSin,
            defaultY,
            lastWing.position[2] + stepOutDist * frame.uOut[1] + frontAlignOffset * penCos,
          ];
          const constrainedOut = constrainInsideRoomAndWalls(
            candOut,
            penRot,
            specs.width,
            specs.depth,
            specs.height,
            effectiveWalls,
            roomPoly,
            architecturalElements
          );
          if (
            isCandidateValid(
              { position: constrainedOut, width: specs.width, depth: specs.depth, height: specs.height, rotation: penRot, type: 'island' },
              currentCabinets,
              effectiveWalls,
              null,
              roomPoly,
              architecturalElements
            )
          ) {
            return { position: constrainedOut, rotation: penRot, dockedAsPeninsula: true };
          }
        } else {
          const rawDockPos = frame.computeIslandDockPos(specs.width, specs.depth, defaultY);
          const dockPos = constrainInsideRoomAndWalls(
            rawDockPos,
            frame.islandRot,
            specs.width,
            specs.depth,
            specs.height,
            effectiveWalls,
            roomPoly,
            architecturalElements
          );
          if (
            isCandidateValid(
              { position: dockPos, width: specs.width, depth: specs.depth, height: specs.height, rotation: frame.islandRot, type: 'island' },
              currentCabinets,
              effectiveWalls,
              null,
              roomPoly,
              architecturalElements
            )
          ) {
            return { position: dockPos, rotation: frame.islandRot, dockedAsPeninsula: true };
          }
        }
      }
    }
  }

  // Si ya existen muebles del mismo tipo o familia (closet, wall, tall, base), intentar acoplar lateralmente al último mueble adosado
  const wallBoundMatches = currentCabinets.filter((c) => {
    if (specs.type === 'closet') return c.type === 'closet';
    if (specs.type === 'wall') return c.type === 'wall';
    if (specs.type === 'tall') return c.type === 'tall';
    if (specs.type === 'base') return c.type === 'base';
    return false;
  });

  if (wallBoundMatches.length > 0) {
    const lastCab = wallBoundMatches[wallBoundMatches.length - 1];
    const rot = lastCab.rotation || 0;
    const cos = Math.cos(rot);
    const sin = Math.sin(rot);
    const lastExt = getCabinetCoverExtents(lastCab);
    const rightDist = lastCab.width / 2 + lastExt.right + specsExt.left + specs.width / 2 + 0.1;
    const leftDist = lastCab.width / 2 + lastExt.left + specsExt.right + specs.width / 2 + 0.1;
    const depthAlignOffset = ((Number(specs.depth) || 60) - (Number(lastCab.depth) || 60)) / 2;

    // Intentar a la derecha
    const rawCandRight: [number, number, number] = [
      lastCab.position[0] + rightDist * cos + depthAlignOffset * sin,
      defaultY,
      lastCab.position[2] - rightDist * sin + depthAlignOffset * cos,
    ];
    const candRight = alignWallBackedCandidateToCladding(
      rawCandRight,
      rot,
      specs.width,
      specs.depth,
      effectiveWalls,
      roomPoly,
      wallDecorations,
      adminTextures
    );
    if (
      isCandidateValid(
        makeSpecsCand(candRight, rot),
        currentCabinets,
        effectiveWalls,
        null,
        roomPoly,
        architecturalElements,
        wallDecorations,
        adminTextures
      )
    ) {
      return { position: candRight, rotation: rot };
    }

    // Intentar a la izquierda
    const rawCandLeft: [number, number, number] = [
      lastCab.position[0] - leftDist * cos + depthAlignOffset * sin,
      defaultY,
      lastCab.position[2] + leftDist * sin + depthAlignOffset * cos,
    ];
    const candLeft = alignWallBackedCandidateToCladding(
      rawCandLeft,
      rot,
      specs.width,
      specs.depth,
      effectiveWalls,
      roomPoly,
      wallDecorations,
      adminTextures
    );
    if (
      isCandidateValid(
        makeSpecsCand(candLeft, rot),
        currentCabinets,
        effectiveWalls,
        null,
        roomPoly,
        architecturalElements,
        wallDecorations,
        adminTextures
      )
    ) {
      return { position: candLeft, rotation: rot };
    }
  }

  // Buscar el primer vano libre disponible en los muros que contenga espacio para este mueble
  for (const w of effectiveWalls) {
    const [x1, z1] = w.start;
    const [x2, z2] = w.end;
    const wallLen = Math.hypot(x2 - x1, z2 - z1);
    const wallThickness = w.thickness || 20;
    const cornerMargin = wallThickness / 2 + 1; // Holgura para librar tabiques perpendiculares en esquinas
    const totalSpecsSpan = specs.width + specsExt.left + specsExt.right;
    if (wallLen < totalSpecsSpan + cornerMargin * 2) continue;

    const uX = (x2 - x1) / wallLen;
    const uZ = (z2 - z1) / wallLen;
    const [nX, nZ] = getWallInwardNormal(x1, z1, x2, z2, roomPoly);
    const wallRot = Math.atan2(nX, nZ);
    const flushDist = wallThickness / 2 + specs.depth / 2;
    const specsRightAlongWall = Math.cos(wallRot) * uX + (-Math.sin(wallRot)) * uZ >= 0;
    const startCoverPad = specsRightAlongWall ? specsExt.left : specsExt.right;
    const endCoverPad = specsRightAlongWall ? specsExt.right : specsExt.left;

    const rawIntervals: [number, number][] = [];

    // Obtener obstáculos verticales en este muro (incluyendo piezas laterales vistas y Sobre Refrigerador)
    for (const otherCab of currentCabinets) {
      const allowOverFridgeNiche =
        (specs.variant === 'deco_fridge' && otherCab.variant === 'wall_over_fridge') ||
        (otherCab.variant === 'deco_fridge' && specs.variant === 'wall_over_fridge');
      const candYForPair = getCabinetEffectiveYRange(makeSpecsCand([0, defaultY, 0], wallRot), {
        allowOverFridgeNiche,
      });
      const otherBoxes = getCabinetCollisionBoxes(otherCab, { allowOverFridgeNiche });

      for (const otherBox of otherBoxes) {
        if (Math.min(otherBox.yMax, candYForPair.yMax) - Math.max(otherBox.yMin, candYForPair.yMin) <= 2) {
          continue;
        }

        let pMin = Infinity;
        let pMax = -Infinity;
        let nMin = Infinity;
        let nMax = -Infinity;

        for (const c of otherBox.corners) {
          const sProj = (c[0] - x1) * uX + (c[1] - z1) * uZ;
          if (sProj < pMin) pMin = sProj;
          if (sProj > pMax) pMax = sProj;
          const normProj = (c[0] - x1) * nX + (c[1] - z1) * nZ;
          if (normProj < nMin) nMin = normProj;
          if (normProj > nMax) nMax = normProj;
        }

        if (nMax > wallThickness / 2 + 0.5 && nMin < flushDist + specs.depth / 2 - 0.5) {
          rawIntervals.push([Math.max(0, pMin), Math.min(wallLen, pMax)]);
        }
      }
    }

    // Incorporar pilares
    const pillarBoxes = getPillarsBox2D(architecturalElements, effectiveWalls, roomPoly);
    for (const pBox of pillarBoxes) {
      let pMin = Infinity;
      let pMax = -Infinity;
      let nMin = Infinity;
      let nMax = -Infinity;

      for (const c of pBox.corners) {
        const sProj = (c[0] - x1) * uX + (c[1] - z1) * uZ;
        if (sProj < pMin) pMin = sProj;
        if (sProj > pMax) pMax = sProj;
        const normProj = (c[0] - x1) * nX + (c[1] - z1) * nZ;
        if (normProj < nMin) nMin = normProj;
        if (normProj > nMax) nMax = normProj;
      }

      if (nMax > wallThickness / 2 + 0.5 && nMin < flushDist + specs.depth / 2 + 2) {
        rawIntervals.push([Math.max(0, pMin), Math.min(wallLen, pMax)]);
      }
    }

    // Fusionar intervalos
    rawIntervals.sort((a, b) => a[0] - b[0]);
    const mergedIntervals: [number, number][] = [];
    for (const iv of rawIntervals) {
      if (mergedIntervals.length === 0) {
        mergedIntervals.push([iv[0], iv[1]]);
      } else {
        const prev = mergedIntervals[mergedIntervals.length - 1];
        if (iv[0] <= prev[1] + 0.1) {
          prev[1] = Math.max(prev[1], iv[1]);
        } else {
          mergedIntervals.push([iv[0], iv[1]]);
        }
      }
    }

    // Extraer vanos libres respetando las esquinas y encuentros perpendiculares
    const freeGaps: [number, number][] = [];
    let currentEdge = cornerMargin;
    for (const [oStart, oEnd] of mergedIntervals) {
      if (oStart > currentEdge + 0.1) {
        freeGaps.push([currentEdge, Math.min(wallLen - cornerMargin, oStart)]);
      }
      currentEdge = Math.max(currentEdge, oEnd);
    }
    if (currentEdge < wallLen - cornerMargin - 0.1) {
      freeGaps.push([currentEdge, wallLen - cornerMargin]);
    }

    // Filtrar vanos válidos (incluyendo tapas laterales activas)
    const validGaps = freeGaps.filter(([gStart, gEnd]) => (gEnd - gStart) >= totalSpecsSpan - 0.05);

    for (const [gStart, gEnd] of validGaps) {
      // Para muebles aéreos regulares, si hay muebles base en este muro, alinear con el inicio de los muebles base
      let preferredS = gStart + specs.width / 2 + startCoverPad;
      if (specs.type === 'wall' && specs.variant !== 'wall_over_fridge') {
        const basesOnWall = currentCabinets.filter((c) => c.type === 'base');
        let minBaseS = Infinity;
        for (const b of basesOnWall) {
          const sB = (b.position[0] - x1) * uX + (b.position[2] - z1) * uZ;
          const leftB = sB - b.width / 2;
          if (leftB < minBaseS) minBaseS = leftB;
        }

        if (minBaseS < Infinity && minBaseS >= gStart - 0.1 && minBaseS + totalSpecsSpan <= gEnd + 0.1) {
          preferredS = Math.max(
            gStart + specs.width / 2 + startCoverPad,
            Math.min(gEnd - specs.width / 2 - endCoverPad, minBaseS + specs.width / 2 + startCoverPad)
          );
        }
      }

      const claddingOffset = getWallCladdingOffsetForSpan(
        w,
        preferredS - specs.width / 2 - startCoverPad,
        preferredS + specs.width / 2 + endCoverPad,
        wallDecorations,
        roomPoly,
        adminTextures,
        1
      );
      const effFlushDist = flushDist + claddingOffset;
      const candX = x1 + preferredS * uX + effFlushDist * nX;
      const candZ = z1 + preferredS * uZ + effFlushDist * nZ;
      const candPos: [number, number, number] = [candX, defaultY, candZ];

      if (
        isCandidateValid(
          makeSpecsCand(candPos, wallRot),
          currentCabinets,
          effectiveWalls,
          null,
          roomPoly,
          architecturalElements,
          wallDecorations,
          adminTextures
        )
      ) {
        return { position: candPos, rotation: wallRot };
      }
    }
  }

  // Fallback garantizado contra muros: buscar posiciones válidas a lo largo de cada muro efectivo
  for (const w of effectiveWalls) {
    const [wx1, wz1] = w.start;
    const [wx2, wz2] = w.end;
    const wallLen = Math.hypot(wx2 - wx1, wz2 - wz1);
    const wallThickness = w.thickness || 20;
    const [nX, nZ] = getWallInwardNormal(wx1, wz1, wx2, wz2, roomPoly);
    const wallRot = Math.atan2(nX, nZ);
    const flushDist = wallThickness / 2 + specs.depth / 2;
    const uX = (wx2 - wx1) / wallLen;
    const uZ = (wz2 - wz1) / wallLen;
    const cornerMargin = wallThickness / 2 + 1;
    const specsRightAlongWall = Math.cos(wallRot) * uX + (-Math.sin(wallRot)) * uZ >= 0;
    const startCoverPad = specsRightAlongWall ? specsExt.left : specsExt.right;
    const endCoverPad = specsRightAlongWall ? specsExt.right : specsExt.left;

    const minS = cornerMargin + specs.width / 2 + startCoverPad;
    const maxS = wallLen - cornerMargin - specs.width / 2 - endCoverPad;
    if (maxS >= minS) {
      for (let s = minS; s <= maxS + 0.1; s += 15) {
        const claddingOffset = getWallCladdingOffsetForSpan(
          w,
          s - specs.width / 2 - startCoverPad,
          s + specs.width / 2 + endCoverPad,
          wallDecorations,
          roomPoly,
          adminTextures,
          1
        );
        const effFlushDist = flushDist + claddingOffset;
        const candX = wx1 + s * uX + effFlushDist * nX;
        const candZ = wz1 + s * uZ + effFlushDist * nZ;
        const candPos: [number, number, number] = [candX, defaultY, candZ];
        if (
          isCandidateValid(
            makeSpecsCand(candPos, wallRot),
            currentCabinets,
            effectiveWalls,
            null,
            roomPoly,
            architecturalElements,
            wallDecorations,
            adminTextures
          )
        ) {
          return { position: candPos, rotation: wallRot };
        }
      }
    }
  }

  // Si todas las paredes estuviesen 100% copadas, buscar posición libre con resolvePlacement
  const firstWall = effectiveWalls[0] || { start: [-100, -100], end: [100, -100] };
  const fallbackResult = resolvePlacement({
    mouseX: (firstWall.start[0] + firstWall.end[0]) / 2,
    mouseZ: (firstWall.start[1] + firstWall.end[1]) / 2,
    cabWidth: specs.width,
    cabHeight: specs.height,
    cabDepth: specs.depth,
    cabType: specs.type,
    variant: specs.variant,
    customY: defaultY,
    preferredRot: 0,
    cabinets: currentCabinets,
    walls: effectiveWalls,
    roomVertices,
    architecturalElements,
    wallDecorations,
    adminTextures,
    leftCoverPanel: specs.leftCoverPanel,
    rightCoverPanel: specs.rightCoverPanel,
  });
  return { position: fallbackResult.position, rotation: fallbackResult.rotation };
}

/**
 * Localiza la esquina de encuentro de muros a 90° más próxima para un mueble esquinero,
 * calculando la posición exacta milimétrica para que su lateral ciego haga tope a ras contra
 * la cara interior del muro de fondo / perpendicular (sin holguras ni desfaces).
 * Si hay un mueble perpendicular adosado a su frente ciego (como una cajonera), también
 * calcula la posición de dicho mueble para que su trasera quede a plomo contra el muro perpendicular.
 */
/**
 * Calcula todos los encajes exactos en esquinas interiores (cóncavas) para el Esquinero en L (corner_l),
 * garantizando que sus dos respaldos (-Z y -X) queden a 0mm contra los dos muros que forman el rincón
 * y que la abertura bi-fold (+X, +Z) apunte siempre hacia el interior de la cocina.
 */
function computeCornerLInteriorCornerCandidates(
  cabWidth: number,
  cabDepth: number,
  defaultY: number,
  walls: any[],
  roomPoly: [number, number][] = [],
  wallDecorations?: Record<string, WallDecorationItem>,
  adminTextures?: CustomTextureLike[]
): Array<{
  vertex: [number, number];
  position: [number, number, number];
  rotation: number;
}> {
  const results: Array<{
    vertex: [number, number];
    position: [number, number, number];
    rotation: number;
  }> = [];

  for (let i = 0; i < walls.length; i++) {
    const w1 = walls[i];
    const [x1a, z1a] = w1.start;
    const [x1b, z1b] = w1.end;
    const len1 = Math.hypot(x1b - x1a, z1b - z1a);
    if (len1 < 15) continue;
    const mid1: [number, number] = [(x1a + x1b) / 2, (z1a + z1b) / 2];
    const [n1xBase, n1zBase] = getWallInwardNormal(x1a, z1a, x1b, z1b, roomPoly);
    const isInt1 = Boolean(w1.isInterior || (w1.id && !w1.id.startsWith('wall_v_') && !/^wall_\d+_/.test(w1.id)));
    const dirs1 = isInt1 ? [1, -1] : [1];
    const t1 = w1.thickness || 20;

    for (let j = i + 1; j < walls.length; j++) {
      const w2 = walls[j];
      const [x2a, z2a] = w2.start;
      const [x2b, z2b] = w2.end;
      const len2 = Math.hypot(x2b - x2a, z2b - z2a);
      if (len2 < 15) continue;
      const mid2: [number, number] = [(x2a + x2b) / 2, (z2a + z2b) / 2];
      const [n2xBase, n2zBase] = getWallInwardNormal(x2a, z2a, x2b, z2b, roomPoly);
      const isInt2 = Boolean(w2.isInterior || (w2.id && !w2.id.startsWith('wall_v_') && !/^wall_\d+_/.test(w2.id)));
      const dirs2 = isInt2 ? [1, -1] : [1];
      const t2 = w2.thickness || 20;

      // Buscar vértice compartido entre w1 y w2
      const pairs: Array<[[number, number], [number, number]]> = [
        [w1.start, w2.start],
        [w1.start, w2.end],
        [w1.end, w2.start],
        [w1.end, w2.end],
      ];
      let sharedVertex: [number, number] | null = null;
      let minVDist = 45;
      for (const [p1, p2] of pairs) {
        const d = Math.hypot(p1[0] - p2[0], p1[1] - p2[1]);
        if (d < minVDist) {
          minVDist = d;
          sharedVertex = [(p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2];
        }
      }
      if (!sharedVertex) continue;

      for (const d1 of dirs1) {
        const n1x = n1xBase * d1;
        const n1z = n1zBase * d1;
        for (const d2 of dirs2) {
          const n2x = n2xBase * d2;
          const n2z = n2zBase * d2;

          // Deben ser aproximadamente perpendiculares
          if (Math.abs(n1x * n2x + n1z * n2z) >= 0.45) continue;

          // Validar que sea una esquina interior (cóncava): cada muro debe extenderse hacia la normal interior del otro
          const proj2On1 = (mid2[0] - sharedVertex[0]) * n1x + (mid2[1] - sharedVertex[1]) * n1z;
          const proj1On2 = (mid1[0] - sharedVertex[0]) * n2x + (mid1[1] - sharedVertex[1]) * n2z;
          if (proj2On1 <= 5 || proj1On2 <= 5) continue;

          // En corner_l: +Z (nBack) y +X (nLeft) cumplen nLeft = (nBack_z, -nBack_x)
          // Seleccionamos cuál muro recibe el respaldo -Z (depth) y cuál el respaldo -X (width)
          const handedness = n1z * n2x - n1x * n2z;
          let wBack: any;
          let dBack: number;
          let lenBack: number;
          let nBackX: number;
          let nBackZ: number;
          let tBack: number;
          let wLeft: any;
          let dLeft: number;
          let lenLeft: number;
          let nLeftX: number;
          let nLeftZ: number;
          let tLeft: number;

          if (handedness > 0.5) {
            wBack = w1; dBack = d1; lenBack = len1;
            nBackX = n1x; nBackZ = n1z; tBack = t1;
            wLeft = w2; dLeft = d2; lenLeft = len2;
            nLeftX = n2x; nLeftZ = n2z; tLeft = t2;
          } else if (handedness < -0.5) {
            wBack = w2; dBack = d2; lenBack = len2;
            nBackX = n2x; nBackZ = n2z; tBack = t2;
            wLeft = w1; dLeft = d1; lenLeft = len1;
            nLeftX = n1x; nLeftZ = n1z; tLeft = t1;
          } else {
            continue;
          }

          const backStartsAtVertex =
            Math.hypot(wBack.start[0] - sharedVertex[0], wBack.start[1] - sharedVertex[1]) <
            Math.hypot(wBack.end[0] - sharedVertex[0], wBack.end[1] - sharedVertex[1]);
          const backSpanEnd = tLeft / 2 + cabWidth;
          const claddingBack = getWallCladdingOffsetForSpan(
            wBack,
            backStartsAtVertex ? tLeft / 2 : Math.max(0, lenBack - backSpanEnd),
            backStartsAtVertex ? Math.min(lenBack, backSpanEnd) : Math.max(0, lenBack - tLeft / 2),
            wallDecorations,
            roomPoly,
            adminTextures,
            dBack
          );

          const leftStartsAtVertex =
            Math.hypot(wLeft.start[0] - sharedVertex[0], wLeft.start[1] - sharedVertex[1]) <
            Math.hypot(wLeft.end[0] - sharedVertex[0], wLeft.end[1] - sharedVertex[1]);
          const leftSpanEnd = tBack / 2 + cabDepth;
          const claddingLeft = getWallCladdingOffsetForSpan(
            wLeft,
            leftStartsAtVertex ? tBack / 2 : Math.max(0, lenLeft - leftSpanEnd),
            leftStartsAtVertex ? Math.min(lenLeft, leftSpanEnd) : Math.max(0, lenLeft - tBack / 2),
            wallDecorations,
            roomPoly,
            adminTextures,
            dLeft
          );

          const rot = Math.atan2(nBackX, nBackZ);
          const cx = sharedVertex[0] + (tBack / 2 + claddingBack + cabDepth / 2) * nBackX + (tLeft / 2 + claddingLeft + cabWidth / 2) * nLeftX;
          const cz = sharedVertex[1] + (tBack / 2 + claddingBack + cabDepth / 2) * nBackZ + (tLeft / 2 + claddingLeft + cabWidth / 2) * nLeftZ;

          results.push({
            vertex: sharedVertex,
            position: [Math.round(cx * 10) / 10, defaultY, Math.round(cz * 10) / 10],
            rotation: rot,
          });
        }
      }
    }
  }

  return results;
}

export function findCornerSnapForCabinet(
  cab: {
    id?: string;
    variant?: string;
    width: number;
    depth: number;
    height: number;
    position: [number, number, number];
    rotation?: number;
    type?: string;
    cornerFillerFront?: number;
    cornerFillerReturn?: number;
  },
  allCabinets: any[],
  walls: any[],
  roomPoly: [number, number][] = [],
  preferredCorner: 'auto' | 'right' | 'left' = 'auto',
  wallDecorations?: Record<string, WallDecorationItem>,
  adminTextures?: CustomTextureLike[]
): {
  position: [number, number, number];
  rotation: number;
  blindWidth?: number;
  connectedUpdates?: Array<{ id: string; position: [number, number, number]; rotation: number }>;
} | null {
  if (!walls || walls.length === 0) return null;

  const cabWidth = cab.width;
  const cabDepth = cab.depth;
  const defaultY = cab.position[1];

  // Encaje geométrico exacto para Esquinero en L (respaldos -Z y -X apoyados contra los dos muros de la esquina)
  if (cab.variant === 'corner_l' || cab.variant === 'base_corner_l') {
    const candidates = computeCornerLInteriorCornerCandidates(
      cabWidth,
      cabDepth,
      defaultY,
      walls,
      roomPoly,
      wallDecorations,
      adminTextures
    );
    if (candidates.length === 0) return null;

    const otherCabs = allCabinets.filter((c) => !cab.id || c.id !== cab.id);
    const sorted = candidates
      .map((cand) => ({
        cand,
        dist: Math.hypot(cab.position[0] - cand.position[0], cab.position[2] - cand.position[2]),
        valid: isCandidateValid(
          {
            position: cand.position,
            width: cabWidth,
            depth: cabDepth,
            height: cab.height,
            rotation: cand.rotation,
            type: cab.type || 'base',
          },
          otherCabs,
          walls,
          cab.id,
          roomPoly,
          [],
          wallDecorations,
          adminTextures
        ),
      }))
      .sort((a, b) => a.dist - b.dist);

    const best = sorted.find((s) => s.valid) || sorted[0];
    return {
      position: best.cand.position,
      rotation: best.cand.rotation,
    };
  }

  const isRightBlind = preferredCorner === 'right' ? true : (preferredCorner === 'left' ? false : !cab.variant?.endsWith('_left'));

  // 1. Identificar el muro anfitrión actual (el más cercano al respaldo o al que esté alineado)
  let bestHostWall: any = null;
  let bestHostDist = Infinity;
  let bestHostNormal: [number, number] = [0, 1];

  for (const w of walls) {
    const [x1, z1] = w.start;
    const [x2, z2] = w.end;
    const dx = x2 - x1;
    const dz = z2 - z1;
    const len = Math.hypot(dx, dz);
    if (len < 10) continue;

    const uX = dx / len;
    const uZ = dz / len;
    const [nX, nZ] = getWallInwardNormal(x1, z1, x2, z2, roomPoly);

    const s = (cab.position[0] - x1) * uX + (cab.position[2] - z1) * uZ;
    const normDist = (cab.position[0] - x1) * nX + (cab.position[2] - z1) * nZ;
    const expectedFlush = (w.thickness || 20) / 2 + cabDepth / 2;
    const distToFlush = Math.abs(normDist - expectedFlush);

    if (s >= -60 && s <= len + 60 && distToFlush < bestHostDist) {
      bestHostDist = distToFlush;
      bestHostWall = w;
      bestHostNormal = [nX, nZ];
    }
  }

  if (!bestHostWall) {
    bestHostWall = walls[0];
    const [x1, z1] = bestHostWall.start;
    const [x2, z2] = bestHostWall.end;
    bestHostNormal = getWallInwardNormal(x1, z1, x2, z2, roomPoly);
  }

  const [x1, z1] = bestHostWall.start;
  const [x2, z2] = bestHostWall.end;
  const hostLen = Math.hypot(x2 - x1, z2 - z1);
  const uHostX = (x2 - x1) / hostLen;
  const uHostZ = (z2 - z1) / hostLen;
  const nHostX = bestHostNormal[0];
  const nHostZ = bestHostNormal[1];
  const hostThickness = bestHostWall.thickness || 20;
  const wallRot = Math.atan2(nHostX, nHostZ);

  // 2. Determinar el vértice de esquina buscado:
  // Si es ciego derecho (+uHost), la esquina buscada está en 'end' (x2, z2).
  // Si es ciego izquierdo (-uHost), la esquina buscada está en 'start' (x1, z1).
  const cornerVertex: [number, number] = isRightBlind ? [x2, z2] : [x1, z1];

  // 3. Buscar el muro perpendicular que converge en dicho vértice
  let bestPerpWall: any = null;
  let bestPerpNormal: [number, number] = [0, 1];
  let minVertexDist = Infinity;

  for (const w of walls) {
    if (w.id === bestHostWall.id) continue;
    const dStart = Math.hypot(w.start[0] - cornerVertex[0], w.start[1] - cornerVertex[1]);
    const dEnd = Math.hypot(w.end[0] - cornerVertex[0], w.end[1] - cornerVertex[1]);
    const minD = Math.min(dStart, dEnd);

    if (minD < 45 && minD < minVertexDist) {
      const [npX, npZ] = getWallInwardNormal(w.start[0], w.start[1], w.end[0], w.end[1], roomPoly);
      const dotNorm = Math.abs(nHostX * npX + nHostZ * npZ);
      if (dotNorm < 0.5) {
        minVertexDist = minD;
        bestPerpWall = w;
        bestPerpNormal = [npX, npZ];
      }
    }
  }

  if (!bestPerpWall) return null;

  const perpThickness = bestPerpWall.thickness || 20;
  const perpLenCheck = Math.hypot(bestPerpWall.end[0] - bestPerpWall.start[0], bestPerpWall.end[1] - bestPerpWall.start[1]);
  const perpStartsAtCorner =
    Math.hypot(bestPerpWall.start[0] - cornerVertex[0], bestPerpWall.start[1] - cornerVertex[1]) <
    Math.hypot(bestPerpWall.end[0] - cornerVertex[0], bestPerpWall.end[1] - cornerVertex[1]);
  const perpCladCorner = getWallCladdingOffsetForSpan(
    bestPerpWall,
    perpStartsAtCorner ? 0 : Math.max(0, perpLenCheck - (hostThickness / 2 + cabDepth)),
    perpStartsAtCorner ? Math.min(perpLenCheck, hostThickness / 2 + cabDepth) : perpLenCheck,
    wallDecorations,
    roomPoly,
    adminTextures,
    1
  );

  // 4. Calcular el punto de tope contra la cara interior del muro perpendicular (incluyendo revestimiento si existe):
  const perpInnerOffsetAlongHost = (perpThickness / 2 + perpCladCorner) * (bestPerpNormal[0] * uHostX + bestPerpNormal[1] * uHostZ);
  let sCorner = isRightBlind ? hostLen + perpInnerOffsetAlongHost : 0 + perpInnerOffsetAlongHost;

  if (isRightBlind && sCorner > hostLen - 0.5) {
    sCorner = hostLen - (perpThickness / 2 + perpCladCorner);
  } else if (!isRightBlind && sCorner < 0.5) {
    sCorner = perpThickness / 2 + perpCladCorner;
  }

  const sCenter = isRightBlind ? sCorner - cabWidth / 2 : sCorner + cabWidth / 2;
  const hostCladOffset = getWallCladdingOffsetForSpan(
    bestHostWall,
    sCenter - cabWidth / 2,
    sCenter + cabWidth / 2,
    wallDecorations,
    roomPoly,
    adminTextures,
    1
  );
  const flushDistHost = hostThickness / 2 + hostCladOffset + cabDepth / 2;
  const newCabX = x1 + sCenter * uHostX + flushDistHost * nHostX;
  const newCabZ = z1 + sCenter * uHostZ + flushDistHost * nHostZ;
  const newCabPos: [number, number, number] = [
    Math.round(newCabX * 10) / 10,
    defaultY,
    Math.round(newCabZ * 10) / 10,
  ];

  // 5. Detectar y reubicar únicamente el módulo perpendicular del MISMO nivel vertical (sin sobreponer ni mezclar aéreos con base)
  const connectedUpdates: Array<{ id: string; position: [number, number, number]; rotation: number }> = [];

  let syncedBlindWidth: number | undefined = undefined;

  const perpDx = bestPerpWall.end[0] - bestPerpWall.start[0];
  const perpDz = bestPerpWall.end[1] - bestPerpWall.start[1];
  const perpLen = Math.hypot(perpDx, perpDz);

  if (perpLen >= 10) {
    const uPerpX = perpDx / perpLen;
    const uPerpZ = perpDz / perpLen;
    const perpRot = Math.atan2(bestPerpNormal[0], bestPerpNormal[1]);

    const esquineroFrontPos: [number, number] = [
      newCabPos[0] + (cabDepth / 2) * nHostX,
      newCabPos[2] + (cabDepth / 2) * nHostZ,
    ];
    const sPerpCornerFront =
      (esquineroFrontPos[0] - bestPerpWall.start[0]) * uPerpX +
      (esquineroFrontPos[1] - bestPerpWall.start[1]) * uPerpZ;
    const sCornerPerp =
      (cornerVertex[0] - bestPerpWall.start[0]) * uPerpX +
      (cornerVertex[1] - bestPerpWall.start[1]) * uPerpZ;
    const awayDir = sPerpCornerFront >= sCornerPerp ? 1 : -1;

    const isCabWall = cab.type === 'wall';
    const isCabBase = cab.type === 'base' || cab.type === 'island';

    // Filtrar estrictamente módulos del mismo nivel vertical (wall con wall; base/island con base/island) sobre el muro perpendicular
    const perpWallSameTier = allCabinets
      .filter((other) => {
        if (other.id === cab.id) return false;
        if (other.type === 'tall' || other.type === 'decoration' || other.variant?.startsWith('deco_')) return false;
        const sameTier =
          (isCabWall && other.type === 'wall') ||
          (isCabBase && (other.type === 'base' || other.type === 'island'));
        if (!sameTier) return false;
        if (Math.abs((other.position[1] || 0) - (cab.position[1] || 0)) > 35) return false;

        // Misma orientación que el muro perpendicular (no muro opuesto)
        if (Math.cos((other.rotation || 0) - perpRot) <= 0.7) return false;

        // Debe estar apoyado contra bestPerpWall (descarta islas u otros muros)
        const normDistPerp =
          (other.position[0] - bestPerpWall.start[0]) * bestPerpNormal[0] +
          (other.position[2] - bestPerpWall.start[1]) * bestPerpNormal[1];
        const expectedFlushPerp = perpThickness / 2 + other.depth / 2;
        if (Math.abs(normDistPerp - expectedFlushPerp) > 35) return false;

        return true;
      })
      .map((other) => {
        const sCurr =
          (other.position[0] - bestPerpWall.start[0]) * uPerpX +
          (other.position[2] - bestPerpWall.start[1]) * uPerpZ;
        const sNearEdge = sCurr - awayDir * (other.width / 2);
        const gapToFront = (sNearEdge - sPerpCornerFront) * awayDir;
        return { other, sCurr, gapToFront };
      })
      .sort((a, b) => (a.sCurr - b.sCurr) * awayDir);

    const { returnCm } = getCornerFillerDims(cab);

    // Elegir únicamente el primer módulo perpendicular adosado al encuentro de esquina (respetando escuadra en L)
    const firstMatch = perpWallSameTier.find(
      (item) =>
        Math.abs(item.gapToFront - returnCm) <= 35 &&
        Math.hypot(item.other.position[0] - cab.position[0], item.other.position[2] - cab.position[2]) <
          (cabWidth + item.other.width + item.other.depth) / 2 + returnCm + 30
    );

    if (firstMatch) {
      syncedBlindWidth = firstMatch.other.depth;

      const targetFirstCenterS = sPerpCornerFront + awayDir * (returnCm + firstMatch.other.width / 2);
      const rawDeltaS = targetFirstCenterS - firstMatch.sCurr;

      if (Math.abs(rawDeltaS) > 0.2) {
        // Recoger la corrida contigua en el muro perpendicular para desplazarla en bloque (0 sobreposición)
        const chain: typeof perpWallSameTier = [firstMatch];
        const startIdx = perpWallSameTier.indexOf(firstMatch);
        for (let idx = startIdx + 1; idx < perpWallSameTier.length; idx++) {
          const prev = chain[chain.length - 1];
          const curr = perpWallSameTier[idx];
          const prevFarEdge = prev.sCurr + awayDir * (prev.other.width / 2);
          const currNearEdge = curr.sCurr - awayDir * (curr.other.width / 2);
          const seamGap = (currNearEdge - prevFarEdge) * awayDir;
          if (seamGap >= -2 && seamGap <= 4.5) {
            chain.push(curr);
          } else {
            break;
          }
        }

        // Respetar límites interiores del muro perpendicular al desplazar la corrida
        let clampedDeltaS = rawDeltaS;
        const lastInChain = chain[chain.length - 1];
        const lastFarEdge = lastInChain.sCurr + awayDir * (lastInChain.other.width / 2);
        const wallFarLimit = awayDir > 0 ? perpLen - perpThickness / 2 : perpThickness / 2;
        if (awayDir > 0 && lastFarEdge + clampedDeltaS > wallFarLimit) {
          clampedDeltaS = Math.min(clampedDeltaS, wallFarLimit - lastFarEdge);
        } else if (awayDir < 0 && lastFarEdge + clampedDeltaS < wallFarLimit) {
          clampedDeltaS = Math.max(clampedDeltaS, wallFarLimit - lastFarEdge);
        }

        if (Math.abs(clampedDeltaS) > 0.2) {
          for (const item of chain) {
            const nextS = item.sCurr + clampedDeltaS;
            const flushDistPerp = perpThickness / 2 + item.other.depth / 2;
            const newOtherX = bestPerpWall.start[0] + nextS * uPerpX + flushDistPerp * bestPerpNormal[0];
            const newOtherZ = bestPerpWall.start[1] + nextS * uPerpZ + flushDistPerp * bestPerpNormal[1];
            connectedUpdates.push({
              id: item.other.id,
              position: [Math.round(newOtherX * 10) / 10, item.other.position[1], Math.round(newOtherZ * 10) / 10],
              rotation: perpRot,
            });
          }
        }
      }
    }
  }

  return {
    position: newCabPos,
    rotation: wallRot,
    blindWidth: syncedBlindWidth,
    connectedUpdates,
  };
}

/**
 * Detecta el mueble perpendicular adosado a la zona ciega de un mueble esquinero ciego.
 * Permite que la medida del lado ciego (blindWidth) dependa siempre de la profundidad
 * del mueble que se ubique perpendicular a este.
 */
export function findPerpendicularCabinetForCorner(
  cornerCab: {
    id?: string;
    type?: string;
    variant?: string;
    width: number;
    depth: number;
    height: number;
    position: [number, number, number];
    rotation?: number;
    cornerFillerFront?: number;
    cornerFillerReturn?: number;
  },
  allCabinets: any[]
): any | null {
  const isCorner = cornerCab.variant?.startsWith('corner_blind') || 
                   cornerCab.variant === 'corner_blind' ||
                   cornerCab.variant?.startsWith('wall_corner_blind');
  if (!isCorner) return null;

  const isRight = cornerCab.variant !== 'corner_blind_left' && cornerCab.variant !== 'wall_corner_blind_left';
  const cRot = cornerCab.rotation || 0;
  const cos = Math.cos(cRot);
  const sin = Math.sin(cRot);

  let bestCandidate: any = null;
  let minDistance = Infinity;

  for (const other of allCabinets) {
    if (other.id === cornerCab.id) continue;
    // Deben pertenecer a la misma categoría o nivel de trabajo (base/isla con base/isla, o aéreo con aéreo)
    const isBothBase = (cornerCab.type === 'base' || cornerCab.type === 'island') && (other.type === 'base' || other.type === 'island');
    const isBothWall = cornerCab.type === 'wall' && other.type === 'wall';
    if (!isBothBase && !isBothWall) continue;

    // Altura Y similar (superposición vertical)
    if (Math.abs(other.position[1] - cornerCab.position[1]) > 35) continue;

    // Orientación perpendicular (diferencia angular ~90°)
    const rotDiff = Math.abs(Math.sin(cRot - (other.rotation || 0)));
    if (rotDiff < 0.7) continue;

    // Transformación precisa a coordenadas locales del mueble esquinero (inversa de R_y de Three.js)
    // Three.js: X_w = X_c + x*cos + z*sin, Z_w = Z_c - x*sin + z*cos
    // Inversa: xLocal = dX*cos - dZ*sin, zLocal = dX*sin + dZ*cos
    const dX = other.position[0] - cornerCab.position[0];
    const dZ = other.position[2] - cornerCab.position[2];
    const xLocal = dX * cos - dZ * sin;
    const zLocal = dX * sin + dZ * cos;

    // El mueble perpendicular debe situarse en el lado de la zona ciega (+X si isRight, -X si !isRight)
    if (isRight && xLocal < -5) continue;
    if (!isRight && xLocal > 5) continue;

    // Debe extenderse hacia el frente del mueble esquinero (zLocal > -10)
    if (zLocal < -10) continue;

    // Distancia al vértice de encuentro de la esquina ciega (considerando ala retorno de escuadra en L)
    const { returnCm } = getCornerFillerDims(cornerCab as any);
    const blindCornerX = isRight ? cornerCab.width / 2 : -cornerCab.width / 2;
    const blindCornerZ = cornerCab.depth / 2 + returnCm;
    const distToBlindMeeting = Math.hypot(xLocal - blindCornerX, zLocal - blindCornerZ);

    const maxReach = (cornerCab.depth + other.width + other.depth) / 2 + returnCm + 35;
    if (distToBlindMeeting < maxReach && distToBlindMeeting < minDistance) {
      minDistance = distToBlindMeeting;
      bestCandidate = other;
    }
  }

  return bestCandidate;
}

/**
 * Detecta si un mueble dado es perpendicular y está adosado a la zona ciega de algún esquinero ciego.
 */
export function findCornerCabinetForPerpendicular(
  cab: {
    id?: string;
    type?: string;
    variant?: string;
    width: number;
    depth: number;
    height: number;
    position: [number, number, number];
    rotation?: number;
    cornerFillerFront?: number;
    cornerFillerReturn?: number;
  },
  allCabinets: any[]
): any | null {
  for (const other of allCabinets) {
    if (other.id === cab.id) continue;
    const isCorner = other.variant?.startsWith('corner_blind') || 
                     other.variant === 'corner_blind' ||
                     other.variant?.startsWith('wall_corner_blind');
    if (!isCorner) continue;

    const matchedPerp = findPerpendicularCabinetForCorner(other, allCabinets);
    if (matchedPerp && matchedPerp.id === cab.id) {
      return other;
    }
  }
  return null;
}

/**
 * Reajusta automáticamente los muebles apoyados en un muro cuando se activa, modifica, mueve
 * o quita un revestimiento volumétrico (ej. ripado/micro ripado) en el menú Deco.
 */
export function adjustCabinetsForWallDecoration(
  cabinets: CabinetType[],
  walls: any[],
  roomPoly: [number, number][] = [],
  architecturalElements: ArchitecturalElement[] = [],
  prevWallDecorations?: Record<string, WallDecorationItem>,
  nextWallDecorations?: Record<string, WallDecorationItem>,
  adminTextures?: CustomTextureLike[]
): CabinetType[] {
  if (!cabinets || cabinets.length === 0 || !walls || walls.length === 0) {
    return cabinets;
  }

  let anyWallCladdingChanged = false;
  for (const w of walls) {
    const prevSpan = getWallCladdingSpan(w, prevWallDecorations, roomPoly, adminTextures);
    const nextSpan = getWallCladdingSpan(w, nextWallDecorations, roomPoly, adminTextures);
    const same =
      (!prevSpan && !nextSpan) ||
      (prevSpan &&
        nextSpan &&
        Math.abs(prevSpan.sMin - nextSpan.sMin) < 0.05 &&
        Math.abs(prevSpan.sMax - nextSpan.sMax) < 0.05 &&
        Math.abs(prevSpan.offsetCm - nextSpan.offsetCm) < 0.01);
    if (!same) {
      anyWallCladdingChanged = true;
      break;
    }
  }
  if (!anyWallCladdingChanged) {
    return cabinets;
  }

  const peninsulaWingIds = new Set<string>();
  for (const wing of detectPeninsulaWings(cabinets)) {
    wing.wingCabinetIds.forEach((id) => peninsulaWingIds.add(id));
  }

  return cabinets.map((cab) => {
    if (
      cab.type === 'island' ||
      cab.variant === 'deco_plant' ||
      cab.variant === 'deco_barstool' ||
      peninsulaWingIds.has(cab.id) ||
      (cab.isPeninsulaConnector && cab.peninsulaConnectorMode !== 'corner_blind')
    ) {
      return cab;
    }

    let posX = cab.position[0];
    const posY = cab.position[1];
    let posZ = cab.position[2];
    const rot = cab.rotation || 0;
    const cabSin = Math.sin(rot);
    const cabCos = Math.cos(rot);
    const isCornerL = cab.variant === 'corner_l' || cab.variant === 'base_corner_l';

    const backAxes: Array<{ nx: number; nz: number; halfSupport: number; spanWidth: number }> = [
      { nx: cabSin, nz: cabCos, halfSupport: cab.depth / 2, spanWidth: cab.width },
    ];
    if (isCornerL) {
      backAxes.push({ nx: cabCos, nz: -cabSin, halfSupport: cab.width / 2, spanWidth: cab.depth });
    }

    for (const w of walls) {
      const prevSpan = getWallCladdingSpan(w, prevWallDecorations, roomPoly, adminTextures);
      const nextSpan = getWallCladdingSpan(w, nextWallDecorations, roomPoly, adminTextures);
      if (!prevSpan && !nextSpan) continue;

      const [x1, z1] = w.start;
      const [x2, z2] = w.end;
      const wallLen = Math.hypot(x2 - x1, z2 - z1);
      if (wallLen < 1) continue;

      const uX = (x2 - x1) / wallLen;
      const uZ = (z2 - z1) / wallLen;
      const [nX, nZ] = getWallInwardNormal(x1, z1, x2, z2, roomPoly);
      const wallThick = w.thickness || 20;

      for (const axis of backAxes) {
        if (axis.nx * nX + axis.nz * nZ <= 0.92) continue;

        const sCenter = (posX - x1) * uX + (posZ - z1) * uZ;
        const sMin = sCenter - axis.spanWidth / 2;
        const sMax = sCenter + axis.spanWidth / 2;
        if (sMax < -1 || sMin > wallLen + 1) continue;

        const normDist = (posX - x1) * nX + (posZ - z1) * nZ;
        const bareFlush = wallThick / 2 + axis.halfSupport;
        const prevOffset = getWallCladdingOffsetForSpan(w, sMin, sMax, prevWallDecorations, roomPoly, adminTextures, 1);
        const prevFlush = bareFlush + prevOffset;

        const wasOnWall =
          Math.abs(normDist - prevFlush) <= 2.5 ||
          Math.abs(normDist - bareFlush) <= 2.5;
        if (!wasOnWall) continue;

        const nextOffset = getWallCladdingOffsetForSpan(w, sMin, sMax, nextWallDecorations, roomPoly, adminTextures, 1);
        const targetFlush = bareFlush + nextOffset;
        const delta = targetFlush - normDist;

        if (Math.abs(delta) > 0.02) {
          const candPos: [number, number, number] = [
            Math.round((posX + delta * nX) * 100) / 100,
            posY,
            Math.round((posZ + delta * nZ) * 100) / 100,
          ];
          if (delta < 0) {
            const candBox = getCabinetBox2D({
              position: candPos,
              width: cab.width,
              depth: cab.depth,
              height: cab.height,
              rotation: rot,
              type: cab.type,
            });
            const collidesOther = cabinets.some(
              (other) => other.id !== cab.id && checkOBBCollision(candBox, getCabinetBox2D(other), 0.5).colliding
            );
            if (!collidesOther) {
              posX = candPos[0];
              posZ = candPos[2];
            }
          } else {
            posX = candPos[0];
            posZ = candPos[2];
          }
        }
      }
    }

    const constrained = constrainInsideRoomAndWalls(
      [posX, posY, posZ],
      rot,
      cab.width,
      cab.depth,
      cab.height,
      walls,
      roomPoly,
      architecturalElements,
      nextWallDecorations,
      adminTextures
    );

    if (
      Math.abs(constrained[0] - cab.position[0]) > 0.01 ||
      Math.abs(constrained[2] - cab.position[2]) > 0.01
    ) {
      return {
        ...cab,
        position: [
          Math.round(constrained[0] * 100) / 100,
          cab.position[1],
          Math.round(constrained[2] * 100) / 100,
        ] as [number, number, number],
      };
    }
    return cab;
  });
}
