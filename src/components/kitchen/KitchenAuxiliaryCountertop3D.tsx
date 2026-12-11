import React, { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import { ThreeEvent } from '@react-three/fiber';
import { Edges } from '@react-three/drei';
import { useKitchenStore } from '../../store/kitchenStore';
import { useAdminStore } from '../../store/adminStore';
import { useStore } from '../../store';
import { IGNIS_TERRA_LENGA_SPECS } from '../../types/auxiliaryCountertop';
import {
  AuxBracketLocal,
  AuxSlabBoxLocal,
  AuxSupportLegLocal,
  getAvailableRunsForAuxCountertop,
  resolveAuxiliaryCountertopGeometry,
} from '../../utils/auxiliaryCountertopGeometry';

// Caché persistente a nivel de módulo para texturas de madera de cubierta auxiliar:
// evita pérdidas ante desmontajes/remontajes (ej. StrictMode o arrastre de muebles)
// y garantiza una única carga por URL sin condiciones de carrera.
const auxWoodTextureCache = new Map<string, THREE.Texture>();
const auxWoodTexturePromises = new Map<string, Promise<THREE.Texture | null>>();

function loadAuxWoodTexture(url: string): Promise<THREE.Texture | null> {
  const cached = auxWoodTextureCache.get(url);
  if (cached) return Promise.resolve(cached);

  const pending = auxWoodTexturePromises.get(url);
  if (pending) return pending;

  const promise = new Promise<THREE.Texture | null>((resolve) => {
    const loader = new THREE.TextureLoader();
    loader.setCrossOrigin('anonymous');
    loader.load(
      url,
      (tex) => {
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = 4;
        tex.needsUpdate = true;
        auxWoodTextureCache.set(url, tex);
        auxWoodTexturePromises.delete(url);
        resolve(tex);
      },
      undefined,
      () => {
        auxWoodTexturePromises.delete(url);
        resolve(null);
      }
    );
  });

  auxWoodTexturePromises.set(url, promise);
  return promise;
}

/**
 * Crea y mantiene un MeshStandardMaterial desacoplado del auto-dispose de R3F
 * para que desmontar una malla jamás invoque dispose() sobre la textura compartida en caché.
 */
function useProtectedWoodMaterial(
  texture: THREE.Texture | null,
  isTransparent: boolean
): THREE.MeshStandardMaterial {
  const material = useMemo(() => {
    const initialMap = isTransparent ? null : texture;
    return new THREE.MeshStandardMaterial({
      color: isTransparent ? '#e2c9a6' : initialMap ? '#ffffff' : '#cfa87e',
      map: initialMap,
      roughness: isTransparent ? 0.2 : 0.62,
      metalness: 0.02,
      transparent: isTransparent,
      opacity: isTransparent ? 0.35 : 1,
      depthWrite: !isTransparent,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useLayoutEffect(() => {
    const nextMap = isTransparent ? null : texture;
    material.color.set(isTransparent ? '#e2c9a6' : nextMap ? '#ffffff' : '#cfa87e');
    material.map = nextMap;
    material.roughness = isTransparent ? 0.2 : 0.62;
    material.metalness = 0.02;
    material.transparent = isTransparent;
    material.opacity = isTransparent ? 0.35 : 1;
    material.depthWrite = !isTransparent;
    if (nextMap) {
      nextMap.wrapS = THREE.RepeatWrapping;
      nextMap.wrapT = THREE.RepeatWrapping;
      nextMap.colorSpace = THREE.SRGBColorSpace;
    }
    material.needsUpdate = true;
  }, [material, texture, isTransparent]);

  useLayoutEffect(() => {
    return () => {
      // Desvincular mapa compartido antes de liberar el material
      material.map = null;
      material.dispose();
    };
  }, [material]);

  return material;
}

/**
 * Escuadra / ángulo metálico negro mate fijado bajo la cubierta de madera contra el mueble.
 * Geometría local:
 * - Origen [0, 0, 0] en la arista de encuentro (cara inferior cubierta + cara exterior mueble).
 * - Ala vertical adosada al mueble en Z ≈ 0, bajando hacia -Y.
 * - Ala horizontal pegada bajo la cubierta en Y ≈ 0, proyectándose hacia +Z.
 */
function MountingAngleBracket3D({
  bracket,
  isTransparent,
}: {
  bracket: AuxBracketLocal;
  isTransparent: boolean;
}) {
  const plateThick = 0.45; // 4.5 mm acero estructural plegado
  const w = bracket.widthCm;
  const hLeg = bracket.horizontalLegCm;
  const vLeg = bracket.verticalLegCm;

  const steelMat = {
    color: isTransparent ? '#475569' : '#1f2329',
    metalness: isTransparent ? 0.1 : 0.72,
    roughness: isTransparent ? 0.2 : 0.36,
    transparent: isTransparent,
    opacity: isTransparent ? 0.45 : 1,
    depthWrite: !isTransparent,
  };

  const screwMat = {
    color: isTransparent ? '#94a3b8' : '#111317',
    metalness: 0.85,
    roughness: 0.25,
    transparent: isTransparent,
    opacity: isTransparent ? 0.5 : 1,
  };

  const slotMat = {
    color: '#090a0c',
    metalness: 0.2,
    roughness: 0.8,
  };

  const screwOffsetX = Math.max(4, w / 2 - 2.2);

  return (
    <group position={bracket.position} rotation={[0, bracket.rotationY, 0]}>
      {/* Ala vertical contra costado/respaldo del mueble */}
      <mesh
        position={[0, -vLeg / 2, plateThick / 2]}
        castShadow={!isTransparent}
        receiveShadow={!isTransparent}
      >
        <boxGeometry args={[w, vLeg, plateThick]} />
        <meshStandardMaterial {...steelMat} />
        {isTransparent && <Edges scale={1} threshold={15} color="#334155" />}
      </mesh>

      {/* Ala horizontal bajo cubierta de madera 32mm */}
      <mesh
        position={[0, -plateThick / 2, hLeg / 2]}
        castShadow={!isTransparent}
        receiveShadow={!isTransparent}
      >
        <boxGeometry args={[w, plateThick, hLeg]} />
        <meshStandardMaterial {...steelMat} />
        {isTransparent && <Edges scale={1} threshold={15} color="#334155" />}
      </mesh>

      {/* Nervio interior de pliegue */}
      <mesh position={[0, -plateThick * 1.15, plateThick * 1.15]}>
        <boxGeometry args={[w - 0.4, plateThick * 0.7, plateThick * 0.7]} />
        <meshStandardMaterial {...steelMat} />
      </mesh>

      {/* Tornillos exteriores en ala vertical */}
      {[-screwOffsetX, screwOffsetX].map((sx, idx) => (
        <mesh
          key={`v-screw-${idx}`}
          position={[sx, -vLeg * 0.56, plateThick + 0.14]}
          rotation={[Math.PI / 2, 0, 0]}
        >
          <cylinderGeometry args={[0.52, 0.52, 0.28, 12]} />
          <meshStandardMaterial {...screwMat} />
        </mesh>
      ))}

      {/* Ranuras verticales centrales características del ángulo */}
      {[-2.2, 2.2].map((rx, idx) => (
        <mesh key={`v-slot-${idx}`} position={[rx, -vLeg * 0.54, plateThick + 0.04]}>
          <boxGeometry args={[0.42, 1.8, 0.08]} />
          <meshStandardMaterial {...slotMat} />
        </mesh>
      ))}

      {/* Tornillos inferiores en ala horizontal (hacia la cubierta de 32mm) */}
      {[-screwOffsetX + 1, 0, screwOffsetX - 1].map((sx, idx) => (
        <mesh key={`h-screw-${idx}`} position={[sx, -plateThick - 0.1, hLeg * 0.55]}>
          <cylinderGeometry args={[0.45, 0.45, 0.2, 10]} />
          <meshStandardMaterial {...screwMat} />
        </mesh>
      ))}
    </group>
  );
}

/**
 * Crea una BoxGeometry con UVs escalados en centímetros reales para que la veta finger-joint
 * siga el sentido longitudinal de la pieza sin estirarse ni distorsionarse.
 */
function ScaledWoodSlabMesh({
  slab,
  texture,
  isSelected,
  isTransparent,
  onStartDrag,
}: {
  slab: AuxSlabBoxLocal;
  texture: THREE.Texture | null;
  isSelected: boolean;
  isTransparent: boolean;
  onStartDrag: (e: ThreeEvent<PointerEvent>) => void;
}) {
  const [sx, sy, sz] = slab.size;
  const woodMaterial = useProtectedWoodMaterial(texture, isTransparent);

  const geometry = useMemo(() => {
    const g = new THREE.BoxGeometry(sx, sy, sz);
    const pos = g.attributes.position;
    const norm = g.attributes.normal;
    const uv = g.attributes.uv;

    // La textura fuente (ignis-terra-lenga-finger.jpg) tiene la veta vertical (a lo largo de V)
    // y cubre ~60 cm de ancho × ~160 cm de largo por repetición para mantener listones a escala real.
    const tileAcrossCm = 65;
    const tileAlongCm = 165;

    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i);
      const py = pos.getY(i);
      const pz = pos.getZ(i);
      const nx = Math.abs(norm.getX(i));
      const ny = Math.abs(norm.getY(i));

      if (ny > 0.5) {
        // Caras superior e inferior
        if (slab.grainAxis === 'x') {
          uv.setXY(i, (pz + sz / 2) / tileAcrossCm, (px + sx / 2) / tileAlongCm);
        } else {
          uv.setXY(i, (px + sx / 2) / tileAcrossCm, (pz + sz / 2) / tileAlongCm);
        }
      } else if (nx > 0.5) {
        // Cantos izquierdo / derecho
        uv.setXY(i, (py + sy / 2) / tileAcrossCm, (pz + sz / 2) / tileAlongCm);
      } else {
        // Cantos frontal / trasero (veta a lo largo de X)
        uv.setXY(i, (py + sy / 2) / tileAcrossCm, (px + sx / 2) / tileAlongCm);
      }
    }
    uv.needsUpdate = true;
    return g;
  }, [sx, sy, sz, slab.grainAxis]);

  useEffect(() => {
    return () => {
      geometry.dispose();
    };
  }, [geometry]);

  return (
    <mesh
      position={slab.center}
      geometry={geometry}
      castShadow={!isTransparent}
      receiveShadow={!isTransparent}
      onPointerDown={onStartDrag}
    >
      <primitive object={woodMaterial} attach="material" />
      {(isTransparent || isSelected) && (
        <Edges
          key={`edges-${sx.toFixed(1)}-${sy.toFixed(1)}-${sz.toFixed(1)}`}
          scale={1.002}
          threshold={15}
          color={isSelected ? '#f97316' : '#555555'}
        />
      )}
    </mesh>
  );
}

function SupportLeg3D({
  leg,
  texture,
  isSelected,
  isTransparent,
  onStartDrag,
}: {
  leg: AuxSupportLegLocal;
  texture: THREE.Texture | null;
  isSelected: boolean;
  isTransparent: boolean;
  onStartDrag: (e: ThreeEvent<PointerEvent>) => void;
}) {
  const [sx, sy, sz] = leg.size;
  const woodMaterial = useProtectedWoodMaterial(texture, isTransparent);

  const woodGeometry = useMemo(() => {
    if (leg.kind !== 'wood_panel') return null;
    const g = new THREE.BoxGeometry(sx, sy, sz);
    const pos = g.attributes.position;
    const norm = g.attributes.normal;
    const uv = g.attributes.uv;
    const tileAcrossCm = 65;
    const tileAlongCm = 165;

    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i);
      const py = pos.getY(i);
      const pz = pos.getZ(i);
      const nx = Math.abs(norm.getX(i));
      const ny = Math.abs(norm.getY(i));
      if (nx > 0.5) {
        uv.setXY(i, (pz + sz / 2) / tileAcrossCm, (py + sy / 2) / tileAlongCm);
      } else if (ny > 0.5) {
        uv.setXY(i, (px + sx / 2) / tileAcrossCm, (pz + sz / 2) / tileAlongCm);
      } else {
        uv.setXY(i, (px + sx / 2) / tileAcrossCm, (py + sy / 2) / tileAlongCm);
      }
    }
    uv.needsUpdate = true;
    return g;
  }, [leg.kind, sx, sy, sz]);

  useEffect(() => {
    return () => {
      if (woodGeometry) woodGeometry.dispose();
    };
  }, [woodGeometry]);

  if (leg.kind === 'wood_panel' && woodGeometry) {
    return (
      <mesh
        position={leg.center}
        geometry={woodGeometry}
        castShadow={!isTransparent}
        receiveShadow={!isTransparent}
        onPointerDown={onStartDrag}
      >
        <primitive object={woodMaterial} attach="material" />
        {(isTransparent || isSelected) && (
          <Edges
            key={`leg-edges-${sx.toFixed(1)}-${sy.toFixed(1)}-${sz.toFixed(1)}`}
            scale={1.002}
            threshold={15}
            color={isSelected ? '#f97316' : '#555555'}
          />
        )}
      </mesh>
    );
  }

  // Marco metálico rectangular negro mate (tubo cuadrado 4x4 cm)
  const tube = 4.0;
  const span = leg.plane === 'yz' ? sz : sx;
  const halfSpan = Math.max(tube, span / 2 - tube / 2);
  const h = sy;
  const metalProps = {
    color: isTransparent ? '#475569' : '#1b1e23',
    metalness: isTransparent ? 0.1 : 0.78,
    roughness: isTransparent ? 0.2 : 0.34,
    transparent: isTransparent,
    opacity: isTransparent ? 0.4 : 1,
    depthWrite: !isTransparent,
  };

  return (
    <group
      position={leg.center}
      rotation={[0, leg.plane === 'yz' ? Math.PI / 2 : 0, 0]}
      onPointerDown={onStartDrag}
    >
      {/* Dos pilares verticales */}
      <mesh position={[-halfSpan, 0, 0]} castShadow={!isTransparent} receiveShadow={!isTransparent}>
        <boxGeometry args={[tube, h, tube]} />
        <meshStandardMaterial {...metalProps} />
        {isSelected && <Edges scale={1.01} color="#f97316" />}
      </mesh>
      <mesh position={[halfSpan, 0, 0]} castShadow={!isTransparent} receiveShadow={!isTransparent}>
        <boxGeometry args={[tube, h, tube]} />
        <meshStandardMaterial {...metalProps} />
        {isSelected && <Edges scale={1.01} color="#f97316" />}
      </mesh>
      {/* Travesaño superior (apoyo bajo cubierta) */}
      <mesh position={[0, h / 2 - tube / 2, 0]} castShadow={!isTransparent} receiveShadow={!isTransparent}>
        <boxGeometry args={[span, tube, tube]} />
        <meshStandardMaterial {...metalProps} />
      </mesh>
      {/* Travesaño inferior (apoyo a piso) */}
      <mesh position={[0, -h / 2 + tube / 2, 0]} castShadow={!isTransparent} receiveShadow={!isTransparent}>
        <boxGeometry args={[span, tube, tube]} />
        <meshStandardMaterial {...metalProps} />
      </mesh>
    </group>
  );
}

export function KitchenAuxiliaryCountertop3D() {
  const isTransparent = useStore((s) => s.isTransparent);
  const {
    auxiliaryCountertops,
    activeAuxCountertopId,
    setActiveAuxCountertopId,
    draggingAuxCountertopId,
    setDraggingAuxCountertopId,
    cabinets,
    countertopConfig,
    qstoneCatalog,
    islandBackConfig,
    walls,
    architecturalElements,
    roomConfig,
  } = useKitchenStore();
  const adminTextures = useAdminStore((s) => s.textures);

  const woodTexturesMap = useMemo(() => {
    const map = new Map<string, string>();
    map.set(IGNIS_TERRA_LENGA_SPECS.textureId, IGNIS_TERRA_LENGA_SPECS.textureUrl);
    (adminTextures || []).forEach((t) => {
      if (t.category === 'cubiertas_madera' && (t.url || t.previewUrl)) {
        map.set(t.id, t.url || t.previewUrl);
      }
    });
    return map;
  }, [adminTextures]);

  // Sincronizar con la caché persistente a nivel de módulo sin condiciones de carrera
  const [loadedTextures, setLoadedTextures] = useState<Record<string, THREE.Texture>>({});

  const neededUrlsKey = useMemo(() => {
    const urls = new Set<string>();
    (auxiliaryCountertops || []).forEach((item) => {
      const url = woodTexturesMap.get(item.materialTextureId) || IGNIS_TERRA_LENGA_SPECS.textureUrl;
      if (url && !url.startsWith('#')) urls.add(url);
    });
    return Array.from(urls).sort().join('|');
  }, [auxiliaryCountertops, woodTexturesMap]);

  useEffect(() => {
    if (!neededUrlsKey) return;
    const urls = neededUrlsKey.split('|').filter(Boolean);
    let active = true;

    urls.forEach((url) => {
      const cached = auxWoodTextureCache.get(url);
      if (cached) {
        setLoadedTextures((prev) => (prev[url] === cached ? prev : { ...prev, [url]: cached }));
        return;
      }
      loadAuxWoodTexture(url).then((tex) => {
        if (active && tex) {
          setLoadedTextures((prev) => (prev[url] === tex ? prev : { ...prev, [url]: tex }));
        }
      });
    });

    return () => {
      active = false;
    };
  }, [neededUrlsKey]);

  useEffect(() => {
    return () => {
      if (document.body.style.cursor === 'grab' || document.body.style.cursor === 'grabbing') {
        document.body.style.cursor = 'auto';
      }
    };
  }, []);

  const runs = useMemo(() => {
    if (!auxiliaryCountertops || auxiliaryCountertops.length === 0) return [];
    return getAvailableRunsForAuxCountertop(
      cabinets,
      countertopConfig,
      walls,
      architecturalElements,
      roomConfig,
      islandBackConfig
    );
  }, [auxiliaryCountertops, cabinets, countertopConfig, walls, architecturalElements, roomConfig, islandBackConfig]);

  const stoneThicknessCm = useMemo(() => {
    const product =
      qstoneCatalog.find((p) => p.id === countertopConfig.selectedProductId) || qstoneCatalog[0];
    return (product?.thicknessMm || 20) / 10;
  }, [qstoneCatalog, countertopConfig.selectedProductId]);

  const resolvedList = useMemo(() => {
    if (!auxiliaryCountertops || auxiliaryCountertops.length === 0 || runs.length === 0) return [];
    return auxiliaryCountertops
      .map((item) =>
        resolveAuxiliaryCountertopGeometry(
          item,
          runs,
          islandBackConfig,
          countertopConfig,
          stoneThicknessCm
        )
      )
      .filter((r): r is NonNullable<typeof r> => r !== null);
  }, [auxiliaryCountertops, runs, islandBackConfig, countertopConfig, stoneThicknessCm]);

  if (resolvedList.length === 0) return null;

  const handleStartDrag = (itemId: string) => (e: ThreeEvent<PointerEvent>) => {
    if (e.button !== 0) return;
    const currentTool = useKitchenStore.getState().toolMode;
    if (currentTool.startsWith('place_') || currentTool === 'move_active' || currentTool === 'draw_wall') {
      return;
    }
    e.stopPropagation();
    setActiveAuxCountertopId(itemId);
    setDraggingAuxCountertopId(itemId);
    document.body.style.cursor = 'grabbing';
  };

  return (
    <group name="kitchen-auxiliary-countertops">
      {resolvedList.map((resolved) => {
        const { item } = resolved;
        const isSelected = activeAuxCountertopId === item.id;
        const isDraggingThis = draggingAuxCountertopId === item.id;
        const texUrl =
          woodTexturesMap.get(item.materialTextureId) || IGNIS_TERRA_LENGA_SPECS.textureUrl;
        const tex = auxWoodTextureCache.get(texUrl) || loadedTextures[texUrl] || null;
        const onStartDrag = handleStartDrag(item.id);

        return (
          <group
            key={item.id}
            position={resolved.groupPosition}
            rotation={[0, resolved.groupRotationY, 0]}
            onPointerOver={(e) => {
              e.stopPropagation();
              document.body.style.cursor = isDraggingThis ? 'grabbing' : 'grab';
            }}
            onPointerOut={() => {
              if (!useKitchenStore.getState().draggingAuxCountertopId) {
                document.body.style.cursor = 'auto';
              }
            }}
            onPointerUp={() => {
              if (useKitchenStore.getState().draggingAuxCountertopId === item.id) {
                setDraggingAuxCountertopId(null);
                document.body.style.cursor = 'grab';
              }
            }}
          >
            {/* Tableros de madera maciza / finger-joint 32mm */}
            {resolved.slabs.map((slab) => (
              <ScaledWoodSlabMesh
                key={slab.id}
                slab={slab}
                texture={tex}
                isSelected={isSelected}
                isTransparent={isTransparent}
                onStartDrag={onStartDrag}
              />
            ))}

            {/* Ángulos metálicos negros L bajo la cubierta fijados contra el mueble */}
            {resolved.brackets.map((brk) => (
              <MountingAngleBracket3D
                key={brk.id}
                bracket={brk}
                isTransparent={isTransparent}
              />
            ))}

            {/* Apoyo del extremo libre (pata panel madera o marco metálico negro) */}
            {resolved.supportLeg && (
              <SupportLeg3D
                leg={resolved.supportLeg}
                texture={tex}
                isSelected={isSelected}
                isTransparent={isTransparent}
                onStartDrag={onStartDrag}
              />
            )}
          </group>
        );
      })}
    </group>
  );
}
