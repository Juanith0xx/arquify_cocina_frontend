import React, { useMemo, useEffect } from 'react';
import * as THREE from 'three';
import { Line, Text, Billboard } from '@react-three/drei';
import { CabinetType, useKitchenStore } from '../../store/kitchenStore';
import { useStore } from '../../store';

export interface CabinetRun {
  id: string;
  cabinets: CabinetType[];
  totalWidth: number;
  maxHeight: number;
  maxDepth: number;
  rotation: number;
  center: [number, number, number];
}

export function calculateCabinetRuns(cabinets: CabinetType[]): CabinetRun[] {
  if (!cabinets || cabinets.length < 2) return [];

  const getFlanks = (cab: CabinetType) => {
    const rot = cab.rotation || 0;
    const cos = Math.cos(rot);
    const sin = Math.sin(rot);
    // Vector along width
    const uX: [number, number] = [cos, sin];
    const left: [number, number] = [
      cab.position[0] - (cab.width / 2) * uX[0],
      cab.position[2] - (cab.width / 2) * uX[1],
    ];
    const right: [number, number] = [
      cab.position[0] + (cab.width / 2) * uX[0],
      cab.position[2] + (cab.width / 2) * uX[1],
    ];
    return { left, right, uX, rot };
  };

  const dist = (p1: [number, number], p2: [number, number]) => Math.hypot(p1[0] - p2[0], p1[1] - p2[1]);

  const visited = new Set<string>();
  const runs: CabinetRun[] = [];

  for (const cab of cabinets) {
    if (visited.has(cab.id)) continue;

    const isFloorCab = cab.type !== 'wall';

    // Find all connected cabinets in this collinear line
    const component: CabinetType[] = [];
    const queue: CabinetType[] = [cab];
    visited.add(cab.id);

    while (queue.length > 0) {
      const current = queue.shift()!;
      component.push(current);

      const curFlanks = getFlanks(current);

      for (const other of cabinets) {
        if (visited.has(other.id)) continue;
        const otherIsFloor = other.type !== 'wall';
        // Check tier: floor cabinets together (base, tall, island), wall cabinets together
        if (isFloorCab !== otherIsFloor) continue;

        // Same or opposite collinear angle
        const rotDiff = Math.abs((other.rotation || 0) - (current.rotation || 0)) % Math.PI;
        if (rotDiff > 0.1 && Math.abs(rotDiff - Math.PI) > 0.1) continue;

        const otherFlanks = getFlanks(other);
        const isTouching =
          dist(curFlanks.right, otherFlanks.left) < 6 ||
          dist(curFlanks.left, otherFlanks.right) < 6 ||
          dist(curFlanks.right, otherFlanks.right) < 6 ||
          dist(curFlanks.left, otherFlanks.left) < 6;

        if (isTouching) {
          visited.add(other.id);
          queue.push(other);
        }
      }
    }

    // Only create a run dimension when there are 2 or more cabinets side by side
    if (component.length >= 2) {
      // Sort the component along the main axis direction
      const baseRot = component[0].rotation || 0;
      const cos = Math.cos(baseRot);
      const sin = Math.sin(baseRot);

      // Project each cabinet position onto the line
      component.sort((a, b) => {
        const projA = a.position[0] * cos + a.position[2] * sin;
        const projB = b.position[0] * cos + b.position[2] * sin;
        return projA - projB;
      });

      const totalWidth = component.reduce((sum, c) => sum + c.width, 0);
      const maxHeight = Math.max(...component.map((c) => c.height));
      const maxDepth = Math.max(...component.map((c) => c.depth));

      // Calculate center of the run in world coordinates
      const first = component[0];
      const last = component[component.length - 1];
      const firstFlanks = getFlanks(first);
      const lastFlanks = getFlanks(last);

      // Choose extreme points
      const startPt: [number, number] = firstFlanks.left;
      const endPt: [number, number] = lastFlanks.right;

      const centerX = (startPt[0] + endPt[0]) / 2;
      const centerZ = (startPt[1] + endPt[1]) / 2;
      const centerY = isFloorCab ? 0 : first.position[1] - first.height / 2;

      runs.push({
        id: component.map((c) => c.id).join('-'),
        cabinets: component,
        totalWidth,
        maxHeight,
        maxDepth,
        rotation: baseRot,
        center: [centerX, centerY, centerZ],
      });
    }
  }

  return runs;
}

