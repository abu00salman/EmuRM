import { sharpShaderFiles } from "./sharp-shader";
import { externalShaderFiles, isShaderId } from "./shaders";
import { Nostalgist } from "nostalgist";
import { applyCheats } from "./cheats";
import { multiplayerConfig } from "./multiplayer";
import { TurboDriver } from "./turbo";
import type { PadButton } from "@/lib/consoles/types";
import { installMsxSystem, MSX_SYSTEM_DIRECTORY, prepareMsxSystem } from "./msx-system";
import {
  CoreUnavailableError,
  type AspectMode,
  type EmulatorEngine,
  type EmulatorSession,
  type InputBindings,
  type LaunchSpec,
} from "./types";

const CORE_BASE = (process.env.NEXT_PUBLIC_CORE_BASE ?? "").replace(/\/$/, "");
// Cores we ship ourselves under public/cores/ work on every deployment without a deployer
// having to set NEXT_PUBLIC_CORE_BASE — same static export, same basePath handling as
// every other same-origin asset in the app (see next.config.ts).
const BUNDLED_CORE_BASE = `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/cores`;

const PAD: PadButton[] = ["up", "down", "left", "right", "a", "b", "x", "y", "l", "r", "l2", "r2", "start", "select"];

/** RetroArch key name + DOM code of a key no keyboard shortcut or pad binding uses.
 *  Rewind is a "hold" hotkey, so it needs a real key to be held, not a one-shot command. */
const REWIND_KEY = { ra: "scroll_lock", code: "ScrollLock" };

function inputConfig(input: InputBindings, turbo: ReadonlySet<PadButton>): Record<string, string | number> {
  const cfg: Record<string, string | number> = {};
  for (const b of PAD) {
    cfg[`input_player1_${b}`] = input.keyboard[b] ?? "nul";
    const pad = input.gamepad[b];
    cfg[`input_player1_${b}_btn`] = pad === undefined || turbo.has(b) ? "nul" : pad; // turbo buttons are pulsed by TurboDriver
  }
  return cfg;
}

function aspectConfig(mode: AspectMode, native: number, stage: number): Record<string, string | number | boolean> {
  switch (mode) {
    case "native":
      return { aspect_ratio_index: 22, video_scale_integer: false, video_force_aspect: true };
    case "integer":
      return { aspect_ratio_index: 22, video_scale_integer: true, video_force_aspect: true };
    case "4:3":
      return { aspect_ratio_index: 20, video_aspect_ratio: "1.333333", video_force_aspect: true, video_scale_integer: false };
    case "16:9":
      return { aspect_ratio_index: 20, video_aspect_ratio: "1.777778", video_force_aspect: true, video_scale_integer: false };
    case "stretch":
    case "extended":
      return { aspect_ratio_index: 20, video_aspect_ratio: (stage || native).toFixed(6), video_force_aspect: true, video_scale_integer: false };
  }
}

const toDb = (v: number) => (v <= 0.001 ? -80 : Math.max(-80, 20 * Math.log10(v)));

interface ALContext {
  gain?: GainNode;
  audioCtx?: AudioContext;
}

function audioContexts(n: Nostalgist): ALContext[] {
  try {
    const AL = n.getEmscriptenAL() as { currentCtx?: ALContext; contexts?: Record<string, ALContext> } | undefined;
    if (!AL) return [];
    const list = Object.values(AL.contexts ?? {});
    if (AL.currentCtx && !list.includes(AL.currentCtx)) list.push(AL.currentCtx);
    return list.filter(Boolean);
  } catch {
    return [];
  }
}

class LibretroSession implements EmulatorSession {
  readonly capabilities = { saveStates: true, fastForward: true, runtimeVolume: true, screenshot: true, sram: true, audioStream: true, rewind: false, cheats: true };
  private paused = false;
  private ff = false;
  private slow = false;
  private rewinding = false;
  private preview: Blob | undefined;
  private pausing = 0;
  private turbo: TurboDriver | null = null;
  private audioDest: MediaStreamAudioDestinationNode | null = null;

  constructor(private readonly n: Nostalgist, private readonly spec: LaunchSpec) {
    this.capabilities.rewind = !!spec.rewind;
    if (spec.turbo?.length) {
      this.turbo = new TurboDriver(spec.turbo, spec.input, (b, down) => this.rawPress(b, down, 1), () => !this.paused);
    }
  }

