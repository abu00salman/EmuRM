import type { ShaderChoice } from "@/lib/engine/shaders";
import type { PadButton } from "@/lib/consoles/types";
import type { AspectMode } from "@/lib/engine/types";

export type ScreenFilter = "off" | "scanlines" | "crt" | "lcd";
/** "fixed": the D-pad sits at a set spot. "floating": it recenters on the first touch,
 *  like the virtual sticks in most modern mobile games (PUBG Mobile, COD Mobile, …). */
export type TouchStyle = "fixed" | "floating";
/** Visual skin for the on-screen buttons — independent of `touchStyle`, which is layout. */
export type TouchTheme = "default" | "neon" | "mono" | "retro";

export interface PlayerSettings {
  aspect: AspectMode;
  filter: ScreenFilter;
  volume: number;
  showFps: boolean;
  smoothing: boolean;
  /** Optional GPU presentation; off by default on every device. */
  shader: ShaderChoice;
  autosave: boolean;
  /** Seconds between automatic saves while playing */
  autosaveEvery: number;
  /** Keep a short history so a held button plays the game backwards */
  rewind: boolean;
  /** Fast-forward multiplier; 0 = unlimited */
  speed: 2 | 4 | 8 | 0;
  /** Buttons that auto-repeat while held (player 1) */
  turbo: PadButton[];
  touchControls: "auto" | "always" | "never";
  touchStyle: TouchStyle;
  touchTheme: TouchTheme;
  /** How the mirrored picture is composed for AirPlay — independent of the on-device `aspect`,
   *  since the receiving TV's screen shape has nothing to do with this device's own stage. */
  airplayScaling: AspectMode;
}

export const DEFAULT_PLAYER: PlayerSettings = {
  aspect: "native",
  filter: "off",
  volume: 0.8,
  showFps: false,
  smoothing: false,
  shader: "off",
  autosave: true,
  autosaveEvery: 60,
  rewind: true,
  speed: 4,
  turbo: [],
  touchControls: "auto",
  touchStyle: "floating",
  touchTheme: "default",
  airplayScaling: "native",
};
