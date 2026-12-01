import React, { useEffect, useMemo, useRef, useState } from 'react';
import '@google/model-viewer';
import { QRCodeSVG } from 'qrcode.react';
import {
  AlertTriangle,
  Box,
  Loader2,
  QrCode,
  Ruler,
  Smartphone,
  Sparkles,
  X,
} from 'lucide-react';
import { loadArModelRecord, ArModelRecord } from '../utils/arModelService';

interface KitchenArViewerProps {
  modelId: string;
}

export function KitchenArViewer({ modelId }: KitchenArViewerProps) {
  const [record, setRecord] = useState<ArModelRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [modelLoaded, setModelLoaded] = useState(false);
  const [modelLoadError, setModelLoadError] = useState<string | null>(null);
  const [showQrSheet, setShowQrSheet] = useState(false);
  const modelViewerRef = useRef<any>(null);

  const isMobileDevice = useMemo(() => {
    if (typeof navigator === 'undefined') return false;
    return /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  }, []);

  const currentUrl = useMemo(() => {
    if (typeof window === 'undefined') return '';
    return window.location.href;
  }, []);

  useEffect(() => {
    let active = true;
    let objectUrlToRevoke: string | null = null;

    setLoading(true);
    setError(null);
    setModelLoaded(false);

    void loadArModelRecord(modelId)
      .then((res) => {
        if (!active) return;
        if (!res) {
          setError(
            'Este enlace de Realidad Aumentada no existe o expiró. Genera un nuevo código QR desde tu proyecto.'
          );
          setLoading(false);
          return;
        }
        if (res.isLocalFallback && res.modelUrl.startsWith('blob:')) {
          objectUrlToRevoke = res.modelUrl;
        }
        setRecord(res);
        setLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setError('No fue posible cargar el modelo de Realidad Aumentada.');
        setLoading(false);
      });

    return () => {
      active = false;
      if (objectUrlToRevoke) {
        URL.revokeObjectURL(objectUrlToRevoke);
      }
    };
  }, [modelId]);

  useEffect(() => {
    const el = modelViewerRef.current;
    if (!el || !record) return;

    if (el.loaded) {
      setModelLoaded(true);
      return;
    }

    const handleLoad = () => {
      setModelLoadError(null);
      setModelLoaded(true);
    };
    const handleError = () => {
      setModelLoadError('No se pudo renderizar el modelo 3D en este navegador.');
      setModelLoaded(true);
    };

    el.addEventListener('load', handleLoad);
    el.addEventListener('error', handleError);
    return () => {
      el.removeEventListener('load', handleLoad);
      el.removeEventListener('error', handleError);
    };
  }, [record]);

  if (loading) {
    return (
      <div className="min-h-screen w-full bg-slate-950 text-white flex flex-col items-center justify-center p-6 gap-4">
        <div className="w-14 h-14 rounded-2xl bg-orange-500/15 border border-orange-500/30 flex items-center justify-center">
          <Loader2 className="w-7 h-7 text-orange-500 animate-spin" />
        </div>
        <div className="text-center">
          <p className="text-base font-bold tracking-tight">Cargando Realidad Aumentada</p>
          <p className="text-xs text-slate-400 mt-1">
            Descargando proyecto 3D en escala real 1:1...
          </p>
        </div>
      </div>
    );
  }

  if (error || !record) {
    return (
      <div className="min-h-screen w-full bg-slate-950 text-white flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-slate-900 border border-slate-800 rounded-2xl p-6 text-center shadow-2xl">
          <div className="w-12 h-12 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center mx-auto mb-4">
            <AlertTriangle className="w-6 h-6 text-amber-400" />
          </div>
          <h1 className="text-lg font-bold text-white">No se pudo abrir la vista AR</h1>
          <p className="text-sm text-slate-400 mt-2 leading-relaxed">
            {error || 'El código QR no contiene un modelo AR válido.'}
          </p>
          <a
            href="/"
            className="inline-flex items-center justify-center gap-2 mt-5 px-5 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-500 text-white text-xs font-bold uppercase tracking-wider transition-colors"
          >
            Ir a Arquify
          </a>
        </div>
      </div>
    );
  }

  const hasDims =
    typeof record.widthM === 'number' &&
    typeof record.heightM === 'number' &&
    typeof record.depthM === 'number';

  return (
    <div className="relative w-screen h-[100dvh] bg-slate-950 text-white overflow-hidden flex flex-col select-none">
      {/* Header flotante superior */}
      <header className="relative z-20 flex items-center justify-between gap-3 px-4 py-3 bg-slate-950/85 backdrop-blur-md border-b border-white/10">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="font-bellota text-xl font-bold lowercase text-orange-500 tracking-tight shrink-0">
            arquify
          </span>
          <div className="h-4 w-px bg-white/15 shrink-0" />
          <div className="min-w-0">
            <h1 className="text-xs sm:text-sm font-bold text-white truncate">
              {record.projectName}
            </h1>
            <div className="flex items-center gap-2 text-[10px] text-slate-400">
              {hasDims && (
                <span className="inline-flex items-center gap-1 font-mono text-orange-400">
                  <Ruler size={11} />
                  {record.widthM!.toFixed(2)} × {record.heightM!.toFixed(2)} × {record.depthM!.toFixed(2)} m
                </span>
              )}
              {record.moduleCount > 0 && (
                <span className="inline-flex items-center gap-1">
                  <Box size={11} />
                  {record.moduleCount} mód.
                </span>
              )}
            </div>
          </div>
        </div>

        <button
          onClick={() => setShowQrSheet(true)}
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-slate-200 transition-colors cursor-pointer shrink-0"
          title="Mostrar código QR de este proyecto"
        >
          <QrCode size={14} className="text-orange-400" />
          <span className="hidden sm:inline">QR</span>
        </button>
      </header>

      {/* Escena interactiva + Launcher nativo AR */}
      <div className="relative flex-1 w-full bg-gradient-to-b from-slate-100 via-slate-200 to-slate-300">
        {!modelLoaded && (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-slate-950/80 backdrop-blur-xs text-white pointer-events-none gap-3">
            <Loader2 className="w-8 h-8 text-orange-500 animate-spin" />
            <p className="text-xs font-semibold tracking-wide text-slate-200">
              Preparando modelo 3D interactivo...
            </p>
          </div>
        )}

        {modelLoadError && (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-slate-950/85 text-white p-6 text-center gap-2">
            <AlertTriangle className="w-7 h-7 text-amber-400" />
            <p className="text-sm font-semibold">{modelLoadError}</p>
          </div>
        )}

        <model-viewer
          ref={modelViewerRef}
          src={record.modelUrl}
          alt={record.projectName}
          ar
          ar-modes="webxr scene-viewer quick-look"
          ar-scale="fixed"
          ar-placement="floor"
          camera-controls
          touch-action="pan-y"
          shadow-intensity="1"
          shadow-softness="0.8"
          exposure="1.05"
          environment-image="neutral"
          interaction-prompt="auto"
          style={{
            width: '100%',
            height: '100%',
            backgroundColor: 'transparent',
          }}
        >
          <button
            slot="ar-button"
            className="absolute bottom-6 left-1/2 -translate-x-1/2 flex items-center gap-2.5 bg-gradient-to-r from-orange-600 via-orange-500 to-amber-500 active:scale-95 text-white px-7 py-3.5 rounded-full font-bold shadow-2xl shadow-orange-600/40 tracking-wide text-sm border-2 border-white/30 whitespace-nowrap cursor-pointer"
          >
            <Sparkles size={18} />
            <span>Ver en tu espacio (AR)</span>
          </button>
        </model-viewer>
      </div>

      {/* Barra informativa inferior */}
      <footer className="relative z-20 px-4 py-2.5 bg-slate-950/90 border-t border-white/10 text-center">
        {isMobileDevice ? (
          <p className="text-[11px] text-slate-300">
            Rota con un dedo · Pellizca para zoom · Toca{' '}
            <strong className="text-orange-400">“Ver en tu espacio (AR)”</strong> para proyectar en escala real 1:1.
          </p>
        ) : (
          <div className="flex flex-wrap items-center justify-center gap-2 text-[11px] text-slate-300">
            <Smartphone size={13} className="text-orange-400 shrink-0" />
            <span>
              Vista previa 3D en escritorio. Escanea el QR desde tu teléfono o tablet para proyectar en Realidad Aumentada.
            </span>
            <button
              onClick={() => setShowQrSheet(true)}
              className="px-2.5 py-0.5 rounded-md bg-orange-500/20 hover:bg-orange-500/30 border border-orange-500/40 text-orange-300 font-bold cursor-pointer"
            >
              Ver QR
            </button>
          </div>
        )}
      </footer>

      {/* Modal QR rápido dentro del visor (útil si alguien abre el link en PC y quiere pasarlo al celular) */}
      {showQrSheet && (
        <div
          onClick={() => setShowQrSheet(false)}
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xs bg-zinc-900 border border-white/10 rounded-2xl p-5 text-center space-y-3 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-orange-400">
                Escanear en celular
              </span>
              <button
                onClick={() => setShowQrSheet(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>
            <div className="inline-block bg-white p-3.5 rounded-2xl">
              <QRCodeSVG
                value={currentUrl}
                size={196}
                level="M"
                bgColor="#ffffff"
                fgColor="#0f172a"
              />
            </div>
            <p className="text-xs text-slate-400">
              Apunta la cámara de tu iPhone, iPad o Android para abrir este proyecto en Realidad Aumentada.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
