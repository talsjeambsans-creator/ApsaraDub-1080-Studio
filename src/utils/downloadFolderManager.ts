import { useEffect, useState } from "react";
import { triggerBrowserDownload } from "./turboMp4Renderer";
import { buildFolderZipBlob } from "./zipBuilder";

// TypeScript declarations for Browser File System Access API
export interface FileSystemPermissionDescriptorLike {
  mode?: "read" | "readwrite";
}

export interface FileSystemWritableFileStreamLike {
  write: (data: Blob | BufferSource | string) => Promise<void>;
  close: () => Promise<void>;
}

export interface FileSystemFileHandleLike {
  kind: "file";
  name: string;
  getFile: () => Promise<File>;
  createWritable: () => Promise<FileSystemWritableFileStreamLike>;
}

export interface FileSystemDirectoryHandleLike {
  kind: "directory";
  name: string;
  queryPermission?: (
    desc?: FileSystemPermissionDescriptorLike
  ) => Promise<"granted" | "denied" | "prompt">;
  requestPermission?: (
    desc?: FileSystemPermissionDescriptorLike
  ) => Promise<"granted" | "denied" | "prompt">;
  getDirectoryHandle: (
    name: string,
    options?: { create?: boolean }
  ) => Promise<FileSystemDirectoryHandleLike>;
  getFileHandle: (
    name: string,
    options?: { create?: boolean }
  ) => Promise<FileSystemFileHandleLike>;
  values: () => AsyncIterable<
    FileSystemFileHandleLike | FileSystemDirectoryHandleLike
  >;
}

declare global {
  interface Window {
    showDirectoryPicker?: (options?: {
      id?: string;
      mode?: "read" | "readwrite";
      startIn?: "desktop" | "documents" | "downloads" | "music" | "pictures" | "videos";
    }) => Promise<FileSystemDirectoryHandleLike>;
  }
}

export type FolderPermissionState = "none" | "granted" | "prompt" | "denied";
export type FolderConflictMode = "rename" | "overwrite";

export interface FolderEntryItem {
  name: string;
  kind: "file" | "directory";
  sizeBytes?: number;
  lastModified?: number;
}

export interface SavedDownloadRecord {
  id: string;
  filename: string;
  method: "folder" | "browser";
  folderLabel: string;
  sizeBytes: number;
  savedAt: number;
}

export interface VirtualSavedFile {
  id: string;
  folderName: string;
  filename: string;
  sizeBytes: number;
  savedAt: number;
  blob: Blob;
}

export interface DownloadFolderState {
  isSupported: boolean;
  isEmbeddedIframe: boolean;
  isIframeBlocked: boolean;
  folderName: string | null;
  subfolderName: string;
  permissionState: FolderPermissionState;
  autoSaveToFolder: boolean;
  conflictMode: FolderConflictMode;
  filenamePrefix: string;
  virtualFolderName: string;
  virtualFolders: string[];
  virtualFiles: VirtualSavedFile[];
  useVirtualFolderPrefix: boolean;
  entries: FolderEntryItem[];
  isLoadingEntries: boolean;
  recentSaves: SavedDownloadRecord[];
  statusMessage: string | null;
  statusKind: "info" | "success" | "warning" | "error";
}

export interface SaveDownloadResult {
  method: "folder" | "browser";
  filename: string;
  folderLabel: string;
  sizeBytes: number;
}

const DB_NAME = "apsara_download_folder_db";
const DB_STORE = "handles";
const HANDLE_KEY = "primary_save_folder";

const LS_AUTO_SAVE = "apsara_folder_auto_save";
const LS_SUBFOLDER = "apsara_folder_subfolder";
const LS_CONFLICT = "apsara_folder_conflict_mode";
const LS_PREFIX = "apsara_folder_filename_prefix";
const LS_VIRTUAL_FOLDER = "apsara_virtual_folder_name";
const LS_VIRTUAL_FOLDERS_LIST = "apsara_virtual_folders_list";
const LS_VIRTUAL_PREFIX = "apsara_virtual_folder_prefix";

function readBoolPref(key: string, fallback: boolean): boolean {
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === "true") return true;
    if (raw === "false") return false;
    return fallback;
  } catch {
    return fallback;
  }
}

function readStringPref(key: string, fallback: string): string {
  try {
    return window.localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
}

function writePref(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // ignore storage quota errors
  }
}

function openFolderDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(DB_STORE)) {
        db.createObjectStore(DB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("IndexedDB error"));
  });
}

