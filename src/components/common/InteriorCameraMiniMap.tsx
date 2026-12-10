import React, { useMemo, useRef, useState } from 'react';
import type { RoomConfig } from '../../utils/roomGeometry';
import {
  InteriorCameraPose,
  getEffectiveRoomVertices,
  getRoomBounds,
} from '../../utils/interiorCameraPlanner';

interface InteriorCameraMiniMapProps {
  roomConfig?: RoomConfig | null;
  cabinets: any[];
  architecturalElements?: any[];
  presets: InteriorCameraPose[];
  activePose: InteriorCameraPose;
  onChangePose: (pose: InteriorCameraPose) => void;
  isLight?: boolean;
}

export const InteriorCameraMiniMap: React.FC<InteriorCameraMiniMapProps> = ({
  roomConfig,
  cabinets,
  architecturalElements = [],
  presets,
  activePose,
  onChangePose,
  isLight = false,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [dragging, setDragging] = useState<'pos' | 'target' | null>(null);

  const vertices = useMemo(() => getEffectiveRoomVertices(roomConfig), [roomConfig]);
  const bounds = useMemo(() => getRoomBounds(vertices), [vertices]);

  const pad = Math.max(45, Math.max(bounds.width, bounds.depth) * 0.14);
  const viewBoxMinX = bounds.minX - pad;
  const viewBoxMinZ = bounds.minZ - pad;
  const viewBoxW = bounds.width + pad * 2;
  const viewBoxH = bounds.depth + pad * 2;

  const polygonPoints = useMemo(
    () => vertices.map((v) => `${v.x},${v.y}`).join(' '),
    [vertices]
  );

  const clientToWorld = (clientX: number, clientY: number): [number, number] | null => {
    const svg = svgRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;

    // Preservar relación de aspecto (meet) del viewBox
    const scale = Math.min(rect.width / viewBoxW, rect.height / viewBoxH);
    const renderedW = viewBoxW * scale;
    const renderedH = viewBoxH * scale;
    const offsetX = rect.left + (rect.width - renderedW) / 2;
    const offsetY = rect.top + (rect.height - renderedH) / 2;

    const wx = viewBoxMinX + (clientX - offsetX) / scale;
    const wz = viewBoxMinZ + (clientY - offsetY) / scale;
    return [Math.round(wx), Math.round(wz)];
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!dragging) return;
    const world = clientToWorld(e.clientX, e.clientY);
    if (!world) return;
    const clampedX = Math.max(bounds.minX - 15, Math.min(bounds.maxX + 15, world[0]));
    const clampedZ = Math.max(bounds.minZ - 15, Math.min(bounds.maxZ + 15, world[1]));

    if (dragging === 'pos') {
      onChangePose({
        ...activePose,
        id: 'custom',
        label: 'Personalizado',
        pos: [clampedX, clampedZ],
      });
    } else if (dragging === 'target') {
      onChangePose({
        ...activePose,
        id: 'custom',
        label: 'Personalizado',
        target: [clampedX, clampedZ],
      });
    }
  };

  const handlePointerUp = () => {
    setDragging(null);
  };

  // Cono de visión (FOV) desde pos hacia target
  const fovConePoints = useMemo(() => {
    const [px, pz] = activePose.pos;
    const [tx, tz] = activePose.target;
    const ang = Math.atan2(tz - pz, tx - px);
    const halfFovRad = ((activePose.fov || 54) * Math.PI) / 360;
    const coneLen = Math.min(180, Math.max(85, Math.hypot(tx - px, tz - pz) * 0.85));
    const lx = px + Math.cos(ang - halfFovRad) * coneLen;
    const lz = pz + Math.sin(ang - halfFovRad) * coneLen;
    const rx = px + Math.cos(ang + halfFovRad) * coneLen;
    const rz = pz + Math.sin(ang + halfFovRad) * coneLen;
    return `${px},${pz} ${lx},${lz} ${rx},${rz}`;
  }, [activePose]);

  const pinRadius = Math.max(8, Math.min(15, Math.max(bounds.width, bounds.depth) * 0.028));
  const strokeUnit = Math.max(1.5, Math.max(bounds.width, bounds.depth) * 0.005);

  const windows = useMemo(
    () => (architecturalElements || []).filter((el) => el?.type === 'window'),
    [architecturalElements]
  );

  return (
    <div className="space-y-1.5">
      <div
        className={`relative rounded-xl border overflow-hidden select-none ${
          isLight ? 'bg-slate-100 border-slate-200' : 'bg-zinc-950 border-white/10'
        }`}
      >
        <svg
          ref={svgRef}
          viewBox={`${viewBoxMinX} ${viewBoxMinZ} ${viewBoxW} ${viewBoxH}`}
          className="w-full h-44 touch-none cursor-crosshair"
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerLeave={handlePointerUp}
        >
          {/* Polígono del recinto */}
          <polygon
            points={polygonPoints}
            fill={isLight ? '#ffffff' : '#18181b'}
            stroke={isLight ? '#475569' : '#71717a'}
            strokeWidth={strokeUnit * 1.8}
            strokeLinejoin="round"
          />

          {/* Patios interiores (courtyards) */}
          {(roomConfig?.courtyards || []).map((hole, idx) =>
            Array.isArray(hole) && hole.length >= 3 ? (
              <polygon
                key={`hole-${idx}`}
                points={hole.map((v) => `${v.x},${v.y}`).join(' ')}
                fill={isLight ? '#e2e8f0' : '#09090b'}
                stroke={isLight ? '#94a3b8' : '#3f3f46'}
                strokeWidth={strokeUnit}
              />
            ) : null
          )}

          {/* Muebles del proyecto */}
          {(cabinets || []).map((cab) => {
            if (!Array.isArray(cab?.position)) return null;
            const cx = Number(cab.position[0]) || 0;
            const cz = Number(cab.position[2]) || 0;
            const w = Number(cab.width) || 60;
            const d = Number(cab.depth) || 60;
            const rotDeg = ((Number(cab.rotation) || 0) * 180) / Math.PI;
            const isIsland = cab.type === 'island';
            const isWall = cab.type === 'wall';
            return (
              <rect
                key={cab.id}
                x={-w / 2}
                y={-d / 2}
                width={w}
                height={d}
                transform={`translate(${cx}, ${cz}) rotate(${-rotDeg})`}
                fill={
                  isIsland
                    ? 'rgba(249, 115, 22, 0.30)'
                    : isWall
                    ? 'rgba(148, 163, 184, 0.18)'
                    : isLight
                    ? 'rgba(100, 116, 139, 0.35)'
                    : 'rgba(161, 161, 170, 0.28)'
                }
                stroke={isIsland ? '#f97316' : isLight ? '#64748b' : '#71717a'}
                strokeWidth={strokeUnit * 0.8}
                strokeDasharray={isWall ? `${strokeUnit * 2} ${strokeUnit * 2}` : undefined}
                rx={strokeUnit}
              />
            );
          })}

          {/* Ventanas modeladas (marcadas en celeste) */}
          {windows.map((win, idx) => {
            if (!Array.isArray(win?.position)) return null;
            const wx = Number(win.position[0]) || 0;
            const wz = Number(win.position[2]) || 0;
            const w = Number(win.width) || 100;
            const rotDeg = ((Number(win.rotation) || 0) * 180) / Math.PI;
            return (
              <rect
                key={win.id || `win-${idx}`}
                x={-w / 2}
                y={-strokeUnit * 2.2}
                width={w}
                height={strokeUnit * 4.4}
                transform={`translate(${wx}, ${wz}) rotate(${-rotDeg})`}
                fill="#38bdf8"
                stroke="#0284c7"
                strokeWidth={strokeUnit * 0.6}
                rx={strokeUnit}
              />
            );
          })}

          {/* Cono de visión FOV */}
          <polygon
            points={fovConePoints}
            fill="rgba(249, 115, 22, 0.22)"
            stroke="rgba(249, 115, 22, 0.65)"
            strokeWidth={strokeUnit * 0.7}
            strokeDasharray={`${strokeUnit * 2} ${strokeUnit * 1.5}`}
          />

          {/* Línea eje de mirada */}
          <line
            x1={activePose.pos[0]}
            y1={activePose.pos[1]}
            x2={activePose.target[0]}
            y2={activePose.target[1]}
            stroke="#f97316"
            strokeWidth={strokeUnit * 0.9}
          />

          {/* Pines rápidos de presets */}
          {presets.map((preset, idx) => {
            const isSelected = activePose.id === preset.id;
            return (
              <g
                key={preset.id}
                onClick={(e) => {
                  e.stopPropagation();
                  onChangePose(preset);
                }}
                className="cursor-pointer"
              >
                <circle
                  cx={preset.pos[0]}
                  cy={preset.pos[1]}
                  r={pinRadius * 0.85}
                  fill={isSelected ? '#f97316' : isLight ? '#e2e8f0' : '#27272a'}
                  stroke={isSelected ? '#ffffff' : '#94a3b8'}
                  strokeWidth={strokeUnit * 0.9}
                />
                <text
                  x={preset.pos[0]}
                  y={preset.pos[1] + pinRadius * 0.32}
                  textAnchor="middle"
                  fontSize={pinRadius * 0.95}
                  fontWeight="bold"
                  fill={isSelected ? '#000000' : isLight ? '#334155' : '#e4e4e7'}
                  pointerEvents="none"
                >
                  {idx + 1}
                </text>
              </g>
            );
          })}

          {/* Punto objetivo (arrastrable para girar mirada) */}
          <g
            onPointerDown={(e) => {
              e.stopPropagation();
              (e.currentTarget as any).setPointerCapture?.(e.pointerId);
              setDragging('target');
            }}
            className="cursor-grab active:cursor-grabbing"
          >
            <circle
              cx={activePose.target[0]}
              cy={activePose.target[1]}
              r={pinRadius * 0.72}
              fill="#38bdf8"
              stroke="#ffffff"
              strokeWidth={strokeUnit * 0.9}
            />
          </g>

          {/* Posición actual de la persona (arrastrable) */}
          <g
            onPointerDown={(e) => {
              e.stopPropagation();
              (e.currentTarget as any).setPointerCapture?.(e.pointerId);
              setDragging('pos');
            }}
            className="cursor-grab active:cursor-grabbing"
          >
            <circle
              cx={activePose.pos[0]}
              cy={activePose.pos[1]}
              r={pinRadius * 1.1}
              fill="#f97316"
              stroke="#ffffff"
              strokeWidth={strokeUnit * 1.2}
            />
            <circle
              cx={activePose.pos[0]}
              cy={activePose.pos[1]}
              r={pinRadius * 0.38}
              fill="#ffffff"
            />
          </g>
        </svg>

        <div className="absolute bottom-1.5 left-2 right-2 flex items-center justify-between pointer-events-none">
          <span className="px-2 py-0.5 rounded bg-black/65 text-[10px] font-semibold text-white">
            Arrastra naranja (persona) o azul (mirada)
          </span>
          {windows.length > 0 && (
            <span className="px-1.5 py-0.5 rounded bg-sky-500/85 text-[9px] font-bold text-white">
              Ventanas ({windows.length})
            </span>
          )}
        </div>
      </div>
    </div>
  );
};
