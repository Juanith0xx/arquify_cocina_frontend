import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Copy,
  Edit2,
  ExternalLink,
  Factory,
  Home,
  Loader2,
  Mail,
  MapPin,
  PackageCheck,
  Phone,
  Plus,
  RefreshCw,
  Send,
  Trash2,
  Truck,
  Wrench,
  X,
} from 'lucide-react';
import { useAdminStore } from '../../store/adminStore';
import {
  CHILE_REGIONS_DATA,
  PURCHASE_SERVICE_MODE_META,
  PurchaseServiceMode,
  PropertyType,
  BuildingAccessType,
} from '../../types/purchaseQuote';
import {
  ManufacturingOrderItem,
  ManufacturingOrderStatus,
  ManufacturingProviderItem,
  broadcastManufacturingOrder,
  createManufacturingOrder,
  deleteManufacturingProvider,
  fetchManufacturingOrders,
  fetchManufacturingProviders,
  saveManufacturingProvider,
  updateManufacturingOrderStatus,
} from '../../utils/manufacturingOrdersApiService';

const STATUS_META: Record<
  ManufacturingOrderStatus,
  { label: string; badgeClass: string }
> = {
  pending_approval: {
    label: 'Pendiente Aprobación',
    badgeClass: 'bg-amber-500/15 text-amber-500 border-amber-500/35',
  },
  open: {
    label: 'Esperando Proveedor',
    badgeClass: 'bg-sky-500/15 text-sky-400 border-sky-500/35',
  },
  assigned: {
    label: 'Adjudicada',
    badgeClass: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/35',
  },
  materials_dispatched: {
    label: 'Materiales Despachados',
    badgeClass: 'bg-indigo-500/15 text-indigo-400 border-indigo-500/35',
  },
  in_production: {
    label: 'En Fabricación',
    badgeClass: 'bg-purple-500/15 text-purple-400 border-purple-500/35',
  },
  completed: {
    label: 'Completada',
    badgeClass: 'bg-teal-500/15 text-teal-400 border-teal-500/35',
  },
  cancelled: {
    label: 'Cancelada',
    badgeClass: 'bg-red-500/15 text-red-400 border-red-500/35',
  },
};

const ALL_MODES: PurchaseServiceMode[] = [
  'cut_and_edge',
  'fabricated',
  'fabricated_and_installed',
];

const EMPTY_PROVIDER_FORM: Omit<ManufacturingProviderItem, 'id'> = {
  name: '',
  rut: '',
  email: '',
  phone: '',
  workshopAddress: '',
  regions: ['Todas'],
  communes: [],
  serviceModes: ['cut_and_edge', 'fabricated', 'fabricated_and_installed'],
  notes: '',
  active: true,
};

