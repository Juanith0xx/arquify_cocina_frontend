import type { SupplyItem } from '../store/adminStore';

function getApiBaseUrl(): string {
  const metaEnv = (import.meta as any).env || {};
  const configured =
    typeof metaEnv.VITE_API_BASE_URL === 'string' ? metaEnv.VITE_API_BASE_URL.trim() : '';
  return configured ? configured.replace(/\/+$/, '') : '';
}

function resolveManagedUrl(url: string | undefined): string {
  if (!url) return '';
  const base = getApiBaseUrl();
  if (base && url.startsWith('/api/v1/supplies/')) {
    return `${base}${url}`;
  }
  return url;
}

function normalizeSupplyFromApi(raw: SupplyItem): SupplyItem {
  return {
    ...raw,
    ...(raw.imageUrl ? { imageUrl: resolveManagedUrl(raw.imageUrl) } : {}),
  };
}

export async function fetchCloudSupplies(): Promise<SupplyItem[] | null> {
  const endpoint = `${getApiBaseUrl()}/api/v1/supplies`;
  try {
    const response = await fetch(endpoint, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });

    if (!response.ok) {
      console.warn('[SuppliesAPI] Error consultando insumos en PostgreSQL:', response.status);
      return null;
    }

    const data = await response.json();
    if (data?.success && Array.isArray(data.supplies)) {
      return (data.supplies as SupplyItem[]).map(normalizeSupplyFromApi);
    }
    return null;
  } catch (err) {
    console.warn('[SuppliesAPI] No se pudo conectar con PostgreSQL (Railway):', err);
    return null;
  }
}

export async function saveCloudSupply(
  supply: SupplyItem,
  isNew = false
): Promise<{ ok: boolean; supply?: SupplyItem; error?: string }> {
  const base = getApiBaseUrl();
  const endpoint = isNew
    ? `${base}/api/v1/supplies`
    : `${base}/api/v1/supplies/${encodeURIComponent(supply.id)}`;

  try {
    const response = await fetch(endpoint, {
      method: isNew ? 'POST' : 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(supply),
    });

    const contentType = response.headers.get('content-type') || '';
    const data = contentType.includes('application/json') ? await response.json() : null;

    if (!response.ok || !data?.success) {
      return {
        ok: false,
        error: data?.error || `HTTP ${response.status}`,
      };
    }

    return {
      ok: true,
      supply: data.supply ? normalizeSupplyFromApi(data.supply as SupplyItem) : supply,
    };
  } catch (err: any) {
    console.warn('[SuppliesAPI] Error guardando insumo en PostgreSQL (Railway):', err);
    return {
      ok: false,
      error: err?.message || 'Error de conexión con el servidor',
    };
  }
}

export async function deleteCloudSupply(id: string): Promise<{ ok: boolean; error?: string }> {
  const endpoint = `${getApiBaseUrl()}/api/v1/supplies/${encodeURIComponent(id)}`;
  try {
    const response = await fetch(endpoint, {
      method: 'DELETE',
      headers: { Accept: 'application/json' },
    });

    if (!response.ok) {
      const contentType = response.headers.get('content-type') || '';
      const data = contentType.includes('application/json') ? await response.json() : null;
      return {
        ok: false,
        error: data?.error || `HTTP ${response.status}`,
      };
    }

    return { ok: true };
  } catch (err: any) {
    console.warn('[SuppliesAPI] Error eliminando insumo en PostgreSQL (Railway):', err);
    return {
      ok: false,
      error: err?.message || 'Error de conexión con el servidor',
    };
  }
}
