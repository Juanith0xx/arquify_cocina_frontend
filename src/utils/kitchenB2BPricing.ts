import { useStore } from '../store';
import { useKitchenStore, CabinetType } from '../store/kitchenStore';
import { useAdminStore, ManufacturingRateConfig, SupplyItem, getEffectiveSupplyPrice } from '../store/adminStore';
import { generateKitchenPartsList, generateKitchenHardwareList } from './kitchenManufacturing';
import { generateCountertopPieces } from './countertopNesting';
import { optimizeNesting, NestingPart } from './nesting';
import {
  getAvailableRunsForAuxCountertop,
  resolveAuxiliaryCountertopGeometry,
} from './auxiliaryCountertopGeometry';
import { IGNIS_TERRA_LENGA_SPECS } from '../types/auxiliaryCountertop';
import { CABINET_ACCESSORY_CATALOG } from '../types/accessories';
import {
  DEFAULT_QUOTE_SERVICE_CONFIG,
  PURCHASE_SERVICE_MODE_META,
  PurchaseServiceMode,
  QuoteServiceConfig,
} from '../types/purchaseQuote';

export interface B2BQuoteItem {
  category: 'tableros' | 'tapacantos' | 'herrajes' | 'manufactura' | 'cubierta' | 'armado' | 'decoracion' | 'instalacion' | 'visita';
  name: string;
  detail: string;
  qty: number;
  unit: string;
  unitCostClp: number;
  totalCostClp: number;
}

export interface ClientQuoteItem {
  id: string;
  category: string;
  title: string;
  description: string;
  totalClp: number;
}

export interface DualQuoteCalculation {
  // Metadatos y métricas de producción
  netPanelsAreaM2: number;
  partsCount: number;
  cabinetsCount: number;
  boardCountEstimated: number;
  edgeBandingTotalMeters: number;

  // Parámetros de manufactura
  manufacturingRatePerM2: number;
  enablePreAssembly: boolean;
  preAssemblyRatePerCabinet: number;
  serviceMode: PurchaseServiceMode;
  serviceModeLabel: string;
  subtotalInstallationClp: number;
  subtotalAccessSurchargeClp: number;
  subtotalSiteMeasurementClp: number;
  providerPayoutNetoClp: number;
  freeUserMarkupPercent: number;
  proUserMarkupPercent: number;
  freeUserTotalNetoClp: number;
  freeUserTotalBrutoClp: number;
  proUserTotalNetoClp: number;
  proUserTotalBrutoClp: number;

  // Desglose de Costos B2B (Costo directo para el Arquitecto / Diseñador)
  b2bItems: B2BQuoteItem[];
  subtotalMaterialsClp: number;
  subtotalHardwareClp: number;
  subtotalEdgeBandingClp: number;
  subtotalManufacturingClp: number; // m² netos * tarifa
  subtotalPreAssemblyClp: number;
  subtotalCountertopClp: number;
  
  totalB2BNetoClp: number;
  ivaB2BClp: number;
  totalB2BBrutoClp: number;

  // Desglose de Venta al Cliente Final (PVP)
  designerMarginPercent: number;
  designerAdditionalFeeClp: number;
  clientItems: ClientQuoteItem[];
  totalPvpNetoClp: number;
  ivaPvpClp: number;
  totalPvpBrutoClp: number;
  designerProfitClp: number;
}

