import React, { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

interface BlindCornerKidney3DProps {
  /** Ancho total exterior del esquinero ciego (cm) */
  width: number;
  /** Profundidad total exterior del esquinero ciego (cm) */
  depth: number;
  /** Ancho total de cara ciega (zona ciega + ala frontal de escuadra, cm) */
  blindFaceW: number;
  /** Espesor de tablero (cm) */
  thickness: number;
  /** Espesor real de la trasera (cm) */
  backThicknessCm: number;
  /** Elevación superior del piso interior (legsHeight + thickness) en cm */
  floorTopY: number;
  /** Elevación inferior del cielo/travesaño o canal Gola en cm */
  ceilingBottomY: number;
  /**
   * Dirección de extracción del riñón según ficha Starax:
   * - 'left'  (Sol-Left):  puerta a la izquierda (-X), zona ciega a la derecha (+X)
   * - 'right' (Sağ-Right): puerta a la derecha (+X), zona ciega a la izquierda (-X)
   */
  direction: 'left' | 'right';
  /** true cuando el usuario activa la extracción demostrativa en 3D */
  isOpen: boolean;
}

/**
 * Genera los puntos 2D (en plano XY que luego rota -90° en X a XZ: +x -> +X, +y -> -Z, -y -> +Z)
 * de la bandeja orgánica tipo riñón Starax (850 × 475 mm nominal).
 * En sentido canónico `dir = +1` (right / Sağ): lóbulo ciego a -X, lóbulo puerta a +X.
 */
function buildKidneyContourPoints(
  trayW: number,
  trayD: number,
  dir: 1 | -1,
  inset = 0
): THREE.Vector2[] {
  const hw = Math.max(20, trayW / 2 - inset);
  const hd = Math.max(12, trayD / 2 - inset);

  // Puntos de control normalizados (nx in [-1..1], ny in [-1..1], donde +ny = hacia atrás -Z, -ny = hacia frente +Z)
  // Silueta fiel al plano en planta Starax: lóbulo ciego redondeado (-nx), cintura trasera suave,
  // lóbulo puerta más amplio (+nx) y escote frontal pronunciado para librar el riel B del panel ciego.
  const controlNorm: Array<[number, number]> = [
    [-0.98, 0.14],   // Extremo ciego izquierdo
    [-0.84, 0.72],   // Curva trasera-ciega
    [-0.46, 0.96],   // Cima lóbulo ciego trasero
    [-0.08, 0.66],   // Cintura trasera cóncava
    [0.34, 0.94],    // Cima lóbulo puerta trasero
    [0.78, 0.72],    // Curva trasera-puerta
    [0.99, 0.08],    // Extremo lado puerta
    [0.94, -0.58],   // Curva frontal-puerta
    [0.64, -0.96],   // Borde frontal extremo puerta
    [0.24, -0.78],   // Transición hacia escote frontal
    [-0.06, -0.34],  // Escote frontal cóncavo (zona riel B / brazo articulado)
    [-0.46, -0.46],  // Base frontal lóbulo ciego
    [-0.84, -0.32],  // Transición frontal-ciega
  ];

  const rawPts = controlNorm.map(([nx, ny]) => new THREE.Vector2(nx * hw * dir, ny * hd));
  // Mantener orientación antihoraria (CCW) al espejar para que las normales extruidas siempre apunten hacia afuera
  if (dir === -1) {
    rawPts.reverse();
  }

  const curve = new THREE.SplineCurve([...rawPts, rawPts[0]]);
  const sampled = curve.getPoints(72);
  // Quitar último punto duplicado antes de construir Shape
  sampled.pop();
  return sampled;
}

function buildKidneyShape(trayW: number, trayD: number, dir: 1 | -1, inset = 0): THREE.Shape {
  const pts = buildKidneyContourPoints(trayW, trayD, dir, inset);
  const shape = new THREE.Shape();
  if (pts.length === 0) return shape;
  shape.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) {
    shape.lineTo(pts[i].x, pts[i].y);
  }
  shape.closePath();
  return shape;
}

/**
 * Modelo 3D paramétrico del Esquinero Extraíble Tipo Riñón Starax (Puerta 45 cm, Antracita).
 * Ficha técnica: 850 × 475 × 600 mm · 2 bandejas independientes regulables en perfil acanalado (20 kg/estante).
 * Riel A en lateral lado puerta (26 mm desde frente) y Riel B en panel ciego (76 mm desde abertura).
 */
