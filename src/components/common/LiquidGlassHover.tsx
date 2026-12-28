import React, { createContext, useContext, useState } from 'react';
import { motion } from 'motion/react';

export const LIQUID_GLASS_SPRING = {
  type: 'spring' as const,
  stiffness: 460,
  damping: 32,
  mass: 0.7,
};

export const LIQUID_GLASS_ACCORDION_SPRING = {
  type: 'spring' as const,
  stiffness: 430,
  damping: 30,
  mass: 0.75,
};

export type LiquidGlassPillVariant = 'card' | 'subtle' | 'rail' | 'danger';

export function getLiquidGlassPillClass(
  isLight: boolean,
  variant: LiquidGlassPillVariant = 'card'
): string {
  if (variant === 'danger') {
    return isLight
      ? 'bg-rose-50/95 border-rose-200/90 shadow-[0_4px_14px_rgba(225,29,72,0.10),inset_0_1px_1px_rgba(255,255,255,0.95)]'
      : 'bg-rose-500/20 border-rose-400/35 shadow-[0_6px_18px_rgba(0,0,0,0.32),inset_0_1px_1px_rgba(255,255,255,0.16)]';
  }
  if (variant === 'rail') {
    return isLight
      ? 'bg-slate-900/[0.07] border-slate-300/80 shadow-[inset_0_1px_1px_rgba(255,255,255,0.9)]'
      : 'bg-white/[0.14] border-white/25 shadow-[inset_0_1px_2px_rgba(255,255,255,0.2)]';
  }
  if (variant === 'subtle') {
    return isLight
      ? 'bg-white/75 border-white/95 shadow-[0_2px_10px_rgba(15,23,42,0.06),inset_0_1px_1px_rgba(255,255,255,0.95)]'
      : 'bg-white/[0.09] border-white/15 shadow-[inset_0_1px_1px_rgba(255,255,255,0.16)]';
  }
  return isLight
    ? 'bg-white/92 border-white shadow-[0_4px_14px_rgba(15,23,42,0.08),inset_0_1px_1px_rgba(255,255,255,0.95)]'
    : 'bg-white/[0.12] border-white/20 shadow-[0_6px_18px_rgba(0,0,0,0.32),inset_0_1px_1px_rgba(255,255,255,0.2)]';
}

export function getLiquidGlassHoverSurfaceClass(isLight: boolean): string {
  return isLight
    ? 'bg-white/65 border-slate-200/80 text-slate-700 hover:bg-white/95 hover:border-white hover:text-slate-950 hover:shadow-[0_4px_14px_rgba(15,23,42,0.08),inset_0_1px_1px_rgba(255,255,255,0.95)]'
    : 'bg-white/[0.04] border-white/12 text-slate-200 hover:bg-white/[0.12] hover:border-white/22 hover:text-white hover:shadow-[0_6px_18px_rgba(0,0,0,0.32),inset_0_1px_1px_rgba(255,255,255,0.2)]';
}

interface LiquidGlassPillProps {
  layoutId: string;
  isLight: boolean;
  variant?: LiquidGlassPillVariant;
  insetClass?: string;
  roundedClass?: string;
  spring?: 'pill' | 'accordion';
}

export function LiquidGlassPill({
  layoutId,
  isLight,
  variant = 'card',
  insetClass = 'inset-0',
  roundedClass = 'rounded-xl',
  spring = 'pill',
}: LiquidGlassPillProps) {
  return (
    <motion.span
      layoutId={layoutId}
      transition={spring === 'accordion' ? LIQUID_GLASS_ACCORDION_SPRING : LIQUID_GLASS_SPRING}
      aria-hidden="true"
      className={`pointer-events-none absolute ${insetClass} ${roundedClass} border ${getLiquidGlassPillClass(
        isLight,
        variant
      )}`}
    />
  );
}

interface LiquidGlassHoverContextValue {
  hoveredKey: string | null;
  setHoveredKey: (key: string | null) => void;
  layoutId: string;
  isLight: boolean;
}

const LiquidGlassHoverContext = createContext<LiquidGlassHoverContextValue | null>(null);

interface LiquidGlassHoverGroupProps {
  layoutId: string;
  isLight: boolean;
  className?: string;
  children: React.ReactNode;
}

export function LiquidGlassHoverGroup({
  layoutId,
  isLight,
  className,
  children,
}: LiquidGlassHoverGroupProps) {
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);

  return (
    <LiquidGlassHoverContext.Provider
      value={{ hoveredKey, setHoveredKey, layoutId, isLight }}
    >
      <div className={className} onMouseLeave={() => setHoveredKey(null)}>
        {children}
      </div>
    </LiquidGlassHoverContext.Provider>
  );
}

export function useLiquidGlassHover(itemKey: string) {
  const ctx = useContext(LiquidGlassHoverContext);
  const isHovered = Boolean(ctx && ctx.hoveredKey === itemKey);
  return {
    isHovered,
    layoutId: ctx?.layoutId,
    isLight: ctx?.isLight ?? false,
    onMouseEnter: () => ctx?.setHoveredKey(itemKey),
    clearHover: () => ctx?.setHoveredKey(null),
  };
}
