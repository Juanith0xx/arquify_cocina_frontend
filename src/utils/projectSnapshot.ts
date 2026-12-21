import { useStore } from '../store';
import { useKitchenStore } from '../store/kitchenStore';
import { DualQuoteCalculation } from './kitchenB2BPricing';

/**
 * Captura el estado completo de un proyecto de Cocina (kitchenStore + store global)
 * para garantizar guardado y restauración sin pérdida de materiales, espesores,
 * herrajes, sistema de armado, Gola, zócalos, cubiertas ni decoración.
 */
export function buildKitchenProjectData(quote?: DualQuoteCalculation | null): Record<string, any> {
  const kState = useKitchenStore.getState();
  const gState = useStore.getState();

  return {
    schemaVersion: 2,
    // Estado específico de cocina
    cabinets: kState.cabinets,
    roomConfig: kState.roomConfig,
    walls: kState.walls,
    architecturalElements: kState.architecturalElements,
    showSocle: kState.showSocle,
    socleFinish: kState.socleFinish,
    socleHeight: kState.socleHeight,
    golaSystem: kState.golaSystem,
    handleConfig: kState.handleConfig,
    countertopConfig: kState.countertopConfig,
    islandBackConfig: kState.islandBackConfig,
    auxiliaryCountertops: kState.auxiliaryCountertops,
    wallColor: kState.wallColor,
    floorType: kState.floorType,
    spaceDecoration: kState.spaceDecoration,
    mepPoints: kState.mepPoints,

    // Estado global de materialidad, tapacantos, armado y herrajes
    thickness: gState.thickness,
    structureMaterial: gState.structureMaterial,
    structureColor: gState.structureColor,
    doorMaterial: gState.doorMaterial,
    doorColor: gState.doorColor,
    drawerFrontMaterial: gState.drawerFrontMaterial,
    drawerFrontColor: gState.drawerFrontColor,
    drawerInnerMaterial: gState.drawerInnerMaterial,
    drawerInnerColor: gState.drawerInnerColor,
    shelfMaterial: gState.shelfMaterial,
    shelfColor: gState.shelfColor,
    socleMaterial: gState.socleMaterial,
    socleColor: gState.socleColor,
    backColor: gState.backColor,
    backMaterial: gState.backMaterial,
    backThickness: gState.backThickness,
    drawerBottomMaterial: gState.drawerBottomMaterial,
    hplBalancer: gState.hplBalancer,
    edgeBandingThicknessCabinets: gState.edgeBandingThicknessCabinets,
    edgeBandingThicknessFronts: gState.edgeBandingThicknessFronts,
    drawerHardware: gState.drawerHardware,
    assemblyType: gState.assemblyType,
    drawerAssemblyType: gState.drawerAssemblyType,

    // Métricas reales de producción y costos (para nube / Backoffice)
    ...(quote
      ? {
          netPanelsAreaM2: quote.netPanelsAreaM2,
          totalSheets: quote.boardCountEstimated,
          materialCostClp: quote.subtotalMaterialsClp,
          hardwareCostClp: quote.subtotalHardwareClp,
          edgeBandingCostClp: quote.subtotalEdgeBandingClp,
          manufacturingCostClp: quote.subtotalManufacturingClp,
          countertopCostClp: quote.subtotalCountertopClp,
        }
      : {}),
  };
}

/**
 * Restaura íntegramente un proyecto de Cocina en ambos stores (retrocompatible con proyectos antiguos).
 */