async function persistDirectoryHandle(
  handle: FileSystemDirectoryHandleLike | null
): Promise<void> {
  try {
    const db = await openFolderDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(DB_STORE, "readwrite");
      const store = tx.objectStore(DB_STORE);
      if (handle) {
        store.put(handle, HANDLE_KEY);
      } else {
        store.delete(HANDLE_KEY);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore IndexedDB persistence errors
  }
}

async function loadPersistedDirectoryHandle(): Promise<FileSystemDirectoryHandleLike | null> {
  try {
    const db = await openFolderDb();
    const handle = await new Promise<FileSystemDirectoryHandleLike | null>(
      (resolve, reject) => {
        const tx = db.transaction(DB_STORE, "readonly");
        const store = tx.objectStore(DB_STORE);
        const req = store.get(HANDLE_KEY);
        req.onsuccess = () =>
          resolve((req.result as FileSystemDirectoryHandleLike) || null);
        req.onerror = () => reject(req.error);
      }
    );
    db.close();
    return handle;
  } catch {
    return null;
  }
}

function sanitizeFilename(name: string): string {
  const cleaned = name
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, "_")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned || `apsaradub-${Date.now()}.bin`;
}

function sanitizeSubfolder(name: string): string {
  return name
    .split(/[\\/]/)
    .map((seg) =>
      seg
        .replace(/[<>:"|?*\x00-\x1F]/g, "_")
        .trim()
        .replace(/^\.+|\.+$/g, "")
    )
    .filter(Boolean)
    .join("/");
}

function applyFilenamePrefix(filename: string, prefix: string): string {
  const cleanPrefix = sanitizeFilename(prefix).replace(/\.bin$/, "").trim();
  if (!cleanPrefix || !prefix.trim()) return filename;
  if (filename.toLowerCase().startsWith(cleanPrefix.toLowerCase())) {
    return filename;
  }
  return `${cleanPrefix}_${filename}`;
}

async function checkPermission(
  handle: FileSystemDirectoryHandleLike
): Promise<FolderPermissionState> {
  if (typeof handle.queryPermission !== "function") return "granted";
  try {
    const res = await handle.queryPermission({ mode: "readwrite" });
    return res;
  } catch {
    return "prompt";
  }
}

const isSupportedBrowser =
  typeof window !== "undefined" &&
  typeof window.showDirectoryPicker === "function";

const isIframeEnv = (() => {
  if (typeof window === "undefined") return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
})();

let activeHandle: FileSystemDirectoryHandleLike | null = null;
let initialized = false;
const listeners = new Set<() => void>();

function readVirtualFoldersList(): string[] {
  const defaults = ["ApsaraDub_Videos", "រឿងភាគចិន"];
  if (typeof window === "undefined") return defaults;
  try {
    const raw = window.localStorage.getItem(LS_VIRTUAL_FOLDERS_LIST);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        const clean = parsed
          .map((v) => String(v || "").trim())
          .filter(Boolean);
        if (clean.length > 0) return Array.from(new Set(clean));
      }
    }
  } catch {
    // ignore
  }
  return defaults;
}

let currentState: DownloadFolderState = {
  isSupported: isSupportedBrowser,
  isEmbeddedIframe: isIframeEnv,
  isIframeBlocked: false,
  folderName: null,
  subfolderName:
    typeof window !== "undefined" ? readStringPref(LS_SUBFOLDER, "") : "",
  permissionState: "none",
  autoSaveToFolder:
    typeof window !== "undefined" ? readBoolPref(LS_AUTO_SAVE, true) : true,
  conflictMode:
    typeof window !== "undefined" &&
    readStringPref(LS_CONFLICT, "rename") === "overwrite"
      ? "overwrite"
      : "rename",
  filenamePrefix:
    typeof window !== "undefined" ? readStringPref(LS_PREFIX, "") : "",
  virtualFolderName:
    typeof window !== "undefined"
      ? readStringPref(LS_VIRTUAL_FOLDER, "ApsaraDub_Videos")
      : "ApsaraDub_Videos",
  virtualFolders: readVirtualFoldersList(),
  virtualFiles: [],
  useVirtualFolderPrefix:
    typeof window !== "undefined" ? readBoolPref(LS_VIRTUAL_PREFIX, false) : false,
  entries: [],
  isLoadingEntries: false,
  recentSaves: [],
  statusMessage: null,
  statusKind: "info",
};