// ============================================================================
// SISTEMA VISUAL MODERNO DE COTAS 3D (ARQUIFY CAD/BIM · ISO/DIN)
// ============================================================================

export function formatDimCm(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  return Math.abs(rounded - Math.round(rounded)) < 0.05
    ? `${Math.round(rounded)} cm`
    : `${Number(rounded.toFixed(1))} cm`;
}

export interface KitchenDimensionPillProps {
  position?: [number, number, number];
  text: string;
  textColor?: string;
  borderColor?: string;
  bgColor?: string;
  bgOpacity?: number;
  accentDotColor?: string;
  fontSize?: number;
  paddingX?: number;
  paddingY?: number;
  renderOrder?: number;
}

export function KitchenDimensionPill({
  position = [0, 0, 0],
  text,
  textColor = '#0f172a',
  borderColor = '#cbd5e1',
  bgColor = '#ffffff',
  bgOpacity = 0.94,
  accentDotColor,
  fontSize = 4.6,
  paddingX = 4.2,
  paddingY = 2.1,
  renderOrder = 1002,
}: KitchenDimensionPillProps) {
  const hasDot = Boolean(accentDotColor);
  const dotSpace = hasDot ? fontSize * 0.95 : 0;
  const pillW = Math.max(fontSize * 3.4, text.length * fontSize * 0.56 + paddingX * 2 + dotSpace);
  const pillH = fontSize + paddingY * 2;
  const radius = Math.min(pillH * 0.44, pillW * 0.25);

  const { geometry, borderPoints } = useMemo(() => {
    const hw = pillW / 2;
    const hh = pillH / 2;
    const r = radius;
    const shape = new THREE.Shape();
    shape.moveTo(-hw + r, -hh);
    shape.lineTo(hw - r, -hh);
    shape.quadraticCurveTo(hw, -hh, hw, -hh + r);
    shape.lineTo(hw, hh - r);
    shape.quadraticCurveTo(hw, hh, hw - r, hh);
    shape.lineTo(-hw + r, hh);
    shape.quadraticCurveTo(-hw, hh, -hw, hh - r);
    shape.lineTo(-hw, -hh + r);
    shape.quadraticCurveTo(-hw, -hh, -hw + r, -hh);

    const geom = new THREE.ShapeGeometry(shape, 6);
    const pts2d = shape.getPoints(6);
    const pts3d: Array<[number, number, number]> = pts2d.map((p) => [p.x, p.y, 0.01]);
    if (pts3d.length > 0) {
      pts3d.push(pts3d[0]);
    }
    return { geometry: geom, borderPoints: pts3d };
  }, [pillW, pillH, radius]);

  useEffect(() => {
    return () => {
      geometry.dispose();
    };
  }, [geometry]);

  return (
    <Billboard position={position} follow={true} lockX={false} lockY={false} lockZ={false}>
      <mesh geometry={geometry} position={[0, 0, -0.02]} renderOrder={renderOrder}>
        <meshBasicMaterial
          color={bgColor}
          transparent
          opacity={bgOpacity}
          depthTest={false}
          toneMapped={false}
        />
      </mesh>
      <Line
        points={borderPoints}
        color={borderColor}
        lineWidth={1.15}
        depthTest={false}
        renderOrder={renderOrder + 1}
      />
      {hasDot && (
        <mesh
          position={[-pillW / 2 + paddingX + fontSize * 0.22, 0, 0.03]}
          renderOrder={renderOrder + 1}
        >
          <circleGeometry args={[fontSize * 0.22, 16]} />
          <meshBasicMaterial color={accentDotColor} depthTest={false} toneMapped={false} />
        </mesh>
      )}
      <Text
        position={[hasDot ? fontSize * 0.42 : 0, 0, 0.04]}
        fontSize={fontSize}
        color={textColor}
        anchorX="center"
        anchorY="middle"
        fontWeight="bold"
        material-depthTest={false}
        material-toneMapped={false}
        renderOrder={renderOrder + 2}
      >
        {text}
      </Text>
    </Billboard>
  );
}

