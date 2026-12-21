"use client";
import { useState } from "react";
import type { ConsoleDef } from "@/lib/consoles/types";
import type { GameRecord } from "@/lib/db/schema";
import { cheatsKey, setSetting } from "@/lib/db/repo";
import { useSetting } from "@/lib/db/hooks";
import { isPlausibleCode, normalizeCode, type Cheat } from "@/lib/engine/cheats";
import { useT } from "@/lib/i18n";
import { Icon } from "./Icon";

const NONE: Cheat[] = [];

export function CheatsPanel({ game, console: c, onApply }: { game: GameRecord; console: ConsoleDef; onApply: (cheats: Cheat[]) => boolean }) {
  const cheats = useSetting<Cheat[]>(cheatsKey(game.id), NONE);
  const t = useT();
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);

  const save = async (next: Cheat[]) => {
    setError(onApply(next) ? null : t("cheats.unsupported"));
    await setSetting(cheatsKey(game.id), next);
  };

  const add = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = normalizeCode(code);
    if (!isPlausibleCode(clean)) return setError(t("cheats.invalid"));
    const label = name.trim() || t("cheats.untitled", { n: cheats.length + 1 });
    void save([...cheats, { id: crypto.randomUUID(), name: label, code: clean, on: true }]);
    setName("");
    setCode("");
  };

  return (
    <div className="flex flex-col gap-5">
      <p className="text-sm text-muted">{t("cheats.lead")}</p>
      {cheats.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-white/15 px-4 py-6 text-center text-sm text-faint">{t("cheats.empty")}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {cheats.map((cheat) => (
            <li key={cheat.id} className="flex items-center gap-3 rounded-2xl border border-line px-4 py-3">
              <div className="min-w-0 flex-1">
                <p dir="auto" className="truncate text-sm font-semibold">{cheat.name}</p>
                <p dir="ltr" className="truncate text-start font-mono text-xs text-faint">{cheat.code.replaceAll("+", " + ")}</p>
              </div>
              <button
                data-nav
                role="switch"
                aria-checked={cheat.on}
                aria-label={cheat.name}
                dir="ltr"
                onClick={() => void save(cheats.map((x) => (x.id === cheat.id ? { ...x, on: !x.on } : x)))}
                className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${cheat.on ? "bg-[color:var(--accent)]" : "bg-white/15"}`}
              >
                <span className={`absolute left-0 top-1 h-5 w-5 rounded-full bg-white transition-transform ${cheat.on ? "translate-x-6" : "translate-x-1"}`} />
              </button>
              <button
                data-nav
                aria-label={t("cheats.remove", { name: cheat.name })}
                onClick={() => void save(cheats.filter((x) => x.id !== cheat.id))}
                className="rounded-full p-1.5 text-faint hover:bg-white/10 hover:text-white"
              >
                <Icon name="close" className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={add} className="flex flex-col gap-3 border-t border-line pt-5">
        <label className="text-sm text-muted">
          {t("cheats.name")}
          <input dir="auto" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} placeholder={t("cheats.namePlaceholder")} className="mt-1 w-full rounded-xl border border-line bg-white/[0.04] px-3 py-2.5 text-base text-white outline-none focus:border-white/40" />
        </label>
        <label className="text-sm text-muted">
          {t("cheats.code")}
          <textarea dir="ltr" rows={2} value={code} onChange={(e) => setCode(e.target.value)} spellCheck={false} autoCapitalize="characters" autoCorrect="off" className="mt-1 w-full resize-y rounded-xl border border-line bg-white/[0.04] px-3 py-2.5 font-mono text-base text-white outline-none focus:border-white/40" />
          <span className="block text-xs text-faint">{t("cheats.codeHint")}</span>
        </label>
        {error && <p role="alert" className="text-sm text-amber-200">{error}</p>}
        <button data-nav type="submit" disabled={!code.trim()} className="rounded-full bg-white py-2.5 text-sm font-semibold text-black disabled:opacity-40">{t("cheats.add")}</button>
        <p className="text-xs leading-relaxed text-faint">
          {t("cheats.formats", { formats: "" })}
          <bdi dir="ltr">{c.cheatFormats}</bdi>
          <br />
          {t("cheats.warning")}
        </p>
      </form>
    </div>
  );
}
