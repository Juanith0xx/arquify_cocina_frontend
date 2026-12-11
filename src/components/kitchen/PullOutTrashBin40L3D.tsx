import React, { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

interface PullOutTrashBin40L3DProps {
  /** Elevación superior del piso interior del mueble (legsHeight + thickness) en cm */
  floorTopY: number;
  /** Ancho interior disponible del mueble en cm */
  innerW: number;
  /** Coordenada Z del borde frontal del casco (detrás de la puerta cerrada) en cm */
  carcassFrontZ: number;
  /** Coordenada Z del fondo interior (delante de la trasera) en cm */
  carcassRearZ: number;
  /** true si las bisagras de la puerta están a la derecha (el basurero se carga hacia la izquierda) */
  isRightHinge: boolean;
  /** true cuando el basurero está extraído hacia adelante */
  isOpen: boolean;
}

/**
 * Modelo 3D paramétrico del Basurero Reciclaje 2 Contenedores Extraíbles 40L (DPH SKU: DB20AS).
 * Dimensiones nominales ficha técnica: 335 mm ancho × 480 mm fondo × 420 mm alto (2 × 20L).
 * Montaje Hinge Door Type: fijado a piso del mueble, desplazado hacia el costado opuesto a bisagras.
 */
export const PullOutTrashBin40L3D: React.FC<PullOutTrashBin40L3DProps> = ({
  floorTopY,
  innerW,
  carcassFrontZ,
  carcassRearZ,
  isRightHinge,
  isOpen,
}) => {
  const slideGroupRef = useRef<THREE.Group>(null);

  // Dimensiones reales ficha técnica (cm), acotadas suavemente si el mueble es más angosto/corto
  const availableDepth = Math.max(20, carcassFrontZ - carcassRearZ - 1.0);
  const binW = Math.min(33.5, Math.max(20, innerW - 0.3));
  const binD = Math.min(48.0, availableDepth);
  const binH = 42.0;

  // Posición X cargada al costado opuesto a las bisagras (59 mm + L=110 mm = 169 mm desde pared opuesta)
  const halfInnerW = innerW / 2;
  const maxAbsX = Math.max(0, halfInnerW - binW / 2 - 0.15);
  const desiredCenterFromOppositeWall = 16.9; // 5.9 cm + 11.0 cm según ficha técnica
  const rawCenterX = isRightHinge
    ? -halfInnerW + desiredCenterFromOppositeWall
    : halfInnerW - desiredCenterFromOppositeWall;
  const centerX = Math.max(-maxAbsX, Math.min(maxAbsX, rawCenterX));

  // Posición Z: frente de la placa tirador a 1.0 cm detrás del canto frontal del casco
  const frontZ = carcassFrontZ - 1.0;
  const centerZ = frontZ - binD / 2;

  // Recorrido de extracción telescópica (~78% del fondo, ~37.5 cm)
  const pullOutDistance = Math.min(38.0, binD * 0.78);

  useFrame((_, delta) => {
    if (!slideGroupRef.current) return;
    const targetZ = isOpen ? pullOutDistance : 0;
    slideGroupRef.current.position.z = THREE.MathUtils.lerp(
      slideGroupRef.current.position.z,
      targetZ,
      Math.min(1, delta * 7.5)
    );
  });

  // Geometría estructural del marco y contenedores
  const railSpanHalf = Math.min(11.0, binW * 0.33); // L = 110 mm desde eje central
  const legThickness = 1.2;
  const topCoverH = 2.0;
  const runnerY = binH - topCoverH - 2.6; // altura de guías telescópicas bajo la cubierta fija
  const bucketH = 35.5;
  const bucketBottomY = 2.0;
  const bucketW = binW - 3.6;
  const bucketD = (binD - 5.2) / 2;
  const wallT = 0.55;

  const frontBucketZ = binD / 2 - 2.2 - bucketD / 2;
  const rearBucketZ = -binD / 2 + 1.8 + bucketD / 2;

  const renderOpenBucket = (zCenter: number, key: string) => (
    <group key={key} position={[0, bucketBottomY, zCenter]}>
      {/* Base del contenedor */}
      <mesh position={[0, wallT / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[bucketW - 1.0, wallT, bucketD - 0.8]} />
        <meshStandardMaterial color="#4b4e54" roughness={0.62} metalness={0.05} />
      </mesh>
      {/* Pared frontal */}
      <mesh position={[0, bucketH / 2, bucketD / 2 - wallT / 2]} castShadow receiveShadow>
        <boxGeometry args={[bucketW, bucketH, wallT]} />
        <meshStandardMaterial color="#585b61" roughness={0.55} metalness={0.06} />
      </mesh>
      {/* Pared trasera */}
      <mesh position={[0, bucketH / 2, -bucketD / 2 + wallT / 2]} castShadow receiveShadow>
        <boxGeometry args={[bucketW, bucketH, wallT]} />
        <meshStandardMaterial color="#585b61" roughness={0.55} metalness={0.06} />
      </mesh>
      {/* Pared izquierda */}
      <mesh position={[-bucketW / 2 + wallT / 2, bucketH / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[wallT, bucketH, bucketD - wallT * 2]} />
        <meshStandardMaterial color="#55585e" roughness={0.55} metalness={0.06} />
      </mesh>
      {/* Pared derecha */}
      <mesh position={[bucketW / 2 - wallT / 2, bucketH / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[wallT, bucketH, bucketD - wallT * 2]} />
        <meshStandardMaterial color="#55585e" roughness={0.55} metalness={0.06} />
      </mesh>
      {/* Reborde superior perimetral (labio de apoyo en marco) */}
      <mesh position={[0, bucketH - 0.4, bucketD / 2]} castShadow>
        <boxGeometry args={[bucketW + 1.1, 0.9, 1.0]} />
        <meshStandardMaterial color="#676b72" roughness={0.48} metalness={0.08} />
      </mesh>
      <mesh position={[0, bucketH - 0.4, -bucketD / 2]} castShadow>
        <boxGeometry args={[bucketW + 1.1, 0.9, 1.0]} />
        <meshStandardMaterial color="#676b72" roughness={0.48} metalness={0.08} />
      </mesh>
      <mesh position={[-bucketW / 2 - 0.25, bucketH - 0.4, 0]} castShadow>
        <boxGeometry args={[1.0, 0.9, bucketD + 0.8]} />
        <meshStandardMaterial color="#676b72" roughness={0.48} metalness={0.08} />
      </mesh>
      <mesh position={[bucketW / 2 + 0.25, bucketH - 0.4, 0]} castShadow>
        <boxGeometry args={[1.0, 0.9, bucketD + 0.8]} />
        <meshStandardMaterial color="#676b72" roughness={0.48} metalness={0.08} />
      </mesh>
    </group>
  );

  return (
    <group position={[centerX, floorTopY, centerZ]} name="dph-trash-bin-40l">
      {/* 1. ESTRUCTURA FIJA ANCLADA AL PISO DEL GABINETE */}
      <group name="trash-bin-fixed-frame">
        {/* Patas / bastidores en U izquierdo y derecho (anclados con 6 tornillos M4x25 al piso) */}
        {[-railSpanHalf, railSpanHalf].map((rx, idx) => (
          <group key={`fixed-leg-${idx}`} position={[rx, 0, 0]}>
            {/* Barra inferior apoyada sobre el piso */}
            <mesh position={[0, 0.45, 0]} castShadow receiveShadow>
              <boxGeometry args={[1.6, 0.9, binD - 4.0]} />
              <meshStandardMaterial color="#383a3f" roughness={0.45} metalness={0.45} />
            </mesh>
            {/* Parante vertical delantero */}
            <mesh position={[0, (binH - topCoverH) / 2, binD / 2 - 3.2]} castShadow>
              <boxGeometry args={[legThickness, binH - topCoverH, legThickness]} />
              <meshStandardMaterial color="#383a3f" roughness={0.45} metalness={0.45} />
            </mesh>
            {/* Parante vertical trasero */}
            <mesh position={[0, (binH - topCoverH) / 2, -binD / 2 + 3.2]} castShadow>
              <boxGeometry args={[legThickness, binH - topCoverH, legThickness]} />
              <meshStandardMaterial color="#383a3f" roughness={0.45} metalness={0.45} />
            </mesh>
          </group>
        ))}

        {/* Cubierta superior fija con bandeja porta-objetos */}
        <mesh position={[0, binH - topCoverH / 2, 0]} castShadow receiveShadow>
          <boxGeometry args={[binW, topCoverH, binD]} />
          <meshStandardMaterial color="#3d4045" roughness={0.5} metalness={0.12} />
        </mesh>
        {/* Reborde interior sutil en la cubierta superior */}
        <mesh position={[0, binH + 0.15, 0]} receiveShadow>
          <boxGeometry args={[binW - 3.0, 0.3, binD - 3.0]} />
          <meshStandardMaterial color="#2f3237" roughness={0.6} metalness={0.1} />
        </mesh>

        {/* Faldones laterales del cabezal fijo + rieles exteriores metálicos */}
        {[-1, 1].map((side) => (
          <group key={`fixed-runner-${side}`}>
            <mesh position={[side * (binW / 2 - 0.45), runnerY, 0]} castShadow>
              <boxGeometry args={[0.9, 4.4, binD - 0.6]} />
              <meshStandardMaterial color="#3b3e44" roughness={0.48} metalness={0.25} />
            </mesh>
            <mesh position={[side * (binW / 2 - 1.05), runnerY, 0]}>
              <boxGeometry args={[0.45, 3.2, binD - 2.0]} />
              <meshStandardMaterial color="#cbd5e1" roughness={0.28} metalness={0.78} />
            </mesh>
          </group>
        ))}
      </group>

      {/* 2. CARRO EXTRAÍBLE CON CORREDERAS TELESCÓPICAS Y 2 CONTENEDORES DE 20L */}
      <group ref={slideGroupRef} name="trash-bin-sliding-carriage">
        {/* Rieles telescópicos móviles metálicos (izq / der) */}
        {[-1, 1].map((side) => (
          <mesh
            key={`slide-runner-${side}`}
            position={[side * (binW / 2 - 1.35), runnerY, 0.4]}
            castShadow
          >
            <boxGeometry args={[0.55, 3.0, binD - 1.2]} />
            <meshStandardMaterial color="#d8dee9" roughness={0.25} metalness={0.82} />
          </mesh>
        ))}

        {/* Bastidor superior porta-contenedores */}
        <mesh position={[0, bucketBottomY + bucketH - 0.6, 0]} castShadow>
          <boxGeometry args={[binW - 2.8, 1.4, 1.6]} />
          <meshStandardMaterial color="#4b4e54" roughness={0.5} metalness={0.18} />
        </mesh>

        {/* Contenedor 20L Delantero y Contenedor 20L Trasero */}
        {renderOpenBucket(frontBucketZ, 'bin-20l-front')}
        {renderOpenBucket(rearBucketZ, 'bin-20l-rear')}

        {/* Placa frontal de extracción con tirador integrado (como en fotos referenciales) */}
        <group position={[0, bucketBottomY + bucketH - 5.2, binD / 2 - 0.6]}>
          <mesh castShadow receiveShadow>
            <boxGeometry args={[binW - 1.2, 11.5, 1.0]} />
            <meshStandardMaterial color="#666a71" roughness={0.46} metalness={0.08} />
          </mesh>
          {/* Rebaje superior ergonómico del tirador frontal */}
          <mesh position={[0, 6.2, -0.35]} castShadow>
            <boxGeometry args={[binW * 0.62, 1.4, 1.5]} />
            <meshStandardMaterial color="#585c63" roughness={0.5} metalness={0.08} />
          </mesh>
        </group>
      </group>
    </group>
  );
};
