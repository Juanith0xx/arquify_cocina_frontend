import React, { useState } from 'react';
import { useKitchenStore } from '../../store/kitchenStore';
import { useAdminStore } from '../../store/adminStore';
import { 
  Layers, 
  Check, 
  Lock, 
  Info, 
  ChevronDown, 
  ChevronUp, 
  Sparkles,
  Palette,
  Sliders,
  ArrowUpDown,
  ArrowLeftRight
} from 'lucide-react';
import { DottedDepthSlider } from './DottedDepthSlider';
import { resolveRibbedCladdingSpec, getRibbedPreviewUrl } from '../../utils/ribbedCladdingTextures';

const DEFAULT_TEXTURES = [
  { id: 'def_mas_blanco', name: 'Masisa Blanco', url: '#FFFFFF', brand: 'Masisa' },
  { id: 'def_mas_negro', name: 'Masisa Negro', url: '#171717', brand: 'Masisa' }
];

export function IslandBackPanelConfigSection({ isLight = false }: { isLight?: boolean }) {
  const {
    islandBackConfig,
    setIslandBackConfig,
    countertopConfig,
    qstoneCatalog,
    cabinets,
    setShowSocle,
    socleHeight = 10
  } = useKitchenStore();

  const [showTexturePicker, setShowTexturePicker] = useState(false);
  const [pickerTab, setPickerTab] = useState<'abet' | 'masisa' | 'ripados' | 'all'>('abet');
  const [showStepReturnPicker, setShowStepReturnPicker] = useState(false);
  const [stepReturnPickerTab, setStepReturnPickerTab] = useState<'abet' | 'masisa' | 'all'>('abet');
  const adminTextures = useAdminStore((s) => s.textures);

  // Verificar si hay muebles de isla en la escena
  const hasIslands = cabinets.some((c) => c.type === 'island');

  const selectedProduct = qstoneCatalog.find(
    (p) => p.id === countertopConfig.selectedProductId
  ) || qstoneCatalog[0];

  // Catálogo unificado de texturas del configurador
  const activeApprovedAdminTextures = (adminTextures || [])
    .filter((t) => t.active && (t.approvalStatus === 'approved' || !t.approvalStatus) && t.category !== 'cubiertas_madera' && t.category !== 'piedras_marmoles')
    .map((t) => {
      const ribbedSpec = t.category === 'revestimientos_ripados' ? resolveRibbedCladdingSpec(t.id, adminTextures) : null;
      const rawUrl = t.url || t.previewUrl || '';
      const effectiveUrl =
        ribbedSpec && (!rawUrl || rawUrl === '#CCCCCC' || rawUrl === t.id)
          ? getRibbedPreviewUrl(ribbedSpec.id)
          : (rawUrl || '#CCCCCC');
      const fullName = `${t.brand ? t.brand + ' ' : ''}${t.name}`;
      return {
        id: t.id,
        rawName: t.name,
        name: fullName,
        shortName: ribbedSpec ? ribbedSpec.name.replace(/^Tableado\s+/i, '').trim() : fullName,
        code: t.code,
        url: effectiveUrl,
        category: t.category,
        brand: t.brand || t.providerName,
        providerName: t.providerName,
        finish: t.finish,
        thicknessMm: t.thicknessMm || (t.category === 'hpl_autor' ? 0.9 : (t.name.includes('15') ? 15 : 18)),
        ribbedSpec,
      };
    });

  const getDisplayFinishName = (tex: any): string => {
    if (!tex) return '';
    if (tex.ribbedSpec?.name) {
      return String(tex.ribbedSpec.name).replace(/^Tableado\s+/i, '').trim();
    }
    const base = String(tex.rawName || tex.name || '').trim();
    if (!base) return '';
    const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const candidatePrefixes = [
      tex.brand,
      tex.providerName,
      'Masisa Chile',
      'Masisa',
      'Arauco / Vesto',
      'Arauco Soluciones',
      'Arauco',
      'Vesto',
      'Rehau Rauvisio',
      'Rauvisio',
      'Rehau',
      'Abet Laminati',
      'Abet',
    ]
      .filter((p): p is string => Boolean(p && p.trim()))
      .sort((a, b) => b.length - a.length);

    let cleaned = base;
    let changed = true;
    while (changed) {
      changed = false;
      for (const prefix of candidatePrefixes) {
        const regex = new RegExp(`^${escapeRegExp(prefix.trim())}(?:\\s*[-–—:/|·]+\\s*|\\s+)`, 'i');
        if (regex.test(cleaned)) {
          cleaned = cleaned.replace(regex, '').trim();
          changed = true;
          break;
        }
      }
    }
    return cleaned || base;
  };

  const combinedMap = new Map<string, any>();
  DEFAULT_TEXTURES.forEach((t) => combinedMap.set(t.id, t));
  activeApprovedAdminTextures.forEach((t) => combinedMap.set(t.id, t));
  const allTextures = Array.from(combinedMap.values());

  const ribbedTextures = allTextures.filter((t) => t.category === 'revestimientos_ripados');
  const nonRibbedTextures = allTextures.filter((t) => t.category !== 'revestimientos_ripados');

  const masisaTextures = nonRibbedTextures.filter(
    (t) => t.name.toLowerCase().includes('masisa') || t.brand?.toLowerCase() === 'masisa'
  );
  const abetTextures = nonRibbedTextures.filter((t) => {
    const n = t.name.toLowerCase();
    return (
      n.includes('abet') ||
      n.includes('laminati') ||
      n.includes('hpl') ||
      t.category === 'hpl_autor' ||
      t.brand?.toLowerCase() === 'abet laminati'
    );
  });
  const otherTextures = nonRibbedTextures.filter((t) => {
    const n = t.name.toLowerCase();
    const isMasisa = n.includes('masisa') || t.brand?.toLowerCase() === 'masisa';
    const isAbet =
      n.includes('abet') ||
      n.includes('laminati') ||
      n.includes('hpl') ||
      t.category === 'hpl_autor' ||
      t.brand?.toLowerCase() === 'abet laminati';
    return !isMasisa && !isAbet;
  });

  const displayedTextures =
    pickerTab === 'abet'
      ? abetTextures
      : pickerTab === 'masisa'
        ? masisaTextures
        : pickerTab === 'ripados'
          ? ribbedTextures
          : allTextures;

  const stepReturnDisplayedTextures =
    stepReturnPickerTab === 'abet'
      ? abetTextures
      : stepReturnPickerTab === 'masisa'
        ? masisaTextures
        : nonRibbedTextures;

  const activeRibbedSpec = resolveRibbedCladdingSpec(islandBackConfig.decorativeColor, adminTextures);

  const isCountertopMat = islandBackConfig.materialType === 'countertop';

  // Referencias de profundidad para laterales decorativos y detección de profundidades mixtas en isla
  const islandCabinets = cabinets.filter((c) => c.type === 'island');
  const islandDepths = islandCabinets.map((c) => c.depth || 60);
  const minDepth = islandDepths.length > 0 ? Math.max(...islandDepths) : 60;
  const hasMixedIslandDepth =
    islandDepths.length >= 2 &&
    Math.max(...islandDepths) - Math.min(...islandDepths) > 0.5;
  const steppedLayoutMode = islandBackConfig.steppedLayoutMode || 'stepped';
  const stepReturnMaterialMode = islandBackConfig.stepReturnMaterialMode || 'same_as_back';
  const stepReturnColor =
    islandBackConfig.stepReturnDecorativeColor || islandBackConfig.decorativeColor || '#FFFFFF';
  const stepReturnMat =
    islandBackConfig.stepReturnDecorativeMaterial || islandBackConfig.decorativeMaterial || 'melamina';

  const runOverrides = countertopConfig.runOverrides;
  const runBackOverride = runOverrides
    ? Object.keys(runOverrides)
        .filter((runId) => runId.startsWith('ISL-'))
        .map((runId) => runOverrides[runId]?.overhangBackCm)
        .find((val): val is number => val !== undefined)
    : undefined;
  const overhang =
    runBackOverride ??
    countertopConfig.islandOverhangBackCm ??
    countertopConfig.islandOverhangCm ??
    30;
  const maxDepth = minDepth + overhang;
  const currentSideDepth = islandBackConfig.sideDepthCm ?? minDepth;

  const handleSelectTexture = (url: string, name: string, category?: string) => {
    const nameLower = name.toLowerCase();
    const isHPL = nameLower.includes('abet') || nameLower.includes('hpl') || nameLower.includes('laminati');
    const isRibbed = category === 'revestimientos_ripados' || Boolean(resolveRibbedCladdingSpec(url, adminTextures));
    setIslandBackConfig({
      decorativeColor: url,
      decorativeMaterial: isHPL ? 'hpl' : 'melamina',
      materialType: 'decorative',
      ...(isRibbed ? { grainDirection: 'vertical' } : {}),
    });
  };

  const handleSelectStepReturnTexture = (url: string, name: string) => {
    const nameLower = name.toLowerCase();
    const isHPL = nameLower.includes('abet') || nameLower.includes('hpl') || nameLower.includes('laminati');
    setIslandBackConfig({
      stepReturnMaterialMode: 'decorative',
      stepReturnDecorativeColor: url,
      stepReturnDecorativeMaterial: isHPL ? 'hpl' : 'melamina',
    });
  };

  return (
    <section
      className={`rounded-2xl border p-4 shadow-xs space-y-3 transition-all ${
        isLight
          ? 'bg-white border-slate-200'
          : 'bg-zinc-900 border-white/10'
      }`}
      data-purpose="island-panel-setting"
    >
      {/* Header con Switch Principal */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div
            className={`p-2 rounded-xl shrink-0 border ${
              islandBackConfig.enabled
                ? isLight
                  ? 'bg-orange-500/10 border-orange-300/70 text-orange-600'
                  : 'bg-orange-500/20 border-orange-500/40 text-orange-400'
                : isLight
                  ? 'bg-slate-100 border-slate-200/80 text-slate-500'
                  : 'bg-white/10 border-white/10 text-slate-400'
            }`}
          >
            <Layers size={16} strokeWidth={1.75} />
          </div>
          <div>
            <h3
              className={`text-xs font-semibold leading-snug ${
                isLight ? 'text-slate-900' : 'text-white'
              }`}
            >
              Placa trasera exterior isla
            </h3>
            <p
              className={`text-[11px] leading-normal ${
                isLight ? 'text-slate-500' : 'text-slate-400'
              }`}
            >
              Revestimiento adosado (no afecta fondo)
            </p>
          </div>
        </div>

        <button
          onClick={() => setIslandBackConfig({ enabled: !islandBackConfig.enabled })}
          className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
            islandBackConfig.enabled ? 'bg-orange-500' : isLight ? 'bg-slate-300' : 'bg-white/20'
          }`}
          role="switch"
          aria-checked={islandBackConfig.enabled}
          title={islandBackConfig.enabled ? 'Desactivar placa exterior' : 'Activar placa exterior'}
        >
          <span
            className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${
              islandBackConfig.enabled ? 'translate-x-5' : 'translate-x-0'
            }`}
          />
        </button>
      </div>

      <aside
        className={`flex gap-2.5 p-3 rounded-xl border text-xs leading-relaxed ${
          isLight
            ? 'bg-amber-50/70 border-amber-200/60 text-amber-900'
            : 'bg-amber-950/30 border-amber-500/30 text-amber-300'
        }`}
      >
        <Info size={16} className="text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
        <p>
          Esta placa de revestimiento aplica <strong className="font-semibold">exclusivamente a módulos tipo Isla</strong> para ocultar uniones y patas por detrás. No afecta a muebles adosados a muro o aéreos.
        </p>
      </aside>

      {/* Configuración detallada cuando está habilitado */}
      {islandBackConfig.enabled && (
        <div className="flex flex-col gap-4 mt-4 pt-3.5 border-t border-slate-200 dark:border-white/10">
          {/* 1. Selector de Tipo de Material */}
          <div>
            <label
              className={`block text-[11px] uppercase tracking-wider font-bold mb-2 ${
                isLight ? 'text-slate-700' : 'text-slate-300'
              }`}
            >
              1. Material del Panel Trasero:
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => setIslandBackConfig({ materialType: 'decorative' })}
                className={`flex flex-col items-start p-2.5 rounded-lg border text-left transition-all cursor-pointer ${
                  !isCountertopMat
                    ? 'border-orange-500 bg-orange-500/10 shadow-sm'
                    : isLight
                      ? 'bg-white border-slate-300 hover:border-slate-400'
                      : 'bg-white/5 border-white/10 hover:border-white/20'
                }`}
              >
                <div className="flex items-center justify-between w-full mb-1">
                  <span
                    className={`text-xs font-bold uppercase tracking-wider ${
                      !isCountertopMat
                        ? isLight
                          ? 'text-orange-700'
                          : 'text-orange-400'
                        : isLight
                          ? 'text-slate-800'
                          : 'text-slate-200'
                    }`}
                  >
                    Decorativo
                  </span>
                  {!isCountertopMat && (
                    <div className="w-4 h-4 rounded-full bg-orange-500 text-black flex items-center justify-center">
                      <Check size={10} strokeWidth={3} />
                    </div>
                  )}
                </div>
                <span
                  className={`text-[10px] leading-tight ${
                    isLight ? 'text-slate-500' : 'text-slate-400'
                  }`}
                >
                  Melamina o HPL del configurador
                </span>
              </button>

              <button
                onClick={() =>
                  setIslandBackConfig({
                    materialType: 'countertop',
                    heightMode: 'to_floor', // Forzar hasta el piso
                  })
                }
                className={`flex flex-col items-start p-2.5 rounded-lg border text-left transition-all cursor-pointer ${
                  isCountertopMat
                    ? 'border-orange-500 bg-orange-500/10 shadow-sm'
                    : isLight
                      ? 'bg-white border-slate-300 hover:border-slate-400'
                      : 'bg-white/5 border-white/10 hover:border-white/20'
                }`}
              >
                <div className="flex items-center justify-between w-full mb-1">
                  <div className="flex items-center gap-1.5">
                    <Sparkles size={13} className="text-cyan-500" />
                    <span
                      className={`text-xs font-bold uppercase tracking-wider ${
                        isCountertopMat
                          ? isLight
                            ? 'text-orange-700'
                            : 'text-orange-400'
                          : isLight
                            ? 'text-slate-800'
                            : 'text-slate-200'
                      }`}
                    >
                      Piedra Cubierta
                    </span>
                  </div>
                  {isCountertopMat && (
                    <div className="w-4 h-4 rounded-full bg-orange-500 text-black flex items-center justify-center">
                      <Check size={10} strokeWidth={3} />
                    </div>
                  )}
                </div>
                <span
                  className={`text-[10px] leading-tight ${
                    isLight ? 'text-slate-500' : 'text-slate-400'
                  }`}
                >
                  Mismo Cuarzo / Sinterizado Qstone
                </span>
              </button>
            </div>
          </div>

          {/* 2. Cota Vertical / Zócalo */}
          <div>
            <label
              className={`block text-[11px] uppercase tracking-wider font-bold mb-2 ${
                isLight ? 'text-slate-700' : 'text-slate-300'
              }`}
            >
              2. Altura y Encuentro Inferior (Zócalo):
            </label>

            {isCountertopMat ? (
              // Modo Cubierta: Solo "Hasta el piso (Sin zócalo)" permitido por criterio de diseño
              <div className="flex flex-col gap-2">
                <div className="grid grid-cols-2 gap-2">
                  <div
                    className={`flex items-center justify-between p-2.5 rounded-lg border border-orange-500/80 bg-orange-500/10 ${
                      isLight ? 'text-orange-800' : 'text-orange-300'
                    }`}
                  >
                    <div className="flex flex-col">
                      <span className="text-xs font-bold uppercase tracking-wider">
                        Hasta el Piso
                      </span>
                      <span className="text-[10px] opacity-80">Sin zócalo (Sella patas)</span>
                    </div>
                    <Check size={14} className="text-orange-500" strokeWidth={3} />
                  </div>

                  <div
                    className={`flex items-center justify-between p-2.5 rounded-lg border opacity-50 cursor-not-allowed ${
                      isLight
                        ? 'bg-slate-100 border-slate-300 text-slate-400'
                        : 'bg-white/5 border-white/10 text-slate-500'
                    }`}
                    title="Al seleccionar el material de cubierta, solo se permite la opción hasta el piso."
                  >
                    <div className="flex flex-col">
                      <span className="text-xs font-bold uppercase tracking-wider">
                        Con Zócalo
                      </span>
                      <span className="text-[10px]">No permitido en piedra</span>
                    </div>
                    <Lock size={13} className="text-slate-400" />
                  </div>
                </div>

                <div
                  className={`p-2.5 rounded-lg border flex items-start gap-2 ${
                    isLight
                      ? 'bg-cyan-50/70 border-cyan-300 text-cyan-900'
                      : 'bg-cyan-500/10 border-cyan-500/30 text-cyan-300'
                  }`}
                >
                  <Info size={14} className="shrink-0 mt-0.5" />
                  <p className="text-[11px] leading-relaxed">
                    <strong>Regla Técnica:</strong> Al utilizar el mismo material de la cubierta (Qstone), la terminación desciende obligatoriamente hasta el nivel de suelo para un encuentro monolítico y ocultar completamente las patas de nivelación.
                  </p>
                </div>
              </div>
            ) : (
              // Modo Decorativo: Permite elegir "Hasta el piso" o "Con zócalo"
              <div className="grid grid-cols-2 gap-2">
                <button
                  onClick={() => setIslandBackConfig({ heightMode: 'to_floor' })}
                  className={`flex flex-col items-start p-2.5 rounded-lg border text-left transition-all cursor-pointer ${
                    islandBackConfig.heightMode === 'to_floor'
                      ? 'border-orange-500 bg-orange-500/10 shadow-sm'
                      : isLight
                        ? 'bg-white border-slate-300 hover:border-slate-400'
                        : 'bg-white/5 border-white/10 hover:border-white/20'
                  }`}
                >
                  <div className="flex items-center justify-between w-full mb-1">
                    <span
                      className={`text-xs font-bold uppercase tracking-wider ${
                        islandBackConfig.heightMode === 'to_floor'
                          ? isLight
                            ? 'text-orange-700'
                            : 'text-orange-400'
                          : isLight
                            ? 'text-slate-800'
                            : 'text-slate-200'
                      }`}
                    >
                      Hasta el Piso
                    </span>
                    {islandBackConfig.heightMode === 'to_floor' && (
                      <Check size={12} className="text-orange-500" strokeWidth={3} />
                    )}
                  </div>
                  <span
                    className={`text-[10px] leading-tight ${
                      isLight ? 'text-slate-500' : 'text-slate-400'
                    }`}
                  >
                    Sin zócalo (Cubre patas)
                  </span>
                </button>

                <button
                  onClick={() => {
                    setIslandBackConfig({ heightMode: 'with_socle' });
                    setShowSocle(true);
                  }}
                  className={`flex flex-col items-start p-2.5 rounded-lg border text-left transition-all cursor-pointer ${
                    islandBackConfig.heightMode === 'with_socle'
                      ? 'border-orange-500 bg-orange-500/10 shadow-sm'
                      : isLight
                        ? 'bg-white border-slate-300 hover:border-slate-400'
                        : 'bg-white/5 border-white/10 hover:border-white/20'
                  }`}
                >
                  <div className="flex items-center justify-between w-full mb-1">
                    <span
                      className={`text-xs font-bold uppercase tracking-wider ${
                        islandBackConfig.heightMode === 'with_socle'
                          ? isLight
                            ? 'text-orange-700'
                            : 'text-orange-400'
                          : isLight
                            ? 'text-slate-800'
                            : 'text-slate-200'
                      }`}
                    >
                      Con Zócalo
                    </span>
                    {islandBackConfig.heightMode === 'with_socle' && (
                      <Check size={12} className="text-orange-500" strokeWidth={3} />
                    )}
                  </div>
                  <span
                    className={`text-[10px] leading-tight ${
                      isLight ? 'text-slate-500' : 'text-slate-400'
                    }`}
                  >
                    Línea zócalo {socleHeight} cm libre
                  </span>
                </button>
              </div>
            )}
          </div>

          {/* 3. Acabado Actual / Selector de Texturas */}
          <div>
            <label
              className={`block text-[11px] uppercase tracking-wider font-bold mb-2 ${
                isLight ? 'text-slate-700' : 'text-slate-300'
              }`}
            >
              3. Terminación Seleccionada:
            </label>

            {isCountertopMat ? (
              <div
                className={`p-3 rounded-xl border flex flex-col gap-2.5 ${
                  isLight
                    ? 'bg-white border-slate-300 shadow-sm'
                    : 'bg-white/5 border-white/10'
                }`}
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div
                    className="w-10 h-10 rounded-lg border border-slate-400 shadow-inner flex items-center justify-center font-bold text-[10px] shrink-0 mt-0.5"
                    style={{ backgroundColor: selectedProduct.colorHex || '#F4F5F8' }}
                  />
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <span
                      className={`text-xs font-bold leading-snug line-clamp-2 break-words ${
                        isLight ? 'text-slate-900' : 'text-white'
                      }`}
                      title={selectedProduct.name}
                    >
                      {selectedProduct.name}
                    </span>
                    <span
                      className={`text-[10.5px] font-medium block leading-snug ${
                        isLight ? 'text-cyan-700' : 'text-cyan-400'
                      }`}
                    >
                      {selectedProduct.brand} · {selectedProduct.materialType === 'quarzo' ? 'Cuarzo' : 'Piedra Sinterizada'} ({selectedProduct.thicknessMm} mm)
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-slate-200/70 dark:border-white/10">
                  <span className={`text-[10px] font-medium ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                    Vinculado a cubierta principal
                  </span>
                  <span
                    className={`text-[10px] px-2.5 py-0.5 rounded-md font-bold uppercase tracking-wider border shrink-0 ${
                      isLight
                        ? 'bg-orange-50 border-orange-300 text-orange-700'
                        : 'bg-orange-500/10 border-orange-500/30 text-orange-400'
                    }`}
                  >
                    Sincronizado
                  </span>
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-2.5">
                {/* Visualizador del decorativo actual */}
                <div
                  className={`p-3 rounded-xl border flex flex-col gap-2.5 ${
                    isLight
                      ? 'bg-white border-slate-300 shadow-sm'
                      : 'bg-white/5 border-white/10'
                  }`}
                >
                  {(() => {
                    const matchedTex = activeRibbedSpec
                      ? allTextures.find((t) => t.id === activeRibbedSpec.id)
                      : allTextures.find((t) => t.url === islandBackConfig.decorativeColor);
                    const swatchVal = activeRibbedSpec
                      ? (matchedTex?.url || getRibbedPreviewUrl(activeRibbedSpec.id))
                      : islandBackConfig.decorativeColor;
                    const displayName = matchedTex
                      ? getDisplayFinishName(matchedTex)
                      : activeRibbedSpec
                        ? activeRibbedSpec.name.replace(/^Tableado\s+/i, '').trim()
                        : islandBackConfig.decorativeColor;
                    const fullTitle =
                      matchedTex?.name ||
                      (activeRibbedSpec ? `${activeRibbedSpec.brand} ${activeRibbedSpec.name}` : islandBackConfig.decorativeColor);
                    const subDetail = activeRibbedSpec
                      ? `${activeRibbedSpec.brand} · Ripado Vertical ${activeRibbedSpec.thicknessMm} mm (${activeRibbedSpec.slatWidthMm}/${activeRibbedSpec.grooveWidthMm} mm)`
                      : `${matchedTex?.brand ? `${matchedTex.brand} · ` : ''}${
                          islandBackConfig.decorativeMaterial === 'hpl'
                            ? `HPL ${matchedTex?.thicknessMm || 0.9} mm`
                            : `Melamina ${matchedTex?.thicknessMm || 18} mm`
                        }`;
                    return (
                      <div className="flex items-start gap-3 min-w-0">
                        <div
                          className="w-10 h-10 rounded-lg border border-slate-300 dark:border-white/20 shadow-inner bg-cover bg-center shrink-0 mt-0.5"
                          style={
                            swatchVal.startsWith('#')
                              ? { backgroundColor: swatchVal }
                              : { backgroundImage: `url('${swatchVal}')` }
                          }
                        />
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <span
                            className={`text-xs font-bold leading-snug line-clamp-2 break-words ${
                              isLight ? 'text-slate-900' : 'text-white'
                            }`}
                            title={fullTitle}
                          >
                            {displayName}
                          </span>
                          <span
                            className={`text-[10.5px] font-medium block leading-snug ${
                              isLight ? 'text-slate-500' : 'text-slate-400'
                            }`}
                          >
                            {subDetail}
                          </span>
                        </div>
                      </div>
                    );
                  })()}

                  <button
                    type="button"
                    onClick={() => setShowTexturePicker(!showTexturePicker)}
                    className={`flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer border w-full ${
                      isLight
                        ? 'bg-orange-50 hover:bg-orange-100 text-orange-800 border-orange-300'
                        : 'bg-orange-500/10 hover:bg-orange-500/20 text-orange-400 border-orange-500/30'
                    }`}
                  >
                    <Palette size={13} />
                    <span>{showTexturePicker ? 'Cerrar catálogo' : 'Elegir terminación'}</span>
                    {showTexturePicker ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                  </button>
                </div>

                {/* Desplegable de selección de texturas */}
                {showTexturePicker && (
                  <div
                    className={`p-3 rounded-xl border max-h-88 overflow-y-auto overflow-x-hidden ${
                      isLight
                        ? 'bg-orange-50/45 border-orange-300/90 shadow-inner'
                        : 'bg-black/40 border-orange-500/30'
                    }`}
                  >
                    <div className="flex flex-col gap-2 mb-3 pb-2.5 border-b border-orange-200/80 dark:border-white/10">
                      <span
                        className={`text-[11px] font-bold uppercase tracking-wider ${
                          isLight ? 'text-slate-700' : 'text-slate-300'
                        }`}
                      >
                        Seleccionar Terminación:
                      </span>
                      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Marcas de terminaciones">
                        {[
                          { id: 'abet' as const, label: 'Abet HPL' },
                          { id: 'masisa' as const, label: 'Masisa' },
                          { id: 'ripados' as const, label: 'Ripados' },
                          { id: 'all' as const, label: 'Todas' },
                        ].map((tab) => {
                          const isActive = pickerTab === tab.id;
                          return (
                            <button
                              key={tab.id}
                              type="button"
                              role="tab"
                              aria-selected={isActive}
                              onClick={() => setPickerTab(tab.id)}
                              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition-all cursor-pointer whitespace-nowrap leading-none ${
                                isActive
                                  ? 'bg-orange-600 text-white border-orange-600 shadow-xs'
                                  : isLight
                                    ? 'bg-white text-slate-700 border-slate-200/90 hover:border-orange-300 hover:bg-orange-50/40'
                                    : 'bg-white/5 text-slate-300 border-white/10 hover:bg-white/15'
                              }`}
                            >
                              {tab.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      {displayedTextures.map((tex) => {
                        const isHPL = tex.name.toLowerCase().includes('abet') || tex.name.toLowerCase().includes('hpl') || tex.name.toLowerCase().includes('laminati');
                        const isRibbed = tex.category === 'revestimientos_ripados';
                        const isSelected = isRibbed
                          ? activeRibbedSpec?.id === tex.id
                          : islandBackConfig.decorativeColor === tex.url;
                        const displayName = getDisplayFinishName(tex);
                        const cardSubtitle = isRibbed && tex.ribbedSpec
                          ? `${tex.ribbedSpec.thicknessMm} mm · ${tex.ribbedSpec.slatWidthMm}/${tex.ribbedSpec.grooveWidthMm} mm`
                          : isHPL
                            ? `HPL ${tex.thicknessMm || 0.9} mm`
                            : `${tex.thicknessMm ? `${tex.thicknessMm} mm ` : ''}${tex.finish || 'Melamina'}`.trim();
                        return (
                          <button
                            key={tex.id}
                            type="button"
                            onClick={() => handleSelectTexture(tex.url, tex.name, tex.category)}
                            className={`flex flex-col p-2 rounded-xl border transition-all cursor-pointer text-left h-full ${
                              isSelected
                                ? 'border-2 border-orange-500 bg-orange-500/10 shadow-sm ring-2 ring-orange-500/20'
                                : isLight
                                  ? 'bg-white border-slate-200/90 hover:border-orange-400 shadow-2xs'
                                  : 'bg-white/5 border-white/10 hover:border-orange-500/50'
                            }`}
                            title={`${tex.name} (${isRibbed ? (tex.ribbedSpec?.finish || 'Revestimiento Ripado Vertical') : isHPL ? 'Laminado HPL Abet' : 'Melamina'})`}
                          >
                            <div
                              className={`w-full aspect-[4/3] rounded-lg border bg-cover bg-center relative overflow-hidden flex items-center justify-center ${
                                isLight ? 'border-slate-200/90' : 'border-white/15'
                              }`}
                              style={
                                tex.url.startsWith('#')
                                  ? { backgroundColor: tex.url }
                                  : { backgroundImage: `url('${tex.url}')` }
                              }
                            >
                              <span
                                className={`absolute top-1.5 right-1.5 z-10 px-1.5 py-0.5 rounded-md text-[9.5px] font-mono font-bold uppercase tracking-wide shadow-sm whitespace-nowrap leading-none ${
                                  isRibbed
                                    ? 'bg-emerald-600 text-white'
                                    : isHPL
                                      ? 'bg-orange-500 text-white'
                                      : 'bg-slate-900/85 text-white'
                                }`}
                              >
                                {isRibbed ? (tex.ribbedSpec?.profile === 'micro_ripado' ? 'MICRO' : 'RIP') : isHPL ? 'HPL' : 'MEL'}
                              </span>

                              {tex.url.toUpperCase() === '#FFFFFF' && !isSelected && (
                                <span className="text-[10px] font-extrabold text-slate-300 tracking-wider">BLANCO</span>
                              )}

                              {isSelected && (
                                <div className="w-7 h-7 rounded-full bg-orange-600 text-white flex items-center justify-center shadow-lg border-2 border-white">
                                  <Check size={15} strokeWidth={3} />
                                </div>
                              )}
                            </div>

                            <div className="flex flex-col items-start w-full px-0.5 min-w-0 mt-1.5">
                              <span
                                className={`text-[11.5px] font-bold leading-snug line-clamp-2 break-words w-full text-left ${
                                  isSelected
                                    ? isLight
                                      ? 'text-orange-900'
                                      : 'text-orange-300'
                                    : isLight
                                      ? 'text-slate-900'
                                      : 'text-white'
                                }`}
                              >
                                {displayName}
                              </span>
                              <span
                                className={`text-[10px] font-medium truncate w-full text-left mt-0.5 ${
                                  isLight ? 'text-slate-500' : 'text-slate-400'
                                }`}
                              >
                                {cardSubtitle}
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* 4. Sentido / Orientación de la Veta */}
          {!isCountertopMat && (
            <div>
              <label
                className={`block text-[11px] uppercase tracking-wider font-bold mb-2 ${
                  isLight ? 'text-slate-700' : 'text-slate-300'
                }`}
              >
                4. Sentido / Orientación de la Veta:
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setIslandBackConfig({ grainDirection: 'vertical' })}
                  className={`flex flex-col items-start p-2.5 rounded-lg border text-left transition-all cursor-pointer ${
                    (islandBackConfig.grainDirection || 'vertical') === 'vertical'
                      ? 'border-orange-500 bg-orange-500/10 shadow-sm'
                      : isLight
                        ? 'bg-white border-slate-300 hover:border-slate-400'
                        : 'bg-white/5 border-white/10 hover:border-white/20'
                  }`}
                >
                  <div className="flex items-center justify-between w-full mb-1">
                    <div className="flex items-center gap-1.5">
                      <ArrowUpDown size={13} className={(islandBackConfig.grainDirection || 'vertical') === 'vertical' ? 'text-orange-500' : 'text-slate-400'} />
                      <span
                        className={`text-xs font-bold uppercase tracking-wider ${
                          (islandBackConfig.grainDirection || 'vertical') === 'vertical'
                            ? isLight
                              ? 'text-orange-700'
                              : 'text-orange-400'
                            : isLight
                              ? 'text-slate-800'
                              : 'text-slate-200'
                        }`}
                      >
                        Vertical
                      </span>
                    </div>
                    {(islandBackConfig.grainDirection || 'vertical') === 'vertical' && (
                      <div className="w-4 h-4 rounded-full bg-orange-500 text-black flex items-center justify-center">
                        <Check size={10} strokeWidth={3} />
                      </div>
                    )}
                  </div>
                  <span
                    className={`text-[10px] leading-tight ${
                      isLight ? 'text-slate-500' : 'text-slate-400'
                    }`}
                  >
                    Veta a lo alto (Estándar)
                  </span>
                </button>

                <button
                  type="button"
                  disabled={Boolean(activeRibbedSpec)}
                  onClick={() => {
                    if (!activeRibbedSpec) setIslandBackConfig({ grainDirection: 'horizontal' });
                  }}
                  title={activeRibbedSpec ? 'Los revestimientos ripados se instalan exclusivamente en sentido vertical.' : undefined}
                  className={`flex flex-col items-start p-2.5 rounded-lg border text-left transition-all ${
                    activeRibbedSpec
                      ? isLight
                        ? 'bg-slate-100 border-slate-300 opacity-50 cursor-not-allowed'
                        : 'bg-white/5 border-white/10 opacity-45 cursor-not-allowed'
                      : islandBackConfig.grainDirection === 'horizontal'
                        ? 'border-orange-500 bg-orange-500/10 shadow-sm cursor-pointer'
                        : isLight
                          ? 'bg-white border-slate-300 hover:border-slate-400 cursor-pointer'
                          : 'bg-white/5 border-white/10 hover:border-white/20 cursor-pointer'
                  }`}
                >
                  <div className="flex items-center justify-between w-full mb-1">
                    <div className="flex items-center gap-1.5">
                      <ArrowLeftRight size={13} className={islandBackConfig.grainDirection === 'horizontal' ? 'text-orange-500' : 'text-slate-400'} />
                      <span
                        className={`text-xs font-bold uppercase tracking-wider ${
                          islandBackConfig.grainDirection === 'horizontal'
                            ? isLight
                              ? 'text-orange-700'
                              : 'text-orange-400'
                            : isLight
                              ? 'text-slate-800'
                              : 'text-slate-200'
                        }`}
                      >
                        Horizontal
                      </span>
                    </div>
                    {islandBackConfig.grainDirection === 'horizontal' && (
                      <div className="w-4 h-4 rounded-full bg-orange-500 text-black flex items-center justify-center">
                        <Check size={10} strokeWidth={3} />
                      </div>
                    )}
                  </div>
                  <span
                    className={`text-[10px] leading-tight ${
                      isLight ? 'text-slate-500' : 'text-slate-400'
                    }`}
                  >
                    Veta apaisada / continua
                  </span>
                </button>
              </div>
            </div>
          )}

          {/* 5. Costados Laterales Decorativos de Isla (Melamina / HPL / MDF Laminado) */}
          {!isCountertopMat && (
            <div
              className={`p-3.5 rounded-xl border flex flex-col gap-3 transition-all ${
                islandBackConfig.sidesEnabled
                  ? isLight
                    ? 'bg-orange-50/40 border-orange-300 shadow-sm'
                    : 'bg-orange-500/10 border-orange-500/30'
                  : isLight
                    ? 'bg-white border-slate-200'
                    : 'bg-white/5 border-white/10'
              }`}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Sliders size={14} className={isLight ? 'text-orange-600' : 'text-orange-400'} />
                  <span
                    className={`text-[11px] uppercase tracking-wider font-bold ${
                      isLight ? 'text-slate-800' : 'text-slate-200'
                    }`}
                  >
                    5. Costados Laterales de Isla:
                  </span>
                </div>

                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={!!islandBackConfig.sidesEnabled}
                    onChange={(e) => setIslandBackConfig({ sidesEnabled: e.target.checked })}
                    className="sr-only peer"
                  />
                  <div className="w-8 h-4 bg-slate-400 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-3 after:w-3 after:transition-all peer-checked:bg-orange-500"></div>
                </label>
              </div>

              {islandBackConfig.sidesEnabled && (
                <div className="flex flex-col gap-3 pt-2.5 border-t border-orange-200/60 dark:border-white/10">
                  {/* Flancos habilitados */}
                  <div>
                    <label
                      className={`block text-[10px] uppercase tracking-wider font-bold mb-1.5 ${
                        isLight ? 'text-slate-600' : 'text-slate-400'
                      }`}
                    >
                      Flancos con Lateral:
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setIslandBackConfig({
                            sideLeftEnabled: !(islandBackConfig.sideLeftEnabled !== false),
                          })
                        }
                        className={`flex items-center justify-between p-2 rounded-lg border text-xs font-semibold cursor-pointer transition-all ${
                          islandBackConfig.sideLeftEnabled !== false
                            ? isLight
                              ? 'bg-orange-50 border-orange-400 text-orange-900 font-bold'
                              : 'bg-orange-500/20 border-orange-500 text-orange-300 font-bold'
                            : isLight
                              ? 'bg-white border-slate-300 text-slate-500'
                              : 'bg-white/5 border-white/10 text-slate-400'
                        }`}
                      >
                        <span>Lateral Izquierdo</span>
                        {islandBackConfig.sideLeftEnabled !== false && (
                          <Check size={13} className="text-orange-500" strokeWidth={3} />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setIslandBackConfig({
                            sideRightEnabled: !(islandBackConfig.sideRightEnabled !== false),
                          })
                        }
                        className={`flex items-center justify-between p-2 rounded-lg border text-xs font-semibold cursor-pointer transition-all ${
                          islandBackConfig.sideRightEnabled !== false
                            ? isLight
                              ? 'bg-orange-50 border-orange-400 text-orange-900 font-bold'
                              : 'bg-orange-500/20 border-orange-500 text-orange-300 font-bold'
                            : isLight
                              ? 'bg-white border-slate-300 text-slate-500'
                              : 'bg-white/5 border-white/10 text-slate-400'
                        }`}
                      >
                        <span>Lateral Derecho</span>
                        {islandBackConfig.sideRightEnabled !== false && (
                          <Check size={13} className="text-orange-500" strokeWidth={3} />
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Slider de profundidad del lateral con diseño de puntos y cota flotante */}
                  <DottedDepthSlider
                    min={minDepth}
                    max={maxDepth}
                    step={1}
                    value={currentSideDepth}
                    onChange={(val) => setIslandBackConfig({ sideDepthCm: val })}
                    label="Profundidad del Lateral"
                    overhangCm={overhang}
                    isLight={isLight}
                  />
                </div>
              )}
            </div>
          )}

          {/* Encuentro por Distinta Profundidad en Isla (solo visible cuando existen módulos isla con distintas profundidades) */}
          {hasMixedIslandDepth && (
            <div
              className={`p-3.5 rounded-xl border flex flex-col gap-3 transition-all ${
                isLight
                  ? 'bg-orange-50/40 border-orange-300 shadow-xs'
                  : 'bg-orange-500/10 border-orange-500/30'
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span
                    className={`text-[11px] uppercase tracking-wider font-bold ${
                      isLight ? 'text-slate-800' : 'text-slate-200'
                    }`}
                  >
                    Encuentro por Distinta Profundidad:
                  </span>
                  <span
                    className={`text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded ${
                      isLight
                        ? 'bg-orange-100 text-orange-800'
                        : 'bg-orange-500/20 text-orange-300'
                    }`}
                  >
                    {steppedLayoutMode === 'stepped' ? 'Escalonado' : 'Plano corrido'}
                  </span>
                </div>
                <p
                  className={`text-[10px] leading-snug ${
                    isLight ? 'text-slate-600' : 'text-slate-400'
                  }`}
                >
                  Tu isla combina módulos con distinta profundidad. Elige cómo resolver el revestimiento trasero:
                </p>
              </div>

              {/* Modo: Escalonado con retorno vs Plano corrido */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setIslandBackConfig({ steppedLayoutMode: 'stepped' })}
                  className={`flex flex-col items-start p-2.5 rounded-lg border text-left transition-all cursor-pointer ${
                    steppedLayoutMode === 'stepped'
                      ? 'border-orange-500 bg-orange-500/10 shadow-sm'
                      : isLight
                        ? 'bg-white border-slate-300 hover:border-slate-400'
                        : 'bg-white/5 border-white/10 hover:border-white/20'
                  }`}
                >
                  <div className="flex items-center justify-between w-full mb-1">
                    <span
                      className={`text-[11px] font-bold uppercase tracking-wider ${
                        steppedLayoutMode === 'stepped'
                          ? isLight
                            ? 'text-orange-700'
                            : 'text-orange-400'
                          : isLight
                            ? 'text-slate-800'
                            : 'text-slate-200'
                      }`}
                    >
                      Escalonado
                    </span>
                    {steppedLayoutMode === 'stepped' && (
                      <div className="w-4 h-4 rounded-full bg-orange-500 text-black flex items-center justify-center shrink-0">
                        <Check size={10} strokeWidth={3} />
                      </div>
                    )}
                  </div>
                  <span
                    className={`text-[10px] leading-tight ${
                      isLight ? 'text-slate-500' : 'text-slate-400'
                    }`}
                  >
                    Sigue cada módulo + placa perpendicular
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setIslandBackConfig({ steppedLayoutMode: 'flat_deepest' })}
                  className={`flex flex-col items-start p-2.5 rounded-lg border text-left transition-all cursor-pointer ${
                    steppedLayoutMode === 'flat_deepest'
                      ? 'border-orange-500 bg-orange-500/10 shadow-sm'
                      : isLight
                        ? 'bg-white border-slate-300 hover:border-slate-400'
                        : 'bg-white/5 border-white/10 hover:border-white/20'
                  }`}
                >
                  <div className="flex items-center justify-between w-full mb-1">
                    <span
                      className={`text-[11px] font-bold uppercase tracking-wider ${
                        steppedLayoutMode === 'flat_deepest'
                          ? isLight
                            ? 'text-orange-700'
                            : 'text-orange-400'
                          : isLight
                            ? 'text-slate-800'
                            : 'text-slate-200'
                      }`}
                    >
                      Plano Corrido
                    </span>
                    {steppedLayoutMode === 'flat_deepest' && (
                      <div className="w-4 h-4 rounded-full bg-orange-500 text-black flex items-center justify-center shrink-0">
                        <Check size={10} strokeWidth={3} />
                      </div>
                    )}
                  </div>
                  <span
                    className={`text-[10px] leading-tight ${
                      isLight ? 'text-slate-500' : 'text-slate-400'
                    }`}
                  >
                    Al ras del módulo más profundo
                  </span>
                </button>
              </div>

              {/* Selector de material de la placa perpendicular de quiebre (solo en modo escalonado) */}
              {steppedLayoutMode === 'stepped' && (
                <div className="flex flex-col gap-2 pt-2.5 border-t border-orange-200/60 dark:border-white/10">
                  <label
                    className={`block text-[10px] uppercase tracking-wider font-bold ${
                      isLight ? 'text-slate-700' : 'text-slate-300'
                    }`}
                  >
                    Material Placa Perpendicular de Quiebre:
                  </label>

                  <div className="grid grid-cols-3 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setIslandBackConfig({ stepReturnMaterialMode: 'same_as_back' })}
                      className={`p-2 rounded-lg border text-center transition-all cursor-pointer ${
                        stepReturnMaterialMode === 'same_as_back'
                          ? 'border-orange-500 bg-orange-500/15 shadow-xs'
                          : isLight
                            ? 'bg-white border-slate-300 hover:border-slate-400'
                            : 'bg-white/5 border-white/10 hover:border-white/20'
                      }`}
                    >
                      <span
                        className={`text-[10px] font-bold uppercase tracking-wider block ${
                          stepReturnMaterialMode === 'same_as_back'
                            ? isLight
                              ? 'text-orange-800'
                              : 'text-orange-300'
                            : isLight
                              ? 'text-slate-700'
                              : 'text-slate-300'
                        }`}
                      >
                        Igual a Trasera
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setIslandBackConfig({ stepReturnMaterialMode: 'countertop' })}
                      className={`p-2 rounded-lg border text-center transition-all cursor-pointer ${
                        stepReturnMaterialMode === 'countertop'
                          ? 'border-orange-500 bg-orange-500/15 shadow-xs'
                          : isLight
                            ? 'bg-white border-slate-300 hover:border-slate-400'
                            : 'bg-white/5 border-white/10 hover:border-white/20'
                      }`}
                    >
                      <span
                        className={`text-[10px] font-bold uppercase tracking-wider block ${
                          stepReturnMaterialMode === 'countertop'
                            ? isLight
                              ? 'text-orange-800'
                              : 'text-orange-300'
                            : isLight
                              ? 'text-slate-700'
                              : 'text-slate-300'
                        }`}
                      >
                        Piedra Cubierta
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setIslandBackConfig({
                          stepReturnMaterialMode: 'decorative',
                          stepReturnDecorativeColor: stepReturnColor,
                          stepReturnDecorativeMaterial: stepReturnMat,
                        })
                      }
                      className={`p-2 rounded-lg border text-center transition-all cursor-pointer ${
                        stepReturnMaterialMode === 'decorative'
                          ? 'border-orange-500 bg-orange-500/15 shadow-xs'
                          : isLight
                            ? 'bg-white border-slate-300 hover:border-slate-400'
                            : 'bg-white/5 border-white/10 hover:border-white/20'
                      }`}
                    >
                      <span
                        className={`text-[10px] font-bold uppercase tracking-wider block ${
                          stepReturnMaterialMode === 'decorative'
                            ? isLight
                              ? 'text-orange-800'
                              : 'text-orange-300'
                            : isLight
                              ? 'text-slate-700'
                              : 'text-slate-300'
                        }`}
                      >
                        Melamina / HPL
                      </span>
                    </button>
                  </div>

                  {/* Selector de textura propio cuando el retorno es Melamina / HPL independiente */}
                  {stepReturnMaterialMode === 'decorative' && (
                    <div className="flex flex-col gap-2.5 mt-1">
                      <div
                        className={`flex flex-col gap-2.5 p-2.5 rounded-xl border ${
                          isLight
                            ? 'bg-white border-slate-300'
                            : 'bg-black/30 border-white/10'
                        }`}
                      >
                        {(() => {
                          const matchedStepTex = allTextures.find((t) => t.url === stepReturnColor);
                          const stepDisplayName = matchedStepTex
                            ? getDisplayFinishName(matchedStepTex)
                            : stepReturnColor;
                          return (
                            <div className="flex items-start gap-2.5 min-w-0">
                              <div
                                className="w-9 h-9 rounded-lg border border-slate-300 dark:border-white/20 shrink-0 bg-cover bg-center mt-0.5"
                                style={
                                  stepReturnColor.startsWith('#')
                                    ? { backgroundColor: stepReturnColor }
                                    : { backgroundImage: `url('${stepReturnColor}')` }
                                }
                              />
                              <div className="min-w-0 flex-1 space-y-0.5">
                                <span
                                  className={`text-xs font-bold leading-snug line-clamp-2 break-words ${
                                    isLight ? 'text-slate-900' : 'text-white'
                                  }`}
                                  title={matchedStepTex?.name || stepReturnColor}
                                >
                                  {stepDisplayName}
                                </span>
                                <span
                                  className={`text-[10px] font-medium block leading-snug ${
                                    isLight ? 'text-slate-500' : 'text-slate-400'
                                  }`}
                                >
                                  {matchedStepTex?.brand ? `${matchedStepTex.brand} · ` : ''}{stepReturnMat === 'hpl' ? 'HPL' : 'Melamina'} (Retorno 18 mm)
                                </span>
                              </div>
                            </div>
                          );
                        })()}

                        <button
                          type="button"
                          onClick={() => setShowStepReturnPicker(!showStepReturnPicker)}
                          className={`flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-bold uppercase tracking-wider transition-colors cursor-pointer border w-full ${
                            isLight
                              ? 'bg-orange-50 hover:bg-orange-100 text-orange-800 border-orange-300'
                              : 'bg-orange-500/10 hover:bg-orange-500/20 text-orange-400 border-orange-500/30'
                          }`}
                        >
                          <Palette size={12} />
                          <span>{showStepReturnPicker ? 'Cerrar catálogo' : 'Elegir terminación'}</span>
                          {showStepReturnPicker ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                        </button>
                      </div>

                      {showStepReturnPicker && (
                        <div
                          className={`p-3 rounded-xl border max-h-72 overflow-y-auto overflow-x-hidden ${
                            isLight
                              ? 'bg-orange-50/45 border-orange-300/90 shadow-inner'
                              : 'bg-black/40 border-orange-500/30'
                          }`}
                        >
                          <div className="flex flex-col gap-2 mb-3 pb-2.5 border-b border-orange-200/80 dark:border-white/10">
                            <span
                              className={`text-[11px] font-bold uppercase tracking-wider ${
                                isLight ? 'text-slate-700' : 'text-slate-300'
                              }`}
                            >
                              Seleccionar Terminación:
                            </span>
                            <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Marcas de terminaciones retorno">
                              {[
                                { id: 'abet' as const, label: 'Abet HPL' },
                                { id: 'masisa' as const, label: 'Masisa' },
                                { id: 'all' as const, label: 'Todas' },
                              ].map((tab) => {
                                const isActive = stepReturnPickerTab === tab.id;
                                return (
                                  <button
                                    key={tab.id}
                                    type="button"
                                    role="tab"
                                    aria-selected={isActive}
                                    onClick={() => setStepReturnPickerTab(tab.id)}
                                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition-all cursor-pointer whitespace-nowrap leading-none ${
                                      isActive
                                        ? 'bg-orange-600 text-white border-orange-600 shadow-xs'
                                        : isLight
                                          ? 'bg-white text-slate-700 border-slate-200/90 hover:border-orange-300 hover:bg-orange-50/40'
                                          : 'bg-white/5 text-slate-300 border-white/10 hover:bg-white/15'
                                    }`}
                                  >
                                    {tab.label}
                                  </button>
                                );
                              })}
                            </div>
                          </div>

                          <div className="grid grid-cols-2 gap-2.5">
                            {stepReturnDisplayedTextures.map((tex) => {
                              const isSelected = stepReturnColor === tex.url;
                              const isHPL =
                                tex.name.toLowerCase().includes('abet') ||
                                tex.name.toLowerCase().includes('hpl') ||
                                tex.name.toLowerCase().includes('laminati');
                              const displayName = getDisplayFinishName(tex);
                              const cardSubtitle = isHPL
                                ? `HPL ${tex.thicknessMm || 0.9} mm`
                                : `${tex.thicknessMm ? `${tex.thicknessMm} mm ` : ''}${tex.finish || 'Melamina'}`.trim();
                              return (
                                <button
                                  type="button"
                                  key={`ret-${tex.id}`}
                                  onClick={() => handleSelectStepReturnTexture(tex.url, tex.name)}
                                  className={`flex flex-col p-2 rounded-xl border transition-all cursor-pointer text-left h-full ${
                                    isSelected
                                      ? 'border-2 border-orange-500 bg-orange-500/10 shadow-sm ring-2 ring-orange-500/20'
                                      : isLight
                                        ? 'bg-white border-slate-200/90 hover:border-orange-400 shadow-2xs'
                                        : 'bg-white/5 border-white/10 hover:border-orange-500/50'
                                  }`}
                                  title={tex.name}
                                >
                                  <div
                                    className={`w-full aspect-[4/3] rounded-lg border bg-cover bg-center relative overflow-hidden flex items-center justify-center ${
                                      isLight ? 'border-slate-200/90' : 'border-white/15'
                                    }`}
                                    style={
                                      tex.url.startsWith('#')
                                        ? { backgroundColor: tex.url }
                                        : { backgroundImage: `url('${tex.url}')` }
                                    }
                                  >
                                    <span
                                      className={`absolute top-1.5 right-1.5 z-10 px-1.5 py-0.5 rounded-md text-[9.5px] font-mono font-bold uppercase tracking-wide shadow-sm whitespace-nowrap leading-none ${
                                        isHPL ? 'bg-orange-500 text-white' : 'bg-slate-900/85 text-white'
                                      }`}
                                    >
                                      {isHPL ? 'HPL' : 'MEL'}
                                    </span>

                                    {tex.url.toUpperCase() === '#FFFFFF' && !isSelected && (
                                      <span className="text-[10px] font-extrabold text-slate-300 tracking-wider">BLANCO</span>
                                    )}

                                    {isSelected && (
                                      <div className="w-7 h-7 rounded-full bg-orange-600 text-white flex items-center justify-center shadow-lg border-2 border-white">
                                        <Check size={15} strokeWidth={3} />
                                      </div>
                                    )}
                                  </div>
                                  <div className="flex flex-col items-start w-full px-0.5 min-w-0 mt-1.5">
                                    <span
                                      className={`text-[11.5px] font-bold leading-snug line-clamp-2 break-words w-full text-left ${
                                        isSelected
                                          ? isLight
                                            ? 'text-orange-900'
                                            : 'text-orange-300'
                                          : isLight
                                            ? 'text-slate-900'
                                            : 'text-white'
                                      }`}
                                    >
                                      {displayName}
                                    </span>
                                    <span
                                      className={`text-[10px] font-medium truncate w-full text-left mt-0.5 ${
                                        isLight ? 'text-slate-500' : 'text-slate-400'
                                      }`}
                                    >
                                      {cardSubtitle}
                                    </span>
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
