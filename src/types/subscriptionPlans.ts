import type { UserRole } from '../store/supabaseAuthStore';

export type SubscriptionPlanId = 'free' | 'pro' | 'ultra' | 'build';

export type SubscriptionPlanStatus = 'active' | 'trial' | 'pending' | 'suspended';

export type UltraTeamRole =
  | 'jefe_taller'
  | 'jefe_diseno'
  | 'administrativo_compras'
  | 'bodega'
  | 'disenador'
  | 'vendedores'
  | 'superadmin_dueno';

export interface UltraTeamRoleSpec {
  id: UltraTeamRole;
  label: string;
  functions: string[];
}

export type UltraWorkspaceSectionId =
  | 'team_hub'
  | 'gantt_design'
  | 'designer_projects'
  | 'sales_crm'
  | 'workshop_ops'
  | 'procurement_oc'
  | 'warehouse_stock';

export interface UltraTeamRolePermissions {
  id: UltraTeamRole;
  shortLabel: string;
  summary: string;
  badgeClass: string;
  defaultSection: UltraWorkspaceSectionId;
  allowedSections: UltraWorkspaceSectionId[];
  canManageTeam: boolean;
  canViewAllProjects: boolean;
  onlyOwnProjects: boolean;
  onlyProductionProjects: boolean;
  canDesign3D: boolean;
  canViewTechnicalPlans: boolean;
  canApproveDesignVb: boolean;
  canManageGantt: boolean;
  canViewClientSalePrices: boolean;
  canViewCostAndMargins: boolean;
  canViewCrmAndQuotes: boolean;
  canManageWorkshopStage: boolean;
  canManagePurchaseOrders: boolean;
  canEditSupplyPrices: boolean;
  canManageCompanyTextures: boolean;
  canManageWarehouseStock: boolean;
  canReceivePurchaseOrders: boolean;
  canUseProjectChat: boolean;
}

export interface PlanFeatureItem {
  text: string;
  included: boolean;
  highlight?: boolean;
}

export interface PlanCapabilities {
  canDesignAll: boolean;
  canPurchaseServices: boolean;
  canDownloadPlansAndQr: boolean;
  canEditPriceMargins: boolean;
  canUseAiRenderAndEttore: boolean;
  aiTokensIncluded: number;
  isMultiUser: boolean;
  whiteLabelClientLogo: boolean;
  customFrontofficeTemplates: boolean;
  machineWorkflowLayout: boolean;
  customIndustriesAndFurniture: boolean;
}

export interface SubscriptionPlanDefinition {
  id: SubscriptionPlanId;
  name: string;
  priceUsd: number | null;
  priceLabel: string;
  billingCycleLabel: string;
  badge?: string;
  tagline: string;
  aiTokensIncluded: number;
  trialDays: number;
  defaultSystemRole: UserRole;
  ctaLabel: string;
  isContactOnly?: boolean;
  features: PlanFeatureItem[];
  capabilities: PlanCapabilities;
}

export interface BuildContactRequest {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  companyOrIndustry: string;
  message: string;
  createdAt: string;
}

export const ULTRA_TEAM_ROLES: UltraTeamRoleSpec[] = [
  {
    id: 'jefe_taller',
    label: '1. Jefe de taller',
    functions: ['Revisar planos', 'Comentar'],
  },
  {
    id: 'jefe_diseno',
    label: '2. Jefe de diseño',
    functions: ['Revisar todos los diseños y diseñadores', 'Gantt de proyectos'],
  },
  {
    id: 'administrativo_compras',
    label: '3. Administrativo / compras',
    functions: ['Generar OC', 'Actualizar precios de insumos de la empresa', 'Cargar texturas propias (melaminas/laminados)'],
  },
  {
    id: 'bodega',
    label: '4. Bodega',
    functions: ['Listado de materiales por proyecto', 'Informar qué hay y qué falta'],
  },
  {
    id: 'disenador',
    label: '5. Diseñador',
    functions: ['Diseñar'],
  },
  {
    id: 'vendedores',
    label: '6. Vendedores',
    functions: ['Cotizar', 'CRM', 'Confirmación desde jefe de diseño'],
  },
  {
    id: 'superadmin_dueno',
    label: '7. Superadministrador / dueño de empresa',
    functions: ['Acceso total a su empresa', 'Equipo, insumos y texturas propias'],
  },
];

