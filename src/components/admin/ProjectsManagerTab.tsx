import React, { useState, useEffect } from 'react';
import {
  FolderKanban,
  FileSpreadsheet,
  FileText,
  Play,
  Copy,
  Trash2,
  Edit3,
  Plus,
  Search,
  Filter,
  Check,
  X,
  LayoutDashboard,
  Box,
  Sparkles,
  Calendar,
  User,
  AlertCircle,
  RefreshCw,
  Cloud,
  HardDrive,
  Building2,
  Armchair,
  Phone,
  MapPin,
  Activity,
  ShoppingBag,
  ExternalLink,
  Image as ImageIcon,
  Download,
  Eye,
  ChevronDown,
  Camera,
  MessageSquare,
} from 'lucide-react';
import { useAdminStore, ProjectItem, ProjectType } from '../../store/adminStore';
import { useSupabaseAuthStore } from '../../store/supabaseAuthStore';
import { useTenantDataStore } from '../../store/tenantDataStore';
import { useUltraTeamStore } from '../../store/ultraTeamStore';
import { UltraTeamRole, getUltraRolePermissions } from '../../types/subscriptionPlans';
import { ProjectInternalChat } from './ProjectInternalChat';
import { exportProjectToPdf } from '../../utils/pdfGenerator';
import { exportKitchenCommercialPdf } from '../../utils/kitchenCommercialPdfGenerator';
import { exportKitchenB2BPricingPdf } from '../../utils/kitchenB2BPricingPdf';
import * as XLSX from 'xlsx-js-style';
import { useKitchenStore } from '../../store/kitchenStore';
import { useStore as useClosetStore } from '../../store';
import { useSpecialFurnitureStore } from '../../store/specialFurnitureStore';
import { useOfficeStore } from '../../store/officeStore';
import { calculateKitchenDualQuote } from '../../utils/kitchenB2BPricing';
import { calculateClosetDualQuote } from '../../utils/closetPricing';
import { generateKitchenPartsList, generateKitchenHardwareList } from '../../utils/kitchenManufacturing';
import { getFriendlyColorName } from '../../utils/colorNames';
import {
  buildKitchenProjectData,
  restoreKitchenProjectData,
  buildClosetProjectData,
  restoreClosetProjectData,
} from '../../utils/projectSnapshot';
import { LivePricingBackofficeCard } from './LivePricingBackofficeCard';

interface ProjectsManagerTabProps {
  onLoadProjectToModule: (route: 'kitchen' | 'closet' | 'special' | 'hpl-bathroom' | 'office' | 'chair') => void;
  isFreeUserMode?: boolean;
  ultraRole?: UltraTeamRole | null;
  isUltraCompanyMode?: boolean;
  companyTenantId?: string;
  companyMemberEmails?: string[];
  companyName?: string;
}