export interface KitchenDimensionLineProps {
  start: [number, number, number];
  end: [number, number, number];
  label: string;
  color?: string;
  textColor?: string;
  borderColor?: string;
  accentDotColor?: string;
  fontSize?: number;
  lineWidth?: number;
  tickSize?: number;
  tickDirection?: 'x' | 'y' | 'z' | 'auto';
  textOffset?: [number, number, number];
  extensionStart?: [number, number, number];
  extensionEnd?: [number, number, number];
  dashed?: boolean;
  renderOrder?: number;
}

export function KitchenDimensionLine({
  start,
  end,
  label,
  color = '#ea580c',
  textColor = '#0f172a',
  borderColor = '#cbd5e1',
  accentDotColor,
  fontSize = 4.4,
  lineWidth = 1.45,
  tickSize = 2.0,
  tickDirection = 'auto',
  textOffset = [0, 2.8, 0],
  extensionStart,
  extensionEnd,
  dashed = false,
  renderOrder = 1000,
}: KitchenDimensionLineProps) {
  const dx = end[0] - start[0];
  const dy = end[1] - start[1];
  const dz = end[2] - start[2];

  const midX = (start[0] + end[0]) / 2 + textOffset[0];
  const midY = (start[1] + end[1]) / 2 + textOffset[1];
  const midZ = (start[2] + end[2]) / 2 + textOffset[2];

  let tDir = tickDirection;
  if (tDir === 'auto') {
    if (Math.abs(dy) >= Math.abs(dx) && Math.abs(dy) >= Math.abs(dz)) {
      tDir = 'x';
    } else if (Math.abs(dz) > Math.abs(dx)) {
      tDir = 'z';
    } else {
      tDir = 'y';
    }
  }

  const getTickPoints = (
    c: [number, number, number]
  ): [[number, number, number], [number, number, number]] => {
    if (tDir === 'x') {
      return [
        [c[0] - tickSize * 0.75, c[1] - tickSize * 0.75, c[2]],
        [c[0] + tickSize * 0.75, c[1] + tickSize * 0.75, c[2]],
      ];
    }
    if (tDir === 'z') {
      return [
        [c[0], c[1] - tickSize * 0.75, c[2] - tickSize * 0.75],
        [c[0], c[1] + tickSize * 0.75, c[2] + tickSize * 0.75],
      ];
    }
    return [
      [c[0] - tickSize * 0.65, c[1] - tickSize * 0.85, c[2]],
      [c[0] + tickSize * 0.65, c[1] + tickSize * 0.85, c[2]],
    ];
  };

  const startTick = getTickPoints(start);
  const endTick = getTickPoints(end);

  return (
    <group renderOrder={renderOrder}>
      <Line
        points={[start, end]}
        color={color}
        lineWidth={lineWidth}
        dashed={dashed}
        dashScale={1.2}
        depthTest={false}
        renderOrder={renderOrder}
      />
      <Line points={startTick} color={color} lineWidth={lineWidth * 1.05} depthTest={false} renderOrder={renderOrder} />
      <Line points={endTick} color={color} lineWidth={lineWidth * 1.05} depthTest={false} renderOrder={renderOrder} />

      {extensionStart && (
        <Line
          points={[extensionStart, start]}
          color={color}
          lineWidth={0.9}
          transparent
          opacity={0.48}
          dashed
          dashScale={1.5}
          depthTest={false}
          renderOrder={renderOrder - 1}
        />
      )}
      {extensionEnd && (
        <Line
          points={[extensionEnd, end]}
          color={color}
          lineWidth={0.9}
          transparent
          opacity={0.48}
          dashed
          dashScale={1.5}
          depthTest={false}
          renderOrder={renderOrder - 1}
        />
      )}

      <KitchenDimensionPill
        position={[midX, midY, midZ]}
        text={label}
        textColor={textColor}
        borderColor={borderColor}
        accentDotColor={accentDotColor ?? color}
        fontSize={fontSize}
        renderOrder={renderOrder + 2}
      />
    </group>
  );
}

