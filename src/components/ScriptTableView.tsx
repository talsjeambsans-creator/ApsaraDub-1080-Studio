import React, { useEffect, useRef, useState } from "react";
import {
  Download,
  Languages,
  Loader2,
  Play,
  Plus,
  Search,
  SlidersHorizontal,
  TableProperties,
  Upload,
  Volume2,
} from "lucide-react";
import { APSARA_VOICES, EMOTION_MODES } from "../data/apsaraCatalog";
import type { CharacterProfile, DramaCue } from "../types/drama";
import { exportCuesToSrt, formatTimecode } from "../utils/audioMedia";
import { saveDownloadFile } from "../utils/downloadFolderManager";
import { DraggableFloatingWindow, FreeWorkspacePanel } from "./FreePanelWindow";
import {
  clampPanelBounds,
  computeCanvasHeight,
  computeDefaultScriptLayout,
  type PanelBounds,
  type ScriptPanelId,
} from "../utils/panelLayout";

interface ScriptTableViewProps {
  cues: DramaCue[];
  characters: CharacterProfile[];
  isBatchTranslating: boolean;
  isBatchSynthesizing: boolean;
  onUpdateCue: (id: string, patch: Partial<DramaCue>) => void;
  onSelectCueInStudio: (id: string, startSec: number) => void;
  onBatchTranslate: () => void;
  onBatchSynthesize: () => void;
  onImportSrtText: (text: string) => void;
  onAddCue: () => void;
  autoScaleEnabled?: boolean;
  resetSignal?: number;
}

