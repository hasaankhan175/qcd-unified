"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { FileText, Loader2, MessageSquare, Paperclip, Search, User } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { cleanSearch } from "@/lib/utils";
import { StatusBadge } from "@/components/work/StatusBadge";
import type { WorkStatus } from "@/lib/database.types";

interface Results {
  work: { id: string; order_number: string; design_name: string | null; client_reference: string | null; work_type: string; status: WorkStatus }[];
  people: { id: string; display_name: string; role: string }[];
  files: { id: string; work_id: string; file_name: string; order_number?: string }[];
  comments: { id: string; work_id: string; comment: string; order_number?: string }[];
}
const EMPTY: Results = { work: [], people: [], files: [], comments: [] };

/** Global search: Order ID, file/design name, client reference, employees, comments. Results are grouped. */
export function GlobalSearch({ canSearchPeople }: { canSearchPeople: boolean }) {
  const supabase = useMemo(() => createClient(), []);
  const router = useRouter();
  const box = useRef<HTMLDivElement>(null);
  const req = useRef(0);
  const [query, setQuery] = useState("");
  const [res, setRes] = useState<Results>(EMPTY);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const click = (e: MouseEvent) => box.current && !box.current.contains(e.target as Node) && setOpen(false);
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", click); document.addEventListener("keydown", key);
    return () => { document.removeEventListener("mousedown", click); document.removeEventListener("keydown", key); };
  }, []);

  useEffect(() => {
    const term = cleanSearch(query);
    if (term.length < 2) { setRes(EMPTY); setLoading(false); return; }
    setLoading(true);
    const id = ++req.current;
    const t = setTimeout(async () => {
      const like = `%${term}%`;
      const [work, people, files, comments] = await Promise.all([
        supabase.from("work_orders").select("id,order_number,design_name,client_reference,work_type,status").is("deleted_at", null)
          .or(`order_number.ilike.${like},design_name.ilike.${like},client_reference.ilike.${like},work_type.ilike.${like}`)
          .order("assigned_at", { ascending: false }).limit(6),
        canSearchPeople ? supabase.from("profiles").select("id,display_name,role").ilike("display_name", like).limit(5) : Promise.resolve({ data: [] }),
        supabase.from("work_files").select("id,work_id,file_name,work_orders(order_number)").ilike("file_name", like).limit(5),
        supabase.from("work_comments").select("id,work_id,comment,work_orders(order_number)").ilike("comment", like).limit(5),
      ]);
      if (id !== req.current) return;   // a newer search already started
      setRes({
        work: (work.data as any[]) ?? [],
        people: (people.data as any[]) ?? [],
        files: ((files.data as any[]) ?? []).map((f) => ({ ...f, order_number: f.work_orders?.order_number })),
        comments: ((comments.data as any[]) ?? []).map((c) => ({ ...c, order_number: c.work_orders?.order_number })),
      });
      setLoading(false);
    }, 280);
    return () => clearTimeout(t);
  }, [query, supabase, canSearchPeople]);

  const empty = !res.work.length && !res.people.length && !res.files.length && !res.comments.length;
  const go = (path: string) => { setOpen(false); setQuery(""); router.push(path); };

  return (
    <div ref={box} className="relative hidden md:block">
      <div className="flex items-center gap-2 rounded-sm border border-border-strong bg-surface-2 px-3 py-1.5">
        <Search className="h-3.5 w-3.5 text-text-muted" />
        <input value={query} onChange={(e) => { setQuery(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)}
          placeholder="Search Order ID, file, client, comments…" aria-label="Search" className="w-72 bg-transparent text-xs outline-none placeholder:text-text-muted" />
        {loading && <Loader2 className="h-3 w-3 animate-spin text-text-muted" />}
      </div>
      {open && cleanSearch(query).length >= 2 && (
        <div className="scrollbar-thin absolute left-0 z-50 mt-2 max-h-[26rem] w-[26rem] overflow-y-auto rounded-md border border-border-strong bg-surface shadow-2xl">
          {empty && !loading && <p className="p-6 text-center text-xs text-text-muted">No results for “{query}”.</p>}
          {res.work.length > 0 && (
            <Group label="Work orders" icon={FileText}>
              {res.work.map((w) => (
                <button key={w.id} onClick={() => go(`/work/${w.id}`)} className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left hover:bg-surface-2">
                  <span className="min-w-0 truncate text-xs">
                    <span className="font-mono text-accent">{w.order_number}</span>
                    <span className="ml-2 text-text-secondary">{w.design_name ?? w.work_type}</span>
                    {w.client_reference && <span className="ml-1 text-text-muted">· {w.client_reference}</span>}
                  </span>
                  <StatusBadge status={w.status} />
                </button>
              ))}
            </Group>
          )}
          {res.people.length > 0 && (
            <Group label="Employees" icon={User}>
              {res.people.map((p) => (
                <button key={p.id} onClick={() => go(`/employees/${p.id}`)} className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs hover:bg-surface-2">
                  <span className="font-medium">{p.display_name}</span><span className="text-text-muted">{p.role.replace("_", " ")}</span>
                </button>
              ))}
            </Group>
          )}
          {res.files.length > 0 && (
            <Group label="Files" icon={Paperclip}>
              {res.files.map((f) => (
                <button key={f.id} onClick={() => go(`/work/${f.work_id}`)} className="block w-full truncate px-3 py-2 text-left text-xs hover:bg-surface-2">
                  <span className="mr-2 font-mono text-accent">{f.order_number}</span><span className="text-text-secondary">{f.file_name}</span>
                </button>
              ))}
            </Group>
          )}
          {res.comments.length > 0 && (
            <Group label="Comments" icon={MessageSquare}>
              {res.comments.map((c) => (
                <button key={c.id} onClick={() => go(`/work/${c.work_id}`)} className="block w-full truncate px-3 py-2 text-left text-xs hover:bg-surface-2">
                  <span className="mr-2 font-mono text-accent">{c.order_number}</span><span className="text-text-secondary">{c.comment}</span>
                </button>
              ))}
            </Group>
          )}
        </div>
      )}
    </div>
  );
}

function Group({ label, icon: Icon, children }: { label: string; icon: React.ComponentType<{ className?: string }>; children: React.ReactNode }) {
  return (
    <div className="border-b border-border-subtle last:border-0">
      <div className="flex items-center gap-1.5 px-3 pb-1 pt-2.5 text-[10px] font-semibold uppercase tracking-wide text-text-muted"><Icon className="h-3 w-3" /> {label}</div>
      {children}
    </div>
  );
}
