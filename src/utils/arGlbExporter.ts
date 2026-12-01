import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';

export interface ArGlbExportResult {
  blob: Blob;
  sizeBytes: number;
  widthM: number;
  heightM: number;
  depthM: number;
  meshCount: number;
}

export interface ArGlbExportOptions {
  /** Resolución máxima (px) por textura embebida para mantener el GLB rápido en móviles */
  maxTextureSize?: number;
}

const CM_TO_METERS = 0.01;

function isSkippableObject(obj: THREE.Object3D): boolean {
  if (!obj.visible) return true;
  if (
    (obj as any).isLine ||
    (obj as any).isLineSegments ||
    (obj as any).isLineLoop ||
    (obj as any).isPoints ||
    (obj as any).isSprite ||
    (obj as any).isLight ||
    (obj as any).isCamera
  ) {
    return true;
  }

  const typeLower = (obj.type || '').toLowerCase();
  if (
    typeLower.includes('line') ||
    typeLower.includes('helper') ||
    typeLower.includes('text')
  ) {
    return true;
  }

  const nameLower = (obj.name || '').toLowerCase();
  if (
    nameLower.includes('cota') ||
    nameLower.includes('dimension') ||
    nameLower.includes('helper') ||
    nameLower.includes('ghost') ||
    nameLower.includes('groundplane') ||
    nameLower.includes('selection')
  ) {
    return true;
  }

  return false;
}

function isSkippableMaterial(mat: THREE.Material | null | undefined): boolean {
  if (!mat) return true;
  if ((mat as any).isShaderMaterial || (mat as any).isRawShaderMaterial) {
    return true;
  }
  // Etiquetas y placas de cotas flotantes en Cabinet.tsx usan depthTest: false
  if (mat.depthTest === false) {
    return true;
  }
  return false;
}

