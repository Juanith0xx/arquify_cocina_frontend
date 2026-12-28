import React, { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { useKitchenStore, CabinetType, getCabinetLabel } from '../store/kitchenStore';
import { useStore } from '../store';
import { TexturesSection } from '../components/TexturesSection';
import { KitchenBlueprint, KitchenBlueprintExternalCommand } from '../components/KitchenBlueprint';
import { exportKitchenToExcel } from '../utils/kitchenExcelGenerator';
import { exportKitchenPDF } from '../utils/kitchenPdfGenerator';
import { exportKitchenLabelsPDF } from '../utils/kitchenLabelsPdfGenerator';
import { exportClientQuotePdf, exportB2BQuoteExcel, QuoteExportMetadata } from '../utils/kitchenQuoteExporter';
import {
  downloadKitchenBimZip,
  downloadKitchenIfcFile,
  downloadKitchenObjFile,
  downloadKitchen3dDxfFile,
  BimExportOptions,
} from '../utils/cadBimExport';
import {
  AiBackofficeTab,
  AiUiAction,
  AiUiContext,
  AiUiModalId,
} from '../utils/kitchenAiExecutor';
import { FileSpreadsheet, FileText, RotateCcw, QrCode, Loader2 } from 'lucide-react';
import { KitchenScene } from '../components/kitchen/KitchenScene';
import { RoomPlannerModal } from '../components/kitchen/RoomPlannerModal';
import { ResetConfirmModal } from '../components/kitchen/ResetConfirmModal';
import { RoomFinishesSection } from '../components/kitchen/RoomFinishesSection';
import { IslandBackPanelConfigSection } from '../components/kitchen/IslandBackPanelConfigSection';
import { AuxiliaryCountertopPanel } from '../components/kitchen/AuxiliaryCountertopPanel';
import {
  getAvailableRunsForAuxCountertop,
  inspectIslandFlushRequirementForAuxL,
} from '../utils/auxiliaryCountertopGeometry';
import { KitchenModuleContextMenu } from '../components/kitchen/KitchenModuleContextMenu';
import { SaveProjectModal } from '../components/common/SaveProjectModal';
import { CountertopConfigModal } from '../components/kitchen/CountertopConfigModal';
import { GolaRegruesoIncompatibilityModal } from '../components/kitchen/GolaRegruesoIncompatibilityModal';
import { AuxCountertopIslandFlushModal } from '../components/kitchen/AuxCountertopIslandFlushModal';
import { KitchenB2BQuoteModal } from '../components/kitchen/KitchenB2BQuoteModal';
import { QuoteServiceEditorPopover } from '../components/kitchen/QuoteServiceEditorPopover';
import { PURCHASE_SERVICE_MODE_META } from '../types/purchaseQuote';
import { ExportBimModal } from '../components/kitchen/ExportBimModal';
import { KitchenArQrModal } from '../components/kitchen/KitchenArQrModal';
import { calculatePolygonArea } from '../utils/roomGeometry';
import { KitchenMepPanel } from '../components/kitchen/KitchenMepPanel';
import { detectMepClashes } from '../utils/mepClashDetection';
import { resolvePlacement, getCabinetSpecsFromTool, findSmartWallPlacement, getWallInteriorSpan, constrainInsideRoomAndWalls, getCabinetCoverExtents, checkCabinetPairCollision } from '../utils/kitchenCollision';
import { ArrowLeft, ArrowRight, ArrowUp, ArrowDown, Box, Square, Move3D, PenTool, LayoutGrid, Trash2, RotateCw, Undo2, Redo2, Flame, Refrigerator, Flower2, Utensils, Armchair, Info, Sparkles, Maximize2, Layers, Palette, ListOrdered, Save, Columns, Sliders, Sun, Moon, Wine, Wind, Wrench, DollarSign, Calculator, ChevronDown, ChevronRight, ChevronLeft, Globe, Ruler, Menu, X, MoreVertical, Download, Camera, PanelLeft, PanelRight, Search, Lock, Eye, User, CheckSquare, AlertTriangle } from 'lucide-react';
import { HandlesSection } from '../components/kitchen/HandlesSection';
import { useAdminStore } from '../store/adminStore';
import { useSupabaseAuthStore } from '../store/supabaseAuthStore';
import { resolveUserPlanAccess } from '../types/subscriptionPlans';
import { AdminBackofficeModal } from '../components/admin/AdminBackofficeModal';
import { exportKitchenCommercialPdf } from '../utils/kitchenCommercialPdfGenerator';
import { calculateKitchenDualQuote } from '../utils/kitchenB2BPricing';
import { buildKitchenProjectData } from '../utils/projectSnapshot';
import { HANDLE_CATALOG, FINISH_LABELS, FINISH_HEX, HandleModelId, HandleFinish } from '../types/handle';
import { getAccessoryDimensionBoundsMm } from '../types/accessories';

import { DecorationSection } from '../components/kitchen/DecorationSection';
import { NanoBananaRenderModal } from '../components/common/NanoBananaRenderModal';
import { KitchenAiChatPanel } from '../components/kitchen/KitchenAiChatPanel';
import { StudioRenderModal } from '../components/common/StudioRenderModal';
import { StudioRenderProvider } from '../components/common/StudioRenderContext';
import { ModuleHoverPreviewPopup, HoveredModulePreview } from '../components/kitchen/ModuleHoverPreviewPopup';
import { LiquidGlassPill, getLiquidGlassHoverSurfaceClass } from '../components/common/LiquidGlassHover';

const sectionTitle = "text-xs uppercase tracking-wider text-orange-400 font-bold mb-3 mt-4 first:mt-0";
const labelClass = "text-xs uppercase tracking-wider text-slate-300 font-semibold";
const btnClass = "w-full py-2 px-3 bg-white/5 border border-white/10 rounded-lg text-center cursor-pointer hover:border-orange-500/50 hover:bg-white/10 transition-colors text-xs font-medium text-slate-300";
const activeBtnClass = "w-full py-2 px-3 bg-orange-500/20 border border-orange-500 rounded-lg text-center cursor-pointer text-orange-400 transition-colors text-xs font-bold shadow-[0_0_10px_rgba(249,115,22,0.15)]";

export const DIMENSION_LEVEL_DATA: Record<number, { title: string; shortLabel: string; desc: string }> = {
  1: { title: '1. Totales por Grupo', shortLabel: 'Totales', desc: 'Largo total por volumen (Base, Aéreos, Isla, Torres, Nave) y muros' },
  2: { title: '2. Módulos y Totales', shortLabel: 'Módulos', desc: 'Ancho de cada módulo (1ª línea) y largo total por grupo escalonado (2ª línea)' },
  3: { title: '3. Espacios y Muros', shortLabel: 'Espacios', desc: 'Distancias a muros, pasillo Isla-Base, altura Cubierta-Aéreo y vanos' },
  4: { title: '4. Identificación Módulos', shortLabel: 'ID MOD', desc: 'Etiquetas escalonadas por mueble (MOD N° · Nombre y ancho)' },
  5: { title: '5. Frentes y Cajones', shortLabel: 'Frentes', desc: 'Ancho/alto de puertas, zonas ciegas y altura de frentes de cajón' },
  6: { title: '6. Vista Completa', shortLabel: 'Completo', desc: 'Resumen técnico ordenado: muros, totales por grupo, módulos y espacios' },
};

const ToggleBtn = ({ active, onClick, label, isLight }: { active: boolean, onClick: () => void, label: string, isLight?: boolean }) => (
  <button 
    onClick={onClick} 
    className={
      active 
        ? isLight
          ? "w-full py-1.5 px-3 bg-orange-500/12 text-orange-700 border border-orange-400/70 rounded-xl text-center cursor-pointer transition-all text-xs font-semibold shadow-[inset_0_1px_1px_rgba(255,255,255,0.85)] hover:bg-orange-500/18"
          : "w-full py-1.5 px-3 bg-orange-500/20 border border-orange-500/70 rounded-xl text-center cursor-pointer text-orange-300 transition-all text-xs font-semibold shadow-[0_0_10px_rgba(249,115,22,0.15),inset_0_1px_1px_rgba(255,255,255,0.16)] hover:bg-orange-500/28"
        : `w-full py-1.5 px-3 border rounded-xl text-center cursor-pointer transition-all text-xs font-medium ${getLiquidGlassHoverSurfaceClass(Boolean(isLight))}`
    }
  >
    {label}
  </button>
);

const SliderControl = ({ label, value, min, max, step = 1, unit = "", onChange, isLight }: { label: string, value: number, min: number, max: number, step?: number, unit?: string, onChange: (val: number) => void, isLight?: boolean }) => {
  const safeVal = value || 0;
  const pct = max > min ? Math.max(0, Math.min(100, ((safeVal - min) / (max - min)) * 100)) : 0;
  return (
    <div className="flex flex-col gap-2 mb-3">
      <div className={`flex justify-between items-center text-xs ${isLight ? 'text-slate-600' : 'text-slate-300'}`}>
        <span className={isLight ? "font-medium text-slate-600" : "font-medium text-slate-300"}>{label}</span>
        <span className={`font-semibold tabular-nums text-xs ${isLight ? 'text-slate-900' : 'text-white'}`}>{safeVal}{unit}</span>
      </div>
      <input 
        type="range" 
        min={min} 
        max={max} 
        step={step}
        value={safeVal} 
        onChange={(e) => onChange(Number(e.target.value))}
        style={{
          background: `linear-gradient(to right, #f97316 0%, #f97316 ${pct}%, ${isLight ? '#e2e8f0' : 'rgba(255,255,255,0.14)'} ${pct}%, ${isLight ? '#e2e8f0' : 'rgba(255,255,255,0.14)'} 100%)`
        }}
        className={`w-full arquify-range ${isLight ? '' : 'arquify-range-dark'}`}
      />
    </div>
  );
};

export function KitchenConfigurator({ onNavigate }: { onNavigate: () => void }) {
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    try {
      const saved = localStorage.getItem('arquify_kitchen_theme');
      return saved === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });

  const toggleTheme = () => {
    const nextTheme = theme === 'dark' ? 'light' : 'dark';
    setTheme(nextTheme);
    try {
      localStorage.setItem('arquify_kitchen_theme', nextTheme);
    } catch {
      // ignore
    }
  };

  const isLight = theme === 'light';

  const { viewMode, setViewMode, toolMode, setToolMode, cabinets, addCabinet, activeCabinetId, updateCabinet, removeCabinet, setActiveCabinet, applyGlobalTexture, showSocle, setShowSocle, socleFinish, setSocleFinish, socleHeight, setSocleHeight, roomConfig, setRoomPlannerOpen, walls, architecturalElements, activeArchElementId, addArchitecturalElement, updateArchitecturalElement, removeArchitecturalElement, setActiveArchElement, activeWallId, updateWall, removeWall, setActiveWall, golaSystem, setGolaSystem, countertopConfig, setCountertopConfig, qstoneCatalog, islandBackConfig, setIslandBackConfig, auxiliaryCountertops, activeAuxCountertopId, addAuxiliaryCountertop, removeAuxiliaryCountertop, setActiveAuxCountertopId, mepPoints, handleConfig, spaceDecoration, undo, redo, canUndo, canRedo, multiSelectMode, selectedCabinetIds, setMultiSelectMode, toggleCabinetSelection, setSelectedCabinetIds, clearMultiSelection, updateCabinetsBatch, removeCabinetsBatch } = useKitchenStore();

  const [isBackofficeOpen, setIsBackofficeOpen] = useState(false);
  const [backofficeInitialTab, setBackofficeInitialTab] = useState<AiBackofficeTab | undefined>(undefined);
  const [blueprintCommand, setBlueprintCommand] = useState<KitchenBlueprintExternalCommand | null>(null);
  const livePriceDisplayMode = useAdminStore((state) => state.livePriceDisplayMode);
  const liveSaleMarginPercent = useAdminStore((state) => state.liveSaleMarginPercent);
  const liveSaleMarginFurniturePercent = useAdminStore((state) => state.liveSaleMarginFurniturePercent);
  const liveSaleMarginCountertopPercent = useAdminStore((state) => state.liveSaleMarginCountertopPercent);
  const differentiateMargins = useAdminStore((state) => state.differentiateMargins);
  const quoteServiceConfig = useAdminStore((state) => state.quoteServiceConfig);
  const manufacturingRates = useAdminStore((state) => state.manufacturingRates);
  const liveSupplies = useAdminStore((state) => state.supplies);
  const liveTextures = useAdminStore((state) => state.textures);
  const liveCurrentUser = useAdminStore((state) => state.currentUser);
  const liveSupabaseUser = useSupabaseAuthStore((state) => state.user);
  const livePlanAccess = resolveUserPlanAccess({
    currentUser: liveCurrentUser,
    supabaseUser: liveSupabaseUser,
  });
  const isLiveFreeUser = !livePlanAccess.canEditPriceMargins;
  const liveThickness = useStore((s) => s.thickness);
  const liveStructColor = useStore((s) => s.structureColor);
  const liveStructMat = useStore((s) => s.structureMaterial);
  const liveDoorColor = useStore((s) => s.doorColor);
  const liveDoorMat = useStore((s) => s.doorMaterial);
  const liveDrawerFrontColor = useStore((s) => s.drawerFrontColor);
  const liveDrawerFrontMat = useStore((s) => s.drawerFrontMaterial);
  const liveBackMat = useStore((s) => s.backMaterial);
  const liveBackThick = useStore((s) => s.backThickness);
  const liveHplBalancer = useStore((s) => s.hplBalancer);
  const liveAssembly = useStore((s) => s.assemblyType);
  const liveDrawerAssembly = useStore((s) => s.drawerAssemblyType);
  const liveDrawerHw = useStore((s) => s.drawerHardware);
  const liveEdgeCab = useStore((s) => s.edgeBandingThicknessCabinets);
  const liveEdgeFront = useStore((s) => s.edgeBandingThicknessFronts);

  // Cálculo reactivo en vivo del costo de fabricación o valor de venta al cliente (unificado para el cliente)
  const livePriceQuote = useMemo(() => {
    const effectiveDisplayMode = isLiveFreeUser ? 'sale' : livePriceDisplayMode;
    if (effectiveDisplayMode === 'none') return null;
    const shortModeLabel =
      PURCHASE_SERVICE_MODE_META[quoteServiceConfig.serviceMode]?.shortLabel || 'Cotización';
    if (!cabinets || cabinets.length === 0) {
      return {
        formatted: '$0',
        mode: effectiveDisplayMode,
        shortModeLabel,
      };
    }
    const marginFurniture = differentiateMargins
      ? liveSaleMarginFurniturePercent
      : liveSaleMarginPercent;
    const marginCountertop = differentiateMargins
      ? liveSaleMarginCountertopPercent
      : liveSaleMarginPercent;

    const quote = calculateKitchenDualQuote(
      marginFurniture,
      0,
      cabinets,
      marginCountertop,
      quoteServiceConfig
    );
    if (isLiveFreeUser) {
      return {
        formatted: `$${(quote.freeUserTotalBrutoClp || 0).toLocaleString('es-CL')}`,
        mode: 'sale' as const,
        shortModeLabel,
      };
    }
    if (effectiveDisplayMode === 'cost') {
      return {
        formatted: `$${(quote.proUserTotalBrutoClp || 0).toLocaleString('es-CL')}`,
        mode: 'cost' as const,
        shortModeLabel,
      };
    }
    return {
      formatted: `$${(quote.totalPvpBrutoClp || 0).toLocaleString('es-CL')}`,
      mode: 'sale' as const,
      shortModeLabel,
    };
  }, [
    isLiveFreeUser,
    livePriceDisplayMode,
    liveSaleMarginPercent,
    liveSaleMarginFurniturePercent,
    liveSaleMarginCountertopPercent,
    differentiateMargins,
    quoteServiceConfig,
    manufacturingRates,
    liveSupplies,
    liveTextures,
    cabinets,
    countertopConfig,
    auxiliaryCountertops,
    roomConfig,
    walls,
    golaSystem,
    showSocle,
    socleFinish,
    socleHeight,
    handleConfig,
    islandBackConfig,
    spaceDecoration,
    liveThickness,
    liveStructColor,
    liveStructMat,
    liveDoorColor,
    liveDoorMat,
    liveDrawerFrontColor,
    liveDrawerFrontMat,
    liveBackMat,
    liveBackThick,
    liveHplBalancer,
    liveAssembly,
    liveDrawerAssembly,
    liveDrawerHw,
    liveEdgeCab,
    liveEdgeFront,
  ]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (['INPUT', 'TEXTAREA'].includes((e.target as HTMLElement)?.tagName)) return;
      if ((e.ctrlKey || e.metaKey) && (e.key === 'z' || e.key === 'Z') && !e.shiftKey) {
        e.preventDefault();
        undo();
      } else if ((e.ctrlKey || e.metaKey) && (((e.key === 'z' || e.key === 'Z') && e.shiftKey) || e.key === 'y' || e.key === 'Y')) {
        e.preventDefault();
        redo();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [undo, redo]);
  const [openAccordions, setOpenAccordions] = useState<Record<string, boolean>>({
    gola: false,
    socle: false,
    handles: false,
    tapacantos: false,
    assembly: false,
    view: false,
    islandBack: false,
    roomFinishes: false,
    globalDecoratives: false,
  });

  const effectiveWalls = useMemo(() => {
    return walls && walls.length > 0 ? walls : (roomConfig?.vertices && roomConfig.vertices.length >= 3 ? roomConfig.vertices.map((v, i, arr) => {
      const next = arr[(i + 1) % arr.length];
      return { id: `wall_v_${i}`, start: [v.x, v.y] as [number, number], end: [next.x, next.y] as [number, number], thickness: 20, height: 240 };
    }) : []);
  }, [walls, roomConfig]);

  const handleInsertModule = (tool: string) => {
    setViewMode('3d');

    if (tool.startsWith('place_arch_')) {
      setToolMode(tool as any);
      return;
    }

    const state = useKitchenStore.getState();
    const currentCabinets = state.cabinets;
    const effectiveWalls = state.walls && state.walls.length > 0 ? state.walls : (state.roomConfig?.vertices && state.roomConfig.vertices.length >= 3 ? state.roomConfig.vertices.map((v, i, arr) => {
      const next = arr[(i + 1) % arr.length];
      return { id: `wall_v_${i}`, start: [v.x, v.y] as [number, number], end: [next.x, next.y] as [number, number], thickness: 20, height: 240 };
    }) : []);

    const specs = getCabinetSpecsFromTool(tool, currentCabinets);
    const newId = `cab_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`;

    const placement = findSmartWallPlacement(
      specs,
      currentCabinets,
      effectiveWalls,
      state.roomConfig?.vertices,
      state.architecturalElements,
      state.spaceDecoration?.wallDecorations,
      useAdminStore.getState().textures
    );

    const effectiveType = placement.dockedAsPeninsula ? 'island' : specs.type;

    state.addCabinet({
      id: newId,
      name: specs.name,
      type: effectiveType,
      variant: specs.variant,
      width: specs.width,
      height: specs.height,
      depth: specs.depth,
      position: placement.position,
      rotation: placement.rotation,
      material: currentCabinets[0]?.material || 'melamina_blanco',
      shelvesCount: specs.shelvesCount !== undefined ? specs.shelvesCount : (specs.type === 'wall' ? 2 : (specs.type === 'tall' ? 4 : (specs.type === 'closet' ? 2 : 1))),
      drawersCount: specs.drawersCount,
      hasHanger: specs.hasHanger,
      hasDoors: specs.hasDoors,
      innerDrawers: specs.innerDrawers,
      ...(specs.blindWidth !== undefined ? { blindWidth: specs.blindWidth } : {}),
      ...(specs.cornerFillerFront !== undefined ? { cornerFillerFront: specs.cornerFillerFront } : {}),
      ...(specs.cornerFillerReturn !== undefined ? { cornerFillerReturn: specs.cornerFillerReturn } : {}),
      ...(specs.isPeninsulaConnector ? {
        isPeninsulaConnector: true,
        peninsulaConnectorMode: specs.peninsulaConnectorMode || 'exterior_door',
        peninsulaBackSide: placement.peninsulaBackSide ?? specs.peninsulaBackSide ?? 'right',
      } : {}),
      ...(specs.overFridgeFrontType ? { overFridgeFrontType: specs.overFridgeFrontType } : {}),
      ...(specs.leftCoverPanel ? { leftCoverPanel: specs.leftCoverPanel } : {}),
      ...(specs.rightCoverPanel ? { rightCoverPanel: specs.rightCoverPanel } : {}),
      openAction: false,
    });

    if (tool === 'place_base_sink_2_doors' || tool === 'place_island_sink_2_doors') {
      const currentSink = state.countertopConfig.sinkModel !== 'none' ? state.countertopConfig.sinkModel : 'alfa_onec_3018';
      state.setCountertopSink(currentSink, newId);
    } else if (tool === 'place_base_cooktop_3_drawers' || tool === 'place_island_cooktop_3_drawers') {
      const currentCooktop = state.countertopConfig.cooktopModel !== 'none' ? state.countertopConfig.cooktopModel : 'fdv_design_60';
      state.setCountertopCooktop(currentCooktop, newId);
    }

    state.setActiveCabinet(newId);
    state.setToolMode('select');
  };

  const handleInsertAuxiliaryCountertop = (shape: 'straight' | 'l_shape') => {
    setViewMode('3d');
    const state = useKitchenStore.getState();
    const runs = getAvailableRunsForAuxCountertop(
      state.cabinets,
      state.countertopConfig,
      state.walls,
      state.architecturalElements,
      state.roomConfig,
      state.islandBackConfig
    );
    if (runs.length === 0) {
      alert('Primero agrega al menos un Mueble Base o una Isla en la escena para adherir una Cubierta Auxiliar.');
      return;
    }
    if (shape === 'l_shape') {
      const flushCheck = inspectIslandFlushRequirementForAuxL(
        runs[0],
        state.countertopConfig,
        state.islandBackConfig
      );
      if (flushCheck?.needsFlushAdjustment) {
        state.setAuxIslandFlushAlert({
          isOpen: true,
          action: 'insert',
          ...flushCheck,
        });
        return;
      }
    }
    addAuxiliaryCountertop(shape, runs[0].id);
    setIsRightSidebarCollapsed(false);
    setRightTab('module');
  };

  const [moduleAccordions, setModuleAccordions] = useState<Record<string, boolean>>({
    bases: false,
    torres: false,
    murales: false,
    isla: false,
    cubierta_auxiliar: false,
    closets: false,
    arch: false,
    deco: false,
  });

  const toggleModuleAccordion = (key: string) => {
    setModuleAccordions(prev => {
      const isCurrentlyOpen = !!prev[key];
      return {
        bases: false,
        torres: false,
        murales: false,
        isla: false,
        cubierta_auxiliar: false,
        closets: false,
        arch: false,
        deco: false,
        [key]: !isCurrentlyOpen,
      };
    });
  };

  const toggleAccordion = (key: string) => {
    setOpenAccordions(prev => {
      const isCurrentlyOpen = !!prev[key];
      return {
        gola: false,
        socle: false,
        handles: false,
        tapacantos: false,
        assembly: false,
        view: false,
        islandBack: false,
        roomFinishes: false,
        globalDecoratives: false,
        [key]: !isCurrentlyOpen,
      };
    });
  };
  const [isResetModalOpen, setIsResetModalOpen] = useState(false);
  const [isSaveModalOpen, setIsSaveModalOpen] = useState(false);
  const [saveModalReason, setSaveModalReason] = useState<'manual' | 'render_required' | 'unsaved_reminder'>('manual');
  const [hasShownUnsavedReminder, setHasShownUnsavedReminder] = useState(false);
  const activeProjectId = useAdminStore((state) => state.activeProjectId);
  const savedProjects = useAdminStore((state) => state.projects);
  const isCurrentProjectSaved = Boolean(
    activeProjectId && savedProjects.some((p) => p.id === activeProjectId && p.type === 'kitchen')
  );
  const isSaveModalOpenRef = React.useRef(isSaveModalOpen);
  isSaveModalOpenRef.current = isSaveModalOpen;
  const hasUnsavedKitchenDesign =
    !isCurrentProjectSaved && (cabinets.length > 0 || architecturalElements.length > 0);
  const [isCountertopModalOpen, setIsCountertopModalOpen] = useState(false);
  const [isB2BQuoteOpen, setIsB2BQuoteOpen] = useState(false);
  const [isQuoteEditorOpen, setIsQuoteEditorOpen] = useState(false);
  const [isBimModalOpen, setIsBimModalOpen] = useState(false);
  const [isArModalOpen, setIsArModalOpen] = useState(false);
  const [isNanoBananaModalOpen, setIsNanoBananaModalOpen] = useState(false);

  useEffect(() => {
    if (!hasUnsavedKitchenDesign || hasShownUnsavedReminder) return;
    const timer = window.setTimeout(() => {
      setHasShownUnsavedReminder(true);
      if (!isSaveModalOpenRef.current) {
        setSaveModalReason('unsaved_reminder');
        setIsSaveModalOpen(true);
      }
    }, 2 * 60 * 1000);
    return () => window.clearTimeout(timer);
  }, [hasUnsavedKitchenDesign, hasShownUnsavedReminder]);

  const openRenderOrPromptSave = () => {
    if (!isCurrentProjectSaved) {
      setSaveModalReason('render_required');
      setIsSaveModalOpen(true);
      return false;
    }
    setIsNanoBananaModalOpen(true);
    return true;
  };
  const [isAiChatOpen, setIsAiChatOpen] = useState(false);
  const [aiChatResetKey, setAiChatResetKey] = useState(0);
  const [isStudioRenderModalOpen, setIsStudioRenderModalOpen] = useState(false);
  const [isExportingLabels, setIsExportingLabels] = useState(false);
  const [leftTab, setLeftTab] = useState<'modules' | 'placed'>('modules');
  const [moduleSearchQuery, setModuleSearchQuery] = useState('');
  const [hoveredModulePreview, setHoveredModulePreview] = useState<HoveredModulePreview | null>(null);
  const [rightTab, setRightTab] = useState<'module' | 'materials' | 'engineering' | 'mep' | 'decoration'>('materials');
  const [activeMobileTab, setActiveMobileTab] = useState<'catalog' | 'module' | 'materials' | 'engineering' | 'mep' | 'scene' | 'decoration'>('catalog');
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isLeftSidebarCollapsed, setIsLeftSidebarCollapsed] = useState(false);
  const [isRightSidebarCollapsed, setIsRightSidebarCollapsed] = useState(false);
  const moduleSearchInputRef = React.useRef<HTMLInputElement>(null);
  const [hoveredLeftCategoryId, setHoveredLeftCategoryId] = useState<string | null>(null);
  const [hoveredSceneItemId, setHoveredSceneItemId] = useState<string | null>(null);
  const [hoveredRailItem, setHoveredRailItem] = useState<{
    id: string;
    label: string;
    badge?: string | number;
    top: number;
    left: number;
  } | null>(null);

  useEffect(() => {
    if (!isLeftSidebarCollapsed) {
      setHoveredRailItem(null);
    } else {
      setHoveredLeftCategoryId(null);
      setHoveredSceneItemId(null);
      setHoveredModulePreview(null);
    }
  }, [isLeftSidebarCollapsed]);

  const expandSidebarToCategory = (categoryKey: string) => {
    setHoveredRailItem(null);
    setLeftTab('modules');
    setIsLeftSidebarCollapsed(false);
    setModuleAccordions({
      bases: false,
      torres: false,
      murales: false,
      isla: false,
      cubierta_auxiliar: false,
      closets: false,
      arch: false,
      deco: false,
      [categoryKey]: true,
    });
  };

  const expandSidebarToSearch = () => {
    setHoveredRailItem(null);
    setLeftTab('modules');
    setIsLeftSidebarCollapsed(false);
    window.setTimeout(() => {
      moduleSearchInputRef.current?.focus();
    }, 220);
  };
  const [hoveredDockItemId, setHoveredDockItemId] = useState<string | null>(null);
  const [hoveredCotasLevel, setHoveredCotasLevel] = useState<number | null>(null);
  const [hoveredTopViewId, setHoveredTopViewId] = useState<'2d' | '3d' | 'ar' | null>(null);
  const [hoveredTopHistoryId, setHoveredTopHistoryId] = useState<'undo' | 'redo' | null>(null);
  const [hoveredTopAiId, setHoveredTopAiId] = useState<'render' | 'ettore' | null>(null);
  const [hoveredExportItemId, setHoveredExportItemId] = useState<string | null>(null);
  const [hoveredUserMenuItemId, setHoveredUserMenuItemId] = useState<string | null>(null);
  const [hoveredLeftTabId, setHoveredLeftTabId] = useState<'modules' | 'placed' | null>(null);
  const [hoveredRightTabId, setHoveredRightTabId] = useState<'module' | 'materials' | 'engineering' | 'mep' | 'decoration' | null>(null);
  const [hoveredEngOptionKey, setHoveredEngOptionKey] = useState<string | null>(null);
  const [hoveredRightAccordionId, setHoveredRightAccordionId] = useState<string | null>(null);
  const [hoveredRightRailItem, setHoveredRightRailItem] = useState<{
    id: string;
    label: string;
    badge?: string | number;
    top: number;
    right: number;
  } | null>(null);

  useEffect(() => {
    if (!isRightSidebarCollapsed) {
      setHoveredRightRailItem(null);
    } else {
      setHoveredRightAccordionId(null);
    }
  }, [isRightSidebarCollapsed]);

  const expandRightSidebarToTab = (tab: 'module' | 'materials' | 'engineering' | 'mep' | 'decoration') => {
    setHoveredRightRailItem(null);
    if (tab !== 'module') {
      if (activeCabinetId) setActiveCabinet(null);
      if (activeArchElementId) setActiveArchElement(null);
      if (activeWallId) setActiveWall(null);
      if (activeAuxCountertopId) setActiveAuxCountertopId(null);
    }
    setRightTab(tab);
    setIsRightSidebarCollapsed(false);
  };

  const expandRightSidebarToSection = (tab: 'materials' | 'engineering', accordionKey: string) => {
    setHoveredRightRailItem(null);
    if (activeCabinetId) setActiveCabinet(null);
    if (activeArchElementId) setActiveArchElement(null);
    if (activeWallId) setActiveWall(null);
    if (activeAuxCountertopId) setActiveAuxCountertopId(null);
    setRightTab(tab);
    setIsRightSidebarCollapsed(false);
    setOpenAccordions({
      gola: false,
      socle: false,
      handles: false,
      tapacantos: false,
      assembly: false,
      view: false,
      islandBack: false,
      roomFinishes: false,
      globalDecoratives: false,
      [accordionKey]: true,
    });
  };
  const [isExportMenuOpen, setIsExportMenuOpen] = useState(false);
  const exportMenuRef = React.useRef<HTMLDivElement>(null);
  const [isUserMenuOpen, setIsUserMenuOpen] = useState(false);
  const userMenuRef = React.useRef<HTMLDivElement>(null);
  const [isCotasPopoverOpen, setIsCotasPopoverOpen] = useState(false);
  const cotasPopoverRef = React.useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) {
        setIsExportMenuOpen(false);
      }
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
        setIsUserMenuOpen(false);
      }
      if (cotasPopoverRef.current && !cotasPopoverRef.current.contains(e.target as Node)) {
        setIsCotasPopoverOpen(false);
      }
    };
    if (isExportMenuOpen || isUserMenuOpen || isCotasPopoverOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isExportMenuOpen, isUserMenuOpen, isCotasPopoverOpen]);

  const [showIndividualMaterial, setShowIndividualMaterial] = useState(false);
  const globalState = useStore();
  const currentAreaM2 = calculatePolygonArea(roomConfig?.vertices || []);
  const activeArchElement = architecturalElements.find(el => el.id === activeArchElementId);
  const activeWall = walls.find(w => w.id === activeWallId && Boolean(w.isInterior || (!w.id.startsWith('wall_v_') && !/^wall_\d+_/.test(w.id))));

  const mepClashes = React.useMemo(() => {
    return detectMepClashes(mepPoints, cabinets, countertopConfig);
  }, [mepPoints, cabinets, countertopConfig]);

  const handleExportLabels = async () => {
    setIsExportingLabels(true);
    try {
      await exportKitchenLabelsPDF(cabinets, globalState);
    } catch (err) {
      console.error('Error al exportar etiquetas', err);
      alert('Error al generar las etiquetas de producción.');
    } finally {
      setIsExportingLabels(false);
    }
  };

  const { currentUser, isAuthenticated: isLocalAuth, logAccess } = useAdminStore();
  const supabaseUser = useSupabaseAuthStore((state) => state.user);
  const supabaseTenant = useSupabaseAuthStore((state) => state.tenant);
  const isAuthenticated = Boolean(isLocalAuth || supabaseUser);
  const planAccess = resolveUserPlanAccess({ currentUser, supabaseUser });
  const effectiveRole = planAccess.effectiveRole;
  const isFreeUser = planAccess.isFreePlan;
  const isSuperAdmin = planAccess.isSuperAdmin;
  const canAccessIndustrialOutputs = planAccess.canDownloadPlansAndQr;
  const isWhiteLabelUltra = planAccess.isWhiteLabelUltra;
  const whiteLabelLogoUrl = supabaseTenant?.logo_url?.trim() || '';
  const whiteLabelBrandName =
    supabaseTenant?.name?.trim() || currentUser?.tenant_name?.trim() || currentUser?.full_name?.trim() || 'Mi Estudio';

  const userAvatarKey = currentUser?.id
    ? `arquify_avatar_${currentUser.id}`
    : currentUser?.email
    ? `arquify_avatar_${currentUser.email.trim().toLowerCase()}`
    : supabaseUser?.id
    ? `arquify_avatar_${supabaseUser.id}`
    : null;

  const [userAvatarUrl, setUserAvatarUrl] = useState<string | null>(() => {
    if (currentUser?.avatar_url) return currentUser.avatar_url;
    if (supabaseUser?.avatar_url) return supabaseUser.avatar_url;
    if (userAvatarKey && typeof window !== 'undefined') {
      try {
        return localStorage.getItem(userAvatarKey);
      } catch {
        return null;
      }
    }
    return null;
  });
  const [hasAvatarError, setHasAvatarError] = useState(false);

  useEffect(() => {
    setHasAvatarError(false);
    if (currentUser?.avatar_url) {
      setUserAvatarUrl(currentUser.avatar_url);
      return;
    }
    if (supabaseUser?.avatar_url) {
      setUserAvatarUrl(supabaseUser.avatar_url);
      return;
    }
    if (userAvatarKey && typeof window !== 'undefined') {
      try {
        setUserAvatarUrl(localStorage.getItem(userAvatarKey));
        return;
      } catch {
        setUserAvatarUrl(null);
        return;
      }
    }
    setUserAvatarUrl(null);
  }, [currentUser?.avatar_url, supabaseUser?.avatar_url, userAvatarKey, isBackofficeOpen]);

  // Control de Acceso y Trazabilidad en Auditoría del Superadmin
  useEffect(() => {
    if (!isAuthenticated) {
      onNavigate();
      return;
    }

    logAccess({
      userId: currentUser?.id || supabaseUser?.id || 'guest',
      userName: currentUser?.full_name || supabaseUser?.full_name || 'Usuario',
      userEmail: currentUser?.email || supabaseUser?.email || 'usuario@sistema.cl',
      userPhone: currentUser?.phone,
      userRubro: currentUser?.rubro,
      userCity: currentUser?.city,
      userCommune: currentUser?.commune,
      module: 'Configurador de Cocinas 3D',
    });
  }, [isAuthenticated, currentUser, supabaseUser, logAccess, onNavigate]);

  // Descarga directa de Cotización y Ficha Comercial en PDF sin salir al Backoffice
  const handleDirectCommercialPdfDownload = () => {
    try {
      const state = useStore.getState();
      let screenshotUrl: string | undefined = undefined;
      try {
        const canvas = document.querySelector('canvas');
        if (canvas) {
          const origAspect = canvas.width / canvas.height;
          if (origAspect > 16 / 9) {
            const cropW = canvas.height * (16 / 9);
            const cropH = canvas.height;
            const cropX = (canvas.width - cropW) / 2;
            const tempCanvas = document.createElement('canvas');
            tempCanvas.width = cropW;
            tempCanvas.height = cropH;
            const ctx = tempCanvas.getContext('2d');
            if (ctx) {
              ctx.drawImage(canvas, cropX, 0, cropW, cropH, 0, 0, cropW, cropH);
              screenshotUrl = tempCanvas.toDataURL('image/png');
            } else {
              screenshotUrl = canvas.toDataURL('image/png');
            }
          } else {
            screenshotUrl = canvas.toDataURL('image/png');
          }
        }
      } catch (e) {
        console.warn('No se pudo capturar imagen del canvas 3D:', e);
      }

      const marginFurniture = differentiateMargins
        ? liveSaleMarginFurniturePercent
        : liveSaleMarginPercent;
      const marginCountertop = differentiateMargins
        ? liveSaleMarginCountertopPercent
        : liveSaleMarginPercent;
      const activeDualQuote = calculateKitchenDualQuote(
        marginFurniture,
        0,
        cabinets,
        marginCountertop,
        quoteServiceConfig
      );
      const pdfEstimatedNetoClp = isFreeUser
        ? activeDualQuote.freeUserTotalNetoClp
        : activeDualQuote.totalPvpNetoClp;

      exportKitchenCommercialPdf({
        projectName: 'Proyecto Cocina Integral 3D',
        cabinets,
        state: {
          ...state,
          showSocle,
          socleFinish,
          socleHeight,
          golaSystem,
          handleConfig,
        },
        countertopConfig,
        qstoneCatalog,
        userInfo: {
          fullName: currentUser?.full_name || 'Cliente Particular',
          email: currentUser?.email,
          phone: currentUser?.phone,
          rubro: currentUser?.rubro,
          city: quoteServiceConfig.city || currentUser?.city,
          commune: quoteServiceConfig.commune || currentUser?.commune,
          address: currentUser?.address,
        },
        screenshotUrl,
        estimatedTotalClp: pdfEstimatedNetoClp,
        serviceDetails: {
          serviceModeLabel: activeDualQuote.serviceModeLabel,
          region: quoteServiceConfig.region,
          city: quoteServiceConfig.city,
          commune: quoteServiceConfig.commune,
          propertyTypeLabel:
            quoteServiceConfig.propertyType === 'building' ? 'Edificio' : 'Casa',
          buildingAccessLabel:
            quoteServiceConfig.propertyType === 'building'
              ? quoteServiceConfig.buildingAccess === 'stairs'
                ? `Escalera · Piso ${quoteServiceConfig.buildingFloor || 2}`
                : `Ascensor · Piso ${quoteServiceConfig.buildingFloor || 2}`
              : 'Acceso directo',
          includeSiteMeasurement:
            quoteServiceConfig.serviceMode === 'fabricated_and_installed' &&
            quoteServiceConfig.includeSiteMeasurement,
          subtotalPreAssemblyClp: activeDualQuote.subtotalPreAssemblyClp,
          subtotalInstallationClp: activeDualQuote.subtotalInstallationClp,
          subtotalAccessSurchargeClp: activeDualQuote.subtotalAccessSurchargeClp,
          subtotalSiteMeasurementClp: activeDualQuote.subtotalSiteMeasurementClp,
        },
      });
    } catch (err) {
      console.error('Error al generar cotización comercial directa:', err);
      alert('Hubo un error al generar la cotización PDF.');
    }
  };

  // Requisito: Cuando se carguen los muebles, las cotas deben iniciar apagadas
  useEffect(() => {
    useStore.setState({ showDimensions: false });
  }, []);

  const isRoomPlannerOpen = useKitchenStore((s) => s.isRoomPlannerOpen);

  const aiUiContext = useMemo<AiUiContext>(() => {
    const openModals: AiUiModalId[] = [];
    if (isRoomPlannerOpen) openModals.push('room_planner');
    if (isCountertopModalOpen) openModals.push('countertop');
    if (isB2BQuoteOpen) openModals.push('b2b_quote');
    if (isBimModalOpen) openModals.push('bim_export');
    if (isNanoBananaModalOpen) openModals.push('nano_banana');
    if (isStudioRenderModalOpen) openModals.push('studio_render');
    if (isSaveModalOpen) openModals.push('save_project');
    if (isBackofficeOpen) openModals.push('backoffice');
    if (isResetModalOpen) openModals.push('reset_confirm');

    return {
      viewMode,
      theme,
      isBlueprintsOpen: globalState.isPrinting,
      canAccessIndustrialOutputs,
      leftTab,
      rightTab,
      showDimensions: globalState.showDimensions,
      dimensionLevel: globalState.dimensionLevel,
      openModals,
    };
  }, [
    viewMode,
    theme,
    globalState.isPrinting,
    globalState.showDimensions,
    globalState.dimensionLevel,
    canAccessIndustrialOutputs,
    leftTab,
    rightTab,
    isRoomPlannerOpen,
    isCountertopModalOpen,
    isB2BQuoteOpen,
    isBimModalOpen,
    isNanoBananaModalOpen,
    isStudioRenderModalOpen,
    isSaveModalOpen,
    isBackofficeOpen,
    isResetModalOpen,
  ]);

  const handleAiUiActions = async (
    actions: AiUiAction[]
  ): Promise<{ applied: string[]; warnings: string[] }> => {
    const applied: string[] = [];
    const warnings: string[] = [];

    const closeAllModals = () => {
      setRoomPlannerOpen(false);
      setIsCountertopModalOpen(false);
      setIsB2BQuoteOpen(false);
      setIsBimModalOpen(false);
      setIsArModalOpen(false);
      setIsNanoBananaModalOpen(false);
      setIsStudioRenderModalOpen(false);
      setIsSaveModalOpen(false);
      setIsBackofficeOpen(false);
      setIsResetModalOpen(false);
    };

    for (const action of actions) {
      if (!action || typeof action !== 'object') continue;

      switch (action.type) {
        case 'set_view_mode': {
          useStore.getState().setIsPrinting(false);
          setViewMode(action.mode === '2d' ? '2d' : '3d');
          applied.push(`Vista cambiada a modo ${action.mode === '2d' ? '2D' : '3D'}`);
          break;
        }

        case 'control_camera': {
          useStore.getState().setIsPrinting(false);
          if (useKitchenStore.getState().viewMode !== '3d') {
            setViewMode('3d');
          }
          window.dispatchEvent(
            new CustomEvent('arquify:kitchen-camera-command', { detail: action })
          );
          const presetLabels: Record<string, string> = {
            isometric_aerial: 'Vista isométrica aérea',
            aerial_top: 'Vista aérea cenital 3D',
            front: 'Vista frontal',
            back: 'Vista trasera',
            left: 'Vista lateral izquierda',
            right: 'Vista lateral derecha',
            eye_level: 'Vista altura peatonal',
            reset: 'Vista inicial restablecida',
          };
          const camParts: string[] = [];
          if (action.preset && presetLabels[action.preset]) {
            camParts.push(presetLabels[action.preset]);
          }
          if (action.wallLabel) {
            camParts.push(`Enfoque a Muro ${String(action.wallLabel).toUpperCase()}`);
          }
          if (typeof action.deltaAzimuthDeg === 'number' && action.deltaAzimuthDeg !== 0) {
            camParts.push(
              `Giro ${Math.abs(Math.round(action.deltaAzimuthDeg))}° a la ${action.deltaAzimuthDeg > 0 ? 'derecha' : 'izquierda'}`
            );
          }
          if (typeof action.deltaElevationDeg === 'number' && action.deltaElevationDeg !== 0) {
            camParts.push(
              `${action.deltaElevationDeg > 0 ? 'Elevación +' : 'Descenso '}${Math.round(action.deltaElevationDeg)}°`
            );
          }
          if (typeof action.azimuthDeg === 'number') {
            camParts.push(`Azimut ${Math.round(action.azimuthDeg)}°`);
          }
          if (typeof action.elevationDeg === 'number') {
            camParts.push(`Elevación ${Math.round(action.elevationDeg)}°`);
          }
          if (action.focusTarget === 'island') {
            camParts.push('Enfoque en isla');
          }
          if (typeof action.zoomFactor === 'number' && action.zoomFactor !== 1) {
            camParts.push(action.zoomFactor < 1 ? 'Acercamiento' : 'Alejamiento');
          }
          applied.push(`Cámara 3D: ${camParts.length > 0 ? camParts.join(' · ') : 'Posición actualizada'}`);
          break;
        }

        case 'set_theme': {
          const nextTheme: 'dark' | 'light' =
            action.theme === 'toggle'
              ? theme === 'dark'
                ? 'light'
                : 'dark'
              : action.theme === 'light'
              ? 'light'
              : 'dark';
          setTheme(nextTheme);
          try {
            localStorage.setItem('arquify_kitchen_theme', nextTheme);
          } catch {
            // ignore
          }
          applied.push(`Tema cambiado a modo ${nextTheme === 'light' ? 'claro' : 'oscuro'}`);
          break;
        }

        case 'open_blueprints': {
          if (!canAccessIndustrialOutputs) {
            warnings.push(
              'Los Planos y Despiece (CAD/CAM) están reservados para cuentas Fábrica/Empresa. Puedes solicitar la Cotización PDF Comercial.'
            );
            break;
          }
          setIsExportMenuOpen(false);
          useStore.getState().setIsPrinting(true);
          applied.push('Abierta vista de Planos y Despiece (CAD/CAM)');
          break;
        }

        case 'close_blueprints': {
          useStore.getState().setIsPrinting(false);
          applied.push('Cerrada vista de Planos y Despiece');
          break;
        }

        case 'open_modal': {
          if ((action.modal === 'b2b_quote' || action.modal === 'bim_export') && !canAccessIndustrialOutputs) {
            warnings.push(
              'Esta herramienta industrial está reservada para cuentas Fábrica/Empresa.'
            );
            break;
          }
          setIsExportMenuOpen(false);
          switch (action.modal) {
            case 'room_planner':
              if (activeCabinetId) setActiveCabinet(null);
              if (activeArchElementId) setActiveArchElement(null);
              useStore.getState().setIsPrinting(false);
              setRoomPlannerOpen(true);
              applied.push('Abierto Configurador de Área y Muros');
              break;
            case 'countertop':
              useStore.getState().setIsPrinting(false);
              setIsCountertopModalOpen(true);
              applied.push('Abierto Configurador de Cubiertas Qstone');
              break;
            case 'b2b_quote':
              setIsB2BQuoteOpen(true);
              applied.push('Abierta Cotización Comercial B2B / Retail');
              break;
            case 'bim_export':
              setIsBimModalOpen(true);
              applied.push('Abierta ventana de Exportación 3D / OpenBIM');
              break;
            case 'nano_banana':
              useStore.getState().setIsPrinting(false);
              if (openRenderOrPromptSave()) {
                applied.push('Abierto Render AI');
              } else {
                applied.push('Solicitado guardar proyecto antes de abrir Render AI');
              }
              break;
            case 'studio_render':
              useStore.getState().setIsPrinting(false);
              setIsStudioRenderModalOpen(true);
              applied.push('Abierto Render de Estudio 3D');
              break;
            case 'save_project':
              setSaveModalReason('manual');
              setIsSaveModalOpen(true);
              applied.push('Abierta ventana Guardar Proyecto');
              break;
            case 'backoffice':
              setBackofficeInitialTab(action.backofficeTab);
              setIsBackofficeOpen(true);
              applied.push(
                action.backofficeTab
                  ? `Abierto Backoffice (${action.backofficeTab})`
                  : 'Abierto Backoffice & Modo Cliente'
              );
              break;
            case 'reset_confirm':
              setIsResetModalOpen(true);
              applied.push('Abierta confirmación para Partir de Cero');
              break;
          }
          break;
        }

        case 'close_modal': {
          const target = action.modal || 'all';
          if (target === 'all') {
            closeAllModals();
            useStore.getState().setIsPrinting(false);
            applied.push('Cerradas ventanas y planos abiertos');
          } else if (target === 'room_planner') {
            setRoomPlannerOpen(false);
            applied.push('Cerrado Configurador de Área');
          } else if (target === 'countertop') {
            setIsCountertopModalOpen(false);
            applied.push('Cerrado Configurador de Cubiertas');
          } else if (target === 'b2b_quote') {
            setIsB2BQuoteOpen(false);
            applied.push('Cerrada Cotización B2B');
          } else if (target === 'bim_export') {
            setIsBimModalOpen(false);
            applied.push('Cerrada Exportación 3D / BIM');
          } else if (target === 'nano_banana') {
            setIsNanoBananaModalOpen(false);
            applied.push('Cerrado Render AI');
          } else if (target === 'studio_render') {
            setIsStudioRenderModalOpen(false);
            applied.push('Cerrado Render de Estudio');
          } else if (target === 'save_project') {
            setIsSaveModalOpen(false);
            applied.push('Cerrada ventana Guardar Proyecto');
          } else if (target === 'backoffice') {
            setIsBackofficeOpen(false);
            setBackofficeInitialTab(undefined);
            applied.push('Cerrado Backoffice');
          } else if (target === 'reset_confirm') {
            setIsResetModalOpen(false);
            applied.push('Cerrada ventana Partir de Cero');
          }
          break;
        }

        case 'set_right_tab': {
          useStore.getState().setIsPrinting(false);
          setIsRightSidebarCollapsed(false);
          setRightTab(action.tab);
          setActiveMobileTab(action.tab);
          if (action.tab === 'engineering' && action.accordion) {
            setOpenAccordions({
              gola: false,
              socle: false,
              handles: false,
              tapacantos: false,
              assembly: false,
              view: false,
              [action.accordion]: true,
            });
          }
          const tabLabels: Record<typeof action.tab, string> = {
            module: 'Módulo / Propiedades',
            materials: 'Acabados',
            engineering: 'Herrajes e Ingeniería',
            mep: 'Instalaciones MEP',
            decoration: 'Decoración',
          };
          applied.push(`Abierta pestaña derecha: ${tabLabels[action.tab]}`);
          break;
        }

        case 'set_left_tab': {
          useStore.getState().setIsPrinting(false);
          setIsLeftSidebarCollapsed(false);
          setLeftTab(action.tab);
          setActiveMobileTab(action.tab === 'modules' ? 'catalog' : 'scene');
          if (action.tab === 'modules' && action.category) {
            setModuleAccordions({
              bases: false,
              torres: false,
              murales: false,
              isla: false,
              closets: false,
              arch: false,
              deco: false,
              [action.category]: true,
            });
          }
          applied.push(
            action.tab === 'modules'
              ? `Abierto catálogo de Módulos${action.category ? ` (${action.category})` : ''}`
              : 'Abierta lista de módulos en Escena'
          );
          break;
        }

        case 'toggle_sidebar': {
          if (action.side === 'left' || action.side === 'both') {
            setIsLeftSidebarCollapsed(Boolean(action.collapsed));
          }
          if (action.side === 'right' || action.side === 'both') {
            setIsRightSidebarCollapsed(Boolean(action.collapsed));
          }
          applied.push(
            action.collapsed
              ? `Panel(es) oculto(s) para ampliar el visor`
              : `Panel(es) lateral(es) restaurado(s)`
          );
          break;
        }

        case 'set_dimensions': {
          const nextLevel =
            action.level !== undefined
              ? Math.max(1, Math.min(6, Math.round(action.level)))
              : useStore.getState().dimensionLevel;
          useStore.setState({
            showDimensions: Boolean(action.show),
            dimensionLevel: nextLevel,
          });
          applied.push(
            action.show
              ? `Cotas 3D activadas (Nivel ${nextLevel}: ${DIMENSION_LEVEL_DATA[nextLevel]?.title || nextLevel})`
              : 'Cotas 3D desactivadas'
          );
          break;
        }

        case 'download_report': {
          const kState = useKitchenStore.getState();
          const st = useStore.getState();
          const industrialReports = new Set([
            'blueprints_a3_pdf',
            'bom_pdf',
            'excel_cad_cam',
            'labels_qr_pdf',
            'b2b_quote_pdf',
            'b2b_quote_excel',
            'dxf_cnc_zip',
            'bim_zip',
            'bim_ifc',
            'bim_obj',
            'bim_dxf_3d',
          ]);

          if (industrialReports.has(action.report) && !canAccessIndustrialOutputs) {
            warnings.push(
              'Este informe industrial está reservado para cuentas Fábrica/Empresa. Puedes descargar la Cotización PDF Comercial.'
            );
            break;
          }

          if (action.report === 'commercial_pdf') {
            handleDirectCommercialPdfDownload();
            applied.push('Descarga iniciada: Cotización PDF Comercial');
          } else if (action.report === 'blueprints_a3_pdf') {
            st.setIsPrinting(true);
            setBlueprintCommand({ id: Date.now(), type: 'export_a3_pdf' });
            applied.push('Generando y descargando Planos de Fabricación PDF (A3)');
          } else if (action.report === 'bom_pdf') {
            exportKitchenPDF(kState.cabinets, st);
            applied.push('Descarga iniciada: Ficha Técnica PDF (Despiece / BOM)');
          } else if (action.report === 'excel_cad_cam') {
            exportKitchenToExcel();
            applied.push('Descarga iniciada: Planilla Excel CAD/CAM de Corte y Materiales');
          } else if (action.report === 'labels_qr_pdf') {
            await handleExportLabels();
            applied.push('Descarga iniciada: Etiquetas de Producción con QR (PDF)');
          } else if (action.report === 'b2b_quote_pdf' || action.report === 'b2b_quote_excel') {
            const adminState = useAdminStore.getState();
            const margin = adminState.manufacturingRates?.defaultDesignerMarginPercent || 35;
            const quote = calculateKitchenDualQuote(margin, 0, kState.cabinets);
            const metadata: QuoteExportMetadata = {
              clientName: localStorage.getItem('arquify_client_name') || currentUser?.full_name || 'Cliente Particular',
              projectName: localStorage.getItem('arquify_project_name') || 'Cocina Integral de Autor',
              projectAddress: currentUser?.address || currentUser?.commune || 'Región Metropolitana, Chile',
              designerName: currentUser?.full_name || 'Estudio de Arquitectura',
              designerEmail: currentUser?.email || adminState.adminEmail || 'contacto@estudio.cl',
              designerPhone: currentUser?.phone || '+56 9 1234 5678',
              validityDays: 15,
            };
            if (action.report === 'b2b_quote_pdf') {
              exportClientQuotePdf(quote, metadata);
              applied.push('Descarga iniciada: Cotización Cliente PDF (B2B / PVP)');
            } else {
              exportB2BQuoteExcel(quote, metadata);
              applied.push('Descarga iniciada: Planilla Excel Cotización B2B Completa');
            }
          } else if (action.report === 'dxf_cnc_zip') {
            st.setIsPrinting(true);
            setBlueprintCommand({ id: Date.now(), type: 'export_dxf_zip' });
            applied.push('Generando y descargando Paquete DXF CNC (.ZIP)');
          } else if (
            action.report === 'bim_zip' ||
            action.report === 'bim_ifc' ||
            action.report === 'bim_obj' ||
            action.report === 'bim_dxf_3d'
          ) {
            const exportOptions: BimExportOptions = {
              projectName: localStorage.getItem('arquify_project_name') || 'PROYECTO COCINA ARQUIFY',
              clientName: localStorage.getItem('arquify_client_name') || 'CLIENTE PARTICULAR',
              includeWalls: true,
              includeCountertop: true,
              includeSocle: true,
              includeHandles: true,
              unit: 'mm',
            };
            if (action.report === 'bim_zip') {
              await downloadKitchenBimZip(kState.cabinets, kState, exportOptions);
              applied.push('Descarga iniciada: Paquete Completo 3D / OpenBIM (.ZIP)');
            } else if (action.report === 'bim_ifc') {
              downloadKitchenIfcFile(kState.cabinets, kState, exportOptions);
              applied.push('Descarga iniciada: Modelo OpenBIM (.IFC)');
            } else if (action.report === 'bim_obj') {
              downloadKitchenObjFile(kState.cabinets, kState, exportOptions);
              applied.push('Descarga iniciada: Modelo 3D (.OBJ)');
            } else {
              downloadKitchen3dDxfFile(kState.cabinets, kState, exportOptions);
              applied.push('Descarga iniciada: Modelo CAD 3D (.DXF)');
            }
          }
          break;
        }

        case 'print_blueprints': {
          if (!canAccessIndustrialOutputs) {
            warnings.push('La impresión de planos de fabricación está reservada para cuentas Fábrica/Empresa.');
            break;
          }
          useStore.getState().setIsPrinting(true);
          setBlueprintCommand({ id: Date.now(), type: 'print' });
          applied.push('Abierto diálogo de impresión de Planos');
          break;
        }

        case 'history_action': {
          if (action.action === 'undo') {
            if (canUndo()) {
              undo();
              applied.push('Acción anterior deshecha (Undo)');
            } else {
              warnings.push('No hay acciones anteriores para deshacer.');
            }
          } else if (action.action === 'redo') {
            if (canRedo()) {
              redo();
              applied.push('Acción rehecha (Redo)');
            } else {
              warnings.push('No hay acciones para rehacer.');
            }
          }
          break;
        }

        case 'navigate_home': {
          closeAllModals();
          useStore.getState().setIsPrinting(false);
          applied.push('Navegando a la página de Inicio');
          window.setTimeout(() => {
            onNavigate();
          }, 250);
          break;
        }
      }
    }

    return { applied, warnings };
  };

  const hasSelectedModuleTarget = Boolean(
    activeCabinetId ||
    activeArchElementId ||
    activeWallId ||
    activeAuxCountertopId ||
    (multiSelectMode && selectedCabinetIds.length > 0)
  );

  // Auto-switch right tab to 'module' when an item is selected, and fall back to 'materials' when deselected
  useEffect(() => {
    if (hasSelectedModuleTarget) {
      setRightTab((prev) => (prev !== 'module' ? 'module' : prev));
      setActiveMobileTab('module');
    } else {
      setRightTab((prev) => (prev === 'module' ? 'materials' : prev));
    }
  }, [hasSelectedModuleTarget]);

  // Keyboard shortcut listener: Delete or Backspace to delete individual active cabinet, arch element, or wall
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const activeTag = (document.activeElement?.tagName || '').toLowerCase();
      if (activeTag === 'input' || activeTag === 'textarea' || activeTag === 'select') {
        return;
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && multiSelectMode && selectedCabinetIds.length > 0) {
        e.preventDefault();
        removeCabinetsBatch(selectedCabinetIds);
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && activeCabinetId) {
        e.preventDefault();
        removeCabinet(activeCabinetId);
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && activeArchElementId) {
        e.preventDefault();
        removeArchitecturalElement(activeArchElementId);
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && activeWallId) {
        e.preventDefault();
        removeWall(activeWallId);
      } else if (e.key === 'Escape') {
        if (multiSelectMode) {
          setMultiSelectMode(false);
        }
        setActiveCabinet(null);
        setActiveArchElement(null);
        setActiveWall(null);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeCabinetId, activeArchElementId, activeWallId, multiSelectMode, selectedCabinetIds, removeCabinet, removeCabinetsBatch, removeArchitecturalElement, removeWall, setMultiSelectMode, setActiveCabinet, setActiveArchElement, setActiveWall]);

  const handleTextureSelect = (url: string, mat: string, thicknessMm?: number) => {
    // Protección estricta: Piedras y cuarzos Qstone aplican ÚNICAMENTE a cubiertas
    const isExplicitCabinetMat = mat === 'melamina' || mat === 'hpl' || mat === 'durolac';
    const isStone =
      !isExplicitCabinetMat &&
      (mat === 'cuarzo' ||
      mat === 'sinterizado' ||
      mat === 'granito' ||
      mat === 'marmol' ||
      qstoneCatalog.some((p) => p.id === url || (Boolean(p.textureUrl) && !p.textureUrl?.startsWith('#') && !url.startsWith('#') && p.textureUrl === url)));

    if (isStone) {
      const matchedProd =
        qstoneCatalog.find((p) => p.id === url || (Boolean(p.textureUrl) && !p.textureUrl?.startsWith('#') && !url.startsWith('#') && p.textureUrl === url)) || qstoneCatalog[0];
      if (matchedProd) {
        setCountertopConfig({ selectedProductId: matchedProd.id, enabled: true });
      }
      return;
    }

    if (!activeCabinetId) return;
    const part = globalState.targetPart;
    const activeCabinet = cabinets.find((c) => c.id === activeCabinetId);
    const urlLower = url.toLowerCase();
    const effectiveMat: 'melamina' | 'hpl' = (mat === 'hpl' || urlLower.includes('abet') || urlLower.includes('laminati') || urlLower.includes('fiore') || urlLower.includes('broccato')) ? 'hpl' : (mat as any);

    if (part === 'all') {
      updateCabinet(activeCabinetId, {
        structureColor: url, structureMaterial: effectiveMat,
        doorColor: url, doorMaterial: effectiveMat,
        drawerFrontColor: url, drawerFrontMaterial: effectiveMat,
        drawerInnerColor: url, drawerInnerMaterial: effectiveMat,
        shelfColor: url, shelfMaterial: effectiveMat,
        backColor: url, backMaterial: effectiveMat,
        socleColor: url, socleMaterial: effectiveMat,
        leftCoverPanel: activeCabinet?.leftCoverPanel?.enabled ? { ...activeCabinet.leftCoverPanel, color: url, material: effectiveMat } : undefined,
        rightCoverPanel: activeCabinet?.rightCoverPanel?.enabled ? { ...activeCabinet.rightCoverPanel, color: url, material: effectiveMat } : undefined,
      });
    } else if (part === 'structure') {
      updateCabinet(activeCabinetId, { structureColor: url, structureMaterial: effectiveMat });
    } else if (part === 'doors') {
      updateCabinet(activeCabinetId, { doorColor: url, doorMaterial: effectiveMat });
    } else if (part === 'drawerFronts') {
      updateCabinet(activeCabinetId, { drawerFrontColor: url, drawerFrontMaterial: effectiveMat });
    } else if (part === 'drawerInner') updateCabinet(activeCabinetId, { drawerInnerColor: url, drawerInnerMaterial: effectiveMat });
    else if (part === 'shelves') updateCabinet(activeCabinetId, { shelfColor: url, shelfMaterial: effectiveMat });
    else if (part === 'back') {
      const isDuro = mat === 'durolac' || thicknessMm === 3;
      updateCabinet(activeCabinetId, { 
        backColor: url, 
        backMaterial: (isDuro ? 'durolac' : effectiveMat) as any,
        backThickness: thicknessMm || (isDuro ? 3 : 15)
      });
    }
    else if (part === 'socle') updateCabinet(activeCabinetId, { socleColor: url, socleMaterial: effectiveMat });
    else if (part === 'coverPanels') {
      updateCabinet(activeCabinetId, {
        leftCoverPanel: activeCabinet?.leftCoverPanel?.enabled ? { ...activeCabinet.leftCoverPanel, color: url, material: mat as any } : undefined,
        rightCoverPanel: activeCabinet?.rightCoverPanel?.enabled ? { ...activeCabinet.rightCoverPanel, color: url, material: mat as any } : undefined,
      });
    } else if (part === 'leftCoverPanel') {
      updateCabinet(activeCabinetId, {
        leftCoverPanel: {
          enabled: true,
          extendToFloor: activeCabinet?.leftCoverPanel?.extendToFloor ?? false,
          color: url,
          material: mat as any,
          thickness: activeCabinet?.leftCoverPanel?.thickness,
        }
      });
    } else if (part === 'rightCoverPanel') {
      updateCabinet(activeCabinetId, {
        rightCoverPanel: {
          enabled: true,
          extendToFloor: activeCabinet?.rightCoverPanel?.extendToFloor ?? false,
          color: url,
          material: mat as any,
          thickness: activeCabinet?.rightCoverPanel?.thickness,
        }
      });
    }
  };

  const handleGlobalTextureSelect = (url: string, mat: string, thicknessMm?: number) => {
    // Protección estricta: Piedras y cuarzos Qstone aplican ÚNICAMENTE a cubiertas
    const isExplicitCabinetMat = mat === 'melamina' || mat === 'hpl' || mat === 'durolac';
    const isStone =
      !isExplicitCabinetMat &&
      (mat === 'cuarzo' ||
      mat === 'sinterizado' ||
      mat === 'granito' ||
      mat === 'marmol' ||
      qstoneCatalog.some((p) => p.id === url || (Boolean(p.textureUrl) && !p.textureUrl?.startsWith('#') && !url.startsWith('#') && p.textureUrl === url)));

    if (isStone) {
      const matchedProd =
        qstoneCatalog.find((p) => p.id === url || (Boolean(p.textureUrl) && !p.textureUrl?.startsWith('#') && !url.startsWith('#') && p.textureUrl === url)) || qstoneCatalog[0];
      if (matchedProd) {
        setCountertopConfig({ selectedProductId: matchedProd.id, enabled: true });
      }
      return;
    }

    const part = globalState.targetPart;
    const urlLower = url.toLowerCase();
    const effectiveMat: 'melamina' | 'hpl' | 'durolac' = mat === 'durolac' ? 'durolac' : ((mat === 'hpl' || urlLower.includes('abet') || urlLower.includes('laminati') || urlLower.includes('fiore') || urlLower.includes('broccato')) ? 'hpl' : (mat as any));

    if (part === 'islandBack') {
      setIslandBackConfig({
        enabled: true,
        materialType: 'decorative',
        decorativeColor: url,
        decorativeMaterial: effectiveMat as any,
      });
      return;
    }
    applyGlobalTexture(part, url, effectiveMat, thicknessMm);
    if (part === 'structure' || part === 'all') {
      globalState.setStructureColor(url);
      globalState.setStructureMaterial(effectiveMat as any);
    }
    if (part === 'doors' || part === 'all') {
      globalState.setDoorColor(url);
      globalState.setDoorMaterial(effectiveMat as any);
    }
    if (part === 'drawerFronts' || part === 'all') {
      globalState.setDrawerFrontColor(url);
      globalState.setDrawerFrontMaterial(effectiveMat as any);
    }
    if (part === 'drawerInner' || part === 'all') {
      globalState.setDrawerInnerColor(url);
      globalState.setDrawerInnerMaterial(mat as any);
    }
    if (part === 'shelves' || part === 'all') {
      globalState.setShelfColor(url);
      globalState.setShelfMaterial(mat as any);
    }
    if (part === 'back' || part === 'all') {
      globalState.setBackColor(url);
      if (globalState.setBackMaterial) globalState.setBackMaterial(effectiveMat);
      if (globalState.setBackThickness && thicknessMm) globalState.setBackThickness(thicknessMm);
    }
    if (part === 'socle' || part === 'all') {
      globalState.setSocleColor(url);
      globalState.setSocleMaterial(mat as any);
    }
  };

  const activeCabinet = cabinets.find(c => c.id === activeCabinetId);

  return (
    <StudioRenderProvider>
      <div className={`relative flex flex-col h-screen w-screen font-sans overflow-hidden transition-colors ${isLight ? 'bg-[#eef2f6] text-slate-800' : 'bg-[#0A0A0A] text-slate-200'}`}>
      {/* Planos de Fabricación y Despiece CAD/CAM */}
      <KitchenBlueprint
        externalCommand={blueprintCommand}
        onExternalCommandHandled={() => setBlueprintCommand(null)}
      />

      {/* Modal de Configuración y Dibujo de Estancia */}
      <RoomPlannerModal />

      {/* Modal de Confirmación para Reiniciar y Partir de Cero */}
      <ResetConfirmModal
        isOpen={isResetModalOpen}
        onClose={() => setIsResetModalOpen(false)}
        onConfirmReset={() => {
          setAiChatResetKey((prev) => prev + 1);
          useAdminStore.getState().setActiveProjectId(null);
          setHasShownUnsavedReminder(false);
        }}
      />

      <nav className={`flex items-center justify-between px-3 sm:px-4 py-2 border-b lg:border lg:absolute lg:top-2 xl:top-2.5 2xl:top-3 lg:inset-x-2 xl:inset-x-2.5 2xl:inset-x-3 lg:rounded-2xl lg:px-2.5 xl:px-3 2xl:px-4 lg:py-1.5 2xl:py-2 backdrop-blur-2xl z-30 transition-all shrink-0 ${
        isLight
          ? 'border-white/85 bg-white/80 ring-1 ring-inset ring-white/90 shadow-[0_10px_30px_rgba(15,23,42,0.08)]'
          : 'border-white/15 bg-zinc-950/75 ring-1 ring-inset ring-white/10 shadow-[0_12px_34px_rgba(0,0,0,0.48)]'
      }`}>
        {/* Zona Izquierda: Identidad de marca + metadatos del proyecto + píldora de presupuesto */}
        <div className="flex items-center gap-2 sm:gap-2.5 lg:gap-2 2xl:gap-3 shrink-0">
          <button 
            onClick={onNavigate} 
            className={`group p-1.5 rounded-xl transition-all border cursor-pointer ${getLiquidGlassHoverSurfaceClass(isLight)}`} 
            title="Volver al Inicio"
          >
            <ArrowLeft size={14} strokeWidth={1.75} className="transition-colors group-hover:text-orange-500" />
          </button>

          {isWhiteLabelUltra ? (
            whiteLabelLogoUrl ? (
              <img
                src={whiteLabelLogoUrl}
                alt={whiteLabelBrandName}
                className="h-6 max-w-[120px] object-contain select-none"
              />
            ) : (
              <span className="text-sm 2xl:text-base font-extrabold tracking-tight text-orange-500 select-none leading-none max-w-[140px] truncate">
                {whiteLabelBrandName}
              </span>
            )
          ) : (
            <span className="font-bellota text-lg 2xl:text-xl font-bold lowercase text-orange-500 tracking-tight select-none leading-none">arquify</span>
          )}

          <div className={`hidden md:block h-5 2xl:h-6 w-px ${isLight ? 'bg-slate-200/80' : 'bg-white/10'}`} />

          {/* Metadatos del proyecto (COCINAS + Área clicable) */}
          <button
            onClick={() => {
              if (activeCabinetId) setActiveCabinet(null);
              if (activeArchElementId) setActiveArchElement(null);
              setRoomPlannerOpen(true);
            }}
            className={`hidden md:flex flex-col text-left px-2 2xl:px-2.5 py-0.5 rounded-xl border border-transparent transition-all cursor-pointer ${
              isLight
                ? 'hover:bg-white/92 hover:border-white hover:shadow-[0_4px_14px_rgba(15,23,42,0.08),inset_0_1px_1px_rgba(255,255,255,0.95)]'
                : 'hover:bg-white/[0.11] hover:border-white/20 hover:shadow-[0_6px_18px_rgba(0,0,0,0.32),inset_0_1px_1px_rgba(255,255,255,0.18)]'
            }`}
            title="Editar forma y dimensiones de la habitación"
          >
            <span className={`text-[10.5px] 2xl:text-[11px] font-bold uppercase tracking-wider leading-tight ${
              isLight ? 'text-slate-800' : 'text-slate-100'
            }`}>Cocinas</span>
            <span className={`text-[9.5px] 2xl:text-[10px] leading-tight flex items-center gap-1 ${
              isLight ? 'text-slate-500' : 'text-slate-400'
            }`}>
              <span>Área: {currentAreaM2.toFixed(1)} m²</span>
              <span className="opacity-50">·</span>
              <span className="capitalize">{roomConfig.type === 'rectangular' ? 'Rectangular' : roomConfig.type === 'l_shape' ? 'Forma L' : roomConfig.type === 'five_corners' ? '5 Esquinas' : roomConfig.type === 'u_shape' ? 'Forma U' : 'Libre'}</span>
            </span>
          </button>

          {/* Badge de Precio / Costo en Vivo (Editable desde Backoffice: none | cost | sale) */}
          {livePriceQuote && (
            <div
              className={`flex items-center gap-1 2xl:gap-1.5 px-2.5 2xl:px-3 py-1 2xl:py-1.5 rounded-full border text-[10.5px] 2xl:text-[11px] font-semibold select-none animate-in fade-in duration-150 ${
                livePriceQuote.mode === 'cost'
                  ? isLight
                    ? 'bg-amber-50/90 border-amber-200/90 text-amber-800'
                    : 'bg-amber-500/15 border-amber-500/35 text-amber-300'
                  : isLight
                  ? 'bg-emerald-50/95 border-emerald-200/90 text-emerald-700'
                  : 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
              }`}
              title={
                livePriceQuote.mode === 'cost'
                  ? 'Costo industrial en vivo (Configurable desde Backoffice)'
                  : 'Valor de venta al cliente en vivo (Configurable desde Backoffice)'
              }
            >
              {livePriceQuote.mode === 'cost' ? (
                <>
                  <Calculator size={12} strokeWidth={1.75} className="text-amber-600 dark:text-amber-400 shrink-0" />
                  <span className="text-[10px] font-bold uppercase tracking-wider hidden sm:inline">
                    Costo:
                  </span>
                  <span className="font-semibold tabular-nums">{livePriceQuote.formatted}</span>
                </>
              ) : (
                <>
                  <DollarSign size={12} strokeWidth={2} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span className="text-[10px] font-bold uppercase tracking-wider hidden sm:inline">
                    Total:
                  </span>
                  <span className="font-semibold tabular-nums">{livePriceQuote.formatted}</span>
                </>
              )}
            </div>
          )}
        </div>

        {/* Acciones para Móvil / Tablet (< lg) */}
        <div className="flex lg:hidden items-center gap-1.5 sm:gap-2">
          {/* Toggle 2D / 3D */}
          <div className={`flex p-0.5 rounded-xl border ${isLight ? 'bg-slate-100/90 border-slate-200/80' : 'bg-black/50 border-white/10'}`}>
            <button
              onClick={() => setViewMode('2d')}
              className={`px-2.5 py-1 rounded-lg text-[10px] font-semibold uppercase tracking-wider transition-all cursor-pointer ${viewMode === '2d' ? (isLight ? 'bg-white text-slate-900 shadow-xs' : 'bg-white/15 text-white') : isLight ? 'text-slate-500' : 'text-slate-400'}`}
            >
              2D
            </button>
            <button
              onClick={() => setViewMode('3d')}
              className={`px-2.5 py-1 rounded-lg text-[10px] font-semibold uppercase tracking-wider transition-all cursor-pointer ${viewMode === '3d' ? (isLight ? 'bg-white text-slate-900 shadow-xs' : 'bg-white/15 text-white') : isLight ? 'text-slate-500' : 'text-slate-400'}`}
            >
              3D
            </button>
          </div>

          {/* Undo / Redo */}
          <div className="flex items-center gap-1">
            <button
              onClick={undo}
              disabled={!canUndo()}
              className={`p-1.5 rounded-lg border transition-all ${
                canUndo()
                  ? isLight ? 'bg-white border-slate-200 text-slate-700 hover:border-slate-300 cursor-pointer' : 'bg-white/5 border-white/10 text-slate-200 cursor-pointer'
                  : 'opacity-30 cursor-not-allowed border-transparent text-slate-400'
              }`}
              title="Deshacer"
            >
              <Undo2 size={13} strokeWidth={1.75} />
            </button>
            <button
              onClick={redo}
              disabled={!canRedo()}
              className={`p-1.5 rounded-lg border transition-all ${
                canRedo()
                  ? isLight ? 'bg-white border-slate-200 text-slate-700 hover:border-slate-300 cursor-pointer' : 'bg-white/5 border-white/10 text-slate-200 cursor-pointer'
                  : 'opacity-30 cursor-not-allowed border-transparent text-slate-400'
              }`}
              title="Rehacer"
            >
              <Redo2 size={13} strokeWidth={1.75} />
            </button>
          </div>

          {/* Botón Menú Secundario "Más" */}
          <button
            onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
            className={`flex items-center gap-1 px-2.5 py-1.5 rounded-xl border text-xs font-semibold transition-all cursor-pointer ${
              isMobileMenuOpen
                ? 'bg-orange-500/10 text-orange-700 border-orange-400/60'
                : isLight
                  ? 'bg-white hover:bg-slate-50 border-slate-200 text-slate-700'
                  : 'bg-white/10 hover:bg-white/15 border-white/10 text-white'
            }`}
            title="Menú y opciones del proyecto"
          >
            {isMobileMenuOpen ? <X size={14} /> : <MoreVertical size={14} />}
            <span className="hidden sm:inline">Menú</span>
          </button>
        </div>

        {/* Zona Central: Selector segmentado compacto (2D | 3D | Ver en AR) + Undo/Redo discreto */}
        <div className="hidden lg:flex items-center gap-1.5 2xl:gap-2">
          <div
            onMouseLeave={() => setHoveredTopViewId(null)}
            className={`flex items-center gap-0.5 p-0.5 2xl:p-1 rounded-xl border ${
              isLight ? 'bg-slate-100/80 border-slate-200/75' : 'bg-white/[0.05] border-white/12'
            }`}
          >
            <button
              onClick={() => setViewMode('2d')}
              onMouseEnter={() => setHoveredTopViewId('2d')}
              className={`relative px-2.5 2xl:px-3 py-1 rounded-lg text-[11px] 2xl:text-xs font-medium transition-colors cursor-pointer ${
                viewMode === '2d'
                  ? isLight
                    ? 'text-slate-900 font-semibold'
                    : 'text-white font-semibold'
                  : isLight ? 'text-slate-500 hover:text-slate-900' : 'text-slate-400 hover:text-white'
              }`}
            >
              {viewMode === '2d' && (
                <motion.span
                  layoutId="top-view-active-pill"
                  transition={{ type: 'spring', stiffness: 460, damping: 32 }}
                  className={`pointer-events-none absolute inset-0 rounded-lg border ${
                    isLight
                      ? 'bg-white/95 border-slate-200/80 shadow-[0_2px_8px_rgba(15,23,42,0.07),inset_0_1px_1px_rgba(255,255,255,0.9)]'
                      : 'bg-white/[0.14] border-white/20 shadow-[inset_0_1px_1px_rgba(255,255,255,0.2)]'
                  }`}
                />
              )}
              {hoveredTopViewId === '2d' && viewMode !== '2d' && (
                <LiquidGlassPill layoutId="top-view-hover-pill" isLight={isLight} variant="subtle" roundedClass="rounded-lg" />
              )}
              <span className="relative z-10">2D</span>
            </button>
            <button
              onClick={() => setViewMode('3d')}
              onMouseEnter={() => setHoveredTopViewId('3d')}
              className={`relative px-2.5 2xl:px-3 py-1 rounded-lg text-[11px] 2xl:text-xs font-medium transition-colors cursor-pointer ${
                viewMode === '3d'
                  ? isLight
                    ? 'text-slate-900 font-semibold'
                    : 'text-white font-semibold'
                  : isLight ? 'text-slate-500 hover:text-slate-900' : 'text-slate-400 hover:text-white'
              }`}
            >
              {viewMode === '3d' && (
                <motion.span
                  layoutId="top-view-active-pill"
                  transition={{ type: 'spring', stiffness: 460, damping: 32 }}
                  className={`pointer-events-none absolute inset-0 rounded-lg border ${
                    isLight
                      ? 'bg-white/95 border-slate-200/80 shadow-[0_2px_8px_rgba(15,23,42,0.07),inset_0_1px_1px_rgba(255,255,255,0.9)]'
                      : 'bg-white/[0.14] border-white/20 shadow-[inset_0_1px_1px_rgba(255,255,255,0.2)]'
                  }`}
                />
              )}
              {hoveredTopViewId === '3d' && viewMode !== '3d' && (
                <LiquidGlassPill layoutId="top-view-hover-pill" isLight={isLight} variant="subtle" roundedClass="rounded-lg" />
              )}
              <span className="relative z-10">3D</span>
            </button>
            <button
              onClick={() => {
                if (activeCabinetId) setActiveCabinet(null);
                if (activeArchElementId) setActiveArchElement(null);
                setIsArModalOpen(true);
              }}
              onMouseEnter={() => setHoveredTopViewId('ar')}
              className={`relative px-2.5 2xl:px-3 py-1 rounded-lg text-[11px] 2xl:text-xs font-medium whitespace-nowrap transition-colors cursor-pointer flex items-center gap-1.5 ${
                isArModalOpen
                  ? isLight
                    ? 'text-orange-600 font-semibold'
                    : 'text-orange-400 font-semibold'
                  : isLight ? 'text-slate-500 hover:text-slate-900' : 'text-slate-400 hover:text-white'
              }`}
              title="Generar código QR para ver este proyecto en Realidad Aumentada (escala 1:1)"
            >
              {isArModalOpen && (
                <span
                  aria-hidden="true"
                  className={`pointer-events-none absolute inset-0 rounded-lg border ${
                    isLight
                      ? 'bg-orange-500/12 border-orange-400/50 shadow-[inset_0_1px_1px_rgba(255,255,255,0.85)]'
                      : 'bg-orange-500/20 border-orange-400/45 shadow-[inset_0_1px_1px_rgba(255,255,255,0.16)]'
                  }`}
                />
              )}
              {hoveredTopViewId === 'ar' && (
                <LiquidGlassPill layoutId="top-view-hover-pill" isLight={isLight} variant="subtle" roundedClass="rounded-lg" />
              )}
              <span className="relative z-10">Ver en AR</span>
            </button>
          </div>

          {/* Deshacer / Rehacer discretos */}
          <div className="flex items-center gap-0.5" onMouseLeave={() => setHoveredTopHistoryId(null)}>
            <button
              onClick={undo}
              disabled={!canUndo()}
              onMouseEnter={() => canUndo() && setHoveredTopHistoryId('undo')}
              className={`relative p-1.5 rounded-xl transition-colors ${
                canUndo()
                  ? isLight
                    ? 'text-slate-500 hover:text-orange-600 cursor-pointer active:scale-95'
                    : 'text-slate-300 hover:text-orange-400 cursor-pointer active:scale-95'
                  : 'opacity-25 cursor-not-allowed text-slate-400'
              }`}
              title={canUndo() ? 'Deshacer (Ctrl+Z)' : 'Sin acciones para deshacer'}
              aria-label="Deshacer"
            >
              {hoveredTopHistoryId === 'undo' && canUndo() && (
                <LiquidGlassPill layoutId="top-history-glass-pill" isLight={isLight} roundedClass="rounded-xl" />
              )}
              <Undo2 size={14} strokeWidth={1.75} className="relative z-10" />
            </button>
            <button
              onClick={redo}
              disabled={!canRedo()}
              onMouseEnter={() => canRedo() && setHoveredTopHistoryId('redo')}
              className={`relative p-1.5 rounded-xl transition-colors ${
                canRedo()
                  ? isLight
                    ? 'text-slate-500 hover:text-orange-600 cursor-pointer active:scale-95'
                    : 'text-slate-300 hover:text-orange-400 cursor-pointer active:scale-95'
                  : 'opacity-25 cursor-not-allowed text-slate-400'
              }`}
              title={canRedo() ? 'Rehacer (Ctrl+Y / Ctrl+Shift+Z)' : 'Sin acciones para rehacer'}
              aria-label="Rehacer"
            >
              {hoveredTopHistoryId === 'redo' && canRedo() && (
                <LiquidGlassPill layoutId="top-history-glass-pill" isLight={isLight} roundedClass="rounded-xl" />
              )}
              <Redo2 size={14} strokeWidth={1.75} className="relative z-10" />
            </button>
          </div>
        </div>

        {/* Zona Derecha: Módulo unificado AI PRO + Exportar/Cotizar + Guardar + Avatar */}
        <div className="hidden lg:flex items-center gap-1.5 2xl:gap-2">
          {/* Módulo unificado AI PRO */}
          <div className={`relative ${isLight ? 'arquify-ai-pro-shell' : 'arquify-ai-pro-shell-dark'}`}>
            <span className={`pointer-events-none absolute -top-2 left-1/2 -translate-x-1/2 px-1.5 py-[1px] rounded-full text-[8px] font-bold tracking-wider uppercase flex items-center gap-0.5 border whitespace-nowrap z-20 ${
              isLight
                ? 'bg-white border-orange-200/90 text-orange-600 shadow-2xs'
                : 'bg-zinc-900 border-orange-500/40 text-orange-400'
            }`}>
              <Sparkles size={8} className="text-orange-500" />
              <span>AI PRO</span>
            </span>
            <div
              onMouseLeave={() => setHoveredTopAiId(null)}
              className={`flex items-center gap-0.5 2xl:gap-1 px-1 2xl:px-1.5 py-0.5 rounded-[11px] ${
                isLight ? 'bg-white/95' : 'bg-zinc-950/95'
              }`}
            >
              {/* Toggle Render AI */}
              <button
                type="button"
                onMouseEnter={() => setHoveredTopAiId('render')}
                onClick={() => {
                  if (activeCabinetId) setActiveCabinet(null);
                  if (activeArchElementId) setActiveArchElement(null);
                  if (isNanoBananaModalOpen) {
                    setIsNanoBananaModalOpen(false);
                  } else {
                    openRenderOrPromptSave();
                  }
                }}
                className={`relative flex items-center gap-1 2xl:gap-1.5 px-1.5 2xl:px-2 py-0.5 rounded-lg text-[10.5px] 2xl:text-[11px] font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                  isLight ? 'text-slate-700 hover:text-slate-950' : 'text-slate-200 hover:text-white'
                }`}
                title="Generar render fotorrealista con IA"
              >
                {hoveredTopAiId === 'render' && (
                  <LiquidGlassPill layoutId="top-ai-glass-pill" isLight={isLight} variant="subtle" roundedClass="rounded-lg" />
                )}
                <span className="relative z-10">Render AI</span>
                <span className={`relative z-10 inline-flex h-4 w-7 items-center rounded-full transition-colors ${
                  isNanoBananaModalOpen
                    ? 'bg-orange-500'
                    : isLight ? 'bg-orange-200/80' : 'bg-orange-500/25'
                }`}>
                  <span className={`inline-block h-3 w-3 transform rounded-full bg-white shadow-xs transition-transform ${
                    isNanoBananaModalOpen ? 'translate-x-3.5' : 'translate-x-0.5'
                  }`} />
                </span>
              </button>

              <div className={`h-4 w-px mx-0.5 ${isLight ? 'bg-slate-200/90' : 'bg-white/10'}`} />

              {/* Toggle Ettore AI */}
              <button
                type="button"
                onMouseEnter={() => setHoveredTopAiId('ettore')}
                onClick={() => setIsAiChatOpen((prev) => !prev)}
                className={`relative flex items-center gap-1 2xl:gap-1.5 px-1.5 2xl:px-2 py-0.5 rounded-lg text-[10.5px] 2xl:text-[11px] font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                  isLight ? 'text-slate-700 hover:text-slate-950' : 'text-slate-200 hover:text-white'
                }`}
                title={
                  isFreeUser
                    ? 'Ettore · Diseñador IA (Exclusivo para usuarios de pago)'
                    : 'Abrir chat con Ettore (Diseñador IA)'
                }
              >
                {hoveredTopAiId === 'ettore' && (
                  <LiquidGlassPill layoutId="top-ai-glass-pill" isLight={isLight} variant="subtle" roundedClass="rounded-lg" />
                )}
                {isFreeUser && <Lock size={11} className="relative z-10 text-amber-500 shrink-0" />}
                <span className="relative z-10">Ettore AI</span>
                <span className={`relative z-10 inline-flex h-4 w-7 items-center rounded-full transition-colors ${
                  isAiChatOpen
                    ? 'bg-purple-500'
                    : isLight ? 'bg-purple-200/80' : 'bg-purple-500/25'
                }`}>
                  <span className={`inline-block h-3 w-3 transform rounded-full bg-white shadow-xs transition-transform ${
                    isAiChatOpen ? 'translate-x-3.5' : 'translate-x-0.5'
                  }`} />
                </span>
              </button>
            </div>
          </div>

          {/* Botón Secundario: Exportar / Cotizar Dropdown */}
          <div className="relative" ref={exportMenuRef}>
            <button
              onClick={() => setIsExportMenuOpen(!isExportMenuOpen)}
              className={`group flex items-center gap-1 2xl:gap-1.5 px-2.5 2xl:px-3 py-1 2xl:py-1.5 rounded-xl border text-[11px] 2xl:text-xs font-medium whitespace-nowrap transition-all cursor-pointer ${
                isExportMenuOpen
                  ? isLight
                    ? 'bg-white/95 border-orange-300/80 text-slate-950 shadow-[0_4px_14px_rgba(15,23,42,0.08),inset_0_1px_1px_rgba(255,255,255,0.95)]'
                    : 'bg-white/[0.14] border-orange-500/50 text-white shadow-[0_6px_18px_rgba(0,0,0,0.32),inset_0_1px_1px_rgba(255,255,255,0.2)]'
                  : getLiquidGlassHoverSurfaceClass(isLight)
              }`}
              title="Opciones de cotización comercial, B2B, planos y OpenBIM"
            >
              <span>Exportar / Cotizar</span>
              <ChevronDown size={13} strokeWidth={1.75} className={`transition-all duration-200 ${isExportMenuOpen ? 'rotate-180 text-orange-500' : 'text-slate-400 group-hover:text-orange-500'}`} />
            </button>

            {isExportMenuOpen && (
              <div
                onMouseLeave={() => setHoveredExportItemId(null)}
                className={`absolute right-0 mt-2 w-64 rounded-2xl border backdrop-blur-2xl p-1.5 z-50 flex flex-col gap-0.5 animate-in fade-in duration-150 ${
                  isLight
                    ? 'bg-white/86 border-white/90 text-slate-800 ring-1 ring-inset ring-white/90 shadow-[0_14px_38px_rgba(15,23,42,0.14)]'
                    : 'bg-zinc-950/84 border-white/15 text-slate-200 ring-1 ring-inset ring-white/10 shadow-[0_18px_46px_rgba(0,0,0,0.58)]'
                }`}
              >
                {/* Cotización PDF Comercial */}
                <button
                  onMouseEnter={() => setHoveredExportItemId('pdf')}
                  onClick={() => {
                    setIsExportMenuOpen(false);
                    handleDirectCommercialPdfDownload();
                  }}
                  className={`relative flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs text-left transition-colors cursor-pointer ${
                    hoveredExportItemId === 'pdf'
                      ? isLight ? 'text-slate-950' : 'text-white'
                      : ''
                  }`}
                >
                  {hoveredExportItemId === 'pdf' && (
                    <LiquidGlassPill layoutId="top-export-menu-glass-pill" isLight={isLight} />
                  )}
                  <Download size={15} strokeWidth={1.75} className="relative z-10 text-orange-500 shrink-0" />
                  <div className="relative z-10 flex flex-col">
                    <span className="font-semibold">Cotización PDF Comercial</span>
                    <span className={`text-[10px] ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>Ficha con renders 3D y presupuesto cliente</span>
                  </div>
                </button>

                {/* Cotización B2B */}
                {canAccessIndustrialOutputs && (
                  <button
                    onMouseEnter={() => setHoveredExportItemId('b2b')}
                    onClick={() => {
                      setIsExportMenuOpen(false);
                      setIsB2BQuoteOpen(true);
                    }}
                    className={`relative flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs text-left transition-colors cursor-pointer ${
                      hoveredExportItemId === 'b2b'
                        ? isLight ? 'text-slate-950' : 'text-white'
                        : ''
                    }`}
                  >
                    {hoveredExportItemId === 'b2b' && (
                      <LiquidGlassPill layoutId="top-export-menu-glass-pill" isLight={isLight} />
                    )}
                    <DollarSign size={15} strokeWidth={1.75} className={`relative z-10 shrink-0 transition-colors ${hoveredExportItemId === 'b2b' ? 'text-orange-500' : 'text-emerald-600'}`} />
                    <div className="relative z-10 flex flex-col">
                      <span className="font-semibold">Cotización B2B Fábrica</span>
                      <span className={`text-[10px] ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>Margen industrial vs PVP sugerido</span>
                    </div>
                  </button>
                )}

                {/* Exportar 3D / BIM */}
                {canAccessIndustrialOutputs && (
                  <button
                    onMouseEnter={() => setHoveredExportItemId('bim')}
                    onClick={() => {
                      setIsExportMenuOpen(false);
                      setIsBimModalOpen(true);
                    }}
                    className={`relative flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs text-left transition-colors cursor-pointer ${
                      hoveredExportItemId === 'bim'
                        ? isLight ? 'text-slate-950' : 'text-white'
                        : ''
                    }`}
                  >
                    {hoveredExportItemId === 'bim' && (
                      <LiquidGlassPill layoutId="top-export-menu-glass-pill" isLight={isLight} />
                    )}
                    <Box size={15} strokeWidth={1.75} className={`relative z-10 shrink-0 transition-colors ${hoveredExportItemId === 'bim' ? 'text-orange-500' : 'text-slate-500'}`} />
                    <div className="relative z-10 flex flex-col">
                      <span className="font-semibold">Exportar 3D / BIM</span>
                      <span className={`text-[10px] ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>.OBJ, .IFC, .DXF para Revit y SketchUp</span>
                    </div>
                  </button>
                )}

                {/* Planos y Despiece CAD/CAM */}
                {canAccessIndustrialOutputs && (
                  <button
                    onMouseEnter={() => setHoveredExportItemId('cad')}
                    onClick={() => {
                      setIsExportMenuOpen(false);
                      globalState.setIsPrinting(true);
                    }}
                    className={`relative flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs text-left transition-colors cursor-pointer ${
                      hoveredExportItemId === 'cad'
                        ? isLight ? 'text-slate-950' : 'text-white'
                        : ''
                    }`}
                  >
                    {hoveredExportItemId === 'cad' && (
                      <LiquidGlassPill layoutId="top-export-menu-glass-pill" isLight={isLight} />
                    )}
                    <FileText size={15} strokeWidth={1.75} className="relative z-10 text-orange-500 shrink-0" />
                    <div className="relative z-10 flex flex-col">
                      <span className="font-semibold">Planos y Despiece (CAD)</span>
                      <span className={`text-[10px] ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>Láminas técnicas 2D y etiquetas</span>
                    </div>
                  </button>
                )}

                <div className={`my-0.5 border-t ${isLight ? 'border-slate-200/70' : 'border-white/10'}`} />

                {/* Backoffice y Modo Cliente */}
                <button
                  onMouseEnter={() => setHoveredExportItemId('backoffice')}
                  onClick={() => {
                    setIsExportMenuOpen(false);
                    setIsBackofficeOpen(true);
                  }}
                  className={`relative flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs text-left transition-colors cursor-pointer ${
                    hoveredExportItemId === 'backoffice'
                      ? isLight ? 'text-slate-950' : 'text-white'
                      : ''
                  }`}
                >
                  {hoveredExportItemId === 'backoffice' && (
                    <LiquidGlassPill layoutId="top-export-menu-glass-pill" isLight={isLight} />
                  )}
                  <Sliders size={15} strokeWidth={1.75} className={`relative z-10 shrink-0 transition-colors ${hoveredExportItemId === 'backoffice' ? 'text-orange-500' : 'text-slate-500'}`} />
                  <div className="relative z-10 flex flex-col">
                    <span className="font-semibold">Backoffice & Modo Cliente</span>
                    <span className={`text-[10px] ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>Ajustar margen de venta y proyectos</span>
                  </div>
                </button>
              </div>
            )}
          </div>

          {/* Botón Primario Naranja: Guardar */}
          <button
            onClick={() => {
              setSaveModalReason('manual');
              setIsSaveModalOpen(true);
            }}
            className="flex items-center gap-1.5 px-3 2xl:px-4 py-1 2xl:py-1.5 bg-orange-500 hover:bg-orange-600 text-white rounded-xl transition-all text-[11px] 2xl:text-xs font-semibold shadow-sm shadow-orange-500/25 cursor-pointer whitespace-nowrap"
            title="Guardar diseño actual en el Backoffice"
          >
            <span>Guardar</span>
          </button>

          {/* Avatar y Menú de Utilidades */}
          <div className="relative" ref={userMenuRef}>
            <button
              type="button"
              onClick={() => setIsUserMenuOpen((prev) => !prev)}
              className={`w-8 h-8 rounded-full border flex items-center justify-center text-xs font-bold transition-all cursor-pointer overflow-hidden ${
                isUserMenuOpen
                  ? 'border-orange-400 ring-2 ring-orange-500/20'
                  : getLiquidGlassHoverSurfaceClass(isLight)
              }`}
              title="Opciones de vista, tema y cuenta"
              aria-label="Menú de usuario y utilidades"
            >
              {userAvatarUrl && !hasAvatarError ? (
                <img
                  src={userAvatarUrl}
                  alt="Foto de perfil"
                  className="w-full h-full object-cover"
                  onError={() => setHasAvatarError(true)}
                />
              ) : (currentUser?.full_name || currentUser?.email || supabaseUser?.email) ? (
                <span className="uppercase text-[11px]">
                  {(currentUser?.full_name || currentUser?.email || supabaseUser?.email || 'A').charAt(0)}
                </span>
              ) : (
                <User size={15} strokeWidth={1.75} />
              )}
            </button>

            {isUserMenuOpen && (
              <div
                onMouseLeave={() => setHoveredUserMenuItemId(null)}
                className={`absolute right-0 mt-2 w-56 rounded-2xl border backdrop-blur-2xl p-1.5 z-50 flex flex-col gap-0.5 animate-in fade-in duration-150 ${
                  isLight
                    ? 'bg-white/86 border-white/90 text-slate-700 ring-1 ring-inset ring-white/90 shadow-[0_14px_38px_rgba(15,23,42,0.14)]'
                    : 'bg-zinc-950/84 border-white/15 text-slate-200 ring-1 ring-inset ring-white/10 shadow-[0_18px_46px_rgba(0,0,0,0.58)]'
                }`}
              >
                {(currentUser?.full_name || currentUser?.email || supabaseUser?.email) && (
                  <div className={`px-3 py-2 border-b mb-0.5 ${isLight ? 'border-slate-200/70' : 'border-white/10'}`}>
                    <div className={`text-xs font-semibold truncate ${isLight ? 'text-slate-900' : 'text-white'}`}>
                      {currentUser?.full_name || currentUser?.email || supabaseUser?.email}
                    </div>
                    <div className="text-[10px] text-slate-400 capitalize">{effectiveRole}</div>
                  </div>
                )}

                <button
                  type="button"
                  onMouseEnter={() => setHoveredUserMenuItemId('theme')}
                  onClick={() => { toggleTheme(); setIsUserMenuOpen(false); }}
                  className={`relative flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium transition-colors cursor-pointer ${
                    hoveredUserMenuItemId === 'theme'
                      ? isLight ? 'text-slate-950' : 'text-white'
                      : isLight ? 'text-slate-700' : 'text-slate-200'
                  }`}
                >
                  {hoveredUserMenuItemId === 'theme' && (
                    <LiquidGlassPill layoutId="top-user-menu-glass-pill" isLight={isLight} />
                  )}
                  <span className="relative z-10 flex items-center gap-2">
                    {theme === 'dark' ? <Sun size={14} strokeWidth={1.75} className="text-amber-500" /> : <Moon size={14} strokeWidth={1.75} className={`transition-colors ${hoveredUserMenuItemId === 'theme' ? 'text-orange-500' : 'text-slate-500'}`} />}
                    <span>{theme === 'dark' ? 'Cambiar a Modo Claro' : 'Cambiar a Modo Oscuro'}</span>
                  </span>
                </button>

                <button
                  type="button"
                  onMouseEnter={() => setHoveredUserMenuItemId('left-panel')}
                  onClick={() => { setIsLeftSidebarCollapsed(!isLeftSidebarCollapsed); setIsUserMenuOpen(false); }}
                  className={`relative flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium transition-colors cursor-pointer ${
                    hoveredUserMenuItemId === 'left-panel'
                      ? isLight ? 'text-slate-950' : 'text-white'
                      : isLight ? 'text-slate-700' : 'text-slate-200'
                  }`}
                >
                  {hoveredUserMenuItemId === 'left-panel' && (
                    <LiquidGlassPill layoutId="top-user-menu-glass-pill" isLight={isLight} />
                  )}
                  <span className="relative z-10 flex items-center gap-2">
                    <PanelLeft size={14} strokeWidth={1.75} className={`transition-colors ${hoveredUserMenuItemId === 'left-panel' ? 'text-orange-500' : 'text-slate-400'}`} />
                    <span>{isLeftSidebarCollapsed ? 'Mostrar Catálogo' : 'Ocultar Catálogo'}</span>
                  </span>
                </button>

                <button
                  type="button"
                  onMouseEnter={() => setHoveredUserMenuItemId('right-panel')}
                  onClick={() => { setIsRightSidebarCollapsed(!isRightSidebarCollapsed); setIsUserMenuOpen(false); }}
                  className={`relative flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium transition-colors cursor-pointer ${
                    hoveredUserMenuItemId === 'right-panel'
                      ? isLight ? 'text-slate-950' : 'text-white'
                      : isLight ? 'text-slate-700' : 'text-slate-200'
                  }`}
                >
                  {hoveredUserMenuItemId === 'right-panel' && (
                    <LiquidGlassPill layoutId="top-user-menu-glass-pill" isLight={isLight} />
                  )}
                  <span className="relative z-10 flex items-center gap-2">
                    <PanelRight size={14} strokeWidth={1.75} className={`transition-colors ${hoveredUserMenuItemId === 'right-panel' ? 'text-orange-500' : 'text-slate-400'}`} />
                    <span>{isRightSidebarCollapsed ? 'Mostrar Inspector' : 'Ocultar Inspector'}</span>
                  </span>
                </button>

                <button
                  type="button"
                  onMouseEnter={() => setHoveredUserMenuItemId('backoffice')}
                  onClick={() => { setIsBackofficeOpen(true); setIsUserMenuOpen(false); }}
                  className={`relative flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-medium transition-colors cursor-pointer ${
                    hoveredUserMenuItemId === 'backoffice'
                      ? isLight ? 'text-slate-950' : 'text-white'
                      : isLight ? 'text-slate-700' : 'text-slate-200'
                  }`}
                >
                  {hoveredUserMenuItemId === 'backoffice' && (
                    <LiquidGlassPill layoutId="top-user-menu-glass-pill" isLight={isLight} />
                  )}
                  <Sliders size={14} strokeWidth={1.75} className={`relative z-10 transition-colors ${hoveredUserMenuItemId === 'backoffice' ? 'text-orange-500' : 'text-slate-400'}`} />
                  <span className="relative z-10">Backoffice & Precios</span>
                </button>

                <div className={`my-0.5 border-t ${isLight ? 'border-slate-200/70' : 'border-white/10'}`} />

                <button
                  type="button"
                  onMouseEnter={() => setHoveredUserMenuItemId('reset')}
                  onClick={() => { setIsResetModalOpen(true); setIsUserMenuOpen(false); }}
                  className={`relative flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-medium transition-colors cursor-pointer ${
                    isLight ? 'text-rose-600' : 'text-rose-400'
                  }`}
                >
                  {hoveredUserMenuItemId === 'reset' && (
                    <LiquidGlassPill layoutId="top-user-menu-glass-pill" isLight={isLight} variant="danger" />
                  )}
                  <RotateCcw size={14} strokeWidth={1.75} className="relative z-10" />
                  <span className="relative z-10">Partir de Cero</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </nav>

      {/* Drawer / Popover de Acciones Secundarias en Móvil */}
      {isMobileMenuOpen && (
        <div 
          onClick={() => setIsMobileMenuOpen(false)}
          className="lg:hidden fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex flex-col justify-end p-3 animate-in fade-in duration-150"
        >
          <div 
            onClick={(e) => e.stopPropagation()}
            className={`w-full rounded-2xl border p-4 shadow-2xl flex flex-col gap-2 max-h-[85vh] overflow-y-auto ${
              isLight ? 'bg-white border-slate-200 text-slate-900' : 'bg-zinc-900 border-white/10 text-white'
            }`}
          >
            <div className="flex items-center justify-between border-b pb-2 mb-1">
              <span className="text-xs uppercase font-extrabold tracking-wider text-orange-500">Acciones del Proyecto</span>
              <button onClick={() => setIsMobileMenuOpen(false)} className="p-1 rounded-md text-slate-400 hover:text-white cursor-pointer">
                <X size={18} />
              </button>
            </div>

            <button
              onClick={() => { setIsMobileMenuOpen(false); handleDirectCommercialPdfDownload(); }}
              className="flex items-center gap-3 p-3 rounded-xl bg-gradient-to-r from-orange-500 to-amber-600 text-white text-xs font-bold uppercase tracking-wider shadow-md cursor-pointer"
            >
              <Download size={16} />
              <span>Descargar Cotización PDF (3D y Precios)</span>
            </button>

            <button
              onClick={() => { setIsMobileMenuOpen(false); setRoomPlannerOpen(true); }}
              className="flex items-center gap-3 p-3 rounded-xl border border-orange-500/20 bg-orange-500/10 text-orange-400 text-xs font-bold uppercase tracking-wider cursor-pointer"
            >
              <Maximize2 size={16} />
              <span>Área de Cocina ({currentAreaM2.toFixed(2)} m²)</span>
            </button>

            <button
              onClick={() => { setIsMobileMenuOpen(false); setIsAiChatOpen(true); }}
              className="flex items-center justify-between p-3 rounded-xl border border-orange-500/30 bg-gradient-to-r from-orange-500/20 to-amber-500/20 text-orange-400 text-xs font-bold uppercase tracking-wider cursor-pointer"
            >
              <div className="flex items-center gap-3">
                {isFreeUser ? (
                  <Lock size={16} />
                ) : (
                  <img
                    src="/assets/ettore-avatar.jpg"
                    alt="Ettore"
                    className="w-5 h-5 rounded-full object-cover border border-black/20 shrink-0"
                  />
                )}
                <span>Ettore (Chat Planos & Diseño)</span>
              </div>
              <span className="text-[9px] px-1.5 py-0.5 rounded bg-orange-500 text-black font-mono font-extrabold">PRO</span>
            </button>

            <button
              onClick={() => { setIsMobileMenuOpen(false); setIsCountertopModalOpen(true); }}
              className="flex items-center gap-3 p-3 rounded-xl border border-amber-500/20 bg-amber-500/10 text-amber-400 text-xs font-bold uppercase tracking-wider cursor-pointer"
            >
              <Sparkles size={16} />
              <span>Cubiertas {countertopConfig.enabled ? '(Activada)' : ''}</span>
            </button>

            {canAccessIndustrialOutputs && (
              <button
                onClick={() => { setIsMobileMenuOpen(false); globalState.setIsPrinting(true); }}
                className="flex items-center gap-3 p-3 rounded-xl bg-gradient-to-r from-orange-600 to-amber-600 text-white text-xs font-bold uppercase tracking-wider shadow-md cursor-pointer"
              >
                <FileText size={16} />
                <span>Planos y Despiece de Fabricación</span>
              </button>
            )}

            {canAccessIndustrialOutputs && (
              <button
                onClick={() => { setIsMobileMenuOpen(false); setIsB2BQuoteOpen(true); }}
                className="flex items-center gap-3 p-3 rounded-xl border border-amber-500/30 bg-amber-500/10 text-amber-300 text-xs font-bold uppercase tracking-wider cursor-pointer"
              >
                <DollarSign size={16} />
                <span>Cotización Comercial B2B</span>
              </button>
            )}

            {canAccessIndustrialOutputs && (
              <button
                onClick={() => { setIsMobileMenuOpen(false); setIsBimModalOpen(true); }}
                className="flex items-center gap-3 p-3 rounded-xl border border-indigo-500/30 bg-indigo-500/10 text-indigo-300 text-xs font-bold uppercase tracking-wider cursor-pointer"
              >
                <Box size={16} />
                <span>Exportar 3D / BIM (.OBJ, .IFC, .DXF)</span>
              </button>
            )}

            <button
              onClick={() => {
                setIsMobileMenuOpen(false);
                if (activeCabinetId) setActiveCabinet(null);
                if (activeArchElementId) setActiveArchElement(null);
                setIsArModalOpen(true);
              }}
              className="flex items-center gap-3 p-3 rounded-xl border border-orange-500/40 bg-orange-500/15 text-orange-400 text-xs font-bold uppercase tracking-wider cursor-pointer"
            >
              <QrCode size={16} />
              <span>Ver en Realidad Aumentada (QR)</span>
            </button>

            <button
              onClick={() => { setIsMobileMenuOpen(false); setIsBackofficeOpen(true); }}
              className="flex items-center gap-3 p-3 rounded-xl border border-orange-500/30 bg-orange-500/10 text-orange-400 text-xs font-bold uppercase tracking-wider cursor-pointer"
            >
              <Sliders size={16} />
              <span>Backoffice & Modo Cliente</span>
            </button>

            <button
              onClick={() => { setIsMobileMenuOpen(false); setSaveModalReason('manual'); setIsSaveModalOpen(true); }}
              className="flex items-center gap-3 p-3 rounded-xl bg-orange-600 text-white text-xs font-bold uppercase tracking-wider cursor-pointer"
            >
              <Save size={16} />
              <span>Guardar Proyecto</span>
            </button>

            <button
              onClick={() => { toggleTheme(); }}
              className="flex items-center gap-3 p-3 rounded-xl border border-slate-700 bg-white/5 text-slate-300 text-xs font-bold uppercase tracking-wider cursor-pointer"
            >
              {theme === 'dark' ? <Sun size={16} className="text-amber-400" /> : <Moon size={16} className="text-slate-400" />}
              <span>{theme === 'dark' ? 'Cambiar a Modo Claro' : 'Cambiar a Modo Oscuro'}</span>
            </button>

            <button
              onClick={() => { setIsMobileMenuOpen(false); setIsResetModalOpen(true); }}
              className="flex items-center gap-3 p-3 rounded-xl border border-red-500/30 bg-red-500/10 text-red-400 text-xs font-bold uppercase tracking-wider cursor-pointer"
            >
              <RotateCcw size={16} />
              <span>Partir de Cero (Borrar Todo)</span>
            </button>
          </div>
        </div>
      )}

      <main className="flex flex-col lg:block flex-1 overflow-hidden relative">
         {/* Menú Lateral Izquierdo (Flotante Liquid Glass dinámico en Desktop, panel limpio en Móvil) */}
         <AnimatePresence>
           {isLeftSidebarCollapsed && (
             <motion.div
               key="left-sidebar-capsule"
               initial={{ opacity: 0, x: -16, scale: 0.94 }}
               animate={{ opacity: 1, x: 0, scale: 1 }}
               exit={{ opacity: 0, x: -12, scale: 0.94 }}
               transition={{ type: 'spring', stiffness: 420, damping: 32 }}
               onMouseLeave={() => setHoveredRailItem(null)}
               className={`hidden lg:flex flex-col items-center gap-1 py-2 px-1.5 z-20 absolute lg:top-[62px] xl:top-[66px] 2xl:top-[74px] lg:left-2 xl:left-2.5 2xl:left-3 w-[56px] max-h-[calc(100%-82px)] rounded-full border backdrop-blur-2xl pointer-events-auto select-none ${
                 isLight
                   ? 'bg-white/78 border-white/80 ring-1 ring-inset ring-white/90 shadow-[0_14px_38px_rgba(15,23,42,0.12)]'
                   : 'bg-zinc-950/72 border-white/15 ring-1 ring-inset ring-white/10 shadow-[0_18px_46px_rgba(0,0,0,0.55)]'
               }`}
             >
               {/* Cabecera de cápsula: Insignia de marca + botón circular flotante expandir (>) */}
               <div className="relative flex items-center justify-center w-full pb-1">
                 <button
                   type="button"
                   onClick={() => setIsLeftSidebarCollapsed(false)}
                   onMouseEnter={(e) => {
                     const rect = e.currentTarget.getBoundingClientRect();
                     setHoveredRailItem({
                       id: 'rail-brand',
                       label: 'Expandir Catálogo',
                       top: rect.top + rect.height / 2,
                       left: rect.right + 14,
                     });
                   }}
                   className="w-9 h-9 rounded-full bg-gradient-to-br from-orange-500 to-orange-600 text-white flex items-center justify-center shadow-[0_6px_16px_rgba(249,115,22,0.38)] hover:brightness-110 active:scale-95 transition-all cursor-pointer"
                   aria-label="Expandir Catálogo de Módulos"
                 >
                   <Box size={16} strokeWidth={2} />
                 </button>
                 <button
                   type="button"
                   onClick={() => setIsLeftSidebarCollapsed(false)}
                   onMouseEnter={(e) => {
                     const rect = e.currentTarget.getBoundingClientRect();
                     setHoveredRailItem({
                       id: 'rail-expand',
                       label: 'Expandir menú',
                       top: rect.top + rect.height / 2,
                       left: rect.right + 10,
                     });
                   }}
                   className={`absolute -right-3.5 top-1.5 w-6 h-6 rounded-full border flex items-center justify-center shadow-md transition-transform hover:scale-110 active:scale-95 cursor-pointer ${
                     isLight
                       ? 'bg-white border-slate-200/90 text-slate-700 hover:text-orange-600'
                       : 'bg-zinc-100 border-white/80 text-zinc-900 hover:text-orange-600'
                   }`}
                   aria-label="Expandir menú lateral"
                 >
                   <ChevronRight size={13} strokeWidth={2.25} />
                 </button>
               </div>

               {/* Íconos principales y categorías dentro de la cápsula */}
               <div className="flex flex-col items-center gap-0.5 w-full overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                 {[
                   {
                     id: 'rail-search',
                     label: 'Buscar módulo',
                     icon: <Search size={15} strokeWidth={1.85} />,
                     active: false,
                     hasDot: false,
                     badge: undefined as number | undefined,
                     onClick: expandSidebarToSearch,
                   },
                   {
                     id: 'rail-modules',
                     label: 'Catálogo de Módulos',
                     icon: <LayoutGrid size={15} strokeWidth={1.85} />,
                     active: leftTab === 'modules',
                     hasDot: false,
                     badge: undefined as number | undefined,
                     onClick: () => {
                       setLeftTab('modules');
                       setIsLeftSidebarCollapsed(false);
                     },
                   },
                   {
                     id: 'rail-scene',
                     label: 'Muebles en Escena',
                     icon: <ListOrdered size={15} strokeWidth={1.85} />,
                     active: leftTab === 'placed',
                     hasDot: false,
                     badge: cabinets.length > 0 ? cabinets.length : undefined,
                     onClick: () => {
                       setLeftTab('placed');
                       setIsLeftSidebarCollapsed(false);
                     },
                   },
                 ].map((item) => {
                   const isHovered = hoveredRailItem?.id === item.id;
                   return (
                     <button
                       key={item.id}
                       type="button"
                       onClick={item.onClick}
                       onMouseEnter={(e) => {
                         const rect = e.currentTarget.getBoundingClientRect();
                         setHoveredRailItem({
                           id: item.id,
                           label: item.label,
                           badge: item.badge,
                           top: rect.top + rect.height / 2,
                           left: rect.right + 14,
                         });
                       }}
                       className={`relative w-10 h-10 rounded-full flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
                         item.active
                           ? isLight
                             ? 'text-orange-600'
                             : 'text-orange-400'
                           : isLight
                             ? 'text-slate-600 hover:text-slate-900'
                             : 'text-zinc-300 hover:text-white'
                       }`}
                       aria-label={item.label}
                     >
                       {item.active && (
                         <span
                           aria-hidden="true"
                           className={`absolute inset-0.5 rounded-full border ${
                             isLight
                               ? 'bg-orange-500/12 border-orange-400/50 shadow-[inset_0_1px_1px_rgba(255,255,255,0.85)]'
                               : 'bg-white/12 border-white/25 shadow-[inset_0_1px_1px_rgba(255,255,255,0.2)]'
                           }`}
                         />
                       )}
                       {isHovered && (
                         <motion.span
                           layoutId="left-rail-glass-pill"
                           transition={{ type: 'spring', stiffness: 460, damping: 32, mass: 0.7 }}
                           className={`absolute inset-0.5 rounded-full border ${
                             isLight
                               ? 'bg-slate-900/[0.07] border-slate-300/80 shadow-[inset_0_1px_1px_rgba(255,255,255,0.9)]'
                               : 'bg-white/[0.14] border-white/25 shadow-[inset_0_1px_2px_rgba(255,255,255,0.2)]'
                           }`}
                         />
                       )}
                       <span className="relative z-10 flex items-center justify-center">{item.icon}</span>
                       {item.badge !== undefined && (
                         <span className="absolute top-1 right-1 z-20 min-w-[15px] h-[15px] px-1 rounded-full bg-orange-500 text-white text-[9px] font-bold tabular-nums flex items-center justify-center shadow-xs">
                           {item.badge}
                         </span>
                       )}
                     </button>
                   );
                 })}

                 <div className={`w-6 h-px my-1 shrink-0 ${isLight ? 'bg-slate-300/70' : 'bg-white/15'}`} />

                 {[
                   {
                     id: 'bases',
                     label: '1. Bases',
                     badge: 14,
                     icon: <ModuleMenuIcon kind="cat_bases" />,
                     active: ['place_base_1_door', 'place_base_1_door_1_drawer', 'place_base_2_doors', 'place_base_sink_2_doors', 'place_base_cooktop_3_drawers', 'place_base_4_drawers', 'place_base_3_drawers_veggie', 'place_base_2_pot_drawers', 'place_base_2_drawers_1_pot', 'place_base_spice_rack', 'place_base_wine_rack', 'place_base_corner_blind', 'place_base_corner_l', 'place_base_peninsula_connector'].includes(toolMode),
                   },
                   {
                     id: 'torres',
                     label: '2. Torres & Despensas',
                     badge: 10,
                     icon: <ModuleMenuIcon kind="cat_torres" />,
                     active: ['place_tall_1_door', 'place_tall_split_2_doors', 'place_tall_oven_micro', 'place_tall_inner_drawers', 'place_tall_microwave_niche', 'place_tall_open', 'place_tall_wine_rack', 'place_tall_2_doors', 'place_tall_terminal_shelves'].includes(toolMode),
                   },
                   {
                     id: 'murales',
                     label: '3. Murales & Aéreos',
                     badge: 11,
                     icon: <ModuleMenuIcon kind="cat_murales" />,
                     active: ['place_wall_1_door', 'place_wall_2_doors', 'place_wall_lift_up', 'place_wall_lift_up_double', 'place_wall_microwave_niche', 'place_wall_open', 'place_wall_corner_blind', 'place_wall_wine_rack', 'place_wall_hood_new_flow', 'place_wall_door_shelf', 'place_wall_over_fridge'].includes(toolMode),
                   },
                   {
                     id: 'isla',
                     label: '4. Muebles Isla',
                     badge: 8,
                     icon: <ModuleMenuIcon kind="cat_isla" />,
                     active: ['place_island', 'place_island_4_drawers', 'place_island_2_drawers_1_pot', 'place_island_1_door', 'place_island_2_doors', 'place_island_sink_2_doors', 'place_island_cooktop_3_drawers', 'place_island_wine_rack'].includes(toolMode),
                   },
                   {
                     id: 'cubierta_auxiliar',
                     label: '5. Cubiertas Auxiliares',
                     badge: 2,
                     icon: <ModuleMenuIcon kind="cat_cubierta_aux" />,
                     active: Boolean(activeAuxCountertopId),
                   },
                   {
                     id: 'arch',
                     label: '6. Elementos Arquitectónicos',
                     badge: 3,
                     icon: <ModuleMenuIcon kind="cat_arch" />,
                     active: ['place_arch_door', 'place_arch_window', 'place_arch_pillar'].includes(toolMode),
                   },
                   {
                     id: 'deco',
                     label: '7. Decoración',
                     badge: 6,
                     icon: <Sparkles size={14} strokeWidth={1.75} />,
                     active: ['place_deco_stove', 'place_deco_fridge', 'place_deco_hood', 'place_deco_plant', 'place_deco_dishwasher', 'place_deco_barstool'].includes(toolMode),
                   },
                   {
                     id: 'closets',
                     label: 'Clósets & Roperos',
                     badge: 7,
                     icon: <ModuleMenuIcon kind="cat_closets" />,
                     active: ['place_closet_hanger', 'place_closet_mixed', 'place_closet_shelves', 'place_closet_drawers', 'place_closet_2_doors', 'place_closet_walkin', 'place_closet_inner_drawers'].includes(toolMode),
                   },
                 ].map((cat) => {
                   const isHovered = hoveredRailItem?.id === `rail-cat-${cat.id}`;
                   const isOpenCat = Boolean(moduleAccordions[cat.id]);
                   return (
                     <button
                       key={cat.id}
                       type="button"
                       onClick={() => expandSidebarToCategory(cat.id)}
                       onMouseEnter={(e) => {
                         const rect = e.currentTarget.getBoundingClientRect();
                         setHoveredRailItem({
                           id: `rail-cat-${cat.id}`,
                           label: cat.label,
                           badge: cat.badge,
                           top: rect.top + rect.height / 2,
                           left: rect.right + 14,
                         });
                       }}
                       className={`relative w-10 h-9 rounded-full flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
                         cat.active
                           ? 'text-orange-500'
                           : isOpenCat
                             ? isLight
                               ? 'text-slate-800'
                               : 'text-white'
                             : isLight
                               ? 'text-slate-500 hover:text-slate-900'
                               : 'text-zinc-400 hover:text-white'
                       }`}
                       aria-label={cat.label}
                     >
                       {cat.active && (
                         <span
                           aria-hidden="true"
                           className={`absolute inset-0.5 rounded-full border ${
                             isLight
                               ? 'bg-orange-500/12 border-orange-400/50'
                               : 'bg-orange-500/20 border-orange-400/45'
                           }`}
                         />
                       )}
                       {isHovered && (
                         <motion.span
                           layoutId="left-rail-glass-pill"
                           transition={{ type: 'spring', stiffness: 460, damping: 32, mass: 0.7 }}
                           className={`absolute inset-0.5 rounded-full border ${
                             isLight
                               ? 'bg-slate-900/[0.07] border-slate-300/80 shadow-[inset_0_1px_1px_rgba(255,255,255,0.9)]'
                               : 'bg-white/[0.14] border-white/25 shadow-[inset_0_1px_2px_rgba(255,255,255,0.2)]'
                           }`}
                         />
                       )}
                       <span className="relative z-10 flex items-center justify-center">{cat.icon}</span>
                       {cat.active && (
                         <span className="absolute top-1.5 right-1.5 z-20 w-1.5 h-1.5 rounded-full bg-orange-500 shadow-[0_0_6px_rgba(249,115,22,0.8)]" />
                       )}
                     </button>
                   );
                 })}
               </div>
             </motion.div>
           )}
         </AnimatePresence>

         {/* Tooltip Flotante Liquid Glass para el Rail Colapsado (Desktop) */}
         <AnimatePresence>
           {isLeftSidebarCollapsed && hoveredRailItem && (
             <motion.div
               key="left-rail-tooltip"
               initial={{ opacity: 0, x: -6, scale: 0.96 }}
               animate={{ opacity: 1, x: 0, scale: 1, top: hoveredRailItem.top }}
               exit={{ opacity: 0, x: -4, scale: 0.96 }}
               transition={{ type: 'spring', stiffness: 520, damping: 34, mass: 0.6 }}
               style={{ left: hoveredRailItem.left, top: hoveredRailItem.top }}
               className={`hidden lg:flex fixed -translate-y-1/2 z-40 pointer-events-none items-center gap-2 px-3 py-1.5 rounded-xl border backdrop-blur-2xl whitespace-nowrap text-xs font-medium ${
                 isLight
                   ? 'bg-white/88 border-white/90 text-slate-800 shadow-[0_10px_28px_rgba(15,23,42,0.14)] ring-1 ring-slate-200/70'
                   : 'bg-zinc-900/86 border-white/15 text-zinc-100 shadow-[0_12px_32px_rgba(0,0,0,0.55)] ring-1 ring-inset ring-white/10'
               }`}
             >
               <span>{hoveredRailItem.label}</span>
               {hoveredRailItem.badge !== undefined && (
                 <span className={`px-1.5 py-0.5 rounded-md text-[10px] font-semibold tabular-nums ${
                   isLight ? 'bg-orange-500/12 text-orange-700' : 'bg-white/12 text-zinc-200'
                 }`}>
                   {hoveredRailItem.badge}
                 </span>
               )}
             </motion.div>
           )}
         </AnimatePresence>

         {/* Panel Expandido del Menú Lateral Izquierdo (Desktop Liquid Glass + Móvil limpio) */}
         <motion.div
           initial={false}
           animate={{ opacity: isLeftSidebarCollapsed ? 0 : 1, x: isLeftSidebarCollapsed ? -14 : 0 }}
           transition={{ type: 'spring', stiffness: 400, damping: 32 }}
           className={`${isLeftSidebarCollapsed ? 'hidden' : ((activeMobileTab === 'catalog' || activeMobileTab === 'scene') ? 'flex' : 'hidden lg:flex')} flex-col gap-2 2xl:gap-2.5 z-20 order-3 lg:order-none flex-1 lg:flex-none w-full lg:w-[214px] xl:w-[228px] 2xl:w-[264px] min-h-0 h-auto lg:h-auto lg:absolute lg:top-[62px] xl:top-[66px] 2xl:top-[74px] lg:bottom-2 xl:bottom-2.5 2xl:bottom-3 lg:left-2 xl:left-2.5 2xl:left-3 lg:pointer-events-none border-t lg:border-0 ${isLight ? 'bg-white lg:bg-transparent border-slate-200' : 'bg-zinc-900 lg:bg-transparent border-white/10'}`}
         >

            {/* En móvil: Acceso a Dibujar Tramo Muro directo cuando se está en pestaña Catálogo */}
            {activeMobileTab === 'catalog' && (
              <div className={`lg:hidden p-3 border-b ${isLight ? 'border-slate-200 bg-slate-50/70' : 'border-white/10 bg-white/5'}`}>
                <ToolButton isLight={isLight} active={toolMode === 'draw_wall'} onClick={() => { if (activeCabinetId) setActiveCabinet(null); if (activeArchElementId) setActiveArchElement(null); setToolMode('draw_wall'); setViewMode('2d'); }} icon={<PenTool size={15} strokeWidth={1.75}/>} label="Dibujar Tramo Muro (2D)" />
              </div>
            )}

            {/* Tarjeta Superior Separada: Selector segmentado Liquid Glass Módulos / Escena (Desktop >= lg) */}
            <div className={`relative hidden lg:flex items-center gap-1 p-1 rounded-2xl border backdrop-blur-2xl pointer-events-auto shrink-0 transition-all ${
              isLight
                ? 'bg-white/80 border-white/85 ring-1 ring-inset ring-white/90 shadow-[0_10px_30px_rgba(15,23,42,0.08)]'
                : 'bg-zinc-950/75 border-white/15 ring-1 ring-inset ring-white/10 shadow-[0_12px_34px_rgba(0,0,0,0.48)]'
            }`}>
              <div className="grid grid-cols-2 flex-1 min-w-0 relative" onMouseLeave={() => setHoveredLeftTabId(null)}>
                <button
                  onClick={() => setLeftTab('modules')}
                  onMouseEnter={() => setHoveredLeftTabId('modules')}
                  className={`relative flex items-center justify-center gap-1 2xl:gap-1.5 py-1.5 2xl:py-2 px-1.5 2xl:px-2 rounded-xl text-[11px] 2xl:text-xs font-medium transition-colors cursor-pointer ${
                    leftTab === 'modules'
                      ? isLight
                        ? 'text-slate-900 font-semibold'
                        : 'text-white font-semibold'
                      : isLight
                        ? 'text-slate-500 hover:text-slate-900'
                        : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {leftTab === 'modules' && (
                    <motion.span
                      layoutId="left-tab-active-pill"
                      transition={{ type: 'spring', stiffness: 460, damping: 32 }}
                      className={`absolute inset-0 rounded-xl border ${
                        isLight
                          ? 'bg-white/95 border-slate-200/80 shadow-[0_2px_8px_rgba(15,23,42,0.07),inset_0_1px_1px_rgba(255,255,255,0.9)]'
                          : 'bg-white/[0.13] border-white/20 shadow-[inset_0_1px_1px_rgba(255,255,255,0.2)]'
                      }`}
                    />
                  )}
                  {hoveredLeftTabId === 'modules' && leftTab !== 'modules' && (
                    <LiquidGlassPill layoutId="left-tab-hover-pill" isLight={isLight} variant="subtle" />
                  )}
                  <Box size={13} strokeWidth={1.75} className={`relative z-10 shrink-0 transition-colors ${leftTab === 'modules' || hoveredLeftTabId === 'modules' ? 'text-orange-500' : 'text-slate-400'}`} />
                  <span className="relative z-10 truncate">Módulos</span>
                </button>
                <button
                  onClick={() => setLeftTab('placed')}
                  onMouseEnter={() => setHoveredLeftTabId('placed')}
                  className={`relative flex items-center justify-center gap-1 2xl:gap-1.5 py-1.5 2xl:py-2 px-1.5 2xl:px-2 rounded-xl text-[11px] 2xl:text-xs font-medium transition-colors cursor-pointer ${
                    leftTab === 'placed'
                      ? isLight
                        ? 'text-slate-900 font-semibold'
                        : 'text-white font-semibold'
                      : isLight
                        ? 'text-slate-500 hover:text-slate-900'
                        : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {leftTab === 'placed' && (
                    <motion.span
                      layoutId="left-tab-active-pill"
                      transition={{ type: 'spring', stiffness: 460, damping: 32 }}
                      className={`absolute inset-0 rounded-xl border ${
                        isLight
                          ? 'bg-white/95 border-slate-200/80 shadow-[0_2px_8px_rgba(15,23,42,0.07),inset_0_1px_1px_rgba(255,255,255,0.9)]'
                          : 'bg-white/[0.13] border-white/20 shadow-[inset_0_1px_1px_rgba(255,255,255,0.2)]'
                      }`}
                    />
                  )}
                  {hoveredLeftTabId === 'placed' && leftTab !== 'placed' && (
                    <LiquidGlassPill layoutId="left-tab-hover-pill" isLight={isLight} variant="subtle" />
                  )}
                  <ListOrdered size={13} strokeWidth={1.75} className={`relative z-10 shrink-0 transition-colors ${leftTab === 'placed' || hoveredLeftTabId === 'placed' ? 'text-orange-500' : 'text-slate-400'}`} />
                  <span className="relative z-10 truncate">Escena</span>
                  {cabinets.length > 0 && (
                    <span className={`relative z-10 min-w-[16px] 2xl:min-w-[18px] h-[16px] 2xl:h-[18px] px-1 inline-flex items-center justify-center rounded-full text-[9.5px] 2xl:text-[10px] font-semibold tabular-nums shrink-0 ${
                      leftTab === 'placed'
                        ? isLight ? 'bg-orange-500/15 text-orange-700' : 'bg-orange-500/25 text-orange-300'
                        : isLight ? 'bg-slate-200/80 text-slate-600' : 'bg-white/10 text-slate-300'
                    }`}>
                      {cabinets.length}
                    </span>
                  )}
                </button>
              </div>
              <button
                type="button"
                onClick={() => setIsLeftSidebarCollapsed(true)}
                className={`absolute -right-3 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full border flex items-center justify-center shadow-md transition-transform hover:scale-110 active:scale-95 cursor-pointer z-20 ${
                  isLight
                    ? 'bg-white border-slate-200/90 text-slate-600 hover:text-orange-600'
                    : 'bg-zinc-100 border-white/80 text-zinc-900 hover:text-orange-600'
                }`}
                title="Contraer a barra lateral compacta"
                aria-label="Contraer Catálogo de Módulos"
              >
                <ChevronLeft size={13} strokeWidth={2.25} />
              </button>
            </div>

            {/* Tarjeta Principal Flotante: Catálogo de Módulos o Lista de Escena */}
            <div className={`flex-1 lg:flex-initial min-h-0 flex flex-col lg:rounded-3xl lg:border lg:backdrop-blur-2xl lg:pointer-events-auto overflow-hidden transition-all ${
              isLight
                ? 'lg:bg-white/80 lg:border-white/85 lg:ring-1 lg:ring-inset lg:ring-white/90 lg:shadow-[0_14px_38px_rgba(15,23,42,0.09)]'
                : 'lg:bg-zinc-950/74 lg:border-white/15 lg:ring-1 lg:ring-inset lg:ring-white/10 lg:shadow-[0_16px_42px_rgba(0,0,0,0.5)]'
            }`}>
              <div
                className={`p-3 lg:p-2.5 2xl:p-3.5 flex-1 lg:flex-initial lg:min-h-0 overflow-y-auto ${isLight ? 'custom-scrollbar-light' : 'custom-scrollbar'}`}
                onScroll={() => setHoveredModulePreview(null)}
                onMouseLeave={() => {
                  setHoveredModulePreview(null);
                  setHoveredLeftCategoryId(null);
                  setHoveredSceneItemId(null);
                }}
              >
                 {leftTab === 'modules' ? (
                   <div className="flex flex-col gap-1.5 2xl:gap-2">
                     <div className={`text-[10.5px] 2xl:text-[11px] font-semibold uppercase tracking-wider px-1 ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                       Módulos
                     </div>

                     {/* Buscador Rápido de Módulos */}
                     <div className="relative mb-0.5 2xl:mb-1">
                       <Search size={13} strokeWidth={1.75} className={`absolute left-2.5 2xl:left-3 top-1/2 -translate-y-1/2 ${isLight ? 'text-slate-400' : 'text-zinc-500'}`} />
                       <input
                         ref={moduleSearchInputRef}
                         type="text"
                         value={moduleSearchQuery}
                         onChange={(e) => setModuleSearchQuery(e.target.value)}
                         placeholder="Buscar módulo..."
                         className={`w-full pl-8 pr-7 py-1.5 2xl:py-2 text-[11px] 2xl:text-xs rounded-xl border outline-none transition-all ${
                           isLight
                             ? 'bg-white/75 border-slate-200/80 text-slate-700 placeholder-slate-400 focus:bg-white focus:border-orange-400 focus:ring-2 focus:ring-orange-500/15'
                             : 'bg-white/[0.06] border-white/12 text-zinc-100 placeholder-zinc-400 focus:bg-white/[0.09] focus:border-orange-500/70'
                         }`}
                       />
                       {moduleSearchQuery && (
                         <button
                           onClick={() => setModuleSearchQuery('')}
                           className={`absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 rounded-md text-xs cursor-pointer ${isLight ? 'text-slate-400 hover:text-slate-600' : 'text-zinc-400 hover:text-white'}`}
                           title="Limpiar búsqueda"
                         >
                           <X size={12} />
                         </button>
                       )}
                     </div>

                     {(() => {
                       const searchQ = moduleSearchQuery.trim().toLowerCase();
                       const matchesQ = (label: string) => !searchQ || label.toLowerCase().includes(searchQ);
                       const basesHasMatch = !searchQ || ['1 puerta', '1 pta + 1 cajón', '2 puertas', 'lavaplatos', 'encimera', '4 cajones', '2 cajones + 1 ollero', '2 caj. + 1 ollero', '2 olleros', 'especiero', 'botellero', 'esquinero ciego', 'esquinero en l', 'conexión base península', 'conexion base peninsula', 'península', 'peninsula', 'bases'].some(s => s.includes(searchQ));
                       const torresHasMatch = !searchQ || ['1 pta larga', '2 ptas', 'torre horno', 'despensa cajones', 'nicho micro', 'repisas a la vista', 'torre repisas', 'botellero despensa', 'despensa 2 puertas', 'torres'].some(s => s.includes(searchQ));
                       const muralesHasMatch = !searchQ || ['aéreo 1 puerta', 'aéreo 2 puertas', 'pta elevable', 'doble pta', 'nicho micro', 'repisas', 'esquinero', 'botellero', 'new flow 60', 'sobre refrigerador', 'refrigerador', 'refri', 'murales'].some(s => s.includes(searchQ));
                       const islaHasMatch = !searchQ || ['isla 2 olleros', 'isla 4 cajones', 'isla 2 caj', 'isla 1 puerta', 'isla 2 puertas', 'isla lavaplatos', 'lavaplatos', 'isla encimera', 'encimera', 'botellero isla', 'isla'].some(s => s.includes(searchQ));
                       const cubiertaAuxHasMatch = !searchQ || ['cubierta auxiliar', 'mesa comedor', 'madera', 'lenga', 'ignis terra', 'mesa recta', 'mesa en l', 'barra'].some(s => s.includes(searchQ));
                       const closetsHasMatch = !searchQ || ['barra + maletero', 'mixto', 'lencero', 'cajonera', 'clóset 2 puertas', 'walk-in', 'cajones ocultos', 'closet', 'ropéro'].some(s => s.includes(searchQ));
                       const archHasMatch = !searchQ || ['puerta', 'ventana', 'pilar', 'muro corto', 'arquitectónicos'].some(s => s.includes(searchQ));
                       const decoHasMatch = !searchQ || ['cocina fdv 90', 'refrigerador sbs', 'campana fdv conic 90', 'planta interior', 'lavavajillas', 'piso barra', 'taburete', 'decoración'].some(s => s.includes(searchQ));
                       const hasAnyMatch = basesHasMatch || torresHasMatch || muralesHasMatch || islaHasMatch || cubiertaAuxHasMatch || closetsHasMatch || archHasMatch || decoHasMatch;

                     return (
                       <>
                         {searchQ && !hasAnyMatch && (
                           <div className={`p-4 rounded-xl border text-center text-xs ${isLight ? 'bg-slate-50 border-slate-200 text-slate-500' : 'bg-white/5 border-white/10 text-zinc-400'}`}>
                             No se encontraron módulos para "{moduleSearchQuery}"
                           </div>
                         )}

                         {/* 1. Bases */}
                         {basesHasMatch && (
                           <ModuleCategoryAccordion
                             id="bases"
                             title="1. Bases"
                             count={14}
                             icon={<ModuleMenuIcon kind="cat_bases" />}
                             isOpen={Boolean(moduleAccordions.bases || searchQ)}
                             onToggle={() => toggleModuleAccordion('bases')}
                             hasActiveTool={['place_base_1_door', 'place_base_1_door_1_drawer', 'place_base_2_doors', 'place_base_sink_2_doors', 'place_base_cooktop_3_drawers', 'place_base_4_drawers', 'place_base_3_drawers_veggie', 'place_base_2_pot_drawers', 'place_base_2_drawers_1_pot', 'place_base_spice_rack', 'place_base_wine_rack', 'place_base_corner_blind', 'place_base_corner_l', 'place_base_peninsula_connector'].includes(toolMode)}
                             isLight={isLight}
                             isHovered={hoveredLeftCategoryId === 'bases'}
                             onHoverStart={() => setHoveredLeftCategoryId('bases')}
                             hoverLayoutId="left-sidebar-cat-glass-pill"
                           >
                             {matchesQ('1 Puerta') && <ToolButton isLight={isLight} active={toolMode === 'place_base_1_door'} onClick={() => handleInsertModule('place_base_1_door')} previewToolId="place_base_1_door" onHoverPreview={setHoveredModulePreview} icon={<ModuleMenuIcon kind="base_1_door" />} label="1 Puerta" />}
                             {matchesQ('1 Pta + 1 Cajón') && <ToolButton isLight={isLight} active={toolMode === 'place_base_1_door_1_drawer'} onClick={() => handleInsertModule('place_base_1_door_1_drawer')} previewToolId="place_base_1_door_1_drawer" onHoverPreview={setHoveredModulePreview} icon={<ModuleMenuIcon kind="base_1_door_1_drawer" />} label="1 Pta + 1 Cajón" />}
                             {matchesQ('2 Puertas') && <ToolButton isLight={isLight} active={toolMode === 'place_base_2_doors'} onClick={() => handleInsertModule('place_base_2_doors')} previewToolId="place_base_2_doors" onHoverPreview={setHoveredModulePreview} icon={<ModuleMenuIcon kind="base_2_doors" />} label="2 Puertas" />}
                             {matchesQ('Lavaplatos (2 Puertas)') && <ToolButton isLight={isLight} active={toolMode === 'place_base_sink_2_doors'} onClick={() => handleInsertModule('place_base_sink_2_doors')} previewToolId="place_base_sink_2_doors" onHoverPreview={setHoveredModulePreview} icon={<ModuleMenuIcon kind="base_sink_2_doors" />} label="Lavaplatos (2 Puertas)" />}
                             {matchesQ('Encimera (3 Cajones, 1° Fijo)') && <ToolButton isLight={isLight} active={toolMode === 'place_base_cooktop_3_drawers'} onClick={() => handleInsertModule('place_base_cooktop_3_drawers')} previewToolId="place_base_cooktop_3_drawers" onHoverPreview={setHoveredModulePreview} icon={<ModuleMenuIcon kind="base_cooktop_3_drawers" />} label="Encimera (3 Cajones, 1° Fijo)" />}
                             {matchesQ('4 Cajones') && <ToolButton isLight={isLight} active={toolMode === 'place_base_4_drawers'} onClick={() => handleInsertModule('place_base_4_drawers')} previewToolId="place_base_4_drawers" onHoverPreview={setHoveredModulePreview} icon={<ModuleMenuIcon kind="base_4_drawers" />} label="4 Cajones" />}
                             {matchesQ('Verdulero 3 Cajones') && <ToolButton isLight={isLight} active={toolMode === 'place_base_3_drawers_veggie'} onClick={() => handleInsertModule('place_base_3_drawers_veggie')} previewToolId="place_base_3_drawers_veggie" onHoverPreview={setHoveredModulePreview} icon={<ModuleMenuIcon kind="base_3_drawers_veggie" />} label="Verdulero 3 Cajones" />}
                             {matchesQ('2 Olleros') && <ToolButton isLight={isLight} active={toolMode === 'place_base_2_pot_drawers'} onClick={() => handleInsertModule('place_base_2_pot_drawers')} previewToolId="place_base_2_pot_drawers" onHoverPreview={setHoveredModulePreview} icon={<ModuleMenuIcon kind="base_2_pot_drawers" />} label="2 Olleros" />}
                             {(matchesQ('2 Cajones + 1 Ollero') || matchesQ('2 Caj. + 1 Ollero')) && <ToolButton isLight={isLight} active={toolMode === 'place_base_2_drawers_1_pot'} onClick={() => handleInsertModule('place_base_2_drawers_1_pot')} previewToolId="place_base_2_drawers_1_pot" onHoverPreview={setHoveredModulePreview} icon={<ModuleMenuIcon kind="base_2_drawers_1_pot" />} label="2 Caj. + 1 Ollero" />}
                             {matchesQ('Especiero') && <ToolButton isLight={isLight} active={toolMode === 'place_base_spice_rack'} onClick={() => handleInsertModule('place_base_spice_rack')} previewToolId="place_base_spice_rack" onHoverPreview={setHoveredModulePreview} icon={<ModuleMenuIcon kind="base_spice_rack" />} label="Especiero" />}
                             {matchesQ('Botellero Base') && <ToolButton isLight={isLight} active={toolMode === 'place_base_wine_rack'} onClick={() => handleInsertModule('place_base_wine_rack')} previewToolId="place_base_wine_rack" onHoverPreview={setHoveredModulePreview} icon={<ModuleMenuIcon kind="base_wine_rack" />} label="Botellero Base" />}
                             {matchesQ('Esquinero Ciego') && <ToolButton isLight={isLight} active={toolMode === 'place_base_corner_blind'} onClick={() => handleInsertModule('place_base_corner_blind')} previewToolId="place_base_corner_blind" onHoverPreview={setHoveredModulePreview} icon={<ModuleMenuIcon kind="base_corner_blind" />} label="Esquinero Ciego" />}
                             {matchesQ('Esquinero en L (90x90)') && <ToolButton isLight={isLight} active={toolMode === 'place_base_corner_l'} onClick={() => handleInsertModule('place_base_corner_l')} previewToolId="place_base_corner_l" onHoverPreview={setHoveredModulePreview} icon={<ModuleMenuIcon kind="base_corner_l" />} label="Esquinero en L (90x90)" />}
                             {(matchesQ('Conexión Base Península') || matchesQ('Conexion Base Peninsula')) && <ToolButton isLight={isLight} active={toolMode === 'place_base_peninsula_connector'} onClick={() => handleInsertModule('place_base_peninsula_connector')} previewToolId="place_base_1_door" onHoverPreview={setHoveredModulePreview} icon={<ModuleMenuIcon kind="base_peninsula_connector" />} label="Conexión Base Península" />}
                           </ModuleCategoryAccordion>
                         )}

                         {/* 2. Torres & Despensas */}
                         {torresHasMatch && (
                           <ModuleCategoryAccordion
                             id="torres"
                             title="2. Torres & Despensas"
                             count={10}
                             icon={<ModuleMenuIcon kind="cat_torres" />}
                             isOpen={Boolean(moduleAccordions.torres || searchQ)}
                             onToggle={() => toggleModuleAccordion('torres')}
                             hasActiveTool={['place_tall_1_door', 'place_tall_split_2_doors', 'place_tall_oven_micro', 'place_tall_inner_drawers', 'place_tall_microwave_niche', 'place_tall_open', 'place_tall_wine_rack', 'place_tall_2_doors', 'place_tall_terminal_shelves'].includes(toolMode)}
                             isLight={isLight}
                             isHovered={hoveredLeftCategoryId === 'torres'}
                             onHoverStart={() => setHoveredLeftCategoryId('torres')}
                             hoverLayoutId="left-sidebar-cat-glass-pill"
                           >
                             {matchesQ('1 Pta Larga (Repisas)') && <ToolButton isLight={isLight} active={toolMode === 'place_tall_1_door'} onClick={() => handleInsertModule('place_tall_1_door')} previewToolId="place_tall_1_door" onHoverPreview={setHoveredModulePreview} icon={<ModuleMenuIcon kind="tall_1_door" />} label="1 Pta Larga (Repisas)" />}
                             {matchesQ('2 Ptas (Línea Base + Alta)') && <ToolButton isLight={isLight} active={toolMode === 'place_tall_split_2_doors'} onClick={() => handleInsertModule('place_tall_split_2_doors')} previewToolId="place_tall_split_2_doors" onHoverPreview={setHoveredModulePreview} icon={<ModuleMenuIcon kind="tall_split_2_doors" />} label="2 Ptas (Línea Base + Alta)" />}
                             {matchesQ('Torre Horno + Micro Empotrado') && <ToolButton isLight={isLight} active={toolMode === 'place_tall_oven_micro'} onClick={() => handleInsertModule('place_tall_oven_micro')} previewToolId="place_tall_oven_micro" onHoverPreview={setHoveredModulePreview} icon={<ModuleMenuIcon kind="tall_oven_micro" />} label="Torre Horno + Micro Empotrado" />}
                             {matchesQ('Despensa Cajones Interiores') && <ToolButton isLight={isLight} active={toolMode === 'place_tall_inner_drawers'} onClick={() => handleInsertModule('place_tall_inner_drawers')} previewToolId="place_tall_inner_drawers" onHoverPreview={setHoveredModulePreview} icon={<ModuleMenuIcon kind="tall_inner_drawers" />} label="Despensa Cajones Interiores" />}
                             {matchesQ('Nicho Micro Portátil') && <ToolButton isLight={isLight} active={toolMode === 'place_tall_microwave_niche'} onClick={() => handleInsertModule('place_tall_microwave_niche')} previewToolId="place_tall_microwave_niche" onHoverPreview={setHoveredModulePreview} icon={<ModuleMenuIcon kind="tall_microwave_niche" />} label="Nicho Micro Portátil" />}
                             {matchesQ('Repisas a la Vista') && <ToolButton isLight={isLight} active={toolMode === 'place_tall_open'} onClick={() => handleInsertModule('place_tall_open')} previewToolId="place_tall_open" onHoverPreview={setHoveredModulePreview} icon={<ModuleMenuIcon kind="tall_open" />} label="Repisas a la Vista" />}
                             {matchesQ('Torre Repisas Terminales') && <ToolButton isLight={isLight} active={toolMode === 'place_tall_terminal_shelves'} onClick={() => handleInsertModule('place_tall_terminal_shelves')} previewToolId="place_tall_terminal_shelves" onHoverPreview={setHoveredModulePreview} icon={<ModuleMenuIcon kind="tall_terminal_shelves" />} label="Torre Repisas Terminales" />}
                             {matchesQ('Botellero Despensa') && <ToolButton isLight={isLight} active={toolMode === 'place_tall_wine_rack'} onClick={() => handleInsertModule('place_tall_wine_rack')} previewToolId="place_tall_wine_rack" onHoverPreview={setHoveredModulePreview} icon={<ModuleMenuIcon kind="tall_wine_rack" />} label="Botellero Despensa" />}
                             {matchesQ('Despensa 2 Puertas') && <ToolButton isLight={isLight} active={toolMode === 'place_tall_2_doors'} onClick={() => handleInsertModule('place_tall_2_doors')} previewToolId="place_tall_2_doors" onHoverPreview={setHoveredModulePreview} icon={<ModuleMenuIcon kind="tall_2_doors" />} label="Despensa 2 Puertas" />}
                           </ModuleCategoryAccordion>
                         )}

                         {/* 3. Murales & Aéreos */}
                         {muralesHasMatch && (
                           <ModuleCategoryAccordion
                             id="murales"
                             title="3. Murales & Aéreos"
                             count={11}
                             icon={<ModuleMenuIcon kind="cat_murales" />}
                             isOpen={Boolean(moduleAccordions.murales || searchQ)}
                             onToggle={() => toggleModuleAccordion('murales')}
                             hasActiveTool={['place_wall_1_door', 'place_wall_2_doors', 'place_wall_lift_up', 'place_wall_lift_up_double', 'place_wall_microwave_niche', 'place_wall_open', 'place_wall_corner_blind', 'place_wall_wine_rack', 'place_wall_hood_new_flow', 'place_wall_door_shelf', 'place_wall_over_fridge'].includes(toolMode)}
                             isLight={isLight}
                             isHovered={hoveredLeftCategoryId === 'murales'}
                             onHoverStart={() => setHoveredLeftCategoryId('murales')}
                             hoverLayoutId="left-sidebar-cat-glass-pill"
                           >
                             {matchesQ('1. Aéreo 1 Puerta') && <ToolButton isLight={isLight} active={toolMode === 'place_wall_1_door'} onClick={() => handleInsertModule('place_wall_1_door')} previewToolId="place_wall_1_door" onHoverPreview={setHoveredModulePreview} icon={<ModuleMenuIcon kind="wall_1_door" />} label="1. Aéreo 1 Puerta" />}
                             {matchesQ('2. Aéreo 2 Puertas') && <ToolButton isLight={isLight} active={toolMode === 'place_wall_2_doors'} onClick={() => handleInsertModule('place_wall_2_doors')} previewToolId="place_wall_2_doors" onHoverPreview={setHoveredModulePreview} icon={<ModuleMenuIcon kind="wall_2_doors" />} label="2. Aéreo 2 Puertas" />}
                             {matchesQ('3. Pta Elevable Aventos') && <ToolButton isLight={isLight} active={toolMode === 'place_wall_lift_up'} onClick={() => handleInsertModule('place_wall_lift_up')} previewToolId="place_wall_lift_up" onHoverPreview={setHoveredModulePreview} icon={<ModuleMenuIcon kind="wall_lift_up" />} label="3. Pta Elevable Aventos" />}
                             {matchesQ('4. Doble Pta Elevable') && <ToolButton isLight={isLight} active={toolMode === 'place_wall_lift_up_double'} onClick={() => handleInsertModule('place_wall_lift_up_double')} previewToolId="place_wall_lift_up_double" onHoverPreview={setHoveredModulePreview} icon={<ModuleMenuIcon kind="wall_lift_up_double" />} label="4. Doble Pta Elevable" />}
                             {matchesQ('5. Nicho Micro + Pta Sup') && <ToolButton isLight={isLight} active={toolMode === 'place_wall_microwave_niche'} onClick={() => handleInsertModule('place_wall_microwave_niche')} previewToolId="place_wall_microwave_niche" onHoverPreview={setHoveredModulePreview} icon={<ModuleMenuIcon kind="wall_microwave_niche" />} label="5. Nicho Micro + Pta Sup" />}
                             {matchesQ('6. Repisas a la Vista') && <ToolButton isLight={isLight} active={toolMode === 'place_wall_open'} onClick={() => handleInsertModule('place_wall_open')} previewToolId="place_wall_open" onHoverPreview={setHoveredModulePreview} icon={<ModuleMenuIcon kind="wall_open" />} label="6. Repisas a la Vista" />}
                             {matchesQ('7. Aéreo Esquinero Ciego') && <ToolButton isLight={isLight} active={toolMode === 'place_wall_corner_blind'} onClick={() => handleInsertModule('place_wall_corner_blind')} previewToolId="place_wall_corner_blind" onHoverPreview={setHoveredModulePreview} icon={<ModuleMenuIcon kind="wall_corner_blind" />} label="7. Aéreo Esquinero Ciego" />}
                             {matchesQ('8. Botellero Aéreo') && <ToolButton isLight={isLight} active={toolMode === 'place_wall_wine_rack'} onClick={() => handleInsertModule('place_wall_wine_rack')} previewToolId="place_wall_wine_rack" onHoverPreview={setHoveredModulePreview} icon={<ModuleMenuIcon kind="wall_wine_rack" />} label="8. Botellero Aéreo" />}
                             {matchesQ('9. New Flow 60') && <ToolButton isLight={isLight} active={toolMode === 'place_wall_hood_new_flow'} onClick={() => handleInsertModule('place_wall_hood_new_flow')} previewToolId="place_wall_hood_new_flow" onHoverPreview={setHoveredModulePreview} icon={<ModuleMenuIcon kind="wall_hood_new_flow" />} label="9. New Flow 60" />}
                             {matchesQ('10. Aéreo Puerta + Repisa') && <ToolButton isLight={isLight} active={toolMode === 'place_wall_door_shelf'} onClick={() => handleInsertModule('place_wall_door_shelf')} previewToolId="place_wall_door_shelf" onHoverPreview={setHoveredModulePreview} icon={<ModuleMenuIcon kind="wall_door_shelf" />} label="10. Aéreo Puerta + Repisa" />}
                             {(matchesQ('11. Aéreo Sobre Refrigerador') || matchesQ('refri')) && <ToolButton isLight={isLight} active={toolMode === 'place_wall_over_fridge'} onClick={() => handleInsertModule('place_wall_over_fridge')} previewToolId="place_wall_over_fridge" onHoverPreview={setHoveredModulePreview} icon={<ModuleMenuIcon kind="wall_over_fridge" />} label="11. Sobre Refrigerador" />}
                           </ModuleCategoryAccordion>
                         )}

                         {/* 4. Isla */}
                         {islaHasMatch && (
                           <ModuleCategoryAccordion
                             id="isla"
                             title="4. Muebles Isla"
                             count={8}
                             icon={<ModuleMenuIcon kind="cat_isla" />}
                             isOpen={Boolean(moduleAccordions.isla || searchQ)}
                             onToggle={() => toggleModuleAccordion('isla')}
                             hasActiveTool={[
                               'place_island',
                               'place_island_4_drawers',
                               'place_island_2_drawers_1_pot',
                               'place_island_1_door',
                               'place_island_2_doors',
                               'place_island_sink_2_doors',
                               'place_island_cooktop_3_drawers',
                               'place_island_wine_rack'
                             ].includes(toolMode)}
                             isLight={isLight}
                             isHovered={hoveredLeftCategoryId === 'isla'}
                             onHoverStart={() => setHoveredLeftCategoryId('isla')}
                             hoverLayoutId="left-sidebar-cat-glass-pill"
                           >
                             {matchesQ('Isla 2 Olleros') && <ToolButton isLight={isLight} active={toolMode === 'place_island'} onClick={() => handleInsertModule('place_island')} previewToolId="place_island" onHoverPreview={setHoveredModulePreview} icon={<ModuleMenuIcon kind="island_2_pot_drawers" />} label="Isla 2 Olleros" />}
                             {matchesQ('Isla 4 Cajones') && <ToolButton isLight={isLight} active={toolMode === 'place_island_4_drawers'} onClick={() => handleInsertModule('place_island_4_drawers')} previewToolId="place_island_4_drawers" onHoverPreview={setHoveredModulePreview} icon={<ModuleMenuIcon kind="island_4_drawers" />} label="Isla 4 Cajones" />}
                             {matchesQ('Isla 2 Caj. + 1 Ollero') && <ToolButton isLight={isLight} active={toolMode === 'place_island_2_drawers_1_pot'} onClick={() => handleInsertModule('place_island_2_drawers_1_pot')} previewToolId="place_island_2_drawers_1_pot" onHoverPreview={setHoveredModulePreview} icon={<ModuleMenuIcon kind="island_2_drawers_1_pot" />} label="Isla 2 Caj. + 1 Ollero" />}
                             {matchesQ('Isla 1 Puerta') && <ToolButton isLight={isLight} active={toolMode === 'place_island_1_door'} onClick={() => handleInsertModule('place_island_1_door')} previewToolId="place_island_1_door" onHoverPreview={setHoveredModulePreview} icon={<ModuleMenuIcon kind="island_1_door" />} label="Isla 1 Puerta" />}
                             {matchesQ('Isla 2 Puertas') && <ToolButton isLight={isLight} active={toolMode === 'place_island_2_doors'} onClick={() => handleInsertModule('place_island_2_doors')} previewToolId="place_island_2_doors" onHoverPreview={setHoveredModulePreview} icon={<ModuleMenuIcon kind="island_2_doors" />} label="Isla 2 Puertas" />}
                             {matchesQ('Isla Lavaplatos (2 Puertas)') && <ToolButton isLight={isLight} active={toolMode === 'place_island_sink_2_doors'} onClick={() => handleInsertModule('place_island_sink_2_doors')} previewToolId="place_base_sink_2_doors" onHoverPreview={setHoveredModulePreview} icon={<ModuleMenuIcon kind="island_sink_2_doors" />} label="Isla Lavaplatos (2 Puertas)" />}
                             {matchesQ('Isla Encimera (3 Cajones, 1° Fijo)') && <ToolButton isLight={isLight} active={toolMode === 'place_island_cooktop_3_drawers'} onClick={() => handleInsertModule('place_island_cooktop_3_drawers')} previewToolId="place_base_cooktop_3_drawers" onHoverPreview={setHoveredModulePreview} icon={<ModuleMenuIcon kind="island_cooktop_3_drawers" />} label="Isla Encimera (3 Cajones, 1° Fijo)" />}
                             {matchesQ('Botellero Isla') && <ToolButton isLight={isLight} active={toolMode === 'place_island_wine_rack'} onClick={() => handleInsertModule('place_island_wine_rack')} previewToolId="place_island_wine_rack" onHoverPreview={setHoveredModulePreview} icon={<ModuleMenuIcon kind="island_wine_rack" />} label="Botellero Isla" />}
                           </ModuleCategoryAccordion>
                         )}

                         {/* 5. Cubiertas Auxiliares (Madera Ignis Terra — Mesas Comedor adheridas a Base/Isla) */}
                         {cubiertaAuxHasMatch && (
                           <ModuleCategoryAccordion
                             id="cubierta_auxiliar"
                             title="5. Cubiertas Auxiliares"
                             count={2}
                             icon={<ModuleMenuIcon kind="cat_cubierta_aux" />}
                             isOpen={Boolean(moduleAccordions.cubierta_auxiliar || searchQ)}
                             onToggle={() => toggleModuleAccordion('cubierta_auxiliar')}
                             hasActiveTool={Boolean(activeAuxCountertopId)}
                             isLight={isLight}
                             isHovered={hoveredLeftCategoryId === 'cubierta_auxiliar'}
                             onHoverStart={() => setHoveredLeftCategoryId('cubierta_auxiliar')}
                             hoverLayoutId="left-sidebar-cat-glass-pill"
                           >
                             {matchesQ('Mesa Recta (Costado)') && (
                               <ToolButton
                                 isLight={isLight}
                                 active={false}
                                 onClick={() => handleInsertAuxiliaryCountertop('straight')}
                                 previewToolId="place_aux_countertop_straight"
                                 onHoverPreview={setHoveredModulePreview}
                                 icon={<ModuleMenuIcon kind="aux_straight" />}
                                 label="Mesa Recta (Costado)"
                               />
                             )}
                             {matchesQ('Mesa en L (2 Caras)') && (
                               <ToolButton
                                 isLight={isLight}
                                 active={false}
                                 onClick={() => handleInsertAuxiliaryCountertop('l_shape')}
                                 previewToolId="place_aux_countertop_l_shape"
                                 onHoverPreview={setHoveredModulePreview}
                                 icon={<ModuleMenuIcon kind="aux_l_shape" />}
                                 label="Mesa en L (2 Caras)"
                               />
                             )}
                             <div className={`px-2 py-1 text-[10px] leading-tight ${isLight ? 'text-slate-500' : 'text-zinc-400'}`}>
                               Panel Lenga Ignis Terra 32mm (100×240 cm) + ángulos L
                             </div>
                           </ModuleCategoryAccordion>
                         )}

                         {/* 6. Elementos Arquitectónicos */}
                         {archHasMatch && (
                           <ModuleCategoryAccordion
                             id="arch"
                             title="6. Elementos Arquitectónicos"
                             count={3}
                             icon={<ModuleMenuIcon kind="cat_arch" />}
                             isOpen={Boolean(moduleAccordions.arch || searchQ)}
                             onToggle={() => toggleModuleAccordion('arch')}
                             hasActiveTool={['place_arch_door', 'place_arch_window', 'place_arch_pillar'].includes(toolMode)}
                             isLight={isLight}
                             isHovered={hoveredLeftCategoryId === 'arch'}
                             onHoverStart={() => setHoveredLeftCategoryId('arch')}
                             hoverLayoutId="left-sidebar-cat-glass-pill"
                           >
                             {matchesQ('Puerta') && <ToolButton isLight={isLight} active={toolMode === 'place_arch_door'} onClick={() => { setToolMode('place_arch_door'); setViewMode('3d'); }} previewToolId="place_arch_door" onHoverPreview={setHoveredModulePreview} icon={<ModuleMenuIcon kind="arch_door" />} label="Puerta" />}
                             {matchesQ('Ventana') && <ToolButton isLight={isLight} active={toolMode === 'place_arch_window'} onClick={() => { setToolMode('place_arch_window'); setViewMode('3d'); }} previewToolId="place_arch_window" onHoverPreview={setHoveredModulePreview} icon={<ModuleMenuIcon kind="arch_window" />} label="Ventana" />}
                             {matchesQ('Pilar / Muro Corto') && <ToolButton isLight={isLight} active={toolMode === 'place_arch_pillar'} onClick={() => { setToolMode('place_arch_pillar'); setViewMode('3d'); }} previewToolId="place_arch_pillar" onHoverPreview={setHoveredModulePreview} icon={<ModuleMenuIcon kind="arch_pillar" />} label="Pilar / Muro Corto" />}
                           </ModuleCategoryAccordion>
                         )}

                         {/* 7. Decoración */}
                         {decoHasMatch && (
                           <ModuleCategoryAccordion
                             id="deco"
                             title="7. Decoración"
                             count={6}
                             icon={<Sparkles size={14} strokeWidth={1.75} />}
                             isOpen={Boolean(moduleAccordions.deco || searchQ)}
                             onToggle={() => toggleModuleAccordion('deco')}
                             hasActiveTool={['place_deco_stove', 'place_deco_fridge', 'place_deco_hood', 'place_deco_plant', 'place_deco_dishwasher', 'place_deco_barstool'].includes(toolMode)}
                             isLight={isLight}
                             isHovered={hoveredLeftCategoryId === 'deco'}
                             onHoverStart={() => setHoveredLeftCategoryId('deco')}
                             hoverLayoutId="left-sidebar-cat-glass-pill"
                           >
                             {matchesQ('1. Cocina FDV 90') && <ToolButton isLight={isLight} active={toolMode === 'place_deco_stove'} onClick={() => handleInsertModule('place_deco_stove')} previewToolId="place_deco_stove" onHoverPreview={setHoveredModulePreview} icon={<Flame size={14} strokeWidth={1.75}/>} label="1. Cocina FDV 90" />}
                             {matchesQ('2. Refrigerador SBS') && <ToolButton isLight={isLight} active={toolMode === 'place_deco_fridge'} onClick={() => handleInsertModule('place_deco_fridge')} previewToolId="place_deco_fridge" onHoverPreview={setHoveredModulePreview} icon={<Refrigerator size={14} strokeWidth={1.75}/>} label="2. Refrigerador SBS" />}
                             {matchesQ('3. Campana FDV Conic 90') && <ToolButton isLight={isLight} active={toolMode === 'place_deco_hood'} onClick={() => handleInsertModule('place_deco_hood')} previewToolId="place_deco_hood" onHoverPreview={setHoveredModulePreview} icon={<ModuleMenuIcon kind="deco_hood" />} label="3. Campana FDV Conic 90" />}
                             {matchesQ('4. Planta Interior') && <ToolButton isLight={isLight} active={toolMode === 'place_deco_plant'} onClick={() => handleInsertModule('place_deco_plant')} previewToolId="place_deco_plant" onHoverPreview={setHoveredModulePreview} icon={<Flower2 size={14} strokeWidth={1.75}/>} label="4. Planta Interior" />}
                             {matchesQ('5. Lavavajillas FDV 12C') && <ToolButton isLight={isLight} active={toolMode === 'place_deco_dishwasher'} onClick={() => handleInsertModule('place_deco_dishwasher')} previewToolId="place_deco_dishwasher" onHoverPreview={setHoveredModulePreview} icon={<Utensils size={14} strokeWidth={1.75}/>} label="5. Lavavajillas FDV 12C" />}
                             {matchesQ('6. Piso Barra') && <ToolButton isLight={isLight} active={toolMode === 'place_deco_barstool'} onClick={() => handleInsertModule('place_deco_barstool')} previewToolId="place_deco_barstool" onHoverPreview={setHoveredModulePreview} icon={<Armchair size={14} strokeWidth={1.75}/>} label="6. Piso Barra" />}
                           </ModuleCategoryAccordion>
                         )}

                         {/* Clósets & Roperos en Móvil (en Desktop vive en tarjeta flotante separada abajo) */}
                         {closetsHasMatch && (
                           <div className="lg:hidden pt-1">
                             <ModuleCategoryAccordion
                               id="closets_mobile"
                               title="Clósets & Roperos"
                               count={7}
                               icon={<ModuleMenuIcon kind="cat_closets" />}
                               isOpen={Boolean(moduleAccordions.closets || searchQ)}
                               onToggle={() => toggleModuleAccordion('closets')}
                               hasActiveTool={[
                                 'place_closet_hanger',
                                 'place_closet_mixed',
                                 'place_closet_shelves',
                                 'place_closet_drawers',
                                 'place_closet_2_doors',
                                 'place_closet_walkin',
                                 'place_closet_inner_drawers'
                               ].includes(toolMode)}
                               isLight={isLight}
                             >
                               {matchesQ('1. Barra + Maletero') && <ToolButton isLight={isLight} active={toolMode === 'place_closet_hanger'} onClick={() => handleInsertModule('place_closet_hanger')} previewToolId="place_closet_hanger" onHoverPreview={setHoveredModulePreview} icon={<ModuleMenuIcon kind="closet_hanger" />} label="1. Barra + Maletero" />}
                               {matchesQ('2. Mixto (Barra + Cajones)') && <ToolButton isLight={isLight} active={toolMode === 'place_closet_mixed'} onClick={() => handleInsertModule('place_closet_mixed')} previewToolId="place_closet_mixed" onHoverPreview={setHoveredModulePreview} icon={<ModuleMenuIcon kind="closet_mixed" />} label="2. Mixto (Barra + Cajones)" />}
                               {matchesQ('3. Lencero (Repisas)') && <ToolButton isLight={isLight} active={toolMode === 'place_closet_shelves'} onClick={() => handleInsertModule('place_closet_shelves')} previewToolId="place_closet_shelves" onHoverPreview={setHoveredModulePreview} icon={<ModuleMenuIcon kind="closet_shelves" />} label="3. Lencero (Repisas)" />}
                               {matchesQ('4. Cajonera 4 Cajones') && <ToolButton isLight={isLight} active={toolMode === 'place_closet_drawers'} onClick={() => handleInsertModule('place_closet_drawers')} previewToolId="place_closet_drawers" onHoverPreview={setHoveredModulePreview} icon={<ModuleMenuIcon kind="closet_drawers" />} label="4. Cajonera 4 Cajones" />}
                               {matchesQ('5. Clóset 2 Puertas') && <ToolButton isLight={isLight} active={toolMode === 'place_closet_2_doors'} onClick={() => handleInsertModule('place_closet_2_doors')} previewToolId="place_closet_2_doors" onHoverPreview={setHoveredModulePreview} icon={<ModuleMenuIcon kind="closet_2_doors" />} label="5. Clóset 2 Puertas" />}
                               {matchesQ('6. Walk-in Abierto') && <ToolButton isLight={isLight} active={toolMode === 'place_closet_walkin'} onClick={() => handleInsertModule('place_closet_walkin')} previewToolId="place_closet_walkin" onHoverPreview={setHoveredModulePreview} icon={<ModuleMenuIcon kind="closet_walkin" />} label="6. Walk-in Abierto" />}
                               {matchesQ('7. Cajones Ocultos (2 Ptas)') && <ToolButton isLight={isLight} active={toolMode === 'place_closet_inner_drawers'} onClick={() => handleInsertModule('place_closet_inner_drawers')} previewToolId="place_closet_inner_drawers" onHoverPreview={setHoveredModulePreview} icon={<ModuleMenuIcon kind="closet_inner_drawers" />} label="7. Cajones Ocultos (2 Ptas)" />}
                             </ModuleCategoryAccordion>
                           </div>
                         )}
                       </>
                     );
                   })()}
                 </div>
               ) : (
                 <div className="flex flex-col gap-2.5">
                   <div className="flex items-center justify-between px-0.5">
                     <div className={`text-[11px] uppercase font-semibold tracking-wider ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                       En Escena ({cabinets.length})
                     </div>
                     {cabinets.length > 0 && (
                       <span className={`text-[10px] ${isLight ? 'text-slate-400' : 'text-zinc-500'}`}>Clic para editar</span>
                     )}
                   </div>

                   {cabinets.length === 0 ? (
                     <div className={`p-5 rounded-xl border text-center flex flex-col items-center gap-2.5 mt-1 ${
                       isLight ? 'bg-slate-50/80 border-slate-200/80' : 'bg-white/5 border-white/10'
                     }`}>
                       <Box size={22} strokeWidth={1.5} className={isLight ? "text-slate-400" : "text-zinc-500"} />
                       <p className={`text-xs font-medium ${isLight ? 'text-slate-500' : 'text-zinc-400'}`}>No hay muebles cargados en la escena</p>
                       <button
                         onClick={() => setLeftTab('modules')}
                         className={`mt-1 px-3 py-1.5 rounded-xl text-[11px] font-semibold border transition-colors cursor-pointer ${
                           isLight
                             ? 'bg-orange-500/10 hover:bg-orange-500/15 text-orange-700 border-orange-300/70'
                             : 'bg-orange-500/15 hover:bg-orange-500/25 text-orange-400 border-orange-500/30'
                         }`}
                       >
                         Ver Catálogo de Módulos
                       </button>
                     </div>
                   ) : (
                     <div className="flex flex-col gap-1.5" onMouseLeave={() => setHoveredSceneItemId(null)}>
                       {cabinets.map((cab, idx) => {
                         const isSelected = cab.id === activeCabinetId;
                         const isHoveredScene = hoveredSceneItemId === cab.id;
                         const label = getCabinetLabel(cab, idx);
                         return (
                           <div
                             key={cab.id}
                             onClick={() => setActiveCabinet(isSelected ? null : cab.id)}
                             onMouseEnter={() => setHoveredSceneItemId(cab.id)}
                             className={`relative p-2.5 rounded-xl border transition-colors cursor-pointer group flex flex-col gap-1.5 overflow-hidden ${
                               isSelected
                                 ? isLight
                                   ? 'bg-orange-500/12 border-orange-400/80 shadow-xs'
                                   : 'bg-orange-500/18 border-orange-500/70'
                                 : isLight
                                   ? 'bg-white/70 border-slate-200/80 hover:border-slate-300'
                                   : 'bg-white/[0.03] border-white/10 hover:border-white/20'
                             }`}
                           >
                             {isHoveredScene && (
                               <motion.span
                                 layoutId="left-scene-glass-pill"
                                 transition={{ type: 'spring', stiffness: 450, damping: 32, mass: 0.7 }}
                                 className={`pointer-events-none absolute inset-0 rounded-xl border ${
                                   isLight
                                     ? 'bg-white/90 border-white shadow-[0_4px_14px_rgba(15,23,42,0.08),inset_0_1px_1px_rgba(255,255,255,0.95)]'
                                     : 'bg-white/[0.11] border-white/20 shadow-[inset_0_1px_1px_rgba(255,255,255,0.18)]'
                                 }`}
                               />
                             )}
                             <div className="relative z-10 flex items-center justify-between gap-2">
                               <div className="flex items-center gap-2 min-w-0">
                                 <span className={`shrink-0 px-1.5 py-0.5 rounded-md text-[10px] font-semibold tabular-nums ${
                                   isSelected
                                     ? isLight
                                       ? 'bg-orange-500/15 text-orange-700'
                                       : 'bg-orange-500/25 text-orange-300'
                                     : isLight
                                       ? 'bg-slate-100 text-slate-600'
                                       : 'bg-white/10 text-slate-300'
                                 }`}>
                                   MOD {idx + 1}
                                 </span>
                                 <span className={`text-xs font-medium truncate ${
                                   isSelected
                                     ? isLight ? 'text-slate-900 font-semibold' : 'text-white font-semibold'
                                     : isLight ? 'text-slate-700 group-hover:text-slate-900' : 'text-zinc-200 group-hover:text-white'
                                 }`}>
                                   {label}
                                 </span>
                               </div>
                               <div className="flex items-center gap-0.5 shrink-0">
                                 <button
                                   onClick={(e) => {
                                     e.stopPropagation();
                                     const currentRot = cab.rotation || 0;
                                     const nextRot = (currentRot + Math.PI / 2) % (Math.PI * 2);
                                     updateCabinet(cab.id, { rotation: nextRot });
                                   }}
                                   title="Girar 90°"
                                   className={`p-1 rounded-lg transition-colors cursor-pointer ${
                                     isLight
                                       ? 'text-slate-400 hover:text-slate-700 hover:bg-slate-100'
                                       : 'text-zinc-400 hover:text-white hover:bg-white/10'
                                   }`}
                                 >
                                   <RotateCw size={13} strokeWidth={1.75} />
                                 </button>
                                 <button
                                   onClick={(e) => {
                                     e.stopPropagation();
                                     removeCabinet(cab.id);
                                   }}
                                   title="Eliminar este mueble"
                                   className={`p-1 rounded-lg transition-colors cursor-pointer ${
                                     isLight
                                       ? 'text-slate-400 hover:text-rose-600 hover:bg-rose-50'
                                       : 'text-zinc-400 hover:text-rose-400 hover:bg-rose-500/10'
                                   }`}
                                 >
                                   <Trash2 size={13} strokeWidth={1.75} />
                                 </button>
                               </div>
                             </div>

                             <div className={`relative z-10 flex items-center justify-between text-[10px] pt-1 border-t ${
                               isLight ? 'border-slate-100 text-slate-500' : 'border-white/5 text-zinc-400'
                             }`}>
                               <span className="tabular-nums">{cab.width} × {cab.height} × {cab.depth} cm</span>
                               <span className={`text-[9px] uppercase tracking-wider font-medium ${
                                 isLight ? 'text-slate-400' : 'text-zinc-500'
                               }`}>
                                 {cab.type === 'base' ? 'Base' : cab.type === 'tall' ? 'Torre' : cab.type === 'wall' ? 'Aéreo' : cab.type === 'island' ? 'Isla' : 'Equipamiento'}
                               </span>
                             </div>
                           </div>
                         );
                       })}
                     </div>
                   )}

                   {/* Cubiertas Auxiliares en Escena */}
                   {auxiliaryCountertops && auxiliaryCountertops.length > 0 && (
                     <div className={`flex flex-col gap-1.5 pt-2 border-t ${isLight ? 'border-slate-200/80' : 'border-white/10'}`}>
                       <div className={`text-[10px] uppercase font-semibold tracking-wider px-0.5 ${isLight ? 'text-slate-500' : 'text-amber-400'}`}>
                         Cubiertas Auxiliares ({auxiliaryCountertops.length})
                       </div>
                       {auxiliaryCountertops.map((aux) => {
                         const isSelected = aux.id === activeAuxCountertopId;
                         return (
                           <div
                             key={aux.id}
                             onClick={() => {
                               setActiveAuxCountertopId(isSelected ? null : aux.id);
                               if (!isSelected) {
                                 setIsRightSidebarCollapsed(false);
                                 setRightTab('module');
                               }
                             }}
                             className={`p-2.5 rounded-xl border transition-all cursor-pointer flex flex-col gap-1 ${
                               isSelected
                                 ? isLight
                                   ? 'bg-orange-500/10 border-orange-400/80'
                                   : 'bg-orange-500/15 border-orange-500/70'
                                 : isLight
                                   ? 'bg-white/95 border-slate-200/80 hover:border-slate-300'
                                   : 'bg-white/[0.03] border-white/10 hover:border-white/20'
                             }`}
                           >
                             <div className="flex items-center justify-between gap-2">
                               <span className={`text-xs font-medium truncate ${isLight ? 'text-slate-800' : 'text-zinc-100'}`}>
                                 {aux.name}
                               </span>
                               <button
                                 onClick={(e) => {
                                   e.stopPropagation();
                                   removeAuxiliaryCountertop(aux.id);
                                 }}
                                 title="Eliminar cubierta auxiliar"
                                 className="p-1 rounded-lg text-slate-400 hover:text-rose-500 transition-colors cursor-pointer"
                               >
                                 <Trash2 size={13} strokeWidth={1.75} />
                               </button>
                             </div>
                             <div className="flex items-center justify-between text-[10px] text-slate-400 tabular-nums">
                               <span>{aux.lengthCm} × {aux.widthCm} cm · H:{aux.heightCm}</span>
                               <span className="uppercase">{aux.shape === 'l_shape' ? 'En L' : 'Recta'}</span>
                             </div>
                           </div>
                         );
                       })}
                     </div>
                   )}
                 </div>
               )}
              </div>

              {/* Acceso Rápido a Planos y Fabricación en Móvil para Catálogo / Escena */}
              <div className={`p-2.5 border-t shrink-0 flex lg:hidden items-center justify-between gap-2 transition-colors ${
                isLight ? 'border-slate-200 bg-slate-50/90' : 'border-white/10 bg-black/70'
              }`}>
                <button
                  onClick={() => setRoomPlannerOpen(true)}
                  className={`flex-1 py-2 px-2 border font-semibold text-[11px] rounded-xl flex items-center justify-center gap-1.5 cursor-pointer ${
                    isLight ? 'bg-white border-slate-200 text-slate-700' : 'bg-white/5 border-white/10 text-slate-200'
                  }`}
                >
                  <ModuleMenuIcon kind="dock_room_area" size={13} />
                  <span>Área</span>
                </button>
                <button
                  onClick={() => setIsCountertopModalOpen(true)}
                  className={`flex-1 py-2 px-2 border font-semibold text-[11px] rounded-xl flex items-center justify-center gap-1.5 cursor-pointer ${
                    countertopConfig.enabled
                      ? isLight ? 'bg-orange-500/10 border-orange-400/60 text-orange-700' : 'bg-orange-500/20 border-orange-500/50 text-orange-300'
                      : isLight ? 'bg-white border-slate-200 text-slate-700' : 'bg-white/5 border-white/10 text-slate-300'
                  }`}
                >
                  <ModuleMenuIcon kind="dock_countertop" size={13} className="text-orange-500" />
                  <span>Cubiertas</span>
                </button>
                <button
                  onClick={() => setIsQuoteEditorOpen((prev) => !prev)}
                  className={`flex-1 py-2 px-2 border font-semibold text-[11px] rounded-xl flex items-center justify-center gap-1.5 cursor-pointer ${
                    isQuoteEditorOpen
                      ? isLight ? 'bg-orange-500/15 border-orange-400 text-orange-700' : 'bg-orange-500/25 border-orange-500 text-orange-300'
                      : isLight ? 'bg-white border-slate-200 text-slate-700' : 'bg-white/5 border-white/10 text-slate-200'
                  }`}
                >
                  <DollarSign size={13} className="text-orange-500" />
                  <span>Cotizar</span>
                </button>
                <button
                  onClick={() => globalState.setIsPrinting(true)}
                  className="flex-[1.3] py-2 px-2 bg-orange-500 hover:bg-orange-600 text-white font-semibold text-[11px] rounded-xl flex items-center justify-center gap-1.5 shadow-xs cursor-pointer"
                >
                  <ModuleMenuIcon kind="dock_blueprints" size={13} />
                  <span>Planos</span>
                </button>
              </div>
            </div>

            {/* Tarjeta Inferior Independiente (Desktop): Clósets & Roperos */}
            {leftTab === 'modules' && (() => {
              const searchQ = moduleSearchQuery.trim().toLowerCase();
              const matchesQ = (label: string) => !searchQ || label.toLowerCase().includes(searchQ);
              const closetsHasMatch = !searchQ || ['barra + maletero', 'mixto', 'lencero', 'cajonera', 'clóset 2 puertas', 'walk-in', 'cajones ocultos', 'closet', 'ropéro'].some(s => s.includes(searchQ));
              if (!closetsHasMatch) return null;
              return (
                <div
                  onMouseLeave={() => setHoveredLeftCategoryId(null)}
                  className={`hidden lg:block rounded-3xl border backdrop-blur-2xl pointer-events-auto shrink-0 max-h-[42%] overflow-y-auto p-2 transition-all ${
                    isLight
                      ? 'bg-white/80 border-white/85 ring-1 ring-inset ring-white/90 shadow-[0_14px_38px_rgba(15,23,42,0.09)] custom-scrollbar-light'
                      : 'bg-zinc-950/74 border-white/15 ring-1 ring-inset ring-white/10 shadow-[0_16px_42px_rgba(0,0,0,0.5)] custom-scrollbar'
                  }`}
                >
                  <ModuleCategoryAccordion
                    id="closets"
                    title="Clósets & Roperos"
                    count={7}
                    icon={<ModuleMenuIcon kind="cat_closets" />}
                    isOpen={Boolean(moduleAccordions.closets || searchQ)}
                    onToggle={() => toggleModuleAccordion('closets')}
                    hasActiveTool={[
                      'place_closet_hanger',
                      'place_closet_mixed',
                      'place_closet_shelves',
                      'place_closet_drawers',
                      'place_closet_2_doors',
                      'place_closet_walkin',
                      'place_closet_inner_drawers'
                    ].includes(toolMode)}
                    isLight={isLight}
                    isHovered={hoveredLeftCategoryId === 'closets'}
                    onHoverStart={() => setHoveredLeftCategoryId('closets')}
                    hoverLayoutId="left-sidebar-cat-glass-pill"
                  >
                    {matchesQ('1. Barra + Maletero') && <ToolButton isLight={isLight} active={toolMode === 'place_closet_hanger'} onClick={() => handleInsertModule('place_closet_hanger')} previewToolId="place_closet_hanger" onHoverPreview={setHoveredModulePreview} icon={<ModuleMenuIcon kind="closet_hanger" />} label="1. Barra + Maletero" />}
                    {matchesQ('2. Mixto (Barra + Cajones)') && <ToolButton isLight={isLight} active={toolMode === 'place_closet_mixed'} onClick={() => handleInsertModule('place_closet_mixed')} previewToolId="place_closet_mixed" onHoverPreview={setHoveredModulePreview} icon={<ModuleMenuIcon kind="closet_mixed" />} label="2. Mixto (Barra + Cajones)" />}
                    {matchesQ('3. Lencero (Repisas)') && <ToolButton isLight={isLight} active={toolMode === 'place_closet_shelves'} onClick={() => handleInsertModule('place_closet_shelves')} previewToolId="place_closet_shelves" onHoverPreview={setHoveredModulePreview} icon={<ModuleMenuIcon kind="closet_shelves" />} label="3. Lencero (Repisas)" />}
                    {matchesQ('4. Cajonera 4 Cajones') && <ToolButton isLight={isLight} active={toolMode === 'place_closet_drawers'} onClick={() => handleInsertModule('place_closet_drawers')} previewToolId="place_closet_drawers" onHoverPreview={setHoveredModulePreview} icon={<ModuleMenuIcon kind="closet_drawers" />} label="4. Cajonera 4 Cajones" />}
                    {matchesQ('5. Clóset 2 Puertas') && <ToolButton isLight={isLight} active={toolMode === 'place_closet_2_doors'} onClick={() => handleInsertModule('place_closet_2_doors')} previewToolId="place_closet_2_doors" onHoverPreview={setHoveredModulePreview} icon={<ModuleMenuIcon kind="closet_2_doors" />} label="5. Clóset 2 Puertas" />}
                    {matchesQ('6. Walk-in Abierto') && <ToolButton isLight={isLight} active={toolMode === 'place_closet_walkin'} onClick={() => handleInsertModule('place_closet_walkin')} previewToolId="place_closet_walkin" onHoverPreview={setHoveredModulePreview} icon={<ModuleMenuIcon kind="closet_walkin" />} label="6. Walk-in Abierto" />}
                    {matchesQ('7. Cajones Ocultos (2 Ptas)') && <ToolButton isLight={isLight} active={toolMode === 'place_closet_inner_drawers'} onClick={() => handleInsertModule('place_closet_inner_drawers')} previewToolId="place_closet_inner_drawers" onHoverPreview={setHoveredModulePreview} icon={<ModuleMenuIcon kind="closet_inner_drawers" />} label="7. Cajones Ocultos (2 Ptas)" />}
                  </ModuleCategoryAccordion>
                </div>
              );
            })()}
         </motion.div>

         {/* Visor 3D/2D Full-Bleed en Desktop */}
         <div className={`w-full h-[45vh] sm:h-[48vh] lg:h-full lg:w-full lg:absolute lg:inset-0 shrink-0 min-w-0 relative transition-colors order-1 ${isLight ? 'bg-[#e9edf2]' : 'bg-[#111]'}`}>
            <KitchenScene theme={theme} />

            {/* Avisos contextuales de herramienta (centrados entre ambos paneles en Desktop) */}
            {toolMode === 'draw_wall' && (
              <div className={`absolute bottom-3 lg:bottom-[60px] xl:bottom-[64px] 2xl:bottom-[74px] left-3 right-3 flex justify-center pointer-events-none z-20 transition-all ${
                isLeftSidebarCollapsed
                  ? 'lg:left-[72px] xl:left-[76px] 2xl:left-[80px]'
                  : 'lg:left-[230px] xl:left-[248px] 2xl:left-[288px]'
              } ${
                isRightSidebarCollapsed
                  ? 'lg:right-[72px] xl:right-[76px] 2xl:right-[80px]'
                  : 'lg:right-[292px] xl:right-[316px] 2xl:right-[368px]'
              }`}>
                <div className={`backdrop-blur-2xl px-4 py-1.5 2xl:py-2 rounded-full border text-[11px] font-medium max-w-full text-center ${
                  isLight ? 'bg-white/86 border-white/90 text-slate-700 ring-1 ring-inset ring-white/90 shadow-[0_10px_28px_rgba(15,23,42,0.1)]' : 'bg-zinc-950/80 border-white/15 text-slate-200 ring-1 ring-inset ring-white/10 shadow-[0_12px_32px_rgba(0,0,0,0.48)]'
                }`}>
                  Haz clic en la grilla para iniciar un muro. Pulsa ESC para cancelar.
                </div>
              </div>
            )}
            {(toolMode.startsWith('place_') || toolMode === 'move_active') && (
              <div className={`absolute bottom-3 lg:bottom-[60px] xl:bottom-[64px] 2xl:bottom-[74px] left-3 right-3 flex justify-center pointer-events-none z-20 transition-all ${
                isLeftSidebarCollapsed
                  ? 'lg:left-[72px] xl:left-[76px] 2xl:left-[80px]'
                  : 'lg:left-[230px] xl:left-[248px] 2xl:left-[288px]'
              } ${
                isRightSidebarCollapsed
                  ? 'lg:right-[72px] xl:right-[76px] 2xl:right-[80px]'
                  : 'lg:right-[292px] xl:right-[316px] 2xl:right-[368px]'
              }`}>
                <div className={`backdrop-blur-2xl px-4 py-1.5 2xl:py-2 rounded-full border text-[11px] font-medium max-w-full text-center ${
                  isLight ? 'bg-orange-50/92 border-orange-200/90 text-orange-800 shadow-[0_10px_28px_rgba(15,23,42,0.1)]' : 'bg-orange-500/20 border-orange-500/40 text-orange-200 shadow-[0_12px_32px_rgba(0,0,0,0.48)]'
                }`}>
                  {toolMode.startsWith('place_island') ? 'Mueve sobre el piso (imantación automática). Clic para fijar.' : 'Mueve sobre un muro para imantar. Clic para posicionar.'}
                </div>
              </div>
            )}
            {multiSelectMode && toolMode === 'select' && (
              <div className={`absolute bottom-3 lg:bottom-[60px] xl:bottom-[64px] 2xl:bottom-[74px] left-3 right-3 flex justify-center pointer-events-none z-20 transition-all ${
                isLeftSidebarCollapsed
                  ? 'lg:left-[72px] xl:left-[76px] 2xl:left-[80px]'
                  : 'lg:left-[230px] xl:left-[248px] 2xl:left-[288px]'
              } ${
                isRightSidebarCollapsed
                  ? 'lg:right-[72px] xl:right-[76px] 2xl:right-[80px]'
                  : 'lg:right-[292px] xl:right-[316px] 2xl:right-[368px]'
              }`}>
                <div className={`backdrop-blur-2xl px-4 py-1.5 2xl:py-2 rounded-full border text-[11px] font-medium max-w-full text-center ${
                  isLight ? 'bg-orange-50/92 border-orange-200/90 text-orange-800 shadow-[0_10px_28px_rgba(15,23,42,0.1)]' : 'bg-orange-500/20 border-orange-500/40 text-orange-200 shadow-[0_12px_32px_rgba(0,0,0,0.48)]'
                }`}>
                  {selectedCabinetIds.length === 0
                    ? 'Selección múltiple activa: arrastra un recuadro sobre los muebles o haz clic en cada uno. ESC para salir.'
                    : `${selectedCabinetIds.length} ${selectedCabinetIds.length === 1 ? 'mueble seleccionado' : 'muebles seleccionados'} — Arrastra uno seleccionado para moverlos juntos (Shift+recuadro para sumar). ESC para salir.`}
                </div>
              </div>
            )}

            {/* Menú Inferior Flotante Liquid Glass (Dock de Acciones Rápidas - Siempre visible, sin opción de ocultar) */}
            <div className={`hidden lg:flex absolute bottom-2 xl:bottom-2.5 2xl:bottom-3.5 z-20 items-center justify-center pointer-events-none transition-all ${
              isLeftSidebarCollapsed
                ? 'lg:left-[72px] xl:left-[76px] 2xl:left-[80px]'
                : 'lg:left-[230px] xl:left-[248px] 2xl:left-[288px]'
            } ${
              isRightSidebarCollapsed
                ? 'lg:right-[72px] xl:right-[76px] 2xl:right-[80px]'
                : 'lg:right-[292px] xl:right-[316px] 2xl:right-[368px]'
            }`}>
              <div
                onMouseLeave={() => setHoveredDockItemId(null)}
                className={`pointer-events-auto max-w-full flex flex-wrap xl:flex-nowrap items-center justify-center gap-0.5 px-1.5 2xl:px-2 py-1 2xl:py-1.5 rounded-2xl xl:rounded-full border backdrop-blur-2xl transition-all select-none ${
                  isLight
                    ? 'bg-white/80 border-white/85 ring-1 ring-inset ring-white/90 shadow-[0_14px_38px_rgba(15,23,42,0.12)]'
                    : 'bg-zinc-950/74 border-white/15 ring-1 ring-inset ring-white/10 shadow-[0_18px_46px_rgba(0,0,0,0.55)]'
                }`}
              >
                {/* 0. Selección Múltiple */}
                <button
                  type="button"
                  onClick={() => setMultiSelectMode(!multiSelectMode)}
                  onMouseEnter={() => setHoveredDockItemId('multi-select')}
                  className={`relative flex items-center gap-1 xl:gap-1.5 px-2 xl:px-2.5 2xl:px-3 py-1.5 2xl:py-1.5 rounded-xl xl:rounded-full text-[10.5px] xl:text-[11px] 2xl:text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                    multiSelectMode
                      ? isLight
                        ? 'text-orange-700 font-semibold'
                        : 'text-orange-300 font-semibold'
                      : isLight
                        ? 'text-slate-600 hover:text-slate-950'
                        : 'text-zinc-300 hover:text-white'
                  }`}
                  title="Activar selección múltiple por recuadro de arrastre o clic"
                >
                  {multiSelectMode && (
                    <span
                      aria-hidden="true"
                      className={`pointer-events-none absolute inset-0 rounded-xl xl:rounded-full border ${
                        isLight
                          ? 'bg-orange-500/12 border-orange-400/50 shadow-[inset_0_1px_1px_rgba(255,255,255,0.85)]'
                          : 'bg-orange-500/22 border-orange-400/50 shadow-[inset_0_1px_1px_rgba(255,255,255,0.16)]'
                      }`}
                    />
                  )}
                  {hoveredDockItemId === 'multi-select' && (
                    <motion.span
                      layoutId="bottom-dock-glass-pill"
                      transition={{ type: 'spring', stiffness: 460, damping: 32, mass: 0.7 }}
                      className={`pointer-events-none absolute inset-0 rounded-xl xl:rounded-full border ${
                        isLight
                          ? 'bg-white/95 border-white shadow-[0_4px_14px_rgba(15,23,42,0.08),inset_0_1px_1px_rgba(255,255,255,0.95)]'
                          : 'bg-white/[0.13] border-white/22 shadow-[0_6px_18px_rgba(0,0,0,0.32),inset_0_1px_2px_rgba(255,255,255,0.2)]'
                      }`}
                    />
                  )}
                  <CheckSquare size={14} className={`relative z-10 transition-colors ${multiSelectMode || hoveredDockItemId === 'multi-select' ? 'text-orange-500' : 'text-slate-400'}`} />
                  <span className="relative z-10">Selección Múltiple</span>
                  {multiSelectMode && selectedCabinetIds.length > 0 && (
                    <span className={`relative z-10 px-1.5 py-0.5 rounded-full text-[9.5px] font-bold leading-none tabular-nums ${
                      isLight ? 'bg-orange-500 text-white' : 'bg-orange-500 text-black'
                    }`}>
                      {selectedCabinetIds.length}
                    </span>
                  )}
                </button>

                {/* 1. Dibujar Muro */}
                <button
                  type="button"
                  onClick={() => {
                    if (multiSelectMode) setMultiSelectMode(false);
                    if (activeCabinetId) setActiveCabinet(null);
                    if (activeArchElementId) setActiveArchElement(null);
                    if (toolMode === 'draw_wall') {
                      setToolMode('select');
                    } else {
                      setToolMode('draw_wall');
                      setViewMode('2d');
                    }
                  }}
                  onMouseEnter={() => setHoveredDockItemId('draw-wall')}
                  className={`relative flex items-center gap-1 xl:gap-1.5 px-2 xl:px-2.5 2xl:px-3 py-1.5 2xl:py-1.5 rounded-xl xl:rounded-full text-[10.5px] xl:text-[11px] 2xl:text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                    toolMode === 'draw_wall'
                      ? isLight
                        ? 'text-orange-700 font-semibold'
                        : 'text-orange-300 font-semibold'
                      : isLight
                        ? 'text-slate-600 hover:text-slate-950'
                        : 'text-zinc-300 hover:text-white'
                  }`}
                  title="Dibujar tramo de muro en planta 2D"
                >
                  {toolMode === 'draw_wall' && (
                    <span
                      aria-hidden="true"
                      className={`pointer-events-none absolute inset-0 rounded-xl xl:rounded-full border ${
                        isLight
                          ? 'bg-orange-500/12 border-orange-400/50 shadow-[inset_0_1px_1px_rgba(255,255,255,0.85)]'
                          : 'bg-orange-500/22 border-orange-400/50 shadow-[inset_0_1px_1px_rgba(255,255,255,0.16)]'
                      }`}
                    />
                  )}
                  {hoveredDockItemId === 'draw-wall' && (
                    <motion.span
                      layoutId="bottom-dock-glass-pill"
                      transition={{ type: 'spring', stiffness: 460, damping: 32, mass: 0.7 }}
                      className={`pointer-events-none absolute inset-0 rounded-xl xl:rounded-full border ${
                        isLight
                          ? 'bg-white/95 border-white shadow-[0_4px_14px_rgba(15,23,42,0.08),inset_0_1px_1px_rgba(255,255,255,0.95)]'
                          : 'bg-white/[0.13] border-white/22 shadow-[0_6px_18px_rgba(0,0,0,0.32),inset_0_1px_2px_rgba(255,255,255,0.2)]'
                      }`}
                    />
                  )}
                  <ModuleMenuIcon kind="dock_draw_wall" size={14} className={`relative z-10 transition-colors ${toolMode === 'draw_wall' || hoveredDockItemId === 'draw-wall' ? 'text-orange-500' : 'text-slate-400'}`} />
                  <span className="relative z-10">Dibujar Muro</span>
                </button>

                {/* 2. Área Cocina */}
                <button
                  type="button"
                  onClick={() => {
                    if (activeCabinetId) setActiveCabinet(null);
                    if (activeArchElementId) setActiveArchElement(null);
                    setRoomPlannerOpen(true);
                  }}
                  onMouseEnter={() => setHoveredDockItemId('room-area')}
                  className={`relative flex items-center gap-1 xl:gap-1.5 px-2 xl:px-2.5 2xl:px-3 py-1.5 2xl:py-1.5 rounded-xl xl:rounded-full text-[10.5px] xl:text-[11px] 2xl:text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                    isLight
                      ? 'text-slate-600 hover:text-slate-950'
                      : 'text-zinc-300 hover:text-white'
                  }`}
                  title="Configurar planta, muros y área de cocina"
                >
                  {hoveredDockItemId === 'room-area' && (
                    <motion.span
                      layoutId="bottom-dock-glass-pill"
                      transition={{ type: 'spring', stiffness: 460, damping: 32, mass: 0.7 }}
                      className={`pointer-events-none absolute inset-0 rounded-xl xl:rounded-full border ${
                        isLight
                          ? 'bg-white/95 border-white shadow-[0_4px_14px_rgba(15,23,42,0.08),inset_0_1px_1px_rgba(255,255,255,0.95)]'
                          : 'bg-white/[0.13] border-white/22 shadow-[0_6px_18px_rgba(0,0,0,0.32),inset_0_1px_2px_rgba(255,255,255,0.2)]'
                      }`}
                    />
                  )}
                  <ModuleMenuIcon kind="dock_room_area" size={14} className={`relative z-10 transition-colors ${hoveredDockItemId === 'room-area' ? 'text-orange-500' : 'text-slate-400'}`} />
                  <span className="relative z-10">Área Cocina</span>
                </button>

                {/* 3. Cubiertas */}
                <button
                  type="button"
                  onClick={() => setIsCountertopModalOpen(true)}
                  onMouseEnter={() => setHoveredDockItemId('countertop')}
                  className={`relative flex items-center gap-1 xl:gap-1.5 px-2 xl:px-2.5 2xl:px-3 py-1.5 2xl:py-1.5 rounded-xl xl:rounded-full text-[10.5px] xl:text-[11px] 2xl:text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                    countertopConfig.enabled
                      ? isLight
                        ? 'text-orange-700 font-semibold'
                        : 'text-orange-300 font-semibold'
                      : isLight
                        ? 'text-slate-600 hover:text-slate-950'
                        : 'text-zinc-300 hover:text-white'
                  }`}
                  title="Configurar cubiertas de cuarzo / sinterizado"
                >
                  {countertopConfig.enabled && (
                    <span
                      aria-hidden="true"
                      className={`pointer-events-none absolute inset-0 rounded-xl xl:rounded-full border ${
                        isLight
                          ? 'bg-orange-500/12 border-orange-400/50 shadow-[inset_0_1px_1px_rgba(255,255,255,0.85)]'
                          : 'bg-orange-500/22 border-orange-400/50 shadow-[inset_0_1px_1px_rgba(255,255,255,0.16)]'
                      }`}
                    />
                  )}
                  {hoveredDockItemId === 'countertop' && (
                    <motion.span
                      layoutId="bottom-dock-glass-pill"
                      transition={{ type: 'spring', stiffness: 460, damping: 32, mass: 0.7 }}
                      className={`pointer-events-none absolute inset-0 rounded-xl xl:rounded-full border ${
                        isLight
                          ? 'bg-white/95 border-white shadow-[0_4px_14px_rgba(15,23,42,0.08),inset_0_1px_1px_rgba(255,255,255,0.95)]'
                          : 'bg-white/[0.13] border-white/22 shadow-[0_6px_18px_rgba(0,0,0,0.32),inset_0_1px_2px_rgba(255,255,255,0.2)]'
                      }`}
                    />
                  )}
                  <ModuleMenuIcon kind="dock_countertop" size={14} className={`relative z-10 transition-colors ${countertopConfig.enabled || hoveredDockItemId === 'countertop' ? 'text-orange-500' : 'text-slate-400'}`} />
                  <span className="relative z-10">Cubiertas</span>
                </button>

                {/* 4. Cotas (con popover de nivel 1–6 cuando está activo) */}
                <div className="relative" ref={cotasPopoverRef}>
                  <div className="flex items-center">
                    <button
                      type="button"
                      onClick={() => {
                        const willEnable = !globalState.showDimensions;
                        globalState.toggleDimensions();
                        setIsCotasPopoverOpen(willEnable);
                      }}
                      onMouseEnter={() => setHoveredDockItemId('dimensions')}
                      className={`relative flex items-center gap-1 xl:gap-1.5 px-2 xl:px-2.5 2xl:px-3 py-1.5 2xl:py-1.5 rounded-xl xl:rounded-full text-[10.5px] xl:text-[11px] 2xl:text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                        globalState.showDimensions
                          ? isLight
                            ? 'text-orange-700 font-semibold'
                            : 'text-orange-300 font-semibold'
                          : isLight
                            ? 'text-slate-600 hover:text-slate-950'
                            : 'text-zinc-300 hover:text-white'
                      }`}
                      title="Mostrar u ocultar cotas técnicas en el visor"
                    >
                      {globalState.showDimensions && (
                        <span
                          aria-hidden="true"
                          className={`pointer-events-none absolute inset-0 rounded-xl xl:rounded-full border ${
                            isLight
                              ? 'bg-orange-500/12 border-orange-400/50 shadow-[inset_0_1px_1px_rgba(255,255,255,0.85)]'
                              : 'bg-orange-500/22 border-orange-400/50 shadow-[inset_0_1px_1px_rgba(255,255,255,0.16)]'
                          }`}
                        />
                      )}
                      {hoveredDockItemId === 'dimensions' && (
                        <motion.span
                          layoutId="bottom-dock-glass-pill"
                          transition={{ type: 'spring', stiffness: 460, damping: 32, mass: 0.7 }}
                          className={`pointer-events-none absolute inset-0 rounded-xl xl:rounded-full border ${
                            isLight
                              ? 'bg-white/95 border-white shadow-[0_4px_14px_rgba(15,23,42,0.08),inset_0_1px_1px_rgba(255,255,255,0.95)]'
                              : 'bg-white/[0.13] border-white/22 shadow-[0_6px_18px_rgba(0,0,0,0.32),inset_0_1px_2px_rgba(255,255,255,0.2)]'
                          }`}
                        />
                      )}
                      <ModuleMenuIcon kind="dock_dimensions" size={14} className={`relative z-10 transition-colors ${globalState.showDimensions || hoveredDockItemId === 'dimensions' ? 'text-orange-500' : 'text-slate-400'}`} />
                      <span className="relative z-10">Cotas</span>
                    </button>
                    {globalState.showDimensions && (
                      <button
                        type="button"
                        onClick={() => setIsCotasPopoverOpen((prev) => !prev)}
                        onMouseEnter={() => setHoveredDockItemId(null)}
                        className={`ml-0.5 px-1.5 py-0.5 rounded-full text-[10px] font-semibold tabular-nums transition-colors cursor-pointer ${
                          isLight
                            ? 'bg-orange-500/15 text-orange-700 hover:bg-orange-500/25'
                            : 'bg-orange-500/25 text-orange-300 hover:bg-orange-500/35'
                        }`}
                        title="Ajustar nivel de detalle de cotas (1 a 6)"
                      >
                        N{globalState.dimensionLevel}
                      </button>
                    )}
                  </div>

                  <AnimatePresence>
                    {globalState.showDimensions && isCotasPopoverOpen && (
                      <motion.div
                        key="cotas-liquid-popover"
                        initial={{ opacity: 0, y: 8, scale: 0.96 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 6, scale: 0.96 }}
                        transition={{ type: 'spring', stiffness: 460, damping: 32 }}
                        className={`absolute bottom-full mb-3 left-1/2 -translate-x-1/2 w-72 p-3.5 rounded-3xl border backdrop-blur-2xl ${
                          isLight
                            ? 'bg-white/88 border-white/90 text-slate-800 ring-1 ring-inset ring-white/90 shadow-[0_16px_42px_rgba(15,23,42,0.16)]'
                            : 'bg-zinc-950/84 border-white/15 text-slate-200 ring-1 ring-inset ring-white/10 shadow-[0_18px_46px_rgba(0,0,0,0.6)]'
                        }`}
                      >
                        <div className="flex items-center justify-between mb-2">
                          <span className={`text-[11px] font-semibold uppercase tracking-wider ${isLight ? 'text-slate-700' : 'text-slate-200'}`}>
                            {DIMENSION_LEVEL_DATA[globalState.dimensionLevel]?.title || `Nivel ${globalState.dimensionLevel}`}
                          </span>
                          <span className={`text-[10px] px-1.5 py-0.5 rounded-md font-semibold tabular-nums ${
                            isLight ? 'bg-orange-500/12 text-orange-700' : 'bg-orange-500/22 text-orange-300'
                          }`}>
                            {globalState.dimensionLevel}/6
                          </span>
                        </div>
                        <input
                          type="range"
                          min={1}
                          max={6}
                          step={1}
                          value={globalState.dimensionLevel}
                          onChange={(e) => globalState.setDimensionLevel(Number(e.target.value))}
                          style={{
                            background: `linear-gradient(to right, #f97316 0%, #f97316 ${((globalState.dimensionLevel - 1) / 5) * 100}%, ${isLight ? '#e2e8f0' : 'rgba(255,255,255,0.14)'} ${((globalState.dimensionLevel - 1) / 5) * 100}%, ${isLight ? '#e2e8f0' : 'rgba(255,255,255,0.14)'} 100%)`
                          }}
                          className={`w-full arquify-range ${isLight ? '' : 'arquify-range-dark'}`}
                          title="Criterio de Cotas Técnicas"
                        />
                        <div className="grid grid-cols-3 gap-1 mt-2.5" onMouseLeave={() => setHoveredCotasLevel(null)}>
                          {([1, 2, 3, 4, 5, 6] as const).map((lvl) => {
                            const active = globalState.dimensionLevel === lvl;
                            const isHoveredLvl = hoveredCotasLevel === lvl;
                            return (
                              <button
                                key={lvl}
                                type="button"
                                onMouseEnter={() => setHoveredCotasLevel(lvl)}
                                onClick={() => globalState.setDimensionLevel(lvl)}
                                className={`relative px-1.5 py-1 rounded-xl text-[10px] font-medium transition-colors cursor-pointer truncate border overflow-hidden ${
                                  active
                                    ? isLight
                                      ? 'bg-orange-500/12 text-orange-700 border-orange-300/80 font-semibold'
                                      : 'bg-orange-500/25 text-orange-300 border-orange-500/50 font-semibold'
                                    : isLight
                                      ? 'bg-white/60 text-slate-600 border-slate-200/70 hover:text-slate-950'
                                      : 'bg-white/[0.03] text-slate-400 border-white/10 hover:text-white'
                                }`}
                                title={DIMENSION_LEVEL_DATA[lvl]?.title}
                              >
                                {isHoveredLvl && !active && (
                                  <LiquidGlassPill layoutId="cotas-level-glass-pill" isLight={isLight} />
                                )}
                                <span className="relative z-10">{lvl}. {DIMENSION_LEVEL_DATA[lvl]?.shortLabel}</span>
                              </button>
                            );
                          })}
                        </div>
                        <p className={`text-[11px] leading-relaxed mt-2.5 ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                          {DIMENSION_LEVEL_DATA[globalState.dimensionLevel]?.desc}
                        </p>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>

                {/* 5. Rayos X */}
                <button
                  type="button"
                  onClick={globalState.toggleTransparent}
                  onMouseEnter={() => setHoveredDockItemId('xray')}
                  className={`relative flex items-center gap-1 xl:gap-1.5 px-2 xl:px-2.5 2xl:px-3 py-1.5 2xl:py-1.5 rounded-xl xl:rounded-full text-[10.5px] xl:text-[11px] 2xl:text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                    globalState.isTransparent
                      ? isLight
                        ? 'text-orange-700 font-semibold'
                        : 'text-orange-300 font-semibold'
                      : isLight
                        ? 'text-slate-600 hover:text-slate-950'
                        : 'text-zinc-300 hover:text-white'
                  }`}
                  title="Activar o desactivar modo transparente (Rayos X)"
                >
                  {globalState.isTransparent && (
                    <span
                      aria-hidden="true"
                      className={`pointer-events-none absolute inset-0 rounded-xl xl:rounded-full border ${
                        isLight
                          ? 'bg-orange-500/12 border-orange-400/50 shadow-[inset_0_1px_1px_rgba(255,255,255,0.85)]'
                          : 'bg-orange-500/22 border-orange-400/50 shadow-[inset_0_1px_1px_rgba(255,255,255,0.16)]'
                      }`}
                    />
                  )}
                  {hoveredDockItemId === 'xray' && (
                    <motion.span
                      layoutId="bottom-dock-glass-pill"
                      transition={{ type: 'spring', stiffness: 460, damping: 32, mass: 0.7 }}
                      className={`pointer-events-none absolute inset-0 rounded-xl xl:rounded-full border ${
                        isLight
                          ? 'bg-white/95 border-white shadow-[0_4px_14px_rgba(15,23,42,0.08),inset_0_1px_1px_rgba(255,255,255,0.95)]'
                          : 'bg-white/[0.13] border-white/22 shadow-[0_6px_18px_rgba(0,0,0,0.32),inset_0_1px_2px_rgba(255,255,255,0.2)]'
                      }`}
                    />
                  )}
                  <ModuleMenuIcon kind="dock_xray" size={14} className={`relative z-10 transition-colors ${globalState.isTransparent || hoveredDockItemId === 'xray' ? 'text-orange-500' : 'text-slate-400'}`} />
                  <span className="relative z-10">Rayos X</span>
                </button>

                <div className={`h-4 w-px mx-1 ${isLight ? 'bg-slate-300/70' : 'bg-white/15'}`} />

                {/* 5.5 Editor de Cotización y Modalidad de Compra */}
                <button
                  type="button"
                  onClick={() => setIsQuoteEditorOpen((prev) => !prev)}
                  onMouseEnter={() => setHoveredDockItemId('quote')}
                  className={`relative flex items-center gap-1 xl:gap-1.5 px-2 xl:px-2.5 2xl:px-3 py-1.5 2xl:py-1.5 rounded-xl xl:rounded-full text-[10.5px] xl:text-[11px] 2xl:text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                    isQuoteEditorOpen
                      ? isLight
                        ? 'text-orange-700 font-semibold'
                        : 'text-orange-300 font-semibold'
                      : isLight
                        ? 'text-slate-700 hover:text-orange-700'
                        : 'text-zinc-200 hover:text-orange-300'
                  }`}
                  title="Editar modalidad de compra (Cortado, Fabricado, Instalado), ubicación y cotización"
                >
                  {isQuoteEditorOpen && (
                    <span
                      aria-hidden="true"
                      className={`pointer-events-none absolute inset-0 rounded-xl xl:rounded-full border ${
                        isLight
                          ? 'bg-orange-500/12 border-orange-400/50 shadow-[inset_0_1px_1px_rgba(255,255,255,0.85)]'
                          : 'bg-orange-500/22 border-orange-400/50 shadow-[inset_0_1px_1px_rgba(255,255,255,0.16)]'
                      }`}
                    />
                  )}
                  {hoveredDockItemId === 'quote' && (
                    <motion.span
                      layoutId="bottom-dock-glass-pill"
                      transition={{ type: 'spring', stiffness: 460, damping: 32, mass: 0.7 }}
                      className={`pointer-events-none absolute inset-0 rounded-xl xl:rounded-full border ${
                        isLight
                          ? 'bg-white/95 border-white shadow-[0_4px_14px_rgba(15,23,42,0.08),inset_0_1px_1px_rgba(255,255,255,0.95)]'
                          : 'bg-white/[0.13] border-white/22 shadow-[0_6px_18px_rgba(0,0,0,0.32),inset_0_1px_2px_rgba(255,255,255,0.2)]'
                      }`}
                    />
                  )}
                  <DollarSign size={14} className="relative z-10 text-orange-500" />
                  <span className="relative z-10">Cotización</span>
                  <span
                    className={`relative z-10 px-1.5 py-0.5 rounded-full text-[9.5px] font-bold leading-none ${
                      isLight ? 'bg-orange-500/15 text-orange-700' : 'bg-orange-500/25 text-orange-300'
                    }`}
                  >
                    {PURCHASE_SERVICE_MODE_META[quoteServiceConfig.serviceMode]?.shortLabel || 'Servicio'}
                  </span>
                </button>

                {/* 6. Planos y Despiece */}
                <button
                  type="button"
                  onClick={() => {
                    if (canAccessIndustrialOutputs) {
                      globalState.setIsPrinting(true);
                    } else {
                      handleDirectCommercialPdfDownload();
                    }
                  }}
                  onMouseEnter={() => setHoveredDockItemId('blueprints')}
                  className={`relative flex items-center gap-1 xl:gap-1.5 px-2 xl:px-2.5 2xl:px-3 py-1.5 2xl:py-1.5 rounded-xl xl:rounded-full text-[10.5px] xl:text-[11px] 2xl:text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                    isLight
                      ? 'text-slate-700 hover:text-orange-700'
                      : 'text-zinc-200 hover:text-orange-300'
                  }`}
                  title={
                    canAccessIndustrialOutputs
                      ? 'Abrir planos interactivos 2D/A3, despiece de corte, etiquetas QR y DXF para CNC'
                      : 'Descargar Cotización Comercial en PDF con Renders 3D y Precios'
                  }
                >
                  {hoveredDockItemId === 'blueprints' && (
                    <motion.span
                      layoutId="bottom-dock-glass-pill"
                      transition={{ type: 'spring', stiffness: 460, damping: 32, mass: 0.7 }}
                      className={`pointer-events-none absolute inset-0 rounded-xl xl:rounded-full border ${
                        isLight
                          ? 'bg-white/95 border-white shadow-[0_4px_14px_rgba(15,23,42,0.08),inset_0_1px_1px_rgba(255,255,255,0.95)]'
                          : 'bg-white/[0.13] border-white/22 shadow-[0_6px_18px_rgba(0,0,0,0.32),inset_0_1px_2px_rgba(255,255,255,0.2)]'
                      }`}
                    />
                  )}
                  <ModuleMenuIcon kind="dock_blueprints" size={14} className={`relative z-10 transition-colors ${hoveredDockItemId === 'blueprints' ? 'text-orange-500' : 'text-slate-400'}`} />
                  <span className="relative z-10">{canAccessIndustrialOutputs ? 'Planos y Despiece' : 'Cotización PDF'}</span>
                </button>
              </div>
            </div>
         </div>

         {/* Barra Horizontal de Pestañas Móvil (< lg) - Conecta la mitad superior 3D con la mitad inferior */}
         <div className={`order-2 flex lg:hidden items-center gap-1 p-1.5 overflow-x-auto no-scrollbar border-y shrink-0 z-20 transition-colors ${
           isLight ? 'border-slate-200 bg-slate-50' : 'border-white/10 bg-black/80'
         }`}>
           <button
             onClick={() => {
               setActiveMobileTab('catalog');
               setLeftTab('modules');
             }}
             className={`flex items-center gap-1.5 py-1.5 px-3 rounded-lg text-xs font-bold uppercase tracking-wider whitespace-nowrap shrink-0 transition-all cursor-pointer ${
               activeMobileTab === 'catalog'
                 ? 'bg-orange-500 text-black shadow-sm'
                 : isLight ? 'text-slate-600 hover:text-slate-900' : 'text-slate-400 hover:text-white'
             }`}
           >
             <Box size={14} />
             <span>Catálogo</span>
           </button>

           <button
             onClick={() => {
               setActiveMobileTab('module');
               setRightTab('module');
             }}
             className={`relative flex items-center gap-1.5 py-1.5 px-3 rounded-lg text-xs font-bold uppercase tracking-wider whitespace-nowrap shrink-0 transition-all cursor-pointer ${
               activeMobileTab === 'module'
                 ? 'bg-orange-500 text-black shadow-sm'
                 : isLight ? 'text-slate-600 hover:text-slate-900' : 'text-slate-400 hover:text-white'
             }`}
           >
             <Sliders size={14} />
             <span>Propiedades</span>
             {(activeCabinetId || activeArchElementId || activeWallId) && (
               <span className="w-2 h-2 rounded-full bg-orange-500 animate-pulse ml-0.5" />
             )}
           </button>

           <button
             onClick={() => {
               setActiveMobileTab('materials');
               setRightTab('materials');
             }}
             className={`flex items-center gap-1.5 py-1.5 px-3 rounded-lg text-xs font-bold uppercase tracking-wider whitespace-nowrap shrink-0 transition-all cursor-pointer ${
               activeMobileTab === 'materials'
                 ? 'bg-orange-500 text-black shadow-sm'
                 : isLight ? 'text-slate-600 hover:text-slate-900' : 'text-slate-400 hover:text-white'
             }`}
           >
             <Palette size={14} />
             <span>Acabados</span>
           </button>

           <button
             onClick={() => {
               setActiveMobileTab('engineering');
               setRightTab('engineering');
             }}
             className={`flex items-center gap-1.5 py-1.5 px-3 rounded-lg text-xs font-bold uppercase tracking-wider whitespace-nowrap shrink-0 transition-all cursor-pointer ${
               activeMobileTab === 'engineering'
                 ? 'bg-orange-500 text-black shadow-sm'
                 : isLight ? 'text-slate-600 hover:text-slate-900' : 'text-slate-400 hover:text-white'
             }`}
           >
             <ModuleMenuIcon kind="eng_assembly" size={14} />
             <span>Herrajes</span>
           </button>

           <button
             onClick={() => {
               setActiveMobileTab('mep');
               setRightTab('mep');
             }}
             className={`relative flex items-center gap-1.5 py-1.5 px-3 rounded-lg text-xs font-bold uppercase tracking-wider whitespace-nowrap shrink-0 transition-all cursor-pointer ${
               activeMobileTab === 'mep'
                 ? 'bg-cyan-600 text-white shadow-sm'
                 : isLight ? 'text-slate-600 hover:text-slate-900' : 'text-slate-400 hover:text-white'
             }`}
           >
             <ModuleMenuIcon kind="tab_mep" size={14} />
             <span>MEP</span>
             {mepClashes.length > 0 && (
               <span className="ml-1 px-1.5 py-0.2 bg-rose-600 text-white rounded-full text-[9px] font-black">
                 {mepClashes.length}
               </span>
             )}
           </button>

           <button
             onClick={() => {
               setActiveMobileTab('scene');
               setLeftTab('placed');
             }}
             className={`flex items-center gap-1.5 py-1.5 px-3 rounded-lg text-xs font-bold uppercase tracking-wider whitespace-nowrap shrink-0 transition-all cursor-pointer ${
               activeMobileTab === 'scene'
                 ? 'bg-orange-500 text-black shadow-sm'
                 : isLight ? 'text-slate-600 hover:text-slate-900' : 'text-slate-400 hover:text-white'
             }`}
           >
             <ListOrdered size={14} />
             <span>Escena ({cabinets.length})</span>
           </button>
         </div>
      
         {/* Cápsula Colapsada Liquid Glass del Menú Lateral Derecho (Desktop) */}
         <AnimatePresence>
           {isRightSidebarCollapsed && (
             <motion.div
               key="right-sidebar-capsule"
               initial={{ opacity: 0, x: 16, scale: 0.94 }}
               animate={{ opacity: 1, x: 0, scale: 1 }}
               exit={{ opacity: 0, x: 12, scale: 0.94 }}
               transition={{ type: 'spring', stiffness: 420, damping: 32 }}
               onMouseLeave={() => setHoveredRightRailItem(null)}
               className={`hidden lg:flex flex-col items-center gap-1 py-2 px-1.5 z-20 absolute lg:top-[62px] xl:top-[66px] 2xl:top-[74px] lg:right-2 xl:right-2.5 2xl:right-3 w-[56px] max-h-[calc(100%-82px)] rounded-full border backdrop-blur-2xl pointer-events-auto select-none ${
                 isLight
                   ? 'bg-white/78 border-white/80 ring-1 ring-inset ring-white/90 shadow-[0_14px_38px_rgba(15,23,42,0.12)]'
                   : 'bg-zinc-950/72 border-white/15 ring-1 ring-inset ring-white/10 shadow-[0_18px_46px_rgba(0,0,0,0.55)]'
               }`}
             >
               {/* Cabecera de cápsula: Insignia Inspector + botón circular flotante expandir (<) */}
               <div className="relative flex items-center justify-center w-full pb-1">
                 <button
                   type="button"
                   onClick={() => setIsRightSidebarCollapsed(false)}
                   onMouseEnter={(e) => {
                     const rect = e.currentTarget.getBoundingClientRect();
                     setHoveredRightRailItem({
                       id: 'right-rail-brand',
                       label: 'Expandir Propiedades',
                       top: rect.top + rect.height / 2,
                       right: window.innerWidth - rect.left + 14,
                     });
                   }}
                   className="w-9 h-9 rounded-full bg-gradient-to-br from-orange-500 to-orange-600 text-white flex items-center justify-center shadow-[0_6px_16px_rgba(249,115,22,0.38)] hover:brightness-110 active:scale-95 transition-all cursor-pointer"
                   aria-label="Expandir Inspector de Propiedades"
                 >
                   <Sliders size={16} strokeWidth={2} />
                 </button>
                 <button
                   type="button"
                   onClick={() => setIsRightSidebarCollapsed(false)}
                   onMouseEnter={(e) => {
                     const rect = e.currentTarget.getBoundingClientRect();
                     setHoveredRightRailItem({
                       id: 'right-rail-expand',
                       label: 'Expandir inspector',
                       top: rect.top + rect.height / 2,
                       right: window.innerWidth - rect.left + 10,
                     });
                   }}
                   className={`absolute -left-3.5 top-1.5 w-6 h-6 rounded-full border flex items-center justify-center shadow-md transition-transform hover:scale-110 active:scale-95 cursor-pointer ${
                     isLight
                       ? 'bg-white border-slate-200/90 text-slate-700 hover:text-orange-600'
                       : 'bg-zinc-100 border-white/80 text-zinc-900 hover:text-orange-600'
                   }`}
                   aria-label="Expandir panel derecho"
                 >
                   <ChevronLeft size={13} strokeWidth={2.25} />
                 </button>
               </div>

               {/* Pestañas y accesos rápidos dentro de la cápsula derecha */}
               <div className="flex flex-col items-center gap-0.5 w-full overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                 {[
                   ...(hasSelectedModuleTarget
                     ? [{
                         id: 'right-rail-module',
                         label: multiSelectMode && selectedCabinetIds.length > 0 ? `Grupo (${selectedCabinetIds.length})` : 'Propiedades del Módulo',
                         icon: <Sliders size={15} strokeWidth={1.85} />,
                         active: rightTab === 'module',
                         badge: multiSelectMode && selectedCabinetIds.length > 0 ? selectedCabinetIds.length : undefined,
                         badgeTone: 'orange' as const,
                         hasDot: true,
                         onClick: () => expandRightSidebarToTab('module'),
                       }]
                     : []),
                   {
                     id: 'right-rail-materials',
                     label: 'Acabados Globales',
                     icon: <Palette size={15} strokeWidth={1.85} />,
                     active: rightTab === 'materials',
                     badge: undefined as number | undefined,
                     badgeTone: 'orange' as const,
                     hasDot: false,
                     onClick: () => expandRightSidebarToTab('materials'),
                   },
                   {
                     id: 'right-rail-engineering',
                     label: 'Herrajes y Perfilería',
                     icon: <Wrench size={15} strokeWidth={1.85} />,
                     active: rightTab === 'engineering',
                     badge: undefined as number | undefined,
                     badgeTone: 'orange' as const,
                     hasDot: false,
                     onClick: () => expandRightSidebarToTab('engineering'),
                   },
                   {
                     id: 'right-rail-mep',
                     label: 'Trazado MEP',
                     icon: <ModuleMenuIcon kind="tab_mep" size={15} />,
                     active: rightTab === 'mep',
                     badge: mepClashes.length > 0 ? mepClashes.length : undefined,
                     badgeTone: 'rose' as const,
                     hasDot: false,
                     onClick: () => expandRightSidebarToTab('mep'),
                   },
                   {
                     id: 'right-rail-decoration',
                     label: 'Decoración',
                     icon: <Armchair size={15} strokeWidth={1.85} />,
                     active: rightTab === 'decoration',
                     badge: undefined as number | undefined,
                     badgeTone: 'orange' as const,
                     hasDot: false,
                     onClick: () => expandRightSidebarToTab('decoration'),
                   },
                 ].map((item) => {
                   const isHovered = hoveredRightRailItem?.id === item.id;
                   return (
                     <button
                       key={item.id}
                       type="button"
                       onClick={item.onClick}
                       onMouseEnter={(e) => {
                         const rect = e.currentTarget.getBoundingClientRect();
                         setHoveredRightRailItem({
                           id: item.id,
                           label: item.label,
                           badge: item.badge,
                           top: rect.top + rect.height / 2,
                           right: window.innerWidth - rect.left + 14,
                         });
                       }}
                       className={`relative w-10 h-10 rounded-full flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
                         item.active
                           ? isLight
                             ? 'text-orange-600'
                             : 'text-orange-400'
                           : isLight
                             ? 'text-slate-600 hover:text-slate-900'
                             : 'text-zinc-300 hover:text-white'
                       }`}
                       aria-label={item.label}
                     >
                       {item.active && (
                         <span
                           aria-hidden="true"
                           className={`absolute inset-0.5 rounded-full border ${
                             isLight
                               ? 'bg-orange-500/12 border-orange-400/50 shadow-[inset_0_1px_1px_rgba(255,255,255,0.85)]'
                               : 'bg-white/12 border-white/25 shadow-[inset_0_1px_1px_rgba(255,255,255,0.2)]'
                           }`}
                         />
                       )}
                       {isHovered && (
                         <motion.span
                           layoutId="right-rail-glass-pill"
                           transition={{ type: 'spring', stiffness: 460, damping: 32, mass: 0.7 }}
                           className={`absolute inset-0.5 rounded-full border ${
                             isLight
                               ? 'bg-slate-900/[0.07] border-slate-300/80 shadow-[inset_0_1px_1px_rgba(255,255,255,0.9)]'
                               : 'bg-white/[0.14] border-white/25 shadow-[inset_0_1px_2px_rgba(255,255,255,0.2)]'
                           }`}
                         />
                       )}
                       <span className="relative z-10 flex items-center justify-center">{item.icon}</span>
                       {item.badge !== undefined && (
                         <span className={`absolute top-1 right-1 z-20 min-w-[15px] h-[15px] px-1 rounded-full text-white text-[9px] font-bold tabular-nums flex items-center justify-center shadow-xs ${
                           item.badgeTone === 'rose' ? 'bg-rose-500' : 'bg-orange-500'
                         }`}>
                           {item.badge}
                         </span>
                       )}
                       {item.hasDot && item.badge === undefined && (
                         <span className="absolute top-1.5 right-1.5 z-20 w-1.5 h-1.5 rounded-full bg-orange-500 shadow-[0_0_6px_rgba(249,115,22,0.8)]" />
                       )}
                     </button>
                   );
                 })}

                 <div className={`w-6 h-px my-1 shrink-0 ${isLight ? 'bg-slate-300/70' : 'bg-white/15'}`} />

                 {[
                   {
                     id: 'islandBack',
                     tab: 'materials' as const,
                     label: 'Placa trasera isla',
                     badge: islandBackConfig.enabled ? 'Activa' : undefined,
                     icon: <Layers size={14} strokeWidth={1.75} />,
                     active: islandBackConfig.enabled,
                   },
                   {
                     id: 'roomFinishes',
                     tab: 'materials' as const,
                     label: 'Acabados de Estancia',
                     badge: undefined as string | undefined,
                     icon: <Columns size={14} strokeWidth={1.75} />,
                     active: false,
                   },
                   {
                     id: 'globalDecoratives',
                     tab: 'materials' as const,
                     label: 'Decorativos Globales',
                     badge: undefined as string | undefined,
                     icon: <Sparkles size={14} strokeWidth={1.75} />,
                     active: false,
                   },
                   {
                     id: 'gola',
                     tab: 'engineering' as const,
                     label: 'Sistema Gola',
                     badge: golaSystem !== 'none' ? (golaSystem === 'black' ? 'Negro' : 'Gris') : undefined,
                     icon: <ModuleMenuIcon kind="eng_gola" size={14} />,
                     active: golaSystem !== 'none',
                   },
                   {
                     id: 'socle',
                     tab: 'engineering' as const,
                     label: 'Zócalo & Perfilería',
                     badge: showSocle ? `${socleHeight ?? 10}cm` : undefined,
                     icon: <ModuleMenuIcon kind="eng_socle" size={14} />,
                     active: showSocle,
                   },
                   {
                     id: 'handles',
                     tab: 'engineering' as const,
                     label: 'Tiradores & Pomos',
                     badge: undefined as string | undefined,
                     icon: <ModuleMenuIcon kind="eng_handles" size={14} />,
                     active: false,
                   },
                   {
                     id: 'tapacantos',
                     tab: 'engineering' as const,
                     label: 'Tapacantos Industriales',
                     badge: `${globalState.edgeBandingThicknessCabinets}/${globalState.edgeBandingThicknessFronts}`,
                     icon: <ModuleMenuIcon kind="eng_tapacantos" size={14} />,
                     active: false,
                   },
                   {
                     id: 'assembly',
                     tab: 'engineering' as const,
                     label: 'Armado y Sujeción',
                     badge: globalState.assemblyType === 'spax' ? 'Spax' : 'Minifix',
                     icon: <ModuleMenuIcon kind="eng_assembly" size={14} />,
                     active: false,
                   },
                 ].map((sec) => {
                   const isHovered = hoveredRightRailItem?.id === `right-rail-sec-${sec.id}`;
                   const isOpenSec = Boolean(openAccordions[sec.id]);
                   return (
                     <button
                       key={sec.id}
                       type="button"
                       onClick={() => expandRightSidebarToSection(sec.tab, sec.id)}
                       onMouseEnter={(e) => {
                         const rect = e.currentTarget.getBoundingClientRect();
                         setHoveredRightRailItem({
                           id: `right-rail-sec-${sec.id}`,
                           label: sec.label,
                           badge: sec.badge,
                           top: rect.top + rect.height / 2,
                           right: window.innerWidth - rect.left + 14,
                         });
                       }}
                       className={`relative w-10 h-9 rounded-full flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
                         sec.active
                           ? 'text-orange-500'
                           : isOpenSec
                             ? isLight
                               ? 'text-slate-800'
                               : 'text-white'
                             : isLight
                               ? 'text-slate-500 hover:text-slate-900'
                               : 'text-zinc-400 hover:text-white'
                       }`}
                       aria-label={sec.label}
                     >
                       {sec.active && (
                         <span
                           aria-hidden="true"
                           className={`absolute inset-0.5 rounded-full border ${
                             isLight
                               ? 'bg-orange-500/12 border-orange-400/50'
                               : 'bg-orange-500/20 border-orange-400/45'
                           }`}
                         />
                       )}
                       {isHovered && (
                         <motion.span
                           layoutId="right-rail-glass-pill"
                           transition={{ type: 'spring', stiffness: 460, damping: 32, mass: 0.7 }}
                           className={`absolute inset-0.5 rounded-full border ${
                             isLight
                               ? 'bg-slate-900/[0.07] border-slate-300/80 shadow-[inset_0_1px_1px_rgba(255,255,255,0.9)]'
                               : 'bg-white/[0.14] border-white/25 shadow-[inset_0_1px_2px_rgba(255,255,255,0.2)]'
                           }`}
                         />
                       )}
                       <span className="relative z-10 flex items-center justify-center">{sec.icon}</span>
                       {sec.active && (
                         <span className="absolute top-1.5 right-1.5 z-20 w-1.5 h-1.5 rounded-full bg-orange-500 shadow-[0_0_6px_rgba(249,115,22,0.8)]" />
                       )}
                     </button>
                   );
                 })}
               </div>
             </motion.div>
           )}
         </AnimatePresence>

         {/* Tooltip Flotante Liquid Glass para el Rail Derecho Colapsado (Desktop) */}
         <AnimatePresence>
           {isRightSidebarCollapsed && hoveredRightRailItem && (
             <motion.div
               key="right-rail-tooltip"
               initial={{ opacity: 0, x: 6, scale: 0.96 }}
               animate={{ opacity: 1, x: 0, scale: 1, top: hoveredRightRailItem.top }}
               exit={{ opacity: 0, x: 4, scale: 0.96 }}
               transition={{ type: 'spring', stiffness: 520, damping: 34, mass: 0.6 }}
               style={{ right: hoveredRightRailItem.right, top: hoveredRightRailItem.top }}
               className={`hidden lg:flex fixed -translate-y-1/2 z-40 pointer-events-none items-center gap-2 px-3 py-1.5 rounded-xl border backdrop-blur-2xl whitespace-nowrap text-xs font-medium ${
                 isLight
                   ? 'bg-white/88 border-white/90 text-slate-800 shadow-[0_10px_28px_rgba(15,23,42,0.14)] ring-1 ring-slate-200/70'
                   : 'bg-zinc-900/86 border-white/15 text-zinc-100 shadow-[0_12px_32px_rgba(0,0,0,0.55)] ring-1 ring-inset ring-white/10'
               }`}
             >
               <span>{hoveredRightRailItem.label}</span>
               {hoveredRightRailItem.badge !== undefined && (
                 <span className={`px-1.5 py-0.5 rounded-md text-[10px] font-semibold tabular-nums ${
                   isLight ? 'bg-orange-500/12 text-orange-700' : 'bg-white/12 text-zinc-200'
                 }`}>
                   {hoveredRightRailItem.badge}
                 </span>
               )}
             </motion.div>
           )}
         </AnimatePresence>

    {/* Panel Expandido del Menú Lateral Derecho (Desktop Liquid Glass + Móvil limpio) */}
    <motion.aside
      initial={false}
      animate={{ opacity: isRightSidebarCollapsed ? 0 : 1, x: isRightSidebarCollapsed ? 14 : 0 }}
      transition={{ type: 'spring', stiffness: 400, damping: 32 }}
      className={`${isRightSidebarCollapsed ? 'hidden' : ((activeMobileTab !== 'catalog' && activeMobileTab !== 'scene') ? 'flex' : 'hidden lg:flex')} flex-col gap-2 2xl:gap-2.5 relative lg:absolute lg:top-[62px] xl:top-[66px] 2xl:top-[74px] lg:bottom-2 xl:bottom-2.5 2xl:bottom-3 lg:right-2 xl:right-2.5 2xl:right-3 z-20 order-3 lg:order-none flex-1 lg:flex-none w-full lg:w-[276px] xl:w-[296px] 2xl:w-[344px] min-h-0 h-auto lg:h-auto lg:pointer-events-none border-t lg:border-0 ${
        isLight
          ? 'bg-white lg:bg-transparent border-slate-200 text-slate-800'
          : 'bg-zinc-900 lg:bg-transparent border-white/10 text-slate-200'
      }`}
    >
      {/* Tarjeta Superior Separada: Selector de Pestañas Liquid Glass (Desktop >= lg) */}
      <header className={`relative hidden lg:flex items-center gap-1 p-1 rounded-2xl border backdrop-blur-2xl pointer-events-auto shrink-0 transition-all ${
        isLight
          ? 'bg-white/80 border-white/85 ring-1 ring-inset ring-white/90 shadow-[0_10px_30px_rgba(15,23,42,0.08)]'
          : 'bg-zinc-950/75 border-white/15 ring-1 ring-inset ring-white/10 shadow-[0_12px_34px_rgba(0,0,0,0.48)]'
      }`}>
        <button
          type="button"
          onClick={() => setIsRightSidebarCollapsed(true)}
          className={`absolute -left-3 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full border flex items-center justify-center shadow-md transition-transform hover:scale-110 active:scale-95 cursor-pointer z-20 ${
            isLight
              ? 'bg-white border-slate-200/90 text-slate-600 hover:text-orange-600'
              : 'bg-zinc-100 border-white/80 text-zinc-900 hover:text-orange-600'
          }`}
          title="Contraer a barra lateral compacta"
          aria-label="Contraer Inspector de Propiedades"
        >
          <ChevronRight size={13} strokeWidth={2.25} />
        </button>
        <nav className="flex-1 min-w-0 relative">
          <div className={`grid ${hasSelectedModuleTarget ? 'grid-cols-5' : 'grid-cols-4'} gap-0.5 relative`} onMouseLeave={() => setHoveredRightTabId(null)}>
            {hasSelectedModuleTarget && (
              <button
                type="button"
                onMouseEnter={() => setHoveredRightTabId('module')}
                onClick={() => setRightTab('module')}
                className={`relative flex items-center justify-center gap-0.5 2xl:gap-1 px-0.5 2xl:px-1.5 py-1.5 2xl:py-2 rounded-xl text-[10px] 2xl:text-[11px] font-medium transition-colors cursor-pointer ${
                  rightTab === 'module'
                    ? isLight
                      ? 'text-slate-900 font-semibold'
                      : 'text-white font-semibold'
                    : isLight
                      ? 'text-slate-500 hover:text-slate-900'
                      : 'text-slate-400 hover:text-white'
                }`}
                title="Propiedades del elemento seleccionado"
              >
                {rightTab === 'module' && (
                  <motion.span
                    layoutId="right-tab-active-pill"
                    transition={{ type: 'spring', stiffness: 460, damping: 32 }}
                    className={`absolute inset-0 rounded-xl border ${
                      isLight
                        ? 'bg-white/95 border-slate-200/80 shadow-[0_2px_8px_rgba(15,23,42,0.07),inset_0_1px_1px_rgba(255,255,255,0.9)]'
                        : 'bg-white/[0.13] border-white/20 shadow-[inset_0_1px_1px_rgba(255,255,255,0.2)]'
                    }`}
                  />
                )}
                {hoveredRightTabId === 'module' && rightTab !== 'module' && (
                  <LiquidGlassPill layoutId="right-tab-hover-pill" isLight={isLight} variant="subtle" />
                )}
                <span className="relative z-10 truncate">
                  {multiSelectMode && selectedCabinetIds.length > 0
                    ? `Grupo (${selectedCabinetIds.length})`
                    : 'Módulo'}
                </span>
                <span className="relative z-10 w-1.5 h-1.5 rounded-full bg-orange-500 shrink-0" />
                {rightTab === 'module' && (
                  <span aria-hidden="true" className="pointer-events-none absolute bottom-[2px] left-1/2 -translate-x-1/2 w-5 h-[2px] rounded-full bg-orange-500 z-10" />
                )}
              </button>
            )}

            <button
              type="button"
              onMouseEnter={() => setHoveredRightTabId('materials')}
              onClick={() => {
                if (activeCabinetId) setActiveCabinet(null);
                if (activeArchElementId) setActiveArchElement(null);
                if (activeWallId) setActiveWall(null);
                if (activeAuxCountertopId) setActiveAuxCountertopId(null);
                setRightTab('materials');
              }}
              className={`relative flex items-center justify-center gap-0.5 2xl:gap-1 px-0.5 2xl:px-1.5 py-1.5 2xl:py-2 rounded-xl text-[10px] 2xl:text-[11px] font-medium transition-colors cursor-pointer ${
                rightTab === 'materials'
                  ? isLight
                    ? 'text-slate-900 font-semibold'
                    : 'text-white font-semibold'
                  : isLight
                    ? 'text-slate-500 hover:text-slate-900'
                    : 'text-slate-400 hover:text-white'
              }`}
              title="Acabados Globales de Cocina y Estancia"
            >
              {rightTab === 'materials' && (
                <motion.span
                  layoutId="right-tab-active-pill"
                  transition={{ type: 'spring', stiffness: 460, damping: 32 }}
                  className={`absolute inset-0 rounded-xl border ${
                    isLight
                      ? 'bg-white/95 border-slate-200/80 shadow-[0_2px_8px_rgba(15,23,42,0.07),inset_0_1px_1px_rgba(255,255,255,0.9)]'
                      : 'bg-white/[0.13] border-white/20 shadow-[inset_0_1px_1px_rgba(255,255,255,0.2)]'
                  }`}
                />
              )}
              {hoveredRightTabId === 'materials' && rightTab !== 'materials' && (
                <LiquidGlassPill layoutId="right-tab-hover-pill" isLight={isLight} variant="subtle" />
              )}
              <span className="relative z-10 truncate">Acabados</span>
              {rightTab === 'materials' && (
                <span aria-hidden="true" className="pointer-events-none absolute bottom-[2px] left-1/2 -translate-x-1/2 w-5 h-[2px] rounded-full bg-orange-500 z-10" />
              )}
            </button>

            <button
              type="button"
              onMouseEnter={() => setHoveredRightTabId('engineering')}
              onClick={() => {
                if (activeCabinetId) setActiveCabinet(null);
                if (activeArchElementId) setActiveArchElement(null);
                if (activeWallId) setActiveWall(null);
                if (activeAuxCountertopId) setActiveAuxCountertopId(null);
                setRightTab('engineering');
              }}
              className={`relative flex items-center justify-center gap-0.5 2xl:gap-1 px-0.5 2xl:px-1.5 py-1.5 2xl:py-2 rounded-xl text-[10px] 2xl:text-[11px] font-medium transition-colors cursor-pointer ${
                rightTab === 'engineering'
                  ? isLight
                    ? 'text-slate-900 font-semibold'
                    : 'text-white font-semibold'
                  : isLight
                    ? 'text-slate-500 hover:text-slate-900'
                    : 'text-slate-400 hover:text-white'
              }`}
              title="Herrajes, Gola, Zócalos y Tapacantos"
            >
              {rightTab === 'engineering' && (
                <motion.span
                  layoutId="right-tab-active-pill"
                  transition={{ type: 'spring', stiffness: 460, damping: 32 }}
                  className={`absolute inset-0 rounded-xl border ${
                    isLight
                      ? 'bg-white/95 border-slate-200/80 shadow-[0_2px_8px_rgba(15,23,42,0.07),inset_0_1px_1px_rgba(255,255,255,0.9)]'
                      : 'bg-white/[0.13] border-white/20 shadow-[inset_0_1px_1px_rgba(255,255,255,0.2)]'
                  }`}
                />
              )}
              {hoveredRightTabId === 'engineering' && rightTab !== 'engineering' && (
                <LiquidGlassPill layoutId="right-tab-hover-pill" isLight={isLight} variant="subtle" />
              )}
              <span className="relative z-10 truncate">Herrajes</span>
              {rightTab === 'engineering' && (
                <span aria-hidden="true" className="pointer-events-none absolute bottom-[2px] left-1/2 -translate-x-1/2 w-5 h-[2px] rounded-full bg-orange-500 z-10" />
              )}
            </button>

            <button
              type="button"
              onMouseEnter={() => setHoveredRightTabId('mep')}
              onClick={() => {
                if (activeCabinetId) setActiveCabinet(null);
                if (activeArchElementId) setActiveArchElement(null);
                if (activeWallId) setActiveWall(null);
                if (activeAuxCountertopId) setActiveAuxCountertopId(null);
                setRightTab('mep');
              }}
              className={`relative flex items-center justify-center gap-0.5 2xl:gap-1 px-0.5 2xl:px-1.5 py-1.5 2xl:py-2 rounded-xl text-[10px] 2xl:text-[11px] font-medium transition-colors cursor-pointer ${
                rightTab === 'mep'
                  ? isLight
                    ? 'text-slate-900 font-semibold'
                    : 'text-white font-semibold'
                  : isLight
                    ? 'text-slate-500 hover:text-slate-900'
                    : 'text-slate-400 hover:text-white'
              }`}
              title="Trazado MEP & Interferencias"
            >
              {rightTab === 'mep' && (
                <motion.span
                  layoutId="right-tab-active-pill"
                  transition={{ type: 'spring', stiffness: 460, damping: 32 }}
                  className={`absolute inset-0 rounded-xl border ${
                    isLight
                      ? 'bg-white/95 border-slate-200/80 shadow-[0_2px_8px_rgba(15,23,42,0.07),inset_0_1px_1px_rgba(255,255,255,0.9)]'
                      : 'bg-white/[0.13] border-white/20 shadow-[inset_0_1px_1px_rgba(255,255,255,0.2)]'
                  }`}
                />
              )}
              {hoveredRightTabId === 'mep' && rightTab !== 'mep' && (
                <LiquidGlassPill layoutId="right-tab-hover-pill" isLight={isLight} variant="subtle" />
              )}
              <span className="relative z-10 truncate">MEP</span>
              {mepClashes.length > 0 && (
                <span className="relative z-10 px-1 py-[1px] bg-rose-500 text-white rounded-full text-[9px] font-bold leading-none">
                  {mepClashes.length}
                </span>
              )}
              {rightTab === 'mep' && (
                <span aria-hidden="true" className="pointer-events-none absolute bottom-[2px] left-1/2 -translate-x-1/2 w-5 h-[2px] rounded-full bg-orange-500 z-10" />
              )}
            </button>

            <button
              type="button"
              onMouseEnter={() => setHoveredRightTabId('decoration')}
              onClick={() => {
                if (activeCabinetId) setActiveCabinet(null);
                if (activeArchElementId) setActiveArchElement(null);
                if (activeWallId) setActiveWall(null);
                if (activeAuxCountertopId) setActiveAuxCountertopId(null);
                setRightTab('decoration');
              }}
              className={`relative flex items-center justify-center gap-0.5 2xl:gap-1 px-0.5 2xl:px-1.5 py-1.5 2xl:py-2 rounded-xl text-[10px] 2xl:text-[11px] font-medium transition-colors cursor-pointer ${
                rightTab === 'decoration'
                  ? isLight
                    ? 'text-slate-900 font-semibold'
                    : 'text-white font-semibold'
                  : isLight
                    ? 'text-slate-500 hover:text-slate-900'
                    : 'text-slate-400 hover:text-white'
              }`}
              title="Decoración & Remodelación Espacial"
            >
              {rightTab === 'decoration' && (
                <motion.span
                  layoutId="right-tab-active-pill"
                  transition={{ type: 'spring', stiffness: 460, damping: 32 }}
                  className={`absolute inset-0 rounded-xl border ${
                    isLight
                      ? 'bg-white/95 border-slate-200/80 shadow-[0_2px_8px_rgba(15,23,42,0.07),inset_0_1px_1px_rgba(255,255,255,0.9)]'
                      : 'bg-white/[0.13] border-white/20 shadow-[inset_0_1px_1px_rgba(255,255,255,0.2)]'
                  }`}
                />
              )}
              {hoveredRightTabId === 'decoration' && rightTab !== 'decoration' && (
                <LiquidGlassPill layoutId="right-tab-hover-pill" isLight={isLight} variant="subtle" />
              )}
              <span className="relative z-10 truncate">Deco</span>
              {rightTab === 'decoration' && (
                <span aria-hidden="true" className="pointer-events-none absolute bottom-[2px] left-1/2 -translate-x-1/2 w-5 h-[2px] rounded-full bg-orange-500 z-10" />
              )}
            </button>
          </div>
        </nav>
      </header>

      {/* Tarjeta Principal Flotante Liquid Glass: Contenido Scrollable del Inspector */}
      <div className={`flex-1 min-h-0 flex flex-col lg:rounded-3xl lg:border lg:backdrop-blur-2xl lg:pointer-events-auto overflow-hidden transition-all ${
        isLight
          ? 'lg:bg-white/80 lg:border-white/85 lg:ring-1 lg:ring-inset lg:ring-white/90 lg:shadow-[0_14px_38px_rgba(15,23,42,0.09)]'
          : 'lg:bg-zinc-950/74 lg:border-white/15 lg:ring-1 lg:ring-inset lg:ring-white/10 lg:shadow-[0_16px_42px_rgba(0,0,0,0.5)]'
      }`}>
      {/* Contenido Scrollable según Pestaña */}
      <div
        className={`flex-1 overflow-y-auto p-2.5 xl:p-3 2xl:p-3.5 ${isLight ? 'custom-scrollbar-light' : 'custom-scrollbar'}`}
        onMouseLeave={() => setHoveredRightAccordionId(null)}
      >
        {rightTab === 'decoration' && (
          <DecorationSection theme={theme} />
        )}
        {rightTab === 'module' && (
          <div>
            {activeAuxCountertopId && (
              <div className="mb-4">
                <AuxiliaryCountertopPanel isLight={isLight} />
              </div>
            )}
            {activeWallId && activeWall ? (
              <div className="mb-4">
                <h2 className={isLight ? "text-xs uppercase tracking-wider text-orange-600 font-bold mb-3 mt-4 first:mt-0" : sectionTitle}>Propiedades de Muro</h2>
                <div className={`p-4 rounded-xl flex flex-col gap-3.5 ${
                  isLight ? 'bg-slate-50 border border-slate-200 shadow-sm' : 'bg-white/5 border border-white/10 shadow-inner'
                }`}>
                  <div className={`flex justify-between items-center border-b pb-2.5 ${isLight ? 'border-slate-200' : 'border-white/10'}`}>
                    <h3 className={`text-xs uppercase tracking-wider font-bold truncate pr-2 ${isLight ? 'text-orange-600' : 'text-orange-400'}`}>
                      Tramo de Muro Interior
                    </h3>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        onClick={() => {
                          if (toolMode === 'move_active') {
                            setToolMode('select');
                          } else {
                            setToolMode('move_active');
                          }
                        }}
                        className={`text-xs flex items-center gap-1 font-semibold cursor-pointer transition-colors ${
                          toolMode === 'move_active'
                            ? 'text-amber-400 bg-amber-500/20 px-2 py-0.5 rounded shadow-sm'
                            : 'text-amber-500 hover:text-amber-600'
                        }`}
                        title={toolMode === 'move_active' ? 'Finalizar movimiento (Fijar)' : 'Mover muro libremente (Área fija)'}
                      >
                        <Move3D size={13} />
                        <span>{toolMode === 'move_active' ? 'Moviendo (Fijar)' : 'Mover'}</span>
                      </button>
                      <button
                        onClick={() => {
                          if (toolMode === 'move_active') setToolMode('select');
                          setActiveWall(null);
                        }}
                        className={`text-xs flex items-center gap-1 font-semibold cursor-pointer ${isLight ? 'text-slate-500 hover:text-slate-700' : 'text-slate-400 hover:text-slate-200'}`}
                        title="Deseleccionar"
                      >
                        <span>Soltar</span>
                      </button>
                      <button
                        onClick={() => removeWall(activeWall.id)}
                        className="text-xs text-rose-500 hover:text-rose-600 flex items-center gap-1 font-semibold cursor-pointer"
                        title="Eliminar muro (Supr)"
                      >
                        <Trash2 size={13} />
                        <span>Eliminar</span>
                      </button>
                    </div>
                  </div>

                  {/* Aviso de Área Fija durante movimiento */}
                  {toolMode === 'move_active' && (
                    <div className="text-[11px] text-amber-500 font-semibold bg-amber-500/10 border border-amber-500/20 px-2.5 py-1.5 rounded-lg flex items-center justify-between">
                      <span className="flex items-center gap-1.5">
                        <Move3D size={12} className="animate-pulse shrink-0" />
                        <span>Área fija: haz clic en el plano o arrastra para ubicar el muro.</span>
                      </span>
                      <button
                        onClick={() => setToolMode('select')}
                        className="px-2 py-0.5 bg-amber-500 hover:bg-amber-600 text-black text-[10px] font-bold rounded cursor-pointer transition-colors"
                      >
                        Fijar
                      </button>
                    </div>
                  )}

                  {/* Resumen de Dimensiones */}
                  {(() => {
                    const wallLen = Math.round(Math.hypot(activeWall.end[0] - activeWall.start[0], activeWall.end[1] - activeWall.start[1]));
                    return (
                      <div className={`grid grid-cols-3 gap-2 p-2.5 rounded-lg border text-center ${isLight ? 'bg-slate-100 border-slate-300' : 'bg-black/40 border-white/10'}`}>
                        <div>
                          <div className={`text-[10px] uppercase tracking-wider font-semibold ${isLight ? 'text-slate-700' : 'text-slate-400'}`}>Espesor</div>
                          <div className={`font-mono text-sm font-bold ${isLight ? 'text-slate-900' : 'text-white'}`}>{activeWall.thickness} cm</div>
                        </div>
                        <div>
                          <div className={`text-[10px] uppercase tracking-wider font-semibold ${isLight ? 'text-slate-700' : 'text-slate-400'}`}>Altura</div>
                          <div className={`font-mono text-sm font-bold ${isLight ? 'text-slate-900' : 'text-white'}`}>{activeWall.height} cm</div>
                        </div>
                        <div>
                          <div className={`text-[10px] uppercase tracking-wider font-semibold ${isLight ? 'text-slate-700' : 'text-slate-400'}`}>Largo</div>
                          <div className={`font-mono text-sm font-bold ${isLight ? 'text-slate-900' : 'text-white'}`}>{wallLen} cm</div>
                        </div>
                      </div>
                    );
                  })()}

                  {/* Posicionamiento y Distancia a Muros Vecinos */}
                  {(() => {
                    const [x1, z1] = activeWall.start;
                    const [x2, z2] = activeWall.end;
                    const wDx = x2 - x1;
                    const wDz = z2 - z1;
                    const wallLen = Math.hypot(wDx, wDz);
                    if (wallLen < 1) return null;
                    const uX = wDx / wallLen;
                    const uZ = wDz / wallLen;
                    const nX = -uZ;
                    const nZ = uX;
                    const midX = (x1 + x2) / 2;
                    const midZ = (z1 + z2) / 2;
                    const halfThick = (activeWall.thickness || 15) / 2;

                    let closestDist = Infinity;
                    let closestDir = 1;

                    for (const otherW of walls) {
                      if (otherW.id === activeWall.id) continue;
                      const [ox1, oz1] = otherW.start;
                      const [ox2, oz2] = otherW.end;
                      const oDx = ox2 - ox1;
                      const oDz = oz2 - oz1;
                      const oLen = Math.hypot(oDx, oDz);
                      if (oLen < 1) continue;

                      const ouX = oDx / oLen;
                      const ouZ = oDz / oLen;
                      const dotPar = Math.abs(uX * ouX + uZ * ouZ);
                      if (dotPar > 0.8) {
                        const otherMidX = (ox1 + ox2) / 2;
                        const otherMidZ = (oz1 + oz2) / 2;
                        const perpDist = (otherMidX - midX) * nX + (otherMidZ - midZ) * nZ;
                        const otherThick = (otherW.thickness || 20) / 2;
                        const clear = Math.abs(perpDist) - halfThick - otherThick;
                        if (clear > 0 && clear < closestDist) {
                          closestDist = clear;
                          closestDir = perpDist >= 0 ? 1 : -1;
                        }
                      }
                    }

                    const shiftPerp = (deltaCm: number) => {
                      updateWall(activeWall.id, {
                        start: [Math.round((x1 + deltaCm * nX) * 2) / 2, Math.round((z1 + deltaCm * nZ) * 2) / 2],
                        end: [Math.round((x2 + deltaCm * nX) * 2) / 2, Math.round((z2 + deltaCm * nZ) * 2) / 2],
                      });
                    };

                    const applyExactDistance = (targetCm: number) => {
                      if (closestDist === Infinity || isNaN(targetCm) || targetCm <= 0) return;
                      const delta = (targetCm - closestDist) * (-closestDir);
                      shiftPerp(delta);
                    };

                    const measuredDistance = closestDist < Infinity ? Math.round(closestDist * 10) / 10 : null;

                    return (
                      <div className={`flex flex-col gap-2 p-3 rounded-xl border ${
                        isLight ? 'bg-orange-50/50 border-orange-200' : 'bg-orange-950/20 border-orange-500/20'
                      }`}>
                        <div className="flex items-center justify-between">
                          <label className={`text-[11px] font-bold uppercase tracking-wider ${isLight ? 'text-orange-900' : 'text-orange-300'}`}>
                            Distancia a Muro Paralelo
                          </label>
                          {measuredDistance !== null && (
                            <span className="font-mono text-xs font-bold text-orange-600 bg-orange-100 dark:bg-orange-900/40 px-2 py-0.5 rounded">
                              {measuredDistance} cm
                            </span>
                          )}
                        </div>

                        {/* Input numérico directo para fijar medida exacta (ej. 122 cm) */}
                        <div className="flex items-center gap-2 mt-1">
                          <input
                            type="number"
                            placeholder="Ej: 122"
                            defaultValue={measuredDistance || ''}
                            key={`dist-input-${measuredDistance}`}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                const val = Number((e.target as HTMLInputElement).value);
                                if (!isNaN(val) && val > 0) applyExactDistance(val);
                              }
                            }}
                            className={`flex-1 px-2.5 py-1.5 text-xs font-mono font-bold rounded-lg border outline-none ${
                              isLight ? 'bg-white border-slate-300 text-slate-900 focus:border-orange-500' : 'bg-black/50 border-white/20 text-white focus:border-orange-500'
                            }`}
                          />
                          <button
                            type="button"
                            onClick={(e) => {
                              const input = (e.currentTarget.previousElementSibling as HTMLInputElement);
                              if (input) {
                                const val = Number(input.value);
                                if (!isNaN(val) && val > 0) applyExactDistance(val);
                              }
                            }}
                            className="px-3 py-1.5 text-xs font-bold bg-orange-500 hover:bg-orange-600 text-black rounded-lg transition-colors cursor-pointer"
                          >
                            Fijar cm
                          </button>
                        </div>

                        {/* Botones de ajuste fino */}
                        <div className="flex items-center justify-between gap-1.5 pt-1">
                          <span className={`text-[10px] font-semibold ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>Desplazar:</span>
                          <div className="flex items-center gap-1">
                            {[-10, -5, -1, 1, 5, 10].map((step) => (
                              <button
                                key={step}
                                type="button"
                                onClick={() => shiftPerp(step)}
                                className={`px-1.5 py-1 text-[11px] font-mono font-bold rounded border transition-all cursor-pointer ${
                                  isLight ? 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100' : 'bg-zinc-800 border-white/10 text-slate-300 hover:bg-zinc-700'
                                }`}
                              >
                                {step > 0 ? `+${step}` : step}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    );
                  })()}

                  {/* Configuración de Espesor / Ancho */}
                  <div className="flex flex-col gap-2 pt-1">
                    <label className={`text-[11px] font-bold uppercase tracking-wider ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                      Espesor / Ancho del Muro
                    </label>
                    <div className="grid grid-cols-3 gap-1.5">
                      {[10, 15, 20].map((th) => (
                        <button
                          key={th}
                          type="button"
                          onClick={() => updateWall(activeWall.id, { thickness: th })}
                          className={`py-1.5 text-xs font-bold rounded-lg border transition-all cursor-pointer ${
                            activeWall.thickness === th
                              ? 'bg-orange-500 text-black border-orange-500 shadow-sm'
                              : isLight
                              ? 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                              : 'bg-zinc-800 text-slate-300 border-white/10 hover:bg-zinc-700'
                          }`}
                        >
                          {th} cm
                        </button>
                      ))}
                    </div>
                    <div className="flex items-center gap-3 mt-1">
                      <input
                        type="range"
                        min="5"
                        max="50"
                        step="1"
                        value={activeWall.thickness}
                        onChange={(e) => updateWall(activeWall.id, { thickness: Number(e.target.value) })}
                        className="flex-1 accent-orange-500 cursor-pointer"
                      />
                      <span className={`text-xs font-mono font-bold w-12 text-right ${isLight ? 'text-slate-900' : 'text-white'}`}>
                        {activeWall.thickness} cm
                      </span>
                    </div>
                  </div>

                  {/* Configuración de Altura */}
                  <div className={`flex flex-col gap-2 pt-2 border-t border-dashed ${isLight ? 'border-slate-300' : 'border-white/10'}`}>
                    <label className={`text-[11px] font-bold uppercase tracking-wider ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                      Altura del Muro
                    </label>
                    <div className="grid grid-cols-3 gap-1.5">
                      {[220, 240, 260].map((h) => (
                        <button
                          key={h}
                          type="button"
                          onClick={() => updateWall(activeWall.id, { height: h })}
                          className={`py-1.5 text-xs font-bold rounded-lg border transition-all cursor-pointer ${
                            activeWall.height === h
                              ? 'bg-orange-500 text-black border-orange-500 shadow-sm'
                              : isLight
                              ? 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                              : 'bg-zinc-800 text-slate-300 border-white/10 hover:bg-zinc-700'
                          }`}
                        >
                          {h} cm
                        </button>
                      ))}
                    </div>
                    <div className="flex items-center gap-3 mt-1">
                      <input
                        type="range"
                        min="80"
                        max="320"
                        step="5"
                        value={activeWall.height}
                        onChange={(e) => updateWall(activeWall.id, { height: Number(e.target.value) })}
                        className="flex-1 accent-orange-500 cursor-pointer"
                      />
                      <span className={`text-xs font-mono font-bold w-12 text-right ${isLight ? 'text-slate-900' : 'text-white'}`}>
                        {activeWall.height} cm
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            ) : activeArchElementId && activeArchElement ? (
              <div className="mb-4">
                <h2 className={isLight ? "text-xs uppercase tracking-wider text-orange-600 font-bold mb-3 mt-4 first:mt-0" : sectionTitle}>Propiedades Arquitectónicas</h2>
                <div className={`p-4 rounded-xl flex flex-col gap-3 ${
                  isLight ? 'bg-slate-50 border border-slate-200 shadow-sm' : 'bg-white/5 border border-white/10 shadow-inner'
                }`}>
                  <div className={`flex justify-between items-center border-b pb-2.5 ${isLight ? 'border-slate-200' : 'border-white/10'}`}>
                    <h3 className={`text-xs uppercase tracking-wider font-bold truncate pr-2 ${isLight ? 'text-orange-600' : 'text-orange-400'}`}>
                      {activeArchElement.name}
                    </h3>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        onClick={() => {
                          setToolMode('move_active');
                          setViewMode('3d');
                        }}
                        className="text-xs text-amber-500 hover:text-amber-600 flex items-center gap-1 font-semibold cursor-pointer"
                        title="Mover elemento"
                      >
                        <Move3D size={13} />
                        <span>Mover</span>
                      </button>
                      <button
                        onClick={() => {
                          const currentRot = activeArchElement.rotation || 0;
                          const nextRot = (currentRot + Math.PI / 2) % (Math.PI * 2);
                          updateArchitecturalElement(activeArchElement.id, { rotation: nextRot });
                        }}
                        className="text-xs text-cyan-500 hover:text-cyan-600 flex items-center gap-1 font-semibold cursor-pointer"
                        title="Girar 90°"
                      >
                        <RotateCw size={13} />
                        <span>Girar</span>
                      </button>
                      <button
                        onClick={() => setActiveArchElement(null)}
                        className={`text-xs flex items-center gap-1 font-semibold cursor-pointer ${isLight ? 'text-slate-500 hover:text-slate-700' : 'text-slate-400 hover:text-slate-200'}`}
                        title="Deseleccionar"
                      >
                        <span>Soltar</span>
                      </button>
                      <button
                        onClick={() => removeArchitecturalElement(activeArchElement.id)}
                        className="text-xs text-rose-500 hover:text-rose-600 flex items-center gap-1 font-semibold cursor-pointer"
                        title="Eliminar"
                      >
                        <Trash2 size={13} />
                        <span>Eliminar</span>
                      </button>
                    </div>
                  </div>

                  <div className={`grid ${activeArchElement.type === 'pillar' ? 'grid-cols-3' : 'grid-cols-2'} gap-2 p-2.5 rounded-lg border text-center ${isLight ? 'bg-slate-100 border-slate-300' : 'bg-black/40 border-white/10'}`}>
                    <div>
                      <div className={`text-[10px] uppercase tracking-wider font-semibold ${isLight ? 'text-slate-700' : 'text-slate-400'}`}>Ancho</div>
                      <div className={`font-mono text-sm font-bold ${isLight ? 'text-slate-900' : 'text-white'}`}>{activeArchElement.width} cm</div>
                    </div>
                    <div>
                      <div className={`text-[10px] uppercase tracking-wider font-semibold ${isLight ? 'text-slate-700' : 'text-slate-400'}`}>Alto</div>
                      <div className={`font-mono text-sm font-bold ${isLight ? 'text-slate-900' : 'text-white'}`}>{activeArchElement.height} cm</div>
                    </div>
                    {activeArchElement.type === 'pillar' && (
                      <div>
                        <div className={`text-[10px] uppercase tracking-wider font-semibold ${isLight ? 'text-slate-700' : 'text-slate-400'}`}>Prof.</div>
                        <div className={`font-mono text-sm font-bold ${isLight ? 'text-slate-900' : 'text-white'}`}>{activeArchElement.depth || 30} cm</div>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-col gap-3 pt-2">
                    {(() => {
                      const currentArchWall = effectiveWalls.find(w => w.id === activeArchElement.wallId || `wall_${w.id}` === activeArchElement.wallId || w.id === `wall_${activeArchElement.wallId}`) || effectiveWalls[0];
                      const roomPoly = roomConfig?.vertices?.map(v => [v.x, v.y] as [number, number]) || [];
                      const archSpan = currentArchWall
                        ? getWallInteriorSpan(currentArchWall, effectiveWalls, roomPoly)
                        : { sInnerStart: 0, sInnerEnd: 300, innerLength: 300, wLen: 300, isStartOnLeft: true };
                      const maxDistFromLeft = Math.max(0, Math.round((archSpan.innerLength - activeArchElement.width) * 10) / 10);
                      const centerS = (activeArchElement.offset || 0) + archSpan.wLen / 2;
                      const rawDistFromLeft = archSpan.isStartOnLeft
                        ? centerS - activeArchElement.width / 2 - archSpan.sInnerStart
                        : archSpan.sInnerEnd - (centerS + activeArchElement.width / 2);
                      const distFromLeft = Math.max(0, Math.min(maxDistFromLeft, Math.round(rawDistFromLeft * 10) / 10));
                      const distFromRight = Math.max(0, Math.round((maxDistFromLeft - distFromLeft) * 10) / 10);

                      const distFromLeftToOffset = (leftCm: number) => {
                        const clampedLeft = Math.max(0, Math.min(maxDistFromLeft, leftCm));
                        const nextCenterS = archSpan.isStartOnLeft
                          ? archSpan.sInnerStart + clampedLeft + activeArchElement.width / 2
                          : archSpan.sInnerEnd - clampedLeft - activeArchElement.width / 2;
                        return nextCenterS - archSpan.wLen / 2;
                      };

                      return (
                        <>
                          {effectiveWalls.length > 0 && (
                            <div className="flex flex-col gap-1.5">
                              <div className={`text-[10px] uppercase tracking-wider font-bold ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
                                Muro Asignado (Clic para reubicar)
                              </div>
                              <div className="grid grid-cols-2 gap-1.5">
                                {effectiveWalls.map((w, idx) => {
                                  const isThisWall = currentArchWall?.id === w.id;
                                  const wSpan = getWallInteriorSpan(w, effectiveWalls, roomPoly);
                                  const wLength = Math.round(wSpan.innerLength);
                                  return (
                                    <button
                                      key={w.id || idx}
                                      type="button"
                                      onClick={() => {
                                        const [x1, z1] = w.start;
                                        const [x2, z2] = w.end;
                                        const len = Math.hypot(x2 - x1, z2 - z1);
                                        const uX = (x2 - x1) / len;
                                        const uZ = (z2 - z1) / len;
                                        const midInnerS = (wSpan.sInnerStart + wSpan.sInnerEnd) / 2;
                                        const pX = x1 + midInnerS * uX;
                                        const pZ = z1 + midInnerS * uZ;
                                        const rot = Math.atan2(x1 - x2, z1 - z2);
                                        updateArchitecturalElement(activeArchElement.id, {
                                          wallId: w.id,
                                          offset: midInnerS - len / 2,
                                          position: [pX, activeArchElement.elevation + activeArchElement.height / 2, pZ],
                                          rotation: rot,
                                        });
                                      }}
                                      className={`py-1.5 px-2 rounded text-xs font-semibold flex items-center justify-between border transition-all cursor-pointer ${
                                        isThisWall
                                          ? 'bg-blue-600 text-white border-blue-500 shadow-sm'
                                          : isLight
                                          ? 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-300'
                                          : 'bg-slate-800 hover:bg-slate-700 text-slate-300 border-slate-700'
                                      }`}
                                    >
                                      <span>Muro {idx + 1}</span>
                                      <span className="text-[10px] opacity-75">{wLength} cm</span>
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          )}

                          {(() => {
                            const isDoor = activeArchElement.type === 'door';
                            const isWindow = activeArchElement.type === 'window';
                            const wallMaxHeight = currentArchWall?.height || 240;

                            const widthMin = isDoor ? 50 : isWindow ? 20 : 10;
                            const widthMax = isDoor ? 120 : isWindow ? 300 : 150;

                            const heightMin = isDoor ? 210 : isWindow ? 20 : 50;
                            const heightMax = wallMaxHeight;

                            return (
                              <>
                                <SliderControl
                                  isLight={isLight}
                                  label="Ancho (cm)"
                                  value={activeArchElement.width}
                                  min={widthMin}
                                  max={widthMax}
                                  step={5}
                                  onChange={(val) => updateArchitecturalElement(activeArchElement.id, { width: val })}
                                />
                                <SliderControl
                                  isLight={isLight}
                                  label="Alto (cm)"
                                  value={activeArchElement.height}
                                  min={heightMin}
                                  max={heightMax}
                                  step={5}
                                  onChange={(val) => updateArchitecturalElement(activeArchElement.id, { height: val })}
                                />
                              </>
                            );
                          })()}

                          {/* Ajuste milimétrico medido desde la cara interior izquierda del muro */}
                          <div className="flex flex-col gap-1.5">
                            <SliderControl
                              isLight={isLight}
                              label="Desde Cara Interior Izq. (cm)"
                              value={Math.round(distFromLeft)}
                              min={0}
                              max={Math.max(0, Math.round(maxDistFromLeft))}
                              step={1}
                              onChange={(val) => updateArchitecturalElement(activeArchElement.id, { offset: distFromLeftToOffset(val) })}
                            />
                            <div className={`flex items-center justify-between text-[10px] font-mono px-1 ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
                              <span>Izq: {Math.round(distFromLeft)} cm</span>
                              <span>Der: {Math.round(distFromRight)} cm</span>
                              <span>Luz int: {Math.round(archSpan.innerLength)} cm</span>
                            </div>
                            <div className="grid grid-cols-3 gap-1.5">
                              <button
                                type="button"
                                onClick={() => updateArchitecturalElement(activeArchElement.id, { offset: distFromLeftToOffset(0) })}
                                className={`py-1 px-1.5 rounded text-[10px] font-semibold border transition-colors cursor-pointer ${
                                  isLight
                                    ? 'bg-white hover:bg-slate-100 text-slate-700 border-slate-300'
                                    : 'bg-white/5 hover:bg-white/10 text-slate-300 border-white/10'
                                }`}
                              >
                                Esq. Izq (0)
                              </button>
                              <button
                                type="button"
                                onClick={() => updateArchitecturalElement(activeArchElement.id, { offset: distFromLeftToOffset(maxDistFromLeft / 2) })}
                                className={`py-1 px-1.5 rounded text-[10px] font-semibold border transition-colors cursor-pointer ${
                                  isLight
                                    ? 'bg-white hover:bg-slate-100 text-slate-700 border-slate-300'
                                    : 'bg-white/5 hover:bg-white/10 text-slate-300 border-white/10'
                                }`}
                              >
                                Centro
                              </button>
                              <button
                                type="button"
                                onClick={() => updateArchitecturalElement(activeArchElement.id, { offset: distFromLeftToOffset(maxDistFromLeft) })}
                                className={`py-1 px-1.5 rounded text-[10px] font-semibold border transition-colors cursor-pointer ${
                                  isLight
                                    ? 'bg-white hover:bg-slate-100 text-slate-700 border-slate-300'
                                    : 'bg-white/5 hover:bg-white/10 text-slate-300 border-white/10'
                                }`}
                              >
                                Esq. Der (0)
                              </button>
                            </div>
                          </div>
                        </>
                      );
                    })()}

                    {activeArchElement.type === 'window' && (
                      <SliderControl
                        isLight={isLight}
                        label="Altura en Muro / Antepecho (cm)"
                        value={activeArchElement.elevation}
                        min={0}
                        max={180}
                        step={5}
                        onChange={(val) => updateArchitecturalElement(activeArchElement.id, { elevation: val })}
                      />
                    )}

                    {activeArchElement.type === 'pillar' && (
                      <SliderControl
                        isLight={isLight}
                        label="Largo / Profundidad (cm)"
                        value={activeArchElement.depth || 30}
                        min={10}
                        max={150}
                        step={5}
                        onChange={(val) => updateArchitecturalElement(activeArchElement.id, { depth: val })}
                      />
                    )}

                    <div className="flex gap-2 pt-2">
                      <button
                        onClick={() => {
                          setToolMode('move_active');
                          setViewMode('3d');
                        }}
                        className="flex-1 flex items-center justify-center gap-1.5 py-2.5 px-3 bg-amber-500 hover:bg-amber-600 text-black font-bold rounded-lg text-xs uppercase tracking-wider transition-all cursor-pointer shadow-sm"
                      >
                        <Move3D size={14} />
                        Reubicar / Mover
                      </button>
                      <button
                        onClick={() => setActiveArchElement(null)}
                        className={`px-3 py-2.5 rounded-lg text-xs font-semibold cursor-pointer border ${
                          isLight
                            ? 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                            : 'border-white/10 bg-white/5 text-slate-300 hover:bg-white/10'
                        }`}
                      >
                        Deseleccionar
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ) : multiSelectMode && selectedCabinetIds.length > 0 ? (
              <div className="mb-4">
                <MultiSelectBatchPanel
                  isLight={isLight}
                  effectiveWalls={effectiveWalls}
                />
              </div>
            ) : activeCabinetId && activeCabinet ? (
              <div className="mb-4">
                <KitchenModuleContextMenu
                  inline={true}
                  isLight={isLight}
                  onOpenIslandBack={() => setRightTab('materials')}
                />
              </div>
            ) : !activeAuxCountertopId ? (
              <div className="flex flex-col gap-3">
                <div className={`p-3.5 rounded-xl flex items-start gap-2.5 border ${
                  isLight ? 'bg-slate-50/90 border-slate-200/80' : 'bg-white/[0.04] border-white/10'
                }`}>
                  <Info size={16} strokeWidth={1.75} className="text-orange-500 shrink-0 mt-0.5" />
                  <div>
                    <h4 className={`text-xs font-semibold mb-0.5 ${isLight ? 'text-slate-800' : 'text-white'}`}>Sin módulo seleccionado</h4>
                    <p className={`text-[11px] leading-relaxed ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                      Haz clic en cualquier mueble del visor 3D para ajustar sus dimensiones, apertura y configuración individual.
                    </p>
                  </div>
                </div>

                {/* Visualización de Escena solo en Móvil (en Desktop vive en el Dock inferior sin duplicación) */}
                <div className={`lg:hidden p-3.5 rounded-xl border ${
                  isLight ? 'bg-white border-slate-200/80' : 'bg-white/[0.04] border-white/10'
                }`}>
                  <h3 className={`text-[11px] uppercase tracking-wider font-semibold mb-2.5 ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>Visualización de Escena</h3>
                  <div className="flex flex-col gap-2.5">
                    <div className="flex flex-col gap-1">
                      <ToggleBtn isLight={isLight} active={globalState.showDimensions} onClick={globalState.toggleDimensions} label="Mostrar Cotas" />
                      {globalState.showDimensions && (
                        <div className={`mt-1.5 flex flex-col gap-2 p-3 rounded-xl border transition-all ${
                          isLight ? 'bg-slate-50/90 border-slate-200/80' : 'bg-zinc-900/80 border-zinc-800'
                        }`}>
                          <div className="flex items-center justify-between text-xs font-semibold">
                            <span className={isLight ? "text-slate-700 text-[11px]" : "text-white text-[11px]"}>
                              {DIMENSION_LEVEL_DATA[globalState.dimensionLevel]?.title || `Nivel ${globalState.dimensionLevel}`}
                            </span>
                            <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-orange-500/10 text-orange-600 font-semibold tabular-nums">
                              {globalState.dimensionLevel}/6
                            </span>
                          </div>
                          <input 
                            type="range" 
                            min={1} 
                            max={6} 
                            step={1}
                            value={globalState.dimensionLevel} 
                            onChange={(e) => globalState.setDimensionLevel(Number(e.target.value))}
                            style={{
                              background: `linear-gradient(to right, #f97316 0%, #f97316 ${((globalState.dimensionLevel - 1) / 5) * 100}%, ${isLight ? '#e2e8f0' : 'rgba(255,255,255,0.14)'} ${((globalState.dimensionLevel - 1) / 5) * 100}%, ${isLight ? '#e2e8f0' : 'rgba(255,255,255,0.14)'} 100%)`
                            }}
                            className={`w-full arquify-range ${isLight ? '' : 'arquify-range-dark'}`}
                            title="Criterio de Cotas Técnicas"
                          />
                          <div className="grid grid-cols-3 gap-1 mt-1">
                            {([1, 2, 3, 4, 5, 6] as const).map((lvl) => {
                              const active = globalState.dimensionLevel === lvl;
                              return (
                                <button
                                  key={lvl}
                                  type="button"
                                  onClick={() => globalState.setDimensionLevel(lvl)}
                                  className={`px-1.5 py-1 rounded-lg text-[10px] font-medium transition-all cursor-pointer truncate ${
                                    active
                                      ? isLight
                                        ? 'bg-orange-500/12 text-orange-700 border border-orange-300/80 font-semibold'
                                        : 'bg-orange-500/25 text-orange-300 border border-orange-500/50 font-semibold'
                                      : isLight
                                        ? 'bg-white text-slate-600 border border-slate-200/80'
                                        : 'bg-white/[0.04] text-slate-400 border border-white/10'
                                  }`}
                                >
                                  {lvl}. {DIMENSION_LEVEL_DATA[lvl]?.shortLabel}
                                </button>
                              );
                            })}
                          </div>
                          <p className={`text-[11px] leading-relaxed ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                            {DIMENSION_LEVEL_DATA[globalState.dimensionLevel]?.desc}
                          </p>
                        </div>
                      )}
                    </div>
                    <div>
                      <ToggleBtn isLight={isLight} active={globalState.isTransparent} onClick={globalState.toggleTransparent} label="Modo Transparente (Rayos X)" />
                    </div>
                  </div>
                </div>

                {/* Acceso a Cubiertas solo en Móvil (en Desktop vive en el Dock inferior) */}
                <button
                  type="button"
                  onClick={() => setIsCountertopModalOpen(true)}
                  className={`lg:hidden w-full px-3 py-2.5 rounded-xl border transition-all cursor-pointer flex items-center justify-between gap-2 text-left ${
                    isLight 
                      ? 'bg-white/95 border-slate-200/85 hover:border-slate-300' 
                      : 'bg-white/[0.03] border-white/10 hover:border-white/20'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <ModuleMenuIcon kind="dock_countertop" size={15} className="text-slate-400 shrink-0" />
                    <span className={`text-xs font-medium truncate ${isLight ? 'text-slate-700' : 'text-slate-200'}`}>
                      Cubiertas
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-md uppercase tracking-wide ${
                      countertopConfig.enabled
                        ? isLight ? 'bg-orange-500/10 text-orange-700' : 'bg-orange-500/20 text-orange-300'
                        : isLight ? 'bg-slate-100 text-slate-500' : 'bg-white/10 text-slate-400'
                    }`}>
                      {countertopConfig.enabled ? 'Activa' : 'Inactiva'}
                    </span>
                    <ChevronRight size={14} strokeWidth={1.75} className="text-slate-400" />
                  </div>
                </button>
              </div>
            ) : null}
          </div>
        )}

        {rightTab === 'materials' && (
          <div className="flex flex-col gap-2" onMouseLeave={() => setHoveredRightAccordionId(null)}>
            {/* Encabezado contextual: Alcance Global */}
            <section
              className={`rounded-2xl border px-3 py-2.5 mb-0.5 transition-all ${
                isLight
                  ? 'border-slate-200/75 bg-white/60'
                  : 'border-white/10 bg-white/[0.04]'
              }`}
              data-purpose="scope-indicator"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="w-1.5 h-1.5 rounded-full bg-orange-500 shrink-0" />
                  <span className={`text-[10px] font-semibold uppercase tracking-wider truncate ${
                    isLight ? 'text-orange-700' : 'text-orange-400'
                  }`}>
                    Modo Global
                  </span>
                  <span className={`text-[10px] truncate ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                    — Aplica a toda la cocina
                  </span>
                </div>
                {activeCabinetId && (
                  <button
                    onClick={() => setRightTab('module')}
                    className={`text-[10px] font-semibold px-2 py-1 rounded-lg border cursor-pointer shrink-0 transition ${
                      isLight
                        ? 'bg-orange-500/10 text-orange-700 border-orange-300/70 hover:bg-orange-500/15'
                        : 'bg-orange-500/15 text-orange-300 border-orange-500/30 hover:bg-orange-500/25'
                    }`}
                    title="Volver a configurar el módulo individual seleccionado"
                  >
                    Ir al Módulo
                  </button>
                )}
              </div>
            </section>

            {/* 1. Placa trasera exterior isla */}
            <InspectorAccordion
              id="islandBack"
              title="Placa trasera exterior isla"
              icon={<Layers size={14} />}
              badge={islandBackConfig.enabled ? 'Activa' : 'Inactiva'}
              badgeActive={islandBackConfig.enabled}
              isOpen={!!openAccordions.islandBack}
              onToggle={() => toggleAccordion('islandBack')}
              isLight={isLight}
              isHovered={hoveredRightAccordionId === 'islandBack'}
              onHoverStart={() => setHoveredRightAccordionId('islandBack')}
              hoverLayoutId="right-materials-acc-glass-pill"
              bodyPaddingClass="p-2.5"
            >
              <IslandBackPanelConfigSection isLight={isLight} />
            </InspectorAccordion>

            {/* 2. Acabados de Estancia */}
            <InspectorAccordion
              id="roomFinishes"
              title="Acabados de Estancia"
              icon={<Palette size={14} />}
              badge="Muros · Pisos"
              isOpen={!!openAccordions.roomFinishes}
              onToggle={() => toggleAccordion('roomFinishes')}
              isLight={isLight}
              isHovered={hoveredRightAccordionId === 'roomFinishes'}
              onHoverStart={() => setHoveredRightAccordionId('roomFinishes')}
              hoverLayoutId="right-materials-acc-glass-pill"
              bodyPaddingClass="p-2.5"
            >
              <RoomFinishesSection isLight={isLight} />
            </InspectorAccordion>

            {/* 3. Decorativos de Cocina (Global) */}
            <InspectorAccordion
              id="globalDecoratives"
              title="Decorativos de Cocina (Global)"
              icon={<Sparkles size={14} />}
              badge="Toda la Cocina"
              badgeActive
              isOpen={!!openAccordions.globalDecoratives}
              onToggle={() => toggleAccordion('globalDecoratives')}
              isLight={isLight}
              isHovered={hoveredRightAccordionId === 'globalDecoratives'}
              onHoverStart={() => setHoveredRightAccordionId('globalDecoratives')}
              hoverLayoutId="right-materials-acc-glass-pill"
              bodyPaddingClass="p-2.5"
            >
              <TexturesSection 
                onSelectTexture={handleGlobalTextureSelect}
                title="Decorativos de Cocina (Global)"
                badgeText="Toda la Cocina"
                isLight={isLight}
              />
            </InspectorAccordion>
          </div>
        )}

        {rightTab === 'engineering' && (
          <div className="flex flex-col gap-2" onMouseLeave={() => setHoveredRightAccordionId(null)}>
            {/* Encabezado contextual: Herrajes Globales */}
            <div className={`px-3 py-2.5 rounded-2xl border flex items-center justify-between gap-2 mb-0.5 ${
              isLight
                ? 'bg-white/60 border-slate-200/75'
                : 'bg-white/[0.04] border-white/10'
            }`}>
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="w-1.5 h-1.5 rounded-full bg-orange-500 shrink-0" />
                <span className={`font-semibold text-[10px] uppercase tracking-wider shrink-0 ${isLight ? 'text-orange-700' : 'text-orange-400'}`}>
                  Modo Global
                </span>
                <span className={`text-[10px] truncate ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                  — Herrajes y perfilería
                </span>
              </div>
              {activeCabinetId && (
                <button
                  onClick={() => setRightTab('module')}
                  className={`text-[10px] font-semibold px-2 py-1 rounded-lg border cursor-pointer shrink-0 transition ${
                    isLight
                      ? 'bg-orange-500/10 text-orange-700 border-orange-300/70 hover:bg-orange-500/15'
                      : 'bg-orange-500/15 text-orange-300 border-orange-500/30 hover:bg-orange-500/25'
                  }`}
                  title="Volver a configurar el módulo individual seleccionado"
                >
                  Ir al Módulo
                </button>
              )}
            </div>

            {/* 1. Sistema de Apertura (Perfil Gola) */}
            <InspectorAccordion
              id="gola"
              title="Sistema de Apertura (Gola)"
              icon={<ModuleMenuIcon kind="eng_gola" size={14} />}
              badge={golaSystem === 'none' ? 'Sin Gola' : golaSystem === 'black' ? 'Negro Mate' : 'Gris Satinado'}
              badgeActive={golaSystem !== 'none'}
              isOpen={!!openAccordions.gola}
              onToggle={() => toggleAccordion('gola')}
              isLight={isLight}
              isHovered={hoveredRightAccordionId === 'gola'}
              onHoverStart={() => setHoveredRightAccordionId('gola')}
              hoverLayoutId="right-engineering-acc-glass-pill"
            >
              <div className="flex flex-col gap-2">
                <div className="grid grid-cols-3 gap-1.5" onMouseLeave={() => setHoveredEngOptionKey(null)}>
                  {[
                    { id: 'none', label: 'Sin Gola', colorDot: null },
                    { id: 'aluminum', label: 'Gris Satinado', colorDot: 'bg-slate-300 border-slate-400' },
                    { id: 'black', label: 'Negro Mate', colorDot: 'bg-zinc-900 border-zinc-700' },
                  ].map((opt) => {
                    const isActive = golaSystem === opt.id;
                    const optKey = `gola:${opt.id}`;
                    const isHoveredOpt = hoveredEngOptionKey === optKey;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onMouseEnter={() => setHoveredEngOptionKey(optKey)}
                        onClick={() => setGolaSystem(opt.id as any)}
                        className={`relative py-2 px-1 rounded-xl text-[11px] font-medium transition-colors cursor-pointer flex flex-col items-center justify-center gap-1 border overflow-hidden ${
                          isActive
                            ? isLight
                              ? 'bg-orange-500/12 text-orange-700 border-orange-400/80 font-semibold'
                              : 'bg-orange-500/20 text-orange-300 border-orange-500/60 font-semibold'
                            : isLight
                              ? 'bg-white/60 text-slate-700 border-slate-200/75 hover:text-slate-950'
                              : 'bg-white/[0.03] text-slate-300 border-white/10 hover:text-white'
                        }`}
                      >
                        {isHoveredOpt && !isActive && (
                          <LiquidGlassPill layoutId="eng-gola-glass-pill" isLight={isLight} />
                        )}
                        {opt.colorDot && (
                          <span className={`relative z-10 w-2.5 h-2.5 rounded-full border ${opt.colorDot}`} />
                        )}
                        <span className="relative z-10">{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
                <p className={`text-[11px] leading-relaxed mt-1 ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                  {golaSystem === 'none'
                    ? 'Los muebles se fabrican con tiradores tradicionales estándar y frentes a cota completa.'
                    : `Perfil Provelcar x175 (L superior -35mm) y x176 (C intermedio 40mm) en acabado ${golaSystem === 'black' ? 'Negro Mate Anodizado' : 'Aluminio Gris Satinado / Claro'}. Descuenta alturas automáticamente y suprime tiradores convencionales.`}
                </p>
              </div>
            </InspectorAccordion>

            {/* 1.1 Zócalo & Perfilería de Piso */}
            <InspectorAccordion
              id="socle"
              title="Zócalo & Perfilería"
              icon={<ModuleMenuIcon kind="eng_socle" size={14} />}
              badge={!showSocle ? 'Sin Zócalo' : `${socleFinish === 'black' ? 'Negro' : 'Gris'} (${socleHeight ?? 10}cm)`}
              badgeActive={showSocle}
              isOpen={!!openAccordions.socle}
              onToggle={() => toggleAccordion('socle')}
              isLight={isLight}
              isHovered={hoveredRightAccordionId === 'socle'}
              onHoverStart={() => setHoveredRightAccordionId('socle')}
              hoverLayoutId="right-engineering-acc-glass-pill"
            >
              <div className="flex flex-col gap-3">
                <div className="flex items-center justify-between gap-3">
                  <span className={`text-xs font-medium shrink-0 ${isLight ? 'text-slate-700' : 'text-slate-200'}`}>
                    Zócalo Continuo
                  </span>
                  <div className="w-32">
                    <ToggleBtn
                      isLight={isLight}
                      active={showSocle}
                      onClick={() => setShowSocle(!showSocle)}
                      label={showSocle ? `Activo (${socleHeight ?? 10}cm)` : "Oculto"}
                    />
                  </div>
                </div>

                {showSocle && (
                  <div className={`flex flex-col gap-2 pt-2.5 border-t ${isLight ? 'border-slate-200/70' : 'border-white/10'}`}>
                    <label className={`text-[11px] uppercase tracking-wider font-semibold ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                      Altura de Zócalo / Patas
                    </label>
                    <div className="grid grid-cols-2 gap-1.5" onMouseLeave={() => setHoveredEngOptionKey(null)}>
                      {([
                        { h: 10 as const, title: '10 cm (100 mm)', sub: 'Estándar Moderno' },
                        { h: 15 as const, title: '15 cm (150 mm)', sub: 'Estándar Europeo' },
                      ]).map((opt) => {
                        const isActive = (socleHeight ?? 10) === opt.h;
                        const optKey = `socleH:${opt.h}`;
                        return (
                          <button
                            key={opt.h}
                            type="button"
                            onMouseEnter={() => setHoveredEngOptionKey(optKey)}
                            onClick={() => setSocleHeight(opt.h)}
                            className={`relative py-2 px-2 rounded-xl text-xs font-medium transition-colors cursor-pointer flex flex-col items-center justify-center gap-0.5 border overflow-hidden ${
                              isActive
                                ? isLight
                                  ? 'bg-orange-500/12 text-orange-700 border-orange-400/80 font-semibold'
                                  : 'bg-orange-500/20 text-orange-300 border-orange-500/60 font-semibold'
                                : isLight
                                  ? 'bg-white/60 text-slate-700 border-slate-200/75 hover:text-slate-950'
                                  : 'bg-white/[0.03] text-slate-300 border-white/10 hover:text-white'
                            }`}
                          >
                            {hoveredEngOptionKey === optKey && !isActive && (
                              <LiquidGlassPill layoutId="eng-socle-h-glass-pill" isLight={isLight} />
                            )}
                            <span className="relative z-10">{opt.title}</span>
                            <span className="relative z-10 text-[10px] font-normal opacity-75">{opt.sub}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {showSocle && (
                  <div className={`flex flex-col gap-2 pt-2.5 border-t ${isLight ? 'border-slate-200/70' : 'border-white/10'}`}>
                    <label className={`text-[11px] uppercase tracking-wider font-semibold ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                      Acabado de Zócalo & Conectores
                    </label>
                    <div className="grid grid-cols-2 gap-1.5" onMouseLeave={() => setHoveredEngOptionKey(null)}>
                      {([
                        { id: 'aluminum' as const, label: 'Gris Satinado', dot: 'bg-slate-300 border-slate-400' },
                        { id: 'black' as const, label: 'Negro Mate', dot: 'bg-zinc-900 border-zinc-700' },
                      ]).map((opt) => {
                        const isActive = socleFinish === opt.id;
                        const optKey = `socleF:${opt.id}`;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onMouseEnter={() => setHoveredEngOptionKey(optKey)}
                            onClick={() => setSocleFinish(opt.id)}
                            className={`relative py-2 px-2 rounded-xl text-xs font-medium transition-colors cursor-pointer flex items-center justify-center gap-2 border overflow-hidden ${
                              isActive
                                ? isLight
                                  ? 'bg-orange-500/12 text-orange-700 border-orange-400/80 font-semibold'
                                  : 'bg-orange-500/20 text-orange-300 border-orange-500/60 font-semibold'
                                : isLight
                                  ? 'bg-white/60 text-slate-700 border-slate-200/75 hover:text-slate-950'
                                  : 'bg-white/[0.03] text-slate-300 border-white/10 hover:text-white'
                            }`}
                          >
                            {hoveredEngOptionKey === optKey && !isActive && (
                              <LiquidGlassPill layoutId="eng-socle-f-glass-pill" isLight={isLight} />
                            )}
                            <span className={`relative z-10 w-3 h-3 rounded-full border shrink-0 ${opt.dot}`} />
                            <span className="relative z-10">{opt.label}</span>
                          </button>
                        );
                      })}
                    </div>
                    <p className={`text-[11px] leading-relaxed mt-0.5 ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                      Perfil continuo estándar de 3000mm (3m) con sello de agua inferior en acabado {socleFinish === 'black' ? 'Negro Mate' : 'Aluminio Satinado / Gris Claro'}. Los esquineros 90° y empalmes 180° se calibran automáticamente en el render y cotización.
                    </p>
                  </div>
                )}
              </div>
            </InspectorAccordion>

            {/* 2. Tiradores & Pomos de Mueble */}
            <InspectorAccordion
              id="handles"
              title="Tiradores & Pomos"
              icon={<ModuleMenuIcon kind="eng_handles" size={14} />}
              badge={
                golaSystem !== 'none'
                  ? 'Gola Activo'
                  : (HANDLE_CATALOG.find((h) => h.id === handleConfig?.model)?.name?.replace('Tirador ', '') || 'Sin Tirador')
              }
              isOpen={!!openAccordions.handles}
              onToggle={() => toggleAccordion('handles')}
              isLight={isLight}
              isHovered={hoveredRightAccordionId === 'handles'}
              onHoverStart={() => setHoveredRightAccordionId('handles')}
              hoverLayoutId="right-engineering-acc-glass-pill"
            >
              <HandlesSection isLight={isLight} />
            </InspectorAccordion>

            {/* 3. Tapacantos Industriales */}
            <InspectorAccordion
              id="tapacantos"
              title="Tapacantos Industriales"
              icon={<ModuleMenuIcon kind="eng_tapacantos" size={14} />}
              badge={`G:${globalState.edgeBandingThicknessCabinets} / F:${globalState.edgeBandingThicknessFronts} mm`}
              badgeTabular
              isOpen={!!openAccordions.tapacantos}
              onToggle={() => toggleAccordion('tapacantos')}
              isLight={isLight}
              isHovered={hoveredRightAccordionId === 'tapacantos'}
              onHoverStart={() => setHoveredRightAccordionId('tapacantos')}
              hoverLayoutId="right-engineering-acc-glass-pill"
            >
              <div className="flex flex-col gap-3">
                <div>
                  <label className={`text-[11px] uppercase tracking-wider font-semibold ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>Tapacanto Gabinetes (mm)</label>
                  <div className="grid grid-cols-4 gap-1.5 mt-1.5" onMouseLeave={() => setHoveredEngOptionKey(null)}>
                    {[0.5, 1.0, 1.5, 2.0].map((t) => {
                      const isActive = globalState.edgeBandingThicknessCabinets === t;
                      const optKey = `edgeCab:${t}`;
                      return (
                        <button 
                          key={t}
                          type="button"
                          onMouseEnter={() => setHoveredEngOptionKey(optKey)}
                          onClick={() => globalState.setEdgeBandingThicknessCabinets(t as any)}
                          className={`relative py-1.5 rounded-xl text-xs font-medium tabular-nums transition-colors cursor-pointer border overflow-hidden ${
                            isActive 
                              ? isLight
                                ? 'bg-orange-500/12 text-orange-700 border-orange-400/80 font-semibold'
                                : 'bg-orange-500/20 text-orange-300 border-orange-500/60 font-semibold'
                              : isLight
                                ? 'bg-white/60 text-slate-700 border-slate-200/75 hover:text-slate-950'
                                : 'bg-white/[0.03] text-slate-300 border-white/10 hover:text-white'
                          }`}
                        >
                          {hoveredEngOptionKey === optKey && !isActive && (
                            <LiquidGlassPill layoutId="eng-edge-cab-glass-pill" isLight={isLight} />
                          )}
                          <span className="relative z-10">{t.toFixed(1)}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
                
                <div>
                  <label className={`text-[11px] uppercase tracking-wider font-semibold ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>Tapacanto Frentes (mm)</label>
                  <div className="grid grid-cols-4 gap-1.5 mt-1.5" onMouseLeave={() => setHoveredEngOptionKey(null)}>
                    {[0.5, 1.0, 1.5, 2.0].map((t) => {
                      const isActive = globalState.edgeBandingThicknessFronts === t;
                      const optKey = `edgeFront:${t}`;
                      return (
                        <button 
                          key={t}
                          type="button"
                          onMouseEnter={() => setHoveredEngOptionKey(optKey)}
                          onClick={() => globalState.setEdgeBandingThicknessFronts(t as any)}
                          className={`relative py-1.5 rounded-xl text-xs font-medium tabular-nums transition-colors cursor-pointer border overflow-hidden ${
                            isActive 
                              ? isLight
                                ? 'bg-orange-500/12 text-orange-700 border-orange-400/80 font-semibold'
                                : 'bg-orange-500/20 text-orange-300 border-orange-500/60 font-semibold'
                              : isLight
                                ? 'bg-white/60 text-slate-700 border-slate-200/75 hover:text-slate-950'
                                : 'bg-white/[0.03] text-slate-300 border-white/10 hover:text-white'
                          }`}
                        >
                          {hoveredEngOptionKey === optKey && !isActive && (
                            <LiquidGlassPill layoutId="eng-edge-front-glass-pill" isLight={isLight} />
                          )}
                          <span className="relative z-10">{t.toFixed(1)}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </InspectorAccordion>

            {/* 4. Armado y Sujeción */}
            <InspectorAccordion
              id="assembly"
              title="Armado y Sujeción"
              icon={<ModuleMenuIcon kind="eng_assembly" size={14} />}
              badge={globalState.assemblyType === 'spax' ? 'Spax' : 'Minifix'}
              isOpen={!!openAccordions.assembly}
              onToggle={() => toggleAccordion('assembly')}
              isLight={isLight}
              isHovered={hoveredRightAccordionId === 'assembly'}
              onHoverStart={() => setHoveredRightAccordionId('assembly')}
              hoverLayoutId="right-engineering-acc-glass-pill"
            >
              <div className="flex flex-col gap-3">
                <div>
                  <label className={`text-[11px] uppercase tracking-wider font-semibold ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>Tipo de Ensamblaje Estructura</label>
                  <div className="grid grid-cols-2 gap-1.5 mt-1.5" onMouseLeave={() => setHoveredEngOptionKey(null)}>
                    {([
                      { id: 'spax' as const, label: 'Soberbio / Spax' },
                      { id: 'minifix' as const, label: 'Minifix' },
                    ]).map((opt) => {
                      const isActive = globalState.assemblyType === opt.id;
                      const optKey = `asm:${opt.id}`;
                      return (
                        <button 
                          key={opt.id}
                          type="button"
                          onMouseEnter={() => setHoveredEngOptionKey(optKey)}
                          onClick={() => globalState.setAssemblyType(opt.id)}
                          className={`relative py-1.5 rounded-xl text-xs font-medium transition-colors cursor-pointer border overflow-hidden ${
                            isActive 
                              ? isLight
                                ? 'bg-orange-500/12 text-orange-700 border-orange-400/80 font-semibold'
                                : 'bg-orange-500/20 text-orange-300 border-orange-500/60 font-semibold'
                              : isLight
                                ? 'bg-white/60 text-slate-700 border-slate-200/75 hover:text-slate-950'
                                : 'bg-white/[0.03] text-slate-300 border-white/10 hover:text-white'
                          }`}
                        >
                          {hoveredEngOptionKey === optKey && !isActive && (
                            <LiquidGlassPill layoutId="eng-asm-glass-pill" isLight={isLight} />
                          )}
                          <span className="relative z-10">{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className={`text-[11px] uppercase tracking-wider font-semibold ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>Herrajes de Cajón</label>
                  <div className="grid grid-cols-2 gap-1.5 mt-1.5" onMouseLeave={() => setHoveredEngOptionKey(null)}>
                    {([
                      { id: 'Provelcar' as const, label: 'Provelcar' },
                      { id: 'Hafele' as const, label: 'Häfele' },
                    ]).map((opt) => {
                      const isActive = globalState.drawerHardware === opt.id;
                      const optKey = `hw:${opt.id}`;
                      return (
                        <button 
                          key={opt.id}
                          type="button"
                          onMouseEnter={() => setHoveredEngOptionKey(optKey)}
                          onClick={() => globalState.setDrawerHardware(opt.id)}
                          className={`relative py-1.5 rounded-xl text-xs font-medium transition-colors cursor-pointer border overflow-hidden ${
                            isActive 
                              ? isLight
                                ? 'bg-orange-500/12 text-orange-700 border-orange-400/80 font-semibold'
                                : 'bg-orange-500/20 text-orange-300 border-orange-500/60 font-semibold'
                              : isLight
                                ? 'bg-white/60 text-slate-700 border-slate-200/75 hover:text-slate-950'
                                : 'bg-white/[0.03] text-slate-300 border-white/10 hover:text-white'
                          }`}
                        >
                          {hoveredEngOptionKey === optKey && !isActive && (
                            <LiquidGlassPill layoutId="eng-hw-glass-pill" isLight={isLight} />
                          )}
                          <span className="relative z-10">{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
                
                <div>
                  <label className={`text-[11px] uppercase tracking-wider font-semibold ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>Armado de Cajón</label>
                  <div className="grid grid-cols-2 gap-1.5 mt-1.5" onMouseLeave={() => setHoveredEngOptionKey(null)}>
                    {([
                      { id: 'spax' as const, label: 'Soberbio / Spax' },
                      { id: 'minifix' as const, label: 'Minifix' },
                    ]).map((opt) => {
                      const isActive = globalState.drawerAssemblyType === opt.id;
                      const optKey = `dasm:${opt.id}`;
                      return (
                        <button 
                          key={opt.id}
                          type="button"
                          onMouseEnter={() => setHoveredEngOptionKey(optKey)}
                          onClick={() => globalState.setDrawerAssemblyType(opt.id)}
                          className={`relative py-1.5 rounded-xl text-xs font-medium transition-colors cursor-pointer border overflow-hidden ${
                            isActive 
                              ? isLight
                                ? 'bg-orange-500/12 text-orange-700 border-orange-400/80 font-semibold'
                                : 'bg-orange-500/20 text-orange-300 border-orange-500/60 font-semibold'
                              : isLight
                                ? 'bg-white/60 text-slate-700 border-slate-200/75 hover:text-slate-950'
                                : 'bg-white/[0.03] text-slate-300 border-white/10 hover:text-white'
                          }`}
                        >
                          {hoveredEngOptionKey === optKey && !isActive && (
                            <LiquidGlassPill layoutId="eng-dasm-glass-pill" isLight={isLight} />
                          )}
                          <span className="relative z-10">{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </InspectorAccordion>
          </div>
        )}

        {rightTab === 'mep' && (
          <div className="h-full">
            <KitchenMepPanel isLight={isLight} />
          </div>
        )}
      </div>

      {/* Footer de Exportación solo en Móvil (en Desktop vive en el Dock inferior sin duplicación) */}
      <footer
        className={`lg:hidden p-3 border-t shrink-0 backdrop-blur-md transition-colors ${
          isLight ? 'border-slate-200 bg-white/95' : 'border-white/10 bg-zinc-900/95'
        }`}
        data-purpose="footer-action-bar"
      >
        <div className="flex items-center gap-2">
          {canAccessIndustrialOutputs ? (
            <button 
              onClick={() => globalState.setIsPrinting(true)} 
              className="flex-1 flex items-center justify-center gap-2 py-2.5 px-4 bg-orange-500 hover:bg-orange-600 text-white text-xs font-semibold rounded-xl shadow-sm shadow-orange-500/25 active:scale-[0.99] transition duration-150 cursor-pointer"
              title="Abrir planos interactivos 2D/A3, despiece de corte, cotizaciones, etiquetas QR y archivos DXF para CNC"
            >
              <ModuleMenuIcon kind="dock_blueprints" size={16} className="text-white" />
              <span>Planos y Despiece</span>
            </button>
          ) : (
            <button 
              onClick={handleDirectCommercialPdfDownload} 
              className="flex-1 flex items-center justify-center gap-2 py-2.5 px-4 bg-orange-500 hover:bg-orange-600 text-white text-xs font-semibold rounded-xl shadow-sm shadow-orange-500/25 active:scale-[0.99] transition duration-150 cursor-pointer"
              title="Descargar Cotización y Ficha Comercial en PDF con Renders 3D y Precios"
            >
              <Download size={16} strokeWidth={1.75} className="text-white" />
              <span>Descargar Cotización PDF</span>
            </button>
          )}
          <button
            onClick={() => setRoomPlannerOpen(true)}
            className={`p-2.5 border font-semibold text-xs rounded-xl flex items-center justify-center cursor-pointer shrink-0 ${
              isLight ? 'bg-white border-slate-200 text-slate-700' : 'bg-white/5 border-white/10 text-slate-200'
            }`}
            title="Área de Cocina y Muros"
          >
            <ModuleMenuIcon kind="dock_room_area" size={16} />
          </button>
        </div>
      </footer>
      </div>

    </motion.aside>
   </main>

   {/* Modal Guardar Proyecto */}
   {isSaveModalOpen && (() => {
     const saveQuote = calculateKitchenDualQuote();
     return (
       <SaveProjectModal
         isOpen={isSaveModalOpen}
         isLight={isLight}
         onClose={() => {
           setIsSaveModalOpen(false);
           setSaveModalReason('manual');
         }}
         projectType="kitchen"
         defaultName="Proyecto Cocina Arquify"
         estimatedCost={saveQuote.totalB2BBrutoClp || 1800000}
         projectData={buildKitchenProjectData(saveQuote)}
         contextNotice={
           saveModalReason === 'render_required'
             ? {
                 variant: 'render',
                 title: 'Guarda tu proyecto antes de crear un Render AI',
                 message: 'Al guardar primero tu proyecto, todos los renders que generes se guardarán ordenadamente dentro de su carpeta.',
               }
             : saveModalReason === 'unsaved_reminder'
               ? {
                   variant: 'reminder',
                   title: 'Recomendación: guarda tu proyecto',
                   message: 'Llevas 2 minutos diseñando sin guardar. Te recomendamos guardar tu avance ahora para proteger tu trabajo y organizar tus renders.',
                 }
               : null
         }
         onContinueToRender={
           saveModalReason === 'render_required'
             ? () => {
                 setIsSaveModalOpen(false);
                 setSaveModalReason('manual');
                 setIsNanoBananaModalOpen(true);
               }
             : undefined
         }
         onSaved={(id) => {
           console.log('Proyecto de cocina guardado con ID:', id);
         }}
       />
     );
   })()}

   {/* Modal Cubiertas Qstone */}
   <CountertopConfigModal
     isOpen={isCountertopModalOpen}
     onClose={() => setIsCountertopModalOpen(false)}
     isLight={isLight}
   />

   {/* Modal Popup Alerta Incompatibilidad Riel Gola vs Regrueso */}
   <GolaRegruesoIncompatibilityModal isLight={isLight} />

   {/* Modal Popup Requisito Placa Trasera de Tope para Cubierta Auxiliar en L en Isla */}
   <AuxCountertopIslandFlushModal
     isLight={isLight}
     onAfterConfirmInsert={() => {
       setIsRightSidebarCollapsed(false);
       setRightTab('module');
     }}
   />

   {/* Editor de Cotización y Modalidad de Compra (Dock Inferior) */}
   <QuoteServiceEditorPopover
     isOpen={isQuoteEditorOpen}
     onClose={() => setIsQuoteEditorOpen(false)}
     isLight={isLight}
     isFreeUser={isFreeUser}
     canAccessIndustrialOutputs={canAccessIndustrialOutputs}
     onDownloadCommercialPdf={handleDirectCommercialPdfDownload}
     onOpenB2BModal={() => setIsB2BQuoteOpen(true)}
   />

   {/* Modal Cotización Comercial Dual B2B (Fábrica vs Cliente PVP) */}
   <KitchenB2BQuoteModal
     isOpen={isB2BQuoteOpen}
     onClose={() => setIsB2BQuoteOpen(false)}
   />

   {/* Modal Exportación Modelo 3D & OpenBIM (.OBJ, .IFC, .DXF 3D, .ZIP) */}
   <ExportBimModal
     isOpen={isBimModalOpen}
     onClose={() => setIsBimModalOpen(false)}
     isLight={isLight}
   />

   {/* Modal Realidad Aumentada (QR + GLB escala 1:1) */}
   <KitchenArQrModal
     isOpen={isArModalOpen}
     onClose={() => setIsArModalOpen(false)}
     isLight={isLight}
   />

   {/* Modal Renders Fotográficos NanoBanana AI */}
   <NanoBananaRenderModal
     isOpen={isNanoBananaModalOpen}
     onClose={() => setIsNanoBananaModalOpen(false)}
     isLight={isLight}
     projectId={isCurrentProjectSaved && activeProjectId ? activeProjectId : undefined}
   />

   {/* Panel Flotante de Chat Diseñador de Cocinas IA (Exclusivo Usuarios de Pago) */}
   <KitchenAiChatPanel
     key={aiChatResetKey}
     isOpen={isAiChatOpen}
     onClose={() => setIsAiChatOpen(false)}
     isLight={isLight}
     uiContext={aiUiContext}
     onExecuteUiActions={handleAiUiActions}
   />

    {/* Modal Renders Fotorrealistas de Estudio Three.js (Sin IA) */}
   <StudioRenderModal
     isOpen={isStudioRenderModalOpen}
     onClose={() => setIsStudioRenderModalOpen(false)}
     isLight={isLight}
   />

   {/* Modal Backoffice & Modo Cliente */}
   <AdminBackofficeModal
     isOpen={isBackofficeOpen}
     onClose={() => {
       setIsBackofficeOpen(false);
       setBackofficeInitialTab(undefined);
     }}
     onNavigateToModule={() => setIsBackofficeOpen(false)}
     initialTab={backofficeInitialTab}
   />
   <ModuleHoverPreviewPopup
     preview={!isLeftSidebarCollapsed && leftTab === 'modules' ? hoveredModulePreview : null}
     isLight={isLight}
   />
    </div>
   </StudioRenderProvider>
  );
}

const ToolListHoverContext = React.createContext<{
  hoveredKey: string | null;
  setHoveredKey: (key: string | null) => void;
  layoutId: string;
} | null>(null);

function ToolButton({
  active,
  onClick,
  icon,
  label,
  isLight,
  previewToolId,
  onHoverPreview,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
  isLight?: boolean;
  previewToolId?: string;
  onHoverPreview?: (preview: HoveredModulePreview | null) => void;
}) {
  const hoverCtx = React.useContext(ToolListHoverContext);
  const itemKey = previewToolId || label;
  const isGlassHovered = Boolean(hoverCtx && hoverCtx.hoveredKey === itemKey);

  return (
    <button
      onClick={() => {
        onHoverPreview?.(null);
        onClick();
      }}
      onMouseEnter={(e) => {
        hoverCtx?.setHoveredKey(itemKey);
        if (!previewToolId || !onHoverPreview) return;
        const rect = e.currentTarget.getBoundingClientRect();
        onHoverPreview({
          toolId: previewToolId,
          anchorRight: rect.right,
          anchorCenterY: rect.top + rect.height / 2,
        });
      }}
      onMouseLeave={() => {
        if (previewToolId && onHoverPreview) {
          onHoverPreview(null);
        }
      }}
      className={`relative flex items-center gap-2 2xl:gap-2.5 px-2 2xl:px-2.5 py-1.5 2xl:py-2 rounded-xl text-[11px] 2xl:text-xs transition-colors border cursor-pointer overflow-hidden ${
        active
          ? isLight
            ? 'bg-orange-500/12 border-orange-400/80 text-orange-700 font-semibold'
            : 'bg-orange-500/18 border-orange-500/70 text-orange-300 font-semibold'
          : isLight
            ? 'bg-white/60 border-slate-200/70 text-slate-700 font-medium hover:text-slate-950 hover:border-slate-300/80'
            : 'bg-white/[0.03] border-white/10 text-slate-300 hover:text-white hover:border-white/20 font-normal'
      }`}
    >
      {isGlassHovered && hoverCtx && (
        <motion.span
          layoutId={hoverCtx.layoutId}
          transition={{ type: 'spring', stiffness: 460, damping: 32, mass: 0.7 }}
          className={`pointer-events-none absolute inset-0 rounded-xl border ${
            isLight
              ? 'bg-white/90 border-white shadow-[0_4px_14px_rgba(15,23,42,0.08),inset_0_1px_1px_rgba(255,255,255,0.95)]'
              : 'bg-white/[0.12] border-white/20 shadow-[0_4px_16px_rgba(0,0,0,0.28),inset_0_1px_1px_rgba(255,255,255,0.2)]'
          }`}
        />
      )}
      <span className={`relative z-10 shrink-0 ${active ? 'text-orange-500' : isGlassHovered ? (isLight ? 'text-orange-500' : 'text-orange-400') : 'text-slate-400'}`}>{icon}</span>
      <span className="relative z-10 text-left leading-tight truncate">{label}</span>
    </button>
  );
}

interface ModuleCategoryAccordionProps {
  id: string;
  title: string;
  count: number;
  icon: React.ReactNode;
  isOpen: boolean;
  onToggle: () => void;
  hasActiveTool: boolean;
  isLight: boolean;
  children: React.ReactNode;
  isHovered?: boolean;
  onHoverStart?: () => void;
  hoverLayoutId?: string;
}

function ModuleCategoryAccordion({
  id,
  title,
  count,
  icon,
  isOpen,
  onToggle,
  hasActiveTool,
  isLight,
  children,
  isHovered,
  onHoverStart,
  hoverLayoutId,
}: ModuleCategoryAccordionProps) {
  const [hoveredToolKey, setHoveredToolKey] = React.useState<string | null>(null);

  return (
    <div className={`relative rounded-2xl border transition-all overflow-hidden ${
      hasActiveTool
        ? isLight
          ? 'border-orange-400/85 bg-orange-500/[0.06] shadow-xs'
          : 'border-orange-500/60 bg-orange-500/12'
        : isOpen
          ? isLight
            ? 'border-orange-300/75 bg-white/85 shadow-xs'
            : 'border-orange-500/45 bg-white/[0.06]'
          : isLight
            ? 'border-slate-200/75 bg-white/65 hover:border-slate-300/90'
            : 'border-white/10 bg-white/[0.04] hover:border-white/20'
    }`}>
      {(isOpen || hasActiveTool) && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute left-0 top-0 bottom-0 w-[3px] bg-orange-500 z-20"
        />
      )}
      <button
        type="button"
        onClick={onToggle}
        onMouseEnter={onHoverStart}
        className={`relative w-full flex items-center justify-between px-2.5 2xl:px-3 py-1.5 xl:py-2 2xl:py-2.5 text-[11px] 2xl:text-xs font-medium cursor-pointer select-none transition-colors ${
          hasActiveTool
            ? isLight
              ? 'text-orange-700 font-semibold'
              : 'text-orange-300 font-semibold'
            : isOpen
              ? isLight
                ? 'text-slate-900 font-semibold'
                : 'text-white font-semibold'
              : isLight
                ? 'text-slate-700 hover:text-slate-950'
                : 'text-slate-200 hover:text-white'
        }`}
      >
        {isHovered && hoverLayoutId && (
          <motion.span
            layoutId={hoverLayoutId}
            transition={{ type: 'spring', stiffness: 430, damping: 30, mass: 0.75 }}
            className={`pointer-events-none absolute inset-0.5 rounded-xl border ${
              isLight
                ? 'bg-white/90 border-white shadow-[0_4px_14px_rgba(15,23,42,0.08),inset_0_1px_1px_rgba(255,255,255,0.95)]'
                : 'bg-white/[0.11] border-white/20 shadow-[0_6px_18px_rgba(0,0,0,0.32),inset_0_1px_1px_rgba(255,255,255,0.18)]'
            }`}
          />
        )}
        <div className="relative z-10 flex items-center gap-2.5 min-w-0 pr-1">
          <span className={`shrink-0 transition-colors ${hasActiveTool || isOpen || isHovered ? 'text-orange-500' : 'text-slate-400'}`}>
            {icon}
          </span>
          <span className="truncate">{title}</span>
        </div>
        <div className="relative z-10 flex items-center gap-1.5 shrink-0">
          <span className={`min-w-[22px] h-[22px] px-1.5 inline-flex items-center justify-center rounded-full text-[11px] font-medium tabular-nums ${
            hasActiveTool
              ? isLight ? 'bg-orange-500/15 text-orange-700' : 'bg-orange-500/25 text-orange-300'
              : isOpen
                ? isLight ? 'bg-orange-500/12 text-orange-700' : 'bg-orange-500/20 text-orange-300'
                : isLight ? 'bg-slate-200/70 text-slate-600' : 'bg-white/10 text-slate-300'
          }`}>
            {count}
          </span>
        </div>
      </button>

      <AnimatePresence initial={false}>
        {isOpen && (
          <motion.div
            key={`${id}-body`}
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            className="overflow-hidden"
          >
            <ToolListHoverContext.Provider
              value={{
                hoveredKey: hoveredToolKey,
                setHoveredKey: setHoveredToolKey,
                layoutId: `left-tool-glass-pill-${id}`,
              }}
            >
              <div
                onMouseLeave={() => setHoveredToolKey(null)}
                className={`p-2 flex flex-col gap-1.5 border-t ${
                  isLight ? 'border-orange-100/80 bg-slate-50/55' : 'border-orange-500/15 bg-black/20'
                }`}
              >
                {children}
              </div>
            </ToolListHoverContext.Provider>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

interface InspectorAccordionProps {
  id: string;
  title: string;
  icon: React.ReactNode;
  badge: string;
  badgeActive?: boolean;
  badgeTabular?: boolean;
  isOpen: boolean;
  onToggle: () => void;
  isLight: boolean;
  isHovered?: boolean;
  onHoverStart?: () => void;
  hoverLayoutId?: string;
  bodyPaddingClass?: string;
  children: React.ReactNode;
}

function InspectorAccordion({
  id,
  title,
  icon,
  badge,
  badgeActive = false,
  badgeTabular = false,
  isOpen,
  onToggle,
  isLight,
  isHovered,
  onHoverStart,
  hoverLayoutId,
  bodyPaddingClass = 'p-3',
  children,
}: InspectorAccordionProps) {
  return (
    <div
      className={`relative rounded-2xl border transition-all overflow-hidden ${
        isOpen
          ? isLight
            ? 'border-orange-300/75 bg-white/85 shadow-xs'
            : 'border-orange-500/45 bg-white/[0.06]'
          : isLight
            ? 'border-slate-200/75 bg-white/65 hover:border-slate-300/90'
            : 'border-white/10 bg-white/[0.04] hover:border-white/20'
      }`}
    >
      {isOpen && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute left-0 top-0 bottom-0 w-[3px] bg-orange-500 z-20"
        />
      )}
      <button
        type="button"
        onClick={onToggle}
        onMouseEnter={onHoverStart}
        aria-expanded={isOpen}
        className={`relative w-full flex items-center justify-between px-3 py-2.5 text-left transition-colors cursor-pointer select-none ${
          isOpen
            ? isLight
              ? 'text-slate-900 font-semibold'
              : 'text-white font-semibold'
            : isLight
              ? 'text-slate-700 hover:text-slate-950'
              : 'text-slate-200 hover:text-white'
        }`}
      >
        {isHovered && hoverLayoutId && (
          <motion.span
            layoutId={hoverLayoutId}
            transition={{ type: 'spring', stiffness: 430, damping: 30, mass: 0.75 }}
            className={`pointer-events-none absolute inset-0.5 rounded-xl border ${
              isLight
                ? 'bg-white/90 border-white shadow-[0_4px_14px_rgba(15,23,42,0.08),inset_0_1px_1px_rgba(255,255,255,0.95)]'
                : 'bg-white/[0.11] border-white/20 shadow-[0_6px_18px_rgba(0,0,0,0.32),inset_0_1px_1px_rgba(255,255,255,0.18)]'
            }`}
          />
        )}
        <div className="relative z-10 flex items-center gap-2.5 min-w-0">
          <span className={`shrink-0 transition-colors ${isOpen || isHovered ? 'text-orange-500' : 'text-slate-400'}`}>
            {icon}
          </span>
          <span className="text-xs font-medium truncate">{title}</span>
        </div>
        <div className="relative z-10 flex items-center gap-1.5 shrink-0 ml-2">
          <span
            className={`text-[10px] font-semibold px-2 py-0.5 rounded-md ${
              badgeTabular ? 'tabular-nums' : 'uppercase tracking-wide'
            } ${
              badgeActive
                ? isLight
                  ? 'bg-orange-500/12 text-orange-700'
                  : 'bg-orange-500/20 text-orange-300'
                : isLight
                  ? 'bg-slate-200/70 text-slate-600'
                  : 'bg-white/10 text-slate-300'
            }`}
          >
            {badge}
          </span>
          {isOpen ? (
            <ChevronDown size={14} strokeWidth={1.75} className="text-orange-500" />
          ) : (
            <ChevronRight size={14} strokeWidth={1.75} className={isHovered ? 'text-orange-500' : 'text-slate-400'} />
          )}
        </div>
      </button>

      <AnimatePresence initial={false}>
        {isOpen && (
          <motion.div
            key={`${id}-inspector-body`}
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            className="overflow-hidden"
          >
            <div
              className={`${bodyPaddingClass} border-t ${
                isLight ? 'border-orange-100/80 bg-slate-50/55' : 'border-orange-500/15 bg-black/20'
              }`}
            >
              {children}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

type ModuleMenuIconKind =
  | 'cat_bases'
  | 'cat_torres'
  | 'cat_murales'
  | 'cat_isla'
  | 'cat_cubierta_aux'
  | 'cat_arch'
  | 'cat_closets'
  | 'base_1_door'
  | 'base_1_door_1_drawer'
  | 'base_2_doors'
  | 'base_sink_2_doors'
  | 'base_cooktop_3_drawers'
  | 'base_4_drawers'
  | 'base_3_drawers_veggie'
  | 'base_2_pot_drawers'
  | 'base_2_drawers_1_pot'
  | 'base_spice_rack'
  | 'base_wine_rack'
  | 'base_corner_blind'
  | 'base_corner_l'
  | 'base_peninsula_connector'
  | 'tall_1_door'
  | 'tall_split_2_doors'
  | 'tall_oven_micro'
  | 'tall_oven_vent'
  | 'tall_inner_drawers'
  | 'tall_microwave_niche'
  | 'tall_open'
  | 'tall_terminal_shelves'
  | 'tall_wine_rack'
  | 'tall_2_doors'
  | 'wall_1_door'
  | 'wall_2_doors'
  | 'wall_lift_up'
  | 'wall_lift_up_double'
  | 'wall_microwave_niche'
  | 'wall_open'
  | 'wall_corner_blind'
  | 'wall_wine_rack'
  | 'wall_hood_new_flow'
  | 'wall_door_shelf'
  | 'wall_over_fridge'
  | 'island_2_pot_drawers'
  | 'island_4_drawers'
  | 'island_2_drawers_1_pot'
  | 'island_1_door'
  | 'island_2_doors'
  | 'island_sink_2_doors'
  | 'island_cooktop_3_drawers'
  | 'island_wine_rack'
  | 'aux_straight'
  | 'aux_l_shape'
  | 'arch_door'
  | 'arch_window'
  | 'arch_pillar'
  | 'deco_hood'
  | 'closet_hanger'
  | 'closet_mixed'
  | 'closet_shelves'
  | 'closet_drawers'
  | 'closet_2_doors'
  | 'closet_walkin'
  | 'closet_inner_drawers'
  | 'dock_draw_wall'
  | 'dock_room_area'
  | 'dock_countertop'
  | 'dock_dimensions'
  | 'dock_xray'
  | 'dock_blueprints'
  | 'eng_gola'
  | 'eng_socle'
  | 'eng_handles'
  | 'eng_tapacantos'
  | 'eng_assembly'
  | 'tab_mep';

function ModuleMenuIcon({ kind, size = 14, className }: { kind: ModuleMenuIconKind; size?: number; className?: string }) {
  const common = {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.75,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    className,
    'aria-hidden': true,
  };

  switch (kind) {
    /* ── Cabeceras de Categorías ── */
    case 'cat_bases':
      return (
        <svg {...common}>
          <path d="M2.5 5.5H21.5" />
          <rect x="4" y="5.5" width="16" height="12.5" rx="1" />
          <path d="M12 5.5V18" />
          <path d="M6 18V20.5H18V18" />
        </svg>
      );
    case 'cat_torres':
      return (
        <svg {...common}>
          <rect x="6" y="2.5" width="12" height="19" rx="1.5" />
          <path d="M6 12.5H18" />
          <path d="M15 7.5V9.5" />
          <path d="M15 15.5V17.5" />
        </svg>
      );
    case 'cat_murales':
      return (
        <svg {...common}>
          <rect x="3.5" y="4" width="17" height="11" rx="1.5" />
          <path d="M12 4V15" />
          <path d="M3 19.5H21" strokeDasharray="2.5 2.5" />
        </svg>
      );
    case 'cat_isla':
      return (
        <svg {...common}>
          <path d="M2 6.5H22" />
          <rect x="5" y="6.5" width="14" height="12" rx="1" />
          <path d="M5 12.5H19" />
          <path d="M7 18.5V20.5M17 18.5V20.5" />
        </svg>
      );
    case 'cat_cubierta_aux':
      return (
        <svg {...common}>
          <rect x="3" y="6" width="18" height="3.5" rx="1" />
          <path d="M5.5 9.5V19" />
          <path d="M18.5 9.5V19" />
        </svg>
      );
    case 'cat_arch':
      return (
        <svg {...common}>
          <path d="M4 20V4H19V8H8V20H4Z" />
          <rect x="13" y="13" width="6" height="6" rx="1" />
        </svg>
      );
    case 'cat_closets':
      return (
        <svg {...common}>
          <rect x="4" y="3" width="16" height="18" rx="1.5" />
          <path d="M4 8.5H20" />
          <path d="M12 8.5V10.5" />
          <path d="M8.5 15L12 11.5L15.5 15H8.5Z" />
        </svg>
      );

    /* ── 1. Bases ── */
    case 'base_1_door':
      return (
        <svg {...common}>
          <rect x="4.5" y="4" width="15" height="15" rx="1.5" />
          <path d="M16 9.5V13.5" />
          <path d="M7 19V21M17 19V21" />
        </svg>
      );
    case 'base_1_door_1_drawer':
      return (
        <svg {...common}>
          <rect x="4.5" y="4" width="15" height="15" rx="1.5" />
          <path d="M4.5 9H19.5" />
          <path d="M10.5 6.5H13.5" />
          <path d="M16 12V15.5" />
          <path d="M7 19V21M17 19V21" />
        </svg>
      );
    case 'base_2_doors':
      return (
        <svg {...common}>
          <rect x="4" y="4" width="16" height="15" rx="1.5" />
          <path d="M12 4V19" />
          <path d="M9.5 10V13M14.5 10V13" />
          <path d="M6.5 19V21M17.5 19V21" />
        </svg>
      );
    case 'base_sink_2_doors':
      return (
        <svg {...common}>
          <path d="M12 8.5V4.8A2 2 0 0 1 16 4.8V5.8" />
          <rect x="4" y="8.5" width="16" height="11" rx="1.5" />
          <path d="M12 8.5V19.5" />
          <path d="M6.5 19.5V21M17.5 19.5V21" />
        </svg>
      );
    case 'base_cooktop_3_drawers':
      return (
        <svg {...common}>
          <path d="M7.5 4.5H10.5M13.5 4.5H16.5" />
          <rect x="4" y="7.5" width="16" height="13" rx="1.5" />
          <path d="M4 11.7H20M4 16H20" />
        </svg>
      );
    case 'base_4_drawers':
      return (
        <svg {...common}>
          <rect x="4" y="3.5" width="16" height="16.5" rx="1.5" />
          <path d="M4 7.6H20M4 11.75H20M4 15.9H20" />
        </svg>
      );
    case 'base_3_drawers_veggie':
      return (
        <svg {...common}>
          <rect x="4" y="3.5" width="16" height="16.5" rx="1.5" />
          <path d="M4 9H20M4 14.5H20" />
          <path d="M8.5 6.25H10.5M13.5 6.25H15.5M8.5 11.75H10.5M13.5 11.75H15.5M8.5 17.25H10.5M13.5 17.25H15.5" />
        </svg>
      );
    case 'base_2_pot_drawers':
      return (
        <svg {...common}>
          <rect x="4" y="4" width="16" height="15.5" rx="1.5" />
          <path d="M4 11.75H20" />
          <path d="M9.5 7.8H14.5M9.5 15.7H14.5" />
          <path d="M6.5 19.5V21M17.5 19.5V21" />
        </svg>
      );
    case 'base_2_drawers_1_pot':
      return (
        <svg {...common}>
          <rect x="4" y="3.5" width="16" height="16.5" rx="1.5" />
          <path d="M4 7.8H20M4 12.1H20" />
          <path d="M9.5 16H14.5" />
        </svg>
      );
    case 'base_spice_rack':
      return (
        <svg {...common}>
          <rect x="7.5" y="3.5" width="9" height="16.5" rx="1.5" />
          <path d="M7.5 9.5H16.5M7.5 15H16.5" />
          <path d="M10.8 6.5V9.5M13.4 7.5V9.5M10.8 12.2V15" />
        </svg>
      );
    case 'base_wine_rack':
      return (
        <svg {...common}>
          <rect x="4.5" y="4" width="15" height="15.5" rx="1.5" />
          <path d="M4.5 4L19.5 19.5M19.5 4L4.5 19.5" />
          <path d="M6.5 19.5V21M17.5 19.5V21" />
        </svg>
      );
    case 'base_corner_blind':
      return (
        <svg {...common}>
          <rect x="3.5" y="4.5" width="17" height="14.5" rx="1.5" />
          <path d="M11.5 4.5V19" />
          <path d="M3.5 11.5L11.5 4.5M3.5 18.5L11.5 11.5" />
          <path d="M15 10.5V13.5" />
        </svg>
      );
    case 'base_corner_l':
      return (
        <svg {...common}>
          <path d="M4 4H20V11.5H11.5V20H4V4Z" />
          <path d="M4 4L11.5 11.5" />
        </svg>
      );
    case 'base_peninsula_connector':
      return (
        <svg {...common}>
          <path d="M3 4H21V10H15V20H9V10H3V4Z" />
        </svg>
      );

    /* ── 2. Torres & Despensas ── */
    case 'tall_1_door':
      return (
        <svg {...common}>
          <rect x="6" y="2.5" width="12" height="19" rx="1.5" />
          <path d="M15 10V14" />
        </svg>
      );
    case 'tall_split_2_doors':
      return (
        <svg {...common}>
          <rect x="6" y="2.5" width="12" height="19" rx="1.5" />
          <path d="M6 13.5H18" />
          <path d="M15 8V10.8M15 16V18.5" />
        </svg>
      );
    case 'tall_oven_micro':
      return (
        <svg {...common}>
          <rect x="5.5" y="2.5" width="13" height="19" rx="1.5" />
          <path d="M5.5 6.5H18.5" />
          <rect x="8" y="8.5" width="8" height="2.8" rx="0.5" />
          <rect x="8" y="13.5" width="8" height="4.5" rx="0.5" />
        </svg>
      );
    case 'tall_oven_vent':
      return (
        <svg {...common}>
          <rect x="5.5" y="2.5" width="13" height="19" rx="1.5" />
          <path d="M8.5 5.5H15.5" />
          <rect x="8" y="8.5" width="8" height="5.5" rx="0.6" />
          <path d="M8.5 16.8H15.5M8.5 19H15.5" />
        </svg>
      );
    case 'tall_inner_drawers':
      return (
        <svg {...common}>
          <rect x="5.5" y="2.5" width="13" height="19" rx="1.5" />
          <path d="M5.5 8H18.5" />
          <path d="M8.2 11.5H15.8M8.2 15H15.8M8.2 18.5H15.8" />
        </svg>
      );
    case 'tall_microwave_niche':
      return (
        <svg {...common}>
          <rect x="5.5" y="2.5" width="13" height="19" rx="1.5" />
          <path d="M5.5 8.5H18.5M5.5 15.5H18.5" />
          <rect x="8.5" y="11" width="7" height="4.5" rx="0.5" />
        </svg>
      );
    case 'tall_open':
      return (
        <svg {...common}>
          <rect x="6" y="2.5" width="12" height="19" rx="1.5" />
          <path d="M6 7.2H18M6 12H18M6 16.8H18" />
        </svg>
      );
    case 'tall_terminal_shelves':
      return (
        <svg {...common}>
          <path d="M6 3V21" />
          <path d="M6 3.5H15.5A2.5 2.5 0 0 1 18 6" />
          <path d="M6 8.5H18M6 13.5H18M6 18.5H18" />
          <path d="M6 21H15.5A2.5 2.5 0 0 0 18 18.5" />
        </svg>
      );
    case 'tall_wine_rack':
      return (
        <svg {...common}>
          <rect x="6.5" y="2.5" width="11" height="19" rx="1.5" />
          <path d="M6.5 12H17.5" />
          <path d="M6.5 2.5L17.5 12M17.5 2.5L6.5 12" />
          <path d="M6.5 12L17.5 21.5M17.5 12L6.5 21.5" />
        </svg>
      );
    case 'tall_2_doors':
      return (
        <svg {...common}>
          <rect x="4.5" y="2.5" width="15" height="19" rx="1.5" />
          <path d="M12 2.5V21.5" />
          <path d="M9.5 10V14M14.5 10V14" />
        </svg>
      );

    /* ── 3. Murales & Aéreos ── */
    case 'wall_1_door':
      return (
        <svg {...common}>
          <rect x="5" y="4.5" width="14" height="13" rx="1.5" />
          <path d="M15.5 10V13.5" />
        </svg>
      );
    case 'wall_2_doors':
      return (
        <svg {...common}>
          <rect x="3.5" y="4.5" width="17" height="12.5" rx="1.5" />
          <path d="M12 4.5V17" />
          <path d="M9.5 10.5V13.5M14.5 10.5V13.5" />
        </svg>
      );
    case 'wall_lift_up':
      return (
        <svg {...common}>
          <rect x="3.5" y="5" width="17" height="11.5" rx="1.5" />
          <path d="M12 13.5V8" />
          <path d="M9.5 10.5L12 8L14.5 10.5" />
        </svg>
      );
    case 'wall_lift_up_double':
      return (
        <svg {...common}>
          <rect x="3.5" y="4.5" width="17" height="13" rx="1.5" />
          <path d="M3.5 11H20.5" />
          <path d="M9.5 8.8L12 6.5L14.5 8.8" />
          <path d="M9.5 15.2L12 13L14.5 15.2" />
        </svg>
      );
    case 'wall_microwave_niche':
      return (
        <svg {...common}>
          <rect x="4" y="4" width="16" height="15" rx="1.5" />
          <path d="M4 10.5H20" />
          <path d="M10 7.2H14" />
          <rect x="7" y="13" width="10" height="4" rx="0.5" />
        </svg>
      );
    case 'wall_open':
      return (
        <svg {...common}>
          <rect x="4" y="4.5" width="16" height="13.5" rx="1.5" />
          <path d="M4 9H20M4 13.5H20" />
        </svg>
      );
    case 'wall_corner_blind':
      return (
        <svg {...common}>
          <rect x="3.5" y="4.5" width="17" height="12.5" rx="1.5" />
          <path d="M11.5 4.5V17" />
          <path d="M3.5 11L11.5 4.5M3.5 16.5L11.5 10.5" />
          <path d="M15 10.5V13.5" />
        </svg>
      );
    case 'wall_wine_rack':
      return (
        <svg {...common}>
          <rect x="3.5" y="5" width="17" height="12" rx="1.5" />
          <path d="M3.5 5L20.5 17M20.5 5L3.5 17" />
        </svg>
      );
    case 'wall_hood_new_flow':
      return (
        <svg {...common}>
          <rect x="4.5" y="3.5" width="15" height="9.5" rx="1.2" />
          <path d="M3 13H21" />
          <path d="M8 16.5V19.5M12 16V19.5M16 16.5V19.5" />
        </svg>
      );
    case 'wall_door_shelf':
      return (
        <svg {...common}>
          <rect x="4.5" y="4" width="15" height="10.5" rx="1.2" />
          <path d="M15.8 8.2V11.2" />
          <path d="M4.5 14.5V19H19.5V14.5" />
        </svg>
      );
    case 'wall_over_fridge':
      return (
        <svg {...common}>
          <rect x="4.5" y="3" width="15" height="5.5" rx="1" />
          <path d="M12 3V8.5" />
          <path d="M4.5 8.5V21M19.5 8.5V21" />
        </svg>
      );

    /* ── 4. Muebles Isla ── */
    case 'island_2_pot_drawers':
      return (
        <svg {...common}>
          <path d="M2 5.5H22" />
          <rect x="4.5" y="5.5" width="15" height="14" rx="1" />
          <path d="M4.5 12.5H19.5" />
          <path d="M9.5 9H14.5M9.5 16H14.5" />
        </svg>
      );
    case 'island_4_drawers':
      return (
        <svg {...common}>
          <path d="M2 4.5H22" />
          <rect x="4.5" y="4.5" width="15" height="16" rx="1" />
          <path d="M4.5 8.5H19.5M4.5 12.5H19.5M4.5 16.5H19.5" />
        </svg>
      );
    case 'island_2_drawers_1_pot':
      return (
        <svg {...common}>
          <path d="M2 4.5H22" />
          <rect x="4.5" y="4.5" width="15" height="16" rx="1" />
          <path d="M4.5 8.8H19.5M4.5 13.1H19.5" />
          <path d="M9.5 16.8H14.5" />
        </svg>
      );
    case 'island_1_door':
      return (
        <svg {...common}>
          <path d="M2 5.5H22" />
          <rect x="4.5" y="5.5" width="15" height="14" rx="1" />
          <path d="M16 10.5V14" />
        </svg>
      );
    case 'island_2_doors':
      return (
        <svg {...common}>
          <path d="M2 5.5H22" />
          <rect x="4.5" y="5.5" width="15" height="14" rx="1" />
          <path d="M12 5.5V19.5" />
          <path d="M9.5 10.5V13.5M14.5 10.5V13.5" />
        </svg>
      );
    case 'island_sink_2_doors':
      return (
        <svg {...common}>
          <path d="M12 8.5V5A1.8 1.8 0 0 1 15.6 5V6" />
          <path d="M2 8.5H22" />
          <rect x="4.5" y="8.5" width="15" height="11" rx="1" />
          <path d="M12 8.5V19.5" />
        </svg>
      );
    case 'island_cooktop_3_drawers':
      return (
        <svg {...common}>
          <path d="M7.5 4.8H10.5M13.5 4.8H16.5" />
          <path d="M2 7.5H22" />
          <rect x="4.5" y="7.5" width="15" height="12.5" rx="1" />
          <path d="M4.5 11.7H19.5M4.5 15.8H19.5" />
        </svg>
      );
    case 'island_wine_rack':
      return (
        <svg {...common}>
          <path d="M2 5.5H22" />
          <rect x="4.5" y="5.5" width="15" height="14" rx="1" />
          <path d="M4.5 5.5L19.5 19.5M19.5 5.5L4.5 19.5" />
        </svg>
      );

    /* ── 5. Cubiertas Auxiliares ── */
    case 'aux_straight':
      return (
        <svg {...common}>
          <rect x="3" y="5" width="4" height="14" rx="0.8" />
          <rect x="7" y="7" width="14" height="10" rx="1" />
        </svg>
      );
    case 'aux_l_shape':
      return (
        <svg {...common}>
          <rect x="4" y="4" width="9" height="9" rx="1" />
          <path d="M13 4H20V20H4V13H13V4Z" />
        </svg>
      );

    /* ── 6. Elementos Arquitectónicos ── */
    case 'arch_door':
      return (
        <svg {...common}>
          <path d="M3 19H7M18 19H21" />
          <path d="M7 19V8" />
          <path d="M7 8A11 11 0 0 1 18 19" strokeDasharray="2.5 2" />
        </svg>
      );
    case 'arch_window':
      return (
        <svg {...common}>
          <rect x="4" y="4" width="16" height="16" rx="1.5" />
          <path d="M12 4V20M4 12H20" />
          <path d="M2.5 20H21.5" />
        </svg>
      );
    case 'arch_pillar':
      return (
        <svg {...common}>
          <rect x="6" y="4" width="12" height="16" rx="1" />
          <path d="M6 10L12 4M6 16L18 4M10 20L18 12" />
        </svg>
      );

    /* ── 7. Decoración (Campana Cónica) ── */
    case 'deco_hood':
      return (
        <svg {...common}>
          <path d="M9.5 3.5H14.5V10H9.5Z" />
          <path d="M9.5 10L4 16.5H20L14.5 10" />
          <path d="M8.5 19.5V21M12 19V21M15.5 19.5V21" />
        </svg>
      );

    /* ── Clósets & Roperos ── */
    case 'closet_hanger':
      return (
        <svg {...common}>
          <rect x="4.5" y="2.5" width="15" height="19" rx="1.5" />
          <path d="M4.5 7.5H19.5" />
          <path d="M6.5 11H17.5" />
          <path d="M12 11V12.8" />
          <path d="M9 16.2L12 13.3L15 16.2H9Z" />
        </svg>
      );
    case 'closet_mixed':
      return (
        <svg {...common}>
          <rect x="4.5" y="2.5" width="15" height="19" rx="1.5" />
          <path d="M6.5 6.5H17.5" />
          <path d="M12 6.5V8M9.5 10.5L12 8.2L14.5 10.5" />
          <path d="M4.5 13.5H19.5M4.5 17.5H19.5" />
        </svg>
      );
    case 'closet_shelves':
      return (
        <svg {...common}>
          <rect x="5" y="2.5" width="14" height="19" rx="1.5" />
          <path d="M5 6.3H19M5 10.1H19M5 13.9H19M5 17.7H19" />
        </svg>
      );
    case 'closet_drawers':
      return (
        <svg {...common}>
          <rect x="4" y="3.5" width="16" height="17" rx="1.5" />
          <path d="M4 7.75H20M4 12H20M4 16.25H20" />
          <path d="M10.5 5.6H13.5M10.5 9.9H13.5M10.5 14.1H13.5M10.5 18.4H13.5" />
        </svg>
      );
    case 'closet_2_doors':
      return (
        <svg {...common}>
          <rect x="4.5" y="2.5" width="15" height="19" rx="1.5" />
          <path d="M12 2.5V21.5" />
          <path d="M9.5 9.5V14M14.5 9.5V14" />
        </svg>
      );
    case 'closet_walkin':
      return (
        <svg {...common}>
          <path d="M3.5 20.5V3.5H20.5V20.5" />
          <path d="M8.5 3.5V20.5M15.5 3.5V20.5" />
          <path d="M3.5 9H8.5M3.5 14.5H8.5M15.5 9H20.5M15.5 14.5H20.5" />
          <path d="M8.5 9H15.5" />
        </svg>
      );
    case 'closet_inner_drawers':
      return (
        <svg {...common}>
          <rect x="4.5" y="2.5" width="15" height="19" rx="1.5" />
          <path d="M12 2.5V12.5" />
          <path d="M9.5 7V10M14.5 7V10" />
          <path d="M7.5 15H16.5M7.5 18.2H16.5" strokeDasharray="2 1.8" />
        </svg>
      );

    /* ── Menú Inferior Flotante (Dock de Acciones Rápidas) ── */
    case 'dock_draw_wall':
      return (
        <svg {...common}>
          <path d="M3.5 19.5V6H8V15H16.5V19.5H3.5Z" />
          <path d="M12.6 9.5L18.5 3.6L20.9 6L15 11.9L12 12.5L12.6 9.5Z" />
        </svg>
      );
    case 'dock_room_area':
      return (
        <svg {...common}>
          <path d="M3.5 20V4H20.5V20H15" />
          <path d="M3.5 20H9" />
          <path d="M8.5 15L15.5 8" />
          <path d="M12.5 8H15.5V11" />
          <path d="M11.5 15H8.5V12" />
        </svg>
      );
    case 'dock_countertop':
      return (
        <svg {...common}>
          <path d="M5.5 8.5V5.5H18.5V8.5" />
          <path d="M5.5 8.5H18.5L21 14H3L5.5 8.5Z" />
          <path d="M3 14V18H21V14" />
        </svg>
      );
    case 'dock_dimensions':
      return (
        <svg {...common}>
          <path d="M4.5 5V14.5M19.5 5V14.5" />
          <path d="M2.5 9H21.5" />
          <path d="M3 10.5L6 7.5M18 10.5L21 7.5" />
          <rect x="4.5" y="15.5" width="15" height="4" rx="0.8" />
        </svg>
      );
    case 'dock_xray':
      return (
        <svg {...common}>
          <rect x="3.5" y="8.5" width="12" height="12" rx="0.8" />
          <path d="M3.5 8.5L8.5 3.5H20.5V15.5L15.5 20.5" />
          <path d="M15.5 8.5L20.5 3.5" />
          <path d="M8.5 3.5V15.5H20.5" strokeDasharray="2 2" />
          <path d="M3.5 20.5L8.5 15.5" strokeDasharray="2 2" />
        </svg>
      );
    case 'dock_blueprints':
      return (
        <svg {...common}>
          <rect x="2.5" y="4" width="19" height="16" rx="1.2" />
          <path d="M13 15.5H21.5M13 15.5V20" />
          <rect x="5.5" y="7" width="6" height="9.5" rx="0.6" />
          <path d="M5.5 11.5H11.5" />
          <path d="M14.5 7.5H19M14.5 11H19" />
        </svg>
      );

    /* ── Menú Lateral Derecho (Configuración Global & Herrajes) ── */
    case 'eng_gola':
      return (
        <svg {...common}>
          <path d="M3 5H20.5" />
          <path d="M5 5V20H12" />
          <path d="M12.5 5V10H19" />
          <rect x="15.5" y="13" width="4" height="7" rx="0.7" />
        </svg>
      );
    case 'eng_socle':
      return (
        <svg {...common}>
          <path d="M4 4.5H20V13.5H4V4.5Z" strokeDasharray="2.2 2" />
          <rect x="6" y="13.5" width="12" height="5.5" rx="0.6" />
          <path d="M2.5 19H21.5" />
        </svg>
      );
    case 'eng_handles':
      return (
        <svg {...common}>
          <rect x="4.5" y="7.5" width="15" height="4" rx="1.8" />
          <path d="M8 11.5V17.5M16 11.5V17.5" />
          <path d="M3 17.5H21" />
        </svg>
      );
    case 'eng_tapacantos':
      return (
        <svg {...common}>
          <circle cx="9.5" cy="10" r="5.5" />
          <circle cx="9.5" cy="10" r="1.8" />
          <path d="M9.5 15.5H21" />
          <path d="M12.5 19H21" strokeDasharray="2 1.8" />
        </svg>
      );
    case 'eng_assembly':
      return (
        <svg {...common}>
          <path d="M4 5.5V18.5" />
          <path d="M4 12H11" />
          <path d="M7.5 9.5V14.5" />
          <circle cx="15.5" cy="12" r="4.5" />
          <path d="M13.8 12H17.2M15.5 10.3V13.7" />
        </svg>
      );
    case 'tab_mep':
      return (
        <svg {...common}>
          <path d="M4 7.5H12.5A2.5 2.5 0 0 1 15 10V19.5" />
          <path d="M4 4.5V10.5" />
          <path d="M12 19.5H18" />
          <circle cx="19" cy="7.5" r="2" />
        </svg>
      );
  }
}

// ============================================================================
// PANEL DE EDICIÓN GRUPAL (SELECCIÓN MÚLTIPLE CON RESTRICCIONES DE MEDIDAS)
// ============================================================================

const BATCH_APPLIANCE_CONSTRAINTS: Record<
  string,
  {
    fixedHeightCm?: number;
    fixedDepthCm?: number;
    minHeightCm?: number;
    maxHeightCm?: number;
    lockReason: string;
  }
> = {
  tall_oven_micro: {
    fixedDepthCm: 60,
    minHeightCm: 200,
    maxHeightCm: 240,
    lockReason: 'profundidad fija 600 mm por horno y microondas empotrados',
  },
  tall_oven_vent: {
    fixedHeightCm: 215,
    fixedDepthCm: 60,
    lockReason: 'medida fija por hornos empotrados y ventilación técnica',
  },
  tall_microwave_niche: {
    fixedDepthCm: 60,
    minHeightCm: 160,
    maxHeightCm: 240,
    lockReason: 'profundidad fija 600 mm por nicho de microondas portátil',
  },
  wall_microwave_niche: {
    fixedDepthCm: 38,
    minHeightCm: 65,
    maxHeightCm: 120,
    lockReason: 'profundidad fija 380 mm por nicho de microondas portátil',
  },
  wall_hood_new_flow: {
    fixedDepthCm: 35,
    minHeightCm: 55,
    maxHeightCm: 95,
    lockReason: 'profundidad fija 350 mm según norma de campana Kubli Neu Flow 60',
  },
};

const DRAWER_SLIDE_MIN_DEPTH_MM = 300; // 30 cm exterior mínimo (corredera 250 mm + holgura técnica + fondo)

const DRAWER_SLIDE_VARIANTS = new Set([
  '4_drawers',
  'base_4_drawers',
  '3_drawers_veggie',
  'base_3_drawers_veggie',
  '2_pot_drawers',
  'base_2_pot_drawers',
  '2_drawers_1_pot',
  'base_2_drawers_1_pot',
  '1_door_1_drawer',
  'base_1_door_1_drawer',
  'cooktop_3_drawers',
  'base_cooktop_3_drawers',
  'sink_u_drawer',
  'base_sink_u_drawer',
  'spice_rack',
  'base_spice_rack',
  'tall_inner_drawers',
  'closet_drawers',
  'closet_inner_drawers',
  'island_4_drawers',
  'island_2_drawers_1_pot',
  'island_cooktop_3_drawers',
]);

interface CabinetDimLimitInfo {
  id: string;
  modNumber: number;
  label: string;
  minHeightMm: number;
  maxHeightMm: number;
  minHeightReason: string;
  maxHeightReason: string;
  minDepthMm: number;
  maxDepthMm: number;
  minDepthReason: string;
  maxDepthReason: string;
  naturalMinHeightMm: number;
  naturalMaxHeightMm: number;
  naturalMinDepthMm: number;
  naturalMaxDepthMm: number;
}

interface BatchDimensionAlert {
  axis: 'height' | 'depth';
  attemptedMm: number;
  stoppedAtMm: number;
  direction: 'min' | 'max';
  blockers: { id: string; modNumber: number; label: string; limitMm: number; reason: string }[];
}

function hasDrawerSlides(cab: CabinetType): boolean {
  if (cab.variant && DRAWER_SLIDE_VARIANTS.has(cab.variant)) return true;
  if (cab.variant && (cab.variant.includes('drawer') || cab.variant.includes('spice_rack'))) return true;
  if (cab.innerDrawers) return true;
  if (cab.variant === 'tall_oven_micro' && cab.towerLowerType === 'drawers') return true;
  if (typeof cab.drawersCount === 'number' && cab.drawersCount > 0) return true;
  return false;
}

function computeCabinetDimLimitInfo(
  cab: CabinetType,
  modNumber: number,
  socleHeightCm: number
): CabinetDimLimitInfo {
  const label = getCabinetLabel(cab, modNumber - 1);
  const isDeco = cab.type === 'decoration' || Boolean(cab.variant?.startsWith('deco_'));

  if (isDeco) {
    const fixedH = Math.round((cab.height || 80) * 10);
    const fixedD = Math.round((cab.depth || 60) * 10);
    return {
      id: cab.id,
      modNumber,
      label,
      minHeightMm: fixedH,
      maxHeightMm: fixedH,
      minHeightReason: `Alto fijo de ${fixedH} mm (equipamiento/decoración)`,
      maxHeightReason: `Alto fijo de ${fixedH} mm (equipamiento/decoración)`,
      minDepthMm: fixedD,
      maxDepthMm: fixedD,
      minDepthReason: `Profundidad fija de ${fixedD} mm (equipamiento/decoración)`,
      maxDepthReason: `Profundidad fija de ${fixedD} mm (equipamiento/decoración)`,
      naturalMinHeightMm: fixedH,
      naturalMaxHeightMm: fixedH,
      naturalMinDepthMm: fixedD,
      naturalMaxDepthMm: fixedD,
    };
  }

  // Límites naturales de categoría
  let naturalMinHeightMm = cab.type === 'closet' || cab.type === 'tall' ? 1400 : cab.type === 'base' || cab.type === 'island' ? 700 : 300;
  let naturalMaxHeightMm = cab.type === 'closet' ? 2600 : cab.type === 'tall' ? 2400 : cab.type === 'wall' ? 1200 : 1000;
  let naturalMinDepthMm = cab.variant === 'tall_terminal_shelves' ? 150 : cab.type === 'closet' ? 400 : cab.type === 'island' ? 300 : 250;
  let naturalMaxDepthMm = cab.variant === 'tall_terminal_shelves' ? 500 : cab.type === 'island' ? 1200 : 800;

  let minHeightMm = naturalMinHeightMm;
  let maxHeightMm = naturalMaxHeightMm;
  let minHeightReason = `Mínimo constructivo de categoría (${minHeightMm} mm)`;
  let maxHeightReason = `Máximo constructivo de categoría (${maxHeightMm} mm)`;

  let minDepthMm = naturalMinDepthMm;
  let maxDepthMm = naturalMaxDepthMm;
  let minDepthReason = `Mínimo constructivo de categoría (${minDepthMm} mm)`;
  let maxDepthReason = `Máximo constructivo de categoría (${maxDepthMm} mm)`;

  // 1. Restricciones por correderas en cajoneras (confirmado: 300 mm mínimo)
  if (hasDrawerSlides(cab) && DRAWER_SLIDE_MIN_DEPTH_MM > minDepthMm) {
    minDepthMm = DRAWER_SLIDE_MIN_DEPTH_MM;
    minDepthReason = `Mínimo ${DRAWER_SLIDE_MIN_DEPTH_MM} mm requerido por correderas telescópicas (largo mínimo 250 mm + holgura técnica)`;
  }

  // 2. Lavaplatos y encimera empotrada
  const isSinkOrCooktop =
    cab.variant === 'base_sink_2_doors' ||
    cab.variant === 'sink_2_doors' ||
    cab.variant === 'sink_u_drawer' ||
    cab.variant === 'base_sink_u_drawer' ||
    cab.variant === 'base_cooktop_3_drawers' ||
    cab.variant === 'cooktop_3_drawers' ||
    cab.variant === 'island_sink_2_doors' ||
    cab.variant === 'island_cooktop_3_drawers';
  if (isSinkOrCooktop && 550 > minDepthMm) {
    minDepthMm = 550;
    minDepthReason = 'Mínimo 550 mm requerido por lavaplatos o encimera empotrada';
  }

  // 3. Conector de península
  if (cab.isPeninsulaConnector && 550 > minDepthMm) {
    minDepthMm = 550;
    minDepthReason = 'Mínimo 550 mm requerido para conector estructural de península';
  }

  // 4. Esquinero en L
  const isCornerL = cab.variant === 'corner_l' || cab.variant === 'base_corner_l';
  if (isCornerL) {
    const rightD = cab.cornerRightDepth && cab.cornerRightDepth > 0 ? cab.cornerRightDepth : 60;
    const cornerMinD = Math.round((rightD + 20) * 10);
    const cornerMaxD = Math.min(1200, Math.round((rightD + 55) * 10));
    if (cornerMinD > minDepthMm) {
      minDepthMm = cornerMinD;
      minDepthReason = `Mínimo ${cornerMinD} mm por geometría del esquinero en L (brazo derecho ${Math.round(rightD * 10)} mm + 200 mm)`;
    }
    if (cornerMaxD < maxDepthMm) {
      maxDepthMm = cornerMaxD;
      maxDepthReason = `Máximo ${cornerMaxD} mm por geometría del esquinero en L`;
    }
  }

  // 5. Restricciones por electrodomésticos empotrados
  const appConstraint = cab.variant ? BATCH_APPLIANCE_CONSTRAINTS[cab.variant] : undefined;
  if (appConstraint) {
    if (appConstraint.fixedHeightCm !== undefined) {
      const fH = Math.round(appConstraint.fixedHeightCm * 10);
      minHeightMm = fH;
      maxHeightMm = fH;
      minHeightReason = `Alto fijo de ${fH} mm (${appConstraint.lockReason})`;
      maxHeightReason = `Alto fijo de ${fH} mm (${appConstraint.lockReason})`;
    } else {
      if (appConstraint.minHeightCm !== undefined) {
        const mnH = Math.round(appConstraint.minHeightCm * 10);
        if (mnH > minHeightMm) {
          minHeightMm = mnH;
          minHeightReason = `Alto mínimo ${mnH} mm (${appConstraint.lockReason})`;
        }
      }
      if (appConstraint.maxHeightCm !== undefined) {
        const mxH = Math.round(appConstraint.maxHeightCm * 10);
        if (mxH < maxHeightMm) {
          maxHeightMm = mxH;
          maxHeightReason = `Alto máximo ${mxH} mm (${appConstraint.lockReason})`;
        }
      }
    }
    if (appConstraint.fixedDepthCm !== undefined) {
      const fD = Math.round(appConstraint.fixedDepthCm * 10);
      minDepthMm = fD;
      maxDepthMm = fD;
      minDepthReason = `Profundidad fija de ${fD} mm (${appConstraint.lockReason})`;
      maxDepthReason = `Profundidad fija de ${fD} mm (${appConstraint.lockReason})`;
    }
  }

  // 6. Restricciones por accesorios interiores instalados (Riñón Starax, Carrusel, Basurero, etc.)
  const accBounds = getAccessoryDimensionBoundsMm(cab, 18, Math.round(socleHeightCm * 10));
  if (accBounds.minHeightMm !== undefined && accBounds.minHeightMm > minHeightMm) {
    minHeightMm = Math.round(accBounds.minHeightMm);
    minHeightReason = `Alto mínimo ${minHeightMm} mm por accesorio interior "${accBounds.minHeightSpec?.shortLabel || 'instalado'}"`;
  }
  if (accBounds.maxHeightMm !== undefined && accBounds.maxHeightMm < maxHeightMm) {
    maxHeightMm = Math.round(accBounds.maxHeightMm);
    maxHeightReason = `Alto máximo ${maxHeightMm} mm por accesorio interior "${accBounds.maxHeightSpec?.shortLabel || 'instalado'}"`;
  }
  if (accBounds.minDepthMm !== undefined && accBounds.minDepthMm > minDepthMm) {
    minDepthMm = Math.round(accBounds.minDepthMm);
    minDepthReason = `Profundidad mínima ${minDepthMm} mm por accesorio interior "${accBounds.minDepthSpec?.shortLabel || 'instalado'}"`;
  }

  return {
    id: cab.id,
    modNumber,
    label,
    minHeightMm,
    maxHeightMm,
    minHeightReason,
    maxHeightReason,
    minDepthMm,
    maxDepthMm,
    minDepthReason,
    maxDepthReason,
    naturalMinHeightMm,
    naturalMaxHeightMm,
    naturalMinDepthMm,
    naturalMaxDepthMm,
  };
}

type BatchFinishPart =
  | 'all'
  | 'structure'
  | 'doors'
  | 'drawerFronts'
  | 'drawerInner'
  | 'shelves'
  | 'back'
  | 'socle'
  | 'coverPanels';

const BATCH_FINISH_PART_LABELS: { id: BatchFinishPart; label: string }[] = [
  { id: 'all', label: 'Todo' },
  { id: 'structure', label: 'Casco' },
  { id: 'doors', label: 'Puertas' },
  { id: 'drawerFronts', label: 'Frentes Cajón' },
  { id: 'drawerInner', label: 'Int. Cajón' },
  { id: 'shelves', label: 'Repisas' },
  { id: 'back', label: 'Fondo' },
  { id: 'socle', label: 'Zócalo' },
  { id: 'coverPanels', label: 'Costados' },
];

function MultiSelectBatchPanel({
  isLight,
  effectiveWalls,
}: {
  isLight: boolean;
  effectiveWalls: any[];
}) {
  const {
    cabinets,
    selectedCabinetIds,
    setSelectedCabinetIds,
    toggleCabinetSelection,
    clearMultiSelection,
    setMultiSelectMode,
    updateCabinetsBatch,
    removeCabinetsBatch,
    socleHeight,
    roomConfig,
    architecturalElements,
    qstoneCatalog,
    setCountertopConfig,
    golaSystem,
    setGolaSystem,
    handleConfig: storeHandleConfig,
  } = useKitchenStore();

  const [batchPart, setBatchPart] = useState<BatchFinishPart>('all');
  const [moveStepCm, setMoveStepCm] = useState<number>(5);
  const [moveError, setMoveError] = useState<string | null>(null);
  const [dimAlert, setDimAlert] = useState<BatchDimensionAlert | null>(null);
  const [openSections, setOpenSections] = useState({
    dimensions: true,
    move: true,
    finishes: true,
    extras: false,
  });
  const [hoveredBatchSection, setHoveredBatchSection] = useState<'dimensions' | 'move' | 'finishes' | 'extras' | null>(null);

  const selectedEntries = useMemo(() => {
    const idSet = new Set(selectedCabinetIds);
    return cabinets
      .map((cab, idx) => ({ cab, modNumber: idx + 1 }))
      .filter((entry) => idSet.has(entry.cab.id));
  }, [cabinets, selectedCabinetIds]);

  const selectedCabinets = useMemo(
    () => selectedEntries.map((e) => e.cab),
    [selectedEntries]
  );

  // Limpiar alerta cuando cambia la selección
  useEffect(() => {
    setDimAlert(null);
    setMoveError(null);
  }, [selectedCabinetIds]);

  const groupConstraints = useMemo(() => {
    const perCab = selectedEntries.map(({ cab, modNumber }) =>
      computeCabinetDimLimitInfo(cab, modNumber, socleHeight ?? 10)
    );
    if (perCab.length === 0) return null;

    const effectiveMinHeightMm = Math.max(...perCab.map((p) => p.minHeightMm));
    const effectiveMaxHeightMm = Math.min(...perCab.map((p) => p.maxHeightMm));
    const sliderMinHeightMm = Math.min(...perCab.map((p) => p.naturalMinHeightMm));
    const sliderMaxHeightMm = Math.max(...perCab.map((p) => p.naturalMaxHeightMm));
    const heightConflict = effectiveMinHeightMm > effectiveMaxHeightMm;

    const effectiveMinDepthMm = Math.max(...perCab.map((p) => p.minDepthMm));
    const effectiveMaxDepthMm = Math.min(...perCab.map((p) => p.maxDepthMm));
    const sliderMinDepthMm = Math.min(...perCab.map((p) => p.naturalMinDepthMm));
    const sliderMaxDepthMm = Math.max(...perCab.map((p) => p.naturalMaxDepthMm));
    const depthConflict = effectiveMinDepthMm > effectiveMaxDepthMm;

    const heightsMm = selectedCabinets.map((c) => Math.round((c.height || 0) * 10));
    const depthsMm = selectedCabinets.map((c) => Math.round((c.depth || 0) * 10));
    const curMinH = Math.min(...heightsMm);
    const curMaxH = Math.max(...heightsMm);
    const curMinD = Math.min(...depthsMm);
    const curMaxD = Math.max(...depthsMm);

    const limitingMinDepth = perCab.filter((p) => p.minDepthMm === effectiveMinDepthMm);
    const limitingMaxDepth = perCab.filter((p) => p.maxDepthMm === effectiveMaxDepthMm);
    const limitingMinHeight = perCab.filter((p) => p.minHeightMm === effectiveMinHeightMm);
    const limitingMaxHeight = perCab.filter((p) => p.maxHeightMm === effectiveMaxHeightMm);

    return {
      perCab,
      effectiveMinHeightMm,
      effectiveMaxHeightMm,
      sliderMinHeightMm,
      sliderMaxHeightMm,
      heightConflict,
      effectiveMinDepthMm,
      effectiveMaxDepthMm,
      sliderMinDepthMm,
      sliderMaxDepthMm,
      depthConflict,
      curMinH,
      curMaxH,
      isUniformH: curMinH === curMaxH,
      curMinD,
      curMaxD,
      isUniformD: curMinD === curMaxD,
      limitingMinDepth,
      limitingMaxDepth,
      limitingMinHeight,
      limitingMaxHeight,
    };
  }, [selectedEntries, selectedCabinets, socleHeight]);

  const [heightInputText, setHeightInputText] = useState('');
  const [depthInputText, setDepthInputText] = useState('');
  const heightFocusedRef = React.useRef(false);
  const depthFocusedRef = React.useRef(false);

  useEffect(() => {
    if (!groupConstraints) return;
    if (!heightFocusedRef.current) {
      setHeightInputText(groupConstraints.isUniformH ? String(groupConstraints.curMinH) : '');
    }
    if (!depthFocusedRef.current) {
      setDepthInputText(groupConstraints.isUniformD ? String(groupConstraints.curMinD) : '');
    }
  }, [groupConstraints]);

  if (selectedEntries.length === 0 || !groupConstraints) return null;

  const applyBatchHeightMm = (attemptedMmRaw: number) => {
    const attemptedMm = Math.round(attemptedMmRaw);
    if (!Number.isFinite(attemptedMm) || attemptedMm <= 0) return;

    if (groupConstraints.heightConflict) {
      setDimAlert({
        axis: 'height',
        attemptedMm,
        stoppedAtMm: groupConstraints.curMinH,
        direction: 'min',
        blockers: [
          ...groupConstraints.limitingMinHeight.map((b) => ({
            id: b.id,
            modNumber: b.modNumber,
            label: b.label,
            limitMm: b.minHeightMm,
            reason: b.minHeightReason,
          })),
          ...groupConstraints.limitingMaxHeight.map((b) => ({
            id: b.id,
            modNumber: b.modNumber,
            label: b.label,
            limitMm: b.maxHeightMm,
            reason: b.maxHeightReason,
          })),
        ],
      });
      return;
    }

    if (attemptedMm < groupConstraints.effectiveMinHeightMm) {
      const clampedMm = groupConstraints.effectiveMinHeightMm;
      const blockers = groupConstraints.perCab
        .filter((p) => attemptedMm < p.minHeightMm)
        .sort((a, b) => b.minHeightMm - a.minHeightMm)
        .map((p) => ({
          id: p.id,
          modNumber: p.modNumber,
          label: p.label,
          limitMm: p.minHeightMm,
          reason: p.minHeightReason,
        }));
      setDimAlert({
        axis: 'height',
        attemptedMm,
        stoppedAtMm: clampedMm,
        direction: 'min',
        blockers,
      });
      setHeightInputText(String(clampedMm));
      updateCabinetsBatch(selectedCabinetIds, { height: clampedMm / 10 });
      return;
    }

    if (attemptedMm > groupConstraints.effectiveMaxHeightMm) {
      const clampedMm = groupConstraints.effectiveMaxHeightMm;
      const blockers = groupConstraints.perCab
        .filter((p) => attemptedMm > p.maxHeightMm)
        .sort((a, b) => a.maxHeightMm - b.maxHeightMm)
        .map((p) => ({
          id: p.id,
          modNumber: p.modNumber,
          label: p.label,
          limitMm: p.maxHeightMm,
          reason: p.maxHeightReason,
        }));
      setDimAlert({
        axis: 'height',
        attemptedMm,
        stoppedAtMm: clampedMm,
        direction: 'max',
        blockers,
      });
      setHeightInputText(String(clampedMm));
      updateCabinetsBatch(selectedCabinetIds, { height: clampedMm / 10 });
      return;
    }

    setDimAlert(null);
    setHeightInputText(String(attemptedMm));
    updateCabinetsBatch(selectedCabinetIds, { height: attemptedMm / 10 });
  };

  const applyBatchDepthMm = (attemptedMmRaw: number) => {
    const attemptedMm = Math.round(attemptedMmRaw);
    if (!Number.isFinite(attemptedMm) || attemptedMm <= 0) return;

    if (groupConstraints.depthConflict) {
      setDimAlert({
        axis: 'depth',
        attemptedMm,
        stoppedAtMm: groupConstraints.curMinD,
        direction: 'min',
        blockers: [
          ...groupConstraints.limitingMinDepth.map((b) => ({
            id: b.id,
            modNumber: b.modNumber,
            label: b.label,
            limitMm: b.minDepthMm,
            reason: b.minDepthReason,
          })),
          ...groupConstraints.limitingMaxDepth.map((b) => ({
            id: b.id,
            modNumber: b.modNumber,
            label: b.label,
            limitMm: b.maxDepthMm,
            reason: b.maxDepthReason,
          })),
        ],
      });
      return;
    }

    if (attemptedMm < groupConstraints.effectiveMinDepthMm) {
      const clampedMm = groupConstraints.effectiveMinDepthMm;
      const blockers = groupConstraints.perCab
        .filter((p) => attemptedMm < p.minDepthMm)
        .sort((a, b) => b.minDepthMm - a.minDepthMm)
        .map((p) => ({
          id: p.id,
          modNumber: p.modNumber,
          label: p.label,
          limitMm: p.minDepthMm,
          reason: p.minDepthReason,
        }));
      setDimAlert({
        axis: 'depth',
        attemptedMm,
        stoppedAtMm: clampedMm,
        direction: 'min',
        blockers,
      });
      setDepthInputText(String(clampedMm));
      updateCabinetsBatch(selectedCabinetIds, { depth: clampedMm / 10 });
      return;
    }

    if (attemptedMm > groupConstraints.effectiveMaxDepthMm) {
      const clampedMm = groupConstraints.effectiveMaxDepthMm;
      const blockers = groupConstraints.perCab
        .filter((p) => attemptedMm > p.maxDepthMm)
        .sort((a, b) => a.maxDepthMm - b.maxDepthMm)
        .map((p) => ({
          id: p.id,
          modNumber: p.modNumber,
          label: p.label,
          limitMm: p.maxDepthMm,
          reason: p.maxDepthReason,
        }));
      setDimAlert({
        axis: 'depth',
        attemptedMm,
        stoppedAtMm: clampedMm,
        direction: 'max',
        blockers,
      });
      setDepthInputText(String(clampedMm));
      updateCabinetsBatch(selectedCabinetIds, { depth: clampedMm / 10 });
      return;
    }

    setDimAlert(null);
    setDepthInputText(String(attemptedMm));
    updateCabinetsBatch(selectedCabinetIds, { depth: attemptedMm / 10 });
  };

  const groupMoveConstraint = (() => {
    const isWallBoundCab = (c: CabinetType) => {
      if (c.type === 'island') return false;
      if (c.variant === 'deco_barstool' || c.variant === 'deco_plant') return false;
      return (
        c.type === 'base' ||
        c.type === 'tall' ||
        c.type === 'wall' ||
        c.type === 'closet' ||
        c.type === 'decoration' ||
        c.variant === 'deco_hood' ||
        c.variant === 'deco_stove' ||
        c.variant === 'deco_fridge' ||
        c.variant === 'deco_dishwasher'
      );
    };
    const wallBound = effectiveWalls.length > 0 ? selectedCabinets.filter(isWallBoundCab) : [];
    if (wallBound.length === 0) {
      return { mode: 'free' as const, uX: 1, uZ: 0 };
    }
    const getWallAngle = (c: CabinetType) => {
      const rawRot = c.rotation || 0;
      if (c.isPeninsulaConnector && c.peninsulaConnectorMode !== 'corner_blind') {
        const backSide = c.peninsulaBackSide || (c.variant === 'corner_blind_left' ? 'left' : 'right');
        return rawRot - (backSide === 'left' ? -Math.PI / 2 : Math.PI / 2);
      }
      return rawRot;
    };
    const refRot = getWallAngle(wallBound[0]);
    const refNX = Math.sin(refRot);
    const refNZ = Math.cos(refRot);
    const allParallel = wallBound.every((wc) => {
      const r = getWallAngle(wc);
      return Math.abs(Math.sin(r) * refNX + Math.cos(r) * refNZ) > 0.98;
    });
    if (!allParallel) {
      return { mode: 'conflict' as const, uX: 0, uZ: 0 };
    }
    return { mode: 'wall_axis' as const, uX: Math.cos(refRot), uZ: -Math.sin(refRot) };
  })();

  const canNudgeDir = (dx: number, dz: number) => {
    if (groupMoveConstraint.mode === 'free') return true;
    if (groupMoveConstraint.mode === 'conflict') return false;
    return Math.abs(dx * groupMoveConstraint.uX + dz * groupMoveConstraint.uZ) > 0.05;
  };

  const handleBatchNudge = (dx: number, dz: number) => {
    const selectedSet = new Set(selectedCabinetIds);
    const roomPoly = roomConfig?.vertices?.map((v) => [v.x, v.y] as [number, number]) || [];

    if (groupMoveConstraint.mode === 'conflict') {
      setMoveError('Los muebles seleccionados están en muros con distinta orientación. Selecciona módulos de un mismo muro para desplazarlos.');
      return;
    }

    let effDx = dx;
    let effDz = dz;

    const wallDecorations = useKitchenStore.getState().spaceDecoration?.wallDecorations;
    const adminTextures = useAdminStore.getState().textures;

    if (groupMoveConstraint.mode === 'wall_axis') {
      const { uX, uZ } = groupMoveConstraint;
      let effSlide = dx * uX + dz * uZ;
      if (Math.abs(effSlide) < 0.05) {
        setMoveError('Los muebles anclados a muro solo pueden desplazarse a lo largo de su muro.');
        return;
      }
      for (const cab of selectedCabinets) {
        const candPos: [number, number, number] = [
          cab.position[0] + effSlide * uX,
          cab.position[1],
          cab.position[2] + effSlide * uZ,
        ];
        const clampedPos = constrainInsideRoomAndWalls(
          candPos,
          cab.rotation || 0,
          cab.width,
          cab.depth,
          cab.height,
          effectiveWalls,
          roomPoly,
          architecturalElements,
          wallDecorations,
          adminTextures
        );
        const tanCorrection = (clampedPos[0] - candPos[0]) * uX + (clampedPos[2] - candPos[2]) * uZ;
        effSlide += tanCorrection;
      }
      if (Math.abs(effSlide) < 0.05) {
        setMoveError('Tope de muro o límite de habitación alcanzado.');
        return;
      }
      effDx = effSlide * uX;
      effDz = effSlide * uZ;
    } else {
      for (const cab of selectedCabinets) {
        const candPos: [number, number, number] = [cab.position[0] + effDx, cab.position[1], cab.position[2] + effDz];
        const clampedPos = constrainInsideRoomAndWalls(
          candPos,
          cab.rotation || 0,
          cab.width,
          cab.depth,
          cab.height,
          effectiveWalls,
          roomPoly,
          architecturalElements,
          wallDecorations,
          adminTextures
        );
        effDx += clampedPos[0] - candPos[0];
        effDz += clampedPos[2] - candPos[2];
      }

      if (Math.abs(effDx) < 0.05 && Math.abs(effDz) < 0.05) {
        setMoveError('Tope de muro o límite de habitación alcanzado.');
        return;
      }
    }

    for (const cab of selectedCabinets) {
      const nextPos: [number, number, number] =
        groupMoveConstraint.mode === 'wall_axis'
          ? [
              Math.round((cab.position[0] + effDx) * 100) / 100,
              cab.position[1],
              Math.round((cab.position[2] + effDz) * 100) / 100,
            ]
          : [
              Math.round((cab.position[0] + effDx) * 10) / 10,
              cab.position[1],
              Math.round((cab.position[2] + effDz) * 10) / 10,
            ];

      if (groupMoveConstraint.mode === 'wall_axis') {
        const cabCoverExt = getCabinetCoverExtents(cab);
        const startClamped = constrainInsideRoomAndWalls(
          cab.position,
          cab.rotation || 0,
          cab.width,
          cab.depth,
          cab.height,
          effectiveWalls,
          roomPoly,
          architecturalElements,
          wallDecorations,
          adminTextures,
          cabCoverExt
        );
        const startOffset = Math.hypot(startClamped[0] - cab.position[0], startClamped[2] - cab.position[2]);
        const verifyClamped = constrainInsideRoomAndWalls(
          nextPos,
          cab.rotation || 0,
          cab.width,
          cab.depth,
          cab.height,
          effectiveWalls,
          roomPoly,
          architecturalElements,
          wallDecorations,
          adminTextures,
          cabCoverExt
        );
        const nextOffset = Math.hypot(verifyClamped[0] - nextPos[0], verifyClamped[2] - nextPos[2]);
        if (nextOffset > Math.max(1.0, startOffset + 0.5)) {
          setMoveError('Movimiento detenido por pilar o tope de muro.');
          return;
        }
      }

      const candidateCab = { ...cab, position: nextPos };
      const collides = cabinets.some((other) => {
        if (selectedSet.has(other.id)) return false;
        return checkCabinetPairCollision(candidateCab, other, 0.6).colliding;
      });
      if (collides) {
        setMoveError('Movimiento detenido: el grupo colisionaría con otro mueble no seleccionado.');
        return;
      }
    }

    setMoveError(null);
    updateCabinetsBatch(selectedCabinetIds, (cab) => ({
      position:
        groupMoveConstraint.mode === 'wall_axis'
          ? [
              Math.round((cab.position[0] + effDx) * 100) / 100,
              cab.position[1],
              Math.round((cab.position[2] + effDz) * 100) / 100,
            ]
          : [
              Math.round((cab.position[0] + effDx) * 10) / 10,
              cab.position[1],
              Math.round((cab.position[2] + effDz) * 10) / 10,
            ],
    }));
  };

  const hasWallSelected = selectedCabinets.some((c) => c.type === 'wall');
  const handleBatchWallElevation = (dyCm: number) => {
    const wallIds = selectedCabinets.filter((c) => c.type === 'wall').map((c) => c.id);
    if (wallIds.length === 0) return;
    const maxWallH = roomConfig?.wallHeight || 250;
    updateCabinetsBatch(wallIds, (cab) => {
      const curBottom = cab.position[1] - cab.height / 2;
      const nextBottom = Math.max(90, Math.min(maxWallH - cab.height, Math.round(curBottom + dyCm)));
      return {
        position: [cab.position[0], nextBottom + cab.height / 2, cab.position[2]],
      };
    });
  };

  const handleBatchTextureSelect = (url: string, mat: 'hpl' | 'melamina' | 'durolac', thicknessMm?: number) => {
    const isExplicitCabinetMat = mat === 'melamina' || mat === 'hpl' || mat === 'durolac';
    const isStone =
      !isExplicitCabinetMat &&
      qstoneCatalog.some(
        (p) =>
          p.id === url ||
          (Boolean(p.textureUrl) && !p.textureUrl?.startsWith('#') && !url.startsWith('#') && p.textureUrl === url)
      );
    if (isStone) {
      const matchedProd =
        qstoneCatalog.find(
          (p) =>
            p.id === url ||
            (Boolean(p.textureUrl) && !p.textureUrl?.startsWith('#') && !url.startsWith('#') && p.textureUrl === url)
        ) || qstoneCatalog[0];
      if (matchedProd) {
        setCountertopConfig({ selectedProductId: matchedProd.id, enabled: true });
      }
      return;
    }

    const urlLower = url.toLowerCase();
    const effectiveMat: 'melamina' | 'hpl' =
      mat === 'hpl' ||
      urlLower.includes('abet') ||
      urlLower.includes('laminati') ||
      urlLower.includes('fiore') ||
      urlLower.includes('broccato')
        ? 'hpl'
        : 'melamina';

    updateCabinetsBatch(selectedCabinetIds, (cab) => {
      if (cab.type === 'decoration' || cab.variant?.startsWith('deco_')) return {};
      if (batchPart === 'all') {
        return {
          structureColor: url,
          structureMaterial: effectiveMat,
          doorColor: url,
          doorMaterial: effectiveMat,
          drawerFrontColor: url,
          drawerFrontMaterial: effectiveMat,
          drawerInnerColor: url,
          drawerInnerMaterial: effectiveMat,
          shelfColor: url,
          shelfMaterial: effectiveMat,
          backColor: url,
          backMaterial: effectiveMat,
          socleColor: url,
          socleMaterial: effectiveMat,
          ...(cab.leftCoverPanel?.enabled
            ? { leftCoverPanel: { ...cab.leftCoverPanel, color: url, material: effectiveMat } }
            : {}),
          ...(cab.rightCoverPanel?.enabled
            ? { rightCoverPanel: { ...cab.rightCoverPanel, color: url, material: effectiveMat } }
            : {}),
        };
      }
      if (batchPart === 'structure') return { structureColor: url, structureMaterial: effectiveMat };
      if (batchPart === 'doors') return { doorColor: url, doorMaterial: effectiveMat };
      if (batchPart === 'drawerFronts') return { drawerFrontColor: url, drawerFrontMaterial: effectiveMat };
      if (batchPart === 'drawerInner') return { drawerInnerColor: url, drawerInnerMaterial: effectiveMat };
      if (batchPart === 'shelves') return { shelfColor: url, shelfMaterial: effectiveMat };
      if (batchPart === 'back') {
        const isDuro = mat === 'durolac' || thicknessMm === 3;
        return {
          backColor: url,
          backMaterial: isDuro ? 'durolac' : effectiveMat,
          backThickness: thicknessMm || (isDuro ? 3 : 15),
        };
      }
      if (batchPart === 'socle') return { socleColor: url, socleMaterial: effectiveMat };
      if (batchPart === 'coverPanels') {
        return {
          ...(cab.leftCoverPanel?.enabled
            ? { leftCoverPanel: { ...cab.leftCoverPanel, color: url, material: effectiveMat } }
            : {}),
          ...(cab.rightCoverPanel?.enabled
            ? { rightCoverPanel: { ...cab.rightCoverPanel, color: url, material: effectiveMat } }
            : {}),
        };
      }
      return {};
    });
  };

  const applyBatchHandleModel = (modelId: HandleModelId) => {
    const item = HANDLE_CATALOG.find((m) => m.id === modelId);
    if (!item) return;
    if (golaSystem !== 'none' && modelId !== 'none') {
      setGolaSystem('none');
    }
    const baseFinish: HandleFinish = item.finishes.includes(storeHandleConfig.finish)
      ? storeHandleConfig.finish
      : item.finishes[0] || 'negro';
    const baseLen = item.lengths.includes(storeHandleConfig.lengthMm)
      ? storeHandleConfig.lengthMm
      : item.lengths[0] || 0;

    updateCabinetsBatch(selectedCabinetIds, (cab) => ({
      handleConfig: {
        ...(cab.handleConfig || storeHandleConfig),
        model: modelId,
        finish: baseFinish,
        lengthMm: baseLen,
      },
    }));
  };

  const applyBatchHandleFinish = (finish: HandleFinish) => {
    if (golaSystem !== 'none') setGolaSystem('none');
    updateCabinetsBatch(selectedCabinetIds, (cab) => ({
      handleConfig: {
        ...(cab.handleConfig || storeHandleConfig),
        finish,
      },
    }));
  };

  const batchSelectedColorUrl = (() => {
    const editableCabs = selectedCabinets.filter(
      (c) => c.type !== 'decoration' && !c.variant?.startsWith('deco_')
    );
    if (editableCabs.length === 0) return null;
    const getCabPartColor = (cab: CabinetType): string | null => {
      const baseFallback = cab.color || '#f8fafc';
      const structColor = cab.structureColor || baseFallback;
      const doorColor = cab.doorColor || baseFallback;
      if (batchPart === 'doors') return doorColor;
      if (batchPart === 'structure') return structColor;
      if (batchPart === 'drawerFronts') return cab.drawerFrontColor || baseFallback;
      if (batchPart === 'drawerInner') return cab.drawerInnerColor || structColor;
      if (batchPart === 'shelves') return cab.shelfColor || structColor;
      if (batchPart === 'back') return cab.backColor || structColor;
      if (batchPart === 'socle') return cab.socleColor || structColor;
      if (batchPart === 'coverPanels') {
        const left = cab.leftCoverPanel?.enabled ? (cab.leftCoverPanel.color || doorColor) : null;
        const right = cab.rightCoverPanel?.enabled ? (cab.rightCoverPanel.color || doorColor) : null;
        if (left && right) return left.toLowerCase() === right.toLowerCase() ? left : null;
        return left || right;
      }
      // 'all'
      return doorColor.toLowerCase() === structColor.toLowerCase() ? doorColor : null;
    };
    const first = getCabPartColor(editableCabs[0]);
    if (!first) return null;
    return editableCabs.every((c) => getCabPartColor(c)?.toLowerCase() === first.toLowerCase()) ? first : null;
  })();

  const sectionCardCls = `relative rounded-2xl border overflow-hidden transition-all ${
    isLight
      ? 'bg-white/65 border-slate-200/75 hover:border-slate-300/90'
      : 'bg-white/[0.04] border-white/10 hover:border-white/20'
  }`;

  const heightSliderVal = Math.max(
    groupConstraints.sliderMinHeightMm,
    Math.min(groupConstraints.sliderMaxHeightMm, groupConstraints.curMinH)
  );
  const depthSliderVal = Math.max(
    groupConstraints.sliderMinDepthMm,
    Math.min(groupConstraints.sliderMaxDepthMm, groupConstraints.curMinD)
  );

  return (
    <div className="flex flex-col gap-2.5" onMouseLeave={() => setHoveredBatchSection(null)}>
      {/* Cabecera Selección Múltiple */}
      <div className={`p-3 rounded-xl border flex flex-col gap-2.5 ${
        isLight
          ? 'bg-orange-50/80 border-orange-200/90 text-slate-800'
          : 'bg-orange-500/10 border-orange-500/30 text-slate-100'
      }`}>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <CheckSquare size={15} className="text-orange-500 shrink-0" />
            <span className="text-xs font-bold uppercase tracking-wider truncate">
              Selección Múltiple ({selectedEntries.length})
            </span>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setSelectedCabinetIds(cabinets.map((c) => c.id))}
              className={`px-1.5 py-0.5 rounded-md text-[10px] font-semibold cursor-pointer transition-colors ${
                isLight
                  ? 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                  : 'bg-white/10 text-slate-200 hover:bg-white/20'
              }`}
              title="Seleccionar todos los muebles de la escena"
            >
              Todos
            </button>
            <button
              type="button"
              onClick={() => clearMultiSelection()}
              className={`px-1.5 py-0.5 rounded-md text-[10px] font-semibold cursor-pointer transition-colors ${
                isLight
                  ? 'bg-white border border-slate-200 text-slate-600 hover:text-slate-900'
                  : 'bg-white/10 text-slate-300 hover:text-white'
              }`}
              title="Limpiar selección"
            >
              Limpiar
            </button>
            <button
              type="button"
              onClick={() => setMultiSelectMode(false)}
              className={`p-1 rounded-md cursor-pointer transition-colors ${
                isLight
                  ? 'text-slate-500 hover:text-slate-900 hover:bg-white/80'
                  : 'text-slate-400 hover:text-white hover:bg-white/10'
              }`}
              title="Salir de selección múltiple (ESC)"
            >
              <X size={13} />
            </button>
          </div>
        </div>

        {/* Chips de muebles seleccionados */}
        <div className="flex flex-wrap gap-1 max-h-24 overflow-y-auto pr-0.5">
          {selectedEntries.map(({ cab, modNumber }) => (
            <span
              key={cab.id}
              className={`inline-flex items-center gap-1 pl-1.5 pr-1 py-0.5 rounded-md text-[10px] font-medium border ${
                isLight
                  ? 'bg-white border-orange-200/90 text-slate-700'
                  : 'bg-zinc-900/80 border-orange-500/30 text-slate-200'
              }`}
            >
              <span className="font-bold text-orange-600 dark:text-orange-400">M{modNumber}</span>
              <span className="truncate max-w-[110px]">{getCabinetLabel(cab, modNumber - 1)}</span>
              <button
                type="button"
                onClick={() => toggleCabinetSelection(cab.id)}
                className="p-0.5 rounded hover:bg-orange-500/15 text-slate-400 hover:text-rose-500 cursor-pointer"
                title="Quitar de la selección"
              >
                <X size={10} />
              </button>
            </span>
          ))}
        </div>
      </div>

      {/* ALARMA DE RESTRICCIÓN DE MEDIDA (TOPE ACTIVO) */}
      {dimAlert && (
        <div className={`p-3 rounded-xl border flex flex-col gap-2 animate-in fade-in duration-150 ${
          isLight
            ? 'bg-rose-50 border-rose-300 text-rose-950'
            : 'bg-rose-500/15 border-rose-500/40 text-rose-100'
        }`}>
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-2 min-w-0">
              <AlertTriangle size={15} className="text-rose-500 shrink-0 mt-0.5" />
              <div className="min-w-0">
                <div className="text-[11px] font-bold leading-snug">
                  {dimAlert.axis === 'depth' ? 'Profundidad' : 'Alto'} detenido en {dimAlert.stoppedAtMm} mm
                </div>
                <div className={`text-[10px] mt-0.5 ${isLight ? 'text-rose-700' : 'text-rose-200/90'}`}>
                  Intentaste aplicar {dimAlert.attemptedMm} mm, pero {dimAlert.blockers.length === 1 ? 'un mueble tiene restricción' : `${dimAlert.blockers.length} muebles tienen restricción`}:
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setDimAlert(null)}
              className="p-0.5 rounded text-rose-400 hover:text-rose-600 cursor-pointer shrink-0"
              title="Cerrar alarma"
            >
              <X size={13} />
            </button>
          </div>
          <div className="flex flex-col gap-1.5">
            {dimAlert.blockers.map((b) => (
              <div
                key={`${b.id}-${b.limitMm}`}
                className={`p-2 rounded-lg border flex items-start justify-between gap-2 ${
                  isLight ? 'bg-white/90 border-rose-200' : 'bg-black/30 border-rose-500/30'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-[10.5px] font-bold truncate">
                    MOD {b.modNumber} · {b.label}
                  </div>
                  <div className={`text-[10px] leading-snug ${isLight ? 'text-slate-600' : 'text-slate-300'}`}>
                    {b.reason}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => toggleCabinetSelection(b.id)}
                  className={`shrink-0 px-2 py-1 rounded-md text-[9.5px] font-bold uppercase tracking-wide cursor-pointer transition-colors ${
                    isLight
                      ? 'bg-rose-100 hover:bg-rose-200 text-rose-800'
                      : 'bg-rose-500/25 hover:bg-rose-500/40 text-rose-200'
                  }`}
                  title="Quitar este mueble del grupo para poder ajustar el resto"
                >
                  Quitar
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* SECCIÓN 1: ALTO Y PROFUNDIDAD EN BLOQUE (ANCHO PROTEGIDO) */}
      <div className={sectionCardCls}>
        <button
          type="button"
          onMouseEnter={() => setHoveredBatchSection('dimensions')}
          onClick={() => setOpenSections((s) => ({ ...s, dimensions: !s.dimensions }))}
          className="relative w-full px-3 py-2.5 flex items-center justify-between gap-2 text-left cursor-pointer transition-colors"
        >
          {hoveredBatchSection === 'dimensions' && (
            <LiquidGlassPill layoutId="multi-select-acc-glass-pill" isLight={isLight} insetClass="inset-0.5" spring="accordion" />
          )}
          <div className="relative z-10 flex items-center gap-2 min-w-0">
            <Ruler size={14} className="text-orange-500 shrink-0" />
            <span className={`text-xs font-semibold truncate ${isLight ? 'text-slate-800' : 'text-slate-100'}`}>
              Alto y Profundidad
            </span>
          </div>
          <div className="relative z-10 flex items-center gap-1.5 shrink-0">
            <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-semibold ${
              isLight ? 'bg-slate-100 text-slate-500' : 'bg-white/10 text-slate-400'
            }`}>
              <Lock size={9} />
              Ancho fijo
            </span>
            {openSections.dimensions ? <ChevronDown size={14} className="text-orange-500" /> : <ChevronRight size={14} className={hoveredBatchSection === 'dimensions' ? 'text-orange-500' : 'text-slate-400'} />}
          </div>
        </button>

        {openSections.dimensions && (
          <div className={`p-3 border-t flex flex-col gap-3.5 ${isLight ? 'border-slate-100' : 'border-white/10'}`}>
            {/* ALTO TOTAL EN BLOQUE */}
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className={`text-[11px] font-semibold ${isLight ? 'text-slate-700' : 'text-slate-200'}`}>
                  Alto Total (mm)
                </span>
                <span className={`text-[10px] font-mono tabular-nums ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                  {groupConstraints.isUniformH
                    ? `${groupConstraints.curMinH} mm`
                    : `Mixto (${groupConstraints.curMinH}–${groupConstraints.curMaxH} mm)`}
                </span>
              </div>

              {groupConstraints.heightConflict ? (
                <div className={`p-2 rounded-lg border text-[10px] leading-snug flex items-start gap-1.5 ${
                  isLight ? 'bg-amber-50 border-amber-200 text-amber-900' : 'bg-amber-500/10 border-amber-500/30 text-amber-200'
                }`}>
                  <AlertTriangle size={13} className="text-amber-500 shrink-0 mt-0.5" />
                  <span>
                    Sin rango de alto común (mín. {groupConstraints.effectiveMinHeightMm} mm &gt; máx. {groupConstraints.effectiveMaxHeightMm} mm). Quita los módulos de distinta categoría para unificar el alto.
                  </span>
                </div>
              ) : (
                <>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => applyBatchHeightMm((groupConstraints.isUniformH ? groupConstraints.curMinH : heightSliderVal) - 10)}
                      className={`px-2 py-1 rounded-lg border text-xs font-bold cursor-pointer ${
                        isLight ? 'bg-slate-50 border-slate-200 hover:bg-slate-100 text-slate-700' : 'bg-white/5 border-white/10 hover:bg-white/10 text-slate-200'
                      }`}
                      title="Reducir 10 mm"
                    >
                      −10
                    </button>
                    <input
                      type="number"
                      value={heightInputText}
                      placeholder={groupConstraints.isUniformH ? String(groupConstraints.curMinH) : `${groupConstraints.curMinH}–${groupConstraints.curMaxH}`}
                      onFocus={() => {
                        heightFocusedRef.current = true;
                      }}
                      onChange={(e) => setHeightInputText(e.target.value)}
                      onBlur={() => {
                        heightFocusedRef.current = false;
                        const parsed = parseFloat(heightInputText);
                        if (Number.isFinite(parsed) && parsed > 0) {
                          applyBatchHeightMm(parsed);
                        } else {
                          setHeightInputText(groupConstraints.isUniformH ? String(groupConstraints.curMinH) : '');
                        }
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          (e.currentTarget as HTMLInputElement).blur();
                        }
                      }}
                      className={`flex-1 min-w-0 px-2 py-1 rounded-lg border text-xs font-mono font-semibold text-center ${
                        isLight
                          ? 'bg-white border-slate-200 text-slate-900 focus:border-orange-400 outline-none'
                          : 'bg-black/40 border-white/15 text-white focus:border-orange-500 outline-none'
                      }`}
                    />
                    <button
                      type="button"
                      onClick={() => applyBatchHeightMm((groupConstraints.isUniformH ? groupConstraints.curMaxH : heightSliderVal) + 10)}
                      className={`px-2 py-1 rounded-lg border text-xs font-bold cursor-pointer ${
                        isLight ? 'bg-slate-50 border-slate-200 hover:bg-slate-100 text-slate-700' : 'bg-white/5 border-white/10 hover:bg-white/10 text-slate-200'
                      }`}
                      title="Aumentar 10 mm"
                    >
                      +10
                    </button>
                  </div>
                  <input
                    type="range"
                    min={groupConstraints.sliderMinHeightMm}
                    max={groupConstraints.sliderMaxHeightMm}
                    step={5}
                    value={heightSliderVal}
                    onChange={(e) => applyBatchHeightMm(Number(e.target.value))}
                    className="w-full cursor-pointer accent-orange-500"
                  />
                  <div className={`flex items-center justify-between text-[9.5px] ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                    <span>Tope mín: <strong className="tabular-nums">{groupConstraints.effectiveMinHeightMm} mm</strong></span>
                    <span>Tope máx: <strong className="tabular-nums">{groupConstraints.effectiveMaxHeightMm} mm</strong></span>
                  </div>
                </>
              )}
            </div>

            <div className={`h-px ${isLight ? 'bg-slate-100' : 'bg-white/10'}`} />

            {/* PROFUNDIDAD EN BLOQUE */}
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className={`text-[11px] font-semibold ${isLight ? 'text-slate-700' : 'text-slate-200'}`}>
                  Profundidad (mm)
                </span>
                <span className={`text-[10px] font-mono tabular-nums ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                  {groupConstraints.isUniformD
                    ? `${groupConstraints.curMinD} mm`
                    : `Mixto (${groupConstraints.curMinD}–${groupConstraints.curMaxD} mm)`}
                </span>
              </div>

              {groupConstraints.depthConflict ? (
                <div className={`p-2 rounded-lg border text-[10px] leading-snug flex items-start gap-1.5 ${
                  isLight ? 'bg-amber-50 border-amber-200 text-amber-900' : 'bg-amber-500/10 border-amber-500/30 text-amber-200'
                }`}>
                  <AlertTriangle size={13} className="text-amber-500 shrink-0 mt-0.5" />
                  <span>
                    Sin profundidad común válida (mín. {groupConstraints.effectiveMinDepthMm} mm &gt; máx. {groupConstraints.effectiveMaxDepthMm} mm). Quita el módulo con profundidad fija para continuar.
                  </span>
                </div>
              ) : (
                <>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => applyBatchDepthMm((groupConstraints.isUniformD ? groupConstraints.curMinD : depthSliderVal) - 10)}
                      className={`px-2 py-1 rounded-lg border text-xs font-bold cursor-pointer ${
                        isLight ? 'bg-slate-50 border-slate-200 hover:bg-slate-100 text-slate-700' : 'bg-white/5 border-white/10 hover:bg-white/10 text-slate-200'
                      }`}
                      title="Reducir 10 mm"
                    >
                      −10
                    </button>
                    <input
                      type="number"
                      value={depthInputText}
                      placeholder={groupConstraints.isUniformD ? String(groupConstraints.curMinD) : `${groupConstraints.curMinD}–${groupConstraints.curMaxD}`}
                      onFocus={() => {
                        depthFocusedRef.current = true;
                      }}
                      onChange={(e) => setDepthInputText(e.target.value)}
                      onBlur={() => {
                        depthFocusedRef.current = false;
                        const parsed = parseFloat(depthInputText);
                        if (Number.isFinite(parsed) && parsed > 0) {
                          applyBatchDepthMm(parsed);
                        } else {
                          setDepthInputText(groupConstraints.isUniformD ? String(groupConstraints.curMinD) : '');
                        }
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          (e.currentTarget as HTMLInputElement).blur();
                        }
                      }}
                      className={`flex-1 min-w-0 px-2 py-1 rounded-lg border text-xs font-mono font-semibold text-center ${
                        isLight
                          ? 'bg-white border-slate-200 text-slate-900 focus:border-orange-400 outline-none'
                          : 'bg-black/40 border-white/15 text-white focus:border-orange-500 outline-none'
                      }`}
                    />
                    <button
                      type="button"
                      onClick={() => applyBatchDepthMm((groupConstraints.isUniformD ? groupConstraints.curMaxD : depthSliderVal) + 10)}
                      className={`px-2 py-1 rounded-lg border text-xs font-bold cursor-pointer ${
                        isLight ? 'bg-slate-50 border-slate-200 hover:bg-slate-100 text-slate-700' : 'bg-white/5 border-white/10 hover:bg-white/10 text-slate-200'
                      }`}
                      title="Aumentar 10 mm"
                    >
                      +10
                    </button>
                  </div>
                  <input
                    type="range"
                    min={groupConstraints.sliderMinDepthMm}
                    max={groupConstraints.sliderMaxDepthMm}
                    step={5}
                    value={depthSliderVal}
                    onChange={(e) => applyBatchDepthMm(Number(e.target.value))}
                    className="w-full cursor-pointer accent-orange-500"
                  />
                  <div className={`flex items-center justify-between text-[9.5px] ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                    <span>Tope mín: <strong className="tabular-nums">{groupConstraints.effectiveMinDepthMm} mm</strong></span>
                    <span>Tope máx: <strong className="tabular-nums">{groupConstraints.effectiveMaxDepthMm} mm</strong></span>
                  </div>
                  {groupConstraints.effectiveMinDepthMm > groupConstraints.sliderMinDepthMm && (
                    <div className={`text-[9.5px] leading-snug px-2 py-1 rounded-md border ${
                      isLight ? 'bg-amber-50/70 border-amber-200/80 text-amber-800' : 'bg-amber-500/10 border-amber-500/25 text-amber-300'
                    }`}>
                      Límite activo: <strong>MOD {groupConstraints.limitingMinDepth[0]?.modNumber}</strong> ({groupConstraints.limitingMinDepth[0]?.minDepthReason})
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        )}
      </div>

      {/* SECCIÓN 2: MOVER EN BLOQUE (SIN ROTACIÓN) */}
      <div className={sectionCardCls}>
        <button
          type="button"
          onMouseEnter={() => setHoveredBatchSection('move')}
          onClick={() => setOpenSections((s) => ({ ...s, move: !s.move }))}
          className="relative w-full px-3 py-2.5 flex items-center justify-between gap-2 text-left cursor-pointer transition-colors"
        >
          {hoveredBatchSection === 'move' && (
            <LiquidGlassPill layoutId="multi-select-acc-glass-pill" isLight={isLight} insetClass="inset-0.5" spring="accordion" />
          )}
          <div className="relative z-10 flex items-center gap-2 min-w-0">
            <Move3D size={14} className="text-orange-500 shrink-0" />
            <span className={`text-xs font-semibold truncate ${isLight ? 'text-slate-800' : 'text-slate-100'}`}>
              Mover en Bloque
            </span>
          </div>
          {openSections.move ? <ChevronDown size={14} className="relative z-10 text-orange-500" /> : <ChevronRight size={14} className={`relative z-10 ${hoveredBatchSection === 'move' ? 'text-orange-500' : 'text-slate-400'}`} />}
        </button>

        {openSections.move && (
          <div className={`p-3 border-t flex flex-col gap-2.5 ${isLight ? 'border-slate-100' : 'border-white/10'}`}>
            <p className={`text-[10.5px] leading-snug ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
              Arrastra cualquier mueble seleccionado en el visor 3D/2D o desplaza el bloque con precisión:
            </p>
            <div className="flex items-center justify-between gap-1.5">
              <span className={`text-[10px] font-semibold uppercase tracking-wider ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                Paso
              </span>
              <div className="flex items-center gap-1">
                {[1, 5, 10].map((step) => (
                  <button
                    key={step}
                    type="button"
                    onClick={() => setMoveStepCm(step)}
                    className={`px-2 py-0.5 rounded-md text-[10px] font-semibold cursor-pointer transition-colors ${
                      moveStepCm === step
                        ? 'bg-orange-500 text-white'
                        : isLight
                          ? 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                          : 'bg-white/10 text-slate-300 hover:bg-white/20'
                    }`}
                  >
                    {step} cm
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-1.5 max-w-[168px] mx-auto w-full">
              <div />
              <button
                type="button"
                onClick={() => handleBatchNudge(0, -moveStepCm)}
                className={`p-2 rounded-lg border flex items-center justify-center cursor-pointer transition-colors ${
                  !canNudgeDir(0, -moveStepCm)
                    ? isLight
                      ? 'bg-slate-100/80 border-slate-200/80 text-slate-400 opacity-45'
                      : 'bg-white/[0.02] border-white/5 text-slate-500 opacity-45'
                    : isLight
                      ? 'bg-slate-50 border-slate-200 hover:bg-orange-50 hover:border-orange-300 text-slate-700'
                      : 'bg-white/5 border-white/10 hover:bg-orange-500/20 text-slate-200'
                }`}
                title={canNudgeDir(0, -moveStepCm) ? `Mover -Z (${moveStepCm} cm)` : 'Dirección bloqueada: muebles anclados a muro'}
              >
                <ArrowUp size={14} />
              </button>
              <div />
              <button
                type="button"
                onClick={() => handleBatchNudge(-moveStepCm, 0)}
                className={`p-2 rounded-lg border flex items-center justify-center cursor-pointer transition-colors ${
                  !canNudgeDir(-moveStepCm, 0)
                    ? isLight
                      ? 'bg-slate-100/80 border-slate-200/80 text-slate-400 opacity-45'
                      : 'bg-white/[0.02] border-white/5 text-slate-500 opacity-45'
                    : isLight
                      ? 'bg-slate-50 border-slate-200 hover:bg-orange-50 hover:border-orange-300 text-slate-700'
                      : 'bg-white/5 border-white/10 hover:bg-orange-500/20 text-slate-200'
                }`}
                title={canNudgeDir(-moveStepCm, 0) ? `Mover Izquierda -X (${moveStepCm} cm)` : 'Dirección bloqueada: muebles anclados a muro'}
              >
                <ArrowLeft size={14} />
              </button>
              <div className={`rounded-lg flex items-center justify-center text-[9.5px] font-mono font-bold ${
                isLight ? 'bg-slate-100 text-slate-500' : 'bg-white/5 text-slate-400'
              }`}>
                {moveStepCm}cm
              </div>
              <button
                type="button"
                onClick={() => handleBatchNudge(moveStepCm, 0)}
                className={`p-2 rounded-lg border flex items-center justify-center cursor-pointer transition-colors ${
                  !canNudgeDir(moveStepCm, 0)
                    ? isLight
                      ? 'bg-slate-100/80 border-slate-200/80 text-slate-400 opacity-45'
                      : 'bg-white/[0.02] border-white/5 text-slate-500 opacity-45'
                    : isLight
                      ? 'bg-slate-50 border-slate-200 hover:bg-orange-50 hover:border-orange-300 text-slate-700'
                      : 'bg-white/5 border-white/10 hover:bg-orange-500/20 text-slate-200'
                }`}
                title={canNudgeDir(moveStepCm, 0) ? `Mover Derecha +X (${moveStepCm} cm)` : 'Dirección bloqueada: muebles anclados a muro'}
              >
                <ArrowRight size={14} />
              </button>
              <div />
              <button
                type="button"
                onClick={() => handleBatchNudge(0, moveStepCm)}
                className={`p-2 rounded-lg border flex items-center justify-center cursor-pointer transition-colors ${
                  !canNudgeDir(0, moveStepCm)
                    ? isLight
                      ? 'bg-slate-100/80 border-slate-200/80 text-slate-400 opacity-45'
                      : 'bg-white/[0.02] border-white/5 text-slate-500 opacity-45'
                    : isLight
                      ? 'bg-slate-50 border-slate-200 hover:bg-orange-50 hover:border-orange-300 text-slate-700'
                      : 'bg-white/5 border-white/10 hover:bg-orange-500/20 text-slate-200'
                }`}
                title={canNudgeDir(0, moveStepCm) ? `Mover +Z (${moveStepCm} cm)` : 'Dirección bloqueada: muebles anclados a muro'}
              >
                <ArrowDown size={14} />
              </button>
              <div />
            </div>

            {groupMoveConstraint.mode === 'wall_axis' && (
              <p className={`text-[9.5px] leading-snug text-center ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                Desplazamiento restringido a lo largo del muro (muebles anclados).
              </p>
            )}
            {groupMoveConstraint.mode === 'conflict' && (
              <p className={`text-[9.5px] leading-snug text-center ${isLight ? 'text-amber-700' : 'text-amber-300'}`}>
                Selección en muros de distinta orientación: selecciona módulos de un mismo muro para moverlos.
              </p>
            )}

            {hasWallSelected && (
              <div className={`pt-2 border-t flex items-center justify-between gap-2 ${isLight ? 'border-slate-100' : 'border-white/10'}`}>
                <span className={`text-[10.5px] font-semibold ${isLight ? 'text-slate-600' : 'text-slate-300'}`}>
                  Altura Aéreos (Y)
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => handleBatchWallElevation(-moveStepCm)}
                    className={`px-2 py-1 rounded-lg border text-[10.5px] font-semibold cursor-pointer ${
                      isLight ? 'bg-slate-50 border-slate-200 hover:bg-slate-100 text-slate-700' : 'bg-white/5 border-white/10 hover:bg-white/10 text-slate-200'
                    }`}
                  >
                    Bajar −{moveStepCm}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleBatchWallElevation(moveStepCm)}
                    className={`px-2 py-1 rounded-lg border text-[10.5px] font-semibold cursor-pointer ${
                      isLight ? 'bg-slate-50 border-slate-200 hover:bg-slate-100 text-slate-700' : 'bg-white/5 border-white/10 hover:bg-white/10 text-slate-200'
                    }`}
                  >
                    Subir +{moveStepCm}
                  </button>
                </div>
              </div>
            )}

            {moveError && (
              <div className={`p-2 rounded-lg border text-[10px] font-medium flex items-center gap-1.5 ${
                isLight ? 'bg-rose-50 border-rose-200 text-rose-700' : 'bg-rose-500/15 border-rose-500/30 text-rose-200'
              }`}>
                <AlertTriangle size={12} className="text-rose-500 shrink-0" />
                <span>{moveError}</span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* SECCIÓN 3: ACABADOS Y MATERIALES EN BLOQUE */}
      <div className={sectionCardCls}>
        <button
          type="button"
          onMouseEnter={() => setHoveredBatchSection('finishes')}
          onClick={() => setOpenSections((s) => ({ ...s, finishes: !s.finishes }))}
          className="relative w-full px-3 py-2.5 flex items-center justify-between gap-2 text-left cursor-pointer transition-colors"
        >
          {hoveredBatchSection === 'finishes' && (
            <LiquidGlassPill layoutId="multi-select-acc-glass-pill" isLight={isLight} insetClass="inset-0.5" spring="accordion" />
          )}
          <div className="relative z-10 flex items-center gap-2 min-w-0">
            <Palette size={14} className="text-orange-500 shrink-0" />
            <span className={`text-xs font-semibold truncate ${isLight ? 'text-slate-800' : 'text-slate-100'}`}>
              Acabados en Bloque
            </span>
          </div>
          {openSections.finishes ? <ChevronDown size={14} className="relative z-10 text-orange-500" /> : <ChevronRight size={14} className={`relative z-10 ${hoveredBatchSection === 'finishes' ? 'text-orange-500' : 'text-slate-400'}`} />}
        </button>

        {openSections.finishes && (
          <div className={`p-2.5 border-t flex flex-col gap-2.5 ${isLight ? 'border-slate-100' : 'border-white/10'}`}>
            <div className="flex flex-col gap-1.5">
              <span className={`text-[10.5px] font-semibold ${isLight ? 'text-slate-700' : 'text-slate-200'}`}>
                Zona a modificar ({selectedEntries.length} seleccionados):
              </span>
              <div className="flex flex-wrap gap-1">
                {BATCH_FINISH_PART_LABELS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setBatchPart(item.id)}
                    className={`px-2 py-1 rounded-lg text-[10px] font-semibold cursor-pointer transition-colors ${
                      batchPart === item.id
                        ? 'bg-orange-500 text-white'
                        : isLight
                          ? 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                          : 'bg-white/10 text-slate-300 hover:bg-white/20'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            <TexturesSection
              onSelectTexture={handleBatchTextureSelect}
              title={`Aplicar a: ${BATCH_FINISH_PART_LABELS.find((p) => p.id === batchPart)?.label || 'Todo'}`}
              badgeText={`${selectedEntries.length} módulos`}
              isLight={isLight}
              hidePartSelector={true}
              activePart={batchPart as any}
              selectedColorUrl={batchSelectedColorUrl}
            />
          </div>
        )}
      </div>

      {/* SECCIÓN 4: OTRAS PROPIEDADES EN BLOQUE (VETA, TIRADORES, APERTURA, HPL) */}
      <div className={sectionCardCls}>
        <button
          type="button"
          onMouseEnter={() => setHoveredBatchSection('extras')}
          onClick={() => setOpenSections((s) => ({ ...s, extras: !s.extras }))}
          className="relative w-full px-3 py-2.5 flex items-center justify-between gap-2 text-left cursor-pointer transition-colors"
        >
          {hoveredBatchSection === 'extras' && (
            <LiquidGlassPill layoutId="multi-select-acc-glass-pill" isLight={isLight} insetClass="inset-0.5" spring="accordion" />
          )}
          <div className="relative z-10 flex items-center gap-2 min-w-0">
            <Sliders size={14} className="text-orange-500 shrink-0" />
            <span className={`text-xs font-semibold truncate ${isLight ? 'text-slate-800' : 'text-slate-100'}`}>
              Veta, Tiradores y Apertura
            </span>
          </div>
          {openSections.extras ? <ChevronDown size={14} className="relative z-10 text-orange-500" /> : <ChevronRight size={14} className={`relative z-10 ${hoveredBatchSection === 'extras' ? 'text-orange-500' : 'text-slate-400'}`} />}
        </button>

        {openSections.extras && (
          <div className={`p-3 border-t flex flex-col gap-3 ${isLight ? 'border-slate-100' : 'border-white/10'}`}>
            {/* Dirección de Veta */}
            <div className="flex flex-col gap-1.5">
              <span className={`text-[10.5px] font-semibold ${isLight ? 'text-slate-700' : 'text-slate-200'}`}>
                Dirección de Veta
              </span>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    updateCabinetsBatch(selectedCabinetIds, {
                      grainDirection: 'vertical',
                      grainElements: {},
                    })
                  }
                  className={`py-1.5 px-2 rounded-lg border text-[11px] font-semibold cursor-pointer transition-colors ${
                    isLight ? 'bg-slate-50 border-slate-200 hover:border-orange-400 text-slate-700' : 'bg-white/5 border-white/10 hover:border-orange-500 text-slate-200'
                  }`}
                >
                  Vertical
                </button>
                <button
                  type="button"
                  onClick={() =>
                    updateCabinetsBatch(selectedCabinetIds, {
                      grainDirection: 'horizontal',
                      grainElements: {},
                    })
                  }
                  className={`py-1.5 px-2 rounded-lg border text-[11px] font-semibold cursor-pointer transition-colors ${
                    isLight ? 'bg-slate-50 border-slate-200 hover:border-orange-400 text-slate-700' : 'bg-white/5 border-white/10 hover:border-orange-500 text-slate-200'
                  }`}
                >
                  Horizontal
                </button>
              </div>
            </div>

            {/* Apertura Puertas y Cajones */}
            <div className="flex flex-col gap-1.5">
              <span className={`text-[10.5px] font-semibold ${isLight ? 'text-slate-700' : 'text-slate-200'}`}>
                Puertas y Cajones
              </span>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    updateCabinetsBatch(selectedCabinetIds, {
                      isOpen: true,
                      openElements: {},
                    })
                  }
                  className={`py-1.5 px-2 rounded-lg border text-[11px] font-semibold cursor-pointer transition-colors ${
                    isLight ? 'bg-slate-50 border-slate-200 hover:border-orange-400 text-slate-700' : 'bg-white/5 border-white/10 hover:border-orange-500 text-slate-200'
                  }`}
                >
                  Abrir Todos
                </button>
                <button
                  type="button"
                  onClick={() =>
                    updateCabinetsBatch(selectedCabinetIds, {
                      isOpen: false,
                      openElements: {},
                    })
                  }
                  className={`py-1.5 px-2 rounded-lg border text-[11px] font-semibold cursor-pointer transition-colors ${
                    isLight ? 'bg-slate-50 border-slate-200 hover:border-orange-400 text-slate-700' : 'bg-white/5 border-white/10 hover:border-orange-500 text-slate-200'
                  }`}
                >
                  Cerrar Todos
                </button>
              </div>
            </div>

            {/* Tiradores del Grupo */}
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <span className={`text-[10.5px] font-semibold ${isLight ? 'text-slate-700' : 'text-slate-200'}`}>
                  Tiradores del Grupo
                </span>
                <button
                  type="button"
                  onClick={() => updateCabinetsBatch(selectedCabinetIds, { handleConfig: undefined })}
                  className="text-[10px] text-orange-500 hover:underline font-semibold cursor-pointer"
                >
                  Usar global
                </button>
              </div>
              <div className="grid grid-cols-2 gap-1">
                {HANDLE_CATALOG.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => applyBatchHandleModel(item.id)}
                    className={`px-2 py-1 rounded-lg border text-[10px] font-medium truncate text-left cursor-pointer transition-colors ${
                      isLight ? 'bg-slate-50 border-slate-200 hover:border-orange-400 text-slate-700' : 'bg-white/5 border-white/10 hover:border-orange-500 text-slate-200'
                    }`}
                  >
                    {item.name}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap gap-1 pt-0.5">
                {(['negro', 'aluminio', 'acero', 'dorado', 'bronce', 'blanco'] as HandleFinish[]).map((fin) => (
                  <button
                    key={fin}
                    type="button"
                    onClick={() => applyBatchHandleFinish(fin)}
                    className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border text-[9.5px] font-medium cursor-pointer ${
                      isLight ? 'bg-white border-slate-200 hover:border-orange-400 text-slate-700' : 'bg-white/5 border-white/10 hover:border-orange-500 text-slate-200'
                    }`}
                    title={`Aplicar acabado ${FINISH_LABELS[fin] || fin}`}
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-full border border-black/20 shrink-0"
                      style={{ backgroundColor: FINISH_HEX[fin] || '#333' }}
                    />
                    <span>{FINISH_LABELS[fin] || fin}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Balanceador HPL */}
            <div className="flex flex-col gap-1.5">
              <span className={`text-[10.5px] font-semibold ${isLight ? 'text-slate-700' : 'text-slate-200'}`}>
                Balanceador HPL
              </span>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => updateCabinetsBatch(selectedCabinetIds, { hplBalancer: true })}
                  className={`py-1.5 px-2 rounded-lg border text-[11px] font-semibold cursor-pointer transition-colors ${
                    isLight ? 'bg-slate-50 border-slate-200 hover:border-orange-400 text-slate-700' : 'bg-white/5 border-white/10 hover:border-orange-500 text-slate-200'
                  }`}
                >
                  Activar
                </button>
                <button
                  type="button"
                  onClick={() => updateCabinetsBatch(selectedCabinetIds, { hplBalancer: false })}
                  className={`py-1.5 px-2 rounded-lg border text-[11px] font-semibold cursor-pointer transition-colors ${
                    isLight ? 'bg-slate-50 border-slate-200 hover:border-orange-400 text-slate-700' : 'bg-white/5 border-white/10 hover:border-orange-500 text-slate-200'
                  }`}
                >
                  Desactivar
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* ELIMINAR EN BLOQUE */}
      <button
        type="button"
        onClick={() => removeCabinetsBatch(selectedCabinetIds)}
        className={`w-full py-2 px-3 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
          isLight
            ? 'bg-rose-50 hover:bg-rose-100 border-rose-200 text-rose-700'
            : 'bg-rose-500/15 hover:bg-rose-500/25 border-rose-500/35 text-rose-300'
        }`}
      >
        <Trash2 size={13} />
        <span>Eliminar {selectedEntries.length} muebles seleccionados</span>
      </button>
    </div>
  );
}

