import React, { useState } from "react";
import {
  AlertTriangle,
  Archive,
  ArrowUp,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileAudio,
  FileText,
  FileVideo,
  Folder,
  FolderCheck,
  FolderOpen,
  FolderPlus,
  History,
  KeyRound,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Unlink,
} from "lucide-react";
import { DraggableFloatingWindow } from "./FreePanelWindow";
import {
  clearSaveFolder,
  clearVirtualFolderFiles,
  createAndSelectSubfolder,
  downloadVirtualFileItem,
  downloadVirtualFolderAsZip,
  enterSubfolder,
  getActiveFolderLabel,
  navigateUpSubfolder,
  pickSaveFolder,
  refreshFolderEntries,
  removeVirtualFile,
  requestFolderPermission,
  selectVirtualFolder,
  setAutoSaveToFolder,
  setFolderConflictMode,
  setFolderFilenamePrefix,
  setTargetSubfolder,
  setUseVirtualFolderPrefix,
  useDownloadFolderState,
} from "../utils/downloadFolderManager";

interface SaveFolderPickerWindowProps {
  isOpen: boolean;
  onClose: () => void;
  anchorX?: number;
  anchorY?: number;
  onInteractChange?: (active: boolean) => void;
}

function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function formatClockTime(ts: number): string {
  try {
    return new Date(ts).toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
  } catch {
    return "";
  }
}