export const ULTRA_ROLE_PERMISSIONS: Record<UltraTeamRole, UltraTeamRolePermissions> = {
  jefe_taller: {
    id: 'jefe_taller',
    shortLabel: 'Jefe de taller',
    summary: 'Solo proyectos confirmados/en producción, planos técnicos, avance de taller y chat interno.',
    badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/35',
    defaultSection: 'workshop_ops',
    allowedSections: ['workshop_ops'],
    canManageTeam: false,
    canViewAllProjects: false,
    onlyOwnProjects: false,
    onlyProductionProjects: true,
    canDesign3D: false,
    canViewTechnicalPlans: true,
    canApproveDesignVb: false,
    canManageGantt: false,
    canViewClientSalePrices: false,
    canViewCostAndMargins: false,
    canViewCrmAndQuotes: false,
    canManageWorkshopStage: true,
    canManagePurchaseOrders: false,
    canEditSupplyPrices: false,
    canManageCompanyTextures: false,
    canManageWarehouseStock: false,
    canReceivePurchaseOrders: false,
    canUseProjectChat: true,
  },
  jefe_diseno: {
    id: 'jefe_diseno',
    shortLabel: 'Jefe de diseño',
    summary: 'Revisa todos los diseños del equipo, otorga VB técnico y gestiona la carta Gantt.',
    badgeClass: 'bg-sky-500/15 text-sky-300 border-sky-500/35',
    defaultSection: 'gantt_design',
    allowedSections: ['gantt_design', 'designer_projects'],
    canManageTeam: false,
    canViewAllProjects: true,
    onlyOwnProjects: false,
    onlyProductionProjects: false,
    canDesign3D: true,
    canViewTechnicalPlans: true,
    canApproveDesignVb: true,
    canManageGantt: true,
    canViewClientSalePrices: false,
    canViewCostAndMargins: false,
    canViewCrmAndQuotes: false,
    canManageWorkshopStage: false,
    canManagePurchaseOrders: false,
    canEditSupplyPrices: false,
    canManageCompanyTextures: false,
    canManageWarehouseStock: false,
    canReceivePurchaseOrders: false,
    canUseProjectChat: true,
  },
  administrativo_compras: {
    id: 'administrativo_compras',
    shortLabel: 'Compras',
    summary: 'Recibe faltantes de bodega, emite Órdenes de Compra (OC) y actualiza costos de insumos.',
    badgeClass: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/35',
    defaultSection: 'procurement_oc',
    allowedSections: ['procurement_oc'],
    canManageTeam: false,
    canViewAllProjects: true,
    onlyOwnProjects: false,
    onlyProductionProjects: false,
    canDesign3D: false,
    canViewTechnicalPlans: false,
    canApproveDesignVb: false,
    canManageGantt: false,
    canViewClientSalePrices: false,
    canViewCostAndMargins: false,
    canViewCrmAndQuotes: false,
    canManageWorkshopStage: false,
    canManagePurchaseOrders: true,
    canEditSupplyPrices: true,
    canManageCompanyTextures: true,
    canManageWarehouseStock: false,
    canReceivePurchaseOrders: false,
    canUseProjectChat: true,
  },
  bodega: {
    id: 'bodega',
    shortLabel: 'Bodega',
    summary: 'Vista acotada: listado de materiales por proyecto, estado de stock/faltantes, recepción de OC y chat.',
    badgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35',
    defaultSection: 'warehouse_stock',
    allowedSections: ['warehouse_stock'],
    canManageTeam: false,
    canViewAllProjects: true,
    onlyOwnProjects: false,
    onlyProductionProjects: false,
    canDesign3D: false,
    canViewTechnicalPlans: false,
    canApproveDesignVb: false,
    canManageGantt: false,
    canViewClientSalePrices: false,
    canViewCostAndMargins: false,
    canViewCrmAndQuotes: false,
    canManageWorkshopStage: false,
    canManagePurchaseOrders: false,
    canEditSupplyPrices: false,
    canManageCompanyTextures: false,
    canManageWarehouseStock: true,
    canReceivePurchaseOrders: true,
    canUseProjectChat: true,
  },
  disenador: {
    id: 'disenador',
    shortLabel: 'Diseñador',
    summary: 'Diseña en 3D/2D sus proyectos asignados, consulta planos/renders y coordina vía chat interno.',
    badgeClass: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/35',
    defaultSection: 'designer_projects',
    allowedSections: ['designer_projects'],
    canManageTeam: false,
    canViewAllProjects: false,
    onlyOwnProjects: true,
    onlyProductionProjects: false,
    canDesign3D: true,
    canViewTechnicalPlans: true,
    canApproveDesignVb: false,
    canManageGantt: false,
    canViewClientSalePrices: false,
    canViewCostAndMargins: false,
    canViewCrmAndQuotes: false,
    canManageWorkshopStage: false,
    canManagePurchaseOrders: false,
    canEditSupplyPrices: false,
    canManageCompanyTextures: false,
    canManageWarehouseStock: false,
    canReceivePurchaseOrders: false,
    canUseProjectChat: true,
  },
  vendedores: {
    id: 'vendedores',
    shortLabel: 'Vendedores',
    summary: 'Cotiza a clientes, gestiona CRM y valida confirmación/VB desde Jefe de diseño.',
    badgeClass: 'bg-pink-500/15 text-pink-300 border-pink-500/35',
    defaultSection: 'sales_crm',
    allowedSections: ['sales_crm'],
    canManageTeam: false,
    canViewAllProjects: true,
    onlyOwnProjects: false,
    onlyProductionProjects: false,
    canDesign3D: false,
    canViewTechnicalPlans: false,
    canApproveDesignVb: false,
    canManageGantt: false,
    canViewClientSalePrices: true,
    canViewCostAndMargins: false,
    canViewCrmAndQuotes: true,
    canManageWorkshopStage: false,
    canManagePurchaseOrders: false,
    canEditSupplyPrices: false,
    canManageCompanyTextures: false,
    canManageWarehouseStock: false,
    canReceivePurchaseOrders: false,
    canUseProjectChat: true,
  },
  superadmin_dueno: {
    id: 'superadmin_dueno',
    shortLabel: 'Superadmin / Dueño',
    summary: 'Acceso total: gestiona el equipo Ultra, activa perfiles, dashboards y todas las áreas conectadas.',
    badgeClass: 'bg-violet-500/15 text-violet-300 border-violet-500/35',
    defaultSection: 'team_hub',
    allowedSections: [
      'team_hub',
      'gantt_design',
      'designer_projects',
      'sales_crm',
      'workshop_ops',
      'procurement_oc',
      'warehouse_stock',
    ],
    canManageTeam: true,
    canViewAllProjects: true,
    onlyOwnProjects: false,
    onlyProductionProjects: false,
    canDesign3D: true,
    canViewTechnicalPlans: true,
    canApproveDesignVb: true,
    canManageGantt: true,
    canViewClientSalePrices: true,
    canViewCostAndMargins: true,
    canViewCrmAndQuotes: true,
    canManageWorkshopStage: true,
    canManagePurchaseOrders: true,
    canEditSupplyPrices: true,
    canManageCompanyTextures: true,
    canManageWarehouseStock: true,
    canReceivePurchaseOrders: true,
    canUseProjectChat: true,
  },
};

