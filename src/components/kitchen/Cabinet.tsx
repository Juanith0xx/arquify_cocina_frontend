import React, { useRef, useState, useMemo, useEffect } from 'react';
import { CabinetType, useKitchenStore, getCabinetLabel } from '../../store/kitchenStore';
import { useStore } from '../../store';
import { useAdminStore } from '../../store/adminStore';
import { Edges, Line, Text, Billboard, Html } from '@react-three/drei';
import { Maximize2, Check } from 'lucide-react';
import { Board } from '../Board';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { useCursor } from '@react-three/drei';
import { getNominalSlideLength } from '../../utils/manufacturing';
import { getProvelcarX175Geometry, getProvelcarX176Geometry } from '../../utils/kitchenGola3D';
import { StoveFDVUnique90 } from './decoration/StoveFDVUnique90';
import { FridgeFDVSignatureSBS } from './decoration/FridgeFDVSignatureSBS';
import { PlantDecoration } from './decoration/PlantDecoration';
import { DishwasherFDVActive12C } from './decoration/DishwasherFDVActive12C';
import { BarStoolDecoration } from './decoration/BarStoolDecoration';
import { KitchenHandle3D } from './KitchenHandle3D';
import { GolaCornerJoint3D } from './GolaCornerJoint3D';
import { PullOutTrashBin40L3D } from './PullOutTrashBin40L3D';
import { CornerCarousel270_3D } from './CornerCarousel270_3D';
import { BlindCornerKidney3D } from './BlindCornerKidney3D';
import {
   hasCabinetAccessory,
   hasBlindCornerKidneyAccessory,
   getRequiredBlindCornerDoorHingeSide,
} from '../../types/accessories';
import { getResolvedCabinetShelfElevations, getDrawerBottomSpecs } from '../../utils/kitchenManufacturing';
import { findPerpendicularCabinetForCorner, getCornerFillerDims, isCornerBlindVariant } from '../../utils/kitchenCollision';
import { AssemblyCabinetIdProvider, useAssemblyHighlight, useAssemblyBoardStyle } from './AssemblyHighlightContext';
import { HAFELE_MINIFIX_SPEC, computeEdgeMinifixLayout } from '../../utils/minifixSystemRules';
import {
  detectContinuousCabinetRuns,
  getRunEffectiveRegruesoCm,
  computeLateralRegruesoDropCm,
} from '../../utils/countertopNesting';
import { KitchenDimensionPill, formatDimCm } from './KitchenRunDimensions';

/**
 * Lateral continuo con rebaje CNC para paso continuo del Riel Gola (pieza única extruida sin costuras).
 */
export function NotchedLateralBoard({
  position,
  thickness,
  cabH,
  bodyDepth,
  notchDepth,
  notchHeight,
  colorProps,
  notchYFromBottom,
  midNotchCenterYFromBottom,
  midNotchDepth = 2.0,
  midNotchHeight = 5.0,
  assemblyPartKey,
}: {
  position: [number, number, number];
  thickness: number;
  cabH: number;
  bodyDepth: number;
  notchDepth: number;
  notchHeight: number;
  colorProps: any;
  notchYFromBottom?: number;
  midNotchCenterYFromBottom?: number;
  midNotchDepth?: number;
  midNotchHeight?: number;
  assemblyPartKey?: string;
}) {
  const [texture, setTexture] = useState<THREE.Texture | null>(null);

  useEffect(() => {
    let active = true;
    if (colorProps?.textureUrl) {
      const loader = new THREE.TextureLoader();
      loader.setCrossOrigin('anonymous');
      loader.load(colorProps.textureUrl, (tex) => {
        if (!active) {
          tex.dispose();
          return;
        }
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(bodyDepth / 183, cabH / 244);
        setTexture(tex);
      });
    } else {
      setTexture(null);
    }
    return () => {
      active = false;
    };
  }, [colorProps?.textureUrl, bodyDepth, cabH]);

  const geom = useMemo(() => {
    const shape = new THREE.Shape();
    const zMin = -bodyDepth / 2;
    const zMax = bodyDepth / 2;
    const yMin = -cabH / 2;
    const yMax = cabH / 2;

    if (notchYFromBottom !== undefined) {
      // Destaje intermedio CNC en el frente (zMax) a la cota notchYFromBottom desde la base del casco
      const yNotchTop = Math.min(yMax, yMin + notchYFromBottom);
      const yNotchBottom = Math.max(yMin, yNotchTop - notchHeight);

      shape.moveTo(zMin, yMin);
      shape.lineTo(zMin, yMax);
      shape.lineTo(zMax, yMax);
      shape.lineTo(zMax, yNotchTop);
      shape.lineTo(zMax - notchDepth, yNotchTop);
      shape.lineTo(zMax - notchDepth, yNotchBottom);
      shape.lineTo(zMax, yNotchBottom);
      shape.lineTo(zMax, yMin);
      shape.closePath();
    } else {
      // Destaje superior en el frente (zMax) para muebles base e islas (+ destaje intermedio Gola C/U si corresponde)
      const topCutBottomY = yMax - notchHeight;
      shape.moveTo(zMin, yMin);
      shape.lineTo(zMin, yMax);
      shape.lineTo(zMax - notchDepth, yMax);
      shape.lineTo(zMax - notchDepth, topCutBottomY);
      shape.lineTo(zMax, topCutBottomY);

      if (midNotchCenterYFromBottom !== undefined) {
        const yMidCenter = yMin + midNotchCenterYFromBottom;
        const yMidTop = Math.min(topCutBottomY - 0.5, yMidCenter + midNotchHeight / 2);
        const yMidBottom = Math.max(yMin + 0.5, yMidCenter - midNotchHeight / 2);
        if (yMidTop > yMidBottom) {
          shape.lineTo(zMax, yMidTop);
          shape.lineTo(zMax - midNotchDepth, yMidTop);
          shape.lineTo(zMax - midNotchDepth, yMidBottom);
          shape.lineTo(zMax, yMidBottom);
        }
      }

      shape.lineTo(zMax, yMin);
      shape.closePath();
    }

    const g = new THREE.ExtrudeGeometry(shape, {
      depth: thickness,
      bevelEnabled: false,
      steps: 1,
    });
    g.translate(0, 0, -thickness / 2);
    g.rotateY(-Math.PI / 2);
    g.computeVertexNormals();
    return g;
  }, [cabH, bodyDepth, thickness, notchDepth, notchHeight, notchYFromBottom, midNotchCenterYFromBottom, midNotchDepth, midNotchHeight]);

  const isTransparentLateral = useStore((state) => state.isTransparent);
  const assemblyStyle = useAssemblyBoardStyle(assemblyPartKey);
  const isTranspLateral = assemblyStyle
    ? (assemblyStyle.isHighlighted ? false : (Boolean(colorProps?.transparent) || assemblyStyle.forceTransparent))
    : (isTransparentLateral || Boolean(colorProps?.transparent));
  const currentOpacityLateral = assemblyStyle
    ? (assemblyStyle.isHighlighted ? 1 : (assemblyStyle.forceTransparent ? assemblyStyle.xrayOpacity : (colorProps?.opacity ?? 1)))
    : (isTransparentLateral ? 0.3 : (colorProps?.opacity ?? 1));

  return (
    <mesh position={position} geometry={geom} castShadow={!isTranspLateral} receiveShadow={!isTranspLateral} renderOrder={assemblyStyle?.isHighlighted ? 5 : 0}>
      <meshStandardMaterial
        color={texture ? '#ffffff' : (colorProps?.color || '#ffffff')}
        map={texture}
        roughness={colorProps?.roughness ?? 0.6}
        metalness={colorProps?.metalness ?? 0.1}
        transparent={isTranspLateral}
        opacity={currentOpacityLateral}
        depthWrite={!isTranspLateral}
        emissive={assemblyStyle?.isHighlighted ? '#f97316' : '#000000'}
        emissiveIntensity={assemblyStyle?.isHighlighted ? 0.22 : 0}
      />
      {assemblyStyle ? (
        assemblyStyle.isHighlighted ? (
          <Edges scale={1.004} threshold={15} color="#f97316" renderOrder={10} />
        ) : (
          <Edges threshold={15} color={assemblyStyle.edgeColor} />
        )
      ) : (
        <>
          {!isTransparentLateral && <Edges threshold={15} color="#18181b" />}
          {isTransparentLateral && <Edges threshold={15} color="#555555" />}
        </>
      )}
    </mesh>
  );
}

/**
 * Frente de cajón verdulero con perforación ovalada central tipo stadium / pasante.
 */
export function VeggieFrontBoard({
  position,
  width,
  height,
  thickness,
  holeW,
  holeH,
  colorProps,
  assemblyPartKey,
}: {
  position: [number, number, number];
  width: number;
  height: number;
  thickness: number;
  holeW: number;
  holeH: number;
  colorProps: any;
  assemblyPartKey?: string;
}) {
  const isTransparent = useStore((state) => state.isTransparent);
  const [texture, setTexture] = useState<THREE.Texture | null>(null);

  useEffect(() => {
    let active = true;
    if (colorProps?.textureUrl) {
      const loader = new THREE.TextureLoader();
      loader.setCrossOrigin('anonymous');
      loader.load(colorProps.textureUrl, (tex) => {
        if (!active) {
          tex.dispose();
          return;
        }
        const clonedTex = tex.clone();
        clonedTex.wrapS = THREE.RepeatWrapping;
        clonedTex.wrapT = THREE.RepeatWrapping;

        const adminTextures = useAdminStore.getState().textures || [];
        const customItem = adminTextures.find(
          (t: any) => t.url === colorProps.textureUrl || t.previewUrl === colorProps.textureUrl
        ) as any;
        const isHpl = colorProps.materialType === 'hpl' || (customItem && (customItem.category === 'hpl_autor' || customItem.brand?.toLowerCase().includes('abet')));
        const dim1 = customItem?.sheetWidthM ? customItem.sheetWidthM * 100 : (isHpl ? 130 : 183);
        const dim2 = customItem?.sheetHeightM ? customItem.sheetHeightM * 100 : (isHpl ? 305 : 250);
        const maxSheetDim = Math.max(dim1, dim2);
        const minSheetDim = Math.min(dim1, dim2);
        const realWidthCm = minSheetDim;
        const realHeightCm = maxSheetDim;

        clonedTex.repeat.set(width / realWidthCm, height / realHeightCm);
        clonedTex.needsUpdate = true;
        setTexture(clonedTex);
      });
    } else {
      setTexture(null);
    }
    return () => {
      active = false;
    };
  }, [colorProps?.textureUrl, colorProps?.materialType, width, height]);

  const geom = useMemo(() => {
    const shape = new THREE.Shape();
    const hw = width / 2;
    const hh = height / 2;
    shape.moveTo(-hw, -hh);
    shape.lineTo(hw, -hh);
    shape.lineTo(hw, hh);
    shape.lineTo(-hw, hh);
    shape.closePath();

    const hole = new THREE.Path();
    const r = holeH / 2;
    const sx = Math.max(1, (holeW / 2) - r);
    hole.moveTo(-sx, r);
    hole.lineTo(sx, r);
    hole.absarc(sx, 0, r, Math.PI / 2, -Math.PI / 2, true);
    hole.lineTo(-sx, -r);
    hole.absarc(-sx, 0, r, Math.PI * 1.5, Math.PI * 0.5, true);
    hole.closePath();

    shape.holes.push(hole);

    const g = new THREE.ExtrudeGeometry(shape, {
      depth: thickness,
      bevelEnabled: false,
      curveSegments: 32,
    });
    g.translate(0, 0, -thickness / 2);
    g.computeVertexNormals();

    // Normalizar coordenadas UV a [0, 1] en base a las dimensiones del frente (hw, hh)
    const uvAttr = g.attributes.uv;
    const posAttr = g.attributes.position;
    for (let i = 0; i < uvAttr.count; i++) {
      const x = posAttr.getX(i);
      const y = posAttr.getY(i);
      uvAttr.setXY(i, (x + hw) / width, (y + hh) / height);
    }
    uvAttr.needsUpdate = true;

    return g;
  }, [width, height, thickness, holeW, holeH]);

  const assemblyStyle = useAssemblyBoardStyle(assemblyPartKey);
  const isTransp = assemblyStyle
    ? (assemblyStyle.isHighlighted ? false : (Boolean(colorProps?.transparent) || assemblyStyle.forceTransparent))
    : (isTransparent || Boolean(colorProps?.transparent));
  const currentOpacity = assemblyStyle
    ? (assemblyStyle.isHighlighted ? 1 : (assemblyStyle.forceTransparent ? assemblyStyle.xrayOpacity : (colorProps?.opacity ?? 1)))
    : (isTransparent ? 0.3 : (colorProps?.opacity ?? 1));
  const resolvedColor = !texture && (colorProps?.color === '#ffffff' || colorProps?.color === '#f8fafc')
    ? '#edf2f7'
    : (texture ? '#ffffff' : (colorProps?.color || '#edf2f7'));

  return (
    <mesh position={position} geometry={geom} castShadow={!isTransp} receiveShadow={!isTransp} renderOrder={assemblyStyle?.isHighlighted ? 5 : 0}>
      <meshStandardMaterial
        key={`${texture ? texture.uuid : (resolvedColor || 'solid')}-${isTransp}-${assemblyStyle ? `${assemblyStyle.isHighlighted}-${assemblyStyle.forceTransparent}` : 'std'}`}
        color={resolvedColor}
        map={texture}
        roughness={colorProps?.roughness ?? 0.85}
        metalness={colorProps?.metalness ?? 0.0}
        transparent={isTransp}
        opacity={currentOpacity}
        depthWrite={!isTransp}
        side={THREE.DoubleSide}
        emissive={assemblyStyle?.isHighlighted ? '#f97316' : '#000000'}
        emissiveIntensity={assemblyStyle?.isHighlighted ? 0.22 : 0}
      />
      {assemblyStyle ? (
        assemblyStyle.isHighlighted ? (
          <Edges scale={1.004} threshold={15} color="#f97316" renderOrder={10} />
        ) : (
          <Edges threshold={15} color={assemblyStyle.edgeColor} />
        )
      ) : (
        <>
          {!isTransparent && <Edges threshold={15} color="#18181b" />}
          {isTransparent && <Edges threshold={15} color="#555555" />}
        </>
      )}
    </mesh>
  );
}

/**
 * Frente interior estructural (contrafrente) del cajón verdulero.
 * Posee una perforación ovalada agrandada en 2 cm perimetrales respecto al borde exterior
 * para permitir atornillar desde atrás de forma robusta y evitar que se asome por la vista frontal.
 * Mantiene la misma textura, tono y acabado que el resto del interior del cajón.
 */
export function VeggieInnerFrontBoard({
  position,
  width,
  height,
  thickness,
  holeW,
  holeH,
  holeOffsetY = -0.6,
  colorProps,
  assemblyPartKey,
}: {
  position: [number, number, number];
  width: number;
  height: number;
  thickness: number;
  holeW: number;
  holeH: number;
  holeOffsetY?: number;
  colorProps: any;
  assemblyPartKey?: string;
}) {
  const isTransparent = useStore((state) => state.isTransparent);
  const [texture, setTexture] = useState<THREE.Texture | null>(null);

  useEffect(() => {
    let active = true;
    let currentTexture: THREE.Texture | null = null;
    const texUrl = colorProps?.textureUrl || (colorProps?.color && !colorProps.color.startsWith('#') ? colorProps.color : undefined);

    if (texUrl) {
      const loader = new THREE.TextureLoader();
      loader.setCrossOrigin('anonymous');
      loader.load(texUrl, (tex) => {
        if (!active) {
          tex.dispose();
          return;
        }
        const clonedTex = tex.clone();
        clonedTex.wrapS = THREE.RepeatWrapping;
        clonedTex.wrapT = THREE.RepeatWrapping;

        const img = clonedTex.image;
        const imgAspect = img && img.width > 0 ? (img.height / img.width) : 1;

        const adminTextures = useAdminStore.getState().textures || [];
        const customItem = adminTextures.find(
          (t: any) => t.url === texUrl || t.previewUrl === texUrl
        ) as any;
        const isHpl = colorProps?.materialType === 'hpl' || (customItem && (customItem.category === 'hpl_autor' || customItem.brand?.toLowerCase().includes('abet')));
        const dim1 = customItem?.sheetWidthM ? customItem.sheetWidthM * 100 : (isHpl ? 130 : 183);
        const dim2 = customItem?.sheetHeightM ? customItem.sheetHeightM * 100 : (isHpl ? 305 : 250);
        const maxSheetDim = Math.max(dim1, dim2);
        const minSheetDim = Math.min(dim1, dim2);

        let realWidthCm = minSheetDim;
        let realHeightCm = maxSheetDim;
        if (img && img.width > 0 && img.height > 0) {
          if (img.width > img.height) {
            realWidthCm = maxSheetDim;
            realHeightCm = Math.max(minSheetDim, maxSheetDim * imgAspect);
          } else {
            realHeightCm = maxSheetDim;
            realWidthCm = Math.max(minSheetDim, maxSheetDim / imgAspect);
          }
        }

        clonedTex.repeat.set(width / realWidthCm, height / realHeightCm);

        if (colorProps?.grainDirection === 'horizontal') {
          clonedTex.rotation = Math.PI / 2;
          clonedTex.center.set(0.5, 0.5);
          clonedTex.repeat.set(height / realWidthCm, width / realHeightCm);
        }

        clonedTex.needsUpdate = true;
        setTexture((prev) => {
          if (prev) prev.dispose();
          return clonedTex;
        });
        currentTexture = clonedTex;
      });
    } else {
      setTexture((prev) => {
        if (prev) prev.dispose();
        return null;
      });
    }

    return () => {
      active = false;
      if (currentTexture) currentTexture.dispose();
    };
  }, [colorProps?.textureUrl, colorProps?.color, colorProps?.materialType, colorProps?.grainDirection, width, height]);

  const geom = useMemo(() => {
    const shape = new THREE.Shape();
    const hw = width / 2;
    const hh = height / 2;
    shape.moveTo(-hw, -hh);
    shape.lineTo(hw, -hh);
    shape.lineTo(hw, hh);
    shape.lineTo(-hw, hh);
    shape.closePath();

    // Perforación interior: 2 cm más grande hacia todo el perímetro del borde, acotada dentro del contrafrente
    const innerHoleW = Math.min(width - 1.0, holeW + 4);
    const desiredHalfH = (holeH + 4) / 2;
    const holeTop = Math.min(hh - 0.35, holeOffsetY + desiredHalfH);
    const holeBot = Math.max(-hh + 0.35, holeOffsetY - desiredHalfH);
    const innerHoleH = Math.max(1.5, holeTop - holeBot);
    const r = innerHoleH / 2;
    const sx = Math.max(0.5, (innerHoleW / 2) - r);
    const cy = (holeTop + holeBot) / 2;

    const hole = new THREE.Path();
    hole.moveTo(-sx, cy + r);
    hole.lineTo(sx, cy + r);
    hole.absarc(sx, cy, r, Math.PI / 2, -Math.PI / 2, true);
    hole.lineTo(-sx, cy - r);
    hole.absarc(-sx, cy, r, Math.PI * 1.5, Math.PI * 0.5, true);
    hole.closePath();

    shape.holes.push(hole);

    const g = new THREE.ExtrudeGeometry(shape, {
      depth: thickness,
      bevelEnabled: false,
      curveSegments: 32,
    });
    g.translate(0, 0, -thickness / 2);
    g.computeVertexNormals();

    const uvAttr = g.attributes.uv;
    const posAttr = g.attributes.position;
    for (let i = 0; i < uvAttr.count; i++) {
      const x = posAttr.getX(i);
      const y = posAttr.getY(i);
      uvAttr.setXY(i, (x + hw) / width, (y + hh) / height);
    }
    uvAttr.needsUpdate = true;

    return g;
  }, [width, height, thickness, holeW, holeH, holeOffsetY]);

  const storeColor = useStore((state) => state.structureColor);
  const finalColor = colorProps?.color || storeColor;
  const assemblyStyle = useAssemblyBoardStyle(assemblyPartKey);
  const isTransp = assemblyStyle
    ? (assemblyStyle.isHighlighted ? false : (Boolean(colorProps?.transparent) || assemblyStyle.forceTransparent))
    : (isTransparent || Boolean(colorProps?.transparent));
  const currentOpacity = assemblyStyle
    ? (assemblyStyle.isHighlighted ? 1 : (assemblyStyle.forceTransparent ? assemblyStyle.xrayOpacity : (colorProps?.opacity ?? 1)))
    : (isTransparent ? 0.3 : (colorProps?.opacity ?? 1));
  const resolvedColor = !texture && (finalColor === '#ffffff' || finalColor === '#f8fafc')
    ? '#edf2f7'
    : (texture ? '#ffffff' : finalColor);

  return (
    <mesh position={position} geometry={geom} castShadow={!isTransp} receiveShadow={!isTransp} renderOrder={assemblyStyle?.isHighlighted ? 5 : 0}>
      <meshStandardMaterial
        key={`${texture ? texture.uuid : (resolvedColor || 'solid')}-${isTransp}-${colorProps?.roughness ?? 0.85}-${assemblyStyle ? `${assemblyStyle.isHighlighted}-${assemblyStyle.forceTransparent}` : 'std'}`}
        color={resolvedColor}
        map={texture}
        roughness={colorProps?.roughness ?? 0.85}
        metalness={colorProps?.metalness ?? 0.0}
        transparent={isTransp}
        opacity={currentOpacity}
        depthWrite={!isTransp}
        side={THREE.DoubleSide}
        emissive={assemblyStyle?.isHighlighted ? '#f97316' : '#000000'}
        emissiveIntensity={assemblyStyle?.isHighlighted ? 0.22 : 0}
      />
      {assemblyStyle ? (
        assemblyStyle.isHighlighted ? (
          <Edges scale={1.004} threshold={15} color="#f97316" renderOrder={10} />
        ) : (
          <Edges threshold={15} color={assemblyStyle.edgeColor} />
        )
      ) : (
        <>
          {!isTransparent && <Edges threshold={15} color="#18181b" />}
          {isTransparent && <Edges threshold={15} color="#555555" />}
        </>
      )}
    </mesh>
  );
}

export function AssemblyJoint({
  position, 
  length, 
  axis, 
  pointing, 
  thickness,
  count = 2,
  overrideAssemblyType = undefined,
  useDrawerAssemblyType = false,
  edgeOffset = 5
}: {
  position: [number, number, number],
  length: number,
  axis: 'x' | 'y' | 'z',
  pointing: 'right' | 'left' | 'up' | 'down',
  thickness: number,
  count?: number,
  overrideAssemblyType?: 'spax' | 'minifix',
  useDrawerAssemblyType?: boolean,
  edgeOffset?: number
}) {
  const isTransparent = useStore((state) => state.isTransparent);
  const globalAssemblyType = useStore((state) => state.assemblyType);
  const drawerAssemblyType = useStore((state) => state.drawerAssemblyType);
  const assemblyType = overrideAssemblyType || (useDrawerAssemblyType ? drawerAssemblyType : globalAssemblyType);
  if (!isTransparent) return null;

  let rot: [number, number, number] = [0, 0, 0];
  if (pointing === 'left') rot = [0, Math.PI, 0];
  if (pointing === 'up') rot = [0, 0, Math.PI/2];
  if (pointing === 'down') rot = [0, 0, -Math.PI/2];

  // Distribución paramétrica dedicada para uniones verticales de cajas de cajón
  if (useDrawerAssemblyType && axis === 'y') {
    const safeLen = Math.max(8, length);
    if (assemblyType === 'spax') {
      const screwCount = safeLen >= 22 ? 3 : 2;
      const offset = screwCount === 3
        ? Math.min(3.5, Math.max(2.0, safeLen * 0.14))
        : Math.min(3.0, Math.max(1.8, safeLen * 0.2));
      const start = -safeLen / 2 + offset;
      const end = safeLen / 2 - offset;
      const step = (end - start) / (screwCount - 1);
      const screwPoints = Array.from({ length: screwCount }, (_, i) => start + i * step);

      return (
        <group position={position}>
          {screwPoints.map((p, i) => (
            <group key={i} position={[0, p, 0]} rotation={rot}>
              <mesh position={[-thickness, 0, 0]} rotation={[0, 0, -Math.PI/2]}>
                <cylinderGeometry args={[0.4, 0.4, 0.1, 12]} />
                <meshStandardMaterial color="#333333" metalness={0.8} roughness={0.5} />
              </mesh>
              <mesh position={[-thickness/2 + 1.25, 0, 0]} rotation={[0, 0, -Math.PI/2]}>
                <cylinderGeometry args={[0.15, 0.05, thickness + 2.5, 8]} />
                <meshStandardMaterial color="#555555" metalness={0.8} roughness={0.5} />
              </mesh>
            </group>
          ))}
        </group>
      );
    }

    // Minifix + Tarugo en cajas de cajón:
    // - Cajones altos / olleros (>= 18 cm): 2 pares completos espejados (Minifix en extremos + Tarugo a 32 mm hacia el centro)
    // - Cajones pequeños (< 18 cm): 2 Minifix en extremos + 1 Tarugo compartido al centro
    const isTallDrawer = safeLen >= 18;
    const offset = isTallDrawer
      ? Math.min(3.5, Math.max(2.8, safeLen * 0.13))
      : Math.min(3.0, Math.max(2.0, safeLen * 0.2));
    const minifixYs = [-safeLen / 2 + offset, safeLen / 2 - offset];
    const dowelYs = isTallDrawer
      ? [-safeLen / 2 + offset + 3.2, safeLen / 2 - offset - 3.2]
      : [0];

    return (
      <group position={position}>
        {minifixYs.map((p, i) => (
          <group key={`mf-${i}`} position={[0, p, 0]} rotation={rot}>
            {/* Perno Minifix Acero Zincado */}
            <mesh position={[-thickness/2 + 0.75, 0, 0]} rotation={[0, 0, -Math.PI/2]}>
              <cylinderGeometry args={[0.25, 0.25, thickness + 1.5, 8]} />
              <meshStandardMaterial color="#888888" metalness={0.9} roughness={0.5} />
            </mesh>
            {/* Caja Excéntrica 15mm Zamak */}
            <mesh position={[1.7, 0, -thickness/2 + 0.25]} rotation={[Math.PI/2, 0, 0]}>
              <cylinderGeometry args={[0.75, 0.75, 0.5, 16]} />
              <meshStandardMaterial color="#aaaaaa" metalness={0.5} roughness={0.5} />
            </mesh>
          </group>
        ))}
        {dowelYs.map((p, i) => (
          <group key={`dw-${i}`} position={[0, p, 0]} rotation={rot}>
            {/* Tarugo de Madera Estriada 8x30 */}
            <mesh position={[0.5, 0, 0]} rotation={[0, 0, -Math.PI/2]}>
              <cylinderGeometry args={[0.4, 0.4, 3, 8]} />
              <meshStandardMaterial color="#d4a373" roughness={0.9} />
            </mesh>
          </group>
        ))}
      </group>
    );
  }

  const points = [];
  const start = -length / 2 + edgeOffset; 
  const end = length / 2 - edgeOffset;
  const step = count > 1 ? (end - start) / (count - 1) : 0;
  for (let i = 0; i < count; i++) {
    points.push(count === 1 ? 0 : start + i * step);
  }

  return (
    <group position={position}>
      {points.map((p, i) => {
        const pPos: [number, number, number] = 
          axis === 'x' ? [p, 0, 0] : 
          axis === 'y' ? [0, p, 0] : 
          [0, 0, p];
          
        return (
          <group key={i} position={pPos} rotation={rot}>
            {assemblyType === 'spax' ? (
              <group>
                <mesh position={[-thickness, 0, 0]} rotation={[0, 0, -Math.PI/2]}>
                  <cylinderGeometry args={[0.4, 0.4, 0.1, 12]} />
                  <meshStandardMaterial color="#333333" metalness={0.8} roughness={0.5} />
                </mesh>
                <mesh position={[-thickness/2 + 1.25, 0, 0]} rotation={[0, 0, -Math.PI/2]}>
                  <cylinderGeometry args={[0.15, 0.05, thickness + 2.5, 8]} />
                  <meshStandardMaterial color="#555555" metalness={0.8} roughness={0.5} />
                </mesh>
              </group>
            ) : (
              <group>
                {/* Perno Minifix Acero Zincado */}
                <mesh position={[-thickness/2 + 0.75, 0, 0]} rotation={[0, 0, -Math.PI/2]}>
                  <cylinderGeometry args={[0.25, 0.25, thickness + 1.5, 8]} />
                  <meshStandardMaterial color="#888888" metalness={0.9} roughness={0.5} />
                </mesh>
                {/* Caja Excéntrica 15mm Zamak */}
                <mesh 
                  position={axis === 'y' ? [1.7, 0, -thickness/2 + 0.25] : [1.7, -thickness/2 + 0.25, 0]}
                  rotation={axis === 'y' ? [Math.PI/2, 0, 0] : [0, 0, 0]}
                >
                  <cylinderGeometry args={[0.75, 0.75, 0.5, 16]} />
                  <meshStandardMaterial color="#aaaaaa" metalness={0.5} roughness={0.5} />
                </mesh>
                {/* Tarugo de Madera Estriada 8x30 */}
                <mesh position={axis === 'y' ? [0.5, 3.2, 0] : [0.5, 0, 2.5]} rotation={[0, 0, -Math.PI/2]}>
                   <cylinderGeometry args={[0.4, 0.4, 3, 8]} />
                   <meshStandardMaterial color="#d4a373" roughness={0.9} />
                </mesh>
              </group>
            )}
          </group>
        );
      })}
    </group>
  );
}

/**
 * Herrajes 3D Häfele Minifix® 15 + C100 y Tarugos Ø8×30mm para traseras estructurales de Melamina/HPL (15/18 mm).
 * Espejo 1:1 de `minifixSystemRules.ts`, `kitchenCncMachining.ts` y `KitchenBlueprint.tsx`.
 */
function BackPanelMinifixJoints({
  widthCm,
  heightCm,
  centerY,
  backPanelRearZ,
  backThicknessCm,
  carcassThicknessCm,
  includeBottomEdge = true,
  includeTopEdge = true,
}: {
  widthCm: number;
  heightCm: number;
  centerY: number;
  backPanelRearZ: number;
  backThicknessCm: number;
  carcassThicknessCm: number;
  includeBottomEdge?: boolean;
  includeTopEdge?: boolean;
}) {
  const isTransparent = useStore((state) => state.isTransparent);
  const assemblyType = useStore((state) => state.assemblyType);

  const vertLayout = useMemo(
    () => computeEdgeMinifixLayout(heightCm * 10, 'minifix_outer'),
    [heightCm]
  );
  const horizLayout = useMemo(
    () => computeEdgeMinifixLayout(widthCm * 10, 'dowel_outer'),
    [widthCm]
  );

  if (!isTransparent || assemblyType !== 'minifix') return null;
  if (widthCm <= 0 || heightCm <= 0 || backThicknessCm < 1.2) return null;

  const boxOffsetBCm = HAFELE_MINIFIX_SPEC.housing.drillingDistanceBMm / 10; // 2.4 cm
  const axisOffsetACm = HAFELE_MINIFIX_SPEC.housing.axisOffsetAMm / 10; // 0.75 cm (Opción 2A)
  const boltEmbedCm = Math.min(HAFELE_MINIFIX_SPEC.bolt.threadLengthMm / 10, Math.max(0.6, carcassThicknessCm - 0.3));
  const boltLenCm = boxOffsetBCm + boltEmbedCm;
  const boltCenterOffset = (boxOffsetBCm - boltEmbedCm) / 2;

  const housingDepthCm = Math.min(HAFELE_MINIFIX_SPEC.housing.depthMm / 10, Math.max(0.5, backThicknessCm - 0.15));
  const housingRadiusCm = HAFELE_MINIFIX_SPEC.housing.diameterMm / 20; // 0.75 cm

  const dowelLenCm = HAFELE_MINIFIX_SPEC.dowel.lengthMm / 10; // 3.0 cm
  const dowelEmbedCm = Math.min(HAFELE_MINIFIX_SPEC.dowel.faceDrillDepthMm / 10, Math.max(0.6, carcassThicknessCm - 0.3));
  const dowelCenterOffset = (dowelLenCm - 2 * dowelEmbedCm) / 2;

  const backFaceAZ = backPanelRearZ + backThicknessCm;
  const boltAxisZ = backFaceAZ - axisOffsetACm;
  const housingCenterZ = backFaceAZ - housingDepthCm / 2;

  const leftEdgeX = -widthCm / 2;
  const rightEdgeX = widthCm / 2;
  const bottomEdgeY = centerY - heightCm / 2;
  const topEdgeY = centerY + heightCm / 2;

  const renderMinifixFastener = (
    key: string,
    boltPos: [number, number, number],
    boltRot: [number, number, number],
    boxPos: [number, number, number]
  ) => (
    <group key={key}>
      {/* Perno Häfele Minifix C100 Acero Zincado */}
      <mesh position={boltPos} rotation={boltRot}>
        <cylinderGeometry args={[0.25, 0.25, boltLenCm, 8]} />
        <meshStandardMaterial color="#888888" metalness={0.9} roughness={0.5} />
      </mesh>
      {/* Caja Excéntrica Ø15mm Zamak en cara interior (face_A) */}
      <mesh position={boxPos} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[housingRadiusCm, housingRadiusCm, housingDepthCm, 16]} />
        <meshStandardMaterial color="#aaaaaa" metalness={0.5} roughness={0.5} />
      </mesh>
    </group>
  );

  const renderDowelFastener = (
    key: string,
    dowelPos: [number, number, number],
    dowelRot: [number, number, number]
  ) => (
    <mesh key={key} position={dowelPos} rotation={dowelRot}>
      <cylinderGeometry args={[0.4, 0.4, dowelLenCm, 8]} />
      <meshStandardMaterial color="#d4a373" roughness={0.9} />
    </mesh>
  );

  return (
    <group>
      {/* Bordes verticales: unión de trasera con Lateral Izquierdo y Lateral Derecho */}
      {[
        { tag: 'left', edgeX: leftEdgeX, dir: 1 },
        { tag: 'right', edgeX: rightEdgeX, dir: -1 },
      ].map(({ tag, edgeX, dir }) =>
        vertLayout.points.map((pt, idx) => {
          const y = bottomEdgeY + pt.positionMm / 10;
          if (pt.kind === 'minifix') {
            return renderMinifixFastener(
              `bp-mf-${tag}-${idx}`,
              [edgeX + dir * boltCenterOffset, y, boltAxisZ],
              [0, 0, Math.PI / 2],
              [edgeX + dir * boxOffsetBCm, y, housingCenterZ]
            );
          }
          return renderDowelFastener(
            `bp-dw-${tag}-${idx}`,
            [edgeX + dir * dowelCenterOffset, y, boltAxisZ],
            [0, 0, Math.PI / 2]
          );
        })
      )}

      {/* Bordes horizontales: unión de trasera con Piso y Techo (si aplica) */}
      {[
        ...(includeBottomEdge ? [{ tag: 'bottom', edgeY: bottomEdgeY, dir: 1 }] : []),
        ...(includeTopEdge ? [{ tag: 'top', edgeY: topEdgeY, dir: -1 }] : []),
      ].map(({ tag, edgeY, dir }) =>
        horizLayout.points.map((pt, idx) => {
          const x = leftEdgeX + pt.positionMm / 10;
          if (pt.kind === 'minifix') {
            return renderMinifixFastener(
              `bp-mf-${tag}-${idx}`,
              [x, edgeY + dir * boltCenterOffset, boltAxisZ],
              [0, 0, 0],
              [x, edgeY + dir * boxOffsetBCm, housingCenterZ]
            );
          }
          return renderDowelFastener(
            `bp-dw-${tag}-${idx}`,
            [x, edgeY + dir * dowelCenterOffset, boltAxisZ],
            [0, 0, 0]
          );
        })
      )}
    </group>
  );
}

export function AnimatedDrawer({ children, openZOffset, forceOpen, onClickAction }: { children: React.ReactNode, openZOffset: number, forceOpen?: boolean, onClickAction?: () => void }) {
  const groupRef = useRef<THREE.Group>(null);
  
  useFrame((state, delta) => {
    if (groupRef.current) {
      const targetZ = forceOpen ? openZOffset : 0;
      groupRef.current.position.z = THREE.MathUtils.lerp(groupRef.current.position.z, targetZ, delta * 4);
    }
  });

  return (
    <group 
      ref={groupRef}
      onClick={(e) => {
        if (onClickAction) {
          e.stopPropagation();
          onClickAction();
        }
      }}
    >
      {children}
    </group>
  );
}

export function AnimatedDoor({
  doorW,
  doorH,
  thickness,
  position,
  isRightHinge = false,
  colorProps,
  forceOpen,
  onClickAction,
  globalPosition,
  isUpper,
  handleConfig: propHandleConfig,
  maxAngle = Math.PI * 0.44,
  assemblyPartKey,
}: {
  doorW: number;
  doorH: number;
  thickness: number;
  position: [number, number, number];
  isRightHinge?: boolean;
  colorProps: any;
  forceOpen?: boolean;
  onClickAction?: () => void;
  globalPosition?: [number, number, number];
  isUpper?: boolean;
  handleConfig?: import('../../types/handle').KitchenHandleConfig;
  maxAngle?: number;
  assemblyPartKey?: string;
}) {
  const groupRef = useRef<THREE.Group>(null);

  useFrame((state, delta) => {
    if (groupRef.current) {
      const targetRotation = forceOpen ? (isRightHinge ? maxAngle : -maxAngle) : 0;
      groupRef.current.rotation.y = THREE.MathUtils.lerp(groupRef.current.rotation.y, targetRotation, delta * 4);
    }
  });

  const hingeXOffset = isRightHinge ? doorW / 2 : -doorW / 2;
  const hingeDir = isRightHinge ? -1 : 1;

  // Criterio Técnico Industrial de Bisagras según altura (mm):
  // <= 900mm: 2 | 901-1500mm: 3 | 1501-2000mm: 4 | 2001-2500mm: 5
  const doorHMm = doorH * 10;
  const hingeCount = doorHMm <= 900 ? 2 : doorHMm <= 1500 ? 3 : doorHMm <= 2000 ? 4 : 5;
  const hingeYs = hingeCount === 2
    ? [-doorH / 2 + 10, doorH / 2 - 10]
    : hingeCount === 3
    ? [-doorH / 2 + 10, 0, doorH / 2 - 10]
    : hingeCount === 4
    ? [-doorH / 2 + 10, -doorH / 6, doorH / 6, doorH / 2 - 10]
    : [-doorH / 2 + 10, -doorH / 4, 0, doorH / 4, doorH / 2 - 10];

  const { handleConfig: storeHandleConfig, golaSystem } = useKitchenStore();
  const handleConfig = propHandleConfig || storeHandleConfig;
  const isUpperResolved = isUpper !== undefined ? isUpper : ((globalPosition?.[1] ?? position[1]) > 135);
  const isPestana = handleConfig?.model === 'ce' || handleConfig?.model === 'oslo';

  // Dimensiones del tirador para cálculo paramétrico de cotas
  const handleLenMm = handleConfig?.lengthMm ?? 128;
  const handleLenCm = handleLenMm / 10;
  const handleTotalLenCm = handleConfig?.model === 'madrid'
    ? (handleLenMm + 40) / 10
    : handleLenCm;

  // Para despensas / puertas de gran altura (> 140 cm), forzar posicionamiento en el lateral
  const isTallPantryDoor = doorH > 140;

  // Para perfiles pestaña (Oslo, CE):
  // 1. Orientación horizontal (muebles bajo y aéreo estándar): la longitud se extiende en X sobre el canto superior/inferior.
  const pestanaMargin = 0.8;
  const effectivePestanaLen = Math.min(handleLenCm, Math.max(2, doorW - 1.6));
  const handleXHorizontalPestana = isRightHinge
    ? (-doorW + pestanaMargin + effectivePestanaLen / 2)
    : (doorW - pestanaMargin - effectivePestanaLen / 2);

  // 2. Orientación vertical (despensas altas / montaje lateral): la longitud se extiende en Y sobre el canto lateral.
  // La coordenada X se fija directamente en el borde/canto lateral exterior de apertura opuesto a la bisagra.
  const handleXVerticalPestana = isRightHinge
    ? -doorW + 0.1
    : doorW - 0.1;

  const handleXPestana = isTallPantryDoor ? handleXVerticalPestana : handleXHorizontalPestana;

  // Para tiradores de asa estándar (Madrid, Forza, Denver): centrados a 4.5 cm del canto lateral de apertura opuesto a la bisagra
  const handleXStandard = isRightHinge ? -doorW + 4.5 : doorW - 4.5;
  const handleX = isPestana ? handleXPestana : handleXStandard;

  // Posicionamiento vertical acotado paramétricamente para garantizar ergonomía y buena accesibilidad
  let defaultHandleY = 0;
  if (isTallPantryDoor) {
    const minCenter = -doorH / 2 + handleTotalLenCm / 2 + 1.5;
    const maxCenter = doorH / 2 - handleTotalLenCm / 2 - 1.5;

    if (isPestana) {
      // Perfiles tipo Oslo y CE en despensas altas: ubicados en el borde/canto lateral a una cota ergonómica de agarre de pie (~105 cm sobre el piso)
      const ergonomicY = -5;
      defaultHandleY = Math.max(minCenter, Math.min(maxCenter, ergonomicY));
    } else {
      // Tiradores de asa estándar (Denver, Forza, Madrid): alineación con la cota de agarre de las puertas inferiores adyacentes (~85-90 cm del piso)
      const alignedWithBaseY = 70 - 0.3 - doorH / 2;
      defaultHandleY = Math.max(minCenter, Math.min(maxCenter, alignedWithBaseY));
    }
  } else if (isPestana) {
    // Al ras del canto superior (mueble bajo) o inferior (mueble aéreo)
    defaultHandleY = isUpperResolved ? -doorH / 2 : doorH / 2;
  } else if (isUpperResolved) {
    // Mueble aéreo: extremo inferior a 4.5 cm sobre el canto inferior
    const desiredCenter = -doorH / 2 + 4.5 + handleTotalLenCm / 2;
    const maxCenter = doorH / 2 - handleTotalLenCm / 2 - 1.5;
    defaultHandleY = Math.min(maxCenter, desiredCenter);
  } else {
    // Mueble bajo: extremo superior a 4.5 cm bajo el canto superior
    const desiredCenter = doorH / 2 - 4.5 - handleTotalLenCm / 2;
    const minCenter = -doorH / 2 + handleTotalLenCm / 2 + 1.5;
    defaultHandleY = Math.max(minCenter, desiredCenter);
  }

  // Si Gola está activo globalmente (aluminio o negro), se ocultan los tiradores en toda la cocina
  const isGolaBlocked = golaSystem !== 'none';
  const showHandle = !isGolaBlocked && handleConfig && handleConfig.model !== 'none';

  return (
    <group
      position={[position[0] + hingeXOffset, position[1], position[2] - thickness / 2]}
      ref={groupRef}
      onClick={(e) => {
        if (onClickAction) {
          e.stopPropagation();
          onClickAction();
        }
      }}
    >
      {/* Front Door Board */}
      <Board
        position={[-hingeXOffset, 0, thickness / 2]}
        args={[doorW, doorH, thickness]}
        {...colorProps}
        isFrontPanel={true}
        globalPosition={globalPosition}
        assemblyPartKey={assemblyPartKey}
      />

      {/* Tirador 3D */}
      {showHandle && (
        <group position={[handleX, defaultHandleY, thickness]}>
          <KitchenHandle3D
            config={handleConfig}
            orientation={(isPestana && !isTallPantryDoor) ? 'horizontal' : 'vertical'}
            isDoor={true}
            isUpper={isUpperResolved}
            thickness={thickness}
          />
        </group>
      )}

      {/* Bisagras de Cazoleta (Euro Hinges 35mm) */}
      {hingeYs.map((y, idx) => (
        <group key={`hinge-${idx}`} position={[0, y, 0]}>
          {/* Base plate on side panel */}
          <mesh position={[hingeDir * 1.0, 0, -1.2]}>
            <boxGeometry args={[1.5, 2.5, 0.6]} />
            <meshStandardMaterial color="#888888" metalness={0.8} roughness={0.3} />
          </mesh>
          {/* Hinge arm */}
          <mesh position={[hingeDir * 1.6, 0, -0.4]}>
            <boxGeometry args={[2.8, 1.2, 0.4]} />
            <meshStandardMaterial color="#aaaaaa" metalness={0.9} roughness={0.2} />
          </mesh>
          {/* 35mm cup on door inner face */}
          <mesh position={[hingeDir * 1.8, 0, 0.1]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[1.75, 1.75, 0.3, 16]} />
            <meshStandardMaterial color="#cccccc" metalness={0.7} roughness={0.3} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

export function AnimatedBiFoldCornerLDoors({
  doorW,
  door1W: propDoor1W,
  door2W: propDoor2W,
  gap = 0.3,
  doorH,
  thickness,
  position,
  colorProps,
  forceOpen,
  onClickAction,
  safePos,
  isUpper,
  handleConfig: propHandleConfig,
}: {
  doorW?: number;
  door1W?: number;
  door2W?: number;
  gap?: number;
  doorH: number;
  thickness: number;
  position: [number, number, number];
  colorProps: any;
  forceOpen?: boolean;
  onClickAction?: () => void;
  safePos: [number, number, number];
  isUpper?: boolean;
  handleConfig?: import('../../types/handle').KitchenHandleConfig;
}) {
  const door1W = propDoor1W ?? doorW ?? 30;
  const door2W = propDoor2W ?? doorW ?? 30;
  const door1Ref = useRef<THREE.Group>(null);
  const door2Ref = useRef<THREE.Group>(null);

  useFrame((state, delta) => {
    // Puerta 1: anclada en el lateral derecho de la abertura.
    // Cerrada: 0 rad (cubre Face 1 en Z = innerCarcassZ + thickness/2).
    // Abierta: Gira hacia AFUERA / FRENTE (rotación positiva +Y) hacia el usuario (+Z).
    const targetRot1 = forceOpen ? Math.PI * 0.52 : 0;
    if (door1Ref.current) {
      door1Ref.current.rotation.y = THREE.MathUtils.lerp(door1Ref.current.rotation.y, targetRot1, delta * 5);
    }

    // Puerta 2: unida a Puerta 1 mediante bisagra bi-fold de rincón 135° en el vértice.
    // Cerrada: 0 rad (cubre Face 2 a escuadra de 90° extendiéndose a lo largo de +Z).
    // Abierta: Pliega hacia el frente solidaria a la Puerta 1 (-Math.PI * 0.48), quedando ambas proyectadas al frente exterior.
    const targetRot2 = forceOpen ? -Math.PI * 0.48 : 0;
    if (door2Ref.current) {
      door2Ref.current.rotation.y = THREE.MathUtils.lerp(door2Ref.current.rotation.y, targetRot2, delta * 5);
    }
  });

  const hingeYs = [-doorH / 2 + 12, doorH / 2 - 12];
  const { handleConfig: storeHandleConfig, golaSystem } = useKitchenStore();
  const handleConfig = propHandleConfig || storeHandleConfig;
  const isUpperCorner = isUpper !== undefined ? isUpper : ((safePos[1] + position[1]) > 135);
  const isPestana = handleConfig?.model === 'ce' || handleConfig?.model === 'oslo';

  const handleLenMm = handleConfig?.lengthMm ?? 128;
  const handleLenCm = handleLenMm / 10;
  const handleTotalLenCm = handleConfig?.model === 'madrid'
    ? (handleLenMm + 40) / 10
    : handleLenCm;

  const pestanaMargin = 0.8;
  const effectivePestanaLen = Math.min(handleLenCm, Math.max(2, door2W - 1.6));
  const handleCornerZ = isPestana
    ? (gap + door2W - pestanaMargin - effectivePestanaLen / 2)
    : (gap + Math.max(4.5, door2W - 4.5));

  let handleCornerY = 0;
  if (isPestana) {
    handleCornerY = isUpperCorner ? -doorH / 2 : doorH / 2;
  } else if (doorH > 140) {
    handleCornerY = 0;
  } else if (isUpperCorner) {
    const desiredCenter = -doorH / 2 + 4.5 + handleTotalLenCm / 2;
    const maxCenter = doorH / 2 - handleTotalLenCm / 2 - 1.5;
    handleCornerY = Math.min(maxCenter, desiredCenter);
  } else {
    const desiredCenter = doorH / 2 - 4.5 - handleTotalLenCm / 2;
    const minCenter = -doorH / 2 + handleTotalLenCm / 2 + 1.5;
    handleCornerY = Math.max(minCenter, desiredCenter);
  }

  const isGolaBlocked = golaSystem !== 'none';
  const showHandle = !isGolaBlocked && handleConfig && handleConfig.model !== 'none';

  return (
    <group
      position={position}
      onClick={(e) => {
        if (onClickAction) {
          e.stopPropagation();
          onClickAction();
        }
      }}
    >
      {/* Grupo Articulado Hoja 1 (Pivote en Lateral Derecho) */}
      <group ref={door1Ref}>
        {/* Tablero Puerta 1 */}
        <Board
          position={[-door1W / 2, 0, 0]}
          args={[door1W, doorH, thickness]}
          {...colorProps}
          isFrontPanel={true}
          globalPosition={[safePos[0] + position[0] - door1W / 2, safePos[1] + position[1], safePos[2] + position[2]]}
          assemblyPartKey="door_bifold_1"
        />

        {/* Bisagras Blum 170° gran apertura en lateral */}
        {hingeYs.map((hy, idx) => (
          <group key={`hinge-base-${idx}`} position={[0, hy, 0]}>
            <mesh position={[0.8, 0, -thickness / 2 - 0.4]}>
              <boxGeometry args={[1.6, 2.8, 0.6]} />
              <meshStandardMaterial color="#cbd5e1" metalness={0.8} roughness={0.25} />
            </mesh>
            <mesh position={[0, 0, 0]}>
              <cylinderGeometry args={[0.3, 0.3, 1.8]} />
              <meshStandardMaterial color="#94a3b8" metalness={0.9} roughness={0.2} />
            </mesh>
          </group>
        ))}

        {/* Grupo Articulado Hoja 2 (Bisagra de Rincón 135° Blum en el vértice exterior interior) */}
        <group position={[-door1W - gap, 0, thickness / 2]}>
          {/* Herraje Bisagra Bi-Fold de rincón en la unión entre hojas */}
          {hingeYs.map((hy, idx) => (
            <group key={`hinge-bifold-${idx}`} position={[0, hy, 0]}>
              <mesh position={[0.5, 0, -thickness / 2]}>
                <boxGeometry args={[1.2, 2.4, 0.5]} />
                <meshStandardMaterial color="#cbd5e1" metalness={0.8} roughness={0.25} />
              </mesh>
              <mesh position={[0.25, 0, 0]}>
                <cylinderGeometry args={[0.25, 0.25, 1.6]} />
                <meshStandardMaterial color="#64748b" metalness={0.9} roughness={0.2} />
              </mesh>
            </group>
          ))}

          <group ref={door2Ref}>
            {/* Tablero Puerta 2 */}
            <Board
              position={[thickness / 2, 0, gap + door2W / 2]}
              args={[thickness, doorH, door2W]}
              {...colorProps}
              isFrontPanel={true}
              globalPosition={[safePos[0] + position[0] - door1W - gap + thickness / 2, safePos[1] + position[1], safePos[2] + position[2] + thickness / 2 + gap + door2W / 2]}
              assemblyPartKey="door_bifold_2"
            />
            {showHandle && (
              <group position={[thickness + 0.1, handleCornerY, handleCornerZ]} rotation={[0, Math.PI / 2, 0]}>
                <KitchenHandle3D
                  config={handleConfig}
                  orientation={isPestana ? 'horizontal' : 'vertical'}
                  isDoor={true}
                  isUpper={isUpperCorner}
                  thickness={thickness}
                />
              </group>
            )}
          </group>
        </group>
      </group>
    </group>
  );
}

export function AnimatedLiftUpDoor({
  doorW,
  doorH,
  thickness,
  position,
  colorProps,
  forceOpen,
  onClickAction,
  globalPosition,
  innerDepth = 30,
  handleConfig: propHandleConfig,
  assemblyPartKey,
}: {
  doorW: number;
  doorH: number;
  thickness: number;
  position: [number, number, number];
  colorProps: any;
  forceOpen?: boolean;
  onClickAction?: () => void;
  globalPosition?: [number, number, number];
  innerDepth?: number;
  handleConfig?: import('../../types/handle').KitchenHandleConfig;
  assemblyPartKey?: string;
}) {
  const doorGroupRef = useRef<THREE.Group>(null);
  const leftPistonRef = useRef<THREE.Group>(null);
  const rightPistonRef = useRef<THREE.Group>(null);
  const leftRodRef = useRef<THREE.Mesh>(null);
  const rightRodRef = useRef<THREE.Mesh>(null);
  const currentRotRef = useRef<number>(0);

  const topHingeY = doorH / 2;
  const { handleConfig: storeHandleConfig, golaSystem } = useKitchenStore();
  const handleConfig = propHandleConfig || storeHandleConfig;
  const isPestana = handleConfig?.model === 'ce' || handleConfig?.model === 'oslo';
  const isGolaBlocked = golaSystem !== 'none';
  const showHandle = !isGolaBlocked && handleConfig && handleConfig.model !== 'none';

  // Parámetros cinemáticos del sistema de elevación (pistones neumáticos / compás)
  const cabAnchorY = -Math.min(doorH * 0.62, Math.max(12, doorH - 5));
  const cabAnchorZ = -Math.min(Math.max(innerDepth * 0.38, 8), 14);
  const doorAnchorY0 = -Math.min(doorH * 0.38, Math.max(10, doorH - 12));
  const doorAnchorZ0 = 0; // Cara interior de la puerta

  const initialDy = doorAnchorY0 - cabAnchorY;
  const initialDz = doorAnchorZ0 - cabAnchorZ;
  const initialDist = Math.hypot(initialDy, initialDz);
  const initialRotX = -Math.atan2(initialDy, initialDz);
  const barrelLen = Math.max(5.5, initialDist * 0.56);
  const initialRodLen = Math.max(0.4, initialDist - barrelLen);

  const xSideLeft = -doorW / 2 + 1.2;
  const xSideRight = doorW / 2 - 1.2;

  useFrame((state, delta) => {
    const targetRotation = forceOpen ? -Math.PI * 0.45 : 0;
    currentRotRef.current = THREE.MathUtils.lerp(currentRotRef.current, targetRotation, delta * 4);
    const curRot = currentRotRef.current;

    if (doorGroupRef.current) {
      doorGroupRef.current.rotation.x = curRot;
    }

    // Cinemática local pura en el plano Y-Z (inmune a coordenadas de mundo)
    const doorAnchorY = doorAnchorY0 * Math.cos(curRot) - doorAnchorZ0 * Math.sin(curRot);
    const doorAnchorZ = doorAnchorY0 * Math.sin(curRot) + doorAnchorZ0 * Math.cos(curRot);

    const dy = doorAnchorY - cabAnchorY;
    const dz = doorAnchorZ - cabAnchorZ;
    const currentLen = Math.hypot(dy, dz);
    const rodLen = Math.max(0.4, currentLen - barrelLen);
    const rotX = -Math.atan2(dy, dz);

    if (leftPistonRef.current) {
      leftPistonRef.current.position.set(xSideLeft, cabAnchorY, cabAnchorZ);
      leftPistonRef.current.rotation.set(rotX, 0, 0);
    }
    if (leftRodRef.current) {
      leftRodRef.current.position.set(0, 0, barrelLen + rodLen / 2);
      leftRodRef.current.scale.set(1, rodLen, 1);
    }

    if (rightPistonRef.current) {
      rightPistonRef.current.position.set(xSideRight, cabAnchorY, cabAnchorZ);
      rightPistonRef.current.rotation.set(rotX, 0, 0);
    }
    if (rightRodRef.current) {
      rightRodRef.current.position.set(0, 0, barrelLen + rodLen / 2);
      rightRodRef.current.scale.set(1, rodLen, 1);
    }
  });

  return (
    <group position={[position[0], position[1] + topHingeY, position[2] - thickness / 2]}>
      {/* 1. Grupo Móvil de la Puerta (Pivota sobre el eje superior) */}
      <group
        ref={doorGroupRef}
        onClick={(e) => {
          if (onClickAction) {
            e.stopPropagation();
            onClickAction();
          }
        }}
      >
        {/* Tablero Frontal de la Puerta */}
        <Board
          position={[0, -topHingeY, thickness / 2]}
          args={[doorW, doorH, thickness]}
          {...colorProps}
          isFrontPanel={true}
          globalPosition={globalPosition}
          assemblyPartKey={assemblyPartKey}
        />

        {/* Tirador 3D en cara exterior */}
        {showHandle && (
          <group position={[0, -doorH + (isPestana ? 0 : 4.0), thickness]}>
            <KitchenHandle3D
              config={handleConfig}
              orientation="horizontal"
              isDoor={true}
              isUpper={true}
              thickness={thickness}
            />
          </group>
        )}

        {/* Cazoletas de bisagras superiores (Euro 35mm) embutidas en cara interior */}
        {[-doorW / 2 + 7, doorW / 2 - 7].map((hx, idx) => (
          <group key={`door-cup-${idx}`} position={[hx, -1.8, 0.1]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[1.75, 1.75, 0.3, 16]} />
            <meshStandardMaterial color="#cbd5e1" metalness={0.7} roughness={0.3} />
          </group>
        ))}

        {/* Soportes / Platinas de fijación del pistón en contracara interior de la puerta (Z <= 0) */}
        {[xSideLeft, xSideRight].map((sx, idx) => (
          <group key={`door-bracket-${idx}`} position={[sx, doorAnchorY0, 0]}>
            <mesh position={[0, 0, -0.1]}>
              <boxGeometry args={[1.2, 2.4, 0.2]} />
              <meshStandardMaterial color="#94a3b8" metalness={0.8} roughness={0.3} />
            </mesh>
            <mesh position={[0, 0, -0.25]}>
              <sphereGeometry args={[0.3, 12, 12]} />
              <meshStandardMaterial color="#64748b" metalness={0.9} roughness={0.2} />
            </mesh>
          </group>
        ))}
      </group>

      {/* 2. Elementos Fijos al Gabinete (Permanecen dentro del módulo) */}
      {/* Placas base de bisagras superiores en el techo del mueble */}
      {[-doorW / 2 + 7, doorW / 2 - 7].map((hx, idx) => (
        <group key={`top-base-${idx}`} position={[hx, 0.1, -1.2]}>
          <mesh>
            <boxGeometry args={[1.6, 0.4, 2.2]} />
            <meshStandardMaterial color="#94a3b8" metalness={0.8} roughness={0.3} />
          </mesh>
        </group>
      ))}

      {/* Platinas de anclaje de pistones en los costados interiores del mueble */}
      {[
        { x: xSideLeft, offsetDir: -1 },
        { x: xSideRight, offsetDir: 1 }
      ].map((item, idx) => (
        <group key={`cab-bracket-${idx}`} position={[item.x, cabAnchorY, cabAnchorZ]}>
          <mesh position={[item.offsetDir * -0.2, 0, 0]}>
            <boxGeometry args={[0.25, 2.8, 2.0]} />
            <meshStandardMaterial color="#94a3b8" metalness={0.8} roughness={0.3} />
          </mesh>
          <mesh position={[0, 0, 0]}>
            <sphereGeometry args={[0.35, 12, 12]} />
            <meshStandardMaterial color="#64748b" metalness={0.9} roughness={0.2} />
          </mesh>
        </group>
      ))}

      {/* 3. Pistones a Gas Articulados (Cinemática Dinámica Telescópica) */}
      {/* Pistón Izquierdo */}
      <group ref={leftPistonRef} position={[xSideLeft, cabAnchorY, cabAnchorZ]} rotation={[initialRotX, 0, 0]}>
        <mesh position={[0, 0, barrelLen / 2]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.38, 0.38, barrelLen, 14]} />
          <meshStandardMaterial color="#475569" metalness={0.75} roughness={0.25} />
        </mesh>
        <mesh ref={leftRodRef} position={[0, 0, barrelLen + initialRodLen / 2]} scale={[1, initialRodLen, 1]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.2, 0.2, 1, 14]} />
          <meshStandardMaterial color="#f1f5f9" metalness={0.95} roughness={0.1} />
        </mesh>
      </group>

      {/* Pistón Derecho */}
      <group ref={rightPistonRef} position={[xSideRight, cabAnchorY, cabAnchorZ]} rotation={[initialRotX, 0, 0]}>
        <mesh position={[0, 0, barrelLen / 2]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.38, 0.38, barrelLen, 14]} />
          <meshStandardMaterial color="#475569" metalness={0.75} roughness={0.25} />
        </mesh>
        <mesh ref={rightRodRef} position={[0, 0, barrelLen + initialRodLen / 2]} scale={[1, initialRodLen, 1]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.2, 0.2, 1, 14]} />
          <meshStandardMaterial color="#f1f5f9" metalness={0.95} roughness={0.1} />
        </mesh>
      </group>
    </group>
  );
}

export function HoodFDVConic90({ width = 89.8, height = 70, depth = 50 }: { width?: number; height?: number; depth?: number }) {
  // Dimensiones según Ficha Técnica FDV New Conic 90 780M3H (SAP 16309):
  // Ancho 898mm (89.8cm), Fondo 500mm (50.0cm), Alto Cuerpo Piramidal 275mm (27.5cm)
  // Labio perimetral inferior 40mm (4.0cm), Chimenea Telescópica 219mm x 182mm (21.9 x 18.2 cm)
  const bodyW = width;
  const bodyD = depth;
  const bodyH = 27.5;
  const lipH = 4.0;
  const chimneyW = 21.9;
  const chimneyD = 18.2;
  const chimneyH = Math.max(18, height - bodyH);

  const topW = chimneyW + 1.6;
  const topD = chimneyD + 1.4;

  // Geometría paramétrica del cuerpo cónico / piramidal truncado exacto
  const pyramidGeometry = useMemo(() => {
    const geom = new THREE.BufferGeometry();

    const v = {
      bl_bot: [-bodyW / 2, lipH, -bodyD / 2],
      br_bot: [bodyW / 2, lipH, -bodyD / 2],
      fr_bot: [bodyW / 2, lipH, bodyD / 2],
      fl_bot: [-bodyW / 2, lipH, bodyD / 2],
      bl_top: [-topW / 2, bodyH, -bodyD / 2],
      br_top: [topW / 2, bodyH, -bodyD / 2],
      fr_top: [topW / 2, bodyH, -bodyD / 2 + topD],
      fl_top: [-topW / 2, bodyH, -bodyD / 2 + topD],
    };

    const positions: number[] = [];

    // Función auxiliar para agregar cuadrilátero con normales precisas
    const addQuad = (p1: number[], p2: number[], p3: number[], p4: number[]) => {
      positions.push(...p1, ...p2, ...p3);
      positions.push(...p1, ...p3, ...p4);
    };

    // 1. Cara Frontal Inclinada hacia atrás
    addQuad(v.fl_bot, v.fr_bot, v.fr_top, v.fl_top);
    // 2. Cara Lateral Derecha Inclinada hacia el centro
    addQuad(v.fr_bot, v.br_bot, v.br_top, v.fr_top);
    // 3. Cara Posterior Vertical (apoyada contra la pared)
    addQuad(v.br_bot, v.bl_bot, v.bl_top, v.br_top);
    // 4. Cara Lateral Izquierda Inclinada hacia el centro
    addQuad(v.bl_bot, v.fl_bot, v.fl_top, v.bl_top);
    // 5. Cubierta Superior que abraza la base de la chimenea
    addQuad(v.bl_top, v.fl_top, v.fr_top, v.br_top);

    geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geom.computeVertexNormals();
    return geom;
  }, [bodyW, bodyD, bodyH, lipH, topW, topD]);

  return (
    <group position={[0, -height / 2, 0]}>
      {/* 1. Labio inferior perimetral (Frente vertical de acero inoxidable de 4cm) */}
      <mesh position={[0, lipH / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[bodyW, lipH, bodyD]} />
        <meshStandardMaterial color="#d0d5da" metalness={0.32} roughness={0.4} />
      </mesh>

      {/* Bisel inferior decorativo */}
      <mesh position={[0, 0.1, 0]}>
        <boxGeometry args={[bodyW + 0.2, 0.2, bodyD + 0.2]} />
        <meshStandardMaterial color="#c0c5cb" metalness={0.3} roughness={0.38} />
      </mesh>

      {/* 2. Cuerpo Piramidal de Acero Inoxidable (Tronco de pirámide continuo) */}
      <mesh geometry={pyramidGeometry} castShadow receiveShadow>
        <meshStandardMaterial color="#d0d5da" metalness={0.32} roughness={0.4} />
      </mesh>

      {/* 3. Panel de Control Frontal (Pulsadores / Touch Soft-Touch y display) */}
      <group position={[0, lipH / 2, bodyD / 2 + 0.05]}>
        <mesh>
          <planeGeometry args={[bodyW * 0.42, lipH * 0.65]} />
          <meshStandardMaterial color="#1e293b" roughness={0.2} metalness={0.8} />
        </mesh>

        {/* Marca FDV sutil */}
        <Text
          position={[-bodyW * 0.14, 0, 0.02]}
          fontSize={1.1}
          color="#94a3b8"
          anchorX="center"
          anchorY="middle"
        >
          FDV
        </Text>

        {/* Botones de control (Luz, V1, V2, V3, Power) */}
        {[-3.6, -1.8, 0, 1.8, 3.6].map((x, i) => (
          <group key={`btn-${i}`} position={[x + 4.5, 0, 0.02]}>
            <mesh rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.38, 0.38, 0.1, 16]} />
              <meshStandardMaterial color="#e2e8f0" metalness={0.9} roughness={0.2} />
            </mesh>
            <mesh position={[0, 0, 0.06]}>
              <circleGeometry args={[0.22, 16]} />
              <meshStandardMaterial
                color={i === 2 ? '#38bdf8' : '#ffffff'}
                emissive={i === 2 ? '#0284c7' : '#475569'}
                emissiveIntensity={i === 2 ? 0.9 : 0.3}
              />
            </mesh>
          </group>
        ))}
      </group>

      {/* 4. Base Inferior: Filtros de Aluminio Multicapa Modulares con pestillos */}
      {[-bodyW / 3 + 3, 0, bodyW / 3 - 3].map((x, idx) => (
        <group key={`filter-${idx}`} position={[x, 0.1, 0]}>
          {/* Marco perimetral del filtro */}
          <mesh position={[0, 0, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[bodyW / 3.4, bodyD - 5]} />
            <meshStandardMaterial color="#94a3b8" metalness={0.85} roughness={0.3} />
          </mesh>
          {/* Malla multicapa de aluminio */}
          <mesh position={[0, -0.05, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[bodyW / 3.65, bodyD - 7]} />
            <meshStandardMaterial color="#cbd5e1" metalness={0.92} roughness={0.4} />
          </mesh>
          {/* Pestillo ergonómico de liberación rápida */}
          <mesh position={[0, -0.1, -bodyD / 2 + 6]}>
            <boxGeometry args={[3.2, 0.4, 1.6]} />
            <meshStandardMaterial color="#334155" metalness={0.8} roughness={0.25} />
          </mesh>
        </group>
      ))}

      {/* 5. Iluminación LED Inferior (2 x LED 2W Spots cálidos) */}
      {[-bodyW / 3 + 2, bodyW / 3 - 2].map((x, idx) => (
        <group key={`led-${idx}`} position={[x, -0.1, -bodyD / 2 + 4.5]}>
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[1.5, 1.5, 0.3, 20]} />
            <meshStandardMaterial color="#f8fafc" metalness={0.9} roughness={0.15} />
          </mesh>
          <mesh position={[0, -0.08, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <circleGeometry args={[1.15, 20]} />
            <meshStandardMaterial color="#fef08a" emissive="#fef08a" emissiveIntensity={0.95} />
          </mesh>
        </group>
      ))}

      {/* 6. Chimenea Telescópica de Acero Inoxidable (Tramo inferior + tramo superior extensible) */}
      <group position={[0, bodyH, -bodyD / 2 + chimneyD / 2]}>
        {/* Tramo inferior de chimenea */}
        <mesh position={[0, (chimneyH * 0.55) / 2, 0]} castShadow receiveShadow>
          <boxGeometry args={[chimneyW, chimneyH * 0.55, chimneyD]} />
          <meshStandardMaterial color="#d0d5da" metalness={0.32} roughness={0.4} />
        </mesh>

        {/* Tramo superior telescópico deslizable */}
        <mesh position={[0, chimneyH * 0.5 + (chimneyH * 0.5) / 2, 0]} castShadow receiveShadow>
          <boxGeometry args={[chimneyW - 0.2, chimneyH * 0.5, chimneyD - 0.1]} />
          <meshStandardMaterial color="#d0d5da" metalness={0.32} roughness={0.4} />
        </mesh>

        {/* Junta / Collarín decorativo entre tramos */}
        <mesh position={[0, chimneyH * 0.52, 0]}>
          <boxGeometry args={[chimneyW + 0.4, 1.2, chimneyD + 0.3]} />
          <meshStandardMaterial color="#b0b6bc" metalness={0.3} roughness={0.38} />
        </mesh>

        {/* Rejillas de ventilación lateral y frontal superiores */}
        <mesh position={[0, chimneyH - 3.5, chimneyD / 2 + 0.05]}>
          <planeGeometry args={[chimneyW * 0.72, 2.8]} />
          <meshStandardMaterial color="#1e293b" roughness={0.7} />
        </mesh>
        <mesh position={[-chimneyW / 2 - 0.05, chimneyH - 3.5, 0]} rotation={[0, -Math.PI / 2, 0]}>
          <planeGeometry args={[chimneyD * 0.6, 2.8]} />
          <meshStandardMaterial color="#1e293b" roughness={0.7} />
        </mesh>
        <mesh position={[chimneyW / 2 + 0.05, chimneyH - 3.5, 0]} rotation={[0, Math.PI / 2, 0]}>
          <planeGeometry args={[chimneyD * 0.6, 2.8]} />
          <meshStandardMaterial color="#1e293b" roughness={0.7} />
        </mesh>
      </group>
    </group>
  );
}

export function HoodNeuFlow60({
  width = 60,
  depth = 35,
  isTelescopicOpen = false,
  onClickAction,
}: {
  width?: number;
  depth?: number;
  isTelescopicOpen?: boolean;
  onClickAction?: () => void;
}) {
  // Dimensiones según Ficha Técnica Campana NEU FLOW (KUBLI, SAP: 14641):
  // Dimensión de Producto: 176 mm alto x 598 mm ancho x 300 mm fondo (493 mm extendida)
  // Dimensión de Encastre caja superior: 136 mm alto x 550 mm ancho x ~280-300 mm fondo
  // Visera frontal de acero inoxidable: 40 mm alto x 598 mm ancho
  const hoodW = Math.min(width, 59.8);
  const upperBodyW = 55.0;
  const upperBodyH = 13.6;
  const upperBodyD = Math.min(29.0, depth - 2);
  const lipH = 4.0;
  const closedD = 30.0;
  const pullExtension = isTelescopicOpen ? 14.0 : 0; // Desplazamiento telescópico animado

  return (
    <group position={[0, 0, 0]} onClick={onClickAction}>
      {/* 1. Caja superior de empotramiento / encastre (13.6 cm alto x 55 cm ancho) */}
      <mesh position={[0, lipH + upperBodyH / 2, -depth / 2 + upperBodyD / 2 + 1.5]} castShadow receiveShadow>
        <boxGeometry args={[upperBodyW, upperBodyH, upperBodyD]} />
        <meshStandardMaterial color="#cbd5e1" metalness={0.25} roughness={0.4} />
      </mesh>

      {/* Salida superior de humos / collarín de ducto Ø 120 mm */}
      <mesh position={[0, lipH + upperBodyH + 1.2, -depth / 2 + upperBodyD / 2 + 1.5]} castShadow>
        <cylinderGeometry args={[6.0, 6.0, 2.4, 24]} />
        <meshStandardMaterial color="#94a3b8" metalness={0.25} roughness={0.35} />
      </mesh>

      {/* 2. Cuerpo base fijo inferior (al ras de la campana) */}
      <mesh position={[0, lipH / 2, -depth / 2 + closedD / 2 + 1.5]} castShadow receiveShadow>
        <boxGeometry args={[hoodW - 0.2, lipH - 0.2, closedD - 0.4]} />
        <meshStandardMaterial color="#d1d5db" metalness={0.25} roughness={0.35} />
      </mesh>

      {/* 3. Bandeja frontal telescópica deslizable (con visera de acero inox de 40mm) */}
      <group position={[0, 0, pullExtension]}>
        {/* Visera frontal de Acero Inoxidable (40 mm alto x 598 mm ancho) */}
        <group position={[0, lipH / 2, depth / 2 - 1.0]}>
          {/* Frente principal de acero inoxidable satinado */}
          <mesh castShadow receiveShadow>
            <boxGeometry args={[hoodW, lipH, 2.0]} />
            <meshStandardMaterial color="#d8dee9" metalness={0.25} roughness={0.32} />
          </mesh>

          {/* Bisel / Rebaje inferior que conforma la agarradera / tirador integrado */}
          <mesh position={[0, -lipH / 2 + 0.35, -0.2]}>
            <boxGeometry args={[hoodW - 0.4, 0.7, 1.8]} />
            <meshStandardMaterial color="#c5cbd5" metalness={0.25} roughness={0.35} />
          </mesh>

          {/* Ranura frontal de recirculación técnica */}
          <mesh position={[0, lipH / 2 - 0.6, 1.02]}>
            <planeGeometry args={[hoodW * 0.75, 0.4]} />
            <meshStandardMaterial color="#64748b" roughness={0.7} />
          </mesh>

          {/* Logotipo KUBLI sutil grabado en acero */}
          <Text
            position={[hoodW / 2 - 4.5, 0, 1.02]}
            fontSize={0.75}
            color="#64748b"
            anchorX="center"
            anchorY="middle"
          >
            KUBLI
          </Text>
        </group>

        {/* Filtro de aluminio frontal (en la bandeja deslizable) */}
        <group position={[0, 0.2, depth / 2 - closedD / 4 - 1.0]}>
          {/* Marco de aluminio del filtro */}
          <mesh rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[hoodW * 0.82, closedD * 0.38]} />
            <meshStandardMaterial color="#cbd5e1" metalness={0.25} roughness={0.3} />
          </mesh>
          {/* Malla multicapa microperforada de aluminio */}
          <mesh position={[0, -0.05, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[hoodW * 0.76, closedD * 0.32]} />
            <meshStandardMaterial color="#94a3b8" metalness={0.3} roughness={0.4} />
          </mesh>
          {/* Pestillo de desenganche rápido del filtro */}
          <mesh position={[0, -0.1, closedD * 0.12]}>
            <boxGeometry args={[2.8, 0.3, 1.2]} />
            <meshStandardMaterial color="#64748b" roughness={0.5} />
          </mesh>
        </group>
      </group>

      {/* 4. Filtro de aluminio posterior (fijo en la base) */}
      <group position={[0, 0.2, -depth / 2 + closedD * 0.4 + 1.5]}>
        <mesh rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[hoodW * 0.82, closedD * 0.38]} />
          <meshStandardMaterial color="#cbd5e1" metalness={0.25} roughness={0.3} />
        </mesh>
        <mesh position={[0, -0.05, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[hoodW * 0.76, closedD * 0.32]} />
          <meshStandardMaterial color="#94a3b8" metalness={0.3} roughness={0.4} />
        </mesh>
        <mesh position={[0, -0.1, -closedD * 0.12]}>
          <boxGeometry args={[2.8, 0.3, 1.2]} />
          <meshStandardMaterial color="#64748b" roughness={0.5} />
        </mesh>
      </group>

      {/* 5. Iluminación LED Inferior (2 x LED DC 12V 2W) */}
      {[-hoodW * 0.28, hoodW * 0.28].map((lx, idx) => (
        <group key={`hood-led-${idx}`} position={[lx, 0.1, -depth / 2 + 5.0]}>
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[1.6, 1.6, 0.25, 20]} />
            <meshStandardMaterial color="#cbd5e1" metalness={0.88} roughness={0.2} />
          </mesh>
          <mesh position={[0, -0.1, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <circleGeometry args={[1.2, 20]} />
            <meshStandardMaterial
              color="#fffbeb"
              emissive="#fef08a"
              emissiveIntensity={0.95}
              roughness={0.2}
            />
          </mesh>
        </group>
      ))}

      {/* 6. Mandos Mecánicos (Interruptores basculantes laterales según manual de uso) */}
      {/* Interruptor de luz a la izquierda */}
      <group position={[-hoodW / 2 + 1.2, lipH / 2, depth / 2 - 3.5]}>
        <mesh position={[0, 0, 0]} rotation={[0, -Math.PI / 2, 0]}>
          <boxGeometry args={[1.6, 1.2, 0.3]} />
          <meshStandardMaterial color="#0f172a" roughness={0.8} />
        </mesh>
        <mesh position={[-0.2, 0, 0]} rotation={[0, -Math.PI / 2, 0]}>
          <boxGeometry args={[1.0, 0.7, 0.4]} />
          <meshStandardMaterial color="#e2e8f0" metalness={0.5} roughness={0.3} />
        </mesh>
      </group>

      {/* Interruptor de 2 velocidades a la derecha */}
      <group position={[hoodW / 2 - 1.2, lipH / 2, depth / 2 - 3.5]}>
        <mesh position={[0, 0, 0]} rotation={[0, Math.PI / 2, 0]}>
          <boxGeometry args={[1.8, 1.2, 0.3]} />
          <meshStandardMaterial color="#0f172a" roughness={0.8} />
        </mesh>
        <mesh position={[0.2, 0, 0]} rotation={[0, Math.PI / 2, 0]}>
          <boxGeometry args={[1.2, 0.7, 0.4]} />
          <meshStandardMaterial color="#e2e8f0" metalness={0.5} roughness={0.3} />
        </mesh>
      </group>
    </group>
  );
}

export function BuiltInOven({ width, height, depth }: { width: number; height: number; depth: number }) {
  return (
    <group position={[0, 0, depth / 2]}>
      {/* Horno Carcasa Interior Insertable */}
      <mesh position={[0, 0, -depth / 2 + 1]}>
        <boxGeometry args={[width - 1.0, height - 1.0, depth - 2]} />
        <meshStandardMaterial color="#1a1a1a" roughness={0.7} />
      </mesh>

      {/* Marco Exterior Inox Frontal */}
      <mesh position={[0, 0, 0.4]}>
        <boxGeometry args={[width, height, 1.2]} />
        <meshStandardMaterial color="#b5bac1" metalness={0.88} roughness={0.18} />
      </mesh>

      {/* Cristal Frontal Templado Negro */}
      <mesh position={[0, -height * 0.12, 0.9]}>
        <boxGeometry args={[width - 3.5, height * 0.65, 0.3]} />
        <meshStandardMaterial color="#080808" metalness={0.9} roughness={0.1} />
      </mesh>

      {/* Visor de Cristal Interior con Parrilla */}
      <mesh position={[0, -height * 0.12, 0.92]}>
        <boxGeometry args={[width - 8, height * 0.45, 0.2]} />
        <meshStandardMaterial color="#1c1917" metalness={0.5} roughness={0.4} />
      </mesh>
      <mesh position={[0, -height * 0.14, 0.93]}>
        <boxGeometry args={[width - 12, 1.2, 0.2]} />
        <meshStandardMaterial color="#cccccc" metalness={0.95} roughness={0.1} />
      </mesh>

      {/* Panel Superior Digital de Control */}
      <mesh position={[0, height / 2 - (height * 0.22) / 2 - 1.0, 0.9]}>
        <boxGeometry args={[width - 3.5, height * 0.20, 0.3]} />
        <meshStandardMaterial color="#0f172a" metalness={0.9} roughness={0.2} />
      </mesh>

      {/* Pantalla Display LED Naranja / Reloj */}
      <mesh position={[0, height / 2 - (height * 0.22) / 2 - 1.0, 1.1]}>
        <boxGeometry args={[14, 4, 0.1]} />
        <meshStandardMaterial color="#050505" metalness={0.9} roughness={0.2} />
      </mesh>
      {/* Dígitos luminosos LED */}
      <mesh position={[-2.4, height / 2 - (height * 0.22) / 2 - 1.0, 1.16]}>
        <boxGeometry args={[4.2, 1.8, 0.05]} />
        <meshStandardMaterial color="#f97316" emissive="#ea580c" emissiveIntensity={0.9} roughness={0.2} />
      </mesh>
      <mesh position={[2.8, height / 2 - (height * 0.22) / 2 - 1.0, 1.16]}>
        <boxGeometry args={[3.6, 1.8, 0.05]} />
        <meshStandardMaterial color="#f97316" emissive="#ea580c" emissiveIntensity={0.9} roughness={0.2} />
      </mesh>

      {/* Diales Giratorios Metálicos */}
      <mesh position={[-width / 2 + 6, height / 2 - (height * 0.22) / 2 - 1.0, 1.4]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[2.0, 2.0, 1.0, 24]} />
        <meshStandardMaterial color="#d4d4d8" metalness={0.9} roughness={0.15} />
      </mesh>
      <mesh position={[width / 2 - 6, height / 2 - (height * 0.22) / 2 - 1.0, 1.4]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[2.0, 2.0, 1.0, 24]} />
        <meshStandardMaterial color="#d4d4d8" metalness={0.9} roughness={0.15} />
      </mesh>

      {/* Tirador Frontal Horizontal Inox */}
      <mesh position={[0, height / 2 - height * 0.28, 2.8]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.7, 0.7, width - 8, 16]} />
        <meshStandardMaterial color="#e2e8f0" metalness={0.92} roughness={0.15} />
      </mesh>
      <mesh position={[-width / 2 + 6, height / 2 - height * 0.28, 1.8]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.6, 0.6, 1.8, 16]} />
        <meshStandardMaterial color="#94a3b8" metalness={0.85} roughness={0.2} />
      </mesh>
      <mesh position={[width / 2 - 6, height / 2 - height * 0.28, 1.8]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.6, 0.6, 1.8, 16]} />
        <meshStandardMaterial color="#94a3b8" metalness={0.85} roughness={0.2} />
      </mesh>
    </group>
  );
}

export function BuiltInMicrowave({ width, height, depth }: { width: number; height: number; depth: number }) {
  return (
    <group position={[0, 0, depth / 2]}>
      {/* Cuerpo Inserción */}
      <mesh position={[0, 0, -depth / 2 + 1]}>
        <boxGeometry args={[width - 1.0, height - 1.0, depth - 2]} />
        <meshStandardMaterial color="#18181b" roughness={0.7} />
      </mesh>

      {/* Marco Trim Kit Inox Frontal */}
      <mesh position={[0, 0, 0.4]}>
        <boxGeometry args={[width, height, 1.0]} />
        <meshStandardMaterial color="#b5bac1" metalness={0.88} roughness={0.18} />
      </mesh>

      {/* Puerta de Cristal Oscuro */}
      <mesh position={[-width * 0.12, 0, 0.9]}>
        <boxGeometry args={[width * 0.68, height - 3.5, 0.3]} />
        <meshStandardMaterial color="#0a0a0a" metalness={0.92} roughness={0.1} />
      </mesh>

      {/* Panel Táctil Lateral */}
      <mesh position={[width / 2 - (width * 0.22) / 2 - 1.2, 0, 0.9]}>
        <boxGeometry args={[width * 0.20, height - 3.5, 0.3]} />
        <meshStandardMaterial color="#0f172a" metalness={0.85} roughness={0.25} />
      </mesh>

      {/* Display LED Microondas */}
      <mesh position={[width / 2 - (width * 0.22) / 2 - 1.2, height / 2 - 5, 1.1]}>
        <boxGeometry args={[8, 3.2, 0.1]} />
        <meshStandardMaterial color="#000000" metalness={0.9} roughness={0.2} />
      </mesh>
      <mesh position={[width / 2 - (width * 0.22) / 2 - 1.2, height / 2 - 5, 1.16]}>
        <boxGeometry args={[5.2, 1.8, 0.05]} />
        <meshStandardMaterial color="#38bdf8" emissive="#0284c7" emissiveIntensity={0.9} roughness={0.2} />
      </mesh>

      {/* Botón Pulsador de Apertura */}
      <mesh position={[width / 2 - (width * 0.22) / 2 - 1.2, -height / 2 + 4.5, 1.2]}>
        <boxGeometry args={[7, 3, 0.4]} />
        <meshStandardMaterial color="#cbd5e1" metalness={0.85} roughness={0.2} />
      </mesh>
    </group>
  );
}

export function PortableMicrowave({ width, height, depth }: { width: number; height: number; depth: number }) {
  const mwWidth = Math.min(48, width - 4);
  const mwHeight = 28;
  const mwDepth = 36;
  return (
    <group position={[0, mwHeight / 2 + 0.6, 0]}>
      {/* 4 Patitas de Goma Antideslizantes */}
      {[-mwWidth / 2 + 3, mwWidth / 2 - 3].map((px) =>
        [-mwDepth / 2 + 3, mwDepth / 2 - 3].map((pz) => (
          <mesh key={`foot-${px}-${pz}`} position={[px, -mwHeight / 2 - 0.3, pz]}>
            <cylinderGeometry args={[1.0, 1.0, 0.6, 12]} />
            <meshStandardMaterial color="#18181b" roughness={0.9} />
          </mesh>
        ))
      )}

      {/* Chasis Principal Metálico de Sobremesa */}
      <mesh position={[0, 0, 0]} castShadow>
        <boxGeometry args={[mwWidth, mwHeight, mwDepth]} />
        <meshStandardMaterial color="#27272a" metalness={0.65} roughness={0.35} />
      </mesh>

      {/* Rejilla de Ventilación Lateral */}
      <mesh position={[-mwWidth / 2 - 0.1, 2, 0]} rotation={[0, 0, Math.PI / 2]}>
        <planeGeometry args={[12, 18]} />
        <meshStandardMaterial color="#18181b" roughness={0.8} />
      </mesh>

      {/* Marco Frontal */}
      <mesh position={[0, 0, mwDepth / 2 + 0.2]}>
        <boxGeometry args={[mwWidth - 0.8, mwHeight - 0.8, 0.6]} />
        <meshStandardMaterial color="#3f3f46" metalness={0.5} roughness={0.3} />
      </mesh>

      {/* Ventana de Cristal Templado de Puerta */}
      <mesh position={[-mwWidth * 0.14, 0, mwDepth / 2 + 0.6]}>
        <boxGeometry args={[mwWidth * 0.64, mwHeight - 4, 0.3]} />
        <meshStandardMaterial color="#09090b" metalness={0.95} roughness={0.08} />
      </mesh>

      {/* Plato Giratorio Interior visible */}
      <mesh position={[-mwWidth * 0.14, -mwHeight / 2 + 3, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[10, 10, 0.4, 24]} />
        <meshStandardMaterial color="#e4e4e7" transparent opacity={0.6} roughness={0.2} />
      </mesh>

      {/* Tirador Vertical de la Puerta */}
      <mesh position={[-mwWidth * 0.14 + (mwWidth * 0.64) / 2 - 2, 0, mwDepth / 2 + 1.8]}>
        <cylinderGeometry args={[0.4, 0.4, mwHeight - 10, 12]} />
        <meshStandardMaterial color="#e2e8f0" metalness={0.9} roughness={0.15} />
      </mesh>

      {/* Panel de Control Lateral Derecho */}
      <mesh position={[mwWidth / 2 - (mwWidth * 0.24) / 2 - 1.2, 0, mwDepth / 2 + 0.6]}>
        <boxGeometry args={[mwWidth * 0.22, mwHeight - 4, 0.3]} />
        <meshStandardMaterial color="#18181b" metalness={0.8} roughness={0.3} />
      </mesh>

      {/* Display LED */}
      <mesh position={[mwWidth / 2 - (mwWidth * 0.24) / 2 - 1.2, mwHeight / 2 - 4.5, mwDepth / 2 + 0.8]}>
        <boxGeometry args={[6.5, 2.8, 0.1]} />
        <meshStandardMaterial color="#000000" metalness={0.9} roughness={0.2} />
      </mesh>
      <mesh position={[mwWidth / 2 - (mwWidth * 0.24) / 2 - 1.2, mwHeight / 2 - 4.5, mwDepth / 2 + 0.86]}>
        <boxGeometry args={[4.2, 1.6, 0.05]} />
        <meshStandardMaterial color="#22c55e" emissive="#16a34a" emissiveIntensity={0.9} roughness={0.2} />
      </mesh>

      {/* Dial Giratorio Cromado */}
      <mesh position={[mwWidth / 2 - (mwWidth * 0.24) / 2 - 1.2, -1, mwDepth / 2 + 1.2]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[1.8, 1.8, 0.8, 20]} />
        <meshStandardMaterial color="#d4d4d8" metalness={0.9} roughness={0.15} />
      </mesh>

      {/* Botones de Inicio / Parada */}
      <mesh position={[mwWidth / 2 - (mwWidth * 0.24) / 2 - 1.2, -mwHeight / 2 + 5, mwDepth / 2 + 0.8]}>
        <boxGeometry args={[5.5, 2.0, 0.2]} />
        <meshStandardMaterial color="#ef4444" metalness={0.4} roughness={0.4} />
      </mesh>
    </group>
  );
}

function ClosetFoldedClothes({ position, width, depth }: { position: [number, number, number], width: number, depth: number }) {
  const colors = ['#fde047', '#fca5a5', '#ea580c', '#3b82f6', '#93c5fd', '#f8fafc', '#e2e8f0', '#1e3a8a', '#d1d5db', '#fcd34d'];
  const seed = Math.abs(Math.floor(position[0] * 10 + position[1] * 100));
  const itemW = Math.min(22, width - 2); 
  const itemD = Math.min(30, depth - 2); 
  const h = 2.5; 
  const numStacks = Math.max(1, Math.floor((width - 2) / (itemW + 2)));
  const startX = -((numStacks - 1) * (itemW + 2)) / 2;
  const stacks = [];
  for (let s = 0; s < numStacks; s++) {
    const stackSeed = seed + s * 10;
    const currentStackCount = 3 + (stackSeed % 4);
    const stackX = startX + s * (itemW + 2);
    for (let i = 0; i < currentStackCount; i++) {
      const rotationY = (Math.sin(stackSeed + i) * 0.1); 
      const offsetX = (Math.cos(stackSeed + i) * 0.5); 
      stacks.push(
        <mesh key={`stack-${s}-item-${i}`} position={[stackX + offsetX, i * h + h/2, 0]} rotation={[0, rotationY, 0]} castShadow>
          <boxGeometry args={[itemW - (i*0.2), h, itemD - (i*0.2)]} />
          <meshStandardMaterial color={colors[(stackSeed + i) % colors.length]} roughness={1.0} />
        </mesh>
      );
    }
  }
  return <group position={position}>{stacks}</group>;
}

function ClosetStorageBox({ position, width, depth }: { position: [number, number, number], width: number, depth: number }) {
  const boxW = Math.min(width * 0.8, 32);
  const boxD = Math.min(depth * 0.8, 38);
  const boxH = 20; 
  const yCenter = boxH / 2;
  const numBoxes = Math.max(1, Math.floor((width - 2) / (boxW + 4)));
  const startX = -((numBoxes - 1) * (boxW + 4)) / 2;
  const boxes = [];
  for (let i = 0; i < numBoxes; i++) {
    boxes.push(
      <group key={`sbox-${i}`} position={[startX + i * (boxW + 4), 0, 0]}>
        <mesh position={[0, yCenter, 0]} castShadow>
          <boxGeometry args={[boxW, boxH, boxD]} />
          <meshStandardMaterial color="#e5d3b3" roughness={0.9} /> 
        </mesh>
        <mesh position={[0, boxH + 0.5, 0]} castShadow>
          <boxGeometry args={[boxW + 1.5, 2, boxD + 1.5]} />
          <meshStandardMaterial color="#f0e2c8" roughness={0.8} />
        </mesh>
        <mesh position={[0, yCenter, boxD/2 + 0.1]}>
           <boxGeometry args={[5, 2, 0.2]} />
           <meshStandardMaterial color="#a39171" />
        </mesh>
      </group>
    );
  }
  return <group position={position}>{boxes}</group>;
}

function ClosetShoePair({ position }: { position: [number, number, number] }) {
  return (
    <group position={position}>
      <mesh position={[-5, 3, 0]} rotation={[Math.PI/2, 0, 0]} castShadow>
         <capsuleGeometry args={[3, 12, 4, 16]} />
         <meshStandardMaterial color="#ffffff" roughness={0.5} />
      </mesh>
      <mesh position={[5, 3, 0]} rotation={[Math.PI/2, 0, 0]} castShadow>
         <capsuleGeometry args={[3, 12, 4, 16]} />
         <meshStandardMaterial color="#ffffff" roughness={0.5} />
      </mesh>
    </group>
  );
}

function ClosetHangingClothes({ position, color, maxW, availableH, maxD, index = 0, isLong = false }: { position: [number, number, number], color: string, maxW: number, availableH: number, maxD: number, index?: number, isLong?: boolean }) {
  // En armarios/clósets, las perchas van perpendiculares a la barra (hombros alineados con el fondo Z, espesor fino en X)
  const hangerDepth = Math.max(26, Math.min(38, maxD - 12));
  const targetH = isLong ? 100 : 62;
  const shirtH = Math.max(25, Math.min(targetH, availableH - 6)); 
  const rotY = Math.sin(index * 23.4) * 0.03; 
  const isOpen = index % 3 === 0; 
  return (
    <group position={position} rotation={[0, rotY, 0]}>
       {/* Gancho metálico abrazando la barra ovalada que pasa a lo largo del eje X */}
       <mesh position={[0, 0, 0]} rotation={[0, Math.PI / 2, 0]}>
          <torusGeometry args={[1.2, 0.12, 8, 24, Math.PI * 1.4]} />
          <meshStandardMaterial color="#d4d4d8" metalness={0.85} roughness={0.18} />
       </mesh>
       <mesh position={[0, -1.8, 0]}>
          <cylinderGeometry args={[0.12, 0.12, 1.8, 8]} />
          <meshStandardMaterial color="#d4d4d8" metalness={0.85} roughness={0.18} />
       </mesh>
       {/* Percha de madera orientada a lo largo del fondo Z (profundidad del clóset) */}
       <mesh position={[0, -2.8, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.35, 0.35, hangerDepth * 0.90, 8]} />
          <meshStandardMaterial color="#d4a373" roughness={0.9} />
       </mesh>
       {/* Cuerpo de la prenda con caída natural: fina en X (6.5cm espesor) y con hombreras en Z */}
       <mesh position={[0, -2.8 - shirtH / 2, 0]} scale={[0.18, 1, 1]} castShadow>
          <cylinderGeometry args={[hangerDepth / 2.3, hangerDepth / 2.0, shirtH, 16]} />
          <meshStandardMaterial color={color} roughness={0.95} />
       </mesh>
       {isOpen && (
          <mesh position={[0, -2.8 - shirtH / 2, hangerDepth / 2 - 0.5]}>
            <boxGeometry args={[0.8, shirtH * 0.85, 0.35]} />
            <meshStandardMaterial color="#111111" opacity={0.3} transparent />
          </mesh>
       )}
    </group>
  );
}

interface CabinetProps extends CabinetType {
  index?: number;
  overlapCount?: number;
}

function CabinetBase({ id, type, variant, width, height, depth, position, rotation, color, structureColor, doorColor, drawerFrontColor, drawerInnerColor, shelfColor, backColor, socleColor, structureMaterial, doorMaterial, drawerFrontMaterial, drawerInnerMaterial, shelfMaterial, backMaterial, socleMaterial, grainDirection, grainElements, hplBalancer, isOpen, openElements, index, overlapCount = 0, shelvesCount, shelvesCountLower, shelvesCountUpper, drawersCount, hasHanger, hasDoors, innerDrawers, handleConfig: propHandleConfig, leftCoverPanel, rightCoverPanel, backThickness, drawerBottomMaterial, drawerBottomThickness, closetSocleHeight, closetSocleColorMode, blindWidth, cornerFillerFront, cornerFillerReturn, cornerLeftDepth, cornerRightDepth, towerLowerType, towerRearVentilation, overFridgeFrontType, accessories }: CabinetProps) {
   const assemblyHighlight = useAssemblyHighlight();
   const { activeCabinetId, selectedCabinetIds, setActiveCabinet, setDraggingCabinetId, setToolMode, showSocle, socleHeight, cabinets, walls, architecturalElements, roomConfig, islandBackConfig, viewMode, golaSystem, countertopConfig, qstoneCatalog, setOpenElement, handleConfig: storeHandleConfig } = useKitchenStore();
   const handleConfig = propHandleConfig || storeHandleConfig;

   // Sanitización estricta: Piedras y cuarzos Qstone aplican ÚNICAMENTE a la cubierta.
   // Si por error se asignó una textura de piedra a un gabinete, revertir al color base de melamina.
   const isStoneUrl = (u?: string) => {
     if (!u) return false;
     return qstoneCatalog?.some((q) => q.id === u || (Boolean(q.textureUrl) && !q.textureUrl?.startsWith('#') && !u.startsWith('#') && q.textureUrl === u));
   };

   const safeStructureColor = isStoneUrl(structureColor) ? undefined : structureColor;
   const safeDoorColor = isStoneUrl(doorColor) ? undefined : doorColor;
   const safeDrawerFrontColor = isStoneUrl(drawerFrontColor) ? undefined : drawerFrontColor;
   const safeShelfColor = isStoneUrl(shelfColor) ? undefined : shelfColor;
   const safeColor = isStoneUrl(color) ? undefined : color;

   const cStructure = safeStructureColor || safeColor || '#f8fafc';
   const cDoors = safeDoorColor || safeColor || '#f8fafc';
   const cDrawers = safeDrawerFrontColor || safeColor || '#f8fafc';
   const cInner = drawerInnerColor || safeStructureColor || safeColor || '#f8fafc';
   const cShelves = safeShelfColor || safeColor || cStructure;
   const isDurolacBack = backMaterial === 'durolac' || backThickness === 3 || (!backMaterial && !backThickness && (!backColor || backColor === '#FFFFFF' || backColor === '#f8fafc'));
   const resolvedBackThicknessMm = backThickness || (isDurolacBack ? 3 : (backMaterial === 'melamina' || backMaterial === 'hpl' ? 15 : 3));
   const realBackThicknessCm = resolvedBackThicknessMm / 10;
   const cBack = isDurolacBack ? '#FFFFFF' : (backColor || safeStructureColor || safeColor || '#f8fafc');
   const cSocle = socleColor || '#111';
   const cabinetIndex = typeof index === 'number' ? index : cabinets.findIndex((c) => c.id === id);
   const isBaseOrIsland = type === 'base' || type === 'island';
   const isGolaActive = (golaSystem === 'aluminum' || golaSystem === 'black') && isBaseOrIsland;
   const golaColor = golaSystem === 'black' ? '#18181b' : '#e2e8f0';
   const golaMetalness = golaSystem === 'black' ? 0.25 : 0.45;
   const golaRoughness = golaSystem === 'black' ? 0.70 : 0.28;

   // Cálculo paramétrico de regrueso y holgura de faldón de cubierta
   const activeProduct = countertopConfig?.enabled && isBaseOrIsland
      ? (qstoneCatalog?.find((p) => p.id === countertopConfig.selectedProductId) || qstoneCatalog?.[0])
      : null;
   const stoneThicknessCm = (activeProduct?.thicknessMm || 20) / 10;
   const cabinetRun = useMemo(() => {
      if (!countertopConfig?.enabled || !isBaseOrIsland) return null;
      const runs = detectContinuousCabinetRuns(
         cabinets,
         countertopConfig,
         walls,
         architecturalElements,
         roomConfig,
         islandBackConfig
      );
      return runs.find((r) => r.cabinets.some((c) => c.id === id)) || null;
   }, [countertopConfig, isBaseOrIsland, cabinets, walls, architecturalElements, roomConfig, islandBackConfig, id]);
   const isHpl8mmProduct = Boolean(
      activeProduct && (activeProduct.thicknessMm === 8 || activeProduct.materialType === 'hpl_abet')
   );
   const rawRegruesoCm = (countertopConfig?.enabled && isBaseOrIsland && !isHpl8mmProduct)
      ? (cabinetRun
          ? getRunEffectiveRegruesoCm(cabinetRun, countertopConfig, activeProduct)
          : (type === 'island'
              ? (countertopConfig.islandRegruesoCm ?? countertopConfig.regruesoCm ?? 0)
              : (countertopConfig.baseRegruesoCm ?? countertopConfig.regruesoCm ?? 0)))
      : 0;
   const leftCoverRegruesoDropCm =
      isBaseOrIsland && cabinetRun && cabinetRun.cabinets[0]?.id === id
         ? computeLateralRegruesoDropCm(cabinetRun, 'left', countertopConfig, activeProduct)
         : 0;
   const rightCoverRegruesoDropCm =
      isBaseOrIsland && cabinetRun && cabinetRun.cabinets[cabinetRun.cabinets.length - 1]?.id === id
         ? computeLateralRegruesoDropCm(cabinetRun, 'right', countertopConfig, activeProduct)
         : 0;
   const regruesoDeduct = isGolaActive
      ? Math.max(0, rawRegruesoCm - 3.5)
      : (rawRegruesoCm > 0 ? (Math.max(0, rawRegruesoCm - stoneThicknessCm) + (rawRegruesoCm > stoneThicknessCm ? 0.3 : 0)) : 0);
   const showDimensions = useStore((s) => s.showDimensions);
   const dimensionLevel = useStore((s) => s.dimensionLevel);
   const isGolaGloballyActive = golaSystem === 'aluminum' || golaSystem === 'black';
   const showHandle = !isGolaGloballyActive && handleConfig && handleConfig.model !== 'none';
   const isPestanaHandle = handleConfig?.model === 'ce' || handleConfig?.model === 'oslo';
   const isMultiSelected = selectedCabinetIds.includes(id);
   const isActive = activeCabinetId === id || isMultiSelected;
   const is2D = viewMode === '2d';

   const isElementOpen = (key: string) => {
      return openElements?.[key] ?? isOpen ?? false;
   };

   const thisCabinetObj = cabinets.find((c) => c.id === id);
   const getDoorHinge = (doorKey: string, defaultSide: 'left' | 'right' = 'left') => {
      if (thisCabinetObj?.doorHingeSides?.[doorKey]) {
         return thisCabinetObj.doorHingeSides[doorKey] === 'right';
      }
      if ((doorKey === 'door-0' || doorKey === 'door-top') && thisCabinetObj?.hingeSide) {
         return thisCabinetObj.hingeSide === 'right';
      }
      return defaultSide === 'right';
   };

   // Criterio Planimétrico BIM: Detección de extremos libres de fila / batería
   const safeRot = Number(rotation) || 0;
   const safePos: [number, number, number] = [
      Number(position?.[0]) || 0,
      Number(position?.[1]) || 0,
      Number(position?.[2]) || 0,
   ];
   const cos = Math.cos(safeRot);
   const sin = Math.sin(safeRot);

   const leftFlankWorld: [number, number] = [
      safePos[0] + (-width / 2) * cos,
      safePos[2] - (-width / 2) * sin,
   ];
   const rightFlankWorld: [number, number] = [
      safePos[0] + (width / 2) * cos,
      safePos[2] - (width / 2) * sin,
   ];

   const isFloorCabinet = type !== 'wall';

   const leftNeighbor = cabinets.find((c) => {
      if (c.id === id) return false;
      const cIsFloor = c.type !== 'wall';
      if (isFloorCabinet !== cIsFloor) return false; // distinto nivel (piso vs aéreo)
      const cSafeRot = Number(c.rotation) || 0;
      const cCos = Math.cos(cSafeRot);
      const cSin = Math.sin(cSafeRot);
      const cPos = c.position || [0, 0, 0];
      const cRight: [number, number] = [
         cPos[0] + (c.width / 2) * cCos,
         cPos[2] - (c.width / 2) * cSin,
      ];
      const cLeft: [number, number] = [
         cPos[0] + (-c.width / 2) * cCos,
         cPos[2] - (-c.width / 2) * cSin,
      ];
      const d1 = Math.hypot(leftFlankWorld[0] - cRight[0], leftFlankWorld[1] - cRight[1]);
      const d2 = Math.hypot(leftFlankWorld[0] - cLeft[0], leftFlankWorld[1] - cLeft[1]);
      const dCorner = Math.hypot(leftFlankWorld[0] - cPos[0], leftFlankWorld[1] - cPos[2]);
      return d1 < 5 || d2 < 5 || dCorner < (c.width / 2 + 5);
   });

   const rightNeighbor = cabinets.find((c) => {
      if (c.id === id) return false;
      const cIsFloor = c.type !== 'wall';
      if (isFloorCabinet !== cIsFloor) return false;
      const cSafeRot = Number(c.rotation) || 0;
      const cCos = Math.cos(cSafeRot);
      const cSin = Math.sin(cSafeRot);
      const cPos = c.position || [0, 0, 0];
      const cLeft: [number, number] = [
         cPos[0] + (-c.width / 2) * cCos,
         cPos[2] - (-c.width / 2) * cSin,
      ];
      const cRight: [number, number] = [
         cPos[0] + (c.width / 2) * cCos,
         cPos[2] - (c.width / 2) * cSin,
      ];
      const d1 = Math.hypot(rightFlankWorld[0] - cLeft[0], rightFlankWorld[1] - cLeft[1]);
      const d2 = Math.hypot(rightFlankWorld[0] - cRight[0], rightFlankWorld[1] - cRight[1]);
      const dCorner = Math.hypot(rightFlankWorld[0] - cPos[0], rightFlankWorld[1] - cPos[2]);
      return d1 < 5 || d2 < 5 || dCorner < (c.width / 2 + 5);
   });

   const hasNeighborLeft = Boolean(leftNeighbor);
   const hasNeighborRight = Boolean(rightNeighbor);

   // Cota de alto: Se dibuja únicamente en el extremo izquierdo libre, o en el extremo derecho si el izquierdo está tapado, o cuando está seleccionado
   const showHeightDimension = (!leftNeighbor) || isActive || (leftNeighbor && height > leftNeighbor.height + 5);

   // Cota de profundidad: Se dibuja únicamente en el extremo exterior libre derecho (o cuando está seleccionado)
   const showDepthDimension = (!rightNeighbor) || isActive;

   const getPieceGrain = (key: string) => {
      return grainElements?.[key] ?? grainDirection ?? 'vertical';
   };

   const parseColor = (val: string, mat?: 'melamina' | 'hpl' | 'durolac', grainKey?: string) => {
      const isTex = !val.startsWith('#');
      return {
         color: isTex ? '#ffffff' : val,
         textureUrl: isTex ? val : undefined,
         materialType: mat === 'durolac' ? 'melamina' : mat,
         grainDirection: grainKey ? getPieceGrain(grainKey) : grainDirection,
         hplBalancerOverride: hplBalancer
      };
   };

   const rawStoreThickness = useStore((s) => s.thickness);
   const thickness = rawStoreThickness && rawStoreThickness >= 1.2 ? Number(rawStoreThickness.toFixed(2)) : 1.8;

   // Riel Gola Continuo (Provelcar 300cm):
   // Pasa continuo a lo ancho completo del gabinete (-width/2 a +width/2) alojándose perfectamente
   // en los rebajes CNC de los laterales sin interrupciones ni desfaces visuales.
   const golaSpan = width;
   const golaCenterX = 0;

   const isCloset = type === 'closet';
   const isBaseOrTall = type === 'base' || type === 'tall' || type === 'island';
   const effSocleH = isCloset ? (closetSocleHeight ?? 7) : (socleHeight ?? 10);
   const legsHeight = (isBaseOrTall || isCloset) ? effSocleH : 0;
   const cabH = height - legsHeight;
   const innerW = width - (thickness * 2);
   const gap = 0.3; // 3mm de cantería
   const isWineRack = variant?.includes('wine_rack') || variant === 'base_wine_rack' || variant === 'wall_wine_rack' || variant === 'tall_wine_rack' || variant === 'island_wine_rack';
   const isOpenVariant = variant === 'open' || variant === 'tall_open' || variant === 'wall_open';
   const hasFronts = !isWineRack && !isOpenVariant && type !== 'decoration';
   // Criterio de ensamble industrial: la profundidad total 'depth' incluye el espesor del frente.
   // El cuerpo del mueble (laterales, piso, techo) tiene profundidad 'bodyDepth' retranqueado en -thickness/2.
   const bodyDepth = hasFronts ? (depth - thickness) : depth;
   const bodyCenterZ = hasFronts ? (-thickness / 2) : 0;
   const frontZ = hasFronts ? (depth / 2 - thickness / 2) : depth / 2;
   const isWidthOver60 = width > 60;
   const effectiveVariant = variant === 'wall_over_fridge'
      ? (overFridgeFrontType === 'lift_up' ? 'wall_lift_up' : 'wall_2_doors')
      : (variant === 'wall_1_door' && isWidthOver60)
      ? 'wall_2_doors'
      : (variant || (isWidthOver60 ? '2_doors' : '1_door'));

   const renderParametricBody = () => {
      // 1. Renderizado de Elementos de Decoración & Electrodomésticos Especializados
      if (type === 'decoration' || variant === 'deco_stove' || variant === 'deco_fridge' || variant === 'deco_hood' || variant === 'deco_plant' || variant === 'deco_dishwasher' || variant === 'deco_barstool') {
         if (variant === 'deco_stove') {
            return <StoveFDVUnique90 width={width} height={height} depth={depth} />;
         }
         if (variant === 'deco_fridge') {
            return <FridgeFDVSignatureSBS width={width} height={height} depth={depth} />;
         }
         if (variant === 'deco_hood') {
            return <HoodFDVConic90 width={width} height={height} depth={depth} />;
         }
         if (variant === 'deco_plant') {
            return <PlantDecoration width={width} height={height} depth={depth} />;
         }
         if (variant === 'deco_dishwasher') {
            return <DishwasherFDVActive12C width={width} height={height} depth={depth} />;
         }
         if (variant === 'deco_barstool') {
            return <BarStoolDecoration width={width} height={height} depth={depth} />;
         }
      }

      const renderCoverPanels = () => {
         const coverDepth = (hasFronts || isWineRack) ? depth : bodyDepth;
         const coverZ = (hasFronts || isWineRack) ? 0 : bodyCenterZ;
         const isOverFridgeWall = variant === 'wall_over_fridge';
         const wallElevationCm = Math.max(0, safePos[1] - height / 2);

         return (
            <>
               {leftCoverPanel?.enabled && (() => {
                  const coverThick = leftCoverPanel.thickness || thickness;
                  const coverExtendWallToFloor = Boolean(leftCoverPanel.extendToFloor && isOverFridgeWall);
                  const coverExtend = leftCoverPanel.extendToFloor && (isBaseOrTall || isCloset);
                  const baseCoverH = coverExtendWallToFloor ? (wallElevationCm + height) : (coverExtend ? height : cabH);
                  const coverH = Math.max(10, baseCoverH - leftCoverRegruesoDropCm);
                  const coverY = coverExtendWallToFloor
                     ? (height - wallElevationCm) / 2
                     : (coverExtend ? coverH / 2 : legsHeight + coverH / 2);
                  const coverColor = leftCoverPanel.color || cDoors;
                  const coverMat = leftCoverPanel.material || doorMaterial;
                  const effectiveCoverDepth = leftCoverPanel.depth || coverDepth;
                  const effectiveCoverZ = leftCoverPanel.depth 
                     ? (depth / 2 - effectiveCoverDepth / 2) 
                     : coverZ;
                  const xPos = -width / 2 - coverThick / 2;
                  return (
                     <Board
                        key="cover-panel-left"
                        position={[xPos, coverY, effectiveCoverZ]}
                        args={[coverThick, coverH, effectiveCoverDepth]}
                        {...parseColor(coverColor, coverMat, 'leftCover')}
                        assemblyPartKey="cover_left"
                     />
                  );
               })()}
               {rightCoverPanel?.enabled && (() => {
                  const coverThick = rightCoverPanel.thickness || thickness;
                  const coverExtendWallToFloor = Boolean(rightCoverPanel.extendToFloor && isOverFridgeWall);
                  const coverExtend = rightCoverPanel.extendToFloor && (isBaseOrTall || isCloset);
                  const baseCoverH = coverExtendWallToFloor ? (wallElevationCm + height) : (coverExtend ? height : cabH);
                  const coverH = Math.max(10, baseCoverH - rightCoverRegruesoDropCm);
                  const coverY = coverExtendWallToFloor
                     ? (height - wallElevationCm) / 2
                     : (coverExtend ? coverH / 2 : legsHeight + coverH / 2);
                  const coverColor = rightCoverPanel.color || cDoors;
                  const coverMat = rightCoverPanel.material || doorMaterial;
                  const effectiveCoverDepth = rightCoverPanel.depth || coverDepth;
                  const effectiveCoverZ = rightCoverPanel.depth 
                     ? (depth / 2 - effectiveCoverDepth / 2) 
                     : coverZ;
                  const xPos = width / 2 + coverThick / 2;
                  return (
                     <Board
                        key="cover-panel-right"
                        position={[xPos, coverY, effectiveCoverZ]}
                        args={[coverThick, coverH, effectiveCoverDepth]}
                        {...parseColor(coverColor, coverMat, 'rightCover')}
                        assemblyPartKey="cover_right"
                     />
                  );
               })()}
            </>
         );
      };

      const renderFronts = () => {
         if (variant === 'open') return null;
         
          const renderUndermountDrawer = (
            keyPrefix: string, 
            yPos: number, 
            drawerH: number, 
            colorProps: any, 
            drawerKey = 'drawer-0',
            isVeggie = false,
            veggieType: 'lemons' | 'apples' | 'potatoes' | null = null,
            assemblyDrawerIndex?: number,
            boxSideHeightCm?: number
          ) => {
            const resolvedDrwIdx = assemblyDrawerIndex !== undefined
              ? assemblyDrawerIndex
              : (() => {
                  const m = keyPrefix.match(/(\d+)$/);
                  if (m) return parseInt(m[1], 10);
                  const dk = drawerKey.match(/(\d+)$/);
                  return dk ? parseInt(dk[1], 10) : 0;
                })();
            const drwPrefix = `drawer_${resolvedDrwIdx}`;
            const innerDepthMm = (bodyDepth - 1.5) * 10;
            const nominalLength = getNominalSlideLength(innerDepthMm) / 10; // cm
            const drawerBoxLength = nominalLength; // SKL = NL para corredera telescópica
            
            const drawerBoxZCenter = (depth/2 - thickness) - drawerBoxLength/2;
            const slideZCenter = (depth/2 - thickness) - nominalLength/2;
            
            // SKW = LW - 26mm (Holgura telescópica estándar 13mm por lado)
            const skw = innerW - 2.6; 
            const targetSideH = boxSideHeightCm ?? (drawerH > 24 ? 18 : 12);
            const sideHeight = Math.min(targetSideH, Math.max(10, drawerH - 3));
            const boxBottomOffset = Math.min(1.8, Math.max(0.8, (drawerH - sideHeight) / 2));
            const yBoxBottom = (yPos - drawerH / 2) + boxBottomOffset;
            const yBoxCenter = yBoxBottom + sideHeight / 2;
            const yBottomPanel = yBoxBottom + 1.2;
            
            const botSpecs = getDrawerBottomSpecs(width, cInner, drawerInnerMaterial, thickness, drawerBottomMaterial);
            const botPanelY = botSpecs.isDurolac ? yBottomPanel + 0.15 : yBottomPanel + thickness / 2;
            const botPanelThickness = botSpecs.thicknessCm;
            const botColorProps = botSpecs.isDurolac ? { color: '#ffffff' } : parseColor(cInner, drawerInnerMaterial);
            
            return (
               <group key={keyPrefix}>
                  {/* Corredera Telescópica Fija (Lateral del gabinete) - Montada al centro de la altura */}
                  <group position={[-innerW/2 + 0.35, yBoxCenter, slideZCenter]}>
                     <mesh castShadow>
                        <boxGeometry args={[0.4, 4.5, nominalLength]} />
                        <meshStandardMaterial color="#d8dde6" metalness={0.15} roughness={0.35} />
                     </mesh>
                     <mesh position={[0.15, 0, 0]}>
                        <boxGeometry args={[0.12, 1.8, nominalLength - 2]} />
                        <meshStandardMaterial color="#c5cbd3" metalness={0.2} roughness={0.4} />
                     </mesh>
                  </group>
                  <group position={[innerW/2 - 0.35, yBoxCenter, slideZCenter]}>
                     <mesh castShadow>
                        <boxGeometry args={[0.4, 4.5, nominalLength]} />
                        <meshStandardMaterial color="#d8dde6" metalness={0.15} roughness={0.35} />
                     </mesh>
                     <mesh position={[-0.15, 0, 0]}>
                        <boxGeometry args={[0.12, 1.8, nominalLength - 2]} />
                        <meshStandardMaterial color="#c5cbd3" metalness={0.2} roughness={0.4} />
                     </mesh>
                  </group>

                  <AnimatedDrawer 
                     openZOffset={drawerBoxLength - 3} 
                     forceOpen={isElementOpen(drawerKey)}
                  >
                     {/* Drawer Front */}
                     {isVeggie ? (
                        <VeggieFrontBoard
                           position={[0, yPos, frontZ]}
                           width={width - gap * 2}
                           height={drawerH}
                           thickness={thickness}
                           holeW={Math.min(36, Math.max(22, Math.round((width - gap * 2) * 0.55)))}
                           holeH={Math.min(7.0, Math.max(5.0, drawerH * 0.35))}
                           colorProps={colorProps}
                           assemblyPartKey={`${drwPrefix}_front`}
                        />
                     ) : (
                        <Board position={[0, yPos, frontZ]} args={[width - gap*2, drawerH, thickness]} {...colorProps} isFrontPanel={true} globalPosition={[position[0] + 0, position[1] + yPos, position[2] + frontZ]} assemblyPartKey={`${drwPrefix}_front`} />
                     )}

                     {/* Tirador Cajón 3D (Omitido en verdulero ya que la perforación actúa como tirador) */}
                     {showHandle && !isVeggie && (
                       <group position={[0, yPos + (isPestanaHandle ? drawerH / 2 : (drawerH > 22 ? drawerH * 0.15 : 0)), frontZ + thickness / 2]}>
                         <KitchenHandle3D config={handleConfig} orientation="horizontal" isUpper={false} thickness={thickness} />
                       </group>
                     )}
                     
                     {/* Drawer Box (Sides, Back, Front Contrafrente, Bottom) */}
                     <Board position={[-skw/2 + thickness/2, yBoxCenter, drawerBoxZCenter]} args={[thickness, sideHeight, drawerBoxLength]} {...parseColor(cInner, drawerInnerMaterial)} assemblyPartKey={`${drwPrefix}_side_left`} />
                     <Board position={[skw/2 - thickness/2, yBoxCenter, drawerBoxZCenter]} args={[thickness, sideHeight, drawerBoxLength]} {...parseColor(cInner, drawerInnerMaterial)} assemblyPartKey={`${drwPrefix}_side_right`} />
                     <Board position={[0, yBoxCenter + 0.6, drawerBoxZCenter - drawerBoxLength/2 + thickness/2]} args={[skw - thickness*2, sideHeight - 1.2, thickness]} {...parseColor(cInner, drawerInnerMaterial)} assemblyPartKey={`${drwPrefix}_back`} />
                     {isVeggie ? (
                        <VeggieInnerFrontBoard
                           position={[0, yBoxCenter + 0.6, drawerBoxZCenter + drawerBoxLength / 2 - thickness / 2]}
                           width={skw - thickness * 2}
                           height={sideHeight - 1.2}
                           thickness={thickness}
                           holeW={Math.min(36, Math.max(22, Math.round((width - gap * 2) * 0.55)))}
                           holeH={Math.min(7.0, Math.max(5.0, drawerH * 0.35))}
                           holeOffsetY={yPos - (yBoxCenter + 0.6)}
                           colorProps={parseColor(cInner, drawerInnerMaterial)}
                           assemblyPartKey={`${drwPrefix}_inner_front`}
                        />
                     ) : (
                        <Board 
                           position={[0, yBoxCenter + 0.6, drawerBoxZCenter + drawerBoxLength / 2 - thickness / 2]} 
                           args={[skw - thickness*2, sideHeight - 1.2, thickness]} 
                           {...parseColor(cInner, drawerInnerMaterial)} 
                           assemblyPartKey={`${drwPrefix}_inner_front`}
                        />
                     )}
                     <Board position={[0, botPanelY, drawerBoxZCenter]} args={[skw - thickness*2, botPanelThickness, drawerBoxLength - thickness*2]} {...botColorProps} assemblyPartKey={`${drwPrefix}_bottom`} />
                     
                     {/* Vegetales decorativos en verdulero */}
                     {isVeggie && veggieType === 'lemons' && (
                        <group position={[0, botPanelY + 2.3, drawerBoxZCenter + drawerBoxLength / 2 - 6]}>
                           <mesh position={[-5.5, 0, 0]} castShadow><sphereGeometry args={[2.2, 16, 16]} /><meshStandardMaterial color="#facc15" roughness={0.4} /></mesh>
                           <mesh position={[0, 0, 0.5]} castShadow><sphereGeometry args={[2.3, 16, 16]} /><meshStandardMaterial color="#eab308" roughness={0.4} /></mesh>
                           <mesh position={[5.5, 0, 0]} castShadow><sphereGeometry args={[2.2, 16, 16]} /><meshStandardMaterial color="#fde047" roughness={0.4} /></mesh>
                        </group>
                     )}
                     {isVeggie && veggieType === 'apples' && (
                        <group position={[0, botPanelY + 3.0, drawerBoxZCenter + drawerBoxLength / 2 - 6]}>
                           <mesh position={[-6.5, 0, 0]} castShadow><sphereGeometry args={[2.8, 16, 16]} /><meshStandardMaterial color="#991b1b" roughness={0.35} /></mesh>
                           <mesh position={[0, 0, 0.5]} castShadow><sphereGeometry args={[3.0, 16, 16]} /><meshStandardMaterial color="#b91c1c" roughness={0.35} /></mesh>
                           <mesh position={[6.5, 0, 0]} castShadow><sphereGeometry args={[2.8, 16, 16]} /><meshStandardMaterial color="#ea580c" roughness={0.35} /></mesh>
                        </group>
                     )}
                     {isVeggie && veggieType === 'potatoes' && (
                        <group position={[0, botPanelY + 2.8, drawerBoxZCenter + drawerBoxLength / 2 - 6]}>
                           <mesh position={[-6.5, 0, 0]} castShadow><sphereGeometry args={[2.7, 16, 16]} /><meshStandardMaterial color="#a16207" roughness={0.8} /></mesh>
                           <mesh position={[0, 0, 0.5]} castShadow><sphereGeometry args={[2.9, 16, 16]} /><meshStandardMaterial color="#854d0e" roughness={0.8} /></mesh>
                           <mesh position={[6.5, 0, 0]} castShadow><sphereGeometry args={[2.6, 16, 16]} /><meshStandardMaterial color="#15803d" roughness={0.6} /></mesh>
                        </group>
                     )}
                     
                     {/* Uniones del Cajón a la Trasera y al Contrafrente */}
                     <AssemblyJoint position={[-skw/2 + thickness, yBoxCenter + 0.6, drawerBoxZCenter - drawerBoxLength/2 + thickness/2]} length={sideHeight - 1.2} axis="y" pointing="right" thickness={thickness} useDrawerAssemblyType />
                     <AssemblyJoint position={[skw/2 - thickness, yBoxCenter + 0.6, drawerBoxZCenter - drawerBoxLength/2 + thickness/2]} length={sideHeight - 1.2} axis="y" pointing="left" thickness={thickness} useDrawerAssemblyType />
                     <AssemblyJoint position={[-skw/2 + thickness, yBoxCenter + 0.6, drawerBoxZCenter + drawerBoxLength/2 - thickness/2]} length={sideHeight - 1.2} axis="y" pointing="right" thickness={thickness} useDrawerAssemblyType />
                     <AssemblyJoint position={[skw/2 - thickness, yBoxCenter + 0.6, drawerBoxZCenter + drawerBoxLength/2 - thickness/2]} length={sideHeight - 1.2} axis="y" pointing="left" thickness={thickness} useDrawerAssemblyType />

                     {/* Rieles Telescópicos Móviles (Fijados al lateral exterior del cajón, a media altura) */}
                     <group position={[-skw/2 - 0.35, yBoxCenter, drawerBoxZCenter]}>
                        <mesh castShadow>
                           <boxGeometry args={[0.35, 3.5, drawerBoxLength]} />
                           <meshStandardMaterial color="#e2e8f0" metalness={0.15} roughness={0.35} />
                        </mesh>
                        {/* Gatillo plástico de desacople */}
                        <mesh position={[-0.12, 0, drawerBoxLength/2 - 3.5]}>
                           <boxGeometry args={[0.15, 1.4, 2.8]} />
                           <meshStandardMaterial color="#94a3b8" roughness={0.5} />
                        </mesh>
                     </group>
                     <group position={[skw/2 + 0.35, yBoxCenter, drawerBoxZCenter]}>
                        <mesh castShadow>
                           <boxGeometry args={[0.35, 3.5, drawerBoxLength]} />
                           <meshStandardMaterial color="#e2e8f0" metalness={0.15} roughness={0.35} />
                        </mesh>
                        <mesh position={[0.12, 0, drawerBoxLength/2 - 3.5]}>
                           <boxGeometry args={[0.15, 1.4, 2.8]} />
                           <meshStandardMaterial color="#94a3b8" roughness={0.5} />
                        </mesh>
                     </group>
                  </AnimatedDrawer>
               </group>
            );
         };

         const renderSinkUDrawer = (yPos: number, drawerH: number, colorProps: any, drawerKey = 'drawer-0') => {
            const innerDepthMm = (depth - 1.5) * 10;
            const nominalLength = getNominalSlideLength(innerDepthMm) / 10; // cm
            const drawerBoxLength = nominalLength;
            const drawerBoxZCenter = (depth / 2 - thickness) - drawerBoxLength / 2;
            const slideZCenter = (depth / 2 - thickness) - nominalLength / 2;
            const skw = innerW - 2.6;
            const sideHeight = Math.min(14, Math.max(10, drawerH - 4));
            const boxBottomOffset = Math.min(1.8, Math.max(0.8, (drawerH - sideHeight) / 2));
            const yBoxBottom = (yPos - drawerH / 2) + boxBottomOffset;
            const yBoxCenter = yBoxBottom + sideHeight / 2;
            const yBottomPanel = yBoxBottom + 1.2;

            // Dimensiones del calado central en U para salvar el sifón sanitario
            const uCutoutW = Math.min(32, Math.max(22, width * 0.32));
            const wingW = (skw - uCutoutW) / 2;
            const uCutoutLength = Math.max(16, drawerBoxLength - 12);
            const frontBandLength = drawerBoxLength - uCutoutLength;

            return (
               <group key="sink-u-drawer">
                  {/* Corredera Telescópica Fija (Lateral del gabinete) al centro */}
                  <group position={[-innerW/2 + 0.35, yBoxCenter, slideZCenter]}>
                     <mesh castShadow>
                        <boxGeometry args={[0.4, 4.5, nominalLength]} />
                        <meshStandardMaterial color="#d8dde6" metalness={0.15} roughness={0.35} />
                     </mesh>
                     <mesh position={[0.15, 0, 0]}>
                        <boxGeometry args={[0.12, 1.8, nominalLength - 2]} />
                        <meshStandardMaterial color="#c5cbd3" metalness={0.2} roughness={0.4} />
                     </mesh>
                  </group>
                  <group position={[innerW/2 - 0.35, yBoxCenter, slideZCenter]}>
                     <mesh castShadow>
                        <boxGeometry args={[0.4, 4.5, nominalLength]} />
                        <meshStandardMaterial color="#d8dde6" metalness={0.15} roughness={0.35} />
                     </mesh>
                     <mesh position={[-0.15, 0, 0]}>
                        <boxGeometry args={[0.12, 1.8, nominalLength - 2]} />
                        <meshStandardMaterial color="#c5cbd3" metalness={0.2} roughness={0.4} />
                     </mesh>
                  </group>

                  {/* Sifón Sanitario 3D en el vano posterior del mueble (tubos cromados/PVC) */}
                  <group position={[0, legsHeight + cabH * 0.62, -depth / 2 + 16]}>
                     {/* Tubo vertical de desagüe superior */}
                     <mesh position={[0, 4.5, 0]}>
                        <cylinderGeometry args={[2.1, 2.1, 8, 16]} />
                        <meshStandardMaterial color="#cbd5e1" metalness={0.85} roughness={0.2} />
                     </mesh>
                     {/* Vaso sifón botella registrable */}
                     <mesh position={[0, -1.8, 0]}>
                        <cylinderGeometry args={[3.2, 3.2, 8.5, 16]} />
                        <meshStandardMaterial color="#cbd5e1" metalness={0.85} roughness={0.2} />
                     </mesh>
                     {/* Caño horizontal a muro */}
                     <mesh position={[0, -0.2, -6.5]} rotation={[Math.PI / 2, 0, 0]}>
                        <cylinderGeometry args={[1.9, 1.9, 13, 16]} />
                        <meshStandardMaterial color="#94a3b8" metalness={0.75} roughness={0.25} />
                     </mesh>
                     {/* Embellecedor roseta en muro */}
                     <mesh position={[0, -0.2, -13]} rotation={[Math.PI / 2, 0, 0]}>
                        <cylinderGeometry args={[3.8, 3.8, 0.8, 16]} />
                        <meshStandardMaterial color="#cbd5e1" metalness={0.9} roughness={0.2} />
                     </mesh>
                  </group>

                  <AnimatedDrawer openZOffset={drawerBoxLength - 3} forceOpen={isElementOpen(drawerKey)}>
                     {/* Frente de Melamina Exterior */}
                     <Board
                        position={[0, yPos, frontZ]}
                        args={[width - gap * 2, drawerH, thickness]}
                        {...colorProps}
                        isFrontPanel={true}
                        globalPosition={[position[0], position[1] + yPos, position[2] + frontZ]}
                        assemblyPartKey="u_drawer_front"
                     />

                     {/* Tirador Cajón U 3D */}
                     {showHandle && (
                       <group position={[0, yPos + (isPestanaHandle ? drawerH / 2 : (drawerH > 22 ? drawerH * 0.15 : 0)), frontZ + thickness / 2]}>
                         <KitchenHandle3D config={handleConfig} orientation="horizontal" isUpper={false} thickness={thickness} />
                       </group>
                     )}

                     {/* Costados exteriores del cajón */}
                     <Board
                        position={[-skw / 2 + thickness / 2, yBoxCenter, drawerBoxZCenter]}
                        args={[thickness, sideHeight, drawerBoxLength]}
                        {...parseColor(cInner, drawerInnerMaterial)}
                        assemblyPartKey="u_drawer_outer_side_left"
                     />
                     <Board
                        position={[skw / 2 - thickness / 2, yBoxCenter, drawerBoxZCenter]}
                        args={[thickness, sideHeight, drawerBoxLength]}
                        {...parseColor(cInner, drawerInnerMaterial)}
                        assemblyPartKey="u_drawer_outer_side_right"
                     />

                     {/* Traseras individuales de cada ala (izquierda y derecha) */}
                     <Board
                        position={[-skw / 2 + wingW / 2, yBoxCenter, drawerBoxZCenter - drawerBoxLength / 2 + thickness / 2]}
                        args={[wingW, sideHeight, thickness]}
                        {...parseColor(cInner, drawerInnerMaterial)}
                        assemblyPartKey="u_drawer_back_left"
                     />
                     <Board
                        position={[skw / 2 - wingW / 2, yBoxCenter, drawerBoxZCenter - drawerBoxLength / 2 + thickness / 2]}
                        args={[wingW, sideHeight, thickness]}
                        {...parseColor(cInner, drawerInnerMaterial)}
                        assemblyPartKey="u_drawer_back_right"
                     />

                     {/* Paredes divisorias interiores que conforman el calado en U */}
                     <Board
                        position={[-uCutoutW / 2 + thickness / 2, yBoxCenter, drawerBoxZCenter - frontBandLength / 2]}
                        args={[thickness, sideHeight, uCutoutLength]}
                        {...parseColor(cInner, drawerInnerMaterial)}
                        assemblyPartKey="u_drawer_inner_side_left"
                     />
                     <Board
                        position={[uCutoutW / 2 - thickness / 2, yBoxCenter, drawerBoxZCenter - frontBandLength / 2]}
                        args={[thickness, sideHeight, uCutoutLength]}
                        {...parseColor(cInner, drawerInnerMaterial)}
                        assemblyPartKey="u_drawer_inner_side_right"
                     />

                     {/* Contrafrente frontal continuo del cajón en U */}
                     <Board
                        position={[0, yBoxCenter + 0.6, drawerBoxZCenter + drawerBoxLength / 2 - thickness / 2]}
                        args={[skw - thickness * 2, sideHeight - 1.2, thickness]}
                        {...parseColor(cInner, drawerInnerMaterial)}
                        assemblyPartKey="u_drawer_inner_front"
                     />

                     {/* Uniones del Cajón en U al Contrafrente y a las Traseras de Ambas Alas */}
                     <AssemblyJoint position={[-skw / 2 + thickness, yBoxCenter + 0.6, drawerBoxZCenter + drawerBoxLength / 2 - thickness / 2]} length={sideHeight - 1.2} axis="y" pointing="right" thickness={thickness} useDrawerAssemblyType />
                     <AssemblyJoint position={[skw / 2 - thickness, yBoxCenter + 0.6, drawerBoxZCenter + drawerBoxLength / 2 - thickness / 2]} length={sideHeight - 1.2} axis="y" pointing="left" thickness={thickness} useDrawerAssemblyType />
                     <AssemblyJoint position={[-skw / 2 + thickness, yBoxCenter, drawerBoxZCenter - drawerBoxLength / 2 + thickness / 2]} length={sideHeight} axis="y" pointing="right" thickness={thickness} useDrawerAssemblyType />
                     <AssemblyJoint position={[-uCutoutW / 2, yBoxCenter, drawerBoxZCenter - drawerBoxLength / 2 + thickness / 2]} length={sideHeight} axis="y" pointing="left" thickness={thickness} useDrawerAssemblyType />
                     <AssemblyJoint position={[skw / 2 - thickness, yBoxCenter, drawerBoxZCenter - drawerBoxLength / 2 + thickness / 2]} length={sideHeight} axis="y" pointing="left" thickness={thickness} useDrawerAssemblyType />
                     <AssemblyJoint position={[uCutoutW / 2, yBoxCenter, drawerBoxZCenter - drawerBoxLength / 2 + thickness / 2]} length={sideHeight} axis="y" pointing="right" thickness={thickness} useDrawerAssemblyType />

                     {/* Fondo de Cajón con forma en U (alas y unión frontal) según reglas técnicas */}
                     {(() => {
                        const botSpecsSink = getDrawerBottomSpecs(width, cInner, drawerInnerMaterial, thickness, drawerBottomMaterial);
                        const botPanelYSink = botSpecsSink.isDurolac ? yBottomPanel + 0.15 : yBottomPanel + thickness / 2;
                        const botThicknessSink = botSpecsSink.thicknessCm;
                        const botColorPropsSink = botSpecsSink.isDurolac ? { color: '#ffffff' } : parseColor(cInner, drawerInnerMaterial);
                        return (
                           <>
                              <Board
                                 position={[-skw / 2 + wingW / 2, botPanelYSink, drawerBoxZCenter]}
                                 args={[wingW, botThicknessSink, drawerBoxLength]}
                                 {...botColorPropsSink}
                                 assemblyPartKey="u_drawer_bottom_wing_left"
                              />
                              <Board
                                 position={[skw / 2 - wingW / 2, botPanelYSink, drawerBoxZCenter]}
                                 args={[wingW, botThicknessSink, drawerBoxLength]}
                                 {...botColorPropsSink}
                                 assemblyPartKey="u_drawer_bottom_wing_right"
                              />
                              <Board
                                 position={[0, botPanelYSink, drawerBoxZCenter + drawerBoxLength / 2 - frontBandLength / 2]}
                                 args={[uCutoutW, botThicknessSink, frontBandLength]}
                                 {...botColorPropsSink}
                                 assemblyPartKey="u_drawer_bottom_front"
                              />
                           </>
                        );
                     })()}

                     {/* Rieles Telescópicos Móviles */}
                     <group position={[-skw/2 - 0.35, yBoxCenter, drawerBoxZCenter]}>
                        <mesh castShadow>
                           <boxGeometry args={[0.35, 3.5, drawerBoxLength]} />
                           <meshStandardMaterial color="#e2e8f0" metalness={0.15} roughness={0.35} />
                        </mesh>
                        <mesh position={[-0.12, 0, drawerBoxLength/2 - 3.5]}>
                           <boxGeometry args={[0.15, 1.4, 2.8]} />
                           <meshStandardMaterial color="#94a3b8" roughness={0.5} />
                        </mesh>
                     </group>
                     <group position={[skw/2 + 0.35, yBoxCenter, drawerBoxZCenter]}>
                        <mesh castShadow>
                           <boxGeometry args={[0.35, 3.5, drawerBoxLength]} />
                           <meshStandardMaterial color="#e2e8f0" metalness={0.15} roughness={0.35} />
                        </mesh>
                        <mesh position={[0.12, 0, drawerBoxLength/2 - 3.5]}>
                           <boxGeometry args={[0.15, 1.4, 2.8]} />
                           <meshStandardMaterial color="#94a3b8" roughness={0.5} />
                        </mesh>
                     </group>
                  </AnimatedDrawer>
               </group>
            );
         };
         
         // Parámetros geométricos para repisas interiores:
         // Se calculan las cotas límite para que las repisas queden retranqueadas 2mm por delante del Durolac
         // y retranqueadas 12mm por detrás de las puertas/frentes.
         const isCornerBlindShelf = isCornerBlindVariant(effectiveVariant);
         const shelfZ_front = isCornerBlindShelf
            ? (depth / 2 - thickness * 2 - 1.0)
            : ((hasFronts ? (depth / 2 - thickness) : (depth / 2)) - 1.2);
         const shelfZ_rear = -depth / 2 + thickness + realBackThicknessCm + 0.2;
         const shelfDepth = Math.max(10, shelfZ_front - shelfZ_rear);
         const shelfZ = (shelfZ_front + shelfZ_rear) / 2;

         const renderShelfWithJoints = (yPos: number, keySuffix: string | number, assemblyPartKey?: string) => {
            const keyStr = String(keySuffix);
            const derivedShelfKey = assemblyPartKey || (() => {
               const s = keyStr;
               if (s === 'div' || s === '1d1dr_div') return 'divider_base';
               if (s === 'wlud_div') return 'divider_mid';
               if (s === 'wmn_div') return 'divider_niche_base';
               if (s === 'wds_div') return 'divider_niche_top';
               if (s === 'wmn_top_shelf' || s === 'hood_upper_shelf') return 'shelf_upper_0';
               if (s.includes('low-')) {
                  const m = s.match(/(\d+)$/);
                  return `shelf_lower_${m ? m[1] : '0'}`;
               }
               if (s.includes('up-') || s.includes('wds-shelf-')) {
                  const m = s.match(/(\d+)$/);
                  return `shelf_upper_${m ? m[1] : '0'}`;
               }
               if (s.startsWith('tid_s')) {
                  const m = s.match(/(\d+)$/);
                  return `shelf_upper_${m ? Math.max(0, parseInt(m[1], 10) - 1) : 0}`;
               }
               const m = s.match(/(\d+)$/);
               return `shelf_${m ? m[1] : '0'}`;
            })();
            const isFixedStructuralDivider =
               derivedShelfKey.startsWith('divider_') ||
               keyStr === 'drawer-top-cover';

            if (isFixedStructuralDivider) {
               return (
                  <group key={`shelf-${keySuffix}`}>
                     <Board position={[0, yPos, shelfZ]} args={[innerW, thickness, shelfDepth]} {...parseColor(cShelves, shelfMaterial, 'shelf')} assemblyPartKey={derivedShelfKey} />
                     <AssemblyJoint position={[-innerW/2, yPos, shelfZ]} length={shelfDepth} axis="z" pointing="right" thickness={thickness} count={2} />
                     <AssemblyJoint position={[innerW/2, yPos, shelfZ]} length={shelfDepth} axis="z" pointing="left" thickness={thickness} count={2} />
                  </group>
               );
            }

            // Soportes de repisa metálicos Ø5mm (pitones) + perforaciones de regulación extra a +64mm y -64mm
            const pinRadius = 0.25; // Ø5 mm
            const pinEmbed = 0.9; // 9 mm dentro del lateral
            const pinProtrude = 0.8; // 8 mm de apoyo bajo la repisa
            const pinY = yPos - thickness / 2 - pinRadius;
            const minPinY = legsHeight + thickness + 3.0;
            const maxPinY = legsHeight + cabH - thickness - 3.0;
            const regulationOffsets = [-6.4, 0, 6.4]; // -64mm, posición base, +64mm
            const zFrontPin = shelfZ + shelfDepth / 2 - Math.min(4.0, shelfDepth * 0.2);
            const zBackPin = shelfZ - shelfDepth / 2 + Math.min(4.5, shelfDepth * 0.2);

            return (
               <group key={`shelf-${keySuffix}`}>
                  <Board position={[0, yPos, shelfZ]} args={[innerW, thickness, shelfDepth]} {...parseColor(cShelves, shelfMaterial, 'shelf')} assemblyPartKey={derivedShelfKey} />
                  {([-1, 1] as const).map((side) =>
                     [zFrontPin, zBackPin].map((zPin, zIdx) =>
                        regulationOffsets.map((dy) => {
                           const holeY = pinY + dy;
                           if (dy !== 0 && (holeY < minPinY || holeY > maxPinY)) return null;
                           const pinKey = `${side < 0 ? 'L' : 'R'}-${zIdx}-${dy}`;
                           if (dy === 0) {
                              return (
                                 <group key={`pin-${pinKey}`}>
                                    {/* Pitón metálico niquelado Ø5mm insertado 9mm en lateral y apoyando bajo la repisa */}
                                    <mesh
                                       position={[side * (innerW / 2 + (pinEmbed - pinProtrude) / 2), holeY, zPin]}
                                       rotation={[0, 0, Math.PI / 2]}
                                    >
                                       <cylinderGeometry args={[pinRadius, pinRadius, pinEmbed + pinProtrude, 12]} />
                                       <meshStandardMaterial color="#cbd5e1" metalness={0.85} roughness={0.25} />
                                    </mesh>
                                    {/* Retén / goma antiderrapante de apoyo bajo repisa */}
                                    <mesh
                                       position={[side * (innerW / 2 - 0.38), holeY, zPin]}
                                       rotation={[0, 0, Math.PI / 2]}
                                    >
                                       <cylinderGeometry args={[0.34, 0.34, 0.65, 12]} />
                                       <meshStandardMaterial color="#475569" roughness={0.65} />
                                    </mesh>
                                 </group>
                              );
                           }
                           return (
                              /* Perforación extra Ø5mm x 9mm en lateral para regulación ±64mm */
                              <mesh
                                 key={`hole-${pinKey}`}
                                 position={[side * (innerW / 2 + pinEmbed / 2 - 0.02), holeY, zPin]}
                                 rotation={[0, 0, Math.PI / 2]}
                              >
                                 <cylinderGeometry args={[pinRadius, pinRadius, pinEmbed, 10]} />
                                 <meshStandardMaterial color="#1e293b" roughness={0.9} />
                              </mesh>
                           );
                        })
                     )
                  )}
               </group>
            );
         };

         const renderGolaL = (yElevation?: number) => {
            const targetY = yElevation !== undefined ? yElevation : (legsHeight + cabH);
            return (
               <group key={`gola-l-profile-${targetY}`}>
                  {/* Perfil Gola Superior Tipo J Oficial adosado al casco del gabinete */}
                  <mesh 
                     geometry={getProvelcarX175Geometry(golaSpan)} 
                     position={[-golaSpan / 2, targetY, depth / 2 - thickness]} 
                     rotation={[0, Math.PI / 2, 0]}
                     castShadow
                  >
                     <meshStandardMaterial color={golaColor} metalness={golaMetalness} roughness={golaRoughness} side={THREE.DoubleSide} />
                  </mesh>
               </group>
            );
         };

         const renderGolaC = (yPos: number) => (
            <group key={`gola-c-profile-${yPos}`}>
               {/* Perfil Gola Intermedio Tipo C / U Provelcar x176 Oficial embutido en el casco tras los frentes */}
               <mesh 
                  geometry={getProvelcarX176Geometry(golaSpan)} 
                  position={[-golaSpan / 2, yPos, depth / 2 - thickness]} 
                  rotation={[0, Math.PI / 2, 0]}
                  castShadow
               >
                  <meshStandardMaterial color={golaColor} metalness={golaMetalness} roughness={golaRoughness} side={THREE.DoubleSide} />
               </mesh>
            </group>
         );
         
           if (effectiveVariant === '1_door' || effectiveVariant === 'tall_1_door' || effectiveVariant === 'wall_1_door') {
            const doorW = width - gap*2;
            const topDeduct = isGolaActive ? 3.5 : (isBaseOrIsland ? regruesoDeduct : 0);
            const doorH = Math.max(10, cabH - topDeduct - gap*2);
            const doorY = isGolaActive ? (legsHeight + (cabH - topDeduct)/2) : (legsHeight + gap + doorH/2);
            return (
               <>
                  {isGolaActive && renderGolaL()}
                  <AnimatedDoor
                     position={[0, doorY, frontZ]}
                     doorW={doorW}
                     doorH={doorH}
                     thickness={thickness}
                     isRightHinge={getDoorHinge('door-0', 'left')}
                     isUpper={type === 'wall'}
                     colorProps={parseColor(cDoors, doorMaterial, 'door-0')}
                     forceOpen={isElementOpen('door-0')}
                     globalPosition={[position[0], position[1] + doorY, position[2] + frontZ]}
                     handleConfig={handleConfig}
                     assemblyPartKey="door_0"
                  />
                  {/* Repisas Interiores Paramétricas con Anti-Colisión */}
                  {(() => {
                     const cabObj: CabinetType = { id, type, variant, width, height, depth, position, rotation, color, shelvesCount, accessories };
                     const shelfElevations = getResolvedCabinetShelfElevations(cabObj, thickness);
                     return shelfElevations.map((elev, sIdx) => (
                        <React.Fragment key={`1d-shelf-${sIdx}`}>
                           {renderShelfWithJoints(legsHeight + elev, `1d-shelf-${sIdx}`)}
                        </React.Fragment>
                     ));
                  })()}
                  {/* Accesorios Interiores (Basurero Extraíble 40L DPH DB20AS) */}
                  {type === 'base' && effectiveVariant === '1_door' && hasCabinetAccessory({ accessories }, 'dph_trash_bin_40l') && (
                     <PullOutTrashBin40L3D
                        floorTopY={legsHeight + thickness}
                        innerW={innerW}
                        carcassFrontZ={depth / 2 - thickness}
                        carcassRearZ={-depth / 2 + thickness + realBackThicknessCm}
                        isRightHinge={getDoorHinge('door-0', 'left')}
                        isOpen={isElementOpen('acc-trash-bin-40l')}
                     />
                  )}
               </>
            );
         }

         if (effectiveVariant === 'tall_split_2_doors') {
            const adjacentBase = (leftNeighbor && (leftNeighbor.type === 'base' || leftNeighbor.type === 'island')) 
               ? leftNeighbor 
               : ((rightNeighbor && (rightNeighbor.type === 'base' || rightNeighbor.type === 'island')) 
                  ? rightNeighbor 
                  : cabinets.find((c) => (c.type === 'base' || c.type === 'island') && !c.variant?.startsWith('deco_')));
            const baseH = adjacentBase ? (adjacentBase.height - legsHeight) : 70;
            const isGola = isGolaGloballyActive;
            const topDeduct = isGola ? 3.5 : 0;
            const lowerDoorH = Math.max(10, baseH - topDeduct - gap * 2);
            const upperDoorH = Math.max(10, (cabH - baseH) - gap * 2);
            const lowerY = legsHeight + gap + lowerDoorH / 2;
            const upperY = legsHeight + baseH + gap + upperDoorH / 2;
            return (
               <>
                  {isGola && renderGolaL(legsHeight + baseH)}
                  <AnimatedDoor
                     position={[0, lowerY, frontZ]}
                     doorW={width - gap*2}
                     doorH={lowerDoorH}
                     thickness={thickness}
                     isRightHinge={getDoorHinge('door-lower', 'left')}
                     isUpper={false}
                     colorProps={parseColor(cDoors, doorMaterial, 'door-lower')}
                     forceOpen={isElementOpen('door-lower')}
                     globalPosition={[position[0], position[1] + lowerY, position[2] + frontZ]}
                     handleConfig={handleConfig}
                     assemblyPartKey="door_lower"
                  />
                  {isGola ? (
                     <group key="shelf-div">
                        <Board position={[0, legsHeight + baseH, shelfZ]} args={[innerW, thickness, shelfDepth]} {...parseColor(cShelves, shelfMaterial, 'shelf')} assemblyPartKey="divider_base" />
                        <AssemblyJoint position={[-innerW/2, legsHeight + baseH, shelfZ]} length={shelfDepth} axis="z" pointing="right" thickness={thickness} count={2} />
                        <AssemblyJoint position={[innerW/2, legsHeight + baseH, shelfZ]} length={shelfDepth} axis="z" pointing="left" thickness={thickness} count={2} />
                     </group>
                  ) : (
                     renderShelfWithJoints(legsHeight + baseH, 'div')
                  )}
                  <AnimatedDoor
                     position={[0, upperY, frontZ]}
                     doorW={width - gap*2}
                     doorH={upperDoorH}
                     thickness={thickness}
                     isRightHinge={getDoorHinge('door-upper', 'left')}
                     isUpper={true}
                     colorProps={parseColor(cDoors, doorMaterial, 'door-upper')}
                     forceOpen={isElementOpen('door-upper')}
                     globalPosition={[position[0], position[1] + upperY, position[2] + frontZ]}
                     handleConfig={handleConfig}
                     assemblyPartKey="door_upper"
                  />
                  {/* Repisas Interiores Paramétricas con Anti-Colisión */}
                  {(() => {
                     const cabObj: CabinetType = { id, type, variant, width, height, depth, position, rotation, color, shelvesCount, shelvesCountLower, shelvesCountUpper };
                     const shelfElevations = getResolvedCabinetShelfElevations(cabObj, thickness);
                     return shelfElevations.map((elev, sIdx) => (
                        <React.Fragment key={`split-shelf-${sIdx}`}>
                           {renderShelfWithJoints(legsHeight + elev, `split-shelf-${sIdx}`)}
                        </React.Fragment>
                     ));
                  })()}
               </>
            );
         }

         if (effectiveVariant === 'tall_oven_micro') {
            const baseH = 60;
            const ovenH = 60;
            const microH = 38;
            const topStart = baseH + ovenH + microH;
            const topH = Math.max(10, cabH - topStart);
            const lowerDoorH = baseH - gap*2;
            const topDoorH = topH - gap*2;
            const lowerY = legsHeight + gap + lowerDoorH/2;
            const ovenY = legsHeight + baseH + ovenH/2;
            const microY = legsHeight + baseH + ovenH + microH/2;
            const topY = legsHeight + topStart + gap + topDoorH/2;
            const cabObj: CabinetType = { id, type, variant, width, height, depth, position, rotation, color, shelvesCount, shelvesCountLower, shelvesCountUpper, towerLowerType };
            const shelfElevations = getResolvedCabinetShelfElevations(cabObj, thickness);

            const isDrawers = towerLowerType === 'drawers';
            const hasRearVent = Boolean(towerRearVentilation);
            const ventFrontZ = depth / 2 - thickness;
            const ventRearZ = -depth / 2 + 5;
            const nicheDividerDepth = hasRearVent ? Math.max(10, ventFrontZ - ventRearZ) : shelfDepth;
            const nicheDividerZ = hasRearVent ? (ventFrontZ + ventRearZ) / 2 : shelfZ;
            const applianceDepth = hasRearVent ? Math.max(10, depth - 7) : (depth - 4);
            const applianceZ = hasRearVent ? 1.5 : 0;
            const singleDrawerH = (baseH - gap * 3) / 2;
            const yDrawerLower = legsHeight + gap + singleDrawerH / 2;
            const yDrawerUpper = legsHeight + gap + singleDrawerH + gap + singleDrawerH / 2;

            return (
               <>
                  {isDrawers ? (
                     <>
                        {renderUndermountDrawer('oven-low-0', yDrawerLower, singleDrawerH, parseColor(cDrawers, drawerFrontMaterial, 'drawer-0'), 'drawer-0', false, null, undefined, 18)}
                        {renderUndermountDrawer('oven-low-1', yDrawerUpper, singleDrawerH, parseColor(cDrawers, drawerFrontMaterial, 'drawer-1'), 'drawer-1', false, null, undefined, 18)}
                     </>
                  ) : (
                     <>
                        <AnimatedDoor
                           position={[0, lowerY, frontZ]}
                           doorW={width - gap*2}
                           doorH={lowerDoorH}
                           thickness={thickness}
                           isRightHinge={getDoorHinge('door-lower', 'left')}
                           isUpper={false}
                           colorProps={parseColor(cDoors, doorMaterial, 'door-lower')}
                           forceOpen={isElementOpen('door-lower')}
                           globalPosition={[position[0], position[1] + lowerY, position[2] + frontZ]}
                           handleConfig={handleConfig}
                        />
                        {/* Repisas Dinámicas en Puerta Inferior (Anti-Colisión) */}
                        {shelfElevations.filter(e => e < baseH).map((elev, sIdx) => (
                           <React.Fragment key={`oven-micro-low-${sIdx}`}>
                              {renderShelfWithJoints(legsHeight + elev, `oven-micro-low-${sIdx}`)}
                           </React.Fragment>
                        ))}
                     </>
                  )}
                  <Board position={[0, legsHeight + baseH, nicheDividerZ]} args={[innerW, thickness, nicheDividerDepth]} {...parseColor(cShelves, shelfMaterial)} assemblyPartKey="divider_oven_base" />
                  <group position={[0, ovenY, applianceZ]}>
                     <BuiltInOven width={innerW + 1.4} height={ovenH - 0.6} depth={applianceDepth} />
                  </group>
                  <Board position={[0, legsHeight + baseH + ovenH, nicheDividerZ]} args={[innerW, thickness, nicheDividerDepth]} {...parseColor(cShelves, shelfMaterial)} assemblyPartKey="divider_oven_mid" />
                  <group position={[0, microY, applianceZ]}>
                     <BuiltInMicrowave width={innerW + 1.4} height={microH - 0.6} depth={applianceDepth} />
                  </group>
                  <Board position={[0, legsHeight + topStart, nicheDividerZ]} args={[innerW, thickness, nicheDividerDepth]} {...parseColor(cShelves, shelfMaterial)} assemblyPartKey="divider_niche_top" />
                  {topDoorH > 10 && (
                     <AnimatedDoor
                        position={[0, topY, frontZ]}
                        doorW={width - gap*2}
                        doorH={topDoorH}
                        thickness={thickness}
                        isRightHinge={getDoorHinge('door-top', 'left')}
                        isUpper={true}
                        colorProps={parseColor(cDoors, doorMaterial, 'door-top')}
                        forceOpen={isElementOpen('door-top')}
                        globalPosition={[position[0], position[1] + topY, position[2] + frontZ]}
                        handleConfig={handleConfig}
                        assemblyPartKey="door_upper"
                     />
                  )}
                  {/* Repisas Dinámicas en Puerta Superior (Anti-Colisión) */}
                  {shelfElevations.filter(e => e > topStart).map((elev, sIdx) => (
                     <React.Fragment key={`oven-micro-up-${sIdx}`}>
                        {renderShelfWithJoints(legsHeight + elev, `oven-micro-up-${sIdx}`)}
                     </React.Fragment>
                  ))}
               </>
            );
         }

         if (effectiveVariant === 'tall_microwave_niche') {
            const baseH = 70;
            const nicheH = 45;
            const topStart = baseH + nicheH;
            const topH = Math.max(10, cabH - topStart);
            const lowerDoorH = baseH - gap*2;
            const topDoorH = topH - gap*2;
            const lowerY = legsHeight + gap + lowerDoorH/2;
            const nicheShelfY = legsHeight + baseH;
            const topY = legsHeight + topStart + gap + topDoorH/2;
            const cabObj: CabinetType = { id, type, variant, width, height, depth, position, rotation, color, shelvesCount, shelvesCountLower, shelvesCountUpper };
            const shelfElevations = getResolvedCabinetShelfElevations(cabObj, thickness);

            return (
               <>
                  <AnimatedDoor
                     position={[0, lowerY, frontZ]}
                     doorW={width - gap*2}
                     doorH={lowerDoorH}
                     thickness={thickness}
                     isRightHinge={getDoorHinge('door-lower', 'left')}
                     isUpper={false}
                     colorProps={parseColor(cDoors, doorMaterial, 'door-lower')}
                     forceOpen={isElementOpen('door-lower')}
                     globalPosition={[position[0], position[1] + lowerY, position[2] + frontZ]}
                     handleConfig={handleConfig}
                  />
                  {/* Repisas Dinámicas en Puerta Inferior (Anti-Colisión) */}
                  {shelfElevations.filter(e => e < baseH).map((elev, sIdx) => (
                     <React.Fragment key={`micro-niche-low-${sIdx}`}>
                        {renderShelfWithJoints(legsHeight + elev, `micro-niche-low-${sIdx}`)}
                     </React.Fragment>
                  ))}
                  <Board position={[0, nicheShelfY, shelfZ]} args={[innerW, thickness, shelfDepth]} {...parseColor(cShelves, shelfMaterial)} assemblyPartKey="divider_niche_base" />
                  <group position={[0, nicheShelfY + thickness/2, 0]}>
                     <PortableMicrowave width={innerW} height={nicheH} depth={depth - 4} />
                  </group>
                  <Board position={[0, legsHeight + topStart, shelfZ]} args={[innerW, thickness, shelfDepth]} {...parseColor(cShelves, shelfMaterial)} assemblyPartKey="divider_niche_top" />
                  {topDoorH > 10 && (
                     <AnimatedDoor
                        position={[0, topY, frontZ]}
                        doorW={width - gap*2}
                        doorH={topDoorH}
                        thickness={thickness}
                        isRightHinge={getDoorHinge('door-top', 'left')}
                        isUpper={true}
                        colorProps={parseColor(cDoors, doorMaterial, 'door-top')}
                        forceOpen={isElementOpen('door-top')}
                        globalPosition={[position[0], position[1] + topY, position[2] + frontZ]}
                        handleConfig={handleConfig}
                        assemblyPartKey="door_upper"
                     />
                  )}
                  {/* Repisas Dinámicas en Puerta Superior (Anti-Colisión) */}
                  {shelfElevations.filter(e => e > topStart).map((elev, sIdx) => (
                     <React.Fragment key={`micro-niche-up-${sIdx}`}>
                        {renderShelfWithJoints(legsHeight + elev, `micro-niche-up-${sIdx}`)}
                     </React.Fragment>
                  ))}
               </>
            );
         }

         if (effectiveVariant === 'tall_terminal_shelves') {
            const shelfCount = shelvesCount ?? 5;
            const availableH = cabH - thickness * 2;
            const shelfStep = availableH / (shelfCount + 1);
            const showDeco = useStore.getState().showDecorations;

            return (
               <group key="tall-terminal-shelves">
                  {Array.from({ length: shelfCount }).map((_, sIdx) => {
                     const shelfY = legsHeight + thickness + (sIdx + 1) * shelfStep;
                     return (
                        <React.Fragment key={`term-sh-${sIdx}`}>
                           <Board
                              position={[0, shelfY, shelfZ]}
                              args={[innerW, thickness, shelfDepth]}
                              {...parseColor(cShelves, shelfMaterial, `term-sh-${sIdx}`)}
                              isShelf={true}
                              assemblyPartKey={`shelf_${sIdx}`}
                           />
                           {/* Decoración estética de nichos abiertos (libros y vajilla según foto de referencia) */}
                           {showDeco && (() => {
                              const bookBaseY = shelfY + thickness / 2;
                              if (sIdx % 2 === 0) {
                                 // Libros verticales en nichos 0, 2, 4
                                 const bookColors = ['#f8fafc', '#334155', '#e2e8f0', '#b45309', '#0f766e'];
                                 return (
                                    <group position={[0, bookBaseY + 8, 0]}>
                                       {[-innerW * 0.22, 0, innerW * 0.22].map((bx, bIdx) => (
                                          <mesh key={`book-${sIdx}-${bIdx}`} position={[bx, 0, (bIdx - 1) * 3]}>
                                             <boxGeometry args={[Math.max(1.8, innerW * 0.26), 16, Math.min(depth * 0.45, 22)]} />
                                             <meshStandardMaterial color={bookColors[(sIdx + bIdx) % bookColors.length]} roughness={0.4} />
                                          </mesh>
                                       ))}
                                    </group>
                                 );
                              } else {
                                 // Objeto de diseño / taza cerámica en nichos 1, 3
                                 return (
                                    <group position={[0, bookBaseY + 5, 0]}>
                                       <mesh castShadow>
                                          <cylinderGeometry args={[Math.min(innerW * 0.32, 4.5), Math.min(innerW * 0.28, 3.8), 9, 20]} />
                                          <meshStandardMaterial color={sIdx === 1 ? '#d97706' : '#0284c7'} roughness={0.25} metalness={0.1} />
                                       </mesh>
                                    </group>
                                 );
                              }
                           })()}
                        </React.Fragment>
                     );
                  })}
               </group>
            );
         }

         if (effectiveVariant === 'tall_open' || (type === 'tall' && (effectiveVariant === 'open' || !effectiveVariant))) {
            return (
               <>
                  <Board position={[0, legsHeight + cabH * 0.17, shelfZ]} args={[innerW, thickness, shelfDepth]} {...parseColor(cShelves, shelfMaterial)} assemblyPartKey="shelf_0" />
                  <Board position={[0, legsHeight + cabH * 0.34, shelfZ]} args={[innerW, thickness, shelfDepth]} {...parseColor(cShelves, shelfMaterial)} assemblyPartKey="shelf_1" />
                  <Board position={[0, legsHeight + cabH * 0.51, shelfZ]} args={[innerW, thickness, shelfDepth]} {...parseColor(cShelves, shelfMaterial)} assemblyPartKey="shelf_2" />
                  <Board position={[0, legsHeight + cabH * 0.68, shelfZ]} args={[innerW, thickness, shelfDepth]} {...parseColor(cShelves, shelfMaterial)} assemblyPartKey="shelf_3" />
                  <Board position={[0, legsHeight + cabH * 0.85, shelfZ]} args={[innerW, thickness, shelfDepth]} {...parseColor(cShelves, shelfMaterial)} assemblyPartKey="shelf_4" />
               </>
            );
         }

         if (effectiveVariant === 'spice_rack') {
            const innerDepthMm = (depth - 1.5) * 10;
            const nominalLength = getNominalSlideLength(innerDepthMm) / 10;
            const cartDepth = nominalLength - 1.0;
            const topDeduct = isGolaActive ? 3.5 : (isBaseOrIsland ? regruesoDeduct : 0);
            const doorH = Math.max(10, cabH - topDeduct - gap * 2);
            const doorY = isGolaActive ? (legsHeight + (cabH - topDeduct)/2) : (legsHeight + gap + doorH / 2);
            
            const cartW = Math.max(8, innerW - 2.6);
            const cartH = Math.max(30, cabH - 12);
            const cartZCenter = (depth / 2 - thickness) - cartDepth / 2;
            const slideZCenter = (depth / 2 - thickness) - nominalLength / 2;
            
            const cartBottomY = legsHeight + thickness + 1.2;
            const midShelfY = cartBottomY + cartH * 0.48;
            const guardH = 6.0;
            const isElongatedHandle = handleConfig?.model === 'madrid' || handleConfig?.model === 'forza' || handleConfig?.model === 'denver';
            const handleOrientation = isElongatedHandle ? 'vertical' : 'horizontal';
            const handleY = isPestanaHandle ? (doorY + doorH / 2) : (doorY + doorH * 0.28);
            
            return (
               <>
                  {isGolaActive && renderGolaL()}
                  {/* Rieles / Correderas telescópicas fijadas a los laterales interiores del mueble */}
                  <mesh position={[-innerW / 2 + 0.6, cartBottomY + 1.6, slideZCenter]}>
                     <boxGeometry args={[1.2, 3.2, nominalLength]} />
                     <meshStandardMaterial color="#64748b" metalness={0.85} roughness={0.25} />
                  </mesh>
                  <mesh position={[innerW / 2 - 0.6, cartBottomY + 1.6, slideZCenter]}>
                     <boxGeometry args={[1.2, 3.2, nominalLength]} />
                     <meshStandardMaterial color="#64748b" metalness={0.85} roughness={0.25} />
                  </mesh>
                  {cabH > 55 && (
                     <>
                        <mesh position={[-innerW / 2 + 0.6, midShelfY + 1.6, slideZCenter]}>
                           <boxGeometry args={[1.2, 3.2, nominalLength]} />
                           <meshStandardMaterial color="#64748b" metalness={0.85} roughness={0.25} />
                        </mesh>
                        <mesh position={[innerW / 2 - 0.6, midShelfY + 1.6, slideZCenter]}>
                           <boxGeometry args={[1.2, 3.2, nominalLength]} />
                           <meshStandardMaterial color="#64748b" metalness={0.85} roughness={0.25} />
                        </mesh>
                     </>
                  )}

                  {/* Carro extraíble animado completo */}
                  <AnimatedDrawer 
                     openZOffset={cartDepth - 3} 
                     forceOpen={isElementOpen('drawer-0')}
                  >
                     {/* Frente Exterior de Melamina */}
                     <Board 
                        position={[0, doorY, frontZ]} 
                        args={[width - gap * 2, doorH, thickness]} 
                        {...parseColor(cDoors, doorMaterial, 'drawer-0')} 
                        isFrontPanel={true} 
                        globalPosition={[position[0], position[1] + doorY, position[2] + frontZ]} 
                     />
                     
                     {/* Tirador en orientación vertical si es alargado */}
                     {showHandle && (
                       <group position={[0, handleY, frontZ + thickness / 2]}>
                         <KitchenHandle3D config={handleConfig} orientation={handleOrientation} isUpper={false} thickness={thickness} />
                       </group>
                     )}

                     {/* Correderas móviles unidas al carro de melamina */}
                     <mesh position={[-cartW / 2 - 0.45, cartBottomY + 1.6, cartZCenter]}>
                        <boxGeometry args={[0.9, 2.8, cartDepth]} />
                        <meshStandardMaterial color="#94a3b8" metalness={0.85} roughness={0.25} />
                     </mesh>
                     <mesh position={[cartW / 2 + 0.45, cartBottomY + 1.6, cartZCenter]}>
                        <boxGeometry args={[0.9, 2.8, cartDepth]} />
                        <meshStandardMaterial color="#94a3b8" metalness={0.85} roughness={0.25} />
                     </mesh>
                     {cabH > 55 && (
                        <>
                           <mesh position={[-cartW / 2 - 0.45, midShelfY + 1.6, cartZCenter]}>
                              <boxGeometry args={[0.9, 2.8, cartDepth]} />
                              <meshStandardMaterial color="#94a3b8" metalness={0.85} roughness={0.25} />
                           </mesh>
                           <mesh position={[cartW / 2 + 0.45, midShelfY + 1.6, cartZCenter]}>
                              <boxGeometry args={[0.9, 2.8, cartDepth]} />
                              <meshStandardMaterial color="#94a3b8" metalness={0.85} roughness={0.25} />
                           </mesh>
                        </>
                     )}

                     {/* BASTIDOR DE MELAMINA DEL CARRO ESPECÍFICO (Misma melamina de cajones cInner) */}
                     {/* 1. Base / Piso Inferior del Carro */}
                     <Board 
                        position={[0, cartBottomY + thickness / 2, cartZCenter]} 
                        args={[cartW, thickness, cartDepth]} 
                        {...parseColor(cInner, drawerInnerMaterial)} 
                     />

                     {/* 2. Montante / Trasera Vertical Posterior del Carro */}
                     <Board 
                        position={[0, cartBottomY + cartH / 2, cartZCenter - cartDepth / 2 + thickness / 2]} 
                        args={[cartW, cartH, thickness]} 
                        {...parseColor(cInner, drawerInnerMaterial)} 
                     />

                     {/* 3. Barandillas Laterales Inferiores de Melamina */}
                     <Board 
                        position={[-cartW / 2 + thickness / 2, cartBottomY + guardH / 2 + thickness, cartZCenter]} 
                        args={[thickness, guardH, cartDepth]} 
                        {...parseColor(cInner, drawerInnerMaterial)} 
                     />
                     <Board 
                        position={[cartW / 2 - thickness / 2, cartBottomY + guardH / 2 + thickness, cartZCenter]} 
                        args={[thickness, guardH, cartDepth]} 
                        {...parseColor(cInner, drawerInnerMaterial)} 
                     />

                     {/* 4. Amarre / Contrafrente Frontal Inferior de Fijación al Frente Exterior */}
                     <Board 
                        position={[0, cartBottomY + guardH / 2 + thickness, cartZCenter + cartDepth / 2 - thickness / 2]} 
                        args={[cartW - thickness * 2, guardH, thickness]} 
                        {...parseColor(cInner, drawerInnerMaterial)} 
                     />

                     {/* 5. Repisa Intermedia de Melamina */}
                     <Board 
                        position={[0, midShelfY + thickness / 2, cartZCenter + thickness / 2]} 
                        args={[cartW, thickness, cartDepth - thickness]} 
                        {...parseColor(cInner, drawerInnerMaterial)} 
                     />

                     {/* 6. Barandillas Laterales Intermedias de Melamina */}
                     <Board 
                        position={[-cartW / 2 + thickness / 2, midShelfY + guardH / 2 + thickness, cartZCenter + thickness / 2]} 
                        args={[thickness, guardH, cartDepth - thickness]} 
                        {...parseColor(cInner, drawerInnerMaterial)} 
                     />
                     <Board 
                        position={[cartW / 2 - thickness / 2, midShelfY + guardH / 2 + thickness, cartZCenter + thickness / 2]} 
                        args={[thickness, guardH, cartDepth - thickness]} 
                        {...parseColor(cInner, drawerInnerMaterial)} 
                     />

                     {/* 7. Amarre / Contrafrente Frontal Intermedio de Fijación al Frente Exterior */}
                     <Board 
                        position={[0, midShelfY + guardH / 2 + thickness, cartZCenter + cartDepth / 2 - thickness / 2]} 
                        args={[cartW - thickness * 2, guardH, thickness]} 
                        {...parseColor(cInner, drawerInnerMaterial)} 
                     />

                     {/* Varillas Cromadas de Protección / Contención Perimetral */}
                     <mesh position={[-cartW / 2 + 1.2, cartBottomY + guardH + 4, cartZCenter]} rotation={[Math.PI / 2, 0, 0]}>
                        <cylinderGeometry args={[0.25, 0.25, cartDepth - 2, 12]} />
                        <meshStandardMaterial color="#cbd5e1" metalness={0.9} roughness={0.15} />
                     </mesh>
                     <mesh position={[cartW / 2 - 1.2, cartBottomY + guardH + 4, cartZCenter]} rotation={[Math.PI / 2, 0, 0]}>
                        <cylinderGeometry args={[0.25, 0.25, cartDepth - 2, 12]} />
                        <meshStandardMaterial color="#cbd5e1" metalness={0.9} roughness={0.15} />
                     </mesh>
                     <mesh position={[-cartW / 2 + 1.2, midShelfY + guardH + 4, cartZCenter + thickness / 2]} rotation={[Math.PI / 2, 0, 0]}>
                        <cylinderGeometry args={[0.25, 0.25, cartDepth - 4, 12]} />
                        <meshStandardMaterial color="#cbd5e1" metalness={0.9} roughness={0.15} />
                     </mesh>
                     <mesh position={[cartW / 2 - 1.2, midShelfY + guardH + 4, cartZCenter + thickness / 2]} rotation={[Math.PI / 2, 0, 0]}>
                        <cylinderGeometry args={[0.25, 0.25, cartDepth - 4, 12]} />
                        <meshStandardMaterial color="#cbd5e1" metalness={0.9} roughness={0.15} />
                     </mesh>

                     {/* Botellas de Aceite y Vinagre en Nivel Inferior */}
                     {[-cartDepth * 0.25, 0, cartDepth * 0.25].map((zOffset, bIdx) => (
                        <group key={`spice-oil-bot-${bIdx}`} position={[0, cartBottomY + thickness + 11, cartZCenter + zOffset]}>
                           <mesh position={[0, 0, 0]}>
                              <cylinderGeometry args={[2.4, 2.4, 16, 16]} />
                              <meshStandardMaterial color={bIdx === 0 ? '#1e3a1e' : (bIdx === 1 ? '#451a03' : '#14532d')} roughness={0.2} metalness={0.2} />
                           </mesh>
                           <mesh position={[0, 9.5, 0]}>
                              <cylinderGeometry args={[1.0, 2.4, 3, 16]} />
                              <meshStandardMaterial color={bIdx === 0 ? '#1e3a1e' : (bIdx === 1 ? '#451a03' : '#14532d')} roughness={0.2} metalness={0.2} />
                           </mesh>
                           <mesh position={[0, 12, 0]}>
                              <cylinderGeometry args={[0.9, 0.9, 2.5, 16]} />
                              <meshStandardMaterial color="#e2e8f0" metalness={0.8} roughness={0.2} />
                           </mesh>
                        </group>
                     ))}

                     {/* Frascos de Especias en Nivel Superior */}
                     {[-cartDepth * 0.32, -cartDepth * 0.11, cartDepth * 0.11, cartDepth * 0.32].map((zOffset, fIdx) => (
                        <group key={`spice-jar-${fIdx}`} position={[0, midShelfY + thickness + 5, cartZCenter + zOffset]}>
                           <mesh position={[0, 0, 0]}>
                              <cylinderGeometry args={[2.0, 2.0, 7.5, 16]} />
                              <meshStandardMaterial color="#f8fafc" roughness={0.1} transparent opacity={0.7} />
                           </mesh>
                           <mesh position={[0, -0.5, 0]}>
                              <cylinderGeometry args={[1.85, 1.85, 6, 16]} />
                              <meshStandardMaterial color={['#b45309', '#dc2626', '#15803d', '#ca8a04'][fIdx % 4]} roughness={0.7} />
                           </mesh>
                           <mesh position={[0, 4.3, 0]}>
                              <cylinderGeometry args={[2.05, 2.05, 1.2, 16]} />
                              <meshStandardMaterial color="#94a3b8" metalness={0.9} roughness={0.2} />
                           </mesh>
                        </group>
                     ))}
                  </AnimatedDrawer>
               </>
            );
         }
         
           if (effectiveVariant === '2_doors' || effectiveVariant === 'tall_2_doors' || effectiveVariant === 'wall_2_doors' || effectiveVariant === 'base_sink_2_doors' || effectiveVariant === 'sink_2_doors') {
            const doorW = (width - gap*3) / 2;
            const topDeduct = isGolaActive ? 3.5 : (isBaseOrIsland ? regruesoDeduct : 0);
            const doorH = Math.max(10, cabH - topDeduct - gap*2);
            const doorY = isGolaActive ? (legsHeight + (cabH - topDeduct)/2) : (legsHeight + gap + doorH/2);
            const leftDoorX = -width/2 + gap + doorW/2;
            const rightDoorX = width/2 - gap - doorW/2;
            return (
               <>
                  {isGolaActive && renderGolaL()}
                  <AnimatedDoor
                     key="door-left"
                     position={[leftDoorX, doorY, frontZ]}
                     doorW={doorW}
                     doorH={doorH}
                     thickness={thickness}
                     isRightHinge={false}
                     isUpper={type === 'wall'}
                     colorProps={parseColor(cDoors, doorMaterial, 'door-0')}
                     forceOpen={isElementOpen('door-0')}
                     globalPosition={[position[0] + leftDoorX, position[1] + doorY, position[2] + frontZ]}
                     handleConfig={handleConfig}
                     assemblyPartKey="door_0"
                  />
                  <AnimatedDoor
                     key="door-right"
                     position={[rightDoorX, doorY, frontZ]}
                     doorW={doorW}
                     doorH={doorH}
                     thickness={thickness}
                     isRightHinge={true}
                     isUpper={type === 'wall'}
                     colorProps={parseColor(cDoors, doorMaterial, 'door-1')}
                     forceOpen={isElementOpen('door-1')}
                     globalPosition={[position[0] + rightDoorX, position[1] + doorY, position[2] + frontZ]}
                     handleConfig={handleConfig}
                     assemblyPartKey="door_1"
                  />
                  {/* Repisas Interiores Paramétricas con Anti-Colisión */}
                  {(() => {
                     const cabObj: CabinetType = { id, type, variant, width, height, depth, position, rotation, color, shelvesCount };
                     const shelfElevations = getResolvedCabinetShelfElevations(cabObj, thickness);
                     return shelfElevations.map((elev, sIdx) => (
                        <React.Fragment key={`2d-shelf-${sIdx}`}>
                           {renderShelfWithJoints(legsHeight + elev, `2d-shelf-${sIdx}`)}
                        </React.Fragment>
                     ));
                  })()}
               </>
            );
         }
         
         if (effectiveVariant === '1_door_1_drawer') {
            if (isGolaActive) {
               const golaRegruesoDeduct = Math.max(0, rawRegruesoCm - 3.5);
               const availH = Math.max(20, cabH - 3.5 - 4.0 - gap * 5 - golaRegruesoDeduct);
               const drawerH = availH / 4;
               const yTopFront = legsHeight + cabH - 3.5 - gap - golaRegruesoDeduct;
               const yBoxCenter = yTopFront - drawerH / 2;
               const yGolaC = yTopFront - drawerH - gap - 2.0;
               const doorTopY = yGolaC - 2.0 - gap;
               const doorBottomY = legsHeight + gap;
               const doorH = Math.max(10, doorTopY - doorBottomY);
               const yDoorCenter = doorBottomY + doorH / 2;
               return (
                  <>
                     {renderGolaL()}
                     {renderGolaC(yGolaC)}
                     <AnimatedDoor
                        position={[0, yDoorCenter, frontZ]}
                        doorW={width - gap*2}
                        doorH={doorH}
                        thickness={thickness}
                        isRightHinge={getDoorHinge('door-0', 'left')}
                        isUpper={false}
                        colorProps={parseColor(cDoors, doorMaterial, 'door-0')}
                        forceOpen={isElementOpen('door-0')}
                        globalPosition={[position[0], position[1] + yDoorCenter, position[2] + frontZ]}
                        handleConfig={handleConfig}
                        assemblyPartKey="door_0"
                     />
                     
                     {(() => {
                        const cabObj: CabinetType = { id, type, variant, width, height, depth, position, rotation, color, shelvesCount };
                        const shelfElevations = getResolvedCabinetShelfElevations(cabObj, thickness);
                        return shelfElevations.map((elev, sIdx) => (
                           <React.Fragment key={`1d1dr-gola-shelf-${sIdx}`}>
                              {renderShelfWithJoints(legsHeight + elev, `1d1dr-gola-shelf-${sIdx}`)}
                           </React.Fragment>
                        ));
                     })()}
                     {renderUndermountDrawer('d1', yBoxCenter, drawerH, parseColor(cDrawers, drawerFrontMaterial, 'drawer-0'), 'drawer-0', false, null, 0, 12)}
                  </>
               );
            }
            const deduct = isBaseOrIsland ? regruesoDeduct : 0;
            const baseDrawerH = (cabH - gap * 5) / 4;
            const topDrawerH = Math.max(8, baseDrawerH - deduct);
            const drawerH = topDrawerH;
            const yBoxCenter = legsHeight + gap + 3 * (baseDrawerH + gap) + drawerH / 2;
            const drawerBottomY = yBoxCenter - drawerH / 2;
            const doorTopY = drawerBottomY - gap;
            const doorBottomY = legsHeight + gap;
            const doorH = Math.max(10, doorTopY - doorBottomY);
            const yDoorCenter = doorBottomY + doorH / 2;
            return (
               <>
                  <AnimatedDoor
                     position={[0, yDoorCenter, frontZ]}
                     doorW={width - gap*2}
                     doorH={doorH}
                     thickness={thickness}
                     isRightHinge={getDoorHinge('door-0', 'left')}
                     isUpper={false}
                     colorProps={parseColor(cDoors, doorMaterial, 'door-0')}
                     forceOpen={isElementOpen('door-0')}
                     globalPosition={[position[0], position[1] + yDoorCenter, position[2] + frontZ]}
                     handleConfig={handleConfig}
                     assemblyPartKey="door_0"
                  />
                  {/* Divisor fijo bajo el cajón */}
                  {renderShelfWithJoints(drawerBottomY - gap / 2, '1d1dr_div')}
                  {(() => {
                     const cabObj: CabinetType = { id, type, variant, width, height, depth, position, rotation, color, shelvesCount };
                     const shelfElevations = getResolvedCabinetShelfElevations(cabObj, thickness);
                     return shelfElevations.map((elev, sIdx) => (
                        <React.Fragment key={`1d1dr-shelf-${sIdx}`}>
                           {renderShelfWithJoints(legsHeight + elev, `1d1dr-shelf-${sIdx}`)}
                        </React.Fragment>
                     ));
                  })()}
                  {renderUndermountDrawer('d1', yBoxCenter, drawerH, parseColor(cDrawers, drawerFrontMaterial, 'drawer-0'), 'drawer-0', false, null, 0, 12)}
               </>
            );
         }
         
         if (effectiveVariant === '4_drawers') {
            if (isGolaActive) {
               const golaRegruesoDeduct = Math.max(0, rawRegruesoCm - 3.5);
               const availH = Math.max(20, cabH - 3.5 - 4.0 - gap * 5 - golaRegruesoDeduct);
               const drawerH = availH / 4;
               const yGolaC = legsHeight + gap + (drawerH + gap) * 2 + 2.0;
               return (
                  <>
                     {renderGolaL()}
                     {renderGolaC(yGolaC)}
                     {[0,1,2,3].map(i => {
                       const yBoxCenter = legsHeight + gap + drawerH/2 + i*(drawerH + gap) + (i >= 2 ? 4.0 : 0);
                       return renderUndermountDrawer('d' + i, yBoxCenter, drawerH, parseColor(cDrawers, drawerFrontMaterial, `drawer-${3 - i}`), `drawer-${3 - i}`, false, null, undefined, 12);
                     })}
                  </>
               );
            }
            const deduct = isBaseOrIsland ? regruesoDeduct : 0;
            const baseDrawerH = (cabH - gap*5) / 4;
            const topDrawerH = Math.max(8, baseDrawerH - deduct);
            return (
               <>
                  {[0,1,2,3].map(i => {
                    const currentH = i === 3 ? topDrawerH : baseDrawerH;
                    const yBoxCenter = i === 3
                      ? legsHeight + gap + 3*(baseDrawerH + gap) + topDrawerH/2
                      : legsHeight + gap + baseDrawerH/2 + i*(baseDrawerH + gap);
                    return renderUndermountDrawer('d' + i, yBoxCenter, currentH, parseColor(cDrawers, drawerFrontMaterial, `drawer-${3 - i}`), `drawer-${3 - i}`, false, null, undefined, 12);
                  })}
               </>
            );
         }
         
          if (effectiveVariant === '2_pot_drawers') {
            if (isGolaActive) {
               const golaRegruesoDeduct = Math.max(0, rawRegruesoCm - 3.5);
               const availH = Math.max(20, cabH - 3.5 - 4.0 - gap * 3 - golaRegruesoDeduct);
               const drawerH = availH / 2;
               const yLower = legsHeight + gap + drawerH / 2;
               const yGolaC = legsHeight + gap + drawerH + 2.0;
               const yUpper = legsHeight + gap + drawerH + 4.0 + gap + drawerH / 2;
               return (
                  <>
                     {renderGolaL()}
                     {renderGolaC(yGolaC)}
                     {renderUndermountDrawer('p0', yLower, drawerH, parseColor(cDrawers, drawerFrontMaterial, 'drawer-0'), 'drawer-0', false, null, undefined, 18)}
                     {renderUndermountDrawer('p1', yUpper, drawerH, parseColor(cDrawers, drawerFrontMaterial, 'drawer-1'), 'drawer-1', false, null, undefined, 18)}
                  </>
               );
            }
            const deduct = isBaseOrIsland ? regruesoDeduct : 0;
            const baseH = (cabH - gap*3) / 2;
            const lowerH = baseH;
            const upperH = Math.max(10, baseH - deduct);
            const yLower = legsHeight + gap + lowerH / 2;
            const yUpper = legsHeight + gap + lowerH + gap + upperH / 2;
            return (
               <>
                  {renderUndermountDrawer('p0', yLower, lowerH, parseColor(cDrawers, drawerFrontMaterial, 'drawer-0'), 'drawer-0', false, null, undefined, 18)}
                  {renderUndermountDrawer('p1', yUpper, upperH, parseColor(cDrawers, drawerFrontMaterial, 'drawer-1'), 'drawer-1', false, null, undefined, 18)}
               </>
            );
         }

         if (effectiveVariant === '2_drawers_1_pot') {
            if (isGolaActive) {
               const golaRegruesoDeduct = Math.max(0, rawRegruesoCm - 3.5);
               const availH = Math.max(20, cabH - 3.5 - 4.0 - gap * 4 - golaRegruesoDeduct);
               const lowerH = availH * 0.5;
               const upperH = availH * 0.25;
               const yLower = legsHeight + gap + lowerH / 2;
               const yGolaC = legsHeight + gap + lowerH + 2.0;
               const yMid = legsHeight + gap + lowerH + 4.0 + gap + upperH / 2;
               const yTop = legsHeight + gap + lowerH + 4.0 + gap + upperH + gap + upperH / 2;
               return (
                  <>
                     {renderGolaL()}
                     {renderGolaC(yGolaC)}
                     {renderUndermountDrawer('p0', yLower, lowerH, parseColor(cDrawers, drawerFrontMaterial, 'drawer-0'), 'drawer-0', false, null, undefined, 18)}
                     {renderUndermountDrawer('d1', yMid, upperH, parseColor(cDrawers, drawerFrontMaterial, 'drawer-1'), 'drawer-1', false, null, undefined, 12)}
                     {renderUndermountDrawer('d2', yTop, upperH, parseColor(cDrawers, drawerFrontMaterial, 'drawer-2'), 'drawer-2', false, null, undefined, 12)}
                  </>
               );
            }
            const deduct = isBaseOrIsland ? regruesoDeduct : 0;
            const availableH = cabH - gap * 4;
            const lowerH = Math.round(availableH * 0.5 * 10) / 10;
            const upperBaseH = (availableH - lowerH) / 2;
            const topDrawerH = Math.max(8, upperBaseH - deduct);
            const midDrawerH = upperBaseH;
            const yLower = legsHeight + gap + lowerH / 2;
            const yMid = legsHeight + gap + lowerH + gap + midDrawerH / 2;
            const yTop = legsHeight + gap + lowerH + gap + midDrawerH + gap + topDrawerH / 2;
            return (
               <>
                  {renderUndermountDrawer('p0', yLower, lowerH, parseColor(cDrawers, drawerFrontMaterial, 'drawer-0'), 'drawer-0', false, null, undefined, 18)}
                  {renderUndermountDrawer('d1', yMid, midDrawerH, parseColor(cDrawers, drawerFrontMaterial, 'drawer-1'), 'drawer-1', false, null, undefined, 12)}
                  {renderUndermountDrawer('d2', yTop, topDrawerH, parseColor(cDrawers, drawerFrontMaterial, 'drawer-2'), 'drawer-2', false, null, undefined, 12)}
               </>
            );
         }

         if (effectiveVariant === 'base_cooktop_3_drawers' || effectiveVariant === 'cooktop_3_drawers') {
            if (isGolaActive) {
               const golaRegruesoDeduct = Math.max(0, rawRegruesoCm - 3.5);
               const availH = Math.max(20, cabH - 3.5 - 4.0 - gap * 4 - golaRegruesoDeduct);
               const lowerH = availH * 0.5;
               const upperH = availH * 0.25;
               const yLower = legsHeight + gap + lowerH / 2;
               const yGolaC = legsHeight + gap + lowerH + 2.0;
               const yMid = legsHeight + gap + lowerH + 4.0 + gap + upperH / 2;
               const yTop = legsHeight + gap + lowerH + 4.0 + gap + upperH + gap + upperH / 2;
               return (
                  <>
                     {renderGolaL()}
                     {renderGolaC(yGolaC)}
                     {renderUndermountDrawer('p0', yLower, lowerH, parseColor(cDrawers, drawerFrontMaterial, 'drawer-0'), 'drawer-0', false, null, undefined, 18)}
                     {renderUndermountDrawer('d1', yMid, upperH, parseColor(cDrawers, drawerFrontMaterial, 'drawer-1'), 'drawer-1', false, null, undefined, 12)}
                     {/* FRENTE FIJO SUPERIOR ENCIMERA (Sin correderas ni caja interior) */}
                     <Board
                        position={[0, yTop, frontZ]}
                        args={[width - gap * 2, upperH, thickness]}
                        {...parseColor(cDrawers, drawerFrontMaterial, 'drawer-2')}
                        isFrontPanel={true}
                        globalPosition={[position[0], position[1] + yTop, position[2] + frontZ]}
                        assemblyPartKey="drawer_2_front"
                     />
                  </>
               );
            }
            const deduct = isBaseOrIsland ? regruesoDeduct : 0;
            const availableH = cabH - gap * 4;
            const lowerH = Math.round(availableH * 0.5 * 10) / 10;
            const upperBaseH = (availableH - lowerH) / 2;
            const topDrawerH = Math.max(8, upperBaseH - deduct);
            const midDrawerH = upperBaseH;
            const yLower = legsHeight + gap + lowerH / 2;
            const yMid = legsHeight + gap + lowerH + gap + midDrawerH / 2;
            const yTop = legsHeight + gap + lowerH + gap + midDrawerH + gap + topDrawerH / 2;
            return (
               <>
                  {renderUndermountDrawer('p0', yLower, lowerH, parseColor(cDrawers, drawerFrontMaterial, 'drawer-0'), 'drawer-0', false, null, undefined, 18)}
                  {renderUndermountDrawer('d1', yMid, midDrawerH, parseColor(cDrawers, drawerFrontMaterial, 'drawer-1'), 'drawer-1', false, null, undefined, 12)}
                  {/* FRENTE FIJO SUPERIOR ENCIMERA (Sin correderas ni caja interior) */}
                  <Board
                     position={[0, yTop, frontZ]}
                     args={[width - gap * 2, topDrawerH, thickness]}
                     {...parseColor(cDrawers, drawerFrontMaterial, 'drawer-2')}
                     isFrontPanel={true}
                     globalPosition={[position[0], position[1] + yTop, position[2] + frontZ]}
                     assemblyPartKey="drawer_2_front"
                  />
                  {showHandle && (
                     <group position={[0, yTop + (isPestanaHandle ? topDrawerH / 2 : (topDrawerH > 22 ? topDrawerH * 0.15 : 0)), frontZ + thickness / 2]}>
                        <KitchenHandle3D config={handleConfig} orientation="horizontal" isUpper={false} thickness={thickness} />
                     </group>
                  )}
               </>
            );
         }

         if (effectiveVariant === '3_drawers_veggie' || effectiveVariant === 'base_3_drawers_veggie') {
            if (isGolaActive) {
               const golaRegruesoDeduct = Math.max(0, rawRegruesoCm - 3.5);
               const availH = Math.max(20, cabH - 3.5 - 4.0 - gap * 4 - golaRegruesoDeduct);
               const lowerH = Math.round(availH * 0.43 * 10) / 10;
               const midH = Math.round(availH * 0.33 * 10) / 10;
               const topH = Math.round((availH - lowerH - midH) * 10) / 10;
               const yLower = legsHeight + gap + lowerH / 2;
               const yGolaC = legsHeight + gap + lowerH + 2.0;
               const yMid = legsHeight + gap + lowerH + 4.0 + gap + midH / 2;
               const yTop = legsHeight + gap + lowerH + 4.0 + gap + midH + gap + topH / 2;
               return (
                  <>
                     {renderGolaL()}
                     {renderGolaC(yGolaC)}
                     {renderUndermountDrawer('v0', yLower, lowerH, parseColor(cDrawers, drawerFrontMaterial, 'drawer-0'), 'drawer-0', true, 'potatoes', undefined, 18)}
                     {renderUndermountDrawer('v1', yMid, midH, parseColor(cDrawers, drawerFrontMaterial, 'drawer-1'), 'drawer-1', true, 'apples', undefined, 14)}
                     {renderUndermountDrawer('v2', yTop, topH, parseColor(cDrawers, drawerFrontMaterial, 'drawer-2'), 'drawer-2', true, 'lemons', undefined, 10)}
                  </>
               );
            }
            const deduct = isBaseOrIsland ? regruesoDeduct : 0;
            const availableH = cabH - gap * 4;
            const lowerH = Math.round(availableH * 0.43 * 10) / 10;
            const midH = Math.round(availableH * 0.33 * 10) / 10;
            const topDrawerH = Math.max(8, Math.round((availableH - lowerH - midH - deduct) * 10) / 10);
            const yLower = legsHeight + gap + lowerH / 2;
            const yMid = legsHeight + gap + lowerH + gap + midH / 2;
            const yTop = legsHeight + gap + lowerH + gap + midH + gap + topDrawerH / 2;
            return (
               <>
                  {renderUndermountDrawer('v0', yLower, lowerH, parseColor(cDrawers, drawerFrontMaterial, 'drawer-0'), 'drawer-0', true, 'potatoes', undefined, 18)}
                  {renderUndermountDrawer('v1', yMid, midH, parseColor(cDrawers, drawerFrontMaterial, 'drawer-1'), 'drawer-1', true, 'apples', undefined, 14)}
                  {renderUndermountDrawer('v2', yTop, topDrawerH, parseColor(cDrawers, drawerFrontMaterial, 'drawer-2'), 'drawer-2', true, 'lemons', undefined, 10)}
               </>
            );
         }

         if (effectiveVariant === 'sink_u_drawer') {
            if (isGolaActive) {
               const golaRegruesoDeduct = Math.max(0, rawRegruesoCm - 3.5);
               const availH = Math.max(20, cabH - 3.5 - 4.0 - gap * 3 - golaRegruesoDeduct);
               const drawerH = availH / 2;
               const yLower = legsHeight + gap + drawerH / 2;
               const yGolaC = legsHeight + gap + drawerH + 2.0;
               const yUpper = legsHeight + gap + drawerH + 4.0 + gap + drawerH / 2;
               return (
                  <>
                     {renderGolaL()}
                     {renderGolaC(yGolaC)}
                     {renderUndermountDrawer('p0', yLower, drawerH, parseColor(cDrawers, drawerFrontMaterial, 'drawer-1'), 'drawer-1', false, null, undefined, 18)}
                     {renderSinkUDrawer(yUpper, drawerH, parseColor(cDrawers, drawerFrontMaterial, 'drawer-0'), 'drawer-0')}
                  </>
               );
            }
            const deduct = isBaseOrIsland ? regruesoDeduct : 0;
            const baseH = (cabH - gap * 3) / 2;
            const lowerH = baseH;
            const upperH = Math.max(10, baseH - deduct);
            const yLower = legsHeight + gap + lowerH / 2;
            const yUpper = legsHeight + gap + lowerH + gap + upperH / 2;
            return (
               <>
                  {renderUndermountDrawer('p0', yLower, lowerH, parseColor(cDrawers, drawerFrontMaterial, 'drawer-1'), 'drawer-1', false, null, undefined, 18)}
                  {renderSinkUDrawer(yUpper, upperH, parseColor(cDrawers, drawerFrontMaterial, 'drawer-0'), 'drawer-0')}
               </>
            );
         }

         if (effectiveVariant === 'corner_blind_right' || effectiveVariant === 'corner_blind_left' || effectiveVariant === 'corner_blind') {
            const isRight = effectiveVariant !== 'corner_blind_left';
            const perpCab = findPerpendicularCabinetForCorner(
               { id, type, variant, width, height, depth, position, rotation, cornerFillerFront, cornerFillerReturn } as CabinetType,
               cabinets
            );
            const resolvedBlindW = (perpCab && perpCab.depth > 0)
               ? perpCab.depth
               : ((blindWidth && blindWidth > 0) ? blindWidth : 60);
            const { frontCm: fillerFrontW, returnCm: fillerReturnW } = getCornerFillerDims({ cornerFillerFront, cornerFillerReturn });
            const blindFaceW = resolvedBlindW + fillerFrontW;
            const doorW = Math.max(15, width - blindFaceW - gap * 2);
            const topDeduct = isGolaActive ? 3.5 : (isBaseOrIsland ? regruesoDeduct : 0);
            const doorH = Math.max(10, cabH - topDeduct - gap * 2);
            const doorY = isGolaActive ? (legsHeight + (cabH - topDeduct) / 2) : (legsHeight + gap + doorH / 2);

            // Alternativa 1A: Panel Ciego de estructura embutido entre piso, travesaño superior (o canal Gola) y lateral ciego (0 solapamientos)
            const blindPanelW = Math.max(10, blindFaceW - thickness);
            const blindPanelH = isGolaActive
               ? Math.max(10, cabH - 5.6 - thickness)
               : Math.max(10, cabH - thickness * 2);
            const blindPanelY = legsHeight + thickness + blindPanelH / 2;
            const blindPanelZ = depth / 2 - thickness - thickness / 2;
            const blindPanelX = isRight
               ? (width / 2 - thickness - blindPanelW / 2)
               : (-width / 2 + thickness + blindPanelW / 2);

            // Escuadra separadora en L (2 piezas en material/color de puerta, 0 colisión entre alas ni con el casco)
            const fillerFrontX = isRight
               ? (width / 2 - resolvedBlindW - fillerFrontW / 2)
               : (-width / 2 + resolvedBlindW + fillerFrontW / 2);
            const fillerReturnDepth = fillerReturnW + thickness;
            const fillerReturnZ = depth / 2 - thickness + fillerReturnDepth / 2;
            const fillerReturnX = isRight
               ? (width / 2 - resolvedBlindW + thickness / 2)
               : (-width / 2 + resolvedBlindW - thickness / 2);

            const doorX = isRight ? (-width / 2 + gap + doorW / 2) : (width / 2 - gap - doorW / 2);
            const hasBlindCornerKidney = type === 'base' && hasBlindCornerKidneyAccessory({ accessories });
            const isKidneyOpen =
               hasBlindCornerKidney &&
               (isElementOpen('acc-blind-corner-kidney-left') ||
                  isElementOpen('acc-blind-corner-kidney-right'));
            const isCornerDoorRightHinge = hasBlindCornerKidney
               ? getRequiredBlindCornerDoorHingeSide(effectiveVariant) === 'right'
               : getDoorHinge('door-0', !isRight ? 'right' : 'left');
            
            return (
               <>
                  {isGolaActive && (
                     (() => {
                        const cornerWingLen = 2.8;
                        const golaSpineOffset = thickness + 2.6;
                        const cornerJointX = isRight
                           ? (width / 2 - resolvedBlindW + golaSpineOffset)
                           : (-width / 2 + resolvedBlindW - golaSpineOffset);
                        const golaRailSpan = Math.max(10, width - resolvedBlindW + golaSpineOffset - cornerWingLen);
                        const golaRailX = isRight ? -width / 2 : (cornerJointX + cornerWingLen);
                        const returnGolaSpan = fillerReturnW;
                        const returnGolaX = isRight
                           ? (width / 2 - resolvedBlindW + thickness)
                           : (-width / 2 + resolvedBlindW - thickness);
                        const returnGolaZ = isRight ? (depth / 2) : (depth / 2 + returnGolaSpan);
                        const returnGolaRotY = isRight ? 0 : Math.PI;

                        return (
                           <group key={`corner-blind-gola-${legsHeight + cabH}`}>
                              {/* Tramo Recto Gola L recortado: Sobre el vano de puerta hasta la unión del esquinero */}
                              <mesh 
                                 geometry={getProvelcarX175Geometry(golaRailSpan)} 
                                 position={[
                                    golaRailX, 
                                    legsHeight + cabH, 
                                    depth / 2 - thickness
                                 ]} 
                                 rotation={[0, Math.PI / 2, 0]}
                                 castShadow
                              >
                                 <meshStandardMaterial color={golaColor} metalness={golaMetalness} roughness={golaRoughness} side={THREE.DoubleSide} />
                              </mesh>

                              {/* Pieza Esquinera Interior 90° Oficial para Perfil Gola L */}
                              <GolaCornerJoint3D 
                                 position={[
                                    cornerJointX,
                                    legsHeight + cabH,
                                    depth / 2 - thickness
                                 ]}
                                 isRight={isRight}
                                 color={golaColor}
                                 metalness={golaMetalness}
                                 roughness={golaRoughness}
                              />

                              {/* Tramo Recto Gola L de Retorno sobre Ala Retorno: Empalma la pieza esquinera 90° con el riel del mueble perpendicular */}
                              {returnGolaSpan > 0 && (
                                 <mesh
                                    geometry={getProvelcarX175Geometry(returnGolaSpan)}
                                    position={[
                                       returnGolaX,
                                       legsHeight + cabH,
                                       returnGolaZ
                                    ]}
                                    rotation={[0, returnGolaRotY, 0]}
                                    castShadow
                                 >
                                    <meshStandardMaterial color={golaColor} metalness={golaMetalness} roughness={golaRoughness} side={THREE.DoubleSide} />
                                 </mesh>
                              )}
                           </group>
                        );
                     })()
                  )}
                  {/* Panel Ciego Embutido de Estructura (1A: entre piso, travesaño/Gola y lateral, sin traslapes) */}
                  <Board
                     position={[blindPanelX, blindPanelY, blindPanelZ]}
                     args={[blindPanelW, blindPanelH, thickness]}
                     {...parseColor(cStructure, structureMaterial, 'blind')}
                     isFrontPanel={false}
                     globalPosition={[position[0] + blindPanelX, position[1] + blindPanelY, position[2] + blindPanelZ]}
                     assemblyPartKey="blind_panel"
                  />

                  {/* Escuadra en L - Ala Frontal (mismo material/color puerta, coplanar a la puerta del esquinero) */}
                  <Board
                     position={[fillerFrontX, doorY, frontZ]}
                     args={[fillerFrontW, doorH, thickness]}
                     {...parseColor(cDoors, doorMaterial, 'adjustment_strip')}
                     isFrontPanel={true}
                     globalPosition={[position[0] + fillerFrontX, position[1] + doorY, position[2] + frontZ]}
                     assemblyPartKey="corner_filler_front"
                  />

                  {/* Escuadra en L - Ala Retorno (mismo material/color puerta, separa mueble perpendicular en +Z) */}
                  <Board
                     position={[fillerReturnX, doorY, fillerReturnZ]}
                     args={[thickness, doorH, fillerReturnDepth]}
                     {...parseColor(cDoors, doorMaterial, 'corner_return')}
                     isFrontPanel={true}
                     globalPosition={[position[0] + fillerReturnX, position[1] + doorY, position[2] + fillerReturnZ]}
                     assemblyPartKey="corner_filler_return"
                  />

                  {/* Puerta Frontal Batiente Abrible con Bisagras de Cazoleta (lado ciego obligatorio si lleva Riñón Starax) */}
                  <AnimatedDoor
                     position={[doorX, doorY, frontZ]}
                     doorW={doorW}
                     doorH={doorH}
                     thickness={thickness}
                     isRightHinge={isCornerDoorRightHinge}
                     maxAngle={hasBlindCornerKidney ? Math.PI * 0.52 : undefined}
                     isUpper={false}
                     colorProps={parseColor(cDoors, doorMaterial, 'door-0')}
                     forceOpen={isElementOpen('door-0') || isKidneyOpen}
                     globalPosition={[position[0] + doorX, position[1] + doorY, position[2] + frontZ]}
                     handleConfig={handleConfig}
                     assemblyPartKey="door_0"
                  />

                  {/* Repisa Interior Transversal Paramétrica Retranqueada (0 colisión con panel ciego) */}
                  {(() => {
                     const cabObj: CabinetType = { id, type, variant, width, height, depth, position, rotation, color, shelvesCount, accessories };
                     const shelfElevations = getResolvedCabinetShelfElevations(cabObj, thickness);
                     return shelfElevations.map((elev, sIdx) => (
                        <React.Fragment key={`cb-shelf-${sIdx}`}>
                           {renderShelfWithJoints(legsHeight + elev, `cb-shelf-${sIdx}`)}
                        </React.Fragment>
                     ));
                  })()}

                  {/* Accesorio Interior Esquinero Ciego (Riñón Extraíble Antracita Starax 45 cm Izq./Der.) */}
                  {hasBlindCornerKidney && (
                     <BlindCornerKidney3D
                        width={width}
                        depth={depth}
                        blindFaceW={blindFaceW}
                        thickness={thickness}
                        backThicknessCm={realBackThicknessCm}
                        floorTopY={legsHeight + thickness}
                        ceilingBottomY={isGolaActive ? (legsHeight + cabH - 5.6) : (legsHeight + cabH - thickness)}
                        direction={isRight ? 'left' : 'right'}
                        isOpen={isKidneyOpen}
                     />
                  )}
               </>
            );
         }

         if (effectiveVariant === 'wall_corner_blind_right' || effectiveVariant === 'wall_corner_blind_left' || effectiveVariant === 'wall_corner_blind') {
            const isRight = effectiveVariant !== 'wall_corner_blind_left';
            const perpCab = findPerpendicularCabinetForCorner(
               { id, type, variant, width, height, depth, position, rotation, cornerFillerFront, cornerFillerReturn } as CabinetType,
               cabinets
            );
            const resolvedBlindW = (perpCab && perpCab.depth > 0)
               ? perpCab.depth
               : ((blindWidth && blindWidth > 0) ? blindWidth : depth);
            const { frontCm: fillerFrontW, returnCm: fillerReturnW } = getCornerFillerDims({ cornerFillerFront, cornerFillerReturn });
            const blindFaceW = resolvedBlindW + fillerFrontW;
            const doorW = Math.max(15, width - blindFaceW - gap * 2);
            const doorH = Math.max(10, cabH - gap * 2);
            const doorY = legsHeight + gap + doorH / 2;

            // Alternativa 1A: Panel Ciego de estructura embutido entre piso, techo y lateral ciego (0 solapamientos)
            const blindPanelW = Math.max(10, blindFaceW - thickness);
            const blindPanelH = Math.max(10, cabH - thickness * 2);
            const blindPanelY = legsHeight + thickness + blindPanelH / 2;
            const blindPanelZ = depth / 2 - thickness - thickness / 2;
            const blindPanelX = isRight
               ? (width / 2 - thickness - blindPanelW / 2)
               : (-width / 2 + thickness + blindPanelW / 2);

            // Escuadra separadora en L (2 piezas en material/color de puerta, 0 colisión)
            const fillerFrontX = isRight
               ? (width / 2 - resolvedBlindW - fillerFrontW / 2)
               : (-width / 2 + resolvedBlindW + fillerFrontW / 2);
            const fillerReturnDepth = fillerReturnW + thickness;
            const fillerReturnZ = depth / 2 - thickness + fillerReturnDepth / 2;
            const fillerReturnX = isRight
               ? (width / 2 - resolvedBlindW + thickness / 2)
               : (-width / 2 + resolvedBlindW - thickness / 2);

            const doorX = isRight ? (-width / 2 + gap + doorW / 2) : (width / 2 - gap - doorW / 2);

            return (
               <>
                  {/* Panel Ciego Embutido de Estructura (1A: entre piso, techo y lateral, sin traslapes) */}
                  <Board
                     position={[blindPanelX, blindPanelY, blindPanelZ]}
                     args={[blindPanelW, blindPanelH, thickness]}
                     {...parseColor(cStructure, structureMaterial, 'blind')}
                     isFrontPanel={false}
                     globalPosition={[position[0] + blindPanelX, position[1] + blindPanelY, position[2] + blindPanelZ]}
                     assemblyPartKey="blind_panel"
                  />

                  {/* Escuadra en L - Ala Frontal (mismo material/color puerta) */}
                  <Board
                     position={[fillerFrontX, doorY, frontZ]}
                     args={[fillerFrontW, doorH, thickness]}
                     {...parseColor(cDoors, doorMaterial, 'corner_strip')}
                     isFrontPanel={true}
                     globalPosition={[position[0] + fillerFrontX, position[1] + doorY, position[2] + frontZ]}
                     assemblyPartKey="corner_filler_front"
                  />

                  {/* Escuadra en L - Ala Retorno (mismo material/color puerta, separa aéreo perpendicular en +Z) */}
                  <Board
                     position={[fillerReturnX, doorY, fillerReturnZ]}
                     args={[thickness, doorH, fillerReturnDepth]}
                     {...parseColor(cDoors, doorMaterial, 'corner_return')}
                     isFrontPanel={true}
                     globalPosition={[position[0] + fillerReturnX, position[1] + doorY, position[2] + fillerReturnZ]}
                     assemblyPartKey="corner_filler_return"
                  />

                  {/* Puerta Batiente con bisagras en el extremo exterior opuesto */}
                  <AnimatedDoor
                     position={[doorX, doorY, frontZ]}
                     doorW={doorW}
                     doorH={doorH}
                     thickness={thickness}
                     isRightHinge={getDoorHinge('door-0', !isRight ? 'right' : 'left')}
                     isUpper={true}
                     colorProps={parseColor(cDoors, doorMaterial, 'door-0')}
                     forceOpen={isElementOpen('door-0')}
                     globalPosition={[position[0] + doorX, position[1] + doorY, position[2] + frontZ]}
                     handleConfig={handleConfig}
                     assemblyPartKey="door_0"
                  />

                  {/* Repisas Interiores Regulables Retranqueadas (0 colisión con panel ciego) */}
                  {(() => {
                     const cabObj: CabinetType = { id, type, variant, width, height, depth, position, rotation, color, shelvesCount };
                     const shelfElevations = getResolvedCabinetShelfElevations(cabObj, thickness);
                     return shelfElevations.map((elev, sIdx) => (
                        <React.Fragment key={`wcb-shelf-${sIdx}`}>
                           {renderShelfWithJoints(legsHeight + elev, `wcb-shelf-${sIdx}`)}
                        </React.Fragment>
                     ));
                  })()}
               </>
            );
         }

         if (effectiveVariant === 'wine_rack' || effectiveVariant === 'base_wine_rack' || effectiveVariant === 'wall_wine_rack' || effectiveVariant === 'tall_wine_rack' || effectiveVariant === 'island_wine_rack') {
            // Frente enrasado a plomo con puertas/cajones (Z = +depth/2) y altura completa hasta cubierta
            const frontPlaneZ = depth / 2;
            const usefulDepth = Math.min(depth - 2, 32); // Fondo útil para botellas estándar 32cm
            const falseBackZ = frontPlaneZ - usefulDepth - thickness / 2;
            const cellsZ = frontPlaneZ - usefulDepth / 2;

            // Cálculo paramétrico de columnas: Mínimo 10.5 cm libres por botella, máximo 5 corridas
            const minClearance = 10.5;
            const maxColsPossible = Math.floor((innerW + thickness) / (minClearance + thickness));
            const cols = Math.min(5, Math.max(1, maxColsPossible));
            const colWidth = (innerW - (cols - 1) * thickness) / cols;

            // Filas según altura completa del mueble (~12.5 cm por corrida de botella)
            const availableH = cabH - thickness * 2;
            const rows = Math.max(2, Math.floor(availableH / 12.5));
            const rowHeight = (availableH - (rows - 1) * thickness) / rows;

            const bottles: { x: number; y: number; key: string }[] = [];
            for (let c = 0; c < cols; c++) {
               const bX = -innerW / 2 + c * (colWidth + thickness) + colWidth / 2;
               for (let r = 0; r < rows; r++) {
                  const bY = legsHeight + thickness + r * (rowHeight + thickness) + rowHeight / 2;
                  bottles.push({ x: bX, y: bY, key: `bot-${c}-${r}` });
               }
            }

            return (
               <>
                  {/* Fondo Falso Vertical Estructural a 32cm útiles del frente */}
                  <Board
                     position={[0, legsHeight + cabH / 2, falseBackZ]}
                     args={[innerW, availableH, thickness]}
                     {...parseColor(cStructure, structureMaterial, 'false_back')}
                  />

                  {/* Divisores Verticales de Celdas (entre columnas) */}
                  {cols > 1 && Array.from({ length: cols - 1 }).map((_, i) => {
                     const divX = -innerW / 2 + (i + 1) * (colWidth + thickness) - thickness / 2;
                     return (
                        <Board
                           key={`wine-vdiv-${i}`}
                           position={[divX, legsHeight + cabH / 2, cellsZ]}
                           args={[thickness, availableH, usefulDepth]}
                           {...parseColor(cShelves, shelfMaterial)}
                        />
                     );
                  })}

                  {/* Repisas Horizontales de Celdas (entre filas) */}
                  {rows > 1 && Array.from({ length: rows - 1 }).map((_, j) => {
                     const divY = legsHeight + thickness + (j + 1) * (rowHeight + thickness) - thickness / 2;
                     return (
                        <Board
                           key={`wine-hdiv-${j}`}
                           position={[0, divY, cellsZ]}
                           args={[innerW, thickness, usefulDepth]}
                           {...parseColor(cShelves, shelfMaterial)}
                        />
                     );
                  })}

                  {/* Botellas de Vino 3D en los nichos */}
                  {bottles.map(b => (
                     <group key={b.key} position={[b.x, b.y, cellsZ]} rotation={[Math.PI / 2, 0, 0]}>
                        {/* Cuerpo de botella cilíndrica */}
                        <mesh position={[0, 0, 0]}>
                           <cylinderGeometry args={[3.6, 3.6, 17, 14]} />
                           <meshStandardMaterial color="#1a2f1a" roughness={0.2} metalness={0.15} />
                        </mesh>
                        {/* Hombro cónico */}
                        <mesh position={[0, 10, 0]}>
                           <cylinderGeometry args={[1.5, 3.6, 3, 14]} />
                           <meshStandardMaterial color="#1a2f1a" roughness={0.2} metalness={0.15} />
                        </mesh>
                        {/* Cuello */}
                        <mesh position={[0, 13.5, 0]}>
                           <cylinderGeometry args={[1.35, 1.35, 4, 14]} />
                           <meshStandardMaterial color="#1a2f1a" roughness={0.2} metalness={0.15} />
                        </mesh>
                        {/* Cápsula de botella burdeos */}
                        <mesh position={[0, 14.8, 0]}>
                           <cylinderGeometry args={[1.4, 1.4, 2.4, 14]} />
                           <meshStandardMaterial color="#7f1d1d" roughness={0.3} metalness={0.7} />
                        </mesh>
                     </group>
                  ))}
               </>
            );
         }

         if (effectiveVariant === 'wall_lift_up') {
            const doorW = width - gap * 2;
            const doorH = cabH - gap * 2;
            return (
               <>
                  <AnimatedLiftUpDoor
                     position={[0, legsHeight + cabH / 2, frontZ]}
                     doorW={doorW}
                     doorH={doorH}
                     thickness={thickness}
                     colorProps={parseColor(cDoors, doorMaterial, 'door-lift')}
                     forceOpen={isElementOpen('door-lift')}
                     globalPosition={[position[0], position[1] + legsHeight + cabH / 2, position[2] + frontZ]}
                     innerDepth={depth - 2}
                     handleConfig={handleConfig}
                     assemblyPartKey="door_lift_0"
                  />
                  {cabH > 50 && renderShelfWithJoints(legsHeight + cabH / 2, 'wlu1')}
               </>
            );
         }

         if (effectiveVariant === 'wall_lift_up_double') {
            const sectionH = (cabH - gap * 3) / 2;
            const lowerDoorH = sectionH;
            const upperDoorH = sectionH;
            const lowerY = legsHeight + gap + lowerDoorH / 2;
            const upperY = legsHeight + gap + lowerDoorH + gap + upperDoorH / 2;
            return (
               <>
                  <AnimatedLiftUpDoor
                     key="lift-lower"
                     position={[0, lowerY, frontZ]}
                     doorW={width - gap * 2}
                     doorH={lowerDoorH}
                     thickness={thickness}
                     colorProps={parseColor(cDoors, doorMaterial, 'door-lower')}
                     forceOpen={isElementOpen('door-lower')}
                     globalPosition={[position[0], position[1] + lowerY, position[2] + frontZ]}
                     innerDepth={depth - 2}
                     handleConfig={handleConfig}
                     assemblyPartKey="door_lift_lower"
                  />
                  {/* Divisor horizontal fijo */}
                  {renderShelfWithJoints(legsHeight + lowerDoorH + gap * 1.5, 'wlud_div')}
                  <AnimatedLiftUpDoor
                     key="lift-upper"
                     position={[0, upperY, frontZ]}
                     doorW={width - gap * 2}
                     doorH={upperDoorH}
                     thickness={thickness}
                     colorProps={parseColor(cDoors, doorMaterial, 'door-upper')}
                     forceOpen={isElementOpen('door-upper')}
                     globalPosition={[position[0], position[1] + upperY, position[2] + frontZ]}
                     innerDepth={depth - 2}
                     handleConfig={handleConfig}
                     assemblyPartKey="door_lift_upper"
                  />
               </>
            );
         }

         if (effectiveVariant === 'wall_microwave_niche') {
            const nicheH = 38;
            const topH = Math.max(20, cabH - nicheH - gap * 2);
            const topDoorH = topH - gap * 2;
            const topY = legsHeight + nicheH + gap + topDoorH / 2;
            return (
               <>
                  {/* Divisor repisa sobre el nicho */}
                  {renderShelfWithJoints(legsHeight + nicheH, 'wmn_div')}
                  {/* Microondas portátil de sobremesa en el nicho inferior */}
                  <group position={[0, legsHeight + 2, 0]}>
                     <PortableMicrowave width={width - 4} height={nicheH - 4} depth={depth - 3} />
                  </group>
                  {/* Puerta superior elevable */}
                  <AnimatedLiftUpDoor
                     position={[0, topY, frontZ]}
                     doorW={width - gap * 2}
                     doorH={topDoorH}
                     thickness={thickness}
                     colorProps={parseColor(cDoors, doorMaterial, 'door-top')}
                     forceOpen={isElementOpen('door-top')}
                     globalPosition={[position[0], position[1] + topY, position[2] + frontZ]}
                     innerDepth={depth - 2}
                     handleConfig={handleConfig}
                     assemblyPartKey="door_lift_0"
                  />
                  {topH > 45 && renderShelfWithJoints(legsHeight + nicheH + topH / 2, 'wmn_top_shelf')}
               </>
            );
         }

         if (effectiveVariant === 'wall_door_shelf') {
            const nicheH = Math.min(30, Math.max(22, Math.round(cabH * 0.35)));
            const topH = Math.max(20, cabH - nicheH - gap);
            const topDoorH = topH - gap * 2;
            const topY = legsHeight + nicheH + gap + topDoorH / 2;

            const effectiveShelves = shelvesCount !== undefined ? shelvesCount : (topH > 40 ? 1 : 0);
            const shelfStep = (topH - thickness * 2) / (effectiveShelves + 1);

            return (
               <>
                  {/* Divisor repisa sobre el nicho abierto inferior */}
                  {renderShelfWithJoints(legsHeight + nicheH, 'wds_div')}

                  {/* Puerta superior batiente (Se abre DESDE EL MENÚ y NO al hacer clic sobre el 3D) */}
                  <AnimatedDoor
                     position={[0, topY, frontZ]}
                     doorW={width - gap * 2}
                     doorH={topDoorH}
                     thickness={thickness}
                     isRightHinge={getDoorHinge('door-top', 'left')}
                     isUpper={true}
                     colorProps={parseColor(cDoors, doorMaterial, 'door-top')}
                     forceOpen={isElementOpen('door-top') || isElementOpen('door-0')}
                     globalPosition={[position[0], position[1] + topY, position[2] + frontZ]}
                     handleConfig={handleConfig}
                     assemblyPartKey="door_upper"
                  />

                  {/* Repisas interiores regulables en el compartimento superior */}
                  {Array.from({ length: effectiveShelves }).map((_, sIdx) => {
                     const sY = legsHeight + nicheH + thickness + (sIdx + 1) * shelfStep;
                     return (
                        <React.Fragment key={`wds-shelf-${sIdx}`}>
                           {renderShelfWithJoints(sY, `wds-shelf-${sIdx}`)}
                        </React.Fragment>
                     );
                  })}
               </>
            );
         }

         if (effectiveVariant === 'wall_hood_new_flow') {
            const hoodH = 17.6;
            const visorH = 4.0; // Visera frontal inferior visible de 40mm
            const doorH = Math.max(15, cabH - visorH - gap * 2);
            const doorW = (width - gap * 3) / 2;
            const doorY = legsHeight + visorH + gap + doorH / 2;
            const leftDoorX = -width / 4;
            const rightDoorX = width / 4;
            const isHoodVisorOpen = isElementOpen('hood-visor');
            const topH = cabH - hoodH;

            return (
               <>
                  {/* Campana Extractora Integrada Kubli Neu Flow 60 (SAP: 14641) */}
                  <group position={[0, legsHeight, 0]}>
                     <HoodNeuFlow60
                        width={width}
                        depth={depth}
                        isTelescopicOpen={isHoodVisorOpen}
                     />
                  </group>

                  {/* Puerta Izquierda (cubre la campana dejando visible solo la visera inferior de 4cm) */}
                  <AnimatedDoor
                     key="door-left"
                     position={[leftDoorX, doorY, frontZ]}
                     doorW={doorW}
                     doorH={doorH}
                     thickness={thickness}
                     isRightHinge={false}
                     isUpper={true}
                     colorProps={parseColor(cDoors, doorMaterial, 'door-0')}
                     forceOpen={isElementOpen('door-0')}
                     globalPosition={[position[0] + leftDoorX, position[1] + doorY, position[2] + frontZ]}
                     handleConfig={handleConfig}
                     assemblyPartKey="door_0"
                  />

                  {/* Puerta Derecha (cubre la campana dejando visible solo la visera inferior de 4cm) */}
                  <AnimatedDoor
                     key="door-right"
                     position={[rightDoorX, doorY, frontZ]}
                     doorW={doorW}
                     doorH={doorH}
                     thickness={thickness}
                     isRightHinge={true}
                     isUpper={true}
                     colorProps={parseColor(cDoors, doorMaterial, 'door-1')}
                     forceOpen={isElementOpen('door-1')}
                     globalPosition={[position[0] + rightDoorX, position[1] + doorY, position[2] + frontZ]}
                     handleConfig={handleConfig}
                     assemblyPartKey="door_1"
                  />

                  {/* Repisa interior superior intermedia si la altura lo amerita */}
                  {topH > 40 && renderShelfWithJoints(legsHeight + hoodH + topH / 2, 'hood_upper_shelf')}
               </>
            );
         }

         if (effectiveVariant === 'corner_l' || effectiveVariant === 'base_corner_l') {
            // Módulo esquinero en L paramétrico con profundidades independientes por brazo
            const rawLeftD = Number(cornerLeftDepth) > 0 ? Number(cornerLeftDepth) : 60;
            const rawRightD = Number(cornerRightDepth) > 0 ? Number(cornerRightDepth) : 60;
            const effLeftD = Math.max(25, Math.min(rawLeftD, width - 15));
            const effRightD = Math.max(25, Math.min(rawRightD, depth - 15));
            const innerCarcassX = -width / 2 + (effLeftD - thickness);
            const innerCarcassZ = -depth / 2 + (effRightD - thickness);

            const door1W = Math.max(12, (width - effLeftD) + thickness - gap * 2);
            const door2W = Math.max(12, (depth - effRightD) - gap * 2);
            const topDeduct = isGolaActive ? 3.5 : (isBaseOrIsland ? regruesoDeduct : 0);
            const doorH = Math.max(10, cabH - topDeduct - gap * 2);
            const doorY = isGolaActive ? (legsHeight + (cabH - topDeduct) / 2) : (legsHeight + gap + doorH / 2);
            const isLOpen = isElementOpen('door-0') || isElementOpen('door-1') || isElementOpen('door-l');

            // Repisa interior en L retranqueada 15mm respecto a ambas puertas (cero colisión ni sobresalientes)
            const shelfSetback = 1.5;
            const shelfWallClear = 0.2;
            const shMinX = -width / 2 + thickness + shelfWallClear;
            const shMaxX = width / 2 - thickness - shelfWallClear;
            const shMinZ = -depth / 2 + thickness + shelfWallClear;
            const shMaxZ = depth / 2 - thickness - shelfWallClear;
            const shInnerX = Math.max(shMinX + 5, innerCarcassX - shelfSetback);
            const shInnerZ = Math.max(shMinZ + 5, innerCarcassZ - shelfSetback);
            const sh1W = Math.max(5, shInnerX - shMinX);
            const sh1D = Math.max(5, shMaxZ - shMinZ);
            const sh2W = Math.max(5, shMaxX - shInnerX);
            const sh2D = Math.max(5, shInnerZ - shMinZ);

            const gola1StartX = innerCarcassX + 0.2;
            const gola1Span = Math.max(2, width / 2 - gola1StartX);
            const gola2StartZ = innerCarcassZ + 1.5;
            const gola2Span = Math.max(2, depth / 2 - gola2StartZ);

            return (
               <group key="corner-l-fronts">
                  {isGolaActive && (
                     <group key={`corner-l-gola-${legsHeight + cabH}`}>
                        {/* Conector esquinero interior 90° oficial para Perfil Gola L */}
                        <GolaCornerJoint3D
                           position={[innerCarcassX - 2.6, legsHeight + cabH, innerCarcassZ]}
                           isRight={false}
                           color={golaColor}
                           metalness={golaMetalness}
                           roughness={golaRoughness}
                        />
                        {/* Tramo recto brazo derecho (+X, mirando hacia +Z) */}
                        <mesh
                           geometry={getProvelcarX175Geometry(gola1Span)}
                           position={[gola1StartX, legsHeight + cabH, innerCarcassZ]}
                           rotation={[0, Math.PI / 2, 0]}
                           castShadow
                        >
                           <meshStandardMaterial color={golaColor} metalness={golaMetalness} roughness={golaRoughness} side={THREE.DoubleSide} />
                        </mesh>
                        {/* Tramo recto brazo izquierdo (+Z, mirando hacia +X) */}
                        <mesh
                           geometry={getProvelcarX175Geometry(gola2Span)}
                           position={[innerCarcassX, legsHeight + cabH, depth / 2]}
                           rotation={[0, Math.PI, 0]}
                           castShadow
                        >
                           <meshStandardMaterial color={golaColor} metalness={golaMetalness} roughness={golaRoughness} side={THREE.DoubleSide} />
                        </mesh>
                     </group>
                  )}
                  {/* Repisa interior en L continua retranqueada (se omite si hay accesorio interior como Rotonda 270°) */}
                  {!(
                     type === 'base' &&
                     (hasCabinetAccessory({ accessories }, 'dph_corner_carousel_270') ||
                        hasCabinetAccessory({ accessories }, 'dph_corner_carousel_270_chrome'))
                  ) && shelvesCount !== 0 && (
                     <group position={[0, legsHeight + cabH / 2, 0]}>
                        <Board
                           position={[(shMinX + shInnerX) / 2, 0, (shMinZ + shMaxZ) / 2]}
                           args={[sh1W, thickness, sh1D]}
                           {...parseColor(cShelves, shelfMaterial)}
                           assemblyPartKey="shelf_l_main"
                        />
                        <Board
                           position={[(shInnerX + shMaxX) / 2, 0, (shMinZ + shInnerZ) / 2]}
                           args={[sh2W, thickness, sh2D]}
                           {...parseColor(cShelves, shelfMaterial)}
                           assemblyPartKey="shelf_l_return"
                        />
                     </group>
                  )}

                  {/* Accesorios Interiores Esquinero en L (Rotonda Esquinera 270° Antracita / Cromada DPH) */}
                  {type === 'base' &&
                     (hasCabinetAccessory({ accessories }, 'dph_corner_carousel_270') ||
                        hasCabinetAccessory({ accessories }, 'dph_corner_carousel_270_chrome')) && (
                     <CornerCarousel270_3D
                        width={width}
                        depth={depth}
                        innerCarcassX={innerCarcassX}
                        innerCarcassZ={innerCarcassZ}
                        thickness={thickness}
                        floorTopY={legsHeight + thickness}
                        ceilingBottomY={legsHeight + cabH - thickness}
                        variant={hasCabinetAccessory({ accessories }, 'dph_corner_carousel_270_chrome') ? 'chrome' : 'anthracite'}
                        isOpen={
                           hasCabinetAccessory({ accessories }, 'dph_corner_carousel_270_chrome')
                              ? isElementOpen('acc-corner-carousel-270-chrome')
                              : isElementOpen('acc-corner-carousel-270')
                        }
                     />
                  )}

                  {/* Puertas Bi-Fold Articuladas de 90° con cinemática precisa Blum y hojas independientes */}
                  <AnimatedBiFoldCornerLDoors
                     door1W={door1W}
                     door2W={door2W}
                     gap={gap}
                     doorH={doorH}
                     thickness={thickness}
                     position={[width / 2 - gap, doorY, innerCarcassZ + thickness / 2]}
                     colorProps={parseColor(cDoors, doorMaterial, 'door-0')}
                     forceOpen={isLOpen}
                     safePos={safePos}
                     isUpper={type === 'wall'}
                     handleConfig={handleConfig}
                  />
               </group>
            );
         }

         if (effectiveVariant === 'tall_oven_vent') {
            const baseH = 70;
            const ovenH = 60;
            const microH = 38;
            const topStart = baseH + ovenH + microH;
            const topH = Math.max(10, cabH - topStart);
            const lowerDoorH = baseH - gap * 2;
            const topDoorH = topH - gap * 2;
            const lowerY = legsHeight + gap + lowerDoorH / 2;
            const ovenY = legsHeight + baseH + ovenH / 2;
            const microY = legsHeight + baseH + ovenH + microH / 2;
            const topY = legsHeight + topStart + gap + topDoorH / 2;
            
            // Retranqueo técnico de 50mm para chimenea térmica: repisas interiores tienen 5cm menos de fondo
            const ventDepth = depth - 5;
            const ventZ = 2.5; // desplazado hacia el frente para dejar el vano de 50mm atrás
            const cabObj: CabinetType = { id, type, variant, width, height, depth, position, rotation, color, shelvesCount, shelvesCountLower, shelvesCountUpper };
            const shelfElevations = getResolvedCabinetShelfElevations(cabObj, thickness);

            return (
               <>
                  {/* Puerta inferior despensero */}
                  <AnimatedDoor
                     position={[0, lowerY, frontZ]}
                     doorW={width - gap * 2}
                     doorH={lowerDoorH}
                     thickness={thickness}
                     isRightHinge={getDoorHinge('door-lower', 'left')}
                     isUpper={false}
                     colorProps={parseColor(cDoors, doorMaterial, 'door-lower')}
                     forceOpen={isElementOpen('door-lower')}
                     globalPosition={[safePos[0], safePos[1] + lowerY, safePos[2] + frontZ]}
                     handleConfig={handleConfig}
                     assemblyPartKey="door_lower"
                  />
                  {/* Repisas Dinámicas en Puerta Inferior (Anti-Colisión) */}
                  {shelfElevations.filter(e => e < baseH).map((elev, sIdx) => (
                     <React.Fragment key={`oven-vent-low-${sIdx}`}>
                        {renderShelfWithJoints(legsHeight + elev, `oven-vent-low-${sIdx}`)}
                     </React.Fragment>
                  ))}
                  
                  {/* Base soporte horno con Rejilla de Ventilación Técnica Frontal */}
                  <Board position={[0, legsHeight + baseH, ventZ]} args={[innerW, thickness, ventDepth]} {...parseColor(cShelves, shelfMaterial)} assemblyPartKey="divider_oven_base" />
                  
                  {/* Rejilla de Ventilación Técnica Frontal en aluminio anodizado ranurado */}
                  <group position={[0, legsHeight + baseH - 1.8, frontZ - 0.8]}>
                     <mesh castShadow>
                        <boxGeometry args={[innerW, 3.6, 1.2]} />
                        <meshStandardMaterial color="#d4d4d8" metalness={0.9} roughness={0.18} />
                     </mesh>
                     {/* Ranuras oscuras de convección */}
                     {[-innerW * 0.35, -innerW * 0.18, 0, innerW * 0.18, innerW * 0.35].map((sx, sIdx) => (
                        <mesh key={`slot-${sIdx}`} position={[sx, 0, 0.65]}>
                           <boxGeometry args={[innerW * 0.12, 1.2, 0.2]} />
                           <meshStandardMaterial color="#09090b" roughness={0.9} />
                        </mesh>
                     ))}
                  </group>

                  {/* Horno empotrado */}
                  <group position={[0, ovenY, ventZ]}>
                     <BuiltInOven width={innerW + 1.4} height={ovenH - 0.6} depth={ventDepth - 2} />
                  </group>
                  
                  {/* Divisor horno/microondas con holgura de convección */}
                  <Board position={[0, legsHeight + baseH + ovenH, ventZ]} args={[innerW, thickness, ventDepth]} {...parseColor(cShelves, shelfMaterial)} assemblyPartKey="divider_oven_mid" />
                  
                  {/* Microondas empotrado */}
                  <group position={[0, microY, ventZ]}>
                     <BuiltInMicrowave width={innerW + 1.4} height={microH - 0.6} depth={ventDepth - 2} />
                  </group>
                  
                  {/* Techo del nicho torre con holgura de convección */}
                  <Board position={[0, legsHeight + topStart, ventZ]} args={[innerW, thickness, ventDepth]} {...parseColor(cShelves, shelfMaterial)} assemblyPartKey="divider_niche_top" />
                  
                  {topDoorH > 10 && (
                     <AnimatedDoor
                        position={[0, topY, frontZ]}
                        doorW={width - gap * 2}
                        doorH={topDoorH}
                        thickness={thickness}
                        isRightHinge={getDoorHinge('door-top', 'left')}
                        isUpper={true}
                        colorProps={parseColor(cDoors, doorMaterial, 'door-top')}
                        forceOpen={isElementOpen('door-top')}
                        globalPosition={[safePos[0], safePos[1] + topY, safePos[2] + frontZ]}
                        handleConfig={handleConfig}
                        assemblyPartKey="door_upper"
                     />
                  )}
                  {/* Repisas Dinámicas en Puerta Superior (Anti-Colisión) */}
                  {shelfElevations.filter(e => e > topStart).map((elev, sIdx) => (
                     <React.Fragment key={`oven-vent-up-${sIdx}`}>
                        {renderShelfWithJoints(legsHeight + elev, `oven-vent-up-${sIdx}`)}
                     </React.Fragment>
                  ))}
               </>
            );
         }

         if (effectiveVariant === 'tall_inner_drawers') {
            const doorW = width - gap * 2;
            const doorH = cabH - gap * 2;
            const doorY = legsHeight + gap + doorH / 2;
            
            // 4 gavetas interiores (gavetas inglesas)
            const drawerInnerH = 14;
            const innerDrawersCount = 4;
            const innerDepthMm = (depth - 1.5) * 10;
            const nominalLength = getNominalSlideLength(innerDepthMm) / 10;
            const drawerBoxLength = nominalLength;
            const drawerBoxZCenter = depth / 2 - drawerBoxLength / 2 - 3.5;
            const skw = innerW - 2.6;

            return (
               <>
                  {/* Puerta Exterior Única de Gran Altura con bisagras gran angular 165° */}
                  <AnimatedDoor
                     position={[0, doorY, frontZ]}
                     doorW={doorW}
                     doorH={doorH}
                     thickness={thickness}
                     isRightHinge={getDoorHinge('door-0', 'left')}
                     isUpper={false}
                     colorProps={parseColor(cDoors, doorMaterial, 'door-0')}
                     forceOpen={isElementOpen('door-0')}
                     globalPosition={[position[0], position[1] + doorY, position[2] + frontZ]}
                     handleConfig={handleConfig}
                     maxAngle={Math.PI * 0.5}
                     assemblyPartKey="door_0"
                  />

                  {/* 4 Gavetas Interiores Extraíbles con uñero ergonómico calado */}
                  {Array.from({ length: innerDrawersCount }).map((_, idx) => {
                     const yCenter = legsHeight + 86 - idx * 24;
                     const drawerKey = `drawer-${idx}`;
                     const isDoorOpen = isElementOpen('door-0');
                     const isOpenThis = isDoorOpen && isElementOpen(drawerKey);
                     
                     return (
                         <group key={`inner-drw-${idx}`} visible={isDoorOpen || assemblyHighlight.active}>
                           {/* Correderas telescópicas fijas a los costados al centro de la altura */}
                           <group position={[-innerW / 2 + 0.35, yCenter, drawerBoxZCenter]}>
                              <mesh castShadow>
                                 <boxGeometry args={[0.4, 3.8, nominalLength]} />
                                 <meshStandardMaterial color="#d8dde6" metalness={0.15} roughness={0.35} />
                              </mesh>
                              <mesh position={[0.15, 0, 0]}>
                                 <boxGeometry args={[0.12, 1.6, nominalLength - 2]} />
                                 <meshStandardMaterial color="#c5cbd3" metalness={0.2} roughness={0.4} />
                              </mesh>
                           </group>
                           <group position={[innerW / 2 - 0.35, yCenter, drawerBoxZCenter]}>
                              <mesh castShadow>
                                 <boxGeometry args={[0.4, 3.8, nominalLength]} />
                                 <meshStandardMaterial color="#d8dde6" metalness={0.15} roughness={0.35} />
                              </mesh>
                              <mesh position={[-0.15, 0, 0]}>
                                 <boxGeometry args={[0.12, 1.6, nominalLength - 2]} />
                                 <meshStandardMaterial color="#c5cbd3" metalness={0.2} roughness={0.4} />
                              </mesh>
                           </group>

                           <AnimatedDrawer 
                              openZOffset={drawerBoxLength - 2} 
                              forceOpen={isOpenThis}
                           >
                              {/* Frente Interior de Melamina con uñero ergonómico */}
                              <group position={[0, yCenter, frontZ - 3.5]}>
                                 <Board
                                    position={[0, 0, 0]}
                                    args={[skw, drawerInnerH, thickness]}
                                    {...parseColor(cDrawers, drawerFrontMaterial, `inner-${idx}`)}
                                    assemblyPartKey={`inner_drawer_${idx}_front`}
                                 />
                                 {/* Uñero ergonómico en el centro superior */}
                                 <mesh position={[0, drawerInnerH / 2 - 2, 0]}>
                                    <boxGeometry args={[14, 2.8, thickness + 0.3]} />
                                    <meshStandardMaterial color="#1e293b" roughness={0.7} />
                                 </mesh>
                              </group>

                              {/* Caja del Cajón Interior */}
                              <Board position={[-skw / 2 + thickness / 2, yCenter, drawerBoxZCenter]} args={[thickness, drawerInnerH - 2, drawerBoxLength]} {...parseColor(cInner, drawerInnerMaterial)} assemblyPartKey={`inner_drawer_${idx}_side_left`} />
                              <Board position={[skw / 2 - thickness / 2, yCenter, drawerBoxZCenter]} args={[thickness, drawerInnerH - 2, drawerBoxLength]} {...parseColor(cInner, drawerInnerMaterial)} assemblyPartKey={`inner_drawer_${idx}_side_right`} />
                              <Board position={[0, yCenter + 0.6, drawerBoxZCenter - drawerBoxLength / 2 + thickness / 2]} args={[skw - thickness * 2, drawerInnerH - 3.2, thickness]} {...parseColor(cInner, drawerInnerMaterial)} assemblyPartKey={`inner_drawer_${idx}_back`} />
                              <Board position={[0, yCenter - drawerInnerH / 2 + 1.35, drawerBoxZCenter]} args={[skw - thickness * 2, 0.3, drawerBoxLength - thickness * 2]} color="#dddddd" assemblyPartKey={`inner_drawer_${idx}_bottom`} />

                              {/* Uniones del Cajón Interior */}
                              <AssemblyJoint position={[-skw / 2 + thickness, yCenter + 0.6, drawerBoxZCenter - drawerBoxLength / 2 + thickness / 2]} length={drawerInnerH - 3.2} axis="y" pointing="right" thickness={thickness} useDrawerAssemblyType />
                              <AssemblyJoint position={[skw / 2 - thickness, yCenter + 0.6, drawerBoxZCenter - drawerBoxLength / 2 + thickness / 2]} length={drawerInnerH - 3.2} axis="y" pointing="left" thickness={thickness} useDrawerAssemblyType />
                              <AssemblyJoint position={[-skw / 2 + thickness, yCenter + 0.6, drawerBoxZCenter + drawerBoxLength / 2 - thickness / 2]} length={drawerInnerH - 3.2} axis="y" pointing="right" thickness={thickness} useDrawerAssemblyType />
                              <AssemblyJoint position={[skw / 2 - thickness, yCenter + 0.6, drawerBoxZCenter + drawerBoxLength / 2 - thickness / 2]} length={drawerInnerH - 3.2} axis="y" pointing="left" thickness={thickness} useDrawerAssemblyType />

                              {/* Rieles Telescópicos Móviles */}
                              <group position={[-skw / 2 - 0.35, yCenter, drawerBoxZCenter]}>
                                 <mesh castShadow>
                                    <boxGeometry args={[0.35, 2.8, drawerBoxLength]} />
                                    <meshStandardMaterial color="#e2e8f0" metalness={0.15} roughness={0.35} />
                                 </mesh>
                              </group>
                              <group position={[skw / 2 + 0.35, yCenter, drawerBoxZCenter]}>
                                 <mesh castShadow>
                                    <boxGeometry args={[0.35, 2.8, drawerBoxLength]} />
                                    <meshStandardMaterial color="#e2e8f0" metalness={0.15} roughness={0.35} />
                                 </mesh>
                              </group>
                           </AnimatedDrawer>
                        </group>
                     );
                  })}

                  {/* Repisas Superiores Despensa (adaptativas y proporcionales al alto útil sobre las gavetas) */}
                  {(() => {
                     const upperZoneBottom = 86 + drawerInnerH / 2 + 2;
                     const upperZoneTop = cabH - thickness;
                     const upperUsableH = upperZoneTop - upperZoneBottom;
                     const minCompartmentClear = 20;
                     let upperShelfCount = 0;
                     for (let n = 3; n >= 1; n--) {
                        if ((upperUsableH - n * thickness) / (n + 1) >= minCompartmentClear) {
                           upperShelfCount = n;
                           break;
                        }
                     }
                     if (upperShelfCount <= 0) return null;
                     const step = upperUsableH / (upperShelfCount + 1);
                     return Array.from({ length: upperShelfCount }).map((_, sIdx) => {
                        const yPos = legsHeight + upperZoneBottom + (sIdx + 1) * step;
                        return (
                           <React.Fragment key={`tid_s${sIdx + 1}`}>
                              {renderShelfWithJoints(yPos, `tid_s${sIdx + 1}`)}
                           </React.Fragment>
                        );
                     });
                  })()}
               </>
            );
         }

         if (effectiveVariant === 'wall_open' || (type === 'wall' && (effectiveVariant === 'open' || !effectiveVariant))) {
            return (
               <>
                  {renderShelfWithJoints(legsHeight + cabH * 0.33, 'wo1')}
                  {renderShelfWithJoints(legsHeight + cabH * 0.66, 'wo2')}
               </>
            );
         }

         if (type === 'closet' || effectiveVariant?.startsWith('closet_')) {
            const isClosetDoors = Boolean(hasDoors || effectiveVariant === 'closet_2_doors' || effectiveVariant === 'closet_inner_drawers');
            const effDrawersCount = drawersCount !== undefined 
               ? drawersCount 
               : (effectiveVariant === 'closet_drawers' ? 4 : (effectiveVariant === 'closet_mixed' || effectiveVariant === 'closet_inner_drawers' ? 3 : (effectiveVariant === 'closet_2_doors' ? 2 : 0)));
            const isInnerDrw = Boolean(innerDrawers || effectiveVariant === 'closet_inner_drawers' || (isClosetDoors && effDrawersCount > 0));
            const effShelvesCount = shelvesCount !== undefined 
               ? shelvesCount 
               : (effectiveVariant === 'closet_shelves' ? 5 : (effectiveVariant === 'closet_walkin' ? 3 : (effectiveVariant === 'closet_mixed' ? 2 : 1)));
            const hasHangerActive = hasHanger !== undefined ? hasHanger : (effectiveVariant !== 'closet_shelves');

            const hasMaletero = effShelvesCount >= 1;
            const maleteroY = legsHeight + cabH - 35;
            const drawerH = 22;
            const drawersTotalH = effDrawersCount > 0 ? effDrawersCount * drawerH : 0;
            const drawerTopY = legsHeight + drawersTotalH;

            // Barra de colgar
            const rodY = hasMaletero ? maleteroY - 6 : (legsHeight + cabH - 15);
            const rodZ = 0;

            const innerDepthMm = (depth - 1.5) * 10;
            const nominalLength = getNominalSlideLength(innerDepthMm) / 10;
            const drawerBoxLength = nominalLength;

            // Pilastras y laterales interiores para cajones ocultos tras puertas
            const spacerGap = isInnerDrw ? 3.5 : 0; // Regleta de separación de bisagras (35 mm)
            const innerWallThickness = isInnerDrw ? thickness : 0;
            const totalSideReduction = spacerGap + innerWallThickness;
            const freeInnerW = isInnerDrw ? (innerW - totalSideReduction * 2) : innerW;
            const skw = freeInnerW - 2.6; // ancho exterior de la caja del cajón
            const frontWidth = isInnerDrw ? (freeInnerW - 0.4) : (width - gap * 2);
            const frontHeight = isInnerDrw ? (drawerH - 5.0) : (drawerH - gap * 2);

            const internalClearanceZ = isInnerDrw ? (thickness + 1.5) : 0;
            const drawerBoxZCenter = isInnerDrw ? (depth / 2 - internalClearanceZ - thickness - drawerBoxLength / 2) : (depth / 2 - drawerBoxLength / 2);

            const isAnyDoorOpen = isElementOpen('door-0') || isElementOpen('door-1') || isElementOpen('door-left') || isElementOpen('door-right');

            // Puertas batientes
            const doorW = width > 50 ? (width - gap * 3) / 2 : (width - gap * 2);
            const doorH = cabH - gap * 2;
            const doorY = legsHeight + gap + doorH / 2;

            return (
               <>
                  {/* Puertas si están activadas */}
                  {isClosetDoors && (
                     width > 50 ? (
                        <>
                           <AnimatedDoor
                              position={[-width / 4 + gap / 2, doorY, frontZ]}
                              doorW={doorW}
                              doorH={doorH}
                              thickness={thickness}
                              isRightHinge={false}
                              isUpper={false}
                              colorProps={parseColor(cDoors, doorMaterial, 'door-left')}
                              forceOpen={isElementOpen('door-left') || isElementOpen('door-0')}
                              globalPosition={[safePos[0] - width / 4, safePos[1] + doorY, safePos[2] + frontZ]}
                              handleConfig={handleConfig}
                              onClickAction={() => setOpenElement(id, 'door-0', !isElementOpen('door-0'))}
                           />
                           <AnimatedDoor
                              position={[width / 4 - gap / 2, doorY, frontZ]}
                              doorW={doorW}
                              doorH={doorH}
                              thickness={thickness}
                              isRightHinge={true}
                              isUpper={false}
                              colorProps={parseColor(cDoors, doorMaterial, 'door-right')}
                              forceOpen={isElementOpen('door-right') || isElementOpen('door-1')}
                              globalPosition={[safePos[0] + width / 4, safePos[1] + doorY, safePos[2] + frontZ]}
                              handleConfig={handleConfig}
                              onClickAction={() => setOpenElement(id, 'door-1', !isElementOpen('door-1'))}
                           />
                        </>
                     ) : (
                        <AnimatedDoor
                           position={[0, doorY, frontZ]}
                           doorW={doorW}
                           doorH={doorH}
                           thickness={thickness}
                           isRightHinge={getDoorHinge('door-0', 'left')}
                           isUpper={false}
                           colorProps={parseColor(cDoors, doorMaterial, 'door-0')}
                           forceOpen={isElementOpen('door-0')}
                           globalPosition={[safePos[0], safePos[1] + doorY, safePos[2] + frontZ]}
                           handleConfig={handleConfig}
                           onClickAction={() => setOpenElement(id, 'door-0', !isElementOpen('door-0'))}
                        />
                     )
                  )}

                  {/* Maletero Superior */}
                  {hasMaletero && (
                     <group key="closet-maletero">
                        {renderShelfWithJoints(maleteroY, 'maletero')}
                        {useStore.getState().showDecorations && (
                           <ClosetStorageBox position={[0, maleteroY + thickness / 2, 0]} width={innerW} depth={depth - 4} />
                        )}
                     </group>
                  )}

                  {/* Barra Ovalada Cromada y Perchas con Ropa */}
                  {hasHangerActive && (
                     <group key="closet-rod">
                        {/* Bridas / Soportes laterales de aluminio cromado */}
                        <mesh position={[-innerW / 2 + 0.35, rodY, rodZ]} rotation={[0, 0, Math.PI / 2]}>
                           <cylinderGeometry args={[1.6, 1.6, 0.7, 16]} />
                           <meshStandardMaterial color="#cbd5e1" metalness={0.9} roughness={0.15} />
                        </mesh>
                        <mesh position={[innerW / 2 - 0.35, rodY, rodZ]} rotation={[0, 0, Math.PI / 2]}>
                           <cylinderGeometry args={[1.6, 1.6, 0.7, 16]} />
                           <meshStandardMaterial color="#cbd5e1" metalness={0.9} roughness={0.15} />
                        </mesh>
                        {/* Tubo ovalado cromado continuo */}
                        <mesh position={[0, rodY, rodZ]} rotation={[0, 0, Math.PI / 2]} castShadow>
                           <cylinderGeometry args={[0.8, 0.8, innerW - 1.4, 16]} />
                           <meshStandardMaterial color="#f1f5f9" metalness={0.95} roughness={0.12} />
                        </mesh>
                        {/* Ropa colgada en perchas cuando las decoraciones están activas */}
                        {useStore.getState().showDecorations && (() => {
                           const hangerColors = ['#fde047', '#fca5a5', '#ea580c', '#3b82f6', '#93c5fd', '#f8fafc', '#e2e8f0', '#1e3a8a', '#d1d5db', '#fcd34d'];
                           const marginLateral = 6.0; // Margen de seguridad estricto contra el lateral interior
                           const safeSpan = Math.max(0, innerW - marginLateral * 2);

                           // Altura disponible estricta
                           let bottomLimitY = effDrawersCount > 0 ? drawerTopY : legsHeight;
                           const extraShelves = effShelvesCount > (hasMaletero ? 1 : 0) ? effShelvesCount - (hasMaletero ? 1 : 0) : 0;
                           if (extraShelves > 0) {
                              const yStart = effDrawersCount > 0 ? drawerTopY : legsHeight;
                              const yEnd = hasMaletero ? maleteroY : (legsHeight + cabH);
                              const step = (yEnd - yStart) / (extraShelves + 1);
                              const topInterShelfY = yStart + extraShelves * step;
                              bottomLimitY = Math.max(bottomLimitY, topInterShelfY);
                           }
                           const availableH = Math.max(30, rodY - bottomLimitY - 5);

                           if (safeSpan <= 1) {
                              return (
                                 <ClosetHangingClothes
                                    key="closet-hang-0"
                                    position={[0, rodY - 1.5, rodZ]}
                                    color={hangerColors[0]}
                                    maxW={innerW}
                                    availableH={availableH}
                                    maxD={depth}
                                    index={0}
                                 />
                              );
                           }

                           const idealSpacing = 7;
                           const count = Math.max(2, Math.min(9, Math.floor(safeSpan / idealSpacing) + 1));
                           const step = safeSpan / (count - 1);
                           const startX = -safeSpan / 2;

                           return Array.from({ length: count }).map((_, cIdx) => (
                              <ClosetHangingClothes
                                 key={`closet-hang-${cIdx}`}
                                 position={[startX + cIdx * step, rodY - 1.5, rodZ]}
                                 color={hangerColors[cIdx % hangerColors.length]}
                                 maxW={innerW}
                                 availableH={availableH}
                                 maxD={depth}
                                 index={cIdx}
                              />
                           ));
                        })()}
                     </group>
                  )}

                  {/* Cajonera (Drawers) */}
                  {effDrawersCount > 0 && (
                     <group key="closet-drawers">
                        {/* Tapa estructural divisoria sobre la cajonera */}
                        {renderShelfWithJoints(drawerTopY, 'drawer-top-cover')}

                        {/* Estructura fija de cajonera interior (Laterales interiores y regletas de separación de bisagra) */}
                        {isInnerDrw && (
                           <group key="closet-inner-structure">
                              {/* Lateral Interior Izquierdo */}
                              <Board 
                                 position={[-innerW / 2 + spacerGap + thickness / 2, legsHeight + drawersTotalH / 2, drawerBoxZCenter]} 
                                 args={[thickness, drawersTotalH, drawerBoxLength]} 
                                 {...parseColor(cStructure, structureMaterial)} 
                              />
                              {/* Pilastra / Regleta Frontal Izquierda */}
                              <Board 
                                 position={[-innerW / 2 + spacerGap / 2, legsHeight + drawersTotalH / 2, depth / 2 - internalClearanceZ - thickness / 2]} 
                                 args={[spacerGap, drawersTotalH, thickness]} 
                                 {...parseColor(cStructure, structureMaterial)} 
                              />
                              {/* Lateral Interior Derecho */}
                              <Board 
                                 position={[innerW / 2 - spacerGap - thickness / 2, legsHeight + drawersTotalH / 2, drawerBoxZCenter]} 
                                 args={[thickness, drawersTotalH, drawerBoxLength]} 
                                 {...parseColor(cStructure, structureMaterial)} 
                              />
                              {/* Pilastra / Regleta Frontal Derecha */}
                              <Board 
                                 position={[innerW / 2 - spacerGap / 2, legsHeight + drawersTotalH / 2, depth / 2 - internalClearanceZ - thickness / 2]} 
                                 args={[spacerGap, drawersTotalH, thickness]} 
                                 {...parseColor(cStructure, structureMaterial)} 
                              />
                           </group>
                        )}

                        {/* Cada cajón */}
                        {Array.from({ length: effDrawersCount }).map((_, dIdx) => {
                           const yCenter = legsHeight + gap + (effDrawersCount - 1 - dIdx) * drawerH + drawerH / 2;
                           const drawerBaseY = legsHeight + (effDrawersCount - 1 - dIdx) * drawerH;
                           const yPosFront = isInnerDrw ? (drawerBaseY + 0.3 + frontHeight / 2) : yCenter;
                           const drawerFrontZ = isInnerDrw ? (depth / 2 - internalClearanceZ - thickness / 2) : frontZ;
                           const slideFixXLeft = isInnerDrw ? (-freeInnerW / 2 + 0.35) : (-innerW / 2 + 0.35);
                           const slideFixXRight = isInnerDrw ? (freeInnerW / 2 - 0.35) : (innerW / 2 - 0.35);

                           const boxH = isInnerDrw ? 13 : (drawerH - 5);
                           const yBoxBase = drawerBaseY + (isInnerDrw ? 0.8 : (thickness + 0.5));
                           const yBoxCenter = isInnerDrw ? (yBoxBase + boxH / 2) : yCenter;

                           const drawerKey = `drawer-${dIdx}`;
                           const isDoorBlocked = isClosetDoors && !isAnyDoorOpen;
                           const isOpenThis = !isDoorBlocked && isElementOpen(drawerKey);

                           return (
                              <group key={`closet-drw-${dIdx}`}>
                                 {/* Correderas telescópicas en laterales */}
                                 <group position={[slideFixXLeft, yBoxCenter, drawerBoxZCenter]}>
                                    <mesh castShadow>
                                       <boxGeometry args={[0.4, 4.5, nominalLength]} />
                                       <meshStandardMaterial color="#d8dde6" metalness={0.15} roughness={0.35} />
                                    </mesh>
                                 </group>
                                 <group position={[slideFixXRight, yBoxCenter, drawerBoxZCenter]}>
                                    <mesh castShadow>
                                       <boxGeometry args={[0.4, 4.5, nominalLength]} />
                                       <meshStandardMaterial color="#d8dde6" metalness={0.15} roughness={0.35} />
                                    </mesh>
                                 </group>

                                 <AnimatedDrawer
                                    openZOffset={drawerBoxLength - 4}
                                    forceOpen={isOpenThis}
                                    onClickAction={() => setOpenElement(id, drawerKey, !isOpenThis)}
                                 >
                                    {/* Frente de Cajón */}
                                    <group position={[0, yPosFront, drawerFrontZ]}>
                                       <Board
                                          position={[0, 0, 0]}
                                          args={[frontWidth, frontHeight, thickness]}
                                          {...parseColor(cDrawers, drawerFrontMaterial, `closet-df-${dIdx}`)}
                                          isFrontPanel={true}
                                       />
                                       {/* Sin tirador si es interior (apertura tipo uñero por holgura superior libre de 50mm) */}
                                       {!isInnerDrw && showHandle && (
                                          <group position={[0, 0, thickness]}>
                                             <KitchenHandle3D config={handleConfig} orientation="horizontal" isDoor={false} thickness={thickness} />
                                          </group>
                                       )}
                                    </group>

                                    {/* Caja interior del cajón (adosada estrictamente detrás del frente) */}
                                    <Board position={[-skw / 2 + thickness / 2, yBoxCenter, drawerBoxZCenter]} args={[thickness, boxH, drawerBoxLength]} {...parseColor(cInner, drawerInnerMaterial)} />
                                    <Board position={[skw / 2 - thickness / 2, yBoxCenter, drawerBoxZCenter]} args={[thickness, boxH, drawerBoxLength]} {...parseColor(cInner, drawerInnerMaterial)} />
                                    <Board position={[0, yBoxCenter, drawerBoxZCenter - drawerBoxLength / 2 + thickness / 2]} args={[skw - thickness * 2, boxH, thickness]} {...parseColor(cInner, drawerInnerMaterial)} />
                                    <Board position={[0, yBoxCenter, drawerBoxZCenter + drawerBoxLength / 2 - thickness / 2]} args={[skw - thickness * 2, boxH, thickness]} {...parseColor(cInner, drawerInnerMaterial)} />
                                    {/* Uniones del Cajón de Clóset */}
                                    <AssemblyJoint position={[-skw / 2 + thickness, yBoxCenter, drawerBoxZCenter - drawerBoxLength / 2 + thickness / 2]} length={boxH} axis="y" pointing="right" thickness={thickness} useDrawerAssemblyType />
                                    <AssemblyJoint position={[skw / 2 - thickness, yBoxCenter, drawerBoxZCenter - drawerBoxLength / 2 + thickness / 2]} length={boxH} axis="y" pointing="left" thickness={thickness} useDrawerAssemblyType />
                                    <AssemblyJoint position={[-skw / 2 + thickness, yBoxCenter, drawerBoxZCenter + drawerBoxLength / 2 - thickness / 2]} length={boxH} axis="y" pointing="right" thickness={thickness} useDrawerAssemblyType />
                                    <AssemblyJoint position={[skw / 2 - thickness, yBoxCenter, drawerBoxZCenter + drawerBoxLength / 2 - thickness / 2]} length={boxH} axis="y" pointing="left" thickness={thickness} useDrawerAssemblyType />
                                    {/* Fondo del cajón */}
                                    {(() => {
                                       const botSpecs = getDrawerBottomSpecs(width, cInner, drawerInnerMaterial, thickness, drawerBottomMaterial);
                                       const botThick = botSpecs.thicknessCm;
                                       const botY = yBoxBase + (botSpecs.isDurolac ? 0.15 : thickness / 2);
                                       const botProps = botSpecs.isDurolac ? { color: '#ffffff' } : parseColor(cInner, drawerInnerMaterial);
                                       return (
                                          <Board position={[0, botY, drawerBoxZCenter]} args={[skw - thickness * 2, botThick, drawerBoxLength - thickness * 2]} {...botProps} />
                                       );
                                    })()}
                                 </AnimatedDrawer>
                              </group>
                           );
                        })}
                     </group>
                  )}

                  {/* Repisas intermedias si no hay barra o si es módulo lencero / organizador */}
                  {effShelvesCount > (hasMaletero ? 1 : 0) && (() => {
                     const extraShelves = effShelvesCount - (hasMaletero ? 1 : 0);
                     const yStart = effDrawersCount > 0 ? drawerTopY : legsHeight;
                     const yEnd = hasMaletero ? maleteroY : (legsHeight + cabH);
                     const step = (yEnd - yStart) / (extraShelves + 1);
                     return Array.from({ length: extraShelves }).map((_, sIdx) => {
                        const shelfY = yStart + (sIdx + 1) * step;
                        return (
                           <group key={`closet-shelf-${sIdx}`}>
                              {renderShelfWithJoints(shelfY, `c-shelf-${sIdx}`)}
                              {useStore.getState().showDecorations && (
                                 sIdx === 0 && !effDrawersCount ? (
                                    <ClosetShoePair position={[0, shelfY + thickness / 2, 0]} />
                                 ) : (
                                    <ClosetFoldedClothes position={[0, shelfY + thickness / 2, 0]} width={innerW} depth={depth - 4} />
                                 )
                              )}
                           </group>
                        );
                     });
                  })()}
               </>
            );
         }
         return null;
      };

      return (
         <group position={[0, -height/2, 0]}>
            {effectiveVariant === 'corner_l' || effectiveVariant === 'base_corner_l' ? (
               (() => {
                  const rawLeftD = Number(cornerLeftDepth) > 0 ? Number(cornerLeftDepth) : 60;
                  const rawRightD = Number(cornerRightDepth) > 0 ? Number(cornerRightDepth) : 60;
                  const effLeftD = Math.max(25, Math.min(rawLeftD, width - 15));
                  const effRightD = Math.max(25, Math.min(rawRightD, depth - 15));
                  const leftBodyD = effLeftD - thickness;
                  const rightBodyD = effRightD - thickness;
                  const innerCarcassX = -width / 2 + leftBodyD;
                  const innerCarcassZ = -depth / 2 + rightBodyD;

                  const legInset = 5.5;
                  const legInnerX = Math.max(-width / 2 + legInset + 4, innerCarcassX - legInset);
                  const legInnerZ = Math.max(-depth / 2 + legInset + 4, innerCarcassZ - legInset);

                  // Piso en L interior (2 tableros sin traslape entre sí ni con traseras/laterales)
                  const bot1W = Math.max(5, innerCarcassX - (-width / 2 + thickness));
                  const bot1X = (-width / 2 + thickness + innerCarcassX) / 2;
                  const bot1D = Math.max(5, depth - thickness * 2);

                  const bot2W = Math.max(5, (width / 2 - thickness) - innerCarcassX);
                  const bot2X = (innerCarcassX + (width / 2 - thickness)) / 2;
                  const bot2D = Math.max(5, innerCarcassZ - (-depth / 2 + thickness));
                  const bot2Z = (-depth / 2 + thickness + innerCarcassZ) / 2;

                  // Laterales de empalme exacto a muebles contiguos (enrasados al casco descontando puerta)
                  const rightSideD = Math.max(5, rightBodyD - thickness);
                  const rightSideZ = (-depth / 2 + thickness + innerCarcassZ) / 2;
                  const leftFrontSideW = Math.max(5, leftBodyD - thickness);
                  const leftFrontSideX = (-width / 2 + thickness + innerCarcassX) / 2;

                  // Amarres superiores en L (10 cm ancho; 15 cm en barra superior del eje cuando hay rotonda, retranqueados 2.8 cm si Gola está activo, cero cruces ni solapes)
                  const golaSetback = isGolaActive ? 2.8 : 0;
                  const railW = Math.max(4, Math.min(10, leftBodyD - thickness - golaSetback - 2, rightBodyD - thickness - golaSetback - 2));
                  const hasCornerCarousel =
                     type === 'base' &&
                     (hasCabinetAccessory({ accessories }, 'dph_corner_carousel_270') ||
                        (Array.isArray(accessories) && accessories.some((accId) => accId.includes('carousel') || accId.includes('rotonda'))));
                  const frontRightRailW = hasCornerCarousel
                     ? Math.max(railW, Math.min(15, rightBodyD - thickness - golaSetback - railW - 2))
                     : railW;
                  const rearBackRailLen = Math.max(5, width - thickness * 2);
                  const rearLeftRailStartZ = -depth / 2 + thickness + railW;
                  const rearLeftRailEndZ = depth / 2 - thickness;
                  const rearLeftRailLen = Math.max(5, rearLeftRailEndZ - rearLeftRailStartZ);

                  const frontRightRailZ = innerCarcassZ - golaSetback;
                  const frontLeftRailX = innerCarcassX - golaSetback;

                  const frontRightRailStartX = -width / 2 + thickness + railW;
                  const frontRightRailEndX = width / 2 - thickness;
                  const frontRightRailLen = Math.max(5, frontRightRailEndX - frontRightRailStartX);

                  const frontLeftRailStartZ = frontRightRailZ;
                  const frontLeftRailEndZ = depth / 2 - thickness;
                  const frontLeftRailLen = Math.max(5, frontLeftRailEndZ - frontLeftRailStartZ);

                  return (
                     <>
                        {/* 6 Patas niveladoras dinámicas bajo los vértices reales de la L */}
                        <mesh position={[-width / 2 + legInset, legsHeight / 2, -depth / 2 + legInset]} castShadow>
                           <cylinderGeometry args={[1.5, 1.5, legsHeight]} />
                           <meshStandardMaterial color="#111" roughness={0.8} />
                        </mesh>
                        <mesh position={[width / 2 - legInset, legsHeight / 2, -depth / 2 + legInset]} castShadow>
                           <cylinderGeometry args={[1.5, 1.5, legsHeight]} />
                           <meshStandardMaterial color="#111" roughness={0.8} />
                        </mesh>
                        <mesh position={[-width / 2 + legInset, legsHeight / 2, depth / 2 - legInset]} castShadow>
                           <cylinderGeometry args={[1.5, 1.5, legsHeight]} />
                           <meshStandardMaterial color="#111" roughness={0.8} />
                        </mesh>
                        <mesh position={[width / 2 - legInset, legsHeight / 2, legInnerZ]} castShadow>
                           <cylinderGeometry args={[1.5, 1.5, legsHeight]} />
                           <meshStandardMaterial color="#111" roughness={0.8} />
                        </mesh>
                        <mesh position={[legInnerX, legsHeight / 2, depth / 2 - legInset]} castShadow>
                           <cylinderGeometry args={[1.5, 1.5, legsHeight]} />
                           <meshStandardMaterial color="#111" roughness={0.8} />
                        </mesh>
                        <mesh position={[legInnerX, legsHeight / 2, legInnerZ]} castShadow>
                           <cylinderGeometry args={[1.5, 1.5, legsHeight]} />
                           <meshStandardMaterial color="#111" roughness={0.8} />
                        </mesh>

                        {/* Piso en L formado por dos tableros sin traslape */}
                        <Board position={[bot1X, legsHeight + thickness / 2, 0]} args={[bot1W, thickness, bot1D]} {...parseColor(cStructure, structureMaterial, 'bottom')} />
                        <Board position={[bot2X, legsHeight + thickness / 2, bot2Z]} args={[bot2W, thickness, bot2D]} {...parseColor(cStructure, structureMaterial, 'bottom')} />

                        {/* Trasera posterior (muro fondo -Z) */}
                        <Board position={[0, legsHeight + cabH / 2, -depth / 2 + thickness / 2]} args={[width, cabH, thickness]} {...parseColor(cBack, backMaterial, 'back')} />
                        {/* Trasera lateral izquierda (muro perpendicular -X) */}
                        <Board position={[-width / 2 + thickness / 2, legsHeight + cabH / 2, thickness / 2]} args={[thickness, cabH, depth - thickness]} {...parseColor(cBack, backMaterial, 'back')} />

                        {/* Lateral derecho (empalme a mueble contiguo en +X con profundidad effRightD, con destaje CNC si Gola está activo) */}
                        {isGolaActive ? (
                           <NotchedLateralBoard
                              position={[width / 2 - thickness / 2, legsHeight + cabH / 2, rightSideZ]}
                              thickness={thickness}
                              cabH={cabH}
                              bodyDepth={rightSideD}
                              notchDepth={2.8}
                              notchHeight={5.6}
                              colorProps={parseColor(cStructure, structureMaterial, 'right')}
                              assemblyPartKey="lateral_right"
                           />
                        ) : (
                           <Board position={[width / 2 - thickness / 2, legsHeight + cabH / 2, rightSideZ]} args={[thickness, cabH, rightSideD]} {...parseColor(cStructure, structureMaterial, 'right')} />
                        )}
                        {/* Lateral frontal izquierdo (empalme a mueble contiguo en +Z con profundidad effLeftD, con destaje CNC si Gola está activo) */}
                        {isGolaActive ? (
                           <group position={[leftFrontSideX, legsHeight + cabH / 2, depth / 2 - thickness / 2]} rotation={[0, Math.PI / 2, 0]}>
                              <NotchedLateralBoard
                                 position={[0, 0, 0]}
                                 thickness={thickness}
                                 cabH={cabH}
                                 bodyDepth={leftFrontSideW}
                                 notchDepth={2.8}
                                 notchHeight={5.6}
                                 colorProps={parseColor(cStructure, structureMaterial, 'left')}
                                 assemblyPartKey="lateral_left"
                              />
                           </group>
                        ) : (
                           <Board position={[leftFrontSideX, legsHeight + cabH / 2, depth / 2 - thickness / 2]} args={[leftFrontSideW, cabH, thickness]} {...parseColor(cStructure, structureMaterial, 'left')} />
                        )}

                        {/* Amarres superiores estructurales en L (sin cruces ni traslapes) */}
                        <Board position={[0, height - thickness / 2, -depth / 2 + thickness + railW / 2]} args={[rearBackRailLen, thickness, railW]} {...parseColor(cStructure, structureMaterial, 'top')} />
                        <Board position={[-width / 2 + thickness + railW / 2, height - thickness / 2, (rearLeftRailStartZ + rearLeftRailEndZ) / 2]} args={[railW, thickness, rearLeftRailLen]} {...parseColor(cStructure, structureMaterial, 'top')} />
                        <Board position={[(frontRightRailStartX + frontRightRailEndX) / 2, height - thickness / 2, frontRightRailZ - frontRightRailW / 2]} args={[frontRightRailLen, thickness, frontRightRailW]} {...parseColor(cStructure, structureMaterial, 'top')} />
                        <Board position={[frontLeftRailX - railW / 2, height - thickness / 2, (frontLeftRailStartZ + frontLeftRailEndZ) / 2]} args={[railW, thickness, frontLeftRailLen]} {...parseColor(cStructure, structureMaterial, 'top')} />

                        {renderFronts()}
                        {renderCoverPanels()}
                     </>
                  );
               })()
            ) : (
               <>
            {isBaseOrTall && (
               <>
                  {effectiveVariant === 'tall_terminal_shelves' ? (
                     (() => {
                        // Patas calibradas para Torre Terminal Repisas Abiertas:
                        // En este módulo ortogonal, el frente hacia la cocina es +X (alineado a puerta).
                        // Se aplican retranqueos calibrados (6.8cm en frente/trasera y 4.5cm en laterales)
                        // para que queden perfectamente alineadas detrás de la línea del zócalo sin sobresalir.
                        const xFront = width / 2 - 6.8;
                        const xRear = -width / 2 + 6.8;
                        const zOuter = depth / 2 - 4.5;
                        const zInner = -depth / 2 + 4.5;
                        return (
                           <>
                              {/* Patas delanteras (alineadas detrás del zócalo frontal) */}
                              <mesh position={[xFront, legsHeight / 2, zOuter]} castShadow>
                                 <cylinderGeometry args={[1.5, 1.5, legsHeight]} />
                                 <meshStandardMaterial color="#111" roughness={0.8} />
                              </mesh>
                              <mesh position={[xFront, legsHeight / 2, zInner]} castShadow>
                                 <cylinderGeometry args={[1.5, 1.5, legsHeight]} />
                                 <meshStandardMaterial color="#111" roughness={0.8} />
                              </mesh>

                              {/* Patas traseras */}
                              <mesh position={[xRear, legsHeight / 2, zOuter]} castShadow>
                                 <cylinderGeometry args={[1.5, 1.5, legsHeight]} />
                                 <meshStandardMaterial color="#111" roughness={0.8} />
                              </mesh>
                              <mesh position={[xRear, legsHeight / 2, zInner]} castShadow>
                                 <cylinderGeometry args={[1.5, 1.5, legsHeight]} />
                                 <meshStandardMaterial color="#111" roughness={0.8} />
                              </mesh>

                              {/* Pata central si el ancho excede 60cm */}
                              {width > 60 && (
                                 <mesh position={[0, legsHeight / 2, 0]} castShadow>
                                    <cylinderGeometry args={[1.5, 1.5, legsHeight]} />
                                    <meshStandardMaterial color="#111" roughness={0.8} />
                                 </mesh>
                              )}
                           </>
                        );
                     })()
                  ) : (
                     <>
                        <mesh position={[-width/2 + 3, legsHeight/2, depth/2 - 5]} castShadow>
                           <cylinderGeometry args={[1.5, 1.5, legsHeight]} />
                           <meshStandardMaterial color="#111" roughness={0.8} />
                        </mesh>
                        <mesh position={[width/2 - 3, legsHeight/2, depth/2 - 5]} castShadow>
                           <cylinderGeometry args={[1.5, 1.5, legsHeight]} />
                           <meshStandardMaterial color="#111" roughness={0.8} />
                        </mesh>
                        <mesh position={[-width/2 + 3, legsHeight/2, -depth/2 + 5]} castShadow>
                           <cylinderGeometry args={[1.5, 1.5, legsHeight]} />
                           <meshStandardMaterial color="#111" roughness={0.8} />
                        </mesh>
                        <mesh position={[width/2 - 3, legsHeight/2, -depth/2 + 5]} castShadow>
                           <cylinderGeometry args={[1.5, 1.5, legsHeight]} />
                           <meshStandardMaterial color="#111" roughness={0.8} />
                        </mesh>
                        {/* Pata central si el ancho es mayor a 60cm */}
                        {width > 60 && (
                           <mesh position={[0, legsHeight/2, 0]} castShadow>
                              <cylinderGeometry args={[1.5, 1.5, legsHeight]} />
                              <meshStandardMaterial color="#111" roughness={0.8} />
                           </mesh>
                        )}
                     </>
                  )}
               </>
            )}
            
            {/* Renderizado de Laterales con Rebaje CNC para paso continuo de Riel Gola */}
            {(() => {
               const isWineRack = variant?.includes('wine_rack') || variant === 'base_wine_rack' || variant === 'wall_wine_rack' || variant === 'tall_wine_rack' || variant === 'island_wine_rack';
               const renderLateral = (isLeft: boolean) => {
                  const xPos = isLeft ? -width/2 + thickness/2 : width/2 - thickness/2;
                  const key = isLeft ? 'left' : 'right';

                  // Opción A: Botellero con laterales continuos hasta cubierta a plomo con puertas/cajones contiguos (Z = +depth/2)
                  // Los rieles Gola de los módulos adyacentes topan directamente en las caras exteriores de estos laterales
                  if (isWineRack) {
                     return (
                        <Board 
                           key={`lat-${key}`}
                           position={[xPos, legsHeight + cabH/2, 0]} 
                           args={[thickness, cabH, depth]} 
                           {...parseColor(cStructure, structureMaterial, key)} 
                           assemblyPartKey={`lateral_${key}`}
                        />
                     );
                  }

                  // Si es Clóset: los laterales llegan directamente al suelo (y=0 a y=height)
                  if (isCloset) {
                     return (
                        <Board 
                           key={`lat-${key}`}
                           position={[xPos, height / 2, 0]} 
                           args={[thickness, height, depth]} 
                           {...parseColor(cStructure, structureMaterial, key)} 
                           assemblyPartKey={`lateral_${key}`}
                        />
                     );
                  }

                  const isCornerBlind = effectiveVariant?.startsWith('corner_blind') || effectiveVariant === 'corner_blind';
                  const isBlindSide = isCornerBlind && (
                     (effectiveVariant !== 'corner_blind_left' && key === 'right') ||
                     (effectiveVariant === 'corner_blind_left' && key === 'left')
                  );

                  if (isGolaActive && !isBlindSide) {
                     const golaRegruesoDeduct = Math.max(0, rawRegruesoCm - 3.5);
                     let midNotchCenterYFromBottom: number | undefined = undefined;
                     if (effectiveVariant === '1_door_1_drawer') {
                        const availH = Math.max(20, cabH - 3.5 - 4.0 - gap * 5 - golaRegruesoDeduct);
                        const drawerH = availH / 4;
                        const yTopFrontFromBottom = cabH - 3.5 - gap - golaRegruesoDeduct;
                        midNotchCenterYFromBottom = yTopFrontFromBottom - drawerH - gap - 2.0;
                     } else if (effectiveVariant === '4_drawers') {
                        const availH = Math.max(20, cabH - 3.5 - 4.0 - gap * 5 - golaRegruesoDeduct);
                        const drawerH = availH / 4;
                        midNotchCenterYFromBottom = gap + (drawerH + gap) * 2 + 2.0;
                     } else if (effectiveVariant === '2_pot_drawers' || effectiveVariant === 'sink_u_drawer') {
                        const availH = Math.max(20, cabH - 3.5 - 4.0 - gap * 3 - golaRegruesoDeduct);
                        const drawerH = availH / 2;
                        midNotchCenterYFromBottom = gap + drawerH + 2.0;
                     } else if (
                        effectiveVariant === '2_drawers_1_pot' ||
                        effectiveVariant === 'base_cooktop_3_drawers' ||
                        effectiveVariant === 'cooktop_3_drawers' ||
                        effectiveVariant === '3_drawers_veggie' ||
                        effectiveVariant === 'base_3_drawers_veggie'
                     ) {
                        const availH = Math.max(20, cabH - 3.5 - 4.0 - gap * 4 - golaRegruesoDeduct);
                        const lowerH = effectiveVariant.includes('veggie')
                           ? Math.round(availH * 0.43 * 10) / 10
                           : availH * 0.5;
                        midNotchCenterYFromBottom = gap + lowerH + 2.0;
                     }

                     return (
                        <NotchedLateralBoard 
                           key={`lat-${key}`}
                           position={[xPos, legsHeight + cabH/2, bodyCenterZ]} 
                           thickness={thickness}
                           cabH={cabH}
                           bodyDepth={bodyDepth}
                           notchDepth={2.8}
                           notchHeight={5.6}
                           midNotchCenterYFromBottom={midNotchCenterYFromBottom}
                           midNotchDepth={2.0}
                           midNotchHeight={5.0}
                           colorProps={parseColor(cStructure, structureMaterial, key)}
                           assemblyPartKey={`lateral_${key}`}
                        />
                     );
                  }

                  // Si es despensa dividida con Gola activo globalmente: destaje intermedio pasante a cota baseH
                  if (isGolaGloballyActive && type === 'tall' && (effectiveVariant === 'tall_split_2_doors' || effectiveVariant === 'tall_oven_micro' || effectiveVariant === 'tall_oven_vent')) {
                     const adjacentBase = (leftNeighbor && (leftNeighbor.type === 'base' || leftNeighbor.type === 'island')) 
                        ? leftNeighbor 
                        : ((rightNeighbor && (rightNeighbor.type === 'base' || rightNeighbor.type === 'island')) 
                           ? rightNeighbor 
                           : cabinets.find((c) => (c.type === 'base' || c.type === 'island') && !c.variant?.startsWith('deco_')));
                     const baseH = (effectiveVariant === 'tall_oven_micro') ? 60 : (adjacentBase ? (adjacentBase.height - legsHeight) : 70);
                     return (
                        <NotchedLateralBoard 
                           key={`lat-${key}`}
                           position={[xPos, legsHeight + cabH/2, bodyCenterZ]} 
                           thickness={thickness}
                           cabH={cabH}
                           bodyDepth={bodyDepth}
                           notchDepth={2.8}
                           notchHeight={5.6}
                           notchYFromBottom={baseH}
                           colorProps={parseColor(cStructure, structureMaterial, key)}
                           assemblyPartKey={`lateral_${key}`}
                        />
                     );
                  }

                  // Lateral continuo completo al ras (cuando Gola no está activo)
                  return (
                     <Board 
                        key={`lat-${key}`}
                        position={[xPos, legsHeight + cabH/2, bodyCenterZ]} 
                        args={[thickness, cabH, bodyDepth]} 
                        {...parseColor(cStructure, structureMaterial, key)} 
                        assemblyPartKey={`lateral_${key}`}
                     />
                  );
               };

               return (
                  <>
                     {renderLateral(true)}
                     {renderLateral(false)}
                  </>
               );
            })()}
            {(() => {
               const isWineRack = variant?.includes('wine_rack') || variant === 'base_wine_rack' || variant === 'wall_wine_rack' || variant === 'tall_wine_rack' || variant === 'island_wine_rack';
               const botDepth = isWineRack ? depth : bodyDepth;
               const botZ = isWineRack ? 0 : bodyCenterZ;
               return (
                  <>
                     <Board position={[0, legsHeight + (effectiveVariant === 'wall_hood_new_flow' ? 17.6 : 0) + thickness/2, botZ]} args={[innerW, thickness, botDepth]} {...parseColor(cStructure, structureMaterial, 'bottom')} assemblyPartKey="bottom" />
                     {(effectiveVariant === 'tall_oven_vent' || (effectiveVariant === 'tall_oven_micro' && towerRearVentilation)) ? (
                        (() => {
                           const ventBaseH = effectiveVariant === 'tall_oven_micro' ? 60 : 70;
                           const ventTopStart = effectiveVariant === 'tall_oven_micro' ? 158 : 168;
                           return (
                              <>
                                 {/* Trasera despensa inferior (ranurada o melamina con minifix) */}
                                 <Board position={[0, legsHeight + (ventBaseH - thickness)/2, -depth/2 + thickness + realBackThicknessCm/2]} args={[innerW, ventBaseH - thickness, realBackThicknessCm]} {...parseColor(cBack, backMaterial === 'durolac' ? 'melamina' : backMaterial, 'back')} assemblyPartKey="back_lower" />
                                 {!isDurolacBack && resolvedBackThicknessMm >= 12 && (
                                    <BackPanelMinifixJoints
                                       widthCm={innerW}
                                       heightCm={ventBaseH - thickness}
                                       centerY={legsHeight + (ventBaseH - thickness) / 2}
                                       backPanelRearZ={-depth / 2 + thickness}
                                       backThicknessCm={realBackThicknessCm}
                                       carcassThicknessCm={thickness}
                                       includeBottomEdge={true}
                                       includeTopEdge={false}
                                    />
                                 )}
                                 {/* Trasera despensa superior (el tramo de hornos queda abierto para la chimenea de 50mm) */}
                                 {cabH > ventTopStart + 2 && (
                                    <>
                                       <Board position={[0, legsHeight + ventTopStart + (cabH - ventTopStart - thickness)/2, -depth/2 + thickness + realBackThicknessCm/2]} args={[innerW, Math.max(5, cabH - ventTopStart - thickness), realBackThicknessCm]} {...parseColor(cBack, backMaterial === 'durolac' ? 'melamina' : backMaterial, 'back')} assemblyPartKey="back_upper" />
                                       {!isDurolacBack && resolvedBackThicknessMm >= 12 && (
                                          <BackPanelMinifixJoints
                                             widthCm={innerW}
                                             heightCm={Math.max(5, cabH - ventTopStart - thickness)}
                                             centerY={legsHeight + ventTopStart + (cabH - ventTopStart - thickness) / 2}
                                             backPanelRearZ={-depth / 2 + thickness}
                                             backThicknessCm={realBackThicknessCm}
                                             carcassThicknessCm={thickness}
                                             includeBottomEdge={false}
                                             includeTopEdge={true}
                                          />
                                       )}
                                    </>
                                 )}
                              </>
                           );
                        })()
                     ) : effectiveVariant === 'wall_hood_new_flow' ? (
                        (() => {
                           // Ranurado perimetral 4x8mm (+1.6cm penetración en laterales, techo y repisa campana)
                           const durolacW = isDurolacBack ? (innerW + 1.6) : innerW;
                           const durolacH = Math.max(5, cabH - 17.6 - thickness * 2) + (isDurolacBack ? 1.6 : 0);
                           const durolacY = legsHeight + (cabH + 17.6) / 2;
                           return (
                              <>
                                 <Board position={[0, durolacY, -depth/2 + thickness + realBackThicknessCm/2]} args={[durolacW, durolacH, realBackThicknessCm]} {...parseColor(cBack, backMaterial === 'durolac' ? 'melamina' : backMaterial, 'back')} assemblyPartKey="back" />
                                 {!isDurolacBack && resolvedBackThicknessMm >= 12 && (
                                    <BackPanelMinifixJoints
                                       widthCm={durolacW}
                                       heightCm={durolacH}
                                       centerY={durolacY}
                                       backPanelRearZ={-depth / 2 + thickness}
                                       backThicknessCm={realBackThicknessCm}
                                       carcassThicknessCm={thickness}
                                       includeBottomEdge={true}
                                       includeTopEdge={true}
                                    />
                                 )}
                              </>
                           );
                        })()
                     ) : (
                        (() => {
                           // Ranurado perimetral estándar 4x8mm (+1.6cm penetración en laterales, techo y base)
                           const durolacW = isDurolacBack ? (innerW + 1.6) : innerW;
                           const durolacH = (cabH - thickness * 2) + (isDurolacBack ? 1.6 : 0);
                           const hasFullTopBack = type !== 'base' && type !== 'island';
                           return (
                              <>
                                 <Board position={[0, legsHeight + cabH/2, -depth/2 + thickness + realBackThicknessCm/2]} args={[durolacW, durolacH, realBackThicknessCm]} {...parseColor(cBack, backMaterial === 'durolac' ? 'melamina' : backMaterial, 'back')} assemblyPartKey="back" />
                                 {!isDurolacBack && resolvedBackThicknessMm >= 12 && (
                                    <BackPanelMinifixJoints
                                       widthCm={durolacW}
                                       heightCm={durolacH}
                                       centerY={legsHeight + cabH / 2}
                                       backPanelRearZ={-depth / 2 + thickness}
                                       backThicknessCm={realBackThicknessCm}
                                       carcassThicknessCm={thickness}
                                       includeBottomEdge={true}
                                       includeTopEdge={hasFullTopBack}
                                    />
                                 )}
                              </>
                           );
                        })()
                     )}
                     
                     {/* Uniones estructurales de Base a Laterales */}
                     <AssemblyJoint position={[-innerW/2, legsHeight + (effectiveVariant === 'wall_hood_new_flow' ? 17.6 : 0) + thickness/2, botZ]} length={botDepth} axis="z" pointing="right" thickness={thickness} count={2} />
                     <AssemblyJoint position={[innerW/2, legsHeight + (effectiveVariant === 'wall_hood_new_flow' ? 17.6 : 0) + thickness/2, botZ]} length={botDepth} axis="z" pointing="left" thickness={thickness} count={2} />
                  </>
               );
            })()}

             {/* Zócalo Integrado de Clóset: Frente y amarre de melamina entre laterales al piso */}
             {isCloset && (
                <group key="closet-socle-plinths">
                   {/* Zócalo Frontal de Melamina (retranqueado 2cm respecto a frentes) */}
                   <Board
                      position={[0, effSocleH / 2, depth / 2 - thickness / 2 - 2.0]}
                      args={[innerW, effSocleH, thickness]}
                      {...(closetSocleColorMode === 'doors'
                         ? parseColor(cDoors, doorMaterial, 'socle')
                         : parseColor(cStructure, structureMaterial, 'socle'))}
                      assemblyPartKey="closet_socle_front"
                   />
                   {/* Zócalo / Amarre Trasero de Melamina */}
                   <Board
                      position={[0, effSocleH / 2, -depth / 2 + thickness / 2 + 2.0]}
                      args={[innerW, effSocleH, thickness]}
                      {...parseColor(cStructure, structureMaterial, 'socle')}
                      assemblyPartKey="closet_socle_back"
                   />
                </group>
             )}
            {type === 'base' || type === 'island' ? (
               <>
                  {(() => {
                     const isWineRack = variant?.includes('wine_rack') || variant === 'base_wine_rack' || variant === 'wall_wine_rack' || variant === 'tall_wine_rack' || variant === 'island_wine_rack';
                     const isSinkCabinet = effectiveVariant === 'base_sink_2_doors' || effectiveVariant === 'sink_2_doors' || effectiveVariant === 'sink_u_drawer';

                     if (isSinkCabinet) {
                        // Para mueble lavaplatos: amarre frontal ubicado de manera frontal (vertical/de canto) para no colisionar con la cubeta
                        const railH = 10;
                        const railY = height - railH / 2;
                        const frontRailZ = isGolaActive
                           ? (depth / 2 - thickness - 2.8 - thickness / 2)
                           : (depth / 2 - thickness - thickness / 2);
                        return (
                           <>
                              <Board 
                                 position={[0, railY, frontRailZ]} 
                                 args={[innerW, railH, thickness]} 
                                 {...parseColor(cStructure, structureMaterial, 'top')} 
                                 assemblyPartKey="top"
                              />
                              <AssemblyJoint 
                                 position={[-innerW / 2, railY, frontRailZ]} 
                                 length={railH} axis="y" pointing="right" thickness={thickness} count={1} 
                              />
                              <AssemblyJoint 
                                 position={[innerW / 2, railY, frontRailZ]} 
                                 length={railH} axis="y" pointing="left" thickness={thickness} count={1} 
                              />
                           </>
                        );
                     }

                     const frontRailZ = isWineRack ? (depth/2 - 5) : (isGolaActive ? (depth/2 - thickness - 2.8 - 5) : (depth/2 - thickness - 5));
                     return (
                        <>
                           <Board 
                              position={[0, height - thickness/2, frontRailZ]} 
                              args={[innerW, thickness, 10]} 
                              {...parseColor(cStructure, structureMaterial, 'top')} 
                              assemblyPartKey="top"
                           />
                           <AssemblyJoint 
                              position={[-innerW/2, height - thickness/2, frontRailZ]} 
                              length={10} axis="z" pointing="right" thickness={thickness} count={1} 
                           />
                           <AssemblyJoint 
                              position={[innerW/2, height - thickness/2, frontRailZ]} 
                              length={10} axis="z" pointing="left" thickness={thickness} count={1} 
                           />
                        </>
                     );
                  })()}
               </>
            ) : (
               <>
                  <Board position={[0, height - thickness/2, bodyCenterZ]} args={[innerW, thickness, bodyDepth]} {...parseColor(cStructure, structureMaterial, 'top')} assemblyPartKey="top" />
                  {/* Techo a laterales */}
                  <AssemblyJoint position={[-innerW/2, height - thickness/2, bodyCenterZ]} length={bodyDepth} axis="z" pointing="right" thickness={thickness} count={2} />
                  <AssemblyJoint position={[innerW/2, height - thickness/2, bodyCenterZ]} length={bodyDepth} axis="z" pointing="left" thickness={thickness} count={2} />
               </>
            )}

            {/* Barras de Refuerzo Traseras (por detrás de la trasera, únicamente cuando la trasera es Durolac) */}
            {(() => {
               if (!isDurolacBack || isCloset) return null;

               const railsY: number[] = [];
               const backRailZ = -depth / 2 + thickness / 2;

               if (effectiveVariant === 'wall_hood_new_flow') {
                  // Mueble aéreo campana New Flow 60:
                  // 1) Barra superior: bajo el techo (para no sobreponerse con la tapa superior)
                  railsY.push(legsHeight + cabH - thickness - 5);
                  // 2) Barra inferior: sobre la repisa de la campana (17.6 cm), NUNCA en el nicho abierto de la campana
                  railsY.push(legsHeight + 17.6 + thickness + 5);
               } else if (type === 'base' || type === 'island') {
                  // Muebles bajos e islas: amarres posteriores
                  railsY.push(legsHeight + cabH - 5);
                  railsY.push(legsHeight + thickness + 5);
               } else if (type === 'wall') {
                  // Muebles aéreos estándar: barra superior bajo techo (sin solapamiento) e inferior sobre piso
                  railsY.push(legsHeight + cabH - thickness - 5);
                  railsY.push(legsHeight + thickness + 5);
               } else if (type === 'tall') {
                  const topRail = legsHeight + cabH - thickness - 5;
                  if (variant === 'tall_oven_vent' || (variant === 'tall_oven_micro' && towerRearVentilation)) {
                     const ventBaseH = variant === 'tall_oven_micro' ? 60 : 70;
                     const ventTopStart = variant === 'tall_oven_micro' ? 158 : 168;
                     railsY.push(legsHeight + thickness + 5);
                     railsY.push(legsHeight + ventBaseH - 5);
                     if (legsHeight + ventTopStart + 5 < topRail - 5) {
                        railsY.push(legsHeight + ventTopStart + 5);
                     }
                     railsY.push(topRail);
                  } else if (cabH < 150) {
                     railsY.push(legsHeight + thickness + 5);
                     railsY.push(legsHeight + cabH / 2);
                     railsY.push(topRail);
                  } else {
                     railsY.push(legsHeight + thickness + 5);
                     railsY.push(legsHeight + cabH * (1 / 3));
                     railsY.push(legsHeight + cabH * (2 / 3));
                     railsY.push(topRail);
                  }
               }

               return (
                  <>
                     {railsY.map((yVal, rIdx) => (
                        <group key={`back-rail-${rIdx}`}>
                           <Board
                              position={[0, yVal, backRailZ]}
                              args={[innerW, 10, thickness]}
                              {...parseColor(cStructure, structureMaterial, `back_rail_${rIdx}`)}
                              assemblyPartKey={`back_rail_${rIdx}`}
                           />
                           <AssemblyJoint
                              position={[-innerW / 2, yVal, backRailZ]}
                              length={10}
                              axis="y"
                              pointing="right"
                              thickness={thickness}
                              count={1}
                           />
                           <AssemblyJoint
                              position={[innerW / 2, yVal, backRailZ]}
                              length={10}
                              axis="y"
                              pointing="left"
                              thickness={thickness}
                              count={1}
                           />
                        </group>
                     ))}
                  </>
               );
            })()}
            {renderFronts()}
            {renderCoverPanels()}
            </>
            )}
         </group>
      );
   };

   // Renderizado de cotas 3D por criterio técnico (arquitectura limpia Arquify · ISO/DIN)
   const renderDimensions = () => {
      if (!showDimensions) return null;

      // Niveles 1 (Totales por Grupo) y 3 (Espacios y Muros) mantienen los módulos limpios
      const showModuleDims = dimensionLevel === 2 || dimensionLevel === 6;
      const showIdentification = dimensionLevel === 4;
      const showFrontDims = dimensionLevel === 5;

      if (!showModuleDims && !showIdentification && !showFrontDims) return null;

      const isDecoOrAppliance =
         type === 'decoration' ||
         variant === 'deco_stove' ||
         variant === 'deco_fridge' ||
         variant === 'deco_plant' ||
         variant === 'deco_dishwasher';

      const isCornerBlind = isCornerBlindVariant(variant);
      const doorCount = (variant === '2_doors' || variant === 'base_sink_2_doors' || variant === 'sink_2_doors') ? 2 : (variant === '1_door' || variant === 'spice_rack' || isCornerBlind ? 1 : 0);
      const perpCab = findPerpendicularCabinetForCorner(
         { id, type, variant, width, height, depth, position, rotation, cornerFillerFront, cornerFillerReturn } as CabinetType,
         cabinets
      );
      const defaultBlindFallback = variant?.startsWith('wall_corner_blind') ? depth : 60;
      const resolvedBlindW = (perpCab && perpCab.depth > 0)
         ? perpCab.depth
         : ((blindWidth && blindWidth > 0) ? blindWidth : defaultBlindFallback);
      const { frontCm: fillerFrontW } = getCornerFillerDims({ cornerFillerFront, cornerFillerReturn });
      const resolvedBlindFaceW = resolvedBlindW + fillerFrontW;
      const doorW = doorCount === 2 
         ? (width - gap*3) / 2 
         : (isCornerBlind ? Math.max(15, width - resolvedBlindFaceW - gap*2) : (width - gap*2));
      const drawerH_1d1dr = isGolaActive
         ? Math.max(8, (Math.max(20, cabH - 3.5 - 4.0 - gap * 5 - Math.max(0, rawRegruesoCm - 3.5))) / 4)
         : Math.max(8, ((cabH - gap * 5) / 4) - (isBaseOrIsland ? regruesoDeduct : 0));
      const doorH = variant === '1_door_1_drawer'
         ? (isGolaActive
             ? Math.max(15, cabH - 3.5 - drawerH_1d1dr - 4.0 - gap * 4 - Math.max(0, rawRegruesoCm - 3.5))
             : (cabH - drawerH_1d1dr - gap * 3))
         : cabH - gap * 2;

      return (
         <group renderOrder={999}>
            {/* --- NIVEL 2 y 6: Cotas de Módulo Individual (1ª Línea limpia, sin duplicados) --- */}
            {showModuleDims && (
               <>
                  {/* Ancho Individual del Módulo (1ª línea sobre el borde frontal superior) */}
                  <group position={[0, height / 2 + 5, depth / 2]}>
                     <Line points={[[-width / 2, 0, 0], [width / 2, 0, 0]]} color="#475569" lineWidth={1.3} depthTest={false} renderOrder={999} />
                     <Line points={[[-width / 2 - 1.2, -1.6, 0], [-width / 2 + 1.2, 1.6, 0]]} color="#475569" lineWidth={1.3} depthTest={false} renderOrder={999} />
                     <Line points={[[width / 2 - 1.2, -1.6, 0], [width / 2 + 1.2, 1.6, 0]]} color="#475569" lineWidth={1.3} depthTest={false} renderOrder={999} />
                     <Line points={[[-width / 2, -4.2, 0], [-width / 2, 0, 0]]} color="#94a3b8" lineWidth={0.85} transparent opacity={0.45} dashed dashScale={1.5} depthTest={false} renderOrder={998} />
                     <Line points={[[width / 2, -4.2, 0], [width / 2, 0, 0]]} color="#94a3b8" lineWidth={0.85} transparent opacity={0.45} dashed dashScale={1.5} depthTest={false} renderOrder={998} />
                     <KitchenDimensionPill
                        position={[0, 2.8, 0]}
                        text={formatDimCm(width)}
                        textColor="#0f172a"
                        borderColor="#cbd5e1"
                        accentDotColor={isActive ? '#f97316' : '#0369a1'}
                        fontSize={3.9}
                        paddingX={3.4}
                        paddingY={1.7}
                        renderOrder={1000}
                     />
                  </group>

                  {/* Alto del Módulo - Solo en extremo libre izquierdo o cuando está seleccionado */}
                  {showHeightDimension && (
                     <group position={[-width / 2 - 9, 0, depth / 2]}>
                        <Line points={[[0, -height / 2, 0], [0, height / 2, 0]]} color="#64748b" lineWidth={1.25} depthTest={false} renderOrder={999} />
                        <Line points={[[-1.5, -height / 2 - 1.2, 0], [1.5, -height / 2 + 1.2, 0]]} color="#64748b" lineWidth={1.25} depthTest={false} renderOrder={999} />
                        <Line points={[[-1.5, height / 2 - 1.2, 0], [1.5, height / 2 + 1.2, 0]]} color="#64748b" lineWidth={1.25} depthTest={false} renderOrder={999} />
                        <KitchenDimensionPill
                           position={[-3.2, 0, 0]}
                           text={formatDimCm(height)}
                           textColor="#334155"
                           borderColor="#cbd5e1"
                           accentDotColor="#64748b"
                           fontSize={3.8}
                           paddingX={3.2}
                           paddingY={1.6}
                           renderOrder={1000}
                        />
                     </group>
                  )}

                  {/* Profundidad del Módulo - Solo en extremo libre derecho o cuando está seleccionado */}
                  {showDepthDimension && (
                     <group position={[width / 2 + 9, -height / 2 + 2, 0]}>
                        <Line points={[[0, 0, -depth / 2], [0, 0, depth / 2]]} color="#64748b" lineWidth={1.25} depthTest={false} renderOrder={999} />
                        <Line points={[[-1.4, 0, -depth / 2 - 1.2], [1.4, 0, -depth / 2 + 1.2]]} color="#64748b" lineWidth={1.25} depthTest={false} renderOrder={999} />
                        <Line points={[[-1.4, 0, depth / 2 - 1.2], [1.4, 0, depth / 2 + 1.2]]} color="#64748b" lineWidth={1.25} depthTest={false} renderOrder={999} />
                        <KitchenDimensionPill
                           position={[2.5, 3.0, 0]}
                           text={formatDimCm(depth)}
                           textColor="#334155"
                           borderColor="#cbd5e1"
                           accentDotColor="#64748b"
                           fontSize={3.8}
                           paddingX={3.2}
                           paddingY={1.6}
                           renderOrder={1000}
                        />
                     </group>
                  )}

                  {/* Rótulo discreto en el piso únicamente en vista 2D o módulo seleccionado */}
                  {(isActive || is2D) && (
                     <Text
                        position={[0, -height / 2 + 0.1, depth / 2 + 14]}
                        rotation={[-Math.PI / 2, 0, 0]}
                        fontSize={5.2}
                        color="#475569"
                        anchorX="center"
                        anchorY="bottom"
                        fontWeight="bold"
                        material-depthTest={false}
                        material-toneMapped={false}
                        renderOrder={1000}
                     >
                        {variant === 'deco_stove' ? 'COCINA FDV 90' :
                         variant === 'deco_fridge' ? 'REFRIGERADOR SBS' :
                         variant === 'deco_plant' ? 'PLANTA INTERIOR' :
                         variant === 'deco_dishwasher' ? 'LAVAVAJILLAS 12C' :
                         variant === 'deco_barstool' ? 'PISO BARRA' :
                         variant === 'closet_hanger' ? 'CLÓSET BARRA + MALETERO' :
                         variant === 'closet_mixed' ? 'CLÓSET MIXTO' :
                         variant === 'closet_shelves' ? 'CLÓSET LENCERO' :
                         variant === 'closet_drawers' ? 'CLÓSET CAJONERA' :
                         variant === 'closet_2_doors' ? 'CLÓSET 2 PUERTAS' :
                         variant === 'closet_walkin' ? 'WALK-IN CLOSET' :
                         variant === 'closet_inner_drawers' ? 'CLÓSET CAJONES OCULTOS' :
                         type === 'closet' ? 'CLÓSET MODULAR' :
                         (variant === 'base_sink_2_doors' || variant === 'sink_2_doors') ? (type === 'island' ? 'ISLA LAVAPLATOS' : 'BASE LAVAPLATOS') :
                         (variant === 'base_cooktop_3_drawers' || variant === 'cooktop_3_drawers') ? (type === 'island' ? 'ISLA ENCIMERA' : 'BASE ENCIMERA') :
                         variant?.startsWith('wall_corner_blind') ? 'AÉREO ESQUINERO' :
                         variant?.includes('wine_rack') ? 'BOTELLERO' :
                         (variant ? variant.replace(/_/g, ' ').toUpperCase() : type.toUpperCase())}
                     </Text>
                  )}
               </>
            )}

            {/* --- NIVEL 4: Identificación BIM de Módulos (Escalonado vertical para cero solapamientos) --- */}
            {showIdentification && cabinetIndex >= 0 && (() => {
               const cabLabel = getCabinetLabel({ type, variant, width, height, depth }, cabinetIndex);
               const fullText = `MOD ${cabinetIndex + 1} · ${cabLabel} (${formatDimCm(width)})`;
               const staggerY = cabinetIndex % 2 === 0 ? 11 : 23;
               return (
                  <group position={[0, height / 2 + staggerY, 0]} renderOrder={1002}>
                     <Line
                        points={[[0, 0, 0], [0, -(staggerY - 1), 0]]}
                        color={isActive ? '#f97316' : '#94a3b8'}
                        lineWidth={1.15}
                        dashed
                        dashScale={1.4}
                        depthTest={false}
                        renderOrder={1000}
                     />
                     <KitchenDimensionPill
                        position={[0, 0, 0]}
                        text={fullText}
                        textColor={isActive ? '#c2410c' : '#0f172a'}
                        borderColor={isActive ? '#fdba74' : '#cbd5e1'}
                        accentDotColor={isActive ? '#f97316' : '#0284c7'}
                        fontSize={3.9}
                        paddingX={4.0}
                        paddingY={1.9}
                        renderOrder={1003}
                     />
                  </group>
               );
            })()}

            {/* --- NIVEL 5: Detalle de Frentes (Puertas, Zonas Ciegas y Frentes de Cajón) --- */}
            {showFrontDims && !isDecoOrAppliance && (
               <>
                  {(doorCount > 0 || variant === '1_door_1_drawer') && (
                     <>
                        {isCornerBlind ? (
                           (() => {
                              const isRight = variant !== 'corner_blind_left' && variant !== 'wall_corner_blind_left';
                              const cDoorW = Math.max(15, width - resolvedBlindFaceW - gap * 2);
                              const blindX = isRight ? (width / 2 - resolvedBlindFaceW / 2) : (-width / 2 + resolvedBlindFaceW / 2);
                              const doorX = isRight ? (-width / 2 + gap + cDoorW / 2) : (width / 2 - gap - cDoorW / 2);
                              return (
                                 <>
                                    <group position={[doorX, -height / 2 + legsHeight + cabH / 2 + doorH / 2 + 5, frontZ + 2]}>
                                       <Line points={[[-cDoorW / 2, 0, 0], [cDoorW / 2, 0, 0]]} color="#e11d48" lineWidth={1.3} depthTest={false} renderOrder={999} />
                                       <Line points={[[-cDoorW / 2 - 1, -1.4, 0], [-cDoorW / 2 + 1, 1.4, 0]]} color="#e11d48" lineWidth={1.3} depthTest={false} renderOrder={999} />
                                       <Line points={[[cDoorW / 2 - 1, -1.4, 0], [cDoorW / 2 + 1, 1.4, 0]]} color="#e11d48" lineWidth={1.3} depthTest={false} renderOrder={999} />
                                       <KitchenDimensionPill position={[0, 2.6, 0]} text={`Pta ${formatDimCm(cDoorW)}`} textColor="#9f1239" borderColor="#fecdd3" accentDotColor="#e11d48" fontSize={3.6} paddingX={3.0} paddingY={1.5} renderOrder={1001} />
                                    </group>
                                    <group position={[blindX, -height / 2 + legsHeight + cabH / 2 + doorH / 2 + 5, frontZ + 2]}>
                                       <Line points={[[-resolvedBlindFaceW / 2, 0, 0], [resolvedBlindFaceW / 2, 0, 0]]} color="#64748b" lineWidth={1.25} depthTest={false} renderOrder={999} />
                                       <Line points={[[-resolvedBlindFaceW / 2 - 1, -1.4, 0], [-resolvedBlindFaceW / 2 + 1, 1.4, 0]]} color="#64748b" lineWidth={1.25} depthTest={false} renderOrder={999} />
                                       <Line points={[[resolvedBlindFaceW / 2 - 1, -1.4, 0], [resolvedBlindFaceW / 2 + 1, 1.4, 0]]} color="#64748b" lineWidth={1.25} depthTest={false} renderOrder={999} />
                                       <KitchenDimensionPill position={[0, 2.6, 0]} text={`Ciego ${resolvedBlindW.toFixed(0)}+${fillerFrontW.toFixed(0)}`} textColor="#334155" borderColor="#cbd5e1" accentDotColor="#64748b" fontSize={3.5} paddingX={3.0} paddingY={1.5} renderOrder={1001} />
                                    </group>
                                 </>
                              );
                           })()
                        ) : doorCount === 2 ? (
                           <>
                              <group position={[-width / 4, -height / 2 + legsHeight + cabH / 2 + doorH / 2 + 5, frontZ + 2]}>
                                 <Line points={[[-doorW / 2, 0, 0], [doorW / 2, 0, 0]]} color="#e11d48" lineWidth={1.3} depthTest={false} renderOrder={999} />
                                 <Line points={[[-doorW / 2 - 1, -1.4, 0], [-doorW / 2 + 1, 1.4, 0]]} color="#e11d48" lineWidth={1.3} depthTest={false} renderOrder={999} />
                                 <Line points={[[doorW / 2 - 1, -1.4, 0], [doorW / 2 + 1, 1.4, 0]]} color="#e11d48" lineWidth={1.3} depthTest={false} renderOrder={999} />
                                 <KitchenDimensionPill position={[0, 2.6, 0]} text={formatDimCm(doorW)} textColor="#9f1239" borderColor="#fecdd3" accentDotColor="#e11d48" fontSize={3.6} paddingX={2.8} paddingY={1.4} renderOrder={1001} />
                              </group>
                              <group position={[width / 4, -height / 2 + legsHeight + cabH / 2 + doorH / 2 + 5, frontZ + 2]}>
                                 <Line points={[[-doorW / 2, 0, 0], [doorW / 2, 0, 0]]} color="#e11d48" lineWidth={1.3} depthTest={false} renderOrder={999} />
                                 <Line points={[[-doorW / 2 - 1, -1.4, 0], [-doorW / 2 + 1, 1.4, 0]]} color="#e11d48" lineWidth={1.3} depthTest={false} renderOrder={999} />
                                 <Line points={[[doorW / 2 - 1, -1.4, 0], [doorW / 2 + 1, 1.4, 0]]} color="#e11d48" lineWidth={1.3} depthTest={false} renderOrder={999} />
                                 <KitchenDimensionPill position={[0, 2.6, 0]} text={formatDimCm(doorW)} textColor="#9f1239" borderColor="#fecdd3" accentDotColor="#e11d48" fontSize={3.6} paddingX={2.8} paddingY={1.4} renderOrder={1001} />
                              </group>
                              {(!leftNeighbor || isActive) && (
                                 <group position={[-width / 2 - 5, -height / 2 + legsHeight + cabH / 2, frontZ + 2]}>
                                    <Line points={[[0, -doorH / 2, 0], [0, doorH / 2, 0]]} color="#e11d48" lineWidth={1.3} depthTest={false} renderOrder={999} />
                                    <Line points={[[-1.3, -doorH / 2 - 1, 0], [1.3, -doorH / 2 + 1, 0]]} color="#e11d48" lineWidth={1.3} depthTest={false} renderOrder={999} />
                                    <Line points={[[-1.3, doorH / 2 - 1, 0], [1.3, doorH / 2 + 1, 0]]} color="#e11d48" lineWidth={1.3} depthTest={false} renderOrder={999} />
                                    <KitchenDimensionPill position={[-3.2, 0, 0]} text={formatDimCm(doorH)} textColor="#9f1239" borderColor="#fecdd3" accentDotColor="#e11d48" fontSize={3.6} paddingX={2.8} paddingY={1.4} renderOrder={1001} />
                                 </group>
                              )}
                           </>
                        ) : (
                           <>
                              <group position={[0, -height / 2 + legsHeight + (variant === '1_door_1_drawer' ? gap + doorH / 2 : cabH / 2) + doorH / 2 + 5, frontZ + 2]}>
                                 <Line points={[[-doorW / 2, 0, 0], [doorW / 2, 0, 0]]} color="#e11d48" lineWidth={1.3} depthTest={false} renderOrder={999} />
                                 <Line points={[[-doorW / 2 - 1, -1.4, 0], [-doorW / 2 + 1, 1.4, 0]]} color="#e11d48" lineWidth={1.3} depthTest={false} renderOrder={999} />
                                 <Line points={[[doorW / 2 - 1, -1.4, 0], [doorW / 2 + 1, 1.4, 0]]} color="#e11d48" lineWidth={1.3} depthTest={false} renderOrder={999} />
                                 <KitchenDimensionPill position={[0, 2.6, 0]} text={formatDimCm(doorW)} textColor="#9f1239" borderColor="#fecdd3" accentDotColor="#e11d48" fontSize={3.6} paddingX={2.8} paddingY={1.4} renderOrder={1001} />
                              </group>
                              {(!leftNeighbor || isActive) && (
                                 <group position={[-width / 2 - 5, -height / 2 + legsHeight + (variant === '1_door_1_drawer' ? gap + doorH / 2 : cabH / 2), frontZ + 2]}>
                                    <Line points={[[0, -doorH / 2, 0], [0, doorH / 2, 0]]} color="#e11d48" lineWidth={1.3} depthTest={false} renderOrder={999} />
                                    <Line points={[[-1.3, -doorH / 2 - 1, 0], [1.3, -doorH / 2 + 1, 0]]} color="#e11d48" lineWidth={1.3} depthTest={false} renderOrder={999} />
                                    <Line points={[[-1.3, doorH / 2 - 1, 0], [1.3, doorH / 2 + 1, 0]]} color="#e11d48" lineWidth={1.3} depthTest={false} renderOrder={999} />
                                    <KitchenDimensionPill position={[-3.2, 0, 0]} text={formatDimCm(doorH)} textColor="#9f1239" borderColor="#fecdd3" accentDotColor="#e11d48" fontSize={3.6} paddingX={2.8} paddingY={1.4} renderOrder={1001} />
                                 </group>
                              )}
                           </>
                        )}
                     </>
                  )}

                  {/* Cotas de Frentes de Cajón (Verde Técnico Esmeralda) */}
                  {(() => {
                     const drawerFronts: Array<{ yCenter: number; frontH: number }> = [];
                     const effVar = effectiveVariant;

                     if (effVar === '1_door_1_drawer') {
                        if (isGolaActive) {
                           const golaRegruesoDeduct = Math.max(0, rawRegruesoCm - 3.5);
                           const availH = Math.max(20, cabH - 3.5 - 4.0 - gap * 5 - golaRegruesoDeduct);
                           const drawerH = availH / 4;
                           const yTopFront = legsHeight + cabH - 3.5 - gap - golaRegruesoDeduct;
                           const yBoxCenter = yTopFront - drawerH / 2;
                           drawerFronts.push({ yCenter: -height / 2 + yBoxCenter, frontH: drawerH });
                        } else {
                           const deduct = isBaseOrIsland ? regruesoDeduct : 0;
                           const baseDrawerH = (cabH - gap * 5) / 4;
                           const topDrawerH = Math.max(8, baseDrawerH - deduct);
                           const drawerH = topDrawerH;
                           const yBoxCenter = legsHeight + gap + 3 * (baseDrawerH + gap) + drawerH / 2;
                           drawerFronts.push({ yCenter: -height / 2 + yBoxCenter, frontH: drawerH });
                        }
                     } else if (effVar === '4_drawers') {
                        if (isGolaActive) {
                           const golaRegruesoDeduct = Math.max(0, rawRegruesoCm - 3.5);
                           const availH = Math.max(20, cabH - 3.5 - 4.0 - gap * 5 - golaRegruesoDeduct);
                           const drawerH = availH / 4;
                           for (let i = 0; i < 4; i++) {
                              const yBoxCenter = legsHeight + gap + drawerH / 2 + i * (drawerH + gap) + (i >= 2 ? 4.0 : 0);
                              drawerFronts.push({ yCenter: -height / 2 + yBoxCenter, frontH: drawerH });
                           }
                        } else {
                           const deduct = isBaseOrIsland ? regruesoDeduct : 0;
                           const baseDrawerH = (cabH - gap * 5) / 4;
                           const topDrawerH = Math.max(8, baseDrawerH - deduct);
                           for (let i = 0; i < 4; i++) {
                              const currentH = i === 3 ? topDrawerH : baseDrawerH;
                              const yBoxCenter = i === 3
                                 ? legsHeight + gap + 3 * (baseDrawerH + gap) + topDrawerH / 2
                                 : legsHeight + gap + baseDrawerH / 2 + i * (baseDrawerH + gap);
                              drawerFronts.push({ yCenter: -height / 2 + yBoxCenter, frontH: currentH });
                           }
                        }
                     } else if (effVar === '2_pot_drawers') {
                        if (isGolaActive) {
                           const golaRegruesoDeduct = Math.max(0, rawRegruesoCm - 3.5);
                           const availH = Math.max(20, cabH - 3.5 - 4.0 - gap * 3 - golaRegruesoDeduct);
                           const drawerH = availH / 2;
                           const yLower = legsHeight + gap + drawerH / 2;
                           const yUpper = legsHeight + gap + drawerH + 4.0 + gap + drawerH / 2;
                           drawerFronts.push({ yCenter: -height / 2 + yLower, frontH: drawerH });
                           drawerFronts.push({ yCenter: -height / 2 + yUpper, frontH: drawerH });
                        } else {
                           const deduct = isBaseOrIsland ? regruesoDeduct : 0;
                           const baseH = (cabH - gap * 3) / 2;
                           const lowerH = baseH;
                           const upperH = Math.max(10, baseH - deduct);
                           const yLower = legsHeight + gap + lowerH / 2;
                           const yUpper = legsHeight + gap + lowerH + gap + upperH / 2;
                           drawerFronts.push({ yCenter: -height / 2 + yLower, frontH: lowerH });
                           drawerFronts.push({ yCenter: -height / 2 + yUpper, frontH: upperH });
                        }
                     } else if (effVar === '2_drawers_1_pot' || effVar === 'base_cooktop_3_drawers' || effVar === 'cooktop_3_drawers') {
                        if (isGolaActive) {
                           const golaRegruesoDeduct = Math.max(0, rawRegruesoCm - 3.5);
                           const availH = Math.max(20, cabH - 3.5 - 4.0 - gap * 4 - golaRegruesoDeduct);
                           const lowerH = availH * 0.5;
                           const upperH = availH * 0.25;
                           const yLower = legsHeight + gap + lowerH / 2;
                           const yMid = legsHeight + gap + lowerH + 4.0 + gap + upperH / 2;
                           const yTop = legsHeight + gap + lowerH + 4.0 + gap + upperH + gap + upperH / 2;
                           drawerFronts.push({ yCenter: -height / 2 + yLower, frontH: lowerH });
                           drawerFronts.push({ yCenter: -height / 2 + yMid, frontH: upperH });
                           drawerFronts.push({ yCenter: -height / 2 + yTop, frontH: upperH });
                        } else {
                           const deduct = isBaseOrIsland ? regruesoDeduct : 0;
                           const availableH = cabH - gap * 4;
                           const lowerH = Math.round(availableH * 0.5 * 10) / 10;
                           const upperBaseH = (availableH - lowerH) / 2;
                           const topDrawerH = Math.max(8, upperBaseH - deduct);
                           const midDrawerH = upperBaseH;
                           const yLower = legsHeight + gap + lowerH / 2;
                           const yMid = legsHeight + gap + lowerH + gap + midDrawerH / 2;
                           const yTop = legsHeight + gap + lowerH + gap + midDrawerH + gap + topDrawerH / 2;
                           drawerFronts.push({ yCenter: -height / 2 + yLower, frontH: lowerH });
                           drawerFronts.push({ yCenter: -height / 2 + yMid, frontH: midDrawerH });
                           drawerFronts.push({ yCenter: -height / 2 + yTop, frontH: topDrawerH });
                        }
                     } else if (effVar === '3_drawers_veggie' || effVar === 'base_3_drawers_veggie') {
                        if (isGolaActive) {
                           const golaRegruesoDeduct = Math.max(0, rawRegruesoCm - 3.5);
                           const availH = Math.max(20, cabH - 3.5 - 4.0 - gap * 4 - golaRegruesoDeduct);
                           const lowerH = Math.round(availH * 0.43 * 10) / 10;
                           const midH = Math.round(availH * 0.33 * 10) / 10;
                           const topH = Math.round((availH - lowerH - midH) * 10) / 10;
                           const yLower = legsHeight + gap + lowerH / 2;
                           const yMid = legsHeight + gap + lowerH + 4.0 + gap + midH / 2;
                           const yTop = legsHeight + gap + lowerH + 4.0 + gap + midH + gap + topH / 2;
                           drawerFronts.push({ yCenter: -height / 2 + yLower, frontH: lowerH });
                           drawerFronts.push({ yCenter: -height / 2 + yMid, frontH: midH });
                           drawerFronts.push({ yCenter: -height / 2 + yTop, frontH: topH });
                        } else {
                           const deduct = isBaseOrIsland ? regruesoDeduct : 0;
                           const availableH = cabH - gap * 4;
                           const lowerH = Math.round(availableH * 0.43 * 10) / 10;
                           const midH = Math.round(availableH * 0.33 * 10) / 10;
                           const topDrawerH = Math.max(8, Math.round((availableH - lowerH - midH - deduct) * 10) / 10);
                           const yLower = legsHeight + gap + lowerH / 2;
                           const yMid = legsHeight + gap + lowerH + gap + midH / 2;
                           const yTop = legsHeight + gap + lowerH + gap + midH + gap + topDrawerH / 2;
                           drawerFronts.push({ yCenter: -height / 2 + yLower, frontH: lowerH });
                           drawerFronts.push({ yCenter: -height / 2 + yMid, frontH: midH });
                           drawerFronts.push({ yCenter: -height / 2 + yTop, frontH: topDrawerH });
                        }
                     } else if (effVar === 'sink_u_drawer') {
                        if (isGolaActive) {
                           const golaRegruesoDeduct = Math.max(0, rawRegruesoCm - 3.5);
                           const availH = Math.max(20, cabH - 3.5 - 4.0 - gap * 3 - golaRegruesoDeduct);
                           const drawerH = availH / 2;
                           const yLower = legsHeight + gap + drawerH / 2;
                           const yUpper = legsHeight + gap + drawerH + 4.0 + gap + drawerH / 2;
                           drawerFronts.push({ yCenter: -height / 2 + yLower, frontH: drawerH });
                           drawerFronts.push({ yCenter: -height / 2 + yUpper, frontH: drawerH });
                        } else {
                           const deduct = isBaseOrIsland ? regruesoDeduct : 0;
                           const baseH = (cabH - gap * 3) / 2;
                           const lowerH = baseH;
                           const upperH = Math.max(10, baseH - deduct);
                           const yLower = legsHeight + gap + lowerH / 2;
                           const yUpper = legsHeight + gap + lowerH + gap + upperH / 2;
                           drawerFronts.push({ yCenter: -height / 2 + yLower, frontH: lowerH });
                           drawerFronts.push({ yCenter: -height / 2 + yUpper, frontH: upperH });
                        }
                     }

                     if (drawerFronts.length === 0) return null;

                     const isEndCabinet = !rightNeighbor || isActive;
                     const posX = isEndCabinet ? (width / 2 + 4.5) : 0;
                     const pillOffsetX = isEndCabinet ? 4.2 : 0;

                     return (
                        <>
                           {drawerFronts.map((df, idx) => (
                              <group key={`dim-drawer-front-${idx}`} position={[posX, df.yCenter, frontZ + 2]}>
                                 <Line points={[[0, -df.frontH / 2, 0], [0, df.frontH / 2, 0]]} color="#059669" lineWidth={1.3} depthTest={false} renderOrder={999} />
                                 <Line points={[[-1.2, -df.frontH / 2, 0], [1.2, -df.frontH / 2, 0]]} color="#059669" lineWidth={1.3} depthTest={false} renderOrder={999} />
                                 <Line points={[[-1.2, df.frontH / 2, 0], [1.2, df.frontH / 2, 0]]} color="#059669" lineWidth={1.3} depthTest={false} renderOrder={999} />
                                 <KitchenDimensionPill
                                    position={[pillOffsetX, 0, 0]}
                                    text={formatDimCm(df.frontH)}
                                    textColor="#065f46"
                                    borderColor="#a7f3d0"
                                    accentDotColor="#10b981"
                                    fontSize={3.5}
                                    paddingX={2.6}
                                    paddingY={1.3}
                                    renderOrder={1001}
                                 />
                              </group>
                           ))}
                        </>
                     );
                  })()}
               </>
            )}
         </group>
      );
   };

   const isDecoration = type === 'decoration' || variant?.startsWith('deco_');

   const renderSelectionHighlight = () => {
      if (!isActive) return null;
      const highlightColor = isDecoration ? "#38bdf8" : "#f97316";
      const glowColor = isDecoration ? "#0284c7" : "#ea580c";
      const badgeTextColor = isDecoration ? "#38bdf8" : "#fb923c";

      const hw = width / 2;
      const hh = height / 2;
      const hd = depth / 2;
      const bracketLen = Math.max(3, Math.min(8, width * 0.18, height * 0.18, depth * 0.18));

      // 8 esquinas para vértices CAD
      const corners: [number, number, number][] = [
        [-hw, -hh, -hd],
        [hw, -hh, -hd],
        [-hw, hh, -hd],
        [hw, hh, -hd],
        [-hw, -hh, hd],
        [hw, -hh, hd],
        [-hw, hh, hd],
        [hw, hh, hd],
      ];

      return (
        <group name="active-cabinet-highlight" renderOrder={950}>
          {/* 1. Volumetría translúcida envolvente con aristas definidas */}
          <mesh renderOrder={950}>
            <boxGeometry args={[width + 0.8, height + 0.8, depth + 0.8]} />
            <meshBasicMaterial
              color={glowColor}
              transparent
              opacity={0.16}
              depthWrite={false}
              side={THREE.DoubleSide}
            />
            <Edges scale={1.0} color={highlightColor} threshold={15} renderOrder={951} />
          </mesh>

          {/* 2. Vértices / Brackets CAD 3D en las 8 esquinas */}
          {corners.map(([cx, cy, cz], idx) => {
            const sx = cx < 0 ? 1 : -1;
            const sy = cy < 0 ? 1 : -1;
            const sz = cz < 0 ? 1 : -1;
            return (
              <group key={`bracket-${idx}`} position={[cx, cy, cz]} renderOrder={999}>
                <Line
                  points={[[0, 0, 0], [sx * bracketLen, 0, 0]]}
                  color={highlightColor}
                  lineWidth={3.5}
                  depthTest={false}
                  renderOrder={1000}
                />
                <Line
                  points={[[0, 0, 0], [0, sy * bracketLen, 0]]}
                  color={highlightColor}
                  lineWidth={3.5}
                  depthTest={false}
                  renderOrder={1000}
                />
                <Line
                  points={[[0, 0, 0], [0, 0, sz * bracketLen]]}
                  color={highlightColor}
                  lineWidth={3.5}
                  depthTest={false}
                  renderOrder={1000}
                />
              </group>
            );
          })}

          {/* 3. Huella proyectada en piso (Ground Footprint / Halo) */}
          <group position={[0, -height / 2 + 0.15, 0]} renderOrder={960}>
            <mesh rotation={[-Math.PI / 2, 0, 0]} renderOrder={960}>
              <planeGeometry args={[width + 3, depth + 3]} />
              <meshBasicMaterial
                color={highlightColor}
                transparent
                opacity={0.24}
                depthWrite={false}
                side={THREE.DoubleSide}
              />
            </mesh>
            <Line
              points={[
                [-hw - 1.5, 0, -hd - 1.5],
                [hw + 1.5, 0, -hd - 1.5],
                [hw + 1.5, 0, hd + 1.5],
                [-hw - 1.5, 0, hd + 1.5],
                [-hw - 1.5, 0, -hd - 1.5],
              ]}
              color={highlightColor}
              lineWidth={2.6}
              depthTest={false}
              renderOrder={962}
            />
            {[
              [-hw - 1.5, -hd - 1.5],
              [hw + 1.5, -hd - 1.5],
              [hw + 1.5, hd + 1.5],
              [-hw - 1.5, hd + 1.5],
            ].map(([px, pz], pIdx) => (
              <group key={`floor-cross-${pIdx}`} position={[px, 0.05, pz]}>
                <Line points={[[-2, 0, 0], [2, 0, 0]]} color="#ffffff" lineWidth={2} depthTest={false} renderOrder={965} />
                <Line points={[[0, 0, -2], [0, 0, 2]]} color="#ffffff" lineWidth={2} depthTest={false} renderOrder={965} />
              </group>
            ))}
          </group>

          {/* 4. Tooltip Flotante Moderno "MÓDULO ACTIVO" (Elevado, Anclado por Base y Compacto) */}
          {cabinetIndex >= 0 && !(isMultiSelected && selectedCabinetIds.length > 1) && (
            <group position={[0, height / 2, 0]} renderOrder={1005}>
              {/* Conector vertical fino estilo callout CAD desde la cubierta hasta el pop-up */}
              <Line
                points={[[0, 0.5, 0], [0, 16, 0]]}
                color={highlightColor}
                lineWidth={1.6}
                depthTest={false}
                renderOrder={1004}
              />

              <Html
                position={[0, 16, 0]}
                zIndexRange={[100, 0]}
                style={{
                  pointerEvents: 'none',
                  userSelect: 'none',
                  transform: 'translate3d(-50%, -100%, 0)',
                }}
              >
                {(() => {
                  const cabLabel = getCabinetLabel({ type, variant, width, height, depth }, cabinetIndex);
                  const tagBg = isDecoration ? '#0284c7' : '#f97316';
                  const checkBg = isDecoration ? '#f0f9ff' : '#fff7ed';
                  const checkBorder = isDecoration ? '#38bdf8' : '#f97316';
                  const checkColor = isDecoration ? '#0284c7' : '#ea580c';

                  return (
                    <div className="relative flex flex-col items-center select-none filter drop-shadow-md">
                      {/* Card compacta con ligera translucidez para no obstruir los muebles */}
                      <div
                        className="flex flex-col gap-1 px-2.5 py-1.5 rounded-xl border select-none max-w-[235px]"
                        style={{
                          background: 'linear-gradient(180deg, rgba(255, 255, 255, 0.94) 0%, rgba(248, 250, 252, 0.92) 100%)',
                          backdropFilter: 'blur(6px)',
                          borderColor: '#cbd5e1',
                          boxShadow: '0 8px 20px -4px rgba(0, 0, 0, 0.16), 0 2px 6px -1px rgba(0, 0, 0, 0.08), inset 0 1px 0 rgba(255, 255, 255, 0.9)',
                        }}
                      >
                        {/* Fila superior: Tag MOD + Medidas + Check */}
                        <div className="flex items-center justify-between gap-2.5 whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            {/* Tag Píldora MOD */}
                            <span
                              className="font-black text-[10px] px-1.5 py-0.5 rounded-[5px] tracking-wide text-white leading-none shadow-xs flex items-center"
                              style={{ backgroundColor: tagBg }}
                            >
                              MOD {cabinetIndex + 1}
                            </span>
                            {/* Dimensiones compactas */}
                            <div className="flex items-center gap-1 text-slate-600">
                              <Maximize2 size={10} className="text-slate-400 shrink-0" />
                              <span className="text-[11px] font-mono font-semibold tracking-tight text-slate-700 leading-none">
                                {width.toFixed(0)} × {height.toFixed(0)} × {depth.toFixed(0)} cm
                              </span>
                            </div>
                          </div>

                          {/* Icono de verificación circular */}
                          <div
                            className="w-[16px] h-[16px] rounded-full flex items-center justify-center shrink-0 border shadow-xs"
                            style={{
                              backgroundColor: checkBg,
                              borderColor: checkBorder,
                              color: checkColor,
                            }}
                          >
                            <Check size={10} strokeWidth={3} />
                          </div>
                        </div>

                        {/* Fila inferior: Nombre del Módulo */}
                        <span className="text-slate-900 font-bold text-[12px] tracking-tight leading-snug">
                          {cabLabel}
                        </span>
                      </div>

                      {/* Caret / Puntero triangular inferior unido al conector vertical */}
                      <div
                        className="w-0 h-0"
                        style={{
                          borderLeft: '6px solid transparent',
                          borderRight: '6px solid transparent',
                          borderTop: '6px solid rgba(248, 250, 252, 0.94)',
                          marginTop: '-1px',
                          filter: 'drop-shadow(0 1px 1px rgba(0,0,0,0.1))',
                        }}
                      />
                    </div>
                  );
                })()}
              </Html>
            </group>
          )}
        </group>
      );
   };

   const renderOverlapWarning = () => {
      if (!overlapCount || overlapCount <= 0) return null;
      return (
        <group name="cabinet-overlap-warning" renderOrder={980}>
          <mesh raycast={() => null} renderOrder={980}>
            <boxGeometry args={[width + 1.2, height + 1.2, depth + 1.2]} />
            <meshBasicMaterial
              color="#ef4444"
              transparent
              opacity={0.22}
              depthWrite={false}
              side={THREE.DoubleSide}
            />
            <Edges scale={1.0} color="#ef4444" threshold={15} renderOrder={981} />
          </mesh>
          <Billboard position={[0, height / 2 + 12, 0]} follow={true}>
            <Text
              fontSize={5.5}
              color="#fef2f2"
              anchorX="center"
              anchorY="bottom"
              fontWeight="bold"
              outlineWidth={0.55}
              outlineColor="#b91c1c"
              material-depthTest={false}
              material-toneMapped={false}
              renderOrder={1020}
            >
              {`⚠️ SUPERPUESTO (×${overlapCount + 1})`}
            </Text>
          </Billboard>
        </group>
      );
   };

   return (
     <AssemblyCabinetIdProvider cabinetId={id}>
       <group
         position={safePos}
         rotation={[0, safeRot, 0]}
         onPointerDown={(e) => {
            if (assemblyHighlight.active) return;
            if (e.button !== 0) return;
            const st = useKitchenStore.getState();
            const currentTool = st.toolMode;
            if (currentTool.startsWith('place_') || currentTool === 'move_active') {
              return;
            }
            e.stopPropagation();
            if (st.multiSelectMode) {
              if (e.nativeEvent) {
                (e.nativeEvent as any).__cabinetMultiHandled = true;
              }
              if (st.selectedCabinetIds.includes(id)) {
                setDraggingCabinetId(id);
              } else {
                st.toggleCabinetSelection(id);
              }
              return;
            }
            setActiveCabinet(id);
            setDraggingCabinetId(id);
          }}
          onPointerUp={(e) => {
            if (assemblyHighlight.active) return;
            const currentDragging = useKitchenStore.getState().draggingCabinetId;
            if (currentDragging === id) {
              setDraggingCabinetId(null);
            }
          }}
       >
         {renderParametricBody()}
         {!assemblyHighlight.active && renderOverlapWarning()}
         {!assemblyHighlight.active && renderSelectionHighlight()}
         {!assemblyHighlight.active && renderDimensions()}
       </group>
     </AssemblyCabinetIdProvider>
   );
}

export const Cabinet = React.memo(CabinetBase);
