import React, { useMemo, useEffect } from 'react';
import * as THREE from 'three';
import { useKitchenStore } from '../../store/kitchenStore';
import { analyzeRoomWalls, calculatePolygonArea } from '../../utils/roomGeometry';
import { FLOOR_TYPE_OPTIONS, generateFloorCanvasTexture } from '../../utils/kitchenMaterials';
import { getWallInwardNormal } from '../../utils/kitchenCollision';
import { Text, Line } from '@react-three/drei';

function formatDimCm2D(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  return Math.abs(rounded - Math.round(rounded)) < 0.05
    ? `${Math.round(rounded)} cm`
    : `${Number(rounded.toFixed(1))} cm`;
}

function getPill2DSize(
  text: string,
  fontSize: number,
  paddingX: number,
  paddingY: number,
  hasDot: boolean
) {
  const dotSpace = hasDot ? fontSize * 0.95 : 0;
  const width = Math.max(fontSize * 3.6, text.length * fontSize * 0.58 + paddingX * 2 + dotSpace);
  const height = fontSize + paddingY * 2;
  return { width, height };
}

function createRoundedRectGeometry(width: number, height: number, radius: number) {
  const hw = width / 2;
  const hh = height / 2;
  const r = Math.min(radius, hw, hh);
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

  const geometry = new THREE.ShapeGeometry(shape, 8);
  const pts2d = shape.getPoints(8);
  const borderPoints: Array<[number, number, number]> = pts2d.map((p) => [p.x, p.y, 0.04]);
  if (borderPoints.length > 0) {
    borderPoints.push(borderPoints[0]);
  }
  return { geometry, borderPoints };
}

