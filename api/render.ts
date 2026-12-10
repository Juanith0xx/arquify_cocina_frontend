import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import dotenv from 'dotenv';
import fs from 'fs';

try {
  if (fs.existsSync('.env.local')) {
    dotenv.config({ path: '.env.local', override: true });
  }
} catch {
  // ignore
}
dotenv.config({ override: true });

const PRIMARY_MODEL = 'gemini-nano-banana-3';
const FALLBACK_MODEL = 'gemini-nano-banana-2.1';

function resolveApiKey(): string {
  let apiKey = process.env.GEMINI_API_KEY || process.env.VITE_GEMINI_API_KEY || '';
  try {
    if (fs.existsSync('.env.local')) {
      const parsed = dotenv.parse(fs.readFileSync('.env.local'));
      if (parsed.GEMINI_API_KEY && parsed.GEMINI_API_KEY.trim()) {
        apiKey = parsed.GEMINI_API_KEY.trim();
      } else if (parsed.VITE_GEMINI_API_KEY && parsed.VITE_GEMINI_API_KEY.trim()) {
        apiKey = parsed.VITE_GEMINI_API_KEY.trim();
      }
    }
  } catch {
    // fallback to process.env
  }

  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY no está configurada en el servidor. Añade GEMINI_API_KEY en las variables de entorno y despliega nuevamente.'
    );
  }
  return apiKey;
}

function parseDataUrl(dataUrl: string, fallbackMime = 'image/png'): { mimeType: string; data: string } {
  let mimeType = fallbackMime;
  const mimeMatch = dataUrl.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,/);
  if (mimeMatch) {
    mimeType = mimeMatch[1];
  }
  const data = dataUrl.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
  return { mimeType, data };
}

function normalizeAspectRatio(aspectRatio?: string): string {
  const allowed = new Set(['1:1', '2:3', '3:2', '3:4', '4:3', '9:16', '16:9', '21:9']);
  if (aspectRatio && allowed.has(aspectRatio)) return aspectRatio;
  return '16:9';
}

function extractImageFromSdkResponse(response: any): string {
  for (const part of response?.candidates?.[0]?.content?.parts ?? []) {
    if (part?.inlineData?.data) {
      const mime = part.inlineData.mimeType ?? 'image/png';
      return `data:${mime};base64,${part.inlineData.data}`;
    }
  }
  return '';
}

function extractImageFromRestJson(json: any): string {
  for (const part of json?.candidates?.[0]?.content?.parts ?? []) {
    const inline = part?.inlineData || part?.inline_data;
    if (inline?.data) {
      const mime = inline.mimeType || inline.mime_type || 'image/png';
      return `data:${mime};base64,${inline.data}`;
    }
  }
  return '';
}

async function callNanoBananaRest(apiKey: string, model: string, payload: any): Promise<any> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'User-Agent': 'aistudio-build',
    },
    body: JSON.stringify(payload),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = json?.error?.message || `HTTP ${res.status} al consultar ${model}`;
    const err: any = new Error(msg);
    err.status = res.status;
    throw err;
  }
  return json;
}

function getLightingTimeOfDay(lighting: string): 'morning' | 'golden' | 'studio' | 'night' {
  const l = String(lighting || '').toLowerCase();
  if (l.includes('noche') || l.includes('night')) return 'night';
  if (l.includes('atardecer') || l.includes('golden')) return 'golden';
  if (l.includes('estudio') || l.includes('studio') || l.includes('difusa')) return 'studio';
  return 'morning';
}

