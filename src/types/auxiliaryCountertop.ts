export type AuxiliaryCountertopShape = 'straight' | 'l_shape';

export type AuxiliaryAttachSide = 'left' | 'right' | 'back';

export type AuxiliaryWrapFace = 'back' | 'front';

export type AuxiliaryAlignMode = 'flush_back' | 'center' | 'flush_front';

export type AuxiliarySupportType = 'wood_panel' | 'metal_frame' | 'none';

export interface AuxiliaryCountertopItem {
  id: string;
  name: string;
  /** ID de la corrida detectada (ej. 'ISL-1', 'BASE-1'). Si es null/vacío, se asocia automáticamente a la primera isla o base disponible. */
  targetRunId: string | null;
  /** 'straight' = desde un costado entero; 'l_shape' = borde en una cara + mesa en cara adyacente */
  shape: AuxiliaryCountertopShape;
  /** Costado principal desde el cual nace la mesa ('left' | 'right' | 'back' en modo recto; 'left' | 'right' en modo L) */
  attachSide: AuxiliaryAttachSide;
  /** En modo 'l_shape', cara que envuelve el ala/borde ('back' por defecto en islas, o 'front') */
  wrapFace: AuxiliaryWrapFace;
  /** En modo 'straight' en costado left/right, alineación respecto al ancho del mueble */
  alignMode: AuxiliaryAlignMode;
  /** En modo 'straight': desplazamiento continuo (cm) desde el centro del costado o cara de anclaje (0 = centrada). */
  offsetAlongFaceCm?: number;
  /** Altura desde el piso (NPT) a la cara superior de la cubierta en cm (default 75 cm = mesa comedor) */
  heightCm: number;
  /** Largo de proyección desde la cara de encuentro hacia afuera en cm (máx 240 cm formato panel Ignis Terra) */
  lengthCm: number;
  /** Ancho de la cubierta/mesa principal en cm (máx 100 cm formato panel Ignis Terra) */
  widthCm: number;
  /** En modo 'l_shape': profundidad/vuelo del ala/borde adosado a la otra cara en cm (25 a 60 cm) */
  wingDepthCm: number;
  /** En modo 'l_shape': largo del ala/borde a lo largo de la corrida (0 = cubrir todo el largo de la corrida hasta máx 240 cm) */
  wingLengthCm: number;
  /** Tipo de apoyo en el extremo libre cuando la proyección supera 45 cm */
  supportType: AuxiliarySupportType;
  /** Retranqueo del apoyo desde el borde extremo libre en cm (ej. 0 cm cascada al ras o 15 cm retranqueado para piernas) */
  supportSetbackCm: number;
  /** ID de la textura/material en adminStore (categoría 'cubiertas_madera') */
  materialTextureId: string;
  /** Espesor en mm (32 mm para panel Ignis Terra Lenga) */
  thicknessMm: number;
  /** Mostrar ángulos metálicos de fijación inferiores en 3D */
  showBrackets: boolean;
}

export const IGNIS_TERRA_LENGA_SPECS = {
  textureId: 'tex-ignis-terra-lenga-32',
  providerId: 'prov-ignis-terra',
  providerName: 'Ignis Terra',
  code: 'PANELFJD3210002400',
  name: 'Panel Lenga Natural EGP Finger 32mm',
  species: 'Lenga',
  style: 'Natural EGP FINGER (Encolado de canto y de punta)',
  finish: 'Crudo · Lijado ambas caras grado 100, corte sierra escuadradora doble',
  thicknessMm: 32,
  panelWidthMm: 1000,
  panelLengthMm: 2400,
  panelAreaM2: 2.4,
  weightKg: 45,
  priceSheetClp: 280300,
  textureUrl: '/textures/ignis-terra-lenga-finger.jpg',
} as const;

export const AUX_MAX_PANEL_WIDTH_CM = 100;
export const AUX_MAX_PANEL_LENGTH_CM = 240;
export const AUX_MAX_CANTILEVER_WITHOUT_LEG_CM = 45;

export function createDefaultAuxiliaryCountertop(
  shape: AuxiliaryCountertopShape,
  targetRunId: string | null = null,
  existingCount = 0
): AuxiliaryCountertopItem {
  const indexLabel = existingCount + 1;
  return {
    id: `aux-ct-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name:
      shape === 'l_shape'
        ? `Cubierta Auxiliar en L #${indexLabel}`
        : `Cubierta Auxiliar Recta #${indexLabel}`,
    targetRunId,
    shape,
    attachSide: 'left',
    wrapFace: 'back',
    alignMode: 'center',
    offsetAlongFaceCm: 0,
    heightCm: 75,
    lengthCm: shape === 'l_shape' ? 130 : 140,
    widthCm: 90,
    wingDepthCm: 35,
    wingLengthCm: 0, // 0 = auto al largo de la corrida (máx 240 cm)
    supportType: 'wood_panel',
    supportSetbackCm: 15,
    materialTextureId: IGNIS_TERRA_LENGA_SPECS.textureId,
    thicknessMm: IGNIS_TERRA_LENGA_SPECS.thicknessMm,
    showBrackets: true,
  };
}
