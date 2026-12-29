-- ==============================================================================
-- MIGRACIÓN PLAN ULTRA: 7 PERFILES DE EQUIPO, FLUJO CONECTADO (OC <-> BODEGA)
-- Y CHAT INTERNO POR PROYECTO (SUPABASE POSTGRESQL + RLS)
-- ==============================================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 1. Enums de Plan Ultra y flujo conectado
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'ultra_team_role') THEN
    CREATE TYPE public.ultra_team_role AS ENUM (
      'jefe_taller',
      'jefe_diseno',
      'administrativo_compras',
      'bodega',
      'disenador',
      'vendedores',
      'superadmin_dueno'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'ultra_design_vb_status') THEN
    CREATE TYPE public.ultra_design_vb_status AS ENUM (
      'draft',
      'pending_vb',
      'approved',
      'changes_requested'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'ultra_crm_stage') THEN
    CREATE TYPE public.ultra_crm_stage AS ENUM (
      'lead',
      'quoting',
      'waiting_design_vb',
      'sent_to_client',
      'closed_won',
      'closed_lost'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'ultra_workshop_stage') THEN
    CREATE TYPE public.ultra_workshop_stage AS ENUM (
      'waiting_materials',
      'queued',
      'cutting',
      'edgebanding',
      'assembly',
      'quality_check',
      'ready_for_delivery'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'ultra_material_stock_status') THEN
    CREATE TYPE public.ultra_material_stock_status AS ENUM (
      'pending_check',
      'available',
      'partial',
      'missing',
      'ordered',
      'received'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'ultra_oc_status') THEN
    CREATE TYPE public.ultra_oc_status AS ENUM (
      'draft',
      'issued',
      'partially_received',
      'received',
      'cancelled'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'ultra_chat_tag') THEN
    CREATE TYPE public.ultra_chat_tag AS ENUM (
      'comentario',
      'faltante_bodega',
      'oc_emitida',
      'recepcion_bodega',
      'vb_diseno',
      'avance_taller',
      'crm_venta'
    );
  END IF;
END $$;

-- 2. Extensión de public.profiles para asignar plan y perfil Ultra
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS subscription_plan TEXT DEFAULT 'free',
  ADD COLUMN IF NOT EXISTS ultra_team_role public.ultra_team_role,
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT TRUE;

-- Helper RLS para consultar el perfil Ultra del usuario autenticado
CREATE OR REPLACE FUNCTION public.get_auth_ultra_role()
RETURNS public.ultra_team_role
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT ultra_team_role FROM public.profiles WHERE id = auth.uid() LIMIT 1;
$$;

-- 3. Configuración de encendido/apagado de perfiles por empresa (Tenant Ultra)
-- REGLA: Siempre inicia SOLO 'superadmin_dueno' = TRUE y los otros 6 en FALSE.
CREATE TABLE IF NOT EXISTS public.ultra_tenant_role_settings (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  role public.ultra_team_role NOT NULL,
  is_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (tenant_id, role),
  CONSTRAINT chk_owner_always_enabled CHECK (
    role <> 'superadmin_dueno' OR is_enabled = TRUE
  )
);