function updateState(patch: Partial<DownloadFolderState>) {
  currentState = { ...currentState, ...patch };
  for (const fn of listeners) {
    fn();
  }
}

async function resolveTargetDirectory(
  createSubfolderIfMissing: boolean
): Promise<FileSystemDirectoryHandleLike | null> {
  if (!activeHandle) return null;
  const sub = sanitizeSubfolder(currentState.subfolderName);
  if (!sub) return activeHandle;
  try {
    let dir = activeHandle;
    for (const segment of sub.split("/").filter(Boolean)) {
      dir = await dir.getDirectoryHandle(segment, {
        create: createSubfolderIfMissing,
      });
    }
    return dir;
  } catch {
    return activeHandle;
  }
}

export async function refreshFolderEntries(): Promise<void> {
  if (!activeHandle) {
    updateState({ entries: [], isLoadingEntries: false });
    return;
  }
  const perm = await checkPermission(activeHandle);
  updateState({ permissionState: perm });
  if (perm !== "granted") {
    updateState({ entries: [], isLoadingEntries: false });
    return;
  }

  updateState({ isLoadingEntries: true });
  try {
    const targetDir = await resolveTargetDirectory(false);
    if (!targetDir) {
      updateState({ entries: [], isLoadingEntries: false });
      return;
    }
    const items: FolderEntryItem[] = [];
    for await (const entry of targetDir.values()) {
      if (entry.kind === "directory") {
        items.push({ name: entry.name, kind: "directory" });
      } else {
        try {
          const file = await entry.getFile();
          items.push({
            name: entry.name,
            kind: "file",
            sizeBytes: file.size,
            lastModified: file.lastModified,
          });
        } catch {
          items.push({ name: entry.name, kind: "file" });
        }
      }
      if (items.length >= 250) break;
    }

    items.sort((a, b) => {
      if (a.kind !== b.kind) return a.kind === "directory" ? -1 : 1;
      if (a.lastModified && b.lastModified && a.lastModified !== b.lastModified) {
        return b.lastModified - a.lastModified;
      }
      return a.name.localeCompare(b.name);
    });

    updateState({ entries: items, isLoadingEntries: false });
  } catch {
    updateState({ entries: [], isLoadingEntries: false });
  }
}

export async function initDownloadFolderManager(): Promise<void> {
  if (initialized) return;
  initialized = true;
  if (!isSupportedBrowser) return;

  const saved = await loadPersistedDirectoryHandle();
  if (!saved) return;

  activeHandle = saved;
  const perm = await checkPermission(saved);
  updateState({
    folderName: saved.name,
    permissionState: perm,
    statusMessage:
      perm === "granted"
        ? `បានភ្ជាប់ Folder «${saved.name}» រួចរាល់`
        : `បានចងចាំ Folder «${saved.name}» — សូមចុចអនុញ្ញាតឡើងវិញដើម្បីរក្សាទុកផ្ទាល់`,
    statusKind: perm === "granted" ? "success" : "warning",
  });
  if (perm === "granted") {
    void refreshFolderEntries();
  }
}

export async function pickSaveFolder(): Promise<boolean> {
  if (typeof window === "undefined" || typeof window.showDirectoryPicker !== "function") {
    updateState({
      isSupported: false,
      statusMessage:
        "កម្មវិធីរុករកនេះមិនទាន់គាំទ្រការជ្រើស Folder ដោយផ្ទាល់ទេ (សូមប្រើ Chrome ឬ Edge) — ប្រព័ន្ធនឹងរក្សាទុកចូល Downloads ដើមដោយស្វ័យប្រវត្តិ។",
      statusKind: "warning",
    });
    return false;
  }

  try {
    const handle = await window.showDirectoryPicker({
      id: "apsaradub-export-folder",
      mode: "readwrite",
      startIn: "downloads",
    });
    activeHandle = handle;
    await persistDirectoryHandle(handle);
    const perm = await checkPermission(handle);
    updateState({
      folderName: handle.name,
      permissionState: perm,
      isIframeBlocked: false,
      autoSaveToFolder: true,
      statusMessage: `បានជ្រើស Folder «${handle.name}» សម្រាប់រក្សាទុកឯកសារដោយផ្ទាល់!`,
      statusKind: "success",
    });
    writePref(LS_AUTO_SAVE, "true");
    await refreshFolderEntries();
    return true;
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      return false;
    }
    const msg = err instanceof Error ? err.message : String(err);
    const isSecurityBlocked =
      (err instanceof DOMException && err.name === "SecurityError") ||
      /cross origin|sub frame|iframe|security/i.test(msg);

    if (isSecurityBlocked) {
      updateState({
        isIframeBlocked: true,
        statusMessage:
          "ស៊ុមបង្ហាញ Preview (iFrame) របស់កម្មវិធីរុករករារាំងការបើក Folder ផ្ទាល់ — សូមបើកកម្មវិធីក្នុងផ្ទាំង Browser ពេញដើម្បីជ្រើស Folder ផ្ទាល់ ឬប្រើការដាក់ឈ្មោះខាងមុខឯកសារ និងទាញយកចូល Downloads ដោយស្វ័យប្រវត្តិ។",
        statusKind: "warning",
      });
    } else {
      updateState({
        statusMessage: `មិនអាចបើក Folder បានទេ៖ ${msg}`,
        statusKind: "error",
      });
    }
    return false;
  }
}

