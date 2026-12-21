/** Buttons of the libretro "RetroPad" — the common controller every core understands. */
export type PadButton =
  | "up" | "down" | "left" | "right"
  | "a" | "b" | "x" | "y"
  | "l" | "r" | "l2" | "r2"
  | "start" | "select";

export type ConsoleId =
  | "a2600" | "msx" | "nes" | "snes" | "n64"
  | "sms" | "md" | "gg"
  | "gb" | "gbc" | "gba"
  | "psx" | "pce" | "tdo"
  | "vec" | "vb" | "ngp" | "ws";

export type Family = "atari" | "nintendo" | "gameboy" | "sega" | "sony" | "msx" | "nec" | "3do" | "gce" | "snk" | "bandai";

/** Physical silhouette used for illustrations and generated covers. */
export type FormFactor = "home" | "handheld-v" | "handheld-h" | "disc" | "computer";

export interface CoreDef {
  /** libretro core name, e.g. "fceumm" → fceumm_libretro.{js,wasm} */
  id: string;
  /** Which engine adapter runs it. Only "libretro" today; the seam allows others. */
  engine: "libretro";
  license: string;
  upstream: string;
  /**
   * "cdn": a prebuilt web build exists and is fetched lazily from jsDelivr.
   * "self": no public web build — compile it and serve it via NEXT_PUBLIC_CORE_BASE.
   */
  hosting: "cdn" | "self";
  /**
   * A "self"-hosted core whose build we ship ourselves under public/cores/, so it works
   * on every deployment without a deployer having to set NEXT_PUBLIC_CORE_BASE. Distinct
   * from that env var (which, per its own doc, applies to every "self" core at once) so
   * one bundled core doesn't silently mask another still-missing one.
   */
  bundled?: boolean;
  notes?: string;
}

export interface BiosFile {
  fileName: string;
  required: boolean;
  description: string;
}

/** A button as drawn on the touch controller and the remap screen. */
export interface ButtonLabel {
  pad: PadButton;
  label: string;
}

export interface ConsoleDef {
  id: ConsoleId;
  name: string;
  short: string;
  /** Regional / alternate names that people search for */
  aliases: string[];
  /** The console's well-known Arabic/Gulf nickname (e.g. "صخر" for MSX) — shown above
   *  the English name in the Arabic interface. Omitted where there's no name people
   *  actually know it by beyond a transliteration of the English one. */
  nicknameAr?: string;
  maker: string;
  year: number;
  family: Family;
  form: FormFactor;
  /** Accent used for lighting, focus rings and generated covers */
  accent: string;
  /** Filename under public/images/consoles/, when a real photo replaces the line-art glyph */
  photo?: string;
  extensions: string[];
  cores: readonly [CoreDef, ...CoreDef[]];
  /** Display aspect of the original hardware */
  aspect: number;
  faceButtons: ButtonLabel[];
  shoulderButtons: ButtonLabel[];
  hasSelect: boolean;
  bios: BiosFile[];
  /** Too heavy to keep a rewind history on ordinary devices (large save states). */
  noRewind?: boolean;
  /** Code formats this system's cores accept. Omitted when they don't support cheats. */
  cheatFormats?: string;
  status: "ready" | "experimental";
}
