import React, { useMemo, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  ClipboardCheck,
  FileText,
  Home,
  Layers,
  MapPin,
  Package,
  Send,
  ShoppingCart,
  Sliders,
  Wrench,
  X,
  AlertCircle,
  Loader2,
} from 'lucide-react';
import { useAdminStore } from '../../store/adminStore';
import { useKitchenStore } from '../../store/kitchenStore';
import { useStore } from '../../store';
import { calculateKitchenDualQuote } from '../../utils/kitchenB2BPricing';
import {
  CHILE_REGIONS_DATA,
  PURCHASE_SERVICE_MODE_META,
  PurchaseServiceMode,
} from '../../types/purchaseQuote';
import { createManufacturingOrder } from '../../utils/manufacturingOrdersApiService';

interface QuoteServiceEditorPopoverProps {
  isOpen: boolean;
  onClose: () => void;
  isLight: boolean;
  isFreeUser: boolean;
  canAccessIndustrialOutputs: boolean;
  onDownloadCommercialPdf: () => void;
  onOpenB2BModal?: () => void;
}

const SERVICE_MODES_ORDER: PurchaseServiceMode[] = [
  'cut_and_edge',
  'fabricated',
  'fabricated_and_installed',
];

export function QuoteServiceEditorPopover({
  isOpen,
  onClose,
  isLight,
  isFreeUser,
  canAccessIndustrialOutputs,
  onDownloadCommercialPdf,
  onOpenB2BModal,
}: QuoteServiceEditorPopoverProps) {
  const {
    quoteServiceConfig,
    updateQuoteServiceConfig,
    manufacturingRates,
    livePriceDisplayMode,
    setLivePriceDisplayMode,
    liveSaleMarginPercent,
    setLiveSaleMarginPercent,
    liveSaleMarginFurniturePercent,
    liveSaleMarginCountertopPercent,
    differentiateMargins,
    currentUser,
    supplies,
    textures,
  } = useAdminStore();

  const cabinets = useKitchenStore((s) => s.cabinets);
  const countertopConfig = useKitchenStore((s) => s.countertopConfig);
  const auxiliaryCountertops = useKitchenStore((s) => s.auxiliaryCountertops);
  const roomConfig = useKitchenStore((s) => s.roomConfig);
  const walls = useKitchenStore((s) => s.walls);
  const golaSystem = useKitchenStore((s) => s.golaSystem);
  const showSocle = useKitchenStore((s) => s.showSocle);
  const socleHeight = useKitchenStore((s) => s.socleHeight);
  const socleFinish = useKitchenStore((s) => s.socleFinish);
  const handleConfig = useKitchenStore((s) => s.handleConfig);
  const islandBackConfig = useKitchenStore((s) => s.islandBackConfig);
  const spaceDecoration = useKitchenStore((s) => s.spaceDecoration);
  const gThickness = useStore((s) => s.thickness);
  const gStructColor = useStore((s) => s.structureColor);
  const gStructMat = useStore((s) => s.structureMaterial);
  const gDoorColor = useStore((s) => s.doorColor);
  const gDoorMat = useStore((s) => s.doorMaterial);
  const gDrawerFrontColor = useStore((s) => s.drawerFrontColor);
  const gDrawerFrontMat = useStore((s) => s.drawerFrontMaterial);
  const gBackMat = useStore((s) => s.backMaterial);
  const gBackThick = useStore((s) => s.backThickness);
  const gHplBalancer = useStore((s) => s.hplBalancer);
  const gAssembly = useStore((s) => s.assemblyType);
  const gDrawerAssembly = useStore((s) => s.drawerAssemblyType);
  const gDrawerHw = useStore((s) => s.drawerHardware);
  const gEdgeCab = useStore((s) => s.edgeBandingThicknessCabinets);
  const gEdgeFront = useStore((s) => s.edgeBandingThicknessFronts);

  const [isPurchaseFormOpen, setIsPurchaseFormOpen] = useState(false);
  const [customerName, setCustomerName] = useState(currentUser?.full_name || '');
  const [customerEmail, setCustomerEmail] = useState(currentUser?.email || '');
  const [customerPhone, setCustomerPhone] = useState(currentUser?.phone || '');
  const [customerAddress, setCustomerAddress] = useState(currentUser?.address || '');
  const [projectName, setProjectName] = useState('Proyecto Cocina Integral 3D');
  const [orderNotes, setOrderNotes] = useState('');
  const [isSubmittingOrder, setIsSubmittingOrder] = useState(false);
  const [orderFeedback, setOrderFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const selectedRegionData = useMemo(() => {
    return (
      CHILE_REGIONS_DATA.find((r) => r.region === quoteServiceConfig.region) ||
      CHILE_REGIONS_DATA[0]
    );
  }, [quoteServiceConfig.region]);

  const marginFurniture = differentiateMargins
    ? liveSaleMarginFurniturePercent
    : liveSaleMarginPercent;
  const marginCountertop = differentiateMargins
    ? liveSaleMarginCountertopPercent
    : liveSaleMarginPercent;

  // Comparativo en vivo de las 3 modalidades
  const quotesByMode = useMemo(() => {
    const result = {} as Record<PurchaseServiceMode, ReturnType<typeof calculateKitchenDualQuote>>;
    for (const mode of SERVICE_MODES_ORDER) {
      result[mode] = calculateKitchenDualQuote(marginFurniture, 0, cabinets, marginCountertop, {
        ...quoteServiceConfig,
        serviceMode: mode,
      });
    }
    return result;
  }, [
    cabinets,
    countertopConfig,
    auxiliaryCountertops,
    roomConfig,
    walls,
    golaSystem,
    showSocle,
    socleHeight,
    socleFinish,
    handleConfig,
    islandBackConfig,
    spaceDecoration,
    gThickness,
    gStructColor,
    gStructMat,
    gDoorColor,
    gDoorMat,
    gDrawerFrontColor,
    gDrawerFrontMat,
    gBackMat,
    gBackThick,
    gHplBalancer,
    gAssembly,
    gDrawerAssembly,
    gDrawerHw,
    gEdgeCab,
    gEdgeFront,
    supplies,
    textures,
    quoteServiceConfig,
    manufacturingRates,
    marginFurniture,
    marginCountertop,
  ]);

  if (!isOpen) return null;

  const activeQuote = quotesByMode[quoteServiceConfig.serviceMode];
  const activeDisplayTotalClp = isFreeUser
    ? activeQuote.freeUserTotalBrutoClp
    : livePriceDisplayMode === 'cost'
    ? activeQuote.proUserTotalBrutoClp
    : activeQuote.totalPvpBrutoClp;

  const handleRegionChange = (regionName: string) => {
    const found = CHILE_REGIONS_DATA.find((r) => r.region === regionName);
    updateQuoteServiceConfig({
      region: regionName,
      city: found?.cities[0] || '',
      commune: found?.communes[0] || '',
    });
  };

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerName.trim() || !customerEmail.trim()) {
      setOrderFeedback({
        type: 'error',
        message: 'Ingresa tu nombre y correo electrónico para registrar la solicitud.',
      });
      return;
    }

    setIsSubmittingOrder(true);
    setOrderFeedback(null);

    const customerTotal = isFreeUser
      ? activeQuote.freeUserTotalBrutoClp
      : activeQuote.proUserTotalBrutoClp;

    const res = await createManufacturingOrder({
      projectName: projectName.trim() || 'Proyecto Cocina Integral 3D',
      serviceMode: quoteServiceConfig.serviceMode,
      customerTier: isFreeUser ? 'free' : 'pro',
      customerName: customerName.trim(),
      customerEmail: customerEmail.trim(),
      customerPhone: customerPhone.trim(),
      region: quoteServiceConfig.region,
      city: quoteServiceConfig.city,
      commune: quoteServiceConfig.commune,
      address: customerAddress.trim(),
      propertyType: quoteServiceConfig.propertyType,
      buildingAccess: quoteServiceConfig.buildingAccess,
      buildingFloor:
        quoteServiceConfig.propertyType === 'building'
          ? quoteServiceConfig.buildingFloor
          : undefined,
      includeSiteMeasurement:
        quoteServiceConfig.serviceMode === 'fabricated_and_installed'
          ? quoteServiceConfig.includeSiteMeasurement
          : false,
      cabinetsCount: activeQuote.cabinetsCount,
      netPanelsAreaM2: activeQuote.netPanelsAreaM2,
      boardCountEstimated: activeQuote.boardCountEstimated,
      customerTotalClp: customerTotal,
      providerPayoutClp: activeQuote.providerPayoutNetoClp,
      notes: orderNotes.trim(),
      technicalSummary: {
        partsCount: activeQuote.partsCount,
        edgeBandingTotalMeters: activeQuote.edgeBandingTotalMeters,
        subtotalMaterialsClp: activeQuote.subtotalMaterialsClp,
        subtotalHardwareClp: activeQuote.subtotalHardwareClp,
        subtotalEdgeBandingClp: activeQuote.subtotalEdgeBandingClp,
        subtotalManufacturingClp: activeQuote.subtotalManufacturingClp,
        subtotalPreAssemblyClp: activeQuote.subtotalPreAssemblyClp,
        subtotalInstallationClp: activeQuote.subtotalInstallationClp,
        subtotalAccessSurchargeClp: activeQuote.subtotalAccessSurchargeClp,
        subtotalSiteMeasurementClp: activeQuote.subtotalSiteMeasurementClp,
        subtotalCountertopClp: activeQuote.subtotalCountertopClp,
        materialsAndConstruction: {
          thicknessCm: gThickness,
          structureMaterial: gStructMat,
          structureColor: gStructColor,
          doorMaterial: gDoorMat,
          doorColor: gDoorColor,
          drawerFrontMaterial: gDrawerFrontMat,
          drawerFrontColor: gDrawerFrontColor,
          backMaterial: gBackMat,
          backThicknessMm: gBackThick,
          hplBalancer: gHplBalancer,
          assemblyType: gAssembly,
          drawerAssemblyType: gDrawerAssembly,
          drawerHardware: gDrawerHw,
          edgeBandingThicknessCabinetsMm: gEdgeCab,
          edgeBandingThicknessFrontsMm: gEdgeFront,
          golaSystem,
          handleConfig,
          showSocle,
          socleHeightCm: socleHeight,
          socleFinish,
        },
        boardBreakdown: activeQuote.b2bItems
          .filter((it) => it.category === 'tableros')
          .map((it) => ({ name: it.name, qty: it.qty, unit: it.unit, detail: it.detail })),
        hardwareBreakdown: activeQuote.b2bItems
          .filter((it) => it.category === 'herrajes')
          .map((it) => ({ name: it.name, qty: it.qty, unit: it.unit })),
        cabinets: cabinets.map((c) => ({
          id: c.id,
          type: c.type,
          variant: c.variant,
          width: c.width,
          height: c.height,
          depth: c.depth,
          hingeSide: c.hingeSide,
          doorColor: c.doorColor,
          structureColor: c.structureColor,
          doorMaterial: c.doorMaterial,
          backMaterial: c.backMaterial,
          backThickness: c.backThickness,
          accessories: c.accessories,
        })),
        countertopConfig,
        islandBackConfig,
        auxiliaryCountertops,
      },
    });

    setIsSubmittingOrder(false);

    if (!res.ok) {
      setOrderFeedback({
        type: 'error',
        message:
          res.error ||
          'No se pudo enviar la solicitud al servidor. Verifica tu conexión e intenta nuevamente.',
      });
      return;
    }

    setOrderFeedback({
      type: 'success',
      message: `¡Solicitud ${res.order?.orderCode || ''} registrada! Un administrador Arquify validará tu pedido y lo asignará a nuestra red de talleres.`,
    });
    setIsPurchaseFormOpen(false);
  };

  return (
    <div
      className={`fixed inset-x-3 bottom-16 lg:inset-x-auto lg:left-1/2 lg:-translate-x-1/2 lg:bottom-16 z-50 w-auto lg:w-[680px] max-w-[96vw] max-h-[80vh] flex flex-col rounded-2xl border backdrop-blur-xl shadow-2xl overflow-hidden animate-in fade-in slide-in-from-bottom-2 duration-150 ${
        isLight
          ? 'bg-white/97 border-slate-200 text-slate-900'
          : 'bg-zinc-950/97 border-zinc-800 text-slate-100'
      }`}
    >
      {/* Header */}
      <div
        className={`px-4 py-3 border-b flex items-center justify-between gap-3 shrink-0 ${
          isLight ? 'bg-slate-50/90 border-slate-200' : 'bg-zinc-900/90 border-zinc-800'
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="p-1.5 rounded-xl bg-orange-500/15 text-orange-500 border border-orange-500/30 shrink-0">
            <Sliders size={16} />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-extrabold tracking-tight truncate">
              Editor de Cotización y Modalidad de Compra
            </h3>
            <p className={`text-[11px] truncate ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
              Elige el alcance del servicio para calcular el valor final en tiempo real
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
            isLight
              ? 'text-slate-500 hover:bg-slate-200/70 hover:text-slate-900'
              : 'text-slate-400 hover:bg-zinc-800 hover:text-white'
          }`}
          title="Cerrar editor de cotización"
        >
          <X size={16} />
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="p-4 overflow-y-auto space-y-4">
        {orderFeedback && (
          <div
            className={`p-3 rounded-xl border text-xs font-medium flex items-start gap-2 ${
              orderFeedback.type === 'success'
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-600 dark:text-emerald-300'
                : 'bg-red-500/10 border-red-500/30 text-red-600 dark:text-red-300'
            }`}
          >
            {orderFeedback.type === 'success' ? (
              <CheckCircle2 size={16} className="shrink-0 mt-0.5" />
            ) : (
              <AlertCircle size={16} className="shrink-0 mt-0.5" />
            )}
            <span>{orderFeedback.message}</span>
          </div>
        )}

        {/* Paso 1: 3 Modalidades */}
        <div>
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-orange-500">
              1. Modalidad de Servicio
            </span>
            <span className={`text-[11px] font-mono ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
              {activeQuote.cabinetsCount} módulos · {activeQuote.netPanelsAreaM2.toFixed(1)} m² netos
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {SERVICE_MODES_ORDER.map((mode) => {
              const meta = PURCHASE_SERVICE_MODE_META[mode];
              const q = quotesByMode[mode];
              const selected = quoteServiceConfig.serviceMode === mode;
              const priceClp = isFreeUser
                ? q.freeUserTotalBrutoClp
                : livePriceDisplayMode === 'cost'
                ? q.proUserTotalBrutoClp
                : q.totalPvpBrutoClp;

              return (
                <button
                  key={mode}
                  type="button"
                  onClick={() => updateQuoteServiceConfig({ serviceMode: mode })}
                  className={`p-3 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between gap-2 ${
                    selected
                      ? isLight
                        ? 'bg-orange-50/90 border-orange-500 ring-2 ring-orange-500/20'
                        : 'bg-orange-500/12 border-orange-500 ring-2 ring-orange-500/25'
                      : isLight
                      ? 'bg-white border-slate-200 hover:border-slate-300'
                      : 'bg-zinc-900/70 border-zinc-800 hover:border-zinc-700'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-1.5">
                      <span
                        className={`p-1 rounded-lg ${
                          selected
                            ? 'bg-orange-500 text-white'
                            : isLight
                            ? 'bg-slate-100 text-slate-600'
                            : 'bg-zinc-800 text-slate-300'
                        }`}
                      >
                        {mode === 'cut_and_edge' && <Layers size={13} />}
                        {mode === 'fabricated' && <Package size={13} />}
                        {mode === 'fabricated_and_installed' && <Wrench size={13} />}
                      </span>
                      {selected && (
                        <span className="text-[9.5px] font-extrabold uppercase tracking-wider px-1.5 py-0.5 rounded-full bg-orange-500 text-white">
                          Activo
                        </span>
                      )}
                    </div>
                    <div className="mt-2 text-xs font-bold leading-snug">{meta.label}</div>
                    <p
                      className={`mt-1 text-[10.5px] leading-snug ${
                        isLight ? 'text-slate-500' : 'text-slate-400'
                      }`}
                    >
                      {meta.description}
                    </p>
                  </div>
                  <div className="pt-2 border-t border-zinc-200/60 dark:border-zinc-800/80">
                    <div className="text-[10px] uppercase tracking-wider text-slate-400">
                      {isFreeUser ? 'Total IVA incl.' : livePriceDisplayMode === 'cost' ? 'Tarifa Pro (IVA incl.)' : 'PVP Cliente (IVA incl.)'}
                    </div>
                    <div className="text-sm font-black font-mono text-orange-500 tabular-nums">
                      ${priceClp.toLocaleString('es-CL')}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Paso 2: Ubicación y Acceso */}
        <div
          className={`p-3.5 rounded-xl border space-y-3 ${
            isLight ? 'bg-slate-50/80 border-slate-200' : 'bg-zinc-900/60 border-zinc-800'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-orange-500 flex items-center gap-1.5">
              <MapPin size={13} />
              <span>2. Ubicación y Condiciones de Acceso</span>
            </span>
            {quoteServiceConfig.serviceMode === 'fabricated_and_installed' && (
              <span className="text-[10px] font-semibold text-emerald-500">
                Aplica cálculo de instalación
              </span>
            )}
          </div>

          {/* Región / Ciudad / Comuna */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <div>
              <label className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-1">
                Región
              </label>
              <select
                value={quoteServiceConfig.region}
                onChange={(e) => handleRegionChange(e.target.value)}
                className={`w-full px-2.5 py-2 rounded-lg border text-xs font-semibold outline-none focus:border-orange-500 ${
                  isLight
                    ? 'bg-white border-slate-300 text-slate-800'
                    : 'bg-zinc-950 border-zinc-700 text-slate-100'
                }`}
              >
                {CHILE_REGIONS_DATA.map((r) => (
                  <option key={r.region} value={r.region}>
                    {r.region}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-1">
                Ciudad
              </label>
              <select
                value={quoteServiceConfig.city}
                onChange={(e) => updateQuoteServiceConfig({ city: e.target.value })}
                className={`w-full px-2.5 py-2 rounded-lg border text-xs font-semibold outline-none focus:border-orange-500 ${
                  isLight
                    ? 'bg-white border-slate-300 text-slate-800'
                    : 'bg-zinc-950 border-zinc-700 text-slate-100'
                }`}
              >
                {selectedRegionData.cities.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-1">
                Comuna
              </label>
              <select
                value={quoteServiceConfig.commune}
                onChange={(e) => updateQuoteServiceConfig({ commune: e.target.value })}
                className={`w-full px-2.5 py-2 rounded-lg border text-xs font-semibold outline-none focus:border-orange-500 ${
                  isLight
                    ? 'bg-white border-slate-300 text-slate-800'
                    : 'bg-zinc-950 border-zinc-700 text-slate-100'
                }`}
              >
                {selectedRegionData.communes.map((com) => (
                  <option key={com} value={com}>
                    {com}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Casa vs Edificio + Ascensor vs Escalera + Visita Rectificación */}
          {quoteServiceConfig.serviceMode === 'fabricated_and_installed' && (
            <div className="space-y-2.5 pt-2 border-t border-zinc-200/70 dark:border-zinc-800">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-1">
                    Tipo de Propiedad
                  </span>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => updateQuoteServiceConfig({ propertyType: 'house' })}
                      className={`px-2.5 py-1.5 rounded-lg border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                        quoteServiceConfig.propertyType === 'house'
                          ? 'bg-orange-500 text-white border-orange-500'
                          : isLight
                          ? 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
                          : 'bg-zinc-950 border-zinc-700 text-slate-300 hover:bg-zinc-800'
                      }`}
                    >
                      <Home size={13} />
                      <span>Casa</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => updateQuoteServiceConfig({ propertyType: 'building' })}
                      className={`px-2.5 py-1.5 rounded-lg border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                        quoteServiceConfig.propertyType === 'building'
                          ? 'bg-orange-500 text-white border-orange-500'
                          : isLight
                          ? 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
                          : 'bg-zinc-950 border-zinc-700 text-slate-300 hover:bg-zinc-800'
                      }`}
                    >
                      <Building2 size={13} />
                      <span>Edificio</span>
                    </button>
                  </div>
                </div>

                {quoteServiceConfig.propertyType === 'building' && (
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-1">
                      Acceso de Subida y Piso
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => updateQuoteServiceConfig({ buildingAccess: 'elevator' })}
                        className={`flex-1 px-2 py-1.5 rounded-lg border text-xs font-bold cursor-pointer transition-all ${
                          quoteServiceConfig.buildingAccess === 'elevator'
                            ? 'bg-orange-500 text-white border-orange-500'
                            : isLight
                            ? 'bg-white border-slate-300 text-slate-700'
                            : 'bg-zinc-950 border-zinc-700 text-slate-300'
                        }`}
                      >
                        Ascensor
                      </button>
                      <button
                        type="button"
                        onClick={() => updateQuoteServiceConfig({ buildingAccess: 'stairs' })}
                        className={`flex-1 px-2 py-1.5 rounded-lg border text-xs font-bold cursor-pointer transition-all ${
                          quoteServiceConfig.buildingAccess === 'stairs'
                            ? 'bg-orange-500 text-white border-orange-500'
                            : isLight
                            ? 'bg-white border-slate-300 text-slate-700'
                            : 'bg-zinc-950 border-zinc-700 text-slate-300'
                        }`}
                      >
                        Escalera
                      </button>
                      <input
                        type="number"
                        min={1}
                        max={60}
                        value={quoteServiceConfig.buildingFloor || 2}
                        onChange={(e) =>
                          updateQuoteServiceConfig({
                            buildingFloor: Math.max(1, Number(e.target.value) || 1),
                          })
                        }
                        title="Número de piso"
                        className={`w-14 px-2 py-1.5 rounded-lg border text-xs font-mono font-bold text-center ${
                          isLight
                            ? 'bg-white border-slate-300 text-slate-800'
                            : 'bg-zinc-950 border-zinc-700 text-white'
                        }`}
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Visita de rectificación de medidas */}
              <label className="flex items-center justify-between gap-2 p-2.5 rounded-lg border border-dashed border-orange-500/40 bg-orange-500/5 cursor-pointer">
                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={quoteServiceConfig.includeSiteMeasurement}
                    onChange={(e) =>
                      updateQuoteServiceConfig({ includeSiteMeasurement: e.target.checked })
                    }
                    className="accent-orange-500 w-4 h-4 cursor-pointer"
                  />
                  <div>
                    <div className="text-xs font-bold flex items-center gap-1.5">
                      <ClipboardCheck size={13} className="text-orange-500" />
                      <span>Visita técnica de rectificación de medidas en obra</span>
                    </div>
                    <p className="text-[10.5px] text-slate-400">
                      Valor estandarizado configurado: $
                      {(manufacturingRates.siteMeasurementVisitFeeClp ?? 45000).toLocaleString(
                        'es-CL'
                      )}{' '}
                      CLP neto
                    </p>
                  </div>
                </div>
                <span className="text-xs font-mono font-bold text-orange-500 shrink-0">
                  +$
                  {(quoteServiceConfig.includeSiteMeasurement
                    ? manufacturingRates.siteMeasurementVisitFeeClp ?? 45000
                    : 0
                  ).toLocaleString('es-CL')}
                </span>
              </label>
            </div>
          )}
        </div>

        {/* Controles rápidos exclusivos para Pro / Empresa / Superadmin */}
        {!isFreeUser && (
          <div
            className={`p-3 rounded-xl border flex flex-wrap items-center justify-between gap-3 ${
              isLight ? 'bg-slate-50 border-slate-200' : 'bg-zinc-900/50 border-zinc-800'
            }`}
          >
            <div className="flex items-center gap-1.5">
              <span className="text-[10.5px] font-bold uppercase tracking-wider text-slate-400 mr-1">
                Visor superior:
              </span>
              {(['none', 'cost', 'sale'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setLivePriceDisplayMode(m)}
                  className={`px-2 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                    livePriceDisplayMode === m
                      ? 'bg-orange-500 text-white'
                      : isLight
                      ? 'bg-white border border-slate-200 text-slate-600'
                      : 'bg-zinc-800 text-slate-300'
                  }`}
                >
                  {m === 'none' ? 'Oculto' : m === 'cost' ? 'Costo Pro' : 'Venta Cliente'}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2 text-xs">
              <span className="text-[10.5px] font-bold uppercase tracking-wider text-slate-400">
                Margen Cliente:
              </span>
              <input
                type="number"
                min={0}
                max={300}
                value={liveSaleMarginPercent}
                onChange={(e) => setLiveSaleMarginPercent(Number(e.target.value) || 0)}
                className={`w-16 px-2 py-1 rounded-lg border text-xs font-mono font-bold text-center ${
                  isLight
                    ? 'bg-white border-slate-300 text-slate-900'
                    : 'bg-zinc-950 border-zinc-700 text-white'
                }`}
              />
              <span className="font-mono text-slate-400">%</span>
            </div>
          </div>
        )}

        {/* Formulario inline de Solicitud / Compra (Opción A: pasa a aprobación del Superadmin) */}
        {isPurchaseFormOpen && (
          <form
            onSubmit={handleSubmitOrder}
            className={`p-3.5 rounded-xl border space-y-2.5 ${
              isLight
                ? 'bg-emerald-50/60 border-emerald-200'
                : 'bg-emerald-950/20 border-emerald-900/50'
            }`}
          >
            <div className="text-xs font-extrabold uppercase tracking-wider text-emerald-500 flex items-center gap-1.5">
              <ShoppingCart size={14} />
              <span>Confirmar Solicitud de Compra (Pasa a validación Arquify)</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="text"
                required
                placeholder="Nombre del proyecto"
                value={projectName}
                onChange={(e) => setProjectName(e.target.value)}
                className={`px-2.5 py-2 rounded-lg border text-xs font-semibold ${
                  isLight
                    ? 'bg-white border-slate-300 text-slate-900'
                    : 'bg-zinc-950 border-zinc-700 text-white'
                }`}
              />
              <input
                type="text"
                required
                placeholder="Tu nombre completo"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                className={`px-2.5 py-2 rounded-lg border text-xs font-semibold ${
                  isLight
                    ? 'bg-white border-slate-300 text-slate-900'
                    : 'bg-zinc-950 border-zinc-700 text-white'
                }`}
              />
              <input
                type="email"
                required
                placeholder="Correo electrónico"
                value={customerEmail}
                onChange={(e) => setCustomerEmail(e.target.value)}
                className={`px-2.5 py-2 rounded-lg border text-xs font-semibold ${
                  isLight
                    ? 'bg-white border-slate-300 text-slate-900'
                    : 'bg-zinc-950 border-zinc-700 text-white'
                }`}
              />
              <input
                type="tel"
                placeholder="Teléfono / WhatsApp"
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                className={`px-2.5 py-2 rounded-lg border text-xs font-semibold ${
                  isLight
                    ? 'bg-white border-slate-300 text-slate-900'
                    : 'bg-zinc-950 border-zinc-700 text-white'
                }`}
              />
            </div>
            <input
              type="text"
              placeholder="Dirección exacta de obra / despacho (opcional)"
              value={customerAddress}
              onChange={(e) => setCustomerAddress(e.target.value)}
              className={`w-full px-2.5 py-2 rounded-lg border text-xs font-semibold ${
                isLight
                  ? 'bg-white border-slate-300 text-slate-900'
                  : 'bg-zinc-950 border-zinc-700 text-white'
              }`}
            />
            <textarea
              rows={2}
              placeholder="Comentarios adicionales (plazo deseado, horarios de acceso, etc.)"
              value={orderNotes}
              onChange={(e) => setOrderNotes(e.target.value)}
              className={`w-full px-2.5 py-2 rounded-lg border text-xs ${
                isLight
                  ? 'bg-white border-slate-300 text-slate-900'
                  : 'bg-zinc-950 border-zinc-700 text-white'
              }`}
            />
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setIsPurchaseFormOpen(false)}
                className="px-3 py-1.5 rounded-lg text-xs font-bold text-slate-400 hover:text-slate-200 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={isSubmittingOrder}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
              >
                {isSubmittingOrder ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <Send size={14} />
                )}
                <span>Enviar Solicitud de Compra</span>
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Footer Summary + Actions */}
      <div
        className={`px-4 py-3 border-t flex flex-wrap items-center justify-between gap-3 shrink-0 ${
          isLight ? 'bg-slate-50 border-slate-200' : 'bg-zinc-900/95 border-zinc-800'
        }`}
      >
        <div>
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
            {PURCHASE_SERVICE_MODE_META[quoteServiceConfig.serviceMode].label}
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-lg font-black font-mono text-orange-500 tabular-nums">
              ${activeDisplayTotalClp.toLocaleString('es-CL')} CLP
            </span>
            <span className="text-[10px] text-slate-400">IVA incluido</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              onDownloadCommercialPdf();
            }}
            className={`px-3 py-2 rounded-xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-all ${
              isLight
                ? 'bg-white hover:bg-slate-100 border-slate-300 text-slate-800'
                : 'bg-zinc-800 hover:bg-zinc-700 border-zinc-700 text-slate-100'
            }`}
          >
            <FileText size={14} />
            <span>Cotización PDF</span>
          </button>

          {canAccessIndustrialOutputs && onOpenB2BModal && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenB2BModal();
              }}
              className="px-3 py-2 rounded-xl bg-amber-600/20 hover:bg-amber-600/30 border border-amber-500/40 text-amber-500 text-xs font-bold cursor-pointer transition-all"
            >
              Detalle B2B
            </button>
          )}

          <button
            type="button"
            onClick={() => setIsPurchaseFormOpen((prev) => !prev)}
            className="px-3.5 py-2 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-extrabold flex items-center gap-1.5 shadow-md shadow-orange-500/20 cursor-pointer transition-all"
          >
            <ShoppingCart size={14} />
            <span>Comprar / Solicitar</span>
          </button>
        </div>
      </div>
    </div>
  );
}
