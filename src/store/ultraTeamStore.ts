import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { UltraTeamRole } from '../types/subscriptionPlans';
import type { ProjectItem, SupplyItem, CustomTextureItem } from './adminStore';
import {
  generateKitchenPartsList,
  generateKitchenHardwareList,
} from '../utils/kitchenManufacturing';

export type ProjectChatTag =
  | 'comentario'
  | 'faltante_bodega'
  | 'oc_emitida'
  | 'recepcion_bodega'
  | 'vb_diseno'
  | 'avance_taller'
  | 'crm_venta';

export interface ProjectChatMessage {
  id: string;
  projectId: string;
  authorName: string;
  authorEmail: string;
  authorRole: UltraTeamRole;
  tag: ProjectChatTag;
  content: string;
  createdAt: string;
  isSystemEvent?: boolean;
  relatedOcNumber?: string;
}

export interface UltraTeamMember {
  id: string;
  tenantKey: string;
  companyName?: string;
  fullName: string;
  email: string;
  password?: string;
  role: UltraTeamRole;
  isActive: boolean;
  createdAt: string;
}

export type DesignVbStatus = 'draft' | 'pending_vb' | 'approved' | 'changes_requested';

export type CrmStage =
  | 'lead'
  | 'quoting'
  | 'waiting_design_vb'
  | 'sent_to_client'
  | 'closed_won'
  | 'closed_lost';

export type WorkshopStage =
  | 'waiting_materials'
  | 'queued'
  | 'cutting'
  | 'edgebanding'
  | 'assembly'
  | 'quality_check'
  | 'ready_for_delivery';

export type MaterialStockStatus =
  | 'pending_check'
  | 'available'
  | 'partial'
  | 'missing'
  | 'ordered'
  | 'received';

export interface UltraProjectMaterialItem {
  id: string;
  code: string;
  name: string;
  category: 'tablero' | 'herraje' | 'cubierta' | 'insumo';
  spec: string;
  quantityRequired: number;
  quantityInStock: number;
  unit: string;
  stockStatus: MaterialStockStatus;
  linkedOcId?: string;
  linkedOcNumber?: string;
  updatedBy?: string;
  updatedAt?: string;
  notes?: string;
}

export interface UltraProjectWorkflow {
  projectId: string;
  assignedDesignerName?: string;
  assignedDesignerEmail?: string;
  designVbStatus: DesignVbStatus;
  designVbBy?: string;
  designVbAt?: string;
  designVbNotes?: string;
  ganttStartDate?: string;
  ganttDueDate?: string;
  ganttProgressPct: number;
  crmStage: CrmStage;
  clientPhone?: string;
  clientEmail?: string;
  crmNotes?: string;
  confirmedToWorkshopAt?: string;
  workshopStage: WorkshopStage;
  workshopNotes?: string;
  workshopUpdatedAt?: string;
  workshopUpdatedBy?: string;
  materialsInitialized: boolean;
  materials: UltraProjectMaterialItem[];
}

export type PurchaseOrderStatus =
  | 'draft'
  | 'issued'
  | 'partially_received'
  | 'received'
  | 'cancelled';

export interface UltraPurchaseOrderItem {
  id: string;
  materialItemId?: string;
  code: string;
  name: string;
  unit: string;
  quantityOrdered: number;
  quantityReceived: number;
  unitCostClp: number;
}

export interface UltraPurchaseOrder {
  id: string;
  tenantKey?: string;
  ocNumber: string;
  projectId: string;
  projectName: string;
  supplierName: string;
  status: PurchaseOrderStatus;
  createdBy: string;
  createdAt: string;
  expectedDeliveryDate?: string;
  receivedBy?: string;
  receivedAt?: string;
  warehouseReceiptNotes?: string;
  notes?: string;
  items: UltraPurchaseOrderItem[];
}

export interface ActorIdentity {
  name: string;
  email: string;
  role: UltraTeamRole;
}

function buildDefaultWorkflow(projectId: string, proj?: ProjectItem): UltraProjectWorkflow {
  const baseDate = proj?.date ? proj.date.split('T')[0] : new Date().toISOString().split('T')[0];
  const dueDateObj = new Date(`${baseDate}T00:00:00`);
  if (!isNaN(dueDateObj.getTime())) {
    dueDateObj.setDate(dueDateObj.getDate() + 14);
  }
  const defaultDue = !isNaN(dueDateObj.getTime())
    ? dueDateObj.toISOString().split('T')[0]
    : baseDate;

  const isProd = proj?.status === 'in_production';
  const isSold = proj?.status === 'sold' || isProd;

  return {
    projectId,
    assignedDesignerName: proj?.userName,
    assignedDesignerEmail: proj?.userEmail,
    designVbStatus: isSold ? 'approved' : proj?.status === 'quoted' ? 'pending_vb' : 'draft',
    ganttStartDate: baseDate,
    ganttDueDate: defaultDue,
    ganttProgressPct: isProd ? 55 : isSold ? 30 : 15,
    crmStage: isSold ? 'closed_won' : proj?.status === 'quoted' ? 'sent_to_client' : 'quoting',
    clientPhone: proj?.userPhone,
    clientEmail: proj?.userEmail,
    workshopStage: isProd ? 'cutting' : 'waiting_materials',
    materialsInitialized: false,
    materials: [],
  };
}

