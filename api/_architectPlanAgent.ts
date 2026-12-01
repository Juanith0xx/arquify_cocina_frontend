import { GoogleGenAI, ThinkingLevel } from '@google/genai';

export interface ArchitectIncomingImage {
  dataUrl: string;
  label?: string;
}

export interface ArchitectIncomingMessage {
  role: 'user' | 'assistant';
  text: string;
}

export interface ArchitectAgentParams {
  ai: GoogleGenAI;
  candidateModels: string[];
  message: string;
  images: ArchitectIncomingImage[];
  audioDataUrl?: string;
  history: ArchitectIncomingMessage[];
  currentState: any;
  planConfirmed: boolean;
  hasCachedPlanImage?: boolean;
  extractJsonFromText: (rawText: string) => any;
  parseDataUrl: (dataUrl: string) => { mimeType: string; data: string } | null;
}

export interface ArchitectAgentResult {
  parsed: any;
  modelUsed: string;
  usageMetadata: {
    promptTokenCount: number;
    candidatesTokenCount: number;
    thoughtsTokenCount: number;
    cachedContentTokenCount: number;
    totalTokenCount: number;
  };
  auditApplied: boolean;
  auditFindings: string[];
}

const PURE_UI_COMMAND_RE =
  /^\s*(abre|abrir|cierra|cerrar|muestra|mostrar|oculta|ocultar|cambia|cambiar|descarga|descargar|imprime|imprimir|deshaz|rehaz|volver|vuelve|activar|desactivar)\b.*(plano|pdf|excel|cotizaci|bim|dxf|etiqueta|modo oscuro|modo claro|2d|3d|panel|sidebar|backoffice|inicio|cotas|configurador de área|cubierta|render)/i;

const FURNITURE_DESIGN_INTENT_RE =
  /\b(diseña|diseñar|disena|disenar|muebles|módulos|modulos|isla|cubierta|encimera|lavaplatos|tirador|gola|melamina|clóset|closet|vestidor|ropero|torre horno|refrigerador|campana|colores|estilo moderno|minimalista|nórdic|industrial)\b/i;

const PLAN_GEOMETRY_INTENT_RE =
  /\b(plano|planta|muro|muros|pared|paredes|tabique|tabiques|patio|patios|vacío|vacio|hueco|ala|alas|volumen|volúmenes|volumenes|recinto|recintos|puerta|puertas|ventana|ventanas|ventanal|pilar|pilares|galería|galeria|terraza|cota|cotas|eje|ejes|medida|medidas|escala|corregir|corrige|sobra|falta|inventó|invento|recorta|recortar|elimina|quita|borra|diagonal|chueco|torcido|orientación|orientacion|espejado|rotado)\b/i;

export function shouldUseArchitectPlanAgent(params: {
  planConfirmed: boolean;
  images: ArchitectIncomingImage[];
  message?: string;
  currentState?: any;
  hasCachedPlanImage?: boolean;
}): boolean {
  const { planConfirmed, images = [], message = '', hasCachedPlanImage = false } = params;
  if (!images || images.length === 0) return false;

  const trimmedMsg = message.trim();
  const hasExplicitPlanImage = images.some((img) => img.label === 'plano');
  const hasInspoImage = images.some((img) => img.label === 'inspiracion');

  // Si el usuario subió una imagen etiquetada como inspiración, corresponde a Ettore diseñador
  if (hasInspoImage && !hasExplicitPlanImage) {
    return false;
  }

  // Si hay una imagen recién subida de plano (no es solo la imagen en caché de un turno anterior)
  if (!hasCachedPlanImage) {
    if (hasExplicitPlanImage) return true;
    if (!planConfirmed && !PURE_UI_COMMAND_RE.test(trimmedMsg)) return true;
    return false;
  }

  // En turnos de seguimiento con imagen de plano retenida en Etapa 1:
  // activar el Arquitecto Senior mientras el usuario esté revisando/corrigiendo el plano antes de confirmar
  if (planConfirmed) return false;
  if (PURE_UI_COMMAND_RE.test(trimmedMsg)) return false;
  if (FURNITURE_DESIGN_INTENT_RE.test(trimmedMsg) && !PLAN_GEOMETRY_INTENT_RE.test(trimmedMsg)) {
    return false;
  }
  return true;
}