// ============================================================================
// TOTALES POR VOLUMEN / GRUPO DE MUEBLES (BASE, TORRES, AÉREOS, ISLA, NAVE)
// ============================================================================

type RunCategory = 'base' | 'tall' | 'wall' | 'island' | 'closet' | 'nave';

interface CategorizedDimensionRun {
  id: string;
  category: RunCategory;
  cabinets: CabinetType[];
  totalWidth: number;
  maxTopY: number;
  leftTopY: number;
  rightTopY: number;
  maxDepth: number;
  rotation: number;
  centerXZ: [number, number];
}

const CATEGORY_STYLE: Record<
  RunCategory,
  { label: string; lineColor: string; borderColor: string; dotColor: string; textColor: string }
> = {
  base: {
    label: 'Base',
    lineColor: '#ea580c',
    borderColor: '#fdba74',
    dotColor: '#f97316',
    textColor: '#0f172a',
  },
  tall: {
    label: 'Torres',
    lineColor: '#c2410c',
    borderColor: '#fed7aa',
    dotColor: '#ea580c',
    textColor: '#0f172a',
  },
  wall: {
    label: 'Aéreos',
    lineColor: '#0284c7',
    borderColor: '#bae6fd',
    dotColor: '#0284c7',
    textColor: '#0f172a',
  },
  island: {
    label: 'Isla',
    lineColor: '#0f766e',
    borderColor: '#99f6e4',
    dotColor: '#0d9488',
    textColor: '#0f172a',
  },
  closet: {
    label: 'Clóset',
    lineColor: '#475569',
    borderColor: '#cbd5e1',
    dotColor: '#64748b',
    textColor: '#0f172a',
  },
  nave: {
    label: 'Total Nave',
    lineColor: '#475569',
    borderColor: '#cbd5e1',
    dotColor: '#334155',
    textColor: '#1e293b',
  },
};

function normalizeAngleDiff(a: number, b: number): number {
  let diff = (a - b) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return Math.abs(diff);
}

function getWorldFlanksThreeJS(cab: CabinetType) {
  const rot = Number(cab.rotation) || 0;
  const cos = Math.cos(rot);
  const sin = Math.sin(rot);
  // Three.js Y-rotation maps local +X to world (cos, -sin)
  const uX: [number, number] = [cos, -sin];
  const cx = cab.position[0];
  const cz = cab.position[2];
  const halfW = cab.width / 2;
  const left: [number, number] = [cx - halfW * uX[0], cz - halfW * uX[1]];
  const right: [number, number] = [cx + halfW * uX[0], cz + halfW * uX[1]];
  return { left, right, uX, rot };
}

function buildRunFromComponent(
  component: CabinetType[],
  category: RunCategory
): CategorizedDimensionRun {
  const baseRot = Number(component[0].rotation) || 0;
  const cos = Math.cos(baseRot);
  const sin = Math.sin(baseRot);
  const uX: [number, number] = [cos, -sin];

  const sorted = [...component].sort((a, b) => {
    const projA = a.position[0] * uX[0] + a.position[2] * uX[1];
    const projB = b.position[0] * uX[0] + b.position[2] * uX[1];
    return projA - projB;
  });

  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  const firstFlanks = getWorldFlanksThreeJS(first);
  const lastFlanks = getWorldFlanksThreeJS(last);

  const startPt = firstFlanks.left;
  const endPt = lastFlanks.right;
  const centerX = (startPt[0] + endPt[0]) / 2;
  const centerZ = (startPt[1] + endPt[1]) / 2;

  const spanDist = Math.hypot(endPt[0] - startPt[0], endPt[1] - startPt[1]);
  const sumWidths = sorted.reduce((acc, c) => acc + c.width, 0);
  const totalWidth = Math.abs(spanDist - sumWidths) < 8 ? sumWidths : spanDist;

  const getTopY = (c: CabinetType) => c.position[1] + c.height / 2;
  const maxTopY = Math.max(...sorted.map(getTopY));
  const leftTopY = getTopY(first);
  const rightTopY = getTopY(last);
  const maxDepth = Math.max(...sorted.map((c) => c.depth));

  return {
    id: `${category}-${sorted.map((c) => c.id).join('-')}`,
    category,
    cabinets: sorted,
    totalWidth,
    maxTopY,
    leftTopY,
    rightTopY,
    maxDepth,
    rotation: baseRot,
    centerXZ: [centerX, centerZ],
  };
}

