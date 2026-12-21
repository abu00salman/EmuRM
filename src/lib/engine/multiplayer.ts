import type { PadButton } from "@/lib/consoles/types";
import type { InputBindings } from "./types";

/**
 * Player 2 on the same keyboard: I J K L to move, the keys around them to act.
 * None of these collide with player 1's defaults, and a key player 1 has been
 * remapped to is left to player 1.
 */
export const PLAYER2_KEYS: Partial<Record<PadButton, string>> = {
  up: "i", left: "j", down: "k", right: "l",
  a: "h", b: "g", x: "y", y: "t",
  l: "u", r: "o", start: "p", select: "n",
};

/**
 * RetroArch only knows the buttons of a controller it has a profile for, and the web build
 * ships none, so every port needs its buttons spelled out. Without this, a second controller
 * connects but does nothing. Extra controllers share player 1's button mapping.
 */
export function multiplayerConfig(input: InputBindings, keyboard: boolean): Record<string, string | number> {
  const cfg: Record<string, string | number> = {};
  const taken = new Set(Object.values(input.keyboard));
  for (let player = 2; player <= 4; player++) {
    for (const [pad, index] of Object.entries(input.gamepad)) {
      if (index !== undefined) cfg[`input_player${player}_${pad}_btn`] = index;
    }
  }
  if (keyboard) {
    for (const [pad, key] of Object.entries(PLAYER2_KEYS)) cfg[`input_player2_${pad}`] = taken.has(key) ? "nul" : key;
  }
  return cfg;
}
