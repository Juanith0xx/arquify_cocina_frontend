import * as THREE from 'three';

export type RibbedProfileType = 'ripado_pintado' | 'ripado' | 'micro_ripado';

export interface RibbedCladdingSpec {
  id: string;
  code: string;
  name: string;
  brand: string;
  line: string;
  profile: RibbedProfileType;
  finish: string;
  substrate: string;
  thicknessMm: number;
  panelWidthMm: number;
  panelHeightMm: number;
  lateralAdvanceMm: number;
  unitsPerBox: number;
  boxCoverageM2: number;
  weightInfo: string;
  unionType: string;
  slatWidthMm: number;
  grooveWidthMm: number;
  baseColor: string;
  grainColor?: string;
  grooveColor: string;
  grooveBottomColor: string;
  hasWoodGrain: boolean;
  roughnessSlat: number;
  roughnessGroove: number;
  priceBoxClp: number;
}

export const MASISA_RIBBED_CLADDING_SPECS: RibbedCladdingSpec[] = [
  // === PDF 1: MASISA REVESTIMIENTO TABLEADO RIPADO PINTADO (LÍNEA TENDENCIAS) ===
  {
    id: 'tex-masisa-ripado-pintado-blanco',
    code: 'MAS-RP-BLANCO',
    name: 'Tableado Ripado Pintado Blanco',
    brand: 'Masisa',
    line: 'Línea Tendencias',
    profile: 'ripado_pintado',
    finish: 'Pintado Mate · Ripado 15 mm',
    substrate: 'MDF',
    thicknessMm: 15,
    panelWidthMm: 160,
    panelHeightMm: 2440,
    lateralAdvanceMm: 150,
    unitsPerBox: 4,
    boxCoverageM2: 1.56,
    weightInfo: '3,65 kg/unid.',
    unionType: 'Machihembrado',
    slatWidthMm: 24,
    grooveWidthMm: 6,
    baseColor: '#ECEEEB',
    grooveColor: '#D4D8D4',
    grooveBottomColor: '#B8BEB8',
    hasWoodGrain: false,
    roughnessSlat: 0.58,
    roughnessGroove: 0.78,
    priceBoxClp: 54900,
  },
  {
    id: 'tex-masisa-ripado-pintado-verde-glaciar',
    code: 'MAS-RP-VGLACIAR',
    name: 'Tableado Ripado Pintado Verde Glaciar',
    brand: 'Masisa',
    line: 'Línea Tendencias',
    profile: 'ripado_pintado',
    finish: 'Pintado Mate · Ripado 15 mm',
    substrate: 'MDF',
    thicknessMm: 15,
    panelWidthMm: 160,
    panelHeightMm: 2440,
    lateralAdvanceMm: 150,
    unitsPerBox: 4,
    boxCoverageM2: 1.56,
    weightInfo: '3,65 kg/unid.',
    unionType: 'Machihembrado',
    slatWidthMm: 24,
    grooveWidthMm: 6,
    baseColor: '#9AA396',
    grooveColor: '#7C8678',
    grooveBottomColor: '#5D6659',
    hasWoodGrain: false,
    roughnessSlat: 0.58,
    roughnessGroove: 0.78,
    priceBoxClp: 54900,
  },
  {
    id: 'tex-masisa-ripado-pintado-pacifico',
    code: 'MAS-RP-PACIFICO',
    name: 'Tableado Ripado Pintado Pacífico',
    brand: 'Masisa',
    line: 'Línea Tendencias',
    profile: 'ripado_pintado',
    finish: 'Pintado Mate · Ripado 15 mm',
    substrate: 'MDF',
    thicknessMm: 15,
    panelWidthMm: 160,
    panelHeightMm: 2440,
    lateralAdvanceMm: 150,
    unitsPerBox: 4,
    boxCoverageM2: 1.56,
    weightInfo: '3,65 kg/unid.',
    unionType: 'Machihembrado',
    slatWidthMm: 24,
    grooveWidthMm: 6,
    baseColor: '#818C94',
    grooveColor: '#667078',
    grooveBottomColor: '#4B535A',
    hasWoodGrain: false,
    roughnessSlat: 0.58,
    roughnessGroove: 0.78,
    priceBoxClp: 54900,
  },
  {
    id: 'tex-masisa-ripado-pintado-gris-grafito',
    code: 'MAS-RP-GGRAFITO',
    name: 'Tableado Ripado Pintado Gris Grafito',
    brand: 'Masisa',
    line: 'Línea Tendencias',
    profile: 'ripado_pintado',
    finish: 'Pintado Mate · Ripado 15 mm',
    substrate: 'MDF',
    thicknessMm: 15,
    panelWidthMm: 160,
    panelHeightMm: 2440,
    lateralAdvanceMm: 150,
    unitsPerBox: 4,
    boxCoverageM2: 1.56,
    weightInfo: '3,65 kg/unid.',
    unionType: 'Machihembrado',
    slatWidthMm: 24,
    grooveWidthMm: 6,
    baseColor: '#363C40',
    grooveColor: '#252A2D',
    grooveBottomColor: '#16191B',
    hasWoodGrain: false,
    roughnessSlat: 0.56,
    roughnessGroove: 0.8,
    priceBoxClp: 54900,
  },

  // === PDF 2: MASISA REVESTIMIENTO TABLEADO RIPADO Y MICRO RIPADO (LÍNEA INNOVACIÓN) ===
  {
    id: 'tex-masisa-ripado-carvalo',
    code: 'MAS-RI-CARVALO',
    name: 'Tableado Ripado Carvalo',
    brand: 'Masisa',
    line: 'Línea Innovación',
    profile: 'ripado',
    finish: 'Melamina Madera · Ripado 23/8 mm (12 mm)',
    substrate: 'MDF natural',
    thicknessMm: 12,
    panelWidthMm: 218,
    panelHeightMm: 2480,
    lateralAdvanceMm: 214,
    unitsPerBox: 4,
    boxCoverageM2: 2.16,
    weightInfo: '16 kg/caja',
    unionType: 'Tinglado',
    slatWidthMm: 23,
    grooveWidthMm: 8,
    baseColor: '#D1B189',
    grainColor: '#B58D60',
    grooveColor: '#A98963',
    grooveBottomColor: '#7B6042',
    hasWoodGrain: true,
    roughnessSlat: 0.52,
    roughnessGroove: 0.84,
    priceBoxClp: 68900,
  },
  {
    id: 'tex-masisa-micro-ripado-carvalo',
    code: 'MAS-MR-CARVALO',
    name: 'Tableado Micro Ripado Carvalo',
    brand: 'Masisa',
    line: 'Línea Innovación',
    profile: 'micro_ripado',
    finish: 'Melamina Madera · Micro Ripado 13/3 mm (12 mm)',
    substrate: 'MDF natural',
    thicknessMm: 12,
    panelWidthMm: 218,
    panelHeightMm: 2480,
    lateralAdvanceMm: 214,
    unitsPerBox: 4,
    boxCoverageM2: 2.16,
    weightInfo: '16 kg/caja',
    unionType: 'Tinglado',
    slatWidthMm: 13,
    grooveWidthMm: 3,
    baseColor: '#D1B189',
    grainColor: '#B58D60',
    grooveColor: '#A98963',
    grooveBottomColor: '#7B6042',
    hasWoodGrain: true,
    roughnessSlat: 0.52,
    roughnessGroove: 0.84,
    priceBoxClp: 68900,
  },
  {
    id: 'tex-masisa-ripado-bosco',
    code: 'MAS-RI-BOSCO',
    name: 'Tableado Ripado Bosco',
    brand: 'Masisa',
    line: 'Línea Innovación',
    profile: 'ripado',
    finish: 'Melamina Madera · Ripado 23/8 mm (12 mm)',
    substrate: 'MDF pigmentado oscuro',
    thicknessMm: 12,
    panelWidthMm: 218,
    panelHeightMm: 2480,
    lateralAdvanceMm: 214,
    unitsPerBox: 4,
    boxCoverageM2: 2.16,
    weightInfo: '16 kg/caja',
    unionType: 'Tinglado',
    slatWidthMm: 23,
    grooveWidthMm: 8,
    baseColor: '#695342',
    grainColor: '#4A382A',
    grooveColor: '#292421',
    grooveBottomColor: '#161311',
    hasWoodGrain: true,
    roughnessSlat: 0.54,
    roughnessGroove: 0.88,
    priceBoxClp: 68900,
  },
  {
    id: 'tex-masisa-micro-ripado-bosco',
    code: 'MAS-MR-BOSCO',
    name: 'Tableado Micro Ripado Bosco',
    brand: 'Masisa',
    line: 'Línea Innovación',
    profile: 'micro_ripado',
    finish: 'Melamina Madera · Micro Ripado 13/3 mm (12 mm)',
    substrate: 'MDF pigmentado oscuro',
    thicknessMm: 12,
    panelWidthMm: 218,
    panelHeightMm: 2480,
    lateralAdvanceMm: 214,
    unitsPerBox: 4,
    boxCoverageM2: 2.16,
    weightInfo: '16 kg/caja',
    unionType: 'Tinglado',
    slatWidthMm: 13,
    grooveWidthMm: 3,
    baseColor: '#695342',
    grainColor: '#4A382A',
    grooveColor: '#292421',
    grooveBottomColor: '#161311',
    hasWoodGrain: true,
    roughnessSlat: 0.54,
    roughnessGroove: 0.88,
    priceBoxClp: 68900,
  },
];

