export interface PanelBounds {
  x: number;
  y: number;
  width: number;
  height: number;
  minWidth: number;
  minHeight: number;
  isMinimized?: boolean;
  customMoved?: boolean;
  customResized?: boolean;
}

export type StudioPanelId = "stage" | "batch" | "timeline";
export type VoicesPanelId = "roster" | "catalog";
export type ScriptPanelId = "toolbar" | "table";
export type TheaterPanelId = "theater";

export function clampPanelBounds(
  bounds: PanelBounds,
  canvasWidth: number,
  autoScaleEnabled: boolean,
  prevCanvasWidth?: number
): PanelBounds {
  const safeCanvasW = Math.max(320, Math.round(canvasWidth));
  const effMinW = Math.min(bounds.minWidth, Math.max(220, safeCanvasW - 12));
  let nextX = bounds.x;
  let nextW = bounds.width;

  if (
    autoScaleEnabled &&
    prevCanvasWidth &&
    prevCanvasWidth > 0 &&
    Math.abs(prevCanvasWidth - safeCanvasW) >= 4
  ) {
    const ratio = safeCanvasW / prevCanvasWidth;
    nextX = Math.round(bounds.x * ratio);
    nextW = Math.round(bounds.width * ratio);
  }

  nextW = Math.max(effMinW, Math.min(safeCanvasW, nextW));
  nextX = Math.max(0, Math.min(Math.max(0, safeCanvasW - Math.min(nextW, 180)), nextX));

  return {
    ...bounds,
    x: nextX,
    y: Math.max(0, Math.round(bounds.y)),
    width: Math.round(nextW),
    height: Math.max(bounds.minHeight, Math.round(bounds.height)),
  };
}

export function computeDefaultStudioLayout(params: {
  canvasWidth: number;
  canvasHeight: number;
  aspectRatio: number;
  isBatchOpen: boolean;
  isTimelineOpen: boolean;
  topOffset?: number;
}): Record<StudioPanelId, PanelBounds> {
  const gap = 14;
  const safeW = Math.max(320, Math.round(params.canvasWidth));
  const safeH = Math.max(520, Math.round(params.canvasHeight));
  const topOffset = Math.max(0, Math.round(params.topOffset ?? 0));
  const ratio = Math.max(0.42, Math.min(2.35, params.aspectRatio || 16 / 9));
  const isStacked = safeW < 880;

  const timelineHeight = params.isTimelineOpen ? 460 : 122;

  if (isStacked) {
    const stageVideoH = Math.round(
      Math.max(220, Math.min(430, (safeW - 16) / ratio))
    );
    const stageH = stageVideoH + 178;
    const batchH = params.isBatchOpen ? 360 : 0;
    const timelineY =
      topOffset + stageH + gap + (params.isBatchOpen ? batchH + gap : 0);

    return {
      stage: {
        x: 0,
        y: topOffset,
        width: safeW,
        height: stageH,
        minWidth: 280,
        minHeight: 280,
      },
      batch: {
        x: 0,
        y: topOffset + stageH + gap,
        width: safeW,
        height: 360,
        minWidth: 260,
        minHeight: 220,
      },
      timeline: {
        x: 0,
        y: timelineY,
        width: safeW,
        height: timelineHeight,
        minWidth: 280,
        minHeight: 112,
      },
    };
  }

  const stageRatioShare =
    ratio < 0.85 ? 0.52 : ratio <= 1.08 ? 0.58 : 0.66;
  const stageW = params.isBatchOpen
    ? Math.max(380, Math.round((safeW - gap) * stageRatioShare))
    : safeW;
  const batchW = params.isBatchOpen
    ? Math.max(290, safeW - gap - stageW)
    : Math.min(420, Math.round(safeW * 0.34));

  const maxStageH = Math.max(
    360,
    Math.min(640, Math.round(safeH * (params.isTimelineOpen ? 0.56 : 0.72)))
  );
  const idealVideoH = Math.round((stageW - 16) / ratio);
  const stageH = Math.max(340, Math.min(maxStageH, idealVideoH + 172));

  return {
    stage: {
      x: 0,
      y: topOffset,
      width: stageW,
      height: stageH,
      minWidth: 320,
      minHeight: 280,
    },
    batch: {
      x: params.isBatchOpen ? stageW + gap : Math.max(0, safeW - batchW),
      y: topOffset,
      width: batchW,
      height: stageH,
      minWidth: 280,
      minHeight: 240,
    },
    timeline: {
      x: 0,
      y: topOffset + stageH + gap,
      width: safeW,
      height: timelineHeight,
      minWidth: 320,
      minHeight: 112,
    },
  };
}

export function computeDefaultTheaterLayout(params: {
  canvasWidth: number;
  canvasHeight: number;
  aspectRatio: number;
}): Record<TheaterPanelId, PanelBounds> {
  const safeW = Math.max(320, Math.round(params.canvasWidth));
  const safeH = Math.max(460, Math.round(params.canvasHeight));
  const ratio = Math.max(0.42, Math.min(2.35, params.aspectRatio || 16 / 9));
  const idealH = Math.round((safeW - 16) / ratio) + 172;
  const targetH = Math.max(360, Math.min(safeH - 12, idealH));

  return {
    theater: {
      x: 0,
      y: 0,
      width: safeW,
      height: targetH,
      minWidth: 320,
      minHeight: 280,
    },
  };
}

export function computeDefaultVoicesLayout(params: {
  canvasWidth: number;
  canvasHeight: number;
}): Record<VoicesPanelId, PanelBounds> {
  const safeW = Math.max(320, Math.round(params.canvasWidth));
  const safeH = Math.max(540, Math.round(params.canvasHeight));
  const gap = 14;
  const rosterH = safeW < 820 ? 340 : 275;
  const catalogH = Math.max(380, safeH - rosterH - gap - 8);

  return {
    roster: {
      x: 0,
      y: 0,
      width: safeW,
      height: rosterH,
      minWidth: 300,
      minHeight: 180,
    },
    catalog: {
      x: 0,
      y: rosterH + gap,
      width: safeW,
      height: catalogH,
      minWidth: 300,
      minHeight: 240,
    },
  };
}

export function computeDefaultScriptLayout(params: {
  canvasWidth: number;
  canvasHeight: number;
}): Record<ScriptPanelId, PanelBounds> {
  const safeW = Math.max(320, Math.round(params.canvasWidth));
  const safeH = Math.max(520, Math.round(params.canvasHeight));
  const gap = 14;
  const toolbarH = safeW < 940 ? 152 : 108;
  const tableH = Math.max(360, safeH - toolbarH - gap - 8);

  return {
    toolbar: {
      x: 0,
      y: 0,
      width: safeW,
      height: toolbarH,
      minWidth: 300,
      minHeight: 88,
    },
    table: {
      x: 0,
      y: toolbarH + gap,
      width: safeW,
      height: tableH,
      minWidth: 320,
      minHeight: 220,
    },
  };
}

export function computeCanvasHeight(
  panels: PanelBounds[],
  minCanvasHeight: number
): number {
  let maxBottom = minCanvasHeight;
  for (const p of panels) {
    const h = p.isMinimized ? 34 : p.height;
    maxBottom = Math.max(maxBottom, p.y + h + 24);
  }
  return Math.round(maxBottom);
}
