/** The slice of RetroArch's WebAssembly exports that manages cheats. */
export interface CheatModule {
  HEAPU8?: Uint8Array;
  stringToNewUTF8?: (s: string) => number;
  _malloc?: (n: number) => number;
  _free?: (p: number) => void;
  _cmd_cheat_realloc?: (n: number) => void;
  _cmd_cheat_set_code?: (index: number, ptr: number) => void;
  _cmd_cheat_get_code_state?: (index: number) => number;
  _cmd_cheat_toggle_index?: (apply: number, index: number) => void;
  _cmd_cheat_apply_cheats?: () => void;
}

export interface Cheat {
  id: string;
  name: string;
  code: string;
  on: boolean;
}

/** One cheat may span several lines; cores expect the parts joined with "+". */
export function normalizeCode(raw: string): string {
  return raw
    .split(/[\r\n+]+/)
    .map((l) => l.trim().replace(/\s+/g, " ").toUpperCase())
    .filter(Boolean)
    .join("+");
}

/** Letters, digits and the separators used by Game Genie, GameShark, Action Replay and raw codes. */
export function isPlausibleCode(code: string): boolean {
  return code.length >= 4 && code.length <= 4096 && /^[0-9A-Z:\-+ ?]+$/.test(code);
}

/** Older systems' cores take one patch per entry; the later ones need a cheat's lines kept
 *  together, because one line can be the condition for the next. */
const KEEP_TOGETHER = new Set(["gba", "psx", "n64"]);

export function activeCodes(cheats: readonly Cheat[], consoleId: string): string[] {
  const on = cheats.filter((c) => c.on).map((c) => c.code);
  return KEEP_TOGETHER.has(consoleId) ? on : on.flatMap((c) => c.split("+"));
}

function toHeap(m: CheatModule, s: string): number {
  if (m.stringToNewUTF8) return m.stringToNewUTF8(s);
  const bytes = new TextEncoder().encode(s);
  const ptr = m._malloc?.(bytes.length + 1) ?? 0;
  if (!ptr || !m.HEAPU8) return 0;
  m.HEAPU8.set(bytes, ptr);
  m.HEAPU8[ptr + bytes.length] = 0;
  return ptr;
}

/** Replaces the whole cheat list, so removing or switching one off really clears it. */
export function applyCheats(module: unknown, codes: readonly string[]): boolean {
  const m = module as CheatModule;
  if (!m._cmd_cheat_realloc || !m._cmd_cheat_set_code || !m._cmd_cheat_apply_cheats) return false;
  m._cmd_cheat_realloc(codes.length);
  codes.forEach((code, i) => {
    const ptr = toHeap(m, code);
    if (!ptr) return;
    m._cmd_cheat_set_code?.(i, ptr);
    m._free?.(ptr);
    if (m._cmd_cheat_get_code_state && !m._cmd_cheat_get_code_state(i)) m._cmd_cheat_toggle_index?.(0, i);
  });
  m._cmd_cheat_apply_cheats();
  return true;
}