interface FlatDimensionPill2DProps {
  position: [number, number, number];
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

function FlatDimensionPill2D({
  position,
  text,
  textColor = '#0f172a',
  borderColor = '#cbd5e1',
  bgColor = '#ffffff',
  bgOpacity = 0.96,
  accentDotColor,
  fontSize = 10,
  paddingX = 8,
  paddingY = 4.2,
  renderOrder = 1001,
}: FlatDimensionPill2DProps) {
  const hasDot = Boolean(accentDotColor);
  const { width: pillW, height: pillH } = getPill2DSize(text, fontSize, paddingX, paddingY, hasDot);
  const radius = Math.min(pillH * 0.45, pillW * 0.25);

  const { geometry, borderPoints } = useMemo(
    () => createRoundedRectGeometry(pillW, pillH, radius),
    [pillW, pillH, radius]
  );

  useEffect(() => {
    return () => {
      geometry.dispose();
    };
  }, [geometry]);

  return (
    <group position={position} rotation={[-Math.PI / 2, 0, 0]} renderOrder={renderOrder}>
      <mesh geometry={geometry} position={[0, 0, 0]} renderOrder={renderOrder}>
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
        lineWidth={1.3}
        depthTest={false}
        renderOrder={renderOrder + 1}
        material-toneMapped={false}
      />
      {hasDot && (
        <mesh
          position={[-pillW / 2 + paddingX + fontSize * 0.24, 0, 0.08]}
          renderOrder={renderOrder + 1}
        >
          <circleGeometry args={[fontSize * 0.24, 16]} />
          <meshBasicMaterial color={accentDotColor} depthTest={false} toneMapped={false} />
        </mesh>
      )}
      <Text
        position={[hasDot ? fontSize * 0.42 : 0, 0, 0.12]}
        fontSize={fontSize}
        color={textColor}
        anchorX="center"
        anchorY="middle"
        fontWeight="bold"
        material-toneMapped={false}
        material-depthTest={false}
        renderOrder={renderOrder + 2}
      >
        {text}
      </Text>
    </group>
  );
}

function NorthCompass2D({ position }: { position: [number, number, number] }) {
  const { northArrowGeom, southArrowGeom, circleBorderPts, innerRingPts, labelPillGeom, labelBorderPts } =
    useMemo(() => {
      const northShape = new THREE.Shape();
      northShape.moveTo(0, 15.5);
      northShape.lineTo(-5.8, 0);
      northShape.lineTo(5.8, 0);
      northShape.closePath();

      const southShape = new THREE.Shape();
      southShape.moveTo(0, -14);
      southShape.lineTo(-4.8, 0);
      southShape.lineTo(4.8, 0);
      southShape.closePath();

      const outerPts: Array<[number, number, number]> = [];
      const innerPts: Array<[number, number, number]> = [];
      const segs = 48;
      for (let i = 0; i <= segs; i++) {
        const theta = (i / segs) * Math.PI * 2;
        outerPts.push([Math.cos(theta) * 22, Math.sin(theta) * 22, 0.04]);
        innerPts.push([Math.cos(theta) * 17.5, Math.sin(theta) * 17.5, 0.04]);
      }

      const pill = createRoundedRectGeometry(52, 17, 7.5);

      return {
        northArrowGeom: new THREE.ShapeGeometry(northShape),
        southArrowGeom: new THREE.ShapeGeometry(southShape),
        circleBorderPts: outerPts,
        innerRingPts: innerPts,
        labelPillGeom: pill.geometry,
        labelBorderPts: pill.borderPoints,
      };
    }, []);

  useEffect(() => {
    return () => {
      northArrowGeom.dispose();
      southArrowGeom.dispose();
      labelPillGeom.dispose();
    };
  }, [northArrowGeom, southArrowGeom, labelPillGeom]);

  return (
    <group position={position} rotation={[-Math.PI / 2, 0, 0]} renderOrder={1000}>
      {/* Disco base claro con jerarquía de trazo técnica */}
      <mesh position={[0, 0, 0]} renderOrder={1000}>
        <circleGeometry args={[22, 48]} />
        <meshBasicMaterial color="#ffffff" transparent opacity={0.96} depthTest={false} toneMapped={false} />
      </mesh>
      <Line
        points={circleBorderPts}
        color="#cbd5e1"
        lineWidth={1.5}
        depthTest={false}
        renderOrder={1001}
        material-toneMapped={false}
      />
      <Line
        points={innerRingPts}
        color="#e2e8f0"
        lineWidth={1}
        depthTest={false}
        renderOrder={1001}
        material-toneMapped={false}
      />

      {/* Ejes cardinales finos */}
      <Line
        points={[
          [-22, 0, 0.05],
          [22, 0, 0.05],
        ]}
        color="#cbd5e1"
        lineWidth={1}
        depthTest={false}
        renderOrder={1001}
        material-toneMapped={false}
      />
      <Line
        points={[
          [0, -22, 0.05],
          [0, 22, 0.05],
        ]}
        color="#cbd5e1"
        lineWidth={1}
        depthTest={false}
        renderOrder={1001}
        material-toneMapped={false}
      />

      {/* Aguja bicolor arquitectónica (Norte naranja técnico / Sur gris) */}
      <mesh geometry={southArrowGeom} position={[0, 0, 0.08]} renderOrder={1002}>
        <meshBasicMaterial color="#cbd5e1" depthTest={false} toneMapped={false} />
      </mesh>
      <mesh geometry={northArrowGeom} position={[0, 0, 0.09]} renderOrder={1002}>
        <meshBasicMaterial color="#ea580c" depthTest={false} toneMapped={false} />
      </mesh>
      <mesh position={[0, 0, 0.11]} renderOrder={1003}>
        <circleGeometry args={[2.2, 16]} />
        <meshBasicMaterial color="#0f172a" depthTest={false} toneMapped={false} />
      </mesh>

      {/* Etiqueta NORTE despejada y proporcionada sobre el círculo */}
      <group position={[0, 33, 0.06]} renderOrder={1002}>
        <mesh geometry={labelPillGeom} position={[0, 0, 0]} renderOrder={1002}>
          <meshBasicMaterial color="#ffffff" transparent opacity={0.96} depthTest={false} toneMapped={false} />
        </mesh>
        <Line
          points={labelBorderPts}
          color="#fdba74"
          lineWidth={1.3}
          depthTest={false}
          renderOrder={1003}
          material-toneMapped={false}
        />
        <Text
          position={[0, 0, 0.12]}
          fontSize={9.5}
          color="#0f172a"
          anchorX="center"
          anchorY="middle"
          fontWeight="bold"
          material-toneMapped={false}
          material-depthTest={false}
          renderOrder={1004}
        >
          NORTE
        </Text>
      </group>
    </group>
  );
}

function GraphicScaleBar2D({
  position,
  roomWidthCm,
}: {
  position: [number, number, number];
  roomWidthCm: number;
}) {
  // Escala real 1:1 en unidades del plano (1 unidad = 1 cm)
  const useTwoMeters = roomWidthCm >= 240;
  const totalCm = useTwoMeters ? 200 : 100;
  const segmentCm = 50;
  const segmentCount = totalCm / segmentCm;
  const barHeight = 7;
  const padX = 24;
  const cardW = totalCm + padX * 2;
  const cardH = 46;

  const { cardGeom, cardBorderPts } = useMemo(() => {
    const res = createRoundedRectGeometry(cardW, cardH, 8);
    return { cardGeom: res.geometry, cardBorderPts: res.borderPoints };
  }, [cardW, cardH]);

  useEffect(() => {
    return () => {
      cardGeom.dispose();
    };
  }, [cardGeom]);

  const ticks = useMemo(() => {
    const arr: Array<{ x: number; label: string }> = [];
    for (let i = 0; i <= segmentCount; i++) {
      const cm = i * segmentCm;
      const meters = cm / 100;
      arr.push({
        x: cm,
        label: cm === 0 ? '0' : `${meters.toFixed(1)} m`,
      });
    }
    return arr;
  }, [segmentCount, segmentCm]);

  return (
    <group position={position} rotation={[-Math.PI / 2, 0, 0]} renderOrder={1000}>
      {/* Tarjeta clara alineada al nuevo sistema de cotas */}
      <mesh geometry={cardGeom} position={[totalCm / 2, 0, 0]} renderOrder={1000}>
        <meshBasicMaterial color="#ffffff" transparent opacity={0.96} depthTest={false} toneMapped={false} />
      </mesh>
      <group position={[totalCm / 2, 0, 0]}>
        <Line
          points={cardBorderPts}
          color="#cbd5e1"
          lineWidth={1.3}
          depthTest={false}
          renderOrder={1001}
          material-toneMapped={false}
        />
      </group>

      {/* Segmentos alternados a escala métrica real (cada bloque = 50 cm reales) */}
      {Array.from({ length: segmentCount }).map((_, idx) => {
        const isDark = idx % 2 === 0;
        return (
          <mesh
            key={`scale-seg-${idx}`}
            position={[idx * segmentCm + segmentCm / 2, -1, 0.06]}
            renderOrder={1002}
          >
            <planeGeometry args={[segmentCm, barHeight]} />
            <meshBasicMaterial
              color={isDark ? '#0f172a' : '#f8fafc'}
              depthTest={false}
              toneMapped={false}
            />
          </mesh>
        );
      })}

      {/* Marco nítido de la barra métrica */}
      <Line
        points={[
          [0, -1 - barHeight / 2, 0.08],
          [totalCm, -1 - barHeight / 2, 0.08],
          [totalCm, -1 + barHeight / 2, 0.08],
          [0, -1 + barHeight / 2, 0.08],
          [0, -1 - barHeight / 2, 0.08],
        ]}
        color="#0f172a"
        lineWidth={1.5}
        depthTest={false}
        renderOrder={1003}
        material-toneMapped={false}
      />

      {/* Marcas verticales (ticks) y rótulos en metros */}
      {ticks.map((tick) => (
        <group key={`scale-tick-${tick.x}`}>
          <Line
            points={[
              [tick.x, -1 + barHeight / 2, 0.09],
              [tick.x, -1 + barHeight / 2 + 4, 0.09],
            ]}
            color="#334155"
            lineWidth={1.3}
            depthTest={false}
            renderOrder={1003}
            material-toneMapped={false}
          />
          <Text
            position={[tick.x, 12.5, 0.12]}
            fontSize={8.5}
            color="#0f172a"
            anchorX="center"
            anchorY="middle"
            fontWeight="bold"
            material-toneMapped={false}
            material-depthTest={false}
            renderOrder={1004}
          >
            {tick.label}
          </Text>
        </group>
      ))}

      {/* Título consistente con la unidad mostrada */}
      <Text
        position={[totalCm / 2, -13.5, 0.12]}
        fontSize={7.2}
        color="#475569"
        anchorX="center"
        anchorY="middle"
        fontWeight="bold"
        material-toneMapped={false}
        material-depthTest={false}
        renderOrder={1004}
      >
        ESCALA GRÁFICA (m)
      </Text>
    </group>
  );
}

export function RoomFloorAndDimensions({ onPointerDown }: { onPointerDown?: (e: any) => void }) {
  const { roomConfig, viewMode, floorType } = useKitchenStore();
  const vertices = useMemo(() => {
    if (roomConfig?.vertices && roomConfig.vertices.length >= 3) {
      return roomConfig.vertices;
    }
    return [
      { id: 'v1', x: -250, y: -200 },
      { id: 'v2', x: 250, y: -200 },
      { id: 'v3', x: 250, y: 200 },
      { id: 'v4', x: -250, y: 200 },
    ];
  }, [roomConfig?.vertices]);
  const is2D = viewMode === '2d';

  const currentFloorOption = useMemo(() => {
    return FLOOR_TYPE_OPTIONS.find((f) => f.id === floorType) || FLOOR_TYPE_OPTIONS[0];
  }, [floorType]);

  const floorTexture = useMemo(() => {
    if (is2D) return null; // In 2D technical mode, keep clean surface without noise
    try {
      return generateFloorCanvasTexture(floorType || 'ceramic_white_60x60');
    } catch (e) {
      console.warn('Error loading floor texture', e);
      return null;
    }
  }, [floorType, is2D]);

  const courtyards = useMemo(() => {
    return (roomConfig?.courtyards || []).filter((poly) => Array.isArray(poly) && poly.length >= 3);
  }, [roomConfig?.courtyards]);

  // Crear la geometría del piso poligonal de la cocina con mapeo UV métrico para baldosas reales
  const floorGeometry = useMemo(() => {
    if (!vertices || vertices.length < 3) return null;
    try {
      const outerPts = vertices.map((v) => new THREE.Vector2(v.x, -v.y));
      const outerIsCW = THREE.ShapeUtils.isClockWise(outerPts);
      const shape = new THREE.Shape();
      shape.moveTo(outerPts[0].x, outerPts[0].y);
      for (let i = 1; i < outerPts.length; i++) {
        shape.lineTo(outerPts[i].x, outerPts[i].y);
      }
      shape.closePath();

      // Recortar huecos de patios interiores 100% cerrados (shape.holes)
      for (const holePoly of courtyards) {
        if (calculatePolygonArea(holePoly) < 0.2) continue;
        let holePts = holePoly.map((v) => new THREE.Vector2(v.x, -v.y));
        if (THREE.ShapeUtils.isClockWise(holePts) === outerIsCW) {
          holePts = [...holePts].reverse();
        }
        const holePath = new THREE.Path();
        holePath.moveTo(holePts[0].x, holePts[0].y);
        for (let i = 1; i < holePts.length; i++) {
          holePath.lineTo(holePts[i].x, holePts[i].y);
        }
        holePath.closePath();
        shape.holes.push(holePath);
      }

      const geom = new THREE.ShapeGeometry(shape);

      const posAttr = geom.attributes.position;
      const uvs = new Float32Array(posAttr.count * 2);
      const tileSizeCm = 60;
      for (let i = 0; i < posAttr.count; i++) {
        const x = posAttr.getX(i);
        const y = posAttr.getY(i);
        uvs[i * 2] = x / tileSizeCm;
        uvs[i * 2 + 1] = y / tileSizeCm;
      }
      geom.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
      geom.computeVertexNormals();
      return geom;
    } catch (e) {
      console.warn('Error generating floor geometry', e);
      return null;
    }
  }, [vertices, courtyards]);

  const wallSegments = useMemo(() => {
    if (!vertices || vertices.length < 3) return [];
    return analyzeRoomWalls(vertices);
  }, [vertices]);

  const areaM2 = useMemo(() => {
    if (!vertices || vertices.length < 3) return 0;
    const outerArea = calculatePolygonArea(vertices);
    if (courtyards.length === 0) return outerArea;
    const holesArea = courtyards.reduce((acc, poly) => acc + calculatePolygonArea(poly), 0);
    return Math.max(0, Number((outerArea - holesArea).toFixed(2)));
  }, [vertices, courtyards]);

  const perimeterCm = useMemo(() => {
    if (!wallSegments || wallSegments.length === 0) return 0;
    return wallSegments.reduce((sum, seg) => sum + seg.length, 0);
  }, [wallSegments]);

  // Centro de la estancia para el texto del área
  const center = useMemo(() => {
    if (!vertices || vertices.length === 0) return [0, 0];
    let sumX = 0;
    let sumY = 0;
    vertices.forEach((v) => {
      sumX += v.x;
      sumY += v.y;
    });
    return [sumX / vertices.length, sumY / vertices.length];
  }, [vertices]);

  // Bounding box para ubicar norte y escala
  const bounds = useMemo(() => {
    if (!vertices || vertices.length === 0) return { minX: -250, maxX: 250, minY: -200, maxY: 200 };
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    vertices.forEach((v) => {
      if (v.x < minX) minX = v.x;
      if (v.x > maxX) maxX = v.x;
      if (v.y < minY) minY = v.y;
      if (v.y > maxY) maxY = v.y;
    });
    return { minX, maxX, minY, maxY };
  }, [vertices]);

  // Puntos del contorno perimetral para el trazado interior de alta definición
  const contourPoints = useMemo(() => {
    if (!vertices || vertices.length < 3) return [];
    const pts: [number, number, number][] = vertices.map(v => [v.x, 0.2, v.y]);
    pts.push([vertices[0].x, 0.2, vertices[0].y]);
    return pts;
  }, [vertices]);

  if (!vertices || vertices.length < 3 || !floorGeometry) return null;

  return (
    <group name="roomFloorGroup">
      {/* 1. Suelo arquitectónico de la cocina */}
      <mesh
        geometry={floorGeometry}
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0.05, 0]}
        receiveShadow={!is2D}
        onPointerDown={(e) => {
          if (onPointerDown) {
            onPointerDown(e);
          } else {
            const state = useKitchenStore.getState();
            if (state.toolMode === 'select') {
              state.setActiveCabinet(null);
              state.setActiveArchElement(null);
            }
          }
        }}
      >
        {is2D ? (
          <meshBasicMaterial
            key="floor-2d"
            color="#f8fafc"
            toneMapped={false}
            polygonOffset={true}
            polygonOffsetFactor={-1}
            polygonOffsetUnits={-1}
            depthWrite={true}
            side={THREE.DoubleSide}
          />
        ) : (
          <meshStandardMaterial
            key="floor-3d"
            map={floorTexture || undefined}
            color={floorTexture ? '#ffffff' : currentFloorOption.primaryColor}
            roughness={currentFloorOption.roughness}
            metalness={currentFloorOption.metalness}
            polygonOffset={true}
            polygonOffsetFactor={-1}
            polygonOffsetUnits={-1}
            depthWrite={true}
            side={THREE.DoubleSide}
          />
        )}
      </mesh>

