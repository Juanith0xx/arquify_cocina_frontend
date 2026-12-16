import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useKitchenStore } from '../../store/kitchenStore';
import { useAdminStore } from '../../store/adminStore';
import { useStore } from '../../store';
import { detectContinuousCabinetRuns, computeIslandBackPanelEndTrimsMm, computeLateralRegruesoDropCm } from '../../utils/countertopNesting';
import { Board } from '../Board';
import { Edges } from '@react-three/drei';
import {
  computeCountertopTextureMetrics,
  CountertopTextureMetrics,
  createRealScaleCountertopBoxGeometry,
} from './KitchenCountertop3D';
import {
  RibbedCladdingSpec,
  createRibbedPbrTextureBundle,
  resolveRibbedCladdingSpec,
} from '../../utils/ribbedCladdingTextures';

function IslandRibbedBoxMesh({
  position,
  args,
  spec,
  xOffsetCm = 0,
  isTransparent,
}: {
  position: [number, number, number];
  args: [number, number, number];
  spec: RibbedCladdingSpec;
  xOffsetCm?: number;
  isTransparent: boolean;
}) {
  const [w, h, d] = args;
  const bundle = useMemo(
    () => (isTransparent ? null : createRibbedPbrTextureBundle(spec, w, h, xOffsetCm)),
    [spec, w, h, xOffsetCm, isTransparent]
  );

  useEffect(() => {
    return () => {
      bundle?.dispose();
    };
  }, [bundle]);

  const materials = useMemo(() => {
    if (isTransparent) {
      const glassMat = new THREE.MeshStandardMaterial({
        color: '#cbd5e1',
        roughness: 0.1,
        metalness: 0.05,
        transparent: true,
        opacity: 0.3,
        depthWrite: false,
      });
      return [glassMat, glassMat, glassMat, glassMat, glassMat, glassMat];
    }
    const faceMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: bundle?.map || null,
      normalMap: bundle?.normalMap || null,
      normalScale: bundle?.normalScale || new THREE.Vector2(1.4, 1.4),
      roughnessMap: bundle?.roughnessMap || null,
      roughness: 1.0,
      metalness: 0.04,
    });
    const edgeMat = new THREE.MeshStandardMaterial({
      color: spec.baseColor,
      roughness: spec.roughnessSlat,
      metalness: 0.04,
    });
    // BoxGeometry material order: +X, -X, +Y, -Y, +Z, -Z (cara exterior de isla es -Z / +Z)
    return [edgeMat, edgeMat, edgeMat, edgeMat, faceMat, faceMat];
  }, [bundle, isTransparent, spec.baseColor, spec.roughnessSlat]);

  useEffect(() => {
    return () => {
      const unique = new Set(materials);
      unique.forEach((m) => m.dispose());
    };
  }, [materials]);

  return (
    <mesh
      position={position}
      material={materials}
      castShadow={!isTransparent}
      receiveShadow={!isTransparent}
    >
      <boxGeometry args={[w, h, d]} />
      {isTransparent && <Edges threshold={25} color="#555555" />}
    </mesh>
  );
}

function IslandStoneBoxMesh({
  position,
  args,
  metrics,
  xOffsetCm = 0,
  isTransparent,
  stoneTexture,
  stoneColor,
  stoneRoughness,
}: {
  position: [number, number, number];
  args: [number, number, number];
  metrics: CountertopTextureMetrics;
  xOffsetCm?: number;
  isTransparent: boolean;
  stoneTexture: THREE.Texture | null;
  stoneColor: string;
  stoneRoughness: number;
}) {
  const [w, h, d] = args;
  const geom = useMemo(
    () => createRealScaleCountertopBoxGeometry(w, h, d, metrics, xOffsetCm),
    [w, h, d, metrics.imgWidthCm, metrics.imgHeightCm, metrics.isPortrait, xOffsetCm]
  );

  useEffect(() => {
    return () => {
      geom.dispose();
    };
  }, [geom]);

  return (
    <mesh position={position} geometry={geom} castShadow={!isTransparent} receiveShadow={!isTransparent}>
      <meshStandardMaterial
        key={`${isTransparent ? 'transp' : 'solid'}-${stoneTexture ? stoneTexture.uuid : 'notex'}`}
        color={isTransparent ? '#cbd5e1' : (stoneTexture ? '#ffffff' : stoneColor)}
        map={isTransparent ? null : stoneTexture}
        roughness={isTransparent ? 0.1 : stoneRoughness}
        metalness={0.05}
        transparent={isTransparent}
        opacity={isTransparent ? 0.3 : 1}
        depthWrite={!isTransparent}
      />
      <Edges threshold={25} color={isTransparent ? '#555555' : '#94a3b8'} />
    </mesh>
  );
}