function extractMaterialsFromProject(proj: ProjectItem): UltraProjectMaterialItem[] {
  const items: UltraProjectMaterialItem[] = [];

  try {
    if (
      proj.type === 'kitchen' &&
      proj.data?.cabinets &&
      Array.isArray(proj.data.cabinets) &&
      proj.data.cabinets.length > 0
    ) {
      const parts = generateKitchenPartsList(proj.data.cabinets);
      const boardAgg = new Map<string, { name: string; thickness: number; areaM2: number; pieces: number }>();

      parts.forEach((p: any) => {
        const matName = String(p.material || 'Melamina 18mm');
        const thick = Number(p.thickness) || 18;
        const key = `${matName}__${thick}`;
        const qty = Number(p.quantity) || 1;
        const areaM2 = ((Number(p.length) || 600) * (Number(p.width) || 500) * qty) / 1_000_000;
        const prev = boardAgg.get(key) || { name: matName, thickness: thick, areaM2: 0, pieces: 0 };
        prev.areaM2 += areaM2;
        prev.pieces += qty;
        boardAgg.set(key, prev);
      });

      let idx = 1;
      boardAgg.forEach((val) => {
        const sheetsNeeded = Math.max(1, Math.ceil(val.areaM2 / 3.8));
        items.push({
          id: `mat-${proj.id}-tab-${idx++}`,
          code: `TAB-${String(idx).padStart(3, '0')}`,
          name: `${val.name} (${val.thickness}mm)`,
          category: 'tablero',
          spec: `${val.pieces} piezas · ~${val.areaM2.toFixed(1)} m² netos`,
          quantityRequired: sheetsNeeded,
          quantityInStock: 0,
          unit: 'Tablero',
          stockStatus: 'pending_check',
        });
      });

      const hardware = generateKitchenHardwareList(proj.data.cabinets);
      hardware.slice(0, 20).forEach((hw: any, hIdx: number) => {
        const qty = Math.max(1, Math.round(Number(hw.Cantidad ?? hw.quantity ?? 1)));
        const name = String(hw.Item ?? hw.name ?? 'Herraje');
        items.push({
          id: `mat-${proj.id}-hw-${hIdx + 1}`,
          code: `HER-${String(hIdx + 1).padStart(3, '0')}`,
          name,
          category: 'herraje',
          spec: String(hw.Detalles ?? hw.Categoria ?? 'Herraje estándar'),
          quantityRequired: qty,
          quantityInStock: 0,
          unit: String(hw.Unidad ?? 'Unid.'),
          stockStatus: 'pending_check',
        });
      });
    }
  } catch (err) {
    console.warn('No se pudo extraer BOM automático para bodega, usando base referencial:', err);
  }

  if (items.length === 0) {
    const labelByType: Record<string, string> = {
      kitchen: 'Cocina',
      closet: 'Clóset',
      office: 'Oficina',
      special: 'Mueble Especial',
      'hpl-bathroom': 'Baño HPL',
      chair: 'Silla',
    };
    const typeLabel = labelByType[proj.type] || 'Mobiliario';
    items.push(
      {
        id: `mat-${proj.id}-tab-1`,
        code: 'TAB-001',
        name: `Tablero Melamina 18mm Cascos (${typeLabel})`,
        category: 'tablero',
        spec: '2500 x 1830 x 18 mm',
        quantityRequired: 4,
        quantityInStock: 0,
        unit: 'Tablero',
        stockStatus: 'pending_check',
      },
      {
        id: `mat-${proj.id}-tab-2`,
        code: 'TAB-002',
        name: `Tablero Melamina 18mm Frentes (${typeLabel})`,
        category: 'tablero',
        spec: '2500 x 1830 x 18 mm · Veta vertical',
        quantityRequired: 2,
        quantityInStock: 0,
        unit: 'Tablero',
        stockStatus: 'pending_check',
      },
      {
        id: `mat-${proj.id}-her-1`,
        code: 'HER-001',
        name: 'Bisagras Cazoleta 35mm Cierre Suave',
        category: 'herraje',
        spec: 'Recta con base en cruz',
        quantityRequired: 16,
        quantityInStock: 0,
        unit: 'Unid.',
        stockStatus: 'pending_check',
      },
      {
        id: `mat-${proj.id}-ins-1`,
        code: 'INS-001',
        name: 'Tapacanto PVC 0.4mm / 2mm a tono',
        category: 'insumo',
        spec: 'Rollo para canteado perimetral',
        quantityRequired: 1,
        quantityInStock: 0,
        unit: 'Rollo',
        stockStatus: 'pending_check',
      }
    );
  }

  return items;
}

interface UltraTeamState {
  teamMembers: UltraTeamMember[];
  enabledRolesByTenant: Record<string, Record<UltraTeamRole, boolean>>;
  previewRole: UltraTeamRole | null;
  projectWorkflows: Record<string, UltraProjectWorkflow>;
  purchaseOrders: UltraPurchaseOrder[];
  chatMessagesByProject: Record<string, ProjectChatMessage[]>;
  // Catálogo privado de insumos y texturas por empresa Ultra (aislado por tenantKey)
  companySupplyOverridesByTenant: Record<string, Record<string, Partial<SupplyItem>>>;
  companyCustomSuppliesByTenant: Record<string, SupplyItem[]>;
  companyTexturesByTenant: Record<string, CustomTextureItem[]>;

