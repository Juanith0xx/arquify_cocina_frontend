import React, { useState } from 'react';
import { Printer, Download, X, HelpCircle, FileText, CheckCircle2, Loader2, QrCode, Cpu, FileSpreadsheet, DollarSign, Edit3, Box } from 'lucide-react';
import { useStore } from '../store';
import { useKitchenStore, CabinetType } from '../store/kitchenStore';
import { analyzeRoomWalls, calculatePolygonArea } from '../utils/roomGeometry';
import {
  getCabinetBox2D,
  isCornerBlindVariant,
  getCornerFillerDims,
  findPerpendicularCabinetForCorner,
} from '../utils/kitchenCollision';
import {
  getAccessorySpecById,
  getRequiredBlindCornerDoorHingeSide,
  hasBlindCornerKidneyAccessory,
  computeBlindCornerRailBDrillsMm,
} from '../types/accessories';
import { Part } from '../utils/manufacturing';
import { generateKitchenPartsList, generateKitchenHardwareList, HARDWARE_SPECS, getResolvedCabinetShelfElevations, isCabinetWithDoors, isCabinetWithSplitDoors, isHplFinish } from '../utils/kitchenManufacturing';
import { optimizeNesting, NestingPart, BoardResult } from '../utils/nesting';
import { exportKitchenPDF } from '../utils/kitchenPdfGenerator';
import { exportBlueprintDomToPdf } from '../utils/blueprintPdfExport';
import { exportKitchenToExcel } from '../utils/kitchenExcelGenerator';
import { KitchenB2BQuoteModal } from './kitchen/KitchenB2BQuoteModal';
import { ExportBimModal } from './kitchen/ExportBimModal';
import { getFriendlyColorName } from '../utils/colorNames';
import { generateCountertopPieces } from '../utils/countertopNesting';
import {
  getAvailableRunsForAuxCountertop,
  resolveAuxiliaryCountertopGeometry,
} from '../utils/auxiliaryCountertopGeometry';
import { IGNIS_TERRA_LENGA_SPECS } from '../types/auxiliaryCountertop';
import { calculateCncMachiningForPart } from '../utils/kitchenCncMachining';
import { downloadPartDxfFile, downloadAllPartsDxf, downloadKitchenDxfZip } from '../utils/kitchenCncDxf';
import {
  HAFELE_MINIFIX_SPEC,
  computeEdgeMinifixLayout,
  computeMelamineBackBoltAxisXMm,
  computeDurolacBackRailCenterYsMm,
  isCabinetDurolacBack,
} from '../utils/minifixSystemRules';
import { exportKitchenLabelsPDF } from '../utils/kitchenLabelsPdfGenerator';
import { KitchenMepBlueprintSheet } from './kitchen/KitchenMepBlueprintSheet';
import { useAdminStore } from '../store/adminStore';
import { useSupabaseAuthStore } from '../store/supabaseAuthStore';
import { resolveUserPlanAccess } from '../types/subscriptionPlans';

export interface KitchenBlueprintExternalCommand {
  id: number;
  type: 'export_a3_pdf' | 'export_dxf_zip' | 'print';
}

interface KitchenBlueprintProps {
  externalCommand?: KitchenBlueprintExternalCommand | null;
  onExternalCommandHandled?: () => void;
}

export function KitchenBlueprint({
  externalCommand,
  onExternalCommandHandled,
}: KitchenBlueprintProps = {}) {
  const state = useStore();
  const kState = useKitchenStore();
  const { currentUser, textures: adminTextures } = useAdminStore();
  const supabaseUser = useSupabaseAuthStore((state) => state.user);
  const planAccess = resolveUserPlanAccess({ currentUser, supabaseUser });
  const canAccessIndustrialOutputs = planAccess.canDownloadPlansAndQr;
  const [isExportingA3, setIsExportingA3] = useState(false);
  const [isExportingLabels, setIsExportingLabels] = useState(false);
  const [isExportingDxf, setIsExportingDxf] = useState(false);
  const [isB2BQuoteOpen, setIsB2BQuoteOpen] = useState(false);
  const [isBimModalOpen, setIsBimModalOpen] = useState(false);
  const [exportProgress, setExportProgress] = useState<{ current: number; total: number } | null>(null);
  const [generatedPdfUrl, setGeneratedPdfUrl] = useState<string | null>(null);

  // Estados persistentes para datos de proyecto y cliente
  const [projectName, setProjectName] = useState(() => localStorage.getItem('arquify_project_name') || 'PROYECTO COCINA ARQUIFY');
  const [clientName, setClientName] = useState(() => localStorage.getItem('arquify_client_name') || 'CLIENTE PARTICULAR');
  const [isEditingInfo, setIsEditingInfo] = useState(false);
  const [tempProjectName, setTempProjectName] = useState(projectName);
  const [tempClientName, setTempClientName] = useState(clientName);

  // Captura de alta fidelidad del Canvas 3D de la escena activa (se refresca al abrir planos o cambiar muebles)
  const [snapshot3D, setSnapshot3D] = useState<string | null>(null);
  const externalHandlersRef = React.useRef<{
    exportA3: () => void;
    exportDxf: () => void;
  } | null>(null);

  React.useEffect(() => {
    if (!state.isPrinting || !externalCommand) return;
    const timer = window.setTimeout(() => {
      onExternalCommandHandled?.();
      if (externalCommand.type === 'export_a3_pdf') {
        externalHandlersRef.current?.exportA3();
      } else if (externalCommand.type === 'export_dxf_zip') {
        externalHandlersRef.current?.exportDxf();
      } else if (externalCommand.type === 'print') {
        window.print();
      }
    }, 350);
    return () => window.clearTimeout(timer);
  }, [state.isPrinting, externalCommand, onExternalCommandHandled]);

  React.useEffect(() => {
    if (state.isPrinting) {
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
              setSnapshot3D(tempCanvas.toDataURL('image/png'));
            } else {
              setSnapshot3D(canvas.toDataURL('image/png'));
            }
          } else {
            setSnapshot3D(canvas.toDataURL('image/png'));
          }
        }
      } catch (e) {
        console.warn('No se pudo capturar snapshot 3D del configurador:', e);
      }
    }
  }, [state.isPrinting, kState.cabinets]);

  if (!state.isPrinting) return null;

  const handleExportLabels = async () => {
    setIsExportingLabels(true);
    try {
      await exportKitchenLabelsPDF(kState.cabinets, state);
    } catch (err) {
      console.error('Error exportando etiquetas:', err);
      alert('Ocurrió un error al compilar las etiquetas de producción.');
    } finally {
      setIsExportingLabels(false);
    }
  };

  const handleExportAllDxf = async () => {
    setIsExportingDxf(true);
    try {
      const realCabs = kState.cabinets.filter(c => c.type !== 'decoration' && !c.variant?.startsWith('deco_'));
      const allParts = generateKitchenPartsList(realCabs);
      
      const getTypeName = (cab: CabinetType) => {
        if (cab.type === 'wall') return 'AEREO';
        if (cab.type === 'tall') return 'TORRE';
        if (cab.type === 'island') return 'ISLA';
        return 'BASE';
      };

      const groups = realCabs.map((cab, index) => {
        const cabParts = allParts.filter(p => p.moduleId === cab.id);
        const tagPrefix = cab.type === 'wall' ? 'A' : cab.type === 'tall' ? 'T' : cab.type === 'island' ? 'I' : 'B';
        const identTag = `${tagPrefix}-${index + 1}`;
        const typeName = getTypeName(cab);
        const wCm = Math.round(cab.width);
        const hCm = Math.round(cab.height);
        const dCm = Math.round(cab.depth);
        const numStr = (index + 1).toString().padStart(2, '0');
        const folderName = `${numStr}_MUEBLE_${typeName}_${wCm}x${hCm}x${dCm}cm_${identTag}`;

        const cncParts = cabParts.map(p => {
          return calculateCncMachiningForPart(
            p, 
            cab, 
            state.drawerHardware === 'Hafele' ? 'Hafele' : 'Provelcar', 
            state.assemblyType === 'minifix' ? 'minifix' : 'spax', 
            kState.golaSystem,
            kState.handleConfig
          );
        });

        return {
          folderName,
          cabinetTag: identTag,
          cabinetName: `${typeName} ${wCm}x${hCm}x${dCm}cm`,
          parts: cncParts
        };
      }).filter(g => g.parts.length > 0);

      await downloadKitchenDxfZip(groups, 'Cocina_Modular_Planos_CNC');
    } catch (err) {
      console.error('Error exportando paquete DXF:', err);
      alert('Ocurrió un error al compilar el paquete ZIP de archivos DXF.');
    } finally {
      setIsExportingDxf(false);
    }
  };

  const handleExportA3 = async () => {
    setIsExportingA3(true);
    setGeneratedPdfUrl(null);
    try {
      const url = await exportBlueprintDomToPdf('planos_fabricacion_cocina_A3.pdf', (curr, tot) => {
        setExportProgress({ current: curr, total: tot });
      });
      if (url) {
        setGeneratedPdfUrl(url);
      } else {
        alert('No se pudieron compilar las láminas A3. Puedes usar el botón "Imprimir" (Guardar como PDF) o la "Ficha Técnica PDF (Despiece / BOM)".');
      }
    } catch (err) {
      console.error('Error al exportar planos A3 en PDF', err);
      alert('Ocurrió un detalle al generar el archivo. También puedes utilizar el botón "Imprimir / Guardar".');
    } finally {
      setIsExportingA3(false);
      setExportProgress(null);
    }
  };

  externalHandlersRef.current = {
    exportA3: handleExportA3,
    exportDxf: handleExportAllDxf,
  };

  let allParts: Part[] = [];
  try {
    allParts = generateKitchenPartsList(kState.cabinets);
  } catch (e: any) {
    console.error('Kitchen Blueprint error:', e);
  }
  
  const hwSpec = HARDWARE_SPECS[state.drawerHardware || 'Provelcar'] || HARDWARE_SPECS.Provelcar;
  const hardwareList = generateKitchenHardwareList(kState.cabinets);
  const rawThick = state.thickness || 1.8;
  const thicknessMm = Math.round((rawThick >= 1.2 ? rawThick : 1.8) * 10);
  const halfThickness = Number((thicknessMm / 2).toFixed(1));

  // Filtrar muebles reales (no decorativos)
  const realCabinets = kState.cabinets.filter(c => c.type !== 'decoration' && !c.variant?.startsWith('deco_'));

  // Agrupar piezas por gabinete y paginar
  const printPages: { 
    cab: CabinetType; 
    index: number; 
    identTag: string;
    parts: Part[]; 
    isContinuation: boolean; 
    pageSubIndex: number; 
    totalModPages: number;
    moduleParts: Part[];
  }[] = [];
  
  realCabinets.forEach((cab, index) => {
    const cabParts = allParts.filter(p => p.moduleId === cab.id);
    
    // Tag de identificación de etiqueta (A-1, B-1, T-1, etc.)
    const tagPrefix = cab.type === 'wall' ? 'A' : cab.type === 'tall' ? 'T' : cab.type === 'island' ? 'I' : 'B';
    const identTag = `${tagPrefix}-${index + 1}`;

    // Agrupar piezas únicas consolidando piezas idénticas de cajones (ej. Lateral Cajón (1), (2)... con mismas dimensiones)
    const uniqueParts: Part[] = [];
    cabParts.forEach(p => {
      // Normalizar nombre base quitando índice de cajón "(1)", "(2)" para agrupar piezas idénticas
      const baseName = p.name.replace(/\s*\(\d+\)/g, '').replace(/\(Cab \d+ [^)]+\)/g, '').trim();
      const existing = uniqueParts.find(up => {
        const upBaseName = up.name.replace(/\s*\(\d+\)/g, '').replace(/\(Cab \d+ [^)]+\)/g, '').trim();
        return (upBaseName === baseName || up.name === p.name) && 
          Math.abs(up.length - p.length) < 1 && 
          Math.abs(up.width - p.width) < 1 && 
          up.material === p.material &&
          up.thickness === p.thickness;
      });
      if (existing) {
        existing.qty += p.qty;
      } else {
        uniqueParts.push({ ...p, name: baseName || p.name });
      }
    });

    const partsPerPage = 8;
    const totalPages = Math.max(1, Math.ceil(uniqueParts.length / partsPerPage));
    
    for (let i = 0; i < totalPages; i++) {
      printPages.push({
        cab,
        index,
        identTag,
        parts: uniqueParts.slice(i * partsPerPage, (i + 1) * partsPerPage),
        isContinuation: i > 0,
        pageSubIndex: i + 1,
        totalModPages: totalPages,
        moduleParts: cabParts
      });
    }
  });

  // Helper para nombre de color
  const getColorName = (colorVal?: string) => getFriendlyColorName(colorVal, state.customTextures);

  // Nesting (Optimización de corte agrupada por material / sustrato)
  interface BoardGroupDef {
    key: string;
    label: string;
    materialCategory: 'doors' | 'structure' | 'backs' | 'hpl' | 'aux_wood';
    materialName: string;
    color: string;
    thicknessMm: number;
    w: number;
    h: number;
    marginMm?: number;
    parts: NestingPart[];
  }

  const boardGroups: Record<string, BoardGroupDef> = {};
  const useSameHplEdge = Boolean(state.hplSameMaterialEdgeBanding);
  const hplEdgeMmByGroup: Record<string, { edgeMm: number; maxSubThickMm: number; color: string }> = {};

  allParts.forEach((p, pIdx) => {
    const cab = kState.cabinets.find(c => c.id === p.moduleId);
    const is3mmBack = p.materialCategory === 'backs' || p.thickness <= 6 || p.material?.toLowerCase().includes('durolac');
    const isBack = is3mmBack;
    const isFront =
      !isBack &&
      (p.materialCategory === 'doors' ||
        p.materialCategory === 'cover' ||
        ((p.name.includes('Puerta') || p.name.includes('Frente') || p.name.includes('Escuadra Esquinero') || p.name.includes('Tapa Lateral') || p.name.includes('Costado Decorativo')) &&
          !p.name.toLowerCase().includes('contrafrente') &&
          !p.name.toLowerCase().includes('amarre') &&
          !p.name.toLowerCase().includes('caja')));
    const isHPL = !isBack && (p.isHpl !== undefined ? p.isHpl : (isFront && isHplFinish(p.material, undefined, cab)));
    const useBalancer = cab?.hplBalancer ?? state.hplBalancer ?? true;

    let groupKey = '';
    let label = '';
    let materialCategory: 'doors' | 'structure' | 'backs' | 'hpl' = 'structure';
    let w = 2440;
    let h = 1830;
    let thick = Math.round(p.thickness || thicknessMm);
    const matName = is3mmBack ? 'Durolac Blanco 3mm' : getColorName(p.material);

    if (is3mmBack) {
      groupKey = `BACKS_DUROLAC_3MM`;
      label = `PLANCHA DUROLAC 3MM BLANCO (FONDOS Y TRASERAS)`;
      materialCategory = 'backs';
      thick = 3;
    } else if (isHPL) {
      groupKey = `HPL_DOORS_${p.material || 'abet'}`;
      label = `PLANCHA LAMINADO HPL PUERTAS Y FRENTES 0.9MM (ABET LAMINATI) - COLOR: ${matName}`;
      materialCategory = 'hpl';
      w = 3050;
      h = 1300;
      thick = 0.9;
    } else {
      // Melamina unificada por decorativo y espesor (15mm o 18mm)
      // Agrupa tanto casco/estructura, cajones, fondos/traseras 18mm y frentes si usan la misma melamina
      groupKey = `MEL_${p.material || 'blanco'}_${thick}MM`;
      label = isFront
        ? `PLANCHA MELAMINA PUERTAS Y FRENTES ${thick}MM - COLOR: ${matName}`
        : `PLANCHA MELAMINA ESTRUCTURA Y CAJONES ${thick}MM - COLOR: ${matName}`;
      materialCategory = isFront ? 'doors' : 'structure';
    }

    if (!boardGroups[groupKey]) {
      boardGroups[groupKey] = {
        key: groupKey,
        label,
        materialCategory,
        materialName: isHPL ? `${matName} (Laminado HPL)` : matName,
        color: p.material || '#FFFFFF',
        thicknessMm: thick,
        w,
        h,
        parts: []
      };
    } else if (!is3mmBack && !isHPL && boardGroups[groupKey].materialCategory !== materialCategory) {
      // Si la misma plancha combina frentes y estructura, actualizar etiqueta descriptiva
      boardGroups[groupKey].label = `PLANCHA MELAMINA ${thick}MM (ESTRUCTURA Y FRENTES) - COLOR: ${matName}`;
    }

    const isWoodGrain = p.material?.includes('roble') || p.material?.includes('nogal') || p.material?.includes('madera') || p.material?.includes('hickory') || p.material?.includes('wood');
    const allowRotation = isBack ? true : (p.grainDirection === 'horizontal' ? false : !isWoodGrain);

    if (isHPL) {
      // 1. Plancha HPL Abet Laminati (3050 x 1300 mm): corte con sobremedida de +1 cm (+10 mm) en largo y ancho
      // Si hplBalancer es false, lleva HPL decorativo por ambas caras (qty * 2)
      boardGroups[groupKey].parts.push({
        id: `p-hpl-${pIdx}-${p.name}`,
        name: `${p.name} (HPL +1cm refilado${useBalancer ? '' : ' · 2 Caras'})`,
        width: Math.round(p.width) + 10,
        length: Math.round(p.length) + 10,
        color: p.material || '#FFFFFF',
        qty: useBalancer ? p.qty : (p.qty * 2),
        edgeL1: false,
        edgeL2: false,
        edgeW1: false,
        edgeW2: false,
        allowRotation: false // Respetar orientación de diseño en laminado Abet
      });

      // Acumular metros lineales de canto HPL cuando el usuario elige el mismo laminado como tapacanto
      if (useSameHplEdge) {
        const cantosL = (p.edgeL1 ? 1 : 0) + (p.edgeL2 ? 1 : 0);
        const cantosW = (p.edgeW1 ? 1 : 0) + (p.edgeW2 ? 1 : 0);
        const extraEdgeMm = (p.extraEdgeMeters || 0) * p.qty * 1000;
        const pieceEdgeMm = (((cantosL * p.length) + (cantosW * p.width)) * p.qty) + extraEdgeMm;
        if (pieceEdgeMm > 0) {
          const subThickForEdge = Math.round(p.thickness || thicknessMm);
          if (!hplEdgeMmByGroup[groupKey]) {
            hplEdgeMmByGroup[groupKey] = {
              edgeMm: 0,
              maxSubThickMm: subThickForEdge,
              color: p.material || '#FFFFFF',
            };
          }
          hplEdgeMmByGroup[groupKey].edgeMm += pieceEdgeMm;
          hplEdgeMmByGroup[groupKey].maxSubThickMm = Math.max(
            hplEdgeMmByGroup[groupKey].maxSubThickMm,
            subThickForEdge
          );
        }
      }

      // 1.5 Contrabalanceador HPL Blanco 0.9mm (cuando hplBalancer está activo)
      if (useBalancer) {
        const balKey = 'HPL_BALANCER_BLANCO_09MM';
        if (!boardGroups[balKey]) {
          boardGroups[balKey] = {
            key: balKey,
            label: 'PLANCHA CONTRABALANCEADOR HPL BLANCO 0.9MM (TRASCARA FRENTES HPL)',
            materialCategory: 'hpl',
            materialName: 'Contrabalanceador HPL Blanco 0.9mm',
            color: '#F8FAFC',
            thicknessMm: 0.9,
            w: 3050,
            h: 1300,
            parts: []
          };
        }
        boardGroups[balKey].parts.push({
          id: `p-bal-${pIdx}-${p.name}`,
          name: `${p.name} (Trascara Balancer 0.9mm)`,
          width: Math.round(p.width) + 10,
          length: Math.round(p.length) + 10,
          color: '#F8FAFC',
          qty: p.qty,
          edgeL1: false,
          edgeL2: false,
          edgeW1: false,
          edgeW2: false,
          allowRotation: true
        });
      }

      // 2. Plancha MDF Crudo (Sustrato Base): agrupada por espesor real (15mm o 18mm)
      const subThickMm = Math.round(p.thickness || thicknessMm);
      const subKey = `MDF_CRUDO_SUSTRATO_${subThickMm}MM`;
      if (!boardGroups[subKey]) {
        boardGroups[subKey] = {
          key: subKey,
          label: `PLANCHA MDF CRUDO ${subThickMm}MM (SUSTRATO BASE PUERTAS Y FRENTES HPL)`,
          materialCategory: 'doors',
          materialName: `MDF Crudo ${subThickMm}mm (Sustrato Base)`,
          color: '#E2D9C8',
          thicknessMm: subThickMm,
          w: 2440,
          h: 1830,
          parts: []
        };
      }
      boardGroups[subKey].parts.push({
        id: `p-mdf-${pIdx}-${p.name}`,
        name: `${p.name} (Sustrato MDF ${subThickMm}mm)`,
        width: Math.round(p.width),
        length: Math.round(p.length),
        color: '#E2D9C8',
        qty: p.qty,
        edgeL1: false,
        edgeL2: false,
        edgeW1: false,
        edgeW2: false,
        allowRotation: true // MDF crudo desnudo no tiene veta direccional, optimización libre para máxima eficiencia
      });
    } else {
      boardGroups[groupKey].parts.push({
        id: `p-${pIdx}-${p.name}`,
        name: p.name,
        width: Math.round(p.width),
        length: Math.round(p.length),
        color: p.material || '#FFFFFF',
        qty: p.qty,
        edgeL1: isBack ? false : !!p.edgeL1,
        edgeL2: isBack ? false : !!p.edgeL2,
        edgeW1: isBack ? false : !!p.edgeW1,
        edgeW2: isBack ? false : !!p.edgeW2,
        allowRotation
      });
    }
  });

  // Inyectar tiras continuas de canto HPL en la optimización de corte de cada plancha HPL Abet
  if (useSameHplEdge) {
    Object.entries(hplEdgeMmByGroup).forEach(([gKey, edgeInfo]) => {
      const targetGroup = boardGroups[gKey];
      if (!targetGroup || edgeInfo.edgeMm <= 0) return;

      const requiredEdgeMm = Math.ceil(edgeInfo.edgeMm * 1.10); // +10% holgura de refilado y puntas
      const stripWidthMm = Math.max(21, Math.round(edgeInfo.maxSubThickMm + 6)); // 24mm para 18mm, 21mm para 15mm
      const usableStripLenMm = Math.max(500, (targetGroup.w || 3050) - 30); // 3020 mm útiles en plancha 3050mm
      const fullStrips = Math.floor(requiredEdgeMm / usableStripLenMm);
      const remainderMm = requiredEdgeMm % usableStripLenMm;

      if (fullStrips > 0) {
        targetGroup.parts.push({
          id: `p-hpl-edge-full-${gKey}`,
          name: `Tira Canto HPL (${stripWidthMm}mm · faja continua)`,
          width: stripWidthMm,
          length: usableStripLenMm,
          color: edgeInfo.color,
          qty: fullStrips,
          edgeL1: false,
          edgeL2: false,
          edgeW1: false,
          edgeW2: false,
          allowRotation: false,
        });
      }
      if (remainderMm > 0) {
        targetGroup.parts.push({
          id: `p-hpl-edge-rem-${gKey}`,
          name: `Tira Canto HPL (${stripWidthMm}mm · tramo cierre)`,
          width: stripWidthMm,
          length: Math.max(300, Math.round(remainderMm)),
          color: edgeInfo.color,
          qty: 1,
          edgeL1: false,
          edgeL2: false,
          edgeW1: false,
          edgeW2: false,
          allowRotation: true,
        });
      }
    });
  }

  // Cubiertas / Mesas Auxiliares de Madera (Panel Lenga 32mm Ignis Terra 2400 x 1000 mm)
  const auxCountertopsForNesting = kState.auxiliaryCountertops || [];
  const resolvedAuxMetalSheets: NonNullable<ReturnType<typeof resolveAuxiliaryCountertopGeometry>>[] = [];
  if (auxCountertopsForNesting.length > 0) {
    const auxRunsForNesting = getAvailableRunsForAuxCountertop(
      kState.cabinets,
      kState.countertopConfig,
      kState.walls,
      kState.architecturalElements,
      kState.roomConfig,
      kState.islandBackConfig
    );
    const activeStoneProd =
      kState.qstoneCatalog?.find((p) => p.id === kState.countertopConfig?.selectedProductId) ||
      kState.qstoneCatalog?.[0];
    const stoneThickCm = (activeStoneProd?.thicknessMm || 20) / 10;

    auxCountertopsForNesting.forEach((aux, aIdx) => {
      const res = resolveAuxiliaryCountertopGeometry(
        aux,
        auxRunsForNesting,
        kState.islandBackConfig,
        kState.countertopConfig,
        stoneThickCm
      );
      if (!res || res.woodPiecesMm.length === 0) return;

      if (res.supportLeg?.kind === 'metal_frame' || res.brackets.length > 0) {
        resolvedAuxMetalSheets.push(res);
      }

      const texMatch = (adminTextures || []).find((t) => t.id === aux.materialTextureId);
      const sheetLenMm = texMatch?.sheetHeightM
        ? Math.round(texMatch.sheetHeightM * 1000)
        : IGNIS_TERRA_LENGA_SPECS.panelLengthMm;
      const sheetWidMm = texMatch?.sheetWidthM
        ? Math.round(texMatch.sheetWidthM * 1000)
        : IGNIS_TERRA_LENGA_SPECS.panelWidthMm;
      const panelW = Math.max(sheetLenMm, sheetWidMm);
      const panelH = Math.min(sheetLenMm, sheetWidMm);
      const panelThickMm = aux.thicknessMm || texMatch?.thicknessMm || IGNIS_TERRA_LENGA_SPECS.thicknessMm;
      const matLabel = texMatch
        ? `${texMatch.name} (${texMatch.brand || texMatch.providerName || IGNIS_TERRA_LENGA_SPECS.providerName})`
        : `${IGNIS_TERRA_LENGA_SPECS.name} (${IGNIS_TERRA_LENGA_SPECS.providerName})`;

      const groupKey = `AUX_WOOD_${aux.materialTextureId || IGNIS_TERRA_LENGA_SPECS.textureId}_${panelThickMm}MM`;
      if (!boardGroups[groupKey]) {
        boardGroups[groupKey] = {
          key: groupKey,
          label: `PANEL MADERA CUBIERTA AUXILIAR ${panelThickMm}MM - ${matLabel.toUpperCase()}`,
          materialCategory: 'aux_wood',
          materialName: matLabel,
          color: '#C89D6C',
          thicknessMm: panelThickMm,
          w: panelW,
          h: panelH,
          marginMm: 0,
          parts: [],
        };
      }

      res.woodPiecesMm.forEach((wp, wpIdx) => {
        boardGroups[groupKey].parts.push({
          id: `p-aux-${aIdx}-${wpIdx}-${wp.name}`,
          name: `${aux.name} - ${wp.name}`,
          width: Math.round(wp.widthMm),
          length: Math.round(wp.lengthMm),
          color: '#C89D6C',
          qty: 1,
          edgeL1: false,
          edgeL2: false,
          edgeW1: false,
          edgeW2: false,
          allowRotation: false,
        });
      });
    });
  }

  const boardResults: (BoardResult & { label: string; materialName: string; materialCategory: string; thicknessMm: number; marginMm: number })[] = [];
  const groupOrder = ['hpl', 'doors', 'structure', 'backs', 'aux_wood'];
  const sortedGroups = Object.values(boardGroups).sort((a, b) => {
    return groupOrder.indexOf(a.materialCategory) - groupOrder.indexOf(b.materialCategory);
  });

  sortedGroups.forEach(group => {
    const groupMargin = group.marginMm ?? 15;
    const res = optimizeNesting(group.parts, group.w, group.h, 3.2, groupMargin);
    res.forEach(b => {
      boardResults.push({
        ...b,
        label: group.label,
        materialName: group.materialName,
        materialCategory: group.materialCategory,
        thicknessMm: group.thicknessMm,
        marginMm: groupMargin
      });
    });
  });

  const roomVertices = kState.roomConfig?.vertices || [];
  const wallSegments = roomVertices.length >= 3 ? analyzeRoomWalls(roomVertices) : [];

  // Calcular gabinetes proyectados en cada muro para las elevaciones
  const activeWallsData = wallSegments.map(wall => {
    const S = wall.start;
    const E = wall.end;
    const L = wall.length;
    if (L < 1) return { wall, cabinetsOnWall: [] };

    const ux = (E.x - S.x) / L;
    const uy = (E.y - S.y) / L;
    const nx = -uy;
    const ny = ux;

    const cabsOnWall = realCabinets.map(cab => {
      const box = getCabinetBox2D(cab);
      const ts = box.corners.map(([cx, cz]) => (cx - S.x) * ux + (cz - S.y) * uy);
      const ds = box.corners.map(([cx, cz]) => Math.abs((cx - S.x) * nx + (cz - S.y) * ny));

      const tMin = Math.min(...ts);
      const tMax = Math.max(...ts);
      const dMin = Math.min(...ds);

      if (dMin <= 75 && tMax >= -10 && tMin <= L + 10) {
        const rot = cab.rotation || 0;
        const fx = Math.sin(rot);
        const fz = Math.cos(rot);
        const isSideProfile = Math.abs(fx * nx + fz * ny) < 0.5;
        return {
          cab,
          t: (tMin + tMax) / 2,
          offsetMm: Math.round(tMin * 10),
          widthMm: Math.round((tMax - tMin) * 10),
          heightMm: Math.round(cab.height * 10),
          yBottomMm: Math.round((cab.position[1] - cab.height / 2) * 10),
          isSideProfile,
        };
      }
      return null;
    }).filter(Boolean) as {
      cab: CabinetType;
      t: number;
      offsetMm: number;
      widthMm: number;
      heightMm: number;
      yBottomMm: number;
      isSideProfile: boolean;
    }[];

    cabsOnWall.sort((a, b) => a.t - b.t);
    return { wall, cabinetsOnWall: cabsOnWall };
  });

  let wallsWithCabs = activeWallsData.filter(w => w.cabinetsOnWall.length > 0);

  if (wallsWithCabs.length === 0 && wallSegments.length > 0) {
    const mainWall = wallSegments[0];
    let runningOffsetMm = 100;
    const cabsOnMain = realCabinets.map(cab => {
      const item = {
        cab,
        t: runningOffsetMm / 10 + cab.width / 2,
        offsetMm: runningOffsetMm,
        widthMm: Math.round(cab.width * 10),
        heightMm: Math.round(cab.height * 10),
        yBottomMm: Math.round((cab.position[1] - cab.height / 2) * 10),
        isSideProfile: false,
      };
      runningOffsetMm += Math.round(cab.width * 10);
      return item;
    });
    wallsWithCabs = [{ wall: mainWall, cabinetsOnWall: cabsOnMain }];
  }

  const extraArchPages = Math.max(0, Math.ceil((wallsWithCabs.length - 2) / 2));

  const ctBOM = generateCountertopPieces(kState.cabinets, kState.countertopConfig, kState.qstoneCatalog, kState.islandBackConfig, kState.walls, kState.architecturalElements, kState.roomConfig);
  const stonePagesCount = (kState.countertopConfig?.enabled && ctBOM && ctBOM.pieces.length > 0) ? ctBOM.slabsLayout.length : 0;
  const auxMetalPagesCount = resolvedAuxMetalSheets.length;
  const hasMepPage = kState.mepPoints && kState.mepPoints.length > 0;
  const mepPagesCount = hasMepPage ? 1 : 0;

  // Paginación limpia de la lista de materiales e insumos (BOM) para evitar desborde en láminas A3
  const BOM_ITEMS_PER_PAGE = 15;
  const bomPagesCount = Math.max(1, Math.ceil(hardwareList.length / BOM_ITEMS_PER_PAGE));

  const totalDocPages = 1 + extraArchPages + mepPagesCount + printPages.length + boardResults.length + stonePagesCount + auxMetalPagesCount + bomPagesCount;

  const getCabinetTypeName = (cab: CabinetType) => {
    if (cab.type === 'wall') return 'MUEBLE AÉREO / MURAL';
    if (cab.type === 'tall') return 'MUEBLE TORRE / DESPENSA';
    if (cab.type === 'island') return 'MUEBLE ISLA';
    return 'MUEBLE BASE';
  };

  /**
   * Resuelve geometría exacta en milímetros de un módulo esquinero ciego
   * (puerta frontal, escuadra ala frontal + ala retorno, panel ciego embutido y sentido de bisagra)
   * replicando las mismas reglas constructivas del visor 3D y despiece industrial.
   */
  const resolveBlindCornerBlueprintDims = (cab: CabinetType) => {
    const isWallCorner = Boolean(cab.variant?.startsWith('wall_corner_blind'));
    const isBlindRight = cab.variant !== 'corner_blind_left' && cab.variant !== 'wall_corner_blind_left';
    const perpCab = findPerpendicularCabinetForCorner(cab, realCabinets);
    const blindWCm = (perpCab && perpCab.depth > 0)
      ? perpCab.depth
      : (cab.blindWidth && cab.blindWidth > 0 ? cab.blindWidth : (isWallCorner ? cab.depth : 60));
    const { frontCm: fillerFrontCm, returnCm: fillerReturnCm } = getCornerFillerDims(cab);
    const cabWMm = Math.round(cab.width * 10);
    const blindWMm = Math.round(blindWCm * 10);
    const fillerFrontMm = Math.round(fillerFrontCm * 10);
    const fillerReturnMm = Math.round(fillerReturnCm * 10);
    const blindFaceWMm = blindWMm + fillerFrontMm;
    const doorWMm = Math.max(150, Math.round((cab.width - (blindWCm + fillerFrontCm) - 0.6) * 10));
    const doorDrawWMm = Math.max(150, cabWMm - blindFaceWMm);
    const blindPanelWMm = Math.max(100, blindFaceWMm - thicknessMm);
    const hasKidney = cab.type === 'base' && hasBlindCornerKidneyAccessory(cab);
    const hingeSide: 'left' | 'right' = hasKidney
      ? getRequiredBlindCornerDoorHingeSide(cab.variant)
      : (cab.doorHingeSides?.['door-0'] || cab.hingeSide || (isBlindRight ? 'left' : 'right'));

    // Posiciones horizontales en Vista Frontal / Planta (X = 0..cabWMm)
    const doorStartX = isBlindRight ? 0 : blindFaceWMm;
    const fillerStartX = isBlindRight ? (cabWMm - blindFaceWMm) : blindWMm;
    const blindStartX = isBlindRight ? (cabWMm - blindWMm) : 0;
    const returnWingX = isBlindRight ? (cabWMm - blindWMm) : (blindWMm - thicknessMm);
    const blindPanelStartX = isBlindRight ? (cabWMm - thicknessMm - blindPanelWMm) : thicknessMm;

    return {
      isWallCorner,
      isBlindRight,
      blindWMm,
      fillerFrontMm,
      fillerReturnMm,
      blindFaceWMm,
      doorWMm,
      doorDrawWMm,
      blindPanelWMm,
      hingeSide,
      doorStartX,
      fillerStartX,
      blindStartX,
      returnWingX,
      blindPanelStartX,
    };
  };

  /**
   * Renderizado Paramétrico Vectorial SVG Unificado por Pieza (Cotas, Tapacantos, Mecanizados)
   * Escala y centra matemáticamente la pieza y sus cotas dentro del viewBox SVG.
   * Calibrado para que la pieza y cotas ocupen ~80% del recuadro disponible con tipografías legibles (mínimo 9-11pt).
   */
  const renderUnifiedPartSVG = (part: Part, cab: CabinetType) => {
    const isContrafrente = part.name.toLowerCase().includes("contrafrente");
    const isFrenteCajon = (part.name.includes("Frente Cajón") || part.name.includes("Frente")) && !isContrafrente;
    // En despiece industrial estándar, length es la dimensión longitudinal (ancho del frente o contrafrente de cajón) y width es la altura
    // Para visualización técnica horizontal en plano: pw debe ser la dimensión horizontal y pl la vertical
    const pw = Math.round((isFrenteCajon || isContrafrente) && part.length > part.width ? part.length : part.width);
    const pl = Math.round((isFrenteCajon || isContrafrente) && part.length > part.width ? part.width : part.length);
    const baseDim = Math.max(pw, pl, 200);

    const isVeggieCab = cab ? (cab.variant === '3_drawers_veggie' || cab.variant === 'base_3_drawers_veggie') : false;
    const isVeggieFront = isFrenteCajon && (part.name.toLowerCase().includes('verdulero') || part.notes?.toLowerCase().includes('verdulero') || isVeggieCab);
    const isVeggieContrafrente = isContrafrente && (part.name.toLowerCase().includes('verdulero') || part.notes?.toLowerCase().includes('calado ovalado') || part.notes?.toLowerCase().includes('verdulero') || isVeggieCab);

    const partNameLower = part.name.toLowerCase();
    const isDrawerPart = partNameLower.includes("cajón") || partNameLower.includes("cajon");
    const isBackRail = partNameLower.includes("barra refuerzo trasera");
    const isFrontTopRail = partNameLower.includes("barra frontal superior") || partNameLower.includes("barra amarre");
    const isFullTopCover = partNameLower.includes("tapa melamina completa");

    const isLateral = part.name.includes("Lateral") && !isDrawerPart && !partNameLower.includes("tapa");
    const isPiso = part.name.includes("Piso") || (part.name.includes("Base") && !part.name.includes("Soporte Horno") && !part.name.includes("Puerta"));
    const isTecho = (part.name.includes("Techo") || isFullTopCover) && !isBackRail && !isFrontTopRail;
    const isBarraAmarre = isBackRail || isFrontTopRail || part.name.includes("Barra") || part.name.includes("Amarre");
    const isDivisorFijo = part.name.includes("Divisor") || partNameLower.includes("botellero");
    const isRepisa = part.name.includes("Repisa") && !isDivisorFijo;
    const isPuerta = part.name.includes("Puerta");
    const isPanelCiego = partNameLower.includes("panel ciego");
    const isLateralCajon = part.name.includes("Lateral Cajón");
    const isFondoTrasera = !isBackRail && !isDrawerPart && (partNameLower.includes("trasera") || partNameLower.includes("fondo"));
    const isMelamineFondoTrasera = isFondoTrasera && Math.round(part.thickness) >= 12;

    const blindCornerDrillingSpec =
      cab && Array.isArray(cab.accessories)
        ? cab.accessories
            .map((accId) => getAccessorySpecById(accId))
            .find((spec) => Boolean(spec?.cncBlindCornerDrilling))
        : undefined;

    const isMinifix = state.assemblyType === 'minifix';
    const isDurolacBackCab = isCabinetDurolacBack(cab);
    const isMelamineBackCab = !isDurolacBackCab;
    const partThickMm = Math.round(part.thickness || thicknessMm);
    const resolvedBackThickMm = cab?.backThickness || (isMelamineBackCab ? partThickMm : 3);
    const ctCfgBp = kState.countertopConfig;
    const selCtProdBp = kState.qstoneCatalog?.find(p => p.id === ctCfgBp?.selectedProductId);
    const hasFullTop = cab
      ? ((cab.type !== 'base' && cab.type !== 'island') || Boolean(ctCfgBp?.enabled && selCtProdBp?.materialType === 'sinterizado'))
      : true;
    const axisOffsetA = HAFELE_MINIFIX_SPEC.housing.axisOffsetAMm;
    const boxOffsetB = HAFELE_MINIFIX_SPEC.housing.drillingDistanceBMm;

    // Detección de mecanizados por cara para cálculo de paddings
    const hasTopMachining = isLateral || isFrenteCajon || isContrafrente || ((isPiso || isTecho || isBarraAmarre || isMelamineFondoTrasera) && isMinifix);
    const hasLeftMachining = isPuerta || isLateral || isFrenteCajon || isContrafrente || isLateralCajon || ((isPiso || isTecho || isBarraAmarre || isMelamineFondoTrasera) && isMinifix);

    const vMax = Math.max(pw, pl, 300);

    // Tipografía CAD nítida y calibrada para lámina A3 según norma ISO 128 / DIN
    const fSizeCotaGeneral = Math.max(32, Math.min(52, Math.round(vMax * 0.068)));
    // En piezas angostas (barras 100mm, laterales cajón) se ajusta proporcionalmente para no desbordar
    const fSizeCotaHoriz = Math.min(fSizeCotaGeneral, Math.max(24, Math.round(pw * 0.22)));
    const fSizeCotaVert = fSizeCotaGeneral;
    // Cota técnica de mecanizados (34, 32, 50, 15, 22.5, 9.5) - mínimo garantizado 22px
    const fSizeSm = Math.max(22, Math.min(34, Math.round(vMax * 0.048)));

    // Espesores de trazo normalizados (plumas técnicas de contorno, medio y auxiliar)
    const strokeThick = Math.max(2.4, Math.round(vMax * 0.0055));
    const strokeMed = Math.max(1.7, Math.round(vMax * 0.0038));
    const strokeThin = Math.max(1.2, Math.round(vMax * 0.0024));
    const haloWidth = Math.max(3.2, strokeMed * 2.0);

    const isNarrowPiece = isBarraAmarre || pw < 280;

    const isFrontPiece = part.name.includes("Puerta") || part.name.includes("Frente") || part.name.includes("Panel Ciego") || part.name.includes("Tapa");
    const edgeThickVal = isFrontPiece ? (state.edgeBandingThicknessFronts || 2.0) : (state.edgeBandingThicknessCabinets || 0.5);
    const isThickEdge = edgeThickVal >= 1.0;
    const edgeColor = isThickEdge ? "#e11d48" : "#f97316";

    // Deducción exacta de tapacanto para la medida neta de corte de la plancha / sustrato
    const leftEdgeDeduct = part.edgeL1 ? edgeThickVal : 0;
    const rightEdgeDeduct = part.edgeL2 ? edgeThickVal : 0;
    const topEdgeDeduct = part.edgeW1 ? edgeThickVal : 0;
    const bottomEdgeDeduct = part.edgeW2 ? edgeThickVal : 0;

    const pwCutVal = pw - leftEdgeDeduct - rightEdgeDeduct;
    const plCutVal = pl - topEdgeDeduct - bottomEdgeDeduct;
    const pwCut = Number(pwCutVal.toFixed(1));
    const plCut = Number(plCutVal.toFixed(1));

    const COLOR_RED_TOTAL = "#dc2626"; // Cota Exterior Roja: Medida Total Final con Tapacanto
    const COLOR_BLUE_CUT = "#1d4ed8";  // Cota Interior Azul: Medida Neta de Corte de Plancha
    const COLOR_MINIFIX = "#15803d";  // Perforación Minifix Ø15/Ø8
    const COLOR_TARUGO = "#b91c1c";   // Perforación Tarugo Ø8x30
    const COLOR_SPAX = "#1d4ed8";     // Perforación Tornillo Spax Ø5
    const COLOR_DETALLE = "#1e40af";  // Cotas de Ejes y Perforaciones (Azul técnico alto contraste)
    const COLOR_CANAL = "#7e22ce";    // Canal Durolac

    // CÁLCULO RIGUROSO DE PADDINGS PARA EVITAR CORTES DE COTAS Y TEXTOS EN A3
    const padT = hasTopMachining 
      ? (isMinifix ? Math.max(105, Math.round(vMax * 0.20)) : Math.max(90, Math.round(vMax * 0.16))) 
      : Math.max(75, Math.round(vMax * 0.12));

    const padL = hasLeftMachining 
      ? Math.max(105, Math.round(vMax * 0.20)) 
      : Math.max(75, Math.round(vMax * 0.12));

    // Espacio inferior (padB): cotas de detalle + Altura de texto
    const distB = isLateral ? Math.max(58, Math.round(vMax * 0.12)) : Math.max(48, Math.round(vMax * 0.10));
    const cotaBottomY = pl + distB;
    const padB = (cotaBottomY - pl) + fSizeCotaHoriz * 1.4 + 18;

    // Espacio derecho (padR): Cotas de detalle / vertical + Texto Rotado
    const distR = Math.max(48, Math.round(vMax * 0.10));
    const cotaRightX = pw + distR;
    const padR = (cotaRightX - pw) + fSizeCotaVert * 1.4 + 18;

    const viewBoxW = pw + padL + padR;
    const viewBoxH = pl + padT + padB;

    // Posiciones relativas para doble cota superior e izquierda
    const cotaTopRedY = Math.max(52, Math.round(padT * 0.72));
    const cotaTopBlueY = Math.max(24, Math.round(padT * 0.36));
    const cotaLeftRedX = Math.max(52, Math.round(padL * 0.72));
    const cotaLeftBlueX = Math.max(24, Math.round(padL * 0.36));

    return (
      <svg 
        viewBox={`-${padL} -${padT} ${viewBoxW} ${viewBoxH}`} 
        className="w-full h-[225px] max-h-[240px] overflow-visible"
        preserveAspectRatio="xMidYMid meet"
      >
        {/* 1. Superficie de la Pieza */}
        <rect 
          x={0} 
          y={0} 
          width={pw} 
          height={pl} 
          fill="#faf8f5" 
          stroke="#0f172a" 
          strokeWidth={strokeThick} 
        />

        {/* 2. Tapacantos en Bordes con Distintivo de Rombo */}
        {part.edgeW1 && (
          <g>
            <line x1={0} y1={0} x2={pw} y2={0} stroke={edgeColor} strokeWidth={strokeThick * 2} />
            <polygon points={`${pw / 2},-${strokeThick * 2} ${pw / 2 + 5},-${strokeThick * 2 - 5} ${pw / 2},-${strokeThick * 2 - 10} ${pw / 2 - 5},-${strokeThick * 2 - 5}`} fill={edgeColor} stroke="#ffffff" strokeWidth="0.8" />
          </g>
        )}
        {part.edgeW2 && (
          <g>
            <line x1={0} y1={pl} x2={pw} y2={pl} stroke={edgeColor} strokeWidth={strokeThick * 2} />
            <polygon points={`${pw / 2},${pl + strokeThick * 2} ${pw / 2 + 5},${pl + strokeThick * 2 + 5} ${pw / 2},${pl + strokeThick * 2 + 10} ${pw / 2 - 5},${pl + strokeThick * 2 + 5}`} fill={edgeColor} stroke="#ffffff" strokeWidth="0.8" />
          </g>
        )}
        {part.edgeL1 && (
          <g>
            <line x1={0} y1={0} x2={0} y2={pl} stroke={edgeColor} strokeWidth={strokeThick * 2} />
            <polygon points={`-${strokeThick * 2},${pl / 2} -${strokeThick * 2 - 5},${pl / 2 + 5} -${strokeThick * 2 - 10},${pl / 2} -${strokeThick * 2 - 5},${pl / 2 - 5}`} fill={edgeColor} stroke="#ffffff" strokeWidth="0.8" />
          </g>
        )}
        {part.edgeL2 && (
          <g>
            <line x1={pw} y1={0} x2={pw} y2={pl} stroke={edgeColor} strokeWidth={strokeThick * 2} />
            <polygon points={`${pw + strokeThick * 2},${pl / 2} ${pw + strokeThick * 2 + 5},${pl / 2 + 5} ${pw + strokeThick * 2 + 10},${pl / 2} ${pw + strokeThick * 2 + 5},${pl / 2 - 5}`} fill={edgeColor} stroke="#ffffff" strokeWidth="0.8" />
          </g>
        )}

        {/* 3. COTA SUPERIOR DE ANCHO: DOBLE COTA (ROJA EXTERIOR = MEDIDA TOTAL CON TAPACANTO, AZUL INTERIOR = MEDIDA CORTE PLANCHA) */}
        <g key="cota-top-horizontal">
          {/* Cota Exterior Roja (Total con Tapacanto) */}
          <line x1={0} y1={-cotaTopRedY} x2={pw} y2={-cotaTopRedY} stroke={COLOR_RED_TOTAL} strokeWidth={strokeMed} />
          <line x1={0} y1={-2} x2={0} y2={-cotaTopRedY - 6} stroke={COLOR_RED_TOTAL} strokeWidth={strokeThin} strokeDasharray="3,2" />
          <line x1={pw} y1={-2} x2={pw} y2={-cotaTopRedY - 6} stroke={COLOR_RED_TOTAL} strokeWidth={strokeThin} strokeDasharray="3,2" />
          <line x1={-5} y1={-cotaTopRedY + 5} x2={5} y2={-cotaTopRedY - 5} stroke={COLOR_RED_TOTAL} strokeWidth={strokeMed * 1.5} />
          <line x1={pw - 5} y1={-cotaTopRedY + 5} x2={pw + 5} y2={-cotaTopRedY - 5} stroke={COLOR_RED_TOTAL} strokeWidth={strokeMed * 1.5} />
          <text 
            x={pw / 2} 
            y={-cotaTopRedY - 6} 
            fontSize={fSizeCotaHoriz} 
            fill={COLOR_RED_TOTAL} 
            stroke="#ffffff"
            strokeWidth={haloWidth}
            paintOrder="stroke fill"
            strokeLinejoin="round"
            fontWeight="900" 
            fontFamily="monospace"
            textAnchor="middle"
            textRendering="geometricPrecision"
          >
            {pw}
          </text>

          {/* Cota Interior Azul (Corte de Plancha / Sustrato — solo cuando hay descuento de tapacanto en este eje) */}
          {pwCut !== pw && (
            <>
              <line x1={0} y1={-cotaTopBlueY} x2={pw} y2={-cotaTopBlueY} stroke={COLOR_BLUE_CUT} strokeWidth={strokeMed} />
              <line x1={0} y1={-2} x2={0} y2={-cotaTopBlueY - 4} stroke={COLOR_BLUE_CUT} strokeWidth={strokeThin} />
              <line x1={pw} y1={-2} x2={pw} y2={-cotaTopBlueY - 4} stroke={COLOR_BLUE_CUT} strokeWidth={strokeThin} />
              <line x1={-4} y1={-cotaTopBlueY + 4} x2={4} y2={-cotaTopBlueY - 4} stroke={COLOR_BLUE_CUT} strokeWidth={strokeMed * 1.3} />
              <line x1={pw - 4} y1={-cotaTopBlueY + 4} x2={pw + 4} y2={-cotaTopBlueY - 4} stroke={COLOR_BLUE_CUT} strokeWidth={strokeMed * 1.3} />
              <text 
                x={pw / 2} 
                y={-cotaTopBlueY - 5} 
                fontSize={Math.round(fSizeCotaHoriz * 0.9)} 
                fill={COLOR_BLUE_CUT} 
                stroke="#ffffff"
                strokeWidth={haloWidth}
                paintOrder="stroke fill"
                strokeLinejoin="round"
                fontWeight="800" 
                fontFamily="monospace"
                textAnchor="middle"
                textRendering="geometricPrecision"
              >
                {pwCut}
              </text>
            </>
          )}
        </g>

        {/* 4. COTA IZQUIERDA DE LARGO: DOBLE COTA (ROJA EXTERIOR = MEDIDA TOTAL CON TAPACANTO, AZUL INTERIOR = MEDIDA CORTE PLANCHA) */}
        <g key="cota-left-vertical">
          {/* Cota Exterior Roja (Total con Tapacanto) */}
          <line x1={-cotaLeftRedX} y1={0} x2={-cotaLeftRedX} y2={pl} stroke={COLOR_RED_TOTAL} strokeWidth={strokeMed} />
          <line x1={-2} y1={0} x2={-cotaLeftRedX - 6} y2={0} stroke={COLOR_RED_TOTAL} strokeWidth={strokeThin} strokeDasharray="3,2" />
          <line x1={-2} y1={pl} x2={-cotaLeftRedX - 6} y2={pl} stroke={COLOR_RED_TOTAL} strokeWidth={strokeThin} strokeDasharray="3,2" />
          <line x1={-cotaLeftRedX - 5} y1={5} x2={-cotaLeftRedX + 5} y2={-5} stroke={COLOR_RED_TOTAL} strokeWidth={strokeMed * 1.5} />
          <line x1={-cotaLeftRedX - 5} y1={pl + 5} x2={-cotaLeftRedX + 5} y2={pl - 5} stroke={COLOR_RED_TOTAL} strokeWidth={strokeMed * 1.5} />
          <text 
            x={-cotaLeftRedX - 8} 
            y={pl / 2} 
            fontSize={fSizeCotaVert} 
            fill={COLOR_RED_TOTAL} 
            stroke="#ffffff"
            strokeWidth={haloWidth}
            paintOrder="stroke fill"
            strokeLinejoin="round"
            fontWeight="900" 
            fontFamily="monospace"
            textAnchor="middle"
            textRendering="geometricPrecision"
            transform={`rotate(-90 ${-cotaLeftRedX - 8} ${pl / 2})`}
          >
            {pl}
          </text>

          {/* Cota Interior Azul (Corte de Plancha / Sustrato — solo cuando hay descuento de tapacanto en este eje) */}
          {plCut !== pl && (
            <>
              <line x1={-cotaLeftBlueX} y1={0} x2={-cotaLeftBlueX} y2={pl} stroke={COLOR_BLUE_CUT} strokeWidth={strokeMed} />
              <line x1={-2} y1={0} x2={-cotaLeftBlueX - 4} y2={0} stroke={COLOR_BLUE_CUT} strokeWidth={strokeThin} />
              <line x1={-2} y1={pl} x2={-cotaLeftBlueX - 4} y2={pl} stroke={COLOR_BLUE_CUT} strokeWidth={strokeThin} />
              <line x1={-cotaLeftBlueX - 4} y1={4} x2={-cotaLeftBlueX + 4} y2={-4} stroke={COLOR_BLUE_CUT} strokeWidth={strokeMed * 1.3} />
              <line x1={-cotaLeftBlueX - 4} y1={pl + 4} x2={-cotaLeftBlueX + 4} y2={pl - 4} stroke={COLOR_BLUE_CUT} strokeWidth={strokeMed * 1.3} />
              <text 
                x={-cotaLeftBlueX - 6} 
                y={pl / 2} 
                fontSize={Math.round(fSizeCotaVert * 0.9)} 
                fill={COLOR_BLUE_CUT} 
                stroke="#ffffff"
                strokeWidth={haloWidth}
                paintOrder="stroke fill"
                strokeLinejoin="round"
                fontWeight="800" 
                fontFamily="monospace"
                textAnchor="middle"
                textRendering="geometricPrecision"
                transform={`rotate(-90 ${-cotaLeftBlueX - 6} ${pl / 2})`}
              >
                {plCut}
              </text>
            </>
          )}
        </g>

        {/* 5. Mecanizados y Perforaciones Técnicas con Tipografía Grande y Definida */}
        {isLateral && (
          <g key="machining-lateral">
            {/* Canal Trasera / Durolac (únicamente cuando la trasera es Durolac 3mm) */}
            {isDurolacBackCab && (
              <g key="canal-durolac-lateral">
                <line x1={pw - 15} y1={0} x2={pw - 15} y2={pl} stroke={COLOR_CANAL} strokeWidth={strokeMed} strokeDasharray="5,3" />
                <line x1={pw - 19} y1={0} x2={pw - 19} y2={pl} stroke={COLOR_CANAL} strokeWidth={strokeThin} strokeDasharray="5,3" />
                {/* Cota Canal Durolac a 15mm */}
                <line x1={pw - 15} y1={pl + 24} x2={pw} y2={pl + 24} stroke={COLOR_CANAL} strokeWidth={strokeThin} />
                <line x1={pw - 15} y1={pl + 3} x2={pw - 15} y2={pl + 30} stroke={COLOR_CANAL} strokeWidth={strokeThin} />
                <line x1={pw} y1={pl + 3} x2={pw} y2={pl + 30} stroke={COLOR_CANAL} strokeWidth={strokeThin} />
                <text x={pw - 7.5} y={pl + 20} fontSize={fSizeSm} fill={COLOR_CANAL} stroke="#ffffff" strokeWidth={haloWidth} paintOrder="stroke fill" strokeLinejoin="round" textAnchor="middle" fontWeight="900" fontFamily="monospace" textRendering="geometricPrecision">15</text>
              </g>
            )}

            {isMinifix ? (() => {
              const mfDotR = Math.min(13, Math.max(5.5, Math.round(vMax * 0.013)));
              const dowelDotR = Math.min(9.5, Math.max(4, Math.round(vMax * 0.0095)));
              const yTopSvg = axisOffsetA;
              const yBotSvg = pl - axisOffsetA;
              const pisoLayout = computeEdgeMinifixLayout(pw, 'dowel_outer');
              const golaShiftMm = kState.golaSystem !== 'none' ? 28 : 0;
              const frontRailLayout = computeEdgeMinifixLayout(100, 'dowel_outer');
              const topPts = hasFullTop
                ? pisoLayout.points.map(pt => ({ ...pt, xSvg: pt.positionMm }))
                : frontRailLayout.points
                    .map(pt => ({ ...pt, xSvg: golaShiftMm + (100 - pt.positionMm) }))
                    .filter(pt => pt.xSvg > 4 && pt.xSvg < pw - 4)
                    .sort((a, b) => a.xSvg - b.xSvg);

              const firstTopX = topPts[0]?.xSvg ?? 64;
              const secondTopX = topPts[1]?.xSvg;
              const lastTopX = topPts[topPts.length - 1]?.xSvg;

              const backAxisFromBack = computeMelamineBackBoltAxisXMm(partThickMm, resolvedBackThickMm);
              const xBackSvg = pw - backAxisFromBack;
              const backInnerHeightMm = Math.max(0, hasFullTop ? pl - 2 * partThickMm : pl - partThickMm);
              const backVertLayout = isMelamineBackCab ? computeEdgeMinifixLayout(backInnerHeightMm, 'minifix_outer') : null;

              const railAxisXSvg = pw - axisOffsetA;
              const railCenterYs = (isDurolacBackCab && cab) ? computeDurolacBackRailCenterYsMm(cab.type, cab.variant, pl, partThickMm) : [];
              const railEdgeLayout = computeEdgeMinifixLayout(100, 'minifix_outer');

              return (
                <g>
                  {/* Unión inferior con Piso (espejo 1:1 Häfele C100, A=7.5mm) */}
                  {pisoLayout.points.map((pt, idx) => (
                    <circle
                      key={`lat-bot-${idx}`}
                      cx={pt.positionMm}
                      cy={yBotSvg}
                      r={pt.kind === 'minifix' ? mfDotR : dowelDotR}
                      fill={pt.kind === 'minifix' ? COLOR_MINIFIX : COLOR_TARUGO}
                      stroke={pt.kind === 'minifix' ? '#065f46' : '#991b1b'}
                      strokeWidth={strokeThin}
                    />
                  ))}

                  {/* Unión superior con Techo completo o Barra Frontal Superior (100mm) */}
                  {topPts.map((pt, idx) => (
                    <circle
                      key={`lat-top-${idx}`}
                      cx={pt.xSvg}
                      cy={yTopSvg}
                      r={pt.kind === 'minifix' ? mfDotR : dowelDotR}
                      fill={pt.kind === 'minifix' ? COLOR_MINIFIX : COLOR_TARUGO}
                      stroke={pt.kind === 'minifix' ? '#065f46' : '#991b1b'}
                      strokeWidth={strokeThin}
                    />
                  ))}

                  {/* Unión vertical espejo con Trasera Melamina 15/18mm */}
                  {isMelamineBackCab && backVertLayout && xBackSvg > 4 && xBackSvg < pw - 4 && (
                    <g key="lat-back-melamine-mirror">
                      <line
                        x1={xBackSvg}
                        y1={hasFullTop ? partThickMm : 0}
                        x2={xBackSvg}
                        y2={pl - partThickMm}
                        stroke={COLOR_DETALLE}
                        strokeWidth={strokeThin}
                        strokeDasharray="4,3"
                      />
                      {backVertLayout.points.map((pt, bIdx) => {
                        const ySvg = pl - (partThickMm + pt.positionMm);
                        if (ySvg <= 4 || ySvg >= pl - 4) return null;
                        return (
                          <circle
                            key={`lat-back-${bIdx}`}
                            cx={xBackSvg}
                            cy={ySvg}
                            r={pt.kind === 'minifix' ? mfDotR : dowelDotR}
                            fill={pt.kind === 'minifix' ? COLOR_MINIFIX : COLOR_TARUGO}
                            stroke={pt.kind === 'minifix' ? '#065f46' : '#991b1b'}
                            strokeWidth={strokeThin}
                          />
                        );
                      })}
                      {/* Cota inferior derecha: distancia desde canto trasero al eje de trasera */}
                      <line x1={xBackSvg} y1={pl + 24} x2={pw} y2={pl + 24} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
                      <line x1={xBackSvg} y1={pl + 3} x2={xBackSvg} y2={pl + 30} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
                      <line x1={pw} y1={pl + 3} x2={pw} y2={pl + 30} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
                      <text x={(xBackSvg + pw) / 2} y={pl + 20} fontSize={fSizeSm} fill={COLOR_DETALLE} stroke="#ffffff" strokeWidth={haloWidth} paintOrder="stroke fill" strokeLinejoin="round" textAnchor="middle" fontWeight="900" fontFamily="monospace" textRendering="geometricPrecision">{backAxisFromBack}</text>
                    </g>
                  )}

                  {/* Unión con Barras de Refuerzo Traseras (cuando la trasera es Durolac 3mm) */}
                  {isDurolacBackCab && railCenterYs.length > 0 && (
                    <g key="lat-back-durolac-rails">
                      {railCenterYs.map((centerY, rIdx) =>
                        railEdgeLayout.points.map((pt, pIdx) => {
                          const ySvg = pl - (centerY - 50 + pt.positionMm);
                          if (ySvg <= 4 || ySvg >= pl - 4) return null;
                          return (
                            <circle
                              key={`lat-rail-${rIdx}-${pIdx}`}
                              cx={railAxisXSvg}
                              cy={ySvg}
                              r={pt.kind === 'minifix' ? mfDotR : dowelDotR}
                              fill={pt.kind === 'minifix' ? COLOR_MINIFIX : COLOR_TARUGO}
                              stroke={pt.kind === 'minifix' ? '#065f46' : '#991b1b'}
                              strokeWidth={strokeThin}
                            />
                          );
                        })
                      )}
                    </g>
                  )}

                  {/* Cotas superiores Häfele Minifix + Tarugo */}
                  <line x1={0} y1={-padT * 0.36} x2={firstTopX} y2={-padT * 0.36} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
                  <line x1={0} y1={-padT * 0.48} x2={0} y2={0} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
                  <line x1={firstTopX} y1={-padT * 0.48} x2={firstTopX} y2={yTopSvg} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
                  <text x={firstTopX / 2} y={-padT * 0.36 - 6} fontSize={fSizeSm} fill={COLOR_DETALLE} stroke="#ffffff" strokeWidth={haloWidth} paintOrder="stroke fill" strokeLinejoin="round" textAnchor="middle" fontWeight="900" fontFamily="monospace" textRendering="geometricPrecision">{Math.round(firstTopX)}</text>

                  {secondTopX !== undefined && (
                    <>
                      <line x1={firstTopX} y1={-padT * 0.72} x2={secondTopX} y2={-padT * 0.72} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
                      <line x1={firstTopX} y1={-padT * 0.84} x2={firstTopX} y2={-padT * 0.36} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
                      <line x1={secondTopX} y1={-padT * 0.84} x2={secondTopX} y2={yTopSvg} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
                      <text x={(firstTopX + secondTopX) / 2} y={-padT * 0.72 - 6} fontSize={fSizeSm} fill={COLOR_DETALLE} stroke="#ffffff" strokeWidth={haloWidth} paintOrder="stroke fill" strokeLinejoin="round" textAnchor="middle" fontWeight="900" fontFamily="monospace" textRendering="geometricPrecision">{Math.round(secondTopX - firstTopX)}</text>
                    </>
                  )}

                  {hasFullTop && lastTopX !== undefined && (
                    <>
                      <line x1={lastTopX} y1={-padT * 0.36} x2={pw} y2={-padT * 0.36} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
                      <line x1={lastTopX} y1={-padT * 0.48} x2={lastTopX} y2={yTopSvg} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
                      <line x1={pw} y1={-padT * 0.48} x2={pw} y2={0} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
                      <text x={(lastTopX + pw) / 2} y={-padT * 0.36 - 6} fontSize={fSizeSm} fill={COLOR_DETALLE} stroke="#ffffff" strokeWidth={haloWidth} paintOrder="stroke fill" strokeLinejoin="round" textAnchor="middle" fontWeight="900" fontFamily="monospace" textRendering="geometricPrecision">{Math.round(pw - lastTopX)}</text>
                    </>
                  )}

                  {/* Cota vertical de eje A=7.5mm desde bordes superior e inferior */}
                  <line x1={-padL * 0.38} y1={0} x2={-padL * 0.38} y2={yTopSvg} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
                  <line x1={-padL * 0.50} y1={0} x2={0} y2={0} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
                  <line x1={-padL * 0.50} y1={yTopSvg} x2={firstTopX} y2={yTopSvg} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
                  <text x={-padL * 0.62} y={yTopSvg / 2 + fSizeSm * 0.35} fontSize={fSizeSm} fill={COLOR_DETALLE} stroke="#ffffff" strokeWidth={haloWidth} paintOrder="stroke fill" strokeLinejoin="round" textAnchor="middle" fontWeight="900" fontFamily="monospace" textRendering="geometricPrecision">{axisOffsetA}</text>

                  <line x1={-padL * 0.38} y1={yBotSvg} x2={-padL * 0.38} y2={pl} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
                  <line x1={-padL * 0.50} y1={yBotSvg} x2={pisoLayout.points[0]?.positionMm ?? 64} y2={yBotSvg} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
                  <line x1={-padL * 0.50} y1={pl} x2={0} y2={pl} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
                  <text x={-padL * 0.62} y={pl - axisOffsetA / 2 + fSizeSm * 0.35} fontSize={fSizeSm} fill={COLOR_DETALLE} stroke="#ffffff" strokeWidth={haloWidth} paintOrder="stroke fill" strokeLinejoin="round" textAnchor="middle" fontWeight="900" fontFamily="monospace" textRendering="geometricPrecision">{axisOffsetA}</text>
                </g>
              );
            })() : (
              <g>
                {/* Perforaciones Tornillo Soberbio Spax Ø5 */}
                {[halfThickness, pl - halfThickness].map((yPos, i) => (
                  <g key={i}>
                    <circle cx={50} cy={yPos} r={Math.max(5, Math.round(vMax * 0.014))} fill={COLOR_SPAX} stroke="#1e40af" strokeWidth={strokeThin} />
                    <line x1={44} y1={yPos} x2={56} y2={yPos} stroke="#ffffff" strokeWidth={strokeThin} />
                    <line x1={50} y1={yPos - 6} x2={50} y2={yPos + 6} stroke="#ffffff" strokeWidth={strokeThin} />
                    <circle cx={pw - 50} cy={yPos} r={Math.max(5, Math.round(vMax * 0.014))} fill={COLOR_SPAX} stroke="#1e40af" strokeWidth={strokeThin} />
                    <line x1={pw - 56} y1={yPos} x2={pw - 44} y2={yPos} stroke="#ffffff" strokeWidth={strokeThin} />
                    <line x1={pw - 50} y1={yPos - 6} x2={pw - 50} y2={yPos + 6} stroke="#ffffff" strokeWidth={strokeThin} />
                  </g>
                ))}
                {/* Cotas Horizontales Perforaciones Tornillos a 50mm */}
                <line x1={0} y1={-padT * 0.38} x2={50} y2={-padT * 0.38} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
                <line x1={0} y1={-padT * 0.50} x2={0} y2={0} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
                <line x1={50} y1={-padT * 0.50} x2={50} y2={halfThickness} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
                <text x={25} y={-padT * 0.38 - 6} fontSize={fSizeSm} fill={COLOR_DETALLE} stroke="#ffffff" strokeWidth={haloWidth} paintOrder="stroke fill" strokeLinejoin="round" textAnchor="middle" fontWeight="900" fontFamily="monospace" textRendering="geometricPrecision">50</text>

                <line x1={pw - 50} y1={-padT * 0.38} x2={pw} y2={-padT * 0.38} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
                <line x1={pw - 50} y1={-padT * 0.50} x2={pw - 50} y2={halfThickness} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
                <line x1={pw} y1={-padT * 0.50} x2={pw} y2={0} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
                <text x={pw - 25} y={-padT * 0.38 - 6} fontSize={fSizeSm} fill={COLOR_DETALLE} stroke="#ffffff" strokeWidth={haloWidth} paintOrder="stroke fill" strokeLinejoin="round" textAnchor="middle" fontWeight="900" fontFamily="monospace" textRendering="geometricPrecision">50</text>

                {/* Cotas Verticales Perforaciones Tornillos: halfThickness */}
                <line x1={-padL * 0.38} y1={0} x2={-padL * 0.38} y2={halfThickness} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
                <line x1={-padL * 0.50} y1={0} x2={0} y2={0} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
                <line x1={-padL * 0.50} y1={halfThickness} x2={50} y2={halfThickness} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
                <text x={-padL * 0.62} y={halfThickness / 2 + fSizeSm * 0.35} fontSize={fSizeSm} fill={COLOR_DETALLE} stroke="#ffffff" strokeWidth={haloWidth} paintOrder="stroke fill" strokeLinejoin="round" textAnchor="middle" fontWeight="900" fontFamily="monospace" textRendering="geometricPrecision">{halfThickness}</text>

                <line x1={-padL * 0.38} y1={pl - halfThickness} x2={-padL * 0.38} y2={pl} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
                <line x1={-padL * 0.50} y1={pl - halfThickness} x2={50} y2={pl - halfThickness} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
                <line x1={-padL * 0.50} y1={pl} x2={0} y2={pl} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
                <text x={-padL * 0.62} y={pl - halfThickness / 2 + fSizeSm * 0.35} fontSize={fSizeSm} fill={COLOR_DETALLE} stroke="#ffffff" strokeWidth={haloWidth} paintOrder="stroke fill" strokeLinejoin="round" textAnchor="middle" fontWeight="900" fontFamily="monospace" textRendering="geometricPrecision">{halfThickness}</text>

                <text x={64} y={halfThickness + fSizeSm * 0.38} fontSize={Math.round(fSizeSm * 0.9)} fill={COLOR_SPAX} stroke="#ffffff" strokeWidth={haloWidth} paintOrder="stroke fill" strokeLinejoin="round" fontWeight="900" fontFamily="monospace" textRendering="geometricPrecision">Ø5</text>
              </g>
            )}

            {/* Rebajes / Destajes CNC para Paso Continuo de Riel Gola (L Superior y C Intermedio) */}
            {((kState.golaSystem === 'aluminum' || kState.golaSystem === 'black') && (cab.type === 'base' || cab.type === 'island')) && (
              <g key="cnc-machining-gola">
                {/* Rebaje Gola L Superior: 58mm alto x 26mm fondo en esquina frontal superior */}
                <rect 
                  x={0} 
                  y={0} 
                  width={26} 
                  height={58} 
                  fill="#fef3c7" 
                  stroke="#d97706" 
                  strokeWidth={strokeMed} 
                  strokeDasharray="4,2" 
                />
                <line x1={0} y1={0} x2={26} y2={58} stroke="#d97706" strokeWidth={strokeThin * 0.7} strokeDasharray="2,2" />
                <line x1={0} y1={58} x2={26} y2={0} stroke="#d97706" strokeWidth={strokeThin * 0.7} strokeDasharray="2,2" />

                {/* Cota fondo de rebaje: 26mm */}
                <line x1={0} y1={58 + 14} x2={26} y2={58 + 14} stroke="#d97706" strokeWidth={strokeThin} />
                <line x1={0} y1={58 + 7} x2={0} y2={58 + 21} stroke="#d97706" strokeWidth={strokeThin} />
                <line x1={26} y1={58 + 7} x2={26} y2={58 + 21} stroke="#d97706" strokeWidth={strokeThin} />
                <text x={13} y={58 + 27} fontSize={Math.round(fSizeSm * 0.8)} fill="#d97706" stroke="#ffffff" strokeWidth={haloWidth} paintOrder="stroke fill" strokeLinejoin="round" textAnchor="middle" fontWeight="900" fontFamily="monospace" textRendering="geometricPrecision">26</text>

                {/* Cota alto de rebaje: 58mm */}
                <line x1={26 + 14} y1={0} x2={26 + 14} y2={58} stroke="#d97706" strokeWidth={strokeThin} />
                <line x1={26 + 7} y1={0} x2={26 + 21} y2={0} stroke="#d97706" strokeWidth={strokeThin} />
                <line x1={26 + 7} y1={58} x2={26 + 21} y2={58} stroke="#d97706" strokeWidth={strokeThin} />
                <text x={26 + 26} y={34} fontSize={Math.round(fSizeSm * 0.8)} fill="#d97706" stroke="#ffffff" strokeWidth={haloWidth} paintOrder="stroke fill" strokeLinejoin="round" textAnchor="start" fontWeight="900" fontFamily="monospace" textRendering="geometricPrecision">58</text>

                {/* Etiqueta CNC */}
                <text x={38} y={20} fontSize={Math.round(fSizeSm * 0.7)} fill="#b45309" stroke="#ffffff" strokeWidth={haloWidth} paintOrder="stroke fill" strokeLinejoin="round" fontWeight="900" fontFamily="monospace" textRendering="geometricPrecision">CNC: REBAJE GOLA L 58x26</text>

                {/* Rebaje Gola C Intermedio si corresponde a cajoneras */}
                {(cab.variant === '1_door_1_drawer' || cab.variant === '2_pot_drawers' || cab.variant === '4_drawers' || cab.variant === '2_drawers_1_pot' || part.notes?.includes('Gola C')) && (
                  (() => {
                    const golaCY = Math.round(pl * 0.35);
                    return (
                      <g key="cnc-gola-c">
                        <rect 
                          x={0} 
                          y={golaCY - 34} 
                          width={26} 
                          height={68} 
                          fill="#fef3c7" 
                          stroke="#d97706" 
                          strokeWidth={strokeMed} 
                          strokeDasharray="4,2" 
                        />
                        <line x1={0} y1={golaCY - 34} x2={26} y2={golaCY + 34} stroke="#d97706" strokeWidth={strokeThin * 0.7} strokeDasharray="2,2" />
                        <line x1={0} y1={golaCY + 34} x2={26} y2={golaCY - 34} stroke="#d97706" strokeWidth={strokeThin * 0.7} strokeDasharray="2,2" />

                        {/* Cota alto 68mm */}
                        <line x1={26 + 14} y1={golaCY - 34} x2={26 + 14} y2={golaCY + 34} stroke="#d97706" strokeWidth={strokeThin} />
                        <line x1={26 + 7} y1={golaCY - 34} x2={26 + 21} y2={golaCY - 34} stroke="#d97706" strokeWidth={strokeThin} />
                        <line x1={26 + 7} y1={golaCY + 34} x2={26 + 21} y2={golaCY + 34} stroke="#d97706" strokeWidth={strokeThin} />
                        <text x={26 + 26} y={golaCY + 6} fontSize={Math.round(fSizeSm * 0.8)} fill="#d97706" stroke="#ffffff" strokeWidth={haloWidth} paintOrder="stroke fill" strokeLinejoin="round" textAnchor="start" fontWeight="900" fontFamily="monospace" textRendering="geometricPrecision">68</text>

                        {/* Etiqueta CNC */}
                        <text x={38} y={golaCY - 16} fontSize={Math.round(fSizeSm * 0.7)} fill="#b45309" stroke="#ffffff" strokeWidth={haloWidth} paintOrder="stroke fill" strokeLinejoin="round" fontWeight="900" fontFamily="monospace" textRendering="geometricPrecision">CNC: REBAJE GOLA C 68x26</text>
                      </g>
                    );
                  })()
                )}
              </g>
            )}

            {/* Perforaciones para Soportes de Repisas Regulables (Pitones Ø5mm + Regulación ±64mm) con Evasión Anti-Colisión */}
            {isCabinetWithDoors(cab) && (() => {
              const shelfElevations = getResolvedCabinetShelfElevations(cab, state.thickness);
              if (!shelfElevations || shelfElevations.length === 0) return null;

              const xFrontHole = 37;
              const xRearHole = Math.max(xFrontHole + 120, pw - 50);
              const holeR = Math.max(4.5, Math.round(vMax * 0.012));

              return (
                <g key="shelf-support-drilling">
                  {shelfElevations.map((elev, sIdx) => {
                    const pinElevMm = Math.round(elev * 10 - partThickMm / 2 - 2.5);
                    const yHole = pl - pinElevMm;
                    if (yHole <= 30 || yHole >= pl - 30) return null;

                    const yUp = yHole - 64; // +64mm arriba en mueble
                    const yDown = yHole + 64; // -64mm abajo en mueble
                    const hasUp = yUp > 30 && yUp < pl - 30;
                    const hasDown = yDown > 30 && yDown < pl - 30;
                    const activeExtraCount = (hasUp ? 1 : 0) + (hasDown ? 1 : 0);
                    const totalRows = 1 + activeExtraCount;

                    return (
                      <g key={`shelf-hole-${sIdx}`}>
                        {/* Línea de eje horizontal de apoyo base */}
                        <line 
                          x1={xFrontHole - 12} 
                          y1={yHole} 
                          x2={xRearHole + 12} 
                          y2={yHole} 
                          stroke="#0284c7" 
                          strokeWidth={strokeThin * 0.75} 
                          strokeDasharray="4,2" 
                        />

                        {/* Guías verticales de regulación ±64mm en ambos ejes */}
                        {(hasUp || hasDown) && (
                          <>
                            <line
                              x1={xFrontHole}
                              y1={hasUp ? yUp : yHole}
                              x2={xFrontHole}
                              y2={hasDown ? yDown : yHole}
                              stroke="#38bdf8"
                              strokeWidth={strokeThin * 0.65}
                              strokeDasharray="3,3"
                            />
                            <line
                              x1={xRearHole}
                              y1={hasUp ? yUp : yHole}
                              x2={xRearHole}
                              y2={hasDown ? yDown : yHole}
                              stroke="#38bdf8"
                              strokeWidth={strokeThin * 0.65}
                              strokeDasharray="3,3"
                            />
                          </>
                        )}

                        {/* Perforación Frontal Base Ø5 (Soporte activo) */}
                        <circle 
                          cx={xFrontHole} 
                          cy={yHole} 
                          r={holeR} 
                          fill="#0284c7" 
                          stroke="#0369a1" 
                          strokeWidth={strokeThin} 
                        />
                        <line x1={xFrontHole - 5} y1={yHole} x2={xFrontHole + 5} y2={yHole} stroke="#ffffff" strokeWidth={strokeThin} />
                        <line x1={xFrontHole} y1={yHole - 5} x2={xFrontHole} y2={yHole + 5} stroke="#ffffff" strokeWidth={strokeThin} />

                        {/* Perforación Trasera Base Ø5 (Soporte activo) */}
                        <circle 
                          cx={xRearHole} 
                          cy={yHole} 
                          r={holeR} 
                          fill="#0284c7" 
                          stroke="#0369a1" 
                          strokeWidth={strokeThin} 
                        />
                        <line x1={xRearHole - 5} y1={yHole} x2={xRearHole + 5} y2={yHole} stroke="#ffffff" strokeWidth={strokeThin} />
                        <line x1={xRearHole} y1={yHole - 5} x2={xRearHole} y2={yHole + 5} stroke="#ffffff" strokeWidth={strokeThin} />

                        {/* Perforaciones extra +64mm arriba y -64mm abajo */}
                        {[
                          ...(hasUp ? [{ yPos: yUp, tag: 'up64' }] : []),
                          ...(hasDown ? [{ yPos: yDown, tag: 'down64' }] : []),
                        ].map(({ yPos, tag }) => (
                          <g key={`shelf-extra-${sIdx}-${tag}`}>
                            <circle
                              cx={xFrontHole}
                              cy={yPos}
                              r={holeR * 0.85}
                              fill="#e0f2fe"
                              stroke="#0284c7"
                              strokeWidth={strokeThin}
                            />
                            <circle
                              cx={xRearHole}
                              cy={yPos}
                              r={holeR * 0.85}
                              fill="#e0f2fe"
                              stroke="#0284c7"
                              strokeWidth={strokeThin}
                            />
                          </g>
                        ))}

                        {/* Etiqueta Técnica de Mecanizado */}
                        <text 
                          x={(xFrontHole + xRearHole) / 2} 
                          y={yHole - 6} 
                          fontSize={Math.round(fSizeSm * 0.72)} 
                          fill="#0284c7" 
                          stroke="#ffffff" 
                          strokeWidth={haloWidth} 
                          paintOrder="stroke fill" 
                          strokeLinejoin="round" 
                          textAnchor="middle" 
                          fontWeight="900" 
                          fontFamily="monospace" 
                          textRendering="geometricPrecision"
                        >
                          {isCabinetWithSplitDoors(cab) 
                            ? (pinElevMm <= 700 ? `${totalRows}x2 Ø5 SOP. REPISA INF (H=${pinElevMm} ±64)` : `${totalRows}x2 Ø5 SOP. REPISA SUP (H=${pinElevMm} ±64)`)
                            : `${totalRows}x2 Ø5 SOPORTE REPISA (H=${pinElevMm} ±64)`}
                        </text>
                      </g>
                    );
                  })}
                </g>
              );
            })()}
          </g>
        )}

        {/* Perforaciones en Piso / Techo / Barra de Amarre / Divisor Fijo (Repisas regulables van sobre soportes Ø5mm, sin Minifix) */}
        {(isPiso || isTecho || isBarraAmarre || isDivisorFijo) && (
          <g key="machining-horizontal">
            {isMinifix ? (() => {
              const mfBoxR = Math.min(16, Math.max(7, Math.round(vMax * 0.015)));
              const mfCoreR = Math.min(6, Math.max(2.8, Math.round(vMax * 0.0065)));
              const dowelDotR = Math.min(9.5, Math.max(4, Math.round(vMax * 0.0095)));
              const dowelTickLen = Math.min(18, boxOffsetB * 0.75);
              const railOrder = isBackRail ? 'minifix_outer' : 'dowel_outer';
              const endLayout = computeEdgeMinifixLayout(pw, railOrder);
              const mappedPts = endLayout.points
                .map(pt => ({ ...pt, xSvg: isFrontTopRail ? (pw - pt.positionMm) : pt.positionMm }))
                .sort((a, b) => a.xSvg - b.xSvg);
              const firstX = mappedPts[0]?.xSvg ?? 34;
              const secondX = mappedPts[1]?.xSvg;
              const lastX = mappedPts[mappedPts.length - 1]?.xSvg;
              const firstMinifixX = mappedPts.find(pt => pt.kind === 'minifix')?.xSvg ?? firstX;

              const showMelamineBackMirror = isMelamineBackCab && (isPiso || isTecho) && !isBarraAmarre && !isRepisa && !isDivisorFijo;
              const backAxisFromBack = computeMelamineBackBoltAxisXMm(partThickMm, resolvedBackThickMm);
              const xBackSvg = pw - backAxisFromBack;
              const backHorizLayout = showMelamineBackMirror ? computeEdgeMinifixLayout(pl, 'dowel_outer') : null;

              return (
                <>
                  {/* Cajas excéntricas Häfele Ø15 a B=24mm + pasos canto Ø8 + tarugos Ø8 */}
                  {[
                    { edgeY: 0, boxY: boxOffsetB, tag: 'top' },
                    { edgeY: pl, boxY: pl - boxOffsetB, tag: 'bot' },
                  ].map(({ edgeY, boxY, tag }) => (
                    <g key={tag}>
                      {mappedPts.map((pt, idx) =>
                        pt.kind === 'minifix' ? (
                          <g key={`${tag}-mf-${idx}`}>
                            <line x1={pt.xSvg} y1={edgeY} x2={pt.xSvg} y2={boxY} stroke={COLOR_MINIFIX} strokeWidth={strokeThin} />
                            <circle cx={pt.xSvg} cy={boxY} r={mfBoxR} fill="none" stroke={COLOR_MINIFIX} strokeWidth={strokeMed} strokeDasharray="3,2" />
                            <circle cx={pt.xSvg} cy={boxY} r={mfCoreR} fill={COLOR_MINIFIX} />
                          </g>
                        ) : (
                          <g key={`${tag}-dw-${idx}`}>
                            <line
                              x1={pt.xSvg}
                              y1={edgeY}
                              x2={pt.xSvg}
                              y2={edgeY === 0 ? dowelTickLen : pl - dowelTickLen}
                              stroke={COLOR_TARUGO}
                              strokeWidth={strokeThin}
                            />
                            <circle
                              cx={pt.xSvg}
                              cy={edgeY === 0 ? dowelDotR * 1.1 : pl - dowelDotR * 1.1}
                              r={dowelDotR}
                              fill={COLOR_TARUGO}
                              stroke="#991b1b"
                              strokeWidth={strokeThin}
                            />
                          </g>
                        )
                      )}
                    </g>
                  ))}

                  {/* Perforaciones espejo en cara interior de Piso/Techo para Trasera Melamina 15/18mm */}
                  {showMelamineBackMirror && backHorizLayout && xBackSvg > 4 && xBackSvg < pw - 4 && (
                    <g key="horiz-back-melamine-mirror">
                      <line x1={xBackSvg} y1={0} x2={xBackSvg} y2={pl} stroke={COLOR_DETALLE} strokeWidth={strokeThin} strokeDasharray="4,3" />
                      {backHorizLayout.points.map((pt, bIdx) => (
                        <circle
                          key={`horiz-back-${bIdx}`}
                          cx={xBackSvg}
                          cy={pt.positionMm}
                          r={pt.kind === 'minifix' ? Math.min(12, Math.max(5, Math.round(vMax * 0.012))) : dowelDotR}
                          fill={pt.kind === 'minifix' ? COLOR_MINIFIX : COLOR_TARUGO}
                          stroke={pt.kind === 'minifix' ? '#065f46' : '#991b1b'}
                          strokeWidth={strokeThin}
                        />
                      ))}
                      {/* Cota inferior derecha: eje de trasera desde canto posterior */}
                      <line x1={xBackSvg} y1={pl + 24} x2={pw} y2={pl + 24} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
                      <line x1={xBackSvg} y1={pl + 3} x2={xBackSvg} y2={pl + 30} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
                      <line x1={pw} y1={pl + 3} x2={pw} y2={pl + 30} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
                      <text x={(xBackSvg + pw) / 2} y={pl + 20} fontSize={fSizeSm} fill={COLOR_DETALLE} stroke="#ffffff" strokeWidth={haloWidth} paintOrder="stroke fill" strokeLinejoin="round" textAnchor="middle" fontWeight="900" fontFamily="monospace" textRendering="geometricPrecision">{backAxisFromBack}</text>
                    </g>
                  )}

                  {/* Cotas superiores Häfele */}
                  <line x1={0} y1={-padT * 0.36} x2={firstX} y2={-padT * 0.36} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
                  <line x1={0} y1={-padT * 0.48} x2={0} y2={0} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
                  <line x1={firstX} y1={-padT * 0.48} x2={firstX} y2={boxOffsetB} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
                  <text x={firstX / 2} y={-padT * 0.36 - 6} fontSize={fSizeSm} fill={COLOR_DETALLE} stroke="#ffffff" strokeWidth={haloWidth} paintOrder="stroke fill" strokeLinejoin="round" textAnchor="middle" fontWeight="900" fontFamily="monospace" textRendering="geometricPrecision">{Math.round(firstX)}</text>

                  {secondX !== undefined && (
                    <>
                      <line x1={firstX} y1={-padT * 0.72} x2={secondX} y2={-padT * 0.72} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
                      <line x1={firstX} y1={-padT * 0.84} x2={firstX} y2={-padT * 0.36} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
                      <line x1={secondX} y1={-padT * 0.84} x2={secondX} y2={boxOffsetB} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
                      <text x={(firstX + secondX) / 2} y={-padT * 0.72 - 6} fontSize={fSizeSm} fill={COLOR_DETALLE} stroke="#ffffff" strokeWidth={haloWidth} paintOrder="stroke fill" strokeLinejoin="round" textAnchor="middle" fontWeight="900" fontFamily="monospace" textRendering="geometricPrecision">{Math.round(secondX - firstX)}</text>
                    </>
                  )}

                  {!isNarrowPiece && lastX !== undefined && lastX !== secondX && (
                    <>
                      <line x1={lastX} y1={-padT * 0.36} x2={pw} y2={-padT * 0.36} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
                      <line x1={lastX} y1={-padT * 0.48} x2={lastX} y2={boxOffsetB} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
                      <line x1={pw} y1={-padT * 0.48} x2={pw} y2={0} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
                      <text x={(lastX + pw) / 2} y={-padT * 0.36 - 6} fontSize={fSizeSm} fill={COLOR_DETALLE} stroke="#ffffff" strokeWidth={haloWidth} paintOrder="stroke fill" strokeLinejoin="round" textAnchor="middle" fontWeight="900" fontFamily="monospace" textRendering="geometricPrecision">{Math.round(pw - lastX)}</text>
                    </>
                  )}

                  {/* Cota vertical B=24mm a centro de caja Minifix Ø15 */}
                  <line x1={-padL * 0.38} y1={0} x2={-padL * 0.38} y2={boxOffsetB} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
                  <line x1={-padL * 0.50} y1={0} x2={0} y2={0} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
                  <line x1={-padL * 0.50} y1={boxOffsetB} x2={firstMinifixX} y2={boxOffsetB} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
                  <text x={-padL * 0.62} y={boxOffsetB / 2 + fSizeSm * 0.35} fontSize={fSizeSm} fill={COLOR_DETALLE} stroke="#ffffff" strokeWidth={haloWidth} paintOrder="stroke fill" strokeLinejoin="round" textAnchor="middle" fontWeight="900" fontFamily="monospace" textRendering="geometricPrecision">{boxOffsetB}</text>
                  <text x={isNarrowPiece ? pw - 4 : Math.min(pw - 24, firstMinifixX + mfBoxR + 6)} y={boxOffsetB + fSizeSm * 0.35} fontSize={Math.round(fSizeSm * 0.82)} fill={COLOR_MINIFIX} stroke="#ffffff" strokeWidth={haloWidth} paintOrder="stroke fill" strokeLinejoin="round" fontWeight="900" fontFamily="monospace" textAnchor={isNarrowPiece ? "end" : "start"} textRendering="geometricPrecision">Ø15</text>
                </>
              );
            })() : isNarrowPiece ? (
              <>
                {/* Spax en barra estrecha: 1 solo tornillo centrado a pw/2 */}
                {[halfThickness, pl - halfThickness].map((yPos, i) => (
                  <g key={i}>
                    <circle cx={pw / 2} cy={yPos} r={Math.max(4.5, Math.round(vMax * 0.012))} fill={COLOR_SPAX} stroke="#1e40af" strokeWidth={strokeThin} />
                    <line x1={pw / 2 - 5} y1={yPos} x2={pw / 2 + 5} y2={yPos} stroke="#ffffff" strokeWidth={strokeThin} />
                    <line x1={pw / 2} y1={yPos - 5} x2={pw / 2} y2={yPos + 5} stroke="#ffffff" strokeWidth={strokeThin} />
                  </g>
                ))}
                <line x1={0} y1={-padT * 0.38} x2={pw / 2} y2={-padT * 0.38} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
                <line x1={0} y1={-padT * 0.50} x2={0} y2={0} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
                <line x1={pw / 2} y1={-padT * 0.50} x2={pw / 2} y2={halfThickness} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
                <text x={pw / 4} y={-padT * 0.38 - 6} fontSize={fSizeSm} fill={COLOR_DETALLE} stroke="#ffffff" strokeWidth={haloWidth} paintOrder="stroke fill" strokeLinejoin="round" textAnchor="middle" fontWeight="900" fontFamily="monospace" textRendering="geometricPrecision">{Math.round(pw / 2)}</text>
              </>
            ) : (
              <>
                {[halfThickness, pl - halfThickness].map((yPos, i) => (
                  <g key={i}>
                    <circle cx={50} cy={yPos} r={Math.max(4.5, Math.round(vMax * 0.012))} fill={COLOR_SPAX} stroke="#1e40af" strokeWidth={strokeThin} />
                    <circle cx={pw - 50} cy={yPos} r={Math.max(4.5, Math.round(vMax * 0.012))} fill={COLOR_SPAX} stroke="#1e40af" strokeWidth={strokeThin} />
                  </g>
                ))}
                <line x1={0} y1={-padT * 0.38} x2={50} y2={-padT * 0.38} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
                <line x1={0} y1={-padT * 0.50} x2={0} y2={0} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
                <line x1={50} y1={-padT * 0.50} x2={50} y2={halfThickness} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
                <text x={25} y={-padT * 0.38 - 6} fontSize={fSizeSm} fill={COLOR_DETALLE} stroke="#ffffff" strokeWidth={haloWidth} paintOrder="stroke fill" strokeLinejoin="round" textAnchor="middle" fontWeight="900" fontFamily="monospace" textRendering="geometricPrecision">50</text>

                <line x1={pw - 50} y1={-padT * 0.38} x2={pw} y2={-padT * 0.38} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
                <line x1={pw - 50} y1={-padT * 0.50} x2={pw - 50} y2={halfThickness} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
                <line x1={pw} y1={-padT * 0.50} x2={pw} y2={0} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
                <text x={pw - 25} y={-padT * 0.38 - 6} fontSize={fSizeSm} fill={COLOR_DETALLE} stroke="#ffffff" strokeWidth={haloWidth} paintOrder="stroke fill" strokeLinejoin="round" textAnchor="middle" fontWeight="900" fontFamily="monospace" textRendering="geometricPrecision">50</text>
              </>
            )}
          </g>
        )}

        {/* Perforaciones Häfele Minifix + Tarugos en Fondo Trasera de Melamina 15/18mm */}
        {isMelamineFondoTrasera && isMinifix && (() => {
          const mfBoxR = Math.min(16, Math.max(7, Math.round(vMax * 0.014)));
          const mfCoreR = Math.min(6, Math.max(2.8, Math.round(vMax * 0.006)));
          const dowelDotR = Math.min(9.5, Math.max(4, Math.round(vMax * 0.009)));
          const dowelTickLen = Math.min(18, boxOffsetB * 0.75);

          const vertLayout = computeEdgeMinifixLayout(pw, 'minifix_outer');
          const horizLayout = computeEdgeMinifixLayout(pl, 'dowel_outer');
          const firstVertX = vertLayout.points[0]?.positionMm ?? 64;
          const secondVertX = vertLayout.points[1]?.positionMm;
          const lastVertX = vertLayout.points[vertLayout.points.length - 1]?.positionMm;

          const horizEdges: Array<{ edgeX: number; boxX: number; tag: string }> = [
            { edgeX: 0, boxX: boxOffsetB, tag: 'piso' },
            ...(hasFullTop ? [{ edgeX: pw, boxX: pw - boxOffsetB, tag: 'techo' }] : []),
          ];

          return (
            <g key="machining-fondo-trasera-melamina">
              {/* Bordes laterales de la trasera (y=0 Lateral Izq, y=pl Lateral Der) */}
              {[
                { edgeY: 0, boxY: boxOffsetB, tag: 'lat-izq' },
                { edgeY: pl, boxY: pl - boxOffsetB, tag: 'lat-der' },
              ].map(({ edgeY, boxY, tag }) => (
                <g key={tag}>
                  {vertLayout.points.map((pt, idx) =>
                    pt.kind === 'minifix' ? (
                      <g key={`${tag}-mf-${idx}`}>
                        <line x1={pt.positionMm} y1={edgeY} x2={pt.positionMm} y2={boxY} stroke={COLOR_MINIFIX} strokeWidth={strokeThin} />
                        <circle cx={pt.positionMm} cy={boxY} r={mfBoxR} fill="none" stroke={COLOR_MINIFIX} strokeWidth={strokeMed} strokeDasharray="3,2" />
                        <circle cx={pt.positionMm} cy={boxY} r={mfCoreR} fill={COLOR_MINIFIX} />
                      </g>
                    ) : (
                      <g key={`${tag}-dw-${idx}`}>
                        <line
                          x1={pt.positionMm}
                          y1={edgeY}
                          x2={pt.positionMm}
                          y2={edgeY === 0 ? dowelTickLen : pl - dowelTickLen}
                          stroke={COLOR_TARUGO}
                          strokeWidth={strokeThin}
                        />
                        <circle
                          cx={pt.positionMm}
                          cy={edgeY === 0 ? dowelDotR * 1.1 : pl - dowelDotR * 1.1}
                          r={dowelDotR}
                          fill={COLOR_TARUGO}
                          stroke="#991b1b"
                          strokeWidth={strokeThin}
                        />
                      </g>
                    )
                  )}
                </g>
              ))}

              {/* Bordes horizontales de la trasera (x=0 Piso, y x=pw Techo si tiene techo completo) */}
              {horizEdges.map(({ edgeX, boxX, tag }) => (
                <g key={tag}>
                  {horizLayout.points.map((pt, idx) =>
                    pt.kind === 'minifix' ? (
                      <g key={`${tag}-mf-${idx}`}>
                        <line x1={edgeX} y1={pt.positionMm} x2={boxX} y2={pt.positionMm} stroke={COLOR_MINIFIX} strokeWidth={strokeThin} />
                        <circle cx={boxX} cy={pt.positionMm} r={mfBoxR} fill="none" stroke={COLOR_MINIFIX} strokeWidth={strokeMed} strokeDasharray="3,2" />
                        <circle cx={boxX} cy={pt.positionMm} r={mfCoreR} fill={COLOR_MINIFIX} />
                      </g>
                    ) : (
                      <g key={`${tag}-dw-${idx}`}>
                        <line
                          x1={edgeX}
                          y1={pt.positionMm}
                          x2={edgeX === 0 ? dowelTickLen : pw - dowelTickLen}
                          y2={pt.positionMm}
                          stroke={COLOR_TARUGO}
                          strokeWidth={strokeThin}
                        />
                        <circle
                          cx={edgeX === 0 ? dowelDotR * 1.1 : pw - dowelDotR * 1.1}
                          cy={pt.positionMm}
                          r={dowelDotR}
                          fill={COLOR_TARUGO}
                          stroke="#991b1b"
                          strokeWidth={strokeThin}
                        />
                      </g>
                    )
                  )}
                </g>
              ))}

              {/* Cotas superiores: distancia desde borde al primer Minifix y paso 32mm al tarugo */}
              <line x1={0} y1={-padT * 0.36} x2={firstVertX} y2={-padT * 0.36} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
              <line x1={0} y1={-padT * 0.48} x2={0} y2={0} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
              <line x1={firstVertX} y1={-padT * 0.48} x2={firstVertX} y2={boxOffsetB} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
              <text x={firstVertX / 2} y={-padT * 0.36 - 6} fontSize={fSizeSm} fill={COLOR_DETALLE} stroke="#ffffff" strokeWidth={haloWidth} paintOrder="stroke fill" strokeLinejoin="round" textAnchor="middle" fontWeight="900" fontFamily="monospace" textRendering="geometricPrecision">{Math.round(firstVertX)}</text>

              {secondVertX !== undefined && (
                <>
                  <line x1={firstVertX} y1={-padT * 0.72} x2={secondVertX} y2={-padT * 0.72} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
                  <line x1={firstVertX} y1={-padT * 0.84} x2={firstVertX} y2={-padT * 0.36} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
                  <line x1={secondVertX} y1={-padT * 0.84} x2={secondVertX} y2={boxOffsetB} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
                  <text x={(firstVertX + secondVertX) / 2} y={-padT * 0.72 - 6} fontSize={fSizeSm} fill={COLOR_DETALLE} stroke="#ffffff" strokeWidth={haloWidth} paintOrder="stroke fill" strokeLinejoin="round" textAnchor="middle" fontWeight="900" fontFamily="monospace" textRendering="geometricPrecision">{Math.round(secondVertX - firstVertX)}</text>
                </>
              )}

              {lastVertX !== undefined && lastVertX !== secondVertX && (
                <>
                  <line x1={lastVertX} y1={-padT * 0.36} x2={pw} y2={-padT * 0.36} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
                  <line x1={lastVertX} y1={-padT * 0.48} x2={lastVertX} y2={boxOffsetB} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
                  <line x1={pw} y1={-padT * 0.48} x2={pw} y2={0} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
                  <text x={(lastVertX + pw) / 2} y={-padT * 0.36 - 6} fontSize={fSizeSm} fill={COLOR_DETALLE} stroke="#ffffff" strokeWidth={haloWidth} paintOrder="stroke fill" strokeLinejoin="round" textAnchor="middle" fontWeight="900" fontFamily="monospace" textRendering="geometricPrecision">{Math.round(pw - lastVertX)}</text>
                </>
              )}

              {/* Cota izquierda vertical B=24mm (cajas en cantos laterales) */}
              <line x1={-padL * 0.38} y1={0} x2={-padL * 0.38} y2={boxOffsetB} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
              <line x1={-padL * 0.50} y1={0} x2={0} y2={0} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
              <line x1={-padL * 0.50} y1={boxOffsetB} x2={firstVertX} y2={boxOffsetB} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
              <text x={-padL * 0.62} y={boxOffsetB / 2 + fSizeSm * 0.35} fontSize={fSizeSm} fill={COLOR_DETALLE} stroke="#ffffff" strokeWidth={haloWidth} paintOrder="stroke fill" strokeLinejoin="round" textAnchor="middle" fontWeight="900" fontFamily="monospace" textRendering="geometricPrecision">{boxOffsetB}</text>

              {/* Cota inferior izquierda B=24mm (cajas en canto Piso) */}
              <line x1={0} y1={pl + 24} x2={boxOffsetB} y2={pl + 24} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
              <line x1={0} y1={pl + 3} x2={0} y2={pl + 30} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
              <line x1={boxOffsetB} y1={pl + 3} x2={boxOffsetB} y2={pl + 30} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
              <text x={boxOffsetB / 2} y={pl + 20} fontSize={fSizeSm} fill={COLOR_DETALLE} stroke="#ffffff" strokeWidth={haloWidth} paintOrder="stroke fill" strokeLinejoin="round" textAnchor="middle" fontWeight="900" fontFamily="monospace" textRendering="geometricPrecision">{boxOffsetB}</text>

              <text x={Math.min(pw - 30, firstVertX + mfBoxR + 8)} y={boxOffsetB + fSizeSm * 0.35} fontSize={Math.round(fSizeSm * 0.82)} fill={COLOR_MINIFIX} stroke="#ffffff" strokeWidth={haloWidth} paintOrder="stroke fill" strokeLinejoin="round" fontWeight="900" fontFamily="monospace" textRendering="geometricPrecision">Ø15</text>
            </g>
          );
        })()}

        {/* Cazoletas de Bisagra en Puertas (coordenadas sincronizadas con CNC DXF y cab.hingeSide) */}
        {isPuerta && (() => {
          const isRightHinge = (cab?.doorHingeSides?.['door-0'] || cab?.hingeSide) === 'right';
          const doorHingeX = isRightHinge ? (pw - 21.5) : 21.5;
          const hingeEdgeX = isRightHinge ? pw : 0;
          const doorHingeOffset = blindCornerDrillingSpec?.cncBlindCornerDrilling?.doorHingeOffsetMm ?? 100;
          const hingeYs: number[] = [doorHingeOffset, pl - doorHingeOffset];
          if (pl >= 950) hingeYs.push(Math.round(pl / 2));
          if (pl >= 1600) hingeYs.push(Math.round(pl * 0.25), Math.round(pl * 0.75));
          return (
          <g key="machining-door">
            {hingeYs.map((hy, idx) => (
              <g key={idx}>
                <circle cx={doorHingeX} cy={hy} r={Math.max(16, Math.round(vMax * 0.040))} fill="none" stroke="#ea580c" strokeWidth={strokeMed} strokeDasharray="3,2" />
                <circle cx={doorHingeX} cy={hy} r={Math.max(3.5, Math.round(vMax * 0.010))} fill="#ea580c" />
                <line x1={doorHingeX - 10} y1={hy} x2={doorHingeX + 10} y2={hy} stroke="#ea580c" strokeWidth={strokeThin} />
                <line x1={doorHingeX} y1={hy - 10} x2={doorHingeX} y2={hy + 10} stroke="#ea580c" strokeWidth={strokeThin} />
                <text x={isRightHinge ? (pw - 52) : 48} y={hy + fSizeSm * 0.35} fontSize={fSizeSm} fill="#ea580c" stroke="#ffffff" strokeWidth={haloWidth} paintOrder="stroke fill" strokeLinejoin="round" textAnchor={isRightHinge ? 'end' : 'start'} fontWeight="900" fontFamily="monospace" textRendering="geometricPrecision">Ø35</text>
              </g>
            ))}
            {/* Cota horizontal eje a 21.5mm */}
            <line x1={hingeEdgeX} y1={doorHingeOffset - 32} x2={doorHingeX} y2={doorHingeOffset - 32} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
            <line x1={hingeEdgeX} y1={doorHingeOffset - 40} x2={hingeEdgeX} y2={doorHingeOffset} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
            <line x1={doorHingeX} y1={doorHingeOffset - 40} x2={doorHingeX} y2={doorHingeOffset} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
            <text x={(hingeEdgeX + doorHingeX) / 2} y={doorHingeOffset - 35} fontSize={fSizeSm} fill={COLOR_DETALLE} stroke="#ffffff" strokeWidth={haloWidth} paintOrder="stroke fill" strokeLinejoin="round" textAnchor="middle" fontWeight="900" fontFamily="monospace" textRendering="geometricPrecision">21.5</text>

            {/* Cotas verticales eje desde extremos (80mm con Riñón Starax / 100mm estándar) */}
            <line x1={-padL * 0.40} y1={0} x2={-padL * 0.40} y2={doorHingeOffset} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
            <line x1={-padL * 0.52} y1={0} x2={0} y2={0} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
            <line x1={-padL * 0.52} y1={doorHingeOffset} x2={doorHingeX} y2={doorHingeOffset} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
            <text x={-padL * 0.65} y={doorHingeOffset / 2} fontSize={fSizeSm} fill={COLOR_DETALLE} stroke="#ffffff" strokeWidth={haloWidth} paintOrder="stroke fill" strokeLinejoin="round" textAnchor="middle" fontWeight="900" fontFamily="monospace" textRendering="geometricPrecision" transform={`rotate(-90 -${padL * 0.65} ${doorHingeOffset / 2})`}>{doorHingeOffset}</text>

            <line x1={-padL * 0.40} y1={pl - doorHingeOffset} x2={-padL * 0.40} y2={pl} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
            <line x1={-padL * 0.52} y1={pl - doorHingeOffset} x2={doorHingeX} y2={pl - doorHingeOffset} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
            <line x1={-padL * 0.52} y1={pl} x2={0} y2={pl} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
            <text x={-padL * 0.65} y={pl - doorHingeOffset / 2} fontSize={fSizeSm} fill={COLOR_DETALLE} stroke="#ffffff" strokeWidth={haloWidth} paintOrder="stroke fill" strokeLinejoin="round" textAnchor="middle" fontWeight="900" fontFamily="monospace" textRendering="geometricPrecision" transform={`rotate(-90 -${padL * 0.65} ${pl - doorHingeOffset / 2})`}>{doorHingeOffset}</text>

            {/* Perforaciones de Tirador en Puerta (lado opuesto a bisagras - Cotas limpias sin colisión) */}
            {(() => {
              const hConf = cab?.handleConfig || kState.handleConfig;
              const isGola = kState.golaSystem !== 'none';
              if (isGola || !hConf || hConf.model === 'none') return null;

              const isSingleHole = hConf.model === 'balin' || hConf.model === 'berlin';
              const isRearPestana = hConf.model === 'ce' || hConf.model === 'oslo';
              const handleX = isRightHinge ? 45 : (pw - 45);
              const handleCenterY = 70;

              if (isRearPestana) {
                return (
                  <g key="door-handle-pestana">
                    <line x1={pw - 120} y1={6} x2={pw} y2={6} stroke="#2563eb" strokeWidth={strokeMed} strokeDasharray="4,2" />
                    <text x={pw - 60} y={24} fontSize={Math.round(fSizeSm * 0.8)} fill="#2563eb" stroke="#ffffff" strokeWidth={haloWidth} paintOrder="stroke fill" textAnchor="middle" fontWeight="bold">Tirador Pestaña Trasero</text>
                  </g>
                );
              }

              if (isSingleHole) {
                return (
                  <g key="door-handle-single">
                    <circle cx={handleX} cy={handleCenterY} r={Math.max(4.5, Math.round(vMax * 0.012))} fill="#2563eb" stroke="#1d4ed8" strokeWidth={strokeThin} />
                    <line x1={handleX - 8} y1={handleCenterY} x2={handleX + 8} y2={handleCenterY} stroke="#1d4ed8" strokeWidth={strokeThin} />
                    <line x1={handleX} y1={handleCenterY - 8} x2={handleX} y2={handleCenterY + 8} stroke="#1d4ed8" strokeWidth={strokeThin} />
                    {/* Cota horizontal 45mm hacia el canto */}
                    <line x1={handleX} y1={handleCenterY - 18} x2={pw} y2={handleCenterY - 18} stroke="#2563eb" strokeWidth={strokeThin} />
                    <line x1={handleX} y1={handleCenterY - 24} x2={handleX} y2={handleCenterY - 12} stroke="#2563eb" strokeWidth={strokeThin} />
                    <line x1={pw} y1={handleCenterY - 24} x2={pw} y2={handleCenterY - 12} stroke="#2563eb" strokeWidth={strokeThin} />
                    <text x={handleX + 22.5} y={handleCenterY - 22} fontSize={Math.round(fSizeSm * 0.85)} fill="#2563eb" stroke="#ffffff" strokeWidth={haloWidth} paintOrder="stroke fill" textAnchor="middle" fontWeight="bold">45</text>
                    {/* Cota vertical 70mm interior (sin invadir el exterior derecho) */}
                    <line x1={handleX - 25} y1={0} x2={handleX - 25} y2={handleCenterY} stroke="#2563eb" strokeWidth={strokeThin} />
                    <line x1={handleX - 30} y1={0} x2={pw} y2={0} stroke="#2563eb" strokeWidth={strokeThin} />
                    <line x1={handleX - 30} y1={handleCenterY} x2={handleX} y2={handleCenterY} stroke="#2563eb" strokeWidth={strokeThin} />
                    <text x={handleX - 32} y={38} fontSize={Math.round(fSizeSm * 0.85)} fill="#2563eb" stroke="#ffffff" strokeWidth={haloWidth} paintOrder="stroke fill" textAnchor="end" fontWeight="bold">70</text>
                    {/* Etiqueta hacia el interior */}
                    <text x={handleX - 10} y={handleCenterY + 20} fontSize={Math.round(fSizeSm * 0.8)} fill="#2563eb" stroke="#ffffff" strokeWidth={haloWidth} paintOrder="stroke fill" textAnchor="end" fontWeight="bold">Ø4.5 Pomo</text>
                  </g>
                );
              }

              const hLen = hConf.lengthMm || 128;
              const y1 = handleCenterY;
              const y2 = handleCenterY + hLen;
              const cotaX = handleX - 25;
              const cotaY70X = handleX - 48;

              return (
                <g key="door-handle-double">
                  {/* Taladros Pasantes Ø4.5 */}
                  <circle cx={handleX} cy={y1} r={Math.max(4.5, Math.round(vMax * 0.012))} fill="#2563eb" stroke="#1d4ed8" strokeWidth={strokeThin} />
                  <circle cx={handleX} cy={y2} r={Math.max(4.5, Math.round(vMax * 0.012))} fill="#2563eb" stroke="#1d4ed8" strokeWidth={strokeThin} />
                  {/* Cruz de centro */}
                  <line x1={handleX - 6} y1={y1} x2={handleX + 6} y2={y1} stroke="#1d4ed8" strokeWidth={strokeThin} />
                  <line x1={handleX} y1={y1 - 6} x2={handleX} y2={y1 + 6} stroke="#1d4ed8" strokeWidth={strokeThin} />
                  <line x1={handleX - 6} y1={y2} x2={handleX + 6} y2={y2} stroke="#1d4ed8" strokeWidth={strokeThin} />
                  <line x1={handleX} y1={y2 - 6} x2={handleX} y2={y2 + 6} stroke="#1d4ed8" strokeWidth={strokeThin} />
                  <line x1={handleX} y1={y1} x2={handleX} y2={y2} stroke="#2563eb" strokeWidth={strokeThin} strokeDasharray="3,2" />

                  {/* Cota entre ejes de tirador hacia el INTERIOR (despejada de bordes y cotas exteriores) */}
                  <line x1={cotaX} y1={y1} x2={cotaX} y2={y2} stroke="#2563eb" strokeWidth={strokeThin} />
                  <line x1={cotaX - 5} y1={y1} x2={handleX} y2={y1} stroke="#2563eb" strokeWidth={strokeThin} />
                  <line x1={cotaX - 5} y1={y2} x2={handleX} y2={y2} stroke="#2563eb" strokeWidth={strokeThin} />
                  <text x={cotaX - 7} y={(y1 + y2) / 2 + 4} fontSize={Math.round(fSizeSm * 0.9)} fill="#2563eb" stroke="#ffffff" strokeWidth={haloWidth} paintOrder="stroke fill" textAnchor="end" fontWeight="900" fontFamily="monospace">{hLen}</text>

                  {/* Cota horizontal 45mm superior */}
                  <line x1={handleX} y1={y1 - 18} x2={pw} y2={y1 - 18} stroke="#2563eb" strokeWidth={strokeThin} />
                  <line x1={handleX} y1={y1 - 24} x2={handleX} y2={y1 - 12} stroke="#2563eb" strokeWidth={strokeThin} />
                  <line x1={pw} y1={y1 - 24} x2={pw} y2={y1 - 12} stroke="#2563eb" strokeWidth={strokeThin} />
                  <text x={handleX + 22.5} y={y1 - 22} fontSize={Math.round(fSizeSm * 0.85)} fill="#2563eb" stroke="#ffffff" strokeWidth={haloWidth} paintOrder="stroke fill" textAnchor="middle" fontWeight="bold">45</text>

                  {/* Cota vertical 70mm al canto superior (interna) */}
                  <line x1={cotaY70X} y1={0} x2={cotaY70X} y2={y1} stroke="#2563eb" strokeWidth={strokeThin} />
                  <line x1={cotaY70X - 5} y1={0} x2={pw} y2={0} stroke="#2563eb" strokeWidth={strokeThin} />
                  <line x1={cotaY70X - 5} y1={y1} x2={cotaX} y2={y1} stroke="#2563eb" strokeWidth={strokeThin} />
                  <text x={cotaY70X - 7} y={38} fontSize={Math.round(fSizeSm * 0.85)} fill="#2563eb" stroke="#ffffff" strokeWidth={haloWidth} paintOrder="stroke fill" textAnchor="end" fontWeight="bold">70</text>

                  {/* Etiqueta técnica orientada al interior para evitar desborde */}
                  <text x={handleX - 10} y={y2 + 22} fontSize={Math.round(fSizeSm * 0.8)} fill="#2563eb" stroke="#ffffff" strokeWidth={haloWidth} paintOrder="stroke fill" textAnchor="end" fontWeight="bold">2x Ø4.5 Tirador</text>
                </g>
              );
            })()}
          </g>
          );
        })()}

        {/* Panel Ciego de Esquinero: Perforaciones CNC Riel B (Riñón Extraíble Starax) */}
        {isPanelCiego && blindCornerDrillingSpec?.cncBlindCornerDrilling && (() => {
          const cfg = blindCornerDrillingSpec.cncBlindCornerDrilling;
          const railBPoints = computeBlindCornerRailBDrillsMm(blindCornerDrillingSpec, pw, pl);
          if (railBPoints.length === 0) return null;
          const railX = railBPoints[0].x;
          const svgYs = railBPoints.map((pt) => pl - pt.y);
          const minSvgY = Math.min(...svgYs);
          const maxSvgY = Math.max(...svgYs);
          const isFromRightEdge = cfg.direction === 'left';
          const dimStartX = isFromRightEdge ? railX : 0;
          const dimEndX = isFromRightEdge ? pw : railX;
          const dimY = Math.max(42, minSvgY - 40);
          return (
            <g key="machining-panel-ciego-railb">
              <line
                x1={railX}
                y1={minSvgY - 12}
                x2={railX}
                y2={maxSvgY + 12}
                stroke={COLOR_DETALLE}
                strokeWidth={strokeThin}
                strokeDasharray="6,4"
              />
              {railBPoints.map((pt, idx) => {
                const sy = pl - pt.y;
                return (
                  <circle
                    key={`railb-${idx}`}
                    cx={pt.x}
                    cy={sy}
                    r={Math.max(5.5, Math.round(vMax * 0.011))}
                    fill={COLOR_SPAX}
                    stroke="#ffffff"
                    strokeWidth={strokeThin * 0.8}
                  />
                );
              })}
              {/* Cota horizontal B desde borde de abertura */}
              <line x1={dimStartX} y1={dimY} x2={dimEndX} y2={dimY} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
              <line x1={dimStartX} y1={dimY - 8} x2={dimStartX} y2={minSvgY} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
              <line x1={dimEndX} y1={dimY - 8} x2={dimEndX} y2={minSvgY} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
              <text
                x={(dimStartX + dimEndX) / 2}
                y={dimY - 8}
                fontSize={fSizeSm}
                fill={COLOR_DETALLE}
                stroke="#ffffff"
                strokeWidth={haloWidth}
                paintOrder="stroke fill"
                textAnchor="middle"
                fontWeight="900"
                fontFamily="monospace"
              >
                {cfg.railBOffsetFromOpeningMm}
              </text>
              {/* Rótulo de perforaciones Riel B orientado al interior */}
              <text
                x={isFromRightEdge ? (railX - 24) : (railX + 24)}
                y={(minSvgY + maxSvgY) / 2}
                fontSize={Math.round(fSizeSm * 0.85)}
                fill={COLOR_DETALLE}
                stroke="#ffffff"
                strokeWidth={haloWidth}
                paintOrder="stroke fill"
                textAnchor={isFromRightEdge ? 'end' : 'start'}
                fontWeight="900"
                fontFamily="monospace"
              >
                {railBPoints.length}x Ø{cfg.pilotDiameterMm} Riel B
              </text>
              <text
                x={isFromRightEdge ? (railX - 24) : (railX + 24)}
                y={(minSvgY + maxSvgY) / 2 + fSizeSm}
                fontSize={Math.round(fSizeSm * 0.72)}
                fill="#475569"
                stroke="#ffffff"
                strokeWidth={haloWidth}
                paintOrder="stroke fill"
                textAnchor={isFromRightEdge ? 'end' : 'start'}
                fontWeight="800"
                fontFamily="monospace"
              >
                H=32..544mm
              </text>
            </g>
          );
        })()}

        {/* Frentes de Cajón: Perforaciones de fijación y tirador */}
        {isFrenteCajon && (
          <g key="machining-frente-cajon">
            {/* Ejes de fijación caja cajón a 15mm */}
            <line x1={15} y1={0} x2={15} y2={pl} stroke={COLOR_DETALLE} strokeWidth={strokeThin} strokeDasharray="4,2" />
            <line x1={pw - 15} y1={0} x2={pw - 15} y2={pl} stroke={COLOR_DETALLE} strokeWidth={strokeThin} strokeDasharray="4,2" />
            <circle cx={15} cy={35} r={Math.max(4, Math.round(vMax * 0.012))} fill={COLOR_SPAX} />
            <circle cx={15} cy={pl - 35} r={Math.max(4, Math.round(vMax * 0.012))} fill={COLOR_SPAX} />
            <circle cx={pw - 15} cy={35} r={Math.max(4, Math.round(vMax * 0.012))} fill={COLOR_SPAX} />
            <circle cx={pw - 15} cy={pl - 35} r={Math.max(4, Math.round(vMax * 0.012))} fill={COLOR_SPAX} />

            {/* Cota horizontal 15mm superior izquierda */}
            <line x1={0} y1={-padT * 0.38} x2={15} y2={-padT * 0.38} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
            <line x1={0} y1={-padT * 0.50} x2={0} y2={0} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
            <line x1={15} y1={-padT * 0.50} x2={15} y2={35} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
            <text x={7.5} y={-padT * 0.38 - 6} fontSize={fSizeSm} fill={COLOR_DETALLE} stroke="#ffffff" strokeWidth={haloWidth} paintOrder="stroke fill" strokeLinejoin="round" textAnchor="middle" fontWeight="900" fontFamily="monospace" textRendering="geometricPrecision">15</text>

            {/* Cota horizontal 15mm superior derecha */}
            <line x1={pw - 15} y1={-padT * 0.38} x2={pw} y2={-padT * 0.38} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
            <line x1={pw - 15} y1={-padT * 0.50} x2={pw - 15} y2={35} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
            <line x1={pw} y1={-padT * 0.50} x2={pw} y2={0} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
            <text x={pw - 7.5} y={-padT * 0.38 - 6} fontSize={fSizeSm} fill={COLOR_DETALLE} stroke="#ffffff" strokeWidth={haloWidth} paintOrder="stroke fill" strokeLinejoin="round" textAnchor="middle" fontWeight="900" fontFamily="monospace" textRendering="geometricPrecision">15</text>

            {/* Cota vertical 35mm a tornillo */}
            <line x1={-padL * 0.38} y1={0} x2={-padL * 0.38} y2={35} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
            <line x1={-padL * 0.50} y1={0} x2={0} y2={0} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
            <line x1={-padL * 0.50} y1={35} x2={15} y2={35} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
            <text x={-padL * 0.62} y={18 + fSizeSm * 0.35} fontSize={fSizeSm} fill={COLOR_DETALLE} stroke="#ffffff" strokeWidth={haloWidth} paintOrder="stroke fill" strokeLinejoin="round" textAnchor="middle" fontWeight="900" fontFamily="monospace" textRendering="geometricPrecision">35</text>

            {/* Perforaciones de Tirador Paramétrico (Omitido en verdulero ya que el calado ovalado actúa como tirador) */}
            {(() => {
              const hConf = kState.handleConfig;
              const isGola = kState.golaSystem !== 'none';
              if (isGola || !hConf || hConf.model === 'none' || isVeggieFront) return null;

              const isSingleHole = hConf.model === 'balin' || hConf.model === 'berlin';
              const isRearPestana = hConf.model === 'ce' || hConf.model === 'oslo';
              const cy = pl / 2;

              if (isRearPestana) {
                return (
                  <g key="cajon-handle-pestana">
                    <line x1={pw / 2 - 100} y1={6} x2={pw / 2 + 100} y2={6} stroke="#2563eb" strokeWidth={strokeMed} strokeDasharray="4,2" />
                    <text x={pw / 2} y={22} fontSize={Math.round(fSizeSm * 0.8)} fill="#2563eb" stroke="#ffffff" strokeWidth={haloWidth} paintOrder="stroke fill" textAnchor="middle" fontWeight="bold">Tirador Pestaña Superior</text>
                  </g>
                );
              }

              if (isSingleHole) {
                return (
                  <g key="cajon-handle-single">
                    <circle cx={pw / 2} cy={cy} r={Math.max(4.5, Math.round(vMax * 0.012))} fill="#2563eb" stroke="#1d4ed8" strokeWidth={strokeThin} />
                    <line x1={pw / 2 - 8} y1={cy} x2={pw / 2 + 8} y2={cy} stroke="#1d4ed8" strokeWidth={strokeThin} />
                    <line x1={pw / 2} y1={cy - 8} x2={pw / 2 + 8} y2={cy} stroke="#1d4ed8" strokeWidth={strokeThin} />
                    <text x={pw / 2} y={cy + 18} fontSize={Math.round(fSizeSm * 0.85)} fill="#2563eb" stroke="#ffffff" strokeWidth={haloWidth} paintOrder="stroke fill" textAnchor="middle" fontWeight="bold">Ø4.5 Tirador Botón</text>
                  </g>
                );
              }

              const hLen = hConf.lengthMm || 128;
              if (pw < hLen + 40) return null;

              const cx1 = pw / 2 - hLen / 2;
              const cx2 = pw / 2 + hLen / 2;

              return (
                <g key="cajon-handle-double">
                  <circle cx={cx1} cy={cy} r={Math.max(4.5, Math.round(vMax * 0.012))} fill="#2563eb" stroke="#1d4ed8" strokeWidth={strokeThin} />
                  <circle cx={cx2} cy={cy} r={Math.max(4.5, Math.round(vMax * 0.012))} fill="#2563eb" stroke="#1d4ed8" strokeWidth={strokeThin} />
                  <line x1={cx1} y1={cy} x2={cx2} y2={cy} stroke="#2563eb" strokeWidth={strokeThin} strokeDasharray="4,2" />
                  {/* Cota horizontal entre centros */}
                  <line x1={cx1} y1={cy - 18} x2={cx2} y2={cy - 18} stroke="#2563eb" strokeWidth={strokeThin} />
                  <line x1={cx1} y1={cy - 24} x2={cx1} y2={cy} stroke="#2563eb" strokeWidth={strokeThin} />
                  <line x1={cx2} y1={cy - 24} x2={cx2} y2={cy} stroke="#2563eb" strokeWidth={strokeThin} />
                  <text x={pw / 2} y={cy - 22} fontSize={Math.round(fSizeSm * 0.85)} fill="#2563eb" stroke="#ffffff" strokeWidth={haloWidth} paintOrder="stroke fill" textAnchor="middle" fontWeight="900" fontFamily="monospace">{hLen}</text>
                  <text x={pw / 2} y={cy + 18} fontSize={Math.round(fSizeSm * 0.8)} fill="#2563eb" stroke="#ffffff" strokeWidth={haloWidth} paintOrder="stroke fill" textAnchor="middle" fontWeight="bold">2x Ø4.5 Tirador ({hLen}mm)</text>
                </g>
              );
            })()}

            {/* Rebaje Ovalado Verdulero con Cotas y Tapacanto Interior */}
            {isVeggieFront && (() => {
              let cutW = Math.min(360, Math.max(220, Math.round(pw * 0.55)));
              let cutH = 70;
              const noteMatch = part.notes?.match(/(\d+)x(\d+)mm/);
              if (noteMatch) {
                cutW = parseInt(noteMatch[1], 10);
                cutH = parseInt(noteMatch[2], 10);
              }
              const cutX = (pw - cutW) / 2;
              const cutY = (pl - cutH) / 2;
              const cutR = cutH / 2;
              const cotaTopCutY = Math.max(12, cutY - 14);

              return (
                <g key="cnc-calado-frente-verdulero">
                  {/* Calado Ovalado Stadium / Pasante */}
                  <rect 
                    x={cutX} 
                    y={cutY} 
                    width={cutW} 
                    height={cutH} 
                    rx={cutR} 
                    ry={cutR} 
                    fill="#e2e8f0" 
                    stroke="#0f172a" 
                    strokeWidth={strokeMed} 
                  />
                  {/* Indicador de Tapacanto Interior Rojo Discontinuo */}
                  <rect 
                    x={cutX + 1.5} 
                    y={cutY + 1.5} 
                    width={cutW - 3} 
                    height={cutH - 3} 
                    rx={cutR - 1.5} 
                    ry={cutR - 1.5} 
                    fill="none" 
                    stroke="#e11d48" 
                    strokeWidth={strokeThin} 
                    strokeDasharray="4,2" 
                  />

                  {/* Ejes de Simetría */}
                  <line x1={cutX - 16} y1={pl / 2} x2={cutX + cutW + 16} y2={pl / 2} stroke="#2563eb" strokeWidth={strokeThin * 0.8} strokeDasharray="5,2,2,2" />
                  <line x1={pw / 2} y1={cutY - 12} x2={pw / 2} y2={cutY + cutH + 12} stroke="#2563eb" strokeWidth={strokeThin * 0.8} strokeDasharray="5,2,2,2" />

                  {/* Centros de radio R35 */}
                  <line x1={cutX + cutR - 5} y1={pl / 2} x2={cutX + cutR + 5} y2={pl / 2} stroke="#2563eb" strokeWidth={strokeThin * 0.8} />
                  <line x1={cutX + cutR} y1={pl / 2 - 5} x2={cutX + cutR} y2={pl / 2 + 5} stroke="#2563eb" strokeWidth={strokeThin * 0.8} />
                  <line x1={cutX + cutW - cutR - 5} y1={pl / 2} x2={cutX + cutW - cutR + 5} y2={pl / 2} stroke="#2563eb" strokeWidth={strokeThin * 0.8} />
                  <line x1={cutX + cutW - cutR} y1={pl / 2 - 5} x2={cutX + cutW - cutR} y2={pl / 2 + 5} stroke="#2563eb" strokeWidth={strokeThin * 0.8} />

                  {/* Cota de Ancho del Calado (cutW) */}
                  <line x1={cutX} y1={cotaTopCutY} x2={cutX + cutW} y2={cotaTopCutY} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
                  <line x1={cutX} y1={cutY} x2={cutX} y2={cotaTopCutY - 4} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
                  <line x1={cutX + cutW} y1={cutY} x2={cutX + cutW} y2={cotaTopCutY - 4} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
                  <line x1={cutX - 3} y1={cotaTopCutY + 3} x2={cutX + 3} y2={cotaTopCutY - 3} stroke={COLOR_DETALLE} strokeWidth={strokeMed} />
                  <line x1={cutX + cutW - 3} y1={cotaTopCutY + 3} x2={cutX + cutW + 3} y2={cotaTopCutY - 3} stroke={COLOR_DETALLE} strokeWidth={strokeMed} />
                  <text x={pw / 2} y={cotaTopCutY - 4} fontSize={Math.round(fSizeSm * 0.9)} fill={COLOR_DETALLE} stroke="#ffffff" strokeWidth={haloWidth} paintOrder="stroke fill" textAnchor="middle" fontWeight="900" fontFamily="monospace">{cutW}</text>

                  {/* Cota de Altura del Calado (cutH) al costado derecho */}
                  <line x1={cutX + cutW + 14} y1={cutY} x2={cutX + cutW + 14} y2={cutY + cutH} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
                  <line x1={cutX + cutW} y1={cutY} x2={cutX + cutW + 18} y2={cutY} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
                  <line x1={cutX + cutW} y1={cutY + cutH} x2={cutX + cutW + 18} y2={cutY + cutH} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
                  <line x1={cutX + cutW + 11} y1={cutY + 3} x2={cutX + cutW + 17} y2={cutY - 3} stroke={COLOR_DETALLE} strokeWidth={strokeMed} />
                  <line x1={cutX + cutW + 11} y1={cutY + cutH + 3} x2={cutX + cutW + 17} y2={cutY + cutH - 3} stroke={COLOR_DETALLE} strokeWidth={strokeMed} />
                  <text x={cutX + cutW + 24} y={pl / 2 + fSizeSm * 0.35} fontSize={Math.round(fSizeSm * 0.85)} fill={COLOR_DETALLE} stroke="#ffffff" strokeWidth={haloWidth} paintOrder="stroke fill" textAnchor="start" fontWeight="900" fontFamily="monospace">{cutH}</text>

                  {/* Indicación de Radio R */}
                  <text x={cutX + 10} y={pl / 2 + fSizeSm * 0.35} fontSize={Math.round(fSizeSm * 0.8)} fill={COLOR_DETALLE} stroke="#ffffff" strokeWidth={haloWidth} paintOrder="stroke fill" textAnchor="start" fontWeight="900" fontFamily="monospace">R{cutR}</text>

                  {/* Texto Técnico de Rotulado */}
                  <text x={pw / 2} y={pl / 2 + 3} fontSize={Math.round(fSizeSm * 0.85)} fill="#0f172a" stroke="#ffffff" strokeWidth={haloWidth} paintOrder="stroke fill" textAnchor="middle" fontWeight="bold" fontFamily="monospace">CALADO VERDULERO {cutW}x{cutH}mm</text>
                  <text x={pw / 2} y={pl / 2 + fSizeSm * 0.85 + 4} fontSize={Math.round(fSizeSm * 0.65)} fill="#e11d48" stroke="#ffffff" strokeWidth={haloWidth} paintOrder="stroke fill" textAnchor="middle" fontWeight="bold" fontFamily="monospace">(TAPACANTO INTERIOR)</text>
                </g>
              );
            })()}
          </g>
        )}

        {/* Contrafrentes de Cajón: Calado Estructural CNC en Verdulero */}
        {isContrafrente && (
          <g key="machining-contrafrente-cajon">
            {/* Ejes de fijación tornillos a 15mm de bordes laterales */}
            <line x1={15} y1={0} x2={15} y2={pl} stroke={COLOR_DETALLE} strokeWidth={strokeThin} strokeDasharray="4,2" />
            <line x1={pw - 15} y1={0} x2={pw - 15} y2={pl} stroke={COLOR_DETALLE} strokeWidth={strokeThin} strokeDasharray="4,2" />
            <circle cx={15} cy={Math.min(35, Math.round(pl * 0.25))} r={Math.max(4, Math.round(vMax * 0.012))} fill={COLOR_SPAX} />
            <circle cx={15} cy={Math.max(pl - 35, Math.round(pl * 0.75))} r={Math.max(4, Math.round(vMax * 0.012))} fill={COLOR_SPAX} />
            <circle cx={pw - 15} cy={Math.min(35, Math.round(pl * 0.25))} r={Math.max(4, Math.round(vMax * 0.012))} fill={COLOR_SPAX} />
            <circle cx={pw - 15} cy={Math.max(pl - 35, Math.round(pl * 0.75))} r={Math.max(4, Math.round(vMax * 0.012))} fill={COLOR_SPAX} />

            {/* Cota horizontal 15mm */}
            <line x1={0} y1={-padT * 0.38} x2={15} y2={-padT * 0.38} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
            <line x1={0} y1={-padT * 0.50} x2={0} y2={0} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
            <line x1={15} y1={-padT * 0.50} x2={15} y2={Math.min(35, Math.round(pl * 0.25))} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
            <text x={7.5} y={-padT * 0.38 - 6} fontSize={fSizeSm} fill={COLOR_DETALLE} stroke="#ffffff" strokeWidth={haloWidth} paintOrder="stroke fill" strokeLinejoin="round" textAnchor="middle" fontWeight="900" fontFamily="monospace" textRendering="geometricPrecision">15</text>

            <line x1={pw - 15} y1={-padT * 0.38} x2={pw} y2={-padT * 0.38} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
            <line x1={pw - 15} y1={-padT * 0.50} x2={pw - 15} y2={Math.min(35, Math.round(pl * 0.25))} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
            <line x1={pw} y1={-padT * 0.50} x2={pw} y2={0} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
            <text x={pw - 7.5} y={-padT * 0.38 - 6} fontSize={fSizeSm} fill={COLOR_DETALLE} stroke="#ffffff" strokeWidth={haloWidth} paintOrder="stroke fill" strokeLinejoin="round" textAnchor="middle" fontWeight="900" fontFamily="monospace" textRendering="geometricPrecision">15</text>

            {isVeggieContrafrente && (() => {
              const baseFrontW = cab ? (cab.width * 10 - 6) : pw;
              const baseVeggieW = Math.min(360, Math.max(220, Math.round(baseFrontW * 0.55)));
              let cutW = baseVeggieW + 40;
              let cutH = Math.min(pl - 10, 70 + 40);
              const noteMatch = part.notes?.match(/(\d+)x(\d+)mm/);
              if (noteMatch) {
                cutW = parseInt(noteMatch[1], 10);
                cutH = parseInt(noteMatch[2], 10);
              }
              if (cutW > pw - 20) cutW = pw - 20;
              if (cutH > pl - 10) cutH = Math.max(30, pl - 10);

              const cutX = (pw - cutW) / 2;
              const cutY = (pl - cutH) / 2;
              const cutR = cutH / 2;
              const cotaTopCutY = Math.max(12, cutY - 14);

              return (
                <g key="cnc-calado-contrafrente-verdulero">
                  {/* Calado Estructural Interior CNC Agrandado (+20mm contorno) */}
                  <rect 
                    x={cutX} 
                    y={cutY} 
                    width={cutW} 
                    height={cutH} 
                    rx={cutR} 
                    ry={cutR} 
                    fill="#e2e8f0" 
                    stroke="#0f172a" 
                    strokeWidth={strokeMed} 
                  />

                  {/* Ejes de Simetría */}
                  <line x1={cutX - 16} y1={pl / 2} x2={cutX + cutW + 16} y2={pl / 2} stroke="#2563eb" strokeWidth={strokeThin * 0.8} strokeDasharray="5,2,2,2" />
                  <line x1={pw / 2} y1={cutY - 12} x2={pw / 2} y2={cutY + cutH + 12} stroke="#2563eb" strokeWidth={strokeThin * 0.8} strokeDasharray="5,2,2,2" />

                  {/* Centros de radio */}
                  <line x1={cutX + cutR - 5} y1={pl / 2} x2={cutX + cutR + 5} y2={pl / 2} stroke="#2563eb" strokeWidth={strokeThin * 0.8} />
                  <line x1={cutX + cutR} y1={pl / 2 - 5} x2={cutX + cutR} y2={pl / 2 + 5} stroke="#2563eb" strokeWidth={strokeThin * 0.8} />
                  <line x1={cutX + cutW - cutR - 5} y1={pl / 2} x2={cutX + cutW - cutR + 5} y2={pl / 2} stroke="#2563eb" strokeWidth={strokeThin * 0.8} />
                  <line x1={cutX + cutW - cutR} y1={pl / 2 - 5} x2={cutX + cutW - cutR} y2={pl / 2 + 5} stroke="#2563eb" strokeWidth={strokeThin * 0.8} />

                  {/* Cota de Ancho del Calado (cutW) */}
                  <line x1={cutX} y1={cotaTopCutY} x2={cutX + cutW} y2={cotaTopCutY} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
                  <line x1={cutX} y1={cutY} x2={cutX} y2={cotaTopCutY - 4} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
                  <line x1={cutX + cutW} y1={cutY} x2={cutX + cutW} y2={cotaTopCutY - 4} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
                  <line x1={cutX - 3} y1={cotaTopCutY + 3} x2={cutX + 3} y2={cotaTopCutY - 3} stroke={COLOR_DETALLE} strokeWidth={strokeMed} />
                  <line x1={cutX + cutW - 3} y1={cotaTopCutY + 3} x2={cutX + cutW + 3} y2={cotaTopCutY - 3} stroke={COLOR_DETALLE} strokeWidth={strokeMed} />
                  <text x={pw / 2} y={cotaTopCutY - 4} fontSize={Math.round(fSizeSm * 0.9)} fill={COLOR_DETALLE} stroke="#ffffff" strokeWidth={haloWidth} paintOrder="stroke fill" textAnchor="middle" fontWeight="900" fontFamily="monospace">{cutW}</text>

                  {/* Cota de Altura del Calado (cutH) al costado derecho */}
                  <line x1={cutX + cutW + 14} y1={cutY} x2={cutX + cutW + 14} y2={cutY + cutH} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
                  <line x1={cutX + cutW} y1={cutY} x2={cutX + cutW + 18} y2={cutY} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
                  <line x1={cutX + cutW} y1={cutY + cutH} x2={cutX + cutW + 18} y2={cutY + cutH} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
                  <line x1={cutX + cutW + 11} y1={cutY + 3} x2={cutX + cutW + 17} y2={cutY - 3} stroke={COLOR_DETALLE} strokeWidth={strokeMed} />
                  <line x1={cutX + cutW + 11} y1={cutY + cutH + 3} x2={cutX + cutW + 17} y2={cutY + cutH - 3} stroke={COLOR_DETALLE} strokeWidth={strokeMed} />
                  <text x={cutX + cutW + 24} y={pl / 2 + fSizeSm * 0.35} fontSize={Math.round(fSizeSm * 0.85)} fill={COLOR_DETALLE} stroke="#ffffff" strokeWidth={haloWidth} paintOrder="stroke fill" textAnchor="start" fontWeight="900" fontFamily="monospace">{cutH}</text>

                  {/* Indicación de Radio */}
                  <text x={cutX + 10} y={pl / 2 + fSizeSm * 0.35} fontSize={Math.round(fSizeSm * 0.8)} fill={COLOR_DETALLE} stroke="#ffffff" strokeWidth={haloWidth} paintOrder="stroke fill" textAnchor="start" fontWeight="900" fontFamily="monospace">R{cutR}</text>

                  {/* Texto Técnico de Rotulado */}
                  <text x={pw / 2} y={pl / 2 + 3} fontSize={Math.round(fSizeSm * 0.82)} fill="#0f172a" stroke="#ffffff" strokeWidth={haloWidth} paintOrder="stroke fill" textAnchor="middle" fontWeight="bold" fontFamily="monospace">CALADO CNC CONTRAFRENTE {cutW}x{cutH}mm</text>
                  <text x={pw / 2} y={pl / 2 + fSizeSm * 0.85 + 4} fontSize={Math.round(fSizeSm * 0.65)} fill="#2563eb" stroke="#ffffff" strokeWidth={haloWidth} paintOrder="stroke fill" textAnchor="middle" fontWeight="bold" fontFamily="monospace">(+20mm P/ ATORNILLADO TRASERO)</text>
                </g>
              );
            })()}
          </g>
        )}

        {/* Laterales de Cajón: Perforaciones para corredera y ensamble */}
        {isLateralCajon && (
          <g key="machining-lateral-cajon">
            {pl >= pw ? (
              // Pieza orientada con profundidad longitudinal en Y
              <g>
                <line x1={pw - 25} y1={15} x2={pw - 25} y2={pl - 15} stroke={COLOR_DETALLE} strokeWidth={strokeThin} strokeDasharray="4,2" />
                <circle cx={pw - 25} cy={37} r={Math.max(4, Math.round(vMax * 0.012))} fill={COLOR_SPAX} />
                <circle cx={pw - 25} cy={pl - 37} r={Math.max(4, Math.round(vMax * 0.012))} fill={COLOR_SPAX} />

                {/* Cota horizontal 25mm al borde inferior */}
                <line x1={pw - 25} y1={-padT * 0.38} x2={pw} y2={-padT * 0.38} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
                <line x1={pw - 25} y1={-padT * 0.50} x2={pw - 25} y2={0} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
                <line x1={pw} y1={-padT * 0.50} x2={pw} y2={0} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
                <text x={pw - 12.5} y={-padT * 0.38 - 6} fontSize={fSizeSm} fill={COLOR_DETALLE} stroke="#ffffff" strokeWidth={haloWidth} paintOrder="stroke fill" strokeLinejoin="round" textAnchor="middle" fontWeight="900" fontFamily="monospace" textRendering="geometricPrecision">25</text>

                {/* Cota vertical 37mm */}
                <line x1={-padL * 0.38} y1={0} x2={-padL * 0.38} y2={37} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
                <line x1={-padL * 0.50} y1={0} x2={0} y2={0} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
                <line x1={-padL * 0.50} y1={37} x2={pw - 25} y2={37} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
                <text x={-padL * 0.62} y={18.5 + fSizeSm * 0.35} fontSize={fSizeSm} fill={COLOR_DETALLE} stroke="#ffffff" strokeWidth={haloWidth} paintOrder="stroke fill" strokeLinejoin="round" textAnchor="middle" fontWeight="900" fontFamily="monospace" textRendering="geometricPrecision">37</text>

                {/* Texto sobre el eje con espacio suficiente */}
                <text 
                  x={pw - 32} 
                  y={pl / 2} 
                  fontSize={Math.round(fSizeSm * 0.85)} 
                  fill={COLOR_DETALLE} 
                  stroke="#ffffff" 
                  strokeWidth={haloWidth} 
                  paintOrder="stroke fill" 
                  strokeLinejoin="round" 
                  textAnchor="middle" 
                  fontWeight="900" 
                  fontFamily="monospace" 
                  textRendering="geometricPrecision"
                  transform={`rotate(-90 ${pw - 32} ${pl / 2})`}
                >
                  Eje Corredera Ø4
                </text>
              </g>
            ) : (
              // Pieza orientada con profundidad longitudinal en X
              <g>
                <line x1={15} y1={pl - 25} x2={pw - 15} y2={pl - 25} stroke={COLOR_DETALLE} strokeWidth={strokeThin} strokeDasharray="4,2" />
                <circle cx={37} cy={pl - 25} r={Math.max(4, Math.round(vMax * 0.012))} fill={COLOR_SPAX} />
                <circle cx={pw - 37} cy={pl - 25} r={Math.max(4, Math.round(vMax * 0.012))} fill={COLOR_SPAX} />

                {/* Cota horizontal 37mm */}
                <line x1={0} y1={-padT * 0.38} x2={37} y2={-padT * 0.38} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
                <line x1={0} y1={-padT * 0.50} x2={0} y2={0} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
                <line x1={37} y1={-padT * 0.50} x2={37} y2={pl - 25} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
                <text x={18.5} y={-padT * 0.38 - 6} fontSize={fSizeSm} fill={COLOR_DETALLE} stroke="#ffffff" strokeWidth={haloWidth} paintOrder="stroke fill" strokeLinejoin="round" textAnchor="middle" fontWeight="900" fontFamily="monospace" textRendering="geometricPrecision">37</text>

                {/* Cota vertical 25mm eje corredera */}
                <line x1={-padL * 0.38} y1={pl - 25} x2={-padL * 0.38} y2={pl} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
                <line x1={-padL * 0.50} y1={pl - 25} x2={37} y2={pl - 25} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
                <line x1={-padL * 0.50} y1={pl} x2={0} y2={pl} stroke={COLOR_DETALLE} strokeWidth={strokeThin} />
                <text x={-padL * 0.62} y={pl - 12 + fSizeSm * 0.35} fontSize={fSizeSm} fill={COLOR_DETALLE} stroke="#ffffff" strokeWidth={haloWidth} paintOrder="stroke fill" strokeLinejoin="round" textAnchor="middle" fontWeight="900" fontFamily="monospace" textRendering="geometricPrecision">25</text>
                <text x={pw / 2} y={pl - 32} fontSize={Math.round(fSizeSm * 0.85)} fill={COLOR_DETALLE} stroke="#ffffff" strokeWidth={haloWidth} paintOrder="stroke fill" strokeLinejoin="round" textAnchor="middle" fontWeight="900" fontFamily="monospace" textRendering="geometricPrecision">Eje Corredera Ø4</text>
              </g>
            )}
          </g>
        )}
      </svg>
    );
  };

  /**
   * Renderizado Paramétrico de las 3 Vistas Ortogonales del Módulo (Planta, Frontal, Lateral)
   * 100% Vectorial SVG con cotas magenta arquitectónicas y líneas de extensión sin cortes.
   */
  const renderCabinetOrthographicViews = (cab: CabinetType) => {
    const cabW = Math.round(cab.width * 10);
    const cabD = Math.round(cab.depth * 10);
    const cabH = Math.round(cab.height * 10);

    const legsH = (cab.type === 'base' || cab.type === 'tall' || cab.type === 'island') ? ((kState.socleHeight ?? 10) * 10) : 0;
    const bodyH = cabH - legsH;

    const isCornerBlind = isCornerBlindVariant(cab.variant);
    const blindCornerDims = isCornerBlind ? resolveBlindCornerBlueprintDims(cab) : null;
    const extraLatFrontMm = blindCornerDims ? blindCornerDims.fillerReturnMm : 0;

    // VISTA DE PLANTA: cotas en TOP (Ancho) y RIGHT (Profundidad)
    const baseDimP = Math.max(cabW, cabD, 400);
    const padLeftP = Math.max(25, Math.round(cabW * 0.05));
    const padTopP = Math.max(75, Math.round(cabD * 0.16));
    const padRightP = Math.max(130, Math.round(cabW * 0.22));
    const padBottomP = blindCornerDims
      ? Math.max(135, blindCornerDims.fillerReturnMm + 95)
      : Math.max(25, Math.round(cabD * 0.05));
    const fSizeP = Math.max(28, Math.round(baseDimP * 0.075));
    const strokeP = Math.max(1.5, baseDimP * 0.0035);

    // VISTAS ELEVACIÓN UNIFICADAS (FRONTAL Y LATERAL): Escala diédrica 1:1 idéntica (ISO 128 / DIN)
    const isTall = cab.type === 'tall';
    const viewGap = Math.max(160, Math.round(cabW * 0.25));
    const totalElevW = cabW + viewGap + cabD + extraLatFrontMm;
    const padLeftElev = Math.max(150, Math.round(cabH * (isTall ? 0.08 : 0.20)));
    const padRightElev = Math.max(150, Math.round(cabH * (isTall ? 0.08 : 0.20)));
    const padTopElev = isTall ? Math.max(220, Math.round(Math.max(cabW, cabD) * 0.40)) : Math.max(140, Math.round(Math.max(cabW, cabD) * 0.28));
    const padBottomElev = Math.max(45, Math.round(cabH * (isTall ? 0.03 : 0.06)));
    
    // Tamaño de fuente escalado para legibilidad perfecta en plano A3
    // En torres de H=2150, el texto debe ser de 75-90px para ser nítido e inequívoco
    const fSizeElev = isTall ? 80 : Math.max(34, Math.round(Math.max(cabW, cabH, cabD) * 0.08));
    const fSizeTitles = isTall ? 50 : Math.max(20, Math.round(Math.max(cabW, cabH, cabD) * 0.055));
    const strokeElev = Math.max(2.0, Math.max(totalElevW, isTall ? cabH * 0.5 : cabH) * 0.0032);

    const COLOR_MAGENTA = "#d946ef";

    const isBaseGola = (kState.golaSystem === 'aluminum' || kState.golaSystem === 'black') && (cab.type === 'base' || cab.type === 'island');
    const hasGolaC = isBaseGola && (cab.variant === '1_door_1_drawer' || cab.variant === '2_pot_drawers' || cab.variant === '4_drawers' || cab.variant === '2_drawers_1_pot' || cab.variant === '3_drawers_veggie' || cab.variant === 'base_3_drawers_veggie' || cab.variant === 'sink_u_drawer' || cab.variant === 'base_cooktop_3_drawers' || cab.variant === 'cooktop_3_drawers');
    const golaColorHex = kState.golaSystem === 'black' ? '#18181b' : '#94a3b8';

    // Cálculo dinámico de altura útil y posición milimétrica exacta del perfil Gola C
    const golaAvailH = Math.max(20, bodyH - 35 - 40);
    let golaCY_lat = Math.round(bodyH * 0.35);
    const drH_2pot = Math.round(golaAvailH / 2);
    const drH_4dr = Math.round(golaAvailH / 4);
    const drH_1d1dr = drH_4dr;

    if (cab.variant === '2_pot_drawers' || cab.variant === 'sink_u_drawer') {
      golaCY_lat = Math.round(35 + drH_2pot + 20);
    } else if (cab.variant === '4_drawers') {
      golaCY_lat = Math.round(35 + drH_4dr * 2 + 20);
    } else if (cab.variant === '1_door_1_drawer') {
      golaCY_lat = Math.round(35 + drH_1d1dr + 20);
    } else if (cab.variant === '2_drawers_1_pot' || cab.variant === 'base_cooktop_3_drawers' || cab.variant === 'cooktop_3_drawers') {
      const topDrH = Math.round(golaAvailH * 0.25);
      golaCY_lat = Math.round(35 + topDrH * 2 + 20);
    } else if (cab.variant === '3_drawers_veggie' || cab.variant === 'base_3_drawers_veggie') {
      const lowDrH = Math.round(golaAvailH * 0.43);
      golaCY_lat = Math.round(35 + lowDrH + 20);
    }

    return (
      <div className="flex flex-col justify-between items-center w-full h-full py-1 gap-2">
        {/* VISTA DE PLANTA */}
        <div className="flex flex-col items-center w-full shrink-0">
          <div className="text-[11px] font-black tracking-widest text-slate-800 mb-1 uppercase">
            VISTA DE PLANTA
          </div>
          <svg 
            viewBox={`-${padLeftP} -${padTopP} ${cabW + padLeftP + padRightP} ${cabD + padTopP + padBottomP}`}
            className="w-full h-[150px] max-h-[160px] overflow-visible"
            preserveAspectRatio="xMidYMid meet"
          >
            {isCornerBlind && blindCornerDims ? (
              <g>
                {/* Casco del mueble esquinero en planta */}
                <rect x={0} y={0} width={cabW} height={cabD - thicknessMm} fill="#f8fafc" stroke="#0f172a" strokeWidth={strokeP * 1.5} />

                {/* Zona Ciega interior diferenciada con trama suave */}
                <rect
                  x={blindCornerDims.blindStartX}
                  y={0}
                  width={blindCornerDims.blindWMm}
                  height={cabD - thicknessMm}
                  fill="#f1f5f9"
                  stroke="#475569"
                  strokeWidth={strokeP * 0.9}
                />
                <line
                  x1={blindCornerDims.blindStartX}
                  y1={0}
                  x2={blindCornerDims.blindStartX + blindCornerDims.blindWMm}
                  y2={cabD - thicknessMm}
                  stroke="#cbd5e1"
                  strokeWidth={strokeP * 0.6}
                  strokeDasharray="6,4"
                />
                <line
                  x1={blindCornerDims.blindStartX + blindCornerDims.blindWMm}
                  y1={0}
                  x2={blindCornerDims.blindStartX}
                  y2={cabD - thicknessMm}
                  stroke="#cbd5e1"
                  strokeWidth={strokeP * 0.6}
                  strokeDasharray="6,4"
                />
                <text
                  x={blindCornerDims.blindStartX + blindCornerDims.blindWMm / 2}
                  y={(cabD - thicknessMm) / 2 + fSizeP * 0.18}
                  fontSize={Math.max(20, Math.round(fSizeP * 0.42))}
                  fill="#64748b"
                  fontWeight="800"
                  fontFamily="monospace"
                  textAnchor="middle"
                >
                  ZONA CIEGA
                </text>

                {/* Vano de Puerta interior */}
                <text
                  x={blindCornerDims.doorStartX + blindCornerDims.doorDrawWMm / 2}
                  y={(cabD - thicknessMm) / 2 + fSizeP * 0.18}
                  fontSize={Math.max(18, Math.round(fSizeP * 0.38))}
                  fill="#334155"
                  fontWeight="800"
                  fontFamily="monospace"
                  textAnchor="middle"
                >
                  VANO PUERTA
                </text>

                {/* Panel Ciego Embutido de estructura (retranqueado tras el plano de puerta) */}
                <rect
                  x={blindCornerDims.blindPanelStartX}
                  y={cabD - thicknessMm * 2}
                  width={blindCornerDims.blindPanelWMm}
                  height={thicknessMm}
                  fill="#cbd5e1"
                  stroke="#334155"
                  strokeWidth={strokeP * 0.9}
                />

                {/* Puerta Frontal Batiente */}
                <rect
                  x={blindCornerDims.doorStartX}
                  y={cabD - thicknessMm}
                  width={blindCornerDims.doorDrawWMm}
                  height={thicknessMm}
                  fill="#f97316"
                  stroke="#0f172a"
                  strokeWidth={strokeP * 1.1}
                />
                {/* Indicador de abatimiento de puerta en planta (arco 35° desde bisagra real) */}
                {(() => {
                  const swingR = Math.min(blindCornerDims.doorDrawWMm * 0.24, 95);
                  const hingeX = blindCornerDims.hingeSide === 'right'
                    ? (blindCornerDims.doorStartX + blindCornerDims.doorDrawWMm)
                    : blindCornerDims.doorStartX;
                  const leafTipX = blindCornerDims.hingeSide === 'right'
                    ? (hingeX - swingR * 0.82)
                    : (hingeX + swingR * 0.82);
                  const leafTipY = cabD + swingR * 0.57;
                  const arcStartX = blindCornerDims.hingeSide === 'right' ? (hingeX - swingR) : (hingeX + swingR);
                  const sweepFlag = blindCornerDims.hingeSide === 'right' ? 0 : 1;
                  return (
                    <g>
                      <line x1={hingeX} y1={cabD} x2={leafTipX} y2={leafTipY} stroke="#c026d3" strokeWidth={strokeP * 0.9} strokeDasharray="5,3" />
                      <path
                        d={`M ${arcStartX} ${cabD} A ${swingR} ${swingR} 0 0 ${sweepFlag} ${leafTipX} ${leafTipY}`}
                        fill="none"
                        stroke="#c026d3"
                        strokeWidth={strokeP * 0.7}
                        strokeDasharray="4,3"
                      />
                    </g>
                  );
                })()}

                {/* Escuadra Esquinero - Ala Frontal (coplanar a puerta) */}
                <rect
                  x={blindCornerDims.fillerStartX}
                  y={cabD - thicknessMm}
                  width={blindCornerDims.fillerFrontMm}
                  height={thicknessMm}
                  fill="#fed7aa"
                  stroke="#c2410c"
                  strokeWidth={strokeP * 1.1}
                />

                {/* Escuadra Esquinero - Ala Retorno (sobresale en +Z hacia el mueble perpendicular) */}
                <rect
                  x={blindCornerDims.returnWingX}
                  y={cabD - thicknessMm}
                  width={thicknessMm}
                  height={blindCornerDims.fillerReturnMm + thicknessMm}
                  fill="#ea580c"
                  stroke="#7c2d12"
                  strokeWidth={strokeP * 1.1}
                />

                {/* Sub-cotas frontales en Planta (Puerta | Ala Frontal | Zona Ciega) */}
                {(() => {
                  const subY = cabD + blindCornerDims.fillerReturnMm + 48;
                  const subFSize = Math.max(20, Math.round(fSizeP * 0.56));
                  const COLOR_SUB = '#1e40af';
                  const segments = [
                    { x1: blindCornerDims.doorStartX, x2: blindCornerDims.doorStartX + blindCornerDims.doorDrawWMm, label: `${blindCornerDims.doorWMm}` },
                    { x1: blindCornerDims.fillerStartX, x2: blindCornerDims.fillerStartX + blindCornerDims.fillerFrontMm, label: `${blindCornerDims.fillerFrontMm}` },
                    { x1: blindCornerDims.blindStartX, x2: blindCornerDims.blindStartX + blindCornerDims.blindWMm, label: `${blindCornerDims.blindWMm}` },
                  ];
                  return (
                    <g>
                      <line x1={0} y1={subY} x2={cabW} y2={subY} stroke={COLOR_SUB} strokeWidth={strokeP * 0.85} />
                      {segments.map((seg, sIdx) => (
                        <g key={`bc-plan-seg-${sIdx}`}>
                          <line x1={seg.x1} y1={cabD + 4} x2={seg.x1} y2={subY + 10} stroke={COLOR_SUB} strokeWidth={strokeP * 0.65} strokeDasharray="3,2" />
                          <line x1={seg.x2} y1={cabD + 4} x2={seg.x2} y2={subY + 10} stroke={COLOR_SUB} strokeWidth={strokeP * 0.65} strokeDasharray="3,2" />
                          <line x1={seg.x1 - 4} y1={subY + 4} x2={seg.x1 + 4} y2={subY - 4} stroke={COLOR_SUB} strokeWidth={strokeP * 1.3} />
                          <line x1={seg.x2 - 4} y1={subY + 4} x2={seg.x2 + 4} y2={subY - 4} stroke={COLOR_SUB} strokeWidth={strokeP * 1.3} />
                          <text
                            x={(seg.x1 + seg.x2) / 2}
                            y={subY + subFSize + 4}
                            fontSize={subFSize}
                            fill={COLOR_SUB}
                            stroke="#ffffff"
                            strokeWidth={strokeP * 1.6}
                            paintOrder="stroke fill"
                            fontWeight="800"
                            fontFamily="monospace"
                            textAnchor="middle"
                          >
                            {seg.label}
                          </text>
                        </g>
                      ))}
                      {/* Cota saliente Ala Retorno */}
                      <text
                        x={blindCornerDims.returnWingX + (blindCornerDims.isBlindRight ? thicknessMm + 16 : -16)}
                        y={cabD + blindCornerDims.fillerReturnMm * 0.72}
                        fontSize={Math.max(18, Math.round(fSizeP * 0.48))}
                        fill="#c2410c"
                        stroke="#ffffff"
                        strokeWidth={strokeP * 1.5}
                        paintOrder="stroke fill"
                        fontWeight="900"
                        fontFamily="monospace"
                        textAnchor={blindCornerDims.isBlindRight ? 'start' : 'end'}
                      >
                        RET +{blindCornerDims.fillerReturnMm}
                      </text>
                    </g>
                  );
                })()}
              </g>
            ) : (
              <>
                <rect x={0} y={0} width={cabW} height={cabD} fill="#f8fafc" stroke="#0f172a" strokeWidth={strokeP * 1.5} />
                <line x1={0} y1={0} x2={cabW} y2={cabD} stroke="#94a3b8" strokeWidth={strokeP * 0.6} strokeDasharray="4,4" />
                <line x1={0} y1={cabD} x2={cabW} y2={0} stroke="#94a3b8" strokeWidth={strokeP * 0.6} strokeDasharray="4,4" />
              </>
            )}

            {/* Riel Gola en Vista de Planta (Paso de lado a lado continuo) */}
            {isBaseGola && (
              <g>
                <rect x={0} y={cabD - 26} width={cabW} height={26} fill={golaColorHex} opacity={0.65} stroke="#0f172a" strokeWidth={strokeP * 0.8} />
                <text x={cabW / 2} y={cabD - 10} fontSize={Math.max(13, fSizeP * 0.4)} fill={kState.golaSystem === 'black' ? '#ffffff' : '#0f172a'} fontWeight="bold" textAnchor="middle" fontFamily="monospace">CANAL GOLA CONTINUO</text>
              </g>
            )}
            
            {/* Cota Ancho Superior */}
            <line x1={0} y1={-padTopP * 0.42} x2={cabW} y2={-padTopP * 0.42} stroke={COLOR_MAGENTA} strokeWidth={strokeP} />
            <line x1={0} y1={-padTopP * 0.52} x2={0} y2={0} stroke={COLOR_MAGENTA} strokeWidth={strokeP * 0.8} />
            <line x1={cabW} y1={-padTopP * 0.52} x2={cabW} y2={0} stroke={COLOR_MAGENTA} strokeWidth={strokeP * 0.8} />
            <line x1={-5} y1={-padTopP * 0.42 + 5} x2={5} y2={-padTopP * 0.42 - 5} stroke={COLOR_MAGENTA} strokeWidth={strokeP * 1.6} />
            <line x1={cabW - 5} y1={-padTopP * 0.42 + 5} x2={cabW + 5} y2={-padTopP * 0.42 - 5} stroke={COLOR_MAGENTA} strokeWidth={strokeP * 1.6} />
            <text 
              x={cabW / 2} 
              y={-padTopP * 0.42 - 8} 
              fontSize={fSizeP} 
              fill={COLOR_MAGENTA} 
              stroke="#ffffff"
              strokeWidth={strokeP * 2}
              paintOrder="stroke fill"
              strokeLinejoin="round"
              fontWeight="900" 
              fontFamily="monospace" 
              textAnchor="middle"
              textRendering="geometricPrecision"
            >
              {cabW} mm
            </text>
            
            {/* Cota Profundidad Derecha */}
            <line x1={cabW + padRightP * 0.42} y1={0} x2={cabW + padRightP * 0.42} y2={cabD} stroke={COLOR_MAGENTA} strokeWidth={strokeP} />
            <line x1={cabW} y1={0} x2={cabW + padRightP * 0.52} y2={0} stroke={COLOR_MAGENTA} strokeWidth={strokeP * 0.8} />
            <line x1={cabW} y1={cabD} x2={cabW + padRightP * 0.52} y2={cabD} stroke={COLOR_MAGENTA} strokeWidth={strokeP * 0.8} />
            <line x1={cabW + padRightP * 0.42 - 5} y1={5} x2={cabW + padRightP * 0.42 + 5} y2={-5} stroke={COLOR_MAGENTA} strokeWidth={strokeP * 1.6} />
            <line x1={cabW + padRightP * 0.42 - 5} y1={cabD + 5} x2={cabW + padRightP * 0.42 + 5} y2={cabD - 5} stroke={COLOR_MAGENTA} strokeWidth={strokeP * 1.6} />
            <text 
              x={cabW + padRightP * 0.42 + fSizeP * 0.65 + 4} 
              y={cabD / 2} 
              fontSize={fSizeP} 
              fill={COLOR_MAGENTA} 
              stroke="#ffffff"
              strokeWidth={strokeP * 2}
              paintOrder="stroke fill"
              strokeLinejoin="round"
              fontWeight="900" 
              fontFamily="monospace" 
              textAnchor="middle" 
              textRendering="geometricPrecision"
              transform={`rotate(90 ${cabW + padRightP * 0.42 + fSizeP * 0.65 + 4} ${cabD / 2})`}
            >
              {cabD}
            </text>
          </svg>
        </div>

        {/* VISTAS ELEVACIÓN UNIFICADAS: FRONTAL Y LATERAL A ESCALA IDÉNTICA 1:1 */}
        <div className="w-full flex-1 flex flex-col items-center justify-center min-h-0">
          <svg 
            viewBox={`-${padLeftElev} -${padTopElev} ${totalElevW + padLeftElev + padRightElev} ${cabH + padTopElev + padBottomElev}`}
            className="w-full h-[470px] max-h-[510px] overflow-visible"
            preserveAspectRatio="xMidYMid meet"
          >
            {/* Títulos de Vistas Superiores Desacoplados de las Cotas (Norma ISO/DIN) */}
            <text x={cabW / 2} y={-padTopElev * 0.72} fontSize={fSizeTitles} fill="#0f172a" fontWeight="900" textAnchor="middle" letterSpacing="0.08em">VISTA FRONTAL</text>
            <text x={cabW + viewGap + cabD / 2} y={-padTopElev * 0.72} fontSize={fSizeTitles} fill="#0f172a" fontWeight="900" textAnchor="middle" letterSpacing="0.08em">VISTA LATERAL</text>

            {/* Líneas de Correspondencia Proyectiva Diédrica (ISO 128) */}
            <line x1={cabW} y1={0} x2={cabW + viewGap} y2={0} stroke="#cbd5e1" strokeWidth={strokeElev * 0.7} strokeDasharray="4,4" />
            <line x1={cabW} y1={bodyH} x2={cabW + viewGap} y2={bodyH} stroke="#cbd5e1" strokeWidth={strokeElev * 0.7} strokeDasharray="4,4" />
            {legsH > 0 && (
              <line x1={cabW} y1={cabH} x2={cabW + viewGap} y2={cabH} stroke="#94a3b8" strokeWidth={strokeElev * 0.9} strokeDasharray="3,3" />
            )}

            {/* ======================================================== */}
            {/* 1. VISTA FRONTAL (X = 0 hasta cabW)                       */}
            {/* ======================================================== */}
            <g>
              <rect x={0} y={0} width={cabW} height={bodyH} fill="#ffffff" stroke="#0f172a" strokeWidth={strokeElev * 1.5} />
              
              {/* Perfiles Gola L y Gola C en Vista Frontal */}
              {isBaseGola && (
                <g>
                  <rect x={0} y={0} width={cabW} height={35} fill={golaColorHex} stroke="#0f172a" strokeWidth={strokeElev * 0.8} />
                  <text x={cabW / 2} y={23} fontSize={Math.max(14, fSizeElev * 0.42)} fill={kState.golaSystem === 'black' ? '#ffffff' : '#0f172a'} fontWeight="bold" textAnchor="middle" fontFamily="monospace">RIEL GOLA L (CONTINUO)</text>
                </g>
              )}
              {hasGolaC && (
                <g>
                  <rect x={0} y={golaCY_lat - 20} width={cabW} height={40} fill={golaColorHex} stroke="#0f172a" strokeWidth={strokeElev * 0.8} />
                  <text x={cabW / 2} y={golaCY_lat + 6} fontSize={Math.max(14, fSizeElev * 0.42)} fill={kState.golaSystem === 'black' ? '#ffffff' : '#0f172a'} fontWeight="bold" textAnchor="middle" fontFamily="monospace">RIEL GOLA C (CONTINUO)</text>
                </g>
              )}
              {legsH > 0 && (
                <g>
                  <rect x={15} y={bodyH} width={cabW - 30} height={legsH} fill="#e2e8f0" stroke="#475569" strokeWidth={strokeElev} />
                  <rect x={35} y={bodyH} width={25} height={legsH} fill="#94a3b8" />
                  <rect x={cabW - 60} y={bodyH} width={25} height={legsH} fill="#94a3b8" />
                  <text x={cabW / 2} y={bodyH + legsH * 0.65} fontSize={Math.max(18, fSizeElev * 0.55)} fill="#475569" fontWeight="bold" textAnchor="middle">ZÓCALO H={legsH}</text>
                </g>
              )}

              {/* Frentes / Puertas / Cajones según tipología exacta */}
              {isCornerBlind && blindCornerDims ? (
                (() => {
                  const yDoorT = isBaseGola ? 35 : 0;
                  const doorHDraw = bodyH - yDoorT;
                  const doorMidY = yDoorT + doorHDraw / 2;
                  const isRightHinge = blindCornerDims.hingeSide === 'right';
                  const returnLineX = blindCornerDims.isBlindRight
                    ? blindCornerDims.blindStartX
                    : (blindCornerDims.blindStartX + blindCornerDims.blindWMm);

                  return (
                    <g>
                      {/* Zona Ciega (Panel Ciego embutido) */}
                      <rect
                        x={blindCornerDims.blindStartX}
                        y={yDoorT}
                        width={blindCornerDims.blindWMm}
                        height={doorHDraw}
                        fill="#f1f5f9"
                        stroke="#334155"
                        strokeWidth={strokeElev}
                      />
                      <line
                        x1={blindCornerDims.blindStartX}
                        y1={yDoorT}
                        x2={blindCornerDims.blindStartX + blindCornerDims.blindWMm}
                        y2={bodyH}
                        stroke="#cbd5e1"
                        strokeWidth={strokeElev * 0.7}
                        strokeDasharray="8,6"
                      />
                      <line
                        x1={blindCornerDims.blindStartX + blindCornerDims.blindWMm}
                        y1={yDoorT}
                        x2={blindCornerDims.blindStartX}
                        y2={bodyH}
                        stroke="#cbd5e1"
                        strokeWidth={strokeElev * 0.7}
                        strokeDasharray="8,6"
                      />
                      <text
                        x={blindCornerDims.blindStartX + blindCornerDims.blindWMm / 2}
                        y={doorMidY - 8}
                        fontSize={Math.max(24, Math.round(fSizeElev * 0.44))}
                        fill="#475569"
                        stroke="#f1f5f9"
                        strokeWidth={strokeElev * 2}
                        paintOrder="stroke fill"
                        fontWeight="900"
                        fontFamily="monospace"
                        textAnchor="middle"
                      >
                        PANEL CIEGO
                      </text>
                      <text
                        x={blindCornerDims.blindStartX + blindCornerDims.blindWMm / 2}
                        y={doorMidY + Math.max(26, Math.round(fSizeElev * 0.42))}
                        fontSize={Math.max(22, Math.round(fSizeElev * 0.38))}
                        fill="#64748b"
                        stroke="#f1f5f9"
                        strokeWidth={strokeElev * 2}
                        paintOrder="stroke fill"
                        fontWeight="800"
                        fontFamily="monospace"
                        textAnchor="middle"
                      >
                        {blindCornerDims.blindWMm} mm
                      </text>

                      {/* Escuadra Esquinero - Ala Frontal + arista vertical de Ala Retorno */}
                      <rect
                        x={blindCornerDims.fillerStartX}
                        y={yDoorT}
                        width={blindCornerDims.fillerFrontMm}
                        height={doorHDraw}
                        fill="#fff7ed"
                        stroke="#ea580c"
                        strokeWidth={strokeElev * 1.1}
                      />
                      <line
                        x1={returnLineX}
                        y1={yDoorT}
                        x2={returnLineX}
                        y2={bodyH}
                        stroke="#c2410c"
                        strokeWidth={strokeElev * 2.2}
                      />
                      {blindCornerDims.fillerFrontMm >= 45 && (
                        <text
                          x={blindCornerDims.fillerStartX + blindCornerDims.fillerFrontMm / 2}
                          y={doorMidY}
                          fontSize={Math.max(20, Math.round(fSizeElev * 0.34))}
                          fill="#c2410c"
                          fontWeight="900"
                          fontFamily="monospace"
                          textAnchor="middle"
                          transform={`rotate(-90 ${blindCornerDims.fillerStartX + blindCornerDims.fillerFrontMm / 2} ${doorMidY})`}
                        >
                          ESCUADRA {blindCornerDims.fillerFrontMm}
                        </text>
                      )}

                      {/* Puerta Frontal Batiente */}
                      <rect
                        x={blindCornerDims.doorStartX}
                        y={yDoorT}
                        width={blindCornerDims.doorDrawWMm}
                        height={doorHDraw}
                        fill="#ffffff"
                        stroke="#0f172a"
                        strokeWidth={strokeElev * 1.2}
                      />
                      {isRightHinge ? (
                        <path
                          d={`M ${blindCornerDims.doorStartX + blindCornerDims.doorDrawWMm} ${yDoorT} L ${blindCornerDims.doorStartX} ${doorMidY} L ${blindCornerDims.doorStartX + blindCornerDims.doorDrawWMm} ${bodyH}`}
                          fill="none"
                          stroke="#c026d3"
                          strokeWidth={strokeElev * 0.9}
                          strokeDasharray="6,5"
                        />
                      ) : (
                        <path
                          d={`M ${blindCornerDims.doorStartX} ${yDoorT} L ${blindCornerDims.doorStartX + blindCornerDims.doorDrawWMm} ${doorMidY} L ${blindCornerDims.doorStartX} ${bodyH}`}
                          fill="none"
                          stroke="#c026d3"
                          strokeWidth={strokeElev * 0.9}
                          strokeDasharray="6,5"
                        />
                      )}
                      <text
                        x={blindCornerDims.doorStartX + blindCornerDims.doorDrawWMm / 2}
                        y={doorMidY + Math.max(10, Math.round(fSizeElev * 0.15))}
                        fontSize={Math.max(22, Math.round(fSizeElev * 0.38))}
                        fill="#a21caf"
                        stroke="#ffffff"
                        strokeWidth={strokeElev * 2}
                        paintOrder="stroke fill"
                        fontWeight="900"
                        fontFamily="monospace"
                        textAnchor="middle"
                      >
                        PTA {blindCornerDims.doorWMm}
                      </text>
                    </g>
                  );
                })()
              ) : cab.variant === '4_drawers' ? (
                isBaseGola ? (
                  <g>
                    {/* Cajón 1 (Superior) */}
                    <text x={cabW / 2} y={35 + drH_4dr * 0.6} fontSize={Math.max(15, fSizeElev * 0.45)} fill="#475569" fontWeight="bold" textAnchor="middle" fontFamily="monospace">Cajón 1</text>
                    
                    {/* Línea divisoria Cajón 1 / Cajón 2 */}
                    <line x1={0} y1={35 + drH_4dr} x2={cabW} y2={35 + drH_4dr} stroke="#0f172a" strokeWidth={strokeElev * 0.8} />
                    
                    {/* Cajón 2 */}
                    <text x={cabW / 2} y={35 + drH_4dr * 1.6} fontSize={Math.max(15, fSizeElev * 0.45)} fill="#475569" fontWeight="bold" textAnchor="middle" fontFamily="monospace">Cajón 2</text>
                    
                    {/* Gola C se ubica entre 35 + drH_4dr*2 y 35 + drH_4dr*2 + 40 */}
                    
                    {/* Cajón 3 */}
                    <text x={cabW / 2} y={35 + drH_4dr * 2 + 40 + drH_4dr * 0.6} fontSize={Math.max(15, fSizeElev * 0.45)} fill="#475569" fontWeight="bold" textAnchor="middle" fontFamily="monospace">Cajón 3</text>
                    
                    {/* Línea divisoria Cajón 3 / Cajón 4 */}
                    <line x1={0} y1={35 + drH_4dr * 3 + 40} x2={cabW} y2={35 + drH_4dr * 3 + 40} stroke="#0f172a" strokeWidth={strokeElev * 0.8} />
                    
                    {/* Cajón 4 (Inferior) */}
                    <text x={cabW / 2} y={35 + drH_4dr * 3 + 40 + (bodyH - (35 + drH_4dr * 3 + 40)) * 0.6} fontSize={Math.max(15, fSizeElev * 0.45)} fill="#475569" fontWeight="bold" textAnchor="middle" fontFamily="monospace">Cajón 4</text>
                  </g>
                ) : (
                  Array.from({ length: 4 }).map((_, di) => {
                    const dy = (bodyH / 4) * di;
                    const dh = bodyH / 4;
                    return (
                      <g key={di}>
                        {di > 0 && <line x1={0} y1={dy} x2={cabW} y2={dy} stroke="#0f172a" strokeWidth={strokeElev * 0.8} />}
                        <text x={cabW / 2} y={dy + dh * 0.6} fontSize={Math.max(16, fSizeElev * 0.48)} fill="#64748b" textAnchor="middle" fontFamily="monospace">Cajón {di + 1}</text>
                      </g>
                    );
                  })
                )
              ) : cab.variant === '2_pot_drawers' || cab.variant === 'sink_u_drawer' ? (
                isBaseGola ? (
                  <g>
                    {/* Ollero 1 (Superior) */}
                    <text x={cabW / 2} y={35 + drH_2pot * 0.58} fontSize={Math.max(16, fSizeElev * 0.48)} fill="#475569" fontWeight="bold" textAnchor="middle" fontFamily="monospace">Cajón Ollero 1</text>
                    
                    {/* Gola C se ubica entre 35 + drH_2pot y 35 + drH_2pot + 40 */}
                    
                    {/* Ollero 2 (Inferior) */}
                    <text x={cabW / 2} y={35 + drH_2pot + 40 + (bodyH - (35 + drH_2pot + 40)) * 0.58} fontSize={Math.max(16, fSizeElev * 0.48)} fill="#475569" fontWeight="bold" textAnchor="middle" fontFamily="monospace">Cajón Ollero 2</text>
                  </g>
                ) : (
                  <g>
                    <line x1={0} y1={bodyH / 2} x2={cabW} y2={bodyH / 2} stroke="#0f172a" strokeWidth={strokeElev * 0.8} />
                    <text x={cabW / 2} y={bodyH * 0.28} fontSize={Math.max(16, fSizeElev * 0.48)} fill="#64748b" textAnchor="middle" fontFamily="monospace">Cajón Ollero 1</text>
                    <text x={cabW / 2} y={bodyH * 0.78} fontSize={Math.max(16, fSizeElev * 0.48)} fill="#64748b" textAnchor="middle" fontFamily="monospace">Cajón Ollero 2</text>
                  </g>
                )
              ) : (cab.variant === 'base_cooktop_3_drawers' || cab.variant === 'cooktop_3_drawers') ? (
                isBaseGola ? (
                  (() => {
                    const topDrH = Math.round(golaAvailH * 0.25);
                    return (
                      <g>
                        <rect x={0} y={35} width={cabW} height={topDrH} fill="#f1f5f9" stroke="#0f172a" strokeWidth={strokeElev * 0.8} />
                        <text x={cabW / 2} y={35 + topDrH * 0.6} fontSize={Math.max(12, fSizeElev * 0.38)} fill="#0f172a" fontWeight="bold" textAnchor="middle" fontFamily="monospace">FRENTE FIJO ENCIMERA</text>
                        <line x1={0} y1={35 + topDrH} x2={cabW} y2={35 + topDrH} stroke="#0f172a" strokeWidth={strokeElev * 0.8} />
                        <text x={cabW / 2} y={35 + topDrH * 1.6} fontSize={Math.max(15, fSizeElev * 0.45)} fill="#475569" fontWeight="bold" textAnchor="middle" fontFamily="monospace">Cajón 2</text>
                        <text x={cabW / 2} y={35 + topDrH * 2 + 40 + (bodyH - (35 + topDrH * 2 + 40)) * 0.58} fontSize={Math.max(16, fSizeElev * 0.48)} fill="#475569" fontWeight="bold" textAnchor="middle" fontFamily="monospace">Cajón Ollero</text>
                      </g>
                    );
                  })()
                ) : (
                  <g>
                    <rect x={0} y={0} width={cabW} height={bodyH * 0.25} fill="#f1f5f9" stroke="#0f172a" strokeWidth={strokeElev * 0.8} />
                    <line x1={0} y1={bodyH * 0.25} x2={cabW} y2={bodyH * 0.25} stroke="#0f172a" strokeWidth={strokeElev * 0.8} />
                    <line x1={0} y1={bodyH * 0.5} x2={cabW} y2={bodyH * 0.5} stroke="#0f172a" strokeWidth={strokeElev * 0.8} />
                    <text x={cabW / 2} y={bodyH * 0.15} fontSize={Math.max(12, fSizeElev * 0.38)} fill="#0f172a" fontWeight="bold" textAnchor="middle" fontFamily="monospace">FRENTE FIJO ENCIMERA</text>
                    <text x={cabW / 2} y={bodyH * 0.40} fontSize={Math.max(14, fSizeElev * 0.42)} fill="#64748b" textAnchor="middle" fontFamily="monospace">Cajón 2</text>
                    <text x={cabW / 2} y={bodyH * 0.78} fontSize={Math.max(16, fSizeElev * 0.48)} fill="#64748b" textAnchor="middle" fontFamily="monospace">Cajón Ollero</text>
                  </g>
                )
              ) : cab.variant === '2_drawers_1_pot' ? (
                isBaseGola ? (
                  (() => {
                    const topDrH = Math.round(golaAvailH * 0.25);
                    return (
                      <g>
                        <text x={cabW / 2} y={35 + topDrH * 0.6} fontSize={Math.max(15, fSizeElev * 0.45)} fill="#475569" fontWeight="bold" textAnchor="middle" fontFamily="monospace">Cajón 1</text>
                        <line x1={0} y1={35 + topDrH} x2={cabW} y2={35 + topDrH} stroke="#0f172a" strokeWidth={strokeElev * 0.8} />
                        <text x={cabW / 2} y={35 + topDrH * 1.6} fontSize={Math.max(15, fSizeElev * 0.45)} fill="#475569" fontWeight="bold" textAnchor="middle" fontFamily="monospace">Cajón 2</text>
                        <text x={cabW / 2} y={35 + topDrH * 2 + 40 + (bodyH - (35 + topDrH * 2 + 40)) * 0.58} fontSize={Math.max(16, fSizeElev * 0.48)} fill="#475569" fontWeight="bold" textAnchor="middle" fontFamily="monospace">Cajón Ollero</text>
                      </g>
                    );
                  })()
                ) : (
                  <g>
                    <line x1={0} y1={bodyH * 0.25} x2={cabW} y2={bodyH * 0.25} stroke="#0f172a" strokeWidth={strokeElev * 0.8} />
                    <line x1={0} y1={bodyH * 0.5} x2={cabW} y2={bodyH * 0.5} stroke="#0f172a" strokeWidth={strokeElev * 0.8} />
                    <text x={cabW / 2} y={bodyH * 0.15} fontSize={Math.max(14, fSizeElev * 0.42)} fill="#64748b" textAnchor="middle" fontFamily="monospace">Cajón 1</text>
                    <text x={cabW / 2} y={bodyH * 0.40} fontSize={Math.max(14, fSizeElev * 0.42)} fill="#64748b" textAnchor="middle" fontFamily="monospace">Cajón 2</text>
                    <text x={cabW / 2} y={bodyH * 0.78} fontSize={Math.max(16, fSizeElev * 0.48)} fill="#64748b" textAnchor="middle" fontFamily="monospace">Cajón Ollero</text>
                  </g>
                )
              ) : cab.variant === '3_drawers_veggie' || cab.variant === 'base_3_drawers_veggie' ? (
                (() => {
                  const y1 = Math.round(bodyH * 0.24);
                  const y2 = Math.round(bodyH * 0.57);
                  const cutW = Math.min(360, Math.max(200, Math.round(cabW * 0.55)));
                  const cutH = 70;
                  const cutX = (cabW - cutW) / 2;
                  const rx = cutH / 2;
                  return (
                    <g>
                      <line x1={0} y1={y1} x2={cabW} y2={y1} stroke="#0f172a" strokeWidth={strokeElev * 0.8} />
                      <line x1={0} y1={y2} x2={cabW} y2={y2} stroke="#0f172a" strokeWidth={strokeElev * 0.8} />
                      
                      {/* Ranura Cajón Superior */}
                      <rect x={cutX} y={y1 / 2 - cutH / 2} width={cutW} height={cutH} rx={rx} ry={rx} fill="#f1f5f9" stroke="#0f172a" strokeWidth={strokeElev * 0.7} />
                      <text x={cabW / 2} y={y1 / 2 + 5} fontSize={Math.max(12, fSizeElev * 0.36)} fill="#475569" fontWeight="bold" textAnchor="middle" fontFamily="monospace">VERDULERO SUP</text>
                      
                      {/* Ranura Cajón Medio */}
                      <rect x={cutX} y={y1 + (y2 - y1) / 2 - cutH / 2} width={cutW} height={cutH} rx={rx} ry={rx} fill="#f1f5f9" stroke="#0f172a" strokeWidth={strokeElev * 0.7} />
                      <text x={cabW / 2} y={y1 + (y2 - y1) / 2 + 5} fontSize={Math.max(12, fSizeElev * 0.36)} fill="#475569" fontWeight="bold" textAnchor="middle" fontFamily="monospace">VERDULERO MED</text>
                      
                      {/* Ranura Cajón Inferior */}
                      <rect x={cutX} y={y2 + (bodyH - y2) / 2 - cutH / 2} width={cutW} height={cutH} rx={rx} ry={rx} fill="#f1f5f9" stroke="#0f172a" strokeWidth={strokeElev * 0.7} />
                      <text x={cabW / 2} y={y2 + (bodyH - y2) / 2 + 5} fontSize={Math.max(12, fSizeElev * 0.36)} fill="#475569" fontWeight="bold" textAnchor="middle" fontFamily="monospace">VERDULERO INF</text>
                    </g>
                  );
                })()
              ) : cab.variant === '1_door_1_drawer' ? (
                isBaseGola ? (
                  <g>
                    {/* Cajón Superior */}
                    <text x={cabW / 2} y={35 + drH_1d1dr * 0.6} fontSize={Math.max(15, fSizeElev * 0.45)} fill="#475569" fontWeight="bold" textAnchor="middle" fontFamily="monospace">Cajón 1</text>
                    
                    {/* Gola C se ubica entre 35 + drH_1d1dr y 35 + drH_1d1dr + 40 */}
                    
                    {/* Puerta Inferior con diagonal de apertura (Base en bisagras izq, vértice en tirador der) */}
                    {(() => {
                      const yDoorT = 35 + drH_1d1dr + 40;
                      const yDoorMid = (yDoorT + bodyH) / 2;
                      return (
                        <g>
                          <path d={`M 0 ${yDoorT} L ${cabW} ${yDoorMid} L 0 ${bodyH}`} fill="none" stroke="#c026d3" strokeWidth={strokeElev * 0.8} strokeDasharray="4,4" />
                          <text x={cabW / 2} y={yDoorMid + 6} fontSize={Math.max(15, fSizeElev * 0.45)} fill="#c026d3" fontWeight="bold" textAnchor="middle" fontFamily="monospace">Puerta</text>
                        </g>
                      );
                    })()}
                  </g>
                ) : (
                  (() => {
                    const drwH = Math.round((bodyH - 15) / 4);
                    return (
                      <g>
                        <line x1={0} y1={drwH} x2={cabW} y2={drwH} stroke="#0f172a" strokeWidth={strokeElev * 0.8} />
                        <text x={cabW / 2} y={drwH * 0.6} fontSize={Math.max(15, fSizeElev * 0.45)} fill="#64748b" textAnchor="middle" fontFamily="monospace">Cajón 1</text>
                        <path d={`M 0 ${drwH} L ${cabW} ${(drwH + bodyH) / 2} L 0 ${bodyH}`} fill="none" stroke="#c026d3" strokeWidth={strokeElev * 0.8} strokeDasharray="4,4" />
                      </g>
                    );
                  })()
                )
              ) : cab.variant === 'spice_rack' ? (
                <g>
                  <text x={cabW / 2} y={bodyH / 2} fontSize={Math.max(12, fSizeElev * 0.35)} fill="#ea580c" fontWeight="bold" textAnchor="middle" fontFamily="monospace" transform={`rotate(-90 ${cabW / 2} ${bodyH / 2})`}>ESPECIERO EXTRAÍBLE</text>
                </g>
              ) : cab.variant === 'wall_hood_new_flow' ? (
                (() => {
                  const visorH = 40;
                  const yLipTop = bodyH - visorH;
                  const yDoorMid = yLipTop / 2;
                  return (
                    <g>
                      {/* Visera frontal inferior de acero inoxidable de 40mm */}
                      <rect x={0} y={yLipTop} width={cabW} height={visorH} fill="#cbd5e1" stroke="#0f172a" strokeWidth={strokeElev * 0.9} />
                      <line x1={cabW * 0.15} y1={yLipTop + 10} x2={cabW * 0.85} y2={yLipTop + 10} stroke="#475569" strokeWidth={strokeElev * 0.7} strokeDasharray="6,3" />
                      <text x={cabW / 2} y={yLipTop + 26} fontSize={Math.max(12, fSizeElev * 0.35)} fill="#334155" fontWeight="bold" textAnchor="middle" fontFamily="monospace">CAMPANA NEW FLOW 60</text>
                      
                      {/* 2 Puertas Batientes (cubren la campana desde arriba hasta la visera inferior de 40mm) */}
                      <line x1={cabW / 2} y1={0} x2={cabW / 2} y2={yLipTop} stroke="#0f172a" strokeWidth={strokeElev} />
                      <path d={`M 0 0 L ${cabW / 2} ${yDoorMid} L 0 ${yLipTop}`} fill="none" stroke="#c026d3" strokeWidth={strokeElev * 0.8} strokeDasharray="4,4" />
                      <path d={`M ${cabW} 0 L ${cabW / 2} ${yDoorMid} L ${cabW} ${yLipTop}`} fill="none" stroke="#c026d3" strokeWidth={strokeElev * 0.8} strokeDasharray="4,4" />
                    </g>
                  );
                })()
              ) : (cab.variant === 'wall_over_fridge' && cab.overFridgeFrontType === 'lift_up') ? (
                <g>
                  <path d={`M 0 ${bodyH} L ${cabW / 2} 0 L ${cabW} ${bodyH}`} fill="none" stroke="#c026d3" strokeWidth={strokeElev * 0.8} strokeDasharray="4,4" />
                </g>
              ) : cab.variant === '2_doors' || cab.variant === 'wall_2_doors' || cab.variant === 'tall_2_doors' || cab.variant === 'base_sink_2_doors' || cab.variant === 'sink_2_doors' || (cab.variant === 'wall_over_fridge' && cab.overFridgeFrontType !== 'lift_up') ? (
                (() => {
                  const yDoorT = isBaseGola ? 35 : 0;
                  const yDoorMid = (yDoorT + bodyH) / 2;
                  return (
                    <g>
                      <line x1={cabW / 2} y1={yDoorT} x2={cabW / 2} y2={bodyH} stroke="#0f172a" strokeWidth={strokeElev} />
                      <path d={`M 0 ${yDoorT} L ${cabW / 2} ${yDoorMid} L 0 ${bodyH}`} fill="none" stroke="#c026d3" strokeWidth={strokeElev * 0.8} strokeDasharray="4,4" />
                      <path d={`M ${cabW} ${yDoorT} L ${cabW / 2} ${yDoorMid} L ${cabW} ${bodyH}`} fill="none" stroke="#c026d3" strokeWidth={strokeElev * 0.8} strokeDasharray="4,4" />
                    </g>
                  );
                })()
              ) : (cab.variant === 'tall_oven_micro' || cab.variant === 'tall_oven_vent' || (cab.variant && cab.variant.includes('oven'))) ? (
                (() => {
                  // Torre Horno + Microondas: 4 zonas verticales (de abajo hacia arriba)
                  // bodyH es la altura del cuerpo en mm (ej. 2050mm)
                  // En SVG: Y=0 es el techo del cuerpo, Y=bodyH es el fondo/base del cuerpo
                  const baseH = (cab.variant === 'tall_oven_micro') ? 600 : 700; // 60cm en tall_oven_micro
                  const ovenH = 600; // 60cm nicho horno
                  const microH = 380; // 38cm nicho microondas
                  const yBaseTop = Math.max(0, bodyH - baseH); // Cota superior de la puerta inferior / gavetas
                  const yOvenTop = Math.max(0, yBaseTop - ovenH); // Cota superior del nicho de horno
                  const yMicroTop = Math.max(0, yOvenTop - microH); // Cota superior del nicho microondas
                  const topDoorH = yMicroTop; // Altura restante puerta superior

                  return (
                    <g>
                      {/* 1. Zona Inferior (Puerta o 2 Gavetas Caceroleras) */}
                      {cab.towerLowerType === 'drawers' ? (
                        (() => {
                          const singleDrawerH = baseH / 2;
                          const yDrawerSplit = bodyH - singleDrawerH;
                          return (
                            <g>
                              <line x1={0} y1={yBaseTop} x2={cabW} y2={yBaseTop} stroke="#0f172a" strokeWidth={strokeElev} />
                              <line x1={0} y1={yDrawerSplit} x2={cabW} y2={yDrawerSplit} stroke="#0f172a" strokeWidth={strokeElev} />
                              <line x1={cabW * 0.25} y1={yDrawerSplit + singleDrawerH / 2} x2={cabW * 0.75} y2={yDrawerSplit + singleDrawerH / 2} stroke="#3b82f6" strokeWidth={strokeElev * 1.5} />
                              <line x1={cabW * 0.25} y1={yBaseTop + singleDrawerH / 2} x2={cabW * 0.75} y2={yBaseTop + singleDrawerH / 2} stroke="#3b82f6" strokeWidth={strokeElev * 1.5} />
                              <text x={cabW / 2} y={yDrawerSplit + singleDrawerH / 2 - 6} fontSize={Math.max(11, fSizeElev * 0.34)} fill="#2563eb" fontWeight="bold" textAnchor="middle" fontFamily="monospace">Cacerolero 1 (30cm)</text>
                              <text x={cabW / 2} y={yBaseTop + singleDrawerH / 2 - 6} fontSize={Math.max(11, fSizeElev * 0.34)} fill="#2563eb" fontWeight="bold" textAnchor="middle" fontFamily="monospace">Cacerolero 2 (30cm)</text>
                            </g>
                          );
                        })()
                      ) : (
                        <g>
                          <line x1={0} y1={yBaseTop} x2={cabW} y2={yBaseTop} stroke="#0f172a" strokeWidth={strokeElev} />
                          <path d={`M 0 ${(yBaseTop + bodyH) / 2} L ${cabW} ${yBaseTop} L ${cabW} ${bodyH} Z`} fill="none" stroke="#c026d3" strokeWidth={strokeElev * 0.8} strokeDasharray="4,4" />
                          <text x={cabW / 2} y={(yBaseTop + bodyH) / 2 + 5} fontSize={Math.max(13, fSizeElev * 0.38)} fill="#c026d3" fontWeight="bold" textAnchor="middle" fontFamily="monospace">Puerta Base</text>
                        </g>
                      )}

                      {/* 2. Nicho Horno Empotrado (60cm) */}
                      <rect x={12} y={yOvenTop + 8} width={cabW - 24} height={ovenH - 16} fill="#f1f5f9" stroke="#0f172a" strokeWidth={strokeElev * 0.8} />
                      <line x1={0} y1={yOvenTop} x2={cabW} y2={yOvenTop} stroke="#0f172a" strokeWidth={strokeElev} />
                      <text x={cabW / 2} y={yOvenTop + ovenH / 2 + 4} fontSize={Math.max(12, fSizeElev * 0.36)} fill="#ea580c" fontWeight="bold" textAnchor="middle" fontFamily="monospace">HORNO EMPOTRADO (60cm)</text>

                      {/* 3. Nicho Microondas (38cm) */}
                      <rect x={12} y={yMicroTop + 8} width={cabW - 24} height={microH - 16} fill="#f8fafc" stroke="#0f172a" strokeWidth={strokeElev * 0.8} />
                      <line x1={0} y1={yMicroTop} x2={cabW} y2={yMicroTop} stroke="#0f172a" strokeWidth={strokeElev} />
                      <text x={cabW / 2} y={yMicroTop + microH / 2 + 4} fontSize={Math.max(12, fSizeElev * 0.36)} fill="#0284c7" fontWeight="bold" textAnchor="middle" fontFamily="monospace">MICROONDAS (38cm)</text>

                      {/* 4. Puerta Superior */}
                      {topDoorH > 40 && (
                        <>
                          <path d={`M 0 ${topDoorH / 2} L ${cabW} 0 L ${cabW} ${topDoorH} Z`} fill="none" stroke="#c026d3" strokeWidth={strokeElev * 0.8} strokeDasharray="4,4" />
                          <text x={cabW / 2} y={topDoorH / 2 + 5} fontSize={Math.max(13, fSizeElev * 0.38)} fill="#c026d3" fontWeight="bold" textAnchor="middle" fontFamily="monospace">Puerta Superior</text>
                        </>
                      )}
                    </g>
                  );
                })()
              ) : (cab.variant === 'tall_terminal_shelves' || cab.variant === 'tall_open') ? (
                (() => {
                  const shelfCount = cab.shelvesCount ?? 5;
                  const step = bodyH / (shelfCount + 1);
                  return (
                    <g>
                      {Array.from({ length: shelfCount }).map((_, sIdx) => {
                        const yS = (sIdx + 1) * step;
                        return (
                          <g key={`term-shelf-${sIdx}`}>
                            <line x1={0} y1={yS} x2={cabW} y2={yS} stroke="#0f172a" strokeWidth={strokeElev * 1.2} />
                            <text x={cabW / 2} y={yS - 6} fontSize={Math.max(10, fSizeElev * 0.32)} fill="#0284c7" fontWeight="bold" textAnchor="middle" fontFamily="monospace">
                              Repisa {sIdx + 1}
                            </text>
                          </g>
                        );
                      })}
                      <text x={cabW / 2} y={bodyH - 12} fontSize={Math.max(11, fSizeElev * 0.36)} fill="#d97706" fontWeight="900" textAnchor="middle" fontFamily="monospace">
                        NICHOS ABIERTOS
                      </text>
                    </g>
                  );
                })()
              ) : (cab.variant === 'tall_1_door' || (cab.variant && (cab.variant.includes('1_door') || cab.variant.includes('larga')))) ? (
                <g>
                  {/* Despensa 1 Puerta Larga completa (Base en bisagras izq, vértice en tirador der) */}
                  <path d={`M 0 0 L ${cabW} ${bodyH / 2} L 0 ${bodyH}`} fill="none" stroke="#c026d3" strokeWidth={strokeElev * 0.8} strokeDasharray="4,4" />
                  <text x={cabW / 2} y={bodyH / 2 + 6} fontSize={Math.max(14, fSizeElev * 0.42)} fill="#c026d3" fontWeight="bold" textAnchor="middle" fontFamily="monospace">Puerta Larga</text>
                </g>
              ) : isTall ? (
                // Despensa 2 Puertas Partidas (Corte a 70cm)
                (() => {
                  const isGola = kState.golaSystem !== 'none';
                  const baseH = 700;
                  const golaDrop = isGola ? 35 : 0;
                  const ySplit = Math.max(0, bodyH - baseH);
                  const yLowerDoorTop = ySplit + golaDrop;
                  return (
                    <g stroke="#0f172a" strokeWidth="0.7">
                      {isGola && (
                        <rect
                          x={0}
                          y={ySplit}
                          width={cabW}
                          height={35}
                          fill={kState.golaSystem === 'black' ? '#18181b' : '#cbd5e1'}
                          stroke="#0f172a"
                          strokeWidth={strokeElev * 0.8}
                        />
                      )}
                      <line x1={0} y1={yLowerDoorTop} x2={cabW} y2={yLowerDoorTop} strokeWidth={strokeElev} />
                      <path d={`M 0 ${yLowerDoorTop} L ${cabW} ${(yLowerDoorTop + bodyH) / 2} L 0 ${bodyH}`} fill="none" stroke="#c026d3" strokeWidth={strokeElev * 0.8} strokeDasharray="4,4" />
                      <path d={`M 0 0 L ${cabW} ${ySplit / 2} L 0 ${ySplit}`} fill="none" stroke="#c026d3" strokeWidth={strokeElev * 0.8} strokeDasharray="4,4" />
                      <text x={cabW / 2} y={(yLowerDoorTop + bodyH) / 2 + 5} fontSize={Math.max(13, fSizeElev * 0.38)} fill="#c026d3" fontWeight="bold" textAnchor="middle" fontFamily="monospace">Puerta Inferior</text>
                      <text x={cabW / 2} y={ySplit / 2 + 5} fontSize={Math.max(13, fSizeElev * 0.38)} fill="#c026d3" fontWeight="bold" textAnchor="middle" fontFamily="monospace">Puerta Superior</text>
                    </g>
                  );
                })()
              ) : (
                (() => {
                  const yDoorT = isBaseGola ? 35 : 0;
                  const yDoorMid = (yDoorT + bodyH) / 2;
                  return (
                    <path d={`M 0 ${yDoorT} L ${cabW} ${yDoorMid} L 0 ${bodyH}`} fill="none" stroke="#c026d3" strokeWidth={strokeElev * 0.8} strokeDasharray="4,4" />
                  );
                })()
              )}

              {/* Tiradores Técnicos en Vista Frontal (cuando no sea Gola) */}
              {!isBaseGola && kState.golaSystem === 'none' && (() => {
                const hConfig = cab.handleConfig || kState.handleConfig;
                if (!hConfig || hConfig.model === 'none') return null;
                const hLen = hConfig.lengthMm || 128;
                const hThick = 14;
                const hColor = hConfig.color === 'black' ? '#09090b' : (hConfig.color === 'gold' ? '#b45309' : '#334155');
                const isUpperCab = cab.type === 'wall';
                const vHandleY = cab.variant === 'wall_hood_new_flow' ? (bodyH - 40 - 45 - hLen) : (isUpperCab ? (bodyH - 45 - hLen) : 45);

                if (cab.variant === '4_drawers') {
                  const dH = bodyH / 4;
                  return (
                    <g key="front-handles">
                      {[0, 1, 2, 3].map(di => (
                        <rect
                          key={`drw-h-${di}`}
                          x={cabW / 2 - hLen / 2}
                          y={di * dH + dH * 0.35 - hThick / 2}
                          width={hLen}
                          height={hThick}
                          rx={2}
                          fill={hColor}
                          stroke="#0f172a"
                          strokeWidth={strokeElev * 0.6}
                        />
                      ))}
                    </g>
                  );
                } else if (cab.variant === '2_pot_drawers' || cab.variant === 'sink_u_drawer') {
                  const dH = bodyH / 2;
                  return (
                    <g key="front-handles">
                      {[0, 1].map(di => (
                        <rect
                          key={`pot-h-${di}`}
                          x={cabW / 2 - hLen / 2}
                          y={di * dH + dH * 0.35 - hThick / 2}
                          width={hLen}
                          height={hThick}
                          rx={2}
                          fill={hColor}
                          stroke="#0f172a"
                          strokeWidth={strokeElev * 0.6}
                        />
                      ))}
                    </g>
                  );
                } else if (cab.variant === '2_drawers_1_pot') {
                  const dH_top = bodyH * 0.25;
                  const dH_bot = bodyH * 0.5;
                  const handleYs = [
                    dH_top * 0.35 - hThick / 2,
                    dH_top + dH_top * 0.35 - hThick / 2,
                    dH_top * 2 + dH_bot * 0.35 - hThick / 2
                  ];
                  return (
                    <g key="front-handles">
                      {handleYs.map((hy, di) => (
                        <rect
                          key={`pot-h-${di}`}
                          x={cabW / 2 - hLen / 2}
                          y={hy}
                          width={hLen}
                          height={hThick}
                          rx={2}
                          fill={hColor}
                          stroke="#0f172a"
                          strokeWidth={strokeElev * 0.6}
                        />
                      ))}
                    </g>
                  );
                } else if (cab.variant === '1_door_1_drawer') {
                  const drwH = Math.round((bodyH - 15) / 4);
                  return (
                    <g key="front-handles">
                      <rect
                        x={cabW / 2 - hLen / 2}
                        y={drwH * 0.35 - hThick / 2}
                        width={hLen}
                        height={hThick}
                        rx={2}
                        fill={hColor}
                        stroke="#0f172a"
                        strokeWidth={strokeElev * 0.6}
                      />
                      <rect
                        x={cabW - 45 - hThick}
                        y={drwH + 45}
                        width={hThick}
                        height={hLen}
                        rx={2}
                        fill={hColor}
                        stroke="#0f172a"
                        strokeWidth={strokeElev * 0.6}
                      />
                    </g>
                  );
                } else if (cab.variant === '2_doors' || cab.variant === 'wall_2_doors' || cab.variant === 'tall_2_doors' || cab.variant === 'wall_hood_new_flow' || (cab.variant === 'wall_over_fridge' && cab.overFridgeFrontType !== 'lift_up')) {
                  return (
                    <g key="front-handles">
                      <rect
                        x={cabW / 2 - 25 - hThick}
                        y={vHandleY}
                        width={hThick}
                        height={hLen}
                        rx={2}
                        fill={hColor}
                        stroke="#0f172a"
                        strokeWidth={strokeElev * 0.6}
                      />
                      <rect
                        x={cabW / 2 + 25}
                        y={vHandleY}
                        width={hThick}
                        height={hLen}
                        rx={2}
                        fill={hColor}
                        stroke="#0f172a"
                        strokeWidth={strokeElev * 0.6}
                      />
                    </g>
                  );
                } else if (isTall) {
                  return (
                    <g key="front-handles">
                      <rect
                        x={cabW - 45 - hThick}
                        y={Math.round(bodyH * 0.45)}
                        width={hThick}
                        height={hLen}
                        rx={2}
                        fill={hColor}
                        stroke="#0f172a"
                        strokeWidth={strokeElev * 0.6}
                      />
                    </g>
                  );
                } else if (isCornerBlind && blindCornerDims) {
                  const isRightHinge = blindCornerDims.hingeSide === 'right';
                  const bcHandleX = isRightHinge
                    ? (blindCornerDims.doorStartX + 45)
                    : (blindCornerDims.doorStartX + blindCornerDims.doorDrawWMm - 45 - hThick);
                  return (
                    <g key="front-handles">
                      <rect
                        x={bcHandleX}
                        y={vHandleY}
                        width={hThick}
                        height={hLen}
                        rx={2}
                        fill={hColor}
                        stroke="#0f172a"
                        strokeWidth={strokeElev * 0.6}
                      />
                    </g>
                  );
                } else {
                  // 1 puerta estándar
                  return (
                    <g key="front-handles">
                      <rect
                        x={cabW - 45 - hThick}
                        y={vHandleY}
                        width={hThick}
                        height={hLen}
                        rx={2}
                        fill={hColor}
                        stroke="#0f172a"
                        strokeWidth={strokeElev * 0.6}
                      />
                    </g>
                  );
                }
              })()}

              {/* Repisas Interiores en Vista Frontal */}
              {isCabinetWithDoors(cab) && (() => {
                const shelfElevations = getResolvedCabinetShelfElevations(cab, state.thickness);
                const thickMm = (state.thickness || 1.8) * 10;
                const sideThickMm = (state.thickness || 1.8) * 10;
                return shelfElevations.map((elev, sIdx) => {
                  const elevMm = Math.round(elev * 10);
                  const yShelf = bodyH - elevMm - thickMm / 2;
                  return (
                    <g key={`front-shelf-${sIdx}`}>
                      <line 
                        x1={sideThickMm} 
                        y1={yShelf + thickMm / 2} 
                        x2={cabW - sideThickMm} 
                        y2={yShelf + thickMm / 2} 
                        stroke="#0284c7" 
                        strokeWidth={strokeElev * 0.8} 
                        strokeDasharray="4,3" 
                      />
                    </g>
                  );
                });
              })()}

              {/* Cota Ancho Superior Frontal */}
              <line x1={0} y1={-padTopElev * 0.38} x2={cabW} y2={-padTopElev * 0.38} stroke={COLOR_MAGENTA} strokeWidth={strokeElev} />
              <line x1={0} y1={-padTopElev * 0.48} x2={0} y2={0} stroke={COLOR_MAGENTA} strokeWidth={strokeElev * 0.8} />
              <line x1={cabW} y1={-padTopElev * 0.48} x2={cabW} y2={0} stroke={COLOR_MAGENTA} strokeWidth={strokeElev * 0.8} />
              <line x1={-5} y1={-padTopElev * 0.38 + 5} x2={5} y2={-padTopElev * 0.38 - 5} stroke={COLOR_MAGENTA} strokeWidth={strokeElev * 1.6} />
              <line x1={cabW - 5} y1={-padTopElev * 0.38 + 5} x2={cabW + 5} y2={-padTopElev * 0.38 - 5} stroke={COLOR_MAGENTA} strokeWidth={strokeElev * 1.6} />
              <text 
                x={cabW / 2} 
                y={-padTopElev * 0.38 - 8} 
                fontSize={fSizeElev} 
                fill={COLOR_MAGENTA} 
                stroke="#ffffff"
                strokeWidth={strokeElev * 2}
                paintOrder="stroke fill"
                strokeLinejoin="round"
                fontWeight="900" 
                fontFamily="monospace" 
                textAnchor="middle"
                textRendering="geometricPrecision"
              >
                {cabW}
              </text>
              
              {/* Cota Alto Izquierda Frontal */}
              <line x1={-padLeftElev * 0.42} y1={0} x2={-padLeftElev * 0.42} y2={cabH} stroke={COLOR_MAGENTA} strokeWidth={strokeElev} />
              <line x1={-padLeftElev * 0.52} y1={0} x2={0} y2={0} stroke={COLOR_MAGENTA} strokeWidth={strokeElev * 0.8} />
              <line x1={-padLeftElev * 0.52} y1={cabH} x2={0} y2={cabH} stroke={COLOR_MAGENTA} strokeWidth={strokeElev * 0.8} />
              <line x1={-padLeftElev * 0.42 - 5} y1={5} x2={-padLeftElev * 0.42 + 5} y2={-5} stroke={COLOR_MAGENTA} strokeWidth={strokeElev * 1.6} />
              <line x1={-padLeftElev * 0.42 - 5} y1={cabH + 5} x2={-padLeftElev * 0.42 + 5} y2={cabH - 5} stroke={COLOR_MAGENTA} strokeWidth={strokeElev * 1.6} />
              <text 
                x={-padLeftElev * 0.42 - fSizeElev * 0.55 - 4} 
                y={cabH / 2} 
                fontSize={fSizeElev} 
                fill={COLOR_MAGENTA} 
                stroke="#ffffff"
                strokeWidth={strokeElev * 2}
                paintOrder="stroke fill"
                strokeLinejoin="round"
                fontWeight="900" 
                fontFamily="monospace" 
                textAnchor="middle" 
                textRendering="geometricPrecision"
                transform={`rotate(-90 ${-padLeftElev * 0.42 - fSizeElev * 0.55 - 4} ${cabH / 2})`}
              >
                {cabH}
              </text>
            </g>

            {/* ======================================================== */}
            {/* 2. VISTA LATERAL (X = latX hasta latX + cabD)            */}
            {/* ======================================================== */}
            {(() => {
              const latX = cabW + viewGap;
              const isWineRack = cab.variant?.includes('wine_rack') || cab.variant === 'base_wine_rack' || cab.variant === 'wall_wine_rack' || cab.variant === 'tall_wine_rack' || cab.variant === 'island_wine_rack';
              const isOpen = cab.variant === 'open' || cab.variant === 'tall_open' || cab.variant === 'wall_open';
              const hasFronts = !isWineRack && !isOpen;
              const frontThickMm = (state.thickness || 1.8) * 10;
              const bodyDMm = hasFronts ? Math.round(cabD - frontThickMm) : cabD;

              return (
                <g>
                  {/* Casco del mueble (Lateral de cuerpo) */}
                  <rect x={latX} y={0} width={bodyDMm} height={bodyH} fill="#ffffff" stroke="#0f172a" strokeWidth={strokeElev * 1.5} />
                  {isCabinetDurolacBack(cab) ? (
                    <>
                      <rect x={latX + 15} y={0} width={4} height={bodyH} fill="#9333ea" />
                      <text
                        x={latX + 36}
                        y={bodyH / 2}
                        fontSize={Math.max(14, fSizeElev * 0.42)}
                        fill="#9333ea"
                        stroke="#ffffff"
                        strokeWidth={strokeElev * 1.8}
                        paintOrder="stroke fill"
                        fontWeight="bold"
                        transform={`rotate(-90 ${latX + 36} ${bodyH / 2})`}
                        textAnchor="middle"
                      >
                        DUROLAC
                      </text>
                    </>
                  ) : (() => {
                    const backThickLat = cab.backThickness || thicknessMm;
                    return (
                      <>
                        <rect x={latX + thicknessMm} y={0} width={backThickLat} height={bodyH} fill="#dcfce7" stroke="#15803d" strokeWidth={strokeElev * 0.8} />
                        <text x={latX + thicknessMm + backThickLat / 2} y={bodyH / 2} fontSize={Math.max(12, fSizeElev * 0.4)} fill="#15803d" fontWeight="bold" transform={`rotate(-90 ${latX + thicknessMm + backThickLat / 2} ${bodyH / 2})`} textAnchor="middle">TRASERA {backThickLat}MM</text>
                      </>
                    );
                  })()}

                  {/* Destaje CNC y Perfil Gola L Superior en Lateral */}
                  {isBaseGola && (
                    <g>
                      <rect x={latX + bodyDMm - 26} y={0} width={26} height={58} fill="#fef3c7" stroke="#d97706" strokeWidth={strokeElev} strokeDasharray="3,2" />
                      <path 
                        d={`M ${latX + bodyDMm} 0 L ${latX + bodyDMm - 26} 0 L ${latX + bodyDMm - 26} 43 Q ${latX + bodyDMm - 26} 53 ${latX + bodyDMm - 14} 53 L ${latX + bodyDMm - 4} 53 L ${latX + bodyDMm - 4} 56 L ${latX + bodyDMm - 2.5} 56 L ${latX + bodyDMm - 2.5} 51.5 L ${latX + bodyDMm - 14} 51.5 Q ${latX + bodyDMm - 24} 51.5 ${latX + bodyDMm - 24} 43 L ${latX + bodyDMm - 24} 2 L ${latX + bodyDMm} 2 Z`} 
                        fill={golaColorHex} 
                        stroke="#0f172a" 
                        strokeWidth={strokeElev * 0.8} 
                      />
                      <line x1={latX + bodyDMm - 26} y1={68} x2={latX + bodyDMm} y2={68} stroke="#d97706" strokeWidth={strokeElev * 0.8} />
                      <text x={latX + bodyDMm - 13} y={80} fontSize={Math.max(13, fSizeElev * 0.38)} fill="#d97706" fontWeight="bold" textAnchor="middle" fontFamily="monospace">26</text>
                      
                      <line x1={latX + bodyDMm - 36} y1={0} x2={latX + bodyDMm - 36} y2={58} stroke="#d97706" strokeWidth={strokeElev * 0.8} />
                      <text x={latX + bodyDMm - 40} y={34} fontSize={Math.max(13, fSizeElev * 0.38)} fill="#d97706" fontWeight="bold" textAnchor="end" fontFamily="monospace">58</text>
                      <text x={latX + bodyDMm - 13} y={22} fontSize={Math.max(11, fSizeElev * 0.34)} fill={kState.golaSystem === 'black' ? '#ffffff' : '#0f172a'} fontWeight="900" textAnchor="middle">GOLA L</text>
                    </g>
                  )}

                  {/* Destaje CNC y Perfil Gola C Intermedio en Lateral */}
                  {hasGolaC && (
                    <g>
                      <rect x={latX + bodyDMm - 26} y={golaCY_lat - 34} width={26} height={68} fill="#fef3c7" stroke="#d97706" strokeWidth={strokeElev} strokeDasharray="3,2" />
                      <path 
                        d={`M ${latX + bodyDMm} ${golaCY_lat - 26} L ${latX + bodyDMm - 22} ${golaCY_lat - 26} Q ${latX + bodyDMm - 25} ${golaCY_lat - 26} ${latX + bodyDMm - 25} ${golaCY_lat - 23} L ${latX + bodyDMm - 25} ${golaCY_lat + 23} Q ${latX + bodyDMm - 25} ${golaCY_lat + 26} ${latX + bodyDMm - 22} ${golaCY_lat + 26} L ${latX + bodyDMm} ${golaCY_lat + 26} L ${latX + bodyDMm} ${golaCY_lat + 23.5} L ${latX + bodyDMm - 20} ${golaCY_lat + 23.5} Q ${latX + bodyDMm - 22.5} ${golaCY_lat + 23.5} ${latX + bodyDMm - 22.5} ${golaCY_lat + 21} L ${latX + bodyDMm - 22.5} ${golaCY_lat - 21} Q ${latX + bodyDMm - 22.5} ${golaCY_lat - 23.5} ${latX + bodyDMm - 20} ${golaCY_lat - 23.5} L ${latX + bodyDMm} ${golaCY_lat - 23.5} Z`} 
                        fill={golaColorHex} 
                        stroke="#0f172a" 
                        strokeWidth={strokeElev * 0.8} 
                      />
                      <line x1={latX + bodyDMm - 36} y1={golaCY_lat - 34} x2={latX + bodyDMm - 36} y2={golaCY_lat + 34} stroke="#d97706" strokeWidth={strokeElev * 0.8} />
                      <text x={latX + bodyDMm - 40} y={golaCY_lat + 5} fontSize={Math.max(13, fSizeElev * 0.38)} fill="#d97706" fontWeight="bold" textAnchor="end" fontFamily="monospace">68</text>
                      <text x={latX + bodyDMm - 13} y={golaCY_lat + 5} fontSize={Math.max(11, fSizeElev * 0.34)} fill={kState.golaSystem === 'black' ? '#ffffff' : '#0f172a'} fontWeight="900" textAnchor="middle">GOLA C</text>
                    </g>
                  )}

                  {/* Repisas Interiores y Soportes en Vista Lateral */}
                  {isCabinetWithDoors(cab) && (() => {
                    const shelfElevations = getResolvedCabinetShelfElevations(cab, state.thickness);
                    const thickMm = (state.thickness || 1.8) * 10;
                    return shelfElevations.map((elev, sIdx) => {
                      const elevMm = Math.round(elev * 10);
                      const yShelf = bodyH - elevMm - thickMm / 2;
                      const sWidth = Math.max(10, bodyDMm - 40);
                      return (
                        <g key={`lat-shelf-${sIdx}`}>
                          <rect 
                            x={latX + 25} 
                            y={yShelf} 
                            width={sWidth} 
                            height={thickMm} 
                            fill="#cbd5e1" 
                            stroke="#0284c7" 
                            strokeWidth={strokeElev * 0.7} 
                          />
                          <circle cx={latX + 37} cy={yShelf + thickMm} r={3} fill="#0284c7" />
                          <circle cx={latX + 25 + sWidth - 12} cy={yShelf + thickMm} r={3} fill="#0284c7" />
                          <text 
                            x={latX + 25 + sWidth / 2} 
                            y={yShelf - 4} 
                            fontSize={Math.max(10, fSizeElev * 0.32)} 
                            fill="#0284c7" 
                            fontWeight="bold" 
                            textAnchor="middle" 
                            fontFamily="monospace"
                          >
                            REPISA (H={elevMm})
                          </text>
                        </g>
                      );
                    });
                  })()}

                  {/* Frentes / Puertas en Vista Lateral (Montados al frente exterior) */}
                  {hasFronts && (
                    isBaseGola && hasGolaC ? (
                      <g>
                        {/* Frente Superior (deja libre Gola L y Gola C) */}
                        <rect 
                          x={latX + bodyDMm} 
                          y={35} 
                          width={frontThickMm} 
                          height={Math.max(10, (golaCY_lat - 20) - 35)} 
                          fill="#f97316" 
                          stroke="#ea580c" 
                          strokeWidth={strokeElev * 0.8} 
                        />
                        {/* Frente Inferior (deja libre Gola C) */}
                        <rect 
                          x={latX + bodyDMm} 
                          y={golaCY_lat + 20} 
                          width={frontThickMm} 
                          height={Math.max(10, bodyH - (golaCY_lat + 20))} 
                          fill="#f97316" 
                          stroke="#ea580c" 
                          strokeWidth={strokeElev * 0.8} 
                        />
                      </g>
                    ) : (
                      <rect 
                        x={latX + bodyDMm} 
                        y={isBaseGola ? 35 : 0} 
                        width={frontThickMm} 
                        height={isBaseGola ? bodyH - 35 : bodyH} 
                        fill="#f97316" 
                        stroke="#ea580c" 
                        strokeWidth={strokeElev * 0.8} 
                      />
                    )
                  )}

                  {/* Proyección Esquinero Ciego en Vista Lateral: Panel Ciego embutido y Ala Retorno saliente */}
                  {isCornerBlind && blindCornerDims && (
                    <g>
                      {/* Panel Ciego embutido retranqueado */}
                      <rect
                        x={latX + bodyDMm - frontThickMm}
                        y={isBaseGola ? 56 : thicknessMm}
                        width={frontThickMm}
                        height={Math.max(20, bodyH - (isBaseGola ? (56 + thicknessMm) : (thicknessMm * 2)))}
                        fill="#e2e8f0"
                        fillOpacity={0.75}
                        stroke="#475569"
                        strokeWidth={strokeElev * 0.7}
                        strokeDasharray="6,4"
                      />
                      {/* Ala Retorno de Escuadra sobresaliendo en +Z */}
                      <rect
                        x={latX + cabD}
                        y={isBaseGola ? 35 : 0}
                        width={blindCornerDims.fillerReturnMm}
                        height={isBaseGola ? (bodyH - 35) : bodyH}
                        fill="#ffedd5"
                        stroke="#ea580c"
                        strokeWidth={strokeElev * 0.9}
                        strokeDasharray="8,4"
                      />
                      <text
                        x={latX + cabD + blindCornerDims.fillerReturnMm / 2}
                        y={bodyH / 2}
                        fontSize={Math.max(16, Math.round(fSizeElev * 0.30))}
                        fill="#c2410c"
                        fontWeight="900"
                        fontFamily="monospace"
                        textAnchor="middle"
                        transform={`rotate(-90 ${latX + cabD + blindCornerDims.fillerReturnMm / 2} ${bodyH / 2})`}
                      >
                        ALA RET +{blindCornerDims.fillerReturnMm}
                      </text>
                    </g>
                  )}
                  
                  {/* Zócalo Lateral */}
                  {legsH > 0 && (
                    <g>
                      <rect x={latX + 15} y={bodyH} width={bodyDMm - 15} height={legsH} fill="#e2e8f0" stroke="#475569" strokeWidth={strokeElev} />
                      <text x={latX + bodyDMm / 2} y={bodyH + legsH * 0.65} fontSize={Math.max(18, fSizeElev * 0.55)} fill="#475569" fontWeight="bold" textAnchor="middle">ZÓCALO</text>
                    </g>
                  )}

                  {/* Cota Profundidad Superior Lateral */}
                  <line x1={latX} y1={-padTopElev * 0.38} x2={latX + cabD} y2={-padTopElev * 0.38} stroke={COLOR_MAGENTA} strokeWidth={strokeElev} />
                  <line x1={latX} y1={-padTopElev * 0.48} x2={latX} y2={0} stroke={COLOR_MAGENTA} strokeWidth={strokeElev * 0.8} />
                  <line x1={latX + cabD} y1={-padTopElev * 0.48} x2={latX + cabD} y2={0} stroke={COLOR_MAGENTA} strokeWidth={strokeElev * 0.8} />
                  <line x1={latX - 5} y1={-padTopElev * 0.38 + 5} x2={latX + 5} y2={-padTopElev * 0.38 - 5} stroke={COLOR_MAGENTA} strokeWidth={strokeElev * 1.6} />
                  <line x1={latX + cabD - 5} y1={-padTopElev * 0.38 + 5} x2={latX + cabD + 5} y2={-padTopElev * 0.38 - 5} stroke={COLOR_MAGENTA} strokeWidth={strokeElev * 1.6} />
                  <text 
                    x={latX + cabD / 2} 
                    y={-padTopElev * 0.38 - 8} 
                    fontSize={fSizeElev} 
                    fill={COLOR_MAGENTA} 
                    stroke="#ffffff"
                    strokeWidth={strokeElev * 2}
                    paintOrder="stroke fill"
                    strokeLinejoin="round"
                    fontWeight="900" 
                    fontFamily="monospace" 
                    textAnchor="middle" 
                    textRendering="geometricPrecision"
                  >
                    {cabD}
                  </text>
                  
                  {/* Cota Alto Derecha Lateral (Balanceada y exacta) */}
                  <line x1={latX + cabD + extraLatFrontMm + padRightElev * 0.42} y1={0} x2={latX + cabD + extraLatFrontMm + padRightElev * 0.42} y2={cabH} stroke={COLOR_MAGENTA} strokeWidth={strokeElev} />
                  <line x1={latX + cabD + extraLatFrontMm} y1={0} x2={latX + cabD + extraLatFrontMm + padRightElev * 0.52} y2={0} stroke={COLOR_MAGENTA} strokeWidth={strokeElev * 0.8} />
                  <line x1={latX + cabD + extraLatFrontMm} y1={cabH} x2={latX + cabD + extraLatFrontMm + padRightElev * 0.52} y2={cabH} stroke={COLOR_MAGENTA} strokeWidth={strokeElev * 0.8} />
                  <line x1={latX + cabD + extraLatFrontMm + padRightElev * 0.42 - 5} y1={5} x2={latX + cabD + extraLatFrontMm + padRightElev * 0.42 + 5} y2={-5} stroke={COLOR_MAGENTA} strokeWidth={strokeElev * 1.6} />
                  <line x1={latX + cabD + extraLatFrontMm + padRightElev * 0.42 - 5} y1={cabH + 5} x2={latX + cabD + extraLatFrontMm + padRightElev * 0.42 + 5} y2={cabH - 5} stroke={COLOR_MAGENTA} strokeWidth={strokeElev * 1.6} />
                  <text 
                    x={latX + cabD + extraLatFrontMm + padRightElev * 0.42 + fSizeElev * 0.65 + 4} 
                    y={cabH / 2} 
                    fontSize={fSizeElev} 
                    fill={COLOR_MAGENTA} 
                    stroke="#ffffff"
                    strokeWidth={strokeElev * 2}
                    paintOrder="stroke fill"
                    strokeLinejoin="round"
                    fontWeight="900" 
                    fontFamily="monospace" 
                    textAnchor="middle" 
                    textRendering="geometricPrecision"
                    transform={`rotate(90 ${latX + cabD + extraLatFrontMm + padRightElev * 0.42 + fSizeElev * 0.65 + 4} ${cabH / 2})`}
                  >
                    {cabH}
                  </text>
                </g>
              );
            })()}
          </svg>
        </div>
      </div>
    );
  };

  type TitleBlockSheetType = 'architectural' | 'cabinet' | 'nesting' | 'countertop' | 'metal_structure' | 'bom';

  /**
   * Title Block Inferior Modular con Nomenclatura Técnica y Especificaciones adaptadas por lámina (ISO 128 / NCh)
   */
  const BlueprintTitleBlock = ({ 
    pageNum, 
    title, 
    cab, 
    identTag,
    customContent,
    sheetType = 'cabinet',
    isContinuation,
    pageSubIndex,
    totalModPages
  }: { 
    pageNum: number; 
    title: string; 
    cab?: CabinetType; 
    identTag?: string;
    customContent?: string;
    sheetType?: TitleBlockSheetType;
    isContinuation?: boolean;
    pageSubIndex?: number;
    totalModPages?: number;
  }) => {
    const isMultiSheet = totalModPages && totalModPages > 1;

    return (
      <div className="absolute bottom-4 left-4 right-4 h-24 border-2 border-black flex text-[9px] bg-white z-30 shadow-xs">
        {/* Columna 1: Datos de Proyecto */}
        <div className="w-[28%] border-r-2 border-black p-2 flex flex-col justify-between">
          <div>
            <div className="font-bold text-sm text-slate-900 tracking-tight truncate">{projectName}</div>
            <div className="text-slate-600 mt-0.5 text-[8.5px] truncate">
              <span className="font-bold text-black">CLIENTE:</span> {clientName}
            </div>
            <div className="text-slate-600 text-[8.5px] truncate">
              <span className="font-bold text-black">LÁMINA:</span> {title}
            </div>
            <div className="text-slate-600 text-[8.5px] truncate">
              <span className="font-bold text-black">CONTENIDO:</span>{' '}
              {customContent || (cab ? `${getCabinetTypeName(cab)} (${cab.width}x${cab.height}x${cab.depth} cm)${isMultiSheet ? ` [PARTE ${pageSubIndex}/${totalModPages}]` : ''}` : 'OPTIMIZACIÓN & LISTADO')}
            </div>
          </div>
          <div className="flex justify-between border-t border-slate-300 pt-1 text-[8px] text-slate-500">
            <span>DIBUJANTE: ARQUIFY BIM CAD</span>
            <span>FECHA: {new Date().toLocaleDateString()}</span>
          </div>
        </div>

        {/* Columna 2: Observaciones & Especificaciones Técnicas Adaptadas por Contexto */}
        <div className="w-[30%] border-r-2 border-black p-2 flex flex-col justify-between">
          {sheetType === 'architectural' ? (
            <div>
              <div className="font-bold text-black uppercase tracking-wider mb-1 text-[8.5px]">ESPECIFICACIONES ARQUITECTÓNICAS</div>
              <div className="text-slate-700 leading-tight space-y-0.5 text-[8px]">
                <div>• <strong className="text-black">ALTURA CIELO-PISO:</strong> {Math.round((kState.roomConfig?.wallHeight || 240) * 10)} mm | Zócalo H={(kState.socleHeight ?? 10) * 10} mm</div>
                <div>• <strong className="text-black">NIVEL CUBIERTA:</strong> N.P.T. +0.90 m | Faldón e=20-40 mm</div>
                <div>• <strong className="text-black">REPLANTEO:</strong> Verificar plomos, escuadras y puntos MEP en obra</div>
              </div>
            </div>
          ) : sheetType === 'nesting' ? (
            <div>
              <div className="font-bold text-black uppercase tracking-wider mb-1 text-[8.5px]">PARÁMETROS DE SECCIONADO & CORTE</div>
              <div className="text-slate-700 leading-tight space-y-0.5 text-[8px]">
                <div>• <strong className="text-black">ESPESOR SIERRA (KERF):</strong> 3.2 mm (Disco con incisor)</div>
                <div>• <strong className="text-black">REFILADO PERIMETRAL:</strong> 15 mm mínimo por lado</div>
                <div>• <strong className="text-black">SENTIDO DE VETA:</strong> Longitudinal en frentes y tapas vistas</div>
              </div>
            </div>
          ) : sheetType === 'countertop' ? (
            <div>
              <div className="font-bold text-black uppercase tracking-wider mb-1 text-[8.5px]">ESPECIFICACIONES DE MARMOLERÍA</div>
              <div className="text-slate-700 leading-tight space-y-0.5 text-[8px]">
                <div>• <strong className="text-black">ESPESOR CUBIERTA:</strong> {kState.countertopConfig?.thicknessMm || 20} mm | {kState.qstoneCatalog?.find((p) => p.id === kState.countertopConfig?.selectedProductId)?.name || 'Cubierta Técnica'}</div>
                <div>• <strong className="text-black">TERMINACIÓN:</strong> {kState.countertopConfig?.apronType === 'mitred' ? 'Faldón ingleteado 45°' : 'Canto pulido recto biselado'}</div>
                <div>• <strong className="text-black">TRASFOROS:</strong> Plantilla física p/ encimera y lavaplatos</div>
              </div>
            </div>
          ) : sheetType === 'metal_structure' ? (
            <div>
              <div className="font-bold text-black uppercase tracking-wider mb-1 text-[8.5px]">ESPECIFICACIONES DE HERRERÍA</div>
              <div className="text-slate-700 leading-tight space-y-0.5 text-[8px]">
                <div>• <strong className="text-black">ACERO:</strong> A36 · Perfil 40×40×2 / Pletina 5mm / Plancha 4.5mm</div>
                <div>• <strong className="text-black">PERFORACIONES:</strong> Avellanado 90° a ras (sin cabeza sobresaliente)</div>
                <div>• <strong className="text-black">TERMINACIÓN:</strong> Soldadura continua pulida · Pintura electrostática negro mate</div>
              </div>
            </div>
          ) : sheetType === 'bom' ? (
            <div>
              <div className="font-bold text-black uppercase tracking-wider mb-1 text-[8.5px]">CÓMPUTO MÉTRICO & HERRAJES</div>
              <div className="text-slate-700 leading-tight space-y-0.5 text-[8px]">
                <div>• <strong className="text-black">SISTEMA ARMADO:</strong> {state.assemblyType === 'minifix' ? 'Minifix Ø15 + Tarugo Ø8' : 'Tornillo Soberbio Spax 5x50'}</div>
                <div>• <strong className="text-black">FACTOR MERMA:</strong> +5% en perfiles, tiradores y zócalos</div>
                <div>• <strong className="text-black">CORREDERAS:</strong> {state.drawerHardware} con cierre amortiguado</div>
              </div>
            </div>
          ) : (
            <div>
              <div className="font-bold text-black uppercase tracking-wider mb-1 text-[8.5px]">OBSERVACIONES & TAPACANTOS</div>
              <div className="flex items-center gap-1.5 mb-0.5 text-slate-700 text-[8px]">
                <div className="w-2.5 h-2.5 rotate-45 bg-orange-500 border border-black shadow-xs shrink-0"></div>
                <span><strong className="text-black">TC PVC 22x{(state.edgeBandingThicknessCabinets || 0.45).toFixed(2)} MM:</strong> Estructura y frentes interiores</span>
              </div>
              <div className="flex items-center gap-1.5 text-slate-700 text-[8px]">
                <div className="w-2.5 h-2.5 rotate-45 bg-rose-600 border border-black shadow-xs shrink-0"></div>
                <span><strong className="text-black">TC PVC 22x{(state.edgeBandingThicknessFronts || 2.0).toFixed(2)} MM:</strong> Puertas y frentes vistos</span>
              </div>
            </div>
          )}
          <div className="text-[8px] text-slate-500 border-t border-slate-200 pt-0.5">
            {sheetType === 'architectural' ? (
              <span>Normativa: <strong>ISO 128 / NCh Arquitectura</strong></span>
            ) : sheetType === 'nesting' ? (
              <span>Algoritmo: <strong>Guillotina 2D CAD/CAM</strong></span>
            ) : sheetType === 'countertop' ? (
              <span>Logística: <strong>Largo máx. continuo 2.50m</strong></span>
            ) : sheetType === 'metal_structure' ? (
              <span>Normativa: <strong>ISO 128 / AWS D1.1 Herrería</strong></span>
            ) : sheetType === 'bom' ? (
              <span>Lista Maestra: <strong>Consolidado de Producción</strong></span>
            ) : (
              <span>
                Correderas: <strong>{state.drawerHardware}</strong> •{' '}
                {cab && !isCabinetDurolacBack(cab)
                  ? `Trasera Melamina ${cab.backThickness || thicknessMm}mm (Minifix B=24mm + Tarugo Ø8x30)`
                  : 'Ranura durolac 4x7.5mm a 15mm'}
              </span>
            )}
          </div>
        </div>

        {/* Columna 3: Simbología Técnica Contextual */}
        <div className="w-[24%] border-r-2 border-black p-2 flex flex-col justify-between bg-slate-50/50">
          {sheetType === 'architectural' ? (
            <>
              <div className="font-bold text-black uppercase tracking-widest text-[8.5px] border-b border-black/20 pb-0.5 mb-1">
                SIMBOLOGÍA DE PLANTA
              </div>
              <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 text-[8px]">
                <div className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full border border-green-600 bg-green-50 text-green-700 font-bold text-[6px] flex items-center justify-center">A</span>
                  <span className="font-bold text-slate-800">MURO / VISTA</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-xs bg-[#c026d3]"></span>
                  <span className="font-bold text-[#c026d3]">COTA ALTURA</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-xs bg-[#0f172a]"></span>
                  <span className="font-bold text-slate-900">COTA TOTAL</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-xs bg-[#e11d48]"></span>
                  <span className="font-bold text-[#e11d48]">NIVEL P.T.</span>
                </div>
                <div className="flex items-center gap-1.5 col-span-2">
                  <span className="w-3 h-0.5 bg-slate-500 border-t border-dashed border-slate-700"></span>
                  <span className="font-bold text-slate-600">PROYECCIÓN AÉREOS</span>
                </div>
              </div>
            </>
          ) : sheetType === 'nesting' ? (
            <>
              <div className="font-bold text-black uppercase tracking-widest text-[8.5px] border-b border-black/20 pb-0.5 mb-1">
                CONVENCIONES DE CORTE
              </div>
              <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 text-[8px]">
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 border border-amber-600 bg-amber-50"></span>
                  <span className="font-bold text-amber-800">PIEZA ÚTIL</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 bg-slate-200 border border-slate-400"></span>
                  <span className="font-bold text-slate-600">RETAZO / MERMA</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-0.5 bg-orange-500"></span>
                  <span className="font-bold text-orange-600">LÍNEA CORTE</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rotate-45 bg-rose-600"></span>
                  <span className="font-bold text-rose-700">TAPACANTO</span>
                </div>
                <div className="flex items-center gap-1.5 col-span-2">
                  <span className="font-mono text-[7px] text-slate-500">DIRECCIÓN VETA ↔ LONGITUDINAL</span>
                </div>
              </div>
            </>
          ) : sheetType === 'countertop' ? (
            <>
              <div className="font-bold text-black uppercase tracking-widest text-[8.5px] border-b border-black/20 pb-0.5 mb-1">
                PIEZAS PÉTREAS QSTONE
              </div>
              <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 text-[8px]">
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 bg-amber-100 border border-amber-500"></span>
                  <span className="font-bold text-amber-900">CUBIERTA / ISLA</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 bg-rose-100 border border-rose-500"></span>
                  <span className="font-bold text-rose-900">FALDÓN FRONTAL</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 bg-purple-100 border border-purple-500"></span>
                  <span className="font-bold text-purple-900">CASCADA LATERAL</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 bg-sky-100 border border-sky-500"></span>
                  <span className="font-bold text-sky-900">RESPALDO MURO</span>
                </div>
                <div className="flex items-center gap-1.5 col-span-2">
                  <span className="w-2.5 h-2.5 bg-slate-200 border border-slate-400"></span>
                  <span className="font-bold text-slate-600">RETAJO APROVECHABLE</span>
                </div>
              </div>
            </>
          ) : sheetType === 'metal_structure' ? (
            <>
              <div className="font-bold text-black uppercase tracking-widest text-[8.5px] border-b border-black/20 pb-0.5 mb-1">
                SIMBOLOGÍA METÁLICA
              </div>
              <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 text-[8px]">
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 bg-slate-800 border border-black"></span>
                  <span className="font-bold text-slate-900">ACERO A36</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full border-2 border-sky-700 bg-white"></span>
                  <span className="font-bold text-sky-800">AVELLANADO</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-3 h-0.5 border-t border-dashed border-amber-700"></span>
                  <span className="font-bold text-amber-800">REF. MADERA</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 bg-orange-100 border border-orange-600"></span>
                  <span className="font-bold text-orange-800">SOLDADURA</span>
                </div>
                <div className="col-span-2 pt-0.5 border-t border-slate-200 text-slate-600 font-mono text-[7px]">TOLERANCIA TALLER: ±0.5 mm</div>
              </div>
            </>
          ) : sheetType === 'bom' ? (
            <>
              <div className="font-bold text-black uppercase tracking-widest text-[8.5px] border-b border-black/20 pb-0.5 mb-1">
                CONTROL DE FABRICACIÓN
              </div>
              <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 text-[8px]">
                <div><span className="text-slate-500">ESTADO:</span> <strong className="text-emerald-700">APROBADO</strong></div>
                <div><span className="text-slate-500">REVISIÓN:</span> <strong className="text-slate-900">REV. A</strong></div>
                <div><span className="text-slate-500">TOLERANCIA:</span> <strong>±0.5 mm</strong></div>
                <div><span className="text-slate-500">NORMA:</span> <strong>ISO 128</strong></div>
                <div className="col-span-2 pt-0.5 border-t border-slate-200 text-slate-600 font-mono text-[7px]">LISTA VINCULADA AL BOM</div>
              </div>
            </>
          ) : (
            <>
              <div className="font-bold text-black uppercase tracking-widest text-[8.5px] border-b border-black/20 pb-0.5 mb-1">
                NOMENCLATURA DE COTAS
              </div>
              <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 text-[8px]">
                <div className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-xs bg-[#d946ef]"></span>
                  <span className="font-bold text-[#d946ef]">GENERAL</span>
                </div>
                {state.assemblyType === 'minifix' ? (
                  <>
                    <div className="flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-[#16a34a]"></span>
                      <span className="font-bold text-[#16a34a]">MINIFIX</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-[#dc2626]"></span>
                      <span className="font-bold text-[#dc2626]">TARUGO</span>
                    </div>
                  </>
                ) : (
                  <div className="flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-[#2563eb]"></span>
                    <span className="font-bold text-[#2563eb]">TORNILLO</span>
                  </div>
                )}
                <div className="flex items-center gap-1.5 col-span-2">
                  <span className="w-2 h-2 rounded-xs bg-[#2563eb]"></span>
                  <span className="font-bold text-[#2563eb]">DETALLES / EJES</span>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Columna 4: Tag de Identificación & Escala */}
        <div className="w-[18%] p-2 flex flex-col justify-between items-end bg-white">
          <div className="w-full flex justify-between items-start">
            <div className="text-left">
              <div className="text-[7.5px] text-slate-400 font-bold uppercase">IDENT. ETIQ.</div>
              <div className="font-mono font-black text-xl text-rose-600 border border-rose-500/30 px-2 py-0.5 rounded bg-rose-50/50">
                {identTag || `P-${pageNum}`}
              </div>
            </div>
            <div className="text-right text-[8px]">
              <div><strong>LÁMINA:</strong> {String(pageNum).padStart(2, '0')} / {String(totalDocPages).padStart(2, '0')}</div>
              <div><strong>ESCALA:</strong> {sheetType === 'architectural' ? '1:50 (A3)' : 'S.E (A3)'}</div>
            </div>
          </div>
          <div className="flex items-center gap-1">
            <span className="font-bellota font-bold text-xl lowercase text-orange-600 tracking-tight select-none">arquify</span>
          </div>
        </div>
      </div>
    );
  };

  /**
   * Renderizado Paramétrico Vectorial SVG de Elevación de Muro e Isla (ISO 128 / DIN 68881)
   * Soporta escala única y modo apilado vertical ordenado para múltiples muros.
   */
  const renderWallElevationSVG = (
    wallData: { wall: any; cabinetsOnWall: any[] },
    includeIsland: boolean,
    isStacked: boolean
  ) => {
    const wall = wallData.wall;
    const cabs = wallData.cabinetsOnWall;
    const wallLenMm = Math.max(1200, Math.round(wall.length * 10));

    // Calcular el rango activo real ocupado por los muebles en este muro para ajustar el encuadre
    let minCabOffset = 0;
    let maxCabOffset = wallLenMm;
    if (cabs.length > 0) {
      minCabOffset = Math.min(...cabs.map(c => c.offsetMm));
      maxCabOffset = Math.max(...cabs.map(c => c.offsetMm + c.widthMm));
    }

    // Agregar un margen técnico holgado de 200 mm a cada lado (restringido a [0, wallLenMm])
    const viewStartMm = minCabOffset < 250 ? 0 : Math.max(0, minCabOffset - 200);
    const viewEndMm = (wallLenMm - maxCabOffset) < 250 ? wallLenMm : Math.min(wallLenMm, maxCabOffset + 200);
    const effectiveWallLenMm = Math.max(800, viewEndMm - viewStartMm);

    const islandCabs = includeIsland ? realCabinets.filter(c => c.type === 'island') : [];
    const hasIsland = islandCabs.length > 0;
    const islandTotalWidthMm = islandCabs.reduce((acc, c) => acc + Math.round(c.width * 10), 0);

    const svgW = 700;
    const svgH = isStacked ? 150 : 300;
    const groundY = isStacked ? 124 : 265;
    const padTop = isStacked ? 18 : 32;
    const maxH = 2320;
    const socleHMm = (kState.socleHeight ?? 10) * 10;

    let elevScale: number;
    let wallStartX: number;
    let wallDrawW: number;
    let islStartX = 0;
    let islDrawW = 0;
    let sepMidX = 0;

    if (hasIsland) {
      const padLeft = isStacked ? 32 : 44;
      const padRight = isStacked ? 28 : 36;
      const sepMm = isStacked ? 350 : 450;
      const totalMm = effectiveWallLenMm + sepMm + islandTotalWidthMm;
      const availW = svgW - padLeft - padRight;
      const scaleX = availW / totalMm;
      const scaleY = (groundY - padTop) / maxH;
      elevScale = Math.min(scaleX, scaleY);

      wallDrawW = effectiveWallLenMm * elevScale;
      islDrawW = islandTotalWidthMm * elevScale;
      const sepPx = Math.max(20, sepMm * elevScale);
      const totalDrawW = wallDrawW + sepPx + islDrawW;

      const groupStartX = Math.max(padLeft, (svgW - totalDrawW) / 2);
      wallStartX = groupStartX;
      islStartX = wallStartX + wallDrawW + sepPx;
      sepMidX = wallStartX + wallDrawW + sepPx / 2;
    } else {
      const padLeft = isStacked ? 34 : 45;
      const padRight = isStacked ? 34 : 45;
      const availW = svgW - padLeft - padRight;
      const scaleX = availW / effectiveWallLenMm;
      const scaleY = (groundY - padTop) / maxH;
      elevScale = Math.min(scaleX, scaleY);

      wallDrawW = effectiveWallLenMm * elevScale;
      wallStartX = (svgW - wallDrawW) / 2;
    }

    const socleScaleH = socleHMm * elevScale;

    return (
      <svg viewBox={`0 0 ${svgW} ${svgH}`} className={`w-full h-full ${isStacked ? 'max-h-[160px]' : 'max-h-[325px]'}`}>
        {/* Línea de Suelo (+0.00) Acotada al Ancho Útil de los Muebles */}
        <line
          x1={Math.max(8, wallStartX - 15)}
          y1={groundY}
          x2={hasIsland ? Math.min(svgW - 8, islStartX + islDrawW + 15) : Math.min(svgW - 8, wallStartX + wallDrawW + 15)}
          y2={groundY}
          stroke="#0f172a"
          strokeWidth={isStacked ? "1" : "1.2"}
        />
        <text
          x={Math.max(12, wallStartX - 10)}
          y={groundY + (isStacked ? 9 : 11)}
          fontSize={isStacked ? "5.5" : "6.5"}
          fill="#64748b"
          fontWeight="bold"
        >
          0.00 N.P.T.
        </text>

        {/* Título de Sección Muro */}
        <text
          x={wallStartX + wallDrawW / 2}
          y={groundY - 2200 * elevScale - (isStacked ? 7 : 16)}
          fontSize={isStacked ? "6" : "6.5"}
          fontWeight="bold"
          fill="#0f172a"
          textAnchor="middle"
          letterSpacing="0.4"
        >
          ELEVACIÓN MURO {wall.label}
        </text>

        {/* Muro Trasero de Fondo */}
        <rect
          x={wallStartX}
          y={groundY - 2200 * elevScale}
          width={wallDrawW}
          height={2200 * elevScale}
          fill="#f8fafc"
          stroke="#cbd5e1"
          strokeWidth="0.8"
        />

        {/* Zócalo General del Muro */}
        <rect
          x={wallStartX}
          y={groundY - socleScaleH}
          width={wallDrawW}
          height={socleScaleH}
          fill="#f1f5f9"
          stroke="#cbd5e1"
          strokeWidth="0.6"
        />

        {/* Módulos en la Elevación del Muro */}
        {cabs.map((cItem, ci) => {
          const cab = cItem.cab;
          const isTall = cab.type === 'tall';
          const isWall = cab.type === 'wall';
          const isBase = cab.type === 'base' || cab.type === 'island';
          const hasSocle = isBase || isTall;

          const legsHMm = hasSocle ? socleHMm : 0;
          const legsH = legsHMm * elevScale;

          const cLeftX = wallStartX + Math.max(0, (cItem.offsetMm - viewStartMm) * elevScale);
          const cW = cItem.widthMm * elevScale;
          const cH = cItem.heightMm * elevScale;
          const cBottomY = groundY - (cItem.yBottomMm * elevScale);
          const cTopY = hasSocle ? (groundY - cH) : (cBottomY - cH);
          const bodyH = hasSocle ? (cH - legsH) : cH;
          const bodyBottomY = cTopY + bodyH;

          return (
            <g key={`front-cab-${ci}`}>
              {/* Zócalo y Patas Regulables */}
              {hasSocle && legsH > 0 && (
                <g>
                  <rect
                    x={cLeftX}
                    y={bodyBottomY}
                    width={cW}
                    height={legsH}
                    fill="#e2e8f0"
                    stroke="#475569"
                    strokeWidth="0.8"
                  />
                  <rect
                    x={cLeftX + Math.max(2.5, cW * 0.08)}
                    y={bodyBottomY}
                    width={Math.max(2, cW * 0.04)}
                    height={legsH}
                    fill="#94a3b8"
                    stroke="#475569"
                    strokeWidth="0.4"
                  />
                  <rect
                    x={cLeftX + cW - Math.max(2.5, cW * 0.08) - Math.max(2, cW * 0.04)}
                    y={bodyBottomY}
                    width={Math.max(2, cW * 0.04)}
                    height={legsH}
                    fill="#94a3b8"
                    stroke="#475569"
                    strokeWidth="0.4"
                  />
                </g>
              )}

              {/* Casco Principal del Módulo */}
              <rect
                x={cLeftX}
                y={cTopY}
                width={cW}
                height={bodyH}
                fill="#ffffff"
                stroke="#0f172a"
                strokeWidth={isStacked ? "1" : "1.2"}
              />

              {/* Cubierta de Trabajo (+0.90) con Respaldo en Rojo (solo cuando la cubierta está activa) */}
              {isBase && kState.countertopConfig?.enabled && (
                <g>
                  <rect
                    x={cLeftX - 1}
                    y={cTopY - (isStacked ? 3 : 4)}
                    width={cW + 2}
                    height={isStacked ? 3 : 4}
                    fill="#fecdd3"
                    stroke="#e11d48"
                    strokeWidth="0.8"
                  />
                </g>
              )}

              {/* Frentes, Cajones, Puertas y Tiradores Técnicos */}
              {(() => {
                // Si el módulo se proyecta de costado (perpendicular a este muro), dibujar perfil lateral limpio sin puerta ni tirador
                if (cItem.isSideProfile) {
                  return (
                    <g>
                      <rect
                        x={cLeftX}
                        y={cTopY}
                        width={cW}
                        height={bodyH}
                        fill="#f8fafc"
                        stroke="#0f172a"
                        strokeWidth={isStacked ? "0.9" : "1.1"}
                      />
                      {cW >= 18 && bodyH >= 24 && (
                        <text
                          x={cLeftX + cW / 2}
                          y={cTopY + bodyH / 2 + 2}
                          fontSize={isStacked ? "3.8" : "4.5"}
                          fontWeight="bold"
                          fill="#64748b"
                          textAnchor="middle"
                          fontFamily="monospace"
                        >
                          COSTADO
                        </text>
                      )}
                    </g>
                  );
                }

                const hConfig = cab.handleConfig || kState.handleConfig;
                const isGolaActive = kState.golaSystem !== 'none';
                const showHandles = !isGolaActive && hConfig && hConfig.model !== 'none';
                const hLen = Math.max(3.0, (hConfig?.lengthMm ?? 128) * elevScale);
                const hThick = Math.max(1.0, 14 * elevScale);
                const hColor = hConfig?.color === 'black' ? '#09090b' : (hConfig?.color === 'gold' ? '#b45309' : '#334155');
                const handleEdgeOffset = Math.max(2.0, 45 * elevScale);

                const vHandleY = isWall
                  ? (bodyBottomY - handleEdgeOffset - hLen)
                  : isTall
                  ? (groundY - 1050 * elevScale - hLen / 2)
                  : (cTopY + handleEdgeOffset);

                const isRightmost = ci === cabs.length - 1;
                const explicitHingeSide = cab.doorHingeSides?.['door-0'] || cab.hingeSide;
                const handleOnLeft = explicitHingeSide ? explicitHingeSide === 'right' : isRightmost;

                if (isCornerBlindVariant(cab.variant)) {
                  const bc = resolveBlindCornerBlueprintDims(cab);
                  const scaleW = cW / Math.max(1, cab.width * 10);
                  const doorX = cLeftX + bc.doorStartX * scaleW;
                  const doorW = bc.doorDrawWMm * scaleW;
                  const fillerX = cLeftX + bc.fillerStartX * scaleW;
                  const fillerW = bc.fillerFrontMm * scaleW;
                  const blindX = cLeftX + bc.blindStartX * scaleW;
                  const blindW = bc.blindWMm * scaleW;
                  const retLineX = cLeftX + (bc.isBlindRight ? (bc.blindStartX) : (bc.blindStartX + bc.blindWMm)) * scaleW;
                  const doorMidY = cTopY + bodyH / 2;
                  const isRightHinge = bc.hingeSide === 'right';
                  const doorHandleX = isRightHinge
                    ? (doorX + handleEdgeOffset)
                    : (doorX + doorW - handleEdgeOffset - hThick);

                  return (
                    <g>
                      {/* Zona Ciega */}
                      <rect
                        x={blindX}
                        y={cTopY}
                        width={blindW}
                        height={bodyH}
                        fill="#f1f5f9"
                        stroke="#475569"
                        strokeWidth={isStacked ? "0.5" : "0.7"}
                      />
                      <line x1={blindX} y1={cTopY} x2={blindX + blindW} y2={bodyBottomY} stroke="#cbd5e1" strokeWidth="0.5" strokeDasharray="2,2" />
                      <line x1={blindX + blindW} y1={cTopY} x2={blindX} y2={bodyBottomY} stroke="#cbd5e1" strokeWidth="0.5" strokeDasharray="2,2" />
                      {blindW >= 18 && (
                        <text
                          x={blindX + blindW / 2}
                          y={doorMidY + 2}
                          fontSize={isStacked ? "3.8" : "4.5"}
                          fontWeight="bold"
                          fill="#64748b"
                          textAnchor="middle"
                          fontFamily="monospace"
                        >
                          CIEGO
                        </text>
                      )}

                      {/* Escuadra Esquinero (Ala Frontal + arista de Ala Retorno) */}
                      <rect
                        x={fillerX}
                        y={cTopY}
                        width={fillerW}
                        height={bodyH}
                        fill="#fff7ed"
                        stroke="#ea580c"
                        strokeWidth={isStacked ? "0.5" : "0.7"}
                      />
                      <line
                        x1={retLineX}
                        y1={cTopY}
                        x2={retLineX}
                        y2={bodyBottomY}
                        stroke="#ea580c"
                        strokeWidth={isStacked ? "1.1" : "1.5"}
                      />

                      {/* Puerta Frontal del Esquinero */}
                      <rect
                        x={doorX}
                        y={cTopY}
                        width={doorW}
                        height={bodyH}
                        fill="#ffffff"
                        stroke="#0f172a"
                        strokeWidth={isStacked ? "0.6" : "0.8"}
                      />
                      {isRightHinge ? (
                        <path
                          d={`M ${doorX + doorW} ${cTopY} L ${doorX} ${doorMidY} L ${doorX + doorW} ${bodyBottomY}`}
                          fill="none"
                          stroke="#c026d3"
                          strokeWidth={isStacked ? "0.5" : "0.6"}
                          strokeDasharray="3,2"
                        />
                      ) : (
                        <path
                          d={`M ${doorX} ${cTopY} L ${doorX + doorW} ${doorMidY} L ${doorX} ${bodyBottomY}`}
                          fill="none"
                          stroke="#c026d3"
                          strokeWidth={isStacked ? "0.5" : "0.6"}
                          strokeDasharray="3,2"
                        />
                      )}
                      {showHandles && (
                        <rect
                          x={doorHandleX}
                          y={vHandleY}
                          width={hThick}
                          height={hLen}
                          rx={0.5}
                          fill={hColor}
                          stroke="#0f172a"
                          strokeWidth="0.3"
                        />
                      )}
                    </g>
                  );
                } else if (cab.variant === '4_drawers') {
                  const dH = bodyH / 4;
                  return (
                    <g>
                      <g stroke="#0f172a" strokeWidth={isStacked ? "0.5" : "0.7"}>
                        <line x1={cLeftX} y1={cTopY + dH} x2={cLeftX + cW} y2={cTopY + dH} />
                        <line x1={cLeftX} y1={cTopY + dH * 2} x2={cLeftX + cW} y2={cTopY + dH * 2} />
                        <line x1={cLeftX} y1={cTopY + dH * 3} x2={cLeftX + cW} y2={cTopY + dH * 3} />
                      </g>
                      {showHandles && [0, 1, 2, 3].map(di => (
                        <rect
                          key={`drw-h-${di}`}
                          x={cLeftX + cW / 2 - hLen / 2}
                          y={cTopY + di * dH + dH * 0.35 - hThick / 2}
                          width={hLen}
                          height={hThick}
                          rx={0.5}
                          fill={hColor}
                          stroke="#0f172a"
                          strokeWidth="0.3"
                        />
                      ))}
                    </g>
                  );
                } else if (cab.variant === '2_pot_drawers' || cab.variant === 'sink_u_drawer') {
                  const dH = bodyH / 2;
                  return (
                    <g>
                      <g stroke="#0f172a" strokeWidth={isStacked ? "0.5" : "0.7"}>
                        <line x1={cLeftX} y1={cTopY + dH} x2={cLeftX + cW} y2={cTopY + dH} />
                      </g>
                      {showHandles && [0, 1].map(di => (
                        <rect
                          key={`pot-h-${di}`}
                          x={cLeftX + cW / 2 - hLen / 2}
                          y={cTopY + di * dH + dH * 0.35 - hThick / 2}
                          width={hLen}
                          height={hThick}
                          rx={0.5}
                          fill={hColor}
                          stroke="#0f172a"
                          strokeWidth="0.3"
                        />
                      ))}
                    </g>
                  );
                } else if (cab.variant === '2_drawers_1_pot') {
                  const dH_top = bodyH * 0.25;
                  const dH_bot = bodyH * 0.50;
                  return (
                    <g>
                      <g stroke="#0f172a" strokeWidth={isStacked ? "0.5" : "0.7"}>
                        <line x1={cLeftX} y1={cTopY + dH_top} x2={cLeftX + cW} y2={cTopY + dH_top} />
                        <line x1={cLeftX} y1={cTopY + dH_top * 2} x2={cLeftX + cW} y2={cTopY + dH_top * 2} />
                      </g>
                      {showHandles && (
                        <>
                          <rect x={cLeftX + cW / 2 - hLen / 2} y={cTopY + dH_top * 0.35 - hThick / 2} width={hLen} height={hThick} rx={0.5} fill={hColor} stroke="#0f172a" strokeWidth="0.3" />
                          <rect x={cLeftX + cW / 2 - hLen / 2} y={cTopY + dH_top + dH_top * 0.35 - hThick / 2} width={hLen} height={hThick} rx={0.5} fill={hColor} stroke="#0f172a" strokeWidth="0.3" />
                          <rect x={cLeftX + cW / 2 - hLen / 2} y={cTopY + dH_top * 2 + dH_bot * 0.35 - hThick / 2} width={hLen} height={hThick} rx={0.5} fill={hColor} stroke="#0f172a" strokeWidth="0.3" />
                        </>
                      )}
                    </g>
                  );
                } else if (cab.variant === '3_drawers_veggie' || cab.variant === 'base_3_drawers_veggie') {
                  const y1 = cTopY + bodyH * 0.24;
                  const y2 = cTopY + bodyH * 0.57;
                  const cutW = Math.min(cW * 0.55, 26);
                  const cutH = Math.max(3.5, 4.5 * elevScale);
                  const cutX = cLeftX + (cW - cutW) / 2;
                  const rx = cutH / 2;
                  return (
                    <g>
                      <g stroke="#0f172a" strokeWidth={isStacked ? "0.5" : "0.7"}>
                        <line x1={cLeftX} y1={y1} x2={cLeftX + cW} y2={y1} />
                        <line x1={cLeftX} y1={y2} x2={cLeftX + cW} y2={y2} />
                      </g>
                      {/* Ranuras verdulero */}
                      <rect x={cutX} y={cTopY + (y1 - cTopY) / 2 - cutH / 2} width={cutW} height={cutH} rx={rx} ry={rx} fill="#e2e8f0" stroke="#0f172a" strokeWidth="0.4" />
                      <rect x={cutX} y={y1 + (y2 - y1) / 2 - cutH / 2} width={cutW} height={cutH} rx={rx} ry={rx} fill="#e2e8f0" stroke="#0f172a" strokeWidth="0.4" />
                      <rect x={cutX} y={y2 + (cTopY + bodyH - y2) / 2 - cutH / 2} width={cutW} height={cutH} rx={rx} ry={rx} fill="#e2e8f0" stroke="#0f172a" strokeWidth="0.4" />
                    </g>
                  );
                } else if (cab.variant === '1_door_1_drawer') {
                  const drwH = isGolaActive
                    ? Math.max(8, (bodyH - 75 * elevScale) / 4)
                    : Math.max(8, (bodyH - 15 * elevScale) / 4);
                  const doorTop = cTopY + drwH;
                  const doorMidY = (doorTop + bodyBottomY) / 2;
                  const handleX = handleOnLeft
                    ? (cLeftX + handleEdgeOffset)
                    : (cLeftX + cW - handleEdgeOffset - hThick);
                  return (
                    <g>
                      <line x1={cLeftX} y1={doorTop} x2={cLeftX + cW} y2={doorTop} stroke="#0f172a" strokeWidth={isStacked ? "0.5" : "0.7"} />
                      {handleOnLeft ? (
                        <path d={`M ${cLeftX + cW} ${doorTop} L ${cLeftX} ${doorMidY} L ${cLeftX + cW} ${bodyBottomY}`} fill="none" stroke="#c026d3" strokeWidth={isStacked ? "0.5" : "0.6"} strokeDasharray="3,2" />
                      ) : (
                        <path d={`M ${cLeftX} ${doorTop} L ${cLeftX + cW} ${doorMidY} L ${cLeftX} ${bodyBottomY}`} fill="none" stroke="#c026d3" strokeWidth={isStacked ? "0.5" : "0.6"} strokeDasharray="3,2" />
                      )}
                      {showHandles && (
                        <>
                          <rect
                            x={cLeftX + cW / 2 - hLen / 2}
                            y={cTopY + drwH * 0.4 - hThick / 2}
                            width={hLen}
                            height={hThick}
                            rx={0.5}
                            fill={hColor}
                            stroke="#0f172a"
                            strokeWidth="0.3"
                          />
                          <rect
                            x={handleX}
                            y={doorTop + handleEdgeOffset}
                            width={hThick}
                            height={hLen}
                            rx={0.5}
                            fill={hColor}
                            stroke="#0f172a"
                            strokeWidth="0.3"
                          />
                        </>
                      )}
                    </g>
                  );
                } else if (cab.variant === 'wall_hood_new_flow') {
                  const centerSplit = cLeftX + cW / 2;
                  const gapSplit = Math.max(1.2, 20 * elevScale);
                  const lipH = 40 * elevScale;
                  const lipTopY = bodyBottomY - lipH;
                  const doorMidY = (cTopY + lipTopY) / 2;
                  const hoodHandleY = lipTopY - Math.max(8 * elevScale, 3) - hLen;
                  return (
                    <g>
                      {/* Visera frontal inferior de acero inoxidable de 40mm */}
                      <rect x={cLeftX} y={lipTopY} width={cW} height={lipH} fill="#cbd5e1" stroke="#0f172a" strokeWidth={isStacked ? "0.5" : "0.6"} />
                      <text x={centerSplit} y={lipTopY + lipH * 0.7} fontSize={Math.max(6, 11 * elevScale)} fill="#334155" fontWeight="bold" textAnchor="middle" fontFamily="monospace">NEW FLOW 60</text>
                      
                      {/* 2 Puertas batientes que cubren la campana */}
                      <line x1={centerSplit} y1={cTopY} x2={centerSplit} y2={lipTopY} stroke="#0f172a" strokeWidth={isStacked ? "0.5" : "0.7"} />
                      <path d={`M ${cLeftX} ${cTopY} L ${centerSplit} ${doorMidY} L ${cLeftX} ${lipTopY}`} fill="none" stroke="#c026d3" strokeWidth={isStacked ? "0.5" : "0.6"} strokeDasharray="3,2" />
                      <path d={`M ${cLeftX + cW} ${cTopY} L ${centerSplit} ${doorMidY} L ${cLeftX + cW} ${lipTopY}`} fill="none" stroke="#c026d3" strokeWidth={isStacked ? "0.5" : "0.6"} strokeDasharray="3,2" />
                      {showHandles && (
                        <>
                          <rect
                            x={centerSplit - gapSplit - hThick}
                            y={hoodHandleY}
                            width={hThick}
                            height={hLen}
                            rx={0.5}
                            fill={hColor}
                            stroke="#0f172a"
                            strokeWidth="0.3"
                          />
                          <rect
                            x={centerSplit + gapSplit}
                            y={hoodHandleY}
                            width={hThick}
                            height={hLen}
                            rx={0.5}
                            fill={hColor}
                            stroke="#0f172a"
                            strokeWidth="0.3"
                          />
                        </>
                      )}
                    </g>
                  );
                } else if (cab.variant === 'wall_over_fridge' && cab.overFridgeFrontType === 'lift_up') {
                  const hMidW = Math.min(cW * 0.35, 36 * elevScale);
                  const hMidX = cLeftX + (cW - hMidW) / 2;
                  return (
                    <g>
                      <path d={`M ${cLeftX} ${bodyBottomY} L ${cLeftX + cW / 2} ${cTopY} L ${cLeftX + cW} ${bodyBottomY}`} fill="none" stroke="#c026d3" strokeWidth={isStacked ? "0.5" : "0.6"} strokeDasharray="3,2" />
                      {showHandles && (
                        <rect
                          x={hMidX}
                          y={bodyBottomY - Math.max(4, 18 * elevScale) - hThick}
                          width={hMidW}
                          height={hThick}
                          rx={0.5}
                          fill={hColor}
                          stroke="#0f172a"
                          strokeWidth="0.3"
                        />
                      )}
                    </g>
                  );
                } else if (cab.variant === '2_doors' || cab.variant === 'wall_2_doors' || cab.variant === 'tall_2_doors' || (cab.variant === 'wall_over_fridge' && cab.overFridgeFrontType !== 'lift_up')) {
                  const doorMidY = isTall ? (groundY - 1050 * elevScale) : (cTopY + bodyH / 2);
                  const centerSplit = cLeftX + cW / 2;
                  const gapSplit = Math.max(1.2, 20 * elevScale);
                  return (
                    <g>
                      <line x1={centerSplit} y1={cTopY} x2={centerSplit} y2={bodyBottomY} stroke="#0f172a" strokeWidth={isStacked ? "0.5" : "0.7"} />
                      <path d={`M ${cLeftX} ${cTopY} L ${centerSplit} ${doorMidY} L ${cLeftX} ${bodyBottomY}`} fill="none" stroke="#c026d3" strokeWidth={isStacked ? "0.5" : "0.6"} strokeDasharray="3,2" />
                      <path d={`M ${cLeftX + cW} ${cTopY} L ${centerSplit} ${doorMidY} L ${cLeftX + cW} ${bodyBottomY}`} fill="none" stroke="#c026d3" strokeWidth={isStacked ? "0.5" : "0.6"} strokeDasharray="3,2" />
                      {showHandles && (
                        <>
                          <rect
                            x={centerSplit - gapSplit - hThick}
                            y={vHandleY}
                            width={hThick}
                            height={hLen}
                            rx={0.5}
                            fill={hColor}
                            stroke="#0f172a"
                            strokeWidth="0.3"
                          />
                          <rect
                            x={centerSplit + gapSplit}
                            y={vHandleY}
                            width={hThick}
                            height={hLen}
                            rx={0.5}
                            fill={hColor}
                            stroke="#0f172a"
                            strokeWidth="0.3"
                          />
                        </>
                      )}
                    </g>
                  );
                } else if (cab.variant === 'tall_split_2_doors') {
                  const splitH = Math.min(bodyH * 0.35, 700 * elevScale);
                  const ySplit = bodyBottomY - splitH;
                  const handleX = handleOnLeft
                    ? (cLeftX + handleEdgeOffset)
                    : (cLeftX + cW - handleEdgeOffset - hThick);

                  const upperMidY = (cTopY + ySplit) / 2;
                  const lowerMidY = (ySplit + bodyBottomY) / 2;

                  return (
                    <g>
                      <line x1={cLeftX} y1={ySplit} x2={cLeftX + cW} y2={ySplit} stroke="#0f172a" strokeWidth={isStacked ? "0.5" : "0.7"} />
                      {handleOnLeft ? (
                        <>
                          <path d={`M ${cLeftX + cW} ${cTopY} L ${cLeftX} ${upperMidY} L ${cLeftX + cW} ${ySplit}`} fill="none" stroke="#c026d3" strokeWidth={isStacked ? "0.5" : "0.6"} strokeDasharray="3,2" />
                          <path d={`M ${cLeftX + cW} ${ySplit} L ${cLeftX} ${lowerMidY} L ${cLeftX + cW} ${bodyBottomY}`} fill="none" stroke="#c026d3" strokeWidth={isStacked ? "0.5" : "0.6"} strokeDasharray="3,2" />
                        </>
                      ) : (
                        <>
                          <path d={`M ${cLeftX} ${cTopY} L ${cLeftX + cW} ${upperMidY} L ${cLeftX} ${ySplit}`} fill="none" stroke="#c026d3" strokeWidth={isStacked ? "0.5" : "0.6"} strokeDasharray="3,2" />
                          <path d={`M ${cLeftX} ${ySplit} L ${cLeftX + cW} ${lowerMidY} L ${cLeftX} ${bodyBottomY}`} fill="none" stroke="#c026d3" strokeWidth={isStacked ? "0.5" : "0.6"} strokeDasharray="3,2" />
                        </>
                      )}
                      {showHandles && (
                        <>
                          <rect
                            x={handleX}
                            y={ySplit - handleEdgeOffset - hLen}
                            width={hThick}
                            height={hLen}
                            rx={0.5}
                            fill={hColor}
                            stroke="#0f172a"
                            strokeWidth="0.3"
                          />
                          <rect
                            x={handleX}
                            y={ySplit + handleEdgeOffset}
                            width={hThick}
                            height={hLen}
                            rx={0.5}
                            fill={hColor}
                            stroke="#0f172a"
                            strokeWidth="0.3"
                          />
                        </>
                      )}
                    </g>
                  );
                } else if (cab.variant === 'tall_terminal_shelves' || cab.variant === 'tall_open') {
                  const shelfCount = 4;
                  return (
                    <g>
                      {Array.from({ length: shelfCount }).map((_, sIdx) => {
                        const shelfY = cTopY + (bodyH / (shelfCount + 1)) * (sIdx + 1);
                        return (
                          <line
                            key={`term-elev-shelf-${sIdx}`}
                            x1={cLeftX + 2}
                            y1={shelfY}
                            x2={cLeftX + cW - 2}
                            y2={shelfY}
                            stroke="#64748b"
                            strokeWidth={isStacked ? "0.6" : "0.8"}
                            strokeDasharray="3,2"
                          />
                        );
                      })}
                      <text
                        x={cLeftX + cW / 2}
                        y={cTopY + bodyH / 2}
                        fontSize={isStacked ? "4" : "5"}
                        fill="#64748b"
                        fontWeight="bold"
                        textAnchor="middle"
                        letterSpacing="0.4"
                        transform={`rotate(-90 ${cLeftX + cW / 2} ${cTopY + bodyH / 2})`}
                      >
                        REPISAS APERTURA LATERAL
                      </text>
                    </g>
                  );
                } else if (isTall && (cab.variant?.includes('oven') || cab.variant === 'tall_oven_micro' || cab.variant === 'tall_oven_vent')) {
                  const baseRefMm = (cab.variant === 'tall_oven_micro') ? 600 : 700;
                  const lowerDoorH = Math.min(bodyH * 0.35, baseRefMm * elevScale);
                  const ovenH = Math.min(bodyH * 0.30, 600 * elevScale);
                  const microH = Math.min(bodyH * 0.18, 380 * elevScale);
                  
                  const yLowerSplit = bodyBottomY - lowerDoorH;
                  const yOvenTop = yLowerSplit - ovenH;
                  const yMicroTop = yOvenTop - microH;
                  const upperDoorH = yMicroTop - cTopY;
                  
                  const handleX = handleOnLeft
                    ? (cLeftX + handleEdgeOffset)
                    : (cLeftX + cW - handleEdgeOffset - hThick);
                  const lowerDoorMidY = (yLowerSplit + bodyBottomY) / 2;
                  const upperDoorMidY = (cTopY + yMicroTop) / 2;

                  return (
                    <g>
                      <line x1={cLeftX} y1={yLowerSplit} x2={cLeftX + cW} y2={yLowerSplit} stroke="#0f172a" strokeWidth={isStacked ? "0.6" : "0.8"} />
                      {cab.towerLowerType === 'drawers' ? (
                        (() => {
                          const drawerSplitY = (yLowerSplit + bodyBottomY) / 2;
                          const hMidW = Math.min(cW * 0.5, 40 * elevScale);
                          const hMidX = cLeftX + (cW - hMidW) / 2;
                          return (
                            <g>
                              <line x1={cLeftX} y1={drawerSplitY} x2={cLeftX + cW} y2={drawerSplitY} stroke="#0f172a" strokeWidth={isStacked ? "0.6" : "0.8"} />
                              {showHandles && (
                                <>
                                  <rect x={hMidX} y={drawerSplitY + 4} width={hMidW} height={hThick} rx={0.5} fill={hColor} stroke="#0f172a" strokeWidth="0.3" />
                                  <rect x={hMidX} y={yLowerSplit + 4} width={hMidW} height={hThick} rx={0.5} fill={hColor} stroke="#0f172a" strokeWidth="0.3" />
                                </>
                              )}
                            </g>
                          );
                        })()
                      ) : (
                        <>
                          {handleOnLeft ? (
                            <path d={`M ${cLeftX + cW} ${yLowerSplit} L ${cLeftX} ${lowerDoorMidY} L ${cLeftX + cW} ${bodyBottomY}`} fill="none" stroke="#c026d3" strokeWidth={isStacked ? "0.5" : "0.6"} strokeDasharray="3,2" />
                          ) : (
                            <path d={`M ${cLeftX} ${yLowerSplit} L ${cLeftX + cW} ${lowerDoorMidY} L ${cLeftX} ${bodyBottomY}`} fill="none" stroke="#c026d3" strokeWidth={isStacked ? "0.5" : "0.6"} strokeDasharray="3,2" />
                          )}
                          {showHandles && (
                            <rect
                              x={handleX}
                              y={yLowerSplit + handleEdgeOffset}
                              width={hThick}
                              height={hLen}
                              rx={0.5}
                              fill={hColor}
                              stroke="#0f172a"
                              strokeWidth="0.3"
                            />
                          )}
                        </>
                      )}

                      <rect
                        x={cLeftX + 2}
                        y={yOvenTop + 1}
                        width={cW - 4}
                        height={ovenH - 2}
                        fill="#1e293b"
                        stroke="#0f172a"
                        strokeWidth={isStacked ? "0.6" : "0.8"}
                      />
                      <rect
                        x={cLeftX + 4}
                        y={yOvenTop + 3}
                        width={cW - 8}
                        height={ovenH - 6}
                        fill="#0f172a"
                        stroke="#475569"
                        strokeWidth="0.4"
                      />
                      <text
                        x={cLeftX + cW / 2}
                        y={yOvenTop + ovenH / 2 + 2}
                        fontSize={isStacked ? "4.2" : "5"}
                        fontWeight="bold"
                        fill="#94a3b8"
                        stroke="none"
                        textAnchor="middle"
                      >
                        HORNO 60cm
                      </text>

                      <line x1={cLeftX} y1={yMicroTop} x2={cLeftX + cW} y2={yMicroTop} stroke="#0f172a" strokeWidth={isStacked ? "0.6" : "0.8"} />
                      <rect
                        x={cLeftX + 2}
                        y={yMicroTop + 1}
                        width={cW - 4}
                        height={microH - 2}
                        fill="#334155"
                        stroke="#0f172a"
                        strokeWidth={isStacked ? "0.6" : "0.8"}
                      />
                      <text
                        x={cLeftX + cW / 2}
                        y={yMicroTop + microH / 2 + 2}
                        fontSize={isStacked ? "4" : "4.8"}
                        fontWeight="bold"
                        fill="#cbd5e1"
                        stroke="none"
                        textAnchor="middle"
                      >
                        MICROONDAS
                      </text>

                      {upperDoorH > 8 && (
                        <>
                          {handleOnLeft ? (
                            <path d={`M ${cLeftX + cW} ${cTopY} L ${cLeftX} ${upperDoorMidY} L ${cLeftX + cW} ${yMicroTop}`} fill="none" stroke="#c026d3" strokeWidth={isStacked ? "0.5" : "0.6"} strokeDasharray="3,2" />
                          ) : (
                            <path d={`M ${cLeftX} ${cTopY} L ${cLeftX + cW} ${upperDoorMidY} L ${cLeftX} ${yMicroTop}`} fill="none" stroke="#c026d3" strokeWidth={isStacked ? "0.5" : "0.6"} strokeDasharray="3,2" />
                          )}
                          {showHandles && (
                            <rect
                              x={handleX}
                              y={yMicroTop - handleEdgeOffset - hLen}
                              width={hThick}
                              height={hLen}
                              rx={0.5}
                              fill={hColor}
                              stroke="#0f172a"
                              strokeWidth="0.3"
                            />
                          )}
                        </>
                      )}
                    </g>
                  );
                } else {
                  const doorMidY = isTall ? (groundY - 1050 * elevScale) : (cTopY + bodyH / 2);
                  const handleX = handleOnLeft
                    ? (cLeftX + handleEdgeOffset)
                    : (cLeftX + cW - handleEdgeOffset - hThick);

                  return (
                    <g>
                      {handleOnLeft ? (
                        <path d={`M ${cLeftX + cW} ${cTopY} L ${cLeftX} ${doorMidY} L ${cLeftX + cW} ${bodyBottomY}`} fill="none" stroke="#c026d3" strokeWidth={isStacked ? "0.5" : "0.6"} strokeDasharray="3,2" />
                      ) : (
                        <path d={`M ${cLeftX} ${cTopY} L ${cLeftX + cW} ${doorMidY} L ${cLeftX} ${bodyBottomY}`} fill="none" stroke="#c026d3" strokeWidth={isStacked ? "0.5" : "0.6"} strokeDasharray="3,2" />
                      )}
                      {showHandles && (
                        <rect
                          x={handleX}
                          y={vHandleY}
                          width={hThick}
                          height={hLen}
                          rx={0.5}
                          fill={hColor}
                          stroke="#0f172a"
                          strokeWidth="0.3"
                        />
                      )}
                    </g>
                  );
                }
              })()}

              {/* Laterales vistos al piso para Aéreo Sobre Refrigerador */}
              {cab.variant === 'wall_over_fridge' && (cab.leftCoverPanel?.enabled || cab.rightCoverPanel?.enabled) && (() => {
                const leftThickPx = Math.max(1.8, ((cab.leftCoverPanel?.thickness || 1.8) * 10) * elevScale);
                const rightThickPx = Math.max(1.8, ((cab.rightCoverPanel?.thickness || 1.8) * 10) * elevScale);
                const leftH = cab.leftCoverPanel?.extendToFloor ? Math.max(bodyH, groundY - cTopY) : bodyH;
                const rightH = cab.rightCoverPanel?.extendToFloor ? Math.max(bodyH, groundY - cTopY) : bodyH;
                return (
                  <g>
                    {cab.leftCoverPanel?.enabled && (
                      <rect
                        x={cLeftX - leftThickPx}
                        y={cTopY}
                        width={leftThickPx}
                        height={leftH}
                        fill="#e2e8f0"
                        stroke="#0f172a"
                        strokeWidth={isStacked ? "0.5" : "0.7"}
                      />
                    )}
                    {cab.rightCoverPanel?.enabled && (
                      <rect
                        x={cLeftX + cW}
                        y={cTopY}
                        width={rightThickPx}
                        height={rightH}
                        fill="#e2e8f0"
                        stroke="#0f172a"
                        strokeWidth={isStacked ? "0.5" : "0.7"}
                      />
                    )}
                  </g>
                );
              })()}

              {/* Cota de Ancho del Módulo */}
              <g stroke="#000" strokeWidth={isStacked ? "0.5" : "0.6"}>
                <line x1={cLeftX} y1={cTopY - (isStacked ? 4 : 6)} x2={cLeftX + cW} y2={cTopY - (isStacked ? 4 : 6)} />
                <line x1={cLeftX} y1={cTopY - (isStacked ? 7 : 10)} x2={cLeftX} y2={cTopY - (isStacked ? 1 : 2)} />
                <line x1={cLeftX + cW} y1={cTopY - (isStacked ? 7 : 10)} x2={cLeftX + cW} y2={cTopY - (isStacked ? 1 : 2)} />
                <text x={cLeftX + cW / 2} y={cTopY - (isStacked ? 5 : 8)} fontSize={isStacked ? "5.5" : "6.5"} fontWeight="bold" fill="#000" stroke="none" textAnchor="middle">
                  {cItem.widthMm}
                </text>
              </g>
            </g>
          );
        })}

        {/* Cota de Altura Total Muro a la Izquierda (h=2200) */}
        <g stroke="#c026d3" strokeWidth={isStacked ? "0.6" : "0.7"}>
          <line x1={wallStartX - (isStacked ? 7 : 10)} y1={groundY} x2={wallStartX - (isStacked ? 7 : 10)} y2={groundY - 2200 * elevScale} />
          <line x1={wallStartX - (isStacked ? 10 : 14)} y1={groundY} x2={wallStartX - (isStacked ? 4 : 6)} y2={groundY} />
          <line x1={wallStartX - (isStacked ? 10 : 14)} y1={groundY - 2200 * elevScale} x2={wallStartX - (isStacked ? 4 : 6)} y2={groundY - 2200 * elevScale} />
          <text
            x={wallStartX - (isStacked ? 12 : 16)}
            y={groundY - 1100 * elevScale}
            fontSize={isStacked ? "5.5" : "7"}
            fontWeight="bold"
            fill="#c026d3"
            stroke="none"
            textAnchor="end"
          >
            2200
          </text>
        </g>

        {/* Cota Total Longitud del Muro al Pie */}
        <g stroke="#0f172a" strokeWidth={isStacked ? "0.6" : "0.7"}>
          <line x1={wallStartX} y1={groundY + (isStacked ? 13 : 18)} x2={wallStartX + wallDrawW} y2={groundY + (isStacked ? 13 : 18)} />
          <line x1={wallStartX} y1={groundY + (isStacked ? 10 : 14)} x2={wallStartX} y2={groundY + (isStacked ? 16 : 22)} />
          <line x1={wallStartX + wallDrawW} y1={groundY + (isStacked ? 10 : 14)} x2={wallStartX + wallDrawW} y2={groundY + (isStacked ? 16 : 22)} />
          <text
            x={wallStartX + wallDrawW / 2}
            y={groundY + (isStacked ? 21 : 28)}
            fontSize={isStacked ? "6" : "7"}
            fontWeight="bold"
            fill="#0f172a"
            stroke="none"
            textAnchor="middle"
          >
            {effectiveWallLenMm}
          </text>
        </g>

        {/* ======================================================== */}
        {/* ELEVACIÓN ISLA (SI EXISTE Y ESTÁ ACTIVA EN ESTA VISTA)   */}
        {/* ======================================================== */}
        {hasIsland && (() => {
          const islTotalH = 900;
          const islScaleH = islTotalH * elevScale;
          const cTopH = 20 * elevScale;
          const islBodyH = (islTotalH - socleHMm - 20) * elevScale;
          const bodyH = islBodyH;
          const bodyTopY = groundY - islScaleH + cTopH;
          const bodyBottomY = groundY - socleScaleH;
          const islTopY = groundY - islScaleH;

          let currentIslX = islStartX;

          return (
            <g key="elev-island-group">
              {/* Línea divisoria arquitectónica discontinua */}
              <line
                x1={sepMidX}
                y1={groundY - 2200 * elevScale}
                x2={sepMidX}
                y2={groundY + 15}
                stroke="#cbd5e1"
                strokeWidth="0.8"
                strokeDasharray="4,3"
              />

              {/* Título Elevación Isla */}
              <text
                x={islStartX + islDrawW / 2}
                y={islTopY - (isStacked ? 7 : 14)}
                fontSize={isStacked ? "5.5" : "6.5"}
                fontWeight="bold"
                fill="#d97706"
                textAnchor="middle"
                letterSpacing="0.4"
              >
                ELEVACIÓN ISLA
              </text>

              {/* Zócalo General Isla */}
              <rect
                x={islStartX}
                y={bodyBottomY}
                width={islDrawW}
                height={socleScaleH}
                fill="#e2e8f0"
                stroke="#cbd5e1"
                strokeWidth="0.6"
              />

              {/* Módulos Isla */}
              {islandCabs.map((cab, ii) => {
                const cWMm = Math.round(cab.width * 10);
                const cW = cWMm * elevScale;
                const cLeftX = currentIslX;
                currentIslX += cW;

                const hConfig = cab.handleConfig || kState.handleConfig;
                const isGolaActive = kState.golaSystem !== 'none';
                const showHandles = !isGolaActive && hConfig && hConfig.model !== 'none';
                const hLen = Math.max(3.0, (hConfig?.lengthMm ?? 128) * elevScale);
                const hThick = Math.max(1.0, 14 * elevScale);
                const hColor = hConfig?.color === 'black' ? '#09090b' : (hConfig?.color === 'gold' ? '#b45309' : '#334155');

                return (
                  <g key={`isl-side-cab-${ii}`}>
                    {/* Patas de refuerzo */}
                    <rect
                      x={cLeftX + Math.max(2, cW * 0.08)}
                      y={bodyBottomY}
                      width={Math.max(2, cW * 0.04)}
                      height={socleScaleH}
                      fill="#94a3b8"
                      stroke="#475569"
                      strokeWidth="0.4"
                    />
                    <rect
                      x={cLeftX + cW - Math.max(2, cW * 0.08) - Math.max(2, cW * 0.04)}
                      y={bodyBottomY}
                      width={Math.max(2, cW * 0.04)}
                      height={socleScaleH}
                      fill="#94a3b8"
                      stroke="#475569"
                      strokeWidth="0.4"
                    />

                    {/* Casco Principal Isla */}
                    <rect
                      x={cLeftX}
                      y={bodyTopY}
                      width={cW}
                      height={bodyH}
                      fill="#ffffff"
                      stroke="#0f172a"
                      strokeWidth={isStacked ? "0.9" : "1.1"}
                    />

                    {/* Frentes de Cajones / Puertas */}
                    {(() => {
                      const v = (cab.variant || '').toLowerCase();
                      const dCount = (cab as any).drawersCount || 0;

                      if (v.includes('4_drawer') || v.includes('4_caj') || v === 'island_4_drawers' || v === '4_drawers' || v === 'place_island_4_drawers' || dCount === 4) {
                        const dH = bodyH / 4;
                        return (
                          <g>
                            {[1, 2, 3].map(di => (
                              <line key={`drw-${di}`} x1={cLeftX} y1={bodyTopY + dH * di} x2={cLeftX + cW} y2={bodyTopY + dH * di} stroke="#0f172a" strokeWidth={isStacked ? "0.5" : "0.7"} />
                            ))}
                            {showHandles && [0, 1, 2, 3].map(di => (
                              <rect
                                key={`drw-h-${di}`}
                                x={cLeftX + cW / 2 - hLen / 2}
                                y={bodyTopY + di * dH + dH * 0.35 - hThick / 2}
                                width={hLen}
                                height={hThick}
                                rx={0.5}
                                fill={hColor}
                                stroke="#0f172a"
                                strokeWidth="0.3"
                              />
                            ))}
                          </g>
                        );
                      } else if (v === 'cooktop_3_drawers' || v === 'base_cooktop_3_drawers' || v === 'place_island_cooktop_3_drawers') {
                        const d1 = bodyH * 0.25;
                        const d2 = bodyH * 0.50;
                        return (
                          <g>
                            <rect x={cLeftX} y={bodyTopY} width={cW} height={d1} fill="#f1f5f9" stroke="#0f172a" strokeWidth={isStacked ? "0.5" : "0.7"} />
                            <line x1={cLeftX} y1={bodyTopY + d1} x2={cLeftX + cW} y2={bodyTopY + d1} stroke="#0f172a" strokeWidth={isStacked ? "0.5" : "0.7"} />
                            <line x1={cLeftX} y1={bodyTopY + d2} x2={cLeftX + cW} y2={bodyTopY + d2} stroke="#0f172a" strokeWidth={isStacked ? "0.5" : "0.7"} />
                            {showHandles && (
                              <>
                                <rect x={cLeftX + cW / 2 - hLen / 2} y={bodyTopY + d1 * 0.35} width={hLen} height={hThick} rx={0.5} fill={hColor} stroke="#0f172a" strokeWidth="0.3" />
                                <rect x={cLeftX + cW / 2 - hLen / 2} y={bodyTopY + d1 + (d2 - d1) * 0.35} width={hLen} height={hThick} rx={0.5} fill={hColor} stroke="#0f172a" strokeWidth="0.3" />
                                <rect x={cLeftX + cW / 2 - hLen / 2} y={bodyTopY + d2 + (bodyH - d2) * 0.35} width={hLen} height={hThick} rx={0.5} fill={hColor} stroke="#0f172a" strokeWidth="0.3" />
                              </>
                            )}
                          </g>
                        );
                      } else if (v.includes('2_drawers_1_pot') || v.includes('2_caj_1_oll') || v.includes('1_pot') || v === 'island_2_drawers_1_pot' || v === '2_drawers_1_pot' || v === 'place_island_2_drawers_1_pot') {
                        const d1 = bodyH * 0.25;
                        const d2 = bodyH * 0.50;
                        return (
                          <g>
                            <line x1={cLeftX} y1={bodyTopY + d1} x2={cLeftX + cW} y2={bodyTopY + d1} stroke="#0f172a" strokeWidth={isStacked ? "0.5" : "0.7"} />
                            <line x1={cLeftX} y1={bodyTopY + d2} x2={cLeftX + cW} y2={bodyTopY + d2} stroke="#0f172a" strokeWidth={isStacked ? "0.5" : "0.7"} />
                            {showHandles && (
                              <>
                                <rect x={cLeftX + cW / 2 - hLen / 2} y={bodyTopY + d1 * 0.35} width={hLen} height={hThick} rx={0.5} fill={hColor} stroke="#0f172a" strokeWidth="0.3" />
                                <rect x={cLeftX + cW / 2 - hLen / 2} y={bodyTopY + d1 + (d2 - d1) * 0.35} width={hLen} height={hThick} rx={0.5} fill={hColor} stroke="#0f172a" strokeWidth="0.3" />
                                <rect x={cLeftX + cW / 2 - hLen / 2} y={bodyTopY + d2 + (bodyH - d2) * 0.35} width={hLen} height={hThick} rx={0.5} fill={hColor} stroke="#0f172a" strokeWidth="0.3" />
                              </>
                            )}
                          </g>
                        );
                      } else if (v.includes('veggie') || v === '3_drawers_veggie' || v === 'base_3_drawers_veggie') {
                        const d1 = bodyH * 0.24;
                        const d2 = bodyH * 0.57;
                        const cutW = Math.min(cW * 0.55, 26);
                        const cutH = Math.max(3.5, 4.5 * elevScale);
                        const cutX = cLeftX + (cW - cutW) / 2;
                        const rx = cutH / 2;
                        return (
                          <g>
                            <line x1={cLeftX} y1={bodyTopY + d1} x2={cLeftX + cW} y2={bodyTopY + d1} stroke="#0f172a" strokeWidth={isStacked ? "0.5" : "0.7"} />
                            <line x1={cLeftX} y1={bodyTopY + d2} x2={cLeftX + cW} y2={bodyTopY + d2} stroke="#0f172a" strokeWidth={isStacked ? "0.5" : "0.7"} />
                            <rect x={cutX} y={bodyTopY + d1 / 2 - cutH / 2} width={cutW} height={cutH} rx={rx} ry={rx} fill="#e2e8f0" stroke="#0f172a" strokeWidth="0.4" />
                            <rect x={cutX} y={bodyTopY + d1 + (d2 - d1) / 2 - cutH / 2} width={cutW} height={cutH} rx={rx} ry={rx} fill="#e2e8f0" stroke="#0f172a" strokeWidth="0.4" />
                            <rect x={cutX} y={bodyTopY + d2 + (bodyH - d2) / 2 - cutH / 2} width={cutW} height={cutH} rx={rx} ry={rx} fill="#e2e8f0" stroke="#0f172a" strokeWidth="0.4" />
                          </g>
                        );
                      } else if (v.includes('2_pot') || v.includes('pot_drawer') || v.includes('2_drawer') || v.includes('2_caj') || v === 'place_island' || v === 'island_2_pot_drawers' || v === '2_pot_drawers' || dCount === 2) {
                        const dH = bodyH / 2;
                        return (
                          <g>
                            <line x1={cLeftX} y1={bodyTopY + dH} x2={cLeftX + cW} y2={bodyTopY + dH} stroke="#0f172a" strokeWidth={isStacked ? "0.5" : "0.7"} />
                            {showHandles && [0, 1].map(di => (
                              <rect
                                key={`pot-h-${di}`}
                                x={cLeftX + cW / 2 - hLen / 2}
                                y={bodyTopY + di * dH + dH * 0.35 - hThick / 2}
                                width={hLen}
                                height={hThick}
                                rx={0.5}
                                fill={hColor}
                                stroke="#0f172a"
                                strokeWidth="0.3"
                              />
                            ))}
                          </g>
                        );
                      } else if (v.includes('1_door') || v.includes('1_puerta') || v === 'island_1_door' || v === 'place_island_1_door') {
                        const doorMidY = bodyTopY + bodyH / 2;
                        return (
                          <g>
                            <path d={`M ${cLeftX} ${bodyTopY} L ${cLeftX + cW} ${doorMidY} L ${cLeftX} ${bodyBottomY}`} fill="none" stroke="#c026d3" strokeWidth={isStacked ? "0.5" : "0.6"} strokeDasharray="3,2" />
                            {showHandles && (
                              <rect
                                x={cLeftX + cW - 6 - hThick}
                                y={bodyTopY + 6}
                                width={hThick}
                                height={hLen}
                                rx={0.5}
                                fill={hColor}
                                stroke="#0f172a"
                                strokeWidth="0.3"
                              />
                            )}
                          </g>
                        );
                      } else {
                        const centerSplit = cLeftX + cW / 2;
                        const doorMidY = bodyTopY + bodyH / 2;
                        return (
                          <g>
                            <line x1={centerSplit} y1={bodyTopY} x2={centerSplit} y2={bodyBottomY} stroke="#0f172a" strokeWidth={isStacked ? "0.5" : "0.7"} />
                            <path d={`M ${cLeftX} ${bodyTopY} L ${centerSplit} ${doorMidY} L ${cLeftX} ${bodyBottomY}`} fill="none" stroke="#c026d3" strokeWidth={isStacked ? "0.5" : "0.6"} strokeDasharray="3,2" />
                            <path d={`M ${cLeftX + cW} ${bodyTopY} L ${centerSplit} ${doorMidY} L ${cLeftX + cW} ${bodyBottomY}`} fill="none" stroke="#c026d3" strokeWidth={isStacked ? "0.5" : "0.6"} strokeDasharray="3,2" />
                            {showHandles && (
                              <>
                                <rect x={centerSplit - 3 - hThick} y={bodyTopY + 6} width={hThick} height={hLen} rx={0.5} fill={hColor} stroke="#0f172a" strokeWidth="0.3" />
                                <rect x={centerSplit + 3} y={bodyTopY + 6} width={hThick} height={hLen} rx={0.5} fill={hColor} stroke="#0f172a" strokeWidth="0.3" />
                              </>
                            )}
                          </g>
                        );
                      }
                    })()}

                    {/* Cota individual de ancho del módulo isla */}
                    <g stroke="#000" strokeWidth={isStacked ? "0.5" : "0.6"}>
                      <line x1={cLeftX} y1={bodyTopY - (isStacked ? 4 : 6)} x2={cLeftX + cW} y2={bodyTopY - (isStacked ? 4 : 6)} />
                      <line x1={cLeftX} y1={bodyTopY - (isStacked ? 7 : 10)} x2={cLeftX} y2={bodyTopY - (isStacked ? 1 : 2)} />
                      <line x1={cLeftX + cW} y1={bodyTopY - (isStacked ? 7 : 10)} x2={cLeftX + cW} y2={bodyTopY - (isStacked ? 1 : 2)} />
                      <text x={cLeftX + cW / 2} y={bodyTopY - (isStacked ? 5 : 8)} fontSize={isStacked ? "5" : "6"} fontWeight="bold" fill="#000" stroke="none" textAnchor="middle">
                        {cWMm}
                      </text>
                    </g>
                  </g>
                );
              })}

              {/* Cubierta Isla Continua (+0.90) con Respaldo en Rojo */}
              <rect
                x={islStartX - 2}
                y={islTopY}
                width={islDrawW + 4}
                height={cTopH}
                fill="#fecdd3"
                stroke="#e11d48"
                strokeWidth="0.8"
              />

              {/* Cota Total Ancho Isla Inferior */}
              <g stroke="#000" strokeWidth={isStacked ? "0.6" : "0.7"}>
                <line x1={islStartX} y1={groundY + (isStacked ? 13 : 18)} x2={islStartX + islDrawW} y2={groundY + (isStacked ? 13 : 18)} />
                <line x1={islStartX} y1={groundY + (isStacked ? 10 : 14)} x2={islStartX} y2={groundY + (isStacked ? 16 : 22)} />
                <line x1={islStartX + islDrawW} y1={groundY + (isStacked ? 10 : 14)} x2={islStartX + islDrawW} y2={groundY + (isStacked ? 16 : 22)} />
                <text x={islStartX + islDrawW / 2} y={groundY + (isStacked ? 21 : 28)} fontSize={isStacked ? "6" : "7"} fontWeight="bold" fill="#000" stroke="none" textAnchor="middle">
                  {islandTotalWidthMm}
                </text>
              </g>

              {/* Cota Altura Isla (900 mm) a la Derecha */}
              <g stroke="#e11d48" strokeWidth={isStacked ? "0.5" : "0.6"}>
                <line x1={islStartX + islDrawW + (isStacked ? 4 : 6)} y1={groundY} x2={islStartX + islDrawW + (isStacked ? 4 : 6)} y2={islTopY} />
                <line x1={islStartX + islDrawW + (isStacked ? 2 : 3)} y1={groundY} x2={islStartX + islDrawW + (isStacked ? 6 : 9)} y2={groundY} />
                <line x1={islStartX + islDrawW + (isStacked ? 2 : 3)} y1={islTopY} x2={islStartX + islDrawW + (isStacked ? 6 : 9)} y2={islTopY} />
                <text
                  x={islStartX + islDrawW + (isStacked ? 8 : 11)}
                  y={groundY - islTotalH / 2 + 2}
                  fontSize={isStacked ? "4.5" : "5.5"}
                  fontWeight="bold"
                  fill="#e11d48"
                  stroke="none"
                  textAnchor="start"
                >
                  900
                </text>
              </g>
            </g>
          );
        })()}
      </svg>
    );
  };

  return (
    <div className="fixed inset-0 z-[100] bg-neutral-800 text-black flex flex-col overflow-hidden">
      {/* Header Superior Fijo Integrado (Opción 1) */}
      <header className="sticky top-0 left-0 right-0 z-40 print:hidden w-full bg-slate-900/95 border-b border-slate-800 backdrop-blur-md px-4 py-2.5 shadow-xl flex flex-wrap items-center justify-between gap-3 shrink-0">
        {/* Identificación y Título */}
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 text-xs font-bold text-orange-400 border-r border-slate-700 pr-3">
            <FileText size={16} className="text-orange-500 shrink-0" />
            <span className="tracking-wider uppercase">PLANOS DE FABRICACIÓN</span>
          </div>
          <span className="hidden xl:inline-block text-[11px] text-slate-400 font-medium">
            Láminas Técnicas A3 &middot; Despiece CNC &middot; BOM
          </span>
        </div>

        {/* Acciones Técnicas y Exportaciones */}
        {canAccessIndustrialOutputs ? (
          <div className="flex flex-wrap items-center gap-2">
            {/* Botón Principal: Descargar Planos Completos A3 en PDF */}
            <button 
              onClick={handleExportA3}
              disabled={isExportingA3}
              className="bg-orange-500 hover:bg-orange-600 disabled:opacity-50 active:scale-95 text-white px-3 py-1.5 rounded-lg font-bold uppercase text-[11px] tracking-wider shadow-sm flex items-center gap-1.5 transition-all cursor-pointer"
              title="Generar y descargar todos los planos y despieces en formato A3 de alta resolución"
            >
              {isExportingA3 ? (
                <>
                  <Loader2 size={14} className="animate-spin text-white" />
                  <span>Generando ({exportProgress ? `${exportProgress.current}/${exportProgress.total}` : '...'})</span>
                </>
              ) : (
                <>
                  <Download size={14} />
                  <span>Planos PDF (A3)</span>
                </>
              )}
            </button>

            {generatedPdfUrl && (
              <a
                href={generatedPdfUrl}
                target="_blank"
                rel="noopener noreferrer"
                download="planos_fabricacion_cocina_A3.pdf"
                className="bg-green-600 hover:bg-green-500 text-white px-3 py-1.5 rounded-lg font-bold uppercase text-[11px] tracking-wider shadow-sm flex items-center gap-1.5 animate-pulse cursor-pointer"
                title="Haz clic para abrir o descargar directamente el PDF generado"
              >
                <Download size={14} />
                <span>PDF Listo</span>
              </a>
            )}

            {/* Botón Secundario: Ficha Técnica PDF Directo */}
            <button 
              onClick={() => exportKitchenPDF(kState.cabinets, state)}
              className="bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white px-3 py-1.5 rounded-lg font-bold uppercase text-[11px] tracking-wider shadow-sm flex items-center gap-1.5 transition-all cursor-pointer"
              title="Descargar archivo PDF con despiece de corte, resumen de cubicación y herrajes"
            >
              <FileText size={14} />
              <span>Ficha (BOM)</span>
            </button>

            {/* Botón CAD/CAM: Exportar Excel de Corte y Materiales */}
            <button 
              onClick={exportKitchenToExcel}
              className="bg-emerald-700 hover:bg-emerald-600 active:scale-95 text-white px-3 py-1.5 rounded-lg font-bold uppercase text-[11px] tracking-wider shadow-sm flex items-center gap-1.5 transition-all cursor-pointer"
              title="Descargar planilla Excel CAD/CAM para seccionadoras y centros de corte"
            >
              <FileSpreadsheet size={14} />
              <span>Excel CAD/CAM</span>
            </button>

            {/* Botón Industria 4.0: Etiquetas de Producción con Código QR */}
            <button 
              onClick={handleExportLabels}
              disabled={isExportingLabels}
              className="bg-purple-600 hover:bg-purple-700 disabled:opacity-50 active:scale-95 text-white px-3 py-1.5 rounded-lg font-bold uppercase text-[11px] tracking-wider shadow-sm flex items-center gap-1.5 transition-all cursor-pointer"
              title="Generar hoja de etiquetas adhesivas de corte y mecanizado con código QR y cantos"
            >
              {isExportingLabels ? (
                <Loader2 size={14} className="animate-spin text-white" />
              ) : (
                <QrCode size={14} />
              )}
              <span>Etiquetas QR</span>
            </button>

            {/* Botón Industria 4.0: Exportar Paquete DXF para CNC */}
            <button 
              onClick={handleExportAllDxf}
              disabled={isExportingDxf}
              className="bg-blue-600 hover:bg-blue-700 disabled:opacity-50 active:scale-95 text-white px-3 py-1.5 rounded-lg font-bold uppercase text-[11px] tracking-wider shadow-sm flex items-center gap-1.5 transition-all cursor-pointer"
              title="Descargar paquete ZIP con subcarpetas por mueble y archivos DXF con capas CNC para centros de corte"
            >
              {isExportingDxf ? (
                <Loader2 size={14} className="animate-spin text-white" />
              ) : (
                <Cpu size={14} />
              )}
              <span>DXF CNC</span>
            </button>

            {/* Botón CAD/BIM: Exportar Paquete 3D & OpenBIM (.OBJ, .IFC, .DXF 3D, .ZIP) */}
            <button 
              onClick={() => setIsBimModalOpen(true)}
              className="bg-indigo-600 hover:bg-indigo-700 active:scale-95 text-white px-3 py-1.5 rounded-lg font-bold uppercase text-[11px] tracking-wider shadow-sm flex items-center gap-1.5 transition-all cursor-pointer"
              title="Descargar paquete de modelado 3D y OpenBIM (.OBJ, .IFC, .DXF 3D y .ZIP) para Revit, SketchUp, Archicad y Blender"
            >
              <Box size={14} />
              <span>Pack 3D / BIM</span>
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-orange-500/10 border border-orange-500/30 text-orange-300 text-xs font-semibold">
              <FileText size={14} className="text-orange-400" />
              <span>Vista de Consulta Técnica</span>
              <span className="text-[10px] text-slate-400 font-normal hidden sm:inline">(Archivos CAD/CAM, CNC y despieces de taller reservados para Fábrica)</span>
            </div>
          </div>
        )}

        {/* Lado Derecho: Comercial, Imprimir y Cerrar */}
        <div className="flex items-center gap-2">
          {/* Botón Comercial: Cotización Dual B2B & Retail */}
          {canAccessIndustrialOutputs && (
            <button 
              onClick={() => setIsB2BQuoteOpen(true)}
              className="bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-500 hover:to-orange-500 active:scale-95 text-white px-3.5 py-1.5 rounded-lg font-bold uppercase text-[11px] tracking-wider shadow-md flex items-center gap-1.5 transition-all cursor-pointer border border-amber-400/30"
              title="Abrir cotizador comercial B2B & Retail con desglose de costos y márgenes"
            >
              <DollarSign size={14} />
              <span>Cotización B2B / Retail</span>
            </button>
          )}

          {/* Botón: Personalizar Datos de Proyecto y Cliente */}
          <button 
            onClick={() => {
              setTempProjectName(projectName);
              setTempClientName(clientName);
              setIsEditingInfo(true);
            }}
            className="bg-slate-800 hover:bg-slate-700 active:scale-95 text-slate-200 hover:text-white px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-slate-700 transition-all flex items-center gap-1.5 cursor-pointer"
            title="Personalizar Nombre de Proyecto y Cliente para el membrete/cajetín de las láminas"
          >
            <Edit3 size={13} className="text-orange-400" />
            <span className="truncate max-w-[140px] hidden md:inline">{projectName}</span>
          </button>

          <button 
            onClick={() => window.print()}
            className="bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-slate-700 transition-all flex items-center gap-1 cursor-pointer"
            title="Imprimir"
          >
            <Printer size={14} />
          </button>

          <button 
            onClick={() => state.setIsPrinting(false)}
            className="bg-slate-800 hover:bg-rose-600 text-slate-300 hover:text-white px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-700 transition-all flex items-center gap-1.5 cursor-pointer ml-1"
            title="Cerrar vista de planos (Esc)"
          >
            <X size={15} />
            <span>Cerrar</span>
          </button>
        </div>
      </header>

      {/* Modal para Editar Proyecto y Cliente */}
      {isEditingInfo && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-xl p-6 max-w-md w-full shadow-2xl text-white">
            <h3 className="text-base font-bold mb-4 flex items-center gap-2 text-orange-400">
              <Edit3 size={18} />
              <span>Membrete Técnico de Láminas</span>
            </h3>
            <div className="space-y-4 text-xs">
              <div>
                <label className="block text-slate-300 font-semibold mb-1">Nombre del Proyecto:</label>
                <input 
                  type="text" 
                  value={tempProjectName} 
                  onChange={(e) => setTempProjectName(e.target.value)} 
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-white font-medium focus:outline-hidden focus:border-orange-500"
                  placeholder="Ej: COCINA RESIDENCIAL LAS CONDES"
                />
              </div>
              <div>
                <label className="block text-slate-300 font-semibold mb-1">Cliente / Propietario:</label>
                <input 
                  type="text" 
                  value={tempClientName} 
                  onChange={(e) => setTempClientName(e.target.value)} 
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-white font-medium focus:outline-hidden focus:border-orange-500"
                  placeholder="Ej: FAMILIA PÉREZ GONZÁLEZ"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 mt-6">
              <button 
                onClick={() => setIsEditingInfo(false)}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold text-xs cursor-pointer"
              >
                Cancelar
              </button>
              <button 
                onClick={() => {
                  const p = tempProjectName.trim() || 'PROYECTO COCINA ARQUIFY';
                  const c = tempClientName.trim() || 'CLIENTE PARTICULAR';
                  setProjectName(p);
                  setClientName(c);
                  localStorage.setItem('arquify_project_name', p);
                  localStorage.setItem('arquify_client_name', c);
                  setIsEditingInfo(false);
                }}
                className="px-4 py-1.5 rounded-lg bg-orange-500 hover:bg-orange-600 text-white font-bold text-xs cursor-pointer"
              >
                Guardar y Aplicar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Contenedor con Scroll para las Láminas A3 */}
      <div className="flex-1 overflow-auto bg-neutral-800 print-only-container">

      <style>{`
        @media screen { 
           .print-only-container { display: flex; flex-direction: column; background: #525252; padding: 2rem; align-items: center; gap: 2rem; } 
           .blueprint-page { 
             background: white; 
             width: 420mm; 
             min-width: 420mm; 
             max-width: 420mm; 
             height: 297mm; 
             min-height: 297mm; 
             max-height: 297mm; 
             flex-shrink: 0; 
             position: relative; 
             box-shadow: 0 4px 15px rgba(0,0,0,0.5); 
             box-sizing: border-box;
           }
        }
        @media print {
          body * { visibility: hidden; }
          .print-only-container, .print-only-container * { visibility: visible; }
          .print-only-container { position: absolute; left: 0; top: 0; width: 100%; height: auto; display: block; background: white !important; }
          .blueprint-page { 
            width: 420mm; 
            height: 297mm; 
            min-height: 297mm;
            max-height: 297mm;
            position: relative; 
            page-break-after: always; 
            page-break-inside: avoid;
            overflow: hidden; 
            box-sizing: border-box;
          }
          @page { size: A3 landscape; margin: 0; }
        }
      `}</style>

      {/* 1. LÁMINA 1: PLANO GENERAL DEL PROYECTO, ELEVACIONES, DETALLES Y EETT (100% DINÁMICO) */}
      {(() => {
        const vertices = kState.roomConfig?.vertices || [];
        const wallSegments = vertices.length >= 3 ? analyzeRoomWalls(vertices) : [];

        // Calcular Bounding Box del plano de la habitación y gabinetes en cm
        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
        if (vertices.length > 0) {
          vertices.forEach(v => {
            minX = Math.min(minX, v.x);
            maxX = Math.max(maxX, v.x);
            minY = Math.min(minY, v.y);
            maxY = Math.max(maxY, v.y);
          });
        } else {
          minX = -250; maxX = 250; minY = -200; maxY = 200;
        }

        realCabinets.forEach(c => {
          minX = Math.min(minX, c.position[0] - c.width / 2);
          maxX = Math.max(maxX, c.position[0] + c.width / 2);
          minY = Math.min(minY, c.position[2] - c.depth / 2);
          maxY = Math.max(maxY, c.position[2] + c.depth / 2);
        });

        // Margen de 60 cm para encuadre seguro y holgura para cotas exteriores
        minX -= 60; maxX += 60; minY -= 60; maxY += 60;
        const spanX = Math.max(160, maxX - minX);
        const spanY = Math.max(140, maxY - minY);

        // Mapeo a SVG de Planta (520 x 280)
        const svgW = 520;
        const svgH = 280;
        const scale2D = Math.min(svgW / spanX, svgH / spanY);
        const offsetX = (svgW - spanX * scale2D) / 2;
        const offsetY = (svgH - spanY * scale2D) / 2;

        const toSvgX = (xCm: number) => offsetX + (xCm - minX) * scale2D;
        const toSvgY = (yCm: number) => offsetY + (yCm - minY) * scale2D;

        // Proyección Axonométrica Isométrica a 30° (Norma ISO 5456-3)
        const isoCos = 0.866; // cos(30°)
        const isoSin = 0.5;   // sin(30°)
        const projectIso = (xCm: number, yCm: number, zCm: number) => {
          return {
            x: (xCm - zCm) * isoCos,
            y: -yCm + (xCm + zCm) * isoSin * 0.7,
          };
        };

        // Bounding box en espacio isométrico para encuadre automático
        let isoMinX = Infinity, isoMaxX = -Infinity, isoMinY = Infinity, isoMaxY = -Infinity;
        vertices.forEach(v => {
          const pt0 = projectIso(v.x, 0, v.y);
          const ptH = projectIso(v.x, 220, v.y);
          isoMinX = Math.min(isoMinX, pt0.x, ptH.x);
          isoMaxX = Math.max(isoMaxX, pt0.x, ptH.x);
          isoMinY = Math.min(isoMinY, pt0.y, ptH.y);
          isoMaxY = Math.max(isoMaxY, pt0.y, ptH.y);
        });
        realCabinets.forEach(c => {
          const pt = projectIso(c.position[0], c.position[1] + c.height / 2, c.position[2]);
          isoMinX = Math.min(isoMinX, pt.x - 40);
          isoMaxX = Math.max(isoMaxX, pt.x + 40);
          isoMinY = Math.min(isoMinY, pt.y - 40);
          isoMaxY = Math.max(isoMaxY, pt.y + 40);
        });
        if (!isFinite(isoMinX)) {
          isoMinX = -250; isoMaxX = 250; isoMinY = -220; isoMaxY = 120;
        }
        const isoPad = 25;
        isoMinX -= isoPad; isoMaxX += isoPad; isoMinY -= isoPad; isoMaxY += isoPad;
        const isoSpanX = Math.max(120, isoMaxX - isoMinX);
        const isoSpanY = Math.max(100, isoMaxY - isoMinY);
        const isoSvgW = 540;
        const isoSvgH = 290;
        const isoScale = Math.min(isoSvgW / isoSpanX, isoSvgH / isoSpanY);
        const isoOffX = (isoSvgW - isoSpanX * isoScale) / 2;
        const isoOffY = (isoSvgH - isoSpanY * isoScale) / 2;
        const toIsoSvg = (xCm: number, yCm: number, zCm: number) => {
          const p = projectIso(xCm, yCm, zCm);
          return {
            x: isoOffX + (p.x - isoMinX) * isoScale,
            y: isoOffY + (p.y - isoMinY) * isoScale,
          };
        };

        return (
          <div className="blueprint-page border border-black/30 flex flex-col justify-between p-6 pb-28 bg-white relative overflow-hidden font-sans select-none">
            
            {/* ENCABEZADO SUPERIOR TÉCNICO */}
            <div className="flex justify-between items-start h-[34px] border-b-2 border-slate-900 pb-1 mb-1">
              <div>
                <div className="text-[14px] font-black text-slate-900 tracking-tight uppercase leading-none font-sans flex items-center gap-2">
                  <span>PROYECTO COCINA MODULAR ARQUIFY</span>
                </div>
                <div className="text-[10px] font-bold text-slate-600 tracking-tight uppercase mt-0.5 leading-none">
                  LÁMINA 1: VISTAS GENERALES DE ARQUITECTURA (PLANTA, FRONTAL, LATERAL, ISOMÉTRICA)
                </div>
              </div>
              <div className="text-right text-[9px] text-slate-500 font-mono font-medium">
                ARQUIFY CAD / NORMAS ISO 128 - DIN 68881
              </div>
            </div>

            {/* ESTRUCTURA ORDENADA DE 2 FILAS (FILA SUPERIOR 3 VISTAS + FILA INFERIOR ELEVACIONES) */}
            <div className="flex-1 flex flex-col gap-2.5 overflow-hidden my-1">

              {/* FILA SUPERIOR: 1. PLANTA GENERAL (2D), 4. PERSPECTIVA 3D ISOMÉTRICA, 3. SECCIÓN / VISTA LATERAL */}
              <div className="grid grid-cols-12 gap-2.5 h-[300px] shrink-0">

                {/* 1. VISTA DE PLANTA GENERAL (ARQUITECTURA) */}
                <div className="col-span-4 border border-slate-300 p-2 rounded flex flex-col justify-between bg-white relative h-full overflow-hidden">
                  <div className="flex justify-between items-center mb-1 border-b border-slate-200 pb-0.5 shrink-0">
                    <div className="flex items-center gap-1.5">
                      <span className="w-4 h-4 rounded-full bg-slate-900 text-white font-bold text-[8px] flex items-center justify-center">1</span>
                      <span className="text-[8.5px] font-black text-slate-900 tracking-wider uppercase">
                        VISTA DE PLANTA GENERAL
                      </span>
                    </div>
                    <span className="text-[7.5px] font-mono text-slate-500">ÁREA: {calculatePolygonArea(vertices)} m²</span>
                  </div>

                  <div className="flex-1 flex items-center justify-center overflow-hidden">
                    <svg viewBox={`0 0 ${svgW} ${svgH}`} className="w-full h-full max-h-[260px]">
                      {/* Polígono de Suelo de la Habitación */}
                      {vertices.length >= 3 && (
                        <polygon
                          points={vertices.map(v => `${toSvgX(v.x)},${toSvgY(v.y)}`).join(' ')}
                          fill="#ffffff"
                          stroke="#1e293b"
                          strokeWidth="4"
                          strokeLinejoin="miter"
                        />
                      )}

                      {/* Cotas y Muros Perimetrales */}
                      {(() => {
                        const roomCenterSvgX = vertices.length > 0 ? toSvgX(vertices.reduce((sum, v) => sum + v.x, 0) / vertices.length) : svgW / 2;
                        const roomCenterSvgY = vertices.length > 0 ? toSvgY(vertices.reduce((sum, v) => sum + v.y, 0) / vertices.length) : svgH / 2;

                        return wallSegments.map((wall, wIdx) => {
                          const x1 = toSvgX(wall.start.x);
                          const y1 = toSvgY(wall.start.y);
                          const x2 = toSvgX(wall.end.x);
                          const y2 = toSvgY(wall.end.y);
                          const mx = (x1 + x2) / 2;
                          const my = (y1 + y2) / 2;

                          const dx = x2 - x1;
                          const dy = y2 - y1;
                          const len = Math.hypot(dx, dy);
                          let normX = len > 0 ? -dy / len : 0;
                          let normY = len > 0 ? dx / len : 0;

                          const toCenterX = roomCenterSvgX - mx;
                          const toCenterY = roomCenterSvgY - my;
                          if (normX * toCenterX + normY * toCenterY > 0) {
                            normX = -normX;
                            normY = -normY;
                          }

                          const cotaDist = 15;
                          const cx1 = x1 + normX * cotaDist;
                          const cy1 = y1 + normY * cotaDist;
                          const cx2 = x2 + normX * cotaDist;
                          const cy2 = y2 + normY * cotaDist;
                          const cmx = mx + normX * (cotaDist + 4);
                          const cmy = my + normY * (cotaDist + 4);

                          return (
                            <g key={wIdx}>
                              <line x1={cx1} y1={cy1} x2={cx2} y2={cy2} stroke="#334155" strokeWidth="0.8" />
                              <line x1={cx1 - normX * 3} y1={cy1 - normY * 3} x2={cx1 + normX * 3} y2={cy1 + normY * 3} stroke="#334155" strokeWidth="0.8" />
                              <line x1={cx2 - normX * 3} y1={cy2 - normY * 3} x2={cx2 + normX * 3} y2={cy2 + normY * 3} stroke="#334155" strokeWidth="0.8" />
                              <text
                                x={cmx}
                                y={cmy + 3}
                                fontSize="7.5"
                                fontWeight="bold"
                                fill="#0f172a"
                                textAnchor="middle"
                              >
                                {Math.round(wall.length * 10)}
                              </text>

                              {/* Símbolo de Muro / Vista (Ⓐ, Ⓑ, Ⓒ...) */}
                              <g transform={`translate(${mx - normX * 13}, ${my - normY * 13})`}>
                                <circle cx="0" cy="0" r="6.5" fill="#ffffff" stroke="#16a34a" strokeWidth="1.2" />
                                <text x="0" y="2.5" fontSize="7" fontWeight="bold" fill="#16a34a" textAnchor="middle">
                                  {wall.label}
                                </text>
                              </g>
                            </g>
                          );
                        });
                      })()}

                      {/* Módulos en Planta con Sub-Cotas y Diagonales ISO */}
                      {realCabinets.map((cab, cIdx) => {
                        const box = getCabinetBox2D(cab);
                        const svgCorners = box.corners.map(([cx, cz]) => [toSvgX(cx), toSvgY(cz)]);
                        const pointsStr = svgCorners.map(([sx, sy]) => `${sx},${sy}`).join(' ');

                        const isWall = cab.type === 'wall';
                        const isTall = cab.type === 'tall';
                        const isIsland = cab.type === 'island';
                        const centerSvgX = toSvgX(cab.position[0]);
                        const centerSvgY = toSvgY(cab.position[2]);

                        let label = `M.B ${Math.round(cab.width * 10)}`;
                        if (isWall) label = `M.A ${Math.round(cab.width * 10)}`;
                        else if (cab.type === 'closet' || cab.variant?.startsWith('closet_')) label = `CLÓSET ${Math.round(cab.width * 10)}`;
                        else if (isTall) label = `TORRE ${Math.round(cab.width * 10)}`;
                        else if (isIsland) {
                          if (cab.variant === 'base_sink_2_doors' || cab.variant === 'sink_2_doors') label = `ISLA LAV ${Math.round(cab.width * 10)}`;
                          else if (cab.variant === 'base_cooktop_3_drawers' || cab.variant === 'cooktop_3_drawers') label = `ISLA ENC ${Math.round(cab.width * 10)}`;
                          else label = `ISLA ${Math.round(cab.width * 10)}`;
                        }
                        else if (cab.variant === '3_drawers_veggie' || cab.variant === 'base_3_drawers_veggie') label = `VERD ${Math.round(cab.width * 10)}`;
                        else if (cab.variant === 'base_sink_2_doors' || cab.variant === 'sink_2_doors') label = `LAV ${Math.round(cab.width * 10)}`;
                        else if (cab.variant === 'base_cooktop_3_drawers' || cab.variant === 'cooktop_3_drawers') label = `ENC ${Math.round(cab.width * 10)}`;
                        else if (cab.variant === '4_drawers' || cab.variant === '2_pot_drawers' || cab.variant === '2_drawers_1_pot') label = `CAJ ${Math.round(cab.width * 10)}`;

                        return (
                          <g key={cIdx}>
                            <polygon
                              points={pointsStr}
                              fill={isWall ? '#ffffff' : (isTall || cab.type === 'closet') ? '#f8fafc' : '#ffffff'}
                              stroke={isWall ? '#64748b' : '#0f172a'}
                              strokeWidth={isWall ? '1' : '1.3'}
                              strokeDasharray={isWall ? '3,2' : undefined}
                            />

                            {(isTall || cab.type === 'closet' || cab.variant?.startsWith('closet_')) && svgCorners.length === 4 && (
                              <g stroke="#94a3b8" strokeWidth="0.6" strokeDasharray="2,2">
                                <line x1={svgCorners[0][0]} y1={svgCorners[0][1]} x2={svgCorners[2][0]} y2={svgCorners[2][1]} />
                                <line x1={svgCorners[1][0]} y1={svgCorners[1][1]} x2={svgCorners[3][0]} y2={svgCorners[3][1]} />
                              </g>
                            )}

                            <text
                              x={centerSvgX}
                              y={centerSvgY + 2.5}
                              fontSize="6.5"
                              fontWeight="bold"
                              fill={isWall ? '#64748b' : '#16a34a'}
                              textAnchor="middle"
                            >
                              {label}
                            </text>
                          </g>
                        );
                      })}

                      {/* Cubiertas Auxiliares de Madera en Planta (Ignis Terra 32mm + proyección ángulos L) */}
                      {(() => {
                        const auxItems = kState.auxiliaryCountertops || [];
                        if (auxItems.length === 0) return null;
                        const auxRuns = getAvailableRunsForAuxCountertop(
                          realCabinets,
                          kState.countertopConfig,
                          kState.walls,
                          kState.architecturalElements,
                          kState.roomConfig,
                          kState.islandBackConfig
                        );
                        return auxItems.map((aux) => {
                          const res = resolveAuxiliaryCountertopGeometry(aux, auxRuns, kState.islandBackConfig);
                          if (!res) return null;
                          const cos = Math.cos(res.groupRotationY);
                          const sin = Math.sin(res.groupRotationY);
                          const localToWorldXZ = (lx: number, lz: number): [number, number] => [
                            res.groupPosition[0] + lx * cos + lz * sin,
                            res.groupPosition[2] - lx * sin + lz * cos,
                          ];

                          return (
                            <g key={`bp-aux-${aux.id}`}>
                              {res.slabs.map((slab) => {
                                const [cx, , cz] = slab.center;
                                const hx = slab.size[0] / 2;
                                const hz = slab.size[2] / 2;
                                const cornersWorld = [
                                  localToWorldXZ(cx - hx, cz - hz),
                                  localToWorldXZ(cx + hx, cz - hz),
                                  localToWorldXZ(cx + hx, cz + hz),
                                  localToWorldXZ(cx - hx, cz + hz),
                                ];
                                const pts = cornersWorld
                                  .map(([wx, wz]) => `${toSvgX(wx)},${toSvgY(wz)}`)
                                  .join(' ');
                                const [centerWx, centerWz] = localToWorldXZ(cx, cz);
                                const cSvgX = toSvgX(centerWx);
                                const cSvgY = toSvgY(centerWz);
                                const lenMm = Math.round(Math.max(slab.size[0], slab.size[2]) * 10);
                                const widMm = Math.round(Math.min(slab.size[0], slab.size[2]) * 10);

                                return (
                                  <g key={`bp-aux-slab-${slab.id}`}>
                                    <polygon
                                      points={pts}
                                      fill="#fef3c7"
                                      fillOpacity="0.88"
                                      stroke="#92400e"
                                      strokeWidth="1.25"
                                    />
                                    <text
                                      x={cSvgX}
                                      y={cSvgY - 1}
                                      fontSize="5.5"
                                      fontWeight="bold"
                                      fill="#78350f"
                                      textAnchor="middle"
                                    >
                                      CUB. AUX. LENGA 32mm
                                    </text>
                                    <text
                                      x={cSvgX}
                                      y={cSvgY + 5.5}
                                      fontSize="5"
                                      fill="#92400e"
                                      textAnchor="middle"
                                    >
                                      {lenMm}×{widMm}mm (NPT +{(aux.heightCm / 100).toFixed(2)}m)
                                    </text>
                                  </g>
                                );
                              })}
                              {/* Proyección segmentada de ángulos metálicos L inferiores */}
                              {res.brackets.map((brk) => {
                                const [bx, , bz] = brk.position;
                                const [wx, wz] = localToWorldXZ(bx, bz);
                                return (
                                  <circle
                                    key={`bp-aux-brk-${brk.id}`}
                                    cx={toSvgX(wx)}
                                    cy={toSvgY(wz)}
                                    r="2.2"
                                    fill="none"
                                    stroke="#334155"
                                    strokeWidth="0.8"
                                    strokeDasharray="1.5,1"
                                  />
                                );
                              })}
                            </g>
                          );
                        });
                      })()}
                    </svg>
                  </div>
                </div>

                {/* 4. VISTA ISOMÉTRICA 3D / RENDER CONFIGURADOR */}
                <div className="col-span-5 border border-slate-300 p-2 rounded flex flex-col justify-between bg-white relative h-full overflow-hidden">
                  <div className="flex justify-between items-center mb-1 border-b border-slate-200 pb-0.5 shrink-0">
                    <div className="flex items-center gap-1.5">
                      <span className="w-4 h-4 rounded-full bg-slate-900 text-white font-bold text-[8px] flex items-center justify-center">4</span>
                      <span className="text-[8.5px] font-black text-slate-900 tracking-wider uppercase">
                        VISTA 3D PERSPECTIVA CONFIGURADOR
                      </span>
                    </div>
                    <span className="text-[7.5px] font-mono text-slate-500">{realCabinets.length} MÓDULOS</span>
                  </div>

                  <div className="flex-1 flex items-center justify-center overflow-hidden">
                    {snapshot3D ? (
                      <div className="w-full h-full flex items-center justify-center p-0.5 bg-slate-50/40 rounded overflow-hidden">
                        <img
                          src={snapshot3D}
                          alt="Vista 3D Real del Configurador"
                          className="max-h-[250px] w-auto max-w-full object-contain rounded select-none"
                        />
                      </div>
                    ) : (
                      <svg viewBox={`0 0 ${isoSvgW} ${isoSvgH}`} className="w-full h-full max-h-[250px]">
                      {/* Suelo en perspectiva isométrica */}
                      {vertices.length >= 3 && (
                        <polygon
                          points={vertices.map(v => {
                            const p = toIsoSvg(v.x, 0, v.y);
                            return `${p.x},${p.y}`;
                          }).join(' ')}
                          fill="#f8fafc"
                          stroke="#cbd5e1"
                          strokeWidth="1.2"
                        />
                      )}

                      {/* Muros de Fondo en perspectiva isométrica (Muro A y Muro D) */}
                      {(() => {
                        const wallA = wallSegments[0];
                        const wallD = wallSegments[wallSegments.length - 1];
                        return (
                          <g>
                            {wallA && (() => {
                              const p1 = toIsoSvg(wallA.start.x, 0, wallA.start.y);
                              const p2 = toIsoSvg(wallA.end.x, 0, wallA.end.y);
                              const p3 = toIsoSvg(wallA.end.x, 240, wallA.end.y);
                              const p4 = toIsoSvg(wallA.start.x, 240, wallA.start.y);
                              return (
                                <polygon
                                  points={`${p1.x},${p1.y} ${p2.x},${p2.y} ${p3.x},${p3.y} ${p4.x},${p4.y}`}
                                  fill="#f1f5f9"
                                  stroke="#cbd5e1"
                                  strokeWidth="0.8"
                                />
                              );
                            })()}
                            {wallD && (() => {
                              const p1 = toIsoSvg(wallD.start.x, 0, wallD.start.y);
                              const p2 = toIsoSvg(wallD.end.x, 0, wallD.end.y);
                              const p3 = toIsoSvg(wallD.end.x, 240, wallD.end.y);
                              const p4 = toIsoSvg(wallD.start.x, 240, wallD.start.y);
                              return (
                                <polygon
                                  points={`${p1.x},${p1.y} ${p2.x},${p2.y} ${p3.x},${p3.y} ${p4.x},${p4.y}`}
                                  fill="#e2e8f0"
                                  stroke="#cbd5e1"
                                  strokeWidth="0.8"
                                />
                              );
                            })()}
                          </g>
                        );
                      })()}

                      {/* Módulos 3D Isométricos ordenados de atrás hacia adelante */}
                      {(() => {
                        const sortedCabs = [...realCabinets].sort((a, b) => {
                          return (a.position[0] + a.position[2]) - (b.position[0] + b.position[2]);
                        });

                        return sortedCabs.map((cab, idx) => {
                          const isBase = cab.type === 'base' || cab.type === 'island';
                          const isTall = cab.type === 'tall';
                          const isWall = cab.type === 'wall';
                          const hasSocle = isBase || isTall;

                          const isTerminalShelves = cab.variant === 'tall_terminal_shelves' || cab.variant === 'tall_open';
                          const isOvenTower = isTall && (cab.variant?.includes('oven') || cab.variant === 'tall_oven_micro' || cab.variant === 'tall_oven_vent');

                          const box = getCabinetBox2D(cab);
                          const isRotated = Math.abs(Number(cab.rotation) || 0) > 0.1;
                          let x0 = cab.position[0] - cab.width / 2;
                          let x1 = cab.position[0] + cab.width / 2;
                          let z0 = cab.position[2] - cab.depth / 2;
                          let z1 = cab.position[2] + cab.depth / 2;

                          if (isRotated && box.corners.length === 4) {
                            x0 = Math.min(...box.corners.map(c => c[0]));
                            x1 = Math.max(...box.corners.map(c => c[0]));
                            z0 = Math.min(...box.corners.map(c => c[1]));
                            z1 = Math.max(...box.corners.map(c => c[1]));
                          }

                          const yFloor = cab.position[1] - cab.height / 2;
                          const yTop = cab.position[1] + cab.height / 2;
                          const cabSocleCm = cab.type === 'closet' ? (cab.closetSocleHeight ?? 7) : (kState.socleHeight ?? 10);
                          const yBodyBottom = hasSocle ? (yFloor + cabSocleCm) : yFloor;

                          // 8 vértices isométricos del cuerpo
                          const b00 = toIsoSvg(x0, yBodyBottom, z0);
                          const b10 = toIsoSvg(x1, yBodyBottom, z0);
                          const b11 = toIsoSvg(x1, yBodyBottom, z1);
                          const b01 = toIsoSvg(x0, yBodyBottom, z1);

                          const t00 = toIsoSvg(x0, yTop, z0);
                          const t10 = toIsoSvg(x1, yTop, z0);
                          const t11 = toIsoSvg(x1, yTop, z1);
                          const t01 = toIsoSvg(x0, yTop, z1);

                          const hConfig = cab.handleConfig || kState.handleConfig;
                          const isGolaActive = kState.golaSystem !== 'none';
                          const showHandle = !isTerminalShelves && !isGolaActive && hConfig && hConfig.model !== 'none';

                          return (
                            <g key={`iso-cab-${idx}`}>
                              {/* Zócalo isométrico */}
                              {hasSocle && (
                                <g>
                                  <polygon
                                    points={`${toIsoSvg(x0, yFloor, z1).x},${toIsoSvg(x0, yFloor, z1).y} ${toIsoSvg(x1, yFloor, z1).x},${toIsoSvg(x1, yFloor, z1).y} ${b11.x},${b11.y} ${b01.x},${b01.y}`}
                                    fill="#cbd5e1"
                                    stroke="#475569"
                                    strokeWidth="0.6"
                                  />
                                </g>
                              )}

                              {/* Cara Lateral Derecha (Visible en Isométrica) */}
                              <polygon
                                points={`${b01.x},${b01.y} ${b11.x},${b11.y} ${t11.x},${t11.y} ${t01.x},${t01.y}`}
                                fill={isTerminalShelves ? '#f8fafc' : '#ffffff'}
                                stroke="#0f172a"
                                strokeWidth="0.9"
                              />

                              {/* Repisas visibles en la cara lateral abierta si es Torre Terminal */}
                              {isTerminalShelves && (
                                <g stroke="#0f172a" strokeWidth="0.8">
                                  {[1, 2, 3, 4, 5].map(sIdx => {
                                    const yS = yBodyBottom + (cab.height - 10) * (sIdx / 6);
                                    const ps0 = toIsoSvg(x0, yS, z1);
                                    const ps1 = toIsoSvg(x1, yS, z1);
                                    return <line key={`iso-term-sh-${sIdx}`} x1={ps0.x} y1={ps0.y} x2={ps1.x} y2={ps1.y} />;
                                  })}
                                </g>
                              )}

                              {/* Cara Frontal (Frentes de Puertas / Cajones / Panel Lateral si es Perpendicular) */}
                              <polygon
                                points={`${b00.x},${b00.y} ${b01.x},${b01.y} ${t01.x},${t01.y} ${t00.x},${t00.y}`}
                                fill="#f8fafc"
                                stroke="#0f172a"
                                strokeWidth="1.1"
                              />

                              {/* Cara Superior / Cubierta de Trabajo */}
                              <polygon
                                points={`${t00.x},${t00.y} ${t10.x},${t10.y} ${t11.x},${t11.y} ${t01.x},${t01.y}`}
                                fill={isBase ? '#fecdd3' : '#f1f5f9'}
                                stroke={isBase ? '#e11d48' : '#0f172a'}
                                strokeWidth={isBase ? '1.2' : '0.8'}
                              />

                              {/* Detalles de Frentes en cara frontal */}
                              {cab.variant === '4_drawers' && (
                                <g stroke="#0f172a" strokeWidth="0.6">
                                  {[1, 2, 3].map(di => {
                                    const yD = yBodyBottom + (cab.height - 10) * (di / 4);
                                    const pd0 = toIsoSvg(x0, yD, z0);
                                    const pd1 = toIsoSvg(x0, yD, z1);
                                    return <line key={di} x1={pd0.x} y1={pd0.y} x2={pd1.x} y2={pd1.y} />;
                                  })}
                                </g>
                              )}
                              {cab.variant === '2_drawers_1_pot' && (
                                <g stroke="#0f172a" strokeWidth="0.6">
                                  {(() => {
                                    const yD1 = yBodyBottom + (cab.height - 10) * 0.50;
                                    const yD2 = yBodyBottom + (cab.height - 10) * 0.75;
                                    const pd0 = toIsoSvg(x0, yD1, z0);
                                    const pd1 = toIsoSvg(x0, yD1, z1);
                                    const pd2 = toIsoSvg(x0, yD2, z0);
                                    const pd3 = toIsoSvg(x0, yD2, z1);
                                    return (
                                      <>
                                        <line x1={pd0.x} y1={pd0.y} x2={pd1.x} y2={pd1.y} stroke="#0f172a" />
                                        <line x1={pd2.x} y1={pd2.y} x2={pd3.x} y2={pd3.y} stroke="#0f172a" />
                                      </>
                                    );
                                  })()}
                                </g>
                              )}
                              {(cab.variant === '2_pot_drawers' || cab.variant === 'sink_u_drawer') && (
                                <g stroke="#0f172a" strokeWidth="0.6">
                                  {(() => {
                                    const yD = yBodyBottom + (cab.height - 10) / 2;
                                    const pd0 = toIsoSvg(x0, yD, z0);
                                    const pd1 = toIsoSvg(x0, yD, z1);
                                    return <line x1={pd0.x} y1={pd0.y} x2={pd1.x} y2={pd1.y} />;
                                  })()}
                                </g>
                              )}
                              {(cab.variant === '3_drawers_veggie' || cab.variant === 'base_3_drawers_veggie') && (
                                <g stroke="#0f172a" strokeWidth="0.6">
                                  {(() => {
                                    const yD1 = yBodyBottom + (cab.height - 10) * 0.43;
                                    const yD2 = yBodyBottom + (cab.height - 10) * 0.76;
                                    const pd0 = toIsoSvg(x0, yD1, z0);
                                    const pd1 = toIsoSvg(x0, yD1, z1);
                                    const pd2 = toIsoSvg(x0, yD2, z0);
                                    const pd3 = toIsoSvg(x0, yD2, z1);
                                    return (
                                      <>
                                        <line x1={pd0.x} y1={pd0.y} x2={pd1.x} y2={pd1.y} stroke="#0f172a" />
                                        <line x1={pd2.x} y1={pd2.y} x2={pd3.x} y2={pd3.y} stroke="#0f172a" />
                                      </>
                                    );
                                  })()}
                                </g>
                              )}
                              {cab.variant === 'tall_split_2_doors' && (
                                <g stroke="#0f172a" strokeWidth="0.7">
                                  {(() => {
                                    const ySplit = yBodyBottom + 70;
                                    const pd0 = toIsoSvg(x0, ySplit, z0);
                                    const pd1 = toIsoSvg(x0, ySplit, z1);
                                    return <line x1={pd0.x} y1={pd0.y} x2={pd1.x} y2={pd1.y} strokeDasharray="3,2" />;
                                  })()}
                                </g>
                              )}
                              {isOvenTower && (
                                <g stroke="#0f172a" strokeWidth="0.8">
                                  {(() => {
                                    const baseH = (cab.variant === 'tall_oven_micro') ? 60 : 70;
                                    const yOven1 = yBodyBottom + baseH;
                                    const yOven2 = yOven1 + 60;
                                    const yMicro2 = yOven2 + 38;
                                    const po1_0 = toIsoSvg(x0, yOven1, z0);
                                    const po1_1 = toIsoSvg(x0, yOven1, z1);
                                    const po2_0 = toIsoSvg(x0, yOven2, z0);
                                    const po2_1 = toIsoSvg(x0, yOven2, z1);
                                    const pm2_0 = toIsoSvg(x0, yMicro2, z0);
                                    const pm2_1 = toIsoSvg(x0, yMicro2, z1);
                                    const isDrawers = cab.towerLowerType === 'drawers';
                                    const yDrawSplit = yBodyBottom + baseH / 2;
                                    const pds_0 = toIsoSvg(x0, yDrawSplit, z0);
                                    const pds_1 = toIsoSvg(x0, yDrawSplit, z1);
                                    return (
                                      <>
                                        {isDrawers && <line x1={pds_0.x} y1={pds_0.y} x2={pds_1.x} y2={pds_1.y} stroke="#0f172a" strokeWidth="0.6" />}
                                        <line x1={po1_0.x} y1={po1_0.y} x2={po1_1.x} y2={po1_1.y} />
                                        <line x1={po2_0.x} y1={po2_0.y} x2={po2_1.x} y2={po2_1.y} />
                                        <line x1={pm2_0.x} y1={pm2_0.y} x2={pm2_1.x} y2={pm2_1.y} />
                                      </>
                                    );
                                  })()}
                                </g>
                              )}
                              {(cab.variant === '2_doors' || cab.variant === 'wall_2_doors' || cab.variant === 'tall_2_doors' || cab.variant === 'wall_hood_new_flow' || cab.variant === 'base_sink_2_doors' || cab.variant === 'sink_2_doors' || (cab.variant === 'wall_over_fridge' && cab.overFridgeFrontType !== 'lift_up')) && (
                                <g stroke="#0f172a" strokeWidth="0.7">
                                  {(() => {
                                    const midZ = (z0 + z1) / 2;
                                    const pd0 = toIsoSvg(x0, yBodyBottom, midZ);
                                    const pd1 = toIsoSvg(x0, yTop, midZ);
                                    return <line x1={pd0.x} y1={pd0.y} x2={pd1.x} y2={pd1.y} />;
                                  })()}
                                </g>
                              )}

                              {/* Tiradores isométricos (nunca en repisas terminales) */}
                              {showHandle && (
                                <g stroke="#0f172a" strokeWidth="1.2">
                                  {(() => {
                                    const hY = cab.variant === 'wall_hood_new_flow' ? (yBodyBottom + 4.0 + 6) : isWall ? (yBodyBottom + 12) : isTall ? (yBodyBottom + 85) : (yTop - 12);
                                    const hz = z1 - 6;
                                    const ph1 = toIsoSvg(x0, hY - 3, hz);
                                    const ph2 = toIsoSvg(x0, hY + 3, hz);
                                    return <line x1={ph1.x} y1={ph1.y} x2={ph2.x} y2={ph2.y} />;
                                  })()}
                                </g>
                              )}

                              {/* Etiqueta de Ancho o Nombre Técnico */}
                              <text
                                x={(t00.x + t11.x) / 2}
                                y={(t00.y + t11.y) / 2}
                                fontSize="5.5"
                                fontWeight="bold"
                                fill="#0f172a"
                                textAnchor="middle"
                              >
                                {isTerminalShelves ? 'REPISAS' : Math.round(cab.width * 10)}
                              </text>
                            </g>
                          );
                        });
                      })()}
                    </svg>
                    )}
                  </div>
                </div>

                {/* 3. VISTA ELEVACIÓN LATERAL (CORTE / PERFIL TÉCNICO A-A') */}
                <div className="col-span-3 border border-slate-300 p-2 rounded flex flex-col justify-between bg-white relative h-full overflow-hidden">
                  <div className="flex justify-between items-center mb-1 border-b border-slate-200 pb-0.5 shrink-0">
                    <div className="flex items-center gap-1.5">
                      <span className="w-4 h-4 rounded-full bg-slate-900 text-white font-bold text-[8px] flex items-center justify-center">3</span>
                      <span className="text-[8.5px] font-black text-slate-900 tracking-wider uppercase">
                        VISTA LATERAL
                      </span>
                    </div>
                    <span className="text-[7.5px] font-mono text-slate-500">CORTE A-A'</span>
                  </div>

                  <div className="flex-1 flex items-center justify-center overflow-hidden py-1">
                    {(() => {
                      const latW = 350;
                      const latH = 280;
                      const groundY = latH - 35;

                      const baseCabs = realCabinets.filter(c => c.type === 'base');
                      const wallCabs = realCabinets.filter(c => c.type === 'wall');
                      const tallCabs = realCabinets.filter(c => c.type === 'tall');
                      const islandCabsLat = realCabinets.filter(c => c.type === 'island');

                      const hasBase = baseCabs.length > 0;
                      const hasWall = wallCabs.length > 0;
                      const hasTall = tallCabs.length > 0;
                      const hasIsland = islandCabsLat.length > 0;
                      const hasCountertop = Boolean(kState.countertopConfig?.enabled);

                      const socleHMm = Math.round((kState.socleHeight ?? 10) * 10);
                      const baseDepthMm = hasBase ? Math.round(baseCabs[0].depth * 10) : 600;
                      const baseTotalHMm = hasBase ? Math.round(baseCabs[0].height * 10) : (socleHMm + 780);
                      const baseBodyHMm = Math.max(100, baseTotalHMm - socleHMm);
                      const ctThickMm = hasCountertop ? 20 : 0;
                      const baseTopSurfaceMm = baseTotalHMm + ctThickMm;

                      const wallCabDepthMm = hasWall ? Math.round(wallCabs[0].depth * 10) : 350;
                      const wallCabHMm = hasWall ? Math.round(wallCabs[0].height * 10) : 700;
                      const wallBottomMm = hasWall
                        ? Math.max(socleHMm + 400, Math.round((wallCabs[0].position[1] - wallCabs[0].height / 2) * 10))
                        : 1500;
                      const wallTopMm = wallBottomMm + wallCabHMm;

                      const tallDepthMm = hasTall ? Math.round(tallCabs[0].depth * 10) : 600;
                      const tallTotalHMm = hasTall ? Math.round(tallCabs[0].height * 10) : 2200;

                      const islandDepthMm = hasIsland ? Math.round(islandCabsLat[0].depth * 10) : 600;
                      const islandTotalHMm = hasIsland ? Math.round(islandCabsLat[0].height * 10) : baseTotalHMm;
                      const islandBodyHMm = Math.max(100, islandTotalHMm - socleHMm);

                      const maxSectionHMm = Math.max(
                        hasWall ? wallTopMm + 150 : 0,
                        hasTall ? tallTotalHMm + 150 : 0,
                        hasBase ? baseTopSurfaceMm + 350 : 0,
                        hasIsland ? islandTotalHMm + ctThickMm + 350 : 0,
                        1500
                      );
                      const scale = (groundY - 25) / Math.max(maxSectionHMm, 1600);
                      const wallRenderHMm = Math.max(
                        hasWall ? wallTopMm + 150 : 0,
                        hasTall ? tallTotalHMm + 150 : 0,
                        hasBase ? baseTopSurfaceMm + 350 : 1400
                      );

                      const wallX = hasIsland ? 30 : 65;
                      const wallThick = 15;
                      const baseDepth = baseDepthMm * scale;
                      const baseH = baseBodyHMm * scale;
                      const socleH = socleHMm * scale;
                      const socleRecess = 50 * scale;
                      const topOverhang = hasCountertop ? (25 * scale) : 0;
                      const topH = ctThickMm * scale;

                      const wallCabDepth = wallCabDepthMm * scale;
                      const wallCabH = wallCabHMm * scale;
                      const wallCabY = groundY - wallTopMm * scale;

                      const tallDepth = tallDepthMm * scale;
                      const tallBodyH = Math.max(100, tallTotalHMm - socleHMm) * scale;

                      const islandGapMm = 950;
                      const refFrontDepth = hasBase ? baseDepth : (hasTall ? tallDepth : (hasWall ? wallCabDepth : 0));
                      const islandX = hasBase || hasTall || hasWall
                        ? (wallX + refFrontDepth + topOverhang + islandGapMm * scale)
                        : (wallX + 20);
                      const islandDepth = islandDepthMm * scale;
                      const islandBodyH = islandBodyHMm * scale;

                      const betweenGapMm = Math.round(wallBottomMm - baseTopSurfaceMm);

                      const levels: { yMm: number; label: string; color: string }[] = [];
                      if (hasWall) {
                        levels.push({ yMm: wallTopMm, label: `+${(wallTopMm / 1000).toFixed(2)}`, color: '#0284c7' });
                        levels.push({ yMm: wallBottomMm, label: `+${(wallBottomMm / 1000).toFixed(2)}`, color: '#64748b' });
                      } else if (hasTall) {
                        levels.push({ yMm: tallTotalHMm, label: `+${(tallTotalHMm / 1000).toFixed(2)}`, color: '#0284c7' });
                      }
                      if (hasBase) {
                        levels.push({
                          yMm: baseTopSurfaceMm,
                          label: `+${(baseTopSurfaceMm / 1000).toFixed(2)}`,
                          color: hasCountertop ? '#e11d48' : '#0f172a',
                        });
                      } else if (hasIsland) {
                        const islTopMm = islandTotalHMm + ctThickMm;
                        levels.push({
                          yMm: islTopMm,
                          label: `+${(islTopMm / 1000).toFixed(2)}`,
                          color: hasCountertop ? '#e11d48' : '#0f172a',
                        });
                      }
                      if ((hasBase || hasTall || hasIsland) && socleHMm > 0) {
                        levels.push({ yMm: socleHMm, label: `+${(socleHMm / 1000).toFixed(2)}`, color: '#475569' });
                      }
                      levels.push({ yMm: 0, label: '0.00', color: '#0f172a' });

                      const lxStart = hasIsland
                        ? (islandX + islandDepth + topOverhang + 4)
                        : (wallX + Math.max(baseDepth + topOverhang, hasWall ? wallCabDepth : 0, hasTall ? tallDepth : 0) + 4);

                      return (
                        <svg viewBox={`0 0 ${latW} ${latH}`} className="w-full h-full max-h-[250px]">
                          {/* Línea de Suelo (+0.00) */}
                          <line x1="15" y1={groundY} x2={latW - 15} y2={groundY} stroke="#0f172a" strokeWidth="1.2" />
                          <text x="18" y={groundY + 11} fontSize="6.5" fill="#64748b" fontWeight="bold">0.00 N.P.T.</text>

                          {/* Muro Seccionado con Rayado de Albañilería ISO */}
                          <rect
                            x={wallX - wallThick}
                            y={groundY - wallRenderHMm * scale}
                            width={wallThick}
                            height={wallRenderHMm * scale}
                            fill="#f1f5f9"
                            stroke="#334155"
                            strokeWidth="1"
                          />
                          {Array.from({ length: Math.max(6, Math.floor(wallRenderHMm / 160)) }).map((_, i) => {
                            const yP = groundY - wallRenderHMm * scale + 30 * scale + i * (160 * scale);
                            if (yP >= groundY - 4) return null;
                            return (
                              <line
                                key={`hatch-${i}`}
                                x1={wallX - wallThick}
                                y1={yP}
                                x2={wallX}
                                y2={yP - 10}
                                stroke="#94a3b8"
                                strokeWidth="0.6"
                              />
                            );
                          })}

                          {/* Perfil Torre Despensa (solo si existen módulos torre en el proyecto) */}
                          {hasTall && (
                            <g>
                              <rect
                                x={wallX}
                                y={groundY - tallTotalHMm * scale}
                                width={tallDepth}
                                height={tallBodyH}
                                fill={hasBase ? 'none' : '#ffffff'}
                                stroke={hasBase ? '#94a3b8' : '#0f172a'}
                                strokeWidth={hasBase ? '0.9' : '1.2'}
                                strokeDasharray={hasBase ? '3,3' : undefined}
                              />
                              <text
                                x={wallX + tallDepth / 2}
                                y={groundY - (tallTotalHMm - 300) * scale}
                                fontSize="5.5"
                                fill="#64748b"
                                fontWeight="bold"
                                textAnchor="middle"
                              >
                                TORRE (F={tallDepthMm})
                              </text>
                              {!hasBase && socleHMm > 0 && (
                                <rect
                                  x={wallX + socleRecess}
                                  y={groundY - socleH}
                                  width={tallDepth - socleRecess}
                                  height={socleH}
                                  fill="#e2e8f0"
                                  stroke="#475569"
                                  strokeWidth="0.8"
                                />
                              )}
                            </g>
                          )}

                          {/* Módulo Base (solo si existen muebles base en el proyecto) */}
                          {hasBase && (
                            <g>
                              {/* Zócalo y Pata Regulable Retranqueada */}
                              {socleHMm > 0 && (
                                <>
                                  <rect
                                    x={wallX + socleRecess}
                                    y={groundY - socleH}
                                    width={baseDepth - socleRecess}
                                    height={socleH}
                                    fill="#e2e8f0"
                                    stroke="#475569"
                                    strokeWidth="0.8"
                                  />
                                  <rect
                                    x={wallX + socleRecess + 6}
                                    y={groundY - socleH}
                                    width={6}
                                    height={socleH}
                                    fill="#94a3b8"
                                    stroke="#475569"
                                    strokeWidth="0.4"
                                  />
                                </>
                              )}

                              {/* Cuerpo Módulo Base */}
                              <rect
                                x={wallX}
                                y={groundY - socleH - baseH}
                                width={baseDepth}
                                height={baseH}
                                fill="#ffffff"
                                stroke="#0f172a"
                                strokeWidth="1.2"
                              />
                              {/* Puerta frontal en lateral derecho */}
                              <line
                                x1={wallX + baseDepth}
                                y1={groundY - socleH - baseH}
                                x2={wallX + baseDepth}
                                y2={groundY - socleH}
                                stroke="#0f172a"
                                strokeWidth="1.4"
                              />
                              {/* Tirador perfil en extremo superior (si no hay Gola) */}
                              {kState.golaSystem === 'none' && kState.handleConfig?.model !== 'none' && (
                                <rect
                                  x={wallX + baseDepth}
                                  y={groundY - socleH - baseH + 4}
                                  width={3}
                                  height={12}
                                  fill="#0f172a"
                                  rx={0.5}
                                />
                              )}

                              {/* Cubierta de Trabajo (solo si está activada en el proyecto) */}
                              {hasCountertop && (
                                <g>
                                  <rect
                                    x={wallX}
                                    y={groundY - baseTopSurfaceMm * scale}
                                    width={baseDepth + topOverhang}
                                    height={topH}
                                    fill="#fecdd3"
                                    stroke="#e11d48"
                                    strokeWidth="1"
                                  />
                                  <text
                                    x={wallX + (baseDepth + topOverhang) / 2}
                                    y={groundY - baseTopSurfaceMm * scale - 4}
                                    fontSize="5.5"
                                    fill="#e11d48"
                                    fontWeight="bold"
                                    textAnchor="middle"
                                  >
                                    CUBIERTA {baseDepthMm + 25} mm
                                  </text>
                                </g>
                              )}

                              {/* Cota Profundidad Base */}
                              <g stroke="#000" strokeWidth="0.6">
                                <line x1={wallX} y1={groundY + 16} x2={wallX + baseDepth} y2={groundY + 16} />
                                <line x1={wallX} y1={groundY + 12} x2={wallX} y2={groundY + 20} />
                                <line x1={wallX + baseDepth} y1={groundY + 12} x2={wallX + baseDepth} y2={groundY + 20} />
                                <text x={wallX + baseDepth / 2} y={groundY + 24} fontSize="6.5" fontWeight="bold" fill="#000" stroke="none" textAnchor="middle">
                                  {baseDepthMm}
                                </text>
                              </g>
                            </g>
                          )}

                          {/* Espacio Entre-Mueble (solo cuando coexisten muebles base y aéreos) */}
                          {hasBase && hasWall && betweenGapMm > 0 && (
                            <g stroke="#94a3b8" strokeWidth="0.6">
                              <line x1={wallX + 10} y1={groundY - baseTopSurfaceMm * scale} x2={wallX + 10} y2={groundY - wallBottomMm * scale} strokeDasharray="2,2" />
                              <line x1={wallX + 6} y1={groundY - baseTopSurfaceMm * scale} x2={wallX + 14} y2={groundY - baseTopSurfaceMm * scale} />
                              <line x1={wallX + 6} y1={groundY - wallBottomMm * scale} x2={wallX + 14} y2={groundY - wallBottomMm * scale} />
                              <text
                                x={wallX + 18}
                                y={groundY - ((baseTopSurfaceMm + wallBottomMm) / 2) * scale + 2}
                                fontSize="5.5"
                                fill="#64748b"
                                fontWeight="bold"
                              >
                                {betweenGapMm}
                              </text>
                            </g>
                          )}

                          {/* Módulo Mural / Aéreo (solo si existen módulos aéreos en el proyecto) */}
                          {hasWall && (
                            <g>
                              <rect
                                x={wallX}
                                y={wallCabY}
                                width={wallCabDepth}
                                height={wallCabH}
                                fill="#ffffff"
                                stroke="#0f172a"
                                strokeWidth="1.2"
                              />
                              <line
                                x1={wallX + wallCabDepth}
                                y1={wallCabY}
                                x2={wallX + wallCabDepth}
                                y2={wallCabY + wallCabH}
                                stroke="#0f172a"
                                strokeWidth="1.4"
                              />
                              {kState.golaSystem === 'none' && kState.handleConfig?.model !== 'none' && (
                                <rect
                                  x={wallX + wallCabDepth}
                                  y={wallCabY + wallCabH - 16}
                                  width={3}
                                  height={12}
                                  fill="#0f172a"
                                  rx={0.5}
                                />
                              )}

                              {/* Cota Mural */}
                              <g stroke="#000" strokeWidth="0.6">
                                <line x1={wallX} y1={wallCabY - 6} x2={wallX + wallCabDepth} y2={wallCabY - 6} />
                                <line x1={wallX} y1={wallCabY - 10} x2={wallX} y2={wallCabY - 2} />
                                <line x1={wallX + wallCabDepth} y1={wallCabY - 10} x2={wallX + wallCabDepth} y2={wallCabY - 2} />
                                <text x={wallX + wallCabDepth / 2} y={wallCabY - 8} fontSize="6" fontWeight="bold" fill="#000" stroke="none" textAnchor="middle">
                                  {wallCabDepthMm}
                                </text>
                              </g>
                            </g>
                          )}

                          {/* SECCIÓN ISLA CENTRAL (SI EXISTEN MUEBLES ISLA) */}
                          {hasIsland && (
                            <g>
                              {socleHMm > 0 && (
                                <>
                                  <rect
                                    x={islandX + socleRecess}
                                    y={groundY - socleH}
                                    width={islandDepth - socleRecess * 2}
                                    height={socleH}
                                    fill="#e2e8f0"
                                    stroke="#475569"
                                    strokeWidth="0.8"
                                  />
                                  <rect
                                    x={islandX + socleRecess + 6}
                                    y={groundY - socleH}
                                    width={6}
                                    height={socleH}
                                    fill="#94a3b8"
                                    stroke="#475569"
                                    strokeWidth="0.4"
                                  />
                                  <rect
                                    x={islandX + islandDepth - socleRecess - 12}
                                    y={groundY - socleH}
                                    width={6}
                                    height={socleH}
                                    fill="#94a3b8"
                                    stroke="#475569"
                                    strokeWidth="0.4"
                                  />
                                </>
                              )}

                              <rect
                                x={islandX}
                                y={groundY - socleH - islandBodyH}
                                width={islandDepth}
                                height={islandBodyH}
                                fill="#ffffff"
                                stroke="#0f172a"
                                strokeWidth="1.2"
                              />
                              <line
                                x1={islandX + islandDepth}
                                y1={groundY - socleH - islandBodyH}
                                x2={islandX + islandDepth}
                                y2={groundY - socleH}
                                stroke="#0f172a"
                                strokeWidth="1.4"
                              />
                              {kState.golaSystem === 'none' && kState.handleConfig?.model !== 'none' && (
                                <rect
                                  x={islandX + islandDepth}
                                  y={groundY - socleH - islandBodyH + 4}
                                  width={3}
                                  height={12}
                                  fill="#0f172a"
                                  rx={0.5}
                                />
                              )}
                              <text
                                x={islandX + islandDepth / 2}
                                y={groundY - socleH - islandBodyH / 2}
                                fontSize="5.5"
                                fill="#64748b"
                                fontWeight="bold"
                                textAnchor="middle"
                              >
                                ISLA
                              </text>

                              {hasCountertop && (
                                <rect
                                  x={islandX - topOverhang}
                                  y={groundY - (islandTotalHMm + ctThickMm) * scale}
                                  width={islandDepth + topOverhang * 2}
                                  height={topH}
                                  fill="#fecdd3"
                                  stroke="#e11d48"
                                  strokeWidth="1"
                                />
                              )}

                              <g stroke="#000" strokeWidth="0.6">
                                <line x1={islandX} y1={groundY + 16} x2={islandX + islandDepth} y2={groundY + 16} />
                                <line x1={islandX} y1={groundY + 12} x2={islandX} y2={groundY + 20} />
                                <line x1={islandX + islandDepth} y1={groundY + 12} x2={islandX + islandDepth} y2={groundY + 20} />
                                <text x={islandX + islandDepth / 2} y={groundY + 24} fontSize="6.5" fontWeight="bold" fill="#000" stroke="none" textAnchor="middle">
                                  {islandDepthMm}
                                </text>
                              </g>
                            </g>
                          )}

                          {/* Niveles Arquitectónicos Dinámicos a la Derecha */}
                          {levels.map(lvl => {
                            const yP = groundY - lvl.yMm * scale;
                            const lxEnd = lxStart + 10;
                            return (
                              <g key={`lvl-${lvl.yMm}-${lvl.label}`}>
                                <circle cx={lxStart} cy={yP} r={1} fill={lvl.color} />
                                <line x1={lxStart} y1={yP} x2={lxEnd} y2={yP} stroke={lvl.color} strokeWidth="0.6" />
                                <text x={lxEnd + 2} y={yP + 2} fontSize="5" fontWeight="bold" fill={lvl.color}>
                                  {lvl.label}
                                </text>
                              </g>
                            );
                          })}
                        </svg>
                      );
                    })()}
                  </div>
                </div>

              </div>

              {/* FILA INFERIOR: 2. VISTAS DE ELEVACIONES ARQUITECTÓNICAS (MUROS AMUEBLADOS DIVIDIDOS EN ZONAS ACOTADAS) */}
              <div className="flex-1 min-h-[350px] border border-slate-300 p-2 rounded flex flex-col justify-between bg-white relative overflow-hidden">
                {(() => {
                  const islandCabs = realCabinets.filter(c => c.type === 'island');
                  const islandTotalWidthMm = islandCabs.reduce((acc, c) => acc + Math.round(c.width * 10), 0);
                  const sheetWalls = wallsWithCabs.slice(0, 2);
                  const isStacked = sheetWalls.length > 1;

                  return (
                    <>
                      <div className="flex justify-between items-center mb-1 border-b border-slate-200 pb-0.5 shrink-0">
                        <div className="flex items-center gap-1.5">
                          <span className="w-4 h-4 rounded-full bg-slate-900 text-white font-bold text-[8px] flex items-center justify-center">2</span>
                          <div className="flex items-center gap-1">
                            {sheetWalls.map((wItem, idx) => (
                              <span key={idx} className="w-3.5 h-3.5 rounded-full border border-green-600 bg-green-50 text-green-700 font-bold text-[7px] flex items-center justify-center">
                                {wItem.wall.label}
                              </span>
                            ))}
                          </div>
                          <span className="text-[8.5px] font-black text-slate-900 tracking-wider uppercase">
                            VISTAS DE ELEVACIÓN Y DETALLE DE MUROS ({sheetWalls.map(w => `MURO ${w.wall.label}`).join(' & ')}{islandCabs.length > 0 ? ' & ELEVACIÓN ISLA' : ''})
                          </span>
                        </div>
                        <span className="text-[7.5px] font-mono text-slate-500">
                          {sheetWalls.map(w => `L(${w.wall.label}) = ${Math.max(1200, Math.round(w.wall.length * 10))} mm`).join(' | ')} {islandCabs.length > 0 ? `| ISLA = ${islandTotalWidthMm} mm` : ''} | ESCALA UNIFICADA ISO
                        </span>
                      </div>

                      <div className="flex-1 flex flex-row gap-2.5 items-stretch overflow-hidden py-0.5">
                        {sheetWalls.map((wItem, wIdx) => {
                          const showIsland = wIdx === 0 && islandCabs.length > 0;
                          return (
                            <div key={wIdx} className="flex-1 min-w-0 border border-slate-200 p-1.5 rounded flex flex-col justify-between bg-white relative overflow-hidden">
                              <div className="flex justify-between items-center mb-0.5 border-b border-slate-100 pb-0.5 shrink-0">
                                <div className="flex items-center gap-1">
                                  <span className="w-3.5 h-3.5 rounded-full border border-green-600 bg-green-50 text-green-700 font-bold text-[7px] flex items-center justify-center">
                                    {wItem.wall.label}
                                  </span>
                                  <span className="text-[8px] font-black text-slate-900 tracking-wider uppercase">
                                    ELEVACIÓN MURO {wItem.wall.label} {showIsland ? '+ ISLA' : ''}
                                  </span>
                                </div>
                                <span className="text-[7px] font-mono text-slate-500">
                                  L = {Math.max(1200, Math.round(wItem.wall.length * 10))} mm
                                </span>
                              </div>
                              <div className="flex-1 flex items-center justify-center overflow-hidden py-0.5">
                                {renderWallElevationSVG(wItem, showIsland, false)}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </>
                  );
                })()}
              </div>

            </div>

            {/* VIÑETA ARQUITECTÓNICA INFERIOR ESTANDARIZADA (EN LA BASE EXACTA DE LA HOJA) */}
            <BlueprintTitleBlock 
              pageNum={1} 
              title="PROYECTO COCINA MODULAR ARQUIFY" 
              identTag="PL-01" 
              customContent="PLANTA, FRONTAL, LATERAL E ISOMÉTRICA" 
              sheetType="architectural"
            />

          </div>
        );
      })()}

      {/* LÁMINA DE CONTINUACIÓN DE ELEVACIONES DE ARQUITECTURA (SI HAY 3 O MÁS MUROS AMUEBLADOS) */}
      {extraArchPages > 0 && Array.from({ length: extraArchPages }).map((_, extraIdx) => {
        const extraWalls = wallsWithCabs.slice(2 + extraIdx * 2, 4 + extraIdx * 2);
        const pageNum = 2 + extraIdx;
        const sheetLetter = String.fromCharCode(66 + extraIdx); // B, C...

        return (
          <div key={`arch-cont-${extraIdx}`} className="blueprint-page border border-black/30 flex flex-col justify-between p-6 pb-28 bg-white relative overflow-hidden font-sans select-none">
            <div className="flex justify-between items-start h-[34px] border-b-2 border-slate-900 pb-1 mb-1">
              <div>
                <div className="text-[14px] font-black text-slate-900 tracking-tight uppercase leading-none font-sans flex items-center gap-2">
                  <span>PROYECTO COCINA MODULAR ARQUIFY</span>
                </div>
                <div className="text-[10px] font-bold text-slate-600 tracking-tight uppercase mt-0.5 leading-none">
                  LÁMINA 1-{sheetLetter}: ELEVACIONES GENERALES DE ARQUITECTURA ({extraWalls.map(w => `MURO ${w.wall.label}`).join(' & ')})
                </div>
              </div>
              <div className="text-right text-[9px] text-slate-500 font-mono font-medium">
                <span>ARQUIFY CAD / NORMAS ISO 128 - DIN 68881</span>
              </div>
            </div>

            <div className="flex-1 flex flex-row gap-3 mt-1 mb-1 overflow-hidden items-stretch">
              {extraWalls.map((wItem, wIdx) => (
                <div key={wIdx} className="flex-1 min-w-0 border border-slate-300 p-2 rounded flex flex-col justify-between bg-white relative">
                  <div className="flex justify-between items-center mb-1 border-b border-slate-200 pb-0.5 shrink-0">
                    <div className="flex items-center gap-1.5">
                      <span className="w-4 h-4 rounded-full bg-slate-900 text-white font-bold text-[8px] flex items-center justify-center">
                        2.{3 + extraIdx * 2 + wIdx}
                      </span>
                      <span className="w-3.5 h-3.5 rounded-full border border-green-600 bg-green-50 text-green-700 font-bold text-[7px] flex items-center justify-center">
                        {wItem.wall.label}
                      </span>
                      <span className="text-[8.5px] font-black text-slate-900 tracking-wider uppercase">
                        VISTA ELEVACIÓN FRONTAL (MURO {wItem.wall.label})
                      </span>
                    </div>
                    <span className="text-[7.5px] font-mono text-slate-500">
                      L = {Math.max(1200, Math.round(wItem.wall.length * 10))} mm | ESCALA UNIFICADA ISO
                    </span>
                  </div>
                  <div className="flex-1 flex items-center justify-center overflow-hidden py-1">
                    {renderWallElevationSVG(wItem, false, false)}
                  </div>
                </div>
              ))}
            </div>

            <BlueprintTitleBlock 
              pageNum={pageNum} 
              title={`PROYECTO COCINA MODULAR ARQUIFY (ELEVACIONES ${extraWalls.map(w => `MURO ${w.wall.label}`).join(' & ')})`} 
              identTag={`PL-01${sheetLetter}`} 
              customContent={`CONTINUACIÓN ELEVACIONES DE ARQUITECTURA (${extraWalls.map(w => `MURO ${w.wall.label}`).join(', ')})`} 
              sheetType="architectural"
            />
          </div>
        );
      })}

      {/* LÁMINA TÉCNICA DE INSTALACIONES MEP (AGUA, DESAGÜE, GAS, FUERZA) */}
      {hasMepPage && (
        <KitchenMepBlueprintSheet pageNum={2 + extraArchPages} />
      )}

      {/* 2. LÁMINAS TÉCNICAS DE FABRICACIÓN POR MÓDULO (Estilo Plano de Referencia) */}
      {printPages.map((page, pIdx) => {
        const pageNum = pIdx + 2 + extraArchPages + mepPagesCount;
        const cab = page.cab;

        // Escala consistente para el despiece de piezas del módulo
        const maxDimInModule = Math.max(...page.moduleParts.map(p => Math.max(p.length, p.width)), 600);
        const partScale = 220 / maxDimInModule;

        // Escala para las 3 vistas arquitectónicas del módulo
        const totalW = cab.width + cab.depth;
        const totalH = cab.depth + cab.height;
        const viewScale = Math.min(260 / totalW, 440 / totalH, 2.2);

        const legsH = (cab.type === 'base' || cab.type === 'tall' || cab.type === 'island') ? (kState.socleHeight ?? 10) : 0;
        const bodyH = cab.height - legsH;

        return (
          <div key={pIdx} className="blueprint-page border border-black/10 flex flex-col justify-between p-8 bg-white relative">
            
            {/* Header del Módulo */}
            <div className="flex justify-between items-start border-b-2 border-black pb-2 mb-4">
              <div>
                <div className="text-xs font-bold text-rose-600 uppercase tracking-widest">
                  NV-{cab.id.slice(0, 5).toUpperCase()} - COCINA MODULAR
                </div>
                <h2 className="text-2xl font-bold uppercase tracking-tight text-slate-900">
                  {getCabinetTypeName(cab)} {page.identTag} ({cab.width} x {cab.height} x {cab.depth} cm)
                </h2>
                <div className="flex gap-4 text-xs text-slate-600 mt-1 font-medium">
                  <span><strong>Estructura:</strong> {getColorName(cab.structureColor || state.structureColor)} {thicknessMm}mm</span>
                  <span><strong>Frentes:</strong> {isHplFinish(cab.doorColor || state.doorColor, cab.doorMaterial || state.doorMaterial) ? `${getColorName(cab.doorColor || state.doorColor)} (HPL 0.9mm + Sustrato MDF 18mm)` : `${getColorName(cab.doorColor || state.doorColor)} ${thicknessMm}mm`}</span>
                  <span><strong>Trasera:</strong> {isCabinetDurolacBack(cab) ? 'Durolac 3mm' : `Melamina ${getColorName(cab.backColor || cab.structureColor || state.structureColor)} ${cab.backThickness || thicknessMm}mm`}</span>
                </div>
              </div>

              <div className="flex items-center gap-4">
                <div className="border-2 border-rose-600 bg-rose-50 px-4 py-1.5 rounded-md text-center shadow-xs">
                  <div className="text-[9px] font-bold text-rose-500 uppercase tracking-wider">IDENT. ETIQ</div>
                  <div className="font-mono font-black text-2xl text-rose-600 leading-none mt-0.5">{page.identTag}</div>
                </div>
              </div>
            </div>

            {/* Contenido Principal: Vistas 3D a la Izquierda + Despiece a la Derecha */}
            <div className="flex-1 grid grid-cols-12 gap-8 pb-32 overflow-hidden items-start pt-2">
              
              {/* COLUMNA IZQUIERDA: 3 VISTAS DEL MÓDULO (Planta, Frontal, Lateral) */}
              <div className="col-span-4 border-r-2 border-slate-300 pr-4 flex flex-col justify-between items-center py-1 h-full">
                {renderCabinetOrthographicViews(cab)}
              </div>

              {/* COLUMNA DERECHA: DESPIECE TÉCNICO Y PERFORACIONES PARAMÉTRICAS */}
              <div className="col-span-8 flex flex-col justify-between">
                
                {/* Cuadrícula de Piezas */}
                <div className="grid grid-cols-4 gap-x-4 gap-y-4 items-start pr-2 pt-1">
                  {page.parts.map((part, pSubIdx) => (
                    <div key={pSubIdx} className="flex flex-col items-center bg-slate-50/50 p-2.5 rounded-lg border border-slate-200 shadow-2xs">
                      {/* Cabecera de la Pieza */}
                      <div className="w-full flex flex-col items-center mb-1.5 justify-center">
                        <div className="text-[10.5px] font-black text-slate-900 uppercase tracking-tight text-center leading-tight line-clamp-2 min-h-[26px] flex items-center justify-center max-w-full px-0.5">
                          {part.name.replace(/\(Cab \d+ [^)]+\)/, '')}
                        </div>
                        <div className="flex items-center gap-2 mt-1">
                          <span className="text-[11px] bg-slate-900 text-white px-2.5 py-0.5 rounded font-mono font-black tracking-wide">
                            {part.qty} UN
                          </span>
                          <span className="text-[11px] text-slate-800 font-mono font-black">
                            {(part.name.includes('Puerta') || part.name.includes('Frente')) && !part.name.toLowerCase().includes('contrafrente') && isHplFinish(part.material, cab.doorMaterial || state.doorMaterial)
                              ? '18mm (HPL s/ MDF 18mm)'
                              : `${Number(part.thickness.toFixed(1))}mm`}
                          </span>
                        </div>
                      </div>

                      {/* Contenedor Gráfico de la Pieza a Escala Vectorial SVG */}
                      <div className="w-full flex items-center justify-center p-0.5">
                        {renderUnifiedPartSVG(part, cab)}
                      </div>

                      {/* Botón CNC DXF por pieza individual */}
                      <button
                        onClick={() => {
                          const cncPart = calculateCncMachiningForPart(
                            part, 
                            cab, 
                            state.drawerHardware === 'Hafele' ? 'Hafele' : 'Provelcar', 
                            state.assemblyType === 'minifix' ? 'minifix' : 'spax', 
                            kState.golaSystem,
                            kState.handleConfig
                          );
                          downloadPartDxfFile(cncPart);
                        }}
                        className="print:hidden mt-2 px-2.5 py-1 bg-slate-800 hover:bg-orange-600 active:scale-95 text-white rounded text-[9px] font-mono font-bold flex items-center gap-1 transition-all cursor-pointer shadow-xs"
                        title={`Descargar archivo DXF CNC para ${part.name}`}
                      >
                        <Download size={10} />
                        <span>DXF CNC</span>
                      </button>
                    </div>
                  ))}
                </div>

                {/* DETALLES TÉCNICOS AMPLIADOS (Callouts al pie según plano de referencia) */}
                <div className="grid grid-cols-4 gap-3 bg-slate-50/95 p-3 rounded-lg border border-slate-200 mt-4">
                  {/* Detalle 1: Canal Durolac o Trasera Melamina con Minifix */}
                  {isCabinetDurolacBack(cab) ? (
                    <div className="flex items-center gap-2.5">
                      <div className="w-13 h-13 rounded-full border-2 border-purple-500 bg-white flex items-center justify-center shrink-0 shadow-xs p-1">
                        <svg viewBox="0 0 50 50" className="w-full h-full">
                          <rect x="5" y="10" width="40" height="30" fill="#f8fafc" stroke="#334155" strokeWidth="1.4"/>
                          <rect x="26" y="10" width="8" height="18" fill="#f3e8ff" stroke="#9333ea" strokeWidth="1.4" strokeDasharray="1,1"/>
                          <line x1="26" y1="34" x2="34" y2="34" stroke="#2563eb" strokeWidth="1.2"/>
                        </svg>
                      </div>
                      <div className="text-xs text-slate-800 leading-tight">
                        <div className="flex items-center gap-1.5 mb-0.5">
                          <span className="font-black text-purple-700 uppercase">DETALLE 1</span>
                          <span className="bg-purple-100 text-purple-800 font-mono font-bold text-[9px] px-1 rounded border border-purple-200">4mm</span>
                        </div>
                        <div className="font-bold text-xs text-slate-900">CANAL TRASERA</div>
                        <div className="text-slate-600 font-medium text-[9.5px]">A 15mm • Prof. 7.5mm</div>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2.5">
                      <div className="w-13 h-13 rounded-full border-2 border-emerald-600 bg-white flex items-center justify-center shrink-0 shadow-xs p-1">
                        <svg viewBox="0 0 50 50" className="w-full h-full">
                          <rect x="8" y="8" width="12" height="34" fill="#f8fafc" stroke="#334155" strokeWidth="1.3"/>
                          <rect x="20" y="16" width="22" height="18" fill="#dcfce7" stroke="#15803d" strokeWidth="1.3"/>
                          <circle cx="33" cy="25" r="5" fill="#ffffff" stroke="#15803d" strokeWidth="1.3" strokeDasharray="1.5,1"/>
                          <line x1="14" y1="25" x2="33" y2="25" stroke="#15803d" strokeWidth="1.3"/>
                        </svg>
                      </div>
                      <div className="text-xs text-slate-800 leading-tight">
                        <div className="flex items-center gap-1.5 mb-0.5">
                          <span className="font-black text-emerald-700 uppercase">DETALLE 1</span>
                          <span className="bg-emerald-100 text-emerald-800 font-mono font-bold text-[9px] px-1 rounded border border-emerald-200">{cab.backThickness || thicknessMm}mm</span>
                        </div>
                        <div className="font-bold text-xs text-slate-900">TRASERA MELAMINA</div>
                        <div className="text-slate-600 font-medium text-[9.5px]">Retranqueo {thicknessMm}mm • Minifix + Tarugo</div>
                      </div>
                    </div>
                  )}

                  {/* Detalle 2: Ensamble Minifix o Tornillo */}
                  <div className="flex items-center gap-2.5">
                    <div className="w-13 h-13 rounded-full border-2 border-emerald-500 bg-white flex items-center justify-center shrink-0 shadow-xs p-1">
                      <svg viewBox="0 0 50 50" className="w-full h-full">
                        {state.assemblyType === 'minifix' ? (
                          <>
                            <circle cx="25" cy="25" r="14" fill="#dcfce7" stroke="#16a34a" strokeWidth="1.4"/>
                            <circle cx="25" cy="25" r="4.5" fill="#16a34a"/>
                            <line x1="9" y1="25" x2="41" y2="25" stroke="#16a34a" strokeWidth="1"/>
                          </>
                        ) : (
                          <>
                            <circle cx="25" cy="25" r="8" fill="#dbeafe" stroke="#2563eb" strokeWidth="1.5"/>
                            <line x1="18" y1="18" x2="32" y2="32" stroke="#2563eb" strokeWidth="1.4"/>
                            <line x1="18" y1="32" x2="32" y2="18" stroke="#2563eb" strokeWidth="1.4"/>
                          </>
                        )}
                      </svg>
                    </div>
                    <div className="text-xs text-slate-800 leading-tight">
                      <div className="flex items-center gap-1.5 mb-0.5">
                        <span className="font-black text-emerald-700 uppercase">DETALLE 2</span>
                        <span className="bg-emerald-100 text-emerald-800 font-mono font-bold text-[9px] px-1 rounded border border-emerald-200">
                          {state.assemblyType === 'minifix' ? 'Ø15 Minifix' : 'Ø5 Tornillo'}
                        </span>
                      </div>
                      <div className="font-bold text-xs text-slate-900">ENSAMBLE ESTRUCTURAL</div>
                      <div className="text-slate-600 font-medium text-[9.5px]">
                        {state.assemblyType === 'minifix' ? 'Häfele Minifix B=24mm • A=7.5mm + Tarugo' : 'Soberbio 5x50 a 50mm'}
                      </div>
                    </div>
                  </div>

                  {/* Detalle 3: Cazoleta Bisagra */}
                  <div className="flex items-center gap-2.5">
                    <div className="w-13 h-13 rounded-full border-2 border-orange-500 bg-white flex items-center justify-center shrink-0 shadow-xs p-1">
                      <svg viewBox="0 0 50 50" className="w-full h-full">
                        <circle cx="25" cy="25" r="16" fill="#ffedd5" stroke="#ea580c" strokeWidth="1.4" strokeDasharray="2,2"/>
                        <circle cx="25" cy="25" r="4.5" fill="#ea580c"/>
                        <line x1="25" y1="4" x2="25" y2="46" stroke="#ea580c" strokeWidth="0.9" strokeDasharray="1,1"/>
                      </svg>
                    </div>
                    <div className="text-xs text-slate-800 leading-tight">
                      <div className="flex items-center gap-1.5 mb-0.5">
                        <span className="font-black text-orange-700 uppercase">DETALLE 3</span>
                        <span className="bg-orange-100 text-orange-800 font-mono font-bold text-[9px] px-1 rounded border border-orange-200">Ø35mm</span>
                      </div>
                      <div className="font-bold text-xs text-slate-900">CAZOLETA BISAGRA</div>
                      <div className="text-slate-600 font-medium text-[9.5px]">
                        {(() => {
                          const bcSpec = Array.isArray(cab.accessories)
                            ? cab.accessories.map((id) => getAccessorySpecById(id)).find((s) => Boolean(s?.cncBlindCornerDrilling))
                            : undefined;
                          const hOff = bcSpec?.cncBlindCornerDrilling?.doorHingeOffsetMm ?? 100;
                          return `Eje a 21.5mm • A ${hOff}mm ext.`;
                        })()}
                      </div>
                    </div>
                  </div>

                  {/* Detalle 4: Soportes de Repisa / Pitón Ø5 */}
                  <div className="flex items-center gap-2.5">
                    <div className="w-13 h-13 rounded-full border-2 border-sky-500 bg-white flex items-center justify-center shrink-0 shadow-xs p-1">
                      <svg viewBox="0 0 50 50" className="w-full h-full">
                        <circle cx="25" cy="25" r="7" fill="#0284c7" stroke="#0369a1" strokeWidth="1.4"/>
                        <line x1="16" y1="25" x2="34" y2="25" stroke="#ffffff" strokeWidth="1"/>
                        <line x1="25" y1="16" x2="25" y2="34" stroke="#ffffff" strokeWidth="1"/>
                      </svg>
                    </div>
                    <div className="text-xs text-slate-800 leading-tight">
                      <div className="flex items-center gap-1.5 mb-0.5">
                        <span className="font-black text-sky-700 uppercase">DETALLE 4</span>
                        <span className="bg-sky-100 text-sky-800 font-mono font-bold text-[9px] px-1 rounded border border-sky-200">Ø5mm</span>
                      </div>
                      <div className="font-bold text-xs text-slate-900">SOPORTE REPISA</div>
                      <div className="text-slate-600 font-medium text-[9.5px]">Pernos anti-vuelco</div>
                    </div>
                  </div>
                </div>

              </div>

            </div>

            {/* TitleBlock de la Lámina Técnica */}
            <BlueprintTitleBlock 
              pageNum={pageNum} 
              title={`PLANOS DE FABRICACIÓN: ${getCabinetTypeName(cab)}`} 
              cab={cab}
              identTag={page.identTag}
              sheetType="cabinet"
              isContinuation={page.isContinuation}
              pageSubIndex={page.pageSubIndex}
              totalModPages={page.totalModPages}
            />

          </div>
        );
      })}

      {/* 3. PLANOS DE OPTIMIZACIÓN DE CORTE (NESTING) */}
      {boardResults.map((board, bIndex) => {
        const pageNum = 1 + extraArchPages + mepPagesCount + printPages.length + bIndex + 1;

        return (
          <div key={'board-' + bIndex} className="blueprint-page border border-black/10 flex flex-col justify-between p-8 pb-32 bg-white relative">
            <div className="flex justify-between items-end border-b-2 border-slate-900 pb-3 mb-2 shrink-0">
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <span
                    className="text-[10px] uppercase font-bold tracking-widest px-2 py-0.5 rounded"
                    style={{ backgroundColor: '#ffedd5', color: '#9a3412' }}
                  >
                    {board.label}
                  </span>
                  <span className="text-[10px] uppercase font-mono text-slate-500">
                    Plancha #{bIndex + 1} de {boardResults.length}
                  </span>
                </div>
                <h2 className="text-2xl font-bold uppercase tracking-tight text-slate-900">
                  Esquema de Corte & Optimización <span className="text-orange-500">#{bIndex + 1}</span>
                </h2>
                <p className="text-xs text-slate-500 mt-0.5 uppercase tracking-wider">
                  Material: <span className="font-bold text-slate-800">{board.materialName}</span> • Formato: <span className="font-mono font-bold text-slate-800">{board.w} x {board.h} x {board.thicknessMm} mm</span>
                </p>
              </div>
              <div className="text-right">
                <p className="text-xs text-slate-500 uppercase tracking-widest mb-0.5">Aprovechamiento</p>
                <p className="font-mono text-xl font-bold text-emerald-600">{(100 - board.wastePercentage).toFixed(1)}%</p>
              </div>
            </div>
            
            <div className="w-full flex items-center justify-center my-auto">
              <svg 
                viewBox={`-20 -20 ${board.w + 40} ${board.h + 40}`} 
                className="w-full max-w-[880px] max-h-[500px] bg-slate-100 border-2 border-slate-800 rounded shadow-md"
                preserveAspectRatio="xMidYMid meet"
              >
                {/* Plancha Base */}
                <rect x={0} y={0} width={board.w} height={board.h} fill="#f8fafc" stroke="#334155" strokeWidth={3} />
                
                {board.placedParts.map((bp, pi) => {
                  const cleanName = bp.name.replace(/\(Cab \d+ [^)]+\)/, '').trim();
                  const isVerticalText = bp.h > bp.w * 1.4 && bp.w < 260;
                  const availAlong = isVerticalText ? bp.h : bp.w;
                  const availCross = isVerticalText ? bp.w : bp.h;
                  const maxByLength = availAlong / Math.max(8, cleanName.length * 0.62);
                  const maxByCross = availCross / 2.6;
                  const fontSize = Math.max(12, Math.min(maxByLength, maxByCross, 32));
                  const showDims = availCross >= 50 && availAlong >= 110;
                  const cx = bp.x + bp.w / 2;
                  const cy = bp.y + bp.h / 2;
                  const clipId = `nest-clip-${bIndex}-${pi}`;
                  return (
                    <g key={pi}>
                      <defs>
                        <clipPath id={clipId}>
                          <rect x={bp.x + 3} y={bp.y + 3} width={Math.max(1, bp.w - 6)} height={Math.max(1, bp.h - 6)} />
                        </clipPath>
                      </defs>
                      <rect
                        x={bp.x}
                        y={bp.y}
                        width={bp.w}
                        height={bp.h}
                        fill="#ffffff"
                        stroke="#1e293b"
                        strokeWidth={1.5}
                      />
                      {/* Tapacantos visuales */}
                      {bp.edgeTop && <line x1={bp.x} y1={bp.y + 2} x2={bp.x + bp.w} y2={bp.y + 2} stroke="#f97316" strokeWidth={4} />}
                      {bp.edgeBottom && <line x1={bp.x} y1={bp.y + bp.h - 2} x2={bp.x + bp.w} y2={bp.y + bp.h - 2} stroke="#f97316" strokeWidth={4} />}
                      {bp.edgeLeft && <line x1={bp.x + 2} y1={bp.y} x2={bp.x + 2} y2={bp.y + bp.h} stroke="#f97316" strokeWidth={4} />}
                      {bp.edgeRight && <line x1={bp.x + bp.w - 2} y1={bp.y} x2={bp.x + bp.w - 2} y2={bp.y + bp.h} stroke="#f97316" strokeWidth={4} />}

                      {availCross >= 26 && availAlong >= 60 && (
                        <g
                          clipPath={`url(#${clipId})`}
                          transform={isVerticalText ? `rotate(-90 ${cx} ${cy})` : undefined}
                        >
                          <text
                            x={cx}
                            y={cy - (showDims ? fontSize * 0.25 : -fontSize * 0.32)}
                            textAnchor="middle"
                            fontSize={fontSize}
                            fontWeight="bold"
                            fill="#0f172a"
                          >
                            {cleanName}
                          </text>
                          {showDims && (
                            <text
                              x={cx}
                              y={cy + fontSize * 0.95}
                              textAnchor="middle"
                              fontSize={Math.max(10, fontSize * 0.8)}
                              fontFamily="monospace"
                              fontWeight="bold"
                              fill="#ea580c"
                            >
                              {bp.w} x {bp.h} mm
                            </text>
                          )}
                        </g>
                      )}
                    </g>
                  );
                })}
              </svg>
            </div>

            <div className="flex justify-between items-center text-xs text-slate-600 border-t border-slate-200 pt-2 shrink-0">
              <div className="flex gap-8">
                <p><span className="font-bold text-black">Formato Plancha:</span> {board.w} x {board.h} mm</p>
                <p><span className="font-bold text-black">Espesor Hoja Sierra:</span> 3.2 mm</p>
                <p><span className="font-bold text-black">Margen Refilado:</span> {board.marginMm === 0 ? '0 mm (Escuadrado fábrica)' : `${board.marginMm} mm`}</p>
              </div>
              <div>
                <span className="font-bold text-black">Total Piezas Plancha:</span> {board.placedParts.length} un.
              </div>
            </div>

            <BlueprintTitleBlock 
              pageNum={pageNum} 
              title={`OPTIMIZACIÓN CORTE: ${board.label}`}
              identTag={`OPT-${bIndex + 1}`}
              customContent={`PLANCHA #${bIndex + 1} DE ${boardResults.length} (${board.materialName} ${board.thicknessMm}mm)`}
              sheetType="nesting"
            />
          </div>
        );
      })}

      {/* 3.1. PLANOS DE OPTIMIZACIÓN DE CORTE EN PLANCHA QSTONE (3200 x 1600 mm) */}
      {kState.countertopConfig?.enabled && ctBOM && ctBOM.slabsLayout.map((slab, sIndex) => {
        const pageNum = 1 + extraArchPages + mepPagesCount + printPages.length + boardResults.length + sIndex + 1;
        const bType = kState.countertopConfig.buildingType === 'edificio' ? 'Edificio (máx 2000 mm)' : 'Casa (máx 2500 mm)';

        return (
          <div key={'qstone-slab-' + sIndex} className="blueprint-page border border-black/10 flex flex-col justify-between p-8 pb-32 bg-white relative">
            <div className="flex justify-between items-end border-b-2 border-slate-900 pb-3 mb-2 shrink-0">
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <span
                    className="text-[10px] uppercase font-bold tracking-widest px-2 py-0.5 rounded"
                    style={{ backgroundColor: '#fef3c7', color: '#78350f' }}
                  >
                    Marmolería & Cubiertas Qstone
                  </span>
                  <span className="text-[10px] uppercase font-mono text-slate-500">
                    Plancha #{sIndex + 1} de {ctBOM.slabsLayout.length}
                  </span>
                </div>
                <h2 className="text-2xl font-bold uppercase tracking-tight text-slate-900">
                  Esquema de Corte & Optimización en Plancha <span className="text-amber-600">#{sIndex + 1}</span>
                </h2>
                <p className="text-xs text-slate-500 mt-0.5 uppercase tracking-wider">
                  Material: <span className="font-bold text-slate-800">{ctBOM.product.name}</span> • Espesor: <span className="font-bold text-slate-800">{ctBOM.product.thicknessMm} mm</span> • Criterio Logístico: <span className="font-bold text-amber-700">{bType}</span>
                </p>
              </div>
              <div className="text-right">
                <p className="text-xs text-slate-500 uppercase tracking-widest mb-0.5">Aprovechamiento</p>
                <p className="font-mono text-xl font-bold text-emerald-600">{slab.efficiencyPercent}%</p>
                <p className="text-[10px] text-slate-500 font-mono">Útil: {slab.usedAreaM2} m² | Retazo: {slab.offcutAreaM2} m²</p>
              </div>
            </div>

            <div className="w-full flex items-center justify-center my-auto">
              <svg
                viewBox="-40 -40 3280 1680"
                className="w-full max-w-[940px] max-h-[460px] bg-slate-50 border-2 border-slate-800 rounded shadow-md"
                preserveAspectRatio="xMidYMid meet"
              >
                {/* Plancha Base Qstone 3200 x 1600 mm */}
                <rect x={0} y={0} width={3200} height={1600} fill="#f1f5f9" stroke="#1e293b" strokeWidth={4} />

                {/* Margen de despunte perimetral de fábrica (10mm) */}
                <rect x={10} y={10} width={3180} height={1580} fill="none" stroke="#94a3b8" strokeWidth={2} strokeDasharray="16,8" />

                {/* Piezas Anidadas */}
                {slab.pieces.map((p, pIdx) => {
                  let fillColor = '#fef3c7'; // amber-100
                  let strokeColor = '#d97706'; // amber-600
                  if (p.type === 'apron') {
                    fillColor = '#ffedd5'; // orange-100
                    strokeColor = '#ea580c'; // orange-600
                  } else if (p.type === 'backsplash') {
                    fillColor = '#e0f2fe'; // sky-100
                    strokeColor = '#0284c7'; // sky-600
                  } else if (p.type === 'waterfall') {
                    fillColor = '#f3e8ff'; // purple-100
                    strokeColor = '#9333ea'; // purple-600
                  }

                  const fontSize = Math.max(22, Math.min(p.widthMm / 16, p.lengthMm / 4, 48));

                  return (
                    <g key={pIdx}>
                      <rect
                        x={p.x}
                        y={p.y}
                        width={p.widthMm}
                        height={p.lengthMm}
                        fill={fillColor}
                        stroke={strokeColor}
                        strokeWidth={3}
                      />

                      {/* Calado de lavaplatos o encimera en líneas punteadas rojas con dimensiones exactas */}
                      {p.hasCutout && (() => {
                        const isRot = p.rotated;
                        const cW = p.cutoutWidthMm || (p.hasCutout === 'sink' ? 720 : 560);
                        const cD = p.cutoutDepthMm || (p.hasCutout === 'sink' ? 400 : 490);

                        const holeDrawW = isRot ? cD : cW;
                        const holeDrawH = isRot ? cW : cD;

                        const longLen = isRot ? p.lengthMm : p.widthMm;
                        const shortLen = isRot ? p.widthMm : p.lengthMm;
                        const centerLong = p.cutoutOffsetMm && p.cutoutOffsetMm > 0 && p.cutoutOffsetMm < longLen
                          ? p.cutoutOffsetMm
                          : longLen / 2;
                        const centerShort = shortLen / 2;

                        const holeX = isRot
                          ? p.x + Math.max(10, Math.min(shortLen - holeDrawW - 10, centerShort - holeDrawW / 2))
                          : p.x + Math.max(10, Math.min(longLen - holeDrawW - 10, centerLong - holeDrawW / 2));
                        const holeY = isRot
                          ? p.y + Math.max(10, Math.min(longLen - holeDrawH - 10, centerLong - holeDrawH / 2))
                          : p.y + Math.max(10, Math.min(shortLen - holeDrawH - 10, centerShort - holeDrawH / 2));

                        const labelTitle = p.hasCutout === 'sink' ? 'CALADO ENCASTRE LAVAPLATOS' : 'CALADO ENCIMERA';
                        const labelDim = `${cW} x ${cD} mm`;

                        return (
                          <g>
                            <rect
                              x={holeX}
                              y={holeY}
                              width={holeDrawW}
                              height={holeDrawH}
                              fill="#fee2e2"
                              fillOpacity={0.4}
                              stroke="#dc2626"
                              strokeWidth={3}
                              strokeDasharray="12,8"
                            />
                            <text
                              x={holeX + holeDrawW / 2}
                              y={holeY + holeDrawH / 2 - 8}
                              textAnchor="middle"
                              fontSize={Math.max(16, Math.min(22, holeDrawW / 24))}
                              fontWeight="bold"
                              fill="#dc2626"
                            >
                              {labelTitle}
                            </text>
                            <text
                              x={holeX + holeDrawW / 2}
                              y={holeY + holeDrawH / 2 + 16}
                              textAnchor="middle"
                              fontSize={Math.max(14, Math.min(18, holeDrawW / 28))}
                              fontFamily="monospace"
                              fontWeight="bold"
                              fill="#991b1b"
                            >
                              {labelDim}
                            </text>
                          </g>
                        );
                      })()}

                      {/* Identificación y medidas de la pieza */}
                      {p.widthMm > 150 && p.lengthMm > 60 && (
                        <>
                          <text
                            x={p.x + p.widthMm / 2}
                            y={p.y + p.lengthMm / 2 - (p.lengthMm > 120 ? fontSize * 0.4 : 0)}
                            textAnchor="middle"
                            fontSize={fontSize}
                            fontWeight="bold"
                            fill="#0f172a"
                          >
                            {p.pieceId}
                          </text>
                          {p.lengthMm > 120 && (
                            <text
                              x={p.x + p.widthMm / 2}
                              y={p.y + p.lengthMm / 2 + fontSize * 0.9}
                              textAnchor="middle"
                              fontSize={fontSize * 0.75}
                              fontFamily="monospace"
                              fontWeight="bold"
                              fill="#b45309"
                            >
                              {p.widthMm} x {p.lengthMm} mm
                            </text>
                          )}
                        </>
                      )}
                    </g>
                  );
                })}
              </svg>
            </div>

            <div className="flex justify-between items-center text-xs text-slate-600 border-t border-slate-200 pt-2 shrink-0">
              <div className="flex gap-8">
                <p><span className="font-bold text-black">Formato Plancha:</span> 3200 x 1600 mm</p>
                <p><span className="font-bold text-black">Espesor Disco Diamante:</span> Kerf 3.5 mm</p>
                <p><span className="font-bold text-black">Despunte Perimetral:</span> 10 mm</p>
                <p><span className="font-bold text-black">Criterio Logístico:</span> {bType}</p>
              </div>
              <div className="flex items-center gap-4">
                <div className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-sm bg-amber-200 border border-amber-600"></span><span>Cubierta</span></div>
                <div className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-sm bg-orange-200 border border-orange-600"></span><span>Faldón</span></div>
                <div className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-sm bg-sky-200 border border-sky-600"></span><span>Respaldo</span></div>
                <div className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-sm bg-purple-200 border border-purple-600"></span><span>Cascada</span></div>
                <div className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-sm bg-red-100 border border-red-600 border-dashed"></span><span>Encastre</span></div>
              </div>
            </div>

            <BlueprintTitleBlock 
              pageNum={pageNum} 
              title={`OPTIMIZACIÓN CUBIERTA QSTONE: PLANCHA #${slab.slabIndex}`}
              identTag={`QS-${slab.slabIndex}`}
              customContent={`MARMOLERÍA CUARZO QSTONE (${ctBOM.product.name})`}
              sheetType="countertop"
            />
          </div>
        );
      })}

      {/* 3.2. LÁMINA DEDICADA DE ESTRUCTURAS METÁLICAS — CUBIERTA AUXILIAR ADOSADA */}
      {resolvedAuxMetalSheets.map((res, emIdx) => {
        const pageNum =
          1 + extraArchPages + mepPagesCount + printPages.length + boardResults.length + stonePagesCount + emIdx + 1;
        const aux = res.item;
        const hasMetalLeg = Boolean(res.supportLeg && res.supportLeg.kind === 'metal_frame');
        const hasWoodLeg = Boolean(res.supportLeg && res.supportLeg.kind === 'wood_panel');
        const slabThickMm = Math.round(res.thicknessCm * 10);
        const topHeightMm = Math.round((aux.heightCm || 75) * 10);
        const clampedSetbackCm = Math.max(
          0,
          Math.min(aux.supportSetbackCm ?? 15, Math.max(0, (aux.lengthCm || 130) - 25))
        );
        const setbackMm = Math.round(clampedSetbackCm * 10);

        // Métricas exactas de pata metálica + pletina superior de refuerzo (sincronizadas con 3D)
        const tubeMm = 40;
        const plateThickMm = 5;
        const plateWidthMm = 140;
        const legSpanMm = res.supportLeg
          ? Math.round((res.supportLeg.plane === 'yz' ? res.supportLeg.size[2] : res.supportLeg.size[0]) * 10)
          : 0;
        const legTotalHMm = res.supportLeg ? Math.round(res.supportLeg.size[1] * 10) : 0;
        const frameTubularHMm = Math.max(80, legTotalHMm - plateThickMm);
        const distToOuterEdgeMm = Math.round((clampedSetbackCm + res.thicknessCm / 2) * 10);
        const clearToFreeEdgeMm = Math.max(0, distToOuterEdgeMm - tubeMm / 2);
        const outerWingMm = Math.min(50, Math.max(0, clearToFreeEdgeMm - 50));
        const innerWingMm = plateWidthMm - tubeMm - outerWingMm;
        const freeEdgeMarginMm = Math.max(0, clearToFreeEdgeMm - outerWingMm);

        // Doble hilera de perforaciones avellanadas (Ø6.5 pasante + avellanado Ø12x90° a ras)
        const holeEndInsetMm = Math.round(Math.min(80, Math.max(45, legSpanMm * 0.14)));
        const usableHoleSpanMm = Math.max(0, legSpanMm - 2 * holeEndInsetMm);
        const holesPerRow =
          usableHoleSpanMm < 140 ? 2 : Math.max(3, Math.min(6, Math.floor(usableHoleSpanMm / 220) + 1));
        const holePitchMm = holesPerRow > 1 ? Math.round(usableHoleSpanMm / (holesPerRow - 1)) : 0;
        const holeXMmList: number[] = [];
        for (let i = 0; i < holesPerRow; i++) {
          const t = holesPerRow === 1 ? 0.5 : i / (holesPerRow - 1);
          holeXMmList.push(Math.round(holeEndInsetMm + t * usableHoleSpanMm));
        }
        const isDualSideRows = outerWingMm >= 35;
        // Coordenadas Y en ancho de pletina (0 = borde interior hacia mueble, 140 = borde exterior hacia borde libre)
        const holeYMmRows = isDualSideRows
          ? [Math.round(innerWingMm / 2), Math.round(innerWingMm + tubeMm + outerWingMm / 2)]
          : [25, Math.max(50, innerWingMm - 25)];
        const totalPlateHoles = holesPerRow * holeYMmRows.length;

        // Agrupar ángulos metálicos de sujeción en L por cara y dimensiones exactas
        type BracketGroupSpec = {
          key: string;
          faceLabel: string;
          widthMm: number;
          hLegMm: number;
          vLegMm: number;
          qty: number;
        };
        const bracketGroupMap = new Map<string, BracketGroupSpec>();
        res.brackets.forEach((b) => {
          const widthMm = Math.round(b.widthCm * 10);
          const hLegMm = Math.round(b.horizontalLegCm * 10);
          const vLegMm = Math.round(b.verticalLegCm * 10);
          const isBackFace = b.id.includes('-wing-') || b.id.includes('-back-');
          const faceLabel = isBackFace ? 'Ala / Respaldo Mueble' : 'Costado Mueble (Mesa)';
          const gKey = `${faceLabel}_${widthMm}_${hLegMm}_${vLegMm}`;
          const prev = bracketGroupMap.get(gKey);
          if (prev) {
            prev.qty += 1;
          } else {
            bracketGroupMap.set(gKey, {
              key: gKey,
              faceLabel,
              widthMm,
              hLegMm,
              vLegMm,
              qty: 1,
            });
          }
        });
        const bracketGroups = Array.from(bracketGroupMap.values());
        const primaryBrk = bracketGroups[0] || {
          key: 'default',
          faceLabel: 'Costado Mueble',
          widthMm: 220,
          hLegMm: 240,
          vLegMm: 65,
          qty: res.brackets.length,
        };
        const brkEdgeHoleMm = Math.round(Math.max(22, primaryBrk.widthMm / 2 - Math.max(40, primaryBrk.widthMm / 2 - 22)));
        const brkScrewOffsetMm = Math.round(Math.max(40, primaryBrk.widthMm / 2 - 22));
        const brkHRowFromFoldMm = Math.round(primaryBrk.hLegMm * 0.55);

        // Helper interno para las 3 vistas ortogonales del Ángulo Metálico en L (acero plegado 4.5 mm)
        const renderBracketOrthogonalSvg = (compact: boolean) => {
          const vbW = compact ? 580 : 800;
          const vbH = compact ? 345 : 500;
          const bW = primaryBrk.widthMm;
          const bH = primaryBrk.hLegMm;
          const bV = primaryBrk.vLegMm;

          // Vista 1: Elevación Frontal (Ala Vertical contra Mueble)
          const fBoxW = compact ? 230 : 320;
          const fScale = Math.min(fBoxW / Math.max(120, bW), (compact ? 72 : 100) / Math.max(50, bV));
          const fW = bW * fScale;
          const fH = bV * fScale;
          const fX = (compact ? 155 : 215) - fW / 2;
          const fY = compact ? 52 : 68;
          const fHoleOff = brkScrewOffsetMm * fScale;
          const fSlotOff = 22 * fScale;

          // Vista 2: Corte / Perfil Lateral en L (Encuentro Mueble + Cubierta)
          const pScale = Math.min((compact ? 165 : 240) / Math.max(120, bH), (compact ? 105 : 145) / Math.max(80, bV + slabThickMm));
          const pH = bH * pScale;
          const pV = bV * pScale;
          const pThick = Math.max(4.5, 4.5 * pScale * 1.45);
          const pWoodH = Math.max(18, slabThickMm * pScale);
          const pX = compact ? 360 : 485;
          const pY = compact ? 74 : 96;

          // Vista 3: Planta Ala Horizontal (Fijación bajo cubierta — vista inferior)
          const hScale = Math.min((compact ? 230 : 340) / Math.max(120, bW), (compact ? 112 : 175) / Math.max(100, bH));
          const hW = bW * hScale;
          const hD = bH * hScale;
          const hX = (compact ? 155 : 225) - hW / 2;
          const hY = compact ? 188 : 256;
          const hHoleOff = Math.max(20, (brkScrewOffsetMm - 10) * hScale);
          const hRowY = hY + hD * 0.55;

          return (
            <svg viewBox={`0 0 ${vbW} ${vbH}`} className="w-full h-full">
              {/* --- VISTA A: ELEVACIÓN FRONTAL ALA VERTICAL --- */}
              <text x={fX + fW / 2} y={compact ? 18 : 22} textAnchor="middle" fontSize={compact ? 10.5 : 12} fontWeight="bold" fill="#0f172a">
                A. ELEVACIÓN FRONTAL (ALA VERTICAL AL MUEBLE)
              </text>
              {/* Cota ancho superior */}
              <line x1={fX} y1={fY - 14} x2={fX + fW} y2={fY - 14} stroke="#0369a1" strokeWidth="1" />
              <line x1={fX} y1={fY - 2} x2={fX} y2={fY - 18} stroke="#0369a1" strokeWidth="0.8" />
              <line x1={fX + fW} y1={fY - 2} x2={fX + fW} y2={fY - 18} stroke="#0369a1" strokeWidth="0.8" />
              <line x1={fX - 3} y1={fY - 11} x2={fX + 3} y2={fY - 17} stroke="#0369a1" strokeWidth="1.2" />
              <line x1={fX + fW - 3} y1={fY - 11} x2={fX + fW + 3} y2={fY - 17} stroke="#0369a1" strokeWidth="1.2" />
              <text x={fX + fW / 2} y={fY - 18} textAnchor="middle" fontSize={compact ? 9.5 : 11} fontWeight="bold" fill="#0369a1">
                {bW} mm
              </text>

              {/* Contorno ala vertical */}
              <rect x={fX} y={fY} width={fW} height={fH} fill="#e2e8f0" stroke="#0f172a" strokeWidth="2" />
              {/* Borde superior espesor pliegue */}
              <rect x={fX} y={fY} width={fW} height={Math.max(4, 4.5 * fScale)} fill="#94a3b8" stroke="#0f172a" strokeWidth="1" />

              {/* 2 Perforaciones laterales avellanadas */}
              {[-fHoleOff, fHoleOff].map((dx, i) => {
                const cx = fX + fW / 2 + dx;
                const cy = fY + fH * 0.56;
                return (
                  <g key={`fv-h-${i}`}>
                    <circle cx={cx} cy={cy} r={compact ? 6.5 : 8} fill="#ffffff" stroke="#0369a1" strokeWidth="1.2" />
                    <circle cx={cx} cy={cy} r={compact ? 3.2 : 4} fill="#0f172a" />
                    <line x1={cx - 9} y1={cy} x2={cx + 9} y2={cy} stroke="#64748b" strokeWidth="0.6" />
                    <line x1={cx} y1={cy - 9} x2={cx} y2={cy + 9} stroke="#64748b" strokeWidth="0.6" />
                  </g>
                );
              })}

              {/* 2 Ranuras centrales de regulación vertical */}
              {[-fSlotOff, fSlotOff].map((dx, i) => {
                const cx = fX + fW / 2 + dx;
                const cy = fY + fH * 0.54;
                const sw = Math.max(4, 4.2 * fScale);
                const sh = Math.max(14, 18 * fScale);
                return (
                  <rect
                    key={`fv-s-${i}`}
                    x={cx - sw / 2}
                    y={cy - sh / 2}
                    width={sw}
                    height={sh}
                    rx={sw / 2}
                    fill="#ffffff"
                    stroke="#0f172a"
                    strokeWidth="1.2"
                  />
                );
              })}

              {/* Cota altura vertical derecha */}
              <line x1={fX + fW + 14} y1={fY} x2={fX + fW + 14} y2={fY + fH} stroke="#0369a1" strokeWidth="1" />
              <line x1={fX + fW + 2} y1={fY} x2={fX + fW + 18} y2={fY} stroke="#0369a1" strokeWidth="0.8" />
              <line x1={fX + fW + 2} y1={fY + fH} x2={fX + fW + 18} y2={fY + fH} stroke="#0369a1" strokeWidth="0.8" />
              <text
                x={fX + fW + 22}
                y={fY + fH / 2 + 3}
                fontSize={compact ? 9 : 10.5}
                fontWeight="bold"
                fill="#0369a1"
              >
                {bV} mm
              </text>

              <text x={fX + fW / 2} y={fY + fH + 16} textAnchor="middle" fontSize={compact ? 8 : 9.5} fill="#475569">
                2× Ø6 avellanado Ø11×90° (a {brkEdgeHoleMm} mm del borde) + 2× ranura 4×18 mm
              </text>

              {/* --- VISTA B: CORTE / PERFIL LATERAL EN L --- */}
              <text x={pX + pH / 2} y={compact ? 18 : 22} textAnchor="middle" fontSize={compact ? 10.5 : 12} fontWeight="bold" fill="#0f172a">
                B. PERFIL EN L (ENCUENTRO MUEBLE)
              </text>
              {/* Referencia costado del mueble (izquierda) */}
              <rect
                x={pX - 24}
                y={pY - pWoodH - 8}
                width={24}
                height={pWoodH + pV + 34}
                fill="#f8fafc"
                stroke="#94a3b8"
                strokeWidth="1"
                strokeDasharray="5 3"
              />
              <text
                x={pX - 12}
                y={pY + pV / 2 + 12}
                textAnchor="middle"
                fontSize={compact ? 7.5 : 9}
                fontWeight="bold"
                fill="#64748b"
                transform={`rotate(-90, ${pX - 12}, ${pY + pV / 2 + 12})`}
              >
                COSTADO MUEBLE
              </text>
              {/* Referencia cubierta madera 32 mm (arriba) */}
              <rect
                x={pX}
                y={pY - pWoodH}
                width={pH + 26}
                height={pWoodH}
                fill="#fef3c7"
                fillOpacity="0.65"
                stroke="#b45309"
                strokeWidth="1.2"
                strokeDasharray="6 3"
              />
              <text x={pX + (pH + 26) / 2} y={pY - pWoodH / 2 + 3} textAnchor="middle" fontSize={compact ? 8.5 : 10} fontWeight="bold" fill="#92400e">
                CUBIERTA MADERA {slabThickMm} mm
              </text>

              {/* Sección L del ángulo metálico (e=4.5 mm) */}
              <path
                d={`M ${pX} ${pY} L ${pX + pH} ${pY} L ${pX + pH} ${pY + pThick} L ${pX + pThick} ${pY + pThick} L ${pX + pThick} ${pY + pV} L ${pX} ${pY + pV} Z`}
                fill="#334155"
                stroke="#0f172a"
                strokeWidth="1.8"
              />
              {/* Tornillos avellanados representados a ras */}
              <line x1={pX + pH * 0.55} y1={pY + pThick} x2={pX + pH * 0.55} y2={pY - pWoodH * 0.65} stroke="#0369a1" strokeWidth="1.4" strokeDasharray="3 2" />
              <polygon
                points={`${pX + pH * 0.55 - 4},${pY + pThick} ${pX + pH * 0.55 + 4},${pY + pThick} ${pX + pH * 0.55},${pY + 1}`}
                fill="#0369a1"
              />
              <line x1={pX + pThick} y1={pY + pV * 0.56} x2={pX - 16} y2={pY + pV * 0.56} stroke="#0369a1" strokeWidth="1.4" strokeDasharray="3 2" />

              {/* Cota horizontal ala inferior */}
              <line x1={pX} y1={pY + pV + 18} x2={pX + pH} y2={pY + pV + 18} stroke="#0369a1" strokeWidth="1" />
              <line x1={pX} y1={pY + pV + 4} x2={pX} y2={pY + pV + 22} stroke="#0369a1" strokeWidth="0.8" />
              <line x1={pX + pH} y1={pY + pThick + 4} x2={pX + pH} y2={pY + pV + 22} stroke="#0369a1" strokeWidth="0.8" />
              <text x={pX + pH / 2} y={pY + pV + 31} textAnchor="middle" fontSize={compact ? 9.5 : 11} fontWeight="bold" fill="#0369a1">
                Ala Horizontal: {bH} mm
              </text>
              {/* Nota espesor acero */}
              <text x={pX + pH * 0.56} y={pY + pThick + 18} textAnchor="middle" fontSize={compact ? 8 : 9.5} fontWeight="bold" fill="#0f172a">
                Acero plegado e=4.5 mm
              </text>
              <text x={pX + pH * 0.56} y={pY + pThick + 30} textAnchor="middle" fontSize={compact ? 7.5 : 8.5} fill="#0369a1">
                Tornillo 4×25 avellanado (a ras)
              </text>

              {/* --- VISTA C: PLANTA ALA HORIZONTAL (VISTA INFERIOR) --- */}
              <text x={hX + hW / 2} y={hY - 22} textAnchor="middle" fontSize={compact ? 10.5 : 12} fontWeight="bold" fill="#0f172a">
                C. VISTA INFERIOR ALA HORIZONTAL (PERFORACIONES AVELLANADAS)
              </text>
              <rect x={hX} y={hY} width={hW} height={hD} fill="#f1f5f9" stroke="#0f172a" strokeWidth="2" />
              {/* Línea de pliegue a 90° */}
              <rect x={hX} y={hY} width={hW} height={Math.max(4, 4.5 * hScale)} fill="#cbd5e1" stroke="#0f172a" strokeWidth="1" />
              <text x={hX + hW / 2} y={hY + 14} textAnchor="middle" fontSize={compact ? 7.5 : 9} fill="#475569" fontWeight="bold">
                LÍNEA DE PLIEGUE 90° (CONTRA MUEBLE)
              </text>
              {/* 3 perforaciones avellanadas en ala horizontal */}
              {[-hHoleOff, 0, hHoleOff].map((dx, i) => {
                const cx = hX + hW / 2 + dx;
                return (
                  <g key={`hh-${i}`}>
                    <circle cx={cx} cy={hRowY} r={compact ? 6.5 : 8} fill="#ffffff" stroke="#0369a1" strokeWidth="1.3" />
                    <circle cx={cx} cy={hRowY} r={compact ? 3.2 : 4} fill="#0f172a" />
                    <line x1={cx - 10} y1={hRowY} x2={cx + 10} y2={hRowY} stroke="#64748b" strokeWidth="0.6" />
                    <line x1={cx} y1={hRowY - 10} x2={cx} y2={hRowY + 10} stroke="#64748b" strokeWidth="0.6" />
                  </g>
                );
              })}
              {/* Cotas ala horizontal */}
              <line x1={hX + hW + 14} y1={hY} x2={hX + hW + 14} y2={hY + hD} stroke="#0369a1" strokeWidth="1" />
              <line x1={hX + hW + 2} y1={hY} x2={hX + hW + 18} y2={hY} stroke="#0369a1" strokeWidth="0.8" />
              <line x1={hX + hW + 2} y1={hY + hD} x2={hX + hW + 18} y2={hY + hD} stroke="#0369a1" strokeWidth="0.8" />
              <text x={hX + hW + 22} y={hY + hD / 2 + 3} fontSize={compact ? 9 : 10.5} fontWeight="bold" fill="#0369a1">
                {bH} mm
              </text>
              {/* Cota distancia de fila al pliegue */}
              <line x1={hX - 14} y1={hY} x2={hX - 14} y2={hRowY} stroke="#64748b" strokeWidth="0.9" />
              <line x1={hX - 18} y1={hY} x2={hX - 2} y2={hY} stroke="#64748b" strokeWidth="0.7" />
              <line x1={hX - 18} y1={hRowY} x2={hX - 2} y2={hRowY} stroke="#64748b" strokeWidth="0.7" />
              <text x={hX - 20} y={(hY + hRowY) / 2 + 3} textAnchor="end" fontSize={compact ? 8 : 9.5} fontWeight="bold" fill="#475569">
                {brkHRowFromFoldMm}
              </text>
              <text x={hX + hW / 2} y={hY + hD + 16} textAnchor="middle" fontSize={compact ? 8 : 9.5} fontWeight="bold" fill="#0369a1">
                3× Ø6 pasante + avellanado Ø11×90° (cabeza tornillo a ras)
              </text>

              {/* Nota adicional en modo compacto (espacio derecho inferior) */}
              {!compact && (
                <g>
                  <rect x={470} y={265} width={310} height={195} rx="4" fill="#f8fafc" stroke="#cbd5e1" strokeWidth="1.2" />
                  <text x={486} y={288} fontSize="11" fontWeight="bold" fill="#0f172a">
                    ESPECIFICACIÓN DE PLEGADO Y MECANIZADO
                  </text>
                  <line x1={486} y1={296} x2={764} y2={296} stroke="#cbd5e1" strokeWidth="1" />
                  <text x={486} y={316} fontSize="10" fill="#334155">• Material: Plancha acero A36 e = 4.5 mm (corte láser/guillotina)</text>
                  <text x={486} y={336} fontSize="10" fill="#334155">• Pliegue a 90° exacto (radio interior R = 4.5 mm)</text>
                  <text x={486} y={356} fontSize="10" fill="#334155">• Perforaciones avellanadas 90° por cara inferior y frontal</text>
                  <text x={486} y={376} fontSize="10" fill="#334155">• Las cabezas de tornillo quedan 100% a ras (0 mm saliente)</text>
                  <text x={486} y={396} fontSize="10" fill="#334155">• 2 ranuras centrales 4×18 mm para nivelación fina en obra</text>
                  <text x={486} y={416} fontSize="10" fill="#334155">• Terminación: Pintura electrostática negro mate RAL 9005</text>
                  <text x={486} y={442} fontSize="10" fontWeight="bold" fill="#9a3412">
                    Total ángulos a fabricar: {res.brackets.length} unid. ({res.screwsCount} tornillos)
                  </text>
                </g>
              )}
            </svg>
          );
        };

        // Coordenadas de elevación frontal de la pata metálica (cuando aplica)
        const legFrontSc = hasMetalLeg
          ? Math.min(255 / Math.max(300, legSpanMm), 188 / Math.max(400, legTotalHMm))
          : 1;
        const legDrawW = legSpanMm * legFrontSc;
        const legDrawH = legTotalHMm * legFrontSc;
        const legX0 = 225 - legDrawW / 2;
        const legYBottom = 252;
        const legYTop = legYBottom - legDrawH;
        const legTubePx = Math.max(10, tubeMm * legFrontSc);
        const legPlatePx = Math.max(4.5, plateThickMm * legFrontSc * 1.6);

        // Coordenadas de corte lateral de la pletina (140 x 5 mm + tubo 40x40 + cubierta 32 mm)
        const secPxPerMm = 1.38;
        const secPlateW = plateWidthMm * secPxPerMm; // ~193 px
        const secPlateX = 74;
        const secWoodH = Math.max(28, slabThickMm * secPxPerMm);
        const secWoodY = 64;
        const secPlateY = secWoodY + secWoodH;
        const secPlateH = 10; // 5 mm ampliado para leer el avellanado 90° con nitidez
        const secTubeW = tubeMm * secPxPerMm;
        const secTubeX = secPlateX + innerWingMm * secPxPerMm;
        const secTubeY = secPlateY + secPlateH;
        const secFreeEdgeX = Math.min(318, secPlateX + secPlateW + Math.min(44, Math.max(14, freeEdgeMarginMm * 0.42)));

        return (
          <div
            key={`aux-metal-${aux.id}-${emIdx}`}
            className="blueprint-page border border-black/10 flex flex-col justify-between p-8 pb-32 bg-white relative"
          >
            {/* Encabezado Lámina Estructuras Metálicas */}
            <div className="flex justify-between items-end border-b-2 border-slate-900 pb-2.5 mb-3 shrink-0">
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <span
                    className="text-[10px] uppercase font-bold tracking-widest px-2 py-0.5 rounded"
                    style={{ backgroundColor: '#1e293b', color: '#f8fafc' }}
                  >
                    ESTRUCTURAS METÁLICAS & HERRERÍA · CUBIERTA AUXILIAR
                  </span>
                  <span
                    className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded"
                    style={
                      hasMetalLeg
                        ? { backgroundColor: '#ffedd5', color: '#9a3412' }
                        : { backgroundColor: '#fef3c7', color: '#78350f' }
                    }
                  >
                    {hasMetalLeg
                      ? 'PATA METÁLICA CON PLETINA DE REFUERZO + ÁNGULOS DE SUJECIÓN'
                      : 'SOLO ÁNGULOS DE SUJECIÓN (APOYO EN MADERA / SIN PATA METÁLICA)'}
                  </span>
                </div>
                <h2 className="text-2xl font-bold uppercase tracking-tight text-slate-900">
                  Plano de Herrería — <span className="text-orange-600">{aux.name}</span>
                </h2>
                <p className="text-xs text-slate-600 mt-0.5 uppercase tracking-wider">
                  Corrida: <strong className="text-slate-900">{res.run.name}</strong> • Formato:{' '}
                  <strong className="text-slate-900">{aux.shape === 'l_shape' ? 'En L' : 'Recta'}</strong> • Cubierta Madera:{' '}
                  <strong className="text-slate-900">{slabThickMm} mm (N.P.T. +{topHeightMm} mm)</strong> • Acabado:{' '}
                  <strong className="text-slate-900">Negro Mate Electrostático RAL 9005</strong>
                </p>
              </div>
              <div className="text-right flex gap-2">
                {hasMetalLeg ? (
                  <div className="px-3 py-1.5 rounded border border-slate-300 bg-slate-50">
                    <div className="text-[9px] uppercase font-bold text-slate-500">Pata Metálica</div>
                    <div className="text-xs font-mono font-bold text-slate-900">
                      1 un. ({legSpanMm}×{legTotalHMm} mm)
                    </div>
                  </div>
                ) : (
                  <div className="px-3 py-1.5 rounded border border-amber-300 bg-amber-50">
                    <div className="text-[9px] uppercase font-bold text-amber-800">Apoyo Extremo</div>
                    <div className="text-xs font-bold text-amber-900">
                      {hasWoodLeg ? `Panel Madera ${slabThickMm} mm` : 'Voladizo sin pata'}
                    </div>
                  </div>
                )}
                <div className="px-3 py-1.5 rounded border border-slate-300 bg-slate-50">
                  <div className="text-[9px] uppercase font-bold text-slate-500">Ángulos en L</div>
                  <div className="text-xs font-mono font-bold text-slate-900">
                    {res.brackets.length} unid. (e=4.5 mm)
                  </div>
                </div>
              </div>
            </div>

            {/* Cuerpo Principal */}
            {hasMetalLeg ? (
              <div className="flex-1 grid grid-cols-12 gap-4 min-h-0">
                {/* COLUMNA IZQUIERDA (7/12): PATA MARCO METÁLICO 40x40 + PLETINA SUPERIOR DE REFUERZO */}
                <div className="col-span-7 border border-slate-300 rounded-md p-3 flex flex-col justify-between bg-white min-h-0">
                  <div className="flex justify-between items-center border-b border-slate-200 pb-1.5 mb-2 shrink-0">
                    <span className="text-xs font-bold uppercase tracking-wider text-slate-900">
                      1. Pata Marco Metálico 40×40×2 mm + Pletina Superior de Refuerzo 140×5 mm (1 unid.)
                    </span>
                    <span className="text-[10px] font-mono font-bold text-sky-800 bg-sky-50 border border-sky-200 px-2 py-0.5 rounded">
                      Retranqueo pletina a borde libre: {freeEdgeMarginMm} mm
                    </span>
                  </div>

                  {/* Fila Superior: 1A Elevación Frontal + 1B Corte / Perfil Lateral */}
                  <div className="grid grid-cols-12 gap-2 flex-1 min-h-0">
                    {/* 1A. Elevación Frontal */}
                    <div className="col-span-7 border border-slate-200 rounded bg-slate-50/40 p-1.5 flex flex-col">
                      <svg viewBox="0 0 460 292" className="w-full h-full">
                        <text x="230" y="16" textAnchor="middle" fontSize="11" fontWeight="bold" fill="#0f172a">
                          1A. ELEVACIÓN FRONTAL MARCO + PLETINA
                        </text>

                        {/* Cota ancho total superior */}
                        <line x1={legX0} y1={legYTop - 22} x2={legX0 + legDrawW} y2={legYTop - 22} stroke="#0369a1" strokeWidth="1.1" />
                        <line x1={legX0} y1={legYTop - 4} x2={legX0} y2={legYTop - 27} stroke="#0369a1" strokeWidth="0.8" />
                        <line x1={legX0 + legDrawW} y1={legYTop - 4} x2={legX0 + legDrawW} y2={legYTop - 27} stroke="#0369a1" strokeWidth="0.8" />
                        <line x1={legX0 - 3} y1={legYTop - 19} x2={legX0 + 3} y2={legYTop - 25} stroke="#0369a1" strokeWidth="1.3" />
                        <line x1={legX0 + legDrawW - 3} y1={legYTop - 19} x2={legX0 + legDrawW + 3} y2={legYTop - 25} stroke="#0369a1" strokeWidth="1.3" />
                        <text x={legX0 + legDrawW / 2} y={legYTop - 27} textAnchor="middle" fontSize="10.5" fontWeight="bold" fill="#0369a1">
                          {legSpanMm} mm
                        </text>

                        {/* Pletina superior 5 mm */}
                        <rect
                          x={legX0}
                          y={legYTop}
                          width={legDrawW}
                          height={legPlatePx}
                          fill="#0f172a"
                          stroke="#0f172a"
                          strokeWidth="1.4"
                        />
                        {/* Marco tubular 40x40 */}
                        {/* Pilar Izquierdo */}
                        <rect
                          x={legX0}
                          y={legYTop + legPlatePx}
                          width={legTubePx}
                          height={legDrawH - legPlatePx}
                          fill="#334155"
                          stroke="#0f172a"
                          strokeWidth="1.6"
                        />
                        {/* Pilar Derecho */}
                        <rect
                          x={legX0 + legDrawW - legTubePx}
                          y={legYTop + legPlatePx}
                          width={legTubePx}
                          height={legDrawH - legPlatePx}
                          fill="#334155"
                          stroke="#0f172a"
                          strokeWidth="1.6"
                        />
                        {/* Travesaño Superior */}
                        <rect
                          x={legX0 + legTubePx}
                          y={legYTop + legPlatePx}
                          width={Math.max(10, legDrawW - 2 * legTubePx)}
                          height={legTubePx}
                          fill="#475569"
                          stroke="#0f172a"
                          strokeWidth="1.6"
                        />
                        {/* Travesaño Inferior */}
                        <rect
                          x={legX0 + legTubePx}
                          y={legYBottom - legTubePx}
                          width={Math.max(10, legDrawW - 2 * legTubePx)}
                          height={legTubePx}
                          fill="#475569"
                          stroke="#0f172a"
                          strokeWidth="1.6"
                        />

                        {/* Cota luz interior */}
                        <line
                          x1={legX0 + legTubePx}
                          y1={legYTop + legPlatePx + legTubePx + 24}
                          x2={legX0 + legDrawW - legTubePx}
                          y2={legYTop + legPlatePx + legTubePx + 24}
                          stroke="#64748b"
                          strokeWidth="0.9"
                        />
                        <text
                          x={legX0 + legDrawW / 2}
                          y={legYTop + legPlatePx + legTubePx + 19}
                          textAnchor="middle"
                          fontSize="9"
                          fontWeight="bold"
                          fill="#475569"
                        >
                          Luz int.: {Math.max(0, legSpanMm - 2 * tubeMm)} mm
                        </text>

                        {/* Cota altura total derecha (incluye pletina 5mm) */}
                        <line x1={legX0 + legDrawW + 22} y1={legYTop} x2={legX0 + legDrawW + 22} y2={legYBottom} stroke="#c026d3" strokeWidth="1.1" />
                        <line x1={legX0 + legDrawW + 4} y1={legYTop} x2={legX0 + legDrawW + 27} y2={legYTop} stroke="#c026d3" strokeWidth="0.8" />
                        <line x1={legX0 + legDrawW + 4} y1={legYBottom} x2={legX0 + legDrawW + 27} y2={legYBottom} stroke="#c026d3" strokeWidth="0.8" />
                        <text
                          x={legX0 + legDrawW + 32}
                          y={(legYTop + legYBottom) / 2 + 4}
                          textAnchor="middle"
                          fontSize="10"
                          fontWeight="bold"
                          fill="#c026d3"
                          transform={`rotate(-90, ${legX0 + legDrawW + 32}, ${(legYTop + legYBottom) / 2 + 4})`}
                        >
                          H Total: {legTotalHMm} mm
                        </text>

                        {/* Cota altura marco tubular izquierda */}
                        <line x1={legX0 - 20} y1={legYTop + legPlatePx} x2={legX0 - 20} y2={legYBottom} stroke="#475569" strokeWidth="0.9" />
                        <line x1={legX0 - 25} y1={legYTop + legPlatePx} x2={legX0 - 4} y2={legYTop + legPlatePx} stroke="#475569" strokeWidth="0.7" />
                        <line x1={legX0 - 25} y1={legYBottom} x2={legX0 - 4} y2={legYBottom} stroke="#475569" strokeWidth="0.7" />
                        <text
                          x={legX0 - 29}
                          y={(legYTop + legPlatePx + legYBottom) / 2 + 4}
                          textAnchor="middle"
                          fontSize="9"
                          fontWeight="bold"
                          fill="#475569"
                          transform={`rotate(-90, ${legX0 - 29}, ${(legYTop + legPlatePx + legYBottom) / 2 + 4})`}
                        >
                          Marco: {frameTubularHMm} mm
                        </text>

                        {/* Llamada pletina superior */}
                        <line x1={legX0 - 2} y1={legYTop + legPlatePx / 2} x2={legX0 - 26} y2={legYTop - 10} stroke="#ea580c" strokeWidth="1" />
                        <text x={legX0 - 29} y={legYTop - 10} textAnchor="end" fontSize="8.5" fontWeight="bold" fill="#ea580c">
                          Pletina e=5 mm
                        </text>

                        {/* Línea de piso NPT */}
                        <line x1={legX0 - 38} y1={legYBottom} x2={legX0 + legDrawW + 46} y2={legYBottom} stroke="#0f172a" strokeWidth="1.6" />
                        <text x={legX0 + legDrawW + 44} y={legYBottom + 13} textAnchor="end" fontSize="8.5" fontWeight="bold" fill="#e11d48">
                          N.P.T. ±0.00
                        </text>
                        <text x="230" y="280" textAnchor="middle" fontSize="9" fill="#334155">
                          Perfil cuadrado 40×40×2.0 mm · Soldadura perimetral continua pulida
                        </text>
                      </svg>
                    </div>

                    {/* 1B. Corte / Perfil Lateral — Encuentro Pletina + Cubierta 32mm */}
                    <div className="col-span-5 border border-slate-200 rounded bg-slate-50/40 p-1.5 flex flex-col">
                      <svg viewBox="0 0 340 292" className="w-full h-full">
                        <text x="170" y="16" textAnchor="middle" fontSize="10.5" fontWeight="bold" fill="#0f172a">
                          1B. CORTE LATERAL (PLETINA + CUBIERTA)
                        </text>

                        {/* Cota ancho total pletina 140 mm */}
                        <line x1={secPlateX} y1="30" x2={secPlateX + secPlateW} y2="30" stroke="#0369a1" strokeWidth="1.1" />
                        <line x1={secPlateX} y1="26" x2={secPlateX} y2="60" stroke="#0369a1" strokeWidth="0.7" strokeDasharray="3 2" />
                        <line x1={secPlateX + secPlateW} y1="26" x2={secPlateX + secPlateW} y2="60" stroke="#0369a1" strokeWidth="0.7" strokeDasharray="3 2" />
                        <text x={secPlateX + secPlateW / 2} y="27" textAnchor="middle" fontSize="9.5" fontWeight="bold" fill="#0369a1">
                          Pletina: {plateWidthMm} mm
                        </text>

                        {/* Sub-cotas: innerWing | 40 | outerWing */}
                        <line x1={secPlateX} y1="48" x2={secPlateX + secPlateW} y2="48" stroke="#475569" strokeWidth="0.9" />
                        <line x1={secTubeX} y1="44" x2={secTubeX} y2="60" stroke="#475569" strokeWidth="0.7" strokeDasharray="2 2" />
                        <line x1={secTubeX + secTubeW} y1="44" x2={secTubeX + secTubeW} y2="60" stroke="#475569" strokeWidth="0.7" strokeDasharray="2 2" />
                        {innerWingMm > 0 && (
                          <text x={secPlateX + (innerWingMm * secPxPerMm) / 2} y="45" textAnchor="middle" fontSize="8.5" fontWeight="bold" fill="#334155">
                            {innerWingMm}
                          </text>
                        )}
                        <text x={secTubeX + secTubeW / 2} y="45" textAnchor="middle" fontSize="8.5" fontWeight="bold" fill="#0f172a">
                          40
                        </text>
                        {outerWingMm > 0 && (
                          <text
                            x={secTubeX + secTubeW + (outerWingMm * secPxPerMm) / 2}
                            y="45"
                            textAnchor="middle"
                            fontSize="8.5"
                            fontWeight="bold"
                            fill="#334155"
                          >
                            {outerWingMm}
                          </text>
                        )}

                        {/* Referencia cubierta madera 32 mm (con retranqueo respecto al borde libre) */}
                        <rect
                          x={28}
                          y={secWoodY}
                          width={secFreeEdgeX - 28}
                          height={secWoodH}
                          fill="#fef3c7"
                          fillOpacity="0.7"
                          stroke="#b45309"
                          strokeWidth="1.3"
                          strokeDasharray="6 3"
                        />
                        <text x={secPlateX + secPlateW / 2} y={secWoodY + secWoodH / 2 + 3} textAnchor="middle" fontSize="9.5" fontWeight="bold" fill="#92400e">
                          CUBIERTA MADERA {slabThickMm} mm
                        </text>
                        {/* Cota espesor madera izquierda */}
                        <text x="24" y={secWoodY + secWoodH / 2 + 3} textAnchor="end" fontSize="8" fontWeight="bold" fill="#92400e">
                          {slabThickMm}
                        </text>

                        {/* Cota de retranqueo al borde libre de la cubierta */}
                        <line x1={secPlateX + secPlateW} y1={secWoodY + secWoodH + 22} x2={secFreeEdgeX} y2={secWoodY + secWoodH + 22} stroke="#ea580c" strokeWidth="1" />
                        <line x1={secFreeEdgeX} y1={secWoodY + secWoodH + 2} x2={secFreeEdgeX} y2={secWoodY + secWoodH + 28} stroke="#ea580c" strokeWidth="0.8" />
                        <text
                          x={secFreeEdgeX}
                          y={secWoodY + secWoodH + 38}
                          textAnchor="end"
                          fontSize="8"
                          fontWeight="bold"
                          fill="#ea580c"
                        >
                          Borde libre (+{freeEdgeMarginMm} mm)
                        </text>

                        {/* Pletina superior 140 x 5 mm */}
                        <rect
                          x={secPlateX}
                          y={secPlateY}
                          width={secPlateW}
                          height={secPlateH}
                          fill="#1e293b"
                          stroke="#0f172a"
                          strokeWidth="1.5"
                        />
                        {/* Cordones de soldadura a ambos lados del tubo */}
                        <polygon
                          points={`${secTubeX},${secTubeY} ${secTubeX - 6},${secTubeY} ${secTubeX},${secTubeY + 6}`}
                          fill="#f97316"
                          stroke="#9a3412"
                          strokeWidth="0.8"
                        />
                        <polygon
                          points={`${secTubeX + secTubeW},${secTubeY} ${secTubeX + secTubeW + 6},${secTubeY} ${secTubeX + secTubeW},${secTubeY + 6}`}
                          fill="#f97316"
                          stroke="#9a3412"
                          strokeWidth="0.8"
                        />

                        {/* Perforaciones avellanadas 90° + tornillo cabeza plana a ras (0 mm saliente) */}
                        {holeYMmRows.map((hyMm, idx) => {
                          const hx = secPlateX + hyMm * secPxPerMm;
                          return (
                            <g key={`sec-cs-${idx}`}>
                              {/* Avellanado cónico 90° en la pletina (más ancho abajo, a ras) */}
                              <polygon
                                points={`${hx - 7},${secPlateY + secPlateH} ${hx + 7},${secPlateY + secPlateH} ${hx + 3.5},${secPlateY} ${hx - 3.5},${secPlateY}`}
                                fill="#ffffff"
                                stroke="#0369a1"
                                strokeWidth="1"
                              />
                              {/* Cabeza plana avellanada a ras (no sobresale) */}
                              <polygon
                                points={`${hx - 6.2},${secPlateY + secPlateH} ${hx + 6.2},${secPlateY + secPlateH} ${hx + 2.5},${secPlateY + 4} ${hx - 2.5},${secPlateY + 4}`}
                                fill="#0284c7"
                              />
                              {/* Vástago del tornillo penetrando 20 mm en madera de 32 mm */}
                              <line
                                x1={hx}
                                y1={secPlateY + 4}
                                x2={hx}
                                y2={secWoodY + secWoodH * 0.34}
                                stroke="#0284c7"
                                strokeWidth="1.8"
                                strokeDasharray="3 1.5"
                              />
                            </g>
                          );
                        })}

                        {/* Sección tubo superior 40x40x2 mm */}
                        <rect
                          x={secTubeX}
                          y={secTubeY}
                          width={secTubeW}
                          height={secTubeW}
                          fill="#cbd5e1"
                          stroke="#0f172a"
                          strokeWidth="1.8"
                        />
                        <rect
                          x={secTubeX + 4}
                          y={secTubeY + 4}
                          width={secTubeW - 8}
                          height={secTubeW - 8}
                          fill="#ffffff"
                          stroke="#475569"
                          strokeWidth="1"
                        />
                        {/* Continuación pilar vertical */}
                        <rect
                          x={secTubeX}
                          y={secTubeY + secTubeW}
                          width={secTubeW}
                          height={52}
                          fill="#e2e8f0"
                          stroke="#0f172a"
                          strokeWidth="1.5"
                        />
                        {/* Línea de corte interrumpido */}
                        <path
                          d={`M ${secTubeX - 6} ${secTubeY + secTubeW + 52} Q ${secTubeX + secTubeW * 0.25} ${secTubeY + secTubeW + 46}, ${secTubeX + secTubeW * 0.5} ${secTubeY + secTubeW + 52} T ${secTubeX + secTubeW + 6} ${secTubeY + secTubeW + 52}`}
                          fill="none"
                          stroke="#0f172a"
                          strokeWidth="1.2"
                        />

                        {/* Leyendas técnicas claras */}
                        <text x="170" y="264" textAnchor="middle" fontSize="8.5" fontWeight="bold" fill="#0369a1">
                          Avellanado Ø12×90° · Tornillo 5×25 cabeza plana A RAS
                        </text>
                        <text x="170" y="278" textAnchor="middle" fontSize="8" fill="#475569">
                          Lado izq.: Interior mueble · Lado der.: Borde libre mesa (retranqueo {setbackMm} mm)
                        </text>
                      </svg>
                    </div>
                  </div>

                  {/* Fila Inferior: 1C Vista Inferior de Pletina Superior (Trazado de Perforaciones Avellanadas) */}
                  <div className="border border-slate-200 rounded bg-slate-50/40 p-1.5 mt-2 h-[205px] shrink-0">
                    <svg viewBox="0 0 820 190" className="w-full h-full">
                      <text x="410" y="15" textAnchor="middle" fontSize="11" fontWeight="bold" fill="#0f172a">
                        1C. VISTA INFERIOR PLETINA DE REFUERZO ({legSpanMm} × {plateWidthMm} × {plateThickMm} mm) — PERFORACIONES AVELLANADAS
                      </text>

                      {/* Cota largo total superior */}
                      <line x1="78" y1="31" x2="742" y2="31" stroke="#0369a1" strokeWidth="1" />
                      <line x1="78" y1="27" x2="78" y2="42" stroke="#0369a1" strokeWidth="0.8" />
                      <line x1="742" y1="27" x2="742" y2="42" stroke="#0369a1" strokeWidth="0.8" />
                      <text x="410" y="28" textAnchor="middle" fontSize="9.5" fontWeight="bold" fill="#0369a1">
                        Largo Pletina: {legSpanMm} mm
                      </text>

                      {/* Rectángulo pletina */}
                      <rect x="78" y="42" width="664" height="88" fill="#e2e8f0" stroke="#0f172a" strokeWidth="2" />

                      {/* Proyección oculta del tubo 40x40 soldado por detrás */}
                      {(() => {
                        const tY = 42 + (innerWingMm / plateWidthMm) * 88;
                        const tH = (tubeMm / plateWidthMm) * 88;
                        return (
                          <g>
                            <rect
                              x="78"
                              y={tY}
                              width="664"
                              height={tH}
                              fill="#cbd5e1"
                              fillOpacity="0.65"
                              stroke="#475569"
                              strokeWidth="1.1"
                              strokeDasharray="6 3"
                            />
                            <text x="410" y={tY + tH / 2 + 3} textAnchor="middle" fontSize="8.5" fontWeight="bold" fill="#334155">
                              PROYECCIÓN TRAVESAÑO TUBULAR 40×40×2 mm (SOLDADURA CONTINUA AMBOS LADOS)
                            </text>
                          </g>
                        );
                      })()}

                      {/* Doble hilera de perforaciones avellanadas */}
                      {holeYMmRows.map((hyMm, rIdx) => {
                        const cy = 42 + (hyMm / plateWidthMm) * 88;
                        return holeXMmList.map((hxMm, cIdx) => {
                          const cx = 78 + (hxMm / Math.max(1, legSpanMm)) * 664;
                          return (
                            <g key={`pl-hole-${rIdx}-${cIdx}`}>
                              <circle cx={cx} cy={cy} r="6.5" fill="#ffffff" stroke="#0369a1" strokeWidth="1.3" />
                              <circle cx={cx} cy={cy} r="3" fill="#0f172a" />
                              <line x1={cx - 9} y1={cy} x2={cx + 9} y2={cy} stroke="#64748b" strokeWidth="0.6" />
                              <line x1={cx} y1={cy - 9} x2={cx} y2={cy + 9} stroke="#64748b" strokeWidth="0.6" />
                            </g>
                          );
                        });
                      })}

                      {/* Cotas inferiores de paso entre perforaciones */}
                      {holeXMmList.length >= 2 && (() => {
                        const firstX = 78 + (holeXMmList[0] / Math.max(1, legSpanMm)) * 664;
                        const secondX = 78 + (holeXMmList[1] / Math.max(1, legSpanMm)) * 664;
                        const lastX = 78 + (holeXMmList[holeXMmList.length - 1] / Math.max(1, legSpanMm)) * 664;
                        return (
                          <g>
                            <line x1="78" y1="148" x2="742" y2="148" stroke="#475569" strokeWidth="0.9" />
                            <line x1="78" y1="133" x2="78" y2="153" stroke="#475569" strokeWidth="0.7" />
                            <line x1={firstX} y1="133" x2={firstX} y2="153" stroke="#475569" strokeWidth="0.7" />
                            <line x1={secondX} y1="133" x2={secondX} y2="153" stroke="#475569" strokeWidth="0.7" />
                            <line x1={lastX} y1="133" x2={lastX} y2="153" stroke="#475569" strokeWidth="0.7" />
                            <line x1="742" y1="133" x2="742" y2="153" stroke="#475569" strokeWidth="0.7" />
                            <text x={(78 + firstX) / 2} y="161" textAnchor="middle" fontSize="8.5" fontWeight="bold" fill="#334155">
                              {holeEndInsetMm}
                            </text>
                            <text x={(firstX + secondX) / 2} y="161" textAnchor="middle" fontSize="8.5" fontWeight="bold" fill="#0369a1">
                              Paso: {holePitchMm} mm (×{holesPerRow - 1})
                            </text>
                            <text x={(lastX + 742) / 2} y="161" textAnchor="middle" fontSize="8.5" fontWeight="bold" fill="#334155">
                              {holeEndInsetMm}
                            </text>
                          </g>
                        );
                      })()}

                      {/* Cota ancho derecho 140 mm */}
                      <line x1="758" y1="42" x2="758" y2="130" stroke="#0369a1" strokeWidth="1" />
                      <line x1="746" y1="42" x2="763" y2="42" stroke="#0369a1" strokeWidth="0.8" />
                      <line x1="746" y1="130" x2="763" y2="130" stroke="#0369a1" strokeWidth="0.8" />
                      <text x="770" y="90" fontSize="9.5" fontWeight="bold" fill="#0369a1">
                        {plateWidthMm} mm
                      </text>
                      {/* Referencia borde interior / exterior izquierda */}
                      <text x="72" y="54" textAnchor="end" fontSize="7.5" fontWeight="bold" fill="#475569">
                        Lado Mueble
                      </text>
                      <text x="72" y="124" textAnchor="end" fontSize="7.5" fontWeight="bold" fill="#ea580c">
                        Borde Libre
                      </text>

                      <text x="410" y="182" textAnchor="middle" fontSize="9" fontWeight="bold" fill="#0f172a">
                        {totalPlateHoles}× PERF. PASANTE Ø6.5 mm + AVELLANADO Ø12 mm × 90° (CARA INFERIOR) · DISTANCIA A BORDE ≥ 25 mm
                      </text>
                    </svg>
                  </div>
                </div>

                {/* COLUMNA DERECHA (5/12): ÁNGULOS METÁLICOS DE SUJECIÓN + CUADRO DE HERRERÍA */}
                <div className="col-span-5 flex flex-col gap-3 min-h-0">
                  {/* Bloque 2: Vistas ortogonales Ángulos en L */}
                  <div className="border border-slate-300 rounded-md p-3 flex flex-col bg-white flex-1 min-h-0">
                    <div className="flex justify-between items-center border-b border-slate-200 pb-1.5 mb-1.5 shrink-0">
                      <span className="text-xs font-bold uppercase tracking-wider text-slate-900">
                        2. Ángulos de Sujeción en L ({res.brackets.length} unid.)
                      </span>
                      <span className="text-[10px] font-mono text-slate-600">
                        Acero plegado e=4.5 mm
                      </span>
                    </div>
                    <div className="flex-1 min-h-0">
                      {res.brackets.length > 0 ? (
                        renderBracketOrthogonalSvg(true)
                      ) : (
                        <div className="h-full flex items-center justify-center text-xs text-slate-500">
                          Ángulos metálicos desactivados en configuración.
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Bloque 3: Tabla Resumen de Fabricación Metálica */}
                  <div className="border border-slate-300 rounded-md p-3 bg-slate-50/70 shrink-0">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-900 border-b border-slate-300 pb-1 mb-2">
                      3. Cuadro de Cortes, Piezas y Fijaciones (Herrería)
                    </div>
                    <table className="w-full text-[10px] border-collapse">
                      <thead>
                        <tr className="bg-slate-200/80 text-slate-800 uppercase text-[9px]">
                          <th className="p-1.5 text-left border border-slate-300">Cód.</th>
                          <th className="p-1.5 text-left border border-slate-300">Elemento Metálico</th>
                          <th className="p-1.5 text-center border border-slate-300">Cant.</th>
                          <th className="p-1.5 text-left border border-slate-300">Medidas / Material</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr className="bg-white">
                          <td className="p-1.5 font-mono font-bold border border-slate-300">EM-P1</td>
                          <td className="p-1.5 font-semibold text-slate-900 border border-slate-300">Marco Pata Tubular</td>
                          <td className="p-1.5 text-center font-mono font-bold border border-slate-300">1</td>
                          <td className="p-1.5 text-slate-700 border border-slate-300">
                            {legSpanMm}×{frameTubularHMm} mm · Perfil 40×40×2 mm
                          </td>
                        </tr>
                        <tr className="bg-white">
                          <td className="p-1.5 font-mono font-bold border border-slate-300">EM-P2</td>
                          <td className="p-1.5 font-semibold text-slate-900 border border-slate-300">Pletina Refuerzo Sup.</td>
                          <td className="p-1.5 text-center font-mono font-bold border border-slate-300">1</td>
                          <td className="p-1.5 text-slate-700 border border-slate-300">
                            {legSpanMm}×{plateWidthMm}×{plateThickMm} mm · {totalPlateHoles}× avell. Ø12×90°
                          </td>
                        </tr>
                        {bracketGroups.map((bg, bgIdx) => (
                          <tr key={bg.key} className="bg-white">
                            <td className="p-1.5 font-mono font-bold border border-slate-300">EM-A{bgIdx + 1}</td>
                            <td className="p-1.5 font-semibold text-slate-900 border border-slate-300">
                              Ángulo L ({bg.faceLabel})
                            </td>
                            <td className="p-1.5 text-center font-mono font-bold border border-slate-300">{bg.qty}</td>
                            <td className="p-1.5 text-slate-700 border border-slate-300">
                              {bg.widthMm}×{bg.hLegMm}×{bg.vLegMm} mm · Plancha 4.5 mm
                            </td>
                          </tr>
                        ))}
                        <tr className="bg-orange-50/70">
                          <td className="p-1.5 font-mono font-bold border border-slate-300">FIJ</td>
                          <td className="p-1.5 font-semibold text-slate-900 border border-slate-300">Tornillos Cabeza Plana</td>
                          <td className="p-1.5 text-center font-mono font-bold border border-slate-300">
                            {totalPlateHoles + res.screwsCount}
                          </td>
                          <td className="p-1.5 text-slate-700 border border-slate-300">
                            {totalPlateHoles}× 5×25 mm (pletina) + {res.screwsCount}× 4×25/30 mm (ángulos)
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            ) : (
              /* CASO SIN PATA METÁLICA (PATA MADERA O VOLADIZO): LÁMINA EXCLUSIVA DE ÁNGULOS DE SUJECIÓN */
              <div className="flex-1 grid grid-cols-12 gap-4 min-h-0">
                {/* COLUMNA IZQUIERDA (7/12): PLANOS AMPLIADOS DE LOS ÁNGULOS EN L */}
                <div className="col-span-7 border border-slate-300 rounded-md p-3 flex flex-col bg-white min-h-0">
                  <div className="flex justify-between items-center border-b border-slate-200 pb-1.5 mb-2 shrink-0">
                    <span className="text-xs font-bold uppercase tracking-wider text-slate-900">
                      1. Plano de Fabricación — Ángulos Metálicos de Sujeción en L ({res.brackets.length} unid.)
                    </span>
                    <span className="text-[10px] font-mono font-bold text-slate-700 bg-slate-100 border border-slate-300 px-2 py-0.5 rounded">
                      Plancha Acero A36 · e = 4.5 mm
                    </span>
                  </div>
                  <div className="flex-1 min-h-0">{renderBracketOrthogonalSvg(false)}</div>
                </div>

                {/* COLUMNA DERECHA (5/12): ESQUEMA DE UBICACIÓN EN PLANTA + TABLA SOLO ÁNGULOS */}
                <div className="col-span-5 flex flex-col gap-3 min-h-0">
                  {/* Esquema en Planta de Distribución de Ángulos */}
                  <div className="border border-slate-300 rounded-md p-3 bg-white flex flex-col flex-1 min-h-0">
                    <div className="flex justify-between items-center border-b border-slate-200 pb-1.5 mb-2 shrink-0">
                      <span className="text-xs font-bold uppercase tracking-wider text-slate-900">
                        2. Esquema de Ubicación de Ángulos (Planta)
                      </span>
                      <span className="text-[10px] font-mono text-amber-800 font-bold">
                        Retranqueo bordes ≥ 50 mm
                      </span>
                    </div>
                    <div className="flex-1 min-h-0">
                      <svg viewBox="0 0 540 275" className="w-full h-full">
                        {/* Mueble base / isla de referencia */}
                        <rect
                          x={aux.shape === 'l_shape' ? 50 : 65}
                          y={aux.shape === 'l_shape' ? 115 : 68}
                          width={aux.shape === 'l_shape' ? 190 : 145}
                          height={aux.shape === 'l_shape' ? 115 : 140}
                          fill="#f1f5f9"
                          stroke="#64748b"
                          strokeWidth="1.5"
                          strokeDasharray="6 3"
                        />
                        <text
                          x={aux.shape === 'l_shape' ? 145 : 137}
                          y={aux.shape === 'l_shape' ? 176 : 142}
                          textAnchor="middle"
                          fontSize="10.5"
                          fontWeight="bold"
                          fill="#475569"
                        >
                          MUEBLE {res.run.name}
                        </text>

                        {/* Ala trasera (si modo en L) */}
                        {aux.shape === 'l_shape' && (
                          <rect
                            x={50}
                            y={55}
                            width={190}
                            height={60}
                            fill="#fef3c7"
                            fillOpacity="0.7"
                            stroke="#b45309"
                            strokeWidth="1.5"
                          />
                        )}

                        {/* Mesa principal proyectada */}
                        <rect
                          x={aux.shape === 'l_shape' ? 240 : 210}
                          y={aux.shape === 'l_shape' ? 55 : 68}
                          width={245}
                          height={140}
                          fill="#fef3c7"
                          fillOpacity="0.75"
                          stroke="#b45309"
                          strokeWidth="1.8"
                        />
                        <text
                          x={aux.shape === 'l_shape' ? 362 : 332}
                          y={aux.shape === 'l_shape' ? 128 : 140}
                          textAnchor="middle"
                          fontSize="10"
                          fontWeight="bold"
                          fill="#92400e"
                        >
                          CUBIERTA AUXILIAR {slabThickMm} mm
                        </text>

                        {/* Pata de madera en el extremo (referencia: no metálica) */}
                        {hasWoodLeg && (
                          <g>
                            <rect
                              x={aux.shape === 'l_shape' ? 446 : 416}
                              y={aux.shape === 'l_shape' ? 63 : 76}
                              width={12}
                              height={124}
                              fill="#d97706"
                              fillOpacity="0.45"
                              stroke="#92400e"
                              strokeWidth="1.2"
                              strokeDasharray="4 2"
                            />
                            <text
                              x={aux.shape === 'l_shape' ? 452 : 422}
                              y={aux.shape === 'l_shape' ? 214 : 226}
                              textAnchor="middle"
                              fontSize="8.5"
                              fontWeight="bold"
                              fill="#92400e"
                            >
                              Pata Madera {slabThickMm} mm (No metálica)
                            </text>
                          </g>
                        )}

                        {/* Ángulos en ala trasera (si modo L) */}
                        {aux.shape === 'l_shape' &&
                          (() => {
                            const wingBrks = res.brackets.filter((b) => b.id.includes('-wing-') || b.id.includes('-back-'));
                            const cnt = Math.max(1, wingBrks.length);
                            return Array.from({ length: cnt }).map((_, i) => {
                              const bx = 74 + (cnt === 1 ? 71 : (i / (cnt - 1)) * 116);
                              return (
                                <rect
                                  key={`sch-w-${i}`}
                                  x={bx}
                                  y={80}
                                  width={26}
                                  height={35}
                                  fill="#1e293b"
                                  stroke="#0f172a"
                                  strokeWidth="1.4"
                                />
                              );
                            });
                          })()}

                        {/* Ángulos en costado de mesa principal */}
                        {(() => {
                          const sideBrks = res.brackets.filter((b) => !b.id.includes('-wing-') && !b.id.includes('-back-'));
                          const cnt = Math.max(1, sideBrks.length);
                          const startY = aux.shape === 'l_shape' ? 128 : 88;
                          const availH = aux.shape === 'l_shape' ? 54 : 100;
                          const baseX = aux.shape === 'l_shape' ? 240 : 210;
                          return Array.from({ length: cnt }).map((_, i) => {
                            const by = startY + (cnt === 1 ? availH / 2 - 12 : (i / (cnt - 1)) * (availH - 24));
                            return (
                              <rect
                                key={`sch-s-${i}`}
                                x={baseX}
                                y={by}
                                width={38}
                                height={24}
                                fill="#1e293b"
                                stroke="#0f172a"
                                strokeWidth="1.4"
                              />
                            );
                          });
                        })()}

                        {/* Leyenda inferior */}
                        <rect x={50} y={248} width={14} height={10} fill="#1e293b" />
                        <text x={70} y={257} fontSize="9.5" fontWeight="bold" fill="#0f172a">
                          Ángulo Metálico en L ({res.brackets.length} unid. instaladas bajo cubierta)
                        </text>
                      </svg>
                    </div>
                  </div>

                  {/* Cuadro de Fabricación Solo Ángulos */}
                  <div className="border border-slate-300 rounded-md p-3 bg-slate-50/70 shrink-0">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-900 border-b border-slate-300 pb-1 mb-2">
                      3. Cuadro de Fabricación Metálica (Solo Ángulos)
                    </div>
                    <table className="w-full text-[10px] border-collapse mb-2">
                      <thead>
                        <tr className="bg-slate-200/80 text-slate-800 uppercase text-[9px]">
                          <th className="p-1.5 text-left border border-slate-300">Cód.</th>
                          <th className="p-1.5 text-left border border-slate-300">Ubicación / Pieza</th>
                          <th className="p-1.5 text-center border border-slate-300">Cant.</th>
                          <th className="p-1.5 text-left border border-slate-300">Dimensiones (An×AlaH×AlaV)</th>
                        </tr>
                      </thead>
                      <tbody>
                        {bracketGroups.map((bg, bgIdx) => (
                          <tr key={bg.key} className="bg-white">
                            <td className="p-1.5 font-mono font-bold border border-slate-300">EM-A{bgIdx + 1}</td>
                            <td className="p-1.5 font-semibold text-slate-900 border border-slate-300">
                              Ángulo L · {bg.faceLabel}
                            </td>
                            <td className="p-1.5 text-center font-mono font-bold border border-slate-300">{bg.qty}</td>
                            <td className="p-1.5 text-slate-700 border border-slate-300">
                              {bg.widthMm} × {bg.hLegMm} × {bg.vLegMm} mm (e=4.5 mm)
                            </td>
                          </tr>
                        ))}
                        <tr className="bg-orange-50/70">
                          <td className="p-1.5 font-mono font-bold border border-slate-300">FIJ</td>
                          <td className="p-1.5 font-semibold text-slate-900 border border-slate-300">
                            Tornillos Cabeza Plana Avellanada
                          </td>
                          <td className="p-1.5 text-center font-mono font-bold border border-slate-300">
                            {res.screwsCount}
                          </td>
                          <td className="p-1.5 text-slate-700 border border-slate-300">
                            4×25 mm (cubierta 32mm) / 4×30 mm (mueble) · a ras
                          </td>
                        </tr>
                      </tbody>
                    </table>
                    <div className="text-[9.5px] text-amber-900 bg-amber-50 border border-amber-200 rounded px-2.5 py-1.5">
                      <strong>Nota:</strong>{' '}
                      {hasWoodLeg
                        ? `El apoyo del extremo libre corresponde a panel de madera (${slabThickMm} mm), incluido en el despiece de madera. Esta lámina contempla exclusivamente los ángulos metálicos de sujeción.`
                        : 'Configuración en voladizo sin pata metálica. Esta lámina contempla exclusivamente los ángulos metálicos de sujeción.'}
                    </div>
                  </div>
                </div>
              </div>
            )}

            <BlueprintTitleBlock
              pageNum={pageNum}
              title={
                hasMetalLeg
                  ? `ESTRUCTURAS METÁLICAS CUBIERTA AUXILIAR: ${aux.name.toUpperCase()}`
                  : `ÁNGULOS DE SUJECIÓN CUBIERTA AUXILIAR: ${aux.name.toUpperCase()}`
              }
              identTag={`EM-${String(emIdx + 1).padStart(2, '0')}`}
              customContent={
                hasMetalLeg
                  ? `PATA MARCO 40×40 + PLETINA REFUERZO 140×5 mm + ${res.brackets.length} ÁNGULOS EN L`
                  : `SOLO ÁNGULOS METÁLICOS DE SUJECIÓN (${res.brackets.length} UNID. · APOYO EN MADERA)`
              }
              sheetType="metal_structure"
            />
          </div>
        );
      })}
      
      {/* 4. LISTADO CONSOLIDADO DE MATERIALES E INSUMOS (BOM) PAGINADO */}
      {(() => {
        const bomChunks: typeof hardwareList[] = [];
        for (let i = 0; i < hardwareList.length; i += BOM_ITEMS_PER_PAGE) {
          bomChunks.push(hardwareList.slice(i, i + BOM_ITEMS_PER_PAGE));
        }
        if (bomChunks.length === 0) {
          bomChunks.push([]);
        }

        const baseBomPageNum = 1 + extraArchPages + mepPagesCount + printPages.length + boardResults.length + stonePagesCount + auxMetalPagesCount;

        return bomChunks.map((chunk, bomIdx) => {
          const currentPageNum = baseBomPageNum + bomIdx + 1;
          const isMultiPage = bomChunks.length > 1;
          const bomTag = isMultiPage ? `BOM-${String(bomIdx + 1).padStart(2, '0')}` : 'BOM-01';

          return (
            <div key={`bom-page-${bomIdx}`} className="blueprint-page border border-black/10 flex flex-col justify-between p-8 bg-white relative">
              <div className="flex justify-between items-end border-b-2 border-slate-900 pb-3 mb-3 shrink-0">
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <span
                      className="text-[10px] uppercase font-bold tracking-widest px-2 py-0.5 rounded"
                      style={{ backgroundColor: '#ffedd5', color: '#9a3412' }}
                    >
                      CÓMPUTO MÉTRICO & HERRAJES {isMultiPage ? `(PARTE ${bomIdx + 1} DE ${bomChunks.length})` : ''}
                    </span>
                  </div>
                  <h2 className="text-2xl font-bold uppercase tracking-tight text-slate-900">
                    Listado Consolidado de Materiales e Insumos <span className="text-orange-500">(BOM)</span>
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5 uppercase tracking-wider">
                    Sistema: {state.assemblyType === 'minifix' ? 'Minifix + Tarugo 8x30' : 'Soberbio / Spax 5x50'} • Correderas: {state.drawerHardware} • Tableros Formato Estándar
                  </p>
                </div>
                {isMultiPage && (
                  <div className="text-right">
                    <span className="text-xs font-mono font-bold text-slate-600 bg-slate-100 px-3 py-1 rounded border border-slate-200">
                      Ítems {bomIdx * BOM_ITEMS_PER_PAGE + 1} - {Math.min((bomIdx + 1) * BOM_ITEMS_PER_PAGE, hardwareList.length)} de {hardwareList.length}
                    </span>
                  </div>
                )}
              </div>

              <div className="flex-1 overflow-hidden mb-28">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-100 text-slate-700 uppercase tracking-wider text-[10px]">
                      <th className="p-2 border-b-2 border-slate-300 w-[12%]">Categoría</th>
                      <th className="p-2 border-b-2 border-slate-300 w-[30%]">Ítem / Componente</th>
                      <th className="p-2 border-b-2 border-slate-300 text-center w-[10%]">Cantidad</th>
                      <th className="p-2 border-b-2 border-slate-300 text-center w-[10%]">Unidad</th>
                      <th className="p-2 border-b-2 border-slate-300 w-[38%]">Detalles de Aplicación</th>
                    </tr>
                  </thead>
                  <tbody>
                    {chunk.map((hw, idx) => {
                      const catStyles: Record<string, { backgroundColor: string; color: string }> = {
                        Tableros: { backgroundColor: '#fef3c7', color: '#78350f' },
                        Insumos: { backgroundColor: '#e0f2fe', color: '#0c4a6e' },
                        Quincallería: { backgroundColor: '#dbeafe', color: '#1e3a8a' },
                        Zócalos: { backgroundColor: '#d1fae5', color: '#064e3b' },
                        Equipamiento: { backgroundColor: '#f3e8ff', color: '#581c87' },
                        Decoración: { backgroundColor: '#fce7f3', color: '#831843' },
                      };
                      const badgeStyle = catStyles[hw.Categoria] || { backgroundColor: '#f1f5f9', color: '#1e293b' };

                      return (
                        <tr key={idx} className="border-b border-slate-200 even:bg-slate-50/50">
                          <td className="p-2">
                            <span
                              className="px-2 py-0.5 text-[9px] uppercase font-bold rounded inline-block"
                              style={badgeStyle}
                            >
                              {hw.Categoria || 'General'}
                            </span>
                          </td>
                          <td className="p-2 font-medium text-slate-800">{hw.Item}</td>
                          <td className="p-2 text-center font-mono font-bold text-slate-900">{hw.Cantidad}</td>
                          <td className="p-2 text-center text-slate-500">{hw.Unidad}</td>
                          <td className="p-2 text-slate-600 text-[11px] leading-snug">{hw.Detalles || ''}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              
              <BlueprintTitleBlock 
                pageNum={currentPageNum} 
                title={`LISTADO CONSOLIDADO DE MATERIALES E INSUMOS (BOM)${isMultiPage ? ` [${bomIdx + 1}/${bomChunks.length}]` : ''}`} 
                identTag={bomTag}
                customContent={`CÓMPUTO MÉTRICO, HERRAJES Y FIJACIONES${isMultiPage ? ` (HOJA ${bomIdx + 1} DE ${bomChunks.length})` : ''}`}
                sheetType="bom"
              />
            </div>
          );
        });
      })()}
      </div>

      {/* Modal de PDF Listo para Descargar */}
      {generatedPdfUrl && (
        <div className="fixed inset-0 z-[300] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-8 max-w-md w-full shadow-2xl text-center space-y-6 border border-slate-100 animate-in fade-in zoom-in duration-200">
            <div className="w-16 h-16 bg-green-100 text-green-600 rounded-2xl mx-auto flex items-center justify-center">
              <CheckCircle2 size={36} />
            </div>
            <div>
              <h3 className="text-xl font-bold text-slate-900">¡Planos A3 Generados con Éxito!</h3>
              <p className="text-slate-600 text-sm mt-2">Su documento PDF de fabricación está listo para descargar.</p>
            </div>
            <div className="space-y-3">
              <a
                href={generatedPdfUrl}
                download="planos_fabricacion_cocina_A3.pdf"
                className="w-full bg-orange-600 hover:bg-orange-700 text-white font-bold py-3.5 px-6 rounded-2xl shadow-lg flex items-center justify-center gap-2.5 transition-all cursor-pointer text-base"
              >
                <Download size={20} />
                <span>Descargar Archivo PDF</span>
              </a>
              <button
                onClick={() => setGeneratedPdfUrl(null)}
                className="w-full bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold py-3 px-6 rounded-2xl transition-all cursor-pointer text-sm"
              >
                Cerrar ventana
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Cotización Dual B2B & Retail integrado */}
      <KitchenB2BQuoteModal
        isOpen={isB2BQuoteOpen}
        onClose={() => setIsB2BQuoteOpen(false)}
      />

      {/* Modal Exportación 3D & OpenBIM (.OBJ, .IFC, .DXF 3D, .ZIP) */}
      <ExportBimModal
        isOpen={isBimModalOpen}
        onClose={() => setIsBimModalOpen(false)}
        isLight={false}
      />

    </div>
  );
}