  pause() {
    if (this.paused) return;
    this.setRewind(false);
    this.turbo?.releaseAll();
    this.paused = true;
    // The WebGL buffer is only readable in the frame that drew it. Let one last frame
    // render so slots saved from the pause menu get a picture, then really stop.
    const stop = () => {
      this.pausing = 0;
      if (this.paused) this.n.pause();
    };
    if (document.visibilityState === "hidden") stop();
    else this.pausing = requestAnimationFrame(() => { void this.grab(); stop(); });
    for (const c of audioContexts(this.n)) void c.audioCtx?.suspend();
  }
  resume() {
    if (!this.paused) return;
    if (this.pausing) {
      cancelAnimationFrame(this.pausing); // never actually stopped
      this.pausing = 0;
    } else this.n.resume();
    this.paused = false;
    for (const c of audioContexts(this.n)) void c.audioCtx?.resume();
  }
  restart() {
    this.n.restart();
  }
  isPaused() {
    return this.paused;
  }
  async saveState() {
    if (!this.paused && document.visibilityState === "visible") {
      await Promise.race([
        new Promise<void>((done) => requestAnimationFrame(() => void this.grab().then(done))),
        new Promise<void>((done) => setTimeout(done, 400)),
      ]);
    }
    const { state } = await this.n.saveState();
    return { state, thumbnail: this.preview };
  }
  /** Copies the picture the core just drew into a small preview, without RetroArch's own
   *  thumbnail writer (which some cores never complete). Must run inside the frame. */
  private async grab() {
    try {
      const src = this.spec.canvas;
      if (!src.width || !src.height) return;
      const mode = this.spec.aspect;
      const want = mode === "16:9" ? 16 / 9 : mode === "4:3" ? 4 / 3 : mode === "native" || mode === "integer" ? this.spec.console.aspect : src.width / src.height;
      const w = Math.min(src.width, src.height * want);
      const h = w / want;
      const out = document.createElement("canvas");
      out.width = 320;
      out.height = Math.max(1, Math.round(320 / want));
      out.getContext("2d")?.drawImage(src, (src.width - w) / 2, (src.height - h) / 2, w, h, 0, 0, out.width, out.height);
      const blob = await new Promise<Blob | null>((done) => out.toBlob(done, "image/png"));
      if (blob) this.preview = blob;
    } catch {
      /* a missing preview must never fail a save */
    }
  }
  async loadState(state: Blob) {
    await this.n.loadState(state);
  }
  async saveSram() {
    try {
      // _cmd_savefiles flushes battery memory synchronously into Emscripten FS.
      // Nostalgist.saveSRAM() then polls for a file for up to a minute even when
      // this cartridge has no battery RAM. Read only a file that actually exists:
      // optional SRAM must never keep a completed savestate busy or block exit.
      const emulator = this.n.getEmulator();
      emulator.callCommand("_cmd_savefiles");
      const options = emulator.getOptions();
      const rom = options.rom[0];
      if (!rom) return null;
      const name = `${rom.baseName}.${options.sramType}`;
      const fs = this.n.getEmscriptenFS();
      const directory = "/home/web_user/retroarch/userdata/saves";
      for (const core of fs.readdir(directory)) {
        if (core === "." || core === "..") continue;
        try {
          const data = fs.readFile(`${directory}/${core}/${name}`, { encoding: "binary" });
          if (data.length) return new Blob([new Uint8Array(data).buffer], { type: "application/octet-stream" });
        } catch { /* This core has no battery file for the current cartridge. */ }
      }
      return null;
    } catch {
      return null; // core has no battery RAM
    }
  }
  screenshot() {
    return this.n.screenshot();
  }
  setFastForward(on: boolean) {
    if (on === this.ff) return;
    if (on) this.setSlowMotion(false);
    this.n.sendCommand("FAST_FORWARD");
    this.ff = on;
  }
  isFastForward() {
    return this.ff;
  }
  setSlowMotion(on: boolean) {
    if (on === this.slow) return;
    if (on) this.setFastForward(false);
    this.n.sendCommand("SLOWMOTION");
    this.slow = on;
  }
  isSlowMotion() {
    return this.slow;
  }
  setRewind(on: boolean) {
    if (on === this.rewinding || !this.capabilities.rewind || (on && this.paused)) return;
    this.rewinding = on;
    // Nostalgist types these as private; they are how its own pressDown/pressUp work.
    const emulator = this.n.getEmulator() as unknown as { keyboardDown(code: string): void; keyboardUp(code: string): void };
    if (on) emulator.keyboardDown(REWIND_KEY.code);
    else emulator.keyboardUp(REWIND_KEY.code);
  }
  setCheats(codes: readonly string[]) {
    return applyCheats(this.n.getEmscriptenModule(), codes);
  }
  setVolume(v: number) {
    const ctxs = audioContexts(this.n);
    for (const c of ctxs) if (c.gain) c.gain.gain.value = Math.max(0, Math.min(1, v));
    return ctxs.some((c) => c.gain);
  }
  press(button: PadButton, down: boolean, player = 1) {
    if (player === 1 && this.turbo?.handles(button)) this.turbo.hold(button, down, "touch");
    else this.rawPress(button, down, player);
  }
  private rawPress(button: PadButton, down: boolean, player: number) {
    if (down) this.n.pressDown({ button, player });
    else this.n.pressUp({ button, player });
  }
  resize(width: number, height: number) {
    if (width > 0 && height > 0) this.n.resize({ width, height });
  }
  frameCount() {
    try {
      const em = this.n.getEmscripten() as {
        Browser?: { mainLoop?: { currentFrameNumber?: number } };
        MainLoop?: { currentFrameNumber?: number };
      };
      return em?.MainLoop?.currentFrameNumber ?? em?.Browser?.mainLoop?.currentFrameNumber ?? null;
    } catch {
      return null;
    }
  }
  captureAudioStream() {
    try {
      if (this.audioDest) return this.audioDest.stream;
      // Fan the existing gain node out to a second destination alongside the normal
      // speaker output — Web Audio nodes support multiple simultaneous connections,
      // so this doesn't touch what the player actually hears.
      const ctx = audioContexts(this.n).find((c) => c.gain && c.audioCtx);
      if (!ctx?.gain || !ctx.audioCtx) return null;
      this.audioDest = ctx.audioCtx.createMediaStreamDestination();
      ctx.gain.connect(this.audioDest);
      return this.audioDest.stream;
    } catch {
      return null;
    }
  }
  async destroy() {
    cancelAnimationFrame(this.pausing);
    this.turbo?.destroy();
    try {
      this.audioDest?.disconnect();
    } catch {
      /* already gone */
    }
    this.audioDest = null;
    try {
      this.n.exit({ removeCanvas: false });
    } catch {
      /* already gone */
    }
  }
}