function buildCeilingAndLightingDirective(params: {
  includeCeiling: boolean;
  ceilingLighting: string;
  ceilingHeightCm: number;
  hasIsland: boolean;
  hasModeledWindows: boolean;
  timeOfDay: 'morning' | 'golden' | 'studio' | 'night';
  underCabinetLed: boolean;
}): string {
  const { includeCeiling, ceilingLighting, ceilingHeightCm, hasIsland, hasModeledWindows, timeOfDay, underCabinetLed } = params;
  const isNightOrClosed = timeOfDay === 'night' || !hasModeledWindows;

  const lines: string[] = [];

  if (includeCeiling) {
    lines.push(
      `- ARCHITECTURAL CEILING LOCK (HEIGHT ${(ceilingHeightCm / 100).toFixed(2)} m):`,
      `  * The flat ceiling plane shown at the top of the 3D input capture is the exact architectural ceiling (smooth matte architectural plaster).`,
      `  * Preserve the EXACT wall-to-ceiling line and the exact vertical gap (or flush meet) between the top of upper cabinets/towers and the ceiling. NEVER invent bulkheads, soffits, vaulted ceilings, or stretch cabinets upward to meet the ceiling.`
    );

    if (ceilingLighting === 'recessed_downlights') {
      lines.push(
        `  * CEILING FIXTURES — RECESSED DOWNLIGHTS: Render sleek architectural trimless/minimalist recessed LED downlights STRICTLY at the exact circular marker positions visible on the 3D ceiling plane. Do NOT add extra fixtures elsewhere.`,
        isNightOrClosed
          ? `  * LIGHT EMISSION: The recessed downlights are ON (warm 3000K-3500K architectural architectural beam), casting soft natural light cones across the cabinet fronts and countertops.`
          : `  * LIGHT EMISSION: Natural daylight dominates; recessed downlights are softly lit or subtly on without overpowering natural sunlight or shifting melamine color.`
      );
    } else if (ceilingLighting === 'island_pendants' && hasIsland) {
      lines.push(
        `  * CEILING FIXTURES — ISLAND PENDANTS + PERIMETER DOWNLIGHTS: Render refined contemporary pendant lamps STRICTLY at the exact hanging pendant guide positions over the island, plus sleek recessed LED downlights strictly at the circular markers on the ceiling. Do NOT add extra lamps.`,
        isNightOrClosed
          ? `  * LIGHT EMISSION: Both island pendants and perimeter downlights emit warm 3000K architectural light with realistic reflections on the island countertop.`
          : `  * LIGHT EMISSION: Balanced natural daylight complemented by subtle warm accents from the island pendants.`
      );
    } else if (ceilingLighting === 'indirect_led') {
      lines.push(
        `  * CEILING FIXTURES — INDIRECT COVE / PERIMETER LED: Render a clean minimalist recessed perimeter cove glow (warm 3000K indirect architectural LED strip) washing softly along the ceiling edges shown in the 3D capture. No random hanging lamps or extra ceiling spotlights.`
      );
    } else {
      lines.push(
        `  * CEILING FIXTURES — CLEAN SMOOTH CEILING: Keep the matte ceiling completely clean, flat, and uninterrupted. Do NOT invent spotlights, recessed cans, tracks, or pendant lamps.`
      );
    }
  } else {
    lines.push(
      `- CEILING & UPPER FRAMING: Preserve the exact upper room framing and wall heights from the 3D input capture. Do NOT invent ceiling spotlights, pendant lamps, or ceiling fixtures.`
    );
  }

  if (underCabinetLed) {
    lines.push(
      `- UNDER-CABINET LINEAR LED: Render a subtle, physically accurate warm 3000K concealed linear LED strip ONLY underneath the existing upper wall cabinets (washing softly onto the backsplash and countertop below).`
    );
  } else {
    lines.push(
      `- NO UNDER-CABINET LEDS: Do NOT invent under-cabinet LED strips that were not requested.`
    );
  }

  return lines.join('\n');
}

function buildExteriorViewDirective(params: {
  hasModeledWindows: boolean;
  environment: string;
  horizonLevel: string;
  timeOfDay: 'morning' | 'golden' | 'studio' | 'night';
}): string {
  const { hasModeledWindows, environment, horizonLevel, timeOfDay } = params;
  const isBlindWalls =
    !hasModeledWindows ||
    !environment ||
    String(environment).toLowerCase().includes('muros ciegos') ||
    String(environment).toLowerCase().includes('sin ventanas');

  if (isBlindWalls) {
    return [
      `- SOLID WALLS PRESERVATION (0 MODELED WINDOWS):`,
      `  * Keep ALL room walls 100% solid, continuous, and closed exactly as shown in the 3D input capture.`,
      `  * ABSOLUTELY FORBIDDEN: Do NOT cut, carve, suggest, or invent any window, glass opening, skylight, or exterior doorway in any wall.`,
      `  * Rely exclusively on coherent interior architectural illumination (never fake direct exterior sunbeams coming through solid walls).`,
    ].join('\n');
  }

  const horizonDesc =
    horizonLevel === 'high_floor'
      ? 'elevated high-floor apartment perspective (distant skyline/horizon aligned with camera eye level, never ground-level grass or sidewalk outside)'
      : 'ground-floor / residential level perspective (realistic exterior ground plane, foliage, or coastal horizon naturally aligned with the camera horizon)';

  const exteriorTimeDesc =
    timeOfDay === 'night'
      ? 'NIGHTTIME exterior scene (dark evening/twilight sky, warm distant city/garden lights, realistic interior reflections on the window glass — NEVER a bright daytime blue sky)'
      : timeOfDay === 'golden'
      ? 'LATE AFTERNOON GOLDEN HOUR exterior scene (warm low-angle sunset sunlight, long exterior shadows, warm golden sky)'
      : timeOfDay === 'studio'
      ? 'SOFT OVERCAST / NEUTRAL DAYLIGHT exterior scene (even diffused daylight, soft natural exterior exposure)'
      : 'BRIGHT MORNING SUNLIGHT exterior scene (crisp morning sky, clean natural sunlight entering coherently through the window panes)';

  return [
    `- EXTERIOR VIEW STRICTLY THROUGH EXISTING MODELED WINDOWS ONLY:`,
    `  * Render a realistic "${environment}" exterior vista visible STRICTLY through the glass panes of the window openings that ALREADY EXIST in the 3D input capture.`,
    `  * Preserve every window frame, sill, jamb, mullion, width, height, and position 100% unchanged.`,
    `  * EXTERIOR PERSPECTIVE & ELEVATION: ${horizonDesc}.`,
    `  * EXTERIOR TIME-OF-DAY SYNCHRONIZATION: ${exteriorTimeDesc}.`,
    `  * Keep all non-window wall surfaces completely solid and untouched.`,
  ].join('\n');
}

