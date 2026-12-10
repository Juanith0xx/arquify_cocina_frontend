import type { RoomConfig, RoomVertex } from './roomGeometry';

export type CameraMode = 'current_3d' | 'first_person_interior';
export type CeilingLightingMode =
  | 'smooth_clean'
  | 'recessed_downlights'
  | 'island_pendants'
  | 'indirect_led';

export interface InteriorCameraPose {
  id: string;
  label: string;
  pos: [number, number]; // [x, z] en cm
  target: [number, number]; // [x, z] en cm
  eyeHeightCm: number;
  targetHeightCm: number;
  fov: number;
}

export interface CeilingFixtureLayout {
  downlights: Array<[number, number]>; // [x, z] en cm
  pendants: Array<{ x: number; z: number; dropToY: number }>;
  coveLoops: Array<Array<[number, number]>>;
}

export function getEffectiveRoomVertices(roomConfig?: RoomConfig | null): RoomVertex[] {
  if (roomConfig?.vertices && roomConfig.vertices.length >= 3) {
    return roomConfig.vertices;
  }
  return [
    { id: 'v1', x: -250, y: -200 },
    { id: 'v2', x: 250, y: -200 },
    { id: 'v3', x: 250, y: 200 },
    { id: 'v4', x: -250, y: 200 },
  ];
}

export function getRoomBounds(vertices: RoomVertex[]) {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  for (const v of vertices) {
    if (v.x < minX) minX = v.x;
    if (v.x > maxX) maxX = v.x;
    if (v.y < minZ) minZ = v.y;
    if (v.y > maxZ) maxZ = v.y;
  }

  if (!isFinite(minX)) {
    return { minX: -250, maxX: 250, minZ: -200, maxZ: 200, width: 500, depth: 400, centerX: 0, centerZ: 0 };
  }

  return {
    minX,
    maxX,
    minZ,
    maxZ,
    width: Math.max(100, maxX - minX),
    depth: Math.max(100, maxZ - minZ),
    centerX: (minX + maxX) / 2,
    centerZ: (minZ + maxZ) / 2,
  };
}

export function isPointInPolygon(x: number, z: number, vertices: RoomVertex[]): boolean {
  let inside = false;
  for (let i = 0, j = vertices.length - 1; i < vertices.length; j = i++) {
    const xi = vertices[i].x;
    const zi = vertices[i].y;
    const xj = vertices[j].x;
    const zj = vertices[j].y;

    const intersect =
      zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function distancePointToSegment(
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
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (pz - z1) * dz) / lenSq));
  return Math.hypot(px - (x1 + t * dx), pz - (z1 + t * dz));
}

export function minDistanceToRoomEdges(x: number, z: number, vertices: RoomVertex[]): number {
  let minDist = Infinity;
  for (let i = 0; i < vertices.length; i++) {
    const a = vertices[i];
    const b = vertices[(i + 1) % vertices.length];
    const d = distancePointToSegment(x, z, a.x, a.y, b.x, b.y);
    if (d < minDist) minDist = d;
  }
  return minDist;
}

export function isPointClearOfCabinets(
  x: number,
  z: number,
  cabinets: any[],
  marginCm = 42
): boolean {
  for (const cab of cabinets || []) {
    if (!Array.isArray(cab?.position)) continue;
    const cx = Number(cab.position[0]) || 0;
    const cz = Number(cab.position[2]) || 0;
    const rot = Number(cab.rotation) || 0;
    const halfW = (Number(cab.width) || 60) / 2 + marginCm;
    const halfD = (Number(cab.depth) || 60) / 2 + marginCm;

    // Transformar punto al espacio local del mueble
    const dx = x - cx;
    const dz = z - cz;
    const cos = Math.cos(-rot);
    const sin = Math.sin(-rot);
    const localX = dx * cos - dz * sin;
    const localZ = dx * sin + dz * cos;

    if (Math.abs(localX) < halfW && Math.abs(localZ) < halfD) {
      return false;
    }
  }
  return true;
}