export function restoreKitchenProjectData(data: Record<string, any> | null | undefined): void {
  if (!data || typeof data !== 'object') return;

  const kitchenPatch: Record<string, any> = {
    activeAuxCountertopId: null,
  };
  if (Array.isArray(data.cabinets)) kitchenPatch.cabinets = data.cabinets;
  if (Array.isArray(data.walls)) kitchenPatch.walls = data.walls;
  if (Array.isArray(data.architecturalElements)) kitchenPatch.architecturalElements = data.architecturalElements;
  if (Array.isArray(data.auxiliaryCountertops)) kitchenPatch.auxiliaryCountertops = data.auxiliaryCountertops;
  else if (Array.isArray(data.cabinets)) kitchenPatch.auxiliaryCountertops = [];
  if (typeof data.showSocle === 'boolean') kitchenPatch.showSocle = data.showSocle;
  if (data.socleFinish) kitchenPatch.socleFinish = data.socleFinish;
  if (typeof data.socleHeight === 'number') kitchenPatch.socleHeight = data.socleHeight;
  if (data.golaSystem) kitchenPatch.golaSystem = data.golaSystem;
  if (data.handleConfig) kitchenPatch.handleConfig = data.handleConfig;
  if (data.countertopConfig) kitchenPatch.countertopConfig = data.countertopConfig;
  if (data.islandBackConfig) kitchenPatch.islandBackConfig = data.islandBackConfig;
  if (typeof data.wallColor === 'string') kitchenPatch.wallColor = data.wallColor;
  if (data.floorType) kitchenPatch.floorType = data.floorType;
  if (data.spaceDecoration) kitchenPatch.spaceDecoration = data.spaceDecoration;
  if (Array.isArray(data.mepPoints)) kitchenPatch.mepPoints = data.mepPoints;

  useKitchenStore.setState(kitchenPatch);
  if (data.roomConfig) {
    useKitchenStore.getState().setRoomConfig(data.roomConfig);
  }

  const globalPatch: Record<string, any> = {};
  if (typeof data.thickness === 'number' && data.thickness > 0) {
    // Normalizar por si proyectos antiguos guardaron 18 en mm en vez de 1.8 en cm
    globalPatch.thickness = data.thickness > 5 ? Number((data.thickness / 10).toFixed(2)) : data.thickness;
  }
  if (data.structureMaterial) globalPatch.structureMaterial = data.structureMaterial;
  if (data.structureColor) globalPatch.structureColor = data.structureColor;
  if (data.doorMaterial) globalPatch.doorMaterial = data.doorMaterial;
  if (data.doorColor) globalPatch.doorColor = data.doorColor;
  if (data.drawerFrontMaterial) globalPatch.drawerFrontMaterial = data.drawerFrontMaterial;
  if (data.drawerFrontColor) globalPatch.drawerFrontColor = data.drawerFrontColor;
  if (data.drawerInnerMaterial) globalPatch.drawerInnerMaterial = data.drawerInnerMaterial;
  if (data.drawerInnerColor) globalPatch.drawerInnerColor = data.drawerInnerColor;
  if (data.shelfMaterial) globalPatch.shelfMaterial = data.shelfMaterial;
  if (data.shelfColor) globalPatch.shelfColor = data.shelfColor;
  if (data.socleMaterial) globalPatch.socleMaterial = data.socleMaterial;
  if (data.socleColor) globalPatch.socleColor = data.socleColor;
  if (data.backColor) globalPatch.backColor = data.backColor;
  if (data.backMaterial) globalPatch.backMaterial = data.backMaterial;
  if (typeof data.backThickness === 'number') globalPatch.backThickness = data.backThickness;
  if (data.drawerBottomMaterial) globalPatch.drawerBottomMaterial = data.drawerBottomMaterial;
  if (typeof data.hplBalancer === 'boolean') globalPatch.hplBalancer = data.hplBalancer;
  if (typeof data.edgeBandingThicknessCabinets === 'number') {
    globalPatch.edgeBandingThicknessCabinets = data.edgeBandingThicknessCabinets;
  }
  if (typeof data.edgeBandingThicknessFronts === 'number') {
    globalPatch.edgeBandingThicknessFronts = data.edgeBandingThicknessFronts;
  }
  if (data.drawerHardware) globalPatch.drawerHardware = data.drawerHardware;
  if (data.assemblyType) globalPatch.assemblyType = data.assemblyType;
  if (data.drawerAssemblyType) globalPatch.drawerAssemblyType = data.drawerAssemblyType;

  if (Object.keys(globalPatch).length > 0) {
    useStore.setState(globalPatch);
  }
}

/**
 * Captura el estado completo de un proyecto Clóset standalone.
 */