export async function requestFolderPermission(): Promise<boolean> {
  if (!activeHandle) return false;
  if (typeof activeHandle.requestPermission !== "function") {
    updateState({ permissionState: "granted" });
    return true;
  }
  try {
    const perm = await activeHandle.requestPermission({ mode: "readwrite" });
    updateState({
      permissionState: perm,
      statusMessage:
        perm === "granted"
          ? `បានអនុញ្ញាតរក្សាទុកចូល Folder «${activeHandle.name}» រួចរាល់!`
          : "មិនទាន់ទទួលបានសិទ្ធិសរសេរចូល Folder នេះទេ។",
      statusKind: perm === "granted" ? "success" : "warning",
    });
    if (perm === "granted") {
      await refreshFolderEntries();
      return true;
    }
    return false;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    updateState({
      statusMessage: `មិនអាចស្នើសិទ្ធិ Folder បានទេ៖ ${msg}`,
      statusKind: "warning",
    });
    return false;
  }
}

export async function clearSaveFolder(): Promise<void> {
  activeHandle = null;
  await persistDirectoryHandle(null);
  writePref(LS_SUBFOLDER, "");
  updateState({
    folderName: null,
    subfolderName: "",
    permissionState: "none",
    entries: [],
    statusMessage: "បានផ្តាច់ Folder — ឯកសារនឹងទាញយកចូល Downloads ដើមរបស់ Browser។",
    statusKind: "info",
  });
}

export function setAutoSaveToFolder(enabled: boolean): void {
  writePref(LS_AUTO_SAVE, enabled ? "true" : "false");
  updateState({ autoSaveToFolder: enabled });
}

export function setFolderConflictMode(mode: FolderConflictMode): void {
  writePref(LS_CONFLICT, mode);
  updateState({ conflictMode: mode });
}

export function setFolderFilenamePrefix(prefix: string): void {
  writePref(LS_PREFIX, prefix);
  updateState({ filenamePrefix: prefix });
}

export function setTargetSubfolder(name: string): void {
  const clean = sanitizeSubfolder(name);
  writePref(LS_SUBFOLDER, clean);
  updateState({ subfolderName: clean });
  void refreshFolderEntries();
}

export function enterSubfolder(folderName: string): void {
  const cleanSeg = sanitizeSubfolder(folderName);
  if (!cleanSeg) return;
  const nextSub = currentState.subfolderName
    ? `${currentState.subfolderName}/${cleanSeg}`
    : cleanSeg;
  setTargetSubfolder(nextSub);
}

export function navigateUpSubfolder(): void {
  if (!currentState.subfolderName) return;
  const parts = currentState.subfolderName.split("/").filter(Boolean);
  parts.pop();
  setTargetSubfolder(parts.join("/"));
}

export async function createAndSelectSubfolder(name: string): Promise<boolean> {
  if (!activeHandle) return false;
  const clean = sanitizeSubfolder(name);
  if (!clean) return false;
  try {
    const perm = await checkPermission(activeHandle);
    if (perm !== "granted") {
      const granted = await requestFolderPermission();
      if (!granted) return false;
    }
    let dir = (await resolveTargetDirectory(true)) || activeHandle;
    for (const seg of clean.split("/").filter(Boolean)) {
      dir = await dir.getDirectoryHandle(seg, { create: true });
    }
    const nextSub = currentState.subfolderName
      ? `${currentState.subfolderName}/${clean}`
      : clean;
    writePref(LS_SUBFOLDER, nextSub);
    updateState({
      subfolderName: nextSub,
      statusMessage: `បានបង្កើត និងជ្រើស Folder រង «${nextSub}» រួចរាល់!`,
      statusKind: "success",
    });
    await refreshFolderEntries();
    return true;
  } catch (err) {
    updateState({
      statusMessage:
        err instanceof Error ? err.message : "មិនអាចបង្កើត Folder រងបានទេ",
      statusKind: "error",
    });
    return false;
  }
}

