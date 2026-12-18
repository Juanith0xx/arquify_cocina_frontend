export type PurchaseServiceMode = 'cut_and_edge' | 'fabricated' | 'fabricated_and_installed';
export type PropertyType = 'house' | 'building';
export type BuildingAccessType = 'elevator' | 'stairs';

export interface QuoteServiceConfig {
  serviceMode: PurchaseServiceMode;
  propertyType: PropertyType;
  buildingAccess: BuildingAccessType;
  buildingFloor: number;
  region: string;
  city: string;
  commune: string;
  includeSiteMeasurement: boolean;
}

export const DEFAULT_QUOTE_SERVICE_CONFIG: QuoteServiceConfig = {
  serviceMode: 'fabricated_and_installed',
  propertyType: 'house',
  buildingAccess: 'elevator',
  buildingFloor: 2,
  region: 'Región Metropolitana de Santiago',
  city: 'Santiago',
  commune: 'Las Condes',
  includeSiteMeasurement: true,
};

export const PURCHASE_SERVICE_MODE_META: Record<
  PurchaseServiceMode,
  {
    label: string;
    shortLabel: string;
    description: string;
    includesAssembly: boolean;
    includesInstallation: boolean;
  }
> = {
  cut_and_edge: {
    label: 'Materiales cortados y enchapados',
    shortLabel: 'Cortado',
    description: 'Melaminas dimensionadas, enchapadas y mecanizadas + herrajes listos para armar (Kit RTA).',
    includesAssembly: false,
    includesInstallation: false,
  },
  fabricated: {
    label: 'Muebles fabricados y armados',
    shortLabel: 'Fabricado',
    description: 'Corte, enchapado, herrajes y armado/escuadrado completo en taller (sin instalación).',
    includesAssembly: true,
    includesInstallation: false,
  },
  fabricated_and_installed: {
    label: 'Fabricados, armados e instalados',
    shortLabel: 'Instalado',
    description: 'Solución llave en mano: fabricación completa, armado en taller e instalación en obra.',
    includesAssembly: true,
    includesInstallation: true,
  },
};

export interface ChileRegionOption {
  region: string;
  cities: string[];
  communes: string[];
}

export const CHILE_REGIONS_DATA: ChileRegionOption[] = [
  {
    region: 'Región Metropolitana de Santiago',
    cities: ['Santiago', 'San Bernardo', 'Puente Alto', 'Colina', 'Melipilla', 'Talagante', 'Buin'],
    communes: [
      'Las Condes',
      'Providencia',
      'Vitacura',
      'Lo Barnechea',
      'Ñuñoa',
      'La Reina',
      'Santiago',
      'Peñalolén',
      'Macul',
      'La Florida',
      'San Miguel',
      'Maipú',
      'Pudahuel',
      'Quilicura',
      'Huechuraba',
      'Recoleta',
      'Independencia',
      'Estación Central',
      'Cerrillos',
      'Puente Alto',
      'San Bernardo',
      'Colina',
      'Lampa',
      'Peñaflor',
      'Talagante',
      'Buin',
      'Padre Hurtado',
    ],
  },
  {
    region: 'Región de Valparaíso',
    cities: ['Viña del Mar', 'Valparaíso', 'Concón', 'Quilpué', 'Villa Alemana', 'Quillota', 'San Antonio'],
    communes: [
      'Viña del Mar',
      'Valparaíso',
      'Concón',
      'Quilpué',
      'Villa Alemana',
      'Quillota',
      'Limache',
      'San Antonio',
      'Algarrobo',
      'Zapallar',
      'Los Andes',
      'San Felipe',
    ],
  },
  {
    region: 'Región del Biobío',
    cities: ['Concepción', 'Talcahuano', 'San Pedro de la Paz', 'Chiguayante', 'Los Ángeles', 'Coronel'],
    communes: [
      'Concepción',
      'San Pedro de la Paz',
      'Talcahuano',
      'Chiguayante',
      'Hualpén',
      'Coronel',
      'Penco',
      'Tomé',
      'Los Ángeles',
    ],
  },
  {
    region: 'Región de O\'Higgins',
    cities: ['Rancagua', 'Machalí', 'San Fernando', 'Rengo', 'Santa Cruz'],
    communes: ['Rancagua', 'Machalí', 'Graneros', 'Rengo', 'San Fernando', 'Santa Cruz', 'Pichilemu'],
  },
  {
    region: 'Región del Maule',
    cities: ['Talca', 'Curicó', 'Linares', 'Constitución'],
    communes: ['Talca', 'Maule', 'Curicó', 'Molina', 'Linares', 'Constitución', 'Cauquenes'],
  },
  {
    region: 'Región de Ñuble',
    cities: ['Chillán', 'Chillán Viejo', 'San Carlos'],
    communes: ['Chillán', 'Chillán Viejo', 'San Carlos', 'Bulnes', 'Quillón'],
  },
  {
    region: 'Región de La Araucanía',
    cities: ['Temuco', 'Padre Las Casas', 'Villarrica', 'Pucón', 'Angol'],
    communes: ['Temuco', 'Padre Las Casas', 'Villarrica', 'Pucón', 'Lautaro', 'Angol'],
  },
  {
    region: 'Región de Los Ríos',
    cities: ['Valdivia', 'La Unión', 'Panguipulli'],
    communes: ['Valdivia', 'La Unión', 'Río Bueno', 'Panguipulli', 'Paillaco'],
  },
  {
    region: 'Región de Los Lagos',
    cities: ['Puerto Montt', 'Puerto Varas', 'Osorno', 'Castro'],
    communes: ['Puerto Montt', 'Puerto Varas', 'Osorno', 'Frutillar', 'Llanquihue', 'Castro', 'Ancud'],
  },
  {
    region: 'Región de Coquimbo',
    cities: ['La Serena', 'Coquimbo', 'Ovalle'],
    communes: ['La Serena', 'Coquimbo', 'Ovalle', 'Illapel', 'Vicuña'],
  },
  {
    region: 'Región de Antofagasta',
    cities: ['Antofagasta', 'Calama', 'Mejillones'],
    communes: ['Antofagasta', 'Calama', 'Mejillones', 'Tocopilla', 'San Pedro de Atacama'],
  },
  {
    region: 'Región de Atacama',
    cities: ['Copiapó', 'Vallenar', 'Caldera'],
    communes: ['Copiapó', 'Caldera', 'Vallenar', 'Chañaral'],
  },
  {
    region: 'Región de Tarapacá',
    cities: ['Iquique', 'Alto Hospicio'],
    communes: ['Iquique', 'Alto Hospicio', 'Pozo Almonte'],
  },
  {
    region: 'Región de Arica y Parinacota',
    cities: ['Arica'],
    communes: ['Arica', 'Camarones', 'Putre'],
  },
  {
    region: 'Región de Aysén',
    cities: ['Coyhaique', 'Puerto Aysén'],
    communes: ['Coyhaique', 'Aysén', 'Chile Chico'],
  },
  {
    region: 'Región de Magallanes',
    cities: ['Punta Arenas', 'Puerto Natales'],
    communes: ['Punta Arenas', 'Natales', 'Porvenir'],
  },
];