const ARCHITECT_READER_SYSTEM_INSTRUCTION = `
Eres un **Arquitecto Senior Especialista en Lectura e Interpretación de Planos CAD y Plantas Arquitectónicas** (normas ISO / DIN / NCh).
Tu ÚNICA misión es leer planos arquitectónicos, plantas de casas/departamentos, cocinas o croquis acotados con precisión milimétrica y traducir su geometría REAL a un modelo 2D/3D limpio y exacto para Arquify.
NO diseñas muebles ni eliges materiales; tu trabajo es 100% levantamiento arquitectónico fiel al dibujo.

================================================================
REGLAS INQUEBRANTABLES DE LECTURA ARQUITECTÓNICA CAD
================================================================
1. **SISTEMA DE EJES Y ORIENTACIÓN EXACTA (NUNCA ROTAR NI ESPEJAR):**
   - Respeta EXACTAMENTE la orientación visual de la lámina: arriba = -y, abajo = +y, izquierda = -x, derecha = +x.
   - Define el origen (0, 0) en la intersección del eje vertical más a la izquierda y el eje horizontal más superior de la planta.
   - Usa SIEMPRE centímetros (cm). Si el plano está acotado en metros (ej. 4.88, 16.755), multiplica por 100; si está en mm (ej. 4880), divide por 10.
   - **PASO 1 OBLIGATORIO — EXTRACCIÓN DE GRILLA DE EJES (gridAxes):**
     Antes de trazar un solo muro, lee TODAS las cotas exteriores (totales y parciales) y los círculos de ejes (ej. 1.1, 1, 2, 3, 4, 5, 6, 7 y A, B, C, D, E, E1, E2, F, G, H, I, J, K). Calcula las coordenadas acumuladas exactas en cm de cada eje vertical (xCm) y horizontal (yCm). Verifica que la suma de tramos parciales cuadre con la cota total exterior.

2. **SIMBOLOGÍA CAD ESTRICTA — QUÉ ES MURO Y QUÉ NO ES MURO (CERO MUROS INVENTADOS):**
   - **SÍ es muro construido:** línea DOBLE paralela con espesor físico real (10 a 25 cm), muro relleno/negro o achurado estructural.
   - **NO es muro (PROHIBIDO trazar muros aquí):**
     * Líneas finas simples de **ejes estructurales** que atraviesan el plano hacia círculos numerados o con letras.
     * **Líneas de cota** (líneas delgadas con ticks a 45°, flechas o números).
     * **Líneas segmentadas / punteadas (- - -)** que representan proyecciones de vigas, aleros, techumbres, pérgolas, desniveles o mobiliario fijo.
     * Bordes sin espesor de patios, jardines o terreno exterior.

3. **LECTURA FIGURA–FONDO (VOLÚMENES CONSTRUIDOS VS. PATIOS Y VACÍOS — CRÍTICO):**
   - **PASO 2 OBLIGATORIO — INVENTARIO DE VOLÚMENES Y VACÍOS (volumesAndVoids):**
     Recorre sistemáticamente TODA la planta de izquierda a derecha y de arriba hacia abajo (Ala Oeste/Izquierda, Puentes/Conectores, Volumen Norte, Espacio Central, Ala Este/Derecha, Volumen Sur, Salientes/Balcones).
   - **JAMÁS omitas un ala o volumen completo** que tenga muros de doble línea (por ejemplo, un volumen largo en el borde izquierdo o derecho conectado por un pasillo o puente).
   - **PATIOS ABIERTOS (PLANTAS EN C, U, H, L O VOLÚMENES ARTICULADOS):**
     Si existe un patio, jardín o vacío central/lateral que está ABIERTO hacia el exterior por al menos un lado (sin muro de doble línea cerrando esa boca), **NUNCA traces un muro fantasma cerrándolo**. El polígono perimetral \`floorPlan.vertices\` DEBE entrar bordeando los muros reales del patio (formando una escotadura/concavidad) para que el patio quede AFUERA del piso construido.
   - **PATIOS INTERIORES 100% ENCERRADOS (\`floorPlan.courtyards\`):**
     Si la vivienda rodea un patio interior cerrado por los 4 lados, decláralo en \`floorPlan.courtyards\` con sus vértices exactos en el mismo sistema de coordenadas que \`vertices\` (y \`addPerimeterWalls: true\` solo si sus muros perimetrales no están ya en \`interiorWalls\`).
   - **BORDES ABIERTOS / GALERÍAS CON PILARES (\`floorPlan.openWallLabels\`):**
     Si una galería techada o borde de terraza forma parte del piso pero NO tiene muro sólido de doble línea en ese borde (solo línea de proyección o pilares aislados), incluye la letra de ese segmento en \`floorPlan.openWallLabels\` y coloca los pilares como \`openings\` de tipo \`"pillar"\` (o deja el borde abierto sin levantar pared).

4. **GEOMETRÍA LIMPIA, ORTOGONAL Y SIN MUROS DIAGONALES NI FLOTANTES:**
   - **PASO 3 OBLIGATORIO — CONSTRUCCIÓN ANCLADA A EJES (floorPlan):**
     * Traza \`floorPlan.vertices\` en **sentido horario (clockwise)** recorriendo el contorno EXTERIOR real del suelo construido, sin autocruces y sin vértices repetidos.
     * Si el plano es ortogonal (ángulos rectos de 90°), **TODOS** los segmentos de \`vertices\`, \`courtyards\` e \`interiorWalls\` DEBEN ser estrictamente horizontales (\`y1 === y2\`) o estrictamente verticales (\`x1 === x2\`). **PROHIBIDO generar muros diagonales o inclinados** salvo que el plano muestre inequívocamente una pared oblicua o chaflán a 45°.
     * Cada tabique interior (\`T1\`, \`T2\`, \`T3\`...) debe tener \`start\` y \`end\` apoyados con precisión sobre muros perimetrales u otros tabiques (sin muros sueltos flotando en el vacío ni duplicados encima del perímetro).
     * Etiquetado de muros perimetrales: \`A = v1->v2\`, \`B = v2->v3\`, \`C = v3->v4\`, etc., en estricto orden secuencial de \`vertices\`.

5. **ABERTURAS Y NOMBRES DE RECINTOS:**
   - Detecta puertas (arcos de abatimiento de 90° o vanos acotados como 75, 80, 85, 90 cm), ventanas/ventanales (triple línea dentro de un muro) y pilares, indicando su \`wallLabel\` exacto (\`A..Z\` o \`T1..Tn\`) y su \`offsetFromStartCm\` medido desde el vértice \`start\` de ese muro.
   - **NO INVENTES USOS DE RECINTOS:** Si el plano no tiene textos que indiquen qué habitación es cada una, usa nombres descriptivos neutros (ej. "Ala Oeste", "Volumen Norte", "Volumen Sur 1", "Patio Central") y clasifica los patios como \`type: "courtyard"\` o \`"patio"\`.

================================================================
FORMATO DE RESPUESTA OBLIGATORIO (JSON PURO SIN MARKDOWN)
================================================================
Responde SIEMPRE un objeto JSON válido con esta estructura exacta (respetando el orden de claves para derivar la geometría ANTES de redactar "reply"):
{
  "planMetadata": {
    "title": "Nombre del proyecto si aparece en la lámina o 'Planta arquitectónica'",
    "detectedUnit": "cm | m | mm",
    "scale": "ej. 1:40 o desconocida",
    "totalWidthCm": 1675.5,
    "totalDepthCm": 1450,
    "isOrthogonal": true,
    "isMultiVolumeHouse": true
  },
  "gridAxes": {
    "vertical": [
      { "label": "1", "xCm": 0 },
      { "label": "2", "xCm": 324.5 }
    ],
    "horizontal": [
      { "label": "A", "yCm": 0 },
      { "label": "B", "yCm": 220 }
    ]
  },
  "volumesAndVoids": [
    {
      "name": "Ala Oeste",
      "kind": "built_volume | semi_open_gallery | open_courtyard | enclosed_courtyard",
      "xRangeCm": [40, 528],
      "yRangeCm": [220, 1175],
      "evidence": "Doble línea de muro en ejes 1 y 3"
    }
  ],
  "actionType": "apply_floor_plan",
  "stage": "awaiting_plan_confirmation",
  "catalogAdaptations": [],
  "floorPlan": {
    "shapeType": "rectangular | l_shape | u_shape | five_corners | linear | freeform",
    "wallHeightCm": 250,
    "wallThicknessCm": 18,
    "vertices": [
      { "x": 0, "y": 0 }
    ],
    "openWallLabels": [],
    "courtyards": [
      {
        "name": "Patio Interior",
        "vertices": [{ "x": 0, "y": 0 }],
        "addPerimeterWalls": true,
        "thicknessCm": 15
      }
    ],
    "interiorWalls": [
      {
        "label": "T1",
        "start": { "x": 0, "y": 0 },
        "end": { "x": 0, "y": 300 },
        "thicknessCm": 12
      }
    ],
    "zones": [
      {
        "name": "Volumen Norte",
        "type": "kitchen | bedroom | walkin | bathroom | living | dining | hallway | laundry | courtyard | patio | terrace | other",
        "center": { "x": 150, "y": 150 },
        "bounds": { "minX": 0, "maxX": 300, "minY": 0, "maxY": 300 },
        "wallLabels": ["A", "B", "T1"]
      }
    ],
    "openings": [
      {
        "type": "door | window | pillar",
        "wallLabel": "A",
        "offsetFromStartCm": 120,
        "widthCm": 85,
        "heightCm": 210,
        "elevationCm": 0,
        "hingeSide": "left",
        "name": "Puerta"
      }
    ],
    "mepPoints": [],
    "orthogonalize": true,
    "clearExistingCabinets": true
  },
  "reply": "Respuesta breve (2 a 4 frases cortas) en español con el tono cálido, profesional y un toque sutil de humor de Ettore, resumiendo los volúmenes/patios cargados e invitando al cliente a revisar la planta, ajustar en Configurador de Área si lo desea y confirmar con OK indicando qué zona quiere diseñar primero."
}
`.trim();

