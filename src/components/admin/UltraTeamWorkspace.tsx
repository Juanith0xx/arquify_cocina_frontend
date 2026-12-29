import React, { useState, useEffect, useMemo } from 'react';
import {
  Crown,
  Users,
  Package,
  ShoppingCart,
  Wrench,
  Calendar,
  Briefcase,
  PencilRuler,
  MessageSquare,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Plus,
  Trash2,
  Eye,
  EyeOff,
  Key,
  Copy,
  Lock,
  Play,
  FileText,
  Truck,
  Check,
  X,
  ArrowRight,
  DollarSign,
  Palette,
} from 'lucide-react';
import { useAdminStore, ProjectItem } from '../../store/adminStore';
import {
  useUltraTeamStore,
  ActorIdentity,
  MaterialStockStatus,
  WorkshopStage,
  CrmStage,
  UltraPurchaseOrder,
} from '../../store/ultraTeamStore';
import {
  ULTRA_TEAM_ROLES,
  UltraTeamRole,
  UltraWorkspaceSectionId,
  getUltraRolePermissions,
} from '../../types/subscriptionPlans';
import { ProjectInternalChat } from './ProjectInternalChat';

interface UltraTeamWorkspaceProps {
  activeRole: UltraTeamRole;
  canSimulateRoles: boolean;
  tenantKey: string;
  companyName?: string;
  isPlatformSuperAdmin?: boolean;
  actorName: string;
  actorEmail: string;
  isLight?: boolean;
  onLoadProjectToModule: (
    route: 'kitchen' | 'closet' | 'special' | 'hpl-bathroom' | 'office' | 'chair'
  ) => void;
  onOpenSuppliesTab?: () => void;
  onOpenTexturesTab?: () => void;
}

const SECTION_LABELS: Record<
  UltraWorkspaceSectionId,
  { label: string; icon: React.ReactNode }
> = {
  team_hub: { label: 'Equipo & Roles', icon: <Crown size={14} /> },
  gantt_design: { label: 'Diseño & Gantt', icon: <Calendar size={14} /> },
  designer_projects: { label: 'Mis Diseños', icon: <PencilRuler size={14} /> },
  sales_crm: { label: 'Ventas & CRM', icon: <Briefcase size={14} /> },
  workshop_ops: { label: 'Taller & Planos', icon: <Wrench size={14} /> },
  procurement_oc: { label: 'Compras & OC', icon: <ShoppingCart size={14} /> },
  warehouse_stock: { label: 'Bodega & Stock', icon: <Package size={14} /> },
};

const WORKSHOP_STAGES: Array<{ id: WorkshopStage; label: string }> = [
  { id: 'waiting_materials', label: 'Esperando materiales' },
  { id: 'queued', label: 'En cola de corte' },
  { id: 'cutting', label: 'Corte CNC / Seccionadora' },
  { id: 'edgebanding', label: 'Enchapado de cantos' },
  { id: 'assembly', label: 'Armado y herrajes' },
  { id: 'quality_check', label: 'Control de calidad' },
  { id: 'ready_for_delivery', label: 'Listo para despacho' },
];

const CRM_STAGES: Array<{ id: CrmStage; label: string }> = [
  { id: 'lead', label: 'Prospecto' },
  { id: 'quoting', label: 'En cotización' },
  { id: 'waiting_design_vb', label: 'Esperando VB Diseño' },
  { id: 'sent_to_client', label: 'Enviada a cliente' },
  { id: 'closed_won', label: 'Venta cerrada (a producción)' },
  { id: 'closed_lost', label: 'Perdida / Descartada' },
];