export function getUltraRolePermissions(role?: UltraTeamRole | string | null): UltraTeamRolePermissions {
  if (role && role in ULTRA_ROLE_PERMISSIONS) {
    return ULTRA_ROLE_PERMISSIONS[role as UltraTeamRole];
  }
  return ULTRA_ROLE_PERMISSIONS.superadmin_dueno;
}

export const SUBSCRIPTION_PLANS: SubscriptionPlanDefinition[] = [
  {
    id: 'free',
    name: 'Gratis',
    priceUsd: 0,
    priceLabel: '$0 USD',
    billingCycleLabel: 'Sin costo',
    badge: 'Monousuario',
    tagline: 'Diseña proyectos completos y compra fabricación directa.',
    aiTokensIncluded: 0,
    trialDays: 0,
    defaultSystemRole: 'free_user',
    ctaLabel: 'Elegir Plan Gratis',
    features: [
      { text: 'Diseñar todo en el configurador 2D/3D', included: true },
      { text: 'Comprar: dimensionado, fabricado e instalado', included: true },
      { text: 'Monousuario', included: true },
      { text: 'No puede descargar planos', included: false },
    ],
    capabilities: {
      canDesignAll: true,
      canPurchaseServices: true,
      canDownloadPlansAndQr: false,
      canEditPriceMargins: false,
      canUseAiRenderAndEttore: false,
      aiTokensIncluded: 0,
      isMultiUser: false,
      whiteLabelClientLogo: false,
      customFrontofficeTemplates: false,
      machineWorkflowLayout: false,
      customIndustriesAndFurniture: false,
    },
  },
  {
    id: 'pro',
    name: 'Pro',
    priceUsd: 29,
    priceLabel: '$29.00 USD',
    billingCycleLabel: '/ mes',
    badge: '14 días gratis',
    tagline: 'Para diseñadores independientes que descargan planos y cotizan con margen.',
    aiTokensIncluded: 100,
    trialDays: 14,
    defaultSystemRole: 'designer',
    ctaLabel: 'Probar 14 días gratis',
    features: [
      { text: 'AI Render + Ettore (100 tokens · 1 por acción)', included: true, highlight: true },
      { text: 'Planos + QR y toda la información descargable', included: true },
      { text: 'Mostrar y editar márgenes de precios', included: true },
      { text: 'Monousuario', included: true },
      { text: '14 días de uso gratis incluidos', included: true, highlight: true },
    ],
    capabilities: {
      canDesignAll: true,
      canPurchaseServices: true,
      canDownloadPlansAndQr: true,
      canEditPriceMargins: true,
      canUseAiRenderAndEttore: true,
      aiTokensIncluded: 100,
      isMultiUser: false,
      whiteLabelClientLogo: false,
      customFrontofficeTemplates: false,
      machineWorkflowLayout: false,
      customIndustriesAndFurniture: false,
    },
  },
  {
    id: 'ultra',
    name: 'Ultra',
    priceUsd: 59,
    priceLabel: '$59.00 USD',
    billingCycleLabel: '/ mes',
    badge: 'Multiusuario · 7 roles',
    tagline: 'Para fábricas y estudios con equipo, marca blanca y flujo de taller.',
    aiTokensIncluded: 200,
    trialDays: 0,
    defaultSystemRole: 'tenant_admin',
    ctaLabel: 'Elegir Plan Ultra',
    features: [
      { text: 'Todo lo incluido en el plan Pro', included: true },
      { text: 'Varios tipos de usuario (7 perfiles de equipo)', included: true, highlight: true },
      { text: 'AI Render + Ettore (200 tokens · 1 por acción)', included: true, highlight: true },
      { text: 'Marca blanca: sin nombre Arquify, con logo de cliente', included: true },
      { text: 'Diferentes templates de frontoffice', included: true },
      { text: 'Diseño y ubicación de máquinas para flujo de trabajo', included: true },
    ],
    capabilities: {
      canDesignAll: true,
      canPurchaseServices: true,
      canDownloadPlansAndQr: true,
      canEditPriceMargins: true,
      canUseAiRenderAndEttore: true,
      aiTokensIncluded: 200,
      isMultiUser: true,
      whiteLabelClientLogo: true,
      customFrontofficeTemplates: true,
      machineWorkflowLayout: true,
      customIndustriesAndFurniture: false,
    },
  },
  {
    id: 'build',
    name: 'Build',
    priceUsd: null,
    priceLabel: 'Contactar',
    billingCycleLabel: 'A medida',
    badge: 'Enterprise',
    tagline: 'Desarrollo personalizado para mobiliario especial y otras industrias.',
    aiTokensIncluded: 200,
    trialDays: 0,
    defaultSystemRole: 'tenant_admin',
    ctaLabel: 'Contactar',
    isContactOnly: true,
    features: [
      { text: 'Muebles especiales', included: true },
      { text: 'Otras industrias', included: true },
      { text: 'Adaptarse a diferentes tipos de usuario', included: true },
      { text: 'Desarrollo adaptado a las necesidades del cliente', included: true, highlight: true },
    ],
    capabilities: {
      canDesignAll: true,
      canPurchaseServices: true,
      canDownloadPlansAndQr: true,
      canEditPriceMargins: true,
      canUseAiRenderAndEttore: true,
      aiTokensIncluded: 200,
      isMultiUser: true,
      whiteLabelClientLogo: true,
      customFrontofficeTemplates: true,
      machineWorkflowLayout: true,
      customIndustriesAndFurniture: true,
    },
  },
];

