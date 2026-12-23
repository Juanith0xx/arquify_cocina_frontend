import { useAdminStore } from '../store/adminStore';
import { useKitchenStore, CabinetType, GolaSystem, getCabinetLabel, WallDecorationItem } from '../store/kitchenStore';
import {
  getCabinetSpecsFromTool,
  detectPeninsulaWings,
  getWallInwardNormal,
  isCornerBlindVariant,
  getCornerFillerDims,
} from './kitchenCollision';
import { WALL_COLOR_OPTIONS, FLOOR_TYPE_OPTIONS } from './kitchenMaterials';
import {
  isCabinetWithDoors,
  isCabinetWithSplitDoors,
  getDefaultShelvesCount,
  getSplitCabinetShelvesCounts,
} from './kitchenManufacturing';
import {
  DEFAULT_QSTONE_CATALOG,
  QSTONE_SINKS,
  FDV_COOKTOPS,
  SinkModelId,
  CooktopModelId,
} from '../types/countertop';
import { HANDLE_CATALOG, HandleModelId, HandleFinish } from '../types/handle';
import { MEP_TYPE_CONFIGS, MEP_PRESETS, MepType, MepPresetType } from '../types/mep';
import { IGNIS_TERRA_LENGA_SPECS } from '../types/auxiliaryCountertop';
import { getAvailableRunsForAuxCountertop } from './auxiliaryCountertopGeometry';
import { analyzeRoomWalls, calculatePolygonArea } from './roomGeometry';
import {
  MASISA_RIBBED_CLADDING_SPECS,
  getRibbedPreviewUrl,
  resolveRibbedCladdingSpec,
} from './ribbedCladdingTextures';

export interface AiModuleCatalogEntry {
  tool: string;
  category: 'base' | 'wall' | 'tall' | 'island' | 'decoration' | 'closet';
  name: string;
  variant: string;
  defaultWidth: number;
  minWidth: number;
  maxWidth: number;
  defaultHeight: number;
  minHeight: number;
  maxHeight: number;
  defaultDepth: number;
  minDepth: number;
  maxDepth: number;
  fixedWidth?: boolean;
  fixedDimensions?: boolean;
  notes?: string;
}

export interface AiBoardTextureEntry {
  id: string;
  name: string;
  brand: string;
  category: string;
  finish: string;
  thicknessMm: number;
  material: 'melamina' | 'hpl';
  url: string;
  stock: number;
}

export interface AiCountertopEntry {
  id: string;
  name: string;
  materialType: 'quarzo' | 'sinterizado' | 'hpl_abet';
  thicknessMm: number;
  colorHex: string;
  finish: string;
}

export interface AiAuxiliaryWoodCountertopEntry {
  id: string;
  name: string;
  brand: string;
  code: string;
  species: string;
  thicknessMm: number;
  panelWidthCm: number;
  panelLengthCm: number;
  finish: string;
}

export interface AiRibbedCladdingEntry {
  id: string;
  name: string;
  brand: string;
  code: string;
  profile: 'ripado_pintado' | 'ripado' | 'micro_ripado';
  thicknessMm: number;
  finish: string;
  boxCoverageM2: number;
  priceBoxClp: number;
  url: string;
}

export interface AiCatalogSnapshot {
  modules: AiModuleCatalogEntry[];
  boardTextures: AiBoardTextureEntry[];
  countertops: AiCountertopEntry[];
  auxiliaryWoodCountertops: AiAuxiliaryWoodCountertopEntry[];
  ribbedCladdings: AiRibbedCladdingEntry[];
  sinks: Array<{ id: SinkModelId; name: string; bowls: number; minCabinetWidthCm: number }>;
  cooktops: Array<{ id: CooktopModelId; name: string; burners: number; minCabinetWidthCm: number }>;
  handles: Array<{
    id: HandleModelId;
    name: string;
    category: string;
    finishes: HandleFinish[];
    lengths: number[];
  }>;
  golaSystems: GolaSystem[];
  wallColors: Array<{ id: string; name: string; hex: string; category: string }>;
  floorTypes: Array<{ id: string; name: string; category: string; primaryColor: string }>;
  mepTypes: Array<{ type: MepType; label: string; defaultElevationCm: number }>;
  mepPresets: Array<{ id: MepPresetType; name: string }>;
}

