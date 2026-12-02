import { get as idbGet, set as idbSet } from 'idb-keyval';

export interface ArModelPublishMetadata {
  projectName?: string;
  widthM: number;
  heightM: number;
  depthM: number;
  moduleCount: number;
  includeWalls: boolean;
}

export interface ArModelPublishResult {
  id: string;
  savedToCloud: boolean;
  viewerUrl: string;
  modelUrl: string;
  sizeBytes: number;
  baseUrl: string;
  cloudError?: string;
}

export interface ArModelRecord {
  id: string;
  projectName: string;
  modelUrl: string;
  sizeBytes: number;
  widthM: number | null;
  heightM: number | null;
  depthM: number | null;
  moduleCount: number;
  includeWalls: boolean;
  createdAt?: string;
  expiresAt?: string;
  isLocalFallback?: boolean;
}

interface LocalArCacheEntry {
  id: string;
  projectName: string;
  sizeBytes: number;
  widthM: number;
  heightM: number;
  depthM: number;
  moduleCount: number;
  includeWalls: boolean;
  createdAt: string;
  blob: Blob;
}

const LOCAL_IDB_PREFIX = 'arquify_ar_model_';

function getApiBaseUrl(): string {
  const metaEnv = (import.meta as any).env || {};
  const configured =
    typeof metaEnv.VITE_API_BASE_URL === 'string'
      ? metaEnv.VITE_API_BASE_URL.trim()
      : '';
  return configured ? configured.replace(/\/+$/, '') : '';
}

function getAppOrigin(): string {
  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin.replace(/\/+$/, '');
  }
  return 'https://arquify.cl';
}

function generateShortArId(length = 10): string {
  const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789';
  const bytes = new Uint8Array(length);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let out = '';
  for (let i = 0; i < length; i++) {
    out += alphabet[bytes[i] % alphabet.length];
  }
  return out;
}

export function buildArViewerUrl(baseUrl: string, modelId: string): string {
  const params = new URLSearchParams();
  params.set('ar', modelId);
  return `${baseUrl.replace(/\/+$/, '')}/?${params.toString()}`;
}

export function buildAbsoluteArGlbUrl(modelId: string): string {
  const apiBase = getApiBaseUrl();
  const path = `/api/v1/ar-models/${encodeURIComponent(modelId)}/model.glb`;
  if (apiBase) {
    return `${apiBase}${path}`;
  }
  return `${getAppOrigin()}${path}`;
}

