import type { PadButton } from "@/lib/consoles/types";
import { retroArchToCodes } from "@/lib/input/bindings";
import type { InputBindings } from "./types";

/** 15 presses a second: fast, yet every press and release spans a full 60 Hz frame or two. */
const HALF_PERIOD_MS = 33;

type Source = "touch" | "keyboard" | "gamepad";

/**
 * Auto-fire. Holding a turbo button (screen, keyboard or controller) sends a stream of
 * presses instead of one long one. Lives above the core, so it behaves the same everywhere.
 */
export class TurboDriver {
  private readonly buttons: ReadonlySet<PadButton>;
  private readonly held = new Map<PadButton, Set<Source>>();
  private readonly codes = new Map<string, PadButton>();
  private readonly pads: [PadButton, number][] = [];
  private readonly down = new Set<PadButton>();
  private readonly timer: ReturnType<typeof setInterval>;
  private phase = false;

  constructor(
    buttons: readonly PadButton[],
    input: InputBindings,
    private readonly send: (b: PadButton, down: boolean) => void,
    private readonly active: () => boolean,
  ) {
    this.buttons = new Set(buttons);
    for (const b of buttons) {
      for (const code of retroArchToCodes(input.keyboard[b])) this.codes.set(code, b);
      const index = input.gamepad[b];
      if (index !== undefined) this.pads.push([b, index]);
    }
    // Capture phase on window runs before RetroArch's own document listener.
    window.addEventListener("keydown", this.onKey, true);
    window.addEventListener("keyup", this.onKey, true);
    this.timer = setInterval(this.tick, HALF_PERIOD_MS);
  }

  handles(b: PadButton) {
    return this.buttons.has(b);
  }

  hold(b: PadButton, on: boolean, source: Source) {
    const sources = this.held.get(b) ?? new Set<Source>();
    if (on) sources.add(source);
    else sources.delete(source);
    this.held.set(b, sources);
    if (!sources.size) this.set(b, false);
  }

  releaseAll() {
    this.held.clear();
    for (const b of [...this.down]) this.set(b, false);
  }

  destroy() {
    clearInterval(this.timer);
    window.removeEventListener("keydown", this.onKey, true);
    window.removeEventListener("keyup", this.onKey, true);
    this.held.clear();
    this.down.clear();
  }

  private set(b: PadButton, on: boolean) {
    if (this.down.has(b) === on) return;
    if (on) this.down.add(b);
    else this.down.delete(b);
    this.send(b, on);
  }

  private readonly onKey = (e: KeyboardEvent) => {
    const b = this.codes.get(e.code);
    if (!b || !this.active()) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (!e.repeat) this.hold(b, e.type === "keydown", "keyboard");
  };

  private readonly tick = () => {
    if (!this.active()) return;
    if (this.pads.length) {
      const gp = navigator.getGamepads?.()[0];
      for (const [b, index] of this.pads) this.hold(b, !!gp?.buttons[index]?.pressed, "gamepad");
    }
    this.phase = !this.phase;
    for (const [b, sources] of this.held) if (sources.size) this.set(b, this.phase);
  };
}