export function ManufacturingOrdersTab() {
  const { themeMode } = useAdminStore();
  const isLight = themeMode === 'light';

  const [subTab, setSubTab] = useState<'orders' | 'providers'>('orders');
  const [orders, setOrders] = useState<ManufacturingOrderItem[]>([]);
  const [providers, setProviders] = useState<ManufacturingProviderItem[]>([]);
  const [emailConfigured, setEmailConfigured] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [statusFilter, setStatusFilter] = useState<'all' | ManufacturingOrderStatus>('all');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null
  );

  // Modal Crear / Editar Proveedor
  const [isProviderModalOpen, setIsProviderModalOpen] = useState(false);
  const [editingProviderId, setEditingProviderId] = useState<string | null>(null);
  const [providerForm, setProviderForm] =
    useState<Omit<ManufacturingProviderItem, 'id'>>(EMPTY_PROVIDER_FORM);
  const [isSavingProvider, setIsSavingProvider] = useState(false);

  // Modal Aprobar y Enviar Orden a Proveedores
  const [broadcastOrder, setBroadcastOrder] = useState<ManufacturingOrderItem | null>(null);
  const [broadcastPayoutClp, setBroadcastPayoutClp] = useState<number>(0);
  const [selectedProviderIds, setSelectedProviderIds] = useState<string[]>([]);
  const [isBroadcasting, setIsBroadcasting] = useState(false);

  // Modal Crear Orden Manual
  const [isManualOrderOpen, setIsManualOrderOpen] = useState(false);
  const [manualForm, setManualForm] = useState({
    projectName: '',
    serviceMode: 'fabricated_and_installed' as PurchaseServiceMode,
    customerTier: 'free' as 'free' | 'pro',
    customerName: '',
    customerEmail: '',
    customerPhone: '',
    region: CHILE_REGIONS_DATA[0].region,
    city: CHILE_REGIONS_DATA[0].cities[0],
    commune: CHILE_REGIONS_DATA[0].communes[0],
    address: '',
    propertyType: 'house' as PropertyType,
    buildingAccess: 'elevator' as BuildingAccessType,
    buildingFloor: 2,
    includeSiteMeasurement: true,
    cabinetsCount: 8,
    netPanelsAreaM2: 18,
    boardCountEstimated: 6,
    customerTotalClp: 1850000,
    providerPayoutClp: 520000,
    notes: '',
  });
  const [isCreatingManualOrder, setIsCreatingManualOrder] = useState(false);

  const showToast = (type: 'success' | 'error', message: string) => {
    setFeedback({ type, message });
    setTimeout(() => setFeedback(null), 5000);
  };

  const loadAll = useCallback(async () => {
    setIsLoading(true);
    const [ordRes, provRes] = await Promise.all([
      fetchManufacturingOrders(),
      fetchManufacturingProviders(),
    ]);
    setIsLoading(false);

    if (ordRes.ok) {
      setOrders(ordRes.orders);
      setEmailConfigured(ordRes.emailConfigured);
    } else if (ordRes.error) {
      showToast('error', `Órdenes: ${ordRes.error}`);
    }

    if (provRes.ok) {
      setProviders(provRes.providers);
      setEmailConfigured(provRes.emailConfigured);
    } else if (provRes.error && ordRes.ok) {
      showToast('error', `Proveedores: ${provRes.error}`);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const filteredOrders = useMemo(() => {
    if (statusFilter === 'all') return orders;
    return orders.filter((o) => o.status === statusFilter);
  }, [orders, statusFilter]);

  const openNewProviderModal = () => {
    setEditingProviderId(null);
    setProviderForm(EMPTY_PROVIDER_FORM);
    setIsProviderModalOpen(true);
  };

  const openEditProviderModal = (prov: ManufacturingProviderItem) => {
    setEditingProviderId(prov.id);
    setProviderForm({
      name: prov.name,
      rut: prov.rut || '',
      email: prov.email,
      phone: prov.phone || '',
      workshopAddress: prov.workshopAddress || '',
      regions: prov.regions?.length ? prov.regions : ['Todas'],
      communes: prov.communes || [],
      serviceModes: prov.serviceModes?.length ? prov.serviceModes : ['cut_and_edge'],
      notes: prov.notes || '',
      active: prov.active,
    });
    setIsProviderModalOpen(true);
  };

  const handleSaveProvider = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingProvider(true);
    const res = await saveManufacturingProvider(
      editingProviderId ? { ...providerForm, id: editingProviderId } : providerForm,
      !editingProviderId
    );
    setIsSavingProvider(false);

    if (!res.ok) {
      showToast('error', res.error || 'No se pudo guardar el proveedor.');
      return;
    }

    showToast(
      'success',
      editingProviderId
        ? 'Proveedor de manufactura actualizado.'
        : 'Proveedor de manufactura creado.'
    );
    setIsProviderModalOpen(false);
    void loadAll();
  };

  const handleDeleteProvider = async (prov: ManufacturingProviderItem) => {
    if (!window.confirm(`¿Eliminar al proveedor "${prov.name}"?`)) return;
    const res = await deleteManufacturingProvider(prov.id);
    if (!res.ok) {
      showToast('error', res.error || 'No se pudo eliminar.');
      return;
    }
    showToast('success', `Proveedor "${prov.name}" eliminado.`);
    void loadAll();
  };

  const openBroadcastModal = (order: ManufacturingOrderItem) => {
    setBroadcastOrder(order);
    setBroadcastPayoutClp(order.providerPayoutClp || 0);
    // Preseleccionar proveedores activos compatibles con modalidad y región
    const eligibleIds = providers
      .filter((p) => {
        if (!p.active) return false;
        const matchesMode =
          !p.serviceModes?.length || p.serviceModes.includes(order.serviceMode);
        if (!matchesMode) return false;
        if (!order.region || !p.regions?.length || p.regions.includes('Todas')) return true;
        return p.regions.some((r) => r.toLowerCase() === order.region.toLowerCase());
      })
      .map((p) => p.id);
    setSelectedProviderIds(eligibleIds);
  };

  const handleConfirmBroadcast = async () => {
    if (!broadcastOrder) return;
    if (selectedProviderIds.length === 0) {
      showToast('error', 'Selecciona al menos un proveedor para enviar el correo.');
      return;
    }

    setIsBroadcasting(true);
    const res = await broadcastManufacturingOrder(broadcastOrder.id, {
      providerIds: selectedProviderIds,
      providerPayoutClp: broadcastPayoutClp,
    });
    setIsBroadcasting(false);

    if (!res.ok) {
      showToast('error', res.error || 'Error enviando correos a proveedores.');
      return;
    }

    const s = res.summary;
    showToast(
      'success',
      s && s.emailsSentCount > 0
        ? `Orden enviada por correo a ${s.emailsSentCount} proveedor(es) con botón "Tomo el proyecto".`
        : `Orden publicada para ${s?.totalProviders || selectedProviderIds.length} proveedor(es) en modo vista previa (copia los enlaces "Tomo el proyecto" debajo).`
    );
    setBroadcastOrder(null);
    void loadAll();
  };

  const handleStatusChange = async (orderId: string, status: ManufacturingOrderStatus) => {
    const res = await updateManufacturingOrderStatus(orderId, status);
    if (!res.ok) {
      showToast('error', res.error || 'No se pudo actualizar el estado.');
      return;
    }
    showToast('success', `Estado actualizado a "${STATUS_META[status].label}".`);
    void loadAll();
  };

  const handleCreateManualOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsCreatingManualOrder(true);
    const res = await createManufacturingOrder(manualForm);
    setIsCreatingManualOrder(false);
    if (!res.ok) {
      showToast('error', res.error || 'No se pudo crear la orden.');
      return;
    }
    showToast('success', `Orden ${res.order?.orderCode || ''} creada en estado Pendiente Aprobación.`);
    setIsManualOrderOpen(false);
    void loadAll();
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard?.writeText(text).then(() => {
      showToast('success', 'Enlace "Tomo el proyecto" copiado al portapapeles.');
    });
  };

  const toggleModeInProviderForm = (mode: PurchaseServiceMode) => {
    setProviderForm((prev) => {
      const exists = prev.serviceModes.includes(mode);
      const next = exists
        ? prev.serviceModes.filter((m) => m !== mode)
        : [...prev.serviceModes, mode];
      return { ...prev, serviceModes: next.length ? next : [mode] };
    });
  };

  const toggleRegionInProviderForm = (regionName: string) => {
    setProviderForm((prev) => {
      if (regionName === 'Todas') {
        return { ...prev, regions: ['Todas'] };
      }
      const withoutAll = prev.regions.filter((r) => r !== 'Todas');
      const exists = withoutAll.includes(regionName);
      const next = exists
        ? withoutAll.filter((r) => r !== regionName)
        : [...withoutAll, regionName];
      return { ...prev, regions: next.length ? next : ['Todas'] };
    });
  };

  const manualRegionData =
    CHILE_REGIONS_DATA.find((r) => r.region === manualForm.region) || CHILE_REGIONS_DATA[0];

  return (
    <div className="space-y-6">
      {/* Toast */}
      {feedback && (
        <div
          className={`fixed top-8 right-8 z-[250] px-4 py-3 rounded-xl shadow-2xl text-xs font-bold flex items-center gap-2 max-w-md ${
            feedback.type === 'success'
              ? 'bg-emerald-600 text-white'
              : 'bg-red-600 text-white'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 size={16} className="shrink-0" />
          ) : (
            <AlertCircle size={16} className="shrink-0" />
          )}
          <span>{feedback.message}</span>
        </div>
      )}

      {/* Cabecera */}
      <div
        className={`p-5 rounded-2xl border flex flex-wrap items-center justify-between gap-4 ${
          isLight ? 'bg-white border-zinc-200 shadow-sm' : 'bg-zinc-900/60 border-zinc-800'
        }`}
      >
        <div className="flex items-center gap-3">
          <div className="p-3 bg-orange-500/15 text-orange-500 rounded-xl border border-orange-500/25">
            <Factory size={22} />
          </div>
          <div>
            <h2
              className={`text-lg font-extrabold tracking-tight ${
                isLight ? 'text-zinc-900' : 'text-white'
              }`}
            >
              Red de Proveedores de Manufactura & Órdenes
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Aprueba compras de clientes, envía licitaciones por correo con botón "Tomo el proyecto" y gestiona el despacho de materiales al taller adjudicado.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`px-3 py-1.5 rounded-xl border text-[11px] font-bold flex items-center gap-1.5 ${
              emailConfigured
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-500'
                : 'bg-amber-500/10 border-amber-500/30 text-amber-500'
            }`}
            title={
              emailConfigured
                ? 'RESEND_API_KEY detectado en Railway: envío de correos reales activo'
                : 'Configura RESEND_API_KEY en Railway para envío real. Mientras tanto puedes probar los enlaces generados.'
            }
          >
            <Mail size={13} />
            <span>{emailConfigured ? 'Resend Activo' : 'Correo: Modo Vista Previa'}</span>
          </span>

          <button
            type="button"
            onClick={() => void loadAll()}
            disabled={isLoading}
            className={`px-3 py-2 rounded-xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
              isLight
                ? 'bg-zinc-100 hover:bg-zinc-200 border-zinc-300 text-zinc-700'
                : 'bg-zinc-800 hover:bg-zinc-700 border-zinc-700 text-slate-200'
            }`}
          >
            <RefreshCw size={14} className={isLoading ? 'animate-spin' : ''} />
            <span>Actualizar</span>
          </button>
        </div>
      </div>

      {/* Sub-tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          className={`inline-flex p-1 rounded-xl border ${
            isLight ? 'bg-white border-zinc-200' : 'bg-zinc-900 border-zinc-800'
          }`}
        >
          <button
            type="button"
            onClick={() => setSubTab('orders')}
            className={`px-4 py-2 rounded-lg text-xs font-bold flex items-center gap-2 cursor-pointer transition-all ${
              subTab === 'orders'
                ? 'bg-orange-500 text-white shadow-sm'
                : isLight
                ? 'text-zinc-600 hover:text-zinc-900'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Truck size={15} />
            <span>Órdenes de Compra ({orders.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('providers')}
            className={`px-4 py-2 rounded-lg text-xs font-bold flex items-center gap-2 cursor-pointer transition-all ${
              subTab === 'providers'
                ? 'bg-orange-500 text-white shadow-sm'
                : isLight
                ? 'text-zinc-600 hover:text-zinc-900'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Factory size={15} />
            <span>Proveedores de Manufactura ({providers.length})</span>
          </button>
        </div>

        {subTab === 'orders' ? (
          <button
            type="button"
            onClick={() => setIsManualOrderOpen(true)}
            className="px-4 py-2 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-bold flex items-center gap-1.5 shadow-md shadow-orange-500/20 cursor-pointer"
          >
            <Plus size={15} />
            <span>Crear Orden Manual</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={openNewProviderModal}
            className="px-4 py-2 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-bold flex items-center gap-1.5 shadow-md shadow-orange-500/20 cursor-pointer"
          >
            <Plus size={15} />
            <span>Agregar Proveedor de Manufactura</span>
          </button>
        )}
      </div>

      {/* ===================================================================== */}
      {/* SUB-TAB 1: ÓRDENES DE MANUFACTURA                                     */}
      {/* ===================================================================== */}
      {subTab === 'orders' && (
        <div className="space-y-4">
          {/* Filtros de estado */}
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                'all',
                'pending_approval',
                'open',
                'assigned',
                'materials_dispatched',
                'in_production',
                'completed',
              ] as const
            ).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 rounded-lg border text-xs font-bold cursor-pointer transition-all ${
                  statusFilter === st
                    ? 'bg-orange-500 text-white border-orange-500'
                    : isLight
                    ? 'bg-white border-zinc-200 text-zinc-600 hover:bg-zinc-100'
                    : 'bg-zinc-900 border-zinc-800 text-slate-400 hover:text-white'
                }`}
              >
                {st === 'all' ? 'Todas' : STATUS_META[st].label}
              </button>
            ))}
          </div>

          {filteredOrders.length === 0 ? (
            <div
              className={`p-10 rounded-2xl border text-center space-y-2 ${
                isLight ? 'bg-white border-zinc-200' : 'bg-zinc-900/50 border-zinc-800'
              }`}
            >
              <PackageCheck size={32} className="mx-auto text-slate-500" />
              <p className="text-sm font-bold">No hay órdenes registradas en esta vista</p>
              <p className="text-xs text-slate-400">
                Cuando un usuario solicite/compre un proyecto desde el Editor de Cotización del configurador (o crees una orden manual), aparecerá aquí lista para aprobar y enviar a los proveedores.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {filteredOrders.map((ord) => {
                const stMeta = STATUS_META[ord.status] || STATUS_META.pending_approval;
                const loc = [ord.commune, ord.city, ord.region].filter(Boolean).join(', ');
                return (
                  <div
                    key={ord.id}
                    className={`p-5 rounded-2xl border space-y-4 ${
                      isLight ? 'bg-white border-zinc-200 shadow-sm' : 'bg-zinc-900/60 border-zinc-800'
                    }`}
                  >
                    {/* Header de la Orden */}
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-mono font-extrabold text-orange-500">
                            {ord.orderCode}
                          </span>
                          <span
                            className={`px-2.5 py-0.5 rounded-full border text-[11px] font-bold ${stMeta.badgeClass}`}
                          >
                            {stMeta.label}
                          </span>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-zinc-500/15 text-slate-400">
                            Usuario {ord.customerTier === 'pro' ? 'Pro' : 'Gratis'}
                          </span>
                        </div>
                        <h3 className="text-base font-extrabold">{ord.projectName}</h3>
                        <p className="text-xs text-slate-400">
                          Modalidad:{' '}
                          <strong className={isLight ? 'text-zinc-800' : 'text-slate-200'}>
                            {ord.serviceModeLabel}
                          </strong>
                        </p>
                      </div>

                      <div className="text-right">
                        <div className="text-[10px] uppercase font-bold text-slate-400">
                          Total Cliente (IVA incl.)
                        </div>
                        <div className="text-base font-black font-mono text-orange-500">
                          ${ord.customerTotalClp.toLocaleString('es-CL')} CLP
                        </div>
                        <div className="text-[11px] font-mono text-emerald-500 font-bold">
                          Pago estandarizado taller: ${ord.providerPayoutClp.toLocaleString('es-CL')} CLP
                        </div>
                      </div>
                    </div>

                    {/* Grilla de datos del proyecto y logística */}
                    <div
                      className={`p-3.5 rounded-xl border grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs ${
                        isLight ? 'bg-zinc-50 border-zinc-200' : 'bg-zinc-950/60 border-zinc-800'
                      }`}
                    >
                      <div>
                        <span className="text-[10px] uppercase font-bold text-slate-400 block">
                          Cliente / Contacto
                        </span>
                        <div className="font-bold mt-0.5">{ord.customerName || '—'}</div>
                        <div className="text-slate-400 truncate">{ord.customerEmail || '—'}</div>
                        {ord.customerPhone && (
                          <div className="text-slate-400">{ord.customerPhone}</div>
                        )}
                      </div>
                      <div>
                        <span className="text-[10px] uppercase font-bold text-slate-400 block">
                          Ubicación
                        </span>
                        <div className="font-bold mt-0.5 flex items-center gap-1">
                          <MapPin size={12} className="text-orange-500 shrink-0" />
                          <span>{loc || 'Por definir'}</span>
                        </div>
                        {ord.address && <div className="text-slate-400 mt-0.5">{ord.address}</div>}
                      </div>
                      <div>
                        <span className="text-[10px] uppercase font-bold text-slate-400 block">
                          Acceso & Rectificación
                        </span>
                        <div className="font-bold mt-0.5 flex items-center gap-1">
                          {ord.propertyType === 'building' ? (
                            <Building2 size={12} className="text-orange-500" />
                          ) : (
                            <Home size={12} className="text-orange-500" />
                          )}
                          <span>
                            {ord.propertyType === 'building'
                              ? `Edificio · ${ord.buildingAccess === 'stairs' ? 'Escalera' : 'Ascensor'}${ord.buildingFloor ? ` (Piso ${ord.buildingFloor})` : ''}`
                              : 'Casa'}
                          </span>
                        </div>
                        <div className="text-slate-400 mt-0.5 flex items-center gap-1">
                          <ClipboardCheck size={12} />
                          <span>
                            Visita medidas: {ord.includeSiteMeasurement ? 'Incluida' : 'No'}
                          </span>
                        </div>
                      </div>
                      <div>
                        <span className="text-[10px] uppercase font-bold text-slate-400 block">
                          Volumen Técnico
                        </span>
                        <div className="font-bold mt-0.5">
                          {ord.cabinetsCount} módulos · {ord.netPanelsAreaM2.toFixed(1)} m²
                        </div>
                        <div className="text-slate-400 mt-0.5">
                          ~{ord.boardCountEstimated} planchas estimadas
                        </div>
                      </div>
                    </div>

                    {/* Proveedor Adjudicado (si ya alguien presionó "Tomo el proyecto") */}
                    {ord.assignedProviderName && (
                      <div className="p-3.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 flex flex-wrap items-center justify-between gap-3">
                        <div className="space-y-0.5">
                          <div className="text-[10.5px] font-extrabold uppercase tracking-wider text-emerald-500 flex items-center gap-1.5">
                            <CheckCircle2 size={14} />
                            <span>Proveedor Adjudicado (Despachar materiales aquí)</span>
                          </div>
                          <div className="text-sm font-extrabold">
                            {ord.assignedProviderName} ({ord.assignedProviderEmail})
                          </div>
                          <div className="text-xs text-emerald-700 dark:text-emerald-300 font-semibold">
                            Dirección de despacho taller:{' '}
                            {ord.assignedProviderAddress || 'Sin dirección registrada'}
                          </div>
                        </div>
                        {ord.assignedAt && (
                          <div className="text-[11px] text-slate-400 flex items-center gap-1">
                            <Clock size={12} />
                            <span>
                              Tomado el {new Date(ord.assignedAt).toLocaleString('es-CL')}
                            </span>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Invitaciones enviadas (con enlaces "Tomo el proyecto") */}
                    {ord.invites && ord.invites.length > 0 && (
                      <div className="space-y-1.5">
                        <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                          Correos / Invitaciones enviadas ({ord.invites.length})
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                          {ord.invites.map((inv) => (
                            <div
                              key={inv.id}
                              className={`px-3 py-2 rounded-xl border text-xs flex items-center justify-between gap-2 ${
                                inv.claimedAt
                                  ? 'border-emerald-500/50 bg-emerald-500/10'
                                  : isLight
                                  ? 'bg-zinc-50 border-zinc-200'
                                  : 'bg-zinc-950/50 border-zinc-800'
                              }`}
                            >
                              <div className="min-w-0">
                                <div className="font-bold truncate">{inv.providerName}</div>
                                <div className="text-[11px] text-slate-400 truncate">
                                  {inv.providerEmail} ·{' '}
                                  <span
                                    className={
                                      inv.emailStatus === 'sent'
                                        ? 'text-emerald-500 font-bold'
                                        : inv.emailStatus === 'failed'
                                        ? 'text-red-400 font-bold'
                                        : 'text-amber-500 font-bold'
                                    }
                                  >
                                    {inv.emailStatus === 'sent'
                                      ? 'Mail enviado'
                                      : inv.emailStatus === 'failed'
                                      ? 'Error envío'
                                      : 'Vista previa'}
                                  </span>
                                </div>
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => copyToClipboard(inv.claimUrl)}
                                  className="p-1.5 rounded-lg bg-zinc-500/15 hover:bg-zinc-500/25 cursor-pointer"
                                  title='Copiar enlace "Tomo el proyecto"'
                                >
                                  <Copy size={13} />
                                </button>
                                <a
                                  href={inv.claimUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="px-2 py-1 rounded-lg bg-orange-500/15 hover:bg-orange-500/25 text-orange-500 font-bold text-[11px] flex items-center gap-1"
                                  title="Abrir vista del proveedor"
                                >
                                  <span>Ver link</span>
                                  <ExternalLink size={11} />
                                </a>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Acciones del Superadmin */}
                    <div className="pt-2 border-t border-zinc-200/60 dark:border-zinc-800 flex flex-wrap items-center justify-end gap-2">
                      {(ord.status === 'pending_approval' || ord.status === 'open') && (
                        <button
                          type="button"
                          onClick={() => openBroadcastModal(ord)}
                          className="px-4 py-2 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-extrabold flex items-center gap-1.5 shadow-md shadow-orange-500/20 cursor-pointer"
                        >
                          <Send size={14} />
                          <span>
                            {ord.status === 'pending_approval'
                              ? 'Aprobar y Enviar a Proveedores'
                              : 'Reenviar a Proveedores'}
                          </span>
                        </button>
                      )}

                      {ord.status === 'assigned' && (
                        <button
                          type="button"
                          onClick={() => handleStatusChange(ord.id, 'materials_dispatched')}
                          className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                        >
                          <Truck size={14} />
                          <span>Marcar Materiales Despachados</span>
                        </button>
                      )}

                      {ord.status === 'materials_dispatched' && (
                        <button
                          type="button"
                          onClick={() => handleStatusChange(ord.id, 'in_production')}
                          className="px-3.5 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                        >
                          <Wrench size={14} />
                          <span>Marcar En Fabricación</span>
                        </button>
                      )}

                      {(ord.status === 'materials_dispatched' ||
                        ord.status === 'in_production') && (
                        <button
                          type="button"
                          onClick={() => handleStatusChange(ord.id, 'completed')}
                          className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                        >
                          <CheckCircle2 size={14} />
                          <span>Marcar Completada</span>
                        </button>
                      )}

                      {(ord.status === 'assigned' || ord.status === 'cancelled') && (
                        <button
                          type="button"
                          onClick={() => handleStatusChange(ord.id, 'pending_approval')}
                          className="px-3 py-2 rounded-xl border border-zinc-700 text-xs font-bold text-slate-400 hover:text-white cursor-pointer"
                        >
                          Reabrir Orden
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* SUB-TAB 2: CATÁLOGO DE PROVEEDORES DE MANUFACTURA                     */}
      {/* ===================================================================== */}
      {subTab === 'providers' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {providers.length === 0 ? (
            <div
              className={`md:col-span-2 p-10 rounded-2xl border text-center space-y-2 ${
                isLight ? 'bg-white border-zinc-200' : 'bg-zinc-900/50 border-zinc-800'
              }`}
            >
              <Factory size={32} className="mx-auto text-slate-500" />
              <p className="text-sm font-bold">Aún no hay proveedores de manufactura cargados</p>
              <p className="text-xs text-slate-400">
                Agrega tus talleres, mueblistas e instaladores con su correo electrónico y dirección de despacho de materiales.
              </p>
            </div>
          ) : (
            providers.map((prov) => (
              <div
                key={prov.id}
                className={`p-5 rounded-2xl border flex flex-col justify-between gap-4 ${
                  isLight ? 'bg-white border-zinc-200 shadow-sm' : 'bg-zinc-900/60 border-zinc-800'
                }`}
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-base font-extrabold">{prov.name}</h3>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                            prov.active
                              ? 'bg-emerald-500/15 text-emerald-500'
                              : 'bg-zinc-500/20 text-slate-400'
                          }`}
                        >
                          {prov.active ? 'Activo' : 'Pausado'}
                        </span>
                      </div>
                      {prov.rut && <p className="text-[11px] text-slate-400">RUT: {prov.rut}</p>}
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEditProviderModal(prov)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-orange-500 hover:bg-orange-500/10 cursor-pointer"
                        title="Editar proveedor"
                      >
                        <Edit2 size={15} />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteProvider(prov)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-red-500 hover:bg-red-500/10 cursor-pointer"
                        title="Eliminar proveedor"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1 text-xs">
                    <div className="flex items-center gap-2 text-slate-400">
                      <Mail size={13} className="text-orange-500 shrink-0" />
                      <span className="truncate">{prov.email}</span>
                    </div>
                    {prov.phone && (
                      <div className="flex items-center gap-2 text-slate-400">
                        <Phone size={13} className="text-orange-500 shrink-0" />
                        <span>{prov.phone}</span>
                      </div>
                    )}
                    <div className="flex items-start gap-2 text-slate-400">
                      <MapPin size={13} className="text-orange-500 shrink-0 mt-0.5" />
                      <span>
                        <strong>Despacho materiales:</strong>{' '}
                        {prov.workshopAddress || 'Sin dirección registrada'}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {(prov.serviceModes || []).map((m) => (
                      <span
                        key={m}
                        className="px-2 py-0.5 rounded-lg bg-orange-500/15 text-orange-500 text-[10.5px] font-bold"
                      >
                        {PURCHASE_SERVICE_MODE_META[m]?.shortLabel || m}
                      </span>
                    ))}
                  </div>

                  <div className="text-[11px] text-slate-400">
                    <strong>Cobertura:</strong> {(prov.regions || ['Todas']).join(', ')}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL APROBAR Y ENVIAR A PROVEEDORES                                  */}
      {/* ===================================================================== */}
      {broadcastOrder && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <div
            className={`w-full max-w-lg rounded-2xl border p-5 shadow-2xl space-y-4 ${
              isLight ? 'bg-white border-zinc-200 text-zinc-900' : 'bg-zinc-900 border-zinc-800 text-white'
            }`}
          >
            <div className="flex items-center justify-between border-b pb-3 border-zinc-200 dark:border-zinc-800">
              <div>
                <h3 className="font-extrabold text-base">
                  Aprobar y Enviar Orden {broadcastOrder.orderCode}
                </h3>
                <p className="text-xs text-slate-400">
                  {broadcastOrder.projectName} · {broadcastOrder.serviceModeLabel}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBroadcastOrder(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <div>
              <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block mb-1">
                Tarifa Estandarizada a Pagar al Proveedor (CLP)
              </label>
              <input
                type="number"
                min={0}
                step={1000}
                value={broadcastPayoutClp}
                onChange={(e) => setBroadcastPayoutClp(Number(e.target.value) || 0)}
                className={`w-full px-3 py-2.5 rounded-xl border text-sm font-mono font-bold ${
                  isLight
                    ? 'bg-zinc-50 border-zinc-300 text-zinc-900'
                    : 'bg-zinc-950 border-zinc-700 text-white'
                }`}
              />
            </div>

            <div className="space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Proveedores Destinatarios ({selectedProviderIds.length} seleccionados)
              </div>
              {providers.filter((p) => p.active).length === 0 ? (
                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-500">
                  No tienes proveedores de manufactura activos. Crea al menos uno en la pestaña "Proveedores de Manufactura".
                </div>
              ) : (
                <div className="max-h-52 overflow-y-auto space-y-1.5 pr-1">
                  {providers
                    .filter((p) => p.active)
                    .map((p) => {
                      const checked = selectedProviderIds.includes(p.id);
                      return (
                        <label
                          key={p.id}
                          className={`flex items-center justify-between gap-2 p-2.5 rounded-xl border text-xs cursor-pointer ${
                            checked
                              ? 'border-orange-500/50 bg-orange-500/10'
                              : isLight
                              ? 'border-zinc-200 bg-zinc-50'
                              : 'border-zinc-800 bg-zinc-950/60'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setSelectedProviderIds((prev) =>
                                  prev.includes(p.id)
                                    ? prev.filter((id) => id !== p.id)
                                    : [...prev, p.id]
                                )
                              }
                              className="accent-orange-500 w-4 h-4 cursor-pointer"
                            />
                            <div className="min-w-0">
                              <div className="font-bold truncate">{p.name}</div>
                              <div className="text-[11px] text-slate-400 truncate">
                                {p.email} · {(p.regions || ['Todas']).join(', ')}
                              </div>
                            </div>
                          </div>
                        </label>
                      );
                    })}
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-zinc-200 dark:border-zinc-800">
              <button
                type="button"
                onClick={() => setBroadcastOrder(null)}
                className="px-3.5 py-2 rounded-xl text-xs font-bold text-slate-400 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isBroadcasting || selectedProviderIds.length === 0}
                onClick={() => void handleConfirmBroadcast()}
                className="px-4 py-2 rounded-xl bg-orange-500 hover:bg-orange-600 disabled:opacity-50 text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
              >
                {isBroadcasting ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <Send size={14} />
                )}
                <span>Enviar Correos ("Tomo el proyecto")</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL CREAR / EDITAR PROVEEDOR DE MANUFACTURA                         */}
      {/* ===================================================================== */}
      {isProviderModalOpen && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <form
            onSubmit={handleSaveProvider}
            className={`w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl border p-5 shadow-2xl space-y-4 ${
              isLight ? 'bg-white border-zinc-200 text-zinc-900' : 'bg-zinc-900 border-zinc-800 text-white'
            }`}
          >
            <div className="flex items-center justify-between border-b pb-3 border-zinc-200 dark:border-zinc-800">
              <h3 className="font-extrabold text-base">
                {editingProviderId
                  ? 'Editar Proveedor de Manufactura'
                  : 'Nuevo Proveedor de Manufactura'}
              </h3>
              <button
                type="button"
                onClick={() => setIsProviderModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] font-bold uppercase text-slate-400 block mb-1">
                  Nombre Taller / Empresa *
                </label>
                <input
                  type="text"
                  required
                  value={providerForm.name}
                  onChange={(e) => setProviderForm({ ...providerForm, name: e.target.value })}
                  placeholder="Ej. Taller CNC Santiago Sur"
                  className={`w-full px-3 py-2 rounded-xl border text-xs font-semibold ${
                    isLight
                      ? 'bg-zinc-50 border-zinc-300 text-zinc-900'
                      : 'bg-zinc-950 border-zinc-700 text-white'
                  }`}
                />
              </div>
              <div>
                <label className="text-[11px] font-bold uppercase text-slate-400 block mb-1">
                  Correo de Órdenes *
                </label>
                <input
                  type="email"
                  required
                  value={providerForm.email}
                  onChange={(e) => setProviderForm({ ...providerForm, email: e.target.value })}
                  placeholder="ordenes@taller.cl"
                  className={`w-full px-3 py-2 rounded-xl border text-xs font-semibold ${
                    isLight
                      ? 'bg-zinc-50 border-zinc-300 text-zinc-900'
                      : 'bg-zinc-950 border-zinc-700 text-white'
                  }`}
                />
              </div>
              <div>
                <label className="text-[11px] font-bold uppercase text-slate-400 block mb-1">
                  RUT
                </label>
                <input
                  type="text"
                  value={providerForm.rut}
                  onChange={(e) => setProviderForm({ ...providerForm, rut: e.target.value })}
                  placeholder="76.123.456-7"
                  className={`w-full px-3 py-2 rounded-xl border text-xs font-semibold ${
                    isLight
                      ? 'bg-zinc-50 border-zinc-300 text-zinc-900'
                      : 'bg-zinc-950 border-zinc-700 text-white'
                  }`}
                />
              </div>
              <div>
                <label className="text-[11px] font-bold uppercase text-slate-400 block mb-1">
                  Teléfono / WhatsApp
                </label>
                <input
                  type="tel"
                  value={providerForm.phone}
                  onChange={(e) => setProviderForm({ ...providerForm, phone: e.target.value })}
                  placeholder="+56 9 1234 5678"
                  className={`w-full px-3 py-2 rounded-xl border text-xs font-semibold ${
                    isLight
                      ? 'bg-zinc-50 border-zinc-300 text-zinc-900'
                      : 'bg-zinc-950 border-zinc-700 text-white'
                  }`}
                />
              </div>
            </div>

            <div>
              <label className="text-[11px] font-bold uppercase text-slate-400 block mb-1">
                Dirección de Taller (para Despacho de Materiales) *
              </label>
              <input
                type="text"
                required
                value={providerForm.workshopAddress}
                onChange={(e) =>
                  setProviderForm({ ...providerForm, workshopAddress: e.target.value })
                }
                placeholder="Av. Industrial 4500, Galpón 3, Quilicura, Santiago"
                className={`w-full px-3 py-2 rounded-xl border text-xs font-semibold ${
                  isLight
                    ? 'bg-zinc-50 border-zinc-300 text-zinc-900'
                    : 'bg-zinc-950 border-zinc-700 text-white'
                }`}
              />
            </div>

            <div>
              <span className="text-[11px] font-bold uppercase text-slate-400 block mb-1.5">
                Modalidades que Cubre
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {ALL_MODES.map((m) => {
                  const active = providerForm.serviceModes.includes(m);
                  return (
                    <button
                      key={m}
                      type="button"
                      onClick={() => toggleModeInProviderForm(m)}
                      className={`px-3 py-2 rounded-xl border text-xs font-bold cursor-pointer transition-all ${
                        active
                          ? 'bg-orange-500 text-white border-orange-500'
                          : isLight
                          ? 'bg-zinc-50 border-zinc-300 text-zinc-700'
                          : 'bg-zinc-950 border-zinc-700 text-slate-300'
                      }`}
                    >
                      {PURCHASE_SERVICE_MODE_META[m].shortLabel}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <span className="text-[11px] font-bold uppercase text-slate-400 block mb-1.5">
                Cobertura por Región
              </span>
              <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto p-2 rounded-xl border border-zinc-200 dark:border-zinc-800">
                <button
                  type="button"
                  onClick={() => toggleRegionInProviderForm('Todas')}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                    providerForm.regions.includes('Todas')
                      ? 'bg-orange-500 text-white'
                      : 'bg-zinc-500/15 text-slate-400'
                  }`}
                >
                  Todas las regiones
                </button>
                {CHILE_REGIONS_DATA.map((r) => {
                  const active = providerForm.regions.includes(r.region);
                  return (
                    <button
                      key={r.region}
                      type="button"
                      onClick={() => toggleRegionInProviderForm(r.region)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                        active
                          ? 'bg-orange-500 text-white'
                          : 'bg-zinc-500/15 text-slate-400'
                      }`}
                    >
                      {r.region}
                    </button>
                  );
                })}
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs font-bold cursor-pointer">
              <input
                type="checkbox"
                checked={providerForm.active}
                onChange={(e) => setProviderForm({ ...providerForm, active: e.target.checked })}
                className="accent-orange-500 w-4 h-4"
              />
              <span>Proveedor activo para recibir ofertas por correo</span>
            </label>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-zinc-200 dark:border-zinc-800">
              <button
                type="button"
                onClick={() => setIsProviderModalOpen(false)}
                className="px-3.5 py-2 rounded-xl text-xs font-bold text-slate-400 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={isSavingProvider}
                className="px-4 py-2 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
              >
                {isSavingProvider && <Loader2 size={14} className="animate-spin" />}
                <span>Guardar Proveedor</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL CREAR ORDEN MANUAL                                              */}
      {/* ===================================================================== */}
      {isManualOrderOpen && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <form
            onSubmit={handleCreateManualOrder}
            className={`w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl border p-5 shadow-2xl space-y-3.5 ${
              isLight ? 'bg-white border-zinc-200 text-zinc-900' : 'bg-zinc-900 border-zinc-800 text-white'
            }`}
          >
            <div className="flex items-center justify-between border-b pb-3 border-zinc-200 dark:border-zinc-800">
              <h3 className="font-extrabold text-base">Crear Orden de Manufactura Manual</h3>
              <button
                type="button"
                onClick={() => setIsManualOrderOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                required
                placeholder="Nombre del Proyecto *"
                value={manualForm.projectName}
                onChange={(e) => setManualForm({ ...manualForm, projectName: e.target.value })}
                className={`px-3 py-2 rounded-xl border text-xs font-semibold ${
                  isLight ? 'bg-zinc-50 border-zinc-300' : 'bg-zinc-950 border-zinc-700'
                }`}
              />
              <select
                value={manualForm.serviceMode}
                onChange={(e) =>
                  setManualForm({
                    ...manualForm,
                    serviceMode: e.target.value as PurchaseServiceMode,
                  })
                }
                className={`px-3 py-2 rounded-xl border text-xs font-semibold ${
                  isLight ? 'bg-zinc-50 border-zinc-300' : 'bg-zinc-950 border-zinc-700'
                }`}
              >
                {ALL_MODES.map((m) => (
                  <option key={m} value={m}>
                    {PURCHASE_SERVICE_MODE_META[m].label}
                  </option>
                ))}
              </select>
              <input
                type="text"
                required
                placeholder="Nombre Cliente *"
                value={manualForm.customerName}
                onChange={(e) => setManualForm({ ...manualForm, customerName: e.target.value })}
                className={`px-3 py-2 rounded-xl border text-xs font-semibold ${
                  isLight ? 'bg-zinc-50 border-zinc-300' : 'bg-zinc-950 border-zinc-700'
                }`}
              />
              <input
                type="email"
                placeholder="Correo Cliente"
                value={manualForm.customerEmail}
                onChange={(e) => setManualForm({ ...manualForm, customerEmail: e.target.value })}
                className={`px-3 py-2 rounded-xl border text-xs font-semibold ${
                  isLight ? 'bg-zinc-50 border-zinc-300' : 'bg-zinc-950 border-zinc-700'
                }`}
              />
              <select
                value={manualForm.region}
                onChange={(e) => {
                  const found = CHILE_REGIONS_DATA.find((r) => r.region === e.target.value);
                  setManualForm({
                    ...manualForm,
                    region: e.target.value,
                    city: found?.cities[0] || '',
                    commune: found?.communes[0] || '',
                  });
                }}
                className={`px-3 py-2 rounded-xl border text-xs font-semibold ${
                  isLight ? 'bg-zinc-50 border-zinc-300' : 'bg-zinc-950 border-zinc-700'
                }`}
              >
                {CHILE_REGIONS_DATA.map((r) => (
                  <option key={r.region} value={r.region}>
                    {r.region}
                  </option>
                ))}
              </select>
              <select
                value={manualForm.commune}
                onChange={(e) => setManualForm({ ...manualForm, commune: e.target.value })}
                className={`px-3 py-2 rounded-xl border text-xs font-semibold ${
                  isLight ? 'bg-zinc-50 border-zinc-300' : 'bg-zinc-950 border-zinc-700'
                }`}
              >
                {manualRegionData.communes.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <div>
                <label className="text-[10px] font-bold uppercase text-slate-400 block mb-1">
                  Total Cliente (CLP)
                </label>
                <input
                  type="number"
                  min={0}
                  value={manualForm.customerTotalClp}
                  onChange={(e) =>
                    setManualForm({ ...manualForm, customerTotalClp: Number(e.target.value) || 0 })
                  }
                  className={`w-full px-3 py-2 rounded-xl border text-xs font-mono font-bold ${
                    isLight ? 'bg-zinc-50 border-zinc-300' : 'bg-zinc-950 border-zinc-700'
                  }`}
                />
              </div>
              <div>
                <label className="text-[10px] font-bold uppercase text-slate-400 block mb-1">
                  Pago Estandarizado Taller (CLP)
                </label>
                <input
                  type="number"
                  min={0}
                  value={manualForm.providerPayoutClp}
                  onChange={(e) =>
                    setManualForm({ ...manualForm, providerPayoutClp: Number(e.target.value) || 0 })
                  }
                  className={`w-full px-3 py-2 rounded-xl border text-xs font-mono font-bold ${
                    isLight ? 'bg-zinc-50 border-zinc-300' : 'bg-zinc-950 border-zinc-700'
                  }`}
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-zinc-200 dark:border-zinc-800">
              <button
                type="button"
                onClick={() => setIsManualOrderOpen(false)}
                className="px-3.5 py-2 rounded-xl text-xs font-bold text-slate-400 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={isCreatingManualOrder}
                className="px-4 py-2 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
              >
                {isCreatingManualOrder && <Loader2 size={14} className="animate-spin" />}
                <span>Crear Orden</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