export const BlindCornerKidney3D: React.FC<BlindCornerKidney3DProps> = ({
  width,
  depth,
  blindFaceW,
  thickness,
  backThicknessCm,
  floorTopY,
  ceilingBottomY,
  direction,
  isOpen,
}) => {
  const dir: 1 | -1 = direction === 'right' ? 1 : -1;

  const lowerTrayRef = useRef<THREE.Group>(null);
  const upperTrayRef = useRef<THREE.Group>(null);

  const lowerArmARef = useRef<THREE.Mesh>(null);
  const lowerArmBRef = useRef<THREE.Mesh>(null);
  const upperArmARef = useRef<THREE.Mesh>(null);
  const upperArmBRef = useRef<THREE.Mesh>(null);

  const animProgressRef = useRef(0);

  // Dimensiones útiles del interior del mueble (cm)
  const innerH = Math.max(45, ceilingBottomY - floorTopY);
  const innerW = Math.max(60, width - thickness * 2);
  const zFrontCarcass = depth / 2 - thickness;
  const zBlindInner = depth / 2 - thickness * 2;
  const zRearInner = -depth / 2 + thickness + Math.max(0.3, backThicknessCm);
  const availDepth = Math.max(36, zBlindInner - zRearInner);

  // Medidas reales del mecanismo Starax (850 × 475 mm) con holgura segura si el casco es ajustado
  const trayW = Math.min(85.0, Math.max(54, innerW - 3.2));
  const trayD = Math.min(47.5, Math.max(34, availDepth - 2.6));

  // Posición de los 2 perfiles acanalados verticales (A en lateral puerta, B en panel ciego)
  const railH = Math.min(56.0, Math.max(40, innerH - 1.2));
  const xRailA = dir * (width / 2 - thickness - 1.1);
  const zRailA = zFrontCarcass - 2.6; // A = 26 mm desde canto frontal

  const xOpeningEdge = -dir * (width / 2 - blindFaceW);
  const rawXRailB = xOpeningEdge - dir * 7.6; // B = 76 mm desde borde abertura en panel ciego
  const minInnerX = -width / 2 + thickness + 2.0;
  const maxInnerX = width / 2 - thickness - 2.0;
  const xRailB = Math.max(minInnerX, Math.min(maxInnerX, rawXRailB));
  const zRailB = zBlindInner - 1.1;

  // Posición en reposo (cerrado) de las bandejas centradas dentro de la cavidad interior
  const restCenterX = dir * Math.min(2.2, Math.max(0, (innerW - trayW) * 0.22));
  const restCenterZ = zRearInner + 1.4 + trayD / 2;

  // Elevaciones regulables de los 2 estantes sobre el perfil acanalado de 560 mm
  const lowerTrayY = Math.max(10.5, Math.min(16, railH * 0.22));
  const upperTrayY = Math.max(lowerTrayY + 25, Math.min(railH - 10, railH * 0.72));

  // Puntos de anclaje locales bajo cada bandeja donde se articulan los brazos A y B
  const localAnchorA = useMemo(
    () => new THREE.Vector2(dir * (trayW * 0.31), trayD * 0.24),
    [dir, trayW, trayD]
  );
  const localAnchorB = useMemo(
    () => new THREE.Vector2(-dir * (trayW * 0.04), trayD * 0.08),
    [dir, trayW, trayD]
  );

  // Geometrías memorizadas de bandeja antracita + baranda perimetral metálica + parantes
  const trayGeos = useMemo(() => {
    const outerShape = buildKidneyShape(trayW, trayD, dir, 0);
    const lipGeo = new THREE.ExtrudeGeometry(outerShape, {
      depth: 2.0,
      bevelEnabled: true,
      bevelThickness: 0.22,
      bevelSize: 0.18,
      bevelSegments: 2,
      curveSegments: 48,
    });
    lipGeo.rotateX(-Math.PI / 2);

    const deckShape = buildKidneyShape(trayW, trayD, dir, 0.55);
    const deckGeo = new THREE.ExtrudeGeometry(deckShape, {
      depth: 1.0,
      bevelEnabled: false,
      curveSegments: 48,
    });
    deckGeo.rotateX(-Math.PI / 2);

    // Baranda perimetral tubular superior e intermedia
    const railPts2D = buildKidneyContourPoints(trayW, trayD, dir, 0.75);
    const railPts3D = railPts2D.map((p) => new THREE.Vector3(p.x, 0, -p.y));
    const railCurve = new THREE.CatmullRomCurve3(railPts3D, true);
    const topRailGeo = new THREE.TubeGeometry(railCurve, 84, 0.28, 10, true);
    const midRailGeo = new THREE.TubeGeometry(railCurve, 84, 0.2, 8, true);

    // 14 parantes verticales repartidos alrededor del perímetro
    const postCount = 14;
    const guardPosts: Array<{ x: number; z: number }> = [];
    for (let i = 0; i < postCount; i++) {
      const pt = railCurve.getPointAt(i / postCount);
      guardPosts.push({ x: pt.x, z: pt.z });
    }

    return { lipGeo, deckGeo, topRailGeo, midRailGeo, guardPosts };
  }, [trayW, trayD, dir]);

  // Ranuras del perfil vertical acanalado A&B (cotas Starax: 32, 48, 110..544 mm)
  const railSlotHeightsCm = useMemo(
    () => [3.2, 4.8, 11.0, 17.2, 23.4, 29.6, 35.8, 42.0, 48.2, 54.4].filter((h) => h < railH - 1),
    [railH]
  );

  // Cinemática de extracción curva tipo Starax/LeMans + actualización en tiempo real de brazos articulados
  useFrame((_, delta) => {
    const target = isOpen ? 1 : 0;
    const speed = Math.min(1, delta * 3.8);
    animProgressRef.current = THREE.MathUtils.lerp(animProgressRef.current, target, speed);
    const p = animProgressRef.current;

    const doorCenterTargetX =
      dir === 1
        ? (xOpeningEdge + (width / 2 - thickness)) / 2
        : (( -width / 2 + thickness) + xOpeningEdge) / 2;

    const updateTrayAndArms = (
      trayObj: THREE.Group | null,
      armAObj: THREE.Mesh | null,
      armBObj: THREE.Mesh | null,
      tFactor: number,
      trayY: number
    ) => {
      if (!trayObj) return;
      const t = Math.max(0, Math.min(1, p * tFactor));
      // Curva suave (smoothstep) para movimiento natural con cierre suave
      const s = t * t * (3 - 2 * t);

      // Traslación hacia el vano de la puerta (+X si right, -X si left) y hacia afuera (+Z)
      const shiftX = (doorCenterTargetX - restCenterX + dir * 10.5) * s;
      const shiftZ = (depth * 0.82 + 12.0) * s;
      // Rotación orgánica hacia afuera por la abertura de la puerta (ver diagrama planta Starax)
      const rotY = -dir * 0.72 * s;

      const curX = restCenterX + shiftX;
      const curZ = restCenterZ + shiftZ;

      trayObj.position.set(curX, trayY, curZ);
      trayObj.rotation.set(0, rotY, 0);

      // Actualizar brazo A (desde Riel A hasta anclaje A bajo bandeja)
      const cosR = Math.cos(rotY);
      const sinR = Math.sin(rotY);

      if (armAObj) {
        const ax = curX + localAnchorA.x * cosR + localAnchorA.y * sinR;
        const az = curZ - localAnchorA.x * sinR + localAnchorA.y * cosR;
        const dx = ax - xRailA;
        const dz = az - zRailA;
        const len = Math.max(2, Math.hypot(dx, dz));
        armAObj.position.set((xRailA + ax) / 2, trayY - 1.5, (zRailA + az) / 2);
        armAObj.rotation.set(0, -Math.atan2(dz, dx), 0);
        armAObj.scale.set(len, 1, 1);
      }

      if (armBObj) {
        const bx = curX + localAnchorB.x * cosR + localAnchorB.y * sinR;
        const bz = curZ - localAnchorB.x * sinR + localAnchorB.y * cosR;
        const dx = bx - xRailB;
        const dz = bz - zRailB;
        const len = Math.max(2, Math.hypot(dx, dz));
        armBObj.position.set((xRailB + bx) / 2, trayY - 2.4, (zRailB + bz) / 2);
        armBObj.rotation.set(0, -Math.atan2(dz, dx), 0);
        armBObj.scale.set(len, 1, 1);
      }
    };

    // Bandeja inferior sale al 100% y bandeja superior al 52% para visualizar ambos niveles sin oclusión (igual a foto ref.)
    updateTrayAndArms(lowerTrayRef.current, lowerArmARef.current, lowerArmBRef.current, 1.0, lowerTrayY);
    updateTrayAndArms(upperTrayRef.current, upperArmARef.current, upperArmBRef.current, 0.52, upperTrayY);
  });

  const renderVerticalRail = (xPos: number, zPos: number, key: string, rotY = 0) => (
    <group key={key} position={[xPos, 0, zPos]} rotation={[0, rotY, 0]}>
      {/* Perfil vertical acanalado de acero antracita (560 mm) */}
      <mesh position={[0, railH / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[2.0, railH, 2.6]} />
        <meshStandardMaterial color="#1f2228" roughness={0.42} metalness={0.65} />
      </mesh>
      {/* Placa base de apoyo sobre piso */}
      <mesh position={[0, 0.25, 0]}>
        <boxGeometry args={[2.6, 0.5, 3.4]} />
        <meshStandardMaterial color="#181a1f" roughness={0.45} metalness={0.6} />
      </mesh>
      {/* Ranuras de regulación de altura según esquema A-2 Starax */}
      {railSlotHeightsCm.map((sy, idx) => (
        <mesh key={`${key}-slot-${idx}`} position={[0, sy, 1.32]}>
          <boxGeometry args={[0.7, 0.85, 0.08]} />
          <meshStandardMaterial color="#0b0c0e" roughness={0.85} metalness={0.2} />
        </mesh>
      ))}
    </group>
  );

  const renderKidneyTray = (refObj: React.RefObject<THREE.Group | null>, initY: number, key: string) => (
    <group key={key} ref={refObj} position={[restCenterX, initY, restCenterZ]}>
      {/* Base perimetral antracita mate */}
      <mesh geometry={trayGeos.lipGeo} position={[0, -0.4, 0]} castShadow receiveShadow>
        <meshStandardMaterial color="#2b2e35" roughness={0.55} metalness={0.25} />
      </mesh>
      {/* Superficie antideslizante interior antracita */}
      <mesh geometry={trayGeos.deckGeo} position={[0, 0.95, 0]} castShadow receiveShadow>
        <meshStandardMaterial color="#3c4048" roughness={0.72} metalness={0.08} />
      </mesh>
      {/* Baranda perimetral superior metálica antracita */}
      <mesh geometry={trayGeos.topRailGeo} position={[0, 6.2, 0]} castShadow>
        <meshStandardMaterial color="#1e2127" roughness={0.38} metalness={0.68} />
      </mesh>
      {/* Baranda intermedia de contención */}
      <mesh geometry={trayGeos.midRailGeo} position={[0, 3.4, 0]} castShadow>
        <meshStandardMaterial color="#22252c" roughness={0.4} metalness={0.65} />
      </mesh>
      {/* Parantes verticales de la galería perimetral */}
      {trayGeos.guardPosts.map((pt, idx) => (
        <mesh key={`k-post-${idx}`} position={[pt.x, 3.8, pt.z]} castShadow>
          <cylinderGeometry args={[0.19, 0.19, 5.2, 8]} />
          <meshStandardMaterial color="#1e2127" roughness={0.38} metalness={0.68} />
        </mesh>
      ))}
      {/* Carcasa inferior de anclaje de brazos articulados (cierre suave) */}
      <mesh position={[localAnchorA.x, -1.2, localAnchorA.y]} castShadow>
        <cylinderGeometry args={[2.1, 2.3, 1.3, 16]} />
        <meshStandardMaterial color="#191b20" roughness={0.45} metalness={0.55} />
      </mesh>
      <mesh position={[localAnchorB.x, -1.8, localAnchorB.y]} castShadow>
        <cylinderGeometry args={[2.0, 2.2, 1.6, 16]} />
        <meshStandardMaterial color="#191b20" roughness={0.45} metalness={0.55} />
      </mesh>
    </group>
  );

  return (
    <group position={[0, floorTopY, 0]} name={`starax-blind-corner-kidney-${direction}`}>
      {/* Riel vertical A (lateral lado puerta, a 26 mm del frente) */}
      {renderVerticalRail(xRailA, zRailA, 'rail-a', dir === 1 ? -Math.PI / 2 : Math.PI / 2)}
      {/* Riel vertical B (cara interior panel ciego, a 76 mm del vano puerta) */}
      {renderVerticalRail(xRailB, zRailB, 'rail-b', Math.PI)}

      {/* Brazos articulados nivel inferior */}
      <mesh ref={lowerArmARef} position={[xRailA, lowerTrayY - 1.5, zRailA]} castShadow>
        <boxGeometry args={[1, 1.6, 1.2]} />
        <meshStandardMaterial color="#1a1d22" roughness={0.42} metalness={0.68} />
      </mesh>
      <mesh ref={lowerArmBRef} position={[xRailB, lowerTrayY - 2.4, zRailB]} castShadow>
        <boxGeometry args={[1, 1.4, 1.1]} />
        <meshStandardMaterial color="#23272e" roughness={0.44} metalness={0.62} />
      </mesh>

      {/* Brazos articulados nivel superior */}
      <mesh ref={upperArmARef} position={[xRailA, upperTrayY - 1.5, zRailA]} castShadow>
        <boxGeometry args={[1, 1.6, 1.2]} />
        <meshStandardMaterial color="#1a1d22" roughness={0.42} metalness={0.68} />
      </mesh>
      <mesh ref={upperArmBRef} position={[xRailB, upperTrayY - 2.4, zRailB]} castShadow>
        <boxGeometry args={[1, 1.4, 1.1]} />
        <meshStandardMaterial color="#23272e" roughness={0.44} metalness={0.62} />
      </mesh>

      {/* 2 Bandejas independientes tipo riñón color antracita */}
      {renderKidneyTray(lowerTrayRef, lowerTrayY, 'kidney-tray-lower')}
      {renderKidneyTray(upperTrayRef, upperTrayY, 'kidney-tray-upper')}
    </group>
  );
};
