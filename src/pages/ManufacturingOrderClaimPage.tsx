import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  ClipboardCheck,
  Factory,
  Home,
  Layers,
  Loader2,
  MapPin,
  ShieldCheck,
  Truck,
} from 'lucide-react';
import {
  ClaimOrderViewResponse,
  confirmOrderClaimByToken,
  fetchOrderClaimByToken,
} from '../utils/manufacturingOrdersApiService';

interface ManufacturingOrderClaimPageProps {
  token: string;
}

export function ManufacturingOrderClaimPage({ token }: ManufacturingOrderClaimPageProps) {
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<ClaimOrderViewResponse | null>(null);
  const [claiming, setClaiming] = useState(false);
  const [claimResult, setClaimResult] = useState<{
    status: 'success' | 'taken' | 'error';
    message: string;
  } | null>(null);

  const loadOrder = async () => {
    setLoading(true);
    const res = await fetchOrderClaimByToken(token);
    setData(res);
    setLoading(false);
  };

  useEffect(() => {
    void loadOrder();
  }, [token]);

  const handleConfirmClaim = async () => {
    setClaiming(true);
    const res = await confirmOrderClaimByToken(token);
    setClaiming(false);

    if (res.success) {
      setClaimResult({
        status: 'success',
        message:
          res.message ||
          '¡Proyecto adjudicado con éxito! Coordinaremos el despacho de materiales a tu taller.',
      });
      void loadOrder();
    } else if (res.alreadyTaken) {
      setClaimResult({
        status: 'taken',
        message: res.error || 'Este proyecto ya fue tomado por otro proveedor.',
      });
      void loadOrder();
    } else {
      setClaimResult({
        status: 'error',
        message: res.error || 'No se pudo completar la adjudicación.',
      });
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-zinc-950 text-white flex flex-col items-center justify-center p-6 gap-3">
        <Loader2 size={32} className="animate-spin text-orange-500" />
        <p className="text-sm text-slate-400">Cargando detalles de la orden Arquify...</p>
      </div>
    );
  }

  if (!data?.success || !data.order || !data.invite) {
    return (
      <div className="min-h-screen bg-zinc-950 text-white flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-zinc-900 border border-zinc-800 rounded-2xl p-6 text-center space-y-3">
          <AlertTriangle size={36} className="mx-auto text-amber-500" />
          <h1 className="text-lg font-extrabold">Enlace no disponible</h1>
          <p className="text-sm text-slate-400">
            {data?.error || 'Este enlace de proyecto no es válido o ha expirado.'}
          </p>
        </div>
      </div>
    );
  }

  const { order, invite } = data;
  const locationText = [order.commune, order.city, order.region].filter(Boolean).join(', ') || 'Por definir';
  const propertyLabel =
    order.propertyType === 'building'
      ? `Edificio · ${order.buildingAccess === 'stairs' ? 'Por escalera' : 'Por ascensor'}${order.buildingFloor ? ` (Piso ${order.buildingFloor})` : ''}`
      : 'Casa (acceso directo)';

  return (
    <div className="min-h-screen bg-zinc-950 text-slate-100 py-8 px-4">
      <div className="max-w-2xl mx-auto space-y-5">
        {/* Header Corporativo */}
        <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <span className="font-bellota text-3xl font-bold lowercase text-orange-500 leading-none">
              arquify
            </span>
            <p className="text-xs text-slate-400 mt-1 uppercase tracking-wider font-bold">
              Red de Proveedores de Manufactura
            </p>
          </div>
          <div className="text-right">
            <div className="text-[11px] uppercase tracking-wider text-slate-400 font-bold">
              Invitación dirigida a
            </div>
            <div className="text-sm font-extrabold text-white flex items-center gap-1.5 justify-end mt-0.5">
              <Factory size={15} className="text-orange-500" />
              <span>{invite.providerName}</span>
            </div>
          </div>
        </div>

        {/* Estado / Banner de resultado */}
        {claimResult && (
          <div
            className={`p-4 rounded-2xl border flex items-start gap-3 ${
              claimResult.status === 'success'
                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                : claimResult.status === 'taken'
                ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                : 'bg-red-500/15 border-red-500/40 text-red-300'
            }`}
          >
            {claimResult.status === 'success' ? (
              <CheckCircle2 size={20} className="shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle size={20} className="shrink-0 mt-0.5" />
            )}
            <div className="text-sm font-semibold">{claimResult.message}</div>
          </div>
        )}

        {/* Tarjeta principal del proyecto */}
        <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-zinc-800 pb-4">
            <div>
              <div className="text-xs font-mono font-extrabold text-orange-500">
                ORDEN {order.orderCode}
              </div>
              <h1 className="text-xl font-extrabold text-white mt-1">{order.projectName}</h1>
              <span className="inline-block mt-2 px-3 py-1 rounded-full bg-orange-500/15 border border-orange-500/35 text-orange-400 text-xs font-bold">
                {order.serviceModeLabel}
              </span>
            </div>

            <div className="bg-emerald-500/10 border border-emerald-500/30 rounded-xl px-4 py-3 text-right">
              <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-400">
                Tarifa Estandarizada Proveedor
              </div>
              <div className="text-2xl font-black font-mono text-emerald-400 mt-0.5">
                ${order.providerPayoutClp.toLocaleString('es-CL')} CLP
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-sm">
            <div className="p-3.5 rounded-xl bg-zinc-950 border border-zinc-800 space-y-1">
              <div className="text-[11px] uppercase font-bold text-slate-400 flex items-center gap-1.5">
                <MapPin size={13} className="text-orange-500" />
                <span>Ubicación del Proyecto</span>
              </div>
              <div className="font-bold text-white">{locationText}</div>
            </div>

            <div className="p-3.5 rounded-xl bg-zinc-950 border border-zinc-800 space-y-1">
              <div className="text-[11px] uppercase font-bold text-slate-400 flex items-center gap-1.5">
                {order.propertyType === 'building' ? (
                  <Building2 size={13} className="text-orange-500" />
                ) : (
                  <Home size={13} className="text-orange-500" />
                )}
                <span>Propiedad y Acceso</span>
              </div>
              <div className="font-bold text-white">{propertyLabel}</div>
            </div>

            <div className="p-3.5 rounded-xl bg-zinc-950 border border-zinc-800 space-y-1">
              <div className="text-[11px] uppercase font-bold text-slate-400 flex items-center gap-1.5">
                <Layers size={13} className="text-orange-500" />
                <span>Volumen de Manufactura</span>
              </div>
              <div className="font-bold text-white">
                {order.cabinetsCount} módulos · {order.netPanelsAreaM2.toFixed(1)} m² netos (~
                {order.boardCountEstimated} planchas)
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-zinc-950 border border-zinc-800 space-y-1">
              <div className="text-[11px] uppercase font-bold text-slate-400 flex items-center gap-1.5">
                <ClipboardCheck size={13} className="text-orange-500" />
                <span>Visita Rectificación Medidas</span>
              </div>
              <div className="font-bold text-white">
                {order.includeSiteMeasurement ? 'Incluida en la orden' : 'No requerida'}
              </div>
            </div>
          </div>

          <div className="p-4 rounded-xl bg-zinc-950 border border-zinc-800 flex items-start gap-3">
            <Truck size={18} className="text-orange-500 shrink-0 mt-0.5" />
            <div className="text-xs leading-relaxed text-slate-300">
              <strong className="text-white block">Despacho de Materiales a tu Taller:</strong>
              {invite.workshopAddress ||
                'Si tomas este proyecto, Arquify coordinará el envío de los materiales a tu dirección registrada.'}
            </div>
          </div>

          {order.notes && (
            <div className="p-3.5 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-slate-300">
              <strong className="text-white">Notas adicionales:</strong> {order.notes}
            </div>
          )}

          {/* CTA de adjudicación */}
          <div className="pt-2">
            {invite.claimedByThisProvider ? (
              <div className="p-4 rounded-2xl bg-emerald-500/15 border border-emerald-500/40 text-center space-y-1">
                <div className="text-base font-extrabold text-emerald-400 flex items-center justify-center gap-2">
                  <ShieldCheck size={20} />
                  <span>¡Este proyecto ya está adjudicado a tu taller!</span>
                </div>
                <p className="text-xs text-emerald-200">
                  Arquify despachará los materiales a tu taller y te enviará el paquete de fabricación.
                </p>
                {order.customerName && (
                  <p className="text-xs text-slate-300 pt-1">
                    Contacto obra: <strong>{order.customerName}</strong>
                    {order.customerPhone ? ` · ${order.customerPhone}` : ''}
                    {order.address ? ` · ${order.address}` : ''}
                  </p>
                )}
              </div>
            ) : invite.alreadyTakenByOther || !invite.canClaim ? (
              <div className="p-4 rounded-2xl bg-amber-500/15 border border-amber-500/40 text-center space-y-1">
                <div className="text-base font-extrabold text-amber-400">
                  Este proyecto ya fue tomado por otro proveedor
                </div>
                <p className="text-xs text-amber-200">
                  Te notificaremos por correo apenas se publique la próxima orden disponible en tu zona.
                </p>
              </div>
            ) : (
              <button
                type="button"
                disabled={claiming}
                onClick={() => void handleConfirmClaim()}
                className="w-full py-4 px-6 rounded-2xl bg-orange-500 hover:bg-orange-600 disabled:opacity-60 text-white text-base font-extrabold shadow-xl shadow-orange-500/25 flex items-center justify-center gap-2 transition-all cursor-pointer"
              >
                {claiming ? (
                  <>
                    <Loader2 size={18} className="animate-spin" />
                    <span>Confirmando adjudicación...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 size={18} />
                    <span>Confirmar: Tomo el proyecto</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