function buildStagingDirective(params: {
  spaceType: 'kitchen' | 'closet';
  stagingLevel: number;
  hasPeople: boolean;
  hasIsland: boolean;
}): string {
  const { spaceType, stagingLevel, hasPeople, hasIsland } = params;

  const peopleRule = hasPeople
    ? spaceType === 'closet'
      ? '- HUMAN STAGING: 1 realistic person standing naturally in the open room floor space without blocking or modifying any closet cabinetry.'
      : '- HUMAN STAGING: 1 realistic person standing naturally in the open kitchen floor space without obstructing or modifying any cabinetry, appliance, or layout.'
    : '- NO PEOPLE: Keep the scene completely free of people, figures, or silhouettes.';

  let propsRule = '';
  if (stagingLevel <= 0) {
    propsRule = `- ZERO ADDED PROPS (PURE ARCHITECTURAL RENDER):
     * Do NOT add any decorative items, appliances, utensils, plants, dishes, towels, clothes, or books anywhere.
     * Keep every horizontal surface, shelf, niche, and floor 100% pure and identical to the 3D capture.`;
  } else if (spaceType === 'closet') {
    if (stagingLevel === 1) {
      propsRule = `- MINIMALIST CLOSET STAGING (LEVEL 1 — NON-DESTRUCTIVE):
     * Keep shelves and open compartments 85% clean. Add only 2 or 3 neatly folded neutral linen garments or minimalist storage boxes strictly inside ALREADY OPEN shelves/niches.
     * NEVER open closed doors/drawers and NEVER modify any panel, rod, or module.`;
    } else if (stagingLevel === 3) {
      propsRule = `- LIVED-IN BOUTIQUE CLOSET STAGING (LEVEL 3 — NON-DESTRUCTIVE):
     * Style ONLY existing open shelves and open hanging bays with curated neutral wardrobe items (tailored garments on matching wooden hangers, neatly folded knitwear, structured storage boxes, subtle accent decor).
     * Keep all closed doors/drawers 100% closed and preserve every panel, divider, and handle exactly as modeled.`;
    } else {
      propsRule = `- BALANCED EDITORIAL CLOSET STAGING (LEVEL 2 — NON-DESTRUCTIVE):
     * Place curated neutral folded garments and 1-2 minimal linen boxes strictly inside ALREADY OPEN shelves/niches without altering any closed doors, drawers, or cabinet structure.`;
    }
  } else {
    const surfaceTarget = hasIsland ? 'existing countertop surfaces and island top' : 'existing horizontal countertop surfaces';
    if (stagingLevel === 1) {
      propsRule = `- MINIMALIST KITCHEN STAGING (LEVEL 1 — NON-DESTRUCTIVE):
     * Keep countertops 90% bare. Place at most 1 or 2 understated editorial tabletop accents resting strictly on empty ${surfaceTarget} (never blocking sinks, cooktops, faucets, handles, or cabinet seams).
     * Every cabinet, drawer, door, countertop edge, backsplash, appliance, and modeled item stays 100% unchanged.`;
    } else if (stagingLevel === 3) {
      propsRule = `- LIVED-IN EDITORIAL KITCHEN STAGING (LEVEL 3 — NON-DESTRUCTIVE):
     * Place tasteful culinary lifestyle accents (espresso machine, artisan wooden cutting board, ceramic herb pot, folded linen towel, ceramic fruit bowl, salt/pepper mills) resting strictly on top of ${surfaceTarget}, never blocking sinks, cooktops, faucets, or handles.
     * Every cabinet, drawer, door, countertop thickness/overhang/waterfall, backsplash, and appliance stays 100% unchanged.`;
    } else {
      propsRule = `- BALANCED EDITORIAL KITCHEN STAGING (LEVEL 2 — NON-DESTRUCTIVE):
     * Place a few restrained tabletop accents (sleek espresso machine or kettle, small wooden cutting board, small ceramic herb pot, neatly folded linen towel) resting strictly on top of ${surfaceTarget}, never obstructing sinks, cooktops, faucets, or handles.
     * Every cabinet, drawer, door, countertop edge, backsplash, and appliance stays 100% unchanged.`;
    }
  }

  return `${peopleRule}\n   ${propsRule}`;
}

