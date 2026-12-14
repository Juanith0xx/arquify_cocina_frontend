import React, { useEffect, useMemo } from 'react';
import * as THREE from 'three';

interface BarStoolProps {
  width?: number;  // 48 cm (ancho patas)
  height?: number; // 89 cm (alto total)
  depth?: number;  // 46.5 cm (profundidad patas)
}

/**
 * Construye una curva suave con esquinas redondeadas (radio de doblado real)
 * a partir de una polilínea cerrada o abierta, para tubería metálica continua.
 */
function buildRoundedTubePath(
  points: THREE.Vector3[],
  cornerRadius: number,
  closed: boolean
): THREE.CurvePath<THREE.Vector3> {
  const path = new THREE.CurvePath<THREE.Vector3>();
  const n = points.length;
  if (n < 2) return path;

  const entryPts: THREE.Vector3[] = [];
  const exitPts: THREE.Vector3[] = [];

  for (let i = 0; i < n; i++) {
    const isEnd = !closed && (i === 0 || i === n - 1);
    if (isEnd) {
      entryPts.push(points[i].clone());
      exitPts.push(points[i].clone());
      continue;
    }
    const prev = points[(i - 1 + n) % n];
    const curr = points[i];
    const next = points[(i + 1) % n];

    const vIn = new THREE.Vector3().subVectors(prev, curr);
    const vOut = new THREE.Vector3().subVectors(next, curr);
    const lenIn = vIn.length();
    const lenOut = vOut.length();
    const r = Math.min(cornerRadius, lenIn * 0.35, lenOut * 0.35);

    entryPts.push(curr.clone().addScaledVector(vIn.normalize(), r));
    exitPts.push(curr.clone().addScaledVector(vOut.normalize(), r));
  }

  const segCount = closed ? n : n - 1;
  for (let i = 0; i < segCount; i++) {
    const start = exitPts[i];
    const end = entryPts[(i + 1) % n];
    if (start.distanceToSquared(end) > 1e-6) {
      path.add(new THREE.LineCurve3(start, end));
    }

    const nextIdx = (i + 1) % n;
    const isNextEnd = !closed && (nextIdx === 0 || nextIdx === n - 1);
    if (!isNextEnd) {
      path.add(
        new THREE.QuadraticBezierCurve3(
          entryPts[nextIdx],
          points[nextIdx],
          exitPts[nextIdx]
        )
      );
    }
  }

  return path;
}

/**
 * Genera la carcasa ergonómica monobloque (asiento + respaldo bajo envolvente)
 * como malla sólida cerrada con espesor real y borde perimetral redondeado.
 * Medidas reales según ficha: ancho 44 cm, profundidad 37 cm, asiento a 76 cm, alto total 89 cm.
 */