const SPEC_BY_ID = new Map<string, RibbedCladdingSpec>(
  MASISA_RIBBED_CLADDING_SPECS.map((s) => [s.id, s])
);

export function buildRibbedPreviewSvgDataUrl(spec: RibbedCladdingSpec): string {
  const pitch = spec.slatWidthMm + spec.grooveWidthMm;
  const repeatCount = spec.profile === 'micro_ripado' ? 8 : 5;
  const totalMm = pitch * repeatCount;
  const viewW = 160;
  const viewH = 160;
  const scale = viewW / totalMm;

  const rects: string[] = [];
  rects.push(`<rect width="${viewW}" height="${viewH}" fill="${spec.grooveBottomColor}"/>`);

  for (let i = 0; i < repeatCount; i++) {
    const x = i * pitch * scale;
    const slatW = spec.slatWidthMm * scale;
    const grooveW = spec.grooveWidthMm * scale;

    // Cara frontal del listón vertical
    rects.push(`<rect x="${x.toFixed(2)}" y="0" width="${slatW.toFixed(2)}" height="${viewH}" fill="${spec.baseColor}"/>`);
    // Borde de luz lateral izquierda y sombra derecha para lectura inmediata de volumen
    rects.push(`<rect x="${x.toFixed(2)}" y="0" width="${Math.max(1, slatW * 0.12).toFixed(2)}" height="${viewH}" fill="#ffffff" fill-opacity="0.16"/>`);
    rects.push(`<rect x="${(x + slatW - Math.max(1, slatW * 0.1)).toFixed(2)}" y="0" width="${Math.max(1, slatW * 0.1).toFixed(2)}" height="${viewH}" fill="#000000" fill-opacity="0.14"/>`);

    // Vetas verticales sutiles en maderas
    if (spec.hasWoodGrain && spec.grainColor) {
      const gx1 = x + slatW * 0.34;
      const gx2 = x + slatW * 0.67;
      rects.push(`<rect x="${gx1.toFixed(2)}" y="0" width="${Math.max(0.8, slatW * 0.08).toFixed(2)}" height="${viewH}" fill="${spec.grainColor}" fill-opacity="0.28"/>`);
      rects.push(`<rect x="${gx2.toFixed(2)}" y="0" width="${Math.max(0.6, slatW * 0.06).toFixed(2)}" height="${viewH}" fill="${spec.grainColor}" fill-opacity="0.22"/>`);
    }

    // Cantería / ranura vertical
    rects.push(`<rect x="${(x + slatW).toFixed(2)}" y="0" width="${grooveW.toFixed(2)}" height="${viewH}" fill="${spec.grooveColor}"/>`);
    rects.push(`<rect x="${(x + slatW).toFixed(2)}" y="0" width="${Math.max(0.9, grooveW * 0.32).toFixed(2)}" height="${viewH}" fill="#000000" fill-opacity="0.28"/>`);
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${viewW} ${viewH}" data-ribbed-id="${spec.id}">${rects.join('')}</svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

const PREVIEW_URL_BY_ID = new Map<string, string>(
  MASISA_RIBBED_CLADDING_SPECS.map((s) => [s.id, buildRibbedPreviewSvgDataUrl(s)])
);

export function getRibbedPreviewUrl(specId: string): string {
  const existing = PREVIEW_URL_BY_ID.get(specId);
  if (existing) return existing;
  const spec = SPEC_BY_ID.get(specId) || MASISA_RIBBED_CLADDING_SPECS[0];
  return buildRibbedPreviewSvgDataUrl(spec);
}

export interface CustomTextureLike {
  id: string;
  name?: string;
  code?: string;
  brand?: string;
  category?: string;
  finish?: string;
  thicknessMm?: number;
  url?: string;
  previewUrl?: string;
  priceSheetClp?: number;
  priceM2Clp?: number;
}

export function isRibbedTextureRecord(tex?: CustomTextureLike | null): boolean {
  if (!tex) return false;
  if (tex.category === 'revestimientos_ripados') return true;
  if (SPEC_BY_ID.has(tex.id)) return true;
  const url = `${tex.url || ''} ${tex.previewUrl || ''}`;
  if (url.includes('data-ribbed-id')) return true;
  return false;
}

export function extractRibbedIdFromString(val?: string | null): string | null {
  if (!val) return null;
  if (SPEC_BY_ID.has(val)) return val;
  const cleanId = val.replace(/^sup-/, '');
  if (SPEC_BY_ID.has(cleanId)) return cleanId;

  try {
    const decoded = val.includes('%') ? decodeURIComponent(val) : val;
    const match = decoded.match(/data-ribbed-id="([^"]+)"/);
    if (match && match[1]) return match[1];
  } catch {
    // ignore malformed URI encoding
  }
  return null;
}

export function resolveRibbedCladdingSpec(
  idOrUrl?: string | null,
  adminTextures?: CustomTextureLike[]
): RibbedCladdingSpec | null {
  if (!idOrUrl) return null;

  // 1. Coincidencia directa por ID o atributo embebido en SVG
  const extractedId = extractRibbedIdFromString(idOrUrl);
  if (extractedId && SPEC_BY_ID.has(extractedId)) {
    return SPEC_BY_ID.get(extractedId)!;
  }

  // 2. Buscar en texturas del Backoffice (soporta nuevas terminaciones ripadas creadas por el usuario)
  if (Array.isArray(adminTextures) && adminTextures.length > 0) {
    const normalized = idOrUrl.trim();
    const matched = adminTextures.find(
      (t) =>
        t.id === normalized ||
        `sup-${t.id}` === normalized ||
        t.url === normalized ||
        t.previewUrl === normalized
    );
    if (matched && isRibbedTextureRecord(matched)) {
      if (SPEC_BY_ID.has(matched.id)) {
        return SPEC_BY_ID.get(matched.id)!;
      }
      const nLower = `${matched.name || ''} ${matched.finish || ''}`.toLowerCase();
      const isMicro = nLower.includes('micro');
      const isPainted = nLower.includes('pintado') || matched.thicknessMm === 15;
      const isDark = nLower.includes('bosco') || nLower.includes('grafito') || nLower.includes('negro') || nLower.includes('oscuro');
      const isWood = nLower.includes('carvalo') || nLower.includes('bosco') || nLower.includes('roble') || nLower.includes('madera') || nLower.includes('nogal');
      const baseHex =
        matched.url && matched.url.startsWith('#')
          ? matched.url
          : isDark
          ? '#4A433E'
          : isWood
          ? '#CFAF86'
          : '#D8DCD8';

      return {
        id: matched.id,
        code: matched.code || matched.id.toUpperCase(),
        name: matched.name || 'Revestimiento Ripado',
        brand: matched.brand || 'Catálogo',
        line: isPainted ? 'Línea Tendencias' : 'Línea Innovación',
        profile: isMicro ? 'micro_ripado' : isPainted ? 'ripado_pintado' : 'ripado',
        finish: matched.finish || 'Revestimiento Ripado Vertical',
        substrate: isDark ? 'MDF pigmentado' : 'MDF',
        thicknessMm: matched.thicknessMm || (isPainted ? 15 : 12),
        panelWidthMm: isPainted ? 160 : 218,
        panelHeightMm: isPainted ? 2440 : 2480,
        lateralAdvanceMm: isPainted ? 150 : 214,
        unitsPerBox: 4,
        boxCoverageM2: isPainted ? 1.56 : 2.16,
        weightInfo: isPainted ? '3,65 kg/unid.' : '16 kg/caja',
        unionType: isPainted ? 'Machihembrado' : 'Tinglado',
        slatWidthMm: isMicro ? 13 : isPainted ? 24 : 23,
        grooveWidthMm: isMicro ? 3 : isPainted ? 6 : 8,
        baseColor: baseHex,
        grainColor: isWood ? (isDark ? '#3B2C22' : '#AD865B') : undefined,
        grooveColor: isDark ? '#201D1B' : '#8C7F70',
        grooveBottomColor: isDark ? '#12100F' : '#63594D',
        hasWoodGrain: isWood,
        roughnessSlat: isWood ? 0.52 : 0.58,
        roughnessGroove: 0.84,
        priceBoxClp: matched.priceSheetClp || 59900,
      };
    }
  }

  return null;
}

// === CACHÉ DE CANVASES PROCEDURALES PBR (CERO RE-GENERACIÓN POR FRAME) ===
interface CachedPbrCanvases {
  colorCanvas: HTMLCanvasElement;
  normalCanvas: HTMLCanvasElement;
  roughnessCanvas: HTMLCanvasElement;
  tileWidthCm: number;
  tileHeightCm: number;
}

const pbrCanvasCache = new Map<string, CachedPbrCanvases>();

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  if (clean.length === 3) {
    return [
      parseInt(clean[0] + clean[0], 16),
      parseInt(clean[1] + clean[1], 16),
      parseInt(clean[2] + clean[2], 16),
    ];
  }
  if (clean.length >= 6) {
    return [
      parseInt(clean.slice(0, 2), 16),
      parseInt(clean.slice(2, 4), 16),
      parseInt(clean.slice(4, 6), 16),
    ];
  }
  return [200, 200, 200];
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function clampByte(v: number): number {
  return Math.max(0, Math.min(255, Math.round(v)));
}

function seededNoise(x: number, y: number, seed: number): number {
  const n = Math.sin(x * 12.9898 + y * 78.233 + seed * 37.719) * 43758.5453;
  return n - Math.floor(n);
}

function getOrCreatePbrCanvases(spec: RibbedCladdingSpec): CachedPbrCanvases | null {
  if (typeof document === 'undefined') return null;

  const cacheKey = `${spec.id}|${spec.profile}|${spec.baseColor}|${spec.grooveColor}|${spec.slatWidthMm}|${spec.grooveWidthMm}`;
  const cached = pbrCanvasCache.get(cacheKey);
  if (cached) return cached;

  const pitchMm = spec.slatWidthMm + spec.grooveWidthMm;
  const repeatCycles = spec.profile === 'micro_ripado' ? 8 : 5;
  const tileWidthCm = (pitchMm * repeatCycles) / 10; // ej. 15.5 cm (Ripado), 12.8 cm (Micro), 15.0 cm (Pintado)
  const tileHeightCm = 120; // 1.20 m vertical para vetas largas sin repetición evidente

  const width = 512;
  const height = spec.hasWoodGrain ? 512 : 128;

  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = width;
  colorCanvas.height = height;
  const colorCtx = colorCanvas.getContext('2d');

  const normalCanvas = document.createElement('canvas');
  normalCanvas.width = width;
  normalCanvas.height = height;
  const normalCtx = normalCanvas.getContext('2d');

  const roughnessCanvas = document.createElement('canvas');
  roughnessCanvas.width = width;
  roughnessCanvas.height = height;
  const roughCtx = roughnessCanvas.getContext('2d');

  if (!colorCtx || !normalCtx || !roughCtx) return null;

  const colorImg = colorCtx.createImageData(width, height);
  const normalImg = normalCtx.createImageData(width, height);
  const roughImg = roughCtx.createImageData(width, height);

  const [bR, bG, bB] = hexToRgb(spec.baseColor);
  const [gR, gG, gB] = hexToRgb(spec.grainColor || spec.baseColor);
  const [grR, grG, grB] = hexToRgb(spec.grooveColor);
  const [gbR, gbG, gbB] = hexToRgb(spec.grooveBottomColor);

  const slatRatio = spec.slatWidthMm / pitchMm;
  const bevelFraction = spec.profile === 'micro_ripado' ? 0.045 : 0.032;

  // Precomputar perfil horizontal 1D (albedo base, oclusión, normal X/Z, rugosidad)
  const colProfile = new Array<{
    isGroove: boolean;
    slatIndex: number;
    ao: number;
    nx: number;
    nz: number;
    roughByte: number;
    r: number;
    g: number;
    b: number;
  }>(width);

  for (let x = 0; x < width; x++) {
    const cyclePos = (x / width) * repeatCycles;
    const slatIndex = Math.floor(cyclePos);
    const localU = cyclePos - slatIndex; // [0..1) dentro de un paso (listón + cantería)

    const isGroove = localU >= slatRatio;
    let r = bR;
    let g = bG;
    let b = bB;
    let ao = 1.0;
    let nx = 0;
    let nz = 1;
    let rough = spec.roughnessSlat;

    if (!isGroove) {
      // Cara frontal del listón con leve variación por listón y bisel en bordes
      const slatTone = 1 + (seededNoise(slatIndex, 3, 17) - 0.5) * (spec.hasWoodGrain ? 0.06 : 0.025);
      r = bR * slatTone;
      g = bG * slatTone;
      b = bB * slatTone;

      const distFromLeft = localU;
      const distFromRight = slatRatio - localU;
      if (distFromLeft < bevelFraction) {
        const t = distFromLeft / bevelFraction;
        nx = -0.68 * (1 - t);
        nz = Math.sqrt(Math.max(0.1, 1 - nx * nx));
        ao = lerp(0.86, 1.0, t);
      } else if (distFromRight < bevelFraction) {
        const t = distFromRight / bevelFraction;
        nx = 0.68 * (1 - t);
        nz = Math.sqrt(Math.max(0.1, 1 - nx * nx));
        ao = lerp(0.84, 1.0, t);
      }
    } else {
      // Interior de la cantería (paredes verticales inclinadas + fondo con oclusión)
      const grooveU = (localU - slatRatio) / Math.max(0.001, 1 - slatRatio); // [0..1]
      const wallEdge = 0.22;
      if (grooveU < wallEdge) {
        const t = grooveU / wallEdge;
        nx = 0.88 * (1 - t * 0.4);
        nz = Math.sqrt(Math.max(0.15, 1 - nx * nx));
        r = lerp(grR, gbR, t);
        g = lerp(grG, gbG, t);
        b = lerp(grB, gbB, t);
        ao = lerp(0.72, 0.56, t);
      } else if (grooveU > 1 - wallEdge) {
        const t = (1 - grooveU) / wallEdge;
        nx = -0.88 * (1 - t * 0.4);
        nz = Math.sqrt(Math.max(0.15, 1 - nx * nx));
        r = lerp(grR, gbR, t);
        g = lerp(grG, gbG, t);
        b = lerp(grB, gbB, t);
        ao = lerp(0.74, 0.58, t);
      } else {
        nx = 0;
        nz = 1;
        r = gbR;
        g = gbG;
        b = gbB;
        // Oclusión más intensa en esquinas interiores de la cantería
        const centerDist = Math.abs(grooveU - 0.5) * 2;
        ao = lerp(0.66, 0.52, centerDist);
      }
      rough = spec.roughnessGroove;
    }

    colProfile[x] = {
      isGroove,
      slatIndex,
      ao,
      nx,
      nz,
      roughByte: clampByte(rough * 255),
      r,
      g,
      b,
    };
  }

  for (let y = 0; y < height; y++) {
    const vNorm = y / height;
    for (let x = 0; x < width; x++) {
      const p = colProfile[x];
      const idx = (y * width + x) * 4;

      let r = p.r;
      let g = p.g;
      let b = p.b;
      let roughByte = p.roughByte;

      if (!p.isGroove && spec.hasWoodGrain) {
        // Veta vertical orgánica tileable en Y (usando armónicos periódicos en 2*PI*vNorm)
        const phase = p.slatIndex * 2.37;
        const streakX = x * 0.24 + Math.sin(vNorm * Math.PI * 2 + phase) * 2.1 + Math.sin(vNorm * Math.PI * 4 + phase * 1.7) * 0.9;
        const grainWave =
          0.5 +
          0.32 * Math.sin(streakX * 1.15 + phase) +
          0.18 * Math.sin(streakX * 2.8 - vNorm * Math.PI * 2 + phase * 0.5);
        const finePore = (seededNoise(x, Math.floor(y / 3), p.slatIndex + 11) - 0.5) * 0.12;
        const grainFactor = Math.max(0, Math.min(1, grainWave * 0.42 + finePore));
        r = lerp(r, gR, grainFactor);
        g = lerp(g, gG, grainFactor);
        b = lerp(b, gB, grainFactor);
        roughByte = clampByte(p.roughByte + (grainFactor - 0.2) * 26);
      } else if (!p.isGroove) {
        // Micro-textura mate muy sutil para pintura MDF
        const matteMicro = (seededNoise(x, y, 5) - 0.5) * 4;
        r += matteMicro;
        g += matteMicro;
        b += matteMicro;
      }

      colorImg.data[idx] = clampByte(r * p.ao);
      colorImg.data[idx + 1] = clampByte(g * p.ao);
      colorImg.data[idx + 2] = clampByte(b * p.ao);
      colorImg.data[idx + 3] = 255;

      // Tangent-space normal map: R = nx*0.5+0.5, G = 0.5, B = nz*0.5+0.5
      normalImg.data[idx] = clampByte((p.nx * 0.5 + 0.5) * 255);
      normalImg.data[idx + 1] = 128;
      normalImg.data[idx + 2] = clampByte((p.nz * 0.5 + 0.5) * 255);
      normalImg.data[idx + 3] = 255;

      roughImg.data[idx] = roughByte;
      roughImg.data[idx + 1] = roughByte;
      roughImg.data[idx + 2] = roughByte;
      roughImg.data[idx + 3] = 255;
    }
  }

  colorCtx.putImageData(colorImg, 0, 0);
  normalCtx.putImageData(normalImg, 0, 0);
  roughCtx.putImageData(roughImg, 0, 0);

  const result: CachedPbrCanvases = {
    colorCanvas,
    normalCanvas,
    roughnessCanvas,
    tileWidthCm,
    tileHeightCm,
  };
  pbrCanvasCache.set(cacheKey, result);
  return result;
}

export interface RibbedPbrTextureBundle {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  normalScale: THREE.Vector2;
  dispose: () => void;
}

/**
 * Crea un bundle PBR ligero compartiendo los canvases procedurales cacheados,
 * calibrado a escala real (mm) para un paño vertical de (panelWidthCm x panelHeightCm).
 * Costo GPU: 1 solo material por paño, 0 geometría extra de listones.
 */
export function createRibbedPbrTextureBundle(
  spec: RibbedCladdingSpec,
  panelWidthCm: number,
  panelHeightCm: number,
  xOffsetCm = 0
): RibbedPbrTextureBundle | null {
  const cached = getOrCreatePbrCanvases(spec);
  if (!cached) return null;

  const repeatX = Math.max(0.1, panelWidthCm / cached.tileWidthCm);
  const repeatY = Math.max(0.1, panelHeightCm / cached.tileHeightCm);
  const offsetX = xOffsetCm / cached.tileWidthCm;

  const setup = (canvas: HTMLCanvasElement, isColor: boolean) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.offset.set(offsetX, 0);
    tex.anisotropy = 4;
    if (isColor) {
      tex.colorSpace = THREE.SRGBColorSpace;
    }
    tex.needsUpdate = true;
    return tex;
  };

  const map = setup(cached.colorCanvas, true);
  const normalMap = setup(cached.normalCanvas, false);
  const roughnessMap = setup(cached.roughnessCanvas, false);
  const normalStrength = spec.profile === 'micro_ripado' ? 1.35 : 1.55;

  return {
    map,
    normalMap,
    roughnessMap,
    normalScale: new THREE.Vector2(normalStrength, normalStrength),
    dispose: () => {
      map.dispose();
      normalMap.dispose();
      roughnessMap.dispose();
    },
  };
}