async function resolveUniqueFilename(
  dir: FileSystemDirectoryHandleLike,
  desiredName: string
): Promise<string> {
  if (currentState.conflictMode === "overwrite") {
    return desiredName;
  }
  const dotIdx = desiredName.lastIndexOf(".");
  const stem = dotIdx > 0 ? desiredName.slice(0, dotIdx) : desiredName;
  const ext = dotIdx > 0 ? desiredName.slice(dotIdx) : "";

  for (let i = 0; i < 100; i += 1) {
    const candidate = i === 0 ? desiredName : `${stem} (${i})${ext}`;
    try {
      await dir.getFileHandle(candidate, { create: false });
      // File exists, try next index
    } catch {
      // Does not exist -> safe to use
      return candidate;
    }
  }
  return `${stem}-${Date.now()}${ext}`;
}

async function resolveSourceToBlob(source: Blob | string): Promise<Blob> {
  if (source instanceof Blob) return source;
  const resp = await fetch(source);
  return await resp.blob();
}

export function selectVirtualFolder(name: string): void {
  const clean = sanitizeSubfolder(name).split("/")[0] || "ApsaraDub_Videos";
  const nextList = Array.from(new Set([clean, ...currentState.virtualFolders]));
  writePref(LS_VIRTUAL_FOLDER, clean);
  writePref(LS_VIRTUAL_FOLDERS_LIST, JSON.stringify(nextList));
  updateState({
    virtualFolderName: clean,
    virtualFolders: nextList,
    statusMessage: `បានជ្រើស Folder «${clean}» សម្រាប់រៀបចំឯកសារពេលទាញយក!`,
    statusKind: "success",
  });
}

export function setUseVirtualFolderPrefix(enabled: boolean): void {
  writePref(LS_VIRTUAL_PREFIX, enabled ? "true" : "false");
  updateState({ useVirtualFolderPrefix: enabled });
}

export function removeVirtualFile(id: string): void {
  updateState({
    virtualFiles: currentState.virtualFiles.filter((f) => f.id !== id),
  });
}

export function clearVirtualFolderFiles(folderName?: string): void {
  updateState({
    virtualFiles: folderName
      ? currentState.virtualFiles.filter((f) => f.folderName !== folderName)
      : [],
  });
}

export function downloadVirtualFileItem(id: string): void {
  const found = currentState.virtualFiles.find((f) => f.id === id);
  if (!found) return;
  triggerBrowserDownload(found.blob, found.filename);
}

export async function downloadVirtualFolderAsZip(folderName?: string): Promise<boolean> {
  const targetFolder = folderName || currentState.virtualFolderName;
  const matching = currentState.virtualFiles.filter(
    (f) => f.folderName === targetFolder
  );
  if (matching.length === 0) {
    updateState({
      statusMessage: `មិនទាន់មានឯកសារក្នុង Folder «${targetFolder}» នៅឡើយទេ — សូម Render ឬទាញយកឯកសារយ៉ាងហោចណាស់ ១ សិន។`,
      statusKind: "warning",
    });
    return false;
  }
  const zipBlob = await buildFolderZipBlob(
    matching.map((f) => ({
      path: `${targetFolder}/${f.filename}`,
      blob: f.blob,
      lastModified: f.savedAt,
    }))
  );
  const zipName = `${sanitizeFilename(targetFolder)}.zip`;
  triggerBrowserDownload(zipBlob, zipName);
  updateState({
    statusMessage: `បានទាញយក Folder «${targetFolder}» ជាកញ្ចប់ «${zipName}» (${matching.length} ឯកសារ) រួចរាល់!`,
    statusKind: "success",
  });
  return true;
}

function recordVirtualFile(folderName: string, filename: string, blob: Blob) {
  const MAX_FILES = 25;
  const MAX_TOTAL_BYTES = 420 * 1024 * 1024;
  const nextItem: VirtualSavedFile = {
    id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    folderName,
    filename,
    sizeBytes: blob.size,
    savedAt: Date.now(),
    blob,
  };
  let nextList = [nextItem, ...currentState.virtualFiles].slice(0, MAX_FILES);
  let total = nextList.reduce((acc, it) => acc + it.sizeBytes, 0);
  while (total > MAX_TOTAL_BYTES && nextList.length > 1) {
    const popped = nextList.pop();
    total -= popped?.sizeBytes ?? 0;
  }
  updateState({ virtualFiles: nextList });
}