-- Función helper para inicializar los 7 perfiles de un nuevo tenant Ultra
CREATE OR REPLACE FUNCTION public.init_ultra_tenant_roles(p_tenant_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  INSERT INTO public.ultra_tenant_role_settings (tenant_id, role, is_enabled)
  VALUES
    (p_tenant_id, 'superadmin_dueno', TRUE),
    (p_tenant_id, 'jefe_taller', FALSE),
    (p_tenant_id, 'jefe_diseno', FALSE),
    (p_tenant_id, 'administrativo_compras', FALSE),
    (p_tenant_id, 'bodega', FALSE),
    (p_tenant_id, 'disenador', FALSE),
    (p_tenant_id, 'vendedores', FALSE)
  ON CONFLICT (tenant_id, role) DO NOTHING;
END;
$$;

-- 4. Flujo conectado por proyecto (Diseño/Gantt <-> Ventas CRM <-> Taller)
CREATE TABLE IF NOT EXISTS public.ultra_project_workflows (
  project_id UUID PRIMARY KEY REFERENCES public.projects(id) ON DELETE CASCADE,
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  assigned_designer_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  design_vb_status public.ultra_design_vb_status NOT NULL DEFAULT 'draft',
  design_vb_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  design_vb_at TIMESTAMPTZ,
  design_vb_notes TEXT,
  gantt_start_date DATE,
  gantt_due_date DATE,
  gantt_progress_pct INT NOT NULL DEFAULT 0 CHECK (gantt_progress_pct BETWEEN 0 AND 100),
  crm_stage public.ultra_crm_stage NOT NULL DEFAULT 'quoting',
  crm_notes TEXT,
  confirmed_to_workshop_at TIMESTAMPTZ,
  workshop_stage public.ultra_workshop_stage NOT NULL DEFAULT 'waiting_materials',
  workshop_notes TEXT,
  workshop_updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  workshop_updated_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 5. Órdenes de Compra (Compras <-> Bodega)
CREATE TABLE IF NOT EXISTS public.ultra_purchase_orders (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  project_id UUID NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  oc_number TEXT NOT NULL,
  supplier_name TEXT NOT NULL,
  status public.ultra_oc_status NOT NULL DEFAULT 'issued',
  expected_delivery_date DATE,
  notes TEXT,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  received_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  received_at TIMESTAMPTZ,
  warehouse_receipt_notes TEXT,
  UNIQUE (tenant_id, oc_number)
);

-- 6. Listado de Materiales por Proyecto (Bodega <-> Compras <-> Taller)
CREATE TABLE IF NOT EXISTS public.ultra_project_materials (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  project_id UUID NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'insumo', -- 'tablero' | 'herraje' | 'cubierta' | 'insumo'
  spec TEXT DEFAULT '',
  quantity_required NUMERIC(10, 2) NOT NULL DEFAULT 1,
  quantity_in_stock NUMERIC(10, 2) NOT NULL DEFAULT 0,
  unit TEXT NOT NULL DEFAULT 'Unid.',
  stock_status public.ultra_material_stock_status NOT NULL DEFAULT 'pending_check',
  linked_oc_id UUID REFERENCES public.ultra_purchase_orders(id) ON DELETE SET NULL,
  notes TEXT,
  updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.ultra_purchase_order_items (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  oc_id UUID NOT NULL REFERENCES public.ultra_purchase_orders(id) ON DELETE CASCADE,
  material_item_id UUID REFERENCES public.ultra_project_materials(id) ON DELETE SET NULL,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  unit TEXT NOT NULL DEFAULT 'Unid.',
  quantity_ordered NUMERIC(10, 2) NOT NULL DEFAULT 1,
  quantity_received NUMERIC(10, 2) NOT NULL DEFAULT 0,
  unit_cost_clp NUMERIC(12, 2) NOT NULL DEFAULT 0
);

-- Vista segura para BODEGA: muestra OCs e ítems por recibir SIN costos ni montos CLP
CREATE OR REPLACE VIEW public.ultra_warehouse_purchase_orders_view AS
SELECT
  oc.id AS oc_id,
  oc.tenant_id,
  oc.project_id,
  oc.oc_number,
  oc.supplier_name,
  oc.status,
  oc.expected_delivery_date,
  oc.received_by,
  oc.received_at,
  oc.warehouse_receipt_notes,
  it.id AS item_id,
  it.material_item_id,
  it.code,
  it.name,
  it.unit,
  it.quantity_ordered,
  it.quantity_received
FROM public.ultra_purchase_orders oc
JOIN public.ultra_purchase_order_items it ON it.oc_id = oc.id;

-- 7. Chat Interno por Proyecto (todos los perfiles conectados al proyecto)
CREATE TABLE IF NOT EXISTS public.ultra_project_chat_messages (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  project_id UUID NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  author_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  author_name TEXT NOT NULL,
  author_role public.ultra_team_role NOT NULL,
  tag public.ultra_chat_tag NOT NULL DEFAULT 'comentario',
  content TEXT NOT NULL,
  is_system_event BOOLEAN NOT NULL DEFAULT FALSE,
  related_oc_number TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ultra_chat_project_created
  ON public.ultra_project_chat_messages (project_id, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_ultra_materials_project
  ON public.ultra_project_materials (project_id, stock_status);
CREATE INDEX IF NOT EXISTS idx_ultra_oc_project_status
  ON public.ultra_purchase_orders (project_id, status);

-- 8. Trigger conectado: al emitir ítem de OC -> vincula material y lo marca 'ordered'
CREATE OR REPLACE FUNCTION public.fn_ultra_oc_item_link_material()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  IF NEW.material_item_id IS NOT NULL THEN
    UPDATE public.ultra_project_materials
    SET
      linked_oc_id = NEW.oc_id,
      stock_status = 'ordered',
      updated_at = NOW()
    WHERE id = NEW.material_item_id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_ultra_oc_item_link_material ON public.ultra_purchase_order_items;
CREATE TRIGGER trg_ultra_oc_item_link_material
AFTER INSERT ON public.ultra_purchase_order_items
FOR EACH ROW
EXECUTE FUNCTION public.fn_ultra_oc_item_link_material();

-- 9. Trigger conectado: al recepcionar en Bodega -> actualiza stock y desbloquea Taller
CREATE OR REPLACE FUNCTION public.fn_ultra_oc_item_warehouse_receive()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_project_id UUID;
  v_pending_count INT;
BEGIN
  IF NEW.quantity_received IS DISTINCT FROM OLD.quantity_received AND NEW.material_item_id IS NOT NULL THEN
    UPDATE public.ultra_project_materials
    SET
      quantity_in_stock = LEAST(quantity_required, GREATEST(quantity_in_stock, NEW.quantity_received)),
      stock_status = CASE
        WHEN NEW.quantity_received >= NEW.quantity_ordered THEN 'received'::public.ultra_material_stock_status
        WHEN NEW.quantity_received > 0 THEN 'partial'::public.ultra_material_stock_status
        ELSE stock_status
      END,
      updated_at = NOW()
    WHERE id = NEW.material_item_id
    RETURNING project_id INTO v_project_id;

    -- Si todos los materiales del proyecto ya están listos, pasar Taller de waiting_materials -> queued
    IF v_project_id IS NOT NULL THEN
      SELECT COUNT(*) INTO v_pending_count
      FROM public.ultra_project_materials
      WHERE project_id = v_project_id
        AND stock_status NOT IN ('available', 'received');

      IF v_pending_count = 0 THEN
        UPDATE public.ultra_project_workflows
        SET
          workshop_stage = CASE
            WHEN workshop_stage = 'waiting_materials' THEN 'queued'::public.ultra_workshop_stage
            ELSE workshop_stage
          END,
          updated_at = NOW()
        WHERE project_id = v_project_id;
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_ultra_oc_item_warehouse_receive ON public.ultra_purchase_order_items;
CREATE TRIGGER trg_ultra_oc_item_warehouse_receive
AFTER UPDATE OF quantity_received ON public.ultra_purchase_order_items
FOR EACH ROW
EXECUTE FUNCTION public.fn_ultra_oc_item_warehouse_receive();

-- 10. Row Level Security (RLS) estricto por Tenant y Perfil Ultra
ALTER TABLE public.ultra_tenant_role_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ultra_project_workflows ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ultra_project_materials ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ultra_purchase_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ultra_purchase_order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ultra_project_chat_messages ENABLE ROW LEVEL SECURITY;

-- Configuración de roles: todos los del tenant ven; solo superadmin_dueno modifica
DROP POLICY IF EXISTS "ultra_roles_select" ON public.ultra_tenant_role_settings;
CREATE POLICY "ultra_roles_select" ON public.ultra_tenant_role_settings
  FOR SELECT USING (tenant_id = public.get_auth_tenant_id());

DROP POLICY IF EXISTS "ultra_roles_manage_owner" ON public.ultra_tenant_role_settings;
CREATE POLICY "ultra_roles_manage_owner" ON public.ultra_tenant_role_settings
  FOR ALL USING (
    tenant_id = public.get_auth_tenant_id()
    AND (public.get_auth_ultra_role() = 'superadmin_dueno' OR public.get_auth_role() = 'superadmin')
  );

-- Workflows de proyecto: acceso acotado por rol
DROP POLICY IF EXISTS "ultra_workflows_select" ON public.ultra_project_workflows;
CREATE POLICY "ultra_workflows_select" ON public.ultra_project_workflows
  FOR SELECT USING (
    tenant_id = public.get_auth_tenant_id()
    AND (
      public.get_auth_ultra_role() IN ('superadmin_dueno', 'jefe_diseno', 'vendedores', 'administrativo_compras', 'bodega')
      OR (public.get_auth_ultra_role() = 'disenador' AND assigned_designer_id = auth.uid())
      OR (public.get_auth_ultra_role() = 'jefe_taller' AND (design_vb_status = 'approved' OR crm_stage = 'closed_won'))
    )
  );

DROP POLICY IF EXISTS "ultra_workflows_update" ON public.ultra_project_workflows;
CREATE POLICY "ultra_workflows_update" ON public.ultra_project_workflows
  FOR UPDATE USING (
    tenant_id = public.get_auth_tenant_id()
    AND public.get_auth_ultra_role() IN ('superadmin_dueno', 'jefe_diseno', 'vendedores', 'jefe_taller', 'disenador')
  );

-- Materiales por proyecto: Bodega, Compras, Taller, Jefe de Diseño y Dueño ven; Bodega/Compras/Dueño editan
DROP POLICY IF EXISTS "ultra_materials_select" ON public.ultra_project_materials;
CREATE POLICY "ultra_materials_select" ON public.ultra_project_materials
  FOR SELECT USING (
    tenant_id = public.get_auth_tenant_id()
    AND public.get_auth_ultra_role() IN ('superadmin_dueno', 'bodega', 'administrativo_compras', 'jefe_taller', 'jefe_diseno')
  );

DROP POLICY IF EXISTS "ultra_materials_write" ON public.ultra_project_materials;
CREATE POLICY "ultra_materials_write" ON public.ultra_project_materials
  FOR ALL USING (
    tenant_id = public.get_auth_tenant_id()
    AND public.get_auth_ultra_role() IN ('superadmin_dueno', 'bodega', 'administrativo_compras')
  );

-- Órdenes de compra: Compras y Dueño gestionan; Bodega consulta y actualiza recepción
DROP POLICY IF EXISTS "ultra_oc_select" ON public.ultra_purchase_orders;
CREATE POLICY "ultra_oc_select" ON public.ultra_purchase_orders
  FOR SELECT USING (
    tenant_id = public.get_auth_tenant_id()
    AND public.get_auth_ultra_role() IN ('superadmin_dueno', 'administrativo_compras', 'bodega', 'jefe_taller')
  );

DROP POLICY IF EXISTS "ultra_oc_insert_compras" ON public.ultra_purchase_orders;
CREATE POLICY "ultra_oc_insert_compras" ON public.ultra_purchase_orders
  FOR INSERT WITH CHECK (
    tenant_id = public.get_auth_tenant_id()
    AND public.get_auth_ultra_role() IN ('superadmin_dueno', 'administrativo_compras')
  );

DROP POLICY IF EXISTS "ultra_oc_update_compras_bodega" ON public.ultra_purchase_orders;
CREATE POLICY "ultra_oc_update_compras_bodega" ON public.ultra_purchase_orders
  FOR UPDATE USING (
    tenant_id = public.get_auth_tenant_id()
    AND public.get_auth_ultra_role() IN ('superadmin_dueno', 'administrativo_compras', 'bodega')
  );

DROP POLICY IF EXISTS "ultra_oc_items_select" ON public.ultra_purchase_order_items;
CREATE POLICY "ultra_oc_items_select" ON public.ultra_purchase_order_items
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.ultra_purchase_orders oc
      WHERE oc.id = oc_id
        AND oc.tenant_id = public.get_auth_tenant_id()
        AND public.get_auth_ultra_role() IN ('superadmin_dueno', 'administrativo_compras', 'bodega')
    )
  );

DROP POLICY IF EXISTS "ultra_oc_items_write" ON public.ultra_purchase_order_items;
CREATE POLICY "ultra_oc_items_write" ON public.ultra_purchase_order_items
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM public.ultra_purchase_orders oc
      WHERE oc.id = oc_id
        AND oc.tenant_id = public.get_auth_tenant_id()
        AND public.get_auth_ultra_role() IN ('superadmin_dueno', 'administrativo_compras', 'bodega')
    )
  );

-- Chat Interno por Proyecto: todos los miembros activos del mismo tenant leen y escriben
DROP POLICY IF EXISTS "ultra_chat_select" ON public.ultra_project_chat_messages;
CREATE POLICY "ultra_chat_select" ON public.ultra_project_chat_messages
  FOR SELECT USING (tenant_id = public.get_auth_tenant_id());

DROP POLICY IF EXISTS "ultra_chat_insert" ON public.ultra_project_chat_messages;
CREATE POLICY "ultra_chat_insert" ON public.ultra_project_chat_messages
  FOR INSERT WITH CHECK (tenant_id = public.get_auth_tenant_id());