// Rangos 100% sincronizados con KitchenModuleContextMenu.tsx y especificaciones reales de herrajes/electrodomésticos
export const AI_ALLOWED_MODULES: AiModuleCatalogEntry[] = [
  // Bases
  { tool: 'place_base_1_door', category: 'base', name: 'Base 1 Puerta', variant: '1_door', defaultWidth: 60, minWidth: 30, maxWidth: 60, defaultHeight: 80, minHeight: 70, maxHeight: 100, defaultDepth: 60, minDepth: 35, maxDepth: 80, notes: 'Máximo 60cm por ser 1 hoja' },
  { tool: 'place_base_2_doors', category: 'base', name: 'Base 2 Puertas', variant: '2_doors', defaultWidth: 80, minWidth: 60, maxWidth: 120, defaultHeight: 80, minHeight: 70, maxHeight: 100, defaultDepth: 60, minDepth: 35, maxDepth: 80 },
  { tool: 'place_base_1_door_1_drawer', category: 'base', name: 'Base 1 Puerta + 1 Cajón', variant: '1_door_1_drawer', defaultWidth: 60, minWidth: 35, maxWidth: 60, defaultHeight: 80, minHeight: 70, maxHeight: 100, defaultDepth: 60, minDepth: 40, maxDepth: 80, notes: 'Máximo 60cm' },
  { tool: 'place_base_4_drawers', category: 'base', name: 'Base 4 Cajones', variant: '4_drawers', defaultWidth: 80, minWidth: 40, maxWidth: 100, defaultHeight: 80, minHeight: 70, maxHeight: 100, defaultDepth: 60, minDepth: 45, maxDepth: 80 },
  { tool: 'place_base_3_drawers_veggie', category: 'base', name: 'Base Verdulero (3 Cajones)', variant: '3_drawers_veggie', defaultWidth: 60, minWidth: 45, maxWidth: 80, defaultHeight: 80, minHeight: 70, maxHeight: 100, defaultDepth: 60, minDepth: 45, maxDepth: 80 },
  { tool: 'place_base_2_pot_drawers', category: 'base', name: 'Base 2 Olleros', variant: '2_pot_drawers', defaultWidth: 80, minWidth: 60, maxWidth: 120, defaultHeight: 80, minHeight: 70, maxHeight: 100, defaultDepth: 60, minDepth: 45, maxDepth: 80 },
  { tool: 'place_base_2_drawers_1_pot', category: 'base', name: 'Base 2 Cajones + 1 Ollero', variant: '2_drawers_1_pot', defaultWidth: 80, minWidth: 60, maxWidth: 120, defaultHeight: 80, minHeight: 70, maxHeight: 100, defaultDepth: 60, minDepth: 45, maxDepth: 80 },
  { tool: 'place_base_spice_rack', category: 'base', name: 'Base Especiero Extraíble', variant: 'spice_rack', defaultWidth: 20, minWidth: 15, maxWidth: 30, defaultHeight: 80, minHeight: 70, maxHeight: 100, defaultDepth: 60, minDepth: 45, maxDepth: 80, notes: 'Ancho estricto 15-30cm' },
  { tool: 'place_base_wine_rack', category: 'base', name: 'Botellero Base', variant: 'wine_rack', defaultWidth: 20, minWidth: 15, maxWidth: 40, defaultHeight: 80, minHeight: 70, maxHeight: 100, defaultDepth: 60, minDepth: 35, maxDepth: 80 },
  { tool: 'place_base_sink_2_doors', category: 'base', name: 'Base Lavaplatos (2 Puertas)', variant: 'base_sink_2_doors', defaultWidth: 80, minWidth: 80, maxWidth: 120, defaultHeight: 80, minHeight: 70, maxHeight: 100, defaultDepth: 60, minDepth: 55, maxDepth: 80, notes: 'Obligatorio para lavaplatos: >=80cm (1 tina) o >=90cm (2 tinas)' },
  { tool: 'place_base_cooktop_3_drawers', category: 'base', name: 'Base Encimera (3 Cajones, 1° Fijo)', variant: 'base_cooktop_3_drawers', defaultWidth: 80, minWidth: 80, maxWidth: 120, defaultHeight: 80, minHeight: 70, maxHeight: 100, defaultDepth: 60, minDepth: 55, maxDepth: 80, notes: 'Mínimo normativo 80cm (90cm para encimera FDV 90 de 5 platos)' },
  { tool: 'place_base_corner_blind', category: 'base', name: 'Base Esquinero Ciego', variant: 'corner_blind_right', defaultWidth: 110, minWidth: 95, maxWidth: 140, defaultHeight: 80, minHeight: 70, maxHeight: 100, defaultDepth: 60, minDepth: 55, maxDepth: 80, notes: 'Usar en esquinas de cocinas en L o U' },
  { tool: 'place_base_corner_l', category: 'base', name: 'Base Esquinero en L (90x90)', variant: 'corner_l', defaultWidth: 90, minWidth: 90, maxWidth: 90, defaultHeight: 80, minHeight: 70, maxHeight: 100, defaultDepth: 90, minDepth: 90, maxDepth: 90, fixedWidth: true, notes: 'MEDIDA FIJA 90x90cm en esquinas de cocinas en L o U' },
  { tool: 'place_base_peninsula_connector', category: 'base', name: 'Conexión Base Península', variant: 'peninsula_connector', defaultWidth: 60, minWidth: 55, maxWidth: 90, defaultHeight: 80, minHeight: 70, maxHeight: 100, defaultDepth: 60, minDepth: 55, maxDepth: 80, notes: 'Arranque de península conectado a corrida base o muro. Modos: exterior_door (puerta al lado barra), exterior_open (nicho abierto al lado barra) o corner_blind (esquinero ciego 80-160cm).' },

  // Aéreos / Murales
  { tool: 'place_wall_1_door', category: 'wall', name: 'Aéreo 1 Puerta', variant: 'wall_1_door', defaultWidth: 60, minWidth: 30, maxWidth: 60, defaultHeight: 70, minHeight: 30, maxHeight: 120, defaultDepth: 35, minDepth: 25, maxDepth: 45, notes: 'Máximo 60cm' },
  { tool: 'place_wall_2_doors', category: 'wall', name: 'Aéreo 2 Puertas', variant: 'wall_2_doors', defaultWidth: 80, minWidth: 60, maxWidth: 120, defaultHeight: 70, minHeight: 30, maxHeight: 120, defaultDepth: 35, minDepth: 25, maxDepth: 45 },
  { tool: 'place_wall_lift_up', category: 'wall', name: 'Aéreo Puerta Elevable Aventos', variant: 'wall_lift_up', defaultWidth: 80, minWidth: 60, maxWidth: 120, defaultHeight: 40, minHeight: 30, maxHeight: 60, defaultDepth: 35, minDepth: 25, maxDepth: 45 },
  { tool: 'place_wall_lift_up_double', category: 'wall', name: 'Aéreo Doble Elevable', variant: 'wall_lift_up_double', defaultWidth: 80, minWidth: 60, maxWidth: 120, defaultHeight: 70, minHeight: 55, maxHeight: 100, defaultDepth: 35, minDepth: 25, maxDepth: 45 },
  { tool: 'place_wall_microwave_niche', category: 'wall', name: 'Aéreo Nicho Microondas', variant: 'wall_microwave_niche', defaultWidth: 60, minWidth: 60, maxWidth: 60, defaultHeight: 80, minHeight: 70, maxHeight: 100, defaultDepth: 38, minDepth: 35, maxDepth: 45, fixedWidth: true, notes: 'ANCHO FIJO 60cm por nicho microondas' },
  { tool: 'place_wall_open', category: 'wall', name: 'Aéreo Abierto Repisas', variant: 'wall_open', defaultWidth: 60, minWidth: 30, maxWidth: 100, defaultHeight: 70, minHeight: 30, maxHeight: 120, defaultDepth: 35, minDepth: 25, maxDepth: 45 },
  { tool: 'place_wall_corner_blind', category: 'wall', name: 'Aéreo Esquinero Ciego', variant: 'wall_corner_blind_right', defaultWidth: 70, minWidth: 65, maxWidth: 100, defaultHeight: 70, minHeight: 40, maxHeight: 110, defaultDepth: 35, minDepth: 30, maxDepth: 45 },
  { tool: 'place_wall_wine_rack', category: 'wall', name: 'Aéreo Botellero', variant: 'wall_wine_rack', defaultWidth: 20, minWidth: 15, maxWidth: 40, defaultHeight: 70, minHeight: 40, maxHeight: 100, defaultDepth: 35, minDepth: 25, maxDepth: 40 },
  { tool: 'place_wall_hood_new_flow', category: 'wall', name: 'Aéreo Campana New Flow 60', variant: 'wall_hood_new_flow', defaultWidth: 60, minWidth: 60, maxWidth: 60, defaultHeight: 70, minHeight: 55, maxHeight: 95, defaultDepth: 35, minDepth: 32, maxDepth: 40, fixedWidth: true, notes: 'ANCHO ESTRICTAMENTE FIJO 60cm (NO modificable, aloja campana Kubli Neu Flow 60). Fondo 32-40cm. Centrar sobre encimera.' },
  { tool: 'place_wall_door_shelf', category: 'wall', name: 'Aéreo Puerta + Repisa Inferior', variant: 'wall_door_shelf', defaultWidth: 60, minWidth: 40, maxWidth: 80, defaultHeight: 80, minHeight: 60, maxHeight: 110, defaultDepth: 35, minDepth: 25, maxDepth: 45 },
  { tool: 'place_wall_over_fridge', category: 'wall', name: 'Aéreo Sobre Refrigerador', variant: 'wall_over_fridge', defaultWidth: 95, minWidth: 65, maxWidth: 120, defaultHeight: 35, minHeight: 30, maxHeight: 70, defaultDepth: 65, minDepth: 55, maxDepth: 75, notes: 'Módulo puente aéreo sobre refrigerador (elevación default 180cm, coronación 215cm). Admite overFridgeFrontType ("2_doors" o "lift_up") y tapas laterales vistas hasta el piso (leftCoverPanel / rightCoverPanel con extendToFloor: true; nace con ambos laterales al piso, configurable a uno o ninguno).' },

  // Torres / Despensas
  { tool: 'place_tall_1_door', category: 'tall', name: 'Torre Despensa 1 Puerta', variant: 'tall_1_door', defaultWidth: 60, minWidth: 40, maxWidth: 60, defaultHeight: 215, minHeight: 180, maxHeight: 240, defaultDepth: 60, minDepth: 45, maxDepth: 80, notes: 'Máximo 60cm' },
  { tool: 'place_tall_split_2_doors', category: 'tall', name: 'Torre 2 Puertas (Línea Base)', variant: 'tall_split_2_doors', defaultWidth: 60, minWidth: 40, maxWidth: 60, defaultHeight: 215, minHeight: 180, maxHeight: 240, defaultDepth: 60, minDepth: 45, maxDepth: 80, notes: 'Máximo 60cm' },
  { tool: 'place_tall_2_doors', category: 'tall', name: 'Torre Despensa 2 Puertas', variant: 'tall_2_doors', defaultWidth: 80, minWidth: 70, maxWidth: 100, defaultHeight: 215, minHeight: 180, maxHeight: 240, defaultDepth: 60, minDepth: 45, maxDepth: 80 },
  { tool: 'place_tall_oven_micro', category: 'tall', name: 'Torre Horno + Microondas', variant: 'tall_oven_micro', defaultWidth: 60, minWidth: 60, maxWidth: 60, defaultHeight: 215, minHeight: 200, maxHeight: 240, defaultDepth: 60, minDepth: 58, maxDepth: 70, fixedWidth: true, notes: 'ANCHO FIJO 60cm para horno empotrado estándar' },
  { tool: 'place_tall_oven_vent', category: 'tall', name: 'Torre Hornos Vent. Técnica', variant: 'tall_oven_vent', defaultWidth: 60, minWidth: 60, maxWidth: 60, defaultHeight: 215, minHeight: 200, maxHeight: 240, defaultDepth: 60, minDepth: 58, maxDepth: 70, fixedWidth: true, notes: 'ANCHO FIJO 60cm para hornos empotrados' },
  { tool: 'place_tall_microwave_niche', category: 'tall', name: 'Torre Nicho Microondas', variant: 'tall_microwave_niche', defaultWidth: 60, minWidth: 60, maxWidth: 60, defaultHeight: 215, minHeight: 190, maxHeight: 240, defaultDepth: 60, minDepth: 55, maxDepth: 70, fixedWidth: true, notes: 'ANCHO FIJO 60cm' },
  { tool: 'place_tall_inner_drawers', category: 'tall', name: 'Torre Cajones Interiores', variant: 'tall_inner_drawers', defaultWidth: 60, minWidth: 45, maxWidth: 60, defaultHeight: 215, minHeight: 180, maxHeight: 240, defaultDepth: 60, minDepth: 50, maxDepth: 80, notes: 'Máximo 60cm' },
  { tool: 'place_tall_open', category: 'tall', name: 'Torre Repisas a la Vista', variant: 'tall_open', defaultWidth: 60, minWidth: 40, maxWidth: 80, defaultHeight: 215, minHeight: 180, maxHeight: 240, defaultDepth: 60, minDepth: 35, maxDepth: 70 },
  { tool: 'place_tall_terminal_shelves', category: 'tall', name: 'Torre Terminal Repisas Abiertas', variant: 'tall_terminal_shelves', defaultWidth: 60, minWidth: 40, maxWidth: 120, defaultHeight: 215, minHeight: 180, maxHeight: 240, defaultDepth: 25, minDepth: 15, maxDepth: 50, notes: 'Módulo terminal de repisas abiertas que se adosa lateralmente al costado de una despensa o torre (fondo 15-50cm)' },
  { tool: 'place_tall_wine_rack', category: 'tall', name: 'Torre Botellero', variant: 'tall_wine_rack', defaultWidth: 30, minWidth: 20, maxWidth: 40, defaultHeight: 215, minHeight: 180, maxHeight: 240, defaultDepth: 60, minDepth: 40, maxDepth: 70 },

  // Islas
  { tool: 'place_island', category: 'island', name: 'Isla 2 Olleros', variant: '2_pot_drawers', defaultWidth: 90, minWidth: 60, maxWidth: 120, defaultHeight: 80, minHeight: 75, maxHeight: 95, defaultDepth: 80, minDepth: 60, maxDepth: 110 },
  { tool: 'place_island_4_drawers', category: 'island', name: 'Isla 4 Cajones', variant: '4_drawers', defaultWidth: 80, minWidth: 50, maxWidth: 100, defaultHeight: 80, minHeight: 75, maxHeight: 95, defaultDepth: 80, minDepth: 60, maxDepth: 110 },
  { tool: 'place_island_2_drawers_1_pot', category: 'island', name: 'Isla 2 Cajones + 1 Ollero', variant: '2_drawers_1_pot', defaultWidth: 80, minWidth: 60, maxWidth: 120, defaultHeight: 80, minHeight: 75, maxHeight: 95, defaultDepth: 80, minDepth: 60, maxDepth: 110 },
  { tool: 'place_island_1_door', category: 'island', name: 'Isla 1 Puerta', variant: '1_door', defaultWidth: 60, minWidth: 40, maxWidth: 60, defaultHeight: 80, minHeight: 75, maxHeight: 95, defaultDepth: 80, minDepth: 60, maxDepth: 110, notes: 'Máximo 60cm' },
  { tool: 'place_island_2_doors', category: 'island', name: 'Isla 2 Puertas', variant: '2_doors', defaultWidth: 80, minWidth: 60, maxWidth: 120, defaultHeight: 80, minHeight: 75, maxHeight: 95, defaultDepth: 80, minDepth: 60, maxDepth: 110 },
  { tool: 'place_island_sink_2_doors', category: 'island', name: 'Isla Lavaplatos (2 Puertas)', variant: 'sink_2_doors', defaultWidth: 80, minWidth: 80, maxWidth: 120, defaultHeight: 80, minHeight: 75, maxHeight: 95, defaultDepth: 80, minDepth: 55, maxDepth: 110, notes: 'Obligatorio para lavaplatos en isla: >=80cm (1 tina) o >=90cm (2 tinas)' },
  { tool: 'place_island_cooktop_3_drawers', category: 'island', name: 'Isla Encimera (3 Cajones, 1° Fijo)', variant: 'cooktop_3_drawers', defaultWidth: 80, minWidth: 80, maxWidth: 120, defaultHeight: 80, minHeight: 75, maxHeight: 95, defaultDepth: 80, minDepth: 55, maxDepth: 110, notes: 'Mínimo normativo 80cm (90cm para encimera FDV 90 de 5 platos)' },
  { tool: 'place_island_wine_rack', category: 'island', name: 'Botellero Isla', variant: 'wine_rack', defaultWidth: 25, minWidth: 20, maxWidth: 40, defaultHeight: 80, minHeight: 75, maxHeight: 95, defaultDepth: 80, minDepth: 60, maxDepth: 110 },

  // Clósets & Roperos (dormitorios, walk-in closets y nichos)
  { tool: 'place_closet_hanger', category: 'closet', name: 'Clóset Barra + Maletero', variant: 'closet_hanger', defaultWidth: 80, minWidth: 45, maxWidth: 120, defaultHeight: 220, minHeight: 180, maxHeight: 260, defaultDepth: 60, minDepth: 45, maxDepth: 70, notes: 'Abierto con barra de colgar y maletero superior' },
  { tool: 'place_closet_mixed', category: 'closet', name: 'Clóset Mixto (Barra + Cajones + Repisas)', variant: 'closet_mixed', defaultWidth: 80, minWidth: 50, maxWidth: 120, defaultHeight: 220, minHeight: 180, maxHeight: 260, defaultDepth: 60, minDepth: 50, maxDepth: 70, notes: 'Módulo mixto con barra, 3 cajones y repisas' },
  { tool: 'place_closet_shelves', category: 'closet', name: 'Clóset Lencero (Repisas)', variant: 'closet_shelves', defaultWidth: 60, minWidth: 40, maxWidth: 100, defaultHeight: 220, minHeight: 180, maxHeight: 260, defaultDepth: 60, minDepth: 40, maxDepth: 70, notes: 'Columna de repisas para ropa doblada / lencería' },
  { tool: 'place_closet_drawers', category: 'closet', name: 'Clóset Cajonera 4 Cajones', variant: 'closet_drawers', defaultWidth: 80, minWidth: 50, maxWidth: 110, defaultHeight: 220, minHeight: 180, maxHeight: 260, defaultDepth: 60, minDepth: 50, maxDepth: 70, notes: '4 cajones inferiores + colgador superior' },
  { tool: 'place_closet_2_doors', category: 'closet', name: 'Clóset 2 Puertas Batientes', variant: 'closet_2_doors', defaultWidth: 80, minWidth: 60, maxWidth: 120, defaultHeight: 220, minHeight: 180, maxHeight: 260, defaultDepth: 60, minDepth: 50, maxDepth: 70, notes: 'Clóset cerrado con 2 puertas batientes, barra y cajones' },
  { tool: 'place_closet_walkin', category: 'closet', name: 'Módulo Walk-in Abierto', variant: 'closet_walkin', defaultWidth: 90, minWidth: 50, maxWidth: 120, defaultHeight: 220, minHeight: 180, maxHeight: 260, defaultDepth: 55, minDepth: 40, maxDepth: 65, notes: 'Módulo abierto ideal para walk-in closet / vestidor' },
  { tool: 'place_closet_inner_drawers', category: 'closet', name: 'Clóset 2 Ptas + Cajones Ocultos', variant: 'closet_inner_drawers', defaultWidth: 80, minWidth: 60, maxWidth: 120, defaultHeight: 220, minHeight: 180, maxHeight: 260, defaultDepth: 60, minDepth: 50, maxDepth: 70, notes: '2 puertas batientes con 3 cajones interiores ocultos' },

  // Equipamiento y Decoración (MEDIDAS 100% FIJAS DEL MODELO/ELECTRODOMÉSTICO)
  { tool: 'place_deco_fridge', category: 'decoration', name: 'Refrigerador SBS 513L', variant: 'deco_fridge', defaultWidth: 91, minWidth: 91, maxWidth: 91, defaultHeight: 177, minHeight: 177, maxHeight: 177, defaultDepth: 67, minDepth: 67, maxDepth: 67, fixedWidth: true, fixedDimensions: true, notes: 'MEDIDAS FIJAS 91x177x67cm (requiere despeje frontal >=80cm)' },
  { tool: 'place_deco_dishwasher', category: 'decoration', name: 'Lavavajillas FDV Active 12C', variant: 'deco_dishwasher', defaultWidth: 59.8, minWidth: 59.8, maxWidth: 59.8, defaultHeight: 84.5, minHeight: 84.5, maxHeight: 84.5, defaultDepth: 60, minDepth: 60, maxDepth: 60, fixedWidth: true, fixedDimensions: true, notes: 'MEDIDAS FIJAS 60x84.5x60cm (ubicar junto al lavaplatos)' },
  { tool: 'place_deco_stove', category: 'decoration', name: 'Cocina Libre FDV 90', variant: 'deco_stove', defaultWidth: 90, minWidth: 90, maxWidth: 90, defaultHeight: 90, minHeight: 90, maxHeight: 90, defaultDepth: 60, minDepth: 60, maxDepth: 60, fixedWidth: true, fixedDimensions: true, notes: 'MEDIDAS FIJAS 90x90x60cm' },
  { tool: 'place_deco_hood', category: 'decoration', name: 'Campana Mural FDV Conic 90', variant: 'deco_hood', defaultWidth: 89.8, minWidth: 89.8, maxWidth: 89.8, defaultHeight: 70, minHeight: 70, maxHeight: 70, defaultDepth: 50, minDepth: 50, maxDepth: 50, fixedWidth: true, fixedDimensions: true, notes: 'MEDIDAS FIJAS 90x70x50cm (centrar sobre cocina/encimera)' },
  { tool: 'place_deco_plant', category: 'decoration', name: 'Planta Interior Decorativa', variant: 'deco_plant', defaultWidth: 40, minWidth: 40, maxWidth: 40, defaultHeight: 95, minHeight: 95, maxHeight: 95, defaultDepth: 40, minDepth: 40, maxDepth: 40, fixedWidth: true, fixedDimensions: true },
  { tool: 'place_deco_barstool', category: 'decoration', name: 'Piso Barra Decorativo', variant: 'deco_barstool', defaultWidth: 48, minWidth: 48, maxWidth: 48, defaultHeight: 89, minHeight: 89, maxHeight: 89, defaultDepth: 46.5, minDepth: 46.5, maxDepth: 46.5, fixedWidth: true, fixedDimensions: true, notes: 'MEDIDAS FIJAS 48x89x46.5cm (ubicación libre en piso; frente asiento +Z, respaldo -Z; ideal junto a barra/isla/península/cubierta auxiliar)' },
];