export function computeCabinetsFocalPoint(
  cabinets: any[],
  fallbackCenter: [number, number]
): [number, number] {
  const structuralCabs = (cabinets || []).filter(
    (c) => Array.isArray(c?.position) && !String(c?.variant || '').startsWith('deco_plant')
  );
  if (structuralCabs.length === 0) return fallbackCenter;

  let sumX = 0;
  let sumZ = 0;
  let totalW = 0;
  for (const cab of structuralCabs) {
    const w = Math.max(30, Number(cab.width) || 60);
    sumX += (Number(cab.position[0]) || 0) * w;
    sumZ += (Number(cab.position[2]) || 0) * w;
    totalW += w;
  }
  return totalW > 0 ? [sumX / totalW, sumZ / totalW] : fallbackCenter;
}

/**
 * Calcula hasta 4 puntos de cámara en primera persona (altura ojo humano 158 cm)
 * dentro del polígono de la cocina, evitando colisiones con muebles y muros.
 */
export function computeInteriorCameraPresets(
  roomConfig?: RoomConfig | null,
  cabinets: any[] = []
): InteriorCameraPose[] {
  const vertices = getEffectiveRoomVertices(roomConfig);
  const bounds = getRoomBounds(vertices);
  const focal = computeCabinetsFocalPoint(cabinets, [bounds.centerX, bounds.centerZ]);
  const courtyards = (roomConfig?.courtyards || []).filter((p) => Array.isArray(p) && p.length >= 3);

  const isInsideWalkable = (x: number, z: number, wallMargin: number, cabMargin: number) => {
    if (!isPointInPolygon(x, z, vertices)) return false;
    for (const hole of courtyards) {
      if (isPointInPolygon(x, z, hole)) return false;
    }
    if (minDistanceToRoomEdges(x, z, vertices) < wallMargin) return false;
    if (!isPointClearOfCabinets(x, z, cabinets, cabMargin)) return false;
    return true;
  };

  // Muestrear grilla interior para encontrar puntos libres con máxima visibilidad hacia los muebles
  const stepX = Math.max(24, Math.min(45, bounds.width / 10));
  const stepZ = Math.max(24, Math.min(45, bounds.depth / 10));
  const candidates: Array<{ x: number; z: number; dist: number; angle: number; score: number }> = [];

  for (let x = bounds.minX + 25; x <= bounds.maxX - 25; x += stepX) {
    for (let z = bounds.minZ + 25; z <= bounds.maxZ - 25; z += stepZ) {
      if (isInsideWalkable(x, z, 28, 42)) {
        const dist = Math.hypot(x - focal[0], z - focal[1]);
        if (dist < 65) continue;
        const angle = Math.atan2(z - focal[1], x - focal[0]);
        // Preferir distancia cómoda (160 a 360 cm) y buen aire respecto a muros
        const idealDistScore = 1 - Math.min(1, Math.abs(dist - 240) / 260);
        const wallClearance = Math.min(80, minDistanceToRoomEdges(x, z, vertices)) / 80;
        const score = idealDistScore * 0.65 + wallClearance * 0.35 + Math.min(dist, 340) / 800;
        candidates.push({ x, z, dist, angle, score });
      }
    }
  }

  // Relajar margen si la cocina es muy estrecha
  if (candidates.length < 2) {
    for (let x = bounds.minX + 18; x <= bounds.maxX - 18; x += stepX) {
      for (let z = bounds.minZ + 18; z <= bounds.maxZ - 18; z += stepZ) {
        if (isInsideWalkable(x, z, 16, 20)) {
          const dist = Math.hypot(x - focal[0], z - focal[1]);
          if (dist < 40) continue;
          const angle = Math.atan2(z - focal[1], x - focal[0]);
          candidates.push({ x, z, dist, angle, score: dist / 300 });
        }
      }
    }
  }

  candidates.sort((a, b) => b.score - a.score);

  const chosen: Array<{ x: number; z: number; angle: number; dist: number }> = [];
  for (const cand of candidates) {
    if (chosen.length >= 4) break;
    const tooClose = chosen.some((c) => {
      const d = Math.hypot(c.x - cand.x, c.z - cand.z);
      let dAng = Math.abs(c.angle - cand.angle);
      if (dAng > Math.PI) dAng = Math.PI * 2 - dAng;
      return d < 75 || dAng < 0.52;
    });
    if (!tooClose) {
      chosen.push(cand);
    }
  }

  // Fallback garantizado al centro libre del recinto si no hubo candidatos suficientes
  if (chosen.length === 0) {
    const defaultPos: [number, number] = [bounds.centerX, bounds.maxZ - Math.min(60, bounds.depth * 0.25)];
    chosen.push({
      x: defaultPos[0],
      z: defaultPos[1],
      angle: Math.atan2(defaultPos[1] - focal[1], defaultPos[0] - focal[0]),
      dist: Math.hypot(defaultPos[0] - focal[0], defaultPos[1] - focal[1]),
    });
  }

  const labels = [
    'Ángulo 1 · Principal',
    'Ángulo 2 · Diagonal',
    'Ángulo 3 · Lateral',
    'Ángulo 4 · Profundidad',
  ];

  const wallHeight = Number(roomConfig?.wallHeight) || 250;
  const eyeHeightCm = Math.min(158, Math.max(135, wallHeight - 65));
  const targetHeightCm = Math.min(132, eyeHeightCm - 20);

  return chosen.map((pt, idx) => ({
    id: `preset_${idx + 1}`,
    label: labels[idx] || `Ángulo ${idx + 1}`,
    pos: [Math.round(pt.x), Math.round(pt.z)],
    target: [Math.round(focal[0]), Math.round(focal[1])],
    eyeHeightCm,
    targetHeightCm,
    fov: 54,
  }));
}