export const SaveFolderPickerWindow: React.FC<SaveFolderPickerWindowProps> = ({
  isOpen,
  onClose,
  anchorX,
  anchorY,
  onInteractChange,
}) => {
  const folder = useDownloadFolderState();
  const [newSubfolderName, setNewSubfolderName] = useState("");
  const [newVirtualFolderInput, setNewVirtualFolderInput] = useState("");
  const [activeSection, setActiveSection] = useState<"explorer" | "virtual" | "history">(
    () => (folder.isEmbeddedIframe ? "virtual" : "explorer")
  );
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [isZipping, setIsZipping] = useState(false);

  if (!isOpen) return null;

  const initialX =
    anchorX ??
    (typeof window !== "undefined" ? Math.round(window.innerWidth / 2) : 640);
  const initialY =
    anchorY ??
    (typeof window !== "undefined" ? Math.round(window.innerHeight / 2) : 400);

  const activePathLabel = getActiveFolderLabel();
  const hasFolder = Boolean(folder.folderName);
  const isReadyToWrite = hasFolder && folder.permissionState === "granted";
  const currentUrl = typeof window !== "undefined" ? window.location.href : "";
  const virtualFilesInActive = folder.virtualFiles.filter(
    (f) => f.folderName === folder.virtualFolderName
  );

  const handleCreateSubfolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSubfolderName.trim()) return;
    const ok = await createAndSelectSubfolder(newSubfolderName.trim());
    if (ok) {
      setNewSubfolderName("");
    }
  };

  const handleCreateVirtualFolder = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newVirtualFolderInput.trim()) return;
    selectVirtualFolder(newVirtualFolderInput.trim());
    setNewVirtualFolderInput("");
  };

  const handleCopyUrl = () => {
    if (!currentUrl || typeof navigator === "undefined" || !navigator.clipboard) return;
    void navigator.clipboard.writeText(currentUrl).then(() => {
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 2000);
    });
  };

  const handleDownloadZip = async () => {
    setIsZipping(true);
    try {
      await downloadVirtualFolderAsZip(folder.virtualFolderName);
    } finally {
      setIsZipping(false);
    }
  };

  return (
    <DraggableFloatingWindow
      isOpen={isOpen}
      initialX={initialX}
      initialY={initialY}
      initialWidth={580}
      initialHeight={650}
      minWidth={330}
      minHeight={360}
      anchorMode={anchorX !== undefined && anchorY !== undefined ? "center-top" : "center"}
      zIndex={135}
      title="កម្មវិធីជ្រើសរើស Folder រក្សាទុកឯកសារ"
      accent="emerald"
      role="dialog"
      ariaLabel="កម្មវិធីជ្រើសរើស Folder រក្សាទុកឯកសារពេលទាញយក"
      onInteractChange={onInteractChange}
      onClose={onClose}
      className="bg-[#121722]/98 border border-emerald-500/35 rounded-xl shadow-[0_24px_60px_rgba(0,0,0,0.75)] overflow-hidden"
      bodyClassName="p-4 space-y-3.5"
    >
      {/* Selected Folder Card */}
      <div className="p-3.5 rounded-xl bg-[#0B0E14] border border-white/10 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
                isReadyToWrite
                  ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                  : hasFolder
                  ? "bg-amber-500/15 border-amber-500/40 text-amber-300"
                  : "bg-sky-500/15 border-sky-500/30 text-sky-300"
              }`}
            >
              {isReadyToWrite ? (
                <FolderCheck className="w-5 h-5" />
              ) : (
                <FolderOpen className="w-5 h-5" />
              )}
            </div>
            <div className="min-w-0">
              <div className="text-[11px] text-slate-400">
                ទីតាំងរក្សាទុកឯកសារពេលទាញយក (MP4 · WAV · SRT)
              </div>
              <div className="text-sm font-semibold text-white truncate mt-0.5">
                {activePathLabel}
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                {isReadyToWrite ? (
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/35 text-[10px] font-medium text-emerald-300">
                    <ShieldCheck className="w-3 h-3" />
                    រក្សាទុកផ្ទាល់ចូល Folder
                  </span>
                ) : hasFolder ? (
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/35 text-[10px] font-medium text-amber-300">
                    <KeyRound className="w-3 h-3" />
                    ត្រូវការអនុញ្ញាតឡើងវិញ
                  </span>
                ) : folder.isEmbeddedIframe ? (
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-sky-500/15 border border-sky-500/35 text-[10px] font-medium text-sky-200">
                    <Archive className="w-3 h-3" />
                    Folder និម្មិតក្នុង Preview + Downloads
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-white/5 border border-white/10 text-[10px] font-medium text-slate-300">
                    ប្រើ Downloads ដើមរបស់ Browser
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => void pickSaveFolder()}
              className="px-3 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              <span>{hasFolder ? "ផ្លាស់ប្តូរ Folder" : "ជ្រើស Folder ពិត"}</span>
            </button>

            {hasFolder && folder.permissionState !== "granted" && (
              <button
                type="button"
                onClick={() => void requestFolderPermission()}
                className="px-2.5 py-2 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-200 font-medium text-xs flex items-center gap-1 transition-colors whitespace-nowrap"
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span>អនុញ្ញាត</span>
              </button>
            )}

            {hasFolder && (
              <button
                type="button"
                onClick={() => void clearSaveFolder()}
                title="ផ្តាច់ Folder ហើយត្រឡប់ទៅប្រើ Downloads ដើម"
                className="p-2 rounded-lg bg-white/5 hover:bg-rose-500/20 border border-white/10 hover:border-rose-500/40 text-slate-300 hover:text-rose-200 transition-colors"
              >
                <Unlink className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Full-Tab Helper Banner when running inside Preview iFrame */}
        {(folder.isEmbeddedIframe || folder.isIframeBlocked) && !hasFolder && (
          <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 space-y-2.5">
            <div className="flex items-start gap-2 text-[11px] text-amber-200 leading-relaxed">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-300" />
              <p>
                នៅក្នុងស៊ុម Preview (iFrame) Browser រារាំងការបើក Folder ផ្ទាល់លើកុំព្យូទ័រ។ អ្នកអាច{" "}
                <strong className="text-white">បើកកម្មវិធីក្នុងផ្ទាំង Browser ពេញ</strong>{" "}
                ដើម្បីជ្រើស Folder លើកុំព្យូទ័រផ្ទាល់ ឬប្រើ{" "}
                <strong className="text-emerald-300">Folder និម្មិត (.ZIP)</strong> ខាងក្រោមបានភ្លាមៗ!
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {currentUrl && (
                <a
                  href={currentUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>បើកក្នុងផ្ទាំង Browser ពេញ</span>
                </a>
              )}
              <button
                type="button"
                onClick={handleCopyUrl}
                className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 text-slate-100 font-medium text-xs inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                {copiedUrl ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-300" />
                    <span>បានចម្លងតំណ!</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>ចម្លងតំណ URL</span>
                  </>
                )}
              </button>
            </div>
          </div>
        )}

        {/* Non-iframe status alert */}
        {folder.statusMessage && !(folder.isIframeBlocked && !hasFolder) && (
          <div
            className={`px-3 py-2 rounded-lg border text-[11px] leading-relaxed flex items-start gap-2 ${
              folder.statusKind === "error"
                ? "bg-rose-500/10 border-rose-500/30 text-rose-200"
                : folder.statusKind === "warning" || !folder.isSupported
                ? "bg-amber-500/10 border-amber-500/30 text-amber-200"
                : folder.statusKind === "success"
                ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-200"
                : "bg-sky-500/10 border-sky-500/30 text-sky-200"
            }`}
          >
            {folder.statusKind === "success" ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            )}
            <p>{folder.statusMessage}</p>
          </div>
        )}
      </div>

      {/* Virtual Folder Selector (Always available, especially handy in iFrame Preview!) */}
      {!hasFolder && (
        <div className="p-3.5 rounded-xl bg-[#0B0E14] border border-sky-500/25 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-semibold text-sky-200 flex items-center gap-1.5">
              <Folder className="w-3.5 h-3.5 text-sky-400" />
              <span>ជ្រើស ឬបង្កើត Folder រៀបចំឯកសារ (Virtual Folder / .ZIP)</span>
            </div>
            <button
              type="button"
              onClick={() => void handleDownloadZip()}
              disabled={isZipping || virtualFilesInActive.length === 0}
              className="px-2.5 py-1 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 disabled:opacity-40 border border-sky-400/40 text-[11px] font-semibold text-sky-100 flex items-center gap-1.5 whitespace-nowrap transition-colors"
            >
              <Archive className="w-3.5 h-3.5 text-sky-300" />
              <span>
                {isZipping
                  ? "កំពុងខ្ចប់ .ZIP..."
                  : `ទាញយក Folder .ZIP (${virtualFilesInActive.length})`}
              </span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {folder.virtualFolders.map((vf) => (
              <button
                key={vf}
                type="button"
                onClick={() => selectVirtualFolder(vf)}
                className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium flex items-center gap-1.5 transition-colors ${
                  folder.virtualFolderName === vf
                    ? "bg-emerald-500/20 border-emerald-400 text-emerald-100"
                    : "bg-[#121722] border-white/10 text-slate-300 hover:text-white"
                }`}
              >
                <Folder className="w-3 h-3" />
                <span>{vf}</span>
              </button>
            ))}
          </div>

          <form onSubmit={handleCreateVirtualFolder} className="flex items-center gap-1.5">
            <input
              type="text"
              value={newVirtualFolderInput}
              onChange={(e) => setNewVirtualFolderInput(e.target.value)}
              placeholder="បង្កើតឈ្មោះ Folder ថ្មី (ឧ. រឿងភាគចិន_ភាគ១)..."
              className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-[#121722] border border-white/10 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500/50"
            />
            <button
              type="submit"
              disabled={!newVirtualFolderInput.trim()}
              className="px-2.5 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 disabled:opacity-40 border border-emerald-500/40 text-xs font-semibold text-emerald-200 flex items-center gap-1 shrink-0"
            >
              <FolderPlus className="w-3.5 h-3.5" />
              <span>បង្កើត</span>
            </button>
          </form>

          <label className="flex items-center gap-2 text-[11px] text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={folder.useVirtualFolderPrefix}
              onChange={(e) => setUseVirtualFolderPrefix(e.target.checked)}
              className="accent-emerald-500 rounded"
            />
            <span>ដាក់ឈ្មោះ Folder «{folder.virtualFolderName}_» នៅខាងមុខឯកសារពេលទាញយកចូល Downloads</span>
          </label>
        </div>
      )}

      {/* Save Options & Naming Rules */}
      <div className="p-3.5 rounded-xl bg-[#0B0E14] border border-white/10 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={folder.autoSaveToFolder}
              onChange={(e) => setAutoSaveToFolder(e.target.checked)}
              className="accent-emerald-500 rounded"
            />
            <span>រក្សាទុកស្វ័យប្រវត្តិចូល Folder ពេលទាញយក</span>
          </label>

          <div className="flex items-center gap-1 rounded-lg bg-[#121722] border border-white/10 p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => setFolderConflictMode("rename")}
              className={`px-2 py-1 rounded transition-colors ${
                folder.conflictMode === "rename"
                  ? "bg-emerald-500/20 text-emerald-200 font-medium"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              បន្ថែមលេខ (1)
            </button>
            <button
              type="button"
              onClick={() => setFolderConflictMode("overwrite")}
              className={`px-2 py-1 rounded transition-colors ${
                folder.conflictMode === "overwrite"
                  ? "bg-amber-500/20 text-amber-200 font-medium"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              សរសេរជាន់លើ
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div className="space-y-1">
            <label className="block text-[11px] text-slate-400">
              ឈ្មោះគម្រោង / Prefix ខាងមុខឯកសារ (ជម្រើស)
            </label>
            <input
              type="text"
              value={folder.filenamePrefix}
              onChange={(e) => setFolderFilenamePrefix(e.target.value)}
              placeholder="ឧ. រឿងភាគចិន_ភាគ១..."
              className="w-full px-2.5 py-1.5 rounded-lg bg-[#121722] border border-white/10 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500/50"
            />
          </div>

          {hasFolder && (
            <form onSubmit={handleCreateSubfolder} className="space-y-1">
              <label className="block text-[11px] text-slate-400">
                បង្កើត Folder រងថ្មីខាងក្នុង
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={newSubfolderName}
                  onChange={(e) => setNewSubfolderName(e.target.value)}
                  placeholder="ឈ្មោះ Folder រង..."
                  className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-[#121722] border border-white/10 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500/50"
                />
                <button
                  type="submit"
                  disabled={!newSubfolderName.trim()}
                  className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-emerald-500/25 disabled:opacity-40 border border-white/10 text-xs font-medium text-white flex items-center gap-1 shrink-0"
                >
                  <FolderPlus className="w-3.5 h-3.5 text-emerald-300" />
                  <span>បង្កើត</span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>

      {/* Tabs: Folder Explorer / Virtual Vault / Recent Downloads */}
      <div className="rounded-xl bg-[#0B0E14] border border-white/10 overflow-hidden flex flex-col">
        <div className="px-3 py-2 bg-[#0F141E] border-b border-white/10 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1">
            {hasFolder && (
              <button
                type="button"
                onClick={() => setActiveSection("explorer")}
                className={`px-2.5 py-1 rounded-md text-xs font-medium flex items-center gap-1.5 transition-colors ${
                  activeSection === "explorer"
                    ? "bg-emerald-500/20 text-emerald-200 border border-emerald-500/40"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                <Folder className="w-3.5 h-3.5" />
                <span>ឯកសារក្នុង Folder ({folder.entries.length})</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setActiveSection("virtual")}
              className={`px-2.5 py-1 rounded-md text-xs font-medium flex items-center gap-1.5 transition-colors ${
                activeSection === "virtual"
                  ? "bg-sky-500/20 text-sky-200 border border-sky-500/40"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              <Archive className="w-3.5 h-3.5" />
              <span>Folder និម្មិត ({virtualFilesInActive.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveSection("history")}
              className={`px-2.5 py-1 rounded-md text-xs font-medium flex items-center gap-1.5 transition-colors ${
                activeSection === "history"
                  ? "bg-amber-500/20 text-amber-200 border border-amber-500/40"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              <History className="w-3.5 h-3.5" />
              <span>ប្រវត្តិទាញយក ({folder.recentSaves.length})</span>
            </button>
          </div>

          {activeSection === "explorer" && hasFolder && (
            <div className="flex items-center gap-1">
              {folder.subfolderName && (
                <button
                  type="button"
                  onClick={navigateUpSubfolder}
                  className="px-2 py-1 rounded border border-white/10 bg-white/5 hover:bg-white/10 text-[11px] text-slate-200 flex items-center gap-1"
                  title="ត្រឡប់ទៅ Folder ខាងលើ"
                >
                  <ArrowUp className="w-3 h-3" />
                  <span>ថយក្រោយ</span>
                </button>
              )}
              {folder.subfolderName && (
                <button
                  type="button"
                  onClick={() => setTargetSubfolder("")}
                  className="px-2 py-1 rounded border border-white/10 bg-white/5 hover:bg-white/10 text-[11px] text-slate-300"
                  title="ត្រឡប់ទៅ Folder គោល"
                >
                  ថតគោល
                </button>
              )}
              <button
                type="button"
                onClick={() => void refreshFolderEntries()}
                className="p-1.5 rounded border border-white/10 bg-white/5 hover:bg-white/10 text-slate-300"
                title="ផ្ទុកបញ្ជីឯកសារឡើងវិញ"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${folder.isLoadingEntries ? "animate-spin" : ""}`}
                />
              </button>
            </div>
          )}

          {activeSection === "virtual" && virtualFilesInActive.length > 0 && (
            <button
              type="button"
              onClick={() => clearVirtualFolderFiles(folder.virtualFolderName)}
              className="px-2 py-1 rounded border border-white/10 bg-white/5 hover:bg-rose-500/15 text-[11px] text-slate-300 hover:text-rose-200 flex items-center gap-1"
            >
              <Trash2 className="w-3 h-3" />
              <span>សម្អាត</span>
            </button>
          )}
        </div>

        <div className="max-h-52 overflow-y-auto divide-y divide-white/5">
          {activeSection === "explorer" && hasFolder ? (
            folder.permissionState !== "granted" ? (
              <div className="p-6 text-center space-y-2.5">
                <KeyRound className="w-7 h-7 text-amber-400 mx-auto" />
                <p className="text-xs text-slate-300">
                  សូមចុច «អនុញ្ញាត» ដើម្បីមើល និងរក្សាទុកឯកសារចូល Folder «{folder.folderName}»
                </p>
                <button
                  type="button"
                  onClick={() => void requestFolderPermission()}
                  className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs inline-flex items-center gap-1.5"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>អនុញ្ញាតចូល Folder ឥឡូវ</span>
                </button>
              </div>
            ) : folder.entries.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">
                Folder នេះទទេស្អាត — រាល់ឯកសារ MP4 / WAV / SRT ដែលអ្នកទាញយកនឹងបង្ហាញនៅទីនេះ។
              </div>
            ) : (
              folder.entries.map((entry) => {
                const lower = entry.name.toLowerCase();
                const isVideo = lower.endsWith(".mp4") || lower.endsWith(".webm");
                const isAudio = lower.endsWith(".wav") || lower.endsWith(".mp3");
                return (
                  <div
                    key={`${entry.kind}:${entry.name}`}
                    onClick={() => {
                      if (entry.kind === "directory") {
                        enterSubfolder(entry.name);
                      }
                    }}
                    className={`px-3 py-2 flex items-center justify-between gap-2 text-xs ${
                      entry.kind === "directory"
                        ? "hover:bg-emerald-500/10 cursor-pointer"
                        : "hover:bg-white/[0.02]"
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {entry.kind === "directory" ? (
                        <Folder className="w-4 h-4 text-emerald-400 shrink-0" />
                      ) : isVideo ? (
                        <FileVideo className="w-4 h-4 text-amber-400 shrink-0" />
                      ) : isAudio ? (
                        <FileAudio className="w-4 h-4 text-sky-400 shrink-0" />
                      ) : (
                        <FileText className="w-4 h-4 text-slate-400 shrink-0" />
                      )}
                      <span className="truncate text-slate-200">{entry.name}</span>
                    </div>
                    <span className="text-[11px] text-slate-500 font-mono-tabular shrink-0">
                      {entry.kind === "directory" ? "Folder →" : formatBytes(entry.sizeBytes)}
                    </span>
                  </div>
                );
              })
            )
          ) : activeSection === "virtual" || (activeSection === "explorer" && !hasFolder) ? (
            virtualFilesInActive.length === 0 ? (
              <div className="p-6 text-center space-y-2">
                <Archive className="w-7 h-7 text-sky-400/70 mx-auto" />
                <p className="text-xs text-slate-300">
                  រាល់ឯកសារ MP4, WAV និង SRT ដែលអ្នកទាញយកនឹងត្រូវបានរក្សាទុកក្នុង Folder «{folder.virtualFolderName}» នេះផងដែរ
                </p>
                <p className="text-[11px] text-slate-500">
                  បន្ទាប់មកអ្នកអាចចុច «ទាញយក Folder .ZIP» ដើម្បីទាញយកទាំងអស់ចូលកុំព្យូទ័រជា Folder តែម្តង!
                </p>
              </div>
            ) : (
              virtualFilesInActive.map((vf) => {
                const lower = vf.filename.toLowerCase();
                const isVideo = lower.endsWith(".mp4") || lower.endsWith(".webm");
                const isAudio = lower.endsWith(".wav") || lower.endsWith(".mp3");
                return (
                  <div
                    key={vf.id}
                    className="px-3 py-2 flex items-center justify-between gap-2 text-xs hover:bg-white/[0.02]"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {isVideo ? (
                        <FileVideo className="w-4 h-4 text-amber-400 shrink-0" />
                      ) : isAudio ? (
                        <FileAudio className="w-4 h-4 text-sky-400 shrink-0" />
                      ) : (
                        <FileText className="w-4 h-4 text-slate-400 shrink-0" />
                      )}
                      <div className="min-w-0">
                        <div className="truncate text-slate-200">{vf.filename}</div>
                        <div className="text-[10px] text-slate-400">
                          📁 {vf.folderName} · {formatBytes(vf.sizeBytes)}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => downloadVirtualFileItem(vf.id)}
                        className="p-1.5 rounded bg-white/5 hover:bg-emerald-500/20 text-slate-300 hover:text-emerald-200"
                        title="ទាញយកឯកសារនេះម្តងទៀត"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeVirtualFile(vf.id)}
                        className="p-1.5 rounded bg-white/5 hover:bg-rose-500/20 text-slate-400 hover:text-rose-200"
                        title="ដកចេញពីបញ្ជី"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })
            )
          ) : folder.recentSaves.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-400">
              មិនទាន់មានប្រវត្តិទាញយកក្នុងវគ្គនេះនៅឡើយទេ។
            </div>
          ) : (
            folder.recentSaves.map((rec) => (
              <div
                key={rec.id}
                className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0">
                  <div className="text-slate-200 font-medium truncate">
                    {rec.filename}
                  </div>
                  <div className="text-[10px] text-slate-400 flex items-center gap-1.5 mt-0.5">
                    <span
                      className={
                        rec.method === "folder" ? "text-emerald-300" : "text-sky-300"
                      }
                    >
                      {rec.method === "folder"
                        ? `📁 ${rec.folderLabel}`
                        : `⬇ ${rec.folderLabel}`}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{formatClockTime(rec.savedAt)}</span>
                  </div>
                </div>
                <span className="text-[11px] text-slate-400 font-mono-tabular shrink-0">
                  {rec.sizeBytes > 0 ? formatBytes(rec.sizeBytes) : "—"}
                </span>
              </div>
            ))
          )}
        </div>
      </div>

      {hasFolder && (
        <div className="flex items-center justify-end">
          <button
            type="button"
            onClick={() => void clearSaveFolder()}
            className="px-2.5 py-1.5 rounded-lg border border-white/10 hover:border-rose-500/40 bg-white/5 hover:bg-rose-500/15 text-[11px] text-slate-300 hover:text-rose-200 flex items-center gap-1.5 transition-colors"
          >
            <Trash2 className="w-3 h-3" />
            <span>ឈប់ប្រើ Folder នេះ</span>
          </button>
        </div>
      )}
    </DraggableFloatingWindow>
  );
};
