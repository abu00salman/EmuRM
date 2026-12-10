import { unzip } from "fflate";

const MAX_FILE = 16 * 1024 * 1024;
const MAX_TOTAL = 128 * 1024 * 1024;
const MAX_ENTRIES = 2048;

/** Expand one archive in memory; never write archive paths to disk. */
export async function expandLibraryZip(file: File, extensions: string[]): Promise<File[]> {
  if (file.size > MAX_TOTAL) throw new Error("ZIP exceeds 128 MiB compressed limit");
  const input = new Uint8Array(await file.arrayBuffer());
  const allowed = new Set(extensions.map(x => x.toLowerCase()));
  let total = 0, count = 0;
  const expected = new Map<string, number>();
  const names = new Set<string>();
  const entries = await new Promise<Record<string, Uint8Array>>((resolve, reject) => {
    let problem: Error | undefined;
    try {
      unzip(input, { filter(entry) {
        if (problem) return false;
        if (++count > MAX_ENTRIES) { problem = new Error("Too many ZIP entries"); return false; }
        const path = entry.name.replace(/\\/g, "/");
        if (path.startsWith("/") || /^[a-z]:/i.test(path) || path.split("/").includes("..") || /[\x00-\x1f]/.test(path)) {
          problem = new Error("Unsafe ZIP path"); return false;
        }
        const name = path.split("/").pop() || "";
        if (!name || !allowed.has("." + name.split(".").pop()?.toLowerCase())) return false;
        if (names.has(name.toLowerCase())) { problem = new Error("Duplicate ROM filename in ZIP"); return false; }
        names.add(name.toLowerCase());
        total += entry.originalSize;
        if (entry.originalSize <= 0 || entry.originalSize > MAX_FILE || total > MAX_TOTAL) {
          problem = new Error("ZIP exceeds extraction limits"); return false;
        }
        expected.set(entry.name, entry.originalSize);
        return true;
      }}, (err, data) => {
        if (problem) reject(problem);
        else if (err) reject(err);
        else resolve(data);
      });
    } catch (err) { reject(err); }
  });
  const files: File[] = [];
  for (const [path, bytes] of Object.entries(entries)) {
    if (bytes.length !== expected.get(path)) throw new Error("ZIP entry size mismatch");
    const name = path.replace(/\\/g,"/").split("/").pop()!;
    files.push(new File([new Uint8Array(bytes)], name));
  }
  if (!files.length) throw new Error("No compatible ROMs found in ZIP");
  return files;
}