export function KitchenIslandBackPanel() {
  const isTransparent = useStore((s) => s.isTransparent);
  const cabinets = useKitchenStore((s) => s.cabinets);
  const countertopConfig = useKitchenStore((s) => s.countertopConfig);
  const islandBackConfig = useKitchenStore((s) => s.islandBackConfig);
  const qstoneCatalog = useKitchenStore((s) => s.qstoneCatalog);
  const walls = useKitchenStore((s) => s.walls);
  const architecturalElements = useKitchenStore((s) => s.architecturalElements);
  const roomConfig = useKitchenStore((s) => s.roomConfig);
  const socleHeight = useKitchenStore((s) => s.socleHeight ?? 10);
  const socleFinish = useKitchenStore((s) => s.socleFinish || 'aluminum');
  const adminTextures = useAdminStore((s) => s.textures);

  const islandRuns = useMemo(() => {
    if (!islandBackConfig?.enabled) return [];
    return detectContinuousCabinetRuns(cabinets, countertopConfig, walls, architecturalElements, roomConfig, islandBackConfig)
      .filter((r) => r.type === 'island');
  }, [cabinets, countertopConfig, islandBackConfig, walls, architecturalElements, roomConfig]);

  const product = useMemo(() => {
    return qstoneCatalog.find((p) => p.id === countertopConfig.selectedProductId) || qstoneCatalog[0];
  }, [qstoneCatalog, countertopConfig.selectedProductId]);

  const [stoneTexture, setStoneTexture] = useState<THREE.Texture | null>(null);
  const [textureImgSize, setTextureImgSize] = useState<{ w: number; h: number } | null>(null);
  const stoneTextureRef = useRef<THREE.Texture | null>(null);

  useEffect(() => {
    stoneTextureRef.current = stoneTexture;
  }, [stoneTexture]);

  useEffect(() => {
    return () => {
      if (stoneTextureRef.current) {
        stoneTextureRef.current.dispose();
        stoneTextureRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    let isActive = true;
    const url = product?.textureUrl;

    if (!url || url.startsWith('#')) {
      setStoneTexture((prev) => {
        if (prev) prev.dispose();
        return null;
      });
      setTextureImgSize(null);
      return;
    }

    const loader = new THREE.TextureLoader();
    loader.setCrossOrigin('anonymous');
    loader.load(
      url,
      (tex) => {
        if (!isActive) {
          tex.dispose();
          return;
        }
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(1, 1);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = 4;
        tex.needsUpdate = true;

        const img = tex.image as { naturalWidth?: number; naturalHeight?: number; width?: number; height?: number } | undefined;
        const imgW = img?.naturalWidth || img?.width || 0;
        const imgH = img?.naturalHeight || img?.height || 0;
        setTextureImgSize(imgW > 0 && imgH > 0 ? { w: imgW, h: imgH } : null);
        setStoneTexture((prev) => {
          if (prev && prev !== tex) prev.dispose();
          return tex;
        });
      },
      undefined,
      () => {
        if (!isActive) return;
        setStoneTexture((prev) => {
          if (prev) prev.dispose();
          return null;
        });
        setTextureImgSize(null);
      }
    );

    return () => {
      isActive = false;
    };
  }, [product?.textureUrl]);

  const stoneTextureMetrics = useMemo(
    () =>
      computeCountertopTextureMetrics(
        product?.sheetWidthMm,
        product?.sheetHeightMm,
        textureImgSize?.w,
        textureImgSize?.h
      ),
    [product?.sheetWidthMm, product?.sheetHeightMm, textureImgSize?.w, textureImgSize?.h]
  );

  const isCountertopMaterial = islandBackConfig?.materialType === 'countertop';
  const backRibbedSpec = useMemo(
    () => (!isCountertopMaterial ? resolveRibbedCladdingSpec(islandBackConfig?.decorativeColor, adminTextures) : null),
    [isCountertopMaterial, islandBackConfig?.decorativeColor, adminTextures]
  );

  if (!islandBackConfig?.enabled || islandRuns.length === 0) {
    return null;
  }

  // Regla estricta: Si es cubierta, forzar hasta el piso
  const effectiveHeightMode = isCountertopMaterial ? 'to_floor' : islandBackConfig.heightMode;

  const stoneColor = product?.colorHex || '#F4F5F8';
  const stoneRoughness = product?.materialType === 'quarzo' ? 0.18 : 0.4;
  const stoneThicknessCm = (product?.thicknessMm || 20) / 10;

  return (
    <group name="kitchenIslandBackPanels">
      {islandRuns.map((run) => {
        if (!run.cabinets || run.cabinets.length === 0) return null;
        const totalLengthCm = run.totalLengthMm / 10;
        const maxCabDepthCm = Math.max(...run.cabinets.map((c) => Number(c.depth) || 60));
        const hasMixedDepth = run.cabinets.some(
          (c) => Math.abs((Number(c.depth) || 60) - maxCabDepthCm) > 0.5
        );
        const steppedLayoutMode = islandBackConfig.steppedLayoutMode || 'stepped';
        const useSteppedMode = hasMixedDepth && steppedLayoutMode === 'stepped';
        const cabTopY = (run.heightMm || 850) / 10;
        const safeDecorativeColor = islandBackConfig.decorativeColor || '#FFFFFF';
        const safeDecorativeMaterial = islandBackConfig.decorativeMaterial || 'melamina';

        let panelHeightCm: number;
        let panelCenterY: number;

        if (effectiveHeightMode === 'to_floor') {
          // Cubre completo desde el suelo (Y=0) hasta la cara inferior de la cubierta
          panelHeightCm = cabTopY;
          panelCenterY = panelHeightCm / 2;
        } else {
          // Con zócalo libre calibrado dinámicamente según altura global
          const socleGapCm = socleHeight;
          panelHeightCm = Math.max(10, cabTopY - socleGapCm);
          panelCenterY = socleGapCm + panelHeightCm / 2;
        }

        const thicknessCm = isCountertopMaterial
          ? stoneThicknessCm
          : (islandBackConfig.thicknessCm || 1.8);

        // Posición local relativa al centro de la corrida (run.centerWorld)
        // Frente común de la isla en +maxCabDepthCm / 2; trasera del más profundo en -maxCabDepthCm / 2
        const localZ = -maxCabDepthCm / 2 - thicknessCm / 2;

        const maxMonolithicLenCm = isCountertopMaterial ? 320 : 244;

        // Material y dimensiones para la placa perpendicular de quiebre (cuando useSteppedMode === true)
        const stepReturnMode = islandBackConfig.stepReturnMaterialMode || 'same_as_back';
        const isReturnCountertop =
          stepReturnMode === 'countertop' ||
          (stepReturnMode === 'same_as_back' && isCountertopMaterial);
        const returnThicknessCm = isReturnCountertop
          ? stoneThicknessCm
          : (islandBackConfig.thicknessCm || 1.8);
        const returnDecorativeColor =
          stepReturnMode === 'decorative'
            ? (islandBackConfig.stepReturnDecorativeColor || safeDecorativeColor)
            : safeDecorativeColor;
        const returnDecorativeMaterial =
          stepReturnMode === 'decorative'
            ? (islandBackConfig.stepReturnDecorativeMaterial || safeDecorativeMaterial)
            : safeDecorativeMaterial;
        const returnHeightCm = isReturnCountertop ? cabTopY : panelHeightCm;
        const returnCenterY = isReturnCountertop ? cabTopY / 2 : panelCenterY;

        // Construcción de grupos consecutivos por profundidad y retornos perpendiculares proyectando posición real de cada módulo
        const leftCoverThickCm = (run.leftCoverThickMm || 0) / 10;
        const rightCoverThickCm = (run.rightCoverThickMm || 0) / 10;
        const { leftTrimMm, rightTrimMm } = computeIslandBackPanelEndTrimsMm(
          run,
          countertopConfig,
          islandBackConfig
        );
        const leftTrimCm = leftTrimMm / 10;
        const rightTrimCm = rightTrimMm / 10;
        const backLeftCoverExtCm = Math.max(0, leftCoverThickCm - leftTrimCm);
        const backRightCoverExtCm = Math.max(0, rightCoverThickCm - rightTrimCm);
        const penExtLeftCm = (run.peninsulaBackExtLeftMm || 0) / 10;
        const penExtRightCm = (run.peninsulaBackExtRightMm || 0) / 10;
        const flatBackLeftX = -totalLengthCm / 2 + leftTrimCm - penExtLeftCm;
        const flatBackRightX = totalLengthCm / 2 - rightTrimCm + penExtRightCm;
        const flatBackLengthCm = Math.max(0.1, flatBackRightX - flatBackLeftX);
        const flatBackCenterX = (flatBackLeftX + flatBackRightX) / 2;
        const effectiveNeedsSplits = flatBackLengthCm > maxMonolithicLenCm;
        const uRunX = Math.cos(run.rotation || 0);
        const uRunZ = -Math.sin(run.rotation || 0);
        const projectCabCenterRelX = (cab: { position?: [number, number, number] }) =>
          ((cab.position?.[0] ?? 0) - run.centerWorld[0]) * uRunX +
          ((cab.position?.[2] ?? 0) - run.centerWorld[2]) * uRunZ;

        const depthGroups: {
          depthCm: number;
          xLeft: number;
          xRight: number;
          cabinets: { id: string; xLeft: number; xRight: number }[];
        }[] = [];

        if (useSteppedMode) {
          run.cabinets.forEach((cab, idx) => {
            const cabD = cab.depth || 60;
            const relX = projectCabCenterRelX(cab);
            const rawLeft = relX - cab.width / 2;
            const rawRight = relX + cab.width / 2;

            const xLeft = idx === 0 ? rawLeft - backLeftCoverExtCm - penExtLeftCm : rawLeft;
            const xRight = idx === run.cabinets.length - 1 ? rawRight + backRightCoverExtCm + penExtRightCm : rawRight;

            const prev = depthGroups[depthGroups.length - 1];
            if (prev && Math.abs(prev.depthCm - cabD) <= 0.5) {
              prev.xRight = xRight;
              prev.cabinets.push({ id: cab.id, xLeft: rawLeft, xRight });
            } else {
              depthGroups.push({
                depthCm: cabD,
                xLeft,
                xRight,
                cabinets: [{ id: cab.id, xLeft, xRight }],
              });
            }
          });
        }

        const groupRenderBounds = depthGroups.map((g) => ({
          xLeft: g.xLeft,
          xRight: g.xRight,
        }));

        const stepReturns: {
          key: string;
          centerX: number;
          centerZ: number;
          depthZ: number;
          trascaraFace: number;
          socleX: number;
          socleCenterZ: number;
          socleDepthZ: number;
        }[] = [];

        if (useSteppedMode) {
          for (let i = 0; i < depthGroups.length - 1; i++) {
            const leftG = depthGroups[i];
            const rightG = depthGroups[i + 1];
            const xJ = leftG.depthCm > rightG.depthCm ? leftG.xRight : rightG.xLeft;
            const rearZLeft = maxCabDepthCm / 2 - leftG.depthCm;
            const rearZRight = maxCabDepthCm / 2 - rightG.depthCm;

            if (leftG.depthCm > rightG.depthCm) {
              // Izquierda más profunda: retorno adosado al costado derecho de leftG [xJ, xJ + returnThicknessCm]
              groupRenderBounds[i + 1].xLeft += returnThicknessCm;
              const zMin = rearZLeft - thicknessCm;
              const zMax = rearZRight;
              stepReturns.push({
                key: `step-return-${run.id}-${i}`,
                centerX: xJ + returnThicknessCm / 2,
                centerZ: (zMin + zMax) / 2,
                depthZ: Math.max(0.5, zMax - zMin),
                trascaraFace: 1, // Cara -X interior adosada al costado derecho de leftG
                socleX: xJ - 0.6,
                socleCenterZ: (rearZLeft + 2 + rearZRight + 2) / 2,
                socleDepthZ: Math.max(0.5, (rearZRight + 2) - (rearZLeft + 2)),
              });
            } else if (rightG.depthCm > leftG.depthCm) {
              // Derecha más profunda: retorno adosado al costado izquierdo de rightG [xJ - returnThicknessCm, xJ]
              groupRenderBounds[i].xRight -= returnThicknessCm;
              const zMin = rearZRight - thicknessCm;
              const zMax = rearZLeft;
              stepReturns.push({
                key: `step-return-${run.id}-${i}`,
                centerX: xJ - returnThicknessCm / 2,
                centerZ: (zMin + zMax) / 2,
                depthZ: Math.max(0.5, zMax - zMin),
                trascaraFace: 0, // Cara +X interior adosada al costado izquierdo de rightG
                socleX: xJ + 0.6,
                socleCenterZ: (rearZRight + 2 + rearZLeft + 2) / 2,
                socleDepthZ: Math.max(0.5, (rearZLeft + 2) - (rearZRight + 2)),
              });
            }
          }
        }

        const renderStoneBox = (
          key: string,
          position: [number, number, number],
          args: [number, number, number],
          xOffsetCm = 0
        ) => (
          <IslandStoneBoxMesh
            key={key}
            position={position}
            args={args}
            metrics={stoneTextureMetrics}
            xOffsetCm={xOffsetCm}
            isTransparent={isTransparent}
            stoneTexture={stoneTexture}
            stoneColor={stoneColor}
            stoneRoughness={stoneRoughness}
          />
        );

        const renderRibbedBox = (
          key: string,
          position: [number, number, number],
          args: [number, number, number],
          xOffsetCm = 0
        ) =>
          backRibbedSpec ? (
            <IslandRibbedBoxMesh
              key={key}
              position={position}
              args={args}
              spec={backRibbedSpec}
              xOffsetCm={xOffsetCm}
              isTransparent={isTransparent}
            />
          ) : null;

        // Los costados laterales y placas de retorno perpendiculares nunca usan ripado (solo la placa exterior)
        const nonRibbedSideColor = backRibbedSpec
          ? backRibbedSpec.baseColor
          : islandBackConfig.decorativeColor;
        const nonRibbedReturnColor =
          backRibbedSpec && stepReturnMode === 'same_as_back'
            ? backRibbedSpec.baseColor
            : returnDecorativeColor;

        return (
          <group
            key={`island-back-${run.id}`}
            position={[run.centerWorld[0], 0, run.centerWorld[2]]}
            rotation={[0, run.rotation, 0]}
          >
            {useSteppedMode ? (
              <>
                {/* === TRAMOS TRASEROS ESCALONADOS SEGÚN PROFUNDIDAD REAL DE CADA GRUPO === */}
                {depthGroups.map((group, gIdx) => {
                  const bounds = groupRenderBounds[gIdx];
                  const effLen = bounds.xRight - bounds.xLeft;
                  if (effLen <= 0.2) return null;
                  const groupRearZ = maxCabDepthCm / 2 - group.depthCm;
                  const groupPanelZ = groupRearZ - thicknessCm / 2;
                  const groupNeedsSplits = effLen > maxMonolithicLenCm;

                  if (!groupNeedsSplits) {
                    const centerX = (bounds.xLeft + bounds.xRight) / 2;
                    return isCountertopMaterial ? (
                      renderStoneBox(
                        `stone-step-grp-${run.id}-${gIdx}`,
                        [centerX, panelCenterY, groupPanelZ],
                        [effLen, panelHeightCm, thicknessCm]
                      )
                    ) : backRibbedSpec ? (
                      renderRibbedBox(
                        `rib-step-grp-${run.id}-${gIdx}`,
                        [centerX, panelCenterY, groupPanelZ],
                        [effLen, panelHeightCm, thicknessCm],
                        Math.max(0, bounds.xLeft - flatBackLeftX)
                      )
                    ) : (
                      <Board
                        key={`dec-step-grp-${run.id}-${gIdx}`}
                        position={[centerX, panelCenterY, groupPanelZ]}
                        args={[effLen, panelHeightCm, thicknessCm]}
                        color={safeDecorativeColor}
                        textureUrl={
                          safeDecorativeColor.startsWith('#')
                            ? undefined
                            : safeDecorativeColor
                        }
                        materialType={safeDecorativeMaterial}
                        isFrontPanel={true}
                        hplBalancerOverride={true}
                        trascaraFaceOverride={4}
                        grainDirection={islandBackConfig.grainDirection || 'vertical'}
                      />
                    );
                  }

                  return (
                    <group key={`step-grp-split-${run.id}-${gIdx}`}>
                      {group.cabinets.map((cabSeg, cIdx) => {
                        const segLeft = Math.max(bounds.xLeft, cabSeg.xLeft);
                        const segRight = Math.min(bounds.xRight, cabSeg.xRight);
                        const segLen = segRight - segLeft;
                        if (segLen <= 0.2) return null;
                        const segCenterX = (segLeft + segRight) / 2;
                        return isCountertopMaterial ? (
                          renderStoneBox(
                            `stone-step-seg-${cabSeg.id}-${cIdx}`,
                            [segCenterX, panelCenterY, groupPanelZ],
                            [Math.max(0.1, segLen - 0.04), panelHeightCm, thicknessCm]
                          )
                        ) : backRibbedSpec ? (
                          renderRibbedBox(
                            `rib-step-seg-${cabSeg.id}-${cIdx}`,
                            [segCenterX, panelCenterY, groupPanelZ],
                            [Math.max(0.1, segLen - 0.02), panelHeightCm, thicknessCm],
                            Math.max(0, segLeft - flatBackLeftX)
                          )
                        ) : (
                          <Board
                            key={`dec-step-seg-${cabSeg.id}-${cIdx}`}
                            position={[segCenterX, panelCenterY, groupPanelZ]}
                            args={[Math.max(0.1, segLen - 0.02), panelHeightCm, thicknessCm]}
                            color={safeDecorativeColor}
                            textureUrl={
                              safeDecorativeColor.startsWith('#')
                                ? undefined
                                : safeDecorativeColor
                            }
                            materialType={safeDecorativeMaterial}
                            isFrontPanel={true}
                            hplBalancerOverride={true}
                            trascaraFaceOverride={4}
                            grainDirection={islandBackConfig.grainDirection || 'vertical'}
                          />
                        );
                      })}
                    </group>
                  );
                })}

                {/* === PLACAS PERPENDICULARES DE QUIEBRE / RETORNO ENTRE DISTINTAS PROFUNDIDADES === */}
                {stepReturns.map((ret) =>
                  isReturnCountertop ? (
                    renderStoneBox(
                      ret.key,
                      [ret.centerX, returnCenterY, ret.centerZ],
                      [returnThicknessCm, returnHeightCm, ret.depthZ]
                    )
                  ) : (
                    <Board
                      key={ret.key}
                      position={[ret.centerX, returnCenterY, ret.centerZ]}
                      args={[returnThicknessCm, returnHeightCm, ret.depthZ]}
                      color={nonRibbedReturnColor}
                      textureUrl={
                        nonRibbedReturnColor.startsWith('#')
                          ? undefined
                          : nonRibbedReturnColor
                      }
                      materialType={returnDecorativeMaterial}
                      isFrontPanel={true}
                      hplBalancerOverride={true}
                      trascaraFaceOverride={ret.trascaraFace}
                      grainDirection={islandBackConfig.grainDirection || 'vertical'}
                    />
                  )
                )}
              </>
            ) : isCountertopMaterial ? (
              // === TERMINACIÓN CUBIERTA (CUARZO / PIEDRA SINTERIZADA QSTONE) ===
              effectiveNeedsSplits ? (
                // Si excede 320cm, seccionado limpio según los módulos o tramos simétricos
                (() => {
                  let accumulatedX = flatBackLeftX;
                  return run.cabinets.map((cab, idx) => {
                    const segLen =
                      cab.width +
                      (idx === 0 ? backLeftCoverExtCm + penExtLeftCm : 0) +
                      (idx === run.cabinets.length - 1 ? backRightCoverExtCm + penExtRightCm : 0);
                    const segCenterX = accumulatedX + segLen / 2;
                    const segOffsetFromRightCm = Math.max(0, flatBackRightX - (accumulatedX + segLen));
                    accumulatedX += segLen;
                    return (
                      <group key={`stone-seg-${cab.id}-${idx}`} position={[segCenterX, panelCenterY, localZ]}>
                        <IslandStoneBoxMesh
                          position={[0, 0, 0]}
                          args={[segLen - 0.04, panelHeightCm, thicknessCm]}
                          metrics={stoneTextureMetrics}
                          xOffsetCm={segOffsetFromRightCm}
                          isTransparent={isTransparent}
                          stoneTexture={stoneTexture}
                          stoneColor={stoneColor}
                          stoneRoughness={stoneRoughness}
                        />
                      </group>
                    );
                  });
                })()
              ) : (
                // Monolítico continuo de una sola pieza (<= 3200 mm)
                <IslandStoneBoxMesh
                  position={[flatBackCenterX, panelCenterY, localZ]}
                  args={[flatBackLengthCm, panelHeightCm, thicknessCm]}
                  metrics={stoneTextureMetrics}
                  isTransparent={isTransparent}
                  stoneTexture={stoneTexture}
                  stoneColor={stoneColor}
                  stoneRoughness={stoneRoughness}
                />
              )
            ) : backRibbedSpec ? (
              // === TERMINACIÓN REVESTIMIENTO RIPADO VERTICAL (SOLO PLACA EXTERIOR) ===
              renderRibbedBox(
                `rib-flat-${run.id}`,
                [flatBackCenterX, panelCenterY, localZ],
                [flatBackLengthCm, panelHeightCm, thicknessCm],
                0
              )
            ) : (
              // === TERMINACIÓN DECORATIVA (MELAMINA / HPL DEL CONFIGURADOR) ===
              effectiveNeedsSplits ? (
                // Si excede 244cm, seccionado continuo en los módulos con el mismo decorativo
                (() => {
                  let accumulatedX = flatBackLeftX;
                  return run.cabinets.map((cab, idx) => {
                    const segLen =
                      cab.width +
                      (idx === 0 ? backLeftCoverExtCm + penExtLeftCm : 0) +
                      (idx === run.cabinets.length - 1 ? backRightCoverExtCm + penExtRightCm : 0);
                    const segCenterX = accumulatedX + segLen / 2;
                    accumulatedX += segLen;
                    return (
                      <Board
                        key={`dec-seg-${cab.id}-${idx}`}
                        position={[segCenterX, panelCenterY, localZ]}
                        args={[segLen - 0.02, panelHeightCm, thicknessCm]}
                        color={islandBackConfig.decorativeColor}
                        textureUrl={
                          islandBackConfig.decorativeColor.startsWith('#')
                            ? undefined
                            : islandBackConfig.decorativeColor
                        }
                        materialType={islandBackConfig.decorativeMaterial}
                        isFrontPanel={true}
                        hplBalancerOverride={true}
                        trascaraFaceOverride={4}
                        grainDirection={islandBackConfig.grainDirection || 'vertical'}
                      />
                    );
                  });
                })()
              ) : (
                // Monolítico continuo de una sola pieza corrida (<= 2440 mm)
                <Board
                  position={[flatBackCenterX, panelCenterY, localZ]}
                  args={[flatBackLengthCm, panelHeightCm, thicknessCm]}
                  color={islandBackConfig.decorativeColor}
                  textureUrl={
                    islandBackConfig.decorativeColor.startsWith('#')
                      ? undefined
                      : islandBackConfig.decorativeColor
                  }
                  materialType={islandBackConfig.decorativeMaterial}
                  isFrontPanel={true}
                  hplBalancerOverride={true}
                  trascaraFaceOverride={4}
                  grainDirection={islandBackConfig.grainDirection || 'vertical'}
                />
              )
            )}

            {/* Zócalo trasero continuo (o por tramos escalonados cuando difieren profundidades) */}
            {effectiveHeightMode === 'with_socle' && (() => {
              const isBlack = socleFinish === 'black';
              const defaultSocleColor = isBlack ? '#18181b' : '#e2e8f0';
              const socleColor = isBlack ? '#18181b' : (socleFinish === 'aluminum' ? '#e2e8f0' : (run.cabinets[0]?.socleColor || defaultSocleColor));
              const socleMetalness = isBlack ? 0.25 : 0.40;
              const socleRoughness = isBlack ? 0.70 : 0.28;
              const socleThickness = 1.2;
              const socleH = socleHeight;

              const renderSoclePiece = (
                key: string,
                position: [number, number, number],
                args: [number, number, number]
              ) => (
                <group key={key} position={position}>
                  {socleColor.startsWith('#') ? (
                    <mesh castShadow={!isTransparent} receiveShadow={!isTransparent}>
                      <boxGeometry args={args} />
                      <meshStandardMaterial
                        color={socleColor}
                        metalness={socleMetalness}
                        roughness={socleRoughness}
                        transparent={isTransparent}
                        opacity={isTransparent ? 0.3 : 1}
                        depthWrite={!isTransparent}
                      />
                      {isTransparent && <Edges threshold={25} color="#555555" />}
                    </mesh>
                  ) : (
                    <Board
                      position={[0, 0, 0]}
                      args={args}
                      color="#ffffff"
                      textureUrl={socleColor}
                      materialType={run.cabinets[0]?.socleMaterial || 'melamina'}
                    />
                  )}
                </group>
              );

              if (useSteppedMode) {
                return (
                  <group name="islandSteppedRearSocles">
                    {depthGroups.map((group, gIdx) => {
                      const socleLeft = gIdx === 0 ? group.xLeft + backLeftCoverExtCm : group.xLeft;
                      const socleRight =
                        gIdx === depthGroups.length - 1 ? group.xRight - backRightCoverExtCm : group.xRight;
                      const segLen = socleRight - socleLeft;
                      if (segLen <= 0.2) return null;
                      const groupRearZ = maxCabDepthCm / 2 - group.depthCm;
                      return renderSoclePiece(
                        `socle-step-grp-${run.id}-${gIdx}`,
                        [(socleLeft + socleRight) / 2, socleH / 2, groupRearZ + 2],
                        [segLen, socleH, socleThickness]
                      );
                    })}
                    {stepReturns.map((ret) =>
                      renderSoclePiece(
                        `socle-${ret.key}`,
                        [ret.socleX, socleH / 2, ret.socleCenterZ],
                        [socleThickness, socleH, ret.socleDepthZ]
                      )
                    )}
                  </group>
                );
              }

              const socleZ = -maxCabDepthCm / 2 + 2;
              const socleFlatLeft = -totalLengthCm / 2 + leftCoverThickCm - penExtLeftCm;
              const socleFlatRight = totalLengthCm / 2 - rightCoverThickCm + penExtRightCm;
              const socleFlatLen = Math.max(0.1, socleFlatRight - socleFlatLeft);
              const socleFlatCenterX = (socleFlatLeft + socleFlatRight) / 2;
              return renderSoclePiece(
                `socle-flat-${run.id}`,
                [socleFlatCenterX, socleH / 2, socleZ],
                [socleFlatLen, socleH, socleThickness]
              );
            })()}

            {/* === COSTADOS / LATERALES DECORATIVOS DE ISLA (MELAMINA / HPL / MDF LAMINADO) === */}
            {!isCountertopMaterial && islandBackConfig.sidesEnabled && (() => {
              const firstCab = run.cabinets[0];
              const lastCab = run.cabinets[run.cabinets.length - 1];
              const runOv = countertopConfig.runOverrides?.[run.id];
              const isWaterLeft =
                runOv?.waterfallLeft !== undefined
                  ? runOv.waterfallLeft
                  : (countertopConfig.islandWaterfallLeft ?? countertopConfig.waterfallLeft);
              const isWaterRight =
                runOv?.waterfallRight !== undefined
                  ? runOv.waterfallRight
                  : (countertopConfig.islandWaterfallRight ?? countertopConfig.waterfallRight);
              const sideLeft =
                islandBackConfig.sideLeftEnabled !== false &&
                !isWaterLeft &&
                !firstCab?.leftCoverPanel?.enabled &&
                !(run.isPeninsulaRun && !run.canWaterfallLeft);
              const sideRight =
                islandBackConfig.sideRightEnabled !== false &&
                !isWaterRight &&
                !lastCab?.rightCoverPanel?.enabled &&
                !(run.isPeninsulaRun && !run.canWaterfallRight);
              const sideDepthCm = islandBackConfig.sideDepthCm ?? maxCabDepthCm;
              const sideHeightMode = islandBackConfig.sideHeightMode || effectiveHeightMode;

              const leftRegruesoDropCm = computeLateralRegruesoDropCm(
                run,
                'left',
                countertopConfig,
                product
              );
              const rightRegruesoDropCm = computeLateralRegruesoDropCm(
                run,
                'right',
                countertopConfig,
                product
              );

              const baseSideBottomY = sideHeightMode === 'to_floor' ? 0 : socleHeight;
              const baseSideHeightCm = Math.max(10, cabTopY - baseSideBottomY);
              const leftSideHeightCm = Math.max(10, baseSideHeightCm - leftRegruesoDropCm);
              const leftSideCenterY = baseSideBottomY + leftSideHeightCm / 2;
              const rightSideHeightCm = Math.max(10, baseSideHeightCm - rightRegruesoDropCm);
              const rightSideCenterY = baseSideBottomY + rightSideHeightCm / 2;

              // Posición Z: El frente común de la isla está en +maxCabDepthCm/2 y el panel corre hacia el fondo
              const localSideZ = (maxCabDepthCm / 2) - (sideDepthCm / 2);
              const firstLeftEdge = firstCab
                ? projectCabCenterRelX(firstCab) - firstCab.width / 2
                : -totalLengthCm / 2;
              const lastRightEdge = lastCab
                ? projectCabCenterRelX(lastCab) + lastCab.width / 2
                : totalLengthCm / 2;
              const localLeftX = firstLeftEdge - thicknessCm / 2;
              const localRightX = lastRightEdge + thicknessCm / 2;

              return (
                <group name="islandDecorativeSidePanels">
                  {sideLeft && (
                    <Board
                      position={[localLeftX, leftSideCenterY, localSideZ]}
                      args={[thicknessCm, leftSideHeightCm, sideDepthCm]}
                      color={nonRibbedSideColor}
                      textureUrl={
                        nonRibbedSideColor.startsWith('#')
                          ? undefined
                          : nonRibbedSideColor
                      }
                      materialType={islandBackConfig.decorativeMaterial}
                      isFrontPanel={true}
                      grainDirection={islandBackConfig.grainDirection || 'vertical'}
                    />
                  )}

                  {sideRight && (
                    <Board
                      position={[localRightX, rightSideCenterY, localSideZ]}
                      args={[thicknessCm, rightSideHeightCm, sideDepthCm]}
                      color={nonRibbedSideColor}
                      textureUrl={
                        nonRibbedSideColor.startsWith('#')
                          ? undefined
                          : nonRibbedSideColor
                      }
                      materialType={islandBackConfig.decorativeMaterial}
                      isFrontPanel={true}
                      grainDirection={islandBackConfig.grainDirection || 'vertical'}
                    />
                  )}
                </group>
              );
            })()}
          </group>
        );
      })}
    </group>
  );
}
