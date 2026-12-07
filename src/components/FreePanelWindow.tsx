import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  GripHorizontal,
  Maximize2,
  Minimize2,
  Minus,
  Plus,
  RotateCcw,
  X,
} from "lucide-react";

export type ResizeDirection = "n" | "s" | "e" | "w" | "nw" | "ne" | "sw" | "se";

export type PanelAccent =
  | "amber"
  | "sky"
  | "emerald"
  | "violet"
  | "rose"
  | "slate";

const ACCENT_RING: Record<PanelAccent, string> = {
  amber: "border-amber-400/55 shadow-[0_0_0_1px_rgba(251,191,36,0.2)]",
  sky: "border-sky-400/55 shadow-[0_0_0_1px_rgba(56,189,248,0.2)]",
  emerald: "border-emerald-400/55 shadow-[0_0_0_1px_rgba(52,211,153,0.2)]",
  violet: "border-violet-400/55 shadow-[0_0_0_1px_rgba(167,139,250,0.2)]",
  rose: "border-rose-400/55 shadow-[0_0_0_1px_rgba(251,113,133,0.2)]",
  slate: "border-white/25",
};

const ACCENT_DOT: Record<PanelAccent, string> = {
  amber: "bg-amber-400",
  sky: "bg-sky-400",
  emerald: "bg-emerald-400",
  violet: "bg-violet-400",
  rose: "bg-rose-400",
  slate: "bg-slate-400",
};

interface ActiveInteraction {
  kind: "move" | "resize";
  dir?: ResizeDirection;
  startX: number;
  startY: number;
  origX: number;
  origY: number;
  origW: number;
  origH: number;
}

const RESIZE_CURSORS: Record<ResizeDirection, string> = {
  n: "cursor-ns-resize",
  s: "cursor-ns-resize",
  e: "cursor-ew-resize",
  w: "cursor-ew-resize",
  nw: "cursor-nwse-resize",
  se: "cursor-nwse-resize",
  ne: "cursor-nesw-resize",
  sw: "cursor-nesw-resize",
};

const RESIZE_HANDLE_CLASSES: Record<ResizeDirection, string> = {
  n: "top-0 left-3 right-3 h-1.5",
  s: "bottom-0 left-3 right-3 h-1.5",
  e: "top-3 bottom-3 right-0 w-1.5",
  w: "top-3 bottom-3 left-0 w-1.5",
  nw: "top-0 left-0 w-3.5 h-3.5",
  ne: "top-0 right-0 w-3.5 h-3.5",
  sw: "bottom-0 left-0 w-3.5 h-3.5",
  se: "bottom-0 right-0 w-4 h-4",
};

const ALL_DIRS: ResizeDirection[] = ["n", "s", "e", "w", "nw", "ne", "sw", "se"];

function isInteractiveTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return Boolean(
    target.closest("button, input, select, textarea, a, label, [data-no-drag='true']")
  );
}

/* ============================================================================
   1. FreeWorkspacePanel — Positioned inside a relative workspace canvas
   Supports free drag anywhere, 8-way resize, minimize, auto-fit, and reset
   ============================================================================ */

export interface FreeWorkspacePanelProps {
  id: string;
  title: string;
  subtitle?: string;
  icon?: React.ReactNode;
  accent?: PanelAccent;
  x: number;
  y: number;
  width: number;
  height: number | "auto";
  minWidth?: number;
  minHeight?: number;
  canvasWidth: number;
  canvasHeight: number;
  zIndex: number;
  isMinimized?: boolean;
  isCustom?: boolean;
  autoScaleEnabled?: boolean;
  designMinWidth?: number;
  headerExtra?: React.ReactNode;
  className?: string;
  bodyClassName?: string;
  onFocus: () => void;
  onChangeBounds: (next: {
    x: number;
    y: number;
    width: number;
    height?: number;
    moved?: boolean;
    resized?: boolean;
  }) => void;
  onAutoFit?: () => void;
  onToggleMinimize?: () => void;
  onReset?: () => void;
  onClose?: () => void;
  children: React.ReactNode;
}

