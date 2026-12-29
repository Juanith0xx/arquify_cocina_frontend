import {
  useKitchenStore,
  CabinetType,
  CoverPanelConfig,
  ArchitecturalElement,
  WallType,
  GolaSystem,
  getCabinetLabel,
} from '../store/kitchenStore';
import { isCabinetWithSplitDoors } from './kitchenManufacturing';
import { useStore } from '../store';
import {
  RoomConfig,
  RoomShapeType,
  RoomVertex,
  centerVertices,
  orthogonalizePolygon,
  getPresetRoomVertices,
  generateWallsFromRoom,
  calculatePolygonArea,
  getWallLabel,
} from './roomGeometry';
import {
  Box2D,
  checkOBBCollision,
  getWallInwardNormal,
  getWallBox2D,
  getPillarsBox2D,
  constrainInsideRoomAndWalls,
  isCandidateValid,
  findSmartWallPlacement,
  findCornerSnapForCabinet,
  findPerpendicularCabinetForCorner,
  isCornerBlindVariant,
  getCornerFillerDims,
  getPeninsulaConnectorFrame,
  detectPeninsulaWings,
  normalizeAngleRad,
} from './kitchenCollision';
import { calculateMepPositionOnWall } from './mepGeometry';
import { detectMepClashes } from './mepClashDetection';
import {
  AiModuleCatalogEntry,
  AiFloorPlanZone,
  getAiDetectedZones,
  setAiDetectedZones,
  getWallLabelForAiWall,
  cabinetSupportsShelves,
  findCatalogEntryForCabinet,
  getCabinetInteractiveElements,
  resolveApprovedTexture,
  resolveApprovedModuleTool,
  resolveApprovedCountertop,
  resolveApprovedAuxWoodCountertop,
  resolveApprovedRibbedCladding,
  resolveWallColorHex,
  resolveFloorTypeId,
  resolveHandleConfig,
} from './kitchenAiCatalog';
import { SinkModelId, CooktopModelId, BacksplashMode } from '../types/countertop';
import {
  AuxiliaryAlignMode,
  AuxiliaryAttachSide,
  AuxiliaryCountertopItem,
  AuxiliaryCountertopShape,
  AuxiliarySupportType,
  AuxiliaryWrapFace,
  AUX_MAX_CANTILEVER_WITHOUT_LEG_CM,
  AUX_MAX_PANEL_LENGTH_CM,
  AUX_MAX_PANEL_WIDTH_CM,
} from '../types/auxiliaryCountertop';
import {
  getAvailableRunsForAuxCountertop,
  inspectIslandFlushRequirementForAuxL,
} from './auxiliaryCountertopGeometry';
import { MepPoint, MepType, MepPresetType, MEP_TYPE_CONFIGS, MEP_PRESETS } from '../types/mep';
import { startKitchenBuildAnimation } from './kitchenBuildAnimation';
import { detectContinuousCabinetRuns } from './countertopNesting';

export interface AiFloorPlanOpening {
  type: 'door' | 'window' | 'pillar' | 'ventanal';
  wallLabel: string; // 'A', 'B', 'C', 'D'...
  offsetFromStartCm?: number; // distancia desde el inicio del muro en cm
  offsetFromCenterCm?: number; // desplazamiento desde el centro del muro en cm (0 = centrado)
  widthCm?: number;
  heightCm?: number;
  depthCm?: number;
  elevationCm?: number;
  hingeSide?: 'left' | 'right';
  name?: string;
}

export interface AiFloorPlanMep {
  wallLabel: string;
  offsetFromStartCm: number;
  preset?: MepPresetType;
  type?: MepType;
  elevationCm?: number;
  name?: string;
}

export interface AiInteriorWallSpec {
  label?: string; // 'T1', 'T2', 'T3'...
  start: { x: number; y: number };
  end: { x: number; y: number };
  thicknessCm?: number; // ej. 10 a 15 cm
  heightCm?: number;
}

export interface AiCourtyardSpec {
  name?: string;
  vertices: Array<{ x: number; y: number }>;
  addPerimeterWalls?: boolean;
  thicknessCm?: number;
}

export interface AiFloorPlanAction {
  shapeType: RoomShapeType;
  wallHeightCm?: number;
  wallThicknessCm?: number;
  widthCm?: number;
  depthCm?: number;
  vertices?: Array<{ x: number; y: number }>;
  openWallLabels?: string[]; // Segmentos del perímetro abiertos (sin muro físico, ej. terraza/patio abierto)
  courtyards?: AiCourtyardSpec[]; // Patios interiores 100% encerrados (huecos de piso)
  interiorWalls?: AiInteriorWallSpec[];
  zones?: AiFloorPlanZone[];
  orthogonalize?: boolean;
  openings?: AiFloorPlanOpening[];
  mepPoints?: AiFloorPlanMep[];
  clearExistingCabinets?: boolean;
}

export interface AiCoverPanelInput {
  enabled: boolean;
  extendToFloor?: boolean;
  texture?: string;
  depthCm?: number;
}

export interface AiAlignWallCabinetsSpec {
  cabinetIds?: string[];
  includeHood?: boolean;
  wallLabel?: string;
  verticalMode?: 'bottom' | 'top' | 'match_tall_top' | 'match_height_and_bottom' | 'match_height_and_top';
  targetElevationCm?: number;
  targetTopCm?: number;
  targetHeightCm?: number;
  referenceCabinetId?: string;
  horizontalMode?: 'pack_contiguous' | 'align_over_cabinet';
  targetBaseCabinetId?: string;
}

export interface AiDesignModuleItem {
  tool: string;
  widthCm?: number;
  heightCm?: number;
  depthCm?: number;
  elevationCm?: number;
  topElevationCm?: number;
  offsetFromStartCm?: number;
  hingeSide?: 'left' | 'right';
  hasSink?: boolean;
  hasCooktop?: boolean;
  shelvesCount?: number;
  shelvesCountLower?: number;
  shelvesCountUpper?: number;
  leftCoverPanel?: AiCoverPanelInput;
  rightCoverPanel?: AiCoverPanelInput;
  overFridgeFrontType?: '2_doors' | 'lift_up';
  peninsulaConnectorMode?: 'exterior_door' | 'exterior_open' | 'corner_blind';
  peninsulaBackSide?: 'left' | 'right';
  cornerWithWall?: string;
  blindSide?: 'left' | 'right';
  cornerFillerFrontCm?: number;
  cornerFillerReturnCm?: number;
}

export interface AiWallRunSpec {
  wallLabel: string;
  startOffsetCm?: number;
  wallStartOffsetCm?: number;
  packTowardEnd?: boolean;
  facingDirection?: 'north' | 'south' | 'east' | 'west' | '+x' | '-x' | '+z' | '-z';
  faceTowardZone?: string;
  wallSide?: 'positive' | 'negative';
  baseAndTallModules?: AiDesignModuleItem[];
  wallModules?: AiDesignModuleItem[];
}

export interface AiIslandSpec {
  enabled: boolean;
  orientation?: 'parallel_wall_a' | 'parallel_wall_b';
  rotationDeg?: number; // 0 | 90 | 180 | 270
  depthCm?: number;
  modules: AiDesignModuleItem[];
  overhangBackCm?: number;
  waterfallSides?: boolean;
}

export interface AiPeninsulaSpec {
  enabled: boolean;
  anchorWallLabel?: string;
  anchorSide?: 'left' | 'right' | 'auto';
  anchorCabinetId?: string;
  offsetFromStartCm?: number;
  connectorMode?: 'exterior_door' | 'exterior_open' | 'corner_blind';
  backSide?: 'left' | 'right' | 'auto';
  depthCm?: number;
  overhangBackCm?: number;
  waterfallFreeEnd?: boolean;
  modules: AiDesignModuleItem[];
}

export interface AiIslandBackSpec {
  enabled?: boolean;
  materialType?: 'decorative' | 'countertop';
  decorativeTexture?: string;
  heightMode?: 'to_floor' | 'with_socle';
  grainDirection?: 'vertical' | 'horizontal';
  sidesEnabled?: boolean;
  sideLeftEnabled?: boolean;
  sideRightEnabled?: boolean;
  sideDepthCm?: number;
  sideHeightMode?: 'to_floor' | 'with_socle';
}

export interface AiWallCladdingSpec {
  wallLabel: string;
  enabled?: boolean;
  texture?: string;
  coverageMode?: 'full' | 'partial';
  widthCm?: number;
  offsetCm?: number;
  align?: 'left' | 'center' | 'right';
}

export interface AiFinishesSpec {
  doorsTexture?: string;
  lowerDoorsTexture?: string;
  upperDoorsTexture?: string;
  islandDoorsTexture?: string;
  structureTexture?: string;
  countertopProduct?: string;
  countertopEnabled?: boolean;
  backsplashMode?: BacksplashMode;
  regruesoCm?: number;
  baseRegruesoCm?: number;
  islandRegruesoCm?: number;
  regruesoOnOverhangSides?: boolean;
  islandOverhangBackCm?: number;
  overhangBackCm?: number;
  islandOverhangBackDeltaCm?: number;
  islandWaterfallLeft?: boolean;
  islandWaterfallRight?: boolean;
  islandWaterfallSides?: boolean;
  baseWaterfallLeft?: boolean;
  baseWaterfallRight?: boolean;
  waterfallLeft?: boolean;
  waterfallRight?: boolean;
  islandBack?: AiIslandBackSpec;
  sinkModel?: SinkModelId;
  sinkCabinetId?: string | null;
  cooktopModel?: CooktopModelId;
  cooktopCabinetId?: string | null;
  golaSystem?: GolaSystem;
  handle?: {
    model?: string;
    finish?: string;
    lengthMm?: number;
  };
  showSocle?: boolean;
  socleFinish?: 'aluminum' | 'black';
  socleHeightCm?: number;
  wallColor?: string;
  wallCladdings?: AiWallCladdingSpec[];
  floorType?: string;
}

export interface AiAuxiliaryCountertopSpec {
  shape?: AuxiliaryCountertopShape;
  targetRunId?: string | null;
  targetType?: 'island' | 'base';
  attachSide?: AuxiliaryAttachSide;
  wrapFace?: AuxiliaryWrapFace;
  alignMode?: AuxiliaryAlignMode;
  offsetAlongFaceCm?: number;
  heightCm?: number;
  lengthCm?: number;
  widthCm?: number;
  wingDepthCm?: number;
  wingLengthCm?: number;
  supportType?: AuxiliarySupportType;
  supportSetbackCm?: number;
  materialTextureId?: string;
  showBrackets?: boolean;
  name?: string;
}

export interface AiAuxiliaryCountertopUpdateSpec extends AiAuxiliaryCountertopSpec {
  auxId: string;
}

export type AiDecorationPlacementTarget =
  | 'island_back'
  | 'island_front'
  | 'island_left'
  | 'island_right'
  | 'room_center'
  | 'wall';

export type AiAddModuleItem = AiDesignModuleItem & {
  wallLabel?: string;
  isIsland?: boolean;
  facingDirection?: 'north' | 'south' | 'east' | 'west' | '+x' | '-x' | '+z' | '-z';
  faceTowardZone?: string;
  wallSide?: 'positive' | 'negative';
  xCm?: number;
  zCm?: number;
  position?: [number, number, number];
  rotationDeg?: number;
  count?: number;
  spacingCm?: number;
  placementTarget?: AiDecorationPlacementTarget;
  targetCabinetId?: string;
  dockToPeninsula?: boolean;
};

export interface AiFullDesignAction {
  wallRuns: AiWallRunSpec[];
  island?: AiIslandSpec;
  peninsula?: AiPeninsulaSpec;
  finishes?: AiFinishesSpec;
  auxiliaryCountertops?: AiAuxiliaryCountertopSpec[];
  decorations?: AiAddModuleItem[];
  replaceExistingCabinets?: boolean;
  targetZone?: string;
  preserveOtherZones?: boolean;
}

export interface AiPatchDesignAction {
  finishes?: AiFinishesSpec;
  peninsula?: AiPeninsulaSpec;
  addModules?: AiAddModuleItem[];
  addInteriorWalls?: AiInteriorWallSpec[];
  removeInteriorWallLabels?: string[];
  removeWallLabels?: string[];
  removeCabinetIds?: string[];
  removeByVariant?: string[];
  moveIsland?: {
    deltaXCm?: number;
    deltaZCm?: number;
  };
  rotateIsland?: {
    angleDeg?: number; // 90 | -90 | 180 | 270
    targetRotationDeg?: number; // 0 | 90 | 180 | 270
    cabinetIds?: string[];
  };
  updateCabinets?: Array<{
    cabinetId: string;
    widthCm?: number;
    heightCm?: number;
    depthCm?: number;
    elevationCm?: number;
    topElevationCm?: number;
    deltaYCm?: number;
    hingeSide?: 'left' | 'right';
    doorTexture?: string;
    leftCoverPanel?: AiCoverPanelInput;
    rightCoverPanel?: AiCoverPanelInput;
    overFridgeFrontType?: '2_doors' | 'lift_up';
    shelvesCount?: number;
    shelvesCountLower?: number;
    shelvesCountUpper?: number;
    isOpen?: boolean;
    openElements?: Record<string, boolean>;
    deltaRotationDeg?: number;
    rotationDeg?: number;
    deltaXCm?: number;
    deltaZCm?: number;
    xCm?: number;
    zCm?: number;
    position?: [number, number, number];
    wallLabel?: string;
    offsetFromStartCm?: number;
    facingDirection?: 'north' | 'south' | 'east' | 'west' | '+x' | '-x' | '+z' | '-z';
    faceTowardZone?: string;
    wallSide?: 'positive' | 'negative';
    placementTarget?: AiDecorationPlacementTarget;
    targetCabinetId?: string;
    peninsulaConnectorMode?: 'exterior_door' | 'exterior_open' | 'corner_blind';
    peninsulaBackSide?: 'left' | 'right';
    blindSide?: 'left' | 'right';
    cornerWithWall?: string;
    snapToCorner?: boolean;
    cornerFillerFrontCm?: number;
    cornerFillerReturnCm?: number;
  }>;
  alignWallCabinets?: AiAlignWallCabinetsSpec | AiAlignWallCabinetsSpec[];
  setAllOpenState?: {
    target?: 'all' | 'doors' | 'drawers' | 'base' | 'wall' | 'tall' | 'island';
    cabinetIds?: string[];
    isOpen: boolean;
  };
  updateArchitecturalElements?: Array<{
    elementId: string;
    wallLabel?: string;
    widthCm?: number;
    heightCm?: number;
    depthCm?: number;
    elevationCm?: number;
    offsetFromStartCm?: number;
    offsetFromCenterCm?: number;
    deltaOffsetCm?: number;
    hingeSide?: 'left' | 'right';
    name?: string;
    isOpen?: boolean;
  }>;
  removeArchitecturalElementIds?: string[];
  addOpenings?: AiFloorPlanOpening[];
  addMepPoints?: AiFloorPlanMep[];
  addAuxiliaryCountertops?: AiAuxiliaryCountertopSpec[];
  updateAuxiliaryCountertops?: AiAuxiliaryCountertopUpdateSpec[];
  removeAuxiliaryCountertopIds?: string[];
  clearIsland?: boolean;
  clearPeninsula?: boolean;
}

export type AiBackofficeTab =
  | 'projects'
  | 'supplies'
  | 'textures'
  | 'analytics'
  | 'users'
  | 'manufacturing';

export type AiUiModalId =
  | 'room_planner'
  | 'countertop'
  | 'b2b_quote'
  | 'bim_export'
  | 'nano_banana'
  | 'studio_render'
  | 'save_project'
  | 'backoffice'
  | 'reset_confirm';

export type AiDownloadReportId =
  | 'commercial_pdf'
  | 'blueprints_a3_pdf'
  | 'bom_pdf'
  | 'excel_cad_cam'
  | 'labels_qr_pdf'
  | 'b2b_quote_pdf'
  | 'b2b_quote_excel'
  | 'dxf_cnc_zip'
  | 'bim_zip'
  | 'bim_ifc'
  | 'bim_obj'
  | 'bim_dxf_3d';

export type AiCameraPreset =
  | 'isometric_aerial'
  | 'aerial_top'
  | 'front'
  | 'back'
  | 'left'
  | 'right'
  | 'eye_level'
  | 'reset';

export interface AiCameraControlAction {
  type: 'control_camera';
  preset?: AiCameraPreset;
  deltaAzimuthDeg?: number;
  deltaElevationDeg?: number;
  azimuthDeg?: number;
  elevationDeg?: number;
  zoomFactor?: number;
  focusTarget?: 'room' | 'island';
  wallLabel?: string;
}

export type AiUiAction =
  | { type: 'set_view_mode'; mode: '2d' | '3d' }
  | AiCameraControlAction
  | { type: 'set_theme'; theme: 'light' | 'dark' | 'toggle' }
  | { type: 'open_blueprints' }
  | { type: 'close_blueprints' }
  | { type: 'open_modal'; modal: AiUiModalId; backofficeTab?: AiBackofficeTab }
  | { type: 'close_modal'; modal?: AiUiModalId | 'all' }
  | {
      type: 'set_right_tab';
      tab: 'module' | 'materials' | 'engineering' | 'mep' | 'decoration';
      accordion?: 'gola' | 'socle' | 'handles' | 'tapacantos' | 'assembly';
    }
  | {
      type: 'set_left_tab';
      tab: 'modules' | 'placed';
      category?: 'bases' | 'torres' | 'murales' | 'isla' | 'closets' | 'arch' | 'deco';
    }
  | { type: 'toggle_sidebar'; side: 'left' | 'right' | 'both'; collapsed: boolean }
  | { type: 'set_dimensions'; show: boolean; level?: 1 | 2 | 3 | 4 | 5 | 6 }
  | { type: 'download_report'; report: AiDownloadReportId }
  | { type: 'print_blueprints' }
  | { type: 'history_action'; action: 'undo' | 'redo' }
  | { type: 'navigate_home' };

export interface AiUiContext {
  viewMode: '2d' | '3d';
  theme: 'dark' | 'light';
  isBlueprintsOpen: boolean;
  canAccessIndustrialOutputs: boolean;
  leftTab: 'modules' | 'placed';
  rightTab: 'module' | 'materials' | 'engineering' | 'mep' | 'decoration';
  showDimensions: boolean;
  dimensionLevel: number;
  openModals: AiUiModalId[];
}

export interface AiAgentStructuredResponse {
  reply: string;
  stage: 'awaiting_plan_confirmation' | 'ready_to_design' | 'iterating';
  actionType: 'apply_floor_plan' | 'apply_full_design' | 'patch_design' | 'ui_action' | 'reply_only';
  catalogAdaptations?: string[];
  floorPlan?: AiFloorPlanAction;
  fullDesign?: AiFullDesignAction;
  patchDesign?: AiPatchDesignAction;
  uiActions?: AiUiAction[];
}

export interface AiExecutionReport {
  success: boolean;
  appliedSummary: string[];
  warnings: string[];
  adaptations: string[];
  mepClashesCount: number;
}

const VALID_SHAPES: RoomShapeType[] = [
  'rectangular',
  'l_shape',
  'u_shape',
  'five_corners',
  'linear',
  'freeform',
];

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function clampWallBottomElevation(bottomCm: number, heightCm: number, wallHeight: number): number {
  const maxBottom = Math.max(95, wallHeight - heightCm);
  const minBottom = Math.min(105, maxBottom);
  return Math.round(clamp(bottomCm, minBottom, maxBottom) * 10) / 10;
}

function buildCoverPanelFromInput(
  input: AiCoverPanelInput,
  existing: CoverPanelConfig | undefined,
  cab: Pick<CabinetType, 'type' | 'depth' | 'variant'>,
  adaptations: string[]
): CoverPanelConfig {
  if (!input.enabled) {
    return { enabled: false };
  }

  let color = existing?.color;
  let material = existing?.material;
  if (input.texture !== undefined) {
    const t = input.texture.trim().toLowerCase();
    if (!t || t === 'doors' || t === 'puertas' || t === 'same' || t === 'default') {
      color = undefined;
      material = undefined;
    } else {
      const resolved = resolveApprovedTexture(input.texture);
      color = resolved.texture.url;
      material = resolved.texture.material;
      if (resolved.wasFallback) {
        adaptations.push(`Acabado de tapa lateral "${input.texture}" adaptado a ${resolved.texture.name}`);
      }
    }
  }

  const nextPanel: CoverPanelConfig = {
    enabled: true,
    extendToFloor:
      input.extendToFloor !== undefined
        ? Boolean(input.extendToFloor)
        : existing?.extendToFloor ?? (cab.variant === 'wall_over_fridge'),
    color,
    material,
    thickness: existing?.thickness,
  };

  if (cab.type === 'island' && input.depthCm !== undefined && Number.isFinite(Number(input.depthCm))) {
    const st = useKitchenStore.getState();
    const islandCabs = st.cabinets.filter((c) => c.type === 'island');
    const maxIslandCabDepth = Math.max(
      cab.depth,
      ...islandCabs.map((c) => Number(c.depth) || 60)
    );
    const runOverrides = st.countertopConfig?.runOverrides;
    const runBackOverride = runOverrides
      ? Object.keys(runOverrides)
          .filter((runId) => runId.startsWith('ISL-'))
          .map((runId) => runOverrides[runId]?.overhangBackCm)
          .find((val): val is number => val !== undefined)
      : undefined;
    const effectiveRearOverhang =
      runBackOverride ??
      st.countertopConfig?.islandOverhangBackCm ??
      st.countertopConfig?.islandOverhangCm ??
      30;
    const maxAllowedCoverDepth = Math.min(
      180,
      Math.max(cab.depth + 45, maxIslandCabDepth + effectiveRearOverhang)
    );
    nextPanel.depth = Math.round(clamp(Number(input.depthCm), cab.depth, maxAllowedCoverDepth) * 10) / 10;
  } else if (existing?.depth !== undefined) {
    nextPanel.depth = existing.depth;
  }

  return nextPanel;
}

function findWallForCabinetByNormal(
  cab: CabinetType,
  walls: WallType[],
  roomPoly: [number, number][]
): { wall: WallType; index: number; uX: number; uZ: number; nX: number; nZ: number; wLen: number; s: number } | null {
  if (!walls || walls.length === 0) return null;
  const [fX, fZ] = getThreeFrontVector(cab.rotation || 0);
  let best: {
    wall: WallType;
    index: number;
    uX: number;
    uZ: number;
    nX: number;
    nZ: number;
    wLen: number;
    s: number;
    score: number;
  } | null = null;

  for (let i = 0; i < walls.length; i++) {
    const w = walls[i];
    const [x1, z1] = w.start;
    const [x2, z2] = w.end;
    const wLen = Math.hypot(x2 - x1, z2 - z1);
    if (wLen < 1) continue;
    const uX = (x2 - x1) / wLen;
    const uZ = (z2 - z1) / wLen;
    const [nX, nZ] = getWallInwardNormal(x1, z1, x2, z2, roomPoly);

    const s = (cab.position[0] - x1) * uX + (cab.position[2] - z1) * uZ;
    const sClamped = clamp(s, 0, wLen);
    const projX = x1 + sClamped * uX;
    const projZ = z1 + sClamped * uZ;
    const dist = Math.hypot(cab.position[0] - projX, cab.position[2] - projZ);
    const dot = nX * fX + nZ * fZ;
    const score = dist + (dot > 0.5 ? 0 : 120);

    if (!best || score < best.score) {
      best = { wall: w, index: i, uX, uZ, nX, nZ, wLen, s, score };
    }
  }

  return best && best.score < 140 ? best : null;
}

function executeAlignWallCabinets(
  spec: AiAlignWallCabinetsSpec,
  appliedSummary: string[],
  warnings: string[]
) {
  const st = useKitchenStore.getState();
  const walls = st.walls && st.walls.length > 0 ? st.walls : generateWallsFromRoom(st.roomConfig);
  const roomPoly: [number, number][] = (st.roomConfig?.vertices || []).map((v) => [v.x, v.y]);
  const wallHeight = st.roomConfig.wallHeight || 250;

  const isWallCandidate = (c: CabinetType) =>
    c.type === 'wall' || (spec.includeHood !== false && c.variant === 'deco_hood');

  let targets = st.cabinets.filter(isWallCandidate);
  if (Array.isArray(spec.cabinetIds) && spec.cabinetIds.length > 0) {
    const idSet = new Set(spec.cabinetIds);
    targets = targets.filter((c) => idSet.has(c.id));
  }

  if (spec.wallLabel && walls.length > 0) {
    const foundWall = findWallByLabel(walls, spec.wallLabel);
    if (foundWall) {
      targets = targets.filter((c) => {
        const wInfo = findWallForCabinetByNormal(c, walls, roomPoly);
        return wInfo?.wall.id === foundWall.wall.id;
      });
    }
  }

  if (targets.length === 0) {
    warnings.push('No se encontraron muebles aéreos para alinear con el criterio indicado.');
    return;
  }

  // 1. Alineación vertical (cota inferior, cota superior, al ras de torres y/o alto uniforme)
  if (spec.verticalMode) {
    const refCab = spec.referenceCabinetId
      ? st.cabinets.find((c) => c.id === spec.referenceCabinetId)
      : undefined;

    let uniformHeight: number | undefined =
      spec.targetHeightCm !== undefined && Number.isFinite(Number(spec.targetHeightCm))
        ? Number(spec.targetHeightCm)
        : undefined;

    let refBottom: number | undefined =
      spec.targetElevationCm !== undefined && Number.isFinite(Number(spec.targetElevationCm))
        ? Number(spec.targetElevationCm)
        : undefined;

    let refTop: number | undefined =
      spec.targetTopCm !== undefined && Number.isFinite(Number(spec.targetTopCm))
        ? Number(spec.targetTopCm)
        : undefined;

    if (spec.verticalMode === 'match_tall_top') {
      if (refTop === undefined) {
        if (refCab) {
          refTop = refCab.position[1] + refCab.height / 2;
        } else {
          const tallCabs = st.cabinets.filter((c) => c.type === 'tall');
          if (tallCabs.length > 0) {
            refTop = Math.max(...tallCabs.map((c) => c.position[1] + c.height / 2));
          } else {
            const fridge = st.cabinets.find((c) => c.variant === 'deco_fridge');
            refTop = fridge ? fridge.position[1] + fridge.height / 2 : 215;
          }
        }
      }
    } else if (spec.verticalMode === 'top' || spec.verticalMode === 'match_height_and_top') {
      if (refTop === undefined) {
        refTop = refCab
          ? refCab.position[1] + refCab.height / 2
          : Math.max(...targets.map((c) => c.position[1] + c.height / 2));
      }
    } else if (spec.verticalMode === 'bottom' || spec.verticalMode === 'match_height_and_bottom') {
      if (refBottom === undefined) {
        refBottom = refCab
          ? refCab.position[1] - refCab.height / 2
          : targets[0].position[1] - targets[0].height / 2;
      }
    }

    if (
      (spec.verticalMode === 'match_height_and_bottom' ||
        spec.verticalMode === 'match_height_and_top') &&
      uniformHeight === undefined
    ) {
      uniformHeight = refCab ? refCab.height : Math.max(...targets.map((c) => c.height));
    }

    let alignedCount = 0;
    for (const target of targets) {
      const fresh = useKitchenStore.getState().cabinets.find((c) => c.id === target.id);
      if (!fresh) continue;
      const catEntry = findCatalogEntryForCabinet(fresh);
      const changes: Partial<CabinetType> = {};

      let effHeight = fresh.height;
      if (uniformHeight !== undefined && !catEntry?.fixedDimensions) {
        effHeight = clamp(
          uniformHeight,
          catEntry?.minHeight ?? 30,
          Math.min(catEntry?.maxHeight ?? 120, Math.max(30, wallHeight - 105))
        );
        changes.height = effHeight;
      }

      let nextBottom = fresh.position[1] - fresh.height / 2;
      if (
        spec.verticalMode === 'top' ||
        spec.verticalMode === 'match_tall_top' ||
        spec.verticalMode === 'match_height_and_top'
      ) {
        if (refTop !== undefined) {
          nextBottom = refTop - effHeight;
        }
      } else if (
        spec.verticalMode === 'bottom' ||
        spec.verticalMode === 'match_height_and_bottom'
      ) {
        if (refBottom !== undefined) {
          nextBottom = refBottom;
        }
      }

      const clampedBottom = clampWallBottomElevation(nextBottom, effHeight, wallHeight);
      const nextY = Math.round((clampedBottom + effHeight / 2) * 10) / 10;
      changes.position = [fresh.position[0], nextY, fresh.position[2]];

      useKitchenStore.getState().updateCabinet(fresh.id, changes);
      alignedCount += 1;
    }

    if (alignedCount > 0) {
      const desc =
        spec.verticalMode === 'match_tall_top'
          ? `Alineados ${alignedCount} mueble(s) aéreo(s) por borde superior (${Math.round(refTop ?? 215)} cm)`
          : spec.verticalMode === 'top' || spec.verticalMode === 'match_height_and_top'
          ? `Alineados ${alignedCount} mueble(s) aéreo(s) por borde superior (${Math.round(refTop ?? 210)} cm)`
          : `Alineados ${alignedCount} mueble(s) aéreo(s) por borde inferior (${Math.round(refBottom ?? 140)} cm)`;
      appliedSummary.push(desc);
    }
  }

  // 2. Alineación horizontal en muro (centrar sobre un módulo base o compactar corrida sin huecos)
  if (spec.horizontalMode === 'align_over_cabinet' && spec.targetBaseCabinetId) {
    const freshState = useKitchenStore.getState();
    const baseCab = freshState.cabinets.find((c) => c.id === spec.targetBaseCabinetId);
    if (!baseCab) {
      warnings.push('No se encontró el módulo base de referencia para alinear horizontalmente.');
    } else {
      const baseWall = findWallForCabinetByNormal(baseCab, walls, roomPoly);
      if (baseWall) {
        const wallThick = baseWall.wall.thickness || freshState.roomConfig.wallThickness || 20;
        const totalTargetWidth = targets.reduce((sum, t) => sum + t.width, 0);
        let cursor = baseWall.s - totalTargetWidth / 2;
        const proposedPos = new Map<string, [number, number, number]>();

        for (const t of targets) {
          const fresh = freshState.cabinets.find((c) => c.id === t.id);
          if (!fresh) continue;
          const centerS = clamp(
            cursor + fresh.width / 2,
            wallThick / 2 + fresh.width / 2,
            baseWall.wLen - wallThick / 2 - fresh.width / 2
          );
          const flushDist = wallThick / 2 + fresh.depth / 2;
          const nx = Math.round((baseWall.wall.start[0] + centerS * baseWall.uX + flushDist * baseWall.nX) * 10) / 10;
          const nz = Math.round((baseWall.wall.start[1] + centerS * baseWall.uZ + flushDist * baseWall.nZ) * 10) / 10;
          proposedPos.set(fresh.id, [nx, fresh.position[1], nz]);
          cursor += fresh.width;
        }

        const proposedCabinets = freshState.cabinets.map((c) => {
          const p = proposedPos.get(c.id);
          return p ? { ...c, position: p } : c;
        });

        let moved = 0;
        for (const [id, pos] of proposedPos.entries()) {
          const movedCab = proposedCabinets.find((c) => c.id === id);
          if (!movedCab) continue;
          const others = proposedCabinets.filter((c) => c.id !== id);
          if (isCandidateValid(movedCab as any, others, walls, id, roomPoly, freshState.architecturalElements)) {
            useKitchenStore.getState().updateCabinet(id, { position: pos });
            moved += 1;
          } else {
            warnings.push(`No se pudo alinear ${getCabinetLabel(movedCab, 0)} sobre ${getCabinetLabel(baseCab, 0)} por colisión con otro módulo o abertura.`);
          }
        }
        if (moved > 0) {
          appliedSummary.push(`Alineado(s) ${moved} mueble(s) aéreo(s) sobre ${getCabinetLabel(baseCab, 0)}`);
        }
      }
    }
  } else if (spec.horizontalMode === 'pack_contiguous') {
    const freshState = useKitchenStore.getState();
    const groupsByWall = new Map<string, Array<{ cab: CabinetType; info: NonNullable<ReturnType<typeof findWallForCabinetByNormal>> }>>();

    for (const t of targets) {
      const fresh = freshState.cabinets.find((c) => c.id === t.id);
      if (!fresh) continue;
      const info = findWallForCabinetByNormal(fresh, walls, roomPoly);
      if (!info) continue;
      const arr = groupsByWall.get(info.wall.id) || [];
      arr.push({ cab: fresh, info });
      groupsByWall.set(info.wall.id, arr);
    }

    let packedCount = 0;
    for (const items of groupsByWall.values()) {
      if (items.length < 2) continue;
      items.sort((a, b) => a.info.s - b.info.s);
      const wall = items[0].info.wall;
      const wallThick = wall.thickness || freshState.roomConfig.wallThickness || 20;
      const { uX, uZ, nX, nZ, wLen } = items[0].info;
      const blocked = buildWallOpeningsIntervals(wall, freshState.architecturalElements, 'upper');

      let prevEndS = items[0].info.s + items[0].cab.width / 2;
      for (let i = 1; i < items.length; i++) {
        const curr = items[i];
        const currStartS = curr.info.s - curr.cab.width / 2;
        // Si hay una ventana/pilar/puerta entre ambos módulos, no cruzar el obstáculo
        const hasObstacleBetween = blocked.some((b) => b.end > prevEndS && b.start < currStartS);
        if (hasObstacleBetween) {
          prevEndS = curr.info.s + curr.cab.width / 2;
          continue;
        }

        const desiredCenterS = prevEndS + curr.cab.width / 2;
        if (desiredCenterS + curr.cab.width / 2 > wLen - wallThick / 2 + 0.5) {
          prevEndS = curr.info.s + curr.cab.width / 2;
          continue;
        }

        if (Math.abs(desiredCenterS - curr.info.s) > 0.3) {
          const flushDist = wallThick / 2 + curr.cab.depth / 2;
          const nx = Math.round((wall.start[0] + desiredCenterS * uX + flushDist * nX) * 10) / 10;
          const nz = Math.round((wall.start[1] + desiredCenterS * uZ + flushDist * nZ) * 10) / 10;
          const nextPos: [number, number, number] = [nx, curr.cab.position[1], nz];

          const latestCabs = useKitchenStore.getState().cabinets;
          const others = latestCabs.filter((c) => c.id !== curr.cab.id);
          if (
            isCandidateValid(
              { ...curr.cab, position: nextPos } as any,
              others,
              walls,
              curr.cab.id,
              roomPoly,
              freshState.architecturalElements
            )
          ) {
            useKitchenStore.getState().updateCabinet(curr.cab.id, { position: nextPos });
            packedCount += 1;
            prevEndS = desiredCenterS + curr.cab.width / 2;
          } else {
            prevEndS = curr.info.s + curr.cab.width / 2;
          }
        } else {
          prevEndS = curr.info.s + curr.cab.width / 2;
        }
      }
    }

    if (packedCount > 0) {
      appliedSummary.push(`Alineados y juntados ${packedCount} mueble(s) aéreo(s) en corrida continua`);
    }
  }
}

/**
 * Convención exacta de rotación Y de Three.js usada por Cabinet.tsx y KitchenCountertop3D.tsx:
 *   Eje local +X (ancho / derecha): [ cos(rot), -sin(rot) ]
 *   Eje local +Z (frente puertas):  [ sin(rot),  cos(rot) ]
 */
function getThreeRightVector(rot: number): [number, number] {
  return [Math.cos(rot), -Math.sin(rot)];
}

function getThreeFrontVector(rot: number): [number, number] {
  return [Math.sin(rot), Math.cos(rot)];
}

function normalizeQuarterTurnDegrees(rawDeg: number): 0 | 90 | 180 | 270 | null {
  if (!Number.isFinite(rawDeg)) return null;
  const snapped = Math.round(rawDeg / 90) * 90;
  if (Math.abs(rawDeg - snapped) > 1.5) return null;
  const mod = ((snapped % 360) + 360) % 360;
  if (mod === 0 || mod === 90 || mod === 180 || mod === 270) return mod;
  return null;
}

function normalizeRotationRad(rad: number): number {
  const twoPi = Math.PI * 2;
  let norm = ((rad % twoPi) + twoPi) % twoPi;
  const quarterStep = Math.round(norm / (Math.PI / 2)) * (Math.PI / 2);
  if (Math.abs(norm - quarterStep) < 1e-4) {
    norm = quarterStep % twoPi;
  }
  return norm;
}

function rotatePointXZThree(
  x: number,
  z: number,
  pivotX: number,
  pivotZ: number,
  deltaRad: number
): [number, number] {
  const dx = x - pivotX;
  const dz = z - pivotZ;
  const c = Math.cos(deltaRad);
  const s = Math.sin(deltaRad);
  return [
    Math.round((pivotX + dx * c + dz * s) * 10) / 10,
    Math.round((pivotZ - dx * s + dz * c) * 10) / 10,
  ];
}

function getThreeCabinetBox2D(cab: {
  position: [number, number, number];
  width: number;
  depth: number;
  height: number;
  rotation?: number;
}): Box2D {
  const rot = Number(cab.rotation) || 0;
  const [rX, rZ] = getThreeRightVector(rot);
  const [fX, fZ] = getThreeFrontVector(rot);
  const cx = Number(cab.position[0]) || 0;
  const cy = Number(cab.position[1]) || cab.height / 2;
  const cz = Number(cab.position[2]) || 0;
  const hw = cab.width / 2;
  const hd = cab.depth / 2;

  const corners: [number, number][] = [
    [cx - hw * rX - hd * fX, cz - hw * rZ - hd * fZ],
    [cx + hw * rX - hd * fX, cz + hw * rZ - hd * fZ],
    [cx + hw * rX + hd * fX, cz + hw * rZ + hd * fZ],
    [cx - hw * rX + hd * fX, cz - hw * rZ + hd * fZ],
  ];

  return {
    corners,
    center: [cx, cz],
    axes: [
      [rX, rZ],
      [fX, fZ],
    ],
    width: cab.width,
    depth: cab.depth,
    rotation: rot,
    yMin: cy - cab.height / 2,
    yMax: cy + cab.height / 2,
  };
}

function isDecorationCabinet(cab: { type?: string; variant?: string }): boolean {
  return cab.type === 'decoration' || Boolean(cab.variant?.toLowerCase().startsWith('deco_'));
}

function isFreeFloorDecoration(cab: { type?: string; variant?: string }): boolean {
  const v = (cab.variant || '').toLowerCase();
  return v === 'deco_barstool' || v === 'deco_plant';
}

function hasFrontOpeningMechanism(cab: { type?: string; variant?: string }): boolean {
  const v = (cab.variant || '').toLowerCase();
  if (
    v === 'open' ||
    v === 'wall_open' ||
    v === 'tall_open' ||
    v === 'deco_plant' ||
    v === 'deco_barstool' ||
    v === 'deco_hood' ||
    v.includes('wine_rack')
  ) {
    return false;
  }
  return true;
}

/**
 * Proyecta la zona de abatimiento / extracción frontal frente a puertas y cajones.
 * Recorta 4cm por cada flanco para no marcar falsos positivos con muebles coplanares contiguos.
 */
function getFrontClearanceBox2D(cab: {
  position: [number, number, number];
  width: number;
  depth: number;
  height: number;
  rotation?: number;
  type?: string;
  variant?: string;
  blindWidth?: number;
  cornerFillerFront?: number;
}): Box2D | null {
  if (!hasFrontOpeningMechanism(cab)) return null;

  const rot = Number(cab.rotation) || 0;
  const [rX, rZ] = getThreeRightVector(rot);
  const [fX, fZ] = getThreeFrontVector(rot);
  const v = (cab.variant || '').toLowerCase();

  // Profundidad real de apertura ergonómica
  const swingDepth =
    cab.type === 'wall'
      ? 38
      : v === 'deco_fridge'
      ? 72
      : v === 'deco_dishwasher'
      ? 62
      : 52;

  let clearWidth = Math.max(12, cab.width - 8);
  let clearDepth = swingDepth;
  let localCenterX = 0;
  let offsetFront = cab.depth / 2 + swingDepth / 2 + 1.5;

  // Para esquineros ciegos (base y aéreo), proyectar la zona de apertura EXCLUSIVAMENTE frente al vano real de puerta
  // (nunca sobre la zona ciega oculta que apoya contra el muro y corrida perpendicular).
  if (isCornerBlindVariant(v)) {
    const isRight = !v.endsWith('_left');
    const effBlindW =
      typeof cab.blindWidth === 'number' && cab.blindWidth > 0
        ? cab.blindWidth
        : cab.type === 'wall'
        ? cab.depth
        : 60;
    const fillerF =
      typeof cab.cornerFillerFront === 'number' && cab.cornerFillerFront >= 2
        ? cab.cornerFillerFront
        : 5;
    const doorOpeningW = Math.max(18, cab.width - effBlindW - fillerF);
    clearWidth = Math.max(12, doorOpeningW - 6);
    localCenterX = isRight
      ? -cab.width / 2 + doorOpeningW / 2
      : cab.width / 2 - doorOpeningW / 2;
  } else if (v === 'corner_l' || v === 'base_corner_l') {
    // En corner_l (90x90) los respaldos cerrados son -Z y -X; el acceso bi-fold ocurre en el cuadrante abierto (+X, +Z)
    clearWidth = Math.max(20, Math.min(36, cab.width - 54));
    clearDepth = 36;
    localCenterX = cab.width / 4;
    offsetFront = cab.depth / 2 + clearDepth / 2 + 1.5;
  }

  const cx = cab.position[0] + localCenterX * rX + offsetFront * fX;
  const cz = cab.position[2] + localCenterX * rZ + offsetFront * fZ;
  const hw = clearWidth / 2;
  const hd = clearDepth / 2;

  const corners: [number, number][] = [
    [cx - hw * rX - hd * fX, cz - hw * rZ - hd * fZ],
    [cx + hw * rX - hd * fX, cz + hw * rZ - hd * fZ],
    [cx + hw * rX + hd * fX, cz + hw * rZ + hd * fZ],
    [cx - hw * rX + hd * fX, cz - hw * rZ + hd * fZ],
  ];

  const cy = cab.position[1];
  return {
    corners,
    center: [cx, cz],
    axes: [
      [rX, rZ],
      [fX, fZ],
    ],
    width: clearWidth,
    depth: clearDepth,
    rotation: rot,
    yMin: cy - cab.height / 2 + 6,
    yMax: cy + cab.height / 2 - 6,
  };
}

function isCornerModuleVariant(variant?: string): boolean {
  const v = (variant || '').toLowerCase();
  return (
    v === 'corner_l' ||
    v === 'base_corner_l' ||
    v.startsWith('corner_blind') ||
    v.startsWith('wall_corner_blind')
  );
}

function isFullHeightBlocker(cab: { type?: string; variant?: string; height?: number }): boolean {
  return cab.type === 'tall' || cab.variant === 'deco_fridge' || (cab.height || 0) >= 150;
}

/**
 * Valida que el candidato NO colisione con otros muebles, NI quede con su puerta/cajón bloqueado,
 * NI bloquee la apertura frontal de ningún mueble ya instalado (ej. Base 1 Puerta atrapado frente a Despensa).
 */
function hasClearFrontAccessAndNoClash(
  candidate: {
    position: [number, number, number];
    width: number;
    depth: number;
    height: number;
    rotation: number;
    type: string;
    variant?: string;
    blindWidth?: number;
    cornerFillerFront?: number;
  },
  placedCabinets: CabinetType[],
  walls: WallType[],
  archElements: ArchitecturalElement[],
  roomPoly: [number, number][]
): boolean {
  const candBody = getThreeCabinetBox2D(candidate);
  const candFront = getFrontClearanceBox2D(candidate);
  const candIsCorner = isCornerModuleVariant(candidate.variant);

  // 1. Chequear contra todos los muebles ya colocados
  for (const existing of placedCabinets) {
    const exBody = getThreeCabinetBox2D(existing);

    // 1a. Colisión cuerpo-cuerpo exacta en coordenadas Three.js
    if (checkOBBCollision(candBody, exBody, 0.8).colliding) {
      return false;
    }

    // 1b. El frente de apertura del nuevo mueble no puede ser obstruido por un mueble existente
    if (candFront && !candIsCorner) {
      if (checkOBBCollision(candFront, exBody, 1.5).colliding) {
        return false;
      }
    }

    // 1c. El cuerpo del nuevo mueble no puede obstruir la apertura frontal de un mueble existente
    // (Excepto objetos decorativos móviles de piso libre como pisos barra o plantas, que el usuario puede ubicar libremente)
    const exIsCorner = isCornerModuleVariant(existing.variant);
    if (!exIsCorner && !isFreeFloorDecoration(candidate)) {
      const exFront = getFrontClearanceBox2D(existing);
      if (exFront && checkOBBCollision(candBody, exFront, 1.5).colliding) {
        return false;
      }
    }
  }

  // 2. El frente de apertura no debe chocar contra muros perimetrales/interiores ni pilares
  if (candFront) {
    for (const w of walls) {
      const wallBox = getWallBox2D(w);
      if (checkOBBCollision(candFront, wallBox, 2.0).colliding) {
        return false;
      }
    }
    const pillarBoxes = getPillarsBox2D(archElements, walls, roomPoly);
    for (const pb of pillarBoxes) {
      if (checkOBBCollision(candFront, pb, 2.0).colliding) {
        return false;
      }
    }
  }

  return true;
}

/**
 * Aplica los límites normativos exactos del catálogo y reporta si el agente pidió una medida fija inválida
 * (por ejemplo, intentar cambiar el ancho de New Flow 60 de 60cm a 80cm).
 */
function enforceCatalogDimensions(
  entry: AiModuleCatalogEntry,
  requestedWidth: number | undefined,
  requestedHeight: number | undefined,
  requestedDepth: number | undefined,
  wallHeight: number,
  adaptations: string[]
): { width: number; height: number; depth: number } {
  if (entry.fixedDimensions) {
    if (
      requestedWidth !== undefined &&
      Math.abs(Number(requestedWidth) - entry.defaultWidth) > 1
    ) {
      adaptations.push(
        `${entry.name} tiene medidas fijas de electrodoméstico (${entry.defaultWidth}×${entry.defaultHeight}×${entry.defaultDepth} cm); no se modificó su ancho.`
      );
    }
    return {
      width: entry.defaultWidth,
      height: entry.defaultHeight,
      depth: entry.defaultDepth,
    };
  }

  let width = entry.fixedWidth
    ? entry.defaultWidth
    : clamp(Number(requestedWidth) || entry.defaultWidth, entry.minWidth, entry.maxWidth);

  if (
    entry.fixedWidth &&
    requestedWidth !== undefined &&
    Math.abs(Number(requestedWidth) - entry.defaultWidth) > 0.5
  ) {
    adaptations.push(
      `${entry.name} mantiene su ancho normativo fijo de ${entry.defaultWidth} cm (no modificable por electrodoméstico/geometría).`
    );
  }

  const maxAllowedH = Math.min(entry.maxHeight, Math.max(entry.minHeight, wallHeight - 5));
  const height = clamp(Number(requestedHeight) || entry.defaultHeight, entry.minHeight, maxAllowedH);
  const depth = clamp(Number(requestedDepth) || entry.defaultDepth, entry.minDepth, entry.maxDepth);

  return { width, height, depth };
}

function isInteriorWallObj(wall: WallType): boolean {
  return Boolean(
    wall.isInterior || (wall.id && !wall.id.startsWith('wall_v_') && !/^wall_\d+_/.test(wall.id))
  );
}

function getEffectiveWallLabel(walls: WallType[], wallIndex: number): string {
  let perimIdx = 0;
  let intIdx = 0;
  for (let i = 0; i < walls.length; i++) {
    const isInt = isInteriorWallObj(walls[i]);
    if (i === wallIndex) {
      return getWallLabelForAiWall(walls[i], perimIdx, intIdx);
    }
    if (isInt) intIdx++;
    else perimIdx++;
  }
  return getWallLabel(wallIndex);
}

function findWallByLabel(
  walls: WallType[],
  wallLabel?: string,
  strict = false
): { wall: WallType; index: number } | null {
  if (!walls || walls.length === 0) return null;
  if (!wallLabel) return strict ? null : { wall: walls[0], index: 0 };

  const clean = wallLabel
    .trim()
    .toUpperCase()
    .replace(/^MURO\s*/i, '')
    .replace(/^PARED\s*/i, '')
    .replace(/^WALL\s*/i, '')
    .replace(/^TABIQUE\s*/i, 'T')
    .replace(/^INTERIOR\s*/i, 'T')
    .replace(/^TT(\d+)$/, 'T$1');

  // 1. Coincidencia exacta por ID de muro
  for (let i = 0; i < walls.length; i++) {
    if (walls[i].id && walls[i].id.toUpperCase() === clean) {
      return { wall: walls[i], index: i };
    }
  }

  // 2. Coincidencia por etiqueta normalizada (A..Z para perimetrales, T1..Tn para tabiques interiores)
  let perimIdx = 0;
  let intIdx = 0;
  for (let i = 0; i < walls.length; i++) {
    const isInt = isInteriorWallObj(walls[i]);
    const label = getWallLabelForAiWall(walls[i], perimIdx, intIdx).toUpperCase();
    if (label === clean) {
      return { wall: walls[i], index: i };
    }
    if (isInt) intIdx++;
    else perimIdx++;
  }

  if (strict) return null;

  // 3. Fallback por índice secuencial original o número
  for (let i = 0; i < walls.length; i++) {
    if (getWallLabel(i).toUpperCase() === clean) {
      return { wall: walls[i], index: i };
    }
  }
  const numMatch = clean.match(/^\d+$/);
  if (numMatch) {
    const idx = Math.max(0, Math.min(walls.length - 1, parseInt(numMatch[0], 10) - 1));
    return { wall: walls[idx], index: idx };
  }
  return { wall: walls[0], index: 0 };
}

function findZoneByName(zones: AiFloorPlanZone[], name?: string): AiFloorPlanZone | undefined {
  if (!name || !zones.length) return undefined;
  const q = name.trim().toLowerCase();
  const exact = zones.find((z) => z.name.trim().toLowerCase() === q);
  if (exact) return exact;
  return zones.find(
    (z) => z.name.trim().toLowerCase().includes(q) || q.includes(z.name.trim().toLowerCase())
  );
}

function isPointInsideZone(x: number, z: number, zone: AiFloorPlanZone, margin = 12): boolean {
  if (zone.bounds) {
    return (
      x >= zone.bounds.minX - margin &&
      x <= zone.bounds.maxX + margin &&
      z >= zone.bounds.minY - margin &&
      z <= zone.bounds.maxY + margin
    );
  }
  return false;
}

function resolveWallPlacementNormal(
  wall: WallType,
  roomPoly: [number, number][],
  hint: {
    facingDirection?: 'north' | 'south' | 'east' | 'west' | '+x' | '-x' | '+z' | '-z';
    faceTowardZone?: string;
    wallSide?: 'positive' | 'negative';
  },
  zones: AiFloorPlanZone[],
  fallbackTargetZone?: string
): [number, number] {
  const [x1, z1] = wall.start;
  const [x2, z2] = wall.end;
  const [baseNX, baseNZ] = getWallInwardNormal(x1, z1, x2, z2, roomPoly);

  if (!isInteriorWallObj(wall)) {
    return [baseNX, baseNZ];
  }

  // 1. Dirección cardinal explícita
  if (hint.facingDirection) {
    const dir = hint.facingDirection.toLowerCase();
    let targetVec: [number, number] | null = null;
    if (dir === 'north' || dir === '-z') targetVec = [0, -1];
    else if (dir === 'south' || dir === '+z') targetVec = [0, 1];
    else if (dir === 'east' || dir === '+x') targetVec = [1, 0];
    else if (dir === 'west' || dir === '-x') targetVec = [-1, 0];
    if (targetVec) {
      const dot = baseNX * targetVec[0] + baseNZ * targetVec[1];
      return dot >= 0 ? [baseNX, baseNZ] : [-baseNX, -baseNZ];
    }
  }

  // 2. Orientar hacia el centro de la zona objetivo (ej. "Dormitorio Principal" o "Cocina")
  const zoneName = hint.faceTowardZone || fallbackTargetZone;
  const targetZone = findZoneByName(zones, zoneName);
  if (targetZone?.center) {
    const midX = (x1 + x2) / 2;
    const midZ = (z1 + z2) / 2;
    const toZoneX = targetZone.center.x - midX;
    const toZoneZ = targetZone.center.y - midZ;
    const dot = baseNX * toZoneX + baseNZ * toZoneZ;
    if (Math.abs(dot) > 1e-3) {
      return dot >= 0 ? [baseNX, baseNZ] : [-baseNX, -baseNZ];
    }
  }

  // 3. Lado explícito positive/negative
  if (hint.wallSide === 'negative') {
    return [-baseNX, -baseNZ];
  }

  return [baseNX, baseNZ];
}

function buildWallOpeningsIntervals(
  wall: WallType,
  elements: ArchitecturalElement[],
  tier: 'lower' | 'upper' | 'full'
): Array<{ start: number; end: number; reason: string }> {
  const wLen = Math.hypot(wall.end[0] - wall.start[0], wall.end[1] - wall.start[1]);
  const intervals: Array<{ start: number; end: number; reason: string }> = [];

  for (const el of elements) {
    if (el.wallId !== wall.id) continue;
    const centerS = (el.offset || 0) + wLen / 2;
    const halfW = (el.width || 60) / 2;
    const margin = el.type === 'door' ? 10 : 5;

    if (el.type === 'door') {
      intervals.push({ start: centerS - halfW - margin, end: centerS + halfW + margin, reason: 'puerta' });
    } else if (el.type === 'pillar') {
      intervals.push({ start: centerS - halfW - 4, end: centerS + halfW + 4, reason: 'pilar' });
    } else if (el.type === 'window') {
      const elev = el.elevation ?? 100;
      if (tier === 'upper' || tier === 'full') {
        intervals.push({ start: centerS - halfW - margin, end: centerS + halfW + margin, reason: 'ventana' });
      } else if (tier === 'lower' && elev < 88) {
        intervals.push({ start: centerS - halfW - margin, end: centerS + halfW + margin, reason: 'ventana baja' });
      }
    }
  }

  return intervals.sort((a, b) => a.start - b.start);
}

/**
 * Calcula los tramos de esquina en `wall` que YA están ocupados por muebles colocados en muros
 * perpendiculares (por ejemplo una Despensa, Refrigerador o corrida base/aérea a 90°),
 * evitando que se coloquen puertas o cajones atrapados contra el costado de una torre o esquina.
 */
function buildPerpendicularCornerIntervals(
  wall: WallType,
  placedCabinets: CabinetType[],
  roomPoly: [number, number][],
  candidateTier: 'lower' | 'upper' | 'full',
  candidateIsCorner: boolean,
  normalOverride?: [number, number]
): Array<{ start: number; end: number; reason: string }> {
  const [x1, z1] = wall.start;
  const [x2, z2] = wall.end;
  const wLen = Math.hypot(x2 - x1, z2 - z1);
  if (wLen < 10) return [];

  const uX = (x2 - x1) / wLen;
  const uZ = (z2 - z1) / wLen;
  const [nX, nZ] = normalOverride || getWallInwardNormal(x1, z1, x2, z2, roomPoly);
  const wallThick = wall.thickness || 20;
  const intervals: Array<{ start: number; end: number; reason: string }> = [];

  for (const cab of placedCabinets) {
    if (cab.type === 'island' || isFreeFloorDecoration(cab)) continue;

    // Verificar si hay superposición vertical relevante con el nivel que vamos a colocar
    const cabIsTallOrFridge = isFullHeightBlocker(cab);
    const cabIsUpper = cab.type === 'wall' || cab.variant === 'deco_hood';
    const cabIsLower = !cabIsUpper && !cabIsTallOrFridge;

    const verticalConflict =
      cabIsTallOrFridge ||
      candidateTier === 'full' ||
      (candidateTier === 'lower' && cabIsLower) ||
      (candidateTier === 'upper' && cabIsUpper);

    if (!verticalConflict) continue;

    // Verificar si el mueble existente está orientado aproximadamente perpendicular a este muro
    const [cabFX, cabFZ] = getThreeFrontVector(cab.rotation || 0);
    const dotNormals = Math.abs(cabFX * nX + cabFZ * nZ);
    if (dotNormals > 0.5) continue; // Mismo muro o muro opuesto, no perpendicular

    // Proyectar las 4 esquinas exactas del mueble existente sobre este muro (eje u) y distancia normal (eje n)
    const box = getThreeCabinetBox2D(cab);
    let minS = Infinity;
    let maxS = -Infinity;
    let minDistToWallInner = Infinity;

    for (const [px, pz] of box.corners) {
      const s = (px - x1) * uX + (pz - z1) * uZ;
      const distNormal = (px - x1) * nX + (pz - z1) * nZ - wallThick / 2;
      if (s < minS) minS = s;
      if (s > maxS) maxS = s;
      if (distNormal < minDistToWallInner) minDistToWallInner = distNormal;
    }

    // Si el mueble perpendicular está cerca de este muro (dentro de la franja de profundidad del mueble <= 85 cm)
    const relevantDepthBand = candidateTier === 'upper' ? 50 : 85;
    if (minDistToWallInner <= relevantDepthBand && maxS >= -5 && minS <= wLen + 5) {
      // Si el mueble perpendicular es una Torre o Refrigerador, NINGÚN mueble puede entrar ahí (+8cm holgura apertura)
      // Si es un Base/Aéreo normal, solo se respeta despeje si el candidato no es un esquinero diseñado para encuentro a 90°
      if (cabIsTallOrFridge) {
        const clearance = 8;
        intervals.push({
          start: minS - clearance,
          end: maxS + clearance,
          reason: 'torre/refrigerador en esquina perpendicular',
        });
      } else if (!candidateIsCorner) {
        const isCornerLExisting = cab.variant === 'corner_l' || cab.variant === 'base_corner_l';
        const isBlindCornerExisting = isCornerBlindVariant(cab.variant);
        if (isCornerLExisting) {
          // El esquinero en L (90x90) termina a ras exacto y recibe la corrida perpendicular a tope (0 cm)
          intervals.push({
            start: minS,
            end: maxS,
            reason: 'esquinero en L en esquina',
          });
        } else if (isBlindCornerExisting) {
          // El esquinero ciego sobresale returnCm (5 cm) hacia su frente (+Z) por la escuadra separadora en L
          const { returnCm } = getCornerFillerDims(cab);
          const frontDotU = cabFX * uX + cabFZ * uZ;
          const startPad = frontDotU < -0.5 ? returnCm : 0;
          const endPad = frontDotU > 0.5 ? returnCm : 0;
          intervals.push({
            start: minS - startPad,
            end: maxS + endPad,
            reason: 'esquinero ciego y escuadra separadora en esquina',
          });
        } else {
          const clearance = 6;
          intervals.push({
            start: minS - clearance,
            end: maxS + clearance,
            reason: 'corrida perpendicular en esquina',
          });
        }
      }
    }
  }

  return intervals;
}

/**
 * Proyecta sobre `wall` los tramos ya ocupados por muebles apoyados en ESE MISMO muro (por ejemplo
 * esquineros anclados previamente al rincón o torres existentes) para que las corridas contiguas
 * acoplen exactamente a 0.0 mm sin saltos de búsqueda ni huecos.
 */
function buildSameWallOccupiedIntervals(
  wall: WallType,
  placedCabinets: CabinetType[],
  roomPoly: [number, number][],
  candidateTier: 'lower' | 'upper' | 'full',
  normalOverride?: [number, number]
): Array<{ start: number; end: number; reason: string }> {
  const [x1, z1] = wall.start;
  const [x2, z2] = wall.end;
  const wLen = Math.hypot(x2 - x1, z2 - z1);
  if (wLen < 10) return [];

  const uX = (x2 - x1) / wLen;
  const uZ = (z2 - z1) / wLen;
  const [nX, nZ] = normalOverride || getWallInwardNormal(x1, z1, x2, z2, roomPoly);
  const wallThick = wall.thickness || 20;
  const intervals: Array<{ start: number; end: number; reason: string }> = [];

  for (const cab of placedCabinets) {
    if (cab.type === 'island' || isFreeFloorDecoration(cab)) continue;

    const cabIsTallOrFridge = isFullHeightBlocker(cab);
    const cabIsUpper = cab.type === 'wall' || cab.variant === 'deco_hood';
    const cabIsLower = !cabIsUpper && !cabIsTallOrFridge;

    const verticalConflict =
      cabIsTallOrFridge ||
      candidateTier === 'full' ||
      (candidateTier === 'lower' && cabIsLower) ||
      (candidateTier === 'upper' && cabIsUpper);
    if (!verticalConflict) continue;

    // Solo considerar muebles orientados hacia la misma cara interior del muro
    const [cabFX, cabFZ] = getThreeFrontVector(cab.rotation || 0);
    if (cabFX * nX + cabFZ * nZ <= 0.5) continue;

    const box = getThreeCabinetBox2D(cab);
    let minS = Infinity;
    let maxS = -Infinity;
    let minDistToWallInner = Infinity;

    for (const [px, pz] of box.corners) {
      const s = (px - x1) * uX + (pz - z1) * uZ;
      const distNormal = (px - x1) * nX + (pz - z1) * nZ - wallThick / 2;
      if (s < minS) minS = s;
      if (s > maxS) maxS = s;
      if (distNormal < minDistToWallInner) minDistToWallInner = distNormal;
    }

    if (minDistToWallInner <= 12 && maxS >= 0 && minS <= wLen) {
      intervals.push({
        start: minS,
        end: maxS,
        reason: 'módulo ya instalado en este muro',
      });
    }
  }

  return intervals;
}

function findNextFreeSpan(
  cursor: number,
  width: number,
  maxS: number,
  blocked: Array<{ start: number; end: number; reason: string }>
): number | null {
  let s = cursor;
  for (let guard = 0; guard < 30; guard++) {
    if (s + width > maxS + 0.5) return null;
    const blocker = blocked.find((b) => s < b.end - 0.05 && s + width > b.start + 0.05);
    if (!blocker) return s;
    s = Math.max(s + 1, blocker.end);
  }
  return null;
}

function createArchitecturalElementOnWall(
  wall: WallType,
  spec: AiFloorPlanOpening,
  wallHeight: number
): ArchitecturalElement | null {
  const [x1, z1] = wall.start;
  const [x2, z2] = wall.end;
  const wLen = Math.hypot(x2 - x1, z2 - z1);
  if (wLen < 30) return null;

  const uX = (x2 - x1) / wLen;
  const uZ = (z2 - z1) / wLen;

  const rawType = String(spec.type || 'window').toLowerCase();
  const normalizedType: 'door' | 'window' | 'pillar' =
    rawType === 'door' ? 'door' : rawType === 'pillar' ? 'pillar' : 'window';
  const isVentanal =
    rawType === 'ventanal' ||
    (spec.name || '').toLowerCase().includes('ventanal') ||
    (normalizedType === 'window' &&
      spec.elevationCm !== undefined &&
      Number.isFinite(Number(spec.elevationCm)) &&
      Number(spec.elevationCm) <= 15);

  const hasWidth = spec.widthCm !== undefined && Number.isFinite(Number(spec.widthCm));
  const hasHeight = spec.heightCm !== undefined && Number.isFinite(Number(spec.heightCm));
  const hasElevation = spec.elevationCm !== undefined && Number.isFinite(Number(spec.elevationCm));
  const hasDepth = spec.depthCm !== undefined && Number.isFinite(Number(spec.depthCm));

  const maxOpeningWidth = Math.max(25, wLen - 8);
  let width = hasWidth
    ? Number(spec.widthCm)
    : normalizedType === 'door'
    ? 90
    : normalizedType === 'window'
    ? isVentanal
      ? 200
      : 120
    : 35;
  let elevation = 0;
  let height = wallHeight;
  let depth = wall.thickness || 20;

  if (normalizedType === 'door') {
    elevation = 0;
    height = clamp(hasHeight ? Number(spec.heightCm) : 210, 180, wallHeight);
    width = clamp(width, 50, Math.min(180, Math.max(55, maxOpeningWidth)));
  } else if (normalizedType === 'window') {
    const defaultElev = isVentanal ? 0 : 105;
    elevation = clamp(hasElevation ? Number(spec.elevationCm) : defaultElev, 0, Math.max(0, wallHeight - 20));
    const maxWindowH = Math.max(20, wallHeight - elevation);
    const defaultH = isVentanal ? Math.min(220, Math.max(180, wallHeight - elevation - 10)) : 110;
    height = clamp(hasHeight ? Number(spec.heightCm) : defaultH, 20, maxWindowH);
    width = clamp(width, 20, maxOpeningWidth);
  } else {
    elevation = 0;
    height = clamp(hasHeight ? Number(spec.heightCm) : wallHeight, 50, wallHeight);
    width = clamp(hasWidth ? Number(spec.widthCm) : 35, 10, 150);
    depth = clamp(hasDepth ? Number(spec.depthCm) : 35, 10, 150);
  }

  let rawS = wLen / 2;
  if (spec.offsetFromCenterCm !== undefined && Number.isFinite(Number(spec.offsetFromCenterCm))) {
    rawS = wLen / 2 + Number(spec.offsetFromCenterCm);
  } else if (spec.offsetFromStartCm !== undefined && Number.isFinite(Number(spec.offsetFromStartCm))) {
    rawS = Number(spec.offsetFromStartCm);
  }
  const sClamped = clamp(rawS, width / 2 + 2, wLen - width / 2 - 2);
  const pX = x1 + sClamped * uX;
  const pZ = z1 + sClamped * uZ;

  return {
    id: `arch_ai_${normalizedType}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    wallId: wall.id,
    offset: Math.round((sClamped - wLen / 2) * 10) / 10,
    type: normalizedType,
    name:
      spec.name ||
      (normalizedType === 'door'
        ? 'Puerta de Acceso'
        : normalizedType === 'window'
        ? isVentanal
          ? 'Ventanal'
          : 'Ventana'
        : 'Pilar Estructural'),
    width: Math.round(width),
    height: Math.round(height),
    depth: Math.round(depth),
    elevation: Math.round(elevation),
    position: [pX, elevation + height / 2, pZ],
    rotation: Math.atan2(x1 - x2, z1 - z2),
    isOpen: false,
    hingeSide: spec.hingeSide === 'right' ? 'right' : 'left',
  };
}

function buildMepPointsOnWalls(
  specs: AiFloorPlanMep[],
  walls: WallType[],
  roomPoly: [number, number][]
): MepPoint[] {
  const result: MepPoint[] = [];

  for (const spec of specs) {
    const found = findWallByLabel(walls, spec.wallLabel);
    if (!found) continue;
    const { wall } = found;
    const wLen = Math.hypot(wall.end[0] - wall.start[0], wall.end[1] - wall.start[1]);
    const baseOffset = clamp(Number(spec.offsetFromStartCm) || wLen / 2, 15, Math.max(15, wLen - 15));

    if (spec.preset) {
      const preset = MEP_PRESETS.find((p) => p.id === spec.preset);
      if (preset) {
        preset.points.forEach((pt, idx) => {
          const offset = clamp(baseOffset + pt.relativeOffsetCm, 12, Math.max(12, wLen - 12));
          const calc = calculateMepPositionOnWall(wall, offset, pt.elevationCm, roomPoly);
          const cfg = MEP_TYPE_CONFIGS[pt.type];
          result.push({
            id: `mep_ai_${spec.preset}_${Date.now()}_${Math.random().toString(36).slice(2, 5)}_${idx}`,
            name: `${cfg.label}`,
            type: pt.type,
            wallId: wall.id,
            wallOffset: Math.round(offset),
            elevation: pt.elevationCm,
            position: calc.position,
            rotation: calc.rotation,
            diameterMm: cfg.defaultDiameterMm,
            specs: pt.specs,
          });
        });
        continue;
      }
    }

    if (spec.type && MEP_TYPE_CONFIGS[spec.type]) {
      const cfg = MEP_TYPE_CONFIGS[spec.type];
      const elev = clamp(Number(spec.elevationCm) || cfg.defaultElevationCm, 15, (wall.height || 250) - 20);
      const calc = calculateMepPositionOnWall(wall, baseOffset, elev, roomPoly);
      result.push({
        id: `mep_ai_${spec.type}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: spec.name || cfg.label,
        type: spec.type,
        wallId: wall.id,
        wallOffset: Math.round(baseOffset),
        elevation: Math.round(elev),
        position: calc.position,
        rotation: calc.rotation,
        diameterMm: cfg.defaultDiameterMm,
        specs: cfg.description,
      });
    }
  }

  return result;
}

function applyFinishesToStore(
  finishes: AiFinishesSpec | undefined,
  sinkCabinetId: string | null,
  cooktopCabinetId: string | null,
  appliedSummary: string[],
  warnings: string[],
  adaptations: string[]
) {
  if (!finishes) return;
  const store = useKitchenStore.getState();
  const globalStore = useStore.getState();

  if (finishes.wallColor) {
    const wallResolved = resolveWallColorHex(finishes.wallColor);
    store.setWallColor(wallResolved.hex);
    appliedSummary.push(`Muros: ${wallResolved.name}`);
    if (wallResolved.wasFallback) {
      adaptations.push(`Color de muro adaptado al catálogo: ${wallResolved.name}`);
    }
  }

  if (Array.isArray(finishes.wallCladdings) && finishes.wallCladdings.length > 0) {
    const stNow = useKitchenStore.getState();
    const roomWalls =
      stNow.walls && stNow.walls.length > 0 ? stNow.walls : generateWallsFromRoom(stNow.roomConfig);

    for (const wc of finishes.wallCladdings) {
      if (!wc || !wc.wallLabel) continue;
      const foundWall = findWallByLabel(roomWalls, wc.wallLabel, true);
      if (!foundWall) {
        warnings.push(`No se encontró el muro "${wc.wallLabel}" para aplicar revestimiento ripado.`);
        continue;
      }

      const targetWall = foundWall.wall;
      let perimIdx = 0;
      let intIdx = 0;
      for (let i = 0; i < foundWall.index; i++) {
        const w = roomWalls[i];
        const isInt = Boolean(w.isInterior || (w.id && !w.id.startsWith('wall_v_') && !/^wall_\d+_/.test(w.id)));
        if (isInt) intIdx++;
        else perimIdx++;
      }
      const wallLabelResolved = getWallLabelForAiWall(targetWall, perimIdx, intIdx);
      const wallId = targetWall.id || `wall_v_${foundWall.index}`;
      const wallLenCm = Math.max(
        30,
        Math.round(Math.hypot(targetWall.end[0] - targetWall.start[0], targetWall.end[1] - targetWall.start[1]))
      );

      if (wc.enabled === false || (wc.texture && ['none', 'ninguno', 'quitar', 'remove'].includes(wc.texture.trim().toLowerCase()))) {
        stNow.setWallDecoration(wallId, {
          wallId,
          finishType: 'pintura',
          supplyId: undefined,
          supplyName: undefined,
          priceClp: undefined,
          unitFormat: undefined,
          coveragePerUnitM2: undefined,
          imageUrl: undefined,
          textureId: undefined,
          coverageMode: undefined,
          sectionWidthCm: undefined,
          sectionOffsetCm: undefined,
        });
        appliedSummary.push(`Revestimiento retirado del Muro ${wallLabelResolved}`);
        continue;
      }

      const resolvedRibbed = resolveApprovedRibbedCladding(wc.texture, false);
      if (!resolvedRibbed) {
        warnings.push(`No hay revestimientos ripados activos en catálogo para aplicar al Muro ${wallLabelResolved}.`);
        continue;
      }

      const cladding = resolvedRibbed.cladding;
      const requestedWidthCm =
        wc.widthCm !== undefined && Number.isFinite(Number(wc.widthCm))
          ? clamp(Math.round(Number(wc.widthCm)), Math.min(30, wallLenCm), wallLenCm)
          : wallLenCm;
      const isPartial =
        wc.coverageMode === 'partial' ||
        (wc.widthCm !== undefined && requestedWidthCm < wallLenCm);
      const effectiveWidthCm = isPartial ? requestedWidthCm : wallLenCm;
      const maxOffsetCm = Math.max(0, wallLenCm - effectiveWidthCm);

      let effectiveOffsetCm = 0;
      if (isPartial) {
        if (wc.offsetCm !== undefined && Number.isFinite(Number(wc.offsetCm))) {
          effectiveOffsetCm = clamp(Math.round(Number(wc.offsetCm)), 0, maxOffsetCm);
        } else if (wc.align === 'left') {
          effectiveOffsetCm = 0;
        } else if (wc.align === 'right') {
          effectiveOffsetCm = maxOffsetCm;
        } else {
          effectiveOffsetCm = Math.round(maxOffsetCm / 2);
        }
      }

      stNow.setWallDecoration(wallId, {
        wallId,
        finishType: 'revestimiento',
        supplyId: `sup-${cladding.id}`,
        supplyName: cladding.name,
        priceClp: cladding.priceBoxClp,
        unitFormat: 'caja',
        coveragePerUnitM2: cladding.boxCoverageM2,
        imageUrl: cladding.url,
        textureId: cladding.id,
        coverageMode: isPartial ? 'partial' : 'full',
        sectionWidthCm: effectiveWidthCm,
        sectionOffsetCm: effectiveOffsetCm,
      });

      const rangeInfo = isPartial
        ? `tramo parcial de ${(effectiveWidthCm / 100).toFixed(2)} m a ${(effectiveOffsetCm / 100).toFixed(2)} m desde izquierda`
        : 'muro completo (100%)';
      appliedSummary.push(`Revestimiento Muro ${wallLabelResolved}: ${cladding.name} vertical (${rangeInfo})`);
      if (resolvedRibbed.wasFallback && wc.texture) {
        adaptations.push(`Revestimiento "${wc.texture}" en Muro ${wallLabelResolved} adaptado a ${cladding.name}`);
      }
    }
  }

  if (finishes.floorType) {
    const floorResolved = resolveFloorTypeId(finishes.floorType);
    store.setFloorType(floorResolved.id);
    appliedSummary.push(`Piso: ${floorResolved.name}`);
    if (floorResolved.wasFallback) {
      adaptations.push(`Tipo de piso adaptado al catálogo: ${floorResolved.name}`);
    }
  }

  const defaultDoorTex = finishes.doorsTexture
    ? resolveApprovedTexture(finishes.doorsTexture)
    : null;

  const structureTex = finishes.structureTexture
    ? resolveApprovedTexture(finishes.structureTexture)
    : defaultDoorTex;

  if (structureTex) {
    store.applyGlobalTexture('structure', structureTex.texture.url, structureTex.texture.material, structureTex.texture.thicknessMm);
    store.applyGlobalTexture('shelves', structureTex.texture.url, structureTex.texture.material, structureTex.texture.thicknessMm);
    globalStore.setStructureColor(structureTex.texture.url);
    globalStore.setStructureMaterial(structureTex.texture.material);
    if (structureTex.wasFallback && finishes.structureTexture) {
      adaptations.push(`Estructura "${finishes.structureTexture}" adaptada a ${structureTex.texture.name}`);
    }
  }

  if (defaultDoorTex) {
    store.applyGlobalTexture('doors', defaultDoorTex.texture.url, defaultDoorTex.texture.material, defaultDoorTex.texture.thicknessMm);
    store.applyGlobalTexture('drawerFronts', defaultDoorTex.texture.url, defaultDoorTex.texture.material, defaultDoorTex.texture.thicknessMm);
    globalStore.setDoorColor(defaultDoorTex.texture.url);
    globalStore.setDoorMaterial(defaultDoorTex.texture.material);
    globalStore.setDrawerFrontColor(defaultDoorTex.texture.url);
    globalStore.setDrawerFrontMaterial(defaultDoorTex.texture.material);
    appliedSummary.push(`Frentes: ${defaultDoorTex.texture.name}`);
    if (defaultDoorTex.wasFallback && finishes.doorsTexture) {
      adaptations.push(`Acabado de frentes adaptado a ${defaultDoorTex.texture.name}`);
    }
  }

  const lowerTex = finishes.lowerDoorsTexture ? resolveApprovedTexture(finishes.lowerDoorsTexture) : null;
  const upperTex = finishes.upperDoorsTexture ? resolveApprovedTexture(finishes.upperDoorsTexture) : null;
  const islandTex = finishes.islandDoorsTexture ? resolveApprovedTexture(finishes.islandDoorsTexture) : null;

  if (lowerTex || upperTex || islandTex) {
    const freshCabs = useKitchenStore.getState().cabinets;
    for (const cab of freshCabs) {
      if (cab.type === 'decoration') continue;
      if (lowerTex && (cab.type === 'base' || cab.type === 'tall')) {
        useKitchenStore.getState().updateCabinet(cab.id, {
          doorColor: lowerTex.texture.url,
          doorMaterial: lowerTex.texture.material,
          drawerFrontColor: lowerTex.texture.url,
          drawerFrontMaterial: lowerTex.texture.material,
        });
      }
      if (upperTex && cab.type === 'wall') {
        useKitchenStore.getState().updateCabinet(cab.id, {
          doorColor: upperTex.texture.url,
          doorMaterial: upperTex.texture.material,
        });
      }
      if (islandTex && cab.type === 'island') {
        useKitchenStore.getState().updateCabinet(cab.id, {
          doorColor: islandTex.texture.url,
          doorMaterial: islandTex.texture.material,
          drawerFrontColor: islandTex.texture.url,
          drawerFrontMaterial: islandTex.texture.material,
        });
      }
    }
    if (lowerTex) {
      appliedSummary.push(`Muebles bajos/torres: ${lowerTex.texture.name}`);
      if (lowerTex.wasFallback && finishes.lowerDoorsTexture) {
        adaptations.push(`Acabado muebles bajos adaptado a ${lowerTex.texture.name}`);
      }
    }
    if (upperTex) {
      appliedSummary.push(`Aéreos: ${upperTex.texture.name}`);
      if (upperTex.wasFallback && finishes.upperDoorsTexture) {
        adaptations.push(`Acabado aéreos adaptado a ${upperTex.texture.name}`);
      }
    }
    if (islandTex) {
      appliedSummary.push(`Isla: ${islandTex.texture.name}`);
      if (islandTex.wasFallback && finishes.islandDoorsTexture) {
        adaptations.push(`Acabado isla adaptado a ${islandTex.texture.name}`);
      }
    }
  }

  if (finishes.showSocle !== undefined) {
    useKitchenStore.getState().setShowSocle(Boolean(finishes.showSocle));
  }
  if (finishes.socleFinish === 'aluminum' || finishes.socleFinish === 'black') {
    useKitchenStore.getState().setSocleFinish(finishes.socleFinish);
  }
  if (finishes.socleHeightCm !== undefined) {
    useKitchenStore.getState().setSocleHeight(clamp(Number(finishes.socleHeightCm) || 10, 8, 15));
  }

  const desiredGola: GolaSystem | undefined =
    finishes.golaSystem && ['none', 'aluminum', 'black'].includes(finishes.golaSystem)
      ? finishes.golaSystem
      : undefined;

  const reqIslandWaterLeft =
    finishes.islandWaterfallLeft !== undefined
      ? Boolean(finishes.islandWaterfallLeft)
      : finishes.islandWaterfallSides !== undefined
      ? Boolean(finishes.islandWaterfallSides)
      : undefined;
  const reqIslandWaterRight =
    finishes.islandWaterfallRight !== undefined
      ? Boolean(finishes.islandWaterfallRight)
      : finishes.islandWaterfallSides !== undefined
      ? Boolean(finishes.islandWaterfallSides)
      : undefined;
  const reqBaseWaterLeft =
    finishes.baseWaterfallLeft !== undefined ? Boolean(finishes.baseWaterfallLeft) : undefined;
  const reqBaseWaterRight =
    finishes.baseWaterfallRight !== undefined ? Boolean(finishes.baseWaterfallRight) : undefined;
  const reqGlobalWaterLeft =
    finishes.waterfallLeft !== undefined ? Boolean(finishes.waterfallLeft) : undefined;
  const reqGlobalWaterRight =
    finishes.waterfallRight !== undefined ? Boolean(finishes.waterfallRight) : undefined;

  const effIslandWaterLeft = reqIslandWaterLeft !== undefined ? reqIslandWaterLeft : reqGlobalWaterLeft;
  const effIslandWaterRight = reqIslandWaterRight !== undefined ? reqIslandWaterRight : reqGlobalWaterRight;
  const effBaseWaterLeft = reqBaseWaterLeft !== undefined ? reqBaseWaterLeft : reqGlobalWaterLeft;
  const effBaseWaterRight = reqBaseWaterRight !== undefined ? reqBaseWaterRight : reqGlobalWaterRight;

  const hasWaterfallUpdate =
    effIslandWaterLeft !== undefined ||
    effIslandWaterRight !== undefined ||
    effBaseWaterLeft !== undefined ||
    effBaseWaterRight !== undefined;

  const hasOverhangBackUpdate =
    (finishes.islandOverhangBackCm !== undefined && Number.isFinite(Number(finishes.islandOverhangBackCm))) ||
    (finishes.overhangBackCm !== undefined && Number.isFinite(Number(finishes.overhangBackCm))) ||
    (finishes.islandOverhangBackDeltaCm !== undefined && Number.isFinite(Number(finishes.islandOverhangBackDeltaCm)));

  const hasRegruesoUpdate =
    finishes.regruesoCm !== undefined ||
    finishes.baseRegruesoCm !== undefined ||
    finishes.islandRegruesoCm !== undefined ||
    finishes.regruesoOnOverhangSides !== undefined;

  if (
    finishes.countertopProduct ||
    finishes.countertopEnabled !== undefined ||
    finishes.backsplashMode ||
    hasRegruesoUpdate ||
    hasWaterfallUpdate ||
    hasOverhangBackUpdate
  ) {
    const currentStore = useKitchenStore.getState();
    const resolvedStone = finishes.countertopProduct
      ? resolveApprovedCountertop(finishes.countertopProduct)
      : null;

    const currentProd =
      currentStore.qstoneCatalog.find((p) => p.id === currentStore.countertopConfig.selectedProductId) ||
      currentStore.qstoneCatalog[0];
    const effectiveThicknessMm = resolvedStone?.thicknessMm || currentProd?.thicknessMm || 20;
    const isEffectiveHpl8mm =
      effectiveThicknessMm === 8 || (!resolvedStone && currentProd?.materialType === 'hpl_abet');
    const stoneThicknessCm = effectiveThicknessMm / 10;
    const activeGola = desiredGola ?? currentStore.golaSystem;

    let warnedGolaRegrueso = false;
    let warnedHplRegrueso = false;
    const sanitizeRegrueso = (rawVal: number | undefined): number | undefined => {
      if (rawVal === undefined || !Number.isFinite(Number(rawVal))) return undefined;
      let val = clamp(Number(rawVal), 0, 6);
      if (isEffectiveHpl8mm && val > 0) {
        val = 0;
        if (!warnedHplRegrueso) {
          warnings.push('Las cubiertas HPL de 8 mm no admiten regrueso; se mantuvo en 0 cm.');
          warnedHplRegrueso = true;
        }
      } else if (activeGola !== 'none' && val > stoneThicknessCm + 2.0) {
        val = 0;
        if (!warnedGolaRegrueso) {
          warnings.push('Se ajustó el regrueso de cubierta a 0 cm para mantener compatibilidad con sistema Gola.');
          warnedGolaRegrueso = true;
        }
      }
      return val;
    };

    const safeRegrueso = sanitizeRegrueso(finishes.regruesoCm);
    const safeBaseRegrueso = sanitizeRegrueso(finishes.baseRegruesoCm);
    const safeIslandRegrueso = sanitizeRegrueso(finishes.islandRegruesoCm);
    const safeRegruesoSides =
      finishes.regruesoOnOverhangSides !== undefined
        ? Boolean(finishes.regruesoOnOverhangSides)
        : undefined;

    const backsplash: BacksplashMode | undefined =
      finishes.backsplashMode && ['none', 'standard_5cm', 'full_height'].includes(finishes.backsplashMode)
        ? finishes.backsplashMode
        : undefined;

    const hasIslandCabs = currentStore.cabinets.some((c) => c.type === 'island');
    const hasBaseCabs = currentStore.cabinets.some((c) => c.type === 'base');

    if ((reqIslandWaterLeft !== undefined || reqIslandWaterRight !== undefined) && !hasIslandCabs) {
      warnings.push('No existen muebles de isla en el diseño actual para aplicar cascada lateral.');
    }
    if ((reqBaseWaterLeft !== undefined || reqBaseWaterRight !== undefined) && !hasBaseCabs) {
      warnings.push('No existen muebles base en el diseño actual para aplicar cascada lateral.');
    }
    if (hasOverhangBackUpdate && !hasIslandCabs) {
      warnings.push('No existen muebles de isla en el diseño actual para ajustar el borde posterior de la cubierta.');
    }

    let reqIslandOverhangBackCm: number | undefined;
    if (hasOverhangBackUpdate) {
      if (finishes.islandOverhangBackCm !== undefined && Number.isFinite(Number(finishes.islandOverhangBackCm))) {
        reqIslandOverhangBackCm = clamp(Math.round(Number(finishes.islandOverhangBackCm) * 10) / 10, 0, 50);
      } else if (finishes.overhangBackCm !== undefined && Number.isFinite(Number(finishes.overhangBackCm))) {
        reqIslandOverhangBackCm = clamp(Math.round(Number(finishes.overhangBackCm) * 10) / 10, 0, 50);
      } else if (
        finishes.islandOverhangBackDeltaCm !== undefined &&
        Number.isFinite(Number(finishes.islandOverhangBackDeltaCm))
      ) {
        const currentRunOverrides = currentStore.countertopConfig.runOverrides;
        const currentRunBackOverride = currentRunOverrides
          ? Object.keys(currentRunOverrides)
              .filter((runId) => runId.startsWith('ISL-'))
              .map((runId) => currentRunOverrides[runId]?.overhangBackCm)
              .find((val): val is number => val !== undefined)
          : undefined;
        const currentBackCm =
          currentRunBackOverride ??
          currentStore.countertopConfig.islandOverhangBackCm ??
          currentStore.countertopConfig.islandOverhangCm ??
          30;
        reqIslandOverhangBackCm = clamp(
          Math.round((currentBackCm + Number(finishes.islandOverhangBackDeltaCm)) * 10) / 10,
          0,
          50
        );
      }
    }

    const applyIslandLeft = hasIslandCabs ? effIslandWaterLeft : undefined;
    const applyIslandRight = hasIslandCabs ? effIslandWaterRight : undefined;
    const applyBaseLeft = hasBaseCabs ? effBaseWaterLeft : undefined;
    const applyBaseRight = hasBaseCabs ? effBaseWaterRight : undefined;
    const applyIslandOverhangBackCm = hasIslandCabs ? reqIslandOverhangBackCm : undefined;

    const anyWaterfallActivated =
      applyIslandLeft === true ||
      applyIslandRight === true ||
      applyBaseLeft === true ||
      applyBaseRight === true;

    // Sincronizar overrides independientes de corridas si el usuario los había configurado antes en el modal de Cubiertas
    let nextRunOverrides: typeof currentStore.countertopConfig.runOverrides | undefined;
    if (currentStore.countertopConfig.runOverrides) {
      let overridesChanged = false;
      const clonedOverrides = { ...currentStore.countertopConfig.runOverrides };
      for (const runId of Object.keys(clonedOverrides)) {
        const ov = clonedOverrides[runId];
        if (!ov) continue;
        const nextOv = { ...ov };
        let runChanged = false;

        if (runId.startsWith('ISL-')) {
          if (applyIslandLeft !== undefined && nextOv.waterfallLeft !== undefined) {
            nextOv.waterfallLeft = applyIslandLeft;
            if (applyIslandLeft) nextOv.overhangLeftCm = 0;
            runChanged = true;
          }
          if (applyIslandRight !== undefined && nextOv.waterfallRight !== undefined) {
            nextOv.waterfallRight = applyIslandRight;
            if (applyIslandRight) nextOv.overhangRightCm = 0;
            runChanged = true;
          }
          if (applyIslandOverhangBackCm !== undefined && nextOv.overhangBackCm !== undefined) {
            nextOv.overhangBackCm = applyIslandOverhangBackCm;
            runChanged = true;
          }
          const targetIslandRegrueso = safeIslandRegrueso ?? safeRegrueso;
          if (targetIslandRegrueso !== undefined && nextOv.regruesoCm !== undefined) {
            nextOv.regruesoCm = targetIslandRegrueso;
            runChanged = true;
          }
        } else if (runId.startsWith('BASE-')) {
          if (applyBaseLeft !== undefined && nextOv.waterfallLeft !== undefined) {
            nextOv.waterfallLeft = applyBaseLeft;
            if (applyBaseLeft) nextOv.overhangLeftCm = 0;
            runChanged = true;
          }
          if (applyBaseRight !== undefined && nextOv.waterfallRight !== undefined) {
            nextOv.waterfallRight = applyBaseRight;
            if (applyBaseRight) nextOv.overhangRightCm = 0;
            runChanged = true;
          }
          const targetBaseRegrueso = safeBaseRegrueso ?? safeRegrueso;
          if (targetBaseRegrueso !== undefined && nextOv.regruesoCm !== undefined) {
            nextOv.regruesoCm = targetBaseRegrueso;
            runChanged = true;
          }
        }

        if (runChanged) {
          clonedOverrides[runId] = nextOv;
          overridesChanged = true;
        }
      }
      if (overridesChanged) {
        nextRunOverrides = clonedOverrides;
      }
    }

    const shouldEnableCountertop =
      finishes.countertopEnabled !== undefined
        ? Boolean(finishes.countertopEnabled)
        : Boolean(
            resolvedStone ||
              backsplash ||
              safeRegrueso !== undefined ||
              safeBaseRegrueso !== undefined ||
              safeIslandRegrueso !== undefined ||
              safeRegruesoSides !== undefined ||
              anyWaterfallActivated ||
              applyIslandOverhangBackCm !== undefined
          )
        ? true
        : undefined;

    const effectiveIslandRegruesoUpdate =
      safeIslandRegrueso !== undefined
        ? safeIslandRegrueso
        : safeRegrueso !== undefined && currentStore.countertopConfig.islandRegruesoCm !== undefined
          ? safeRegrueso
          : undefined;
    const effectiveBaseRegruesoUpdate =
      safeBaseRegrueso !== undefined
        ? safeBaseRegrueso
        : safeRegrueso !== undefined && currentStore.countertopConfig.baseRegruesoCm !== undefined
          ? safeRegrueso
          : undefined;

    const countertopUpdates: Parameters<typeof currentStore.setCountertopConfig>[0] = {
      ...(shouldEnableCountertop !== undefined ? { enabled: shouldEnableCountertop } : {}),
      ...(resolvedStone ? { selectedProductId: resolvedStone.id } : {}),
      ...(backsplash ? { backsplashMode: backsplash } : {}),
      ...(safeRegrueso !== undefined ? { regruesoCm: safeRegrueso } : {}),
      ...(effectiveBaseRegruesoUpdate !== undefined ? { baseRegruesoCm: effectiveBaseRegruesoUpdate } : {}),
      ...(effectiveIslandRegruesoUpdate !== undefined ? { islandRegruesoCm: effectiveIslandRegruesoUpdate } : {}),
      ...(safeRegruesoSides !== undefined ? { regruesoOnOverhangSides: safeRegruesoSides } : {}),
      ...(applyIslandOverhangBackCm !== undefined
        ? {
            islandOverhangBackCm: applyIslandOverhangBackCm,
            islandOverhangCm: applyIslandOverhangBackCm,
            overhangBackCm: applyIslandOverhangBackCm,
          }
        : {}),
      ...(applyIslandLeft !== undefined ? { islandWaterfallLeft: applyIslandLeft } : {}),
      ...(applyIslandRight !== undefined ? { islandWaterfallRight: applyIslandRight } : {}),
      ...(applyBaseLeft !== undefined ? { baseWaterfallLeft: applyBaseLeft } : {}),
      ...(applyBaseRight !== undefined ? { baseWaterfallRight: applyBaseRight } : {}),
      ...(nextRunOverrides ? { runOverrides: nextRunOverrides } : {}),
    };

    if (Object.keys(countertopUpdates).length > 0) {
      useKitchenStore.getState().setCountertopConfig(countertopUpdates);
    }

    // Si los costados laterales decorativos de isla exceden el nuevo borde posterior, ajustarlos al máximo permitido
    if (applyIslandOverhangBackCm !== undefined) {
      const latestSt = useKitchenStore.getState();
      if (latestSt.islandBackConfig?.sidesEnabled && latestSt.islandBackConfig.sideDepthCm !== undefined) {
        const islandCabs = latestSt.cabinets.filter((c) => c.type === 'island');
        const maxCabDepth =
          islandCabs.length > 0 ? Math.max(...islandCabs.map((c) => Number(c.depth) || 60)) : 60;
        const maxDepth = maxCabDepth + applyIslandOverhangBackCm;
        if (latestSt.islandBackConfig.sideDepthCm > maxDepth) {
          latestSt.setIslandBackConfig({ sideDepthCm: Math.round(maxDepth) });
        }
      }
    }

    // Desactivar tapas laterales en melamina o costados decorativos en los flancos donde se activa cascada de cubierta
    if (anyWaterfallActivated) {
      const latestSt = useKitchenStore.getState();
      for (const cab of latestSt.cabinets) {
        const disableLeft =
          (cab.type === 'island' && applyIslandLeft === true && cab.leftCoverPanel?.enabled) ||
          (cab.type === 'base' && applyBaseLeft === true && cab.leftCoverPanel?.enabled);
        const disableRight =
          (cab.type === 'island' && applyIslandRight === true && cab.rightCoverPanel?.enabled) ||
          (cab.type === 'base' && applyBaseRight === true && cab.rightCoverPanel?.enabled);

        if (disableLeft || disableRight) {
          latestSt.updateCabinet(cab.id, {
            ...(disableLeft ? { leftCoverPanel: { ...cab.leftCoverPanel, enabled: false } } : {}),
            ...(disableRight ? { rightCoverPanel: { ...cab.rightCoverPanel, enabled: false } } : {}),
          });
        }
      }

      if (latestSt.islandBackConfig?.sidesEnabled) {
        const islandBackUpdates: Partial<typeof latestSt.islandBackConfig> = {};
        if (applyIslandLeft === true && latestSt.islandBackConfig.sideLeftEnabled !== false) {
          islandBackUpdates.sideLeftEnabled = false;
        }
        if (applyIslandRight === true && latestSt.islandBackConfig.sideRightEnabled !== false) {
          islandBackUpdates.sideRightEnabled = false;
        }
        if (Object.keys(islandBackUpdates).length > 0) {
          latestSt.setIslandBackConfig(islandBackUpdates);
        }
      }
    }

    if (resolvedStone) {
      appliedSummary.push(`Cubierta: ${resolvedStone.name}`);
      if (resolvedStone.wasFallback) {
        adaptations.push(`Cubierta "${finishes.countertopProduct}" adaptada a ${resolvedStone.name}`);
      }
    }

    const pushWaterfallSummary = (label: string, leftVal?: boolean, rightVal?: boolean) => {
      if (leftVal === undefined && rightVal === undefined) return;
      if (leftVal === true && rightVal === true) {
        appliedSummary.push(`Cascada lateral en ${label} (ambos lados) con material de cubierta`);
      } else if (leftVal === false && rightVal === false) {
        appliedSummary.push(`Cascada lateral retirada en ${label} (ambos lados)`);
      } else {
        const parts: string[] = [];
        if (leftVal !== undefined) parts.push(`izquierda ${leftVal ? 'activada' : 'retirada'}`);
        if (rightVal !== undefined) parts.push(`derecha ${rightVal ? 'activada' : 'retirada'}`);
        appliedSummary.push(`Cascada lateral en ${label} (${parts.join(', ')}) con material de cubierta`);
      }
    };

    pushWaterfallSummary('isla', applyIslandLeft, applyIslandRight);
    pushWaterfallSummary('muebles base', applyBaseLeft, applyBaseRight);
    if (applyIslandOverhangBackCm !== undefined) {
      appliedSummary.push(
        applyIslandOverhangBackCm === 0
          ? 'Borde posterior de cubierta en isla reducido a 0 cm (a ras del módulo)'
          : `Borde posterior de cubierta en isla ajustado a ${applyIslandOverhangBackCm} cm`
      );
    }
    if (safeRegrueso !== undefined) {
      appliedSummary.push(`Regrueso general de cubierta: ${safeRegrueso} cm`);
    }
    if (safeIslandRegrueso !== undefined) {
      appliedSummary.push(`Regrueso de cubierta en isla: ${safeIslandRegrueso} cm`);
    }
    if (safeBaseRegrueso !== undefined) {
      appliedSummary.push(`Regrueso de cubierta en muebles base: ${safeBaseRegrueso} cm`);
    }
    if (safeRegruesoSides !== undefined) {
      appliedSummary.push(
        safeRegruesoSides
          ? 'Regrueso lateral/perimetral de cubierta activado'
          : 'Regrueso limitado solo al frente (laterales desactivados)'
      );
    }
  }

  if (finishes.islandBack && typeof finishes.islandBack === 'object') {
    const ib = finishes.islandBack;
    const latestSt = useKitchenStore.getState();
    const hasIslandCabs = latestSt.cabinets.some((c) => c.type === 'island');

    if (ib.enabled === false) {
      latestSt.setIslandBackConfig({ enabled: false });
      appliedSummary.push('Placa trasera exterior de isla desactivada');
    } else if (!hasIslandCabs) {
      warnings.push('No existen muebles de isla en el diseño actual para configurar la placa trasera exterior.');
    } else {
      const updates: Partial<typeof latestSt.islandBackConfig> = {};
      const hasAnySubField =
        ib.materialType !== undefined ||
        ib.decorativeTexture !== undefined ||
        ib.heightMode !== undefined ||
        ib.grainDirection !== undefined ||
        ib.sidesEnabled !== undefined ||
        ib.sideLeftEnabled !== undefined ||
        ib.sideRightEnabled !== undefined ||
        ib.sideDepthCm !== undefined ||
        ib.sideHeightMode !== undefined;

      if (ib.enabled !== undefined) {
        updates.enabled = Boolean(ib.enabled);
      } else if (hasAnySubField) {
        updates.enabled = true;
      }

      const hasDecorativeOnlyOption =
        ib.decorativeTexture !== undefined ||
        ib.grainDirection !== undefined ||
        ib.sidesEnabled !== undefined ||
        ib.sideLeftEnabled !== undefined ||
        ib.sideRightEnabled !== undefined ||
        ib.sideDepthCm !== undefined ||
        ib.sideHeightMode !== undefined;

      if (ib.materialType === 'decorative' || ib.materialType === 'countertop') {
        updates.materialType = ib.materialType;
      } else if (hasDecorativeOnlyOption && latestSt.islandBackConfig.materialType === 'countertop') {
        updates.materialType = 'decorative';
      }

      const effectiveMaterialType = updates.materialType ?? latestSt.islandBackConfig.materialType;
      let resolvedTexName: string | null = null;

      if (effectiveMaterialType === 'countertop') {
        updates.heightMode = 'to_floor';
        if (ib.heightMode === 'with_socle') {
          warnings.push(
            'Por regla técnica, la placa trasera de isla en material de cubierta (piedra/cuarzo) llega obligatoriamente hasta el piso sin zócalo.'
          );
        }
        if (ib.sidesEnabled === true) {
          warnings.push(
            'Los costados laterales decorativos de la placa trasera aplican solo en modo Decorativo (melamina/HPL); para costados en piedra usa cascadas laterales de cubierta.'
          );
        }
        if (!latestSt.countertopConfig.enabled) {
          latestSt.setCountertopConfig({ enabled: true });
        }
      } else {
        if (ib.decorativeTexture !== undefined && ib.decorativeTexture.trim()) {
          const q = ib.decorativeTexture.trim().toLowerCase();
          if (q === 'doors' || q === 'puertas' || q === 'same' || q === 'island' || q === 'isla') {
            const refIsland = latestSt.cabinets.find((c) => c.type === 'island');
            if (refIsland?.doorColor) {
              updates.decorativeColor = refIsland.doorColor;
              updates.decorativeMaterial = refIsland.doorMaterial === 'hpl' ? 'hpl' : 'melamina';
              resolvedTexName = 'igual a frentes de isla';
            }
          } else {
            const ribbedMatch = resolveApprovedRibbedCladding(ib.decorativeTexture, true);
            if (ribbedMatch) {
              updates.decorativeColor = ribbedMatch.cladding.url;
              updates.decorativeMaterial = 'melamina';
              updates.grainDirection = 'vertical';
              resolvedTexName = `${ribbedMatch.cladding.name} (Ripado Vertical)`;
              if (ib.grainDirection === 'horizontal') {
                warnings.push(
                  'El revestimiento ripado en la placa exterior de la isla/península se instala exclusivamente en sentido vertical.'
                );
              }
            } else {
              const resolvedTex = resolveApprovedTexture(ib.decorativeTexture);
              updates.decorativeColor = resolvedTex.texture.url;
              updates.decorativeMaterial = resolvedTex.texture.material;
              resolvedTexName = resolvedTex.texture.name;
              if (resolvedTex.wasFallback) {
                adaptations.push(
                  `Terminación de placa trasera de isla "${ib.decorativeTexture}" adaptada a ${resolvedTex.texture.name}`
                );
              }
            }
          }
        }

        if (ib.heightMode === 'to_floor' || ib.heightMode === 'with_socle') {
          updates.heightMode = ib.heightMode;
          if (ib.heightMode === 'with_socle') {
            latestSt.setShowSocle(true);
          }
        }

        if (
          (ib.grainDirection === 'vertical' || ib.grainDirection === 'horizontal') &&
          !updates.grainDirection
        ) {
          updates.grainDirection = ib.grainDirection;
        }

        if (ib.sidesEnabled !== undefined) {
          updates.sidesEnabled = Boolean(ib.sidesEnabled);
        } else if (
          ib.sideLeftEnabled === true ||
          ib.sideRightEnabled === true ||
          ib.sideDepthCm !== undefined ||
          ib.sideHeightMode !== undefined
        ) {
          updates.sidesEnabled = true;
        }

        if (ib.sideLeftEnabled !== undefined) {
          updates.sideLeftEnabled = Boolean(ib.sideLeftEnabled);
        }
        if (ib.sideRightEnabled !== undefined) {
          updates.sideRightEnabled = Boolean(ib.sideRightEnabled);
        }

        if (ib.sideDepthCm !== undefined && Number.isFinite(Number(ib.sideDepthCm))) {
          const islandCabs = latestSt.cabinets.filter((c) => c.type === 'island');
          const islandDepths = islandCabs.map((c) => Number(c.depth) || 60);
          const minDepth = islandDepths.length > 0 ? Math.min(...islandDepths) : 60;
          const maxCabDepth = islandDepths.length > 0 ? Math.max(...islandDepths) : 60;
          const runOverrides = latestSt.countertopConfig.runOverrides;
          const runBackOverride = runOverrides
            ? Object.keys(runOverrides)
                .filter((runId) => runId.startsWith('ISL-'))
                .map((runId) => runOverrides[runId]?.overhangBackCm)
                .find((val): val is number => val !== undefined)
            : undefined;
          const overhang =
            runBackOverride ??
            latestSt.countertopConfig.islandOverhangBackCm ??
            latestSt.countertopConfig.islandOverhangCm ??
            30;
          const maxDepth = maxCabDepth + overhang;
          updates.sideDepthCm = Math.round(clamp(Number(ib.sideDepthCm), minDepth, maxDepth));
        }

        if (ib.sideHeightMode === 'to_floor' || ib.sideHeightMode === 'with_socle') {
          updates.sideHeightMode = ib.sideHeightMode;
        }
      }

      if (Object.keys(updates).length > 0) {
        useKitchenStore.getState().setIslandBackConfig(updates);
        const finalIb = useKitchenStore.getState().islandBackConfig;
        const details: string[] = [];

        if (finalIb.materialType === 'countertop') {
          const stNow = useKitchenStore.getState();
          const prod =
            stNow.qstoneCatalog.find((p) => p.id === stNow.countertopConfig.selectedProductId) ||
            stNow.qstoneCatalog[0];
          details.push(`Piedra Cubierta (${prod?.name || 'sincronizada'})`);
          details.push('hasta el piso');
        } else {
          details.push(
            resolvedTexName
              ? `Decorativo ${resolvedTexName} (${finalIb.decorativeMaterial.toUpperCase()})`
              : `Decorativo (${finalIb.decorativeMaterial.toUpperCase()})`
          );
          details.push(finalIb.heightMode === 'with_socle' ? 'con zócalo' : 'hasta el piso');
          if (ib.grainDirection) {
            details.push(`veta ${finalIb.grainDirection === 'horizontal' ? 'horizontal' : 'vertical'}`);
          }
          if (
            ib.sidesEnabled !== undefined ||
            ib.sideLeftEnabled !== undefined ||
            ib.sideRightEnabled !== undefined ||
            ib.sideDepthCm !== undefined ||
            ib.sideHeightMode !== undefined
          ) {
            if (finalIb.sidesEnabled) {
              const sidesList: string[] = [];
              if (finalIb.sideLeftEnabled !== false) sidesList.push('izquierdo');
              if (finalIb.sideRightEnabled !== false) sidesList.push('derecho');
              const sidesDesc = sidesList.length > 0 ? sidesList.join(' y ') : 'ninguno';
              details.push(`costados laterales (${sidesDesc}, prof. ${finalIb.sideDepthCm ?? 60} cm)`);
            } else {
              details.push('sin costados laterales');
            }
          }
        }

        appliedSummary.push(`Placa trasera exterior de isla: ${details.join(' · ')}`);
      }
    }
  }

  if (desiredGola) {
    useKitchenStore.getState().setGolaSystem(desiredGola);
    if (desiredGola !== 'none') {
      useKitchenStore.getState().setHandleConfig({ model: 'none', finish: 'negro', lengthMm: 0, orientation: 'auto' });
      appliedSummary.push(`Apertura: Perfil Gola ${desiredGola === 'black' ? 'Negro' : 'Aluminio'}`);
    }
  }

  if (finishes.handle && (!desiredGola || desiredGola === 'none')) {
    const resolvedHandle = resolveHandleConfig(finishes.handle);
    useKitchenStore.getState().setHandleConfig(resolvedHandle);
    appliedSummary.push(`Tirador: ${resolvedHandle.model} (${resolvedHandle.finish})`);
  }

  const latestStore = useKitchenStore.getState();
  const explicitSinkRemoval = finishes.sinkModel === 'none' || finishes.sinkCabinetId === null;
  const hasSinkRequest =
    (Boolean(finishes.sinkModel) && finishes.sinkModel !== 'none') ||
    (typeof finishes.sinkCabinetId === 'string' && finishes.sinkCabinetId.trim().length > 0);
  const explicitCooktopRemoval = finishes.cooktopModel === 'none' || finishes.cooktopCabinetId === null;
  const hasCooktopRequest =
    (Boolean(finishes.cooktopModel) && finishes.cooktopModel !== 'none') ||
    (typeof finishes.cooktopCabinetId === 'string' && finishes.cooktopCabinetId.trim().length > 0);

  if (explicitSinkRemoval) {
    latestStore.setCountertopSink('none');
    appliedSummary.push('Lavaplatos retirado de la cubierta');
  } else if (hasSinkRequest) {
    const requestedSinkModel: SinkModelId =
      finishes.sinkModel && finishes.sinkModel !== 'none'
        ? finishes.sinkModel
        : latestStore.countertopConfig.sinkModel !== 'none'
        ? latestStore.countertopConfig.sinkModel
        : 'alfa_onec_3018';
    const explicitSinkCabId =
      typeof finishes.sinkCabinetId === 'string' && finishes.sinkCabinetId.trim()
        ? finishes.sinkCabinetId.trim()
        : sinkCabinetId;

    const targetSinkCab = explicitSinkCabId
      ? latestStore.cabinets.find((c) => c.id === explicitSinkCabId)
      : latestStore.cabinets.find(
          (c) =>
            c.id !== latestStore.countertopConfig.cooktopCabinetId &&
            latestStore.validateCabinetForSink(c, requestedSinkModel).valid
        ) ||
        (requestedSinkModel === 'alfa_twoc_f5858a'
          ? latestStore.cabinets.find(
              (c) =>
                c.id !== latestStore.countertopConfig.cooktopCabinetId &&
                latestStore.validateCabinetForSink(c, 'alfa_onec_3018').valid
            )
          : undefined);

    if (!targetSinkCab) {
      if (finishes.sinkCabinetId) {
        warnings.push(`No se encontró el módulo indicado (${finishes.sinkCabinetId}) para asignar el lavaplatos.`);
      }
    } else {
      const cooktopMovingAway =
        explicitCooktopRemoval ||
        (typeof finishes.cooktopCabinetId === 'string' &&
          finishes.cooktopCabinetId.trim().length > 0 &&
          finishes.cooktopCabinetId.trim() !== targetSinkCab.id);
      if (targetSinkCab.id === latestStore.countertopConfig.cooktopCabinetId) {
        if (cooktopMovingAway) {
          latestStore.setCountertopCooktop('none');
        } else {
          warnings.push('No se puede instalar el lavaplatos en el mismo módulo donde está la encimera.');
        }
      }

      const freshForSink = useKitchenStore.getState();
      if (targetSinkCab.id !== freshForSink.countertopConfig.cooktopCabinetId) {
        const check = freshForSink.validateCabinetForSink(targetSinkCab, requestedSinkModel);
        if (check.valid) {
          freshForSink.setCountertopSink(requestedSinkModel, targetSinkCab.id);
          appliedSummary.push(
            `Lavaplatos: ${requestedSinkModel === 'alfa_twoc_f5858a' ? 'ALFA 2 tinas' : 'ALFA 1 tina'}${
              finishes.sinkCabinetId ? ` en ${getCabinetLabel(targetSinkCab, 0)}` : ''
            }`
          );
        } else if (
          requestedSinkModel === 'alfa_twoc_f5858a' &&
          freshForSink.validateCabinetForSink(targetSinkCab, 'alfa_onec_3018').valid
        ) {
          freshForSink.setCountertopSink('alfa_onec_3018', targetSinkCab.id);
          adaptations.push('Lavaplatos ajustado a ALFA 1 tina por ancho disponible del módulo lavaplatos (80 cm).');
        } else if (finishes.sinkCabinetId) {
          warnings.push(
            check.reason || `El módulo ${getCabinetLabel(targetSinkCab, 0)} no es compatible con el lavaplatos solicitado.`
          );
        }
      }
    }
  }

  const latestAfterSink = useKitchenStore.getState();
  if (explicitCooktopRemoval) {
    latestAfterSink.setCountertopCooktop('none');
    appliedSummary.push('Encimera retirada de la cubierta');
  } else if (hasCooktopRequest) {
    const requestedCooktopModel: CooktopModelId =
      finishes.cooktopModel && finishes.cooktopModel !== 'none'
        ? finishes.cooktopModel
        : latestAfterSink.countertopConfig.cooktopModel !== 'none'
        ? latestAfterSink.countertopConfig.cooktopModel
        : 'fdv_design_60';
    const explicitCookCabId =
      typeof finishes.cooktopCabinetId === 'string' && finishes.cooktopCabinetId.trim()
        ? finishes.cooktopCabinetId.trim()
        : cooktopCabinetId;

    const targetCookCab = explicitCookCabId
      ? latestAfterSink.cabinets.find((c) => c.id === explicitCookCabId)
      : latestAfterSink.cabinets.find(
          (c) =>
            c.id !== latestAfterSink.countertopConfig.sinkCabinetId &&
            latestAfterSink.validateCabinetForCooktop(c, requestedCooktopModel).valid
        ) ||
        (requestedCooktopModel === 'fdv_design_90'
          ? latestAfterSink.cabinets.find(
              (c) =>
                c.id !== latestAfterSink.countertopConfig.sinkCabinetId &&
                latestAfterSink.validateCabinetForCooktop(c, 'fdv_design_60').valid
            )
          : undefined);

    if (!targetCookCab) {
      if (finishes.cooktopCabinetId) {
        warnings.push(`No se encontró el módulo indicado (${finishes.cooktopCabinetId}) para asignar la encimera.`);
      }
    } else if (targetCookCab.id === latestAfterSink.countertopConfig.sinkCabinetId) {
      warnings.push('No se puede instalar la encimera en el mismo módulo donde está el lavaplatos.');
    } else {
      const check = latestAfterSink.validateCabinetForCooktop(targetCookCab, requestedCooktopModel);
      if (check.valid) {
        latestAfterSink.setCountertopCooktop(requestedCooktopModel, targetCookCab.id);
        appliedSummary.push(
          `Encimera: ${requestedCooktopModel === 'fdv_design_90' ? 'FDV 90 (5 platos)' : 'FDV 60 (4 platos)'}${
            finishes.cooktopCabinetId ? ` en ${getCabinetLabel(targetCookCab, 0)}` : ''
          }`
        );
      } else if (
        requestedCooktopModel === 'fdv_design_90' &&
        latestAfterSink.validateCabinetForCooktop(targetCookCab, 'fdv_design_60').valid
      ) {
        latestAfterSink.setCountertopCooktop('fdv_design_60', targetCookCab.id);
        adaptations.push('Encimera ajustada a FDV 60 (4 platos) por ancho disponible del módulo.');
      } else if (finishes.cooktopCabinetId) {
        warnings.push(
          check.reason || `El módulo ${getCabinetLabel(targetCookCab, 0)} no es compatible con la encimera solicitada.`
        );
      }
    }
  }
}

function snapNearOrthogonalSegment(
  sx: number,
  sy: number,
  ex: number,
  ey: number,
  maxTiltDeg = 15
): { sx: number; sy: number; ex: number; ey: number } {
  const dx = ex - sx;
  const dy = ey - sy;
  const len = Math.hypot(dx, dy);
  if (len < 1e-3) return { sx, sy, ex, ey };
  const tanLimit = Math.tan((maxTiltDeg * Math.PI) / 180);
  if (Math.abs(dy) <= Math.abs(dx) * tanLimit) {
    const midY = Math.round(((sy + ey) / 2) * 10) / 10;
    return { sx, sy: midY, ex, ey: midY };
  }
  if (Math.abs(dx) <= Math.abs(dy) * tanLimit) {
    const midX = Math.round(((sx + ex) / 2) * 10) / 10;
    return { sx: midX, sy, ex: midX, ey };
  }
  return { sx, sy, ex, ey };
}

function isNearOrthogonalPolygon(vertices: RoomVertex[], maxTiltDeg = 12): boolean {
  const n = vertices.length;
  if (n < 3) return false;
  const tanLimit = Math.tan((maxTiltDeg * Math.PI) / 180);
  for (let i = 0; i < n; i++) {
    const a = vertices[i];
    const b = vertices[(i + 1) % n];
    const absDx = Math.abs(b.x - a.x);
    const absDy = Math.abs(b.y - a.y);
    if (absDx < 1 && absDy < 1) continue;
    const isNearH = absDy <= absDx * tanLimit;
    const isNearV = absDx <= absDy * tanLimit;
    if (!isNearH && !isNearV) return false;
  }
  return true;
}

export function executeFloorPlanAction(plan: AiFloorPlanAction): AiExecutionReport {
  const appliedSummary: string[] = [];
  const warnings: string[] = [];
  const adaptations: string[] = [];

  const shapeType: RoomShapeType = VALID_SHAPES.includes(plan.shapeType) ? plan.shapeType : 'rectangular';
  const wallHeight = clamp(Number(plan.wallHeightCm) || 250, 210, 400);
  const wallThickness = clamp(Number(plan.wallThicknessCm) || 20, 10, 40);

  let vertices: RoomVertex[] = [];
  let shiftX = 0;
  let shiftY = 0;

  if (Array.isArray(plan.vertices) && plan.vertices.length >= 3) {
    // Eliminar únicamente vértices consecutivos duplicados (< 1 cm) para preservar el etiquetado A, B, C...
    const dedupedRaw: RoomVertex[] = [];
    for (const v of plan.vertices) {
      const rx = Math.round((Number(v?.x) || 0) * 10) / 10;
      const ry = Math.round((Number(v?.y) || 0) * 10) / 10;
      const prev = dedupedRaw[dedupedRaw.length - 1];
      if (prev && Math.hypot(rx - prev.x, ry - prev.y) < 1) continue;
      dedupedRaw.push({ id: `v${dedupedRaw.length + 1}`, x: rx, y: ry });
    }
    if (
      dedupedRaw.length > 3 &&
      Math.hypot(
        dedupedRaw[0].x - dedupedRaw[dedupedRaw.length - 1].x,
        dedupedRaw[0].y - dedupedRaw[dedupedRaw.length - 1].y
      ) < 1
    ) {
      dedupedRaw.pop();
    }

    const rawVertices =
      dedupedRaw.length >= 3
        ? dedupedRaw
        : plan.vertices.map((v, idx) => ({
            id: `v${idx + 1}`,
            x: Math.round((Number(v?.x) || 0) * 10) / 10,
            y: Math.round((Number(v?.y) || 0) * 10) / 10,
          }));

    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const rv of rawVertices) {
      if (rv.x < minX) minX = rv.x;
      if (rv.x > maxX) maxX = rv.x;
      if (rv.y < minY) minY = rv.y;
      if (rv.y > maxY) maxY = rv.y;
    }
    shiftX = (minX + maxX) / 2;
    shiftY = (minY + maxY) / 2;

    vertices = centerVertices(rawVertices);
    if (plan.orthogonalize !== false && shapeType !== 'five_corners') {
      if (shapeType !== 'freeform' || isNearOrthogonalPolygon(vertices, 12)) {
        const ortho = orthogonalizePolygon(vertices, 1);
        if (ortho.length >= 3 && calculatePolygonArea(ortho) >= 1.5) {
          // Sincronizar shiftX/shiftY con cualquier corrección de centro producida por orthogonalizePolygon
          let oMinX = Infinity, oMaxX = -Infinity, oMinY = Infinity, oMaxY = -Infinity;
          for (const ov of ortho) {
            if (ov.x < oMinX) oMinX = ov.x;
            if (ov.x > oMaxX) oMaxX = ov.x;
            if (ov.y < oMinY) oMinY = ov.y;
            if (ov.y > oMaxY) oMaxY = ov.y;
          }
          const avgDeltaX =
            ortho.reduce((acc, ov, idx) => acc + (rawVertices[idx] ? rawVertices[idx].x - ov.x : 0), 0) /
            ortho.length;
          const avgDeltaY =
            ortho.reduce((acc, ov, idx) => acc + (rawVertices[idx] ? rawVertices[idx].y - ov.y : 0), 0) /
            ortho.length;
          if (Number.isFinite(avgDeltaX) && Number.isFinite(avgDeltaY)) {
            shiftX = avgDeltaX + (oMinX + oMaxX) / 2;
            shiftY = avgDeltaY + (oMinY + oMaxY) / 2;
          }
          vertices = ortho;
        }
      }
    }
  } else if (shapeType === 'rectangular' && (plan.widthCm || plan.depthCm)) {
    const w = clamp(Number(plan.widthCm) || 400, 160, 3000);
    const d = clamp(Number(plan.depthCm) || 320, 160, 3000);
    vertices = [
      { id: 'v1', x: -w / 2, y: -d / 2 },
      { id: 'v2', x: w / 2, y: -d / 2 },
      { id: 'v3', x: w / 2, y: d / 2 },
      { id: 'v4', x: -w / 2, y: d / 2 },
    ];
  } else {
    vertices = getPresetRoomVertices(shapeType);
    warnings.push('No se recibieron vértices exactos del plano; se cargó la plantilla base para ajuste manual.');
  }

  const area = calculatePolygonArea(vertices);
  if (area < 1.5) {
    vertices = getPresetRoomVertices('rectangular');
    shiftX = 0;
    shiftY = 0;
    warnings.push('Las dimensiones interpretadas resultaban demasiado pequeñas; se aplicó un recinto estándar de respaldo.');
  }

  const centeredFinalVertices = centerVertices(vertices);
  let roomMinX = Infinity, roomMaxX = -Infinity, roomMinY = Infinity, roomMaxY = -Infinity;
  for (const fv of centeredFinalVertices) {
    if (fv.x < roomMinX) roomMinX = fv.x;
    if (fv.x > roomMaxX) roomMaxX = fv.x;
    if (fv.y < roomMinY) roomMinY = fv.y;
    if (fv.y > roomMaxY) roomMaxY = fv.y;
  }

  // Patios interiores 100% encerrados (huecos reales del piso poligonal)
  const courtyardPolys: RoomVertex[][] = [];
  const courtyardNames: string[] = [];
  if (Array.isArray(plan.courtyards) && plan.courtyards.length > 0) {
    plan.courtyards.forEach((cy, cIdx) => {
      if (!Array.isArray(cy?.vertices) || cy.vertices.length < 3) return;
      const poly: RoomVertex[] = cy.vertices.map((v, vIdx) => ({
        id: `cy${cIdx + 1}_v${vIdx + 1}`,
        x: Math.round(((Number(v.x) || 0) - shiftX) * 10) / 10,
        y: Math.round(((Number(v.y) || 0) - shiftY) * 10) / 10,
      }));
      if (calculatePolygonArea(poly) >= 0.4) {
        courtyardPolys.push(poly);
        courtyardNames.push((cy.name || `Patio Interior ${cIdx + 1}`).trim());
      }
    });
  }

  const finalRoomConfig: RoomConfig = {
    type: shapeType,
    wallHeight,
    wallThickness,
    vertices: centeredFinalVertices,
    ...(courtyardPolys.length > 0 ? { courtyards: courtyardPolys } : {}),
  };

  const openWallSet = new Set(
    (plan.openWallLabels || []).map((lbl) =>
      String(lbl || '')
        .trim()
        .toUpperCase()
        .replace(/^MURO\s*/i, '')
        .replace(/^PARED\s*/i, '')
        .replace(/^WALL\s*/i, '')
    )
  );
  const allPerimeterWalls: WallType[] = generateWallsFromRoom(finalRoomConfig);
  const generatedWalls: WallType[] =
    openWallSet.size > 0
      ? allPerimeterWalls.filter((_, idx) => !openWallSet.has(getWallLabel(idx).toUpperCase()))
      : allPerimeterWalls;

  const hasOverlappingWall = (sx: number, sy: number, ex: number, ey: number, list: WallType[]) => {
    const midX = (sx + ex) / 2;
    const midY = (sy + ey) / 2;
    const len = Math.hypot(ex - sx, ey - sy);
    if (len < 20) return true;
    const ux = (ex - sx) / len;
    const uy = (ey - sy) / len;
    return list.some((w) => {
      const wLen = Math.hypot(w.end[0] - w.start[0], w.end[1] - w.start[1]);
      if (wLen < 10) return false;
      const wUx = (w.end[0] - w.start[0]) / wLen;
      const wUy = (w.end[1] - w.start[1]) / wLen;
      if (Math.abs(ux * wUx + uy * wUy) < 0.92) return false;
      const distLine = Math.abs((midX - w.start[0]) * -wUy + (midY - w.start[1]) * wUx);
      if (distLine > 18) return false;
      const projMid = (midX - w.start[0]) * wUx + (midY - w.start[1]) * wUy;
      return projMid >= -15 && projMid <= wLen + 15;
    });
  };

  // Tabiques / muros divisorios interiores (para plantas completas de casa o departamentos)
  const interiorWalls: WallType[] = [];
  if (Array.isArray(plan.interiorWalls) && plan.interiorWalls.length > 0) {
    const usedLabels = new Set<string>();
    plan.interiorWalls.forEach((iw, idx) => {
      if (!iw?.start || !iw?.end) return;
      let sx = Math.round(((Number(iw.start.x) || 0) - shiftX) * 10) / 10;
      let sy = Math.round(((Number(iw.start.y) || 0) - shiftY) * 10) / 10;
      let ex = Math.round(((Number(iw.end.x) || 0) - shiftX) * 10) / 10;
      let ey = Math.round(((Number(iw.end.y) || 0) - shiftY) * 10) / 10;

      // Enderezar tabiques casi ortogonales (evita muros levemente inclinados o diagonales accidentales)
      if (plan.orthogonalize !== false) {
        const snapped = snapNearOrthogonalSegment(sx, sy, ex, ey, 15);
        sx = snapped.sx;
        sy = snapped.sy;
        ex = snapped.ex;
        ey = snapped.ey;
      }

      const segLen = Math.hypot(ex - sx, ey - sy);
      if (segLen < 20) return;

      // Descartar tabiques cuyo punto medio caiga claramente fuera de la envolvente de la planta
      const midX = (sx + ex) / 2;
      const midY = (sy + ey) / 2;
      if (
        midX < roomMinX - 40 ||
        midX > roomMaxX + 40 ||
        midY < roomMinY - 40 ||
        midY > roomMaxY + 40
      ) {
        return;
      }

      // Evitar duplicar exactamente un muro perimetral u otro tabique ya trazado
      if (hasOverlappingWall(sx, sy, ex, ey, [...generatedWalls, ...interiorWalls])) {
        return;
      }

      const rawLabel = (iw.label || `T${idx + 1}`).trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
      let label = /^T\d+$/.test(rawLabel) ? rawLabel : `T${idx + 1}`;
      while (usedLabels.has(label)) {
        label = `T${interiorWalls.length + 1}`;
      }
      usedLabels.add(label);

      interiorWalls.push({
        id: `wall_interior_${label}`,
        start: [sx, sy],
        end: [ex, ey],
        thickness: clamp(Number(iw.thicknessCm) || 12, 8, 30),
        height: clamp(Number(iw.heightCm) || wallHeight, 100, wallHeight),
        isInterior: true,
      });
    });
  }

  // Si un patio interior cerrado solicita muros de contorno y no existen aún en interiorWalls, agregarlos sin duplicar
  if (Array.isArray(plan.courtyards) && courtyardPolys.length > 0) {
    let nextInteriorNum = interiorWalls.length + 1;
    courtyardPolys.forEach((poly, cIdx) => {
      const spec = plan.courtyards?.[cIdx];
      if (spec?.addPerimeterWalls === false) return;
      const thick = clamp(Number(spec?.thicknessCm) || 15, 8, 30);
      for (let i = 0; i < poly.length; i++) {
        const a = poly[i];
        const b = poly[(i + 1) % poly.length];
        if (hasOverlappingWall(a.x, a.y, b.x, b.y, [...generatedWalls, ...interiorWalls])) {
          continue;
        }
        interiorWalls.push({
          id: `wall_interior_T${nextInteriorNum++}`,
          start: [a.x, a.y],
          end: [b.x, b.y],
          thickness: thick,
          height: wallHeight,
          isInterior: true,
        });
      }
    });
  }

  const allWalls: WallType[] = [...generatedWalls, ...interiorWalls];
  const roomPoly: [number, number][] = finalRoomConfig.vertices.map((v) => [v.x, v.y]);

  // Zonas detectadas en planta completa (trasladadas con el mismo desplazamiento del perímetro)
  const normalizedZones: AiFloorPlanZone[] = [];
  if (Array.isArray(plan.zones) && plan.zones.length > 0) {
    for (const z of plan.zones) {
      if (!z?.name || !z?.center) continue;
      const cx = Math.round(((Number(z.center.x) || 0) - shiftX) * 10) / 10;
      const cy = Math.round(((Number(z.center.y) || 0) - shiftY) * 10) / 10;
      const bounds = z.bounds
        ? {
            minX: Math.round(((Number(z.bounds.minX) || 0) - shiftX) * 10) / 10,
            maxX: Math.round(((Number(z.bounds.maxX) || 0) - shiftX) * 10) / 10,
            minY: Math.round(((Number(z.bounds.minY) || 0) - shiftY) * 10) / 10,
            maxY: Math.round(((Number(z.bounds.maxY) || 0) - shiftY) * 10) / 10,
          }
        : undefined;
      normalizedZones.push({
        name: z.name.trim(),
        type: z.type || 'other',
        center: { x: cx, y: cy },
        ...(bounds ? { bounds } : {}),
        ...(Array.isArray(z.wallLabels) && z.wallLabels.length > 0 ? { wallLabels: z.wallLabels } : {}),
      });
    }
  }
  courtyardPolys.forEach((poly, idx) => {
    const cyName = courtyardNames[idx] || `Patio Interior ${idx + 1}`;
    const alreadyDeclared = normalizedZones.some(
      (z) => z.type === 'courtyard' || z.type === 'patio' || z.name.toLowerCase() === cyName.toLowerCase()
    );
    if (!alreadyDeclared) {
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (const p of poly) {
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.y > maxY) maxY = p.y;
      }
      normalizedZones.push({
        name: cyName,
        type: 'courtyard',
        center: { x: Math.round((minX + maxX) / 2), y: Math.round((minY + maxY) / 2) },
        bounds: { minX, maxX, minY, maxY },
      });
    }
  });
  setAiDetectedZones(normalizedZones);

  const newArchElements: ArchitecturalElement[] = [];
  for (const op of plan.openings || []) {
    const found = findWallByLabel(allWalls, op.wallLabel);
    if (!found) continue;
    const created = createArchitecturalElementOnWall(found.wall, op, found.wall.height || wallHeight);
    if (created) newArchElements.push(created);
  }

  const newMepPoints = buildMepPointsOnWalls(plan.mepPoints || [], allWalls, roomPoly);

  const prevState = useKitchenStore.getState();
  const snapshot = {
    cabinets: JSON.parse(JSON.stringify(prevState.cabinets)),
    architecturalElements: JSON.parse(JSON.stringify(prevState.architecturalElements)),
    showSocle: prevState.showSocle,
    socleFinish: prevState.socleFinish,
    socleHeight: prevState.socleHeight || 10,
    golaSystem: prevState.golaSystem,
    countertopConfig: JSON.parse(JSON.stringify(prevState.countertopConfig)),
    islandBackConfig: JSON.parse(JSON.stringify(prevState.islandBackConfig)),
    mepPoints: JSON.parse(JSON.stringify(prevState.mepPoints)),
    handleConfig: JSON.parse(JSON.stringify(prevState.handleConfig)),
  };

  useKitchenStore.setState({
    history: [snapshot, ...(prevState.history || []).slice(0, 29)],
    future: [],
    roomConfig: finalRoomConfig,
    walls: allWalls,
    architecturalElements: newArchElements,
    mepPoints: newMepPoints,
    cabinets: plan.clearExistingCabinets !== false ? [] : prevState.cabinets,
    activeCabinetId: null,
    activeArchElementId: null,
    activeWallId: null,
    showMep: newMepPoints.length > 0 ? true : prevState.showMep,
  });

  const outerArea = calculatePolygonArea(finalRoomConfig.vertices);
  const courtyardsArea = courtyardPolys.reduce((acc, poly) => acc + calculatePolygonArea(poly), 0);
  const finalArea = Math.max(0, Number((outerArea - courtyardsArea).toFixed(2)));
  appliedSummary.push(
    `Planta ${shapeType} (${finalArea.toFixed(1)} m² útiles, altura ${wallHeight} cm, ${generatedWalls.length} muros perimetrales${
      interiorWalls.length > 0 ? ` + ${interiorWalls.length} tabiques interiores` : ''
    }${openWallSet.size > 0 ? `, ${openWallSet.size} borde(s) abierto(s)` : ''}${
      courtyardPolys.length > 0 ? `, ${courtyardPolys.length} patio(s) interior(es) descontado(s)` : ''
    })`
  );
  if (normalizedZones.length > 0) {
    appliedSummary.push(`Zonas detectadas (${normalizedZones.length}): ${normalizedZones.map((z) => z.name).join(', ')}`);
  }
  if (newArchElements.length > 0) {
    const doors = newArchElements.filter((e) => e.type === 'door').length;
    const windows = newArchElements.filter((e) => e.type === 'window').length;
    const pillars = newArchElements.filter((e) => e.type === 'pillar').length;
    appliedSummary.push(
      `Aberturas: ${[doors ? `${doors} puerta(s)` : '', windows ? `${windows} ventana(s)` : '', pillars ? `${pillars} pilar(es)` : ''].filter(Boolean).join(', ')}`
    );
  }
  if (newMepPoints.length > 0) {
    appliedSummary.push(`Conexiones MEP ubicadas: ${newMepPoints.length} punto(s)`);
  }

  return {
    success: true,
    appliedSummary,
    warnings,
    adaptations,
    mepClashesCount: 0,
  };
}

/**
 * Calcula un rectángulo interior REALMENTE libre y ergonómico para instalar la isla,
 * descontando todos los muebles en todos los muros (A, B, C, D...), puertas de acceso
 * y pasillos normativos (>=105cm frente a muebles/electrodomésticos y >=90cm frente a muros libres).
 */
function placeErgonomicIsland(
  islandSpec: AiIslandSpec,
  placedCabinets: CabinetType[],
  walls: WallType[],
  roomPoly: [number, number][],
  archElements: ArchitecturalElement[],
  wallThickness: number,
  islandTex: { url: string; material: 'melamina' | 'hpl' },
  wallTex: { url: string; material: 'melamina' | 'hpl' },
  structTex: { url: string; material: 'melamina' | 'hpl' },
  appliedSummary: string[],
  warnings: string[],
  adaptations: string[]
): { sinkCabId: string | null; cooktopCabId: string | null; placedCount: number } {
  let sinkCabId: string | null = null;
  let cooktopCabId: string | null = null;

  const islandDepth = clamp(Number(islandSpec.depthCm) || 80, 60, 105);
  const rawItems = islandSpec.modules.map((m) => {
    const resolved = resolveApprovedModuleTool(m.tool);
    const dims = enforceCatalogDimensions(
      resolved.entry,
      m.widthCm,
      80,
      islandDepth,
      250,
      adaptations
    );
    return { item: m, resolved, width: dims.width };
  });

  if (rawItems.length === 0) {
    return { sinkCabId, cooktopCabId, placedCount: 0 };
  }

  // 1. Límites interiores reales del recinto
  let roomMinX = Infinity, roomMaxX = -Infinity, roomMinZ = Infinity, roomMaxZ = -Infinity;
  for (const [vx, vz] of roomPoly) {
    if (vx < roomMinX) roomMinX = vx;
    if (vx > roomMaxX) roomMaxX = vx;
    if (vz < roomMinZ) roomMinZ = vz;
    if (vz > roomMaxZ) roomMaxZ = vz;
  }
  const halfWall = wallThickness / 2;
  const innerMinX = roomMinX + halfWall;
  const innerMaxX = roomMaxX - halfWall;
  const innerMinZ = roomMinZ + halfWall;
  const innerMaxZ = roomMaxZ - halfWall;

  // 2. Descontar todos los muebles de muro ya colocados + pasillo de trabajo ergonómico (105 cm mínimo, 115 cm frente a refri/horno)
  const PASS_EMPTY_WALL = 90;
  const PASS_WORK_RUN = 105;
  const PASS_APPLIANCE = 115;

  let freeMinX = innerMinX + PASS_EMPTY_WALL;
  let freeMaxX = innerMaxX - PASS_EMPTY_WALL;
  let freeMinZ = innerMinZ + PASS_EMPTY_WALL;
  let freeMaxZ = innerMaxZ - PASS_EMPTY_WALL;

  // Contar longitud de trabajo por orientación para elegir la cara principal hacia donde debe mirar la isla
  let workScoreNorth = 0; // Wall A (-Z), muebles miran hacia +Z
  let workScoreSouth = 0; // Wall C (+Z), muebles miran hacia -Z
  let workScoreEast = 0;  // Wall B (+X), muebles miran hacia -X
  let workScoreWest = 0;  // Wall D (-X), muebles miran hacia +X

  for (const cab of placedCabinets) {
    if (cab.type === 'island' || cab.type === 'wall' || cab.variant === 'deco_hood' || isFreeFloorDecoration(cab)) continue;
    const box = getThreeCabinetBox2D(cab);
    const [fX, fZ] = getThreeFrontVector(cab.rotation || 0);
    const isHeavyAppliance =
      cab.variant === 'deco_fridge' ||
      cab.variant === 'deco_dishwasher' ||
      cab.variant === 'tall_oven_micro' ||
      cab.variant === 'tall_oven_vent';
    const aisle = isHeavyAppliance ? PASS_APPLIANCE : PASS_WORK_RUN;

    let cMinX = Infinity, cMaxX = -Infinity, cMinZ = Infinity, cMaxZ = -Infinity;
    for (const [px, pz] of box.corners) {
      if (px < cMinX) cMinX = px;
      if (px > cMaxX) cMaxX = px;
      if (pz < cMinZ) cMinZ = pz;
      if (pz > cMaxZ) cMaxZ = pz;
    }

    if (fZ > 0.7) {
      // Mueble en muro norte (-Z) mirando hacia +Z
      freeMinZ = Math.max(freeMinZ, cMaxZ + aisle);
      workScoreNorth += cab.width;
    } else if (fZ < -0.7) {
      // Mueble en muro sur (+Z) mirando hacia -Z
      freeMaxZ = Math.min(freeMaxZ, cMinZ - aisle);
      workScoreSouth += cab.width;
    } else if (fX < -0.7) {
      // Mueble en muro este (+X) mirando hacia -X
      freeMaxX = Math.min(freeMaxX, cMinX - aisle);
      workScoreEast += cab.width;
    } else if (fX > 0.7) {
      // Mueble en muro oeste (-X) mirando hacia +X
      freeMinX = Math.max(freeMinX, cMaxX + aisle);
      workScoreWest += cab.width;
    }
  }

  // 3. Descontar puertas de acceso (100 cm de paso libre frente a puertas)
  for (const el of archElements) {
    if (el.type !== 'door') continue;
    const [dx, , dz] = el.position;
    const distNorth = Math.abs(dz - roomMinZ);
    const distSouth = Math.abs(dz - roomMaxZ);
    const distWest = Math.abs(dx - roomMinX);
    const distEast = Math.abs(dx - roomMaxX);
    const minD = Math.min(distNorth, distSouth, distWest, distEast);
    if (minD === distNorth) freeMinZ = Math.max(freeMinZ, innerMinZ + 100);
    else if (minD === distSouth) freeMaxZ = Math.min(freeMaxZ, innerMaxZ - 100);
    else if (minD === distWest) freeMinX = Math.max(freeMinX, innerMinX + 100);
    else freeMaxX = Math.min(freeMaxX, innerMaxX - 100);
  }

  const availX = Math.floor(freeMaxX - freeMinX);
  const availZ = Math.floor(freeMaxZ - freeMinZ);

  // 4. Determinar orientación ergonómica óptima (paralela a la corrida principal, frentes mirando hacia la zona de trabajo)
  const scoreHoriz = Math.max(workScoreNorth, workScoreSouth);
  const scoreVert = Math.max(workScoreEast, workScoreWest);

  const explicitIslandRotDeg =
    islandSpec.rotationDeg !== undefined
      ? normalizeQuarterTurnDegrees(Number(islandSpec.rotationDeg))
      : null;

  const horizRot =
    explicitIslandRotDeg === 0 || explicitIslandRotDeg === 180
      ? (explicitIslandRotDeg * Math.PI) / 180
      : workScoreNorth >= workScoreSouth
      ? Math.PI
      : 0; // rot=PI mira hacia -Z (Muro A)
  const vertRot =
    explicitIslandRotDeg === 90 || explicitIslandRotDeg === 270
      ? (explicitIslandRotDeg * Math.PI) / 180
      : workScoreEast >= workScoreWest
      ? Math.PI / 2
      : -Math.PI / 2; // rot=PI/2 mira hacia +X (Muro B)

  type CandidateOrient = { rot: number; availLen: number; availDep: number; label: string };
  const orientHorizontal: CandidateOrient = { rot: horizRot, availLen: availX, availDep: availZ, label: 'horizontal' };
  const orientVertical: CandidateOrient = { rot: vertRot, availLen: availZ, availDep: availX, label: 'vertical' };

  const orderedOrients: CandidateOrient[] =
    explicitIslandRotDeg === 90 || explicitIslandRotDeg === 270
      ? [orientVertical, orientHorizontal]
      : explicitIslandRotDeg === 0 || explicitIslandRotDeg === 180
      ? [orientHorizontal, orientVertical]
      : islandSpec.orientation === 'parallel_wall_b' || (islandSpec.orientation === undefined && scoreVert > scoreHoriz)
      ? [orientVertical, orientHorizontal]
      : [orientHorizontal, orientVertical];

  let chosenOrient: CandidateOrient | null = null;
  let fittedItems = [...rawItems];

  for (const cand of orderedOrients) {
    if (cand.availDep < islandDepth || cand.availLen < 120) continue;

    // Si todos los módulos caben exactamente, usarlos tal cual
    let totalW = rawItems.reduce((acc, it) => acc + it.width, 0);
    if (totalW <= cand.availLen) {
      chosenOrient = cand;
      fittedItems = [...rawItems];
      break;
    }

    // Si excede un poco, recortar módulos finales opcionales hasta que quepa ergonómicamente (>=120cm)
    const trimmed = [...rawItems];
    while (trimmed.length > 1 && totalW > cand.availLen) {
      const popped = trimmed.pop()!;
      totalW -= popped.width;
    }
    if (totalW <= cand.availLen && totalW >= 120) {
      chosenOrient = cand;
      fittedItems = trimmed;
      adaptations.push(
        `Se ajustó el largo de la isla a ${Math.round(totalW)} cm para respetar pasillos ergonómicos mínimos de 105 cm alrededor.`
      );
      break;
    }
  }

  if (!chosenOrient) {
    warnings.push(
      `No se instaló isla porque el espacio interior libre (${Math.max(0, availX)}×${Math.max(0, availZ)} cm descontando muebles y pasillos de 105 cm) no permite ubicar una isla funcional de ${islandDepth} cm de fondo.`
    );
    return { sinkCabId, cooktopCabId, placedCount: 0 };
  }

  // 5. Posicionar todos los módulos de la isla como bloque atómico perfectamente alineado en Three.js
  const centerX = (freeMinX + freeMaxX) / 2;
  const centerZ = (freeMinZ + freeMaxZ) / 2;
  const rot = chosenOrient.rot;
  const [rX, rZ] = getThreeRightVector(rot);
  const totalWidth = fittedItems.reduce((acc, it) => acc + it.width, 0);

  let cursor = -totalWidth / 2;
  const candidateIslandCabinets: CabinetType[] = [];

  for (const it of fittedItems) {
    const localX = cursor + it.width / 2;
    const pos: [number, number, number] = [
      centerX + localX * rX,
      40,
      centerZ + localX * rZ,
    ];

    const validPhysics = isCandidateValid(
      { position: pos, width: it.width, depth: islandDepth, height: 80, rotation: rot, type: 'island', variant: it.resolved.specs.variant } as any,
      [...placedCabinets, ...candidateIslandCabinets],
      walls,
      null,
      roomPoly,
      archElements
    );

    const validErgonomics = hasClearFrontAccessAndNoClash(
      { position: pos, width: it.width, depth: islandDepth, height: 80, rotation: rot, type: 'island', variant: it.resolved.specs.variant },
      [...placedCabinets, ...candidateIslandCabinets],
      walls,
      archElements,
      roomPoly
    );

    if (!validPhysics || !validErgonomics) {
      warnings.push(
        'Se omitió la isla porque alguno de sus frentes o pasillos colisionaba con el abatimiento de los muebles de cocina.'
      );
      return { sinkCabId: null, cooktopCabId: null, placedCount: 0 };
    }

    const cab = buildCabinetObject(
      { ...it.resolved.specs, type: 'island' },
      it.width,
      80,
      islandDepth,
      pos,
      rot,
      it.item,
      islandTex,
      wallTex,
      structTex
    );
    candidateIslandCabinets.push(cab);
    if (it.item.hasSink || cab.variant === 'sink_2_doors' || cab.variant === 'base_sink_2_doors') sinkCabId = cab.id;
    if (it.item.hasCooktop || cab.variant === 'cooktop_3_drawers' || cab.variant === 'base_cooktop_3_drawers') cooktopCabId = cab.id;
    cursor += it.width;
  }

  // Confirmar bloque atómico completo
  placedCabinets.push(...candidateIslandCabinets);
  appliedSummary.push(
    `Isla ergonómica de ${candidateIslandCabinets.length} módulo(s) (${Math.round(totalWidth)}×${islandDepth} cm, pasillos ≥105 cm)`
  );

  return { sinkCabId, cooktopCabId, placedCount: candidateIslandCabinets.length };
}

function normalizePeninsulaWingVariant(variant?: string): string {
  const v = (variant || '2_doors').toLowerCase();
  if (v === 'base_sink_2_doors' || v === 'sink_2_doors') return 'sink_2_doors';
  if (v === 'base_cooktop_3_drawers' || v === 'cooktop_3_drawers') return 'cooktop_3_drawers';
  if (v === 'base_3_drawers_veggie' || v === '3_drawers_veggie') return '3_drawers_veggie';
  return variant || '2_doors';
}

function resyncPeninsulaWingCabinets(connectorId: string, knownWingIds?: Set<string>): number {
  const st = useKitchenStore.getState();
  const conn = st.cabinets.find((c) => c.id === connectorId && c.isPeninsulaConnector);
  if (!conn) return 0;

  let targetWingIds = knownWingIds && knownWingIds.size > 0 ? knownWingIds : undefined;
  if (!targetWingIds) {
    const wings = detectPeninsulaWings(st.cabinets);
    const match = wings.find((w) => w.connector.id === connectorId);
    if (!match || match.wingCabinetIds.size === 0) return 0;
    targetWingIds = match.wingCabinetIds;
  }

  const frame = getPeninsulaConnectorFrame(conn);
  const wingCabs = st.cabinets
    .filter((c) => targetWingIds!.has(c.id))
    .sort((a, b) => {
      const projA = (a.position[0] - conn.position[0]) * frame.uOut[0] + (a.position[2] - conn.position[2]) * frame.uOut[1];
      const projB = (b.position[0] - conn.position[0]) * frame.uOut[0] + (b.position[2] - conn.position[2]) * frame.uOut[1];
      return projA - projB;
    });

  if (wingCabs.length === 0) return 0;

  const penSin = Math.sin(frame.islandRot);
  const penCos = Math.cos(frame.islandRot);
  let prevCab: CabinetType | null = null;
  let updated = 0;

  for (const wc of wingCabs) {
    const w = wc.width;
    const d = Number(wc.depth) || 60;
    let nextPos: [number, number, number];
    if (!prevCab) {
      nextPos = frame.computeIslandDockPos(w, d, wc.position[1]);
    } else {
      const stepOutDist = (prevCab.width + w) / 2;
      const frontAlignOffset = ((Number(prevCab.depth) || 60) - d) / 2;
      nextPos = [
        prevCab.position[0] + stepOutDist * frame.uOut[0] + frontAlignOffset * penSin,
        wc.position[1],
        prevCab.position[2] + stepOutDist * frame.uOut[1] + frontAlignOffset * penCos,
      ];
    }
    const roundedPos: [number, number, number] = [
      Math.round(nextPos[0] * 10) / 10,
      wc.position[1],
      Math.round(nextPos[2] * 10) / 10,
    ];
    useKitchenStore.getState().updateCabinet(wc.id, {
      position: roundedPos,
      rotation: frame.islandRot,
    });
    prevCab = { ...wc, position: roundedPos, rotation: frame.islandRot };
    updated += 1;
  }

  return updated;
}

function applyPeninsulaCountertopConfig(
  peninsulaSpec: AiPeninsulaSpec,
  connectorId?: string | null
): void {
  const st = useKitchenStore.getState();
  const rawPenOverhang =
    peninsulaSpec.overhangBackCm !== undefined ? Number(peninsulaSpec.overhangBackCm) : 30;
  const safePenOverhang = Number.isFinite(rawPenOverhang)
    ? clamp(Math.round(rawPenOverhang * 10) / 10, 0, 50)
    : 30;

  const runs = detectContinuousCabinetRuns(
    st.cabinets,
    st.countertopConfig,
    st.walls,
    st.architecturalElements,
    st.roomConfig,
    st.islandBackConfig
  );
  const penRun =
    runs.find((r) => r.isPeninsulaRun && (!connectorId || r.peninsulaConnectorId === connectorId)) ||
    runs.find((r) => r.isPeninsulaRun);

  const penWings = detectPeninsulaWings(st.cabinets);
  const penWingIds = new Set<string>();
  penWings.forEach((w) => w.wingCabinetIds.forEach((id) => penWingIds.add(id)));
  const hasFreestandingIsland = st.cabinets.some(
    (c) => c.type === 'island' && !penWingIds.has(c.id)
  );

  const wantsWaterfall =
    peninsulaSpec.waterfallFreeEnd !== undefined ? Boolean(peninsulaSpec.waterfallFreeEnd) : undefined;
  const freeLeft = penRun ? Boolean(penRun.canWaterfallLeft) : false;
  const freeRight = penRun ? Boolean(penRun.canWaterfallRight) : false;

  const nextRunOverrides = { ...(st.countertopConfig.runOverrides || {}) };
  if (penRun) {
    nextRunOverrides[penRun.id] = {
      ...(nextRunOverrides[penRun.id] || {}),
      overhangBackCm: safePenOverhang,
      ...(wantsWaterfall !== undefined
        ? {
            waterfallLeft: wantsWaterfall && freeLeft,
            waterfallRight: wantsWaterfall && freeRight,
          }
        : {}),
    };
  }

  st.setCountertopConfig({
    enabled: true,
    ...(!hasFreestandingIsland ? { islandOverhangBackCm: safePenOverhang } : {}),
    ...(!hasFreestandingIsland && wantsWaterfall !== undefined
      ? {
          islandWaterfallLeft: wantsWaterfall && freeLeft,
          islandWaterfallRight: wantsWaterfall && freeRight,
        }
      : {}),
    ...(Object.keys(nextRunOverrides).length > 0 ? { runOverrides: nextRunOverrides } : {}),
  });
}

/**
 * Construye una península completa (Conexión Base Península + ala perpendicular de módulos tipo isla)
 * acoplada a una corrida base o a un muro, validando colisiones físicas, apertura frontal y pasillo libre >= 80 cm
 * en el extremo libre de la península.
 */
function placeErgonomicPeninsula(
  peninsulaSpec: AiPeninsulaSpec,
  placedCabinets: CabinetType[],
  walls: WallType[],
  roomPoly: [number, number][],
  archElements: ArchitecturalElement[],
  wallThickness: number,
  zones: AiFloorPlanZone[],
  targetZone: string | undefined,
  islandTex: { url: string; material: 'melamina' | 'hpl' },
  baseTex: { url: string; material: 'melamina' | 'hpl' },
  wallTex: { url: string; material: 'melamina' | 'hpl' },
  structTex: { url: string; material: 'melamina' | 'hpl' },
  appliedSummary: string[],
  warnings: string[],
  adaptations: string[],
  sinkModel?: SinkModelId,
  cooktopModel?: CooktopModelId
): { sinkCabId: string | null; cooktopCabId: string | null; placedCount: number; createdIds: string[] } {
  const mode: 'exterior_door' | 'exterior_open' | 'corner_blind' =
    peninsulaSpec.connectorMode === 'exterior_open' || peninsulaSpec.connectorMode === 'corner_blind'
      ? peninsulaSpec.connectorMode
      : 'exterior_door';

  const wingDepth = clamp(Number(peninsulaSpec.depthCm) || 60, 55, 80);

  const requestedModules = Array.isArray(peninsulaSpec.modules) ? peninsulaSpec.modules : [];
  const rawWingItems: Array<{
    item: AiDesignModuleItem;
    resolved: ReturnType<typeof resolveApprovedModuleTool>;
    width: number;
    variant: string;
  }> = [];

  for (const m of requestedModules) {
    const resolved = resolveApprovedModuleTool(m.tool);
    if (
      resolved.specs.isPeninsulaConnector ||
      resolved.specs.type === 'wall' ||
      resolved.specs.type === 'tall' ||
      resolved.specs.type === 'closet' ||
      resolved.specs.type === 'decoration' ||
      isCornerModuleVariant(resolved.specs.variant)
    ) {
      continue;
    }
    const dims = enforceCatalogDimensions(
      resolved.entry,
      m.widthCm,
      80,
      wingDepth,
      250,
      adaptations
    );
    let effW = dims.width;
    const normVar = normalizePeninsulaWingVariant(resolved.specs.variant);
    if (m.hasSink || normVar === 'sink_2_doors') {
      const minSinkW = sinkModel === 'alfa_twoc_f5858a' ? 90 : 80;
      if (effW < minSinkW) effW = clamp(minSinkW, resolved.entry.minWidth, resolved.entry.maxWidth);
    }
    if (m.hasCooktop || normVar === 'cooktop_3_drawers') {
      const minCookW = cooktopModel === 'fdv_design_90' ? 90 : 80;
      if (effW < minCookW) effW = clamp(minCookW, resolved.entry.minWidth, resolved.entry.maxWidth);
    }
    rawWingItems.push({ item: m, resolved, width: effW, variant: normVar });
  }

  if (rawWingItems.length === 0) {
    const fallbackResolved = resolveApprovedModuleTool('place_island_2_doors');
    rawWingItems.push({
      item: { tool: 'place_island_2_doors', widthCm: 80 },
      resolved: fallbackResolved,
      width: 80,
      variant: '2_doors',
    });
  }

  const regularBases = placedCabinets.filter(
    (c) =>
      c.type === 'base' &&
      !c.isPeninsulaConnector &&
      !c.variant?.startsWith('deco_')
  );

  interface ConnectorCandidate {
    position: [number, number, number];
    rotation: number;
    width: number;
    height: number;
    depth: number;
    backSide: 'left' | 'right';
    priority: number;
  }

  const candidates: ConnectorCandidate[] = [];

  const pushBaseAnchorCandidate = (
    anchorCab: CabinetType,
    side: 'right' | 'left',
    priority: number
  ) => {
    const wallRot = normalizeAngleRad(anchorCab.rotation || 0);
    const uOut: [number, number] = [Math.sin(wallRot), Math.cos(wallRot)];
    const uRight: [number, number] = [Math.cos(wallRot), -Math.sin(wallRot)];
    const refDepth = clamp(Number(anchorCab.depth) || 60, 55, 80);
    const refHeight = clamp(Number(anchorCab.height) || 80, 70, 100);
    const backSide: 'left' | 'right' =
      peninsulaSpec.backSide === 'left' || peninsulaSpec.backSide === 'right'
        ? peninsulaSpec.backSide
        : side;
    const sideSign = side === 'right' ? 1 : -1;

    if (mode === 'corner_blind') {
      const connWidth = 100;
      const connDepth = refDepth;
      const sideDist = (anchorCab.width + connWidth) / 2;
      const depthAlign = (connDepth - refDepth) / 2;
      candidates.push({
        position: [
          Math.round((anchorCab.position[0] + sideSign * sideDist * uRight[0] + depthAlign * uOut[0]) * 10) / 10,
          refHeight / 2,
          Math.round((anchorCab.position[2] + sideSign * sideDist * uRight[1] + depthAlign * uOut[1]) * 10) / 10,
        ],
        rotation: wallRot,
        width: connWidth,
        height: refHeight,
        depth: connDepth,
        backSide,
        priority,
      });
    } else {
      const connWidth = clamp(refDepth, 55, 90);
      const connDepth = wingDepth;
      const sideDist = (anchorCab.width + connDepth) / 2;
      const depthAlign = (connWidth - refDepth) / 2;
      const connRot = normalizeAngleRad(wallRot + (backSide === 'left' ? -Math.PI / 2 : Math.PI / 2));
      candidates.push({
        position: [
          Math.round((anchorCab.position[0] + sideSign * sideDist * uRight[0] + depthAlign * uOut[0]) * 10) / 10,
          refHeight / 2,
          Math.round((anchorCab.position[2] + sideSign * sideDist * uRight[1] + depthAlign * uOut[1]) * 10) / 10,
        ],
        rotation: connRot,
        width: connWidth,
        height: refHeight,
        depth: connDepth,
        backSide,
        priority,
      });
    }
  };

  const pushWallCandidates = (wall: WallType, basePriority: number) => {
    const [x1, z1] = wall.start;
    const [x2, z2] = wall.end;
    const wLen = Math.hypot(x2 - x1, z2 - z1);
    if (wLen < 70) return;
    const uX = (x2 - x1) / wLen;
    const uZ = (z2 - z1) / wLen;
    const [nX, nZ] = resolveWallPlacementNormal(wall, roomPoly, {}, zones, targetZone);
    const wallRot = normalizeAngleRad(Math.atan2(nX, nZ));
    const uRight: [number, number] = [Math.cos(wallRot), -Math.sin(wallRot)];
    const wThick = wall.thickness || wallThickness || 20;
    const refHeight = regularBases[0]?.height || 80;
    const connWidth = mode === 'corner_blind' ? 100 : 60;
    const connDepth = mode === 'corner_blind' ? 60 : wingDepth;
    const spanAlongWall = mode === 'corner_blind' ? connWidth : connDepth;
    const depthFromWall = mode === 'corner_blind' ? connDepth : connWidth;
    const flushDist = wThick / 2 + depthFromWall / 2;

    const minS = wThick / 2 + spanAlongWall / 2 + 2;
    const maxS = wLen - wThick / 2 - spanAlongWall / 2 - 2;
    if (maxS < minS) return;

    const offsetsToTry: number[] = [];
    if (peninsulaSpec.offsetFromStartCm !== undefined && Number.isFinite(Number(peninsulaSpec.offsetFromStartCm))) {
      offsetsToTry.push(clamp(Number(peninsulaSpec.offsetFromStartCm) + spanAlongWall / 2, minS, maxS));
    } else {
      offsetsToTry.push(
        clamp(wLen * 0.5, minS, maxS),
        clamp(wLen * 0.25, minS, maxS),
        clamp(wLen * 0.75, minS, maxS),
        minS,
        maxS
      );
    }

    const baseCenterX =
      regularBases.length > 0
        ? regularBases.reduce((acc, c) => acc + c.position[0], 0) / regularBases.length
        : 0;
    const baseCenterZ =
      regularBases.length > 0
        ? regularBases.reduce((acc, c) => acc + c.position[2], 0) / regularBases.length
        : 0;

    offsetsToTry.forEach((sPos, idx) => {
      const px = Math.round((x1 + sPos * uX + flushDist * nX) * 10) / 10;
      const pz = Math.round((z1 + sPos * uZ + flushDist * nZ) * 10) / 10;

      let preferredBack: 'left' | 'right' = 'right';
      if (peninsulaSpec.backSide === 'left' || peninsulaSpec.backSide === 'right') {
        preferredBack = peninsulaSpec.backSide;
      } else if (regularBases.length > 0) {
        const relRight = (baseCenterX - px) * uRight[0] + (baseCenterZ - pz) * uRight[1];
        // Las puertas de la península miran hacia los muebles base existentes; la barra/trasera al lado opuesto
        preferredBack = relRight >= 0 ? 'left' : 'right';
      }

      const backSidesToTry: Array<'left' | 'right'> =
        peninsulaSpec.backSide === 'left' || peninsulaSpec.backSide === 'right'
          ? [peninsulaSpec.backSide]
          : [preferredBack, preferredBack === 'right' ? 'left' : 'right'];

      backSidesToTry.forEach((bs, bIdx) => {
        const connRot =
          mode === 'corner_blind'
            ? wallRot
            : normalizeAngleRad(wallRot + (bs === 'left' ? -Math.PI / 2 : Math.PI / 2));
        candidates.push({
          position: [px, refHeight / 2, pz],
          rotation: connRot,
          width: connWidth,
          height: refHeight,
          depth: connDepth,
          backSide: bs,
          priority: basePriority + idx * 2 + bIdx,
        });
      });
    });
  };

  // Prioridad 1: ancla explícita por ID de mueble base
  if (peninsulaSpec.anchorCabinetId) {
    const exactAnchor = regularBases.find((c) => c.id === peninsulaSpec.anchorCabinetId);
    if (exactAnchor) {
      if (peninsulaSpec.anchorSide === 'left') {
        pushBaseAnchorCandidate(exactAnchor, 'left', 0);
        pushBaseAnchorCandidate(exactAnchor, 'right', 5);
      } else {
        pushBaseAnchorCandidate(exactAnchor, 'right', 0);
        pushBaseAnchorCandidate(exactAnchor, 'left', 5);
      }
    }
  }

  // Prioridad 2: extremos de corridas de muebles base en el muro solicitado (o el muro principal)
  const targetWallObj = peninsulaSpec.anchorWallLabel
    ? findWallByLabel(walls, peninsulaSpec.anchorWallLabel)?.wall
    : undefined;

  const basesByWall = new Map<string, { wall: WallType; cabs: CabinetType[]; totalWidth: number }>();
  for (const cab of regularBases) {
    const wInfo = findWallForCabinetByNormal(cab, walls, roomPoly);
    if (!wInfo) continue;
    const entry = basesByWall.get(wInfo.wall.id) || { wall: wInfo.wall, cabs: [], totalWidth: 0 };
    entry.cabs.push(cab);
    entry.totalWidth += cab.width;
    basesByWall.set(wInfo.wall.id, entry);
  }

  const wallGroups = Array.from(basesByWall.values()).sort((a, b) => {
    if (targetWallObj) {
      if (a.wall.id === targetWallObj.id) return -1;
      if (b.wall.id === targetWallObj.id) return 1;
    }
    return b.totalWidth - a.totalWidth;
  });

  if (peninsulaSpec.offsetFromStartCm === undefined) {
    wallGroups.forEach((grp, gIdx) => {
      const sampleRot = normalizeAngleRad(grp.cabs[0].rotation || 0);
      const uRight: [number, number] = [Math.cos(sampleRot), -Math.sin(sampleRot)];
      const sorted = [...grp.cabs].sort((a, b) => {
        const pa = a.position[0] * uRight[0] + a.position[2] * uRight[1];
        const pb = b.position[0] * uRight[0] + b.position[2] * uRight[1];
        return pa - pb;
      });
      const leftmost = sorted[0];
      const rightmost = sorted[sorted.length - 1];
      const prioBase = 10 + gIdx * 10;

      if (peninsulaSpec.anchorSide === 'left') {
        pushBaseAnchorCandidate(leftmost, 'left', prioBase);
        pushBaseAnchorCandidate(rightmost, 'right', prioBase + 2);
      } else if (peninsulaSpec.anchorSide === 'right') {
        pushBaseAnchorCandidate(rightmost, 'right', prioBase);
        pushBaseAnchorCandidate(leftmost, 'left', prioBase + 2);
      } else {
        pushBaseAnchorCandidate(rightmost, 'right', prioBase);
        pushBaseAnchorCandidate(leftmost, 'left', prioBase + 1);
      }
    });
  }

  // Prioridad 3: arranque directo contra muro (si se especificó muro sin bases, offsetFromStartCm, o fallback)
  if (targetWallObj) {
    pushWallCandidates(targetWallObj, peninsulaSpec.offsetFromStartCm !== undefined ? 5 : 40);
  }
  walls.forEach((w, idx) => {
    if (targetWallObj && w.id === targetWallObj.id) return;
    pushWallCandidates(w, 60 + idx * 10);
  });

  const pillarBoxes = getPillarsBox2D(archElements, walls, roomPoly);
  const MIN_TIP_PASSAGE_CM = 80;

  const hasClearTipPassage = (
    tipCab: CabinetType,
    frame: ReturnType<typeof getPeninsulaConnectorFrame>,
    allBlockers: CabinetType[]
  ): boolean => {
    const probeLen = MIN_TIP_PASSAGE_CM;
    const probeW = Math.max(20, (Number(tipCab.depth) || 60) - 8);
    const centerOffset = tipCab.width / 2 + probeLen / 2 + 2;
    const cx = tipCab.position[0] + frame.uOut[0] * centerOffset;
    const cz = tipCab.position[2] + frame.uOut[1] * centerOffset;
    const hl = probeLen / 2;
    const hw = probeW / 2;
    const [oX, oZ] = frame.uOut;
    const [rX, rZ] = frame.uRight;
    const probeBox: Box2D = {
      corners: [
        [cx - hl * oX - hw * rX, cz - hl * oZ - hw * rZ],
        [cx + hl * oX - hw * rX, cz + hl * oZ - hw * rZ],
        [cx + hl * oX + hw * rX, cz + hl * oZ + hw * rZ],
        [cx - hl * oX + hw * rX, cz - hl * oZ + hw * rZ],
      ],
      center: [cx, cz],
      axes: [
        [oX, oZ],
        [rX, rZ],
      ],
      width: probeLen,
      depth: probeW,
      rotation: frame.islandRot,
      yMin: 5,
      yMax: 75,
    };

    for (const w of walls) {
      if (checkOBBCollision(probeBox, getWallBox2D(w), 1.5).colliding) return false;
    }
    for (const pb of pillarBoxes) {
      if (checkOBBCollision(probeBox, pb, 1.5).colliding) return false;
    }
    for (const other of allBlockers) {
      if (other.type === 'wall' || isFreeFloorDecoration(other) || other.variant === 'deco_hood') continue;
      if (checkOBBCollision(probeBox, getThreeCabinetBox2D(other), 1.5).colliding) return false;
    }
    return true;
  };

  interface SimulatedPeninsula {
    connCab: CabinetType;
    wingCabs: CabinetType[];
    sinkCabId: string | null;
    cooktopCabId: string | null;
    priority: number;
    trimmedCount: number;
  }

  let bestSolution: SimulatedPeninsula | null = null;

  for (const cand of candidates) {
    const connVariant =
      mode === 'corner_blind'
        ? cand.backSide === 'left'
          ? 'corner_blind_left'
          : 'corner_blind_right'
        : mode === 'exterior_open'
        ? 'open'
        : '1_door';

    const connSpecs = {
      ...resolveApprovedModuleTool('place_base_peninsula_connector').specs,
      type: 'base' as const,
      variant: connVariant,
      isPeninsulaConnector: true,
      peninsulaConnectorMode: mode,
      peninsulaBackSide: cand.backSide,
      ...(mode === 'corner_blind'
        ? { blindWidth: wingDepth, cornerFillerFront: 5, cornerFillerReturn: 5 }
        : {}),
    };

    const connCandObj = {
      position: cand.position,
      width: cand.width,
      depth: cand.depth,
      height: cand.height,
      rotation: cand.rotation,
      type: 'base',
      variant: connVariant,
    };

    if (
      !isCandidateValid(connCandObj as any, placedCabinets, walls, null, roomPoly, archElements) ||
      !hasClearFrontAccessAndNoClash(connCandObj, placedCabinets, walls, archElements, roomPoly)
    ) {
      continue;
    }

    const connCab = buildCabinetObject(
      connSpecs,
      cand.width,
      cand.height,
      cand.depth,
      cand.position,
      cand.rotation,
      {
        tool: 'place_base_peninsula_connector',
        peninsulaConnectorMode: mode,
        peninsulaBackSide: cand.backSide,
      },
      baseTex,
      wallTex,
      structTex
    );

    const frame = getPeninsulaConnectorFrame(connCab);
    const penSin = Math.sin(frame.islandRot);
    const penCos = Math.cos(frame.islandRot);

    const wingCabs: CabinetType[] = [];
    let candSinkId: string | null = null;
    let candCooktopId: string | null = null;

    for (let i = 0; i < rawWingItems.length; i++) {
      const wi = rawWingItems[i];
      let rawPos: [number, number, number];
      if (wingCabs.length === 0) {
        rawPos = frame.computeIslandDockPos(wi.width, wingDepth, connCab.position[1]);
      } else {
        const prev = wingCabs[wingCabs.length - 1];
        const stepOutDist = (prev.width + wi.width) / 2;
        const frontAlignOffset = ((Number(prev.depth) || 60) - wingDepth) / 2;
        rawPos = [
          prev.position[0] + stepOutDist * frame.uOut[0] + frontAlignOffset * penSin,
          connCab.position[1],
          prev.position[2] + stepOutDist * frame.uOut[1] + frontAlignOffset * penCos,
        ];
      }

      const pos: [number, number, number] = [
        Math.round(rawPos[0] * 10) / 10,
        connCab.position[1],
        Math.round(rawPos[2] * 10) / 10,
      ];

      const wingCandObj = {
        position: pos,
        width: wi.width,
        depth: wingDepth,
        height: connCab.height,
        rotation: frame.islandRot,
        type: 'island',
        variant: wi.variant,
      };

      const tempExisting = [...placedCabinets, connCab, ...wingCabs];
      if (
        !isCandidateValid(wingCandObj as any, tempExisting, walls, null, roomPoly, archElements) ||
        !hasClearFrontAccessAndNoClash(wingCandObj, tempExisting, walls, archElements, roomPoly)
      ) {
        break;
      }

      const wingCab = buildCabinetObject(
        { ...wi.resolved.specs, type: 'island', variant: wi.variant },
        wi.width,
        connCab.height,
        wingDepth,
        pos,
        frame.islandRot,
        wi.item,
        islandTex,
        wallTex,
        structTex
      );

      // Verificar pasillo ergonómico >= 80 cm en el extremo libre tras agregar este módulo
      if (!hasClearTipPassage(wingCab, frame, placedCabinets)) {
        break;
      }

      wingCabs.push(wingCab);
      if (wi.item.hasSink || wingCab.variant === 'sink_2_doors') candSinkId = wingCab.id;
      if (wi.item.hasCooktop || wingCab.variant === 'cooktop_3_drawers') candCooktopId = wingCab.id;
    }

    if (wingCabs.length === 0) continue;

    const trimmedCount = rawWingItems.length - wingCabs.length;
    if (
      !bestSolution ||
      wingCabs.length > bestSolution.wingCabs.length ||
      (wingCabs.length === bestSolution.wingCabs.length && cand.priority < bestSolution.priority)
    ) {
      bestSolution = {
        connCab,
        wingCabs,
        sinkCabId: candSinkId,
        cooktopCabId: candCooktopId,
        priority: cand.priority,
        trimmedCount,
      };
      if (trimmedCount === 0 && cand.priority <= 11) {
        break;
      }
    }
  }

  if (!bestSolution) {
    warnings.push(
      'No fue posible instalar la península solicitada manteniendo pasillo libre mínimo de 80 cm y despejes de apertura sin colisiones.'
    );
    return { sinkCabId: null, cooktopCabId: null, placedCount: 0, createdIds: [] };
  }

  placedCabinets.push(bestSolution.connCab, ...bestSolution.wingCabs);
  const createdIds = [bestSolution.connCab.id, ...bestSolution.wingCabs.map((c) => c.id)];
  const totalWingLen = Math.round(bestSolution.wingCabs.reduce((sum, c) => sum + c.width, 0));
  const modeLabel =
    mode === 'exterior_open' ? 'Nicho Abierto' : mode === 'corner_blind' ? 'Esquinero Ciego' : 'Puerta Exterior';
  appliedSummary.push(
    `Península instalada: Conexión Base (${modeLabel}) + ${bestSolution.wingCabs.length} módulo(s) de ala (${totalWingLen}×${wingDepth} cm)`
  );
  if (bestSolution.trimmedCount > 0) {
    adaptations.push(
      `Se ajustó el largo de la península omitiendo ${bestSolution.trimmedCount} módulo(s) final(es) para resguardar el pasillo de circulación ≥ 80 cm.`
    );
  }

  return {
    sinkCabId: bestSolution.sinkCabId,
    cooktopCabId: bestSolution.cooktopCabId,
    placedCount: createdIds.length,
    createdIds,
  };
}

/**
 * Resuelve 1..N posiciones válidas [position, rotation] para objetos de decoración
 * (especialmente pisos barra `deco_barstool`, plantas `deco_plant` y equipamiento `deco_*`),
 * soportando coordenadas explícitas (xCm/zCm/position), ubicación semántica respecto a la isla
 * (`island_back`, `island_front`, `island_left`, `island_right`), muro (`wallLabel`) o piso libre.
 */
function computeDecorationPlacements(params: {
  specs: { type: CabinetType['type']; variant?: string };
  dims: { width: number; height: number; depth: number };
  item: {
    xCm?: number;
    zCm?: number;
    position?: [number, number, number];
    rotationDeg?: number;
    elevationCm?: number;
    topElevationCm?: number;
    count?: number;
    spacingCm?: number;
    placementTarget?: AiDecorationPlacementTarget;
    targetCabinetId?: string;
    wallLabel?: string;
    offsetFromStartCm?: number;
    facingDirection?: 'north' | 'south' | 'east' | 'west' | '+x' | '-x' | '+z' | '-z';
    faceTowardZone?: string;
    wallSide?: 'positive' | 'negative';
  };
  existingCabinets: CabinetType[];
  walls: WallType[];
  roomPoly: [number, number][];
  archElements: ArchitecturalElement[];
  wallHeight: number;
  wallThickness: number;
  zones: AiFloorPlanZone[];
  ignoreCabinetId?: string | null;
}): Array<{ position: [number, number, number]; rotation: number }> {
  const {
    specs,
    dims,
    item,
    existingCabinets,
    walls,
    roomPoly,
    archElements,
    wallHeight,
    wallThickness,
    zones,
    ignoreCabinetId = null,
  } = params;

  const desiredCount = clamp(Math.round(Number(item.count) || 1), 1, 8);
  const explicitRot =
    item.rotationDeg !== undefined && Number.isFinite(Number(item.rotationDeg))
      ? normalizeRotationRad((Number(item.rotationDeg) * Math.PI) / 180)
      : null;

  let centerY = specs.variant === 'deco_hood' ? 145 + dims.height / 2 : dims.height / 2;
  if (specs.variant === 'deco_hood') {
    if (item.elevationCm !== undefined && Number.isFinite(Number(item.elevationCm))) {
      centerY = clampWallBottomElevation(Number(item.elevationCm), dims.height, wallHeight) + dims.height / 2;
    } else if (item.topElevationCm !== undefined && Number.isFinite(Number(item.topElevationCm))) {
      centerY = clampWallBottomElevation(Number(item.topElevationCm) - dims.height, dims.height, wallHeight) + dims.height / 2;
    }
  }

  const runningCabs: CabinetType[] = ignoreCabinetId
    ? existingCabinets.filter((c) => c.id !== ignoreCabinetId)
    : [...existingCabinets];

  const results: Array<{ position: [number, number, number]; rotation: number }> = [];

  const tryRegisterSlot = (
    rawX: number,
    rawZ: number,
    rot: number,
    allowRadialNudge = false
  ): boolean => {
    const offsets: Array<[number, number]> = allowRadialNudge
      ? [
          [0, 0],
          [8, 0], [-8, 0], [0, 8], [0, -8],
          [16, 0], [-16, 0], [0, 16], [0, -16],
          [12, 12], [-12, 12], [12, -12], [-12, -12],
          [26, 0], [-26, 0], [0, 26], [0, -26],
        ]
      : [[0, 0]];

    for (const [ox, oz] of offsets) {
      const constrained = constrainInsideRoomAndWalls(
        [rawX + ox, centerY, rawZ + oz],
        rot,
        dims.width,
        dims.depth,
        dims.height,
        walls,
        roomPoly,
        archElements
      );
      const candPos: [number, number, number] = [
        Math.round(constrained[0] * 10) / 10,
        centerY,
        Math.round(constrained[2] * 10) / 10,
      ];
      const valid = isCandidateValid(
        {
          position: candPos,
          width: dims.width,
          depth: dims.depth,
          height: dims.height,
          rotation: rot,
          type: specs.type,
        },
        runningCabs,
        walls,
        null,
        roomPoly,
        archElements
      );
      if (valid) {
        results.push({ position: candPos, rotation: rot });
        runningCabs.push({
          id: `__pending_deco_${results.length}`,
          type: specs.type,
          variant: specs.variant,
          width: dims.width,
          height: dims.height,
          depth: dims.depth,
          position: candPos,
          rotation: rot,
          color: '#FFFFFF',
        });
        return true;
      }
    }
    return false;
  };

  // 1. Coordenadas explícitas (xCm/zCm o position)
  const hasExplicitPos =
    (item.xCm !== undefined && Number.isFinite(Number(item.xCm))) ||
    (item.zCm !== undefined && Number.isFinite(Number(item.zCm))) ||
    (Array.isArray(item.position) && item.position.length >= 3);

  if (hasExplicitPos) {
    let baseX = 0;
    let baseZ = 0;
    if (Array.isArray(item.position) && item.position.length >= 3) {
      baseX = Number(item.position[0]) || 0;
      baseZ = Number(item.position[2]) || 0;
    }
    if (item.xCm !== undefined && Number.isFinite(Number(item.xCm))) baseX = Number(item.xCm);
    if (item.zCm !== undefined && Number.isFinite(Number(item.zCm))) baseZ = Number(item.zCm);

    let rot = explicitRot ?? 0;
    if (explicitRot === null && specs.variant === 'deco_barstool') {
      const islandCabs = runningCabs.filter((c) => c.type === 'island');
      if (islandCabs.length > 0) {
        const avgX = islandCabs.reduce((s, c) => s + c.position[0], 0) / islandCabs.length;
        const avgZ = islandCabs.reduce((s, c) => s + c.position[2], 0) / islandCabs.length;
        if (Math.hypot(avgX - baseX, avgZ - baseZ) > 5) {
          rot = normalizeRotationRad(Math.atan2(avgX - baseX, avgZ - baseZ));
        }
      }
    }

    const [rX, rZ] = getThreeRightVector(rot);
    const spacing = clamp(Number(item.spacingCm) || dims.width + 12, dims.width + 4, 110);
    for (let i = 0; i < desiredCount; i++) {
      const shift = (i - (desiredCount - 1) / 2) * spacing;
      tryRegisterSlot(baseX + shift * rX, baseZ + shift * rZ, rot, true);
    }
    return results;
  }

  // 2. Ubicación relativa a un muro específico (wallLabel)
  const targetedWall = item.wallLabel ? findWallByLabel(walls, item.wallLabel)?.wall : undefined;
  if (targetedWall && (!item.placementTarget || item.placementTarget === 'wall')) {
    const [x1, z1] = targetedWall.start;
    const [x2, z2] = targetedWall.end;
    const wLen = Math.hypot(x2 - x1, z2 - z1);
    const uX = (x2 - x1) / Math.max(1, wLen);
    const uZ = (z2 - z1) / Math.max(1, wLen);
    const [nX, nZ] = resolveWallPlacementNormal(targetedWall, roomPoly, item, zones);
    const wallThick = targetedWall.thickness || wallThickness || 20;
    const extraGap = isFreeFloorDecoration(specs) ? 2 : 0;
    const flushDist = wallThick / 2 + dims.depth / 2 + extraGap;
    const rot = explicitRot ?? normalizeRotationRad(Math.atan2(nX, nZ));
    const spacing = clamp(Number(item.spacingCm) || dims.width + 12, dims.width + 4, 110);
    const baseS =
      item.offsetFromStartCm !== undefined && Number.isFinite(Number(item.offsetFromStartCm))
        ? clamp(
            Number(item.offsetFromStartCm) + dims.width / 2,
            wallThick / 2 + dims.width / 2,
            Math.max(wallThick / 2 + dims.width / 2, wLen - wallThick / 2 - dims.width / 2)
          )
        : wLen / 2;

    for (let i = 0; i < desiredCount; i++) {
      const s = clamp(
        baseS + (i - (desiredCount - 1) / 2) * spacing,
        wallThick / 2 + dims.width / 2,
        Math.max(wallThick / 2 + dims.width / 2, wLen - wallThick / 2 - dims.width / 2)
      );
      tryRegisterSlot(x1 + s * uX + flushDist * nX, z1 + s * uZ + flushDist * nZ, rot, true);
    }
    return results;
  }

  // 3. Ubicación inteligente junto a Isla / Barra / Península
  const isIslandTarget =
    item.placementTarget === 'island_back' ||
    item.placementTarget === 'island_front' ||
    item.placementTarget === 'island_left' ||
    item.placementTarget === 'island_right';

  const islandCandidates = runningCabs.filter((c) => c.type === 'island');
  if (
    islandCandidates.length > 0 &&
    (isIslandTarget || (!item.placementTarget && specs.variant === 'deco_barstool'))
  ) {
    const anchorCab =
      (item.targetCabinetId ? islandCandidates.find((c) => c.id === item.targetCabinetId) : undefined) ||
      islandCandidates[0];
    const islandRot = normalizeRotationRad(anchorCab.rotation || 0);
    const groupCabs = islandCandidates.filter((c) => {
      const diff = Math.abs(normalizeRotationRad(c.rotation || 0) - islandRot);
      return diff < 0.1 || Math.abs(diff - Math.PI * 2) < 0.1;
    });

    const [rX, rZ] = getThreeRightVector(islandRot);
    const [fX, fZ] = getThreeFrontVector(islandRot);

    let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
    for (const c of groupCabs) {
      const box = getThreeCabinetBox2D(c);
      for (const [px, pz] of box.corners) {
        const u = px * rX + pz * rZ;
        const v = px * fX + pz * fZ;
        if (u < minU) minU = u;
        if (u > maxU) maxU = u;
        if (v < minV) minV = v;
        if (v > maxV) maxV = v;
      }
    }

    const sidesToTry: Array<'island_back' | 'island_front' | 'island_right' | 'island_left'> = isIslandTarget
      ? [item.placementTarget as 'island_back' | 'island_front' | 'island_right' | 'island_left']
      : ['island_back', 'island_front', 'island_right', 'island_left'];

    const spacing = clamp(Number(item.spacingCm) || dims.width + 12, dims.width + 4, 110);

    for (const side of sidesToTry) {
      const beforeCount = results.length;
      const remainingNeeded = desiredCount - results.length;
      if (remainingNeeded <= 0) break;

      const isBackOrFront = side === 'island_back' || side === 'island_front';
      const spanMin = isBackOrFront ? minU : minV;
      const spanMax = isBackOrFront ? maxU : maxV;
      const spanLen = Math.max(dims.width, spanMax - spanMin);
      const spanCenter = (spanMin + spanMax) / 2;

      const defaultRot =
        side === 'island_back'
          ? normalizeRotationRad(Math.atan2(fX, fZ))
          : side === 'island_front'
          ? normalizeRotationRad(Math.atan2(-fX, -fZ))
          : side === 'island_right'
          ? normalizeRotationRad(Math.atan2(-rX, -rZ))
          : normalizeRotationRad(Math.atan2(rX, rZ));
      const slotRot = explicitRot ?? defaultRot;

      const fixedCoord =
        side === 'island_back'
          ? minV - dims.depth / 2 - 10
          : side === 'island_front'
          ? maxV + dims.depth / 2 + 12
          : side === 'island_right'
          ? maxU + dims.depth / 2 + 12
          : minU - dims.depth / 2 - 12;

      const toWorld = (alongCoord: number): [number, number] =>
        isBackOrFront
          ? [alongCoord * rX + fixedCoord * fX, alongCoord * rZ + fixedCoord * fZ]
          : [fixedCoord * rX + alongCoord * fX, fixedCoord * rZ + alongCoord * fZ];

      if (remainingNeeded === 1) {
        const candidateOffsets = [
          0,
          -spacing,
          spacing,
          -spacing * 0.5,
          spacing * 0.5,
          -spacing * 1.5,
          spacing * 1.5,
          -spacing * 2,
          spacing * 2,
        ];
        for (const off of candidateOffsets) {
          const along = spanCenter + off;
          if (along < spanMin - dims.width * 0.25 || along > spanMax + dims.width * 0.25) continue;
          const [wx, wz] = toWorld(along);
          if (tryRegisterSlot(wx, wz, slotRot, false)) break;
        }
      } else {
        const maxSpanForCount = Math.max(0, spanLen - dims.width);
        const effSpacing =
          (remainingNeeded - 1) * spacing <= maxSpanForCount
            ? spacing
            : Math.max(dims.width + 4, maxSpanForCount / Math.max(1, remainingNeeded - 1));

        for (let i = 0; i < remainingNeeded; i++) {
          const along = spanCenter + (i - (remainingNeeded - 1) / 2) * effSpacing;
          const [wx, wz] = toWorld(along);
          tryRegisterSlot(wx, wz, slotRot, false);
        }
      }

      if (results.length >= desiredCount || (isIslandTarget && results.length > beforeCount)) {
        return results;
      }
    }

    if (results.length > 0) {
      return results;
    }
  }

  // 4. Respaldo libre en piso dentro del recinto (centro del espacio + búsqueda radial)
  let cx = 0;
  let cz = 0;
  if (roomPoly.length >= 3) {
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const [px, pz] of roomPoly) {
      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
      if (pz < minZ) minZ = pz;
      if (pz > maxZ) maxZ = pz;
    }
    cx = (minX + maxX) / 2;
    cz = (minZ + maxZ) / 2;
  }

  const fallbackRot = explicitRot ?? 0;
  const radii = [0, 35, 65, 95, 130, 170, 210];
  const angles = [0, Math.PI / 2, Math.PI, -Math.PI / 2, Math.PI / 4, (3 * Math.PI) / 4, -Math.PI / 4, (-3 * Math.PI) / 4];

  for (const r of radii) {
    if (results.length >= desiredCount) break;
    const dirs = r === 0 ? [0] : angles;
    for (const a of dirs) {
      if (results.length >= desiredCount) break;
      tryRegisterSlot(cx + Math.cos(a) * r, cz + Math.sin(a) * r, fallbackRot, false);
    }
  }

  return results;
}

interface InteriorCornerMatch {
  hostWall: WallType;
  hostLabel: string;
  hostEnd: 'start' | 'end';
  hostNormal: [number, number];
  perpWall: WallType;
  perpLabel: string;
  perpEnd: 'start' | 'end';
  perpNormal: [number, number];
  perpThick: number;
  vertex: [number, number];
  vertexKey: string;
}

function makeCornerVertexKey(vertex: [number, number]): string {
  return `${Math.round(vertex[0] / 15)}_${Math.round(vertex[1] / 15)}`;
}

/**
 * Encuentra todas las esquinas interiores cóncavas (~90°) que forma `hostWall` con los muros
 * adyacentes en `allWalls`, respetando las normales reales de las corridas activas.
 */
function findInteriorCornersForWall(
  hostWall: WallType,
  hostNormal: [number, number],
  allWalls: WallType[],
  roomPoly: [number, number][],
  runNormalsByWallId?: Map<string, [number, number]>
): InteriorCornerMatch[] {
  const results: InteriorCornerMatch[] = [];
  const hostIdx = allWalls.indexOf(hostWall);
  const hostLabel = hostIdx >= 0 ? getEffectiveWallLabel(allWalls, hostIdx) : hostWall.id;
  const hostLen = Math.hypot(hostWall.end[0] - hostWall.start[0], hostWall.end[1] - hostWall.start[1]);
  if (hostLen < 15) return results;
  const hostMid: [number, number] = [
    (hostWall.start[0] + hostWall.end[0]) / 2,
    (hostWall.start[1] + hostWall.end[1]) / 2,
  ];

  for (let i = 0; i < allWalls.length; i++) {
    const other = allWalls[i];
    if (other.id === hostWall.id) continue;
    const otherLen = Math.hypot(other.end[0] - other.start[0], other.end[1] - other.start[1]);
    if (otherLen < 15) continue;
    const otherMid: [number, number] = [
      (other.start[0] + other.end[0]) / 2,
      (other.start[1] + other.end[1]) / 2,
    ];

    const endPairs: Array<{
      p1: [number, number];
      e1: 'start' | 'end';
      p2: [number, number];
      e2: 'start' | 'end';
    }> = [
      { p1: hostWall.start, e1: 'start', p2: other.start, e2: 'start' },
      { p1: hostWall.start, e1: 'start', p2: other.end, e2: 'end' },
      { p1: hostWall.end, e1: 'end', p2: other.start, e2: 'start' },
      { p1: hostWall.end, e1: 'end', p2: other.end, e2: 'end' },
    ];
    let shared: { vertex: [number, number]; hostEnd: 'start' | 'end'; perpEnd: 'start' | 'end' } | null = null;
    let minDist = 42;
    for (const ep of endPairs) {
      const d = Math.hypot(ep.p1[0] - ep.p2[0], ep.p1[1] - ep.p2[1]);
      if (d < minDist) {
        minDist = d;
        shared = {
          vertex: [(ep.p1[0] + ep.p2[0]) / 2, (ep.p1[1] + ep.p2[1]) / 2],
          hostEnd: ep.e1,
          perpEnd: ep.e2,
        };
      }
    }
    if (!shared) continue;

    const overriddenNormal = runNormalsByWallId?.get(other.id);
    const [baseNX, baseNZ] = getWallInwardNormal(
      other.start[0],
      other.start[1],
      other.end[0],
      other.end[1],
      roomPoly
    );
    const candidateNormals: [number, number][] = overriddenNormal
      ? [overriddenNormal]
      : isInteriorWallObj(other)
      ? [
          [baseNX, baseNZ],
          [-baseNX, -baseNZ],
        ]
      : [[baseNX, baseNZ]];

    for (const [nPX, nPZ] of candidateNormals) {
      if (Math.abs(hostNormal[0] * nPX + hostNormal[1] * nPZ) >= 0.45) continue;

      const projOtherOnHost =
        (otherMid[0] - shared.vertex[0]) * hostNormal[0] +
        (otherMid[1] - shared.vertex[1]) * hostNormal[1];
      const projHostOnOther =
        (hostMid[0] - shared.vertex[0]) * nPX +
        (hostMid[1] - shared.vertex[1]) * nPZ;
      if (projOtherOnHost <= 5 || projHostOnOther <= 5) continue;

      results.push({
        hostWall,
        hostLabel,
        hostEnd: shared.hostEnd,
        hostNormal,
        perpWall: other,
        perpLabel: getEffectiveWallLabel(allWalls, i),
        perpEnd: shared.perpEnd,
        perpNormal: [nPX, nPZ],
        perpThick: other.thickness || 20,
        vertex: shared.vertex,
        vertexKey: makeCornerVertexKey(shared.vertex),
      });
      break;
    }
  }

  return results;
}

/**
 * Calcula la ubicación geométrica exacta, rotación y variante (_left/_right) de un mueble esquinero
 * (corner_l, corner_blind o wall_corner_blind) anclado directamente contra el vértice interior `match`.
 */
function computeExactCornerPlacement(params: {
  match: InteriorCornerMatch;
  baseVariant: string;
  width: number;
  depth: number;
  height: number;
  centerY: number;
  defaultWallThick: number;
  item?: Pick<AiDesignModuleItem, 'cornerFillerFrontCm' | 'cornerFillerReturnCm'>;
  walls: WallType[];
  roomPoly: [number, number][];
  archElements: ArchitecturalElement[];
}): {
  position: [number, number, number];
  rotation: number;
  variant: string;
  blindWidth?: number;
  cornerFillerFront?: number;
  cornerFillerReturn?: number;
  hostSpan: [number, number];
  perpSpan?: [number, number];
} | null {
  const { match, baseVariant, width, depth, height, centerY, defaultWallThick, item, walls, roomPoly, archElements } = params;
  const hostThick = match.hostWall.thickness || defaultWallThick || 20;
  const perpThick = match.perpWall.thickness || defaultWallThick || 20;
  const [nHX, nHZ] = match.hostNormal;
  const [nPX, nPZ] = match.perpNormal;

  const isCornerL = baseVariant === 'corner_l' || baseVariant === 'base_corner_l';

  if (isCornerL) {
    // En corner_l: +Z (nBack) y +X (nLeft) cumplen handedness = nBack_z * nLeft_x - nBack_x * nLeft_z > 0
    const handedness = nHZ * nPX - nHX * nPZ;
    if (Math.abs(handedness) <= 0.5) return null;

    let nBackX: number;
    let nBackZ: number;
    let tBack: number;
    let nLeftX: number;
    let nLeftZ: number;
    let tLeft: number;

    if (handedness > 0.5) {
      nBackX = nHX;
      nBackZ = nHZ;
      tBack = hostThick;
      nLeftX = nPX;
      nLeftZ = nPZ;
      tLeft = perpThick;
    } else {
      nBackX = nPX;
      nBackZ = nPZ;
      tBack = perpThick;
      nLeftX = nHX;
      nLeftZ = nHZ;
      tLeft = hostThick;
    }

    const rotation = normalizeAngleRad(Math.atan2(nBackX, nBackZ));
    const cx =
      match.vertex[0] +
      (tBack / 2 + depth / 2) * nBackX +
      (tLeft / 2 + width / 2) * nLeftX;
    const cz =
      match.vertex[1] +
      (tBack / 2 + depth / 2) * nBackZ +
      (tLeft / 2 + width / 2) * nLeftZ;
    const rawPos: [number, number, number] = [
      Math.round(cx * 10) / 10,
      centerY,
      Math.round(cz * 10) / 10,
    ];
    const constrainedPos = constrainInsideRoomAndWalls(
      rawPos,
      rotation,
      width,
      depth,
      height,
      walls,
      roomPoly,
      archElements
    );

    const hostLen = Math.hypot(
      match.hostWall.end[0] - match.hostWall.start[0],
      match.hostWall.end[1] - match.hostWall.start[1]
    );
    const perpLen = Math.hypot(
      match.perpWall.end[0] - match.perpWall.start[0],
      match.perpWall.end[1] - match.perpWall.start[1]
    );
    const hostSpan: [number, number] =
      match.hostEnd === 'end'
        ? [hostLen - perpThick / 2 - width, hostLen - perpThick / 2]
        : [perpThick / 2, perpThick / 2 + width];
    const perpSpan: [number, number] =
      match.perpEnd === 'end'
        ? [perpLen - hostThick / 2 - depth, perpLen - hostThick / 2]
        : [hostThick / 2, hostThick / 2 + depth];

    return {
      position: constrainedPos,
      rotation,
      variant: 'corner_l',
      hostSpan,
      perpSpan,
    };
  }

  // Esquinero ciego base (corner_blind) o aéreo (wall_corner_blind)
  const [x1, z1] = match.hostWall.start;
  const [x2, z2] = match.hostWall.end;
  const hostLen = Math.hypot(x2 - x1, z2 - z1);
  if (hostLen < 15) return null;
  const uX = (x2 - x1) / hostLen;
  const uZ = (z2 - z1) / hostLen;

  const rotation = normalizeAngleRad(Math.atan2(nHX, nHZ));
  const [rX, rZ] = getThreeRightVector(rotation);
  const rightDotU = rX * uX + rZ * uZ;
  const blindShouldBeRight = match.hostEnd === 'end' ? rightDotU >= 0 : rightDotU < 0;
  const isWallBlind = baseVariant.startsWith('wall_corner_blind');
  const resolvedVariant = isWallBlind
    ? blindShouldBeRight
      ? 'wall_corner_blind_right'
      : 'wall_corner_blind_left'
    : blindShouldBeRight
    ? 'corner_blind_right'
    : 'corner_blind_left';

  const sVertex = (match.vertex[0] - x1) * uX + (match.vertex[1] - z1) * uZ;
  const perpInnerAlongU = (perpThick / 2) * (nPX * uX + nPZ * uZ);
  let sCorner = sVertex + perpInnerAlongU;
  if (match.hostEnd === 'end' && sCorner > hostLen - 0.5) {
    sCorner = hostLen - perpThick / 2;
  } else if (match.hostEnd === 'start' && sCorner < 0.5) {
    sCorner = perpThick / 2;
  }

  const sCenter = match.hostEnd === 'end' ? sCorner - width / 2 : sCorner + width / 2;
  const sMin = sCenter - width / 2;
  const sMax = sCenter + width / 2;
  if (sMin < -1 || sMax > hostLen + 1) return null;

  const flushDist = hostThick / 2 + depth / 2;
  const rawPos: [number, number, number] = [
    Math.round((x1 + sCenter * uX + flushDist * nHX) * 10) / 10,
    centerY,
    Math.round((z1 + sCenter * uZ + flushDist * nHZ) * 10) / 10,
  ];
  const constrainedPos = constrainInsideRoomAndWalls(
    rawPos,
    rotation,
    width,
    depth,
    height,
    walls,
    roomPoly,
    archElements
  );

  const cornerFillerFront =
    item?.cornerFillerFrontCm !== undefined && Number.isFinite(Number(item.cornerFillerFrontCm))
      ? clamp(Math.round(Number(item.cornerFillerFrontCm) * 10) / 10, 2, 20)
      : 5;
  const cornerFillerReturn =
    item?.cornerFillerReturnCm !== undefined && Number.isFinite(Number(item.cornerFillerReturnCm))
      ? clamp(Math.round(Number(item.cornerFillerReturnCm) * 10) / 10, 2, 20)
      : 5;

  return {
    position: constrainedPos,
    rotation,
    variant: resolvedVariant,
    blindWidth: isWallBlind ? depth : 60,
    cornerFillerFront,
    cornerFillerReturn,
    hostSpan: [sMin, sMax],
  };
}

/**
 * Sincroniza blindWidth (esquineros ciegos base y aéreos) y profundidades de brazo en esquineros L
 * contra los muebles adyacentes realmente instalados.
 */
function syncAllCornerCabinets(cabinets: CabinetType[]): void {
  for (const cab of cabinets) {
    if (isCornerBlindVariant(cab.variant)) {
      const perpCab = findPerpendicularCabinetForCorner(cab, cabinets);
      if (perpCab && perpCab.depth > 0) {
        cab.blindWidth = perpCab.depth;
      }
      if (cab.cornerFillerFront === undefined) cab.cornerFillerFront = 5;
      if (cab.cornerFillerReturn === undefined) cab.cornerFillerReturn = 5;
    } else if (cab.variant === 'corner_l' || cab.variant === 'base_corner_l') {
      const rot = cab.rotation || 0;
      const cos = Math.cos(rot);
      const sin = Math.sin(rot);
      for (const other of cabinets) {
        if (other.id === cab.id || other.type !== 'base') continue;
        if (Math.abs(other.position[1] - cab.position[1]) > 25) continue;
        const dX = other.position[0] - cab.position[0];
        const dZ = other.position[2] - cab.position[2];
        const xLocal = dX * cos - dZ * sin;
        const zLocal = dX * sin + dZ * cos;
        const otherRot = other.rotation || 0;

        // Brazo derecho (+X, mirando hacia +Z)
        if (
          Math.cos(otherRot - rot) > 0.7 &&
          xLocal > cab.width / 2 - 5 &&
          xLocal < cab.width / 2 + other.width / 2 + 12 &&
          Math.abs(zLocal - (-cab.depth / 2 + other.depth / 2)) < 25
        ) {
          if (other.depth > 0 && Math.abs(other.depth - 60) > 0.5) {
            cab.cornerRightDepth = other.depth;
          }
        }
        // Brazo izquierdo (+Z, mirando hacia +X)
        if (
          Math.cos(otherRot - (rot + Math.PI / 2)) > 0.7 &&
          zLocal > cab.depth / 2 - 5 &&
          zLocal < cab.depth / 2 + other.width / 2 + 12 &&
          Math.abs(xLocal - (-cab.width / 2 + other.depth / 2)) < 25
        ) {
          if (other.depth > 0 && Math.abs(other.depth - 60) > 0.5) {
            cab.cornerLeftDepth = other.depth;
          }
        }
      }
    }
  }
}

/**
 * Ajusta proporcionalmente los anchos de módulos flexibles dentro de sus rangos de catálogo
 * para sellar de esquina a esquina un tramo intermedio (ej. muro central de una cocina en U)
 * sin omitir módulos ni dejar huecos visibles.
 */
function autoFitRegularItemsToSpan(
  items: AiDesignModuleItem[],
  targetSpanCm: number,
  finishes: AiFinishesSpec | undefined,
  wallHeight: number
): AiDesignModuleItem[] {
  if (items.length === 0 || targetSpanCm <= 15) return items;

  const specsList = items.map((item) => {
    const { entry } = resolveApprovedModuleTool(item.tool);
    const enforced = enforceCatalogDimensions(entry, item.widthCm, item.heightCm, item.depthCm, wallHeight, []);
    let minW = entry.minWidth;
    if (!entry.fixedWidth && !entry.fixedDimensions) {
      if (item.hasSink || entry.variant === 'base_sink_2_doors') {
        minW = Math.max(minW, finishes?.sinkModel === 'alfa_twoc_f5858a' ? 90 : 80);
      }
      if (item.hasCooktop || entry.variant === 'base_cooktop_3_drawers') {
        minW = Math.max(minW, finishes?.cooktopModel === 'fdv_design_90' ? 90 : 80);
      }
    }
    const maxW = entry.maxWidth;
    const width = clamp(enforced.width, minW, maxW);
    const flexible = !entry.fixedWidth && !entry.fixedDimensions && maxW > minW;
    return { item, width, minW, maxW, flexible };
  });

  const currentSum = specsList.reduce((acc, s) => acc + s.width, 0);
  let remaining = targetSpanCm - currentSum;
  if (Math.abs(remaining) <= 0.25) return items;

  const totalExpandCap = specsList.reduce((acc, s) => acc + (s.flexible ? s.maxW - s.width : 0), 0);
  // Solo expandir automáticamente si el hueco es razonable (<= 60 cm) para no estirar artificialmente vacíos intencionales
  if (remaining > 0 && (remaining > 60 || totalExpandCap < 0.5)) {
    return items;
  }

  for (let pass = 0; pass < 6 && Math.abs(remaining) > 0.1; pass++) {
    const pool = specsList.filter((s) =>
      s.flexible && (remaining > 0 ? s.maxW - s.width > 0.05 : s.width - s.minW > 0.05)
    );
    if (pool.length === 0) break;
    const totalRoom = pool.reduce(
      (acc, s) => acc + (remaining > 0 ? s.maxW - s.width : s.width - s.minW),
      0
    );
    if (totalRoom <= 0.05) break;

    let applied = 0;
    for (const s of pool) {
      const cap = remaining > 0 ? s.maxW - s.width : s.width - s.minW;
      const share = (cap / totalRoom) * remaining;
      const delta = remaining > 0 ? Math.min(cap, share) : Math.max(-cap, share);
      s.width = Math.round((s.width + delta) * 10) / 10;
      applied += delta;
    }
    remaining = targetSpanCm - specsList.reduce((acc, s) => acc + s.width, 0);
    if (Math.abs(applied) < 0.05) break;
  }

  // Absorber cualquier residual de redondeo (<= 0.5 cm) en el último módulo flexible
  const finalResidual = Math.round((targetSpanCm - specsList.reduce((acc, s) => acc + s.width, 0)) * 10) / 10;
  if (Math.abs(finalResidual) > 0.01 && Math.abs(finalResidual) <= 1.0) {
    const lastFlex = [...specsList].reverse().find(
      (s) => s.flexible && s.width + finalResidual >= s.minW && s.width + finalResidual <= s.maxW
    );
    if (lastFlex) {
      lastFlex.width = Math.round((lastFlex.width + finalResidual) * 10) / 10;
    }
  }

  return specsList.map((s) =>
    s.flexible ? { ...s.item, widthCm: s.width } : s.item
  );
}

export function executeFullDesignAction(design: AiFullDesignAction): AiExecutionReport {
  const appliedSummary: string[] = [];
  const warnings: string[] = [];
  const adaptations: string[] = [];

  const prevState = useKitchenStore.getState();
  const walls = prevState.walls && prevState.walls.length > 0
    ? prevState.walls
    : generateWallsFromRoom(prevState.roomConfig);
  const roomPoly: [number, number][] = (prevState.roomConfig?.vertices || []).map((v) => [v.x, v.y]);
  const archElements = prevState.architecturalElements || [];

  const snapshot = {
    cabinets: JSON.parse(JSON.stringify(prevState.cabinets)),
    architecturalElements: JSON.parse(JSON.stringify(prevState.architecturalElements)),
    showSocle: prevState.showSocle,
    socleFinish: prevState.socleFinish,
    socleHeight: prevState.socleHeight || 10,
    golaSystem: prevState.golaSystem,
    countertopConfig: JSON.parse(JSON.stringify(prevState.countertopConfig)),
    islandBackConfig: JSON.parse(JSON.stringify(prevState.islandBackConfig)),
    mepPoints: JSON.parse(JSON.stringify(prevState.mepPoints)),
    handleConfig: JSON.parse(JSON.stringify(prevState.handleConfig)),
  };

  const zones = getAiDetectedZones();
  const targetZoneObj = findZoneByName(zones, design.targetZone);
  if (targetZoneObj && (targetZoneObj.type === 'courtyard' || targetZoneObj.type === 'patio')) {
    warnings.push(
      `La zona "${targetZoneObj.name}" está marcada como patio/vacío exterior y no recibe mobiliario interior.`
    );
    return {
      success: false,
      appliedSummary,
      warnings,
      adaptations,
      mepClashesCount: 0,
    };
  }
  const preserveOtherRooms = Boolean(
    design.preserveOtherZones ||
    design.replaceExistingCabinets === false ||
    (design.targetZone && zones.length > 1)
  );

  let placedCabinets: CabinetType[];
  if (design.replaceExistingCabinets === false) {
    placedCabinets = [...prevState.cabinets];
  } else if (preserveOtherRooms && targetZoneObj?.bounds) {
    // Reemplazar únicamente los muebles dentro de la zona objetivo, preservando los de otras habitaciones
    placedCabinets = prevState.cabinets.filter(
      (c) => !isPointInsideZone(c.position[0], c.position[2], targetZoneObj, 8)
    );
  } else if (preserveOtherRooms) {
    placedCabinets = [...prevState.cabinets];
  } else {
    placedCabinets = [];
  }
  const initialKeptIds = new Set(placedCabinets.map((c) => c.id));
  let sinkCabinetId: string | null = null;
  let cooktopCabinetId: string | null = null;

  const baseTexture = resolveApprovedTexture(
    design.finishes?.lowerDoorsTexture || design.finishes?.doorsTexture
  ).texture;
  const wallTexture = resolveApprovedTexture(
    design.finishes?.upperDoorsTexture || design.finishes?.doorsTexture
  ).texture;
  const structTexture = resolveApprovedTexture(
    design.finishes?.structureTexture || design.finishes?.doorsTexture
  ).texture;

  const placeItemOnWall = (
    wall: WallType,
    item: AiDesignModuleItem,
    sStart: number,
    isUpperTier: boolean,
    runHint?: Pick<AiWallRunSpec, 'facingDirection' | 'faceTowardZone' | 'wallSide'>
  ): { cabinet: CabinetType | null; nextCursor: number } => {
    const resolved = resolveApprovedModuleTool(item.tool);
    const { entry, specs, wasFallback } = resolved;
    if (wasFallback) {
      adaptations.push(`Módulo "${item.tool}" adaptado al módulo de catálogo "${entry.name}".`);
    }

    const enforced = enforceCatalogDimensions(
      entry,
      item.widthCm,
      item.heightCm,
      item.depthCm,
      wall.height || prevState.roomConfig.wallHeight || 250,
      adaptations
    );
    let { width } = enforced;
    const { height, depth } = enforced;

    // Validar ancho mínimo si trae lavaplatos o encimera asignados (solo si el módulo NO es de ancho fijo)
    if (!entry.fixedWidth) {
      if (item.hasSink || entry.variant === 'base_sink_2_doors') {
        const minSinkW = design.finishes?.sinkModel === 'alfa_twoc_f5858a' ? 90 : 80;
        if (width < minSinkW) width = clamp(minSinkW, entry.minWidth, entry.maxWidth);
      }
      if (item.hasCooktop || entry.variant === 'base_cooktop_3_drawers') {
        const minCookW = design.finishes?.cooktopModel === 'fdv_design_90' ? 90 : 80;
        if (width < minCookW) width = clamp(minCookW, entry.minWidth, entry.maxWidth);
      }
    }

    const [x1, z1] = wall.start;
    const [x2, z2] = wall.end;
    const wLen = Math.hypot(x2 - x1, z2 - z1);
    const uX = (x2 - x1) / wLen;
    const uZ = (z2 - z1) / wLen;
    const [nX, nZ] = resolveWallPlacementNormal(
      wall,
      roomPoly,
      runHint || {},
      zones,
      design.targetZone
    );
    const wallThick = wall.thickness || prevState.roomConfig.wallThickness || 20;
    const candIsCorner = isCornerModuleVariant(specs.variant);
    const cornerMargin = candIsCorner ? wallThick / 2 : wallThick / 2 + 2;
    const maxS = wLen - cornerMargin;

    const tierForRules: 'lower' | 'upper' | 'full' =
      specs.type === 'tall' || specs.type === 'closet' || specs.variant === 'deco_fridge'
        ? 'full'
        : isUpperTier || specs.type === 'wall' || specs.variant === 'deco_hood'
        ? 'upper'
        : 'lower';

    // Combinar aberturas arquitectónicas + ocupación real en esquinas perpendiculares + módulos ya instalados en este mismo muro
    const openingBlocks = buildWallOpeningsIntervals(wall, archElements, tierForRules);
    const perpCornerBlocks = buildPerpendicularCornerIntervals(
      wall,
      placedCabinets,
      roomPoly,
      tierForRules,
      candIsCorner,
      [nX, nZ]
    );
    const sameWallBlocks = buildSameWallOccupiedIntervals(
      wall,
      placedCabinets,
      roomPoly,
      tierForRules,
      [nX, nZ]
    );
    const allBlocked = [...openingBlocks, ...perpCornerBlocks, ...sameWallBlocks].sort(
      (a, b) => a.start - b.start
    );

    const flushDist = wallThick / 2 + depth / 2;
    const wallH = wall.height || prevState.roomConfig.wallHeight || 250;
    let centerY =
      specs.variant === 'wall_hood_new_flow'
        ? 145 + height / 2
        : specs.type === 'wall'
        ? 140 + height / 2
        : specs.variant === 'deco_hood'
        ? 145 + height / 2
        : height / 2;
    if (specs.type === 'wall' || specs.variant === 'deco_hood') {
      if (item.elevationCm !== undefined && Number.isFinite(Number(item.elevationCm))) {
        centerY = clampWallBottomElevation(Number(item.elevationCm), height, wallH) + height / 2;
      } else if (item.topElevationCm !== undefined && Number.isFinite(Number(item.topElevationCm))) {
        centerY = clampWallBottomElevation(Number(item.topElevationCm) - height, height, wallH) + height / 2;
      }
    }
    const rotation = Math.atan2(nX, nZ);

    // Buscar primer tramo libre que además pase colisión física + despeje de apertura frontal (puertas/cajones)
    let searchCursor = Math.max(cornerMargin, sStart);
    for (let attempt = 0; attempt < 18; attempt++) {
      const freeS = findNextFreeSpan(searchCursor, width, maxS, allBlocked);
      if (freeS === null) break;

      const centerS = freeS + width / 2;
      const rawPos: [number, number, number] = [
        x1 + centerS * uX + flushDist * nX,
        centerY,
        z1 + centerS * uZ + flushDist * nZ,
      ];

      const constrainedPos = constrainInsideRoomAndWalls(
        rawPos,
        rotation,
        width,
        depth,
        height,
        walls,
        roomPoly,
        archElements
      );

      let resolvedSpecs = specs;
      if (isCornerBlindVariant(specs.variant)) {
        const [rX, rZ] = getThreeRightVector(rotation);
        const rightDotU = rX * uX + rZ * uZ;
        const distToStart = freeS - wallThick / 2;
        const distToEnd = wLen - wallThick / 2 - (freeS + width);
        const cornerTowardEnd = distToEnd <= distToStart;
        const blindShouldBeRight =
          item.blindSide !== undefined
            ? item.blindSide === 'right'
            : cornerTowardEnd
            ? rightDotU >= 0
            : rightDotU < 0;
        const isWallBlind = specs.variant.startsWith('wall_corner_blind');
        resolvedSpecs = {
          ...specs,
          variant: isWallBlind
            ? blindShouldBeRight
              ? 'wall_corner_blind_right'
              : 'wall_corner_blind_left'
            : blindShouldBeRight
            ? 'corner_blind_right'
            : 'corner_blind_left',
        };
      }

      const candidateObj = {
        position: constrainedPos,
        width,
        depth,
        height,
        rotation,
        type: resolvedSpecs.type,
        variant: resolvedSpecs.variant,
        ...(isCornerBlindVariant(resolvedSpecs.variant)
          ? {
              blindWidth: resolvedSpecs.type === 'wall' ? depth : 60,
              cornerFillerFront: item.cornerFillerFrontCm ?? resolvedSpecs.cornerFillerFront ?? 5,
            }
          : {}),
      };

      const validPhysics = isCandidateValid(
        candidateObj as any,
        placedCabinets,
        walls,
        null,
        roomPoly,
        archElements
      );

      const validAccess = hasClearFrontAccessAndNoClash(
        candidateObj,
        placedCabinets,
        walls,
        archElements,
        roomPoly
      );

      if (validPhysics && validAccess) {
        const cab = buildCabinetObject(
          resolvedSpecs,
          width,
          height,
          depth,
          constrainedPos,
          rotation,
          item,
          baseTexture,
          wallTexture,
          structTexture
        );
        placedCabinets.push(cab);
        if (item.hasSink || cab.variant === 'base_sink_2_doors') {
          sinkCabinetId = cab.id;
        }
        if (item.hasCooktop || cab.variant === 'base_cooktop_3_drawers') {
          cooktopCabinetId = cab.id;
        }
        return { cabinet: cab, nextCursor: freeS + width };
      }

      // Avanzar en pasos de 10 cm para sortear esquinas, torres o bloqueos de abatimiento
      searchCursor = freeS + 10;
    }

    warnings.push(
      `Se omitió "${entry.name}" (${width} cm) en muro ${getEffectiveWallLabel(walls, walls.indexOf(wall))} porque no tenía despeje libre de apertura o invadía una esquina/abertura.`
    );
    return { cabinet: null, nextCursor: sStart };
  };

  // 1. Recorrer corridas de muros con estrategia "Corner-First" (anclaje geométrico exacto de esquinas primero,
  //    luego empaque continuo de módulos rectos sin huecos ni solapamientos en bases y en aéreos).
  const resolvedRuns = (design.wallRuns || [])
    .map((run) => {
      const found = findWallByLabel(walls, run.wallLabel);
      return found ? { run, wall: found.wall } : null;
    })
    .filter((x): x is { run: AiWallRunSpec; wall: WallType } => Boolean(x));

  const runNormalsByWallId = new Map<string, [number, number]>();
  for (const { run, wall } of resolvedRuns) {
    runNormalsByWallId.set(
      wall.id,
      resolveWallPlacementNormal(wall, roomPoly, run, zones, design.targetZone)
    );
  }

  const executeTierRunsCornerFirst = (isUpperTier: boolean) => {
    const tierKey: 'lower' | 'upper' = isUpperTier ? 'upper' : 'lower';
    const activeWallIdsForTier = new Set<string>();
    for (const { run, wall } of resolvedRuns) {
      const list = isUpperTier ? run.wallModules || [] : run.baseAndTallModules || [];
      if (list.length > 0) activeWallIdsForTier.add(wall.id);
    }

    const occupiedVertices = new Set<string>();
    const anchoredEndsByWallId = new Map<string, Set<'start' | 'end'>>();
    const markAnchoredEnd = (wallId: string, end: 'start' | 'end') => {
      let set = anchoredEndsByWallId.get(wallId);
      if (!set) {
        set = new Set<'start' | 'end'>();
        anchoredEndsByWallId.set(wallId, set);
      }
      set.add(end);
    };

    const handledIndicesByRun = new Map<AiWallRunSpec, Set<number>>();
    const markHandledIndex = (run: AiWallRunSpec, idx: number) => {
      let set = handledIndicesByRun.get(run);
      if (!set) {
        set = new Set<number>();
        handledIndicesByRun.set(run, set);
      }
      set.add(idx);
    };

    // Fase A: Recolectar y anclar todos los módulos esquineros del nivel exactamente contra su vértice interior
    interface CornerRequest {
      run: AiWallRunSpec;
      wall: WallType;
      item: AiDesignModuleItem;
      origIdx: number;
      totalItems: number;
      cornersInRunCount: number;
    }
    const cornerRequests: CornerRequest[] = [];
    for (const { run, wall } of resolvedRuns) {
      const list = isUpperTier ? run.wallModules || [] : run.baseAndTallModules || [];
      const cornerIndices: number[] = [];
      list.forEach((m, idx) => {
        if (isCornerModuleVariant(resolveApprovedModuleTool(m.tool).specs.variant)) {
          cornerIndices.push(idx);
        }
      });
      for (const idx of cornerIndices) {
        cornerRequests.push({
          run,
          wall,
          item: list[idx],
          origIdx: idx,
          totalItems: list.length,
          cornersInRunCount: cornerIndices.length,
        });
      }
    }

    // Priorizar esquineros con cornerWithWall/blindSide explícitos y luego muros con 2 esquinas (muro central de U)
    cornerRequests.sort((a, b) => {
      const aExp = (a.item.cornerWithWall ? 2 : 0) + (a.item.blindSide ? 1 : 0);
      const bExp = (b.item.cornerWithWall ? 2 : 0) + (b.item.blindSide ? 1 : 0);
      if (aExp !== bExp) return bExp - aExp;
      return b.cornersInRunCount - a.cornersInRunCount;
    });

    for (const req of cornerRequests) {
      const { run, wall, item, origIdx, totalItems } = req;
      markHandledIndex(run, origIdx);

      const resolved = resolveApprovedModuleTool(item.tool);
      const { entry, specs, wasFallback } = resolved;
      if (wasFallback) {
        adaptations.push(`Módulo "${item.tool}" adaptado al módulo de catálogo "${entry.name}".`);
      }

      const wallH = wall.height || prevState.roomConfig.wallHeight || 250;
      const enforced = enforceCatalogDimensions(entry, item.widthCm, item.heightCm, item.depthCm, wallH, adaptations);
      const { width, height, depth } = enforced;
      let centerY =
        specs.type === 'wall' ? 140 + height / 2 : height / 2;
      if (specs.type === 'wall') {
        if (item.elevationCm !== undefined && Number.isFinite(Number(item.elevationCm))) {
          centerY = clampWallBottomElevation(Number(item.elevationCm), height, wallH) + height / 2;
        } else if (item.topElevationCm !== undefined && Number.isFinite(Number(item.topElevationCm))) {
          centerY = clampWallBottomElevation(Number(item.topElevationCm) - height, height, wallH) + height / 2;
        }
      }

      const hostNormal =
        runNormalsByWallId.get(wall.id) ||
        resolveWallPlacementNormal(wall, roomPoly, run, zones, design.targetZone);
      const wallMatches = findInteriorCornersForWall(
        wall,
        hostNormal,
        walls,
        roomPoly,
        runNormalsByWallId
      );

      if (wallMatches.length === 0) {
        warnings.push(
          `No se encontró una esquina interior ortogonal en muro ${getEffectiveWallLabel(walls, walls.indexOf(wall))} para ubicar "${entry.name}".`
        );
        continue;
      }

      const targetPerpLabel = item.cornerWithWall
        ? findWallByLabel(walls, item.cornerWithWall, true)?.wall.id
        : undefined;
      const isCornerL = specs.variant === 'corner_l' || specs.variant === 'base_corner_l';

      const [hx1, hz1] = wall.start;
      const [hx2, hz2] = wall.end;
      const hLen = Math.max(1, Math.hypot(hx2 - hx1, hz2 - hz1));
      const hUX = (hx2 - hx1) / hLen;
      const hUZ = (hz2 - hz1) / hLen;
      const hRot = normalizeAngleRad(Math.atan2(hostNormal[0], hostNormal[1]));
      const [hRX, hRZ] = getThreeRightVector(hRot);
      const hRightDotU = hRX * hUX + hRZ * hUZ;

      const scoredMatches = wallMatches
        .map((m) => {
          let score = 0;
          if (targetPerpLabel && m.perpWall.id === targetPerpLabel) score += 10000;
          if (activeWallIdsForTier.has(m.perpWall.id)) score += 2000;
          if (occupiedVertices.has(m.vertexKey)) score -= 50000;
          if (!isCornerL && item.blindSide) {
            const expectedRight = m.hostEnd === 'end' ? hRightDotU >= 0 : hRightDotU < 0;
            if ((item.blindSide === 'right') === expectedRight) score += 1500;
          }
          if (totalItems > 1) {
            const wantsEnd = origIdx >= totalItems / 2;
            if ((wantsEnd && m.hostEnd === 'end') || (!wantsEnd && m.hostEnd === 'start')) {
              score += 400;
            }
          }
          return { match: m, score };
        })
        .sort((a, b) => b.score - a.score);

      // Si el esquinero apuntaba explícitamente a un muro perpendicular cuya esquina ya está ocupada, deduplicar
      if (targetPerpLabel) {
        const explicitMatch = wallMatches.find((m) => m.perpWall.id === targetPerpLabel);
        if (explicitMatch && occupiedVertices.has(explicitMatch.vertexKey)) {
          adaptations.push(
            `Se unificó un esquinero duplicado en el encuentro ${explicitMatch.hostLabel}-${explicitMatch.perpLabel} para evitar solapamientos.`
          );
          continue;
        }
      }

      // Si este muro tiene encuentros con otros muros activos en este nivel y TODOS esos encuentros ya tienen esquinero,
      // deduplicar en lugar de derramar el esquinero repetido hacia un muro inactivo del recinto.
      const activeWallMatches = scoredMatches.filter((sm) => activeWallIdsForTier.has(sm.match.perpWall.id));
      const availableActiveMatches = activeWallMatches.filter((sm) => !occupiedVertices.has(sm.match.vertexKey));
      if (activeWallMatches.length > 0 && availableActiveMatches.length === 0) {
        const dup = activeWallMatches[0].match;
        adaptations.push(
          `Se unificó un esquinero duplicado en el encuentro ${dup.hostLabel}-${dup.perpLabel} para evitar solapamientos.`
        );
        continue;
      }

      const availableMatches =
        availableActiveMatches.length > 0
          ? availableActiveMatches
          : scoredMatches.filter((sm) => !occupiedVertices.has(sm.match.vertexKey));
      if (availableMatches.length === 0) {
        const dup = scoredMatches[0]?.match;
        adaptations.push(
          `Se unificó un esquinero duplicado en el encuentro ${dup?.hostLabel || ''}-${dup?.perpLabel || ''} para evitar solapamientos.`
        );
        continue;
      }

      const tryPlaceOnCornerMatch = (matchToTry: InteriorCornerMatch): CabinetType | null => {
        const exact = computeExactCornerPlacement({
          match: matchToTry,
          baseVariant: specs.variant || (isUpperTier ? 'wall_corner_blind_right' : 'corner_blind_right'),
          width,
          depth,
          height,
          centerY,
          defaultWallThick: prevState.roomConfig.wallThickness || 20,
          item,
          walls,
          roomPoly,
          archElements,
        });
        if (!exact) return null;

        // Verificar aberturas arquitectónicas en el muro anfitrión (y en el perpendicular si es corner_l)
        const hostOpenings = buildWallOpeningsIntervals(matchToTry.hostWall, archElements, tierKey);
        const hitsHostOpening = hostOpenings.some(
          (b) => exact.hostSpan[0] < b.end - 0.5 && exact.hostSpan[1] > b.start + 0.5
        );
        if (hitsHostOpening) return null;
        if (exact.perpSpan) {
          const perpOpenings = buildWallOpeningsIntervals(matchToTry.perpWall, archElements, tierKey);
          const hitsPerpOpening = perpOpenings.some(
            (b) => exact.perpSpan![0] < b.end - 0.5 && exact.perpSpan![1] > b.start + 0.5
          );
          if (hitsPerpOpening) return null;
        }

        const candObj = {
          position: exact.position,
          width,
          depth,
          height,
          rotation: exact.rotation,
          type: specs.type,
          variant: exact.variant,
          blindWidth: exact.blindWidth,
          cornerFillerFront: exact.cornerFillerFront,
        };
        const validPhysics = isCandidateValid(
          candObj as any,
          placedCabinets,
          walls,
          null,
          roomPoly,
          archElements
        );
        const validAccess = hasClearFrontAccessAndNoClash(
          candObj,
          placedCabinets,
          walls,
          archElements,
          roomPoly
        );
        if (!validPhysics || !validAccess) return null;

        const resolvedSpecs = {
          ...specs,
          variant: exact.variant,
          blindWidth: exact.blindWidth ?? specs.blindWidth,
          cornerFillerFront: exact.cornerFillerFront ?? specs.cornerFillerFront,
          cornerFillerReturn: exact.cornerFillerReturn ?? specs.cornerFillerReturn,
        };
        return buildCabinetObject(
          resolvedSpecs,
          width,
          height,
          depth,
          exact.position,
          exact.rotation,
          item,
          baseTexture,
          wallTexture,
          structTexture
        );
      };

      let placedCornerCab: CabinetType | null = null;
      let usedMatch: InteriorCornerMatch | null = null;

      for (const { match } of availableMatches) {
        const cab = tryPlaceOnCornerMatch(match);
        if (cab) {
          placedCornerCab = cab;
          usedMatch = match;
          break;
        }
        // Fallback inteligente para esquineros ciegos: si el muro anfitrión tiene ventana/puerta en ese rincón,
        // intentar apoyar el mismo esquinero en el muro perpendicular del mismo vértice si también está activo.
        if (!isCornerL && activeWallIdsForTier.has(match.perpWall.id)) {
          const swappedMatch: InteriorCornerMatch = {
            hostWall: match.perpWall,
            hostLabel: match.perpLabel,
            hostEnd: match.perpEnd,
            hostNormal: match.perpNormal,
            perpWall: match.hostWall,
            perpLabel: match.hostLabel,
            perpEnd: match.hostEnd,
            perpNormal: match.hostNormal,
            perpThick: match.hostWall.thickness || prevState.roomConfig.wallThickness || 20,
            vertex: match.vertex,
            vertexKey: match.vertexKey,
          };
          const swappedCab = tryPlaceOnCornerMatch(swappedMatch);
          if (swappedCab) {
            placedCornerCab = swappedCab;
            usedMatch = swappedMatch;
            break;
          }
        }
      }

      if (placedCornerCab && usedMatch) {
        placedCabinets.push(placedCornerCab);
        occupiedVertices.add(usedMatch.vertexKey);
        markAnchoredEnd(usedMatch.hostWall.id, usedMatch.hostEnd);
        markAnchoredEnd(usedMatch.perpWall.id, usedMatch.perpEnd);
      } else {
        warnings.push(
          `Se omitió "${entry.name}" (${width} cm) en muro ${getEffectiveWallLabel(walls, walls.indexOf(wall))} porque la esquina estaba bloqueada por una abertura, torre o falta de espacio.`
        );
      }
    }

    // Fase B: Colocar los módulos rectos restantes en cada muro, sellando contra esquineros anclados
    for (const { run, wall } of resolvedRuns) {
      const rawList = isUpperTier ? run.wallModules || [] : run.baseAndTallModules || [];
      if (rawList.length === 0) continue;
      const handledSet = handledIndicesByRun.get(run);
      let regularItems = rawList.filter((_, idx) => !handledSet?.has(idx));
      if (regularItems.length === 0) continue;

      const wallThick = wall.thickness || prevState.roomConfig.wallThickness || 20;
      const wallH = wall.height || prevState.roomConfig.wallHeight || 250;
      const wLen = Math.hypot(wall.end[0] - wall.start[0], wall.end[1] - wall.start[1]);
      const wallNormal =
        runNormalsByWallId.get(wall.id) ||
        resolveWallPlacementNormal(wall, roomPoly, run, zones, design.targetZone);

      const anchoredEnds = anchoredEndsByWallId.get(wall.id);
      const hasCornerAtStart = Boolean(anchoredEnds?.has('start'));
      const hasCornerAtEnd = Boolean(anchoredEnds?.has('end'));

      const openingBlocks = buildWallOpeningsIntervals(wall, archElements, tierKey);
      const perpBlocks = buildPerpendicularCornerIntervals(
        wall,
        placedCabinets,
        roomPoly,
        tierKey,
        false,
        wallNormal
      );
      const sameWallBlocks = buildSameWallOccupiedIntervals(
        wall,
        placedCabinets,
        roomPoly,
        tierKey,
        wallNormal
      );
      const cornerAndWallBlocks = [...perpBlocks, ...sameWallBlocks];

      const startCornerBlocks = cornerAndWallBlocks.filter((b) => b.start <= wallThick / 2 + 15);
      const endCornerBlocks = cornerAndWallBlocks.filter((b) => b.end >= wLen - wallThick / 2 - 15);
      const spanStartAfterCorner =
        startCornerBlocks.length > 0
          ? Math.max(...startCornerBlocks.map((b) => b.end))
          : wallThick / 2 + 2;
      const spanEndBeforeCorner =
        endCornerBlocks.length > 0
          ? Math.min(...endCornerBlocks.map((b) => b.start))
          : wLen - wallThick / 2 - 2;

      const hasExplicitItemOffsets = regularItems.some(
        (m) => m.offsetFromStartCm !== undefined && Number.isFinite(Number(m.offsetFromStartCm))
      );

      // Si el muro tiene esquineros en AMBOS extremos (muro central de cocina en U) y no hay aberturas en medio,
      // auto-ajustar módulos flexibles dentro de sus rangos de catálogo para sellar de esquina a esquina.
      if (!hasExplicitItemOffsets && hasCornerAtStart && hasCornerAtEnd && spanEndBeforeCorner > spanStartAfterCorner + 20) {
        const hasMiddleOpening = openingBlocks.some(
          (b) => b.start < spanEndBeforeCorner - 0.5 && b.end > spanStartAfterCorner + 0.5
        );
        if (!hasMiddleOpening) {
          regularItems = autoFitRegularItemsToSpan(
            regularItems,
            spanEndBeforeCorner - spanStartAfterCorner,
            design.finishes,
            wallH
          );
        }
      }

      // Calcular cursor inicial: desacoplar startOffsetCm de bases vs wallStartOffsetCm de aéreos
      const rawRunOffset = isUpperTier ? run.wallStartOffsetCm : run.startOffsetCm;
      const defaultStart = wallThick / 2 + 2;
      let cursor =
        hasCornerAtStart
          ? spanStartAfterCorner
          : Math.max(defaultStart, Number(rawRunOffset) || defaultStart);

      // Si el muro conecta con esquina únicamente en su extremo `end` (ej. Muro A en L A-B o Muro D en U D-A-B),
      // empacar la corrida pegada hacia la esquina `end` para evitar huecos muertos antes del esquinero.
      if (!hasExplicitItemOffsets && !hasCornerAtStart && (hasCornerAtEnd || run.packTowardEnd)) {
        const totalRegularWidth = regularItems.reduce((sum, item) => {
          const { entry } = resolveApprovedModuleTool(item.tool);
          const enf = enforceCatalogDimensions(entry, item.widthCm, item.heightCm, item.depthCm, wallH, []);
          let w = enf.width;
          if (!entry.fixedWidth && !entry.fixedDimensions) {
            if (item.hasSink || entry.variant === 'base_sink_2_doors') {
              const minS = design.finishes?.sinkModel === 'alfa_twoc_f5858a' ? 90 : 80;
              if (w < minS) w = clamp(minS, entry.minWidth, entry.maxWidth);
            }
            if (item.hasCooktop || entry.variant === 'base_cooktop_3_drawers') {
              const minC = design.finishes?.cooktopModel === 'fdv_design_90' ? 90 : 80;
              if (w < minC) w = clamp(minC, entry.minWidth, entry.maxWidth);
            }
          }
          return sum + w;
        }, 0);

        const blockingBeforeEnd = [...openingBlocks, ...cornerAndWallBlocks].filter(
          (b) => b.end <= spanEndBeforeCorner + 0.5
        );
        const freeStartBeforeEnd = Math.max(
          defaultStart,
          blockingBeforeEnd.length > 0 ? Math.max(...blockingBeforeEnd.map((b) => b.end)) : defaultStart
        );
        const availableRightSpan = spanEndBeforeCorner - freeStartBeforeEnd;
        if (totalRegularWidth <= availableRightSpan + 0.5) {
          cursor = Math.max(
            freeStartBeforeEnd,
            Math.round((spanEndBeforeCorner - totalRegularWidth) * 10) / 10
          );
        }
      }

      for (const item of regularItems) {
        const startAt =
          item.offsetFromStartCm !== undefined
            ? Math.max(cursor, item.offsetFromStartCm)
            : cursor;
        const res = placeItemOnWall(wall, item, startAt, isUpperTier, run);
        cursor = res.nextCursor;
      }
    }
  };

  // 1a. Módulos de piso (esquineros base anclados primero + corridas rectas/torres/clósets)
  executeTierRunsCornerFirst(false);

  // 1b. Módulos aéreos / campanas (esquineros aéreos anclados primero + corridas aéreas desacopladas de startOffsetCm)
  executeTierRunsCornerFirst(true);

  // 1c. Sincronizar blindWidth (bases y aéreos) y profundidades de brazo en corner_l una vez instalados TODOS los niveles
  syncAllCornerCabinets(placedCabinets);

  // 2. Isla central ergonómica (evaluando muros y muebles de la zona Cocina si es planta multi-zona)
  let islandPlacedCount = 0;
  if (design.island?.enabled && Array.isArray(design.island.modules) && design.island.modules.length > 0) {
    const islandTex = resolveApprovedTexture(
      design.finishes?.islandDoorsTexture || design.finishes?.doorsTexture
    ).texture;

    const kitchenZoneForIsland =
      (targetZoneObj && targetZoneObj.bounds ? targetZoneObj : undefined) ||
      zones.find((z) => z.type === 'kitchen' && z.bounds);
    const islandZonePoly: [number, number][] = kitchenZoneForIsland?.bounds
      ? [
          [kitchenZoneForIsland.bounds.minX, kitchenZoneForIsland.bounds.minY],
          [kitchenZoneForIsland.bounds.maxX, kitchenZoneForIsland.bounds.minY],
          [kitchenZoneForIsland.bounds.maxX, kitchenZoneForIsland.bounds.maxY],
          [kitchenZoneForIsland.bounds.minX, kitchenZoneForIsland.bounds.maxY],
        ]
      : roomPoly;
    const islandZoneCabinets = kitchenZoneForIsland?.bounds
      ? placedCabinets.filter((c) => isPointInsideZone(c.position[0], c.position[2], kitchenZoneForIsland, 35))
      : placedCabinets;
    const islandZoneArch = kitchenZoneForIsland?.bounds
      ? archElements.filter((el) => isPointInsideZone(el.position[0], el.position[2], kitchenZoneForIsland, 35))
      : archElements;

    const islandRes = placeErgonomicIsland(
      design.island,
      islandZoneCabinets,
      walls,
      islandZonePoly,
      islandZoneArch,
      prevState.roomConfig.wallThickness || 20,
      islandTex,
      wallTexture,
      structTexture,
      appliedSummary,
      warnings,
      adaptations
    );
    // Sincronizar módulos isla recién creados hacia placedCabinets si se usó subconjunto filtrado por zona
    if (kitchenZoneForIsland?.bounds && islandRes.placedCount > 0) {
      const existingIds = new Set(placedCabinets.map((c) => c.id));
      for (const c of islandZoneCabinets) {
        if (!existingIds.has(c.id)) {
          placedCabinets.push(c);
        }
      }
    }
    islandPlacedCount = islandRes.placedCount;
    if (islandRes.sinkCabId) sinkCabinetId = islandRes.sinkCabId;
    if (islandRes.cooktopCabId) cooktopCabinetId = islandRes.cooktopCabId;
  }

  // 2b. Península ergonómica (Conexión Base Península + ala perpendicular)
  let peninsulaPlacedCount = 0;
  let peninsulaConnectorId: string | null = null;
  if (design.peninsula?.enabled && Array.isArray(design.peninsula.modules) && design.peninsula.modules.length > 0) {
    const peninsulaIslandTex = resolveApprovedTexture(
      design.finishes?.islandDoorsTexture || design.finishes?.doorsTexture
    ).texture;

    const kitchenZoneForPeninsula =
      (targetZoneObj && targetZoneObj.bounds ? targetZoneObj : undefined) ||
      zones.find((z) => z.type === 'kitchen' && z.bounds);
    const peninsulaZonePoly: [number, number][] = kitchenZoneForPeninsula?.bounds
      ? [
          [kitchenZoneForPeninsula.bounds.minX, kitchenZoneForPeninsula.bounds.minY],
          [kitchenZoneForPeninsula.bounds.maxX, kitchenZoneForPeninsula.bounds.minY],
          [kitchenZoneForPeninsula.bounds.maxX, kitchenZoneForPeninsula.bounds.maxY],
          [kitchenZoneForPeninsula.bounds.minX, kitchenZoneForPeninsula.bounds.maxY],
        ]
      : roomPoly;

    const penRes = placeErgonomicPeninsula(
      design.peninsula,
      placedCabinets,
      walls,
      peninsulaZonePoly,
      archElements,
      prevState.roomConfig.wallThickness || 20,
      zones,
      design.targetZone,
      peninsulaIslandTex,
      baseTexture,
      wallTexture,
      structTexture,
      appliedSummary,
      warnings,
      adaptations,
      design.finishes?.sinkModel,
      design.finishes?.cooktopModel
    );
    peninsulaPlacedCount = penRes.placedCount;
    peninsulaConnectorId = penRes.createdIds[0] || null;
    if (penRes.sinkCabId) sinkCabinetId = penRes.sinkCabId;
    if (penRes.cooktopCabId) cooktopCabinetId = penRes.cooktopCabId;
  }

  const newlyPlacedCabinets = placedCabinets.filter((c) => !initialKeptIds.has(c.id));
  const animatedIds = preserveOtherRooms
    ? newlyPlacedCabinets.map((c) => c.id)
    : placedCabinets.map((c) => c.id);

  // Aplicar gabinetes y guardar historial
  useKitchenStore.setState({
    history: [snapshot, ...(prevState.history || []).slice(0, 29)],
    future: [],
    cabinets: placedCabinets,
    activeCabinetId: null,
    viewMode: '3d',
  });

  appliedSummary.unshift(
    design.targetZone
      ? `Zona "${design.targetZone}": ${newlyPlacedCabinets.length} módulo(s) instalado(s) (total proyecto: ${placedCabinets.length})`
      : `Módulos instalados: ${placedCabinets.length} piezas del catálogo`
  );

  // Si esta ejecución solo instaló clósets preservando otras zonas, no sobrescribir acabados globales de cubierta/cocina
  const isClosetOnlyRun =
    newlyPlacedCabinets.length > 0 && newlyPlacedCabinets.every((c) => c.type === 'closet');

  if (!(isClosetOnlyRun && preserveOtherRooms)) {
    // Asegurar cubierta activa por defecto en diseño completo salvo que se deshabilite explícitamente
    const finishesWithCountertop: AiFinishesSpec = {
      countertopEnabled: isClosetOnlyRun ? false : true,
      ...(design.finishes || {}),
    };

    applyFinishesToStore(finishesWithCountertop, sinkCabinetId, cooktopCabinetId, appliedSummary, warnings, adaptations);
  }

  // Aplicar voladizo/cascada explícitos de isla después de finishes para que defaults del template no los sobrescriban
  if (islandPlacedCount > 0 && design.island && (design.island.overhangBackCm !== undefined || design.island.waterfallSides)) {
    const rawOverhangBack = Number(design.island.overhangBackCm);
    const safeOverhangBack = Number.isFinite(rawOverhangBack)
      ? clamp(Math.round(rawOverhangBack * 10) / 10, 0, 50)
      : undefined;
    useKitchenStore.getState().setCountertopConfig({
      enabled: true,
      ...(safeOverhangBack !== undefined ? { islandOverhangBackCm: safeOverhangBack } : {}),
      ...(design.island.waterfallSides
        ? {
            islandWaterfallLeft: true,
            islandWaterfallRight: true,
          }
        : {}),
    });
  }

  // Configurar voladizo/cascada solo en el extremo libre de la península (vía runOverrides para no contaminar otras islas)
  if (peninsulaPlacedCount > 0 && design.peninsula) {
    applyPeninsulaCountertopConfig(design.peninsula, peninsulaConnectorId);
  }

  if (Array.isArray(design.auxiliaryCountertops) && design.auxiliaryCountertops.length > 0) {
    applyAuxiliaryCountertopActions(
      { add: design.auxiliaryCountertops },
      appliedSummary,
      warnings,
      adaptations
    );
  }

  // Objetos de decoración opcionales solicitados en diseño completo (ej. pisos barra, plantas)
  if (Array.isArray(design.decorations) && design.decorations.length > 0) {
    for (const decoItem of design.decorations) {
      const stDeco = useKitchenStore.getState();
      const resolvedDeco = resolveApprovedModuleTool(decoItem.tool);
      const { entry, specs, wasFallback } = resolvedDeco;
      if (!isDecorationCabinet(specs)) continue;
      if (wasFallback) {
        adaptations.push(`Elemento "${decoItem.tool}" adaptado a "${entry.name}".`);
      }
      const dims = enforceCatalogDimensions(
        entry,
        decoItem.widthCm,
        decoItem.heightCm,
        decoItem.depthCm,
        stDeco.roomConfig.wallHeight || 250,
        adaptations
      );
      const slots = computeDecorationPlacements({
        specs,
        dims,
        item: decoItem,
        existingCabinets: stDeco.cabinets,
        walls: stDeco.walls && stDeco.walls.length > 0 ? stDeco.walls : walls,
        roomPoly,
        archElements,
        wallHeight: stDeco.roomConfig.wallHeight || 250,
        wallThickness: stDeco.roomConfig.wallThickness || 20,
        zones,
      });
      if (slots.length === 0) {
        warnings.push(`No se encontró espacio libre sin colisiones para ubicar "${entry.name}".`);
        continue;
      }
      const refCab = stDeco.cabinets.find((c) => c.type !== 'decoration');
      slots.forEach((slot, sIdx) => {
        const newId = `cab_ai_${Date.now()}_${sIdx}_${Math.random().toString(36).slice(2, 6)}`;
        useKitchenStore.getState().addCabinet({
          id: newId,
          type: specs.type,
          variant: specs.variant,
          width: dims.width,
          height: dims.height,
          depth: dims.depth,
          position: slot.position,
          rotation: slot.rotation,
          color: refCab?.color || '#FFFFFF',
          structureColor: refCab?.structureColor || '#FFFFFF',
          doorColor: refCab?.doorColor || '#FFFFFF',
          drawerFrontColor: refCab?.drawerFrontColor || '#FFFFFF',
          structureMaterial: refCab?.structureMaterial || 'melamina',
          doorMaterial: refCab?.doorMaterial || 'melamina',
          drawerFrontMaterial: refCab?.drawerFrontMaterial || 'melamina',
          shelvesCount: 1,
        });
        animatedIds.push(newId);
      });
      appliedSummary.push(
        slots.length > 1 ? `Agregados ${slots.length} × ${entry.name}` : `Agregado ${entry.name}`
      );
    }
  }

  if (animatedIds.length > 0) {
    startKitchenBuildAnimation(animatedIds, {
      animateFinishing: !preserveOtherRooms && !isClosetOnlyRun,
    });
  }

  const finalState = useKitchenStore.getState();
  const clashes = detectMepClashes(finalState.mepPoints, finalState.cabinets, finalState.countertopConfig);
  const criticalClashes = clashes.filter((c) => c.severity === 'critical');
  if (criticalClashes.length > 0) {
    warnings.push(`Se detectaron ${criticalClashes.length} interferencia(s) MEP en el panel de Instalaciones para revisión.`);
  }

  return {
    success: placedCabinets.length > 0,
    appliedSummary,
    warnings,
    adaptations,
    mepClashesCount: criticalClashes.length,
  };
}

export function executePatchDesignAction(patch: AiPatchDesignAction): AiExecutionReport {
  const appliedSummary: string[] = [];
  const warnings: string[] = [];
  const adaptations: string[] = [];

  const prevState = useKitchenStore.getState();
  const snapshot = {
    cabinets: JSON.parse(JSON.stringify(prevState.cabinets)),
    architecturalElements: JSON.parse(JSON.stringify(prevState.architecturalElements)),
    showSocle: prevState.showSocle,
    socleFinish: prevState.socleFinish,
    socleHeight: prevState.socleHeight || 10,
    golaSystem: prevState.golaSystem,
    countertopConfig: JSON.parse(JSON.stringify(prevState.countertopConfig)),
    islandBackConfig: JSON.parse(JSON.stringify(prevState.islandBackConfig)),
    mepPoints: JSON.parse(JSON.stringify(prevState.mepPoints)),
    handleConfig: JSON.parse(JSON.stringify(prevState.handleConfig)),
  };

  useKitchenStore.setState({
    history: [snapshot, ...(prevState.history || []).slice(0, 29)],
    future: [],
  });

  if (patch.clearIsland) {
    const currSt = useKitchenStore.getState();
    const currCabs = currSt.cabinets;
    const penWings = detectPeninsulaWings(currCabs);
    const penWingIds = new Set<string>();
    penWings.forEach((w) => w.wingCabinetIds.forEach((id) => penWingIds.add(id)));
    const removedIslandIds = new Set<string>();
    const remaining = currCabs.filter((c) => {
      if (c.type === 'island' && !penWingIds.has(c.id)) {
        removedIslandIds.add(c.id);
        return false;
      }
      return true;
    });
    if (removedIslandIds.size > 0) {
      useKitchenStore.setState({
        cabinets: remaining,
        ...(currSt.activeCabinetId && removedIslandIds.has(currSt.activeCabinetId) ? { activeCabinetId: null } : {}),
      });
      appliedSummary.push(`Se eliminó la isla central (${removedIslandIds.size} módulo(s))`);
    } else if (penWingIds.size > 0) {
      warnings.push('No existe una isla central independiente que eliminar (la península existente se conservó intacta).');
    }
  }

  if (patch.clearPeninsula) {
    const currCabs = useKitchenStore.getState().cabinets;
    const penWings = detectPeninsulaWings(currCabs);
    const penIds = new Set<string>();
    penWings.forEach((w) => {
      penIds.add(w.connector.id);
      w.wingCabinetIds.forEach((id) => penIds.add(id));
    });
    currCabs.forEach((c) => {
      if (c.isPeninsulaConnector) penIds.add(c.id);
    });
    if (penIds.size > 0) {
      const remaining = currCabs.filter((c) => !penIds.has(c.id));
      useKitchenStore.setState({ cabinets: remaining });
      appliedSummary.push(`Se eliminó la península (${penIds.size} módulo(s))`);
    }
  }

  if (Array.isArray(patch.removeCabinetIds) && patch.removeCabinetIds.length > 0) {
    const idSet = new Set(patch.removeCabinetIds);
    const currSt = useKitchenStore.getState();
    const before = currSt.cabinets.length;
    const remaining = currSt.cabinets.filter((c) => !idSet.has(c.id));
    useKitchenStore.setState({
      cabinets: remaining,
      ...(currSt.activeCabinetId && idSet.has(currSt.activeCabinetId) ? { activeCabinetId: null } : {}),
    });
    const removed = before - remaining.length;
    if (removed > 0) appliedSummary.push(`Eliminados ${removed} elemento(s)`);
  }

  if (Array.isArray(patch.removeByVariant) && patch.removeByVariant.length > 0) {
    const varSet = new Set<string>();
    for (const raw of patch.removeByVariant) {
      const norm = String(raw || '').trim().toLowerCase();
      if (!norm) continue;
      varSet.add(norm);
      if (norm.startsWith('place_')) {
        varSet.add(norm.replace(/^place_/, ''));
      }
    }
    const currSt = useKitchenStore.getState();
    const before = currSt.cabinets.length;
    const removedIds = new Set(
      currSt.cabinets
        .filter((c) => varSet.has((c.variant || '').toLowerCase()))
        .map((c) => c.id)
    );
    const remaining = currSt.cabinets.filter((c) => !removedIds.has(c.id));
    useKitchenStore.setState({
      cabinets: remaining,
      ...(currSt.activeCabinetId && removedIds.has(currSt.activeCabinetId) ? { activeCabinetId: null } : {}),
    });
    const removed = before - remaining.length;
    if (removed > 0) appliedSummary.push(`Eliminados ${removed} elemento(s) por tipo`);
  }

  // Girar muebles isla en 90° o 180° en bloque rígido atómico validando colisiones físicas y despeje frontal
  let islandMovedByBlock = false;
  let islandRotatedByBlock = false;
  const rotatedIslandIdSet = new Set<string>();

  if (patch.rotateIsland && !patch.clearIsland) {
    const st = useKitchenStore.getState();
    const penWingIdsForRot = new Set<string>();
    detectPeninsulaWings(st.cabinets).forEach((w) => w.wingCabinetIds.forEach((id) => penWingIdsForRot.add(id)));
    const allIslandCabs = st.cabinets.filter((c) => c.type === 'island' && !penWingIdsForRot.has(c.id));
    const requestedIds = Array.isArray(patch.rotateIsland.cabinetIds) && patch.rotateIsland.cabinetIds.length > 0
      ? new Set(patch.rotateIsland.cabinetIds)
      : null;

    if (requestedIds) {
      const hasNonIsland = st.cabinets.some((c) => requestedIds.has(c.id) && (c.type !== 'island' || penWingIdsForRot.has(c.id)));
      if (hasNonIsland) {
        warnings.push(
          'GIRO BLOQUEADO: SOLO SE PERMITE GIRAR MUEBLES DE ISLA EXENTA EN 90° O 180° (PARA CAMBIAR LA ORIENTACIÓN DE UNA PENÍNSULA USA peninsulaBackSide EN EL CONECTOR).'
        );
      }
    }

    const targetIslandCabs = requestedIds
      ? allIslandCabs.filter((c) => requestedIds.has(c.id))
      : allIslandCabs;

    if (targetIslandCabs.length === 0) {
      warnings.push(
        penWingIdsForRot.size > 0
          ? 'La península está acoplada a su conector y no se gira libremente; cambia peninsulaBackSide en el módulo Conexión Base Península.'
          : 'No existe ningún mueble isla en el diseño actual para girar.'
      );
    } else {
      let deltaDeg: 0 | 90 | 180 | 270 | null = null;
      let targetNormDeg: 0 | 90 | 180 | 270 | null = null;

      if (patch.rotateIsland.angleDeg !== undefined) {
        deltaDeg = normalizeQuarterTurnDegrees(Number(patch.rotateIsland.angleDeg));
      } else if (patch.rotateIsland.targetRotationDeg !== undefined) {
        targetNormDeg = normalizeQuarterTurnDegrees(Number(patch.rotateIsland.targetRotationDeg));
        if (targetNormDeg !== null) {
          const currentDeg =
            normalizeQuarterTurnDegrees(((targetIslandCabs[0].rotation || 0) * 180) / Math.PI) ?? 0;
          const diff = (((targetNormDeg - currentDeg) % 360) + 360) % 360;
          deltaDeg = diff === 0 || diff === 90 || diff === 180 || diff === 270 ? diff : null;
        }
      }

      if (deltaDeg === null) {
        warnings.push(
          'GIRO DE ISLA BLOQUEADO: SOLO SE PERMITEN GIROS EN ÁNGULOS DE 90° O 180° (MÚLTIPLOS EXACTOS DE 90°).'
        );
      } else if (deltaDeg === 0) {
        appliedSummary.push(
          targetNormDeg !== null
            ? `La isla ya se encontraba orientada a ${targetNormDeg}°`
            : 'La isla mantuvo su orientación actual'
        );
        targetIslandCabs.forEach((c) => rotatedIslandIdSet.add(c.id));
        islandRotatedByBlock = true;
      } else {
        const deltaRad = (deltaDeg * Math.PI) / 180;
        const targetIdSet = new Set(targetIslandCabs.map((c) => c.id));
        const otherCabs = st.cabinets.filter((c) => !targetIdSet.has(c.id));
        const roomPoly: [number, number][] = (st.roomConfig?.vertices || []).map((v) => [v.x, v.y]);

        // Calcular pivote geométrico (centro del bounding box real de los módulos isla a girar)
        let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
        for (const c of targetIslandCabs) {
          const box = getThreeCabinetBox2D(c);
          for (const [px, pz] of box.corners) {
            if (px < minX) minX = px;
            if (px > maxX) maxX = px;
            if (pz < minZ) minZ = pz;
            if (pz > maxZ) maxZ = pz;
          }
        }
        const pivotX = (minX + maxX) / 2;
        const pivotZ = (minZ + maxZ) / 2;

        // Si en el mismo patch viene moveIsland para toda la isla, combinarlo en el mismo bloque atómico
        const combineMove = !requestedIds && Boolean(patch.moveIsland);
        const moveDx = combineMove ? Number(patch.moveIsland?.deltaXCm) || 0 : 0;
        const moveDz = combineMove ? Number(patch.moveIsland?.deltaZCm) || 0 : 0;

        const rotatedIslandCabs = targetIslandCabs.map((c) => {
          const [rx, rz] = rotatePointXZThree(c.position[0], c.position[2], pivotX, pivotZ, deltaRad);
          return {
            ...c,
            position: [
              Math.round((rx + moveDx) * 10) / 10,
              c.position[1],
              Math.round((rz + moveDz) * 10) / 10,
            ] as [number, number, number],
            rotation: normalizeRotationRad((c.rotation || 0) + deltaRad),
          };
        });

        let blockedByPhysics = false;
        let blockedByAccess = false;
        for (const cand of rotatedIslandCabs) {
          const validPhysics = isCandidateValid(
            cand as any,
            otherCabs,
            st.walls,
            null,
            roomPoly,
            st.architecturalElements
          );
          if (!validPhysics) {
            blockedByPhysics = true;
            break;
          }
          const validAccess = hasClearFrontAccessAndNoClash(
            {
              position: cand.position,
              width: cand.width,
              depth: cand.depth,
              height: cand.height,
              rotation: cand.rotation || 0,
              type: cand.type,
              variant: cand.variant,
            },
            otherCabs,
            st.walls,
            st.architecturalElements,
            roomPoly
          );
          if (!validAccess) {
            blockedByAccess = true;
            break;
          }
        }

        const rawAngle = patch.rotateIsland.angleDeg !== undefined ? Math.round(Number(patch.rotateIsland.angleDeg)) : null;
        const angleLabel =
          rawAngle === -90
            ? '-90°'
            : deltaDeg === 270
            ? '-90° (270°)'
            : `${deltaDeg}°`;

        if (!blockedByPhysics && !blockedByAccess) {
          const rotatedById = new Map(rotatedIslandCabs.map((c) => [c.id, c]));
          const nextCabinets = st.cabinets.map((c) => rotatedById.get(c.id) || c);
          useKitchenStore.setState({ cabinets: nextCabinets });
          targetIslandCabs.forEach((c) => rotatedIslandIdSet.add(c.id));
          islandRotatedByBlock = true;
          if (combineMove && (Math.abs(moveDx) > 0.05 || Math.abs(moveDz) > 0.05)) {
            islandMovedByBlock = true;
          }
          const finalDeg = Math.round(((rotatedIslandCabs[0].rotation || 0) * 180) / Math.PI) % 360;
          const moveParts: string[] = [];
          if (combineMove && Math.abs(moveDx) > 0.05) moveParts.push(`${moveDx > 0 ? '+' : ''}${Math.round(moveDx)} cm en X`);
          if (combineMove && Math.abs(moveDz) > 0.05) moveParts.push(`${moveDz > 0 ? '+' : ''}${Math.round(moveDz)} cm en Z`);
          const moveNote = moveParts.length > 0 ? ` y desplazada (${moveParts.join(', ')})` : '';
          appliedSummary.push(
            `Isla girada ${angleLabel} (orientación final ${finalDeg}°)${moveNote}`
          );
        } else if (blockedByPhysics) {
          warnings.push(
            `GIRO DE ISLA BLOQUEADO: NO SE PUDO GIRAR LA ISLA ${angleLabel} PORQUE COLISIONARÍA CON UN MURO, PILAR, OTRO MUEBLE O SALDRÍA DEL RECINTO.`
          );
        } else {
          warnings.push(
            `GIRO DE ISLA BLOQUEADO POR FALTA DE DESPEJE FRONTAL: NO SE PUDO GIRAR LA ISLA ${angleLabel} PORQUE SUS PUERTAS O CAJONES QUEDARÍAN CON MENOS DE 54 CM DE APERTURA LIBRE O BLOQUEARÍAN LA APERTURA DE OTRO MUEBLE.`
          );
        }
      }
    }
  }

  // Mover la isla completa en bloque atómico validando muros, límites y despeje frontal
  if (patch.moveIsland && !patch.clearIsland && !islandMovedByBlock) {
    const dx = Number(patch.moveIsland.deltaXCm) || 0;
    const dz = Number(patch.moveIsland.deltaZCm) || 0;
    if (Math.abs(dx) > 0.05 || Math.abs(dz) > 0.05) {
      const st = useKitchenStore.getState();
      const penWingIdsForMove = new Set<string>();
      detectPeninsulaWings(st.cabinets).forEach((w) => w.wingCabinetIds.forEach((id) => penWingIdsForMove.add(id)));
      const islandCabs = st.cabinets.filter((c) => c.type === 'island' && !penWingIdsForMove.has(c.id));
      const nonIslandCabs = st.cabinets.filter((c) => c.type !== 'island' || penWingIdsForMove.has(c.id));
      const roomPoly: [number, number][] = (st.roomConfig?.vertices || []).map((v) => [v.x, v.y]);

      if (islandCabs.length === 0) {
        warnings.push(
          penWingIdsForMove.size > 0
            ? 'La península está acoplada a su conector y no se desplaza libremente con moveIsland.'
            : 'No existe una isla en el diseño actual para desplazar.'
        );
      } else {
        const movedIslandCabs = islandCabs.map((c) => ({
          ...c,
          position: [
            Math.round((c.position[0] + dx) * 10) / 10,
            c.position[1],
            Math.round((c.position[2] + dz) * 10) / 10,
          ] as [number, number, number],
        }));

        let allValid = true;
        for (const cand of movedIslandCabs) {
          const validPhysics = isCandidateValid(
            cand as any,
            nonIslandCabs,
            st.walls,
            null,
            roomPoly,
            st.architecturalElements
          );
          const validAccess = hasClearFrontAccessAndNoClash(
            {
              position: cand.position,
              width: cand.width,
              depth: cand.depth,
              height: cand.height,
              rotation: cand.rotation || 0,
              type: cand.type,
              variant: cand.variant,
            },
            nonIslandCabs,
            st.walls,
            st.architecturalElements,
            roomPoly
          );
          if (!validPhysics || !validAccess) {
            allValid = false;
            break;
          }
        }

        if (allValid) {
          const movedById = new Map(movedIslandCabs.map((c) => [c.id, c]));
          const nextCabinets = st.cabinets.map((c) => movedById.get(c.id) || c);
          useKitchenStore.setState({ cabinets: nextCabinets });
          islandMovedByBlock = true;
          const parts: string[] = [];
          if (Math.abs(dx) > 0.05) parts.push(`${dx > 0 ? '+' : ''}${Math.round(dx)} cm en X`);
          if (Math.abs(dz) > 0.05) parts.push(`${dz > 0 ? '+' : ''}${Math.round(dz)} cm en Z`);
          appliedSummary.push(`Isla desplazada (${parts.join(', ')})`);
        } else {
          warnings.push(
            'No se pudo desplazar la isla esa distancia porque invadiría un muro, el límite del recinto o bloquearía la apertura de otro mueble.'
          );
        }
      }
    }
  }

  // Actualizar módulos existentes respetando estrictamente medidas fijas/normativas de catálogo y colisiones
  const pendingMoves: Array<{
    cabinetId: string;
    newPosition: [number, number, number];
    newRotation?: number;
    hasPositionChange: boolean;
    hasRotationChange: boolean;
    label: string;
  }> = [];

  for (const upd of patch.updateCabinets || []) {
    const cab = useKitchenStore.getState().cabinets.find((c) => c.id === upd.cabinetId);
    if (!cab) continue;
    const catEntry = findCatalogEntryForCabinet(cab);
    const changes: Partial<CabinetType> = {};

    if (upd.widthCm !== undefined) {
      if (catEntry?.fixedWidth || catEntry?.fixedDimensions) {
        warnings.push(`${catEntry.name} tiene ancho fijo (${catEntry.defaultWidth} cm) y no puede redimensionarse.`);
      } else {
        const isBlindPenConn =
          cab.isPeninsulaConnector &&
          (upd.peninsulaConnectorMode === 'corner_blind' ||
            (!upd.peninsulaConnectorMode && cab.peninsulaConnectorMode === 'corner_blind'));
        const minW = isBlindPenConn ? 80 : catEntry?.minWidth ?? 15;
        const maxW = isBlindPenConn ? 160 : catEntry?.maxWidth ?? 120;
        changes.width = clamp(Number(upd.widthCm), minW, maxW);
      }
    }
    if (upd.heightCm !== undefined) {
      if (catEntry?.fixedDimensions) {
        warnings.push(`${catEntry.name} tiene alto fijo (${catEntry.defaultHeight} cm).`);
      } else {
        changes.height = clamp(Number(upd.heightCm), catEntry?.minHeight ?? 35, catEntry?.maxHeight ?? 240);
      }
    }
    if (upd.depthCm !== undefined) {
      if (catEntry?.fixedDimensions) {
        warnings.push(`${catEntry.name} tiene profundidad fija (${catEntry.defaultDepth} cm).`);
      } else {
        changes.depth = clamp(Number(upd.depthCm), catEntry?.minDepth ?? 25, catEntry?.maxDepth ?? 110);
      }
    }
    if (upd.hingeSide === 'left' || upd.hingeSide === 'right') changes.hingeSide = upd.hingeSide;
    if (upd.doorTexture) {
      const tex = resolveApprovedTexture(upd.doorTexture);
      changes.doorColor = tex.texture.url;
      changes.doorMaterial = tex.texture.material;
      changes.drawerFrontColor = tex.texture.url;
      changes.drawerFrontMaterial = tex.texture.material;
    }

    const wallHeight = useKitchenStore.getState().roomConfig.wallHeight || 250;
    const isUpperHeightEditable = cab.type === 'wall' || cab.variant === 'deco_hood';
    const hasVerticalUpdate =
      upd.elevationCm !== undefined ||
      upd.topElevationCm !== undefined ||
      upd.deltaYCm !== undefined;

    if (hasVerticalUpdate) {
      if (!isUpperHeightEditable) {
        warnings.push(`${getCabinetLabel(cab, 0)} es un módulo de piso y no puede cambiar su elevación vertical.`);
      } else {
        const effHeight = changes.height ?? cab.height;
        const currentBottom = cab.position[1] - cab.height / 2;
        let desiredBottom = currentBottom;

        if (upd.elevationCm !== undefined && Number.isFinite(Number(upd.elevationCm))) {
          desiredBottom = Number(upd.elevationCm);
        } else if (upd.topElevationCm !== undefined && Number.isFinite(Number(upd.topElevationCm))) {
          desiredBottom = Number(upd.topElevationCm) - effHeight;
        } else if (upd.deltaYCm !== undefined && Number.isFinite(Number(upd.deltaYCm))) {
          desiredBottom = currentBottom + Number(upd.deltaYCm);
        }

        const clampedBottom = clampWallBottomElevation(desiredBottom, effHeight, wallHeight);
        const nextY = Math.round((clampedBottom + effHeight / 2) * 10) / 10;
        changes.position = [cab.position[0], nextY, cab.position[2]];
      }
    }

    if (upd.overFridgeFrontType === '2_doors' || upd.overFridgeFrontType === 'lift_up') {
      if (cab.variant === 'wall_over_fridge') {
        changes.overFridgeFrontType = upd.overFridgeFrontType;
        changes.openElements = {};
      }
    }

    if (upd.leftCoverPanel !== undefined || upd.rightCoverPanel !== undefined) {
      if (cab.type === 'decoration') {
        warnings.push(`${getCabinetLabel(cab, 0)} es equipamiento decorativo/electrodoméstico y no admite tapas laterales.`);
      } else {
        if (upd.leftCoverPanel !== undefined) {
          changes.leftCoverPanel = buildCoverPanelFromInput(
            upd.leftCoverPanel,
            cab.leftCoverPanel,
            cab,
            adaptations
          );
        }
        if (upd.rightCoverPanel !== undefined) {
          changes.rightCoverPanel = buildCoverPanelFromInput(
            upd.rightCoverPanel,
            cab.rightCoverPanel,
            cab,
            adaptations
          );
        }
      }
    }

    const hasShelfUpdate =
      upd.shelvesCount !== undefined ||
      upd.shelvesCountLower !== undefined ||
      upd.shelvesCountUpper !== undefined;

    if (hasShelfUpdate) {
      if (!cabinetSupportsShelves(cab)) {
        warnings.push(`${getCabinetLabel(cab, 0)} no admite configuración de repisas interiores.`);
      } else if (isCabinetWithSplitDoors(cab)) {
        const maxUpper =
          cab.variant === 'tall_oven_vent' || cab.variant === 'tall_oven_micro'
            ? 3
            : cab.variant === 'tall_microwave_niche'
            ? 5
            : 6;
        if (upd.shelvesCountLower !== undefined && Number.isFinite(Number(upd.shelvesCountLower))) {
          changes.shelvesCountLower = clamp(Math.round(Number(upd.shelvesCountLower)), 0, 4);
        }
        if (upd.shelvesCountUpper !== undefined && Number.isFinite(Number(upd.shelvesCountUpper))) {
          changes.shelvesCountUpper = clamp(Math.round(Number(upd.shelvesCountUpper)), 0, maxUpper);
        }
        if (
          upd.shelvesCount !== undefined &&
          upd.shelvesCountLower === undefined &&
          upd.shelvesCountUpper === undefined &&
          Number.isFinite(Number(upd.shelvesCount))
        ) {
          const total = clamp(Math.round(Number(upd.shelvesCount)), 0, 4 + maxUpper);
          const lower = Math.min(total, 1);
          const upper = clamp(total - lower, 0, maxUpper);
          changes.shelvesCountLower = lower;
          changes.shelvesCountUpper = upper;
        }
      } else if (upd.shelvesCount !== undefined && Number.isFinite(Number(upd.shelvesCount))) {
        changes.shelvesCount = clamp(Math.round(Number(upd.shelvesCount)), 0, 8);
      }
    }

    if (upd.isOpen !== undefined || upd.openElements !== undefined) {
      const interactive = getCabinetInteractiveElements(cab);
      if (interactive.length === 0) {
        warnings.push(`${getCabinetLabel(cab, 0)} no tiene puertas ni cajones abatibles/extraíbles.`);
      } else {
        const nextOpenElements: Record<string, boolean> = { ...(cab.openElements || {}) };
        if (upd.isOpen !== undefined) {
          const flag = Boolean(upd.isOpen);
          interactive.forEach((el) => {
            nextOpenElements[el.key] = flag;
          });
          changes.isOpen = flag;
        }
        if (upd.openElements && typeof upd.openElements === 'object') {
          for (const [k, v] of Object.entries(upd.openElements)) {
            if (typeof v === 'boolean') {
              nextOpenElements[k] = v;
            }
          }
        }
        changes.openElements = nextOpenElements;
      }
    }

    let shouldResyncPeninsulaWing = false;
    let preUpdateWingIds: Set<string> | undefined;
    if (cab.isPeninsulaConnector) {
      const preMatch = detectPeninsulaWings(useKitchenStore.getState().cabinets).find(
        (w) => w.connector.id === cab.id
      );
      if (preMatch && preMatch.wingCabinetIds.size > 0) {
        preUpdateWingIds = new Set(preMatch.wingCabinetIds);
      }
      if (changes.width !== undefined || changes.depth !== undefined) {
        shouldResyncPeninsulaWing = true;
      }
    }
    if (
      cab.isPeninsulaConnector &&
      (upd.peninsulaConnectorMode !== undefined || upd.peninsulaBackSide !== undefined)
    ) {
      const frame = getPeninsulaConnectorFrame(cab);
      const nextMode =
        upd.peninsulaConnectorMode === 'exterior_door' ||
        upd.peninsulaConnectorMode === 'exterior_open' ||
        upd.peninsulaConnectorMode === 'corner_blind'
          ? upd.peninsulaConnectorMode
          : frame.mode;
      const nextBackSide =
        upd.peninsulaBackSide === 'left' || upd.peninsulaBackSide === 'right'
          ? upd.peninsulaBackSide
          : frame.backSide;

      changes.isPeninsulaConnector = true;
      changes.peninsulaConnectorMode = nextMode;
      changes.peninsulaBackSide = nextBackSide;

      if (nextMode === 'corner_blind') {
        changes.variant = nextBackSide === 'left' ? 'corner_blind_left' : 'corner_blind_right';
        changes.rotation = normalizeAngleRad(frame.wallRot);
        if ((changes.width ?? cab.width) < 80) {
          changes.width = 100;
        }
        changes.blindWidth = cab.blindWidth || 60;
        changes.cornerFillerFront = cab.cornerFillerFront ?? 5;
        changes.cornerFillerReturn = cab.cornerFillerReturn ?? 5;
      } else {
        changes.variant = nextMode === 'exterior_open' ? 'open' : '1_door';
        changes.rotation = normalizeAngleRad(
          frame.wallRot + (nextBackSide === 'left' ? -Math.PI / 2 : Math.PI / 2)
        );
        if (frame.mode === 'corner_blind' && upd.widthCm === undefined && cab.width > 90) {
          changes.width = 60;
        }
      }
      if (nextMode !== frame.mode || nextBackSide !== frame.backSide) {
        shouldResyncPeninsulaWing = true;
      }
    }

    // Configuración y anclaje exacto de esquineros (base ciego, aéreo ciego y esquinero en L) en patchDesign.updateCabinets
    const isRegularCornerCab = !cab.isPeninsulaConnector && isCornerModuleVariant(cab.variant);
    let cornerConnectedUpdates: Array<{ id: string; position: [number, number, number]; rotation: number }> = [];
    if (
      isRegularCornerCab &&
      (upd.blindSide !== undefined ||
        upd.cornerFillerFrontCm !== undefined ||
        upd.cornerFillerReturnCm !== undefined ||
        upd.snapToCorner ||
        upd.cornerWithWall !== undefined)
    ) {
      const stCorner = useKitchenStore.getState();
      const roomPolyCorner: [number, number][] = (stCorner.roomConfig?.vertices || []).map((v) => [v.x, v.y]);
      const effWallsCorner = stCorner.walls && stCorner.walls.length > 0 ? stCorner.walls : generateWallsFromRoom(stCorner.roomConfig);
      const isBlindCab = isCornerBlindVariant(cab.variant);

      if (isBlindCab) {
        if (upd.cornerFillerFrontCm !== undefined && Number.isFinite(Number(upd.cornerFillerFrontCm))) {
          changes.cornerFillerFront = clamp(Math.round(Number(upd.cornerFillerFrontCm) * 10) / 10, 2, 20);
        }
        if (upd.cornerFillerReturnCm !== undefined && Number.isFinite(Number(upd.cornerFillerReturnCm))) {
          changes.cornerFillerReturn = clamp(Math.round(Number(upd.cornerFillerReturnCm) * 10) / 10, 2, 20);
        }
        if (upd.blindSide === 'left' || upd.blindSide === 'right') {
          const isWallBlindCab = Boolean(cab.variant?.startsWith('wall_corner_blind'));
          changes.variant = isWallBlindCab
            ? upd.blindSide === 'left'
              ? 'wall_corner_blind_left'
              : 'wall_corner_blind_right'
            : upd.blindSide === 'left'
            ? 'corner_blind_left'
            : 'corner_blind_right';
        }
      }

      if (upd.snapToCorner || upd.cornerWithWall !== undefined || upd.blindSide !== undefined) {
        const targetHostWall =
          (upd.wallLabel ? findWallByLabel(effWallsCorner, upd.wallLabel, true)?.wall : undefined) ||
          findWallForCabinetByNormal(cab, effWallsCorner, roomPolyCorner)?.wall;
        const targetPerpWall = upd.cornerWithWall
          ? findWallByLabel(effWallsCorner, upd.cornerWithWall, true)?.wall
          : undefined;
        let snappedExact = false;

        if (targetHostWall) {
          const hostNormal = resolveWallPlacementNormal(
            targetHostWall,
            roomPolyCorner,
            upd,
            getAiDetectedZones()
          );
          const matches = findInteriorCornersForWall(
            targetHostWall,
            hostNormal,
            effWallsCorner,
            roomPolyCorner
          );
          const [hx1, hz1] = targetHostWall.start;
          const [hx2, hz2] = targetHostWall.end;
          const hLen = Math.max(1, Math.hypot(hx2 - hx1, hz2 - hz1));
          const hUX = (hx2 - hx1) / hLen;
          const hUZ = (hz2 - hz1) / hLen;
          const hRot = normalizeAngleRad(Math.atan2(hostNormal[0], hostNormal[1]));
          const [hRX, hRZ] = getThreeRightVector(hRot);
          const hRightDotU = hRX * hUX + hRZ * hUZ;

          const pickedMatch = matches
            .map((m) => {
              let sc = 0;
              if (targetPerpWall && m.perpWall.id === targetPerpWall.id) sc += 10000;
              if (isBlindCab && upd.blindSide) {
                const expRight = m.hostEnd === 'end' ? hRightDotU >= 0 : hRightDotU < 0;
                if ((upd.blindSide === 'right') === expRight) sc += 2000;
              }
              sc -= Math.hypot(cab.position[0] - m.vertex[0], cab.position[2] - m.vertex[1]) * 0.1;
              return { m, sc };
            })
            .sort((a, b) => b.sc - a.sc)[0]?.m;

          if (pickedMatch) {
            const effW = changes.width ?? cab.width;
            const effD = changes.depth ?? cab.depth;
            const effH = changes.height ?? cab.height;
            const effY = changes.position ? changes.position[1] : cab.position[1];
            const exact = computeExactCornerPlacement({
              match: pickedMatch,
              baseVariant: (changes.variant as string) || cab.variant || 'corner_blind_right',
              width: effW,
              depth: effD,
              height: effH,
              centerY: effY,
              defaultWallThick: stCorner.roomConfig.wallThickness || 20,
              item: {
                cornerFillerFrontCm: changes.cornerFillerFront ?? cab.cornerFillerFront,
                cornerFillerReturnCm: changes.cornerFillerReturn ?? cab.cornerFillerReturn,
              },
              walls: effWallsCorner,
              roomPoly: roomPolyCorner,
              archElements: stCorner.architecturalElements,
            });
            if (exact) {
              changes.position = exact.position;
              changes.rotation = exact.rotation;
              changes.variant = exact.variant;
              if (exact.cornerFillerFront !== undefined) changes.cornerFillerFront = exact.cornerFillerFront;
              if (exact.cornerFillerReturn !== undefined) changes.cornerFillerReturn = exact.cornerFillerReturn;
              snappedExact = true;
            }
          }
        }

        if (!snappedExact) {
          const snap = findCornerSnapForCabinet(
            {
              ...cab,
              variant: (changes.variant as string) || cab.variant,
              width: changes.width ?? cab.width,
              depth: changes.depth ?? cab.depth,
              height: changes.height ?? cab.height,
              cornerFillerFront: changes.cornerFillerFront ?? cab.cornerFillerFront,
              cornerFillerReturn: changes.cornerFillerReturn ?? cab.cornerFillerReturn,
            },
            stCorner.cabinets,
            effWallsCorner,
            roomPolyCorner,
            upd.blindSide || 'auto'
          );
          if (snap) {
            changes.position = snap.position;
            changes.rotation = snap.rotation;
            if (snap.blindWidth !== undefined) changes.blindWidth = snap.blindWidth;
            if (snap.connectedUpdates?.length) {
              cornerConnectedUpdates = snap.connectedUpdates;
            }
          }
        }
      }
    }

    if (Object.keys(changes).length > 0) {
      useKitchenStore.getState().updateCabinet(cab.id, changes);
      if (cornerConnectedUpdates.length > 0) {
        const stAfterCorner = useKitchenStore.getState();
        for (const cu of cornerConnectedUpdates) {
          stAfterCorner.updateCabinet(cu.id, { position: cu.position, rotation: cu.rotation });
        }
      }
      if (shouldResyncPeninsulaWing) {
        resyncPeninsulaWingCabinets(cab.id, preUpdateWingIds);
      }
      appliedSummary.push(`Actualizado ${getCabinetLabel(cab, 0)}`);
    }

    // Recopilar cambios de posición XZ y rotación (muebles isla en 90°/180° y objetos de decoración en cualquier ángulo) para validarlos en lote atómico
    const skipRedundantIslandMove = islandMovedByBlock && cab.type === 'island';
    const skipRedundantIslandRotate = islandRotatedByBlock && rotatedIslandIdSet.has(cab.id);
    {
      const stNow = useKitchenStore.getState();
      const freshCab = stNow.cabinets.find((c) => c.id === cab.id) || cab;
      const isDeco = isDecorationCabinet(freshCab);
      const hasSemanticDecoRelocate =
        isDeco && Boolean(upd.placementTarget || upd.wallLabel);

      const hasPosUpdate =
        !skipRedundantIslandMove &&
        (upd.deltaXCm !== undefined ||
          upd.deltaZCm !== undefined ||
          upd.xCm !== undefined ||
          upd.zCm !== undefined ||
          (Array.isArray(upd.position) && upd.position.length >= 3) ||
          hasSemanticDecoRelocate);

      const hasRotUpdate =
        !skipRedundantIslandRotate &&
        (upd.deltaRotationDeg !== undefined || upd.rotationDeg !== undefined);

      let nextX = freshCab.position[0];
      let nextZ = freshCab.position[2];
      let hasPositionChange = false;
      let nextRotation: number | undefined;
      let hasRotationChange = false;

      if (hasSemanticDecoRelocate) {
        const roomPolyNow: [number, number][] = (stNow.roomConfig?.vertices || []).map((v) => [v.x, v.y]);
        const slots = computeDecorationPlacements({
          specs: { type: freshCab.type, variant: freshCab.variant },
          dims: { width: freshCab.width, height: freshCab.height, depth: freshCab.depth },
          item: {
            placementTarget: upd.placementTarget,
            targetCabinetId: upd.targetCabinetId,
            wallLabel: upd.wallLabel,
            offsetFromStartCm: upd.offsetFromStartCm,
            facingDirection: upd.facingDirection,
            faceTowardZone: upd.faceTowardZone,
            wallSide: upd.wallSide,
            rotationDeg: upd.rotationDeg,
            count: 1,
          },
          existingCabinets: stNow.cabinets,
          walls: stNow.walls,
          roomPoly: roomPolyNow,
          archElements: stNow.architecturalElements,
          wallHeight: stNow.roomConfig.wallHeight || 250,
          wallThickness: stNow.roomConfig.wallThickness || 20,
          zones: getAiDetectedZones(),
          ignoreCabinetId: freshCab.id,
        });
        if (slots.length > 0) {
          nextX = slots[0].position[0];
          nextZ = slots[0].position[2];
          hasPositionChange =
            Math.abs(nextX - freshCab.position[0]) > 0.05 || Math.abs(nextZ - freshCab.position[2]) > 0.05;
          if (!hasRotUpdate) {
            const currentNorm = normalizeRotationRad(freshCab.rotation || 0);
            if (
              Math.abs(slots[0].rotation - currentNorm) > 1e-3 &&
              Math.abs(Math.abs(slots[0].rotation - currentNorm) - Math.PI * 2) > 1e-3
            ) {
              nextRotation = slots[0].rotation;
              hasRotationChange = true;
            }
          }
        } else {
          warnings.push(
            `No se encontró espacio libre sin colisiones para reubicar ${getCabinetLabel(cab, 0)} en la ubicación solicitada.`
          );
        }
      } else if (hasPosUpdate) {
        if (Array.isArray(upd.position) && upd.position.length >= 3) {
          if (Number.isFinite(Number(upd.position[0]))) nextX = Number(upd.position[0]);
          if (Number.isFinite(Number(upd.position[2]))) nextZ = Number(upd.position[2]);
        }
        if (upd.xCm !== undefined && Number.isFinite(Number(upd.xCm))) nextX = Number(upd.xCm);
        if (upd.zCm !== undefined && Number.isFinite(Number(upd.zCm))) nextZ = Number(upd.zCm);
        if (upd.deltaXCm !== undefined && Number.isFinite(Number(upd.deltaXCm))) nextX += Number(upd.deltaXCm);
        if (upd.deltaZCm !== undefined && Number.isFinite(Number(upd.deltaZCm))) nextZ += Number(upd.deltaZCm);

        nextX = Math.round(nextX * 10) / 10;
        nextZ = Math.round(nextZ * 10) / 10;
        hasPositionChange =
          Math.abs(nextX - freshCab.position[0]) > 0.05 || Math.abs(nextZ - freshCab.position[2]) > 0.05;
      }

      if (hasRotUpdate) {
        if (freshCab.type !== 'island' && !isDeco) {
          warnings.push(
            `GIRO BLOQUEADO: ${getCabinetLabel(cab, 0)} NO ES UN MUEBLE ISLA NI UN OBJETO DE DECORACIÓN; SOLO SE PERMITE GIRAR ISLAS (90°/180°) Y DECORACIÓN.`
          );
        } else if (isDeco) {
          let resolvedRad: number | null = null;
          if (upd.deltaRotationDeg !== undefined && Number.isFinite(Number(upd.deltaRotationDeg))) {
            resolvedRad = normalizeRotationRad((freshCab.rotation || 0) + (Number(upd.deltaRotationDeg) * Math.PI) / 180);
          } else if (upd.rotationDeg !== undefined && Number.isFinite(Number(upd.rotationDeg))) {
            resolvedRad = normalizeRotationRad((Number(upd.rotationDeg) * Math.PI) / 180);
          }

          if (resolvedRad !== null) {
            const currentNorm = normalizeRotationRad(freshCab.rotation || 0);
            if (
              Math.abs(resolvedRad - currentNorm) > 1e-3 &&
              Math.abs(Math.abs(resolvedRad - currentNorm) - Math.PI * 2) > 1e-3
            ) {
              nextRotation = resolvedRad;
              hasRotationChange = true;
            }
          }
        } else {
          let resolvedRad: number | null = null;
          if (upd.deltaRotationDeg !== undefined) {
            const deltaNorm = normalizeQuarterTurnDegrees(Number(upd.deltaRotationDeg));
            if (deltaNorm !== null) {
              resolvedRad = normalizeRotationRad((freshCab.rotation || 0) + (deltaNorm * Math.PI) / 180);
            }
          } else if (upd.rotationDeg !== undefined) {
            const targetNorm = normalizeQuarterTurnDegrees(Number(upd.rotationDeg));
            if (targetNorm !== null) {
              resolvedRad = normalizeRotationRad((targetNorm * Math.PI) / 180);
            }
          }

          if (resolvedRad === null) {
            warnings.push(
              `GIRO BLOQUEADO: SOLO SE PERMITEN GIROS EN ÁNGULOS DE 90° O 180° PARA ${getCabinetLabel(cab, 0).toUpperCase()}.`
            );
          } else {
            const currentNorm = normalizeRotationRad(freshCab.rotation || 0);
            if (Math.abs(resolvedRad - currentNorm) > 1e-3) {
              nextRotation = resolvedRad;
              hasRotationChange = true;
            }
          }
        }
      }

      if (hasPositionChange || hasRotationChange) {
        pendingMoves.push({
          cabinetId: cab.id,
          newPosition: [nextX, freshCab.position[1], nextZ],
          ...(hasRotationChange ? { newRotation: nextRotation } : {}),
          hasPositionChange,
          hasRotationChange,
          label: getCabinetLabel(cab, 0),
        });
      }
    }
  }

  if (pendingMoves.length > 0) {
    const st = useKitchenStore.getState();
    const roomPoly: [number, number][] = (st.roomConfig?.vertices || []).map((v) => [v.x, v.y]);
    const moveMap = new Map(pendingMoves.map((m) => [m.cabinetId, m]));
    const proposedCabinets = st.cabinets.map((c) => {
      const target = moveMap.get(c.id);
      if (!target) return c;
      return {
        ...c,
        position: target.newPosition,
        ...(target.newRotation !== undefined ? { rotation: target.newRotation } : {}),
      };
    });

    const validMoveIds = new Set<string>();
    for (const move of pendingMoves) {
      const movedCab = proposedCabinets.find((c) => c.id === move.cabinetId);
      if (!movedCab) continue;
      const others = proposedCabinets.filter((c) => c.id !== move.cabinetId);
      const isDeco = isDecorationCabinet(movedCab);

      let validPhysics = isCandidateValid(
        movedCab as any,
        others,
        st.walls,
        movedCab.id,
        roomPoly,
        st.architecturalElements
      );

      // Si es un objeto de decoración y al moverlo o girarlo en su sitio roza levemente un muro, ajustar suavemente dentro del recinto
      if (!validPhysics && isDeco) {
        const constrained = constrainInsideRoomAndWalls(
          movedCab.position,
          movedCab.rotation || 0,
          movedCab.width,
          movedCab.depth,
          movedCab.height,
          st.walls,
          roomPoly,
          st.architecturalElements
        );
        const adjustedPos: [number, number, number] = [
          Math.round(constrained[0] * 10) / 10,
          movedCab.position[1],
          Math.round(constrained[2] * 10) / 10,
        ];
        const adjustedCab = { ...movedCab, position: adjustedPos };
        if (
          isCandidateValid(
            adjustedCab as any,
            others,
            st.walls,
            movedCab.id,
            roomPoly,
            st.architecturalElements
          )
        ) {
          move.newPosition = adjustedPos;
          movedCab.position = adjustedPos;
          validPhysics = true;
        }
      }

      const validAccess = isDeco
        ? true
        : hasClearFrontAccessAndNoClash(
            {
              position: movedCab.position,
              width: movedCab.width,
              depth: movedCab.depth,
              height: movedCab.height,
              rotation: movedCab.rotation || 0,
              type: movedCab.type,
              variant: movedCab.variant,
            },
            others,
            st.walls,
            st.architecturalElements,
            roomPoly
          );

      if (validPhysics && validAccess) {
        validMoveIds.add(move.cabinetId);
      } else if (move.hasRotationChange) {
        if (!validPhysics) {
          warnings.push(
            `GIRO BLOQUEADO: NO SE PUDO GIRAR ${move.label.toUpperCase()} PORQUE COLISIONARÍA CON UN MURO, PILAR, OTRO MUEBLE O SALDRÍA DEL RECINTO.`
          );
        } else {
          warnings.push(
            `GIRO BLOQUEADO POR FALTA DE DESPEJE FRONTAL: NO SE PUDO GIRAR ${move.label.toUpperCase()} PORQUE SUS PUERTAS O CAJONES QUEDARÍAN CON MENOS DE 54 CM DE APERTURA LIBRE O BLOQUEARÍAN OTRO MUEBLE.`
          );
        }
      } else {
        warnings.push(
          `No se pudo mover ${move.label} a la nueva posición porque colisiona con un muro, límite del recinto o la apertura de otro mueble.`
        );
      }
    }

    if (validMoveIds.size > 0) {
      const nextCabinets = st.cabinets.map((c) => {
        if (!validMoveIds.has(c.id)) return c;
        const target = moveMap.get(c.id)!;
        return {
          ...c,
          position: target.newPosition,
          ...(target.newRotation !== undefined ? { rotation: target.newRotation } : {}),
        };
      });
      useKitchenStore.setState({ cabinets: nextCabinets });
      const rotatedMoves = pendingMoves.filter((m) => validMoveIds.has(m.cabinetId) && m.hasRotationChange);
      const rotatedIslandCount = rotatedMoves.filter((m) => {
        const c = st.cabinets.find((x) => x.id === m.cabinetId);
        return c?.type === 'island';
      }).length;
      const rotatedDecoCount = rotatedMoves.length - rotatedIslandCount;
      const repositionedCount = pendingMoves.filter((m) => validMoveIds.has(m.cabinetId) && m.hasPositionChange).length;
      if (rotatedIslandCount > 0) appliedSummary.push(`Girado(s) ${rotatedIslandCount} módulo(s) isla`);
      if (rotatedDecoCount > 0) appliedSummary.push(`Girado(s) ${rotatedDecoCount} elemento(s) decorativo(s)`);
      if (repositionedCount > 0) appliedSummary.push(`Reposicionado(s) ${repositionedCount} elemento(s)`);
    }
  }

  // Alinear muebles aéreos (vertical y/u horizontalmente)
  if (patch.alignWallCabinets) {
    const specs = Array.isArray(patch.alignWallCabinets)
      ? patch.alignWallCabinets
      : [patch.alignWallCabinets];
    for (const alignSpec of specs) {
      executeAlignWallCabinets(alignSpec, appliedSummary, warnings);
    }
  }

  // Abrir o cerrar puertas y cajones en bloque
  if (patch.setAllOpenState && typeof patch.setAllOpenState.isOpen === 'boolean') {
    const { target = 'all', cabinetIds, isOpen: nextOpen } = patch.setAllOpenState;
    const idFilter = Array.isArray(cabinetIds) && cabinetIds.length > 0 ? new Set(cabinetIds) : null;
    const st = useKitchenStore.getState();
    let affected = 0;

    for (const cab of st.cabinets) {
      if (idFilter && !idFilter.has(cab.id)) continue;
      if (
        (target === 'base' || target === 'wall' || target === 'tall' || target === 'island') &&
        cab.type !== target
      ) {
        continue;
      }

      const interactive = getCabinetInteractiveElements(cab);
      if (interactive.length === 0) continue;

      const matchingEls =
        target === 'doors'
          ? interactive.filter((el) => el.type === 'door')
          : target === 'drawers'
          ? interactive.filter((el) => el.type === 'drawer')
          : interactive;

      if (matchingEls.length === 0) continue;

      const nextOpenElements: Record<string, boolean> = { ...(cab.openElements || {}) };
      for (const el of matchingEls) {
        nextOpenElements[el.key] = nextOpen;
      }

      const updates: Partial<CabinetType> = { openElements: nextOpenElements };
      if (target !== 'doors' && target !== 'drawers') {
        updates.isOpen = nextOpen;
      }
      useKitchenStore.getState().updateCabinet(cab.id, updates);
      affected += 1;
    }

    if (affected > 0) {
      const verb = nextOpen ? 'Abiertos' : 'Cerrados';
      const scopeLabel =
        target === 'doors'
          ? 'puertas'
          : target === 'drawers'
          ? 'cajones'
          : 'puertas y cajones';
      appliedSummary.push(`${verb} ${scopeLabel} en ${affected} módulo(s)`);
    } else {
      warnings.push('No se encontraron puertas o cajones que coincidan con el criterio para abrir/cerrar.');
    }
  }

  // Eliminar aberturas arquitectónicas (puertas, ventanas, ventanales, pilares)
  if (Array.isArray(patch.removeArchitecturalElementIds) && patch.removeArchitecturalElementIds.length > 0) {
    const st = useKitchenStore.getState();
    let removedArch = 0;
    for (const id of patch.removeArchitecturalElementIds) {
      if (st.architecturalElements.some((a) => a.id === id)) {
        st.removeArchitecturalElement(id);
        removedArch += 1;
      }
    }
    if (removedArch > 0) {
      appliedSummary.push(`Eliminada(s) ${removedArch} abertura(s) arquitectónica(s)`);
    }
  }

  // Editar medidas, elevación, posición en muro, muro asignado, bisagra o apertura de puertas/ventanas/ventanales/pilares
  if (Array.isArray(patch.updateArchitecturalElements) && patch.updateArchitecturalElements.length > 0) {
    const st = useKitchenStore.getState();
    const effectiveWalls =
      st.walls && st.walls.length > 0 ? st.walls : generateWallsFromRoom(st.roomConfig);

    for (const u of patch.updateArchitecturalElements) {
      const el = useKitchenStore.getState().architecturalElements.find((a) => a.id === u.elementId);
      if (!el) continue;

      const targetWallFound = u.wallLabel ? findWallByLabel(effectiveWalls, u.wallLabel) : null;
      const targetWall =
        targetWallFound?.wall ||
        effectiveWalls.find((w) => w.id === el.wallId) ||
        effectiveWalls[0];
      const movedToNewWall = Boolean(targetWall && targetWall.id !== el.wallId);
      const wallMaxH = targetWall?.height || st.roomConfig.wallHeight || 250;
      const wLen = targetWall
        ? Math.hypot(targetWall.end[0] - targetWall.start[0], targetWall.end[1] - targetWall.start[1])
        : 400;

      const archUpdates: Partial<ArchitecturalElement> = {};
      const detailParts: string[] = [];

      if (movedToNewWall && targetWall) {
        archUpdates.wallId = targetWall.id;
        detailParts.push(`muro ${u.wallLabel?.toUpperCase()}`);
      }

      if (u.name && u.name.trim()) {
        archUpdates.name = u.name.trim();
      }

      if (u.widthCm !== undefined && Number.isFinite(Number(u.widthCm))) {
        const maxW = Math.max(25, wLen - 4);
        const nextW =
          el.type === 'door'
            ? clamp(Math.round(Number(u.widthCm)), 50, Math.min(180, Math.max(55, maxW)))
            : el.type === 'window'
            ? clamp(Math.round(Number(u.widthCm)), 20, maxW)
            : clamp(Math.round(Number(u.widthCm)), 10, 150);
        archUpdates.width = nextW;
        detailParts.push(`ancho ${nextW} cm`);
      }

      const hasElevUpdate = u.elevationCm !== undefined && Number.isFinite(Number(u.elevationCm));
      const hasHeightUpdate = u.heightCm !== undefined && Number.isFinite(Number(u.heightCm));

      let nextElev = el.elevation;
      let nextHeight = el.height;

      if (hasElevUpdate) {
        if (el.type === 'window') {
          nextElev = clamp(Math.round(Number(u.elevationCm)), 0, Math.max(0, wallMaxH - 20));
          archUpdates.elevation = nextElev;
          detailParts.push(`antepecho ${nextElev} cm`);
        } else {
          nextElev = 0;
        }
      }

      if (hasHeightUpdate) {
        nextHeight =
          el.type === 'door'
            ? clamp(Math.round(Number(u.heightCm)), 180, wallMaxH)
            : el.type === 'window'
            ? clamp(Math.round(Number(u.heightCm)), 20, wallMaxH)
            : clamp(Math.round(Number(u.heightCm)), 50, wallMaxH);
        archUpdates.height = nextHeight;
        detailParts.push(`alto ${nextHeight} cm`);
      }

      if (el.type === 'window' && nextElev + nextHeight > wallMaxH) {
        if (hasElevUpdate && hasHeightUpdate) {
          nextHeight = Math.max(20, wallMaxH - nextElev);
          archUpdates.height = nextHeight;
        } else {
          nextElev = Math.max(0, wallMaxH - nextHeight);
          archUpdates.elevation = nextElev;
        }
      }

      if (u.depthCm !== undefined && Number.isFinite(Number(u.depthCm)) && el.type === 'pillar') {
        const nextD = clamp(Math.round(Number(u.depthCm)), 10, 150);
        archUpdates.depth = nextD;
        detailParts.push(`prof. ${nextD} cm`);
      }

      if (u.hingeSide === 'left' || u.hingeSide === 'right') {
        archUpdates.hingeSide = u.hingeSide;
      }

      if (u.isOpen !== undefined) {
        archUpdates.isOpen = Boolean(u.isOpen);
        detailParts.push(u.isOpen ? 'abierta' : 'cerrada');
      }

      const hasOffsetFromStart =
        u.offsetFromStartCm !== undefined && Number.isFinite(Number(u.offsetFromStartCm));
      const hasOffsetFromCenter =
        u.offsetFromCenterCm !== undefined && Number.isFinite(Number(u.offsetFromCenterCm));
      const hasDeltaOffset =
        u.deltaOffsetCm !== undefined && Number.isFinite(Number(u.deltaOffsetCm));

      if (hasOffsetFromStart || hasOffsetFromCenter || hasDeltaOffset || movedToNewWall || archUpdates.width !== undefined) {
        const baseOffset = movedToNewWall ? 0 : el.offset || 0;
        let nextOffset = baseOffset;
        if (hasOffsetFromStart) {
          nextOffset = Number(u.offsetFromStartCm) - wLen / 2;
          detailParts.push(`posición ${Math.round(Number(u.offsetFromStartCm))} cm`);
        } else if (hasOffsetFromCenter) {
          nextOffset = Number(u.offsetFromCenterCm);
          detailParts.push(`desplazamiento ${Math.round(nextOffset)} cm`);
        } else if (hasDeltaOffset) {
          nextOffset = baseOffset + Number(u.deltaOffsetCm);
          detailParts.push(`movida ${Number(u.deltaOffsetCm) > 0 ? '+' : ''}${Math.round(Number(u.deltaOffsetCm))} cm`);
        }
        archUpdates.offset = Math.round(nextOffset * 10) / 10;
      }

      if (Object.keys(archUpdates).length > 0) {
        useKitchenStore.getState().updateArchitecturalElement(el.id, archUpdates);
        const displayName = archUpdates.name || el.name;
        appliedSummary.push(
          detailParts.length > 0
            ? `Actualizada ${displayName} (${detailParts.join(', ')})`
            : `Actualizada ${displayName}`
        );
      }
    }
  }

  // Agregar o eliminar muros (perimetrales o tabiques interiores) si se solicitó en patch_design
  if (Array.isArray(patch.removeWallLabels) && patch.removeWallLabels.length > 0) {
    for (const lbl of patch.removeWallLabels) {
      const st = useKitchenStore.getState();
      const found = findWallByLabel(st.walls, lbl, true);
      if (found) {
        const wallIdToRemove = found.wall.id;
        st.removeWall(wallIdToRemove);
        // Eliminar también aberturas asociadas a ese muro eliminado
        const latestSt = useKitchenStore.getState();
        latestSt.architecturalElements
          .filter((el) => el.wallId === wallIdToRemove)
          .forEach((el) => latestSt.removeArchitecturalElement(el.id));
        appliedSummary.push(`Eliminado muro ${lbl.toUpperCase()}`);
      }
    }
  }

  if (Array.isArray(patch.removeInteriorWallLabels) && patch.removeInteriorWallLabels.length > 0) {
    const st = useKitchenStore.getState();
    for (const lbl of patch.removeInteriorWallLabels) {
      const found = findWallByLabel(st.walls, lbl, true);
      if (found && isInteriorWallObj(found.wall)) {
        st.removeWall(found.wall.id);
        appliedSummary.push(`Eliminado tabique interior ${lbl.toUpperCase()}`);
      }
    }
  }

  if (Array.isArray(patch.addInteriorWalls) && patch.addInteriorWalls.length > 0) {
    const st = useKitchenStore.getState();
    const defaultWallH = st.roomConfig.wallHeight || 250;
    let nextIdx = st.walls.filter((w) => isInteriorWallObj(w)).length + 1;
    for (const iw of patch.addInteriorWalls) {
      if (!iw?.start || !iw?.end) continue;
      const sx = Math.round((Number(iw.start.x) || 0) * 10) / 10;
      const sy = Math.round((Number(iw.start.y) || 0) * 10) / 10;
      const ex = Math.round((Number(iw.end.x) || 0) * 10) / 10;
      const ey = Math.round((Number(iw.end.y) || 0) * 10) / 10;
      if (Math.hypot(ex - sx, ey - sy) < 20) continue;
      const label =
        iw.label && /^T\d+$/i.test(iw.label.trim())
          ? iw.label.trim().toUpperCase()
          : `T${nextIdx++}`;
      st.addWall({
        id: `wall_interior_${label}_${Date.now().toString(36).slice(-3)}`,
        start: [sx, sy],
        end: [ex, ey],
        thickness: clamp(Number(iw.thicknessCm) || 12, 8, 30),
        height: clamp(Number(iw.heightCm) || defaultWallH, 100, defaultWallH),
        isInterior: true,
      });
      appliedSummary.push(`Agregado tabique interior ${label}`);
    }
  }

  // Agregar nuevos módulos respetando medidas fijas + despeje frontal (y ubicación libre/contextual para objetos de decoración)
  const addedModuleIds: string[] = [];
  const patchZones = getAiDetectedZones();

  // Construcción de península completa en patch_design (Conexión Base Península + ala perpendicular)
  if (patch.peninsula?.enabled && Array.isArray(patch.peninsula.modules) && patch.peninsula.modules.length > 0) {
    const stPen = useKitchenStore.getState();
    const roomPolyPen: [number, number][] = (stPen.roomConfig?.vertices || []).map((v) => [v.x, v.y]);
    const refBaseCab = stPen.cabinets.find((c) => c.type === 'base' && !c.isPeninsulaConnector);
    const refWallCab = stPen.cabinets.find((c) => c.type === 'wall');
    const refIslandCab = stPen.cabinets.find((c) => c.type === 'island');
    const baseTex = {
      url: refBaseCab?.doorColor || refBaseCab?.color || '#FFFFFF',
      material: (refBaseCab?.doorMaterial || 'melamina') as 'melamina' | 'hpl',
    };
    const wallTex = {
      url: refWallCab?.doorColor || baseTex.url,
      material: (refWallCab?.doorMaterial || baseTex.material) as 'melamina' | 'hpl',
    };
    const islandTex = {
      url: refIslandCab?.doorColor || baseTex.url,
      material: (refIslandCab?.doorMaterial || baseTex.material) as 'melamina' | 'hpl',
    };
    const structTex = {
      url: refBaseCab?.structureColor || baseTex.url,
      material: (refBaseCab?.structureMaterial || baseTex.material) as 'melamina' | 'hpl',
    };

    const workingCabs = [...stPen.cabinets];
    const penRes = placeErgonomicPeninsula(
      patch.peninsula,
      workingCabs,
      stPen.walls,
      roomPolyPen,
      stPen.architecturalElements,
      stPen.roomConfig.wallThickness || 20,
      patchZones,
      undefined,
      islandTex,
      baseTex,
      wallTex,
      structTex,
      appliedSummary,
      warnings,
      adaptations,
      stPen.countertopConfig.sinkModel,
      stPen.countertopConfig.cooktopModel
    );

    if (penRes.placedCount > 0) {
      useKitchenStore.setState({ cabinets: workingCabs });
      addedModuleIds.push(...penRes.createdIds);
      applyPeninsulaCountertopConfig(patch.peninsula, penRes.createdIds[0]);
      if (penRes.sinkCabId) {
        const latestSt = useKitchenStore.getState();
        const sinkModel = latestSt.countertopConfig.sinkModel !== 'none' ? latestSt.countertopConfig.sinkModel : 'alfa_onec_3018';
        latestSt.setCountertopSink(sinkModel, penRes.sinkCabId);
      }
      if (penRes.cooktopCabId) {
        const latestSt = useKitchenStore.getState();
        const cooktopModel = latestSt.countertopConfig.cooktopModel !== 'none' ? latestSt.countertopConfig.cooktopModel : 'fdv_design_60';
        latestSt.setCountertopCooktop(cooktopModel, penRes.cooktopCabId);
      }
    }
  }

  for (const item of patch.addModules || []) {
    const st = useKitchenStore.getState();
    const resolved = resolveApprovedModuleTool(item.tool);
    const { entry, specs, wasFallback } = resolved;
    if (wasFallback) {
      adaptations.push(`Módulo "${item.tool}" adaptado a "${entry.name}".`);
    }
    const dims = enforceCatalogDimensions(
      entry,
      item.widthCm,
      item.heightCm,
      item.depthCm,
      st.roomConfig.wallHeight || 250,
      adaptations
    );
    const roomPoly: [number, number][] = (st.roomConfig?.vertices || []).map((v) => [v.x, v.y]);
    const isDeco = isDecorationCabinet(specs);
    const hasCustomDecoPlacement =
      isDeco &&
      (isFreeFloorDecoration(specs) ||
        item.xCm !== undefined ||
        item.zCm !== undefined ||
        (Array.isArray(item.position) && item.position.length >= 3) ||
        item.placementTarget !== undefined ||
        item.rotationDeg !== undefined ||
        (item.count !== undefined && Number(item.count) > 1));

    if (hasCustomDecoPlacement) {
      const slots = computeDecorationPlacements({
        specs,
        dims,
        item,
        existingCabinets: st.cabinets,
        walls: st.walls,
        roomPoly,
        archElements: st.architecturalElements,
        wallHeight: st.roomConfig.wallHeight || 250,
        wallThickness: st.roomConfig.wallThickness || 20,
        zones: patchZones,
      });

      if (slots.length === 0) {
        warnings.push(
          `No se pudo agregar "${entry.name}" porque no había espacio libre sin colisiones en la ubicación solicitada.`
        );
        continue;
      }

      const refCab = st.cabinets.find((c) => c.type !== 'decoration');
      slots.forEach((slot, sIdx) => {
        const newId = `cab_ai_${Date.now()}_${sIdx}_${Math.random().toString(36).slice(2, 6)}`;
        useKitchenStore.getState().addCabinet({
          id: newId,
          type: specs.type,
          variant: specs.variant,
          width: dims.width,
          height: dims.height,
          depth: dims.depth,
          position: slot.position,
          rotation: slot.rotation,
          color: refCab?.color || '#FFFFFF',
          structureColor: refCab?.structureColor || '#FFFFFF',
          doorColor: refCab?.doorColor || '#FFFFFF',
          drawerFrontColor: refCab?.drawerFrontColor || '#FFFFFF',
          structureMaterial: refCab?.structureMaterial || 'melamina',
          doorMaterial: refCab?.doorMaterial || 'melamina',
          drawerFrontMaterial: refCab?.drawerFrontMaterial || 'melamina',
          shelvesCount: 1,
        });
        addedModuleIds.push(newId);
      });

      const requestedCount = clamp(Math.round(Number(item.count) || 1), 1, 8);
      appliedSummary.push(
        slots.length > 1
          ? `Agregados ${slots.length} × ${entry.name}`
          : `Agregado ${entry.name} (${dims.width} cm)`
      );
      if (slots.length < requestedCount) {
        warnings.push(
          `Solo cupieron ${slots.length} de ${requestedCount} × ${entry.name} sin colisionar en la zona solicitada.`
        );
      }
      continue;
    }

    let placement: {
      position: [number, number, number];
      rotation: number;
      peninsulaBackSide?: 'left' | 'right';
      dockedAsPeninsula?: boolean;
      resolvedCornerVariant?: string;
      resolvedBlindWidth?: number;
      resolvedFillerFront?: number;
      resolvedFillerReturn?: number;
    };
    const forceIslandMode = Boolean(item.isIsland) && !isDeco && !specs.isPeninsulaConnector;
    const effectiveSpecsForPlacement = forceIslandMode
      ? { ...specs, type: 'island' as const, variant: normalizePeninsulaWingVariant(specs.variant) }
      : specs;
    const targetedWall = !forceIslandMode && item.wallLabel ? findWallByLabel(st.walls, item.wallLabel)?.wall : undefined;
    const isRegularCornerAdd =
      !forceIslandMode && !specs.isPeninsulaConnector && isCornerModuleVariant(specs.variant);

    if (item.dockToPeninsula && !specs.isPeninsulaConnector) {
      const existingWings = detectPeninsulaWings(st.cabinets);
      if (existingWings.length > 0) {
        const activeWing = existingWings[existingWings.length - 1];
        const { frame, connector, wingCabinetIds } = activeWing;
        const wingCabs = st.cabinets
          .filter((c) => wingCabinetIds.has(c.id))
          .sort((a, b) => {
            const pa = (a.position[0] - connector.position[0]) * frame.uOut[0] + (a.position[2] - connector.position[2]) * frame.uOut[1];
            const pb = (b.position[0] - connector.position[0]) * frame.uOut[0] + (b.position[2] - connector.position[2]) * frame.uOut[1];
            return pa - pb;
          });
        const effDepth = wingCabs.length > 0 ? Number(wingCabs[wingCabs.length - 1].depth) || dims.depth : Number(connector.depth) || dims.depth;
        dims.depth = clamp(effDepth, entry.minDepth, entry.maxDepth);
        dims.height = connector.height || dims.height;
        let rawDock: [number, number, number];
        if (wingCabs.length === 0) {
          rawDock = frame.computeIslandDockPos(dims.width, dims.depth, connector.position[1]);
        } else {
          const lastW = wingCabs[wingCabs.length - 1];
          const penSin = Math.sin(frame.islandRot);
          const penCos = Math.cos(frame.islandRot);
          const stepOutDist = (lastW.width + dims.width) / 2;
          const frontAlignOffset = ((Number(lastW.depth) || 60) - dims.depth) / 2;
          rawDock = [
            lastW.position[0] + stepOutDist * frame.uOut[0] + frontAlignOffset * penSin,
            connector.position[1],
            lastW.position[2] + stepOutDist * frame.uOut[1] + frontAlignOffset * penCos,
          ];
        }
        placement = {
          position: [Math.round(rawDock[0] * 10) / 10, connector.position[1], Math.round(rawDock[2] * 10) / 10],
          rotation: frame.islandRot,
          dockedAsPeninsula: true,
        };
      } else {
        placement = findSmartWallPlacement(
          { ...specs, width: dims.width, height: dims.height, depth: dims.depth },
          st.cabinets,
          st.walls,
          st.roomConfig?.vertices,
          st.architecturalElements
        );
      }
    } else if (isRegularCornerAdd) {
      // Anclaje exacto en vértice interior para esquineros base (corner_l / corner_blind) y aéreos (wall_corner_blind)
      const wallH = st.roomConfig.wallHeight || 250;
      const cornerCenterY =
        specs.type === 'wall'
          ? item.elevationCm !== undefined && Number.isFinite(Number(item.elevationCm))
            ? clampWallBottomElevation(Number(item.elevationCm), dims.height, wallH) + dims.height / 2
            : item.topElevationCm !== undefined && Number.isFinite(Number(item.topElevationCm))
            ? clampWallBottomElevation(Number(item.topElevationCm) - dims.height, dims.height, wallH) + dims.height / 2
            : 140 + dims.height / 2
          : dims.height / 2;
      const targetPerpWall = item.cornerWithWall
        ? findWallByLabel(st.walls, item.cornerWithWall, true)?.wall
        : undefined;
      const hostCandidates = targetedWall ? [targetedWall] : st.walls;
      let exactCornerPlacement: ReturnType<typeof computeExactCornerPlacement> = null;
      let bestCornerScore = -Infinity;

      for (const hw of hostCandidates) {
        const hNorm = resolveWallPlacementNormal(hw, roomPoly, item, patchZones);
        const matches = findInteriorCornersForWall(hw, hNorm, st.walls, roomPoly);
        const [hx1, hz1] = hw.start;
        const [hx2, hz2] = hw.end;
        const hLen = Math.max(1, Math.hypot(hx2 - hx1, hz2 - hz1));
        const hUX = (hx2 - hx1) / hLen;
        const hUZ = (hz2 - hz1) / hLen;
        const hRot = normalizeAngleRad(Math.atan2(hNorm[0], hNorm[1]));
        const [hRX, hRZ] = getThreeRightVector(hRot);
        const hRightDotU = hRX * hUX + hRZ * hUZ;

        for (const m of matches) {
          const exact = computeExactCornerPlacement({
            match: m,
            baseVariant: specs.variant || 'corner_blind_right',
            width: dims.width,
            depth: dims.depth,
            height: dims.height,
            centerY: cornerCenterY,
            defaultWallThick: st.roomConfig.wallThickness || 20,
            item,
            walls: st.walls,
            roomPoly,
            archElements: st.architecturalElements,
          });
          if (!exact) continue;

          const candObj = {
            position: exact.position,
            width: dims.width,
            depth: dims.depth,
            height: dims.height,
            rotation: exact.rotation,
            type: specs.type,
            variant: exact.variant,
            blindWidth: exact.blindWidth,
            cornerFillerFront: exact.cornerFillerFront,
          };
          if (
            !isCandidateValid(candObj as any, st.cabinets, st.walls, null, roomPoly, st.architecturalElements) ||
            !hasClearFrontAccessAndNoClash(candObj, st.cabinets, st.walls, st.architecturalElements, roomPoly)
          ) {
            continue;
          }

          let score = 0;
          if (targetPerpWall && m.perpWall.id === targetPerpWall.id) score += 10000;
          if (isCornerBlindVariant(specs.variant) && item.blindSide) {
            const expRight = m.hostEnd === 'end' ? hRightDotU >= 0 : hRightDotU < 0;
            if ((item.blindSide === 'right') === expRight) score += 2000;
          }
          // Preferir esquinas donde ya hay muebles del mismo nivel en alguno de los dos muros
          const hasSameTierNearby = st.cabinets.some(
            (c) =>
              c.type === specs.type &&
              Math.hypot(c.position[0] - m.vertex[0], c.position[2] - m.vertex[1]) < 220
          );
          if (hasSameTierNearby) score += 500;

          if (score > bestCornerScore) {
            bestCornerScore = score;
            exactCornerPlacement = exact;
          }
        }
      }

      if (exactCornerPlacement) {
        placement = {
          position: exactCornerPlacement.position,
          rotation: exactCornerPlacement.rotation,
          resolvedCornerVariant: exactCornerPlacement.variant,
          resolvedBlindWidth: exactCornerPlacement.blindWidth,
          resolvedFillerFront: exactCornerPlacement.cornerFillerFront,
          resolvedFillerReturn: exactCornerPlacement.cornerFillerReturn,
        };
      } else {
        placement = findSmartWallPlacement(
          { ...effectiveSpecsForPlacement, width: dims.width, height: dims.height, depth: dims.depth },
          st.cabinets,
          st.walls,
          st.roomConfig?.vertices,
          st.architecturalElements
        );
      }
    } else if (targetedWall) {
      const [x1, z1] = targetedWall.start;
      const [x2, z2] = targetedWall.end;
      const wLen = Math.hypot(x2 - x1, z2 - z1);
      const uX = (x2 - x1) / Math.max(1, wLen);
      const uZ = (z2 - z1) / Math.max(1, wLen);
      const [nX, nZ] = resolveWallPlacementNormal(targetedWall, roomPoly, item, patchZones);
      const wallThick = targetedWall.thickness || st.roomConfig.wallThickness || 20;
      const isPenConn = Boolean(specs.isPeninsulaConnector);
      const connMode = item.peninsulaConnectorMode || specs.peninsulaConnectorMode || 'exterior_door';
      const connBack = item.peninsulaBackSide || specs.peninsulaBackSide || 'right';
      const wallRot = normalizeAngleRad(Math.atan2(nX, nZ));
      const rot =
        isPenConn && connMode !== 'corner_blind'
          ? normalizeAngleRad(wallRot + (connBack === 'left' ? -Math.PI / 2 : Math.PI / 2))
          : wallRot;
      const depthFromWall = isPenConn && connMode !== 'corner_blind' ? dims.width : dims.depth;
      const spanAlongWall = isPenConn && connMode !== 'corner_blind' ? dims.depth : dims.width;
      const flushDist = wallThick / 2 + depthFromWall / 2;
      const centerY =
        specs.type === 'wall'
          ? 140 + dims.height / 2
          : specs.variant === 'deco_hood'
          ? 145 + dims.height / 2
          : dims.height / 2;
      const startS =
        item.offsetFromStartCm !== undefined && Number.isFinite(Number(item.offsetFromStartCm))
          ? clamp(Number(item.offsetFromStartCm) + spanAlongWall / 2, wallThick / 2 + spanAlongWall / 2, Math.max(wallThick / 2 + spanAlongWall / 2, wLen - wallThick / 2 - spanAlongWall / 2))
          : wLen / 2;
      const rawPos: [number, number, number] = [
        x1 + startS * uX + flushDist * nX,
        centerY,
        z1 + startS * uZ + flushDist * nZ,
      ];
      placement = {
        position: constrainInsideRoomAndWalls(rawPos, rot, dims.width, dims.depth, dims.height, st.walls, roomPoly, st.architecturalElements),
        rotation: rot,
        ...(isPenConn ? { peninsulaBackSide: connBack } : {}),
      };
    } else if (
      forceIslandMode &&
      (item.xCm !== undefined ||
        item.zCm !== undefined ||
        (Array.isArray(item.position) && item.position.length >= 3))
    ) {
      const targetX = Array.isArray(item.position) && Number.isFinite(Number(item.position[0]))
        ? Number(item.position[0])
        : Number.isFinite(Number(item.xCm))
        ? Number(item.xCm)
        : 0;
      const targetZ = Array.isArray(item.position) && Number.isFinite(Number(item.position[2]))
        ? Number(item.position[2])
        : Number.isFinite(Number(item.zCm))
        ? Number(item.zCm)
        : 0;
      const targetRotDeg =
        item.rotationDeg !== undefined && Number.isFinite(Number(item.rotationDeg))
          ? normalizeQuarterTurnDegrees(Number(item.rotationDeg)) ?? 0
          : 0;
      const rot = normalizeRotationRad((targetRotDeg * Math.PI) / 180);
      const rawPos: [number, number, number] = [targetX, dims.height / 2, targetZ];
      const constrainedPos = constrainInsideRoomAndWalls(
        rawPos,
        rot,
        dims.width,
        dims.depth,
        dims.height,
        st.walls,
        roomPoly,
        st.architecturalElements
      );
      if (
        !isCandidateValid(
          {
            position: constrainedPos,
            width: dims.width,
            depth: dims.depth,
            height: dims.height,
            rotation: rot,
            type: 'island',
          },
          st.cabinets,
          st.walls,
          null,
          roomPoly,
          st.architecturalElements
        )
      ) {
        warnings.push(
          `No se pudo agregar "${entry.name}" como módulo isla en esa ubicación porque colisiona con un muro, pilar u otro mueble.`
        );
        continue;
      }
      placement = {
        position: constrainedPos,
        rotation: rot,
      };
    } else {
      placement = findSmartWallPlacement(
        { ...effectiveSpecsForPlacement, width: dims.width, height: dims.height, depth: dims.depth },
        st.cabinets,
        st.walls,
        st.roomConfig?.vertices,
        st.architecturalElements
      );
    }

    const effectiveType = placement.dockedAsPeninsula || forceIslandMode ? 'island' : specs.type;
    let effectiveVariant =
      placement.dockedAsPeninsula || forceIslandMode
        ? normalizePeninsulaWingVariant(specs.variant)
        : placement.resolvedCornerVariant || specs.variant;
    const resolvedConnMode = item.peninsulaConnectorMode || specs.peninsulaConnectorMode || 'exterior_door';
    const resolvedConnBack = item.peninsulaBackSide || placement.peninsulaBackSide || specs.peninsulaBackSide || 'right';
    if (specs.isPeninsulaConnector) {
      if (resolvedConnMode === 'corner_blind') {
        effectiveVariant = resolvedConnBack === 'left' ? 'corner_blind_left' : 'corner_blind_right';
        if (dims.width < 80) dims.width = 100;
      } else if (resolvedConnMode === 'exterior_open') {
        effectiveVariant = 'open';
      } else {
        effectiveVariant = '1_door';
      }
    }

    const resolvedCornerBlindWidth = isCornerBlindVariant(effectiveVariant)
      ? placement.resolvedBlindWidth ?? specs.blindWidth ?? (effectiveType === 'wall' ? dims.depth : 60)
      : undefined;
    const resolvedCornerFillerFront = isCornerBlindVariant(effectiveVariant)
      ? placement.resolvedFillerFront ??
        (item.cornerFillerFrontCm !== undefined ? clamp(Number(item.cornerFillerFrontCm), 2, 20) : specs.cornerFillerFront ?? 5)
      : undefined;
    const resolvedCornerFillerReturn = isCornerBlindVariant(effectiveVariant)
      ? placement.resolvedFillerReturn ??
        (item.cornerFillerReturnCm !== undefined ? clamp(Number(item.cornerFillerReturnCm), 2, 20) : specs.cornerFillerReturn ?? 5)
      : undefined;

    const hasAccess = hasClearFrontAccessAndNoClash(
      {
        position: placement.position,
        width: dims.width,
        depth: dims.depth,
        height: dims.height,
        rotation: placement.rotation,
        type: effectiveType,
        variant: effectiveVariant,
        ...(resolvedCornerBlindWidth !== undefined ? { blindWidth: resolvedCornerBlindWidth } : {}),
        ...(resolvedCornerFillerFront !== undefined ? { cornerFillerFront: resolvedCornerFillerFront } : {}),
      },
      st.cabinets,
      st.walls,
      st.architecturalElements,
      roomPoly
    );

    if (!hasAccess) {
      warnings.push(`No se pudo agregar "${entry.name}" porque quedaría bloqueando la apertura de otro mueble o esquina.`);
      continue;
    }

    const refCab = st.cabinets.find((c) => c.type !== 'decoration');
    const newId = `cab_ai_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const wallHeight = st.roomConfig.wallHeight || 250;
    const finalPosition: [number, number, number] = [...placement.position];
    if (specs.type === 'wall' || specs.variant === 'deco_hood') {
      if (item.elevationCm !== undefined && Number.isFinite(Number(item.elevationCm))) {
        finalPosition[1] = clampWallBottomElevation(Number(item.elevationCm), dims.height, wallHeight) + dims.height / 2;
      } else if (item.topElevationCm !== undefined && Number.isFinite(Number(item.topElevationCm))) {
        finalPosition[1] = clampWallBottomElevation(Number(item.topElevationCm) - dims.height, dims.height, wallHeight) + dims.height / 2;
      }
    }
    st.addCabinet({
      id: newId,
      type: effectiveType,
      variant: effectiveVariant,
      width: dims.width,
      height: dims.height,
      depth: dims.depth,
      position: finalPosition,
      rotation: placement.rotation,
      color: refCab?.color || '#FFFFFF',
      structureColor: refCab?.structureColor || '#FFFFFF',
      doorColor: refCab?.doorColor || '#FFFFFF',
      drawerFrontColor: refCab?.drawerFrontColor || '#FFFFFF',
      structureMaterial: refCab?.structureMaterial || 'melamina',
      doorMaterial: refCab?.doorMaterial || 'melamina',
      drawerFrontMaterial: refCab?.drawerFrontMaterial || 'melamina',
      shelvesCount:
        item.shelvesCount !== undefined && Number.isFinite(Number(item.shelvesCount))
          ? clamp(Math.round(Number(item.shelvesCount)), 0, 8)
          : specs.shelvesCount !== undefined
          ? specs.shelvesCount
          : effectiveType === 'wall'
          ? 2
          : effectiveType === 'tall'
          ? 4
          : 1,
      ...(item.shelvesCountLower !== undefined ? { shelvesCountLower: clamp(Math.round(Number(item.shelvesCountLower)), 0, 4) } : {}),
      ...(item.shelvesCountUpper !== undefined ? { shelvesCountUpper: clamp(Math.round(Number(item.shelvesCountUpper)), 0, 6) } : {}),
      ...(item.leftCoverPanel && effectiveType !== 'decoration'
        ? { leftCoverPanel: buildCoverPanelFromInput(item.leftCoverPanel, undefined, { type: effectiveType, depth: dims.depth, variant: effectiveVariant }, adaptations) }
        : specs.leftCoverPanel
        ? { leftCoverPanel: specs.leftCoverPanel }
        : {}),
      ...(item.rightCoverPanel && effectiveType !== 'decoration'
        ? { rightCoverPanel: buildCoverPanelFromInput(item.rightCoverPanel, undefined, { type: effectiveType, depth: dims.depth, variant: effectiveVariant }, adaptations) }
        : specs.rightCoverPanel
        ? { rightCoverPanel: specs.rightCoverPanel }
        : {}),
      ...(effectiveVariant === 'wall_over_fridge'
        ? { overFridgeFrontType: item.overFridgeFrontType === 'lift_up' ? 'lift_up' : (specs.overFridgeFrontType || '2_doors') }
        : {}),
      ...(specs.isPeninsulaConnector
        ? {
            isPeninsulaConnector: true,
            peninsulaConnectorMode: resolvedConnMode,
            peninsulaBackSide: resolvedConnBack,
            ...(resolvedConnMode === 'corner_blind'
              ? { blindWidth: 60, cornerFillerFront: 5, cornerFillerReturn: 5 }
              : {}),
          }
        : isCornerBlindVariant(effectiveVariant)
        ? {
            blindWidth: resolvedCornerBlindWidth ?? (effectiveType === 'wall' ? dims.depth : 60),
            cornerFillerFront: resolvedCornerFillerFront ?? 5,
            cornerFillerReturn: resolvedCornerFillerReturn ?? 5,
          }
        : {}),
      drawersCount: specs.drawersCount,
      hingeSide: item.hingeSide,
    });
    if (item.hasSink || specs.variant === 'base_sink_2_doors' || specs.variant === 'sink_2_doors') {
      const latestSt = useKitchenStore.getState();
      const sinkModel = latestSt.countertopConfig.sinkModel !== 'none' ? latestSt.countertopConfig.sinkModel : 'alfa_onec_3018';
      latestSt.setCountertopSink(sinkModel, newId);
    } else if (item.hasCooktop || specs.variant === 'base_cooktop_3_drawers' || specs.variant === 'cooktop_3_drawers') {
      const latestSt = useKitchenStore.getState();
      const cooktopModel = latestSt.countertopConfig.cooktopModel !== 'none' ? latestSt.countertopConfig.cooktopModel : 'fdv_design_60';
      latestSt.setCountertopCooktop(cooktopModel, newId);
    }
    addedModuleIds.push(newId);
    appliedSummary.push(`Agregado ${entry.name} (${dims.width} cm)`);
  }

  if (Array.isArray(patch.addOpenings) && patch.addOpenings.length > 0) {
    const st = useKitchenStore.getState();
    const effectiveWalls =
      st.walls && st.walls.length > 0 ? st.walls : generateWallsFromRoom(st.roomConfig);
    for (const op of patch.addOpenings) {
      const found = findWallByLabel(effectiveWalls, op.wallLabel);
      if (!found) continue;
      const el = createArchitecturalElementOnWall(
        found.wall,
        op,
        found.wall.height || st.roomConfig.wallHeight || 250
      );
      if (el) {
        st.addArchitecturalElement(el);
        appliedSummary.push(`Agregada abertura: ${el.name} (${el.width}×${el.height} cm)`);
      }
    }
  }

  if (Array.isArray(patch.addMepPoints) && patch.addMepPoints.length > 0) {
    const st = useKitchenStore.getState();
    const roomPoly: [number, number][] = (st.roomConfig?.vertices || []).map((v) => [v.x, v.y]);
    const pts = buildMepPointsOnWalls(patch.addMepPoints, st.walls, roomPoly);
    pts.forEach((p) => st.addMepPoint(p));
    if (pts.length > 0) appliedSummary.push(`Agregados ${pts.length} punto(s) MEP`);
  }

  applyFinishesToStore(patch.finishes, null, null, appliedSummary, warnings, adaptations);

  if (
    (Array.isArray(patch.removeAuxiliaryCountertopIds) && patch.removeAuxiliaryCountertopIds.length > 0) ||
    (Array.isArray(patch.addAuxiliaryCountertops) && patch.addAuxiliaryCountertops.length > 0) ||
    (Array.isArray(patch.updateAuxiliaryCountertops) && patch.updateAuxiliaryCountertops.length > 0)
  ) {
    applyAuxiliaryCountertopActions(
      {
        removeIds: patch.removeAuxiliaryCountertopIds,
        add: patch.addAuxiliaryCountertops,
        update: patch.updateAuxiliaryCountertops,
      },
      appliedSummary,
      warnings,
      adaptations
    );
  }

  if (addedModuleIds.length > 0) {
    startKitchenBuildAnimation(addedModuleIds, { animateFinishing: false });
  }

  const finalState = useKitchenStore.getState();
  const clashes = detectMepClashes(finalState.mepPoints, finalState.cabinets, finalState.countertopConfig);
  const criticalClashes = clashes.filter((c) => c.severity === 'critical');

  return {
    success: true,
    appliedSummary,
    warnings,
    adaptations,
    mepClashesCount: criticalClashes.length,
  };
}

function applyIslandFlushForAuxL(
  targetRun: ReturnType<typeof getAvailableRunsForAuxCountertop>[number],
  appliedSummary: string[]
) {
  const state = useKitchenStore.getState();
  const flushCheck = inspectIslandFlushRequirementForAuxL(
    targetRun,
    state.countertopConfig,
    state.islandBackConfig
  );
  if (!flushCheck?.needsFlushAdjustment) return;

  const runs = getAvailableRunsForAuxCountertop(
    state.cabinets,
    state.countertopConfig,
    state.walls,
    state.architecturalElements,
    state.roomConfig,
    state.islandBackConfig
  );
  const islandRunsCount = runs.filter((r) => r.type === 'island').length;

  // 1. Dejar la cubierta de la isla sin voladizo posterior (0 cm, a tope con el mueble)
  if (islandRunsCount <= 1) {
    const existingOverrides = state.countertopConfig.runOverrides;
    const nextRunOverrides =
      existingOverrides && existingOverrides[flushCheck.runId]
        ? {
            ...existingOverrides,
            [flushCheck.runId]: {
              ...existingOverrides[flushCheck.runId],
              overhangBackCm: 0,
            },
          }
        : existingOverrides;

    state.setCountertopConfig({
      islandOverhangBackCm: 0,
      islandOverhangCm: 0,
      overhangBackCm: 0,
      ...(nextRunOverrides ? { runOverrides: nextRunOverrides } : {}),
    });
  } else {
    state.setCountertopConfig({
      runOverrides: {
        ...(state.countertopConfig.runOverrides || {}),
        [flushCheck.runId]: {
          ...(state.countertopConfig.runOverrides?.[flushCheck.runId] || {}),
          overhangBackCm: 0,
        },
      },
    });
  }

  // 2. Ajustar tapas laterales individuales de módulos extremos si sobresalían hacia atrás
  if (flushCheck.extendedSideCabinetIds.length > 0) {
    flushCheck.extendedSideCabinetIds.forEach(({ id, side }) => {
      const cab = useKitchenStore.getState().cabinets.find((c) => c.id === id);
      if (!cab) return;
      if (side === 'left' && cab.leftCoverPanel?.enabled) {
        useKitchenStore.getState().updateCabinet(id, {
          leftCoverPanel: {
            ...cab.leftCoverPanel,
            depth: flushCheck.maxCabDepthCm,
          },
        });
      } else if (side === 'right' && cab.rightCoverPanel?.enabled) {
        useKitchenStore.getState().updateCabinet(id, {
          rightCoverPanel: {
            ...cab.rightCoverPanel,
            depth: flushCheck.maxCabDepthCm,
          },
        });
      }
    });
  }

  // 3. Activar placa trasera exterior de la isla y dejar costados decorativos a tope
  const currentBack = useKitchenStore.getState().islandBackConfig;
  const needsSideDepthClamp =
    currentBack.materialType !== 'countertop' &&
    Boolean(currentBack.sidesEnabled) &&
    (currentBack.sideDepthCm ?? flushCheck.maxCabDepthCm) > flushCheck.maxCabDepthCm + 0.05;

  useKitchenStore.getState().setIslandBackConfig({
    enabled: true,
    ...(needsSideDepthClamp ? { sideDepthCm: flushCheck.maxCabDepthCm } : {}),
  });

  appliedSummary.push(
    `Ajustada isla (${flushCheck.runName}) a tope (0 cm de voladizo posterior y placa trasera exterior activa) para fijación estructural de cubierta auxiliar en L`
  );
}

function buildValidatedAuxCountertopUpdates(
  spec: AiAuxiliaryCountertopSpec,
  baseItem: AuxiliaryCountertopItem,
  adaptations: string[]
): Partial<AuxiliaryCountertopItem> {
  const updates: Partial<AuxiliaryCountertopItem> = {};

  const nextShape: AuxiliaryCountertopShape =
    spec.shape === 'l_shape' || spec.shape === 'straight' ? spec.shape : baseItem.shape;
  if (spec.shape === 'l_shape' || spec.shape === 'straight') {
    updates.shape = nextShape;
  }

  let nextAttachSide: AuxiliaryAttachSide = baseItem.attachSide;
  if (spec.attachSide === 'left' || spec.attachSide === 'right' || spec.attachSide === 'back') {
    nextAttachSide = spec.attachSide;
  }
  if (nextShape === 'l_shape' && nextAttachSide === 'back') {
    nextAttachSide = 'left';
  }
  if (nextAttachSide !== baseItem.attachSide || spec.attachSide !== undefined) {
    updates.attachSide = nextAttachSide;
  }

  if (spec.wrapFace === 'back' || spec.wrapFace === 'front') {
    updates.wrapFace = spec.wrapFace;
  } else if (nextShape === 'l_shape' && !baseItem.wrapFace) {
    updates.wrapFace = 'back';
  }

  if (
    spec.alignMode === 'center' ||
    spec.alignMode === 'flush_back' ||
    spec.alignMode === 'flush_front'
  ) {
    updates.alignMode = spec.alignMode;
    if (spec.offsetAlongFaceCm === undefined && spec.alignMode === 'center') {
      updates.offsetAlongFaceCm = 0;
    }
  }

  if (spec.offsetAlongFaceCm !== undefined && Number.isFinite(Number(spec.offsetAlongFaceCm))) {
    updates.offsetAlongFaceCm = Math.round(clamp(Number(spec.offsetAlongFaceCm), -120, 120) * 10) / 10;
  }

  if (spec.heightCm !== undefined && Number.isFinite(Number(spec.heightCm))) {
    updates.heightCm = Math.round(clamp(Number(spec.heightCm), 70, 90));
  }

  const maxLengthCm =
    nextShape === 'straight' && nextAttachSide === 'back'
      ? AUX_MAX_PANEL_WIDTH_CM
      : AUX_MAX_PANEL_LENGTH_CM;
  const rawLength =
    spec.lengthCm !== undefined && Number.isFinite(Number(spec.lengthCm))
      ? Number(spec.lengthCm)
      : baseItem.lengthCm;
  const clampedLength = Math.round(clamp(rawLength, 35, maxLengthCm));
  if (spec.lengthCm !== undefined || clampedLength !== baseItem.lengthCm) {
    updates.lengthCm = clampedLength;
    if (spec.lengthCm !== undefined && Math.abs(Number(spec.lengthCm) - clampedLength) >= 1) {
      adaptations.push(
        `Largo de cubierta auxiliar ajustado a ${clampedLength} cm (límite panel Lenga 100×240 cm)`
      );
    }
  }

  if (spec.widthCm !== undefined && Number.isFinite(Number(spec.widthCm))) {
    const clampedWidth = Math.round(clamp(Number(spec.widthCm), 40, AUX_MAX_PANEL_WIDTH_CM));
    updates.widthCm = clampedWidth;
    if (Math.abs(Number(spec.widthCm) - clampedWidth) >= 1) {
      adaptations.push(
        `Ancho de cubierta auxiliar ajustado a ${clampedWidth} cm (máximo 100 cm del panel Lenga)`
      );
    }
  }

  if (spec.wingDepthCm !== undefined && Number.isFinite(Number(spec.wingDepthCm))) {
    updates.wingDepthCm = Math.round(clamp(Number(spec.wingDepthCm), 20, 60));
  }

  if (spec.wingLengthCm !== undefined && Number.isFinite(Number(spec.wingLengthCm))) {
    updates.wingLengthCm = Math.round(clamp(Number(spec.wingLengthCm), 0, AUX_MAX_PANEL_LENGTH_CM));
  }

  let nextSupportType: AuxiliarySupportType =
    spec.supportType === 'wood_panel' ||
    spec.supportType === 'metal_frame' ||
    spec.supportType === 'none'
      ? spec.supportType
      : baseItem.supportType;

  if (clampedLength > AUX_MAX_CANTILEVER_WITHOUT_LEG_CM && nextSupportType === 'none') {
    nextSupportType = 'wood_panel';
    adaptations.push(
      `Se activó pata de apoyo en madera Lenga porque la proyección (${clampedLength} cm) supera el voladizo máximo sin pata (${AUX_MAX_CANTILEVER_WITHOUT_LEG_CM} cm)`
    );
  }
  if (spec.supportType !== undefined || nextSupportType !== baseItem.supportType) {
    updates.supportType = nextSupportType;
  }

  if (spec.supportSetbackCm !== undefined && Number.isFinite(Number(spec.supportSetbackCm))) {
    updates.supportSetbackCm = Math.round(clamp(Number(spec.supportSetbackCm), 0, 45));
  }

  if (spec.showBrackets !== undefined) {
    updates.showBrackets = Boolean(spec.showBrackets);
  }

  if (spec.materialTextureId !== undefined) {
    const resolvedMat = resolveApprovedAuxWoodCountertop(spec.materialTextureId);
    updates.materialTextureId = resolvedMat.material.id;
    updates.thicknessMm = resolvedMat.material.thicknessMm;
    if (resolvedMat.wasFallback) {
      adaptations.push(
        `Material de cubierta auxiliar "${spec.materialTextureId}" adaptado a ${resolvedMat.material.name}`
      );
    }
  }

  if (typeof spec.name === 'string' && spec.name.trim()) {
    updates.name = spec.name.trim();
  }

  return updates;
}

function applyAuxiliaryCountertopActions(
  actions: {
    removeIds?: string[];
    add?: AiAuxiliaryCountertopSpec[];
    update?: AiAuxiliaryCountertopUpdateSpec[];
  },
  appliedSummary: string[],
  warnings: string[],
  adaptations: string[]
) {
  if (Array.isArray(actions.removeIds) && actions.removeIds.length > 0) {
    const st = useKitchenStore.getState();
    const existingList = st.auxiliaryCountertops || [];
    let removedCount = 0;
    for (const rawId of actions.removeIds) {
      const target =
        existingList.find((a) => a.id === rawId) ||
        (existingList.length === 1 && actions.removeIds.length === 1 ? existingList[0] : undefined);
      if (target) {
        useKitchenStore.getState().removeAuxiliaryCountertop(target.id);
        removedCount += 1;
      }
    }
    if (removedCount > 0) {
      appliedSummary.push(`Eliminada(s) ${removedCount} cubierta(s) auxiliar(es) de lenga`);
    }
  }

  if (Array.isArray(actions.add) && actions.add.length > 0) {
    for (const spec of actions.add) {
      const st = useKitchenStore.getState();
      const runs = getAvailableRunsForAuxCountertop(
        st.cabinets,
        st.countertopConfig,
        st.walls,
        st.architecturalElements,
        st.roomConfig,
        st.islandBackConfig
      );
      if (runs.length === 0) {
        warnings.push(
          'No se pudo agregar la cubierta auxiliar de lenga porque no existe ningún mueble base ni isla en la escena.'
        );
        continue;
      }

      const reqRunId = (spec.targetRunId || '').trim().toLowerCase();
      let targetRun = reqRunId
        ? runs.find((r) => r.id.toLowerCase() === reqRunId || r.name.toLowerCase().includes(reqRunId))
        : undefined;
      if (!targetRun && (spec.targetType === 'island' || spec.targetType === 'base')) {
        targetRun = runs.find((r) => r.type === spec.targetType);
      }
      if (!targetRun) {
        targetRun = runs[0];
      }

      const shape: AuxiliaryCountertopShape = spec.shape === 'l_shape' ? 'l_shape' : 'straight';
      if (shape === 'l_shape' && targetRun.type === 'island') {
        applyIslandFlushForAuxL(targetRun, appliedSummary);
      }

      const newId = useKitchenStore.getState().addAuxiliaryCountertop(shape, targetRun.id);
      const created = (useKitchenStore.getState().auxiliaryCountertops || []).find((a) => a.id === newId);
      if (created) {
        const defaultMat = resolveApprovedAuxWoodCountertop().material;
        const updates = buildValidatedAuxCountertopUpdates(
          {
            ...spec,
            shape,
            materialTextureId: spec.materialTextureId ?? defaultMat.id,
          },
          created,
          adaptations
        );
        useKitchenStore.getState().updateAuxiliaryCountertop(newId, updates);

        const finalItem =
          (useKitchenStore.getState().auxiliaryCountertops || []).find((a) => a.id === newId) || created;
        const shapeLabel = finalItem.shape === 'l_shape' ? 'en L' : 'recta';
        appliedSummary.push(
          `Agregada cubierta auxiliar de Lenga ${shapeLabel} (${finalItem.lengthCm}×${finalItem.widthCm} cm, alt. ${finalItem.heightCm} cm) adherida a ${targetRun.type === 'island' ? 'Isla' : 'Base'} ${targetRun.name}`
        );
      }
    }
  }

  if (Array.isArray(actions.update) && actions.update.length > 0) {
    for (const spec of actions.update) {
      const st = useKitchenStore.getState();
      const existingList = st.auxiliaryCountertops || [];
      const existing =
        existingList.find((a) => a.id === spec.auxId) ||
        (existingList.length === 1 ? existingList[0] : undefined);
      if (!existing) {
        warnings.push(`No se encontró la cubierta auxiliar "${spec.auxId}" para modificar.`);
        continue;
      }

      const runs = getAvailableRunsForAuxCountertop(
        st.cabinets,
        st.countertopConfig,
        st.walls,
        st.architecturalElements,
        st.roomConfig,
        st.islandBackConfig
      );

      let nextTargetRunId = existing.targetRunId;
      if (spec.targetRunId) {
        const reqRunId = spec.targetRunId.trim().toLowerCase();
        const foundRun = runs.find(
          (r) => r.id.toLowerCase() === reqRunId || r.name.toLowerCase().includes(reqRunId)
        );
        if (foundRun) nextTargetRunId = foundRun.id;
      } else if (spec.targetType === 'island' || spec.targetType === 'base') {
        const foundRun = runs.find((r) => r.type === spec.targetType);
        if (foundRun) nextTargetRunId = foundRun.id;
      }

      const nextShape: AuxiliaryCountertopShape =
        spec.shape === 'l_shape' || spec.shape === 'straight' ? spec.shape : existing.shape;
      const resolvedRun =
        (nextTargetRunId ? runs.find((r) => r.id === nextTargetRunId) : undefined) || runs[0];

      if (nextShape === 'l_shape' && resolvedRun?.type === 'island') {
        applyIslandFlushForAuxL(resolvedRun, appliedSummary);
      }

      const updates = buildValidatedAuxCountertopUpdates(spec, existing, adaptations);
      if (nextTargetRunId !== existing.targetRunId) {
        updates.targetRunId = nextTargetRunId;
      }

      if (Object.keys(updates).length > 0) {
        useKitchenStore.getState().updateAuxiliaryCountertop(existing.id, updates);
        const updated =
          (useKitchenStore.getState().auxiliaryCountertops || []).find((a) => a.id === existing.id) ||
          existing;
        appliedSummary.push(
          `Actualizada cubierta auxiliar de Lenga (${updated.shape === 'l_shape' ? 'en L' : 'recta'}, ${updated.lengthCm}×${updated.widthCm} cm, alt. ${updated.heightCm} cm)`
        );
      }
    }
  }
}

function buildCabinetObject(
  specs: ReturnType<typeof resolveApprovedModuleTool>['specs'],
  width: number,
  height: number,
  depth: number,
  position: [number, number, number],
  rotation: number,
  item: AiDesignModuleItem,
  baseTex: { url: string; material: 'melamina' | 'hpl' },
  wallTex: { url: string; material: 'melamina' | 'hpl' },
  structTex: { url: string; material: 'melamina' | 'hpl' }
): CabinetType {
  const frontTex = specs.type === 'wall' ? wallTex : baseTex;
  return {
    id: `cab_ai_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    type: specs.type,
    variant: specs.variant,
    width: Math.round(width * 10) / 10,
    height: Math.round(height * 10) / 10,
    depth: Math.round(depth * 10) / 10,
    position,
    rotation,
    color: frontTex.url,
    structureColor: structTex.url,
    structureMaterial: structTex.material,
    doorColor: frontTex.url,
    doorMaterial: frontTex.material,
    drawerFrontColor: frontTex.url,
    drawerFrontMaterial: frontTex.material,
    shelfColor: structTex.url,
    shelfMaterial: structTex.material,
    shelvesCount:
      item.shelvesCount !== undefined && Number.isFinite(Number(item.shelvesCount))
        ? clamp(Math.round(Number(item.shelvesCount)), 0, 8)
        : specs.shelvesCount !== undefined
        ? specs.shelvesCount
        : specs.type === 'wall'
        ? 2
        : specs.type === 'tall'
        ? 4
        : 1,
    ...(item.shelvesCountLower !== undefined ? { shelvesCountLower: clamp(Math.round(Number(item.shelvesCountLower)), 0, 4) } : {}),
    ...(item.shelvesCountUpper !== undefined ? { shelvesCountUpper: clamp(Math.round(Number(item.shelvesCountUpper)), 0, 6) } : {}),
    ...(item.leftCoverPanel && specs.type !== 'decoration'
      ? { leftCoverPanel: buildCoverPanelFromInput(item.leftCoverPanel, undefined, { type: specs.type, depth, variant: specs.variant }, []) }
      : specs.leftCoverPanel
      ? { leftCoverPanel: specs.leftCoverPanel }
      : {}),
    ...(item.rightCoverPanel && specs.type !== 'decoration'
      ? { rightCoverPanel: buildCoverPanelFromInput(item.rightCoverPanel, undefined, { type: specs.type, depth, variant: specs.variant }, []) }
      : specs.rightCoverPanel
      ? { rightCoverPanel: specs.rightCoverPanel }
      : {}),
    ...(specs.variant === 'wall_over_fridge'
      ? { overFridgeFrontType: item.overFridgeFrontType === 'lift_up' ? 'lift_up' : (specs.overFridgeFrontType || '2_doors') }
      : {}),
    drawersCount: specs.drawersCount,
    hasHanger: specs.hasHanger,
    hasDoors: specs.hasDoors,
    innerDrawers: specs.innerDrawers,
    blindWidth: specs.blindWidth ?? (isCornerBlindVariant(specs.variant) ? (specs.type === 'wall' ? depth : 60) : undefined),
    ...(item.cornerFillerFrontCm !== undefined && Number.isFinite(Number(item.cornerFillerFrontCm))
      ? { cornerFillerFront: clamp(Math.round(Number(item.cornerFillerFrontCm) * 10) / 10, 2, 20) }
      : specs.cornerFillerFront !== undefined
      ? { cornerFillerFront: specs.cornerFillerFront }
      : isCornerBlindVariant(specs.variant)
      ? { cornerFillerFront: 5 }
      : {}),
    ...(item.cornerFillerReturnCm !== undefined && Number.isFinite(Number(item.cornerFillerReturnCm))
      ? { cornerFillerReturn: clamp(Math.round(Number(item.cornerFillerReturnCm) * 10) / 10, 2, 20) }
      : specs.cornerFillerReturn !== undefined
      ? { cornerFillerReturn: specs.cornerFillerReturn }
      : isCornerBlindVariant(specs.variant)
      ? { cornerFillerReturn: 5 }
      : {}),
    ...(specs.isPeninsulaConnector
      ? {
          isPeninsulaConnector: true,
          peninsulaConnectorMode: item.peninsulaConnectorMode || specs.peninsulaConnectorMode || 'exterior_door',
          peninsulaBackSide: item.peninsulaBackSide || specs.peninsulaBackSide || 'right',
        }
      : {}),
    hingeSide: item.hingeSide,
  };
}