const DEFAULT_FALLBACK_TEXTURES: AiBoardTextureEntry[] = [
  { id: 'def_mas_blanco_18', name: 'Masisa Blanco', brand: 'Masisa', category: 'solidos', finish: 'Mate', thicknessMm: 18, material: 'melamina', url: '#FFFFFF', stock: 50 },
  { id: 'def_mas_negro_18', name: 'Masisa Negro', brand: 'Masisa', category: 'solidos', finish: 'Mate', thicknessMm: 18, material: 'melamina', url: '#171717', stock: 50 },
];

export function findCatalogEntryForCabinet(
  cab: Pick<CabinetType, 'type' | 'variant' | 'isPeninsulaConnector'>
): AiModuleCatalogEntry | undefined {
  if (cab.isPeninsulaConnector) {
    return AI_ALLOWED_MODULES.find((m) => m.tool === 'place_base_peninsula_connector');
  }
  const v = (cab.variant || '').toLowerCase();
  const byTypeAndVariant = AI_ALLOWED_MODULES.find(
    (m) =>
      m.category === cab.type &&
      (m.variant.toLowerCase() === v ||
        (v.startsWith('corner_blind') && m.variant.startsWith('corner_blind')) ||
        (v.startsWith('wall_corner_blind') && m.variant.startsWith('wall_corner_blind')))
  );
  if (byTypeAndVariant) return byTypeAndVariant;
  return AI_ALLOWED_MODULES.find((m) => m.variant.toLowerCase() === v);
}

export function getApprovedBoardTextures(): AiBoardTextureEntry[] {
  const adminTextures = useAdminStore.getState().textures || [];
  const filtered: AiBoardTextureEntry[] = [];

  for (const t of adminTextures) {
    if (!t.active) continue;
    if (t.approvalStatus && t.approvalStatus !== 'approved') continue;
    const stock = t.stock !== undefined ? t.stock : 30;
    if (stock <= 0) continue;

    const cat = String(t.category || '');
    const n = (t.name || '').toLowerCase();
    const b = (t.brand || t.providerName || '').toLowerCase();
    const isStone =
      cat === 'piedras_marmoles' ||
      cat === 'cubiertas_hpl' ||
      n.includes('qstone') ||
      b.includes('qstone') ||
      b.includes('sysprotec');
    const isCountertopHpl = t.thicknessMm === 8 || n.includes('cubierta') || cat === 'cubiertas_hpl';
    const isAuxWood = cat === 'cubiertas_madera';
    const isRibbedCladding = cat === 'revestimientos_ripados';
    if (isStone || isCountertopHpl || isAuxWood || isRibbedCladding) continue;

    const url = t.url || t.previewUrl || '#CCCCCC';
    const isHpl =
      cat === 'hpl_autor' ||
      n.includes('abet') ||
      n.includes('hpl') ||
      n.includes('laminati') ||
      url.toLowerCase().includes('abet');

    const fullName = t.name.toLowerCase().includes((t.brand || '').toLowerCase())
      ? t.name
      : `${t.brand ? t.brand + ' ' : ''}${t.name}`;

    filtered.push({
      id: t.id,
      name: fullName.trim(),
      brand: t.brand || t.providerName || 'Catálogo',
      category: cat || 'melamina',
      finish: t.finish || 'Estándar',
      thicknessMm: t.thicknessMm || (isHpl ? 0.9 : 18),
      material: isHpl ? 'hpl' : 'melamina',
      url,
      stock,
    });
  }

  return filtered.length > 0 ? filtered : DEFAULT_FALLBACK_TEXTURES;
}