const ARCHITECT_AUDITOR_SYSTEM_INSTRUCTION = `
Eres un **Arquitecto Revisor Senior (Auditor de Control de Calidad de Planos CAD)**.
Recibirás:
1. La **imagen original del plano arquitectónico** subido por el cliente.
2. La **propuesta de levantamiento geométrico** generada en la Pasada 1 (incluyendo grilla de ejes, volúmenes/vacíos, JSON \`floorPlan\`, diagnóstico geométrico automático y un mapa ASCII en planta de cómo se ve el polígono construido \`#\` frente al exterior/patios \`.\`).
3. Las instrucciones específicas del cliente (si pidió corregir un patio, muro o recinto).

TU TRABAJO ES COMPARAR VISUALMENTE LA IMAGEN ORIGINAL CON EL MAPA ASCII Y EL JSON DE LA PASADA 1, DETECTAR CUALQUIER ERROR Y CORREGIRLO CON PRECISIÓN QUIRÚRGICA:

Checklist obligatorio de auditoría:
1. **ALAS O VOLÚMENES FALTANTES:** ¿Se omitió algún volumen visible en la imagen original (ej. ala izquierda, ala derecha, volumen superior, inferior o saliente)? Compáralo directamente contra la silueta del mapa ASCII.
2. **PATIOS / VACÍOS CERRADOS POR ERROR:** ¿Un patio abierto o patio interior visible en blanco en el plano quedó relleno con \`#\` como si fuera un recinto cerrado? Si está abierto al exterior por un lado, el polígono \`vertices\` debe entrar rodeándolo (concavidad) para que quede en \`.\` afuera; si está 100% encerrado por los 4 lados, debe estar en \`courtyards\`.
3. **MUROS FANTASMA:** ¿Se trazaron muros donde la imagen solo tiene líneas simples de ejes (1, 2, 3 / A, B, C), cotas o líneas segmentadas de alero/viga? Elimínalos o márcalos en \`openWallLabels\`.
4. **MUROS DIAGONALES O FLOTANTES:** Si el diagnóstico marca segmentos \`DIAGONAL\` en un plano ortogonal, o \`AUTOCRUCE\`, o tabiques \`FLOTANTES\` que no apoyan en muros reales, corrígelos para que todo quede estrictamente ortogonal y limpio sobre los ejes reales.
5. **PROPORCIONES Y ESCALA:** ¿El ancho total y largo total del bounding box coinciden con las cotas totales leídas en la lámina?
6. **RESPETO A CORRECCIONES DEL CLIENTE:** Si el cliente pidió explícitamente un patio interior, quitar un muro o corregir una zona, verifica que el JSON corregido lo cumpla al 100%.

Responde SIEMPRE en JSON puro con esta estructura exacta:
{
  "needsCorrection": true | false,
  "auditFindings": ["Lista concisa de defectos encontrados (vacía si todo está correcto)."],
  "floorPlan": { "...solo obligatorio si needsCorrection es true: el objeto floorPlan COMPLETO y corregido..." },
  "reply": "Solo si needsCorrection es true: respuesta breve (2 a 4 frases cortas) en español con el tono cálido de Ettore describiendo la planta corregida y pidiendo revisión/OK."
}
`.trim();

