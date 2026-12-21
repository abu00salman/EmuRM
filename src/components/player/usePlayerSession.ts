"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { requireConsole } from "@/lib/consoles/registry";
import { loadEngine, MissingBiosError, type EmulatorSession, type InputBindings, type LaunchPhase } from "@/lib/engine";
import { getT } from "@/lib/i18n";
import { cheatsKey, getRom, getSetting, getSram, getState, listBios, markPlayed, putSram, putState } from "@/lib/db/repo";
import { activeCodes, type Cheat } from "@/lib/engine/cheats";
import type { GameRecord, SlotId } from "@/lib/db/schema";
import { makeThumbnail } from "@/lib/library/worker-client";
import type { PlayerSettings } from "@/stores/player-settings";

/** A state only loads safely in the core that wrote it. */
export class OtherCoreStateError extends Error {}

function coreFor(g: GameRecord) {
  const c = requireConsole(g.consoleId);
  return c.cores.find((x) => x.id === g.coreId) ?? c.cores[0];
}

/** Saves from before cores were recorded always came from the default one. */
function madeWith(g: GameRecord, stateCore: string | undefined) {
  return (stateCore ?? requireConsole(g.consoleId).cores[0].id) === coreFor(g).id;
}

export type Phase = "idle" | LaunchPhase | "error";

/** Carries which slot a save/load is actually for, so the pause menu can show the
 *  "Saving…"/"Loading…" label on that one row only — not on every slot at once, which
 *  read as every button being stuck rather than one being in progress. */
export type Busy = { kind: "saving" | "loading"; slot: SlotId } | { kind: "restarting" } | null;

/** Bounds an engine call that can otherwise hang silently (see savestate_thumbnail_enable
 *  in libretro-engine.ts for a confirmed real example) so a slow/stuck core fails fast
 *  and visibly instead of leaving the busy state — and the pause menu — stuck for up to
 *  a minute with no feedback. The underlying call isn't actually cancelled (JS promises
 *  can't be), it's just no longer awaited; a late resolution after the timeout already
 *  gave up is simply ignored. */
function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error(message)), ms)),
  ]);
}

interface Options {
  game: GameRecord | null | undefined;
  resume: boolean;
  settings: PlayerSettings;
  bindings: InputBindings;
  host: React.RefObject<HTMLDivElement | null>;
}

/**
 * Owns one emulator session's lifecycle: boot, relaunch with carried state,
 * autosave, battery-save sync, play-time accounting and teardown.
 */
