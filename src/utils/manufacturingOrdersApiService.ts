import type {
  BuildingAccessType,
  PropertyType,
  PurchaseServiceMode,
} from '../types/purchaseQuote';

export type ManufacturingOrderStatus =
  | 'pending_approval'
  | 'open'
  | 'assigned'
  | 'materials_dispatched'
  | 'in_production'
  | 'completed'
  | 'cancelled';

export interface ManufacturingProviderItem {
  id: string;
  name: string;
  rut: string;
  email: string;
  phone: string;
  workshopAddress: string;
  regions: string[];
  communes: string[];
  serviceModes: PurchaseServiceMode[];
  notes: string;
  active: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface ManufacturingOrderInviteItem {
  id: string;
  orderId: string;
  providerId: string;
  providerName: string;
  providerEmail: string;
  claimToken: string;
  claimUrl: string;
  emailStatus: 'sent' | 'preview' | 'failed';
  emailError?: string;
  sentAt: string;
  claimedAt?: string;
}

export interface ManufacturingOrderItem {
  id: string;
  orderCode: string;
  projectName: string;
  serviceMode: PurchaseServiceMode;
  serviceModeLabel: string;
  customerTier: 'free' | 'pro';
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  region: string;
  city: string;
  commune: string;
  address: string;
  propertyType: PropertyType;
  buildingAccess: BuildingAccessType;
  buildingFloor?: number;
  includeSiteMeasurement: boolean;
  cabinetsCount: number;
  netPanelsAreaM2: number;
  boardCountEstimated: number;
  customerTotalClp: number;
  providerPayoutClp: number;
  notes: string;
  technicalSummary?: Record<string, any>;
  status: ManufacturingOrderStatus;
  assignedProviderId?: string;
  assignedProviderName?: string;
  assignedProviderEmail?: string;
  assignedProviderAddress?: string;
  assignedAt?: string;
  broadcastAt?: string;
  createdAt: string;
  updatedAt?: string;
  invites: ManufacturingOrderInviteItem[];
}

export interface CreateManufacturingOrderPayload {
  projectName: string;
  serviceMode: PurchaseServiceMode;
  customerTier: 'free' | 'pro';
  customerName: string;
  customerEmail: string;
  customerPhone?: string;
  region: string;
  city: string;
  commune: string;
  address?: string;
  propertyType: PropertyType;
  buildingAccess: BuildingAccessType;
  buildingFloor?: number;
  includeSiteMeasurement: boolean;
  cabinetsCount: number;
  netPanelsAreaM2: number;
  boardCountEstimated: number;
  customerTotalClp: number;
  providerPayoutClp: number;
  notes?: string;
  technicalSummary?: Record<string, any>;
}

export interface ClaimOrderViewResponse {
  success: boolean;
  error?: string;
  invite?: {
    providerId: string;
    providerName: string;
    providerEmail: string;
    workshopAddress: string;
    claimedByThisProvider: boolean;
    alreadyTakenByOther: boolean;
    canClaim: boolean;
  };
  order?: {
    orderCode: string;
    projectName: string;
    serviceMode: PurchaseServiceMode;
    serviceModeLabel: string;
    region: string;
    city: string;
    commune: string;
    propertyType: PropertyType;
    buildingAccess: BuildingAccessType;
    buildingFloor?: number;
    includeSiteMeasurement: boolean;
    cabinetsCount: number;
    netPanelsAreaM2: number;
    boardCountEstimated: number;
    providerPayoutClp: number;
    notes: string;
    technicalSummary?: Record<string, any>;
    status: ManufacturingOrderStatus;
    assignedAt?: string;
    customerName?: string;
    customerPhone?: string;
    address?: string;
  };
}

function getApiBaseUrl(): string {
  const metaEnv = (import.meta as any).env || {};
  const configured =
    typeof metaEnv.VITE_API_BASE_URL === 'string' ? metaEnv.VITE_API_BASE_URL.trim() : '';
  return configured ? configured.replace(/\/+$/, '') : '';
}

function endpoint(path: string): string {
  return `${getApiBaseUrl()}/api/v1/manufacturing-orders${path}`;
}

async function parseJsonSafe(res: Response) {
  const ct = res.headers.get('content-type') || '';
  if (!ct.includes('application/json')) return null;
  try {
    return await res.json();
  } catch {
    return null;
  }
}

export async function fetchManufacturingProviders(): Promise<{
  ok: boolean;
  providers: ManufacturingProviderItem[];
  emailConfigured: boolean;
  error?: string;
}> {
  try {
    const res = await fetch(endpoint('/providers'), { headers: { Accept: 'application/json' } });
    const data = await parseJsonSafe(res);
    if (!res.ok || !data?.success) {
      return {
        ok: false,
        providers: [],
        emailConfigured: false,
        error: data?.error || `HTTP ${res.status}`,
      };
    }
    return {
      ok: true,
      providers: (data.providers || []) as ManufacturingProviderItem[],
      emailConfigured: Boolean(data.emailConfigured),
    };
  } catch (err: any) {
    return {
      ok: false,
      providers: [],
      emailConfigured: false,
      error: err?.message || 'Sin conexión con API Gateway',
    };
  }
}

export async function saveManufacturingProvider(
  provider: Omit<ManufacturingProviderItem, 'id'> & { id?: string },
  isNew: boolean
): Promise<{ ok: boolean; provider?: ManufacturingProviderItem; error?: string }> {
  try {
    const url = isNew
      ? endpoint('/providers')
      : endpoint(`/providers/${encodeURIComponent(provider.id || '')}`);
    const res = await fetch(url, {
      method: isNew ? 'POST' : 'PUT',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(provider),
    });
    const data = await parseJsonSafe(res);
    if (!res.ok || !data?.success) {
      return { ok: false, error: data?.error || `HTTP ${res.status}` };
    }
    return { ok: true, provider: data.provider as ManufacturingProviderItem };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Error guardando proveedor' };
  }
}

export async function deleteManufacturingProvider(
  id: string
): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch(endpoint(`/providers/${encodeURIComponent(id)}`), {
      method: 'DELETE',
      headers: { Accept: 'application/json' },
    });
    const data = await parseJsonSafe(res);
    if (!res.ok || !data?.success) {
      return { ok: false, error: data?.error || `HTTP ${res.status}` };
    }
    return { ok: true };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Error eliminando proveedor' };
  }
}

