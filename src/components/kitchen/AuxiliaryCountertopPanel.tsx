import React, { useMemo } from 'react';
import {
  Trash2,
  Layers,
  CornerUpLeft,
  ArrowLeftRight,
  Ruler,
  Wrench,
  Check,
  AlertTriangle,
  X,
  Move,
  AlignCenterHorizontal,
} from 'lucide-react';
import { useKitchenStore } from '../../store/kitchenStore';
import { useAdminStore } from '../../store/adminStore';
import {
  AUX_MAX_CANTILEVER_WITHOUT_LEG_CM,
  AUX_MAX_PANEL_LENGTH_CM,
  AUX_MAX_PANEL_WIDTH_CM,
  AuxiliaryCountertopShape,
  AuxiliarySupportType,
  IGNIS_TERRA_LENGA_SPECS,
} from '../../types/auxiliaryCountertop';
import {
  getAvailableRunsForAuxCountertop,
  inspectIslandFlushRequirementForAuxL,
  resolveAuxiliaryCountertopGeometry,
} from '../../utils/auxiliaryCountertopGeometry';

interface AuxiliaryCountertopPanelProps {
  isLight?: boolean;
}

export function AuxiliaryCountertopPanel({ isLight = false }: AuxiliaryCountertopPanelProps) {
  const {
    auxiliaryCountertops,
    activeAuxCountertopId,
    setActiveAuxCountertopId,
    updateAuxiliaryCountertop,
    removeAuxiliaryCountertop,
    cabinets,
    countertopConfig,
    qstoneCatalog,
    islandBackConfig,
    setAuxIslandFlushAlert,
    walls,
    architecturalElements,
    roomConfig,
  } = useKitchenStore();
  const adminTextures = useAdminStore((s) => s.textures);

  const activeItem = useMemo(
    () => (auxiliaryCountertops || []).find((a) => a.id === activeAuxCountertopId) || null,
    [auxiliaryCountertops, activeAuxCountertopId]
  );

  const woodCatalog = useMemo(() => {
    const approved = (adminTextures || []).filter(
      (t) =>
        t.category === 'cubiertas_madera' &&
        t.active &&
        (t.approvalStatus === 'approved' || !t.approvalStatus)
    );
    if (approved.length > 0) return approved;
    return [
      {
        id: IGNIS_TERRA_LENGA_SPECS.textureId,
        name: IGNIS_TERRA_LENGA_SPECS.name,
        code: IGNIS_TERRA_LENGA_SPECS.code,
        brand: IGNIS_TERRA_LENGA_SPECS.providerName,
        finish: IGNIS_TERRA_LENGA_SPECS.finish,
        thicknessMm: IGNIS_TERRA_LENGA_SPECS.thicknessMm,
        sheetWidthM: 1.0,
        sheetHeightM: 2.4,
        sheetFormat: '1.00 x 2.40 m (2.40 m²)',
        priceSheetClp: IGNIS_TERRA_LENGA_SPECS.priceSheetClp,
        url: IGNIS_TERRA_LENGA_SPECS.textureUrl,
        previewUrl: IGNIS_TERRA_LENGA_SPECS.textureUrl,
        weightKg: IGNIS_TERRA_LENGA_SPECS.weightKg,
        materialSpecies: IGNIS_TERRA_LENGA_SPECS.species,
        style: IGNIS_TERRA_LENGA_SPECS.style,
      },
    ];
  }, [adminTextures]);

  const runs = useMemo(
    () =>
      getAvailableRunsForAuxCountertop(
        cabinets,
        countertopConfig,
        walls,
        architecturalElements,
        roomConfig,
        islandBackConfig
      ),
    [cabinets, countertopConfig, walls, architecturalElements, roomConfig, islandBackConfig]
  );

  const stoneThicknessCm = useMemo(() => {
    const product =
      qstoneCatalog.find((p) => p.id === countertopConfig.selectedProductId) || qstoneCatalog[0];
    return (product?.thicknessMm || 20) / 10;
  }, [qstoneCatalog, countertopConfig.selectedProductId]);

  const resolved = useMemo(() => {
    if (!activeItem || runs.length === 0) return null;
    return resolveAuxiliaryCountertopGeometry(
      activeItem,
      runs,
      islandBackConfig,
      countertopConfig,
      stoneThicknessCm
    );
  }, [activeItem, runs, islandBackConfig, countertopConfig, stoneThicknessCm]);

  if (!activeItem) return null;

  const selectedMat =
    woodCatalog.find((m) => m.id === activeItem.materialTextureId) || woodCatalog[0];
  const requiresSupport = activeItem.lengthCm > AUX_MAX_CANTILEVER_WITHOUT_LEG_CM;

  const cardBg = isLight
    ? 'bg-white border-slate-200 text-slate-800'
    : 'bg-zinc-900/90 border-white/10 text-zinc-100';
  const subLabel = `text-[10px] uppercase tracking-wider font-bold ${
    isLight ? 'text-slate-500' : 'text-zinc-400'
  }`;
  const segBtn = (active: boolean) =>
    `flex-1 py-1.5 px-2 rounded-xl text-[11px] font-medium transition-all cursor-pointer border ${
      active
        ? isLight
          ? 'bg-orange-500/10 text-orange-700 border-orange-400/80 font-semibold'
          : 'bg-orange-500/20 text-orange-300 border-orange-500/60 font-semibold'
        : isLight
        ? 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
        : 'bg-white/[0.04] text-zinc-300 border-white/10 hover:border-white/20'
    }`;

  return (
    <div className={`rounded-2xl border p-4 space-y-4 shadow-sm ${cardBg}`}>
      {/* Encabezado */}
      <div className="flex items-start justify-between gap-2 pb-3 border-b border-orange-500/20">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="px-1.5 py-0.5 rounded bg-orange-500/20 text-orange-500 text-[9px] font-extrabold uppercase tracking-wider">
              Cubierta Auxiliar
            </span>
            <span className="text-[10px] font-mono text-zinc-400">
              e={activeItem.thicknessMm}mm
            </span>
          </div>
          <h3 className="text-sm font-extrabold mt-1 truncate">{activeItem.name}</h3>
          <p className={`text-[11px] mt-0.5 ${isLight ? 'text-slate-500' : 'text-zinc-400'}`}>
            Mesa comedor adherida a mueble base o isla
          </p>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            onClick={() => removeAuxiliaryCountertop(activeItem.id)}
            title="Eliminar cubierta auxiliar"
            className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
              isLight
                ? 'text-rose-600 hover:bg-rose-50'
                : 'text-rose-400 hover:bg-rose-500/15'
            }`}
          >
            <Trash2 size={14} />
          </button>
          <button
            onClick={() => setActiveAuxCountertopId(null)}
            title="Cerrar panel"
            className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
              isLight
                ? 'text-slate-400 hover:bg-slate-100 hover:text-slate-700'
                : 'text-zinc-400 hover:bg-white/10 hover:text-white'
            }`}
          >
            <X size={14} />
          </button>
        </div>
      </div>

      {runs.length === 0 ? (
        <div
          className={`p-3 rounded-xl border text-xs flex items-start gap-2 ${
            isLight
              ? 'bg-amber-50 border-amber-200 text-amber-800'
              : 'bg-amber-500/10 border-amber-500/30 text-amber-300'
          }`}
        >
          <AlertTriangle size={15} className="shrink-0 mt-0.5" />
          <span>
            Agrega primero al menos un <strong>Mueble Base</strong> o una{' '}
            <strong>Isla</strong> en la escena para adherir esta cubierta auxiliar.
          </span>
        </div>
      ) : (
        <>
          {/* 1. Ubicación por Arrastre Directo en 3D */}
          <div
            className={`p-3 rounded-xl border space-y-2 ${
              isLight
                ? 'bg-orange-50/70 border-orange-200/80 text-slate-700'
                : 'bg-orange-500/10 border-orange-500/25 text-zinc-200'
            }`}
          >
            <div className="flex items-start gap-2">
              <Move size={14} className="text-orange-500 shrink-0 mt-0.5" />
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-bold leading-snug">
                  Arrastra la cubierta en el visor 3D para ubicarla
                </p>
                <p className={`text-[10px] mt-0.5 leading-relaxed ${isLight ? 'text-slate-600' : 'text-zinc-400'}`}>
                  Se acopla automáticamente al costado o respaldo del mueble sin tapar puertas ni cajones.
                </p>
              </div>
            </div>

            {resolved && (
              <div
                className={`flex items-center justify-between gap-2 pt-1.5 border-t text-[10px] ${
                  isLight ? 'border-orange-200/70 text-slate-600' : 'border-white/10 text-zinc-300'
                }`}
              >
                <span className="truncate font-semibold">
                  Anclada a:{' '}
                  <strong className={isLight ? 'text-slate-800' : 'text-white'}>
                    {resolved.run.type === 'island' ? 'Isla' : 'Base'} · {resolved.run.name}
                  </strong>
                </span>
                <span className="shrink-0 px-1.5 py-0.5 rounded bg-orange-500/15 text-orange-500 font-bold">
                  {activeItem.shape === 'l_shape'
                    ? activeItem.attachSide === 'right'
                      ? 'En L · Der.'
                      : 'En L · Izq.'
                    : activeItem.attachSide === 'back'
                    ? 'Respaldo'
                    : activeItem.attachSide === 'right'
                    ? 'Costado Der.'
                    : 'Costado Izq.'}
                </span>
              </div>
            )}

            {activeItem.shape === 'straight' && (() => {
              const isCentered =
                (typeof activeItem.offsetAlongFaceCm === 'number'
                  ? Math.abs(activeItem.offsetAlongFaceCm) < 0.5
                  : activeItem.alignMode === 'center');
              return (
                <button
                  type="button"
                  disabled={isCentered}
                  onClick={() =>
                    updateAuxiliaryCountertop(activeItem.id, {
                      alignMode: 'center',
                      offsetAlongFaceCm: 0,
                    })
                  }
                  className={`w-full py-1.5 px-2.5 rounded-lg text-[11px] font-bold border flex items-center justify-center gap-1.5 transition-all ${
                    isCentered
                      ? isLight
                        ? 'bg-white/80 border-emerald-200 text-emerald-700 cursor-default'
                        : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400 cursor-default'
                      : isLight
                      ? 'bg-white border-orange-300 text-orange-600 hover:bg-orange-500 hover:text-black hover:border-orange-500 cursor-pointer'
                      : 'bg-zinc-950 border-orange-500/40 text-orange-400 hover:bg-orange-500 hover:text-black hover:border-orange-500 cursor-pointer'
                  }`}
                >
                  <AlignCenterHorizontal size={13} />
                  {isCentered ? 'Centrada en el costado' : 'Centrar en el costado'}
                </button>
              );
            })()}
          </div>

          {/* 2. Tipología (Recta vs En L) */}
          <div className="space-y-1.5">
            <label className={subLabel}>Configuración Geométrica</label>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() =>
                  updateAuxiliaryCountertop(activeItem.id, {
                    shape: 'straight' as AuxiliaryCountertopShape,
                    wrapFace: 'back',
                    alignMode: 'center',
                    offsetAlongFaceCm: 0,
                  })
                }
                className={segBtn(activeItem.shape === 'straight')}
              >
                <span className="flex items-center justify-center gap-1">
                  <ArrowLeftRight size={12} /> Desde Costado
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (activeItem.shape !== 'l_shape') {
                    const targetRun =
                      resolved?.run ||
                      (activeItem.targetRunId
                        ? runs.find((r) => r.id === activeItem.targetRunId)
                        : undefined) ||
                      runs.find((r) => r.type === 'island') ||
                      runs[0];
                    const flushCheck = inspectIslandFlushRequirementForAuxL(
                      targetRun,
                      countertopConfig,
                      islandBackConfig
                    );
                    if (flushCheck?.needsFlushAdjustment) {
                      setAuxIslandFlushAlert({
                        isOpen: true,
                        action: 'switch_to_l',
                        auxId: activeItem.id,
                        ...flushCheck,
                      });
                      return;
                    }
                  }
                  updateAuxiliaryCountertop(activeItem.id, {
                    shape: 'l_shape' as AuxiliaryCountertopShape,
                    attachSide:
                      activeItem.attachSide === 'back' ? 'left' : activeItem.attachSide,
                    wrapFace: 'back',
                  });
                }}
                className={segBtn(activeItem.shape === 'l_shape')}
              >
                <span className="flex items-center justify-center gap-1">
                  <CornerUpLeft size={12} /> En L (2 Caras)
                </span>
              </button>
            </div>
          </div>

          {/* 4. Medidas Paramétricas (Límites reales panel 1000x2400 mm) */}
          <div className="space-y-3 pt-2 border-t border-white/10">
            <div className="flex items-center justify-between">
              <span className={`${subLabel} flex items-center gap-1`}>
                <Ruler size={12} className="text-orange-500" /> Dimensiones (Panel 100×240 cm)
              </span>
            </div>

            {/* Altura NPT */}
            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className={isLight ? 'text-slate-600' : 'text-zinc-300'}>
                  Altura Mesa (NPT)
                </span>
                <span className="font-mono font-bold text-orange-500">
                  {activeItem.heightCm} cm
                </span>
              </div>
              <input
                type="range"
                min={70}
                max={90}
                step={1}
                value={activeItem.heightCm}
                onChange={(e) =>
                  updateAuxiliaryCountertop(activeItem.id, {
                    heightCm: Number(e.target.value),
                  })
                }
                className="w-full accent-orange-500 cursor-pointer"
              />
              <div className="flex justify-between text-[9px] text-zinc-500 font-mono">
                <span>70 cm</span>
                <span>75 cm (Comedor)</span>
                <span>90 cm (Nivel Isla)</span>
              </div>
            </div>

            {/* Largo de proyección */}
            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className={isLight ? 'text-slate-600' : 'text-zinc-300'}>
                  Largo Proyección Mesa
                </span>
                <span className="font-mono font-bold text-orange-500">
                  {activeItem.lengthCm} cm
                </span>
              </div>
              <input
                type="range"
                min={35}
                max={
                  activeItem.shape === 'straight' && activeItem.attachSide === 'back'
                    ? AUX_MAX_PANEL_WIDTH_CM
                    : AUX_MAX_PANEL_LENGTH_CM
                }
                step={5}
                value={activeItem.lengthCm}
                onChange={(e) =>
                  updateAuxiliaryCountertop(activeItem.id, {
                    lengthCm: Number(e.target.value),
                  })
                }
                className="w-full accent-orange-500 cursor-pointer"
              />
            </div>

            {/* Ancho de mesa */}
            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className={isLight ? 'text-slate-600' : 'text-zinc-300'}>
                  Ancho Cubierta Mesa
                </span>
                <span className="font-mono font-bold text-orange-500">
                  {activeItem.widthCm} cm
                </span>
              </div>
              <input
                type="range"
                min={40}
                max={AUX_MAX_PANEL_WIDTH_CM}
                step={5}
                value={activeItem.widthCm}
                onChange={(e) =>
                  updateAuxiliaryCountertop(activeItem.id, {
                    widthCm: Number(e.target.value),
                  })
                }
                className="w-full accent-orange-500 cursor-pointer"
              />
            </div>

            {/* Controles exclusivos del Ala/Borde en Modo L */}
            {activeItem.shape === 'l_shape' && (
              <>
                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className={isLight ? 'text-slate-600' : 'text-zinc-300'}>
                      Profundidad Borde / Ala Lateral
                    </span>
                    <span className="font-mono font-bold text-orange-500">
                      {activeItem.wingDepthCm} cm
                    </span>
                  </div>
                  <input
                    type="range"
                    min={20}
                    max={60}
                    step={5}
                    value={activeItem.wingDepthCm}
                    onChange={(e) =>
                      updateAuxiliaryCountertop(activeItem.id, {
                        wingDepthCm: Number(e.target.value),
                      })
                    }
                    className="w-full accent-orange-500 cursor-pointer"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className={isLight ? 'text-slate-600' : 'text-zinc-300'}>
                      Largo Borde sobre Cara Adyacente
                    </span>
                    <span className="font-mono font-bold text-orange-500">
                      {activeItem.wingLengthCm === 0
                        ? `Auto (${Math.min(
                            240,
                            Math.round((resolved?.run.totalLengthMm || 1800) / 10)
                          )} cm)`
                        : `${activeItem.wingLengthCm} cm`}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={Math.min(
                      AUX_MAX_PANEL_LENGTH_CM,
                      Math.max(60, Math.round((resolved?.run.totalLengthMm || 2400) / 10))
                    )}
                    step={5}
                    value={activeItem.wingLengthCm}
                    onChange={(e) =>
                      updateAuxiliaryCountertop(activeItem.id, {
                        wingLengthCm: Number(e.target.value),
                      })
                    }
                    className="w-full accent-orange-500 cursor-pointer"
                  />
                  <p className="text-[10px] text-zinc-500">0 = cubrir toda la corrida (máx 240 cm)</p>
                </div>
              </>
            )}
          </div>

          {/* 5. Apoyo Extremo y Ángulos de Fijación Inferiores */}
          <div className="space-y-2.5 pt-2 border-t border-white/10">
            <label className={`${subLabel} flex items-center gap-1`}>
              <Wrench size={12} className="text-orange-500" /> Fijación y Apoyo Estructural
            </label>

            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'wood_panel', label: 'Pata Madera' },
                  { id: 'metal_frame', label: 'Marco Negro' },
                  { id: 'none', label: 'Sin Pata' },
                ] as { id: AuxiliarySupportType; label: string }[]
              ).map((opt) => {
                const disabled = opt.id === 'none' && requiresSupport;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={disabled}
                    title={
                      disabled
                        ? `Proyección > ${AUX_MAX_CANTILEVER_WITHOUT_LEG_CM} cm requiere apoyo en extremo`
                        : opt.label
                    }
                    onClick={() =>
                      updateAuxiliaryCountertop(activeItem.id, { supportType: opt.id })
                    }
                    className={`${segBtn(activeItem.supportType === opt.id)} ${
                      disabled ? 'opacity-40 cursor-not-allowed' : ''
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            {activeItem.supportType !== 'none' && (
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className={isLight ? 'text-slate-600' : 'text-zinc-300'}>
                    Retranqueo Pata desde Borde
                  </span>
                  <span className="font-mono font-bold text-orange-500">
                    {activeItem.supportSetbackCm} cm
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={45}
                  step={5}
                  value={activeItem.supportSetbackCm}
                  onChange={(e) =>
                    updateAuxiliaryCountertop(activeItem.id, {
                      supportSetbackCm: Number(e.target.value),
                    })
                  }
                  className="w-full accent-orange-500 cursor-pointer"
                />
              </div>
            )}

            <label className="flex items-center justify-between gap-2 text-xs cursor-pointer pt-1">
              <span className={isLight ? 'text-slate-700' : 'text-zinc-300'}>
                Ángulos metálicos L inferiores ({resolved?.bracketsCount || 0} un.)
              </span>
              <input
                type="checkbox"
                checked={activeItem.showBrackets}
                onChange={(e) =>
                  updateAuxiliaryCountertop(activeItem.id, {
                    showBrackets: e.target.checked,
                  })
                }
                className="accent-orange-500 w-4 h-4 cursor-pointer"
              />
            </label>
          </div>

          {/* 6. Material del Backoffice (Categoría Cubiertas Auxiliares Madera) */}
          <div className="space-y-2 pt-2 border-t border-white/10">
            <label className={`${subLabel} flex items-center gap-1`}>
              <Layers size={12} className="text-orange-500" /> Material Cubierta (Ignis Terra)
            </label>
            <div className="space-y-1.5">
              {woodCatalog.map((mat) => {
                const isSel = selectedMat.id === mat.id;
                return (
                  <button
                    key={mat.id}
                    type="button"
                    onClick={() =>
                      updateAuxiliaryCountertop(activeItem.id, {
                        materialTextureId: mat.id,
                        thicknessMm: mat.thicknessMm || 32,
                      })
                    }
                    className={`w-full p-2 rounded-xl border text-left flex items-center gap-2.5 transition-all cursor-pointer ${
                      isSel
                        ? isLight
                          ? 'bg-orange-50 border-orange-500 shadow-xs'
                          : 'bg-orange-500/15 border-orange-500'
                        : isLight
                        ? 'bg-slate-50 border-slate-200 hover:bg-slate-100'
                        : 'bg-zinc-950 border-white/10 hover:border-white/25'
                    }`}
                  >
                    <img
                      src={mat.previewUrl || mat.url || IGNIS_TERRA_LENGA_SPECS.textureUrl}
                      alt={mat.name}
                      className="w-11 h-11 rounded-lg object-cover border border-black/15 shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-xs font-bold truncate">{mat.name}</span>
                        {isSel && <Check size={14} className="text-orange-500 shrink-0" />}
                      </div>
                      <div className="text-[10px] text-zinc-400 font-mono truncate">
                        {mat.brand} · {mat.code} · {mat.thicknessMm || 32}mm
                      </div>
                      <div className="text-[10px] text-orange-500 font-mono font-bold">
                        ${(mat.priceSheetClp || 280300).toLocaleString('es-CL')} / panel (
                        {mat.sheetWidthM ? `${Math.round(mat.sheetWidthM * 1000)}` : '1000'}×
                        {mat.sheetHeightM ? `${Math.round(mat.sheetHeightM * 1000)}` : '2400'} mm)
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 7. Resumen Técnico Industrial */}
          {resolved && (
            <div
              className={`p-3 rounded-xl border text-[11px] space-y-1 font-mono ${
                isLight
                  ? 'bg-slate-50 border-slate-200 text-slate-700'
                  : 'bg-zinc-950/80 border-white/10 text-zinc-300'
              }`}
            >
              <div className="flex justify-between">
                <span>Superficie madera neta:</span>
                <strong>{resolved.totalWoodAreaM2.toFixed(2)} m²</strong>
              </div>
              <div className="flex justify-between">
                <span>Paneles 32×1000×2400 mm:</span>
                <strong className="text-orange-500">{resolved.estimatedPanelsCount} un.</strong>
              </div>
              <div className="flex justify-between">
                <span>Ángulos metálicos L:</span>
                <strong>{resolved.bracketsCount} un.</strong>
              </div>
              {resolved.exceedsSinglePanelNote && (
                <p className="text-[10px] text-amber-500 font-sans pt-1">
                  {resolved.exceedsSinglePanelNote}
                </p>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
