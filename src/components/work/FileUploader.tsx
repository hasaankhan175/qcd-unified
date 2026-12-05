"use client";

import { useMemo, useRef, useState } from "react";
import { FileIcon, Loader2, UploadCloud, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import type { FileCategory } from "@/lib/database.types";
import { useToast } from "@/components/ui/Toast";
import { safeFileName } from "@/lib/utils";

/** Small JPEG preview (max 480px) so lists never load full-size originals. */
async function makeThumb(file: File): Promise<Blob | null> {
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, 480 / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(bmp.width * scale)); c.height = Math.max(1, Math.round(bmp.height * scale));
    const ctx = c.getContext("2d"); if (!ctx) return null;
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height); ctx.drawImage(bmp, 0, 0, c.width, c.height);
    return await new Promise((r) => c.toBlob(r, "image/jpeg", 0.8));
  } catch { return null; }
}

export function FileUploader({ workId, category, uploadedBy, requiredTypes = [], hasThumbnail = false, onDone, label }: {
  workId: string; category: FileCategory; uploadedBy: string; requiredTypes?: string[]; hasThumbnail?: boolean;
  onDone?: () => void; label?: string;
}) {
  const supabase = useMemo(() => createClient(), []);
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);

  async function upload() {
    setBusy(true); setProgress(0);
    let thumbDone = hasThumbnail, failed = 0;
    for (const [i, file] of files.entries()) {
      const ext = (file.name.split(".").pop() || "").toUpperCase();
      const path = `${workId}/${category}/${Date.now()}-${safeFileName(file.name)}`;
      const up = await supabase.storage.from("work-files").upload(path, file, { upsert: false });
      if (up.error) { failed++; continue; }
      const ins = await supabase.from("work_files").insert({
        work_id: workId, uploaded_by: uploadedBy, file_name: file.name, storage_path: path, file_type: ext || "FILE",
        file_category: category, is_required: requiredTypes.includes(ext), file_size: file.size,
      });
      if (ins.error) { failed++; continue; }
      if (!thumbDone && /^(jpe?g|png)$/i.test(ext)) {
        const blob = await makeThumb(file);
        if (blob) {
          const tp = `${workId}/thumb.jpg`;
          const t = await supabase.storage.from("work-thumbnails").upload(tp, blob, { upsert: true, contentType: "image/jpeg" });
          if (!t.error) { await supabase.rpc("set_work_thumbnail", { p_work_id: workId, p_path: tp }); thumbDone = true; }
        }
      }
      setProgress(Math.round(((i + 1) / files.length) * 100));
    }
    setBusy(false);
    if (failed) toast.error(`File upload failed for ${failed} file${failed > 1 ? "s" : ""}. Please try again.`);
    else toast.success(`${files.length} file${files.length > 1 ? "s" : ""} uploaded.`);
    setFiles(failed ? files : []);
    onDone?.();
  }

  return (
    <div className="space-y-2">
      <div onClick={() => input.current?.click()} onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => { e.preventDefault(); setFiles((p) => [...p, ...Array.from(e.dataTransfer.files)]); }}
        className="flex cursor-pointer flex-col items-center justify-center rounded-md border border-dashed border-border-strong bg-surface-2 px-4 py-5 text-center hover:border-accent">
        <UploadCloud className="mb-1.5 h-5 w-5 text-text-muted" />
        <p className="text-xs text-text-secondary">{label ?? "Click to browse or drag files here"}</p>
        <p className="text-[10px] text-text-muted">Any file type — AI, EPS, SVG, CDR, DST, PES, EMB, EXP, JEF, PDF, JPG, PNG…</p>
        <input ref={input} type="file" multiple className="hidden" onChange={(e) => { setFiles((p) => [...p, ...Array.from(e.target.files ?? [])]); e.target.value = ""; }} />
      </div>
      {files.map((f, i) => (
        <div key={i} className="flex items-center justify-between rounded-sm bg-surface-2 px-3 py-1.5 text-xs">
          <span className="flex min-w-0 items-center gap-2"><FileIcon className="h-3.5 w-3.5 shrink-0 text-text-muted" /><span className="truncate">{f.name}</span><span className="shrink-0 text-[10px] text-text-muted">{(f.size / 1048576).toFixed(1)} MB</span></span>
          {!busy && <button onClick={() => setFiles((p) => p.filter((_, x) => x !== i))} aria-label="Remove"><X className="h-3.5 w-3.5 text-text-muted hover:text-status-critical" /></button>}
        </div>
      ))}
      {files.length > 0 && (
        <button onClick={upload} disabled={busy} className="flex w-full items-center justify-center gap-2 rounded-sm bg-accent py-2 text-xs font-medium text-accent-foreground hover:bg-accent-hover disabled:opacity-60">
          {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          {busy ? `Uploading… ${progress}%` : `Upload ${files.length} file${files.length > 1 ? "s" : ""}`}
        </button>
      )}
    </div>
  );
}
