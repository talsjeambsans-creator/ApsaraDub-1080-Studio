// Lightweight pure-TypeScript UTF-8 STORE ZIP builder (zero compression overhead for MP4/WAV/SRT)

export interface ZipInputFile {
  path: string;
  blob: Blob;
  lastModified?: number;
}

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function computeCrc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function toDosTimeDate(ms: number): { dosTime: number; dosDate: number } {
  const d = new Date(ms || Date.now());
  const year = Math.max(1980, Math.min(2107, d.getFullYear()));
  const month = d.getMonth() + 1;
  const day = d.getDate();
  const hours = d.getHours();
  const minutes = d.getMinutes();
  const seconds = Math.floor(d.getSeconds() / 2);

  const dosTime = ((hours & 0x1f) << 11) | ((minutes & 0x3f) << 5) | (seconds & 0x1f);
  const dosDate = (((year - 1980) & 0x7f) << 9) | ((month & 0x0f) << 5) | (day & 0x1f);
  return { dosTime, dosDate };
}

export async function buildFolderZipBlob(files: ZipInputFile[]): Promise<Blob> {
  const encoder = new TextEncoder();
  const parts: BlobPart[] = [];
  const centralDirRecords: Uint8Array[] = [];
  let offset = 0;

  for (const file of files) {
    const cleanPath = file.path.replace(/^\/+/, "");
    const nameBytes = encoder.encode(cleanPath);
    const dataBytes = new Uint8Array(await file.blob.arrayBuffer());
    const crc = computeCrc32(dataBytes);
    const { dosTime, dosDate } = toDosTimeDate(file.lastModified ?? Date.now());

    // Local File Header (30 bytes + name)
    const lfh = new Uint8Array(30 + nameBytes.length);
    const lfhView = new DataView(lfh.buffer);
    lfhView.setUint32(0, 0x04034b50, true); // Local file header signature
    lfhView.setUint16(4, 20, true); // Version needed (2.0)
    lfhView.setUint16(6, 0x0800, true); // UTF-8 filename flag
    lfhView.setUint16(8, 0, true); // Compression method: 0 = STORE
    lfhView.setUint16(10, dosTime, true);
    lfhView.setUint16(12, dosDate, true);
    lfhView.setUint32(14, crc, true);
    lfhView.setUint32(18, dataBytes.length, true);
    lfhView.setUint32(22, dataBytes.length, true);
    lfhView.setUint16(26, nameBytes.length, true);
    lfhView.setUint16(28, 0, true); // Extra field length
    lfh.set(nameBytes, 30);

    // Central Directory Header (46 bytes + name)
    const cdh = new Uint8Array(46 + nameBytes.length);
    const cdhView = new DataView(cdh.buffer);
    cdhView.setUint32(0, 0x02014b50, true); // Central directory signature
    cdhView.setUint16(4, 20, true); // Version made by
    cdhView.setUint16(6, 20, true); // Version needed
    cdhView.setUint16(8, 0x0800, true); // UTF-8 flag
    cdhView.setUint16(10, 0, true); // STORE
    cdhView.setUint16(12, dosTime, true);
    cdhView.setUint16(14, dosDate, true);
    cdhView.setUint32(16, crc, true);
    cdhView.setUint32(20, dataBytes.length, true);
    cdhView.setUint32(24, dataBytes.length, true);
    cdhView.setUint16(28, nameBytes.length, true);
    cdhView.setUint16(30, 0, true); // Extra length
    cdhView.setUint16(32, 0, true); // Comment length
    cdhView.setUint16(34, 0, true); // Disk number start
    cdhView.setUint16(36, 0, true); // Internal attrs
    cdhView.setUint32(38, 0, true); // External attrs
    cdhView.setUint32(42, offset, true); // Relative offset of local header
    cdh.set(nameBytes, 46);

    parts.push(lfh.buffer as ArrayBuffer, dataBytes.buffer as ArrayBuffer);
    centralDirRecords.push(cdh);
    offset += lfh.length + dataBytes.length;
  }

  let centralSize = 0;
  for (const cdh of centralDirRecords) {
    parts.push(cdh.buffer as ArrayBuffer);
    centralSize += cdh.length;
  }

  // End of Central Directory Record (22 bytes)
  const eocd = new Uint8Array(22);
  const eocdView = new DataView(eocd.buffer);
  eocdView.setUint32(0, 0x06054b50, true);
  eocdView.setUint16(4, 0, true);
  eocdView.setUint16(6, 0, true);
  eocdView.setUint16(8, centralDirRecords.length, true);
  eocdView.setUint16(10, centralDirRecords.length, true);
  eocdView.setUint32(12, centralSize, true);
  eocdView.setUint32(16, offset, true);
  eocdView.setUint16(20, 0, true);
  parts.push(eocd.buffer as ArrayBuffer);

  return new Blob(parts, { type: "application/zip" });
}
