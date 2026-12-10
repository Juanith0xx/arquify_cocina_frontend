import React from 'react';
import { AlertTriangle, X, Check, Layers } from 'lucide-react';
import { useKitchenStore } from '../../store/kitchenStore';
import { getAvailableRunsForAuxCountertop } from '../../utils/auxiliaryCountertopGeometry';

interface AuxCountertopIslandFlushModalProps {
  isLight?: boolean;
  onAfterConfirmInsert?: () => void;
}

export function AuxCountertopIslandFlushModal({
  isLight: isLightProp,
  onAfterConfirmInsert,
}: AuxCountertopIslandFlushModalProps = {}) {
  const {
    auxIslandFlushAlert,
    setAuxIslandFlushAlert,
    setCountertopConfig,
    setIslandBackConfig,
    updateCabinet,
    addAuxiliaryCountertop,
    updateAuxiliaryCountertop,
  } = useKitchenStore();

  const isLight =
    isLightProp ??
    (typeof window !== 'undefined' && localStorage.getItem('arquify_kitchen_theme') === 'light');

  if (!auxIslandFlushAlert || !auxIslandFlushAlert.isOpen) {
    return null;
  }

  const {
    action,
    targetRunId,
    auxId,
    rearOverhangCm,
    maxCabDepthCm,
    backPanelEnabled,
    hasExtendedDecorativeSides,
    hasWaterfalls,
    isCountertopBackMaterial,
    hasDecorativeSides,
    extendedSideCabinetIds,
    previousAuxSnapshot,
  } = auxIslandFlushAlert;

  const handleCancel = () => {
    if (action === 'drag_to_island' && auxId && previousAuxSnapshot) {
      updateAuxiliaryCountertop(auxId, previousAuxSnapshot);
    }
    setAuxIslandFlushAlert(null);
  };

  const handleConfirmFlush = () => {
    const state = useKitchenStore.getState();

    // 1. Dejar la cubierta de la isla sin voladizo posterior (0 cm, de tope con el mueble)
    const runs = getAvailableRunsForAuxCountertop(
      state.cabinets,
      state.countertopConfig,
      state.walls,
      state.architecturalElements,
      state.roomConfig,
      state.islandBackConfig
    );
    const islandRunsCount = runs.filter((r) => r.type === 'island').length;

    if (islandRunsCount <= 1) {
      const existingOverrides = state.countertopConfig.runOverrides;
      const nextRunOverrides =
        existingOverrides && existingOverrides[targetRunId]
          ? {
              ...existingOverrides,
              [targetRunId]: {
                ...existingOverrides[targetRunId],
                overhangBackCm: 0,
              },
            }
          : existingOverrides;

      setCountertopConfig({
        islandOverhangBackCm: 0,
        islandOverhangCm: 0,
        overhangBackCm: 0,
        ...(nextRunOverrides ? { runOverrides: nextRunOverrides } : {}),
      });
    } else {
      setCountertopConfig({
        runOverrides: {
          ...(state.countertopConfig.runOverrides || {}),
          [targetRunId]: {
            ...(state.countertopConfig.runOverrides?.[targetRunId] || {}),
            overhangBackCm: 0,
          },
        },
      });
    }

    // 2. Ajustar tapas laterales individuales de módulos extremos si sobresalían hacia atrás
    if (extendedSideCabinetIds.length > 0) {
      extendedSideCabinetIds.forEach(({ id, side }) => {
        const cab = useKitchenStore.getState().cabinets.find((c) => c.id === id);
        if (!cab) return;
        if (side === 'left' && cab.leftCoverPanel?.enabled) {
          updateCabinet(id, {
            leftCoverPanel: {
              ...cab.leftCoverPanel,
              depth: maxCabDepthCm,
            },
          });
        } else if (side === 'right' && cab.rightCoverPanel?.enabled) {
          updateCabinet(id, {
            rightCoverPanel: {
              ...cab.rightCoverPanel,
              depth: maxCabDepthCm,
            },
          });
        }
      });
    }

    // 3. Activar la placa trasera exterior de la isla y dejar costados decorativos a tope (preservando el material elegido)
    const currentBack = useKitchenStore.getState().islandBackConfig;
    const needsSideDepthClamp =
      currentBack.materialType !== 'countertop' &&
      Boolean(currentBack.sidesEnabled) &&
      (currentBack.sideDepthCm ?? maxCabDepthCm) > maxCabDepthCm + 0.05;

    setIslandBackConfig({
      enabled: true,
      ...(needsSideDepthClamp ? { sideDepthCm: maxCabDepthCm } : {}),
    });

    // 4. Ejecutar la colocación / cambio a Cubierta Auxiliar en L
    if (action === 'insert') {
      addAuxiliaryCountertop('l_shape', targetRunId);
      onAfterConfirmInsert?.();
    } else if (action === 'switch_to_l' && auxId) {
      const currentItem = (useKitchenStore.getState().auxiliaryCountertops || []).find(
        (a) => a.id === auxId
      );
      if (currentItem) {
        updateAuxiliaryCountertop(auxId, {
          shape: 'l_shape',
          attachSide: currentItem.attachSide === 'back' ? 'left' : currentItem.attachSide,
          wrapFace: 'back',
        });
      }
    }

    setAuxIslandFlushAlert(null);
  };

  const materialSummaryLabel =
    isCountertopBackMaterial || hasWaterfalls
      ? hasDecorativeSides && !isCountertopBackMaterial
        ? 'Cubierta con cascada / laterales y trasera combinados'
        : 'Mismo material de cubierta y cascadas (Piedra / Cuarzo)'
      : hasDecorativeSides
        ? 'Tapa lateral y placa trasera en otro material (Melamina / HPL)'
        : 'Placa trasera exterior (Melamina / HPL o Piedra)';

  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200">
      <div
        className={`border rounded-2xl max-w-lg w-full p-6 shadow-2xl relative transition-colors ${
          isLight
            ? 'bg-white border-amber-400 text-slate-900 shadow-slate-900/10'
            : 'bg-slate-900 border-amber-500/40 text-slate-100 shadow-amber-950/40'
        }`}
      >
        {/* Botón cerrar esquina */}
        <button
          type="button"
          onClick={handleCancel}
          className={`absolute top-4 right-4 p-1.5 rounded-lg transition cursor-pointer ${
            isLight
              ? 'text-slate-400 hover:text-slate-800 hover:bg-slate-100'
              : 'text-slate-400 hover:text-white hover:bg-slate-800'
          }`}
          title="Cerrar"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Encabezado */}
        <div className="flex items-start gap-4 mb-4">
          <div
            className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 ${
              isLight
                ? 'bg-amber-100 border border-amber-300 text-amber-700'
                : 'bg-amber-500/20 border border-amber-500/40 text-amber-400'
            }`}
          >
            <AlertTriangle className="w-6 h-6" />
          </div>
          <div className="pr-6">
            <span
              className={`text-[11px] font-black uppercase tracking-wider px-2 py-0.5 rounded border ${
                isLight
                  ? 'text-amber-800 bg-amber-100 border-amber-200'
                  : 'text-amber-400 bg-amber-500/10 border-amber-500/20'
              }`}
            >
              Requisito Constructivo en Isla
            </span>
            <h3 className={`text-lg font-bold mt-1 ${isLight ? 'text-slate-900' : 'text-white'}`}>
              Cubierta Auxiliar en L: Placa Trasera de Tope
            </h3>
          </div>
        </div>

        {/* Cuerpo informativo */}
        <div
          className={`space-y-3 text-xs leading-relaxed mb-6 ${
            isLight ? 'text-slate-600' : 'text-slate-300'
          }`}
        >
          <p>
            Para instalar una{' '}
            <strong className={isLight ? 'text-slate-900 font-bold' : 'text-white'}>
              Cubierta Auxiliar en L
            </strong>{' '}
            en la isla, la{' '}
            <strong className={isLight ? 'text-amber-700 font-bold' : 'text-amber-300'}>
              cubierta y la placa trasera exterior deben quedar de tope con los bordes
            </strong>{' '}
            (sin retranqueo ni voladizo trasero), ya sea utilizando el{' '}
            <strong className={isLight ? 'text-slate-900' : 'text-white'}>
              mismo material de la cubierta y las cascadas
            </strong>{' '}
            o con{' '}
            <strong className={isLight ? 'text-slate-900' : 'text-white'}>
              tapa lateral y placa trasera de otro material (Melamina / HPL)
            </strong>
            .
          </p>

          {/* Resumen técnico */}
          <div
            className={`rounded-xl p-3.5 space-y-2 border ${
              isLight
                ? 'bg-slate-50 border-slate-200 text-slate-700'
                : 'bg-slate-800/80 border-slate-700/80 text-slate-300'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className={isLight ? 'text-slate-500' : 'text-slate-400'}>
                Voladizo / retranqueo trasero actual:
              </span>
              <span
                className={`font-mono font-bold ${
                  rearOverhangCm > 0
                    ? 'text-red-500'
                    : isLight
                      ? 'text-emerald-700'
                      : 'text-emerald-400'
                }`}
              >
                {rearOverhangCm > 0 ? `${rearOverhangCm} cm → 0 cm (A ras)` : '0 cm (A ras)'}
              </span>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className={isLight ? 'text-slate-500' : 'text-slate-400'}>
                Placa trasera exterior de isla:
              </span>
              <span
                className={`font-mono font-bold ${
                  !backPanelEnabled
                    ? isLight
                      ? 'text-amber-700'
                      : 'text-amber-300'
                    : isLight
                      ? 'text-emerald-700'
                      : 'text-emerald-400'
                }`}
              >
                {backPanelEnabled ? 'Activa (quedará a tope)' : 'Inactiva → Se activará'}
              </span>
            </div>

            {hasExtendedDecorativeSides && (
              <div className="flex items-center justify-between gap-2">
                <span className={isLight ? 'text-slate-500' : 'text-slate-400'}>
                  Tapas / costados laterales:
                </span>
                <span className="font-mono font-bold text-amber-500">
                  Ajuste a {maxCabDepthCm} cm (a ras)
                </span>
              </div>
            )}

            <div
              className={`flex items-center justify-between gap-2 border-t pt-2 ${
                isLight ? 'border-slate-200' : 'border-slate-700/60'
              }`}
            >
              <span className={`flex items-center gap-1.5 ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                <Layers className="w-3.5 h-3.5 text-orange-500 shrink-0" />
                Terminación conservada:
              </span>
              <span className={`text-[11px] font-semibold text-right ${isLight ? 'text-slate-800' : 'text-slate-200'}`}>
                {materialSummaryLabel}
              </span>
            </div>
          </div>

          <p className={isLight ? 'text-slate-500' : 'text-slate-400'}>
            <strong className={isLight ? 'text-slate-800' : 'text-slate-200'}>
              Motivo de fabricación:
            </strong>{' '}
            Si la placa trasera exterior queda retranqueada hacia adentro bajo un voladizo, el ala
            posterior de la cubierta auxiliar y sus ángulos metálicos L de fijación quedan volando
            sin superficie de apoyo ni anclaje.
          </p>
        </div>

        {/* Acciones */}
        <div className="flex flex-col sm:flex-row gap-2.5 justify-end">
          <button
            type="button"
            onClick={handleCancel}
            className={`py-2 px-4 rounded-xl text-xs font-semibold border transition cursor-pointer ${
              isLight
                ? 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-300'
                : 'bg-slate-800 hover:bg-slate-700 text-slate-300 border-slate-700'
            }`}
          >
            Cancelar / Mantener retranqueo
          </button>
          <button
            type="button"
            onClick={handleConfirmFlush}
            className="py-2 px-4 rounded-xl text-xs font-bold bg-amber-500 hover:bg-amber-400 text-slate-950 shadow-md shadow-amber-500/20 transition flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Check className="w-4 h-4" />
            Dejar a tope y colocar en L
          </button>
        </div>
      </div>
    </div>
  );
}