function calculateCategorizedDimensionRuns(cabinets: CabinetType[]): {
  categoryRuns: CategorizedDimensionRun[];
  naveRuns: CategorizedDimensionRun[];
} {
  const furniture = cabinets.filter(
    (c) => c.type !== 'decoration' && !c.variant?.startsWith('deco_')
  );
  if (furniture.length === 0) return { categoryRuns: [], naveRuns: [] };

  const dist2D = (p1: [number, number], p2: [number, number]) =>
    Math.hypot(p1[0] - p2[0], p1[1] - p2[1]);

  const areCollinearTouching = (a: CabinetType, b: CabinetType) => {
    const fA = getWorldFlanksThreeJS(a);
    const fB = getWorldFlanksThreeJS(b);
    if (normalizeAngleDiff(fA.rot, fB.rot) > 0.15) return false;
    return dist2D(fA.right, fB.left) < 8 || dist2D(fA.left, fB.right) < 8;
  };

  // 1. Group strictly by furniture category (base, tall, wall, island, closet)
  const visitedCat = new Set<string>();
  const categoryRuns: CategorizedDimensionRun[] = [];

  for (const cab of furniture) {
    if (visitedCat.has(cab.id)) continue;
    const cat = cab.type as RunCategory;
    const component: CabinetType[] = [];
    const queue: CabinetType[] = [cab];
    visitedCat.add(cab.id);

    while (queue.length > 0) {
      const current = queue.shift()!;
      component.push(current);

      for (const other of furniture) {
        if (visitedCat.has(other.id)) continue;
        if (other.type !== current.type) continue;
        if (areCollinearTouching(current, other)) {
          visitedCat.add(other.id);
          queue.push(other);
        }
      }
    }

    categoryRuns.push(buildRunFromComponent(component, cat));
  }

  // 2. Detect combined floor naves where Torres + Base touch collinearly on the same wall
  const floorWallCabs = furniture.filter((c) => c.type === 'base' || c.type === 'tall');
  const visitedNave = new Set<string>();
  const naveRuns: CategorizedDimensionRun[] = [];

  for (const cab of floorWallCabs) {
    if (visitedNave.has(cab.id)) continue;
    const component: CabinetType[] = [];
    const queue: CabinetType[] = [cab];
    visitedNave.add(cab.id);

    while (queue.length > 0) {
      const current = queue.shift()!;
      component.push(current);

      for (const other of floorWallCabs) {
        if (visitedNave.has(other.id)) continue;
        if (areCollinearTouching(current, other)) {
          visitedNave.add(other.id);
          queue.push(other);
        }
      }
    }

    const hasBase = component.some((c) => c.type === 'base');
    const hasTall = component.some((c) => c.type === 'tall');
    if (hasBase && hasTall) {
      naveRuns.push(buildRunFromComponent(component, 'nave'));
    }
  }

  return { categoryRuns, naveRuns };
}