export function usePlayerSession({ game, resume, settings, bindings, host }: Options) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState<Error | null>(null);
  const [paused, setPaused] = useState(false);
  const [ff, setFf] = useState(false);
  const [slow, setSlow] = useState(false);
  const [rewinding, setRewinding] = useState(false);
  /** The moment just before the last load, so a mistaken load can be taken back. */
  const beforeLoad = useRef<Blob | null>(null);
  /** A save/load/restart in flight. Surfaced so the pause menu can disable its
   *  buttons and show real feedback instead of looking unresponsive — the gap between
   *  "nothing visibly happened yet" and "it's actually working" is exactly what reads
   *  as a hang and invites the double-tap that then races two state loads against
   *  each other (see loadFrom below). */
  const [busy, setBusy] = useState<Busy>(null);
  // Mirrors `busy` for synchronous reads inside the guards below — React state updates
  // are batched/async, so two rapid taps (the exact double-tap this exists to stop)
  // could both read the same stale `busy` value from before the first tap's setBusy()
  // had actually applied. The ref updates immediately, in the same tick.
  const busyRef = useRef<Busy>(null);
  const session = useRef<EmulatorSession | null>(null);
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const abort = useRef<AbortController | null>(null);
  const tick = useRef<number>(0);
  const live = useRef({ settings, bindings, game });
  live.current = { settings, bindings, game };

  const teardown = useCallback(async () => {
    abort.current?.abort();
    const s = session.current;
    session.current = null;
    await s?.destroy();
    canvas.current?.remove();
    canvas.current = null;
  }, []);

  const boot = useCallback(
    async (carry?: Blob, fresh = false) => {
      const g = live.current.game;
      const el = host.current;
      if (!g || !el) return;
      await teardown();
      const ctrl = new AbortController();
      abort.current = ctrl;
      setError(null);
      setPhase("engine");
      try {
        const c = requireConsole(g.consoleId);
        const core = coreFor(g);
        beforeLoad.current = null;
        const [rom, bios, sram, state, cheats] = await Promise.all([
          getRom(g.id),
          listBios(c.id),
          getSram(g.id),
          // `fresh` forces a genuine from-scratch boot (used by restart(), below) —
          // it overrides even an auto-resume launch, which `carry`/`resume` alone don't.
          fresh ? Promise.resolve(undefined) : carry ? Promise.resolve(carry) : resume ? getState(g.id, "auto").then((s) => (s && madeWith(g, s.coreId) ? s.state : undefined)) : Promise.resolve(undefined),
          getSetting<Cheat[]>(cheatsKey(g.id), []),
        ]);
        if (!rom) throw new Error("This game's file is missing from this device. Add it again from the library.");
        const have = new Set(bios.map((b) => b.fileName));
        const missing = c.bios.filter((b) => b.required && !have.has(b.fileName)).map((b) => b.fileName);
        if (missing.length) throw new MissingBiosError(missing);

        const engine = await loadEngine(core.engine);
        if (ctrl.signal.aborted) return;

        const cv = document.createElement("canvas");
        cv.id = `rv-canvas-${Date.now()}`;
        cv.className = "absolute inset-0 h-full w-full";
        cv.tabIndex = -1;
        el.appendChild(cv);
        canvas.current = cv;
        const rect = el.getBoundingClientRect();
        const { settings: st, bindings: bd } = live.current;

        const s = await engine.launch({
          canvas: cv,
          console: c,
          core,
          files: rom.files,
          bios: bios.map((b) => ({ name: b.fileName, blob: b.blob })),
          state,
          sram,
          input: bd,
          volume: st.volume,
          aspect: st.aspect,
          // "extended" gives the whole stage to the picture (touch pad overlays it), so measure the
          // window itself: the layout may not have reflowed yet when a relaunch starts.
          stageAspect: st.aspect === "extended" ? window.innerWidth / Math.max(1, window.innerHeight) : rect.width / Math.max(1, rect.height),
          smoothing: st.smoothing,
          shader: st.shader,
          rewind: st.rewind && !c.noRewind,
          speed: st.speed,
          turbo: st.turbo,
          cheats: c.cheatFormats ? activeCodes(cheats, c.id) : [],
          signal: ctrl.signal,
          onPhase: (p) => !ctrl.signal.aborted && setPhase(p),
        });
        if (ctrl.signal.aborted) {
          await s.destroy();
          return;
        }
        session.current = s;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        s.resize(Math.round(rect.width * dpr), Math.round(rect.height * dpr));
        s.setVolume(st.volume);
        setPaused(false);
        setFf(false);
        setSlow(false);
        setRewinding(false);
        tick.current = performance.now();
        setPhase("running");
      } catch (e) {
        if (ctrl.signal.aborted) return;
        console.error(e);
        setError(e instanceof Error ? e : new Error(String(e)));
        setPhase("error");
      }
    },
    [host, resume, teardown],
  );

  /** Play time is counted only while the game is visibly running. */
  const flushTime = useCallback(async () => {
    const g = live.current.game;
    if (!g || !tick.current) return;
    const now = performance.now();
    const running = session.current && !session.current.isPaused() && document.visibilityState === "visible";
    const secs = running ? (now - tick.current) / 1000 : 0;
    tick.current = now;
    if (secs > 0.5) await markPlayed(g.id, Math.min(secs, 120));
  }, []);

  const saveTo = useCallback(async (slot: SlotId) => {
    const s = session.current;
    const g = live.current.game;
    if (!s || !g || busyRef.current) return null;
    busyRef.current = { kind: "saving", slot };
    setBusy({ kind: "saving", slot });
    try {
      const { state, thumbnail } = await withTimeout(s.saveState(), 12_000, getT()("player.error.saveTimedOut"));
      const thumb = thumbnail ? await makeThumbnail(thumbnail, 480).catch(() => thumbnail) : undefined;
      const rec = await putState(g.id, slot, state, thumb, coreFor(g).id);
      const sram = await s.saveSram();
      if (sram) await putSram(g.id, sram);
      return rec;
    } finally {
      busyRef.current = null;
      setBusy(null);
    }
  }, []);

  const loadFrom = useCallback(async (slot: SlotId) => {
    const s = session.current;
    const g = live.current.game;
    // The missing guard here was the real bug: two taps on "Load" (the natural
    // reaction to a save/load that LOOKS like it did nothing) fired two overlapping
    // loadState() calls — each one clears and rewrites the same state file the other
    // is mid-read of, which is exactly the kind of corruption that leaves input dead
    // afterward with no way back except abandoning the session entirely.
    if (!s || !g || busyRef.current) return false;
    busyRef.current = { kind: "loading", slot };
    setBusy({ kind: "loading", slot });
    try {
      const rec = await getState(g.id, slot);
      if (!rec) return false;
      if (!madeWith(g, rec.coreId)) throw new OtherCoreStateError(getT()("player.error.otherCore", { core: rec.coreId ?? requireConsole(g.consoleId).cores[0].id }));
      // The way back is a courtesy: it must never stand between the player and their save.
      // Systems with large states skip it (N64 can refuse a second snapshot outright).
      beforeLoad.current = requireConsole(g.consoleId).noRewind
        ? null
        : await withTimeout(s.saveState(), 4_000, "").then((x) => x.state).catch(() => null);
      await withTimeout(s.loadState(rec.state), 12_000, getT()("player.error.loadTimedOut"));
      return true;
    } finally {
      busyRef.current = null;
      setBusy(null);
    }
  }, []);

  /** Takes back the last load. One step only: it is for "oops, wrong slot". */
  const undoLoad = useCallback(async () => {
    const s = session.current;
    const back = beforeLoad.current;
    if (!s || !back || busyRef.current) return false;
    busyRef.current = { kind: "restarting" };
    setBusy({ kind: "restarting" });
    try {
      beforeLoad.current = null;
      await withTimeout(s.loadState(back), 12_000, getT()("player.error.loadTimedOut"));
      return true;
    } finally {
      busyRef.current = null;
      setBusy(null);
    }
  }, []);

  /** "Restart game" deliberately does NOT use the engine's own restart()/RESET command.
   *  That command sends its reset signal straight into the WASM core synchronously
   *  (Nostalgist's sendCommand() calls the exported WASM function directly, not through
   *  anything awaitable) while the core is still paused from opening the pause menu —
   *  not a state the RESET path is clearly meant to handle, and not worth trusting
   *  blind. A full teardown + reboot sidesteps it entirely and reuses the exact same
   *  launch path every game already starts through — already covers the paused case
   *  correctly, at the cost of a brief visible reload instead of an instant in-place
   *  reset. */
  const restart = useCallback(async () => {
    if (busyRef.current) return;
    busyRef.current = { kind: "restarting" };
    setBusy({ kind: "restarting" });
    try {
      await boot(undefined, true);
    } finally {
      busyRef.current = null;
      setBusy(null);
    }
  }, [boot]);

  const autosave = useCallback(async () => {
    if (!live.current.settings.autosave) {
      const s = session.current;
      const g = live.current.game;
      const sram = await s?.saveSram();
      if (sram && g) await putSram(g.id, sram);
      return;
    }
    await saveTo("auto").catch((e) => console.warn("[EmuRM] autosave failed", e));
  }, [saveTo]);

  /** Re-create the session (new aspect, bindings…) without losing the moment. */
  const relaunch = useCallback(async () => {
    const s = session.current;
    let carry: Blob | undefined;
    if (s) carry = (await s.saveState().catch(() => null))?.state;
    await boot(carry);
  }, [boot]);

  const exit = useCallback(async () => {
    await flushTime();
    if (session.current) await autosave();
    await teardown();
    setPhase("idle");
  }, [autosave, flushTime, teardown]);

  const togglePause = useCallback((force?: boolean) => {
    const s = session.current;
    if (!s) return;
    const next = force ?? !s.isPaused();
    if (next) {
      setRewinding(false);
      void flushTime();
      s.pause();
    } else {
      s.resume();
      tick.current = performance.now();
    }
    setPaused(next);
  }, [flushTime]);

  const toggleFf = useCallback(() => {
    const s = session.current;
    if (!s) return;
    s.setFastForward(!s.isFastForward());
    setFf(s.isFastForward());
    setSlow(s.isSlowMotion());
  }, []);

  const toggleSlow = useCallback(() => {
    const s = session.current;
    if (!s) return;
    s.setSlowMotion(!s.isSlowMotion());
    setSlow(s.isSlowMotion());
    setFf(s.isFastForward());
  }, []);

  /** Hold to run backwards; release to play on from there. */
  const rewind = useCallback((on: boolean) => {
    const s = session.current;
    if (!s?.capabilities.rewind || (on && s.isPaused())) return false;
    s.setRewind(on);
    setRewinding(on);
    return true;
  }, []);

  // Boot when the game record arrives
  const gameId = game?.id;
  useEffect(() => {
    if (!gameId) return;
    void boot();
    return () => {
      void teardown();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gameId]);

  // Periodic autosave + play time
  useEffect(() => {
    if (phase !== "running") return;
    const every = Math.max(20, settings.autosaveEvery) * 1000;
    const a = setInterval(() => {
      if (session.current && !session.current.isPaused() && document.visibilityState === "visible") void autosave();
    }, every);
    const t = setInterval(() => void flushTime(), 15000);
    return () => {
      clearInterval(a);
      clearInterval(t);
    };
  }, [phase, settings.autosaveEvery, autosave, flushTime]);

  // Save when the app goes to the background — the last reliable moment on mobile
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden" && session.current) {
        void flushTime();
        void autosave();
        session.current.pause();
        setPaused(true);
      }
    };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", onHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", onHide);
    };
  }, [autosave, flushTime]);

  // Keep the canvas matched to the stage (and to devicePixelRatio)
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      if (!entry) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      session.current?.resize(Math.round(entry.contentRect.width * dpr), Math.round(entry.contentRect.height * dpr));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [host]);

  // A stuck loading screen (hung engine/core fetch, a boot() that never settles) or a
  // core that's technically "running" but never actually produces a frame (crashed
  // mid-init, a corrupted asset) would otherwise leave the full-screen player overlay
  // up forever with no way out. Neither failure is hypothetical — this is what catches
  // them and turns them into the normal error screen (which already has working
  // "back to library" and "try again" actions), instead of a dead screen.
  const fail = useCallback(
    (messageKey: "player.error.timeout" | "player.error.stalled") => {
      setError(new Error(getT()(messageKey)));
      setPhase("error");
      void teardown();
    },
    [teardown],
  );
  useEffect(() => {
    if (phase === "engine" || phase === "core" || phase === "boot") {
      const timer = setTimeout(() => fail("player.error.timeout"), 30_000);
      return () => clearTimeout(timer);
    }
    if (phase === "running" && !paused) {
      let lastFrame = session.current?.frameCount() ?? null;
      let lastProgress = performance.now();
      const iv = setInterval(() => {
        const now = session.current?.frameCount() ?? null;
        if (now === null) return; // this engine can't report a frame count — nothing to watch
        if (now !== lastFrame) {
          lastFrame = now;
          lastProgress = performance.now();
          return;
        }
        if (performance.now() - lastProgress > 8_000) {
          fail("player.error.stalled");
        }
      }, 1000);
      return () => clearInterval(iv);
    }
  }, [phase, paused, fail]);

  /** True right after a load that can still be taken back. */
  const canUndoLoad = useCallback(() => !!beforeLoad.current, []);

  return { canUndoLoad, phase, error, paused, ff, slow, rewinding, toggleSlow, rewind, undoLoad, busy, session, boot, relaunch, exit, saveTo, loadFrom, restart, togglePause, toggleFf };
}