export function getApprovedAuxWoodCountertops(): AiAuxiliaryWoodCountertopEntry[] {
  const adminTextures = useAdminStore.getState().textures || [];
  const approved = adminTextures.filter(
    (t) =>
      t.category === 'cubiertas_madera' &&
      t.active &&
      (t.approvalStatus === 'approved' || !t.approvalStatus)
  );
  if (approved.length > 0) {
    return approved.map((t) => ({
      id: t.id,
      name: t.name,
      brand: t.brand || t.providerName || IGNIS_TERRA_LENGA_SPECS.providerName,
      code: t.code || IGNIS_TERRA_LENGA_SPECS.code,
      species: t.materialSpecies || IGNIS_TERRA_LENGA_SPECS.species,
      thicknessMm: t.thicknessMm || IGNIS_TERRA_LENGA_SPECS.thicknessMm,
      panelWidthCm: t.sheetWidthM ? Math.round(t.sheetWidthM * 100) : 100,
      panelLengthCm: t.sheetHeightM ? Math.round(t.sheetHeightM * 100) : 240,
      finish: t.finish || IGNIS_TERRA_LENGA_SPECS.finish,
    }));
  }
  return [
    {
      id: IGNIS_TERRA_LENGA_SPECS.textureId,
      name: IGNIS_TERRA_LENGA_SPECS.name,
      brand: IGNIS_TERRA_LENGA_SPECS.providerName,
      code: IGNIS_TERRA_LENGA_SPECS.code,
      species: IGNIS_TERRA_LENGA_SPECS.species,
      thicknessMm: IGNIS_TERRA_LENGA_SPECS.thicknessMm,
      panelWidthCm: 100,
      panelLengthCm: 240,
      finish: IGNIS_TERRA_LENGA_SPECS.finish,
    },
  ];
}

export function resolveApprovedAuxWoodCountertop(idOrName?: string): {
  material: AiAuxiliaryWoodCountertopEntry;
  wasFallback: boolean;
} {
  const catalog = getApprovedAuxWoodCountertops();
  if (!idOrName || !idOrName.trim()) {
    return { material: catalog[0], wasFallback: false };
  }
  const q = idOrName.trim().toLowerCase();
  const exact = catalog.find(
    (m) =>
      m.id.toLowerCase() === q ||
      m.code.toLowerCase() === q ||
      m.name.toLowerCase() === q
  );
  if (exact) return { material: exact, wasFallback: false };

  const partial = catalog.find(
    (m) =>
      m.name.toLowerCase().includes(q) ||
      m.species.toLowerCase().includes(q) ||
      m.brand.toLowerCase().includes(q) ||
      q.includes(m.species.toLowerCase()) ||
      q.includes('lenga')
  );
  if (partial) return { material: partial, wasFallback: false };

  return { material: catalog[0], wasFallback: true };
}

export function getApprovedRibbedCladdings(): AiRibbedCladdingEntry[] {
  const adminTextures = useAdminStore.getState().textures || [];
  const approved = adminTextures.filter(
    (t) =>
      t.category === 'revestimientos_ripados' &&
      t.active &&
      (t.approvalStatus === 'approved' || !t.approvalStatus)
  );
  if (approved.length > 0) {
    return approved.map((t) => {
      const spec = resolveRibbedCladdingSpec(t.id, adminTextures) || resolveRibbedCladdingSpec(t.url, adminTextures);
      const fullName = t.name.toLowerCase().includes((t.brand || '').toLowerCase())
        ? t.name
        : `${t.brand ? t.brand + ' ' : ''}${t.name}`;
      return {
        id: t.id,
        name: fullName.trim(),
        brand: t.brand || t.providerName || 'Masisa',
        code: t.code || spec?.code || t.id,
        profile: spec?.profile || 'ripado',
        thicknessMm: t.thicknessMm || spec?.thicknessMm || 12,
        finish: t.finish || spec?.finish || 'Revestimiento Ripado Vertical',
        boxCoverageM2: spec?.boxCoverageM2 || (t.thicknessMm === 15 ? 1.56 : 2.16),
        priceBoxClp: t.priceSheetClp || spec?.priceBoxClp || 59900,
        url: t.url || t.previewUrl || (spec ? getRibbedPreviewUrl(spec.id) : ''),
      };
    });
  }
  return MASISA_RIBBED_CLADDING_SPECS.map((spec) => ({
    id: spec.id,
    name: `${spec.brand} ${spec.name}`,
    brand: spec.brand,
    code: spec.code,
    profile: spec.profile,
    thicknessMm: spec.thicknessMm,
    finish: spec.finish,
    boxCoverageM2: spec.boxCoverageM2,
    priceBoxClp: spec.priceBoxClp,
    url: getRibbedPreviewUrl(spec.id),
  }));
}

export function resolveApprovedRibbedCladding(
  idOrName?: string,
  requireExplicitMatch = false
): { cladding: AiRibbedCladdingEntry; wasFallback: boolean } | null {
  const catalog = getApprovedRibbedCladdings();
  if (catalog.length === 0) return null;
  if (!idOrName || !idOrName.trim()) {
    return requireExplicitMatch ? null : { cladding: catalog[0], wasFallback: false };
  }

  const normalize = (s: string) =>
    s
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim();

  const q = normalize(idOrName);
  const exact = catalog.find(
    (c) =>
      normalize(c.id) === q ||
      normalize(c.code) === q ||
      normalize(c.name) === q
  );
  if (exact) return { cladding: exact, wasFallback: false };

  // Puntuación por palabras clave (ej. "micro ripado bosco", "ripado carvalo", "verde glaciar", "pacifico", "gris grafito")
  const tokens = q.split(/[\s,_\-\/]+/).filter((w) => w.length >= 2);
  let best: { item: AiRibbedCladdingEntry; score: number } | null = null;
  for (const item of catalog) {
    const hay = normalize(`${item.id} ${item.code} ${item.name} ${item.finish} ${item.profile}`);
    let score = 0;
    if (hay.includes(q)) score += 10;
    for (const tok of tokens) {
      if (hay.includes(tok)) {
        score += tok === 'micro' || tok === 'pintado' || tok === 'carvalo' || tok === 'bosco' || tok === 'glaciar' || tok === 'pacifico' || tok === 'grafito' || tok === 'blanco' ? 4 : 1;
      }
    }
    if (q.includes('micro') && item.profile === 'micro_ripado') score += 5;
    if (!q.includes('micro') && q.includes('ripado') && item.profile !== 'micro_ripado') score += 1;
    if (q.includes('pintado') && item.profile === 'ripado_pintado') score += 4;
    if (score > 0 && (!best || score > best.score)) {
      best = { item, score };
    }
  }

  if (best && (!requireExplicitMatch || best.score >= 4)) {
    return { cladding: best.item, wasFallback: false };
  }

  if (requireExplicitMatch) return null;
  return { cladding: catalog[0], wasFallback: true };
}

export function buildAiCatalogSnapshot(): AiCatalogSnapshot {
  const kitchenState = useKitchenStore.getState();
  const boardTextures = getApprovedBoardTextures();
  const auxiliaryWoodCountertops = getApprovedAuxWoodCountertops();
  const ribbedCladdings = getApprovedRibbedCladdings();
  const activeQstone = (kitchenState.qstoneCatalog?.length ? kitchenState.qstoneCatalog : DEFAULT_QSTONE_CATALOG).filter(
    (q) => q.active !== false
  );

  return {
    modules: AI_ALLOWED_MODULES,
    boardTextures: boardTextures.slice(0, 90),
    countertops: activeQstone.map((q) => ({
      id: q.id,
      name: q.name,
      materialType: q.materialType,
      thicknessMm: q.thicknessMm,
      colorHex: q.colorHex,
      finish: q.finish,
    })),
    auxiliaryWoodCountertops,
    ribbedCladdings,
    sinks: Object.values(QSTONE_SINKS)
      .filter((s): s is NonNullable<typeof s> => Boolean(s))
      .map((s) => ({
        id: s.id,
        name: s.name,
        bowls: s.bowls,
        minCabinetWidthCm: s.minCabinetWidthCm,
      })),
    cooktops: Object.values(FDV_COOKTOPS)
      .filter((c): c is NonNullable<typeof c> => Boolean(c))
      .map((c) => ({
        id: c.id,
        name: c.name,
        burners: c.burners,
        minCabinetWidthCm: c.minCabinetWidthCm,
      })),
    handles: HANDLE_CATALOG.map((h) => ({
      id: h.id,
      name: h.name,
      category: h.category,
      finishes: h.finishes,
      lengths: h.lengths,
    })),
    golaSystems: ['none', 'aluminum', 'black'],
    wallColors: WALL_COLOR_OPTIONS.map((w) => ({
      id: w.id,
      name: w.name,
      hex: w.hex,
      category: w.category,
    })),
    floorTypes: FLOOR_TYPE_OPTIONS.map((f) => ({
      id: f.id,
      name: f.name,
      category: f.category,
      primaryColor: f.primaryColor,
    })),
    mepTypes: Object.values(MEP_TYPE_CONFIGS).map((m) => ({
      type: m.type,
      label: m.label,
      defaultElevationCm: m.defaultElevationCm,
    })),
    mepPresets: MEP_PRESETS.map((p) => ({
      id: p.id,
      name: p.name,
    })),
  };
}

export interface AiInteractiveElementInfo {
  key: string;
  label: string;
  type: 'door' | 'drawer';
}

