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

interface CentralPlanCard2DProps {
  position: [number, number, number];
  areaM2: number;
  perimeterCm: number;
  wallHeightCm: number;
  roomType?: string;
}

function CentralPlanCard2D({
  position,
  areaM2,
  perimeterCm,
  wallHeightCm,
  roomType,
}: CentralPlanCard2DProps) {
  const cardW = 236;
  const cardH = 108;
  const accentW = 208;
  const accentH = 3.5;
  const badgeW = 196;
  const badgeH = 20;

  const {
    shadowGeom,
    cardGeom,
    cardBorderPts,
    accentGeom,
    badgeGeom,
    badgeBorderPts,
  } = useMemo(() => {
    const card = createRoundedRectGeometry(cardW, cardH, 10);
    const accent = createRoundedRectGeometry(accentW, accentH, 1.75);
    const badge = createRoundedRectGeometry(badgeW, badgeH, 8);
    return {
      shadowGeom: card.geometry.clone(),
      cardGeom: card.geometry,
      cardBorderPts: card.borderPoints,
      accentGeom: accent.geometry,
      badgeGeom: badge.geometry,
      badgeBorderPts: badge.borderPoints,
    };
  }, []);

  useEffect(() => {
    return () => {
      shadowGeom.dispose();
      cardGeom.dispose();
      accentGeom.dispose();
      badgeGeom.dispose();
    };
  }, [shadowGeom, cardGeom, accentGeom, badgeGeom]);

  const distributionLabel =
    roomType === 'l_shape'
      ? 'FORMA L'
      : roomType === 'u_shape'
        ? 'FORMA U'
        : roomType === 'five_corners'
          ? '5 ESQUINAS'
          : 'RECTANGULAR';

  return (
    <group position={position} rotation={[-Math.PI / 2, 0, 0]}>
      {/* Sombra técnica suave para despegar la tarjeta del piso claro (#f8fafc) */}
      <mesh geometry={shadowGeom} position={[2.5, -2.5, 0]} renderOrder={1000}>
        <meshBasicMaterial
          color="#94a3b8"
          transparent
          opacity={0.22}
          depthTest={false}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>

      {/* Fondo principal claro alineado al sistema visual de cotas */}
      <mesh geometry={cardGeom} position={[0, 0, 0.02]} renderOrder={1001}>
        <meshBasicMaterial
          color="#ffffff"
          transparent
          opacity={0.98}
          depthTest={false}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>

      {/* Barra superior de acento en naranja técnico */}
      <mesh geometry={accentGeom} position={[0, 47.5, 0.05]} renderOrder={1002}>
        <meshBasicMaterial
          color="#ea580c"
          transparent
          opacity={1}
          depthTest={false}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>

      {/* Cápsula sutil para la etiqueta de distribución */}
      <mesh geometry={badgeGeom} position={[0, -37.5, 0.05]} renderOrder={1002}>
        <meshBasicMaterial
          color="#fff7ed"
          transparent
          opacity={1}
          depthTest={false}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>

      {/* Borde exterior de la tarjeta */}
      <group position={[0, 0, 0.02]}>
        <Line
          points={cardBorderPts}
          color="#fdba74"
          lineWidth={1.8}
          transparent
          opacity={1}
          depthTest={false}
          depthWrite={false}
          toneMapped={false}
          renderOrder={1003}
        />
      </group>

      {/* Línea divisoria sutil */}
      <Line
        points={[
          [-104, -6.5, 0.06],
          [104, -6.5, 0.06],
        ]}
        color="#e2e8f0"
        lineWidth={1.2}
        transparent
        opacity={1}
        depthTest={false}
        depthWrite={false}
        toneMapped={false}
        renderOrder={1003}
      />

      {/* Borde de la cápsula de distribución */}
      <group position={[0, -37.5, 0.02]}>
        <Line
          points={badgeBorderPts}
          color="#fed7aa"
          lineWidth={1.2}
          transparent
          opacity={1}
          depthTest={false}
          depthWrite={false}
          toneMapped={false}
          renderOrder={1003}
        />
      </group>

      {/* Cabecera / Subtítulo */}
      <Text
        position={[0, 35.5, 0.14]}
        fontSize={9.5}
        color="#475569"
        anchorX="center"
        anchorY="middle"
        fontWeight="bold"
        material-toneMapped={false}
        material-depthTest={false}
        renderOrder={1004}
      >
        PLANO ARQUITECTÓNICO 2D • VB
      </Text>

      {/* Área principal destacada */}
      <Text
        position={[0, 12.5, 0.14]}
        fontSize={26}
        color="#0f172a"
        anchorX="center"
        anchorY="middle"
        fontWeight="bold"
        material-toneMapped={false}
        material-depthTest={false}
        renderOrder={1004}
      >
        {`${areaM2.toFixed(2)} m²`}
      </Text>

      {/* Datos complementarios: Perímetro y Altura */}
      <Text
        position={[0, -18.5, 0.14]}
        fontSize={10}
        color="#1e293b"
        anchorX="center"
        anchorY="middle"
        fontWeight="bold"
        material-toneMapped={false}
        material-depthTest={false}
        renderOrder={1004}
      >
        {`PERÍMETRO: ${(perimeterCm / 100).toFixed(2)} m  |  H: ${(wallHeightCm / 100).toFixed(2)} m`}
      </Text>

      {/* Distribución con alto contraste en naranja técnico oscuro */}
      <Text
        position={[0, -37.5, 0.14]}
        fontSize={9.5}
        color="#c2410c"
        anchorX="center"
        anchorY="middle"
        fontWeight="bold"
        material-toneMapped={false}
        material-depthTest={false}
        renderOrder={1004}
      >
        {`DISTRIBUCIÓN: ${distributionLabel}`}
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

      {/* 2. Visualización 2D: Cotas perimetrales de alto contraste y Cajetín de Visto Bueno */}
      {is2D && (
        <group position={[0, 1, 0]}>
          {/* Cajetín Central Técnico Arquitectónico (Visto Bueno / VB) */}
          <CentralPlanCard2D
            position={[center[0], 2, center[1]]}
            areaM2={areaM2}
            perimeterCm={perimeterCm}
            wallHeightCm={roomConfig?.wallHeight || 250}
            roomType={roomConfig?.type}
          />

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
        </group>
      )}
    </group>
  );
}
