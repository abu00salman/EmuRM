"use client";
import { useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import type { ConsoleDef } from "@/lib/consoles/types";
import { db, type GameRecord } from "@/lib/db/schema";
import { putSram, setCore } from "@/lib/db/repo";
import { downloadBlob } from "@/lib/download";
import { useUI } from "@/stores/ui";
import { useT } from "@/lib/i18n";

const MAX_SAVE = 2 * 1024 * 1024;

/** Core choice and battery-save import/export for one game. */
export function GameSaves({ game, console: c }: { game: GameRecord; console: ConsoleDef }) {
  const t = useT();
  const toast = useUI((s) => s.toast);
  const sram = useLiveQuery(async () => (await db().srams.get(game.id)) ?? null, [game.id]);
  const input = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<File | null>(null);
  const current = c.cores.find((x) => x.id === game.coreId) ?? c.cores[0];

  const store = async (f: File) => {
    setPending(null);
    await putSram(game.id, new Blob([await f.arrayBuffer()], { type: "application/octet-stream" }));
    toast({ message: t("gameActions.saveImported") });
  };

  const button = "rounded-full border border-white/15 px-4 py-2 text-sm hover:bg-white/10 disabled:opacity-40";
  return (
    <>
      {c.cores.length > 1 && (
        <section className="mt-6">
          <h3 className="text-sm font-semibold">{t("gameActions.core")}</h3>
          <div role="radiogroup" aria-label={t("gameActions.core")} className="mt-2 flex flex-wrap gap-2">
            {c.cores.filter((x) => x.hosting === "cdn" || x.bundled).map((x) => (
              <button
                key={x.id}
                data-nav
                role="radio"
                aria-checked={x.id === current.id}
                onClick={() => void setCore(game.id, x === c.cores[0] ? undefined : x.id)}
                className={`rounded-full px-3 py-1.5 text-sm transition-colors ${x.id === current.id ? "bg-white text-black" : "border border-white/15 text-muted hover:text-white"}`}
              >
                {x === c.cores[0] ? t("gameActions.coreDefault", { core: x.id }) : x.id}
              </button>
            ))}
          </div>
          <p className="mt-2 text-xs leading-relaxed text-faint">{t("gameActions.coreHint")}</p>
        </section>
      )}
      <section className="mt-6">
        <h3 className="text-sm font-semibold">{t("gameActions.saves")}</h3>
        {pending ? (
          <div className="mt-2 flex items-center gap-2">
            <p className="flex-1 text-sm text-muted">{t("gameActions.replaceSave")}</p>
            <button className={button} onClick={() => setPending(null)}>{t("gameActions.keep")}</button>
            <button className="rounded-full bg-white px-4 py-2 text-sm font-semibold text-black" onClick={() => void store(pending)}>{t("gameActions.replace")}</button>
          </div>
        ) : (
          <div className="mt-2 flex flex-wrap gap-2">
            <button data-nav className={button} onClick={() => input.current?.click()}>{t("gameActions.importSave")}</button>
            <button data-nav className={button} disabled={!sram} title={sram ? undefined : t("gameActions.noSave")} onClick={() => sram && downloadBlob(sram.blob, `${game.fileName.replace(/\.[^.]+$/, "")}.srm`)}>
              {t("gameActions.exportSave")}
            </button>
          </div>
        )}
        <p className="mt-2 text-xs leading-relaxed text-faint">{t("gameActions.savesHint")}</p>
        {/* No accept filter: iOS greys out extensions it doesn't know, like .srm */}
        <input
          ref={input}
          type="file"
          aria-label={t("gameActions.importSave")}
          className="sr-only"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (!f) return;
            if (f.size > MAX_SAVE || f.size === 0) return toast({ message: t("gameActions.saveTooBig"), tone: "error" });
            if (sram) setPending(f);
            else void store(f);
          }}
        />
      </section>
    </>
  );
}