async function handleUpscaleAction(apiKey: string, ai: GoogleGenAI, body: any) {
  const { imageBase64, aspectRatio } = body;
  const { mimeType, data } = parseDataUrl(imageBase64);
  const normRatio = normalizeAspectRatio(aspectRatio);

  // 1. Intentar UPSCALE nativo de Nano Banana 3 vía REST (preserva task: "UPSCALE" sin recortes del SDK)
  try {
    const restPayload = {
      contents: [
        {
          role: 'user',
          parts: [
            { inlineData: { mimeType, data } },
            {
              text: 'Upscale this architectural interior photograph to crisp 4K Ultra HD clarity. Preserve 100% of the exact geometry, cabinetry seams, handles, materials, colors, lighting, and exterior view without altering, adding, or removing any element.',
            },
          ],
        },
      ],
      generationConfig: {
        responseModalities: ['IMAGE'],
        imageConfig: {
          task: 'UPSCALE',
          imageSize: '4K',
          aspectRatio: normRatio,
        },
      },
    };
    const json = await callNanoBananaRest(apiKey, PRIMARY_MODEL, restPayload);
    const imageUrl = extractImageFromRestJson(json);
    if (imageUrl) {
      return { imageUrl, modelUsed: `${PRIMARY_MODEL} (UPSCALE 4K)` };
    }
  } catch (upscaleErr: any) {
    console.warn('REST UPSCALE nativo no disponible, usando mejora 4K fidelidad estricta:', upscaleErr?.message);
  }

  // 2. Fallback seguro a generación 4K bloqueada con Nano Banana 3 / 2.1
  let modelUsed = PRIMARY_MODEL;
  let response;
  try {
    response = await ai.models.generateContent({
      model: PRIMARY_MODEL,
      contents: {
        parts: [
          { inlineData: { data, mimeType } },
          {
            text: 'Perform a pure 4K photorealistic super-resolution upscale of this exact architectural interior photograph. Keep every cabinet, door seam, handle, countertop, backsplash, wall, ceiling, lighting fixture, and window view 100% pixel-identical in layout, proportions, and color — only enhance micro-texture sharpness and crispness.',
          },
        ],
      },
      config: {
        responseModalities: ['TEXT', 'IMAGE'],
        temperature: 0.1,
        thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL, includeThoughts: false },
        imageConfig: { imageSize: '4K', aspectRatio: normRatio },
      },
    });
  } catch (err: any) {
    console.warn('Fallback 4K upscale a Nano Banana 2.1 por:', err?.message);
    modelUsed = FALLBACK_MODEL;
    response = await ai.models.generateContent({
      model: FALLBACK_MODEL,
      contents: {
        parts: [
          { inlineData: { data, mimeType } },
          {
            text: 'Perform a pure 4K photorealistic super-resolution upscale of this exact architectural interior photograph without changing any geometry, furniture, colors, or framing.',
          },
        ],
      },
      config: {
        responseModalities: ['TEXT', 'IMAGE'],
        temperature: 0.1,
        imageConfig: { imageSize: '4K', aspectRatio: normRatio },
      },
    });
  }

  const imageUrl = extractImageFromSdkResponse(response);
  if (!imageUrl) {
    throw new Error(response?.text || 'No se pudo generar la versión 4K.');
  }
  return { imageUrl, modelUsed: `${modelUsed} (4K)` };
}