  // Preview / Role switcher (only for Superadmin / Dueño)
  setPreviewRole: (role: UltraTeamRole | null) => void;

  // Team management (Superadmin / Dueño)
  ensureOwnerInitialized: (tenantKey: string, ownerName: string, ownerEmail: string) => void;
  toggleRoleEnabled: (tenantKey: string, role: UltraTeamRole, enabled: boolean) => void;
  addTeamMember: (
    tenantKey: string,
    member: {
      fullName: string;
      email: string;
      password: string;
      role: UltraTeamRole;
      companyName?: string;
    }
  ) => { success: boolean; error?: string };
  updateTeamMemberPassword: (
    memberId: string,
    newPassword: string
  ) => { success: boolean; error?: string };
  toggleTeamMemberActive: (memberId: string) => void;
  removeTeamMember: (memberId: string) => void;

  // Project workflow initialization & updates
  ensureProjectWorkflow: (project: ProjectItem) => UltraProjectWorkflow;
  updateDesignVb: (
    project: ProjectItem,
    status: DesignVbStatus,
    notes: string,
    actor: ActorIdentity
  ) => void;
  updateGanttSchedule: (
    project: ProjectItem,
    schedule: {
      assignedDesignerName?: string;
      ganttStartDate?: string;
      ganttDueDate?: string;
      ganttProgressPct?: number;
    },
    actor: ActorIdentity
  ) => void;
  updateCrmInfo: (
    project: ProjectItem,
    updates: {
      crmStage?: CrmStage;
      clientPhone?: string;
      clientEmail?: string;
      crmNotes?: string;
    },
    actor: ActorIdentity
  ) => void;
  updateWorkshopStage: (
    project: ProjectItem,
    stage: WorkshopStage,
    notes: string,
    actor: ActorIdentity
  ) => void;

  // Warehouse (Bodega) material checklist
  updateMaterialStock: (
    project: ProjectItem,
    materialId: string,
    updates: {
      quantityInStock: number;
      stockStatus: MaterialStockStatus;
      notes?: string;
    },
    actor: ActorIdentity
  ) => void;
  addCustomProjectMaterial: (
    project: ProjectItem,
    item: {
      code: string;
      name: string;
      category: 'tablero' | 'herraje' | 'cubierta' | 'insumo';
      spec: string;
      quantityRequired: number;
      unit: string;
    },
    actor: ActorIdentity
  ) => void;

  // Procurement (Compras) <-> Warehouse (Bodega) connected Purchase Orders
  createPurchaseOrder: (
    project: ProjectItem,
    payload: {
      tenantKey?: string;
      supplierName: string;
      expectedDeliveryDate?: string;
      notes?: string;
      items: Array<{
        materialItemId?: string;
        code: string;
        name: string;
        unit: string;
        quantityOrdered: number;
        unitCostClp: number;
      }>;
    },
    actor: ActorIdentity
  ) => UltraPurchaseOrder;
  receivePurchaseOrderInWarehouse: (
    ocId: string,
    receivedByItemId: Record<string, number>,
    warehouseReceiptNotes: string,
    actor: ActorIdentity
  ) => void;

  // Catálogo privado de insumos por empresa Ultra (sin afectar catálogo global de plataforma)
  setCompanySupplyOverride: (
    tenantKey: string,
    supplyId: string,
    updates: Partial<SupplyItem>
  ) => void;
  addCompanyCustomSupply: (
    tenantKey: string,
    supplyData: Omit<SupplyItem, 'id'>
  ) => SupplyItem;
  updateCompanyCustomSupply: (
    tenantKey: string,
    supplyId: string,
    updates: Partial<SupplyItem>
  ) => void;
  deleteCompanyCustomSupply: (tenantKey: string, supplyId: string) => void;
  resetCompanySupplyOverrides: (tenantKey: string) => void;

  // Catálogo privado de texturas / terminaciones por empresa Ultra
  addCompanyTexture: (
    tenantKey: string,
    textureData: Omit<CustomTextureItem, 'id' | 'createdAt'>
  ) => CustomTextureItem;
  updateCompanyTexture: (
    tenantKey: string,
    textureId: string,
    updates: Partial<CustomTextureItem>
  ) => void;
  toggleCompanyTextureActive: (tenantKey: string, textureId: string) => void;
  deleteCompanyTexture: (tenantKey: string, textureId: string) => void;

  // Internal Project Chat
  addProjectChatMessage: (
    projectId: string,
    payload: {
      content: string;
      tag?: ProjectChatTag;
      isSystemEvent?: boolean;
      relatedOcNumber?: string;
    },
    actor: ActorIdentity
  ) => void;
}

const DEFAULT_ENABLED_ROLES: Record<UltraTeamRole, boolean> = {
  superadmin_dueno: true,
  jefe_taller: false,
  jefe_diseno: false,
  administrativo_compras: false,
  bodega: false,
  disenador: false,
  vendedores: false,
};