export const SUBSCRIPTION_PLANS_MAP: Record<SubscriptionPlanId, SubscriptionPlanDefinition> = {
  free: SUBSCRIPTION_PLANS[0],
  pro: SUBSCRIPTION_PLANS[1],
  ultra: SUBSCRIPTION_PLANS[2],
  build: SUBSCRIPTION_PLANS[3],
};

export function isValidSubscriptionPlanId(value: unknown): value is SubscriptionPlanId {
  return value === 'free' || value === 'pro' || value === 'ultra' || value === 'build';
}

export function getSubscriptionPlan(planId?: string | null): SubscriptionPlanDefinition {
  if (isValidSubscriptionPlanId(planId)) {
    return SUBSCRIPTION_PLANS_MAP[planId];
  }
  return SUBSCRIPTION_PLANS_MAP.free;
}

export function inferPlanFromRole(role?: string | null): SubscriptionPlanId {
  if (role === 'free_user') return 'free';
  if (role === 'superadmin' || role === 'tenant_admin') return 'ultra';
  if (role === 'designer' || role === 'operator') return 'pro';
  return 'free';
}

export function getDefaultRoleForPlan(planId: SubscriptionPlanId): UserRole {
  return SUBSCRIPTION_PLANS_MAP[planId].defaultSystemRole;
}