/**
 * Retrocede la posición de cámara detrás de su línea de visión (para espacios estrechos
 * con muro trasero oculto temporalmente durante la captura).
 */
export function applyRearWallPullBack(
  pose: InteriorCameraPose,
  pullBackCm = 65
): [number, number] {
  const dx = pose.pos[0] - pose.target[0];
  const dz = pose.pos[1] - pose.target[1];
  const len = Math.hypot(dx, dz);
  if (len < 1) return pose.pos;
  return [pose.pos[0] + (dx / len) * pullBackCm, pose.pos[1] + (dz / len) * pullBackCm];
}

/**
 * Calcula posiciones arquitectónicas coherentes para focos empotrados,
 * colgantes sobre isla y foseado LED perimetral en el techo temporal.
 */
export function computeCeilingFixtures(
  roomConfig: RoomConfig | null | undefined,
  cabinets: any[],
  ceilingHeightCm: number,
  mode: CeilingLightingMode
): CeilingFixtureLayout {
  const vertices = getEffectiveRoomVertices(roomConfig);
  const bounds = getRoomBounds(vertices);
  const courtyards = (roomConfig?.courtyards || []).filter((p) => Array.isArray(p) && p.length >= 3);

  const result: CeilingFixtureLayout = {
    downlights: [],
    pendants: [],
    coveLoops: [],
  };

  if (mode === 'smooth_clean') {
    return result;
  }

  // 1. Foseado LED perimetral (loop contraído hacia adentro ~12 cm)
  if (mode === 'indirect_led') {
    const insetLoop: Array<[number, number]> = vertices.map((v) => {
      const dx = bounds.centerX - v.x;
      const dz = bounds.centerZ - v.y;
      const len = Math.hypot(dx, dz) || 1;
      const shift = Math.min(14, len * 0.12);
      return [v.x + (dx / len) * shift, v.y + (dz / len) * shift];
    });
    if (insetLoop.length >= 3) {
      result.coveLoops.push(insetLoop);
    }
    return result;
  }

  // 2. Colgantes centrados sobre la isla (si aplica)
  const islandCabs = (cabinets || []).filter(
    (c) => c?.type === 'island' && Array.isArray(c?.position)
  );
  if (mode === 'island_pendants' && islandCabs.length > 0) {
    let minIX = Infinity;
    let maxIX = -Infinity;
    let minIZ = Infinity;
    let maxIZ = -Infinity;
    let maxTopY = 88;

    for (const c of islandCabs) {
      const cx = Number(c.position[0]) || 0;
      const cz = Number(c.position[2]) || 0;
      const rot = Number(c.rotation) || 0;
      const w = Number(c.width) || 60;
      const d = Number(c.depth) || 60;
      const cos = Math.abs(Math.cos(rot));
      const sin = Math.abs(Math.sin(rot));
      const halfSpanX = (w * cos + d * sin) / 2;
      const halfSpanZ = (w * sin + d * cos) / 2;
      minIX = Math.min(minIX, cx - halfSpanX);
      maxIX = Math.max(maxIX, cx + halfSpanX);
      minIZ = Math.min(minIZ, cz - halfSpanZ);
      maxIZ = Math.max(maxIZ, cz + halfSpanZ);
      maxTopY = Math.max(maxTopY, (Number(c.height) || 85) + 3);
    }

    const spanX = maxIX - minIX;
    const spanZ = maxIZ - minIZ;
    const centerIX = (minIX + maxIX) / 2;
    const centerIZ = (minIZ + maxIZ) / 2;
    const majorSpan = Math.max(spanX, spanZ);
    const pendantCount = majorSpan >= 175 ? 3 : majorSpan >= 95 ? 2 : 1;
    const dropToY = Math.min(ceilingHeightCm - 35, maxTopY + 80);

    for (let i = 0; i < pendantCount; i++) {
      const t = pendantCount === 1 ? 0.5 : (i + 0.5) / pendantCount;
      const px = spanX >= spanZ ? minIX + spanX * t : centerIX;
      const pz = spanX >= spanZ ? centerIZ : minIZ + spanZ * t;
      result.pendants.push({ x: px, z: pz, dropToY });
    }
  }

  // 3. Grilla arquitectónica de focos empotrados (downlights)
  if (mode === 'recessed_downlights' || mode === 'island_pendants') {
    const marginWall = 62;
    const usableW = Math.max(0, bounds.width - marginWall * 2);
    const usableD = Math.max(0, bounds.depth - marginWall * 2);

    const cols = Math.max(1, Math.min(4, Math.round(usableW / 130) + 1));
    const rows = Math.max(1, Math.min(4, Math.round(usableD / 130) + 1));

    // Evitar poner focos justo encima de torres altas (> ceilingHeight - 30) o sobre colgantes
    const tallCabs = (cabinets || []).filter(
      (c) => (Number(c?.height) || 0) >= ceilingHeightCm - 45
    );

    for (let r = 0; r < rows; r++) {
      const tz = rows === 1 ? 0.5 : r / (rows - 1);
      const z = bounds.minZ + marginWall + usableD * tz;
      for (let c = 0; c < cols; c++) {
        const tx = cols === 1 ? 0.5 : c / (cols - 1);
        const x = bounds.minX + marginWall + usableW * tx;

        if (!isPointInPolygon(x, z, vertices)) continue;
        if (courtyards.some((h) => isPointInPolygon(x, z, h))) continue;
        if (minDistanceToRoomEdges(x, z, vertices) < 48) continue;
        if (!isPointClearOfCabinets(x, z, tallCabs, 18)) continue;
        if (result.pendants.some((p) => Math.hypot(p.x - x, p.z - z) < 55)) continue;

        result.downlights.push([x, z]);
      }
    }
  }

  return result;
}
