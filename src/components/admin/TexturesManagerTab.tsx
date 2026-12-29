import React, { useState, useRef, useMemo, useEffect } from 'react';
import {
  Sparkles,
  Upload,
  Plus,
  Trash2,
  Check,
  X,
  RotateCcw,
  Palette,
  Search,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Building,
  DollarSign,
  Percent,
  Filter,
  Eye,
  Info,
  Pencil
} from 'lucide-react';
import { useAdminStore, CustomTextureItem, ProviderItem, SupplyItem } from '../../store/adminStore';
import { useUltraTeamStore } from '../../store/ultraTeamStore';
import { useStore as useClosetStore } from '../../store';
import { useKitchenStore } from '../../store/kitchenStore';

type EdgeBandingKey = '0.5' | '1.0' | '1.5' | '2.0';
type TapacantoTagKey = EdgeBandingKey | 'HPL_SAME';

interface EdgeBandingDraftRow {
  enabled: boolean;
  salePriceClp: number;
  commissionPct: number;
  existingSupplyId?: string;
}

type EdgeBandingDraftMap = Record<EdgeBandingKey, EdgeBandingDraftRow>;

const EDGE_BANDING_THICKNESS_OPTIONS: Array<{
  key: EdgeBandingKey;
  label: string;
  codeSuffix: string;
  defaultPriceClp: number;
  subtitle: string;
}> = [
  { key: '0.5', label: '0.5 mm', codeSuffix: '05', defaultPriceClp: 220, subtitle: 'Delgado · interiores y cantos no expuestos' },
  { key: '1.0', label: '1.0 mm', codeSuffix: '10', defaultPriceClp: 380, subtitle: 'Semi-grueso · uso general' },
  { key: '1.5', label: '1.5 mm', codeSuffix: '15', defaultPriceClp: 520, subtitle: 'Intermedio reforzado' },
  { key: '2.0', label: '2.0 mm', codeSuffix: '20', defaultPriceClp: 680, subtitle: 'Anti-impacto · puertas y frentes' },
];

const buildTapacantoTag = (textureId: string, key: TapacantoTagKey) => `[TEX:${textureId}|TC:${key}]`;

const buildTapacantoCode = (suffix: string, rawCode: string, textureId: string) => {
  const base = (rawCode || textureId)
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  return `TC-${suffix}-${base || 'DEC'}`;
};

const isHplAbetDecorative = (cat: string, brandOrProvider?: string, texName?: string) => {
  const p = (brandOrProvider || '').toLowerCase();
  const n = (texName || '').toLowerCase();
  return cat === 'hpl_autor' || p.includes('abet') || n.includes('abet') || n.includes('hpl');
};

const findLinkedTapacantoSupply = (
  suppliesList: SupplyItem[],
  textureId: string,
  key: TapacantoTagKey,
  fallbackCode?: string
): SupplyItem | undefined => {
  const tag = buildTapacantoTag(textureId, key);
  const byTag = suppliesList.find((s) => Boolean(s.notes && s.notes.includes(tag)));
  if (byTag) return byTag;
  if (fallbackCode) {
    const upperCode = fallbackCode.toUpperCase();
    return suppliesList.find((s) => (s.code || '').toUpperCase() === upperCode);
  }
  return undefined;
};

const createDefaultEdgeBandingDraft = (defaultCommPct: number): EdgeBandingDraftMap => ({
  '0.5': { enabled: false, salePriceClp: 220, commissionPct: defaultCommPct },
  '1.0': { enabled: false, salePriceClp: 380, commissionPct: defaultCommPct },
  '1.5': { enabled: false, salePriceClp: 520, commissionPct: defaultCommPct },
  '2.0': { enabled: false, salePriceClp: 680, commissionPct: defaultCommPct },
});

interface TexturesManagerTabProps {
  currentProviderId?: string; // Si se encuentra en sesión de proveedor
  currentProviderName?: string;
  isSuperAdmin?: boolean;
  ultraTenantKey?: string;
  ultraCompanyName?: string;
}

function compressImageFile(file: File, maxDim = 800, quality = 0.82): Promise<string> {
  return new Promise((resolve) => {
    if (file.type === 'image/svg+xml' || file.name.toLowerCase().endsWith('.svg')) {
      const reader = new FileReader();
      reader.onload = (e) => resolve((e.target?.result as string) || '');
      reader.readAsDataURL(file);
      return;
    }

    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        let width = img.width;
        let height = img.height;
        if (width > maxDim || height > maxDim) {
          if (width > height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, width, height);
          resolve(canvas.toDataURL('image/jpeg', quality));
        } else {
          resolve((e.target?.result as string) || '');
        }
      };
      img.onerror = () => resolve((e.target?.result as string) || '');
      img.src = (e.target?.result as string) || '';
    };
    reader.readAsDataURL(file);
  });
}

