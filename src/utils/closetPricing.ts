import { useStore } from '../store';
import {
  useAdminStore,
  SupplyItem,
  CustomTextureItem,
  getEffectiveSupplyPrice,
} from '../store/adminStore';
import {
  ManufacturingData,
  generatePartsList,
  generateHardwareList,
} from './manufacturing';
import { getFriendlyColorName } from './colorNames';

export interface ClosetQuoteLineItem {
  category: 'tableros' | 'tapacantos' | 'herrajes' | 'manufactura';
  name: string;
  detail: string;
  qty: number;
  unit: string;
  unitCostClp: number;
  totalCostClp: number;
}

export interface ClosetDualQuoteCalculation {
  netPanelsAreaM2: number;
  partsCount: number;
  modulesCount: number;
  boardCountEstimated: number;
  edgeBandingTotalMeters: number;
  b2bItems: ClosetQuoteLineItem[];
  subtotalMaterialsClp: number;
  subtotalEdgeBandingClp: number;
  subtotalHardwareClp: number;
  subtotalManufacturingClp: number;
  totalB2BNetoClp: number;
  ivaB2BClp: number;
  totalB2BBrutoClp: number;
  designerMarginPercent: number;
  totalPvpNetoClp: number;
  ivaPvpClp: number;
  totalPvpBrutoClp: number;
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

function resolveEdgeUnitPrice(thicknessMm: number, supplies: SupplyItem[]): number {
  if (thicknessMm <= 0.6) {
    return resolveSupplyPrice([supplies.find((s) => s.id === 'canto-pvc-05' || s.id === 'canto-pvc-45')], 180);
  }
  if (thicknessMm <= 1.2) {
    return resolveSupplyPrice([supplies.find((s) => s.id === 'canto-pvc-10')], 380);
  }
  if (thicknessMm <= 1.7) {
    return resolveSupplyPrice([supplies.find((s) => s.id === 'canto-pvc-15')], 490);
  }
  return resolveSupplyPrice([supplies.find((s) => s.id === 'canto-pvc-20')], 620);
}

function isWhiteColor(colorVal: string, colorName: string): boolean {
  const c = `${colorVal} ${colorName}`.toLowerCase();
  return (
    c.includes('#ffffff') ||
    c.includes('#fff') ||
    c.includes('#f8fafc') ||
    c.includes('#f3f4f6') ||
    c.includes('#e5e7eb') ||
    c.includes('blanco') ||
    c.includes('white')
  );
}

export function calculateClosetDualQuote(
  overrideData?: Partial<ManufacturingData>,
  customMarginPercent?: number
): ClosetDualQuoteCalculation {
  const storeState = useStore.getState();
  const adminState = useAdminStore.getState();
  const supplies = adminState.supplies || [];
  const adminTextures = adminState.textures || [];
  const rates = adminState.manufacturingRates;

  const data: ManufacturingData = {
    height: overrideData?.height ?? storeState.height,
    depth: overrideData?.depth ?? storeState.depth,
    thickness:
      overrideData?.thickness !== undefined
        ? (overrideData.thickness > 5 ? Number((overrideData.thickness / 10).toFixed(2)) : overrideData.thickness)
        : storeState.thickness,
    showTopWall: overrideData?.showTopWall ?? storeState.showTopWall,
    showBottomWall: overrideData?.showBottomWall ?? storeState.showBottomWall,
    showLeftWall: overrideData?.showLeftWall ?? storeState.showLeftWall,
    showRightWall: overrideData?.showRightWall ?? storeState.showRightWall,
    showBackWall: overrideData?.showBackWall ?? storeState.showBackWall,
    showSocle: overrideData?.showSocle ?? storeState.showSocle,
    showLegs: overrideData?.showLegs ?? storeState.showLegs,
    structureMaterial: overrideData?.structureMaterial ?? storeState.structureMaterial,
    structureColor: overrideData?.structureColor ?? storeState.structureColor,
    doorMaterial: overrideData?.doorMaterial ?? storeState.doorMaterial,
    doorColor: overrideData?.doorColor ?? storeState.doorColor,
    drawerFrontMaterial: overrideData?.drawerFrontMaterial ?? storeState.drawerFrontMaterial,
    drawerFrontColor: overrideData?.drawerFrontColor ?? storeState.drawerFrontColor,
    drawerInnerMaterial: overrideData?.drawerInnerMaterial ?? storeState.drawerInnerMaterial,
    drawerInnerColor: overrideData?.drawerInnerColor ?? storeState.drawerInnerColor,
    shelfMaterial: overrideData?.shelfMaterial ?? storeState.shelfMaterial,
    shelfColor: overrideData?.shelfColor ?? storeState.shelfColor,
    socleMaterial: overrideData?.socleMaterial ?? storeState.socleMaterial,
    socleColor: overrideData?.socleColor ?? storeState.socleColor,
    backColor: overrideData?.backColor ?? storeState.backColor,
    backMaterial: overrideData?.backMaterial ?? storeState.backMaterial,
    backThickness: overrideData?.backThickness ?? storeState.backThickness,
    drawerBottomMaterial: overrideData?.drawerBottomMaterial ?? storeState.drawerBottomMaterial,
    hplBalancer: overrideData?.hplBalancer ?? storeState.hplBalancer,
    edgeBandingThicknessCabinets: overrideData?.edgeBandingThicknessCabinets ?? storeState.edgeBandingThicknessCabinets,
    edgeBandingThicknessFronts: overrideData?.edgeBandingThicknessFronts ?? storeState.edgeBandingThicknessFronts,
    drawerHardware: overrideData?.drawerHardware ?? storeState.drawerHardware,
    assemblyType: overrideData?.assemblyType ?? storeState.assemblyType,
    drawerAssemblyType: overrideData?.drawerAssemblyType ?? storeState.drawerAssemblyType,
    customTextures: overrideData?.customTextures ?? storeState.customTextures,
    modules: overrideData?.modules ?? storeState.modules,
  };

  const parts = generatePartsList(data).filter((p) => p.material !== 'Tubo Metálico Ovalado');
  const hardwareList = generateHardwareList(data);
  const defaultThickMm = Math.round(((data.thickness && data.thickness >= 1.2) ? data.thickness : 1.8) * 10);

  const findTextureMatch = (colorVal: string, thicknessMm?: number): CustomTextureItem | undefined => {
    const colorLower = (colorVal || '').trim().toLowerCase();
    if (!colorLower) return undefined;
    const friendlyLower = getFriendlyColorName(colorVal, data.customTextures).toLowerCase();
    const matches = adminTextures.filter((t) => {
      const urlL = (t.url || '').toLowerCase();
      const prevL = (t.previewUrl || '').toLowerCase();
      const idL = (t.id || '').toLowerCase();
      const nameL = (t.name || '').toLowerCase();
      return urlL === colorLower || prevL === colorLower || idL === colorLower || (friendlyLower && nameL === friendlyLower);
    });
    if (matches.length === 0) return undefined;
    if (thicknessMm) {
      const exact = matches.find((t) => t.thicknessMm && Math.round(t.thicknessMm) === Math.round(thicknessMm));
      if (exact) return exact;
    }
    return matches[0];
  };

  const melamineGroups: Record<string, { colorVal: string; colorName: string; thicknessMm: number; areaM2: number }> = {};
  const hplGroups: Record<string, { colorVal: string; colorName: string; hplCutAreaM2: number; mdfAreaM2: number }> = {};
  const mdfByThickness: Record<number, number> = {};
  let balancerAreaM2 = 0;
  let backsAreaM2 = 0;
  let netPanelsAreaM2 = 0;
  let totalPartsCount = 0;
  let thinEdgeMm = 0;
  let thickEdgeMm = 0;

  parts.forEach((p) => {
    const areaM2 = (p.length * p.width * p.qty) / 1000000;
    if (areaM2 <= 0) return;
    netPanelsAreaM2 += areaM2;
    totalPartsCount += p.qty;

    const edgeMm =
      ((p.edgeL1 ? p.length : 0) +
        (p.edgeL2 ? p.length : 0) +
        (p.edgeW1 ? p.width : 0) +
        (p.edgeW2 ? p.width : 0)) * p.qty;
    const isFront = p.materialCategory === 'doors' || p.materialCategory === 'cover';
    if (isFront) thickEdgeMm += edgeMm;
    else thinEdgeMm += edgeMm;

    const mod = data.modules.find((m) => m.id === p.moduleId);
    const useBalancer = mod?.overrides?.hplBalancer ?? data.hplBalancer ?? true;
    const partThickMm = Math.round(p.thickness || defaultThickMm);
    const isBack = p.materialCategory === 'backs' || p.thickness <= 6;
    const colorVal = p.material || data.structureColor || '#FFFFFF';
    const colorName = getFriendlyColorName(colorVal, data.customTextures);

    if (isBack) {
      backsAreaM2 += areaM2;
    } else if (p.isHpl) {
      const singleFaceM2 = (((p.length + 20) * (p.width + 20)) * p.qty) / 1000000;
      if (!hplGroups[colorVal]) {
        hplGroups[colorVal] = { colorVal, colorName, hplCutAreaM2: 0, mdfAreaM2: 0 };
      }
      hplGroups[colorVal].hplCutAreaM2 += useBalancer ? singleFaceM2 : (singleFaceM2 * 2);
      hplGroups[colorVal].mdfAreaM2 += areaM2;
      if (useBalancer) balancerAreaM2 += singleFaceM2;
      mdfByThickness[partThickMm] = (mdfByThickness[partThickMm] || 0) + areaM2;
    } else {
      const key = `${colorVal}__${partThickMm}`;
      if (!melamineGroups[key]) {
        melamineGroups[key] = { colorVal, colorName, thicknessMm: partThickMm, areaM2: 0 };
      }
      melamineGroups[key].areaM2 += areaM2;
    }
  });

  netPanelsAreaM2 = Math.round(netPanelsAreaM2 * 100) / 100;

  const b2bItems: ClosetQuoteLineItem[] = [];
  let boardCountEstimated = 0;
  let subtotalMaterialsClp = 0;

  Object.values(melamineGroups).forEach((grp) => {
    const texMatch = findTextureMatch(grp.colorVal, grp.thicknessMm);
    const sheetW = texMatch?.sheetWidthM && texMatch.sheetWidthM > 0 ? texMatch.sheetWidthM : 1.83;
    const sheetH = texMatch?.sheetHeightM && texMatch.sheetHeightM > 0 ? texMatch.sheetHeightM : 2.50;
    const qtySheets = Math.max(1, Math.ceil(grp.areaM2 / (sheetW * sheetH * 0.82)));
    const texSupply = texMatch
      ? supplies.find((s) => s.id === `sup-${texMatch.id}` || (texMatch.code && s.code === texMatch.code))
      : undefined;
    const texDirectPrice = resolveTextureEffectiveSheetPrice(texMatch);
    const white = isWhiteColor(grp.colorVal, grp.colorName);
    const defaultId = grp.thicknessMm <= 16 ? (white ? 'mel-15-blanco' : 'mel-18-diseno') : (white ? 'mel-18-blanco' : 'mel-18-diseno');
    const fallback = grp.thicknessMm <= 16 ? (white ? 28900 : 42900) : (white ? 34500 : 46900);
    const supPrice = resolveSupplyPrice([texSupply], 0);
    const unitPrice =
      supPrice > 0
        ? supPrice
        : texDirectPrice > 0
          ? texDirectPrice
          : resolveSupplyPrice([supplies.find((s) => s.id === defaultId), supplies.find((s) => s.category === 'melamina')], fallback);

    const totalCostClp = qtySheets * unitPrice;
    boardCountEstimated += qtySheets;
    subtotalMaterialsClp += totalCostClp;
    b2bItems.push({
      category: 'tableros',
      name: `Tablero Melamina ${grp.thicknessMm}mm — ${grp.colorName}`,
      detail: `${grp.areaM2.toFixed(2)} m² netos · Plancha ${sheetW.toFixed(2)}×${sheetH.toFixed(2)} m`,
      qty: qtySheets,
      unit: 'Planchas',
      unitCostClp: unitPrice,
      totalCostClp,
    });
  });

  Object.values(hplGroups).forEach((grp) => {
    const texMatch = findTextureMatch(grp.colorVal);
    const sheetW = texMatch?.sheetWidthM && texMatch.sheetWidthM > 0 ? texMatch.sheetWidthM : 1.30;
    const sheetH = texMatch?.sheetHeightM && texMatch.sheetHeightM > 0 ? texMatch.sheetHeightM : 3.05;
    const qtySheets = Math.max(1, Math.ceil(grp.hplCutAreaM2 / (sheetW * sheetH * 0.85)));
    const texSupply = texMatch
      ? supplies.find((s) => s.id === `sup-${texMatch.id}` || (texMatch.code && s.code === texMatch.code))
      : undefined;
    const texDirectPrice = resolveTextureEffectiveSheetPrice(texMatch);
    const supPrice = resolveSupplyPrice([texSupply], 0);
    const unitPrice =
      supPrice > 0
        ? supPrice
        : texDirectPrice > 0
          ? texDirectPrice
          : resolveSupplyPrice([supplies.find((s) => s.id === 'hpl-abet-305')], 92000);

    const totalCostClp = qtySheets * unitPrice;
    boardCountEstimated += qtySheets;
    subtotalMaterialsClp += totalCostClp;
    b2bItems.push({
      category: 'tableros',
      name: `Laminado HPL — ${grp.colorName}`,
      detail: `${grp.hplCutAreaM2.toFixed(2)} m² corte HPL`,
      qty: qtySheets,
      unit: 'Planchas HPL',
      unitCostClp: unitPrice,
      totalCostClp,
    });
  });

  if (balancerAreaM2 > 0) {
    const qtyBal = Math.max(1, Math.ceil(balancerAreaM2 / (3.05 * 1.30 * 0.85)));
    const balPrice = resolveSupplyPrice(
      [supplies.find((s) => s.id.includes('balancer') || s.name.toLowerCase().includes('balanceador'))],
      24000
    );
    boardCountEstimated += qtyBal;
    subtotalMaterialsClp += qtyBal * balPrice;
    b2bItems.push({
      category: 'tableros',
      name: 'Laminado Contrabalanceador HPL Blanco (0.9mm)',
      detail: `${balancerAreaM2.toFixed(2)} m² trascara`,
      qty: qtyBal,
      unit: 'Planchas HPL',
      unitCostClp: balPrice,
      totalCostClp: qtyBal * balPrice,
    });
  }

  Object.entries(mdfByThickness).forEach(([thickStr, areaM2]) => {
    const thickMm = Number(thickStr) || defaultThickMm;
    const qtyMdf = Math.max(1, Math.ceil(areaM2 / (2.50 * 1.83 * 0.82)));
    const mdfPrice = resolveSupplyPrice(
      [supplies.find((s) => s.id === `mdf-sustrato-${thickMm}mm`), supplies.find((s) => s.id === 'mdf-sustrato-18mm')],
      thickMm <= 16 ? 25500 : 29500
    );
    boardCountEstimated += qtyMdf;
    subtotalMaterialsClp += qtyMdf * mdfPrice;
    b2bItems.push({
      category: 'tableros',
      name: `Tablero MDF Crudo Sustrato (${thickMm}mm)`,
      detail: `${areaM2.toFixed(2)} m² alma base HPL`,
      qty: qtyMdf,
      unit: 'Planchas',
      unitCostClp: mdfPrice,
      totalCostClp: qtyMdf * mdfPrice,
    });
  });

  if (backsAreaM2 > 0) {
    const qtyBacks = Math.max(1, Math.ceil(backsAreaM2 / (2.50 * 1.83 * 0.85)));
    const backPrice = resolveSupplyPrice([supplies.find((s) => s.id === 'mdf-durolac-3mm')], 12500);
    boardCountEstimated += qtyBacks;
    subtotalMaterialsClp += qtyBacks * backPrice;
    b2bItems.push({
      category: 'tableros',
      name: 'Tablero Durolac / HDF 3mm (Traseras y Fondos)',
      detail: `${backsAreaM2.toFixed(2)} m² netos`,
      qty: qtyBacks,
      unit: 'Planchas',
      unitCostClp: backPrice,
      totalCostClp: qtyBacks * backPrice,
    });
  }

  // Tapacantos
  const thinMeters = Math.round((thinEdgeMm / 1000) * 1.1);
  const thickMeters = Math.round((thickEdgeMm / 1000) * 1.1);
  const edgeBandingTotalMeters = thinMeters + thickMeters;
  const cabEdgeMm = data.edgeBandingThicknessCabinets ?? 1.0;
  const frontEdgeMm = data.edgeBandingThicknessFronts ?? 1.0;
  const thinPrice = resolveEdgeUnitPrice(cabEdgeMm, supplies);
  const thickPrice = resolveEdgeUnitPrice(frontEdgeMm, supplies);
  const subtotalEdgeBandingClp = (thinMeters * thinPrice) + (thickMeters * thickPrice);

  if (edgeBandingTotalMeters > 0) {
    b2bItems.push({
      category: 'tapacantos',
      name: `Tapacantos PVC (${cabEdgeMm.toFixed(2)}mm cuerpo / ${frontEdgeMm.toFixed(2)}mm frentes)`,
      detail: `${thinMeters}m cuerpo + ${thickMeters}m frentes (+10% merma)`,
      qty: edgeBandingTotalMeters,
      unit: 'Metros',
      unitCostClp: Math.round(subtotalEdgeBandingClp / Math.max(1, edgeBandingTotalMeters)),
      totalCostClp: subtotalEdgeBandingClp,
    });
  }

  // Herrajes
  let subtotalHardwareClp = 0;
  hardwareList.forEach((hw) => {
    const itemLower = String(hw.Item || '').toLowerCase();
    let unitPrice = 1500;
    if (itemLower.includes('tornillo')) {
      if (itemLower.includes('3.5x16')) unitPrice = resolveSupplyPrice([supplies.find((s) => s.id === 'tornillo-35x16')], 18);
      else if (itemLower.includes('4x50')) unitPrice = resolveSupplyPrice([supplies.find((s) => s.id === 'tornillos-spax-50')], 45);
      else if (itemLower.includes('4x40')) unitPrice = resolveSupplyPrice([supplies.find((s) => s.id === 'tornillos-spax-40')], 38);
      else if (itemLower.includes('4x30')) unitPrice = resolveSupplyPrice([supplies.find((s) => s.id === 'tornillos-frentescajon-30')], 40);
      else unitPrice = 30;
    } else if (itemLower.includes('bisagra')) {
      unitPrice = resolveSupplyPriceForUnit(
        [supplies.find((s) => s.id === 'bisagra-cierre-suave')],
        1600,
        hw.Unidad
      );
    } else if (itemLower.includes('corredera')) {
      const lenMatch = itemLower.match(/(\d+)\s*mm/);
      const len = lenMatch ? lenMatch[1] : null;
      unitPrice = resolveSupplyPrice(
        [
          len ? supplies.find((s) => s.id === `corr-tel-${len}`) : undefined,
          supplies.find((s) => s.id === 'corredera-telescopica-soft'),
        ],
        8900
      );
    } else if (itemLower.includes('barra ovalada')) {
      unitPrice = resolveSupplyPrice([supplies.find((s) => s.id === 'closet-barra-ovalada-3m')], 6900);
    } else if (itemLower.includes('brida') || itemLower.includes('soporte lateral')) {
      unitPrice = resolveSupplyPrice([supplies.find((s) => s.id === 'closet-brida-lateral')], 850);
    } else if (itemLower.includes('soporte') && itemLower.includes('repisa')) {
      unitPrice = resolveSupplyPrice([supplies.find((s) => s.id === 'soportes-repisa-5mm')], 45);
    } else if (itemLower.includes('pata')) {
      unitPrice = resolveSupplyPrice([supplies.find((s) => s.id === 'patas-regulables-100')], 850);
    } else if (itemLower.includes('minifix')) {
      unitPrice = resolveSupplyPrice([supplies.find((s) => s.id === 'conector-minifix')], 290);
    } else if (itemLower.includes('tarugo')) {
      unitPrice = resolveSupplyPrice([supplies.find((s) => s.id.includes('tarugo'))], 35);
    } else if (itemLower.includes('tapa') && (itemLower.includes('adhesiva') || itemLower.includes('embellecedora'))) {
      unitPrice = resolveSupplyPrice([supplies.find((s) => s.id.includes('tapas-adhesivas'))], 25);
    }

    const totalCostClp = hw.Cantidad * unitPrice;
    subtotalHardwareClp += totalCostClp;
    b2bItems.push({
      category: 'herrajes',
      name: hw.Item,
      detail: hw.Ubicación || hw.Especialidad || 'Quincallería Clóset',
      qty: hw.Cantidad,
      unit: hw.Unidad || 'Unid.',
      unitCostClp: unitPrice,
      totalCostClp,
    });
  });

  // Manufactura CNC + Minifix
  const modulesCount = data.modules.length;
  const manufacturingRatePerM2 = rates.manufacturingPricePerM2 || 14500;
  const baseMfgClp = Math.round(netPanelsAreaM2 * manufacturingRatePerM2);
  const usesMinifix = data.assemblyType === 'minifix' || data.drawerAssemblyType === 'minifix';
  const minifixClp = usesMinifix && (rates.minifixMachiningPrice || 0) > 0 ? modulesCount * rates.minifixMachiningPrice : 0;
  const subtotalManufacturingClp = baseMfgClp + minifixClp;

  b2bItems.push({
    category: 'manufactura',
    name: 'Servicio de Manufactura CNC, Corte & Canteado',
    detail: `${netPanelsAreaM2.toFixed(2)} m² netos a $${manufacturingRatePerM2.toLocaleString('es-CL')}/m²`,
    qty: netPanelsAreaM2,
    unit: 'm² neto',
    unitCostClp: manufacturingRatePerM2,
    totalCostClp: baseMfgClp,
  });
  if (minifixClp > 0) {
    b2bItems.push({
      category: 'manufactura',
      name: 'Mecanizado CNC Sistema Minifix / Excéntricas',
      detail: `Perforación de unión oculta para ${modulesCount} módulos`,
      qty: modulesCount,
      unit: 'Módulos',
      unitCostClp: rates.minifixMachiningPrice,
      totalCostClp: minifixClp,
    });
  }

  const totalB2BNetoClp = subtotalMaterialsClp + subtotalEdgeBandingClp + subtotalHardwareClp + subtotalManufacturingClp;
  const ivaB2BClp = Math.round(totalB2BNetoClp * 0.19);
  const totalB2BBrutoClp = totalB2BNetoClp + ivaB2BClp;

  const designerMarginPercent = customMarginPercent ?? rates.defaultDesignerMarginPercent ?? 35;
  const totalPvpNetoClp = Math.round(totalB2BNetoClp * (1 + designerMarginPercent / 100));
  const ivaPvpClp = Math.round(totalPvpNetoClp * 0.19);
  const totalPvpBrutoClp = totalPvpNetoClp + ivaPvpClp;

  return {
    netPanelsAreaM2,
    partsCount: totalPartsCount,
    modulesCount,
    boardCountEstimated,
    edgeBandingTotalMeters,
    b2bItems,
    subtotalMaterialsClp,
    subtotalEdgeBandingClp,
    subtotalHardwareClp,
    subtotalManufacturingClp,
    totalB2BNetoClp,
    ivaB2BClp,
    totalB2BBrutoClp,
    designerMarginPercent,
    totalPvpNetoClp,
    ivaPvpClp,
    totalPvpBrutoClp,
  };
}