export function getDefaultTokensForPlan(planId: SubscriptionPlanId): number {
  return SUBSCRIPTION_PLANS_MAP[planId].aiTokensIncluded;
}

export function computeTrialEndDateIso(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() + Math.max(1, Math.round(days)));
  return date.toISOString().split('T')[0];
}

export function getUltraTeamRoleLabel(role?: UltraTeamRole | string | null): string {
  if (!role) return '';
  const found = ULTRA_TEAM_ROLES.find((r) => r.id === role);
  return found ? found.label : String(role);
}

export function buildUltraCompanyTenantId(seed?: string | null): string {
  const raw = (seed || 'empresa')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 32);
  return `ultra-co-${raw || 'empresa'}`;
}

export interface UserPlanAccessInput {
  currentUser?: {
    id?: string;
    role?: string;
    email?: string;
    plan?: SubscriptionPlanId | string;
    planStatus?: SubscriptionPlanStatus | string;
    trialEndsAt?: string;
    ultraTeamRole?: UltraTeamRole | string;
    tenant_id?: string;
    isPlatformAdmin?: boolean;
  } | null;
  supabaseUser?: {
    id?: string;
    role?: string;
    email?: string;
    plan?: SubscriptionPlanId | string;
    plan_status?: SubscriptionPlanStatus | string;
    trial_ends_at?: string;
    ultra_team_role?: UltraTeamRole | string;
    tenant_id?: string;
  } | null;
}

/**
 * Identifica exclusivamente al Super Mega Administrador de la plataforma Arquify.
 * Nunca retorna true para cuentas de empresa Ultra ni cuentas vinculadas a un tenant_id.
 */
