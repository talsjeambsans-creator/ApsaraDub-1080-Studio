import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AudioLines,
  BookOpen,
  Check,
  ChevronDown,
  Clapperboard,
  Download,
  FileText,
  FileVideo,
  Film,
  FolderCheck,
  FolderOpen,
  FolderUp,
  Gauge,
  Languages,
  Layers,
  LayoutGrid,
  ListVideo,
  Loader2,
  Mic,
  MonitorPlay,
  Music,
  Palette,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Subtitles,
  TableProperties,
  Volume2,
  Wand2,
  X,
  Zap,
} from "lucide-react";
import {
  BatchQueuePanel,
  type BatchVideoItem,
} from "./components/BatchQueuePanel";
import { CueInspector } from "./components/CueInspector";
import { DragStretchTimeline } from "./components/DragStretchTimeline";
import { Export1080Modal } from "./components/Export1080Modal";
import {
  DraggableFloatingWindow,
  FreeWorkspacePanel,
} from "./components/FreePanelWindow";
import { ScriptTableView } from "./components/ScriptTableView";
import { SaveFolderPickerWindow } from "./components/SaveFolderPickerWindow";
import { Stage1080Player } from "./components/Stage1080Player";
import { VoiceCastingPanel } from "./components/VoiceCastingPanel";
import {
  getAnchorFromElement,
  ZoomHoverTooltip,
  type ZoomTooltipContent,
} from "./components/ZoomHoverTooltip";
import { GlobalButtonDropletOverlay } from "./components/GlobalButtonDropletOverlay";
import { APSARA_VOICES, VOICE_PRESETS } from "./data/apsaraCatalog";
import {
  INITIAL_CHARACTERS,
  INITIAL_DRAMA_CUES,
  SAMPLE_DRAMA_DURATION_SEC,
  SAMPLE_SCENE_SLIDES,
} from "./data/sampleDrama";
import {
  APSARA_LOGO_IMAGE_URL,
  DEFAULT_AD_BANNER_CONFIG,
  DEFAULT_LOGO_CONFIG,
  DEFAULT_SUBTITLE_BG,
  DEFAULT_SUBTITLE_TRANSFORM,
  DEFAULT_TEXT_MASK_CONFIG,
  RESOLUTION_PRESETS,
  resolveRenderDimensions,
  type AdBannerConfig,
  type CharacterProfile,
  type DramaCue,
  type DramaGenre,
  type DubEngine,
  type GenerationEngineMode,
  type LogoOverlayConfig,
  type PlatformFormat,
  type ResolutionTier,
  type SpeakerAgeGroup,
  type SubtitleBgStyle,
  type SubtitleTransform,
  type TextMaskConfig,
  type TranscribeSpeedMode,
  type VideoFitMode,
  type WorkspaceTab,
} from "./types/drama";
import {
  analyzeMediaAudio,
  buildSyntheticDramaWaveform,
  exportCuesToSrt,
  parseSrtOrVtt,
  type DecodedMediaAnalysis,
} from "./utils/audioMedia";
import {
  resolveAllCueOverlaps,
  smartClampCueDrag,
  stretchCueWithoutOverlap,
} from "./utils/cueTiming";
import {
  isAbortError,
  renderVideoToMp4,
} from "./utils/turboMp4Renderer";
import {
  getActiveFolderLabel,
  saveDownloadFile,
  useDownloadFolderState,
} from "./utils/downloadFolderManager";
import { fetchBinarySafe, fetchJsonSafe, postSseStream } from "./utils/safeFetchJson";
import {
  clampPanelBounds,
  computeCanvasHeight,
  computeDefaultStudioLayout,
  computeDefaultTheaterLayout,
  type PanelBounds,
  type StudioPanelId,
  type TheaterPanelId,
} from "./utils/panelLayout";

type PanelThemeId = "midnight" | "crystal" | "royal" | "cyber" | "emerald";
type ButtonStyleId = "orb3d" | "neon" | "gold" | "minimal" | "square3d";

const PANEL_THEME_OPTIONS: Array<{
  id: PanelThemeId;
  label: string;
  bgPreview: string;
  accentPreview: string;
}> = [
  { id: "midnight", label: "១. រាត្រីស្ទូឌីយោ", bgPreview: "#121722", accentPreview: "#f59e0b" },
  { id: "crystal", label: "២. កញ្ចក់ថ្លា 3D", bgPreview: "#14294a", accentPreview: "#38bdf8" },
  { id: "royal", label: "៣. មាសអង្គរ", bgPreview: "#1d160e", accentPreview: "#fbbf24" },
  { id: "cyber", label: "៤. នេអុងទំនើប", bgPreview: "#161138", accentPreview: "#a855f7" },
  { id: "emerald", label: "៥. ត្បូងមរកត", bgPreview: "#0d261f", accentPreview: "#10b981" },
];

