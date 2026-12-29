import { useStore } from '../store';
import { useKitchenStore, CabinetType } from '../store/kitchenStore';
import {
  useAdminStore,
  ManufacturingRateConfig,
  DEFAULT_MANUFACTURING_RATES,
  SupplyItem,
  CustomTextureItem,
  getEffectiveSupplyPrice,
} from '../store/adminStore';
import { generateKitchenPartsList, generateKitchenHardwareList } from './kitchenManufacturing';
import { getFriendlyColorName } from './colorNames';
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
  panelCutRatePerBoard: number;
  cutAndEdgeBoardsCount: number;
  subtotalPanelCutClp: number;
  subtotalEdgeBandingServiceClp: number;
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

function resolveSupplyPrice(
  candidates: Array<SupplyItem | undefined>,
  fallbackClp: number
): number {
  for (const cand of candidates) {
    if (!cand) continue;
    const effective = getEffectiveSupplyPrice(cand);
    if (effective > 0) return effective;
  }
  return fallbackClp;
}

function resolveSupplyPriceForUnit(
  candidates: Array<SupplyItem | undefined>,
  fallbackClp: number,
  bomUnit?: string
): number {
  const bomUnitLower = (bomUnit || '').toLowerCase();
  const bomIsSingleUnit = bomUnitLower.includes('unid');

  for (const cand of candidates) {
    if (!cand) continue;
    const effective = getEffectiveSupplyPrice(cand);
    if (effective > 0) {
      const supUnitLower = (cand.unit || '').toLowerCase();
      if (bomIsSingleUnit && (supUnitLower.includes('par') || supUnitLower.includes('juego'))) {
        return Math.round(effective / 2);
      }
      return effective;
    }
  }
  return fallbackClp;
}

function resolveTextureEffectiveSheetPrice(tex: CustomTextureItem | undefined): number {
  if (!tex || !tex.priceSheetClp || tex.priceSheetClp <= 0) return 0;
  return getEffectiveSupplyPrice({
    priceClp: tex.priceSheetClp,
    isOfferActive: tex.isOfferActive,
    offerDiscountPercent: tex.offerDiscountPercent,
    offerPriceClp: tex.offerPriceClp,
    offerStockLimit: tex.offerStockLimit,
    offerExpirationDate: tex.offerExpirationDate,
    stock: tex.stock,
  });
}

function resolveEdgeBandingUnitPrice(
  thicknessMm: number,
  supplies: SupplyItem[]
): number {
  if (thicknessMm <= 0.6) {
    return resolveSupplyPrice(
      [supplies.find((s) => s.id === 'canto-pvc-05' || s.id === 'canto-pvc-45')],
      180
    );
  }
  if (thicknessMm <= 1.2) {
    return resolveSupplyPrice(
      [
        supplies.find((s) => s.id === 'canto-pvc-10'),
        supplies.find((s) => s.name.toLowerCase().includes('1.0') && s.name.toLowerCase().includes('canto')),
      ],
      380
    );
  }
  if (thicknessMm <= 1.7) {
    return resolveSupplyPrice(
      [
        supplies.find((s) => s.id === 'canto-pvc-15'),
        supplies.find((s) => s.name.toLowerCase().includes('1.5') && s.name.toLowerCase().includes('canto')),
      ],
      490
    );
  }
  return resolveSupplyPrice(
    [supplies.find((s) => s.id === 'canto-pvc-20')],
    620
  );
}

function resolveEdgeBandingServiceRate(
  thicknessMm: number,
  rates: ManufacturingRateConfig
): number {
  const rateMap = {
    ...DEFAULT_MANUFACTURING_RATES.edgeBandingServicePriceByThickness,
    ...(rates.edgeBandingServicePriceByThickness || {}),
  };
  if (thicknessMm <= 0.6) return Math.max(0, Number(rateMap['0.5']) || 0);
  if (thicknessMm <= 1.2) return Math.max(0, Number(rateMap['1.0']) || 0);
  if (thicknessMm <= 1.7) return Math.max(0, Number(rateMap['1.5']) || 0);
  return Math.max(0, Number(rateMap['2.0']) || 0);
}