export const useUltraTeamStore = create<UltraTeamState>()(
  persist(
    (set, get) => ({
      teamMembers: [],
      enabledRolesByTenant: {},
      previewRole: null,
      projectWorkflows: {},
      purchaseOrders: [],
      chatMessagesByProject: {},
      companySupplyOverridesByTenant: {},
      companyCustomSuppliesByTenant: {},
      companyTexturesByTenant: {},

      setPreviewRole: (role) => set({ previewRole: role }),

      ensureOwnerInitialized: (tenantKey, ownerName, ownerEmail) => {
        const cleanKey = (tenantKey || ownerEmail || 'ultra_default').trim().toLowerCase();
        const state = get();
        const existingRoles = state.enabledRolesByTenant[cleanKey];
        const hasOwnerMember = state.teamMembers.some(
          (m) => m.tenantKey === cleanKey && m.role === 'superadmin_dueno'
        );

        if (existingRoles && hasOwnerMember) return;

        set((prev) => ({
          enabledRolesByTenant: {
            ...prev.enabledRolesByTenant,
            [cleanKey]: existingRoles || { ...DEFAULT_ENABLED_ROLES },
          },
          teamMembers: hasOwnerMember
            ? prev.teamMembers
            : [
                {
                  id: `utm-owner-${Date.now()}`,
                  tenantKey: cleanKey,
                  fullName: ownerName || 'Superadministrador',
                  email: (ownerEmail || '').trim().toLowerCase(),
                  role: 'superadmin_dueno',
                  isActive: true,
                  createdAt: new Date().toISOString(),
                },
                ...prev.teamMembers,
              ],
        }));
      },

      toggleRoleEnabled: (tenantKey, role, enabled) => {
        if (role === 'superadmin_dueno') return; // Siempre activo
        const cleanKey = (tenantKey || 'ultra_default').trim().toLowerCase();
        set((prev) => {
          const current = prev.enabledRolesByTenant[cleanKey] || { ...DEFAULT_ENABLED_ROLES };
          return {
            enabledRolesByTenant: {
              ...prev.enabledRolesByTenant,
              [cleanKey]: {
                ...current,
                superadmin_dueno: true,
                [role]: enabled,
              },
            },
          };
        });
      },

      addTeamMember: (tenantKey, member) => {
        const cleanKey = (tenantKey || 'ultra_default').trim().toLowerCase();
        const cleanEmail = member.email.trim().toLowerCase();
        const cleanName = member.fullName.trim();
        const cleanPassword = (member.password || '').trim();

        if (!cleanName || !cleanEmail) {
          return { success: false, error: 'Ingresa el nombre completo y correo del miembro.' };
        }
        if (cleanPassword.length < 4) {
          return { success: false, error: 'La contraseña asignada debe tener al menos 4 caracteres.' };
        }

        const existing = get().teamMembers.find(
          (m) => m.email.trim().toLowerCase() === cleanEmail
        );
        if (existing) {
          return {
            success: false,
            error: 'Ya existe un miembro registrado con ese correo electrónico.',
          };
        }

        const newMember: UltraTeamMember = {
          id: `utm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          tenantKey: cleanKey,
          companyName: member.companyName?.trim() || undefined,
          fullName: cleanName,
          email: cleanEmail,
          password: cleanPassword,
          role: member.role,
          isActive: true,
          createdAt: new Date().toISOString(),
        };

        set((prev) => {
          const currentRoles = prev.enabledRolesByTenant[cleanKey] || { ...DEFAULT_ENABLED_ROLES };
          return {
            enabledRolesByTenant: {
              ...prev.enabledRolesByTenant,
              [cleanKey]: {
                ...currentRoles,
                superadmin_dueno: true,
                [member.role]: true,
              },
            },
            teamMembers: [newMember, ...prev.teamMembers],
          };
        });

        return { success: true };
      },

      updateTeamMemberPassword: (memberId, newPassword) => {
        const cleanPassword = (newPassword || '').trim();
        if (cleanPassword.length < 4) {
          return { success: false, error: 'La contraseña debe tener al menos 4 caracteres.' };
        }
        set((prev) => ({
          teamMembers: prev.teamMembers.map((m) =>
            m.id === memberId && m.role !== 'superadmin_dueno'
              ? { ...m, password: cleanPassword }
              : m
          ),
        }));
        return { success: true };
      },

      toggleTeamMemberActive: (memberId) => {
        set((prev) => ({
          teamMembers: prev.teamMembers.map((m) =>
            m.id === memberId && m.role !== 'superadmin_dueno'
              ? { ...m, isActive: !m.isActive }
              : m
          ),
        }));
      },

      removeTeamMember: (memberId) => {
        set((prev) => ({
          teamMembers: prev.teamMembers.filter(
            (m) => !(m.id === memberId && m.role !== 'superadmin_dueno')
          ),
        }));
      },

      ensureProjectWorkflow: (project) => {
        const existing = get().projectWorkflows[project.id];
        if (existing && existing.materialsInitialized) {
          return existing;
        }
        const base = existing || buildDefaultWorkflow(project.id, project);
        const materials = existing?.materials?.length
          ? existing.materials
          : extractMaterialsFromProject(project);
        const initialized: UltraProjectWorkflow = {
          ...base,
          materialsInitialized: true,
          materials,
        };
        set((prev) => ({
          projectWorkflows: {
            ...prev.projectWorkflows,
            [project.id]: initialized,
          },
        }));
        return initialized;
      },

      updateDesignVb: (project, status, notes, actor) => {
        const wf = get().ensureProjectWorkflow(project);
        const now = new Date().toISOString();
        const nextCrm: CrmStage =
          status === 'approved' && wf.crmStage === 'waiting_design_vb'
            ? 'sent_to_client'
            : wf.crmStage;

        set((prev) => ({
          projectWorkflows: {
            ...prev.projectWorkflows,
            [project.id]: {
              ...wf,
              designVbStatus: status,
              designVbBy: actor.name,
              designVbAt: now,
              designVbNotes: notes.trim() || wf.designVbNotes,
              crmStage: nextCrm,
            },
          },
        }));

        const statusLabel =
          status === 'approved'
            ? 'VB de Diseño APROBADO (habilitado para cierre comercial y taller)'
            : status === 'changes_requested'
            ? 'VB de Diseño con OBSERVACIONES (requiere corrección del diseñador)'
            : status === 'pending_vb'
            ? 'Enviado a revisión del Jefe de Diseño'
            : 'Vuelto a borrador de diseño';

        get().addProjectChatMessage(
          project.id,
          {
            tag: 'vb_diseno',
            isSystemEvent: true,
            content: `${statusLabel}${notes.trim() ? ` — Nota: "${notes.trim()}"` : ''}`,
          },
          actor
        );
      },

      updateGanttSchedule: (project, schedule, actor) => {
        const wf = get().ensureProjectWorkflow(project);
        set((prev) => ({
          projectWorkflows: {
            ...prev.projectWorkflows,
            [project.id]: {
              ...wf,
              assignedDesignerName:
                schedule.assignedDesignerName !== undefined
                  ? schedule.assignedDesignerName
                  : wf.assignedDesignerName,
              ganttStartDate: schedule.ganttStartDate ?? wf.ganttStartDate,
              ganttDueDate: schedule.ganttDueDate ?? wf.ganttDueDate,
              ganttProgressPct:
                schedule.ganttProgressPct !== undefined
                  ? Math.max(0, Math.min(100, schedule.ganttProgressPct))
                  : wf.ganttProgressPct,
            },
          },
        }));

        get().addProjectChatMessage(
          project.id,
          {
            tag: 'vb_diseno',
            isSystemEvent: true,
            content: `Planificación Gantt actualizada: inicio ${schedule.ganttStartDate || wf.ganttStartDate || '-'} · entrega ${schedule.ganttDueDate || wf.ganttDueDate || '-'} (${schedule.ganttProgressPct ?? wf.ganttProgressPct}% avance).`,
          },
          actor
        );
      },

      updateCrmInfo: (project, updates, actor) => {
        const wf = get().ensureProjectWorkflow(project);
        const stageChanged = updates.crmStage && updates.crmStage !== wf.crmStage;
        const confirmedNow =
          updates.crmStage === 'closed_won' ? new Date().toISOString() : wf.confirmedToWorkshopAt;

        set((prev) => ({
          projectWorkflows: {
            ...prev.projectWorkflows,
            [project.id]: {
              ...wf,
              crmStage: updates.crmStage ?? wf.crmStage,
              clientPhone: updates.clientPhone ?? wf.clientPhone,
              clientEmail: updates.clientEmail ?? wf.clientEmail,
              crmNotes: updates.crmNotes ?? wf.crmNotes,
              confirmedToWorkshopAt: confirmedNow,
            },
          },
        }));

        if (stageChanged) {
          const crmLabels: Record<CrmStage, string> = {
            lead: 'Prospecto',
            quoting: 'En Cotización',
            waiting_design_vb: 'Esperando VB Jefe de Diseño',
            sent_to_client: 'Cotización Enviada al Cliente',
            closed_won: 'Venta Cerrada (pasa a Bodega/Compras/Taller)',
            closed_lost: 'Perdida / Descartada',
          };
          get().addProjectChatMessage(
            project.id,
            {
              tag: 'crm_venta',
              isSystemEvent: true,
              content: `Estado CRM actualizado a: ${crmLabels[updates.crmStage!]}.${updates.crmNotes ? ` Nota: ${updates.crmNotes}` : ''}`,
            },
            actor
          );
        }
      },

      updateWorkshopStage: (project, stage, notes, actor) => {
        const wf = get().ensureProjectWorkflow(project);
        const stageProgressMap: Record<WorkshopStage, number> = {
          waiting_materials: 20,
          queued: 35,
          cutting: 50,
          edgebanding: 65,
          assembly: 80,
          quality_check: 92,
          ready_for_delivery: 100,
        };
        const stageLabelMap: Record<WorkshopStage, string> = {
          waiting_materials: 'Esperando materiales en Bodega',
          queued: 'En cola de fabricación',
          cutting: 'En Corte CNC / Seccionadora',
          edgebanding: 'En Enchapado de Cantos',
          assembly: 'En Armado y Herrajes',
          quality_check: 'Control de Calidad',
          ready_for_delivery: 'Listo para Despacho / Instalación',
        };

        set((prev) => ({
          projectWorkflows: {
            ...prev.projectWorkflows,
            [project.id]: {
              ...wf,
              workshopStage: stage,
              workshopNotes: notes.trim() || wf.workshopNotes,
              workshopUpdatedAt: new Date().toISOString(),
              workshopUpdatedBy: actor.name,
              ganttProgressPct: Math.max(wf.ganttProgressPct, stageProgressMap[stage]),
            },
          },
        }));

        get().addProjectChatMessage(
          project.id,
          {
            tag: 'avance_taller',
            isSystemEvent: true,
            content: `Taller actualizó estado a "${stageLabelMap[stage]}"${notes.trim() ? ` — ${notes.trim()}` : ''}`,
          },
          actor
        );
      },

      updateMaterialStock: (project, materialId, updates, actor) => {
        const wf = get().ensureProjectWorkflow(project);
        const now = new Date().toISOString();
        let targetName = '';
        let missingQty = 0;

        const nextMaterials = wf.materials.map((m) => {
          if (m.id !== materialId) return m;
          targetName = m.name;
          missingQty = Math.max(0, m.quantityRequired - updates.quantityInStock);
          return {
            ...m,
            quantityInStock: Math.max(0, updates.quantityInStock),
            stockStatus: updates.stockStatus,
            notes: updates.notes !== undefined ? updates.notes : m.notes,
            updatedBy: actor.name,
            updatedAt: now,
          };
        });

        const allReady =
          nextMaterials.length > 0 &&
          nextMaterials.every((m) => m.stockStatus === 'available' || m.stockStatus === 'received');

        set((prev) => ({
          projectWorkflows: {
            ...prev.projectWorkflows,
            [project.id]: {
              ...wf,
              materials: nextMaterials,
              workshopStage:
                allReady && wf.workshopStage === 'waiting_materials' ? 'queued' : wf.workshopStage,
            },
          },
        }));

        if (updates.stockStatus === 'missing' || updates.stockStatus === 'partial') {
          get().addProjectChatMessage(
            project.id,
            {
              tag: 'faltante_bodega',
              isSystemEvent: true,
              content: `Bodega reportó ${updates.stockStatus === 'missing' ? 'FALTANTE' : 'STOCK PARCIAL'} en "${targetName}" (en stock: ${updates.quantityInStock}, faltan: ${missingQty}). Disponible en cola de Compras para emitir OC.`,
            },
            actor
          );
        } else if (allReady) {
          get().addProjectChatMessage(
            project.id,
            {
              tag: 'recepcion_bodega',
              isSystemEvent: true,
              content: `Bodega confirmó 100% de materiales disponibles para este proyecto. Taller habilitado para iniciar corte.`,
            },
            actor
          );
        }
      },

      addCustomProjectMaterial: (project, item, actor) => {
        const wf = get().ensureProjectWorkflow(project);
        const newMat: UltraProjectMaterialItem = {
          id: `mat-${project.id}-custom-${Date.now()}`,
          code: item.code.trim() || `MAT-${wf.materials.length + 1}`,
          name: item.name.trim(),
          category: item.category,
          spec: item.spec.trim() || 'Insumo adicional',
          quantityRequired: Math.max(1, item.quantityRequired),
          quantityInStock: 0,
          unit: item.unit.trim() || 'Unid.',
          stockStatus: 'missing',
          updatedBy: actor.name,
          updatedAt: new Date().toISOString(),
        };

        set((prev) => ({
          projectWorkflows: {
            ...prev.projectWorkflows,
            [project.id]: {
              ...wf,
              materials: [...wf.materials, newMat],
            },
          },
        }));

        get().addProjectChatMessage(
          project.id,
          {
            tag: 'faltante_bodega',
            isSystemEvent: true,
            content: `Material adicional agregado a lista de proyecto: ${newMat.name} (${newMat.quantityRequired} ${newMat.unit}) — marcado como faltante para Compras.`,
          },
          actor
        );
      },

      createPurchaseOrder: (project, payload, actor) => {
        const wf = get().ensureProjectWorkflow(project);
        const existingCount = get().purchaseOrders.length;
        const year = new Date().getFullYear();
        const ocNumber = `OC-${year}-${String(existingCount + 1).padStart(3, '0')}`;
        const now = new Date().toISOString();

        const ocItems: UltraPurchaseOrderItem[] = payload.items.map((it, idx) => ({
          id: `oci-${Date.now()}-${idx}`,
          materialItemId: it.materialItemId,
          code: it.code,
          name: it.name,
          unit: it.unit,
          quantityOrdered: Math.max(1, Number(it.quantityOrdered) || 1),
          quantityReceived: 0,
          unitCostClp: Math.max(0, Number(it.unitCostClp) || 0),
        }));

        const cleanTenantKey = (payload.tenantKey || project.tenantId || '').trim().toLowerCase() || undefined;
        const newOc: UltraPurchaseOrder = {
          id: `oc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          tenantKey: cleanTenantKey,
          ocNumber,
          projectId: project.id,
          projectName: project.name,
          supplierName: payload.supplierName.trim() || 'Proveedor General',
          status: 'issued',
          createdBy: actor.name,
          createdAt: now,
          expectedDeliveryDate: payload.expectedDeliveryDate || undefined,
          notes: payload.notes?.trim() || undefined,
          items: ocItems,
        };

        // Conectar automáticamente los ítems de la OC con el listado de Bodega
        const linkedMaterialIds = new Set(
          ocItems.map((i) => i.materialItemId).filter(Boolean) as string[]
        );
        const updatedMaterials = wf.materials.map((m) =>
          linkedMaterialIds.has(m.id)
            ? {
                ...m,
                stockStatus: 'ordered' as MaterialStockStatus,
                linkedOcId: newOc.id,
                linkedOcNumber: newOc.ocNumber,
                updatedBy: actor.name,
                updatedAt: now,
              }
            : m
        );

        set((prev) => ({
          purchaseOrders: [newOc, ...prev.purchaseOrders],
          projectWorkflows: {
            ...prev.projectWorkflows,
            [project.id]: {
              ...wf,
              materials: updatedMaterials,
            },
          },
        }));

        const itemsSummary = ocItems
          .map((i) => `${i.name} (${i.quantityOrdered} ${i.unit})`)
          .join(', ');

        get().addProjectChatMessage(
          project.id,
          {
            tag: 'oc_emitida',
            isSystemEvent: true,
            relatedOcNumber: ocNumber,
            content: `${ocNumber} emitida a ${newOc.supplierName}${newOc.expectedDeliveryDate ? ` (entrega est. ${newOc.expectedDeliveryDate})` : ''}: ${itemsSummary}. Bodega ya puede visualizar y recepcionar esta orden.`,
          },
          actor
        );

        return newOc;
      },

      receivePurchaseOrderInWarehouse: (ocId, receivedByItemId, warehouseReceiptNotes, actor) => {
        const state = get();
        const targetOc = state.purchaseOrders.find((o) => o.id === ocId);
        if (!targetOc) return;

        const now = new Date().toISOString();
        const updatedOcItems = targetOc.items.map((it) => {
          const incomingQty =
            receivedByItemId[it.id] !== undefined
              ? Math.max(0, Number(receivedByItemId[it.id]))
              : it.quantityOrdered;
          return {
            ...it,
            quantityReceived: Math.min(it.quantityOrdered, incomingQty),
          };
        });

        const allFull = updatedOcItems.every((it) => it.quantityReceived >= it.quantityOrdered);
        const anyReceived = updatedOcItems.some((it) => it.quantityReceived > 0);
        const nextStatus: PurchaseOrderStatus = allFull
          ? 'received'
          : anyReceived
          ? 'partially_received'
          : targetOc.status;

        const updatedOc: UltraPurchaseOrder = {
          ...targetOc,
          status: nextStatus,
          items: updatedOcItems,
          receivedBy: actor.name,
          receivedAt: now,
          warehouseReceiptNotes: warehouseReceiptNotes.trim() || targetOc.warehouseReceiptNotes,
        };

        // Actualizar automáticamente stock del proyecto en Bodega + habilitar Taller si está 100% completo
        const existingWf = state.projectWorkflows[targetOc.projectId];
        let nextWorkflows = state.projectWorkflows;
        let projectReadyForWorkshop = false;

        if (existingWf) {
          const receivedByMatId = new Map<string, { rec: number; ord: number }>();
          updatedOcItems.forEach((it) => {
            if (it.materialItemId) {
              receivedByMatId.set(it.materialItemId, {
                rec: it.quantityReceived,
                ord: it.quantityOrdered,
              });
            }
          });

          const nextMaterials = existingWf.materials.map((m) => {
            const match = receivedByMatId.get(m.id);
            if (!match) return m;
            const prevReceivedOnOc =
              targetOc.items.find((oldIt) => oldIt.materialItemId === m.id)?.quantityReceived || 0;
            const delta = Math.max(0, match.rec - prevReceivedOnOc);
            const newStock = Math.min(m.quantityRequired, m.quantityInStock + delta);
            const isComplete = newStock >= m.quantityRequired || match.rec >= match.ord;
            return {
              ...m,
              quantityInStock: isComplete ? m.quantityRequired : newStock,
              stockStatus: (isComplete
                ? 'received'
                : newStock > 0
                ? 'partial'
                : 'ordered') as MaterialStockStatus,
              updatedBy: actor.name,
              updatedAt: now,
              notes: warehouseReceiptNotes.trim() || m.notes,
            };
          });

          projectReadyForWorkshop =
            nextMaterials.length > 0 &&
            nextMaterials.every(
              (m) => m.stockStatus === 'available' || m.stockStatus === 'received'
            );

          nextWorkflows = {
            ...state.projectWorkflows,
            [targetOc.projectId]: {
              ...existingWf,
              materials: nextMaterials,
              workshopStage:
                projectReadyForWorkshop && existingWf.workshopStage === 'waiting_materials'
                  ? 'queued'
                  : existingWf.workshopStage,
            },
          };
        }

        set((prev) => ({
          purchaseOrders: prev.purchaseOrders.map((o) => (o.id === ocId ? updatedOc : o)),
          projectWorkflows: nextWorkflows,
        }));

        const recSummary = updatedOcItems
          .map((i) => `${i.name}: ${i.quantityReceived}/${i.quantityOrdered} ${i.unit}`)
          .join(', ');

        get().addProjectChatMessage(
          targetOc.projectId,
          {
            tag: 'recepcion_bodega',
            isSystemEvent: true,
            relatedOcNumber: targetOc.ocNumber,
            content: `Bodega registró recepción ${allFull ? 'COMPLETA' : 'PARCIAL'} de ${targetOc.ocNumber} (${targetOc.supplierName}) — ${recSummary}.${warehouseReceiptNotes.trim() ? ` Obs: ${warehouseReceiptNotes.trim()}` : ''}${projectReadyForWorkshop ? ' Todos los materiales del proyecto están completos: Taller habilitado.' : ''}`,
          },
          actor
        );
      },

      addProjectChatMessage: (projectId, payload, actor) => {
        const text = payload.content.trim();
        if (!text) return;

        const msg: ProjectChatMessage = {
          id: `pchat-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          projectId,
          authorName: actor.name || 'Usuario Equipo',
          authorEmail: actor.email || '',
          authorRole: actor.role,
          tag: payload.tag || 'comentario',
          content: text,
          createdAt: new Date().toISOString(),
          isSystemEvent: payload.isSystemEvent,
          relatedOcNumber: payload.relatedOcNumber,
        };

        set((prev) => ({
          chatMessagesByProject: {
            ...prev.chatMessagesByProject,
            [projectId]: [...(prev.chatMessagesByProject[projectId] || []), msg],
          },
        }));
      },

      setCompanySupplyOverride: (tenantKey, supplyId, updates) => {
        const cleanKey = (tenantKey || '').trim().toLowerCase();
        if (!cleanKey || !supplyId) return;
        set((prev) => {
          const tenantMap = prev.companySupplyOverridesByTenant[cleanKey] || {};
          return {
            companySupplyOverridesByTenant: {
              ...prev.companySupplyOverridesByTenant,
              [cleanKey]: {
                ...tenantMap,
                [supplyId]: {
                  ...(tenantMap[supplyId] || {}),
                  ...updates,
                },
              },
            },
          };
        });
      },

      addCompanyCustomSupply: (tenantKey, supplyData) => {
        const cleanKey = (tenantKey || 'ultra_default').trim().toLowerCase();
        const newItem: SupplyItem = {
          ...supplyData,
          id: `ultra-sup-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          providerId: cleanKey,
        };
        set((prev) => ({
          companyCustomSuppliesByTenant: {
            ...prev.companyCustomSuppliesByTenant,
            [cleanKey]: [newItem, ...(prev.companyCustomSuppliesByTenant[cleanKey] || [])],
          },
        }));
        return newItem;
      },

      updateCompanyCustomSupply: (tenantKey, supplyId, updates) => {
        const cleanKey = (tenantKey || '').trim().toLowerCase();
        if (!cleanKey || !supplyId) return;
        set((prev) => ({
          companyCustomSuppliesByTenant: {
            ...prev.companyCustomSuppliesByTenant,
            [cleanKey]: (prev.companyCustomSuppliesByTenant[cleanKey] || []).map((s) =>
              s.id === supplyId ? { ...s, ...updates } : s
            ),
          },
        }));
      },

      deleteCompanyCustomSupply: (tenantKey, supplyId) => {
        const cleanKey = (tenantKey || '').trim().toLowerCase();
        if (!cleanKey || !supplyId) return;
        set((prev) => ({
          companyCustomSuppliesByTenant: {
            ...prev.companyCustomSuppliesByTenant,
            [cleanKey]: (prev.companyCustomSuppliesByTenant[cleanKey] || []).filter(
              (s) => s.id !== supplyId
            ),
          },
        }));
      },

      resetCompanySupplyOverrides: (tenantKey) => {
        const cleanKey = (tenantKey || '').trim().toLowerCase();
        if (!cleanKey) return;
        set((prev) => {
          const next = { ...prev.companySupplyOverridesByTenant };
          delete next[cleanKey];
          return { companySupplyOverridesByTenant: next };
        });
      },

      addCompanyTexture: (tenantKey, textureData) => {
        const cleanKey = (tenantKey || 'ultra_default').trim().toLowerCase();
        const newTex: CustomTextureItem = {
          ...textureData,
          id: `ultra-tex-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          providerId: cleanKey,
          approvalStatus: 'approved',
          createdAt: new Date().toISOString(),
        };
        set((prev) => ({
          companyTexturesByTenant: {
            ...prev.companyTexturesByTenant,
            [cleanKey]: [newTex, ...(prev.companyTexturesByTenant[cleanKey] || [])],
          },
        }));
        return newTex;
      },

      updateCompanyTexture: (tenantKey, textureId, updates) => {
        const cleanKey = (tenantKey || '').trim().toLowerCase();
        if (!cleanKey || !textureId) return;
        set((prev) => ({
          companyTexturesByTenant: {
            ...prev.companyTexturesByTenant,
            [cleanKey]: (prev.companyTexturesByTenant[cleanKey] || []).map((t) =>
              t.id === textureId ? { ...t, ...updates } : t
            ),
          },
        }));
      },

      toggleCompanyTextureActive: (tenantKey, textureId) => {
        const cleanKey = (tenantKey || '').trim().toLowerCase();
        if (!cleanKey || !textureId) return;
        set((prev) => ({
          companyTexturesByTenant: {
            ...prev.companyTexturesByTenant,
            [cleanKey]: (prev.companyTexturesByTenant[cleanKey] || []).map((t) =>
              t.id === textureId ? { ...t, active: !t.active } : t
            ),
          },
        }));
      },

      deleteCompanyTexture: (tenantKey, textureId) => {
        const cleanKey = (tenantKey || '').trim().toLowerCase();
        if (!cleanKey || !textureId) return;
        set((prev) => ({
          companyTexturesByTenant: {
            ...prev.companyTexturesByTenant,
            [cleanKey]: (prev.companyTexturesByTenant[cleanKey] || []).filter(
              (t) => t.id !== textureId
            ),
          },
        }));
      },
    }),
    {
      name: 'arquify_ultra_team_v1',
    }
  )
);