      {/* Contorno perimetral nítido en modo 2D */}
      {is2D && contourPoints.length > 0 && (
        <Line
          points={contourPoints}
          color="#334155"
          lineWidth={2}
          depthTest={false}
          renderOrder={500}
        />
      )}

      {/* Contorno segmentado de patios interiores / vacíos en modo 2D */}
      {is2D &&
        courtyards.map((poly, idx) => {
          const pts: [number, number, number][] = poly.map((v) => [v.x, 0.25, v.y]);
          pts.push([poly[0].x, 0.25, poly[0].y]);
          return (
            <Line
              key={`courtyard-outline-${idx}`}
              points={pts}
              color="#64748b"
              lineWidth={1.5}
              dashed
              dashSize={14}
              gapSize={10}
              depthTest={false}
              renderOrder={505}
            />
          );
        })}

      {/* 2. Visualización 2D: Cotas perimetrales de alto contraste, Cajetín de Visto Bueno, Norte y Escala */}
      {is2D && (
        <group position={[0, 1, 0]}>
          {/* Cajetín Central Técnico Arquitectónico (Visto Bueno / VB) */}
          <group position={[center[0], 2, center[1]]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={1000}>
            {/* Fondo del cajetín */}
            <mesh position={[0, 0, 0]}>
              <planeGeometry args={[160, 68]} />
              <meshBasicMaterial color="#0f172a" transparent opacity={0.92} />
            </mesh>
            {/* Borde sutil del cajetín */}
            <Line
              points={[
                [-80, -34, 0.1],
                [80, -34, 0.1],
                [80, 34, 0.1],
                [-80, 34, 0.1],
                [-80, -34, 0.1],
              ]}
              color="#38bdf8"
              lineWidth={1.5}
              depthTest={false}
            />

            {/* Cabecera / Subtítulo */}
            <Text
              position={[0, 20, 0.2]}
              fontSize={7}
              color="#94a3b8"
              anchorX="center"
              anchorY="middle"
              material-toneMapped={false}
              material-depthTest={false}
              renderOrder={1001}
            >
              PLANO ARQUITECTÓNICO 2D • VB
            </Text>

            {/* Área principal destacada */}
            <Text
              position={[0, 4, 0.2]}
              fontSize={20}
              color="#38bdf8"
              anchorX="center"
              anchorY="middle"
              material-toneMapped={false}
              material-depthTest={false}
              renderOrder={1001}
            >
              {`${areaM2.toFixed(2)} m²`}
            </Text>

            {/* Datos complementarios: Perímetro y Altura */}
            <Text
              position={[0, -14, 0.2]}
              fontSize={7.5}
              color="#f8fafc"
              anchorX="center"
              anchorY="middle"
              material-toneMapped={false}
              material-depthTest={false}
              renderOrder={1001}
            >
              {`PERÍMETRO: ${(perimeterCm / 100).toFixed(2)} m  |  H: ${((roomConfig?.wallHeight || 250) / 100).toFixed(2)} m`}
            </Text>

            <Text
              position={[0, -25, 0.2]}
              fontSize={6}
              color="#f59e0b"
              anchorX="center"
              anchorY="middle"
              material-toneMapped={false}
              material-depthTest={false}
              renderOrder={1001}
            >
              {`DISTRIBUCIÓN: ${roomConfig?.type === 'l_shape' ? 'FORMA L' : roomConfig?.type === 'u_shape' ? 'FORMA U' : roomConfig?.type === 'five_corners' ? '5 ESQUINAS' : 'RECTANGULAR'}`}
            </Text>
          </group>

          {/* Cotas exteriores y etiquetas de muro con el nuevo sistema visual técnico */}
          {wallSegments.map((seg) => {
            const p1 = [seg.start.x, seg.start.y];
            const p2 = [seg.end.x, seg.end.y];
            const dx = p2[0] - p1[0];
            const dz = p2[1] - p1[1];
            const len = Math.hypot(dx, dz);
            if (len === 0) return null;

            const poly = vertices.map((v) => [v.x, v.y] as [number, number]);
            const [inwardX, inwardZ] = getWallInwardNormal(p1[0], p1[1], p2[0], p2[1], poly);
            const outX = -inwardX;
            const outZ = -inwardZ;

            const midX = (p1[0] + p2[0]) / 2;
            const midZ = (p1[1] + p2[1]) / 2;

            const wallHalfThick = (roomConfig?.wallThickness || 20) / 2;
            const dimLabelText = formatDimCm2D(seg.length);
            const wallLabelText = `Muro ${seg.label}`;
            const dimPillSize = getPill2DSize(dimLabelText, 10, 8, 4.2, true);
            const wallPillSize = getPill2DSize(wallLabelText, 9.2, 7.2, 3.6, true);

            const dimHalfAlongOut =
              Math.abs(outX) * (dimPillSize.width / 2) + Math.abs(outZ) * (dimPillSize.height / 2);
            const wallHalfAlongOut =
              Math.abs(outX) * (wallPillSize.width / 2) + Math.abs(outZ) * (wallPillSize.height / 2);

            const cotaDist = wallHalfThick + 40;
            const labelDist = cotaDist + dimHalfAlongOut + wallHalfAlongOut + 14;

            const c1: [number, number, number] = [p1[0] + outX * cotaDist, 2, p1[1] + outZ * cotaDist];
            const c2: [number, number, number] = [p2[0] + outX * cotaDist, 2, p2[1] + outZ * cotaDist];
            const labelPos: [number, number, number] = [midX + outX * labelDist, 2, midZ + outZ * labelDist];
            const textPos: [number, number, number] = [(c1[0] + c2[0]) / 2, 2, (c1[2] + c2[2]) / 2];

            // Dirección perpendicular y tangencial de la línea de cota para ticks arquitectónicos a 45°
            const dirX = dx / len;
            const dirZ = dz / len;
            const tickSize = 7;
            const tick1Start: [number, number, number] = [
              c1[0] - (dirX + outX) * (tickSize / 2),
              2,
              c1[2] - (dirZ + outZ) * (tickSize / 2),
            ];
            const tick1End: [number, number, number] = [
              c1[0] + (dirX + outX) * (tickSize / 2),
              2,
              c1[2] + (dirZ + outZ) * (tickSize / 2),
            ];
            const tick2Start: [number, number, number] = [
              c2[0] - (dirX + outX) * (tickSize / 2),
              2,
              c2[2] - (dirZ + outZ) * (tickSize / 2),
            ];
            const tick2End: [number, number, number] = [
              c2[0] + (dirX + outX) * (tickSize / 2),
              2,
              c2[2] + (dirZ + outZ) * (tickSize / 2),
            ];

            const extStartOffset = wallHalfThick + 4;
            const extEndOffset = cotaDist + 9;

            return (
              <group key={`dim_2d_${seg.index}`}>
                {/* Línea de cota principal estilizada */}
                <Line
                  points={[c1, c2]}
                  color="#ea580c"
                  lineWidth={1.6}
                  depthTest={false}
                  renderOrder={999}
                  material-toneMapped={false}
                />

                {/* Líneas auxiliares finas y segmentadas (estilo ISO/DIN del nuevo sistema) */}
                <Line
                  points={[
                    [p1[0] + outX * extStartOffset, 2, p1[1] + outZ * extStartOffset],
                    [p1[0] + outX * extEndOffset, 2, p1[1] + outZ * extEndOffset],
                  ]}
                  color="#ea580c"
                  lineWidth={1.1}
                  transparent
                  opacity={0.5}
                  dashed
                  dashSize={6}
                  gapSize={4}
                  depthTest={false}
                  renderOrder={998}
                  material-toneMapped={false}
                />
                <Line
                  points={[
                    [p2[0] + outX * extStartOffset, 2, p2[1] + outZ * extStartOffset],
                    [p2[0] + outX * extEndOffset, 2, p2[1] + outZ * extEndOffset],
                  ]}
                  color="#ea580c"
                  lineWidth={1.1}
                  transparent
                  opacity={0.5}
                  dashed
                  dashSize={6}
                  gapSize={4}
                  depthTest={false}
                  renderOrder={998}
                  material-toneMapped={false}
                />

                {/* Ticks terminales arquitectónicos a 45° */}
                <Line
                  points={[tick1Start, tick1End]}
                  color="#ea580c"
                  lineWidth={2}
                  depthTest={false}
                  renderOrder={1000}
                  material-toneMapped={false}
                />
                <Line
                  points={[tick2Start, tick2End]}
                  color="#ea580c"
                  lineWidth={2}
                  depthTest={false}
                  renderOrder={1000}
                  material-toneMapped={false}
                />

                {/* Píldora identificadora de Muro (Muro A, Muro B, ...) sin solapamiento */}
                <FlatDimensionPill2D
                  position={labelPos}
                  text={wallLabelText}
                  bgColor="#ffffff"
                  bgOpacity={0.96}
                  textColor="#334155"
                  borderColor="#cbd5e1"
                  accentDotColor="#64748b"
                  fontSize={9.2}
                  paddingX={7.2}
                  paddingY={3.6}
                  renderOrder={1001}
                />

                {/* Píldora de longitud numérica alineada al nuevo estilo de cotas */}
                <FlatDimensionPill2D
                  position={textPos}
                  text={dimLabelText}
                  bgColor="#ffffff"
                  bgOpacity={0.96}
                  textColor="#0f172a"
                  borderColor="#fdba74"
                  accentDotColor="#f97316"
                  fontSize={10}
                  paddingX={8}
                  paddingY={4.2}
                  renderOrder={1002}
                />
              </group>
            );
          })}

          {/* Rosa de los Vientos / Indicador de Norte en esquina superior izquierda */}
          <NorthCompass2D position={[bounds.minX - 92, 2, bounds.minY - 82]} />

          {/* Escala Gráfica Arquitectónica Real (1:1 en unidades del plano) */}
          <GraphicScaleBar2D
            position={[bounds.minX, 2, bounds.maxY + 122]}
            roomWidthCm={bounds.maxX - bounds.minX}
          />
        </group>
      )}
    </group>
  );
}
