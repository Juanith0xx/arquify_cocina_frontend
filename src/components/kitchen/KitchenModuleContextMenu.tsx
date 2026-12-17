import React, { useState, useEffect, useRef } from 'react';
import { useKitchenStore, CabinetType, getCabinetLabel } from '../../store/kitchenStore';
import { useStore, PartType } from '../../store';
import { useAdminStore, isSupplyOfferValid, getEffectiveSupplyPrice } from '../../store/adminStore';
import {
  CabinetAccessorySpec,
  getAccessoryDimensionBoundsMm,
  getAccessorySpecById,
  getCompatibleAccessoriesForCabinet,
  getRequiredBlindCornerDoorHingeSide,
  getRequiredMinOuterWidthMmForCabinet,
  hasBlindCornerKidneyAccessory,
  hasCabinetAccessory,
  isBlindCornerKidneyAccessoryId,
  syncBlindCornerAccessoriesForVariant,
  validateAccessoryFitForCabinet,
} from '../../types/accessories';
import { isCabinetWithDoors, getDefaultShelvesCount, isCabinetWithSplitDoors, getSplitCabinetShelvesCounts, isWhiteMelamine } from '../../utils/kitchenManufacturing';
import { SlidersHorizontal, X, RefreshCw, ArrowUpDown, ArrowLeftRight, RotateCw, Move3D, DoorOpen, DoorClosed, Layers, Trash2, Palette, Sparkles, Box, Info, Check, ShieldAlert, Sliders, ChevronDown, ChevronRight, Ruler, Maximize2, AlertTriangle, Flame, PlusCircle, Copy, PackagePlus, Lock } from 'lucide-react';
import { HANDLE_CATALOG, FINISH_LABELS, FINISH_HEX, HandleModelId, HandleFinish, KitchenHandleConfig } from '../../types/handle';
import { IslandBackPanelConfigSection } from './IslandBackPanelConfigSection';
import { DottedDepthSlider } from './DottedDepthSlider';
import { findCornerSnapForCabinet, findPerpendicularCabinetForCorner, getCornerFillerDims, getPeninsulaConnectorFrame, normalizeAngleRad } from '../../utils/kitchenCollision';
import { detectContinuousCabinetRuns } from '../../utils/countertopNesting';
import { isRibbedTextureRecord } from '../../utils/ribbedCladdingTextures';

interface AccordionSectionProps {
  id: string;
  title: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
  badge?: React.ReactNode;
  isOpen: boolean;
  onToggle: () => void;
  children: React.ReactNode;
  isLight: boolean;
}

function AccordionSection({
  id,
  title,
  icon: Icon,
  badge,
  isOpen,
  onToggle,
  children,
  isLight
}: AccordionSectionProps) {
  const isDimensions = id === 'dimensions';
  return (
    <div 
      id={`accordion-${id}`}
      className={`relative rounded-xl border transition-all overflow-hidden ${
        isOpen
          ? isLight
            ? 'bg-white border-orange-300/80 shadow-xs'
            : 'bg-white/[0.04] border-orange-500/45'
          : isLight
            ? 'bg-white/95 border-slate-200/85'
            : 'bg-white/[0.03] border-white/10'
      }`}
    >
      {isOpen && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute left-0 top-0 bottom-0 w-[3px] bg-orange-500 z-10"
        />
      )}
      <button
        type="button"
        onClick={onToggle}
        className={`w-full flex items-center justify-between px-3 py-2.5 text-left transition-colors cursor-pointer select-none ${
          isOpen
            ? (isLight ? 'bg-orange-50/45 border-b border-orange-100/80' : 'bg-orange-500/[0.07] border-b border-orange-500/15')
            : (isLight ? 'hover:bg-slate-50/70' : 'hover:bg-white/[0.03]')
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0 pr-2">
          {!isDimensions && (
            <Icon size={15} className={`shrink-0 ${isOpen ? 'text-orange-500' : isLight ? 'text-slate-400' : 'text-slate-400'}`} />
          )}
          <span className={`truncate ${
            isDimensions
              ? `text-[11px] font-semibold uppercase tracking-wider ${isOpen ? (isLight ? 'text-slate-800' : 'text-white') : (isLight ? 'text-slate-500' : 'text-slate-400')}`
              : `text-xs ${isOpen ? (isLight ? 'font-semibold text-slate-900' : 'font-semibold text-white') : (isLight ? 'font-medium text-slate-700' : 'font-medium text-slate-200')}`
          }`}>
            {title}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0 ml-1">
          {badge && !isDimensions && (
            <div className="text-[10px]">
              {badge}
            </div>
          )}
          {isOpen ? (
            <ChevronDown size={14} className="text-orange-500" />
          ) : (
            <ChevronRight size={14} className={isLight ? "text-slate-400" : "text-slate-500"} />
          )}
        </div>
      </button>

      {isOpen && (
        <div className="p-3 flex flex-col gap-3">
          {children}
        </div>
      )}
    </div>
  );
}

const DEFAULT_TEXTURES = [
  { id: 'def_mas_blanco', name: 'Masisa Blanco', url: '#FFFFFF' },
  { id: 'def_mas_negro', name: 'Masisa Negro', url: '#171717' },
  { id: 'def_abet_2831', name: 'Abet Broccato 2831', url: '/textures/abet-broccato-2831.svg' },
  { id: 'def_abet_2824', name: 'Abet Fiore Pop 2824', url: '/textures/abet-fiore-pop-2824.svg' },
  { id: 'def_wood_grain', name: 'Veta Madera Clara', url: '/textures/light-wood-grain.svg' }
];

interface ApplianceDimensionConstraint {
  fixedWidthCm?: number;
  fixedHeightCm?: number;
  fixedDepthCm?: number;
  minHeightCm?: number;
  maxHeightCm?: number;
  lockReason: string;
}

const APPLIANCE_DIMENSION_CONSTRAINTS: Record<string, ApplianceDimensionConstraint> = {
  tall_oven_micro: {
    fixedWidthCm: 60,
    fixedDepthCm: 60,
    minHeightCm: 200,
    maxHeightCm: 240,
    lockReason: 'Ancho y profundidad fijos por horno y microondas empotrados',
  },
  tall_oven_vent: {
    fixedWidthCm: 60,
    fixedHeightCm: 215,
    fixedDepthCm: 60,
    lockReason: 'Medida fija por hornos empotrados y ventilación técnica',
  },
  tall_microwave_niche: {
    fixedWidthCm: 60,
    fixedDepthCm: 60,
    minHeightCm: 160,
    maxHeightCm: 240,
    lockReason: 'Medida fija por nicho de microondas portátil',
  },
  wall_microwave_niche: {
    fixedWidthCm: 60,
    fixedDepthCm: 38,
    minHeightCm: 65,
    maxHeightCm: 120,
    lockReason: 'Medida fija por nicho de microondas portátil',
  },
  wall_hood_new_flow: {
    fixedWidthCm: 60,
    fixedDepthCm: 35,
    minHeightCm: 55,
    maxHeightCm: 95,
    lockReason: 'Medida fija según norma de campana Kubli Neu Flow 60',
  },
};

interface DimensionMmControlProps {
  label: string;
  valueCm: number;
  minCm: number;
  maxCm: number;
  stepMm?: number;
  onChangeCm: (valCm: number) => void;
  isLight: boolean;
  clampMinCm?: number;
  onMinLimitBlocked?: (attemptedMm: number, minAllowedMm: number) => void;
  clampMaxCm?: number;
  onMaxLimitBlocked?: (attemptedMm: number, maxAllowedMm: number) => void;
  locked?: boolean;
  lockReason?: string;
}

function DimensionMmControl({
  label,
  valueCm,
  minCm,
  maxCm,
  stepMm = 1,
  onChangeCm,
  isLight,
  clampMinCm,
  onMinLimitBlocked,
  clampMaxCm,
  onMaxLimitBlocked,
  locked = false,
  lockReason
}: DimensionMmControlProps) {
  const valueMm = Math.round((valueCm || 0) * 10);
  const minMm = Math.round(minCm * 10);
  const maxMm = Math.round(maxCm * 10);
  const clampMinMm = clampMinCm !== undefined ? Math.max(minMm, Math.round(clampMinCm * 10)) : minMm;
  const clampMaxMm = clampMaxCm !== undefined ? Math.min(maxMm, Math.round(clampMaxCm * 10)) : maxMm;
  const [localText, setLocalText] = useState(String(valueMm));
  const isFocused = useRef(false);

  useEffect(() => {
    if (!isFocused.current) {
      setLocalText(String(Math.round((valueCm || 0) * 10)));
    }
  }, [valueCm]);

  if (locked) {
    return (
      <div
        className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border text-xs ${
          isLight
            ? 'bg-slate-50/90 border-slate-200/80 text-slate-600'
            : 'bg-white/[0.03] border-white/10 text-slate-300'
        }`}
        title={lockReason || 'Medida fija por equipamiento'}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <Lock size={12} className={`shrink-0 ${isLight ? 'text-slate-400' : 'text-slate-500'}`} />
          <span className="font-medium truncate">{label}</span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <span
            className={`text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded ${
              isLight
                ? 'bg-slate-200/80 text-slate-600'
                : 'bg-white/10 text-slate-400'
            }`}
          >
            Fijo
          </span>
          <span className={`font-semibold tabular-nums ${isLight ? 'text-slate-900' : 'text-white'}`}>
            {valueMm}
          </span>
          <span className={`font-medium ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>mm</span>
        </div>
      </div>
    );
  }

  const commitValue = (valStr: string) => {
    const parsed = parseFloat(valStr);
    if (!isNaN(parsed) && parsed > 0) {
      const rounded = Math.round(parsed);
      if (clampMinCm !== undefined && rounded < clampMinMm) {
        onChangeCm(clampMinMm / 10);
        setLocalText(String(clampMinMm));
        onMinLimitBlocked?.(rounded, clampMinMm);
        return;
      }
      if (clampMaxCm !== undefined && rounded > clampMaxMm) {
        onChangeCm(clampMaxMm / 10);
        setLocalText(String(clampMaxMm));
        onMaxLimitBlocked?.(rounded, clampMaxMm);
        return;
      }
      const clampedMm = Math.max(minMm, Math.min(maxMm, rounded));
      onChangeCm(clampedMm / 10);
      setLocalText(String(clampedMm));
    } else {
      setLocalText(String(Math.round((valueCm || 0) * 10)));
    }
  };

  const pct = maxMm > minMm ? Math.max(0, Math.min(100, ((valueMm - minMm) / (maxMm - minMm)) * 100)) : 0;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex justify-between items-center text-xs">
        <span className={`font-medium ${isLight ? 'text-slate-600' : 'text-slate-300'}`}>
          {label}
        </span>
        <div className="flex items-center gap-1">
          <input
            type="number"
            value={localText}
            onFocus={() => { isFocused.current = true; }}
            onBlur={(e) => {
              isFocused.current = false;
              commitValue(e.target.value);
            }}
            onChange={(e) => {
              setLocalText(e.target.value);
              const parsed = parseFloat(e.target.value);
              if (!isNaN(parsed) && parsed >= clampMinMm && parsed <= clampMaxMm) {
                onChangeCm(parsed / 10);
              }
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                (e.target as HTMLInputElement).blur();
              } else if (e.key === 'ArrowDown' && clampMinCm !== undefined) {
                const curr = parseFloat(localText);
                if (!isNaN(curr) && curr <= clampMinMm) {
                  e.preventDefault();
                  onMinLimitBlocked?.(Math.round(curr - stepMm), clampMinMm);
                }
              } else if (e.key === 'ArrowUp' && clampMaxCm !== undefined) {
                const curr = parseFloat(localText);
                if (!isNaN(curr) && curr >= clampMaxMm) {
                  e.preventDefault();
                  onMaxLimitBlocked?.(Math.round(curr + stepMm), clampMaxMm);
                }
              }
            }}
            className={`w-16 px-1.5 py-0.5 text-right font-semibold tabular-nums text-xs rounded-lg border outline-none transition-all ${
              isLight
                ? 'bg-transparent border-transparent hover:border-slate-200 focus:bg-white focus:border-orange-400 text-slate-900'
                : 'bg-transparent border-transparent hover:border-white/15 focus:bg-black/50 focus:border-orange-500 text-white'
            }`}
          />
          <span className={`text-xs font-medium ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>mm</span>
        </div>
      </div>
      <input
        type="range"
        min={minMm}
        max={maxMm}
        step={stepMm}
        value={valueMm}
        onChange={(e) => {
          const newMm = Number(e.target.value);
          if (clampMinCm !== undefined && newMm < clampMinMm) {
            if (valueMm !== clampMinMm) {
              onChangeCm(clampMinMm / 10);
            }
            setLocalText(String(clampMinMm));
            onMinLimitBlocked?.(newMm, clampMinMm);
            return;
          }
          if (clampMaxCm !== undefined && newMm > clampMaxMm) {
            if (valueMm !== clampMaxMm) {
              onChangeCm(clampMaxMm / 10);
            }
            setLocalText(String(clampMaxMm));
            onMaxLimitBlocked?.(newMm, clampMaxMm);
            return;
          }
          onChangeCm(newMm / 10);
          setLocalText(String(newMm));
        }}
        style={{
          background: `linear-gradient(to right, #f97316 0%, #f97316 ${pct}%, ${isLight ? '#e2e8f0' : 'rgba(255,255,255,0.14)'} ${pct}%, ${isLight ? '#e2e8f0' : 'rgba(255,255,255,0.14)'} 100%)`
        }}
        className={`w-full arquify-range ${isLight ? '' : 'arquify-range-dark'}`}
      />
    </div>
  );
}