export async function fetchManufacturingOrders(): Promise<{
  ok: boolean;
  orders: ManufacturingOrderItem[];
  emailConfigured: boolean;
  error?: string;
}> {
  try {
    const res = await fetch(endpoint('/orders'), { headers: { Accept: 'application/json' } });
    const data = await parseJsonSafe(res);
    if (!res.ok || !data?.success) {
      return {
        ok: false,
        orders: [],
        emailConfigured: false,
        error: data?.error || `HTTP ${res.status}`,
      };
    }
    return {
      ok: true,
      orders: (data.orders || []) as ManufacturingOrderItem[],
      emailConfigured: Boolean(data.emailConfigured),
    };
  } catch (err: any) {
    return {
      ok: false,
      orders: [],
      emailConfigured: false,
      error: err?.message || 'Sin conexión con API Gateway',
    };
  }
}

export async function createManufacturingOrder(
  payload: CreateManufacturingOrderPayload
): Promise<{ ok: boolean; order?: ManufacturingOrderItem; error?: string }> {
  try {
    const res = await fetch(endpoint('/orders'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await parseJsonSafe(res);
    if (!res.ok || !data?.success) {
      return { ok: false, error: data?.error || `HTTP ${res.status}` };
    }
    return { ok: true, order: data.order as ManufacturingOrderItem };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Error creando solicitud de proyecto' };
  }
}

export async function broadcastManufacturingOrder(
  orderId: string,
  options?: { providerIds?: string[]; providerPayoutClp?: number }
): Promise<{
  ok: boolean;
  order?: ManufacturingOrderItem;
  emailConfigured?: boolean;
  summary?: {
    totalProviders: number;
    emailsSentCount: number;
    emailsPreviewCount: number;
    emailsFailedCount: number;
  };
  error?: string;
}> {
  try {
    const appBaseUrl = typeof window !== 'undefined' ? window.location.origin : undefined;
    const res = await fetch(endpoint(`/orders/${encodeURIComponent(orderId)}/broadcast`), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        ...(options || {}),
        appBaseUrl,
      }),
    });
    const data = await parseJsonSafe(res);
    if (!res.ok || !data?.success) {
      return { ok: false, error: data?.error || `HTTP ${res.status}` };
    }
    return {
      ok: true,
      order: data.order as ManufacturingOrderItem,
      emailConfigured: Boolean(data.emailConfigured),
      summary: data.summary,
    };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Error enviando orden a proveedores' };
  }
}

export async function updateManufacturingOrderStatus(
  orderId: string,
  status: ManufacturingOrderStatus
): Promise<{ ok: boolean; order?: ManufacturingOrderItem; error?: string }> {
  try {
    const res = await fetch(endpoint(`/orders/${encodeURIComponent(orderId)}/status`), {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ status }),
    });
    const data = await parseJsonSafe(res);
    if (!res.ok || !data?.success) {
      return { ok: false, error: data?.error || `HTTP ${res.status}` };
    }
    return { ok: true, order: data.order as ManufacturingOrderItem };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Error actualizando estado' };
  }
}

export async function fetchOrderClaimByToken(token: string): Promise<ClaimOrderViewResponse> {
  try {
    const res = await fetch(endpoint(`/claim/${encodeURIComponent(token)}`), {
      headers: { Accept: 'application/json' },
    });
    const data = await parseJsonSafe(res);
    if (!res.ok || !data?.success) {
      return { success: false, error: data?.error || `HTTP ${res.status}` };
    }
    return data as ClaimOrderViewResponse;
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error conectando con el servidor' };
  }
}

export async function confirmOrderClaimByToken(token: string): Promise<{
  success: boolean;
  alreadyTaken?: boolean;
  alreadyClaimedByYou?: boolean;
  message?: string;
  error?: string;
}> {
  try {
    const res = await fetch(endpoint(`/claim/${encodeURIComponent(token)}`), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    });
    const data = await parseJsonSafe(res);
    if (!res.ok || !data?.success) {
      return {
        success: false,
        alreadyTaken: Boolean(data?.alreadyTaken),
        error: data?.error || `HTTP ${res.status}`,
      };
    }
    return {
      success: true,
      alreadyClaimedByYou: Boolean(data?.alreadyClaimedByYou),
      message: data?.message,
    };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error confirmando adjudicación' };
  }
}