export function ProjectsManagerTab({
  onLoadProjectToModule,
  isFreeUserMode = false,
  ultraRole = null,
  isUltraCompanyMode = false,
  companyTenantId,
  companyMemberEmails,
  companyName,
}: ProjectsManagerTabProps) {
  const { projects, saveProject, updateProject, renameProject, duplicateProject, deleteProject, clearAllProjects, syncCloudProjects, currentUser, accessLogs, themeMode } = useAdminStore();
  const isLight = themeMode === 'light';
  const { user: supabaseUser, tenant: supabaseTenant } = useSupabaseAuthStore();
  const { saveProjectToCloud, deleteProjectFromCloud } = useTenantDataStore();
  const chatMessagesByProject = useUltraTeamStore((s) => s.chatMessagesByProject);
  const ultraRolePerms = ultraRole ? getUltraRolePermissions(ultraRole) : null;
  const canShowPricesInProjects = !ultraRolePerms || ultraRolePerms.canViewClientSalePrices || ultraRolePerms.canViewCostAndMargins;
  const canShowCostMargins = !ultraRolePerms || ultraRolePerms.canViewCostAndMargins;
  const canClearAllProjects = !isUltraCompanyMode && (!ultraRolePerms || ultraRolePerms.canManageTeam);

  const [searchTerm, setSearchTerm] = useState('');
  const [selectedType, setSelectedType] = useState<'all' | ProjectType>('all');
  const [selectedStatus, setSelectedStatus] = useState<'all' | 'designed' | 'quoted' | 'sold' | 'in_production'>('all');

  // Filtros de Fecha
  type DatePreset = 'all' | 'today' | '7days' | '30days' | 'this_month' | 'custom';
  type DateTargetField = 'date' | 'soldDate';
  const [datePreset, setDatePreset] = useState<DatePreset>('all');
  const [dateStart, setDateStart] = useState<string>('');
  const [dateEnd, setDateEnd] = useState<string>('');
  const [dateTargetField, setDateTargetField] = useState<DateTargetField>('date');

  // Log de Accesos - Filtros de Fecha
  const [logDatePreset, setLogDatePreset] = useState<DatePreset>('all');
  const [logDateStart, setLogDateStart] = useState<string>('');
  const [logDateEnd, setLogDateEnd] = useState<string>('');

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editClient, setEditClient] = useState('');
  const [isCreatingNew, setIsCreatingNew] = useState(false);
  const [newType, setNewType] = useState<ProjectType>('kitchen');
  const [newName, setNewName] = useState('');
  const [newClient, setNewClient] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [isSyncing, setIsSyncing] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState<{ text: string; type: 'success' | 'info' } | null>(null);

  // Modal para registrar venta
  const [saleModalProject, setSaleModalProject] = useState<ProjectItem | null>(null);
  const [salePrice, setSalePrice] = useState<number>(0);
  const [saleOrderNum, setSaleOrderNum] = useState<string>('');
  const [saleDate, setSaleDate] = useState<string>('');

  // Galería de Renders AI del proyecto y Lightbox
  const [galleryProject, setGalleryProject] = useState<ProjectItem | null>(null);
  const [lightboxRender, setLightboxRender] = useState<{ url: string; title: string; date?: string } | null>(null);
  const [openExportMenuId, setOpenExportMenuId] = useState<string | null>(null);
  const [chatModalProject, setChatModalProject] = useState<ProjectItem | null>(null);

  // Sincronizar al montar si hay supabase
  useEffect(() => {
    if (supabaseUser && supabaseTenant) {
      syncCloudProjects();
    }
  }, [supabaseUser, supabaseTenant, syncCloudProjects]);

  const handleManualSync = async () => {
    setIsSyncing(true);
    try {
      await syncCloudProjects();
      showNotification('Proyectos sincronizados con la nube correctamente.');
    } catch (e) {
      showNotification('Error al sincronizar proyectos.', 'info');
    } finally {
      setIsSyncing(false);
    }
  };

  const [adminSubTab, setAdminSubTab] = useState<'projects' | 'access_logs'>('projects');

  // Función de validación de filtro por fecha
  const matchesDateFilter = (
    dateStr?: string,
    preset: DatePreset = 'all',
    startStr: string = '',
    endStr: string = ''
  ) => {
    if (preset === 'all') return true;
    if (!dateStr) return false;

    const targetDate = new Date(dateStr);
    if (isNaN(targetDate.getTime())) return true;

    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    if (preset === 'today') {
      return targetDate >= todayStart;
    }
    if (preset === '7days') {
      const d = new Date(todayStart);
      d.setDate(d.getDate() - 7);
      return targetDate >= d;
    }
    if (preset === '30days') {
      const d = new Date(todayStart);
      d.setDate(d.getDate() - 30);
      return targetDate >= d;
    }
    if (preset === 'this_month') {
      const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
      return targetDate >= monthStart;
    }
    if (preset === 'custom') {
      let matches = true;
      if (startStr) {
        const sDate = new Date(`${startStr}T00:00:00`);
        if (!isNaN(sDate.getTime())) {
          matches = matches && targetDate >= sDate;
        }
      }
      if (endStr) {
        const eDate = new Date(`${endStr}T23:59:59`);
        if (!isNaN(eDate.getTime())) {
          matches = matches && targetDate <= eDate;
        }
      }
      return matches;
    }
    return true;
  };

  // Filtered projects (para usuario gratuito por usuario/email; para empresa Ultra estrictamente por su empresa)
  const cleanCompanyTenantId = (companyTenantId || '').trim().toLowerCase();
  const normalizedCompanyEmails = (companyMemberEmails || []).map((e) => e.trim().toLowerCase()).filter(Boolean);
  const scopedProjects = isFreeUserMode
    ? projects.filter((p) => p.userId === currentUser?.id || p.userEmail === currentUser?.email)
    : isUltraCompanyMode
    ? projects.filter((p) => {
        const pt = (p.tenantId || '').trim().toLowerCase();
        if (pt && cleanCompanyTenantId) return pt === cleanCompanyTenantId;
        if (pt && cleanCompanyTenantId && pt !== cleanCompanyTenantId) return false;
        const pe = (p.userEmail || '').trim().toLowerCase();
        return Boolean(pe && normalizedCompanyEmails.includes(pe));
      })
    : projects;

  const filteredProjects = scopedProjects.filter((p) => {
    const matchesType = selectedType === 'all' || p.type === selectedType;
    const currentStatus = p.status || 'designed';
    const matchesStatus = selectedStatus === 'all' || currentStatus === selectedStatus;
    const matchesSearch =
      p.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      p.client.toLowerCase().includes(searchTerm.toLowerCase()) ||
      p.description.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (p.userName && p.userName.toLowerCase().includes(searchTerm.toLowerCase())) ||
      (p.userEmail && p.userEmail.toLowerCase().includes(searchTerm.toLowerCase())) ||
      (p.userRubro && p.userRubro.toLowerCase().includes(searchTerm.toLowerCase())) ||
      (p.orderNumber && p.orderNumber.toLowerCase().includes(searchTerm.toLowerCase()));

    const targetDateStr = dateTargetField === 'soldDate' ? (p.soldDate || p.date) : p.date;
    const matchesDate = matchesDateFilter(targetDateStr, datePreset, dateStart, dateEnd);

    return matchesType && matchesStatus && matchesSearch && matchesDate;
  });

  const filteredAccessLogs = accessLogs.filter((log) =>
    matchesDateFilter(log.timestamp, logDatePreset, logDateStart, logDateEnd)
  );

  const getProjectCalculatedCost = (proj: ProjectItem): number => {
    if (proj.type === 'kitchen' && proj.data?.cabinets && Array.isArray(proj.data.cabinets) && proj.data.cabinets.length > 0) {
      try {
        const quote = calculateKitchenDualQuote(undefined, undefined, proj.data.cabinets);
        if (quote.totalB2BBrutoClp > 0) return quote.totalB2BBrutoClp;
      } catch (e) {
        console.warn('Error calculando costo B2B de proyecto:', e);
      }
    } else if (proj.type === 'closet' && proj.data?.modules && Array.isArray(proj.data.modules) && proj.data.modules.length > 0) {
      try {
        const quote = calculateClosetDualQuote(proj.data);
        if (quote.totalB2BBrutoClp > 0) return quote.totalB2BBrutoClp;
      } catch (e) {
        console.warn('Error calculando costo B2B de proyecto clóset:', e);
      }
    }
    return proj.totalCostEstimateClp || 0;
  };

  // Métricas rápidas de pipeline
  const totalProjectsCount = scopedProjects.length;
  const soldProjects = scopedProjects.filter((p) => p.status === 'sold' || p.status === 'in_production');
  const soldVolumeClp = soldProjects.reduce((acc, p) => acc + (p.finalSalePriceClp || getProjectCalculatedCost(p) || 0), 0);
  const totalDesignedVolumeClp = scopedProjects.reduce((acc, p) => acc + (getProjectCalculatedCost(p) || 0), 0);
  const conversionRate = totalProjectsCount > 0 ? Math.round((soldProjects.length / totalProjectsCount) * 100) : 0;

  const handleOpenSaleModal = (proj: ProjectItem) => {
    setSaleModalProject(proj);
    setSalePrice(proj.finalSalePriceClp || proj.totalCostEstimateClp || 1500000);
    setSaleOrderNum(proj.orderNumber || `OT-${Math.floor(1000 + Math.random() * 9000)}`);
    setSaleDate(proj.soldDate || new Date().toISOString().split('T')[0]);
  };

  const handleConfirmSale = (e: React.FormEvent) => {
    e.preventDefault();
    if (!saleModalProject) return;

    updateProject(saleModalProject.id, {
      status: 'sold',
      finalSalePriceClp: Number(salePrice) || saleModalProject.totalCostEstimateClp,
      orderNumber: saleOrderNum.trim(),
      soldDate: saleDate || new Date().toISOString().split('T')[0],
    });

    showNotification(`¡Venta registrada con éxito para "${saleModalProject.name}"!`);
    setSaleModalProject(null);
  };

  const handleChangeStatus = (proj: ProjectItem, newStatus: 'designed' | 'quoted' | 'sold' | 'in_production') => {
    if (newStatus === 'sold' && proj.status !== 'sold') {
      handleOpenSaleModal(proj);
    } else {
      updateProject(proj.id, { status: newStatus });
      showNotification(`Estado de "${proj.name}" actualizado a ${getStatusLabel(newStatus)}.`);
    }
  };

  const getStatusLabel = (status?: string) => {
    switch (status) {
      case 'quoted':
        return 'Cotizado';
      case 'sold':
        return 'Vendido';
      case 'in_production':
        return 'En Taller';
      case 'designed':
      default:
        return 'Diseñado (Borrador)';
    }
  };

  const getStatusBadge = (status?: string) => {
    switch (status) {
      case 'sold':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
            ✓ Vendido
          </span>
        );
      case 'in_production':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-purple-500/20 text-purple-400 border border-purple-500/30">
            ⚙ En Taller
          </span>
        );
      case 'quoted':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-amber-500/20 text-amber-400 border border-amber-500/30">
            📋 Cotizado
          </span>
        );
      case 'designed':
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-blue-500/10 text-blue-400 border border-blue-500/20">
            ✏ Diseñado
          </span>
        );
    }
  };

  const showNotification = (text: string, type: 'success' | 'info' = 'success') => {
    setFeedbackMsg({ text, type });
    setTimeout(() => setFeedbackMsg(null), 3000);
  };

  const handleStartEdit = (proj: ProjectItem) => {
    setEditingId(proj.id);
    setEditName(proj.name);
    setEditClient(proj.client);
  };

  const handleSaveEdit = (id: string) => {
    if (editName.trim()) {
      renameProject(id, editName.trim(), editClient.trim());
      showNotification('Proyecto actualizado con éxito.');
    }
    setEditingId(null);
  };

  const handleDuplicate = (id: string) => {
    const newId = duplicateProject(id);
    if (newId) {
      showNotification('Proyecto duplicado.');
    }
  };

  const handleDelete = async (id: string, name: string) => {
    if (window.confirm(`¿Confirmas eliminar permanentemente el proyecto "${name}"?`)) {
      deleteProject(id);
      if (supabaseUser && supabaseTenant) {
        try {
          await deleteProjectFromCloud(id);
        } catch (e) {
          console.warn('Error eliminando proyecto de la nube:', e);
        }
      }
      showNotification('Proyecto eliminado.', 'info');
    }
  };

  const handleOpenInConfigurator = (proj: ProjectItem) => {
    // Record current active project
    useAdminStore.getState().setActiveProjectId(proj.id);

    // Inject data into the target module store
    if (proj.type === 'kitchen') {
      restoreKitchenProjectData(proj.data);
      onLoadProjectToModule('kitchen');
    } else if (proj.type === 'closet') {
      restoreClosetProjectData(proj.data);
      onLoadProjectToModule('closet');
    } else if (proj.type === 'special') {
      const specialState = useSpecialFurnitureStore.getState();
      if (proj.data) {
        if (proj.data.width) specialState.setWidth(proj.data.width);
        if (proj.data.height) specialState.setHeight(proj.data.height);
        if (proj.data.depth) specialState.setDepth(proj.data.depth);
        if (proj.data.abetTextureId) specialState.setBackTexture(proj.data.abetTextureId);
        if (proj.data.woodColor) specialState.setExteriorColor('terracota');
      }
      onLoadProjectToModule('special');
    } else if (proj.type === 'office') {
      const officeState = useOfficeStore.getState();
      if (proj.data) {
        if (proj.data.placedItems) {
          useOfficeStore.setState({ placedItems: proj.data.placedItems });
        }
        if (proj.data.floorPlan) {
          useOfficeStore.setState({ floorPlan: proj.data.floorPlan });
        }
      }
      onLoadProjectToModule('office');
    } else if (proj.type === 'hpl-bathroom') {
      onLoadProjectToModule('hpl-bathroom');
    } else if (proj.type === 'chair') {
      onLoadProjectToModule('chair');
    }
  };

  const handleDownloadPdf = (proj: ProjectItem) => {
    try {
      exportProjectToPdf(proj);
      showNotification(`PDF generado para "${proj.name}".`);
    } catch (e) {
      console.error('Error generating PDF', e);
      alert('Error al generar el PDF del proyecto.');
    }
  };

  const handleDownloadCommercialPdf = (proj: ProjectItem) => {
    try {
      if (proj.type !== 'kitchen') {
        exportProjectToPdf(proj);
        showNotification(`Ficha Comercial PDF descargada para "${proj.name}".`);
        return;
      }
      const kState = useKitchenStore.getState();
      const gState = useClosetStore.getState();
      const cabinets = proj.data?.cabinets || kState.cabinets || [];
      const countertopConfig = proj.data?.countertopConfig || kState.countertopConfig;
      const qstoneCatalog = kState.qstoneCatalog;

      exportKitchenCommercialPdf({
        projectName: proj.name,
        cabinets,
        state: {
          ...gState,
          ...(proj.data || {}),
          structureColor: proj.data?.structureColor || gState.structureColor,
          doorColor: proj.data?.doorColor || gState.doorColor,
          drawerFrontColor: proj.data?.drawerFrontColor || gState.drawerFrontColor,
          showSocle: proj.data?.showSocle ?? kState.showSocle,
          socleHeight: proj.data?.socleHeight || kState.socleHeight,
          socleFinish: proj.data?.socleFinish || kState.socleFinish,
          drawerHardware: proj.data?.drawerHardware || gState.drawerHardware,
          golaSystem: proj.data?.golaSystem || kState.golaSystem,
        },
        countertopConfig,
        qstoneCatalog,
        userInfo: {
          fullName: proj.userName || currentUser?.full_name || proj.client,
          email: proj.userEmail || currentUser?.email,
          phone: proj.userPhone || currentUser?.phone,
          rubro: proj.userRubro || currentUser?.rubro,
          city: proj.userCity || currentUser?.city,
          commune: currentUser?.commune,
          address: currentUser?.address,
        },
        screenshotUrl: proj.thumbnail,
        estimatedTotalClp: proj.totalCostEstimateClp,
        estimatedTotalIncludesIva: true,
      });
      showNotification(`Ficha Comercial y Cotización PDF descargada para "${proj.name}".`);
    } catch (err) {
      console.error('Error al generar PDF comercial:', err);
      exportProjectToPdf(proj);
    }
  };

  const handleDownloadB2BDetailedPdf = (proj: ProjectItem) => {
    try {
      const kState = useKitchenStore.getState();
      const cabinets = proj.data?.cabinets || kState.cabinets || [];
      exportKitchenB2BPricingPdf({
        projectName: proj.name,
        clientName: proj.client || proj.userName || 'Cliente Particular',
        clientEmail: proj.userEmail || currentUser?.email,
        clientPhone: proj.userPhone || currentUser?.phone,
        projectType: proj.type,
        cabinets,
        screenshotUrl: proj.thumbnail,
      });
      showNotification(`PDF con cálculo detallado de cotización B2B generado para "${proj.name}".`);
    } catch (err) {
      console.error('Error al generar PDF de cotización B2B:', err);
      alert('No se pudo generar el PDF de cotización B2B.');
    }
  };

  const handleRequestPurchase = (proj: ProjectItem) => {
    updateProject(proj.id, {
      status: 'quoted',
      soldDate: new Date().toISOString().split('T')[0],
    });
    showNotification(`¡Solicitud enviada! Registrado interés de compra para "${proj.name}".`);
  };

  const handleDownloadExcel = (proj: ProjectItem) => {
    try {
      generateProjectExcel(proj);
      showNotification(`Excel generado para "${proj.name}".`);
    } catch (e) {
      console.error('Error generating Excel', e);
      alert('Error al generar la planilla Excel.');
    }
  };

  const handleDownloadAiRender = (renderUrl: string, projectName: string, index: number) => {
    try {
      const a = document.createElement('a');
      a.href = renderUrl;
      a.download = `render_ai_${projectName.replace(/[^a-zA-Z0-9_-]/g, '_')}_${index + 1}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      showNotification('Render descargado correctamente.');
    } catch (e) {
      console.error('Error al descargar render:', e);
      alert('Error al descargar la imagen del render.');
    }
  };

  const handleDeleteAiRender = (projectId: string, renderId: string) => {
    if (window.confirm('¿Deseas eliminar este render guardado del proyecto?')) {
      useAdminStore.getState().deleteProjectAiRender(projectId, renderId);
      setGalleryProject((prev) => {
        if (!prev || prev.id !== projectId) return prev;
        return {
          ...prev,
          aiRenders: (prev.aiRenders || []).filter((r) => r.id !== renderId),
        };
      });
      showNotification('Render eliminado del proyecto.', 'info');
    }
  };

  const handleCreateNewProject = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;

    let initialData: any = {};
    let estimatedCost = 1500000;

    if (newType === 'kitchen') {
      const quoteNow = calculateKitchenDualQuote();
      initialData = buildKitchenProjectData(quoteNow);
      estimatedCost = quoteNow.totalB2BBrutoClp || 2200000;
    } else if (newType === 'closet') {
      const closetQuote = calculateClosetDualQuote();
      initialData = {
        ...buildClosetProjectData(),
        netPanelsAreaM2: closetQuote.netPanelsAreaM2,
        totalSheets: closetQuote.boardCountEstimated,
        materialCostClp: closetQuote.subtotalMaterialsClp,
        hardwareCostClp: closetQuote.subtotalHardwareClp,
      };
      estimatedCost = closetQuote.totalB2BBrutoClp || 1800000;
    } else if (newType === 'special') {
      const current = useSpecialFurnitureStore.getState();
      initialData = {
        width: current.width,
        height: current.height,
        depth: current.depth,
        thickness: current.thickness,
        abetTextureId: current.backTexture,
      };
      estimatedCost = 1350000;
    } else if (newType === 'office') {
      const current = useOfficeStore.getState();
      initialData = {
        placedItems: current.placedItems,
      };
      estimatedCost = 3200000;
    }

    saveProject({
      name: newName.trim(),
      client: newClient.trim() || 'General',
      type: newType,
      description: newDescription.trim() || 'Proyecto guardado desde Backoffice',
      totalCostEstimateClp: estimatedCost,
      data: initialData,
    });

    if (supabaseUser && supabaseTenant) {
      const cloudTypeMap: Record<ProjectType, 'kitchen' | 'closet' | 'special_furniture'> = {
        kitchen: 'kitchen',
        closet: 'closet',
        special: 'special_furniture',
        'hpl-bathroom': 'special_furniture',
        office: 'special_furniture',
        chair: 'special_furniture',
      };
      saveProjectToCloud({
        code: `PRJ-${Math.floor(1000 + Math.random() * 9000)}`,
        name: newName.trim(),
        client_name: newClient.trim() || 'General',
        project_type: cloudTypeMap[newType],
        status: 'draft',
        total_area_m2: 0,
        total_sheets_count: 0,
        material_cost: estimatedCost * 0.6,
        hardware_cost: estimatedCost * 0.15,
        total_price: estimatedCost,
        config_json: initialData,
      }).catch(console.warn);
    }

    setIsCreatingNew(false);
    setNewName('');
    setNewClient('');
    setNewDescription('');
    showNotification('Nuevo proyecto guardado exitosamente.');
  };

  const getModuleBadge = (type: ProjectType) => {
    switch (type) {
      case 'kitchen':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-blue-500/10 text-blue-400 border border-blue-500/30 rounded text-[10px] font-bold uppercase tracking-wider">
            <LayoutDashboard size={12} /> Cocina
          </span>
        );
      case 'closet':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-orange-500/10 text-orange-400 border border-orange-500/30 rounded text-[10px] font-bold uppercase tracking-wider">
            <Box size={12} /> Clóset
          </span>
        );
      case 'special':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-amber-500/10 text-amber-400 border border-amber-500/30 rounded text-[10px] font-bold uppercase tracking-wider">
            <Sparkles size={12} /> Especial
          </span>
        );
      case 'hpl-bathroom':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-cyan-500/10 text-cyan-400 border border-cyan-500/30 rounded text-[10px] font-bold uppercase tracking-wider">
            <FolderKanban size={12} /> Baños HPL
          </span>
        );
      case 'office':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-indigo-500/10 text-indigo-400 border border-indigo-500/30 rounded text-[10px] font-bold uppercase tracking-wider">
            <Building2 size={12} /> Oficinas
          </span>
        );
      case 'chair':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-purple-500/10 text-purple-400 border border-purple-500/30 rounded text-[10px] font-bold uppercase tracking-wider">
            <Armchair size={12} /> Sillas
          </span>
        );
    }
  };

  return (
    <div className="space-y-6">
      {/* Toast Notification */}
      {feedbackMsg && (
        <div className="p-3 bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 rounded-xl text-xs font-semibold flex items-center gap-2 animate-in fade-in duration-200">
          <Check size={16} />
          {feedbackMsg.text}
        </div>
      )}

      {/* Control de Visualización en Vivo de Precios / Modo Cliente */}
      <LivePricingBackofficeCard />

      {/* Vista de Usuario Gratuito vs Superadministrador */}
      {isFreeUserMode ? (
        /* Banner de Bienvenida Usuario Gratuito */
        <div
          className={`border rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-colors ${
            isLight
              ? 'bg-white border-zinc-200 shadow-sm text-zinc-900'
              : 'bg-zinc-900/90 border-zinc-800 text-white'
          }`}
        >
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <h3 className={`text-base sm:text-lg font-bold ${isLight ? 'text-zinc-900' : 'text-white'}`}>
                Mis Proyectos Guardados
              </h3>
              <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-orange-500/20 text-orange-500 border border-orange-500/30">
                {currentUser?.rubro || 'Diseñador'}
              </span>
            </div>
            <p className={`text-xs max-w-2xl ${isLight ? 'text-zinc-600' : 'text-slate-400'}`}>
              Diseña libremente con todas las funciones del configurador 3D. Desde este panel puedes revisar tus diseños, abrir en 3D, descargar tu cotización comercial en PDF y solicitar la fabricación.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span
              className={`px-3.5 py-2 border rounded-xl text-xs font-semibold flex items-center gap-2 ${
                isLight ? 'bg-zinc-100 border-zinc-200 text-zinc-800' : 'bg-zinc-950 border-zinc-800 text-slate-300'
              }`}
            >
              <FolderKanban size={15} className="text-orange-500" />
              <span>{scopedProjects.length} {scopedProjects.length === 1 ? 'Proyecto' : 'Proyectos'}</span>
            </span>
          </div>
        </div>
      ) : (
        /* Superadmin: Selector de Pestañas (Proyectos vs Registro de Accesos) */
        <div className="space-y-4">
          <div className={`flex items-center gap-2 border-b pb-3 ${isLight ? 'border-zinc-200' : 'border-zinc-800'}`}>
            <button
              onClick={() => setAdminSubTab('projects')}
              className={`px-4 py-2 text-xs font-bold uppercase tracking-wider rounded-xl transition-all flex items-center gap-2 cursor-pointer ${
                adminSubTab === 'projects'
                  ? 'bg-orange-500 text-white shadow-md shadow-orange-500/20'
                  : isLight
                  ? 'bg-zinc-200/80 text-zinc-700 hover:text-zinc-900'
                  : 'bg-zinc-900 text-slate-400 hover:text-white'
              }`}
            >
              <FolderKanban size={14} />
              <span>
                {isUltraCompanyMode
                  ? `Proyectos de ${companyName || 'mi Empresa'} (${scopedProjects.length})`
                  : `Gestión de Proyectos & Pipeline (${scopedProjects.length})`}
              </span>
            </button>
            {!isUltraCompanyMode && (
              <button
                onClick={() => setAdminSubTab('access_logs')}
                className={`px-4 py-2 text-xs font-bold uppercase tracking-wider rounded-xl transition-all flex items-center gap-2 cursor-pointer ${
                  adminSubTab === 'access_logs'
                    ? 'bg-orange-500 text-white shadow-md shadow-orange-500/20'
                    : isLight
                    ? 'bg-zinc-200/80 text-zinc-700 hover:text-zinc-900'
                    : 'bg-zinc-900 text-slate-400 hover:text-white'
                }`}
              >
                <Activity size={14} />
                <span>Registro de Ingresos al Configurador ({accessLogs.length})</span>
              </button>
            )}
          </div>

          {adminSubTab === 'projects' && (
            /* Summary KPI Strip */
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div
                className={`border rounded-xl p-3.5 transition-colors ${
                  isLight ? 'bg-white border-zinc-200 shadow-sm' : 'bg-zinc-900/80 border-zinc-800'
                }`}
              >
                <div className={`text-[10px] uppercase font-bold ${isLight ? 'text-zinc-500' : 'text-zinc-400'}`}>
                  Total en Cartera
                </div>
                <div className={`text-xl font-extrabold mt-0.5 ${isLight ? 'text-zinc-900' : 'text-white'}`}>
                  {totalProjectsCount}
                </div>
                <div className={`text-[10px] font-mono ${isLight ? 'text-zinc-500' : 'text-zinc-500'}`}>
                  ${(totalDesignedVolumeClp / 1000000).toFixed(2)}M CLP est.
                </div>
              </div>

              <div
                className={`border rounded-xl p-3.5 transition-colors ${
                  isLight ? 'bg-emerald-500/5 border-emerald-500/30 shadow-sm' : 'bg-zinc-900/80 border-emerald-500/30'
                }`}
              >
                <div className="text-[10px] uppercase font-bold text-emerald-500 flex items-center justify-between">
                  <span>Ventas Cerradas</span>
                  <span className="text-[9px] bg-emerald-500/20 px-1.5 py-0.2 rounded font-mono font-bold text-emerald-600 dark:text-emerald-300">
                    {conversionRate}% conv.
                  </span>
                </div>
                <div className="text-xl font-extrabold text-emerald-600 dark:text-emerald-400 mt-0.5">{soldProjects.length}</div>
                <div className="text-[10px] text-emerald-600/80 dark:text-emerald-300/80 font-mono">
                  ${(soldVolumeClp / 1000000).toFixed(2)}M CLP real
                </div>
              </div>

              <div
                className={`border rounded-xl p-3.5 transition-colors ${
                  isLight ? 'bg-blue-500/5 border-blue-500/30 shadow-sm' : 'bg-zinc-900/80 border-blue-500/20'
                }`}
              >
                <div className="text-[10px] uppercase font-bold text-blue-500">En Diseño / Borrador</div>
                <div className="text-xl font-extrabold text-blue-600 dark:text-blue-400 mt-0.5">
                  {projects.filter((p) => !p.status || p.status === 'designed').length}
                </div>
                <div className={`text-[10px] font-mono ${isLight ? 'text-zinc-500' : 'text-zinc-500'}`}>
                  Demanda potencial
                </div>
              </div>

              <div
                className={`border rounded-xl p-3.5 transition-colors ${
                  isLight ? 'bg-amber-500/5 border-amber-500/30 shadow-sm' : 'bg-zinc-900/80 border-amber-500/20'
                }`}
              >
                <div className="text-[10px] uppercase font-bold text-amber-500">Cotizados / En Taller</div>
                <div className="text-xl font-extrabold text-amber-600 dark:text-amber-400 mt-0.5">
                  {projects.filter((p) => p.status === 'quoted' || p.status === 'in_production').length}
                </div>
                <div className={`text-[10px] font-mono ${isLight ? 'text-zinc-500' : 'text-zinc-500'}`}>
                  En negociación / taller
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {!isFreeUserMode && !isUltraCompanyMode && adminSubTab === 'access_logs' ? (
        /* Superadmin: Tabla de Registro de Accesos al Configurador */
        <div className="space-y-4">
          <div
            className={`p-4 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2 transition-colors ${
              isLight ? 'bg-white border-zinc-200 shadow-sm' : 'bg-zinc-900/80 border-zinc-800'
            }`}
          >
            <div>
              <h3 className={`text-sm font-bold flex items-center gap-2 ${isLight ? 'text-zinc-900' : 'text-white'}`}>
                <Activity size={16} className="text-orange-500" />
                Registro de Ingresos al Configurador
              </h3>
              <p className={`text-xs ${isLight ? 'text-zinc-500' : 'text-zinc-400'}`}>
                Auditoría en tiempo real de cada diseñador, arquitecto o mueblista que ingresa al configurador 3D.
              </p>
            </div>
            <div
              className={`text-xs font-mono px-3 py-1.5 rounded-lg border shrink-0 ${
                isLight ? 'bg-zinc-100 border-zinc-200 text-zinc-700' : 'bg-zinc-950 border-zinc-800 text-zinc-400'
              }`}
            >
              Total Ingresos: <strong className="text-orange-500 font-bold">{accessLogs.length}</strong>
            </div>
          </div>

          {/* Bar de Filtros de Fecha para Accesos */}
          <div
            className={`p-3 rounded-xl border flex flex-wrap items-center justify-between gap-3 text-xs ${
              isLight ? 'bg-white border-zinc-200' : 'bg-zinc-900/80 border-zinc-800'
            }`}
          >
            <div className="flex flex-wrap items-center gap-2">
              <span className={`text-[11px] font-bold uppercase tracking-wider flex items-center gap-1 ${isLight ? 'text-zinc-500' : 'text-zinc-400'}`}>
                <Calendar size={13} className="text-orange-500" />
                Fecha de Ingreso:
              </span>
              {[
                { id: 'all', label: 'Todas' },
                { id: 'today', label: 'Hoy' },
                { id: '7days', label: 'Últimos 7 días' },
                { id: '30days', label: 'Últimos 30 días' },
                { id: 'this_month', label: 'Este mes' },
                { id: 'custom', label: 'Personalizado' },
              ].map((p) => (
                <button
                  key={p.id}
                  onClick={() => setLogDatePreset(p.id as any)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-all cursor-pointer ${
                    logDatePreset === p.id
                      ? 'bg-orange-500 text-white font-bold shadow-sm'
                      : isLight
                      ? 'bg-zinc-100 text-zinc-600 hover:text-zinc-900'
                      : 'bg-zinc-950 text-zinc-400 hover:text-white'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>

            {logDatePreset === 'custom' && (
              <div className="flex items-center gap-2 animate-in fade-in duration-150">
                <input
                  type="date"
                  value={logDateStart}
                  onChange={(e) => setLogDateStart(e.target.value)}
                  className={`p-1 px-2 border rounded-lg text-xs font-mono ${
                    isLight ? 'bg-zinc-50 border-zinc-300 text-zinc-900' : 'bg-zinc-950 border-zinc-700 text-white'
                  }`}
                />
                <span className={isLight ? 'text-zinc-400' : 'text-zinc-600'}>-</span>
                <input
                  type="date"
                  value={logDateEnd}
                  onChange={(e) => setLogDateEnd(e.target.value)}
                  className={`p-1 px-2 border rounded-lg text-xs font-mono ${
                    isLight ? 'bg-zinc-50 border-zinc-300 text-zinc-900' : 'bg-zinc-950 border-zinc-700 text-white'
                  }`}
                />
              </div>
            )}
          </div>

          {filteredAccessLogs.length === 0 ? (
            <div
              className={`p-12 text-center border rounded-2xl ${
                isLight ? 'bg-white border-zinc-200 shadow-sm' : 'bg-zinc-900/40 border-zinc-800'
              }`}
            >
              <Activity size={40} className={`mx-auto mb-3 ${isLight ? 'text-zinc-400' : 'text-zinc-600'}`} />
              <p className={`text-sm font-semibold ${isLight ? 'text-zinc-700' : 'text-slate-400'}`}>
                No hay registros de ingresos para el rango de fechas seleccionado.
              </p>
              <p className={`text-xs mt-1 ${isLight ? 'text-zinc-500' : 'text-zinc-600'}`}>
                Prueba cambiando el rango de fechas o seleccionando "Todas".
              </p>
            </div>
          ) : (
            <div
              className={`overflow-x-auto rounded-xl border shadow-sm ${
                isLight ? 'border-zinc-200 bg-white' : 'border-zinc-800 shadow-xl'
              }`}
            >
              <table className="w-full text-left text-xs">
                <thead
                  className={`font-bold uppercase tracking-wider text-[10px] border-b ${
                    isLight ? 'bg-zinc-100 text-zinc-700 border-zinc-200' : 'bg-zinc-950 text-zinc-400 border-zinc-800'
                  }`}
                >
                  <tr>
                    <th className="py-3 px-4">Fecha y Hora</th>
                    <th className="py-3 px-4">Usuario / Diseñador</th>
                    <th className="py-3 px-4">Email</th>
                    <th className="py-3 px-4">Teléfono</th>
                    <th className="py-3 px-4">Rubro</th>
                    <th className="py-3 px-4">Ciudad / Comuna</th>
                    <th className="py-3 px-4">Módulo</th>
                  </tr>
                </thead>
                <tbody className={`divide-y ${isLight ? 'divide-zinc-200 bg-white' : 'divide-zinc-800 bg-zinc-900/60'}`}>
                  {filteredAccessLogs.map((log) => (
                    <tr
                      key={log.id}
                      className={`transition-colors ${isLight ? 'hover:bg-zinc-50' : 'hover:bg-zinc-800/40'}`}
                    >
                      <td className={`py-3 px-4 font-mono whitespace-nowrap ${isLight ? 'text-zinc-500' : 'text-zinc-400'}`}>
                        {new Date(log.timestamp).toLocaleString('es-CL')}
                      </td>
                      <td className={`py-3 px-4 font-semibold whitespace-nowrap ${isLight ? 'text-zinc-900' : 'text-white'}`}>
                        {log.userName}
                      </td>
                      <td className={`py-3 px-4 ${isLight ? 'text-zinc-600' : 'text-slate-300'}`}>
                        {log.userEmail}
                      </td>
                      <td className="py-3 px-4 font-mono text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                        {log.userPhone || '-'}
                      </td>
                      <td className="py-3 px-4">
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-orange-500/10 text-orange-600 dark:text-orange-400 border border-orange-500/20">
                          {log.userRubro || 'Diseñador'}
                        </span>
                      </td>
                      <td className={`py-3 px-4 ${isLight ? 'text-zinc-500' : 'text-zinc-400'}`}>
                        {[log.userCity, log.userCommune].filter(Boolean).join(', ') || '-'}
                      </td>
                      <td className={`py-3 px-4 font-medium ${isLight ? 'text-zinc-800' : 'text-slate-200'}`}>
                        {log.module}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <>
          {/* Action & Filter Bar */}
          <div
            className={`space-y-3 p-4 rounded-xl border transition-colors ${
              isLight ? 'bg-white border-zinc-200 shadow-sm' : 'bg-zinc-900/80 border-zinc-800'
            }`}
          >
            <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4">
              {/* Search */}
              <div className="relative flex-1">
                <Search size={16} className={`absolute left-3.5 top-1/2 -translate-y-1/2 ${isLight ? 'text-zinc-400' : 'text-slate-400'}`} />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Buscar por proyecto, cliente, N° OT o descripción..."
                  className={`w-full pl-10 pr-4 py-2 border rounded-lg text-xs focus:outline-none focus:border-orange-500 transition-colors ${
                    isLight
                      ? 'bg-zinc-50 border-zinc-300 text-zinc-900 placeholder:text-zinc-400'
                      : 'bg-zinc-950 border-zinc-800 text-white placeholder:text-zinc-600'
                  }`}
                />
              </div>

              {/* Type Tabs */}
              <div
                className={`flex items-center gap-1 p-1 rounded-lg border overflow-x-auto ${
                  isLight ? 'bg-zinc-100 border-zinc-200' : 'bg-zinc-950 border-zinc-800'
                }`}
              >
                {[
                  { id: 'all', label: 'Todos' },
                  { id: 'kitchen', label: 'Cocinas' },
                  { id: 'closet', label: 'Clósets' },
                  { id: 'office', label: 'Oficinas' },
                  { id: 'special', label: 'Muebles Esp.' },
                  { id: 'hpl-bathroom', label: 'Baños HPL' },
                  { id: 'chair', label: 'Sillas' },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    onClick={() => setSelectedType(tab.id as any)}
                    className={`px-3 py-1.5 rounded-md text-[11px] font-semibold transition-all whitespace-nowrap cursor-pointer ${
                      selectedType === tab.id
                        ? 'bg-orange-500 text-white shadow'
                        : isLight
                        ? 'text-zinc-600 hover:text-zinc-900 hover:bg-zinc-200'
                        : 'text-slate-400 hover:text-slate-200 hover:bg-zinc-900'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {/* Actions Buttons */}
              <div className="flex items-center gap-2 shrink-0">
                {!isFreeUserMode && canClearAllProjects && projects.length > 0 && (
                  <button
                    onClick={() => {
                      if (window.confirm('¿Confirmas eliminar TODOS los proyectos guardados y reiniciar desde cero?')) {
                        clearAllProjects();
                        showNotification('Todos los proyectos han sido eliminados.');
                      }
                    }}
                    className="px-3 py-2 bg-red-500/10 hover:bg-red-500/20 border border-red-500/30 text-red-500 hover:text-red-600 rounded-lg text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all cursor-pointer"
                    title="Eliminar todos los proyectos y partir desde cero"
                  >
                    <Trash2 size={14} />
                    <span className="hidden sm:inline">Vaciar Todo</span>
                  </button>
                )}

                {!isFreeUserMode && supabaseUser && supabaseTenant && (
                  <button
                    onClick={handleManualSync}
                    disabled={isSyncing}
                    className={`px-3 py-2 border text-sky-500 hover:bg-sky-500/10 rounded-lg text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                      isLight ? 'bg-white border-sky-300' : 'bg-zinc-950 border-sky-500/30'
                    }`}
                    title="Sincronizar proyectos con base de datos en la nube"
                  >
                    <RefreshCw size={14} className={isSyncing ? 'animate-spin' : ''} />
                    <span className="hidden sm:inline">{isSyncing ? 'Sincronizando...' : 'Sincronizar Nube'}</span>
                  </button>
                )}

                {/* Create Button */}
                <button
                  onClick={() => setIsCreatingNew(!isCreatingNew)}
                  className="px-4 py-2 bg-gradient-to-r from-orange-500 to-amber-600 hover:from-orange-400 hover:to-amber-500 text-white rounded-lg text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 shadow-md shadow-orange-500/20 transition-all cursor-pointer"
                >
                  <Plus size={16} /> Guardar Nuevo
                </button>
              </div>
            </div>

            {/* Pipeline Status Filter Pills (Only for Superadmin) */}
            {!isFreeUserMode && (
              <div className={`flex items-center gap-2 pt-2 border-t overflow-x-auto text-xs ${isLight ? 'border-zinc-200' : 'border-zinc-800/80'}`}>
                <span className={`text-[11px] font-bold uppercase tracking-wider shrink-0 flex items-center gap-1 ${isLight ? 'text-zinc-500' : 'text-zinc-400'}`}>
                  <Filter size={12} /> Pipeline:
                </span>
                {[
                  { id: 'all', label: 'Todos los estados' },
                  { id: 'designed', label: '✏ Diseñados' },
                  { id: 'quoted', label: '📋 Cotizados' },
                  { id: 'sold', label: '✓ Vendidos' },
                  { id: 'in_production', label: '⚙ En Taller' },
                ].map((st) => (
                  <button
                    key={st.id}
                    onClick={() => setSelectedStatus(st.id as any)}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                      selectedStatus === st.id
                        ? isLight
                          ? 'bg-zinc-900 text-white font-bold shadow'
                          : 'bg-zinc-100 text-zinc-950 font-bold shadow'
                        : isLight
                        ? 'bg-zinc-100 text-zinc-600 hover:text-zinc-900 border border-zinc-200'
                        : 'bg-zinc-950 text-zinc-400 hover:text-white border border-zinc-800'
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>
            )}

            {/* Date Filter Bar */}
            <div className={`flex flex-wrap items-center justify-between gap-2 pt-2 border-t text-xs ${isLight ? 'border-zinc-200' : 'border-zinc-800/80'}`}>
              <div className="flex flex-wrap items-center gap-2">
                <span className={`text-[11px] font-bold uppercase tracking-wider shrink-0 flex items-center gap-1 ${isLight ? 'text-zinc-500' : 'text-zinc-400'}`}>
                  <Calendar size={12} className="text-orange-500" /> Fecha:
                </span>

                {/* Target Date Field Toggle */}
                <select
                  value={dateTargetField}
                  onChange={(e) => setDateTargetField(e.target.value as DateTargetField)}
                  className={`py-1 px-2 border text-[11px] font-semibold rounded-lg focus:outline-none cursor-pointer ${
                    isLight ? 'bg-zinc-100 border-zinc-300 text-zinc-800' : 'bg-zinc-950 border-zinc-800 text-zinc-300'
                  }`}
                  title="Seleccionar criterio de fecha"
                >
                  <option value="date">F. Creación</option>
                  <option value="soldDate">F. Venta (Cierre)</option>
                </select>

                {/* Date Presets */}
                {[
                  { id: 'all', label: 'Todas' },
                  { id: 'today', label: 'Hoy' },
                  { id: '7days', label: 'Últimos 7d' },
                  { id: '30days', label: 'Últimos 30d' },
                  { id: 'this_month', label: 'Este mes' },
                  { id: 'custom', label: 'Personalizado' },
                ].map((dp) => (
                  <button
                    key={dp.id}
                    onClick={() => setDatePreset(dp.id as DatePreset)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                      datePreset === dp.id
                        ? 'bg-orange-500 text-white font-bold shadow-sm'
                        : isLight
                        ? 'bg-zinc-100 text-zinc-600 hover:text-zinc-900 border border-zinc-200'
                        : 'bg-zinc-950 text-zinc-400 hover:text-white border border-zinc-800'
                    }`}
                  >
                    {dp.label}
                  </button>
                ))}
              </div>

              {/* Custom Date Range Selector */}
              {datePreset === 'custom' && (
                <div className="flex items-center gap-2 animate-in fade-in duration-150 shrink-0">
                  <span className={`text-[11px] font-medium ${isLight ? 'text-zinc-500' : 'text-zinc-400'}`}>Desde:</span>
                  <input
                    type="date"
                    value={dateStart}
                    onChange={(e) => setDateStart(e.target.value)}
                    className={`p-1 px-2 border rounded-lg text-xs font-mono focus:border-orange-500 focus:outline-none ${
                      isLight ? 'bg-zinc-50 border-zinc-300 text-zinc-900' : 'bg-zinc-950 border-zinc-700 text-white'
                    }`}
                  />
                  <span className={`text-[11px] font-medium ${isLight ? 'text-zinc-500' : 'text-zinc-400'}`}>Hasta:</span>
                  <input
                    type="date"
                    value={dateEnd}
                    onChange={(e) => setDateEnd(e.target.value)}
                    className={`p-1 px-2 border rounded-lg text-xs font-mono focus:border-orange-500 focus:outline-none ${
                      isLight ? 'bg-zinc-50 border-zinc-300 text-zinc-900' : 'bg-zinc-950 border-zinc-700 text-white'
                    }`}
                  />
                </div>
              )}
            </div>
          </div>

          {/* New Project Form */}
          {isCreatingNew && (
            <form
              onSubmit={handleCreateNewProject}
              className={`p-5 border border-orange-500/40 rounded-xl space-y-4 animate-in fade-in duration-200 ${
                isLight ? 'bg-white shadow-lg' : 'bg-zinc-900/90'
              }`}
            >
              <div className={`flex items-center justify-between border-b pb-3 ${isLight ? 'border-zinc-200' : 'border-zinc-800'}`}>
                <h3 className={`text-sm font-bold uppercase tracking-wider flex items-center gap-2 ${isLight ? 'text-zinc-900' : 'text-white'}`}>
                  <FolderKanban size={18} className="text-orange-500" />
                  Guardar Nuevo Proyecto en Base de Datos
                </h3>
                <button
                  type="button"
                  onClick={() => setIsCreatingNew(false)}
                  className={isLight ? 'text-zinc-500 hover:text-zinc-900' : 'text-slate-400 hover:text-white'}
                >
                  <X size={16} />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className={`block text-[10px] uppercase font-bold mb-1 ${isLight ? 'text-zinc-500' : 'text-slate-400'}`}>Módulo / Tipo</label>
                  <select
                    value={newType}
                    onChange={(e) => setNewType(e.target.value as ProjectType)}
                    className={`w-full p-2 border rounded-lg text-xs focus:border-orange-500 focus:outline-none ${
                      isLight ? 'bg-zinc-50 border-zinc-300 text-zinc-900' : 'bg-zinc-950 border-zinc-700 text-white'
                    }`}
                  >
                    <option value="kitchen">Cocina Planificador 2D/3D</option>
                    <option value="closet">Clóset Paramétrico Modular</option>
                    <option value="office">Mobiliario de Oficina (Space Planning 3D)</option>
                    <option value="special">Mueble Especial Abet & Madera</option>
                    <option value="hpl-bathroom">Cabinas Sanitarias HPL</option>
                    <option value="chair">Diseño y Fabricación de Sillas</option>
                  </select>
                </div>

                <div>
                  <label className={`block text-[10px] uppercase font-bold mb-1 ${isLight ? 'text-zinc-500' : 'text-slate-400'}`}>Nombre del Proyecto</label>
                  <input
                    type="text"
                    required
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="Ej. Casa Molco Lago Ranco"
                    className={`w-full p-2 border rounded-lg text-xs focus:border-orange-500 focus:outline-none ${
                      isLight ? 'bg-zinc-50 border-zinc-300 text-zinc-900 placeholder:text-zinc-400' : 'bg-zinc-950 border-zinc-700 text-white placeholder:text-zinc-600'
                    }`}
                  />
                </div>

                <div>
                  <label className={`block text-[10px] uppercase font-bold mb-1 ${isLight ? 'text-zinc-500' : 'text-slate-400'}`}>Cliente / Referencia</label>
                  <input
                    type="text"
                    value={newClient}
                    onChange={(e) => setNewClient(e.target.value)}
                    placeholder="Ej. Inmobiliaria Sur / Particular"
                    className={`w-full p-2 border rounded-lg text-xs focus:border-orange-500 focus:outline-none ${
                      isLight ? 'bg-zinc-50 border-zinc-300 text-zinc-900 placeholder:text-zinc-400' : 'bg-zinc-950 border-zinc-700 text-white placeholder:text-zinc-600'
                    }`}
                  />
                </div>
              </div>

              <div>
                <label className={`block text-[10px] uppercase font-bold mb-1 ${isLight ? 'text-zinc-500' : 'text-slate-400'}`}>Descripción Técnica</label>
                <input
                  type="text"
                  value={newDescription}
                  onChange={(e) => setNewDescription(e.target.value)}
                  placeholder="Especificaciones, ubicación o notas de cubicación..."
                  className={`w-full p-2 border rounded-lg text-xs focus:border-orange-500 focus:outline-none ${
                    isLight ? 'bg-zinc-50 border-zinc-300 text-zinc-900 placeholder:text-zinc-400' : 'bg-zinc-950 border-zinc-700 text-white placeholder:text-zinc-600'
                  }`}
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsCreatingNew(false)}
                  className={`px-4 py-2 text-xs font-semibold rounded-lg ${
                    isLight ? 'bg-zinc-200 text-zinc-700 hover:bg-zinc-300' : 'bg-zinc-800 text-slate-300 hover:bg-zinc-700'
                  }`}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-orange-500 hover:bg-orange-400 text-white text-xs font-bold uppercase tracking-wider rounded-lg shadow"
                >
                  Guardar Proyecto
                </button>
              </div>
            </form>
          )}

          {/* Projects List */}
          <div className="space-y-3">
            {filteredProjects.length === 0 ? (
              <div className={`p-12 text-center border rounded-2xl ${isLight ? 'bg-white border-zinc-200' : 'bg-zinc-900/40 border-zinc-800'}`}>
                <FolderKanban size={40} className="mx-auto text-zinc-400 mb-3" />
                <p className={`text-sm font-semibold ${isLight ? 'text-zinc-700' : 'text-slate-400'}`}>No se encontraron proyectos guardados.</p>
                <p className={`text-xs mt-1 ${isLight ? 'text-zinc-500' : 'text-zinc-600'}`}>
                  {isFreeUserMode
                    ? 'Diseña tu primera cocina en 3D y pulsa "Guardar Proyecto" para verla aquí.'
                    : 'Guarda un nuevo proyecto o ajusta el filtro de búsqueda.'}
                </p>
              </div>
            ) : (
              filteredProjects.map((proj) => (
                <div
                  key={proj.id}
                  className={`group border rounded-2xl p-4 transition-all flex flex-col xl:flex-row items-start xl:items-center justify-between gap-4 shadow-sm ${
                    isLight
                      ? 'bg-white border-zinc-200/90 hover:border-orange-400 hover:shadow-md text-zinc-900'
                      : 'bg-zinc-900/90 border-zinc-800 hover:border-zinc-700 hover:shadow-lg text-white'
                  }`}
                >
                  {/* Left: Thumbnail Preview + AI Renders Badge */}
                  <div className="flex items-start gap-4 flex-1 min-w-0">
                    <div className="flex flex-col items-center gap-1.5 shrink-0">
                      <div className="w-20 h-20 rounded-xl overflow-hidden border border-zinc-700/60 bg-zinc-950 shrink-0 relative group/thumb shadow-sm">
                        {proj.thumbnail ? (
                          <>
                            <img
                              src={proj.thumbnail}
                              alt={proj.name}
                              className="w-full h-full object-cover object-center group-hover/thumb:scale-105 transition-transform"
                            />
                            <button
                              onClick={() => setLightboxRender({ url: proj.thumbnail!, title: `Vista 3D: ${proj.name}` })}
                              className="absolute inset-0 bg-black/60 opacity-0 group-hover/thumb:opacity-100 flex items-center justify-center text-white text-[10px] font-bold transition-opacity cursor-pointer"
                              title="Ampliar vista 3D"
                            >
                              <Eye size={14} className="mr-1" /> Ver 3D
                            </button>
                          </>
                        ) : proj.aiRenders && proj.aiRenders.length > 0 ? (
                          <>
                            <img
                              src={proj.aiRenders[0].url}
                              alt={proj.name}
                              className="w-full h-full object-cover object-center group-hover/thumb:scale-105 transition-transform"
                            />
                            <button
                              onClick={() => setGalleryProject(proj)}
                              className="absolute inset-0 bg-black/60 opacity-0 group-hover/thumb:opacity-100 flex items-center justify-center text-white text-[10px] font-bold transition-opacity cursor-pointer"
                              title="Ver Renders AI"
                            >
                              <Sparkles size={14} className="mr-1 text-orange-400" /> Ver AI
                            </button>
                          </>
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-zinc-600">
                            <FolderKanban size={24} />
                          </div>
                        )}
                      </div>

                      {/* Badge / Botón Renders IA */}
                      {proj.aiRenders && proj.aiRenders.length > 0 ? (
                        <button
                          onClick={() => setGalleryProject(proj)}
                          className="w-full px-1.5 py-0.5 bg-gradient-to-r from-orange-500/15 to-amber-500/15 hover:from-orange-500/25 hover:to-amber-500/25 border border-orange-500/40 text-orange-400 rounded-md text-[10px] font-extrabold uppercase tracking-wider flex items-center justify-center gap-1 transition-colors cursor-pointer"
                          title="Ver renders con IA guardados para este proyecto"
                        >
                          <Sparkles size={10} className="text-orange-400" />
                          <span>{proj.aiRenders.length} Render{proj.aiRenders.length > 1 ? 's' : ''} IA</span>
                        </button>
                      ) : (
                        <span className="text-[10px] text-zinc-500 font-medium">Sin render IA</span>
                      )}
                    </div>

                    {/* Middle: Details & Metadata */}
                    <div className="space-y-2 flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        {getModuleBadge(proj.type)}
                        {getStatusBadge(proj.status)}

                        {editingId === proj.id ? (
                          <div className="flex items-center gap-2">
                            <input
                              type="text"
                              value={editName}
                              onChange={(e) => setEditName(e.target.value)}
                              className="p-1 px-2 bg-zinc-950 border border-orange-500 rounded text-xs text-white font-bold"
                            />
                            <input
                              type="text"
                              value={editClient}
                              onChange={(e) => setEditClient(e.target.value)}
                              placeholder="Cliente"
                              className="p-1 px-2 bg-zinc-950 border border-zinc-700 rounded text-xs text-slate-300"
                            />
                            <button
                              onClick={() => handleSaveEdit(proj.id)}
                              className="p-1 bg-emerald-500/20 text-emerald-400 hover:bg-emerald-500/30 rounded cursor-pointer"
                              title="Guardar"
                            >
                              <Check size={14} />
                            </button>
                            <button
                              onClick={() => setEditingId(null)}
                              className="p-1 bg-zinc-800 text-slate-400 hover:bg-zinc-700 rounded cursor-pointer"
                              title="Cancelar"
                            >
                              <X size={14} />
                            </button>
                          </div>
                        ) : (
                          <h4 className={`text-sm font-extrabold tracking-tight truncate flex items-center gap-2 ${isLight ? 'text-zinc-900' : 'text-white'}`}>
                            {proj.name}
                            <button
                              onClick={() => handleStartEdit(proj)}
                              className="opacity-0 group-hover:opacity-100 text-zinc-500 hover:text-orange-400 transition-opacity cursor-pointer"
                              title="Editar nombre y cliente"
                            >
                              <Edit3 size={12} />
                            </button>
                          </h4>
                        )}
                      </div>

                      {/* Clean Metadata Badges */}
                      <div className={`flex flex-wrap items-center gap-2 text-[11px] ${isLight ? 'text-zinc-600' : 'text-slate-400'}`}>
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border ${
                          isLight ? 'bg-zinc-100 border-zinc-200 text-zinc-800' : 'bg-zinc-950 border-zinc-800 text-zinc-300'
                        }`}>
                          <User size={11} className="text-zinc-500" />
                          Cliente: <strong className={isLight ? 'text-zinc-900' : 'text-slate-200'}>{proj.client || 'General'}</strong>
                        </span>

                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border ${
                          isLight ? 'bg-zinc-100 border-zinc-200 text-zinc-800' : 'bg-zinc-950 border-zinc-800 text-zinc-300'
                        }`}>
                          <Calendar size={11} className="text-zinc-500" />
                          {proj.date}
                        </span>

                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-orange-500/10 border border-orange-500/20 text-orange-500 font-mono font-bold">
                          Est. ${getProjectCalculatedCost(proj).toLocaleString('es-CL')} CLP
                        </span>

                        {/* Superadmin: Trazabilidad de quién diseñó este proyecto */}
                        {!isFreeUserMode && proj.userName && (
                          <span className={`inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded border ${
                            isLight ? 'bg-zinc-100 border-zinc-300 text-zinc-800' : 'bg-zinc-950 border-zinc-800 text-zinc-300'
                          }`}>
                            <User size={11} className="text-orange-500" />
                            Diseñó: <strong className={isLight ? 'text-zinc-900' : 'text-white'}>{proj.userName}</strong>
                            {proj.userRubro && <span className="text-orange-500">({proj.userRubro})</span>}
                            {proj.userPhone && ` • Tel: ${proj.userPhone}`}
                            {proj.userCity && ` • ${proj.userCity}`}
                          </span>
                        )}

                        {/* Detalle si fue vendido */}
                        {proj.status === 'sold' && canShowPricesInProjects && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-950/80 border border-emerald-500/40 text-emerald-300 font-mono font-bold">
                            Venta: ${(proj.finalSalePriceClp || proj.totalCostEstimateClp || 0).toLocaleString('es-CL')} CLP
                            {proj.orderNumber && ` • OT: ${proj.orderNumber}`}
                          </span>
                        )}
                      </div>

                      {proj.description && (
                        <p className="text-xs text-zinc-500 truncate max-w-2xl">{proj.description}</p>
                      )}
                    </div>
                  </div>

                  {/* Right Actions: Ordered Architecture */}
                  {isFreeUserMode ? (
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        onClick={() => handleOpenInConfigurator(proj)}
                        className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 transition-colors cursor-pointer shadow-sm shadow-emerald-600/30"
                        title="Abrir y editar en el configurador 3D"
                      >
                        <Play size={13} /> Cargar en 3D
                      </button>

                      {proj.aiRenders && proj.aiRenders.length > 0 && (
                        <button
                          onClick={() => setGalleryProject(proj)}
                          className="px-3 py-2 bg-gradient-to-r from-orange-500/15 to-amber-500/15 hover:from-orange-500/25 hover:to-amber-500/25 border border-orange-500/30 text-orange-400 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                          title="Ver Renders AI"
                        >
                          <Sparkles size={13} /> Renders AI ({proj.aiRenders.length})
                        </button>
                      )}

                      <button
                        onClick={() => handleDownloadCommercialPdf(proj)}
                        className="px-3.5 py-2 bg-gradient-to-r from-orange-500 to-amber-600 hover:from-orange-400 hover:to-amber-500 text-white rounded-lg text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 transition-colors cursor-pointer shadow-sm shadow-orange-500/20"
                        title="Descargar Ficha y Cotización Comercial en PDF con Vistas 3D"
                      >
                        <FileText size={14} /> Cotización PDF
                      </button>

                      {proj.status !== 'sold' && (
                        <button
                          onClick={() => handleRequestPurchase(proj)}
                          disabled={proj.status === 'quoted'}
                          className={`px-3 py-2 border rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                            proj.status === 'quoted'
                              ? 'bg-zinc-950 border-emerald-500/40 text-emerald-400 cursor-default'
                              : 'bg-zinc-800 hover:bg-zinc-700 border-zinc-700 text-slate-200'
                          }`}
                          title="Enviar solicitud para fabricar o comprar este proyecto"
                        >
                          <ShoppingBag size={14} className="text-emerald-400" />
                          <span>{proj.status === 'quoted' ? 'Solicitud Enviada' : 'Solicitar Fabricación'}</span>
                        </button>
                      )}

                      <button
                        onClick={() => handleDelete(proj.id, proj.name)}
                        className="p-2 bg-zinc-800/80 hover:bg-red-500/20 text-slate-400 hover:text-red-400 rounded-lg transition-colors cursor-pointer"
                        title="Eliminar proyecto"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  ) : (
                    /* Superadmin: Structured 2-Tier Actions (Clean & Professional) */
                    <div className="flex flex-col items-stretch xl:items-end gap-2 shrink-0 w-full xl:w-auto">
                      {/* Tier 1: Primary Operation & Pipeline Status */}
                      <div className="flex items-center gap-2 justify-end">
                        {/* Pipeline Status Selector */}
                        <select
                          value={proj.status || 'designed'}
                          onChange={(e) => handleChangeStatus(proj, e.target.value as any)}
                          className={`py-1.5 px-2.5 border text-xs rounded-lg font-semibold focus:border-orange-500 focus:outline-none cursor-pointer transition-colors ${
                            isLight ? 'bg-zinc-100 border-zinc-300 text-zinc-900' : 'bg-zinc-950 border-zinc-700 text-slate-300'
                          }`}
                          title="Cambiar estado del proyecto en el pipeline"
                        >
                          <option value="designed">✏ Diseñado</option>
                          <option value="quoted">📋 Cotizado</option>
                          <option value="sold">✓ Vendido</option>
                          <option value="in_production">⚙ En Taller</option>
                        </select>

                        {/* Quick Register Sale Button if not sold */}
                        {canShowPricesInProjects && proj.status !== 'sold' && proj.status !== 'in_production' && (
                          <button
                            onClick={() => handleOpenSaleModal(proj)}
                            className="px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-bold flex items-center gap-1 transition-colors cursor-pointer shadow-sm shadow-emerald-600/30"
                            title="Registrar cierre de venta con precio y N° OT"
                          >
                            <Check size={13} />
                            <span>Registrar Venta</span>
                          </button>
                        )}

                        {/* Open in Configurator (Highlighted CTA) */}
                        <button
                          onClick={() => handleOpenInConfigurator(proj)}
                          className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white border border-emerald-500/40 rounded-lg text-xs font-black uppercase tracking-wider flex items-center gap-1.5 transition-all cursor-pointer shadow-sm shadow-emerald-900/30 active:scale-95"
                          title="Abrir y editar en el configurador 3D"
                        >
                          <Play size={13} className="fill-current" /> Cargar en 3D
                        </button>
                      </div>

                      {/* Tier 2: Documents Dropdown, AI Renders & Tools */}
                      <div className="flex items-center gap-1.5 justify-end relative">
                        {/* Botón Chat Interno de Equipo por Proyecto */}
                        <button
                          onClick={() => setChatModalProject(proj)}
                          className="px-2.5 py-1.5 bg-violet-600/20 hover:bg-violet-600/35 border border-violet-500/40 text-violet-300 rounded-lg text-xs font-bold flex items-center gap-1 transition-colors cursor-pointer"
                          title="Abrir chat interno del equipo para este proyecto"
                        >
                          <MessageSquare size={13} className="text-violet-400" />
                          <span>Chat ({(chatMessagesByProject[proj.id] || []).length})</span>
                        </button>

                        {/* Botón Ver Renders IA (si tiene) */}
                        {proj.aiRenders && proj.aiRenders.length > 0 && (
                          <button
                            onClick={() => setGalleryProject(proj)}
                            className="px-2.5 py-1.5 bg-gradient-to-r from-orange-500/15 to-amber-500/15 hover:from-orange-500/25 hover:to-amber-500/25 border border-orange-500/30 text-orange-400 rounded-lg text-xs font-bold flex items-center gap-1 transition-colors cursor-pointer"
                            title="Ver galería de Renders AI"
                          >
                            <Sparkles size={13} className="text-orange-400" />
                            <span>Renders AI ({proj.aiRenders.length})</span>
                          </button>
                        )}

                        {/* Dropdown Unificado de Documentos / Exportables */}
                        <div className="relative">
                          <button
                            onClick={() => setOpenExportMenuId(openExportMenuId === proj.id ? null : proj.id)}
                            className={`px-2.5 py-1.5 border rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                              isLight
                                ? 'bg-zinc-100 hover:bg-zinc-200 border-zinc-300 text-zinc-800'
                                : 'bg-zinc-800 hover:bg-zinc-700 border-zinc-700 text-slate-200'
                            }`}
                            title="Descargar documentos comerciales y técnicos (PDF / Excel)"
                          >
                            <FileText size={13} className="text-orange-400" />
                            <span>Documentos</span>
                            <ChevronDown size={12} className={`transition-transform duration-200 ${openExportMenuId === proj.id ? 'rotate-180' : ''}`} />
                          </button>

                          {/* Menú Desplegable Flotante */}
                          {openExportMenuId === proj.id && (
                            <div className={`absolute right-0 top-full mt-1.5 w-56 rounded-xl border shadow-2xl z-30 py-1 text-xs animate-in fade-in zoom-in-95 duration-150 ${
                              isLight ? 'bg-white border-zinc-200 text-zinc-800' : 'bg-zinc-950 border-zinc-800 text-zinc-200'
                            }`}>
                              <div className="px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-zinc-500 border-b border-zinc-800/40">
                                Descargar Documentos
                              </div>
                              <button
                                onClick={() => { setOpenExportMenuId(null); handleDownloadCommercialPdf(proj); }}
                                className="w-full px-3 py-2 text-left hover:bg-orange-500/10 hover:text-orange-400 flex items-center gap-2.5 cursor-pointer transition-colors"
                              >
                                <FileText size={14} className="text-orange-400 shrink-0" />
                                <div>
                                  <div className="font-bold">PDF Comercial</div>
                                  <div className="text-[10px] text-zinc-400">Cotización con vistas 3D</div>
                                </div>
                              </button>
                              {canShowCostMargins && (
                                <button
                                  onClick={() => { setOpenExportMenuId(null); handleDownloadB2BDetailedPdf(proj); }}
                                  className="w-full px-3 py-2 text-left hover:bg-indigo-500/10 hover:text-indigo-400 flex items-center gap-2.5 cursor-pointer transition-colors"
                                >
                                  <FileSpreadsheet size={14} className="text-indigo-400 shrink-0" />
                                  <div>
                                    <div className="font-bold">Detalle B2B (Margen)</div>
                                    <div className="text-[10px] text-zinc-400">Placas, herrajes y costos</div>
                                  </div>
                                </button>
                              )}
                              <button
                                onClick={() => { setOpenExportMenuId(null); handleDownloadPdf(proj); }}
                                className="w-full px-3 py-2 text-left hover:bg-zinc-500/10 hover:text-zinc-200 flex items-center gap-2.5 cursor-pointer transition-colors"
                              >
                                <FileText size={14} className="text-zinc-400 shrink-0" />
                                <div>
                                  <div className="font-bold">Ficha Técnica</div>
                                  <div className="text-[10px] text-zinc-400">Planos de fábrica</div>
                                </div>
                              </button>
                              <button
                                onClick={() => { setOpenExportMenuId(null); handleDownloadExcel(proj); }}
                                className="w-full px-3 py-2 text-left hover:bg-emerald-500/10 hover:text-emerald-400 flex items-center gap-2.5 cursor-pointer transition-colors"
                              >
                                <FileSpreadsheet size={14} className="text-emerald-400 shrink-0" />
                                <div>
                                  <div className="font-bold">Planilla Excel</div>
                                  <div className="text-[10px] text-zinc-400">Materiales y despiece</div>
                                </div>
                              </button>
                            </div>
                          )}
                        </div>

                        {/* Duplicar */}
                        <button
                          onClick={() => handleDuplicate(proj.id)}
                          className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                            isLight ? 'bg-zinc-100 hover:bg-zinc-200 text-zinc-600 border border-zinc-200' : 'bg-zinc-800/80 hover:bg-zinc-700 text-slate-400 hover:text-white'
                          }`}
                          title="Duplicar proyecto"
                        >
                          <Copy size={13} />
                        </button>

                        {/* Eliminar */}
                        <button
                          onClick={() => handleDelete(proj.id, proj.name)}
                          className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                            isLight ? 'bg-zinc-100 hover:bg-red-50 text-zinc-500 hover:text-red-600 border border-zinc-200' : 'bg-zinc-800/80 hover:bg-red-500/20 text-slate-400 hover:text-red-400'
                          }`}
                          title="Eliminar proyecto"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </>
      )}

      {/* Modal Registrar Venta */}
      {saleModalProject && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 animate-in fade-in duration-150">
          <div className="bg-zinc-900 border border-zinc-700 w-full max-w-md rounded-2xl shadow-2xl overflow-hidden flex flex-col">
            <div className="px-6 py-4 bg-zinc-950 border-b border-zinc-800 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
                  <Check size={18} />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">Registrar Cierre de Venta</h3>
                  <p className="text-[11px] text-zinc-400">Proyecto: {saleModalProject.name}</p>
                </div>
              </div>
              <button
                onClick={() => setSaleModalProject(null)}
                className="p-1.5 text-zinc-400 hover:text-white rounded-lg"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleConfirmSale} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1">
                  Monto Real de Venta (CLP) <span className="text-emerald-400">*</span>
                </label>
                <input
                  type="number"
                  required
                  value={salePrice}
                  onChange={(e) => setSalePrice(Number(e.target.value))}
                  placeholder="1500000"
                  className="w-full px-3.5 py-2.5 bg-zinc-950 border border-zinc-700 rounded-xl text-sm text-white font-mono focus:border-emerald-500 focus:outline-none"
                />
                <p className="text-[10px] text-zinc-500 mt-1">
                  Presupuesto base diseñado: ${saleModalProject.totalCostEstimateClp?.toLocaleString('es-CL')} CLP
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1">
                    N° Orden / Factura / OT
                  </label>
                  <input
                    type="text"
                    value={saleOrderNum}
                    onChange={(e) => setSaleOrderNum(e.target.value)}
                    placeholder="OT-4029"
                    className="w-full px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-xl text-xs text-white focus:border-emerald-500 focus:outline-none font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1">
                    Fecha de Cierre
                  </label>
                  <input
                    type="date"
                    value={saleDate}
                    onChange={(e) => setSaleDate(e.target.value)}
                    className="w-full px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-xl text-xs text-white focus:border-emerald-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-zinc-800 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setSaleModalProject(null)}
                  className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-slate-300 text-xs font-semibold rounded-xl"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold rounded-xl flex items-center gap-1.5 shadow-lg shadow-emerald-600/20"
                >
                  <Check size={14} /> Confirmar Venta
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Galería de Renders AI del Proyecto */}
      {galleryProject && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-4 animate-in fade-in duration-200">
          <div className={`w-full max-w-4xl max-h-[90vh] rounded-2xl border shadow-2xl flex flex-col overflow-hidden ${
            isLight ? 'bg-white border-zinc-300 text-zinc-900' : 'bg-zinc-900 border-zinc-700 text-white'
          }`}>
            {/* Header del Modal */}
            <div className={`px-6 py-4 border-b flex items-center justify-between ${
              isLight ? 'bg-zinc-50 border-zinc-200' : 'bg-zinc-950 border-zinc-800'
            }`}>
              <div className="flex items-center gap-3">
                <div className="p-2 bg-gradient-to-tr from-orange-500 to-amber-500 text-white rounded-xl shadow-md shadow-orange-500/20">
                  <Sparkles size={18} />
                </div>
                <div>
                  <h3 className="text-base font-extrabold flex items-center gap-2">
                    Renders AI Guardados
                    <span className="px-2 py-0.5 text-[11px] font-bold rounded-full bg-orange-500/20 text-orange-400 border border-orange-500/30">
                      {galleryProject.aiRenders?.length || 0}
                    </span>
                  </h3>
                  <p className={`text-xs ${isLight ? 'text-zinc-500' : 'text-zinc-400'}`}>
                    Proyecto: <strong>{galleryProject.name}</strong> • Cliente: {galleryProject.client || 'Particular'}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setGalleryProject(null)}
                className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                  isLight ? 'text-zinc-500 hover:bg-zinc-200' : 'text-zinc-400 hover:text-white hover:bg-zinc-800'
                }`}
              >
                <X size={18} />
              </button>
            </div>

            {/* Contenido de la Galería */}
            <div className="flex-1 overflow-y-auto p-6">
              {!galleryProject.aiRenders || galleryProject.aiRenders.length === 0 ? (
                <div className="p-12 text-center space-y-3">
                  <Camera size={40} className="mx-auto text-zinc-500" />
                  <p className="text-sm font-semibold text-zinc-400">Aún no hay renders generados con IA para este proyecto.</p>
                  <p className="text-xs text-zinc-500 max-w-md mx-auto">
                    Abre el proyecto en 3D y pulsa en "Render AI" para generar imágenes fotorrealistas con iluminación natural.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                  {galleryProject.aiRenders.map((renderItem, rIdx) => (
                    <div
                      key={renderItem.id || rIdx}
                      className={`group/item border rounded-xl overflow-hidden flex flex-col transition-all shadow-sm ${
                        isLight ? 'bg-zinc-50 border-zinc-200 hover:shadow-md' : 'bg-zinc-950 border-zinc-800 hover:border-zinc-700'
                      }`}
                    >
                      {/* Imagen con Overlay de Zoom */}
                      <div className="relative aspect-[4/3] bg-black overflow-hidden group/img">
                        <img
                          src={renderItem.url}
                          alt={`Render ${rIdx + 1}`}
                          className="w-full h-full object-cover object-center group-hover/img:scale-105 transition-transform duration-300"
                        />
                        <button
                          onClick={() => setLightboxRender({
                            url: renderItem.url,
                            title: `Render Fotográfico #${rIdx + 1} - ${galleryProject.name}`,
                            date: renderItem.createdAt ? new Date(renderItem.createdAt).toLocaleDateString('es-CL') : undefined
                          })}
                          className="absolute inset-0 bg-black/50 opacity-0 group-hover/img:opacity-100 flex items-center justify-center text-white text-xs font-bold transition-opacity cursor-pointer gap-1.5"
                        >
                          <Eye size={16} /> Ver Pantalla Completa
                        </button>
                      </div>

                      {/* Metadatos del Render */}
                      <div className="p-3.5 flex-1 flex flex-col justify-between space-y-2.5">
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="font-extrabold text-orange-400">Render #{rIdx + 1}</span>
                            <span className="text-zinc-500 text-[10px]">
                              {renderItem.createdAt ? new Date(renderItem.createdAt).toLocaleDateString('es-CL') : ''}
                            </span>
                          </div>
                          {renderItem.environment && (
                            <div className="text-[10px] text-zinc-400 truncate">
                              🏞️ {renderItem.environment}
                            </div>
                          )}
                          {renderItem.lighting && (
                            <div className="text-[10px] text-zinc-400 truncate">
                              ☀️ {renderItem.lighting}
                            </div>
                          )}
                        </div>

                        {/* Botones de Acción */}
                        <div className="flex items-center gap-2 pt-2 border-t border-zinc-800/40">
                          <button
                            onClick={() => handleDownloadAiRender(renderItem.url, galleryProject.name, rIdx)}
                            className="flex-1 px-3 py-1.5 bg-orange-500 hover:bg-orange-400 text-black font-extrabold text-xs rounded-lg flex items-center justify-center gap-1.5 transition-colors cursor-pointer shadow-sm shadow-orange-500/20"
                            title="Descargar este render en alta resolución"
                          >
                            <Download size={13} />
                            <span>Descargar</span>
                          </button>
                          <button
                            onClick={() => handleDeleteAiRender(galleryProject.id, renderItem.id)}
                            className="p-1.5 text-zinc-500 hover:text-red-400 hover:bg-red-500/10 rounded-lg transition-colors cursor-pointer"
                            title="Eliminar este render del proyecto"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Footer */}
            <div className={`px-6 py-3 border-t flex items-center justify-between text-xs ${
              isLight ? 'bg-zinc-50 border-zinc-200 text-zinc-500' : 'bg-zinc-950 border-zinc-800 text-zinc-400'
            }`}>
              <span>Todos los renders generados quedan vinculados de manera segura a este proyecto.</span>
              <button
                onClick={() => setGalleryProject(null)}
                className="px-4 py-1.5 bg-zinc-800 hover:bg-zinc-700 text-white rounded-lg text-xs font-semibold cursor-pointer"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Chat Interno por Proyecto */}
      {chatModalProject && (
        <ProjectInternalChat
          projectId={chatModalProject.id}
          projectName={chatModalProject.name}
          projectClient={chatModalProject.client}
          actor={{
            name: currentUser?.full_name || supabaseUser?.full_name || 'Equipo Arquify',
            email: currentUser?.email || supabaseUser?.email || '',
            role: ultraRole || (currentUser?.ultraTeamRole as UltraTeamRole) || 'superadmin_dueno',
          }}
          isLight={isLight}
          onClose={() => setChatModalProject(null)}
        />
      )}

      {/* Modal Lightbox a Pantalla Completa */}
      {lightboxRender && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/95 backdrop-blur-lg p-3 animate-in fade-in duration-150">
          <div className="relative w-full max-w-6xl max-h-[96vh] flex flex-col items-center">
            {/* Barra superior de herramientas */}
            <div className="w-full flex items-center justify-between text-white pb-3 px-2">
              <div className="flex items-center gap-2">
                <Sparkles size={16} className="text-orange-400" />
                <span className="font-bold text-sm truncate">{lightboxRender.title}</span>
                {lightboxRender.date && (
                  <span className="text-xs text-zinc-400">({lightboxRender.date})</span>
                )}
              </div>
              <div className="flex items-center gap-3">
                <button
                  onClick={() => {
                    const a = document.createElement('a');
                    a.href = lightboxRender.url;
                    a.download = `render_hd_${Date.now()}.png`;
                    document.body.appendChild(a);
                    a.click();
                    document.body.removeChild(a);
                  }}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-orange-500 hover:bg-orange-400 text-black font-extrabold text-xs uppercase tracking-wider rounded-lg shadow-md cursor-pointer"
                >
                  <Download size={14} /> Descargar HD
                </button>
                <button
                  onClick={() => setLightboxRender(null)}
                  className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 cursor-pointer"
                >
                  <X size={20} />
                </button>
              </div>
            </div>

            {/* Imagen Principal */}
            <div className="relative rounded-2xl overflow-hidden border border-white/10 shadow-2xl bg-black flex items-center justify-center max-h-[86vh]">
              <img
                src={lightboxRender.url}
                alt="Vista previa"
                className="max-h-[86vh] max-w-full object-contain mx-auto"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function safeStringifyValue(v: any): string {
  if (v === null || v === undefined) return '';
  if (typeof v !== 'object') return String(v);
  const seen = new Set();
  try {
    return JSON.stringify(v, (key, value) => {
      if (typeof value === 'object' && value !== null) {
        if (seen.has(value)) return '[Circular]';
        seen.add(value);
      }
      return value;
    });
  } catch (e) {
    return String(v);
  }
}

function downloadWorkbook(wb: any, filename: string) {
  try {
    const wbout = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
    const blob = new Blob([wbout], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      document.body.removeChild(a);
      window.URL.revokeObjectURL(url);
    }, 100);
  } catch (err) {
    console.error('Fallback XLSX download error, trying XLSX.writeFile:', err);
    XLSX.writeFile(wb, filename);
  }
}

function formatTechnicalParam(key: string, value: any, customTextures?: any[]): { label: string; displayValue: string } | null {
  const k = key.toLowerCase();

  // Omitir variables internas de motor 3D / canvas sin valor para el usuario o fábrica
  if (k.includes('mesh') || k.includes('camera') || k.includes('position') || k.includes('rotation') || k.includes('vertex') || k.includes('vertices')) {
    return null;
  }

  if (key === 'cabinets') {
    if (!Array.isArray(value) || value.length === 0) {
      return { label: 'Composición de Módulos', displayValue: '0 módulos configurados' };
    }
    const summaryList = value.map((c: any, i: number) => {
      const name = c.name || c.variant || 'Módulo';
      const w = c.width || 60;
      const h = c.height || 80;
      const d = c.depth || 60;
      return `${i + 1}. ${name} (${w} x ${h} x ${d} cm)`;
    }).join(' | ');
    return { label: 'Composición de Módulos', displayValue: `${value.length} Módulo(s): ${summaryList}` };
  }

  if (key === 'roomConfig') {
    if (!value || typeof value !== 'object') return null;
    const typeStr = value.type === 'l_shape' ? 'Forma en L' : (value.type === 'u_shape' ? 'Forma en U' : 'Rectangular');
    const h = value.wallHeight ? `${value.wallHeight} cm` : '250 cm';
    const th = value.wallThickness ? `${value.wallThickness} cm` : '20 cm';
    return { label: 'Geometría del Ambiente', displayValue: `Ambiente ${typeStr} (Altura Muros: ${h}, Espesor Muros: ${th})` };
  }

  if (key === 'doorColor') {
    const name = getFriendlyColorName(value, customTextures);
    return { label: 'Color / Melamina Frentes y Puertas', displayValue: `${name} (${value})` };
  }

  if (key === 'structureColor') {
    const name = getFriendlyColorName(value, customTextures);
    return { label: 'Color / Melamina Estructura e Interiores', displayValue: `${name} (${value})` };
  }

  if (key === 'thickness') {
    const num = Number(value);
    const mm = !isNaN(num) ? (num >= 1.2 ? Math.round(num * 10) : 18) : 18;
    return { label: 'Espesor Base Tablero', displayValue: `${mm} mm` };
  }

  if (key === 'showSocle') {
    return { label: 'Zócalo de Piso', displayValue: value ? 'Incluido (Aluminio Satinado 10 cm)' : 'Sin Zócalo (Patas libres / a la vista)' };
  }

  if (key === 'socleHeight') {
    return { label: 'Altura de Zócalo', displayValue: `${value} cm` };
  }

  if (key === 'socleFinish') {
    return { label: 'Acabado de Zócalo', displayValue: value === 'black' ? 'Negro Mate' : 'Aluminio Satinado' };
  }

  if (key === 'golaSystem') {
    return { label: 'Sistema de Apertura Gola', displayValue: value === 'aluminum' ? 'Perfil Gola Aluminio' : (value === 'black' ? 'Perfil Gola Negro Mate' : 'Tiradores / Manillas Sobrepuestas') };
  }

  if (key === 'drawerHardware') {
    return { label: 'Marca Herrajes de Cajón', displayValue: String(value) };
  }

  if (key === 'assemblyType') {
    return { label: 'Sistema de Ensamble', displayValue: value === 'minifix' ? 'Minifix Perno + Excéntrica (Desarmable)' : 'Tornillo Soberbio / Spax' };
  }

  // Traducción genérica de claves camelCase
  const prettyKey = key
    .replace(/([A-Z])/g, ' $1')
    .replace(/^./, str => str.toUpperCase());

  const formattedVal = typeof value === 'object' ? safeStringifyValue(value) : String(value);
  return { label: prettyKey, displayValue: formattedVal };
}

function applySheetStyles(ws: any, sheetType: 'b2b' | 'parts' | 'summary', colWidths: number[]) {
  if (!ws || !ws['!ref']) return;
  const range = XLSX.utils.decode_range(ws['!ref']);
  const totalCols = range.e.c;
  const totalRows = range.e.r;

  ws['!cols'] = colWidths.map((w) => ({ wch: w }));

  const thinBorder = {
    top: { style: 'thin', color: { rgb: 'E2E8F0' } },
    bottom: { style: 'thin', color: { rgb: 'E2E8F0' } },
    left: { style: 'thin', color: { rgb: 'E2E8F0' } },
    right: { style: 'thin', color: { rgb: 'E2E8F0' } },
  };

  for (let R = 0; R <= totalRows; ++R) {
    for (let C = 0; C <= totalCols; ++C) {
      const cellAddress = XLSX.utils.encode_cell({ c: C, r: R });
      if (!ws[cellAddress]) {
        ws[cellAddress] = { v: '', t: 's' };
      }
      const cell = ws[cellAddress];
      const valStr = String(cell.v ?? '');

      if (R === 0) {
        cell.s = {
          fill: { patternType: 'solid', fgColor: { rgb: '1E293B' } },
          font: { name: 'Calibri', bold: true, size: 12, color: { rgb: 'FFFFFF' } },
          alignment: { horizontal: 'left', vertical: 'center' },
        };
      } else if (sheetType === 'b2b') {
        if (R === 6 || R === 13) {
          cell.s = {
            fill: { patternType: 'solid', fgColor: { rgb: 'F1F5F9' } },
            font: { name: 'Calibri', bold: true, size: 10.5, color: { rgb: '0F172A' } },
            alignment: { horizontal: 'left', vertical: 'center' },
            border: {
              top: { style: 'medium', color: { rgb: 'CBD5E1' } },
              bottom: { style: 'medium', color: { rgb: 'CBD5E1' } },
            },
          };
        } else if (R >= 1 && R <= 4) {
          if (C === 0) {
            cell.s = {
              fill: { patternType: 'solid', fgColor: { rgb: 'F8FAFC' } },
              font: { name: 'Calibri', bold: true, size: 10, color: { rgb: '475569' } },
              alignment: { horizontal: 'left', vertical: 'center' },
              border: thinBorder,
            };
          } else if (C === 1) {
            cell.s = {
              fill: { patternType: 'solid', fgColor: { rgb: 'FFFFFF' } },
              font: { name: 'Calibri', bold: true, size: 10, color: { rgb: '0F172A' } },
              alignment: { horizontal: 'left', vertical: 'center' },
              border: thinBorder,
            };
          }
        } else if (R >= 7 && R <= 11) {
          if (C === 0) {
            cell.s = {
              fill: { patternType: 'solid', fgColor: { rgb: 'F8FAFC' } },
              font: { name: 'Calibri', bold: true, size: 9.5, color: { rgb: '334155' } },
              alignment: { horizontal: 'left', vertical: 'center' },
              border: thinBorder,
            };
          } else if (C === 1) {
            cell.s = {
              fill: { patternType: 'solid', fgColor: { rgb: 'FFFFFF' } },
              font: { name: 'Calibri', bold: true, size: 9.5, color: { rgb: '0F172A' } },
              alignment: { horizontal: 'left', vertical: 'center' },
              border: thinBorder,
            };
          }
        } else if (R === 14) {
          cell.s = {
            fill: { patternType: 'solid', fgColor: { rgb: 'F97316' } },
            font: { name: 'Calibri', bold: true, size: 10, color: { rgb: 'FFFFFF' } },
            alignment: { horizontal: 'center', vertical: 'center' },
            border: {
              top: { style: 'medium', color: { rgb: 'EA580C' } },
              bottom: { style: 'medium', color: { rgb: 'EA580C' } },
              left: { style: 'thin', color: { rgb: 'FDBA74' } },
              right: { style: 'thin', color: { rgb: 'FDBA74' } },
            },
          };
        } else if (valStr.includes('SUBTOTAL B2B NETO') || valStr.includes('I.V.A.') || valStr.includes('TOTAL COSTO B2B')) {
          const isTotal = valStr.includes('TOTAL COSTO B2B');
          cell.s = {
            fill: { patternType: 'solid', fgColor: { rgb: isTotal ? 'FEF3C7' : 'F8FAFC' } },
            font: { name: 'Calibri', bold: true, size: isTotal ? 11 : 10, color: { rgb: isTotal ? 'B45309' : '1E293B' } },
            alignment: { horizontal: 'right', vertical: 'center' },
            border: {
              top: { style: isTotal ? 'medium' : 'thin', color: { rgb: 'F59E0B' } },
              bottom: { style: isTotal ? 'double' : 'thin', color: { rgb: 'B45309' } },
              left: { style: 'thin', color: { rgb: 'E2E8F0' } },
              right: { style: 'thin', color: { rgb: 'E2E8F0' } },
            },
          };
        } else if (R > 14) {
          const isNum = typeof cell.v === 'number';
          const align = C === 0 || C === 3 || C === 4 ? 'center' : (C >= 5 || isNum ? 'right' : 'left');
          cell.s = {
            fill: { patternType: 'solid', fgColor: { rgb: R % 2 === 0 ? 'FAFAFA' : 'FFFFFF' } },
            font: { name: 'Calibri', size: 9.5, color: { rgb: '0F172A' }, bold: C === 6 },
            alignment: { horizontal: align, vertical: 'center' },
            border: thinBorder,
          };
          if (typeof cell.v === 'number' && C >= 5) {
            cell.z = '$#,##0';
          }
        }
      } else if (sheetType === 'parts') {
        if (R === 1) {
          cell.s = {
            fill: { patternType: 'solid', fgColor: { rgb: '1E293B' } },
            font: { name: 'Calibri', bold: true, size: 10, color: { rgb: 'FFFFFF' } },
            alignment: { horizontal: 'center', vertical: 'center' },
            border: {
              top: { style: 'medium', color: { rgb: '0F172A' } },
              bottom: { style: 'medium', color: { rgb: '0F172A' } },
              left: { style: 'thin', color: { rgb: '475569' } },
              right: { style: 'thin', color: { rgb: '475569' } },
            },
          };
        } else if (R > 1) {
          const isNum = typeof cell.v === 'number';
          const align = C === 0 || C === 5 || C === 6 || C === 7 ? 'center' : (isNum ? 'right' : 'left');
          cell.s = {
            fill: { patternType: 'solid', fgColor: { rgb: R % 2 === 0 ? 'F8FAFC' : 'FFFFFF' } },
            font: { name: 'Calibri', size: 9.5, color: { rgb: '0F172A' }, bold: C === 1 || C === 5 },
            alignment: { horizontal: align, vertical: 'center' },
            border: thinBorder,
          };
          if (typeof cell.v === 'number' && (C === 2 || C === 3 || C === 4)) {
            cell.z = '#,##0.0';
          }
        }
      } else if (sheetType === 'summary') {
        if (R === 7) {
          cell.s = {
            fill: { patternType: 'solid', fgColor: { rgb: 'F1F5F9' } },
            font: { name: 'Calibri', bold: true, size: 10.5, color: { rgb: '0F172A' } },
            alignment: { horizontal: 'left', vertical: 'center' },
            border: {
              top: { style: 'medium', color: { rgb: 'CBD5E1' } },
              bottom: { style: 'medium', color: { rgb: 'CBD5E1' } },
            },
          };
        } else if (R >= 1 && R <= 5) {
          if (C === 0) {
            cell.s = {
              fill: { patternType: 'solid', fgColor: { rgb: 'F8FAFC' } },
              font: { name: 'Calibri', bold: true, size: 10, color: { rgb: '475569' } },
              alignment: { horizontal: 'left', vertical: 'center' },
              border: thinBorder,
            };
          } else {
            cell.s = {
              fill: { patternType: 'solid', fgColor: { rgb: 'FFFFFF' } },
              font: { name: 'Calibri', bold: true, size: 10, color: { rgb: '0F172A' } },
              alignment: { horizontal: 'left', vertical: 'center' },
              border: thinBorder,
            };
          }
        } else if (R > 7) {
          if (C === 0) {
            cell.s = {
              fill: { patternType: 'solid', fgColor: { rgb: 'F8FAFC' } },
              font: { name: 'Calibri', bold: true, size: 9.5, color: { rgb: '334155' } },
              alignment: { horizontal: 'left', vertical: 'center' },
              border: thinBorder,
            };
          } else {
            cell.s = {
              fill: { patternType: 'solid', fgColor: { rgb: 'FFFFFF' } },
              font: { name: 'Calibri', size: 9.5, color: { rgb: '0F172A' } },
              alignment: { horizontal: 'left', vertical: 'center', wrapText: true },
              border: thinBorder,
            };
          }
        }
      }
    }
  }
}

function generateProjectExcel(project: ProjectItem) {
  const wb = XLSX.utils.book_new();

  const cabinets = (project.data?.cabinets && Array.isArray(project.data.cabinets) && project.data.cabinets.length > 0)
    ? project.data.cabinets
    : useKitchenStore.getState().cabinets;

  // 1. Hoja B2B Fábrica y Cotización Industrial
  try {
    const quote = calculateKitchenDualQuote(35, 0, cabinets);
    const dataB2B: any[] = [
      ['ORDEN DE COMPRA & PLANILLA B2B - FÁBRICA DE MOBILIARIO ARQUIFY'],
      ['PROYECTO:', project.name],
      ['CLIENTE:', project.client || 'Cliente Registrado'],
      ['TIPO:', project.type.toUpperCase()],
      ['FECHA:', project.date || new Date().toLocaleDateString('es-CL')],
      [],
      ['MÉTRICAS INDUSTRIALES DE PRODUCCIÓN:'],
      ['Módulos Totales:', quote.cabinetsCount],
      ['Piezas de Producción:', quote.partsCount],
      ['Superficie Neta de Paneles (sin mermas):', `${quote.netPanelsAreaM2.toFixed(2)} m²`],
      ['Tarifa de Manufactura CNC:', `$${quote.manufacturingRatePerM2.toLocaleString('es-CL')} CLP / m²`],
      ['Metros Totales de Tapacanto PVC:', `${quote.edgeBandingTotalMeters} m`],
      [],
      ['DESGLOSE DETALLADO DE MATERIALES E INSUMOS B2B:'],
      ['Categoría', 'Concepto / Insumo', 'Detalle Técnico', 'Cantidad', 'Unidad', 'Costo Unit. CLP', 'Subtotal CLP'],
    ];

    quote.b2bItems.forEach((item) => {
      dataB2B.push([
        item.category.toUpperCase(),
        item.name,
        item.detail,
        item.qty,
        item.unit,
        item.unitCostClp,
        item.totalCostClp,
      ]);
    });

    dataB2B.push(
      [],
      ['', '', '', '', '', 'SUBTOTAL B2B NETO:', quote.totalB2BNetoClp],
      ['', '', '', '', '', 'I.V.A. (19%):', quote.ivaB2BClp],
      ['', '', '', '', '', 'TOTAL COSTO B2B BRUTO CLP:', quote.totalB2BBrutoClp]
    );

    const wsB2B = XLSX.utils.aoa_to_sheet(dataB2B);
    applySheetStyles(wsB2B, 'b2b', [18, 38, 42, 12, 14, 18, 20]);
    XLSX.utils.book_append_sheet(wb, wsB2B, 'Pedido B2B Fábrica');
  } catch (e) {
    console.warn('Could not generate B2B quote sheet in Excel:', e);
  }

  // 2. Hoja de Despiece de Piezas para Taller
  try {
    const parts = generateKitchenPartsList(cabinets);
    if (parts && parts.length > 0) {
      const partsRows: any[] = [
        ['DESPIECE TÉCNICO DE PIEZAS Y CANTEADO PARA TALLER'],
        ['N°', 'Pieza', 'Largo (mm)', 'Ancho (mm)', 'Espesor (mm)', 'Cant.', 'Cantos Largos', 'Cantos Anchos', 'Material / Tono', 'Notas / Módulo'],
      ];

      parts.forEach((p, idx) => {
        const matName = getFriendlyColorName(p.material, useClosetStore.getState().customTextures);
        partsRows.push([
          idx + 1,
          p.name,
          p.length,
          p.width,
          p.thickness,
          p.qty,
          `${p.edgeL1 ? 'L1 ' : ''}${p.edgeL2 ? 'L2' : ''}`.trim() || 'Sin canto',
          `${p.edgeW1 ? 'W1 ' : ''}${p.edgeW2 ? 'W2' : ''}`.trim() || 'Sin canto',
          matName || 'Melamina 18mm',
          p.notes || `Módulo ${(p.moduleIndex || 0) + 1}`,
        ]);
      });

      const wsParts = XLSX.utils.aoa_to_sheet(partsRows);
      applySheetStyles(wsParts, 'parts', [8, 26, 14, 14, 14, 10, 16, 16, 28, 28]);
      XLSX.utils.book_append_sheet(wb, wsParts, 'Despiece de Piezas');
    }
  } catch (e) {
    console.warn('Could not generate parts cut list in Excel:', e);
  }

  // 3. Hoja de Datos del Proyecto (Ficha Técnica Formateada)
  const technicalParamsRows: any[] = [];
  if (project.data) {
    Object.entries(project.data).forEach(([k, v]) => {
      const formatted = formatTechnicalParam(k, v);
      if (formatted) {
        technicalParamsRows.push([formatted.label, formatted.displayValue]);
      }
    });
  }

  const summaryRows = [
    ['ARQUIFY 3D - FICHA TÉCNICA Y PARÁMETROS DEL PROYECTO'],
    ['Proyecto:', project.name],
    ['Cliente:', project.client || 'Cliente Particular'],
    ['Tipo:', project.type.toUpperCase()],
    ['Fecha de Registro:', project.date],
    ['Presupuesto B2B Estimado CLP:', `$${(project.totalCostEstimateClp || 0).toLocaleString('es-CL')}`],
    [''],
    ['ESPECIFICACIONES TÉCNICAS CONFIGURADAS:'],
    ...technicalParamsRows,
  ];

  const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
  applySheetStyles(wsSummary, 'summary', [38, 70]);
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Ficha Técnica');

  const filename = `${project.name.toLowerCase().replace(/[^a-z0-9]/g, '_')}_materiales_b2b.xlsx`;
  downloadWorkbook(wb, filename);
}