export function KitchenModuleContextMenu({ 
  isLight: propIsLight,
  inline = true,
  onOpenIslandBack
}: { 
  isLight?: boolean; 
  inline?: boolean;
  onOpenIslandBack?: () => void;
} = {}) {
  const { 
    activeCabinetId, 
    cabinets, 
    updateCabinet, 
    setOpenElement,
    setCabinetOpenElements,
    duplicateCabinet,
    removeCabinet, 
    setActiveCabinet, 
    setToolMode, 
    setViewMode, 
    handleConfig: globalHandleConfig, 
    golaSystem,
    setGolaSystem,
    islandBackConfig,
    setIslandBackConfig,
    countertopConfig,
    walls,
    architecturalElements,
    roomConfig
  } = useKitchenStore();
  const globalStore = useStore();
  const adminTextures = useAdminStore((s) => s.textures);
  const adminSupplies = useAdminStore((s) => s.supplies);
  const [targetZone, setTargetZone] = useState<PartType>('doors');
  const [moduleStockAlert, setModuleStockAlert] = useState<{ textureName: string; stock: number } | null>(null);
  const [accessoryWidthAlert, setAccessoryWidthAlert] = useState<{
    mode: 'reduce_blocked' | 'exceed_blocked' | 'install_blocked';
    accessoryName: string;
    accessoryWidthMm: number;
    minOuterWidthMm: number;
    currentWidthMm?: number;
    dimensionLabel?: string;
    issues?: string[];
  } | null>(null);
  const [selectedDoorSection, setSelectedDoorSection] = useState<'lower' | 'upper'>('lower');
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({
    dimensions: true,
    mechanisms: false,
    grain: false,
    shelves: false,
    accessories: false,
    closetConfig: false,
    handles: false,
    coverPanels: false,
    finishes: false,
    islandBack: false,
  });

  const toggleSection = (key: string) => {
    setOpenSections(prev => ({ ...prev, [key]: !prev[key] }));
  };

  const [openFinishBrand, setOpenFinishBrand] = useState<'masisa' | 'arauco' | 'rehau' | 'abet' | 'other' | null>(null);
  const toggleFinishBrand = (brand: 'masisa' | 'arauco' | 'rehau' | 'abet' | 'other') => {
    setOpenFinishBrand((prev) => (prev === brand ? null : brand));
  };

  useEffect(() => {
    if (!activeCabinetId) return;
    const cab = cabinets.find(c => c.id === activeCabinetId);
    if (!cab) return;
    const v = cab.variant;
    const isDrawerOnly = v === '3_drawers_veggie' || v === 'base_3_drawers_veggie' || v === '4_drawers' || v === '2_pot_drawers' || v === '2_drawers_1_pot' || v === 'sink_u_drawer' || v === 'spice_rack';
    if (isDrawerOnly && targetZone === 'doors') {
      setTargetZone('drawerFronts');
    }
  }, [activeCabinetId, cabinets]);

  const isLight = propIsLight !== undefined ? propIsLight : (() => {
    try {
      return localStorage.getItem('arquify_kitchen_theme') === 'light';
    } catch {
      return false;
    }
  })();

  if (!activeCabinetId) return null;
  const activeCabinet = cabinets.find(c => c.id === activeCabinetId);
  if (!activeCabinet) return null;

  const isDecoration = activeCabinet.type === 'decoration' || activeCabinet.variant?.startsWith('deco_');

  if (isDecoration) {
    const decoTitle =
      activeCabinet.variant === 'deco_hood'
        ? 'Campana FDV New Conic 90'
        : activeCabinet.variant === 'deco_stove'
        ? 'Cocina FDV FS Unique 90'
        : activeCabinet.variant === 'deco_fridge'
        ? 'Refrigerador FDV SBS'
        : activeCabinet.variant === 'deco_dishwasher'
        ? 'Lavavajillas FDV Active 12C'
        : activeCabinet.variant === 'deco_plant'
        ? 'Planta Decorativa'
        : activeCabinet.variant === 'deco_barstool'
        ? 'Piso Barra'
        : 'Elemento de Equipamiento';

    return (
      <div className={`w-full border rounded-2xl overflow-hidden flex flex-col transition-all mb-4 ${
        inline
          ? isLight
            ? 'bg-white border-slate-200 shadow-sm text-slate-800'
            : 'bg-white/[0.04] border-white/10 shadow-lg text-white'
          : isLight
            ? 'absolute top-6 right-6 w-80 backdrop-blur-xl bg-white/95 border-slate-200 shadow-2xl shadow-slate-300 text-slate-800 z-50'
            : 'absolute top-6 right-6 w-80 backdrop-blur-xl bg-[#141416]/95 border-white/10 shadow-2xl shadow-black/80 text-white z-50'
      }`}>
        {/* Header */}
        <div className={`px-4 py-3 border-b flex items-center justify-between shrink-0 ${
          isLight ? 'border-slate-200 bg-slate-50' : 'border-white/10 bg-black/40'
        }`}>
          <div className="flex items-center gap-2 text-cyan-600 font-bold text-xs uppercase tracking-wider truncate pr-2">
            <span className="w-2 h-2 rounded-full bg-cyan-500 shrink-0 animate-pulse"></span>
            <span className="truncate">{decoTitle}</span>
          </div>
          <div className="flex items-center gap-1">
            <button
              onClick={() => {
                const currentRot = activeCabinet.rotation || 0;
                const nextRot = (currentRot + Math.PI / 2) % (Math.PI * 2);
                updateCabinet(activeCabinet.id, { rotation: nextRot });
              }}
              className="text-xs text-cyan-500 hover:text-cyan-600 p-1 rounded font-semibold cursor-pointer"
              title="Girar 90°"
            >
              <RotateCw size={14} />
            </button>
            <button
              onClick={() => setActiveCabinet(null)}
              className={`transition-colors p-1 rounded ${
                isLight ? 'text-slate-400 hover:text-slate-800 hover:bg-slate-200' : 'text-zinc-400 hover:text-white hover:bg-white/5'
              }`}
              title="Deseleccionar"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="p-4 flex flex-col gap-3.5">
          {/* Dimensiones */}
          <div className={`grid grid-cols-3 gap-2 p-2.5 rounded-xl border text-center ${
            isLight ? 'bg-slate-50 border-slate-200' : 'bg-white/5 border-white/10'
          }`}>
            <div>
              <div className={`text-[9px] uppercase tracking-widest ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>Ancho</div>
              <div className={`font-mono text-xs font-bold ${isLight ? 'text-slate-900' : 'text-white'}`}>{activeCabinet.width} cm</div>
            </div>
            <div>
              <div className={`text-[9px] uppercase tracking-widest ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>Alto</div>
              <div className={`font-mono text-xs font-bold ${isLight ? 'text-slate-900' : 'text-white'}`}>{activeCabinet.height} cm</div>
            </div>
            <div>
              <div className={`text-[9px] uppercase tracking-widest ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>Fondo</div>
              <div className={`font-mono text-xs font-bold ${isLight ? 'text-slate-900' : 'text-white'}`}>{activeCabinet.depth} cm</div>
            </div>
          </div>

          {/* Acciones principales: Mover y Girar */}
          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={(e) => {
                e.stopPropagation();
                setToolMode('move_active');
                setViewMode('3d');
              }}
              className="flex items-center justify-center gap-2 py-2.5 px-3 bg-orange-500 hover:bg-orange-600 text-black font-bold rounded-xl text-xs uppercase tracking-wider shadow-[0_0_12px_rgba(249,115,22,0.3)] transition-all cursor-pointer"
            >
              <Move3D size={15} />
              Mover
            </button>
            <button
              onClick={(e) => {
                e.stopPropagation();
                const currentRot = activeCabinet.rotation || 0;
                const nextRot = (currentRot + Math.PI / 2) % (Math.PI * 2);
                updateCabinet(activeCabinet.id, { rotation: nextRot });
              }}
              className={`flex items-center justify-center gap-2 py-2.5 px-3 font-bold rounded-xl text-xs uppercase tracking-wider border transition-all cursor-pointer ${
                isLight
                  ? 'bg-slate-100 hover:bg-slate-200 text-slate-800 border-slate-300 shadow-sm'
                  : 'bg-white/10 hover:bg-white/20 text-white border-white/10'
              }`}
            >
              <RotateCw size={15} className={isLight ? 'text-cyan-600' : 'text-cyan-400'} />
              Girar 90°
            </button>
          </div>

          {/* Si es campana: regular elevación */}
          {activeCabinet.variant === 'deco_hood' && (
            <div className={`flex flex-col gap-2 p-2.5 border rounded-xl ${
              isLight ? 'bg-slate-50 border-slate-200' : 'bg-black/40 border-white/10'
            }`}>
              <div className={`flex justify-between items-center text-[10px] ${isLight ? 'text-slate-600' : 'text-zinc-300'}`}>
                <span className={`uppercase font-bold tracking-wider ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>Elevación Base (piso)</span>
                <span className={`font-mono font-bold ${isLight ? 'text-orange-600' : 'text-orange-400'}`}>
                  {Math.round(activeCabinet.position[1] - activeCabinet.height / 2)} cm
                </span>
              </div>
              <input
                type="range"
                min={120}
                max={170}
                step={2}
                value={Math.round(activeCabinet.position[1] - activeCabinet.height / 2)}
                onChange={(e) => {
                  const newBottom = Number(e.target.value);
                  updateCabinet(activeCabinet.id, {
                    position: [activeCabinet.position[0], newBottom + activeCabinet.height / 2, activeCabinet.position[2]]
                  });
                }}
                className={`w-full cursor-pointer accent-orange-500 ${isLight ? 'bg-slate-300' : ''}`}
              />
            </div>
          )}

          {/* Botón Eliminar */}
          <button
            onClick={() => removeCabinet(activeCabinet.id)}
            className={`w-full flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs uppercase font-bold tracking-wider transition-all cursor-pointer border ${
              isLight
                ? 'bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-300 shadow-sm'
                : 'bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border-rose-500/30'
            }`}
          >
            <Trash2 size={14} />
            Eliminar Equipamiento
          </button>
        </div>
      </div>
    );
  }

  const cabinetIndex = cabinets.findIndex(c => c.id === activeCabinetId);

  const handleOverride = (key: string, value: any) => {
    updateCabinet(activeCabinetId, { [key]: value });
  };

  const handleClearOverrides = () => {
    updateCabinet(activeCabinetId, {
      structureColor: undefined,
      doorColor: undefined,
      drawerFrontColor: undefined,
      drawerInnerColor: undefined,
      shelfColor: undefined,
      backColor: undefined,
      socleColor: undefined,
      leftCoverPanel: undefined,
      rightCoverPanel: undefined,
      structureMaterial: undefined,
      doorMaterial: undefined,
      drawerFrontMaterial: undefined,
      drawerInnerMaterial: undefined,
      shelfMaterial: undefined,
      backMaterial: undefined,
      socleMaterial: undefined,
      grainDirection: undefined,
      grainElements: undefined,
      hplBalancer: undefined,
      handleConfig: undefined,
      isOpen: false,
      openElements: undefined
    });
  };

  const toggleGrain = (key: string) => {
    const newGrainElements = { ...(activeCabinet.grainElements || {}) };
    const current = newGrainElements[key] ?? activeCabinet.grainDirection ?? 'vertical';
    const next = current === 'vertical' ? 'horizontal' : 'vertical';

    newGrainElements[key] = next;
    updateCabinet(activeCabinetId, { grainElements: newGrainElements });
  };

  const getGrain = (key: string) => {
    return activeCabinet.grainElements?.[key] ?? activeCabinet.grainDirection ?? 'vertical';
  };

  const isElementOpen = (key: string) => {
    return activeCabinet.openElements?.[key] ?? activeCabinet.isOpen ?? false;
  };

  const toggleElementOpen = (key: string) => {
    const current = isElementOpen(key);
    const nextOpen = !current;
    if (key.startsWith('acc-') && nextOpen) {
      setOpenElement(activeCabinetId, 'door-0', true);
    }
    if (key === 'door-0' && !nextOpen && activeCabinet.accessories?.length) {
      getCompatibleAccessoriesForCabinet(activeCabinet).forEach((acc) => {
        if (acc.openElementKey && activeCabinet.accessories?.includes(acc.id)) {
          setOpenElement(activeCabinetId, acc.openElementKey, false);
        }
      });
    }
    setOpenElement(activeCabinetId, key, nextOpen);
  };

  const toggleAllOpen = () => {
    const currentAnyOpen = getElementsList().some(el => isElementOpen(el.id));
    const nextState = !currentAnyOpen;
    
    const newOpenElements: Record<string, boolean> = {};
    getElementsList().forEach(el => {
      newOpenElements[el.id] = nextState;
    });

    setCabinetOpenElements(activeCabinetId, newOpenElements, nextState);
  };

  const handleSnapToCorner = () => {
    if (!activeCabinet) return;
    const storeState = useKitchenStore.getState();
    const effectiveWalls = storeState.walls && storeState.walls.length > 0 
      ? storeState.walls 
      : (storeState.roomConfig?.vertices && storeState.roomConfig.vertices.length >= 3 
          ? storeState.roomConfig.vertices.map((v, i, arr) => {
              const next = arr[(i + 1) % arr.length];
              return { id: `wall_v_${i}`, start: [v.x, v.y] as [number, number], end: [next.x, next.y] as [number, number], thickness: 20, height: 240 };
            }) 
          : []);
    const vertices = storeState.roomConfig?.vertices || [];
    const roomPoly: [number, number][] = vertices.length >= 3 ? vertices.map(v => [v.x, v.y]) : [];

    const cornerSnap = findCornerSnapForCabinet(
      activeCabinet,
      cabinets,
      effectiveWalls,
      roomPoly
    );

    if (cornerSnap) {
      updateCabinet(activeCabinet.id, {
        position: cornerSnap.position,
        rotation: cornerSnap.rotation,
        ...(cornerSnap.blindWidth ? { blindWidth: cornerSnap.blindWidth } : {}),
      });

      if (cornerSnap.connectedUpdates && cornerSnap.connectedUpdates.length > 0) {
        for (const conn of cornerSnap.connectedUpdates) {
          updateCabinet(conn.id, {
            position: conn.position,
            rotation: conn.rotation,
          });
        }
      }
    }
  };

  const handleUpdateCornerBlind = (updates: {
    newBlindWidth?: number;
    newDoorWidth?: number;
    newTotalWidth?: number;
    newFillerFront?: number;
    newFillerReturn?: number;
  }) => {
    const isWallCorner = activeCabinet.variant?.startsWith('wall_corner_blind');
    const defaultBlindW = isWallCorner ? activeCabinet.depth : 60;
    const currentBlindW = activeCabinet.blindWidth && activeCabinet.blindWidth > 0 
      ? activeCabinet.blindWidth 
      : defaultBlindW;
    const { frontCm: currentFillerFront, returnCm: currentFillerReturn } = getCornerFillerDims(activeCabinet);
    const currentDoorW = Math.max(15, activeCabinet.width - currentBlindW - currentFillerFront);
    const accessoryBoundsForDoor = getAccessoryDimensionBoundsMm(activeCabinet);
    const minDoorCm = Math.max(
      20,
      accessoryBoundsForDoor.minDoorWidthMm !== undefined
        ? accessoryBoundsForDoor.minDoorWidthMm / 10
        : 20
    );

    let nextBlindW = currentBlindW;
    let nextFillerFront = currentFillerFront;
    let nextFillerReturn = currentFillerReturn;
    let nextDoorW = currentDoorW;
    let nextTotalW = activeCabinet.width;

    if (updates.newBlindWidth !== undefined) {
      nextBlindW = updates.newBlindWidth;
      nextTotalW = Math.round((nextBlindW + nextFillerFront + currentDoorW) * 10) / 10;
      // Sincronizar profundidad del mueble perpendicular adyacente si existe (salvo si tiene profundidad fija por equipamiento)
      const perp = findPerpendicularCabinetForCorner(activeCabinet, cabinets);
      const perpHasFixedDepth = Boolean(perp?.variant && APPLIANCE_DIMENSION_CONSTRAINTS[perp.variant]?.fixedDepthCm !== undefined);
      if (perp && !perpHasFixedDepth && perp.depth !== nextBlindW) {
        updateCabinet(perp.id, { depth: nextBlindW });
      }
    } else if (updates.newFillerFront !== undefined) {
      nextFillerFront = Math.max(2, Math.min(20, Math.round(updates.newFillerFront * 10) / 10));
      // Mantener ancho total si la puerta queda >= mínimo (20 cm estándar o 45 cm con Riñón Starax)
      const remainingDoor = activeCabinet.width - nextBlindW - nextFillerFront;
      if (remainingDoor < minDoorCm) {
        nextTotalW = Math.round((nextBlindW + nextFillerFront + minDoorCm) * 10) / 10;
      }
    } else if (updates.newFillerReturn !== undefined) {
      nextFillerReturn = Math.max(2, Math.min(20, Math.round(updates.newFillerReturn * 10) / 10));
    } else if (updates.newDoorWidth !== undefined) {
      nextDoorW = Math.max(minDoorCm, updates.newDoorWidth);
      nextTotalW = Math.round((currentBlindW + nextFillerFront + nextDoorW) * 10) / 10;
    } else if (updates.newTotalWidth !== undefined) {
      nextTotalW = updates.newTotalWidth;
      nextBlindW = Math.min(nextTotalW - nextFillerFront - minDoorCm, currentBlindW);
    }

    const patch: Partial<CabinetType> = {
      blindWidth: nextBlindW,
      cornerFillerFront: nextFillerFront,
      cornerFillerReturn: nextFillerReturn,
      width: nextTotalW,
    };

    const storeState = useKitchenStore.getState();
    const effectiveWalls =
      storeState.walls && storeState.walls.length > 0
        ? storeState.walls
        : (storeState.roomConfig?.vertices && storeState.roomConfig.vertices.length >= 3
            ? storeState.roomConfig.vertices.map((v, i, arr) => {
                const next = arr[(i + 1) % arr.length];
                return { id: `wall_v_${i}`, start: [v.x, v.y] as [number, number], end: [next.x, next.y] as [number, number], thickness: 20, height: 240 };
              })
            : []);
    const vertices = storeState.roomConfig?.vertices || [];
    const roomPoly: [number, number][] = vertices.length >= 3 ? vertices.map(v => [v.x, v.y]) : [];

    const cornerSnap = findCornerSnapForCabinet(
      { ...activeCabinet, ...patch },
      cabinets,
      effectiveWalls,
      roomPoly
    );

    if (cornerSnap) {
      const currentDist = Math.hypot(activeCabinet.position[0] - cornerSnap.position[0], activeCabinet.position[2] - cornerSnap.position[2]);
      if (currentDist < 35) {
        patch.position = cornerSnap.position;
        patch.rotation = cornerSnap.rotation;
        if (cornerSnap.connectedUpdates && cornerSnap.connectedUpdates.length > 0) {
          for (const conn of cornerSnap.connectedUpdates) {
            updateCabinet(conn.id, {
              position: conn.position,
              rotation: conn.rotation,
            });
          }
        }
      }
    }

    updateCabinet(activeCabinet.id, patch);
  };

  const handleUpdateCornerL = (updates: {
    newWidth?: number;
    newDepth?: number;
    newLeftDepth?: number;
    newRightDepth?: number;
  }) => {
    const accBounds = getAccessoryDimensionBoundsMm(
      activeCabinet,
      Math.round((globalStore.thickness || 1.8) * 10),
      Math.round((useKitchenStore.getState().socleHeight ?? 10) * 10)
    );
    const MIN_LEFT_WING_D = accBounds.minLeftArmDepthMm ? Math.max(35, accBounds.minLeftArmDepthMm / 10) : 35;
    const MIN_RIGHT_WING_D = accBounds.minRightArmDepthMm ? Math.max(35, accBounds.minRightArmDepthMm / 10) : 35;
    const MIN_ACC_W = accBounds.minWidthMm ? accBounds.minWidthMm / 10 : 0;
    const MIN_ACC_D = accBounds.minDepthMm ? accBounds.minDepthMm / 10 : 0;
    const MAX_WING_D = 70;
    const MIN_LEAF_W = 20;
    const MAX_LEAF_W = 55;
    const MAX_OVERALL = 120;
    const round1 = (v: number) => Math.round(v * 10) / 10;

    let nextLeftD = activeCabinet.cornerLeftDepth && activeCabinet.cornerLeftDepth > 0
      ? activeCabinet.cornerLeftDepth
      : 60;
    let nextRightD = activeCabinet.cornerRightDepth && activeCabinet.cornerRightDepth > 0
      ? activeCabinet.cornerRightDepth
      : 60;
    let nextW = activeCabinet.width;
    let nextD = activeCabinet.depth;

    if (updates.newLeftDepth !== undefined) {
      nextLeftD = round1(Math.max(MIN_LEFT_WING_D, Math.min(MAX_WING_D, updates.newLeftDepth)));
      const minW = round1(Math.max(MIN_ACC_W, nextLeftD + MIN_LEAF_W));
      const maxW = round1(Math.min(MAX_OVERALL, nextLeftD + MAX_LEAF_W));
      if (nextW < minW) nextW = minW;
      if (nextW > maxW) nextW = maxW;
    }

    if (updates.newRightDepth !== undefined) {
      nextRightD = round1(Math.max(MIN_RIGHT_WING_D, Math.min(MAX_WING_D, updates.newRightDepth)));
      const minD = round1(Math.max(MIN_ACC_D, nextRightD + MIN_LEAF_W));
      const maxD = round1(Math.min(MAX_OVERALL, nextRightD + MAX_LEAF_W));
      if (nextD < minD) nextD = minD;
      if (nextD > maxD) nextD = maxD;
    }

    if (updates.newWidth !== undefined) {
      const minW = round1(Math.max(MIN_ACC_W, nextLeftD + MIN_LEAF_W));
      const maxW = round1(Math.min(MAX_OVERALL, nextLeftD + MAX_LEAF_W));
      nextW = round1(Math.max(minW, Math.min(maxW, updates.newWidth)));
    }

    if (updates.newDepth !== undefined) {
      const minD = round1(Math.max(MIN_ACC_D, nextRightD + MIN_LEAF_W));
      const maxD = round1(Math.min(MAX_OVERALL, nextRightD + MAX_LEAF_W));
      nextD = round1(Math.max(minD, Math.min(maxD, updates.newDepth)));
    }

    const patch: Partial<CabinetType> = {
      width: nextW,
      depth: nextD,
      cornerLeftDepth: nextLeftD,
      cornerRightDepth: nextRightD,
    };

    // Mantener el esquinero en L anclado a los dos muros de la esquina al redimensionar
    const storeState = useKitchenStore.getState();
    const effectiveWalls =
      storeState.walls && storeState.walls.length > 0
        ? storeState.walls
        : (storeState.roomConfig?.vertices && storeState.roomConfig.vertices.length >= 3
            ? storeState.roomConfig.vertices.map((v, i, arr) => {
                const next = arr[(i + 1) % arr.length];
                return { id: `wall_v_${i}`, start: [v.x, v.y] as [number, number], end: [next.x, next.y] as [number, number], thickness: 20, height: 240 };
              })
            : []);
    const vertices = storeState.roomConfig?.vertices || [];
    const roomPoly: [number, number][] = vertices.length >= 3 ? vertices.map(v => [v.x, v.y]) : [];

    const cornerSnap = findCornerSnapForCabinet(
      { ...activeCabinet, ...patch },
      cabinets,
      effectiveWalls,
      roomPoly
    );

    if (cornerSnap) {
      const currentDist = Math.hypot(activeCabinet.position[0] - cornerSnap.position[0], activeCabinet.position[2] - cornerSnap.position[2]);
      if (currentDist < 35) {
        patch.position = cornerSnap.position;
        patch.rotation = cornerSnap.rotation;
        if (cornerSnap.connectedUpdates && cornerSnap.connectedUpdates.length > 0) {
          for (const conn of cornerSnap.connectedUpdates) {
            updateCabinet(conn.id, {
              position: conn.position,
              rotation: conn.rotation,
            });
          }
        }
      }
    }

    updateCabinet(activeCabinet.id, patch);
  };

  const handleApplyTexture = (url: string, name: string, specificThickness?: number, specificMat?: 'melamina' | 'hpl' | 'durolac') => {
    const nameLower = name.toLowerCase();
    const urlLower = url.toLowerCase();
    const isHPL = nameLower.includes('abet') || nameLower.includes('hpl') || nameLower.includes('laminati') || urlLower.includes('abet') || urlLower.includes('fiore') || urlLower.includes('broccato');
    const isDurolac = specificMat === 'durolac' || nameLower.includes('durolac');
    const mat: 'melamina' | 'hpl' | 'durolac' = specificMat || (isDurolac ? 'durolac' : (isHPL ? 'hpl' : 'melamina'));

    if (isHPL && activeCabinet.hplBalancer === undefined) {
      updateCabinet(activeCabinetId, { hplBalancer: true });
    }

    switch (targetZone) {
      case 'all':
        updateCabinet(activeCabinetId, {
          structureColor: url,
          structureMaterial: mat as any,
          doorColor: url,
          doorMaterial: mat as any,
          drawerFrontColor: url,
          drawerFrontMaterial: mat as any,
          drawerInnerColor: url,
          drawerInnerMaterial: mat as any,
          shelfColor: url,
          shelfMaterial: mat as any,
          backColor: url,
          backMaterial: mat as any,
          ...(specificThickness ? { backThickness: specificThickness } : {}),
          leftCoverPanel: activeCabinet.leftCoverPanel?.enabled ? {
            ...activeCabinet.leftCoverPanel,
            color: url,
            material: mat as any
          } : undefined,
          rightCoverPanel: activeCabinet.rightCoverPanel?.enabled ? {
            ...activeCabinet.rightCoverPanel,
            color: url,
            material: mat as any
          } : undefined
        });
        break;
      case 'structure':
        updateCabinet(activeCabinetId, { structureColor: url, structureMaterial: mat as any });
        break;
      case 'doors': {
        const v = activeCabinet.variant;
        const isDrawerOnly = v === '3_drawers_veggie' || v === 'base_3_drawers_veggie' || v === '4_drawers' || v === '2_pot_drawers' || v === '2_drawers_1_pot' || v === 'sink_u_drawer' || v === 'spice_rack';
        if (isDrawerOnly) {
          updateCabinet(activeCabinetId, { drawerFrontColor: url, drawerFrontMaterial: mat as any });
        } else {
          updateCabinet(activeCabinetId, { doorColor: url, doorMaterial: mat as any });
        }
        break;
      }
      case 'drawerFronts':
        updateCabinet(activeCabinetId, { drawerFrontColor: url, drawerFrontMaterial: mat as any });
        break;
      case 'drawerInner':
        updateCabinet(activeCabinetId, { drawerInnerColor: url, drawerInnerMaterial: mat as any });
        break;
      case 'shelves':
        updateCabinet(activeCabinetId, { shelfColor: url, shelfMaterial: mat as any });
        break;
      case 'back':
        updateCabinet(activeCabinetId, { 
          backColor: url, 
          backMaterial: mat,
          backThickness: specificThickness || (mat === 'durolac' ? 3 : 15)
        });
        break;
      case 'socle':
        updateCabinet(activeCabinetId, { socleColor: url, socleMaterial: mat as any });
        break;
      case 'coverPanels':
        updateCabinet(activeCabinetId, {
          leftCoverPanel: activeCabinet.leftCoverPanel?.enabled ? {
            ...activeCabinet.leftCoverPanel,
            color: url,
            material: mat as any
          } : undefined,
          rightCoverPanel: activeCabinet.rightCoverPanel?.enabled ? {
            ...activeCabinet.rightCoverPanel,
            color: url,
            material: mat as any
          } : undefined
        });
        break;
      case 'leftCoverPanel':
        updateCabinet(activeCabinetId, {
          leftCoverPanel: {
            ...activeCabinet.leftCoverPanel,
            enabled: true,
            extendToFloor: activeCabinet.leftCoverPanel?.extendToFloor ?? false,
            color: url,
            material: mat as any,
            thickness: activeCabinet.leftCoverPanel?.thickness
          }
        });
        break;
      case 'rightCoverPanel':
        updateCabinet(activeCabinetId, {
          rightCoverPanel: {
            ...activeCabinet.rightCoverPanel,
            enabled: true,
            extendToFloor: activeCabinet.rightCoverPanel?.extendToFloor ?? false,
            color: url,
            material: mat as any,
            thickness: activeCabinet.rightCoverPanel?.thickness
          }
        });
        break;
    }
  };

  const approvedBackofficeTextures = (adminTextures || [])
    .filter((t) => t.active && (t.approvalStatus === 'approved' || !t.approvalStatus))
    .filter((t) => {
      const n = (t.name || '').toLowerCase();
      const b = (t.brand || '').toLowerCase();
      const p = (t.providerName || '').toLowerCase();
      const isWoodCountertop =
        t.category === 'cubiertas_madera' ||
        n.includes('ignis terra') ||
        b.includes('ignis terra') ||
        p.includes('ignis terra');
      return !n.includes('qstone') && !b.includes('qstone') && !p.includes('qstone') && !b.includes('sysprotec') && t.category !== 'piedras_marmoles' && !isWoodCountertop && !isRibbedTextureRecord(t);
    })
    .map((t) => ({
      id: t.id,
      name: t.name.toLowerCase().includes((t.brand || '').toLowerCase()) ? t.name : `${t.brand ? t.brand + ' ' : ''}${t.name}`,
      url: t.url || t.previewUrl || '#CCCCCC',
      brand: t.brand || t.providerName,
      providerName: t.providerName,
      category: t.category,
      thicknessMm: t.thicknessMm || (t.category === 'hpl_autor' ? 0.9 : (t.name?.includes('15') ? 15 : 18)),
      sheetFormat: t.sheetFormat,
      stock: t.stock !== undefined ? t.stock : 30,
      isOfferActive: t.isOfferActive,
      offerDiscountPercent: t.offerDiscountPercent,
      offerPriceClp: t.offerPriceClp,
      offerStockLimit: t.offerStockLimit,
      offerExpirationDate: t.offerExpirationDate,
    }));

  const allTextures = approvedBackofficeTextures;
  const isMasisaItem = (t: any) => {
    const n = (t.name || '').toLowerCase();
    const b = ((t as any).brand || '').toLowerCase();
    const p = ((t as any).providerName || '').toLowerCase();
    return n.includes('masisa') || b.includes('masisa') || p.includes('masisa');
  };

  const isAraucoItem = (t: any) => {
    const n = (t.name || '').toLowerCase();
    const b = ((t as any).brand || '').toLowerCase();
    const p = ((t as any).providerName || '').toLowerCase();
    return n.includes('arauco') || b.includes('arauco') || p.includes('arauco') || n.includes('vesto') || b.includes('vesto');
  };

  const isRehauItem = (t: any) => {
    const n = (t.name || '').toLowerCase();
    const b = ((t as any).brand || '').toLowerCase();
    const p = ((t as any).providerName || '').toLowerCase();
    return n.includes('rehau') || b.includes('rehau') || p.includes('rehau') || n.includes('rauvisio') || b.includes('rauvisio');
  };

  const isAbetItem = (t: any) => {
    const n = (t.name || '').toLowerCase();
    const b = ((t as any).brand || '').toLowerCase();
    const p = ((t as any).providerName || '').toLowerCase();
    return n.includes('abet') || b.includes('abet') || p.includes('abet') || n.includes('laminati') || n.includes('hpl') || (t as any).category === 'hpl_autor';
  };

  const masisaTextures = allTextures.filter(t => isMasisaItem(t));
  const araucoTextures = allTextures.filter(t => !isMasisaItem(t) && isAraucoItem(t));
  const rehauTextures = allTextures.filter(t => !isMasisaItem(t) && !isAraucoItem(t) && isRehauItem(t));
  const abetTextures = allTextures.filter(t => !isMasisaItem(t) && !isAraucoItem(t) && !isRehauItem(t) && isAbetItem(t));
  const otherTextures = allTextures.filter(t => !isMasisaItem(t) && !isAraucoItem(t) && !isRehauItem(t) && !isAbetItem(t));

  const variant = activeCabinet.variant || (activeCabinet.width > 60 ? '2_doors' : '1_door');
  const is4Drawers = variant === '4_drawers';
  const is2PotDrawers = variant === '2_pot_drawers';
  const is1Door1Drawer = variant === '1_door_1_drawer';
  const is2Doors = variant === '2_doors' || variant === 'tall_2_doors' || variant === 'wall_2_doors' || variant === 'base_sink_2_doors' || variant === 'sink_2_doors';
  const is1Door = variant === '1_door' || variant === 'wall_1_door' || variant === 'tall_1_door';
  const isSplit2Doors = variant === 'tall_split_2_doors';
  const isLiftUp = variant === 'wall_lift_up';
  const isLiftUpDouble = variant === 'wall_lift_up_double';
  const isOvenMicro = variant === 'tall_oven_micro';
  const isSpiceRack = variant === 'spice_rack';
  const isCornerBlind = variant === 'corner_blind' || variant === 'corner_blind_left' || variant === 'corner_blind_right' || variant?.startsWith('corner_blind') || variant?.startsWith('wall_corner_blind');
  const isSideBySideDoors =
    is2Doors ||
    variant === 'wall_hood_new_flow' ||
    variant === 'corner_l' ||
    variant === 'base_corner_l' ||
    ((activeCabinet.type === 'closet' || activeCabinet.variant?.startsWith('closet_')) &&
      Boolean(activeCabinet.hasDoors || activeCabinet.variant === 'closet_2_doors' || activeCabinet.variant === 'closet_inner_drawers') &&
      activeCabinet.width > 50);

  const getElementsList = () => {
    const elements: { id: string; label: string; type: 'door' | 'drawer' | 'accessory' }[] = [];
    if (variant === 'wall_hood_new_flow') {
      elements.push({ id: 'door-0', label: 'Puerta Superior Izq.', type: 'door' });
      elements.push({ id: 'door-1', label: 'Puerta Superior Der.', type: 'door' });
      elements.push({ id: 'hood-visor', label: 'Visera Telescópica Campana', type: 'drawer' });
    } else if (is2Doors) {
      elements.push({ id: 'door-0', label: 'Puerta Izquierda', type: 'door' });
      elements.push({ id: 'door-1', label: 'Puerta Derecha', type: 'door' });
    } else if (is1Door || isCornerBlind) {
      const doorLabel = variant?.startsWith('wall_corner_blind')
        ? 'Puerta Esquinero Aéreo'
        : (isCornerBlind ? 'Puerta Esquinero' : 'Puerta Frontal');
      elements.push({ id: 'door-0', label: doorLabel, type: 'door' });
    } else if (isSplit2Doors) {
      elements.push({ id: 'door-upper', label: 'Puerta Superior', type: 'door' });
      elements.push({ id: 'door-lower', label: 'Puerta Inferior', type: 'door' });
    } else if (isLiftUpDouble) {
      elements.push({ id: 'door-upper', label: 'Pta. Elevable Sup.', type: 'door' });
      elements.push({ id: 'door-lower', label: 'Pta. Elevable Inf.', type: 'door' });
    } else if (variant === 'wall_microwave_niche') {
      elements.push({ id: 'door-top', label: 'Pta. Superior Elevable', type: 'door' });
    } else if (variant === 'wall_door_shelf') {
      elements.push({ id: 'door-top', label: 'Puerta Superior', type: 'door' });
    } else if (isLiftUp) {
      elements.push({ id: 'door-lift', label: 'Puerta Elevable', type: 'door' });
    } else if (variant === 'corner_l' || variant === 'base_corner_l') {
      elements.push({ id: 'door-0', label: 'Puerta Escuadra 1', type: 'door' });
      elements.push({ id: 'door-1', label: 'Puerta Escuadra 2', type: 'door' });
    } else if (variant === 'sink_u_drawer') {
      elements.push({ id: 'drawer-0', label: 'Cajón en U (Sifón)', type: 'drawer' });
      elements.push({ id: 'drawer-1', label: 'Cacerolero Inferior', type: 'drawer' });
    } else if (variant === 'tall_inner_drawers') {
      elements.push({ id: 'door-0', label: 'Puerta Despensa 155°', type: 'door' });
      elements.push({ id: 'drawer-0', label: 'Cajón Interior 1 (Sup.)', type: 'drawer' });
      elements.push({ id: 'drawer-1', label: 'Cajón Interior 2', type: 'drawer' });
      elements.push({ id: 'drawer-2', label: 'Cajón Interior 3', type: 'drawer' });
      elements.push({ id: 'drawer-3', label: 'Cajón Interior 4 (Inf.)', type: 'drawer' });
    } else if (isOvenMicro || variant === 'tall_oven_vent' || variant === 'tall_microwave_niche') {
      if (isOvenMicro && activeCabinet.towerLowerType === 'drawers') {
        elements.push({ id: 'drawer-1', label: 'Cacerolero Superior', type: 'drawer' });
        elements.push({ id: 'drawer-0', label: 'Cacerolero Inferior', type: 'drawer' });
      } else {
        elements.push({ id: 'door-lower', label: 'Puerta Inferior', type: 'door' });
      }
      elements.push({ id: 'door-top', label: 'Puerta Superior', type: 'door' });
    } else if (is1Door1Drawer) {
      elements.push({ id: 'drawer-0', label: 'Cajón Superior', type: 'drawer' });
      elements.push({ id: 'door-0', label: 'Puerta Inferior', type: 'door' });
    } else if (is4Drawers) {
      elements.push({ id: 'drawer-0', label: 'Cajón 1 (Superior)', type: 'drawer' });
      elements.push({ id: 'drawer-1', label: 'Cajón 2', type: 'drawer' });
      elements.push({ id: 'drawer-2', label: 'Cajón 3', type: 'drawer' });
      elements.push({ id: 'drawer-3', label: 'Cajón 4 (Inferior)', type: 'drawer' });
    } else if (is2PotDrawers) {
      elements.push({ id: 'drawer-1', label: 'Cacerolero Superior', type: 'drawer' });
      elements.push({ id: 'drawer-0', label: 'Cacerolero Inferior', type: 'drawer' });
    } else if (variant === '3_drawers_veggie' || variant === 'base_3_drawers_veggie') {
      elements.push({ id: 'drawer-2', label: 'Cajón 1 (Superior)', type: 'drawer' });
      elements.push({ id: 'drawer-1', label: 'Cajón 2 (Medio)', type: 'drawer' });
      elements.push({ id: 'drawer-0', label: 'Cajón 3 (Inferior)', type: 'drawer' });
    } else if (variant === '2_drawers_1_pot') {
      elements.push({ id: 'drawer-2', label: 'Cajón 1 (Superior)', type: 'drawer' });
      elements.push({ id: 'drawer-1', label: 'Cajón 2 (Medio)', type: 'drawer' });
      elements.push({ id: 'drawer-0', label: 'Cacerolero Inferior', type: 'drawer' });
    } else if (variant === 'base_cooktop_3_drawers' || variant === 'cooktop_3_drawers') {
      elements.push({ id: 'drawer-1', label: 'Cajón 2 (Medio)', type: 'drawer' });
      elements.push({ id: 'drawer-0', label: 'Cacerolero Inferior', type: 'drawer' });
    } else if (isSpiceRack) {
      elements.push({ id: 'drawer-0', label: 'Especiero Extraíble', type: 'drawer' });
    } else if (activeCabinet.type === 'closet' || activeCabinet.variant?.startsWith('closet_')) {
      const isClosetDoors = Boolean(activeCabinet.hasDoors || activeCabinet.variant === 'closet_2_doors' || activeCabinet.variant === 'closet_inner_drawers');
      if (isClosetDoors) {
        if (activeCabinet.width > 50) {
          elements.push({ id: 'door-0', label: 'Puerta Izquierda', type: 'door' });
          elements.push({ id: 'door-1', label: 'Puerta Derecha', type: 'door' });
        } else {
          elements.push({ id: 'door-0', label: 'Puerta Clóset', type: 'door' });
        }
      }
      const effDrawersCount = activeCabinet.drawersCount !== undefined 
        ? activeCabinet.drawersCount 
        : (activeCabinet.variant === 'closet_drawers' ? 4 : (activeCabinet.variant === 'closet_mixed' || activeCabinet.variant === 'closet_inner_drawers' ? 3 : (activeCabinet.variant === 'closet_2_doors' ? 2 : 0)));
      for (let i = 0; i < effDrawersCount; i++) {
        elements.push({ id: `drawer-${i}`, label: `Cajón ${i + 1}`, type: 'drawer' });
      }
    }
    getCompatibleAccessoriesForCabinet(activeCabinet).forEach((acc) => {
      if (acc.openElementKey && hasCabinetAccessory(activeCabinet, acc.id)) {
        elements.push({
          id: acc.openElementKey,
          label: acc.openElementLabel || acc.shortLabel,
          type: 'accessory',
        });
      }
    });
    return elements;
  };

  const interactiveElements = getElementsList();
  const grainInteractiveElements = interactiveElements.filter(el => el.type !== 'accessory');
  const compatibleAccessories = getCompatibleAccessoriesForCabinet(activeCabinet);
  const activeCompatibleAccessoriesCount = compatibleAccessories.filter((acc) =>
    hasCabinetAccessory(activeCabinet, acc.id)
  ).length;
  const currentSocleHeightCm = useKitchenStore.getState().socleHeight ?? 10;
  const currentThicknessMm = Math.round((globalStore.thickness || 1.8) * 10);

  const activeAccessoryBounds = getAccessoryDimensionBoundsMm(
    activeCabinet,
    currentThicknessMm,
    Math.round(currentSocleHeightCm * 10)
  );
  const activeAccessoryMinWidth =
    activeAccessoryBounds.minWidthMm !== undefined && activeAccessoryBounds.minWidthSpec
      ? { minWidthMm: activeAccessoryBounds.minWidthMm, spec: activeAccessoryBounds.minWidthSpec }
      : null;

  const handleToggleAccessory = (spec: CabinetAccessorySpec) => {
    const currentList = activeCabinet.accessories || [];
    const isInstalled = currentList.includes(spec.id);
    if (isInstalled) {
      const nextList = currentList.filter((id) => id !== spec.id);
      if (spec.openElementKey && isElementOpen(spec.openElementKey)) {
        setOpenElement(activeCabinet.id, spec.openElementKey, false);
      }
      updateCabinet(activeCabinet.id, {
        accessories: nextList,
        ...(spec.clearsInteriorShelves && activeCabinet.shelvesCount === 0
          ? { shelvesCount: undefined }
          : {}),
      });
    } else {
      const fit = validateAccessoryFitForCabinet(
        spec,
        activeCabinet,
        globalStore.thickness || 1.8,
        currentSocleHeightCm
      );
      if (!fit.fits) {
        const requiredOuterMm = getRequiredMinOuterWidthMmForCabinet(
          spec,
          activeCabinet,
          currentThicknessMm
        );
        const currentWidthMm = Math.round((activeCabinet.width || 0) * 10);
        setAccessoryWidthAlert({
          mode: 'install_blocked',
          accessoryName: spec.shortLabel,
          accessoryWidthMm: spec.dimensionsMm.width,
          minOuterWidthMm: requiredOuterMm,
          currentWidthMm,
          issues: fit.issues,
        });
        return;
      }
      const filteredList = spec.exclusiveGroup
        ? currentList.filter((id) => {
            const other = getAccessorySpecById(id);
            if (other?.exclusiveGroup === spec.exclusiveGroup) {
              if (other.openElementKey && isElementOpen(other.openElementKey)) {
                setOpenElement(activeCabinet.id, other.openElementKey, false);
              }
              return false;
            }
            return true;
          })
        : currentList;
      const nextList = [...filteredList, spec.id];
      const requiredKidneyHinge = isBlindCornerKidneyAccessoryId(spec.id)
        ? getRequiredBlindCornerDoorHingeSide(activeCabinet.variant)
        : undefined;
      updateCabinet(activeCabinet.id, {
        accessories: nextList,
        ...(spec.clearsInteriorShelves ? { shelvesCount: 0 } : {}),
        ...(requiredKidneyHinge
          ? {
              hingeSide: requiredKidneyHinge,
              doorHingeSides: {
                ...(activeCabinet.doorHingeSides || {}),
                'door-0': requiredKidneyHinge,
              },
            }
          : {}),
      });
    }
  };
  const hasInteractiveElements = !isDecoration && interactiveElements.length > 0;
  const anyElementOpen = interactiveElements.some(el => isElementOpen(el.id));
  const swingDoors = interactiveElements.filter(el =>
    el.type === 'door' &&
    !el.label.toLowerCase().includes('elevable') &&
    !el.id.includes('lift') &&
    !isLiftUp &&
    !isLiftUpDouble &&
    activeCabinet.hasDoors !== false
  );

  const isTextureSelected = (url: string) => {
    if (!url || !activeCabinet) return false;
    const target = targetZone;
    const globalState = useStore.getState();

    const doorColor = activeCabinet.doorColor || globalState.doorColor;
    const structColor = activeCabinet.structureColor || globalState.structureColor;
    const drawerFrontColor = activeCabinet.drawerFrontColor || globalState.drawerFrontColor || doorColor;
    const drawerInnerColor = activeCabinet.drawerInnerColor || globalState.drawerInnerColor || structColor;
    const shelfColor = activeCabinet.shelfColor || globalState.shelfColor || structColor;
    const backColor = activeCabinet.backColor || globalState.backColor || structColor;

    const isDrawerOnly = variant === '3_drawers_veggie' || variant === 'base_3_drawers_veggie' || variant === '4_drawers' || variant === '2_pot_drawers' || variant === '2_drawers_1_pot' || variant === 'sink_u_drawer' || variant === 'spice_rack';
    if (target === 'doors') {
      if (isDrawerOnly) {
        return drawerFrontColor?.toLowerCase() === url.toLowerCase();
      }
      return doorColor?.toLowerCase() === url.toLowerCase();
    }
    if (target === 'structure') return structColor?.toLowerCase() === url.toLowerCase();
    if (target === 'drawerFronts') return drawerFrontColor?.toLowerCase() === url.toLowerCase();
    if (target === 'drawerInner') return drawerInnerColor?.toLowerCase() === url.toLowerCase();
    if (target === 'shelves') return shelfColor?.toLowerCase() === url.toLowerCase();
    if (target === 'back') return backColor?.toLowerCase() === url.toLowerCase();
    if (target === 'leftCoverPanel') {
      const leftColor = activeCabinet.leftCoverPanel?.color || doorColor;
      return leftColor?.toLowerCase() === url.toLowerCase();
    }
    if (target === 'rightCoverPanel') {
      const rightColor = activeCabinet.rightCoverPanel?.color || doorColor;
      return rightColor?.toLowerCase() === url.toLowerCase();
    }
    if (target === 'coverPanels') {
      const leftEnabled = Boolean(activeCabinet.leftCoverPanel?.enabled);
      const rightEnabled = Boolean(activeCabinet.rightCoverPanel?.enabled);
      const leftColor = activeCabinet.leftCoverPanel?.color || doorColor;
      const rightColor = activeCabinet.rightCoverPanel?.color || doorColor;
      if (leftEnabled && rightEnabled) {
        return leftColor?.toLowerCase() === url.toLowerCase() && rightColor?.toLowerCase() === url.toLowerCase();
      }
      if (leftEnabled) return leftColor?.toLowerCase() === url.toLowerCase();
      if (rightEnabled) return rightColor?.toLowerCase() === url.toLowerCase();
      return false;
    }
    if (target === 'all') return doorColor?.toLowerCase() === url.toLowerCase() && structColor?.toLowerCase() === url.toLowerCase();
    return doorColor?.toLowerCase() === url.toLowerCase();
  };

  const renderCatalogCard = (brandName: string) => (
    <div
      key={`catalog_${brandName}`}
      className={`flex flex-col items-center justify-center p-3 rounded-2xl border-2 border-dashed transition-all cursor-pointer text-center gap-1.5 min-h-[145px] ${
        isLight
          ? 'border-slate-300/80 hover:border-slate-400 bg-slate-50/50 hover:bg-slate-100/50 text-slate-400 hover:text-slate-600'
          : 'border-white/20 hover:border-white/40 bg-white/5 text-zinc-400 hover:text-zinc-200'
      }`}
    >
      <div className="w-8 h-8 rounded-full border border-current flex items-center justify-center">
        <PlusCircle size={18} />
      </div>
      <span className="text-[11px] font-medium leading-tight">Ver catálogo {brandName}</span>
    </div>
  );

  const renderTextureButton = (tex: any) => {
    const is15 = tex.thicknessMm === 15;
    const is18 = tex.thicknessMm === 18;
    const isOutOfStock = tex.stock !== undefined && tex.stock <= 0;
    const stockCount = tex.stock !== undefined ? tex.stock : 30;
    const isRehau = isRehauItem(tex);
    const finishLower = (tex.finish || '').toLowerCase();
    const isExtraMate = finishLower.includes('mate') || finishLower.includes('matt');
    const isExtraBrillo = finishLower.includes('brillo') || finishLower.includes('brilliant') || finishLower.includes('gloss');
    const isSelected = isTextureSelected(tex.url);

    let subtitle = '';
    if (tex.category === 'hpl_autor' || isAbetItem(tex)) {
      subtitle = `HPL Premium ${tex.thicknessMm || 0.9}`;
    } else if (is15) {
      subtitle = `MDP 15mm ${tex.finish || 'Mate'}`;
    } else if (is18) {
      subtitle = `MDF 18mm ${tex.finish || 'Soft'}`;
    } else {
      subtitle = `${tex.thicknessMm ? `${tex.thicknessMm}mm ` : ''}${tex.finish || 'Estándar'}`.trim();
    }

    const handleButtonClick = () => {
      if (isOutOfStock) {
        setModuleStockAlert({ textureName: tex.name, stock: 0 });
        return;
      }
      const isBack = targetZone === 'back';
      const specificMat = isBack ? (tex.category === 'hpl_autor' ? 'hpl' : 'melamina') : undefined;
      handleApplyTexture(tex.url, tex.name, tex.thicknessMm, specificMat);
    };

    return (
      <div key={tex.id} className="relative group">
        <button 
          type="button"
          disabled={isOutOfStock}
          onClick={handleButtonClick}
          className={`flex flex-col p-2.5 rounded-2xl transition-all w-full relative text-left ${
            isOutOfStock
              ? 'opacity-35 grayscale cursor-not-allowed bg-zinc-900/60 border border-dashed border-red-500/50'
              : isSelected
                ? 'border-2 border-orange-500 bg-orange-500/5 shadow-md ring-2 ring-orange-500/20 cursor-pointer'
                : isLight
                  ? 'bg-white border border-slate-200 hover:border-orange-500 shadow-xs cursor-pointer'
                  : 'bg-white/5 border border-white/10 hover:border-orange-500/50 cursor-pointer'
          }`}
          title={
            isOutOfStock
              ? `${tex.name} - SIN STOCK (0 planchas registradas)`
              : `${tex.name} ${tex.finish ? `[${tex.finish}]` : ''} ${tex.thicknessMm ? `[${tex.thicknessMm}mm]` : ''} [Stock: ${stockCount} planchas]`
          }
        >
          {/* Fila Superior de Badges: Por fuera del decorativo, dentro del margen perimetral de la tarjeta */}
          <div className="flex items-center justify-between w-full min-h-[22px] mb-2 px-0.5 gap-1">
            {/* Izquierda: Badge de Oferta Activa o Estado de Stock */}
            <div>
              {isSupplyOfferValid(tex) ? (
                <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-black uppercase shadow-xs bg-rose-500 text-white flex items-center gap-1">
                  <Flame size={11} className="fill-white" />
                  {tex.offerDiscountPercent || 27}% OFF
                </span>
              ) : isOutOfStock ? (
                <span className="px-1.5 py-0.5 rounded-md text-[9px] font-mono font-extrabold uppercase shadow-xs bg-red-600 text-white">
                  SIN STOCK
                </span>
              ) : stockCount <= 10 ? (
                <span className="px-1.5 py-0.5 rounded-md text-[9px] font-mono font-bold uppercase shadow-xs bg-amber-500/90 text-black">
                  {stockCount} Disp.
                </span>
              ) : (isExtraMate || isExtraBrillo) ? (
                <span className={`px-1.5 py-0.5 rounded-md text-[8.5px] font-mono font-extrabold uppercase shadow-xs ${
                  isExtraBrillo ? 'bg-cyan-400 text-black' : 'bg-purple-600 text-white'
                }`}>
                  {isExtraBrillo ? 'EXTRA BRILLO' : 'EXTRA MATE'}
                </span>
              ) : (
                <div />
              )}
            </div>

            {/* Derecha: Badge de Espesores prominente */}
            {tex.thicknessMm && (
              <span
                className={`px-2 py-0.5 rounded-md text-[10px] font-mono font-black uppercase shadow-xs ${
                  isOutOfStock
                    ? 'bg-zinc-800 text-zinc-500'
                    : is15
                    ? 'bg-blue-600 text-white'
                    : is18
                    ? 'bg-orange-500 text-white'
                    : 'bg-slate-800 text-white'
                }`}
              >
                {tex.thicknessMm === 0.9 ? '0.9mm' : `${tex.thicknessMm}mm`}
              </span>
            )}
          </div>

          {/* Imagen / Muestra del Decorativo */}
          <div 
            className={`w-full aspect-[4/3] rounded-xl border bg-cover bg-center relative flex items-center justify-center ${
              isOutOfStock
                ? 'border-red-500/20'
                : isLight ? 'border-slate-200' : 'border-white/20'
            }`}
            style={tex.url.startsWith('#') ? { backgroundColor: tex.url } : { backgroundImage: `url('${tex.url}')` }}
          >
            {/* Texto centrado para sólidos o blanco */}
            {tex.url.toUpperCase() === '#FFFFFF' && (
              <span className="text-[10px] font-extrabold text-slate-300 tracking-wider">BLANCO</span>
            )}

            {/* Checkmark circular cuando está seleccionado */}
            {isSelected && (
              <div className="w-8 h-8 rounded-full bg-orange-600 text-white flex items-center justify-center shadow-lg border-2 border-white animate-in zoom-in-75 duration-150">
                <Check size={18} strokeWidth={3} />
              </div>
            )}
          </div>

          {/* Indicador de Tapacanto 1mm para Rehau Rauvisio */}
          {isRehau && (
            <div className="w-full flex items-center justify-between px-0.5 mt-1">
              <span className="text-[7px] font-mono font-bold text-purple-600 dark:text-purple-400 uppercase tracking-tighter">
                Canteado 1mm
              </span>
              <span className="text-[7px] font-mono font-bold text-slate-400 uppercase tracking-tighter">
                2800x1220
              </span>
            </div>
          )}

          {/* Título y Subtítulo */}
          <div className="flex flex-col items-start w-full px-0.5 min-w-0 mt-2">
            <span className={`text-xs font-bold truncate w-full text-left leading-tight ${
              isOutOfStock ? 'text-red-400/80 line-through' : isLight ? 'text-slate-900' : 'text-white'
            }`}>
              {tex.name}
            </span>
            <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400 truncate w-full text-left mt-0.5">
              {subtitle}
            </span>
          </div>
        </button>
      </div>
    );
  };

  const getModuleTitle = () => {
    return getCabinetLabel(activeCabinet, cabinetIndex >= 0 ? cabinetIndex : 0);
  };

  return (
    <div className={`w-full flex flex-col gap-2.5 transition-all ${
      inline
        ? isLight
          ? 'text-slate-800'
          : 'text-white'
        : isLight
          ? 'absolute top-6 right-6 w-80 max-h-[calc(100vh-100px)] rounded-2xl border backdrop-blur-xl bg-white/95 border-slate-200 shadow-2xl text-slate-800 z-50 p-3'
          : 'absolute top-6 right-6 w-80 max-h-[calc(100vh-100px)] rounded-2xl border backdrop-blur-xl bg-[#141416]/95 border-white/10 shadow-2xl shadow-black/80 text-white z-50 p-3'
    }`}>
      {/* Header contextual de Mueble Activo Individual */}
      <div className={`p-3 rounded-xl border flex flex-col gap-2.5 shrink-0 ${
        isLight
          ? 'border-slate-200/90 bg-white shadow-xs'
          : 'border-white/10 bg-white/[0.04]'
      }`}>
        {/* Fila superior: Identificador + Acciones rápidas */}
        <div className="flex items-center justify-between gap-2">
          <span className={`px-2 py-0.5 rounded-md font-bold text-[10px] tracking-wider uppercase shrink-0 border ${
            isLight
              ? 'bg-orange-500/10 text-orange-700 border-orange-500/20'
              : 'bg-orange-500/20 text-orange-300 border-orange-500/25'
          }`}>
            MOD {cabinetIndex >= 0 ? cabinetIndex + 1 : '1'}
          </span>

          <div className="flex items-center gap-0.5 shrink-0">
            <button 
              type="button"
              onClick={() => duplicateCabinet(activeCabinet.id)}
              title="Duplicar Módulo"
              className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                isLight ? 'text-slate-400 hover:text-slate-700 hover:bg-slate-100' : 'text-zinc-400 hover:text-white hover:bg-white/10'
              }`}
            >
              <Copy size={13} strokeWidth={1.75} />
            </button>
            <button 
              type="button"
              onClick={() => {
                const currentRot = activeCabinet.rotation || 0;
                const nextRot = (currentRot + Math.PI / 2) % (Math.PI * 2);
                updateCabinet(activeCabinet.id, { rotation: nextRot });
              }}
              title="Girar 90°"
              className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                isLight ? 'text-slate-400 hover:text-slate-700 hover:bg-slate-100' : 'text-zinc-400 hover:text-white hover:bg-white/10'
              }`}
            >
              <RotateCw size={13} strokeWidth={1.75} />
            </button>
            <button 
              type="button"
              onClick={() => {
                setToolMode('move_active');
                setViewMode('3d');
              }}
              title="Mover posición"
              className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                isLight ? 'text-slate-400 hover:text-orange-600 hover:bg-orange-500/10' : 'text-zinc-400 hover:text-orange-400 hover:bg-white/10'
              }`}
            >
              <Move3D size={13} strokeWidth={1.75} />
            </button>
            <button 
              type="button"
              onClick={() => setActiveCabinet(null)} 
              className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                isLight 
                  ? 'text-slate-400 hover:text-slate-800 hover:bg-slate-100' 
                  : 'text-zinc-400 hover:text-white hover:bg-white/10'
              }`}
              title="Deseleccionar Módulo y volver a vista general"
            >
              <X size={14} strokeWidth={1.75} />
            </button>
          </div>
        </div>

        {/* Título principal del mueble en castellano (ancho completo, sin truncar) */}
        <h3 className={`text-sm font-bold leading-snug tracking-tight break-words ${
          isLight ? 'text-slate-900' : 'text-white'
        }`}>
          {getModuleTitle()}
        </h3>

        {/* Franja aclaratoria de Modo Individual (legible por completo) */}
        <div className={`px-2.5 py-2 rounded-lg border flex flex-col gap-0.5 ${
          isLight
            ? 'bg-orange-50/75 border-orange-200/75'
            : 'bg-orange-500/[0.08] border-orange-500/20'
        }`}>
          <div className="flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-orange-500 shrink-0" />
            <span className={`text-[10px] font-bold uppercase tracking-wider leading-none ${
              isLight ? 'text-orange-700' : 'text-orange-400'
            }`}>
              Modo Individual
            </span>
          </div>
          <p className={`text-[11px] leading-snug pl-3 ${
            isLight ? 'text-slate-600' : 'text-zinc-300'
          }`}>
            Los cambios aplican solo a este mueble
          </p>
        </div>
      </div>

      <div className="flex flex-col gap-2 overflow-y-auto flex-1 min-h-0">

        {/* ACORDEÓN 1: DIMENSIONES Y POSICIÓN */}
        <AccordionSection
          id="dimensions"
          title="Dimensiones y Posición"
          icon={SlidersHorizontal}
          badge={
            <span className="font-mono text-orange-500 font-extrabold">
              {Math.round(activeCabinet.width * 10)} × {Math.round(activeCabinet.height * 10)} × {Math.round(activeCabinet.depth * 10)} mm
            </span>
          }
          isOpen={openSections.dimensions}
          onToggle={() => toggleSection('dimensions')}
          isLight={isLight}
        >

          {activeCabinet.isPeninsulaConnector && (() => {
            const frame = getPeninsulaConnectorFrame(activeCabinet);
            const currentMode = frame.mode;
            const currentBackSide = frame.backSide;
            const islandCabinetsInScene = cabinets.filter((c) => c.type === 'island');

            const applyConnectorConfig = (
              nextMode: 'exterior_door' | 'exterior_open' | 'corner_blind',
              nextBackSide: 'left' | 'right'
            ) => {
              const wallRot = frame.wallRot;
              const patch: Partial<CabinetType> = {
                isPeninsulaConnector: true,
                peninsulaConnectorMode: nextMode,
                peninsulaBackSide: nextBackSide,
              };

              if (nextMode === 'corner_blind') {
                const nextBlindVariant = nextBackSide === 'left' ? 'corner_blind_left' : 'corner_blind_right';
                patch.variant = nextBlindVariant;
                const syncAcc = syncBlindCornerAccessoriesForVariant(activeCabinet.accessories, nextBlindVariant);
                if (syncAcc.changed) {
                  patch.accessories = syncAcc.nextAccessories;
                }
                if (hasBlindCornerKidneyAccessory({ accessories: syncAcc.nextAccessories })) {
                  const reqHinge = getRequiredBlindCornerDoorHingeSide(nextBlindVariant);
                  patch.hingeSide = reqHinge;
                  patch.doorHingeSides = {
                    ...(activeCabinet.doorHingeSides || {}),
                    'door-0': reqHinge,
                  };
                }
                patch.rotation = normalizeAngleRad(wallRot);
                if (activeCabinet.width < 80) {
                  patch.width = 100;
                }
                patch.blindWidth = activeCabinet.blindWidth || 60;
                patch.cornerFillerFront = activeCabinet.cornerFillerFront ?? 5;
                patch.cornerFillerReturn = activeCabinet.cornerFillerReturn ?? 5;
              } else {
                patch.variant = nextMode === 'exterior_open' ? 'open' : '1_door';
                patch.rotation = normalizeAngleRad(
                  wallRot + (nextBackSide === 'left' ? -Math.PI / 2 : Math.PI / 2)
                );
                if (currentMode === 'corner_blind' && activeCabinet.width > 90) {
                  patch.width = 60;
                }
              }

              updateCabinet(activeCabinet.id, patch);
            };

            const handleSyncIslandOrientation = () => {
              const targetRot = frame.islandRot;
              islandCabinetsInScene.forEach((isl) => {
                updateCabinet(isl.id, { rotation: targetRot });
              });
            };

            return (
              <div className={`flex flex-col gap-2.5 p-2.5 rounded-xl border ${isLight ? 'bg-orange-50/60 border-orange-200' : 'bg-orange-500/10 border-orange-500/25'}`}>
                <div className="flex items-center justify-between gap-2">
                  <label className={`text-[10px] uppercase tracking-wider font-extrabold ${isLight ? 'text-orange-950' : 'text-orange-300'}`}>
                    Configuración Conexión Península
                  </label>
                  <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded uppercase tracking-wider ${isLight ? 'bg-orange-100 text-orange-800' : 'bg-orange-500/20 text-orange-300'}`}>
                    {currentMode === 'exterior_door' ? 'Puerta Ext.' : currentMode === 'exterior_open' ? 'Nicho' : 'Ciego'}
                  </span>
                </div>

                {/* 1. Función del módulo de conexión */}
                <div className="flex flex-col gap-1.5">
                  <span className={`text-[10px] font-bold uppercase tracking-wider ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                    1. Función del Conector
                  </span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {[
                      { id: 'exterior_door' as const, label: 'Puerta Ext.' },
                      { id: 'exterior_open' as const, label: 'Nicho Abierto' },
                      { id: 'corner_blind' as const, label: 'Esquinero' },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => applyConnectorConfig(opt.id, currentBackSide)}
                        className={`py-1.5 px-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wider transition-all cursor-pointer ${
                          currentMode === opt.id
                            ? 'bg-orange-500 text-black shadow-xs font-extrabold'
                            : isLight
                              ? 'bg-white text-slate-700 border border-slate-200 hover:border-orange-500'
                              : 'bg-white/5 text-slate-300 border border-white/10 hover:border-orange-500/50'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* 2. Definición de trasera de la península */}
                <div className="flex flex-col gap-1.5">
                  <span className={`text-[10px] font-bold uppercase tracking-wider ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                    2. Trasera de la Península (Lado Barra)
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => applyConnectorConfig(currentMode, 'left')}
                      className={`py-1.5 px-2 rounded-lg text-[10px] font-bold uppercase tracking-wider transition-all cursor-pointer ${
                        currentBackSide === 'left'
                          ? 'bg-orange-500 text-black shadow-xs font-extrabold'
                          : isLight
                            ? 'bg-white text-slate-700 border border-slate-200 hover:border-orange-500'
                            : 'bg-white/5 text-slate-300 border border-white/10 hover:border-orange-500/50'
                      }`}
                    >
                      Trasera Izquierda
                    </button>
                    <button
                      type="button"
                      onClick={() => applyConnectorConfig(currentMode, 'right')}
                      className={`py-1.5 px-2 rounded-lg text-[10px] font-bold uppercase tracking-wider transition-all cursor-pointer ${
                        currentBackSide === 'right'
                          ? 'bg-orange-500 text-black shadow-xs font-extrabold'
                          : isLight
                            ? 'bg-white text-slate-700 border border-slate-200 hover:border-orange-500'
                            : 'bg-white/5 text-slate-300 border border-white/10 hover:border-orange-500/50'
                      }`}
                    >
                      Trasera Derecha
                    </button>
                  </div>
                  <p className={`text-[10px] leading-snug ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
                    Define qué cara queda como trasera vista de la península. Los módulos <strong>Isla</strong> que insertes o acerques se acoplarán a 90° respetando esta orientación sin rotarse contra el muro.
                  </p>
                </div>

                {islandCabinetsInScene.length > 0 && (
                  <button
                    type="button"
                    onClick={handleSyncIslandOrientation}
                    className={`w-full py-1.5 px-2.5 rounded-lg text-[10px] font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all cursor-pointer border ${
                      isLight
                        ? 'bg-white hover:bg-orange-100 text-orange-900 border-orange-300'
                        : 'bg-white/5 hover:bg-orange-500/20 text-orange-300 border-orange-500/30'
                    }`}
                  >
                    <RefreshCw size={12} />
                    <span>Sincronizar Trasera en Módulos Isla ({islandCabinetsInScene.length})</span>
                  </button>
                )}
              </div>
            );
          })()}

          {(activeCabinet.variant?.startsWith('corner_blind') || activeCabinet.variant === 'corner_blind' || activeCabinet.variant?.startsWith('wall_corner_blind')) && (
            <div className={`flex flex-col gap-2 p-2.5 rounded-xl border ${isLight ? 'bg-slate-50 border-slate-200' : 'bg-black/30 border-white/5'}`}>
              <label className={`text-[10px] uppercase tracking-wider font-bold ${isLight ? "text-slate-700" : "text-slate-300"}`}>
                Mano / Orientación Esquinero
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const nextVariant = activeCabinet.type === 'wall' ? 'wall_corner_blind_right' : 'corner_blind_right';
                    const syncAcc = syncBlindCornerAccessoriesForVariant(activeCabinet.accessories, nextVariant);
                    if (syncAcc.changed && syncAcc.previousId && syncAcc.nextId) {
                      const prevSpec = getAccessorySpecById(syncAcc.previousId);
                      const nextSpec = getAccessorySpecById(syncAcc.nextId);
                      const wasOpen = prevSpec?.openElementKey ? isElementOpen(prevSpec.openElementKey) : false;
                      if (prevSpec?.openElementKey && wasOpen) {
                        setOpenElement(activeCabinet.id, prevSpec.openElementKey, false);
                      }
                      if (nextSpec?.openElementKey && wasOpen) {
                        setOpenElement(activeCabinet.id, nextSpec.openElementKey, true);
                      }
                    }
                    const hasKidneyAcc = hasBlindCornerKidneyAccessory({ accessories: syncAcc.nextAccessories });
                    const reqHinge = hasKidneyAcc ? getRequiredBlindCornerDoorHingeSide(nextVariant) : undefined;
                    updateCabinet(activeCabinet.id, {
                      variant: nextVariant,
                      ...(syncAcc.changed ? { accessories: syncAcc.nextAccessories } : {}),
                      ...(reqHinge
                        ? {
                            hingeSide: reqHinge,
                            doorHingeSides: {
                              ...(activeCabinet.doorHingeSides || {}),
                              'door-0': reqHinge,
                            },
                          }
                        : {}),
                    });
                  }}
                  className={`py-1.5 px-2 rounded-lg text-[10px] font-bold uppercase tracking-wider transition-all cursor-pointer ${
                    (!activeCabinet.variant.endsWith('_left'))
                      ? 'bg-orange-500 text-black shadow-xs font-extrabold'
                      : isLight
                        ? 'bg-white text-slate-700 border border-slate-200 hover:border-orange-500'
                        : 'bg-white/5 text-slate-300 border border-white/10 hover:border-orange-500/50'
                  }`}
                >
                  Derecho (Ciego Der)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const nextVariant = activeCabinet.type === 'wall' ? 'wall_corner_blind_left' : 'corner_blind_left';
                    const syncAcc = syncBlindCornerAccessoriesForVariant(activeCabinet.accessories, nextVariant);
                    if (syncAcc.changed && syncAcc.previousId && syncAcc.nextId) {
                      const prevSpec = getAccessorySpecById(syncAcc.previousId);
                      const nextSpec = getAccessorySpecById(syncAcc.nextId);
                      const wasOpen = prevSpec?.openElementKey ? isElementOpen(prevSpec.openElementKey) : false;
                      if (prevSpec?.openElementKey && wasOpen) {
                        setOpenElement(activeCabinet.id, prevSpec.openElementKey, false);
                      }
                      if (nextSpec?.openElementKey && wasOpen) {
                        setOpenElement(activeCabinet.id, nextSpec.openElementKey, true);
                      }
                    }
                    const hasKidneyAcc = hasBlindCornerKidneyAccessory({ accessories: syncAcc.nextAccessories });
                    const reqHinge = hasKidneyAcc ? getRequiredBlindCornerDoorHingeSide(nextVariant) : undefined;
                    updateCabinet(activeCabinet.id, {
                      variant: nextVariant,
                      ...(syncAcc.changed ? { accessories: syncAcc.nextAccessories } : {}),
                      ...(reqHinge
                        ? {
                            hingeSide: reqHinge,
                            doorHingeSides: {
                              ...(activeCabinet.doorHingeSides || {}),
                              'door-0': reqHinge,
                            },
                          }
                        : {}),
                    });
                  }}
                  className={`py-1.5 px-2 rounded-lg text-[10px] font-bold uppercase tracking-wider transition-all cursor-pointer ${
                    (activeCabinet.variant.endsWith('_left'))
                      ? 'bg-orange-500 text-black shadow-xs font-extrabold'
                      : isLight
                        ? 'bg-white text-slate-700 border border-slate-200 hover:border-orange-500'
                        : 'bg-white/5 text-slate-300 border border-white/10 hover:border-orange-500/50'
                  }`}
                >
                  Izquierdo (Ciego Izq)
                </button>
              </div>

              {/* Botón de Enrase y Tope a Esquina de Muro */}
              <button
                type="button"
                onClick={handleSnapToCorner}
                className={`w-full py-2 px-2.5 rounded-lg text-[11px] font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all cursor-pointer border shadow-sm ${
                  isLight
                    ? 'bg-orange-500 hover:bg-orange-600 text-black border-orange-600'
                    : 'bg-orange-500 hover:bg-orange-400 text-black border-orange-400'
                }`}
                title="Ajustar y enrasar el mueble esquinero contra el muro de fondo / perpendicular de la esquina"
              >
                <Maximize2 size={13} />
                <span>Ajustar a Esquina de Muro (Tope a Fondo)</span>
              </button>

              {/* Ajuste Independiente de Zona Ciega, Escuadra en L y Puerta */}
              {(() => {
                const isWallCorner = activeCabinet.variant?.startsWith('wall_corner_blind');
                const resolvedBlindVal = activeCabinet.blindWidth && activeCabinet.blindWidth > 0
                  ? activeCabinet.blindWidth
                  : (isWallCorner ? activeCabinet.depth : 60);
                const { frontCm: fillerFrontVal, returnCm: fillerReturnVal } = getCornerFillerDims(activeCabinet);
                const resolvedDoorVal = Math.max(15, Math.round((activeCabinet.width - resolvedBlindVal - fillerFrontVal) * 10) / 10);

                return (
                  <div className={`mt-1 pt-2 border-t flex flex-col gap-2.5 ${isLight ? 'border-slate-200' : 'border-white/10'}`}>
                    <div className="flex items-center justify-between">
                      <span className={`text-[10px] uppercase tracking-wider font-extrabold ${isLight ? 'text-slate-800' : 'text-orange-400'}`}>
                        Anchos Independientes (Ciego / Puerta)
                      </span>
                    </div>

                    {/* 1. Ancho Zona Ciega */}
                    <DimensionMmControl
                      isLight={isLight}
                      label="Ancho Zona Ciega (Fondo a 90°)"
                      valueCm={resolvedBlindVal}
                      minCm={isWallCorner ? 25 : 40}
                      maxCm={isWallCorner ? 60 : 90}
                      stepMm={1}
                      onChangeCm={(val) => {
                        handleUpdateCornerBlind({ newBlindWidth: val });
                      }}
                    />
                    <div className={`text-[9px] -mt-1.5 font-medium leading-tight ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
                      💡 Se sincroniza automáticamente con la profundidad del mueble perpendicular para un encuentro exacto a 90°.
                    </div>

                    {/* 2. Escuadra Separadora en L (Editable, mismo material puerta) */}
                    <div className={`pt-2 border-t flex flex-col gap-2 ${isLight ? 'border-slate-200' : 'border-white/10'}`}>
                      <span className={`text-[10px] uppercase tracking-wider font-extrabold ${isLight ? 'text-slate-800' : 'text-orange-400'}`}>
                        Escuadra Separadora en L (Melamina Puerta)
                      </span>

                      <DimensionMmControl
                        isLight={isLight}
                        label="Ala Frontal (Holgura Puerta)"
                        valueCm={fillerFrontVal}
                        minCm={2}
                        maxCm={20}
                        stepMm={1}
                        onChangeCm={(val) => {
                          handleUpdateCornerBlind({ newFillerFront: val });
                        }}
                      />

                      <DimensionMmControl
                        isLight={isLight}
                        label="Ala Retorno (Separación a 90°)"
                        valueCm={fillerReturnVal}
                        minCm={2}
                        maxCm={20}
                        stepMm={1}
                        onChangeCm={(val) => {
                          handleUpdateCornerBlind({ newFillerReturn: val });
                        }}
                      />

                      <div className={`text-[9px] -mt-1 font-medium leading-tight ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
                        Separa cajones y puertas del mueble perpendicular para evitar choques con tiradores.
                      </div>
                    </div>

                    {/* 3. Ancho Puerta Batiente */}
                    <DimensionMmControl
                      isLight={isLight}
                      label="Ancho Puerta Batiente (Frente Útil)"
                      valueCm={resolvedDoorVal}
                      minCm={20}
                      maxCm={75}
                      stepMm={1}
                      clampMinCm={
                        activeAccessoryBounds.minDoorWidthMm !== undefined
                          ? activeAccessoryBounds.minDoorWidthMm / 10
                          : undefined
                      }
                      onMinLimitBlocked={
                        activeAccessoryBounds.minDoorWidthMm !== undefined && activeAccessoryBounds.minDoorWidthSpec
                          ? (_attemptedMm, minAllowedMm) => {
                              setAccessoryWidthAlert({
                                mode: 'reduce_blocked',
                                accessoryName: activeAccessoryBounds.minDoorWidthSpec!.shortLabel,
                                accessoryWidthMm: activeAccessoryBounds.minDoorWidthSpec!.dimensionsMm.width,
                                minOuterWidthMm: minAllowedMm,
                                dimensionLabel: 'el ancho de la puerta batiente',
                              });
                            }
                          : undefined
                      }
                      onChangeCm={(val) => {
                        handleUpdateCornerBlind({ newDoorWidth: val });
                      }}
                    />
                  </div>
                );
              })()}
            </div>
          )}

          {(activeCabinet.variant === 'corner_l' || activeCabinet.variant === 'base_corner_l') && (
            <div className={`flex flex-col gap-2.5 p-2.5 rounded-xl border ${isLight ? 'bg-slate-50 border-slate-200' : 'bg-black/30 border-white/5'}`}>
              <button
                type="button"
                onClick={handleSnapToCorner}
                className={`w-full py-2 px-2.5 rounded-lg text-[11px] font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all cursor-pointer border shadow-sm ${
                  isLight
                    ? 'bg-orange-500 hover:bg-orange-600 text-black border-orange-600'
                    : 'bg-orange-500 hover:bg-orange-400 text-black border-orange-400'
                }`}
                title="Encajar ambos respaldos del esquinero en L contra los dos muros de la esquina"
              >
                <Maximize2 size={13} />
                <span>Ajustar a Esquina de Muro (Tope a Fondo)</span>
              </button>

              {(() => {
                const leftWingD = activeCabinet.cornerLeftDepth && activeCabinet.cornerLeftDepth > 0
                  ? activeCabinet.cornerLeftDepth
                  : 60;
                const rightWingD = activeCabinet.cornerRightDepth && activeCabinet.cornerRightDepth > 0
                  ? activeCabinet.cornerRightDepth
                  : 60;
                const leafRightMm = Math.max(0, Math.round((activeCabinet.width - leftWingD) * 10));
                const leafLeftMm = Math.max(0, Math.round((activeCabinet.depth - rightWingD) * 10));

                return (
                  <div className={`pt-2 border-t flex flex-col gap-2.5 ${isLight ? 'border-slate-200' : 'border-white/10'}`}>
                    <div className="flex items-center justify-between">
                      <span className={`text-[10px] uppercase tracking-wider font-extrabold ${isLight ? 'text-slate-800' : 'text-orange-400'}`}>
                        Profundidad de Brazos Colindantes
                      </span>
                    </div>

                    <DimensionMmControl
                      isLight={isLight}
                      label="Profundidad Lado Derecho (+X)"
                      valueCm={rightWingD}
                      minCm={35}
                      maxCm={70}
                      stepMm={1}
                      clampMinCm={activeAccessoryBounds.minRightArmDepthMm ? activeAccessoryBounds.minRightArmDepthMm / 10 : undefined}
                      onMinLimitBlocked={
                        activeAccessoryBounds.minRightArmDepthSpec
                          ? (_attemptedMm, minAllowedMm) => {
                              setAccessoryWidthAlert({
                                mode: 'reduce_blocked',
                                accessoryName: activeAccessoryBounds.minRightArmDepthSpec!.shortLabel,
                                accessoryWidthMm: activeAccessoryBounds.minRightArmDepthSpec!.dimensionsMm.depth,
                                minOuterWidthMm: minAllowedMm,
                                dimensionLabel: 'la profundidad del brazo derecho',
                              });
                            }
                          : undefined
                      }
                      onChangeCm={(val) => handleUpdateCornerL({ newRightDepth: val })}
                    />

                    <DimensionMmControl
                      isLight={isLight}
                      label="Profundidad Lado Izquierdo (+Z)"
                      valueCm={leftWingD}
                      minCm={35}
                      maxCm={70}
                      stepMm={1}
                      clampMinCm={activeAccessoryBounds.minLeftArmDepthMm ? activeAccessoryBounds.minLeftArmDepthMm / 10 : undefined}
                      onMinLimitBlocked={
                        activeAccessoryBounds.minLeftArmDepthSpec
                          ? (_attemptedMm, minAllowedMm) => {
                              setAccessoryWidthAlert({
                                mode: 'reduce_blocked',
                                accessoryName: activeAccessoryBounds.minLeftArmDepthSpec!.shortLabel,
                                accessoryWidthMm: activeAccessoryBounds.minLeftArmDepthSpec!.dimensionsMm.depth,
                                minOuterWidthMm: minAllowedMm,
                                dimensionLabel: 'la profundidad del brazo izquierdo',
                              });
                            }
                          : undefined
                      }
                      onChangeCm={(val) => handleUpdateCornerL({ newLeftDepth: val })}
                    />

                    <div className={`text-[10px] leading-snug rounded-lg px-2 py-1.5 border ${isLight ? 'bg-white border-slate-200 text-slate-600' : 'bg-white/5 border-white/10 text-slate-300'}`}>
                      Ajusta cada brazo para empatar con muebles vecinos de distinta profundidad (ej. 60 cm y 40 cm).<br />
                      <span className="font-mono font-bold">
                        Vano puertas bi-fold: Der {leafRightMm} mm · Izq {leafLeftMm} mm
                      </span>
                    </div>
                  </div>
                );
              })()}
            </div>
          )}

          {/* ELEVACIÓN EN MURO (MUEBLES AÉREOS) */}
          {activeCabinet.type === 'wall' && (
            <div className={`flex flex-col gap-1.5 p-2.5 rounded-xl border ${isLight ? 'bg-slate-50 border-slate-200' : 'bg-black/30 border-white/5'}`}>
              <div className={`flex justify-between items-center text-xs tracking-wider ${isLight ? 'text-slate-900' : 'text-slate-300'}`}>
                <span className={isLight ? "font-bold text-slate-800" : "font-semibold"}>Elevación en Muro (Cota Inf.)</span>
                <span className={`font-mono font-bold text-xs ${isLight ? 'text-orange-600' : 'text-orange-500'}`}>
                  {Math.round(activeCabinet.position[1] - activeCabinet.height / 2)} cm
                </span>
              </div>
              <input 
                type="range" 
                min={110} 
                max={180} 
                step={2}
                value={Math.round(activeCabinet.position[1] - activeCabinet.height / 2)} 
                onChange={(e) => {
                  const newBottom = Number(e.target.value);
                  updateCabinet(activeCabinet.id, {
                    position: [activeCabinet.position[0], newBottom + activeCabinet.height / 2, activeCabinet.position[2]]
                  });
                }}
                className="w-full cursor-pointer accent-orange-500" 
              />
            </div>
          )}

          {/* DIMENSIONES DEL MÓDULO (PRECISIÓN MM Y TECLADO) */}
          <div className="flex flex-col gap-2.5">
            {(() => {
              const isCornerLMod = activeCabinet.variant === 'corner_l' || activeCabinet.variant === 'base_corner_l';
              const cornerLLeftD = activeCabinet.cornerLeftDepth && activeCabinet.cornerLeftDepth > 0 ? activeCabinet.cornerLeftDepth : 60;
              const cornerLRightD = activeCabinet.cornerRightDepth && activeCabinet.cornerRightDepth > 0 ? activeCabinet.cornerRightDepth : 60;
              const cornerLMinW = Math.round((cornerLLeftD + 20) * 10) / 10;
              const cornerLMaxW = Math.min(120, Math.round((cornerLLeftD + 55) * 10) / 10);
              const cornerLMinD = Math.round((cornerLRightD + 20) * 10) / 10;
              const cornerLMaxD = Math.min(120, Math.round((cornerLRightD + 55) * 10) / 10);

              const applianceConstraint = activeCabinet.variant
                ? APPLIANCE_DIMENSION_CONSTRAINTS[activeCabinet.variant]
                : undefined;
              const isWidthLocked = applianceConstraint?.fixedWidthCm !== undefined;
              const isHeightLocked = applianceConstraint?.fixedHeightCm !== undefined;
              const isDepthLocked = applianceConstraint?.fixedDepthCm !== undefined;
              const isSinkMod =
                activeCabinet.variant === 'base_sink_2_doors' ||
                activeCabinet.variant === 'sink_2_doors' ||
                activeCabinet.variant === 'sink_u_drawer';
              const isCooktopMod =
                activeCabinet.variant === 'base_cooktop_3_drawers' ||
                activeCabinet.variant === 'cooktop_3_drawers';
              const sinkMinWidthCm =
                countertopConfig.sinkModel === 'alfa_twoc_f5858a' &&
                (!countertopConfig.sinkCabinetId || countertopConfig.sinkCabinetId === activeCabinet.id)
                  ? 90
                  : 80;
              const cooktopMinWidthCm =
                countertopConfig.cooktopModel === 'fdv_design_90' &&
                (!countertopConfig.cooktopCabinetId || countertopConfig.cooktopCabinetId === activeCabinet.id)
                  ? 90
                  : 80;
              const needsStandardRestore = Boolean(
                applianceConstraint && (
                  (applianceConstraint.fixedWidthCm !== undefined && Math.abs(activeCabinet.width - applianceConstraint.fixedWidthCm) > 0.05) ||
                  (applianceConstraint.fixedHeightCm !== undefined && Math.abs(activeCabinet.height - applianceConstraint.fixedHeightCm) > 0.05) ||
                  (applianceConstraint.fixedDepthCm !== undefined && Math.abs(activeCabinet.depth - applianceConstraint.fixedDepthCm) > 0.05) ||
                  (applianceConstraint.minHeightCm !== undefined && activeCabinet.height < applianceConstraint.minHeightCm - 0.05) ||
                  (applianceConstraint.maxHeightCm !== undefined && activeCabinet.height > applianceConstraint.maxHeightCm + 0.05)
                )
              );

              return (
                <>
            {/* Ancho */}
            <DimensionMmControl
              isLight={isLight}
              locked={isWidthLocked}
              lockReason={applianceConstraint?.lockReason}
              label={
                isCornerLMod
                  ? 'Largo Muro Fondo (Ancho Total)'
                  : activeCabinet.variant?.startsWith('corner_blind') || activeCabinet.variant === 'corner_blind'
                  ? 'Ancho Total Módulo (Ciego + Puerta)'
                  : activeCabinet.isPeninsulaConnector
                  ? 'Ancho (Proyección desde Muro)'
                  : activeCabinet.variant === 'tall_terminal_shelves'
                  ? 'Ancho (Largo Lateral / Cubre Muro)'
                  : 'Ancho'
              }
              valueCm={activeCabinet.width}
              minCm={
                isCornerLMod ? cornerLMinW :
                applianceConstraint?.fixedWidthCm !== undefined ? applianceConstraint.fixedWidthCm :
                activeCabinet.variant === "spice_rack" ? 15 : 
                activeCabinet.variant === 'tall_terminal_shelves' ? 40 :
                activeCabinet.variant?.includes('wine_rack') ? 15 :
                activeCabinet.variant?.startsWith('wall_corner_blind') ? 60 :
                (activeCabinet.variant?.startsWith('corner_blind') ? 80 :
                 activeCabinet.isPeninsulaConnector ? 55 :
                 (isSinkMod
                  ? sinkMinWidthCm
                  : (isCooktopMod ? cooktopMinWidthCm : 30)))
              }
              maxCm={
                isCornerLMod ? cornerLMaxW :
                applianceConstraint?.fixedWidthCm !== undefined ? applianceConstraint.fixedWidthCm :
                activeCabinet.variant === "spice_rack" ? 30 :
                activeCabinet.variant === 'tall_terminal_shelves' ? 120 :
                activeCabinet.variant?.includes('wine_rack') ? 65 :
                activeCabinet.variant?.startsWith('wall_corner_blind') ? 100 :
                activeCabinet.variant?.startsWith('corner_blind') ? 160 :
                activeCabinet.isPeninsulaConnector ? 90 :
                (activeCabinet.variant === '1_door' ||
                 activeCabinet.variant === '1_door_1_drawer' ||
                 activeCabinet.variant === 'tall_1_door' ||
                 activeCabinet.variant === 'tall_split_2_doors' ||
                 activeCabinet.variant === 'tall_inner_drawers' ||
                 activeCabinet.variant === 'tall_oven_micro' ||
                 activeCabinet.variant === 'tall_oven_vent' ||
                 activeCabinet.variant === 'tall_microwave_niche') ? 60 : 120
              }
              stepMm={1}
              clampMinCm={activeAccessoryMinWidth ? activeAccessoryMinWidth.minWidthMm / 10 : undefined}
              onMinLimitBlocked={
                activeAccessoryMinWidth
                  ? (_attemptedMm, minAllowedMm) => {
                      setAccessoryWidthAlert({
                        mode: 'reduce_blocked',
                        accessoryName: activeAccessoryMinWidth.spec.shortLabel,
                        accessoryWidthMm: activeAccessoryMinWidth.spec.dimensionsMm.width,
                        minOuterWidthMm: minAllowedMm,
                        dimensionLabel: isCornerLMod ? 'el largo del muro fondo' : undefined,
                      });
                    }
                  : undefined
              }
              onChangeCm={(val) => {
                if (isWidthLocked) return;
                if (isCornerLMod) {
                  handleUpdateCornerL({ newWidth: val });
                  return;
                }
                if (activeCabinet.variant?.startsWith('corner_blind') || activeCabinet.variant === 'corner_blind') {
                  handleUpdateCornerBlind({ newTotalWidth: val });
                  return;
                }
                const patch: Partial<CabinetType> = { width: val };
                if (val > 60) {
                  if (activeCabinet.variant === 'wall_1_door') patch.variant = 'wall_2_doors';
                }
                updateCabinet(activeCabinet.id, patch);
              }}
            />

            {/* Alto Total */}
            <DimensionMmControl
              isLight={isLight}
              locked={isHeightLocked}
              lockReason={applianceConstraint?.lockReason}
              label="Alto Total"
              valueCm={activeCabinet.height}
              minCm={
                applianceConstraint?.fixedHeightCm !== undefined
                  ? applianceConstraint.fixedHeightCm
                  : applianceConstraint?.minHeightCm !== undefined
                  ? applianceConstraint.minHeightCm
                  : (activeCabinet.type === 'closet' || activeCabinet.type === 'tall' ? 140 : (activeCabinet.type === 'base' ? 70 : 30))
              }
              maxCm={
                applianceConstraint?.fixedHeightCm !== undefined
                  ? applianceConstraint.fixedHeightCm
                  : applianceConstraint?.maxHeightCm !== undefined
                  ? applianceConstraint.maxHeightCm
                  : (activeCabinet.type === 'closet' ? 260 : (activeCabinet.type === 'tall' ? 240 : (activeCabinet.type === 'wall' ? 120 : 100)))
              }
              stepMm={1}
              clampMinCm={activeAccessoryBounds.minHeightMm ? activeAccessoryBounds.minHeightMm / 10 : undefined}
              onMinLimitBlocked={
                activeAccessoryBounds.minHeightSpec
                  ? (_attemptedMm, minAllowedMm) => {
                      setAccessoryWidthAlert({
                        mode: 'reduce_blocked',
                        accessoryName: activeAccessoryBounds.minHeightSpec!.shortLabel,
                        accessoryWidthMm: activeAccessoryBounds.minHeightSpec!.minInnerHeightMm,
                        minOuterWidthMm: minAllowedMm,
                        dimensionLabel: 'el alto total del mueble',
                      });
                    }
                  : undefined
              }
              clampMaxCm={activeAccessoryBounds.maxHeightMm ? activeAccessoryBounds.maxHeightMm / 10 : undefined}
              onMaxLimitBlocked={
                activeAccessoryBounds.maxHeightSpec
                  ? (_attemptedMm, maxAllowedMm) => {
                      setAccessoryWidthAlert({
                        mode: 'exceed_blocked',
                        accessoryName: activeAccessoryBounds.maxHeightSpec!.shortLabel,
                        accessoryWidthMm: activeAccessoryBounds.maxHeightSpec!.maxInnerHeightMm || activeAccessoryBounds.maxHeightSpec!.dimensionsMm.height,
                        minOuterWidthMm: maxAllowedMm,
                        dimensionLabel: 'el alto total del mueble',
                      });
                    }
                  : undefined
              }
              onChangeCm={(val) => {
                if (isHeightLocked) return;
                updateCabinet(activeCabinet.id, { height: val });
              }}
            />

            {/* Profundidad */}
            <DimensionMmControl
              isLight={isLight}
              locked={isDepthLocked}
              lockReason={applianceConstraint?.lockReason}
              label={
                isCornerLMod
                  ? 'Largo Muro Izquierdo (Prof. Total)'
                  : activeCabinet.isPeninsulaConnector && activeCabinet.peninsulaConnectorMode !== 'corner_blind'
                  ? 'Fondo (Ancho de Península)'
                  : activeCabinet.variant === 'tall_terminal_shelves'
                  ? 'Profundidad de Repisas (Saliente)'
                  : 'Profundidad'
              }
              valueCm={activeCabinet.depth}
              minCm={isCornerLMod ? cornerLMinD : (applianceConstraint?.fixedDepthCm !== undefined ? applianceConstraint.fixedDepthCm : (activeCabinet.variant === 'tall_terminal_shelves' ? 15 : (activeCabinet.isPeninsulaConnector ? 55 : ((isSinkMod || isCooktopMod) ? 55 : (activeCabinet.type === 'closet' ? 40 : (activeCabinet.type === 'island' ? 30 : 25))))))}
              maxCm={isCornerLMod ? cornerLMaxD : (applianceConstraint?.fixedDepthCm !== undefined ? applianceConstraint.fixedDepthCm : (activeCabinet.variant === 'tall_terminal_shelves' ? 50 : (activeCabinet.type === 'closet' ? 80 : (activeCabinet.type === 'island' ? 120 : 80))))}
              stepMm={1}
              clampMinCm={activeAccessoryBounds.minDepthMm ? activeAccessoryBounds.minDepthMm / 10 : undefined}
              onMinLimitBlocked={
                activeAccessoryBounds.minDepthSpec
                  ? (_attemptedMm, minAllowedMm) => {
                      setAccessoryWidthAlert({
                        mode: 'reduce_blocked',
                        accessoryName: activeAccessoryBounds.minDepthSpec!.shortLabel,
                        accessoryWidthMm: activeAccessoryBounds.minDepthSpec!.dimensionsMm.width,
                        minOuterWidthMm: minAllowedMm,
                        dimensionLabel: isCornerLMod ? 'el largo del muro izquierdo' : 'la profundidad del mueble',
                      });
                    }
                  : undefined
              }
              onChangeCm={(val) => {
                if (isDepthLocked) return;
                if (isCornerLMod) {
                  handleUpdateCornerL({ newDepth: val });
                  return;
                }
                updateCabinet(activeCabinet.id, { depth: val });
              }}
            />

            {applianceConstraint && (
              <div className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border text-[10px] leading-snug ${
                needsStandardRestore
                  ? (isLight ? 'bg-amber-50 border-amber-200 text-amber-900' : 'bg-amber-500/10 border-amber-500/30 text-amber-200')
                  : (isLight ? 'bg-slate-50 border-slate-200/80 text-slate-500' : 'bg-white/[0.02] border-white/10 text-slate-400')
              }`}>
                <span>{applianceConstraint.lockReason}.</span>
                {needsStandardRestore && (
                  <button
                    type="button"
                    onClick={() => {
                      const patch: Partial<CabinetType> = {};
                      if (applianceConstraint.fixedWidthCm !== undefined) patch.width = applianceConstraint.fixedWidthCm;
                      if (applianceConstraint.fixedHeightCm !== undefined) {
                        patch.height = applianceConstraint.fixedHeightCm;
                      } else if (applianceConstraint.minHeightCm !== undefined && activeCabinet.height < applianceConstraint.minHeightCm) {
                        patch.height = applianceConstraint.minHeightCm;
                      } else if (applianceConstraint.maxHeightCm !== undefined && activeCabinet.height > applianceConstraint.maxHeightCm) {
                        patch.height = applianceConstraint.maxHeightCm;
                      }
                      if (applianceConstraint.fixedDepthCm !== undefined) patch.depth = applianceConstraint.fixedDepthCm;
                      updateCabinet(activeCabinet.id, patch);
                    }}
                    className="shrink-0 font-bold text-orange-600 hover:underline cursor-pointer"
                  >
                    Restaurar
                  </button>
                )}
              </div>
            )}
                </>
              );
            })()}
          </div>

          {/* CONFIGURACIÓN INFERIOR TORRE HORNO + MICRO */}
          {activeCabinet.variant === 'tall_oven_micro' && (
            <div className={`p-3 rounded-xl border flex flex-col gap-2 ${
              isLight ? 'bg-orange-50/70 border-orange-200' : 'bg-orange-500/10 border-orange-500/20'
            }`}>
              <div className="flex items-center justify-between">
                <span className={`text-[11px] font-bold uppercase tracking-wider ${
                  isLight ? 'text-orange-950' : 'text-orange-200'
                }`}>
                  Configuración Inferior (Bajo Horno)
                </span>
                <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                  isLight ? 'bg-orange-100 text-orange-800' : 'bg-orange-500/20 text-orange-300'
                }`}>
                  NPT 70-75cm
                </span>
              </div>
              <p className={`text-[11px] leading-tight ${isLight ? 'text-slate-600' : 'text-zinc-400'}`}>
                Selecciona la distribución bajo la base del horno:
              </p>
              <div className={`grid grid-cols-2 gap-1.5 p-1 rounded-lg border ${
                isLight ? 'bg-white border-orange-200' : 'bg-[#1c1c1f] border-white/5'
              }`}>
                <button
                  type="button"
                  onClick={() => updateCabinet(activeCabinet.id, { towerLowerType: 'door' })}
                  className={`py-2 px-3 rounded-md text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                    (!activeCabinet.towerLowerType || activeCabinet.towerLowerType === 'door')
                      ? 'bg-orange-600 text-white shadow-sm'
                      : (isLight ? 'text-slate-600 hover:bg-slate-100' : 'text-zinc-400 hover:bg-white/5')
                  }`}
                >
                  🚪 1 Puerta
                </button>
                <button
                  type="button"
                  onClick={() => updateCabinet(activeCabinet.id, { towerLowerType: 'drawers' })}
                  className={`py-2 px-3 rounded-md text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                    activeCabinet.towerLowerType === 'drawers'
                      ? 'bg-orange-600 text-white shadow-sm'
                      : (isLight ? 'text-slate-600 hover:bg-slate-100' : 'text-zinc-400 hover:bg-white/5')
                  }`}
                >
                  🗄️ 2 Gavetas
                </button>
              </div>

              {/* VENTILACIÓN TRASERA TÉCNICA (CHIMENEA 50MM, SIN REJILLA) */}
              <div className={`pt-2 mt-1 border-t flex flex-col gap-1.5 ${
                isLight ? 'border-orange-200/80' : 'border-orange-500/20'
              }`}>
                <div className="flex items-center justify-between">
                  <span className={`text-[11px] font-bold uppercase tracking-wider ${
                    isLight ? 'text-orange-950' : 'text-orange-200'
                  }`}>
                    Ventilación Trasera
                  </span>
                  <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                    activeCabinet.towerRearVentilation
                      ? (isLight ? 'bg-emerald-100 text-emerald-800' : 'bg-emerald-500/20 text-emerald-300')
                      : (isLight ? 'bg-slate-200/80 text-slate-600' : 'bg-white/10 text-zinc-400')
                  }`}>
                    {activeCabinet.towerRearVentilation ? 'Chimenea 50 mm' : 'Estándar'}
                  </span>
                </div>
                <p className={`text-[11px] leading-tight ${isLight ? 'text-slate-600' : 'text-zinc-400'}`}>
                  Deja el tramo trasero de hornos abierto con retranqueo de 50 mm en divisores (sin rejilla frontal).
                </p>
                <div className={`grid grid-cols-2 gap-1.5 p-1 rounded-lg border ${
                  isLight ? 'bg-white border-orange-200' : 'bg-[#1c1c1f] border-white/5'
                }`}>
                  <button
                    type="button"
                    onClick={() => updateCabinet(activeCabinet.id, { towerRearVentilation: false })}
                    className={`py-2 px-3 rounded-md text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                      !activeCabinet.towerRearVentilation
                        ? 'bg-orange-600 text-white shadow-sm'
                        : (isLight ? 'text-slate-600 hover:bg-slate-100' : 'text-zinc-400 hover:bg-white/5')
                    }`}
                  >
                    Estándar
                  </button>
                  <button
                    type="button"
                    onClick={() => updateCabinet(activeCabinet.id, { towerRearVentilation: true })}
                    className={`py-2 px-3 rounded-md text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                      activeCabinet.towerRearVentilation
                        ? 'bg-orange-600 text-white shadow-sm'
                        : (isLight ? 'text-slate-600 hover:bg-slate-100' : 'text-zinc-400 hover:bg-white/5')
                    }`}
                  >
                    Vent. Trasera
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* INFO ESPECÍFICA CAMPANA INTEGRADA NEW FLOW 60 */}
          {activeCabinet.variant === 'wall_hood_new_flow' && (
            <div className={`p-2.5 rounded-xl border text-xs ${isLight ? 'bg-sky-50 border-sky-200 text-sky-950' : 'bg-sky-950/20 border-sky-500/30 text-sky-200'}`}>
              <div className="font-bold mb-1 flex items-center justify-between">
                <span>Campana Kubli Neu Flow 60 (SAP: 14641):</span>
                <span className="text-sky-500 font-extrabold">{activeCabinet.width} × {activeCabinet.depth} cm</span>
              </div>
              <div className="text-[11px] opacity-90 leading-relaxed space-y-1">
                <div>• <strong>Ancho normativo:</strong> 60 cm (Cuerpo campana 59.8 cm, encastre interior 55 cm).</div>
                <div>• <strong>Fondo recomendado:</strong> 32 - 38 cm (Campana 30 cm cerrada / 49.3 cm extendida).</div>
                <div>• <strong>Alto recomendado:</strong> 60 - 90 cm (Campana 17.6 cm + 2 puertas superiores).</div>
                <div className="pt-1 border-t border-sky-200/50 dark:border-sky-700/50">
                  • <strong>Distancia a Encimera:</strong> Gas 65 - 75 cm | Eléctrica/Inducción 60 - 70 cm.
                </div>
              </div>
            </div>
          )}

          {/* INFO ESPECÍFICA TORRE TERMINAL REPISAS */}
          {activeCabinet.variant === 'tall_terminal_shelves' && (
            <div className={`p-2.5 rounded-xl border text-xs ${isLight ? 'bg-amber-50 border-amber-200 text-amber-950' : 'bg-amber-950/20 border-amber-500/30 text-amber-200'}`}>
              <div className="font-bold mb-1 flex items-center justify-between">
                <span>Torre Terminal Repisas Abiertas:</span>
                <span className="text-amber-500 font-extrabold">{activeCabinet.width} × {activeCabinet.depth} cm</span>
              </div>
              <div className="text-[11px] opacity-90 leading-relaxed">
                • <strong>Ancho:</strong> 40 - 120 cm (ensánchalo para cubrir y tapar el saliente del muro posterior).<br/>
                • <strong>Profundidad:</strong> 15 - 50 cm (fondo útil de las repisas a la vista).<br/>
                • Se adosa magnéticamente a 0 mm al lateral de cualquier despensa.
              </div>
            </div>
          )}

          {/* INFO ESPECÍFICA ESPECIERO */}
          {activeCabinet.variant === 'spice_rack' && (
            <div className={`p-2.5 rounded-xl border text-xs ${isLight ? 'bg-orange-50 border-orange-200 text-orange-950' : 'bg-orange-950/20 border-orange-500/30 text-orange-200'}`}>
              <div className="font-bold mb-1 flex items-center justify-between">
                <span>Especiero Extraíble:</span>
                <span className="text-orange-500 font-extrabold">{activeCabinet.width} cm</span>
              </div>
              <div className="text-[11px] opacity-90 leading-relaxed">
                • Rango normativo: <span className="font-mono font-bold">15 - 30 cm</span><br/>
                • Guías telescópicas laterales + carro melamina 2 niveles
              </div>
            </div>
          )}

          {/* INFO ESPECÍFICA BOTILLERO O ESQUINERO */}
          {activeCabinet.variant?.includes('wine_rack') && (() => {
            const innerW = activeCabinet.width - 3.6;
            const cols = Math.min(5, Math.max(1, Math.floor((innerW + 1.8) / (10.5 + 1.8))));
            const colW = (innerW - (cols - 1) * 1.8) / cols;
            return (
              <div className={`p-2.5 rounded-xl border text-xs ${isLight ? 'bg-orange-50 border-orange-200 text-orange-950' : 'bg-orange-950/20 border-orange-500/30 text-orange-200'}`}>
                <div className="font-bold mb-1 flex items-center justify-between">
                  <span>Distribución Botellero:</span>
                  <span className="text-orange-500 font-extrabold">{cols} {cols === 1 ? 'Corrida' : 'Corridas'}</span>
                </div>
                <div className="text-[11px] opacity-90 leading-relaxed">
                  • Ancho libre por celda: <span className="font-mono font-bold">{colW.toFixed(1)} cm</span><br/>
                  • Fondo útil: <span className="font-mono font-bold">32.0 cm</span>
                </div>
              </div>
            );
          })()}
        </AccordionSection>
        
        {/* ACORDEÓN 2: APERTURA INDIVIDUAL DE PUERTAS Y CAJONES */}
        {hasInteractiveElements && (
          <AccordionSection
            id="mechanisms"
            title="Apertura de Puertas / Cajones"
            icon={DoorOpen}
            badge={
              <span className={`text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded ${
                anyElementOpen
                  ? (isLight ? 'bg-emerald-100 text-emerald-700' : 'bg-emerald-500/20 text-emerald-400')
                  : (isLight ? 'bg-slate-100 text-slate-600' : 'bg-zinc-800 text-zinc-400')
              }`}>
                {anyElementOpen ? 'Abierto' : 'Cerrado'}
              </span>
            }
            isOpen={openSections.mechanisms}
            onToggle={() => toggleSection('mechanisms')}
            isLight={isLight}
          >

            {swingDoors.length === 1 && (() => {
              const singleDoor = swingDoors[0];
              const isKidneyHingeLocked =
                singleDoor.id === 'door-0' && hasBlindCornerKidneyAccessory(activeCabinet);
              const lockedHingeSide = isKidneyHingeLocked
                ? getRequiredBlindCornerDoorHingeSide(activeCabinet.variant)
                : undefined;
              const currentSide =
                lockedHingeSide ??
                activeCabinet.doorHingeSides?.[singleDoor.id] ??
                activeCabinet.hingeSide;
              return (
                <div className={`mb-3 rounded-xl border p-3 ${
                  isLight
                    ? 'border-slate-200 bg-slate-50'
                    : 'border-white/10 bg-black/30'
                }`}>
                  <p className="mb-1 text-xs font-semibold">
                    Sentido de apertura de la puerta
                  </p>

                  <p className={`mb-3 text-[11px] ${
                    isLight ? 'text-slate-500' : 'text-zinc-400'
                  }`}>
                    {isKidneyHingeLocked
                      ? 'Fijado automáticamente hacia el lado ciego para despejar la extracción del Riñón Starax sin colisión.'
                      : 'Selecciona dónde se instalarán las bisagras.'}
                  </p>

                  <div className="grid grid-cols-2 gap-2">
                    {(['left', 'right'] as const).map(side => {
                      const isDisabledSide = isKidneyHingeLocked && side !== lockedHingeSide;
                      return (
                        <button
                          key={side}
                          type="button"
                          disabled={isDisabledSide}
                          aria-pressed={currentSide === side}
                          title={
                            isDisabledSide
                              ? 'Incompatible con Riñón Extraíble Starax: colisionaría con las bandejas al extraerlas.'
                              : undefined
                          }
                          onClick={() => {
                            if (isDisabledSide) return;
                            updateCabinet(
                              activeCabinet.id,
                              {
                                hingeSide: side,
                                doorHingeSides: {
                                  ...(activeCabinet.doorHingeSides || {}),
                                  [singleDoor.id]: side,
                                },
                              }
                            );
                          }}
                          className={`rounded-lg border p-2 text-xs font-medium transition-colors ${
                            isDisabledSide
                              ? isLight
                                ? 'border-slate-200 bg-slate-100 text-slate-400 cursor-not-allowed opacity-60'
                                : 'border-white/10 bg-zinc-900 text-zinc-600 cursor-not-allowed opacity-60'
                              : currentSide === side
                                ? 'border-emerald-500 bg-emerald-600 text-white'
                                : isLight
                                  ? 'border-slate-300 bg-white text-slate-700'
                                  : 'border-white/20 bg-zinc-800 text-zinc-200'
                          }`}
                        >
                          {side === 'left'
                            ? 'Bisagras izquierda'
                            : 'Bisagras derecha'}
                        </button>
                      );
                    })}
                  </div>

                  <p className={`mt-2 text-[11px] ${
                    isLight ? 'text-slate-500' : 'text-zinc-400'
                  }`}>
                    {isKidneyHingeLocked
                      ? `Bisagras bloqueadas a la ${lockedHingeSide === 'right' ? 'derecha' : 'izquierda'} (lado ciego · apertura ≥ 90°).`
                      : currentSide
                        ? 'Apertura configurada para este gabinete.'
                        : 'Orientación aún no confirmada para CNC.'}
                  </p>

                  {currentSide && !isKidneyHingeLocked && (
                    <button
                      type="button"
                      onClick={() => {
                        const newSides = { ...(activeCabinet.doorHingeSides || {}) };
                        delete newSides[singleDoor.id];
                        updateCabinet(
                          activeCabinet.id,
                          {
                            hingeSide: undefined,
                            doorHingeSides: newSides,
                          }
                        );
                      }}
                      className="mt-2 text-[11px] text-emerald-500 hover:underline"
                    >
                      Quitar confirmación
                    </button>
                  )}
                </div>
              );
            })()}

            {swingDoors.length > 1 && !isSideBySideDoors && (
              <div className={`mb-3 rounded-xl border p-3 ${
                isLight
                  ? 'border-slate-200 bg-slate-50'
                  : 'border-white/10 bg-black/30'
              }`}>
                <p className="mb-1 text-xs font-semibold">
                  Sentido de apertura de las puertas
                </p>

                <p className={`mb-3 text-[11px] ${
                  isLight ? 'text-slate-500' : 'text-zinc-400'
                }`}>
                  Selecciona dónde se instalarán las bisagras para cada puerta.
                </p>

                <div className="flex flex-col gap-2.5">
                  {swingDoors.map(door => {
                    const currentSide = activeCabinet.doorHingeSides?.[door.id];
                    return (
                      <div
                        key={`swing-door-${door.id}`}
                        className={`rounded-lg border p-2.5 transition-colors ${
                          isLight
                            ? 'border-slate-200 bg-white'
                            : 'border-white/5 bg-zinc-900/60'
                        }`}
                      >
                        <div className="mb-2 flex items-center justify-between">
                          <span className="text-xs font-semibold">
                            {door.label}
                          </span>
                          {currentSide && (
                            <button
                              type="button"
                              onClick={() => {
                                const newSides = { ...(activeCabinet.doorHingeSides || {}) };
                                delete newSides[door.id];
                                updateCabinet(activeCabinet.id, { doorHingeSides: newSides });
                              }}
                              className="text-[10px] text-emerald-500 hover:underline"
                            >
                              Quitar confirmación
                            </button>
                          )}
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          {(['left', 'right'] as const).map(side => (
                            <button
                              key={side}
                              type="button"
                              aria-pressed={currentSide === side}
                              onClick={() => updateCabinet(activeCabinet.id, {
                                doorHingeSides: {
                                  ...(activeCabinet.doorHingeSides || {}),
                                  [door.id]: side,
                                },
                              })}
                              className={`rounded-lg border p-1.5 text-xs font-medium transition-colors ${
                                currentSide === side
                                  ? 'border-emerald-500 bg-emerald-600 text-white'
                                  : isLight
                                    ? 'border-slate-300 bg-slate-50 text-slate-700 hover:bg-slate-100'
                                    : 'border-white/20 bg-zinc-800 text-zinc-200 hover:bg-zinc-700'
                              }`}
                            >
                              {side === 'left' ? 'Bisagras izquierda' : 'Bisagras derecha'}
                            </button>
                          ))}
                        </div>

                        <p className={`mt-1.5 text-[10px] ${
                          isLight ? 'text-slate-500' : 'text-zinc-400'
                        }`}>
                          {currentSide
                            ? `Confirmada con bisagras a la ${currentSide === 'left' ? 'izquierda' : 'derecha'}.`
                            : 'Orientación aún no confirmada para CNC.'}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="flex items-center justify-between">
              <span className={`text-[10px] uppercase font-bold tracking-wider ${isLight ? 'text-slate-600' : 'text-zinc-400'}`}>
                Control Global
              </span>
              <button
                type="button"
                onClick={toggleAllOpen}
                className={`text-[10px] uppercase font-bold tracking-wider px-2 py-1 rounded transition-colors flex items-center gap-1 cursor-pointer ${
                  isLight
                    ? 'bg-orange-100 hover:bg-orange-200 text-orange-700 border border-orange-200'
                    : 'bg-white/5 hover:bg-orange-500/20 text-orange-400'
                }`}
                title={anyElementOpen ? "Cerrar todo el módulo" : "Abrir todo el módulo"}
              >
                {anyElementOpen ? <DoorClosed size={12} /> : <DoorOpen size={12} />}
                {anyElementOpen ? 'Cerrar Todo' : 'Abrir Todo'}
              </button>
            </div>

            <div className="flex flex-col gap-1 mt-1">
              {interactiveElements.map((el) => {
                const open = isElementOpen(el.id);
                return (
                  <div
                    key={`open-${el.id}`}
                    onClick={() => toggleElementOpen(el.id)}
                    className={`flex items-center justify-between px-3 py-2 rounded-lg transition-colors cursor-pointer group ${
                      isLight
                        ? 'bg-slate-50 hover:bg-slate-100 border border-slate-200'
                        : 'bg-[#242428] hover:bg-[#2c2c31]'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span className={`text-xs font-semibold ${
                        isLight ? 'text-slate-800 group-hover:text-black' : 'text-zinc-200 group-hover:text-white'
                      }`}>
                        {el.label}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded transition-all ${
                        open 
                          ? isLight
                            ? 'bg-emerald-100 text-emerald-700 border border-emerald-300'
                            : 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 shadow-[0_0_8px_rgba(16,185,129,0.2)]'
                          : isLight
                            ? 'bg-slate-200 text-slate-600 border border-slate-300'
                            : 'bg-zinc-800 text-zinc-400 border border-white/5'
                      }`}>
                        {open ? 'Abierto' : 'Cerrado'}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </AccordionSection>
        )}

        {/* ACORDEÓN 3: VETA (GRANO) POR PIEZA */}
        {!isDecoration && grainInteractiveElements.length > 0 && (
          <AccordionSection
            id="grain"
            title="Orientación de Veta (Grano)"
            icon={ArrowUpDown}
            badge={
              <span className="font-mono text-orange-500 font-bold text-[10px]">
                {grainInteractiveElements.length} {grainInteractiveElements.length === 1 ? 'Pieza' : 'Piezas'}
              </span>
            }
            isOpen={openSections.grain}
            onToggle={() => toggleSection('grain')}
            isLight={isLight}
          >
            <div className="flex flex-col gap-1">
              {grainInteractiveElements.map((el) => {
                const grain = getGrain(el.id);
                return (
                  <div 
                    key={`grain-${el.id}`}
                    onClick={() => toggleGrain(el.id)}
                    className={`flex items-center justify-between px-3 py-2 rounded-lg transition-colors cursor-pointer group ${
                      isLight
                        ? 'bg-slate-50 hover:bg-slate-100 border border-slate-200'
                        : 'bg-[#242428] hover:bg-[#2c2c31]'
                    }`}
                  >
                    <span className={`text-xs font-semibold ${
                      isLight ? 'text-slate-800 group-hover:text-black' : 'text-zinc-200 group-hover:text-white'
                    }`}>{el.label}</span>
                    <span className={`${isLight ? 'text-orange-600' : 'text-orange-500'} font-bold text-xs tracking-wider flex items-center gap-1.5`}>
                      {grain === 'horizontal' ? (
                        <><ArrowLeftRight size={13} strokeWidth={2.5} /> HORIZ</>
                      ) : (
                        <><ArrowUpDown size={13} strokeWidth={2.5} /> VERT</>
                      )}
                    </span>
                  </div>
                );
              })}
            </div>
          </AccordionSection>
        )}

        {/* ACORDEÓN 4: REPISAS INTERIORES (MÓDULOS CON PUERTA - EXCLUYE CLÓSETS) */}
        {isCabinetWithDoors(activeCabinet) && activeCabinet.type !== 'closet' && !activeCabinet.variant?.startsWith('closet_') && (
          <AccordionSection
            id="shelves"
            title="Repisas Interiores"
            icon={Layers}
            badge={
              <span className="font-mono text-orange-500 font-bold text-[10px]">
                {activeCabinet.shelvesCount !== undefined
                  ? `${activeCabinet.shelvesCount} repisas`
                  : `${getDefaultShelvesCount(activeCabinet)} std`}
              </span>
            }
            isOpen={openSections.shelves}
            onToggle={() => toggleSection('shelves')}
            isLight={isLight}
          >
            {(() => {
          const isSplit = isCabinetWithSplitDoors(activeCabinet);

          if (isSplit) {
            const splitCounts = getSplitCabinetShelvesCounts(activeCabinet);
            const isLower = selectedDoorSection === 'lower';
            const defaultLower = 1;
            let defaultUpper = 3;
            let maxUpper = 6;
            let upperLabel = '(sobre 70cm)';

            if (activeCabinet.variant === 'tall_oven_vent' || activeCabinet.variant === 'tall_oven_micro') {
              defaultUpper = 1;
              maxUpper = 3;
              upperLabel = '(sobre hornos)';
            } else if (activeCabinet.variant === 'tall_microwave_niche') {
              defaultUpper = 2;
              maxUpper = 5;
              upperLabel = '(sobre nicho)';
            }

            const defaultSectionCount = isLower ? defaultLower : defaultUpper;
            const maxSectionCount = isLower ? 4 : maxUpper;
            const currentSectionCount = isLower ? splitCounts.lower : splitCounts.upper;
            const isCustom = isLower
              ? activeCabinet.shelvesCountLower !== undefined
              : activeCabinet.shelvesCountUpper !== undefined;
            const hasAnyCustom =
              activeCabinet.shelvesCountLower !== undefined ||
              activeCabinet.shelvesCountUpper !== undefined ||
              activeCabinet.shelvesCount !== undefined;

            return (
              <div className={`flex flex-col gap-2 p-2.5 rounded-xl border ${
                isLight ? 'bg-white border-slate-200 shadow-sm' : 'bg-[#1c1c1f] border-white/5'
              }`}>
                <div className="flex items-center justify-between px-1">
                  <div className={`text-[10px] uppercase font-bold tracking-widest flex items-center gap-1.5 ${
                    isLight ? 'text-slate-600' : 'text-zinc-400'
                  }`}>
                    <Layers size={13} className={isLight ? "text-orange-600" : "text-orange-400"} />
                    <span>
                      {activeCabinet.variant === 'tall_split_2_doors' ? 'Repisas Despensa Dividida' : 'Repisas Módulo 2 Puertas'}
                    </span>
                  </div>
                  <span className={`text-[9px] font-semibold px-1.5 py-0.5 rounded ${
                    isLight ? 'bg-orange-100 text-orange-700' : 'bg-orange-500/10 text-orange-400'
                  }`}>
                    Anti-Colisión
                  </span>
                </div>

                {/* SELECTOR DE PUERTA SUPERIOR / INFERIOR */}
                <div className={`grid grid-cols-2 gap-1 p-1 rounded-lg border ${
                  isLight ? 'bg-slate-200/70 border-slate-300' : 'bg-[#242428] border-white/5'
                }`}>
                  <button
                    type="button"
                    onClick={() => setSelectedDoorSection('lower')}
                    className={`py-1.5 px-2 rounded-md text-[11px] font-bold transition-all flex flex-col items-center justify-center cursor-pointer ${
                      isLower
                        ? isLight
                          ? 'bg-white text-orange-600 shadow-sm'
                          : 'bg-orange-500 text-black shadow-md'
                        : isLight
                          ? 'text-slate-600 hover:text-slate-900'
                          : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    <span>Puerta 1 (Inferior)</span>
                    <span className="text-[9px] font-medium opacity-85">
                      {splitCounts.lower} repisa{splitCounts.lower !== 1 ? 's' : ''} (0-70cm)
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setSelectedDoorSection('upper')}
                    className={`py-1.5 px-2 rounded-md text-[11px] font-bold transition-all flex flex-col items-center justify-center cursor-pointer ${
                      !isLower
                        ? isLight
                          ? 'bg-white text-orange-600 shadow-sm'
                          : 'bg-orange-500 text-black shadow-md'
                        : isLight
                          ? 'text-slate-600 hover:text-slate-900'
                          : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    <span>Puerta 2 (Superior)</span>
                    <span className="text-[9px] font-medium opacity-85">
                      {splitCounts.upper} repisa{splitCounts.upper !== 1 ? 's' : ''} {upperLabel}
                    </span>
                  </button>
                </div>

                {/* CONTROL DE CANTIDAD PARA LA SECCIÓN SELECCIONADA */}
                <div className={`flex items-center justify-between px-3 py-2 rounded-lg border ${
                  isLight ? 'bg-slate-50 border-slate-200 shadow-sm' : 'bg-[#242428] border-white/5'
                }`}>
                  <div className="flex flex-col">
                    <span className={`text-xs font-semibold ${isLight ? 'text-slate-800' : 'text-zinc-200'}`}>
                      {isLower ? 'Puerta 1: Sección Inferior' : 'Puerta 2: Sección Superior'}
                    </span>
                    <span className={`text-[9px] ${isLight ? 'text-slate-500' : 'text-zinc-400'}`}>
                      {currentSectionCount} repisa{currentSectionCount !== 1 ? 's' : ''}{' '}
                      {!isCustom ? `(Estándar: ${defaultSectionCount})` : '(Personalizado)'}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={currentSectionCount <= 0}
                      onClick={(e) => {
                        e.stopPropagation();
                        const next = Math.max(0, currentSectionCount - 1);
                        if (isLower) {
                          updateCabinet(activeCabinet.id, { shelvesCountLower: next });
                        } else {
                          updateCabinet(activeCabinet.id, { shelvesCountUpper: next });
                        }
                      }}
                      className={`w-7 h-7 rounded-lg flex items-center justify-center font-bold text-sm transition-colors cursor-pointer ${
                        currentSectionCount <= 0
                          ? isLight ? 'bg-slate-100 text-slate-300' : 'bg-white/5 text-zinc-600'
                          : isLight
                            ? 'bg-slate-200 hover:bg-slate-300 text-slate-700'
                            : 'bg-zinc-700 hover:bg-zinc-600 text-white'
                      }`}
                      title="Disminuir repisas"
                    >
                      -
                    </button>

                    <div className={`w-8 text-center font-mono font-bold text-xs ${
                      isLight ? 'text-slate-900' : 'text-white'
                    }`}>
                      {currentSectionCount}
                    </div>

                    <button
                      type="button"
                      disabled={currentSectionCount >= maxSectionCount}
                      onClick={(e) => {
                        e.stopPropagation();
                        const next = Math.min(maxSectionCount, currentSectionCount + 1);
                        if (isLower) {
                          updateCabinet(activeCabinet.id, { shelvesCountLower: next });
                        } else {
                          updateCabinet(activeCabinet.id, { shelvesCountUpper: next });
                        }
                      }}
                      className={`w-7 h-7 rounded-lg flex items-center justify-center font-bold text-sm transition-colors cursor-pointer ${
                        currentSectionCount >= maxSectionCount
                          ? isLight ? 'bg-slate-100 text-slate-300' : 'bg-white/5 text-zinc-600'
                          : isLight
                            ? 'bg-orange-500 hover:bg-orange-600 text-white'
                            : 'bg-orange-500 hover:bg-orange-600 text-black'
                      }`}
                      title="Agregar repisas"
                    >
                      +
                    </button>
                  </div>
                </div>

                {hasAnyCustom && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      updateCabinet(activeCabinet.id, {
                        shelvesCount: undefined,
                        shelvesCountLower: undefined,
                        shelvesCountUpper: undefined,
                      });
                    }}
                    className={`text-[9px] text-right font-medium hover:underline cursor-pointer px-1 ${
                      isLight ? 'text-slate-500 hover:text-orange-600' : 'text-zinc-400 hover:text-orange-400'
                    }`}
                  >
                    Restablecer ambas puertas a estándar ({defaultLower} inf + {defaultUpper} sup)
                  </button>
                )}
              </div>
            );
          }

          const defaultShelves = getDefaultShelvesCount(activeCabinet);
          const currentShelvesCount = activeCabinet.shelvesCount !== undefined ? activeCabinet.shelvesCount : defaultShelves;
          return (
            <div className={`flex flex-col gap-2 p-2.5 rounded-xl border ${
              isLight ? 'bg-white border-slate-200 shadow-sm' : 'bg-[#1c1c1f] border-white/5'
            }`}>
              <div className="flex items-center justify-between px-1">
                <div className={`text-[10px] uppercase font-bold tracking-widest flex items-center gap-1.5 ${
                  isLight ? 'text-slate-600' : 'text-zinc-400'
                }`}>
                  <Layers size={13} className={isLight ? "text-orange-600" : "text-orange-400"} />
                  <span>Repisas Interiores</span>
                </div>
                <span className={`text-[9px] font-semibold px-1.5 py-0.5 rounded ${
                  isLight ? 'bg-orange-100 text-orange-700' : 'bg-orange-500/10 text-orange-400'
                }`}>
                  Anti-Colisión
                </span>
              </div>

              <div className={`flex items-center justify-between px-3 py-2 rounded-lg border ${
                isLight ? 'bg-slate-50 border-slate-200 shadow-sm' : 'bg-[#242428] border-white/5'
              }`}>
                <div className="flex flex-col">
                  <span className={`text-xs font-semibold ${isLight ? 'text-slate-800' : 'text-zinc-200'}`}>
                    Cantidad de Repisas
                  </span>
                  <span className={`text-[9px] ${isLight ? 'text-slate-500' : 'text-zinc-400'}`}>
                    {currentShelvesCount} repisa{currentShelvesCount !== 1 ? 's' : ''} {currentShelvesCount === defaultShelves ? '(Estándar)' : '(Personalizado)'}
                  </span>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={currentShelvesCount <= 0}
                    onClick={(e) => {
                      e.stopPropagation();
                      const next = Math.max(0, currentShelvesCount - 1);
                      updateCabinet(activeCabinet.id, { shelvesCount: next });
                    }}
                    className={`w-7 h-7 rounded-lg flex items-center justify-center font-bold text-sm transition-colors cursor-pointer ${
                      currentShelvesCount <= 0
                        ? isLight ? 'bg-slate-100 text-slate-300' : 'bg-white/5 text-zinc-600'
                        : isLight
                          ? 'bg-slate-200 hover:bg-slate-300 text-slate-700'
                          : 'bg-zinc-700 hover:bg-zinc-600 text-white'
                    }`}
                    title="Disminuir repisas"
                  >
                    -
                  </button>

                  <div className={`w-8 text-center font-mono font-bold text-xs ${
                    isLight ? 'text-slate-900' : 'text-white'
                  }`}>
                    {currentShelvesCount}
                  </div>

                  <button
                    type="button"
                    disabled={currentShelvesCount >= 8}
                    onClick={(e) => {
                      e.stopPropagation();
                      const next = Math.min(8, currentShelvesCount + 1);
                      updateCabinet(activeCabinet.id, { shelvesCount: next });
                    }}
                    className={`w-7 h-7 rounded-lg flex items-center justify-center font-bold text-sm transition-colors cursor-pointer ${
                      currentShelvesCount >= 8
                        ? isLight ? 'bg-slate-100 text-slate-300' : 'bg-white/5 text-zinc-600'
                        : isLight
                          ? 'bg-orange-500 hover:bg-orange-600 text-white'
                          : 'bg-orange-500 hover:bg-orange-600 text-black'
                    }`}
                    title="Agregar repisas"
                  >
                    +
                  </button>
                </div>
              </div>

              {activeCabinet.shelvesCount !== undefined && activeCabinet.shelvesCount !== defaultShelves && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    updateCabinet(activeCabinet.id, { shelvesCount: undefined });
                  }}
                  className={`text-[9px] text-right font-medium hover:underline cursor-pointer px-1 ${
                    isLight ? 'text-slate-500 hover:text-orange-600' : 'text-zinc-400 hover:text-orange-400'
                  }`}
                >
                  Restablecer a estándar ({defaultShelves})
                </button>
              )}
            </div>
          );
        })()}
          </AccordionSection>
        )}

        {/* ACORDEÓN 4B: ACCESORIOS INTERIORES DEL MÓDULO (ESCALABLE POR TIPO DE GABINETE) */}
        {!isDecoration && compatibleAccessories.length > 0 && (
          <AccordionSection
            id="accessories"
            title="Accesorios"
            icon={PackagePlus}
            badge={
              activeCompatibleAccessoriesCount > 0 ? (
                <span className={`font-mono font-bold text-[10px] px-1.5 py-0.5 rounded ${
                  isLight ? 'bg-emerald-100 text-emerald-700' : 'bg-emerald-500/20 text-emerald-400'
                }`}>
                  {activeCompatibleAccessoriesCount} activo{activeCompatibleAccessoriesCount > 1 ? 's' : ''}
                </span>
              ) : (
                <span className="font-mono text-orange-500 font-bold text-[10px]">
                  {compatibleAccessories.length} disp.
                </span>
              )
            }
            isOpen={openSections.accessories}
            onToggle={() => toggleSection('accessories')}
            isLight={isLight}
          >
            <div className="flex flex-col gap-2.5">
              <p className={`text-[10px] leading-snug ${isLight ? 'text-slate-600' : 'text-zinc-400'}`}>
                Selecciona los accesorios interiores compatibles con este mueble.
              </p>

              {compatibleAccessories.map((acc) => {
                const isInstalled = hasCabinetAccessory(activeCabinet, acc.id);
                const fit = validateAccessoryFitForCabinet(
                  acc,
                  activeCabinet,
                  globalStore.thickness || 1.8,
                  currentSocleHeightCm
                );
                const supplyMatch = adminSupplies.find(
                  (s) => s.id === acc.supplyId || s.code.toUpperCase() === acc.sku.toUpperCase()
                );
                const effectivePrice = supplyMatch ? getEffectiveSupplyPrice(supplyMatch) : acc.priceClp;
                const isAccOpen = acc.openElementKey ? isElementOpen(acc.openElementKey) : false;

                if (acc.compactCard) {
                  return (
                    <div
                      key={acc.id}
                      className={`flex flex-col gap-2 p-2.5 rounded-xl border transition-all ${
                        isInstalled
                          ? isLight
                            ? 'bg-emerald-50/70 border-emerald-300 shadow-xs'
                            : 'bg-emerald-500/10 border-emerald-500/40'
                          : isLight
                            ? 'bg-slate-50 border-slate-200'
                            : 'bg-[#1c1c1f] border-white/10'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className={`min-w-0 flex-1 text-xs font-bold leading-tight ${
                          isLight ? 'text-slate-900' : 'text-white'
                        }`}>
                          {acc.shortLabel}
                        </div>
                        <button
                          type="button"
                          onClick={() => handleToggleAccessory(acc)}
                          className={`px-2.5 py-1 rounded-lg text-[10px] font-bold uppercase tracking-wider transition-all cursor-pointer flex items-center gap-1 shrink-0 ${
                            isInstalled
                              ? 'bg-emerald-600 hover:bg-rose-600 text-white shadow-xs'
                              : 'bg-orange-500 hover:bg-orange-600 text-black shadow-xs'
                          }`}
                        >
                          {isInstalled ? (
                            <>
                              <Check size={11} strokeWidth={2.5} />
                              Instalado
                            </>
                          ) : (
                            <>
                              <PlusCircle size={11} />
                              Agregar
                            </>
                          )}
                        </button>
                      </div>

                      {isInstalled && acc.openElementKey && (
                        <button
                          type="button"
                          onClick={() => {
                            if (isBlindCornerKidneyAccessoryId(acc.id) && !isAccOpen && !isElementOpen('door-0')) {
                              setOpenElement(activeCabinet.id, 'door-0', true);
                            }
                            toggleElementOpen(acc.openElementKey!);
                          }}
                          className={`w-full py-1.5 px-2.5 rounded-lg text-[10px] font-bold uppercase tracking-wider transition-colors cursor-pointer flex items-center justify-center gap-1.5 border ${
                            isAccOpen
                              ? isLight
                                ? 'bg-slate-200 hover:bg-slate-300 text-slate-800 border-slate-300'
                                : 'bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border-white/10'
                              : isLight
                                ? 'bg-orange-100 hover:bg-orange-200 text-orange-800 border-orange-300'
                                : 'bg-orange-500/20 hover:bg-orange-500/30 text-orange-300 border-orange-500/40'
                          }`}
                        >
                          {isAccOpen ? <DoorClosed size={12} /> : <DoorOpen size={12} />}
                          {isAccOpen
                            ? (acc.openActionLabels?.close || 'Volver Rotonda a Posición')
                            : (acc.openActionLabels?.open || 'Rotar Rotonda 270° en 3D')}
                        </button>
                      )}
                    </div>
                  );
                }

                return (
                  <div
                    key={acc.id}
                    className={`flex flex-col gap-2 p-2.5 rounded-xl border transition-all ${
                      isInstalled
                        ? isLight
                          ? 'bg-emerald-50/70 border-emerald-300 shadow-xs'
                          : 'bg-emerald-500/10 border-emerald-500/40'
                        : isLight
                          ? 'bg-slate-50 border-slate-200'
                          : 'bg-[#1c1c1f] border-white/10'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap mb-0.5">
                          <span className={`text-[9px] font-mono font-bold uppercase px-1.5 py-0.5 rounded ${
                            isLight ? 'bg-orange-100 text-orange-700' : 'bg-orange-500/20 text-orange-300'
                          }`}>
                            {acc.supplier}
                          </span>
                          <span className={`text-[9px] font-mono font-semibold ${
                            isLight ? 'text-slate-500' : 'text-zinc-400'
                          }`}>
                            SKU: {acc.sku}
                          </span>
                        </div>
                        <div className={`text-xs font-bold leading-tight ${
                          isLight ? 'text-slate-900' : 'text-white'
                        }`}>
                          {acc.shortLabel}
                        </div>
                        <div className={`text-[10px] leading-snug mt-0.5 ${
                          isLight ? 'text-slate-500' : 'text-zinc-400'
                        }`}>
                          {acc.name}
                        </div>
                      </div>

                      <div className="flex flex-col items-end gap-1.5 shrink-0">
                        <span className={`font-mono text-xs font-extrabold ${
                          isLight ? 'text-slate-900' : 'text-orange-400'
                        }`}>
                          ${effectivePrice.toLocaleString('es-CL')}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleToggleAccessory(acc)}
                          className={`px-2.5 py-1 rounded-lg text-[10px] font-bold uppercase tracking-wider transition-all cursor-pointer flex items-center gap-1 ${
                            isInstalled
                              ? 'bg-emerald-600 hover:bg-rose-600 text-white shadow-xs'
                              : 'bg-orange-500 hover:bg-orange-600 text-black shadow-xs'
                          }`}
                        >
                          {isInstalled ? (
                            <>
                              <Check size={11} strokeWidth={2.5} />
                              Instalado
                            </>
                          ) : (
                            <>
                              <PlusCircle size={11} />
                              Agregar
                            </>
                          )}
                        </button>
                      </div>
                    </div>

                    <div className={`flex flex-wrap items-center gap-1.5 text-[9px] font-mono ${
                      isLight ? 'text-slate-600' : 'text-zinc-400'
                    }`}>
                      {acc.recommendedMinArmDepthMm !== undefined || acc.maxInnerHeightMm !== undefined ? (
                        <>
                          <span className={`px-1.5 py-0.5 rounded border ${
                            isLight ? 'bg-white border-slate-200' : 'bg-black/30 border-white/10'
                          }`}>
                            Módulo mín.: {acc.recommendedMinOuterWidthMm}×{acc.recommendedMinOuterDepthMm ?? acc.recommendedMinOuterWidthMm} mm · Brazo ≥ {acc.recommendedMinArmDepthMm ?? 500} mm
                          </span>
                          <span className={`px-1.5 py-0.5 rounded border ${
                            isLight ? 'bg-white border-slate-200' : 'bg-black/30 border-white/10'
                          }`}>
                            Alto int.: {acc.minInnerHeightMm}–{acc.maxInnerHeightMm} mm (actual {fit.innerHeightMm} mm)
                          </span>
                        </>
                      ) : (
                        <>
                          <span className={`px-1.5 py-0.5 rounded border ${
                            isLight ? 'bg-white border-slate-200' : 'bg-black/30 border-white/10'
                          }`}>
                            Mín. int.: {acc.minInnerWidthMm}×{acc.minInnerDepthMm}×{acc.minInnerHeightMm} mm
                          </span>
                          <span className={`px-1.5 py-0.5 rounded border ${
                            isLight ? 'bg-white border-slate-200' : 'bg-black/30 border-white/10'
                          }`}>
                            Actual: {fit.innerWidthMm}×{fit.innerDepthMm}×{fit.innerHeightMm} mm
                          </span>
                        </>
                      )}
                    </div>

                    {!fit.fits ? (
                      <div className={`flex items-start gap-1.5 p-2 rounded-lg border text-[10px] leading-snug ${
                        isLight
                          ? 'bg-amber-50 border-amber-300 text-amber-800'
                          : 'bg-amber-500/10 border-amber-500/30 text-amber-300'
                      }`}>
                        <AlertTriangle size={13} className="shrink-0 mt-0.5" />
                        <div className="flex flex-col gap-0.5">
                          <span className="font-bold">Medidas fuera de ficha técnica:</span>
                          {fit.issues.map((issue, idx) => (
                            <span key={idx}>• {issue}</span>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <div className={`text-[10px] flex items-center gap-1.5 ${
                        isLight ? 'text-emerald-700' : 'text-emerald-400'
                      }`}>
                        <Check size={12} className="shrink-0" />
                        <span>{acc.compatibleMessage || 'Dimensiones interiores compatibles para instalación en piso.'}</span>
                      </div>
                    )}

                    {isInstalled && (
                      <div className={`flex flex-col gap-1.5 pt-1.5 border-t ${
                        isLight ? 'border-emerald-200' : 'border-emerald-500/20'
                      }`}>
                        <div className={`text-[9.5px] leading-snug ${
                          isLight ? 'text-slate-600' : 'text-zinc-300'
                        }`}>
                          {acc.installedSummaryLines && acc.installedSummaryLines.length > 0 ? (
                            acc.installedSummaryLines.map((line, idx) => (
                              <React.Fragment key={idx}>
                                {idx > 0 && <br />}
                                • {line}
                              </React.Fragment>
                            ))
                          ) : (
                            <>
                              • Repisas interiores ajustadas a <strong>0</strong> (despeje H={acc.minInnerHeightMm} mm).<br />
                              • CNC Piso: 6 perforaciones guía {acc.cncFloorDrilling?.screwSpec || 'M4×25'} en lado opuesto a bisagras ({activeCabinet.hingeSide === 'right' ? 'izquierdo' : 'derecho'}).
                            </>
                          )}
                        </div>
                        {acc.openElementKey && (
                          <button
                            type="button"
                            onClick={() => toggleElementOpen(acc.openElementKey!)}
                            className={`w-full py-1.5 px-2.5 rounded-lg text-[10px] font-bold uppercase tracking-wider transition-colors cursor-pointer flex items-center justify-center gap-1.5 border ${
                              isAccOpen
                                ? isLight
                                  ? 'bg-slate-200 hover:bg-slate-300 text-slate-800 border-slate-300'
                                  : 'bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border-white/10'
                                : isLight
                                  ? 'bg-orange-100 hover:bg-orange-200 text-orange-800 border-orange-300'
                                  : 'bg-orange-500/20 hover:bg-orange-500/30 text-orange-300 border-orange-500/40'
                            }`}
                          >
                            {isAccOpen ? <DoorClosed size={12} /> : <DoorOpen size={12} />}
                            {isAccOpen
                              ? (acc.openActionLabels?.close || 'Retraer Basurero en 3D')
                              : (acc.openActionLabels?.open || 'Extraer Basurero en 3D')}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </AccordionSection>
        )}

        {/* ACORDEÓN ESPECIAL: CONFIGURACIÓN INTERIOR CLÓSET */}
        {(activeCabinet.type === 'closet' || activeCabinet.variant?.startsWith('closet_')) && (
          <AccordionSection
            id="closetConfig"
            title="Configuración de Clóset"
            icon={Box}
            badge={
              <span className="font-mono text-orange-500 font-bold text-[10px]">
                {activeCabinet.drawersCount ?? 0} caj.
              </span>
            }
            isOpen={openSections.closetConfig}
            onToggle={() => toggleSection('closetConfig')}
            isLight={isLight}
          >
            <div className={`flex flex-col gap-3 p-3 rounded-xl border ${
              isLight ? 'bg-white border-slate-200 shadow-sm' : 'bg-[#1c1c1f] border-white/5'
            }`}>
              {/* Repisas Regulables */}
              <div className="flex items-center justify-between">
                <div className="flex flex-col">
                  <span className={`text-xs font-semibold ${isLight ? 'text-slate-800' : 'text-zinc-200'}`}>Repisas Interiores</span>
                  <span className={`text-[10px] ${isLight ? 'text-slate-500' : 'text-zinc-400'}`}>Maletero + bandejas</span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => updateCabinet(activeCabinet.id, { shelvesCount: Math.max(0, (activeCabinet.shelvesCount ?? 2) - 1) })}
                    className={`w-7 h-7 rounded-lg flex items-center justify-center font-bold text-sm cursor-pointer ${
                      isLight ? 'bg-slate-200 hover:bg-slate-300 text-slate-800' : 'bg-white/10 hover:bg-white/20 text-white'
                    }`}
                  >
                    -
                  </button>
                  <span className={`font-mono font-bold text-xs w-6 text-center ${isLight ? 'text-slate-900' : 'text-white'}`}>
                    {activeCabinet.shelvesCount ?? 2}
                  </span>
                  <button
                    type="button"
                    onClick={() => updateCabinet(activeCabinet.id, { shelvesCount: Math.min(8, (activeCabinet.shelvesCount ?? 2) + 1) })}
                    className={`w-7 h-7 rounded-lg flex items-center justify-center font-bold text-sm cursor-pointer ${
                      isLight ? 'bg-orange-500 hover:bg-orange-600 text-white' : 'bg-orange-500 hover:bg-orange-600 text-black'
                    }`}
                  >
                    +
                  </button>
                </div>
              </div>

              {/* Cajones Telescópicos */}
              <div className="flex items-center justify-between pt-2 border-t border-white/10">
                <div className="flex flex-col">
                  <span className={`text-xs font-semibold ${isLight ? 'text-slate-800' : 'text-zinc-200'}`}>Cajonera Inferior</span>
                  <span className={`text-[10px] ${isLight ? 'text-slate-500' : 'text-zinc-400'}`}>Correderas telescópicas</span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => updateCabinet(activeCabinet.id, { drawersCount: Math.max(0, (activeCabinet.drawersCount ?? 0) - 1) })}
                    className={`w-7 h-7 rounded-lg flex items-center justify-center font-bold text-sm cursor-pointer ${
                      isLight ? 'bg-slate-200 hover:bg-slate-300 text-slate-800' : 'bg-white/10 hover:bg-white/20 text-white'
                    }`}
                  >
                    -
                  </button>
                  <span className={`font-mono font-bold text-xs w-6 text-center ${isLight ? 'text-slate-900' : 'text-white'}`}>
                    {activeCabinet.drawersCount ?? 0}
                  </span>
                  <button
                    type="button"
                    onClick={() => updateCabinet(activeCabinet.id, { drawersCount: Math.min(5, (activeCabinet.drawersCount ?? 0) + 1) })}
                    className={`w-7 h-7 rounded-lg flex items-center justify-center font-bold text-sm cursor-pointer ${
                      isLight ? 'bg-orange-500 hover:bg-orange-600 text-white' : 'bg-orange-500 hover:bg-orange-600 text-black'
                    }`}
                  >
                    +
                  </button>
                </div>
              </div>

              {/* Toggle Barra de Colgar */}
              <div className="flex items-center justify-between pt-2 border-t border-white/10">
                <span className={`text-xs font-semibold ${isLight ? 'text-slate-800' : 'text-zinc-200'}`}>Barra de Colgar Cromada</span>
                <button
                  type="button"
                  onClick={() => updateCabinet(activeCabinet.id, { hasHanger: !Boolean(activeCabinet.hasHanger !== false) })}
                  className={`px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    activeCabinet.hasHanger !== false
                      ? 'bg-orange-500 text-black shadow-xs font-extrabold'
                      : isLight
                        ? 'bg-slate-200 text-slate-700'
                        : 'bg-white/10 text-slate-400'
                  }`}
                >
                  {activeCabinet.hasHanger !== false ? 'Activa' : 'Sin Barra'}
                </button>
              </div>

              {/* Configuración de Zócalo Independiente del Clóset */}
              <div className="pt-3 border-t border-white/10 space-y-2">
                <div className="flex items-center justify-between">
                  <span className={`text-xs font-semibold ${isLight ? 'text-slate-800' : 'text-zinc-200'}`}>
                    Altura Zócalo Clóset
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => updateCabinet(activeCabinet.id, { closetSocleHeight: Math.max(5, (activeCabinet.closetSocleHeight ?? 7) - 1) })}
                      className={`w-7 h-7 rounded-lg flex items-center justify-center font-bold text-sm cursor-pointer ${
                        isLight ? 'bg-slate-200 hover:bg-slate-300 text-slate-800' : 'bg-white/10 hover:bg-white/20 text-white'
                      }`}
                    >
                      -
                    </button>
                    <span className={`font-mono font-bold text-xs w-10 text-center ${isLight ? 'text-slate-900' : 'text-white'}`}>
                      {activeCabinet.closetSocleHeight ?? 7} cm
                    </span>
                    <button
                      type="button"
                      onClick={() => updateCabinet(activeCabinet.id, { closetSocleHeight: Math.min(15, (activeCabinet.closetSocleHeight ?? 7) + 1) })}
                      className={`w-7 h-7 rounded-lg flex items-center justify-center font-bold text-sm cursor-pointer ${
                        isLight ? 'bg-orange-500 hover:bg-orange-600 text-white' : 'bg-orange-500 hover:bg-orange-600 text-black'
                      }`}
                    >
                      +
                    </button>
                  </div>
                </div>

                {/* Acabado del Zócalo del Clóset */}
                <div className="flex items-center justify-between">
                  <span className={`text-xs font-semibold ${isLight ? 'text-slate-800' : 'text-zinc-200'}`}>
                    Melamina del Zócalo
                  </span>
                  <div className="flex rounded-lg overflow-hidden border border-white/10 text-[11px] font-bold">
                    <button
                      type="button"
                      onClick={() => updateCabinet(activeCabinet.id, { closetSocleColorMode: 'structure' })}
                      className={`px-2 py-1 transition-all cursor-pointer ${
                        (activeCabinet.closetSocleColorMode ?? 'structure') === 'structure'
                          ? 'bg-orange-500 text-black'
                          : isLight ? 'bg-slate-100 text-slate-600' : 'bg-white/5 text-slate-400'
                      }`}
                      title="Misma melamina de los laterales y casco"
                    >
                      Laterales
                    </button>
                    <button
                      type="button"
                      onClick={() => updateCabinet(activeCabinet.id, { closetSocleColorMode: 'doors' })}
                      className={`px-2 py-1 transition-all cursor-pointer ${
                        activeCabinet.closetSocleColorMode === 'doors'
                          ? 'bg-orange-500 text-black'
                          : isLight ? 'bg-slate-100 text-slate-600' : 'bg-white/5 text-slate-400'
                      }`}
                      title="Misma melamina de las puertas / frentes"
                    >
                      Puertas
                    </button>
                  </div>
                </div>
                <p className={`text-[10px] leading-tight ${isLight ? 'text-slate-500' : 'text-zinc-400'}`}>
                  Laterales al piso y zócalo frontal de melamina (independiente de la cocina).
                </p>
              </div>
            </div>
          </AccordionSection>
        )}

        {/* ACORDEÓN 5: TIRADORES / MANILLAS INDEPENDIENTES DEL MÓDULO */}
        {!isDecoration && (
          <AccordionSection
            id="handles"
            title="Tirador del Módulo"
            icon={SlidersHorizontal}
            badge={
              <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded-full uppercase tracking-wider ${
                activeCabinet.handleConfig
                  ? isLight ? 'bg-orange-100 text-orange-700' : 'bg-orange-500/20 text-orange-400'
                  : isLight ? 'bg-slate-100 text-slate-500' : 'bg-white/5 text-zinc-400'
              }`}>
                {activeCabinet.handleConfig ? 'Personalizado' : 'Global'}
              </span>
            }
            isOpen={openSections.handles}
            onToggle={() => toggleSection('handles')}
            isLight={isLight}
          >
            <div className="flex items-center justify-between">
              <span className={`text-[10px] uppercase font-bold tracking-wider ${
                isLight ? 'text-slate-600' : 'text-zinc-400'
              }`}>
                Modo de Asignación
              </span>
              <span className={`text-[9px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wider ${
                activeCabinet.handleConfig
                  ? isLight ? 'bg-orange-100 text-orange-700 border border-orange-300' : 'bg-orange-500/20 text-orange-400 border border-orange-500/40'
                  : isLight ? 'bg-slate-100 text-slate-500 border border-slate-200' : 'bg-white/5 text-zinc-400 border border-white/10'
              }`}>
                {activeCabinet.handleConfig ? 'Personalizado' : 'Global (Heredado)'}
              </span>
            </div>

            {/* Selector de Modo: Heredar vs Personalizar */}
            <div className="grid grid-cols-2 gap-1.5 mt-0.5">
              <button
                type="button"
                onClick={() => updateCabinet(activeCabinet.id, { handleConfig: undefined })}
                className={`py-1.5 px-2 rounded-lg text-[10px] font-bold uppercase tracking-wider transition-all cursor-pointer ${
                  !activeCabinet.handleConfig
                    ? 'bg-orange-500 text-black shadow-sm font-extrabold'
                    : isLight
                      ? 'bg-slate-50 text-slate-700 border border-slate-200 hover:border-orange-500'
                      : 'bg-white/5 text-slate-300 border border-white/10 hover:border-orange-500/50'
                }`}
              >
                Heredar Global
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!activeCabinet.handleConfig) {
                    updateCabinet(activeCabinet.id, {
                      handleConfig: { ...globalHandleConfig }
                    });
                  }
                }}
                className={`py-1.5 px-2 rounded-lg text-[10px] font-bold uppercase tracking-wider transition-all cursor-pointer ${
                  activeCabinet.handleConfig
                    ? 'bg-orange-500 text-black shadow-sm font-extrabold'
                    : isLight
                      ? 'bg-slate-50 text-slate-700 border border-slate-200 hover:border-orange-500'
                      : 'bg-white/5 text-slate-300 border border-white/10 hover:border-orange-500/50'
                }`}
              >
                Personalizar
              </button>
            </div>

            {/* Aviso si sistema Gola activo en módulo base o isla */}
            {golaSystem !== 'none' && (activeCabinet.type === 'base' || activeCabinet.type === 'island') && (
              <div className={`p-2 rounded-lg border flex items-center justify-between gap-1.5 text-[10px] leading-tight ${
                isLight ? 'bg-amber-50 border-amber-200 text-amber-900' : 'bg-amber-950/30 border-amber-700/50 text-amber-300'
              }`}>
                <div className="flex items-start gap-1.5">
                  <ShieldAlert size={13} className="shrink-0 mt-0.5 text-amber-500" />
                  <span>Perfil Gola activo (los tiradores frontales quedan ocultos).</span>
                </div>
                <button
                  type="button"
                  onClick={() => setGolaSystem('none')}
                  className="px-2 py-0.5 bg-amber-500 hover:bg-amber-400 text-black font-bold rounded text-[9px] uppercase tracking-wider shrink-0 cursor-pointer shadow-xs"
                >
                  Quitar Gola
                </button>
              </div>
            )}

            {/* Panel de Configuración de Tirador cuando está Personalizado */}
            {activeCabinet.handleConfig && (() => {
              const currentHConfig = activeCabinet.handleConfig;
              const selectedModelItem = HANDLE_CATALOG.find((m) => m.id === currentHConfig.model) || HANDLE_CATALOG[0];

              const onSelectModel = (modelId: HandleModelId) => {
                const item = HANDLE_CATALOG.find((m) => m.id === modelId);
                if (!item) return;
                const newFinish = item.finishes.includes(currentHConfig.finish)
                  ? currentHConfig.finish
                  : item.finishes[0] || 'negro';
                const newLength = item.lengths.includes(currentHConfig.lengthMm)
                  ? currentHConfig.lengthMm
                  : item.lengths[0] || 0;
                if (golaSystem !== 'none') {
                  setGolaSystem('none');
                }
                updateCabinet(activeCabinet.id, {
                  handleConfig: {
                    model: modelId,
                    finish: newFinish,
                    lengthMm: newLength,
                    orientation: currentHConfig.orientation || 'auto'
                  }
                });
              };

              const onSelectFinish = (finish: HandleFinish) => {
                updateCabinet(activeCabinet.id, {
                  handleConfig: {
                    ...currentHConfig,
                    finish
                  }
                });
              };

              const onSelectLength = (len: number) => {
                updateCabinet(activeCabinet.id, {
                  handleConfig: {
                    ...currentHConfig,
                    lengthMm: len
                  }
                });
              };

              return (
                <div className={`flex flex-col gap-3 p-2.5 rounded-xl border mt-1 ${
                  isLight ? 'bg-orange-50/40 border-orange-200' : 'bg-black/40 border-orange-500/30'
                }`}>
                  {/* Selector de Modelos */}
                  <div>
                    <label className={`text-[9px] uppercase tracking-wider font-bold mb-1.5 block ${
                      isLight ? 'text-slate-700' : 'text-slate-300'
                    }`}>
                      Modelo de Tirador
                    </label>
                    <div className="grid grid-cols-2 gap-1.5">
                      {HANDLE_CATALOG.map((item) => {
                        const isSelected = currentHConfig.model === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => onSelectModel(item.id)}
                            className={`flex flex-col text-left p-2 rounded-lg border transition-all cursor-pointer relative ${
                              isSelected
                                ? isLight
                                  ? 'bg-orange-100 border-orange-500 shadow-sm text-orange-950 font-bold'
                                  : 'bg-orange-500/20 border-orange-500 text-orange-400 font-bold'
                                : isLight
                                  ? 'bg-white border-slate-200 hover:border-orange-300 hover:bg-slate-50 text-slate-800'
                                  : 'bg-white/5 border-white/10 hover:border-white/20 hover:bg-white/10 text-slate-300'
                            }`}
                          >
                            <div className="flex items-center justify-between w-full">
                              <span className="text-[11px] truncate">{item.name}</span>
                              {isSelected && (
                                <div className="w-3.5 h-3.5 rounded-full bg-orange-500 flex items-center justify-center text-black shrink-0">
                                  <Check size={9} strokeWidth={3} />
                                </div>
                              )}
                            </div>
                            <span className="text-[8px] opacity-75 capitalize">{item.material}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {currentHConfig.model !== 'none' && (
                    <>
                      {/* Acabado / Color */}
                      {selectedModelItem.finishes.length > 0 && (
                        <div>
                          <label className={`text-[9px] uppercase tracking-wider font-bold mb-1.5 block ${
                            isLight ? 'text-slate-700' : 'text-slate-300'
                          }`}>
                            Acabado ({selectedModelItem.finishes.length})
                          </label>
                          <div className="grid grid-cols-2 gap-1.5">
                            {selectedModelItem.finishes.map((finishKey) => {
                              const isSelected = currentHConfig.finish === finishKey;
                              const hex = FINISH_HEX[finishKey];
                              const label = FINISH_LABELS[finishKey];
                              return (
                                <button
                                  key={finishKey}
                                  type="button"
                                  onClick={() => onSelectFinish(finishKey)}
                                  className={`flex items-center gap-1.5 p-1.5 rounded-lg border transition-all cursor-pointer ${
                                    isSelected
                                      ? isLight
                                        ? 'bg-orange-100 border-orange-500 ring-1 ring-orange-500'
                                        : 'bg-orange-500/20 border-orange-500 ring-1 ring-orange-500'
                                      : isLight
                                        ? 'bg-white border-slate-200 hover:border-slate-300'
                                        : 'bg-white/5 border-white/10 hover:border-white/20'
                                  }`}
                                >
                                  <span
                                    className="w-3.5 h-3.5 rounded-full border border-black/20 shrink-0 shadow-inner"
                                    style={{ backgroundColor: hex }}
                                  />
                                  <span className={`text-[10px] font-semibold truncate ${
                                    isSelected
                                      ? isLight ? 'text-orange-950 font-bold' : 'text-orange-400 font-bold'
                                      : isLight ? 'text-slate-700' : 'text-slate-300'
                                  }`}>
                                    {label}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {/* Medidas / Entrecentros */}
                      {selectedModelItem.lengths.length > 0 && (
                        <div>
                          <label className={`text-[9px] uppercase tracking-wider font-bold mb-1.5 block ${
                            isLight ? 'text-slate-700' : 'text-slate-300'
                          }`}>
                            Entrecentros / Medida
                          </label>
                          <div className="flex flex-wrap gap-1.5">
                            {selectedModelItem.lengths.map((len) => {
                              const isSelected = currentHConfig.lengthMm === len;
                              return (
                                <button
                                  key={len}
                                  type="button"
                                  onClick={() => onSelectLength(len)}
                                  className={`py-1 px-2 rounded-md text-[10px] font-bold transition-all cursor-pointer ${
                                    isSelected
                                      ? 'bg-orange-500 text-black shadow-sm font-extrabold'
                                      : isLight
                                        ? 'bg-white border border-slate-200 text-slate-700 hover:border-orange-400'
                                        : 'bg-white/5 border border-white/10 text-slate-300 hover:border-orange-500/50'
                                  }`}
                                >
                                  {len === 0 ? 'Punto Único' : `${len} mm`}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </>
                  )}

                  {/* Botón para restablecer */}
                  <button
                    type="button"
                    onClick={() => updateCabinet(activeCabinet.id, { handleConfig: undefined })}
                    className={`text-[9px] text-right font-medium hover:underline cursor-pointer px-1 pt-1 ${
                      isLight ? 'text-slate-500 hover:text-orange-600' : 'text-zinc-400 hover:text-orange-400'
                    }`}
                  >
                    Restablecer a Tirador Global del Proyecto
                  </button>
                </div>
              );
            })()}
          </AccordionSection>
        )}

        {/* ACORDEÓN 6: TAPAS LATERALES VISTAS (COSTADOS DECORATIVOS) */}
        {!isDecoration && (
          <AccordionSection
            id="coverPanels"
            title="Tapas Laterales Vistas"
            icon={Box}
            badge={
              <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded-full uppercase tracking-wider ${
                (activeCabinet.leftCoverPanel?.enabled && activeCabinet.rightCoverPanel?.enabled)
                  ? isLight ? 'bg-orange-100 text-orange-700' : 'bg-orange-500/20 text-orange-400'
                  : (activeCabinet.leftCoverPanel?.enabled || activeCabinet.rightCoverPanel?.enabled)
                    ? isLight ? 'bg-amber-100 text-amber-800' : 'bg-amber-500/20 text-amber-400'
                    : isLight ? 'bg-slate-100 text-slate-500' : 'bg-white/5 text-zinc-400'
              }`}>
                {activeCabinet.leftCoverPanel?.enabled && activeCabinet.rightCoverPanel?.enabled
                  ? 'Ambas Tapas'
                  : activeCabinet.leftCoverPanel?.enabled
                    ? 'Solo Izq'
                    : activeCabinet.rightCoverPanel?.enabled
                      ? 'Solo Der'
                      : 'Sin Tapas'}
              </span>
            }
            isOpen={openSections.coverPanels}
            onToggle={() => toggleSection('coverPanels')}
            isLight={isLight}
          >

            {/* Presets Rápidos */}
            <div className="grid grid-cols-4 gap-1">
              {[
                { id: 'none', label: 'Ninguna', l: false, r: false },
                { id: 'left', label: 'Solo Izq', l: true, r: false },
                { id: 'right', label: 'Solo Der', l: false, r: true },
                { id: 'both', label: 'Ambas', l: true, r: true },
              ].map(preset => {
                const isActive = (preset.l === !!activeCabinet.leftCoverPanel?.enabled) && (preset.r === !!activeCabinet.rightCoverPanel?.enabled);
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      updateCabinet(activeCabinet.id, {
                        leftCoverPanel: preset.l ? {
                          enabled: true,
                          extendToFloor: activeCabinet.leftCoverPanel?.extendToFloor ?? false,
                          color: activeCabinet.leftCoverPanel?.color,
                          material: activeCabinet.leftCoverPanel?.material,
                          thickness: activeCabinet.leftCoverPanel?.thickness,
                          depth: activeCabinet.leftCoverPanel?.depth,
                        } : { enabled: false },
                        rightCoverPanel: preset.r ? {
                          enabled: true,
                          extendToFloor: activeCabinet.rightCoverPanel?.extendToFloor ?? false,
                          color: activeCabinet.rightCoverPanel?.color,
                          material: activeCabinet.rightCoverPanel?.material,
                          thickness: activeCabinet.rightCoverPanel?.thickness,
                          depth: activeCabinet.rightCoverPanel?.depth,
                        } : { enabled: false }
                      });
                    }}
                    className={`py-1.5 px-1 rounded-lg text-[9px] font-bold uppercase tracking-wider transition-all text-center cursor-pointer ${
                      isActive
                        ? 'bg-orange-500 text-black shadow-sm font-extrabold'
                        : isLight
                          ? 'bg-slate-50 text-slate-700 border border-slate-200 hover:border-orange-500'
                          : 'bg-white/5 text-slate-300 border border-white/10 hover:border-orange-500/50'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            {/* Panel Izquierdo */}
            <div className={`p-2.5 rounded-lg border flex flex-col gap-2 ${
              activeCabinet.leftCoverPanel?.enabled
                ? isLight ? 'bg-orange-50/50 border-orange-200' : 'bg-white/[0.03] border-orange-500/30'
                : isLight ? 'bg-slate-50/60 border-slate-200 opacity-80' : 'bg-white/[0.01] border-white/5 opacity-70'
            }`}>
              <div className="flex items-center justify-between">
                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={!!activeCabinet.leftCoverPanel?.enabled}
                    onChange={(e) => {
                      const enabled = e.target.checked;
                      updateCabinet(activeCabinet.id, {
                        leftCoverPanel: enabled ? {
                          enabled: true,
                          extendToFloor: activeCabinet.leftCoverPanel?.extendToFloor ?? false,
                          color: activeCabinet.leftCoverPanel?.color,
                          material: activeCabinet.leftCoverPanel?.material,
                          thickness: activeCabinet.leftCoverPanel?.thickness,
                          depth: activeCabinet.leftCoverPanel?.depth
                        } : { enabled: false }
                      });
                    }}
                    className="accent-orange-500 w-3.5 h-3.5 cursor-pointer rounded"
                  />
                  <span className={`text-[11px] font-bold ${isLight ? 'text-slate-800' : 'text-zinc-200'}`}>
                    Tapa Lateral Izquierda
                  </span>
                </label>
                {activeCabinet.leftCoverPanel?.enabled && (
                  <span className="text-[9px] font-semibold text-orange-600 bg-orange-100 dark:bg-orange-950/40 dark:text-orange-400 px-1.5 py-0.5 rounded">
                    {activeCabinet.leftCoverPanel.color ? 'Personalizado' : 'Igual a Puertas'}
                  </span>
                )}
              </div>

              {activeCabinet.leftCoverPanel?.enabled && (
                <div className="flex flex-col gap-2 pt-1 border-t border-dashed border-slate-200 dark:border-white/10">
                  {/* Selector rápido de acabado */}
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        updateCabinet(activeCabinet.id, {
                          leftCoverPanel: {
                            ...activeCabinet.leftCoverPanel,
                            enabled: true,
                            color: undefined,
                            material: undefined
                          }
                        });
                      }}
                      className={`py-1 px-2 rounded-md text-[9px] font-bold transition-all cursor-pointer ${
                        !activeCabinet.leftCoverPanel.color
                          ? 'bg-orange-500 text-black font-extrabold'
                          : isLight ? 'bg-white border border-slate-200 text-slate-700 hover:border-orange-400' : 'bg-white/5 border border-white/10 text-zinc-300'
                      }`}
                    >
                      Color de Puertas
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setTargetZone('leftCoverPanel');
                        setOpenSections(prev => ({ ...prev, finishes: true }));
                        requestAnimationFrame(() => {
                          document.getElementById('accordion-finishes')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                        });
                      }}
                      className={`py-1 px-2 rounded-md text-[9px] font-bold transition-all cursor-pointer ${
                        activeCabinet.leftCoverPanel.color
                          ? 'bg-orange-500 text-black font-extrabold'
                          : isLight ? 'bg-white border border-slate-200 text-slate-700 hover:border-orange-400' : 'bg-white/5 border border-white/10 text-zinc-300'
                      }`}
                    >
                      Elegir del Catálogo
                    </button>
                  </div>

                  {/* Extensión al suelo para muebles de piso */}
                  {(activeCabinet.type === 'base' || activeCabinet.type === 'tall' || activeCabinet.type === 'island' || activeCabinet.type === 'closet') && (
                    <label className="flex items-center justify-between gap-2 p-1.5 rounded bg-white/60 dark:bg-black/20 border border-slate-200 dark:border-white/5 cursor-pointer">
                      <span className={`text-[10px] font-medium ${isLight ? 'text-slate-700' : 'text-zinc-300'}`}>
                        Extender hasta el piso (Tapa zócalo)
                      </span>
                      <input
                        type="checkbox"
                        checked={!!activeCabinet.leftCoverPanel.extendToFloor}
                        onChange={(e) => {
                          updateCabinet(activeCabinet.id, {
                            leftCoverPanel: {
                              ...activeCabinet.leftCoverPanel,
                              enabled: true,
                              extendToFloor: e.target.checked
                            }
                          });
                        }}
                        className="accent-orange-500 w-3.5 h-3.5 cursor-pointer rounded"
                      />
                    </label>
                  )}
                </div>
              )}
            </div>

            {/* Panel Derecho */}
            <div className={`p-2.5 rounded-lg border flex flex-col gap-2 ${
              activeCabinet.rightCoverPanel?.enabled
                ? isLight ? 'bg-orange-50/50 border-orange-200' : 'bg-white/[0.03] border-orange-500/30'
                : isLight ? 'bg-slate-50/60 border-slate-200 opacity-80' : 'bg-white/[0.01] border-white/5 opacity-70'
            }`}>
              <div className="flex items-center justify-between">
                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={!!activeCabinet.rightCoverPanel?.enabled}
                    onChange={(e) => {
                      const enabled = e.target.checked;
                      updateCabinet(activeCabinet.id, {
                        rightCoverPanel: enabled ? {
                          enabled: true,
                          extendToFloor: activeCabinet.rightCoverPanel?.extendToFloor ?? false,
                          color: activeCabinet.rightCoverPanel?.color,
                          material: activeCabinet.rightCoverPanel?.material,
                          thickness: activeCabinet.rightCoverPanel?.thickness,
                          depth: activeCabinet.rightCoverPanel?.depth
                        } : { enabled: false }
                      });
                    }}
                    className="accent-orange-500 w-3.5 h-3.5 cursor-pointer rounded"
                  />
                  <span className={`text-[11px] font-bold ${isLight ? 'text-slate-800' : 'text-zinc-200'}`}>
                    Tapa Lateral Derecha
                  </span>
                </label>
                {activeCabinet.rightCoverPanel?.enabled && (
                  <span className="text-[9px] font-semibold text-orange-600 bg-orange-100 dark:bg-orange-950/40 dark:text-orange-400 px-1.5 py-0.5 rounded">
                    {activeCabinet.rightCoverPanel.color ? 'Personalizado' : 'Igual a Puertas'}
                  </span>
                )}
              </div>

              {activeCabinet.rightCoverPanel?.enabled && (
                <div className="flex flex-col gap-2 pt-1 border-t border-dashed border-slate-200 dark:border-white/10">
                  {/* Selector rápido de acabado */}
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        updateCabinet(activeCabinet.id, {
                          rightCoverPanel: {
                            ...activeCabinet.rightCoverPanel,
                            enabled: true,
                            color: undefined,
                            material: undefined
                          }
                        });
                      }}
                      className={`py-1 px-2 rounded-md text-[9px] font-bold transition-all cursor-pointer ${
                        !activeCabinet.rightCoverPanel.color
                          ? 'bg-orange-500 text-black font-extrabold'
                          : isLight ? 'bg-white border border-slate-200 text-slate-700 hover:border-orange-400' : 'bg-white/5 border border-white/10 text-zinc-300'
                      }`}
                    >
                      Color de Puertas
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setTargetZone('rightCoverPanel');
                        setOpenSections(prev => ({ ...prev, finishes: true }));
                        requestAnimationFrame(() => {
                          document.getElementById('accordion-finishes')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                        });
                      }}
                      className={`py-1 px-2 rounded-md text-[9px] font-bold transition-all cursor-pointer ${
                        activeCabinet.rightCoverPanel.color
                          ? 'bg-orange-500 text-black font-extrabold'
                          : isLight ? 'bg-white border border-slate-200 text-slate-700 hover:border-orange-400' : 'bg-white/5 border border-white/10 text-zinc-300'
                      }`}
                    >
                      Elegir del Catálogo
                    </button>
                  </div>

                  {/* Extensión al suelo para muebles de piso */}
                  {(activeCabinet.type === 'base' || activeCabinet.type === 'tall' || activeCabinet.type === 'island' || activeCabinet.type === 'closet') && (
                    <label className="flex items-center justify-between gap-2 p-1.5 rounded bg-white/60 dark:bg-black/20 border border-slate-200 dark:border-white/5 cursor-pointer">
                      <span className={`text-[10px] font-medium ${isLight ? 'text-slate-700' : 'text-zinc-300'}`}>
                        Extender hasta el piso (Tapa zócalo)
                      </span>
                      <input
                        type="checkbox"
                        checked={!!activeCabinet.rightCoverPanel.extendToFloor}
                        onChange={(e) => {
                          updateCabinet(activeCabinet.id, {
                            rightCoverPanel: {
                              ...activeCabinet.rightCoverPanel,
                              enabled: true,
                              extendToFloor: e.target.checked
                            }
                          });
                        }}
                        className="accent-orange-500 w-3.5 h-3.5 cursor-pointer rounded"
                      />
                    </label>
                  )}
                </div>
              )}
            </div>

            {/* Control de Profundidad / Voladizo para Isla con Regla Punteada */}
            {activeCabinet.type === 'island' && (activeCabinet.leftCoverPanel?.enabled || activeCabinet.rightCoverPanel?.enabled) && (() => {
              const round1 = (n: number) => Math.round(n * 10) / 10;
              const minDepth = round1(activeCabinet.depth || 60);

              // Determinar la corrida continua de isla a la que pertenece este módulo (misma fuente de verdad que la cubierta 3D)
              const islandRuns = detectContinuousCabinetRuns(
                cabinets,
                countertopConfig,
                walls,
                architecturalElements,
                roomConfig
              ).filter((r) => r.type === 'island');
              const activeRun = islandRuns.find((r) =>
                r.cabinets.some((c) => c.id === activeCabinet.id)
              );

              const maxRunCabDepthCm = activeRun
                ? Math.max(...activeRun.cabinets.map((c) => Number(c.depth) || 60))
                : Math.max(
                    minDepth,
                    ...cabinets
                      .filter((c) => c.type === 'island')
                      .map((c) => Number(c.depth) || 60)
                  );
              const effectiveRearOverhangCm = activeRun
                ? (activeRun.overhangRearMm ?? 0) / 10
                : (countertopConfig.islandOverhangBackCm ?? countertopConfig.islandOverhangCm ?? 30);

              // Profundidad exacta desde el frente de puertas hasta el borde posterior de la cubierta
              const countertopTargetDepthCm = round1(maxRunCabDepthCm + effectiveRearOverhangCm);

              // Límite constructivo según formato de placa y dirección de veta de las tapas activas
              const getPanelBoardLimit = (side: 'left' | 'right') => {
                const panel = side === 'left' ? activeCabinet.leftCoverPanel : activeCabinet.rightCoverPanel;
                if (!panel?.enabled) return null;

                const panelColor = panel.color || activeCabinet.doorColor || globalStore.doorColor || '#FFFFFF';
                const panelMat = panel.material || activeCabinet.doorMaterial;
                const customTex = adminTextures.find(
                  (t) => t.url === panelColor || t.previewUrl === panelColor
                );
                const isHpl =
                  panelMat === 'hpl' ||
                  Boolean(
                    customTex &&
                      (customTex.category === 'hpl_autor' ||
                        customTex.brand?.toLowerCase().includes('abet'))
                  );

                const dim1Cm = customTex?.sheetWidthM ? customTex.sheetWidthM * 100 : (isHpl ? 130 : 183);
                const dim2Cm = customTex?.sheetHeightM ? customTex.sheetHeightM * 100 : (isHpl ? 305 : 250);
                const sheetShortCm = Math.min(dim1Cm, dim2Cm);
                const sheetLongCm = Math.max(dim1Cm, dim2Cm);

                // Margen de escuadre/refilado industrial (15mm x 2 = 3cm; HPL agrega +1cm de refilado)
                const trimAllowanceCm = isHpl ? 1 : 0;
                const usableShortCm = Math.max(30, round1(sheetShortCm - 3 - trimAllowanceCm));
                const usableLongCm = Math.max(30, round1(sheetLongCm - 3 - trimAllowanceCm));

                const grainKey = side === 'left' ? 'leftCover' : 'rightCover';
                const grainDir =
                  activeCabinet.grainElements?.[grainKey] ??
                  activeCabinet.grainDirection ??
                  'vertical';
                const isSolidNoGrain =
                  !isHpl && (panelColor.startsWith('#') || customTex?.category === 'solidos');
                const panelHeightCm = panel.extendToFloor
                  ? activeCabinet.height
                  : Math.max(10, activeCabinet.height - (useKitchenStore.getState().socleHeight ?? 10));

                let maxAllowedDepthCm: number;
                let orientationLabel: string;
                if (isSolidNoGrain) {
                  // Color sólido sin veta: puede rotarse si la altura cabe en el lado corto de la placa
                  maxAllowedDepthCm = panelHeightCm <= usableShortCm ? usableLongCm : usableShortCm;
                  orientationLabel = 'sin veta';
                } else if (grainDir === 'horizontal') {
                  maxAllowedDepthCm = panelHeightCm <= usableShortCm ? usableLongCm : usableShortCm;
                  orientationLabel = 'veta horizontal';
                } else {
                  maxAllowedDepthCm = usableShortCm;
                  orientationLabel = 'veta vertical';
                }

                return {
                  maxAllowedDepthCm,
                  sheetShortCm: Math.round(sheetShortCm),
                  sheetLongCm: Math.round(sheetLongCm),
                  orientationLabel,
                  materialLabel: isHpl ? 'HPL' : 'Melamina',
                };
              };

              const activeLimits = [
                getPanelBoardLimit('left'),
                getPanelBoardLimit('right'),
              ].filter((x): x is NonNullable<typeof x> => x !== null);

              const strictestLimit = activeLimits.reduce<NonNullable<ReturnType<typeof getPanelBoardLimit>> | null>(
                (acc, curr) => (!acc || curr.maxAllowedDepthCm < acc.maxAllowedDepthCm ? curr : acc),
                null
              );

              const maxDepthByBoardCm = strictestLimit ? strictestLimit.maxAllowedDepthCm : 180;
              const maxDepth = round1(Math.max(minDepth, Math.min(countertopTargetDepthCm, maxDepthByBoardCm)));
              const isCappedByBoard = strictestLimit !== null && countertopTargetDepthCm > maxDepthByBoardCm + 0.05;

              const currentSideDepth = round1(
                activeCabinet.leftCoverPanel?.depth ||
                  activeCabinet.rightCoverPanel?.depth ||
                  islandBackConfig.sideDepthCm ||
                  minDepth
              );

              const boardFormatInfo = strictestLimit
                ? `Formato placa (${strictestLimit.materialLabel}): ${strictestLimit.sheetShortCm}×${strictestLimit.sheetLongCm} cm (${strictestLimit.orientationLabel}) · Máx. útil ${strictestLimit.maxAllowedDepthCm} cm`
                : undefined;
              const boardLimitWarning =
                isCappedByBoard && strictestLimit
                  ? `Límite por formato de placa (${strictestLimit.sheetShortCm}×${strictestLimit.sheetLongCm} cm, ${strictestLimit.orientationLabel}): máx. ${strictestLimit.maxAllowedDepthCm} cm de una pieza (cubierta llega a ${countertopTargetDepthCm} cm).`
                  : undefined;

              const handleDepthChange = (newDepth: number) => {
                const clampedDepth = round1(Math.min(Math.max(newDepth, minDepth), maxDepth));
                updateCabinet(activeCabinet.id, {
                  leftCoverPanel: activeCabinet.leftCoverPanel?.enabled
                    ? { ...activeCabinet.leftCoverPanel, depth: clampedDepth }
                    : activeCabinet.leftCoverPanel,
                  rightCoverPanel: activeCabinet.rightCoverPanel?.enabled
                    ? { ...activeCabinet.rightCoverPanel, depth: clampedDepth }
                    : activeCabinet.rightCoverPanel,
                });
              };

              return (
                <DottedDepthSlider
                  min={minDepth}
                  max={maxDepth}
                  step={0.1}
                  value={currentSideDepth}
                  onChange={handleDepthChange}
                  label="Profundidad Lateral Isla"
                  overhangCm={round1(Math.max(0, countertopTargetDepthCm - minDepth))}
                  countertopTargetCm={countertopTargetDepthCm}
                  boardFormatInfo={boardFormatInfo}
                  boardLimitWarning={boardLimitWarning}
                  isLight={isLight}
                />
              );
            })()}
          </AccordionSection>
        )}

        {/* ACORDEÓN 7: REVESTIMIENTO Y COSTADOS DE ISLA */}
        {activeCabinet.type === 'island' && (
          <AccordionSection
            id="islandBack"
            title="Revestimiento y Costados Isla"
            icon={Layers}
            badge={
              <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded-full uppercase tracking-wider ${
                islandBackConfig.enabled
                  ? (isLight ? 'bg-orange-100 text-orange-700' : 'bg-orange-500/20 text-orange-400')
                  : (isLight ? 'bg-slate-100 text-slate-500' : 'bg-white/5 text-zinc-400')
              }`}>
                {islandBackConfig.enabled ? 'Activo' : 'Desactivado'}
              </span>
            }
            isOpen={openSections.islandBack}
            onToggle={() => toggleSection('islandBack')}
            isLight={isLight}
          >
            <IslandBackPanelConfigSection isLight={isLight} />
          </AccordionSection>
        )}

        {/* ACORDEÓN 8: ACABADOS Y MATERIALES EXCLUSIVOS DEL MÓDULO */}
        <AccordionSection
          id="finishes"
          title="Acabados y Materiales Exclusivos"
          icon={Palette}
          badge={
            <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded-full uppercase tracking-wider ${
              activeCabinet.customColors && Object.keys(activeCabinet.customColors).length > 0
                ? isLight ? 'bg-orange-100 text-orange-700' : 'bg-orange-500/20 text-orange-400'
                : isLight ? 'bg-slate-100 text-slate-500' : 'bg-white/5 text-zinc-400'
            }`}>
              {activeCabinet.customColors && Object.keys(activeCabinet.customColors).length > 0
                ? `${Object.keys(activeCabinet.customColors).length} zonas pers.`
                : 'Estándar'}
            </span>
          }
          isOpen={openSections.finishes}
          onToggle={() => toggleSection('finishes')}
          isLight={isLight}
        >
          <div className="flex flex-col gap-3.5">
            <div className="flex flex-col gap-2">
              <div className={`text-[10px] uppercase tracking-wider font-semibold ${
                isLight ? 'text-slate-600' : 'text-zinc-400'
              }`}>
                1. Selecciona la zona a modificar:
              </div>
              <div className="grid grid-cols-2 gap-2">
                {[
                  { id: 'all', label: 'Todo el Mueble' },
                  { id: 'doors', label: 'Puertas' },
                  { id: 'drawerFronts', label: 'Frentes Cajón' },
                  { id: 'coverPanels', label: 'Tapas Laterales' },
                  { id: 'structure', label: 'Paredes / Casco' },
                  { id: 'drawerInner', label: 'Cajas Cajón' },
                  { id: 'shelves', label: 'Repisas' },
                  { id: 'back', label: 'Trasera / Fondo' },
                ].map(part => {
                  const isSelected =
                    targetZone === part.id ||
                    (part.id === 'coverPanels' && (targetZone === 'leftCoverPanel' || targetZone === 'rightCoverPanel'));
                  return (
                    <button 
                      key={part.id}
                      type="button"
                      onClick={() => setTargetZone(part.id as PartType)}
                      className={`py-2 px-3 rounded-lg text-xs uppercase tracking-wider font-bold transition-all cursor-pointer ${
                        isSelected 
                          ? isLight
                            ? 'bg-orange-500 text-black shadow-xs font-bold'
                            : 'bg-orange-500 text-black shadow-[0_0_12px_rgba(249,115,22,0.35)]' 
                          : isLight
                            ? 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-300 shadow-xs'
                            : 'bg-[#2a2a2e] text-zinc-300 hover:bg-[#34343a] border border-white/5'
                      }`}
                    >
                      {part.label}
                    </button>
                  );
                })}
              </div>

              {(targetZone === 'leftCoverPanel' || targetZone === 'rightCoverPanel' || targetZone === 'coverPanels') && (
                <div className={`px-2.5 py-1.5 rounded-lg border text-[10px] font-semibold ${
                  isLight
                    ? 'bg-orange-50 border-orange-200 text-orange-900'
                    : 'bg-orange-500/15 border-orange-500/30 text-orange-300'
                }`}>
                  Editando acabado de:{' '}
                  <strong>
                    {targetZone === 'leftCoverPanel'
                      ? 'Tapa Lateral Izquierda'
                      : targetZone === 'rightCoverPanel'
                        ? 'Tapa Lateral Derecha'
                        : 'Tapas Laterales Activas'}
                  </strong>
                  . Selecciona un decorativo del catálogo inferior.
                </div>
              )}

              {/* Panel de Opciones Específicas de Trasera / Fondo para el módulo seleccionado */}
              {targetZone === 'back' && (
                <div className={`mt-2 p-2.5 rounded-xl border flex flex-col gap-2 ${
                  isLight ? 'bg-orange-50/80 border-orange-200 shadow-xs' : 'bg-black/40 border-orange-500/30'
                }`}>
                  <div className="flex items-center justify-between">
                    <span className={`text-[10px] uppercase font-bold tracking-wider ${
                      isLight ? 'text-orange-950' : 'text-orange-400'
                    }`}>
                      Configuración Trasera del Módulo
                    </span>
                    <span className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded bg-orange-500/20 text-orange-600 dark:text-orange-400 border border-orange-500/30">
                      Exclusivo
                    </span>
                  </div>
                  <p className={`text-[10px] leading-tight ${isLight ? 'text-slate-600' : 'text-zinc-400'}`}>
                    Elige <strong>Durolac Blanco 3 mm</strong> (estándar en ranura de laterales) o selecciona cualquier <strong>decorativo de Melamina o HPL</strong> (15/18 mm) del catálogo inferior.
                  </p>

                  <div className="grid grid-cols-2 gap-2 mt-0.5">
                    {/* Botón Durolac 3 mm Blanco */}
                    <button
                      type="button"
                      onClick={() => {
                        handleApplyTexture('#FFFFFF', 'Durolac Blanco 3mm', 3, 'durolac');
                      }}
                      className={`p-2 rounded-lg border text-left flex flex-col gap-1 transition-all cursor-pointer ${
                        (activeCabinet.backThickness === 3 || activeCabinet.backMaterial === 'durolac' || (activeCabinet.backColor === '#FFFFFF' && !activeCabinet.backThickness))
                          ? 'bg-orange-500 text-black border-orange-600 font-extrabold shadow-xs'
                          : isLight
                            ? 'bg-white text-slate-800 border-slate-300 hover:border-orange-500'
                            : 'bg-white/5 text-zinc-300 border-white/10 hover:border-orange-500/50'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-bold">Durolac Blanco</span>
                        <span className="text-[8px] font-mono px-1 py-0.2 rounded bg-black/10 dark:bg-white/10 font-bold">3 mm</span>
                      </div>
                      <span className="text-[8px] opacity-80 leading-tight">MDF lacado blanco estándar</span>
                    </button>

                    {/* Botón Igualar al Casco de este Módulo */}
                    <button
                      type="button"
                      onClick={() => {
                        const structColor = activeCabinet.structureColor || '#ffffff';
                        const structMat = activeCabinet.structureMaterial || 'melamina';
                        handleApplyTexture(structColor, 'Melamina Casco', 15, structMat);
                      }}
                      className={`p-2 rounded-lg border text-left flex flex-col gap-1 transition-all cursor-pointer ${
                        isLight
                          ? 'bg-white text-slate-800 border-slate-300 hover:border-orange-500'
                          : 'bg-white/5 text-zinc-300 border-white/10 hover:border-orange-500/50'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-bold">Igualar al Casco</span>
                        <span className="text-[8px] font-mono px-1 py-0.2 rounded bg-black/10 dark:bg-white/10 font-bold">Mismo Color</span>
                      </div>
                      <span className="text-[8px] opacity-80 leading-tight">Mismo color del casco</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Selector Interactivo y Regla de Restricción Técnica para Fondo de Cajón */}
              {targetZone === 'drawerInner' && (() => {
                const innerColor = activeCabinet.drawerInnerColor || activeCabinet.structureColor || useStore.getState().structureColor;
                const isWhite = isWhiteMelamine(innerColor);
                const isOver50 = activeCabinet.width > 50;
                const currentBottomMat = activeCabinet.drawerBottomMaterial || (isWhite && !isOver50 ? 'durolac' : 'melamina');
                const isDurolacActive = currentBottomMat === 'durolac' && isWhite && !isOver50;

                return (
                  <div className={`mt-2 p-3.5 rounded-2xl border flex flex-col gap-2.5 shadow-sm transition-all ${
                    isLight ? 'bg-orange-50/90 border-orange-200' : 'bg-black/40 border-orange-500/30'
                  }`}>
                    <div className="flex items-center justify-between gap-2">
                      <span className={`text-[11px] uppercase font-extrabold tracking-wider ${
                        isLight ? 'text-orange-950' : 'text-orange-400'
                      }`}>
                        Configuración Fondo de Cajón
                      </span>
                      <span className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-md shrink-0 ${
                        isDurolacActive
                          ? (isLight ? 'bg-emerald-100 text-emerald-800 border border-emerald-200' : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30')
                          : (isLight ? 'bg-blue-100 text-blue-800 border border-blue-200' : 'bg-blue-500/20 text-blue-300 border border-blue-500/30')
                      }`}>
                        {isDurolacActive ? 'Durolac 3 mm' : 'Melamina 15/18 mm'}
                      </span>
                    </div>

                    <p className={`text-[11px] leading-snug font-medium ${isLight ? 'text-slate-700' : 'text-zinc-300'}`}>
                      {!isWhite
                        ? 'Caja en melamina de color/madera: Por estándar de mercado, el fondo se fabrica en la misma melamina (15/18 mm).'
                        : isOver50
                          ? `Módulo de ${activeCabinet.width} cm (> 50 cm): Restricción de sobrecarga activa. Durolac 3 mm restringido para evitar pandeo.`
                          : `Módulo de ${activeCabinet.width} cm (≤ 50 cm) con melamina blanca: Puedes alternar entre Durolac 3 mm o Melamina.`}
                    </p>

                    {/* Botones de Selección Interactiva de Fondo de Cajón */}
                    <div className="flex flex-col gap-2 mt-1">
                      {/* Opción A: Durolac Blanco 3 mm */}
                      <button
                        type="button"
                        disabled={!isWhite || isOver50}
                        onClick={() => {
                          if (isWhite && !isOver50) {
                            updateCabinet(activeCabinet.id, { 
                              drawerBottomMaterial: 'durolac',
                              drawerBottomThickness: 3
                            });
                          }
                        }}
                        className={`p-3 rounded-xl border text-left flex items-center justify-between gap-3 transition-all ${
                          !isWhite || isOver50
                            ? 'opacity-40 cursor-not-allowed bg-slate-100 dark:bg-white/5 border-slate-200 dark:border-white/5 text-slate-400'
                            : isDurolacActive
                              ? 'bg-orange-500 text-black border-orange-600 font-extrabold shadow-sm cursor-pointer ring-2 ring-orange-500/20'
                              : isLight
                                ? 'bg-white text-slate-800 border-slate-300 hover:border-orange-500 hover:bg-orange-50/40 cursor-pointer shadow-xs'
                                : 'bg-white/5 text-zinc-200 border-white/10 hover:border-orange-500/50 cursor-pointer'
                        }`}
                      >
                        <div className="flex flex-col gap-0.5 min-w-0">
                          <span className="text-xs font-bold leading-snug">Durolac Blanco</span>
                          <span className={`text-[11px] leading-tight font-medium ${isDurolacActive ? 'text-black/80' : isLight ? 'text-slate-500' : 'text-zinc-400'}`}>
                            {!isWhite 
                              ? 'Solo disponible en melamina blanca' 
                              : isOver50 
                                ? 'Restringido (Módulo > 50 cm)' 
                                : 'MDF lacado 3 mm ranurado'}
                          </span>
                        </div>
                        <span className={`text-xs font-mono font-bold px-2 py-1 rounded-md shrink-0 ${
                          isDurolacActive 
                            ? 'bg-black/15 text-black' 
                            : isLight 
                              ? 'bg-slate-100 text-slate-700' 
                              : 'bg-white/10 text-zinc-200'
                        }`}>
                          3 mm
                        </span>
                      </button>

                      {/* Opción B: Misma Melamina */}
                      <button
                        type="button"
                        onClick={() => {
                          updateCabinet(activeCabinet.id, { 
                            drawerBottomMaterial: 'melamina',
                            drawerBottomThickness: 15
                          });
                        }}
                        className={`p-3 rounded-xl border text-left flex items-center justify-between gap-3 transition-all cursor-pointer ${
                          !isDurolacActive
                            ? 'bg-orange-500 text-black border-orange-600 font-extrabold shadow-sm ring-2 ring-orange-500/20'
                            : isLight
                              ? 'bg-white text-slate-800 border-slate-300 hover:border-orange-500 hover:bg-orange-50/40 shadow-xs'
                              : 'bg-white/5 text-zinc-200 border-white/10 hover:border-orange-500/50'
                        }`}
                      >
                        <div className="flex flex-col gap-0.5 min-w-0">
                          <span className="text-xs font-bold leading-snug">Misma Melamina Estructural</span>
                          <span className={`text-[11px] leading-tight font-medium ${!isDurolacActive ? 'text-black/80' : isLight ? 'text-slate-500' : 'text-zinc-400'}`}>
                            Mismo tono y espesor de la caja
                          </span>
                        </div>
                        <span className={`text-xs font-mono font-bold px-2 py-1 rounded-md shrink-0 ${
                          !isDurolacActive 
                            ? 'bg-black/15 text-black' 
                            : isLight 
                              ? 'bg-slate-100 text-slate-700' 
                              : 'bg-white/10 text-zinc-200'
                        }`}>
                          15/18 mm
                        </span>
                      </button>
                    </div>
                  </div>
                );
              })()}
            </div>

            <div className="flex flex-col gap-2">
              {/* Masisa */}
              {masisaTextures.length > 0 && (() => {
                const selectedCount = masisaTextures.filter(t => isTextureSelected(t.url)).length;
                const isOpen = openFinishBrand === 'masisa';
                return (
                  <div className={`relative rounded-xl border overflow-hidden transition-all ${
                    isOpen
                      ? isLight ? 'bg-white border-orange-300/80 shadow-xs' : 'bg-white/[0.04] border-orange-500/45'
                      : isLight ? 'bg-white/95 border-slate-200/85' : 'bg-white/[0.03] border-white/10'
                  }`}>
                    {isOpen && (
                      <span aria-hidden="true" className="pointer-events-none absolute left-0 top-0 bottom-0 w-[3px] bg-orange-500 z-10" />
                    )}
                    <button
                      type="button"
                      onClick={() => toggleFinishBrand('masisa')}
                      aria-expanded={isOpen}
                      className={`w-full flex items-center justify-between px-3 py-2.5 text-left transition-colors cursor-pointer select-none ${
                        isOpen
                          ? (isLight ? 'bg-orange-50/45' : 'bg-orange-500/[0.07]')
                          : (isLight ? 'hover:bg-slate-50/70' : 'hover:bg-white/[0.03]')
                      }`}
                    >
                      <span className={`text-[10px] uppercase tracking-wider font-semibold truncate ${
                        isOpen
                          ? (isLight ? 'text-slate-900' : 'text-white')
                          : (isLight ? 'text-slate-600' : 'text-zinc-300')
                      }`}>
                        2. Masisa (Melaminas)
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0 ml-2">
                        {selectedCount > 0 ? (
                          <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-md ${
                            isLight ? 'bg-orange-500/10 text-orange-700' : 'bg-orange-500/20 text-orange-300'
                          }`}>
                            {selectedCount} sel.
                          </span>
                        ) : (
                          <span className={`text-[10px] font-medium px-1.5 py-0.5 rounded-md ${
                            isLight ? 'bg-slate-100 text-slate-500' : 'bg-white/10 text-slate-400'
                          }`}>
                            {masisaTextures.length}
                          </span>
                        )}
                        {isOpen ? (
                          <ChevronDown size={14} strokeWidth={1.75} className="text-orange-500" />
                        ) : (
                          <ChevronRight size={14} strokeWidth={1.75} className="text-slate-400" />
                        )}
                      </div>
                    </button>
                    {isOpen && (
                      <div className={`p-3 border-t ${isLight ? 'border-slate-100 bg-slate-50/40' : 'border-white/5 bg-black/10'}`}>
                        <div className="grid grid-cols-2 gap-3">
                          {masisaTextures.map(t => renderTextureButton(t))}
                          {renderCatalogCard('Masisa')}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Arauco / Vesto */}
              {araucoTextures.length > 0 && (() => {
                const selectedCount = araucoTextures.filter(t => isTextureSelected(t.url)).length;
                const isOpen = openFinishBrand === 'arauco';
                return (
                  <div className={`relative rounded-xl border overflow-hidden transition-all ${
                    isOpen
                      ? isLight ? 'bg-white border-orange-300/80 shadow-xs' : 'bg-white/[0.04] border-orange-500/45'
                      : isLight ? 'bg-white/95 border-slate-200/85' : 'bg-white/[0.03] border-white/10'
                  }`}>
                    {isOpen && (
                      <span aria-hidden="true" className="pointer-events-none absolute left-0 top-0 bottom-0 w-[3px] bg-orange-500 z-10" />
                    )}
                    <button
                      type="button"
                      onClick={() => toggleFinishBrand('arauco')}
                      aria-expanded={isOpen}
                      className={`w-full flex items-center justify-between px-3 py-2.5 text-left transition-colors cursor-pointer select-none ${
                        isOpen
                          ? (isLight ? 'bg-orange-50/45' : 'bg-orange-500/[0.07]')
                          : (isLight ? 'hover:bg-slate-50/70' : 'hover:bg-white/[0.03]')
                      }`}
                    >
                      <span className={`text-[10px] uppercase tracking-wider font-semibold truncate ${
                        isOpen
                          ? (isLight ? 'text-slate-900' : 'text-white')
                          : (isLight ? 'text-slate-600' : 'text-zinc-300')
                      }`}>
                        3. Arauco / Vesto (Melaminas)
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0 ml-2">
                        {selectedCount > 0 ? (
                          <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-md ${
                            isLight ? 'bg-orange-500/10 text-orange-700' : 'bg-orange-500/20 text-orange-300'
                          }`}>
                            {selectedCount} sel.
                          </span>
                        ) : (
                          <span className={`text-[10px] font-medium px-1.5 py-0.5 rounded-md ${
                            isLight ? 'bg-slate-100 text-slate-500' : 'bg-white/10 text-slate-400'
                          }`}>
                            {araucoTextures.length}
                          </span>
                        )}
                        {isOpen ? (
                          <ChevronDown size={14} strokeWidth={1.75} className="text-orange-500" />
                        ) : (
                          <ChevronRight size={14} strokeWidth={1.75} className="text-slate-400" />
                        )}
                      </div>
                    </button>
                    {isOpen && (
                      <div className={`p-3 border-t ${isLight ? 'border-slate-100 bg-slate-50/40' : 'border-white/5 bg-black/10'}`}>
                        <div className="grid grid-cols-2 gap-3">
                          {araucoTextures.map(t => renderTextureButton(t))}
                          {araucoTextures.length < 2 && renderCatalogCard('Arauco')}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Rehau Rauvisio */}
              {rehauTextures.length > 0 && (() => {
                const selectedCount = rehauTextures.filter(t => isTextureSelected(t.url)).length;
                const isOpen = openFinishBrand === 'rehau';
                return (
                  <div className={`relative rounded-xl border overflow-hidden transition-all ${
                    isOpen
                      ? isLight ? 'bg-white border-orange-300/80 shadow-xs' : 'bg-white/[0.04] border-orange-500/45'
                      : isLight ? 'bg-white/95 border-slate-200/85' : 'bg-white/[0.03] border-white/10'
                  }`}>
                    {isOpen && (
                      <span aria-hidden="true" className="pointer-events-none absolute left-0 top-0 bottom-0 w-[3px] bg-orange-500 z-10" />
                    )}
                    <button
                      type="button"
                      onClick={() => toggleFinishBrand('rehau')}
                      aria-expanded={isOpen}
                      className={`w-full flex items-center justify-between px-3 py-2.5 text-left transition-colors cursor-pointer select-none ${
                        isOpen
                          ? (isLight ? 'bg-orange-50/45' : 'bg-orange-500/[0.07]')
                          : (isLight ? 'hover:bg-slate-50/70' : 'hover:bg-white/[0.03]')
                      }`}
                    >
                      <span className={`text-[10px] uppercase tracking-wider font-semibold truncate ${
                        isOpen
                          ? (isLight ? 'text-slate-900' : 'text-white')
                          : (isLight ? 'text-slate-600' : 'text-zinc-300')
                      }`}>
                        4. Rehau Rauvisio (Superficies Poliméricas)
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0 ml-2">
                        {selectedCount > 0 ? (
                          <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-md ${
                            isLight ? 'bg-orange-500/10 text-orange-700' : 'bg-orange-500/20 text-orange-300'
                          }`}>
                            {selectedCount} sel.
                          </span>
                        ) : (
                          <span className="text-[8.5px] font-mono font-bold px-1.5 py-0.5 rounded bg-purple-500/20 text-purple-400 border border-purple-500/30">
                            Tapacanto 1 mm
                          </span>
                        )}
                        {isOpen ? (
                          <ChevronDown size={14} strokeWidth={1.75} className="text-orange-500" />
                        ) : (
                          <ChevronRight size={14} strokeWidth={1.75} className="text-slate-400" />
                        )}
                      </div>
                    </button>
                    {isOpen && (
                      <div className={`p-3 border-t ${isLight ? 'border-slate-100 bg-slate-50/40' : 'border-white/5 bg-black/10'}`}>
                        <div className="grid grid-cols-2 gap-3">
                          {rehauTextures.map(t => renderTextureButton(t))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Abet */}
              {abetTextures.length > 0 && (() => {
                const selectedCount = abetTextures.filter(t => isTextureSelected(t.url)).length;
                const isOpen = openFinishBrand === 'abet';
                return (
                  <div className={`relative rounded-xl border overflow-hidden transition-all ${
                    isOpen
                      ? isLight ? 'bg-white border-orange-300/80 shadow-xs' : 'bg-white/[0.04] border-orange-500/45'
                      : isLight ? 'bg-white/95 border-slate-200/85' : 'bg-white/[0.03] border-white/10'
                  }`}>
                    {isOpen && (
                      <span aria-hidden="true" className="pointer-events-none absolute left-0 top-0 bottom-0 w-[3px] bg-orange-500 z-10" />
                    )}
                    <button
                      type="button"
                      onClick={() => toggleFinishBrand('abet')}
                      aria-expanded={isOpen}
                      className={`w-full flex items-center justify-between px-3 py-2.5 text-left transition-colors cursor-pointer select-none ${
                        isOpen
                          ? (isLight ? 'bg-orange-50/45' : 'bg-orange-500/[0.07]')
                          : (isLight ? 'hover:bg-slate-50/70' : 'hover:bg-white/[0.03]')
                      }`}
                    >
                      <span className={`text-[10px] uppercase tracking-wider font-semibold truncate ${
                        isOpen
                          ? (isLight ? 'text-slate-900' : 'text-white')
                          : (isLight ? 'text-slate-600' : 'text-zinc-300')
                      }`}>
                        5. Abet Laminati (HPL)
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0 ml-2">
                        {selectedCount > 0 ? (
                          <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-md ${
                            isLight ? 'bg-orange-500/10 text-orange-700' : 'bg-orange-500/20 text-orange-300'
                          }`}>
                            {selectedCount} sel.
                          </span>
                        ) : (
                          <span className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded bg-orange-500/20 text-orange-600 dark:text-orange-400 border border-orange-500/30">
                            Laminado HPL
                          </span>
                        )}
                        {isOpen ? (
                          <ChevronDown size={14} strokeWidth={1.75} className="text-orange-500" />
                        ) : (
                          <ChevronRight size={14} strokeWidth={1.75} className="text-slate-400" />
                        )}
                      </div>
                    </button>
                    {isOpen && (
                      <div className={`p-3 border-t flex flex-col gap-2.5 ${isLight ? 'border-slate-100 bg-slate-50/40' : 'border-white/5 bg-black/10'}`}>
                        {/* Sub-opción contextual en Abet Laminati: Trascara Balancer Blanco 0,9 mm */}
                        <div className={`p-2.5 rounded-xl border flex flex-col gap-1.5 ${
                          isLight ? 'bg-orange-50/70 border-orange-200' : 'bg-orange-500/10 border-orange-500/20'
                        }`}>
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex flex-col min-w-0">
                              <span className={`text-[11px] font-bold ${isLight ? 'text-slate-800' : 'text-zinc-200'}`}>
                                Trascara Balancer Blanco (0,9 mm)
                              </span>
                              <span className={`text-[9px] ${isLight ? 'text-slate-500' : 'text-zinc-400'}`}>
                                Equilibrio mecánico anti-alabeo para enchapes HPL
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                const current = activeCabinet.hplBalancer ?? globalStore.hplBalancer;
                                handleOverride('hplBalancer', !current);
                              }}
                              className={`text-[9px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-md transition-all cursor-pointer shrink-0 ${
                                (activeCabinet.hplBalancer ?? globalStore.hplBalancer)
                                  ? isLight
                                    ? 'bg-orange-500 text-black font-extrabold shadow-xs'
                                    : 'bg-orange-500 text-black font-extrabold shadow-[0_0_8px_rgba(249,115,22,0.4)]'
                                  : isLight
                                    ? 'bg-slate-200 text-slate-600 hover:bg-slate-300'
                                    : 'bg-white/10 text-zinc-400 hover:bg-white/20 hover:text-white'
                              }`}
                            >
                              {(activeCabinet.hplBalancer ?? globalStore.hplBalancer) ? 'Activado (0,9 mm)' : 'Mismo Diseño'}
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                          {abetTextures.map(t => renderTextureButton(t))}
                          {abetTextures.length < 2 && renderCatalogCard('Abet')}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Otras Texturas Oficiales de Proveedor */}
              {otherTextures.length > 0 && (() => {
                const selectedCount = otherTextures.filter(t => isTextureSelected(t.url)).length;
                const isOpen = openFinishBrand === 'other';
                return (
                  <div className={`relative rounded-xl border overflow-hidden transition-all ${
                    isOpen
                      ? isLight ? 'bg-white border-orange-300/80 shadow-xs' : 'bg-white/[0.04] border-orange-500/45'
                      : isLight ? 'bg-white/95 border-slate-200/85' : 'bg-white/[0.03] border-white/10'
                  }`}>
                    {isOpen && (
                      <span aria-hidden="true" className="pointer-events-none absolute left-0 top-0 bottom-0 w-[3px] bg-orange-500 z-10" />
                    )}
                    <button
                      type="button"
                      onClick={() => toggleFinishBrand('other')}
                      aria-expanded={isOpen}
                      className={`w-full flex items-center justify-between px-3 py-2.5 text-left transition-colors cursor-pointer select-none ${
                        isOpen
                          ? (isLight ? 'bg-orange-50/45' : 'bg-orange-500/[0.07]')
                          : (isLight ? 'hover:bg-slate-50/70' : 'hover:bg-white/[0.03]')
                      }`}
                    >
                      <span className={`text-[10px] uppercase tracking-wider font-semibold truncate ${
                        isOpen
                          ? (isLight ? 'text-slate-900' : 'text-white')
                          : (isLight ? 'text-slate-600' : 'text-zinc-300')
                      }`}>
                        6. Otras Terminaciones de Proveedor
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0 ml-2">
                        {selectedCount > 0 ? (
                          <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-md ${
                            isLight ? 'bg-orange-500/10 text-orange-700' : 'bg-orange-500/20 text-orange-300'
                          }`}>
                            {selectedCount} sel.
                          </span>
                        ) : (
                          <span className={`text-[10px] font-medium px-1.5 py-0.5 rounded-md ${
                            isLight ? 'bg-slate-100 text-slate-500' : 'bg-white/10 text-slate-400'
                          }`}>
                            {otherTextures.length}
                          </span>
                        )}
                        {isOpen ? (
                          <ChevronDown size={14} strokeWidth={1.75} className="text-orange-500" />
                        ) : (
                          <ChevronRight size={14} strokeWidth={1.75} className="text-slate-400" />
                        )}
                      </div>
                    </button>
                    {isOpen && (
                      <div className={`p-3 border-t ${isLight ? 'border-slate-100 bg-slate-50/40' : 'border-white/5 bg-black/10'}`}>
                        <div className="grid grid-cols-2 gap-3">
                          {otherTextures.map(t => renderTextureButton(t))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>
          </div>
        </AccordionSection>

        {/* Pie de acciones equilibrado */}
        <div className={`grid grid-cols-2 gap-2 pt-2 mt-1 border-t ${isLight ? 'border-slate-100' : 'border-white/10'}`}>
          <button 
            onClick={handleClearOverrides}
            className={`flex items-center justify-center gap-1.5 py-2.5 px-2.5 rounded-xl text-center cursor-pointer transition-all text-xs font-medium border ${
              isLight
                ? 'bg-white hover:bg-slate-50 border-slate-200/90 text-slate-700'
                : 'bg-white/[0.04] hover:bg-white/[0.08] border-white/10 text-slate-200'
            }`}
          >
            <RefreshCw size={13} strokeWidth={1.75} className="text-slate-400" />
            <span>Revertir Global</span>
          </button>
          <button 
            onClick={() => removeCabinet(activeCabinet.id)}
            className={`flex items-center justify-center gap-1.5 py-2.5 px-2.5 rounded-xl text-center cursor-pointer transition-all text-xs font-medium border ${
              isLight
                ? 'bg-rose-50/70 hover:bg-rose-100/80 border-rose-200/90 text-rose-600'
                : 'bg-rose-500/10 hover:bg-rose-500/20 border-rose-500/30 text-rose-400'
            }`}
          >
            <Trash2 size={13} strokeWidth={1.75} />
            <span>Eliminar Mueble</span>
          </button>
        </div>

        {/* Modal de Alerta de Stock para Módulo */}
        {moduleStockAlert && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs animate-in fade-in duration-200">
            <div className={`max-w-md w-full p-5 rounded-2xl border shadow-2xl space-y-4 ${
              isLight ? 'bg-white border-red-300 text-slate-800' : 'bg-zinc-900 border-red-500/50 text-white'
            }`}>
              <div className="flex items-start gap-3">
                <div className="p-2.5 bg-red-500/20 text-red-500 rounded-xl shrink-0 mt-0.5 border border-red-500/30">
                  <AlertTriangle size={24} />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold uppercase tracking-wider text-red-500">
                      Material Sin Stock
                    </h3>
                    <button
                      type="button"
                      onClick={() => setModuleStockAlert(null)}
                      className="text-zinc-400 hover:text-white p-1 rounded-lg cursor-pointer"
                    >
                      <X size={16} />
                    </button>
                  </div>
                  <p className="text-xs text-zinc-300 mt-1.5 leading-relaxed">
                    El decorativo <strong className="text-white">"{moduleStockAlert.textureName}"</strong> se encuentra agotado y registra <strong className="text-red-400">0 planchas</strong> disponibles en stock. No es posible aplicarlo a este módulo.
                  </p>
                </div>
              </div>
              <div className="flex justify-end pt-1">
                <button
                  type="button"
                  onClick={() => setModuleStockAlert(null)}
                  className="px-4 py-2 bg-red-500 hover:bg-red-600 text-white font-extrabold text-xs uppercase tracking-wider rounded-xl cursor-pointer transition-all shadow-md shadow-red-500/20"
                >
                  Entendido
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Modal de Advertencia de Ancho Mínimo por Accesorio Incorporado (ej. Basurero) */}
        {accessoryWidthAlert && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs animate-in fade-in duration-200">
            <div className={`max-w-md w-full p-5 rounded-2xl border shadow-2xl space-y-4 ${
              isLight ? 'bg-white border-amber-300 text-slate-800' : 'bg-zinc-900 border-amber-500/50 text-white'
            }`}>
              <div className="flex items-start gap-3">
                <div className="p-2.5 bg-amber-500/20 text-amber-500 rounded-xl shrink-0 mt-0.5 border border-amber-500/30">
                  <AlertTriangle size={24} />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className={`text-sm font-bold uppercase tracking-wider ${
                      isLight ? 'text-amber-700' : 'text-amber-400'
                    }`}>
                      {accessoryWidthAlert.mode === 'reduce_blocked'
                        ? 'Medida Mínima Alcanzada'
                        : accessoryWidthAlert.mode === 'exceed_blocked'
                          ? 'Medida Máxima Alcanzada'
                          : 'Medidas Incompatibles para Accesorio'}
                    </h3>
                    <button
                      type="button"
                      onClick={() => setAccessoryWidthAlert(null)}
                      className={`p-1 rounded-lg cursor-pointer ${
                        isLight ? 'text-slate-400 hover:text-slate-700' : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      <X size={16} />
                    </button>
                  </div>
                  <p className={`text-xs mt-1.5 leading-relaxed ${
                    isLight ? 'text-slate-600' : 'text-zinc-300'
                  }`}>
                    {accessoryWidthAlert.mode === 'reduce_blocked' ? (
                      <>
                        No se puede reducir más {accessoryWidthAlert.dimensionLabel || 'el ancho del mueble'} porque tiene incorporado{' '}
                        <strong className={isLight ? 'text-slate-900' : 'text-white'}>
                          {accessoryWidthAlert.accessoryName}
                        </strong>{' '}
                        (medida de ficha técnica{' '}
                        <strong className={isLight ? 'text-slate-900' : 'text-white'}>{accessoryWidthAlert.accessoryWidthMm} mm</strong>). El mínimo permitido para este módulo es{' '}
                        <strong className={isLight ? 'text-amber-700' : 'text-amber-400'}>
                          {accessoryWidthAlert.minOuterWidthMm} mm
                        </strong>
                        . Para reducirlo aún más, primero retira el accesorio en la sección de Accesorios.
                      </>
                    ) : accessoryWidthAlert.mode === 'exceed_blocked' ? (
                      <>
                        No se puede aumentar más {accessoryWidthAlert.dimensionLabel || 'el alto total del mueble'} porque tiene incorporado{' '}
                        <strong className={isLight ? 'text-slate-900' : 'text-white'}>
                          {accessoryWidthAlert.accessoryName}
                        </strong>{' '}
                        (altura interior máxima de eje{' '}
                        <strong className={isLight ? 'text-slate-900' : 'text-white'}>{accessoryWidthAlert.accessoryWidthMm} mm</strong>). El máximo permitido para este módulo es{' '}
                        <strong className={isLight ? 'text-amber-700' : 'text-amber-400'}>
                          {accessoryWidthAlert.minOuterWidthMm} mm
                        </strong>
                        . Para aumentarlo aún más, primero retira el accesorio en la sección de Accesorios.
                      </>
                    ) : accessoryWidthAlert.issues && accessoryWidthAlert.issues.length > 0 ? (
                      <>
                        No se puede incorporar{' '}
                        <strong className={isLight ? 'text-slate-900' : 'text-white'}>
                          {accessoryWidthAlert.accessoryName}
                        </strong>{' '}
                        porque las medidas actuales del módulo no cumplen la ficha técnica:
                        <span className="block mt-1.5 space-y-0.5">
                          {accessoryWidthAlert.issues.map((issue, idx) => (
                            <span key={idx} className="block">• {issue}</span>
                          ))}
                        </span>
                      </>
                    ) : (
                      <>
                        No se puede incorporar{' '}
                        <strong className={isLight ? 'text-slate-900' : 'text-white'}>
                          {accessoryWidthAlert.accessoryName}
                        </strong>{' '}
                        (ancho físico fijo de <strong className={isLight ? 'text-slate-900' : 'text-white'}>{accessoryWidthAlert.accessoryWidthMm} mm</strong>) porque el ancho actual del mueble es{' '}
                        <strong className={isLight ? 'text-slate-900' : 'text-white'}>
                          {accessoryWidthAlert.currentWidthMm} mm
                        </strong>
                        . Aumenta el ancho del módulo a al menos{' '}
                        <strong className={isLight ? 'text-amber-700' : 'text-amber-400'}>
                          {accessoryWidthAlert.minOuterWidthMm} mm
                        </strong>{' '}
                        para poder instalarlo.
                      </>
                    )}
                  </p>
                </div>
              </div>
              <div className="flex justify-end pt-1">
                <button
                  type="button"
                  onClick={() => setAccessoryWidthAlert(null)}
                  className="px-4 py-2 bg-amber-500 hover:bg-amber-600 text-black font-extrabold text-xs uppercase tracking-wider rounded-xl cursor-pointer transition-all shadow-md shadow-amber-500/20"
                >
                  Entendido
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

