"use client";
import { getConsole } from "@/lib/consoles/registry";
import { db, type BiosRecord, type CollectionRecord, type GameRecord, type SettingRecord, type SramRecord, type StateRecord } from "@/lib/db/schema";
import { BadZipError, extract, readZip, writeZip } from "./store-zip";

const MANIFEST = "emurm-backup.json";
export type BackupScope = "saves" | "all";

/** A blob in the manifest is just the name of its file inside the archive. */
type Packed<T, K extends keyof T> = Omit<T, K> & Record<K, string>;
interface Manifest {
  format: "emurm-backup";
  version: 1;
  createdAt: number;
  scope: BackupScope;
  games: (Omit<GameRecord, "cover"> & { cover?: string; coverType?: string })[];
  roms: { id: string; files: { name: string; path: string }[] }[];
  states: (Omit<StateRecord, "state" | "thumbnail"> & { state: string; thumbnail?: string })[];
  srams: Packed<SramRecord, "blob">[];
  bios: Packed<BiosRecord, "blob">[];
  collections: CollectionRecord[];
  settings: SettingRecord[];
}

/** Everything is keyed by the game file's fingerprint, so saves find their game on any device. */
export async function createBackup(scope: BackupScope, onProgress?: (done: number) => void): Promise<Blob> {
  const d = db();
  const files: { name: string; blob: Blob }[] = [];
  const add = (folder: string, blob: Blob) => {
    const name = `${folder}/${files.length}`;
    files.push({ name, blob });
    return name;
  };
  const all = scope === "all";
  const m: Manifest = { format: "emurm-backup", version: 1, createdAt: Date.now(), scope, games: [], roms: [], states: [], srams: [], bios: [], collections: [], settings: [] };
  m.settings = await d.settings.toArray();
  for (const s of await d.states.toArray()) m.states.push({ ...s, state: add("states", s.state), thumbnail: s.thumbnail && add("previews", s.thumbnail) });
  for (const s of await d.srams.toArray()) m.srams.push({ ...s, blob: add("saves", s.blob) });
  if (all) {
    m.collections = await d.collections.toArray();
    for (const g of await d.games.toArray()) m.games.push({ ...g, cover: g.cover && add("covers", g.cover), coverType: g.cover?.type });
    for (const r of await d.roms.toArray()) m.roms.push({ id: r.id, files: r.files.map((f) => ({ name: f.name, path: add("games", f.blob) })) });
    for (const b of await d.bios.toArray()) m.bios.push({ ...b, blob: add("system", b.blob) });
  }
  return writeZip([{ name: MANIFEST, blob: new Blob([JSON.stringify(m)], { type: "application/json" }) }, ...files], onProgress);
}

/** Adds what's missing. Where both sides have a save, the newer one wins. */
export async function restoreBackup(file: Blob, onProgress?: (done: number) => void): Promise<{ games: number; saves: number }> {
  const zip = await readZip(file);
  const index = zip.get(MANIFEST);
  if (!index) throw new BadZipError();
  let m: Manifest;
  try {
    m = JSON.parse(await (await extract(index)).text()) as Manifest;
  } catch {
    throw new BadZipError();
  }
  if (m.format !== "emurm-backup" || m.version !== 1) throw new BadZipError();
  const load = (path: string, type?: string) => {
    const entry = zip.get(path);
    if (!entry) throw new BadZipError();
    return extract(entry, type);
  };
  const d = db();
  let games = 0;
  let saves = 0;
  let step = 0;
  const steps = m.games.length + m.states.length + m.srams.length + m.bios.length || 1;
  const tick = () => onProgress?.(++step / steps);

  const roms = new Map(m.roms.map((r) => [r.id, r]));
  for (const { cover, coverType, ...g } of m.games) {
    const rom = roms.get(g.id);
    if (rom && getConsole(g.consoleId) && !(await d.games.get(g.id))) {
      const files: { name: string; blob: Blob }[] = [];
      for (const f of rom.files) files.push({ name: f.name, blob: await load(f.path) });
      const image = cover ? await load(cover, coverType) : undefined;
      await d.transaction("rw", [d.games, d.roms], async () => {
        await d.roms.put({ id: g.id, files });
        await d.games.put({ ...g, cover: image });
      });
      games++;
    }
    tick();
  }
  for (const s of m.states) {
    const mine = await d.states.get(s.key);
    if (!mine || mine.createdAt < s.createdAt) {
      await d.states.put({ ...s, state: await load(s.state), thumbnail: s.thumbnail ? await load(s.thumbnail, "image/webp") : undefined });
      saves++;
    }
    tick();
  }
  for (const s of m.srams) {
    const mine = await d.srams.get(s.gameId);
    if (!mine || mine.updatedAt < s.updatedAt) {
      await d.srams.put({ ...s, blob: await load(s.blob) });
      saves++;
    }
    tick();
  }
  for (const b of m.bios) {
    if (getConsole(b.consoleId)) await d.bios.put({ ...b, blob: await load(b.blob) });
    tick();
  }
  for (const c of m.collections) if (!(await d.collections.get(c.id))) await d.collections.put(c);
  await d.settings.bulkPut(m.settings);
  return { games, saves };
}
