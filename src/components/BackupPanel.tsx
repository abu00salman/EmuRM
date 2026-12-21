"use client";
import { useRef, useState } from "react";
import { createBackup, restoreBackup, type BackupScope } from "@/lib/library/backup";
import { ZipTooBigError } from "@/lib/library/store-zip";
import { downloadBlob } from "@/lib/download";
import { useUI } from "@/stores/ui";
import { useT } from "@/lib/i18n";

export function BackupPanel() {
  const t = useT();
  const toast = useUI((s) => s.toast);
  const input = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<number | null>(null);

  const backup = async (scope: BackupScope) => {
    setProgress(0);
    try {
      const blob = await createBackup(scope, setProgress);
      downloadBlob(blob, `EmuRM ${scope === "all" ? "full" : "saves"} ${new Date().toISOString().slice(0, 10)}.zip`);
      toast({ message: t("backup.done") });
    } catch (e) {
      console.error(e);
      toast({ message: t(e instanceof ZipTooBigError ? "backup.tooBig" : "backup.failed"), tone: "error" });
    } finally {
      setProgress(null);
    }
  };

  const restore = async (file: File) => {
    setProgress(0);
    try {
      toast({ message: t("backup.restored", await restoreBackup(file, setProgress)) });
    } catch (e) {
      console.error(e);
      toast({ message: t("backup.invalid"), tone: "error" });
    } finally {
      setProgress(null);
    }
  };

  const busy = progress !== null;
  const rows = [
    { label: t("backup.savesOnly"), hint: t("backup.savesHint"), run: () => void backup("saves") },
    { label: t("backup.everything"), hint: t("backup.everythingHint"), run: () => void backup("all") },
    { label: t("backup.restore"), hint: t("backup.restoreHint"), run: () => input.current?.click() },
  ];
  return (
    <div className="divide-y divide-line rounded-2xl border border-line">
      {rows.map((r) => (
        <button key={r.label} data-nav disabled={busy} onClick={r.run} className="block w-full px-5 py-4 text-start transition-colors hover:bg-white/[0.05] disabled:opacity-40">
          <span className="block text-sm font-semibold">{r.label}</span>
          <span className="mt-0.5 block text-xs leading-relaxed text-muted">{r.hint}</span>
        </button>
      ))}
      {busy && <p role="status" className="px-5 py-3 text-sm tabular-nums text-muted">{t("backup.working", { percent: Math.round(progress * 100) })}</p>}
      <input
        ref={input}
        type="file"
        accept=".zip,application/zip"
        aria-label={t("backup.restore")}
        className="sr-only"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void restore(f);
        }}
      />
    </div>
  );
}