function createSculptedShellGeometry(): THREE.BufferGeometry {
  const segU = 44; // ancho (izq -> der)
  const segV = 40; // profundidad (respaldo -> frente)
  const rimRings = 4; // suavidad del borde perimetral redondeado

  const seatHalfW = 22.0; // 44 cm
  const seatHalfD = 18.5; // 37 cm
  const seatBaseY = 75.4; // superficie superior central ~75.4-76 cm

  // Mapeo suave de rejilla cuadrada (a,b) in [-1,1]^2 a contorno orgánico redondeado
  const evalShellPoint = (a: number, b: number) => {
    const absA = Math.abs(a);
    const absB = Math.abs(b);
    const lenInf = Math.max(absA, absB);

    // Exponente más redondeado en respaldo (b < 0) y ligeramente más lleno al frente (b > 0)
    const frontBlend = THREE.MathUtils.smoothstep(b, -0.35, 0.45);
    const p = THREE.MathUtils.lerp(2.25, 3.35, frontBlend);

    let u = 0;
    let v = 0;
    if (lenInf > 1e-6) {
      const lenP = Math.pow(Math.pow(absA, p) + Math.pow(absB, p), 1 / p);
      const scale = lenInf / lenP;
      u = a * scale;
      v = b * scale;
    }

    // Estrechamiento sutil en el respaldo superior y leve abrazo lateral en zona media
    const backWeight = THREE.MathUtils.smoothstep(-v, -0.1, 1.0);
    const widthProfile = 1.0 - 0.06 * backWeight * backWeight;
    const x = u * seatHalfW * widthProfile;

    // Leve curvatura del borde frontal y del respaldo en planta
    const frontArch = 0.7 * (1 - u * u) * THREE.MathUtils.smoothstep(v, 0.2, 1.0);
    const z = v * seatHalfD + frontArch - 0.5;

    // 1. Elevación del respaldo bajo envolvente (de ~75.4 cm hasta 89.0 cm)
    const backT = Math.max(0, (0.06 - v) / 1.06);
    const backRise = Math.pow(backT, 2.2) * 13.7;

    // 2. Concavidad lateral (alas que envuelven suavemente y se funden con el respaldo)
    const sideCupFadeFront = 1.0 - THREE.MathUtils.smoothstep(v, 0.35, 0.98);
    const sideCup = Math.pow(Math.abs(u), 2.15) * 2.55 * sideCupFadeFront;

    // 3. Suavizado en arco del borde superior del respaldo para silueta limpia frontal
    const topArchDrop = Math.pow(Math.abs(u), 2.2) * Math.pow(backT, 2.0) * 1.45;

    // 4. Caída frontal ergonómica tipo cascada (waterfall lip)
    const frontT = Math.max(0, (v - 0.52) / 0.48);
    const frontDrop = Math.pow(frontT, 2.15) * 2.25;
    const midCrown = Math.sin(Math.max(0, (v + 0.1) / 0.85) * Math.PI) * 0.35 * (1 - u * u * 0.5);

    // 5. Leve depresión ergonómica central para asiento
    const centerPocket = Math.exp(-((u * u) / 0.38 + ((v - 0.12) * (v - 0.12)) / 0.28)) * 0.45;

    const y = seatBaseY + backRise + sideCup - topArchDrop - frontDrop + midCrown - centerPocket;

    // Inclinación adicional del respaldo hacia atrás en Z para perfil fiel a imagen 1
    const backLeanZ = -Math.pow(backT, 2.0) * 1.8;

    return {
      pos: new THREE.Vector3(x, y, z + backLeanZ),
      rEdge: lenInf,
    };
  };

  // Muestrear cuadrícula base de superficie media
  const gridW = segU + 1;
  const gridH = segV + 1;
  const midPos: THREE.Vector3[] = new Array(gridW * gridH);
  const edgeFactor: number[] = new Array(gridW * gridH);

  for (let j = 0; j < gridH; j++) {
    const b = (j / segV) * 2 - 1;
    for (let i = 0; i < gridW; i++) {
      const a = (i / segU) * 2 - 1;
      const idx = j * gridW + i;
      const sample = evalShellPoint(a, b);
      midPos[idx] = sample.pos;
      edgeFactor[idx] = sample.rEdge;
    }
  }

  // Calcular normales locales suaves de la superficie media (apuntando hacia arriba/adelante)
  const normals: THREE.Vector3[] = new Array(gridW * gridH);
  const tmpA = new THREE.Vector3();
  const tmpB = new THREE.Vector3();
  for (let j = 0; j < gridH; j++) {
    for (let i = 0; i < gridW; i++) {
      const idx = j * gridW + i;
      const iL = Math.max(0, i - 1);
      const iR = Math.min(segU, i + 1);
      const jD = Math.max(0, j - 1);
      const jU = Math.min(segV, j + 1);

      tmpA.subVectors(midPos[j * gridW + iR], midPos[j * gridW + iL]); // +X
      tmpB.subVectors(midPos[jU * gridW + i], midPos[jD * gridW + i]); // +Z (de respaldo a frente)
      // (+Z) x (+X) = +Y (hacia arriba)
      const n = new THREE.Vector3().crossVectors(tmpB, tmpA).normalize();
      normals[idx] = n;
    }
  }

  // Espesor real del polipropileno inyectado: más robusto al centro (1.35 cm), más fino al borde (0.85 cm)
  const halfThick = (r: number) => {
    const taper = THREE.MathUtils.smoothstep(r, 0.55, 1.0);
    return THREE.MathUtils.lerp(0.68, 0.42, taper);
  };

  const positions: number[] = [];
  const indices: number[] = [];

  // 1) Vértices cara superior (0 .. gridW*gridH - 1)
  for (let idx = 0; idx < gridW * gridH; idx++) {
    const ht = halfThick(edgeFactor[idx]);
    const p = midPos[idx];
    const n = normals[idx];
    positions.push(p.x + n.x * ht, p.y + n.y * ht, p.z + n.z * ht);
  }

  // 2) Vértices cara inferior (gridW*gridH .. 2*gridW*gridH - 1)
  const botOffset = gridW * gridH;
  for (let idx = 0; idx < gridW * gridH; idx++) {
    const ht = halfThick(edgeFactor[idx]);
    const p = midPos[idx];
    const n = normals[idx];
    positions.push(p.x - n.x * ht, p.y - n.y * ht, p.z - n.z * ht);
  }

  // Triángulos cara superior (winding CCW mirando desde +Y)
  for (let j = 0; j < segV; j++) {
    for (let i = 0; i < segU; i++) {
      const v00 = j * gridW + i;
      const v10 = j * gridW + (i + 1);
      const v01 = (j + 1) * gridW + i;
      const v11 = (j + 1) * gridW + (i + 1);
      indices.push(v00, v01, v10);
      indices.push(v10, v01, v11);
    }
  }

  // Triángulos cara inferior (winding invertido)
  for (let j = 0; j < segV; j++) {
    for (let i = 0; i < segU; i++) {
      const v00 = botOffset + j * gridW + i;
      const v10 = botOffset + j * gridW + (i + 1);
      const v01 = botOffset + (j + 1) * gridW + i;
      const v11 = botOffset + (j + 1) * gridW + (i + 1);
      indices.push(v00, v10, v01);
      indices.push(v10, v11, v01);
    }
  }

  // 3) Borde perimetral redondeado (costura continua entre cara superior e inferior)
  const boundaryIndices: number[] = [];
  // Borde trasero (j = 0, i: 0 -> segU)
  for (let i = 0; i < segU; i++) boundaryIndices.push(0 * gridW + i);
  // Borde derecho (i = segU, j: 0 -> segV)
  for (let j = 0; j < segV; j++) boundaryIndices.push(j * gridW + segU);
  // Borde frontal (j = segV, i: segU -> 0)
  for (let i = segU; i > 0; i--) boundaryIndices.push(segV * gridW + i);
  // Borde izquierdo (i = 0, j: segV -> 0)
  for (let j = segV; j > 0; j--) boundaryIndices.push(j * gridW + 0);

  const bLen = boundaryIndices.length;
  const centerRef = new THREE.Vector3(0, seatBaseY + 2, 0);

  // Construir anillos intermedios redondeados (de ángulo +PI/2 en tapa a -PI/2 en base)
  const ringVertexOffsets: number[] = [];
  for (let r = 0; r <= rimRings; r++) {
    const ringStart = positions.length / 3;
    ringVertexOffsets.push(ringStart);
    const theta = (Math.PI / 2) * (1 - (2 * r) / rimRings); // +PI/2 .. -PI/2
    const sinT = Math.sin(theta);
    const cosT = Math.cos(theta);

    for (let k = 0; k < bLen; k++) {
      const idx = boundaryIndices[k];
      const p = midPos[idx];
      const n = normals[idx];
      const ht = halfThick(1.0);

      // Dirección radial externa aproximada tangente a la carcasa
      const prevP = midPos[boundaryIndices[(k - 1 + bLen) % bLen]];
      const nextP = midPos[boundaryIndices[(k + 1) % bLen]];
      const tangent = new THREE.Vector3().subVectors(nextP, prevP).normalize();
      const outward = new THREE.Vector3().crossVectors(tangent, n).normalize();
      if (outward.dot(new THREE.Vector3().subVectors(p, centerRef)) < 0) {
        outward.negate();
      }

      const lipBulge = ht * 0.95;
      positions.push(
        p.x + n.x * ht * sinT + outward.x * lipBulge * cosT,
        p.y + n.y * ht * sinT + outward.y * lipBulge * cosT,
        p.z + n.z * ht * sinT + outward.z * lipBulge * cosT
      );
    }
  }

  for (let r = 0; r < rimRings; r++) {
    const rowA = ringVertexOffsets[r];
    const rowB = ringVertexOffsets[r + 1];
    for (let k = 0; k < bLen; k++) {
      const kNext = (k + 1) % bLen;
      const a0 = rowA + k;
      const a1 = rowA + kNext;
      const b0 = rowB + k;
      const b1 = rowB + kNext;
      indices.push(a0, a1, b0);
      indices.push(a1, b1, b0);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

export const BarStoolDecoration: React.FC<BarStoolProps> = ({
  width = 48,
  height = 89,
  depth = 46.5,
}) => {
  // Escala proporcional si las dimensiones del bounding box se ajustaran
  const scaleX = width / 48;
  const scaleY = height / 89;
  const scaleZ = depth / 46.5;
  const yBottom = -height / 2;

  const {
    shellGeometry,
    leftLoopGeometry,
    rightLoopGeometry,
    footrestGeometry,
    topCrossFrontGeometry,
    topCrossBackGeometry,
    glides,
  } = useMemo(() => {
    const tubeRadius = 0.62; // tubo metálico fino Ø ~12.4 mm

    // Coordenadas reales del bastidor metálico tipo trineo (cm, y = 0 en piso)
    const floorY = 1.25;
    const botX = 23.3;  // ancho exterior ~47.8-48 cm
    const botZ = 22.5;  // profundidad exterior ~46.2-46.5 cm
    const topX = 14.0;
    const topFrontZ = 11.6;
    const topBackZ = -12.6;
    const topFrontY = 73.1;
    const topBackY = 71.9;

    const buildSideLoop = (sign: -1 | 1) => {
      const pts = [
        new THREE.Vector3(sign * botX, floorY, botZ),      // inferior frontal
        new THREE.Vector3(sign * topX, topFrontY, topFrontZ), // superior frontal bajo asiento
        new THREE.Vector3(sign * topX, topBackY, topBackZ),   // superior trasero bajo asiento
        new THREE.Vector3(sign * botX, floorY, -botZ),     // inferior trasero
      ];
      const curve = buildRoundedTubePath(pts, 2.4, true);
      return new THREE.TubeGeometry(curve, 96, tubeRadius, 12, true);
    };

    // Puntos exactos sobre las patas para el anillo apoyapiés inclinado
    // Frontal horizontal a y = 30 cm; laterales en diagonal descendente hacia atrás a y = 20 cm
    const yFrontFoot = 30.0;
    const yBackFoot = 20.0;
    const tFront = (yFrontFoot - floorY) / (topFrontY - floorY);
    const tBack = (yBackFoot - floorY) / (topBackY - floorY);

    const footFrontX = THREE.MathUtils.lerp(botX, topX, tFront);
    const footFrontZ = THREE.MathUtils.lerp(botZ, topFrontZ, tFront);
    const footBackX = THREE.MathUtils.lerp(botX, topX, tBack);
    const footBackZ = THREE.MathUtils.lerp(-botZ, topBackZ, tBack);

    const footrestPts = [
      new THREE.Vector3(-footFrontX, yFrontFoot, footFrontZ),
      new THREE.Vector3(footFrontX, yFrontFoot, footFrontZ),
      new THREE.Vector3(footBackX, yBackFoot, footBackZ),
      new THREE.Vector3(-footBackX, yBackFoot, footBackZ),
    ];
    const footrestCurve = buildRoundedTubePath(footrestPts, 1.5, true);
    const footrestGeom = new THREE.TubeGeometry(footrestCurve, 72, tubeRadius * 0.92, 12, true);

    // Travesaños horizontales bajo el asiento (unen marco izquierdo y derecho)
    const crossFrontCurve = new THREE.LineCurve3(
      new THREE.Vector3(-topX, topFrontY - 0.1, topFrontZ - 2.6),
      new THREE.Vector3(topX, topFrontY - 0.1, topFrontZ - 2.6)
    );
    const crossBackCurve = new THREE.LineCurve3(
      new THREE.Vector3(-topX, topBackY + 0.1, topBackZ + 2.8),
      new THREE.Vector3(topX, topBackY + 0.1, topBackZ + 2.8)
    );

    const topCrossFrontGeom = new THREE.TubeGeometry(crossFrontCurve, 12, tubeRadius * 0.85, 10, false);
    const topCrossBackGeom = new THREE.TubeGeometry(crossBackCurve, 12, tubeRadius * 0.85, 10, false);

    // 4 regatones/topes antideslizantes negros bajo las esquinas de los patines
    const glideList: [number, number, number][] = [
      [-botX, 0.45, botZ - 3.6],
      [botX, 0.45, botZ - 3.6],
      [-botX, 0.45, -botZ + 3.6],
      [botX, 0.45, -botZ + 3.6],
    ];

    return {
      shellGeometry: createSculptedShellGeometry(),
      leftLoopGeometry: buildSideLoop(-1),
      rightLoopGeometry: buildSideLoop(1),
      footrestGeometry: footrestGeom,
      topCrossFrontGeometry: topCrossFrontGeom,
      topCrossBackGeometry: topCrossBackGeom,
      glides: glideList,
    };
  }, []);

  useEffect(() => {
    return () => {
      shellGeometry.dispose();
      leftLoopGeometry.dispose();
      rightLoopGeometry.dispose();
      footrestGeometry.dispose();
      topCrossFrontGeometry.dispose();
      topCrossBackGeometry.dispose();
    };
  }, [
    shellGeometry,
    leftLoopGeometry,
    rightLoopGeometry,
    footrestGeometry,
    topCrossFrontGeometry,
    topCrossBackGeometry,
  ]);

  return (
    <group position={[0, yBottom, 0]} scale={[scaleX, scaleY, scaleZ]}>
      {/* 1. Carcasa ergonómica monobloque (Polipropileno Verde Salvia Mate) */}
      <mesh geometry={shellGeometry} castShadow receiveShadow>
        <meshStandardMaterial
          color="#a8ba9d"
          roughness={0.48}
          metalness={0.03}
        />
      </mesh>

      {/* 2. Estructura metálica tubular fina tipo trineo (Acero pintado Verde Salvia) */}
      <mesh geometry={leftLoopGeometry} castShadow receiveShadow>
        <meshStandardMaterial
          color="#9cb091"
          roughness={0.34}
          metalness={0.22}
        />
      </mesh>
      <mesh geometry={rightLoopGeometry} castShadow receiveShadow>
        <meshStandardMaterial
          color="#9cb091"
          roughness={0.34}
          metalness={0.22}
        />
      </mesh>

      {/* 3. Anillo apoyapiés perimetral con inclinación diagonal hacia atrás */}
      <mesh geometry={footrestGeometry} castShadow receiveShadow>
        <meshStandardMaterial
          color="#9cb091"
          roughness={0.34}
          metalness={0.22}
        />
      </mesh>

      {/* 4. Travesaños estructurales bajo el asiento */}
      <mesh geometry={topCrossFrontGeometry} castShadow receiveShadow>
        <meshStandardMaterial
          color="#9cb091"
          roughness={0.36}
          metalness={0.22}
        />
      </mesh>
      <mesh geometry={topCrossBackGeometry} castShadow receiveShadow>
        <meshStandardMaterial
          color="#9cb091"
          roughness={0.36}
          metalness={0.22}
        />
      </mesh>

      {/* 5. 4 Regatones / Topes antideslizantes negros de apoyo al piso */}
      {glides.map((pos, idx) => (
        <mesh key={`glide-${idx}`} position={pos} castShadow receiveShadow>
          <boxGeometry args={[1.65, 0.9, 4.2]} />
          <meshStandardMaterial
            color="#232629"
            roughness={0.78}
            metalness={0.05}
          />
        </mesh>
      ))}
    </group>
  );
};