export function cabinetSupportsShelves(cab: CabinetType): boolean {
  if (cab.type === 'decoration' || cab.variant?.startsWith('deco_')) return false;
  if (
    cab.variant === 'base_sink_2_doors' ||
    cab.variant === 'sink_2_doors' ||
    cab.variant === 'base_cooktop_3_drawers' ||
    cab.variant === 'cooktop_3_drawers'
  ) {
    return false;
  }
  return (
    isCabinetWithDoors(cab) ||
    cab.variant === 'wall_open' ||
    cab.variant === 'tall_open' ||
    cab.variant === 'tall_terminal_shelves' ||
    cab.variant === 'open'
  );
}

export function getCabinetInteractiveElements(cab: CabinetType): AiInteractiveElementInfo[] {
  if (cab.type === 'decoration' || cab.variant?.startsWith('deco_')) return [];
  const variant = cab.variant;
  if (
    variant === 'wall_open' ||
    variant === 'tall_open' ||
    variant === 'tall_terminal_shelves' ||
    variant === 'open' ||
    variant?.includes('wine_rack')
  ) {
    return [];
  }

  const elements: AiInteractiveElementInfo[] = [];
  const is2Doors =
    variant === '2_doors' ||
    variant === 'wall_2_doors' ||
    variant === 'tall_2_doors' ||
    variant === 'base_sink_2_doors' ||
    variant === 'sink_2_doors' ||
    (variant === 'wall_over_fridge' && cab.overFridgeFrontType !== 'lift_up') ||
    (!variant && cab.width > 60);
  const is1Door =
    variant === '1_door' ||
    variant === 'wall_1_door' ||
    variant === 'tall_1_door' ||
    (!variant && cab.width <= 60);
  const isCornerBlind =
    variant === 'corner_blind' ||
    variant?.startsWith('corner_blind') ||
    variant?.startsWith('wall_corner_blind');

  if (variant === 'wall_hood_new_flow') {
    elements.push({ key: 'door-0', label: 'Puerta Superior Izq.', type: 'door' });
    elements.push({ key: 'door-1', label: 'Puerta Superior Der.', type: 'door' });
    elements.push({ key: 'hood-visor', label: 'Visera Telescópica Campana', type: 'drawer' });
  } else if (is2Doors) {
    elements.push({ key: 'door-0', label: 'Puerta Izquierda', type: 'door' });
    elements.push({ key: 'door-1', label: 'Puerta Derecha', type: 'door' });
  } else if (is1Door || isCornerBlind) {
    const doorLabel = variant?.startsWith('wall_corner_blind')
      ? 'Puerta Esquinero Aéreo'
      : isCornerBlind
      ? 'Puerta Esquinero'
      : 'Puerta Frontal';
    elements.push({ key: 'door-0', label: doorLabel, type: 'door' });
  } else if (variant === 'tall_split_2_doors') {
    elements.push({ key: 'door-upper', label: 'Puerta Superior', type: 'door' });
    elements.push({ key: 'door-lower', label: 'Puerta Inferior', type: 'door' });
  } else if (variant === 'wall_lift_up_double') {
    elements.push({ key: 'door-upper', label: 'Pta. Elevable Sup.', type: 'door' });
    elements.push({ key: 'door-lower', label: 'Pta. Elevable Inf.', type: 'door' });
  } else if (variant === 'wall_microwave_niche') {
    elements.push({ key: 'door-top', label: 'Pta. Superior Elevable', type: 'door' });
  } else if (variant === 'wall_door_shelf') {
    elements.push({ key: 'door-top', label: 'Puerta Superior', type: 'door' });
  } else if (variant === 'wall_lift_up' || (variant === 'wall_over_fridge' && cab.overFridgeFrontType === 'lift_up')) {
    elements.push({ key: 'door-lift', label: 'Puerta Elevable', type: 'door' });
  } else if (variant === 'corner_l' || variant === 'base_corner_l') {
    elements.push({ key: 'door-0', label: 'Puerta Escuadra 1', type: 'door' });
    elements.push({ key: 'door-1', label: 'Puerta Escuadra 2', type: 'door' });
  } else if (variant === 'sink_u_drawer') {
    elements.push({ key: 'drawer-0', label: 'Cajón en U (Sifón)', type: 'drawer' });
    elements.push({ key: 'drawer-1', label: 'Cacerolero Inferior', type: 'drawer' });
  } else if (variant === 'tall_inner_drawers') {
    elements.push({ key: 'door-0', label: 'Puerta Despensa 155°', type: 'door' });
    elements.push({ key: 'drawer-0', label: 'Cajón Interior 1 (Sup.)', type: 'drawer' });
    elements.push({ key: 'drawer-1', label: 'Cajón Interior 2', type: 'drawer' });
    elements.push({ key: 'drawer-2', label: 'Cajón Interior 3', type: 'drawer' });
    elements.push({ key: 'drawer-3', label: 'Cajón Interior 4 (Inf.)', type: 'drawer' });
  } else if (
    variant === 'tall_oven_micro' ||
    variant === 'tall_oven_vent' ||
    variant === 'tall_microwave_niche'
  ) {
    if (variant === 'tall_oven_micro' && cab.towerLowerType === 'drawers') {
      elements.push({ key: 'drawer-0', label: 'Cacerolero Inferior 1', type: 'drawer' });
      elements.push({ key: 'drawer-1', label: 'Cacerolero Inferior 2', type: 'drawer' });
    } else {
      elements.push({ key: 'door-lower', label: 'Puerta Inferior', type: 'door' });
    }
    elements.push({ key: 'door-top', label: 'Puerta Superior', type: 'door' });
  } else if (variant === '1_door_1_drawer') {
    elements.push({ key: 'drawer-0', label: 'Cajón Superior', type: 'drawer' });
    elements.push({ key: 'door-0', label: 'Puerta Inferior', type: 'door' });
  } else if (variant === '4_drawers') {
    elements.push({ key: 'drawer-0', label: 'Cajón 1 (Superior)', type: 'drawer' });
    elements.push({ key: 'drawer-1', label: 'Cajón 2', type: 'drawer' });
    elements.push({ key: 'drawer-2', label: 'Cajón 3', type: 'drawer' });
    elements.push({ key: 'drawer-3', label: 'Cajón 4 (Inferior)', type: 'drawer' });
  } else if (variant === '2_pot_drawers') {
    elements.push({ key: 'drawer-0', label: 'Cacerolero Superior', type: 'drawer' });
    elements.push({ key: 'drawer-1', label: 'Cacerolero Inferior', type: 'drawer' });
  } else if (variant === '3_drawers_veggie' || variant === 'base_3_drawers_veggie') {
    elements.push({ key: 'drawer-2', label: 'Cajón 1 (Superior)', type: 'drawer' });
    elements.push({ key: 'drawer-1', label: 'Cajón 2 (Medio)', type: 'drawer' });
    elements.push({ key: 'drawer-0', label: 'Cajón 3 (Inferior)', type: 'drawer' });
  } else if (variant === '2_drawers_1_pot') {
    elements.push({ key: 'drawer-2', label: 'Cajón 1 (Superior)', type: 'drawer' });
    elements.push({ key: 'drawer-1', label: 'Cajón 2 (Medio)', type: 'drawer' });
    elements.push({ key: 'drawer-0', label: 'Cacerolero Inferior', type: 'drawer' });
  } else if (variant === 'base_cooktop_3_drawers' || variant === 'cooktop_3_drawers') {
    elements.push({ key: 'drawer-1', label: 'Cajón 2 (Medio)', type: 'drawer' });
    elements.push({ key: 'drawer-0', label: 'Cacerolero Inferior', type: 'drawer' });
  } else if (variant === 'spice_rack') {
    elements.push({ key: 'drawer-0', label: 'Especiero Extraíble', type: 'drawer' });
  } else if (cab.type === 'closet' || variant?.startsWith('closet_')) {
    const isClosetDoors = Boolean(
      cab.hasDoors || variant === 'closet_2_doors' || variant === 'closet_inner_drawers'
    );
    if (isClosetDoors) {
      if (cab.width > 50) {
        elements.push({ key: 'door-0', label: 'Puerta Izquierda', type: 'door' });
        elements.push({ key: 'door-1', label: 'Puerta Derecha', type: 'door' });
      } else {
        elements.push({ key: 'door-0', label: 'Puerta Clóset', type: 'door' });
      }
    }
    const effDrawersCount =
      cab.drawersCount !== undefined
        ? cab.drawersCount
        : variant === 'closet_drawers'
        ? 4
        : variant === 'closet_mixed' || variant === 'closet_inner_drawers'
        ? 3
        : variant === 'closet_2_doors'
        ? 2
        : 0;
    for (let i = 0; i < effDrawersCount; i++) {
      elements.push({ key: `drawer-${i}`, label: `Cajón ${i + 1}`, type: 'drawer' });
    }
  }

  return elements;
}

export interface AiFloorPlanZone {
  name: string;
  type:
    | 'kitchen'
    | 'bedroom'
    | 'walkin'
    | 'bathroom'
    | 'living'
    | 'dining'
    | 'hallway'
    | 'laundry'
    | 'courtyard'
    | 'patio'
    | 'terrace'
    | 'other';
  center: { x: number; y: number };
  bounds?: { minX: number; maxX: number; minY: number; maxY: number };
  wallLabels?: string[];
}

let sessionDetectedZones: AiFloorPlanZone[] = [];

export function setAiDetectedZones(zones: AiFloorPlanZone[]): void {
  sessionDetectedZones = Array.isArray(zones) ? zones : [];
}

export function getAiDetectedZones(): AiFloorPlanZone[] {
  return sessionDetectedZones;
}

export function getWallLabelForAiWall(
  wall: { id?: string; isInterior?: boolean },
  perimeterIndex: number,
  interiorIndex: number,
  perimeterSegLabel?: string
): string {
  const isInterior = Boolean(
    wall.isInterior || (wall.id && !wall.id.startsWith('wall_v_') && !/^wall_\d+_/.test(wall.id))
  );
  if (isInterior) {
    const tMatch = wall.id?.match(/wall_interior_(T\d+)/i);
    if (tMatch?.[1]) return tMatch[1].toUpperCase();
    return `T${interiorIndex + 1}`;
  }
  const perimIdMatch = wall.id?.match(/^wall_v_(\d+)$/i);
  const resolvedPerimIndex = perimIdMatch ? parseInt(perimIdMatch[1], 10) : perimeterIndex;
  if (perimeterSegLabel && !perimIdMatch) return perimeterSegLabel;
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  if (resolvedPerimIndex < 26) return letters[resolvedPerimIndex];
  return letters[Math.floor(resolvedPerimIndex / 26) - 1] + letters[resolvedPerimIndex % 26];
}