export function calculateKitchenDualQuote(
  customMarginPercent?: number,
  customAdditionalFee?: number,
  overrideCabinets?: any[],
  customCountertopMarginPercent?: number,
  serviceConfigOverride?: Partial<QuoteServiceConfig>
): DualQuoteCalculation {
  const kState = useKitchenStore.getState();
  const state = useStore.getState();
  const adminState = useAdminStore.getState();

  const cabinets = (overrideCabinets && overrideCabinets.length > 0) ? overrideCabinets : kState.cabinets;
  const rates = adminState.manufacturingRates;
  const supplies = adminState.supplies || [];

  const designerMarginPercent = customMarginPercent !== undefined 
    ? customMarginPercent 
    : (rates.defaultDesignerMarginPercent || 35);
  const designerAdditionalFeeClp = customAdditionalFee || 0;
  const countertopMarginPercent = customCountertopMarginPercent !== undefined
    ? customCountertopMarginPercent
    : designerMarginPercent;

  // 1. Generar despiece de producción
  const parts = generateKitchenPartsList(cabinets);
  const hardwareList = generateKitchenHardwareList(cabinets);

  // 2. M² NETOS DE PANELES MANUFACTURADOS (SIN MERMAS)
  let netPanelsAreaM2 = 0;
  let totalPartsCount = 0;
  let thinEdgeMm = 0;
  let thickEdgeMm = 0;

  parts.forEach((p) => {
    const areaPieceM2 = (p.length * p.width * p.qty) / 1000000;
    netPanelsAreaM2 += areaPieceM2;
    totalPartsCount += p.qty;

    const edgeMm = 
      (p.edgeL1 ? p.length : 0) +
      (p.edgeL2 ? p.length : 0) +
      (p.edgeW1 ? p.width : 0) +
      (p.edgeW2 ? p.width : 0);
    const totalEdgeMm = edgeMm * p.qty;
    const isFront = p.name.toLowerCase().includes('puerta') || 
                    p.name.toLowerCase().includes('frente') ||
                    p.name.toLowerCase().includes('tirador');
    if (isFront) {
      thickEdgeMm += totalEdgeMm;
    } else {
      thinEdgeMm += totalEdgeMm;
    }
  });

  // Redondeo a 2 decimales (solo tableros de melamina/HPL de gabinetes)
  const melamineNetPanelsAreaM2 = Math.round(netPanelsAreaM2 * 100) / 100;

  // 2.5 CUBIERTAS / MESAS AUXILIARES DE MADERA (NESTING REAL EN PANELES 2400 × 1000 × 32 mm)
  const auxWoodB2BItems: B2BQuoteItem[] = [];
  let auxWoodTotalCostClp = 0;
  let auxWoodTotalAreaM2 = 0;
  let auxWoodPartsCount = 0;
  const auxWoodSummaryParts: string[] = [];

  const auxCountertops = kState.auxiliaryCountertops || [];
  if (auxCountertops.length > 0) {
    try {
      const auxRuns = getAvailableRunsForAuxCountertop(
        cabinets,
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

      interface AuxWoodGroup {
        key: string;
        materialLabel: string;
        unitPanelPrice: number;
        panelW: number;
        panelH: number;
        thicknessMm: number;
        areaM2: number;
        countertopsCount: number;
        parts: NestingPart[];
      }

      const auxGroups: Record<string, AuxWoodGroup> = {};

      auxCountertops.forEach((aux, aIdx) => {
        const res = resolveAuxiliaryCountertopGeometry(
          aux,
          auxRuns,
          kState.islandBackConfig,
          kState.countertopConfig,
          stoneThickCm
        );
        if (!res || res.woodPiecesMm.length === 0) return;

        const texMatch = (adminState.textures || []).find((t) => t.id === aux.materialTextureId);
        const sheetLenMm = texMatch?.sheetHeightM
          ? Math.round(texMatch.sheetHeightM * 1000)
          : IGNIS_TERRA_LENGA_SPECS.panelLengthMm;
        const sheetWidMm = texMatch?.sheetWidthM
          ? Math.round(texMatch.sheetWidthM * 1000)
          : IGNIS_TERRA_LENGA_SPECS.panelWidthMm;
        const panelW = Math.max(sheetLenMm, sheetWidMm);
        const panelH = Math.min(sheetLenMm, sheetWidMm);
        const panelThickMm = aux.thicknessMm || texMatch?.thicknessMm || IGNIS_TERRA_LENGA_SPECS.thicknessMm;
        const materialLabel = texMatch
          ? `${texMatch.name} (${texMatch.brand || texMatch.providerName || IGNIS_TERRA_LENGA_SPECS.providerName})`
          : `${IGNIS_TERRA_LENGA_SPECS.name} (${IGNIS_TERRA_LENGA_SPECS.providerName})`;
        const supMatch = texMatch
          ? supplies.find((s) => s.id === `sup-${texMatch.id}` || s.code === texMatch.code)
          : undefined;
        const unitPanelPrice = supMatch
          ? getEffectiveSupplyPrice(supMatch)
          : texMatch?.priceSheetClp || IGNIS_TERRA_LENGA_SPECS.priceSheetClp;

        const groupKey = `${aux.materialTextureId || IGNIS_TERRA_LENGA_SPECS.textureId}_${panelThickMm}MM`;
        if (!auxGroups[groupKey]) {
          auxGroups[groupKey] = {
            key: groupKey,
            materialLabel,
            unitPanelPrice,
            panelW,
            panelH,
            thicknessMm: panelThickMm,
            areaM2: 0,
            countertopsCount: 0,
            parts: [],
          };
        }

        auxGroups[groupKey].areaM2 += res.totalWoodAreaM2;
        auxGroups[groupKey].countertopsCount += 1;

        res.woodPiecesMm.forEach((wp, wpIdx) => {
          auxGroups[groupKey].parts.push({
            id: `b2b-aux-${aIdx}-${wpIdx}-${wp.name}`,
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

      Object.values(auxGroups).forEach((grp) => {
        const nestedBoards = optimizeNesting(grp.parts, grp.panelW, grp.panelH, 3.2, 0);
        const panelsCount = nestedBoards.length;
        if (panelsCount <= 0) return;

        const groupCostClp = panelsCount * grp.unitPanelPrice;
        auxWoodTotalCostClp += groupCostClp;
        auxWoodTotalAreaM2 += grp.areaM2;
        auxWoodPartsCount += grp.parts.length;
        auxWoodSummaryParts.push(
          `${grp.countertopsCount} cubierta(s) auxiliar(es) ${grp.materialLabel} (${panelsCount} panel(es) ${grp.thicknessMm}×${grp.panelH}×${grp.panelW} mm)`
        );

        auxWoodB2BItems.push({
          category: 'cubierta',
          name: `Cubierta Auxiliar Madera — ${grp.materialLabel}`,
          detail: `${grp.countertopsCount} cubierta(s) auxiliar(es) · ${grp.areaM2.toFixed(2)} m² netos (${panelsCount} panel(es) ${grp.thicknessMm}×${grp.panelH}×${grp.panelW} mm · nesting real)`,
          qty: panelsCount,
          unit: `Paneles (${(grp.panelH / 1000).toFixed(2)}×${(grp.panelW / 1000).toFixed(2)}m)`,
          unitCostClp: grp.unitPanelPrice,
          totalCostClp: groupCostClp,
        });
      });
    } catch (e) {
      console.warn('Error calculando cubierta auxiliar en cotización B2B:', e);
    }
  }

  auxWoodTotalAreaM2 = Math.round(auxWoodTotalAreaM2 * 100) / 100;
  totalPartsCount += auxWoodPartsCount;
  netPanelsAreaM2 = Math.round((melamineNetPanelsAreaM2 + auxWoodTotalAreaM2) * 100) / 100;

  // 3. COSTO DE MANUFACTURA INDUSTRIAL (Área neta melamina + cubierta auxiliar madera * tarifa de backoffice)
  const manufacturingRatePerM2 = rates.manufacturingPricePerM2 || 14500;
  const subtotalManufacturingClp = Math.round(netPanelsAreaM2 * manufacturingRatePerM2);

  // 4. PRE-ARMADO / ENSAMBLE EN FÁBRICA
  const cabinetsCount = cabinets.filter((c) => c.variant !== 'deco_barstool').length;
  const preAssemblyRatePerCabinet = rates.preAssemblyPricePerCabinet || 8500;
  const serviceCfg: QuoteServiceConfig = {
    ...(adminState.quoteServiceConfig || DEFAULT_QUOTE_SERVICE_CONFIG),
    ...(serviceConfigOverride || {}),
  };
  const serviceMode = serviceCfg.serviceMode;
  const serviceModeMeta = PURCHASE_SERVICE_MODE_META[serviceMode] || PURCHASE_SERVICE_MODE_META.cut_and_edge;
  const includesPreAssembly = serviceModeMeta.includesAssembly;
  const includesInstallation = serviceModeMeta.includesInstallation;
  const subtotalPreAssemblyClp = includesPreAssembly ? cabinetsCount * preAssemblyRatePerCabinet : 0;
  const installationRatePerCabinet = rates.installationPricePerCabinet ?? 25000;
  const subtotalInstallationClp = includesInstallation ? cabinetsCount * installationRatePerCabinet : 0;
  const accessRatePerCabinet =
    includesInstallation && serviceCfg.propertyType === 'building'
      ? serviceCfg.buildingAccess === 'stairs'
        ? (rates.buildingStairsSurchargePerCabinet ?? 6500)
        : (rates.buildingElevatorSurchargePerCabinet ?? 2000)
      : 0;
  const subtotalAccessSurchargeClp = includesInstallation ? cabinetsCount * accessRatePerCabinet : 0;
  const subtotalSiteMeasurementClp =
    includesInstallation && serviceCfg.includeSiteMeasurement
      ? (rates.siteMeasurementVisitFeeClp ?? 45000)
      : 0;

  // 5. COSTO DE TABLEROS & MELAMINA (solo m² de melamina, sin duplicar paneles de madera)
  // En base al área y factor de aprovechamiento estándar de nesting (82%)
  const sheetUsefulM2 = 4.57 * 0.82; // ~3.75 m² útiles por plancha 1.83x2.50
  const boardCountEstimated = Math.max(1, Math.ceil(melamineNetPanelsAreaM2 / sheetUsefulM2));

  // Buscar precio de melamina en catálogo de insumos respetando el tono activo (ej. Sahara) y ofertas promocionales
  const activeColorStr = (state.doorColor || state.structureColor || '').toLowerCase();
  const melaminaSupply = supplies.find((s) => {
    if (!s) return false;
    const sName = s.name.toLowerCase();
    const sId = s.id.toLowerCase();
    return (
      activeColorStr &&
      (sId.includes(activeColorStr) || sName.includes(activeColorStr))
    );
  }) || supplies.find((s) => s.category === 'melamina');

  const boardPriceClp = melaminaSupply ? getEffectiveSupplyPrice(melaminaSupply) : 38500;
  const subtotalMaterialsClp = boardCountEstimated * boardPriceClp;

  // 6. COSTO DE TAPACANTOS (con 10% de merma de aplicación)
  const thinMeters = Math.round((thinEdgeMm / 1000) * 1.1);
  const thickMeters = Math.round((thickEdgeMm / 1000) * 1.1);
  const edgeBandingTotalMeters = thinMeters + thickMeters;

  const thinSupply = supplies.find((s) => s.id === 'canto-pvc-05');
  const thickSupply = supplies.find((s) => s.id === 'canto-pvc-20');
  const thinPrice = thinSupply ? getEffectiveSupplyPrice(thinSupply) : 320;
  const thickPrice = thickSupply ? getEffectiveSupplyPrice(thickSupply) : 750;

  const subtotalEdgeBandingClp = (thinMeters * thinPrice) + (thickMeters * thickPrice);

  // 7. COSTO DE HERRAJES & ACCESORIOS
  let subtotalHardwareClp = 0;
  const b2bHardwareItems: B2BQuoteItem[] = [];

  hardwareList.forEach((hw) => {
    const itemLower = hw.Item.toLowerCase();
    const catLower = hw.Categoria.toLowerCase();

    // Los tableros, planchas y paneles de cubierta auxiliar se cuantifican en sus respectivas categorías
    if (catLower === 'tableros' || itemLower.includes('plancha') || catLower === 'cubierta auxiliar') {
      return;
    }

    let unitPrice = 1800; // precio base por defecto

    // 0. ACCESORIOS INTERIORES DE GABINETES (Catálogo extensible: ej. Basurero DPH DB20AS)
    if (catLower.includes('accesorios interiores') || itemLower.includes('basurero') || itemLower.includes('db20as')) {
      const accSpec = CABINET_ACCESSORY_CATALOG.find(
        (acc) =>
          itemLower.includes(acc.sku.toLowerCase()) ||
          itemLower.includes(acc.name.toLowerCase())
      );
      const match = accSpec
        ? supplies.find(
            (s) =>
              s.id === accSpec.supplyId ||
              s.code.toLowerCase() === accSpec.sku.toLowerCase()
          )
        : supplies.find(
            (s) =>
              s.code.toLowerCase() === 'db20as' ||
              s.name.toLowerCase().includes('basurero')
          );
      unitPrice = match ? getEffectiveSupplyPrice(match) : (accSpec?.priceClp ?? 53900);
    }
    // 1. TORNILLOS Y FIJACIONES (Deben evaluarse ANTES que bisagra, corredera, pata o tirador)
    else if (itemLower.includes('tornillo') || (itemLower.includes('perno') && !itemLower.includes('minifix'))) {
      if (itemLower.includes('m4') || itemLower.includes('tirador')) {
        const match = supplies.find((s) => s.id === 'tornillo-m4x22' || s.name.toLowerCase().includes('m4'));
        unitPrice = match ? getEffectiveSupplyPrice(match) : 35;
      } else if (itemLower.includes('3.5x16') || itemLower.includes('bisagra') || itemLower.includes('corredera') || itemLower.includes('pata') || itemLower.includes('brida')) {
        const match = supplies.find((s) => s.id === 'tornillo-35x16' || s.name.toLowerCase().includes('3.5x16'));
        unitPrice = match ? getEffectiveSupplyPrice(match) : 18;
      } else if (itemLower.includes('4x50') || itemLower.includes('soberbio')) {
        const match = supplies.find((s) => s.id === 'tornillos-spax-50' || s.name.toLowerCase().includes('4x50'));
        unitPrice = match ? getEffectiveSupplyPrice(match) : 45;
      } else if (itemLower.includes('4x40')) {
        const match = supplies.find((s) => s.id === 'tornillos-spax-40' || s.name.toLowerCase().includes('4x40'));
        unitPrice = match ? getEffectiveSupplyPrice(match) : 38;
      } else if (itemLower.includes('4x30') || itemLower.includes('frente')) {
        const match = supplies.find((s) => s.id === 'tornillos-frentescajon-30' || s.name.toLowerCase().includes('4x30'));
        unitPrice = match ? getEffectiveSupplyPrice(match) : 40;
      } else {
        const match = supplies.find((s) => s.id.includes('tornillo') || s.name.toLowerCase().includes('tornillo'));
        unitPrice = match ? getEffectiveSupplyPrice(match) : 30;
      }
    }
    // 2. TARUGOS Y SOPORTES DE REPISA
    else if (itemLower.includes('tarugo')) {
      const match = supplies.find((s) => s.id.includes('tarugo') || s.name.toLowerCase().includes('tarugo'));
      unitPrice = match ? getEffectiveSupplyPrice(match) : 35;
    } else if (itemLower.includes('soporte') && (itemLower.includes('repisa') || itemLower.includes('piton') || itemLower.includes('pitones'))) {
      const match =
        supplies.find((s) => s.id === 'soportes-repisa-5mm') ||
        supplies.find((s) => s.id.includes('soporte') && s.id.includes('repisa')) ||
        supplies.find((s) => s.name.toLowerCase().includes('soporte') && s.name.toLowerCase().includes('repisa') && !s.name.toLowerCase().includes('pelícano') && !s.name.toLowerCase().includes('cristal'));
      unitPrice = match ? getEffectiveSupplyPrice(match) : 45;
    } else if (itemLower.includes('clip') || itemLower.includes('pinza')) {
      const match = supplies.find((s) => s.id.includes('clip') || s.name.toLowerCase().includes('clip'));
      unitPrice = match ? getEffectiveSupplyPrice(match) : 180;
    }
    // 3. ACCESORIOS DE ZÓCALO Y PERFILERÍA
    else if (itemLower.includes('zócalo') || itemLower.includes('zocalo')) {
      if (itemLower.includes('perfil') || itemLower.includes('unión') || itemLower.includes('union')) {
        const match = supplies.find((s) => s.id === 'zocalo-perfil-union' || s.id.includes('union') || s.name.toLowerCase().includes('unión'));
        unitPrice = match ? getEffectiveSupplyPrice(match) : 450;
      } else if (itemLower.includes('conector') || itemLower.includes('esquinero')) {
        const match = supplies.find((s) => s.id === 'zocalo-conector-esquinero' || s.id.includes('esquinero') || s.name.toLowerCase().includes('esquinero'));
        unitPrice = match ? getEffectiveSupplyPrice(match) : 450;
      } else if (itemLower.includes('terminal') || itemLower.includes('tapa final')) {
        const match = supplies.find((s) => s.id === 'zocalo-terminal-tapa' || s.id.includes('terminal') || s.name.toLowerCase().includes('terminal'));
        unitPrice = match ? getEffectiveSupplyPrice(match) : 450;
      } else {
        // Excluir patas que incluyan clip zócalo en el nombre para tomar la tira de zócalo real
        let match: SupplyItem | undefined;
        const isNegro = itemLower.includes('negro') || itemLower.includes('black');
        if (itemLower.includes('100')) {
          match = supplies.find((s) => s.id === (isNegro ? 'zocalo-negro-100-3m' : 'zocalo-alu-100-3m'));
        } else if (itemLower.includes('120')) {
          match = supplies.find((s) => s.id === (isNegro ? 'zocalo-negro-120-3m' : 'zocalo-alu-120-3m'));
        } else if (itemLower.includes('150')) {
          match = supplies.find((s) => s.id === (isNegro ? 'zocalo-negro-150-3m' : 'zocalo-alu-150-3m'));
        }
        if (!match) {
          match = supplies.find((s) => (s.id === 'zocalo-aluminio-3m' || (s.name.toLowerCase().includes('zócalo') && !s.name.toLowerCase().includes('pata'))));
        }
        unitPrice = match ? getEffectiveSupplyPrice(match) : 12500;
      }
    }
    // 4. PERFILERÍA GOLA (Excluir antes de tiradores generales)
    else if (catLower.includes('gola') || itemLower.includes('gola')) {
      if (itemLower.includes('escuadra')) {
        const match = supplies.find((s) => s.id === 'gola-escuadra-fijacion');
        unitPrice = match ? getEffectiveSupplyPrice(match) : 350;
      } else if (itemLower.includes('esquinero') || itemLower.includes('conector')) {
        const match = supplies.find((s) => s.id === 'gola-conector-esquinero-90');
        unitPrice = match ? getEffectiveSupplyPrice(match) : 1200;
      } else if (itemLower.includes('intermedio') || itemLower.includes('x176') || itemLower.includes('"c"')) {
        const match = supplies.find((s) => s.id === 'gola-perfil-c-3m');
        unitPrice = match ? getEffectiveSupplyPrice(match) : 18500;
      } else {
        const match = supplies.find((s) => s.id === 'gola-perfil-l-3m');
        unitPrice = match ? getEffectiveSupplyPrice(match) : 16500;
      }
    }
    // 5. SISTEMAS ELEVABLES Y PISTONES A GAS
    else if (itemLower.includes('pistón') || itemLower.includes('piston') || itemLower.includes('elevador') || itemLower.includes('free flap') || itemLower.includes('aventos')) {
      if (itemLower.includes('free flap') || itemLower.includes('free fold') || itemLower.includes('häfele')) {
        const match = supplies.find((s) => s.id === 'sistema-elevable-hafele-free');
        unitPrice = match ? getEffectiveSupplyPrice(match) : 38000;
      } else if (itemLower.includes('60n') || itemLower.includes('60 n')) {
        const match = supplies.find((s) => s.id === 'piston-gas-elevador-60n');
        unitPrice = match ? getEffectiveSupplyPrice(match) : 3200;
      } else if (itemLower.includes('80n') || itemLower.includes('80 n')) {
        const match = supplies.find((s) => s.id === 'piston-gas-elevador-80n');
        unitPrice = match ? getEffectiveSupplyPrice(match) : 3400;
      } else if (itemLower.includes('120n') || itemLower.includes('120 n')) {
        const match = supplies.find((s) => s.id === 'piston-gas-elevador-120n');
        unitPrice = match ? getEffectiveSupplyPrice(match) : 3800;
      } else {
        const match = supplies.find((s) => s.id === 'piston-gas-elevador-100n');
        unitPrice = match ? getEffectiveSupplyPrice(match) : 3500;
      }
    }
    // 6. COLGADORES Y RIELES AÉREOS
    else if (itemLower.includes('colgador')) {
      const match = supplies.find((s) => s.id.includes('colgador') || s.name.toLowerCase().includes('colgador'));
      unitPrice = match ? getEffectiveSupplyPrice(match) : 2400;
    } else if (itemLower.includes('riel') && itemLower.includes('suspensión')) {
      const match = supplies.find((s) => s.id.includes('riel') || s.name.toLowerCase().includes('riel'));
      unitPrice = match ? getEffectiveSupplyPrice(match) : 3500;
    }
    // 7. ACCESORIOS DE CLÓSET Y VENTILACIÓN
    else if (itemLower.includes('barra de colgar') || itemLower.includes('tubo ovalado') || itemLower.includes('barra ovalada')) {
      const match = supplies.find((s) => s.id === 'closet-barra-ovalada-3m');
      unitPrice = match ? getEffectiveSupplyPrice(match) : 6900;
    } else if (itemLower.includes('brida') || (itemLower.includes('soporte') && itemLower.includes('barra'))) {
      const match = supplies.find((s) => s.id === 'closet-brida-lateral');
      unitPrice = match ? getEffectiveSupplyPrice(match) : 850;
    } else if (itemLower.includes('rejilla') && itemLower.includes('ventilación')) {
      const match = supplies.find((s) => s.id === 'rejilla-ventilacion-aluminio');
      unitPrice = match ? getEffectiveSupplyPrice(match) : 4800;
    }
    // 8. INSUMOS VARIOS
    else if (itemLower.includes('adhesivo')) {
      const match = supplies.find((s) => s.id.includes('adhesivo') || s.name.toLowerCase().includes('adhesivo'));
      unitPrice = match ? getEffectiveSupplyPrice(match) : 8900;
    } else if (itemLower.includes('tapas adhesivas') || itemLower.includes('tapa-tornillos') || itemLower.includes('embellecedora')) {
      const match = supplies.find((s) => s.id.includes('tapas-adhesivas') || s.name.toLowerCase().includes('tapas adhesivas'));
      unitPrice = match ? getEffectiveSupplyPrice(match) : 25;
    }
    // 9. BISAGRAS (Especiales y Estándar)
    else if (itemLower.includes('bisagra') || catLower.includes('bisagra')) {
      if (itemLower.includes('155') || itemLower.includes('codo cero') || itemLower.includes('gavetero')) {
        const match = supplies.find((s) => s.id === 'bisagra-155-codo-cero');
        unitPrice = match ? getEffectiveSupplyPrice(match) : 6500;
      } else if (itemLower.includes('bi-fold') || itemLower.includes('bifold') || itemLower.includes('plegable')) {
        const match = supplies.find((s) => s.id === 'bisagra-bifold-rincon');
        unitPrice = match ? getEffectiveSupplyPrice(match) : 7200;
      } else if (itemLower.includes('gran ángulo') || itemLower.includes('gran angulo') || itemLower.includes('170') || itemLower.includes('165')) {
        const match = supplies.find((s) => s.id === 'bisagra-gran-angulo-170');
        unitPrice = match ? getEffectiveSupplyPrice(match) : 7800;
      } else if (itemLower.includes('semicurva') || itemLower.includes('codo 9') || itemLower.includes('codo9')) {
        const match = supplies.find((s) => s.id === 'bisagra-semicurva-110');
        unitPrice = match ? getEffectiveSupplyPrice(match) : 2950;
      } else if (itemLower.includes('curva') || itemLower.includes('codo 18') || itemLower.includes('codo18') || itemLower.includes('embutida')) {
        const match = supplies.find((s) => s.id === 'bisagra-curva-110');
        unitPrice = match ? getEffectiveSupplyPrice(match) : 3100;
      } else {
        const match = supplies.find((s) => s.id === 'bisagra-cierre-suave' || s.id.includes('bisagra') || s.name.toLowerCase().includes('bisagra'));
        unitPrice = match ? getEffectiveSupplyPrice(match) : 2850;
      }
    }
    // 10. CORREDERAS (Por largo nominal y ocultas)
    else if (itemLower.includes('corredera') || catLower.includes('corredera')) {
      const lenMatch = itemLower.match(/(\d+)\s*mm/);
      const len = lenMatch ? lenMatch[1] : null;

      if (itemLower.includes('oculta') || itemLower.includes('tandem') || itemLower.includes('matrix')) {
        let match = len ? supplies.find((s) => s.id === `corr-oculta-${len}`) : undefined;
        if (!match) match = supplies.find((s) => s.id === 'corr-oculta-soft');
        unitPrice = match ? getEffectiveSupplyPrice(match) : 18500;
      } else {
        let match = len ? supplies.find((s) => s.id === `corr-tel-${len}`) : undefined;
        if (!match && itemLower.includes('250')) match = supplies.find((s) => s.id === 'corr-tel-250');
        if (!match && itemLower.includes('300')) match = supplies.find((s) => s.id === 'corr-tel-300');
        if (!match && itemLower.includes('350')) match = supplies.find((s) => s.id === 'corr-tel-350');
        if (!match && itemLower.includes('400')) match = supplies.find((s) => s.id === 'corr-tel-400');
        if (!match && itemLower.includes('450')) match = supplies.find((s) => s.id === 'corr-tel-450');
        if (!match && itemLower.includes('500')) match = supplies.find((s) => s.id === 'corr-tel-500' || s.id === 'corredera-telescopica-soft');
        if (!match && itemLower.includes('550')) match = supplies.find((s) => s.id === 'corr-tel-550');
        if (!match) match = supplies.find((s) => s.id === 'corredera-telescopica-soft' || s.id.includes('corredera'));
        unitPrice = match ? getEffectiveSupplyPrice(match) : 8900;
      }
    }
    // 11. PATAS REGULABLES
    else if (itemLower.includes('pata') || itemLower.includes('nivelador')) {
      if (itemLower.includes('60') || itemLower.includes('80')) {
        const match = supplies.find((s) => s.id === 'patas-regulables-60');
        unitPrice = match ? getEffectiveSupplyPrice(match) : 750;
      } else if (itemLower.includes('150') || itemLower.includes('180')) {
        const match = supplies.find((s) => s.id === 'patas-regulables-150');
        unitPrice = match ? getEffectiveSupplyPrice(match) : 950;
      } else {
        const match = supplies.find((s) => s.id === 'patas-regulables-100' || s.id.includes('pata') || s.name.toLowerCase().includes('pata'));
        unitPrice = match ? getEffectiveSupplyPrice(match) : 850;
      }
    }
    // 12. TIRADORES (Por modelo y medida de catálogo)
    else if (itemLower.includes('tirador') || itemLower.includes('manilla') || itemLower.includes('perilla') || catLower.includes('tirador')) {
      const lenMatch = itemLower.match(/(\d+)\s*mm/);
      const len = lenMatch ? lenMatch[1] : null;

      let modelKey = '';
      if (itemLower.includes('forza')) modelKey = 'forza';
      else if (itemLower.includes(' ce ') || itemLower.endsWith(' ce') || itemLower.includes('perfil')) modelKey = 'ce';
      else if (itemLower.includes('madrid')) modelKey = 'madrid';
      else if (itemLower.includes('balín') || itemLower.includes('balin')) modelKey = 'balin';
      else if (itemLower.includes('denver')) modelKey = 'denver';
      else if (itemLower.includes('berlín') || itemLower.includes('berlin')) modelKey = 'berlin';
      else if (itemLower.includes('oslo')) modelKey = 'oslo';

      let match: SupplyItem | undefined;
      if (modelKey && len) {
        match = supplies.find((s) => s.id === `tirador-${modelKey}-${len}`);
      }
      if (!match && modelKey) {
        match = supplies.find((s) => s.id === `tirador-${modelKey}`);
      }
      if (!match) {
        match = supplies.find((s) => s.id.includes('tirador') || s.name.toLowerCase().includes('tirador'));
      }

      const defaultFallback = modelKey === 'forza' ? 4800
        : modelKey === 'ce' ? 5200
        : modelKey === 'madrid' ? 4500
        : modelKey === 'balin' ? 3200
        : modelKey === 'denver' ? 5800
        : modelKey === 'berlin' ? 3600
        : modelKey === 'oslo' ? 4900
        : 4500;

      unitPrice = match ? getEffectiveSupplyPrice(match) : defaultFallback;
    }
    // 13. MINIFIX Y TARUGOS
    else if (itemLower.includes('minifix')) {
      const match = supplies.find((s) => s.id.includes('minifix') || s.name.toLowerCase().includes('minifix'));
      unitPrice = match ? getEffectiveSupplyPrice(match) : 290;
    }
    // 14. ELECTRODOMÉSTICOS Y EQUIPAMIENTO INTEGRADO
    else if (catLower.includes('equipamiento') || itemLower.includes('horno') || itemLower.includes('microondas') || itemLower.includes('campana') || itemLower.includes('lavavajillas') || itemLower.includes('refrigerador') || itemLower.includes('cocina fdv')) {
      if (itemLower.includes('horno')) {
        const match = supplies.find((s) => s.id === 'elec-horno-emp-60');
        unitPrice = match ? getEffectiveSupplyPrice(match) : 289000;
      } else if (itemLower.includes('microondas') && (itemLower.includes('portátil') || itemLower.includes('portatil') || itemLower.includes('sobremesa'))) {
        const match = supplies.find((s) => s.id === 'elec-micro-portatil');
        unitPrice = match ? getEffectiveSupplyPrice(match) : 89000;
      } else if (itemLower.includes('microondas')) {
        const match = supplies.find((s) => s.id === 'elec-micro-emp-38');
        unitPrice = match ? getEffectiveSupplyPrice(match) : 199000;
      } else if (itemLower.includes('neu flow') || itemLower.includes('kubli')) {
        const match = supplies.find((s) => s.id === 'elec-campana-neuflow-60');
        unitPrice = match ? getEffectiveSupplyPrice(match) : 99000;
      } else if (itemLower.includes('conic') || itemLower.includes('campana')) {
        const match = supplies.find((s) => s.id === 'elec-campana-conic-90');
        unitPrice = match ? getEffectiveSupplyPrice(match) : 229000;
      } else if (itemLower.includes('lavavajillas')) {
        const match = supplies.find((s) => s.id === 'elec-lavavajillas-12c');
        unitPrice = match ? getEffectiveSupplyPrice(match) : 389000;
      } else if (itemLower.includes('refrigerador')) {
        const match = supplies.find((s) => s.id === 'elec-refrigerador-sbs');
        unitPrice = match ? getEffectiveSupplyPrice(match) : 799000;
      } else if (itemLower.includes('cocina')) {
        const match = supplies.find((s) => s.id === 'elec-cocina-unique-90');
        unitPrice = match ? getEffectiveSupplyPrice(match) : 849000;
      } else {
        const match = supplies.find((s) => s.name.toLowerCase().includes(itemLower) || itemLower.includes(s.name.toLowerCase()));
        unitPrice = match ? getEffectiveSupplyPrice(match) : 150000;
      }
    }
    // 14.5 ÁNGULOS Y SOPORTES DE CUBIERTA AUXILIAR
    else if (itemLower.includes('ángulo metálico') || itemLower.includes('angulo metalico')) {
      const match = supplies.find((s) => s.id === 'angulo-fijacion-cubierta-aux');
      unitPrice = match ? getEffectiveSupplyPrice(match) : 6900;
    } else if (itemLower.includes('marco metálico apoyo') || itemLower.includes('marco metalico apoyo')) {
      unitPrice = 65000;
    }
    // 15. COINCIDENCIA POR DEFECTO EN CATÁLOGO GENERAL
    else {
      const match = supplies.find((s) => s.name.toLowerCase().includes(itemLower) || itemLower.includes(s.name.toLowerCase()));
      unitPrice = match ? getEffectiveSupplyPrice(match) : 1800;
    }

    const itemTotal = hw.Cantidad * unitPrice;
    subtotalHardwareClp += itemTotal;

    b2bHardwareItems.push({
      category: 'herrajes',
      name: hw.Item,
      detail: `${hw.Categoria}${hw.Detalles ? ` - ${hw.Detalles}` : ''}`,
      qty: hw.Cantidad,
      unit: hw.Unidad || 'un',
      unitCostClp: unitPrice,
      totalCostClp: itemTotal,
    });
  });

  // 8. CUBIERTA QSTONE / GRANITO (Si está habilitada)
  let subtotalStoneCountertopClp = 0;
  let countertopDetails = 'No incluye cubierta de piedra';

  if (kState.countertopConfig?.enabled) {
    try {
      const ctBOM = generateCountertopPieces(
        cabinets,
        kState.countertopConfig,
        kState.qstoneCatalog,
        kState.islandBackConfig,
        kState.walls,
        kState.architecturalElements,
        kState.roomConfig
      );
      if (ctBOM && ctBOM.totalCostClp > 0) {
        subtotalStoneCountertopClp = ctBOM.totalCostClp;
        countertopDetails = `${ctBOM.pieces.length} tramos cuarzo/sinterizado (${ctBOM.slabsLayout.length} plancha(s))`;
      }
    } catch (e) {
      console.warn('Error calculando cubierta en cotización B2B:', e);
    }
  }

  const subtotalCountertopClp = subtotalStoneCountertopClp + auxWoodTotalCostClp;

  // 9. CONSTRUCCIÓN DE LA LISTA B2B
  const b2bItems: B2BQuoteItem[] = [
    {
      category: 'tableros',
      name: 'Tableros Melamina Estándar / Diseño (1.83 x 2.50 m)',
      detail: `Cálculo para ${melamineNetPanelsAreaM2.toFixed(1)} m² netos de piezas (~${boardCountEstimated} planchas)`,
      qty: boardCountEstimated,
      unit: 'Planchas',
      unitCostClp: boardPriceClp,
      totalCostClp: subtotalMaterialsClp,
    },
    {
      category: 'tapacantos',
      name: 'Tapacantos PVC (0.45 mm / 2.0 mm) con Adhesivo',
      detail: `${thinMeters}m canto delgado + ${thickMeters}m canto frontal grueso`,
      qty: edgeBandingTotalMeters,
      unit: 'Metros',
      unitCostClp: Math.round(subtotalEdgeBandingClp / Math.max(1, edgeBandingTotalMeters)),
      totalCostClp: subtotalEdgeBandingClp,
    },
    ...b2bHardwareItems,
    {
      category: 'manufactura',
      name: 'Servicio de Manufactura CNC, Corte & Canteado',
      detail:
        auxWoodTotalAreaM2 > 0
          ? `${netPanelsAreaM2.toFixed(2)} m² de paneles netos manufacturados (${melamineNetPanelsAreaM2.toFixed(1)} m² melamina + ${auxWoodTotalAreaM2.toFixed(2)} m² cubierta auxiliar madera) a $${manufacturingRatePerM2.toLocaleString('es-CL')}/m²`
          : `${netPanelsAreaM2.toFixed(1)} m² de paneles netos manufacturados (sin mermas) a $${manufacturingRatePerM2.toLocaleString('es-CL')}/m²`,
      qty: netPanelsAreaM2,
      unit: 'm² neto',
      unitCostClp: manufacturingRatePerM2,
      totalCostClp: subtotalManufacturingClp,
    },
  ];

  if (includesPreAssembly && subtotalPreAssemblyClp > 0) {
    b2bItems.push({
      category: 'armado',
      name: 'Servicio de Pre-Armado y Escuadrado en Taller',
      detail: `Armado de ${cabinetsCount} módulos previo a entrega`,
      qty: cabinetsCount,
      unit: 'Módulos',
      unitCostClp: preAssemblyRatePerCabinet,
      totalCostClp: subtotalPreAssemblyClp,
    });
  }

  if (includesInstallation && subtotalInstallationClp > 0) {
    b2bItems.push({
      category: 'instalacion',
      name: 'Servicio de Instalación en Obra',
      detail: `Montaje, nivelación y ajuste de ${cabinetsCount} módulos (${[serviceCfg.commune, serviceCfg.city, serviceCfg.region].filter(Boolean).join(', ') || 'Ubicación por definir'})`,
      qty: cabinetsCount,
      unit: 'Módulos',
      unitCostClp: installationRatePerCabinet,
      totalCostClp: subtotalInstallationClp,
    });
  }
  if (includesInstallation && subtotalAccessSurchargeClp > 0) {
    b2bItems.push({
      category: 'instalacion',
      name:
        serviceCfg.buildingAccess === 'stairs'
          ? 'Logística de Acceso — Edificio por Escalera'
          : 'Logística de Acceso — Edificio con Ascensor',
      detail: `Subida de ${cabinetsCount} módulos${serviceCfg.buildingFloor ? ` (Piso ${serviceCfg.buildingFloor})` : ''}`,
      qty: cabinetsCount,
      unit: 'Módulos',
      unitCostClp: accessRatePerCabinet,
      totalCostClp: subtotalAccessSurchargeClp,
    });
  }
  if (includesInstallation && subtotalSiteMeasurementClp > 0) {
    b2bItems.push({
      category: 'visita',
      name: 'Visita Técnica de Rectificación de Medidas',
      detail: 'Verificación presencial de plomos, escuadras e instalaciones antes de cortar',
      qty: 1,
      unit: 'Visita',
      unitCostClp: subtotalSiteMeasurementClp,
      totalCostClp: subtotalSiteMeasurementClp,
    });
  }

  if (subtotalStoneCountertopClp > 0) {
    b2bItems.push({
      category: 'cubierta',
      name: 'Cubierta Qstone / Piedra Sintetizada',
      detail: countertopDetails,
      qty: 1,
      unit: 'Global',
      unitCostClp: subtotalStoneCountertopClp,
      totalCostClp: subtotalStoneCountertopClp,
    });
  }

  // 8.2 CUBIERTAS AUXILIARES DE MADERA (IGNIS TERRA LENGA 32mm - NESTING REAL)
  if (auxWoodB2BItems.length > 0) {
    b2bItems.push(...auxWoodB2BItems);
  }

  // 8.5 INSUMOS DE DECORACIÓN Y REMODELACIÓN ESPACIAL
  let subtotalDecorationClp = 0;
  const deco = kState.spaceDecoration;
  if (deco) {
    // Pisos por zona
    if (deco.floorZones && deco.floorZones.length > 0) {
      let totalFloorM2 = 15;
      if (kState.roomConfig?.vertices && kState.roomConfig.vertices.length >= 3) {
        let area = 0;
        const vertices = kState.roomConfig.vertices;
        for (let i = 0; i < vertices.length; i++) {
          const j = (i + 1) % vertices.length;
          area += vertices[i].x * vertices[j].y;
          area -= vertices[j].x * vertices[i].y;
        }
        totalFloorM2 = Math.abs(area / 2) / 10000;
      }

      deco.floorZones.forEach((z) => {
        if (!z.supplyId) return;
        const sup = supplies.find((s) => s.id === z.supplyId);
        if (!sup) return;
        const zoneM2 = (totalFloorM2 * z.areaPercentage) / 100;
        const coverage = sup.coveragePerUnitM2 || 1.44;
        const reqQty = Math.ceil(zoneM2 / coverage);
        const itemCost = reqQty * sup.priceClp;
        subtotalDecorationClp += itemCost;

        b2bItems.push({
          category: 'decoracion',
          name: `Piso: ${sup.name} (${z.name})`,
          detail: `${zoneM2.toFixed(1)} m² de superficie (${reqQty} ${sup.unitFormat || 'cajas'})`,
          qty: reqQty,
          unit: sup.unitFormat || 'Cajas',
          unitCostClp: sup.priceClp,
          totalCostClp: itemCost,
        });
      });
    }

    // Muros (Agrupación de superficie total por insumo/pintura para consolidar m² y formato)
    if (deco.wallDecorations) {
      const effectiveWallsList = (kState.walls && kState.walls.length > 0)
        ? kState.walls
        : (kState.roomConfig?.vertices && kState.roomConfig.vertices.length >= 3
            ? kState.roomConfig.vertices.map((v, i, arr) => {
                const next = arr[(i + 1) % arr.length];
                return {
                  id: `wall_v_${i}`,
                  start: [v.x, v.y] as [number, number],
                  end: [next.x, next.y] as [number, number],
                  thickness: kState.roomConfig.wallThickness || 20,
                  height: kState.roomConfig.wallHeight || 240,
                };
              })
            : []);

      const wallGroupMap = new Map<string, { totalM2: number; wallCount: number }>();

      Object.entries(deco.wallDecorations).forEach(([wallId, rawDeco]) => {
        const wallDeco = rawDeco as { supplyId?: string };
        if (!wallDeco || !wallDeco.supplyId) return;

        const wallObj = effectiveWallsList.find((w) => w.id === wallId);
        let wallM2 = 0;
        if (wallObj) {
          const dx = wallObj.end[0] - wallObj.start[0];
          const dy = wallObj.end[1] - wallObj.start[1];
          const lengthM = Math.hypot(dx, dy) / 100;
          const heightM = (wallObj.height || 240) / 100;
          let grossArea = lengthM * heightM;

          const wallArchs = (kState.architecturalElements || []).filter((el) => el.wallId === wallId);
          let openingsArea = 0;
          wallArchs.forEach((el) => {
            const openM2 = ((el.width || 80) / 100) * ((el.height || 200) / 100);
            openingsArea += openM2;
          });

          wallM2 = Math.max(0, grossArea - openingsArea);
        } else {
          wallM2 = 7.2;
        }

        const current = wallGroupMap.get(wallDeco.supplyId) || { totalM2: 0, wallCount: 0 };
        current.totalM2 += wallM2;
        current.wallCount += 1;
        wallGroupMap.set(wallDeco.supplyId, current);
      });

      wallGroupMap.forEach((groupData, supplyId) => {
        const sup = supplies.find((s) => s.id === supplyId);
        if (!sup) return;

        const totalM2Rounded = Math.round(groupData.totalM2 * 100) / 100;
        const coverage = sup.coveragePerUnitM2 || 10;
        const reqQty = Math.max(1, Math.ceil(totalM2Rounded / coverage));
        const itemCost = reqQty * sup.priceClp;
        subtotalDecorationClp += itemCost;

        const unitLabel = sup.unitFormat || 'galón';
        const detailStr = `${totalM2Rounded} m² totales de muro (${groupData.wallCount} muro${groupData.wallCount > 1 ? 's' : ''}) • Rinde ${coverage} m²/${unitLabel}`;

        b2bItems.push({
          category: 'decoracion',
          name: `Pintura / Muros: ${sup.name}`,
          detail: detailStr,
          qty: reqQty,
          unit: unitLabel,
          unitCostClp: sup.priceClp,
          totalCostClp: itemCost,
        });
      });
    }

    // Insumos Directos (Cortinas, Ventanas, Puertas, Focos, Rodones, Marquetería)
    const simpleItems = [
      { id: deco.cortinasSupplyId, count: deco.cortinasCount || 1, catLabel: 'Cortinas' },
      { id: deco.ventanasSupplyId, count: deco.ventanasCount || 1, catLabel: 'Ventana' },
      { id: deco.puertasSupplyId, count: deco.puertasCount || 1, catLabel: 'Puerta' },
      { id: deco.focosSupplyId, count: deco.focosCount || 4, catLabel: 'Foco LED' },
      { id: deco.rodonesSupplyId, count: 1, catLabel: 'Rodón / Burlete' },
      { id: deco.marqueteriaSupplyId, count: 1, catLabel: 'Marquetería de Cielo' },
    ];

    simpleItems.forEach((it) => {
      if (!it.id) return;
      const sup = supplies.find((s) => s.id === it.id);
      if (!sup) return;
      const itemCost = it.count * sup.priceClp;
      subtotalDecorationClp += itemCost;

      b2bItems.push({
        category: 'decoracion',
        name: `${it.catLabel}: ${sup.name}`,
        detail: `Remodelación (${it.count} ${sup.unitFormat || 'unid.'})`,
        qty: it.count,
        unit: sup.unitFormat || 'Unid.',
        unitCostClp: sup.priceClp,
        totalCostClp: itemCost,
      });
    });
  }

  // TOTAL B2B
  const totalB2BNetoClp =
    subtotalMaterialsClp +
    subtotalEdgeBandingClp +
    subtotalHardwareClp +
    subtotalManufacturingClp +
    subtotalPreAssemblyClp +
    subtotalInstallationClp +
    subtotalAccessSurchargeClp +
    subtotalSiteMeasurementClp +
    subtotalCountertopClp +
    subtotalDecorationClp;
  const ivaB2BClp = Math.round(totalB2BNetoClp * 0.19);
  const totalB2BBrutoClp = totalB2BNetoClp + ivaB2BClp;

  // 10. GENERACIÓN DE COTIZACIÓN COMERCIAL CLIENTE FINAL (PVP)
  const marginMultiplier = 1 + (designerMarginPercent / 100);
  const countertopMarginMultiplier = 1 + (countertopMarginPercent / 100);
  const basePvpMaterialsAndMfg = Math.round((subtotalMaterialsClp + subtotalEdgeBandingClp + subtotalManufacturingClp) * marginMultiplier);
  const basePvpHardware = Math.round(subtotalHardwareClp * marginMultiplier);
  const basePvpCountertop = subtotalCountertopClp > 0 ? Math.round(subtotalCountertopClp * countertopMarginMultiplier) : 0;
  const basePvpAssembly = subtotalPreAssemblyClp > 0 ? Math.round(subtotalPreAssemblyClp * marginMultiplier) : 0;
  const basePvpInstallation =
    subtotalInstallationClp + subtotalAccessSurchargeClp + subtotalSiteMeasurementClp > 0
      ? Math.round((subtotalInstallationClp + subtotalAccessSurchargeClp + subtotalSiteMeasurementClp) * marginMultiplier)
      : 0;
  const basePvpDecoration = subtotalDecorationClp > 0 ? Math.round(subtotalDecorationClp * marginMultiplier) : 0;

  const clientItems: ClientQuoteItem[] = [
    {
      id: 'pvp-1',
      category: 'Mobiliario a Medida',
      title: 'Muebles de Cocina Integrados (Bases, Murales & Columnas)',
      description: `Fabricación integral de ${cabinetsCount} módulos en tableros de melamina de alta densidad (${netPanelsAreaM2.toFixed(1)} m² de paneles). Canteado perimetral con adhesivo termofusible y mecanizados de ensamble de precisión milimétrica.`,
      totalClp: basePvpMaterialsAndMfg,
    },
    {
      id: 'pvp-2',
      category: 'Herrajes Europeos',
      title: 'Sistemas de Movimiento, Correderas y Bisagras Soft-Close',
      description: 'Herrajes técnicos con amortiguación integrada, sistemas de cajón de extracción suave, patas regulables y accesorios de armado oculto.',
      totalClp: basePvpHardware,
    },
  ];

  if (basePvpCountertop > 0) {
    const hasStone = subtotalStoneCountertopClp > 0;
    const hasAuxWood = auxWoodTotalCostClp > 0;
    const auxWoodSummary = auxWoodSummaryParts.join('; ');
    const pvpCountertopTitle =
      hasStone && hasAuxWood
        ? 'Cubierta Técnica Qstone y Cubierta Auxiliar de Madera'
        : hasAuxWood
          ? 'Cubierta / Mesa Auxiliar en Madera Sólida (32 mm)'
          : 'Cubierta Técnica en Cuarzo / Piedra Sinterizada Qstone';
    const pvpCountertopDesc =
      hasStone && hasAuxWood
        ? `Suministro, dimensionado CNC y pulido de cubiertas de piedra (${countertopDetails}) más cubierta auxiliar de madera (${auxWoodSummary}).`
        : hasAuxWood
          ? `Suministro y corte optimizado CNC de cubierta/mesa auxiliar en madera (${auxWoodSummary}).`
          : `Suministro, dimensionado CNC y pulido perimetral de cubiertas según plano de distribución (${countertopDetails}).`;

    clientItems.push({
      id: 'pvp-3',
      category: 'Superficie de Trabajo',
      title: pvpCountertopTitle,
      description: pvpCountertopDesc,
      totalClp: basePvpCountertop,
    });
  }

  if (basePvpDecoration > 0) {
    clientItems.push({
      id: 'pvp-deco',
      category: 'Decoración & Remodelación Espacial',
      title: 'Acabados de Pisos, Muros, Ventanales y Luminarias',
      description: 'Insumos de revestimiento de pisos por zonas, papel mural/pintura por muros, cortinas, ventanas, puertas, focos LED, rodones y marquetería.',
      totalClp: basePvpDecoration,
    });
  }

  if (basePvpAssembly > 0 || basePvpInstallation > 0 || designerAdditionalFeeClp > 0) {
    const serviceTotal = basePvpAssembly + basePvpInstallation + designerAdditionalFeeClp;
    clientItems.push({
      id: 'pvp-4',
      category: 'Servicios Profesionales',
      title: 'Gestión Técnica, Pre-Armado e Instalación Especializada',
      description: 'Supervisión del proyecto, pre-armado y escuadrado en taller, coordinación logística y montaje en obra por maestros calificados.',
      totalClp: serviceTotal,
    });
  }

  const totalPvpNetoClp = clientItems.reduce((acc, it) => acc + it.totalClp, 0);
  const ivaPvpClp = Math.round(totalPvpNetoClp * 0.19);
  const totalPvpBrutoClp = totalPvpNetoClp + ivaPvpClp;
  const designerProfitClp = totalPvpNetoClp - totalB2BNetoClp;
  const providerPayoutNetoClp =
    subtotalManufacturingClp +
    subtotalPreAssemblyClp +
    subtotalInstallationClp +
    subtotalAccessSurchargeClp +
    subtotalSiteMeasurementClp;
  const freeUserMarkupPercent = rates.freeUserMarkupPercent ?? 35;
  const proUserMarkupPercent = rates.proUserMarkupPercent ?? 0;
  const freeUserTotalNetoClp = Math.round(totalB2BNetoClp * (1 + freeUserMarkupPercent / 100));
  const freeUserTotalBrutoClp = freeUserTotalNetoClp + Math.round(freeUserTotalNetoClp * 0.19);
  const proUserTotalNetoClp = Math.round(totalB2BNetoClp * (1 + proUserMarkupPercent / 100));
  const proUserTotalBrutoClp = proUserTotalNetoClp + Math.round(proUserTotalNetoClp * 0.19);

  return {
    netPanelsAreaM2,
    partsCount: totalPartsCount,
    cabinetsCount,
    boardCountEstimated,
    edgeBandingTotalMeters,
    manufacturingRatePerM2,
    enablePreAssembly: includesPreAssembly,
    preAssemblyRatePerCabinet,
    serviceMode,
    serviceModeLabel: serviceModeMeta.label,
    subtotalInstallationClp,
    subtotalAccessSurchargeClp,
    subtotalSiteMeasurementClp,
    providerPayoutNetoClp,
    freeUserMarkupPercent,
    proUserMarkupPercent,
    freeUserTotalNetoClp,
    freeUserTotalBrutoClp,
    proUserTotalNetoClp,
    proUserTotalBrutoClp,

    b2bItems,
    subtotalMaterialsClp,
    subtotalHardwareClp,
    subtotalEdgeBandingClp,
    subtotalManufacturingClp,
    subtotalPreAssemblyClp,
    subtotalCountertopClp,

    totalB2BNetoClp,
    ivaB2BClp,
    totalB2BBrutoClp,

    designerMarginPercent,
    designerAdditionalFeeClp,
    clientItems,
    totalPvpNetoClp,
    ivaPvpClp,
    totalPvpBrutoClp,
    designerProfitClp,
  };
}
