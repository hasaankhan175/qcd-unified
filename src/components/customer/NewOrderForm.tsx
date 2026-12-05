"use client";

import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { FileIcon, UploadCloud, X, Zap, Clock, Scissors, Shapes } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";
import { friendlyError, safeFileName, cn } from "@/lib/utils";
import { inputCls } from "@/lib/ui";
import type { OrderService, OrderSpeed } from "@/lib/database.types";

const MAX_MB = 50;

export function NewOrderForm({ customerId }: { customerId: string }) {
  const supabase = useMemo(() => createClient(), []);
  const router = useRouter(); const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [f, setF] = useState({ name: "", service: "vector" as OrderService, speed: "regular" as OrderSpeed, instructions: "", size: "", colors: "", placement: "", fabric: "", formats: "" });
  const [files, setFiles] = useState<File[]>([]);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState("");
  const [error, setError] = useState<string | null>(null);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((p) => ({ ...p, [k]: v }));
  const emb = f.service === "embroidery";

  function addFiles(list: File[]) {
    const tooBig = list.filter((x) => x.size > MAX_MB * 1048576);
    if (tooBig.length) toast.error(`${tooBig[0].name} is larger than ${MAX_MB} MB. Please send it through chat or split it.`);
    setFiles((p) => [...p, ...list.filter((x) => x.size <= MAX_MB * 1048576)].slice(0, 50));
  }
  function review() {
    setError(null);
    if (!f.name.trim()) return setError("Please give your order a name.");
    if (!files.length) return setError("Please attach at least one artwork or reference file.");
    setConfirm(true);
  }

  async function place() {
    setBusy(true); setError(null);
    const orderId = crypto.randomUUID();
    const uploaded: { path: string; name: string; size: number; mime: string }[] = [];
    for (const [i, file] of files.entries()) {
      setStep(`Uploading file ${i + 1} of ${files.length}…`);
      const path = `${customerId}/${orderId}/${Date.now()}-${i}-${safeFileName(file.name)}`;
      const up = await supabase.storage.from("customer-uploads").upload(path, file, { upsert: false });
      if (up.error) { setBusy(false); setStep(""); setConfirm(false); return setError(`Could not upload ${file.name}. Please check your connection and try again.`); }
      uploaded.push({ path, name: file.name, size: file.size, mime: file.type });
    }
    setStep("Submitting your order…");
    const specs: Record<string, string> = {};
    const add = (k: string, v: string) => v.trim() && (specs[k] = v.trim());
    add("size", f.size); add("colors", f.colors); add("formats", f.formats);
    if (emb) { add("placement", f.placement); add("fabric", f.fabric); }
    const { data, error: err } = await supabase.rpc("place_customer_order", {
      p_id: orderId, p_name: f.name, p_service: f.service, p_speed: f.speed, p_instructions: f.instructions, p_specs: specs, p_files: uploaded,
    });
    setBusy(false); setStep("");
    if (err) { setConfirm(false); return setError(friendlyError(err)); }
    toast.success(`Order ${data} submitted.`);
    router.push(`/portal/orders/${orderId}`); router.refresh();
  }

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div>
        <h1 className="text-lg font-semibold">Place a new order</h1>
        <p className="text-xs text-text-secondary">You will receive an Order ID (like VO-1000) as soon as you submit.</p>
      </div>

      <Card title="1 · What do you need?">
        <Field label="Order name *">
          <input value={f.name} onChange={(e) => set("name", e.target.value)} maxLength={120} placeholder="e.g. Spring logo — left chest" className={inputCls} />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Choice active={f.service === "vector"} onClick={() => set("service", "vector")} icon={Shapes} title="Vector Art" hint="Redraw / convert artwork to clean vector" />
          <Choice active={f.service === "embroidery"} onClick={() => set("service", "embroidery")} icon={Scissors} title="Embroidery Digitizing" hint="Turn artwork into stitch files" />
        </div>
      </Card>

      <Card title="2 · Order type">
        <div className="grid gap-3 sm:grid-cols-2">
          <Choice active={f.speed === "regular"} onClick={() => set("speed", "regular")} icon={Clock} title="Regular" hint="Standard turnaround" />
          <Choice active={f.speed === "rush"} onClick={() => set("speed", "rush")} icon={Zap} title="Rush" hint="Prioritised by our team" />
        </div>
      </Card>

      <Card title="3 · Details">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Size (e.g. 4 x 3 in)"><input value={f.size} onChange={(e) => set("size", e.target.value)} className={inputCls} /></Field>
          <Field label={emb ? "Thread colours" : "Colours"}><input value={f.colors} onChange={(e) => set("colors", e.target.value)} className={inputCls} /></Field>
          {emb && <Field label="Placement (cap, left chest, jacket back…)"><input value={f.placement} onChange={(e) => set("placement", e.target.value)} className={inputCls} /></Field>}
          {emb && <Field label="Fabric"><input value={f.fabric} onChange={(e) => set("fabric", e.target.value)} className={inputCls} /></Field>}
          <Field label={emb ? "Machine / formats needed (DST, PES…)" : "Formats needed (AI, EPS, SVG, PDF…)"}><input value={f.formats} onChange={(e) => set("formats", e.target.value)} className={inputCls} /></Field>
        </div>
        <Field label="Instructions (our artists read this — please do not include phone numbers, emails or your name)"><textarea value={f.instructions} onChange={(e) => set("instructions", e.target.value)} rows={4} maxLength={3000} className={inputCls} placeholder="Anything our artists should know…" /></Field>
      </Card>

      <Card title="4 · Your files *">
        <div onClick={() => input.current?.click()} onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => { e.preventDefault(); addFiles(Array.from(e.dataTransfer.files)); }}
          className="flex cursor-pointer flex-col items-center rounded-md border border-dashed border-border-strong bg-surface-2 px-4 py-7 text-center hover:border-accent">
          <UploadCloud className="mb-1.5 h-5 w-5 text-text-muted" />
          <p className="text-xs text-text-secondary">Click to browse or drag your artwork here</p>
          <p className="text-[10px] text-text-muted">JPG, PNG, PDF, AI, EPS, CDR… up to {MAX_MB} MB each</p>
          <input ref={input} type="file" multiple className="hidden" onChange={(e) => { addFiles(Array.from(e.target.files ?? [])); e.target.value = ""; }} />
        </div>
        {files.map((x, i) => (
          <div key={i} className="flex items-center justify-between rounded-sm bg-surface-2 px-3 py-1.5 text-xs">
            <span className="flex min-w-0 items-center gap-2"><FileIcon className="h-3.5 w-3.5 shrink-0 text-text-muted" /><span className="truncate">{x.name}</span><span className="shrink-0 text-[10px] text-text-muted">{(x.size / 1048576).toFixed(1)} MB</span></span>
            <button onClick={() => setFiles((p) => p.filter((_, n) => n !== i))} aria-label="Remove file"><X className="h-3.5 w-3.5 text-text-muted hover:text-status-critical" /></button>
          </div>
        ))}
      </Card>

      {error && <p className="text-xs text-status-critical" role="alert">{error}</p>}
      <Button variant="primary" className="w-full" onClick={review}>Review &amp; submit order</Button>

      {confirm && (
        <Modal title="Confirm your order" onClose={() => !busy && setConfirm(false)} maxWidth="max-w-md">
          <div className="space-y-4 text-sm">
            <div className="rounded-md border border-accent/40 bg-accent-soft p-3 text-xs text-text-primary">
              <b>Kindly confirm this order.</b> You cannot change it after you press Submit. If you need a change later,
              contact our sales team and tell them your <b>Order ID</b>.
            </div>
            <dl className="space-y-1.5 text-xs">
              <Row k="Order name" v={f.name} />
              <Row k="Service" v={emb ? "Embroidery Digitizing" : "Vector Art"} />
              <Row k="Order type" v={f.speed === "rush" ? "Rush" : "Regular"} />
              <Row k="Files" v={`${files.length} file${files.length === 1 ? "" : "s"}`} />
            </dl>
            {busy && <p className="text-xs text-text-secondary">{step}</p>}
            <div className="flex justify-end gap-2">
              <Button variant="ghost" disabled={busy} onClick={() => setConfirm(false)}>Go back</Button>
              <Button variant="primary" loading={busy} onClick={place}>Confirm &amp; submit</Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

const Card = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section className="space-y-3 rounded-md border border-border-subtle bg-surface p-4"><h2 className="text-sm font-semibold">{title}</h2>{children}</section>
);
const Field = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div><label className="mb-1.5 block text-xs font-medium text-text-secondary">{label}</label>{children}</div>
);
const Row = ({ k, v }: { k: string; v: string }) => (
  <div className="flex justify-between gap-4"><dt className="text-text-muted">{k}</dt><dd className="text-right font-medium">{v}</dd></div>
);
function Choice({ active, onClick, icon: Icon, title, hint }: { active: boolean; onClick: () => void; icon: React.ComponentType<{ className?: string }>; title: string; hint: string }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={active}
      className={cn("flex items-start gap-3 rounded-md border-2 p-3.5 text-left transition-colors", active ? "border-accent bg-accent-soft" : "border-border-strong bg-surface hover:border-accent/60")}>
      <Icon className={cn("mt-0.5 h-5 w-5 shrink-0", active ? "text-accent" : "text-text-muted")} />
      <span><span className="block text-sm font-semibold">{title}</span><span className="block text-[11px] text-text-secondary">{hint}</span></span>
    </button>
  );
}
