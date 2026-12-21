/**
 * A minimal "stored" (uncompressed) ZIP writer and reader for library backups.
 * Works in slices, so a library of disc images never has to fit in memory, and
 * the result opens in any normal unzip tool.
 */
const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

const SLICE = 4 * 1024 * 1024;
export const ZIP_LIMIT = 0xffffffff;
export class ZipTooBigError extends Error {}
export class BadZipError extends Error {}

async function crc32(blob: Blob, onBytes?: (n: number) => void): Promise<number> {
  let c = 0xffffffff;
  for (let at = 0; at < blob.size; at += SLICE) {
    const bytes = new Uint8Array(await blob.slice(at, at + SLICE).arrayBuffer());
    for (let i = 0; i < bytes.length; i++) c = (CRC_TABLE[(c ^ (bytes[i] as number)) & 0xff] as number) ^ (c >>> 8);
    onBytes?.(bytes.length);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function record(size: number, fill: (v: DataView) => void, name?: Uint8Array): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(size + (name?.length ?? 0));
  fill(new DataView(out.buffer));
  if (name) out.set(name, size);
  return out;
}

const UTF8 = 0x0800;
const DATE = 0x0021; // 1980-01-01: backups carry their own timestamp

export async function writeZip(entries: { name: string; blob: Blob }[], onProgress?: (done: number) => void): Promise<Blob> {
  const total = entries.reduce((n, e) => n + e.blob.size + 200 + e.name.length * 2, 0);
  if (total > ZIP_LIMIT || entries.length > 0xffff) throw new ZipTooBigError();
  const parts: BlobPart[] = [];
  const central: Uint8Array<ArrayBuffer>[] = [];
  let offset = 0;
  let read = 0;
  const all = entries.reduce((n, e) => n + e.blob.size, 0) || 1;
  for (const e of entries) {
    const name = new TextEncoder().encode(e.name);
    const crc = await crc32(e.blob, (n) => onProgress?.((read += n) / all));
    const at = offset;
    const local = record(30, (v) => {
      v.setUint32(0, 0x04034b50, true);
      v.setUint16(4, 20, true);
      v.setUint16(6, UTF8, true);
      v.setUint16(12, DATE, true);
      v.setUint32(14, crc, true);
      v.setUint32(18, e.blob.size, true);
      v.setUint32(22, e.blob.size, true);
      v.setUint16(26, name.length, true);
    }, name);
    parts.push(local, e.blob);
    offset += local.length + e.blob.size;
    central.push(record(46, (v) => {
      v.setUint32(0, 0x02014b50, true);
      v.setUint16(4, 20, true);
      v.setUint16(6, 20, true);
      v.setUint16(8, UTF8, true);
      v.setUint16(14, DATE, true);
      v.setUint32(16, crc, true);
      v.setUint32(20, e.blob.size, true);
      v.setUint32(24, e.blob.size, true);
      v.setUint16(28, name.length, true);
      v.setUint32(42, at, true);
    }, name));
  }
  const size = central.reduce((n, c) => n + c.length, 0);
  const end = record(22, (v) => {
    v.setUint32(0, 0x06054b50, true);
    v.setUint16(8, entries.length, true);
    v.setUint16(10, entries.length, true);
    v.setUint32(12, size, true);
    v.setUint32(16, offset, true);
  });
  return new Blob([...parts, ...central, end], { type: "application/zip" });
}

export interface ZipEntry {
  blob: Blob;
  crc: number;
}

/** Lists entries as slices of the file; nothing but the index is read. */
export async function readZip(file: Blob): Promise<Map<string, ZipEntry>> {
  const tailAt = Math.max(0, file.size - 65557);
  const tail = new DataView(await file.slice(tailAt).arrayBuffer());
  let end = tail.byteLength - 22;
  while (end >= 0 && tail.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new BadZipError();
  const size = tail.getUint32(end + 12, true);
  const start = tail.getUint32(end + 16, true);
  if (start + size > file.size) throw new BadZipError();
  const dir = new DataView(await file.slice(start, start + size).arrayBuffer());
  const out = new Map<string, ZipEntry>();
  for (let at = 0; at + 46 <= dir.byteLength; ) {
    if (dir.getUint32(at, true) !== 0x02014b50 || dir.getUint16(at + 10, true) !== 0) throw new BadZipError();
    const bytes = dir.getUint32(at + 20, true);
    const nameLen = dir.getUint16(at + 28, true);
    const name = new TextDecoder().decode(new Uint8Array(dir.buffer, at + 46, nameLen));
    const local = dir.getUint32(at + 42, true);
    const head = new DataView(await file.slice(local, local + 30).arrayBuffer());
    if (head.byteLength < 30 || head.getUint32(0, true) !== 0x04034b50) throw new BadZipError();
    const data = local + 30 + head.getUint16(26, true) + head.getUint16(28, true);
    if (data + bytes > start) throw new BadZipError();
    out.set(name, { blob: file.slice(data, data + bytes), crc: dir.getUint32(at + 16, true) });
    at += 46 + nameLen + dir.getUint16(at + 30, true) + dir.getUint16(at + 32, true);
  }
  return out;
}

/** Copies an entry out of the backup file, checking it on the way. */
export async function extract(entry: ZipEntry, type = "application/octet-stream"): Promise<Blob> {
  if ((await crc32(entry.blob)) !== entry.crc) throw new BadZipError();
  // A plain in-memory blob: Safari can't store file slices in IndexedDB reliably.
  return new Blob([await entry.blob.arrayBuffer()], { type });
}