export function buildClosetProjectData(): Record<string, any> {
  const s = useStore.getState();
  return {
    schemaVersion: 2,
    height: s.height,
    depth: s.depth,
    thickness: s.thickness,
    modules: s.modules,
    structureMaterial: s.structureMaterial,
    structureColor: s.structureColor,
    doorMaterial: s.doorMaterial,
    doorColor: s.doorColor,
    drawerFrontMaterial: s.drawerFrontMaterial,
    drawerFrontColor: s.drawerFrontColor,
    drawerInnerMaterial: s.drawerInnerMaterial,
    drawerInnerColor: s.drawerInnerColor,
    shelfMaterial: s.shelfMaterial,
    shelfColor: s.shelfColor,
    socleMaterial: s.socleMaterial,
    socleColor: s.socleColor,
    backColor: s.backColor,
    backMaterial: s.backMaterial,
    backThickness: s.backThickness,
    drawerBottomMaterial: s.drawerBottomMaterial,
    hplBalancer: s.hplBalancer,
    edgeBandingThicknessCabinets: s.edgeBandingThicknessCabinets,
    edgeBandingThicknessFronts: s.edgeBandingThicknessFronts,
    showTopWall: s.showTopWall,
    showBottomWall: s.showBottomWall,
    showLeftWall: s.showLeftWall,
    showRightWall: s.showRightWall,
    showBackWall: s.showBackWall,
    showSocle: s.showSocle,
    showLegs: s.showLegs,
    drawerHardware: s.drawerHardware,
    assemblyType: s.assemblyType,
    drawerAssemblyType: s.drawerAssemblyType,
  };
}

/**
 * Restaura íntegramente un proyecto Clóset standalone en useStore.
 */
export function restoreClosetProjectData(data: Record<string, any> | null | undefined): void {
  if (!data || typeof data !== 'object') return;
  const patch: Record<string, any> = {};
  if (typeof data.height === 'number') patch.height = data.height;
  if (typeof data.depth === 'number') patch.depth = data.depth;
  if (typeof data.thickness === 'number' && data.thickness > 0) {
    patch.thickness = data.thickness > 5 ? Number((data.thickness / 10).toFixed(2)) : data.thickness;
  }
  if (Array.isArray(data.modules)) patch.modules = data.modules;
  if (data.structureMaterial) patch.structureMaterial = data.structureMaterial;
  if (data.structureColor) patch.structureColor = data.structureColor;
  if (data.doorMaterial) patch.doorMaterial = data.doorMaterial;
  if (data.doorColor) patch.doorColor = data.doorColor;
  if (data.drawerFrontMaterial) patch.drawerFrontMaterial = data.drawerFrontMaterial;
  if (data.drawerFrontColor) patch.drawerFrontColor = data.drawerFrontColor;
  if (data.drawerInnerMaterial) patch.drawerInnerMaterial = data.drawerInnerMaterial;
  if (data.drawerInnerColor) patch.drawerInnerColor = data.drawerInnerColor;
  if (data.shelfMaterial) patch.shelfMaterial = data.shelfMaterial;
  if (data.shelfColor) patch.shelfColor = data.shelfColor;
  if (data.socleMaterial) patch.socleMaterial = data.socleMaterial;
  if (data.socleColor) patch.socleColor = data.socleColor;
  if (data.backColor) patch.backColor = data.backColor;
  if (data.backMaterial) patch.backMaterial = data.backMaterial;
  if (typeof data.backThickness === 'number') patch.backThickness = data.backThickness;
  if (data.drawerBottomMaterial) patch.drawerBottomMaterial = data.drawerBottomMaterial;
  if (typeof data.hplBalancer === 'boolean') patch.hplBalancer = data.hplBalancer;
  if (typeof data.edgeBandingThicknessCabinets === 'number') {
    patch.edgeBandingThicknessCabinets = data.edgeBandingThicknessCabinets;
  }
  if (typeof data.edgeBandingThicknessFronts === 'number') {
    patch.edgeBandingThicknessFronts = data.edgeBandingThicknessFronts;
  }
  if (typeof data.showTopWall === 'boolean') patch.showTopWall = data.showTopWall;
  if (typeof data.showBottomWall === 'boolean') patch.showBottomWall = data.showBottomWall;
  if (typeof data.showLeftWall === 'boolean') patch.showLeftWall = data.showLeftWall;
  if (typeof data.showRightWall === 'boolean') patch.showRightWall = data.showRightWall;
  if (typeof data.showBackWall === 'boolean') patch.showBackWall = data.showBackWall;
  if (typeof data.showSocle === 'boolean') patch.showSocle = data.showSocle;
  if (typeof data.showLegs === 'boolean') patch.showLegs = data.showLegs;
  if (data.drawerHardware) patch.drawerHardware = data.drawerHardware;
  if (data.assemblyType) patch.assemblyType = data.assemblyType;
  if (data.drawerAssemblyType) patch.drawerAssemblyType = data.drawerAssemblyType;

  if (Object.keys(patch).length > 0) {
    useStore.setState(patch);
  }
}