export const FreeWorkspacePanel: React.FC<FreeWorkspacePanelProps> = ({
  id,
  title,
  subtitle,
  icon,
  accent = "amber",
  x,
  y,
  width,
  height,
  minWidth = 260,
  minHeight = 96,
  canvasWidth,
  canvasHeight,
  zIndex,
  isMinimized = false,
  isCustom = false,
  autoScaleEnabled = true,
  designMinWidth = 340,
  headerExtra,
  className = "",
  bodyClassName = "",
  onFocus,
  onChangeBounds,
  onAutoFit,
  onToggleMinimize,
  onReset,
  onClose,
  children,
}) => {
  const panelRef = useRef<HTMLDivElement | null>(null);
  const [interaction, setInteraction] = useState<ActiveInteraction | null>(null);
  const [measuredHeight, setMeasuredHeight] = useState<number>(
    typeof height === "number" ? height : 260
  );

  // Measure actual rendered height when height === "auto"
  useEffect(() => {
    const el = panelRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect && rect.height > 0) {
        setMeasuredHeight(Math.round(rect.height));
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [isMinimized, height]);

  const effectiveWidth = Math.max(
    Math.min(minWidth, Math.max(220, canvasWidth - 16)),
    Math.round(width)
  );
  const effectiveHeight = isMinimized
    ? 34
    : typeof height === "number"
    ? Math.max(minHeight, Math.round(height))
    : measuredHeight;

  const contentScale =
    autoScaleEnabled && !isMinimized && effectiveWidth < designMinWidth
      ? Math.max(0.62, Number((effectiveWidth / designMinWidth).toFixed(3)))
      : 1;

  useEffect(() => {
    if (!interaction) return;
    const prevSelect = document.body.style.userSelect;
    document.body.style.userSelect = "none";

    const maxCanvasW = Math.max(320, canvasWidth);
    const effectiveMinW = Math.min(minWidth, Math.max(220, maxCanvasW - 16));

    const handleMove = (e: PointerEvent) => {
      const dx = e.clientX - interaction.startX;
      const dy = e.clientY - interaction.startY;

      if (interaction.kind === "move") {
        const nextX = Math.max(
          0,
          Math.min(Math.max(0, maxCanvasW - Math.min(interaction.origW, 180)), interaction.origX + dx)
        );
        const nextY = Math.max(0, interaction.origY + dy);
        onChangeBounds({
          x: Math.round(nextX),
          y: Math.round(nextY),
          width: interaction.origW,
          height: typeof height === "number" ? interaction.origH : undefined,
          moved: true,
        });
        return;
      }

      const dir = interaction.dir || "se";
      let nextX = interaction.origX;
      let nextY = interaction.origY;
      let nextW = interaction.origW;
      let nextH = interaction.origH;

      if (dir.includes("e")) {
        nextW = Math.max(effectiveMinW, Math.min(maxCanvasW - nextX + 400, interaction.origW + dx));
      }
      if (dir.includes("s")) {
        nextH = Math.max(minHeight, interaction.origH + dy);
      }
      if (dir.includes("w")) {
        const rawW = interaction.origW - dx;
        const clampedW = Math.max(effectiveMinW, rawW);
        const appliedDx = interaction.origW - clampedW;
        const rawX = interaction.origX + appliedDx;
        if (rawX < 0) {
          nextX = 0;
          nextW = interaction.origX + interaction.origW;
        } else {
          nextX = rawX;
          nextW = clampedW;
        }
      }
      if (dir.includes("n")) {
        const rawH = interaction.origH - dy;
        const clampedH = Math.max(minHeight, rawH);
        const appliedDy = interaction.origH - clampedH;
        const rawY = interaction.origY + appliedDy;
        if (rawY < 0) {
          nextY = 0;
          nextH = interaction.origY + interaction.origH;
        } else {
          nextY = rawY;
          nextH = clampedH;
        }
      }

      onChangeBounds({
        x: Math.round(nextX),
        y: Math.round(nextY),
        width: Math.round(nextW),
        height: Math.round(nextH),
        resized: true,
      });
    };

    const handleUp = () => setInteraction(null);

    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    window.addEventListener("pointercancel", handleUp);
    return () => {
      document.body.style.userSelect = prevSelect;
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
      window.removeEventListener("pointercancel", handleUp);
    };
  }, [interaction, canvasWidth, canvasHeight, minWidth, minHeight, height, onChangeBounds]);

  const startMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    if (isInteractiveTarget(e.target)) return;
    e.preventDefault();
    e.stopPropagation();
    onFocus();
    const rect = panelRef.current?.getBoundingClientRect();
    setInteraction({
      kind: "move",
      startX: e.clientX,
      startY: e.clientY,
      origX: x,
      origY: y,
      origW: effectiveWidth,
      origH: typeof height === "number" ? height : Math.round(rect?.height || effectiveHeight),
    });
  };

  const startResize = (e: React.PointerEvent<HTMLDivElement>, dir: ResizeDirection) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    e.preventDefault();
    e.stopPropagation();
    onFocus();
    const rect = panelRef.current?.getBoundingClientRect();
    setInteraction({
      kind: "resize",
      dir,
      startX: e.clientX,
      startY: e.clientY,
      origX: x,
      origY: y,
      origW: effectiveWidth,
      origH: typeof height === "number" ? height : Math.round(rect?.height || effectiveHeight),
    });
  };

  return (
    <div
      ref={panelRef}
      data-free-panel={id}
      onPointerDown={() => onFocus()}
      style={{
        left: `${Math.round(x)}px`,
        top: `${Math.round(y)}px`,
        width: `${effectiveWidth}px`,
        height: isMinimized
          ? "34px"
          : typeof height === "number"
          ? `${Math.max(minHeight, Math.round(height))}px`
          : "auto",
        zIndex,
      }}
      className={`absolute flex flex-col rounded-lg border bg-[#121722]/98 shadow-[0_14px_34px_rgba(2,8,23,0.52)] transition-shadow ${
        interaction ? ACCENT_RING[accent] : "border-white/12 hover:border-white/22"
      } ${className}`}
    >
      {/* Drag Grip Header Bar */}
      <div
        onPointerDown={startMove}
        onDoubleClick={(e) => {
          if (isInteractiveTarget(e.target)) return;
          onAutoFit?.();
        }}
        title="ចាប់អូសផ្ទាំងនេះដាក់កន្លែងណាក៏បាន · ចុចពីរដងដើម្បីកំណត់ទំហំស្វ័យប្រវត្តិ"
        className={`h-[34px] px-2.5 bg-[#0F141E] flex items-center justify-between gap-2 select-none touch-none cursor-grab active:cursor-grabbing shrink-0 ${
          isMinimized ? "rounded-lg" : "rounded-t-lg border-b border-white/10"
        }`}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <GripHorizontal className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${ACCENT_DOT[accent]}`} />
          {icon && <span className="shrink-0 flex items-center">{icon}</span>}
          <span className="text-[11px] font-semibold text-slate-100 truncate">
            {title}
          </span>
          {subtitle && (
            <span className="text-[10px] text-slate-400 font-mono-tabular truncate hidden sm:inline">
              · {subtitle}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0" data-no-drag="true">
          {headerExtra}

          {onAutoFit && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onAutoFit();
              }}
              title="កែទំហំស្វ័យប្រវត្តិឱ្យសមនឹងអេក្រង់"
              className="w-6 h-6 rounded hover:bg-white/10 text-slate-300 hover:text-amber-300 flex items-center justify-center transition-colors"
            >
              <Maximize2 className="w-3 h-3" />
            </button>
          )}

          {isCustom && onReset && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onReset();
              }}
              title="កំណត់ទីតាំង និងទំហំដើមវិញ"
              className="w-6 h-6 rounded hover:bg-white/10 text-amber-300 hover:text-amber-200 flex items-center justify-center transition-colors"
            >
              <RotateCcw className="w-3 h-3" />
            </button>
          )}

          {onToggleMinimize && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleMinimize();
              }}
              title={isMinimized ? "ពង្រីកផ្ទាំង" : "បង្រួមផ្ទាំង"}
              className="w-6 h-6 rounded hover:bg-white/10 text-slate-300 hover:text-white flex items-center justify-center transition-colors"
            >
              {isMinimized ? (
                <Plus className="w-3 h-3" />
              ) : (
                <Minus className="w-3 h-3" />
              )}
            </button>
          )}

          {onClose && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onClose();
              }}
              title="បិទផ្ទាំង"
              className="w-6 h-6 rounded hover:bg-rose-500/20 text-slate-300 hover:text-rose-200 flex items-center justify-center transition-colors"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {/* Panel Body */}
      {!isMinimized && (
        <div
          className={`flex-1 min-h-0 overflow-auto rounded-b-lg ${bodyClassName}`}
        >
          {contentScale < 1 ? (
            <div
              style={{
                width: `${(100 / contentScale).toFixed(2)}%`,
                transform: `scale(${contentScale})`,
                transformOrigin: "top left",
              }}
            >
              {children}
            </div>
          ) : (
            children
          )}
        </div>
      )}

      {/* 8-Way Resize Handles (Disabled when minimized) */}
      {!isMinimized &&
        ALL_DIRS.map((dir) => (
          <div
            key={dir}
            data-no-drag="true"
            onPointerDown={(e) => startResize(e, dir)}
            title="ចាប់អូសដើម្បីបង្រួមតូច ឬពង្រីកធំទំហំផ្ទាំង"
            className={`absolute z-30 touch-none ${RESIZE_CURSORS[dir]} ${RESIZE_HANDLE_CLASSES[dir]} group/rsz`}
          >
            {dir === "se" && (
              <svg
                viewBox="0 0 12 12"
                className="w-3 h-3 text-slate-400/75 group-hover/rsz:text-amber-300 absolute bottom-0.5 right-0.5 transition-colors pointer-events-none"
                aria-hidden="true"
              >
                <path
                  d="M11 3L3 11M11 7L7 11"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                />
              </svg>
            )}
          </div>
        ))}

      {/* Live Drag / Resize HUD */}
      {interaction && (
        <div className="pointer-events-none absolute -top-7 left-1/2 -translate-x-1/2 px-2.5 py-0.5 rounded-full bg-slate-950/95 border border-amber-400/60 text-[10px] font-mono-tabular text-amber-300 whitespace-nowrap shadow-lg z-50">
          {interaction.kind === "move"
            ? `X ${Math.round(x)} · Y ${Math.round(y)}`
            : `${effectiveWidth}×${effectiveHeight}px${
                contentScale < 1 ? ` · ${Math.round(contentScale * 100)}%` : ""
              }`}
        </div>
      )}
    </div>
  );
};

/* ============================================================================
   2. DraggableFloatingWindow — Fixed-position floating popovers, inspectors,
   dropdown menus, and modals that can be dragged anywhere and resized cleanly
   ============================================================================ */

export interface DraggableFloatingWindowProps {
  isOpen: boolean;
  initialX: number;
  initialY: number;
  initialWidth: number;
  initialHeight?: number | "auto";
  minWidth?: number;
  minHeight?: number;
  anchorMode?: "center-top" | "top-left" | "center";
  zIndex?: number;
  title?: string;
  accent?: PanelAccent;
  showHeaderBar?: boolean;
  className?: string;
  bodyClassName?: string;
  role?: string;
  ariaLabel?: string;
  dataDropletMenu?: boolean;
  onMouseEnter?: React.MouseEventHandler<HTMLDivElement>;
  onMouseLeave?: React.MouseEventHandler<HTMLDivElement>;
  onPinFromMoveOrResize?: () => void;
  onInteractChange?: (active: boolean) => void;
  onClose?: () => void;
  windowRef?: React.RefObject<HTMLDivElement | null>;
  children: React.ReactNode;
}

export const DraggableFloatingWindow: React.FC<DraggableFloatingWindowProps> = ({
  isOpen,
  initialX,
  initialY,
  initialWidth,
  initialHeight = "auto",
  minWidth = 220,
  minHeight = 120,
  anchorMode = "top-left",
  zIndex = 130,
  title,
  accent = "amber",
  showHeaderBar = true,
  className = "",
  bodyClassName = "",
  role = "dialog",
  ariaLabel,
  dataDropletMenu = false,
  onMouseEnter,
  onMouseLeave,
  onPinFromMoveOrResize,
  onInteractChange,
  onClose,
  windowRef,
  children,
}) => {
  const localRef = useRef<HTMLDivElement | null>(null);
  const setRefs = useCallback(
    (node: HTMLDivElement | null) => {
      localRef.current = node;
      if (windowRef) {
        windowRef.current = node;
      }
    },
    [windowRef]
  );

  const computeAnchoredPos = useCallback(
    (w: number, h: number) => {
      const vw = typeof window !== "undefined" ? window.innerWidth : 1280;
      const vh = typeof window !== "undefined" ? window.innerHeight : 800;
      const clampedW = Math.min(w, Math.max(200, vw - 16));
      let rawX = initialX;
      let rawY = initialY;
      if (anchorMode === "center-top") {
        rawX = initialX - clampedW / 2;
        rawY = initialY;
      } else if (anchorMode === "center") {
        rawX = initialX - clampedW / 2;
        rawY = initialY - h / 2;
      }
      const x = Math.max(8, Math.min(vw - clampedW - 8, rawX));
      const y = Math.max(8, Math.min(vh - Math.min(h, 240) - 8, rawY));
      return { x: Math.round(x), y: Math.round(y), width: Math.round(clampedW) };
    },
    [initialX, initialY, anchorMode]
  );

  const [bounds, setBounds] = useState<{
    x: number;
    y: number;
    width: number;
    height: number | "auto";
    customMoved: boolean;
    customResized: boolean;
  }>(() => {
    const estH = typeof initialHeight === "number" ? initialHeight : 360;
    const pos = computeAnchoredPos(initialWidth, estH);
    return {
      x: pos.x,
      y: pos.y,
      width: pos.width,
      height: initialHeight,
      customMoved: false,
      customResized: false,
    };
  });

  const [isMinimized, setIsMinimized] = useState(false);
  const [interaction, setInteraction] = useState<ActiveInteraction | null>(null);

  // Reposition when initial anchor changes AND user hasn't dragged/resized it yet
  useLayoutEffect(() => {
    if (!isOpen) return;
    if (bounds.customMoved || bounds.customResized) return;
    const estH =
      typeof initialHeight === "number"
        ? initialHeight
        : localRef.current?.getBoundingClientRect().height || 340;
    const pos = computeAnchoredPos(initialWidth, estH);
    setBounds((prev) => ({
      ...prev,
      x: pos.x,
      y: pos.y,
      width: pos.width,
      height: initialHeight,
    }));
  }, [
    isOpen,
    initialX,
    initialY,
    initialWidth,
    initialHeight,
    bounds.customMoved,
    bounds.customResized,
    computeAnchoredPos,
  ]);

  // Reset custom flags when closed so reopening aligns cleanly at new anchor
  useEffect(() => {
    if (!isOpen) {
      setIsMinimized(false);
      setInteraction(null);
      setBounds((prev) => ({ ...prev, customMoved: false, customResized: false }));
    }
  }, [isOpen]);

  // Automatically clamp & shrink floating window when browser viewport resizes
  useEffect(() => {
    if (!isOpen) return;
    const onResize = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      setBounds((prev) => {
        const nextW = Math.min(prev.width, Math.max(200, vw - 16));
        const nextH =
          typeof prev.height === "number"
            ? Math.min(prev.height, Math.max(minHeight, vh - 20))
            : "auto";
        const nextX = Math.max(8, Math.min(vw - nextW - 8, prev.x));
        const nextY = Math.max(8, Math.min(vh - 72, prev.y));
        return { ...prev, x: nextX, y: nextY, width: nextW, height: nextH };
      });
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [isOpen, minHeight]);

  useEffect(() => {
    onInteractChange?.(Boolean(interaction));
  }, [interaction, onInteractChange]);

  useEffect(() => {
    if (!interaction) return;
    const prevSelect = document.body.style.userSelect;
    document.body.style.userSelect = "none";

    const handleMove = (e: PointerEvent) => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const dx = e.clientX - interaction.startX;
      const dy = e.clientY - interaction.startY;
      const effMinW = Math.min(minWidth, Math.max(190, vw - 16));

      if (interaction.kind === "move") {
        const nextX = Math.max(
          8,
          Math.min(vw - Math.min(interaction.origW, 140) - 8, interaction.origX + dx)
        );
        const nextY = Math.max(8, Math.min(vh - 54, interaction.origY + dy));
        setBounds((prev) => ({
          ...prev,
          x: Math.round(nextX),
          y: Math.round(nextY),
          customMoved: true,
        }));
        return;
      }

      const dir = interaction.dir || "se";
      let nextX = interaction.origX;
      let nextY = interaction.origY;
      let nextW = interaction.origW;
      let nextH = interaction.origH;

      if (dir.includes("e")) {
        nextW = Math.max(effMinW, Math.min(vw - nextX - 8, interaction.origW + dx));
      }
      if (dir.includes("s")) {
        nextH = Math.max(minHeight, Math.min(vh - nextY - 8, interaction.origH + dy));
      }
      if (dir.includes("w")) {
        const clampedW = Math.max(effMinW, interaction.origW - dx);
        const rawX = interaction.origX + (interaction.origW - clampedW);
        if (rawX < 8) {
          nextX = 8;
          nextW = interaction.origX + interaction.origW - 8;
        } else {
          nextX = rawX;
          nextW = clampedW;
        }
      }
      if (dir.includes("n")) {
        const clampedH = Math.max(minHeight, interaction.origH - dy);
        const rawY = interaction.origY + (interaction.origH - clampedH);
        if (rawY < 8) {
          nextY = 8;
          nextH = interaction.origY + interaction.origH - 8;
        } else {
          nextY = rawY;
          nextH = clampedH;
        }
      }

      setBounds((prev) => ({
        ...prev,
        x: Math.round(nextX),
        y: Math.round(nextY),
        width: Math.round(nextW),
        height: Math.round(nextH),
        customResized: true,
      }));
    };

    const handleUp = () => setInteraction(null);

    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    window.addEventListener("pointercancel", handleUp);
    return () => {
      document.body.style.userSelect = prevSelect;
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
      window.removeEventListener("pointercancel", handleUp);
    };
  }, [interaction, minWidth, minHeight]);

  if (!isOpen) return null;

  const startMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    if (isInteractiveTarget(e.target)) return;
    e.preventDefault();
    e.stopPropagation();
    onPinFromMoveOrResize?.();
    const rect = localRef.current?.getBoundingClientRect();
    setInteraction({
      kind: "move",
      startX: e.clientX,
      startY: e.clientY,
      origX: bounds.x,
      origY: bounds.y,
      origW: bounds.width,
      origH:
        typeof bounds.height === "number"
          ? bounds.height
          : Math.round(rect?.height || 300),
    });
  };

  const startResize = (e: React.PointerEvent<HTMLDivElement>, dir: ResizeDirection) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    e.preventDefault();
    e.stopPropagation();
    onPinFromMoveOrResize?.();
    const rect = localRef.current?.getBoundingClientRect();
    setInteraction({
      kind: "resize",
      dir,
      startX: e.clientX,
      startY: e.clientY,
      origX: bounds.x,
      origY: bounds.y,
      origW: bounds.width,
      origH:
        typeof bounds.height === "number"
          ? bounds.height
          : Math.round(rect?.height || 300),
    });
  };

  const handleAutoResetSize = () => {
    const estH = typeof initialHeight === "number" ? initialHeight : 360;
    const pos = computeAnchoredPos(initialWidth, estH);
    setIsMinimized(false);
    setBounds({
      x: pos.x,
      y: pos.y,
      width: pos.width,
      height: initialHeight,
      customMoved: false,
      customResized: false,
    });
  };

  const contentScale =
    !isMinimized && bounds.width < Math.min(minWidth, initialWidth * 0.72)
      ? Math.max(0.68, Number((bounds.width / (initialWidth * 0.72)).toFixed(3)))
      : 1;

  return (
    <div
      ref={setRefs}
      role={role}
      aria-label={ariaLabel}
      data-droplet-menu={dataDropletMenu ? "true" : undefined}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      style={{
        left: `${bounds.x}px`,
        top: `${bounds.y}px`,
        width: `${bounds.width}px`,
        height: isMinimized
          ? "32px"
          : typeof bounds.height === "number"
          ? `${bounds.height}px`
          : "auto",
        maxHeight: isMinimized ? "32px" : "calc(100vh - 16px)",
        maxWidth: "calc(100vw - 16px)",
        zIndex,
      }}
      className={`fixed flex flex-col shadow-2xl ${className}`}
    >
      {/* Sleek Drag Handle Bar */}
      {showHeaderBar && (
        <div
          onPointerDown={startMove}
          onDoubleClick={(e) => {
            if (isInteractiveTarget(e.target)) return;
            handleAutoResetSize();
          }}
          title="ចាប់អូសដាក់កន្លែងណាក៏បាន · ចុចពីរដងដើម្បីកំណត់ដើម"
          className="h-7 px-2.5 flex items-center justify-between gap-2 select-none touch-none cursor-grab active:cursor-grabbing border-b border-white/10 shrink-0 relative z-[3]"
        >
          <div className="flex items-center gap-1.5 min-w-0">
            <GripHorizontal className="w-3.5 h-3.5 text-slate-300/80 shrink-0" />
            {title && (
              <span className="text-[10.5px] font-semibold text-slate-100 truncate">
                {title}
              </span>
            )}
          </div>
          <div className="flex items-center gap-0.5 shrink-0" data-no-drag="true">
            {(bounds.customMoved || bounds.customResized) && (
              <button
                type="button"
                onClick={handleAutoResetSize}
                title="កំណត់ទីតាំង និងទំហំស្វ័យប្រវត្តិ"
                className="w-5 h-5 rounded hover:bg-white/15 text-amber-300 flex items-center justify-center"
              >
                <RotateCcw className="w-2.5 h-2.5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setIsMinimized((m) => !m)}
              title={isMinimized ? "ពង្រីក" : "បង្រួម"}
              className="w-5 h-5 rounded hover:bg-white/15 text-slate-300 hover:text-white flex items-center justify-center"
            >
              {isMinimized ? (
                <Minimize2 className="w-2.5 h-2.5" />
              ) : (
                <Minus className="w-2.5 h-2.5" />
              )}
            </button>
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                title="បិទ"
                className="w-5 h-5 rounded hover:bg-rose-500/25 text-slate-300 hover:text-rose-200 flex items-center justify-center"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Body */}
      {!isMinimized && (
        <div
          className={`flex-1 min-h-0 overflow-y-auto overflow-x-hidden relative z-[2] ${bodyClassName}`}
        >
          {contentScale < 1 ? (
            <div
              style={{
                width: `${(100 / contentScale).toFixed(2)}%`,
                transform: `scale(${contentScale})`,
                transformOrigin: "top left",
              }}
            >
              {children}
            </div>
          ) : (
            children
          )}
        </div>
      )}

      {/* 8-Way Resize Handles */}
      {!isMinimized &&
        ALL_DIRS.map((dir) => (
          <div
            key={dir}
            data-no-drag="true"
            onPointerDown={(e) => startResize(e, dir)}
            title="ចាប់អូសដើម្បីបង្រួមតូច ឬពង្រីកធំ"
            className={`absolute z-30 touch-none ${RESIZE_CURSORS[dir]} ${RESIZE_HANDLE_CLASSES[dir]} group/rsz`}
          >
            {dir === "se" && (
              <svg
                viewBox="0 0 12 12"
                className="w-2.5 h-2.5 text-slate-300/75 group-hover/rsz:text-amber-300 absolute bottom-1 right-1 transition-colors pointer-events-none"
                aria-hidden="true"
              >
                <path
                  d="M11 3L3 11M11 7L7 11"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                />
              </svg>
            )}
          </div>
        ))}

      {/* Live HUD */}
      {interaction && (
        <div className="pointer-events-none absolute -top-6 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-full bg-slate-950/95 border border-amber-400/60 text-[10px] font-mono-tabular text-amber-300 whitespace-nowrap shadow z-50">
          {interaction.kind === "move"
            ? `X ${bounds.x} · Y ${bounds.y}`
            : `${bounds.width}×${
                typeof bounds.height === "number"
                  ? bounds.height
                  : Math.round(localRef.current?.getBoundingClientRect().height || 0)
              }px`}
        </div>
      )}
    </div>
  );
};