export function KitchenRunDimensions() {
  const cabinets = useKitchenStore((state) => state.cabinets);
  const toolMode = useKitchenStore((state) => state.toolMode);
  const activeCabinetId = useKitchenStore((state) => state.activeCabinetId);
  const showDimensions = useStore((state) => state.showDimensions);
  const dimensionLevel = useStore((state) => state.dimensionLevel);

  // Mostrar totales por volumen únicamente en los criterios que corresponden:
  // Nivel 1: Totales por Grupo | Nivel 2: Módulos + Totales | Nivel 6: Vista Completa
  const isEnabled =
    showDimensions && (dimensionLevel === 1 || dimensionLevel === 2 || dimensionLevel === 6);

  const { categoryRuns, naveRuns } = useMemo(() => {
    if (!isEnabled) return { categoryRuns: [], naveRuns: [] };
    const validCabinets = cabinets.filter(
      (c) => !(toolMode === 'move_active' && c.id === activeCabinetId)
    );
    return calculateCategorizedDimensionRuns(validCabinets);
  }, [isEnabled, cabinets, toolMode, activeCabinetId]);

  if (!isEnabled || (categoryRuns.length === 0 && naveRuns.length === 0)) return null;

  // En Niveles 2 y 6 los módulos muestran su ancho en 1ª línea (+5 cm), por lo que
  // escalonamos el total por grupo en 2ª línea (+19 cm) para evitar solapamientos.
  const isStepped = dimensionLevel === 2 || dimensionLevel === 6;
  const categoryOffset = isStepped ? 19 : 10;
  const naveOffset = isStepped ? 34 : 24;

  // En Nivel 1 mostramos todos los volúmenes (incluso de 1 módulo: ej. 1 isla o 1 torre).
  // En Niveles 2 y 6 filtramos grupos de 1 solo módulo para no duplicar la cota de ancho individual.
  const visibleCategoryRuns =
    dimensionLevel === 1
      ? categoryRuns
      : categoryRuns.filter((run) => run.cabinets.length >= 2);

  return (
    <group name="kitchenRunDimensions" renderOrder={1000}>
      {visibleCategoryRuns.map((run) => {
        const style = CATEGORY_STYLE[run.category];
        const topY = run.maxTopY + categoryOffset;
        const frontZ = run.maxDepth / 2;

        return (
          <group
            key={`run-dim-${run.id}`}
            position={[run.centerXZ[0], 0, run.centerXZ[1]]}
            rotation={[0, run.rotation, 0]}
            renderOrder={1000}
          >
            <KitchenDimensionLine
              start={[-run.totalWidth / 2, topY, frontZ]}
              end={[run.totalWidth / 2, topY, frontZ]}
              extensionStart={[-run.totalWidth / 2, run.leftTopY + 1.5, frontZ]}
              extensionEnd={[run.totalWidth / 2, run.rightTopY + 1.5, frontZ]}
              label={`${style.label} · ${formatDimCm(run.totalWidth)}`}
              color={style.lineColor}
              textColor={style.textColor}
              borderColor={style.borderColor}
              accentDotColor={style.dotColor}
              fontSize={5.1}
              lineWidth={1.7}
              tickSize={2.2}
              textOffset={[0, 3.2, 0]}
              renderOrder={1004}
            />
          </group>
        );
      })}

      {/* Cota superior de Nave Completa cuando conviven Torres + Bases contiguas */}
      {naveRuns.map((run) => {
        const style = CATEGORY_STYLE.nave;
        const topY = run.maxTopY + naveOffset;
        const frontZ = run.maxDepth / 2;

        return (
          <group
            key={`nave-dim-${run.id}`}
            position={[run.centerXZ[0], 0, run.centerXZ[1]]}
            rotation={[0, run.rotation, 0]}
            renderOrder={1000}
          >
            <KitchenDimensionLine
              start={[-run.totalWidth / 2, topY, frontZ]}
              end={[run.totalWidth / 2, topY, frontZ]}
              extensionStart={[-run.totalWidth / 2, run.leftTopY + 2, frontZ]}
              extensionEnd={[run.totalWidth / 2, run.rightTopY + 2, frontZ]}
              label={`${style.label} · ${formatDimCm(run.totalWidth)}`}
              color={style.lineColor}
              textColor={style.textColor}
              borderColor={style.borderColor}
              accentDotColor={style.dotColor}
              fontSize={4.8}
              lineWidth={1.35}
              tickSize={2.0}
              textOffset={[0, 3.0, 0]}
              renderOrder={1006}
            />
          </group>
        );
      })}
    </group>
  );
}