export function buildCurrentKitchenStateSummary() {
  const s = useKitchenStore.getState();
  const vertices = s.roomConfig?.vertices || [];
  const courtyards = (s.roomConfig?.courtyards || []).filter((c) => Array.isArray(c) && c.length >= 3);
  const wallSegments = analyzeRoomWalls(vertices);
  const outerAreaM2 = calculatePolygonArea(vertices);
  const courtyardsAreaM2 = courtyards.reduce((acc, poly) => acc + calculatePolygonArea(poly), 0);
  const areaM2 = Math.max(0, Number((outerAreaM2 - courtyardsAreaM2).toFixed(2)));

  let perimeterCounter = 0;
  let interiorCounter = 0;

  const walls = (s.walls || []).map((w, idx) => {
    const len = Math.round(Math.hypot(w.end[0] - w.start[0], w.end[1] - w.start[1]));
    const isInterior = Boolean(
      w.isInterior || (w.id && !w.id.startsWith('wall_v_') && !/^wall_\d+_/.test(w.id))
    );
    const perimIdMatch = !isInterior ? w.id?.match(/^wall_v_(\d+)$/i) : null;
    const segIdx = perimIdMatch ? parseInt(perimIdMatch[1], 10) : perimeterCounter;
    const seg = !isInterior ? wallSegments[segIdx] : undefined;
    const label = getWallLabelForAiWall(w, segIdx, interiorCounter, seg?.label);
    if (isInterior) {
      interiorCounter++;
    } else {
      perimeterCounter++;
    }
    return {
      index: idx,
      id: w.id,
      label,
      lengthCm: len,
      heightCm: w.height || s.roomConfig.wallHeight || 250,
      thicknessCm: w.thickness || s.roomConfig.wallThickness || 20,
      start: w.start,
      end: w.end,
      isInterior,
    };
  });

  const wallLabelById = new Map<string, string>();
  walls.forEach((w) => wallLabelById.set(w.id, w.label));

  const roomPoly: [number, number][] = vertices.map((v) => [v.x, v.y]);
  const interiorCorners: Array<{
    walls: [string, string];
    wallA: string;
    wallAEnd: 'start' | 'end';
    wallB: string;
    wallBEnd: 'start' | 'end';
    vertex: [number, number];
  }> = [];
  const seenCornerKeys = new Set<string>();
  for (let i = 0; i < walls.length; i++) {
    const w1 = walls[i];
    if (w1.lengthCm < 15) continue;
    const mid1: [number, number] = [(w1.start[0] + w1.end[0]) / 2, (w1.start[1] + w1.end[1]) / 2];
    const [n1xBase, n1zBase] = getWallInwardNormal(w1.start[0], w1.start[1], w1.end[0], w1.end[1], roomPoly);
    const dirs1 = w1.isInterior ? [1, -1] : [1];
    for (let j = i + 1; j < walls.length; j++) {
      const w2 = walls[j];
      if (w2.lengthCm < 15) continue;
      const mid2: [number, number] = [(w2.start[0] + w2.end[0]) / 2, (w2.start[1] + w2.end[1]) / 2];
      const [n2xBase, n2zBase] = getWallInwardNormal(w2.start[0], w2.start[1], w2.end[0], w2.end[1], roomPoly);
      const dirs2 = w2.isInterior ? [1, -1] : [1];

      const endPairs: Array<{ p1: [number, number]; e1: 'start' | 'end'; p2: [number, number]; e2: 'start' | 'end' }> = [
        { p1: w1.start, e1: 'start', p2: w2.start, e2: 'start' },
        { p1: w1.start, e1: 'start', p2: w2.end, e2: 'end' },
        { p1: w1.end, e1: 'end', p2: w2.start, e2: 'start' },
        { p1: w1.end, e1: 'end', p2: w2.end, e2: 'end' },
      ];
      let shared: { vertex: [number, number]; e1: 'start' | 'end'; e2: 'start' | 'end' } | null = null;
      let minVDist = 40;
      for (const ep of endPairs) {
        const d = Math.hypot(ep.p1[0] - ep.p2[0], ep.p1[1] - ep.p2[1]);
        if (d < minVDist) {
          minVDist = d;
          shared = {
            vertex: [(ep.p1[0] + ep.p2[0]) / 2, (ep.p1[1] + ep.p2[1]) / 2],
            e1: ep.e1,
            e2: ep.e2,
          };
        }
      }
      if (!shared) continue;

      for (const d1 of dirs1) {
        const n1x = n1xBase * d1;
        const n1z = n1zBase * d1;
        for (const d2 of dirs2) {
          const n2x = n2xBase * d2;
          const n2z = n2zBase * d2;
          if (Math.abs(n1x * n2x + n1z * n2z) >= 0.45) continue;
          const proj2On1 = (mid2[0] - shared.vertex[0]) * n1x + (mid2[1] - shared.vertex[1]) * n1z;
          const proj1On2 = (mid1[0] - shared.vertex[0]) * n2x + (mid1[1] - shared.vertex[1]) * n2z;
          if (proj2On1 <= 5 || proj1On2 <= 5) continue;

          const cornerKey = `${w1.label}_${shared.e1}_${w2.label}_${shared.e2}`;
          if (!seenCornerKeys.has(cornerKey)) {
            seenCornerKeys.add(cornerKey);
            interiorCorners.push({
              walls: [w1.label, w2.label],
              wallA: w1.label,
              wallAEnd: shared.e1,
              wallB: w2.label,
              wallBEnd: shared.e2,
              vertex: [Math.round(shared.vertex[0]), Math.round(shared.vertex[1])],
            });
          }
        }
      }
    }
  }

  // Mantener zonas solo si todavía hay muros interiores o coinciden con el recinto actual
  const activeZones = sessionDetectedZones.length > 0 ? sessionDetectedZones : [];

  const islandCabs = (s.cabinets || []).filter((c) => c.type === 'island');
  const peninsulaWings = detectPeninsulaWings(s.cabinets || []);
  const peninsulaWingIds = new Set<string>();
  peninsulaWings.forEach((w) => w.wingCabinetIds.forEach((id) => peninsulaWingIds.add(id)));
  const peninsulasSummary = peninsulaWings.map((w) => {
    const wingCabs = (s.cabinets || []).filter((c) => w.wingCabinetIds.has(c.id));
    const wingLengthCm = Math.round(wingCabs.reduce((sum, c) => sum + (Number(c.width) || 0), 0));
    return {
      connectorId: w.connector.id,
      connectorMode: w.frame.mode,
      backSide: w.frame.backSide,
      wingCabinetIds: Array.from(w.wingCabinetIds),
      wingLengthCm,
    };
  });
  const islandDepths = islandCabs.map((c) => Number(c.depth) || 60);
  const islandMinDepthCm = islandDepths.length > 0 ? Math.min(...islandDepths) : 60;
  const islandMaxCabDepthCm = islandDepths.length > 0 ? Math.max(...islandDepths) : 60;
  const runOverrides = s.countertopConfig.runOverrides;
  const islandRunOverhangBackOverride = runOverrides
    ? Object.keys(runOverrides)
        .filter((runId) => runId.startsWith('ISL-'))
        .map((runId) => runOverrides[runId]?.overhangBackCm)
        .find((val): val is number => val !== undefined)
    : undefined;
  const islandOverhangCm =
    islandRunOverhangBackOverride ??
    s.countertopConfig.islandOverhangBackCm ??
    s.countertopConfig.islandOverhangCm ??
    30;
  const islandMaxSideDepthCm = islandMaxCabDepthCm + islandOverhangCm;
  const approvedBoardTextures = getApprovedBoardTextures();
  const approvedRibbedCladdings = getApprovedRibbedCladdings();
  const islandBackTexMatch =
    approvedBoardTextures.find(
      (t) => t.url.toLowerCase() === (s.islandBackConfig.decorativeColor || '').toLowerCase()
    ) ||
    approvedRibbedCladdings.find(
      (t) => t.url.toLowerCase() === (s.islandBackConfig.decorativeColor || '').toLowerCase()
    );
  const activeWallCladdings = (Object.entries(s.spaceDecoration?.wallDecorations || {}) as Array<[string, WallDecorationItem]>)
    .map(([wallKey, deco]) => {
      const spec = resolveRibbedCladdingSpec(
        deco?.textureId || deco?.supplyId || deco?.imageUrl,
        useAdminStore.getState().textures
      );
      if (!spec) return null;
      const allWalls = s.walls || [];
      const wallIdx = allWalls.findIndex((w) => w.id === wallKey);
      const wallObj = wallIdx >= 0 ? allWalls[wallIdx] : undefined;
      let perimCount = 0;
      let intCount = 0;
      for (let i = 0; i < wallIdx; i++) {
        const w = allWalls[i];
        const isInt = Boolean(w.isInterior || (w.id && !w.id.startsWith('wall_v_') && !/^wall_\d+_/.test(w.id)));
        if (isInt) intCount++;
        else perimCount++;
      }
      const wallLabel = wallObj ? getWallLabelForAiWall(wallObj, perimCount, intCount) : wallKey;
      return {
        wallLabel,
        textureId: spec.id,
        name: `${spec.brand} ${spec.name}`,
        coverageMode: deco.coverageMode || 'full',
        ...(deco.sectionWidthCm !== undefined ? { widthCm: deco.sectionWidthCm } : {}),
        ...(deco.sectionOffsetCm !== undefined ? { offsetCm: deco.sectionOffsetCm } : {}),
      };
    })
    .filter(Boolean);
  const availableAuxRuns = getAvailableRunsForAuxCountertop(
    s.cabinets || [],
    s.countertopConfig,
    s.walls || [],
    s.architecturalElements || [],
    s.roomConfig,
    s.islandBackConfig
  ).map((run) => ({
    id: run.id,
    name: run.name,
    type: run.type,
    lengthCm: Math.round((run.totalLengthMm || 0) / 10),
    depthCm: Math.round((run.depthMm || 0) / 10),
    cabinetIds: (run.cabinets || []).map((c) => c.id),
  }));

  return {
    room: {
      type: s.roomConfig.type,
      areaM2,
      wallHeightCm: s.roomConfig.wallHeight,
      wallThicknessCm: s.roomConfig.wallThickness,
      vertices,
      walls,
      ...(interiorCorners.length > 0 ? { interiorCorners } : {}),
      ...(courtyards.length > 0 ? { courtyards } : {}),
      ...(activeZones.length > 0 ? { zones: activeZones } : {}),
    },
    architecturalElements: (s.architecturalElements || []).map((el) => {
      const wall = walls.find((w) => w.id === el.wallId);
      const offsetFromStartCm = wall ? Math.round((el.offset || 0) + wall.lengthCm / 2) : undefined;
      return {
        id: el.id,
        type: el.type,
        name: el.name,
        wallId: el.wallId,
        wallLabel: (el.wallId && wallLabelById.get(el.wallId)) || 'A',
        wallLengthCm: wall?.lengthCm,
        offsetFromStartCm,
        offsetFromCenterCm: Math.round(el.offset || 0),
        widthCm: el.width,
        heightCm: el.height,
        depthCm: el.depth,
        elevationCm: el.elevation,
        hingeSide: el.hingeSide,
        isOpen: Boolean(el.isOpen),
      };
    }),
    mepPoints: (s.mepPoints || []).map((p) => ({
      id: p.id,
      type: p.type,
      name: p.name,
      wallId: p.wallId,
      wallLabel: (p.wallId && wallLabelById.get(p.wallId)) || 'A',
      offsetFromStartCm: Math.round(p.wallOffset || 0),
      elevationCm: p.elevation,
    })),
    cabinets: (s.cabinets || []).map((c: CabinetType, idx: number) => {
      const bottomElevationCm = Math.round((c.position[1] - c.height / 2) * 10) / 10;
      const topElevationCm = Math.round((c.position[1] + c.height / 2) * 10) / 10;
      const supportsShelves = cabinetSupportsShelves(c);
      const isSplit = isCabinetWithSplitDoors(c);
      const splitCounts = isSplit ? getSplitCabinetShelvesCounts(c) : null;
      const interactiveElements = getCabinetInteractiveElements(c);
      const isBlindCorner = isCornerBlindVariant(c.variant);
      const isCornerL = c.variant === 'corner_l' || c.variant === 'base_corner_l';
      const cornerFiller = isBlindCorner ? getCornerFillerDims(c) : null;

      let hostWallLabel: string | undefined;
      if (c.type !== 'island' && c.variant !== 'deco_barstool' && c.variant !== 'deco_plant' && walls.length > 0) {
        const fX = Math.sin(c.rotation || 0);
        const fZ = Math.cos(c.rotation || 0);
        let bestWallScore = Infinity;
        for (const w of walls) {
          if (w.lengthCm < 1) continue;
          const uX = (w.end[0] - w.start[0]) / w.lengthCm;
          const uZ = (w.end[1] - w.start[1]) / w.lengthCm;
          const [nX, nZ] = getWallInwardNormal(w.start[0], w.start[1], w.end[0], w.end[1], roomPoly);
          const sProj = Math.max(0, Math.min(w.lengthCm, (c.position[0] - w.start[0]) * uX + (c.position[2] - w.start[1]) * uZ));
          const dist = Math.hypot(c.position[0] - (w.start[0] + sProj * uX), c.position[2] - (w.start[1] + sProj * uZ));
          const dot = w.isInterior ? Math.abs(nX * fX + nZ * fZ) : nX * fX + nZ * fZ;
          const score = dist + (dot > 0.5 ? 0 : 140);
          if (score < bestWallScore) {
            bestWallScore = score;
            hostWallLabel = w.label;
          }
        }
        if (bestWallScore >= 130) hostWallLabel = undefined;
      }

      return {
        id: c.id,
        index: idx + 1,
        label: getCabinetLabel(c, idx),
        type: c.type,
        variant: c.variant,
        ...(hostWallLabel ? { wallLabel: hostWallLabel } : {}),
        widthCm: c.width,
        heightCm: c.height,
        depthCm: c.depth,
        position: c.position.map((v) => Math.round(v)),
        bottomElevationCm,
        topElevationCm,
        rotationDeg: Math.round(((c.rotation || 0) * 180) / Math.PI),
        ...(isBlindCorner
          ? {
              blindSide: c.variant?.endsWith('_left') ? ('left' as const) : ('right' as const),
              blindWidthCm: c.blindWidth ?? (c.type === 'wall' ? c.depth : 60),
              cornerFillerFrontCm: cornerFiller?.frontCm ?? 5,
              cornerFillerReturnCm: cornerFiller?.returnCm ?? 5,
            }
          : {}),
        ...(isCornerL
          ? {
              cornerLeftDepthCm: c.cornerLeftDepth ?? 60,
              cornerRightDepthCm: c.cornerRightDepth ?? 60,
            }
          : {}),
        ...(c.isPeninsulaConnector
          ? {
              isPeninsulaConnector: true,
              peninsulaConnectorMode: c.peninsulaConnectorMode || 'exterior_door',
              peninsulaBackSide: c.peninsulaBackSide || 'right',
            }
          : {}),
        ...(peninsulaWingIds.has(c.id) ? { isPeninsulaWing: true } : {}),
        doorColor: c.doorColor || c.color,
        structureColor: c.structureColor || c.color,
        leftCoverPanel: c.leftCoverPanel?.enabled
          ? {
              enabled: true,
              extendToFloor: Boolean(c.leftCoverPanel.extendToFloor),
              hasCustomColor: Boolean(c.leftCoverPanel.color),
              ...(c.leftCoverPanel.depth ? { depthCm: c.leftCoverPanel.depth } : {}),
            }
          : { enabled: false },
        rightCoverPanel: c.rightCoverPanel?.enabled
          ? {
              enabled: true,
              extendToFloor: Boolean(c.rightCoverPanel.extendToFloor),
              hasCustomColor: Boolean(c.rightCoverPanel.color),
              ...(c.rightCoverPanel.depth ? { depthCm: c.rightCoverPanel.depth } : {}),
            }
          : { enabled: false },
        shelves: !supportsShelves
          ? null
          : isSplit && splitCounts
          ? { split: true, lower: splitCounts.lower, upper: splitCounts.upper }
          : { count: c.shelvesCount !== undefined ? c.shelvesCount : getDefaultShelvesCount(c) },
        isOpen: Boolean(c.isOpen),
        openElements: c.openElements || {},
        interactiveElements,
      };
    }),
    finishes: {
      wallColorHex: s.wallColor,
      wallCladdings: activeWallCladdings,
      floorTypeId: s.floorType,
      golaSystem: s.golaSystem,
      showSocle: s.showSocle,
      socleFinish: s.socleFinish,
      socleHeightCm: s.socleHeight,
      handleConfig: s.handleConfig,
      countertop: {
        enabled: s.countertopConfig.enabled,
        selectedProductId: s.countertopConfig.selectedProductId,
        sinkModel: s.countertopConfig.sinkModel,
        sinkCabinetId: s.countertopConfig.sinkCabinetId,
        cooktopModel: s.countertopConfig.cooktopModel,
        cooktopCabinetId: s.countertopConfig.cooktopCabinetId,
        backsplashMode: s.countertopConfig.backsplashMode,
        regruesoCm: s.countertopConfig.regruesoCm,
        baseRegruesoCm: s.countertopConfig.baseRegruesoCm ?? s.countertopConfig.regruesoCm,
        islandRegruesoCm: s.countertopConfig.islandRegruesoCm ?? s.countertopConfig.regruesoCm,
        regruesoOnOverhangSides: s.countertopConfig.regruesoOnOverhangSides !== false,
        waterfallLeft: s.countertopConfig.waterfallLeft,
        waterfallRight: s.countertopConfig.waterfallRight,
        baseWaterfallLeft: s.countertopConfig.baseWaterfallLeft ?? s.countertopConfig.waterfallLeft,
        baseWaterfallRight: s.countertopConfig.baseWaterfallRight ?? s.countertopConfig.waterfallRight,
        islandWaterfallLeft: s.countertopConfig.islandWaterfallLeft ?? s.countertopConfig.waterfallLeft,
        islandWaterfallRight: s.countertopConfig.islandWaterfallRight ?? s.countertopConfig.waterfallRight,
        islandOverhangBackCm: islandOverhangCm,
      },
      islandBack: {
        enabled: Boolean(s.islandBackConfig.enabled),
        materialType: s.islandBackConfig.materialType,
        decorativeColor: s.islandBackConfig.decorativeColor,
        decorativeTextureId: islandBackTexMatch?.id || null,
        decorativeTextureName: islandBackTexMatch?.name || s.islandBackConfig.decorativeColor,
        decorativeMaterial: s.islandBackConfig.decorativeMaterial,
        heightMode: s.islandBackConfig.heightMode,
        grainDirection: s.islandBackConfig.grainDirection || 'vertical',
        sidesEnabled: Boolean(s.islandBackConfig.sidesEnabled),
        sideLeftEnabled: s.islandBackConfig.sideLeftEnabled !== false,
        sideRightEnabled: s.islandBackConfig.sideRightEnabled !== false,
        sideDepthCm: s.islandBackConfig.sideDepthCm ?? islandMaxCabDepthCm,
        sideDepthRangeCm: [islandMinDepthCm, islandMaxSideDepthCm],
        sideHeightMode: s.islandBackConfig.sideHeightMode || s.islandBackConfig.heightMode,
      },
    },
    auxiliaryCountertops: (s.auxiliaryCountertops || []).map((aux) => ({
      id: aux.id,
      name: aux.name,
      targetRunId: aux.targetRunId,
      shape: aux.shape,
      attachSide: aux.attachSide,
      wrapFace: aux.wrapFace,
      alignMode: aux.alignMode,
      offsetAlongFaceCm: aux.offsetAlongFaceCm ?? 0,
      heightCm: aux.heightCm,
      lengthCm: aux.lengthCm,
      widthCm: aux.widthCm,
      wingDepthCm: aux.wingDepthCm,
      wingLengthCm: aux.wingLengthCm,
      supportType: aux.supportType,
      supportSetbackCm: aux.supportSetbackCm,
      materialTextureId: aux.materialTextureId,
      thicknessMm: aux.thicknessMm,
      showBrackets: aux.showBrackets,
    })),
    availableAuxRuns,
    ...(peninsulasSummary.length > 0 ? { peninsulas: peninsulasSummary } : {}),
  };
}