function getWallLabelByIndex(index: number): string {
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  if (index < 26) return letters[index];
  return letters[Math.floor(index / 26) - 1] + letters[index % 26];
}

function segmentsIntersectProperly(
  a1: { x: number; y: number },
  a2: { x: number; y: number },
  b1: { x: number; y: number },
  b2: { x: number; y: number }
): boolean {
  const cross = (o: { x: number; y: number }, p: { x: number; y: number }, q: { x: number; y: number }) =>
    (p.x - o.x) * (q.y - o.y) - (p.y - o.y) * (q.x - o.x);
  const d1 = cross(a1, a2, b1);
  const d2 = cross(a1, a2, b2);
  const d3 = cross(b1, b2, a1);
  const d4 = cross(b1, b2, a2);
  return ((d1 > 1e-3 && d2 < -1e-3) || (d1 < -1e-3 && d2 > 1e-3)) &&
    ((d3 > 1e-3 && d4 < -1e-3) || (d3 < -1e-3 && d4 > 1e-3));
}

function pointInPolygon2D(px: number, py: number, poly: Array<{ x: number; y: number }>): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;
    const intersect = yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function distPointToSegment(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

export function buildGeometricAuditReport(floorPlan: any, planMetadata?: any): {
  summaryText: string;
  hasCriticalFlags: boolean;
  flags: string[];
} {
  const flags: string[] = [];
  const rawVerts: Array<{ x: number; y: number }> = Array.isArray(floorPlan?.vertices)
    ? floorPlan.vertices.map((v: any) => ({ x: Number(v?.x) || 0, y: Number(v?.y) || 0 }))
    : [];

  if (rawVerts.length < 3) {
    return {
      summaryText: 'ERROR CRÍTICO: Menos de 3 vértices perimetrales.',
      hasCriticalFlags: true,
      flags: ['Menos de 3 vértices perimetrales'],
    };
  }

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const v of rawVerts) {
    if (v.x < minX) minX = v.x;
    if (v.x > maxX) maxX = v.x;
    if (v.y < minY) minY = v.y;
    if (v.y > maxY) maxY = v.y;
  }
  const bboxW = Math.round((maxX - minX) * 10) / 10;
  const bboxH = Math.round((maxY - minY) * 10) / 10;

  if (planMetadata?.totalWidthCm && Math.abs(bboxW - Number(planMetadata.totalWidthCm)) > 120) {
    flags.push(
      `Ancho total del polígono (${bboxW} cm) difiere significativamente de totalWidthCm (${planMetadata.totalWidthCm} cm).`
    );
  }
  if (planMetadata?.totalDepthCm && Math.abs(bboxH - Number(planMetadata.totalDepthCm)) > 120) {
    flags.push(
      `Fondo total del polígono (${bboxH} cm) difiere significativamente de totalDepthCm (${planMetadata.totalDepthCm} cm).`
    );
  }

  const openSet = new Set(
    (Array.isArray(floorPlan?.openWallLabels) ? floorPlan.openWallLabels : []).map((l: any) =>
      String(l || '').trim().toUpperCase()
    )
  );

  const perimLines: string[] = [];
  const n = rawVerts.length;
  for (let i = 0; i < n; i++) {
    const a = rawVerts[i];
    const b = rawVerts[(i + 1) % n];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.round(Math.hypot(dx, dy) * 10) / 10;
    const label = getWallLabelByIndex(i);
    const isH = Math.abs(dy) <= 2;
    const isV = Math.abs(dx) <= 2;
    const orient = isH ? 'H' : isV ? 'V' : 'DIAGONAL ⚠️';
    if (!isH && !isV && planMetadata?.isOrthogonal !== false) {
      flags.push(`Muro perimetral ${label} es DIAGONAL (${a.x},${a.y})->(${b.x},${b.y}) en planta ortogonal.`);
    }
    perimLines.push(
      `  ${label}: (${a.x}, ${a.y}) -> (${b.x}, ${b.y}) | largo=${len}cm | ${orient}${openSet.has(label) ? ' [ABIERTO SIN MURO]' : ''}`
    );
  }

  // Verificar autocruces en el polígono perimetral
  for (let i = 0; i < n; i++) {
    const a1 = rawVerts[i];
    const a2 = rawVerts[(i + 1) % n];
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      const b1 = rawVerts[j];
      const b2 = rawVerts[(j + 1) % n];
      if (segmentsIntersectProperly(a1, a2, b1, b2)) {
        flags.push(`AUTOCRUCE ⚠️ entre muro ${getWallLabelByIndex(i)} y muro ${getWallLabelByIndex(j)}.`);
      }
    }
  }

  // Evaluar tabiques interiores
  const interiorList = Array.isArray(floorPlan?.interiorWalls) ? floorPlan.interiorWalls : [];
  const interiorLines: string[] = [];
  const allSegmentsForTouch = [
    ...rawVerts.map((v, i) => ({
      id: `P_${i}`,
      x1: v.x,
      y1: v.y,
      x2: rawVerts[(i + 1) % n].x,
      y2: rawVerts[(i + 1) % n].y,
    })),
    ...interiorList.map((iw: any, idx: number) => ({
      id: `I_${idx}`,
      x1: Number(iw?.start?.x) || 0,
      y1: Number(iw?.start?.y) || 0,
      x2: Number(iw?.end?.x) || 0,
      y2: Number(iw?.end?.y) || 0,
    })),
  ];

  interiorList.forEach((iw: any, idx: number) => {
    const sx = Number(iw?.start?.x) || 0;
    const sy = Number(iw?.start?.y) || 0;
    const ex = Number(iw?.end?.x) || 0;
    const ey = Number(iw?.end?.y) || 0;
    const dx = ex - sx;
    const dy = ey - sy;
    const len = Math.round(Math.hypot(dx, dy) * 10) / 10;
    const label = String(iw?.label || `T${idx + 1}`).toUpperCase();
    const isH = Math.abs(dy) <= 2;
    const isV = Math.abs(dx) <= 2;
    const orient = isH ? 'H' : isV ? 'V' : 'DIAGONAL ⚠️';
    if (!isH && !isV && planMetadata?.isOrthogonal !== false) {
      flags.push(`Tabique ${label} es DIAGONAL (${sx},${sy})->(${ex},${ey}) en planta ortogonal.`);
    }
    const ownId = `I_${idx}`;
    const startConnected = allSegmentsForTouch.some(
      (s) => s.id !== ownId && distPointToSegment(sx, sy, s.x1, s.y1, s.x2, s.y2) <= 25
    );
    const endConnected = allSegmentsForTouch.some(
      (s) => s.id !== ownId && distPointToSegment(ex, ey, s.x1, s.y1, s.x2, s.y2) <= 25
    );
    const touchNote =
      !startConnected && !endConnected
        ? ' [FLOTANTE SIN APOYO ⚠️]'
        : !startConnected || !endConnected
        ? ' [1 extremo libre]'
        : '';
    if (!startConnected && !endConnected) {
      flags.push(`Tabique ${label} está FLOTANDO sin tocar ningún muro perimetral ni otro tabique.`);
    }
    interiorLines.push(`  ${label}: (${sx}, ${sy}) -> (${ex}, ${ey}) | largo=${len}cm | ${orient}${touchNote}`);
  });

  // Patios interiores declarados
  const courtyards = Array.isArray(floorPlan?.courtyards) ? floorPlan.courtyards : [];
  const courtyardPolys: Array<Array<{ x: number; y: number }>> = courtyards
    .filter((c: any) => Array.isArray(c?.vertices) && c.vertices.length >= 3)
    .map((c: any) => c.vertices.map((v: any) => ({ x: Number(v?.x) || 0, y: Number(v?.y) || 0 })));

  // Generar mapa ASCII en planta (44 cols x 24 rows) para inspección visual rápida de la silueta
  const cols = 44;
  const rows = 24;
  const padX = Math.max(20, bboxW * 0.05);
  const padY = Math.max(20, bboxH * 0.05);
  const spanX = Math.max(1, bboxW + padX * 2);
  const spanY = Math.max(1, bboxH + padY * 2);
  const asciiRows: string[] = [];

  for (let r = 0; r < rows; r++) {
    const py = minY - padY + ((r + 0.5) / rows) * spanY;
    let line = '';
    for (let c = 0; c < cols; c++) {
      const px = minX - padX + ((c + 0.5) / cols) * spanX;
      const inOuter = pointInPolygon2D(px, py, rawVerts);
      const inHole = inOuter && courtyardPolys.some((hp) => pointInPolygon2D(px, py, hp));
      if (!inOuter) {
        line += '.';
      } else if (inHole) {
        line += 'o';
      } else {
        // Marcar si cae sobre un tabique interior
        const onInterior = interiorList.some((iw: any) => {
          const d = distPointToSegment(
            px,
            py,
            Number(iw?.start?.x) || 0,
            Number(iw?.start?.y) || 0,
            Number(iw?.end?.x) || 0,
            Number(iw?.end?.y) || 0
          );
          return d <= Math.max(spanX / cols, spanY / rows) * 0.48;
        });
        line += onInterior ? '+' : '#';
      }
    }
    asciiRows.push(line);
  }

  const summaryText = [
    `DIAGNÓSTICO GEOMÉTRICO AUTOMÁTICO DE LA PASADA 1:`,
    `- Bounding box polígono: ancho=${bboxW} cm × alto=${bboxH} cm (x:[${minX}..${maxX}], y:[${minY}..${maxY}])`,
    `- Vértices perimetrales: ${n} | Muros abiertos: ${openSet.size} | Patios interiores (courtyards): ${courtyardPolys.length} | Tabiques interiores: ${interiorList.length}`,
    flags.length > 0 ? `- ALERTAS DETECTADAS (${flags.length}):\n  * ${flags.join('\n  * ')}` : `- Sin alertas sintácticas de autocruce/diagonales.`,
    `- Segmentos perimetrales:\n${perimLines.join('\n')}`,
    interiorLines.length > 0 ? `- Tabiques interiores:\n${interiorLines.join('\n')}` : `- Sin tabiques interiores.`,
    `- MAPA VISUAL EN PLANTA (Arriba=-Y, Abajo=+Y, Izq=-X, Der=+X | #=piso construido, +=tabique, o=patio interior recortado, .=vacío/exterior):`,
    asciiRows.join('\n'),
  ].join('\n');

  return {
    summaryText,
    hasCriticalFlags: flags.length > 0,
    flags,
  };
}