async function handleEditWindowsAction(apiKey: string, ai: GoogleGenAI, body: any) {
  const { imageBase64, windowMaskBase64, environment, horizonLevel = 'ground_floor', lighting, aspectRatio } = body;
  const baseImg = parseDataUrl(imageBase64);
  const normRatio = normalizeAspectRatio(aspectRatio);
  const timeOfDay = getLightingTimeOfDay(lighting);

  const horizonDesc =
    horizonLevel === 'high_floor'
      ? 'high-floor elevated view with distant horizon aligned to camera eye level'
      : 'ground-floor residential level view with realistic ground plane and natural perspective';

  const timeDesc =
    timeOfDay === 'night'
      ? 'nighttime / twilight sky with realistic warm exterior lights and subtle glass reflections'
      : timeOfDay === 'golden'
      ? 'warm late-afternoon golden hour sunlight and sunset sky'
      : timeOfDay === 'studio'
      ? 'soft neutral overcast daylight'
      : 'crisp bright morning natural daylight';

  const editPrompt = `Replace ONLY the exterior landscape visible through the window glass panes inside the masked white regions with a photorealistic "${environment}" view (${horizonDesc}; ${timeDesc}). Preserve 100% of the interior kitchen, cabinets, walls, ceiling, window frames, mullions, faucets, and every unmasked pixel completely untouched.`;

  // 1. Intentar edición con máscara dura BASE_IMAGE + MASK en Nano Banana 3 vía REST
  if (windowMaskBase64) {
    const maskImg = parseDataUrl(windowMaskBase64);
    try {
      const restPayload = {
        contents: [
          {
            role: 'user',
            parts: [
              {
                inlineData: { mimeType: baseImg.mimeType, data: baseImg.data },
                imageMetadata: { referenceType: 'BASE_IMAGE' },
              },
              {
                inlineData: { mimeType: maskImg.mimeType, data: maskImg.data },
                imageMetadata: { referenceType: 'MASK' },
              },
              { text: editPrompt },
            ],
          },
        ],
        generationConfig: {
          responseModalities: ['TEXT', 'IMAGE'],
          temperature: 0.2,
          thinkingConfig: { thinkingLevel: 'HIGH', includeThoughts: false },
          imageConfig: {
            imageSize: '2K',
            aspectRatio: normRatio,
          },
        },
      };
      const json = await callNanoBananaRest(apiKey, PRIMARY_MODEL, restPayload);
      const imageUrl = extractImageFromRestJson(json);
      if (imageUrl) {
        return { imageUrl, modelUsed: `${PRIMARY_MODEL} (MASK)` };
      }
    } catch (maskErr: any) {
      console.warn('Edición con MASK nativa falló, usando edición guiada por imagen base + máscara:', maskErr?.message);
    }
  }

  // 2. Fallback seguro con SDK estándar (Nano Banana 3 -> 2.1)
  const parts: any[] = [{ inlineData: { data: baseImg.data, mimeType: baseImg.mimeType } }];
  if (windowMaskBase64) {
    const maskImg = parseDataUrl(windowMaskBase64);
    parts.push({ inlineData: { data: maskImg.data, mimeType: maskImg.mimeType } });
  }
  parts.push({
    text: windowMaskBase64
      ? `The first image is the approved interior photograph. The second image is a binary mask where WHITE marks the exact visible window glass panes and BLACK marks the locked interior. ${editPrompt}`
      : editPrompt,
  });

  let modelUsed = PRIMARY_MODEL;
  let response;
  try {
    response = await ai.models.generateContent({
      model: PRIMARY_MODEL,
      contents: { parts },
      config: {
        responseModalities: ['TEXT', 'IMAGE'],
        temperature: 0.15,
        thinkingConfig: { thinkingLevel: ThinkingLevel.HIGH, includeThoughts: false },
        imageConfig: { imageSize: '2K', aspectRatio: normRatio },
      },
    });
  } catch (err: any) {
    console.warn('Fallback edit_windows a Nano Banana 2.1 por:', err?.message);
    modelUsed = FALLBACK_MODEL;
    response = await ai.models.generateContent({
      model: FALLBACK_MODEL,
      contents: { parts },
      config: {
        responseModalities: ['TEXT', 'IMAGE'],
        temperature: 0.15,
        imageConfig: { imageSize: '2K', aspectRatio: normRatio },
      },
    });
  }

  const imageUrl = extractImageFromSdkResponse(response);
  if (!imageUrl) {
    throw new Error(response?.text || 'No se pudo actualizar la vista exterior.');
  }
  return { imageUrl, modelUsed };
}