export function resolveApprovedTexture(
  idOrName?: string
): { texture: AiBoardTextureEntry; wasFallback: boolean } {
  const catalog = getApprovedBoardTextures();
  if (!idOrName || !idOrName.trim()) {
    return { texture: catalog[0], wasFallback: true };
  }

  const q = idOrName.trim().toLowerCase();
  const exactId = catalog.find((t) => t.id.toLowerCase() === q);
  if (exactId) return { texture: exactId, wasFallback: false };

  const exactUrl = catalog.find((t) => t.url.toLowerCase() === q);
  if (exactUrl) return { texture: exactUrl, wasFallback: false };

  const exactName = catalog.find((t) => t.name.toLowerCase() === q);
  if (exactName) return { texture: exactName, wasFallback: false };

  const partial = catalog.find(
    (t) => t.name.toLowerCase().includes(q) || q.includes(t.name.toLowerCase())
  );
  if (partial) return { texture: partial, wasFallback: false };

  const tokens = q.split(/[\s_-]+/).filter((w) => w.length >= 3);
  let best: AiBoardTextureEntry | null = null;
  let bestScore = 0;
  for (const t of catalog) {
    const hay = `${t.name} ${t.brand} ${t.category} ${t.finish}`.toLowerCase();
    let score = 0;
    for (const tok of tokens) {
      if (hay.includes(tok)) score += 1;
    }
    if (score > bestScore) {
      bestScore = score;
      best = t;
    }
  }
  if (best && bestScore > 0) {
    return { texture: best, wasFallback: true };
  }

  return { texture: catalog[0], wasFallback: true };
}