function createExportSafeTexture(
  sourceTex: THREE.Texture,
  maxSize: number,
  cache: Map<THREE.Texture, THREE.Texture | null>,
  disposables: THREE.Texture[]
): THREE.Texture | null {
  if (cache.has(sourceTex)) {
    return cache.get(sourceTex) ?? null;
  }

  const img = sourceTex.image as
    | HTMLImageElement
    | HTMLCanvasElement
    | ImageBitmap
    | undefined;

  if (!img) {
    cache.set(sourceTex, null);
    return null;
  }

  const naturalWidth =
    ('naturalWidth' in img && img.naturalWidth) || img.width || 0;
  const naturalHeight =
    ('naturalHeight' in img && img.naturalHeight) || img.height || 0;

  if (naturalWidth <= 0 || naturalHeight <= 0) {
    cache.set(sourceTex, null);
    return null;
  }

  try {
    const scale = Math.min(1, maxSize / Math.max(naturalWidth, naturalHeight));
    const targetW = Math.max(1, Math.round(naturalWidth * scale));
    const targetH = Math.max(1, Math.round(naturalHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      cache.set(sourceTex, null);
      return null;
    }

    ctx.drawImage(img as CanvasImageSource, 0, 0, targetW, targetH);

    // Verificar que el canvas no esté contaminado por CORS antes de pasarlo a GLTFExporter
    ctx.getImageData(0, 0, 1, 1);

    const safeTex = new THREE.CanvasTexture(canvas);
    safeTex.wrapS = sourceTex.wrapS;
    safeTex.wrapT = sourceTex.wrapT;
    safeTex.repeat.copy(sourceTex.repeat);
    safeTex.offset.copy(sourceTex.offset);
    safeTex.center.copy(sourceTex.center);
    safeTex.rotation = sourceTex.rotation;
    safeTex.flipY = sourceTex.flipY;
    safeTex.colorSpace = sourceTex.colorSpace || THREE.SRGBColorSpace;
    safeTex.needsUpdate = true;

    cache.set(sourceTex, safeTex);
    disposables.push(safeTex);
    return safeTex;
  } catch {
    // Imagen cross-origin sin CORS: degradar limpiamente a color base del material
    cache.set(sourceTex, null);
    return null;
  }
}

function sanitizeMaterial(
  mat: THREE.Material,
  maxTextureSize: number,
  textureCache: Map<THREE.Texture, THREE.Texture | null>,
  disposableTextures: THREE.Texture[],
  disposableMaterials: THREE.Material[]
): THREE.MeshStandardMaterial {
  const anyMat = mat as any;
  const color =
    anyMat.color instanceof THREE.Color
      ? anyMat.color.clone()
      : new THREE.Color('#e2e8f0');

  let safeMap: THREE.Texture | null = null;
  if (anyMat.map instanceof THREE.Texture) {
    safeMap = createExportSafeTexture(
      anyMat.map,
      maxTextureSize,
      textureCache,
      disposableTextures
    );
  }

  const roughness =
    typeof anyMat.roughness === 'number'
      ? Math.max(0.05, Math.min(1, anyMat.roughness))
      : 0.65;
  const metalness =
    typeof anyMat.metalness === 'number'
      ? Math.max(0, Math.min(1, anyMat.metalness))
      : 0.05;
  const opacity = typeof mat.opacity === 'number' ? mat.opacity : 1;
  const transparent = Boolean(mat.transparent) || opacity < 0.99;

  const standardMat = new THREE.MeshStandardMaterial({
    color,
    map: safeMap,
    roughness,
    metalness,
    opacity,
    transparent,
    side: mat.side === THREE.DoubleSide ? THREE.DoubleSide : THREE.FrontSide,
  });

  if (anyMat.emissive instanceof THREE.Color && anyMat.emissiveIntensity > 0) {
    standardMat.emissive.copy(anyMat.emissive);
    standardMat.emissiveIntensity = Math.min(1, anyMat.emissiveIntensity);
  }

  disposableMaterials.push(standardMat);
  return standardMat;
}

/**
 * Sanitiza un grupo 3D de Arquify (unidades en cm), elimina cotas/aristas/overlays,
 * centra la planta en (X=0, Z=0), apoya la base exacta en el piso (Y=0)
 * y aplica escala 1:1 en metros (0.01) para exportar un archivo binario .glb listo para AR.
 */
export async function exportKitchenGroupToArGlb(
  sourceRoot: THREE.Object3D,
  options: ArGlbExportOptions = {}
): Promise<ArGlbExportResult> {
  const maxTextureSize = options.maxTextureSize ?? 512;

  sourceRoot.updateMatrixWorld(true);

  const rawGroupCm = new THREE.Group();
  rawGroupCm.name = 'arquify_kitchen_cm';

  const textureCache = new Map<THREE.Texture, THREE.Texture | null>();
  const disposableTextures: THREE.Texture[] = [];
  const disposableMaterials: THREE.Material[] = [];
  const disposableGeometries: THREE.BufferGeometry[] = [];

  let meshCount = 0;

  const collectCleanMeshes = (node: THREE.Object3D) => {
    if (isSkippableObject(node)) return;

    if ((node as THREE.Mesh).isMesh) {
      const mesh = node as THREE.Mesh;
      const geom = mesh.geometry;

      if (
        geom &&
        geom.attributes?.position &&
        geom.attributes.position.count > 0 &&
        !(geom as any).isEdgesGeometry
      ) {
        const rawMaterials = Array.isArray(mesh.material)
          ? mesh.material
          : [mesh.material];

        const hasValidMat = rawMaterials.some((m) => !isSkippableMaterial(m));
        if (hasValidMat) {
          const clonedGeom = geom.clone();
          disposableGeometries.push(clonedGeom);

          const cleanMat = Array.isArray(mesh.material)
            ? mesh.material.map((m) =>
                isSkippableMaterial(m)
                  ? sanitizeMaterial(
                      new THREE.MeshStandardMaterial({ color: '#e2e8f0' }),
                      maxTextureSize,
                      textureCache,
                      disposableTextures,
                      disposableMaterials
                    )
                  : sanitizeMaterial(
                      m,
                      maxTextureSize,
                      textureCache,
                      disposableTextures,
                      disposableMaterials
                    )
              )
            : sanitizeMaterial(
                mesh.material,
                maxTextureSize,
                textureCache,
                disposableTextures,
                disposableMaterials
              );

          const cleanMesh = new THREE.Mesh(clonedGeom, cleanMat);
          cleanMesh.name = mesh.name || `part_${meshCount}`;
          // Conservar transformación absoluta exacta del mesh en el mundo (en cm)
          cleanMesh.applyMatrix4(mesh.matrixWorld);
          cleanMesh.updateMatrixWorld(true);

          rawGroupCm.add(cleanMesh);
          meshCount += 1;
        }
      }
    }

    for (const child of node.children) {
      collectCleanMeshes(child);
    }
  };

  try {
    collectCleanMeshes(sourceRoot);

    if (meshCount === 0) {
      throw new Error('No se encontraron módulos 3D visibles para exportar a Realidad Aumentada.');
    }

    rawGroupCm.updateMatrixWorld(true);
    const bboxCm = new THREE.Box3().setFromObject(rawGroupCm);
    const sizeCm = new THREE.Vector3();
    const centerCm = new THREE.Vector3();
    bboxCm.getSize(sizeCm);
    bboxCm.getCenter(centerCm);

    // Centrar en planta (X=0, Z=0) y apoyar exactamente sobre el piso Y=0
    rawGroupCm.position.set(-centerCm.x, -bboxCm.min.y, -centerCm.z);

    // Convertir de centímetros (Arquify) a metros (glTF / WebXR / Quick Look / Scene Viewer)
    const arMetersScene = new THREE.Scene();
    arMetersScene.name = 'ArquifyKitchenAR';
    const metersRoot = new THREE.Group();
    metersRoot.name = 'KitchenRoot_1to1_Meters';
    metersRoot.scale.set(CM_TO_METERS, CM_TO_METERS, CM_TO_METERS);
    metersRoot.add(rawGroupCm);
    arMetersScene.add(metersRoot);
    arMetersScene.updateMatrixWorld(true);

    const exporter = new GLTFExporter();
    const arrayBuffer = await new Promise<ArrayBuffer>((resolve, reject) => {
      exporter.parse(
        arMetersScene,
        (result) => {
          if (result instanceof ArrayBuffer) {
            resolve(result);
          } else {
            reject(new Error('GLTFExporter no devolvió formato binario .glb'));
          }
        },
        (err) => {
          reject(err instanceof Error ? err : new Error(String(err)));
        },
        {
          binary: true,
          onlyVisible: true,
          maxTextureSize,
        }
      );
    });

    const blob = new Blob([arrayBuffer], { type: 'model/gltf-binary' });

    return {
      blob,
      sizeBytes: blob.size,
      widthM: Math.round(sizeCm.x * CM_TO_METERS * 100) / 100,
      heightM: Math.round(sizeCm.y * CM_TO_METERS * 100) / 100,
      depthM: Math.round(sizeCm.z * CM_TO_METERS * 100) / 100,
      meshCount,
    };
  } finally {
    disposableGeometries.forEach((g) => g.dispose());
    disposableMaterials.forEach((m) => m.dispose());
    disposableTextures.forEach((t) => t.dispose());
  }
}