export const ScriptTableView: React.FC<ScriptTableViewProps> = ({
  cues,
  characters,
  isBatchTranslating,
  isBatchSynthesizing,
  onUpdateCue,
  onSelectCueInStudio,
  onBatchTranslate,
  onBatchSynthesize,
  onImportSrtText,
  onAddCue,
  autoScaleEnabled = true,
  resetSignal = 0,
}) => {
  const [search, setSearch] = useState("");
  const [pasteSrtOpen, setPasteSrtOpen] = useState(false);
  const [srtDraft, setSrtDraft] = useState("");

  const canvasRef = useRef<HTMLDivElement | null>(null);
  const prevCanvasWidthRef = useRef<number>(1280);
  const [canvasDims, setCanvasDims] = useState<{ width: number; height: number }>({
    width: 1280,
    height: 760,
  });
  const [panelOrder, setPanelOrder] = useState<ScriptPanelId[]>(["toolbar", "table"]);
  const [panels, setPanels] = useState<Record<ScriptPanelId, PanelBounds>>(() =>
    computeDefaultScriptLayout({ canvasWidth: 1280, canvasHeight: 760 })
  );

  useEffect(() => {
    const el = canvasRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (!rect || rect.width < 120) return;
      const w = Math.round(rect.width);
      const h = Math.max(520, Math.round(window.innerHeight - 132));
      setCanvasDims({ width: w, height: h });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const prevW = prevCanvasWidthRef.current;
    prevCanvasWidthRef.current = canvasDims.width;
    const defaults = computeDefaultScriptLayout({
      canvasWidth: canvasDims.width,
      canvasHeight: canvasDims.height,
    });
    setPanels((prev) => ({
      toolbar:
        prev.toolbar.customMoved || prev.toolbar.customResized
          ? clampPanelBounds(prev.toolbar, canvasDims.width, autoScaleEnabled, prevW)
          : { ...defaults.toolbar, isMinimized: prev.toolbar.isMinimized },
      table:
        prev.table.customMoved || prev.table.customResized
          ? clampPanelBounds(prev.table, canvasDims.width, autoScaleEnabled, prevW)
          : { ...defaults.table, isMinimized: prev.table.isMinimized },
    }));
  }, [canvasDims.width, canvasDims.height, autoScaleEnabled]);

  useEffect(() => {
    if (!resetSignal) return;
    setPanels(
      computeDefaultScriptLayout({
        canvasWidth: canvasDims.width,
        canvasHeight: canvasDims.height,
      })
    );
  }, [resetSignal, canvasDims.width, canvasDims.height]);

  const bringToFront = (id: ScriptPanelId) => {
    setPanelOrder((prev) => (prev[prev.length - 1] === id ? prev : [...prev.filter((k) => k !== id), id]));
  };

  const resetSinglePanel = (id: ScriptPanelId) => {
    const defaults = computeDefaultScriptLayout({
      canvasWidth: canvasDims.width,
      canvasHeight: canvasDims.height,
    });
    setPanels((prev) => ({ ...prev, [id]: defaults[id] }));
  };

  const filtered = cues.filter((c) => {
    if (!search.trim()) return true;
    const q = search.trim().toLowerCase();
    return (
      c.chineseText.toLowerCase().includes(q) ||
      c.khmerText.toLowerCase().includes(q) ||
      c.speakerName.toLowerCase().includes(q)
    );
  });

  const handleDownloadSrt = (mode: "khmer" | "bilingual") => {
    const content = exportCuesToSrt(cues, mode);
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    void saveDownloadFile(
      blob,
      mode === "bilingual" ? "drama-bilingual.srt" : "drama-khmer.srt"
    );
  };

  const dynamicCanvasHeight = computeCanvasHeight(
    [panels.toolbar, panels.table],
    canvasDims.height
  );

  return (
    <div className="max-w-[1640px] w-full mx-auto px-4 md:px-6 py-4">
      <div
        ref={canvasRef}
        style={{ minHeight: `${dynamicCanvasHeight}px` }}
        className="relative w-full"
      >
        {/* Toolbar Panel */}
        <FreeWorkspacePanel
          id="script-toolbar"
          title="ឧបករណ៍បកប្រែ & បង្កើតសំឡេង"
          subtitle={`${cues.length} ឃ្លា`}
          icon={<SlidersHorizontal className="w-3.5 h-3.5 text-sky-400" />}
          accent="sky"
          x={panels.toolbar.x}
          y={panels.toolbar.y}
          width={panels.toolbar.width}
          height={panels.toolbar.height}
          minWidth={panels.toolbar.minWidth}
          minHeight={panels.toolbar.minHeight}
          canvasWidth={canvasDims.width}
          canvasHeight={dynamicCanvasHeight}
          zIndex={10 + panelOrder.indexOf("toolbar")}
          isMinimized={Boolean(panels.toolbar.isMinimized)}
          isCustom={Boolean(panels.toolbar.customMoved || panels.toolbar.customResized)}
          autoScaleEnabled={autoScaleEnabled}
          designMinWidth={560}
          onFocus={() => bringToFront("toolbar")}
          onChangeBounds={(next) =>
            setPanels((prev) => ({
              ...prev,
              toolbar: {
                ...prev.toolbar,
                x: next.x,
                y: next.y,
                width: next.width,
                height: next.height ?? prev.toolbar.height,
                customMoved: prev.toolbar.customMoved || next.moved,
                customResized: prev.toolbar.customResized || next.resized,
              },
            }))
          }
          onAutoFit={() => resetSinglePanel("toolbar")}
          onToggleMinimize={() =>
            setPanels((prev) => ({
              ...prev,
              toolbar: { ...prev.toolbar, isMinimized: !prev.toolbar.isMinimized },
            }))
          }
          onReset={() => resetSinglePanel("toolbar")}
          bodyClassName="p-3.5 flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative w-64">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="ស្វែងរកអត្ថបទចិន ឬខ្មែរ..."
                className="w-full pl-9 pr-3 py-1.5 rounded bg-[#0B0E14] border border-white/10 text-xs text-white focus:outline-none focus:border-amber-500/60"
              />
            </div>

            <button
              type="button"
              onClick={onAddCue}
              className="px-3 py-1.5 rounded border border-white/10 bg-white/5 hover:bg-white/10 text-xs font-medium text-slate-200 flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5 text-amber-400" />
              <span>បន្ថែមជួរថ្មី</span>
            </button>

            <button
              type="button"
              onClick={() => setPasteSrtOpen((o) => !o)}
              className="px-3 py-1.5 rounded border border-white/10 bg-white/5 hover:bg-white/10 text-xs font-medium text-slate-200 flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>បញ្ចូលអត្ថបទ SRT</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onBatchTranslate}
              disabled={isBatchTranslating || cues.length === 0}
              className="px-3.5 py-1.5 rounded bg-white/10 hover:bg-white/15 disabled:opacity-50 text-xs font-medium text-white flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              {isBatchTranslating ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Languages className="w-3.5 h-3.5 text-amber-400" />
              )}
              <span>បកប្រែចិន→ខ្មែរទាំងអស់</span>
            </button>

            <button
              type="button"
              onClick={onBatchSynthesize}
              disabled={isBatchSynthesizing || cues.length === 0}
              className="px-3.5 py-1.5 rounded bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              {isBatchSynthesizing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Volume2 className="w-3.5 h-3.5" />
              )}
              <span>បង្កើតសំឡេងខ្មែរទាំងអស់</span>
            </button>

            <button
              type="button"
              onClick={() => handleDownloadSrt("khmer")}
              className="px-3 py-1.5 rounded border border-white/10 bg-white/5 hover:bg-white/10 text-xs text-slate-200 flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>SRT ខ្មែរ</span>
            </button>
          </div>
        </FreeWorkspacePanel>

        {/* High-Density Script Table Panel */}
        <FreeWorkspacePanel
          id="script-table"
          title="តារាងបកប្រែអត្ថបទ ចិន → ខ្មែរ"
          subtitle={`${filtered.length}/${cues.length} ឃ្លា`}
          icon={<TableProperties className="w-3.5 h-3.5 text-amber-400" />}
          accent="amber"
          x={panels.table.x}
          y={panels.table.y}
          width={panels.table.width}
          height={panels.table.height}
          minWidth={panels.table.minWidth}
          minHeight={panels.table.minHeight}
          canvasWidth={canvasDims.width}
          canvasHeight={dynamicCanvasHeight}
          zIndex={10 + panelOrder.indexOf("table")}
          isMinimized={Boolean(panels.table.isMinimized)}
          isCustom={Boolean(panels.table.customMoved || panels.table.customResized)}
          autoScaleEnabled={autoScaleEnabled}
          designMinWidth={640}
          onFocus={() => bringToFront("table")}
          onChangeBounds={(next) =>
            setPanels((prev) => ({
              ...prev,
              table: {
                ...prev.table,
                x: next.x,
                y: next.y,
                width: next.width,
                height: next.height ?? prev.table.height,
                customMoved: prev.table.customMoved || next.moved,
                customResized: prev.table.customResized || next.resized,
              },
            }))
          }
          onAutoFit={() => resetSinglePanel("table")}
          onToggleMinimize={() =>
            setPanels((prev) => ({
              ...prev,
              table: { ...prev.table, isMinimized: !prev.table.isMinimized },
            }))
          }
          onReset={() => resetSinglePanel("table")}
          bodyClassName="overflow-auto"
        >
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-white/10 bg-[#0F141E] text-[11px] font-medium text-slate-400 sticky top-0 z-10">
                  <th className="py-2.5 px-3 w-10">#</th>
                  <th className="py-2.5 px-3 w-36">ពេលវេលា</th>
                  <th className="py-2.5 px-3 w-40">តួអង្គ &amp; សំឡេង</th>
                  <th className="py-2.5 px-3 min-w-[220px]">ភាសាចិនដើម</th>
                  <th className="py-2.5 px-3 min-w-[260px]">បកប្រែភាសាខ្មែរ</th>
                  <th className="py-2.5 px-3 w-36">អារម្មណ៍</th>
                  <th className="py-2.5 px-3 w-28 text-right">ស្ថានភាព</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5 text-xs">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-400">
                      មិនមានឃ្លាអត្ថបទត្រូវនឹងការស្វែងរកទេ។
                    </td>
                  </tr>
                ) : (
                  filtered.map((cue, idx) => {
                    const voice =
                      APSARA_VOICES.find((v) => v.id === cue.voiceId) ||
                      APSARA_VOICES[0];
                    return (
                      <tr
                        key={cue.id}
                        className="hover:bg-white/[0.03] transition-colors align-top"
                      >
                        <td className="py-2.5 px-3 font-mono-tabular text-slate-500">
                          {idx + 1}
                        </td>
                        <td className="py-2.5 px-3">
                          <button
                            type="button"
                            onClick={() => onSelectCueInStudio(cue.id, cue.startSec)}
                            className="font-mono-tabular text-amber-300 hover:underline flex items-center gap-1"
                          >
                            <Play className="w-3 h-3 shrink-0" />
                            <span>
                              {formatTimecode(cue.startSec)}–{formatTimecode(cue.endSec)}
                            </span>
                          </button>
                          <div className="font-mono-tabular text-[11px] text-slate-500 mt-0.5">
                            {(cue.endSec - cue.startSec).toFixed(2)}s
                          </div>
                        </td>
                        <td className="py-2.5 px-3 space-y-1">
                          <select
                            value={cue.speakerId}
                            onChange={(e) => {
                              const char = characters.find((c) => c.id === e.target.value);
                              if (char) {
                                onUpdateCue(cue.id, {
                                  speakerId: char.id,
                                  speakerName: char.name,
                                  voiceId: char.defaultVoiceId,
                                });
                              }
                            }}
                            className="w-full px-2 py-1 rounded bg-[#0B0E14] border border-white/10 text-xs text-slate-200"
                          >
                            {characters.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.name}
                              </option>
                            ))}
                          </select>
                          <div className="text-[11px] text-slate-400">
                            សំឡេង៖ {voice.name}
                          </div>
                        </td>
                        <td className="py-2.5 px-3">
                          <textarea
                            rows={2}
                            value={cue.chineseText}
                            onChange={(e) =>
                              onUpdateCue(cue.id, { chineseText: e.target.value })
                            }
                            className="w-full px-2 py-1 rounded bg-[#0B0E14] border border-white/10 text-xs text-slate-300 resize-none focus:outline-none focus:border-amber-500/60"
                          />
                        </td>
                        <td className="py-2.5 px-3">
                          <textarea
                            rows={2}
                            value={cue.khmerText}
                            onChange={(e) =>
                              onUpdateCue(cue.id, { khmerText: e.target.value })
                            }
                            className="w-full px-2 py-1 rounded bg-[#0B0E14] border border-white/10 text-xs text-white resize-none focus:outline-none focus:border-amber-500/60"
                          />
                        </td>
                        <td className="py-2.5 px-3">
                          <select
                            value={cue.emotion}
                            onChange={(e) =>
                              onUpdateCue(cue.id, {
                                emotion: e.target.value as DramaCue["emotion"],
                              })
                            }
                            className="w-full px-2 py-1 rounded bg-[#0B0E14] border border-white/10 text-xs text-slate-200"
                          >
                            {Object.values(EMOTION_MODES).map((em) => (
                              <option key={em.key} value={em.key}>
                                {em.khmerLabel}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono-tabular">
                          {cue.isSynthesizing ? (
                            <span className="text-amber-300">កំពុងបង្កើត...</span>
                          ) : cue.dubAudioBase64 ? (
                            <span className="text-emerald-400">
                              រួចរាល់ ({cue.dubDurationSec?.toFixed(1)}s)
                            </span>
                          ) : (
                            <span className="text-slate-500">មិនទាន់មាន</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </FreeWorkspacePanel>
      </div>

      {/* Draggable & Resizable SRT Paste Window */}
      <DraggableFloatingWindow
        isOpen={pasteSrtOpen}
        initialX={typeof window !== "undefined" ? Math.round(window.innerWidth / 2) : 640}
        initialY={typeof window !== "undefined" ? Math.round(window.innerHeight / 2) : 340}
        initialWidth={540}
        initialHeight="auto"
        minWidth={320}
        minHeight={240}
        anchorMode="center"
        zIndex={140}
        title="បញ្ចូលអត្ថបទ SRT / VTT"
        accent="amber"
        className="rounded-xl border border-amber-500/40 bg-[#121722] shadow-2xl overflow-hidden"
        bodyClassName="p-4 space-y-3"
        onClose={() => setPasteSrtOpen(false)}
      >
        <p className="text-xs text-slate-300">
          បិទភ្ជាប់ខ្លឹមសារ SRT / VTT ភាសាចិនខាងក្រោម រួចចុច «នាំចូល» ដើម្បីបម្លែងជាជួរអត្ថបទ និងបកប្រែជាខ្មែរ៖
        </p>
        <textarea
          rows={6}
          value={srtDraft}
          onChange={(e) => setSrtDraft(e.target.value)}
          placeholder={"1\n00:00:01,000 --> 00:00:04,500\n你终于回来了。"}
          className="w-full px-3 py-2 rounded bg-[#0B0E14] border border-white/10 font-mono-tabular text-xs text-slate-200 focus:outline-none focus:border-amber-500/60"
        />
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => setPasteSrtOpen(false)}
            className="px-3 py-1.5 rounded border border-white/10 text-xs text-slate-300 hover:bg-white/5"
          >
            បោះបង់
          </button>
          <button
            type="button"
            onClick={() => {
              if (srtDraft.trim()) {
                onImportSrtText(srtDraft);
                setSrtDraft("");
                setPasteSrtOpen(false);
              }
            }}
            className="px-4 py-1.5 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold"
          >
            នាំចូល SRT
          </button>
        </div>
      </DraggableFloatingWindow>
    </div>
  );
};