export function resolveApprovedModuleTool(toolOrVariant?: string): {
  entry: AiModuleCatalogEntry;
  specs: ReturnType<typeof getCabinetSpecsFromTool>;
  wasFallback: boolean;
} {
  const normalized = (toolOrVariant || '').trim().toLowerCase();
  if (normalized === 'place_base_sink_u_drawer' || normalized === 'sink_u_drawer' || normalized === 'base_sink_u_drawer') {
    const sink2Doors = AI_ALLOWED_MODULES.find((m) => m.tool === 'place_base_sink_2_doors')!;
    return { entry: sink2Doors, specs: getCabinetSpecsFromTool(sink2Doors.tool), wasFallback: false };
  }
  if (
    normalized === 'place_base_peninsula_connector' ||
    normalized === 'peninsula_connector' ||
    normalized === 'base_peninsula_connector' ||
    normalized === 'conexion_peninsula' ||
    normalized === 'conexion_base_peninsula' ||
    normalized === 'conector_peninsula'
  ) {
    const conn = AI_ALLOWED_MODULES.find((m) => m.tool === 'place_base_peninsula_connector')!;
    return { entry: conn, specs: getCabinetSpecsFromTool(conn.tool), wasFallback: false };
  }
  const exactTool = AI_ALLOWED_MODULES.find((m) => m.tool.toLowerCase() === normalized);
  if (exactTool) {
    return { entry: exactTool, specs: getCabinetSpecsFromTool(exactTool.tool), wasFallback: false };
  }

  const byVariant = AI_ALLOWED_MODULES.find(
    (m) => m.variant.toLowerCase() === normalized || m.tool.replace('place_', '') === normalized
  );
  if (byVariant) {
    return { entry: byVariant, specs: getCabinetSpecsFromTool(byVariant.tool), wasFallback: false };
  }

  if (
    normalized === 'piso' ||
    normalized.includes('barstool') ||
    normalized.includes('piso_barra') ||
    normalized.includes('piso_decorativo') ||
    normalized.includes('taburete') ||
    normalized.includes('banqueta') ||
    normalized.includes('silla_barra')
  ) {
    const stool = AI_ALLOWED_MODULES.find((m) => m.tool === 'place_deco_barstool')!;
    return { entry: stool, specs: getCabinetSpecsFromTool(stool.tool), wasFallback: false };
  }
  if (normalized.includes('planta') || normalized.includes('plant') || normalized.includes('maceta')) {
    const plant = AI_ALLOWED_MODULES.find((m) => m.tool === 'place_deco_plant')!;
    return { entry: plant, specs: getCabinetSpecsFromTool(plant.tool), wasFallback: false };
  }

  if (normalized.includes('wall') || normalized.includes('aereo')) {
    const fb = AI_ALLOWED_MODULES.find((m) => m.tool === 'place_wall_2_doors')!;
    return { entry: fb, specs: getCabinetSpecsFromTool(fb.tool), wasFallback: true };
  }
  if (normalized.includes('tall') || normalized.includes('torre') || normalized.includes('despensa')) {
    const fb = AI_ALLOWED_MODULES.find((m) => m.tool === 'place_tall_1_door')!;
    return { entry: fb, specs: getCabinetSpecsFromTool(fb.tool), wasFallback: true };
  }
  if (normalized.includes('closet') || normalized.includes('ropero') || normalized.includes('walkin') || normalized.includes('vestidor')) {
    const fb = AI_ALLOWED_MODULES.find((m) => m.tool === 'place_closet_2_doors')!;
    return { entry: fb, specs: getCabinetSpecsFromTool(fb.tool), wasFallback: true };
  }
  if (normalized.includes('island') || normalized.includes('isla')) {
    const fb = AI_ALLOWED_MODULES.find((m) => m.tool === 'place_island_2_doors')!;
    return { entry: fb, specs: getCabinetSpecsFromTool(fb.tool), wasFallback: true };
  }

  const fb = AI_ALLOWED_MODULES.find((m) => m.tool === 'place_base_2_doors')!;
  return { entry: fb, specs: getCabinetSpecsFromTool(fb.tool), wasFallback: true };
}

export function resolveApprovedCountertop(idOrName?: string): {
  id: string;
  name: string;
  thicknessMm: number;
  wasFallback: boolean;
} {
  const catalog = (useKitchenStore.getState().qstoneCatalog || DEFAULT_QSTONE_CATALOG).filter(
    (q) => q.active !== false
  );
  if (!idOrName) {
    const first = catalog[0] || DEFAULT_QSTONE_CATALOG[0];
    return { id: first.id, name: first.name, thicknessMm: first.thicknessMm, wasFallback: true };
  }

  const q = idOrName.trim().toLowerCase();
  const exact = catalog.find((c) => c.id.toLowerCase() === q || c.name.toLowerCase() === q);
  if (exact) {
    return { id: exact.id, name: exact.name, thicknessMm: exact.thicknessMm, wasFallback: false };
  }

  const partial = catalog.find((c) => c.name.toLowerCase().includes(q) || c.description.toLowerCase().includes(q));
  if (partial) {
    return { id: partial.id, name: partial.name, thicknessMm: partial.thicknessMm, wasFallback: true };
  }

  const first = catalog[0] || DEFAULT_QSTONE_CATALOG[0];
  return { id: first.id, name: first.name, thicknessMm: first.thicknessMm, wasFallback: true };
}

export function resolveWallColorHex(idOrHex?: string): { hex: string; name: string; wasFallback: boolean } {
  if (!idOrHex) return { hex: WALL_COLOR_OPTIONS[2].hex, name: WALL_COLOR_OPTIONS[2].name, wasFallback: true };
  const q = idOrHex.trim().toLowerCase();
  const match = WALL_COLOR_OPTIONS.find(
    (w) => w.id.toLowerCase() === q || w.hex.toLowerCase() === q || w.name.toLowerCase().includes(q)
  );
  if (match) return { hex: match.hex, name: match.name, wasFallback: false };
  return { hex: WALL_COLOR_OPTIONS[1].hex, name: WALL_COLOR_OPTIONS[1].name, wasFallback: true };
}

export function resolveFloorTypeId(idOrName?: string): { id: string; name: string; wasFallback: boolean } {
  if (!idOrName) return { id: FLOOR_TYPE_OPTIONS[0].id, name: FLOOR_TYPE_OPTIONS[0].name, wasFallback: true };
  const q = idOrName.trim().toLowerCase();
  const match = FLOOR_TYPE_OPTIONS.find(
    (f) => f.id.toLowerCase() === q || f.name.toLowerCase().includes(q) || f.category.toLowerCase().includes(q)
  );
  if (match) return { id: match.id, name: match.name, wasFallback: false };
  return { id: FLOOR_TYPE_OPTIONS[0].id, name: FLOOR_TYPE_OPTIONS[0].name, wasFallback: true };
}

export function resolveHandleConfig(input?: {
  model?: string;
  finish?: string;
  lengthMm?: number;
}): { model: HandleModelId; finish: HandleFinish; lengthMm: number; orientation: 'auto' } {
  const modelQ = (input?.model || 'forza').toLowerCase();
  const found = HANDLE_CATALOG.find((h) => h.id === modelQ || h.name.toLowerCase().includes(modelQ)) || HANDLE_CATALOG[0];
  const finishQ = (input?.finish || '').toLowerCase() as HandleFinish;
  const finish = found.finishes.includes(finishQ) ? finishQ : found.finishes[0];
  const reqLen = Number(input?.lengthMm);
  const lengthMm = found.lengths.includes(reqLen) ? reqLen : found.lengths[Math.min(1, found.lengths.length - 1)] || found.lengths[0];
  return {
    model: found.id,
    finish,
    lengthMm,
    orientation: 'auto',
  };
}