export async function publishArModel(
  glbBlob: Blob,
  metadata: ArModelPublishMetadata
): Promise<ArModelPublishResult> {
  const id = generateShortArId(10);
  const baseUrl = getAppOrigin();
  const projectName = (metadata.projectName || 'Proyecto Cocina Arquify').trim();

  // Respaldo local en IndexedDB para vista previa en el mismo navegador incluso sin backend
  try {
    const localEntry: LocalArCacheEntry = {
      id,
      projectName,
      sizeBytes: glbBlob.size,
      widthM: metadata.widthM,
      heightM: metadata.heightM,
      depthM: metadata.depthM,
      moduleCount: metadata.moduleCount,
      includeWalls: metadata.includeWalls,
      createdAt: new Date().toISOString(),
      blob: glbBlob,
    };
    await idbSet(`${LOCAL_IDB_PREFIX}${id}`, localEntry);
  } catch {
    // Ignorar errores de cuota de IndexedDB
  }

  const query = new URLSearchParams({
    id,
    projectName: projectName.slice(0, 160),
    widthM: String(metadata.widthM),
    heightM: String(metadata.heightM),
    depthM: String(metadata.depthM),
    moduleCount: String(metadata.moduleCount),
    includeWalls: metadata.includeWalls ? '1' : '0',
  });

  const endpoint = `${getApiBaseUrl()}/api/v1/ar-models?${query.toString()}`;

  let savedToCloud = false;
  let cloudError: string | undefined;

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'model/gltf-binary',
      },
      body: glbBlob,
      signal: AbortSignal.timeout(90000),
    });

    if (response.ok) {
      const receipt = await response.json();
      if (response.status !== 201 || receipt?.success !== true || receipt.id !== id || Number(receipt.sizeBytes) !== glbBlob.size) {
        throw new Error('El servidor no confirmó la publicación del modelo AR.');
      }
      const metadataUrl = `${getApiBaseUrl()}/api/v1/ar-models/${encodeURIComponent(id)}`;
      const verification = await fetch(metadataUrl, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        cache: 'no-store',
        signal: AbortSignal.timeout(15000),
      });
      if (!verification.ok) throw new Error(`No se pudo verificar el modelo AR (HTTP ${verification.status}).`);
      const verified = await verification.json();
      if (verified?.success !== true || verified.id !== id || Number(verified.sizeBytes) !== glbBlob.size) {
        throw new Error('El modelo publicado no coincide con el archivo generado.');
      }
      const glb = await fetch(buildAbsoluteArGlbUrl(id), {
        method: 'HEAD',
        cache: 'no-store',
        signal: AbortSignal.timeout(15000),
      });
      if (!glb.ok || !glb.headers.get('content-type')?.toLowerCase().startsWith('model/gltf-binary') ||
          Number(glb.headers.get('content-length')) !== glbBlob.size) {
        throw new Error('El archivo GLB no está disponible remotamente o su tamaño no coincide.');
      }
      savedToCloud = true;
    } else {
      let detail = `HTTP ${response.status}`;
      try {
        const errJson = await response.json();
        if (errJson?.error) detail = String(errJson.error);
      } catch {
        // mantener código HTTP
      }
      cloudError = detail;
      console.warn('[ArModelService] API Gateway respondió:', response.status, detail);
    }
  } catch (err) {
    cloudError = err instanceof Error ? err.message : 'Sin conexión con el servidor AR';
    console.warn('[ArModelService] Error publicando modelo AR:', err);
  }

  return {
    id,
    savedToCloud,
    viewerUrl: buildArViewerUrl(baseUrl, id),
    modelUrl: buildAbsoluteArGlbUrl(id),
    sizeBytes: glbBlob.size,
    baseUrl,
    cloudError,
  };
}

export async function loadArModelRecord(id: string): Promise<ArModelRecord | null> {
  if (!id || id.length > 64) return null;

  const endpoint = `${getApiBaseUrl()}/api/v1/ar-models/${encodeURIComponent(id)}`;

  try {
    const response = await fetch(endpoint, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });

    if (response.ok) {
      const data = await response.json();
      if (data?.success && data?.id) {
        return {
          id: data.id,
          projectName: data.projectName || 'Proyecto Cocina Arquify',
          modelUrl: buildAbsoluteArGlbUrl(data.id),
          sizeBytes: Number(data.sizeBytes) || 0,
          widthM: typeof data.widthM === 'number' ? data.widthM : null,
          heightM: typeof data.heightM === 'number' ? data.heightM : null,
          depthM: typeof data.depthM === 'number' ? data.depthM : null,
          moduleCount: Number(data.moduleCount) || 0,
          includeWalls: Boolean(data.includeWalls),
          createdAt: data.createdAt,
          expiresAt: data.expiresAt,
          isLocalFallback: false,
        };
      }
    }
  } catch (err) {
    console.warn('[ArModelService] Error consultando metadatos AR:', err);
  }

  // Fallback local (pruebas en el mismo navegador cuando aún no se despliega el backend)
  try {
    const localEntry = await idbGet<LocalArCacheEntry>(`${LOCAL_IDB_PREFIX}${id}`);
    if (localEntry?.blob) {
      return {
        id: localEntry.id,
        projectName: localEntry.projectName || 'Proyecto Cocina Arquify',
        modelUrl: URL.createObjectURL(localEntry.blob),
        sizeBytes: localEntry.sizeBytes || localEntry.blob.size,
        widthM: localEntry.widthM,
        heightM: localEntry.heightM,
        depthM: localEntry.depthM,
        moduleCount: localEntry.moduleCount,
        includeWalls: localEntry.includeWalls,
        createdAt: localEntry.createdAt,
        isLocalFallback: true,
      };
    }
  } catch {
    // Ignorar errores de IndexedDB
  }

  return null;
}