function isWhiteOrBasicColor(colorVal: string, colorName: string): boolean {
  const combined = `${colorVal} ${colorName}`.toLowerCase();
  return (
    combined.includes('#ffffff') ||
    combined.includes('#fff') ||
    combined.includes('#f8fafc') ||
    combined.includes('#f1f5f9') ||
    combined.includes('#f3f4f6') ||
    combined.includes('#e5e7eb') ||
    combined.includes('blanco') ||
    combined.includes('white')
  );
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
  const useSameHplEdge = Boolean(state.hplSameMaterialEdgeBanding);
  let netPanelsAreaM2 = 0;
  let totalPartsCount = 0;
  let thinEdgeMm = 0;
  let thickEdgeMm = 0;
  let hplSameEdgeMm = 0;

  parts.forEach((p) => {
    const areaPieceM2 = (p.length * p.width * p.qty) / 1000000;
    netPanelsAreaM2 += areaPieceM2;
    totalPartsCount += p.qty;

    const edgeMm = 
      (p.edgeL1 ? p.length : 0) +
      (p.edgeL2 ? p.length : 0) +
      (p.edgeW1 ? p.width : 0) +
      (p.edgeW2 ? p.width : 0);
    const extraEdgeMm = (p.extraEdgeMeters || 0) * p.qty * 1000;
    const totalEdgeMm = (edgeMm * p.qty) + extraEdgeMm;
    const nameLower = p.name.toLowerCase();
    const isFront =
      p.materialCategory === 'doors' ||
      p.materialCategory === 'cover' ||
      ((nameLower.includes('puerta') ||
        nameLower.includes('frente') ||
        nameLower.includes('escuadra esquinero') ||
        nameLower.includes('tapa lateral') ||
        nameLower.includes('costado decorativo')) &&
        !nameLower.includes('contrafrente') &&
        !nameLower.includes('amarre') &&
        !nameLower.includes('caja'));
    if (Boolean(p.isHpl) && useSameHplEdge) {
      hplSameEdgeMm += totalEdgeMm;
    } else if (isFront) {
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
  let auxWoodPanelsCount = 0;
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
        auxWoodPanelsCount += panelsCount;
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

  // 3. COSTO DE MANUFACTURA INDUSTRIAL (Área neta melamina + cubierta auxiliar madera * tarifa de backoffice + recargo Minifix)
  const manufacturingRatePerM2 = rates.manufacturingPricePerM2 || 14500;
  const baseManufacturingClp = Math.round(netPanelsAreaM2 * manufacturingRatePerM2);

  // 4. PRE-ARMADO / ENSAMBLE EN FÁBRICA
  const cabinetsCount = cabinets.filter(
    (c) => c.type !== 'decoration' && !c.variant?.startsWith('deco_')
  ).length;
  const usesMinifixMachining =
    state.assemblyType === 'minifix' || state.drawerAssemblyType === 'minifix';
  const minifixMachiningRatePerCab = rates.minifixMachiningPrice || 0;
  const subtotalMinifixMachiningClp =
    usesMinifixMachining && minifixMachiningRatePerCab > 0 && cabinetsCount > 0
      ? cabinetsCount * minifixMachiningRatePerCab
      : 0;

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
  const buildingFloor = Math.max(1, Math.round(Number(serviceCfg.buildingFloor ?? 2) || 1));
  const floorsToClimb = Math.max(0, buildingFloor - 1);
  const accessRatePerCabinet =
    includesInstallation && serviceCfg.propertyType === 'building' && floorsToClimb > 0
      ? serviceCfg.buildingAccess === 'stairs'
        ? (rates.buildingStairsSurchargePerCabinet ?? 6500) * floorsToClimb
        : (rates.buildingElevatorSurchargePerCabinet ?? 2000)
      : 0;
  const subtotalAccessSurchargeClp = includesInstallation ? cabinetsCount * accessRatePerCabinet : 0;
  const subtotalSiteMeasurementClp =
    includesInstallation && serviceCfg.includeSiteMeasurement
      ? (rates.siteMeasurementVisitFeeClp ?? 45000)
      : 0;

  // 5. COSTO DE TABLEROS MULTI-MATERIAL / MULTI-ESPESOR (Melaminas, HPL, Balancer, Sustrato MDF y Durolac 3mm)
  const adminTextures = adminState.textures || [];
  const defaultThicknessMm = Math.round(((state.thickness && state.thickness >= 1.2) ? state.thickness : 1.8) * 10);

  const findTextureMatch = (colorVal: string, thicknessMm?: number): CustomTextureItem | undefined => {
    const colorLower = (colorVal || '').trim().toLowerCase();
    if (!colorLower) return undefined;
    const friendlyLower = getFriendlyColorName(colorVal, state.customTextures).toLowerCase();
    const exactMatches = adminTextures.filter((t) => {
      const urlL = (t.url || '').toLowerCase();
      const prevL = (t.previewUrl || '').toLowerCase();
      const idL = (t.id || '').toLowerCase();
      const nameL = (t.name || '').toLowerCase();
      return (
        urlL === colorLower ||
        prevL === colorLower ||
        idL === colorLower ||
        (friendlyLower && nameL === friendlyLower)
      );
    });
    if (exactMatches.length === 0) return undefined;
    if (thicknessMm) {
      const thickMatch = exactMatches.find((t) => t.thicknessMm && Math.round(t.thicknessMm) === Math.round(thicknessMm));
      if (thickMatch) return thickMatch;
    }
    return exactMatches[0];
  };

  interface MelamineBoardGroup {
    colorVal: string;
    colorName: string;
    thicknessMm: number;
    areaM2: number;
  }
  interface HplBoardGroup {
    colorVal: string;
    colorName: string;
    hplCutAreaM2: number;
    mdfAreaM2: number;
    hplEdgeMeters: number;
  }

  const melamineGroups: Record<string, MelamineBoardGroup> = {};
  const hplGroups: Record<string, HplBoardGroup> = {};
  const mdfSustratoByThickness: Record<number, number> = {};
  let hplBalancerCutAreaM2 = 0;
  let backsDurolacAreaM2 = 0;

  parts.forEach((p) => {
    const areaPieceM2 = (p.length * p.width * p.qty) / 1000000;
    if (areaPieceM2 <= 0) return;

    const cab = cabinets.find((c) => c.id === p.moduleId);
    const partThickMm = Math.round(p.thickness || defaultThicknessMm);
    const isBack = p.materialCategory === 'backs' || p.thickness <= 6;
    const isHpl = Boolean(p.isHpl);
    const colorVal = p.material || (p.materialCategory === 'doors' ? state.doorColor : state.structureColor) || '#ffffff';
    const colorName = getFriendlyColorName(colorVal, state.customTextures);
    const useBalancer = cab?.hplBalancer ?? state.hplBalancer ?? true;

    if (isBack) {
      backsDurolacAreaM2 += areaPieceM2;
    } else if (isHpl) {
      const hplSingleFaceM2 = (((p.length + 10) * (p.width + 10)) * p.qty) / 1000000;
      if (!hplGroups[colorVal]) {
        hplGroups[colorVal] = { colorVal, colorName, hplCutAreaM2: 0, mdfAreaM2: 0, hplEdgeMeters: 0 };
      }
      hplGroups[colorVal].hplCutAreaM2 += useBalancer ? hplSingleFaceM2 : (hplSingleFaceM2 * 2);
      hplGroups[colorVal].mdfAreaM2 += areaPieceM2;
      if (useSameHplEdge) {
        const edgeMm =
          (p.edgeL1 ? p.length : 0) +
          (p.edgeL2 ? p.length : 0) +
          (p.edgeW1 ? p.width : 0) +
          (p.edgeW2 ? p.width : 0);
        const totalEdgeMm = (edgeMm * p.qty) + ((p.extraEdgeMeters || 0) * p.qty * 1000);
        if (totalEdgeMm > 0) {
          const stripWidthMm = Math.max(21, partThickMm + 6);
          hplGroups[colorVal].hplCutAreaM2 += ((stripWidthMm + 3.2) * (totalEdgeMm * 1.10)) / 1_000_000;
          hplGroups[colorVal].hplEdgeMeters += totalEdgeMm / 1000;
        }
      }
      if (useBalancer) {
        hplBalancerCutAreaM2 += hplSingleFaceM2;
      }
      mdfSustratoByThickness[partThickMm] = (mdfSustratoByThickness[partThickMm] || 0) + areaPieceM2;
    } else {
      const key = `${colorVal}__${partThickMm}`;
      if (!melamineGroups[key]) {
        melamineGroups[key] = { colorVal, colorName, thicknessMm: partThickMm, areaM2: 0 };
      }
      melamineGroups[key].areaM2 += areaPieceM2;
    }
  });

  const boardB2BItems: B2BQuoteItem[] = [];
  let boardCountEstimated = 0;
  let subtotalMaterialsClp = 0;
  const usedMaterialLabels: string[] = [];

  // 5.1 Melaminas agrupadas por decorativo y espesor
  Object.values(melamineGroups).forEach((grp) => {
    if (grp.areaM2 <= 0) return;
    const texMatch = findTextureMatch(grp.colorVal, grp.thicknessMm);
    const sheetW = texMatch?.sheetWidthM && texMatch.sheetWidthM > 0 ? texMatch.sheetWidthM : 1.83;
    const sheetH = texMatch?.sheetHeightM && texMatch.sheetHeightM > 0 ? texMatch.sheetHeightM : 2.50;
    const sheetGrossM2 = sheetW * sheetH;
    const sheetUsefulM2 = sheetGrossM2 * 0.82;
    const qtySheets = Math.max(1, Math.ceil(grp.areaM2 / sheetUsefulM2));

    const texSupply = texMatch
      ? supplies.find((s) => s.id === `sup-${texMatch.id}` || (texMatch.code && s.code === texMatch.code))
      : undefined;
    const texDirectPrice = resolveTextureEffectiveSheetPrice(texMatch);
    const isWhite = isWhiteOrBasicColor(grp.colorVal, grp.colorName);
    const defaultSupplyId =
      grp.thicknessMm <= 16
        ? (isWhite ? 'mel-15-blanco' : 'mel-18-diseno')
        : (isWhite ? 'mel-18-blanco' : 'mel-18-diseno');
    const fallbackPrice =
      grp.thicknessMm <= 16
        ? (isWhite ? 28900 : 42900)
        : (isWhite ? 34500 : 46900);

    const supplyPrice = resolveSupplyPrice([texSupply], 0);
    const unitPriceClp =
      supplyPrice > 0
        ? supplyPrice
        : texDirectPrice > 0
          ? texDirectPrice
          : resolveSupplyPrice(
              [
                supplies.find((s) => s.id === defaultSupplyId),
                supplies.find((s) => s.category === 'melamina' && s.id.includes(`${grp.thicknessMm}`)),
                supplies.find((s) => s.category === 'melamina'),
              ],
              fallbackPrice
            );

    const groupTotalClp = qtySheets * unitPriceClp;
    boardCountEstimated += qtySheets;
    subtotalMaterialsClp += groupTotalClp;
    usedMaterialLabels.push(`Melamina ${grp.thicknessMm}mm ${grp.colorName}`);

    boardB2BItems.push({
      category: 'tableros',
      name: `Tablero Melamina ${grp.thicknessMm}mm — ${grp.colorName}`,
      detail: `${grp.areaM2.toFixed(2)} m² netos · Plancha ${sheetW.toFixed(2)}×${sheetH.toFixed(2)} m (aprox. ${qtySheets} plancha${qtySheets > 1 ? 's' : ''})`,
      qty: qtySheets,
      unit: 'Planchas',
      unitCostClp: unitPriceClp,
      totalCostClp: groupTotalClp,
    });
  });

  // 5.2 Laminados HPL por decorativo
  Object.values(hplGroups).forEach((grp) => {
    if (grp.hplCutAreaM2 <= 0) return;
    const texMatch = findTextureMatch(grp.colorVal);
    const sheetW = texMatch?.sheetWidthM && texMatch.sheetWidthM > 0 ? texMatch.sheetWidthM : 1.30;
    const sheetH = texMatch?.sheetHeightM && texMatch.sheetHeightM > 0 ? texMatch.sheetHeightM : 3.05;
    const sheetUsefulM2 = (sheetW * sheetH) * 0.85;
    const qtySheets = Math.max(1, Math.ceil(grp.hplCutAreaM2 / sheetUsefulM2));

    const texSupply = texMatch
      ? supplies.find((s) => s.id === `sup-${texMatch.id}` || (texMatch.code && s.code === texMatch.code))
      : undefined;
    const texDirectPrice = resolveTextureEffectiveSheetPrice(texMatch);
    const supplyPrice = resolveSupplyPrice([texSupply], 0);
    const unitPriceClp =
      supplyPrice > 0
        ? supplyPrice
        : texDirectPrice > 0
          ? texDirectPrice
          : resolveSupplyPrice([supplies.find((s) => s.id === 'hpl-abet-305')], 92000);

    const groupTotalClp = qtySheets * unitPriceClp;
    boardCountEstimated += qtySheets;
    subtotalMaterialsClp += groupTotalClp;
    usedMaterialLabels.push(`HPL ${grp.colorName}`);

    boardB2BItems.push({
      category: 'tableros',
      name: `Laminado HPL Alta Presión — ${grp.colorName}`,
      detail: `${grp.hplCutAreaM2.toFixed(2)} m² corte HPL (+10mm refilado${
        grp.hplEdgeMeters > 0 ? ` + tiras canto HPL ${Math.ceil(grp.hplEdgeMeters * 1.1)} ml` : ''
      }) · Plancha ${sheetW.toFixed(2)}×${sheetH.toFixed(2)} m`,
      qty: qtySheets,
      unit: 'Planchas HPL',
      unitCostClp: unitPriceClp,
      totalCostClp: groupTotalClp,
    });
  });

  // 5.3 Contrabalanceador HPL 0.9mm (cuando hplBalancer está activo)
  if (hplBalancerCutAreaM2 > 0) {
    const qtyBalancer = Math.max(1, Math.ceil(hplBalancerCutAreaM2 / (3.05 * 1.30 * 0.85)));
    const balancerPriceClp = resolveSupplyPrice(
      [
        supplies.find((s) => s.id.includes('balancer') || s.name.toLowerCase().includes('balanceador')),
      ],
      24000
    );
    const balancerTotalClp = qtyBalancer * balancerPriceClp;
    boardCountEstimated += qtyBalancer;
    subtotalMaterialsClp += balancerTotalClp;

    boardB2BItems.push({
      category: 'tableros',
      name: 'Laminado Contrabalanceador HPL Blanco (0.9mm)',
      detail: `Trascara balanceadora para ${hplBalancerCutAreaM2.toFixed(2)} m² de frentes HPL (1.30×3.05 m)`,
      qty: qtyBalancer,
      unit: 'Planchas HPL',
      unitCostClp: balancerPriceClp,
      totalCostClp: balancerTotalClp,
    });
  }

  // 5.4 Sustrato MDF Crudo para prensado HPL (por espesor)
  Object.entries(mdfSustratoByThickness).forEach(([thickStr, areaM2]) => {
    if (areaM2 <= 0) return;
    const thickMm = Number(thickStr) || defaultThicknessMm;
    const qtyMdf = Math.max(1, Math.ceil(areaM2 / (2.50 * 1.83 * 0.82)));
    const mdfPriceClp = resolveSupplyPrice(
      [
        supplies.find((s) => s.id === `mdf-sustrato-${thickMm}mm`),
        supplies.find((s) => s.id === 'mdf-sustrato-18mm'),
      ],
      thickMm <= 16 ? 25500 : 29500
    );
    const mdfTotalClp = qtyMdf * mdfPriceClp;
    boardCountEstimated += qtyMdf;
    subtotalMaterialsClp += mdfTotalClp;

    boardB2BItems.push({
      category: 'tableros',
      name: `Tablero MDF Crudo Sustrato p/ HPL (${thickMm}mm)`,
      detail: `Alma base ${thickMm}mm para aplacado HPL · ${areaM2.toFixed(2)} m² netos (1.83×2.50 m)`,
      qty: qtyMdf,
      unit: 'Planchas',
      unitCostClp: mdfPriceClp,
      totalCostClp: mdfTotalClp,
    });
  });

  // 5.5 Traseras y Fondos Durolac / HDF 3mm
  if (backsDurolacAreaM2 > 0) {
    const qtyBack = Math.max(1, Math.ceil(backsDurolacAreaM2 / (2.50 * 1.83 * 0.85)));
    const durolacPriceClp = resolveSupplyPrice(
      [supplies.find((s) => s.id === 'mdf-durolac-3mm')],
      12500
    );
    const durolacTotalClp = qtyBack * durolacPriceClp;
    boardCountEstimated += qtyBack;
    subtotalMaterialsClp += durolacTotalClp;

    boardB2BItems.push({
      category: 'tableros',
      name: 'Tablero Durolac / HDF 3mm (Traseras y Fondos)',
      detail: `Fondos ranurados y traseras 3mm · ${backsDurolacAreaM2.toFixed(2)} m² netos (1.83×2.50 m)`,
      qty: qtyBack,
      unit: 'Planchas',
      unitCostClp: durolacPriceClp,
      totalCostClp: durolacTotalClp,
    });
  }

  // Fallback defensivo si no hubo piezas (escena vacía)
  if (boardB2BItems.length === 0 && melamineNetPanelsAreaM2 > 0) {
    const qtyFallback = Math.max(1, Math.ceil(melamineNetPanelsAreaM2 / (4.57 * 0.82)));
    const unitFallback = resolveSupplyPrice(
      [supplies.find((s) => s.id === 'mel-18-blanco'), supplies.find((s) => s.category === 'melamina')],
      34500
    );
    boardCountEstimated = qtyFallback;
    subtotalMaterialsClp = qtyFallback * unitFallback;
    boardB2BItems.push({
      category: 'tableros',
      name: `Tableros Melamina ${defaultThicknessMm}mm (1.83 × 2.50 m)`,
      detail: `Cálculo para ${melamineNetPanelsAreaM2.toFixed(1)} m² netos de piezas`,
      qty: qtyFallback,
      unit: 'Planchas',
      unitCostClp: unitFallback,
      totalCostClp: subtotalMaterialsClp,
    });
  }

  // 6. COSTO DE TAPACANTOS (respetando espesores elegidos para cascos y frentes + 10% merma)
  const thinMeters = Math.round((thinEdgeMm / 1000) * 1.1);
  const thickMeters = Math.round((thickEdgeMm / 1000) * 1.1);
  const hplSameEdgeMeters = Math.round((hplSameEdgeMm / 1000) * 1.1);
  const edgeBandingTotalMeters = thinMeters + thickMeters;

  const cabEdgeThickness = state.edgeBandingThicknessCabinets ?? 1.0;
  const frontEdgeThickness = state.edgeBandingThicknessFronts ?? 1.0;
  const thinPrice = resolveEdgeBandingUnitPrice(cabEdgeThickness, supplies);
  const thickPrice = resolveEdgeBandingUnitPrice(frontEdgeThickness, supplies);

  const subtotalEdgeBandingClp = (thinMeters * thinPrice) + (thickMeters * thickPrice);

  // 6.5 RESOLUCIÓN DEL COSTO DE MANUFACTURA SEGÚN MODALIDAD DE SERVICIO
  const isCutAndEdgeMode = serviceMode === 'cut_and_edge';
  const cutAndEdgeBoardsCount = boardCountEstimated + auxWoodPanelsCount;
  const panelCutRatePerBoard = Math.max(
    0,
    Number(rates.panelCutPricePerBoard ?? DEFAULT_MANUFACTURING_RATES.panelCutPricePerBoard) || 0
  );
  const thinEdgeServiceRate = resolveEdgeBandingServiceRate(cabEdgeThickness, rates);
  const thickEdgeServiceRate = resolveEdgeBandingServiceRate(frontEdgeThickness, rates);
  const subtotalPanelCutClp = isCutAndEdgeMode
    ? Math.round(cutAndEdgeBoardsCount * panelCutRatePerBoard)
    : 0;
  const thinEdgeServiceCostClp = isCutAndEdgeMode
    ? Math.round(thinMeters * thinEdgeServiceRate)
    : 0;
  const thickEdgeServiceCostClp = isCutAndEdgeMode
    ? Math.round((thickMeters + hplSameEdgeMeters) * thickEdgeServiceRate)
    : 0;
  const subtotalEdgeBandingServiceClp = thinEdgeServiceCostClp + thickEdgeServiceCostClp;
  const subtotalManufacturingClp = isCutAndEdgeMode
    ? subtotalPanelCutClp + subtotalEdgeBandingServiceClp + subtotalMinifixMachiningClp
    : baseManufacturingClp + subtotalMinifixMachiningClp;

  // 7. COSTO DE HERRAJES & ACCESORIOS
  let subtotalHardwareClp = 0;
  const b2bHardwareItems: B2BQuoteItem[] = [];

  hardwareList.forEach((hw) => {
    const itemLower = hw.Item.toLowerCase();
    const catLower = hw.Categoria.toLowerCase();
    const detailsLower = (hw.Detalles || '').toLowerCase();
    const itemAndDetails = `${itemLower} ${detailsLower}`;

    // Los tableros, planchas, paneles de cubierta auxiliar y tiras de canto del mismo HPL se cuantifican en sus respectivas categorías
    if (
      catLower === 'tableros' ||
      itemLower.includes('plancha') ||
      catLower === 'cubierta auxiliar' ||
      itemLower.includes('canto tiras mismo laminado hpl')
    ) {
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
      unitPrice = resolveSupplyPrice([match], accSpec?.priceClp ?? 53900);
    }
    // 1. TORNILLOS Y FIJACIONES (Deben evaluarse ANTES que bisagra, corredera, pata o tirador)
    else if (itemLower.includes('tornillo') || (itemLower.includes('perno') && !itemLower.includes('minifix'))) {
      if (itemLower.includes('m4') || itemLower.includes('tirador')) {
        const match = supplies.find((s) => s.id === 'tornillo-m4x22' || s.name.toLowerCase().includes('m4'));
        unitPrice = resolveSupplyPrice([match], 35);
      } else if (itemLower.includes('3.5x16') || itemLower.includes('bisagra') || itemLower.includes('corredera') || itemLower.includes('pata') || itemLower.includes('brida')) {
        const match = supplies.find((s) => s.id === 'tornillo-35x16' || s.name.toLowerCase().includes('3.5x16'));
        unitPrice = resolveSupplyPrice([match], 18);
      } else if (itemLower.includes('4x50') || itemLower.includes('soberbio')) {
        const match = supplies.find((s) => s.id === 'tornillos-spax-50' || s.name.toLowerCase().includes('4x50'));
        unitPrice = resolveSupplyPrice([match], 45);
      } else if (itemLower.includes('4x40')) {
        const match = supplies.find((s) => s.id === 'tornillos-spax-40' || s.name.toLowerCase().includes('4x40'));
        unitPrice = resolveSupplyPrice([match], 38);
      } else if (itemLower.includes('4x30') || itemLower.includes('frente')) {
        const match = supplies.find((s) => s.id === 'tornillos-frentescajon-30' || s.name.toLowerCase().includes('4x30'));
        unitPrice = resolveSupplyPrice([match], 40);
      } else {
        const match = supplies.find((s) => s.id.includes('tornillo') || s.name.toLowerCase().includes('tornillo'));
        unitPrice = resolveSupplyPrice([match], 30);
      }
    }
    // 2. TARUGOS Y SOPORTES DE REPISA
    else if (itemLower.includes('tarugo')) {
      const match = supplies.find((s) => s.id.includes('tarugo') || s.name.toLowerCase().includes('tarugo'));
      unitPrice = resolveSupplyPrice([match], 35);
    } else if (itemLower.includes('soporte') && (itemLower.includes('repisa') || itemLower.includes('piton') || itemLower.includes('pitones'))) {
      const match =
        supplies.find((s) => s.id === 'soportes-repisa-5mm') ||
        supplies.find((s) => s.id.includes('soporte') && s.id.includes('repisa')) ||
        supplies.find((s) => s.name.toLowerCase().includes('soporte') && s.name.toLowerCase().includes('repisa') && !s.name.toLowerCase().includes('pelícano') && !s.name.toLowerCase().includes('cristal'));
      unitPrice = resolveSupplyPrice([match], 45);
    } else if (itemLower.includes('clip') || itemLower.includes('pinza')) {
      const match = supplies.find((s) => s.id.includes('clip') || s.name.toLowerCase().includes('clip'));
      unitPrice = resolveSupplyPrice([match], 180);
    }
    // 3. ACCESORIOS DE ZÓCALO Y PERFILERÍA
    else if (itemLower.includes('zócalo') || itemLower.includes('zocalo')) {
      if (itemLower.includes('perfil') || itemLower.includes('unión') || itemLower.includes('union')) {
        const match = supplies.find((s) => s.id === 'zocalo-perfil-union' || s.id.includes('union') || s.name.toLowerCase().includes('unión'));
        unitPrice = resolveSupplyPrice([match], 450);
      } else if (itemLower.includes('conector') || itemLower.includes('esquinero')) {
        const match = supplies.find((s) => s.id === 'zocalo-conector-esquinero' || s.id.includes('esquinero') || s.name.toLowerCase().includes('esquinero'));
        unitPrice = resolveSupplyPrice([match], 450);
      } else if (itemLower.includes('terminal') || itemLower.includes('tapa final')) {
        const match = supplies.find((s) => s.id === 'zocalo-terminal-tapa' || s.id.includes('terminal') || s.name.toLowerCase().includes('terminal'));
        unitPrice = resolveSupplyPrice([match], 450);
      } else {
        // Excluir patas que incluyan clip zócalo en el nombre para tomar la tira de zócalo real
        let specificMatch: SupplyItem | undefined;
        const isNegro = itemAndDetails.includes('negro') || itemAndDetails.includes('black');
        const is150 = itemAndDetails.includes('150') || itemAndDetails.includes('15cm') || itemAndDetails.includes('15 cm');
        const is120 = itemAndDetails.includes('120') || itemAndDetails.includes('12cm') || itemAndDetails.includes('12 cm');
        if (is150) {
          specificMatch = supplies.find((s) => s.id === (isNegro ? 'zocalo-negro-150-3m' : 'zocalo-alu-150-3m'));
        } else if (is120) {
          specificMatch = supplies.find((s) => s.id === (isNegro ? 'zocalo-negro-120-3m' : 'zocalo-alu-120-3m'));
        } else {
          specificMatch = supplies.find((s) => s.id === (isNegro ? 'zocalo-negro-100-3m' : 'zocalo-alu-100-3m'));
        }
        const genericMatch = supplies.find((s) => s.id === 'zocalo-aluminio-3m' || (s.name.toLowerCase().includes('zócalo') && !s.name.toLowerCase().includes('pata')));
        const fallbackSocle = is150 ? (isNegro ? 15900 : 14500) : (isNegro ? 13900 : 12500);
        unitPrice = resolveSupplyPrice([specificMatch, genericMatch], fallbackSocle);
      }
    }
    // 4. PERFILERÍA GOLA (Excluir antes de tiradores generales)
    else if (catLower.includes('gola') || itemLower.includes('gola')) {
      if (itemLower.includes('escuadra')) {
        const match = supplies.find((s) => s.id === 'gola-escuadra-fijacion');
        unitPrice = resolveSupplyPrice([match], 350);
      } else if (itemLower.includes('esquinero') || itemLower.includes('conector')) {
        const match = supplies.find((s) => s.id === 'gola-conector-esquinero-90');
        unitPrice = resolveSupplyPrice([match], 1200);
      } else if (itemLower.includes('intermedio') || itemLower.includes('x176') || itemLower.includes('"c"')) {
        const match = supplies.find((s) => s.id === 'gola-perfil-c-3m');
        unitPrice = resolveSupplyPrice([match], 18500);
      } else {
        const match = supplies.find((s) => s.id === 'gola-perfil-l-3m');
        unitPrice = resolveSupplyPrice([match], 16500);
      }
    }
    // 5. SISTEMAS ELEVABLES Y PISTONES A GAS
    else if (itemLower.includes('pistón') || itemLower.includes('piston') || itemLower.includes('elevador') || itemLower.includes('free flap') || itemLower.includes('aventos')) {
      if (itemLower.includes('free flap') || itemLower.includes('free fold') || itemLower.includes('häfele')) {
        const match = supplies.find((s) => s.id === 'sistema-elevable-hafele-free');
        unitPrice = resolveSupplyPrice([match], 38000);
      } else if (itemLower.includes('60n') || itemLower.includes('60 n')) {
        const match = supplies.find((s) => s.id === 'piston-gas-elevador-60n');
        unitPrice = resolveSupplyPrice([match, supplies.find((s) => s.id === 'piston-gas-elevador-100n')], 3200);
      } else if (itemLower.includes('80n') || itemLower.includes('80 n')) {
        const match = supplies.find((s) => s.id === 'piston-gas-elevador-80n');
        unitPrice = resolveSupplyPrice([match, supplies.find((s) => s.id === 'piston-gas-elevador-100n')], 3400);
      } else if (itemLower.includes('120n') || itemLower.includes('120 n')) {
        const match = supplies.find((s) => s.id === 'piston-gas-elevador-120n');
        unitPrice = resolveSupplyPrice([match, supplies.find((s) => s.id === 'piston-gas-elevador-100n')], 3800);
      } else {
        const match = supplies.find((s) => s.id === 'piston-gas-elevador-100n');
        unitPrice = resolveSupplyPrice([match], 3500);
      }
    }
    // 6. COLGADORES Y RIELES AÉREOS
    else if (itemLower.includes('colgador')) {
      const match = supplies.find((s) => s.id.includes('colgador') || s.name.toLowerCase().includes('colgador'));
      unitPrice = resolveSupplyPrice([match], 2400);
    } else if (itemLower.includes('riel') && itemLower.includes('suspensión')) {
      const match = supplies.find((s) => s.id.includes('riel') || s.name.toLowerCase().includes('riel'));
      unitPrice = resolveSupplyPrice([match], 3500);
    }
    // 7. ACCESORIOS DE CLÓSET Y VENTILACIÓN
    else if (itemLower.includes('barra de colgar') || itemLower.includes('tubo ovalado') || itemLower.includes('barra ovalada')) {
      const match = supplies.find((s) => s.id === 'closet-barra-ovalada-3m');
      unitPrice = resolveSupplyPrice([match], 6900);
    } else if (itemLower.includes('brida') || (itemLower.includes('soporte') && itemLower.includes('barra'))) {
      const match = supplies.find((s) => s.id === 'closet-brida-lateral');
      unitPrice = resolveSupplyPrice([match], 850);
    } else if (itemLower.includes('rejilla') && itemLower.includes('ventilación')) {
      const match = supplies.find((s) => s.id === 'rejilla-ventilacion-aluminio');
      unitPrice = resolveSupplyPrice([match], 4800);
    }
    // 8. INSUMOS VARIOS
    else if (itemLower.includes('adhesivo')) {
      const match = supplies.find((s) => s.id.includes('adhesivo') || s.name.toLowerCase().includes('adhesivo'));
      unitPrice = resolveSupplyPrice([match], 8900);
    } else if (itemLower.includes('tapas adhesivas') || itemLower.includes('tapa-tornillos') || itemLower.includes('embellecedora')) {
      const match = supplies.find((s) => s.id.includes('tapas-adhesivas') || s.name.toLowerCase().includes('tapas adhesivas'));
      unitPrice = resolveSupplyPrice([match], 25);
    }
    // 9. BISAGRAS (Especiales y Estándar — normalizando Par vs Unidades)
    else if (itemLower.includes('bisagra') || catLower.includes('bisagra')) {
      if (itemLower.includes('155') || itemLower.includes('codo cero') || itemLower.includes('gavetero')) {
        const match = supplies.find((s) => s.id === 'bisagra-155-codo-cero');
        unitPrice = resolveSupplyPriceForUnit([match], 6500, hw.Unidad);
      } else if (itemLower.includes('bi-fold') || itemLower.includes('bifold') || itemLower.includes('plegable')) {
        const match = supplies.find((s) => s.id === 'bisagra-bifold-rincon');
        unitPrice = resolveSupplyPriceForUnit([match], 7200, hw.Unidad);
      } else if (itemLower.includes('gran ángulo') || itemLower.includes('gran angulo') || itemLower.includes('170') || itemLower.includes('165')) {
        const match = supplies.find((s) => s.id === 'bisagra-gran-angulo-170');
        unitPrice = resolveSupplyPriceForUnit([match], 7800, hw.Unidad);
      } else if (itemLower.includes('semicurva') || itemLower.includes('codo 9') || itemLower.includes('codo9')) {
        const match = supplies.find((s) => s.id === 'bisagra-semicurva-110');
        unitPrice = resolveSupplyPriceForUnit([match], 2950, hw.Unidad);
      } else if (itemLower.includes('curva') || itemLower.includes('codo 18') || itemLower.includes('codo18') || itemLower.includes('embutida')) {
        const match = supplies.find((s) => s.id === 'bisagra-curva-110');
        unitPrice = resolveSupplyPriceForUnit([match], 3100, hw.Unidad);
      } else {
        const match = supplies.find((s) => s.id === 'bisagra-cierre-suave' || s.id.includes('bisagra') || s.name.toLowerCase().includes('bisagra'));
        unitPrice = resolveSupplyPriceForUnit([match], 1600, hw.Unidad);
      }
    }
    // 10. CORREDERAS (Por largo nominal y ocultas — prioridad precio admin específico → genérico → fallback)
    else if (itemLower.includes('corredera') || catLower.includes('corredera')) {
      const lenMatch = itemLower.match(/(\d+)\s*mm/);
      const len = lenMatch ? lenMatch[1] : null;

      if (itemLower.includes('oculta') || itemLower.includes('tandem') || itemLower.includes('matrix')) {
        const exactMatch = len ? supplies.find((s) => s.id === `corr-oculta-${len}`) : undefined;
        const genericMatch = supplies.find((s) => s.id === 'corr-oculta-soft');
        unitPrice = resolveSupplyPrice([exactMatch, genericMatch], 18500);
      } else {
        const exactMatch = len ? supplies.find((s) => s.id === `corr-tel-${len}`) : undefined;
        const genericMatch = supplies.find((s) => s.id === 'corredera-telescopica-soft' || (s.id.includes('corredera') && s.priceClp > 0));
        unitPrice = resolveSupplyPrice([exactMatch, genericMatch], 8900);
      }
    }
    // 11. PATAS REGULABLES
    else if (itemLower.includes('pata') || itemLower.includes('nivelador')) {
      if (itemAndDetails.includes('60mm') || itemAndDetails.includes('60 mm') || itemAndDetails.includes('80mm')) {
        const match = supplies.find((s) => s.id === 'patas-regulables-60');
        unitPrice = resolveSupplyPrice([match, supplies.find((s) => s.id === 'patas-regulables-100')], 750);
      } else if (itemAndDetails.includes('150') || itemAndDetails.includes('15cm') || itemAndDetails.includes('15 cm') || itemAndDetails.includes('180')) {
        const match = supplies.find((s) => s.id === 'patas-regulables-150');
        unitPrice = resolveSupplyPrice([match, supplies.find((s) => s.id === 'patas-regulables-100')], 950);
      } else {
        const match = supplies.find((s) => s.id === 'patas-regulables-100' || s.id.includes('pata') || s.name.toLowerCase().includes('pata'));
        unitPrice = resolveSupplyPrice([match], 850);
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

      const exactLenMatch = modelKey && len ? supplies.find((s) => s.id === `tirador-${modelKey}-${len}`) : undefined;
      const modelMatch = modelKey ? supplies.find((s) => s.id === `tirador-${modelKey}`) : undefined;
      const genericMatch = supplies.find((s) => (s.id.includes('tirador') || s.name.toLowerCase().includes('tirador')) && s.priceClp > 0);

      const defaultFallback = modelKey === 'forza' ? 4800
        : modelKey === 'ce' ? 5200
        : modelKey === 'madrid' ? 4500
        : modelKey === 'balin' ? 3200
        : modelKey === 'denver' ? 5800
        : modelKey === 'berlin' ? 3600
        : modelKey === 'oslo' ? 4900
        : 4500;

      unitPrice = resolveSupplyPrice([exactLenMatch, modelMatch, genericMatch], defaultFallback);
    }
    // 13. MINIFIX Y TARUGOS
    else if (itemLower.includes('minifix')) {
      const match = supplies.find((s) => s.id.includes('minifix') || s.name.toLowerCase().includes('minifix'));
      unitPrice = resolveSupplyPrice([match], 290);
    }
    // 14. ELECTRODOMÉSTICOS Y EQUIPAMIENTO INTEGRADO
    else if (catLower.includes('equipamiento') || itemLower.includes('horno') || itemLower.includes('microondas') || itemLower.includes('campana') || itemLower.includes('lavavajillas') || itemLower.includes('refrigerador') || itemLower.includes('cocina fdv')) {
      if (itemLower.includes('horno')) {
        const match = supplies.find((s) => s.id === 'elec-horno-emp-60');
        unitPrice = resolveSupplyPrice([match], 289000);
      } else if (itemLower.includes('microondas') && (itemLower.includes('portátil') || itemLower.includes('portatil') || itemLower.includes('sobremesa'))) {
        const match = supplies.find((s) => s.id === 'elec-micro-portatil');
        unitPrice = resolveSupplyPrice([match], 89000);
      } else if (itemLower.includes('microondas')) {
        const match = supplies.find((s) => s.id === 'elec-micro-emp-38');
        unitPrice = resolveSupplyPrice([match], 199000);
      } else if (itemLower.includes('neu flow') || itemLower.includes('kubli')) {
        const match = supplies.find((s) => s.id === 'elec-campana-neuflow-60');
        unitPrice = resolveSupplyPrice([match], 99000);
      } else if (itemLower.includes('conic') || itemLower.includes('campana')) {
        const match = supplies.find((s) => s.id === 'elec-campana-conic-90');
        unitPrice = resolveSupplyPrice([match], 229000);
      } else if (itemLower.includes('lavavajillas')) {
        const match = supplies.find((s) => s.id === 'elec-lavavajillas-12c');
        unitPrice = resolveSupplyPrice([match], 389000);
      } else if (itemLower.includes('refrigerador')) {
        const match = supplies.find((s) => s.id === 'elec-refrigerador-sbs');
        unitPrice = resolveSupplyPrice([match], 799000);
      } else if (itemLower.includes('cocina')) {
        const match = supplies.find((s) => s.id === 'elec-cocina-unique-90');
        unitPrice = resolveSupplyPrice([match], 849000);
      } else {
        const match = supplies.find((s) => s.name.toLowerCase().includes(itemLower) || itemLower.includes(s.name.toLowerCase()));
        unitPrice = resolveSupplyPrice([match], 150000);
      }
    }
    // 14.5 ÁNGULOS Y SOPORTES DE CUBIERTA AUXILIAR
    else if (itemLower.includes('ángulo metálico') || itemLower.includes('angulo metalico')) {
      const match = supplies.find((s) => s.id === 'angulo-fijacion-cubierta-aux');
      unitPrice = resolveSupplyPrice([match], 6900);
    } else if (itemLower.includes('marco metálico apoyo') || itemLower.includes('marco metalico apoyo')) {
      const match = supplies.find((s) => s.id.includes('marco-metalico') || s.name.toLowerCase().includes('marco metálico'));
      unitPrice = resolveSupplyPrice([match], 65000);
    }
    // 15. COINCIDENCIA POR DEFECTO EN CATÁLOGO GENERAL
    else {
      const match = supplies.find((s) => s.name.toLowerCase().includes(itemLower) || itemLower.includes(s.name.toLowerCase()));
      unitPrice = resolveSupplyPrice([match], 1800);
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
  const b2bManufacturingItems: B2BQuoteItem[] = [];
  if (isCutAndEdgeMode) {
    if (cutAndEdgeBoardsCount > 0) {
      b2bManufacturingItems.push({
        category: 'manufactura',
        name: 'Servicio de Corte por Placa',
        detail:
          auxWoodPanelsCount > 0
            ? `${cutAndEdgeBoardsCount} placa${cutAndEdgeBoardsCount === 1 ? '' : 's'} (${boardCountEstimated} tableros + ${auxWoodPanelsCount} panel(es) cubierta auxiliar) a $${panelCutRatePerBoard.toLocaleString('es-CL')}/placa`
            : `${cutAndEdgeBoardsCount} placa${cutAndEdgeBoardsCount === 1 ? '' : 's'} a $${panelCutRatePerBoard.toLocaleString('es-CL')}/placa`,
        qty: cutAndEdgeBoardsCount,
        unit: 'Placas',
        unitCostClp: panelCutRatePerBoard,
        totalCostClp: subtotalPanelCutClp,
      });
    }

    const thickServiceMeters = thickMeters + hplSameEdgeMeters;
    const totalServiceEdgeMeters = thinMeters + thickServiceMeters;
    if (Math.abs(cabEdgeThickness - frontEdgeThickness) < 0.01) {
      if (totalServiceEdgeMeters > 0) {
        b2bManufacturingItems.push({
          category: 'manufactura',
          name: `Servicio de Enchapado de Tapacanto (${cabEdgeThickness.toFixed(1)} mm)`,
          detail: `${thinMeters} ml cascos + ${thickMeters} ml frentes PVC${hplSameEdgeMeters > 0 ? ` + ${hplSameEdgeMeters} ml tiras HPL` : ''} (+10% merma) a $${thinEdgeServiceRate.toLocaleString('es-CL')}/ml`,
          qty: totalServiceEdgeMeters,
          unit: 'ml',
          unitCostClp: thinEdgeServiceRate,
          totalCostClp: subtotalEdgeBandingServiceClp,
        });
      }
    } else {
      if (thinMeters > 0) {
        b2bManufacturingItems.push({
          category: 'manufactura',
          name: `Servicio de Enchapado de Tapacanto (${cabEdgeThickness.toFixed(1)} mm — Cascos)`,
          detail: `Enchapado estructura y cascos (+10% merma) a $${thinEdgeServiceRate.toLocaleString('es-CL')}/ml`,
          qty: thinMeters,
          unit: 'ml',
          unitCostClp: thinEdgeServiceRate,
          totalCostClp: thinEdgeServiceCostClp,
        });
      }
      if (thickServiceMeters > 0) {
        b2bManufacturingItems.push({
          category: 'manufactura',
          name: `Servicio de Enchapado de Tapacanto (${frontEdgeThickness.toFixed(1)} mm — Frentes)`,
          detail: `Enchapado puertas y frentes${hplSameEdgeMeters > 0 ? ` (incluye ${hplSameEdgeMeters} ml tiras mismo HPL)` : ''} (+10% merma) a $${thickEdgeServiceRate.toLocaleString('es-CL')}/ml`,
          qty: thickServiceMeters,
          unit: 'ml',
          unitCostClp: thickEdgeServiceRate,
          totalCostClp: thickEdgeServiceCostClp,
        });
      }
    }
  } else {
    b2bManufacturingItems.push({
      category: 'manufactura',
      name: 'Servicio de Manufactura CNC, Corte & Canteado',
      detail:
        auxWoodTotalAreaM2 > 0
          ? `${netPanelsAreaM2.toFixed(2)} m² de paneles netos manufacturados (${melamineNetPanelsAreaM2.toFixed(1)} m² tableros + ${auxWoodTotalAreaM2.toFixed(2)} m² cubierta auxiliar madera) a $${manufacturingRatePerM2.toLocaleString('es-CL')}/m²`
          : `${netPanelsAreaM2.toFixed(1)} m² de paneles netos manufacturados (sin mermas) a $${manufacturingRatePerM2.toLocaleString('es-CL')}/m²`,
      qty: netPanelsAreaM2,
      unit: 'm² neto',
      unitCostClp: manufacturingRatePerM2,
      totalCostClp: baseManufacturingClp,
    });
  }

  const b2bItems: B2BQuoteItem[] = [
    ...boardB2BItems,
    {
      category: 'tapacantos',
      name: `Tapacantos PVC (${cabEdgeThickness.toFixed(2)} mm cascos / ${frontEdgeThickness.toFixed(2)} mm frentes)`,
      detail: `${thinMeters}m canto casco (${cabEdgeThickness.toFixed(2)}mm) + ${thickMeters}m canto frentes (${frontEdgeThickness.toFixed(2)}mm)`,
      qty: edgeBandingTotalMeters,
      unit: 'Metros',
      unitCostClp: Math.round(subtotalEdgeBandingClp / Math.max(1, edgeBandingTotalMeters)),
      totalCostClp: subtotalEdgeBandingClp,
    },
    ...b2bHardwareItems,
    ...b2bManufacturingItems,
  ];

  if (subtotalMinifixMachiningClp > 0) {
    b2bItems.push({
      category: 'manufactura',
      name: 'Mecanizado CNC Sistema Minifix / Excéntricas',
      detail: `Perforación de precisión para unión oculta en ${cabinetsCount} módulos (${state.assemblyType === 'minifix' ? 'cascos' : ''}${state.assemblyType === 'minifix' && state.drawerAssemblyType === 'minifix' ? ' y ' : ''}${state.drawerAssemblyType === 'minifix' ? 'cajones' : ''})`,
      qty: cabinetsCount,
      unit: 'Módulos',
      unitCostClp: minifixMachiningRatePerCab,
      totalCostClp: subtotalMinifixMachiningClp,
    });
  }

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
      detail:
        serviceCfg.buildingAccess === 'stairs'
          ? `Subida de ${cabinetsCount} módulos por escalera (Piso ${buildingFloor} · ${floorsToClimb} ${floorsToClimb === 1 ? 'piso subido' : 'pisos subidos'})`
          : `Subida de ${cabinetsCount} módulos (Piso ${buildingFloor})`,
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
        const effSupPrice = getEffectiveSupplyPrice(sup);
        const itemCost = reqQty * effSupPrice;
        subtotalDecorationClp += itemCost;

        b2bItems.push({
          category: 'decoracion',
          name: `Piso: ${sup.name} (${z.name})`,
          detail: `${zoneM2.toFixed(1)} m² de superficie (${reqQty} ${sup.unitFormat || 'cajas'})`,
          qty: reqQty,
          unit: sup.unitFormat || 'Cajas',
          unitCostClp: effSupPrice,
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
        const effSupPrice = getEffectiveSupplyPrice(sup);
        const itemCost = reqQty * effSupPrice;
        subtotalDecorationClp += itemCost;

        const unitLabel = sup.unitFormat || 'galón';
        const detailStr = `${totalM2Rounded} m² totales de muro (${groupData.wallCount} muro${groupData.wallCount > 1 ? 's' : ''}) • Rinde ${coverage} m²/${unitLabel}`;

        b2bItems.push({
          category: 'decoracion',
          name: `Pintura / Muros: ${sup.name}`,
          detail: detailStr,
          qty: reqQty,
          unit: unitLabel,
          unitCostClp: effSupPrice,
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
      const effSupPrice = getEffectiveSupplyPrice(sup);
      const itemCost = it.count * effSupPrice;
      subtotalDecorationClp += itemCost;

      b2bItems.push({
        category: 'decoracion',
        name: `${it.catLabel}: ${sup.name}`,
        detail: `Remodelación (${it.count} ${sup.unitFormat || 'unid.'})`,
        qty: it.count,
        unit: sup.unitFormat || 'Unid.',
        unitCostClp: effSupPrice,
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

  const uniqueMaterialSummary = Array.from(new Set(usedMaterialLabels)).slice(0, 4).join(', ');
  const assemblySummaryLabel =
    state.assemblyType === 'minifix' ? 'sistema oculto Minifix + tarugos' : 'ensamble industrial con tornillería Spax';
  const hwBrandSummary = state.drawerHardware === 'Hafele' ? 'Häfele' : 'Provelcar';

  const clientItems: ClientQuoteItem[] = [
    {
      id: 'pvp-1',
      category: 'Mobiliario a Medida',
      title: 'Muebles de Cocina Integrados (Bases, Murales & Columnas)',
      description: `Fabricación integral de ${cabinetsCount} módulos (${netPanelsAreaM2.toFixed(1)} m² de paneles${uniqueMaterialSummary ? `: ${uniqueMaterialSummary}` : ''}). Canteado PVC (${cabEdgeThickness.toFixed(2)}mm/${frontEdgeThickness.toFixed(2)}mm) y ${assemblySummaryLabel}.`,
      totalClp: basePvpMaterialsAndMfg,
    },
    {
      id: 'pvp-2',
      category: 'Herrajes Europeos',
      title: `Sistemas de Movimiento ${hwBrandSummary}, Correderas y Bisagras Soft-Close`,
      description: `Herrajes técnicos ${hwBrandSummary} con amortiguación integrada, sistemas de cajón de extracción suave, patas regulables y accesorios de ${assemblySummaryLabel}.`,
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
    panelCutRatePerBoard,
    cutAndEdgeBoardsCount,
    subtotalPanelCutClp,
    subtotalEdgeBandingServiceClp,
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
