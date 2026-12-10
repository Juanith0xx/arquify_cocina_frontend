import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Sparkles,
  X,
  Camera,
  Download,
  Lock,
  CreditCard,
  Users,
  Utensils,
  Sun,
  Home,
  CheckCircle2,
  AlertCircle,
  Loader2,
  ShieldAlert,
  Zap,
  ChevronDown,
  ChevronUp,
  Eye,
  Layers,
  Lightbulb,
  Wand2,
  RefreshCw,
  ArrowUpRight,
  Info,
} from 'lucide-react';
import { useAdminStore } from '../../store/adminStore';
import { useSupabaseAuthStore } from '../../store/supabaseAuthStore';
import { useKitchenStore } from '../../store/kitchenStore';
import { useStore } from '../../store';
import {
  extractDetailedKitchenBimManifest,
  extractClosetBimManifest,
  DetailedBimManifest,
} from '../../utils/nanoBananaExtractor';
import {
  CameraMode,
  CeilingLightingMode,
  InteriorCameraPose,
  computeInteriorCameraPresets,
} from '../../utils/interiorCameraPlanner';
import {
  captureKitchenForNanoBanana,
  hasKitchenCaptureBridge,
} from './NanoBananaCaptureBridge';
import { InteriorCameraMiniMap } from './InteriorCameraMiniMap';

interface NanoBananaRenderModalProps {
  isOpen: boolean;
  onClose: () => void;
  isLight?: boolean;
  projectId?: string;
}

type HorizonLevel = 'ground_floor' | 'high_floor';
type QualityMode = 'fast' | 'high';

interface PropertyContextSpec {
  id: string;
  label: string;
  defaultHorizon: HorizonLevel;
  compatibleEnvironments: string[];
}

const PROPERTY_CONTEXTS: PropertyContextSpec[] = [
  {
    id: 'Casa Residencial',
    label: 'Casa Residencial',
    defaultHorizon: 'ground_floor',
    compatibleEnvironments: [
      'Jardín / Patio Residencial',
      'Barrio Residencial Arbolado',
      'Campo / Naturaleza Verde',
      'Bosque / Montaña',
      'Casa Costera / Vista al Mar',
    ],
  },
  {
    id: 'Departamento en Altura',
    label: 'Departamento en Altura',
    defaultHorizon: 'high_floor',
    compatibleEnvironments: [
      'Ciudad / Skyline Urbano',
      'Parque Urbano en Altura',
      'Borde Costero / Mar en Altura',
      'Cordillera / Montaña en Altura',
    ],
  },
  {
    id: 'Loft Moderno',
    label: 'Loft / Estudio',
    defaultHorizon: 'ground_floor',
    compatibleEnvironments: [
      'Ciudad / Entorno Urbano',
      'Patio Interior / Terraza',
      'Parque / Vegetación Urbana',
      'Bosque / Naturaleza',
    ],
  },
  {
    id: 'Oficina / Comercial',
    label: 'Oficina / Comercial',
    defaultHorizon: 'high_floor',
    compatibleEnvironments: [
      'Distrito Urbano / Edificios',
      'Avenida / Parque Corporativo',
      'Patio Interior Corporativo',
    ],
  },
];

const LIGHTING_WITH_WINDOWS = [
  { id: 'Mañana Luminosa (Luz Natural Sol)', label: 'Mañana Luminosa (Luz Natural Sol)' },
  { id: 'Atardecer Cálido (Golden Hour)', label: 'Atardecer Cálido (Golden Hour)' },
  { id: 'Iluminación de Estudio de Fotografía', label: 'Estudio Fotográfico (Luz Neutra)' },
  { id: 'Noche Cálida con Luces Ambientales', label: 'Noche Cálida (Interior + Exterior Nocturno)' },
];

const LIGHTING_NO_WINDOWS = [
  { id: 'Luz Día Difusa (Arquitectónica)', label: 'Luz Día Difusa (Arquitectónica Interior)' },
  { id: 'Iluminación de Estudio de Fotografía', label: 'Estudio Fotográfico (Luz Neutra)' },
  { id: 'Noche Cálida con Luces Ambientales', label: 'Ambiente Cálido Nocturno (3000K)' },
];