export function TexturesManagerTab({
  currentProviderId,
  currentProviderName,
  isSuperAdmin = true,
  ultraTenantKey,
  ultraCompanyName,
}: TexturesManagerTabProps) {
  const {
    textures,
    providers,
    supplies,
    addTexture,
    updateTexture,
    toggleTextureActive,
    approveTexture,
    rejectTexture,
    deleteTexture,
    resetTexturesToDefault,
    syncCloudTextures,
    saveTextureToCloud,
    addSupply,
    updateSupply,
    deleteSupply,
    syncCloudSupplies,
    saveSupplyToCloud,
    themeMode
  } = useAdminStore();
  const {
    companyTexturesByTenant,
    companyCustomSuppliesByTenant,
    addCompanyTexture,
    updateCompanyTexture,
    toggleCompanyTextureActive,
    deleteCompanyTexture,
    addCompanyCustomSupply,
    updateCompanyCustomSupply,
    deleteCompanyCustomSupply,
  } = useUltraTeamStore();
  const isLight = themeMode === 'light';
  const cleanUltraKey = (ultraTenantKey || '').trim().toLowerCase();
  const isUltraCompanyMode = !isSuperAdmin && Boolean(cleanUltraKey);
  const sourceTextures: CustomTextureItem[] = isUltraCompanyMode
    ? companyTexturesByTenant[cleanUltraKey] || []
    : textures;
  const activeSupplies: SupplyItem[] = isUltraCompanyMode
    ? companyCustomSuppliesByTenant[cleanUltraKey] || []
    : supplies;

  useEffect(() => {
    if (!isUltraCompanyMode) {
      void syncCloudTextures();
      void syncCloudSupplies();
    }
  }, [syncCloudTextures, syncCloudSupplies, isUltraCompanyMode]);

  const matchedProvider = useMemo(() => {
    if (!currentProviderId && !currentProviderName) return undefined;
    return providers.find(
      (p) =>
        (currentProviderId && p.id === currentProviderId) ||
        (currentProviderName && p.name.toLowerCase().includes(currentProviderName.toLowerCase())) ||
        (currentProviderName && currentProviderName.toLowerCase().includes(p.name.toLowerCase()))
    );
  }, [providers, currentProviderId, currentProviderName]);

  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCat, setSelectedCat] = useState<'all' | 'maderas' | 'solidos' | 'hpl_autor' | 'piedras_marmoles' | 'cubiertas_madera' | 'revestimientos_ripados'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('all');
  const [selectedProviderFilter, setSelectedProviderFilter] = useState<string>(
    matchedProvider?.id || currentProviderId || 'all'
  );
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingTextureId, setEditingTextureId] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [toastMsg, setToastMsg] = useState<{ type: 'success' | 'warning' | 'info'; text: string } | null>(null);
  const [approvalMode, setApprovalMode] = useState<'approved' | 'pending'>(isSuperAdmin ? 'approved' : 'pending');

  // Form State para nueva terminación
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [selectedProviderId, setSelectedProviderId] = useState<string>(
    matchedProvider?.id || currentProviderId || (providers[0]?.id ?? 'prov-masisa')
  );
  const [category, setCategory] = useState<'maderas' | 'solidos' | 'hpl_autor' | 'piedras_marmoles' | 'cubiertas_madera' | 'revestimientos_ripados'>('maderas');
  const [finish, setFinish] = useState('Poro Sincronizado');
  const [thicknessMm, setThicknessMm] = useState<number>(18);
  const [sheetWidthM, setSheetWidthM] = useState<number>(1.83);
  const [sheetHeightM, setSheetHeightM] = useState<number>(2.50);
  const [sheetFormat, setSheetFormat] = useState('1.83 x 2.50 m');
  const [priceSheetClp, setPriceSheetClp] = useState(48000); // Valor de venta final
  const [stock, setStock] = useState<number>(30); // Stock disponible en planchas
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [edgeBandingDraft, setEdgeBandingDraft] = useState<EdgeBandingDraftMap>(() =>
    createDefaultEdgeBandingDraft(isUltraCompanyMode ? 0 : 15)
  );
  const [allowSameHplEdgeBanding, setAllowSameHplEdgeBanding] = useState<boolean>(false);
  const [existingSameHplSupplyId, setExistingSameHplSupplyId] = useState<string | undefined>(undefined);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Obtener proveedor activo del formulario
  const currentSelectedProvider = useMemo(() => {
    if (isUltraCompanyMode) {
      return {
        id: cleanUltraKey,
        name: ultraCompanyName || currentProviderName || 'Mi Empresa Ultra',
        commissionPercentage: 0,
      };
    }
    return providers.find((p) => p.id === selectedProviderId) || matchedProvider || providers[0] || {
      id: currentProviderId || 'prov-default',
      name: currentProviderName || 'Proveedor General',
      commissionPercentage: 15
    };
  }, [isUltraCompanyMode, cleanUltraKey, ultraCompanyName, providers, selectedProviderId, matchedProvider, currentProviderId, currentProviderName]);

  const commissionPct = currentSelectedProvider.commissionPercentage ?? 15;
  const arquifyRetainedClp = Math.round((priceSheetClp * commissionPct) / 100);
  const providerNetPayoutClp = priceSheetClp - arquifyRetainedClp;
  const isCurrentFormHplAbet = useMemo(
    () => isHplAbetDecorative(category, currentSelectedProvider.name, name),
    [category, currentSelectedProvider.name, name]
  );

  // Actualizar % comisión por defecto en filas de tapacanto aún no activadas al cambiar proveedor
  useEffect(() => {
    setEdgeBandingDraft((prev) => {
      let changed = false;
      const next = { ...prev };
      EDGE_BANDING_THICKNESS_OPTIONS.forEach((opt) => {
        if (!next[opt.key].enabled && next[opt.key].commissionPct !== commissionPct) {
          next[opt.key] = { ...next[opt.key], commissionPct };
          changed = true;
        }
      });
      return changed ? next : prev;
    });
  }, [commissionPct]);

  // Mapa de tapacantos vinculados por decorativo para mostrar badges en las tarjetas del catálogo
  const tapacantosByTextureId = useMemo(() => {
    const map: Record<string, { thicknesses: EdgeBandingKey[]; sameHpl: boolean }> = {};
    const tagRegex = /\[TEX:([^|\]]+)\|TC:(0\.5|1\.0|1\.5|2\.0|HPL_SAME)\]/;
    activeSupplies.forEach((sup) => {
      if (!sup.notes) return;
      const match = sup.notes.match(tagRegex);
      if (!match) return;
      const texId = match[1];
      const tcKey = match[2] as TapacantoTagKey;
      if (!map[texId]) {
        map[texId] = { thicknesses: [], sameHpl: false };
      }
      if (tcKey === 'HPL_SAME') {
        map[texId].sameHpl = true;
      } else if (!map[texId].thicknesses.includes(tcKey)) {
        map[texId].thicknesses.push(tcKey);
      }
    });
    return map;
  }, [activeSupplies]);

  // Formato m² según ancho y largo métricos
  const calculatedM2 = useMemo(() => {
    const w = Number(sheetWidthM) || 1.83;
    const h = Number(sheetHeightM) || 2.50;
    return Math.max(0.1, Math.round(w * h * 1000) / 1000);
  }, [sheetWidthM, sheetHeightM]);

  const priceM2Clp = Math.round(priceSheetClp / calculatedM2);

  const isMyTexture = (t: CustomTextureItem) => {
    if (isSuperAdmin || isUltraCompanyMode) return true;
    const targetId = matchedProvider?.id || currentProviderId;
    const targetName = matchedProvider?.name || currentProviderName;
    if (targetId && t.providerId === targetId) return true;
    if (targetName) {
      const tn = targetName.toLowerCase();
      const brand = (t.brand || '').toLowerCase();
      const pName = (t.providerName || '').toLowerCase();
      if (brand.includes(tn) || tn.includes(brand) || pName.includes(tn) || tn.includes(pName)) return true;
    }
    return false;
  };

  // Conteo de pendientes de VB
  const pendingCount = useMemo(() => {
    return sourceTextures.filter((t) => isMyTexture(t) && t.approvalStatus === 'pending').length;
  }, [sourceTextures, isSuperAdmin, isUltraCompanyMode, matchedProvider, currentProviderId, currentProviderName]);

  const approvedCount = useMemo(() => {
    return sourceTextures.filter((t) => isMyTexture(t) && (t.approvalStatus === 'approved' || !t.approvalStatus)).length;
  }, [sourceTextures, isSuperAdmin, isUltraCompanyMode, matchedProvider, currentProviderId, currentProviderName]);

  // Filtrado de texturas
  const filteredTextures = sourceTextures.filter((t) => {
    // Aislamiento RBAC estricto si es sesión de proveedor
    if (!isMyTexture(t)) return false;

    // Filtro por proveedor si aplica (Superadmin)
    if (!isUltraCompanyMode && selectedProviderFilter !== 'all') {
      const p = providers.find((pr) => pr.id === selectedProviderFilter);
      const matchesProvider =
        t.providerId === selectedProviderFilter ||
        (p && t.providerName?.toLowerCase().includes(p.name.toLowerCase())) ||
        (p && t.brand.toLowerCase().includes(p.name.toLowerCase()));
      if (!matchesProvider) return false;
    }

    // Filtro por estado de aprobación
    const currentApproval = t.approvalStatus || 'approved';
    if (statusFilter !== 'all' && currentApproval !== statusFilter) {
      return false;
    }

    // Filtro por categoría
    if (selectedCat !== 'all' && t.category !== selectedCat) {
      return false;
    }

    // Filtro por texto
    if (searchTerm.trim()) {
      const st = searchTerm.toLowerCase();
      const match =
        t.name.toLowerCase().includes(st) ||
        t.code.toLowerCase().includes(st) ||
        t.brand.toLowerCase().includes(st) ||
        (t.providerName && t.providerName.toLowerCase().includes(st)) ||
        t.finish.toLowerCase().includes(st);
      if (!match) return false;
    }

    return true;
  });

  const showToast = (text: string, type: 'success' | 'warning' | 'info' = 'success') => {
    setToastMsg({ text, type });
    setTimeout(() => setToastMsg(null), 4000);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (!file.type.startsWith('image/') && !file.name.toLowerCase().endsWith('.svg')) {
        alert('Por favor seleccione un archivo de imagen (.jpg, .png, .svg, .webp)');
        return;
      }
      try {
        const compressed = await compressImageFile(file, 800, 0.82);
        setPreviewUrl(compressed);
      } catch (err) {
        console.error('Error al procesar la imagen:', err);
      }
    }
  };

  const handleStartCreate = () => {
    setEditingTextureId(null);
    setName('');
    setCode('');
    setFinish('Poro Sincronizado');
    setThicknessMm(18);
    setSheetWidthM(1.83);
    setSheetHeightM(2.50);
    setPriceSheetClp(48000);
    setStock(30);
    setPreviewUrl('');
    setEdgeBandingDraft(createDefaultEdgeBandingDraft(commissionPct));
    setAllowSameHplEdgeBanding(false);
    setExistingSameHplSupplyId(undefined);
    setIsFormOpen(true);
  };

  const handleStartEdit = (tex: CustomTextureItem) => {
    setEditingTextureId(tex.id);
    setName(tex.name);
    setCode(tex.code || '');
    if (tex.providerId) {
      setSelectedProviderId(tex.providerId);
    }
    setCategory(tex.category);
    setFinish(tex.finish || 'Poro Sincronizado');
    setThicknessMm(tex.thicknessMm || 18);
    setSheetWidthM(tex.sheetWidthM || 1.83);
    setSheetHeightM(tex.sheetHeightM || 2.50);
    setPriceSheetClp(tex.priceSheetClp || 48000);
    setStock(tex.stock ?? 30);
    setPreviewUrl(tex.previewUrl || tex.url || '');

    const provMatch = providers.find(
      (p) => p.id === tex.providerId || p.name === tex.providerName || p.name === tex.brand
    );
    const defaultComm = isUltraCompanyMode
      ? 0
      : tex.commissionPercentage ?? provMatch?.commissionPercentage ?? commissionPct;
    const loadedDraft = createDefaultEdgeBandingDraft(defaultComm);

    EDGE_BANDING_THICKNESS_OPTIONS.forEach((opt) => {
      const expectedCode = buildTapacantoCode(opt.codeSuffix, tex.code || '', tex.id);
      const linked = findLinkedTapacantoSupply(activeSupplies, tex.id, opt.key, expectedCode);
      if (linked) {
        loadedDraft[opt.key] = {
          enabled: true,
          salePriceClp: Number(linked.priceClp) || opt.defaultPriceClp,
          commissionPct:
            linked.commissionPercentage !== undefined && linked.commissionPercentage !== null
              ? Number(linked.commissionPercentage)
              : defaultComm,
          existingSupplyId: linked.id,
        };
      }
    });
    setEdgeBandingDraft(loadedDraft);

    const sameHplCode = buildTapacantoCode('HPL', tex.code || '', tex.id);
    const linkedSameHpl = findLinkedTapacantoSupply(activeSupplies, tex.id, 'HPL_SAME', sameHplCode);
    setAllowSameHplEdgeBanding(Boolean(linkedSameHpl));
    setExistingSameHplSupplyId(linkedSameHpl?.id);

    setIsFormOpen(true);
  };

  const syncTapacantoSuppliesForTexture = async (params: {
    textureId: string;
    textureName: string;
    textureCode: string;
    textureFinish: string;
    textureThicknessMm: number;
    resolvedImageUrl: string;
    providerId: string;
    providerName: string;
    isHplAbet: boolean;
  }): Promise<{ savedCount: number; sameHplSaved: boolean }> => {
    const {
      textureId,
      textureName,
      textureCode,
      textureFinish,
      textureThicknessMm,
      resolvedImageUrl,
      providerId,
      providerName,
      isHplAbet,
    } = params;

    const latestSupplies: SupplyItem[] = isUltraCompanyMode
      ? useUltraTeamStore.getState().companyCustomSuppliesByTenant[cleanUltraKey] || []
      : useAdminStore.getState().supplies || [];

    const edgeWidthMm = textureThicknessMm > 19 ? Math.round(textureThicknessMm + 4) : 22;
    let savedCount = 0;

    for (const opt of EDGE_BANDING_THICKNESS_OPTIONS) {
      const row = edgeBandingDraft[opt.key];
      const expectedCode = buildTapacantoCode(opt.codeSuffix, textureCode, textureId);
      const existing =
        (row.existingSupplyId ? latestSupplies.find((s) => s.id === row.existingSupplyId) : undefined) ||
        findLinkedTapacantoSupply(latestSupplies, textureId, opt.key, expectedCode);

      if (row.enabled) {
        const salePrice = Math.max(0, Math.round(Number(row.salePriceClp) || 0));
        const commRowPct = isUltraCompanyMode
          ? 0
          : Math.max(0, Math.min(100, Number(row.commissionPct) || 0));
        const arquifyFee = Math.round((salePrice * commRowPct) / 100);
        const netProviderPrice = Math.max(0, salePrice - arquifyFee);

        const supplyPayload: Omit<SupplyItem, 'id'> = {
          category: 'herrajes',
          name: `Tapacanto ${opt.label} — ${textureName}`,
          code: expectedCode,
          spec: `Tapacanto PVC/ABS ${opt.label} x ${edgeWidthMm} mm coordinado con ${textureName}${
            textureFinish ? ` (${textureFinish})` : ''
          }`,
          unit: 'Metro lineal',
          priceClp: salePrice,
          providerNetPriceClp: netProviderPrice,
          commissionPercentage: commRowPct,
          unitFormat: 'metro_lineal',
          coveragePerUnitM2: 1,
          imageUrl: resolvedImageUrl,
          supplier: providerName,
          stockRef: existing?.stockRef ?? 500,
          providerId,
          notes: `Tapacanto ${opt.label} coordinado para ${textureName} ${buildTapacantoTag(textureId, opt.key)}`,
        };

        if (isUltraCompanyMode) {
          if (existing) {
            updateCompanyCustomSupply(cleanUltraKey, existing.id, supplyPayload);
          } else {
            addCompanyCustomSupply(cleanUltraKey, supplyPayload);
          }
        } else if (existing) {
          updateSupply(existing.id, supplyPayload);
        } else {
          const createdSupplyId = addSupply(supplyPayload, { skipCloudSync: true });
          await saveSupplyToCloud(createdSupplyId, true);
        }
        savedCount += 1;
      } else if (existing) {
        if (isUltraCompanyMode) {
          deleteCompanyCustomSupply(cleanUltraKey, existing.id);
        } else {
          deleteSupply(existing.id);
        }
      }
    }

    // Opción especial HPL Abet: Mismo Laminado HPL (tiras continuas en optimización de corte)
    const sameHplCode = buildTapacantoCode('HPL', textureCode, textureId);
    const existingSameHpl =
      (existingSameHplSupplyId
        ? latestSupplies.find((s) => s.id === existingSameHplSupplyId)
        : undefined) || findLinkedTapacantoSupply(latestSupplies, textureId, 'HPL_SAME', sameHplCode);

    let sameHplSaved = false;
    if (isHplAbet && allowSameHplEdgeBanding) {
      const sameHplWidthMm = Math.max(21, Math.round((textureThicknessMm <= 2 ? 18 : textureThicknessMm) + 6));
      const sameHplPayload: Omit<SupplyItem, 'id'> = {
        category: 'herrajes',
        name: `Canto Mismo Laminado HPL (0.9 mm) — ${textureName}`,
        code: sameHplCode,
        spec: `Tiras continuas de la misma plancha HPL 0.9 mm x ${sameHplWidthMm} mm (incluidas en optimización de corte 3050x1300 mm)`,
        unit: 'Metro lineal',
        priceClp: 0,
        providerNetPriceClp: 0,
        commissionPercentage: 0,
        unitFormat: 'metro_lineal',
        coveragePerUnitM2: 1,
        imageUrl: resolvedImageUrl,
        supplier: providerName,
        stockRef: existingSameHpl?.stockRef ?? 999,
        providerId,
        notes: `Canto con el mismo laminado HPL Abet (cortado en tiras desde la plancha) ${buildTapacantoTag(textureId, 'HPL_SAME')}`,
      };

      if (isUltraCompanyMode) {
        if (existingSameHpl) {
          updateCompanyCustomSupply(cleanUltraKey, existingSameHpl.id, sameHplPayload);
        } else {
          addCompanyCustomSupply(cleanUltraKey, sameHplPayload);
        }
      } else if (existingSameHpl) {
        updateSupply(existingSameHpl.id, sameHplPayload);
      } else {
        const createdHplSupId = addSupply(sameHplPayload, { skipCloudSync: true });
        await saveSupplyToCloud(createdHplSupId, true);
      }
      sameHplSaved = true;
    } else if (existingSameHpl) {
      if (isUltraCompanyMode) {
        deleteCompanyCustomSupply(cleanUltraKey, existingSameHpl.id);
      } else {
        deleteSupply(existingSameHpl.id);
      }
    }

    return { savedCount, sameHplSaved };
  };

  const handleCreateTexture = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;
    if (!name.trim() || !previewUrl) {
      alert('Por favor ingrese un nombre y cargue una imagen o textura para el renderizado.');
      return;
    }

    const formattedFormat = `${sheetWidthM} x ${sheetHeightM} m`;
    setIsSaving(true);

    try {
      if (isUltraCompanyMode) {
        const companyBrand = ultraCompanyName || currentProviderName || 'Mi Empresa';
        const payload = {
          name: name.trim(),
          code: code.trim() || `EMP-${Math.floor(Math.random() * 9000 + 1000)}`,
          brand: companyBrand,
          category,
          finish,
          sheetFormat: formattedFormat,
          thicknessMm: Number(thicknessMm) || 18,
          sheetWidthM: Number(sheetWidthM),
          sheetHeightM: Number(sheetHeightM),
          priceSheetClp: Number(priceSheetClp),
          priceM2Clp,
          url: previewUrl,
          previewUrl: previewUrl,
          active: true,
          providerId: cleanUltraKey,
          providerName: companyBrand,
          commissionPercentage: 0,
          providerNetPriceClp: Number(priceSheetClp),
          approvalStatus: 'approved' as const,
          stock: Math.max(0, Number(stock) || 0),
        };
        if (editingTextureId) {
          updateCompanyTexture(cleanUltraKey, editingTextureId, payload);
          const tcSync = await syncTapacantoSuppliesForTexture({
            textureId: editingTextureId,
            textureName: payload.name,
            textureCode: payload.code,
            textureFinish: payload.finish,
            textureThicknessMm: payload.thicknessMm,
            resolvedImageUrl: payload.url,
            providerId: cleanUltraKey,
            providerName: companyBrand,
            isHplAbet: isCurrentFormHplAbet,
          });
          const tcSuffix =
            tcSync.savedCount > 0 || tcSync.sameHplSaved
              ? ` · ${tcSync.savedCount} tapacanto(s)${tcSync.sameHplSaved ? ' + Mismo HPL' : ''} sincronizados en insumos.`
              : '';
          showToast(
            `Terminación privada "${name.trim()}" actualizada para ${companyBrand}${tcSuffix}`,
            'success'
          );
        } else {
          const createdCompanyTex = addCompanyTexture(cleanUltraKey, payload);
          const tcSync = await syncTapacantoSuppliesForTexture({
            textureId: createdCompanyTex.id,
            textureName: payload.name,
            textureCode: payload.code,
            textureFinish: payload.finish,
            textureThicknessMm: payload.thicknessMm,
            resolvedImageUrl: payload.url,
            providerId: cleanUltraKey,
            providerName: companyBrand,
            isHplAbet: isCurrentFormHplAbet,
          });
          const tcSuffix =
            tcSync.savedCount > 0 || tcSync.sameHplSaved
              ? ` · ${tcSync.savedCount} tapacanto(s)${tcSync.sameHplSaved ? ' + Mismo HPL' : ''} cargados en insumos.`
              : '';
          showToast(
            `Terminación privada "${name.trim()}" cargada para ${companyBrand}${tcSuffix}`,
            'success'
          );
        }
        setIsFormOpen(false);
        setEditingTextureId(null);
        setName('');
        setCode('');
        setPreviewUrl('');
        setEdgeBandingDraft(createDefaultEdgeBandingDraft(0));
        setAllowSameHplEdgeBanding(false);
        setExistingSameHplSupplyId(undefined);
        return;
      }

      if (editingTextureId) {
        const existingTex = textures.find((t) => t.id === editingTextureId);
        const resolvedCode = code.trim() || existingTex?.code || `PRV-${Math.floor(Math.random() * 9000 + 1000)}`;
        const isStone =
          category === 'piedras_marmoles' ||
          currentSelectedProvider.name.toLowerCase().includes('qstone') ||
          currentSelectedProvider.name.toLowerCase().includes('sysprotec') ||
          name.toLowerCase().includes('qstone');

        updateTexture(
          editingTextureId,
          {
            name: name.trim(),
            code: resolvedCode,
            brand: currentSelectedProvider.name,
            category,
            finish,
            sheetFormat: formattedFormat,
            thicknessMm: Number(thicknessMm) || 18,
            sheetWidthM: Number(sheetWidthM),
            sheetHeightM: Number(sheetHeightM),
            priceSheetClp: Number(priceSheetClp),
            priceM2Clp,
            url: previewUrl,
            previewUrl: previewUrl,
            providerId: currentSelectedProvider.id,
            providerName: currentSelectedProvider.name,
            commissionPercentage: commissionPct,
            providerNetPriceClp: providerNetPayoutClp,
            stock: Math.max(0, Number(stock) || 0)
          },
          { skipCloudSync: true }
        );

        const cloudRes = await saveTextureToCloud(editingTextureId, false);
        const resolvedUrl = cloudRes.texture?.url || previewUrl;

        const tcSync = await syncTapacantoSuppliesForTexture({
          textureId: editingTextureId,
          textureName: name.trim(),
          textureCode: resolvedCode,
          textureFinish: finish,
          textureThicknessMm: Number(thicknessMm) || 18,
          resolvedImageUrl: resolvedUrl,
          providerId: currentSelectedProvider.id,
          providerName: currentSelectedProvider.name,
          isHplAbet: isCurrentFormHplAbet,
        });

        // Sincronizar catálogo 3D activo si está aprobado
        const currentApprovalStatus = existingTex?.approvalStatus || 'approved';
        const isWoodCountertop = category === 'cubiertas_madera' || category === 'revestimientos_ripados';
        if (currentApprovalStatus === 'approved' && !isWoodCountertop) {
          if (!isStone) {
            const closetStore = useClosetStore.getState();
            if (closetStore.customTextures) {
              closetStore.setCustomTextures([
                ...closetStore.customTextures.filter((t) => t.id !== editingTextureId),
                { id: editingTextureId, name: name.trim(), url: resolvedUrl },
              ]);
            }
          } else {
            const isSintered = name.toLowerCase().includes('sinteriz') || category === 'piedras_marmoles';
            useKitchenStore.getState().addQstoneCatalogItem({
              id: editingTextureId,
              code: code.trim() || 'QS-CUSTOM',
              name: name.trim(),
              materialType: isSintered ? 'sinterizado' : 'quarzo',
              thicknessMm: name.includes('20') ? 20 : (name.includes('18') ? 18 : 12),
              priceM2Clp: priceM2Clp || Math.round(priceSheetClp / 3.965) || 280000,
              sheetWidthMm: 3200,
              sheetHeightMm: 1600,
              colorHex: resolvedUrl.startsWith('#') ? resolvedUrl : '#F5F5F7',
              textureUrl: resolvedUrl,
              finish: finish || 'Pulido Seda',
              description: `${currentSelectedProvider.name} - Formato Placa`,
              active: true,
            });
          }
        }

        const tcEditSuffix =
          tcSync.savedCount > 0 || tcSync.sameHplSaved
            ? ` · ${tcSync.savedCount} tapacanto(s)${tcSync.sameHplSaved ? ' + Mismo HPL' : ''} sincronizados en Lista de Insumos.`
            : '';

        if (cloudRes.ok) {
          showToast(`Terminación "${name}" actualizada y guardada en PostgreSQL (Railway).${tcEditSuffix}`, 'success');
        } else {
          showToast(
            `Terminación "${name}" actualizada localmente, pero no se pudo guardar en PostgreSQL: ${cloudRes.error || 'Sin conexión'}${tcEditSuffix}`,
            'warning'
          );
        }
        setIsFormOpen(false);
        setEditingTextureId(null);
        setName('');
        setCode('');
        setPreviewUrl('');
        setEdgeBandingDraft(createDefaultEdgeBandingDraft(commissionPct));
        setAllowSameHplEdgeBanding(false);
        setExistingSameHplSupplyId(undefined);
        return;
      }

      // Si quien crea es un proveedor o superadmin especificando flujo de aprobación:
      const initialApprovalStatus = isSuperAdmin ? approvalMode : 'pending';
      const resolvedNewCode = code.trim() || `PRV-${Math.floor(Math.random() * 9000 + 1000)}`;

      const newId = addTexture(
        {
          name: name.trim(),
          code: resolvedNewCode,
          brand: currentSelectedProvider.name,
          category,
          finish,
          sheetFormat: formattedFormat,
          thicknessMm: Number(thicknessMm) || 18,
          sheetWidthM: Number(sheetWidthM),
          sheetHeightM: Number(sheetHeightM),
          priceSheetClp: Number(priceSheetClp),
          priceM2Clp,
          url: previewUrl,
          previewUrl: previewUrl,
          active: initialApprovalStatus === 'approved',
          providerId: currentSelectedProvider.id,
          providerName: currentSelectedProvider.name,
          commissionPercentage: commissionPct,
          providerNetPriceClp: providerNetPayoutClp,
          approvalStatus: initialApprovalStatus,
          stock: Math.max(0, Number(stock) || 0)
        },
        { skipCloudSync: true }
      );

      const cloudRes = await saveTextureToCloud(newId, true);
      const resolvedUrl = cloudRes.texture?.url || previewUrl;

      const tcSyncNew = await syncTapacantoSuppliesForTexture({
        textureId: newId,
        textureName: name.trim(),
        textureCode: resolvedNewCode,
        textureFinish: finish,
        textureThicknessMm: Number(thicknessMm) || 18,
        resolvedImageUrl: resolvedUrl,
        providerId: currentSelectedProvider.id,
        providerName: currentSelectedProvider.name,
        isHplAbet: isCurrentFormHplAbet,
      });

      const tcNewSuffix =
        tcSyncNew.savedCount > 0 || tcSyncNew.sameHplSaved
          ? ` · ${tcSyncNew.savedCount} tapacanto(s)${tcSyncNew.sameHplSaved ? ' + Mismo HPL' : ''} cargados en Lista de Insumos.`
          : '';

      // Inyectar en el store de Clóset / TexturesSection sólo si está aprobado Y NO es piedra
      const isStoneNew =
        category === 'piedras_marmoles' ||
        currentSelectedProvider.name.toLowerCase().includes('qstone') ||
        currentSelectedProvider.name.toLowerCase().includes('sysprotec') ||
        name.toLowerCase().includes('qstone');

      const isWoodCountertopNew = category === 'cubiertas_madera' || category === 'revestimientos_ripados';

      if (initialApprovalStatus === 'approved') {
        if (!isStoneNew && !isWoodCountertopNew) {
          const closetStore = useClosetStore.getState();
          if (closetStore.customTextures) {
            closetStore.setCustomTextures([
              ...closetStore.customTextures.filter((t) => t.id !== newId),
              { id: newId, name: name.trim(), url: resolvedUrl },
            ]);
          }
        } else if (isStoneNew) {
          const isSintered = name.toLowerCase().includes('sinteriz') || category === 'piedras_marmoles';
          useKitchenStore.getState().addQstoneCatalogItem({
            id: newId,
            code: code.trim() || 'QS-CUSTOM',
            name: name.trim(),
            materialType: isSintered ? 'sinterizado' : 'quarzo',
            thicknessMm: name.includes('20') ? 20 : (name.includes('18') ? 18 : 12),
            priceM2Clp: priceM2Clp || Math.round(priceSheetClp / 3.965) || 280000,
            sheetWidthMm: 3200,
            sheetHeightMm: 1600,
            colorHex: resolvedUrl.startsWith('#') ? resolvedUrl : '#F5F5F7',
            textureUrl: resolvedUrl,
            finish: finish || 'Pulido Seda',
            description: `${currentSelectedProvider.name} - Formato Placa`,
            active: true,
          });
        }
        if (cloudRes.ok) {
          showToast(`Terminación "${name}" guardada en PostgreSQL (Railway) y aprobada de inmediato.${tcNewSuffix}`, 'success');
        } else {
          showToast(
            `Terminación "${name}" creada localmente, pero no se pudo guardar en PostgreSQL: ${cloudRes.error || 'Sin conexión'}${tcNewSuffix}`,
            'warning'
          );
        }
      } else {
        if (cloudRes.ok) {
          showToast(`Terminación "${name}" guardada en PostgreSQL (Railway) y enviada a revisión (Pendiente de VB).${tcNewSuffix}`, 'warning');
        } else {
          showToast(
            `Terminación "${name}" creada localmente (Pendiente de VB), pero falló el guardado en PostgreSQL: ${cloudRes.error || 'Sin conexión'}${tcNewSuffix}`,
            'warning'
          );
        }
      }

      setIsFormOpen(false);
      setEditingTextureId(null);
      setName('');
      setCode('');
      setPreviewUrl('');
      setEdgeBandingDraft(createDefaultEdgeBandingDraft(commissionPct));
      setAllowSameHplEdgeBanding(false);
      setExistingSameHplSupplyId(undefined);
    } finally {
      setIsSaving(false);
    }
  };

  const handleApprove = (id: string, texName: string) => {
    approveTexture(id);
    // Inyectar al catálogo 3D activo
    const target = textures.find((t) => t.id === id);
    if (target) {
      const isStone = 
        target.category === 'piedras_marmoles' ||
        target.brand?.toLowerCase().includes('qstone') ||
        target.brand?.toLowerCase().includes('sysprotec') ||
        target.name.toLowerCase().includes('qstone') ||
        target.providerName?.toLowerCase().includes('qstone') ||
        target.providerName?.toLowerCase().includes('sysprotec');

      const isWoodCountertop =
        target.category === 'cubiertas_madera' ||
        target.category === 'revestimientos_ripados' ||
        target.brand?.toLowerCase().includes('ignis terra');

      const closetStore = useClosetStore.getState();
      if (closetStore.customTextures) {
        if (!isStone && !isWoodCountertop) {
          closetStore.setCustomTextures([
            ...closetStore.customTextures.filter((t) => t.id !== target.id),
            { id: target.id, name: target.name, url: target.url },
          ]);
        } else {
          closetStore.setCustomTextures(
            closetStore.customTextures.filter((t) => t.id !== target.id)
          );
        }
      }

      // Sincronizar catálogo Cocina Qstone si es piedra / qstone
      if (isStone) {
        const isSintered =
          target.name.toLowerCase().includes('sinteriz') ||
          target.finish?.toLowerCase().includes('sinteriz') ||
          target.category === 'piedras_marmoles';

        const priceM2 = target.priceM2Clp || Math.round((target.priceSheetClp || 280000) / 3.965) || 280000;

        useKitchenStore.getState().addQstoneCatalogItem({
          id: target.id,
          code: target.code || 'QS-CUSTOM',
          name: target.name,
          materialType: isSintered ? 'sinterizado' : 'quarzo',
          thicknessMm: target.name.includes('20') ? 20 : (target.name.includes('18') ? 18 : 12),
          priceM2Clp: priceM2,
          sheetWidthMm: 3200,
          sheetHeightMm: 1600,
          colorHex: target.url && target.url.startsWith('#') ? target.url : '#F5F5F7',
          textureUrl: target.url || target.previewUrl,
          finish: target.finish || 'Pulido Seda',
          description: `${target.brand || 'SYSPROTEC (QSTONE)'} - ${target.finish || 'Formato Placa'}`,
          active: true,
        });
      }
    }
    showToast(`¡VB otorgado con éxito! "${texName}" ya está activo en el configurador 3D y catálogo de cubiertas.`, 'success');
  };

  const handleReject = (id: string, texName: string) => {
    const reason = window.prompt(`Indique motivo de rechazo para "${texName}" (opcional):`, 'Ajustar resolución de textura o valor final');
    rejectTexture(id, reason || 'No cumple con las especificaciones técnicas requeridas.');
    showToast(`Terminación "${texName}" rechazada.`, 'warning');
  };

  const handleToggle = (id: string, texName: string) => {
    if (isUltraCompanyMode) {
      toggleCompanyTextureActive(cleanUltraKey, id);
      showToast(`Visibilidad de "${texName}" actualizada para tu empresa.`);
      return;
    }
    toggleTextureActive(id);
    showToast(`Visibilidad de "${texName}" actualizada.`);
  };

  const handleDelete = (id: string, texName: string) => {
    if (isUltraCompanyMode) {
      if (window.confirm(`¿Eliminar la textura privada "${texName}" de tu empresa?`)) {
        deleteCompanyTexture(cleanUltraKey, id);
        showToast(`Textura privada eliminada de tu empresa.`, 'info');
      }
      return;
    }
    if (window.confirm(`¿Eliminar la textura "${texName}" del catálogo?`)) {
      deleteTexture(id);
      showToast(`Textura eliminada del catálogo.`, 'info');
    }
  };

  const handleReset = () => {
    if (window.confirm('¿Restaurar catálogo de texturas y decorativos de fábrica?')) {
      resetTexturesToDefault();
      showToast('Catálogo de texturas restaurado de fábrica.', 'info');
    }
  };

  return (
    <div className="space-y-6">
      {/* Toast Feedback */}
      {toastMsg && (
        <div
          className={`p-3.5 rounded-xl text-sm font-semibold flex items-center justify-between border animate-in fade-in duration-200 ${
            toastMsg.type === 'success'
              ? isLight
                ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                : 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
              : toastMsg.type === 'warning'
              ? isLight
                ? 'bg-amber-50 border-amber-300 text-amber-800'
                : 'bg-amber-500/20 border-amber-500/40 text-amber-300'
              : isLight
              ? 'bg-blue-50 border-blue-300 text-blue-800'
              : 'bg-blue-500/20 border-blue-500/40 text-blue-300'
          }`}
        >
          <div className="flex items-center gap-2">
            {toastMsg.type === 'success' ? (
              <CheckCircle2 size={16} />
            ) : toastMsg.type === 'warning' ? (
              <Clock size={16} />
            ) : (
              <Info size={16} />
            )}
            <span>{toastMsg.text}</span>
          </div>
          <button onClick={() => setToastMsg(null)} className="text-sm opacity-70 hover:opacity-100 cursor-pointer">
            ✕
          </button>
        </div>
      )}

      {/* Banner Informativo del Flujo de Proveedores */}
      <div
        className={`p-4 border rounded-2xl flex flex-col md:flex-row md:items-center justify-between gap-4 transition-colors ${
          isLight
            ? 'bg-amber-500/10 border-amber-300 text-zinc-900 shadow-sm'
            : 'bg-gradient-to-r from-amber-500/10 via-orange-500/10 to-transparent border-amber-500/30 text-white'
        }`}
      >
        <div className="flex items-start gap-3">
          <div className="p-2 bg-amber-500/20 text-amber-500 rounded-xl mt-0.5 border border-amber-500/40">
            <Building size={20} />
          </div>
          <div>
            <h3 className={`text-base font-bold flex items-center gap-2 ${isLight ? 'text-zinc-900' : 'text-white'}`}>
              {isUltraCompanyMode
                ? `Catálogo Privado de Terminaciones · ${ultraCompanyName || 'Mi Empresa Ultra'}`
                : 'Gestión de Catálogo y Terminaciones por Proveedor'}
              {!isUltraCompanyMode && pendingCount > 0 && (
                <span className="px-2.5 py-0.5 bg-amber-500 text-black font-extrabold text-xs rounded-full animate-pulse">
                  {pendingCount} Pendiente{pendingCount > 1 ? 's' : ''} de VB
                </span>
              )}
            </h3>
            <p className={`text-sm mt-1 max-w-2xl leading-relaxed ${isLight ? 'text-zinc-600' : 'text-zinc-400'}`}>
              {isUltraCompanyMode ? (
                <>
                  Carga tus propias <strong className={`font-bold ${isLight ? 'text-violet-700' : 'text-violet-300'}`}>melaminas, laminados HPL y terminaciones</strong>. Quedan activas inmediatamente en el editor de terminaciones solo para los usuarios de tu empresa, sin alterar el catálogo global de la plataforma.
                </>
              ) : (
                <>
                  Los proveedores cargan sus valores de venta final y formatos. Todo nuevo diseño o cambio de precio queda{' '}
                  <strong className={`font-bold ${isLight ? 'text-amber-700' : 'text-amber-300'}`}>Pendiente de VB</strong> del Superadministrador antes de publicarse en los configuradores 3D.
                </>
              )}
            </p>
          </div>
        </div>

        {/* Botones de Estado de Aprobación (solo Plataforma / Proveedores) */}
        {!isUltraCompanyMode && (
        <div
          className={`flex items-center gap-2 p-1.5 rounded-xl border shrink-0 ${
            isLight ? 'bg-white border-zinc-200' : 'bg-zinc-950/80 border-zinc-800'
          }`}
        >
          <button
            onClick={() => setStatusFilter('all')}
            className={`px-3 py-1.5 rounded-lg text-sm font-bold transition-all ${
              statusFilter === 'all'
                ? isLight
                  ? 'bg-zinc-900 text-white shadow'
                  : 'bg-zinc-800 text-white shadow'
                : isLight
                ? 'text-zinc-600 hover:text-zinc-900'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            Todos ({sourceTextures.length})
          </button>
          <button
            onClick={() => setStatusFilter('pending')}
            className={`px-3 py-1.5 rounded-lg text-sm font-bold transition-all flex items-center gap-1.5 ${
              statusFilter === 'pending'
                ? 'bg-amber-500 text-black shadow font-extrabold'
                : isLight
                ? 'text-amber-700 hover:bg-amber-500/10'
                : 'text-amber-500 hover:bg-amber-500/10'
            }`}
          >
            <Clock size={14} />
            Pendientes VB ({pendingCount})
          </button>
          <button
            onClick={() => setStatusFilter('approved')}
            className={`px-3 py-1.5 rounded-lg text-sm font-bold transition-all flex items-center gap-1.5 ${
              statusFilter === 'approved'
                ? 'bg-emerald-600 text-white shadow'
                : isLight
                ? 'text-emerald-700 hover:bg-emerald-500/10'
                : 'text-emerald-500 hover:bg-emerald-500/10'
            }`}
          >
            <CheckCircle2 size={14} />
            Aprobados ({approvedCount})
          </button>
        </div>
        )}
      </div>

      {/* Barra de Filtros y Búsqueda */}
      <div
        className={`flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-4 p-4 rounded-xl border transition-colors ${
          isLight ? 'bg-white border-zinc-200 shadow-sm' : 'bg-zinc-900/80 border-zinc-800'
        }`}
      >
        <div className="flex flex-col sm:flex-row items-center gap-3 flex-1">
          {/* Búsqueda */}
          <div className="relative w-full sm:w-64">
            <Search size={16} className={`absolute left-3.5 top-1/2 -translate-y-1/2 ${isLight ? 'text-zinc-400' : 'text-slate-400'}`} />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Buscar terminación o código..."
              className={`w-full pl-9 pr-3 py-2 border rounded-xl text-sm focus:outline-none focus:border-orange-500 ${
                isLight ? 'bg-zinc-50 border-zinc-300 text-zinc-900 placeholder:text-zinc-400' : 'bg-zinc-950 border-zinc-800 text-white placeholder:text-zinc-600'
              }`}
            />
          </div>

          {/* Filtro por Proveedor (Solo Superadmin) o Badge Proveedor */}
          <div className="w-full sm:w-56">
            {isSuperAdmin ? (
              <select
                value={selectedProviderFilter}
                onChange={(e) => setSelectedProviderFilter(e.target.value)}
                className={`w-full py-2 px-3 border rounded-xl text-sm focus:outline-none focus:border-orange-500 ${
                  isLight ? 'bg-zinc-50 border-zinc-300 text-zinc-800' : 'bg-zinc-950 border-zinc-800 text-slate-200'
                }`}
              >
                <option value="all">Todos los Proveedores</option>
                {providers.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.commissionPercentage}% Com.)
                  </option>
                ))}
              </select>
            ) : (
              <div className="flex items-center gap-2 px-3 py-2 bg-orange-500/10 border border-orange-500/30 rounded-xl text-sm text-orange-500 font-semibold">
                <Building size={15} className="text-orange-500 shrink-0" />
                <span className="truncate">{matchedProvider?.name || currentProviderName || 'Mi Catálogo'}</span>
              </div>
            )}
          </div>
        </div>

        {/* Filtro por Categorías */}
        <div
          className={`flex items-center gap-1 p-1 rounded-xl border overflow-x-auto ${
            isLight ? 'bg-zinc-100 border-zinc-200' : 'bg-zinc-950 border-zinc-800'
          }`}
        >
          {[
            { id: 'all', label: 'Todas' },
            { id: 'maderas', label: 'Melaminas Madera' },
            { id: 'solidos', label: 'Sólidos & Soft' },
            { id: 'hpl_autor', label: 'HPL Abet Laminati' },
            { id: 'piedras_marmoles', label: 'Piedras & Mármol' },
            { id: 'cubiertas_madera', label: 'Cubiertas Auxiliares Madera' },
            { id: 'revestimientos_ripados', label: 'Revestimientos Ripados' },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setSelectedCat(tab.id as any)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap ${
                selectedCat === tab.id
                  ? 'bg-orange-500 text-white shadow font-bold'
                  : isLight
                  ? 'text-zinc-600 hover:text-zinc-900 hover:bg-zinc-200'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-zinc-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => {
              if (isFormOpen) {
                setIsFormOpen(false);
                setEditingTextureId(null);
              } else {
                handleStartCreate();
              }
            }}
            className="px-4 py-2 bg-gradient-to-r from-orange-500 to-amber-600 hover:from-orange-400 hover:to-amber-500 text-white rounded-xl text-sm font-bold uppercase tracking-wider flex items-center gap-1.5 shadow-md shadow-orange-500/20 shrink-0 transition-all cursor-pointer"
          >
            <Plus size={16} /> Cargar Terminación
          </button>
          {isSuperAdmin && (
            <button
              onClick={handleReset}
              className={`p-2 rounded-xl transition-colors cursor-pointer ${
                isLight ? 'bg-zinc-200 hover:bg-zinc-300 text-zinc-700' : 'bg-zinc-800 hover:bg-zinc-700 text-slate-400 hover:text-white'
              }`}
              title="Restaurar catálogo de fábrica"
            >
              <RotateCcw size={16} />
            </button>
          )}
        </div>
      </div>

      {/* Modal / Formulario de Carga o Edición de Terminación */}
      {isFormOpen && (
        <form
          onSubmit={handleCreateTexture}
          className={`p-5 border rounded-2xl space-y-5 animate-in fade-in duration-200 transition-colors ${
            isLight
              ? 'bg-white border-zinc-200 shadow-sm text-zinc-900'
              : 'bg-zinc-900 border-orange-500/40 shadow-xl'
          }`}
        >
          <div className={`flex items-center justify-between border-b pb-3.5 ${isLight ? 'border-zinc-200' : 'border-zinc-800'}`}>
            <div className="flex items-center gap-2.5">
              <div
                className={`p-2 rounded-xl border ${
                  isLight
                    ? 'bg-orange-50 text-orange-600 border-orange-200'
                    : 'bg-orange-500/20 text-orange-400 border-orange-500/30'
                }`}
              >
                <Palette size={18} />
              </div>
              <h3 className={`text-base font-bold uppercase tracking-wider ${isLight ? 'text-zinc-900' : 'text-white'}`}>
                {editingTextureId
                  ? `Editar Terminación / Decorativo: ${name || 'Sin Nombre'}`
                  : isSuperAdmin
                  ? 'Cargar Nueva Terminación / Producto'
                  : `Cargar Producto a Mi Catálogo (${matchedProvider?.name || currentProviderName || 'Proveedor'})`}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => {
                setIsFormOpen(false);
                setEditingTextureId(null);
              }}
              className={`p-1.5 rounded-xl transition-colors cursor-pointer ${
                isLight
                  ? 'text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100'
                  : 'text-slate-400 hover:text-white hover:bg-zinc-800'
              }`}
            >
              <X size={18} />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {/* Campos de texto e información comercial */}
            <div className="md:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className={`block text-xs uppercase font-bold tracking-wide mb-1.5 ${isLight ? 'text-zinc-700' : 'text-zinc-400'}`}>Proveedor *</label>
                {isSuperAdmin ? (
                  <select
                    value={selectedProviderId}
                    onChange={(e) => setSelectedProviderId(e.target.value)}
                    className={`w-full px-3.5 py-2.5 border rounded-xl text-sm focus:border-orange-500 focus:outline-none transition-colors ${
                      isLight
                        ? 'bg-zinc-50 border-zinc-300 text-zinc-900'
                        : 'bg-zinc-950 border-zinc-700 text-white'
                    }`}
                  >
                    {providers.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} (Comisión Arquify: {p.commissionPercentage}%)
                      </option>
                    ))}
                  </select>
                ) : (
                  <div
                    className={`w-full px-3.5 py-2.5 border rounded-xl text-sm font-semibold flex items-center gap-2 ${
                      isLight
                        ? 'bg-orange-50 border-orange-200 text-orange-700'
                        : 'bg-zinc-950/80 border-zinc-700 text-orange-400'
                    }`}
                  >
                    <Building size={15} className="text-orange-500 shrink-0" />
                    <span>{currentSelectedProvider.name} (Comisión: {commissionPct}%)</span>
                  </div>
                )}
              </div>

              <div>
                <label className={`block text-xs uppercase font-bold tracking-wide mb-1.5 ${isLight ? 'text-zinc-700' : 'text-zinc-400'}`}>Nombre del Diseño / Terminación *</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ej. Roble Cava Seda"
                  className={`w-full px-3.5 py-2.5 border rounded-xl text-sm focus:border-orange-500 focus:outline-none transition-colors ${
                    isLight
                      ? 'bg-zinc-50 border-zinc-300 text-zinc-900 placeholder:text-zinc-400'
                      : 'bg-zinc-950 border-zinc-700 text-white placeholder:text-zinc-600'
                  }`}
                />
              </div>

              <div>
                <label className={`block text-xs uppercase font-bold tracking-wide mb-1.5 ${isLight ? 'text-zinc-700' : 'text-zinc-400'}`}>Código de Catálogo / SKU / SAP</label>
                <input
                  type="text"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="Ej. SAP-2831 / MAS-401"
                  className={`w-full px-3.5 py-2.5 border rounded-xl text-sm focus:border-orange-500 focus:outline-none font-mono transition-colors ${
                    isLight
                      ? 'bg-zinc-50 border-zinc-300 text-zinc-900 placeholder:text-zinc-400'
                      : 'bg-zinc-950 border-zinc-700 text-white placeholder:text-zinc-600'
                  }`}
                />
              </div>

              <div>
                <label className={`block text-xs uppercase font-bold tracking-wide mb-1.5 ${isLight ? 'text-zinc-700' : 'text-zinc-400'}`}>Categoría</label>
                <select
                  value={category}
                  onChange={(e) => {
                    const newCat = e.target.value as any;
                    setCategory(newCat);
                    if (newCat === 'hpl_autor') {
                      setThicknessMm(0.9);
                      setSheetWidthM(1.30);
                      setSheetHeightM(3.05);
                    } else if (newCat === 'piedras_marmoles') {
                      setThicknessMm(20);
                      setSheetWidthM(1.60);
                      setSheetHeightM(3.20);
                    } else if (newCat === 'cubiertas_madera') {
                      setThicknessMm(32);
                      setSheetWidthM(1.00);
                      setSheetHeightM(2.40);
                    } else if (newCat === 'revestimientos_ripados') {
                      setThicknessMm(12);
                      setSheetWidthM(0.214);
                      setSheetHeightM(2.48);
                      setFinish('Revestimiento Ripado Vertical');
                    } else {
                      setThicknessMm(18);
                      setSheetWidthM(1.83);
                      setSheetHeightM(2.50);
                    }
                  }}
                  className={`w-full px-3.5 py-2.5 border rounded-xl text-sm focus:border-orange-500 focus:outline-none transition-colors ${
                    isLight
                      ? 'bg-zinc-50 border-zinc-300 text-zinc-900'
                      : 'bg-zinc-950 border-zinc-700 text-white'
                  }`}
                >
                  <option value="maderas">Melaminas & Maderas</option>
                  <option value="solidos">Sólidos & Soft Unicolores</option>
                  <option value="hpl_autor">HPL De Autor / Abet Laminati</option>
                  <option value="piedras_marmoles">Piedras, Mármol & Cementos</option>
                  <option value="cubiertas_madera">Cubiertas Auxiliares / Madera Maciza</option>
                  <option value="revestimientos_ripados">Revestimientos Ripados (Muros e Islas)</option>
                </select>
              </div>

              {/* Espesor de Plancha (15mm, 18mm, etc.) */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className={`block text-xs uppercase font-bold tracking-wide ${isLight ? 'text-zinc-700' : 'text-zinc-400'}`}>
                    Espesor Técnico
                  </label>
                  <span className={`text-xs font-mono font-bold ${isLight ? 'text-orange-600' : 'text-orange-400'}`}>
                    {thicknessMm} mm
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setThicknessMm(15)}
                    className={`flex-1 py-2 px-2.5 rounded-lg text-sm font-bold font-mono transition-all cursor-pointer border ${
                      thicknessMm === 15
                        ? isLight
                          ? 'bg-orange-500 text-white border-orange-500 font-extrabold shadow-sm'
                          : 'bg-orange-500 text-black border-orange-500 font-extrabold shadow-sm'
                        : isLight
                        ? 'bg-white text-zinc-700 border-zinc-300 hover:border-orange-400 hover:text-zinc-900'
                        : 'bg-zinc-950 text-zinc-300 border-zinc-700 hover:border-zinc-500'
                    }`}
                  >
                    15 mm
                  </button>
                  <button
                    type="button"
                    onClick={() => setThicknessMm(18)}
                    className={`flex-1 py-2 px-2.5 rounded-lg text-sm font-bold font-mono transition-all cursor-pointer border ${
                      thicknessMm === 18
                        ? isLight
                          ? 'bg-orange-500 text-white border-orange-500 font-extrabold shadow-sm'
                          : 'bg-orange-500 text-black border-orange-500 font-extrabold shadow-sm'
                        : isLight
                        ? 'bg-white text-zinc-700 border-zinc-300 hover:border-orange-400 hover:text-zinc-900'
                        : 'bg-zinc-950 text-zinc-300 border-zinc-700 hover:border-zinc-500'
                    }`}
                  >
                    18 mm
                  </button>
                  <div className="relative w-24">
                    <input
                      type="number"
                      step="0.1"
                      min="0.5"
                      max="50"
                      value={thicknessMm}
                      onChange={(e) => setThicknessMm(Number(e.target.value) || 18)}
                      className={`w-full pl-2 pr-8 py-2 border rounded-lg text-sm font-mono focus:border-orange-500 focus:outline-none text-right ${
                        isLight
                          ? 'bg-zinc-50 border-zinc-300 text-zinc-900'
                          : 'bg-zinc-950 border-zinc-700 text-white'
                      }`}
                    />
                    <span className="absolute right-2 top-1/2 -translate-y-1/2 text-xs text-zinc-500 font-mono pointer-events-none">
                      mm
                    </span>
                  </div>
                </div>
              </div>

              {/* Formato de Plancha Flexible (Ancho x Largo) */}
              <div
                className={`sm:col-span-2 p-4 border rounded-xl space-y-3 ${
                  isLight ? 'bg-zinc-50 border-zinc-200' : 'bg-zinc-950/60 border-zinc-800'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className={`block text-xs uppercase font-bold tracking-wide ${isLight ? 'text-zinc-700' : 'text-zinc-400'}`}>
                    Formato de Plancha (Dimensiones Métricas)
                  </label>
                  <div className="flex items-center gap-1.5">
                    <span className={`text-xs font-mono ${isLight ? 'text-zinc-600' : 'text-zinc-400'}`}>
                      Superficie neta:
                    </span>
                    <span
                      className={`px-2.5 py-0.5 rounded border text-xs font-bold font-mono ${
                        isLight
                          ? 'bg-orange-50 text-orange-700 border-orange-200'
                          : 'bg-orange-500/20 text-orange-400 border-orange-500/30'
                      }`}
                    >
                      {calculatedM2.toFixed(3)} m² / plancha
                    </span>
                  </div>
                </div>

                {/* Presets rápidos */}
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <span className="text-zinc-500 font-semibold uppercase text-xs mr-1">Presets:</span>
                  {[
                    { label: '2.80 x 1.22 m (Rehau Rauvisio)', w: 2.80, h: 1.22 },
                    { label: '1.83 x 2.50 m (Masisa/Arauco)', w: 1.83, h: 2.50 },
                    { label: '1.83 x 2.75 m (Faplac/Egger)', w: 1.83, h: 2.75 },
                    { label: '1.22 x 2.44 m (Tablero 4x8)', w: 1.22, h: 2.44 },
                    { label: '1.30 x 3.05 m (HPL Abet)', w: 1.30, h: 3.05 },
                    { label: '1.60 x 3.20 m (Qstone Jumbo)', w: 1.60, h: 3.20 },
                  ].map((p) => {
                    const isSelected = sheetWidthM === p.w && sheetHeightM === p.h;
                    return (
                      <button
                        key={p.label}
                        type="button"
                        onClick={() => {
                          setSheetWidthM(p.w);
                          setSheetHeightM(p.h);
                        }}
                        className={`px-2.5 py-1 rounded-md transition-all cursor-pointer font-mono text-xs ${
                          isSelected
                            ? isLight
                              ? 'bg-orange-500 text-white font-bold shadow-xs'
                              : 'bg-orange-500 text-black font-extrabold shadow-xs'
                            : isLight
                            ? 'bg-white text-zinc-700 border border-zinc-300 hover:border-orange-400 hover:text-zinc-900'
                            : 'bg-zinc-900 text-zinc-300 border border-zinc-700/80 hover:border-orange-500/50'
                        }`}
                      >
                        {p.w}x{p.h}m
                      </button>
                    );
                  })}
                </div>

                {/* Campos numéricos directos de Ancho x Largo */}
                <div className="grid grid-cols-2 gap-3 pt-1">
                  <div>
                    <label className={`block text-xs mb-1 font-semibold ${isLight ? 'text-zinc-600' : 'text-zinc-400'}`}>
                      Ancho Plancha (metros)
                    </label>
                    <div className="relative">
                      <input
                        type="number"
                        step="0.01"
                        min="0.5"
                        max="6.0"
                        value={sheetWidthM}
                        onChange={(e) => setSheetWidthM(Number(e.target.value) || 1.83)}
                        className={`w-full pl-3 pr-7 py-2 border rounded-lg text-sm font-mono font-bold focus:border-orange-500 focus:outline-none ${
                          isLight
                            ? 'bg-white border-zinc-300 text-zinc-900'
                            : 'bg-zinc-900 border-zinc-700 text-white'
                        }`}
                      />
                      <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-zinc-500 font-mono pointer-events-none">
                        m
                      </span>
                    </div>
                  </div>
                  <div>
                    <label className={`block text-xs mb-1 font-semibold ${isLight ? 'text-zinc-600' : 'text-zinc-400'}`}>
                      Largo Plancha (metros)
                    </label>
                    <div className="relative">
                      <input
                        type="number"
                        step="0.01"
                        min="0.5"
                        max="6.0"
                        value={sheetHeightM}
                        onChange={(e) => setSheetHeightM(Number(e.target.value) || 2.50)}
                        className={`w-full pl-3 pr-7 py-2 border rounded-lg text-sm font-mono font-bold focus:border-orange-500 focus:outline-none ${
                          isLight
                            ? 'bg-white border-zinc-300 text-zinc-900'
                            : 'bg-zinc-900 border-zinc-700 text-white'
                        }`}
                      />
                      <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-zinc-500 font-mono pointer-events-none">
                        m
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              <div>
                <label className={`block text-xs uppercase font-bold tracking-wide mb-1.5 ${isLight ? 'text-zinc-700' : 'text-zinc-400'}`}>Acabado / Textura Superficial</label>
                <input
                  type="text"
                  value={finish}
                  onChange={(e) => setFinish(e.target.value)}
                  placeholder="Ej. Extra Mate, Extra Brillo, Poro Sincronizado, Silk"
                  className={`w-full px-3.5 py-2.5 border rounded-xl text-sm focus:border-orange-500 focus:outline-none mb-2 transition-colors ${
                    isLight
                      ? 'bg-zinc-50 border-zinc-300 text-zinc-900 placeholder:text-zinc-400'
                      : 'bg-zinc-950 border-zinc-700 text-white placeholder:text-zinc-600'
                  }`}
                />
                <div className="flex flex-wrap items-center gap-1.5">
                  {['Extra Mate', 'Extra Brillo', 'Poro Sincronizado', 'Silk / Soft'].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setFinish(preset)}
                      className={`px-2.5 py-1 rounded-md text-xs font-bold transition-all cursor-pointer border ${
                        finish === preset
                          ? isLight
                            ? 'bg-orange-500 text-white border-orange-500'
                            : 'bg-orange-500 text-black border-orange-500 font-extrabold'
                          : isLight
                          ? 'bg-white text-zinc-600 border-zinc-300 hover:border-orange-400 hover:text-zinc-900'
                          : 'bg-zinc-950 text-zinc-400 border-zinc-800 hover:border-zinc-600 hover:text-white'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>

              {/* Stock disponible cargado por el proveedor */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className={`block text-xs uppercase font-bold tracking-wide ${isLight ? 'text-zinc-700' : 'text-zinc-400'}`}>
                    Stock Disponible *
                  </label>
                  <span
                    className={`text-xs font-mono font-bold ${
                      Number(stock) <= 0
                        ? isLight
                          ? 'text-red-600'
                          : 'text-red-400'
                        : isLight
                        ? 'text-emerald-600'
                        : 'text-emerald-400'
                    }`}
                  >
                    {Number(stock) <= 0 ? 'Agotado (0)' : `${stock} planchas`}
                  </span>
                </div>
                <div className="relative">
                  <input
                    type="number"
                    min="0"
                    step="1"
                    required
                    value={stock}
                    onChange={(e) => setStock(Math.max(0, parseInt(e.target.value, 10) || 0))}
                    placeholder="Ej. 30"
                    className={`w-full pl-3.5 pr-20 py-2.5 border rounded-xl text-sm font-mono font-bold focus:border-orange-500 focus:outline-none transition-colors ${
                      isLight
                        ? 'bg-zinc-50 border-zinc-300 text-zinc-900 placeholder:text-zinc-400'
                        : 'bg-zinc-950 border-zinc-700 text-white placeholder:text-zinc-600'
                    }`}
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-zinc-500 font-mono pointer-events-none">
                    planchas
                  </span>
                </div>
                <p className="text-xs text-zinc-500 mt-1.5">
                  {Number(stock) <= 0
                    ? '⚠️ Al registrar 0, se apagará automáticamente en el front office.'
                    : 'Inventario de planchas. Si el proyecto excede este stock, se bloqueará su uso.'}
                </p>
              </div>

              {/* Valor de Venta Final y Desglose de Comisión Arquify */}
              <div
                className={`sm:col-span-2 p-4 border rounded-xl space-y-3 ${
                  isLight ? 'bg-amber-50/60 border-amber-200' : 'bg-zinc-950/80 border-amber-500/30'
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <label className={`block text-xs uppercase font-bold tracking-wide ${isLight ? 'text-amber-800' : 'text-amber-300'}`}>
                      Valor de Venta Final Publicado en Configurador (CLP) *
                    </label>
                    <p className={`text-xs mt-0.5 ${isLight ? 'text-zinc-600' : 'text-zinc-400'}`}>
                      Precio de venta al público por plancha entera.
                    </p>
                  </div>
                  <div className="relative w-48">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500 font-mono text-sm">$</span>
                    <input
                      type="number"
                      min="1000"
                      step="500"
                      value={priceSheetClp}
                      onChange={(e) => setPriceSheetClp(Number(e.target.value))}
                      className={`w-full pl-7 pr-3 py-2 border rounded-xl text-base font-mono font-bold focus:outline-none ${
                        isLight
                          ? 'bg-white border-amber-300 text-amber-800 focus:border-amber-500'
                          : 'bg-zinc-900 border-amber-500/50 text-amber-400 focus:border-amber-400'
                      }`}
                    />
                  </div>
                </div>

                {/* Desglose de Liquidación */}
                <div className={`grid grid-cols-3 gap-2.5 pt-2.5 border-t text-center ${isLight ? 'border-amber-200/80' : 'border-zinc-800'}`}>
                  <div className={`p-2.5 rounded-lg ${isLight ? 'bg-white border border-zinc-200' : 'bg-zinc-900/60'}`}>
                    <span className="text-xs text-zinc-500 uppercase block font-semibold">Precio / m²</span>
                    <strong className={`font-mono text-sm ${isLight ? 'text-zinc-900' : 'text-white'}`}>${priceM2Clp.toLocaleString('es-CL')}</strong>
                  </div>
                  <div
                    className={`p-2.5 border rounded-lg ${
                      isLight ? 'bg-amber-50 border-amber-200' : 'bg-amber-500/10 border-amber-500/20'
                    }`}
                  >
                    <span className={`text-xs uppercase block font-semibold ${isLight ? 'text-amber-700' : 'text-amber-400'}`}>Comisión Arquify ({commissionPct}%)</span>
                    <strong className={`font-mono text-sm ${isLight ? 'text-amber-800' : 'text-amber-300'}`}>-${arquifyRetainedClp.toLocaleString('es-CL')}</strong>
                  </div>
                  <div
                    className={`p-2.5 border rounded-lg ${
                      isLight ? 'bg-emerald-50 border-emerald-200' : 'bg-emerald-500/10 border-emerald-500/20'
                    }`}
                  >
                    <span className={`text-xs uppercase block font-semibold ${isLight ? 'text-emerald-700' : 'text-emerald-400'}`}>Liquidación Neta Proveedor</span>
                    <strong className={`font-mono text-sm ${isLight ? 'text-emerald-800' : 'text-emerald-300'}`}>${providerNetPayoutClp.toLocaleString('es-CL')}</strong>
                  </div>
                </div>
              </div>
            </div>

            {/* Carga de Imagen y Previsualización */}
            <div
              className={`flex flex-col items-center justify-center p-4 border rounded-2xl ${
                isLight ? 'bg-zinc-50 border-zinc-200' : 'bg-zinc-950/80 border-zinc-800'
              }`}
            >
              <label className={`block text-xs uppercase font-bold tracking-wide mb-2.5 text-center ${isLight ? 'text-zinc-700' : 'text-zinc-400'}`}>
                Muestrario / Imagen de Textura 3D *
              </label>

              {previewUrl ? (
                <div
                  className={`w-full aspect-square rounded-xl overflow-hidden border relative group mb-3 ${
                    isLight ? 'border-zinc-300 bg-white shadow-xs' : 'border-orange-500/40'
                  }`}
                >
                  {previewUrl.startsWith('#') ? (
                    <div className="w-full h-full" style={{ backgroundColor: previewUrl }} />
                  ) : (
                    <img src={previewUrl} alt="Preview" className="w-full h-full object-cover" />
                  )}
                  <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="px-3.5 py-2 bg-orange-500 hover:bg-orange-600 text-white rounded-lg text-sm font-bold cursor-pointer"
                    >
                      Cambiar Imagen
                    </button>
                  </div>
                </div>
              ) : (
                <div
                  onClick={() => fileInputRef.current?.click()}
                  className={`w-full aspect-square border-2 border-dashed hover:border-orange-500 rounded-xl flex flex-col items-center justify-center cursor-pointer p-4 text-center mb-3 transition-colors ${
                    isLight ? 'border-zinc-300 bg-white' : 'border-zinc-700 bg-zinc-900/40'
                  }`}
                >
                  <Upload size={28} className="text-zinc-500 mb-2" />
                  <p className={`text-sm font-bold ${isLight ? 'text-zinc-800' : 'text-slate-200'}`}>Cargar Imagen de Terminación</p>
                  <p className="text-xs text-zinc-500 mt-1">Formatos JPG, PNG, SVG o WebP de alta resolución</p>
                </div>
              )}

              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleFileUpload}
                className="hidden"
              />

              {/* Colores Sólidos de Ejemplo */}
              <div className={`w-full pt-2.5 border-t flex items-center justify-center gap-2 ${isLight ? 'border-zinc-200' : 'border-zinc-800'}`}>
                <span className={`text-xs ${isLight ? 'text-zinc-600' : 'text-zinc-500'}`}>Color liso:</span>
                {['#FFFFFF', '#373E44', '#1C1C1C', '#D4A373', '#7AAFA6', '#C85A48', '#2C3E50'].map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setPreviewUrl(c)}
                    className={`w-6 h-6 rounded-full border hover:scale-110 transition-transform cursor-pointer ${
                      isLight ? 'border-zinc-300 shadow-xs' : 'border-white/20'
                    }`}
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>
            </div>
          </div>

          {/* Sección de Tapacantos Compatibles y Carga Automática en Lista de Insumos */}
          <div
            className={`p-4 border rounded-2xl space-y-3.5 transition-colors ${
              isLight
                ? 'bg-zinc-50/90 border-zinc-200'
                : 'bg-zinc-950/75 border-zinc-800'
            }`}
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h4 className={`text-xs uppercase font-extrabold tracking-wider flex items-center gap-2 ${isLight ? 'text-zinc-900' : 'text-white'}`}>
                  <span className="inline-flex items-center justify-center w-5 h-5 rounded-md bg-orange-500/15 text-orange-500 border border-orange-500/30">
                    <Check size={12} />
                  </span>
                  Tapacantos Disponibles para esta Terminación
                </h4>
                <p className={`text-xs mt-0.5 ${isLight ? 'text-zinc-600' : 'text-zinc-400'}`}>
                  Selecciona con ticket qué espesores tendrá este decorativo, su valor de venta por metro lineal y el porcentaje retenido por Arquify. Al guardar se cargarán automáticamente en la Lista de Precios de Insumos.
                </p>
              </div>
              <span
                className={`px-2.5 py-1 rounded-lg border text-xs font-mono font-bold self-start sm:self-center shrink-0 ${
                  isLight
                    ? 'bg-white border-zinc-300 text-zinc-700'
                    : 'bg-zinc-900 border-zinc-700 text-zinc-300'
                }`}
              >
                {EDGE_BANDING_THICKNESS_OPTIONS.filter((o) => edgeBandingDraft[o.key].enabled).length +
                  (isCurrentFormHplAbet && allowSameHplEdgeBanding ? 1 : 0)}{' '}
                seleccionado(s)
              </span>
            </div>

            <div className="grid grid-cols-1 gap-2.5">
              {EDGE_BANDING_THICKNESS_OPTIONS.map((opt) => {
                const row = edgeBandingDraft[opt.key];
                const saleVal = Math.max(0, Math.round(Number(row.salePriceClp) || 0));
                const commVal = isUltraCompanyMode
                  ? 0
                  : Math.max(0, Math.min(100, Number(row.commissionPct) || 0));
                const feeClp = Math.round((saleVal * commVal) / 100);
                const netClp = Math.max(0, saleVal - feeClp);

                return (
                  <div
                    key={opt.key}
                    className={`p-3 rounded-xl border transition-all ${
                      row.enabled
                        ? isLight
                          ? 'bg-white border-orange-300 shadow-xs'
                          : 'bg-zinc-900/90 border-orange-500/50'
                        : isLight
                        ? 'bg-white/60 border-zinc-200 hover:border-zinc-300'
                        : 'bg-zinc-900/40 border-zinc-800/80 hover:border-zinc-700'
                    }`}
                  >
                    <div className="flex flex-col lg:flex-row lg:items-center gap-3">
                      {/* Ticket / Checkbox + Etiqueta de espesor */}
                      <label className="flex items-center gap-3 cursor-pointer select-none min-w-[215px]">
                        <input
                          type="checkbox"
                          checked={row.enabled}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            setEdgeBandingDraft((prev) => ({
                              ...prev,
                              [opt.key]: {
                                ...prev[opt.key],
                                enabled: checked,
                              },
                            }));
                          }}
                          className="w-4 h-4 rounded accent-orange-500 cursor-pointer shrink-0"
                        />
                        <div className="flex flex-col">
                          <div className="flex items-center gap-2">
                            <span
                              className={`text-sm font-mono font-extrabold ${
                                row.enabled
                                  ? isLight
                                    ? 'text-orange-700'
                                    : 'text-orange-400'
                                  : isLight
                                  ? 'text-zinc-800'
                                  : 'text-zinc-200'
                              }`}
                            >
                              Tapacanto {opt.label}
                            </span>
                            {row.existingSupplyId && row.enabled && (
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
                                En insumos
                              </span>
                            )}
                          </div>
                          <span className={`text-[11px] ${isLight ? 'text-zinc-500' : 'text-zinc-400'}`}>
                            {opt.subtitle}
                          </span>
                        </div>
                      </label>

                      {/* Campos de Valor Venta + % Arquify + Desglose (solo cuando está seleccionado) */}
                      {row.enabled ? (
                        <div className="flex-1 grid grid-cols-1 sm:grid-cols-4 gap-2.5 items-center">
                          {/* Valor Venta Final */}
                          <div>
                            <label className={`block text-[10px] uppercase font-bold mb-1 ${isLight ? 'text-zinc-600' : 'text-zinc-400'}`}>
                              Valor Venta ($ CLP / ml)
                            </label>
                            <div className="relative">
                              <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-zinc-500 font-mono text-xs">$</span>
                              <input
                                type="number"
                                min="0"
                                step="10"
                                required
                                value={row.salePriceClp}
                                onChange={(e) => {
                                  const nextVal = Math.max(0, Number(e.target.value) || 0);
                                  setEdgeBandingDraft((prev) => ({
                                    ...prev,
                                    [opt.key]: { ...prev[opt.key], salePriceClp: nextVal },
                                  }));
                                }}
                                className={`w-full pl-6 pr-2.5 py-1.5 border rounded-lg text-xs font-mono font-bold focus:outline-none focus:border-orange-500 ${
                                  isLight
                                    ? 'bg-zinc-50 border-amber-300 text-amber-800'
                                    : 'bg-zinc-950 border-amber-500/40 text-amber-300'
                                }`}
                              />
                            </div>
                          </div>

                          {/* % Retenido Arquify */}
                          <div>
                            <label className={`block text-[10px] uppercase font-bold mb-1 ${isLight ? 'text-zinc-600' : 'text-zinc-400'}`}>
                              % Comisión Arquify
                            </label>
                            <div className="relative">
                              <input
                                type="number"
                                min="0"
                                max="100"
                                step="0.5"
                                disabled={isUltraCompanyMode}
                                value={isUltraCompanyMode ? 0 : row.commissionPct}
                                onChange={(e) => {
                                  const nextPct = Math.max(0, Math.min(100, Number(e.target.value) || 0));
                                  setEdgeBandingDraft((prev) => ({
                                    ...prev,
                                    [opt.key]: { ...prev[opt.key], commissionPct: nextPct },
                                  }));
                                }}
                                className={`w-full pl-2.5 pr-7 py-1.5 border rounded-lg text-xs font-mono font-bold focus:outline-none focus:border-orange-500 disabled:opacity-60 ${
                                  isLight
                                    ? 'bg-zinc-50 border-zinc-300 text-orange-700'
                                    : 'bg-zinc-950 border-zinc-700 text-orange-400'
                                }`}
                              />
                              <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-500 font-mono text-xs pointer-events-none">%</span>
                            </div>
                          </div>

                          {/* Comisión Arquify ($) */}
                          <div
                            className={`px-2.5 py-1.5 rounded-lg border text-center ${
                              isLight ? 'bg-amber-50 border-amber-200' : 'bg-amber-500/10 border-amber-500/20'
                            }`}
                          >
                            <span className={`text-[10px] uppercase font-bold block ${isLight ? 'text-amber-700' : 'text-amber-400'}`}>
                              Arquify ({commVal}%)
                            </span>
                            <strong className={`font-mono text-xs ${isLight ? 'text-amber-800' : 'text-amber-300'}`}>
                              -${feeClp.toLocaleString('es-CL')} / ml
                            </strong>
                          </div>

                          {/* Neto Proveedor ($) */}
                          <div
                            className={`px-2.5 py-1.5 rounded-lg border text-center ${
                              isLight ? 'bg-emerald-50 border-emerald-200' : 'bg-emerald-500/10 border-emerald-500/20'
                            }`}
                          >
                            <span className={`text-[10px] uppercase font-bold block ${isLight ? 'text-emerald-700' : 'text-emerald-400'}`}>
                              Neto Proveedor
                            </span>
                            <strong className={`font-mono text-xs ${isLight ? 'text-emerald-800' : 'text-emerald-300'}`}>
                              ${netClp.toLocaleString('es-CL')} / ml
                            </strong>
                          </div>
                        </div>
                      ) : (
                        <span className={`text-xs italic ${isLight ? 'text-zinc-400' : 'text-zinc-500'}`}>
                          Sin asignar — marca el ticket para habilitar y cargar en Lista de Insumos
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}

              {/* Opción especial para Laminados HPL de Abet Laminati: Canto con el mismo laminado */}
              {isCurrentFormHplAbet && (
                <div
                  className={`p-3.5 rounded-xl border transition-all ${
                    allowSameHplEdgeBanding
                      ? isLight
                        ? 'bg-orange-50/80 border-orange-400 shadow-xs'
                        : 'bg-orange-500/15 border-orange-500/60'
                      : isLight
                      ? 'bg-amber-50/40 border-amber-200 hover:border-amber-300'
                      : 'bg-amber-950/20 border-amber-500/30 hover:border-amber-500/50'
                  }`}
                >
                  <label className="flex items-start gap-3 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={allowSameHplEdgeBanding}
                      onChange={(e) => setAllowSameHplEdgeBanding(e.target.checked)}
                      className="w-4 h-4 mt-0.5 rounded accent-orange-500 cursor-pointer shrink-0"
                    />
                    <div className="flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`text-sm font-extrabold ${isLight ? 'text-orange-800' : 'text-orange-300'}`}>
                          Mismo Laminado HPL Abet (tiras continuas de la misma plancha 0.9 mm)
                        </span>
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-orange-500/20 text-orange-600 dark:text-orange-300 border border-orange-500/30">
                          Optimización de corte
                        </span>
                      </div>
                      <p className={`text-xs mt-0.5 leading-relaxed ${isLight ? 'text-zinc-600' : 'text-zinc-300'}`}>
                        Permite al usuario elegir el mismo laminado HPL como tapacanto. Al seleccionarlo en el configurador, las tiras continuas (3020 × 24 mm para 18 mm) se incluirán automáticamente en la optimización de corte de la plancha HPL 3050 × 1300 mm.
                      </p>
                    </div>
                  </label>
                </div>
              )}
            </div>
          </div>

          <div className={`flex flex-wrap items-center justify-between gap-3 pt-3.5 border-t ${isLight ? 'border-zinc-200' : 'border-zinc-800'}`}>
            {isSuperAdmin ? (
              <div className="flex items-center gap-2">
                <span className={`text-sm font-medium ${isLight ? 'text-zinc-600' : 'text-zinc-400'}`}>Estado inicial:</span>
                <select
                  value={approvalMode}
                  onChange={(e) => setApprovalMode(e.target.value as any)}
                  className={`border text-sm rounded-xl px-3 py-2 focus:outline-none focus:border-orange-500 cursor-pointer ${
                    isLight
                      ? 'bg-zinc-50 border-zinc-300 text-zinc-800'
                      : 'bg-zinc-800 border-zinc-700 text-zinc-200'
                  }`}
                >
                  <option value="approved">✓ Aprobado 3D (Publicar de inmediato)</option>
                  <option value="pending">⏳ Pendiente de VB (Para revisar y dar VB)</option>
                </select>
              </div>
            ) : (
              <span className={`text-sm ${isLight ? 'text-zinc-600' : 'text-zinc-400'}`}>
                Esta terminación quedará pendiente de VB del Superadministrador antes de publicarse.
              </span>
            )}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setIsFormOpen(false);
                  setEditingTextureId(null);
                }}
                className={`px-4 py-2 text-sm font-semibold rounded-xl cursor-pointer transition-colors ${
                  isLight
                    ? 'bg-zinc-100 hover:bg-zinc-200 text-zinc-700 border border-zinc-300'
                    : 'bg-zinc-800 hover:bg-zinc-700 text-slate-300'
                }`}
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="px-5 py-2 bg-gradient-to-r from-orange-500 to-amber-600 hover:from-orange-400 hover:to-amber-500 disabled:opacity-60 text-white text-sm font-bold uppercase tracking-wider rounded-xl shadow-lg shadow-orange-500/20 cursor-pointer"
              >
                {isSaving
                  ? 'Guardando en PostgreSQL...'
                  : editingTextureId
                  ? 'Guardar Cambios'
                  : isSuperAdmin
                  ? 'Guardar y Publicar en 3D'
                  : 'Enviar a Revisión (VB)'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Grid de Diseños y Terminaciones */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
        {filteredTextures.map((tex) => {
          const isColor = tex.url.startsWith('#');
          const isPending = tex.approvalStatus === 'pending';
          const isRejected = tex.approvalStatus === 'rejected';
          const isApproved = tex.approvalStatus === 'approved' || !tex.approvalStatus;

          const prov = providers.find((p) => p.id === tex.providerId || p.name === tex.brand || p.name === tex.providerName);
          const comm = tex.commissionPercentage ?? prov?.commissionPercentage ?? 15;
          const net = tex.providerNetPriceClp ?? Math.round(tex.priceSheetClp * (1 - comm / 100));

          return (
            <div
              key={tex.id}
              className={`group border rounded-2xl overflow-hidden transition-all shadow-sm flex flex-col ${
                isPending
                  ? isLight
                    ? 'bg-white border-amber-400 ring-1 ring-amber-400/30'
                    : 'bg-zinc-900/90 border-amber-500/60 ring-1 ring-amber-500/20'
                  : isRejected
                  ? isLight
                    ? 'bg-white border-red-300 opacity-75'
                    : 'bg-zinc-900/90 border-red-500/40 opacity-70'
                  : tex.active
                  ? isLight
                    ? 'bg-white border-zinc-200 hover:border-orange-400'
                    : 'bg-zinc-900/90 border-zinc-800 hover:border-orange-500/50'
                  : isLight
                  ? 'bg-zinc-100 border-zinc-200 opacity-60'
                  : 'bg-zinc-900/40 border-zinc-800/40 opacity-60'
              }`}
            >
              {/* Preview 3D / Swatch */}
              <div className={`h-40 w-full relative overflow-hidden flex items-center justify-center ${isLight ? 'bg-zinc-100' : 'bg-zinc-950'}`}>
                {isColor ? (
                  <div className="w-full h-full" style={{ backgroundColor: tex.url }} />
                ) : (
                  <img
                    src={tex.previewUrl || tex.url}
                    alt={tex.name}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                )}

                {/* Badge de Marca / Proveedor */}
                <div className="absolute top-2.5 left-2.5 px-2.5 py-1 bg-zinc-900/80 backdrop-blur-sm border border-white/10 rounded-lg text-xs font-bold text-white uppercase tracking-wider">
                  {tex.providerName || tex.brand}
                </div>

                {/* Badge de Estado VB */}
                <div className="absolute top-2.5 right-2.5">
                  {isPending ? (
                    <span className="px-2.5 py-1 bg-amber-500 text-black font-extrabold text-xs uppercase tracking-wider rounded-lg shadow-lg flex items-center gap-1">
                      <Clock size={13} />
                      Pendiente VB
                    </span>
                  ) : isRejected ? (
                    <span className="px-2.5 py-1 bg-red-500/90 text-white font-extrabold text-xs uppercase tracking-wider rounded-lg shadow-lg">
                      Rechazado
                    </span>
                  ) : (
                    <span className="px-2.5 py-1 bg-emerald-600/95 text-white font-bold text-xs uppercase tracking-wider rounded-lg shadow-lg flex items-center gap-1">
                      <CheckCircle2 size={13} />
                      {tex.active ? 'Aprobado 3D' : 'Inactivo'}
                    </span>
                  )}
                </div>
              </div>

              {/* Detalles y Precios */}
              <div className="p-4 flex-1 flex flex-col justify-between space-y-3">
                <div>
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-orange-500 font-bold">{tex.code}</span>
                      {tex.thicknessMm && (
                        <span
                          className={`px-1.5 py-0.5 rounded border font-mono font-bold text-xs ${
                            isLight
                              ? 'bg-orange-50 text-orange-600 border-orange-200'
                              : 'bg-orange-500/20 text-orange-400 border-orange-500/30'
                          }`}
                        >
                          {tex.thicknessMm} mm
                        </span>
                      )}
                    </div>
                    <span className={`font-mono text-xs ${isLight ? 'text-zinc-500' : 'text-zinc-400'}`}>{tex.sheetFormat}</span>
                  </div>
                  <h4 className={`text-base font-bold tracking-tight mt-1 ${isLight ? 'text-zinc-900' : 'text-white'}`}>{tex.name}</h4>
                  <p className={`text-sm mt-0.5 ${isLight ? 'text-zinc-500' : 'text-zinc-400'}`}>{tex.finish}</p>
                  {(() => {
                    const tcInfo = tapacantosByTextureId[tex.id];
                    if (!tcInfo || (tcInfo.thicknesses.length === 0 && !tcInfo.sameHpl)) return null;
                    return (
                      <div className="flex flex-wrap items-center gap-1 mt-2">
                        <span className={`text-[10px] font-bold uppercase ${isLight ? 'text-zinc-500' : 'text-zinc-400'}`}>
                          Tapacantos:
                        </span>
                        {tcInfo.thicknesses.map((th) => (
                          <span
                            key={th}
                            className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold border ${
                              isLight
                                ? 'bg-amber-50 text-amber-800 border-amber-200'
                                : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                            }`}
                          >
                            {th} mm
                          </span>
                        ))}
                        {tcInfo.sameHpl && (
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${
                              isLight
                                ? 'bg-orange-50 text-orange-700 border-orange-300'
                                : 'bg-orange-500/20 text-orange-300 border-orange-500/40'
                            }`}
                          >
                            Mismo HPL
                          </span>
                        )}
                      </div>
                    );
                  })()}
                </div>

                {/* Tarifa y Liquidación */}
                <div className={`p-3 rounded-xl space-y-1.5 border text-xs ${isLight ? 'bg-zinc-50 border-zinc-200' : 'bg-zinc-950/60 border-zinc-800/80'}`}>
                  <div className="flex items-center justify-between">
                    <span className={isLight ? 'text-zinc-600' : 'text-zinc-400'}>Valor Final Venta:</span>
                    <strong className={`font-mono text-sm ${isLight ? 'text-zinc-900' : 'text-white'}`}>${tex.priceSheetClp.toLocaleString('es-CL')}</strong>
                  </div>
                  <div className={`flex items-center justify-between ${isLight ? 'text-zinc-500' : 'text-zinc-400'}`}>
                    <span>Comisión Arquify ({comm}%):</span>
                    <span className={`font-mono ${isLight ? 'text-amber-600' : 'text-amber-500'}`}>-${Math.round((tex.priceSheetClp * comm) / 100).toLocaleString('es-CL')}</span>
                  </div>
                  <div className={`pt-1.5 border-t flex items-center justify-between font-bold ${isLight ? 'border-zinc-200' : 'border-zinc-800/80'}`}>
                    <span className={isLight ? 'text-emerald-700' : 'text-emerald-400'}>Neto Proveedor:</span>
                    <span className={`font-mono text-sm ${isLight ? 'text-emerald-700' : 'text-emerald-300'}`}>${net.toLocaleString('es-CL')}</span>
                  </div>
                </div>

                {/* Control de Stock Disponible */}
                <div
                  className={`p-3 rounded-xl space-y-2 border text-xs ${
                    isLight ? 'bg-zinc-50 border-zinc-200' : 'bg-zinc-950/80 border-zinc-800/80'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className={`font-semibold ${isLight ? 'text-zinc-700' : 'text-zinc-400'}`}>Stock en Almacén:</span>
                    <span
                      className={`px-2 py-0.5 rounded-md text-xs font-bold font-mono border ${
                        (tex.stock ?? 30) <= 0
                          ? isLight
                            ? 'bg-red-50 text-red-700 border-red-200'
                            : 'bg-red-500/20 text-red-400 border-red-500/30'
                          : (tex.stock ?? 30) < 10
                          ? isLight
                            ? 'bg-amber-50 text-amber-700 border-amber-200'
                            : 'bg-amber-500/20 text-amber-400 border-amber-500/30'
                          : isLight
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30'
                      }`}
                    >
                      {(tex.stock ?? 30) <= 0 ? 'AGOTADO (0)' : `${tex.stock ?? 30} planchas`}
                    </span>
                  </div>
                  <div className={`flex items-center justify-between gap-1 pt-2 border-t ${isLight ? 'border-zinc-200' : 'border-zinc-800/80'}`}>
                    <span className={`text-xs ${isLight ? 'text-zinc-600' : 'text-zinc-500'}`}>Ajuste rápido:</span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          const current = tex.stock ?? 30;
                          const next = Math.max(0, current - 5);
                          updateTexture(tex.id, { stock: next });
                          showToast(`Stock de "${tex.name}" actualizado a ${next} planchas.`);
                        }}
                        className={`px-1.5 py-0.5 rounded text-xs font-mono font-semibold cursor-pointer transition-colors ${
                          isLight
                            ? 'bg-white hover:bg-zinc-200 text-zinc-700 border border-zinc-300'
                            : 'bg-zinc-800 hover:bg-zinc-700 text-zinc-300'
                        }`}
                        title="Restar 5"
                      >
                        -5
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const current = tex.stock ?? 30;
                          const next = Math.max(0, current - 1);
                          updateTexture(tex.id, { stock: next });
                          showToast(`Stock de "${tex.name}" actualizado a ${next} planchas.`);
                        }}
                        className={`px-1.5 py-0.5 rounded text-xs font-mono font-semibold cursor-pointer transition-colors ${
                          isLight
                            ? 'bg-white hover:bg-zinc-200 text-zinc-700 border border-zinc-300'
                            : 'bg-zinc-800 hover:bg-zinc-700 text-zinc-300'
                        }`}
                        title="Restar 1"
                      >
                        -1
                      </button>
                      <input
                        type="number"
                        min="0"
                        value={tex.stock ?? 30}
                        onChange={(e) => {
                          const val = Math.max(0, parseInt(e.target.value, 10) || 0);
                          updateTexture(tex.id, { stock: val });
                        }}
                        className={`w-14 px-1 py-0.5 border rounded text-xs text-center font-mono font-bold focus:outline-none focus:border-orange-500 ${
                          isLight
                            ? 'bg-white border-zinc-300 text-zinc-900'
                            : 'bg-zinc-900 border-zinc-700 text-white'
                        }`}
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const current = tex.stock ?? 30;
                          const next = current + 1;
                          updateTexture(tex.id, { stock: next });
                          showToast(`Stock de "${tex.name}" actualizado a ${next} planchas.`);
                        }}
                        className={`px-1.5 py-0.5 rounded text-xs font-mono font-semibold cursor-pointer transition-colors ${
                          isLight
                            ? 'bg-white hover:bg-zinc-200 text-zinc-700 border border-zinc-300'
                            : 'bg-zinc-800 hover:bg-zinc-700 text-zinc-300'
                        }`}
                        title="Sumar 1"
                      >
                        +1
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const current = tex.stock ?? 30;
                          const next = current + 10;
                          updateTexture(tex.id, { stock: next });
                          showToast(`Stock de "${tex.name}" actualizado a ${next} planchas.`);
                        }}
                        className={`px-1.5 py-0.5 rounded text-xs font-mono font-semibold cursor-pointer transition-colors ${
                          isLight
                            ? 'bg-white hover:bg-zinc-200 text-zinc-700 border border-zinc-300'
                            : 'bg-zinc-800 hover:bg-zinc-700 text-zinc-300'
                        }`}
                        title="Sumar 10"
                      >
                        +10
                      </button>
                    </div>
                  </div>
                </div>

                {/* Barra de Acciones y Superadmin VB */}
                <div className={`pt-2.5 border-t flex items-center justify-between gap-2 ${isLight ? 'border-zinc-200' : 'border-zinc-800'}`}>
                  {isPending && isSuperAdmin ? (
                    <div className="flex items-center gap-1.5 w-full">
                      <button
                        onClick={() => handleApprove(tex.id, tex.name)}
                        className="flex-1 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-1 cursor-pointer transition-colors shadow"
                        title="Aprobar y publicar en configurador"
                      >
                        <Check size={14} /> Dar VB
                      </button>
                      <button
                        onClick={() => handleStartEdit(tex)}
                        className={`py-1.5 px-2.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors flex items-center gap-1 ${
                          isLight
                            ? 'bg-zinc-100 hover:bg-orange-500 hover:text-white text-zinc-700 border border-zinc-300 hover:border-orange-500'
                            : 'bg-zinc-800 hover:bg-orange-500 hover:text-white text-zinc-300'
                        }`}
                        title="Editar o cambiar decorativo"
                      >
                        <Pencil size={13} />
                      </button>
                      <button
                        onClick={() => handleReject(tex.id, tex.name)}
                        className={`py-1.5 px-2.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                          isLight
                            ? 'bg-zinc-100 hover:bg-red-50 text-zinc-600 hover:text-red-600 border border-zinc-300 hover:border-red-200'
                            : 'bg-zinc-800 hover:bg-red-500/20 text-zinc-300 hover:text-red-400'
                        }`}
                        title="Rechazar terminación"
                      >
                        <X size={14} />
                      </button>
                    </div>
                  ) : (
                    <>
                      <button
                        onClick={() => handleToggle(tex.id, tex.name)}
                        className={`text-xs font-semibold transition-colors cursor-pointer ${
                          tex.active
                            ? isLight
                              ? 'text-zinc-600 hover:text-zinc-900'
                              : 'text-zinc-400 hover:text-white'
                            : isLight
                            ? 'text-emerald-600 hover:underline'
                            : 'text-emerald-400 hover:underline'
                        }`}
                      >
                        {tex.active ? 'Pausar' : 'Activar'}
                      </button>

                      <div className="flex items-center gap-1.5">
                        <button
                          onClick={() => handleStartEdit(tex)}
                          className={`px-2.5 py-1 rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors ${
                            isLight
                              ? 'bg-zinc-100 hover:bg-orange-500 hover:text-white text-zinc-700 border border-zinc-300 hover:border-orange-500'
                              : 'bg-zinc-800 hover:bg-orange-500 hover:text-white text-zinc-300'
                          }`}
                          title="Editar o cambiar decorativo"
                        >
                          <Pencil size={12} /> Editar
                        </button>
                        {isSuperAdmin && !isPending && (
                          <button
                            onClick={() => {
                              updateTexture(tex.id, { approvalStatus: 'pending', active: false });
                              showToast(`Terminación "${tex.name}" cambiada a Pendiente de VB.`, 'warning');
                            }}
                            className={`px-2.5 py-1 border rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors ${
                              isLight
                                ? 'bg-amber-50 hover:bg-amber-100 text-amber-700 border-amber-300'
                                : 'bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border-amber-500/30'
                            }`}
                            title="Pasar a Pendiente de VB para revisar o volver a dar VB"
                          >
                            <Clock size={12} /> Reabrir VB
                          </button>
                        )}
                        <button
                          onClick={() => handleDelete(tex.id, tex.name)}
                          className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                            isLight
                              ? 'text-zinc-500 hover:text-red-600 hover:bg-red-50'
                              : 'text-zinc-500 hover:text-red-400 hover:bg-red-500/10'
                          }`}
                          title="Eliminar decorativo"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {filteredTextures.length === 0 && (
        <div
          className={`p-12 text-center rounded-2xl border space-y-2 ${
            isLight ? 'bg-white border-zinc-200 shadow-sm' : 'bg-zinc-900/40 border-zinc-800/60'
          }`}
        >
          <Palette size={32} className={`mx-auto mb-2 ${isLight ? 'text-zinc-400' : 'text-zinc-600'}`} />
          <h4 className={`text-base font-bold ${isLight ? 'text-zinc-900' : 'text-white'}`}>No se encontraron terminaciones</h4>
          <p className="text-sm text-zinc-500">
            Intente cambiando los filtros de búsqueda, categoría o estado de aprobación.
          </p>
        </div>
      )}
    </div>
  );
}