export const libretroEngine: EmulatorEngine = {
  id: "libretro",
  async launch(spec: LaunchSpec) {
    const { core } = spec;
    const base = core.bundled ? BUNDLED_CORE_BASE : CORE_BASE;
    if (core.hosting === "self" && !base) {
      throw new CoreUnavailableError(
        core.id,
        `${spec.console.name} needs the ${core.id} core, which has no public web build. ` +
          `Build it with Emscripten and set NEXT_PUBLIC_CORE_BASE (see public/cores/README.md).`,
      );
    }
    spec.onPhase?.("core");
    const msxSystem = core.id === "bluemsx" ? await prepareMsxSystem(spec) : undefined;

    const coreInput = base
      ? { name: core.id, js: `${base}/${core.id}_libretro.js`, wasm: `${base}/${core.id}_libretro.wasm` }
      : core.id;

    // Cue sheets must come first so the core opens the right file.
    const files = [...spec.files].sort((a, b) => Number(/\.(cue|m3u)$/i.test(b.name)) - Number(/\.(cue|m3u)$/i.test(a.name)));
    // Nostalgist treats File as Blob and generates a .bin name. Pass explicit
    // filenames: blueMSX uses the extension to identify cartridge/disk/tape media.
    const rom = files.map((f) => ({ fileName: f.name, fileContent: f.blob }));
    const bios = msxSystem ? [] : spec.bios.map((f) => ({ fileName: f.name, fileContent: f.blob }));

    // A shader that fails to load must never block the game: fall back to none.
    let shaderName: string | undefined;
    let shaderFiles: { fileName: string; fileContent: Blob }[] = [];
    if (spec.shader === "sharp") {
      shaderName = "emurm-sharp";
      shaderFiles = sharpShaderFiles();
    } else if (isShaderId(spec.shader)) {
      try {
        shaderFiles = await externalShaderFiles(spec.shader);
        shaderName = spec.shader;
      } catch { /* run without the shader */ }
    }

    const n = await Nostalgist.launch({
      element: spec.canvas,
      shader: shaderName,
      resolveShader: () => shaderFiles,
      core: coreInput,
      rom: rom.length === 1 ? rom[0] : rom,
      bios: bios.length ? bios : undefined,
      state: spec.state,
      sram: spec.sram,
      signal: spec.signal,
      respondToGlobalEvents: true,
      style: { width: "100%", height: "100%", backgroundColor: "transparent", imageRendering: spec.smoothing ? "auto" : "pixelated" },
      size: "auto",
      retroarchCoreConfig: msxSystem ? { bluemsx_msxtype: msxSystem.machine } : {},
      retroarchConfig: {
        ...(msxSystem ? { system_directory: MSX_SYSTEM_DIRECTORY } : {}),
        ...inputConfig(spec.input, new Set(spec.turbo)),
        ...multiplayerConfig(spec.input, spec.console.form !== "computer"),
        ...aspectConfig(spec.aspect, spec.console.aspect, spec.stageAspect),
        video_smooth: spec.smoothing,
        video_shader_enable: !!shaderName,
        audio_volume: toDb(spec.volume),
        fastforward_ratio: spec.speed ?? 4,
        slowmotion_ratio: 3,
        // Confirmed directly: at least stella2014 (Atari 2600) never writes the
        // thumbnail file RetroArch's "enable" option asks for, so saveState()'s
        // Promise.all([state file, thumbnail file]) sits waiting on the half that
        // never arrives — up to ~60s (the fs-polling loop's own retry budget) before
        // it finally times out. That's the save/load "hangs, sometimes comes back
        // with a stuck save screen" symptom end to end. The thumbnail is cosmetic
        // (a preview image in the save-slot list); disabling it removes the only
        // unreliable half of the save, leaving just the state-file wait, which is a
        // file this app itself just wrote and reads back almost immediately.
        savestate_thumbnail_enable: false,
        savestate_auto_load: false,
        // Nostalgist looks for saves in a folder per core. The bundled Atari 2600 and N64
        // builds are older and default to one flat folder, so their save slots timed out and
        // their in-game saves were never found. Newer cores already default to this.
        sort_savestates_enable: true,
        sort_savefiles_enable: true,
        notification_show_fast_forward: false,
        menu_enable_widgets: false,
        input_joypad_driver: "rwebpad",
        input_autodetect_enable: true,
        rewind_enable: !!spec.rewind,
        // Two frames per step halves the cost of keeping history and still looks smooth.
        rewind_granularity: 2,
        rewind_buffer_size: 32 * 1024 * 1024,
        input_rewind: spec.rewind ? REWIND_KEY.ra : "nul",
        video_font_enable: false,
        // `respondToGlobalEvents: true` (below) makes RetroArch's own keyboard glue listen
        // on `document`, so without this it also reacts to its *own* default hotkeys for
        // the exact keys the player UI already owns (F11 fullscreen, F2/F4 save/load, Esc
        // menu, F9 screenshot) — two independent handlers racing on the same keypress is
        // what caused fullscreen to flicker on/off. The UI is the single source of truth
        // for all of these, so RetroArch's copies are unbound ("nul").
        input_toggle_fullscreen: "nul",
        input_save_state: "nul",
        input_load_state: "nul",
        input_screenshot: "nul",
        input_menu_toggle: "nul",
        input_exit_emulator: "nul",
        input_pause_toggle: "nul",
      } as never,
      beforeLaunch: async (emulator) => {
        // Multiple machines contain config.ini. Install directly into their
        // own directories; Nostalgist's BIOS writer stages basenames at /.
        if (msxSystem) {
          const fs = emulator.getEmscriptenFS();
          installMsxSystem(fs, msxSystem.files);
          // blueMSX opens its entire M3U playlist during boot. Nostalgist
          // normally stages additional discs lazily, so write all of them now.
          const contentDirectory = "/home/web_user/retroarch/userdata/content";
          for (const file of files) {
            if (file.name.includes("/") || file.name.includes("\\") || file.name === "..") throw new Error("Invalid MSX content filename.");
            fs.writeFile(`${contentDirectory}/${file.name}`, new Uint8Array(await file.blob.arrayBuffer()));
          }
          spec.signal?.throwIfAborted();
        }
        spec.onPhase?.("boot");
      },
    });

    const session = new LibretroSession(n, spec);
    if (spec.cheats?.length) session.setCheats(spec.cheats);
    spec.onPhase?.("running");
    return session;
  },
};
