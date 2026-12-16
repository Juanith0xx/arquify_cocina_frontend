import React, { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

interface CornerCarousel270_3DProps {
  /** Ancho total del esquinero en L (muro fondo, cm) */
  width: number;
  /** Profundidad total del esquinero en L (muro izquierdo, cm) */
  depth: number;
  /** Coordenada X interior del vértice en L (detrás de puerta izq., cm) */
  innerCarcassX: number;
  /** Coordenada Z interior del vértice en L (detrás de puerta der., cm) */
  innerCarcassZ: number;
  /** Espesor de tablero en cm */
  thickness: number;
  /** Elevación superior del piso interior (legsHeight + thickness) en cm */
  floorTopY: number;
  /** Elevación inferior del cielo/amarres superiores (legsHeight + cabH - thickness) en cm */
  ceilingBottomY: number;
  /** true cuando el usuario activa la rotación demostrativa 270° en 3D */
  isOpen: boolean;
  /** Acabado de la rotonda: antracita (bandeja sólida MDF+acero) o cromada (varilla de acero cromado) */
  variant?: 'anthracite' | 'chrome';
}

/**
 * Construye una forma 2D de sector circular de 270° (en el plano XY que luego rota -90° en X a XZ)
 * dejando libre el cuadrante (+X, +Z) correspondiente al vano de las puertas bi-fold.
 */
function build270TrayShape(outerR: number, hubR: number): THREE.Shape {
  const shape = new THREE.Shape();
  // En plano Shape (x, y) rotado -90° en X: +x -> +X, +y -> -Z, -y -> +Z.
  // El cuadrante abierto (+X, +Z) corresponde a x > 0, y < 0 (ángulos 3π/2..2π).
  // El sector sólido 270° va desde θ = 0 hasta θ = 3π/2 en sentido antihorario.
  const cornerChamfer = 1.6;
  shape.moveTo(hubR, 0);
  shape.lineTo(outerR - cornerChamfer, 0);
  shape.quadraticCurveTo(outerR, 0, outerR, cornerChamfer);
  shape.absarc(0, 0, outerR, Math.atan2(cornerChamfer, outerR), (3 * Math.PI) / 2 - Math.atan2(cornerChamfer, outerR), false);
  shape.quadraticCurveTo(0, -outerR, 0, -(outerR - cornerChamfer));
  shape.lineTo(0, -hubR);
  // Curva suave rodeando el eje central hacia el punto inicial (hubR, 0)
  shape.absarc(0, 0, hubR, (3 * Math.PI) / 2, 2 * Math.PI, false);
  return shape;
}

/**
 * Construye el aro/baranda perimetral superior hueco de 270° (perfil plano de acero antracita).
 */
function build270RimShape(outerR: number, innerOffset: number, hubR: number): THREE.Shape {
  const outer = build270TrayShape(outerR, hubR);

  // Contorno interior desplazado hacia adentro `w` en todos los bordes (arco 270°,
  // ambos cantos rectos del vano en 90° y arco del eje central) para evitar que el
  // agujero cruce el perímetro exterior y genere triángulos espurios en el sacado.
  const w = Math.max(0.2, Math.min(innerOffset, hubR - 0.6));
  const innerR = Math.max(hubR + 2, outerR - w);
  const innerHubR = Math.max(0.5, hubR - w);

  const outerStraightLen = Math.sqrt(Math.max(1, innerR * innerR - w * w));
  const hubStraightLen = Math.sqrt(Math.max(0.01, innerHubR * innerHubR - w * w));
  const innerCornerFillet = Math.min(1.0, Math.max(0.3, (outerStraightLen - hubStraightLen) * 0.15));

  const arcStartY = w + innerCornerFillet;
  const arcStartX = Math.sqrt(Math.max(1, innerR * innerR - arcStartY * arcStartY));
  const arcStartAngle = Math.atan2(arcStartY, arcStartX);
  const arcEndAngle = (3 * Math.PI) / 2 - arcStartAngle;
  const hubEdgeAngle = Math.asin(Math.min(0.99, w / innerHubR));

  // Agujero en sentido horario (CW) estrictamente contenido dentro de `outer`
  const hole = new THREE.Path();
  hole.moveTo(hubStraightLen, w);
  hole.absarc(0, 0, innerHubR, 2 * Math.PI + hubEdgeAngle, (3 * Math.PI) / 2 - hubEdgeAngle, true);
  hole.lineTo(-w, -(outerStraightLen - innerCornerFillet));
  hole.quadraticCurveTo(-w, -outerStraightLen, -arcStartY, -arcStartX);
  hole.absarc(0, 0, innerR, arcEndAngle, arcStartAngle, true);
  hole.quadraticCurveTo(outerStraightLen, w, outerStraightLen - innerCornerFillet, w);
  hole.lineTo(hubStraightLen, w);

  outer.holes.push(hole);
  return outer;
}

/**
 * Modelo 3D paramétrico de la Rotonda Esquinera 270° (DPH · Ref. ROT270-ANT antracita / ROT270-CRO cromada).
 * Ficha técnica: Ø 710 mm (R = 355 mm), eje central telescópico 560–790 mm, 2 bandejas giratorias independientes.
 */
export const CornerCarousel270_3D: React.FC<CornerCarousel270_3DProps> = ({
  width,
  depth,
  innerCarcassX,
  innerCarcassZ,
  thickness,
  floorTopY,
  ceilingBottomY,
  isOpen,
  variant = 'anthracite',
}) => {
  const isChrome = variant === 'chrome';
  const lowerTrayRef = useRef<THREE.Group>(null);
  const upperTrayRef = useRef<THREE.Group>(null);

  const innerH = Math.max(40, ceilingBottomY - floorTopY);
  // Radio real fijo según ficha técnica: Ø 710 mm -> R = 35.5 cm (limitado suavemente solo si hubiera un caso extremo)
  const xMin = -width / 2 + thickness;
  const xMax = width / 2 - thickness;
  const zMin = -depth / 2 + thickness;
  const zMax = depth / 2 - thickness;
  const maxSafeR = Math.max(20, Math.min((xMax - xMin) / 2 - 1.2, (zMax - zMin) / 2 - 1.2));
  const trayR = Math.min(35.5, maxSafeR);
  const hubR = 4.6;

  // Posición calibrada del eje central sobre el piso en L: centrado detrás del vértice de puertas con holgura perimetral
  const minPoleX = xMin + trayR + 1.2;
  const maxPoleX = xMax - trayR - 1.2;
  const minPoleZ = zMin + trayR + 1.2;
  const maxPoleZ = zMax - trayR - 1.2;

  const targetPoleX = innerCarcassX - 8.5;
  const targetPoleZ = innerCarcassZ - 8.5;

  const poleX =
    minPoleX <= maxPoleX
      ? Math.max(minPoleX, Math.min(maxPoleX, targetPoleX))
      : (xMin + xMax) / 2;
  const poleZ =
    minPoleZ <= maxPoleZ
      ? Math.max(minPoleZ, Math.min(maxPoleZ, targetPoleZ))
      : (zMin + zMax) / 2;

  // Elevaciones de las 2 bandejas independientes dentro de la altura útil del eje
  const lowerTrayY = Math.max(10.5, Math.min(18, innerH * 0.21));
  const upperTrayY = Math.max(lowerTrayY + 24, Math.min(innerH - 15, innerH * 0.64));

  const geometries = useMemo(() => {
    if (isChrome) return null;
    const deckShape = build270TrayShape(trayR - 0.35, hubR);
    const deckGeo = new THREE.ExtrudeGeometry(deckShape, {
      depth: 1.15,
      bevelEnabled: true,
      bevelThickness: 0.15,
      bevelSize: 0.15,
      bevelSegments: 2,
      curveSegments: 48,
    });
    deckGeo.rotateX(-Math.PI / 2);

    const lowerLipShape = build270TrayShape(trayR, hubR);
    const lowerLipGeo = new THREE.ExtrudeGeometry(lowerLipShape, {
      depth: 2.1,
      bevelEnabled: true,
      bevelThickness: 0.2,
      bevelSize: 0.15,
      bevelSegments: 2,
      curveSegments: 48,
    });
    lowerLipGeo.rotateX(-Math.PI / 2);

    const railRimShape = build270RimShape(trayR, 0.55, hubR + 0.15);
    const railRimGeo = new THREE.ExtrudeGeometry(railRimShape, {
      depth: 1.05,
      bevelEnabled: false,
      curveSegments: 48,
    });
    railRimGeo.rotateX(-Math.PI / 2);

    return { deckGeo, lowerLipGeo, railRimGeo };
  }, [trayR, hubR, isChrome]);

  // Geometrías de varilla de acero cromado (Ø 710 mm, 270°, rejilla concéntrica + radial + baranda perimetral)
  const chromeWireData = useMemo(() => {
    if (!isChrome) return null;
    const arc270 = (3 * Math.PI) / 2;
    const hubWireR = hubR + 0.6;
    const ringCount = 10;
    const ringGeos: THREE.TorusGeometry[] = [];
    for (let i = 0; i < ringCount; i++) {
      const r = hubWireR + 1.8 + ((trayR - hubWireR - 1.8) * i) / (ringCount - 1);
      const tubeR = i === ringCount - 1 ? 0.22 : 0.15;
      const g = new THREE.TorusGeometry(r, tubeR, 8, 48, arc270);
      g.rotateX(-Math.PI / 2);
      ringGeos.push(g);
    }

    const baseHubRingGeo = new THREE.TorusGeometry(hubWireR, 0.2, 8, 28);
    baseHubRingGeo.rotateX(-Math.PI / 2);

    const topArcGeo = new THREE.TorusGeometry(trayR, 0.28, 10, 56, arc270);
    topArcGeo.rotateX(-Math.PI / 2);

    const topHubArcGeo = new THREE.TorusGeometry(hubWireR, 0.28, 10, 16, Math.PI / 2);
    topHubArcGeo.rotateZ(arc270);
    topHubArcGeo.rotateX(-Math.PI / 2);

    const spokeLen = trayR - hubWireR;
    const spokeMid = (hubWireR + trayR) / 2;
    const radialSpokes = [0, Math.PI / 4, Math.PI / 2, (3 * Math.PI) / 4, Math.PI, (5 * Math.PI) / 4, arc270].map(
      (theta, idx) => ({
        x: spokeMid * Math.cos(theta),
        z: -spokeMid * Math.sin(theta),
        rotY: theta,
        isEdge: idx === 0 || idx === 6,
      })
    );

    const verticalPosts: Array<{ x: number; z: number }> = [];
    for (let i = 0; i <= 12; i++) {
      const theta = (arc270 * i) / 12;
      verticalPosts.push({ x: trayR * Math.cos(theta), z: -trayR * Math.sin(theta) });
    }
    [0, 0.2, 0.4, 0.6, 0.8].forEach((f) => {
      const dist = hubWireR + (trayR - hubWireR) * f;
      verticalPosts.push({ x: dist, z: 0 });
      verticalPosts.push({ x: 0, z: dist });
    });

    return {
      ringGeos,
      baseHubRingGeo,
      topArcGeo,
      topHubArcGeo,
      spokeLen,
      spokeMid,
      radialSpokes,
      verticalPosts,
    };
  }, [trayR, hubR, isChrome]);

  // Posiciones de postes verticales de la baranda perimetral (arco 270° + 2 cantos rectos)
  const guardPosts = useMemo(() => {
    const posts: Array<{ x: number; z: number; rotY: number }> = [];
    const rPost = trayR - 0.3;
    const arcAngles = [0.12, 0.58, 1.05, 1.57, 2.09, 2.62, 3.14, 3.66, 4.18, 4.59];
    arcAngles.forEach((theta) => {
      // Mapeo shape (cos, sin) -> mundo (cos, -sin)
      const px = rPost * Math.cos(theta);
      const pz = -rPost * Math.sin(theta);
      posts.push({ x: px, z: pz, rotY: theta });
    });
    // Postes en los 2 cantos rectos frontales (hacia el vano de puerta)
    const radialFractions = [0.35, 0.68];
    radialFractions.forEach((f) => {
      const dist = hubR + (trayR - hubR) * f;
      posts.push({ x: dist, z: -0.25, rotY: Math.PI / 2 });
      posts.push({ x: -0.25, z: dist, rotY: 0 });
    });
    return posts;
  }, [trayR, hubR]);

  useFrame((_, delta) => {
    const speed = Math.min(1, delta * 4.5);
    if (lowerTrayRef.current) {
      const targetLower = isOpen ? -Math.PI * 0.52 : 0;
      lowerTrayRef.current.rotation.y = THREE.MathUtils.lerp(
        lowerTrayRef.current.rotation.y,
        targetLower,
        speed
      );
    }
    if (upperTrayRef.current) {
      const targetUpper = isOpen ? -Math.PI * 0.78 : 0;
      upperTrayRef.current.rotation.y = THREE.MathUtils.lerp(
        upperTrayRef.current.rotation.y,
        targetUpper,
        speed
      );
    }
  });

  const renderTray = (refObj: React.RefObject<THREE.Group | null>, yPos: number, key: string) => (
    <group key={key} ref={refObj} position={[0, yPos, 0]}>
      {isChrome && chromeWireData ? (
        <>
          {/* Anillos concéntricos de varilla de acero cromado (base de cesta 270°) */}
          {chromeWireData.ringGeos.map((ringGeo, idx) => (
            <mesh key={`wire-ring-${idx}`} geometry={ringGeo} position={[0, 0.2, 0]} castShadow>
              <meshStandardMaterial color="#e6ecf2" roughness={0.16} metalness={0.92} />
            </mesh>
          ))}
          {/* Anillo interior junto al buje central */}
          <mesh geometry={chromeWireData.baseHubRingGeo} position={[0, 0.2, 0]} castShadow>
            <meshStandardMaterial color="#e6ecf2" roughness={0.16} metalness={0.92} />
          </mesh>
          {/* Radios estructurales inferiores de soporte (0°..270° cada 45°) */}
          {chromeWireData.radialSpokes.map((sp, idx) => (
            <mesh
              key={`wire-spoke-${idx}`}
              position={[sp.x, -0.05, sp.z]}
              rotation={[0, sp.rotY, Math.PI / 2]}
              castShadow
            >
              <cylinderGeometry args={[sp.isEdge ? 0.24 : 0.2, sp.isEdge ? 0.24 : 0.2, chromeWireData.spokeLen, 8]} />
              <meshStandardMaterial color="#e6ecf2" roughness={0.16} metalness={0.92} />
            </mesh>
          ))}
          {/* Baranda perimetral superior de varilla cromada (arco 270° + cantos rectos + curva buje) */}
          <mesh geometry={chromeWireData.topArcGeo} position={[0, 6.2, 0]} castShadow>
            <meshStandardMaterial color="#eef3f8" roughness={0.14} metalness={0.94} />
          </mesh>
          <mesh geometry={chromeWireData.topHubArcGeo} position={[0, 6.2, 0]} castShadow>
            <meshStandardMaterial color="#eef3f8" roughness={0.14} metalness={0.94} />
          </mesh>
          <mesh
            position={[chromeWireData.spokeMid, 6.2, 0]}
            rotation={[0, 0, Math.PI / 2]}
            castShadow
          >
            <cylinderGeometry args={[0.28, 0.28, chromeWireData.spokeLen, 10]} />
            <meshStandardMaterial color="#eef3f8" roughness={0.14} metalness={0.94} />
          </mesh>
          <mesh
            position={[0, 6.2, chromeWireData.spokeMid]}
            rotation={[Math.PI / 2, 0, 0]}
            castShadow
          >
            <cylinderGeometry args={[0.28, 0.28, chromeWireData.spokeLen, 10]} />
            <meshStandardMaterial color="#eef3f8" roughness={0.14} metalness={0.94} />
          </mesh>
          {/* Parantes verticales de la galería perimetral cromada */}
          {chromeWireData.verticalPosts.map((pt, idx) => (
            <mesh key={`wire-post-${idx}`} position={[pt.x, 3.2, pt.z]} castShadow>
              <cylinderGeometry args={[0.2, 0.2, 6.0, 8]} />
              <meshStandardMaterial color="#e6ecf2" roughness={0.16} metalness={0.92} />
            </mesh>
          ))}
        </>
      ) : geometries ? (
        <>
          {/* Base estructural antracita de la bandeja */}
          <mesh geometry={geometries.lowerLipGeo} position={[0, -0.8, 0]} castShadow receiveShadow>
            <meshStandardMaterial color="#353942" roughness={0.55} metalness={0.22} />
          </mesh>
          {/* Superficie interior MDF antideslizante antracita */}
          <mesh geometry={geometries.deckGeo} position={[0, 0.9, 0]} castShadow receiveShadow>
            <meshStandardMaterial color="#4b505a" roughness={0.68} metalness={0.08} />
          </mesh>
          {/* Baranda perimetral superior plana en acero antracita */}
          <mesh geometry={geometries.railRimGeo} position={[0, 6.2, 0]} castShadow>
            <meshStandardMaterial color="#25282f" roughness={0.4} metalness={0.58} />
          </mesh>
          {/* Baranda intermedia de refuerzo (perfil fino perimetral) */}
          <mesh geometry={geometries.railRimGeo} position={[0, 2.0, 0]} castShadow>
            <meshStandardMaterial color="#2a2d35" roughness={0.42} metalness={0.55} />
          </mesh>
          {/* Postes verticales de la galería perimetral */}
          {guardPosts.map((pt, idx) => (
            <mesh
              key={`post-${idx}`}
              position={[pt.x, 4.1, pt.z]}
              rotation={[0, pt.rotY, 0]}
              castShadow
            >
              <boxGeometry args={[0.35, 5.2, 0.9]} />
              <meshStandardMaterial color="#25282f" roughness={0.4} metalness={0.58} />
            </mesh>
          ))}
        </>
      ) : null}
      {/* Buje central plástico / tuerca estriada de regulación sobre el eje */}
      <mesh position={[0, 0.2, 0]} castShadow>
        <cylinderGeometry args={[3.4, 3.8, 2.6, 24]} />
        <meshStandardMaterial color="#7b8fa6" roughness={0.48} metalness={0.12} />
      </mesh>
      <mesh position={[0, 3.0, 0]} castShadow>
        <cylinderGeometry args={[2.5, 3.2, 3.2, 20]} />
        <meshStandardMaterial color="#67798e" roughness={0.5} metalness={0.15} />
      </mesh>
      <mesh position={[0, -1.6, 0]} castShadow>
        <cylinderGeometry args={[2.8, 2.5, 1.6, 20]} />
        <meshStandardMaterial color="#7b8fa6" roughness={0.48} metalness={0.12} />
      </mesh>
    </group>
  );

  // Orificios de regulación de altura a lo largo del tubo central de acero
  const adjustmentHoleYs = useMemo(() => {
    const ys: number[] = [];
    for (let y = 7; y < innerH - 14; y += 4.5) {
      ys.push(y);
    }
    return ys;
  }, [innerH]);

  const lowerTubeH = Math.min(innerH - 4, Math.max(38, innerH * 0.78));
  const upperTubeH = Math.max(8, innerH - lowerTubeH + 6);

  return (
    <group position={[poleX, floorTopY, poleZ]} name="dph-corner-carousel-270">
      {/* Brida circular de fijación a piso (acero inoxidable con tornillos) */}
      <mesh position={[0, 0.22, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[4.4, 4.6, 0.45, 28]} />
        <meshStandardMaterial color="#cfd6df" roughness={0.26} metalness={0.86} />
      </mesh>
      {[0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2].map((ang, idx) => (
        <mesh
          key={`floor-screw-${idx}`}
          position={[Math.cos(ang) * 3.3, 0.5, Math.sin(ang) * 3.3]}
        >
          <cylinderGeometry args={[0.35, 0.35, 0.18, 10]} />
          <meshStandardMaterial color="#94a3b8" roughness={0.35} metalness={0.85} />
        </mesh>
      ))}

      {/* Tubo principal inferior de acero inoxidable */}
      <mesh position={[0, lowerTubeH / 2, 0]} castShadow>
        <cylinderGeometry args={[1.65, 1.65, lowerTubeH, 24]} />
        <meshStandardMaterial color="#d8dfe8" roughness={0.22} metalness={0.88} />
      </mesh>

      {/* Perforaciones de regulación en tubo inferior */}
      {adjustmentHoleYs.map((hy, idx) => (
        <mesh key={`hole-${idx}`} position={[1.15, hy, 1.15]} rotation={[0, Math.PI / 4, Math.PI / 2]}>
          <cylinderGeometry args={[0.26, 0.26, 0.25, 10]} />
          <meshStandardMaterial color="#1e2229" roughness={0.8} metalness={0.2} />
        </mesh>
      ))}

      {/* Tubo telescópico superior de acero (ajuste 560–790 mm) */}
      <mesh position={[0, innerH - upperTubeH / 2, 0]} castShadow>
        <cylinderGeometry args={[1.38, 1.38, upperTubeH, 24]} />
        <meshStandardMaterial color="#e2e8f0" roughness={0.2} metalness={0.9} />
      </mesh>

      {/* Brida superior de anclaje al techo/cielo del mueble */}
      <mesh position={[0, innerH - 0.25, 0]} castShadow>
        <cylinderGeometry args={[4.2, 4.2, 0.5, 24]} />
        <meshStandardMaterial color="#cfd6df" roughness={0.26} metalness={0.86} />
      </mesh>

      {/* 2 Bandejas giratorias independientes de 270° color antracita */}
      {renderTray(lowerTrayRef, lowerTrayY, 'carousel-tray-lower')}
      {renderTray(upperTrayRef, upperTrayY, 'carousel-tray-upper')}
    </group>
  );
};