const BUTTON_STYLE_OPTIONS: Array<{
  id: ButtonStyleId;
  label: string;
  previewClass: string;
}> = [
  { id: "orb3d", label: "១. មូល 3D កញ្ចក់ថ្លា", previewClass: "rounded-full border border-white/50 bg-gradient-to-b from-white/35 to-slate-900/70" },
  { id: "neon", label: "២. ភ្លើងនេអុងរត់", previewClass: "rounded-full border border-sky-400 bg-slate-950 shadow-[0_0_8px_rgba(56,189,248,0.8)]" },
  { id: "gold", label: "៣. មាសប្រណីត 3D", previewClass: "rounded-full border border-amber-300 bg-gradient-to-b from-amber-300/60 to-amber-950/90" },
  { id: "minimal", label: "៤. ស្អាតថ្លា Minimal", previewClass: "rounded-full border border-white/30 bg-white/10" },
  { id: "square3d", label: "៥. ជ្រុងមូល 3D កញ្ចក់", previewClass: "rounded-[5px] border border-white/50 bg-gradient-to-b from-white/35 to-slate-900/70" },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>("studio");
  const [cues, setCues] = useState<DramaCue[]>(INITIAL_DRAMA_CUES);
  const [characters, setCharacters] = useState<CharacterProfile[]>(INITIAL_CHARACTERS);
  const [selectedCueId, setSelectedCueId] = useState<string | null>(
    INITIAL_DRAMA_CUES[0].id
  );

  // Media & Timeline state
  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [mediaAnalysis, setMediaAnalysis] = useState<DecodedMediaAnalysis | null>(
    null
  );
  const [bgmAudioUrl, setBgmAudioUrl] = useState<string | null>(null);
  const [useBgmOnly, setUseBgmOnly] = useState<boolean>(false);
  const [vocalRemovalMode, setVocalRemovalMode] = useState<"clean" | "deep" | "karaoke">("clean");
  const [autoRemoveVocalsOnUpload, setAutoRemoveVocalsOnUpload] = useState<boolean>(true);
  const [isRemovingVocals, setIsRemovingVocals] = useState<boolean>(false);

  const [duration, setDuration] = useState<number>(SAMPLE_DRAMA_DURATION_SEC);
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [playbackSpeed, setPlaybackSpeed] = useState<number>(1);

  // Audio mix & subtitle display
  const [originalVolume, setOriginalVolume] = useState<number>(0.25);
  const [dubVolume, setDubVolume] = useState<number>(1.0);
  const [autoDucking, setAutoDucking] = useState<boolean>(true);
  const [showBilingual, setShowBilingual] = useState<boolean>(true);
  const [subtitleTransform, setSubtitleTransform] = useState<SubtitleTransform>(
    DEFAULT_SUBTITLE_TRANSFORM
  );
  const [subtitleBg, setSubtitleBg] = useState<SubtitleBgStyle>(DEFAULT_SUBTITLE_BG);
  const [subtitleStyle, setSubtitleStyle] = useState<"kinetic" | "classic">("kinetic");
  const [antiOverlapEnabled, setAntiOverlapEnabled] = useState<boolean>(true);

  // Pipeline & Engine Settings
  const [dramaGenre, setDramaGenre] = useState<DramaGenre>("palace");
  const [generationEngine, setGenerationEngine] = useState<GenerationEngineMode>(() => {
    if (typeof window === "undefined") return "apsaravox";
    const saved = window.localStorage.getItem("apsara_generation_engine");
    return saved === "gemini" || saved === "voxcpm2" || saved === "apsaravox"
      ? saved
      : "apsaravox";
  });
  const [dubEngine, setDubEngine] = useState<DubEngine>(() => {
    if (typeof window === "undefined") return "voxcpm2";
    const saved = window.localStorage.getItem("apsara_generation_engine");
    if (saved === "gemini") return "gemini";
    if (saved === "apsaravox") return "auto";
    return "voxcpm2";
  });
  const [transcribeSpeed, setTranscribeSpeed] = useState<TranscribeSpeedMode>("lightning");
  const [autoExtractOnUpload, setAutoExtractOnUpload] = useState<boolean>(true);
  const [isAutoPipelineRunning, setIsAutoPipelineRunning] = useState<boolean>(false);
  const [isBatchSynthesizing, setIsBatchSynthesizing] = useState<boolean>(false);
  const [translatingCueId, setTranslatingCueId] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<{
    type: "info" | "error" | "success";
    message: string;
  } | null>(null);
  const [isExportOpen, setIsExportOpen] = useState<boolean>(false);
  const [platformFormat, setPlatformFormat] = useState<PlatformFormat>("auto");
  const [resolutionTier, setResolutionTier] = useState<ResolutionTier>("fhd");
  const [videoFitMode, setVideoFitMode] = useState<VideoFitMode>("blur-fit");
  const [logoConfig, setLogoConfig] = useState<LogoOverlayConfig>(DEFAULT_LOGO_CONFIG);
  const [adBannerConfig, setAdBannerConfig] = useState<AdBannerConfig>(
    DEFAULT_AD_BANNER_CONFIG
  );
  const [textMaskConfig, setTextMaskConfig] = useState<TextMaskConfig>(
    DEFAULT_TEXT_MASK_CONFIG
  );
  const [sourceVideoSize, setSourceVideoSize] = useState<{
    width: number;
    height: number;
  } | null>(null);

  // Multi-Video Batch Queue State
  const [batchItems, setBatchItems] = useState<BatchVideoItem[]>([]);
  const [activeBatchId, setActiveBatchId] = useState<string | null>(null);
  const [isBatchPanelOpen, setIsBatchPanelOpen] = useState<boolean>(false);
  const [isBatchRunning, setIsBatchRunning] = useState<boolean>(false);
  const [batchAutoStart, setBatchAutoStart] = useState<boolean>(true);
  const [batchAutoRemoveVocals, setBatchAutoRemoveVocals] = useState<boolean>(true);
  const [batchAutoRenderFhd, setBatchAutoRenderFhd] = useState<boolean>(true);
  const [autoRenderFhdOnDub, setAutoRenderFhdOnDub] = useState<boolean>(true);
  const [autoCleanupAfterDownload, setAutoCleanupAfterDownload] = useState<boolean>(true);
  const [isAutoRenderingFhd, setIsAutoRenderingFhd] = useState<boolean>(false);
  const [autoRenderProgress, setAutoRenderProgress] = useState<number>(0);
  const [autoScalePanels, setAutoScalePanels] = useState<boolean>(() => {
    if (typeof window === "undefined") return true;
    return window.localStorage.getItem("apsara_auto_scale_panels") !== "false";
  });
  const [subTabResetSignal, setSubTabResetSignal] = useState<number>(0);
  const [isTimelineOpen, setIsTimelineOpen] = useState<boolean>(false);
  const [hoveredHeaderBtn, setHoveredHeaderBtn] = useState<{
    id: string;
    x: number;
    y: number;
  } | null>(null);
  const [mediaMenuAnchor, setMediaMenuAnchor] = useState<{
    x: number;
    y: number;
  } | null>(null);
  const [mediaMenuPinned, setMediaMenuPinned] = useState<boolean>(false);
  const mediaMenuBtnRef = useRef<HTMLDivElement | null>(null);
  const mediaMenuPopoverRef = useRef<HTMLDivElement | null>(null);
  const mediaMenuCloseTimerRef = useRef<number | null>(null);
  const [vocalMenuAnchor, setVocalMenuAnchor] = useState<{
    x: number;
    y: number;
  } | null>(null);
  const [vocalMenuPinned, setVocalMenuPinned] = useState<boolean>(false);
  const vocalMenuBtnRef = useRef<HTMLDivElement | null>(null);
  const vocalMenuPopoverRef = useRef<HTMLDivElement | null>(null);
  const vocalMenuCloseTimerRef = useRef<number | null>(null);
  const [dubMenuAnchor, setDubMenuAnchor] = useState<{
    x: number;
    y: number;
  } | null>(null);
  const [dubMenuPinned, setDubMenuPinned] = useState<boolean>(false);
  const dubMenuBtnRef = useRef<HTMLDivElement | null>(null);
  const dubMenuPopoverRef = useRef<HTMLDivElement | null>(null);
  const dubMenuCloseTimerRef = useRef<number | null>(null);
  const [exportMenuAnchor, setExportMenuAnchor] = useState<{
    x: number;
    y: number;
  } | null>(null);
  const [exportMenuPinned, setExportMenuPinned] = useState<boolean>(false);
  const exportMenuBtnRef = useRef<HTMLDivElement | null>(null);
  const exportMenuPopoverRef = useRef<HTMLDivElement | null>(null);
  const exportMenuCloseTimerRef = useRef<number | null>(null);
  const [styleMenuAnchor, setStyleMenuAnchor] = useState<{
    x: number;
    y: number;
  } | null>(null);
  const [styleMenuPinned, setStyleMenuPinned] = useState<boolean>(false);
  const styleMenuBtnRef = useRef<HTMLDivElement | null>(null);
  const styleMenuPopoverRef = useRef<HTMLDivElement | null>(null);
  const styleMenuCloseTimerRef = useRef<number | null>(null);
  const [layoutMenuAnchor, setLayoutMenuAnchor] = useState<{
    x: number;
    y: number;
  } | null>(null);
  const [layoutMenuPinned, setLayoutMenuPinned] = useState<boolean>(false);
  const layoutMenuBtnRef = useRef<HTMLDivElement | null>(null);
  const layoutMenuPopoverRef = useRef<HTMLDivElement | null>(null);
  const layoutMenuCloseTimerRef = useRef<number | null>(null);
  const [cueMenuAnchor, setCueMenuAnchor] = useState<{
    x: number;
    y: number;
  } | null>(null);
  const cueMenuBtnRef = useRef<HTMLDivElement | null>(null);
  const cueMenuPopoverRef = useRef<HTMLDivElement | null>(null);
  const folderState = useDownloadFolderState();
  const [folderWindowAnchor, setFolderWindowAnchor] = useState<{
    x: number;
    y: number;
  } | null>(null);
  const folderMenuBtnRef = useRef<HTMLDivElement | null>(null);
  const [isEngineMenuOpen, setIsEngineMenuOpen] = useState<boolean>(false);
  const [isDubEngineMenuOpen, setIsDubEngineMenuOpen] = useState<boolean>(false);
  const engineMenuContainerRef = useRef<HTMLDivElement | null>(null);
  const floatingWindowInteractingRef = useRef<boolean>(false);
  const [panelTheme, setPanelTheme] = useState<PanelThemeId>(() => {
    if (typeof window === "undefined") return "midnight";
    const saved = window.localStorage.getItem("apsara_panel_theme");
    return saved === "crystal" ||
      saved === "royal" ||
      saved === "cyber" ||
      saved === "emerald"
      ? saved
      : "midnight";
  });
  const [buttonStyle, setButtonStyle] = useState<ButtonStyleId>(() => {
    if (typeof window === "undefined") return "orb3d";
    const saved = window.localStorage.getItem("apsara_button_style");
    return saved === "neon" ||
      saved === "gold" ||
      saved === "minimal" ||
      saved === "square3d"
      ? saved
      : "orb3d";
  });

  const renderDims = useMemo(
    () =>
      resolveRenderDimensions(
        platformFormat,
        resolutionTier,
        sourceVideoSize?.width,
        sourceVideoSize?.height
      ),
    [platformFormat, resolutionTier, sourceVideoSize]
  );

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const bgmAudioRef = useRef<HTMLAudioElement | null>(null);
  const videoInputRef = useRef<HTMLInputElement | null>(null);
  const batchVideoInputRef = useRef<HTMLInputElement | null>(null);
  const bgmInputRef = useRef<HTMLInputElement | null>(null);
  const srtInputRef = useRef<HTMLInputElement | null>(null);
  const dubAudioPlayerRef = useRef<HTMLAudioElement | null>(null);
  const lastTriggeredCueIdRef = useRef<string | null>(null);

  const batchItemsRef = useRef<BatchVideoItem[]>([]);
  const activeBatchIdRef = useRef<string | null>(null);
  const batchRunningRef = useRef<boolean>(false);
  const batchRenderRunningRef = useRef<boolean>(false);
  const batchStopRequestedRef = useRef<boolean>(false);
  const batchAbortRef = useRef<AbortController | null>(null);
  const batchItemAbortMapRef = useRef<Map<string, AbortController>>(new Map());
  const batchRenderAbortMapRef = useRef<Map<string, AbortController>>(new Map());
  const batchRenderQueueRef = useRef<
    Array<{
      itemId: string;
      arrangedCues: DramaCue[];
      durationSec: number;
      succeededCount: number;
      waveformPeaks: number[];
      peaksPerSec: number;
    }>
  >([]);
  const cancelledBatchIdsRef = useRef<Set<string>>(new Set());
  const autoRenderAbortRef = useRef<AbortController | null>(null);
  const stagePipelineAbortRef = useRef<AbortController | null>(null);
  const autoRenderFhdOnDubRef = useRef<boolean>(true);
  const batchAutoRenderFhdRef = useRef<boolean>(true);
  const autoCleanupAfterDownloadRef = useRef<boolean>(true);
  const generationEngineRef = useRef<GenerationEngineMode>(generationEngine);
  const dubEngineRef = useRef<DubEngine>(dubEngine);
  const transcribeSpeedRef = useRef<TranscribeSpeedMode>(transcribeSpeed);
  const dramaGenreRef = useRef<DramaGenre>(dramaGenre);
  const pendingVocalRemovalRef = useRef<Promise<{ bgmUrl: string; strategy: string } | null> | null>(null);
  const isPlayingRef = useRef<boolean>(false);
  const currentVideoUrlRef = useRef<string | null>(null);

  // Free Draggable & Auto-Resizable Canvas State for Studio & Theater
  const studioCanvasRef = useRef<HTMLDivElement | null>(null);
  const theaterCanvasRef = useRef<HTMLDivElement | null>(null);
  const prevStudioCanvasWidthRef = useRef<number>(1320);
  const prevTheaterCanvasWidthRef = useRef<number>(1320);
  const prevTimelineOpenRef = useRef<boolean>(isTimelineOpen);
  const [studioCanvasDims, setStudioCanvasDims] = useState<{ width: number; height: number }>({
    width: 1320,
    height: 760,
  });
  const [theaterCanvasDims, setTheaterCanvasDims] = useState<{ width: number; height: number }>({
    width: 1320,
    height: 760,
  });
  const [studioPanelOrder, setStudioPanelOrder] = useState<StudioPanelId[]>([
    "stage",
    "batch",
    "timeline",
  ]);
  const [studioPanels, setStudioPanels] = useState<Record<StudioPanelId, PanelBounds>>(() => {
    const fallback = computeDefaultStudioLayout({
      canvasWidth: 1320,
      canvasHeight: 760,
      aspectRatio: 16 / 9,
      isBatchOpen: false,
      isTimelineOpen: false,
    });
    if (typeof window === "undefined") return fallback;
    try {
      const raw = window.localStorage.getItem("apsara_studio_panels_v1");
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<Record<StudioPanelId, PanelBounds>>;
        if (parsed.stage && parsed.batch && parsed.timeline) {
          return {
            stage: parsed.stage,
            batch: parsed.batch,
            timeline: parsed.timeline,
          };
        }
      }
    } catch {
      // ignore storage errors
    }
    return fallback;
  });
  const [theaterPanels, setTheaterPanels] = useState<Record<TheaterPanelId, PanelBounds>>(() =>
    computeDefaultTheaterLayout({
      canvasWidth: 1320,
      canvasHeight: 760,
      aspectRatio: 16 / 9,
    })
  );

  useEffect(() => {
    generationEngineRef.current = generationEngine;
    try {
      window.localStorage.setItem("apsara_generation_engine", generationEngine);
    } catch {
      // ignore storage errors
    }
  }, [generationEngine]);

  useEffect(() => {
    if (!isEngineMenuOpen) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (
        engineMenuContainerRef.current &&
        !engineMenuContainerRef.current.contains(e.target as Node)
      ) {
        setIsEngineMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsEngineMenuOpen(false);
    };
    window.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isEngineMenuOpen]);

  const handleSelectGenerationEngine = useCallback((mode: GenerationEngineMode) => {
    setGenerationEngine(mode);
    setIsEngineMenuOpen(false);
    setIsDubEngineMenuOpen(false);
    if (mode === "gemini") {
      setDubEngine("gemini");
      setStatusNotice({
        type: "info",
        message: "បានជ្រើសប្រព័ន្ធបង្កើត (ស្តាប់សំឡេង & បំបែកឃ្លា)៖ Gemini API",
      });
    } else if (mode === "voxcpm2") {
      setDubEngine("voxcpm2");
      setStatusNotice({
        type: "info",
        message: "បានជ្រើសប្រព័ន្ធបង្កើត (ស្តាប់សំឡេង & បំបែកឃ្លា)៖ VoxCPM2 48kHz Clone",
      });
    } else {
      setDubEngine("auto");
      setStatusNotice({
        type: "info",
        message: "បានជ្រើសប្រព័ន្ធបង្កើត (ស្តាប់សំឡេង & បំបែកឃ្លា)៖ ApsaraVox 47 Studio",
      });
    }
  }, []);

  useEffect(() => {
    dubEngineRef.current = dubEngine;
  }, [dubEngine]);

  useEffect(() => {
    transcribeSpeedRef.current = transcribeSpeed;
  }, [transcribeSpeed]);

  useEffect(() => {
    dramaGenreRef.current = dramaGenre;
  }, [dramaGenre]);

  useEffect(() => {
    autoRenderFhdOnDubRef.current = autoRenderFhdOnDub;
  }, [autoRenderFhdOnDub]);

  useEffect(() => {
    document.documentElement.dataset.panelTheme = panelTheme;
    try {
      window.localStorage.setItem("apsara_panel_theme", panelTheme);
    } catch {
      // ignore storage errors
    }
  }, [panelTheme]);

  useEffect(() => {
    document.documentElement.dataset.buttonStyle = buttonStyle;
    try {
      window.localStorage.setItem("apsara_button_style", buttonStyle);
    } catch {
      // ignore storage errors
    }
  }, [buttonStyle]);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        "apsara_auto_scale_panels",
        autoScalePanels ? "true" : "false"
      );
    } catch {
      // ignore storage errors
    }
  }, [autoScalePanels]);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        "apsara_studio_panels_v1",
        JSON.stringify(studioPanels)
      );
    } catch {
      // ignore storage errors
    }
  }, [studioPanels]);

  useEffect(() => {
    batchAutoRenderFhdRef.current = batchAutoRenderFhd;
  }, [batchAutoRenderFhd]);

  useEffect(() => {
    autoCleanupAfterDownloadRef.current = autoCleanupAfterDownload;
  }, [autoCleanupAfterDownload]);

  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  useEffect(() => {
    currentVideoUrlRef.current = videoUrl;
  }, [videoUrl]);

  // Measure Studio canvas width & viewport height for auto-scale
  useEffect(() => {
    if (activeTab !== "studio") return;
    const el = studioCanvasRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const updateDims = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width < 120) return;
      setStudioCanvasDims({
        width: Math.round(rect.width),
        height: Math.max(520, Math.round(window.innerHeight - 130)),
      });
    };
    updateDims();
    const ro = new ResizeObserver(updateDims);
    ro.observe(el);
    window.addEventListener("resize", updateDims);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", updateDims);
    };
  }, [activeTab]);

  // Measure Theater canvas width & viewport height for auto-scale
  useEffect(() => {
    if (activeTab !== "theater") return;
    const el = theaterCanvasRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const updateDims = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width < 120) return;
      setTheaterCanvasDims({
        width: Math.round(rect.width),
        height: Math.max(480, Math.round(window.innerHeight - 130)),
      });
    };
    updateDims();
    const ro = new ResizeObserver(updateDims);
    ro.observe(el);
    window.addEventListener("resize", updateDims);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", updateDims);
    };
  }, [activeTab]);

  // Automatically resize/reflow Studio panels on canvas resize, aspect change, batch toggle, or timeline open/close
  useEffect(() => {
    const prevW = prevStudioCanvasWidthRef.current;
    prevStudioCanvasWidthRef.current = studioCanvasDims.width;
    const timelineToggled = prevTimelineOpenRef.current !== isTimelineOpen;
    prevTimelineOpenRef.current = isTimelineOpen;

    const defaults = computeDefaultStudioLayout({
      canvasWidth: studioCanvasDims.width,
      canvasHeight: studioCanvasDims.height,
      aspectRatio: renderDims.width / Math.max(1, renderDims.height),
      isBatchOpen: isBatchPanelOpen,
      isTimelineOpen,
    });

    setStudioPanels((prev) => {
      const nextStage =
        prev.stage.customMoved || prev.stage.customResized
          ? clampPanelBounds(prev.stage, studioCanvasDims.width, autoScalePanels, prevW)
          : { ...defaults.stage, isMinimized: prev.stage.isMinimized };

      const nextBatch =
        prev.batch.customMoved || prev.batch.customResized
          ? clampPanelBounds(prev.batch, studioCanvasDims.width, autoScalePanels, prevW)
          : { ...defaults.batch, isMinimized: prev.batch.isMinimized };

      let nextTimeline: PanelBounds;
      if (!prev.timeline.customMoved && !prev.timeline.customResized) {
        nextTimeline = { ...defaults.timeline, isMinimized: prev.timeline.isMinimized };
      } else {
        const clamped = clampPanelBounds(
          prev.timeline,
          studioCanvasDims.width,
          autoScalePanels,
          prevW
        );
        if (timelineToggled && !prev.timeline.customResized) {
          clamped.height = defaults.timeline.height;
        }
        nextTimeline = clamped;
      }

      return {
        stage: nextStage,
        batch: nextBatch,
        timeline: nextTimeline,
      };
    });
  }, [
    studioCanvasDims.width,
    studioCanvasDims.height,
    renderDims.width,
    renderDims.height,
    isBatchPanelOpen,
    isTimelineOpen,
    autoScalePanels,
  ]);

  // Automatically resize/reflow Theater panel on canvas resize or aspect change
  useEffect(() => {
    const prevW = prevTheaterCanvasWidthRef.current;
    prevTheaterCanvasWidthRef.current = theaterCanvasDims.width;
    const defaults = computeDefaultTheaterLayout({
      canvasWidth: theaterCanvasDims.width,
      canvasHeight: theaterCanvasDims.height,
      aspectRatio: renderDims.width / Math.max(1, renderDims.height),
    });

    setTheaterPanels((prev) => ({
      theater:
        prev.theater.customMoved || prev.theater.customResized
          ? clampPanelBounds(prev.theater, theaterCanvasDims.width, autoScalePanels, prevW)
          : { ...defaults.theater, isMinimized: prev.theater.isMinimized },
    }));
  }, [
    theaterCanvasDims.width,
    theaterCanvasDims.height,
    renderDims.width,
    renderDims.height,
    autoScalePanels,
  ]);

  const bringStudioPanelToFront = useCallback((id: StudioPanelId) => {
    setStudioPanelOrder((prev) =>
      prev[prev.length - 1] === id ? prev : [...prev.filter((k) => k !== id), id]
    );
  }, []);

  const resetStudioPanel = useCallback(
    (id: StudioPanelId) => {
      const defaults = computeDefaultStudioLayout({
        canvasWidth: studioCanvasDims.width,
        canvasHeight: studioCanvasDims.height,
        aspectRatio: renderDims.width / Math.max(1, renderDims.height),
        isBatchOpen: isBatchPanelOpen,
        isTimelineOpen,
      });
      setStudioPanels((prev) => ({ ...prev, [id]: defaults[id] }));
    },
    [
      studioCanvasDims.width,
      studioCanvasDims.height,
      renderDims.width,
      renderDims.height,
      isBatchPanelOpen,
      isTimelineOpen,
    ]
  );

  const resetAllPanelsToAutoLayout = useCallback(() => {
    setStudioPanels(
      computeDefaultStudioLayout({
        canvasWidth: studioCanvasDims.width,
        canvasHeight: studioCanvasDims.height,
        aspectRatio: renderDims.width / Math.max(1, renderDims.height),
        isBatchOpen: isBatchPanelOpen,
        isTimelineOpen,
      })
    );
    setTheaterPanels(
      computeDefaultTheaterLayout({
        canvasWidth: theaterCanvasDims.width,
        canvasHeight: theaterCanvasDims.height,
        aspectRatio: renderDims.width / Math.max(1, renderDims.height),
      })
    );
    setSubTabResetSignal((s) => s + 1);
  }, [
    studioCanvasDims.width,
    studioCanvasDims.height,
    theaterCanvasDims.width,
    theaterCanvasDims.height,
    renderDims.width,
    renderDims.height,
    isBatchPanelOpen,
    isTimelineOpen,
  ]);

  const updateBatchItems = useCallback(
    (updater: (prev: BatchVideoItem[]) => BatchVideoItem[]) => {
      const next = updater(batchItemsRef.current);
      batchItemsRef.current = next;
      setBatchItems(next);
    },
    []
  );

  const setActiveBatchIdSynced = useCallback((id: string | null) => {
    activeBatchIdRef.current = id;
    setActiveBatchId(id);
  }, []);

  const syncIsBatchRunning = useCallback(() => {
    setIsBatchRunning(batchRunningRef.current || batchRenderRunningRef.current);
  }, []);

  // Compute waveform peaks (real decoded media or synthetic speech envelope)
  const { waveformPeaks, peaksPerSec } = useMemo(() => {
    if (mediaAnalysis && mediaAnalysis.waveformPeaks.length > 0) {
      return {
        waveformPeaks: mediaAnalysis.waveformPeaks,
        peaksPerSec: mediaAnalysis.peaksPerSec,
      };
    }
    return {
      waveformPeaks: buildSyntheticDramaWaveform(cues, duration, 35),
      peaksPerSec: 35,
    };
  }, [mediaAnalysis, cues, duration]);

  const stageSnapshotRef = useRef({
    cues,
    characters,
    mediaFile,
    bgmAudioUrl,
    useBgmOnly,
    duration,
    mediaAnalysis,
    sourceVideoSize,
    platformFormat,
    videoFitMode,
    showBilingual,
    subtitleTransform,
    subtitleBg,
    subtitleStyle,
    waveformPeaks,
    peaksPerSec,
    originalVolume,
    dubVolume,
    logoConfig,
    adBannerConfig,
    textMaskConfig,
  });
  stageSnapshotRef.current = {
    cues,
    characters,
    mediaFile,
    bgmAudioUrl,
    useBgmOnly,
    duration,
    mediaAnalysis,
    sourceVideoSize,
    platformFormat,
    videoFitMode,
    showBilingual,
    subtitleTransform,
    subtitleBg,
    subtitleStyle,
    waveformPeaks,
    peaksPerSec,
    originalVolume,
    dubVolume,
    logoConfig,
    adBannerConfig,
    textMaskConfig,
  };

  const revokeUrlIfUnusedByBatch = useCallback((url: string | null) => {
    if (!url || !url.startsWith("blob:")) return;
    const stillOwned = batchItemsRef.current.some(
      (it) =>
        it.videoUrl === url ||
        it.bgmAudioUrl === url ||
        it.renderedMp4Url === url
    );
    if (!stillOwned) {
      URL.revokeObjectURL(url);
    }
  }, []);

  const cleanupServerTempFiles = useCallback(() => {
    void fetch("/api/system/cleanup-temp", { method: "POST" }).catch(() => {});
  }, []);

  const stripHeavyAudioFromCues = useCallback(
    (cueList: DramaCue[]): DramaCue[] =>
      cueList.map(
        ({
          dubAudioBase64: _b64,
          dubAudioUrl: _url,
          ...rest
        }) => rest
      ),
    []
  );

  const activeCue = useMemo(
    () =>
      cues.find((c) => currentTime >= c.startSec && currentTime <= c.endSec) || null,
    [cues, currentTime]
  );

  const selectedCue = useMemo(
    () => cues.find((c) => c.id === selectedCueId) || null,
    [cues, selectedCueId]
  );

  // Sync <video> & Clean BGM <audio> volumes with auto-ducking & playback rate
  useEffect(() => {
    const isDubSpeaking = Boolean(activeCue?.dubAudioUrl && isPlaying);
    const targetVol =
      autoDucking && isDubSpeaking ? Math.min(originalVolume, 0.14) : originalVolume;
    const clampedVol = Math.max(0, Math.min(1, targetVol));

    const vid = videoRef.current;
    if (vid) {
      vid.playbackRate = playbackSpeed;
      vid.muted = Boolean(useBgmOnly && bgmAudioUrl);
      vid.volume = clampedVol;
    }

    const bgm = bgmAudioRef.current;
    if (bgm) {
      bgm.playbackRate = playbackSpeed;
      bgm.volume = clampedVol;
    }
  }, [originalVolume, autoDucking, activeCue, isPlaying, playbackSpeed, useBgmOnly, bgmAudioUrl]);

  // Keep Clean BGM <audio> play/pause/time locked to video or timeline clock
  useEffect(() => {
    const bgm = bgmAudioRef.current;
    if (!bgm || !bgmAudioUrl) return;
    if (isPlaying && useBgmOnly) {
      if (Math.abs(bgm.currentTime - currentTime) > 0.25) {
        bgm.currentTime = currentTime;
      }
      if (bgm.paused) {
        void bgm.play().catch(() => {});
      }
    } else if (!bgm.paused) {
      bgm.pause();
    }
  }, [isPlaying, useBgmOnly, bgmAudioUrl, currentTime]);

  // Synchronized Playhead Animation Loop
  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;
    let lastTick = performance.now();

    const step = (now: number) => {
      const dt = (now - lastTick) / 1000;
      lastTick = now;

      const vid = videoRef.current;
      if (videoUrl && vid) {
        if (vid.ended) {
          setIsPlaying(false);
          return;
        }
        setCurrentTime(vid.currentTime);
      } else {
        setCurrentTime((prev) => {
          const next = prev + dt * playbackSpeed;
          if (next >= duration) {
            setIsPlaying(false);
            return 0;
          }
          return next;
        });
      }
      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, videoUrl, duration, playbackSpeed]);

  // Synchronized Khmer Dub Audio Playback when playhead enters a dubbed cue
  useEffect(() => {
    if (!isPlaying) {
      if (dubAudioPlayerRef.current) {
        dubAudioPlayerRef.current.pause();
      }
      lastTriggeredCueIdRef.current = null;
      return;
    }

    if (!activeCue || !activeCue.dubAudioUrl) {
      return;
    }

    if (lastTriggeredCueIdRef.current !== activeCue.id) {
      lastTriggeredCueIdRef.current = activeCue.id;
      if (dubAudioPlayerRef.current) {
        dubAudioPlayerRef.current.pause();
      }
      const audio = new Audio(activeCue.dubAudioUrl);
      audio.volume = Math.max(0, Math.min(1, dubVolume));
      const cueDur = Math.max(0.4, activeCue.endSec - activeCue.startSec);
      let rate = playbackSpeed;
      if (activeCue.fitToCue && activeCue.dubDurationSec) {
        rate *= Math.min(1.65, Math.max(0.92, activeCue.dubDurationSec / cueDur));
      }
      audio.playbackRate = Math.min(2, Math.max(0.5, rate));
      const offsetIntoCue = Math.max(0, currentTime - activeCue.startSec);
      if (offsetIntoCue > 0.15 && offsetIntoCue < (activeCue.dubDurationSec || cueDur)) {
        audio.currentTime = offsetIntoCue;
      }
      dubAudioPlayerRef.current = audio;
      void audio.play().catch(() => {});
    } else if (dubAudioPlayerRef.current) {
      dubAudioPlayerRef.current.volume = Math.max(0, Math.min(1, dubVolume));
    }
  }, [isPlaying, activeCue, dubVolume, playbackSpeed, currentTime]);

  const handleSeek = useCallback(
    (timeSec: number) => {
      const clamped = Math.max(0, Math.min(duration, timeSec));
      setCurrentTime(clamped);
      lastTriggeredCueIdRef.current = null;
      if (dubAudioPlayerRef.current) {
        dubAudioPlayerRef.current.pause();
      }
      if (videoRef.current && videoUrl) {
        videoRef.current.currentTime = clamped;
      }
      if (bgmAudioRef.current && bgmAudioUrl) {
        bgmAudioRef.current.currentTime = clamped;
      }
    },
    [duration, videoUrl, bgmAudioUrl]
  );

  const handleTogglePlay = useCallback(() => {
    const vid = videoRef.current;
    const bgm = bgmAudioRef.current;
    if (isPlaying) {
      setIsPlaying(false);
      if (vid && videoUrl) vid.pause();
      if (bgm && bgmAudioUrl) bgm.pause();
    } else {
      setIsPlaying(true);
      if (vid && videoUrl) {
        void vid.play().catch(() => {});
      }
      if (bgm && bgmAudioUrl && useBgmOnly) {
        bgm.currentTime = currentTime;
        void bgm.play().catch(() => {});
      }
    }
  }, [isPlaying, videoUrl, bgmAudioUrl, useBgmOnly, currentTime]);

  // Global keyboard shortcuts (Space play/pause when not typing)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.code === "Space") {
        e.preventDefault();
        handleTogglePlay();
      } else if (e.code === "ArrowLeft") {
        e.preventDefault();
        handleSeek(currentTime - 1);
      } else if (e.code === "ArrowRight") {
        e.preventDefault();
        handleSeek(currentTime + 1);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [handleTogglePlay, handleSeek, currentTime]);

  const handleUpdateCue = useCallback((id: string, patch: Partial<DramaCue>) => {
    setCues((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  }, []);

  const handleUpdateCueTiming = useCallback(
    (id: string, startSec: number, endSec: number) => {
      setCues((prev) =>
        prev.map((c) => (c.id === id ? { ...c, startSec, endSec } : c))
      );
    },
    []
  );

  const handleStretchCueToDub = useCallback(
    (id: string) => {
      let nextDuration = duration;
      setCues((prev) => {
        const res = stretchCueWithoutOverlap(
          prev,
          id,
          duration,
          antiOverlapEnabled,
          0.08
        );
        nextDuration = res.maxEndSec;
        return res.cues;
      });
      if (nextDuration > duration) {
        setDuration(nextDuration);
      }
    },
    [antiOverlapEnabled, duration]
  );

  const handleSmartAutoArrange = useCallback(() => {
    const res = resolveAllCueOverlaps(cues, duration, {
      gapSec: 0.08,
      fitToDubDuration: true,
    });
    setCues(res.cues);
    if (res.maxEndSec > duration) {
      setDuration(res.maxEndSec);
    }
    setStatusNotice({
      type: "success",
      message:
        res.adjustedCount > 0
          ? `បានតម្រៀបឆ្លាតវៃ និងបន្លាយតាមសំឡេងខ្មែរ ApsaraVox ចំនួន ${res.adjustedCount} ឃ្លាដោយមិនជាន់គ្នា!`
          : "ឃ្លានិយាយ និងសំឡេងតួអង្គទាំងអស់ត្រូវបានតម្រៀបស្អាតគ្មានការជាន់គ្នារួចហើយ!",
    });
  }, [cues, duration]);

  // Upload Video or Audio File + Extract Real Waveform + Auto Vocal Removal + Optional Auto-Listen
  const handleVideoFileUpload = async (
    file: File,
    options?: { skipAutoExtract?: boolean }
  ) => {
    stagePipelineAbortRef.current?.abort();
    autoRenderAbortRef.current?.abort();
    const uploadController = new AbortController();
    stagePipelineAbortRef.current = uploadController;

    const willAutoRemove = autoRemoveVocalsOnUpload && !options?.skipAutoExtract;
    setStatusNotice({
      type: "info",
      message: willAutoRemove
        ? `កំពុងវិភាគរលកសំឡេង & ដកសំឡេងនិយាយ (ទុកតែភ្លេង) ពី «${file.name}»...`
        : `កំពុងបំបែកសំឡេង និងវិភាគរលកសំឡេងពី «${file.name}»...`,
    });
    setActiveBatchIdSynced(null);
    revokeUrlIfUnusedByBatch(videoUrl);
    revokeUrlIfUnusedByBatch(bgmAudioUrl);
    setBgmAudioUrl(null);
    setUseBgmOnly(false);
    setMediaFile(file);
    setSourceVideoSize(null);

    const nextUrl = URL.createObjectURL(file);
    currentVideoUrlRef.current = nextUrl;
    setVideoUrl(nextUrl);
    setIsPlaying(false);
    setCurrentTime(0);

    // Run server FFmpeg vocal removal in parallel as soon as a new video is loaded
    const vocalRemovalTask = willAutoRemove
      ? (async (): Promise<{ bgmUrl: string; strategy: string } | null> => {
          setIsRemovingVocals(true);
          try {
            const { bgmUrl: nextBgmUrl, strategy } = await requestVocalRemovalForFile(
              file,
              uploadController.signal
            );
            if (uploadController.signal.aborted || currentVideoUrlRef.current !== nextUrl) {
              if (nextBgmUrl.startsWith("blob:")) URL.revokeObjectURL(nextBgmUrl);
              return null;
            }
            revokeUrlIfUnusedByBatch(stageSnapshotRef.current.bgmAudioUrl);
            setBgmAudioUrl(nextBgmUrl);
            setUseBgmOnly(true);
            setOriginalVolume((v) => (v < 0.35 ? 0.55 : v));
            return { bgmUrl: nextBgmUrl, strategy };
          } catch (err) {
            if (!isAbortError(err)) {
              console.warn("Auto vocal removal skipped:", err);
            }
            return null;
          } finally {
            if (currentVideoUrlRef.current === nextUrl) {
              setIsRemovingVocals(false);
            }
          }
        })()
      : null;

    pendingVocalRemovalRef.current = vocalRemovalTask;
    if (vocalRemovalTask) {
      void vocalRemovalTask.finally(() => {
        if (pendingVocalRemovalRef.current === vocalRemovalTask) {
          pendingVocalRemovalRef.current = null;
        }
      });
    }

    try {
      const analysis = await analyzeMediaAudio(file);
      if (uploadController.signal.aborted || currentVideoUrlRef.current !== nextUrl) return;
      setMediaAnalysis(analysis);
      setDuration(Math.max(5, analysis.durationSec));
      if (autoExtractOnUpload && !options?.skipAutoExtract && analysis.chunks.length > 0) {
        await handleAutoTranscribeAndTranslate(analysis, uploadController.signal);
        if (uploadController.signal.aborted || currentVideoUrlRef.current !== nextUrl) return;
        if (vocalRemovalTask) {
          await vocalRemovalTask;
        }
      } else {
        if (vocalRemovalTask) {
          setStatusNotice({
            type: "info",
            message: `បានវិភាគរលកសំឡេងរួច (${analysis.durationSec.toFixed(
              1
            )}s) — កំពុងដកសំឡេងនិយាយ (ទុកតែភ្លេងសុទ្ធ)...`,
          });
          const bgmResult = await vocalRemovalTask;
          if (uploadController.signal.aborted || currentVideoUrlRef.current !== nextUrl) return;
          if (bgmResult) {
            setStatusNotice({
              type: "success",
              message: `បានផ្ទុកវីដេអូ & ដកសំឡេងនិយាយ (ទុកតែភ្លេងសុទ្ធ) រួចរាល់ (${analysis.durationSec.toFixed(
                1
              )}s)!`,
            });
            return;
          }
        }
        if (uploadController.signal.aborted || currentVideoUrlRef.current !== nextUrl) return;
        setStatusNotice({
          type: "success",
          message: `បានផ្ទុកវីដេអូ & រលកសំឡេងរួចរាល់ (${analysis.durationSec.toFixed(
            1
          )}s)។ លោកអ្នកអាចចុច «ស្តាប់ & បំបែកឃ្លាស្វ័យប្រវត្តិ» ឬ «ដកសំឡេងនិយាយ»។`,
        });
      }
    } catch (err) {
      if (isAbortError(err) || uploadController.signal.aborted || currentVideoUrlRef.current !== nextUrl) {
        return;
      }
      setMediaAnalysis(null);
      setStatusNotice({
        type: "error",
        message:
          err instanceof Error
            ? `បានផ្ទុកវីដេអូ ប៉ុន្តែមិនអាចដកស្រង់សំឡេងបាន៖ ${err.message}`
            : "មិនអាចវិភាគសំឡេងពីឯកសារនេះបានទេ",
      });
    } finally {
      if (stagePipelineAbortRef.current === uploadController) {
        stagePipelineAbortRef.current = null;
      }
    }
  };

  // Reusable Server FFmpeg DSP Vocal Removal
  const requestVocalRemovalForFile = async (
    fileToProcess: File,
    signal?: AbortSignal
  ): Promise<{ bgmUrl: string; strategy: string }> => {
    const dotIdx = fileToProcess.name.lastIndexOf(".");
    const ext = dotIdx >= 0 ? fileToProcess.name.slice(dotIdx) : ".mp4";
    const wavResult = await fetchBinarySafe(
      `/api/audio/remove-vocals?mode=${encodeURIComponent(vocalRemovalMode)}&ext=${encodeURIComponent(ext)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/octet-stream" },
        body: fileToProcess,
        signal,
      },
      {
        expectedKind: "wav",
        maxRetries: 1,
        fallbackError: "មិនអាចដកសំឡេងនិយាយចេញបានទេ",
      }
    );

    const strategy =
      wavResult.headers.get("X-Vocal-Removal-Strategy") || "multiband-midside";
    return {
      bgmUrl: URL.createObjectURL(wavResult.blob),
      strategy,
    };
  };

  // Clean Vocal Removal: Strip dialogue and keep BGM via server FFmpeg DSP
  const handleRemoveVocals = async (targetFile?: File) => {
    const fileToProcess = targetFile || mediaFile;
    if (!fileToProcess) {
      bgmInputRef.current?.click();
      return;
    }

    setIsRemovingVocals(true);
    setStatusNotice({
      type: "info",
      message: `កំពុងដកសំឡេងនិយាយចេញពី «${fileToProcess.name}» ទុកតែភ្លេងសុទ្ធ...`,
    });

    try {
      const { bgmUrl: nextBgmUrl, strategy } = await requestVocalRemovalForFile(fileToProcess);
      revokeUrlIfUnusedByBatch(bgmAudioUrl);
      setBgmAudioUrl(nextBgmUrl);
      setUseBgmOnly(true);
      setOriginalVolume((v) => (v < 0.35 ? 0.55 : v));
      if (activeBatchIdRef.current) {
        const activeId = activeBatchIdRef.current;
        updateBatchItems((prev) =>
          prev.map((it) =>
            it.id === activeId
              ? { ...it, bgmAudioUrl: nextBgmUrl, useBgmOnly: true }
              : it
          )
        );
      }

      setStatusNotice({
        type: "success",
        message: `បានដកសំឡេងនិយាយចេញស្អាតទុកតែភ្លេងរួចរាល់ (${
          strategy === "spectral-mono" ? "Spectral Mono" : "Multi-Band Mid/Side"
        })! ឥឡូវអាចចាក់ភ្លេងសុទ្ធជាមួយសំឡេងខ្មែរ ឬទាញយកភ្លេងបាន។`,
      });
    } catch (err) {
      setStatusNotice({
        type: "error",
        message:
          err instanceof Error
            ? err.message
            : "មានបញ្ហាក្នុងការដកសំឡេងនិយាយចេញ",
      });
    } finally {
      setIsRemovingVocals(false);
    }
  };

  const handleDownloadCleanBgm = () => {
    if (!bgmAudioUrl) return;
    void saveDownloadFile(bgmAudioUrl, "apsaradub-clean-bgm-48khz.wav").then(
      (saved) => {
        setStatusNotice({
          type: "success",
          message:
            saved.method === "folder"
              ? `បានរក្សាទុក «${saved.filename}» ចូលក្នុង Folder «${saved.folderLabel}» រួចរាល់!`
              : `បានទាញយកភ្លេងសុទ្ធ «${saved.filename}» រួចរាល់!`,
        });
      }
    );
  };

  const handleDownloadCurrentSrt = () => {
    if (cues.length === 0) return;
    const srt = exportCuesToSrt(cues, showBilingual ? "bilingual" : "khmer");
    const blob = new Blob([srt], { type: "text/plain;charset=utf-8" });
    const baseName = mediaFile
      ? mediaFile.name.replace(/\.[^.]+$/, "")
      : "apsaradub-subtitles";
    void saveDownloadFile(
      blob,
      `${baseName}-${showBilingual ? "bilingual" : "khmer"}.srt`
    ).then((saved) => {
      setStatusNotice({
        type: "success",
        message:
          saved.method === "folder"
            ? `បានរក្សាទុក «${saved.filename}» ចូលក្នុង Folder «${saved.folderLabel}» រួចរាល់!`
            : `បានទាញយក «${saved.filename}» រួចរាល់!`,
      });
    });
  };

  // Import SRT/VTT File or Text
  const handleImportSrtText = (text: string) => {
    const parsed = parseSrtOrVtt(text);
    if (parsed.length === 0) {
      setStatusNotice({
        type: "error",
        message: "ទម្រង់ SRT / VTT មិនត្រឹមត្រូវ ឬគ្មានទិន្នន័យ។",
      });
      return;
    }
    const maxEnd = Math.max(...parsed.map((p) => p.endSec));
    const defaultChar = characters[0];
    const importedCues: DramaCue[] = parsed.map((p, i) => ({
      id: `srt_${Date.now()}_${i}`,
      startSec: Number(p.startSec.toFixed(2)),
      endSec: Number(p.endSec.toFixed(2)),
      speakerId: defaultChar.id,
      speakerName: defaultChar.name,
      chineseText: p.text,
      khmerText: "",
      voiceId: defaultChar.defaultVoiceId,
      emotion: "natural",
      breathLevel: "natural",
      preset: "storyteller",
      fitToCue: true,
    }));
    setCues(importedCues);
    setSelectedCueId(importedCues[0].id);
    if (!videoUrl) setDuration(Math.max(20, maxEnd + 2));
    setStatusNotice({
      type: "success",
      message: `បាននាំចូល ${importedCues.length} ឃ្លាពី SRT។ ចុច «បកប្រែចិន→ខ្មែរ» ដើម្បីបកប្រែស្វ័យប្រវត្តិ។`,
    });
  };

  // Smart Voice Casting by (Gender + AgeGroup) using ApsaraVox Catalog
  const pickVoiceForSpeaker = useCallback(
    (
      gender: "female" | "male",
      ageGroup: SpeakerAgeGroup,
      usedVoiceIds: Set<string>
    ): string => {
      const pools: Record<string, string[]> = {
        "female:child": ["20101", "20103"], // Bopha, Kanya
        "male:child": ["20102", "20104"], // Vireak, Pich
        "female:teen": ["20105", "20107"], // Sreyneat, Chanthou
        "male:teen": ["20106", "20108"], // Visal, Ratanak
        "female:senior": ["30103", "30101", "30105", "30107"], // Yeay Malis, Om Srey Sokha, Yeay Chantrea, Yeay Phuong
        "male:senior": ["30106", "30104", "30102", "30108"], // Ta Keo, Ta Sun, Om Pros Samath, Ta Prum
        "female:adult": ["16994", "91", "16991", "85", "40", "16987", "90", "12966", "88"],
        "male:adult": ["16993", "93", "16985", "89", "87", "94", "36", "95", "16989", "86"],
      };
      const candidates = pools[`${gender}:${ageGroup}`] || pools[`${gender}:adult`];
      const unused = candidates.find((id) => !usedVoiceIds.has(id));
      if (unused) return unused;
      return candidates[usedVoiceIds.size % candidates.length];
    },
    []
  );

  const formatKhmerAgeRoleLabel = (
    gender: "female" | "male",
    ageGroup: SpeakerAgeGroup
  ): string => {
    if (ageGroup === "child") return gender === "female" ? "ក្មេងស្រី · កុមារ" : "ក្មេងប្រុស · កុមារ";
    if (ageGroup === "teen") return gender === "female" ? "យុវតី · ក្មេងជំទង់" : "យុវជន · ក្មេងជំទង់";
    if (ageGroup === "senior") return gender === "female" ? "លោកយាយ · មនុស្សចាស់" : "លោកតា · មនុស្សចាស់";
    return gender === "female" ? "តួអង្គស្រី · ពេញវ័យ" : "តួអង្គប្រុស · ពេញវ័យ";
  };

  // Helper to ensure CharacterProfile exists for an AI-detected speaker with exact age & gender matching
  const resolveOrAddCharacter = useCallback(
    (
      speakerName: string,
      gender: "female" | "male",
      ageGroup: SpeakerAgeGroup,
      charPool: CharacterProfile[]
    ): CharacterProfile => {
      const normalized = speakerName.trim().toLowerCase();
      const existing = charPool.find(
        (c) => c.name.trim().toLowerCase() === normalized
      );
      if (existing) {
        if (!existing.ageGroup) existing.ageGroup = ageGroup;
        return existing;
      }
      const usedVoiceIds = new Set(charPool.map((c) => c.defaultVoiceId));
      const matchedVoiceId = pickVoiceForSpeaker(gender, ageGroup, usedVoiceIds);
      const matchedVoice =
        APSARA_VOICES.find((v) => v.id === matchedVoiceId) || APSARA_VOICES[0];

      const newChar: CharacterProfile = {
        id: `char_${Date.now()}_${charPool.length}`,
        name: speakerName.trim() || formatKhmerAgeRoleLabel(gender, ageGroup),
        gender,
        ageGroup,
        roleLabel: formatKhmerAgeRoleLabel(gender, ageGroup),
        defaultVoiceId: matchedVoice.id,
        defaultEmotion: "natural",
      };
      charPool.push(newChar);
      return newChar;
    },
    [pickVoiceForSpeaker]
  );

  // Lightning-Fast Streaming Pipeline: Listen -> Split Cues -> Classify Characters -> Khmer Translation
  const transcribeAndTranslateAnalysis = async (
    analysis: DecodedMediaAnalysis,
    onProgress?: (completed: number, total: number, phrases: number) => void,
    signal?: AbortSignal,
    onPartialResult?: (partial: { cues: DramaCue[]; characters: CharacterProfile[] }) => void
  ): Promise<{ cues: DramaCue[]; characters: CharacterProfile[]; elapsedSec: number }> => {
    const startedAt = performance.now();
    const chunks = analysis.chunks;
    const totalChunks = chunks.length;
    if (totalChunks === 0) {
      return { cues: [], characters: [], elapsedSec: 0 };
    }

    type RawExtractedCue = {
      startSec: number;
      endSec: number;
      speakerName: string;
      speakerGender: "female" | "male";
      speakerAgeGroup: SpeakerAgeGroup;
      emotion: DramaCue["emotion"];
      chineseText: string;
      khmerText: string;
    };

    const chunkResults: RawExtractedCue[][] = Array.from(
      { length: totalChunks },
      () => []
    );
    const knownSpeakers = new Set<string>();
    let completedChunks = 0;
    let runningPhraseCount = 0;
    const failedChunkIdxs: number[] = [];
    let firstChunkErr: unknown = null;
    const batchStamp = Date.now();
    let lastEmitAt = 0;
    let emitTimer: number | null = null;

    const buildMergedSnapshot = (applyOverlapResolve: boolean) => {
      const sortedRaw = chunkResults
        .flat()
        .sort((a, b) => a.startSec - b.startSec);
      if (sortedRaw.length === 0) {
        return { cues: [] as DramaCue[], characters: [] as CharacterProfile[] };
      }
      const nextCharPool: CharacterProfile[] = [];
      const collectedCues: DramaCue[] = sortedRaw.map((item, idx) => {
        const gender = item.speakerGender === "male" ? "male" : "female";
        const ageGroup: SpeakerAgeGroup = item.speakerAgeGroup || "adult";
        const char = resolveOrAddCharacter(
          item.speakerName,
          gender,
          ageGroup,
          nextCharPool
        );
        return {
          id: `ai_${batchStamp}_${idx}`,
          startSec: item.startSec,
          endSec: item.endSec,
          speakerId: char.id,
          speakerName: char.name,
          speakerGender: gender,
          speakerAgeGroup: ageGroup,
          chineseText: item.chineseText,
          khmerText: item.khmerText,
          voiceId: char.defaultVoiceId,
          emotion: item.emotion || "natural",
          breathLevel: "natural",
          preset: "storyteller",
          fitToCue: true,
        };
      });

      if (!applyOverlapResolve) {
        return { cues: collectedCues, characters: nextCharPool };
      }
      const resolved = resolveAllCueOverlaps(collectedCues, analysis.durationSec, {
        gapSec: 0.08,
        fitToDubDuration: false,
      });
      return { cues: resolved.cues, characters: nextCharPool };
    };

    const flushPartialSnapshot = () => {
      if (emitTimer !== null) {
        window.clearTimeout(emitTimer);
        emitTimer = null;
      }
      if (!onPartialResult || signal?.aborted) return;
      lastEmitAt = performance.now();
      const snap = buildMergedSnapshot(false);
      if (snap.cues.length > 0) {
        onPartialResult(snap);
      }
    };

    const schedulePartialFlush = () => {
      if (!onPartialResult || signal?.aborted) return;
      const now = performance.now();
      if (now - lastEmitAt >= 150) {
        flushPartialSnapshot();
      } else if (emitTimer === null) {
        emitTimer = window.setTimeout(flushPartialSnapshot, 150);
      }
    };

    const processChunkAt = async (idx: number, allowDefer = true) => {
      if (signal?.aborted) {
        throw new DOMException("Cancelled", "AbortError");
      }
      const chunk = chunks[idx];
      let lastErr: unknown = null;
      for (let attempt = 1; attempt <= 2; attempt++) {
        if (signal?.aborted) {
          throw new DOMException("Cancelled", "AbortError");
        }
        const streamedForChunk: RawExtractedCue[] = [];
        try {
          await postSseStream<RawExtractedCue & { count?: number }>(
            "/api/drama/transcribe-translate-stream",
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                audioBase64: chunk.wavBase64,
                mimeType: "audio/wav",
                durationSec: chunk.durationSec,
                offsetSec: chunk.offsetSec,
                dramaGenre: dramaGenreRef.current,
                speedMode: transcribeSpeedRef.current,
                generationEngine: generationEngineRef.current,
                existingSpeakers: Array.from(knownSpeakers),
              }),
              signal,
            },
            (eventName, payload) => {
              if (eventName === "cue" && payload) {
                streamedForChunk.push(payload);
                chunkResults[idx] = streamedForChunk;
                const name = String(payload.speakerName || "").trim();
                if (name) knownSpeakers.add(name);
                runningPhraseCount++;
                onProgress?.(completedChunks, totalChunks, runningPhraseCount);
                schedulePartialFlush();
              }
            },
            { fallbackError: "ការស្តាប់ & បំបែកឃ្លាបរាជ័យ" }
          );

          chunkResults[idx] = streamedForChunk;
          completedChunks++;
          onProgress?.(completedChunks, totalChunks, runningPhraseCount);
          return;
        } catch (err) {
          if (isAbortError(err) || signal?.aborted) throw err;
          // Subtract any partial streamed counts before retrying this chunk
          if (streamedForChunk.length > 0) {
            runningPhraseCount = Math.max(0, runningPhraseCount - streamedForChunk.length);
            chunkResults[idx] = [];
          }
          lastErr = err;
          if (attempt < 2) {
            try {
              // Fast JSON fallback on retry in case SSE proxy was buffered
              const data = await fetchJsonSafe<{ cues?: RawExtractedCue[] }>(
                "/api/drama/transcribe-translate",
                {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    audioBase64: chunk.wavBase64,
                    mimeType: "audio/wav",
                    durationSec: chunk.durationSec,
                    offsetSec: chunk.offsetSec,
                    dramaGenre: dramaGenreRef.current,
                    speedMode: transcribeSpeedRef.current,
                    generationEngine: generationEngineRef.current,
                    existingSpeakers: Array.from(knownSpeakers),
                  }),
                  signal,
                },
                { maxHtmlRetries: 1, fallbackError: "ការស្តាប់ & បំបែកឃ្លាបរាជ័យ" }
              );
              const extracted: RawExtractedCue[] = Array.isArray(data.cues)
                ? data.cues
                : [];
              for (const item of extracted) {
                const name = String(item.speakerName || "").trim();
                if (name) knownSpeakers.add(name);
              }
              chunkResults[idx] = extracted;
              runningPhraseCount += extracted.length;
              completedChunks++;
              onProgress?.(completedChunks, totalChunks, runningPhraseCount);
              schedulePartialFlush();
              return;
            } catch (fallbackErr) {
              if (isAbortError(fallbackErr) || signal?.aborted) throw fallbackErr;
              lastErr = fallbackErr;
              await new Promise((r) => setTimeout(r, 450));
            }
          }
        }
      }

      if (allowDefer) {
        if (!firstChunkErr) firstChunkErr = lastErr;
        failedChunkIdxs.push(idx);
      } else {
        throw lastErr;
      }
    };

    try {
      const mode = transcribeSpeedRef.current;
      if (mode === "accurate" && totalChunks > 1) {
        await processChunkAt(0, true);
        let cursor = 1;
        const workers = Math.min(4, totalChunks - 1);
        await Promise.all(
          Array.from({ length: workers }, async () => {
            while (!signal?.aborted) {
              const idx = cursor++;
              if (idx >= totalChunks) break;
              await processChunkAt(idx, true);
            }
          })
        );
      } else {
        let cursor = 0;
        const maxWorkers = mode === "lightning" ? 8 : 6;
        const workers = Math.min(maxWorkers, totalChunks);
        await Promise.all(
          Array.from({ length: workers }, async () => {
            while (!signal?.aborted) {
              const idx = cursor++;
              if (idx >= totalChunks) break;
              await processChunkAt(idx, true);
            }
          })
        );
      }

      // Sequential cleanup pass for any chunk that hit burst rate limits
      if (failedChunkIdxs.length > 0 && !signal?.aborted) {
        for (const idx of failedChunkIdxs) {
          if (signal?.aborted) break;
          await new Promise((r) => setTimeout(r, 700));
          try {
            await processChunkAt(idx, false);
          } catch (retryErr) {
            if (isAbortError(retryErr) || signal?.aborted) throw retryErr;
            if (completedChunks === 0) throw retryErr;
          }
        }
      } else if (completedChunks === 0 && firstChunkErr) {
        throw firstChunkErr;
      }
    } finally {
      if (emitTimer !== null) {
        window.clearTimeout(emitTimer);
        emitTimer = null;
      }
    }

    if (signal?.aborted) {
      throw new DOMException("Cancelled", "AbortError");
    }

    const finalResolved = buildMergedSnapshot(true);
    const elapsedSec = Number(((performance.now() - startedAt) / 1000).toFixed(1));
    return { ...finalResolved, elapsedSec };
  };

  // Lightning Parallel Streaming Audio Listening -> Phrase Splitting -> Speaker Classification -> Khmer Translation
  const handleAutoTranscribeAndTranslate = async (
    overrideAnalysis?: DecodedMediaAnalysis | null,
    externalSignal?: AbortSignal
  ) => {
    const activeAnalysis = overrideAnalysis ?? mediaAnalysis;
    const ownedController = externalSignal ? null : new AbortController();
    if (ownedController) {
      stagePipelineAbortRef.current?.abort();
      stagePipelineAbortRef.current = ownedController;
    }
    const pipelineSignal = externalSignal ?? ownedController?.signal;
    const entryVideoUrl = currentVideoUrlRef.current;

    setIsAutoPipelineRunning(true);
    try {
      if (activeAnalysis && activeAnalysis.chunks.length > 0) {
        const totalChunks = activeAnalysis.chunks.length;
        setStatusNotice({
          type: "info",
          message: `⚡ កំពុងស្តាប់ & បំបែកឃ្លាល្បឿនរន្ទះបាញ់ (0/${totalChunks})...`,
        });

        const { cues: collectedCues, characters: nextCharPool, elapsedSec } =
          await transcribeAndTranslateAnalysis(
            activeAnalysis,
            (completed, total, phrases) => {
              if (pipelineSignal?.aborted || currentVideoUrlRef.current !== entryVideoUrl) {
                return;
              }
              setStatusNotice({
                type: "info",
                message: `⚡ កំពុងស្តាប់ & បំបែកឃ្លាផ្ទាល់ (${completed}/${total} · រកឃើញ ${phrases} ឃ្លា)...`,
              });
            },
            pipelineSignal,
            (partial) => {
              if (pipelineSignal?.aborted || currentVideoUrlRef.current !== entryVideoUrl) {
                return;
              }
              if (partial.characters.length > 0) setCharacters(partial.characters);
              setCues(partial.cues);
              if (partial.cues[0]) {
                setSelectedCueId((prev) =>
                  prev && partial.cues.some((c) => c.id === prev)
                    ? prev
                    : partial.cues[0].id
                );
              }
            }
          );

        if (pipelineSignal?.aborted || currentVideoUrlRef.current !== entryVideoUrl) {
          return;
        }

        if (collectedCues.length > 0) {
          setCharacters(nextCharPool);
          setCues(collectedCues);
          setSelectedCueId(collectedCues[0].id);

          if (autoExtractOnUpload) {
            await handleBatchSynthesize(
              collectedCues,
              true,
              `⚡ ស្តាប់ & បំបែកបាន ${collectedCues.length} ឃ្លា (${nextCharPool.length} តួអង្គ) ក្នុង ${elapsedSec}s`,
              pipelineSignal
            );
          } else {
            setStatusNotice({
              type: "success",
              message: `⚡ ស្តាប់ & បំបែកបាន ${collectedCues.length} ឃ្លា ជាមួយតួអង្គ ${nextCharPool.length} នាក់ ក្នុង ${elapsedSec} វិនាទី!`,
            });
          }
        } else {
          setStatusNotice({
            type: "info",
            message: "មិនបានរកឃើញការសន្ទនាក្នុងឈុតសំឡេងនេះទេ (អាចមានតែភ្លេង ឬស្ងាត់)។",
          });
        }
      } else {
        // Text-only batch translate for current cues (SRT or sample lines)
        setStatusNotice({
          type: "info",
          message: "កំពុងបកប្រែអត្ថបទរឿងភាគចិនទៅជាភាសាខ្មែរដោយស្វ័យប្រវត្តិ...",
        });
        const data = await fetchJsonSafe<{
          translations?: Array<{
            id: string;
            khmerText: string;
            emotion?: DramaCue["emotion"];
            speakerGender?: "female" | "male";
            speakerAgeGroup?: SpeakerAgeGroup;
          }>;
        }>(
          "/api/drama/translate-lines",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              lines: cues.map((c) => ({
                id: c.id,
                speakerName: c.speakerName,
                chineseText: c.chineseText,
              })),
              dramaGenre: dramaGenreRef.current,
              speedMode: transcribeSpeedRef.current,
              generationEngine: generationEngineRef.current,
            }),
            signal: pipelineSignal,
          },
          { fallbackError: "ការបកប្រែបរាជ័យ" }
        );
        if (pipelineSignal?.aborted || currentVideoUrlRef.current !== entryVideoUrl) {
          return;
        }

        const map = new Map<
          string,
          {
            khmerText: string;
            emotion?: DramaCue["emotion"];
            speakerGender?: "female" | "male";
            speakerAgeGroup?: SpeakerAgeGroup;
          }
        >();
        for (const item of data.translations || []) {
          map.set(item.id, item);
        }

        const updatedCues = cues.map((c) => {
          const tr = map.get(c.id);
          if (!tr) return c;
          return {
            ...c,
            khmerText: tr.khmerText || c.khmerText,
            emotion: tr.emotion || c.emotion,
            speakerGender: tr.speakerGender || c.speakerGender,
            speakerAgeGroup: tr.speakerAgeGroup || c.speakerAgeGroup,
          };
        });
        setCues(updatedCues);

        if (autoExtractOnUpload) {
          await handleBatchSynthesize(
            updatedCues,
            true,
            `បានបកប្រែ ${updatedCues.length} ឃ្លា`,
            pipelineSignal
          );
        } else {
          setStatusNotice({
            type: "success",
            message: "បានបកប្រែឃ្លារឿងភាគចិនទាំងអស់ជាភាសាខ្មែររួចរាល់!",
          });
        }
      }
    } catch (err) {
      if (isAbortError(err) || pipelineSignal?.aborted) {
        return;
      }
      setStatusNotice({
        type: "error",
        message:
          err instanceof Error
            ? err.message
            : "មានបញ្ហាក្នុងការបកប្រែស្វ័យប្រវត្តិ",
      });
    } finally {
      if (ownedController && stagePipelineAbortRef.current === ownedController) {
        stagePipelineAbortRef.current = null;
      }
      setIsAutoPipelineRunning(false);
    }
  };

  // Single cue re-translate
  const handleRetranslateCue = async (cueId: string) => {
    const target = cues.find((c) => c.id === cueId);
    if (!target || !target.chineseText.trim()) return;
    setTranslatingCueId(cueId);
    try {
      const data = await fetchJsonSafe<{
        translations?: Array<{
          khmerText?: string;
          emotion?: DramaCue["emotion"];
        }>;
      }>(
        "/api/drama/translate-lines",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            lines: [
              {
                id: target.id,
                speakerName: target.speakerName,
                chineseText: target.chineseText,
              },
            ],
            dramaGenre: dramaGenreRef.current,
            speedMode: transcribeSpeedRef.current,
            generationEngine: generationEngineRef.current,
          }),
        },
        { fallbackError: "បកប្រែឃ្លាបរាជ័យ" }
      );
      const first = data.translations?.[0];
      if (first?.khmerText) {
        handleUpdateCue(cueId, {
          khmerText: first.khmerText,
          emotion: first.emotion || target.emotion,
        });
      }
    } catch (err) {
      setStatusNotice({
        type: "error",
        message: err instanceof Error ? err.message : "បកប្រែឃ្លាបរាជ័យ",
      });
    } finally {
      setTranslatingCueId(null);
    }
  };

  const buildSynthSignature = useCallback(
    (cue: DramaCue) =>
      `${(cue.khmerText || cue.chineseText).trim()}::${cue.voiceId}::${cue.emotion}::${
        cue.breathLevel
      }::${cue.preset}::${dubEngineRef.current}`,
    []
  );

  // Pure cue synthesizer returning updated cue object + invoking optional patch callback
  const synthesizeCueData = async (
    cue: DramaCue,
    onPatch?: (id: string, patch: Partial<DramaCue>) => void,
    signal?: AbortSignal
  ): Promise<{ cue: DramaCue; ok: boolean; cloned: boolean; aborted?: boolean }> => {
    if (signal?.aborted) {
      return { cue, ok: false, cloned: false, aborted: true };
    }
    const textToSpeak = (cue.khmerText || cue.chineseText).trim();
    if (!textToSpeak) return { cue, ok: true, cloned: true };

    const activeEngine = dubEngineRef.current;
    const voice =
      APSARA_VOICES.find((v) => v.id === cue.voiceId) || APSARA_VOICES[0];
    const presetConfig = VOICE_PRESETS[cue.preset] || VOICE_PRESETS.storyteller;
    const synthKey = buildSynthSignature(cue);

    onPatch?.(cue.id, { isSynthesizing: true, synthError: undefined });
    try {
      const data = await fetchJsonSafe<{
        audioBase64: string;
        mimeType?: string;
        durationSec?: number;
        engineUsed?: string;
      }>(
        "/api/dub/synthesize",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            text: textToSpeak,
            voiceName: voice.name,
            sampleUrl: voice.sampleUrl,
            refText: voice.refText,
            gender: voice.gender,
            ageGroup: voice.ageGroup,
            ageYears: voice.ageYears,
            emotion: cue.emotion,
            breathLevel: cue.breathLevel,
            preset: cue.preset,
            style: presetConfig.style,
            persona: voice.conversationalPersona,
            engine: activeEngine,
          }),
          signal,
        },
        { fallbackError: "ការបង្កើតសំឡេងបរាជ័យ" }
      );

      const dataUrl = `data:${data.mimeType || "audio/wav"};base64,${data.audioBase64}`;
      const patch: Partial<DramaCue> = {
        dubAudioBase64: data.audioBase64,
        dubAudioUrl: dataUrl,
        dubDurationSec: data.durationSec,
        dubEngineUsed: data.engineUsed,
        isSynthesizing: false,
        lastSynthKey: synthKey,
      };
      if (!signal?.aborted) {
        onPatch?.(cue.id, patch);
      }
      return {
        cue: { ...cue, ...patch },
        ok: true,
        cloned: String(data.engineUsed || "").includes("voxcpm2"),
      };
    } catch (err) {
      if (isAbortError(err) || signal?.aborted) {
        return { cue, ok: false, cloned: false, aborted: true };
      }
      const errPatch: Partial<DramaCue> = {
        isSynthesizing: false,
        synthError: err instanceof Error ? err.message : "បង្កើតសំឡេងបរាជ័យ",
      };
      onPatch?.(cue.id, errPatch);
      return { cue: { ...cue, ...errPatch }, ok: false, cloned: false };
    }
  };

  // Reusable lightning-fast SSE batch voice synthesis for a cue array
  const synthesizeCueList = async (
    sourceCues: DramaCue[],
    opts?: {
      forceAll?: boolean;
      onPatch?: (id: string, patch: Partial<DramaCue>) => void;
      onProgress?: (succeeded: number, total: number, isRetry?: boolean) => void;
      shouldStop?: () => boolean;
      signal?: AbortSignal;
    }
  ): Promise<{
    finalCues: DramaCue[];
    succeeded: number;
    total: number;
    clonedCount: number;
    aborted: boolean;
    elapsedSec: string;
  }> => {
    const startedAt = performance.now();
    if (sourceCues.length === 0) {
      return {
        finalCues: [],
        succeeded: 0,
        total: 0,
        clonedCount: 0,
        aborted: false,
        elapsedSec: "0.0",
      };
    }

    const isStopped = () => Boolean(opts?.signal?.aborted || opts?.shouldStop?.());

    const pending = opts?.forceAll
      ? sourceCues
      : sourceCues.filter(
          (c) => !c.dubAudioUrl || c.lastSynthKey !== buildSynthSignature(c)
        );
    const jobs = pending.length > 0 ? pending : sourceCues;
    const total = jobs.length;
    const updatedMap = new Map<string, DramaCue>(sourceCues.map((c) => [c.id, c]));

    const emptyJobs = jobs.filter(
      (c) => !(c.khmerText || c.chineseText).trim()
    );
    const speakableJobs = jobs.filter((c) =>
      Boolean((c.khmerText || c.chineseText).trim())
    );

    let succeeded = emptyJobs.length;
    let clonedCount = emptyJobs.length;

    if (speakableJobs.length === 0) {
      const elapsedSec = ((performance.now() - startedAt) / 1000).toFixed(1);
      return {
        finalCues: sourceCues,
        succeeded,
        total,
        clonedCount,
        aborted: false,
        elapsedSec,
      };
    }

    if (isStopped()) {
      return {
        finalCues: sourceCues,
        succeeded: 0,
        total,
        clonedCount: 0,
        aborted: true,
        elapsedSec: "0.0",
      };
    }

    const activeEngine = dubEngineRef.current;
    const jobMap = new Map<string, DramaCue>(speakableJobs.map((c) => [c.id, c]));
    const completedIds = new Set<string>();
    const failedErrorMap = new Map<string, string>();

    for (const job of speakableJobs) {
      opts?.onPatch?.(job.id, { isSynthesizing: true, synthError: undefined });
    }
    opts?.onProgress?.(succeeded, total, false);

    const payloadJobs = speakableJobs.map((cue) => {
      const voice =
        APSARA_VOICES.find((v) => v.id === cue.voiceId) || APSARA_VOICES[0];
      const presetConfig = VOICE_PRESETS[cue.preset] || VOICE_PRESETS.storyteller;
      return {
        id: cue.id,
        text: (cue.khmerText || cue.chineseText).trim(),
        voiceName: voice.name,
        sampleUrl: voice.sampleUrl,
        refText: voice.refText,
        gender: voice.gender,
        ageGroup: voice.ageGroup,
        ageYears: voice.ageYears,
        emotion: cue.emotion,
        breathLevel: cue.breathLevel,
        preset: cue.preset,
        style: presetConfig.style,
        persona: voice.conversationalPersona,
        engine: activeEngine,
      };
    });

    const streamController = new AbortController();
    const onParentAbort = () => streamController.abort();
    opts?.signal?.addEventListener("abort", onParentAbort, { once: true });
    const stopPoll = window.setInterval(() => {
      if (isStopped()) {
        streamController.abort();
      }
    }, 200);

    let sseTransportFailed = false;
    try {
      await postSseStream<Record<string, unknown>>(
        "/api/dub/synthesize-batch-stream",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            jobs: payloadJobs,
            engine: activeEngine,
          }),
          signal: streamController.signal,
        },
        (eventName, payload) => {
          if (isStopped()) {
            streamController.abort();
            return;
          }
          if (eventName === "cue" && payload && typeof payload === "object") {
            const cueId = String(payload.id || "");
            const audioBase64 =
              typeof payload.audioBase64 === "string" ? payload.audioBase64 : "";
            const cue = jobMap.get(cueId);
            if (!cue || !audioBase64 || completedIds.has(cueId)) return;

            completedIds.add(cueId);
            failedErrorMap.delete(cueId);
            const mimeType =
              typeof payload.mimeType === "string" && payload.mimeType
                ? payload.mimeType
                : "audio/wav";
            const durationSec =
              typeof payload.durationSec === "number"
                ? payload.durationSec
                : undefined;
            const engineUsed =
              typeof payload.engineUsed === "string"
                ? payload.engineUsed
                : undefined;
            const synthKey = buildSynthSignature(cue);
            const dataUrl = `data:${mimeType};base64,${audioBase64}`;
            const patch: Partial<DramaCue> = {
              dubAudioBase64: audioBase64,
              dubAudioUrl: dataUrl,
              dubDurationSec: durationSec,
              dubEngineUsed: engineUsed,
              isSynthesizing: false,
              synthError: undefined,
              lastSynthKey: synthKey,
            };
            updatedMap.set(cue.id, { ...cue, ...patch });
            opts?.onPatch?.(cue.id, patch);
            succeeded++;
            if (String(engineUsed || "").includes("voxcpm2")) {
              clonedCount++;
            }
            opts?.onProgress?.(succeeded, total, false);
          } else if (
            eventName === "cue_error" &&
            payload &&
            typeof payload === "object"
          ) {
            const cueId = String(payload.id || "");
            if (!cueId || completedIds.has(cueId)) return;
            const errMsg =
              typeof payload.error === "string" && payload.error
                ? payload.error
                : "បង្កើតសំឡេងបរាជ័យ";
            failedErrorMap.set(cueId, errMsg);
          }
        },
        { fallbackError: "ការបង្កើតសំឡេងបរាជ័យ" }
      );
    } catch (err) {
      if (!isAbortError(err) && !isStopped()) {
        sseTransportFailed = true;
      }
    } finally {
      window.clearInterval(stopPoll);
      opts?.signal?.removeEventListener("abort", onParentAbort);
    }

    // Parallel fallback for any unsynthesized cues if SSE dropped before delivering them
    if (sseTransportFailed && !isStopped()) {
      const remaining = speakableJobs.filter(
        (j) => !completedIds.has(j.id) && !failedErrorMap.has(j.id)
      );
      if (remaining.length > 0) {
        const fbConcurrency =
          activeEngine === "edge"
            ? Math.min(8, remaining.length)
            : Math.min(5, remaining.length);
        let fbIdx = 0;
        const fbWorker = async () => {
          while (fbIdx < remaining.length && !isStopped()) {
            const job = remaining[fbIdx++];
            const res = await synthesizeCueData(job, opts?.onPatch, opts?.signal);
            if (res.aborted || isStopped()) break;
            updatedMap.set(job.id, res.cue);
            if (res.ok) {
              completedIds.add(job.id);
              succeeded++;
              if (res.cloned) clonedCount++;
              opts?.onProgress?.(succeeded, total, false);
            } else {
              failedErrorMap.set(
                job.id,
                res.cue.synthError || "បង្កើតសំឡេងបរាជ័យ"
              );
            }
          }
        };
        await Promise.all(Array.from({ length: fbConcurrency }, () => fbWorker()));
      }
    }

    // Fast parallel retry pass for transient failures
    const retryList = speakableJobs.filter((j) => !completedIds.has(j.id));
    if (retryList.length > 0 && !isStopped()) {
      await new Promise((r) => setTimeout(r, 600));
      if (!isStopped()) {
        opts?.onProgress?.(succeeded, total, true);
        const retryConcurrency =
          activeEngine === "edge"
            ? Math.min(6, retryList.length)
            : Math.min(3, retryList.length);
        let retryIdx = 0;
        const retryWorker = async () => {
          while (retryIdx < retryList.length && !isStopped()) {
            const job = retryList[retryIdx++];
            const res = await synthesizeCueData(job, opts?.onPatch, opts?.signal);
            if (res.aborted || isStopped()) break;
            updatedMap.set(job.id, res.cue);
            if (res.ok) {
              completedIds.add(job.id);
              failedErrorMap.delete(job.id);
              succeeded++;
              if (res.cloned) clonedCount++;
              opts?.onProgress?.(succeeded, total, true);
            } else {
              failedErrorMap.set(
                job.id,
                res.cue.synthError || "បង្កើតសំឡេងបរាជ័យ"
              );
            }
          }
        };
        await Promise.all(Array.from({ length: retryConcurrency }, () => retryWorker()));
      }
    }

    // Clear spinning state for any uncompleted cues
    for (const job of speakableJobs) {
      if (!completedIds.has(job.id)) {
        const errMsg = isStopped()
          ? undefined
          : failedErrorMap.get(job.id) || "បង្កើតសំឡេងបរាជ័យ";
        const patch: Partial<DramaCue> = {
          isSynthesizing: false,
          ...(errMsg ? { synthError: errMsg } : {}),
        };
        updatedMap.set(job.id, { ...(updatedMap.get(job.id) || job), ...patch });
        if (!opts?.signal?.aborted) {
          opts?.onPatch?.(job.id, patch);
        }
      }
    }

    const elapsedSec = ((performance.now() - startedAt) / 1000).toFixed(1);
    return {
      finalCues: sourceCues.map((c) => updatedMap.get(c.id) || c),
      succeeded,
      total,
      clonedCount,
      aborted: isStopped(),
      elapsedSec,
    };
  };

  // Synthesize Khmer dub audio for one cue via real ApsaraVox 47-voice VoxCPM2 Clone (with Neural fallback)
  const synthesizeCue = async (
    cue: DramaCue
  ): Promise<{ ok: boolean; cloned: boolean }> => {
    const res = await synthesizeCueData(cue, handleUpdateCue);
    return { ok: res.ok, cloned: res.cloned };
  };

  const handleSynthesizeCueById = (id: string) => {
    const cue = cues.find((c) => c.id === id);
    if (cue) void synthesizeCue(cue);
  };

  // Headless Auto-Render FHD (1080p) Turbo MP4 with smart anti-overlap timeline arrangement
  const runAutoRenderFhdForStage = async (
    synthesizedCues: DramaCue[],
    prefixMessage?: string,
    externalSignal?: AbortSignal
  ) => {
    if (externalSignal?.aborted) return;
    const entryVideoUrl = currentVideoUrlRef.current;
    const snapBefore = stageSnapshotRef.current;
    const arranged = resolveAllCueOverlaps(synthesizedCues, snapBefore.duration, {
      gapSec: 0.08,
      fitToDubDuration: true,
    });
    setCues(arranged.cues);
    if (arranged.maxEndSec > snapBefore.duration) {
      setDuration(arranged.maxEndSec);
    }
    if (activeBatchIdRef.current) {
      const activeId = activeBatchIdRef.current;
      updateBatchItems((prev) =>
        prev.map((it) =>
          it.id === activeId
            ? {
                ...it,
                cues: arranged.cues,
                durationSec: arranged.maxEndSec,
                phraseCount: arranged.cues.length,
                voicedCount: arranged.cues.filter((c) => Boolean(c.dubAudioUrl)).length,
              }
            : it
        )
      );
    }

    if (pendingVocalRemovalRef.current) {
      setStatusNotice({
        type: "info",
        message: "កំពុងបញ្ចប់ការដកសំឡេងនិយាយ (ភ្លេងសុទ្ធ) មុនពេល Render FHD Turbo MP4...",
      });
      await pendingVocalRemovalRef.current.catch(() => null);
    }
    if (externalSignal?.aborted || currentVideoUrlRef.current !== entryVideoUrl) return;

    const snap = stageSnapshotRef.current;
    const controller = new AbortController();
    autoRenderAbortRef.current?.abort();
    autoRenderAbortRef.current = controller;
    const onExternalAbort = () => controller.abort();
    externalSignal?.addEventListener("abort", onExternalAbort, { once: true });

    setIsAutoRenderingFhd(true);
    setAutoRenderProgress(0);
    setStatusNotice({
      type: "info",
      message: `${
        prefixMessage ? `${prefixMessage} · ` : ""
      }បានតម្រៀបឃ្លាកុំឱ្យជាន់គ្នា — ⚡ កំពុង Render FHD (1080p) Turbo MP4 ល្បឿនរន្ទះបាញ់ (0%)...`,
    });

    try {
      const filenamePrefix = snap.mediaFile
        ? snap.mediaFile.name.replace(/\.[^.]+$/, "")
        : "apsaradub";
      const result = await renderVideoToMp4({
        cues: arranged.cues,
        duration: arranged.maxEndSec,
        videoUrl: currentVideoUrlRef.current,
        bgmAudioUrl: snap.bgmAudioUrl,
        useBgmOnly: snap.useBgmOnly,
        sampleSlides: SAMPLE_SCENE_SLIDES,
        showBilingual: snap.showBilingual,
        subtitleTransform: snap.subtitleTransform,
        subtitleBg: snap.subtitleBg,
        subtitleStyle: snap.subtitleStyle,
        waveformPeaks: snap.waveformPeaks,
        peaksPerSec: snap.peaksPerSec,
        originalVolume: snap.originalVolume,
        dubVolume: snap.dubVolume,
        platformFormat: snap.platformFormat,
        resolutionTier: "fhd",
        videoFitMode: snap.videoFitMode,
        sourceVideoSize: snap.sourceVideoSize,
        logoConfig: snap.logoConfig,
        adBannerConfig: snap.adBannerConfig,
        textMaskConfig: snap.textMaskConfig,
        renderSpeed: "turbo",
        filenamePrefix,
        signal: controller.signal,
        onProgress: (pct) => {
          if (controller.signal.aborted) return;
          setAutoRenderProgress(pct);
          setStatusNotice({
            type: "info",
            message: `⚡ កំពុង Render FHD (1080p) Turbo MP4 ល្បឿនរន្ទះបាញ់ (${pct}%)...`,
          });
        },
        onStatus: (msg) => {
          if (controller.signal.aborted) return;
          setStatusNotice({ type: "info", message: msg });
        },
      });

      if (controller.signal.aborted || currentVideoUrlRef.current !== entryVideoUrl) return;
      const saved = await saveDownloadFile(result.blob, result.filename);
      cleanupServerTempFiles();

      const savedDestinationText =
        saved.method === "folder"
          ? ` ចូលក្នុង Folder «${saved.folderLabel}»`
          : "";

      if (autoCleanupAfterDownloadRef.current) {
        const cleanedNotice = {
          type: "success" as const,
          message: `${
            prefixMessage ? `${prefixMessage} — ` : ""
          }⚡ បានរក្សាទុក «${saved.filename}»${savedDestinationText} (${result.width}×${result.height}) ក្នុង ${result.elapsedSec}s និងបានលុបឯកសារបណ្តោះអាសន្នចោលរួចរាល់!`,
        };
        if (activeBatchIdRef.current) {
          cleanupBatchItemFilesAfterDownload(activeBatchIdRef.current, saved.filename);
        } else {
          resetStageToDefault(cleanedNotice);
        }
        setStatusNotice(cleanedNotice);
        return;
      }

      if (activeBatchIdRef.current) {
        const activeId = activeBatchIdRef.current;
        const cachedUrl = URL.createObjectURL(result.blob);
        updateBatchItems((prev) =>
          prev.map((it) => {
            if (it.id !== activeId) return it;
            if (it.renderedMp4Url?.startsWith("blob:")) {
              URL.revokeObjectURL(it.renderedMp4Url);
            }
            return {
              ...it,
              renderedMp4Url: cachedUrl,
              renderedFilename: saved.filename,
            };
          })
        );
      }

      setStatusNotice({
        type: "success",
        message: `${
          prefixMessage ? `${prefixMessage} — ` : ""
        }⚡ បានតម្រៀបឃ្លា និង Render FHD Turbo MP4 (${result.width}×${result.height}) រួចរាល់ក្នុង ${result.elapsedSec} វិនាទី — បានរក្សាទុក «${saved.filename}»${savedDestinationText} ដោយស្វ័យប្រវត្តិ!`,
      });
    } catch (err) {
      if (isAbortError(err) || controller.signal.aborted) {
        if (currentVideoUrlRef.current === entryVideoUrl) {
          setStatusNotice({
            type: "info",
            message:
              "បានបោះបង់ការ Render FHD Turbo MP4 ស្វ័យប្រវត្តិ (សំឡេង ApsaraVox និង Timeline ត្រូវបានរក្សាទុក)។",
          });
        }
      } else {
        setStatusNotice({
          type: "error",
          message:
            err instanceof Error
              ? `Render FHD ស្វ័យប្រវត្តិមានបញ្ហា៖ ${err.message}`
              : "បរាជ័យក្នុងការ Render FHD Turbo MP4 ស្វ័យប្រវត្តិ",
        });
      }
    } finally {
      externalSignal?.removeEventListener("abort", onExternalAbort);
      if (autoRenderAbortRef.current === controller) {
        autoRenderAbortRef.current = null;
      }
      setIsAutoRenderingFhd(false);
    }
  };

  const handleBatchSynthesize = async (
    targetCues?: DramaCue[],
    forceAll = false,
    prefixMessage?: string,
    externalSignal?: AbortSignal
  ) => {
    const sourceCues = Array.isArray(targetCues) ? targetCues : cues;
    if (sourceCues.length === 0) return;

    const ownedController = externalSignal ? null : new AbortController();
    if (ownedController) {
      stagePipelineAbortRef.current?.abort();
      stagePipelineAbortRef.current = ownedController;
    }
    const synthSignal = externalSignal ?? ownedController?.signal;
    const entryVideoUrl = currentVideoUrlRef.current;

    setIsBatchSynthesizing(true);
    setStatusNotice({
      type: "info",
      message: `${
        prefixMessage ? `${prefixMessage} · ` : ""
      }⚡ កំពុងបង្កើតសំឡេង ApsaraVox ល្បឿនរន្ទះបាញ់ (0/${sourceCues.length})...`,
    });

    try {
      const { finalCues, succeeded, total, clonedCount, aborted, elapsedSec } =
        await synthesizeCueList(sourceCues, {
          forceAll,
          signal: synthSignal,
          onPatch: handleUpdateCue,
          onProgress: (done, jobTotal, isRetry) => {
            if (synthSignal?.aborted) return;
            setStatusNotice({
              type: "info",
              message: isRetry
                ? `⚡ កំពុងព្យាយាមបង្កើតឃ្លាដែលនៅសល់ឡើងវិញ (${done}/${jobTotal})...`
                : `${
                    prefixMessage ? `${prefixMessage} · ` : ""
                  }⚡ កំពុងបង្កើតសំឡេង ApsaraVox (${done}/${jobTotal})...`,
            });
          },
        });

      setIsBatchSynthesizing(false);

      if (aborted || synthSignal?.aborted || currentVideoUrlRef.current !== entryVideoUrl) {
        return;
      }

      if (succeeded > 0 && autoRenderFhdOnDubRef.current) {
        await runAutoRenderFhdForStage(finalCues, prefixMessage, synthSignal);
        return;
      }

      if (succeeded === total) {
        const usedFallback =
          dubEngineRef.current !== "edge" &&
          dubEngineRef.current !== "gemini" &&
          clonedCount < succeeded;
        const engineLabel =
          dubEngineRef.current === "gemini"
            ? "Gemini TTS"
            : "ApsaraVox";
        setStatusNotice({
          type: usedFallback ? "info" : "success",
          message: usedFallback
            ? `⚡ បានបង្កើតសំឡេង ${succeeded} ឃ្លាក្នុង ${elapsedSec}s (សំឡេង Clone VoxCPM2 ${clonedCount}/${succeeded} · នៅសល់ប្រើ Neural ខ្មែរដោយសារកូតា ZeroGPU បណ្តោះអាសន្ន)។`
            : `${
                prefixMessage ? `${prefixMessage} — ` : ""
              }⚡ បានបង្កើតសំឡេងតួអង្គ ${engineLabel} ទាំង ${succeeded} ឃ្លាក្នុង ${elapsedSec} វិនាទី! ចុច Play ដើម្បីទស្សនា។`,
        });
      } else if (succeeded > 0) {
        setStatusNotice({
          type: "info",
          message: `⚡ បង្កើតសំឡេងបាន ${succeeded}/${total} ឃ្លាក្នុង ${elapsedSec}s។ សូមចុច «⚡ បង្កើតសំឡេង ApsaraVox» ម្តងទៀតដើម្បីបំពេញឃ្លាដែលនៅសល់។`,
        });
      } else {
        setStatusNotice({
          type: "error",
          message: "មិនអាចបង្កើតសំឡេង ApsaraVox បានទេ — សូមពិនិត្យការតភ្ជាប់បណ្តាញ ហើយព្យាយាមម្តងទៀត។",
        });
      }
    } finally {
      if (ownedController && stagePipelineAbortRef.current === ownedController) {
        stagePipelineAbortRef.current = null;
      }
      setIsBatchSynthesizing(false);
    }
  };

  // Save current Stage edits back into the active Batch item before switching episodes
  const saveCurrentStageToActiveBatch = useCallback(() => {
    const curId = activeBatchIdRef.current;
    if (!curId) return;
    const snap = stageSnapshotRef.current;
    updateBatchItems((prev) =>
      prev.map((it) => {
        if (it.id !== curId) return it;
        if (it.isCleanedUp || it.status === "rendering") return it;
        const voicedCount = snap.cues.filter((c) => Boolean(c.dubAudioUrl)).length;
        return {
          ...it,
          cues: snap.cues,
          characters: snap.characters,
          bgmAudioUrl: snap.bgmAudioUrl,
          useBgmOnly: snap.useBgmOnly,
          durationSec: snap.duration,
          analysis: snap.mediaAnalysis,
          sourceVideoSize: snap.sourceVideoSize,
          phraseCount: snap.cues.length,
          voicedCount,
        };
      })
    );
  }, [updateBatchItems]);

  const loadBatchItemOntoStage = useCallback(
    (item: BatchVideoItem) => {
      if (item.isCleanedUp || !item.videoUrl) return;
      if (activeBatchIdRef.current === item.id) return;
      if (activeBatchIdRef.current) {
        saveCurrentStageToActiveBatch();
      }
      setActiveBatchIdSynced(item.id);
      setIsPlaying(false);
      setCurrentTime(0);
      setMediaFile(item.file);
      currentVideoUrlRef.current = item.videoUrl;
      setVideoUrl(item.videoUrl);
      setBgmAudioUrl(item.bgmAudioUrl);
      setUseBgmOnly(item.useBgmOnly);
      setMediaAnalysis(item.analysis);
      setSourceVideoSize(item.sourceVideoSize);
      setDuration(Math.max(5, item.durationSec || item.analysis?.durationSec || 30));
      setCharacters(
        item.characters.length > 0 ? item.characters : INITIAL_CHARACTERS
      );
      setCues(item.cues);
      setSelectedCueId(item.cues[0]?.id ?? null);
    },
    [saveCurrentStageToActiveBatch, setActiveBatchIdSynced]
  );

  const processSingleBatchItem = async (itemId: string) => {
    const getItem = () =>
      batchItemsRef.current.find((it) => it.id === itemId) || null;
    const initialItem = getItem();
    if (!initialItem || !initialItem.file || cancelledBatchIdsRef.current.has(itemId)) return;

    const itemController = new AbortController();
    batchItemAbortMapRef.current.set(itemId, itemController);
    const isItemCancelled = () =>
      cancelledBatchIdsRef.current.has(itemId) || itemController.signal.aborted;

    const patchItem = (patch: Partial<BatchVideoItem>) => {
      if (isItemCancelled()) return;
      updateBatchItems((prev) =>
        prev.map((it) => (it.id === itemId ? { ...it, ...patch } : it))
      );
    };

    // Show the active processing episode on Stage unless user is playing another video
    if (!isPlayingRef.current || activeBatchIdRef.current === itemId) {
      loadBatchItemOntoStage(initialItem);
    }

    try {
      // 1) Decode audio & extract waveform/chunks
      patchItem({
        status: "analyzing",
        stepLabel: "កំពុងវិភាគរលកសំឡេង...",
        progressPct: 8,
        errorMessage: undefined,
      });
      setStatusNotice({
        type: "info",
        message: `Batch: កំពុងវិភាគសំឡេង «${initialItem.title}»...`,
      });

      const sourceFile = initialItem.file;
      if (!sourceFile) return;

      const analysis =
        initialItem.analysis || (await analyzeMediaAudio(sourceFile));
      if (isItemCancelled()) return;
      const dur = Math.max(5, analysis.durationSec);
      patchItem({ analysis, durationSec: dur, progressPct: 16 });
      if (activeBatchIdRef.current === itemId) {
        setMediaAnalysis(analysis);
        setDuration(dur);
      }
      if (batchStopRequestedRef.current) {
        patchItem({ status: "queued", stepLabel: "ផ្អាកបណ្តោះអាសន្ន", progressPct: 0 });
        return;
      }

      // 2) Optional clean vocal removal
      if (batchAutoRemoveVocals && !initialItem.bgmAudioUrl) {
        patchItem({
          status: "removing_vocals",
          stepLabel: "កំពុងដកសំឡេងនិយាយ (ភ្លេងសុទ្ធ)...",
          progressPct: 22,
        });
        const { bgmUrl } = await requestVocalRemovalForFile(
          sourceFile,
          itemController.signal
        );
        if (isItemCancelled()) {
          if (bgmUrl.startsWith("blob:")) URL.revokeObjectURL(bgmUrl);
          return;
        }
        patchItem({ bgmAudioUrl: bgmUrl, useBgmOnly: true, progressPct: 28 });
        if (activeBatchIdRef.current === itemId) {
          setBgmAudioUrl(bgmUrl);
          setUseBgmOnly(true);
          setOriginalVolume((v) => (v < 0.35 ? 0.55 : v));
        }
        if (batchStopRequestedRef.current) {
          patchItem({ status: "queued", stepLabel: "ផ្អាកបណ្តោះអាសន្ន", progressPct: 0 });
          return;
        }
      }

      // 3) Listen, split phrases, classify speakers & translate to Khmer
      let extractedCues: DramaCue[] = [];
      let extractedChars: CharacterProfile[] = [];
      if (analysis.chunks.length > 0) {
        patchItem({
          status: "transcribing",
          stepLabel: `⚡ ស្តាប់ & បំបែកឃ្លា (0/${analysis.chunks.length})`,
          progressPct: 30,
        });
        setStatusNotice({
          type: "info",
          message: `Batch «${initialItem.title}»: ⚡ កំពុងស្តាប់ & បំបែកឃ្លាល្បឿនរន្ទះបាញ់ (0/${analysis.chunks.length})...`,
        });

        const res = await transcribeAndTranslateAnalysis(
          analysis,
          (completed, total, phrases) => {
            if (isItemCancelled()) return;
            const pct = 30 + Math.round((completed / Math.max(1, total)) * 28);
            patchItem({
              stepLabel: `⚡ ស្តាប់ & បំបែកឃ្លា (${completed}/${total} · ${phrases} ឃ្លា)`,
              progressPct: pct,
              phraseCount: phrases,
            });
            setStatusNotice({
              type: "info",
              message: `Batch «${initialItem.title}»: ⚡ ស្តាប់ & បំបែកឃ្លា (${completed}/${total} · ${phrases} ឃ្លា)...`,
            });
          },
          itemController.signal,
          (partial) => {
            if (isItemCancelled() || activeBatchIdRef.current !== itemId) return;
            if (partial.characters.length > 0) setCharacters(partial.characters);
            setCues(partial.cues);
          }
        );
        if (isItemCancelled()) return;
        extractedCues = res.cues;
        extractedChars = res.characters;
      }

      patchItem({
        cues: extractedCues,
        characters: extractedChars,
        phraseCount: extractedCues.length,
        voicedCount: 0,
        progressPct: extractedCues.length === 0 ? 100 : 60,
      });

      if (activeBatchIdRef.current === itemId && !isItemCancelled()) {
        if (extractedChars.length > 0) setCharacters(extractedChars);
        setCues(extractedCues);
        setSelectedCueId(extractedCues[0]?.id ?? null);
      }

      if (extractedCues.length === 0) {
        patchItem({
          status: "done",
          stepLabel: "គ្មានការសន្ទនា (0 ឃ្លា)",
          progressPct: 100,
        });
        return;
      }

      if (isItemCancelled()) return;
      if (batchStopRequestedRef.current) {
        patchItem({ status: "queued", stepLabel: "ផ្អាកបណ្តោះអាសន្ន", progressPct: 58 });
        return;
      }

      // 4) Auto-Synthesize ApsaraVox voices for all extracted cues (Lightning SSE batch)
      patchItem({
        status: "synthesizing",
        stepLabel: `⚡ បង្កើតសំឡេង ApsaraVox (0/${extractedCues.length})`,
        progressPct: 62,
      });
      setStatusNotice({
        type: "info",
        message: `Batch «${initialItem.title}»: ⚡ កំពុងបង្កើតសំឡេង ApsaraVox ល្បឿនរន្ទះបាញ់ (0/${extractedCues.length})...`,
      });

      const onBatchCuePatch = (cueId: string, patch: Partial<DramaCue>) => {
        if (isItemCancelled()) return;
        updateBatchItems((prev) =>
          prev.map((it) => {
            if (it.id !== itemId) return it;
            const nextCues = it.cues.map((c) =>
              c.id === cueId ? { ...c, ...patch } : c
            );
            return {
              ...it,
              cues: nextCues,
              voicedCount: nextCues.filter((c) => Boolean(c.dubAudioUrl)).length,
            };
          })
        );
        if (activeBatchIdRef.current === itemId) {
          setCues((prev) =>
            prev.map((c) => (c.id === cueId ? { ...c, ...patch } : c))
          );
        }
      };

      const synthRes = await synthesizeCueList(extractedCues, {
        forceAll: true,
        signal: itemController.signal,
        onPatch: onBatchCuePatch,
        shouldStop: () => batchStopRequestedRef.current || isItemCancelled(),
        onProgress: (done, total, isRetry) => {
          if (isItemCancelled()) return;
          const pct = 62 + Math.round((done / Math.max(1, total)) * 18);
          patchItem({
            stepLabel: isRetry
              ? `⚡ ព្យាយាមបំពេញសំឡេង (${done}/${total})`
              : `⚡ បង្កើតសំឡេង ApsaraVox (${done}/${total})`,
            progressPct: pct,
            voicedCount: done,
          });
          setStatusNotice({
            type: "info",
            message: `Batch «${initialItem.title}»: ⚡ កំពុងបង្កើតសំឡេង ApsaraVox (${done}/${total})...`,
          });
        },
      });

      if (isItemCancelled()) return;
      if (batchStopRequestedRef.current) {
        patchItem({
          status: "queued",
          cues: synthRes.finalCues,
          voicedCount: synthRes.succeeded,
          stepLabel: `ផ្អាក (${synthRes.succeeded}/${synthRes.total} សំឡេង)`,
        });
        return;
      }

      if (batchAutoRenderFhdRef.current && synthRes.succeeded > 0) {
        const arranged = resolveAllCueOverlaps(synthRes.finalCues, dur, {
          gapSec: 0.08,
          fitToDubDuration: true,
        });
        const waitingForPrevRender =
          batchRenderRunningRef.current || batchRenderQueueRef.current.length > 0;
        patchItem({
          status: "rendering",
          cues: arranged.cues,
          durationSec: arranged.maxEndSec,
          phraseCount: arranged.cues.length,
          voicedCount: synthRes.succeeded,
          progressPct: 80,
          stepLabel: waitingForPrevRender
            ? "រង់ចាំ Render FHD Turbo MP4 (ផ្ទៃខាងក្រោយ)"
            : "⚡ Render FHD Turbo MP4 (0%)",
        });
        if (activeBatchIdRef.current === itemId && !isItemCancelled()) {
          setCues(arranged.cues);
          if (arranged.maxEndSec > dur) setDuration(arranged.maxEndSec);
        }

        // Enqueue background render and return immediately so next video starts generation right away
        enqueueBatchItemRender({
          itemId,
          arrangedCues: arranged.cues,
          durationSec: arranged.maxEndSec,
          succeededCount: synthRes.succeeded,
          waveformPeaks: analysis.waveformPeaks,
          peaksPerSec: analysis.peaksPerSec,
        });
        return;
      }

      patchItem({
        status: "done",
        cues: synthRes.finalCues,
        phraseCount: synthRes.finalCues.length,
        voicedCount: synthRes.succeeded,
        progressPct: 100,
        stepLabel: `រួចរាល់ · ${synthRes.succeeded}/${synthRes.finalCues.length} សំឡេង`,
      });
      if (activeBatchIdRef.current === itemId && !isItemCancelled()) {
        setCues(synthRes.finalCues);
      }
    } catch (err) {
      if (isItemCancelled() || isAbortError(err)) {
        if (!isItemCancelled() && batchStopRequestedRef.current) {
          patchItem({ status: "queued", stepLabel: "ផ្អាកបណ្តោះអាសន្ន" });
        }
        return;
      }
      patchItem({
        status: "error",
        stepLabel: "មានបញ្ហា",
        errorMessage:
          err instanceof Error ? err.message : "បរាជ័យក្នុងការដំណើរការភាគនេះ",
      });
    } finally {
      if (batchItemAbortMapRef.current.get(itemId) === itemController) {
        batchItemAbortMapRef.current.delete(itemId);
      }
      if (batchAbortRef.current === itemController) {
        batchAbortRef.current = null;
      }
    }
  };

  const runBatchRenderQueue = async () => {
    if (batchRenderRunningRef.current) return;
    batchRenderRunningRef.current = true;
    syncIsBatchRunning();

    try {
      while (!batchStopRequestedRef.current) {
        const job = batchRenderQueueRef.current.shift();
        if (!job) break;
        if (cancelledBatchIdsRef.current.has(job.itemId)) continue;

        const currentItem = batchItemsRef.current.find(
          (it) => it.id === job.itemId
        );
        if (!currentItem || !currentItem.videoUrl || currentItem.isCleanedUp) {
          continue;
        }

        const renderController = new AbortController();
        batchRenderAbortMapRef.current.set(job.itemId, renderController);
        batchAbortRef.current = renderController;

        const isCancelled = () =>
          cancelledBatchIdsRef.current.has(job.itemId) ||
          renderController.signal.aborted;

        const patchRenderItem = (patch: Partial<BatchVideoItem>) => {
          if (cancelledBatchIdsRef.current.has(job.itemId)) return;
          updateBatchItems((prev) =>
            prev.map((it) => (it.id === job.itemId ? { ...it, ...patch } : it))
          );
        };

        patchRenderItem({
          status: "rendering",
          progressPct: 80,
          stepLabel: "⚡ Render FHD Turbo MP4 (0%)",
        });

        try {
          const snap = stageSnapshotRef.current;
          const renderRes = await renderVideoToMp4({
            cues: job.arrangedCues,
            duration: job.durationSec,
            videoUrl: currentItem.videoUrl,
            bgmAudioUrl: currentItem.bgmAudioUrl,
            useBgmOnly: currentItem.useBgmOnly,
            sampleSlides: SAMPLE_SCENE_SLIDES,
            showBilingual: snap.showBilingual,
            subtitleTransform: snap.subtitleTransform,
            subtitleBg: snap.subtitleBg,
            subtitleStyle: snap.subtitleStyle,
            waveformPeaks: job.waveformPeaks,
            peaksPerSec: job.peaksPerSec,
            originalVolume: snap.originalVolume,
            dubVolume: snap.dubVolume,
            platformFormat: snap.platformFormat,
            resolutionTier: "fhd",
            videoFitMode: snap.videoFitMode,
            sourceVideoSize: currentItem.sourceVideoSize,
            logoConfig: snap.logoConfig,
            adBannerConfig: snap.adBannerConfig,
            textMaskConfig: snap.textMaskConfig,
            renderSpeed: "turbo",
            filenamePrefix: currentItem.title,
            signal: renderController.signal,
            onProgress: (pct) => {
              if (isCancelled()) return;
              const overallPct = 80 + Math.round(pct * 0.19);
              patchRenderItem({
                progressPct: overallPct,
                stepLabel: `⚡ Render FHD Turbo MP4 (${pct}%)`,
              });
              if (!batchRunningRef.current) {
                setStatusNotice({
                  type: "info",
                  message: `Batch «${currentItem.title}»: ⚡ កំពុង Render FHD Turbo MP4 នៅផ្ទៃខាងក្រោយ (${pct}%)...`,
                });
              }
            },
          });

          if (isCancelled()) continue;
          const savedRender = await saveDownloadFile(
            renderRes.blob,
            renderRes.filename
          );
          cleanupServerTempFiles();

          if (autoCleanupAfterDownloadRef.current) {
            cleanupBatchItemFilesAfterDownload(
              job.itemId,
              savedRender.filename,
              job.arrangedCues,
              job.durationSec,
              job.succeededCount
            );
          } else {
            const latestItem = batchItemsRef.current.find(
              (it) => it.id === job.itemId
            );
            if (latestItem?.renderedMp4Url?.startsWith("blob:")) {
              URL.revokeObjectURL(latestItem.renderedMp4Url);
            }
            const mp4Url = URL.createObjectURL(renderRes.blob);
            patchRenderItem({
              status: "done",
              cues: job.arrangedCues,
              durationSec: job.durationSec,
              phraseCount: job.arrangedCues.length,
              voicedCount: job.succeededCount,
              renderedMp4Url: mp4Url,
              renderedFilename: savedRender.filename,
              progressPct: 100,
              stepLabel:
                savedRender.method === "folder"
                  ? `⚡ រក្សាទុកចូល «${savedRender.folderLabel}» (${renderRes.elapsedSec}s)`
                  : `⚡ រួចរាល់ (${renderRes.elapsedSec}s) · FHD ${renderRes.width}×${renderRes.height} MP4`,
            });
            if (activeBatchIdRef.current === job.itemId) {
              setCues(job.arrangedCues);
            }
          }
        } catch (renderErr) {
          if (cancelledBatchIdsRef.current.has(job.itemId)) continue;
          if (isAbortError(renderErr) || batchStopRequestedRef.current) {
            patchRenderItem({
              status: "done",
              cues: job.arrangedCues,
              durationSec: job.durationSec,
              phraseCount: job.arrangedCues.length,
              voicedCount: job.succeededCount,
              progressPct: 100,
              stepLabel: `បង្កើតសំឡេងរួច (${job.succeededCount}/${job.arrangedCues.length}) · ផ្អាក Render`,
            });
          } else {
            patchRenderItem({
              status: "error",
              stepLabel: "Render មានបញ្ហា",
              errorMessage:
                renderErr instanceof Error
                  ? renderErr.message
                  : "បរាជ័យក្នុងការ Render FHD Turbo MP4",
            });
          }
        } finally {
          if (batchRenderAbortMapRef.current.get(job.itemId) === renderController) {
            batchRenderAbortMapRef.current.delete(job.itemId);
          }
          if (batchAbortRef.current === renderController) {
            batchAbortRef.current = null;
          }
        }
      }
    } finally {
      batchRenderRunningRef.current = false;
      if (!batchStopRequestedRef.current && batchRenderQueueRef.current.length > 0) {
        void runBatchRenderQueue();
      } else {
        syncIsBatchRunning();
        if (!batchRunningRef.current && !batchStopRequestedRef.current) {
          const doneTotal = batchItemsRef.current.filter(
            (it) => it.status === "done"
          ).length;
          if (doneTotal > 0 && batchItemsRef.current.length > 0) {
            setStatusNotice({
              type: "success",
              message: `បានបញ្ចប់ការបង្កើត និង Render FHD MP4 ទាំងអស់ (${doneTotal}/${batchItemsRef.current.length} រឿង) ដោយស្វ័យប្រវត្តិ!`,
            });
          }
        }
      }
    }
  };

  const enqueueBatchItemRender = (job: {
    itemId: string;
    arrangedCues: DramaCue[];
    durationSec: number;
    succeededCount: number;
    waveformPeaks: number[];
    peaksPerSec: number;
  }) => {
    if (cancelledBatchIdsRef.current.has(job.itemId) || batchStopRequestedRef.current) {
      return;
    }
    batchRenderQueueRef.current = batchRenderQueueRef.current.filter(
      (existing) => existing.itemId !== job.itemId
    );
    batchRenderQueueRef.current.push(job);
    void runBatchRenderQueue();
  };

  const runBatchQueue = async () => {
    if (batchRunningRef.current) return;
    batchRunningRef.current = true;
    batchStopRequestedRef.current = false;
    syncIsBatchRunning();

    let processedCount = 0;
    try {
      while (!batchStopRequestedRef.current) {
        const nextItem = batchItemsRef.current.find(
          (it) => it.status === "queued" && !cancelledBatchIdsRef.current.has(it.id)
        );
        if (!nextItem) break;
        await processSingleBatchItem(nextItem.id);
        if (!cancelledBatchIdsRef.current.has(nextItem.id)) {
          processedCount++;
        }

        const remaining = batchItemsRef.current.filter(
          (it) => it.status === "queued"
        ).length;
        if (!batchStopRequestedRef.current && remaining > 0) {
          setStatusNotice({
            type: "info",
            message: batchAutoRenderFhdRef.current
              ? `ចប់ការបង្កើត «${nextItem.title}» (កំពុង Render ផ្ទៃខាងក្រោយ) — កំពុងបន្តស្តាប់ & បំបែកឃ្លាវីដេអូបន្ទាប់ភ្លាម (នៅសល់ ${remaining} ភាគ)...`
              : `ចប់ភាគ «${nextItem.title}» — កំពុងបន្តទៅវីដេអូបន្ទាប់ដោយស្វ័យប្រវត្តិ (នៅសល់ ${remaining} ភាគ)...`,
          });
        }
      }

      if (batchStopRequestedRef.current) {
        setStatusNotice({
          type: "info",
          message: "បានផ្អាកដំណើរការបញ្ជីវីដេអូភាគបណ្តោះអាសន្ន។",
        });
      } else if (processedCount > 0) {
        if (batchRenderRunningRef.current || batchRenderQueueRef.current.length > 0) {
          setStatusNotice({
            type: "info",
            message: `បានបង្កើតសំឡេង & បំបែកឃ្លាគ្រប់វីដេអូរួចរាល់ — កំពុងបន្ត Render FHD Turbo MP4 នៅផ្ទៃខាងក្រោយ...`,
          });
        } else {
          const doneTotal = batchItemsRef.current.filter(
            (it) => it.status === "done"
          ).length;
          if (doneTotal > 0) {
            setStatusNotice({
              type: "success",
              message: `បានបញ្ចប់វីដេអូទាំងអស់ (${doneTotal}/${batchItemsRef.current.length} រឿង) ដោយស្វ័យប្រវត្តិ! ចុចលើភាគណាមួយដើម្បីទស្សនា ឬ Render .MP4។`,
            });
          }
        }
      }
    } finally {
      batchRunningRef.current = false;
      syncIsBatchRunning();
    }
  };

  const handleAddBatchFiles = (fileList: FileList | File[]) => {
    const incoming = Array.from(fileList).filter(
      (f) =>
        f.type.startsWith("video/") ||
        f.type.startsWith("audio/") ||
        /\.(mp4|mov|mkv|webm|avi|m4v|mp3|wav|m4a|aac)$/i.test(f.name)
    );
    if (incoming.length === 0) return;

    incoming.sort((a, b) =>
      a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" })
    );

    const stamp = Date.now();
    const newItems: BatchVideoItem[] = incoming.map((file, idx) => ({
      id: `batch_${stamp}_${idx}`,
      file,
      fileSizeBytes: file.size,
      title: file.name.replace(/\.[^.]+$/, ""),
      videoUrl: URL.createObjectURL(file),
      bgmAudioUrl: null,
      useBgmOnly: false,
      durationSec: 0,
      analysis: null,
      cues: [],
      characters: [],
      sourceVideoSize: null,
      status: "queued",
      stepLabel: "រង់ចាំ",
      progressPct: 0,
      phraseCount: 0,
      voicedCount: 0,
      isCleanedUp: false,
    }));

    updateBatchItems((prev) => [...prev, ...newItems]);
    setIsBatchPanelOpen(true);

    if (batchAutoStart) {
      void runBatchQueue();
    } else {
      setStatusNotice({
        type: "info",
        message: `បានបន្ថែម ${newItems.length} វីដេអូចូលក្នុងបញ្ជី។ ចុច «ដំណើរការតគ្នាស្វ័យប្រវត្តិ» ដើម្បីចាប់ផ្តើម។`,
      });
    }
  };

  const handleStopBatch = () => {
    batchStopRequestedRef.current = true;
    const pendingJobs = batchRenderQueueRef.current.splice(0);
    if (pendingJobs.length > 0) {
      const pendingMap = new Map(pendingJobs.map((j) => [j.itemId, j]));
      updateBatchItems((prev) =>
        prev.map((it) => {
          const job = pendingMap.get(it.id);
          if (!job) return it;
          return {
            ...it,
            status: "done",
            cues: job.arrangedCues,
            durationSec: job.durationSec,
            phraseCount: job.arrangedCues.length,
            voicedCount: job.succeededCount,
            progressPct: 100,
            stepLabel: `បង្កើតសំឡេងរួច (${job.succeededCount}/${job.arrangedCues.length}) · ផ្អាក Render`,
          };
        })
      );
    }
    batchAbortRef.current?.abort();
    batchItemAbortMapRef.current.forEach((ctrl) => ctrl.abort());
    batchRenderAbortMapRef.current.forEach((ctrl) => ctrl.abort());
    setStatusNotice({
      type: "info",
      message: "បានបញ្ឈប់ដំណើរការបញ្ជីវីដេអូភ្លាមៗ។",
    });
  };

  const handleRetryBatchItem = (id: string) => {
    cancelledBatchIdsRef.current.delete(id);
    updateBatchItems((prev) =>
      prev.map((it) =>
        it.id === id
          ? {
              ...it,
              status: "queued",
              stepLabel: "រង់ចាំដំណើរការឡើងវិញ",
              progressPct: 0,
              errorMessage: undefined,
            }
          : it
      )
    );
    if (!batchRunningRef.current) {
      void runBatchQueue();
    }
  };

  const handleRemoveBatchItem = (id: string) => {
    cancelledBatchIdsRef.current.add(id);
    batchRenderQueueRef.current = batchRenderQueueRef.current.filter(
      (job) => job.itemId !== id
    );
    batchItemAbortMapRef.current.get(id)?.abort();
    batchItemAbortMapRef.current.delete(id);
    batchRenderAbortMapRef.current.get(id)?.abort();
    batchRenderAbortMapRef.current.delete(id);

    const target = batchItemsRef.current.find((it) => it.id === id);
    updateBatchItems((prev) => prev.filter((it) => it.id !== id));

    if (target) {
      if (target.videoUrl.startsWith("blob:")) URL.revokeObjectURL(target.videoUrl);
      if (target.bgmAudioUrl?.startsWith("blob:")) {
        URL.revokeObjectURL(target.bgmAudioUrl);
      }
      if (target.renderedMp4Url?.startsWith("blob:")) {
        URL.revokeObjectURL(target.renderedMp4Url);
      }
    }

    if (activeBatchIdRef.current === id) {
      resetStageToDefault({
        type: "info",
        message: target
          ? `បានបោះបង់ និងបិទវីដេអូ «${target.title}» ភ្លាមៗ។`
          : "បានបោះបង់ និងបិទវីដេអូភ្លាមៗ។",
      });
    } else if (target) {
      setStatusNotice({
        type: "info",
        message: `បានបោះបង់ និងបិទវីដេអូ «${target.title}» ភ្លាមៗ។`,
      });
    }
  };

  const handleClearCompletedBatch = () => {
    const toRemove = batchItemsRef.current.filter((it) => it.status === "done");
    for (const it of toRemove) {
      if (it.id === activeBatchIdRef.current) continue;
      if (it.videoUrl.startsWith("blob:")) URL.revokeObjectURL(it.videoUrl);
      if (it.bgmAudioUrl?.startsWith("blob:")) URL.revokeObjectURL(it.bgmAudioUrl);
      if (it.renderedMp4Url?.startsWith("blob:")) URL.revokeObjectURL(it.renderedMp4Url);
    }
    updateBatchItems((prev) =>
      prev.filter((it) => it.status !== "done" || it.id === activeBatchIdRef.current)
    );
  };

  const handleExportBatchItemMp4 = (id: string) => {
    const item = batchItemsRef.current.find((it) => it.id === id);
    if (!item || item.isCleanedUp) return;
    if (item.renderedMp4Url && item.renderedFilename) {
      const downloadedName = item.renderedFilename;
      const targetUrl = item.renderedMp4Url;
      void saveDownloadFile(targetUrl, downloadedName).then((saved) => {
        cleanupServerTempFiles();
        const folderNote =
          saved.method === "folder" ? ` ចូលក្នុង Folder «${saved.folderLabel}»` : "";
        if (autoCleanupAfterDownloadRef.current) {
          window.setTimeout(() => {
            cleanupBatchItemFilesAfterDownload(id, saved.filename);
            setStatusNotice({
              type: "success",
              message: `បានរក្សាទុក «${saved.filename}»${folderNote} រួចរាល់ និងបានលុបឯកសារបណ្តោះអាសន្នចោលកុំឱ្យកម្មវិធីយឺត!`,
            });
          }, 3000);
        } else {
          setStatusNotice({
            type: "success",
            message: `បានរក្សាទុក «${saved.filename}»${folderNote} រួចរាល់!`,
          });
        }
      });
      return;
    }
    loadBatchItemOntoStage(item);
    setIsExportOpen(true);
  };

  const handleDownloadBatchItemSrt = (id: string) => {
    const item = batchItemsRef.current.find((it) => it.id === id);
    if (!item || item.cues.length === 0) return;
    const srt = exportCuesToSrt(item.cues, showBilingual ? "bilingual" : "khmer");
    const blob = new Blob([srt], { type: "text/plain;charset=utf-8" });
    void saveDownloadFile(
      blob,
      `${item.title}-${showBilingual ? "bilingual" : "khmer"}.srt`
    ).then((saved) => {
      setStatusNotice({
        type: "success",
        message:
          saved.method === "folder"
            ? `បានរក្សាទុក «${saved.filename}» ចូលក្នុង Folder «${saved.folderLabel}» រួចរាល់!`
            : `បានទាញយក «${saved.filename}» រួចរាល់!`,
      });
    });
  };

  const handleAddCueAtPlayhead = () => {
    const char = characters[0];
    const desiredStart = Number(currentTime.toFixed(2));
    const desiredEnd = Number(Math.max(desiredStart + 0.6, Math.min(duration, desiredStart + 3.5)).toFixed(2));
    const newId = `cue_${Date.now()}`;
    const placement = antiOverlapEnabled
      ? smartClampCueDrag(
          cues,
          newId,
          desiredStart,
          desiredEnd,
          "move",
          Math.max(duration, desiredEnd + 4),
          0.08
        )
      : { startSec: desiredStart, endSec: desiredEnd };

    const newCue: DramaCue = {
      id: newId,
      startSec: placement.startSec,
      endSec: placement.endSec,
      speakerId: char.id,
      speakerName: char.name,
      chineseText: "",
      khmerText: "ឃ្លាអត្ថបទថ្មី...",
      voiceId: char.defaultVoiceId,
      emotion: "natural",
      breathLevel: "natural",
      preset: "storyteller",
      fitToCue: true,
    };
    setCues((prev) => [...prev, newCue].sort((a, b) => a.startSec - b.startSec));
    if (placement.endSec + 0.5 > duration) {
      setDuration(Number((placement.endSec + 0.5).toFixed(2)));
    }
    setSelectedCueId(newCue.id);
  };

  const handleSplitCueAtPlayhead = () => {
    const target =
      cues.find((c) => currentTime > c.startSec + 0.4 && currentTime < c.endSec - 0.4) ||
      selectedCue;
    if (!target) return;
    const splitAt =
      currentTime > target.startSec + 0.4 && currentTime < target.endSec - 0.4
        ? Number(currentTime.toFixed(2))
        : Number(((target.startSec + target.endSec) / 2).toFixed(2));

    const gapHalf = antiOverlapEnabled ? 0.04 : 0;
    const first: DramaCue = {
      ...target,
      endSec: Number(Math.max(target.startSec + 0.4, splitAt - gapHalf).toFixed(2)),
      dubAudioBase64: undefined,
      dubAudioUrl: undefined,
    };
    const second: DramaCue = {
      ...target,
      id: `cue_${Date.now()}`,
      startSec: Number(Math.min(target.endSec - 0.4, splitAt + gapHalf).toFixed(2)),
      dubAudioBase64: undefined,
      dubAudioUrl: undefined,
    };
    setCues((prev) =>
      prev
        .flatMap((c) => (c.id === target.id ? [first, second] : [c]))
        .sort((a, b) => a.startSec - b.startSec)
    );
    setSelectedCueId(second.id);
  };

  const handleDeleteCue = (id: string) => {
    setCues((prev) => prev.filter((c) => c.id !== id));
    if (selectedCueId === id) {
      setSelectedCueId(null);
    }
  };

  const handleAssignVoiceToCharacter = (characterId: string, voiceId: string) => {
    setCharacters((prev) =>
      prev.map((c) => (c.id === characterId ? { ...c, defaultVoiceId: voiceId } : c))
    );
    setCues((prev) =>
      prev.map((cue) =>
        cue.speakerId === characterId ? { ...cue, voiceId } : cue
      )
    );
  };

  const handleAddCharacter = (
    name: string,
    gender: "female" | "male",
    voiceId: string,
    ageGroup: SpeakerAgeGroup = "adult"
  ) => {
    const newChar: CharacterProfile = {
      id: `char_${Date.now()}`,
      name,
      gender,
      ageGroup,
      roleLabel: formatKhmerAgeRoleLabel(gender, ageGroup),
      defaultVoiceId: voiceId,
      defaultEmotion: "natural",
    };
    setCharacters((prev) => [...prev, newChar]);
  };

  const resetStageToDefault = useCallback(
    (nextNotice: { type: "info" | "error" | "success"; message: string } | null = null) => {
      if (videoRef.current) {
        videoRef.current.pause();
        videoRef.current.removeAttribute("src");
        videoRef.current.load();
      }
      if (bgmAudioRef.current) {
        bgmAudioRef.current.pause();
        bgmAudioRef.current.removeAttribute("src");
        bgmAudioRef.current.load();
      }
      if (dubAudioPlayerRef.current) {
        dubAudioPlayerRef.current.pause();
        dubAudioPlayerRef.current.removeAttribute("src");
        dubAudioPlayerRef.current = null;
      }
      lastTriggeredCueIdRef.current = null;
      pendingVocalRemovalRef.current = null;

      const prevVideoUrl = currentVideoUrlRef.current;
      const prevBgmUrl = stageSnapshotRef.current.bgmAudioUrl;
      setActiveBatchIdSynced(null);
      currentVideoUrlRef.current = null;
      revokeUrlIfUnusedByBatch(prevVideoUrl);
      revokeUrlIfUnusedByBatch(prevBgmUrl);

      setMediaFile(null);
      setSourceVideoSize(null);
      setVideoUrl(null);
      setBgmAudioUrl(null);
      setUseBgmOnly(false);
      setMediaAnalysis(null);
      setDuration(SAMPLE_DRAMA_DURATION_SEC);
      setCues(INITIAL_DRAMA_CUES);
      setCharacters(INITIAL_CHARACTERS);
      setSelectedCueId(INITIAL_DRAMA_CUES[0].id);
      setCurrentTime(0);
      setIsPlaying(false);
      setIsRemovingVocals(false);
      setIsAutoPipelineRunning(false);
      setIsBatchSynthesizing(false);
      setIsAutoRenderingFhd(false);
      setAutoRenderProgress(0);
      setStatusNotice(nextNotice);
    },
    [revokeUrlIfUnusedByBatch, setActiveBatchIdSynced]
  );

  const cleanupBatchItemFilesAfterDownload = useCallback(
    (
      id: string,
      filename?: string,
      latestCues?: DramaCue[],
      latestDurationSec?: number,
      latestVoicedCount?: number
    ) => {
      const target = batchItemsRef.current.find((it) => it.id === id);
      const videoBlobToRevoke = target?.videoUrl || null;
      const bgmBlobToRevoke = target?.bgmAudioUrl || null;
      const mp4BlobToRevoke = target?.renderedMp4Url || null;

      updateBatchItems((prev) =>
        prev.map((it) => {
          if (it.id !== id) return it;
          const cuesForSrt = stripHeavyAudioFromCues(latestCues ?? it.cues);
          return {
            ...it,
            file: null,
            videoUrl: "",
            bgmAudioUrl: null,
            useBgmOnly: false,
            analysis: null,
            cues: cuesForSrt,
            characters: [],
            renderedMp4Url: null,
            renderedFilename: filename ?? it.renderedFilename,
            durationSec: latestDurationSec ?? it.durationSec,
            phraseCount: cuesForSrt.length || it.phraseCount,
            voicedCount: latestVoicedCount ?? it.voicedCount,
            status: "done",
            progressPct: 100,
            isCleanedUp: true,
            stepLabel: "ទាញយក .MP4 រួចរាល់ · បានលុបឯកសារបណ្តោះអាសន្ន",
          };
        })
      );

      if (activeBatchIdRef.current === id) {
        resetStageToDefault(null);
      }
      if (videoBlobToRevoke?.startsWith("blob:")) {
        URL.revokeObjectURL(videoBlobToRevoke);
      }
      if (bgmBlobToRevoke?.startsWith("blob:")) {
        URL.revokeObjectURL(bgmBlobToRevoke);
      }
      if (mp4BlobToRevoke?.startsWith("blob:")) {
        URL.revokeObjectURL(mp4BlobToRevoke);
      }
    },
    [resetStageToDefault, stripHeavyAudioFromCues, updateBatchItems]
  );

  const handleCleanupAfterModalVideoDownload = useCallback(
    (filename: string, savedToLabel?: string) => {
      cleanupServerTempFiles();
      const folderPart = savedToLabel ? ` ចូលក្នុង Folder «${savedToLabel}»` : "";
      const notice = {
        type: "success" as const,
        message: `បានរក្សាទុក «${filename}»${folderPart} រួចរាល់ និងបានលុបឯកសារបណ្តោះអាសន្នទាំងអស់កុំឱ្យកម្មវិធីយឺត!`,
      };
      if (activeBatchIdRef.current) {
        cleanupBatchItemFilesAfterDownload(activeBatchIdRef.current, filename);
        setStatusNotice(notice);
        return;
      }
      resetStageToDefault(notice);
    },
    [cleanupBatchItemFilesAfterDownload, cleanupServerTempFiles, resetStageToDefault]
  );

  const handleCancelAndCloseCurrentVideo = () => {
    stagePipelineAbortRef.current?.abort();
    stagePipelineAbortRef.current = null;
    autoRenderAbortRef.current?.abort();
    autoRenderAbortRef.current = null;

    if (activeBatchIdRef.current) {
      handleRemoveBatchItem(activeBatchIdRef.current);
      return;
    }

    const closedTitle = mediaFile?.name;
    if (currentVideoUrlRef.current) {
      resetStageToDefault({
        type: "info",
        message: closedTitle
          ? `បានបោះបង់ និងបិទវីដេអូ «${closedTitle}» ភ្លាមៗ។`
          : "បានបោះបង់ និងបិទវីដេអូភ្លាមៗ។",
      });
    } else {
      setIsRemovingVocals(false);
      setIsAutoPipelineRunning(false);
      setIsBatchSynthesizing(false);
      setIsAutoRenderingFhd(false);
      setAutoRenderProgress(0);
      setStatusNotice({
        type: "info",
        message: "បានបោះបង់ដំណើរការបច្ចុប្បន្នភ្លាមៗ។",
      });
    }
  };

  const handlePrevCue = () => {
    const sorted = [...cues].sort((a, b) => a.startSec - b.startSec);
    const prev = [...sorted].reverse().find((c) => c.startSec < currentTime - 0.3);
    if (prev) {
      handleSeek(prev.startSec);
      setSelectedCueId(prev.id);
    } else {
      handleSeek(0);
    }
  };

  const handleNextCue = () => {
    const sorted = [...cues].sort((a, b) => a.startSec - b.startSec);
    const next = sorted.find((c) => c.startSec > currentTime + 0.15);
    if (next) {
      handleSeek(next.startSec);
      setSelectedCueId(next.id);
    }
  };

  const openMediaMenuFromEl = (el: HTMLElement) => {
    if (mediaMenuCloseTimerRef.current !== null) {
      window.clearTimeout(mediaMenuCloseTimerRef.current);
      mediaMenuCloseTimerRef.current = null;
    }
    setHoveredHeaderBtn(null);
    setVocalMenuAnchor(null);
    setDubMenuAnchor(null);
    setExportMenuAnchor(null);
    setStyleMenuAnchor(null);
    setLayoutMenuAnchor(null);
    setCueMenuAnchor(null);
    setMediaMenuPinned(false);
    const anchor = getAnchorFromElement(el);
    setMediaMenuAnchor({ x: anchor.x, y: anchor.y });
  };

  const scheduleCloseMediaMenu = () => {
    if (mediaMenuPinned || floatingWindowInteractingRef.current) return;
    if (mediaMenuCloseTimerRef.current !== null) {
      window.clearTimeout(mediaMenuCloseTimerRef.current);
    }
    mediaMenuCloseTimerRef.current = window.setTimeout(() => {
      if (!mediaMenuPinned && !floatingWindowInteractingRef.current) {
        setMediaMenuAnchor(null);
      }
      mediaMenuCloseTimerRef.current = null;
    }, 150);
  };

  const cancelCloseMediaMenu = () => {
    if (mediaMenuCloseTimerRef.current !== null) {
      window.clearTimeout(mediaMenuCloseTimerRef.current);
      mediaMenuCloseTimerRef.current = null;
    }
  };

  const openVocalMenuFromEl = (el: HTMLElement) => {
    if (vocalMenuCloseTimerRef.current !== null) {
      window.clearTimeout(vocalMenuCloseTimerRef.current);
      vocalMenuCloseTimerRef.current = null;
    }
    setHoveredHeaderBtn(null);
    setMediaMenuAnchor(null);
    setDubMenuAnchor(null);
    setExportMenuAnchor(null);
    setStyleMenuAnchor(null);
    setLayoutMenuAnchor(null);
    setCueMenuAnchor(null);
    setVocalMenuPinned(false);
    const anchor = getAnchorFromElement(el);
    setVocalMenuAnchor({ x: anchor.x, y: anchor.y });
  };

  const scheduleCloseVocalMenu = () => {
    if (vocalMenuPinned || floatingWindowInteractingRef.current) return;
    if (vocalMenuCloseTimerRef.current !== null) {
      window.clearTimeout(vocalMenuCloseTimerRef.current);
    }
    vocalMenuCloseTimerRef.current = window.setTimeout(() => {
      if (!vocalMenuPinned && !floatingWindowInteractingRef.current) {
        setVocalMenuAnchor(null);
      }
      vocalMenuCloseTimerRef.current = null;
    }, 150);
  };

  const cancelCloseVocalMenu = () => {
    if (vocalMenuCloseTimerRef.current !== null) {
      window.clearTimeout(vocalMenuCloseTimerRef.current);
      vocalMenuCloseTimerRef.current = null;
    }
  };

  const openDubMenuFromEl = (el: HTMLElement) => {
    if (dubMenuCloseTimerRef.current !== null) {
      window.clearTimeout(dubMenuCloseTimerRef.current);
      dubMenuCloseTimerRef.current = null;
    }
    setHoveredHeaderBtn(null);
    setMediaMenuAnchor(null);
    setVocalMenuAnchor(null);
    setExportMenuAnchor(null);
    setStyleMenuAnchor(null);
    setLayoutMenuAnchor(null);
    setCueMenuAnchor(null);
    setDubMenuPinned(false);
    const anchor = getAnchorFromElement(el);
    setDubMenuAnchor({ x: anchor.x, y: anchor.y });
  };

  const scheduleCloseDubMenu = () => {
    if (dubMenuPinned || floatingWindowInteractingRef.current) return;
    if (dubMenuCloseTimerRef.current !== null) {
      window.clearTimeout(dubMenuCloseTimerRef.current);
    }
    dubMenuCloseTimerRef.current = window.setTimeout(() => {
      if (!dubMenuPinned && !floatingWindowInteractingRef.current) {
        setDubMenuAnchor(null);
      }
      dubMenuCloseTimerRef.current = null;
    }, 150);
  };

  const cancelCloseDubMenu = () => {
    if (dubMenuCloseTimerRef.current !== null) {
      window.clearTimeout(dubMenuCloseTimerRef.current);
      dubMenuCloseTimerRef.current = null;
    }
  };

  const openExportMenuFromEl = (el: HTMLElement) => {
    if (exportMenuCloseTimerRef.current !== null) {
      window.clearTimeout(exportMenuCloseTimerRef.current);
      exportMenuCloseTimerRef.current = null;
    }
    setHoveredHeaderBtn(null);
    setMediaMenuAnchor(null);
    setVocalMenuAnchor(null);
    setDubMenuAnchor(null);
    setStyleMenuAnchor(null);
    setLayoutMenuAnchor(null);
    setCueMenuAnchor(null);
    setExportMenuPinned(false);
    const anchor = getAnchorFromElement(el);
    setExportMenuAnchor({ x: anchor.x, y: anchor.y });
  };

  const scheduleCloseExportMenu = () => {
    if (exportMenuPinned || floatingWindowInteractingRef.current) return;
    if (exportMenuCloseTimerRef.current !== null) {
      window.clearTimeout(exportMenuCloseTimerRef.current);
    }
    exportMenuCloseTimerRef.current = window.setTimeout(() => {
      if (!exportMenuPinned && !floatingWindowInteractingRef.current) {
        setExportMenuAnchor(null);
      }
      exportMenuCloseTimerRef.current = null;
    }, 150);
  };

  const cancelCloseExportMenu = () => {
    if (exportMenuCloseTimerRef.current !== null) {
      window.clearTimeout(exportMenuCloseTimerRef.current);
      exportMenuCloseTimerRef.current = null;
    }
  };

  const openStyleMenuFromEl = (el: HTMLElement) => {
    if (styleMenuCloseTimerRef.current !== null) {
      window.clearTimeout(styleMenuCloseTimerRef.current);
      styleMenuCloseTimerRef.current = null;
    }
    setHoveredHeaderBtn(null);
    setMediaMenuAnchor(null);
    setVocalMenuAnchor(null);
    setDubMenuAnchor(null);
    setExportMenuAnchor(null);
    setLayoutMenuAnchor(null);
    setCueMenuAnchor(null);
    setStyleMenuPinned(false);
    const anchor = getAnchorFromElement(el);
    setStyleMenuAnchor({ x: anchor.x, y: anchor.y });
  };

  const scheduleCloseStyleMenu = () => {
    if (styleMenuPinned || floatingWindowInteractingRef.current) return;
    if (styleMenuCloseTimerRef.current !== null) {
      window.clearTimeout(styleMenuCloseTimerRef.current);
    }
    styleMenuCloseTimerRef.current = window.setTimeout(() => {
      if (!styleMenuPinned && !floatingWindowInteractingRef.current) {
        setStyleMenuAnchor(null);
      }
      styleMenuCloseTimerRef.current = null;
    }, 150);
  };

  const cancelCloseStyleMenu = () => {
    if (styleMenuCloseTimerRef.current !== null) {
      window.clearTimeout(styleMenuCloseTimerRef.current);
      styleMenuCloseTimerRef.current = null;
    }
  };

  const openLayoutMenuFromEl = (el: HTMLElement) => {
    if (layoutMenuCloseTimerRef.current !== null) {
      window.clearTimeout(layoutMenuCloseTimerRef.current);
      layoutMenuCloseTimerRef.current = null;
    }
    setHoveredHeaderBtn(null);
    setMediaMenuAnchor(null);
    setVocalMenuAnchor(null);
    setDubMenuAnchor(null);
    setExportMenuAnchor(null);
    setStyleMenuAnchor(null);
    setCueMenuAnchor(null);
    setLayoutMenuPinned(false);
    const anchor = getAnchorFromElement(el);
    setLayoutMenuAnchor({ x: anchor.x, y: anchor.y });
  };

  const scheduleCloseLayoutMenu = () => {
    if (layoutMenuPinned || floatingWindowInteractingRef.current) return;
    if (layoutMenuCloseTimerRef.current !== null) {
      window.clearTimeout(layoutMenuCloseTimerRef.current);
    }
    layoutMenuCloseTimerRef.current = window.setTimeout(() => {
      if (!layoutMenuPinned && !floatingWindowInteractingRef.current) {
        setLayoutMenuAnchor(null);
      }
      layoutMenuCloseTimerRef.current = null;
    }, 150);
  };

  const cancelCloseLayoutMenu = () => {
    if (layoutMenuCloseTimerRef.current !== null) {
      window.clearTimeout(layoutMenuCloseTimerRef.current);
      layoutMenuCloseTimerRef.current = null;
    }
  };

  useEffect(() => {
    if (!mediaMenuAnchor) return;
    const onOutside = (e: PointerEvent) => {
      if (mediaMenuPinned || floatingWindowInteractingRef.current) return;
      const target = e.target as Node;
      if (
        mediaMenuBtnRef.current?.contains(target) ||
        mediaMenuPopoverRef.current?.contains(target)
      ) {
        return;
      }
      setMediaMenuAnchor(null);
    };
    window.addEventListener("pointerdown", onOutside);
    return () => window.removeEventListener("pointerdown", onOutside);
  }, [mediaMenuAnchor, mediaMenuPinned]);

  useEffect(() => {
    if (!vocalMenuAnchor) return;
    const onOutside = (e: PointerEvent) => {
      if (vocalMenuPinned || floatingWindowInteractingRef.current) return;
      const target = e.target as Node;
      if (
        vocalMenuBtnRef.current?.contains(target) ||
        vocalMenuPopoverRef.current?.contains(target)
      ) {
        return;
      }
      setVocalMenuAnchor(null);
    };
    window.addEventListener("pointerdown", onOutside);
    return () => window.removeEventListener("pointerdown", onOutside);
  }, [vocalMenuAnchor, vocalMenuPinned]);

  useEffect(() => {
    if (!dubMenuAnchor) return;
    const onOutside = (e: PointerEvent) => {
      if (dubMenuPinned || floatingWindowInteractingRef.current) return;
      const target = e.target as Node;
      if (
        dubMenuBtnRef.current?.contains(target) ||
        dubMenuPopoverRef.current?.contains(target)
      ) {
        return;
      }
      setDubMenuAnchor(null);
    };
    window.addEventListener("pointerdown", onOutside);
    return () => window.removeEventListener("pointerdown", onOutside);
  }, [dubMenuAnchor, dubMenuPinned]);

  useEffect(() => {
    if (!exportMenuAnchor) return;
    const onOutside = (e: PointerEvent) => {
      if (exportMenuPinned || floatingWindowInteractingRef.current) return;
      const target = e.target as Node;
      if (
        exportMenuBtnRef.current?.contains(target) ||
        exportMenuPopoverRef.current?.contains(target)
      ) {
        return;
      }
      setExportMenuAnchor(null);
    };
    window.addEventListener("pointerdown", onOutside);
    return () => window.removeEventListener("pointerdown", onOutside);
  }, [exportMenuAnchor, exportMenuPinned]);

  useEffect(() => {
    if (!styleMenuAnchor) return;
    const onOutside = (e: PointerEvent) => {
      if (styleMenuPinned || floatingWindowInteractingRef.current) return;
      const target = e.target as Node;
      if (
        styleMenuBtnRef.current?.contains(target) ||
        styleMenuPopoverRef.current?.contains(target)
      ) {
        return;
      }
      setStyleMenuAnchor(null);
    };
    window.addEventListener("pointerdown", onOutside);
    return () => window.removeEventListener("pointerdown", onOutside);
  }, [styleMenuAnchor, styleMenuPinned]);

  useEffect(() => {
    if (!layoutMenuAnchor) return;
    const onOutside = (e: PointerEvent) => {
      if (layoutMenuPinned || floatingWindowInteractingRef.current) return;
      const target = e.target as Node;
      if (
        layoutMenuBtnRef.current?.contains(target) ||
        layoutMenuPopoverRef.current?.contains(target)
      ) {
        return;
      }
      setLayoutMenuAnchor(null);
    };
    window.addEventListener("pointerdown", onOutside);
    return () => window.removeEventListener("pointerdown", onOutside);
  }, [layoutMenuAnchor, layoutMenuPinned]);

  useEffect(() => {
    if (!cueMenuAnchor) return;
    const onOutside = (e: PointerEvent) => {
      if (floatingWindowInteractingRef.current) return;
      const target = e.target as Node;
      if (
        cueMenuBtnRef.current?.contains(target) ||
        cueMenuPopoverRef.current?.contains(target)
      ) {
        return;
      }
      setCueMenuAnchor(null);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setCueMenuAnchor(null);
    };
    window.addEventListener("pointerdown", onOutside);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointerdown", onOutside);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [cueMenuAnchor]);

  const showHeaderTooltip = (id: string, el: HTMLElement) => {
    setMediaMenuAnchor(null);
    setVocalMenuAnchor(null);
    setDubMenuAnchor(null);
    setExportMenuAnchor(null);
    setStyleMenuAnchor(null);
    setLayoutMenuAnchor(null);
    const anchor = getAnchorFromElement(el);
    setHoveredHeaderBtn({ id, x: anchor.x, y: anchor.y });
  };

  const hideHeaderTooltip = () => setHoveredHeaderBtn(null);

  const resolveHeaderTooltip = (id: string): ZoomTooltipContent | null => {
    switch (id) {
      case "tab-studio":
        return {
          section: "ទំព័រកម្មវិធី",
          title: "Studio កាត់ត",
          detail: "កែសម្រួលវីដេអូ រលកសំឡេង & Timeline",
          accent: "amber",
          icon: Clapperboard,
        };
      case "tab-voices":
        return {
          section: "ទំព័រកម្មវិធី",
          title: "សំឡេង ApsaraVox",
          detail: "ជ្រើសរើស និងចាត់តួអង្គ 47 សំឡេង",
          accent: "amber",
          icon: Mic,
        };
      case "tab-script":
        return {
          section: "ទំព័រកម្មវិធី",
          title: "តារាងបកប្រែ",
          detail: `${cues.length} ឃ្លាបកប្រែ ចិន → ខ្មែរ`,
          accent: "sky",
          icon: TableProperties,
        };
      case "tab-theater":
        return {
          section: "ទំព័រកម្មវិធី",
          title: `${RESOLUTION_PRESETS[resolutionTier].label} Theater`,
          detail: `ទស្សនាពេញអេក្រង់ ${renderDims.width}×${renderDims.height}`,
          accent: "amber",
          icon: MonitorPlay,
        };
      case "cue-inspector":
        return {
          section: "ឃ្លា & សំឡេង",
          title: "កែសម្រួលឃ្លា & សំឡេងតួអង្គ",
          detail: selectedCue
            ? `ឃ្លា #${cues.findIndex((c) => c.id === selectedCue.id) + 1} · ${selectedCue.speakerName} (ចុចដើម្បីបើក)`
            : "ចុចដើម្បីបើកផ្ទាំងកែសម្រួលឃ្លា & សំឡេង",
          accent: "rose",
          icon: SlidersHorizontal,
        };
      case "save-folder":
        return {
          section: "ទីតាំងរក្សាទុក",
          title: "កម្មវិធីជ្រើសរើស Folder រក្សាទុក",
          detail: folderState.folderName
            ? `កំពុងរក្សាទុកចូល៖ ${getActiveFolderLabel()}`
            : "ចុចដើម្បីជ្រើស Folder សម្រាប់រក្សាទុក MP4, WAV & SRT",
          accent: "emerald",
          icon: FolderOpen,
        };
      default:
        return null;
    }
  };

  return (
    <div className="min-h-screen bg-[#0B0E14] text-slate-100 flex flex-col">
      {/* Single-Row Top Bar: Brand + Workspace Tabs + Icon-Only Action Sections */}
      <header
        onScroll={() => {
          hideHeaderTooltip();
          setMediaMenuAnchor(null);
          setVocalMenuAnchor(null);
          setDubMenuAnchor(null);
          setExportMenuAnchor(null);
          setStyleMenuAnchor(null);
          setLayoutMenuAnchor(null);
          setCueMenuAnchor(null);
        }}
        className="relative z-40 min-h-20 border-b border-white/10 bg-[#0F141E]/95 backdrop-blur-md px-3 md:px-5 py-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-2 shrink-0"
      >
        <div className="order-1 flex items-center gap-3 sm:gap-4 shrink-0">
          {/* Brand Wordmark & Prominent Large Apsara 8K Logo */}
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab("studio");
            }}
            className="group font-display tracking-tight text-white whitespace-nowrap shrink-0 flex items-center gap-3 pr-1"
          >
            <span className="apsara-logo-running-ring flex items-center justify-center w-16 h-16 sm:w-[74px] sm:h-[74px] group-hover:scale-105 transition-transform shrink-0">
              <span className="relative z-10 w-full h-full rounded-full p-[1.5px] bg-[#0B0E14] ring-1 ring-amber-300/35 overflow-hidden">
                <img
                  src={APSARA_LOGO_IMAGE_URL}
                  alt="ApsaraDub 8K Logo"
                  referrerPolicy="no-referrer"
                  className="w-full h-full rounded-full object-cover bg-[#0B0E14]"
                />
              </span>
            </span>
            <span className="flex items-center gap-2">
              <span className="text-xl sm:text-2xl font-extrabold tracking-tight bg-gradient-to-r from-white via-amber-100 to-amber-300 bg-clip-text text-transparent">
                ApsaraDub
              </span>
              <span className="px-2 py-0.5 rounded bg-gradient-to-b from-amber-300 to-amber-500 text-slate-950 text-sm sm:text-base font-black tracking-wide shadow-[0_0_12px_rgba(245,158,11,0.45)]">
                8K
              </span>
            </span>
          </a>

          <div className="w-px h-7 bg-white/10 shrink-0" />

          {/* Workspace Navigation Tabs: 3D Clear Glass Circular Orb Buttons with Running Light Ring */}
          <nav className="flex items-center gap-2.5 shrink-0" aria-label="ទំព័រកម្មវិធី">
            {(
              [
                [
                  "studio",
                  "Studio កាត់ត",
                  Clapperboard,
                  "",
                  "glass-3d-orb-amber",
                  "text-amber-300",
                  "bg-amber-400",
                ],
                [
                  "voices",
                  "សំឡេង ApsaraVox",
                  Mic,
                  "running-light-ring-emerald",
                  "glass-3d-orb-emerald",
                  "text-emerald-300",
                  "bg-emerald-400",
                ],
                [
                  "script",
                  "តារាងបកប្រែ",
                  TableProperties,
                  "running-light-ring-sky",
                  "glass-3d-orb-sky",
                  "text-sky-300",
                  "bg-sky-400",
                ],
                [
                  "theater",
                  `${RESOLUTION_PRESETS[resolutionTier].label} Theater`,
                  MonitorPlay,
                  "running-light-ring-violet",
                  "glass-3d-orb-violet",
                  "text-violet-300",
                  "bg-violet-400",
                ],
              ] as Array<
                [
                  WorkspaceTab,
                  string,
                  React.ComponentType<{ className?: string }>,
                  string,
                  string,
                  string,
                  string,
                ]
              >
            ).map(([tab, label, Icon, ringVariant, glassVariant, iconColor, dotColor]) => {
              const isActive = activeTab === tab;
              return (
                <div
                  key={tab}
                  className="relative shrink-0"
                  onMouseEnter={(e) => showHeaderTooltip(`tab-${tab}`, e.currentTarget)}
                  onMouseLeave={hideHeaderTooltip}
                >
                  <div
                    className={`w-11 h-11 running-light-ring ${ringVariant} transition-transform duration-150 hover:scale-110 active:scale-95 ${
                      isActive ? "scale-105" : "opacity-90 hover:opacity-100"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setActiveTab(tab)}
                      aria-label={label}
                      aria-current={isActive ? "page" : undefined}
                      className={`relative z-10 w-full h-full glass-3d-orb flex items-center justify-center ${
                        isActive ? glassVariant : ""
                      }`}
                    >
                      <Icon
                        className={`relative z-10 w-5 h-5 shrink-0 drop-shadow-[0_2px_4px_rgba(0,0,0,0.75)] ${
                          isActive ? iconColor : "text-white/90"
                        }`}
                      />
                    </button>
                  </div>
                  {isActive && (
                    <span
                      className={`pointer-events-none absolute -bottom-1 left-1/2 -translate-x-1/2 z-20 w-2 h-2 rounded-full ${dotColor} border border-[#0F141E] shadow`}
                    />
                  )}
                </div>
              );
            })}
          </nav>
        </div>

        {/* Top Header Generation Engine Selector: Single Unified Button (Gemini API / ApsaraVox / VoxCPM2) */}
        <div className="order-3 min-[1200px]:order-2 w-full min-[1200px]:w-auto flex justify-center">
          <div className="px-2.5 py-1.5 rounded-xl bg-[#0B0E14]/90 border border-white/10 flex flex-col items-center gap-1 shadow-inner max-w-full">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-200 whitespace-nowrap">
              <Sparkles className="w-3 h-3 text-amber-400 shrink-0" />
              <span>ជ្រើសរើសការបង្កើត (ស្តាប់សំឡេង &amp; បំបែកឃ្លា)៖</span>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-1.5">
              <div ref={engineMenuContainerRef} className="relative">
                <button
                  type="button"
                  aria-haspopup="listbox"
                  aria-expanded={isEngineMenuOpen}
                  aria-label="ជ្រើសរើសការបង្កើត ស្តាប់សំឡេង និងបំបែកឃ្លា"
                  onClick={() => setIsEngineMenuOpen((prev) => !prev)}
                  className={`px-3 py-1 rounded-lg border text-[11px] font-semibold flex items-center gap-1.5 transition-all whitespace-nowrap ${
                    generationEngine === "gemini"
                      ? "bg-sky-500/25 border-sky-400 text-sky-100 shadow-[0_0_12px_rgba(56,189,248,0.28)]"
                      : generationEngine === "apsaravox"
                      ? "bg-emerald-500/25 border-emerald-400 text-emerald-100 shadow-[0_0_12px_rgba(16,185,129,0.28)]"
                      : "bg-amber-500/25 border-amber-400 text-amber-100 shadow-[0_0_12px_rgba(245,158,11,0.28)]"
                  }`}
                >
                  {generationEngine === "gemini" ? (
                    <Sparkles className="w-3.5 h-3.5 text-sky-300 shrink-0" />
                  ) : generationEngine === "apsaravox" ? (
                    <AudioLines className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                  ) : (
                    <Wand2 className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                  )}
                  <span>
                    {generationEngine === "gemini"
                      ? "Gemini API"
                      : generationEngine === "apsaravox"
                      ? "ApsaraVox"
                      : "VoxCPM2"}
                  </span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 opacity-80 transition-transform ${
                      isEngineMenuOpen ? "rotate-180" : ""
                    }`}
                  />
                </button>

                {isEngineMenuOpen && (
                  <div
                    role="listbox"
                    aria-label="ជ្រើសរើសម៉ាស៊ីនបង្កើត"
                    className="absolute left-1/2 -translate-x-1/2 top-full mt-1.5 z-50 w-60 p-1.5 rounded-xl bg-[#121722]/98 border border-white/15 shadow-[0_16px_40px_rgba(0,0,0,0.75)] backdrop-blur-xl space-y-1"
                  >
                    {(
                      [
                        {
                          mode: "gemini" as const,
                          title: "Gemini API",
                          desc: "ស្តាប់សំឡេង & បំបែកឃ្លា Gemini",
                          Icon: Sparkles,
                          iconColor: "text-sky-400",
                          activeCls: "bg-sky-500/20 border-sky-400/50 text-sky-100",
                        },
                        {
                          mode: "apsaravox" as const,
                          title: "ApsaraVox",
                          desc: "៤៧ សំឡេងតួអង្គខ្មែរ Studio",
                          Icon: AudioLines,
                          iconColor: "text-emerald-400",
                          activeCls: "bg-emerald-500/20 border-emerald-400/50 text-emerald-100",
                        },
                        {
                          mode: "voxcpm2" as const,
                          title: "VoxCPM2",
                          desc: "48kHz Clone & ដាក់អារម្មណ៍សំឡេង",
                          Icon: Wand2,
                          iconColor: "text-amber-400",
                          activeCls: "bg-amber-500/20 border-amber-400/50 text-amber-100",
                        },
                      ] as const
                    ).map(({ mode, title, desc, Icon, iconColor, activeCls }) => {
                      const isSelected = generationEngine === mode;
                      return (
                        <button
                          key={mode}
                          type="button"
                          role="option"
                          aria-selected={isSelected}
                          onClick={() => handleSelectGenerationEngine(mode)}
                          className={`w-full px-2.5 py-2 rounded-lg border text-left flex items-center justify-between gap-2 transition-colors ${
                            isSelected
                              ? activeCls
                              : "bg-white/[0.02] border-transparent text-slate-200 hover:bg-white/10"
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <Icon className={`w-4 h-4 shrink-0 ${iconColor}`} />
                            <div className="min-w-0">
                              <div className="text-xs font-semibold truncate">{title}</div>
                              <div className="text-[10px] text-slate-400 truncate">{desc}</div>
                            </div>
                          </div>
                          {isSelected && <Check className="w-3.5 h-3.5 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <button
                type="button"
                disabled={
                  isAutoPipelineRunning ||
                  isBatchSynthesizing ||
                  isAutoRenderingFhd ||
                  isBatchRunning
                }
                onClick={() => void handleAutoTranscribeAndTranslate()}
                className="px-2.5 py-1 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 disabled:opacity-50 border border-sky-400/45 text-[11px] font-semibold text-sky-100 flex items-center gap-1 transition-colors whitespace-nowrap"
              >
                {isAutoPipelineRunning ? (
                  <Loader2 className="w-3 h-3 animate-spin text-sky-300" />
                ) : (
                  <Languages className="w-3 h-3 text-sky-300" />
                )}
                <span>
                  {isAutoPipelineRunning
                    ? "កំពុងស្តាប់ & បំបែកឃ្លា..."
                    : mediaAnalysis
                    ? "⚡ ស្តាប់ & បំបែកឃ្លា"
                    : "⚡ បកប្រែ & បំបែកឃ្លា"}
                </span>
              </button>
            </div>
          </div>
        </div>

        {/* 4 3D Clear Glass Circular Hub Buttons on the Same Row */}
        <div className="order-2 min-[1200px]:order-3 flex items-center gap-2 sm:gap-2.5 shrink-0">
          {/* Section 1: Single Circular 3D Glass Media Hub Button */}
          <div
            ref={mediaMenuBtnRef}
            onMouseEnter={(e) => openMediaMenuFromEl(e.currentTarget)}
            onMouseLeave={scheduleCloseMediaMenu}
            className="relative shrink-0"
          >
            <div className="w-11 h-11 running-light-ring transition-transform duration-150 hover:scale-110 active:scale-95">
              <button
                type="button"
                onClick={() => {
                  if (mediaMenuAnchor) {
                    setMediaMenuAnchor(null);
                  } else if (mediaMenuBtnRef.current) {
                    openMediaMenuFromEl(mediaMenuBtnRef.current);
                  }
                }}
                aria-haspopup="menu"
                aria-expanded={Boolean(mediaMenuAnchor)}
                aria-label="១. ឯកសារ និងវីដេអូ"
                className={`relative z-10 w-full h-full glass-3d-orb flex items-center justify-center ${
                  mediaMenuAnchor ? "glass-3d-orb-amber" : ""
                }`}
              >
                {isBatchRunning ||
                isAutoPipelineRunning ||
                isBatchSynthesizing ||
                isAutoRenderingFhd ||
                isRemovingVocals ? (
                  <Loader2 className="relative z-10 w-5 h-5 animate-spin text-amber-300 drop-shadow-[0_2px_4px_rgba(0,0,0,0.75)]" />
                ) : (
                  <FolderUp className="relative z-10 w-5 h-5 text-amber-300 drop-shadow-[0_2px_4px_rgba(0,0,0,0.75)]" />
                )}
              </button>
            </div>
            {batchItems.length > 0 && (
              <span className="pointer-events-none absolute -top-1 -right-1 z-20 min-w-[16px] h-[16px] px-1 rounded-full bg-amber-400 text-slate-950 text-[9px] font-bold font-mono-tabular flex items-center justify-center leading-none border border-[#0F141E] shadow">
                {batchItems.length}
              </span>
            )}
          </div>

          {/* Section 2: Single Circular 3D Glass Vocal Removal & Clean BGM Button */}
          <div
            ref={vocalMenuBtnRef}
            onMouseEnter={(e) => openVocalMenuFromEl(e.currentTarget)}
            onMouseLeave={scheduleCloseVocalMenu}
            className="relative shrink-0"
          >
            <div className="w-11 h-11 running-light-ring running-light-ring-emerald transition-transform duration-150 hover:scale-110 active:scale-95">
              <button
                type="button"
                onClick={() => {
                  if (vocalMenuAnchor) {
                    setVocalMenuAnchor(null);
                  } else if (vocalMenuBtnRef.current) {
                    openVocalMenuFromEl(vocalMenuBtnRef.current);
                  }
                }}
                aria-haspopup="menu"
                aria-expanded={Boolean(vocalMenuAnchor)}
                aria-label="២. ដកសំឡេង និងភ្លេងសុទ្ធ"
                className={`relative z-10 w-full h-full glass-3d-orb flex items-center justify-center ${
                  vocalMenuAnchor || bgmAudioUrl ? "glass-3d-orb-emerald" : ""
                }`}
              >
                {isRemovingVocals ? (
                  <Loader2 className="relative z-10 w-5 h-5 animate-spin text-emerald-300 drop-shadow-[0_2px_4px_rgba(0,0,0,0.75)]" />
                ) : (
                  <Music className="relative z-10 w-5 h-5 text-emerald-300 drop-shadow-[0_2px_4px_rgba(0,0,0,0.75)]" />
                )}
              </button>
            </div>
            {bgmAudioUrl && (
              <span
                title="ភ្លេងសុទ្ធរួចរាល់"
                className="pointer-events-none absolute -top-0.5 -right-0.5 z-20 w-3 h-3 rounded-full bg-emerald-400 border-2 border-[#0F141E] shadow"
              />
            )}
          </div>

          {/* Section 3: Single Circular 3D Glass AI Translate & ApsaraVox Dubbing Button */}
          <div
            ref={dubMenuBtnRef}
            onMouseEnter={(e) => openDubMenuFromEl(e.currentTarget)}
            onMouseLeave={scheduleCloseDubMenu}
            className="relative shrink-0"
          >
            <div className="w-11 h-11 running-light-ring running-light-ring-sky transition-transform duration-150 hover:scale-110 active:scale-95">
              <button
                type="button"
                onClick={() => {
                  if (dubMenuAnchor) {
                    setDubMenuAnchor(null);
                  } else if (dubMenuBtnRef.current) {
                    openDubMenuFromEl(dubMenuBtnRef.current);
                  }
                }}
                aria-haspopup="menu"
                aria-expanded={Boolean(dubMenuAnchor)}
                aria-label="៣. បកប្រែ និងបញ្ចូលសំឡេង ApsaraVox"
                className={`relative z-10 w-full h-full glass-3d-orb flex items-center justify-center ${
                  dubMenuAnchor ? "glass-3d-orb-sky" : ""
                }`}
              >
                {isAutoPipelineRunning || isBatchSynthesizing || isAutoRenderingFhd ? (
                  <Loader2 className="relative z-10 w-5 h-5 animate-spin text-sky-300 drop-shadow-[0_2px_4px_rgba(0,0,0,0.75)]" />
                ) : (
                  <AudioLines className="relative z-10 w-5 h-5 text-sky-300 drop-shadow-[0_2px_4px_rgba(0,0,0,0.75)]" />
                )}
              </button>
            </div>
            {isAutoRenderingFhd ? (
              <span className="pointer-events-none absolute -top-1 -right-1 z-20 min-w-[20px] h-[16px] px-1 rounded-full bg-sky-400 text-slate-950 text-[9px] font-bold font-mono-tabular flex items-center justify-center leading-none border border-[#0F141E] shadow">
                {autoRenderProgress}%
              </span>
            ) : cues.some((c) => Boolean(c.dubAudioUrl)) ? (
              <span
                title="មានសំឡេង ApsaraVox រួចរាល់"
                className="pointer-events-none absolute -top-0.5 -right-0.5 z-20 w-3 h-3 rounded-full bg-sky-400 border-2 border-[#0F141E] shadow"
              />
            ) : null}
          </div>

          {/* Section 4: Single Circular 3D Glass Timeline Arrange & Quick Export Button */}
          <div
            ref={exportMenuBtnRef}
            onMouseEnter={(e) => openExportMenuFromEl(e.currentTarget)}
            onMouseLeave={scheduleCloseExportMenu}
            className="relative shrink-0"
          >
            <div className="w-11 h-11 running-light-ring running-light-ring-violet transition-transform duration-150 hover:scale-110 active:scale-95">
              <button
                type="button"
                onClick={() => {
                  if (exportMenuAnchor) {
                    setExportMenuAnchor(null);
                  } else if (exportMenuBtnRef.current) {
                    openExportMenuFromEl(exportMenuBtnRef.current);
                  }
                }}
                aria-haspopup="menu"
                aria-expanded={Boolean(exportMenuAnchor)}
                aria-label="៤. តម្រៀប និងនាំចេញ"
                className={`relative z-10 w-full h-full glass-3d-orb flex items-center justify-center ${
                  exportMenuAnchor ? "glass-3d-orb-violet" : ""
                }`}
              >
                <Download className="relative z-10 w-5 h-5 text-violet-300 drop-shadow-[0_2px_4px_rgba(0,0,0,0.75)]" />
              </button>
            </div>
          </div>

          {/* Section 5: App Panel & Button Style Switcher (5 Panel Styles + 5 Button Styles) */}
          <div
            ref={styleMenuBtnRef}
            onMouseEnter={(e) => openStyleMenuFromEl(e.currentTarget)}
            onMouseLeave={scheduleCloseStyleMenu}
            className="relative shrink-0"
          >
            <div className="w-11 h-11 running-light-ring transition-transform duration-150 hover:scale-110 active:scale-95">
              <button
                type="button"
                onClick={() => {
                  if (styleMenuAnchor) {
                    setStyleMenuAnchor(null);
                  } else if (styleMenuBtnRef.current) {
                    openStyleMenuFromEl(styleMenuBtnRef.current);
                  }
                }}
                aria-haspopup="menu"
                aria-expanded={Boolean(styleMenuAnchor)}
                aria-label="ជ្រើសរើសស្ទីលផ្ទាំងកម្មវិធី និងប៊ូតុង ៥ ស្ទីល"
                className={`relative z-10 w-full h-full glass-3d-orb flex items-center justify-center ${
                  styleMenuAnchor || panelTheme !== "midnight" || buttonStyle !== "orb3d"
                    ? "glass-3d-orb-amber"
                    : ""
                }`}
              >
                <Palette className="relative z-10 w-5 h-5 text-amber-300 drop-shadow-[0_2px_4px_rgba(0,0,0,0.75)]" />
              </button>
            </div>
          </div>

          {/* Section 6: Cue & Character Voice Inspector Circular Button */}
          <div
            ref={cueMenuBtnRef}
            onMouseEnter={(e) => showHeaderTooltip("cue-inspector", e.currentTarget)}
            onMouseLeave={hideHeaderTooltip}
            className="relative shrink-0"
          >
            <div className="w-11 h-11 running-light-ring running-light-ring-rose transition-transform duration-150 hover:scale-110 active:scale-95">
              <button
                type="button"
                onClick={() => {
                  hideHeaderTooltip();
                  setMediaMenuAnchor(null);
                  setVocalMenuAnchor(null);
                  setDubMenuAnchor(null);
                  setExportMenuAnchor(null);
                  setStyleMenuAnchor(null);
                  if (cueMenuAnchor) {
                    setCueMenuAnchor(null);
                  } else if (cueMenuBtnRef.current) {
                    const anchor = getAnchorFromElement(cueMenuBtnRef.current);
                    setCueMenuAnchor({ x: anchor.x, y: anchor.y });
                  }
                }}
                aria-haspopup="dialog"
                aria-expanded={Boolean(cueMenuAnchor)}
                aria-label="កែសម្រួលឃ្លា និងសំឡេងតួអង្គ"
                className={`relative z-10 w-full h-full glass-3d-orb flex items-center justify-center ${
                  cueMenuAnchor ? "glass-3d-orb-rose" : ""
                }`}
              >
                <SlidersHorizontal className="relative z-10 w-5 h-5 text-rose-300 drop-shadow-[0_2px_4px_rgba(0,0,0,0.75)]" />
              </button>
            </div>
            {selectedCue && (
              <span className="pointer-events-none absolute -top-1 -right-1 z-20 min-w-[16px] h-[16px] px-1 rounded-full bg-rose-400 text-slate-950 text-[9px] font-bold font-mono-tabular flex items-center justify-center leading-none border border-[#0F141E] shadow">
                #{Math.max(1, cues.findIndex((c) => c.id === selectedCue.id) + 1)}
              </span>
            )}
          </div>

          {/* Section 7: Free Panel Layout & Auto-Scale Manager Button */}
          <div
            ref={layoutMenuBtnRef}
            onMouseEnter={(e) => openLayoutMenuFromEl(e.currentTarget)}
            onMouseLeave={scheduleCloseLayoutMenu}
            className="relative shrink-0"
          >
            <div className="w-11 h-11 running-light-ring running-light-ring-emerald transition-transform duration-150 hover:scale-110 active:scale-95">
              <button
                type="button"
                onClick={() => {
                  if (layoutMenuAnchor) {
                    setLayoutMenuAnchor(null);
                    setLayoutMenuPinned(false);
                  } else if (layoutMenuBtnRef.current) {
                    openLayoutMenuFromEl(layoutMenuBtnRef.current);
                  }
                }}
                aria-haspopup="menu"
                aria-expanded={Boolean(layoutMenuAnchor)}
                aria-label="រៀបចំ និងទំហំផ្ទាំងកម្មវិធីស្វ័យប្រវត្តិ"
                className={`relative z-10 w-full h-full glass-3d-orb flex items-center justify-center ${
                  layoutMenuAnchor || autoScalePanels ? "glass-3d-orb-emerald" : ""
                }`}
              >
                <LayoutGrid className="relative z-10 w-5 h-5 text-emerald-300 drop-shadow-[0_2px_4px_rgba(0,0,0,0.75)]" />
              </button>
            </div>
          </div>

          {/* Section 8: Save Folder Picker App Button */}
          <div
            ref={folderMenuBtnRef}
            onMouseEnter={(e) => showHeaderTooltip("save-folder", e.currentTarget)}
            onMouseLeave={hideHeaderTooltip}
            className="relative shrink-0"
          >
            <div className="w-11 h-11 running-light-ring running-light-ring-emerald transition-transform duration-150 hover:scale-110 active:scale-95">
              <button
                type="button"
                onClick={() => {
                  hideHeaderTooltip();
                  setMediaMenuAnchor(null);
                  setVocalMenuAnchor(null);
                  setDubMenuAnchor(null);
                  setExportMenuAnchor(null);
                  setStyleMenuAnchor(null);
                  setLayoutMenuAnchor(null);
                  setCueMenuAnchor(null);
                  if (folderWindowAnchor) {
                    setFolderWindowAnchor(null);
                  } else if (folderMenuBtnRef.current) {
                    const anchor = getAnchorFromElement(folderMenuBtnRef.current);
                    setFolderWindowAnchor({ x: anchor.x, y: anchor.y });
                  }
                }}
                aria-haspopup="dialog"
                aria-expanded={Boolean(folderWindowAnchor)}
                aria-label="ជ្រើសរើស Folder សម្រាប់រក្សាទុកឯកសារពេលទាញយក"
                className={`relative z-10 w-full h-full glass-3d-orb flex items-center justify-center ${
                  folderWindowAnchor || folderState.folderName
                    ? "glass-3d-orb-emerald"
                    : ""
                }`}
              >
                {folderState.folderName && folderState.permissionState === "granted" ? (
                  <FolderCheck className="relative z-10 w-5 h-5 text-emerald-300 drop-shadow-[0_2px_4px_rgba(0,0,0,0.75)]" />
                ) : (
                  <FolderOpen className="relative z-10 w-5 h-5 text-amber-300 drop-shadow-[0_2px_4px_rgba(0,0,0,0.75)]" />
                )}
              </button>
            </div>
            {folderState.folderName && (
              <span
                title={getActiveFolderLabel()}
                className={`pointer-events-none absolute -top-0.5 -right-0.5 z-20 w-3 h-3 rounded-full border-2 border-[#0F141E] shadow ${
                  folderState.permissionState === "granted"
                    ? "bg-emerald-400"
                    : "bg-amber-400"
                }`}
              />
            )}
          </div>
        </div>
      </header>

      <ZoomHoverTooltip
        anchor={hoveredHeaderBtn ? { x: hoveredHeaderBtn.x, y: hoveredHeaderBtn.y } : null}
        content={hoveredHeaderBtn ? resolveHeaderTooltip(hoveredHeaderBtn.id) : null}
      />

      <GlobalButtonDropletOverlay />

      <DraggableFloatingWindow
        isOpen={Boolean(mediaMenuAnchor)}
        initialX={mediaMenuAnchor?.x ?? 200}
        initialY={(mediaMenuAnchor?.y ?? 70) + 4}
        initialWidth={268}
        initialHeight="auto"
        minWidth={220}
        minHeight={150}
        anchorMode="center-top"
        zIndex={125}
        title="១. ឯកសារ & វីដេអូ"
        accent="amber"
        role="menu"
        ariaLabel="១. ឯកសារ និងវីដេអូ"
        dataDropletMenu={true}
        windowRef={mediaMenuPopoverRef}
        onMouseEnter={cancelCloseMediaMenu}
        onMouseLeave={scheduleCloseMediaMenu}
        onPinFromMoveOrResize={() => setMediaMenuPinned(true)}
        onInteractChange={(active) => {
          floatingWindowInteractingRef.current = active;
        }}
        onClose={() => {
          setMediaMenuAnchor(null);
          setMediaMenuPinned(false);
        }}
        className="water-droplet-panel water-droplet-amber animate-tooltip-zoom-out"
        bodyClassName="p-3 space-y-1"
      >
        {mediaFile && (
          <div className="px-2 pb-1 text-[10px] text-slate-400 truncate border-b border-white/10">
            {mediaFile.name}
          </div>
        )}

        <button
          type="button"
          role="menuitem"
          onClick={() => {
            setMediaMenuAnchor(null);
            if (activeTab !== "studio") setActiveTab("studio");
            videoInputRef.current?.click();
          }}
          className="w-full px-2.5 py-2 rounded-lg hover:bg-white/10 text-xs font-medium text-white flex items-center gap-2.5 transition-colors text-left"
        >
          <FileVideo className="w-4 h-4 text-amber-400 shrink-0" />
          <span>ផ្ទុកវីដេអូ / សំឡេងចិន</span>
        </button>

        <button
          type="button"
          role="menuitem"
          onClick={() => {
            setMediaMenuAnchor(null);
            if (activeTab !== "studio") setActiveTab("studio");
            batchVideoInputRef.current?.click();
          }}
          className="w-full px-2.5 py-2 rounded-lg hover:bg-amber-500/15 text-xs font-medium text-amber-200 flex items-center gap-2.5 transition-colors text-left"
        >
          <Layers className="w-4 h-4 text-amber-400 shrink-0" />
          <span>ផ្ទុកច្រើន (Batch)</span>
        </button>

        <button
          type="button"
          role="menuitem"
          onClick={() => {
            setMediaMenuAnchor(null);
            if (activeTab !== "studio") {
              setActiveTab("studio");
              setIsBatchPanelOpen(true);
            } else {
              setIsBatchPanelOpen((o) => !o);
            }
          }}
          className="w-full px-2.5 py-2 rounded-lg hover:bg-white/10 text-xs font-medium text-slate-200 flex items-center justify-between gap-2 transition-colors text-left"
        >
          <span className="flex items-center gap-2.5">
            {isBatchRunning ? (
              <Loader2 className="w-4 h-4 animate-spin text-amber-400 shrink-0" />
            ) : (
              <ListVideo className="w-4 h-4 text-amber-400 shrink-0" />
            )}
            <span>បញ្ជីភាគ</span>
          </span>
          {batchItems.length > 0 && (
            <span className="text-[11px] font-mono-tabular text-amber-300">
              {batchItems.filter((i) => i.status === "done").length}/{batchItems.length}
            </span>
          )}
        </button>

        <button
          type="button"
          role="menuitem"
          onClick={() => {
            setMediaMenuAnchor(null);
            srtInputRef.current?.click();
          }}
          className="w-full px-2.5 py-2 rounded-lg hover:bg-white/10 text-xs font-medium text-slate-200 flex items-center gap-2.5 transition-colors text-left"
        >
          <Subtitles className="w-4 h-4 text-sky-400 shrink-0" />
          <span>ផ្ទុក SRT / VTT</span>
        </button>

        {(videoUrl ||
          isAutoPipelineRunning ||
          isBatchSynthesizing ||
          isAutoRenderingFhd ||
          isRemovingVocals) && (
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setMediaMenuAnchor(null);
              handleCancelAndCloseCurrentVideo();
            }}
            className="w-full px-2.5 py-2 rounded-lg bg-rose-500/10 hover:bg-rose-500/25 text-xs font-medium text-rose-200 flex items-center gap-2.5 transition-colors text-left"
          >
            <X className="w-4 h-4 text-rose-300 shrink-0" />
            <span>បោះបង់ &amp; បិទវីដេអូ</span>
          </button>
        )}
      </DraggableFloatingWindow>

      <DraggableFloatingWindow
        isOpen={Boolean(vocalMenuAnchor)}
        initialX={vocalMenuAnchor?.x ?? 250}
        initialY={(vocalMenuAnchor?.y ?? 70) + 4}
        initialWidth={292}
        initialHeight="auto"
        minWidth={230}
        minHeight={180}
        anchorMode="center-top"
        zIndex={125}
        title="២. ដកសំឡេង & ភ្លេងសុទ្ធ"
        accent="emerald"
        role="menu"
        ariaLabel="២. ដកសំឡេង និងភ្លេងសុទ្ធ"
        dataDropletMenu={true}
        windowRef={vocalMenuPopoverRef}
        onMouseEnter={cancelCloseVocalMenu}
        onMouseLeave={scheduleCloseVocalMenu}
        onPinFromMoveOrResize={() => setVocalMenuPinned(true)}
        onInteractChange={(active) => {
          floatingWindowInteractingRef.current = active;
        }}
        onClose={() => {
          setVocalMenuAnchor(null);
          setVocalMenuPinned(false);
        }}
        className="water-droplet-panel water-droplet-emerald animate-tooltip-zoom-out"
        bodyClassName="p-3 space-y-1.5"
      >
        {bgmAudioUrl && (
          <div className="px-1.5 pb-1 text-[10px] text-emerald-400 border-b border-white/10">
            ភ្លេងសុទ្ធរួចរាល់
          </div>
        )}

        <div className="px-1.5 py-1.5 rounded-lg bg-white/[0.03] border border-white/5 space-y-1.5">
          <div className="flex items-center gap-2 text-[11px] font-medium text-slate-200">
            <SlidersHorizontal className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span>កម្រិតដកសំឡេង</span>
          </div>
          <div className="grid grid-cols-3 gap-1">
            {(
              [
                ["clean", "ស្អាតបំផុត"],
                ["deep", "ដកខ្លាំង"],
                ["karaoke", "ភ្លេង & ស្គរ"],
              ] as const
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                role="menuitemradio"
                aria-checked={vocalRemovalMode === mode}
                onClick={() => setVocalRemovalMode(mode)}
                className={`px-1.5 py-1.5 rounded-md text-[11px] font-medium transition-colors text-center ${
                  vocalRemovalMode === mode
                    ? "bg-emerald-500/25 border border-emerald-500/50 text-emerald-200"
                    : "bg-[#0B0E14] border border-white/10 text-slate-400 hover:text-white hover:bg-white/10"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          role="menuitemcheckbox"
          aria-checked={autoRemoveVocalsOnUpload}
          onClick={() => setAutoRemoveVocalsOnUpload((v) => !v)}
          className="w-full px-2.5 py-2 rounded-lg hover:bg-white/10 text-xs font-medium text-slate-200 flex items-center justify-between gap-2 transition-colors text-left"
        >
          <span className="flex items-center gap-2.5">
            <Wand2
              className={`w-4 h-4 shrink-0 ${
                autoRemoveVocalsOnUpload ? "text-emerald-400" : "text-slate-400"
              }`}
            />
            <span>ដកស្វ័យប្រវត្តិ</span>
          </span>
          <span
            className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${
              autoRemoveVocalsOnUpload
                ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
                : "bg-white/5 text-slate-400 border border-white/10"
            }`}
          >
            {autoRemoveVocalsOnUpload ? "បើក" : "បិទ"}
          </span>
        </button>

        <button
          type="button"
          role="menuitem"
          disabled={isRemovingVocals}
          onClick={() => {
            setVocalMenuAnchor(null);
            void handleRemoveVocals();
          }}
          className="w-full px-2.5 py-2 rounded-lg hover:bg-emerald-500/15 disabled:opacity-50 text-xs font-medium text-emerald-200 flex items-center gap-2.5 transition-colors text-left"
        >
          {isRemovingVocals ? (
            <Loader2 className="w-4 h-4 animate-spin text-emerald-300 shrink-0" />
          ) : (
            <Music className="w-4 h-4 text-emerald-400 shrink-0" />
          )}
          <span>
            {isRemovingVocals
              ? "កំពុងដកសំឡេងនិយាយ..."
              : "ដកសំឡេងនិយាយ (ទុកតែភ្លេង)"}
          </span>
        </button>

        <button
          type="button"
          role="menuitem"
          disabled={!bgmAudioUrl}
          onClick={() => {
            setVocalMenuAnchor(null);
            handleDownloadCleanBgm();
          }}
          className={`w-full px-2.5 py-2 rounded-lg text-xs font-medium flex items-center justify-between gap-2 transition-colors text-left ${
            bgmAudioUrl
              ? "hover:bg-emerald-500/15 text-emerald-200"
              : "opacity-45 text-slate-400 cursor-not-allowed"
          }`}
        >
          <span className="flex items-center gap-2.5">
            <Download className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>ទាញយកភ្លេង</span>
          </span>
          <span className="text-[10px] font-mono-tabular text-slate-400">
            {bgmAudioUrl ? "48kHz .WAV" : "មិនទាន់មាន"}
          </span>
        </button>
      </DraggableFloatingWindow>

      <DraggableFloatingWindow
        isOpen={Boolean(dubMenuAnchor)}
        initialX={dubMenuAnchor?.x ?? 320}
        initialY={(dubMenuAnchor?.y ?? 70) + 4}
        initialWidth={326}
        initialHeight="auto"
        minWidth={250}
        minHeight={240}
        anchorMode="center-top"
        zIndex={125}
        title={`៣. បកប្រែ & បញ្ចូលសំឡេង (${cues.length} ឃ្លា)`}
        accent="sky"
        role="menu"
        ariaLabel="៣. បកប្រែ និងបញ្ចូលសំឡេង ApsaraVox"
        dataDropletMenu={true}
        windowRef={dubMenuPopoverRef}
        onMouseEnter={cancelCloseDubMenu}
        onMouseLeave={scheduleCloseDubMenu}
        onPinFromMoveOrResize={() => setDubMenuPinned(true)}
        onInteractChange={(active) => {
          floatingWindowInteractingRef.current = active;
        }}
        onClose={() => {
          setDubMenuAnchor(null);
          setDubMenuPinned(false);
        }}
        className="water-droplet-panel water-droplet-sky animate-tooltip-zoom-out"
        bodyClassName="p-3 space-y-1.5"
      >
        {/* 0. ជ្រើសរើសការបង្កើត (ស្តាប់សំឡេង & បំបែកឃ្លា) — Unified Single Button */}
        <div className="px-1.5 py-1.5 rounded-lg bg-white/[0.04] border border-sky-500/25 space-y-1.5">
          <div className="flex items-center gap-2 text-[11px] font-medium text-sky-200">
            <Sparkles className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            <span>ការបង្កើត (ស្តាប់សំឡេង &amp; បំបែកឃ្លា)</span>
          </div>

          <button
            type="button"
            aria-expanded={isDubEngineMenuOpen}
            onClick={() => setIsDubEngineMenuOpen((prev) => !prev)}
            className={`w-full px-2.5 py-1.5 rounded-md border text-[11px] font-semibold flex items-center justify-between gap-2 transition-colors ${
              generationEngine === "gemini"
                ? "bg-sky-500/25 border-sky-400 text-sky-100"
                : generationEngine === "apsaravox"
                ? "bg-emerald-500/20 border-emerald-400 text-emerald-100"
                : "bg-amber-500/20 border-amber-400 text-amber-100"
            }`}
          >
            <span className="flex items-center gap-1.5">
              {generationEngine === "gemini" ? (
                <Sparkles className="w-3.5 h-3.5 text-sky-300 shrink-0" />
              ) : generationEngine === "apsaravox" ? (
                <AudioLines className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
              ) : (
                <Wand2 className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              )}
              <span>
                {generationEngine === "gemini"
                  ? "Gemini API"
                  : generationEngine === "apsaravox"
                  ? "ApsaraVox"
                  : "VoxCPM2"}
              </span>
            </span>
            <ChevronDown
              className={`w-3.5 h-3.5 opacity-80 transition-transform ${
                isDubEngineMenuOpen ? "rotate-180" : ""
              }`}
            />
          </button>

          {isDubEngineMenuOpen && (
            <div className="space-y-1 pt-0.5">
              {(
                [
                  ["gemini", "Gemini API"],
                  ["apsaravox", "ApsaraVox"],
                  ["voxcpm2", "VoxCPM2"],
                ] as const
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  role="menuitemradio"
                  aria-checked={generationEngine === mode}
                  onClick={() => handleSelectGenerationEngine(mode)}
                  className={`w-full px-2.5 py-1.5 rounded-md text-[11px] font-semibold flex items-center justify-between transition-colors ${
                    generationEngine === mode
                      ? mode === "gemini"
                        ? "bg-sky-500/30 border border-sky-400 text-sky-100"
                        : mode === "apsaravox"
                        ? "bg-emerald-500/25 border border-emerald-400 text-emerald-100"
                        : "bg-amber-500/25 border border-amber-400 text-amber-100"
                      : "bg-[#0B0E14] border border-white/10 text-slate-300 hover:text-white hover:bg-white/10"
                  }`}
                >
                  <span>{label}</span>
                  {generationEngine === mode && <Check className="w-3 h-3 shrink-0" />}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* 1. ប្រភេទរឿង */}
        <div className="px-1.5 py-1.5 rounded-lg bg-white/[0.03] border border-white/5 space-y-1">
          <div className="flex items-center gap-2 text-[11px] font-medium text-slate-200">
            <BookOpen className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            <span>ប្រភេទរឿង</span>
          </div>
          <div className="grid grid-cols-3 gap-1">
            {(
              [
                ["palace", "បុរាណ/រាជវាំង"],
                ["wuxia", "គុននិយម"],
                ["modern", "សម័យទំនើប"],
              ] as const
            ).map(([genre, label]) => (
              <button
                key={genre}
                type="button"
                role="menuitemradio"
                aria-checked={dramaGenre === genre}
                onClick={() => setDramaGenre(genre)}
                className={`px-1.5 py-1.5 rounded-md text-[10px] font-medium transition-colors text-center ${
                  dramaGenre === genre
                    ? "bg-sky-500/25 border border-sky-500/50 text-sky-200"
                    : "bg-[#0B0E14] border border-white/10 text-slate-400 hover:text-white hover:bg-white/10"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* 2. ម៉ាស៊ីនសំឡេង */}
        <div className="px-1.5 py-1.5 rounded-lg bg-white/[0.03] border border-white/5 space-y-1">
          <div className="flex items-center gap-2 text-[11px] font-medium text-slate-200">
            <AudioLines className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span>ម៉ាស៊ីនសំឡេង</span>
          </div>
          <div className="grid grid-cols-2 gap-1">
            {(
              [
                ["auto", "ApsaraVox 47"],
                ["voxcpm2", "VoxCPM2"],
                ["gemini", "Gemini TTS"],
                ["edge", "Neural ខ្មែរ"],
              ] as const
            ).map(([engine, label]) => (
              <button
                key={engine}
                type="button"
                role="menuitemradio"
                aria-checked={dubEngine === engine}
                onClick={() => setDubEngine(engine)}
                className={`px-1.5 py-1.5 rounded-md text-[10px] font-medium transition-colors text-center ${
                  dubEngine === engine
                    ? "bg-amber-500/25 border border-amber-500/50 text-amber-200"
                    : "bg-[#0B0E14] border border-white/10 text-slate-400 hover:text-white hover:bg-white/10"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* 3. ល្បឿន */}
        <div className="px-1.5 py-1.5 rounded-lg bg-white/[0.03] border border-white/5 space-y-1">
          <div className="flex items-center gap-2 text-[11px] font-medium text-slate-200">
            <Gauge className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            <span>ល្បឿនស្តាប់ &amp; បំបែកឃ្លា</span>
          </div>
          <div className="grid grid-cols-3 gap-1">
            {(
              [
                ["lightning", "⚡ រន្ទះបាញ់"],
                ["turbo", "Turbo"],
                ["accurate", "ច្បាស់"],
              ] as const
            ).map(([speed, label]) => (
              <button
                key={speed}
                type="button"
                role="menuitemradio"
                aria-checked={transcribeSpeed === speed}
                onClick={() => setTranscribeSpeed(speed)}
                className={`px-1.5 py-1.5 rounded-md text-[10px] font-medium transition-colors text-center ${
                  transcribeSpeed === speed
                    ? "bg-sky-500/25 border border-sky-500/50 text-sky-200"
                    : "bg-[#0B0E14] border border-white/10 text-slate-400 hover:text-white hover:bg-white/10"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* 4. ស្វ័យប្រវត្តិទាំងស្រុង */}
        <button
          type="button"
          role="menuitemcheckbox"
          aria-checked={autoExtractOnUpload}
          onClick={() => setAutoExtractOnUpload((v) => !v)}
          className="w-full px-2.5 py-2 rounded-lg hover:bg-white/10 text-xs font-medium text-slate-200 flex items-center justify-between gap-2 transition-colors text-left"
        >
          <span className="flex items-center gap-2.5">
            <Zap
              className={`w-4 h-4 shrink-0 ${
                autoExtractOnUpload ? "text-amber-400" : "text-slate-400"
              }`}
            />
            <span>ស្វ័យប្រវត្តិទាំងស្រុង</span>
          </span>
          <span
            className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${
              autoExtractOnUpload
                ? "bg-amber-500/20 text-amber-300 border border-amber-500/40"
                : "bg-white/5 text-slate-400 border border-white/10"
            }`}
          >
            {autoExtractOnUpload ? "បើក" : "បិទ"}
          </span>
        </button>

        {/* 5. Auto Render FHD */}
        <button
          type="button"
          role="menuitemcheckbox"
          aria-checked={autoRenderFhdOnDub}
          onClick={() => setAutoRenderFhdOnDub((v) => !v)}
          className="w-full px-2.5 py-2 rounded-lg hover:bg-white/10 text-xs font-medium text-slate-200 flex items-center justify-between gap-2 transition-colors text-left"
        >
          <span className="flex items-center gap-2.5">
            <Film
              className={`w-4 h-4 shrink-0 ${
                autoRenderFhdOnDub ? "text-amber-400" : "text-slate-400"
              }`}
            />
            <span>⚡ Auto Render FHD</span>
          </span>
          <span
            className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${
              autoRenderFhdOnDub
                ? "bg-amber-500/20 text-amber-300 border border-amber-500/40"
                : "bg-white/5 text-slate-400 border border-white/10"
            }`}
          >
            {autoRenderFhdOnDub ? "បើក" : "បិទ"}
          </span>
        </button>

        {/* 6. ស្តាប់ & បំបែកឃ្លា */}
        <button
          type="button"
          role="menuitem"
          disabled={
            isAutoPipelineRunning ||
            isBatchSynthesizing ||
            isAutoRenderingFhd ||
            isBatchRunning
          }
          onClick={() => {
            setDubMenuAnchor(null);
            void handleAutoTranscribeAndTranslate();
          }}
          className="w-full px-2.5 py-2 rounded-lg hover:bg-sky-500/15 disabled:opacity-50 text-xs font-medium text-sky-200 flex items-center gap-2.5 transition-colors text-left"
        >
          {isAutoPipelineRunning ? (
            <Loader2 className="w-4 h-4 animate-spin text-sky-300 shrink-0" />
          ) : (
            <Languages className="w-4 h-4 text-sky-400 shrink-0" />
          )}
          <span>
            {isAutoPipelineRunning
              ? "⚡ កំពុងស្តាប់ & បំបែកឃ្លា..."
              : mediaAnalysis
              ? "⚡ ស្តាប់ & បំបែកឃ្លាស្វ័យប្រវត្តិ"
              : "⚡ បកប្រែចិន → ខ្មែរ"}
          </span>
        </button>

        {/* 7. បង្កើតសំឡេង ApsaraVox */}
        <button
          type="button"
          role="menuitem"
          disabled={
            isBatchSynthesizing ||
            isAutoRenderingFhd ||
            isAutoPipelineRunning ||
            isBatchRunning ||
            cues.length === 0
          }
          onClick={() => {
            setDubMenuAnchor(null);
            void handleBatchSynthesize();
          }}
          className="w-full px-2.5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-xs font-semibold text-slate-950 flex items-center justify-between gap-2 transition-colors text-left"
        >
          <span className="flex items-center gap-2.5">
            {isBatchSynthesizing || isAutoRenderingFhd ? (
              <Loader2 className="w-4 h-4 animate-spin shrink-0" />
            ) : (
              <Volume2 className="w-4 h-4 shrink-0" />
            )}
            <span>
              {isAutoRenderingFhd
                ? `កំពុង Render FHD (${autoRenderProgress}%)`
                : isBatchSynthesizing
                ? "⚡ កំពុងបង្កើតសំឡេង..."
                : "⚡ បង្កើតសំឡេង ApsaraVox"}
            </span>
          </span>
          <span className="text-[10px] font-mono-tabular opacity-80">
            {cues.length} ឃ្លា
          </span>
        </button>
      </DraggableFloatingWindow>

      <DraggableFloatingWindow
        isOpen={Boolean(exportMenuAnchor)}
        initialX={exportMenuAnchor?.x ?? 380}
        initialY={(exportMenuAnchor?.y ?? 70) + 4}
        initialWidth={292}
        initialHeight="auto"
        minWidth={230}
        minHeight={150}
        anchorMode="center-top"
        zIndex={125}
        title={`៤. តម្រៀប & នាំចេញ (${RESOLUTION_PRESETS[resolutionTier].label})`}
        accent="violet"
        role="menu"
        ariaLabel="៤. តម្រៀប និងនាំចេញ"
        dataDropletMenu={true}
        windowRef={exportMenuPopoverRef}
        onMouseEnter={cancelCloseExportMenu}
        onMouseLeave={scheduleCloseExportMenu}
        onPinFromMoveOrResize={() => setExportMenuPinned(true)}
        onInteractChange={(active) => {
          floatingWindowInteractingRef.current = active;
        }}
        onClose={() => {
          setExportMenuAnchor(null);
          setExportMenuPinned(false);
        }}
        className="water-droplet-panel water-droplet-violet animate-tooltip-zoom-out"
        bodyClassName="p-3 space-y-1.5"
      >
        <button
          type="button"
          role="menuitem"
          disabled={cues.length === 0}
          onClick={() => {
            setExportMenuAnchor(null);
            handleSmartAutoArrange();
          }}
          className="w-full px-2.5 py-2 rounded-lg hover:bg-sky-500/15 disabled:opacity-50 text-xs font-medium text-sky-200 flex items-center gap-2.5 transition-colors text-left"
        >
          <Sparkles className="w-4 h-4 text-sky-400 shrink-0" />
          <span>តម្រៀបកុំឱ្យជាន់</span>
        </button>

        <button
          type="button"
          role="menuitem"
          disabled={cues.length === 0}
          onClick={() => {
            setExportMenuAnchor(null);
            handleDownloadCurrentSrt();
          }}
          className="w-full px-2.5 py-2 rounded-lg hover:bg-white/10 disabled:opacity-50 text-xs font-medium text-slate-200 flex items-center justify-between gap-2 transition-colors text-left"
        >
          <span className="flex items-center gap-2.5">
            <FileText className="w-4 h-4 text-slate-300 shrink-0" />
            <span>នាំចេញ SRT</span>
          </span>
          <span className="text-[10px] text-slate-400">
            {showBilingual ? "ចិន + ខ្មែរ" : "តែខ្មែរ"}
          </span>
        </button>

        <button
          type="button"
          role="menuitem"
          onClick={() => {
            setExportMenuAnchor(null);
            setExportMenuPinned(false);
            setFolderWindowAnchor({
              x: exportMenuAnchor?.x ?? 460,
              y: exportMenuAnchor?.y ?? 70,
            });
          }}
          className="w-full px-2.5 py-2 rounded-lg hover:bg-emerald-500/15 text-xs font-medium text-emerald-200 flex items-center justify-between gap-2 transition-colors text-left"
        >
          <span className="flex items-center gap-2.5 min-w-0">
            <FolderOpen className="w-4 h-4 text-emerald-400 shrink-0" />
            <span className="truncate">
              {folderState.folderName ? "Folder រក្សាទុក" : "ជ្រើស Folder រក្សាទុក"}
            </span>
          </span>
          <span className="text-[10px] text-slate-300 truncate max-w-[100px]">
            {folderState.folderName ? getActiveFolderLabel() : "Downloads"}
          </span>
        </button>

        <button
          type="button"
          role="menuitem"
          onClick={() => {
            setExportMenuAnchor(null);
            setIsExportOpen(true);
          }}
          className="w-full px-2.5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-xs font-semibold text-slate-950 flex items-center justify-between gap-2 transition-colors text-left"
        >
          <span className="flex items-center gap-2.5">
            <Download className="w-4 h-4 shrink-0" />
            <span>នាំចេញ MP4</span>
          </span>
          <span className="text-[10px] font-mono-tabular opacity-80">
            {renderDims.width}×{renderDims.height}
          </span>
        </button>
      </DraggableFloatingWindow>

      <DraggableFloatingWindow
        isOpen={Boolean(styleMenuAnchor)}
        initialX={styleMenuAnchor?.x ?? 450}
        initialY={(styleMenuAnchor?.y ?? 70) + 4}
        initialWidth={326}
        initialHeight="auto"
        minWidth={240}
        minHeight={220}
        anchorMode="center-top"
        zIndex={125}
        title="ស្ទីលផ្ទាំង & ប៊ូតុង (៥ ស្ទីល)"
        accent="amber"
        role="menu"
        ariaLabel="ស្ទីលផ្ទាំងកម្មវិធី និងប៊ូតុង ៥ ស្ទីល"
        dataDropletMenu={true}
        windowRef={styleMenuPopoverRef}
        onMouseEnter={cancelCloseStyleMenu}
        onMouseLeave={scheduleCloseStyleMenu}
        onPinFromMoveOrResize={() => setStyleMenuPinned(true)}
        onInteractChange={(active) => {
          floatingWindowInteractingRef.current = active;
        }}
        onClose={() => {
          setStyleMenuAnchor(null);
          setStyleMenuPinned(false);
        }}
        className="water-droplet-panel water-droplet-amber animate-tooltip-zoom-out"
        bodyClassName="p-3.5 space-y-3"
      >
        {(panelTheme !== "midnight" || buttonStyle !== "orb3d") && (
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => {
                setPanelTheme("midnight");
                setButtonStyle("orb3d");
              }}
              className="text-[10px] text-slate-300 hover:text-amber-200 flex items-center gap-1"
            >
              <RotateCcw className="w-3 h-3" />
              <span>កំណត់ស្ទីលដើម</span>
            </button>
          </div>
        )}

        {/* 5 App Panel Styles */}
        <div className="space-y-1.5">
          <div className="text-[11px] font-medium text-slate-300 px-1">
            ស្ទីលផ្ទាំងកម្មវិធី (៥ ស្ទីល)
          </div>
          <div className="space-y-1">
            {PANEL_THEME_OPTIONS.map((opt) => {
              const active = panelTheme === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={active}
                  onClick={() => setPanelTheme(opt.id)}
                  className={`w-full px-2.5 py-1.5 rounded-lg border text-xs flex items-center justify-between gap-2 transition-all ${
                    active
                      ? "bg-amber-500/20 border-amber-400/70 text-amber-200 font-semibold"
                      : "bg-[#0B0E14] border-white/10 text-slate-200 hover:border-white/25 hover:bg-white/5"
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-4 h-4 rounded-md border border-white/30 shrink-0 flex items-center justify-center"
                      style={{ backgroundColor: opt.bgPreview }}
                    >
                      <span
                        className="w-1.5 h-1.5 rounded-full"
                        style={{ backgroundColor: opt.accentPreview }}
                      />
                    </span>
                    <span className="truncate">{opt.label}</span>
                  </span>
                  {active && <Check className="w-3.5 h-3.5 text-amber-300 shrink-0" />}
                </button>
              );
            })}
          </div>
        </div>

        {/* 5 Button Styles */}
        <div className="space-y-1.5 pt-1 border-t border-white/10">
          <div className="text-[11px] font-medium text-slate-300 px-1">
            ស្ទីលប៊ូតុង (៥ ស្ទីល)
          </div>
          <div className="space-y-1">
            {BUTTON_STYLE_OPTIONS.map((opt) => {
              const active = buttonStyle === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={active}
                  onClick={() => setButtonStyle(opt.id)}
                  className={`w-full px-2.5 py-1.5 rounded-lg border text-xs flex items-center justify-between gap-2 transition-all ${
                    active
                      ? "bg-sky-500/20 border-sky-400/70 text-sky-200 font-semibold"
                      : "bg-[#0B0E14] border-white/10 text-slate-200 hover:border-white/25 hover:bg-white/5"
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <span className={`w-4 h-4 shrink-0 ${opt.previewClass}`} />
                    <span className="truncate">{opt.label}</span>
                  </span>
                  {active && <Check className="w-3.5 h-3.5 text-sky-300 shrink-0" />}
                </button>
              );
            })}
          </div>
        </div>
      </DraggableFloatingWindow>

      <DraggableFloatingWindow
        isOpen={Boolean(layoutMenuAnchor)}
        initialX={layoutMenuAnchor?.x ?? 520}
        initialY={(layoutMenuAnchor?.y ?? 70) + 4}
        initialWidth={304}
        initialHeight="auto"
        minWidth={240}
        minHeight={160}
        anchorMode="center-top"
        zIndex={125}
        title="រៀបចំ & ទំហំផ្ទាំងស្វ័យប្រវត្តិ"
        accent="emerald"
        role="menu"
        ariaLabel="រៀបចំ និងទំហំផ្ទាំងកម្មវិធី"
        dataDropletMenu={true}
        windowRef={layoutMenuPopoverRef}
        onMouseEnter={cancelCloseLayoutMenu}
        onMouseLeave={scheduleCloseLayoutMenu}
        onPinFromMoveOrResize={() => setLayoutMenuPinned(true)}
        onInteractChange={(active) => {
          floatingWindowInteractingRef.current = active;
        }}
        onClose={() => {
          setLayoutMenuAnchor(null);
          setLayoutMenuPinned(false);
        }}
        className="water-droplet-panel water-droplet-emerald animate-tooltip-zoom-out"
        bodyClassName="p-3 space-y-2"
      >
        <p className="text-[11px] text-slate-300 leading-relaxed px-1">
          គ្រប់ផ្ទាំងអាចចាប់អូសដាក់កន្លែងណាក៏បាន និងទាញគែម/ជ្រុងទាំង ៨ ទិសដើម្បីបង្រួមតូច ឬពង្រីកធំ។
        </p>

        <button
          type="button"
          role="menuitemcheckbox"
          aria-checked={autoScalePanels}
          onClick={() => setAutoScalePanels((v) => !v)}
          className="w-full px-2.5 py-2 rounded-lg hover:bg-white/10 text-xs font-medium text-slate-200 flex items-center justify-between gap-2 transition-colors text-left"
        >
          <span className="flex items-center gap-2">
            <Sparkles
              className={`w-4 h-4 shrink-0 ${
                autoScalePanels ? "text-emerald-400" : "text-slate-400"
              }`}
            />
            <span>បង្រួម/ពង្រីកផ្ទាំងស្វ័យប្រវត្តិ</span>
          </span>
          <span
            className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${
              autoScalePanels
                ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
                : "bg-white/5 text-slate-400 border border-white/10"
            }`}
          >
            {autoScalePanels ? "បើក" : "បិទ"}
          </span>
        </button>

        <button
          type="button"
          role="menuitem"
          onClick={() => {
            resetAllPanelsToAutoLayout();
            setLayoutMenuAnchor(null);
            setLayoutMenuPinned(false);
          }}
          className="w-full px-2.5 py-2 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-xs font-semibold text-emerald-200 flex items-center justify-center gap-2 transition-colors"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>តម្រៀប &amp; កំណត់ទំហំដើមគ្រប់ផ្ទាំង</span>
        </button>
      </DraggableFloatingWindow>

      <DraggableFloatingWindow
        isOpen={Boolean(cueMenuAnchor)}
        initialX={cueMenuAnchor?.x ?? 560}
        initialY={(cueMenuAnchor?.y ?? 70) + 4}
        initialWidth={430}
        initialHeight={560}
        minWidth={300}
        minHeight={260}
        anchorMode="center-top"
        zIndex={125}
        title="កែសម្រួលឃ្លា & សំឡេងតួអង្គ"
        accent="rose"
        role="dialog"
        ariaLabel="កែសម្រួលឃ្លា និងសំឡេងតួអង្គ"
        dataDropletMenu={true}
        windowRef={cueMenuPopoverRef}
        onInteractChange={(active) => {
          floatingWindowInteractingRef.current = active;
        }}
        onClose={() => setCueMenuAnchor(null)}
        className="water-droplet-panel water-droplet-rose animate-tooltip-zoom-out"
        bodyClassName="overflow-hidden flex flex-col"
      >
        <CueInspector
          cue={selectedCue}
          characters={characters}
          onUpdateCue={handleUpdateCue}
          onRetranslateCue={handleRetranslateCue}
          onSynthesizeCue={handleSynthesizeCueById}
          onStretchCueToDub={handleStretchCueToDub}
          onDeleteCue={handleDeleteCue}
          isTranslatingCueId={translatingCueId}
          embedded={true}
        />
      </DraggableFloatingWindow>

      <SaveFolderPickerWindow
        isOpen={Boolean(folderWindowAnchor)}
        anchorX={folderWindowAnchor?.x}
        anchorY={folderWindowAnchor ? folderWindowAnchor.y + 4 : undefined}
        onInteractChange={(active) => {
          floatingWindowInteractingRef.current = active;
        }}
        onClose={() => setFolderWindowAnchor(null)}
      />

      {/* Synchronized Clean BGM Audio Element */}
      <audio ref={bgmAudioRef} src={bgmAudioUrl ?? undefined} className="hidden" />

      {/* Hidden File Inputs */}
      <input
        ref={videoInputRef}
        type="file"
        accept="video/*,audio/*"
        multiple
        className="hidden"
        onChange={(e) => {
          const files = e.target.files;
          if (files && files.length > 1) {
            handleAddBatchFiles(files);
          } else if (files && files.length === 1) {
            void handleVideoFileUpload(files[0]);
          }
          e.target.value = "";
        }}
      />
      <input
        ref={batchVideoInputRef}
        type="file"
        accept="video/*,audio/*"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            handleAddBatchFiles(e.target.files);
          }
          e.target.value = "";
        }}
      />
      <input
        ref={bgmInputRef}
        type="file"
        accept="video/*,audio/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) {
            void handleVideoFileUpload(file, { skipAutoExtract: true }).then(() =>
              handleRemoveVocals(file)
            );
          }
          e.target.value = "";
        }}
      />
      <input
        ref={srtInputRef}
        type="file"
        accept=".srt,.vtt,.txt"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) {
            void file.text().then((txt) => handleImportSrtText(txt));
          }
          e.target.value = "";
        }}
      />

      {/* Main Content View */}
      {activeTab === "studio" && (
        <main
          onDragOver={(e) => {
            e.preventDefault();
          }}
          onDrop={(e) => {
            e.preventDefault();
            const files = e.dataTransfer.files;
            if (!files || files.length === 0) return;
            if (files.length === 1) {
              void handleVideoFileUpload(files[0]);
            } else {
              handleAddBatchFiles(files);
            }
          }}
          className="flex-1 max-w-[1680px] w-full mx-auto px-4 md:px-6 py-4 space-y-4"
        >
          {/* Live Status / Error Notice */}
          {statusNotice && (
            <div
              className={`px-4 py-2 rounded-lg border text-xs space-y-1.5 ${
                statusNotice.type === "error"
                  ? "bg-rose-500/10 border-rose-500/40 text-rose-300"
                  : statusNotice.type === "success"
                  ? "bg-emerald-500/10 border-emerald-500/40 text-emerald-300"
                  : "bg-amber-500/10 border-amber-500/40 text-amber-200"
              }`}
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 min-w-0">
                  {isAutoRenderingFhd ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0 text-amber-400" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span className="truncate">{statusNotice.message}</span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {isAutoRenderingFhd && (
                    <span className="font-mono-tabular text-amber-300 font-semibold">
                      {autoRenderProgress}%
                    </span>
                  )}
                  {isAutoRenderingFhd ||
                  isBatchSynthesizing ||
                  isAutoPipelineRunning ||
                  isRemovingVocals ? (
                    <button
                      type="button"
                      onClick={handleCancelAndCloseCurrentVideo}
                      className="px-2 py-0.5 rounded border border-rose-500/40 bg-rose-500/15 hover:bg-rose-500/25 text-rose-200 text-xs flex items-center gap-1 whitespace-nowrap"
                      title="បោះបង់ដំណើរការ និងបិទវីដេអូនេះភ្លាមៗ"
                    >
                      <X className="w-3 h-3" />
                      <span>បោះបង់</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setStatusNotice(null)}
                      className="text-slate-400 hover:text-white text-xs shrink-0"
                    >
                      បិទ
                    </button>
                  )}
                </div>
              </div>
              {isAutoRenderingFhd && (
                <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-amber-500 transition-all"
                    style={{ width: `${Math.min(100, Math.max(0, autoRenderProgress))}%` }}
                  />
                </div>
              )}
            </div>
          )}

          {/* Free Draggable & Auto-Resizable Studio Canvas */}
          <div
            ref={studioCanvasRef}
            style={{
              minHeight: `${computeCanvasHeight(
                isBatchPanelOpen
                  ? [studioPanels.stage, studioPanels.batch, studioPanels.timeline]
                  : [studioPanels.stage, studioPanels.timeline],
                studioCanvasDims.height
              )}px`,
            }}
            className="relative w-full"
          >
            {/* 1. Video Stage Panel */}
            <FreeWorkspacePanel
              id="studio-stage"
              title="ផ្ទាំងមើលវីដេអូ 1080p / 8K"
              subtitle={`${renderDims.width}×${renderDims.height} · ${renderDims.ratioLabel}`}
              icon={<Clapperboard className="w-3.5 h-3.5 text-amber-400" />}
              accent="amber"
              x={studioPanels.stage.x}
              y={studioPanels.stage.y}
              width={studioPanels.stage.width}
              height={studioPanels.stage.height}
              minWidth={studioPanels.stage.minWidth}
              minHeight={studioPanels.stage.minHeight}
              canvasWidth={studioCanvasDims.width}
              canvasHeight={studioCanvasDims.height}
              zIndex={10 + studioPanelOrder.indexOf("stage")}
              isMinimized={Boolean(studioPanels.stage.isMinimized)}
              isCustom={Boolean(
                studioPanels.stage.customMoved || studioPanels.stage.customResized
              )}
              autoScaleEnabled={autoScalePanels}
              designMinWidth={420}
              onFocus={() => bringStudioPanelToFront("stage")}
              onChangeBounds={(next) =>
                setStudioPanels((prev) => ({
                  ...prev,
                  stage: {
                    ...prev.stage,
                    x: next.x,
                    y: next.y,
                    width: next.width,
                    height: next.height ?? prev.stage.height,
                    customMoved: prev.stage.customMoved || next.moved,
                    customResized: prev.stage.customResized || next.resized,
                  },
                }))
              }
              onAutoFit={() => resetStudioPanel("stage")}
              onToggleMinimize={() =>
                setStudioPanels((prev) => ({
                  ...prev,
                  stage: { ...prev.stage, isMinimized: !prev.stage.isMinimized },
                }))
              }
              onReset={() => resetStudioPanel("stage")}
              bodyClassName="flex flex-col overflow-hidden"
            >
              <Stage1080Player
                fillContainer={true}
                videoRef={videoRef}
                videoUrl={videoUrl}
                sampleSlides={SAMPLE_SCENE_SLIDES}
                currentTime={currentTime}
                duration={duration}
                isPlaying={isPlaying}
                activeCue={activeCue}
                showBilingual={showBilingual}
                subtitleTransform={subtitleTransform}
                subtitleBg={subtitleBg}
                subtitleStyle={subtitleStyle}
                waveformPeaks={waveformPeaks}
                peaksPerSec={peaksPerSec}
                originalVolume={originalVolume}
                dubVolume={dubVolume}
                autoDucking={autoDucking}
                playbackSpeed={playbackSpeed}
                isTheater={false}
                hasCleanBgm={Boolean(bgmAudioUrl)}
                useBgmOnly={useBgmOnly}
                platformFormat={platformFormat}
                resolutionTier={resolutionTier}
                videoFitMode={videoFitMode}
                sourceVideoSize={sourceVideoSize}
                onChangePlatformFormat={setPlatformFormat}
                onChangeResolutionTier={setResolutionTier}
                onChangeVideoFitMode={setVideoFitMode}
                onVideoLoadedMetadata={(width, height) => {
                  const sz = { width, height };
                  setSourceVideoSize(sz);
                  if (activeBatchIdRef.current) {
                    const activeId = activeBatchIdRef.current;
                    updateBatchItems((prev) =>
                      prev.map((it) =>
                        it.id === activeId ? { ...it, sourceVideoSize: sz } : it
                      )
                    );
                  }
                }}
                onTogglePlay={handleTogglePlay}
                onSeek={handleSeek}
                onPrevCue={handlePrevCue}
                onNextCue={handleNextCue}
                onToggleBilingual={() => setShowBilingual((b) => !b)}
                onChangeSubtitleTransform={setSubtitleTransform}
                onChangeSubtitleBg={setSubtitleBg}
                onToggleSubtitleStyle={() =>
                  setSubtitleStyle((st) => (st === "kinetic" ? "classic" : "kinetic"))
                }
                onChangeOriginalVolume={setOriginalVolume}
                onChangeDubVolume={setDubVolume}
                onToggleAutoDucking={() => setAutoDucking((d) => !d)}
                onChangePlaybackSpeed={setPlaybackSpeed}
                onToggleTheater={() => setActiveTab("theater")}
                onToggleUseBgmOnly={setUseBgmOnly}
                onDownloadCleanBgm={handleDownloadCleanBgm}
                logoConfig={logoConfig}
                onChangeLogoConfig={setLogoConfig}
                adBannerConfig={adBannerConfig}
                onChangeAdBannerConfig={setAdBannerConfig}
                textMaskConfig={textMaskConfig}
                onChangeTextMaskConfig={setTextMaskConfig}
              />
            </FreeWorkspacePanel>

            {/* 2. Batch Queue Panel (when Open) */}
            {isBatchPanelOpen && (
              <FreeWorkspacePanel
                id="studio-batch"
                title="បញ្ជីភាគ Batch Queue"
                subtitle={`${batchItems.filter((i) => i.status === "done").length}/${batchItems.length}`}
                icon={<ListVideo className="w-3.5 h-3.5 text-amber-400" />}
                accent="amber"
                x={studioPanels.batch.x}
                y={studioPanels.batch.y}
                width={studioPanels.batch.width}
                height={studioPanels.batch.height}
                minWidth={studioPanels.batch.minWidth}
                minHeight={studioPanels.batch.minHeight}
                canvasWidth={studioCanvasDims.width}
                canvasHeight={studioCanvasDims.height}
                zIndex={10 + studioPanelOrder.indexOf("batch")}
                isMinimized={Boolean(studioPanels.batch.isMinimized)}
                isCustom={Boolean(
                  studioPanels.batch.customMoved || studioPanels.batch.customResized
                )}
                autoScaleEnabled={autoScalePanels}
                designMinWidth={320}
                onFocus={() => bringStudioPanelToFront("batch")}
                onChangeBounds={(next) =>
                  setStudioPanels((prev) => ({
                    ...prev,
                    batch: {
                      ...prev.batch,
                      x: next.x,
                      y: next.y,
                      width: next.width,
                      height: next.height ?? prev.batch.height,
                      customMoved: prev.batch.customMoved || next.moved,
                      customResized: prev.batch.customResized || next.resized,
                    },
                  }))
                }
                onAutoFit={() => resetStudioPanel("batch")}
                onToggleMinimize={() =>
                  setStudioPanels((prev) => ({
                    ...prev,
                    batch: { ...prev.batch, isMinimized: !prev.batch.isMinimized },
                  }))
                }
                onReset={() => resetStudioPanel("batch")}
                onClose={() => setIsBatchPanelOpen(false)}
                bodyClassName="flex flex-col overflow-hidden"
              >
                <BatchQueuePanel
                  fillContainer={true}
                  items={batchItems}
                  activeItemId={activeBatchId}
                  isRunning={isBatchRunning}
                  autoStartOnAdd={batchAutoStart}
                  autoRemoveVocals={batchAutoRemoveVocals}
                  autoRenderFhd={batchAutoRenderFhd}
                  autoCleanupAfterDownload={autoCleanupAfterDownload}
                  onToggleAutoStartOnAdd={setBatchAutoStart}
                  onToggleAutoRemoveVocals={setBatchAutoRemoveVocals}
                  onToggleAutoRenderFhd={setBatchAutoRenderFhd}
                  onToggleAutoCleanupAfterDownload={setAutoCleanupAfterDownload}
                  onAddFiles={handleAddBatchFiles}
                  onStartBatch={() => void runBatchQueue()}
                  onStopBatch={handleStopBatch}
                  onSelectItem={(id) => {
                    const found = batchItemsRef.current.find((it) => it.id === id);
                    if (found) loadBatchItemOntoStage(found);
                  }}
                  onRetryItem={handleRetryBatchItem}
                  onRemoveItem={handleRemoveBatchItem}
                  onClearCompleted={handleClearCompletedBatch}
                  onExportItemMp4={handleExportBatchItemMp4}
                  onDownloadItemSrt={handleDownloadBatchItemSrt}
                  onClosePanel={() => setIsBatchPanelOpen(false)}
                  onOpenFolderWindow={() =>
                    setFolderWindowAnchor({
                      x: typeof window !== "undefined" ? Math.round(window.innerWidth / 2) : 640,
                      y: typeof window !== "undefined" ? Math.round(window.innerHeight / 2) - 240 : 120,
                    })
                  }
                />
              </FreeWorkspacePanel>
            )}

            {/* 3. Drag & Stretch Waveform Timeline Panel */}
            <FreeWorkspacePanel
              id="studio-timeline"
              title="ខ្សែពេលវេលា & រលកសំឡេង Timeline"
              subtitle={`${cues.length} ឃ្លា`}
              icon={<AudioLines className="w-3.5 h-3.5 text-sky-400" />}
              accent="sky"
              x={studioPanels.timeline.x}
              y={studioPanels.timeline.y}
              width={studioPanels.timeline.width}
              height={studioPanels.timeline.height}
              minWidth={studioPanels.timeline.minWidth}
              minHeight={studioPanels.timeline.minHeight}
              canvasWidth={studioCanvasDims.width}
              canvasHeight={studioCanvasDims.height}
              zIndex={10 + studioPanelOrder.indexOf("timeline")}
              isMinimized={Boolean(studioPanels.timeline.isMinimized)}
              isCustom={Boolean(
                studioPanels.timeline.customMoved || studioPanels.timeline.customResized
              )}
              autoScaleEnabled={autoScalePanels}
              designMinWidth={560}
              onFocus={() => bringStudioPanelToFront("timeline")}
              onChangeBounds={(next) =>
                setStudioPanels((prev) => ({
                  ...prev,
                  timeline: {
                    ...prev.timeline,
                    x: next.x,
                    y: next.y,
                    width: next.width,
                    height: next.height ?? prev.timeline.height,
                    customMoved: prev.timeline.customMoved || next.moved,
                    customResized: prev.timeline.customResized || next.resized,
                  },
                }))
              }
              onAutoFit={() => resetStudioPanel("timeline")}
              onToggleMinimize={() =>
                setStudioPanels((prev) => ({
                  ...prev,
                  timeline: {
                    ...prev.timeline,
                    isMinimized: !prev.timeline.isMinimized,
                  },
                }))
              }
              onReset={() => resetStudioPanel("timeline")}
              bodyClassName="flex flex-col overflow-auto"
            >
              <DragStretchTimeline
                fillContainer={true}
                onOpenStateChange={setIsTimelineOpen}
                cues={cues}
                characters={characters}
                selectedCueId={selectedCueId}
                currentTime={currentTime}
                duration={duration}
                waveformPeaks={waveformPeaks}
                peaksPerSec={peaksPerSec}
                antiOverlapEnabled={antiOverlapEnabled}
                onToggleAntiOverlap={() => setAntiOverlapEnabled((v) => !v)}
                onSmartAutoArrange={handleSmartAutoArrange}
                onSelectCue={setSelectedCueId}
                onUpdateCueTiming={handleUpdateCueTiming}
                onStretchCueToDub={handleStretchCueToDub}
                onSeek={handleSeek}
                onAddCueAtPlayhead={handleAddCueAtPlayhead}
                onSplitCueAtPlayhead={handleSplitCueAtPlayhead}
              />
            </FreeWorkspacePanel>
          </div>
        </main>
      )}

      {activeTab === "voices" && (
        <VoiceCastingPanel
          characters={characters}
          onAssignVoiceToCharacter={handleAssignVoiceToCharacter}
          onAddCharacter={handleAddCharacter}
          autoScaleEnabled={autoScalePanels}
          resetSignal={subTabResetSignal}
        />
      )}

      {activeTab === "script" && (
        <ScriptTableView
          cues={cues}
          characters={characters}
          isBatchTranslating={isAutoPipelineRunning}
          isBatchSynthesizing={isBatchSynthesizing || isAutoRenderingFhd}
          onUpdateCue={handleUpdateCue}
          onSelectCueInStudio={(id, startSec) => {
            setSelectedCueId(id);
            handleSeek(startSec);
            setActiveTab("studio");
          }}
          onBatchTranslate={() => void handleAutoTranscribeAndTranslate()}
          onBatchSynthesize={() => void handleBatchSynthesize()}
          onImportSrtText={handleImportSrtText}
          onAddCue={handleAddCueAtPlayhead}
          autoScaleEnabled={autoScalePanels}
          resetSignal={subTabResetSignal}
        />
      )}

      {activeTab === "theater" && (
        <main className="flex-1 max-w-[1680px] w-full mx-auto px-4 md:px-6 py-4">
          <div
            ref={theaterCanvasRef}
            style={{
              minHeight: `${computeCanvasHeight(
                [theaterPanels.theater],
                theaterCanvasDims.height
              )}px`,
            }}
            className="relative w-full"
          >
            <FreeWorkspacePanel
              id="theater-stage"
              title={`${RESOLUTION_PRESETS[resolutionTier].label} Theater`}
              subtitle={`${renderDims.width}×${renderDims.height} · ${renderDims.ratioLabel}`}
              icon={<MonitorPlay className="w-3.5 h-3.5 text-violet-400" />}
              accent="violet"
              x={theaterPanels.theater.x}
              y={theaterPanels.theater.y}
              width={theaterPanels.theater.width}
              height={theaterPanels.theater.height}
              minWidth={theaterPanels.theater.minWidth}
              minHeight={theaterPanels.theater.minHeight}
              canvasWidth={theaterCanvasDims.width}
              canvasHeight={theaterCanvasDims.height}
              zIndex={12}
              isMinimized={Boolean(theaterPanels.theater.isMinimized)}
              isCustom={Boolean(
                theaterPanels.theater.customMoved || theaterPanels.theater.customResized
              )}
              autoScaleEnabled={autoScalePanels}
              designMinWidth={440}
              onFocus={() => {}}
              onChangeBounds={(next) =>
                setTheaterPanels((prev) => ({
                  theater: {
                    ...prev.theater,
                    x: next.x,
                    y: next.y,
                    width: next.width,
                    height: next.height ?? prev.theater.height,
                    customMoved: prev.theater.customMoved || next.moved,
                    customResized: prev.theater.customResized || next.resized,
                  },
                }))
              }
              onAutoFit={() =>
                setTheaterPanels(
                  computeDefaultTheaterLayout({
                    canvasWidth: theaterCanvasDims.width,
                    canvasHeight: theaterCanvasDims.height,
                    aspectRatio: renderDims.width / Math.max(1, renderDims.height),
                  })
                )
              }
              onToggleMinimize={() =>
                setTheaterPanels((prev) => ({
                  theater: {
                    ...prev.theater,
                    isMinimized: !prev.theater.isMinimized,
                  },
                }))
              }
              onReset={() =>
                setTheaterPanels(
                  computeDefaultTheaterLayout({
                    canvasWidth: theaterCanvasDims.width,
                    canvasHeight: theaterCanvasDims.height,
                    aspectRatio: renderDims.width / Math.max(1, renderDims.height),
                  })
                )
              }
              bodyClassName="flex flex-col overflow-hidden"
            >
              <Stage1080Player
                fillContainer={true}
                videoRef={videoRef}
                videoUrl={videoUrl}
                sampleSlides={SAMPLE_SCENE_SLIDES}
                currentTime={currentTime}
                duration={duration}
                isPlaying={isPlaying}
                activeCue={activeCue}
                showBilingual={showBilingual}
                subtitleTransform={subtitleTransform}
                subtitleBg={subtitleBg}
                subtitleStyle={subtitleStyle}
                waveformPeaks={waveformPeaks}
                peaksPerSec={peaksPerSec}
                originalVolume={originalVolume}
                dubVolume={dubVolume}
                autoDucking={autoDucking}
                playbackSpeed={playbackSpeed}
                isTheater={true}
                hasCleanBgm={Boolean(bgmAudioUrl)}
                useBgmOnly={useBgmOnly}
                platformFormat={platformFormat}
                resolutionTier={resolutionTier}
                videoFitMode={videoFitMode}
                sourceVideoSize={sourceVideoSize}
                onChangePlatformFormat={setPlatformFormat}
                onChangeResolutionTier={setResolutionTier}
                onChangeVideoFitMode={setVideoFitMode}
                onVideoLoadedMetadata={(width, height) =>
                  setSourceVideoSize({ width, height })
                }
                onTogglePlay={handleTogglePlay}
                onSeek={handleSeek}
                onPrevCue={handlePrevCue}
                onNextCue={handleNextCue}
                onToggleBilingual={() => setShowBilingual((b) => !b)}
                onChangeSubtitleTransform={setSubtitleTransform}
                onChangeSubtitleBg={setSubtitleBg}
                onToggleSubtitleStyle={() =>
                  setSubtitleStyle((st) => (st === "kinetic" ? "classic" : "kinetic"))
                }
                onChangeOriginalVolume={setOriginalVolume}
                onChangeDubVolume={setDubVolume}
                onToggleAutoDucking={() => setAutoDucking((d) => !d)}
                onChangePlaybackSpeed={setPlaybackSpeed}
                onToggleTheater={() => setActiveTab("studio")}
                onToggleUseBgmOnly={setUseBgmOnly}
                onDownloadCleanBgm={handleDownloadCleanBgm}
                logoConfig={logoConfig}
                onChangeLogoConfig={setLogoConfig}
                adBannerConfig={adBannerConfig}
                onChangeAdBannerConfig={setAdBannerConfig}
                textMaskConfig={textMaskConfig}
                onChangeTextMaskConfig={setTextMaskConfig}
              />
            </FreeWorkspacePanel>
          </div>
        </main>
      )}

      <Export1080Modal
        isOpen={isExportOpen}
        onClose={() => setIsExportOpen(false)}
        cues={cues}
        duration={duration}
        videoUrl={videoUrl}
        bgmAudioUrl={bgmAudioUrl}
        useBgmOnly={useBgmOnly}
        sampleSlides={SAMPLE_SCENE_SLIDES}
        showBilingual={showBilingual}
        subtitleTransform={subtitleTransform}
        subtitleBg={subtitleBg}
        subtitleStyle={subtitleStyle}
        waveformPeaks={waveformPeaks}
        peaksPerSec={peaksPerSec}
        originalVolume={originalVolume}
        dubVolume={dubVolume}
        platformFormat={platformFormat}
        resolutionTier={resolutionTier}
        videoFitMode={videoFitMode}
        sourceVideoSize={sourceVideoSize}
        onChangePlatformFormat={setPlatformFormat}
        onChangeResolutionTier={setResolutionTier}
        onChangeVideoFitMode={setVideoFitMode}
        onDownloadCleanBgm={handleDownloadCleanBgm}
        logoConfig={logoConfig}
        adBannerConfig={adBannerConfig}
        textMaskConfig={textMaskConfig}
        autoCleanupAfterDownload={autoCleanupAfterDownload}
        onToggleAutoCleanupAfterDownload={setAutoCleanupAfterDownload}
        onAfterVideoDownloaded={handleCleanupAfterModalVideoDownload}
        onOpenFolderWindow={() =>
          setFolderWindowAnchor({
            x: typeof window !== "undefined" ? Math.round(window.innerWidth / 2) : 640,
            y: typeof window !== "undefined" ? Math.round(window.innerHeight / 2) - 240 : 120,
          })
        }
      />
    </div>
  );
}
