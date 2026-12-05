"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AssignWorkModal } from "@/components/work/AssignWorkModal";
import type { Department, Profile } from "@/lib/database.types";

/** "+ ASSIGN WORK" button. Also opens automatically from the sidebar link (/work?assign=1). */
export function AssignWorkButton({ profile, departments }: { profile: Profile; departments: Department[] }) {
  const sp = useSearchParams(); const router = useRouter();
  const [open, setOpen] = useState(sp.get("assign") === "1");
  const close = () => { setOpen(false); if (sp.get("assign")) router.replace("/work"); };
  return (
    <>
      <button onClick={() => setOpen(true)} className="rounded-sm bg-accent px-4 py-2 text-sm font-semibold text-accent-foreground hover:bg-accent-hover">+ ASSIGN WORK</button>
      {open && <AssignWorkModal profile={profile} departments={departments} onClose={close} />}
    </>
  );
}