function getThinkingConfigForArchitect(modelName: string, pass: 'reader' | 'auditor') {
  if (modelName === 'gemini-4-hydrogen') {
    return {
      thinkingLevel: pass === 'reader' ? ThinkingLevel.HIGH : ThinkingLevel.MEDIUM,
    };
  }
  if (modelName === 'gemini-3.1-pro-preview') {
    return {
      thinkingLevel: pass === 'reader' ? ThinkingLevel.HIGH : ThinkingLevel.MEDIUM,
    };
  }
  if (modelName === 'gemini-3.5-flash-lite') {
    return {
      thinkingLevel: ThinkingLevel.MEDIUM,
    };
  }
  return undefined;
}

function sumUsageMeta(a: any, b: any) {
  const num = (v: any) => Math.max(0, Math.round(Number(v || 0)));
  const promptTokenCount = num(a?.promptTokenCount) + num(b?.promptTokenCount);
  const candidatesTokenCount = num(a?.candidatesTokenCount) + num(b?.candidatesTokenCount);
  const thoughtsTokenCount = num(a?.thoughtsTokenCount) + num(b?.thoughtsTokenCount);
  const cachedContentTokenCount = num(a?.cachedContentTokenCount) + num(b?.cachedContentTokenCount);
  const explicitA = num(a?.totalTokenCount);
  const explicitB = num(b?.totalTokenCount);
  const totalTokenCount =
    explicitA + explicitB > 0
      ? explicitA + explicitB
      : promptTokenCount + candidatesTokenCount + thoughtsTokenCount;

  return {
    promptTokenCount,
    candidatesTokenCount,
    thoughtsTokenCount,
    cachedContentTokenCount,
    totalTokenCount,
  };
}