export async function handleRenderRequest(body: any) {
  const {
    action = 'generate',
    imageBase64,
    propertyType,
    environment,
    horizonLevel = 'ground_floor',
    lighting,
    hasPeople = false,
    hasProps,
    stagingIntensity,
    stagingLevel,
    qualityMode = 'high',
    aspectRatio = '16:9',
    cameraMode = 'current_3d',
    includeCeiling = false,
    ceilingLighting = 'smooth_clean',
    ceilingHeightCm = 250,
    underCabinetLed = false,
    spaceType: explicitSpaceType,
    bimManifest,
  } = body || {};

  if (!imageBase64) {
    throw new Error('Image base64 data is required');
  }

  const apiKey = resolveApiKey();
  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  if (action === 'upscale') {
    return await handleUpscaleAction(apiKey, ai, body);
  }

  if (action === 'edit_windows') {
    return await handleEditWindowsAction(apiKey, ai, body);
  }

  const spaceType: 'kitchen' | 'closet' =
    explicitSpaceType === 'closet' || bimManifest?.projectType === 'closet' ? 'closet' : 'kitchen';
  const hasIsland = Boolean(bimManifest?.hasIsland);
  const hasCountertop = bimManifest?.countertop?.enabled !== false;
  const archElements = Array.isArray(bimManifest?.architecturalElements) ? bimManifest.architecturalElements : [];
  const hasModeledWindows = archElements.some((el: any) => el?.type === 'window');
  const timeOfDay = getLightingTimeOfDay(lighting);
  const resolvedStagingLevel =
    typeof stagingLevel === 'number'
      ? stagingLevel
      : hasProps
      ? Number(stagingIntensity) || 2
      : 0;

  // Especificación detallada pieza por pieza del proyecto BIM
  const inventorySection = bimManifest?.rawTextPromptSpec
    ? `
OFFICIAL PIECE-BY-PIECE BIM INVENTORY (GROUND TRUTH — MUST MATCH INPUT IMAGE 1:1):
${bimManifest.rawTextPromptSpec}
`.trim()
    : `
EXACT MATERIAL & FINISH SPECIFICATIONS (MATCH INPUT IMAGE 1:1):
- Cabinet Fronts: ${bimManifest?.cabinetFronts || 'Seguir exactamente los colores y texturas de la imagen de entrada'}${hasIsland && bimManifest?.islandFronts ? `\n- Island Fronts: ${bimManifest.islandFronts}` : ''}
- Fronts Finish & Tone: ${bimManifest?.woodToneDetails || 'Conservar exactamente el tono, color y veta de la imagen de entrada'}
- Modules Architecture & Layout: ${bimManifest?.moduleArchitecture || 'Disposición exacta según captura 3D'}
- Base Support & Zócalo: ${bimManifest?.socleDirective || bimManifest?.socle?.directive || 'Seguir exactamente la imagen de entrada'}
- Countertop: ${bimManifest?.countertop?.description || 'Seguir exactamente la cubierta de la imagen de entrada'}
- Hardware / Handles: ${bimManifest?.hardwareSummary || bimManifest?.hardware || 'Seguir exactamente los tiradores o sistema sin tirador de la imagen de entrada'}
- Flooring: ${bimManifest?.finishSummary?.floorDescription || bimManifest?.flooring || 'Seguir exactamente el piso de la imagen de entrada'}
- Walls Finish: ${bimManifest?.finishSummary?.wallColor || bimManifest?.wallFinish || 'Seguir exactamente el acabado de muros de la imagen de entrada'}
`.trim();

  const totalCount = bimManifest?.totalModulesCount
    ? `${bimManifest.totalModulesCount} exact modeled items`
    : 'the exact count visible in the input 3D capture';

  const strictDirectivesList =
    Array.isArray(bimManifest?.strictNegativeDirectives) && bimManifest.strictNegativeDirectives.length > 0
      ? bimManifest.strictNegativeDirectives.map((d: string) => `   - ${d}`).join('\n')
      : '';

  const environmentSection = buildExteriorViewDirective({
    hasModeledWindows,
    environment,
    horizonLevel,
    timeOfDay,
  });

  const ceilingLightingSection = buildCeilingAndLightingDirective({
    includeCeiling: Boolean(includeCeiling),
    ceilingLighting: String(ceilingLighting || 'smooth_clean'),
    ceilingHeightCm: Number(ceilingHeightCm) || 250,
    hasIsland,
    hasModeledWindows,
    timeOfDay,
    underCabinetLed: Boolean(underCabinetLed),
  });

  const stagingSection = buildStagingDirective({
    spaceType,
    stagingLevel: resolvedStagingLevel,
    hasPeople: Boolean(hasPeople),
    hasIsland,
  });

  const realFrontsTone =
    bimManifest?.finishSummary?.woodToneDetails ||
    bimManifest?.woodToneDetails ||
    'Preserve the exact colors, tones, and finishes visible on every cabinet front in the input 3D capture.';
  const realHardware =
    bimManifest?.hardwareSummary ||
    bimManifest?.hardware ||
    'Preserve the exact handle shape, placement, and finish (or handleless Gola/push fronts) visible in the input 3D capture.';
  const realFloor =
    bimManifest?.finishSummary?.floorDescription ||
    bimManifest?.flooring ||
    'Preserve the exact floor material, tile grid/planks, and color visible in the input 3D capture.';
  const realWalls =
    bimManifest?.finishSummary?.wallColor ||
    bimManifest?.wallFinish ||
    'Preserve the exact wall paint/finish color visible in the input 3D capture.';
  const realCountertop =
    bimManifest?.countertop?.description ||
    'Preserve the exact countertop material, thickness, overhang, backsplash, and edge profile visible in the input 3D capture.';
  const realBacksplashMode = bimManifest?.countertop?.backsplashMode || 'none';
  const realBacksplashHeightCm = Number(bimManifest?.countertop?.backsplashHeightCm ?? 0);
  const realBacksplashDirective = bimManifest?.countertop?.backsplashDirective || '';

  const backsplashLockRule = !hasCountertop
    ? ''
    : realBacksplashMode === 'standard_5cm' ||
      (realBacksplashHeightCm > 0 && realBacksplashHeightCm < 20 && realBacksplashMode !== 'full_height' && realBacksplashMode !== 'mixed')
    ? `   - BACKSPLASH HEIGHT LOCK (${realBacksplashHeightCm || 5} cm LOW UPSTAND ONLY — CRITICAL):
     * The stone backsplash is strictly a SHORT ${realBacksplashHeightCm || 5} cm horizontal curb strip along the rear edge of the countertop.
     * Above that ${realBacksplashHeightCm || 5} cm strip, the ENTIRE vertical wall band up to the underside of the wall cabinets MUST remain plain matte painted wall (${realWalls}).
     * FORBIDDEN: Do NOT extend the stone slab upward to the upper cabinets.`
    : realBacksplashMode === 'none' || realBacksplashHeightCm === 0
    ? `   - BACKSPLASH HEIGHT LOCK (0 cm — NO STONE BACKSPLASH):
     * There is NO stone upstand and NO full-height stone slab on the wall. The plain painted wall (${realWalls}) meets the horizontal countertop directly.`
    : realBacksplashMode === 'full_height'
    ? `   - BACKSPLASH HEIGHT LOCK (55 cm FULL-HEIGHT SLAB):
     * Keep the vertical stone backsplash panel covering the wall band between countertop and underside of upper cabinets, matching the exact horizontal bounds in the 3D capture.`
    : `   - BACKSPLASH HEIGHT LOCK (PER-RUN EXACT SPEC):
     * ${realBacksplashDirective}`;

  const realSocle =
    bimManifest?.socle?.directive ||
    bimManifest?.socleDirective ||
    'Preserve the exact base support (closed kickplate or legs) visible in the input 3D capture.';
  const realIslandBack = bimManifest?.islandBack?.enabled ? `\n   - Island Back/Sides: ${bimManifest.islandBack.description}` : '';

  const cameraLockRule =
    cameraMode === 'first_person_interior'
      ? '- HUMAN EYE-LEVEL ARCHITECTURAL PERSPECTIVE (1.58 m): Keep the exact eye-level 2-point architectural perspective from the input capture with crisp vertical lines (zero camera tilt, zero zoom, zero crop).'
      : '- Keep the exact camera angle, focal length, framing, crop, and vertical alignment of the input 3D image. Do not zoom, pan, tilt, or recompose.';

  const structuredPrompt = `
You are a precision architectural photorealistic relighting & PBR material rendering engine.
TASK: Convert the attached 3D CAD/BIM viewport capture into a photorealistic architectural interior photograph by ONLY upgrading global illumination, physically accurate materials, micro-bevels, contact ambient occlusion, and reflections — while keeping 100% PIXEL-LOCKED GEOMETRIC, DIMENSIONAL, AND STRUCTURAL FIDELITY to the input 3D capture and the piece-by-piece BIM inventory below.

PRIMARY RULE — INPUT IMAGE IS GEOMETRIC GROUND TRUTH:
- Treat the input 3D image as an immutable architectural CAD projection.
- Every silhouette, cabinet outline, width, height, depth, gap, door split, drawer seam, open shelf, appliance, sink, faucet, cooktop, countertop edge/thickness/overhang/waterfall, backsplash height, kickplate/legs, handle position, wall corner, door, window, pillar, and ceiling line must remain in its EXACT pixel coordinates and proportions.
- Never add, remove, resize, relocate, reshape, or restyle the geometry of ANY piece of furniture, countertop, appliance, architectural element, or ceiling structure.

${inventorySection}

PIECE-BY-PIECE VERIFICATION CHECKLIST (STRICT 1:1 COMPLIANCE):
1. EXACT MODULE COUNT & BOUNDARIES:
   - Render ONLY the ${totalCount} present in the input 3D image and listed in the BIM inventory.
   - Keep all empty wall regions and open floor areas completely empty and clean exactly as framed in the input image.
${strictDirectivesList ? `${strictDirectivesList}\n` : ''}
2. EXACT FRONTS, DOORS, DRAWERS & OPENINGS:
   - Closed solid doors in the 3D capture remain closed, solid, and opaque with the exact seam lines shown.
   - Drawer banks preserve the exact count and horizontal division heights visible in the 3D capture.
   - Open niches, shelves, wine racks, and built-in appliance cutouts appear ONLY where modeled in the 3D capture.

${spaceType === 'kitchen' ? `3. COUNTERTOPS, BACKSPLASH, SINKS, COOKTOPS & WATERFALLS:
   - ${realCountertop}${realIslandBack}
${backsplashLockRule ? `${backsplashLockRule}\n` : ''}   ${hasCountertop ? '- Preserve exact countertop edge thickness, overhang length, exact backsplash height above, and side terminations shown in the 3D capture.' : '- Keep the cabinets without any added stone countertop, matching the input 3D capture.'}
` : '3. INTERIOR COMPARTMENTS & STRUCTURE:\n   - Preserve every closet vertical divider, shelf height, hanging bar, and shoe rack exactly as modeled in the 3D capture.\n'}
4. FLOOR PLAN & OPEN SPACE PRESERVATION:
   - ${bimManifest?.islandDirectives?.description || (hasIsland ? 'Keep the modeled island in its exact footprint and position.' : 'Keep the central and foreground floor completely open and bare exactly as shown in the input 3D capture.')}

5. BASE SUPPORT / ZÓCALO:
   - ${realSocle}

6. MATERIALS, COLORS & HARDWARE (EXACT PROJECT MATCH — NO COLOR DRIFT):
   - Cabinet Fronts & Tones: ${realFrontsTone}
   - Hardware / Opening System: ${realHardware}
   - Floor: ${realFloor}
   - Walls: ${realWalls}
   ${bimManifest?.finishSummary?.spaceDecorationSummary ? `- Configured Room Finishes/Decor: ${bimManifest.finishSummary.spaceDecorationSummary}` : ''}
   - Match the exact hue, brightness, contrast, and material family of every surface in the input 3D capture (never swap light wood for dark wood, wood for solid color, or change handle finish).

7. ARCHITECTURAL ENVIRONMENT & WINDOWS:
${environmentSection}

8. CEILING & ARCHITECTURAL LIGHTING:
${ceilingLightingSection}

9. STAGING & HUMAN PRESENCE:
   ${stagingSection}

10. CAMERA & PERSPECTIVE LOCK:
   ${cameraLockRule}

11. PHOTOREALISTIC LIGHTING & PBR SHADING UPGRADE:
   - Replace flat WebGL shading with high-end architectural photography lighting: natural contact ambient occlusion in cabinet joints and floor edges, crisp 1mm micro-bevel specular highlights, physically accurate matte/satin/stone reflections matching each specified material, and realistic stainless steel/glass shading ONLY on modeled appliances/sinks/faucets.
   - Lighting mood: ${lighting || 'Luz Día Difusa (Arquitectónica)'}.
   - Property architectural character (subtle finish quality only, NEVER altering modeled walls or layout): ${propertyType || 'Casa Residencial'}.
`.trim();

  const { mimeType, data: cleanImageBase64 } = parseDataUrl(imageBase64);
  const normRatio = normalizeAspectRatio(aspectRatio);
  const targetImageSize = qualityMode === 'fast' ? '1K' : '2K';
  const targetThinkingLevel = qualityMode === 'fast' ? ThinkingLevel.MEDIUM : ThinkingLevel.HIGH;

  let response;
  let modelUsed = PRIMARY_MODEL;
  try {
    response = await ai.models.generateContent({
      model: PRIMARY_MODEL,
      contents: {
        parts: [
          {
            inlineData: {
              data: cleanImageBase64,
              mimeType,
            },
          },
          {
            text: structuredPrompt,
          },
        ],
      },
      config: {
        responseModalities: ['TEXT', 'IMAGE'],
        temperature: 0.2,
        thinkingConfig: {
          thinkingLevel: targetThinkingLevel,
          includeThoughts: false,
        },
        imageConfig: {
          aspectRatio: normRatio,
          imageSize: targetImageSize,
        },
      },
    });
  } catch (nanoError: any) {
    console.warn(`Fallback a ${FALLBACK_MODEL} por:`, nanoError?.message);
    modelUsed = FALLBACK_MODEL;
    response = await ai.models.generateContent({
      model: FALLBACK_MODEL,
      contents: {
        parts: [
          {
            inlineData: {
              data: cleanImageBase64,
              mimeType,
            },
          },
          {
            text: structuredPrompt,
          },
        ],
      },
      config: {
        responseModalities: ['TEXT', 'IMAGE'],
        temperature: 0.2,
        imageConfig: {
          aspectRatio: normRatio,
          imageSize: targetImageSize,
        },
      },
    });
  }

  const generatedImageUrl = extractImageFromSdkResponse(response);
  if (!generatedImageUrl) {
    const responseText = response?.text;
    throw new Error(responseText || 'No image content returned from NanoBanana model');
  }

  return {
    imageUrl: generatedImageUrl,
    modelUsed,
    resolution: targetImageSize,
    thinkingLevel: targetThinkingLevel,
  };
}

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const result = await handleRenderRequest(req.body);
    return res.status(200).json(result);
  } catch (error: any) {
    console.error('Error in NanoBanana API:', error);
    const errStr = String(error?.message || error || '');
    let userMsg = 'Error al generar el render fotográfico.';

    if (errStr.includes('429') || errStr.includes('Quota exceeded') || errStr.includes('RESOURCE_EXHAUSTED')) {
      userMsg =
        'Límite de cuota alcanzado (Error 429) en la API Key para el modelo NanoBanana 3. Activa una clave de API con facturación en la configuración de la plataforma para continuar generando renders sin restricciones.';
    } else if (error?.message) {
      userMsg = error.message;
    }

    return res.status(500).json({ error: userMsg });
  }
}