export function UltraTeamWorkspace({
  activeRole,
  canSimulateRoles,
  tenantKey,
  companyName,
  isPlatformSuperAdmin = false,
  actorName,
  actorEmail,
  isLight = false,
  onLoadProjectToModule,
  onOpenSuppliesTab,
  onOpenTexturesTab,
}: UltraTeamWorkspaceProps) {
  const projects = useAdminStore((s) => s.projects);
  const {
    teamMembers,
    enabledRolesByTenant,
    previewRole,
    projectWorkflows,
    purchaseOrders,
    chatMessagesByProject,
    setPreviewRole,
    ensureOwnerInitialized,
    toggleRoleEnabled,
    addTeamMember,
    updateTeamMemberPassword,
    toggleTeamMemberActive,
    removeTeamMember,
    ensureProjectWorkflow,
    updateDesignVb,
    updateGanttSchedule,
    updateCrmInfo,
    updateWorkshopStage,
    updateMaterialStock,
    addCustomProjectMaterial,
    createPurchaseOrder,
    receivePurchaseOrderInWarehouse,
  } = useUltraTeamStore();

  const effectiveRole: UltraTeamRole =
    canSimulateRoles && previewRole ? previewRole : activeRole;
  const perms = getUltraRolePermissions(effectiveRole);

  const [activeSection, setActiveSection] = useState<UltraWorkspaceSectionId>(
    perms.defaultSection
  );
  const [selectedProjectId, setSelectedProjectId] = useState<string>('');
  const [chatProject, setChatProject] = useState<ProjectItem | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Team creation form (Superadmin / Dueño)
  const [newMemberName, setNewMemberName] = useState('');
  const [newMemberEmail, setNewMemberEmail] = useState('');
  const [newMemberPassword, setNewMemberPassword] = useState('');
  const [showNewMemberPassword, setShowNewMemberPassword] = useState(false);
  const [newMemberRole, setNewMemberRole] = useState<UltraTeamRole>('jefe_diseno');
  const [memberFormError, setMemberFormError] = useState<string | null>(null);
  const [editingPasswordMemberId, setEditingPasswordMemberId] = useState<string | null>(null);
  const [editingPasswordValue, setEditingPasswordValue] = useState('');
  const [revealedPasswordIds, setRevealedPasswordIds] = useState<Record<string, boolean>>({});

  // Warehouse: add custom material + OC reception drawer
  const [showAddMat, setShowAddMat] = useState(false);
  const [matCode, setMatCode] = useState('');
  const [matName, setMatName] = useState('');
  const [matSpec, setMatSpec] = useState('');
  const [matQty, setMatQty] = useState(1);
  const [matUnit, setMatUnit] = useState('Unid.');
  const [matCategory, setMatCategory] = useState<'tablero' | 'herraje' | 'cubierta' | 'insumo'>('insumo');

  const [receivingOc, setReceivingOc] = useState<UltraPurchaseOrder | null>(null);
  const [receiveQuantities, setReceiveQuantities] = useState<Record<string, number>>({});
  const [receiveNotes, setReceiveNotes] = useState('');

  // Procurement (Compras): OC builder
  const [ocProjectId, setOcProjectId] = useState('');
  const [ocSupplier, setOcSupplier] = useState('');
  const [ocExpectedDate, setOcExpectedDate] = useState('');
  const [ocNotes, setOcNotes] = useState('');
  const [ocDraftItems, setOcDraftItems] = useState<
    Array<{
      materialItemId?: string;
      code: string;
      name: string;
      unit: string;
      quantityOrdered: number;
      unitCostClp: number;
    }>
  >([]);

  // Notes inputs for Design VB / Workshop
  const [inlineNotesByProject, setInlineNotesByProject] = useState<Record<string, string>>({});

  const cleanTenantKey = (tenantKey || actorEmail || 'ultra_default').trim().toLowerCase();

  const tenantMembers = useMemo(
    () => teamMembers.filter((m) => m.tenantKey === cleanTenantKey),
    [teamMembers, cleanTenantKey]
  );

  // Correos pertenecientes a esta empresa Ultra (dueño + miembros del equipo)
  const companyMemberEmails = useMemo(() => {
    const emails = new Set<string>();
    if (actorEmail) emails.add(actorEmail.trim().toLowerCase());
    tenantMembers.forEach((m) => {
      if (m.email) emails.add(m.email.trim().toLowerCase());
    });
    return emails;
  }, [actorEmail, tenantMembers]);

  // Aislamiento estricto por empresa Ultra: solo Platform Super Mega Admin ve todos los proyectos
  const companyProjects = useMemo(() => {
    if (isPlatformSuperAdmin) return projects;
    return projects.filter((p) => {
      const projTenant = (p.tenantId || '').trim().toLowerCase();
      if (projTenant && projTenant === cleanTenantKey) return true;
      if (projTenant && projTenant !== cleanTenantKey) return false;
      const projEmail = (p.userEmail || '').trim().toLowerCase();
      return Boolean(projEmail && companyMemberEmails.has(projEmail));
    });
  }, [projects, isPlatformSuperAdmin, cleanTenantKey, companyMemberEmails]);

  const companyProjectIds = useMemo(
    () => new Set(companyProjects.map((p) => p.id)),
    [companyProjects]
  );

  // Órdenes de compra aisladas por empresa Ultra
  const companyPurchaseOrders = useMemo(() => {
    if (isPlatformSuperAdmin) return purchaseOrders;
    return purchaseOrders.filter((oc) => {
      const ocTenant = (oc.tenantKey || '').trim().toLowerCase();
      if (ocTenant) return ocTenant === cleanTenantKey;
      return companyProjectIds.has(oc.projectId);
    });
  }, [purchaseOrders, isPlatformSuperAdmin, cleanTenantKey, companyProjectIds]);

  useEffect(() => {
    if (activeRole === 'superadmin_dueno') {
      ensureOwnerInitialized(cleanTenantKey, actorName, actorEmail);
    }
  }, [activeRole, cleanTenantKey, actorName, actorEmail, ensureOwnerInitialized]);

  useEffect(() => {
    if (!perms.allowedSections.includes(activeSection)) {
      setActiveSection(perms.defaultSection);
    }
  }, [effectiveRole, perms, activeSection]);

  // Ensure workflows exist for visible company projects
  useEffect(() => {
    companyProjects.forEach((p) => {
      if (!projectWorkflows[p.id]?.materialsInitialized) {
        ensureProjectWorkflow(p);
      }
    });
  }, [companyProjects, projectWorkflows, ensureProjectWorkflow]);

  const showNotice = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 4000);
  };

  const actor: ActorIdentity = {
    name: actorName || 'Usuario Ultra',
    email: actorEmail || '',
    role: effectiveRole,
  };

  // Projects filtered strictly by role permissions (already isolated to companyProjects)
  const scopedProjects = useMemo(() => {
    if (perms.onlyOwnProjects) {
      const myEmail = (actorEmail || '').trim().toLowerCase();
      const myName = (actorName || '').trim().toLowerCase();
      const own = companyProjects.filter((p) => {
        const wf = projectWorkflows[p.id];
        return (
          (myEmail && p.userEmail?.toLowerCase() === myEmail) ||
          (myEmail && wf?.assignedDesignerEmail?.toLowerCase() === myEmail) ||
          (myName && wf?.assignedDesignerName?.toLowerCase() === myName)
        );
      });
      return own;
    }
    if (perms.onlyProductionProjects) {
      return companyProjects.filter((p) => {
        const wf = projectWorkflows[p.id];
        return (
          p.status === 'sold' ||
          p.status === 'in_production' ||
          wf?.crmStage === 'closed_won' ||
          wf?.designVbStatus === 'approved'
        );
      });
    }
    return companyProjects;
  }, [companyProjects, projectWorkflows, perms, actorEmail, actorName]);

  useEffect(() => {
    if (!selectedProjectId && scopedProjects.length > 0) {
      setSelectedProjectId(scopedProjects[0].id);
    } else if (
      selectedProjectId &&
      scopedProjects.length > 0 &&
      !scopedProjects.some((p) => p.id === selectedProjectId)
    ) {
      setSelectedProjectId(scopedProjects[0].id);
    }
  }, [scopedProjects, selectedProjectId]);

  const selectedProject =
    scopedProjects.find((p) => p.id === selectedProjectId) || scopedProjects[0] || null;
  const selectedWorkflow = selectedProject
    ? projectWorkflows[selectedProject.id]
    : undefined;

  const tenantEnabledRoles = enabledRolesByTenant[cleanTenantKey] || {
    superadmin_dueno: true,
    jefe_taller: false,
    jefe_diseno: false,
    administrativo_compras: false,
    bodega: false,
    disenador: false,
    vendedores: false,
  };

  // Missing materials queue across company projects (Bodega -> Compras connection)
  const missingMaterialsQueue = useMemo(() => {
    const rows: Array<{
      project: ProjectItem;
      materialId: string;
      code: string;
      name: string;
      spec: string;
      unit: string;
      missingQty: number;
      stockStatus: MaterialStockStatus;
    }> = [];

    companyProjects.forEach((p) => {
      const wf = projectWorkflows[p.id];
      if (!wf) return;
      wf.materials.forEach((m) => {
        if (m.stockStatus === 'missing' || m.stockStatus === 'partial') {
          rows.push({
            project: p,
            materialId: m.id,
            code: m.code,
            name: m.name,
            spec: m.spec,
            unit: m.unit,
            missingQty: Math.max(1, m.quantityRequired - m.quantityInStock),
            stockStatus: m.stockStatus,
          });
        }
      });
    });

    return rows;
  }, [companyProjects, projectWorkflows]);

  const pendingIncomingOcs = companyPurchaseOrders.filter(
    (oc) => oc.status === 'issued' || oc.status === 'partially_received'
  );

  const openChatForProject = (proj: ProjectItem) => {
    setChatProject(proj);
  };

  const handleOpenReceiveModal = (oc: UltraPurchaseOrder) => {
    const initQty: Record<string, number> = {};
    oc.items.forEach((it) => {
      initQty[it.id] = it.quantityOrdered;
    });
    setReceiveQuantities(initQty);
    setReceiveNotes(oc.warehouseReceiptNotes || '');
    setReceivingOc(oc);
  };

  const handleConfirmWarehouseReceipt = (e: React.FormEvent) => {
    e.preventDefault();
    if (!receivingOc) return;
    receivePurchaseOrderInWarehouse(receivingOc.id, receiveQuantities, receiveNotes, actor);
    showNotice(
      `Recepción de ${receivingOc.ocNumber} confirmada en Bodega. Stock del proyecto y chat actualizados automáticamente.`
    );
    setReceivingOc(null);
  };

  const handlePrefillOcFromMissing = (project: ProjectItem) => {
    const wf = projectWorkflows[project.id];
    if (!wf) return;
    const missing = wf.materials.filter(
      (m) => m.stockStatus === 'missing' || m.stockStatus === 'partial'
    );
    setOcProjectId(project.id);
    setOcDraftItems(
      missing.map((m) => ({
        materialItemId: m.id,
        code: m.code,
        name: m.name,
        unit: m.unit,
        quantityOrdered: Math.max(1, m.quantityRequired - m.quantityInStock),
        unitCostClp: m.category === 'tablero' ? 38000 : m.category === 'herraje' ? 3500 : 12000,
      }))
    );
    showNotice(
      `Se cargaron ${missing.length} ítems faltantes de "${project.name}" en el generador de OC.`
    );
  };

  const handleEmitPurchaseOrder = (e: React.FormEvent) => {
    e.preventDefault();
    const targetProj = companyProjects.find((p) => p.id === ocProjectId);
    if (!targetProj || ocDraftItems.length === 0) return;

    const created = createPurchaseOrder(
      targetProj,
      {
        tenantKey: cleanTenantKey,
        supplierName: ocSupplier || 'Proveedor Principal',
        expectedDeliveryDate: ocExpectedDate,
        notes: ocNotes,
        items: ocDraftItems,
      },
      actor
    );
    setOcSupplier('');
    setOcExpectedDate('');
    setOcNotes('');
    setOcDraftItems([]);
    showNotice(
      `${created.ocNumber} emitida y enviada automáticamente a Bodega y al chat de "${targetProj.name}".`
    );
  };

  const handleAddMemberSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setMemberFormError(null);
    if (!newMemberName.trim() || !newMemberEmail.trim() || !newMemberPassword.trim()) {
      setMemberFormError('Completa nombre, correo y contraseña para crear el acceso.');
      return;
    }
    const res = addTeamMember(cleanTenantKey, {
      fullName: newMemberName,
      email: newMemberEmail,
      password: newMemberPassword,
      role: newMemberRole,
      companyName: companyName || actorName,
    });
    if (!res.success) {
      setMemberFormError(res.error || 'No se pudo agregar el miembro.');
      return;
    }
    const createdEmail = newMemberEmail.trim().toLowerCase();
    setNewMemberName('');
    setNewMemberEmail('');
    setNewMemberPassword('');
    setShowNewMemberPassword(false);
    showNotice(
      `Acceso creado para ${createdEmail}. Ya puede ingresar desde "Iniciar Sesión" con su correo y la contraseña asignada.`
    );
  };

  const handleSaveMemberPassword = (memberId: string) => {
    setMemberFormError(null);
    const res = updateTeamMemberPassword(memberId, editingPasswordValue);
    if (!res.success) {
      setMemberFormError(res.error || 'No se pudo actualizar la contraseña.');
      return;
    }
    setEditingPasswordMemberId(null);
    setEditingPasswordValue('');
    showNotice('Contraseña del miembro actualizada correctamente.');
  };

  const handleCopyMemberAccess = async (fullName: string, email: string, password?: string) => {
    if (!password) {
      showNotice('Este miembro aún no tiene contraseña asignada. Haz clic en "Asignar clave".');
      return;
    }
    const text = `Acceso Arquify (${companyName || actorName})\nUsuario: ${fullName}\nCorreo: ${email}\nContraseña: ${password}`;
    try {
      await navigator.clipboard.writeText(text);
      showNotice(`Credenciales de ${email} copiadas al portapapeles.`);
    } catch {
      showNotice(`Correo: ${email} · Contraseña: ${password}`);
    }
  };

  const cardBg = isLight
    ? 'bg-white border-zinc-200 text-zinc-900 shadow-sm'
    : 'bg-zinc-900/75 border-zinc-800 text-slate-100';
  const subCardBg = isLight
    ? 'bg-zinc-50 border-zinc-200'
    : 'bg-zinc-950/70 border-zinc-800/90';

  const getMaterialStats = (projectId: string) => {
    const wf = projectWorkflows[projectId];
    if (!wf || wf.materials.length === 0) {
      return { total: 0, ready: 0, missing: 0, ordered: 0 };
    }
    const total = wf.materials.length;
    const ready = wf.materials.filter(
      (m) => m.stockStatus === 'available' || m.stockStatus === 'received'
    ).length;
    const missing = wf.materials.filter(
      (m) => m.stockStatus === 'missing' || m.stockStatus === 'partial'
    ).length;
    const ordered = wf.materials.filter((m) => m.stockStatus === 'ordered').length;
    return { total, ready, missing, ordered };
  };

  return (
    <div className="space-y-5">
      {/* Toast */}
      {toast && (
        <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-xs font-bold flex items-center gap-2">
          <CheckCircle2 size={15} className="shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      {/* Role Context Header + Preview Bar (only for Superadmin / Dueño) */}
      <div className={`rounded-2xl border p-4 sm:p-5 space-y-3 ${cardBg}`}>
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-extrabold uppercase tracking-wider border ${perms.badgeClass}`}
              >
                <Crown size={12} />
                <span>Perfil activo: {perms.shortLabel}</span>
              </span>
              {!isPlatformSuperAdmin && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-zinc-800/80 text-zinc-200 border border-zinc-700">
                  <Lock size={11} className="text-violet-400" />
                  Empresa aislada: {companyName || cleanTenantKey}
                </span>
              )}
              {canSimulateRoles && previewRole && (
                <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-500/15 text-amber-300 border border-amber-500/35">
                  Modo vista previa de perfil
                </span>
              )}
            </div>
            <p className={`text-xs ${isLight ? 'text-zinc-600' : 'text-slate-400'}`}>
              {perms.summary}
            </p>
          </div>

          {/* Section Switcher (only shows sections allowed for active role) */}
          {perms.allowedSections.length > 1 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {perms.allowedSections.map((sec) => {
                const isActive = activeSection === sec;
                return (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => setActiveSection(sec)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer border ${
                      isActive
                        ? 'bg-violet-600 text-white border-violet-500 shadow-md shadow-violet-500/20'
                        : isLight
                        ? 'bg-zinc-100 hover:bg-zinc-200 text-zinc-700 border-zinc-200'
                        : 'bg-zinc-950 hover:bg-zinc-800 text-zinc-300 border-zinc-800'
                    }`}
                  >
                    {SECTION_LABELS[sec].icon}
                    <span>{SECTION_LABELS[sec].label}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Simulador de perfiles exclusivo para Superadministrador / Dueño */}
        {canSimulateRoles && (
          <div
            className={`pt-3 border-t flex flex-wrap items-center gap-1.5 ${
              isLight ? 'border-zinc-200' : 'border-zinc-800/80'
            }`}
          >
            <span
              className={`text-[10px] font-extrabold uppercase tracking-wider flex items-center gap-1 mr-1 ${
                isLight ? 'text-zinc-500' : 'text-zinc-400'
              }`}
            >
              <Eye size={11} className="text-violet-400" />
              Probar vista de perfil:
            </span>
            {ULTRA_TEAM_ROLES.map((r) => {
              const isSelected = effectiveRole === r.id;
              const isEnabled = r.id === 'superadmin_dueno' || tenantEnabledRoles[r.id];
              return (
                <button
                  key={r.id}
                  type="button"
                  onClick={() =>
                    setPreviewRole(r.id === activeRole ? null : r.id)
                  }
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer border flex items-center gap-1 ${
                    isSelected
                      ? 'bg-violet-600 text-white border-violet-400'
                      : isEnabled
                      ? isLight
                        ? 'bg-zinc-100 hover:bg-zinc-200 text-zinc-700 border-zinc-200'
                        : 'bg-zinc-950 hover:bg-zinc-800 text-zinc-300 border-zinc-800'
                      : isLight
                      ? 'bg-zinc-50 text-zinc-400 border-zinc-200 opacity-70 hover:opacity-100'
                      : 'bg-zinc-950/50 text-zinc-500 border-zinc-800/60 opacity-70 hover:opacity-100'
                  }`}
                  title={
                    isEnabled
                      ? `Ver exactamente lo que ve ${r.label}`
                      : `Perfil apagado en el equipo (clic para previsualizar)`
                  }
                >
                  {!isEnabled && <Lock size={9} />}
                  <span>{getUltraRolePermissions(r.id).shortLabel}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* =================================================================== */}
      {/* 1. SUPERADMIN / DUEÑO: EQUIPO & ACTIVACIÓN DE PERFILES              */}
      {/* =================================================================== */}
      {activeSection === 'team_hub' && perms.canManageTeam && (
        <div className="space-y-5">
          {/* KPIs Conectados */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className={`p-4 rounded-2xl border ${cardBg}`}>
              <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                Perfiles activos
              </div>
              <div className="text-2xl font-extrabold mt-1 text-violet-400">
                {
                  ULTRA_TEAM_ROLES.filter(
                    (r) => r.id === 'superadmin_dueno' || tenantEnabledRoles[r.id]
                  ).length
                }{' '}
                / 7
              </div>
              <div className="text-[11px] text-zinc-500 mt-0.5">
                Parte solo Superadministrador
              </div>
            </div>
            <div className={`p-4 rounded-2xl border ${cardBg}`}>
              <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                Faltantes en Bodega
              </div>
              <div className="text-2xl font-extrabold mt-1 text-red-400">
                {missingMaterialsQueue.length}
              </div>
              <div className="text-[11px] text-zinc-500 mt-0.5">
                En cola para Compras
              </div>
            </div>
            <div className={`p-4 rounded-2xl border ${cardBg}`}>
              <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                OCs en Tránsito
              </div>
              <div className="text-2xl font-extrabold mt-1 text-indigo-400">
                {pendingIncomingOcs.length}
              </div>
              <div className="text-[11px] text-zinc-500 mt-0.5">
                Esperando recepción Bodega
              </div>
            </div>
            <div className={`p-4 rounded-2xl border ${cardBg}`}>
              <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                Proyectos Activos
              </div>
              <div className="text-2xl font-extrabold mt-1 text-emerald-400">
                {companyProjects.length}
              </div>
              <div className="text-[11px] text-zinc-500 mt-0.5">
                Con chat interno conectado
              </div>
            </div>
          </div>

          {/* Control de encendido/apagado de los 7 perfiles */}
          <div className={`rounded-2xl border p-5 space-y-4 ${cardBg}`}>
            <div>
              <h3 className="text-sm font-extrabold flex items-center gap-2">
                <Users size={16} className="text-violet-400" />
                <span>Activación de los 7 Perfiles de Equipo Ultra</span>
              </h3>
              <p className={`text-xs mt-0.5 ${isLight ? 'text-zinc-500' : 'text-zinc-400'}`}>
                Por defecto el Plan Ultra inicia solo con <strong>Superadministrador / dueño</strong> activo. Enciende los perfiles que necesites habilitar para tu operación.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
              {ULTRA_TEAM_ROLES.map((r) => {
                const isOwner = r.id === 'superadmin_dueno';
                const isOn = isOwner || Boolean(tenantEnabledRoles[r.id]);
                const rolePerm = getUltraRolePermissions(r.id);
                const membersCount = tenantMembers.filter(
                  (m) => m.role === r.id && m.isActive
                ).length;

                return (
                  <div
                    key={r.id}
                    className={`p-3.5 rounded-xl border transition-all flex flex-col justify-between gap-3 ${
                      isOn
                        ? isLight
                          ? 'bg-violet-50/50 border-violet-300'
                          : 'bg-violet-950/20 border-violet-500/40'
                        : `${subCardBg} opacity-70`
                    }`}
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="font-bold text-xs flex items-center gap-1.5">
                          {isOwner ? (
                            <Crown size={13} className="text-violet-400 shrink-0" />
                          ) : isOn ? (
                            <CheckCircle2 size={13} className="text-emerald-400 shrink-0" />
                          ) : (
                            <Lock size={13} className="text-zinc-500 shrink-0" />
                          )}
                          <span>{r.label}</span>
                        </div>
                        <button
                          type="button"
                          disabled={isOwner}
                          onClick={() => toggleRoleEnabled(cleanTenantKey, r.id, !isOn)}
                          className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider border transition-colors ${
                            isOwner
                              ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40 cursor-default'
                              : isOn
                              ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40 hover:bg-red-500/20 hover:text-red-300 hover:border-red-500/40 cursor-pointer'
                              : 'bg-zinc-900 text-zinc-400 border-zinc-700 hover:bg-violet-600 hover:text-white hover:border-violet-500 cursor-pointer'
                          }`}
                        >
                          {isOwner ? 'Siempre activo' : isOn ? 'Activo' : 'Apagado · Activar'}
                        </button>
                      </div>
                      <p className={`text-[11px] leading-snug ${isLight ? 'text-zinc-600' : 'text-zinc-400'}`}>
                        {rolePerm.summary}
                      </p>
                    </div>
                    <div className="flex items-center justify-between text-[10px] pt-2 border-t border-zinc-800/40">
                      <span className="text-zinc-500 font-semibold">
                        {membersCount} {membersCount === 1 ? 'miembro asignado' : 'miembros asignados'}
                      </span>
                      <button
                        type="button"
                        onClick={() => setPreviewRole(r.id === activeRole ? null : r.id)}
                        className="text-violet-400 hover:text-violet-300 font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <Eye size={11} /> Ver vista
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Asignar miembros del equipo */}
          <div className={`rounded-2xl border p-5 space-y-4 ${cardBg}`}>
            <div>
              <h3 className="text-sm font-extrabold flex items-center gap-2">
                <Plus size={16} className="text-orange-500" />
                <span>Miembros del Equipo Ultra</span>
              </h3>
              <p className={`text-xs mt-0.5 ${isLight ? 'text-zinc-500' : 'text-zinc-400'}`}>
                Crea las credenciales de acceso para tu equipo. Cada miembro ingresará en <strong>Iniciar Sesión</strong> usando su correo y la contraseña que tú le asignes aquí.
              </p>
            </div>

            {memberFormError && (
              <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/35 text-red-400 text-xs font-semibold flex items-center gap-2">
                <AlertTriangle size={14} className="shrink-0" />
                <span>{memberFormError}</span>
              </div>
            )}

            <form
              onSubmit={handleAddMemberSubmit}
              className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-3"
            >
              <input
                type="text"
                required
                value={newMemberName}
                onChange={(e) => setNewMemberName(e.target.value)}
                placeholder="Nombre completo (ej. Carlos Soto)"
                className={`px-3 py-2 rounded-xl border text-xs outline-none focus:border-violet-500 ${
                  isLight ? 'bg-white border-zinc-300 text-zinc-900' : 'bg-zinc-950 border-zinc-700 text-white'
                }`}
              />
              <input
                type="email"
                required
                value={newMemberEmail}
                onChange={(e) => setNewMemberEmail(e.target.value)}
                placeholder="correo@empresa.cl"
                className={`px-3 py-2 rounded-xl border text-xs outline-none focus:border-violet-500 ${
                  isLight ? 'bg-white border-zinc-300 text-zinc-900' : 'bg-zinc-950 border-zinc-700 text-white'
                }`}
              />
              <div className="relative">
                <input
                  type={showNewMemberPassword ? 'text' : 'password'}
                  required
                  minLength={4}
                  value={newMemberPassword}
                  onChange={(e) => setNewMemberPassword(e.target.value)}
                  placeholder="Contraseña asignada (mín. 4)"
                  className={`w-full pl-3 pr-8 py-2 rounded-xl border text-xs font-mono outline-none focus:border-violet-500 ${
                    isLight ? 'bg-white border-zinc-300 text-zinc-900' : 'bg-zinc-950 border-zinc-700 text-white'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setShowNewMemberPassword((v) => !v)}
                  className={`absolute inset-y-0 right-2 flex items-center cursor-pointer ${
                    isLight ? 'text-zinc-400 hover:text-zinc-700' : 'text-zinc-500 hover:text-zinc-200'
                  }`}
                  title={showNewMemberPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                >
                  {showNewMemberPassword ? <EyeOff size={13} /> : <Eye size={13} />}
                </button>
              </div>
              <select
                value={newMemberRole}
                onChange={(e) => setNewMemberRole(e.target.value as UltraTeamRole)}
                className={`px-3 py-2 rounded-xl border text-xs font-semibold outline-none focus:border-violet-500 cursor-pointer ${
                  isLight ? 'bg-white border-zinc-300 text-zinc-900' : 'bg-zinc-950 border-zinc-700 text-white'
                }`}
              >
                {ULTRA_TEAM_ROLES.filter((r) => r.id !== 'superadmin_dueno').map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.label}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Plus size={14} /> Agregar y Activar
              </button>
            </form>

            <div className="space-y-2">
              {tenantMembers.map((m) => {
                const rp = getUltraRolePermissions(m.role);
                const isOwner = m.role === 'superadmin_dueno';
                const isEditingPass = editingPasswordMemberId === m.id;
                const isRevealed = Boolean(revealedPasswordIds[m.id]);
                const hasPassword = Boolean(m.password && m.password.trim().length >= 4);
                return (
                  <div
                    key={m.id}
                    className={`p-3 rounded-xl border flex flex-col gap-2.5 ${subCardBg}`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <div>
                          <div className="text-xs font-bold flex flex-wrap items-center gap-2">
                            <span>{m.fullName}</span>
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-bold border ${rp.badgeClass}`}
                            >
                              {rp.shortLabel}
                            </span>
                            {!isOwner && (
                              <span
                                className={`px-2 py-0.5 rounded text-[10px] font-bold border inline-flex items-center gap-1 ${
                                  hasPassword
                                    ? isLight
                                      ? 'bg-emerald-50 text-emerald-700 border-emerald-300'
                                      : 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
                                    : isLight
                                    ? 'bg-amber-50 text-amber-700 border-amber-300'
                                    : 'bg-amber-500/15 text-amber-300 border-amber-500/35'
                                }`}
                              >
                                <Key size={10} />
                                {hasPassword ? 'Acceso habilitado' : 'Sin clave asignada'}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-zinc-500 flex flex-wrap items-center gap-2 mt-0.5">
                            <span>{m.email}</span>
                            {!isOwner && hasPassword && (
                              <span className="inline-flex items-center gap-1 font-mono text-[10px]">
                                <span>· Clave:</span>
                                <strong>{isRevealed ? m.password : '••••••'}</strong>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setRevealedPasswordIds((prev) => ({
                                      ...prev,
                                      [m.id]: !prev[m.id],
                                    }))
                                  }
                                  className="text-violet-500 hover:text-violet-400 cursor-pointer ml-0.5"
                                  title={isRevealed ? 'Ocultar clave' : 'Ver clave'}
                                >
                                  {isRevealed ? <EyeOff size={11} /> : <Eye size={11} />}
                                </button>
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                      {!isOwner && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          {hasPassword && (
                            <button
                              type="button"
                              onClick={() => handleCopyMemberAccess(m.fullName, m.email, m.password)}
                              className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border flex items-center gap-1 cursor-pointer ${
                                isLight
                                  ? 'bg-white hover:bg-zinc-100 text-zinc-700 border-zinc-300'
                                  : 'bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border-zinc-700'
                              }`}
                              title="Copiar correo y contraseña para compartir"
                            >
                              <Copy size={11} /> Copiar acceso
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setMemberFormError(null);
                              if (isEditingPass) {
                                setEditingPasswordMemberId(null);
                                setEditingPasswordValue('');
                              } else {
                                setEditingPasswordMemberId(m.id);
                                setEditingPasswordValue(m.password || '');
                              }
                            }}
                            className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border flex items-center gap-1 cursor-pointer ${
                              isLight
                                ? 'bg-violet-50 hover:bg-violet-100 text-violet-700 border-violet-300'
                                : 'bg-violet-500/15 hover:bg-violet-500/25 text-violet-300 border-violet-500/35'
                            }`}
                          >
                            <Key size={11} /> {hasPassword ? 'Cambiar clave' : 'Asignar clave'}
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleTeamMemberActive(m.id)}
                            className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border cursor-pointer ${
                              m.isActive
                                ? isLight
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-300'
                                  : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                                : isLight
                                ? 'bg-zinc-200 text-zinc-600 border-zinc-300'
                                : 'bg-zinc-800 text-zinc-400 border-zinc-700'
                            }`}
                          >
                            {m.isActive ? 'Activo' : 'Suspendido'}
                          </button>
                          <button
                            type="button"
                            onClick={() => removeTeamMember(m.id)}
                            className="p-1.5 rounded-lg text-zinc-400 hover:text-red-400 hover:bg-red-500/10 cursor-pointer"
                            title="Eliminar miembro"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      )}
                    </div>

                    {!isOwner && isEditingPass && (
                      <div
                        className={`pt-2.5 border-t flex flex-wrap items-center gap-2 ${
                          isLight ? 'border-zinc-200' : 'border-zinc-800'
                        }`}
                      >
                        <input
                          type="text"
                          value={editingPasswordValue}
                          onChange={(e) => setEditingPasswordValue(e.target.value)}
                          placeholder="Nueva contraseña (mín. 4 caracteres)"
                          className={`flex-1 min-w-[180px] px-3 py-1.5 rounded-lg border text-xs font-mono outline-none focus:border-violet-500 ${
                            isLight ? 'bg-white border-zinc-300 text-zinc-900' : 'bg-zinc-950 border-zinc-700 text-white'
                          }`}
                        />
                        <button
                          type="button"
                          onClick={() => handleSaveMemberPassword(m.id)}
                          className="px-3 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <Check size={12} /> Guardar clave
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingPasswordMemberId(null);
                            setEditingPasswordValue('');
                          }}
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                            isLight ? 'text-zinc-600 hover:bg-zinc-200' : 'text-zinc-400 hover:bg-zinc-800'
                          }`}
                        >
                          Cancelar
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* 2. BODEGA: STOCK POR PROYECTO + RECEPCIÓN CONECTADA DE OC           */}
      {/*    (CERO PRECIOS, CERO MÁRGENES, CERO CRM, CERO 3D)                 */}
      {/* =================================================================== */}
      {activeSection === 'warehouse_stock' && (
        <div className="space-y-5">
          {/* Bloque A: Órdenes de Compra (OC) emitidas por Compras esperando recepción */}
          <div className={`rounded-2xl border p-5 space-y-3 ${cardBg}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-extrabold flex items-center gap-2">
                  <Truck size={16} className="text-emerald-400" />
                  <span>Órdenes de Compra (OC) por Recibir en Bodega</span>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-indigo-500/20 text-indigo-300 border border-indigo-500/35">
                    {pendingIncomingOcs.length} pendientes
                  </span>
                </h3>
                <p className={`text-xs mt-0.5 ${isLight ? 'text-zinc-500' : 'text-zinc-400'}`}>
                  Cuando Compras emite una OC, aparece aquí automáticamente (sin información financiera) para registrar su recepción y actualizar el stock del proyecto.
                </p>
              </div>
            </div>

            {companyPurchaseOrders.length === 0 ? (
              <div className={`p-4 rounded-xl border text-xs text-zinc-500 ${subCardBg}`}>
                No hay Órdenes de Compra registradas aún. Cuando marques materiales como <strong>Faltantes</strong> abajo, Compras podrá emitir una OC y la verás aquí al instante.
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                {companyPurchaseOrders.map((oc) => {
                  const isDone = oc.status === 'received';
                  return (
                    <div
                      key={oc.id}
                      className={`p-4 rounded-xl border space-y-2.5 ${subCardBg}`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-mono font-extrabold text-indigo-400">
                              {oc.ocNumber}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                isDone
                                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                                  : oc.status === 'partially_received'
                                  ? 'bg-amber-500/15 text-amber-300 border-amber-500/35'
                                  : 'bg-indigo-500/15 text-indigo-300 border-indigo-500/35'
                              }`}
                            >
                              {isDone
                                ? 'Recibida en Bodega'
                                : oc.status === 'partially_received'
                                ? 'Recepción Parcial'
                                : 'En Tránsito · Por Recibir'}
                            </span>
                          </div>
                          <div className="text-xs font-bold mt-1">
                            Proyecto: {oc.projectName}
                          </div>
                          <div className="text-[11px] text-zinc-400">
                            Proveedor: <strong>{oc.supplierName}</strong>
                            {oc.expectedDeliveryDate
                              ? ` · Llegada est.: ${oc.expectedDeliveryDate}`
                              : ''}
                          </div>
                        </div>
                        {!isDone && perms.canReceivePurchaseOrders && (
                          <button
                            type="button"
                            onClick={() => handleOpenReceiveModal(oc)}
                            className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0"
                          >
                            <Check size={13} /> Recibir OC
                          </button>
                        )}
                      </div>

                      {/* Ítems de la OC (SIN costos CLP para Bodega) */}
                      <div className="space-y-1 pt-2 border-t border-zinc-800/60">
                        {oc.items.map((it) => (
                          <div
                            key={it.id}
                            className="flex items-center justify-between text-[11px]"
                          >
                            <span className="truncate pr-2">
                              <span className="font-mono text-zinc-500 mr-1.5">
                                {it.code}
                              </span>
                              {it.name}
                            </span>
                            <span className="font-mono font-bold shrink-0 text-emerald-400">
                              Recibido: {it.quantityReceived} / {it.quantityOrdered} {it.unit}
                            </span>
                          </div>
                        ))}
                      </div>

                      {oc.receivedBy && (
                        <div className="text-[10px] text-emerald-400/90 pt-1">
                          Recepcionado por {oc.receivedBy}{' '}
                          {oc.warehouseReceiptNotes ? `— "${oc.warehouseReceiptNotes}"` : ''}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Bloque B: Listado de Materiales por Proyecto */}
          <div className={`rounded-2xl border p-5 space-y-4 ${cardBg}`}>
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-extrabold flex items-center gap-2">
                  <Package size={16} className="text-emerald-400" />
                  <span>Listado de Materiales por Proyecto</span>
                </h3>
                <p className={`text-xs mt-0.5 ${isLight ? 'text-zinc-500' : 'text-zinc-400'}`}>
                  Indica qué hay en stock y qué falta. Todo ítem marcado como <strong>Falta</strong> o <strong>Parcial</strong> se envía de inmediato a Compras.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={selectedProject?.id || ''}
                  onChange={(e) => setSelectedProjectId(e.target.value)}
                  className={`px-3 py-2 rounded-xl border text-xs font-bold outline-none cursor-pointer ${
                    isLight ? 'bg-white border-zinc-300' : 'bg-zinc-950 border-zinc-700 text-white'
                  }`}
                >
                  {scopedProjects.map((p) => {
                    const st = getMaterialStats(p.id);
                    return (
                      <option key={p.id} value={p.id}>
                        {p.name} ({st.ready}/{st.total} listos)
                      </option>
                    );
                  })}
                </select>

                {selectedProject && (
                  <>
                    <button
                      type="button"
                      onClick={() => setShowAddMat((v) => !v)}
                      className={`px-3 py-2 rounded-xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                        isLight
                          ? 'bg-zinc-100 hover:bg-zinc-200 border-zinc-300'
                          : 'bg-zinc-800 hover:bg-zinc-700 border-zinc-700 text-white'
                      }`}
                    >
                      <Plus size={13} /> Agregar ítem
                    </button>
                    <button
                      type="button"
                      onClick={() => openChatForProject(selectedProject)}
                      className="px-3 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      <MessageSquare size={13} />
                      <span>
                        Chat ({(chatMessagesByProject[selectedProject.id] || []).length})
                      </span>
                    </button>
                  </>
                )}
              </div>
            </div>

            {showAddMat && selectedProject && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!matName.trim()) return;
                  addCustomProjectMaterial(
                    selectedProject,
                    {
                      code: matCode,
                      name: matName,
                      category: matCategory,
                      spec: matSpec,
                      quantityRequired: matQty,
                      unit: matUnit,
                    },
                    actor
                  );
                  setMatCode('');
                  setMatName('');
                  setMatSpec('');
                  setMatQty(1);
                  setShowAddMat(false);
                  showNotice('Material agregado y notificado a Compras como faltante.');
                }}
                className={`p-3.5 rounded-xl border grid grid-cols-1 md:grid-cols-6 gap-2 ${subCardBg}`}
              >
                <input
                  type="text"
                  value={matCode}
                  onChange={(e) => setMatCode(e.target.value)}
                  placeholder="Código"
                  className={`px-2.5 py-1.5 rounded-lg border text-xs ${
                    isLight ? 'bg-white border-zinc-300' : 'bg-zinc-900 border-zinc-700 text-white'
                  }`}
                />
                <input
                  type="text"
                  required
                  value={matName}
                  onChange={(e) => setMatName(e.target.value)}
                  placeholder="Nombre material *"
                  className={`md:col-span-2 px-2.5 py-1.5 rounded-lg border text-xs ${
                    isLight ? 'bg-white border-zinc-300' : 'bg-zinc-900 border-zinc-700 text-white'
                  }`}
                />
                <select
                  value={matCategory}
                  onChange={(e) => setMatCategory(e.target.value as any)}
                  className={`px-2.5 py-1.5 rounded-lg border text-xs ${
                    isLight ? 'bg-white border-zinc-300' : 'bg-zinc-900 border-zinc-700 text-white'
                  }`}
                >
                  <option value="tablero">Tablero</option>
                  <option value="herraje">Herraje</option>
                  <option value="cubierta">Cubierta</option>
                  <option value="insumo">Insumo</option>
                </select>
                <div className="flex gap-1">
                  <input
                    type="number"
                    min={1}
                    value={matQty}
                    onChange={(e) => setMatQty(Number(e.target.value) || 1)}
                    className={`w-16 px-2 py-1.5 rounded-lg border text-xs ${
                      isLight ? 'bg-white border-zinc-300' : 'bg-zinc-900 border-zinc-700 text-white'
                    }`}
                  />
                  <input
                    type="text"
                    value={matUnit}
                    onChange={(e) => setMatUnit(e.target.value)}
                    placeholder="Unid."
                    className={`flex-1 px-2 py-1.5 rounded-lg border text-xs ${
                      isLight ? 'bg-white border-zinc-300' : 'bg-zinc-900 border-zinc-700 text-white'
                    }`}
                  />
                </div>
                <button
                  type="submit"
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
                >
                  Guardar
                </button>
              </form>
            )}

            {!selectedProject || !selectedWorkflow ? (
              <div className={`p-8 text-center rounded-xl border text-xs text-zinc-500 ${subCardBg}`}>
                No hay proyectos guardados para revisar materiales.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-zinc-800/50">
                <table className="w-full text-left text-xs">
                  <thead
                    className={`text-[10px] font-bold uppercase tracking-wider border-b ${
                      isLight
                        ? 'bg-zinc-100 text-zinc-600 border-zinc-200'
                        : 'bg-zinc-950 text-zinc-400 border-zinc-800'
                    }`}
                  >
                    <tr>
                      <th className="py-2.5 px-3">Código</th>
                      <th className="py-2.5 px-3">Material / Especificación</th>
                      <th className="py-2.5 px-3 text-center">Requerido</th>
                      <th className="py-2.5 px-3 text-center">En Stock</th>
                      <th className="py-2.5 px-3">Estado / OC</th>
                      <th className="py-2.5 px-3 text-right">Acción Bodega</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-800/40">
                    {selectedWorkflow.materials.map((m) => (
                      <tr key={m.id}>
                        <td className="py-2.5 px-3 font-mono text-[11px] text-zinc-400">
                          {m.code}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-bold">{m.name}</div>
                          <div className="text-[11px] text-zinc-500">{m.spec}</div>
                        </td>
                        <td className="py-2.5 px-3 text-center font-mono font-bold">
                          {m.quantityRequired} {m.unit}
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <input
                            type="number"
                            min={0}
                            max={m.quantityRequired * 5}
                            value={m.quantityInStock}
                            onChange={(e) => {
                              const val = Math.max(0, Number(e.target.value) || 0);
                              const nextSt: MaterialStockStatus =
                                val >= m.quantityRequired
                                  ? 'available'
                                  : val > 0
                                  ? 'partial'
                                  : 'missing';
                              updateMaterialStock(
                                selectedProject,
                                m.id,
                                { quantityInStock: val, stockStatus: nextSt },
                                actor
                              );
                            }}
                            className={`w-16 text-center px-2 py-1 rounded-lg border font-mono text-xs ${
                              isLight
                                ? 'bg-white border-zinc-300'
                                : 'bg-zinc-950 border-zinc-700 text-white'
                            }`}
                          />
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="flex flex-wrap items-center gap-1">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                m.stockStatus === 'available' || m.stockStatus === 'received'
                                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                                  : m.stockStatus === 'ordered'
                                  ? 'bg-indigo-500/15 text-indigo-300 border-indigo-500/35'
                                  : m.stockStatus === 'partial'
                                  ? 'bg-amber-500/15 text-amber-300 border-amber-500/35'
                                  : m.stockStatus === 'missing'
                                  ? 'bg-red-500/15 text-red-300 border-red-500/35'
                                  : 'bg-zinc-500/15 text-zinc-400 border-zinc-500/30'
                              }`}
                            >
                              {m.stockStatus === 'available'
                                ? 'Hay stock'
                                : m.stockStatus === 'received'
                                ? 'Recibido (OC)'
                                : m.stockStatus === 'ordered'
                                ? 'OC en camino'
                                : m.stockStatus === 'partial'
                                ? 'Parcial'
                                : m.stockStatus === 'missing'
                                ? 'Falta comprar'
                                : 'Sin revisar'}
                            </span>
                            {m.linkedOcNumber && (
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-indigo-500/20 text-indigo-300">
                                {m.linkedOcNumber}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                updateMaterialStock(
                                  selectedProject,
                                  m.id,
                                  {
                                    quantityInStock: m.quantityRequired,
                                    stockStatus: 'available',
                                  },
                                  actor
                                )
                              }
                              className="px-2 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-400 text-[10px] font-bold cursor-pointer"
                            >
                              Hay
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                updateMaterialStock(
                                  selectedProject,
                                  m.id,
                                  { quantityInStock: 0, stockStatus: 'missing' },
                                  actor
                                )
                              }
                              className="px-2 py-1 rounded-lg bg-red-500/15 hover:bg-red-500/25 text-red-400 text-[10px] font-bold cursor-pointer"
                            >
                              Falta
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* 3. ADMINISTRATIVO / COMPRAS: FALTANTES BODEGA -> GENERADOR DE OC    */}
      {/* =================================================================== */}
      {activeSection === 'procurement_oc' && (
        <div className="space-y-5">
          {/* Bloque A: Cola en vivo de faltantes reportados por Bodega */}
          <div className={`rounded-2xl border p-5 space-y-3 ${cardBg}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-extrabold flex items-center gap-2">
                  <AlertTriangle size={16} className="text-amber-400" />
                  <span>Faltantes Reportados por Bodega (Listos para OC)</span>
                </h3>
                <p className={`text-xs mt-0.5 ${isLight ? 'text-zinc-500' : 'text-zinc-400'}`}>
                  Conectado en tiempo real con Bodega. Al emitir una OC, Bodega la recibe en su panel para registrar el ingreso físico.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {onOpenSuppliesTab && (
                  <button
                    type="button"
                    onClick={onOpenSuppliesTab}
                    className="px-3 py-1.5 rounded-xl bg-orange-500/15 hover:bg-orange-500/25 border border-orange-500/35 text-orange-400 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <DollarSign size={13} /> Precios de insumos (empresa)
                  </button>
                )}
                {onOpenTexturesTab && (
                  <button
                    type="button"
                    onClick={onOpenTexturesTab}
                    className="px-3 py-1.5 rounded-xl bg-violet-500/15 hover:bg-violet-500/25 border border-violet-500/35 text-violet-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Palette size={13} /> Texturas / Terminaciones propias
                  </button>
                )}
              </div>
            </div>

            {missingMaterialsQueue.length === 0 ? (
              <div className={`p-4 rounded-xl border text-xs text-zinc-500 ${subCardBg}`}>
                No hay faltantes pendientes reportados por Bodega en este momento.
              </div>
            ) : (
              <div className="space-y-2">
                {Array.from(
                  new Map(missingMaterialsQueue.map((r) => [r.project.id, r.project])).values()
                ).map((proj) => {
                  const projMissing = missingMaterialsQueue.filter(
                    (r) => r.project.id === proj.id
                  );
                  return (
                    <div
                      key={proj.id}
                      className={`p-3.5 rounded-xl border flex flex-col md:flex-row md:items-center justify-between gap-3 ${subCardBg}`}
                    >
                      <div className="space-y-1">
                        <div className="text-xs font-extrabold">{proj.name}</div>
                        <div className="flex flex-wrap gap-1.5">
                          {projMissing.map((item) => (
                            <span
                              key={item.materialId}
                              className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-red-500/15 text-red-300 border border-red-500/30"
                            >
                              {item.name} · Faltan {item.missingQty} {item.unit}
                            </span>
                          ))}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => openChatForProject(proj)}
                          className="px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <MessageSquare size={12} /> Chat
                        </button>
                        <button
                          type="button"
                          onClick={() => handlePrefillOcFromMissing(proj)}
                          className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                        >
                          <ShoppingCart size={13} /> Cargar en OC <ArrowRight size={12} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Bloque B: Generador de OC */}
          <form
            onSubmit={handleEmitPurchaseOrder}
            className={`rounded-2xl border p-5 space-y-4 ${cardBg}`}
          >
            <h3 className="text-sm font-extrabold flex items-center gap-2">
              <ShoppingCart size={16} className="text-indigo-400" />
              <span>Generar Orden de Compra (OC)</span>
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <label className="block text-[10px] font-bold uppercase text-zinc-400 mb-1">
                  Proyecto *
                </label>
                <select
                  required
                  value={ocProjectId}
                  onChange={(e) => setOcProjectId(e.target.value)}
                  className={`w-full px-3 py-2 rounded-xl border text-xs font-semibold ${
                    isLight ? 'bg-white border-zinc-300' : 'bg-zinc-950 border-zinc-700 text-white'
                  }`}
                >
                  <option value="">Seleccionar proyecto...</option>
                  {companyProjects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-zinc-400 mb-1">
                  Proveedor *
                </label>
                <input
                  type="text"
                  required
                  value={ocSupplier}
                  onChange={(e) => setOcSupplier(e.target.value)}
                  placeholder="Ej: Masisa / Arauco / Provelcar"
                  className={`w-full px-3 py-2 rounded-xl border text-xs ${
                    isLight ? 'bg-white border-zinc-300' : 'bg-zinc-950 border-zinc-700 text-white'
                  }`}
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-zinc-400 mb-1">
                  Fecha Estimada Llegada a Bodega
                </label>
                <input
                  type="date"
                  value={ocExpectedDate}
                  onChange={(e) => setOcExpectedDate(e.target.value)}
                  className={`w-full px-3 py-2 rounded-xl border text-xs ${
                    isLight ? 'bg-white border-zinc-300' : 'bg-zinc-950 border-zinc-700 text-white'
                  }`}
                />
              </div>
            </div>

            {/* Ítems de la OC */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold">Ítems de la OC ({ocDraftItems.length})</span>
                <button
                  type="button"
                  onClick={() =>
                    setOcDraftItems((prev) => [
                      ...prev,
                      {
                        code: `INS-${prev.length + 1}`,
                        name: '',
                        unit: 'Unid.',
                        quantityOrdered: 1,
                        unitCostClp: 0,
                      },
                    ])
                  }
                  className="px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                >
                  <Plus size={12} /> Agregar línea manual
                </button>
              </div>

              {ocDraftItems.map((it, idx) => (
                <div
                  key={idx}
                  className={`p-2.5 rounded-xl border grid grid-cols-1 md:grid-cols-12 gap-2 items-center ${subCardBg}`}
                >
                  <input
                    type="text"
                    value={it.code}
                    onChange={(e) =>
                      setOcDraftItems((prev) =>
                        prev.map((row, i) => (i === idx ? { ...row, code: e.target.value } : row))
                      )
                    }
                    placeholder="Cód."
                    className={`md:col-span-2 px-2 py-1.5 rounded-lg border text-xs font-mono ${
                      isLight ? 'bg-white border-zinc-300' : 'bg-zinc-900 border-zinc-700 text-white'
                    }`}
                  />
                  <input
                    type="text"
                    required
                    value={it.name}
                    onChange={(e) =>
                      setOcDraftItems((prev) =>
                        prev.map((row, i) => (i === idx ? { ...row, name: e.target.value } : row))
                      )
                    }
                    placeholder="Descripción del insumo *"
                    className={`md:col-span-4 px-2 py-1.5 rounded-lg border text-xs ${
                      isLight ? 'bg-white border-zinc-300' : 'bg-zinc-900 border-zinc-700 text-white'
                    }`}
                  />
                  <input
                    type="number"
                    min={1}
                    value={it.quantityOrdered}
                    onChange={(e) =>
                      setOcDraftItems((prev) =>
                        prev.map((row, i) =>
                          i === idx ? { ...row, quantityOrdered: Number(e.target.value) || 1 } : row
                        )
                      )
                    }
                    className={`md:col-span-2 px-2 py-1.5 rounded-lg border text-xs font-mono ${
                      isLight ? 'bg-white border-zinc-300' : 'bg-zinc-900 border-zinc-700 text-white'
                    }`}
                  />
                  <input
                    type="number"
                    min={0}
                    value={it.unitCostClp}
                    onChange={(e) =>
                      setOcDraftItems((prev) =>
                        prev.map((row, i) =>
                          i === idx ? { ...row, unitCostClp: Number(e.target.value) || 0 } : row
                        )
                      )
                    }
                    placeholder="Costo Unit. CLP"
                    className={`md:col-span-3 px-2 py-1.5 rounded-lg border text-xs font-mono ${
                      isLight ? 'bg-white border-zinc-300' : 'bg-zinc-900 border-zinc-700 text-white'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setOcDraftItems((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="md:col-span-1 p-1.5 text-zinc-400 hover:text-red-400 cursor-pointer flex justify-center"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-zinc-800/50">
              <div className="text-xs font-mono font-bold text-indigo-400">
                Total OC estimado: $
                {ocDraftItems
                  .reduce((acc, it) => acc + it.quantityOrdered * it.unitCostClp, 0)
                  .toLocaleString('es-CL')}{' '}
                CLP
              </div>
              <button
                type="submit"
                disabled={!ocProjectId || ocDraftItems.length === 0}
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <ShoppingCart size={14} /> Emitir OC y Enviar a Bodega
              </button>
            </div>
          </form>

          {/* Bloque C: Historial de OCs y estado de recepción en Bodega */}
          <div className={`rounded-2xl border p-5 space-y-3 ${cardBg}`}>
            <h3 className="text-sm font-extrabold">
              Órdenes de Compra Emitidas & Estado de Recepción en Bodega ({companyPurchaseOrders.length})
            </h3>
            {companyPurchaseOrders.length === 0 ? (
              <p className="text-xs text-zinc-500">Aún no se han emitido órdenes de compra.</p>
            ) : (
              <div className="space-y-2">
                {companyPurchaseOrders.map((oc) => {
                  const totalClp = oc.items.reduce(
                    (acc, it) => acc + it.quantityOrdered * it.unitCostClp,
                    0
                  );
                  return (
                    <div
                      key={oc.id}
                      className={`p-3.5 rounded-xl border flex flex-col md:flex-row md:items-center justify-between gap-2 ${subCardBg}`}
                    >
                      <div className="space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-extrabold text-indigo-400">
                            {oc.ocNumber}
                          </span>
                          <span className="text-xs font-bold">{oc.projectName}</span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                              oc.status === 'received'
                                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                                : oc.status === 'partially_received'
                                ? 'bg-amber-500/15 text-amber-300 border-amber-500/35'
                                : 'bg-indigo-500/15 text-indigo-300 border-indigo-500/35'
                            }`}
                          >
                            {oc.status === 'received'
                              ? 'Recibida 100% en Bodega'
                              : oc.status === 'partially_received'
                              ? 'Recepción Parcial Bodega'
                              : 'Emitida · En espera Bodega'}
                          </span>
                        </div>
                        <div className="text-[11px] text-zinc-400">
                          Proveedor: {oc.supplierName} · {oc.items.length} ítems · Total:{' '}
                          <strong className="font-mono text-emerald-400">
                            ${totalClp.toLocaleString('es-CL')} CLP
                          </strong>
                        </div>
                        {oc.receivedBy && (
                          <div className="text-[11px] text-emerald-400">
                            Confirmado por Bodega ({oc.receivedBy})
                            {oc.warehouseReceiptNotes ? ` — "${oc.warehouseReceiptNotes}"` : ''}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* 4. JEFE DE TALLER: PLANOS TÉCNICOS, ESTADO DE BODEGA Y AVANCE       */}
      {/*    (CERO PRECIOS NI MARGENES)                                       */}
      {/* =================================================================== */}
      {activeSection === 'workshop_ops' && (
        <div className={`rounded-2xl border p-5 space-y-4 ${cardBg}`}>
          <div>
            <h3 className="text-sm font-extrabold flex items-center gap-2">
              <Wrench size={16} className="text-amber-400" />
              <span>Tablero de Taller (Proyectos Confirmados / Producción)</span>
            </h3>
            <p className={`text-xs mt-0.5 ${isLight ? 'text-zinc-500' : 'text-zinc-400'}`}>
              Revisa disponibilidad real de materiales desde Bodega, actualiza la etapa de fabricación y deja observaciones técnicas en el chat de cada proyecto.
            </p>
          </div>

          {scopedProjects.length === 0 ? (
            <div className={`p-8 text-center rounded-xl border text-xs text-zinc-500 ${subCardBg}`}>
              No hay proyectos confirmados para taller aún (requieren VB de Diseño o cierre comercial).
            </div>
          ) : (
            <div className="space-y-3">
              {scopedProjects.map((proj) => {
                const wf = projectWorkflows[proj.id];
                const stats = getMaterialStats(proj.id);
                const allMaterialsReady = stats.total > 0 && stats.ready === stats.total;
                const noteDraft = inlineNotesByProject[proj.id] || '';
                const projOcs = companyPurchaseOrders.filter((o) => o.projectId === proj.id);

                return (
                  <div
                    key={proj.id}
                    className={`p-4 rounded-xl border space-y-3 ${subCardBg}`}
                  >
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-extrabold">{proj.name}</span>
                          {proj.orderNumber && (
                            <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-amber-500/15 text-amber-300 border border-amber-500/30">
                              OT {proj.orderNumber}
                            </span>
                          )}
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                              allMaterialsReady
                                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                                : 'bg-amber-500/15 text-amber-300 border-amber-500/35'
                            }`}
                          >
                            Bodega: {stats.ready}/{stats.total} materiales listos
                          </span>
                          {projOcs.length > 0 && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">
                              {projOcs.length} OC asociada(s)
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-zinc-400">
                          Entrega Gantt: <strong>{wf?.ganttDueDate || 'Sin fecha'}</strong> · Diseñador:{' '}
                          <strong>{wf?.assignedDesignerName || proj.userName || 'Equipo'}</strong>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openChatForProject(proj)}
                          className="px-3 py-1.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                        >
                          <MessageSquare size={13} />
                          <span>
                            Comentar ({(chatMessagesByProject[proj.id] || []).length})
                          </span>
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-12 gap-2 pt-2 border-t border-zinc-800/50">
                      <select
                        value={wf?.workshopStage || 'waiting_materials'}
                        onChange={(e) => {
                          updateWorkshopStage(
                            proj,
                            e.target.value as WorkshopStage,
                            noteDraft,
                            actor
                          );
                          setInlineNotesByProject((prev) => ({ ...prev, [proj.id]: '' }));
                          showNotice(`Etapa de taller actualizada para "${proj.name}".`);
                        }}
                        className={`md:col-span-4 px-3 py-2 rounded-xl border text-xs font-bold cursor-pointer ${
                          isLight ? 'bg-white border-zinc-300' : 'bg-zinc-900 border-zinc-700 text-white'
                        }`}
                      >
                        {WORKSHOP_STAGES.map((st) => (
                          <option key={st.id} value={st.id}>
                            {st.label}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        value={noteDraft}
                        onChange={(e) =>
                          setInlineNotesByProject((prev) => ({
                            ...prev,
                            [proj.id]: e.target.value,
                          }))
                        }
                        placeholder="Observación de taller (ej. revisar holgura puerta horno)..."
                        className={`md:col-span-6 px-3 py-2 rounded-xl border text-xs ${
                          isLight ? 'bg-white border-zinc-300' : 'bg-zinc-900 border-zinc-700 text-white'
                        }`}
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (!noteDraft.trim()) return;
                          updateWorkshopStage(
                            proj,
                            wf?.workshopStage || 'queued',
                            noteDraft,
                            actor
                          );
                          setInlineNotesByProject((prev) => ({ ...prev, [proj.id]: '' }));
                          showNotice('Observación publicada en el chat del proyecto.');
                        }}
                        className="md:col-span-2 px-3 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold cursor-pointer"
                      >
                        Registrar
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* =================================================================== */}
      {/* 5. JEFE DE DISEÑO: REVISIÓN DE TODOS LOS DISEÑOS + CARTA GANTT      */}
      {/* =================================================================== */}
      {activeSection === 'gantt_design' && (
        <div className={`rounded-2xl border p-5 space-y-4 ${cardBg}`}>
          <div>
            <h3 className="text-sm font-extrabold flex items-center gap-2">
              <Calendar size={16} className="text-sky-400" />
              <span>Revisión de Diseños & Carta Gantt de Proyectos</span>
            </h3>
            <p className={`text-xs mt-0.5 ${isLight ? 'text-zinc-500' : 'text-zinc-400'}`}>
              Revisa todos los diseños del equipo, aprueba el <strong>Visto Bueno (VB)</strong> para liberar cotización/taller y controla fechas de entrega.
            </p>
          </div>

          {companyProjects.length === 0 ? (
            <div className={`p-8 text-center rounded-xl border text-xs text-zinc-500 ${subCardBg}`}>
              Aún no existen proyectos guardados.
            </div>
          ) : (
            <div className="space-y-3">
              {companyProjects.map((proj) => {
                const wf = projectWorkflows[proj.id];
                const vbStatus = wf?.designVbStatus || 'draft';
                const noteDraft = inlineNotesByProject[proj.id] || '';
                const progress = wf?.ganttProgressPct ?? 15;

                return (
                  <div key={proj.id} className={`p-4 rounded-xl border space-y-3 ${subCardBg}`}>
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-extrabold">{proj.name}</span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                              vbStatus === 'approved'
                                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                                : vbStatus === 'changes_requested'
                                ? 'bg-red-500/15 text-red-300 border-red-500/35'
                                : vbStatus === 'pending_vb'
                                ? 'bg-amber-500/15 text-amber-300 border-amber-500/35'
                                : 'bg-zinc-500/15 text-zinc-400 border-zinc-500/30'
                            }`}
                          >
                            {vbStatus === 'approved'
                              ? 'VB Aprobado'
                              : vbStatus === 'changes_requested'
                              ? 'Con Observaciones'
                              : vbStatus === 'pending_vb'
                              ? 'Pendiente VB'
                              : 'En Diseño'}
                          </span>
                        </div>
                        <div className="text-xs text-zinc-400">
                          Diseñador: <strong>{wf?.assignedDesignerName || proj.userName || 'Sin asignar'}</strong> · Cliente: {proj.client || 'Particular'}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onLoadProjectToModule(proj.type)}
                          className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <Play size={12} /> Abrir 3D
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            updateDesignVb(proj, 'approved', noteDraft, actor);
                            setInlineNotesByProject((prev) => ({ ...prev, [proj.id]: '' }));
                            showNotice(`VB aprobado para "${proj.name}". Vendedores y Taller notificados.`);
                          }}
                          className="px-3 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <Check size={12} /> Aprobar VB
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            updateDesignVb(
                              proj,
                              'changes_requested',
                              noteDraft || 'Revisar medidas/detalles técnicos',
                              actor
                            );
                            setInlineNotesByProject((prev) => ({ ...prev, [proj.id]: '' }));
                            showNotice(`Observaciones enviadas al diseñador de "${proj.name}".`);
                          }}
                          className="px-3 py-1.5 rounded-xl bg-red-500/15 hover:bg-red-500/25 border border-red-500/35 text-red-400 text-xs font-bold cursor-pointer"
                        >
                          Pedir Cambios
                        </button>
                        <button
                          type="button"
                          onClick={() => openChatForProject(proj)}
                          className="px-3 py-1.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <MessageSquare size={12} /> Chat (
                          {(chatMessagesByProject[proj.id] || []).length})
                        </button>
                      </div>
                    </div>

                    {/* Barra Gantt + Fechas */}
                    <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-center pt-2 border-t border-zinc-800/50">
                      <div className="md:col-span-3 flex items-center gap-1.5">
                        <span className="text-[10px] font-bold text-zinc-500">Inicio:</span>
                        <input
                          type="date"
                          value={wf?.ganttStartDate || ''}
                          onChange={(e) =>
                            updateGanttSchedule(proj, { ganttStartDate: e.target.value }, actor)
                          }
                          className={`flex-1 px-2 py-1 rounded-lg border text-[11px] font-mono ${
                            isLight ? 'bg-white border-zinc-300' : 'bg-zinc-900 border-zinc-700 text-white'
                          }`}
                        />
                      </div>
                      <div className="md:col-span-3 flex items-center gap-1.5">
                        <span className="text-[10px] font-bold text-zinc-500">Entrega:</span>
                        <input
                          type="date"
                          value={wf?.ganttDueDate || ''}
                          onChange={(e) =>
                            updateGanttSchedule(proj, { ganttDueDate: e.target.value }, actor)
                          }
                          className={`flex-1 px-2 py-1 rounded-lg border text-[11px] font-mono ${
                            isLight ? 'bg-white border-zinc-300' : 'bg-zinc-900 border-zinc-700 text-white'
                          }`}
                        />
                      </div>
                      <div className="md:col-span-4 space-y-1">
                        <div className="flex justify-between text-[10px] font-bold">
                          <span className="text-zinc-400">Avance Gantt</span>
                          <span className="text-sky-400 font-mono">{progress}%</span>
                        </div>
                        <div className="h-2.5 rounded-full bg-zinc-800 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-sky-500 to-violet-500 transition-all"
                            style={{ width: `${progress}%` }}
                          />
                        </div>
                      </div>
                      <input
                        type="text"
                        value={noteDraft}
                        onChange={(e) =>
                          setInlineNotesByProject((prev) => ({ ...prev, [proj.id]: e.target.value }))
                        }
                        placeholder="Nota VB..."
                        className={`md:col-span-2 px-2.5 py-1 rounded-lg border text-[11px] ${
                          isLight ? 'bg-white border-zinc-300' : 'bg-zinc-900 border-zinc-700 text-white'
                        }`}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* =================================================================== */}
      {/* 6. VENDEDORES: COTIZAR, CRM Y CONFIRMACIÓN DESDE JEFE DE DISEÑO     */}
      {/* =================================================================== */}
      {activeSection === 'sales_crm' && (
        <div className={`rounded-2xl border p-5 space-y-4 ${cardBg}`}>
          <div>
            <h3 className="text-sm font-extrabold flex items-center gap-2">
              <Briefcase size={16} className="text-pink-400" />
              <span>CRM Comercial, Cotizaciones & Confirmación de Diseño</span>
            </h3>
            <p className={`text-xs mt-0.5 ${isLight ? 'text-zinc-500' : 'text-zinc-400'}`}>
              Gestiona seguimiento de clientes y verifica el <strong>VB del Jefe de Diseño</strong> antes de cerrar ventas hacia Bodega y Taller.
            </p>
          </div>

          {companyProjects.length === 0 ? (
            <div className={`p-8 text-center rounded-xl border text-xs text-zinc-500 ${subCardBg}`}>
              No hay proyectos para gestionar en CRM aún.
            </div>
          ) : (
            <div className="space-y-3">
              {companyProjects.map((proj) => {
                const wf = projectWorkflows[proj.id];
                const vbApproved = wf?.designVbStatus === 'approved';
                return (
                  <div key={proj.id} className={`p-4 rounded-xl border space-y-3 ${subCardBg}`}>
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-extrabold">{proj.name}</span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                              vbApproved
                                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                                : 'bg-amber-500/15 text-amber-300 border-amber-500/35'
                            }`}
                          >
                            {vbApproved
                              ? '✓ Confirmado por Jefe de Diseño'
                              : '⏳ Esperando VB Jefe de Diseño'}
                          </span>
                        </div>
                        <div className="text-xs text-zinc-400">
                          Cliente: <strong>{proj.client || 'Particular'}</strong> · Cotización Ref.:{' '}
                          <strong className="font-mono text-emerald-400">
                            ${(proj.finalSalePriceClp || proj.totalCostEstimateClp || 0).toLocaleString('es-CL')} CLP
                          </strong>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          value={wf?.crmStage || 'quoting'}
                          onChange={(e) => {
                            const nextStage = e.target.value as CrmStage;
                            updateCrmInfo(proj, { crmStage: nextStage }, actor);
                            showNotice(`CRM actualizado para "${proj.name}".`);
                          }}
                          className={`px-3 py-1.5 rounded-xl border text-xs font-bold cursor-pointer ${
                            isLight ? 'bg-white border-zinc-300' : 'bg-zinc-900 border-zinc-700 text-white'
                          }`}
                        >
                          {CRM_STAGES.map((st) => (
                            <option key={st.id} value={st.id}>
                              {st.label}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => openChatForProject(proj)}
                          className="px-3 py-1.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <MessageSquare size={12} /> Chat (
                          {(chatMessagesByProject[proj.id] || []).length})
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-2 pt-2 border-t border-zinc-800/50">
                      <input
                        type="text"
                        value={wf?.clientPhone || ''}
                        onChange={(e) =>
                          updateCrmInfo(proj, { clientPhone: e.target.value }, actor)
                        }
                        placeholder="Teléfono cliente..."
                        className={`px-2.5 py-1.5 rounded-lg border text-xs ${
                          isLight ? 'bg-white border-zinc-300' : 'bg-zinc-900 border-zinc-700 text-white'
                        }`}
                      />
                      <input
                        type="email"
                        value={wf?.clientEmail || ''}
                        onChange={(e) =>
                          updateCrmInfo(proj, { clientEmail: e.target.value }, actor)
                        }
                        placeholder="Correo cliente..."
                        className={`px-2.5 py-1.5 rounded-lg border text-xs ${
                          isLight ? 'bg-white border-zinc-300' : 'bg-zinc-900 border-zinc-700 text-white'
                        }`}
                      />
                      <input
                        type="text"
                        value={wf?.crmNotes || ''}
                        onChange={(e) =>
                          updateCrmInfo(proj, { crmNotes: e.target.value }, actor)
                        }
                        placeholder="Notas CRM / seguimiento..."
                        className={`px-2.5 py-1.5 rounded-lg border text-xs ${
                          isLight ? 'bg-white border-zinc-300' : 'bg-zinc-900 border-zinc-700 text-white'
                        }`}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* =================================================================== */}
      {/* 7. DISEÑADOR: SOLO SUS PROYECTOS, SIN PRECIOS NI MARGENES           */}
      {/* =================================================================== */}
      {activeSection === 'designer_projects' && (
        <div className={`rounded-2xl border p-5 space-y-4 ${cardBg}`}>
          <div>
            <h3 className="text-sm font-extrabold flex items-center gap-2">
              <PencilRuler size={16} className="text-cyan-400" />
              <span>Mis Proyectos de Diseño</span>
            </h3>
            <p className={`text-xs mt-0.5 ${isLight ? 'text-zinc-500' : 'text-zinc-400'}`}>
              Abre tus proyectos en el configurador 3D, envíalos a revisión del Jefe de Diseño y coordina comentarios en el chat interno.
            </p>
          </div>

          {scopedProjects.length === 0 ? (
            <div className={`p-8 text-center rounded-xl border text-xs text-zinc-500 ${subCardBg}`}>
              No tienes proyectos asignados aún. Crea un nuevo diseño en el configurador 3D para comenzar.
            </div>
          ) : (
            <div className="space-y-3">
              {scopedProjects.map((proj) => {
                const wf = projectWorkflows[proj.id];
                const vb = wf?.designVbStatus || 'draft';
                return (
                  <div
                    key={proj.id}
                    className={`p-4 rounded-xl border flex flex-col md:flex-row md:items-center justify-between gap-3 ${subCardBg}`}
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-extrabold">{proj.name}</span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                            vb === 'approved'
                              ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                              : vb === 'changes_requested'
                              ? 'bg-red-500/15 text-red-300 border-red-500/35'
                              : vb === 'pending_vb'
                              ? 'bg-amber-500/15 text-amber-300 border-amber-500/35'
                              : 'bg-zinc-500/15 text-zinc-400 border-zinc-500/30'
                          }`}
                        >
                          {vb === 'approved'
                            ? 'VB Aprobado'
                            : vb === 'changes_requested'
                            ? 'Requiere Cambios'
                            : vb === 'pending_vb'
                            ? 'Enviado a VB'
                            : 'Borrador'}
                        </span>
                      </div>
                      <div className="text-xs text-zinc-400">
                        Cliente: {proj.client || 'Particular'} · Entrega: {wf?.ganttDueDate || 'Por definir'}
                      </div>
                      {wf?.designVbNotes && (
                        <div className="text-[11px] text-sky-400">
                          Nota Jefe Diseño: "{wf.designVbNotes}"
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onLoadProjectToModule(proj.type)}
                        className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <Play size={12} /> Diseñar en 3D
                      </button>
                      {vb !== 'approved' && (
                        <button
                          type="button"
                          onClick={() => {
                            updateDesignVb(
                              proj,
                              'pending_vb',
                              'Listo para revisión del Jefe de Diseño',
                              actor
                            );
                            showNotice(`"${proj.name}" enviado a VB de Jefe de Diseño.`);
                          }}
                          className="px-3 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <FileText size={12} /> Enviar a VB
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openChatForProject(proj)}
                        className="px-3 py-1.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <MessageSquare size={12} /> Chat (
                        {(chatMessagesByProject[proj.id] || []).length})
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Modal Recepción de OC en Bodega (SIN precios) */}
      {receivingOc && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <form
            onSubmit={handleConfirmWarehouseReceipt}
            className={`w-full max-w-lg rounded-2xl border p-5 space-y-4 shadow-2xl ${
              isLight
                ? 'bg-white border-zinc-200 text-zinc-900'
                : 'bg-zinc-900 border-zinc-700 text-white'
            }`}
          >
            <div className="flex items-center justify-between pb-3 border-b border-zinc-800/60">
              <div>
                <h4 className="text-sm font-extrabold flex items-center gap-2">
                  <Truck size={16} className="text-emerald-400" />
                  <span>Recepción en Bodega · {receivingOc.ocNumber}</span>
                </h4>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Proyecto: {receivingOc.projectName} · Proveedor: {receivingOc.supplierName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReceivingOc(null)}
                className="p-1 text-zinc-400 hover:text-white cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <div className="space-y-2 max-h-60 overflow-y-auto">
              {receivingOc.items.map((it) => (
                <div
                  key={it.id}
                  className={`p-3 rounded-xl border flex items-center justify-between gap-3 ${subCardBg}`}
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold truncate">{it.name}</div>
                    <div className="text-[11px] text-zinc-400">
                      Pedido: {it.quantityOrdered} {it.unit} ({it.code})
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="text-[10px] text-zinc-400">Recibido:</span>
                    <input
                      type="number"
                      min={0}
                      max={it.quantityOrdered}
                      value={receiveQuantities[it.id] ?? it.quantityOrdered}
                      onChange={(e) =>
                        setReceiveQuantities((prev) => ({
                          ...prev,
                          [it.id]: Math.max(
                            0,
                            Math.min(it.quantityOrdered, Number(e.target.value) || 0)
                          ),
                        }))
                      }
                      className={`w-16 text-center px-2 py-1 rounded-lg border font-mono text-xs ${
                        isLight
                          ? 'bg-white border-zinc-300'
                          : 'bg-zinc-950 border-zinc-700 text-white'
                      }`}
                    />
                  </div>
                </div>
              ))}
            </div>

            <div>
              <label className="block text-[11px] font-bold text-zinc-400 mb-1">
                Observaciones de recepción (guía de despacho, daños, faltantes)
              </label>
              <input
                type="text"
                value={receiveNotes}
                onChange={(e) => setReceiveNotes(e.target.value)}
                placeholder="Ej: Recibido conforme con guía #4521"
                className={`w-full px-3 py-2 rounded-xl border text-xs ${
                  isLight ? 'bg-white border-zinc-300' : 'bg-zinc-950 border-zinc-700 text-white'
                }`}
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setReceivingOc(null)}
                className="px-3.5 py-2 rounded-xl text-xs font-bold text-zinc-400 hover:text-white cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Check size={14} /> Confirmar Recepción y Actualizar Stock
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Chat Interno Modal del Proyecto */}
      {chatProject && (
        <ProjectInternalChat
          projectId={chatProject.id}
          projectName={chatProject.name}
          projectClient={chatProject.client}
          actor={actor}
          isLight={isLight}
          onClose={() => setChatProject(null)}
        />
      )}
    </div>
  );
}