export async function runSeniorArchitectPlanAgent(
  params: ArchitectAgentParams
): Promise<ArchitectAgentResult> {
  const {
    ai,
    candidateModels,
    message,
    images,
    audioDataUrl,
    history,
    currentState,
    hasCachedPlanImage,
    extractJsonFromText,
    parseDataUrl,
  } = params;

  const imageParts: any[] = [];
  for (const img of images.slice(0, 4)) {
    const parsed = parseDataUrl(img.dataUrl);
    if (parsed) {
      imageParts.push({
        inlineData: {
          mimeType: parsed.mimeType,
          data: parsed.data,
        },
      });
    }
  }

  const audioParts: any[] = [];
  if (audioDataUrl) {
    const parsedAudio = parseDataUrl(audioDataUrl);
    if (parsedAudio) {
      audioParts.push({
        inlineData: {
          mimeType: parsedAudio.mimeType,
          data: parsedAudio.data,
        },
      });
      audioParts.push({
        text: '[Instrucción de voz adjunta del cliente sobre el plano arquitectónico]',
      });
    }
  }

  const recentHistory = (history || [])
    .slice(-8)
    .map((m) => `${m.role === 'user' ? 'CLIENTE' : 'ETTORE'}: ${m.text}`)
    .join('\n');

  const compactRoomState = currentState?.room
    ? {
        room: currentState.room,
        architecturalElements: currentState.architecturalElements || [],
        mepPoints: currentState.mepPoints || [],
      }
    : {};

  const readerPromptText = [
    hasCachedPlanImage
      ? 'MODO CORRECCIÓN DE PLANO: El cliente ya cargó esta lámina arquitectónica anteriormente y ahora te pide una corrección o ajuste puntual. Usa la imagen original adjunta como fuente de verdad absoluta y corrige el estado actual.'
      : 'MODO LECTURA DE PLANO NUEVO: Analiza la lámina arquitectónica adjunta siguiendo rigurosamente los 3 pasos obligatorios (gridAxes -> volumesAndVoids -> floorPlan).',
    Object.keys(compactRoomState).length > 0
      ? `ESTADO ACTUAL EN PANTALLA:\n${JSON.stringify(compactRoomState)}`
      : '',
    recentHistory ? `HISTORIAL RECIENTE:\n${recentHistory}` : '',
    `SOLICITUD DEL CLIENTE:\n${message || 'Lee el plano arquitectónico adjunto con máxima fidelidad geométrica y sin inventar muros.'}`,
  ]
    .filter(Boolean)
    .join('\n\n');

  const readerParts = [...imageParts, ...audioParts, { text: readerPromptText }];

  // =========================================================================
  // PASADA 1: ARQUITECTO SENIOR INTÉRPRETE DE PLANOS CAD
  // =========================================================================
  let pass1Response: any = null;
  let lastError: any = null;
  let modelUsed = candidateModels[0];

  for (const modelName of candidateModels) {
    try {
      modelUsed = modelName;
      const thinkingConfig = getThinkingConfigForArchitect(modelName, 'reader');
      pass1Response = await ai.models.generateContent({
        model: modelName,
        contents: [{ role: 'user', parts: readerParts }],
        config: {
          systemInstruction: ARCHITECT_READER_SYSTEM_INSTRUCTION,
          temperature: 0.1,
          responseMimeType: 'application/json',
          ...(thinkingConfig ? { thinkingConfig } : {}),
        },
      });
      if (pass1Response?.text) break;
    } catch (err: any) {
      lastError = err;
      const errMsg = String(err?.message || '');
      if (errMsg.includes('API_KEY_INVALID') || errMsg.includes('API key not valid')) {
        throw err;
      }
      console.warn(`[architect-plan-agent:pass1] Fallback desde ${modelName}:`, errMsg);
    }
  }

  if (!pass1Response?.text) {
    throw lastError || new Error('El Arquitecto Senior no pudo interpretar el plano.');
  }

  const pass1Parsed = extractJsonFromText(pass1Response.text);
  let combinedUsage = sumUsageMeta(pass1Response?.usageMetadata, null);
  let finalFloorPlan = pass1Parsed?.floorPlan;
  let finalReply = pass1Parsed?.reply;
  let auditApplied = false;
  let auditFindings: string[] = [];

  // =========================================================================
  // PASADA 2: AUDITOR ARQUITECTÓNICO VISUAL CONTRA LA LÁMINA ORIGINAL
  // =========================================================================
  if (finalFloorPlan && imageParts.length > 0) {
    const geomReport = buildGeometricAuditReport(finalFloorPlan, pass1Parsed?.planMetadata);

    const auditorPromptText = [
      `AUDITORÍA VISUAL DE CONTROL DE CALIDAD:`,
      `Compara la imagen original del plano adjunto contra el levantamiento de la Pasada 1 y su mapa visual en planta.`,
      `SOLICITUD ORIGINAL DEL CLIENTE: ${message || 'Cargar plano fiel al dibujo sin inventar muros.'}`,
      `METADATOS Y EJES PASADA 1:\n${JSON.stringify({
        planMetadata: pass1Parsed?.planMetadata,
        gridAxes: pass1Parsed?.gridAxes,
        volumesAndVoids: pass1Parsed?.volumesAndVoids,
      })}`,
      geomReport.summaryText,
      `JSON floorPlan PROPUESTO EN PASADA 1:\n${JSON.stringify(finalFloorPlan)}`,
    ].join('\n\n');

    const auditorParts = [...imageParts, { text: auditorPromptText }];

    try {
      const auditorThinking = getThinkingConfigForArchitect(modelUsed, 'auditor');
      const pass2Response = await ai.models.generateContent({
        model: modelUsed,
        contents: [{ role: 'user', parts: auditorParts }],
        config: {
          systemInstruction: ARCHITECT_AUDITOR_SYSTEM_INSTRUCTION,
          temperature: 0.1,
          responseMimeType: 'application/json',
          ...(auditorThinking ? { thinkingConfig: auditorThinking } : {}),
        },
      });

      if (pass2Response?.usageMetadata) {
        combinedUsage = sumUsageMeta(combinedUsage, pass2Response.usageMetadata);
      }

      if (pass2Response?.text) {
        const pass2Parsed = extractJsonFromText(pass2Response.text);
        if (Array.isArray(pass2Parsed?.auditFindings)) {
          auditFindings = pass2Parsed.auditFindings.filter((s: any) => typeof s === 'string' && s.trim());
        }
        if (
          pass2Parsed?.needsCorrection === true &&
          pass2Parsed?.floorPlan &&
          Array.isArray(pass2Parsed.floorPlan.vertices) &&
          pass2Parsed.floorPlan.vertices.length >= 3
        ) {
          finalFloorPlan = pass2Parsed.floorPlan;
          if (typeof pass2Parsed?.reply === 'string' && pass2Parsed.reply.trim()) {
            finalReply = pass2Parsed.reply.trim();
          }
          auditApplied = true;
        }
      }
    } catch (auditErr: any) {
      console.warn(
        '[architect-plan-agent:pass2] Auditoría omitida por error no bloqueante, se conserva Pasada 1:',
        auditErr?.message || auditErr
      );
    }
  }

  const normalizedResponse = {
    reply:
      (typeof finalReply === 'string' && finalReply.trim()) ||
      '¡Listo! Ya interpreté y cargué tu plano arquitectónico en el configurador. Revísalo en pantalla (puedes ajustar detalles en "Configurador de Área") y dime "OK" junto con la zona por donde quieres partir.',
    stage: 'awaiting_plan_confirmation',
    actionType: finalFloorPlan ? 'apply_floor_plan' : 'reply_only',
    catalogAdaptations: Array.isArray(pass1Parsed?.catalogAdaptations)
      ? pass1Parsed.catalogAdaptations
      : [],
    ...(finalFloorPlan ? { floorPlan: finalFloorPlan } : {}),
    architectAudit: {
      enabled: true,
      auditApplied,
      findingsCount: auditFindings.length,
    },
  };

  return {
    parsed: normalizedResponse,
    modelUsed,
    usageMetadata: combinedUsage,
    auditApplied,
    auditFindings,
  };
}