export function isPlatformMasterAdmin({
  currentUser,
  supabaseUser,
}: UserPlanAccessInput): boolean {
  const curTenant = (currentUser?.tenant_id || '').trim();
  const supaTenant = (supabaseUser?.tenant_id || '').trim();
  if (curTenant || supaTenant) return false;

  if (currentUser?.plan === 'ultra' || supabaseUser?.plan === 'ultra') {
    return false;
  }

  if (currentUser?.isPlatformAdmin) return true;

  const curId = (currentUser?.id || '').trim();
  const supaId = (supabaseUser?.id || '').trim();
  if (curId === 'superadmin-master' || supaId === 'superadmin-master') {
    return true;
  }

  const effectiveRole = (currentUser?.role || supabaseUser?.role || '') as string;
  const email = (currentUser?.email || supabaseUser?.email || '').trim().toLowerCase();
  if (effectiveRole === 'superadmin') return true;
  if (!currentUser && !supabaseUser) return false;
  if (!effectiveRole && (email === 'marcelo@robfu.cl' || email === 'marcelo@robfu.com')) {
    return true;
  }
  return false;
}

export interface ResolvedUserPlanAccess {
  effectiveRole: UserRole;
  effectivePlan: SubscriptionPlanId;
  planStatus: SubscriptionPlanStatus;
  trialEndsAt?: string;
  isTrialExpired: boolean;
  isSuperAdmin: boolean;
  isPlatformSuperAdmin: boolean;
  isFreePlan: boolean;
  canDownloadPlansAndQr: boolean;
  canEditPriceMargins: boolean;
  canUseAiRenderAndEttore: boolean;
  isWhiteLabelUltra: boolean;
  planDef: SubscriptionPlanDefinition;
}

export function resolveUserPlanAccess({
  currentUser,
  supabaseUser,
}: UserPlanAccessInput): ResolvedUserPlanAccess {
  const effectiveRole = (currentUser?.role || supabaseUser?.role || 'designer') as UserRole;
  const isPlatformSuperAdmin = isPlatformMasterAdmin({ currentUser, supabaseUser });
  const isSuperAdmin = isPlatformSuperAdmin;

  const rawPlan = currentUser?.plan ?? supabaseUser?.plan;
  const effectivePlan: SubscriptionPlanId = isSuperAdmin
    ? 'ultra'
    : isValidSubscriptionPlanId(rawPlan)
    ? rawPlan
    : inferPlanFromRole(effectiveRole);

  const rawStatus = currentUser?.planStatus ?? supabaseUser?.plan_status;
  const planStatus: SubscriptionPlanStatus =
    rawStatus === 'trial' || rawStatus === 'pending' || rawStatus === 'suspended' || rawStatus === 'active'
      ? rawStatus
      : 'active';

  const trialEndsAt = currentUser?.trialEndsAt ?? supabaseUser?.trial_ends_at;
  const todayIso = new Date().toISOString().split('T')[0];
  const isTrialExpired = Boolean(
    !isSuperAdmin &&
      planStatus === 'trial' &&
      trialEndsAt &&
      /^\d{4}-\d{2}-\d{2}$/.test(trialEndsAt) &&
      trialEndsAt < todayIso
  );

  const isPlanRestricted =
    !isSuperAdmin &&
    (effectivePlan === 'free' ||
      isTrialExpired ||
      planStatus === 'pending' ||
      planStatus === 'suspended');

  const planDef = getSubscriptionPlan(isPlanRestricted ? 'free' : effectivePlan);
  const caps = planDef.capabilities;

  return {
    effectiveRole,
    effectivePlan,
    planStatus,
    trialEndsAt,
    isTrialExpired,
    isSuperAdmin,
    isPlatformSuperAdmin,
    isFreePlan: isPlanRestricted,
    canDownloadPlansAndQr: isSuperAdmin || (!isPlanRestricted && caps.canDownloadPlansAndQr),
    canEditPriceMargins: isSuperAdmin || (!isPlanRestricted && caps.canEditPriceMargins),
    canUseAiRenderAndEttore: isSuperAdmin || (!isPlanRestricted && caps.canUseAiRenderAndEttore),
    isWhiteLabelUltra: !isSuperAdmin && !isPlanRestricted && caps.whiteLabelClientLogo,
    planDef: getSubscriptionPlan(effectivePlan),
  };
}
