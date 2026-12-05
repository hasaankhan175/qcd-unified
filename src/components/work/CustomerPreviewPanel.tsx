"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ImageIcon, Send } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { friendlyError } from "@/lib/utils";
import { inputCls } from "@/lib/ui";
import type { WorkFile } from "@/lib/database.types";

const IMAGE = /^(JPE?G|PNG|WEBP)$/i;

/** Downscale to 1200px and stamp a repeating watermark: the customer never receives a usable original before approving. */
async function makePreview(blob: Blob): Promise<Blob | null> {
  try {
    const bmp = await createImageBitmap(blob);
    const scale = Math.min(1, 1200 / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(bmp.width * scale)); c.height = Math.max(1, Math.round(bmp.height * scale));
    const ctx = c.getContext("2d"); if (!ctx) return null;
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(bmp, 0, 0, c.width, c.height);
    ctx.save();
    ctx.translate(c.width / 2, c.height / 2); ctx.rotate(-Math.PI / 6);
    ctx.font = `bold ${Math.max(18, Math.round(c.width / 18))}px sans-serif`;
    ctx.fillStyle = "rgba(120,120,120,0.28)"; ctx.textAlign = "center";
    const step = Math.max(70, Math.round(c.width / 7)), reach = Math.max(c.width, c.height);
    for (let y = -reach; y < reach; y += step) for (let x = -reach; x < reach; x += step * 4.2) ctx.fillText("QUALITY CARE · PREVIEW", x + ((y / step) % 2) * step * 2, y);
    ctx.restore();
    return await new Promise((r) => c.toBlob(r, "image/jpeg", 0.85));
  } catch { return null; }
}

export function CustomerPreviewPanel({ workId, orderNo, orderStatus, workStatus, files, preview, canPick, canSend }: {
  workId: string; orderNo: string; orderStatus: string; workStatus: string; files: WorkFile[];
  preview: { before: string | null; after: string | null } | null; canPick: boolean; canSend: boolean;
}) {
  const supabase = useMemo(() => createClient(), []);
  const router = useRouter(); const toast = useToast();
  const images = files.filter((f) => IMAGE.test(f.file_type));
  // ONE image only: the artist makes a single file that already shows before + after
  const fileOpts = images.filter((f) => ["submitted", "revision", "final", "working"].includes(f.file_category));
  const [after, setAfter] = useState("");
  const [busy, setBusy] = useState(false);
  const closed = ["completed", "cancelled"].includes(orderStatus);

  async function save() {
    const a = files.find((f) => f.id === after);
    if (!a) return toast.error("Choose the preview file first.");
    setBusy(true);
    try {
      const stamp = Date.now();
      const up = async (f: WorkFile, tag: string) => {
        const dl = await supabase.storage.from("work-files").download(f.storage_path);
        if (dl.error || !dl.data) throw new Error("download");
        const out = await makePreview(dl.data); if (!out) throw new Error("render");
        const path = `${workId}/${stamp}-${tag}.jpg`;
        const r = await supabase.storage.from("customer-previews").upload(path, out, { contentType: "image/jpeg", upsert: false });
        if (r.error) throw new Error("upload");
        return path;
      };
      const afterPath = await up(a, "preview");
      const { error } = await supabase.rpc("set_customer_preview", { p_work_id: workId, p_before: null, p_after: afterPath });
      if (error) throw error;
      toast.success("Customer preview saved."); setAfter(""); router.refresh();
    } catch (e: any) {
      toast.error(e?.code === "P0001" ? friendlyError(e) : "Could not build the preview. Pick a JPG or PNG and try again.");
    } finally { setBusy(false); }
  }

  async function send() {
    setBusy(true);
    const { error } = await supabase.rpc("send_preview_to_customer", { p_work_id: workId });
    setBusy(false);
    if (error) return toast.error(friendlyError(error));
    toast.success("Preview sent to the customer."); router.refresh();
  }

  return (
    <div className="rounded-md border border-accent/30 bg-accent-soft/40 p-4">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-semibold"><ImageIcon className="h-4 w-4 text-accent" /> Customer preview · <span className="font-mono">{orderNo}</span></h3>
        {canSend && !closed && workStatus === "success" && preview?.after && (
          <Button size="sm" variant="primary" loading={busy} onClick={send}><Send className="h-3.5 w-3.5" /> {orderStatus === "preview_sent" ? "Re-send preview" : "Send preview to customer"}</Button>
        )}
      </div>
      <p className="mb-3 text-[11px] text-text-secondary">
        The customer sees only this one watermarked image (before and after in the same file), never your working files.
        {canSend && workStatus !== "success" && " Approve the work (SUCCESS) first, then send the preview."}
      </p>
      {preview?.after && (
        <div className="mb-3"><Thumb label="Preview" src={preview.after} /></div>
      )}
      {canPick && !closed && (
        <div className="grid gap-2 sm:grid-cols-[1fr_auto] sm:items-end">
          <label className="block text-[11px] text-text-muted">Preview file (before + after in one image) *
            <select value={after} onChange={(e) => setAfter(e.target.value)} className={`${inputCls} mt-1`}><option value="">Choose…</option>{fileOpts.map((f) => <option key={f.id} value={f.id}>{f.file_name}</option>)}</select></label>
          <Button size="sm" variant="primary" loading={busy} onClick={save} disabled={!after}>Set as preview</Button>
        </div>
      )}
      {canPick && !closed && !fileOpts.length && <p className="mt-2 text-[11px] text-text-muted">Upload one JPG or PNG that shows before and after, then it appears in the list.</p>}
    </div>
  );
}

const Thumb = ({ label, src }: { label: string; src: string }) => (
  <figure><figcaption className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-text-muted">{label}</figcaption>
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img src={src} alt={label} className="max-h-40 rounded-sm border border-border-subtle bg-white object-contain" /></figure>
);
