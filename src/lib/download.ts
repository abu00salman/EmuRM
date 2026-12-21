"use client";

/** Saves through an a[download] click, the one path the native app shells also understand. */
export function downloadBlob(blob: Blob, fileName: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = fileName.replace(/[^\p{L}\p{N} ._()-]/gu, "") || "download";
  document.body.appendChild(a); // the shells listen on document, so it must be attached
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
}
