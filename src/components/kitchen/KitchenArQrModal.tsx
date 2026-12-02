import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import { QRCodeSVG } from 'qrcode.react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Loader2,
  RefreshCw,
  Ruler,
  Smartphone,
  Sparkles,
  X,
} from 'lucide-react';
import { useKitchenStore } from '../../store/kitchenStore';
import { Cabinet } from './Cabinet';
import { KitchenCountertop3D } from './KitchenCountertop3D';
import { KitchenIslandBackPanel } from './KitchenIslandBackPanel';
import { KitchenSocle } from './KitchenSocle';
import { Wall } from './Wall';
import { ArchitecturalElementsRenderer } from './ArchitecturalElementsRenderer';
import { exportKitchenGroupToArGlb, ArGlbExportResult } from '../../utils/arGlbExporter';
import { publishArModel, ArModelPublishResult } from '../../utils/arModelService';

interface KitchenArQrModalProps {
  isOpen: boolean;
  onClose: () => void;
  isLight?: boolean;
}

function ArHiddenExporter({
  runKey,
  onSuccess,
  onError,
}: {
  runKey: number;
  onSuccess: (result: ArGlbExportResult) => void;
  onError: (message: string) => void;
}) {
  const { scene } = useThree();
  const hasRunRef = useRef<number | null>(null);

  useEffect(() => {
    if (hasRunRef.current === runKey) return;
    hasRunRef.current = runKey;

    let cancelled = false;

    const timer = window.setTimeout(() => {
      requestAnimationFrame(() => {
        requestAnimationFrame(async () => {
          if (cancelled) return;
          try {
            const target = scene.getObjectByName('ar-export-root');
            if (!target) {
              throw new Error('No se encontró la escena 3D para exportar.');
            }
            const result = await exportKitchenGroupToArGlb(target, {
              maxTextureSize: 512,
            });
            if (!cancelled) {
              onSuccess(result);
            }
          } catch (err) {
            if (!cancelled) {
              onError(
                err instanceof Error
                  ? err.message
                  : 'Error al generar el modelo 3D para Realidad Aumentada.'
              );
            }
          }
        });
      });
    }, 950);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [runKey, scene, onSuccess, onError]);

  return null;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function KitchenArQrModal({ isOpen, onClose, isLight = false }: KitchenArQrModalProps) {
  const cabinets = useKitchenStore((state) => state.cabinets);
  const walls = useKitchenStore((state) => state.walls);
  const roomConfig = useKitchenStore((state) => state.roomConfig);

  const [includeWalls, setIncludeWalls] = useState(false);
  const [runKey, setRunKey] = useState(0);
  const [phase, setPhase] = useState<'idle' | 'compiling' | 'uploading' | 'ready' | 'error'>('idle');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [exportResult, setExportResult] = useState<ArGlbExportResult | null>(null);
  const [publishResult, setPublishResult] = useState<ArModelPublishResult | null>(null);
  const [copied, setCopied] = useState(false);

  const projectName = useMemo(() => {
    if (typeof window === 'undefined') return 'Proyecto Cocina Arquify';
    return window.localStorage.getItem('arquify_project_name')?.trim() || 'Proyecto Cocina Arquify';
  }, [isOpen]);

  const realCabinetsCount = useMemo(
    () =>
      cabinets.filter(
        (c) => c.type !== 'decoration' && !c.variant?.startsWith('deco_')
      ).length,
    [cabinets]
  );

  // Clonar muebles en estado cerrado para una presentación limpia en AR
  const closedCabinets = useMemo(
    () =>
      cabinets.map((c) => ({
        ...c,
        openElements: undefined,
        isOpen: false,
      })),
    [cabinets]
  );

  const effectiveWalls = useMemo(() => {
    if (walls && walls.length > 0) return walls;
    if (roomConfig?.vertices && roomConfig.vertices.length >= 3) {
      return roomConfig.vertices.map((v, i, arr) => {
        const next = arr[(i + 1) % arr.length];
        return {
          id: `ar_wall_v_${i}`,
          start: [v.x, v.y] as [number, number],
          end: [next.x, next.y] as [number, number],
          thickness: roomConfig.wallThickness || 20,
          height: roomConfig.wallHeight || 250,
          color: '#E2E8F0',
        };
      });
    }
    return [];
  }, [walls, roomConfig]);

  const isLocalhost = useMemo(() => {
    if (typeof window === 'undefined') return false;
    const h = window.location.hostname;
    return h === 'localhost' || h === '127.0.0.1';
  }, []);

  // Disparar compilación automáticamente al abrir o cambiar includeWalls
  useEffect(() => {
    if (!isOpen) {
      setPhase('idle');
      setErrorMsg(null);
      setExportResult(null);
      setPublishResult(null);
      setCopied(false);
      return;
    }

    if (cabinets.length === 0) {
      setPhase('error');
      setErrorMsg('Agrega al menos un módulo a tu cocina para generar la vista en Realidad Aumentada.');
      return;
    }

    setPhase('compiling');
    setErrorMsg(null);
    setExportResult(null);
    setPublishResult(null);
    setRunKey((prev) => prev + 1);
  }, [isOpen, includeWalls, cabinets.length]);

  const handleExportSuccess = React.useCallback(
    async (glbResult: ArGlbExportResult) => {
      setExportResult(glbResult);
      setPhase('uploading');

      try {
        const published = await publishArModel(glbResult.blob, {
          projectName,
          widthM: glbResult.widthM,
          heightM: glbResult.heightM,
          depthM: glbResult.depthM,
          moduleCount: realCabinetsCount || cabinets.length,
          includeWalls,
        });
        if (!published.savedToCloud) {
          throw new Error(`No se pudo confirmar la publicación del QR: ${published.cloudError || 'servidor AR no disponible'}. Reintenta la publicación.`);
        }
        setPublishResult(published);
        setPhase('ready');
      } catch (err) {
        setErrorMsg(
          err instanceof Error
            ? err.message
            : 'No se pudo publicar el modelo de Realidad Aumentada.'
        );
        setPhase('error');
      }
    },
    [projectName, realCabinetsCount, cabinets.length, includeWalls]
  );

  const handleExportError = React.useCallback((message: string) => {
    setErrorMsg(message);
    setPhase('error');
  }, []);

  const handleRegenerate = () => {
    if (cabinets.length === 0) return;
    setPhase('compiling');
    setErrorMsg(null);
    setExportResult(null);
    setPublishResult(null);
    setRunKey((prev) => prev + 1);
  };

  const handleCopyUrl = async () => {
    if (!publishResult?.savedToCloud || !publishResult.viewerUrl || isLocalhost) return;
    try {
      await navigator.clipboard.writeText(publishResult.viewerUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      // Fallback silencioso
    }
  };

  const handleDownloadGlb = () => {
    if (!exportResult?.blob) return;
    const url = URL.createObjectURL(exportResult.blob);
    const a = document.createElement('a');
    a.href = url;
    const slug = projectName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'cocina-arquify';
    a.download = `${slug}-ar.glb`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  };

  if (!isOpen) return null;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[130] flex items-center justify-center bg-black/75 backdrop-blur-sm p-4 overflow-y-auto"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`relative w-full max-w-xl rounded-2xl shadow-2xl border overflow-hidden flex flex-col transition-all ${
          isLight
            ? 'bg-white border-slate-200 text-slate-900'
            : 'bg-zinc-900 border-white/10 text-slate-100'
        }`}
      >
        {/* Header */}
        <div
          className={`flex items-center justify-between px-5 py-4 border-b ${
            isLight
              ? 'border-slate-200 bg-slate-50'
              : 'border-white/10 bg-zinc-950/70'
          }`}
        >
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-gradient-to-br from-orange-500 to-amber-600 text-white shadow-md shadow-orange-500/20">
              <Smartphone size={20} />
            </div>
            <div>
              <h2 className="text-base font-bold tracking-tight flex items-center gap-2">
                <span>Realidad Aumentada (AR)</span>
                <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-orange-500/15 text-orange-500 border border-orange-500/30">
                  Escala 1:1
                </span>
              </h2>
              <p className={`text-xs ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                Escanea el código QR desde cualquier teléfono o tablet para ver el proyecto en tu espacio.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className={`p-2 rounded-lg transition-colors cursor-pointer ${
              isLight
                ? 'hover:bg-slate-200 text-slate-500'
                : 'hover:bg-white/10 text-slate-400'
            }`}
            title="Cerrar ventana"
            aria-label="Cerrar Realidad Aumentada"
          >
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          {/* Opción: Incluir o no los muros */}
          <div
            className={`flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border ${
              isLight
                ? 'bg-slate-50 border-slate-200'
                : 'bg-white/[0.03] border-white/10'
            }`}
          >
            <div className="min-w-0">
              <p className="text-xs font-semibold">Incluir muros del recinto</p>
              <p className={`text-[11px] ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                Desactivado por defecto para apoyar el mobiliario directo sobre tus muros reales.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={includeWalls}
              disabled={phase === 'compiling' || phase === 'uploading'}
              onClick={() => setIncludeWalls((prev) => !prev)}
              className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer disabled:opacity-50 ${
                includeWalls
                  ? 'bg-orange-500'
                  : isLight
                    ? 'bg-slate-300'
                    : 'bg-zinc-700'
              }`}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                  includeWalls ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          {/* Estados: Compilando / Subiendo */}
          {(phase === 'compiling' || phase === 'uploading') && (
            <div
              className={`py-10 px-6 rounded-2xl border flex flex-col items-center justify-center text-center gap-3 ${
                isLight
                  ? 'bg-slate-50 border-slate-200'
                  : 'bg-zinc-950/60 border-white/10'
              }`}
            >
              <div className="w-12 h-12 rounded-2xl bg-orange-500/15 border border-orange-500/30 flex items-center justify-center">
                <Loader2 className="w-6 h-6 text-orange-500 animate-spin" />
              </div>
              <div>
                <p className="text-sm font-bold">
                  {phase === 'compiling'
                    ? 'Compilando modelo 3D a escala real 1:1...'
                    : 'Publicando modelo AR para código QR...'}
                </p>
                <p className={`text-xs mt-1 ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                  {phase === 'compiling'
                    ? 'Optimizando geometrías y texturas para iOS (Quick Look) y Android (Scene Viewer).'
                    : 'Subiendo archivo .GLB para acceso instantáneo desde teléfonos y tablets.'}
                </p>
              </div>
            </div>
          )}

          {/* Estado: Error */}
          {phase === 'error' && (
            <div
              className={`p-5 rounded-2xl border text-center space-y-3 ${
                isLight
                  ? 'bg-red-50 border-red-200 text-red-900'
                  : 'bg-red-950/30 border-red-500/30 text-red-200'
              }`}
            >
              <AlertTriangle className="w-8 h-8 text-red-500 mx-auto" />
              <p className="text-sm font-semibold">{errorMsg || 'No se pudo generar el QR de AR.'}</p>
              {cabinets.length > 0 && (
                <button
                  onClick={handleRegenerate}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-orange-600 hover:bg-orange-500 text-white text-xs font-bold cursor-pointer"
                >
                  <RefreshCw size={14} />
                  <span>Reintentar</span>
                </button>
              )}
            </div>
          )}

          {/* Estado: Listo con Código QR */}
          {phase === 'ready' && publishResult?.savedToCloud && exportResult && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-[auto_1fr] gap-4 items-center">
                {/* Tarjeta QR con zona silenciosa blanca */}
                <div className="flex flex-col items-center justify-center">
                  <div className="bg-white p-3.5 rounded-2xl shadow-lg border border-slate-200">
                    {!isLocalhost && <QRCodeSVG
                      value={publishResult.viewerUrl}
                      size={192}
                      level="M"
                      includeMargin={true}
                      bgColor="#ffffff"
                      fgColor="#0f172a"
                    />}
                  </div>
                  <span
                    className={`mt-2 text-[10px] font-mono uppercase tracking-wider ${
                      isLight ? 'text-slate-500' : 'text-slate-400'
                    }`}
                  >
                    ID: {publishResult.id} · {formatFileSize(publishResult.sizeBytes)}
                  </span>
                </div>

                {/* Instrucciones + Metadatos 1:1 */}
                <div className="space-y-3">
                  {/* Estado de nube */}
                  {publishResult.savedToCloud && !isLocalhost ? (
                    <div className="flex items-start gap-2 px-3 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-emerald-500 text-xs">
                      <CheckCircle2 size={15} className="shrink-0 mt-0.5" />
                      <span className="font-medium leading-snug">
                        Publicado en la nube · Compatible con iPhone, iPad y Android sin instalar apps.
                      </span>
                    </div>
                  ) : (
                    <div className="flex items-start gap-2 px-3 py-2 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-500 text-xs">
                      <AlertTriangle size={15} className="shrink-0 mt-0.5" />
                      <span className="leading-snug">
                        {!publishResult.savedToCloud
                          ? `Guardado solo en este navegador (${publishResult.cloudError || 'servidor AR no disponible'}). Despliega el API Gateway para escanear desde otros celulares.`
                          : 'Estás en entorno local (localhost): el QR funcionará desde otros celulares al abrir la app en tu dominio HTTPS público.'}
                      </span>
                    </div>
                  )}

                  {/* Dimensiones reales 1:1 */}
                  <div
                    className={`p-3 rounded-xl border space-y-1.5 ${
                      isLight
                        ? 'bg-slate-50 border-slate-200'
                        : 'bg-white/[0.03] border-white/10'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-orange-500">
                      <Ruler size={13} />
                      <span>Medidas reales proyectadas (1:1)</span>
                    </div>
                    <p className="text-sm font-mono font-bold">
                      {exportResult.widthM.toFixed(2)} m × {exportResult.heightM.toFixed(2)} m ×{' '}
                      {exportResult.depthM.toFixed(2)} m
                    </p>
                    <p className={`text-[11px] ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                      {realCabinetsCount || cabinets.length} módulos · {includeWalls ? 'Con muros' : 'Solo mobiliario'}
                    </p>
                  </div>

                  {/* Pasos rápidos */}
                  <ol
                    className={`text-xs space-y-1.5 list-decimal list-inside ${
                      isLight ? 'text-slate-600' : 'text-slate-300'
                    }`}
                  >
                    <li>Abre la cámara de tu teléfono o tablet y escanea el QR.</li>
                    <li>Toca <strong>“Ver en tu espacio (AR)”</strong> en pantalla.</li>
                    <li>Apunta al piso iluminado para posicionar la cocina a escala real.</li>
                  </ol>
                </div>
              </div>

              {/* Acciones */}
              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-white/10">
                <button
                  onClick={handleCopyUrl}
                  disabled={isLocalhost}
                  className={`flex-1 min-w-[140px] flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                    copied
                      ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-500'
                      : isLight
                        ? 'bg-slate-100 hover:bg-slate-200 border-slate-300 text-slate-800'
                        : 'bg-white/5 hover:bg-white/10 border-white/10 text-slate-100'
                  }`}
                >
                  {copied ? <Check size={14} /> : <Copy size={14} />}
                  <span>{copied ? 'Enlace copiado' : 'Copiar enlace'}</span>
                </button>

                {!isLocalhost && <a
                  href={publishResult.viewerUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 min-w-[170px] flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-gradient-to-r from-orange-600 to-amber-500 hover:from-orange-500 hover:to-amber-400 text-white text-xs font-bold shadow-md shadow-orange-600/20 transition-all"
                >
                  <Sparkles size={14} />
                  <span>Abrir AR aquí</span>
                  <ExternalLink size={12} />
                </a>}

                <button
                  onClick={handleDownloadGlb}
                  className={`flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${
                    isLight
                      ? 'bg-white hover:bg-slate-100 border-slate-300 text-slate-700'
                      : 'bg-white/5 hover:bg-white/10 border-white/10 text-slate-300'
                  }`}
                  title="Descargar archivo .GLB optimizado para AR"
                >
                  <Download size={14} />
                  <span>.GLB</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Canvas oculto temporal: se monta únicamente durante la compilación del GLB */}
        {phase === 'compiling' && cabinets.length > 0 && (
          <div
            aria-hidden="true"
            style={{
              position: 'fixed',
              width: '1px',
              height: '1px',
              overflow: 'hidden',
              opacity: 0,
              pointerEvents: 'none',
              left: '-9999px',
              top: '-9999px',
            }}
          >
            <Canvas
              key={runKey}
              gl={{ preserveDrawingBuffer: false, antialias: false, powerPreference: 'low-power' }}
            >
              <group name="ar-export-root">
                <React.Suspense fallback={null}>
                  {includeWalls &&
                    effectiveWalls.map((wall, idx) => (
                      <Wall key={wall.id} {...wall} index={idx} />
                    ))}
                  {includeWalls && <ArchitecturalElementsRenderer />}
                  {closedCabinets.map((cab, idx) => (
                    <Cabinet key={cab.id} {...cab} index={idx} />
                  ))}
                  <KitchenSocle />
                  <KitchenCountertop3D />
                  <KitchenIslandBackPanel />
                </React.Suspense>
              </group>
              <ArHiddenExporter
                runKey={runKey}
                onSuccess={handleExportSuccess}
                onError={handleExportError}
              />
            </Canvas>
          </div>
        )}
      </div>
    </div>
  );
}