export function getActiveFolderLabel(): string {
  if (activeHandle && currentState.folderName) {
    if (currentState.subfolderName) {
      return `${currentState.folderName}/${currentState.subfolderName}`;
    }
    return currentState.folderName;
  }
  if (currentState.isEmbeddedIframe || currentState.isIframeBlocked) {
    return `${currentState.virtualFolderName} (Downloads / ZIP)`;
  }
  return "Downloads (Browser)";
}

export async function saveDownloadFile(
  source: Blob | string,
  rawFilename: string
): Promise<SaveDownloadResult> {
  const safeBaseName = sanitizeFilename(rawFilename);
  const effectivePrefix = currentState.filenamePrefix.trim()
    ? currentState.filenamePrefix
    : currentState.useVirtualFolderPrefix
    ? currentState.virtualFolderName
    : "";
  const finalBaseName = applyFilenamePrefix(safeBaseName, effectivePrefix);

  const canTryFolder =
    Boolean(activeHandle) &&
    currentState.autoSaveToFolder &&
    currentState.permissionState !== "denied";

  if (canTryFolder && activeHandle) {
    try {
      let perm = await checkPermission(activeHandle);
      if (perm === "prompt" && typeof activeHandle.requestPermission === "function") {
        try {
          perm = await activeHandle.requestPermission({ mode: "readwrite" });
          updateState({ permissionState: perm });
        } catch {
          // Non-user-gesture background export cannot prompt; fall back cleanly below
        }
      }

      if (perm === "granted") {
        const blob = await resolveSourceToBlob(source);
        const targetDir = await resolveTargetDirectory(true);
        if (targetDir) {
          const uniqueName = await resolveUniqueFilename(targetDir, finalBaseName);
          const fileHandle = await targetDir.getFileHandle(uniqueName, {
            create: true,
          });
          const writable = await fileHandle.createWritable();
          await writable.write(blob);
          await writable.close();

          const folderLabel = getActiveFolderLabel();
          const record: SavedDownloadRecord = {
            id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
            filename: uniqueName,
            method: "folder",
            folderLabel,
            sizeBytes: blob.size,
            savedAt: Date.now(),
          };
          updateState({
            recentSaves: [record, ...currentState.recentSaves].slice(0, 30),
            statusMessage: `បានរក្សាទុក «${uniqueName}» ចូលក្នុង Folder «${folderLabel}»!`,
            statusKind: "success",
          });
          void refreshFolderEntries();
          return {
            method: "folder",
            filename: uniqueName,
            folderLabel,
            sizeBytes: blob.size,
          };
        }
      }
    } catch {
      // Fall back to standard browser download so user never loses rendered output
    }
  }

  let resolvedBlob: Blob | null = source instanceof Blob ? source : null;
  if (!resolvedBlob) {
    try {
      resolvedBlob = await resolveSourceToBlob(source);
    } catch {
      resolvedBlob = null;
    }
  }
  if (resolvedBlob) {
    recordVirtualFile(currentState.virtualFolderName, finalBaseName, resolvedBlob);
  }

  triggerBrowserDownload(resolvedBlob ?? source, finalBaseName);
  const sizeBytes = resolvedBlob ? resolvedBlob.size : 0;
  const record: SavedDownloadRecord = {
    id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    filename: finalBaseName,
    method: "browser",
    folderLabel: `Downloads (${currentState.virtualFolderName})`,
    sizeBytes,
    savedAt: Date.now(),
  };
  updateState({
    recentSaves: [record, ...currentState.recentSaves].slice(0, 30),
  });
  return {
    method: "browser",
    filename: finalBaseName,
    folderLabel: `Downloads (${currentState.virtualFolderName})`,
    sizeBytes,
  };
}

export function useDownloadFolderState(): DownloadFolderState {
  const [state, setState] = useState<DownloadFolderState>(currentState);

  useEffect(() => {
    const sync = () => setState(currentState);
    listeners.add(sync);
    void initDownloadFolderManager().then(() => setState(currentState));
    return () => {
      listeners.delete(sync);
    };
  }, []);

  return state;
}
