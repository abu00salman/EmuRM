import { CORES } from "./cores";
import type { ButtonLabel, ConsoleDef, ConsoleId } from "./types";

const nintendoFace: ButtonLabel[] = [{ pad: "b", label: "B" }, { pad: "a", label: "A" }];
const snesFace: ButtonLabel[] = [
  { pad: "y", label: "Y" }, { pad: "x", label: "X" }, { pad: "b", label: "B" }, { pad: "a", label: "A" },
];

/**
 * Ordered by generation, so the Console Universe reads like a museum hall:
 * home computers → 8-bit → 16-bit → handhelds → 32/64-bit.
 */
export const CONSOLES: ConsoleDef[] = [
  {
    id: "a2600", name: "Atari 2600", short: "2600", aliases: ["Atari VCS", "أتاري"], nicknameAr: "أتاري",
    maker: "Atari", year: 1977, family: "atari", form: "home",
    accent: "#D97B3C", photo: "a2600.jpg", extensions: ["a26", "bin"],
    cores: [CORES.stella2014, CORES.stella], aspect: 4 / 3,
    // Real hardware has exactly one joystick button ("FIRE") — a single glyph reads
    // clearly at the face-button's size, where the full word would be cramped.
    faceButtons: [{ pad: "a", label: "●" }], shoulderButtons: [], hasSelect: true, bios: [], status: "ready",
  },
  {
    id: "vec", name: "Vectrex", short: "VEC", aliases: ["GCE Vectrex"],
    maker: "GCE · Milton Bradley", year: 1982, family: "gce", form: "home",
    accent: "#7FB8D6", extensions: ["vec"],
    cores: [CORES.vecx], aspect: 330 / 410,
    faceButtons: [{ pad: "a", label: "1" }, { pad: "b", label: "2" }, { pad: "x", label: "3" }, { pad: "y", label: "4" }],
    shoulderButtons: [], hasSelect: false, bios: [], status: "experimental",
  },
  {
    id: "msx", name: "MSX", short: "MSX", aliases: ["Sakhr", "صخر", "MSX2", "AX-170"], nicknameAr: "صخر",
    maker: "ASCII · Microsoft · Sakhr", year: 1983, family: "msx", form: "computer",
    accent: "#D8A84E", photo: "msx.jpg", extensions: ["rom", "mx1", "mx2", "dsk", "cas", "m3u"],
    cores: [CORES.bluemsx], aspect: 4 / 3,
    faceButtons: [{ pad: "a", label: "1" }, { pad: "b", label: "2" }], shoulderButtons: [], hasSelect: true,
    bios: [
      { fileName: "MSX.ROM", required: false, description: "MSX1 BIOS for disk/tape games; cartridges use bundled C-BIOS" },
      { fileName: "MSX2.ROM", required: false, description: "MSX2 BIOS" },
      { fileName: "MSX2EXT.ROM", required: false, description: "MSX2 extended BIOS" },
      { fileName: "DISK.ROM", required: false, description: "Disk drive ROM for .dsk images" },
      { fileName: "blueMSX.zip", required: false, description: "Full system archive with Machines/ and Databases/" },
    ],
    status: "experimental",
    noRewind: true,
  },
  {
    id: "nes", name: "Nintendo Entertainment System", short: "NES", aliases: ["Famicom", "Family Computer", "فاميلي"], nicknameAr: "ألعاب العائلة",
    maker: "Nintendo", year: 1983, family: "nintendo", form: "home",
    accent: "#E5484D", photo: "nes.jpg", extensions: ["nes", "fds", "unf", "unif"],
    cores: [CORES.fceumm, CORES.nestopia], aspect: 4 / 3,
    faceButtons: nintendoFace, shoulderButtons: [], hasSelect: true, bios: [], status: "ready",
    cheatFormats: "Game Genie (SXIOPO) · 075A:09",
  },
  {
    id: "sms", name: "Master System", short: "SMS", aliases: ["Sega Mark III"], nicknameAr: "ماستر سيستم",
    maker: "Sega", year: 1985, family: "sega", form: "home",
    accent: "#4C7DFF", photo: "sms.jpg", extensions: ["sms", "sg"],
    cores: [CORES.genesis_plus_gx, CORES.gearsystem], aspect: 4 / 3,
    faceButtons: [{ pad: "b", label: "1" }, { pad: "a", label: "2" }], shoulderButtons: [], hasSelect: false, bios: [], status: "ready",
    cheatFormats: "Game Genie (123-456-789) · Action Replay (00C000:09)",
  },
  {
    id: "pce", name: "PC Engine", short: "PCE", aliases: ["TurboGrafx-16"],
    maker: "NEC · Hudson Soft", year: 1987, family: "nec", form: "home",
    accent: "#F08A3C", photo: "pce.jpg", extensions: ["pce"],
    cores: [CORES.mednafen_pce_fast], aspect: 4 / 3,
    faceButtons: [{ pad: "b", label: "II" }, { pad: "a", label: "I" }], shoulderButtons: [], hasSelect: true, bios: [], status: "ready",
  },
  {
    id: "md", name: "Mega Drive", short: "MD", aliases: ["Genesis", "Sega Genesis"], nicknameAr: "سيجا",
    maker: "Sega", year: 1988, family: "sega", form: "home",
    accent: "#3068FF", photo: "md.jpg", extensions: ["md", "gen", "smd", "bin"],
    cores: [CORES.genesis_plus_gx, CORES.picodrive], aspect: 4 / 3,
    faceButtons: [{ pad: "y", label: "A" }, { pad: "b", label: "B" }, { pad: "a", label: "C" }],
    shoulderButtons: [], hasSelect: false, bios: [], status: "ready",
    cheatFormats: "Game Genie (ABCD-EFGH) · Action Replay (FFFE12:0009)",
  },
  {
    id: "gb", name: "Game Boy", short: "GB", aliases: ["DMG"], nicknameAr: "جيم بوي",
    maker: "Nintendo", year: 1989, family: "gameboy", form: "handheld-v",
    accent: "#8FB573", photo: "gb.jpg", extensions: ["gb"],
    cores: [CORES.gambatte, CORES.mgba, CORES.gearboy], aspect: 10 / 9,
    faceButtons: nintendoFace, shoulderButtons: [], hasSelect: true, bios: [], status: "ready",
    cheatFormats: "Game Genie (123-456-789) · GameShark (01FF16D0)",
  },
  {
    id: "gg", name: "Game Gear", short: "GG", aliases: [], nicknameAr: "جيم جير",
    maker: "Sega", year: 1990, family: "sega", form: "handheld-h",
    accent: "#5AA2FF", photo: "gg.jpg", extensions: ["gg"],
    cores: [CORES.genesis_plus_gx, CORES.gearsystem], aspect: 10 / 9,
    faceButtons: [{ pad: "b", label: "1" }, { pad: "a", label: "2" }], shoulderButtons: [], hasSelect: false, bios: [], status: "ready",
    cheatFormats: "Game Genie (123-456-789) · Action Replay (00C000:09)",
  },
  {
    id: "snes", name: "Super Nintendo", short: "SNES", aliases: ["Super Famicom", "SFC"], nicknameAr: "سوبر نينتندو",
    maker: "Nintendo", year: 1990, family: "nintendo", form: "home",
    accent: "#C9506E", photo: "snes.jpg", extensions: ["sfc", "smc", "fig", "swc"],
    cores: [CORES.snes9x, CORES.snes9x2010], aspect: 4 / 3,
    faceButtons: snesFace, shoulderButtons: [{ pad: "l", label: "L" }, { pad: "r", label: "R" }], hasSelect: true, bios: [], status: "ready",
    cheatFormats: "Game Genie (DD62-6DAD) · Pro Action Replay (7E0DBE05)",
  },
  {
    id: "tdo", name: "3DO", short: "3DO", aliases: ["3DO Interactive Multiplayer"],
    maker: "Panasonic · Sanyo · GoldStar", year: 1993, family: "3do", form: "disc",
    accent: "#8A5FC7", photo: "tdo.jpg", extensions: ["iso", "cue", "chd"],
    cores: [CORES.opera], aspect: 4 / 3,
    faceButtons: [{ pad: "y", label: "C" }, { pad: "x", label: "B" }, { pad: "b", label: "A" }],
    shoulderButtons: [{ pad: "l", label: "L" }, { pad: "r", label: "R" }],
    hasSelect: false,
    bios: [{ fileName: "panafz1.bin", required: true, description: "3DO BIOS (Panasonic FZ-1) — needed to boot any disc" }],
    status: "experimental",
    noRewind: true,
  },
  {
    id: "psx", name: "PlayStation", short: "PS1", aliases: ["PSX", "PSone"], nicknameAr: "بلايستيشن",
    maker: "Sony", year: 1994, family: "sony", form: "disc",
    accent: "#6F6BF5", photo: "psx.jpg", extensions: ["cue", "chd", "pbp", "iso", "img", "m3u", "bin"],
    cores: [CORES.pcsx_rearmed], aspect: 4 / 3,
    faceButtons: [
      { pad: "y", label: "□" }, { pad: "x", label: "△" }, { pad: "b", label: "✕" }, { pad: "a", label: "○" },
    ],
    shoulderButtons: [{ pad: "l", label: "L1" }, { pad: "r", label: "R1" }, { pad: "l2", label: "L2" }, { pad: "r2", label: "R2" }],
    hasSelect: true,
    bios: [{ fileName: "scph5501.bin", required: false, description: "US BIOS — optional, improves compatibility" }],
    status: "ready",
    noRewind: true,
    cheatFormats: "GameShark (80012345 0063)",
  },
  {
    id: "vb", name: "Virtual Boy", short: "VB", aliases: ["VUE"],
    maker: "Nintendo", year: 1995, family: "nintendo", form: "home",
    accent: "#E23B3B", extensions: ["vb", "vboy"],
    cores: [CORES.mednafen_vb], aspect: 12 / 7,
    faceButtons: nintendoFace,
    // The second D-pad's down/right sit on stick clicks, which the touch pad has no slot for.
    shoulderButtons: [{ pad: "l", label: "L" }, { pad: "r", label: "R" }], hasSelect: true, bios: [], status: "experimental",
  },
  {
    id: "n64", name: "Nintendo 64", short: "N64", aliases: ["Ultra 64"], nicknameAr: "نينتندو 64",
    maker: "Nintendo", year: 1996, family: "nintendo", form: "home",
    accent: "#E0643C", photo: "n64.jpg", extensions: ["n64", "z64", "v64"],
    cores: [CORES.mupen64plus_next], aspect: 4 / 3,
    faceButtons: [{ pad: "y", label: "B" }, { pad: "b", label: "A" }],
    shoulderButtons: [{ pad: "l", label: "L" }, { pad: "r", label: "R" }, { pad: "l2", label: "Z" }],
    hasSelect: false, bios: [], status: "experimental",
    noRewind: true,
    cheatFormats: "GameShark (80012345 0063)",
  },
  {
    id: "gbc", name: "Game Boy Color", short: "GBC", aliases: [], nicknameAr: "جيم بوي كولور",
    maker: "Nintendo", year: 1998, family: "gameboy", form: "handheld-v",
    accent: "#4FB79C", photo: "gbc.jpg", extensions: ["gbc"],
    cores: [CORES.gambatte, CORES.mgba, CORES.gearboy], aspect: 10 / 9,
    faceButtons: nintendoFace, shoulderButtons: [], hasSelect: true, bios: [], status: "ready",
    cheatFormats: "Game Genie (123-456-789) · GameShark (01FF16D0)",
  },
  {
    id: "ngp", name: "Neo Geo Pocket", short: "NGP", aliases: ["NGPC", "Neo Geo Pocket Color"], nicknameAr: "نيو جيو بوكيت",
    maker: "SNK", year: 1998, family: "snk", form: "handheld-h",
    accent: "#D9B24A", extensions: ["ngp", "ngc", "ngpc"],
    cores: [CORES.mednafen_ngp], aspect: 160 / 152,
    faceButtons: [{ pad: "b", label: "A" }, { pad: "a", label: "B" }], shoulderButtons: [], hasSelect: false, bios: [], status: "experimental",
  },
  {
    id: "ws", name: "WonderSwan", short: "WS", aliases: ["WonderSwan Color", "WSC"],
    maker: "Bandai", year: 1999, family: "bandai", form: "handheld-h",
    accent: "#58B7C9", extensions: ["ws", "wsc"],
    cores: [CORES.mednafen_wswan], aspect: 14 / 9,
    faceButtons: nintendoFace,
    // WonderSwan has a second four-way pad ("Y cursor").
    shoulderButtons: [{ pad: "l", label: "Y◀" }, { pad: "l2", label: "Y▼" }, { pad: "r2", label: "Y▲" }, { pad: "r", label: "Y▶" }],
    hasSelect: true, bios: [], status: "experimental",
  },
  {
    id: "gba", name: "Game Boy Advance", short: "GBA", aliases: ["AGB"], nicknameAr: "جيم بوي أدفانس",
    maker: "Nintendo", year: 2001, family: "gameboy", form: "handheld-h",
    accent: "#8A9BE0", photo: "gba.jpg", extensions: ["gba"],
    cores: [CORES.mgba], aspect: 3 / 2,
    faceButtons: nintendoFace, shoulderButtons: [{ pad: "l", label: "L" }, { pad: "r", label: "R" }], hasSelect: true,
    bios: [{ fileName: "gba_bios.bin", required: false, description: "Optional — mGBA ships an HLE BIOS" }],
    status: "ready",
    cheatFormats: "GameShark · Action Replay (XXXXXXXX YYYYYYYY)",
  },
];

const byId = new Map(CONSOLES.map((c) => [c.id, c]));

export function getConsole(id: string): ConsoleDef | undefined {
  return byId.get(id as ConsoleId);
}

export function requireConsole(id: string): ConsoleDef {
  const c = byId.get(id as ConsoleId);
  if (!c) throw new Error(`Unknown console "${id}"`);
  return c;
}

export function consolesForExtension(ext: string): ConsoleDef[] {
  const e = ext.toLowerCase().replace(/^\./, "");
  return CONSOLES.filter((c) => c.extensions.includes(e));
}

export const ALL_EXTENSIONS = Array.from(new Set(CONSOLES.flatMap((c) => c.extensions))).concat(["zip"]);