export function NanoBananaRenderModal({
  isOpen,
  onClose,
  isLight = false,
  projectId,
}: NanoBananaRenderModalProps) {
  const { currentUser, getUserNanoBananaCredits, deductNanoBananaCredit } = useAdminStore();
  const supabaseUser = useSupabaseAuthStore((state) => state.user);

  const effectiveRole = currentUser?.role || supabaseUser?.role || 'designer';
  const isSuperAdmin = effectiveRole === 'superadmin' || currentUser?.email?.includes('marcelo@robfu');
  const isFreeUser = effectiveRole === 'free_user';

  const credits = getUserNanoBananaCredits(currentUser?.email || supabaseUser?.email, effectiveRole);

  const kitchenState = useKitchenStore();
  const closetModules = useStore((state) => state.modules);

  const isKitchenProject = Boolean(kitchenState.cabinets && kitchenState.cabinets.length > 0);
  const spaceType: 'kitchen' | 'closet' = isKitchenProject ? 'kitchen' : 'closet';
  const canUseInteriorCamera = isKitchenProject && hasKitchenCaptureBridge();

  const auditedBim: DetailedBimManifest | null = useMemo(() => {
    try {
      if (kitchenState.cabinets && kitchenState.cabinets.length > 0) {
        return extractDetailedKitchenBimManifest(kitchenState);
      }
      if (closetModules && closetModules.length > 0) {
        return extractClosetBimManifest(useStore.getState());
      }
      return null;
    } catch (e) {
      console.warn('Error al extraer auditoría BIM:', e);
      return null;
    }
  }, [
    kitchenState.cabinets,
    kitchenState.countertopConfig,
    kitchenState.qstoneCatalog,
    kitchenState.islandBackConfig,
    kitchenState.architecturalElements,
    kitchenState.spaceDecoration,
    kitchenState.walls,
    kitchenState.roomConfig,
    kitchenState.showSocle,
    kitchenState.socleFinish,
    kitchenState.socleHeight,
    kitchenState.handleConfig,
    kitchenState.golaSystem,
    kitchenState.floorType,
    kitchenState.wallColor,
    closetModules,
  ]);

  const modeledWindowCount = useMemo(() => {
    if (!isKitchenProject) return 0;
    const arch = kitchenState.architecturalElements || [];
    return arch.filter((el: any) => el?.type === 'window').length;
  }, [isKitchenProject, kitchenState.architecturalElements]);

  const hasModeledWindows = modeledWindowCount > 0;
  const hasIsland = Boolean(auditedBim?.hasIsland);
  const hasUpperCabinets = Boolean((auditedBim?.breakdown?.wallCount || 0) > 0);
  const ceilingHeightCm = Number(kitchenState.roomConfig?.wallHeight) || 250;

  // Presets de cámara 1ª persona calculados desde el polígono del recinto
  const cameraPresets = useMemo(
    () => computeInteriorCameraPresets(kitchenState.roomConfig, kitchenState.cabinets || []),
    [kitchenState.roomConfig, kitchenState.cabinets]
  );

  // 1. Estado de Cámara y Techo
  const [cameraMode, setCameraMode] = useState<CameraMode>('current_3d');
  const [activePose, setActivePose] = useState<InteriorCameraPose>(() => cameraPresets[0]);
  const [bypassRearWall, setBypassRearWall] = useState<boolean>(true);
  const [includeCeiling, setIncludeCeiling] = useState<boolean>(false);
  const [ceilingLighting, setCeilingLighting] = useState<CeilingLightingMode>('recessed_downlights');
  const [underCabinetLed, setUnderCabinetLed] = useState<boolean>(false);
  const [previewSnapshot, setPreviewSnapshot] = useState<string | null>(null);
  const [isRefreshingPreview, setIsRefreshingPreview] = useState<boolean>(false);

  // 2. Estado de Contexto, Exterior, Iluminación, Staging y Calidad
  const [propertyType, setPropertyType] = useState<string>('Casa Residencial');
  const [environment, setEnvironment] = useState<string>('Jardín / Patio Residencial');
  const [horizonLevel, setHorizonLevel] = useState<HorizonLevel>('ground_floor');
  const [lighting, setLighting] = useState<string>(
    hasModeledWindows ? LIGHTING_WITH_WINDOWS[0].id : LIGHTING_NO_WINDOWS[0].id
  );
  const [hasPeople, setHasPeople] = useState<boolean>(false);
  const [stagingLevel, setStagingLevel] = useState<number>(0); // 0=Puro, 1=Sutil, 2=Equilibrado, 3=Vivido
  const [qualityMode, setQualityMode] = useState<QualityMode>('high');

  // 3. Estado del flujo de generación y post-render
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [isPostProcessing, setIsPostProcessing] = useState<boolean>(false);
  const [progressStatus, setProgressStatus] = useState<string>('');
  const [resultImage, setResultImage] = useState<string | null>(null);
  const [resultMeta, setResultMeta] = useState<{ modelUsed?: string; resolution?: string }>({});
  const [lastWindowMask, setLastWindowMask] = useState<string | null>(null);
  const [showWindowEditPanel, setShowWindowEditPanel] = useState<boolean>(false);
  const [windowEditEnv, setWindowEditEnv] = useState<string>('Jardín / Patio Residencial');
  const [savedProjectName, setSavedProjectName] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [showUpgradeModal, setShowUpgradeModal] = useState<boolean>(false);
  const [showRechargeModal, setShowRechargeModal] = useState<boolean>(false);
  const [showBimDetails, setShowBimDetails] = useState<boolean>(false);

  // Mantener coherencia cuando cambian las propiedades del proyecto
  const activePropertySpec = useMemo(
    () => PROPERTY_CONTEXTS.find((p) => p.id === propertyType) || PROPERTY_CONTEXTS[0],
    [propertyType]
  );

  useEffect(() => {
    if (!activePropertySpec.compatibleEnvironments.includes(environment)) {
      setEnvironment(activePropertySpec.compatibleEnvironments[0]);
    }
    setHorizonLevel(activePropertySpec.defaultHorizon);
  }, [activePropertySpec]);

  useEffect(() => {
    const validLights = hasModeledWindows ? LIGHTING_WITH_WINDOWS : LIGHTING_NO_WINDOWS;
    if (!validLights.some((l) => l.id === lighting)) {
      setLighting(validLights[0].id);
    }
  }, [hasModeledWindows]);

  useEffect(() => {
    if (!hasIsland && ceilingLighting === 'island_pendants') {
      setCeilingLighting('recessed_downlights');
    }
  }, [hasIsland, ceilingLighting]);

  useEffect(() => {
    if (cameraPresets.length > 0 && activePose?.id !== 'custom') {
      const match = cameraPresets.find((p) => p.id === activePose?.id) || cameraPresets[0];
      setActivePose(match);
    }
  }, [cameraPresets]);

  // Refrescar vista previa WebGL cuando el usuario ajusta cámara interior o techo
  const refreshLivePreview = useCallback(async () => {
    if (!isOpen || !canUseInteriorCamera || kitchenState.viewMode === '2d' || resultImage) return;
    setIsRefreshingPreview(true);
    try {
      const shot = await captureKitchenForNanoBanana({
        cameraMode,
        cameraPose: activePose,
        bypassRearWall,
        includeCeiling,
        ceilingLighting,
        lightingMood: lighting,
        isPreview: true,
        generateWindowMask: false,
      });
      if (shot?.imageDataUrl) {
        setPreviewSnapshot(shot.imageDataUrl);
      }
    } catch (e) {
      console.warn('Error actualizando vista previa 3D:', e);
    } finally {
      setIsRefreshingPreview(false);
    }
  }, [
    isOpen,
    canUseInteriorCamera,
    kitchenState.viewMode,
    resultImage,
    cameraMode,
    activePose,
    bypassRearWall,
    includeCeiling,
    ceilingLighting,
    lighting,
  ]);

  useEffect(() => {
    if (!isOpen || resultImage || !canUseInteriorCamera) return;
    if (cameraMode !== 'first_person_interior' && !includeCeiling) {
      setPreviewSnapshot(null);
      return;
    }
    const timer = window.setTimeout(() => {
      refreshLivePreview();
    }, 160);
    return () => window.clearTimeout(timer);
  }, [isOpen, resultImage, canUseInteriorCamera, cameraMode, includeCeiling, refreshLivePreview]);

  if (!isOpen) return null;

  const handleSelectCameraMode = (mode: CameraMode) => {
    setCameraMode(mode);
    if (mode === 'first_person_interior') {
      setIncludeCeiling(true);
      if (!activePose && cameraPresets[0]) {
        setActivePose(cameraPresets[0]);
      }
    }
  };

  const captureFallbackCanvas = (): string => {
    const canvas = document.querySelector('canvas');
    if (!canvas) return '';
    const maxDim = 1536;
    let w = canvas.width;
    let h = canvas.height;
    if (w > maxDim || h > maxDim) {
      if (w > h) {
        h = Math.round((h * maxDim) / w);
        w = maxDim;
      } else {
        w = Math.round((w * maxDim) / h);
        h = maxDim;
      }
    }
    const tempCanvas = document.createElement('canvas');
    tempCanvas.width = w;
    tempCanvas.height = h;
    const ctx = tempCanvas.getContext('2d');
    if (ctx) {
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(canvas, 0, 0, w, h);
      return tempCanvas.toDataURL('image/png');
    }
    return canvas.toDataURL('image/png');
  };

  const handleGenerate = async () => {
    setErrorMessage(null);

    if (isFreeUser) {
      setShowUpgradeModal(true);
      return;
    }

    if (!isSuperAdmin && credits <= 0) {
      setShowRechargeModal(true);
      return;
    }

    const currentKitchenSnapshot = useKitchenStore.getState();
    if (currentKitchenSnapshot.cabinets.length > 0 && currentKitchenSnapshot.viewMode === '2d') {
      setErrorMessage(
        'Estás en Vista 2D. Cambia a Vista 3D antes de generar el render fotográfico para capturar los muebles en perspectiva real.'
      );
      return;
    }

    setIsGenerating(true);
    setProgressStatus('Preparando encuadre 3D, techo y limpieza de overlays...');

    let canvasDataUrl = '';
    let capturedWindowMask: string | null = null;
    let capturedAspectRatio = '16:9';

    const prevKitchenUi = {
      activeCabinetId: currentKitchenSnapshot.activeCabinetId,
      activeArchElementId: currentKitchenSnapshot.activeArchElementId,
      activeWallId: currentKitchenSnapshot.activeWallId,
      showMep: currentKitchenSnapshot.showMep,
      showMepDimensions: currentKitchenSnapshot.showMepDimensions,
      showMepClashes: currentKitchenSnapshot.showMepClashes,
      isWallDecoTabOpen: currentKitchenSnapshot.isWallDecoTabOpen,
      activeDecoWallId: currentKitchenSnapshot.activeDecoWallId,
    };
    const prevShowDimensions = useStore.getState().showDimensions;

    try {
      useKitchenStore.setState({
        activeCabinetId: null,
        activeArchElementId: null,
        activeWallId: null,
        showMep: false,
        showMepDimensions: false,
        showMepClashes: false,
        isWallDecoTabOpen: false,
        activeDecoWallId: null,
      });
      useStore.setState({ showDimensions: false });

      await new Promise((r) => requestAnimationFrame(r));
      await new Promise((r) => requestAnimationFrame(r));

      if (canUseInteriorCamera) {
        const shot = await captureKitchenForNanoBanana({
          cameraMode,
          cameraPose: activePose,
          bypassRearWall,
          includeCeiling,
          ceilingLighting,
          lightingMood: lighting,
          targetWidth: 1536,
          targetHeight: 864,
          generateWindowMask: hasModeledWindows,
          isPreview: false,
        });
        if (shot?.imageDataUrl) {
          canvasDataUrl = shot.imageDataUrl;
          capturedWindowMask = shot.windowMaskDataUrl || null;
          capturedAspectRatio = shot.aspectRatio || '16:9';
        }
      }

      if (!canvasDataUrl) {
        canvasDataUrl = captureFallbackCanvas();
      }
    } catch (err) {
      console.warn('Advertencia al capturar escena 3D:', err);
      canvasDataUrl = captureFallbackCanvas();
    } finally {
      useKitchenStore.setState(prevKitchenUi);
      useStore.setState({ showDimensions: prevShowDimensions });
    }

    if (!canvasDataUrl) {
      setIsGenerating(false);
      setErrorMessage('No se pudo capturar la vista 3D actual. Asegúrate de estar en Vista 3D.');
      return;
    }

    try {
      setProgressStatus('Auditando despiece BIM pieza por pieza (Fidelidad 1:1)...');
      await new Promise((r) => setTimeout(r, 150));

      let bimManifest: DetailedBimManifest | null = null;
      try {
        const freshKitchen = useKitchenStore.getState();
        if (freshKitchen.cabinets && freshKitchen.cabinets.length > 0) {
          bimManifest = extractDetailedKitchenBimManifest(freshKitchen);
        } else {
          const freshCloset = useStore.getState();
          if (freshCloset.modules && freshCloset.modules.length > 0) {
            bimManifest = extractClosetBimManifest(freshCloset);
          }
        }
      } catch (e) {
        console.warn('No se pudo extraer bimManifest detallado:', e);
        bimManifest = auditedBim;
      }

      setProgressStatus(
        qualityMode === 'high'
          ? 'Renderizando en 2K con Nano Banana 3 (Razonamiento Espacial Alto)...'
          : 'Renderizando Vista Rápida 1K con Nano Banana 3...'
      );

      const effectiveEnvironment = hasModeledWindows
        ? environment
        : 'Interior (Muros Ciegos / Sin Ventanas)';

      const response = await fetch('/api/render', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'generate',
          imageBase64: canvasDataUrl,
          propertyType,
          environment: effectiveEnvironment,
          horizonLevel,
          lighting,
          hasPeople,
          hasProps: stagingLevel > 0,
          stagingIntensity: Math.max(1, stagingLevel),
          stagingLevel,
          qualityMode,
          aspectRatio: capturedAspectRatio,
          cameraMode: canUseInteriorCamera ? cameraMode : 'current_3d',
          includeCeiling: canUseInteriorCamera ? includeCeiling : false,
          ceilingLighting,
          ceilingHeightCm,
          underCabinetLed: hasUpperCabinets && underCabinetLed,
          spaceType,
          bimManifest,
        }),
      });

      const data = await response.json();
      if (!response.ok || !data.imageUrl) {
        throw new Error(data.error || 'No se pudo generar la imagen fotográfica');
      }

      deductNanoBananaCredit({
        userId: currentUser?.id || supabaseUser?.id,
        userEmail: currentUser?.email || supabaseUser?.email,
        userName: currentUser?.full_name || supabaseUser?.full_name,
        propertyType,
        environment: effectiveEnvironment,
        lighting,
        hasPeople,
        hasProps: stagingLevel > 0,
      });

      setResultImage(data.imageUrl);
      setResultMeta({ modelUsed: data.modelUsed, resolution: data.resolution });
      setLastWindowMask(capturedWindowMask);
      setWindowEditEnv(environment);
      setShowWindowEditPanel(false);

      // Guardar automáticamente el render en el proyecto activo
      try {
        const adminStore = useAdminStore.getState();
        const targetId =
          projectId ||
          adminStore.activeProjectId ||
          (adminStore.projects.length > 0 ? adminStore.projects[0].id : null);
        if (targetId) {
          adminStore.addProjectAiRender(targetId, {
            url: data.imageUrl,
            propertyType,
            environment: effectiveEnvironment,
            lighting,
            hasPeople,
            hasProps: stagingLevel > 0,
          });
          const matched = adminStore.projects.find((p) => p.id === targetId);
          if (matched) setSavedProjectName(matched.name);
        }
      } catch (saveErr) {
        console.warn('Error al asociar render AI con el proyecto:', saveErr);
      }
    } catch (err: any) {
      console.error('Error al generar render con NanoBanana 3:', err);
      let rawMsg = String(err?.message || err || '');
      if (rawMsg.includes('429') || rawMsg.includes('Quota exceeded') || rawMsg.includes('RESOURCE_EXHAUSTED')) {
        rawMsg =
          'Límite de cuota alcanzado (Error 429) para Nano Banana 3. Verifica la facturación de tu API Key de Google GenAI para continuar generando renders.';
      } else if (rawMsg.startsWith('{')) {
        try {
          const parsed = JSON.parse(rawMsg);
          rawMsg = parsed.error?.message || parsed.error || rawMsg;
        } catch {
          // ignore
        }
      }
      setErrorMessage(rawMsg || 'Ocurrió un error al procesar el render fotográfico. Intenta nuevamente.');
    } finally {
      setIsGenerating(false);
      setProgressStatus('');
    }
  };

  const handleUpscale4K = async () => {
    if (!resultImage || isPostProcessing) return;
    setErrorMessage(null);
    setIsPostProcessing(true);
    setProgressStatus('Escalando render aprobado a 4K Ultra HD sin alterar muebles...');
    try {
      const response = await fetch('/api/render', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'upscale',
          imageBase64: resultImage,
          aspectRatio: '16:9',
        }),
      });
      const data = await response.json();
      if (!response.ok || !data.imageUrl) {
        throw new Error(data.error || 'No se pudo escalar a 4K');
      }
      setResultImage(data.imageUrl);
      setResultMeta({ modelUsed: data.modelUsed, resolution: '4K' });
    } catch (err: any) {
      setErrorMessage(err?.message || 'Error al escalar el render a 4K.');
    } finally {
      setIsPostProcessing(false);
      setProgressStatus('');
    }
  };

  const handleEditWindowsOnly = async () => {
    if (!resultImage || !lastWindowMask || isPostProcessing) return;
    setErrorMessage(null);
    setIsPostProcessing(true);
    setProgressStatus('Actualizando únicamente el paisaje detrás de las ventanas (máscara bloqueada)...');
    try {
      const response = await fetch('/api/render', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'edit_windows',
          imageBase64: resultImage,
          windowMaskBase64: lastWindowMask,
          environment: windowEditEnv,
          horizonLevel,
          lighting,
          aspectRatio: '16:9',
        }),
      });
      const data = await response.json();
      if (!response.ok || !data.imageUrl) {
        throw new Error(data.error || 'No se pudo actualizar la vista exterior');
      }
      setResultImage(data.imageUrl);
      setResultMeta((prev) => ({ ...prev, modelUsed: data.modelUsed }));
      setEnvironment(windowEditEnv);
      setShowWindowEditPanel(false);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Error al editar la vista exterior.');
    } finally {
      setIsPostProcessing(false);
      setProgressStatus('');
    }
  };

  const handleDownloadImage = () => {
    if (!resultImage) return;
    try {
      const adminStore = useAdminStore.getState();
      const targetId =
        projectId ||
        adminStore.activeProjectId ||
        (adminStore.projects.length > 0 ? adminStore.projects[0].id : null);
      if (targetId) {
        adminStore.addProjectAiRender(targetId, {
          url: resultImage,
          propertyType,
          environment: hasModeledWindows ? environment : 'Interior (Muros Ciegos)',
          lighting,
          hasPeople,
          hasProps: stagingLevel > 0,
        });
        const matched = adminStore.projects.find((p) => p.id === targetId);
        if (matched) setSavedProjectName(matched.name);
      }
    } catch (e) {
      console.warn('Error al guardar render al descargar:', e);
    }

    const a = document.createElement('a');
    a.href = resultImage;
    a.download = `render_ai_nb3_${Date.now()}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const lightingOptions = hasModeledWindows ? LIGHTING_WITH_WINDOWS : LIGHTING_NO_WINDOWS;

  const stagingDescriptions =
    spaceType === 'closet'
      ? [
          'Clóset 100% puro: sin ropa ni adornos extra. Ideal para validación técnica de distribución.',
          'Minimalista: 2 o 3 prendas dobladas o cajas neutras solo en nichos abiertos.',
          'Editorial equilibrado: selección ordenada de textiles y cajas en repisas abiertas.',
          'Boutique vivido: guardarropa estilizado en espacios abiertos manteniendo puertas cerradas.',
        ]
      : [
          'Proyecto 100% puro: cubiertas completamente despejadas sin objetos añadidos.',
          'Minimalista: 1 o 2 acentos sutiles sobre cubierta libre (90% despejada).',
          'Editorial equilibrado: cafetera, tabla de madera, hierbas y toalla de lino (Recomendado).',
          'Cocina vivida: cafetera, tabla, cerámica, hierbas y frutero sin tapar muebles ni grifería.',
        ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/80 backdrop-blur-md animate-in fade-in duration-200">
      <div
        className={`w-full max-w-5xl max-h-[93vh] rounded-2xl border shadow-2xl flex flex-col overflow-hidden transition-colors ${
          isLight ? 'bg-white border-slate-200 text-slate-900' : 'bg-zinc-900 border-white/10 text-white'
        }`}
      >
        {/* Header */}
        <div
          className={`flex items-center justify-between px-6 py-4 border-b ${
            isLight ? 'border-slate-200 bg-slate-50' : 'border-white/10 bg-black/40'
          }`}
        >
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-gradient-to-tr from-orange-500 to-amber-500 text-white rounded-xl shadow-md shadow-orange-500/20">
              <Camera size={22} />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-extrabold text-base sm:text-lg tracking-tight">Render AI</h3>
                <span className="px-2 py-0.5 text-[10px] font-black uppercase tracking-wider rounded-full bg-orange-500/20 text-orange-400 border border-orange-500/30">
                  Nano Banana 3
                </span>
                <span className="px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider rounded-full bg-emerald-500/15 text-emerald-500 border border-emerald-500/30">
                  Fidelidad BIM 1:1
                </span>
              </div>
              <p className={`text-xs ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                Geometría bloqueada por píxel, cámara interior con techo real y control inteligente de ventanas
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div
              className={`flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-bold ${
                isSuperAdmin
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-500'
                  : isFreeUser
                  ? 'bg-amber-500/10 border-amber-500/30 text-amber-500'
                  : credits > 0
                  ? 'bg-orange-500/10 border-orange-500/30 text-orange-400'
                  : 'bg-red-500/10 border-red-500/30 text-red-400'
              }`}
            >
              <Zap size={14} className="fill-current" />
              <span>
                {isSuperAdmin
                  ? 'Créditos: Ilimitados (SuperAdmin)'
                  : isFreeUser
                  ? 'Plan Gratuito 🔒'
                  : `${credits} / 100 Créditos`}
              </span>
            </div>

            <button
              onClick={onClose}
              className={`p-2 rounded-xl transition-colors cursor-pointer ${
                isLight ? 'hover:bg-slate-200 text-slate-500' : 'hover:bg-white/10 text-slate-400'
              }`}
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Contenido Principal */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">
          {resultImage ? (
            /* VISTA DE RESULTADO + ACCIONES POST-RENDER NANO BANANA 3 */
            <div className="space-y-4 animate-in zoom-in-95 duration-200">
              <div className="relative rounded-2xl overflow-hidden border border-white/10 shadow-2xl bg-black">
                <img
                  src={resultImage}
                  alt="Render AI Nano Banana 3"
                  className="w-full h-auto max-h-[58vh] object-contain mx-auto"
                />
                {isPostProcessing && (
                  <div className="absolute inset-0 bg-black/65 backdrop-blur-sm flex flex-col items-center justify-center gap-3 text-white p-4">
                    <Loader2 size={32} className="animate-spin text-orange-400" />
                    <span className="text-xs font-bold text-center">{progressStatus}</span>
                  </div>
                )}
                <div className="absolute top-3 left-3 flex items-center gap-2">
                  {resultMeta.modelUsed && (
                    <span className="px-2.5 py-1 rounded-lg bg-black/70 backdrop-blur text-[10px] font-mono font-bold text-orange-300 border border-white/15">
                      {resultMeta.modelUsed} {resultMeta.resolution ? `· ${resultMeta.resolution}` : ''}
                    </span>
                  )}
                </div>
                <div className="absolute top-3 right-3 flex items-center gap-2">
                  <button
                    onClick={handleDownloadImage}
                    disabled={isPostProcessing}
                    className="flex items-center gap-2 px-4 py-2 bg-orange-500 hover:bg-orange-400 text-black font-extrabold text-xs uppercase tracking-wider rounded-xl shadow-lg transition-transform active:scale-95 cursor-pointer disabled:opacity-50"
                  >
                    <Download size={15} />
                    <span>Descargar</span>
                  </button>
                </div>
              </div>

              {/* Barra de mejoras quirúrgicas post-render */}
              <div
                className={`flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 p-4 rounded-xl border ${
                  isLight
                    ? 'bg-orange-50/70 border-orange-200'
                    : 'bg-orange-500/5 border-orange-500/20'
                }`}
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-xs font-semibold text-orange-500">
                    <CheckCircle2 size={16} />
                    <span>Render generado preservando la distribución y geometría exacta del proyecto.</span>
                  </div>
                  {savedProjectName && (
                    <div className="flex items-center gap-1.5 text-xs text-emerald-500 font-bold pl-6">
                      <Sparkles size={13} />
                      <span>
                        Guardado automáticamente en: <u>{savedProjectName}</u>
                      </span>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {resultMeta.resolution !== '4K' && (
                    <button
                      type="button"
                      onClick={handleUpscale4K}
                      disabled={isPostProcessing}
                      className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-extrabold bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-500 transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <ArrowUpRight size={14} />
                      <span>Mejorar a 4K (Upscale)</span>
                    </button>
                  )}

                  {hasModeledWindows && lastWindowMask && (
                    <button
                      type="button"
                      onClick={() => setShowWindowEditPanel((v) => !v)}
                      disabled={isPostProcessing}
                      className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-extrabold bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/30 text-sky-500 transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <Wand2 size={14} />
                      <span>Cambiar solo vista exterior</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setResultImage(null);
                      setShowWindowEditPanel(false);
                    }}
                    disabled={isPostProcessing}
                    className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                      isLight
                        ? 'bg-white hover:bg-slate-100 border-slate-300 text-slate-800'
                        : 'bg-white/10 hover:bg-white/20 border-white/10 text-white'
                    }`}
                  >
                    Configurar Nuevo Render
                  </button>
                </div>
              </div>

              {/* Panel quirúrgico de cambio de paisaje exterior con máscara dura */}
              {showWindowEditPanel && lastWindowMask && (
                <div
                  className={`p-4 rounded-xl border space-y-3 ${
                    isLight
                      ? 'bg-sky-50 border-sky-200 text-slate-800'
                      : 'bg-sky-500/10 border-sky-500/30 text-slate-100'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className="text-xs font-extrabold uppercase tracking-wider text-sky-500">
                        Edición Enmascarada de Ventanas (Muebles 100% Bloqueados)
                      </h4>
                      <p className={`text-[11px] ${isLight ? 'text-slate-600' : 'text-slate-300'}`}>
                        Nano Banana 3 reemplazará únicamente los vidrios detectados sin volver a renderizar los muebles.
                      </p>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {activePropertySpec.compatibleEnvironments.map((envOpt) => (
                      <button
                        key={envOpt}
                        type="button"
                        onClick={() => setWindowEditEnv(envOpt)}
                        className={`p-2.5 rounded-xl border text-[11px] font-bold text-left transition-all cursor-pointer ${
                          windowEditEnv === envOpt
                            ? 'bg-sky-500/20 border-sky-500 text-sky-500'
                            : isLight
                            ? 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                            : 'bg-black/30 border-white/10 text-slate-300 hover:bg-white/10'
                        }`}
                      >
                        {envOpt}
                      </button>
                    ))}
                  </div>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowWindowEditPanel(false)}
                      className="px-3 py-1.5 rounded-lg text-xs font-bold border border-slate-300/30 cursor-pointer"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      onClick={handleEditWindowsOnly}
                      disabled={isPostProcessing}
                      className="px-4 py-1.5 rounded-lg text-xs font-extrabold bg-sky-500 hover:bg-sky-400 text-white cursor-pointer disabled:opacity-50"
                    >
                      Aplicar Vista en Ventanas
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            /* FORMULARIO REDISEÑADO SIN CONTRADICCIONES */
            <div className="space-y-5">
              {/* BLOQUE 1: ENCUADRE INTERIOR Y TECHO (Solo en Cocina 3D con puente activo) */}
              {canUseInteriorCamera && (
                <div
                  className={`p-4 rounded-2xl border space-y-4 ${
                    isLight ? 'bg-slate-50/80 border-slate-200' : 'bg-white/[0.03] border-white/10'
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-orange-500">
                        <Eye size={14} />
                        <span>1. Punto de Vista y Techo del Recinto</span>
                      </div>
                      <p className={`text-[11px] mt-0.5 ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                        Captura desde dentro de la cocina a altura humana (1,58 m) y cierra el cielo raso a {(ceilingHeightCm / 100).toFixed(2)} m para evitar distorsiones.
                      </p>
                    </div>

                    {/* Segmented Control de Modo de Cámara */}
                    <div
                      className={`inline-flex p-1 rounded-xl border ${
                        isLight ? 'bg-white border-slate-200' : 'bg-black/40 border-white/10'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => handleSelectCameraMode('current_3d')}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                          cameraMode === 'current_3d'
                            ? 'bg-orange-500 text-black shadow-sm'
                            : isLight
                            ? 'text-slate-600 hover:text-slate-900'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        Vista Actual 3D
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSelectCameraMode('first_person_interior')}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                          cameraMode === 'first_person_interior'
                            ? 'bg-orange-500 text-black shadow-sm'
                            : isLight
                            ? 'text-slate-600 hover:text-slate-900'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        Parado en la Cocina (1ª Persona)
                      </button>
                    </div>
                  </div>

                  {/* Controles de Cámara 1ª Persona + Mini-Planta + Vista Previa WebGL */}
                  {cameraMode === 'first_person_interior' && (
                    <div className="space-y-3">
                      {/* Presets rápidos de ángulo */}
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {cameraPresets.map((preset) => (
                            <button
                              key={preset.id}
                              type="button"
                              onClick={() => setActivePose(preset)}
                              className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-bold transition-all cursor-pointer ${
                                activePose?.id === preset.id
                                  ? 'bg-orange-500/20 border-orange-500 text-orange-500'
                                  : isLight
                                  ? 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                                  : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'
                              }`}
                            >
                              {preset.label}
                            </button>
                          ))}
                        </div>

                        <label className="flex items-center gap-2 text-[11px] font-semibold cursor-pointer">
                          <input
                            type="checkbox"
                            checked={bypassRearWall}
                            onChange={(e) => setBypassRearWall(e.target.checked)}
                            className="w-3.5 h-3.5 accent-orange-500 cursor-pointer"
                          />
                          <span className={isLight ? 'text-slate-700' : 'text-slate-300'}>
                            Atravesar muro trasero (espacios estrechos)
                          </span>
                        </label>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <InteriorCameraMiniMap
                          roomConfig={kitchenState.roomConfig}
                          cabinets={kitchenState.cabinets || []}
                          architecturalElements={kitchenState.architecturalElements || []}
                          presets={cameraPresets}
                          activePose={activePose}
                          onChangePose={setActivePose}
                          isLight={isLight}
                        />

                        {/* Vista previa real del encuadre WebGL */}
                        <div
                          className={`relative rounded-xl border overflow-hidden h-44 flex items-center justify-center ${
                            isLight ? 'bg-slate-200 border-slate-300' : 'bg-black border-white/10'
                          }`}
                        >
                          {previewSnapshot ? (
                            <img
                              src={previewSnapshot}
                              alt="Vista previa de encuadre 3D"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <span className="text-xs text-slate-400">Calculando encuadre 3D...</span>
                          )}
                          <div className="absolute top-2 left-2 px-2 py-0.5 rounded bg-black/70 text-[10px] font-bold text-white flex items-center gap-1.5">
                            <span>Vista Previa 3D</span>
                            {isRefreshingPreview && <Loader2 size={10} className="animate-spin text-orange-400" />}
                          </div>
                          <button
                            type="button"
                            onClick={refreshLivePreview}
                            title="Actualizar vista previa"
                            className="absolute top-2 right-2 p-1.5 rounded-lg bg-black/70 hover:bg-black/90 text-white cursor-pointer"
                          >
                            <RefreshCw size={12} />
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Techo y Luminarias Arquitectónicas */}
                  <div
                    className={`pt-3 border-t space-y-3 ${
                      isLight ? 'border-slate-200' : 'border-white/10'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="flex items-center gap-2.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={includeCeiling}
                          onChange={(e) => setIncludeCeiling(e.target.checked)}
                          className="w-4 h-4 accent-orange-500 cursor-pointer"
                        />
                        <div className="flex items-center gap-1.5">
                          <Layers size={14} className="text-orange-500" />
                          <span className="text-xs font-bold">
                            Incluir Techo (Cielo Raso a {(ceilingHeightCm / 100).toFixed(2)} m)
                          </span>
                        </div>
                      </label>

                      {hasUpperCabinets && (
                        <label className="flex items-center gap-2 text-[11px] font-semibold cursor-pointer">
                          <input
                            type="checkbox"
                            checked={underCabinetLed}
                            onChange={(e) => setUnderCabinetLed(e.target.checked)}
                            className="w-3.5 h-3.5 accent-orange-500 cursor-pointer"
                          />
                          <span className={isLight ? 'text-slate-700' : 'text-slate-300'}>
                            Tira LED cálida bajo muebles aéreos
                          </span>
                        </label>
                      )}
                    </div>

                    {includeCeiling && (
                      <div className="space-y-2">
                        <div className="flex items-center gap-1.5 text-[11px] font-bold text-orange-500">
                          <Lightbulb size={13} />
                          <span>Iluminación Arquitectónica del Techo (guía geométrica en 3D)</span>
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                          {[
                            {
                              id: 'smooth_clean' as CeilingLightingMode,
                              title: 'Cielo Liso',
                              desc: 'Blanco mate sin artefactos',
                              disabled: false,
                            },
                            {
                              id: 'recessed_downlights' as CeilingLightingMode,
                              title: 'Focos Empotrados',
                              desc: 'Grilla LED alineada',
                              disabled: false,
                            },
                            {
                              id: 'island_pendants' as CeilingLightingMode,
                              title: 'Colgantes en Isla',
                              desc: hasIsland ? 'Colgantes + empotrados' : 'Requiere isla en 3D',
                              disabled: !hasIsland,
                            },
                            {
                              id: 'indirect_led' as CeilingLightingMode,
                              title: 'LED Indirecto',
                              desc: 'Foseado perimetral cálido',
                              disabled: false,
                            },
                          ].map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              disabled={opt.disabled}
                              onClick={() => setCeilingLighting(opt.id)}
                              className={`p-2.5 rounded-xl border text-left transition-all ${
                                opt.disabled
                                  ? 'opacity-40 cursor-not-allowed border-slate-500/20'
                                  : ceilingLighting === opt.id
                                  ? 'bg-orange-500/15 border-orange-500 text-orange-500 shadow-sm cursor-pointer'
                                  : isLight
                                  ? 'bg-white hover:bg-slate-100 border-slate-200 text-slate-700 cursor-pointer'
                                  : 'bg-white/5 hover:bg-white/10 border-white/10 text-slate-300 cursor-pointer'
                              }`}
                            >
                              <div className="text-xs font-bold">{opt.title}</div>
                              <div className={`text-[10px] mt-0.5 ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                                {opt.desc}
                              </div>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* BLOQUES 2, 3 y 4 en Grid de 2 Columnas */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {/* Columna Izquierda: Contexto e Inmueble + Vista Exterior Coherente */}
                <div className="space-y-4">
                  <div>
                    <label className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-orange-500 mb-2">
                      <Home size={14} />
                      <span>{canUseInteriorCamera ? '2' : '1'}. Tipo de Inmueble</span>
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      {PROPERTY_CONTEXTS.map((ctx) => (
                        <button
                          key={ctx.id}
                          type="button"
                          onClick={() => setPropertyType(ctx.id)}
                          className={`p-3 rounded-xl border text-xs font-bold text-left transition-all cursor-pointer ${
                            propertyType === ctx.id
                              ? 'bg-orange-500/15 border-orange-500 text-orange-500 shadow-sm'
                              : isLight
                              ? 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-700'
                              : 'bg-white/5 hover:bg-white/10 border-white/10 text-slate-300'
                          }`}
                        >
                          {ctx.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <label className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-orange-500">
                        <Sparkles size={14} />
                        <span>{canUseInteriorCamera ? '3' : '2'}. Vista Exterior (Ventanas)</span>
                      </label>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                          hasModeledWindows
                            ? 'bg-sky-500/15 border-sky-500/30 text-sky-500'
                            : isLight
                            ? 'bg-slate-100 border-slate-200 text-slate-500'
                            : 'bg-white/5 border-white/10 text-slate-400'
                        }`}
                      >
                        {hasModeledWindows
                          ? `${modeledWindowCount} ventana${modeledWindowCount > 1 ? 's' : ''} detectada${modeledWindowCount > 1 ? 's' : ''}`
                          : '0 ventanas en 3D'}
                      </span>
                    </div>

                    {!hasModeledWindows ? (
                      <div
                        className={`p-3.5 rounded-xl border flex items-start gap-2.5 text-xs ${
                          isLight
                            ? 'bg-slate-50 border-slate-200 text-slate-600'
                            : 'bg-white/5 border-white/10 text-slate-300'
                        }`}
                      >
                        <Info size={16} className="shrink-0 mt-0.5 text-slate-400" />
                        <div className="leading-relaxed">
                          <span className="font-bold">Recinto cerrado (muros sólidos):</span> Tu modelo 3D no tiene ventanas modeladas, por lo que las vistas exteriores se desactivan automáticamente para evitar que la IA invente aberturas en muros ciegos.
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        <div className="grid grid-cols-2 gap-2">
                          {activePropertySpec.compatibleEnvironments.map((env) => (
                            <button
                              key={env}
                              type="button"
                              onClick={() => setEnvironment(env)}
                              className={`p-2.5 rounded-xl border text-xs font-bold text-left transition-all cursor-pointer ${
                                environment === env
                                  ? 'bg-orange-500/15 border-orange-500 text-orange-500 shadow-sm'
                                  : isLight
                                  ? 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-700'
                                  : 'bg-white/5 hover:bg-white/10 border-white/10 text-slate-300'
                              }`}
                            >
                              {env}
                            </button>
                          ))}
                        </div>

                        {/* Altura de Horizonte Exterior */}
                        <div className="flex items-center justify-between gap-2 pt-1">
                          <span className={`text-[11px] font-semibold ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
                            Altura de perspectiva exterior:
                          </span>
                          <div
                            className={`inline-flex p-0.5 rounded-lg border text-[11px] font-bold ${
                              isLight ? 'bg-slate-100 border-slate-200' : 'bg-black/30 border-white/10'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => setHorizonLevel('ground_floor')}
                              className={`px-2.5 py-1 rounded-md cursor-pointer transition-colors ${
                                horizonLevel === 'ground_floor'
                                  ? 'bg-orange-500 text-black'
                                  : isLight
                                  ? 'text-slate-600'
                                  : 'text-slate-400'
                              }`}
                            >
                              Nivel Suelo
                            </button>
                            <button
                              type="button"
                              onClick={() => setHorizonLevel('high_floor')}
                              className={`px-2.5 py-1 rounded-md cursor-pointer transition-colors ${
                                horizonLevel === 'high_floor'
                                  ? 'bg-orange-500 text-black'
                                  : isLight
                                  ? 'text-slate-600'
                                  : 'text-slate-400'
                              }`}
                            >
                              Piso Alto
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Columna Derecha: Iluminación Coherente + Staging Unificado + Calidad */}
                <div className="space-y-4">
                  <div>
                    <label className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-orange-500 mb-2">
                      <Sun size={14} />
                      <span>{canUseInteriorCamera ? '4' : '3'}. Iluminación y Hora</span>
                    </label>
                    <div className="grid grid-cols-1 gap-2">
                      {lightingOptions.map((light) => (
                        <button
                          key={light.id}
                          type="button"
                          onClick={() => setLighting(light.id)}
                          className={`p-2.5 rounded-xl border text-xs font-bold text-left transition-all cursor-pointer ${
                            lighting === light.id
                              ? 'bg-orange-500/15 border-orange-500 text-orange-500 shadow-sm'
                              : isLight
                              ? 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-700'
                              : 'bg-white/5 hover:bg-white/10 border-white/10 text-slate-300'
                          }`}
                        >
                          {light.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Staging Unificado (4 Niveles) + Personas */}
                  <div className="space-y-2.5">
                    <label className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-orange-500">
                      <Utensils size={14} />
                      <span>{canUseInteriorCamera ? '5' : '4'}. Decoración (Staging) y Personas</span>
                    </label>

                    <div
                      className={`p-3 rounded-xl border space-y-2 ${
                        isLight ? 'bg-slate-50 border-slate-200' : 'bg-white/5 border-white/10'
                      }`}
                    >
                      <div className="grid grid-cols-4 gap-1.5">
                        {[
                          { level: 0, label: 'Puro' },
                          { level: 1, label: 'Sutil' },
                          { level: 2, label: 'Editorial' },
                          { level: 3, label: 'Vivido' },
                        ].map((item) => (
                          <button
                            key={item.level}
                            type="button"
                            onClick={() => setStagingLevel(item.level)}
                            className={`py-2 px-1 rounded-lg border text-[11px] font-extrabold transition-all cursor-pointer ${
                              stagingLevel === item.level
                                ? 'bg-orange-500 text-black border-orange-500 shadow-sm'
                                : isLight
                                ? 'bg-white border-slate-200 text-slate-600 hover:bg-slate-100'
                                : 'bg-black/30 border-white/10 text-slate-300 hover:bg-white/10'
                            }`}
                          >
                            {item.label}
                          </button>
                        ))}
                      </div>
                      <p className={`text-[11px] leading-snug ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
                        {stagingDescriptions[stagingLevel]}
                      </p>
                    </div>

                    <label
                      className={`flex items-center justify-between p-3 rounded-xl border cursor-pointer transition-all ${
                        hasPeople
                          ? 'bg-orange-500/10 border-orange-500/40 text-orange-500'
                          : isLight
                          ? 'bg-slate-50 border-slate-200 text-slate-700'
                          : 'bg-white/5 border-white/10 text-slate-300'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <Users size={16} className="text-orange-500" />
                        <div>
                          <div className="text-xs font-bold">Incluir Persona en Escena</div>
                          <div className={`text-[10px] ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                            Escala humana real en área libre sin tapar los muebles.
                          </div>
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        checked={hasPeople}
                        onChange={(e) => setHasPeople(e.target.checked)}
                        className="w-4 h-4 accent-orange-500 cursor-pointer"
                      />
                    </label>
                  </div>

                  {/* Calidad y Razonamiento Nano Banana 3 */}
                  <div>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setQualityMode('fast')}
                        className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                          qualityMode === 'fast'
                            ? 'bg-orange-500/15 border-orange-500 text-orange-500'
                            : isLight
                            ? 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                            : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'
                        }`}
                      >
                        <div className="text-xs font-bold">Rápido (1K)</div>
                        <div className={`text-[10px] ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                          Thinking Medium · Pruebas
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => setQualityMode('high')}
                        className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                          qualityMode === 'high'
                            ? 'bg-orange-500/15 border-orange-500 text-orange-500'
                            : isLight
                            ? 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                            : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'
                        }`}
                      >
                        <div className="text-xs font-bold">Alta Fidelidad BIM (2K)</div>
                        <div className={`text-[10px] ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                          Thinking High · Recomendado
                        </div>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Auditoría Técnica del Proyecto (Cero Alucinación) */}
          {!resultImage && auditedBim && (
            <div
              className={`rounded-xl border overflow-hidden transition-all ${
                isLight ? 'bg-slate-50 border-slate-200 text-slate-800' : 'bg-white/5 border-white/10 text-slate-200'
              }`}
            >
              <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start sm:items-center gap-3">
                  <div className="p-2 rounded-lg bg-emerald-500/10 text-emerald-500 border border-emerald-500/30 shrink-0 mt-0.5 sm:mt-0">
                    <CheckCircle2 size={18} />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-black uppercase tracking-wider text-emerald-500">
                        Diseño y Código Auditado (Fidelidad 1:1)
                      </span>
                      <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-emerald-500/20 text-emerald-500 border border-emerald-500/30">
                        {auditedBim.totalModulesCount} Muebles Bloqueados
                      </span>
                    </div>
                    <p className={`text-[11px] mt-0.5 ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                      {auditedBim.breakdown.baseCount} bajos · {auditedBim.breakdown.wallCount} aéreos ·{' '}
                      {auditedBim.breakdown.tallCount} torres ·{' '}
                      {auditedBim.hasIsland ? `${auditedBim.breakdown.islandCount} en isla` : '0 islas (piso despejado)'} ·{' '}
                      {auditedBim.countertop.enabled
                        ? `Cubierta: ${auditedBim.countertop.productName} (${
                            auditedBim.countertop.regruesoCm > 0
                              ? `regrueso ${auditedBim.countertop.regruesoCm}cm`
                              : `canto simple ${auditedBim.countertop.thicknessMm}mm`
                          }${auditedBim.countertop.backsplashSummary ? `, ${auditedBim.countertop.backsplashSummary}` : ''})`
                        : 'Sin cubierta'}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setShowBimDetails(!showBimDetails)}
                  className={`text-xs font-bold px-3 py-1.5 rounded-lg border transition-colors flex items-center justify-center gap-1.5 cursor-pointer self-end sm:self-center shrink-0 ${
                    isLight
                      ? 'bg-white hover:bg-slate-100 border-slate-300 text-slate-700'
                      : 'bg-white/10 hover:bg-white/20 border-white/10 text-slate-300'
                  }`}
                >
                  <span>{showBimDetails ? 'Ocultar Despiece' : 'Ver Despiece'}</span>
                  {showBimDetails ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                </button>
              </div>

              {showBimDetails && (
                <div
                  className={`px-4 pb-4 pt-2 border-t text-xs space-y-2 max-h-60 overflow-y-auto ${
                    isLight ? 'border-slate-200 bg-white/70' : 'border-white/10 bg-black/30'
                  }`}
                >
                  <div className="grid grid-cols-1 gap-1.5">
                    {auditedBim.cabinetsList.map((cab) => (
                      <div
                        key={cab.id}
                        className={`p-2.5 rounded-lg border text-[11px] flex items-start justify-between gap-3 ${
                          isLight ? 'bg-slate-50 border-slate-200' : 'bg-white/5 border-white/5'
                        }`}
                      >
                        <div>
                          <div className="font-bold flex items-center gap-1.5">
                            <span className="text-orange-400 font-extrabold">#{cab.index}</span>
                            <span>{cab.label}</span>
                            <span
                              className={`text-[10px] font-normal px-1.5 py-0.2 rounded border ${
                                isLight
                                  ? 'bg-slate-200 border-slate-300 text-slate-700'
                                  : 'bg-white/10 border-white/10 text-slate-300'
                              }`}
                            >
                              {cab.widthCm}×{cab.heightCm}×{cab.depthCm} cm
                            </span>
                          </div>
                          <div className={`text-[10px] mt-0.5 ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                            {cab.frontType === 'drawers'
                              ? cab.drawerStyle
                              : cab.doorStyle || cab.nicheDescription || 'Frente melamina'}{' '}
                            · Frente: {cab.frontColorName} · Posición X: {cab.positionCm.x} cm
                          </div>
                        </div>
                        <span className="shrink-0 text-[10px] font-bold text-emerald-500 flex items-center gap-1">
                          <CheckCircle2 size={12} /> Bloqueado
                        </span>
                      </div>
                    ))}
                  </div>

                  <div
                    className={`p-2.5 rounded-lg border text-[11px] mt-2 space-y-1 ${
                      isLight
                        ? 'bg-amber-50/70 border-amber-200 text-amber-900'
                        : 'bg-amber-500/10 border-amber-500/20 text-amber-300'
                    }`}
                  >
                    <div className="font-bold flex items-center gap-1 text-[11px]">
                      <ShieldAlert size={14} className="text-amber-500" />
                      <span>Directivas Estrictas de Inmutabilidad Render AI:</span>
                    </div>
                    <ul className="list-disc list-inside text-[10px] space-y-0.5 opacity-90 pl-1">
                      {auditedBim.strictNegativeDirectives.map((directive, dIdx) => (
                        <li key={dIdx}>{directive}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              )}
            </div>
          )}

          {!resultImage && !auditedBim && (
            <div
              className={`p-4 rounded-xl border flex items-start gap-3 ${
                isLight ? 'bg-amber-50 border-amber-200 text-amber-900' : 'bg-amber-500/10 border-amber-500/30 text-amber-300'
              }`}
            >
              <ShieldAlert size={18} className="shrink-0 mt-0.5 text-amber-500" />
              <div className="text-xs leading-relaxed">
                <span className="font-extrabold uppercase">Garantía Geométrica Nano Banana 3:</span> La inteligencia artificial mantendrá intacta la cantidad de muebles, aberturas y proporciones de la escena 3D.
              </div>
            </div>
          )}

          {errorMessage && (
            <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/30 text-red-500 flex items-center gap-3 text-xs font-semibold">
              <AlertCircle size={18} className="shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}
        </div>

        {/* Footer */}
        {!resultImage && (
          <div
            className={`flex items-center justify-between px-6 py-4 border-t ${
              isLight ? 'border-slate-200 bg-slate-50' : 'border-white/10 bg-black/40'
            }`}
          >
            <div className={`text-xs ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
              {isFreeUser ? (
                <span className="text-amber-500 font-bold flex items-center gap-1">
                  <Lock size={12} /> Bloqueado para plan gratuito
                </span>
              ) : isSuperAdmin ? (
                <span>SuperAdmin: Renders ilimitados · Motor Nano Banana 3</span>
              ) : (
                <span>Consumo: 1 Crédito por render · Motor Nano Banana 3</span>
              )}
            </div>

            <button
              onClick={handleGenerate}
              disabled={isGenerating}
              className={`flex items-center gap-2 px-6 py-3 rounded-xl font-extrabold text-xs uppercase tracking-wider transition-all shadow-lg cursor-pointer ${
                isGenerating
                  ? 'bg-orange-500/50 text-black cursor-wait'
                  : isFreeUser
                  ? 'bg-amber-500 hover:bg-amber-400 text-black shadow-amber-500/20'
                  : 'bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-400 hover:to-amber-400 text-black shadow-orange-500/20 active:scale-95'
              }`}
            >
              {isGenerating ? (
                <>
                  <Loader2 size={16} className="animate-spin" />
                  <span>{progressStatus || 'Generando Render AI...'}</span>
                </>
              ) : isFreeUser ? (
                <>
                  <Lock size={16} />
                  <span>Actualizar Plan para Desbloquear</span>
                </>
              ) : (
                <>
                  <Camera size={16} />
                  <span>Generar Render Fotográfico AI</span>
                </>
              )}
            </button>
          </div>
        )}
      </div>

      {/* Modal de Upgrade para Usuarios Gratuitos */}
      {showUpgradeModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
          <div
            className={`w-full max-w-md p-6 rounded-2xl border shadow-2xl space-y-4 ${
              isLight ? 'bg-white border-slate-200 text-slate-900' : 'bg-zinc-900 border-white/10 text-white'
            }`}
          >
            <div className="flex items-center justify-between">
              <div className="p-3 bg-amber-500/20 text-amber-400 rounded-xl">
                <Lock size={24} />
              </div>
              <button
                onClick={() => setShowUpgradeModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-white"
              >
                <X size={18} />
              </button>
            </div>

            <div>
              <h4 className="font-extrabold text-lg">Módulo Exclusivo para Usuarios de Pago</h4>
              <p className={`text-xs mt-1 leading-relaxed ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
                Los Renders AI con Nano Banana 3 están habilitados para clientes con suscripción activa. Incluye 100 créditos para generar fotografías arquitectónicas hiperrealistas.
              </p>
            </div>

            <div className="p-4 rounded-xl bg-orange-500/10 border border-orange-500/30 text-orange-400 text-xs space-y-2">
              <div className="font-bold uppercase tracking-wider">Beneficios del Plan Pro / Empresa:</div>
              <ul className="list-disc list-inside space-y-1">
                <li>100 Renders AI con Nano Banana 3</li>
                <li>Cámara interior en 1ª persona con cielo raso e iluminación real</li>
                <li>Edición de vista exterior en ventanas sin alterar muebles</li>
                <li>Descarga en 2K y mejora a 4K Ultra HD</li>
              </ul>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                onClick={() => setShowUpgradeModal(false)}
                className="px-4 py-2 text-xs font-bold rounded-xl border border-white/10 hover:bg-white/10"
              >
                Cancelar
              </button>
              <button
                onClick={() => {
                  setShowUpgradeModal(false);
                  alert('Redirigiendo a pasarela de suscripción...');
                }}
                className="flex items-center gap-2 px-5 py-2.5 bg-orange-500 hover:bg-orange-400 text-black font-extrabold text-xs uppercase tracking-wider rounded-xl shadow-lg cursor-pointer"
              >
                <CreditCard size={16} />
                <span>Suscribirse Ahora</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Recarga de Créditos cuando saldo es 0 */}
      {showRechargeModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
          <div
            className={`w-full max-w-md p-6 rounded-2xl border shadow-2xl space-y-4 ${
              isLight ? 'bg-white border-slate-200 text-slate-900' : 'bg-zinc-900 border-white/10 text-white'
            }`}
          >
            <div className="flex items-center justify-between">
              <div className="p-3 bg-red-500/20 text-red-400 rounded-xl">
                <AlertCircle size={24} />
              </div>
              <button
                onClick={() => setShowRechargeModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-white"
              >
                <X size={18} />
              </button>
            </div>

            <div>
              <h4 className="font-extrabold text-lg">Créditos Agotados (0 / 100)</h4>
              <p className={`text-xs mt-1 leading-relaxed ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
                Has utilizado tus 100 créditos de renders AI. Recarga un nuevo paquete de créditos para continuar generando renders.
              </p>
            </div>

            <div className="p-4 rounded-xl bg-orange-500/10 border border-orange-500/30 text-orange-400 text-xs">
              <span className="font-bold">Paquete de Recarga:</span> 100 Créditos Adicionales por $29.900 CLP.
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                onClick={() => setShowRechargeModal(false)}
                className="px-4 py-2 text-xs font-bold rounded-xl border border-white/10 hover:bg-white/10"
              >
                Cerrar
              </button>
              <button
                onClick={() => {
                  setShowRechargeModal(false);
                  alert('Redirigiendo a pasarela de pago para recarga de créditos...');
                }}
                className="flex items-center gap-2 px-5 py-2.5 bg-orange-500 hover:bg-orange-400 text-black font-extrabold text-xs uppercase tracking-wider rounded-xl shadow-lg cursor-pointer"
              >
                <CreditCard size={16} />
                <span>Recargar Créditos</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
